// 🕹️ 놀이판 (v1.79.0) — 태블릿에서 여는 작은 게임. 봇은 언제 판이 열리고 누가 앉는지만 적는다. 규칙과 화면은 플러그인에 들어 있다.
//
//   · **옵트인** — arcade.on === true일 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다.
//   · 여섯 놀이(playroom.js: 오목 · 체스 · 도둑잡기 · 포커 · 다트 · 당구)는 같이 하거나, 대타를 맡기거나, 구경한다.
//     게임기 셋(playwatch.js: 함대전 · 경주 · 격투)은 조작 없이 저절로 겨룬다 — 끼면 내 쪽도 저절로 움직인다.
//   · 상대의 수는 전부 코드가 셈한다. **모델을 부르지 않는다** — 토큰이 안 든다. 끝난 판의 한 줄만 변수(result)에 적혀, 봇의 지시문이 다음 글에 싣는다.
//   · 대타 = 판에는 유저가 앉아 있고(결과 줄에도 유저 이름), 수만 코드가 대신 둔다. 솜씨는 stand.
//   · 씨앗은 채팅 · 열쇠(key) · 종목 · 몇 판째로 정해진다. 구경하는 판은 화면 없이 먼저 끝까지 돌려 본 결과와 늘 같다.
//
// 스키마:
//   arcade: { on, when?(판이 열리는 때 — 식. 안 적으면 늘), closed?(닫힌 동안 보일 글), key?(식 — 이 값이 같은 동안은 같은 날의 판),
//     item?(오늘 꺼낸 물건의 이름 — 적으면 그 물건의 종목만 열린다), seats?: [글](오늘 앉은 사람. 빈 줄은 빠진다. 안 적으면 people 가운데 놀 수 있는 사람 모두),
//     invite?(유저도 끼나 — 식. 안 적으면 늘), uninvited?(못 끼는 날의 까닭), me?: '나'(유저 자리의 이름), stand?: 0.55(대타의 솜씨), table?: 4(카드놀이의 자리 수 — 모자라면 people에서 채운다),
//     result?(글 변수 — 끝난 판의 한 줄), tell?(결과 아래에 보일 한 줄),
//     shelf: [{ name, icon?, when?(가졌나 — 식), games?: ['omok' …], note?(화면이 없는 물건의 한 줄) }],
//     people?: [{ name, when?(빈자리에 앉을 수 있나 — 식), color?, skill?: 0.5, skills?: { 종목: 0~1 }, nerve?, leak?, bluff?, fit?(함대), look?: { hair, style, suit, trim, skin, deco },
//                faces?: { calm think hope tense good bad win lose: 그림 이름 }, x?, y?(눈 자리 %), lines?: { start good bad win lose joker: [말] } }] }
//   state.arcade = { key, n(이 열쇠에서 끝낸 판 수), last: { game, line }, log: [{ game, line, win, lose }], tally: { 이름: [이긴 판, 한 판] } } — 첫 판이 끝날 때 생긴다

const { evaluate, truthy } = require('./expr');
const { hashStr } = require('./rng');

// 종목 — room은 수를 두는 놀이, watch는 저절로 겨루는 게임기. seats = [가장 적게, 가장 많이], fill = 빈자리를 다른 사람으로 채우는 종목(카드놀이)
const KINDS = {
  omok: { name: '오목', note: '먼저 다섯 개를 잇는 쪽이 이긴다', kind: 'room', seats: [2, 2] }, chess: { name: '체스', note: '왕을 몰아넣으면 이긴다', kind: 'room', seats: [2, 2] },
  thief: { name: '도둑잡기', note: '조커를 끝까지 쥔 사람이 진다', kind: 'room', seats: [2, 6], fill: true }, poker: { name: '포커', note: '텍사스 홀덤 여섯 판, 장난감 칩', kind: 'room', seats: [2, 6], fill: true },
  darts: { name: '다트', note: '세 발씩 다섯 차례, 높은 점수가 이긴다', kind: 'room', seats: [2, 4] }, pool: { name: '당구', note: '포켓볼 — 내 공 일곱 개와 8번 공', kind: 'room', seats: [2, 2] },
  fleet: { name: '우주 함대전', note: '기함을 먼저 부수면 이긴다', kind: 'watch', seats: [2, 2] }, race: { name: '도로 경주', note: '세 바퀴를 먼저 돈다', kind: 'watch', seats: [2, 2] }, fight: { name: '격투', note: '두 판을 먼저 따면 이긴다', kind: 'watch', seats: [2, 2] },
};
const MOODS = ['calm', 'think', 'hope', 'tense', 'good', 'bad', 'win', 'lose'], LINES = ['start', 'good', 'bad', 'win', 'lose', 'joker'];
const FITS = ['균형', '주포', '실드', '편대', '미사일'], STYLES = ['twin', 'long', 'pony', 'short'], LOOKS = ['hair', 'style', 'suit', 'trim', 'skin', 'deco'];
const MODES = { play: '같이 하기', stand: '대타 맡기기', watch: '구경하기' };
const CAPS = { LOG: 12, TABLE: 4, STAND: 0.55, LINE: 300 };
const PALETTE = ['#e46a8d', '#3fa9f5', '#35b89a', '#d23b54', '#f2a93b', '#5b7cf0', '#a06ad8', '#6fbf4a'];

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const listOf = (x) => (Array.isArray(x) ? x : []);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다
const unit = (n, other) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : other);
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** 설정 — 꺼져 있거나 선반이 비었으면 null */
function arcadeConfig(schema) {
  const s = schema?.arcade;
  if (!isObj(s) || s.on !== true) return null;
  const shelf = listOf(s.shelf).filter((x) => isObj(x) && filled(x.name)).map((x) => ({ name: x.name.trim(), icon: filled(x.icon) ? x.icon : '🎲', when: filled(x.when) ? x.when : null, games: listOf(x.games).filter((g) => KINDS[g]), note: filled(x.note) ? x.note : '' }));
  if (!shelf.length) return null;
  const people = listOf(s.people).filter((p) => isObj(p) && filled(p.name)).map((p, i) => ({
    name: p.name.trim(), when: filled(p.when) ? p.when : null, color: isColor(p.color) ? p.color : PALETTE[i % PALETTE.length], skill: unit(p.skill, 0.5), skills: isObj(p.skills) ? p.skills : {},
    nerve: unit(p.nerve, 0.5), leak: unit(p.leak, 0.4), bluff: unit(p.bluff, 0.2), fit: FITS.includes(p.fit) ? p.fit : FITS[0], look: isObj(p.look) ? Object.fromEntries(LOOKS.filter((k) => filled(p.look[k])).map((k) => [k, p.look[k]])) : {},
    faces: isObj(p.faces) ? Object.fromEntries(MOODS.filter((k) => filled(p.faces[k])).map((k) => [k, p.faces[k]])) : null, x: typeof p.x === 'number' ? p.x : 50, y: typeof p.y === 'number' ? p.y : 22,
    lines: isObj(p.lines) ? Object.fromEntries(LINES.map((k) => [k, listOf(p.lines[k]).filter(filled)]).filter(([, l]) => l.length)) : {},
  }));
  return {
    label: filled(s.label) ? s.label.trim() : '놀이판', when: filled(s.when) ? s.when : null, closed: filled(s.closed) ? s.closed : '', key: filled(s.key) ? s.key : null, item: filled(s.item) ? s.item : null,
    seats: Array.isArray(s.seats) ? s.seats.filter(filled) : null, invite: filled(s.invite) ? s.invite : null, uninvited: filled(s.uninvited) ? s.uninvited : '', me: filled(s.me) ? s.me : '나',
    stand: unit(s.stand, CAPS.STAND), table: Number.isInteger(s.table) && s.table >= 2 && s.table <= 6 ? s.table : CAPS.TABLE, result: filled(s.result) ? s.result.trim() : null, tell: filled(s.tell) ? s.tell : '', shelf, people,
  };
}

function reader(schema, state) {
  let lk = null;
  const look = () => (lk ??= E().makeLookup(schema, state.vars));
  return {
    yes: (x) => { try { return truthy(evaluate(String(x), look(), null)); } catch (e) { E().failLine(state, '놀이판', e); return false; } },
    val: (x) => { try { return String(evaluate(String(x), look(), null)); } catch (e) { E().failLine(state, '놀이판', e); return ''; } },
    say: (t) => { try { return filled(t) ? String(E().renderTemplate(t, look())).replace(/\s+/g, ' ').trim() : ''; } catch (e) { E().failLine(state, '놀이판', e); return ''; } },
  };
}

/** 지금의 판 — 내부용. 화면(arcadeView)과 자리 잡기(arcadeTable)가 같이 쓴다 */
function now(schema, state) {
  const cfg = arcadeConfig(schema);
  if (!cfg || !state) return null;
  const rd = reader(schema, state), open = cfg.when ? rd.yes(cfg.when) : true, me = rd.say(cfg.me) || '나';
  const shelf = cfg.shelf.map((x) => ({ ...x, own: x.when ? rd.yes(x.when) : true })), item = cfg.item ? rd.say(cfg.item) : '';
  const can = (p) => (p.when ? rd.yes(p.when) : true);
  const names = !open ? [] : [...new Set((cfg.seats ? cfg.seats.map((t) => rd.say(t)) : cfg.people.filter(can).map((p) => p.name)).filter((n) => n && n !== me))];
  const spare = !open ? [] : cfg.people.filter((p) => !names.includes(p.name) && p.name !== me && can(p)).map((p) => p.name);
  const key = cfg.key ? rd.val(cfg.key) : '', A = isObj(state.arcade) ? state.arcade : null, same = !!A && A.key === key;
  return { cfg, rd, open, me, shelf, item, names, spare, key, invited: open && (cfg.invite ? rd.yes(cfg.invite) : true), n: same ? A.n || 0 : 0, last: same ? A.last || null : null, A };
}

/** 한 종목을 세 가지 방법으로 할 수 있나 — { ok, why } */
function waysOf(t, id) {
  const K = KINDS[id], [lo] = K.seats, lock = (why) => ({ ok: false, why }), yes = { ok: true, why: '' };
  if (!t.open) { const why = t.rd.say(t.cfg.closed) || '지금은 판이 안 열렸어요'; return { play: lock(why), stand: K.kind === 'room' ? lock(why) : null, watch: lock(why) }; }
  const pool = t.names.length + (K.fill ? t.spare.length : 0);
  const join = !t.invited ? lock(t.rd.say(t.cfg.uninvited) || '이번 판에는 낄 수 없어요') : pool + 1 < lo ? lock('같이 할 사람이 없어요') : yes;
  const watch = pool >= lo ? yes : lock(t.names.length === 1 ? `${t.names[0]} 혼자라 겨룰 사람이 없어요 — 같이 하거나 대타를 맡겨 주세요` : '앉은 사람이 없어요');
  return { play: join, stand: K.kind === 'room' ? join : null, watch };
}

/** 앱이 그릴 것. 켜지 않은 봇이면 null */
function arcadeView(schema, state) {
  const t = now(schema, state);
  if (!t) return null;
  const today = t.open ? t.shelf.filter((x) => x.own && (!t.item || x.name === t.item)) : [];
  const games = today.flatMap((x) => x.games.map((id) => ({ id, name: KINDS[id].name, note: KINDS[id].note, kind: KINDS[id].kind, seats: KINDS[id].seats, item: x.name, ...waysOf(t, id) })));
  const A = t.A, tally = A && isObj(A.tally) ? Object.entries(A.tally).filter(([, v]) => Array.isArray(v) && v[1] > 0).map(([name, v]) => ({ name, win: v[0], all: v[1] })).sort((a, b) => b.win - a.win || a.all - b.all) : [];
  return {
    label: t.cfg.label, open: t.open, closed: t.open ? '' : t.rd.say(t.cfg.closed) || '지금은 판이 안 열렸어요', item: t.item, players: t.names, spare: t.spare, invited: t.invited, me: t.me, n: t.n, last: t.last, tells: !!t.cfg.result,
    plain: today.filter((x) => !x.games.length).map((x) => ({ name: x.name, icon: x.icon, note: t.rd.say(x.note) || '화면 없이 이야기로만 놀아요' })), games, fits: FITS,
    shelf: t.shelf.map((x) => ({ name: x.name, icon: x.icon, own: x.own, today: today.includes(x), games: x.games.map((id) => KINDS[id].name), note: x.games.length ? '' : t.rd.say(x.note) || '화면 없이 이야기로만 놀아요' })),
    log: A ? listOf(A.log).slice(-5).reverse() : [], tally,
  };
}

const colorOf = (name) => PALETTE[hashStr(name) % PALETTE.length];
/** 한 사람을 화면이 쓰는 꼴로 — 사람 표에 없는 이름은 보통 솜씨 */
function seatOf(cfg, name, game) {
  const p = cfg.people.find((x) => x.name === name), sk = p ? unit(p.skills[game], p.skill) : 0.5, color = p ? p.color : colorOf(name);
  return { name, skill: sk, nerve: p ? p.nerve : 0.5, leak: p ? p.leak : 0.4, bluff: p ? p.bluff : 0.2, c: color, color, say: p ? p.lines : {}, faces: p ? p.faces : null, x: p ? p.x : 50, y: p ? p.y : 22, fit: p ? p.fit : FITS[0], ...(p ? p.look : {}) };
}
const mulberry = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * 판 하나를 차린다 — 누가 어느 자리에 앉고 씨앗이 무엇인지.
 * @param pick { game, mode: 'play' | 'stand' | 'watch', rival?(둘이 하는 종목에서 내 상대), fit?(함대전에서 내 함대) }
 * @param salt 채팅마다 다른 글 + 이 화면에서 몇 번째로 여는 판인지 — 같은 날 같은 종목이 똑같이 되풀이되지 않게
 * @returns { game, kind, name, mode, auto, seed, ps, names } | { blocked: 까닭 } | null(꺼진 봇)
 */
function arcadeTable(schema, state, pick, salt = '') {
  const t = now(schema, state), K = KINDS[pick?.game];
  if (!t) return null;
  if (!K || !MODES[pick.mode] || !t.shelf.some((x) => x.own && x.games.includes(pick.game) && (!t.item || x.name === t.item))) return { blocked: '지금은 그 놀이를 할 수 없어요' };
  const way = waysOf(t, pick.game)[pick.mode];
  if (!way) return { blocked: '게임기는 저절로 겨뤄서 대타가 따로 없어요' };
  if (!way.ok) return { blocked: way.why };
  const seed = hashStr(`${salt}|${t.key}|${pick.game}|${t.n}`) >>> 0 || 1, rnd = mulberry(seed ^ 0x9e3779b9), joined = pick.mode !== 'watch', [lo, hi] = K.seats;
  let others;
  if (hi === 2) others = joined ? [t.names.includes(pick.rival) ? pick.rival : t.names[0]] : t.names.slice(0, 2);
  else {
    const room = hi - (joined ? 1 : 0), want = Math.max(lo, Math.min(hi, t.cfg.table)) - (joined ? 1 : 0), spare = [...t.spare];
    others = t.names.slice(0, room);
    while (K.fill && others.length < Math.min(room, want) && spare.length) others.push(spare.splice(Math.floor(rnd() * spare.length), 1)[0]);
  }
  const seats = others.map((n) => seatOf(t.cfg, n, pick.game));
  const mine = { name: t.me, me: true, skill: t.cfg.stand, nerve: 0.5, leak: 0, bluff: 0, c: '#9cc2ff', color: '#9cc2ff', say: {}, faces: null, fit: FITS.includes(pick.fit) ? pick.fit : FITS[0] };
  // 둘이 하는 판은 판마다 먼저 두는 쪽을 바꾼다. 여럿이면 내가 첫 자리
  let ps = joined ? [mine, ...seats] : seats;
  if (ps.length === 2 && (t.n + (seed & 1)) % 2) ps = [ps[1], ps[0]];
  if (K.kind === 'watch') ps = ps.map((p) => ({ ...p, me: false }));   // 게임기는 내 쪽도 저절로 움직인다
  return { game: pick.game, kind: K.kind, name: K.name, mode: pick.mode, auto: pick.mode === 'stand', seed, ps, names: ps.map((p) => p.name), tell: t.rd.say(t.cfg.tell) };
}

/**
 * 끝난 판을 적는다 — 상태(state.arcade)에 남기고, 결과 변수에 쓸 값을 돌려준다(쓰는 것은 부른 쪽이 — 저장 · 상태창 갱신과 같이).
 * @param res { game, line, win(자리 번호, 비기면 -1), lose, names }
 * @returns { changes: { 변수: 줄 }, line } | null
 */
function record(schema, state, res) {
  const t = now(schema, state);
  if (!t || !isObj(res) || !KINDS[res.game] || !filled(res.line)) return null;
  const line = res.line.replace(/\s+/g, ' ').trim().slice(0, CAPS.LINE), names = listOf(res.names).filter(filled), who = (i) => (Number.isInteger(i) && i >= 0 && names[i] ? names[i] : '');
  const A = isObj(state.arcade) ? state.arcade : (state.arcade = {});
  if (A.key !== t.key) { A.key = t.key; A.n = 0; }
  A.n = (A.n || 0) + 1; A.last = { game: res.game, line };
  A.log = [...listOf(A.log), { game: res.game, line, win: who(res.win), lose: who(res.lose) }].slice(-CAPS.LOG);
  if (!isObj(A.tally)) A.tally = {};
  for (const [i, n] of names.entries()) { const v = Array.isArray(A.tally[n]) ? A.tally[n] : (A.tally[n] = [0, 0]); v[1] += 1; if (i === res.win) v[0] += 1; }
  return { line, changes: t.cfg.result ? { [t.cfg.result]: line } : {} };
}

/** 지금 판의 지문 — 열렸나 · 날 · 물건 · 앉은 사람. 판이 벌어진 뒤에 이것이 바뀌면(날이 넘어갔다 · 세이브를 갈아 끼웠다 · 되감았다) 그 판은 옛 판이다 */
function tableSign(schema, state) { const t = now(schema, state); return t ? JSON.stringify([t.open, t.key, t.item, t.names]) : ''; }

/** 태블릿 홈의 앱 아래 글 — 봇이 sub를 안 적었을 때 */
function lastLine(schema, state) {
  const t = now(schema, state);
  if (!t) return '';
  if (!t.open) return t.cfg.label;
  return [t.item, t.names.join(' · ')].filter(Boolean).join(' — ') || t.cfg.label;
}
/** 앱의 숫자 — 판이 열렸는데 아직 한 판도 안 했으면 1 */
const unread = (schema, state) => { const t = now(schema, state); return t && t.open && !t.n && t.shelf.some((x) => x.own && x.games.length && (!t.item || x.name === t.item)) ? 1 : 0; };

/** 편집기 미리보기 — 상태 없이 */
function sampleView(schema) {
  const cfg = arcadeConfig(schema);
  if (!cfg) return null;
  const names = cfg.people.slice(0, 2).map((p) => p.name), me = cfg.me.includes('{') ? '나' : cfg.me, yes = { ok: true, why: '' };
  return { label: cfg.label, open: true, closed: '', item: '', players: names, spare: [], invited: true, me, n: 0, last: null, tells: !!cfg.result, plain: [], fits: FITS, log: [], tally: [],
    games: cfg.shelf.flatMap((x) => x.games.map((id) => ({ id, name: KINDS[id].name, note: KINDS[id].note, kind: KINDS[id].kind, seats: KINDS[id].seats, item: x.name, play: yes, stand: KINDS[id].kind === 'room' ? yes : null, watch: yes }))),
    shelf: cfg.shelf.map((x) => ({ name: x.name, icon: x.icon, own: true, today: true, games: x.games.map((id) => KINDS[id].name), note: x.games.length ? '' : x.note || '화면 없이 이야기로만 놀아요' })) };
}

// ── 검증 · 변수 쓰임 ──
function validateArcade(schema, { allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const s = schema.arcade, P = '$.arcade';
  if (s == null) return;
  if (!isObj(s)) { err(P, '놀이판(arcade)은 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  const expr = (x, at) => { if (x == null) return; if (!filled(x)) err(at, '조건식 글이어야 해요'); else checkExpr(x, at, allIds, err, { allowRand: false }); };
  const text = (x, at) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 해요'); else checkTemplateRefs(x, at, allIds, err); };
  const rows = (x, at, what, fn) => { if (x == null) return; if (!Array.isArray(x)) err(at, `${what} 배열이어야 해요`); else x.forEach((v, i) => fn(v, `${at}[${i}]`)); };
  const rate = (x, at) => { if (x != null && unit(x, null) !== x) err(at, '0~1 사이의 수예요 (0.5가 보통)'); };
  for (const k of ['when', 'key', 'invite']) expr(s[k], `${P}.${k}`);
  for (const k of ['label', 'closed', 'item', 'uninvited', 'me', 'tell']) text(s[k], `${P}.${k}`);
  rows(s.seats, `${P}.seats`, '글', text);
  rate(s.stand, `${P}.stand`);
  if (s.table != null && !(Number.isInteger(s.table) && s.table >= 2 && s.table <= 6)) err(`${P}.table`, 'table은 2~6의 정수예요 — 카드놀이(도둑잡기 · 포커)의 자리 수');
  if (s.result != null) {
    const v = filled(s.result) ? listOf(schema.vars).find((x) => x?.id === s.result) : null;
    if (!v) err(`${P}.result`, `결과를 적을 변수 '${s.result}'가 없어요 — vars에 글(text) 변수를 하나 만드세요`);
    else if (v.type !== 'text') err(`${P}.result`, `결과 변수 '${s.result}'는 글(text)이어야 해요`);
  }
  if (!Array.isArray(s.shelf) || !s.shelf.length) err(`${P}.shelf`, '물건이 하나는 있어야 해요 — shelf: [{ name, games: ["omok"] }]');
  else s.shelf.forEach((x, i) => {
    const at = `${P}.shelf[${i}]`;
    if (!isObj(x) || !filled(x.name)) { err(at, '물건에는 name(이름)이 있어야 해요'); return; }
    expr(x.when, `${at}.when`); text(x.note, `${at}.note`);
    rows(x.games, `${at}.games`, '종목', (g, gat) => { if (!KINDS[g]) err(gat, `모르는 종목 '${g}' — ${Object.keys(KINDS).join(' · ')} 가운데 골라요`); });
  });
  const seen = new Set();
  rows(s.people, `${P}.people`, '사람', (p, at) => {
    if (!isObj(p) || !filled(p.name)) { err(at, '사람에는 name(이름)이 있어야 해요'); return; }
    if (seen.has(p.name)) err(`${at}.name`, `'${p.name}'이 두 번 나와요`);
    seen.add(p.name); expr(p.when, `${at}.when`);
    for (const k of ['skill', 'nerve', 'leak', 'bluff']) rate(p[k], `${at}.${k}`);
    if (p.color != null && !isColor(p.color)) err(`${at}.color`, "color는 '#e46a8d' 같은 여섯 자리 색이에요");
    if (p.fit != null && !FITS.includes(p.fit)) err(`${at}.fit`, `fit은 ${FITS.join(' · ')} 가운데 하나예요`);
    if (p.skills != null) { if (!isObj(p.skills)) err(`${at}.skills`, 'skills는 { 종목: 0~1 }이에요'); else for (const [g, v] of Object.entries(p.skills)) { if (!KINDS[g]) err(`${at}.skills.${g}`, `모르는 종목 '${g}'`); else rate(v, `${at}.skills.${g}`); } }
    if (p.look != null) { if (!isObj(p.look)) err(`${at}.look`, 'look은 { hair, style, suit, trim, skin, deco }예요'); else { for (const k of Object.keys(p.look)) if (!LOOKS.includes(k)) warn(`${at}.look.${k}`, `모르는 꾸밈 '${k}' — ${LOOKS.join(' · ')}`); if (p.look.style != null && !STYLES.includes(p.look.style)) err(`${at}.look.style`, `style은 ${STYLES.join(' · ')} 가운데 하나예요`); for (const k of ['hair', 'suit', 'trim', 'skin', 'deco']) if (p.look[k] != null && !isColor(p.look[k])) err(`${at}.look.${k}`, '여섯 자리 색이에요'); } }
    if (p.faces != null) { if (!isObj(p.faces)) err(`${at}.faces`, 'faces는 { 표정: 그림 이름 }이에요'); else for (const k of Object.keys(p.faces)) if (!MOODS.includes(k)) warn(`${at}.faces.${k}`, `모르는 표정 '${k}' — ${MOODS.join(' · ')}`); }
    if (p.lines != null) { if (!isObj(p.lines)) err(`${at}.lines`, 'lines는 { 때: [말] }이에요'); else for (const [k, l] of Object.entries(p.lines)) { if (!LINES.includes(k)) warn(`${at}.lines.${k}`, `모르는 때 '${k}' — ${LINES.join(' · ')}`); else if (!Array.isArray(l) || l.some((x) => typeof x !== 'string')) err(`${at}.lines.${k}`, '말의 배열이에요'); } }
  });
  if (s.on === true && !(schema.party?.nav === 'apps' && listOf(schema.party.tabs).some((t) => t?.panel === 'arcade'))) warn(P, "놀이판을 여는 앱이 없어요 — 태블릿(party.nav: 'apps')의 tabs에 { \"id\": \"play\", \"label\": \"놀이판\", \"icon\": \"🕹️\", \"panel\": \"arcade\" }를 두세요");
}
/** 이 절이 읽는 변수들 — 편집기의 쓰임 표시 · 지우기 전 확인 */
function arcadeRefs(value, callbacks) { require('./refs').sectionRefs('arcade', value, callbacks); }

module.exports = { KINDS, MOODS, LINES, FITS, STYLES, MODES, CAPS, arcadeConfig, arcadeView, arcadeTable, tableSign, record, lastLine, unread, sampleView, validateArcade, arcadeRefs };
