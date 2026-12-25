// 2026-12 점검 — 엔진 규칙에서 나온 것들. 하나마다 유저가 겪는 순서 그대로 놀려 보고 값을 본다
const path = require('path'), R = (...p) => path.resolve(__dirname, '..', ...p);
const E = require(R('core/engine.js')), { validateSchema } = require(R('core/validate.js')), { seededRng } = require(R('core/rng.js')), TM = require(R('core/time.js'));
const J = JSON.stringify;
let pass = 0, fail = 0, n = 0;
const ck = (name, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${name}${x === '' ? '' : ` → ${x}`}`); } };
const base = (o = {}) => ({ simcore: '0.1', meta: { name: 't' }, vars: [], derived: [], rules: { onTurn: [], events: [] }, actions: [], updater: { allow: [] }, promptState: { template: '' }, statusUI: { mode: 'off' }, ...o });
const rng = () => seededRng('점검', ++n, 't');
const V = (s) => { const r = validateSchema(JSON.parse(J(s))); return { ok: r.ok, err: r.errors.map((e) => `${e.path}: ${e.msg}`), warn: r.warnings.map((e) => `${e.path}: ${e.msg}`) }; };
const clean = (name, s) => { const v = V(s); ck(`${name} — 시험 봇이 검증을 넘는다`, v.ok && !v.warn.length, J([v.err, v.warn])); return s; };
const when = (s, st) => { const c = TM.timeConfig(s), k = TM.calendarOf(st.vars.time_epoch, c.calendar); return `${TM.formatDate('YYYY-MM-DD', k)} ${TM.formatClock('HH:mm', k)}`; };
const send = (s, st, o = {}) => E.sendPhase(s, st, { rng: rng(), ...o }).state;
const out = (s, st, ch = {}, o = {}) => E.outputPhase(s, st, ch, {}, { rng: rng(), ...o });

// ── 1. 날을 건너뛴 응답이 새로 적은 기한 ── "보름이 지났다. 이레 안에 갚기로 했다"가 넣자마자 만료돼 말없이 사라졌다
{
  const S = (clock, extra = {}) => base({ vars: [{ id: 'quests', label: '약속', type: 'list', init: [] }, { id: 'day', label: '날', type: 'int', init: 0 }, { id: 'turns', label: '턴', type: 'int', init: 0 },
    { id: 'skip_day', label: '흐른 날', type: 'int', init: 0, min: 0, max: 3650 }, { id: 'skip_min', label: '흐른 분', type: 'int', init: 0, min: 0, max: 1440 }],
  time: { start: '2026-04-01 08:00', expose: ['date', 'clock', 'hour', 'minute', 'elapsed'] },
  rules: { onTurn: [{ set: 'turns', expr: 'turns + 1' }, { set: 'day', expr: 'elapsed' }, { list: 'quests', expire: clock }], events: [] },
  updater: { allow: [{ id: 'quests' }, { id: 'skip_day', maxGain: 3650 }, { id: 'skip_min', maxGain: 1440 }] }, promptState: { template: '{date}' }, ...extra });
  const run = (s, ch, o) => { const st = out(s, send(s, E.initState(s)), ch, o); return { list: st.state.vars.quests, left: st.state.vars.quests.map((x) => Number(/@(-?\d+)/.exec(x)?.[1]) - (st.state.vars.day)), log: st.changeLog.filter((c) => c.id === 'quests' && c.source === 'llm').map((c) => c.to) }; };
  for (const clock of ['elapsed', 'day']) {
    const s = clean(`기한(${clock})`, S(clock));
    const a = run(s, { quests: { add: ['빚 갚기 @+10'] } }), b = run(s, { skip_day: 2, quests: { add: ['빚 갚기 @+3'] } }), c = run(s, { skip_day: 30, quests: { add: ['빚 갚기 @+10'] } });
    ck(`★ 하루도 안 건너뛰면 그대로 열흘 (${clock})`, J(a.left) === '[10]', J(a)); ck(`★ 이틀 지나고 "3일 안에" → 사흘 (${clock})`, J(b.left) === '[3]', J(b));
    ck(`★ 한 달 지나고 "10일 안에" → 사라지지 않고 열흘 (${clock})`, J(c.left) === '[10]', J(c)); ck(`변화 기록에도 같은 날짜로 (${clock})`, J(c.log) === J([c.list]), J(c));
  }
  const t = run(clean('기한(턴)', S('turns')), { skip_day: 30, quests: { add: ['빚 갚기 @+10'] } });
  ck('턴으로 세는 기한은 날을 건너뛰어도 안 밀린다', /@10$/.test(t.list[0]), J(t));
  // 늦게 온 답(루아 브리지 · 지연 호출) — 건너뛴 날은 다음 전송이 굳힌다
  const s = S('elapsed'), late = E.applyChangesToState(s, out(s, send(s, E.initState(s))).state, { skip_day: 14, quests: { add: ['빚 갚기 @+7'] } }, {}), next = out(s, send(s, late.state)).state;
  ck('★ 늦게 온 답의 기한도 산다', next.vars.quests.length === 1 && /@21$/.test(next.vars.quests[0]) && next.vars.day === 14, J([next.vars.quests, next.vars.day]));
  // 글로 하루를 넘긴 턴 = 버튼으로 닫은 턴
  const D = clean('기한(하루 마감)', S('elapsed', { actions: [{ id: 'sleep', label: '하루 마감', dayClose: true, effects: [{ set: 'skip_min', expr: '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1' }] }] }));
  const w = out(D, send(D, E.initState(D)), { quests: { add: ['집세 @+1'] } }, { dayPassed: true }).state, p = out(D, send(D, E.toggleAction(D, E.initState(D), 'sleep').state), { quests: { add: ['집세 @+1'] } }).state;
  ck('★ 글로 잔 날과 단추로 잔 날의 기한이 같다', J(w.vars.quests) === J(p.vars.quests) && when(D, w) === when(D, p), J([w.vars.quests, p.vars.quests]));
}

// ── 2. 채팅 명령 ── 이름만 치면 0이 됐고, 붙여 쓴 -300은 300으로 지정됐고, off는 켜짐이었다
{
  const s = clean('명령', base({ vars: [{ id: 'gold', label: '금', type: 'int', init: 2400, min: 0, cmd: '금' }, { id: 'job', label: '클래스', type: 'text', init: '검사', cmd: '클래스' }, { id: 'adult', label: '수위', type: 'bool', init: true, cmd: '수위' },
    { id: 'mood', label: '기분', type: 'enum', enum: ['좋음', '나쁨'], init: '좋음', cmd: '기분' }, { id: 'bag', label: '가방', type: 'list', init: ['물약'], cmd: '가방' }], updater: { allow: [{ id: 'gold' }, { id: 'job' }, { id: 'adult' }, { id: 'mood' }, { id: 'bag' }] }, promptState: { template: '{gold}' } }));
  const run = (text, over = {}) => { const st = E.initState(s); Object.assign(st.vars, over); return E.applyChatCommands(s, st, text, rng()); };
  for (const [c, id, keep] of [['/금', 'gold', 2400], ['/클래스', 'job', '검사'], ['/수위', 'adult', true], ['/기분', 'mood', '좋음'], ['/가방', 'bag', ['물약']]]) {
    const r = run(c); ck(`★ 이름만 친 ${c}는 값을 안 건드리고 쓰는 법을 알려 준다`, J(r.vars[id]) === J(keep) && !r.applied.length && /^\(시스템: /.test(r.text) && r.text.includes(c), J([r.vars[id], r.text]));
  }
  const g = (t) => run(t).vars.gold;
  ck('★ /금-300은 빼기다', g('/금-300') === 2100, g('/금-300')); ck('띄어 쓴 것도 같다', g('/금 -300') === 2100 && g('/금 - 300') === 2100 && g('/금- 300') === 2100, J([g('/금 -300'), g('/금- 300')]));
  ck('더하기 · 지정은 그대로', g('/금 +5') === 2405 && g('/금 30') === 30, ''); ck('쉼표를 넣은 숫자도 읽는다', g('/금 3,000') === 3000 && g('/금 +1,000') === 3400, J([g('/금 3,000'), g('/금 +1,000')]));
  ck('못 읽는 말은 유저 글로 둔다', run('/금 많이').text === '/금 많이', run('/금 많이').text);
  for (const w of ['off', 'OFF', '끔', '꺼', '0', 'false', '아니오']) ck(`★ /수위 ${w} → 꺼짐`, run(`/수위 ${w}`).vars.adult === false, J(run(`/수위 ${w}`)));
  for (const w of ['on', '켬', '1', 'true', '예']) ck(`/수위 ${w} → 켜짐`, run(`/수위 ${w}`, { adult: false }).vars.adult === true, '');
  ck('모르는 말이면 쓰는 법', run('/수위 글쎄').vars.adult === true && /on/.test(run('/수위 글쎄').text), run('/수위 글쎄').text);
  ck('글을 비우려면 /클래스-', run('/클래스-').vars.job === '' && run('/클래스 마법사').vars.job === '마법사', J(run('/클래스-').vars.job));
}

// ── 명령이 남긴 확인 글은 유저 말이 아니다 ── 전투가 "짧게 말했으면 맡긴 것"을 글자 수로 보는데 "(시스템: …)"까지 셌다
{
  const s = base({ vars: [{ id: 'hp', label: '체력', type: 'int', init: 90, min: 0, max: 90 }], checks: [{ id: 'fight', label: '교전', roll: 'rand(1, 20)', vs: '10', grades: [{ id: '성공', when: 'total >= vs', label: '성공', effects: [], gain: 1 }, { id: '실패', label: '실패', effects: [], gain: 0 }], fight: { max: 100, foe: '늑대' } }],
    actions: [{ id: 'hit', label: '싸운다', check: 'fight', effects: [] }], promptState: { template: '{hp}' } });
  const round = (text) => { const r = E.sendPhase(s, E.toggleAction(s, E.initState(s), 'hit').state, { rng: seededRng('전투', 1, 's'), userText: text }); return r.promptBlock; };
  const quiet = round(''), echo = round('(시스템: 금 — 이렇게 씁니다: /금 +5 (지금 값에서 더하거나 뺀다 (-5도 같다)) · /금 30 (부호가 없으면 그 값으로 지정한다))');
  ck('★ 명령만 친 턴의 전투는 아무 말 안 한 턴과 같다', quiet === echo && quiet.length > 50, J([quiet.slice(0, 200), echo.slice(0, 200)]));
}

// ── 3. 보조가 보낸 이상한 값 ── 거부 기록도 없이 0 · 글자 null · 켜짐이 들어갔다
{
  const vars = [{ id: 'gold', label: '돈', type: 'int', init: 1000, min: 0 }, { id: 'loc', label: '위치', type: 'text', init: '광장' }, { id: 'night', label: '밤', type: 'bool', init: true }, { id: 'mood', label: '기분', type: 'enum', enum: ['좋음', '나쁨'], init: '좋음' }, { id: 'bag', label: '가방', type: 'list', init: ['물약'] }];
  const s = clean('이상한 값', base({ vars, setup: { ai: { enabled: true, vars: vars.map((v) => v.id) } }, updater: { allow: vars.map((v) => ({ id: v.id })) }, promptState: { template: '{gold} {loc}' } }));
  const st0 = E.initState(s); st0.meta.setupDone = true;
  const go = (ch) => { const r = out(s, send(s, st0), ch); return { v: r.state.vars, rej: (r.rejected || []).map((x) => x.id) }; }, set = (v) => { const r = E.setupPhase(s, E.initState(s), v, {}); return { v: r.state.vars, rej: (r.rejected || []).map((x) => x.id) }; };
  for (const [who, f] of [['평소', go], ['최초설정', set]]) {
    const z = f({ gold: null, loc: null, night: null, mood: null, bag: null });
    ck(`★ ${who} — null은 "안 바뀜"이다`, J([z.v.gold, z.v.loc, z.v.night, z.v.mood, z.v.bag]) === J([1000, '광장', true, '좋음', ['물약']]), J([z.v, z.rej]));
    const bad = f({ gold: '많이', loc: { name: '숲' }, night: '글쎄' });
    ck(`★ ${who} — 못 읽는 값은 그대로 두고 거부로 남긴다`, bad.v.gold === 1000 && bad.v.loc === '광장' && bad.v.night === true && ['gold', 'loc', 'night'].every((k) => bad.rej.includes(k)), J([bad.v, bad.rej]));
    for (const w of ['거짓', '아니오', 'False', 'off']) ck(`★ ${who} — 참거짓에 적은 "${w}"는 꺼짐`, f({ night: w }).v.night === false, J(f({ night: w }).v.night));
    ck(`${who} — "참" · "예"는 켜짐`, f({ night: '참' }).v.night === true && f({ night: '예' }).v.night === true, '');
  }
  ck('★ 최초설정 — "3,000"은 3000', set({ gold: '3,000' }).v.gold === 3000, set({ gold: '3,000' }).v.gold); ck('★ 평소 — "+3,000"은 3000을 더한다', go({ gold: '+3,000' }).v.gold === 4000, go({ gold: '+3,000' }).v.gold);
  const li = go({ bag: { add: [{ name: '검' }, '방패'] } });
  ck('★ 목록에 [object Object]가 안 들어간다', J(li.v.bag) === J(['물약', '검', '방패']), J(li)); ck('이름 없는 덩어리는 거부로 남긴다', J(go({ bag: { add: [{ x: 1 }] } })) === J({ v: { ...go({}).v }, rej: ['bag'] }), J(go({ bag: { add: [{ x: 1 }] } })));
}

// ── 5. 글로 넘긴 하루 + 낱말 시간 고정 ── 정산만 돌고 날짜가 안 가서 그날 밤에 또 정산됐다
{
  const mk = (pin) => clean(`낱말 고정 ${pin?.mode || '없음'}`, base({ vars: [{ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }, { id: 'gold', label: '돈', type: 'int', init: 1000, min: 0 }],
    time: { start: '2026-04-06 20:00', expose: ['date', 'clock', 'weekday', 'hour', 'minute', 'elapsed'], ...(pin ? { pins: [pin] } : {}) },
    actions: [{ id: 'sleep', label: '하루 마감', dayClose: true, effects: [{ set: 'gold', expr: 'gold - 100' }, { set: 'skip_min', expr: '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1' }] }], updater: { allow: [{ id: 'skip_min', maxGain: 720 }] } }));
  const text = '저녁 수업을 마치고 돌아와 잠들었다. 이튿날 아침, 눈을 떴다.', go = (s) => { const o = out(s, send(s, E.initState(s)), {}, { seenText: text, pinText: text, dayPassed: true }).state; return `${when(s, o)} ${o.vars.gold}`; };
  ck('고정이 없으면 이튿날 아침 (전과 같다)', go(mk(null)) === '2026-04-07 07:00 900', go(mk(null)));
  const set = go(mk({ label: '수업', mentions: ['수업을'], min: 50, mode: 'set' })); ck('★ 낱말 고정(set)이 걸려도 이튿날 아침', set === '2026-04-07 07:00 900', set);
  const add = go(mk({ label: '수업', mentions: ['수업을'], min: 30, mode: 'add' })); ck('더하기 고정은 전과 같이 얹는다', add === '2026-04-07 07:30 900', add);
}

// ── 7. 보조 갈림길 여러 벌 ── 닫힌 벌의 깃발이 남으면 다른 벌까지 영영 안 떴다
{
  const s = clean('갈림길 두 벌', base({ vars: [{ id: 'interview', label: '면접 중', type: 'bool', init: false }, { id: 'go', label: '시작', type: 'int', init: 0 }],
    rules: { onTurn: [{ set: 'go', expr: 'go + 1' }], events: [{ id: 'iv_start', when: 'go == 1', effects: [{ set: 'interview', expr: 'true' }], once: true, liveChoices: 'iv' }, { id: 'iv_end', when: 'go == 2', effects: [{ set: 'interview', expr: 'false' }], once: true }, { id: 'iv_again', when: 'go == 9', effects: [{ set: 'interview', expr: 'true' }], once: true }] },
    liveChoices: [{ id: 'iv', label: '면접', when: 'interview', chance: 0, count: [2, 2], timeout: 1, tags: [{ id: '정답' }, { id: '실언' }] }, { id: 'daily', label: '평소', when: 'not interview', chance: 1, count: [2, 2], timeout: 1, tags: [{ id: '좋은' }, { id: '나쁜' }] }], promptState: { template: '{go}' } }));
  let st = E.initState(s); const asked = [];
  for (let t = 1; t <= 14; t++) {
    const a = send(s, st), q = (/\[(.*?) — 선택지 쓰기\]/.exec(E.buildAuxPrompt(s, a, '장면', '유저')) || [])[1] || '-'; asked.push(q);
    const items = q === '평소' ? ['좋은', '나쁜'] : ['정답', '실언'];
    st = out(s, a, {}, { choices: q === '-' || (q === '면접' && t < 8) ? null : { desc: '무엇을', items: items.map((tag, i) => ({ label: `가${i}`, tag })) } }).state;   // 면접은 첫 물음에 보조가 답을 빠뜨린다
  }
  ck('★ 면접이 닫힌 뒤에도 평소 갈림길이 계속 뜬다', asked.slice(2, 9).filter((x) => x === '평소').length >= 3, asked.join(' ')); ck('★ 접어 둔 면접은 다시 열리면 그때 묻는다', asked.slice(9).includes('면접'), asked.join(' '));
}

// ── 11. 목록 20칸 ── maxItems를 안 적은 목록이 20개를 넘으면 손대는 순간 뒤쪽이 말없이 잘렸다
{
  const people = Array.from({ length: 25 }, (_, i) => `사람${i + 1}`), s = base({ vars: [{ id: 'ppl', label: '사람들', type: 'list', init: people }], updater: { allow: [{ id: 'ppl' }] }, promptState: { template: '{ppl}' } });
  const del = out(s, send(s, E.initState(s)), { ppl: { remove: ['사람3'] } }).state.vars.ppl; ck('★ 25명에서 한 명을 빼면 24명', del.length === 24 && del.includes('사람25'), del.length);
  const add = out(s, send(s, E.initState(s)), { ppl: { add: ['새 사람'] } }); ck('★ 가득 찬 목록에 더하면 새 것만 거부하고 있던 사람은 남는다', add.state.vars.ppl.length === 25 && add.rejected.some((x) => /가득 참/.test(x.why)), J([add.state.vars.ppl.length, add.rejected]));
  ck('시작값이 칸보다 많으면 검증이 알려 준다', V(s).warn.some((w) => /25/.test(w) && /20/.test(w)), J(V(s).warn));
}

console.log(`test-review12-engine: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
