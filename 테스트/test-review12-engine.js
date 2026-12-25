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

// ── 4. 사건이 굳혀 둔 시간 ── 🌙로 아침이 된 뒤 [시간을 보낸다]를 누르면 아침까지의 560분을 120이 덮어 한밤에 남았다
{
  const T = require(R('core/templates.js')).TEMPLATES, daily = JSON.parse(J((T.daily || Object.values(T).find((x) => x.id === 'daily')).schema));
  const night = () => { const st = E.initState(daily); st.meta.setupDone = true; st.vars.time_epoch = Math.floor(st.vars.time_epoch / 1440) * 1440 + 22 * 60 + 40; return st; };
  const slept = () => out(daily, send(daily, E.toggleAction(daily, night(), daily.actions.find((a) => a.dayClose).id).state), { wake_at: '아침' }, { seenText: '잠들었다. 이튿날 아침 눈을 떴다.' }).state;
  const plain = when(daily, send(daily, slept())), after = when(daily, send(daily, E.toggleAction(daily, slept(), 'pass_time').state));
  ck('아무것도 안 누르면 이튿날 아침 8시 (전과 같다)', / 08:00$/.test(plain), plain); ck('★ [시간을 보낸다]를 누르면 아침 8시에서 두 시간 뒤', / 10:00$/.test(after) && after.slice(0, 10) === plain.slice(0, 10), after);
  const s = clean('액션 둘', base({ vars: [{ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }], time: { start: '2026-04-01 21:00', expose: ['date', 'clock', 'hour', 'minute', 'elapsed'] },
    actions: [{ id: 'sleep', label: '잔다', effects: [{ set: 'skip_min', expr: '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1' }] }, { id: 'signal', label: '신호', effects: [{ set: 'skip_min', expr: '30' }] }, { id: 'more', label: '덤', effects: [{ set: 'skip_min', expr: 'skip_min + 15' }] }], updater: { allow: [{ id: 'skip_min', maxGain: 720 }] }, promptState: { template: '{clock}' } }));
  const go = (ids, owed = 0) => { const st = E.initState(s); st.vars.skip_min = owed; return when(s, send(s, ids.reduce((x, id) => E.toggleAction(s, x, id).state, st))); };
  ck('하나씩은 그대로', go(['sleep']) === '2026-04-02 07:00' && go(['signal']) === '2026-04-01 21:30', J([go(['sleep']), go(['signal'])])); ck('★ 시간 액션 둘을 같이 누르면 시간도 둘 다 간다', go(['sleep', 'signal']) === '2026-04-02 07:30', go(['sleep', 'signal']));
  // 밤에 쓰러져 아침 8시까지(660분)가 이미 굳어 있을 때 — 시각을 향해 가는 단추는 늦은 쪽에, 길이로 적은 단추는 그 위에
  ck('★ 쓰러져 아침 8시가 된 뒤 [잔다]는 하루를 더 건너뛰지 않는다', go(['sleep'], 660) === '2026-04-02 08:00', go(['sleep'], 660)); ck('  짧게 졸았으면(60분) 그대로 아침 7시', go(['sleep'], 60) === '2026-04-02 07:00', go(['sleep'], 60)); ck('  30분짜리는 그 위에 얹힌다', go(['signal'], 660) === '2026-04-02 08:30', go(['signal'], 660));
  ck('더하기 꼴도 두 번 세지 않는다', go(['signal', 'more']) === '2026-04-01 21:45', go(['signal', 'more']));
}

// ── 6. 시작한 날이 다른 판의 경과일 ── 시작 달을 무작위로 뽑으면 elapsed가 91 · -59에서 시작해 시작 화면의 단추가 전부 잠겼다
{
  const s = clean('시작 무작위', base({ vars: [{ id: 'plans', label: '약속', type: 'list', init: ['첫 월세 @30'] }, { id: 'skip_day', label: '날', type: 'int', init: 0, min: 0, max: 3650 }], updater: { allow: [{ id: 'skip_day', maxGain: 3650 }] }, time: { start: '2026-04-01 07:30', startRandom: { month: [1, 12] }, expose: ['date', 'elapsed'] }, rules: { onTurn: [{ list: 'plans', expire: 'elapsed' }], events: [] },
    actions: [{ id: 'pick', label: '쉬움', when: 'elapsed == 0', effects: [] }], setup: { presets: [{ id: 'winter', label: '겨울에 시작', set: {}, startAt: '2026-12-01 07:30' }] }, promptState: { template: '{date} {elapsed}일째' }, statusUI: { mode: 'auto', groups: [{ label: '지금', items: [{ var: 'plans' }] }] } }));
  const at = (st) => E.makeLookup(s, st.vars)('elapsed'), begins = [1, 2, 3, 4, 5, 6].map((k) => E.initState(s, { rng: seededRng('새 채팅', k, 'start') }));
  ck('시작 달이 정말 갈린다', new Set(begins.map((b) => when(s, b).slice(0, 7))).size > 2, ''); ck('★ 어느 달에서 시작해도 경과일은 0', begins.every((b) => at(b) === 0), begins.map(at).join());
  ck('★ 시작 단추가 눌린다', begins.every((b) => E.toggleAction(s, b, 'pick').armed), ''); const w = E.applyPreset(s, E.initState(s), 'winter').state;
  ck('★ 프리셋이 다른 날에서 시작해도 0', at(w) === 0 && when(s, w) === '2026-12-01 07:30', J([at(w), when(s, w)])); ck('★ 시작 때 적어 둔 기한도 그날부터 센다', out(s, send(s, w)).state.vars.plans.length === 1, '');
  const old = E.initState(s); old.vars.time_epoch += 5 * 1440; ck('옛 세이브(표식 없음)는 지금까지처럼 time.start부터', at(old) === 5, at(old));
  const C = require(R('core/calendar.js')), cal = { ...s, calendar: { list: 'plans' } }, view = C.monthView(cal, w, { year: 2026, month: 12 }); ck('달력의 기한 점도 같은 날에', view.cells.filter((c) => c.marks.length).map((c) => c.dom).join() === '31', view.cells.filter((c) => c.marks.length).map((c) => c.dom).join());
  {   // 미러에서 복원 — 시작한 날도 같이 와야 경과일이 이어진다
    const { SimSession } = require(R('core/session.js')), mirror = (vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => ['$' + k, String(v)])), back = (from, now) => { const x = new SimSession(s, {}, { chatId: 'm' }); x.current = now; x.restoreFromMirror(mirror(from)); return at(x.current); };
    const later = { ...w.vars, time_epoch: w.vars.time_epoch + 3 * 1440 }, plainLater = { ...E.initState({ ...s, time: { ...s.time, startRandom: undefined } }).vars }; plainLater.time_epoch += 3 * 1440; delete plainLater.time_day0;
    ck('★ 다른 날에서 시작한 채팅을 복원해도 사흘째는 사흘째다', back(later, E.initState({ ...s, time: { ...s.time, startRandom: undefined } })) === 3, back(later, E.initState(s)));
    ck('  보통 날에서 시작한 채팅을, 다른 날로 뽑힌 새 채팅에 복원해도', back(plainLater, w) === 3, back(plainLater, w));
  }
  ck('예약 이름이라 변수로는 못 쓴다', V(base({ ...s, vars: [...s.vars, { id: 'time_day0', label: 'x', type: 'int', init: 0 }] })).err.some((e) => /time_day0/.test(e)), '');
}

// ── 8. 검증이 통과시키고 턴이 멈추던 것 ──
{
  const B = (o) => base({ vars: [{ id: 'gold', label: '돈', type: 'int', init: 100, min: 0 }, { id: 'rank', label: '등급', type: 'enum', enum: ['F', 'E', 'D'], init: 'F' }, { id: 'loc', label: '위치', type: 'text', init: '광장' }, { id: 'bag', label: '가방', type: 'list', init: [] }, { id: 'on', label: '켜짐', type: 'bool', init: false }], updater: { allow: [{ id: 'gold' }] }, promptState: { template: '{gold}' }, ...o });
  const ev = (w) => V(B({ rules: { onTurn: [], events: [{ id: 'e', when: w, effects: [], notify: 'x' }] } })), eff = (x) => V(B({ rules: { onTurn: [x], events: [] } }));
  for (const w of ['rank >= 2', "rank > 'E'", 'loc < 3', 'bag > 2', 'gold + loc > 3', 'rank * 2 == 4']) ck(`★ 돌 때마다 건너뛸 조건을 알려 준다: ${w}`, ev(w).ok && ev(w).warn.some((x) => /글자|글 변수|목록이라/.test(x)), J(ev(w)));
  for (const w of ["rank == 'E'", 'gold >= 2', 'count(bag) > 2', 'on', 'not on and gold > 0', "has(bag, '검')", '(on ? 1 : 0) + gold > 3', "(rank == 'F' ? 1 : 2) > 1", 'on + 1 > 1', "loc != ''"]) ck(`멀쩡한 조건은 그대로 통과: ${w}`, ev(w).ok && !ev(w).warn.length, J(ev(w)));
  ck('★ 숫자 변수에 글이 들어가는 정산도', eff({ set: 'gold', expr: 'gold + rank' }).warn.some((x) => /gold/.test(x) && /글/.test(x)), J(eff({ set: 'gold', expr: 'gold + rank' })));
  ck('★ 효과 줄의 모르는 칸(when)을 알려 준다', eff({ set: 'gold', expr: 'gold - 10', when: 'on' }).warn.some((w) => /when/.test(w)), J(eff({ set: 'gold', expr: 'gold - 10', when: 'on' })));
  ck('★ 선택지에 없는 글을 넣는 효과를 알려 준다', eff({ set: 'rank', expr: '"S"' }).warn.some((w) => /S/.test(w)) && !eff({ set: 'rank', expr: '"E"' }).warn.length, J(eff({ set: 'rank', expr: '"S"' })));
  // 던지는 식 하나가 그 턴의 시간 · 정산 · 사건을 다 멈췄다 — 이제 그 줄만 쉰다
  const broken = B({ rules: { onTurn: [{ set: 'gold', expr: 'gold - loc' }, { set: 'gold', expr: 'gold + 7' }], events: [{ id: 'bad', when: 'rank >= 2', effects: [], notify: 'x' }, { id: 'good', when: 'gold > 100', effects: [], notify: '좋은 소식' }] }, actions: [{ id: 'a', label: '가', when: 'rank >= 2', effects: [] }] });
  const o8 = out(broken, send(broken, E.initState(broken)), { gold: 5 });
  ck('★ 식 하나가 던져도 나머지는 돈다', o8.state.vars.gold === 112 && o8.firedEvents.includes('good') && !o8.firedEvents.includes('bad') && o8.state.meta.turn === 1, J([o8.state.vars.gold, o8.firedEvents])); ck('  까닭은 거부 원장에 남는다', o8.rejected.filter((x) => x.id === '식 오류').length === 2 && !o8.state.meta.exprFails, J(o8.rejected));
  ck('  조건이 던지는 액션은 못 거는 까닭을 말한다', /조건식 오류/.test(E.toggleAction(broken, E.initState(broken), 'a').blocked), E.toggleAction(broken, E.initState(broken), 'a').blocked);
  const noAct = B({ vars: [{ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }], time: { start: '2026-04-01 08:00', byAction: true, expose: ['date'] }, updater: { allow: [] }, promptState: { template: '{date}' } }); delete noAct.actions;
  let ok = true; try { send(noAct, E.initState(noAct)); } catch (e) { ok = e.message; } ck('★ byAction을 켜고 actions가 없어도 전송이 돈다', ok === true, ok);
}

// ── 9. 즉시 액션 ── 바꾼 값이 보조의 "이미 반영된 변화"에 안 실렸고, /액션은 안 됐다
{
  const s = clean('즉시 액션', base({ vars: [{ id: 'gold', label: '돈', type: 'int', init: 100, min: 0 }, { id: 'milk', label: '우유', type: 'int', init: 9, min: 0 }, { id: 'bag', label: '가방', type: 'list', init: [] }, { id: 'memo', label: '장부', type: 'int', init: 0, quiet: true }],
    actions: [{ id: 'sell', label: '우유 팔기', instant: true, effects: [{ set: 'gold', expr: 'gold + 50' }, { set: 'milk', expr: 'milk - 1' }, { list: 'bag', add: ['영수증'] }, { set: 'memo', expr: 'memo + 1' }], inject: '우유를 팔았다' }, { id: 'walk', label: '산책', effects: [] }], updater: { allow: [{ id: 'gold' }, { id: 'milk' }] }, promptState: { template: '{gold} {milk} {bag}' } }));
  const press = (st, n) => { for (let i = 0; i < n; i++) st = E.runInstant(s, st, 'sell').state; return st; }, aux = (st) => E.buildAuxPrompt(s, send(s, st), '우유를 팔았다.', '판다'), memo = (p) => (/이미 반영된 변화[^\n]*\n([\s\S]*?)\n\n/.exec(p) || ['', ''])[1];
  const m = memo(aux(press(E.initState(s), 3)));
  ck('★ 세 번 판 것이 한 줄로 실린다', /돈 100 → 250 \(\+150\)/.test(m) && /우유 9 → 6 \(-3\)/.test(m) && /가방 \+영수증/.test(m) && !/장부/.test(m), m); ck('안 눌렀으면 그 칸은 없다', !/이미 반영된/.test(aux(E.initState(s))), '');
  const twice = out(s, send(s, press(E.initState(s), 1))).state; ck('다음 턴에는 되풀이하지 않는다', !/100 → 150/.test(memo(aux(twice))), memo(aux(twice)));
  const c = E.applyChatCommands(s, E.initState(s), '/액션 우유 팔기', rng()); ck('★ /액션으로도 바로 처리된다', c.vars.gold === 150 && c.applied.length === 1 && /우유 팔기/.test(c.text) && !/runInstant/.test(c.text), J([c.text, c.vars]));
  ck('  한 일은 본문 AI에게도 간다', /우유를 팔았다/.test(J(c.meta?.pendingNotifies)), J(c.meta)); const poor = E.applyChatCommands(s, press(E.initState(s), 9), '/액션 우유 팔기', rng()); ck('  못 하는 때면 까닭을 말한다', !/runInstant/.test(poor.text), poor.text);
  const bad = V(base({ ...s, updater: { allow: [{ id: 'gold', whenArmed: 'sell' }, { id: 'milk' }] } })); ck('★ 즉시 액션을 기다리는 잠금은 영영 안 열린다고 알려 준다', bad.warn.some((w) => /즉시|바로/.test(w) && /sell|우유 팔기/.test(w)), J(bad));
}

// ── 10. 늦게 온 보조 답 ── 그 턴의 시간 규칙을 몰라 두 번 세거나 덮었다
{
  const mk = (expose, ev = []) => clean(`늦은 답(${expose.length})`, base({ vars: [{ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 1440 }, { id: 'hp', label: '기력', type: 'int', init: 50, min: 0, max: 100 }], time: { start: '2026-04-01 10:00', expose, pins: [{ label: '수업', mentions: ['수업을'], min: 50, mode: 'set' }] }, rules: { onTurn: [], events: ev }, updater: { allow: [{ id: 'skip_min', maxGain: 600 }] }, promptState: { template: '{date} {hp}' } }));
  const go = (s, text, aux, clock, hp = 50) => { const st = E.initState(s); st.vars.hp = hp; const S = send(s, st), now = when(s, send(s, out(s, S, aux, { seenText: text, pinText: text, clock }).state)), b0 = out(s, S, {}, { pinText: text }).state, late = when(s, send(s, E.applyChangesToState(s, b0, aux, {}, null, null, null, null, { clock }).state)); return [now, late]; };
  for (const [ex, clock] of [[['date', 'weekday', 'elapsed'], null], [['date', 'clock', 'hour', 'minute'], '11:00']]) { const [a, b] = go(mk(ex), '수업을 들었다. 끝나고 나왔다.', { skip_min: 60 }, clock); ck(`★ 낱말 고정 50분 — 바로 온 답도 늦게 온 답도 10:50 (${ex.length})`, a === '2026-04-01 10:50' && b === a, J([a, b])); }
  const faint = mk(['date', 'clock', 'hour', 'minute'], [{ id: 'faint', when: 'hp <= 0', effects: [{ set: 'skip_min', expr: '480' }, { set: 'hp', expr: '30' }], notify: '쓰러졌다' }]), [x, y] = go(faint, '걷다가 쓰러졌다.', {}, '11:00', 0); ck('★ 쓰러져 여덟 시간이 간 턴의 늦은 시각 보고도 그 시간을 안 덮는다', x === '2026-04-01 18:00' && y === x, J([x, y]));
}

// ── 12. 거짓 경보 ──
{
  ck('★ 행동 제안만 켠 봇에 "제안도 뜨지 않는다"고 하지 않는다', !V(base({ suggest: { count: 3 } })).warn.some((w) => /제안도 뜨지/.test(w)), J(V(base({ suggest: { count: 3 } })).warn));
  const { diagnose } = require(R('core/diagnose.js')), ui = (ids) => ({ promptState: { template: ids.map((i) => `{${i}}`).join(' ') }, statusUI: { mode: 'auto', groups: [{ label: 'a', items: ids.map((x) => ({ var: x })) }] } });
  const loud = (s) => diagnose(s, { turns: 40, runs: 4 }).findings.filter((f) => f.sev !== 'low').map((f) => `${f.sev} ${f.text}`);
  const mapBot = base({ vars: [{ id: 'loc', label: '위치', type: 'text', init: '광장' }, { id: 'finds', label: '찾아낸 곳', type: 'list', init: [] }], map: { locVar: 'loc', listVar: 'finds', addPlace: true, zones: [{ id: 'z', label: '숲', x: 10, y: 10, w: 30, h: 30 }], places: [{ name: '광장', x: 50, y: 50 }] }, updater: { allow: [{ id: 'loc' }] }, ...ui(['loc', 'finds']) });
  ck('★ 플레이어가 적는 장소 목록을 "영원히 고정"이라 하지 않는다', !loud(mapBot).some((x) => /finds|찾아낸 곳/.test(x)), loud(mapBot).join(' | '));
  const spy = base({ vars: [{ id: 'sus', label: '의심', type: 'int', init: 0, min: 0, max: 100 }, { id: 'discovered', label: '비밀을 알아냈다', type: 'bool', init: false }], rules: { onTurn: [{ set: 'sus', expr: 'min(100, sus + 5)' }], events: [{ id: 'find', when: 'sus >= 30 and not discovered', once: true, effects: [{ set: 'discovered', expr: 'true' }], notify: '비밀을 알아냈다' }] }, actions: [{ id: 'rest', label: '쉰다', effects: [{ set: 'sus', expr: 'max(0, sus - 1)' }] }], ...ui(['sus', 'discovered']) });
  ck('★ discovered를 패배로 읽지 않는다', !loud(spy).some((x) => /이길|패배|discovered|알아냈다/.test(x)), loud(spy).join(' | '));
  const T = require(R('core/templates.js')).TEMPLATES, rpg = JSON.parse(J((T.rpg || Object.values(T).find((x) => x.id === 'rpg')).schema)); ck('★ 내장 rpg의 [회복약 사용]을 "못 쓰는 액션"이라 하지 않는다', !diagnose(rpg, { turns: 60, runs: 6, actionImpact: false }).findings.some((f) => f.sev === 'high' && /회복약/.test(f.text)), '');
  const farm = base({ vars: [{ id: 'gold', label: '돈', type: 'int', init: 100, min: 0, max: 99999 }, { id: 'milk', label: '우유', type: 'int', init: 5, min: 0, max: 99 }, { id: 'sold', label: '판 횟수', type: 'int', init: 0, min: 0, max: 999 }], rules: { onTurn: [{ set: 'milk', expr: 'min(99, milk + 3)' }], events: [{ id: 'first_sale', when: 'sold >= 3', once: true, notify: '단골이 생겼다', effects: [{ set: 'gold', expr: 'gold + 50' }] }] }, actions: [{ id: 'sell', label: '우유 팔기', instant: true, when: 'milk >= 1', effects: [{ set: 'milk', expr: 'milk - 1' }, { set: 'gold', expr: 'gold + 10' }, { set: 'sold', expr: 'sold + 1' }] }], ...ui(['gold', 'milk', 'sold']) });
  ck('★ 진단이 즉시 액션을 눌러 본다 — 그 값에 걸린 사건을 "죽은 이벤트"라 하지 않는다', !loud(farm).some((x) => /first_sale|sold|판 횟수|안 움직/.test(x)), loud(farm).join(' | '));
}

console.log(`test-review12-engine: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
