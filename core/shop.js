// 상점 (v0.96) — 세계 안의 시스템 상점 (얼터헌터 "알터 스토어" 흡수가 발단).
//
// 로어북 상점의 고질병 두 가지를 구조로 잡는다:
//   · AI 뇌절 (S랭크 스킬북 남발) — 등급 어휘·등급별 가격 밴드를 스키마가 정하고,
//     밴드 밖 진열품은 시스템이 거부/클램프한다
//   · 가격 계산 — 결제·잔액·수량은 전부 엔진이 결정적으로 처리한다 (숫자는 시스템이)
//
// 거래 내역의 수명 (유저 설계: "영원히 쌓지 말고 다음 인풋에 싣고 비워라"):
//   · meta.pendingNotifies — 다음 전송에 [이벤트]로 실리고 자동 소거 (서사 반영 통로)
//   · meta.lastChanges — 보조 이중 계산 방지 원장 (매 턴 교체되는 기존 인프라)
//   · state.shop.log — 패널 표시용 최근 6건 (AI에게는 안 감)
//
// 재고의 수명:
//   · state.shop.stock — 스냅샷에 실려 리롤과 함께 되감김. 빈 동안만 턴 피기백으로 자동 입고,
//     그 뒤는 패널 [새로고침]으로만 물갈이 (매턴 토큰 비용 0)
//   · buying — 매입 시세판 (마정석 시세 등). 여기 있는 물건은 감정 없이 즉시 판매
//
// 스키마 (옵트인):
//   shop: { label, icon, currency(필수), buyTo(필수), sellFrom?, categories?, grades?,
//           bands?, sellRate?, maxStock?, perCat?, guide?, when?, css?, exchange? }
//
// 환전 (v0.97): exchange: { var, rate, spread?, label? } — 상점 통화 ↔ 다른 지갑 변수.
//   1통화 = rate(상대 지갑 단위). spread가 암거래 수수료: 살 때 rate×(1+spread),
//   팔 때 rate×(1-spread). 계산은 전부 엔진 (환율 뇌절 방지 — 보조 호출 0).
//   v1.3.0: 배열 허용 — exchange: [{...}, {...}] 창구 여러 개 (원↔달러↔엔). 객체는 1개짜리로 정규화.
//
// 표기 단위 (v1.3.0): units: [{ label, ratio }] — 골드/실버/코퍼는 화폐 3개가 아니라
//   돈 하나의 표기 사다리다. 지갑·계산은 언제나 최소 단위 정수 하나, 표기만 엔진이 쪼갠다
//   (123456 → "12골드 34실버 56코퍼"). 지갑 변수를 단위마다 쪼개면 "어느 지갑에 넣지"
//   뇌절 표면만 늘어난다 — 그 길을 구조로 막는 장치. 최소 단위 ratio 1 필수 (잔돈 표기).
//
// 다중 상점 (v1.4.0): shops: [{ id, ...단수와 같은 필드 }] (최대 4, id 필수) —
//   무기점은 골드, 암시장은 달러 같은 세계. 상점마다 지갑·재고·카테고리·when이 독립이고
//   우상단 버튼도 하나씩 (when이 닫히면 그 상점 버튼만 숨는다).
//   · 상태: 단수는 예전 그대로 state.shop, 배열은 state.shops[id] — 옛 세이브 무접촉.
//     단수→배열 전환 시 첫 상점이 state.shop을 물려받는다 (진열 유실 방지).
//   · 첫 입고 피기백은 턴당 한 상점 (재고 빈 첫 상점부터 차례로) — 프롬프트 비대 방지.
//     다상점이면 응답에 "id" 에코를 요구해 applyStock이 그 상점으로 라우팅한다.
//   · shop과 shops를 같이 쓰는 것은 검증이 거부한다 (2호점은 shops로 통일).

const { evaluate, truthy } = require('./expr');

// 상시 재고 (v1.7.14): staples: [{ name, cat?, grade?, price?, note? }] (최대 20) — 보조가 못 빼는 고정 진열.
//   계기(아틀리에): 조합서 재료는 정해져 있는데 진열이 매번 랜덤이라 기본 재료조차 "오늘은 없다"가 됐다.
//   원작 아틀리에처럼 기본 재료는 상점에 늘 있고, 변동 진열은 그 밖의 것만. 상태가 아니라 설정에서 나오므로
//   물갈이·리롤·세이브와 무관하고 수량 무제한. 가격은 밴드 클램프, 없으면 등급 밴드 중간값. 패널은 "늘 있는 것 /
//   오늘의 물건" 두 묶음으로 나눠 그리고, 입고 지시는 "상시 재고는 다시 넣지 마라" — 겹치는 이름은 sanitizeStock이 거른다.

const CAPS = {
  NAME: 30, NOTE: 60, CAT: 12, STOCK_MAX: 48, BUYING_MAX: 12, LOG_MAX: 6,
  QTY_MAX: 9, PRICE_MAX: 100000000, STAPLES_MAX: 20,
};

/** 환전 창구 정규화 — 객체·배열 모두 받아 유효한 창구 배열로 (최대 4, var 중복은 선착) */
function normalizeExchanges(raw) {
  const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out = [];
  const seen = new Set();
  for (const e of arr) {
    if (out.length >= 4) break;
    if (!e || typeof e !== 'object') continue;
    if (typeof e.var !== 'string' || !e.var || seen.has(e.var)) continue;
    if (typeof e.rate !== 'number' || !isFinite(e.rate) || e.rate <= 0) continue;
    seen.add(e.var);
    out.push({
      var: e.var,
      rate: e.rate,
      spread: typeof e.spread === 'number' ? Math.max(0, Math.min(0.9, e.spread)) : 0.2,
      label: typeof e.label === 'string' && e.label.trim() ? e.label.trim() : '환전',
    });
  }
  return out;
}

/** 표기 단위 정규화 — 내림차순 정렬, 최소 단위 ratio 1이 없으면 통째 무효 (잔돈 표기 불가) */
function normalizeUnits(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  const seen = new Set();
  for (const u of raw) {
    if (out.length >= 4) break;
    if (!u || typeof u !== 'object') continue;
    const label = String(u.label ?? '').trim().slice(0, 8);
    const ratio = Math.round(Number(u.ratio));
    if (!label || !isFinite(ratio) || ratio < 1 || seen.has(ratio)) continue;
    seen.add(ratio);
    out.push({ label, ratio });
  }
  out.sort((a, b) => b.ratio - a.ratio);
  if (!out.length || out[out.length - 1].ratio !== 1) return null;
  return out;
}

function parseShopBody(s, id) {
  if (!s || typeof s !== 'object') return null;
  if (typeof s.currency !== 'string' || !s.currency) return null;
  if (typeof s.buyTo !== 'string' || !s.buyTo) return null;
  const exchanges = normalizeExchanges(s.exchange);
  const cfg = {
    id,
    label: typeof s.label === 'string' && s.label.trim() ? s.label.trim() : '상점',
    icon: typeof s.icon === 'string' && s.icon.trim() ? s.icon.trim() : '🛒',
    currency: s.currency,
    buyTo: s.buyTo,
    sellFrom: typeof s.sellFrom === 'string' && s.sellFrom ? s.sellFrom : null,
    categories: Array.isArray(s.categories) && s.categories.length
      ? s.categories.map((c) => String(c).slice(0, CAPS.CAT)).slice(0, 8) : ['일반'],
    grades: Array.isArray(s.grades) && s.grades.length ? s.grades.map(String) : null,
    bands: (s.bands && typeof s.bands === 'object') ? s.bands : null,  // { 등급: [최소, 최대] }
    sellRate: typeof s.sellRate === 'number' ? Math.max(0.1, Math.min(1, s.sellRate)) : 0.5,
    // 시세 (v1.7.8) — 식 하나(전 품목) 또는 { 카테고리: 식, '*': 기본(매입·미분류) }. 진열가는 보조가 밴드 안에서
    // 정한 원가 그대로 두고, 화면·결제·매입 때 배율만 얹는다 — 상태가 바뀌면 같은 재고의 값이 바로 달라진다.
    priceMul: (typeof s.priceMul === 'string' && s.priceMul.trim()) ? s.priceMul.trim()
      : (s.priceMul && typeof s.priceMul === 'object' && !Array.isArray(s.priceMul)) ? s.priceMul : null,
    maxStock: Math.max(4, Math.min(CAPS.STOCK_MAX, s.maxStock ?? 18)),
    // 카테고리마다 몇 개씩 채울지 [min, max]. 없으면 총량("8~maxStock개")만 지시한다.
    // 계기: 얼헌 실사고 — 총량 지시만으로는 모델이 카테고리당 1~2개로 뭉개서 진열이 휑했다.
    perCat: (Array.isArray(s.perCat) && s.perCat.length === 2
      && Number.isInteger(s.perCat[0]) && Number.isInteger(s.perCat[1]) && s.perCat[0] >= 1)
      ? [Math.min(s.perCat[0], s.perCat[1], 9), Math.min(Math.max(s.perCat[0], s.perCat[1]), 9)]
      : null,
    guide: typeof s.guide === 'string' ? s.guide : '',
    when: typeof s.when === 'string' ? s.when : '',
    css: typeof s.css === 'string' ? s.css : '',
    units: normalizeUnits(s.units),
    exchanges,
    exchange: exchanges[0] ?? null,   // 하위호환 — 기존 소비처("환전 창구가 있나" 판단 등)
  };
  cfg.staples = normalizeStaples(s.staples, cfg);
  return cfg;
}

/** 상시 재고 정규화 (v1.7.14) — 카테고리·등급은 어휘 안으로, 가격은 밴드 클램프(없으면 등급 밴드 중간값, 그것도 없으면 탈락).
 *  id는 'st:N' — 진열(state.stock)의 숫자 id와 겹치지 않아 buy()가 한 인자로 둘을 가른다. 이름 중복은 선착 */
function normalizeStaples(raw, cfg) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const it of raw) {
    if (out.length >= CAPS.STAPLES_MAX) break;
    if (!it || typeof it !== 'object') continue;
    const name = cut(it.name, CAPS.NAME);
    if (!name || seen.has(name)) continue;
    const cat = cfg.categories.includes(cut(it.cat, CAPS.CAT)) ? cut(it.cat, CAPS.CAT) : cfg.categories[0];
    let grade = it.grade != null ? cut(it.grade, 12) : null;
    if (cfg.grades) grade = grade && cfg.grades.includes(grade) ? grade : cfg.grades[0];
    let price = null;
    if (typeof it.price === 'number') price = clampPrice(cfg, grade, it.price);
    else if (cfg.bands && grade && cfg.bands[grade]) price = Math.round((cfg.bands[grade][0] + cfg.bands[grade][1]) / 2);
    if (price == null) continue;
    seen.add(name);
    out.push({ id: `st:${out.length}`, cat, name, grade, price, qty: null, note: cut(it.note, CAPS.NOTE) || null, staple: true });
  }
  return out;
}

/** 상점 구성 전부 (v1.4.0) — 단수 shop은 id null(상태 state.shop), shops[]는 id(상태 state.shops[id]) */
function shopConfigs(schema) {
  if (Array.isArray(schema?.shops)) {
    const out = [];
    const seen = new Set();
    schema.shops.slice(0, 4).forEach((s, i) => {
      const id = (s && typeof s.id === 'string' && s.id.trim()) ? s.id.trim().slice(0, 24) : `s${i}`;
      if (seen.has(id)) return;           // 중복 id는 선착 우선 (검증이 오류로 안내)
      const cfg = parseShopBody(s, id);
      if (cfg) { seen.add(id); out.push(cfg); }
    });
    return out;
  }
  const one = parseShopBody(schema?.shop, null);
  return one ? [one] : [];
}

/** 대표/지정 상점 — shopId 생략 = 첫 상점 (v1.3 이하 소비처 하위호환) */
function shopConfig(schema, shopId) {
  const list = shopConfigs(schema);
  if (!list.length) return null;
  return shopId != null ? (list.find((c) => c.id === shopId) ?? null) : list[0];
}

/** 금액 표기 — units 사다리로 "12골드 34실버 56코퍼". 계산은 언제나 최소 단위 정수 하나다 */
function fmtMoney(cfg, n) {
  let v = Math.round(Number(n) || 0);
  const units = cfg?.units;
  if (!units) return String(v);
  const sign = v < 0 ? '-' : '';
  v = Math.abs(v);
  const parts = [];
  for (const u of units) {
    const q = Math.floor(v / u.ratio);
    v -= q * u.ratio;
    if (q > 0) parts.push(`${q}${u.label}`);
  }
  if (!parts.length) parts.push(`0${units[units.length - 1].label}`);
  return sign + parts.join(' ');
}

function initShop() { return { seq: 1, stock: [], buying: [], log: [], stocked: false }; }

function repairShop(s) {
  s.buying = Array.isArray(s.buying) ? s.buying : [];
  s.log = Array.isArray(s.log) ? s.log : [];
  if (typeof s.seq !== 'number' || !isFinite(s.seq)) s.seq = 1 + s.stock.reduce((m, x) => Math.max(m, x.id || 0), 0);
  return s;
}

/** 레거시 단수 상태 (state.shop) — v1.3 이하 소비처 하위호환 */
function ensureShop(state) {
  const sh = state.shop;
  if (!sh || typeof sh !== 'object' || !Array.isArray(sh.stock)) state.shop = initShop();
  return repairShop(state.shop);
}

/** cfg별 상점 상태 — 단수(id null)=state.shop, 배열=state.shops[id] (없으면 초기화) */
function shopStateOf(state, cfg) {
  if (!cfg || cfg.id == null) return ensureShop(state);
  if (!state.shops || typeof state.shops !== 'object' || Array.isArray(state.shops)) state.shops = {};
  let s = state.shops[cfg.id];
  if (!s || typeof s !== 'object' || !Array.isArray(s.stock)) s = state.shops[cfg.id] = initShop();
  return repairShop(s);
}

/** 전 상점 상태 보장 + 단수→배열 전환 이관 — initState·reconcile이 부른다 */
function ensureShops(schema, state) {
  const list = shopConfigs(schema);
  if (!list.length) return;
  // 단수 → 배열 전환: 옛 state.shop(진열·시세·로그)을 첫 상점이 물려받는다 (진열 유실 방지)
  if (list[0].id != null && state.shop && Array.isArray(state.shop.stock)
    && !(state.shops && state.shops[list[0].id])) {
    state.shops = (state.shops && typeof state.shops === 'object' && !Array.isArray(state.shops)) ? state.shops : {};
    state.shops[list[0].id] = state.shop;
    delete state.shop;
  }
  for (const cfg of list) shopStateOf(state, cfg);
}

function shopOpen(cfg, schema, vars, makeLookup) {
  if (!cfg.when) return true;
  try { return truthy(evaluate(cfg.when, makeLookup(schema, vars), null)); }
  catch { return true; }
}

const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** 가격을 등급 밴드로 클램프. 등급 어휘가 밴드 밖이면 null(거부) */
function clampPrice(cfg, grade, price) {
  let p = Math.round(Number(price));
  if (!isFinite(p) || p < 0) return null;
  p = Math.min(p, CAPS.PRICE_MAX);
  if (cfg.bands && grade && cfg.bands[grade]) {
    const [lo, hi] = cfg.bands[grade];
    p = Math.max(lo, Math.min(hi, p));
  }
  return p;
}

/** 보조가 준 재고를 규격으로 거른다 — 뇌절 방지의 실무 지점 */
function sanitizeStock(cfg, raw) {
  const out = { stock: [], buying: [], rejected: [] };
  if (!raw || typeof raw !== 'object') return out;
  for (const it of Array.isArray(raw.stock) ? raw.stock : []) {
    if (out.stock.length >= cfg.maxStock) break;
    if (!it || typeof it !== 'object') continue;
    const name = cut(it.name, CAPS.NAME);
    if (!name) continue;
    // 상시 재고와 같은 이름은 변동 진열에 못 들어온다 — 두 묶음이 겹치면 "늘 있는 것"의 뜻이 없다 (v1.7.14)
    if (cfg.staples.some((st) => st.name === name)) { out.rejected.push(`${name} (상시 재고와 겹침)`); continue; }
    let grade = it.grade != null ? cut(it.grade, 12) : null;
    // 등급 어휘 통제 — 스키마에 없는 등급(레전더리 등)은 그 항목째 거부한다
    if (cfg.grades && grade && !cfg.grades.includes(grade)) { out.rejected.push(`${name} (등급 '${grade}')`); continue; }
    if (cfg.grades && !grade) grade = cfg.grades[0];
    const price = clampPrice(cfg, grade, it.price);
    if (price == null) { out.rejected.push(`${name} (가격 불명)`); continue; }
    const cat = cfg.categories.includes(cut(it.cat, CAPS.CAT)) ? cut(it.cat, CAPS.CAT) : cfg.categories[0];
    const qty = Number.isInteger(it.qty) && it.qty >= 1 ? Math.min(it.qty, CAPS.QTY_MAX) : null; // null = 무제한
    out.stock.push({ cat, name, grade, price, qty, note: cut(it.note, CAPS.NOTE) || null });
  }
  for (const b of Array.isArray(raw.buying) ? raw.buying : []) {
    if (out.buying.length >= CAPS.BUYING_MAX) break;
    if (!b || typeof b !== 'object') continue;
    const name = cut(b.name, CAPS.NAME);
    const price = clampPrice(cfg, null, b.price);
    if (!name || price == null) continue;
    out.buying.push({ name, price });
  }
  return out;
}

/** 재고 통째 교체 (물갈이) — 상점 진열창은 델타가 아니라 교체가 맞다.
 *  대상 상점: shopId 지정(패널 새로고침) > raw.id 에코(다상점 피기백) > 재고 빈 첫 상점 > 첫 상점 */
function applyStock(schema, state, raw, shopId, makeLookupFn = null) {
  const list = shopConfigs(schema);
  if (!list.length) return { stocked: 0 };
  let cfg = shopId != null ? list.find((c) => c.id === shopId)
    : (raw && typeof raw.id === 'string') ? list.find((c) => c.id === raw.id) : null;
  if (!cfg) {
    const empty = (c) => { const s = c.id == null ? state.shop : state.shops?.[c.id]; return !s?.stocked && !s?.stock?.length; };
    // 열린(when) 빈 상점 먼저 (v1.14.5) — auxSpec이 요청한 곳과 같아야 한다. 전엔 닫힌 빈 상점에 들어갔다
    cfg = list.find((c) => empty(c) && (!makeLookupFn || shopOpen(c, schema, state.vars, makeLookupFn))) ?? list.find(empty) ?? list[0];
  }
  const shop = shopStateOf(state, cfg);
  const clean = sanitizeStock(cfg, raw);
  if (!clean.stock.length && !clean.buying.length) return { stocked: 0, rejected: clean.rejected };
  shop.stock = clean.stock.map((it) => ({ id: shop.seq++, ...it }));
  if (clean.buying.length) shop.buying = clean.buying;
  shop.stocked = true;
  return { stocked: clean.stock.length, buying: clean.buying.length, rejected: clean.rejected };
}

/** 거래 공통 마무리 — 통지(다음 턴 서사) + 원장(이중 계산 방지) + 패널 로그(회전) */
function logTx(cfg, state, line, shopSt) {
  const m = state.meta;
  m.pendingNotifies = m.pendingNotifies || [];
  m.pendingNotifies.push(`[${cfg.label}] ${line} 이번 서사에 자연스럽게 반영하라 — 수치 정산은 이미 끝났다.`);
  m.lastChanges = [...(m.lastChanges || []), `${cfg.label}: ${line}`].slice(-12);
  const shop = shopSt ?? shopStateOf(state, cfg);
  shop.log = [`${line}`, ...shop.log].slice(0, CAPS.LOG_MAX);
}

// 수량은 "이름 N" — 빈칸 하나와 끝 숫자. 이름이 그 꼴로 끝나는 물건("콜트 45")은 하나일 때도 "콜트 45 1"로 적는다 (v1.59.0) — 안 적으면 45자루로 읽혀 45번 팔렸다
const COUNTED = /^(.*)\s(\d+)$/;
const shownName = (it) => (it.grade ? `${it.name} (${it.grade})` : it.name);

/** 소지 목록에 구매품 합류 — "이름 (등급)" 또는 기존 "… N" 끝수 증가 */
function mergeIntoList(list, display, maxItems) {
  for (let i = 0; i < list.length; i++) {
    const item = list[i], m = item === display ? null : item.match(COUNTED);
    if (item === display || (m && m[1] === display)) { list[i] = `${display} ${(m ? Number(m[2]) : 1) + 1}`; return true; }
  }
  if (list.length >= maxItems) return false;
  list.push(COUNTED.test(display) ? `${display} 1` : display);
  return true;
}

// ── 시세 배율 (v1.7.8) ──
// lookup은 engine.makeLookup(schema, vars) — 순환 require를 피해 호출자가 넘긴다 (shopOpen과 같은 규약).
// 값은 0.2~5로 묶는다 — 식이 깨지거나 0이면 1 (시세 때문에 상점이 죽지 않게).
function priceMulFor(cfg, cat, lookup) {
  if (!cfg?.priceMul || typeof lookup !== 'function') return 1;
  const src = typeof cfg.priceMul === 'string' ? cfg.priceMul : (cfg.priceMul[cat] ?? cfg.priceMul['*'] ?? null);
  if (src == null || String(src).trim() === '') return 1;
  try {
    const v = Number(evaluate(String(src), lookup, null));
    return isFinite(v) && v > 0 ? Math.max(0.2, Math.min(5, v)) : 1;
  } catch { return 1; }
}
/** 진열 항목의 실제 값 (원가 × 시세). 화면·결제가 같은 함수를 본다 */
function effectivePrice(cfg, it, lookup) {
  return Math.max(1, Math.round((Number(it.price) || 0) * priceMulFor(cfg, it.cat, lookup)));
}
/** 패널 머리 "시세" 줄 재료 — 1이 아닌 카테고리만 [[카테고리, 배율]] ('*'는 '매입') */
function priceMulTable(cfg, lookup) {
  const out = [];
  if (!cfg?.priceMul) return out;
  const cats = typeof cfg.priceMul === 'string' ? ['*'] : [...cfg.categories, '*'];
  for (const c of cats) {
    const m = priceMulFor(cfg, c, lookup);
    if (Math.abs(m - 1) > 0.005) out.push([c === '*' ? (typeof cfg.priceMul === 'string' ? '전체' : '매입') : c, m]);
  }
  return out;
}

/** 구매 — 결정적, 보조 호출 없음. 반환 { ok, reason?, line? }. makeLookup(v1.7.8)은 시세 배율용 — 없으면 원가 */
function buy(schema, state, itemId, shopId, makeLookup) {
  const cfg = shopConfig(schema, shopId);
  if (!cfg) return { ok: false, reason: '상점 없음' };
  const shop = shopStateOf(state, cfg);
  // 상시 재고('st:N')는 설정에서, 변동 진열(숫자 id)은 상태에서 — 결제·합류는 같은 길 (v1.7.14)
  const it = typeof itemId === 'string' && itemId.startsWith('st:')
    ? cfg.staples.find((x) => x.id === itemId)
    : shop.stock.find((x) => x.id === itemId);
  if (!it) return { ok: false, reason: '이미 팔린 물건이에요' };
  const wallet = Number(state.vars[cfg.currency]) || 0;
  const price = typeof makeLookup === 'function' ? effectivePrice(cfg, it, makeLookup(schema, state.vars)) : it.price;
  if (wallet < price) return { ok: false, reason: `잔액 부족 (${fmtMoney(cfg, wallet)} < ${fmtMoney(cfg, price)})` };
  const listDef = (schema.vars || []).find((v) => v.id === cfg.buyTo);
  const list = Array.isArray(state.vars[cfg.buyTo]) ? [...state.vars[cfg.buyTo]] : [];
  const display = shownName(it);
  if (!mergeIntoList(list, display, listDef?.maxItems ?? 20)) {
    return { ok: false, reason: '소지품이 가득 찼어요' };
  }
  state.vars[cfg.currency] = wallet - price;
  state.vars[cfg.buyTo] = list;
  if (it.qty != null) { it.qty -= 1; if (it.qty <= 0) shop.stock = shop.stock.filter((x) => x.id !== itemId); }
  const line = `「${display}」 구매 (-${fmtMoney(cfg, price)}).`;
  logTx(cfg, state, line, shop);
  return { ok: true, line };
}

/** 시세판 대조 — sellFrom 목록 항목이 즉시 판매 가능한가. 반환 매입가 또는 null */
function quoteFor(shop, itemText) {
  const base = String(itemText).replace(/\s*\d+$/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  for (const b of shop.buying) {
    if (base === b.name || base.includes(b.name) || b.name.includes(base)) return b.price;
  }
  return null;
}

/** 판매 — 시세판 매치는 즉시, 아니면 감정가(보조)가 와야 한다. price = 감정가(원가 기준) */
function sell(schema, state, itemText, appraised = null, shopId, makeLookup) {
  const cfg = shopConfig(schema, shopId);
  if (!cfg || !cfg.sellFrom) return { ok: false, reason: '매입 창구 없음' };
  const shop = shopStateOf(state, cfg);
  const list = Array.isArray(state.vars[cfg.sellFrom]) ? [...state.vars[cfg.sellFrom]] : [];
  const idx = list.indexOf(itemText);
  if (idx < 0) return { ok: false, reason: '가지고 있지 않은 물건이에요' };
  const quoted = quoteFor(shop, itemText);
  const gross = quoted != null ? quoted
    : appraised != null ? clampPrice(cfg, null, appraised) : null;
  if (gross == null) return { ok: false, needAppraisal: true };
  // 시세판 가격은 이미 매입가, 감정가는 sellRate를 물린다. 시세 배율('*')은 둘 다에 (v1.7.8)
  const mul = typeof makeLookup === 'function' ? priceMulFor(cfg, '*', makeLookup(schema, state.vars)) : 1;
  const payout = Math.max(1, Math.round((quoted != null ? quoted : gross * cfg.sellRate) * mul));
  // 끝수 수량("… N")이면 하나만 깎고, 아니면 항목 제거. 지금 파는 물건의 이름 그대로면 끝 숫자도 이름이다 (옛 세이브의 "콜트 45")
  const named = shopConfigs(schema).some((c) => [...c.staples, ...shopStateOf(state, c).stock].some((it) => shownName(it) === itemText));
  const m = named ? null : itemText.match(COUNTED);
  if (m && Number(m[2]) > 1) list[idx] = `${m[1]} ${Number(m[2]) - 1}`;
  else list.splice(idx, 1);
  state.vars[cfg.sellFrom] = list;
  state.vars[cfg.currency] = (Number(state.vars[cfg.currency]) || 0) + payout;
  const line = `「${m ? m[1] : itemText}」 판매 (+${fmtMoney(cfg, payout)}).`;
  logTx(cfg, state, line, shop);
  return { ok: true, line, payout };
}

/** 창구 선택 — varId를 주면 그 상대 지갑의 창구, 없으면 첫 창구 (v1.2 이하 호환) */
function exchangePair(cfg, varId) {
  const list = cfg?.exchanges ?? [];
  if (!list.length) return null;
  return varId ? (list.find((e) => e.var === varId) ?? null) : list[0];
}

/** 단위당 환율 — buy: 통화 1을 사는 값(상대 지갑), 팔 때: 통화 1을 판 값. spread가 암거래 수수료 */
function exchangeRates(cfg, varId) {
  const ex = exchangePair(cfg, varId);
  if (!ex) return null;
  return {
    buy: Math.max(1, Math.ceil(ex.rate * (1 + ex.spread))),
    sell: Math.max(1, Math.floor(ex.rate * (1 - ex.spread))),
  };
}

/** 환전 — 결정적, 보조 호출 없음. dir 'buy' = 통화 사기(상대 지갑 지불) / 'sell' = 통화 팔기 */
function exchange(schema, state, qty, dir, varId, shopId) {
  const cfg = shopConfig(schema, shopId);
  const pair = exchangePair(cfg, varId);
  if (!cfg || !pair) return { ok: false, reason: '환전 창구 없음' };
  const rates = exchangeRates(cfg, pair.var);
  const n = Math.floor(Number(qty));
  if (!isFinite(n) || n < 1) return { ok: false, reason: '수량은 1 이상 정수' };
  if (n > 1000000) return { ok: false, reason: '한 번에 백만까지만' };
  const label = (id) => (schema.vars || []).find((v) => v.id === id)?.label ?? id;
  const curVal = Number(state.vars[cfg.currency]) || 0;
  const exVal = Number(state.vars[pair.var]) || 0;
  let line;
  if (dir === 'buy') {
    const cost = n * rates.buy;
    if (exVal < cost) return { ok: false, reason: `${label(pair.var)} 부족 (${exVal} < ${cost})` };
    state.vars[cfg.currency] = curVal + n;
    state.vars[pair.var] = exVal - cost;
    line = `${label(cfg.currency)} +${fmtMoney(cfg, n)} (${label(pair.var)} -${cost}).`;
  } else {
    if (curVal < n) return { ok: false, reason: `${label(cfg.currency)} 부족 (${fmtMoney(cfg, curVal)} < ${fmtMoney(cfg, n)})` };
    const gain = n * rates.sell;
    state.vars[cfg.currency] = curVal - n;
    state.vars[pair.var] = exVal + gain;
    line = `${label(cfg.currency)} -${fmtMoney(cfg, n)} (${label(pair.var)} +${gain}).`;
  }
  // 통지 접두는 환전 창구 이름 — 상점 본체와 다른 장소일 수 있다 (얼헌: 알터 스토어 ≠ 암시장)
  logTx({ ...cfg, label: pair.label }, state, line);
  return { ok: true, line };
}

const bandsText = (cfg) => cfg.bands
  ? Object.entries(cfg.bands).map(([g, [lo, hi]]) => `${g} ${lo}~${hi}`).join(' / ')
  : null;

/** 입고 지시 본문 — 턴 피기백(빈 재고 자동 입고)과 수동 새로고침이 같은 규격을 쓴다 */
function stockSpecBody(cfg) {
  const stockLine = cfg.perCat
    ? `- "shop" 필드로 진열 상품("stock")을 카테고리마다 ${cfg.perCat[0]}~${cfg.perCat[1]}개씩 채워라`
      + ` (빈 카테고리 금지, 총 최대 ${cfg.maxStock}개). 매입 시세판("buying")은 3~${CAPS.BUYING_MAX}개.`
    : `- "shop" 필드로 진열 상품("stock") ${Math.min(8, cfg.maxStock)}~${cfg.maxStock}개와 매입 시세판("buying") 3~${CAPS.BUYING_MAX}개를 내라.`;
  const smallest = cfg.units ? cfg.units[cfg.units.length - 1] : null;
  const ladder = cfg.units
    ? cfg.units.slice(0, -1).map((u) => `1${u.label}=${u.ratio}${smallest.label}`).join(', ')
    : null;
  return [
    stockLine,
    // 상시 재고 (v1.7.14) — 시스템이 늘 진열하니 변동 진열에 다시 넣지 않게. 겹치면 sanitizeStock이 거른다
    cfg.staples.length ? `- 상시 재고(시스템이 늘 진열한다 — 다시 넣지 마라, 변동 상품은 이것 밖의 것): ${cfg.staples.map((s) => s.name).join(' · ')}.` : null,
    `- 카테고리(cat)는 다음 중에서만: ${cfg.categories.join(' | ')}.${cfg.perCat ? '' : ' 카테고리마다 골고루.'}`,
    cfg.grades ? `- 등급(grade)은 다음 중에서만: ${cfg.grades.join(' | ')}. 그 밖의 등급은 시스템이 거부한다.` : null,
    bandsText(cfg) ? `- 가격 밴드 (시스템이 강제한다): ${bandsText(cfg)}.` : null,
    smallest ? `- 가격(price)은 최소 단위(${smallest.label}) 정수 하나로 적어라 — 단위 표기는 시스템이 한다${ladder ? ` (${ladder})` : ''}.` : null,
    cfg.guide ? `- ${cfg.guide}` : null,
    '- 한정 수량 상품은 "qty"(1~9)를 달아라 (없으면 무제한). note는 한 줄 설명 (선택).',
    '- shop 형식: {"stock":[{"cat","name","grade","price","qty","note"}],"buying":[{"name","price"}]}',
  ].filter((x) => x !== null);
}

/** 턴 피기백 — 재고가 빈 동안만 (첫 입고). 이후 물갈이는 패널 버튼으로만.
 *  다상점은 턴당 한 곳(재고 빈 첫 상점부터 차례로 — 프롬프트 비대 방지) + id 에코 요구 */
function auxSpec(schema, state, makeLookup, addBudget) {
  const list = shopConfigs(schema);
  for (const cfg of list) {
    const shop = cfg.id == null ? state.shop : state.shops?.[cfg.id];   // 읽기 전용 (초기화는 엔진 몫)
    if (shop?.stocked || shop?.stock?.length) continue;
    if (!shopOpen(cfg, schema, state.vars, makeLookup)) continue;
    addBudget?.(2400);
    const idLine = list.length > 1
      ? [`- "shop" 객체에 "id": "${cfg.id}"를 그대로 포함하라 — 이번 입고는 ${cfg.label} 하나만이다.`] : [];
    return ['', `[${cfg.label} — 시스템 상점 첫 입고] (필수 항목)`, ...idLine, ...stockSpecBody(cfg)].join('\n');
  }
  return '';
}

/** 패널 인터랙션 프롬프트 — restock(물갈이) / appraise(감정). payload.shopId로 대상 지정 */
function interactionPrompt(schema, state, kind, payload = {}) {
  const cfg = shopConfig(schema, payload.shopId);
  if (!cfg) return null;
  const shop = shopStateOf(state, cfg);
  if (kind === 'appraise') {
    return [
      `너는 "${cfg.label}"의 감정사다. 아래 물건의 매입 원가를 정하라.`,
      cfg.guide ? cfg.guide : null,
      bandsText(cfg) ? `가격 밴드 감각: ${bandsText(cfg)}.` : null,
      payload.narrative ? '[이야기 맥락]' : null,
      payload.narrative ? String(payload.narrative).slice(0, 1600) : null,
      '',
      `[감정 대상] ${cut(payload.item, CAPS.NAME + 20)}`,
      '',
      '출력 형식 (JSON만, 다른 텍스트 금지): {"shop":{"appraisal":숫자}}',
    ].filter((x) => x !== null).join('\n');
  }
  // restock — 현재 진열을 참고로 주고 통째 물갈이
  return [
    `너는 "${cfg.label}" 시스템 상점이다. 진열을 새로 짜라 (전 품목 교체 — 일부는 남겨도 된다).`,
    '[지금 진열]',
    shop.stock.length ? shop.stock.map((it) => `- [${it.cat}] ${it.name}${it.grade ? ` (${it.grade})` : ''} ${it.price}`).join('\n') : '(비어 있음)',
    payload.narrative ? '[이야기 맥락]' : null,
    payload.narrative ? String(payload.narrative).slice(0, 1600) : null,
    '',
    ...stockSpecBody(cfg),
    '',
    '출력 형식 (JSON만, 다른 텍스트 금지): {"shop":{"stock":[...],"buying":[...]}}',
  ].filter((x) => x !== null).join('\n');
}

function parseInteraction(text, extractJsonObject) {
  const obj = extractJsonObject(text, 'shop');
  return obj?.shop ?? null;
}

module.exports = {
  CAPS, shopConfig, shopConfigs, initShop, ensureShop, ensureShops, shopStateOf, shopOpen,
  sanitizeStock, applyStock, buy, sell, quoteFor, mergeIntoList, clampPrice, priceMulFor, effectivePrice, priceMulTable,
  exchange, exchangeRates, exchangePair, fmtMoney, auxSpec, interactionPrompt, parseInteraction,
};
