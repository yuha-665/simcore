const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.41.0 💬 톡방 — 정해 둔 방 · 시스템 알림 · 그날 대화 효과 · 자동 전달. 설계: docs/design-바이오로이드-톡방.md
// 옛 메신저(연락처 방식)가 그대로인지는 test-messenger.js가 본다. 태블릿 화면을 눌러 보는 것은 test-talk-ui.js.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), M = SC.require('messenger'), party = SC.require('party'), { validateSchema } = SC.require('validate'), { SimSession } = SC.require('session');
const { renderStatusHtml } = SC.require('render');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o));
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.stack.split('\n').slice(0, 3).join(' ')]; } R.push([!!r[0], n, r[1] ?? '']); };

const int = (id, init, min = 0, max = 999) => ({ id, label: id, type: 'int', init, min, max }), bool = (id, init) => ({ id, label: id, type: 'bool', init });
const BOT = {
  simcore: '0.1', meta: { name: 'talk-test' },
  time: { start: '2187-04-02 09:00', advance: 'explicit', calendar: 'gregorian' },
  vars: [int('order', 0), int('debt', 50), int('care', 0, -5, 3), bool('b_in', false), bool('a_tank', false), bool('dead', false), int('skip_min', 0, 0, 1440)],
  actions: [
    { id: 'pay', label: '이자', mode: 'oneshot', instant: true, inject: '냈다', effects: [{ set: 'debt', expr: '0' }] },
    { id: 'sleep', label: '🌙', mode: 'oneshot', dayClose: true, effects: [{ set: 'skip_min', expr: '1440' }] },
  ],
  updater: { allow: [{ id: 'skip_min', maxGain: 720 }] },
  party: { nav: 'apps', label: '태블릿', tabs: [{ id: 'talk', label: '톡방', icon: '💬', panel: 'messenger' }, { id: 'shop', label: '장터', actions: ['pay'] }] },
  messenger: {
    label: '톡방', icon: '💬', carry: 'day', firstChance: 1, cooldown: 0, guide: '짧게', context: '[지금] 주문 {order}', when: 'not dead',
    people: {
      아즈키: { voice: '차분한 존댓말', now: '빚 {debt}', status: '돌봄 {care}', away: { when: 'a_tank', say: '탱크에서 자는 중' }, onTalk: [{ set: 'care', expr: 'clamp(care + 1, -5, 3)' }] },
      카나타: { voice: '속사포' },
    },
    rooms: [
      { id: 'home', label: '정제소 식구', icon: '🏭', members: ['아즈키', { name: '카나타', when: 'b_in' }] },
      { id: 'a', members: ['아즈키'] }, { id: 'b', members: ['카나타'], when: 'b_in' },
      { id: 'coop', label: '협동조합', icon: '📋', sub: '알림', notice: true },
    ],
    notices: [
      { id: 'hello', room: 'a', when: 'true', text: '단말 연결됐습니다.' },
      { id: 'b_hello', room: 'b', when: 'true', text: '연결!' },
      { id: 'order', room: 'coop', when: 'order > 0', title: '새 주문', text: '꿀 {order}병\n오늘까지', go: 'shop' },
      { id: 'rent', room: 'coop', when: 'debt > 0', key: 'elapsed', text: '이자 {debt}cr' },
      { id: 'paid', room: 'coop', when: 'debt == 0', text: '납부 확인', quiet: true },
    ],
  },
};
const fresh = (v = {}, s = BOT) => { const st = engine.initState(s); st.meta.setupDone = true; Object.assign(st.vars, v); return st; };
const turn = (st, aux = {}, s = BOT) => engine.outputPhase(s, engine.sendPhase(s, st, { rng: () => 0.5 }).state, {}, {}, { rng: () => 0.5, ...aux });
const night = (st, s = BOT) => engine.outputPhase(s, engine.sendPhase(s, engine.toggleAction(s, st, 'sleep').state, { rng: () => 0.5 }).state, {}, {}, { rng: () => 0.5 });
const room = (st, key) => st.msgr.rooms.find((r) => r.key === key);
const errs = (mut, s = BOT) => { const x = clone(s); mut(x); return validateSchema(x).errors.map((e) => e.path + ' ' + e.msg).join(' | '); };
const say = (st, key, body) => M.userMsg(BOT, st, room(st, key).id, body);
const reply = (st, key, from, body = '네') => M.applyDelta(BOT, st, [{ id: room(st, key).id, msgs: [{ from, body }] }]);

ck('검증 — 오류 0 · 경고 0 (연락처 변수 없이)', () => { const v = validateSchema(BOT); return [!v.errors.length && !v.warnings.length, J([v.errors, v.warnings])]; });
ck('검증 — 틀린 값을 잡는다', () => {
  const g = [
    ['rooms[1].id', (s) => { s.messenger.rooms[1].id = 'home'; }], ['rooms[0].label', (s) => { delete s.messenger.rooms[0].label; }], ['rooms[1].members', (s) => { s.messenger.rooms[1].members = []; }],
    ['rooms[3].members', (s) => { s.messenger.rooms[3].members = ['x']; }], ['rooms[2].when', (s) => { s.messenger.rooms[2].when = 'nope'; }], ['rooms[0].members[1].when', (s) => { s.messenger.rooms[0].members[1].when = 'nope'; }],
    ['notices[2].room', (s) => { s.messenger.notices[2].room = 'zzz'; }], ['notices[2].text', (s) => { s.messenger.notices[2].text = '{nope}'; }], ['notices[2].when', (s) => { delete s.messenger.notices[2].when; }], ['notices[2].go', (s) => { s.messenger.notices[2].go = 'zzz'; }],
    ['notices[3].id', (s) => { s.messenger.notices[3].id = 'order'; }], ['notices[3].key', (s) => { s.messenger.notices[3].key = 'rand(1, 6)'; }],
    ['people.아즈키.now', (s) => { s.messenger.people.아즈키.now = '{nope}'; }], ['people.아즈키.away', (s) => { s.messenger.people.아즈키.away.when = 'nope'; }],
    ['people.아즈키.onTalk', (s) => { s.messenger.people.아즈키.onTalk[0].expr = 'rand(1, 6)'; }], ['people.아즈키.onTalk', (s) => { s.messenger.people.아즈키.onTalk[0].set = 'nope'; }],
    ['messenger.context', (s) => { s.messenger.context = '{nope}'; }], ['messenger.carry', (s) => { s.messenger.carry = 'week'; }],
    ['tabs[0].panel', (s) => { delete s.messenger; }], ['messenger.rooms', (s) => { delete s.party.tabs[0].panel; s.party.tabs[0].template = 'x'; }],
    ['tabs[0].panel', (s) => { s.vars.push({ id: 'c', label: 'c', type: 'list', init: [] }); s.messenger = { contactsVar: 'c', guide: 'x' }; }],
  ].map(([want, mut]) => [want, errs(mut)]).filter(([want, e]) => !e.includes(want));
  return [!g.length, J(g)];
});
ck('방 — 첫 상태부터 있고, 조건이 안 되는 방과 혼자뿐인 단체방은 없다. 이름도 안 샌다', () => {
  const st = fresh();
  return [J(st.msgr.rooms.map((r) => [r.key, r.name, r.kind])) === J([['a', '아즈키', 'dm'], ['coop', '협동조합', 'notice']]) && !J(st.msgr).includes('카나타'), J(st.msgr)];
});
ck('방 — 합류하면 그 사람 방과 단체방이 열리고, 닫히면 숨되 대화는 남는다', () => {
  let st = turn(fresh({ b_in: true })).state; const open = M.appView(BOT, st).rooms.map((r) => r.name).sort().join();
  say(st, 'b', '안녕'); st.vars.b_in = false; st = turn(st).state; const shut = M.appView(BOT, st).rooms.map((r) => r.name).join(), kept = room(st, 'b').msgs.length;
  st.vars.b_in = true; st = turn(st).state;
  return [open === '아즈키,정제소 식구,카나타,협동조합' && !shut.includes('카나타') && !shut.includes('식구') && kept === 2 && room(st, 'b').msgs.length === 2 && room(st, 'home').members.length === 2 && !room(st, 'b').hidden, J([open, shut, kept])];
});
ck('방 — 하던 판(방 없는 세이브)에 덮어도 생기고, 두 번 맞춰도 그대로', () => {
  const st = fresh(); delete st.msgr; const a = engine.reconcileState(BOT, clone(st)), b = engine.reconcileState(BOT, clone(a));
  return [a.msgr.rooms.length === 2 && J(a.msgr) === J(b.msgr), J(a.msgr)];
});
ck('알림 — 조건이 참이 되는 순간 한 통, 숫자는 그때 값. 참인 동안은 다시 안 온다', () => {
  let st = turn(fresh({ order: 12 })).state; const m = room(st, 'coop').msgs.find((x) => x.title === '새 주문'); st.vars.order = 5; st = turn(st).state;
  const n = room(st, 'coop').msgs.filter((x) => x.title === '새 주문').length; st.vars.order = 0; st = turn(st).state; st.vars.order = 7; st = turn(st).state;
  const all = room(st, 'coop').msgs.filter((x) => x.title === '새 주문');
  return [m.body === '꿀 12병\n오늘까지' && m.go === 'shop' && m.from === '협동조합' && m.sys === true && n === 1 && all.length === 2 && all[1].body.startsWith('꿀 7병'), J(all)];
});
ck('알림 — key 값이 바뀌면 조건이 이어져도 또 온다 (날마다 이자)', () => {
  let st = turn(fresh()).state; const a = room(st, 'coop').msgs.length; st = turn(st).state; const b = room(st, 'coop').msgs.length; st = night(st).state; const c = room(st, 'coop').msgs.length;
  return [a === 1 && b === 1 && c === 2, J([a, b, c])];
});
ck('알림 — 즉시 액션에도 그 자리에서. quiet는 안 읽음을 안 올린다', () => {
  const st = turn(fresh()).state, r = engine.runInstant(BOT, st, 'pay'), c = room(r.state, 'coop');
  return [c.msgs.at(-1).body === '납부 확인' && c.unread === 1 && M.unread(r.state) === 2, J([c.unread, M.unread(r.state), c.msgs.map((x) => x.body)])];
});
ck('알림 — 방이 닫혀 있으면 기다렸다가 열릴 때 온다', () => {
  let st = turn(fresh()).state; st.vars.b_in = true; st = turn(st).state;
  return [room(st, 'b').msgs.length === 1 && room(st, 'b').msgs[0].from === '카나타', J(room(st, 'b'))];
});
ck('알림이 오면 변화 카드에 보낸 곳이 뜨고, 보조의 "이미 반영된 변화"에는 안 낀다', () => {
  const r = turn(fresh({ order: 3 })), html = renderStatusHtml({ ...BOT, statusUI: { mode: 'auto' } }, r.state, r.changeLog);
  return [r.changeLog.some((c) => c.source === 'msgr:coop' && c.to === '톡 2통') && html.includes('💬 <b>협동조합</b> 톡 2통') && !J(r.state.meta.lastChanges).includes('톡'), J([r.changeLog, r.state.meta.lastChanges])];
});
ck('그날 대화 — 첫 답장에만 효과, 하루 한 번. 다음 날엔 또', () => {
  let st = turn(fresh()).state; reply(st, 'a', '아즈키'); const none = st.vars.care;   // 먼저 온 톡만으로는 안 오른다
  say(st, 'a', '점심 먹었어?'); const before = st.vars.care, r = reply(st, 'a', '아즈키'), one = st.vars.care; say(st, 'a', '또'); reply(st, 'a', '아즈키'); const same = st.vars.care;
  st = night(st).state; say(st, 'a', '좋은 아침'); reply(st, 'a', '아즈키');
  return [none === 0 && before === 0 && one === 1 && same === 1 && st.vars.care === 2 && r.changeLog.length === 1, J([none, before, one, same, st.vars.care])];
});
ck('그날 대화 — 단체방에서는 말한 사람만', () => {
  const st = turn(fresh({ b_in: true })).state; say(st, 'home', '다들 고생했어'); reply(st, 'home', '카나타'); const a = st.vars.care; reply(st, 'home', '아즈키');
  return [a === 0 && st.vars.care === 1, J([a, st.vars.care])];
});
ck('보낼 수 있나 — 알림방은 안 되고, 통신이 끊기면 안 되고, 자는 사람에게는 남겨 둔다', () => {
  const st = turn(fresh()).state, can = (key, v = {}) => { const s = clone(st); Object.assign(s.vars, v); return M.canSend(BOT, s, room(s, key).id); };
  const s = clone(st); s.vars.a_tank = true; say(s, 'a', '잘 자'); const r = reply(s, 'a', '아즈키');
  return [can('coop').ok === false && !say(clone(st), 'coop', 'x') && can('a').ok && !can('a').wait && can('a', { dead: true }).ok === false && can('a', { a_tank: true }).ok && can('a', { a_tank: true }).wait === '탱크에서 자는 중' && room(s, 'a').msgs.at(-1).body === '잘 자' && r.received === 0, J([can('coop'), can('a', { a_tank: true })])];
});
ck('본편 — 오늘 사람과 나눈 마지막 방 하나. 알림만 온 방은 안 싣는다', () => {
  let st = turn(fresh({ b_in: true, order: 2 })).state; const quiet = M.mainLine(BOT, st);
  say(st, 'a', '가마 봐 줘'); reply(st, 'a', '아즈키', '보고 있습니다'); say(st, 'b', '밥 먹자'); const b = M.mainLine(BOT, st); reply(st, 'a', '아즈키', '다 봤습니다'); const a = M.mainLine(BOT, st);
  return [quiet == null && b.includes('밥 먹자') && !b.includes('가마') && a.includes('나: 가마 봐 줘') && a.includes('다 봤습니다') && !a.includes('밥 먹자') && a.includes('오늘'), J([quiet, b, a])];
});
ck('본편 — 먼저 온 톡도 실린다(답을 안 했어도). 날이 바뀌면 빠진다', () => {
  let st = turn(fresh()).state; reply(st, 'a', '아즈키', '저녁 드세요'); const today = String(engine.sendPhase(BOT, st, { rng: () => 0.5 }).promptBlock); st = night(st).state; st = turn(st).state;
  return [today.includes('저녁 드세요') && M.mainLine(BOT, st) == null, today];
});
ck('본편 — 밤에 톡하고 바로 하루를 넘겨도 그 전송에는 실린다', () => {
  const st = turn(fresh()).state; say(st, 'a', '내일 보자'); const p = String(engine.sendPhase(BOT, engine.toggleAction(BOT, st, 'sleep').state, { rng: () => 0.5 }).promptBlock);
  return [p.includes('내일 보자'), p];
});
ck('선톡 — 알림방 · 자는 사람 · 숨은 방은 안 고른다. 말투와 지금이 같이 간다', () => {
  const st = turn(fresh()).state, a = M.auxSpec(BOT, st, engine.makeLookup); st.vars.a_tank = true; const b = M.auxSpec(BOT, st, engine.makeLookup);
  return [a.includes('"아즈키" 방') && a.includes('차분한 존댓말') && a.includes('빚 50') && a.includes('[지금] 주문 0') && !a.includes('협동조합') && !a.includes('카나타') && b === '', J([a, b])];
});
ck('답장 요청 — 말투 · 지금 · 방의 알림까지. 답할 수 없는 사람은 까닭과 함께 빠진다', () => {
  const st = turn(fresh({ b_in: true })).state; say(st, 'home', '저녁 뭐 먹지'); const a = M.interactionPrompt(BOT, st, room(st, 'home').id, { persona: 'P' });
  st.vars.a_tank = true; const b = M.interactionPrompt(BOT, st, room(st, 'home').id, {});
  return [a.includes('방 멤버 (주인공 제외): 아즈키, 카나타') && a.includes('속사포') && a.includes('빚 50') && a.includes('[지금] 주문 0') && a.includes('나: "저녁 뭐 먹지"') && b.includes('방 멤버 (주인공 제외): 카나타') && b.includes('아즈키 — 탱크에서 자는 중'), J([a, b])];
});
ck('식구가 많은 단체방 — 여덟까지는 말투를 500자씩 다 싣고, 스물이면 나눠 갖는다. 아무도 안 빠진다', () => {
  const big = (n) => { const B = JSON.parse(J(BOT)), who = Array.from({ length: n }, (_, i) => '사람' + (i + 1)); B.messenger.people = Object.fromEntries(who.map((w) => [w, { voice: w + ' ' + '말'.repeat(480) }])); B.messenger.rooms = [{ id: 'home', label: '식구', icon: '🏭', members: who.map((name) => ({ name })) }]; B.messenger.notices = []; const st = engine.initState(B), r = st.msgr.rooms.find((x) => x.key === 'home') || st.msgr.rooms[0]; return [M.interactionPrompt(B, st, r.id, {}), who]; };
  const [a, wa] = big(8), [b, wb] = big(20), run = (t) => Math.max(...(t.match(/말{2,}/g) || ['']).map((x) => x.length)), all = (t, w) => w.every((x) => t.includes('◆ ' + x + ' '));
  return [run(a) === 480 && all(a, wa) && run(b) < 210 && all(b, wb), J([run(a), run(b), a.length, b.length])];
});
ck('인물 발췌 — 긴 시트에서도 말투 줄이 남는다. 짧으면 그대로', () => {
  const long = `이름: 가\n${'생김새. '.repeat(200)}\nSpeech: 속사포로 말한다\n${'뒤. '.repeat(200)}`, t = M.personaText(long, 700);
  return [t.length <= 700 && t.startsWith('이름: 가') && t.includes('Speech: 속사포로 말한다') && M.personaText(' 짧다 ', 700) === '짧다' && M.personaText('가'.repeat(900), 700) === '가'.repeat(700), t.slice(-80)];
});
ck('화면 자료 — 안 읽음 · 마지막 말 · 날짜 갈피 · 최근 것이 위로', () => {
  let st = turn(fresh({ order: 1 })).state; st = night(st).state; say(st, 'a', '왔어?'); const v = M.appView(BOT, st), a = v.rooms[0], c = v.rooms.find((r) => r.kind === 'notice');
  return [a.name === '아즈키' && a.status === '돌봄 0' && a.last.startsWith('나: 왔어?') && a.msgs.filter((m) => m.day).map((m) => m.day).join() === '어제,오늘' && a.again === true && c.unread === 3 && !c.again && v.unread === 4 && /^\d\d:\d\d$/.test(a.msgs[0].hm), J(v)];
});
ck('태블릿 — 앱의 숫자와 밑글을 안 적으면 안 읽은 수와 마지막 말', () => {
  const st = turn(fresh({ order: 1 })).state, t = party.partyView(BOT, st).tabs[0], s = clone(BOT); Object.assign(s.party.tabs[0], { badge: '9', sub: '늘 이 글' }); const u = party.partyView(s, st).tabs[0];
  return [t.badge === 3 && t.panel === 'messenger' && t.sub.includes('이자 50cr') && u.badge === 9 && u.sub === '늘 이 글', J([t.badge, t.sub])];
});
ck('방마다 남기는 수 — 사람 방 40 · 알림방 20, 오래된 것부터 빠진다', () => {
  const st = turn(fresh()).state; for (let i = 0; i < 50; i++) say(st, 'a', `말 ${i}`); for (let i = 1; i < 30; i++) { st.vars.order = i; M.runNotices(BOT, st); st.vars.order = 0; M.runNotices(BOT, st); }
  return [room(st, 'a').msgs.length === 40 && room(st, 'a').msgs.at(-1).body === '말 49' && room(st, 'coop').msgs.length === 20, J([room(st, 'a').msgs.length, room(st, 'coop').msgs.length])];
});
ck('정해 둔 방은 못 나가고, 새로 못 판다', () => { const st = fresh(); return [M.leaveRoom(st, room(st, 'a').id) === false && !M.createRoom(M.msgrConfig(BOT), st, { kind: 'dm', members: ['아즈키'] }).ok && st.msgr.rooms.length === 2, '']; });
ck('편집기 — 방 · 알림 · 사람이 쓰는 변수를 쓰임에 세고, 지우려 하면 까닭을 말하며 막는다', () => {
  const { varReferenceIndex, planVarPurge } = SC.require('editor'), idx = varReferenceIndex(BOT), of = (id) => (idx.get(id) || []).filter((x) => x.where === '메신저').map((x) => x.what);
  const g = ['order', 'debt', 'care', 'b_in', 'a_tank'].map((id) => [id, of(id).length, planVarPurge(clone(BOT), [id]).blockers.filter((b) => b.startsWith('메신저')).length]);
  return [g.every(([, a, b]) => a > 0 && b > 0) && !planVarPurge(clone(BOT), ['skip_min']).blockers.some((b) => b.startsWith('메신저')), J(g)];
});
ck('안 적은 봇 — 상태와 설정에 새 칸이 안 생긴다', () => {
  const s = { simcore: '0.1', meta: { name: 'old' }, vars: [{ id: 'c', label: 'c', type: 'list', init: ['가'] }], updater: { allow: [] }, messenger: { contactsVar: 'c', guide: 'x' } }, st = engine.initState(s);
  M.createRoom(M.msgrConfig(s), st, { kind: 'dm', members: ['가'] }); M.userMsg(s, st, 1, '안녕'); M.applyDelta(s, st, [{ id: 1, msgs: [{ from: '가', body: '응' }] }]);
  return [J(Object.keys(st.msgr)) === J(['seq', 'active', 'rooms']) && J(Object.keys(st.msgr.rooms[0])) === J(['id', 'kind', 'name', 'members', 'msgs', 'unread', 'lastIn']) && J(Object.keys(st.msgr.rooms[0].msgs[0])) === J(['from', 'body', 'time']), J(st.msgr)];
});

ck('VN 단추 칸 — 안 읽은 톡이 있으면 📟 단추에 점', () => {
  const vn = SC.require('vn'), mk = (news) => vn.renderVnMessage('글', { cfg: vn.vnConfig({ vn: { on: true, buttonsPct: 10 } }), packs: [], n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startPlace: null, endPlace: null, moveAnchor: null, prevChars: [], statusHtml: '', statusTop: false, fsOk: true, fs: { up: true }, buttons: [{ key: 'party', kind: 'party', label: '태블릿', icon: '📟', ...(news ? { news } : {}) }] }).html;
  const a = String(mk(2)).match(/class="sim-vn-pb[^"]*"/g) || [], b = String(mk(0)).match(/class="sim-vn-pb[^"]*"/g) || [];
  return [a.some((x) => x.includes('sim-vn-new')) && b.length > 0 && !b.some((x) => x.includes('sim-vn-new')), J([a, b])];
});

(async () => {
  // 세션 — 태블릿을 열어 방이 생긴 뒤 보내고 리롤해도 걸어 둔 액션이 안 사라진다 (방 맞추기가 저장 전후를 다르게 보이면 유령 시간선으로 오해한다)
  const store = new Map(), be = { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); }, remove: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] };
  const s = new SimSession(BOT, be, { chatId: 'c' }); await s.init(-1); s.current.meta.setupDone = true; delete s.current.msgr;
  await s.onSend(1); await s.onOutput(2, null); s.toggle('sleep'); M.appView(BOT, s.current);
  const a = await s.onSend(3), b = await s.onSend(3);
  ck('세션 — 화면을 본 뒤 보내고 리롤해도 걸어 둔 액션이 그대로 나간다', () => [a.state.vars.skip_min === b.state.vars.skip_min && J(a.consumedActions) === J(b.consumedActions) && J(b.consumedActions).includes('sleep'), J([a.consumedActions, b.consumedActions])]);
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
