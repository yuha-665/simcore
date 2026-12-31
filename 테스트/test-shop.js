const __P = (...p) => require('path').resolve(__dirname, ...p);
// v0.96 — 상점: 세계 안의 시스템 상점 (얼터헌터 알터 스토어 흡수).
//
// 불변식:
//   · 뇌절 방지 — 등급 어휘 밖 진열 거부, 가격은 밴드로 클램프 (숫자는 시스템이)
//   · 구매·시세판 판매는 보조 호출 0 — 결제·잔액·수량 병합 전부 결정적
//   · 거래 내역은 pendingNotifies로 다음 전송 1회 실리고 자동 소거 (영구 누적 없음)
//   · 첫 입고만 턴 피기백 — 재고가 차면 매턴 비용 0, 물갈이는 패널 버튼
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const { validateSchema } = SC.require('validate');
const engine = SC.require('engine');
const shop = SC.require('shop');
const { seededRng } = SC.require('rng');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const J = JSON.stringify;

// ── v1.0.8 회귀 — 입고 잘림: 첫 입고 피기백 턴의 보조 출력 상한 400(=1000토큰)으로는
// 재고 8~18개 JSON이 안 담겨 2~3개만 진열됐다 ("얼터 스토어에 2~3개뿐" 실사고)
// v1.0.9 — perCat(카테고리마다 4~6개, 최대 36개)에 맞춰 상한 동반 상향.
// v1.1.0 — 가산식 재편: 바닥 400 + 실린 항목만큼 (첫 입고 +2400, 자율형 게시판 +800, 기사 +400)
ck('새로고침(물갈이)도 2400', src.includes('const res = await callAuxLLM(prompt, 2400);'), '');

const S = {
  simcore: '0.1', meta: { name: '상점봇' },
  vars: [
    { id: 'coin', label: '코인', type: 'int', init: 100, min: 0, format: '{v}C' },
    { id: 'won', label: '현금', type: 'int', init: 100000, min: 0 },
    { id: 'items', label: '소지품', type: 'list', init: ['고블린 마정석 3'], maxItems: 4 },
    { id: 'store_on', label: '스토어', type: 'bool', init: true },
  ],
  derived: [],
  updater: { allow: [{ id: 'coin', maxDelta: 50 }] },
  shop: {
    label: '알터 스토어', icon: '🛒', currency: 'coin', buyTo: 'items', sellFrom: 'items',
    categories: ['추천', '소모품', '장비'], grades: ['일반', '레어', '유니크'],
    bands: { '일반': [1, 60], '레어': [60, 400], '유니크': [400, 3000] },
    sellRate: 0.5, maxStock: 8, when: 'store_on',
    guide: 'E랭크 처치 1~5코인 기준의 상대 가격.',
    exchange: { var: 'won', rate: 1000, spread: 0.2, label: '암거래 환전' },
  },
};

// ── 검증 ──
{
  const v = validateSchema(S);
  ck('★ 정상 스키마 통과', v.ok, J(v.errors));
  const bad = JSON.parse(J(S)); bad.shop.currency = 'ghost';
  ck('없는 지갑 변수 오류', !validateSchema(bad).ok, '');
  const bad2 = JSON.parse(J(S)); bad2.shop.buyTo = 'coin';
  ck('buyTo가 list 아니면 오류', !validateSchema(bad2).ok, '');
  const bad3 = JSON.parse(J(S)); bad3.shop.bands['일반'] = [60, 1];
  ck('밴드 역전 오류', !validateSchema(bad3).ok, '');
  const warn = JSON.parse(J(S)); delete warn.shop.bands; delete warn.shop.grades;
  const vw = validateSchema(warn);
  ck('밴드 없으면 뇌절 경고', vw.ok && vw.warnings.some((w) => w.msg.includes('뇌절')), J(vw.warnings));
}

const fresh = () => { const t = engine.initState(S); t.meta.setupDone = true; return t; };

// ── 입고 정제 — 뇌절 방지의 실무 지점 ──
{
  const cfg = shop.shopConfig(S);
  const raw = { stock: [
    { cat: '소모품', name: '하급 회복 포션', grade: '일반', price: 12 },
    { cat: '장비', name: 'S급 스킬북', grade: '레전더리', price: 999999 },   // 등급 어휘 밖 → 거부
    { cat: '장비', name: '강화 전술복', grade: '레어', price: 999999 },      // 밴드 클램프 → 400
    { cat: '없는칸', name: '수상한 두루마리', grade: '일반', price: 0 },     // 카테고리 보정
    { cat: '추천', name: '한정 엘릭서', grade: '유니크', price: 500, qty: 2 },
  ], buying: [{ name: '고블린 마정석', price: 5 }, { name: '이름만', price: -3 }] };
  const clean = shop.sanitizeStock(cfg, raw);
  ck('★ 등급 어휘 밖(레전더리) 거부', !clean.stock.some((x) => x.name === 'S급 스킬북')
    && clean.rejected.some((x) => x.includes('S급 스킬북')), J(clean.rejected));
  ck('★ 가격 밴드 클램프 (999999 → 400)', clean.stock.find((x) => x.name === '강화 전술복').price === 400, '');
  ck('없는 카테고리 → 첫 칸 보정', clean.stock.find((x) => x.name === '수상한 두루마리').cat === '추천', '');
  ck('한정 수량 유지', clean.stock.find((x) => x.name === '한정 엘릭서').qty === 2, '');
  ck('시세판 — 음수 가격 탈락', clean.buying.length === 1 && clean.buying[0].name === '고블린 마정석', J(clean.buying));
}

// ── 첫 입고 피기백 — 빈 동안만 ──
{
  const t = fresh();
  const aux1 = engine.buildAuxPrompt(S, t, '서사', null);
  ck('★ 빈 재고 — 입고 요청 실림', aux1.includes('첫 입고') && aux1.includes('"shop"'), '');
  ck('빈 재고면 2400 가산', engine.auxRequest(S, t, '서사', null).cap === Math.max(400, engine.auxOutputBudget(S, t, '서사')) + 2400, '');
  shop.applyStock(S, t, { stock: [{ cat: '추천', name: '포션', grade: '일반', price: 10 }] });
  const aux2 = engine.buildAuxPrompt(S, t, '서사', null);
  ck('★ 입고 후 — 요청 안 실림 (매턴 비용 0)', !aux2.includes('첫 입고'), '');
  ck('입고 뒤에는 가산 없음', engine.auxRequest(S, t, '서사', null).cap === Math.max(400, engine.auxOutputBudget(S, t, '서사')) + 0, '');
  t.vars.store_on = false;
  const t2 = fresh(); t2.vars.store_on = false;
  ck('when 닫힘 — 입고 요청 없음', !engine.buildAuxPrompt(S, t2, '서사', null).includes('첫 입고'), '');
}

// ── perCat (v1.0.9) — 총량 지시만으로는 카테고리당 1~2개로 뭉갰다 (실사고) ──
{
  const S2 = JSON.parse(J(S)); S2.shop.perCat = [4, 6]; S2.shop.maxStock = 18;
  const aux = engine.buildAuxPrompt(S2, fresh(), '서사', null);
  // fresh()는 S 기준이지만 store_on init true라 S2에서도 열림 — 프롬프트는 S2 스키마로 빌드됨
  ck('★ perCat — "카테고리마다 4~6개씩" 지시', aux.includes('카테고리마다 4~6개씩'), aux.slice(0, 0));
  ck('perCat — 빈 카테고리 금지 명시', aux.includes('빈 카테고리 금지'), '');
  ck('perCat — 애매한 "골고루" 문구 제거', !aux.includes('골고루'), '');
  const cfg2 = shop.shopConfig(S2);
  ck('perCat 파싱', cfg2.perCat[0] === 4 && cfg2.perCat[1] === 6, J(cfg2.perCat));
  ck('perCat 순서 역전 보정·9 클램프', (() => {
    const s3 = JSON.parse(J(S)); s3.shop.perCat = [12, 2];
    const c = shop.shopConfig(s3); return c.perCat[0] === 2 && c.perCat[1] === 9;
  })(), '');
  ck('perCat 없으면 종전 총량 지시 유지', engine.buildAuxPrompt(S, fresh(), '서사', null).includes('8~8개'), '');
  ck('STOCK_MAX 48 (8카테고리 × 6)', shop.CAPS.STOCK_MAX === 48, String(shop.CAPS.STOCK_MAX));
}

// ── 구매 — 결정적 정산 ──
{
  const t = fresh();
  shop.applyStock(S, t, { stock: [
    { cat: '소모품', name: '하급 회복 포션', grade: '일반', price: 12 },
    { cat: '장비', name: '강철 단검', grade: '레어', price: 90 },
    { cat: '추천', name: '한정 부적', grade: '일반', price: 10, qty: 1 },
  ] });
  const potion = t.shop.stock.find((x) => x.name === '하급 회복 포션');
  let r = shop.buy(S, t, potion.id);
  ck('★ 구매 성공 — 지갑 차감 + 목록 합류', r.ok && t.vars.coin === 88
    && t.vars.items.includes('하급 회복 포션 (일반)'), J({ coin: t.vars.coin, items: t.vars.items }));
  r = shop.buy(S, t, potion.id);
  ck('★ 같은 것 재구매 — 끝수 병합 "… 2"', r.ok && t.vars.items.includes('하급 회복 포션 (일반) 2'), J(t.vars.items));
  const dagger = t.shop.stock.find((x) => x.name === '강철 단검');
  r = shop.buy(S, t, dagger.id);
  ck('잔액 부족 거부 (76 < 90)', !r.ok && r.reason.includes('잔액'), J(r));
  const charm = t.shop.stock.find((x) => x.name === '한정 부적');
  r = shop.buy(S, t, charm.id);
  ck('★ 한정 1개 — 구매 후 진열에서 소멸', r.ok && !t.shop.stock.some((x) => x.name === '한정 부적'), '');
  // 내역 — 통지·원장·로그
  ck('★ 거래 통지 대기 (다음 전송에 실림)', t.meta.pendingNotifies.length === 3
    && t.meta.pendingNotifies[0].includes('구매'), J(t.meta.pendingNotifies));
  ck('원장(lastChanges)에 기록 — 보조 이중 계산 방지', t.meta.lastChanges.some((l) => l.includes('구매')), '');
  ck('패널 로그 회전 (최근 6)', t.shop.log.length === 3, '');
  // 다음 전송에 실리고 비워진다
  const send = engine.sendPhase(S, t, { rng: seededRng('s', 1, 's') });
  ck('★ 전송 프롬프트에 [이벤트]로 합류', send.promptBlock.includes('알터 스토어') && send.promptBlock.includes('구매'), '');
  ck('★ 실린 뒤 자동 소거 (영구 누적 없음)', send.state.meta.pendingNotifies.length === 0, '');
}

// ── 소지품 상한 ──
{
  const t = fresh();
  t.vars.items = ['a', 'b', 'c', 'd']; // maxItems 4 가득
  shop.applyStock(S, t, { stock: [{ cat: '추천', name: '새 물건', grade: '일반', price: 1 }] });
  const r = shop.buy(S, t, t.shop.stock[0].id);
  ck('가방 가득 — 구매 거부 + 지갑 무변', !r.ok && t.vars.coin === 100, J(r));
}

// ── 판매 — 시세판 즉시 / 감정 경유 ──
{
  const t = fresh();
  shop.applyStock(S, t, { stock: [{ cat: '추천', name: '포션', grade: '일반', price: 10 }],
    buying: [{ name: '고블린 마정석', price: 5 }] });
  let r = shop.sell(S, t, '고블린 마정석 3');
  ck('★ 시세판 매치 — 즉시 판매 + 끝수 차감', r.ok && r.payout === 5 && t.vars.coin === 105
    && t.vars.items.includes('고블린 마정석 2'), J({ coin: t.vars.coin, items: t.vars.items }));
  t.vars.items.push('정체불명 반지');
  r = shop.sell(S, t, '정체불명 반지');
  ck('★ 시세판 밖 — 감정 필요 신호', !r.ok && r.needAppraisal === true, J(r));
  r = shop.sell(S, t, '정체불명 반지', 200);   // 감정가 200 → rate 0.5 → 100
  ck('★ 감정가 × 매입률 지급 + 항목 제거', r.ok && r.payout === 100 && t.vars.coin === 205
    && !t.vars.items.includes('정체불명 반지'), J({ coin: t.vars.coin }));
  r = shop.sell(S, t, '없는 물건');
  ck('없는 물건 거부', !r.ok && !r.needAppraisal, J(r));
}

// ── 환전 (v0.97) — 통화 ↔ 상대 지갑, 계산 전부 엔진 ──
{
  const cfg = shop.shopConfig(S);
  const rates = shop.exchangeRates(cfg);
  ck('★ 환율 — 수수료 반영 (1000, s0.2 → 사기 1200 / 팔기 800)', rates.buy === 1200 && rates.sell === 800, J(rates));
  const badX = JSON.parse(J(S)); badX.shop.exchange.var = 'ghost';
  ck('없는 상대 지갑 오류', !validateSchema(badX).ok, '');
  const badX2 = JSON.parse(J(S)); badX2.shop.exchange.var = 'coin';
  ck('상대 지갑 = 상점 통화 오류', !validateSchema(badX2).ok, '');

  const t = fresh();
  let r = shop.exchange(S, t, 50, 'buy');
  ck('★ 코인 사기 — 코인 +50, 현금 -60000', r.ok && t.vars.coin === 150 && t.vars.won === 40000,
    J({ coin: t.vars.coin, won: t.vars.won }));
  ck('★ 통지 접두 = 창구 이름 (상점 본체와 분리)', t.meta.pendingNotifies[0].includes('[암거래 환전]'),
    J(t.meta.pendingNotifies));
  r = shop.exchange(S, t, 100, 'buy');
  ck('현금 부족 거부 (40000 < 120000)', !r.ok && r.reason.includes('부족') && t.vars.coin === 150, J(r));
  r = shop.exchange(S, t, 100, 'sell');
  ck('★ 코인 팔기 — 코인 -100, 현금 +80000', r.ok && t.vars.coin === 50 && t.vars.won === 120000,
    J({ coin: t.vars.coin, won: t.vars.won }));
  r = shop.exchange(S, t, 999, 'sell');
  ck('보유 초과 판매 거부', !r.ok && t.vars.coin === 50, J(r));
  ck('수량 0·문자 거부', !shop.exchange(S, t, 0, 'buy').ok && !shop.exchange(S, t, 'x', 'buy').ok, '');
  const send = engine.sendPhase(S, t, { rng: seededRng('x', 1, 's') });
  ck('★ 환전 통지도 다음 전송 1회 후 소거', send.promptBlock.includes('암거래 환전')
    && send.state.meta.pendingNotifies.length === 0, '');
  const noX = JSON.parse(J(S)); delete noX.shop.exchange;
  ck('환전 미설정 — 창구 없음 거부', !shop.exchange(noX, fresh(), 10, 'buy').ok, '');
}

// ── 인터랙션 프롬프트·파싱 ──
{
  const t = fresh();
  const rp = shop.interactionPrompt(S, t, 'restock', { narrative: '맥락' });
  ck('물갈이 프롬프트 — 밴드·카테고리·형식', rp.includes('일반 1~60') && rp.includes('추천 | 소모품 | 장비')
    && rp.includes('{"shop"'), '');
  const ap = shop.interactionPrompt(S, t, 'appraise', { item: '정체불명 반지' });
  ck('감정 프롬프트 — 대상·형식', ap.includes('정체불명 반지') && ap.includes('appraisal'), '');
  const parsed = shop.parseInteraction('잡담 {"shop":{"appraisal":150}} 끝', engine.extractJsonObject);
  ck('감정 응답 관대 파싱', parsed && parsed.appraisal === 150, J(parsed));
}

// ── 통합 — outputPhase 경유 첫 입고 + 파서 통과 ──
{
  let t = fresh();
  const send = engine.sendPhase(S, t, { rng: seededRng('s', 10, 's') });
  const parsed = engine.parseAuxResponse('{"changes":{},"reasons":{},"shop":{"stock":[{"cat":"추천","name":"마나 물약","grade":"일반","price":8}]}}');
  ck('파서 — shop 필드 통과', parsed.shop != null, '');
  t = engine.outputPhase(S, send.state, parsed.changes, parsed.reasons,
    { rng: seededRng('s', 10, 'o'), shop: parsed.shop }).state;
  ck('★ outputPhase 경유 입고', t.shop.stock.length === 1 && t.shop.stock[0].name === '마나 물약'
    && t.shop.stocked === true, J(t.shop.stock));
}

// ── v1.3.0 — 표기 단위 사다리 (units): 골드/실버/코퍼는 화폐 3개가 아니라 표기다 ──
{
  const SU = JSON.parse(J(S));
  SU.shop.units = [{ label: '코퍼', ratio: 1 }, { label: '골드', ratio: 10000 }, { label: '실버', ratio: 100 }];
  delete SU.shop.bands;   // 밴드 클램프가 사다리 표기 검증을 가리지 않게
  const v = validateSchema(SU);
  ck('★ units 스키마 통과', v.ok, J(v.errors));
  const cfg = shop.shopConfig(SU);
  ck('units 내림차순 정규화', cfg.units.map((u) => u.ratio).join(',') === '10000,100,1', J(cfg.units));
  ck('★ fmtMoney 사다리 표기', shop.fmtMoney(cfg, 123456) === '12골드 34실버 56코퍼', shop.fmtMoney(cfg, 123456));
  ck('fmtMoney 0은 최소 단위', shop.fmtMoney(cfg, 0) === '0코퍼', shop.fmtMoney(cfg, 0));
  ck('fmtMoney 중간 단위 생략', shop.fmtMoney(cfg, 10005) === '1골드 5코퍼', shop.fmtMoney(cfg, 10005));
  ck('fmtMoney 음수', shop.fmtMoney(cfg, -250) === '-2실버 50코퍼', shop.fmtMoney(cfg, -250));
  ck('units 없으면 숫자 그대로', shop.fmtMoney(shop.shopConfig(S), 123456) === '123456', '');
  // 거래 라인·잔액 부족이 사다리 표기를 쓴다
  const t = engine.initState(SU); t.meta.setupDone = true;
  t.vars.coin = 25000;
  shop.applyStock(SU, t, { stock: [{ cat: '추천', name: '엘릭서', grade: '유니크', price: 12345 }] });
  const r = shop.buy(SU, t, t.shop.stock[0].id);
  ck('★ 구매 라인 사다리 표기', r.ok && r.line.includes('1골드 23실버 45코퍼'), J(r));
  t.vars.coin = 3;
  shop.applyStock(SU, t, { stock: [{ cat: '추천', name: '비싼것', grade: '유니크', price: 20000 }] });
  const r2 = shop.buy(SU, t, t.shop.stock[0].id);
  ck('잔액 부족 사유도 표기', !r2.ok && r2.reason.includes('3코퍼') && r2.reason.includes('2골드'), J(r2));
  // 입고 지시에 최소 단위 안내가 실린다
  const t2 = engine.initState(SU); t2.meta.setupDone = true;
  const spec = shop.auxSpec(SU, t2, engine.makeLookup);
  ck('입고 지시 — 최소 단위·사다리 안내', spec.includes('최소 단위(코퍼)') && spec.includes('1골드=10000코퍼'), spec.slice(0, 200));
  // 검증 — 최소 단위 ratio 1 강제
  const bad = JSON.parse(J(S)); bad.shop.units = [{ label: '골드', ratio: 100 }];
  ck('★ ratio 1 없으면 오류', !validateSchema(bad).ok, '');
  const bad2 = JSON.parse(J(S)); bad2.shop.units = [{ label: '골드', ratio: 5 }, { label: '실버', ratio: 5 }, { label: '코퍼', ratio: 1 }];
  ck('ratio 중복 오류', !validateSchema(bad2).ok, '');
}

// ── v1.3.0 — 환전 다짝 (exchange 배열): 원·달러·엔처럼 독립 지갑 여럿 ──
{
  const SX = JSON.parse(J(S));
  SX.vars.push({ id: 'usd', label: '달러', type: 'int', init: 50, min: 0 });
  SX.shop.exchange = [
    { var: 'won', rate: 1000, spread: 0.2, label: '암거래 환전' },
    { var: 'usd', rate: 2, spread: 0, label: '달러 창구' },
  ];
  const v = validateSchema(SX);
  ck('★ 환전 배열 스키마 통과', v.ok, J(v.errors));
  const cfg = shop.shopConfig(SX);
  ck('창구 2개 정규화', cfg.exchanges.length === 2, J(cfg.exchanges));
  ck('하위호환 — cfg.exchange = 첫 창구', cfg.exchange && cfg.exchange.var === 'won', '');
  const t = engine.initState(SX); t.meta.setupDone = true;
  t.vars.coin = 10;
  const r = shop.exchange(SX, t, 5, 'buy', 'usd');
  ck('★ 지정 창구 환전 — usd 지불', r.ok && t.vars.coin === 15 && t.vars.usd === 40 && t.vars.won === 100000, J([r, t.vars]));
  const r2 = shop.exchange(SX, t, 5, 'buy');
  ck('varId 생략 = 첫 창구(won)', r2.ok && t.vars.won === 94000, J(t.vars));
  const r3 = shop.exchange(SX, t, 5, 'buy', 'ghost');
  ck('없는 창구 거부', !r3.ok, J(r3));
  ck('창구별 환율', shop.exchangeRates(cfg, 'usd').buy === 2 && shop.exchangeRates(cfg, 'won').buy === 1200, '');
  // 검증 — 지갑 중복 창구 거부
  const bad = JSON.parse(J(SX));
  bad.shop.exchange = [{ var: 'won', rate: 1000 }, { var: 'won', rate: 500 }];
  ck('지갑 중복 창구 오류', !validateSchema(bad).ok, '');
}

// ── v1.4.0 — 다중 상점 (shops[]): 지갑·재고·when이 상점마다 독립, 상태는 state.shops[id] ──
{
  const SM = JSON.parse(J(S));
  delete SM.shop;
  SM.vars.push({ id: 'usd', label: '달러', type: 'int', init: 500, min: 0 });
  SM.shops = [
    { id: 'store', label: '알터 스토어', currency: 'coin', buyTo: 'items', categories: ['소모품'], guide: 'g' },
    { id: 'black', label: '암시장', currency: 'usd', buyTo: 'items', sellFrom: 'items', categories: ['장물'], when: 'store_on', guide: 'g' },
  ];
  const v = validateSchema(SM);
  ck('★ shops 배열 스키마 통과', v.ok, J(v.errors));
  const cfgs = shop.shopConfigs(SM);
  ck('구성 2개 + id', cfgs.length === 2 && cfgs[0].id === 'store' && cfgs[1].id === 'black', J(cfgs.map((c) => c.id)));
  ck('shopConfig(id) 선택', shop.shopConfig(SM, 'black').currency === 'usd', '');
  ck('하위호환 — 인자 없으면 첫 상점', shop.shopConfig(SM).id === 'store', '');
  const t = engine.initState(SM); t.meta.setupDone = true;
  ck('★ 상태 분리 — state.shops[id]', t.shops && t.shops.store && t.shops.black && !t.shop, J(Object.keys(t.shops ?? {})));
  // 입고 라우팅 — 다상점 피기백의 id 에코
  shop.applyStock(SM, t, { id: 'black', stock: [{ cat: '장물', name: '훔친 반지', price: 30 }] });
  ck('★ id 에코 라우팅', t.shops.black.stock.length === 1 && t.shops.store.stock.length === 0, '');
  // 구매 — shopId 지정 + 지갑 분리 (암시장은 달러)
  const r = shop.buy(SM, t, t.shops.black.stock[0].id, 'black');
  ck('★ 지정 상점 구매 — usd 지갑만 줄어듦', r.ok && t.vars.usd === 470 && t.vars.coin === 100, J([r, t.vars]));
  ck('거래 로그도 그 상점에만', t.shops.black.log.length === 1 && t.shops.store.log.length === 0, '');
  // auxSpec — 재고 빈 첫 상점 + id 에코 요구 (턴당 한 상점)
  const spec = shop.auxSpec(SM, t, engine.makeLookup);
  ck('피기백 — 빈 첫 상점 + id 에코 요구', spec.includes('알터 스토어') && spec.includes('"id": "store"'), spec.slice(0, 120));
  // id 없는 응답 → 재고 빈 상점으로 (구모델·에코 누락 폴백)
  shop.applyStock(SM, t, { stock: [{ cat: '소모품', name: '포션', price: 5 }] });
  ck('id 생략 → 빈 상점 라우팅', t.shops.store.stock.length === 1, J(t.shops.store.stock));
  // when 게이트 — 상점별 독립
  t.vars.store_on = false;
  ck('상점별 when 독립', shop.shopOpen(cfgs[0], SM, t.vars, engine.makeLookup) === true
    && shop.shopOpen(cfgs[1], SM, t.vars, engine.makeLookup) === false, '');
  // 단수→배열 전환 이관 — 옛 state.shop을 첫 상점이 물려받는다 (진열 유실 방지)
  const t2 = engine.initState(SM); t2.meta.setupDone = true;
  delete t2.shops;
  t2.shop = { seq: 3, stock: [{ id: 1, cat: '소모품', name: '유산', grade: null, price: 1, qty: null, note: null }], buying: [], log: [], stocked: true };
  shop.ensureShops(SM, t2);
  ck('★ 단수→배열 이관', !t2.shop && t2.shops.store.stock[0].name === '유산' && t2.shops.black.stock.length === 0, '');
  // 검증 — 동시 사용·id 중복·누락
  const b1 = JSON.parse(J(SM)); b1.shop = JSON.parse(J(S)).shop;
  ck('shop+shops 동시 사용 오류', !validateSchema(b1).ok, '');
  const b2 = JSON.parse(J(SM)); b2.shops[1].id = 'store';
  ck('상점 id 중복 오류', !validateSchema(b2).ok, '');
  const b3 = JSON.parse(J(SM)); delete b3.shops[1].id;
  ck('상점 id 누락 오류', !validateSchema(b3).ok, '');
}

// ── 시세 배율 (v1.7.8) — 진열가는 원가 그대로, 화면·결제·매입에 배율만 (아틀리에 "날씨·외부 영향으로 값이 오르내리게") ──
{
  const SP = JSON.parse(J(S));
  SP.vars.push({ id: 'market', label: '시세', type: 'enum', enum: ['평시', '품귀', '풍년'], init: '평시' });
  SP.shop.priceMul = { '소모품': "market == '품귀' ? 1.5 : market == '풍년' ? 0.5 : 1", '*': "market == '품귀' ? 1.2 : 1" };
  ck('★ priceMul 객체 검증 통과', validateSchema(SP).ok, J(validateSchema(SP).errors));
  const mk = engine.makeLookup;
  const t = engine.initState(SP); t.meta.setupDone = true;
  shop.applyStock(SP, t, { stock: [
    { cat: '소모품', name: '포션', grade: '일반', price: 20 },
    { cat: '장비', name: '단검', grade: '레어', price: 60 },
  ], buying: [{ name: '마정석', price: 10 }] });
  const potion = () => t.shop.stock.find((x) => x.name === '포션');
  const cfg = shop.shopConfig(SP);
  ck('평시엔 배율 1 — 원가 그대로', shop.effectivePrice(cfg, potion(), mk(SP, t.vars)) === 20 && shop.priceMulTable(cfg, mk(SP, t.vars)).length === 0, '');
  t.vars.market = '품귀';
  ck('★ 품귀 — 소모품 ×1.5 (20 → 30), 장비는 "*" 기본 ×1.2 (60 → 72)',
    shop.effectivePrice(cfg, potion(), mk(SP, t.vars)) === 30 && shop.effectivePrice(cfg, t.shop.stock.find((x) => x.name === '단검'), mk(SP, t.vars)) === 72, '');
  // 명시 없는 칸(추천·장비)은 '*' 기본을 물려받으므로 표에도 그 값으로 선다 — 화면과 결제가 같은 배율
  ck('시세 줄 재료 — 1이 아닌 칸만 (기본 물려받은 칸 포함)', J(shop.priceMulTable(cfg, mk(SP, t.vars))) === J([['추천', 1.2], ['소모품', 1.5], ['장비', 1.2], ['매입', 1.2]]), J(shop.priceMulTable(cfg, mk(SP, t.vars))));
  let r = shop.buy(SP, t, potion().id, undefined, mk);
  ck('★ 결제도 배율 — 지갑 100 → 70, 내역에 30', r.ok && t.vars.coin === 70 && r.line.includes('30'), J({ coin: t.vars.coin, line: r.line }));
  ck('진열 원가는 안 건드린다 (상태가 돌아오면 값도 돌아온다)', potion().price === 20, String(potion().price));
  t.vars.market = '풍년';
  ck('풍년 — 소모품 ×0.5 (20 → 10)', shop.effectivePrice(cfg, potion(), mk(SP, t.vars)) === 10, '');
  // 매입도 '*'
  t.vars.market = '품귀'; t.vars.items = ['마정석'];
  r = shop.sell(SP, t, '마정석', null, undefined, mk);
  ck('★ 시세판 매입도 "*" 배율 (10 → 12)', r.ok && r.line.includes('12'), J(r));
  // makeLookup을 안 넘기면 원가 (옛 호출자 호환)
  const t2 = engine.initState(SP); t2.meta.setupDone = true; t2.vars.market = '품귀';
  shop.applyStock(SP, t2, { stock: [{ cat: '소모품', name: '포션', grade: '일반', price: 20 }] });
  r = shop.buy(SP, t2, t2.shop.stock[0].id);
  ck('makeLookup 없는 호출은 원가 결제 (하위호환)', r.ok && t2.vars.coin === 80, String(t2.vars.coin));
  // 묶기 — 0.2~5, 깨진 식은 1
  const SQ = JSON.parse(J(SP)); SQ.shop.priceMul = '9';
  ck('배율 상한 5로 묶인다', shop.effectivePrice(shop.shopConfig(SQ), { cat: '소모품', price: 10 }, mk(SQ, t.vars)) === 50, '');
  const SR = JSON.parse(J(SP)); SR.shop.priceMul = '0';
  ck('0이나 음수는 1', shop.effectivePrice(shop.shopConfig(SR), { cat: '소모품', price: 10 }, mk(SR, t.vars)) === 10, '');
  // 검증
  const b1 = JSON.parse(J(SP)); b1.shop.priceMul = { '소모품': '' };
  ck('빈 식 오류', !validateSchema(b1).ok, '');
  const b2 = JSON.parse(J(SP)); b2.shop.priceMul = { '없는칸': '1.5' };
  ck('categories 밖 키는 경고', validateSchema(b2).ok && validateSchema(b2).warnings.some((w) => /없는칸/.test(w.msg)), '');
  const b3 = JSON.parse(J(SP)); b3.shop.priceMul = "ghost == 1 ? 2 : 1";
  ck('모르는 변수 식은 오류', !validateSchema(b3).ok, '');
  ck('어댑터 — 표시·결제·매입이 같은 배율을 본다', src.includes('shopMod.effectivePrice(cfg, it, shopLookup)')
    && src.includes('shopView.shopId ?? undefined, engine.makeLookup)') && src.includes("shopMod.priceMulFor(cfg, '*', shopLookup)"), '');
}

// ── v1.7.14 상시 재고 — 보조가 못 빼는 고정 진열 ("늘 있는 것 / 오늘의 물건") ──
// 계기(아틀리에): 조합서 재료는 정해져 있는데 진열이 매번 랜덤이라 기본 재료조차 "오늘은 없다"가 됐다.
{
  const ST = JSON.parse(J(S));
  ST.shop.staples = [
    { name: '하급 회복 포션', cat: '소모품', grade: '일반', price: 10, note: '늘 있음' },
    { name: '붕대', cat: '소모품' },                            // 등급·가격 생략 → 첫 등급(일반) 밴드 [1,60] 중간값 31
    { name: '강화 전술복', cat: '장비', grade: '레어', price: 5 }, // 밴드 아래 → 60으로 클램프
    { name: '하급 회복 포션', cat: '소모품', price: 99 },       // 이름 중복 → 뒤의 것 무시
    { name: '이상한 것', cat: '없는칸', grade: '일반', price: 1 }, // 카테고리 보정 → 첫 칸(추천)
  ];
  const v = validateSchema(ST);
  ck('★ 상시 재고 스키마 통과 (중복·없는 칸은 경고)', v.ok && v.warnings.some((w) => /두 번/.test(w.msg)) && v.warnings.some((w) => /없는 칸/.test(w.msg)), J(v.errors) + J(v.warnings));
  const cfg = shop.shopConfig(ST);
  ck('정규화: 4개 (중복 제거), id st:N, 수량 무제한', cfg.staples.length === 4 && cfg.staples.every((s, i) => s.id === `st:${i}` && s.qty === null && s.staple === true), J(cfg.staples));
  ck('가격: 지정값 그대로 · 생략은 밴드 중간(31) · 밴드 밖은 클램프(60)',
    cfg.staples[0].price === 10 && cfg.staples[1].price === 31 && cfg.staples[1].grade === '일반' && cfg.staples[2].price === 60, J(cfg.staples.map((s) => [s.name, s.grade, s.price])));
  ck('카테고리 밖은 첫 칸으로', cfg.staples[3].cat === '추천', cfg.staples[3].cat);

  // 검증 오류 셋
  const b1 = JSON.parse(J(ST)); b1.shop.staples = [{ name: '유령', grade: '레전더리', price: 1 }];
  ck('grades 밖 등급은 오류', !validateSchema(b1).ok, '');
  const b2 = JSON.parse(J(ST)); delete b2.shop.bands; b2.shop.staples = [{ name: '값 없는 것' }];
  ck('가격도 밴드도 없으면 오류 (값을 정할 수 없다)', !validateSchema(b2).ok && validateSchema(b2).errors.some((e) => /정할 수 없/.test(e.msg)), J(validateSchema(b2).errors));
  const b3 = JSON.parse(J(ST)); b3.shop.staples = Array.from({ length: 21 }, (_, i) => ({ name: 'x' + i, price: 1 }));
  ck('21개는 오류', !validateSchema(b3).ok, '');

  // 구매 — 진열(상태)을 안 건드리고, 몇 번이든 산다
  const t = engine.initState(ST); t.meta.setupDone = true;
  shop.applyStock(ST, t, { stock: [{ cat: '소모품', name: '마나 포션', grade: '일반', price: 20 }], buying: [] });
  const before = J(t.shop.stock);
  const r1 = shop.buy(ST, t, 'st:0');
  const r2 = shop.buy(ST, t, 'st:0');
  ck('★ 상시 재고 구매 — 지갑 -10 ×2, 소지품 병합("… 2"), 진열 무접촉',
    r1.ok && r2.ok && t.vars.coin === 80 && t.vars.items.includes('하급 회복 포션 (일반) 2') && J(t.shop.stock) === before, J([r1, r2, t.vars]));
  ck('통지·원장에 실린다 (변동 진열과 같은 길)', t.meta.pendingNotifies.some((n) => /하급 회복 포션/.test(n)) && t.shop.log.length === 2, '');
  const r3 = shop.buy(ST, t, 'st:9');
  ck('없는 상시 id는 거부', !r3.ok, '');
  const r4 = shop.buy(ST, t, t.shop.stock[0].id);
  ck('숫자 id는 여전히 변동 진열', r4.ok && t.vars.items.includes('마나 포션 (일반)'), J(r4));
  // 잔액 부족은 상시도 같다
  t.vars.coin = 3;
  ck('잔액 부족', !shop.buy(ST, t, 'st:0').ok, '');

  // 변동 진열은 상시 이름을 못 쓴다 · 입고 지시에 "다시 넣지 마라"
  const clean = shop.sanitizeStock(cfg, { stock: [
    { cat: '소모품', name: '하급 회복 포션', grade: '일반', price: 12 },
    { cat: '소모품', name: '중급 회복 포션', grade: '레어', price: 100 },
  ] });
  ck('★ 상시 재고와 같은 이름의 변동 진열은 거부', clean.stock.length === 1 && clean.stock[0].name === '중급 회복 포션' && clean.rejected.some((x) => /상시 재고와 겹침/.test(x)), J(clean));
  const spec = shop.auxSpec(ST, engine.initState(ST), engine.makeLookup);
  ck('첫 입고 지시에 상시 재고 목록 + "다시 넣지 마라"', /상시 재고.*다시 넣지 마라.*하급 회복 포션 · 붕대 · 강화 전술복 · 이상한 것/.test(spec), spec);
  const plain = shop.auxSpec(S, engine.initState(S), engine.makeLookup);
  ck('상시 재고 없는 상점은 지시 그대로', !/상시 재고/.test(plain), '');

  // 어댑터 — 두 묶음 · CSS
  ck('어댑터: "늘 있는 것 / 오늘의 물건" 두 묶음, 상시 행에 sch-staple',
    src.includes("el('div', 'sch-sect', '📌 늘 있는 것')") && src.includes("el('div', 'sch-sect', '🧺 오늘의 물건')") && src.includes("sch-staple") && src.includes('#sc-game .sch-sect {'), '');
  ck('편집기: [상점] 상시 재고 칸 (한 줄에 이름 | 카테고리 | 등급 | 가격 | 메모)', src.includes("shopField('상시 재고'") && src.includes('function parseStaples('), '');
}

let p = 0, f = 0;
for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `— ${x}`); ok ? p++ : f++; }
console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
