const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.79.0 🕹️ 놀이판 — 규칙. 언제 열리고 누가 앉나 · 세 가지 방법과 잠기는 까닭 · 씨앗 · 끝난 판 적기 · 검증 · 아홉 종목이 끝까지 돌고 같은 씨앗이면 같은 결과.
// 화면은 test-arcade-ui.js가 크롬에서 본다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const Q = globalThis.__SC.require, A = Q('arcade'), E = Q('engine'), ROOM = Q('playroom'), WATCH = Q('playwatch'), WV = Q('playwatchview'), PARTY = Q('party'), { validateSchema } = Q('validate');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o));
const ck = (n, fn) => { let r; try { r = fn(); } catch (e) { r = [false, '던짐: ' + e.stack.split('\n').slice(0, 3).join(' ')]; } R.push([!!r[0], n, r[1] ?? '']); };

const BOT = {
  simcore: '0.1', meta: { name: '놀이판 시험' },
  vars: [{ id: 'day', label: '날', type: 'int', init: 1, min: 0, max: 99 }, { id: 'open', label: '열림', type: 'bool', init: true }, { id: 'item', label: '물건', type: 'text', init: '트럼프' }, { id: 'a', label: '첫 사람', type: 'text', init: '앤' }, { id: 'b', label: '둘째 사람', type: 'text', init: '벤' },
    { id: 'asked', label: '초대', type: 'bool', init: true }, { id: 'cy_in', label: '사이 있음', type: 'bool', init: true }, { id: 'has_pool', label: '당구대', type: 'bool', init: false }, { id: 'line', label: '결과', type: 'text', init: '' }],
  party: { label: '태블릿', icon: '📟', nav: 'apps', tabs: [{ id: 'play', label: '휴게실', icon: '🕹️', panel: 'arcade' }] },
  arcade: { on: true, label: '휴게실', when: 'open', closed: '쉬는 날에 열려요 ({day}일째)', key: 'day', item: '{item}', seats: ['{a}', '{b}'], invite: 'asked', uninvited: '오늘은 둘이서 노는 판이에요', me: '매니저', stand: 0.6, table: 4, result: 'line', tell: '다음 글에 실려요',
    shelf: [{ name: '트럼프', icon: '🃏', games: ['thief', 'poker'] }, { name: '체스판', icon: '♟️', games: ['chess', 'omok'] }, { name: '다트판', games: ['darts'] }, { name: '당구대', when: 'has_pool', games: ['pool'] }, { name: '게임기', games: ['fleet', 'race', 'fight'] }, { name: '보드게임', note: '말판만 편다 {day}' }],
    people: [{ name: '앤', color: '#e46a8d', skill: 0.7, skills: { chess: 0.9 }, leak: 0.2, bluff: 0.4, fit: '주포', faces: { calm: 'ann.default', good: 'ann.smile' }, x: 51, y: 20, lines: { start: ['살살 해 줘.'], win: ['이겼다!'] }, look: { hair: '#3a2b36', style: 'twin' } },
      { name: '벤', skill: 0.3 }, { name: '사이', when: 'cy_in', skill: 0.5 }, { name: '디', when: 'not cy_in', skill: 0.5 }] },
};
const st = (vars = {}) => { const s = E.initState(BOT); s.meta.setupDone = true; Object.assign(s.vars, vars); return s; };
const view = (vars) => A.arcadeView(BOT, st(vars)), game = (v, id) => v.games.find((g) => g.id === id);
const ways = (g) => ['play', 'stand', 'watch'].map((k) => (g[k] ? (g[k].ok ? 'o' : 'x') : '-')).join('');

ck('꺼진 봇 · 선반이 빈 봇은 없는 것과 같다', () => { const off = clone(BOT); off.arcade.on = false; const bare = clone(BOT); bare.arcade.shelf = []; return [A.arcadeConfig(off) === null && A.arcadeView(off, st()) === null && A.arcadeConfig(bare) === null && A.arcadeTable(off, st(), { game: 'omok', mode: 'watch' }) === null, '']; });
ck('열린 날 — 오늘 꺼낸 물건의 종목만, 앉은 사람과 초대', () => {
  const v = view();
  return [v.open && v.item === '트럼프' && J(v.players) === J(['앤', '벤']) && v.invited && v.me === '매니저' && J(v.games.map((g) => g.id)) === J(['thief', 'poker']) && v.games.every((g) => ways(g) === 'ooo') && J(v.spare) === J(['사이']), J([v.players, v.games.map((g) => g.id + ways(g)), v.spare])];
});
ck('닫힌 날 — 종목이 없고 닫힌 까닭이 값으로 채워진다', () => { const v = view({ open: false, day: 3 }); return [!v.open && v.closed === '쉬는 날에 열려요 (3일째)' && !v.games.length && !v.players.length && v.shelf.length === 6, J([v.closed, v.games.length])]; });
ck('물건을 안 적은 날은 가진 것이 다 열린다 — 안 가진 당구대는 빠지고 화면 없는 물건은 글로', () => {
  const v = view({ item: '' }), ids = v.games.map((g) => g.id), w = view({ item: '', has_pool: true });
  return [J(ids) === J(['thief', 'poker', 'chess', 'omok', 'darts', 'fleet', 'race', 'fight']) && w.games.some((g) => g.id === 'pool') && v.plain[0].name === '보드게임' && v.plain[0].note === '말판만 편다 1' && v.shelf.find((x) => x.name === '당구대').own === false, J([ids, v.plain])];
});
ck('초대받지 않은 날 — 같이 하기와 대타가 잠기고 까닭이 보인다. 구경은 된다', () => { const g = game(view({ asked: false }), 'poker'); return [ways(g) === 'xxo' && g.play.why === '오늘은 둘이서 노는 판이에요' && g.stand.why === g.play.why, J(g)]; });
ck('혼자 노는 날 — 둘이 하는 종목은 구경이 잠기고, 여럿이 하는 종목은 빈자리를 채워 구경한다', () => {
  const v = view({ item: '', b: '' }), c = game(v, 'chess'), p = game(v, 'poker'), f = game(v, 'fleet');
  return [ways(c) === 'oox' && c.watch.why.includes('앤 혼자라') && ways(p) === 'ooo' && ways(f) === 'o-x', J([ways(c), c.watch.why, ways(p), ways(f)])];
});
ck('게임기는 대타가 따로 없다', () => { const g = game(view({ item: '게임기' }), 'fleet'); return [g.stand === null && g.kind === 'watch' && A.arcadeTable(BOT, st({ item: '게임기' }), { game: 'fleet', mode: 'stand' }).blocked.includes('대타가 따로 없어요'), J(g)]; });

ck('자리 — 둘이 하는 판: 고른 상대와 나, 구경이면 앉은 둘', () => {
  const s = st({ item: '체스판' }), t = A.arcadeTable(BOT, s, { game: 'chess', mode: 'play', rival: '벤' }, 'x'), w = A.arcadeTable(BOT, s, { game: 'chess', mode: 'watch' }, 'x'), d = A.arcadeTable(BOT, s, { game: 'chess', mode: 'stand', rival: '없는 사람' }, 'x');
  const me = t.ps.find((p) => p.me), ann = w.ps.find((p) => p.name === '앤');
  return [J([...t.names].sort()) === J(['매니저', '벤']) && me.skill === 0.6 && !t.auto && J([...w.names].sort()) === J(['벤', '앤']) && !w.ps.some((p) => p.me) && ann.skill === 0.9 && ann.c === '#e46a8d' && ann.faces.good === 'ann.smile' && ann.x === 51 && ann.say.win[0] === '이겼다!' && d.auto && d.names.includes('앤'), J([t.names, w.names, d.names, ann.skill])];
});
ck('자리 — 여럿이 하는 판: 놀 수 있는 사람으로 자리 수까지 채운다(못 노는 사람은 안 앉는다)', () => {
  const t = A.arcadeTable(BOT, st(), { game: 'poker', mode: 'play' }, 'x'), w = A.arcadeTable(BOT, st(), { game: 'thief', mode: 'watch' }, 'x'), no = A.arcadeTable(BOT, st({ cy_in: false }), { game: 'thief', mode: 'watch' }, 'x');
  return [J(t.names) === J(['매니저', '앤', '벤', '사이']) && t.ps[0].me && J(w.names) === J(['앤', '벤', '사이']) && J(no.names) === J(['앤', '벤', '디']) && t.ps[1].skill === 0.7, J([t.names, w.names, no.names])];
});
ck('자리 — 게임기는 끼어도 내 쪽이 저절로 움직이고, 함대는 내가 고른다', () => {
  const t = A.arcadeTable(BOT, st({ item: '게임기' }), { game: 'fleet', mode: 'play', fit: '미사일', rival: '앤' }, 'x'), mine = t.ps.find((p) => p.name === '매니저'), ann = t.ps.find((p) => p.name === '앤');
  return [t.kind === 'watch' && !t.ps.some((p) => p.me) && mine.fit === '미사일' && ann.fit === '주포' && ann.hair === '#3a2b36' && ann.style === 'twin', J([mine.fit, ann.fit, ann.hair])];
});
ck('씨앗 — 같은 채팅 · 같은 날 · 같은 판째면 같고, 하나라도 다르면 다르다', () => {
  const s = st({ item: '체스판' }), of = (state, salt, g = 'chess') => A.arcadeTable(BOT, state, { game: g, mode: 'watch' }, salt).seed, done = clone(s);
  A.record(BOT, done, { game: 'chess', line: '체스: 앤이 이겼다.', win: 0, lose: 1, names: ['앤', '벤'] });
  const a = of(s, 'c1'), set = new Set([a, of(s, 'c2'), of(s, 'c1', 'omok'), of(st({ item: '체스판', day: 2 }), 'c1'), of(done, 'c1')]);
  return [a === of(s, 'c1') && set.size === 5 && a > 0, J([...set])];
});
ck('잠긴 것은 차리지 않고 까닭을 돌려준다', () => {
  const a = A.arcadeTable(BOT, st({ asked: false }), { game: 'poker', mode: 'play' }, 'x'), b = A.arcadeTable(BOT, st(), { game: 'pool', mode: 'watch' }, 'x'), c = A.arcadeTable(BOT, st({ open: false }), { game: 'poker', mode: 'watch' }, 'x'), d = A.arcadeTable(BOT, st(), { game: 'chess', mode: 'watch' }, 'x');
  return [a.blocked === '오늘은 둘이서 노는 판이에요' && !!b.blocked && !!c.blocked && !!d.blocked, J([a, b, c, d])];
});

ck('끝난 판 적기 — 결과 변수에 쓸 값 · 오늘 몇 판 · 전적, 날이 바뀌면 판 수는 다시 센다', () => {
  const s = st(), r1 = A.record(BOT, s, { game: 'poker', line: '  포커: 앤이  1등.  ', win: 1, lose: 2, names: ['매니저', '앤', '벤'] });
  A.record(BOT, s, { game: 'thief', line: '도둑잡기: 벤이 졌다.', win: -1, lose: 2, names: ['매니저', '앤', '벤'] });
  const v = A.arcadeView(BOT, s), t = Object.fromEntries(v.tally.map((x) => [x.name, [x.win, x.all]]));
  s.vars.day = 2; const next = A.arcadeView(BOT, s); A.record(BOT, s, { game: 'poker', line: '포커: 벤이 1등.', win: 2, lose: 0, names: ['매니저', '앤', '벤'] });
  return [J(r1.changes) === J({ line: '포커: 앤이 1등.' }) && v.n === 2 && v.last.line === '도둑잡기: 벤이 졌다.' && J([t.매니저, t.앤, t.벤]) === J([[0, 2], [1, 2], [0, 2]]) && v.tally[0].name === '앤' && v.log[0].lose === '벤' && next.n === 0 && next.last === null && s.arcade.n === 1 && s.arcade.log.length === 3, J([r1, v.n, t, next.n, s.arcade.n])];
});
ck('끝난 판 적기 — 모르는 종목 · 빈 줄은 안 적고, 기록은 열두 판까지만 둔다', () => {
  const s = st(); const bad = [A.record(BOT, s, { game: 'go', line: '바둑' }), A.record(BOT, s, { game: 'omok', line: ' ' }), A.record(BOT, s, null)];
  for (let i = 0; i < 15; i++) A.record(BOT, s, { game: 'omok', line: `오목 ${i}`, win: 0, lose: 1, names: ['앤', '벤'] });
  const plain = clone(BOT); delete plain.arcade.result;
  return [bad.every((x) => x === null) && s.arcade.log.length === 12 && s.arcade.log.at(-1).line === '오목 14' && s.arcade.n === 15 && J(A.record(plain, st(), { game: 'omok', line: '오목', win: 0, names: ['앤', '벤'] }).changes) === '{}', J([bad, s.arcade.log.length])];
});
ck('태블릿 홈 — 밑글은 오늘의 판, 숫자는 아직 안 한 판이 있을 때 1', () => {
  const s = st(), app = (state) => PARTY.partyView(BOT, state, { actionStates: [] }).tabs.find((t) => t.panel === 'arcade'), a = app(s), shut = app(st({ open: false }));
  A.record(BOT, s, { game: 'poker', line: '포커', win: 0, names: ['앤', '벤'] });
  return [a.sub === '트럼프 — 앤 · 벤' && a.badge === 1 && app(s).badge === 0 && shut.badge === 0 && shut.sub === '휴게실' && app(st({ item: '보드게임' })).badge === 0, J([a.sub, a.badge, shut.sub])];
});

ck('검증 — 본보기는 오류 0 · 경고 0', () => { const v = validateSchema(clone(BOT)); return [!v.errors.length && !v.warnings.length, J([...v.errors, ...v.warnings].slice(0, 4))]; });
ck('검증 — 모르는 종목 · 없는 결과 변수 · 글이 아닌 결과 변수 · 범위 밖 솜씨 · 겹친 이름 · 앱이 없음', () => {
  const bad = clone(BOT); bad.arcade.shelf[0].games = ['go']; bad.arcade.result = 'nope'; bad.arcade.people[0].skill = 2; bad.arcade.people[1].name = '앤'; bad.arcade.table = 9; bad.arcade.people[2].fit = '없음'; bad.party.tabs = [];
  const num = clone(BOT); num.arcade.result = 'day';
  const e = validateSchema(bad), n = validateSchema(num), all = [...e.errors, ...e.warnings].map((x) => x.path);
  return [['$.arcade.shelf[0].games[0]', '$.arcade.result', '$.arcade.people[0].skill', '$.arcade.people[1].name', '$.arcade.table', '$.arcade.people[2].fit', '$.arcade'].every((p) => all.includes(p)) && n.errors.some((x) => x.path === '$.arcade.result' && x.msg.includes('글(text)')), J(all)];
});
ck('검증 — 절에서 읽는 변수를 지우면 잡힌다(식과 글 둘 다)', () => {
  const bad = clone(BOT); bad.vars = bad.vars.filter((v) => !['open', 'a'].includes(v.id)); const all = validateSchema(bad).errors.map((x) => x.path);
  return [all.includes('$.arcade.when') && all.includes('$.arcade.seats[0]'), J(all)];
});

// ── 종목이 끝까지 도는가 — 차린 자리 그대로. 내 자리(대타)도 규칙이 둔다 ──
const P6 = { ...clone(BOT) }; P6.arcade.shelf = [{ name: '전부', games: Object.keys(A.KINDS) }]; P6.arcade.item = '';
for (const id of Object.keys(A.KINDS)) ck(`${A.KINDS[id].name} — 구경 · 대타 모두 끝까지 돌고, 같은 씨앗이면 같은 줄`, () => {
  const lines = [], t0 = Date.now();
  for (const mode of ['watch', 'stand', 'play']) {
    const t = A.arcadeTable(P6, st(), { game: id, mode }, 'seed'); if (t.blocked) { if (A.KINDS[id].kind === 'watch' && mode === 'stand') continue; return [false, mode + ' ' + t.blocked]; }
    const run = () => { if (t.kind === 'watch') { const o = WATCH.playOut(id, t.seed, t.ps.map(WV.dress)); return o.done ? o.line : null; } const g = ROOM.GAMES[id].make(t.seed, t.ps); let n = 0; while (!g.over && n++ < 5000) g.act(g.think()); return g.over ? g.line() : null; };
    const a = run(), b = run(); if (!a || a !== b || /undefined|NaN/.test(a)) return [false, `${mode}: ${a} / ${b}`];
    if (mode !== 'watch' && !a.includes('매니저')) return [false, `${mode}: 내 이름이 줄에 없다 — ${a}`];
    lines.push(a);
  }
  return [lines.length >= 2 && Date.now() - t0 < 60000, lines[0]];
});
ck('체스 규칙 — 처음 자리에서 세 수까지의 수 8902', () => [ROOM.perft(ROOM.fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'), 3) === 8902, '']);
ck('포커 족보 — 스트레이트가 트리플을 이기고, 플러시가 스트레이트를 이긴다', () => {
  const c = (r, s) => s * 13 + r, straight = ROOM.rate([c(3, 0), c(4, 1), c(5, 2), c(6, 3), c(7, 0), c(0, 1), c(11, 2)]), trips = ROOM.rate([c(9, 0), c(9, 1), c(9, 2), c(2, 3), c(5, 0), c(0, 1), c(11, 2)]), flush = ROOM.rate([c(1, 0), c(4, 0), c(6, 0), c(9, 0), c(11, 0), c(0, 1), c(3, 2)]);
  return [flush > straight && straight > trips, J([trips, straight, flush])];
});

const bad = R.filter((x) => !x[0]);
for (const [ok, n, x] of R) console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : ' → ' + String(x).slice(0, 600)}`);
console.log(`test-arcade: ${R.length - bad.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
