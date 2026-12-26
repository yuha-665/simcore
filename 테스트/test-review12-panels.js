// 2026-12 점검 — 게임 패널 · 태블릿 · 보드 · 메신저 · 상점 · 의뢰판 · 달력에서 나온 것들
//   ① node — 셈과 저장되는 글을 모듈로 바로 본다   ② 크롬 — 플러그인 전체를 모의 리수에 띄워 유저가 겪는 순서대로 누른다
const fs = require('fs'), path = require('path'), R = (...p) => path.resolve(__dirname, '..', ...p), J = JSON.stringify;
const M = (n) => require(R('core', n + '.js')), read = (p) => JSON.parse(fs.readFileSync(R(p), 'utf8'));
const E = M('engine'), board = M('board'), quest = M('quest'), shop = M('shop'), cal = M('calendar'), party = M('party'), msgr = M('messenger'), stream = M('stream'), { itemExpiry } = M('expr'), { validateSchema } = M('validate'), { seededRng } = M('rng');
let pass = 0, fail = 0, n = 0;
const ck = (name, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${name}${x === '' ? '' : ` → ${x}`}`); } };
const int = (id, label, init, max, more = {}) => ({ id, label, type: 'int', init, min: 0, ...(max ? { max } : {}), ...more }), list = (id, label, init = [], more = {}) => ({ id, label, type: 'list', init, ...more });
const base = (o = {}) => ({ simcore: '0.1', meta: { name: '점검' }, vars: [int('gold', '골드', 1000, 99999)], derived: [], rules: { onTurn: [], events: [] }, directives: [], actions: [], updater: { allow: [{ id: 'gold' }] }, promptState: { template: '{gold}골드' },
  statusUI: { mode: 'auto', groups: [{ label: '지금', items: [{ var: 'gold' }] }] }, ...o });
const TIME = { start: '2026-04-01 07:30', advance: 'explicit', expose: ['date', 'clock', 'weekday', 'elapsed'] };
const fresh = (s) => { const st = E.initState(s); st.meta.setupDone = true; return st; };
const turn = (s, st) => E.outputPhase(s, E.sendPhase(s, st, { rng: seededRng('점검', ++n, 's') }).state, {}, {}, { rng: seededRng('점검', ++n, 'o') }).state;
const warns = (s) => validateSchema(JSON.parse(J(s))).warnings.map((w) => `${w.path} ${w.msg}`);

// ═══════════════════ ① node ═══════════════════

// ── 의뢰 수락 ── 수첩 한 줄의 상한을 넘으면 뒤에서 잘라 기한이 사라지거나("@17" → "@1") 다음 턴에 의뢰가 통째로 없어졌다 (얼헌)
{
  const H = read('얼헌/헌터-신안.json'), L = E.makeLookup, cap = 48;
  ck('얼헌의 수첩 한 줄은 이제 넉넉하다 — 검사가 조용하다', !warns(H).some((w) => /questBoard/.test(w)), J(warns(H).slice(0, 3)));
  H.vars.find((v) => v.id === 'quests').itemMaxLength = cap;   // 고치기 전 얼헌의 자리로 — 이미 설치한 사람은 이 상한 그대로다
  const OFFERS = [{ client: '협회', title: '마포 D급 게이트 토벌 지원', grade: 'D급', pay: 1800000, days: 3 }, { client: '협회', title: '강남역 지하상가 C급 게이트 브레이크 후속 정리', grade: 'C급', pay: 6500000, days: 2 },
    { client: '백야 길드', title: 'C급 게이트 원정대 짐꾼 겸 후위 지원', grade: 'C급', pay: 4200000, days: 5 }, { client: '한성제약 연구소', title: 'D급 마정석 30개 정기 납품 계약', grade: 'D급', pay: 2400000, days: 7 },
    { client: '이정숙(실종자 어머니)', title: '게이트에서 사라진 아들 수색', grade: 'C급', pay: 5000000, days: 4 }];
  const take = (s, o, day = 0) => {
    let st = fresh(s); if (day) st.vars.time_epoch += day * 1440;
    quest.applyOffers(s, st, { new: [o] }, { replace: true, now: quest.nowOf(s, st, L), rng: () => 0.5 });
    const now = L(s, st.vars)('elapsed'), r = quest.accept(s, st, st.questBoard.offers[0].id, L), id = s.questBoard.listVar;
    return { r, now, due: itemExpiry(r.entry), after: turn(s, st).vars[id], def: s.vars.find((v) => v.id === id) };
  };
  for (const day of [12, 140]) for (const o of OFFERS) {
    const t = take(H, o, day);
    ck(`★ 얼헌 ${day}일째 「${o.title.slice(0, 12)}…」 — 기한 ${o.days}일이 그대로 적힌다`, t.due === t.now + o.days && t.r.entry.length <= cap && t.r.entry.includes(`${o.grade} · ${o.pay}원`), J([t.r.entry, t.due, t.now + o.days]));
    ck('그 의뢰가 다음 턴에도 수첩에 있다', t.after.length === 1, J(t.after));
  }
  const short = take(H, OFFERS[0], 12); ck('짧은 의뢰는 한 글자도 안 달라진다', short.r.entry === '[협회] 마포 D급 게이트 토벌 지원 (D급 · 1800000원) @15', short.r.entry);
  ck('줄인 제목에는 줄였다는 표시가 있다', take(H, OFFERS[1], 12).r.entry.includes('…'), take(H, OFFERS[1], 12).r.entry);
  const mk = (max) => base({ vars: [int('gold', '골드', 1000, 99999), list('book', '수첩', [], max ? { itemMaxLength: max } : {})], time: TIME, rules: { onTurn: [{ list: 'book', expire: 'elapsed' }], events: [] }, updater: { allow: [{ id: 'gold' }, { id: 'book' }] }, questBoard: { listVar: 'book' } });
  const long = { client: '란타르나 상인 조합 접수원', title: '북쪽 숲에서 사라진 짐마차와 마부를 찾아 달라', grade: '필드', pay: 800, days: 3 };
  for (const max of [40, 60, null]) { const t = take(mk(max), long); ck(`★ 끝의 보수도 그대로 (한 줄 ${max || '안 적음'})`, / @3 \+800$/.test(t.r.entry) && t.r.entry.length <= (max || 40) && / @3 \+800$/.test(t.after[0]), J([t.r.entry, t.after])); }
  const tiny = take(mk(16), long); ck('자리가 아주 좁아도 기한과 보수는 남는다', tiny.due === 3 && /\+800$/.test(tiny.r.entry) && tiny.r.entry.length <= 16, tiny.r.entry);
  // 검사 — 형식의 붙박이 글자만으로 거의 차는 봇
  ck('★ 얼헌처럼 한 줄이 좁으면 검사가 알려 준다', warns(H).some((w) => /questBoard/.test(w) && w.includes('48')), J(warns(H).slice(0, 3)));
  ck('쓰다 만 봇에서도 검사가 멈추지 않는다', [{ vars: {} }, { vars: null }, { questBoard: { listVar: 'book', grades: [null] } }, { questBoard: { listVar: 'book', format: 3, bands: 'x' } }].every((o) => { try { validateSchema({ ...mk(40), ...o }); return true; } catch { return false; } }));
  for (const [name, f] of [['아틀리에', '아틀리에/공방-아틀리에.json'], ['베리디아', '베리디아/영지-변수상태창-신안.json']]) ck(`넉넉한 봇에는 말이 없다 — ${name}`, !warns(read(f)).some((w) => /questBoard/.test(w)), J(warns(read(f)).filter((w) => /questBoard/.test(w))));
}

// ── 달력 × 의뢰판 ── 같은 목록을 쓰는 봇(아틀리에)에서 달력의 ✕ 한 번이 의뢰를 벌점도 알림도 없이 지웠다
{
  const S = base({ vars: [int('gold', '골드', 1000, 99999), int('fame', '평판', 50, 100), list('quests', '의뢰', [], { maxItems: 5, itemMaxLength: 80 })], time: TIME, rules: { onTurn: [{ list: 'quests', expire: 'elapsed' }], events: [] }, updater: { allow: [{ id: 'gold' }, { id: 'quests' }] },
    calendar: { list: 'quests' }, questBoard: { label: '벽보', listVar: 'quests', cancel: [{ set: 'fame', expr: 'fame - 3' }] } });
  const st = fresh(S); quest.applyOffers(S, st, { new: [{ client: '카페 주인', title: '감기약 3병', grade: '기초', pay: 400, days: 5 }] }, { replace: true, now: quest.nowOf(S, st, E.makeLookup), rng: () => 0.5 });
  const entry = quest.accept(S, st, st.questBoard.offers[0].id, E.makeLookup).entry, plan = cal.addPlan(S, st, { year: 2026, month: 4, dom: 6, label: '영화 약속' }); st.vars.quests = [...st.vars.quests, plan.item];
  const marks = cal.monthView(S, st, { year: 2026, month: 4 }).cells[5].marks.filter((m) => m.kind === 'plan'), q = marks.find((m) => m.item === entry), p = marks.find((m) => m.item === plan.item);
  ck('★ 의뢰판에서 받은 것은 달력이 안 지운다', !cal.removePlan(S, st, entry).ok && /벽보/.test(cal.removePlan(S, st, entry).reason), J(cal.removePlan(S, st, entry)));
  ck('★ 달력이 그 자리에 어디서 취소하는지 말한다', !!q && /벽보/.test(q.held || ''), J(marks)); ck('같은 목록에 손으로 적은 약속은 지울 수 있다', cal.removePlan(S, st, plan.item).ok && !!p && !p.held, J(p));
  const bare = JSON.parse(J(S)); bare.questBoard.format = '{title}'; ck('형식에 기한이 없는 의뢰판은 달력의 약속을 제 것으로 안 본다', cal.removePlan(bare, st, plan.item).ok, J(cal.removePlan(bare, st, plan.item)));
  const solo = JSON.parse(J(S)); delete solo.questBoard; ck('의뢰판이 없는 봇은 전과 같다', cal.removePlan(solo, st, entry).ok && !cal.monthView(solo, st, { year: 2026, month: 4 }).cells[5].marks.some((m) => 'held' in m), '');
  // maxItems를 안 적은 목록은 20칸이다 — 21번째는 "✓ 등록" 뒤에 사라졌다
  const N = base({ vars: [int('gold', '골드', 1, 9), list('plans', '약속')], time: TIME, rules: { onTurn: [{ list: 'plans', expire: 'elapsed' }], events: [] }, calendar: { list: 'plans' } }), t = fresh(N);
  let ok = 0, why = ''; for (let i = 0; i < 22; i++) { const r = cal.addPlan(N, t, { year: 2026, month: 4, dom: 5 + i, label: `약속${i}` }); if (r.ok) { ok++; t.vars.plans = [...t.vars.plans, r.item]; } else why = r.reason; }
  ck('★ 칸 수를 안 적은 약속 목록도 스물이면 가득 찼다고 말한다', ok === 20 && /가득/.test(why), J([ok, why]));
}

// ── 적은 글의 줄바꿈 ── 편지 · 톡 · 게시판 글이 저장되며 한 줄로 붙었다. 프롬프트에는 전처럼 한 줄로 나간다
{
  const S = base({ vars: [int('gold', '골드', 1, 9), list('ppl', '동료', ['아린'])], messenger: { label: '서신', medium: 'letter', contactsVar: 'ppl', guide: 'x' }, board: { label: '게시판', guide: 'x' } }), st = fresh(S), cfg = msgr.msgrConfig(S);
  const id = msgr.createRoom(cfg, st, { kind: 'dm', members: ['아린'] }).id, room = () => st.msgr.rooms[0], LETTER = '아린에게\n\n잘 지내는지.\n남작 씀';
  msgr.userMsg(S, st, id, `  ${LETTER}\r\n`); ck('★ 내가 쓴 편지의 줄바꿈이 남는다', room().msgs[0].body === LETTER, J(room().msgs[0].body));
  msgr.applyDelta(S, st, [{ id, msgs: [{ from: '아린', body: '잘 받았습니다.\n\n\n\n봄에   뵙겠습니다.\n아린 드림' }] }]); ck('★ 받은 편지도', room().msgs[1].body === '잘 받았습니다.\n\n봄에 뵙겠습니다.\n아린 드림', J(room().msgs[1]?.body));
  msgr.setActive(st, id); const main = msgr.mainLine(S, st), ask = msgr.interactionPrompt(S, st, id, {});
  ck('본문 AI에게는 편지 한 통이 한 줄', main.split('\n').includes('  나: 아린에게 잘 지내는지. 남작 씀'), main); ck('답장을 부탁할 때도 한 줄', ask.includes('나: "아린에게 잘 지내는지. 남작 씀" / 아린: "잘 받았습니다. 봄에 뵙겠습니다. 아린 드림"'), ask.slice(0, 600));
  const POST = '- 탱커 한 명\n- 힐러 한 명\n\n토요일 저녁', pid = board.applyUserPost(S, st, { title: '모집', author: '나', body: POST }); board.applyDelta(S, st, { new: [{ title: '후기', body: '첫 줄\n둘째 줄' }] }, { rng: () => 0.5 });
  ck('★ 게시판에 쓴 글의 줄바꿈이 남는다', st.board.posts.find((p) => p.id === pid).body === POST, J(st.board.posts.map((p) => p.body))); ck('남이 쓴 글도', st.board.posts.some((p) => p.body === '첫 줄\n둘째 줄'), '');
  ck('현황 · 흔적은 한 줄', board.digest(st).split('\n').length === 2 && !board.userEcho(S, st, 'user_post', { postId: pid, body: POST }).includes('\n'), board.digest(st));
  ck('글자 수 상한은 전과 같다', (msgr.userMsg(S, st, id, '가\n'.repeat(900)), room().msgs.at(-1).body.length <= msgr.msgLen(cfg)), room().msgs.at(-1).body.length);
}

// ── 게시판 흔적 ── 반응이 달리면 먼저 적어 둔 줄을 그 자리에서 고친다. 벌써 전송에 실렸으면 다시 적지 않는다
{
  const S = base({ board: { label: '게시판', guide: 'x' } }), st = fresh(S), pid = board.applyUserPost(S, st, { title: '모집', author: '나', body: '탱커 구함' }); st.meta.pendingNotifies = ['앞 소식'];
  const one = board.userEcho(S, st, 'user_post', { postId: pid, body: '탱커 구함' }); st.meta.pendingNotifies.push('뒤 소식'); board.applyDelta(S, st, { re: [{ id: pid, re: [{ author: '행인', body: '저요' }] }] }, { rng: () => 0.5 });
  const two = board.userEcho(S, st, 'user_post', { postId: pid, body: '탱커 구함' }, one);
  ck('★ 흔적은 한 줄뿐이고 반응까지 담는다', st.meta.pendingNotifies.length === 3 && st.meta.pendingNotifies[1] === two && two.includes('저요') && !one.includes('저요'), J(st.meta.pendingNotifies));
  st.meta.pendingNotifies = []; ck('★ 이미 본문에 실린 흔적은 다시 안 적는다', board.userEcho(S, st, 'user_post', { postId: pid, body: '탱커 구함' }, two) === null && !st.meta.pendingNotifies.length, J(st.meta.pendingNotifies));
}

// ── postsPerTurn: 0 ── 턴마다는 조용히 두고 [새 소식]으로만 받겠다는 봇에서 그 단추가 늘 0건이었다
{
  const S = base({ board: { label: '게시판', guide: 'x', postsPerTurn: 0 } }), st = fresh(S), d = () => ({ new: [{ title: '소식', body: '내용' }, { title: '둘째', body: '내용' }] });
  ck('★ [새 소식]은 한 건을 받는다', board.applyDelta(S, st, d(), { rng: () => 0.5, asked: true }).added === 1 && st.board.posts.length === 1, J(st.board.posts.map((p) => p.title))); ck('턴 갱신은 전처럼 안 받는다', board.applyDelta(S, st, d(), { rng: () => 0.5 }).added === 0, '');
}

// ── 올리기 상한 ── 항목 max가 변수 max보다 크면 돈만 빠지고 단계는 다음 턴에 되돌아왔다
{
  const S = base({ vars: [int('gold', '골드', 1000, 9999), int('barn', '축사', 2, 3)], party: { label: '영지', points: 'gold', slots: [], items: [{ var: 'barn', label: '축사', cost: 100, max: 5 }] } }), st = fresh(S);
  const buy = () => { const r = party.applyUpgrade(S, st, 'barn'); if (r.ok) Object.assign(st.vars, r.changes); return r.ok; }, got = [buy(), buy()], it = party.partyView(S, st).tabs[0].items[0], after = turn(S, st).vars;
  ck('★ 변수 상한까지만 오르고 돈도 그만큼만 빠진다', J(got) === '[true,false]' && it.maxed && it.max === 3 && after.barn === 3 && after.gold === 900, J([got, it.max, after.barn, after.gold]));
  ck('★ 검사가 두 상한이 어긋난 것을 알려 준다', warns(S).some((w) => /items\[0\]/.test(w) && w.includes('5') && w.includes('3')), J(warns(S)));
  const same = JSON.parse(J(S)); same.party.items[0].max = 3; ck('같으면 말이 없다', !warns(same).some((w) => /items\[0\]/.test(w)), J(warns(same)));
}

// ── 이름이 숫자로 끝나는 물건 ── "콜트 45" 한 자루가 45번 팔렸고, "AK-47" 둘은 "AK- 2"가 됐다
{
  const S = base({ vars: [int('gold', '골드', 1000, 99999), list('bag', '가방')], shop: { label: '총포상', currency: 'gold', buyTo: 'bag', sellFrom: 'bag', categories: ['무기'], guide: 'x', staples: [{ name: '콜트 45', price: 100 }, { name: 'AK-47', price: 100 }, { name: '붕대', price: 10 }] } }), L = E.makeLookup;
  const sellAll = (st) => { let k = 0; while (st.vars.bag.length && k < 60 && shop.sell(S, st, st.vars.bag[0], 100, undefined, L).ok) k++; return k; }, put = (bag) => { const st = fresh(S); st.vars.bag = bag; return st; }, buy = (st, name) => { const it = shop.shopConfig(S).staples.find((x) => x.name === name) || st.shop.stock.find((x) => x.name === name); return shop.buy(S, st, it.id, undefined, L); };
  const a = put([]); buy(a, '콜트 45'); ck('★ 콜트 45 한 자루는 한 번 팔린다', sellAll(a) === 1, J(a.vars.bag));
  const b = put([]); buy(b, '콜트 45'); buy(b, '콜트 45'); ck('★ 두 자루는 두 번', b.vars.bag.length === 1 && sellAll(b) === 2, J(b.vars.bag));
  const c = put([]); buy(c, 'AK-47'); buy(c, 'AK-47'); ck('★ AK-47의 이름이 안 깨진다', J(c.vars.bag) === J(['AK-47 2']) && sellAll(c) === 2, J(c.vars.bag));
  const d = put([]); d.shop.stock = [{ id: 1, cat: '무기', name: '글록 17', grade: null, price: 50, qty: null }]; buy(d, '글록 17'); d.shop.stock = []; ck('★ 진열이 바뀐 뒤에 팔아도 한 번', sellAll(d) === 1, J(d.vars.bag));
  const o1 = put(['콜트 45']), o2 = put(['고블린 마정석 3', '붕대 2']); ck('옛 세이브 — 팔고 있는 이름 그대로면 한 자루로 읽는다', sellAll(o1) === 1, ''); buy(o2, '붕대'); ck('옛 세이브 — 끝의 수량은 전처럼 읽고 더한다', J(o2.vars.bag) === J(['고블린 마정석 3', '붕대 3']) && sellAll(o2) === 6, J(o2.vars.bag));
}

// ── 방송 후원 ── 네 번 넘게 보내면 먼저 낸 후원은 돈만 빠지고 본문에 안 실렸다
{
  const S = base({ vars: [int('gold', '골드', 1000, 9999), { id: 'live', label: '방송', type: 'bool', init: true }], vn: { on: true }, stream: { on: true, when: 'live', title: '방송', guide: 'x', send: { as: 'viewer', name: '나', give: { var: 'gold', amounts: [100], unit: '원' } } } });
  let st = fresh(S); for (const w of ['하나', '둘', '셋', '넷', '다섯']) st = E.castSend(S, st, { body: w, amount: 100 }).state; st = E.castSend(S, st, { body: '그냥 한마디', amount: 0 }).state;
  const line = stream.mainLine(S, st); ck('★ 돈을 낸 말은 몇 번이든 다 실린다', st.vars.gold === 500 && ['하나', '둘', '셋', '넷', '다섯'].every((w) => line.includes(w)), J(line.split('\n').filter((l) => /나:/.test(l)))); ck('마지막에 한 말도 같이', line.includes('그냥 한마디'), '');
  for (const w of ['두 마디', '세 마디', '네 마디']) st = E.castSend(S, st, { body: w, amount: 0 }).state; ck('후원 없는 말은 전처럼 마지막 것만 남는다', st.stream.out.filter((x) => !x.a).length <= 3 && st.stream.out.at(-1).b === '네 마디', J(st.stream.out.map((x) => x.b)));
}

// ═══════════════════ ② 크롬 ═══════════════════
const SRC = fs.readFileSync(R('simcore.plugin.js'), 'utf8');
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', R('..', 'autoqa', 'node_modules', 'playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
  }
  return null;
}

/** 리수 흉내 — 채팅 여럿. 보조의 답은 붙잡아 둘 수 있다(slow → hold) */
function mockRisu([schema, ids]) {
  const st = new Map(), copy = (x) => JSON.parse(JSON.stringify(x)), nil = async () => null;
  const W = window.M = { st, chats: ids.map((id) => ({ id, message: [], scriptstate: {}, localLore: [] })), at: 0, rep: {}, han: {}, btn: new Map(), hold: [], calls: 0, slow: false, auto: null,
    char: { chaId: 'x', name: '시험', firstMessage: '안녕', globalLore: [{ comment: '⚙simcore', content: JSON.stringify(schema) }], chats: [], chatPage: 0, additionalAssets: [] } };
  window.Risuai = { getCharacter: async () => W.char, setCharacter: async (c) => { W.char = c; }, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => W.at, getChatFromIndex: async (_a, i) => copy(W.chats[i]), setChatToIndex: async (_a, i, c) => { W.chats[i] = copy(c); },
    pluginStorage: { getItem: async (k) => st.get(k) ?? null, setItem: async (k, v) => { st.set(k, v); }, removeItem: async (k) => { st.delete(k); }, keys: async () => [...st.keys()] },
    addRisuReplacer: async (n, f) => { W.rep[n] = f; }, addRisuScriptHandler: async (n, f) => { W.han[n] = f; }, getArgument: async () => 'aux',
    runLLMModel: (r) => { W.calls++; W.asked = r.messages.map((m) => m.content).join('\n'); if (W.slow) return new Promise((ok) => W.hold.push((a) => ok(a == null ? { type: 'fail', result: '끊김' } : { type: 'success', result: a }))); return Promise.resolve({ type: 'success', result: W.auto || '{"changes":{},"reasons":{}}' }); },
    registerButton: async (m, cb) => { W.btn.set(m.id, cb); }, unregisterUIPart: async (id) => { W.btn.delete(id); }, getRootDocument: nil, requestPluginPermission: nil, getDatabase: nil, registerSetting: nil, showContainer: nil, hideContainer: nil, alert: nil, onUnload: nil,
    setChatPanel: nil, registerBodyIntercepter: nil, readImage: nil, sendChat: nil, nativeFetch: async () => { throw new Error('없음'); } };
  W.send = async (text) => { const c = W.chats[W.at]; if (c.message.at(-1)?.role !== 'user') c.message.push({ role: 'user', data: text }); return (await W.rep.beforeRequest([{ role: 'user', content: c.message.at(-1).data }], 'model')).at(-1).content; };
  W.reply = async (text) => { const i = W.at, data = await W.han.output(text); W.chats[i].message.push({ role: 'char', data }); };
  W.sess = () => window.__simcoreProfile.state().session; W.now = () => W.sess()?.current;
  W.go = async (i) => { W.at = i; await W.han.display('글\n\n⟦simcore:1⟧'); };   // 리수는 옮겨 간 채팅을 그리며 display 훅을 부른다
  W.saved = (id) => JSON.stringify([...st].filter(([k]) => k.startsWith(`sim:x:${id}:out:`)).sort());
}

async function browserPart() {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const errors = [], step = async (name, fn) => { try { await fn(); } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.message.split('\n')[0]); } };
  async function boot(schema, { ids = ['A'], w = 1280, h = 760 } = {}) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.setDefaultTimeout(4000); p.on('pageerror', (e) => errors.push(e.message));
    await p.setContent('<!DOCTYPE html><html><body></body></html>'); await p.evaluate(mockRisu, [schema, ids]); await p.addScriptTag({ content: SRC }); await p.waitForFunction(() => !!M.han.output && !!M.han.display && !!window.__simcoreProfile, null, { timeout: 20000 });
    const T = { p, wait: (ms) => p.waitForTimeout(ms), open: (id) => p.evaluate((x) => M.btn.get('simcore:util:' + x)(), id), press: (t) => p.click(`#sc-game button:has-text("${t}")`), see: async () => (await p.textContent('#sc-game')) || '', shown: () => p.evaluate(() => document.getElementById('sc-game').style.display !== 'none'),
      now: () => p.evaluate(() => JSON.parse(JSON.stringify(M.now()))), send: (t) => p.evaluate((x) => M.send(x), t), reply: (t) => p.evaluate((x) => M.reply(x), t), hold: async () => { await p.waitForFunction(() => M.hold.length > 0); }, answer: async (a) => { await p.evaluate((x) => { M.slow = false; M.hold.pop()(x); }, a); await p.waitForTimeout(60); },
      go: async (i) => { await p.evaluate((x) => M.go(x), i); await p.waitForFunction((x) => M.sess()?.chatId === M.chats[x].id, i); } };
    await p.evaluate(async () => { await M.send('안녕'); await M.reply('그가 웃었다.'); });
    return T;
  }
  const traces = (block) => block.split('\n').filter((l) => /남긴 흔적/.test(l));

  await Promise.all([
    // ── 게시판 글의 흔적 ── 반응을 기다리다 채팅을 옮기면 남의 글이 "주인공이 쓴 글"로 그 채팅에 실렸고, 다음 말을 보내면 흔적이 사라지고 직전 저장본까지 덮였다
    step('게시판 흔적', async () => {
      const T = await boot(base({ board: { label: '헌터넷', guide: 'x' }, rules: { onTurn: [], events: [{ id: 'letter', when: 'gold >= 900', once: true, effects: [], notify: '편지가 도착했다' }] } }), { ids: ['A', 'B', 'C', 'D'] }), { p } = T;
      const write = async (title, body) => { await T.open('board'); await T.press('글쓰기'); await p.fill('#sc-game [placeholder="제목"]', title); await p.fill('#sc-game [placeholder="내용"]', body); await p.evaluate(() => { M.slow = true; }); await T.press('등록'); await T.hold(); };
      // B에는 남이 쓴 1번 글이 있다
      await T.go(1); await p.evaluate(async () => { M.auto = '{"changes":{},"reasons":{},"board":{"new":[{"title":"고양이 찾습니다","author":"이웃","body":"노란 고양이"}]}}'; await M.send('안녕'); await M.reply('B의 장면'); M.auto = null; }); await T.go(0);
      await write('비밀 모임', '창고에서 봅시다'); await p.click('#sc-game .scg-x'); await T.go(1); const b0 = await p.evaluate(() => M.saved('B')); await T.answer('{"board":{"re":[{"id":1,"re":[{"author":"행인","body":"저요"}]}]}}');
      const inB = await T.send('밖으로 나간다'); ck('★ 옮겨 간 채팅에 다른 채팅의 글이 안 실린다', !traces(inB).length && await p.evaluate(() => M.saved('B')) === b0, J(traces(inB))); await T.reply('…');
      await T.go(0); const inA = await T.send('창고로 간다'); ck('★ 글을 쓴 채팅에는 흔적이 남아 있다', traces(inA).length === 1 && inA.includes('비밀 모임'), J(traces(inA))); await T.reply('…'); ck('흔적은 한 번만 실린다', !traces(await T.send('다음')).length, ''); await T.reply('…');
      // 기다리는 사이 다음 말을 보낸다 — 새 채팅에서
      await T.go(2); await p.evaluate(async () => { await M.send('안녕'); await M.reply('첫 장면.'); }); await write('짐꾼 구함', '내일 아침'); await p.click('#sc-game .scg-x');
      const first = await T.send('다음'), mid = await p.evaluate(() => M.saved('C')); await T.answer('{"board":{}}');
      ck('★ 답을 기다리는 사이 보낸 말에도 흔적이 실린다', traces(first).length === 1 && /편지가 도착했다/.test(first), J(traces(first))); ck('★ 늦게 온 반응이 저장본을 안 건드린다', await p.evaluate(() => M.saved('C')) === mid, '');
      await T.reply('아침이 왔다.'); const again = await p.evaluate(async () => { M.chats[M.at].message.pop(); return M.send('다음'); }); ck('★ 리롤해도 사건 소식과 흔적이 그대로다', /편지가 도착했다/.test(again) && traces(again).length === 1, J(again.split('\n').filter((l) => /이벤트/.test(l)).map((l) => l.slice(0, 60)))); await T.reply('아침이 왔다.');
      // 제자리에서 받은 반응은 흔적에 얹힌다 · 보조가 실패해도 흔적은 남는다
      await T.go(3); await p.evaluate(async () => { await M.send('안녕'); await M.reply('첫 장면.'); }); await write('탱커 구함', '토요일'); const id = (await T.now()).board.posts[0].id; await T.answer(J({ board: { re: [{ id, re: [{ author: '행인', body: '저요' }] }] } })); const ok = traces(await T.send('다음')); ck('제때 온 반응은 흔적에 함께 실린다', ok.length === 1 && ok[0].includes('저요'), J(ok)); await T.reply('…');
      await write('힐러 구함', '일요일'); await T.answer(null); const miss = traces(await T.send('다음')); ck('★ 보조가 답하지 못해도 쓴 글의 흔적은 남는다', miss.length === 1 && miss[0].includes('힐러 구함'), J(miss)); await T.reply('…'); await p.close();
    }),

    // ── 글칸 · 닫기 · 댓글 · 편지 ──
    step('글칸', async () => {
      const T = await boot(base({ vars: [int('gold', '골드', 1000, 99999), { id: 'gate', label: '게이트', type: 'bool', init: false }, list('ppl', '동료', ['아린', ...Array.from({ length: 29 }, (_, i) => `사람${i + 1}`)], { maxItems: 40 })], board: { label: '게시판', guide: 'x' }, messenger: { label: '서신', medium: 'letter', contactsVar: 'ppl', when: 'not gate', guide: 'x' } })), { p } = T;
      const drag = async (sel, x1) => { const r = await (await p.$(sel)).boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + 14); await p.mouse.down(); await p.mouse.move(r.x + 10, r.y + 14, { steps: 4 }); await p.mouse.move(x1, r.y + 14, { steps: 4 }); await p.mouse.up(); await T.wait(60); };
      // 긁다가 카드 밖에서 손을 떼면 판이 닫히고 쓰던 글이 날아갔다
      await T.open('board'); await T.press('글쓰기'); await p.fill('#sc-game [placeholder="제목"]', '모집'); await p.fill('#sc-game [placeholder="내용"]', '- 탱커 한 명\n- 힐러 한 명'); await drag('#sc-game [placeholder="내용"]', 60);
      ck('★ 글을 긁다가 카드 밖에서 놓아도 판이 안 닫힌다', await T.shown() && await p.inputValue('#sc-game [placeholder="내용"]') === '- 탱커 한 명\n- 힐러 한 명', '');
      await T.press('등록'); await T.wait(80); ck('★ 올린 글이 줄을 바꿔 보인다', (await p.innerText('#sc-game .scb-body')).split('\n').length === 2, J(await p.innerText('#sc-game .scb-body')));
      const say = async (t) => { await p.fill('#sc-game [placeholder^="댓글"]', t); await T.press('댓글 달기'); await T.wait(80); const r = (await T.now()).board.posts[0].re.at(-1); return `${r.author}|${r.body}`; };
      for (const [t, want] of [['오늘 12:30에 봐요', 'ㅇㅇ|오늘 12:30에 봐요'], ['좋네요 :)', 'ㅇㅇ|좋네요 :)'], ['참고 https://a.b/c', 'ㅇㅇ|참고 https://a.b/c'], ['아린: 저도요', '아린|저도요']]) { const got = await say(t); ck(`${/^아린/.test(t) ? '' : '★ '}댓글 "${t}"`, got === want, got); }
      await p.mouse.click(60, 400); ck('배경을 누르면 전처럼 닫힌다', !(await T.shown()), '');
      // 편지 — 줄바꿈 · 통신 두절 · 고르던 자리
      await T.open('msgr'); await T.press('새 방'); await p.evaluate(() => { document.querySelector('#sc-game .scg-card').scrollTop = 400; }); const top0 = await p.$eval('#sc-game .scg-card', (e) => e.scrollTop); await p.click('.scm-pick:has-text("사람20")'); const top1 = await p.$eval('#sc-game .scg-card', (e) => e.scrollTop); ck('★ 메신저 — 아래쪽 사람을 골라도 보던 자리 그대로', top0 > 100 && Math.abs(top1 - top0) < 4, J([top0, top1]));
      await p.click('.scm-pick:has-text("아린")'); await T.press('만들기'); await T.wait(60); await p.evaluate(() => { M.auto = '{"msgr":[{"id":1,"msgs":[{"from":"아린","body":"잘 받았어요.\\n아린 드림"}]}]}'; });
      await p.click('#sc-game textarea'); await p.keyboard.type('아린에게'); await p.keyboard.press('Shift+Enter'); await p.keyboard.type('잘 지내지?'); await p.keyboard.press('Enter'); await T.wait(120);
      ck('★ 편지가 쓴 대로 줄을 바꿔 보인다', J(await p.$$eval('#sc-game .scm-body', (l) => l.map((x) => x.innerText))) === J(['아린에게\n잘 지내지?', '잘 받았어요.\n아린 드림']), J(await p.$$eval('#sc-game .scm-body', (l) => l.map((x) => x.innerText))));
      await p.evaluate(() => { M.now().vars.gate = true; }); const c0 = await p.evaluate(() => M.calls); await p.fill('#sc-game textarea', '게이트 안이야'); await T.press('보내기'); await T.wait(80);
      const cut = { n: (await T.now()).msgr.rooms[0].msgs.length, calls: await p.evaluate(() => M.calls) - c0, kept: await p.inputValue('#sc-game textarea'), told: /닿지 않아요/.test(await T.see()) }; ck('★ 연락이 안 닿는 곳에서는 안 보내지고, 까닭을 알리고, 쓰던 글은 남는다', cut.n === 2 && !cut.calls && cut.kept === '게이트 안이야' && cut.told, J(cut));
      await p.evaluate(() => { M.now().vars.gate = false; }); await T.press('보내기'); await T.wait(120); ck('다시 닿으면 보내진다', (await T.now()).msgr.rooms[0].msgs.length === 4, '');
      await p.close();
    }),

    // ── 상점 ── 살 때마다 판이 맨 위로 튀어 같은 자리를 한 번 더 누르면 다른 물건이 사졌고, 새로고침한 물건은 그때 열어 둔 상점에 들어갔다
    step('상점', async () => {
      const goods = Array.from({ length: 20 }, (_, i) => ({ name: `물건${String.fromCharCode(65 + i)}`, price: 10, note: '설명 한 줄' }));
      const T = await boot(base({ vars: [int('gold', '골드', 5000, 99999), int('usd', '달러', 100, 9999), list('bag', '가방', [], { maxItems: 60 })], shops: [{ id: 'smith', label: '대장간', currency: 'gold', buyTo: 'bag', categories: ['무기', '방어구'], guide: 'x', staples: goods }, { id: 'black', label: '암시장', currency: 'usd', buyTo: 'bag', categories: ['약'], guide: 'x' }] })), { p } = T;
      const top = () => p.$eval('#sc-game .scg-card', (e) => Math.round(e.scrollTop));
      await T.open('shop_smith'); const btn = await p.$('#sc-game .sch-stock-item:has-text("물건T") .scb-btn'); await btn.scrollIntoViewIfNeeded(); const r = await btn.boundingBox(), t0 = await top();
      for (let i = 0; i < 2; i++) { await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await T.wait(150); } const t1 = await top();
      ck('★ 같은 자리를 두 번 누르면 같은 물건이 둘', J((await T.now()).vars.bag) === J(['물건T 2']) && t0 > 100 && Math.abs(t1 - t0) < 40, J([(await T.now()).vars.bag, t0, t1]));
      // 보던 자리에 그대로 서 있으니 "샀다"는 말도 그 자리에서 보여야 한다 — 긴 판에서는 알림이 화면 아래에 숨었다
      const told = () => p.$eval('#sc-game .scg-card', (c) => { const n = c.querySelector(':scope > .scg-notice'), a = c.getBoundingClientRect(), r = n?.getBoundingClientRect(); return !!r && r.top > a.top && r.bottom <= a.bottom && document.elementFromPoint(r.left + 9, r.top + r.height / 2) === n ? n.textContent : ''; });
      await p.evaluate(() => { document.querySelector('#sc-game .scg-card').scrollTop = 0; }); await p.click('#sc-game .sch-stock-item:has-text("물건B") .scb-btn'); await T.wait(80); ck('★ 긴 진열의 위쪽에서 사도 샀다는 말이 보인다', /물건B/.test(await told()) && await top() === 0, J([await told(), await top()]));
      await p.click('#sc-game .sch-tab:has-text("방어구")'); ck('다른 칸으로 가면 맨 위부터', await top() === 0, ''); await p.click('#sc-game .sch-tab:has-text("무기")');
      await p.evaluate(() => { document.querySelector('#sc-game .scg-card').scrollTop = 300; }); await p.mouse.click(5, 5); const shut = !(await T.shown()); await T.open('shop_smith'); ck('닫았다 다시 열면 맨 위부터', shut && await top() === 0, J([shut, await top()]));
      await p.evaluate(() => { const s = M.now(); s.shops.black.stock = [{ id: 1, cat: '약', name: '연막탄', grade: null, price: 5, qty: null, note: null }]; s.shops.black.stocked = true; M.slow = true; });
      await T.press('새로고침'); await T.hold(); await p.click('#sc-game .scg-x'); await T.open('shop_black'); await T.answer('{"shop":{"stock":[{"cat":"무기","name":"롱소드","price":300}],"buying":[]}}');
      const s = (await T.now()).shops; ck('★ 새로고침한 물건은 누른 상점에 들어간다', J([s.smith.stock.map((x) => x.name), s.black.stock.map((x) => x.name)]) === J([['롱소드'], ['연막탄']]), J([s.smith.stock.map((x) => x.name), s.black.stock.map((x) => x.name)])); ck('★ 다른 상점을 보고 있으면 어느 상점 소식인지 말한다', /대장간/.test(await p.textContent('#sc-game .scg-notice')), await p.textContent('#sc-game .scg-notice'));
      await p.close();
    }),

    // ── 의뢰판 · 달력 (폰) ── 의뢰 글이 한 글자씩 세로로 섰다
    step('의뢰판', async () => {
      const S = base({ vars: [int('gold', '골드', 1000, 99999), int('fame', '평판', 50, 100), list('quests', '의뢰', [], { maxItems: 5, itemMaxLength: 90 })], time: TIME, rules: { onTurn: [{ list: 'quests', expire: 'elapsed' }], events: [] }, updater: { allow: [{ id: 'gold' }, { id: 'quests' }] },
        calendar: { list: 'quests' }, questBoard: { label: '협회 벽보', listVar: 'quests', unit: '원', grades: ['D급', 'C급'], cancel: [{ set: 'fame', expr: 'fame - 3' }] } });
      const offers = Array.from({ length: 6 }, (_, i) => ({ id: 100 + i, client: '백야 길드', title: `원정대 짐꾼 겸 후위 지원 ${'가나다라마바'[i]}`, grade: 'C급', pay: 4200000, days: 5, note: '왕복 이틀이 걸린다', until: 9 }));
      for (const [w, h] of [[390, 640], [1280, 420]]) {
        const T = await boot(S, { w, h }), { p } = T; await p.evaluate((o) => { const s = M.now(); s.questBoard.offers = o; s.questBoard.stocked = true; }, offers); await T.open('quest');
        const row = await p.$$eval('#sc-game .sch-item', (l) => l.map((e) => [Math.round(e.querySelector('.sch-name').getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
        if (w === 390) ck('★ 폰 — 의뢰 제목이 한 줄 폭을 다 쓴다', row.every(([x, y]) => x > 240 && y < 130), J(row)); else ck('PC — 의뢰 한 건이 한 줄', row.every(([x, y]) => x > 200 && y < 70), J(row));
        const last = await p.$('#sc-game .sch-item:has-text("지원 바") .scb-btn'); await last.scrollIntoViewIfNeeded(); await last.click(); await T.wait(80); const st = await T.now(), entry = st.vars.quests[0] || '';
        const under = await p.$eval('#sc-game .scg-card', (c) => c.getBoundingClientRect().bottom - c.querySelector(':scope > .scg-notice').getBoundingClientRect().bottom); ck(`짧은 판의 알림은 전과 같은 자리 (${w})`, under > 12 && under < 18, under);
        ck(`수락하면 수첩으로 (${w})`, /지원 바/.test(entry) && /수주 중 \(1\)/.test(await T.see()), J(st.vars.quests));
        if (w !== 390) { await p.close(); continue; }
        // 달력 — 맡은 의뢰에는 ✕ 대신 어디서 취소하는지, 손으로 적은 약속에는 ✕
        await T.open('calendar'); await p.click('.scc-day:has(.scc-num:text-is("6"))'); await p.fill('.scc-add input', '영화 약속'); await p.click('.scc-add button'); await T.wait(80); const rows = await p.$$eval('.scc-detail .scc-entry', (l) => l.map((e) => [e.textContent, !!e.querySelector('.scc-del')]));
        ck('★ 달력 — 맡은 의뢰에는 ✕가 없고 약속에만 있다', rows.length === 2 && rows.every(([t, x]) => x === /영화/.test(t)), J(rows)); ck('★ 의뢰는 어디서 취소하는지 말한다', /협회 벽보에서/.test(await p.textContent('.scc-detail')), await p.textContent('.scc-detail'));
        await p.click('.scc-del'); await T.wait(80); ck('약속은 지워지고 의뢰는 남는다', J((await T.now()).vars.quests) === J([entry]), J((await T.now()).vars.quests));
        await p.close();
      }
    }),

    // ── 달력 색 ── 봇이 준 카드 색을 달력만 안 받아, 밝은 종이를 쓰는 봇(베리디아 · 아틀리에)의 달력이 남색 바탕에 어두운 글자로 나왔다
    step('달력 색', async () => {
      const look = (p) => p.$eval('#sc-game .scg-card', (e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.borderTopColor, c.borderTopLeftRadius, c.color].join(' | '); });
      const S = (css) => base({ vars: [int('gold', '골드', 1, 9), list('plans', '약속')], time: TIME, calendar: { list: 'plans', ...(css ? { css } : {}) } });
      const skin = '.scg-card { background:rgb(255,253,247); color:rgb(61,53,42); border:2px solid rgb(240,220,190); border-radius:20px; }';
      const A = await boot(S(skin)), B = await boot(S('')); await A.open('calendar'); await B.open('calendar');
      ck('★ 봇이 준 카드 색을 달력도 받는다', await look(A.p) === 'rgb(255, 253, 247) | rgb(240, 220, 190) | 20px | rgb(61, 53, 42)', await look(A.p));
      const plain = await look(B.p); ck('색을 안 준 봇의 달력은 전과 같다', plain.startsWith('rgb(19, 27, 46) | rgb(61, 83, 132) | 12px'), plain); await A.p.close(); await B.p.close();
    }),

    // ── 판에서 바꾼 값 ── 올리기 · 일정 · 의뢰로 바뀐 돈이 보조의 "이미 반영된 변화"에 없어, 그 장면을 읽고 돈을 또 뺄 수 있었다
    step('판에서 바꾼 값', async () => {
      const T = await boot(base({ vars: [int('gold', '골드', 1000, 99999), int('bed', '침대', 0, 5), list('ppl', '동료', ['아린'])], updater: { allow: [{ id: 'gold' }] }, party: { label: '집', points: 'gold', slots: [], items: [{ var: 'bed', label: '침대', cost: 100 }] },
        messenger: { label: '톡', contactsVar: 'ppl', guide: 'x' } })), { p } = T;
      await T.open('party'); await p.click('#sc-game .scg-buy'); await T.wait(80); const now = (await T.now()).vars; ck('올렸다', now.bed === 1 && now.gold === 900, J([now.bed, now.gold]));
      await T.send('침대를 들여놓았다.'); await T.reply('새 침대가 방에 놓였다.'); const asked = await p.evaluate(() => M.asked);
      ck('★ 보조에게 이미 센 변화라고 알려 준다', asked.includes('골드 1000 → 900 (-100)') && asked.includes('침대 0 → 1'), J(asked.split('\n').filter((l) => /골드|침대/.test(l)).slice(0, 6)));
      await T.send('다음'); await T.reply('…'); ck('한 번만 말한다', !(await p.evaluate(() => M.asked)).includes('골드 1000 → 900'), ''); await p.close();
    }),

    // ── 게시판 읽던 자리 · 태블릿 ──
    step('태블릿', async () => {
      const T = await boot(base({ vars: [int('gold', '골드', 1000, 99999), int('bed', '침대', 0, 5), int('oven', '오븐', 0, 5)], board: { label: '게시판', guide: 'x' }, party: { label: '태블릿', icon: '📟', nav: 'apps', points: 'gold', home: { todoLabel: '할 일', todo: [{ text: '집을 손보자', tab: 'home' }] },
        tabs: [{ id: 'home', label: '집', icon: '🏠', items: [{ var: 'bed', label: '침대', cost: 100 }] }, { id: 'kitchen', label: '부엌', icon: '🍳', items: [{ var: 'oven', label: '오븐', cost: 100 }] }] } }), { h: 420 }), { p } = T;
      const buys = () => p.$$eval('[data-sct-buy]', (l) => l.map((x) => x.getAttribute('data-sct-buy')).join());
      await T.open('party'); await p.click('.sct-app:has-text("집")'); ck('★ id가 home인 앱도 열린다', await buys() === 'bed', await buys()); await p.click('.sct-back'); ck('‹ 홈은 홈으로', await buys() === '' && !!(await p.$('.sct-home')), '');
      await p.click('.sct-do:has-text("집을 손보자")'); ck('★ 할 일에서도 열린다', await buys() === 'bed', ''); await p.click('[data-sct-buy="bed"]'); await T.wait(60); ck('산 뒤에도 그 앱', await buys() === 'bed' && (await T.now()).vars.bed === 1, ''); await p.click('.sct-back'); await p.click('.sct-app:has-text("부엌")'); ck('다른 앱은 전과 같다', await buys() === 'oven', '');
      await p.evaluate(() => { M.now().board.posts = [{ id: 1, title: '긴 글', author: '가', time: '오늘', views: 1, up: 0, body: '줄\n'.repeat(60), re: [{ author: '나', body: '첫' }, { author: '다', body: '둘' }] }]; }); await T.open('board'); await p.click('.scb-row'); await p.evaluate(() => { const c = document.querySelector('#sc-game .scg-card'); c.scrollTop = c.scrollHeight; });
      const a = await p.$eval('#sc-game .scg-card', (e) => e.scrollTop); await p.click('.scb-re-x'); await T.wait(80); const z = await p.$eval('#sc-game .scg-card', (e) => e.scrollTop); ck('★ 게시판 — 댓글을 지워도 읽던 자리', a > 300 && Math.abs(a - z) < 60, J([a, z]));
      await T.press('← 목록'); ck('목록으로 나오면 맨 위', await p.$eval('#sc-game .scg-card', (e) => e.scrollTop) === 0, ''); await p.close();
    }),
  ]);
  ck('크롬 — 스크립트 오류 없음', !errors.length, errors.slice(0, 3).join(' | '));
  await b.close();
}

browserPart().catch((e) => ck('크롬 시험이 끝까지 돈다', false, e.stack)).finally(() => { console.log(`test-review12-panels: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
