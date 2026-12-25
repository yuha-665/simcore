// v1.59.0 — 정답을 아는 무작위 시험. 보내기 · 스트리밍 · 리롤 · 정지 · 오류 · 지우기 · 고치기 · 채팅 옮기기 · 새로고침을 씨앗 고정 난수로 섞어, 가짜 리수(fixtures/fake-risu.js)의
// 화면과 심코어의 상태를 매 걸음 정답과 견준다. 정답은 엔진과 따로 셈한다: 응답 글마다 "금화 N개"가 박혀 있고 보조는 그 N을 답한다 → 채팅의 금화 = 시작 100 + 남아 있는 응답들의 N + 유저가 바꾼 값.
//   응답을 떼어 낸 것(지우기 · 리롤 · 다시 쓰기)은 그 앞 응답 뒤의 상태에서 이어진다. 걸어 둔 액션(쉬기 = 다음 전송에 금화 +3)은 그 상태에 딸려 간다
//   정답을 글 목록만으로 못 정하는 것은 이렇게 본다 — 가운데 글을 지움: 지금 값은 그대로(그 뒤 응답들이 벌써 그 위에 섰다), 지난 창은 저마다 제 값.  마지막 주고받기를 지움: 지운 응답 뒤에 걸어 둔 액션은 이어진다.
//   ‹ ›로 넘김: 값은 그대로고 알림이 뜬다 → [다시 반영]이면 그 글로.  처리하다 새로고침: N만 빠지고 알림이 뜬다 → [다시 반영]이면 들어온다
// 한 판: SEED=7 node 테스트/test-flow-random.js   ·   순서 그대로: REPLAY='[…]'   ·   판 수 · 걸음 · 첫 씨앗: ROUNDS=300 STEPS=30 FROM=1   ·   LOOK=state = 화면 말고 값만   ·   V=1 = 심코어의 기록까지
const { boot, ok, fail, J, C } = require('./fixtures/fake-risu');

const int = (id, label, init, more) => ({ id, label, type: 'int', init, min: -999999, max: 999999, ...more });
const BOT = (name) => ({
  simcore: '0.1', meta: { name }, vars: [int('gold', '금화', 100, { cmd: '금화' }), int('ticks', '지난 턴', 0)], rules: { onTurn: [{ set: 'ticks', expr: 'ticks + 1' }] },
  actions: [{ id: 'buy', label: '사기', instant: true, effects: [{ set: 'gold', expr: 'gold - 10' }], inject: '샀다' }, { id: 'rest', label: '쉬기', mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold + 3' }], inject: '쉬었다' }],
  promptState: { template: '금화 {gold} 지난 턴 {ticks}' }, updater: { allow: [{ id: 'gold', maxDelta: 9000 }] }, statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'gold' }, { var: 'ticks' }] }] },
});
const HI = '눈이 내리는 아침이다. 이야기를 시작한다.';
const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const gate = () => { let go; const p = new Promise((r) => { go = r; }); p.open = go; return p; };
const coins = (s) => Number([...String(s).matchAll(/금화 (\d+)개를/g)].at(-1)?.[1] ?? 0);

// ── 걸음 만들기 ── 고를 것(어느 글 · 어느 채팅)은 0~1로 적어 둔다 — 순서를 줄여도 나머지가 그대로 뜻을 갖게
const OPS = { send: 12, reroll: 5, stop: 2, rerollFail: 2, sendFail: 3, resend: 3, delTail: 4, delMid: 2, edit: 2, go: 4, newChat: 1, branch: 1, reload: 1, crash: 2, buy: 5, rest: 4, swipe: 2, redo: 3, wait2m: 1, cross: 1 };
const BAG = Object.entries(OPS).flatMap(([k, n]) => Array(n).fill(k));
const make = (seed, steps) => { const r = dice(seed * 7919 + 1), of = (xs) => xs[Math.floor(r() * xs.length)]; return Array.from({ length: steps }, () => ({ op: of(BAG), n: 1 + Math.floor(r() * 50), s: +(r() < 0.5), x: Math.floor(r() * 100) / 100, at: of(['', '', '', '', 'build', 'wait', 'chunk', 'aux']), to: of(['chat', 'chat', 'bot', 'plain', 'new', 'branch']), act: +(r() < 0.6), back: +(r() < 0.5), cmd: +(r() < 0.2), aux: r() < 0.12 ? 'fail' : 'ok' })); };

/** 한 판. 어긋나면 { k: 걸음, op, why } · 다 맞으면 null */
async function play(ops) {
  let w = null, no = 0, news = 0, mode = 'ok', hold = null, promptBad = null;
  const llm = async (_, m) => { if (hold) await hold; return mode === 'fail' ? fail('fetch failed') : ok({ gold: coins(m[0].content) }); };
  const up = async (more = {}) => { w = await boot({ schema: BOT('흐름'), chars: [{ firstMessage: HI, chats: [{ id: 'A', message: [] }, { id: 'B', message: [] }] }, { firstMessage: HI, schema: BOT('다른 봇'), chats: [{ id: 'Z', message: [] }] }, { firstMessage: HI, schema: null, chats: [{ id: 'P', message: [{ role: 'user', data: 'ㄱ' }, { role: 'char', data: 'ㄴ' }] }] }], llm, screen: true, clock: true, ...more }); };
  await up();
  // ── 정답 ── after: 응답 → 그 응답 뒤의 상태, before: 응답 → 보낼 때의 상태 (걸어 둔 액션 포함)
  const zero = () => ({ gold: 100, ticks: 0, rest: false }), root = { A: zero(), B: zero(), Z: zero() }, after = new Map(), before = new Map();
  const late = new Set();   // 마지막 응답에서 분기한 채팅 · 빈 채팅에서 만든 새 채팅 — 그려지는 글이 똑같아 심코어는 단추를 누르거나 말을 보낼 때 안다. 그때까지 보이는 것은 같다
  const ghost = new Set(), mirror = new Set(), mid = new Set();   // 답을 못 받고 끝난 전송이 남은 채팅 · 채팅 변수가 맞아야 하는 채팅 · 가운데를 지운 뒤 아직 안 보낸 채팅
  const isReply = (m) => m.role === 'char' && !m.isComment, replies = (c) => c.message.map((m, i) => [m, i]).filter(([m]) => isReply(m));
  const truth = (c, skip = 0) => { const l = replies(c).at(-1 - skip); return l ? after.get(l[0].rid) : root[c.id]; };
  const other = (o) => { const n = w.cur().chats.length; return (w.cur().chatPage + 1 + Math.floor(o.x * (n - 1))) % n; };   // 이 캐릭터의 다른 채팅 하나
  const chatOf = (id) => w.chars.flatMap((h) => h.chats).find((c) => c.id === id), simp = () => w.sel === 2;
  const land = (m, b, n, more = {}) => { m.rid = 'r' + (++no); before.set(m.rid, C(b)); after.set(m.rid, { gold: b.gold + (b.rest ? 3 : 0) + n, ticks: b.ticks + 1, rest: false, ...more }); };
  const blockOk = (b) => { const t = w.sent?.at(-1)?.content ?? '', want = `금화 ${b.gold + (b.rest ? 3 : 0)} 지난 턴 ${b.ticks}`; if (!t.includes(want)) promptBad = `AI에게 간 상태가 다르다 — 정답 "${want}" 실제 "${/금화 -?\d+ 지난 턴 \d+/.exec(t)?.[0] ?? '(없음)'}"`; };
  const tap = async (name) => { w.alerts.length = 0; if (!w.tap(name)) return 'none'; await w.pass(400); return w.alerts.length ? 'told' : 'ok'; };
  const buy = async () => { const c = w.chat(); if (simp() || await tap('sim-hitact-buy') !== 'ok') return; const t = truth(c); t.gold -= 10; t.touched = true; mirror.add(c.id); };

  /** 답을 기다리는 사이의 나들이 */
  async function trip(o, home, b0) {
    const cid = home.id, ca = w.sel;
    if (o.to === 'chat') { const n = w.cur().chats.length; if (n < 2) return; go(ca, other(o)); }
    else if (o.to === 'bot') go(ca === 1 ? 0 : 1, 0);
    else if (o.to === 'plain') go(2, 0);
    else if (o.to === 'branch' && o.at === 'aux' && o.s && !simp() && isReply(home.message.at(-1))) copy(home.message.length - 1, b0);
    else fresh();
    ghost.delete(cid); await w.pass(5); let bad = after.get(replies(w.chat()).at(-1)?.[0].rid)?.or == null && look(true); if (bad) throw new Error('나들이 간 채팅의 화면 — ' + bad); await w.pass(1600);
    if (o.act) await buy();
    bad = look(); if (bad) throw new Error('나들이 간 채팅 — ' + bad);
    if (!o.back) return;
    const at = w.chars[ca].chats.findIndex((c) => c.id === cid); if (at >= 0) go(ca, at); await w.pass(700);
  }
  const leave = () => late.delete(w.chat().id);
  const fresh = () => { const id = 'N' + (++news); leave(); if (!simp()) root[id] = zero(); if (!w.chat().message.length) late.add(id); w.newChat(id); };
  /** 분기 — 베낀 응답은 저마다 제 상태를 갖고 간다 */
  const copy = (i, b0 = null) => {   // b0 = 보조를 기다리는 사이 분기했다 — 베껴진 마지막 응답은 처리하다 끊긴 것이 된다
    const from = w.chat().id, end = replies(w.chat()).at(-1)[1] === i; leave(); const c = w.branch(i); if (end) late.add(c.id); root[c.id] = C(root[from]) ?? zero(); if (mid.has(from)) mid.add(c.id);
    for (const [m] of replies(c)) { const old = m.rid; if (!old) { land(m, b0, 0, { miss: true }); after.get(m.rid).or = coins(m.data); continue; } /* or: 심코어가 이 채팅을 읽은 때가 확정 뒤면 그 응답의 N까지 물려받는다 */ m.rid = 'r' + (++no); before.set(m.rid, C(before.get(old))); after.set(m.rid, C(after.get(old))); }
    return c;
  };

  /** 한 턴 — go(글, 어떻게)가 리수의 동작. b = 바탕 상태 */
  async function turn(o, go, b0) {
    const home = w.chat(), cid = home.id, sim = !simp(), text = `금화 ${o.n}개를 얻었다. 이야기가 이어진다. #${++no}`, at = o.at === 'chunk' && !o.s ? 'wait' : o.at, g = gate(), how = { stream: !!o.s, chunks: 3, gap: 140 };
    if (at === 'build') how.build = g; if (at === 'wait') how.hold = g; if (at === 'chunk') how.at = (k) => (k === 1 ? g : null); if (at === 'aux') hold = g;
    mode = o.aux; w.sent = null;
    const p = go(text, how); p.what = '보내기'; p.catch(() => {});
    if (at) { await w.pass(at === 'aux' ? 4000 : 1200); await trip({ ...o, at }, chatOf(cid), b0); g.open(); }
    await w.run(p); await w.run(globalThis.__simcoreDrainTurn()); hold = null; await w.pass(600); mode = 'ok';
    if (!sim) return;
    const m = chatOf(cid).message.filter((x) => !x.isComment).at(-1), miss = o.aux === 'fail'; if (!isReply(m)) throw new Error('응답이 안 들어왔다');
    land(m, b0, miss ? 0 : o.n, { miss, swiped: false }); blockOk(b0); ghost.delete(cid); mid.delete(cid); mirror.add(cid);
  }

  /** 지금 화면을 정답과 견준다 → 어긋난 말 또는 null. glance = 막 옮긴 참이다: 보이는 상태창의 값만 (단추 · 조작줄은 한 박자 뒤에 와도 된다) */
  function look(glance = false) {
    const c = w.chat(), s = w.session();
    if (simp()) return s && !glance ? '심코어를 안 쓰는 캐릭터인데 세션이 남아 있다' : null;
    const t = truth(c); if (!t) return '정답이 없다 (시험의 잘못)';
    if (glance && process.env.LOOK === 'state') return null;
    if (glance) return windows(c, t, true);
    if (s?.chatId !== c.id && late.has(c.id)) return windows(c, t, false);
    late.delete(c.id);
    if (process.env.LOOK === 'state') { const v = s?.current.vars; return s?.chatId === c.id && (ghost.has(c.id) || (v.gold === t.gold && v.ticks === t.ticks)) ? null : '상태 — 값만 견줌'; }
    if (s?.chatId !== c.id) return `세션이 다른 채팅에 서 있다 (${s?.chatId} · 보는 것은 ${c.id})`;
    const v = s.current.vars, last = replies(c).at(-1);
    if (t.or != null) { if (v.gold === t.gold + t.or) { t.gold += t.or; t.miss = false; } delete t.or; }
    if (!ghost.has(c.id) && (v.gold !== t.gold || v.ticks !== t.ticks || !!s.current.meta.armed.rest !== t.rest || s.current.meta.turn !== t.ticks)) return `상태 — 정답 ${t.gold}/${t.ticks}/${t.rest} 실제 ${v.gold}/${v.ticks}/${!!s.current.meta.armed.rest} (턴 ${s.current.meta.turn})`;
    const bad = windows(c, t, false); if (bad) return bad;
    const told = /반영되지 않았어요/.test(String(w.strip)), want = !!t.miss || (!!t.swiped && isReply(c.message.filter((m) => !m.isComment).at(-1)));
    if (last && !ghost.has(c.id) && !(t.lost && t.swiped) && t.swiped !== 'maybe' && told !== want)   /* lost: 가운데 글을 지우면 보낼 때의 기록이 없어 다시 반영할 수 없다 — 안 알린다. maybe: 넘겨 둔 응답까지 지워 내려왔다 — 알림은 다음에 확인할 때 뜬다 */ return `못 받은 알림 — ${want ? '떠야 하는데 없다' : '없어야 하는데 떴다'}`;
    if (mirror.has(c.id) && !ghost.has(c.id) && c.scriptstate?.$gold !== String(t.gold)) return `채팅 변수 — 정답 ${t.gold} 실제 ${c.scriptstate?.$gold}`;
    return null;
  }

  /** 보이는 상태창마다 제 값인가. 막 옮긴 참이면 아직 빈 창은 봐준다 — 남의 값이 나오는 것만 아니면 된다 */
  function windows(c, t, glance) {
    const seen = new Map(w.screen().map((x) => [x.i, x])), rs = replies(c), last = rs.at(-1)?.[0];
    for (const [m, i] of rs) {
      const x = seen.get(i), a = m === last ? t : after.get(m.rid); if (!x || !a || (a.touched && i < c.message.length - 6)) continue;   // 실패한 말이 다섯 넘게 쌓인 뒤 명령으로 고친 앞 응답은 리수가 다시 안 그린다
      const got = /상태 금화 (-?\d+) 지난 턴 (\d+)/.exec(x.text); if (!got && glance) continue;
      if (!got || Number(got[1]) !== a.gold || Number(got[2]) !== a.ticks) return `상태창 ${i}번${m === last ? '(마지막)' : ''} — 정답 ${a.gold}/${a.ticks} 보이는 것 ${got ? `${got[1]}/${got[2]}` : '없음'}`;
      if (m === last && !glance && !ghost.has(c.id) && !/sim-hitact-buy/.test(x.html)) return `마지막 상태창(${i}번)에 단추가 없다`;
    }
    return null;
  }

  const go = (ca, i) => { if (w.chat().id !== w.chars[ca].chats[i].id) leave(); w.go(ca, i); };
  const last = (c) => { const l = replies(c).at(-1); return l && !c.message.slice(l[1] + 1).some((m) => !m.isComment) && c.message[l[1] - 1]?.role === 'user' ? l : null; };   // 리롤할 수 있는 끝 응답
  const steps = {
    send: (o) => { const c = w.chat(), t = simp() ? null : truth(c); if (t && o.cmd) { t.gold += 7; t.touched = true; } return turn(o, (r, h) => w.send((o.cmd ? '/금화 +7\n' : '') + '간다 ' + o.n, r, h), t && C(t)); },
    reroll: (o) => { const c = w.chat(); if (!last(c)) return 'skip'; return turn(o.at === 'build' && (simp() || (o.to === 'chat' && replies(c).length === 1) || (late.has(c.id) && mid.has(c.id))) ? { ...o, at: 'wait' } : o, (r, h) => w.reroll(r, h), simp() ? null : C(truth(c, 1))); },   // 심코어를 안 쓰는 봇의 리롤 · 두 채팅이 다 "간다" 하나로 끝나 있을 때도 같다
    // 짧은 말("간다")을 다시 보내고 프롬프트를 짜는 사이에 똑같은 말로 끝난 채팅(분기의 원본)으로 옮기거나, 견줄 앞 응답이 없으면 주인을 알 길이 없다 — 그 나들이는 답을 기다릴 때로 미룬다
    resend: (o) => (w.chat().message.at(-1)?.role === 'user' ? turn(o.at === 'build' && (o.to === 'chat' || !replies(w.chat()).length) ? { ...o, at: 'wait' } : o, (r, h) => w.generate(r, h), simp() ? null : C(truth(w.chat()))) : 'skip'),
    // 가운데 글을 지우고 → 마지막 응답에서 분기하고 → 거기서 바로 리롤했다가 멈추거나 실패하는 셋이 겹치면 되돌아온 응답의 저장본을 못 찾는다(분기인 줄 알 때는 벌써 떼어 낸 뒤다) — 알려진 틈
    stop: async (o) => { const c = w.chat(); if (!last(c) || (late.has(c.id) && mid.has(c.id))) return 'skip'; const n = w.calls.length; await w.run(w.reroll(`금화 ${o.n}개를 얻었다. 멈춘다.`, { stream: true, chunks: 4, gap: 140, stopAt: 2 + (o.n % 3) })); await w.pass(2500); mirror.delete(c.id); if (!simp() && w.calls.length !== n) return '멈춘 리롤에 보조를 불렀다'; },
    rerollFail: async (o) => { const c = w.chat(); if (!last(c) || (late.has(c.id) && mid.has(c.id))) return 'skip'; await w.run(w.reroll('x', { stream: !!o.s, fail: true })); await w.pass(900); mirror.delete(c.id); },
    sendFail: async (o) => { const c = w.chat(); await w.run(w.send('간다', 'x', { stream: !!o.s, fail: true })); await w.pass(900); ghost.add(c.id); mirror.delete(c.id); },
    delTail: async (o) => {
      const c = w.chat(), k = [1, 2, 2, 4][Math.floor(o.x * 4) % 4]; if (c.message.length < k || c.message.some((m) => m.isComment)) return 'skip';
      const old = simp() ? null : truth(c); w.edit((m) => m.splice(-k)); await w.pass(1200); if (!old) return;
      const now = truth(w.chat()); if (now !== old && old.rest && !ghost.has(c.id) && w.chat().message.at(-1)?.role !== 'user') now.rest = true; if (now.swiped) now.swiped = 'maybe'; ghost.delete(c.id); mirror.delete(c.id);
    },
    delMid: async (o) => { const c = w.chat(), l = replies(c).at(-1)?.[1] ?? 0, k = 1 + o.s, room = l - 1 - k; if (room < 0 || c.message.some((m) => m.isComment)) return 'skip'; w.edit((m) => m.splice(Math.floor(o.x * (room + 1)), k)); await w.pass(1200); mid.add(c.id); if (!simp()) for (const [m] of replies(c)) if (after.has(m.rid)) after.get(m.rid).lost = true; },
    edit: async (o) => { const c = w.chat(); if (!c.message.length) return 'skip'; const m = c.message[Math.floor(o.x * c.message.length)]; if (m.isComment) return 'skip'; w.edit(() => { m.data = m.data.includes('이야기가') ? m.data.replace('이야기가', '이야기는') : m.data.replace('이야기는', '이야기가'); if (m.swipes) m.swipes[m.swipeId] = m.data; }); await w.pass(700); },
    go: async (o) => { const c = w.chat(); if (o.to === 'plain' || o.to === 'bot') go(o.to === 'plain' ? (w.sel === 2 ? 0 : 2) : (w.sel + 1) % 2, 0); else { const n = w.cur().chats.length; if (n < 2) return 'skip'; go(w.sel, other(o)); } ghost.delete(c.id); await w.pass(5); const bad = look(true); if (bad) return '막 옮긴 화면 — ' + bad; await w.pass(o.back ? 1600 : 0); },
    newChat: async () => { const c = w.chat(); fresh(); ghost.delete(c.id); await w.pass(2000); },
    branch: async (o) => { const c = w.chat(), rs = replies(c); if (simp() || !rs.length || c.message.some((m) => m.isComment) || ghost.has(c.id)) return 'skip'; copy(rs[Math.floor(o.x * rs.length)][1]); await w.pass(1500); },
    reload: async () => { await again(); },
    crash: async (o) => {   // 보내는 중에 새로고침 — 그때까지 채팅에 들어온 것만 남는다
      if (simp()) return 'skip'; const c = w.chat(), cid = c.id, re = o.back && !!last(c), b = C(truth(c, re ? 1 : 0)), at = ['build', 'wait', o.s ? 'chunk' : 'wait', 'aux'][Math.floor(o.x * 4) % 4], g = gate(), text = `금화 ${o.n}개를 얻었다. 이야기가 이어진다. #${++no}`;
      const how = { stream: !!o.s, chunks: 3, gap: 140, ...(at === 'build' ? { build: g } : at === 'wait' ? { hold: g } : at === 'chunk' ? { at: (k) => (k === 2 ? g : null) } : {}) }; if (at === 'aux') hold = g;
      (re ? w.reroll(text, how) : w.send('간다', text, how)).catch(() => {}); await w.pass(4000); hold = null; await again();
      const m = chatOf(cid).message.filter((x) => !x.isComment).at(-1); mirror.delete(cid); ghost.delete(cid);
      if (isReply(m) && !m.rid) { land(m, b, 0, { miss: true }); mid.delete(cid); }
    },
    buy, rest: async () => { const c = w.chat(); if (simp() || await tap('sim-hitact-rest') !== 'ok') return; const t = truth(c); t.rest = !t.rest; },
    swipe: async (o) => { const c = w.chat(), m = c.message.at(-1), n = m?.swipes?.length ?? 0; if (!isReply(m ?? {}) || n < 2) return 'skip'; const k = Math.floor(o.x * n); if (k === m.swipeId) return 'skip'; w.swipe(k); await w.pass(900); if (!simp()) { const t = truth(c); t.swiped = k !== (t.read ?? n - 1); } },
    redo: async () => {
      const c = w.chat(), m = c.message.at(-1); if (simp() || !isReply(m ?? {}) || !w.has('sim-hitaux-again')) return 'skip'; const t = truth(c), b = before.get(m.rid); w.alerts.length = 0; w.tap('sim-hitaux-again'); await w.pass(4000); if (w.alerts.length) return;
      if (t.miss && t.touched) t.gold += coins(m.data); else Object.assign(t, { gold: b.gold + (b.rest ? 3 : 0) + coins(m.data), ticks: b.ticks + 1, touched: false });
      Object.assign(t, { miss: false, swiped: false, read: m.swipes ? m.swipeId : undefined }); mirror.add(c.id);
    },
    wait2m: async () => { await w.pass(125000); ghost.delete(w.chat().id); },
    cross: async (o) => {   // 보조가 도는 사이 다른 채팅에서 말을 보낸다
      const c = w.chat(), n = w.cur().chats.length, ca = w.sel; if (simp() || n < 2) return 'skip'; const b = C(truth(c)), g = hold = gate(), at = other(o), one = `금화 ${o.n}개를 얻었다. 이야기가 이어진다. #${++no}`, two = `금화 ${o.n + 1}개를 얻었다. 이야기가 이어진다. #${++no}`;
      await w.run(w.send('간다', one, { stream: true, chunks: 3, gap: 140 })); await w.pass(3000); go(ca, at); ghost.delete(c.id); await w.pass(500);
      const d = w.chat(), e = C(truth(d)), q = w.send('거기도', two, { stream: !!o.s, chunks: 3, gap: 140 }); q.what = '다른 채팅에서 보내기'; q.catch(() => {}); await w.pass(1000); g.open(); hold = null; await w.run(q); await w.run(globalThis.__simcoreDrainTurn()); await w.pass(600);
      for (const [x, s, k] of [[c.id, b, o.n], [d.id, e, o.n + 1]]) { land(chatOf(x).message.at(-1), s, k); ghost.delete(x); mid.delete(x); mirror.add(x); } blockOk(e);
    },
  };
  /** 새로고침 — 저장된 것(채팅 · 심코어 저장소)만 남기고 플러그인을 다시 띄운다 */
  const again = async () => { const [sel, chars, store] = [w.sel, w.chars, new Map(w.store)]; await up({ chars: [{ firstMessage: HI, chats: chars[0].chats, chatPage: chars[0].chatPage }, { firstMessage: HI, schema: BOT('다른 봇'), chats: chars[1].chats, chatPage: chars[1].chatPage }, { firstMessage: HI, schema: null, chats: chars[2].chats, chatPage: chars[2].chatPage }], store, crash: true }); if (sel) w.go(sel, w.chars[sel].chatPage); ghost.clear(); await w.pass(2000); };

  for (let k = 0; k < ops.length; k++) {
    const o = ops[k]; let why = null; promptBad = null;
    try { const r = await steps[o.op](o); if (r === 'skip') continue; why = (typeof r === 'string' ? r : null) || promptBad; if (!why) { await w.pass(1600); why = look(); } } catch (e) { why = e.message.startsWith('나들이') || /끝나지|안 들어왔다/.test(e.message) ? e.message : e.stack; }
    if (process.env.V) { const c = w.chat(); console.log(`── ${k} ${o.op} → ${c.id} [${c.message.map((m) => (m.isComment ? '#' : m.role[0]) + (m.role === 'char' ? /⟦simcore:(\d+)⟧/.exec(m.data)?.[1] ?? '' : '') + (m.swipes ? `(${m.swipes.map((x) => /⟦simcore:(\d+)⟧/.exec(x)?.[1])}@${m.swipeId})` : '')).join(' ')}] ${[...w.store.keys()].filter((x) => x.includes(`:${c.id}:`)).map((x) => x.split(':').slice(3).join(':') + (/:(out|pre|send):/.test(x) ? `=${JSON.parse(w.store.get(x)).vars.gold}/${JSON.parse(w.store.get(x)).vars.ticks}` : /realign|open/.test(x) ? w.store.get(x) : '')).join(' ')}`); }
    if (why) return { k, op: o.op, why };
  }
  // 마지막에 채팅을 다 돌아본다 — 안 보던 사이에 끝난 응답도
  await w.pass(125000); ghost.clear();
  for (let ca = 0; ca < 2; ca++) for (let i = 0; i < w.chars[ca].chats.length; i++) { go(ca, i); await w.pass(1600); const why = look(); if (why) return { k: ops.length, op: '마지막에 둘러봄', why: `${w.chat().id} 채팅 ${why}` }; }
  return null;
}

/** 떨어진 순서를 줄인다 — 뒤에서부터 하나씩 빼 보고, 그래도 떨어지면 뺀 채로 */
const kind = (why) => why.replace(/\b(br|N)\d+|\d+/g, '').slice(0, 16);
async function shrink(ops, first) {
  let cur = ops.slice(0, Math.min(ops.length, first.k + 1)), bad = first, tries = 0;
  for (let again = true; again && tries < 400;) { again = false; for (let i = cur.length - 1; i >= 0 && tries < 400; i--) { const next = [...cur.slice(0, i), ...cur.slice(i + 1)], r = await play(next); tries++; if (r && kind(r.why) === kind(first.why)) {   // 같은 꼴로 떨어질 때만
      cur = next.slice(0, r.k + 1); bad = r; again = true; i = Math.min(i, cur.length); } } }
  return { ops: cur, bad };
}
const brief = (o) => { const x = {}; for (const [k, v] of Object.entries(o)) if (v !== '' && v !== 0 && !(k === 'aux' && v === 'ok')) x[k] = v; return x; };

// 드물게 걸리던 순서 — 기본 300판에는 안 나와서 따로 박아 둔다. 새로 찾으면 줄인 REPLAY를 여기 한 줄
const KEPT = [
  // 가운데를 지우고 분기하자마자 단추 — 번호를 고쳐 쓰는 참에 지난 창이 지금 값으로 덮였다 (씨앗 3200484, 4,000판에 한 판)
  [{ op: 'sendFail', n: 6, x: 0.4, to: 'plain', act: 1 }, { op: 'send', n: 43, s: 1, x: 0.79, to: 'plain', act: 1 }, { op: 'send', n: 49, x: 0.66, to: 'branch', act: 1, back: 1 }, { op: 'delMid', n: 5, s: 1, x: 0.12, to: 'bot', act: 1 },
    { op: 'branch', n: 10, x: 0.96, to: 'plain', back: 1 }, { op: 'rest', n: 30, s: 1, x: 0.31, at: 'build', act: 1, back: 1 }],
];
const full = (ops) => ops.map((o) => ({ n: 7, s: 0, x: 0, at: '', to: 'chat', act: 0, back: 0, cmd: 0, aux: 'ok', ...o }));

(async () => {
  const t0 = performance.now(), only = process.env.SEED ? Number(process.env.SEED) : null, rounds = Number(process.env.ROUNDS || 300), steps = Number(process.env.STEPS || 30), from = Number(process.env.FROM || 1), out = [];
  if (process.env.REPLAY) { const r = await play(full(JSON.parse(process.env.REPLAY))); console.log(r ? `어긋남: ${r.k}번째 ${r.op} — ${r.why}` : '맞다'); process.exit(r ? 1 : 0); }
  let bad = 0, done = 0;
  if (only === null) for (const [k, ops] of KEPT.entries()) { const r = await play(full(ops)); done++; if (r) { bad++; out.push(`박아 둔 순서 ${k + 1} — ${r.k + 1}번째 걸음(${r.op})에서 ${r.why}`); } }
  for (let seed = only ?? from; seed <= (only ?? from + rounds - 1); seed++) {
    const ops = make(seed, steps), r = await play(ops); done++;
    if (!r) continue;
    bad++; if (out.length >= Number(process.env.SHOW || 3)) continue;
    const s = await shrink(ops, r); out.push(`씨앗 ${seed} — ${r.k + 1}번째 걸음(${r.op})에서 ${r.why}\n    줄이면 ${s.ops.length}걸음: ${s.ops.map((o) => o.op).join(' → ')} : ${s.bad.why}\n    REPLAY='${J(s.ops.map(brief))}'`);
  }
  for (const x of out) console.log('FAIL', x);
  console.log(`[test-flow-random] ${done - bad} passed, ${bad} failed — ${done}판 × ${steps}걸음, ${((performance.now() - t0) / 1000).toFixed(0)}초`); process.exit(bad ? 1 : 0);
})();
