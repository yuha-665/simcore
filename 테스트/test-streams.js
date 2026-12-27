const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.70.0 사건 줄기 (core/gauge.js streams) · 사건 글의 {변수} (engine fillEvent · josa)
//
// 약속:
//  ① 안 쓰는 봇은 전과 같다 — 예약 키도 순서도. 옛 게이지만 쓰는 봇은 굴림까지 같다.
//  ② 줄기마다 제 속도로 차고, 제 사건에서만 뽑는다. 한 줄기의 사건을 늘려도 다른 줄기의 횟수가 안 준다.
//  ③ 한 턴에 하나만 · gap만큼 띄운다. 밀린 줄기는 찬 채 기다렸다가 온다.
//  ④ ff: false — ⏩로 건너뛴 날은 안 세고, 그 줄기 때문에 멈추지도 않는다. 나머지 줄기는 전처럼 멈춘다.
//  ⑤ 효과 { gauge, stream } · 징조는 줄기마다.
//  ⑥ 사건 글 — 통지 · 선택지 이름 · 고른 뒤의 글에 {변수}와 조사. 못 채우는 것은 그대로 두고 경고만.
//  ⑦ 검증 · 편집기(더하기 · 이름 바꾸기 · 지우기) · 변수 지우기 · 조각.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
const cp = (o) => JSON.parse(JSON.stringify(o)), J = JSON.stringify;
const tabsSrc = fs.readFileSync(__P('test-editortabs.js'), 'utf8');
const makeDom = (0, eval)('(' + tabsSrc.slice(tabsSrc.indexOf('function makeDom()'), tabsSrc.indexOf('// 트리 안에서')) + ')');
global.document = makeDom();
global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
global.navigator = { clipboard: { writeText: async () => {} } };
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), G = SC.require('gauge'), { validateSchema } = SC.require('validate'), { seededRng } = SC.require('rng');

const NAMES = ['아린', '벨', '카를'];
const BASE = {
  simcore: '0.1', meta: { name: '줄기 실험대' },
  time: { start: '2026-05-20 15:00', advance: 'explicit', expose: ['date', 'elapsed', 'weekday', 'hour', 'minute'] },
  vars: [
    { id: 'gold', label: '금', type: 'int', init: 0, min: 0 }, { id: 'who', label: '누구', type: 'text', init: '' }, { id: 'other', label: '상대', type: 'text', init: '' }, { id: 'no', label: '굴림', type: 'int', init: 1, min: 0, max: 99 },
    { id: 'skip_day', label: '일 진행', type: 'int', init: 0, min: 0 }, { id: 'skip_min', label: '흐른 분', type: 'int', init: 0, min: 0, max: 1440 },
    ...['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => ({ id: `job_${d}`, label: d, type: 'enum', init: '일', enum: ['일', '휴식'] })),
  ],
  updater: { allow: [{ id: 'skip_day', maxDelta: 3650 }] },
  rules: { randomEvents: {
    gauge: { perDay: 10, jitter: 0, cooldown: 0 },
    streams: [{ id: 'people', label: '사람', perDay: 20, jitter: 0, cooldown: 0 }],
    table: [{ id: 'rain', weight: 1, notify: '비가 왔다.' }, { id: 'wind', weight: 1, notify: '바람이 불었다.' }, { id: 'quarrel', stream: 'people', weight: 1, notify: '둘이 다퉜다.' }],
  } },
  schedule: { days: { 월: 'job_mon', 화: 'job_tue', 수: 'job_wed', 목: 'job_thu', 금: 'job_fri', 토: 'job_sat' }, settleDay: '일', fastForward: { days: ['월', '화', '수', '목', '금'] } },
  actions: [
    { id: 'sleep', label: '🌙 잔다', mode: 'oneshot', dayClose: true, effects: [{ set: 'skip_min', expr: 'skip_min + ((1859 - hour * 60 - minute) % 1440) + 1' }] },
    { id: 'poke', label: '👉 부추기기', mode: 'oneshot', effects: [{ gauge: '50', stream: 'people' }] },
  ],
  promptState: { template: '지금: {date} · 금 {gold}' },
};
const fresh = (S, more = {}) => { const st = engine.initState(S); st.meta.setupDone = true; Object.assign(st.vars, more); return st; };
const turn = (S, st, skip, k, tag = 't') => { const s = engine.sendPhase(S, st, { rng: seededRng(tag, k, 's') }), o = engine.outputPhase(S, s.state, { skip_day: skip }, {}, { rng: seededRng(tag, k, 'o') }); return { s, o, st: o.state }; };
/** 하루 한 턴씩 — [날, 사건] */
const run = (S, turns, tag = 'r', st = fresh(S)) => { const out = []; for (let i = 0; i < turns; i++) { const t = turn(S, st, 1, i, tag); st = t.st; for (const id of t.o.firedEvents) out.push([i + 1, id]); } return { st, out, n: (id) => out.filter((x) => x[1] === id).length }; };

{ // ① 옵트인
  ck('① 실험대가 검증을 지난다', validateSchema(BASE).ok, J(validateSchema(BASE).errors));
  const S = cp(BASE); delete S.rules.randomEvents.streams; S.rules.randomEvents.table.pop(); S.actions.pop();
  ck('① 줄기가 없으면 옛 예약 키 셋뿐', J(Object.keys(fresh(S).vars).filter((k) => k.startsWith('re_'))) === J(['re_gauge', 're_cool', 're_next']) && J(G.reservedOf(S)) === J(G.RESERVED));
  const a = run(S, 60), T = cp(S); T.rules.randomEvents.streams = [{ id: 'none', perDay: 5 }];   // 빈 줄기를 켜도 본 줄기의 굴림이 안 바뀐다
  ck('① 본 줄기의 굴림은 줄기를 더해도 그대로', a.out.length === 6 && J(a.out) === J(run(T, 60).out), J(a.out));
  ck('① 줄기가 없으면 띄우기 기록도 안 남긴다', a.st.meta.reLast === undefined);
  const K = fresh(BASE); ck('① 줄기의 키는 id를 붙여', 're_gauge_people' in K.vars && 're_cool_people' in K.vars && K.vars.re_next_people === '');
  const old = fresh(BASE); delete old.vars.re_gauge_people; delete old.vars.re_cool_people; ck('① 하던 세이브에 나중에 켜면 빈 게이지에서', engine.reconcileState(BASE, old).vars.re_gauge_people === 0);
}
{ // ② 따로 찬다
  const r = run(BASE, 100);
  ck('② 줄기마다 제 속도 — 본 줄기 열흘, 사람 닷새에 한 번', r.n('rain') + r.n('wind') >= 9 && r.n('quarrel') >= 18, J([r.n('rain') + r.n('wind'), r.n('quarrel')]));
  const many = cp(BASE); for (let i = 0; i < 20; i++) many.rules.randomEvents.table.push({ id: `p${i}`, stream: 'people', weight: 5, notify: '사람 일' });
  const m = run(many, 100);
  ck('② 사람 사건을 스물 더해도 본 줄기는 그대로', m.n('rain') + m.n('wind') === r.n('rain') + r.n('wind'), J([m.n('rain') + m.n('wind'), r.n('rain') + r.n('wind')]));
  const none = cp(BASE); none.rules.randomEvents.table[2].when = 'gold > 5'; const q = run(none, 30);
  ck('② 후보가 없는 줄기만 멈춘다', q.st.vars.re_gauge_people === 0 && q.n('rain') + q.n('wind') === 3, J([q.st.vars.re_gauge_people, q.out]));
}
{ // ③ 겹치지 않는다
  const S = cp(BASE); S.rules.randomEvents.gauge.perDay = 50; S.rules.randomEvents.streams[0].perDay = 50;
  const st = fresh(S, { re_gauge: 60, re_gauge_people: 60 }), a = turn(S, st, 1, 1), b = turn(S, a.st, 0, 2);
  ck('③ 둘이 같은 날 차면 하나만', a.o.firedEvents.length === 1 && a.o.firedEvents[0] !== 'quarrel' && a.st.vars.re_gauge_people === 100, J([a.o.firedEvents, a.st.vars.re_gauge_people]));
  ck('③ 밀린 줄기는 찬 채 기다렸다가 다음 턴에', J(b.o.firedEvents) === J(['quarrel']) && b.st.vars.re_gauge_people === 0, J(b.o.firedEvents));
  S.rules.randomEvents.gap = 3; const g = run(S, 40), days = g.out.map((x) => x[0]);
  ck('③ gap 3 — 줄기가 달라도 사흘은 띄운다', days.length > 8 && days.slice(1).every((d, i) => d - days[i] >= 3), J(g.out));
  ck('③ 띄우는 동안에도 두 줄기가 다 온다', g.n('quarrel') > 2 && g.out.length - g.n('quarrel') > 2, J(g.out.map((x) => x[1])));
}
{ // ④ 빨리 가기
  const go = (S, more) => { const st = engine.armFastForward(S, fresh(S, more), true).state, s = engine.sendPhase(S, st, { rng: seededRng('ff', 1, 's') }), o = engine.outputPhase(S, s.state, {}, {}, { rng: seededRng('ff', 1, 'o') }); return { ran: s.state.meta.ffRan, o, v: o.state.vars }; };
  const S = cp(BASE); S.rules.randomEvents.streams[0].ff = false;
  const a = go(S, { re_gauge_people: 90 });
  ck('④ ff: false — 안 멈추고 안 차고 안 터진다', a.ran.stop === 'settle' && a.v.re_gauge_people === 90 && !a.o.firedEvents.includes('quarrel'), J([a.ran, a.v.re_gauge_people, a.o.firedEvents]));
  ck('④ 기본은 센다 — 그 줄기의 사건 날에 멈춘다', go(BASE, { re_gauge_people: 90 }).ran.stop === 'event', J(go(BASE, { re_gauge_people: 90 }).ran));
  const c = go(S, { re_gauge: 95 }); ck('④ 본 줄기는 전처럼 멈춘다', c.ran.stop === 'event' && c.o.firedEvents.length === 1, J([c.ran, c.o.firedEvents]));
  const t = turn(S, fresh(S, { re_gauge_people: 90 }), 1, 1); ck('④ 그냥 하루가 가면 차서 터진다', t.o.firedEvents.includes('quarrel'), J(t.o.firedEvents));
  const w = cp(BASE); w.rules.randomEvents.gap = 9; const st = engine.armFastForward(w, fresh(w, { re_gauge: 99 }), true).state; st.meta.reLast = st.vars.time_epoch / 1440 - 0.5;
  ck('④ 띄우는 동안에는 사건 날로 보지 않는다 — 헛멈춤이 없다', engine.sendPhase(w, st, { rng: seededRng('g', 1, 's') }).state.meta.ffRan.stop === 'settle', J(engine.sendPhase(w, st, { rng: seededRng('g', 1, 's') }).state.meta.ffRan));
}
{ // ⑤ 개입 · 징조
  const st = fresh(BASE); st.meta.armed = { poke: true }; const s = engine.sendPhase(BASE, st, { rng: seededRng('p', 1, 's') }).state;
  ck('⑤ { gauge, stream } — 그 줄기만 당긴다', s.vars.re_gauge_people === 50 && s.vars.re_gauge === 0, J([s.vars.re_gauge, s.vars.re_gauge_people]));
  const S = cp(BASE); S.rules.randomEvents.table[0].omen = '서쪽 하늘이 누렇다.'; S.rules.randomEvents.table[2].omen = '{who:이/가} 말이 없다.';
  const p = engine.sendPhase(S, fresh(S, { who: '벨', re_gauge: 85, re_next: 'rain', re_gauge_people: 85, re_next_people: 'quarrel' }), { rng: seededRng('o', 1, 's') }).promptBlock;
  ck('⑤ 징조는 줄기마다 — 머리말은 한 번', p.includes('- 서쪽 하늘이 누렇다.\n- 벨이 말이 없다.') && p.split('[징조').length === 2, p.slice(p.indexOf('[징조'), p.indexOf('[징조') + 260));
  const o = turn(S, fresh(S, { re_gauge_people: 85 }), 0, 3); ck('⑤ 징조 선은 그 줄기의 표를 본다', o.st.vars.re_next_people === 'quarrel' && o.st.vars.re_next === '', J([o.st.vars.re_next, o.st.vars.re_next_people]));
}
{ // ⑥ 사건 글
  const S = cp(BASE); S.rules.randomEvents.table[2] = { id: 'quarrel', stream: 'people', weight: 1, effects: [{ set: 'who', expr: '"아린"' }, { set: 'other', expr: '"벨"' }],
    notify: '{who:과/와} {other:이/가} 다퉜다 — {gold > 0 ? "돈" : "빗"} 때문이다.', timeout: 3, choices: [
      { label: '{who} 편을 든다', effects: [{ set: 'gold', expr: 'gold + 1' }, { set: 'who', expr: '"카를"' }], inject: '{who:은/는} 웃고 {other:은/는} 토라졌다.' }, { label: '둔다' }] };
  ck('⑥ 검증 — 사건 글의 {변수}를 안다', validateSchema(S).ok && !validateSchema(S).warnings.some((w) => /못 채우고/.test(w.msg)), J(validateSchema(S)));
  const a = turn(S, fresh(S, { re_gauge_people: 99 }), 1, 1), s2 = engine.sendPhase(S, a.st, { rng: seededRng('q', 1, 's') });
  ck('⑥ 통지 — 효과가 끝난 뒤의 값으로, 조사까지', s2.promptBlock.includes('[이벤트] 아린과 벨이 다퉜다 — 빗 때문이다.'), s2.promptBlock.slice(0, 200));
  const ev = engine.pendingChoiceEvent(S, a.st); ck('⑥ 선택지 이름과 그 위의 글', ev.choices[0].label === '아린 편을 든다' && ev.notify === '아린과 벨이 다퉜다 — 빗 때문이다.', J(ev));
  const html = SC.require('render').renderStatusHtml({ ...S, statusUI: { mode: 'auto', groups: [{ label: 'x', items: [{ var: 'gold' }] }] } }, a.st, []); ck('⑥ 상태창의 단추', html.includes('1. 아린 편을 든다') && !html.includes('{who}'));
  ck('⑥ 이름으로 고른다', engine.pickChoice(S, a.st, 0).label === '아린 편을 든다');
  const typed = engine.sendPhase(S, a.st, { rng: seededRng('q', 2, 's'), userText: '아린 편을 든다' });
  ck('⑥ 본문으로 고른다 — 고르기 전의 값으로 적힌다', typed.state.vars.gold === 1 && typed.state.vars.who === '카를' && typed.promptBlock.includes('[선택] 아린 편을 든다') && typed.promptBlock.includes('아린은 웃고 벨은 토라졌다.'), typed.promptBlock.slice(0, 300));
  let t = a.st; for (let i = 0; i < 4; i++) t = turn(S, t, 0, 10 + i).st; ck('⑥ 원본 스키마는 안 바뀐다', S.rules.randomEvents.table[2].choices[0].label === '{who} 편을 든다');
  const jo = (w, p) => engine.renderTemplate(`{x:${p}}`, () => w);
  ck('⑥ 조사 — 받침 · ㄹ · 숫자 · 빈 값', J([jo('벨', '으로/로'), jo('아린', '으로/로'), jo('아즈키', '으로/로'), jo('꽃밭', '을/를'), jo('3', '은/는'), jo('12', '이/가'), jo('초텐쨩', '아/야'), jo('', '이/가'), jo('「봄」', '과/와')]) === J(['벨로', '아린으로', '아즈키로', '꽃밭을', '3은', '12가', '초텐쨩아', '', '「봄」과']), J([jo('벨', '으로/로'), jo('3', '은/는'), jo('「봄」', '과/와')]));
  const L = cp(S); L.rules.randomEvents.table[0].notify = '{모르는것}이 왔다. {{user}}'; const v = validateSchema(L), b = turn(L, fresh(L, { re_gauge: 99, re_gauge_people: 0 }), 1, 1), txt = J(b.st.meta.pendingNotifies);
  ck('⑥ 못 채우는 것은 경고만, 글은 그대로', v.ok && v.warnings.some((w) => /모르는것/.test(w.msg)) && (b.o.firedEvents[0] !== 'rain' || txt.includes('{모르는것}이 왔다. {{user}}')), J([v.errors, txt]));
}
{ // ⑦ 검증
  const bad = (f, re, n) => { const S = cp(BASE); f(S); const v = validateSchema(S); ck(`⑦ 검증: ${n}`, !v.ok && v.errors.some((e) => re.test(e.msg)), J(v.errors.slice(0, 3))); };
  bad((S) => { S.rules.randomEvents.streams[0].id = '사람'; }, /줄기 id 필요/, '한글 id');
  bad((S) => { S.rules.randomEvents.streams.push({ id: 'people', perDay: 1 }); }, /두 번 있음/, 'id가 겹침');
  bad((S) => { S.rules.randomEvents.table[2].stream = 'nope'; }, /streams에 없음/, '없는 줄기의 사건');
  bad((S) => { S.actions[1].effects[0].stream = 'nope'; }, /streams에 없음/, '없는 줄기를 미는 효과');
  bad((S) => { S.vars.push({ id: 're_gauge_people', type: 'int', init: 0 }); }, /예약 이름/, '예약 이름');
  bad((S) => { S.rules.randomEvents.streams[0].jitter = 3; }, /jitter/, '줄기의 흔들림');
  bad((S) => { S.rules.randomEvents.streams[0].perDay = 'zzz + 1'; }, /zzz/, '줄기의 속도식');
  bad((S) => { delete S.rules.randomEvents.gauge; S.rules.randomEvents.chancePerTurn = 0.1; S.actions.pop(); }, /게이지\(gauge\)를 켠/, '게이지 없이 줄기만');
  bad((S) => { S.rules.randomEvents.gap = -1; }, /gap은/, 'gap 음수');
  const W = cp(BASE); W.rules.randomEvents.streams[0].perday = 3; W.rules.randomEvents.table.pop(); const w = validateSchema(W).warnings.map((x) => x.msg).join('\n');
  ck('⑦ 경고: 모르는 칸 · 빈 줄기', /알 수 없는 칸 'perday'/.test(w) && /든 사건이 없습니다/.test(w), w);
}
{ // ⑦ 편집기
  const findAll = (root, pred, out = []) => { for (const c of root.children || []) { if (pred(c)) out.push(c); findAll(c, pred, out); } return out; };
  const { createSchemaEditor, planVarPurge, varReferenceIndex } = SC.require('editor'), open = (S) => {
    const box = document.createElement('div'), ed = createSchemaEditor(box, cp(S), { onChange: () => {} }), low = () => { for (const d of findAll(box, (e) => e.tagName === 'DETAILS' && e.className.includes('sce-lower'))) d.open = true; };
    low(); findAll(box, (e) => e.tagName === 'BUTTON' && e.className.includes('sce-tab') && (e.textContent || '').includes('규칙·이벤트'))[0].onclick({ preventDefault() {} }); low();
    return { ed, box, re: () => ed.getSchema().rules.randomEvents };
  };
  const inputOf = (E, label) => { const f = findAll(E.box, (e) => e.tagName === 'LABEL' && (e.className || '').includes('sce-rules-field') && (e.children[0]?.textContent || '') === label); return f.length ? findAll(f[0], (e) => ['INPUT', 'SELECT'].includes(e.tagName))[0] : null; };
  const put = (el, v) => { el.value = v; (el.onchange || el.oninput)({ target: el }); };
  let E = open(BASE);
  ck('⑦ 편집기: 줄기 카드와 사건의 줄기 이름', E.box.textContent.includes('사건 줄기') && E.box.textContent.includes('사람 · weight 1') && E.box.textContent.includes('이 줄기의 사건 평균 5.0일에 한 번'), (E.box.textContent.match(/시작 상태 기준[^·]*/g) || []).join(' / '));
  put(inputOf(E, '줄기 ID'), 'folk');
  ck('⑦ 편집기: 이름을 바꾸면 사건과 효과가 따라간다', E.re().streams[0].id === 'folk' && E.re().table[2].stream === 'folk' && E.ed.getSchema().actions[1].effects[0].stream === 'folk' && validateSchema(E.ed.getSchema()).ok, J(E.re()));
  E = open(BASE); findAll(E.box, (e) => e.tagName === 'BUTTON' && /줄기 삭제/.test(e.getAttribute?.('aria-label') || e.attributes?.['aria-label'] || e.title || ''))[0]?.onclick({ preventDefault() {} });
  ck('⑦ 편집기: 지우면 든 사건은 본 줄기로', !E.re().streams && !('stream' in E.re().table[2]) && !('stream' in E.ed.getSchema().actions[1].effects[0]) && validateSchema(E.ed.getSchema()).ok, J(E.re()));
  const N = cp(BASE); delete N.rules.randomEvents.streams; delete N.rules.randomEvents.table[2].stream; delete N.actions[1].effects[0].stream;
  E = open(N); findAll(E.box, (e) => e.tagName === 'BUTTON' && (e.getAttribute?.('data-field') || e.attributes?.['data-field']) === 'streams.add')[0]?.onclick({ preventDefault() {} });
  ck('⑦ 편집기: [+ 사건 줄기]', J(E.re().streams) === J([{ id: 'people', perDay: 7, jitter: 0.5, cooldown: 3 }]), J(E.re().streams));
  const P = cp(BASE); P.rules.randomEvents.streams[0].perDay = 'gold + 1'; P.rules.randomEvents.table[2] = { id: 'quarrel', stream: 'people', weight: 1, notify: '{gold:이/가} 줄었다. {who}', choices: [{ label: '{gold} 낸다' }, { label: '둔다' }], timeout: 2 };
  if (planVarPurge) { const r = planVarPurge(P, ['gold']), e = r.schema.rules.randomEvents; ck('⑦ 변수를 지우면 줄기 속도와 사건 글의 자리도 걷는다', e.streams[0].perDay === undefined && e.table[2].notify === ' 줄었다. {who}' && e.table[2].choices[0].label === ' 낸다', J(e)); }
  if (varReferenceIndex) { const m = varReferenceIndex(P).get('gold') || []; ck('⑦ 변수의 쓰임에 사건 글과 줄기가 보인다', m.filter((x) => x.where === '랜덤 이벤트').length >= 3, J(m)); }
}
let bad = 0; for (const [c, n, x] of R) { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ' — ' + String(x).slice(0, 400)}`); }
console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
