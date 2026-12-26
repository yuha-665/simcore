const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.58.1 — 고치기 전과 똑같이 도는가. 저장소의 봇 전부를 정해진 씨앗으로 아무렇게나 놀려 다섯 갈래를 본다
//   검사(검증기가 하는 말) · 값(상태 전부) · 본문(메인 AI가 받는 글) · 보조(보조 AI가 받는 글) · 화면(상태창 · 태블릿 · 지도 · 달력 · 톡방 · 방송)
//
//   node 테스트/test-same.js                 적어 둔 지문(fixtures/same.json)과 같은가 — 스위프가 부르는 꼴
//   node 테스트/test-same.js HEAD            그 커밋(또는 옛 simcore.plugin.js 파일)과 나란히 놀려, 처음 갈라지는 글 · 옛 세이브 이어 하기 · 새로 생긴 진단까지
//   node 테스트/test-same.js --update        지문을 다시 적는다 — 달라져야 맞는 고침일 때만
//
// 겉을 안 바꾸는 정리(공통으로 묶기)는 --update 없이 통과해야 한다. 일부러 바꾼 것이면 same.json의 달라진 줄이 곧 이 고침이 건드린 봇과 갈래다.
// 봇의 스키마가 바뀐 줄은 엔진 탓인지 알 수 없어 견주지 않고 알리기만 한다 — 봇만 고친 커밋이 여기서 막히지 않게.
const fs = require('fs'), { execFileSync } = require('child_process'), crypto = require('crypto');
const GOLD = __P('fixtures/same.json'), PARTS = ['검사', '값', '본문', '보조', '화면'], J = JSON.stringify, clone = (o) => JSON.parse(J(o)), arg = process.argv[2];
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const load = (src) => { const req = new Function(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;return SimCore;')().require; return (n) => { try { return req(n); } catch { return null; } }; };   // 옛 판에 없는 모듈은 null
const NOW = load(fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'));

const FILES = { 바이오로이드: '바이오로이드/바이오로이드-스키마.json', 베리디아: '베리디아/영지-변수상태창-신안.json', 얼헌: '얼헌/헌터-신안.json', 아틀리에: '아틀리에/공방-아틀리에.json', 조퇴악녀: '조퇴악녀/조퇴악녀-스키마.json',
  설원: '설원/설원-스키마.json', 아이돌: '아이돌DLC/미소녀유니버스-아이돌.json', 던전러너: '던전러너/던전러너.json', 페르소나테이블: 'trpg봇/페르소나테이블.json' };
const FULL = require('./fixtures/fields-full.js');
const BOTS = { 모든칸: FULL.MAIN, 줄임꼴: FULL.PLAIN, ...Object.fromEntries(Object.entries(FILES).map(([n, f]) => [n, JSON.parse(fs.readFileSync(__P('..', f), 'utf8'))])),
  ...Object.fromEntries(Object.entries(NOW('templates').TEMPLATES).map(([k, t]) => [`템플릿:${k}`, t.schema])) };

// ── 놀리기 ──
const mul = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const SEEN = '그가 웃었다. 밤이 깊었다.';
/** 턴 사이에 유저가 패널에서 할 만한 일 하나. 상태를 바꿔 돌려준다 */
function meddle(Q, s, st, r) {
  const G = Q('engine'), pick = (a) => a[Math.floor(r() * a.length)], byId = Object.fromEntries((s.vars || []).map((v) => [v.id, v])), put = (x) => { if (x && !x.error && x.ok !== false) Object.assign(st.vars, x.changes); return st; }, look = G.makeLookup;
  const party = Q('party'), shop = Q('shop'), quest = Q('quest'), sch = Q('schedule'), msgr = Q('messenger'), map = Q('map'), n = Math.floor(r() * 13);
  if (n === 0 && s.actions?.length) { const a = pick(s.actions); return (a.instant && G.runInstant ? G.runInstant(s, st, a.id) : G.toggleAction(s, st, a.id))?.state || st; }
  if (n === 1 && s.party) { const it = pick(party.allItems(s)), x = it && party.applyUpgrade(s, st, it.var); if (x?.ok && x.deed) G.noteDeed?.(st, x.deed); return put(x); }
  if (n === 2 && s.party) { const sl = pick(party.allSlots(s)); return sl ? put(party.applyPartyPick(s, st, sl.var, pick(byId[sl.var]?.enum || ['']))) : st; }
  if (n === 3 && s.schedule && sch) {
    const c = sch.scheduleConfig(s), days = Q('time').timeConfig(s)?.weekdays || [], m = c?.crew?.length ? pick(c.crew) : null, k = r() < 0.5 ? 'job' : 'rest', d = m ? null : pick(Object.keys(c?.days || {}));
    if (m) return byId[m[k]] ? put(sch.applyCrewPick(c, byId, st.vars, m.id, k, pick(byId[m[k]].enum))) : st;
    return d ? put(sch.applySchedulePick(c, byId, st.vars, d, pick(byId[c.days[d]].enum), G.weekdayNow(s, st.vars), days)) : st;
  }
  if (n === 4 && s.schedule && G.armFastForward) return G.armFastForward(s, st, true)?.state || st;
  if (n === 5 && (s.shop || s.shops)) {
    for (const c of shop.shopConfigs(s)) {
      const o = shop.shopStateOf(st, c), id = c.id ?? undefined, has = c.sellFrom && st.vars[c.sellFrom]?.length;
      if (has && r() < 0.4) shop.sell(s, st, pick(st.vars[c.sellFrom]), 7, id, look);
      else if (c.exchange && r() < 0.2) for (const x of [].concat(c.exchange)) shop.exchange(s, st, 2, pick(['buy', 'sell', 'in', 'out']), x.var, id);
      else if (o?.stock?.length) shop.buy(s, st, pick(o.stock).id, id, look);
    }
  }
  if (n === 6 && s.questBoard) { const mine = st.vars[s.questBoard.listVar], o = st.questBoard?.offers; if (mine?.length && r() < 0.3) quest.cancel(s, st, pick(mine), look); else if (o?.length) quest.accept(s, st, pick(o).id, look); }
  if (n === 7 && s.board) Q('board').applyUserPost(s, st, { title: '제목', author: '나', body: '본문' });
  if (n === 8 && st.msgr?.rooms?.length) { const id = pick(st.msgr.rooms).id; if (msgr.canSend(s, st, id)?.ok) msgr.userMsg(s, st, id, '안녕'); }
  if (n === 9 && st.stream && G.castSend) return G.castSend(s, st, { name: '나', body: '좋아요', amount: pick([0, 100, 500]) })?.state || st;
  if (n === 10 && st.meta.pendingChoice) { const i = Math.floor(r() * 3); if (G.pickChoice(s, st, i)?.ok) st.meta.pendingChoicePick = i; }
  if (n === 11 && s.map && map?.addFind) {
    const v = map.mapView(s, st, look), own = st.vars[s.map.listVar] || [], x = own.length && r() < 0.6 ? (r() < 0.5 ? map.renameFind(s, st, look, { raw: pick(own), name: '고친 곳' }) : map.removeFind(s, st, { raw: pick(own) })) : map.addFind(s, st, look, { name: `빈터 ${Math.floor(r() * 9)}`, zone: v?.addZones?.[0] || '', sheet: v?.sheet });
    if (x?.ok) st.vars[x.listId] = x.next;
  }
  if (n === 12 && s.messenger && !s.messenger.rooms) {
    const c = msgr.msgrConfig(s), who = msgr.contacts(c, st), rooms = st.msgr?.rooms || [];
    if (!rooms.length || r() < 0.4) msgr.createRoom(c, st, { kind: who.length > 1 && r() < 0.5 ? 'group' : 'dm', members: who.slice(0, 2), name: '' }); else if (r() < 0.8) msgr.setActive(st, r() < 0.7 ? pick(rooms).id : null); else msgr.leaveRoom(st, pick(rooms).id);
  }
  return st;
}
/** 유저가 보낼 만한 글 — 액션 낱말이 든 말 · 채팅 명령도 */
function speech(s, r) {
  const pick = (a) => a[Math.floor(r() * a.length)], a = s.actions?.length ? pick(s.actions) : null, v = (s.vars || []).filter((x) => x.cmd);
  return pick(['다음', '잠을 잔다', '장을 본다', '사흘 뒤', '(빈말)', a?.keywords?.length ? `${pick(a.keywords)} 하러 간다` : '걷는다', a ? `/액션 ${a.label}` : '쉰다', v.length ? `/${pick(v).cmd} ${pick(['1', '-1', '새 물건', '켜기'])}` : '/날짜 +1일', '/선택 1']);
}
/** 보조가 줄 만한 답 — 열린 변수를 아무 값으로(없는 선택지 · 상한 밖도), 켜 둔 기능의 몫도 하나씩 */
function answer(Q, s, st, r, t, said) {
  const pick = (a) => a[Math.floor(r() * a.length)], ch = {};
  for (const a of Q('engine').auxAllowList(s, said, st) || []) {
    const v = (s.vars || []).find((x) => x.id === a.id); if (!v || r() < 0.4) continue;
    ch[a.id] = v.type === 'int' || v.type === 'float' ? Math.floor(r() * 40 - 20) : v.type === 'bool' ? r() < 0.5 : v.type === 'enum' ? pick([...v.enum, '없는값']) : v.type === 'list' ? { add: [`새것 ${t}`], remove: [] } : `글 ${t}`;
  }
  const c = (s.shop || s.shops) ? pick(Q('shop').shopConfigs(s)) : null, room = st.msgr?.rooms?.[0];
  return J({ changes: ch, reasons: {}, suggest: ['하나', '둘'], day_passed: r() < 0.2, ...(r() < 0.3 ? { clock: '23:10' } : {}), board: s.board ? { new: [{ title: '새 글', body: '내용', author: '익명' }], re: [] } : null,
    shop: c && { ...(c.id != null ? { id: c.id } : {}), stock: [1, 2, 3].map((i) => ({ name: `물건${t}_${i}`, cat: pick(c.categories || ['잡화']), price: 10 + i })) }, quests: s.questBoard ? { new: [1, 2].map((i) => ({ title: `의뢰${t}_${i}`, client: '촌장', pay: 50, days: 3 })) } : null,
    msgr: room ? [{ id: room.id, msgs: [{ from: (room.members || [])[0], body: '응' }] }] : null, stream: s.stream ? { chat: [{ who: '시청자', text: 'ㅋㅋ' }] } : null, ...(s.sheets && r() < 0.3 ? { sheet_moment: true } : {}),
    choices: s.liveChoices ? { desc: '갈림길', items: ((Array.isArray(s.liveChoices) ? s.liveChoices[0] : s.liveChoices).tags || [{}, {}]).slice(0, 3).map((x, i) => ({ label: `길 ${i + 1}`, tag: x.id })) } : null }).slice(0, r() < 0.05 ? -30 : undefined);   // 가끔 잘린 답
}
function screens(Q, s, st, log) {
  const acts = (s.actions || []).map((a) => ({ id: a.id, label: a.label, ok: true })), out = [Q('render').renderStatusHtml(s, st, log, acts, {})], look = Q('engine').makeLookup;
  if (s.party) { const v = Q('party').partyView(s, st, { actionStates: acts }); out.push(J(v)); if (s.party.nav === 'apps' && Q('tablet')) for (const x of [null, ...v.tabs]) out.push(Q('tablet').renderTabletHtml(v, { tab: x?.id })); }
  if (s.map) out.push(Q('map').renderMapHtml(Q('map').mapView(s, st, look)));
  if (s.calendar) out.push(J(Q('calendar').monthView(s, st)));
  if (s.messenger?.rooms && Q('msgrapp')) out.push(Q('msgrapp').renderTalkHtml(Q('messenger').appView(s, st), { room: st.msgr?.rooms?.[0]?.id }));
  if (st.stream) out.push(J(Q('stream').panelView(s, st)));
  return out.join('\n');
}
/** 한 턴 — 어댑터와 같은 차례로: 패널에서 손대기 → 낱말 · 명령 → 전송 → 보조에게 묻기 → 응답 → 그리기. 가끔 리롤하고, 가끔 채팅을 다시 연다 */
async function turn(Q, s, se, seed, t) {
  const G = Q('engine'), r = mul(seed * 31 + t), U = t * 2 + 1, idx = U - 1, out = { 값: '', 본문: '', 보조: '', 화면: '' };
  for (let k = 0; k < 3; k++) se.current = meddle(Q, s, se.current, r);
  let user = speech(s, r); const said = `${SEEN} ${user}`;
  se.current = G.autoArmActions?.(s, se.current, user, { recent: null })?.state || se.current;
  if (user.startsWith('/')) { const c = G.applyChatCommands(s, se.current, user); if (c.applied?.length) { se.current.vars = c.vars; if (c.meta) se.current.meta = c.meta; if (c.pick != null) se.current.meta = { ...se.current.meta, pendingChoicePick: c.pick }; } user = c.text; }
  await se.store.save('out', idx, se.current);
  const text = answer(Q, s, se.current, r, t, said), again = r() < 0.15 ? 2 : 1;
  for (let k = 0; k < again; k++) {   // 두 번째는 리롤 — 같은 결과여야 하고, 그것도 지문에 들어간다
    const x = await se.onSend(U, user, { seenSheets: s.sheets ? [] : null });
    out.본문 += x.promptBlock; out.보조 += `${G.buildAuxPrompt(s, x.state, SEEN, user, '')}\n${G.auxOutputBudget(s, x.state, said)} ${!!G.auxHasWork?.(s, x.state, SEEN)}`;
    const o = await se.onOutput(U + 1, text, said, said); out.값 += J(o.state); out.화면 += screens(Q, s, o.state, o.changeLog);
  }
  if (t % 9 === 8) await se.init(U + 1);
  return out;
}
/** 채팅 하나. from = 이어 할 저장소(Map) */
async function begin(Q, s, seed, from = null, at = -1) {
  const m = new Map(from || []), se = new (Q('session').SimSession)(s, { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, remove: (k) => { m.delete(k); }, keys: () => [...m.keys()] }, { chatId: `same${seed}`, random: mul(seed + 5) });
  await se.init(at); se.box = m;
  if (!from) { se.current.meta.setupDone = true; if (seed % 2 === 0) for (const v of s.vars || []) if (v.type === 'int' && /gold|money|cole|coin|fund|cash|credit/i.test(v.id)) se.current.vars[v.id] = Math.min(v.max ?? 50000, 50000); }
  return se;
}
const says = (Q, s) => { const v = Q('validate').validateSchema(clone(s)); return [...v.errors.map((e) => `오류 ${e.path}: ${e.msg}`), ...v.warnings.map((w) => `경고 ${w.path}: ${w.msg}`)]; };
const SEEDS = [1, 2, 3], TURNS = (n) => (/바이오로이드|베리디아/.test(n) ? 28 : 45);   // 큰 봇은 한 턴이 느리다
const guard = async (f) => { try { return await f(); } catch (e) { return { 던짐: `던짐: ${e.message}` }; } };

// ── 견주기 ──
const R = []; const ck = (n, ok, x = '') => R.push([!!ok, n, x]);
async function beside() {
  const OLD = load(fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : execFileSync('git', ['show', `${arg}:simcore.plugin.js`], { cwd: __P('..'), maxBuffer: 1 << 28 }).toString());
  const around = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; const cut = (x) => x.slice(Math.max(0, i - 40), i + 70).replace(/\n/g, '⏎'); return `\n      전: …${cut(a)}…\n      뒤: …${cut(b)}…`; };
  const lines = (before, after) => { const less = before.filter((x) => !after.includes(x)), more = after.filter((x) => !before.includes(x)), show = (k, l) => l.slice(0, 4).map((x) => `\n      ${k} ${x.slice(0, 180)}`).join('') + (l.length > 4 ? `\n      ${k} … 외 ${l.length - 4}줄` : ''); return less.length || more.length ? show('빠짐', less) + show('생김', more) : ''; };
  for (const [name, s] of Object.entries(BOTS)) {
    const first = {}, seen = lines(says(OLD, s), says(NOW, s)); if (seen) first.검사 = seen;
    for (const seed of SEEDS) {
      const a = await guard(() => begin(OLD, clone(s), seed)), b = await guard(() => begin(NOW, clone(s), seed));
      for (let t = 0; t < TURNS(name) && !a.던짐 && !b.던짐; t++) {
        if (t === 12) {   // 옛 판이 저장한 채팅을 새 판에서 이어 한다
          const go = async (Q) => turn(Q, clone(s), await begin(Q, clone(s), seed, a.box, t * 2), 77, t), x = await guard(() => go(OLD)), y = await guard(() => go(NOW));
          if (!x.던짐 && x.값 !== y.값) first['옛 세이브 이어 하기'] ??= around(x.값, y.값 || y.던짐);
        }
        const x = await guard(() => turn(OLD, a.schema, a, seed, t)), y = await guard(() => turn(NOW, b.schema, b, seed, t));
        if (x.던짐 || y.던짐) { if (x.던짐 !== y.던짐) first.값 ??= ` (${t + 1}번째 턴) 전: ${x.던짐 || '돈다'} · 뒤: ${y.던짐 || '돈다'}`; break; }
        for (const p of PARTS.slice(1)) if (x[p] !== y[p]) first[p] ??= ` (씨앗 ${seed}, ${t + 1}번째 턴)${around(x[p], y[p])}`;
      }
    }
    const finds = (Q) => guard(() => Q('diagnose').diagnose(clone(s), { turns: 25, runs: 2, actionImpact: false }).findings.map((f) => `${f.sev} ${f.tag} ${f.text}`)), d0 = await finds(OLD), d1 = await finds(NOW), dx = Array.isArray(d0) && Array.isArray(d1) ? lines(d0, d1) : '';
    if (dx) first.진단 = dx;
    console.log(Object.keys(first).length ? `≠ ${name}` : `= ${name}`); for (const [p, x] of Object.entries(first)) console.log(`   ${p}${x}`);
  }
}
async function golden() {
  const gold = fs.existsSync(GOLD) ? JSON.parse(fs.readFileSync(GOLD, 'utf8')) : {}, now = {}, moved = [];
  for (const [name, s] of Object.entries(BOTS)) {
    const run = { 검사: says(NOW, s).join('\n'), 값: '', 본문: '', 보조: '', 화면: '' };
    for (const seed of SEEDS) { const se = await begin(NOW, clone(s), seed); for (let t = 0; t < TURNS(name); t++) { const x = await turn(NOW, se.schema, se, seed, t); for (const p of PARTS.slice(1)) run[p] = hash(run[p] + x[p]); } }
    now[name] = { 봇: hash(J(s)), ...Object.fromEntries(PARTS.map((p) => [p, hash(run[p])])) };
    const g = gold[name]; if (arg === '--update') continue;
    if (!g || g.봇 !== now[name].봇) { moved.push(name); continue; }
    const off = PARTS.filter((p) => g[p] !== now[name][p]); ck(`${name} — 적어 둔 것과 같다`, !off.length, `달라짐: ${off.join(' · ')}`);
  }
  if (arg === '--update') { fs.writeFileSync(GOLD, `{\n${Object.entries(now).map(([n, x]) => `  ${J(n)}: ${J(x)}`).join(',\n')}\n}\n`); console.log(`지문을 적었다 — 봇 ${Object.keys(now).length}개`); return; }
  if (moved.length) console.log(`(봇이 바뀌어 견주지 않음: ${moved.join(', ')} — 엔진을 안 고쳤으면 --update)`);
  ck('견준 봇이 절반을 넘는다', R.length > Object.keys(BOTS).length / 2, `${R.length}/${Object.keys(BOTS).length} — --update로 다시 적을 것`);
  let bad = 0; for (const [ok, n, x] of R) { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); }
  if (bad) console.log('\n겉을 안 바꾸려던 고침이면 되돌아볼 것 — node 테스트/test-same.js HEAD 가 어디서 갈라지는지 보여 준다. 일부러 바꾼 것이면 --update');
  console.log(`[test-same] ${R.length - bad} passed, ${bad} failed`); process.exitCode = bad ? 1 : 0;
}
(arg && arg !== '--update' ? beside() : golden()).catch((e) => { console.log('FAIL 끝까지 못 돌았다 →', e.stack); console.log('[test-same] 0 passed, 1 failed'); process.exitCode = 1; });
