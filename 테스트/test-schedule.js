const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.28.0 📅 주간 일정 + ⏩ 빨리 가기 (schedule)
//
// 설계: docs/design-바이오로이드-타이쿤.md §5 · 계획: docs/plans/2026-12-21-주간-일정.md
// 요일 칸 = enum 변수, 오늘 칸 = today_job, 빨리 가기 = 걸어 두면 다음 전송 하나에 남은 날을 하루씩 정산해 정산날까지
// (사건이 날 날 아침에선 선다). 정산은 하루 닫기 액션 한 벌.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);
// 비동기 검사(패널 클릭) — 끝의 집계가 기다린다
const ASYNC = [];
const await_ = (fn) => { ASYNC.push(Promise.resolve().then(fn).catch((e) => ck('비동기 검사 오류', false, e.stack || String(e)))); };
const J = JSON.stringify;
const clone = (o) => JSON.parse(JSON.stringify(o));

let sch = null;
try { sch = SC.require('schedule'); } catch (e) { ck('schedule 모듈이 번들에 있다', false, e.message); }

const WD = ['월', '화', '수', '목', '금', '토', '일'];
const JOBS = ['휴식', '우유', '꿀'];
const enumVar = (id, vals = JOBS) => ({ id, label: id, type: 'enum', init: vals[0], enum: vals });
const DAY_VARS = ['job_mon', 'job_tue', 'job_wed', 'job_thu', 'job_fri', 'job_sat'];
const VARS = [...DAY_VARS.map((id) => enumVar(id)), enumVar('job_sun'), { id: 'cnt', label: '개수', type: 'int', init: 0 }];
const varsById = Object.fromEntries(VARS.map((v) => [v.id, v]));
const DAYS = { 월: 'job_mon', 화: 'job_tue', 수: 'job_wed', 목: 'job_thu', 금: 'job_fri', 토: 'job_sat' };
const SCHED = { days: DAYS, settleDay: '일', fastForward: { days: ['월', '화', '수', '목', '금'], stopWhen: 'fuel <= 0' } };

// 봇 픽스처 (작업 2~5) — 시간 체계 + 요일 칸 + 하루 닫기(잠들기 → 이튿날 07:00) + 빨리 가기.
// 2026-05-20은 수요일. 우유 칸인 날 닫으면 우유 +10, 날마다 연료 -1.
const BOT = {
  simcore: '0.1', meta: { name: 'schedule-test' },
  time: { start: '2026-05-20 15:00', advance: 'explicit' },
  vars: [
    ...DAY_VARS.map((id) => enumVar(id)),
    { id: 'skip_min', label: '흐른 분', type: 'int', init: 0, min: 0, max: 1440 },
    { id: 'fuel', label: '연료', type: 'int', init: 9, min: 0, max: 99 },
    { id: 'milk', label: '우유', type: 'int', init: 0, min: 0, max: 999 },
  ],
  actions: [
    { id: 'sleep', label: '🌙 잔다', mode: 'oneshot', dayClose: true,
      effects: [
        { set: 'milk', expr: 'milk + (today_job == "우유" ? 10 : 0)' },
        { set: 'fuel', expr: 'max(fuel - 1, 0)' },
        { set: 'skip_min', expr: 'skip_min + ((1859 - hour * 60 - minute) % 1440) + 1' },
      ] },
  ],
  schedule: clone(SCHED),
  promptState: { template: '{date} {clock} · 오늘 일: {today_job} · 우유 {milk} · 연료 {fuel}' },
};

// ── ① 순수 모듈 (작업 1) ──
if (sch) {
  // 설정
  {
    ck('일정 없으면 null', sch.scheduleConfig({}) === null && sch.scheduleConfig({ schedule: 'x' }) === null, '');
    const c = sch.scheduleConfig({ schedule: { days: { 월: 'job_mon' } } });
    ck('기본 이름·아이콘', c && c.label === '이번 주 일정' && c.icon === '📅', J(c));
    ck('정산날 없으면 null, 빨리 가기 없으면 null', c && c.settleDay === null && c.ff === null, J(c));
    ck('요일 칸 그대로', c && J(c.days) === J({ 월: 'job_mon' }), J(c && c.days));
    const f = sch.scheduleConfig({ schedule: SCHED });
    ck('빨리 가기 기본 글', f && f.ff && f.ff.label === '빨리 가기'
      && f.ff.confirm === '이번 주를 건너뜁니다 — 남은 날은 계획대로 흘러가고 정산날에 멈춰요.'
      && f.ff.guide === '지나간 날들을 짧게 몰아 쓰고, 정산날 아침 장면에서 멈춰라.', J(f && f.ff));
    ck('빨리 가기 요일·stopWhen', f && J(f.ff.days) === J(['월', '화', '수', '목', '금']) && f.ff.stopWhen === 'fuel <= 0', J(f && f.ff));
    const g = sch.scheduleConfig({ schedule: { ...SCHED, label: '공장 일정', icon: '🏭', fastForward: { days: ['월'], label: '건너뛰기' } } });
    ck('제작자 이름·아이콘·버튼 이름 유지', g.label === '공장 일정' && g.icon === '🏭' && g.ff.label === '건너뛰기' && g.ff.stopWhen === null, J(g));
    ck('상한 FF_MAX_DAYS = 7', sch.FF_MAX_DAYS === 7, String(sch.FF_MAX_DAYS));
  }

  // 검증 — 한 가지씩 틀리면 오류도 하나씩
  {
    const fakeCheck = (s, p, ids, err) => { if (typeof s !== 'string' || /\?\?/.test(s)) err(p, '표현식 오류'); };
    const runV = (sched, over = {}) => {
      const errs = [], warns = [];
      sch.validateSchedule({ schedule: sched }, {
        weekdays: WD, varsById, hasDayClose: true, allowIds: new Set(), exprIds: new Set(['fuel', ...VARS.map((v) => v.id)]),
        err: (p, m) => errs.push({ p, m }), warn: (p, m) => warns.push({ p, m }), checkExpr: fakeCheck, ...over,
      });
      return { errs, warns };
    };
    const one = (name, sched, over) => {
      const { errs } = runV(sched, over);
      ck(`검증 오류 하나 — ${name}`, errs.length === 1 && errs[0].p.startsWith('$.schedule'), J(errs));
    };
    const ok = runV(SCHED);
    ck('정상 일정은 오류·경고 0', ok.errs.length === 0 && ok.warns.length === 0, J(ok));
    one('객체 아님', 'x');
    one('days 빈 객체', { ...SCHED, days: {} });
    one('days 배열', { ...SCHED, days: [] });
    one('요일 이름 오타', { ...SCHED, days: { 월요일: 'job_mon', 화: 'job_tue' } });
    one('없는 변수', { ...SCHED, days: { ...DAYS, 월: 'nope' } });
    one('enum 아닌 변수', { ...SCHED, days: { ...DAYS, 월: 'cnt' } });
    one('같은 변수 두 요일', { ...SCHED, days: { ...DAYS, 화: 'job_mon' } });
    one('정산날 오타', { ...SCHED, settleDay: '일요일' });
    one('정산날에 칸', { ...SCHED, days: { ...DAYS, 일: 'job_sun' } });
    one('빨리 가기인데 정산날 없음', { days: DAYS, fastForward: SCHED.fastForward });
    one('빨리 가기인데 하루 닫기 없음', SCHED, { hasDayClose: false });
    one('빨리 가기 요일 비었음', { ...SCHED, fastForward: { days: [] } });
    one('빨리 가기 요일 오타', { ...SCHED, fastForward: { days: ['월요일'] } });
    one('빨리 가기에 정산날', { ...SCHED, fastForward: { days: ['월', '일'] } });
    one('stopWhen 식 오류', { ...SCHED, fastForward: { days: ['월'], stopWhen: 'fuel ?? 0' } });
    one('시간 체계 없음', SCHED, { weekdays: null });
    const w1 = runV({ ...SCHED, fastForward: { days: ['월', '토'] } });
    ck('정산날 전날(토) 포함 → 경고 하나, 오류 0', w1.errs.length === 0 && w1.warns.length === 1, J(w1));
    const w2 = runV(SCHED, { allowIds: new Set(['job_wed']) });
    ck('요일 칸 변수를 보조가 고칠 수 있음 → 경고 하나', w2.errs.length === 0 && w2.warns.length === 1, J(w2));
  }

  // 주 안 위치 · 지난 요일
  {
    ck('weekPos 정산날 일: 월 0 … 토 5, 일 6', WD.map((d) => sch.weekPos(WD, '일', d)).join() === '0,1,2,3,4,5,6', '');
    ck('weekPos 정산날 토: 일 0, 월 1, 토 6', sch.weekPos(WD, '토', '일') === 0 && sch.weekPos(WD, '토', '월') === 1 && sch.weekPos(WD, '토', '토') === 6, '');
    ck('weekPos 정산날 없으면 순서 그대로', sch.weekPos(WD, null, '월') === 0 && sch.weekPos(WD, null, '일') === 6, '');
    const past = (today) => WD.filter((d) => sch.isPastDay(WD, '일', d, today)).join();
    ck('오늘 수 → 월·화가 지남', past('수') === '월,화', past('수'));
    ck('오늘 일(정산날) → 지난 칸 없음 (다음 주를 짠다)', past('일') === '', past('일'));
    ck('정산날 토, 오늘 월 → 일이 지남', WD.filter((d) => sch.isPastDay(WD, '토', d, '월')).join() === '일', '');
  }

  // 오늘 칸 · 고르기 · 빨리 가기 가능
  {
    const cfg = sch.scheduleConfig({ schedule: SCHED });
    const vars = { job_mon: '우유', job_tue: '꿀', job_wed: '우유', job_thu: '휴식', job_fri: '꿀', job_sat: '휴식' };
    ck('todayJob 수 → 그 칸 값', sch.todayJob(cfg, vars, '수') === '우유', '');
    ck('todayJob 정산날 → 빈 글', sch.todayJob(cfg, vars, '일') === '', '');
    ck('todayJob 칸 없는 요일 → 빈 글', sch.todayJob(sch.scheduleConfig({ schedule: { days: { 월: 'job_mon' } } }), vars, '화') === '', '');
    const pick = (day, value, today) => sch.applySchedulePick(cfg, varsById, vars, day, value, today, WD);
    ck('enum 밖 값 → 오류', typeof pick('목', '술', '수').error === 'string', J(pick('목', '술', '수')));
    ck('지난 요일 → 오류', typeof pick('월', '꿀', '수').error === 'string', J(pick('월', '꿀', '수')));
    ck('칸 없는 요일(정산날) → 오류', typeof pick('일', '꿀', '수').error === 'string', '');
    ck('정상 → 그 칸 변수 하나만 바뀜', J(pick('목', '꿀', '수')) === J({ changes: { job_thu: '꿀' } }), J(pick('목', '꿀', '수')));
    ck('정산날엔 다음 주 월요일을 고칠 수 있다', J(pick('월', '꿀', '일')) === J({ changes: { job_mon: '꿀' } }), J(pick('월', '꿀', '일')));
    ck('오늘 칸은 고칠 수 있다 (아직 정산 전)', J(pick('수', '꿀', '수')) === J({ changes: { job_wed: '꿀' } }), '');
    const can = (t) => sch.canFastForward(cfg, t);
    ck('빨리 가기: 토·일은 못 씀 + 사유', !can('토').ok && !can('일').ok && can('토').reason && can('일').reason, J([can('토'), can('일')]));
    ck('빨리 가기: 수는 씀', can('수').ok === true, J(can('수')));
    const noFf = sch.scheduleConfig({ schedule: { days: DAYS, settleDay: '일' } });
    ck('빨리 가기 없는 일정 → 못 씀 + 사유', !sch.canFastForward(noFf, '수').ok && sch.canFastForward(noFf, '수').reason, '');
  }

  // 패널 모델
  {
    const cfg = sch.scheduleConfig({ schedule: SCHED });
    const vars = { job_mon: '우유', job_tue: '꿀', job_wed: '우유', job_thu: '휴식', job_fri: '꿀', job_sat: '휴식' };
    const m = sch.panelModel(cfg, varsById, vars, '수', WD, false);
    ck('제목 = 아이콘 + 이름', m.title === '📅 이번 주 일정', m.title);
    ck('주 순서 월~일, 7칸', m.days.map((d) => d.name).join() === WD.join(), J(m.days.map((d) => d.name)));
    ck('월·화 past, 수 today', m.days[0].past && m.days[1].past && !m.days[2].past && m.days[2].today && !m.days[3].today, J(m.days.slice(0, 4)));
    ck('정산날 칸: settle, 변수 없음', m.days[6].settle && m.days[6].var === null && m.days[6].value === '', J(m.days[6]));
    ck('칸: 변수·값·선택지', m.days[3].var === 'job_thu' && m.days[3].value === '휴식' && J(m.days[3].options) === J(JOBS), J(m.days[3]));
    ck('빨리 가기: 이름·걸림·가능·경고 글', m.ff && m.ff.label === '빨리 가기' && m.ff.armed === false && m.ff.can === true && m.ff.confirm === cfg.ff.confirm, J(m.ff));
    const sat = sch.panelModel(cfg, varsById, vars, '토', WD, true);
    ck('토요일: 못 씀 + 사유, 걸림 표시', sat.ff.can === false && sat.ff.reason && sat.ff.armed === true, J(sat.ff));
    ck('빨리 가기 없는 일정 → ff null', sch.panelModel(sch.scheduleConfig({ schedule: { days: DAYS, settleDay: '일' } }), varsById, vars, '수', WD, false).ff === null, '');
  }

  // 보고 줄
  {
    ck('dayLine 기본', sch.dayLine('수', '우유', [{ label: '우유', delta: 12 }, { label: '연료', delta: -3 }]) === '[수] 우유 — 우유 +12 · 연료 -3',
      sch.dayLine('수', '우유', [{ label: '우유', delta: 12 }, { label: '연료', delta: -3 }]));
    ck('dayLine 빈 일·빈 변화', sch.dayLine('목', '', []) === '[목] 일정 없음 — 변화 없음', sch.dayLine('목', '', []));
    ck('dayLine 0은 빼고 소수는 둘째 자리까지', sch.dayLine('금', '꿀', [{ label: 'a', delta: 0 }, { label: 'b', delta: 1.25 }]) === '[금] 꿀 — b +1.25',
      sch.dayLine('금', '꿀', [{ label: 'a', delta: 0 }, { label: 'b', delta: 1.25 }]));
    const seven = Array.from({ length: 7 }, (_, i) => ({ label: 'v' + i, delta: 1 }));
    ck('dayLine 고른 변수(report)면 개수 제한 없음', sch.dayLine('월', '꿀', seven, true).split(' · ').length === 7, sch.dayLine('월', '꿀', seven, true));
    ck('dayLine 변화는 6개까지', sch.dayLine('월', '꿀', seven).split(' · ').length === 6, sch.dayLine('월', '꿀', seven));
    ck('headLine', sch.headLine('수', '일', 4) === '[빨리 가기] 수 → 일 (4일)', sch.headLine('수', '일', 4));
    const ff = sch.scheduleConfig({ schedule: SCHED }).ff;
    const lines = {
      settle: '[빨리 가기] 일 정산날에 닿았다.',
      event: '[빨리 가기] 금 아침에서 잠시 멈췄다 — 남은 날은 나중에 이어 간다.',
      crisis: '[빨리 가기] 금 아침에서 멈췄다 — fuel <= 0 (빨리 가기 풀림)',
      gate: '[빨리 가기] 하루를 닫을 수 없어 멈췄다 (빨리 가기 풀림)',
      stuck: '[빨리 가기] 하루가 넘어가지 않아 멈췄다 (빨리 가기 풀림)',
      max: '[빨리 가기] 7일에서 멈췄다 (빨리 가기 풀림)',
    };
    for (const [stop, want] of Object.entries(lines)) {
      const got = sch.stopLine(stop, stop === 'settle' ? '일' : '금', ff);
      ck(`stopLine ${stop}`, got === want, got);
    }
    // 하루도 안 닫고 선 줄(0일)은 "아침"을 말하지 않는다 — 걸 때의 시각 그대로다 (최종 검토)
    const ev0 = typeof sch.stopLine === 'function' ? sch.stopLine('event', '수', ff, 0) : '';
    ck('stopLine event 0일', ev0 === '[빨리 가기] 여기서 잠시 멈췄다 — 남은 날은 나중에 이어 간다.', ev0);
    const cr0 = typeof sch.stopLine === 'function' ? sch.stopLine('crisis', '수', ff, 0) : '';
    ck('stopLine crisis 0일', cr0 === '[빨리 가기] 멈췄다 — fuel <= 0 (빨리 가기 풀림)', cr0);
    const pg = typeof sch.pauseGuideLine === 'function' ? sch.pauseGuideLine('금') : '';
    ck('pauseGuideLine — 도중에 멈춘 턴의 몰아 쓰기 줄', pg === '지나간 날들을 짧게 몰아 쓰고, 금 아침 장면에서 멈춰라.', pg);
  }

  // 버튼 spec
  {
    ck('버튼 spec: 일정 없으면 null', sch.scheduleButtonSpec({}) === null, '');
    ck('버튼 spec: 이름·아이콘', J(sch.scheduleButtonSpec({ schedule: SCHED })) === J({ label: '이번 주 일정', icon: '📅' }), J(sch.scheduleButtonSpec({ schedule: SCHED })));
  }
}

// ── ② 엔진 — 노출·걸기·하루씩 반복 (작업 3) ──
const engine = SC.require('engine');
const time = SC.require('time');
const { seededRng } = SC.require('rng');
const rngOf = (i, l) => seededRng('sched', i, l);
const PLAN = { job_wed: '우유', job_thu: '꿀', job_fri: '우유', job_sat: '휴식' };
const boot = (schema = BOT, start = null, plan = PLAN) => {
  const s = clone(schema); if (start) s.time.start = start;
  const st = engine.initState(s); st.meta.setupDone = true; Object.assign(st.vars, plan);
  return { s, st };
};
const look = (s, st) => engine.makeLookup(s, st.vars);
const sendOf = (s, st, i = 0) => engine.sendPhase(s, st, { rng: rngOf(i, 's') });
if (sch && typeof engine.armFastForward === 'function') {
  {
    const { s, st } = boot();
    ck('② 2026-05-20은 수요일 (weekdayNow)', engine.weekdayNow(s, st.vars) === '수', String(engine.weekdayNow(s, st.vars)));
    ck('② today_job 수 → 수요일 칸 값', look(s, st)('today_job') === '우유', String(look(s, st)('today_job')));
    const sun = boot(BOT, '2026-05-24 09:00');
    ck('② today_job 정산날(일) → 빈 글', engine.weekdayNow(sun.s, sun.st.vars) === '일' && look(sun.s, sun.st)('today_job') === '', '');
    const plain = clone(BOT); delete plain.schedule;
    ck('② 일정 없는 스키마는 today_job을 노출하지 않는다', engine.makeLookup(plain, engine.initState(plain).vars)('today_job') === undefined, '');
  }
  {
    const sat = boot(BOT, '2026-05-23 10:00');
    const a1 = engine.armFastForward(sat.s, sat.st, true);
    ck('② 토요일엔 못 건다 + 사유', a1.armed === false && typeof a1.blocked === 'string' && !a1.state.meta.ff, J(a1.blocked));
    const sun = boot(BOT, '2026-05-24 10:00');
    ck('② 일요일엔 못 건다', engine.armFastForward(sun.s, sun.st, true).armed === false, '');
    const noDc = clone(BOT); delete noDc.actions[0].dayClose; noDc.schedule = clone(SCHED);
    const nd = boot(noDc);
    const a2 = engine.armFastForward(nd.s, nd.st, true);
    ck('② 하루 닫기 액션이 없으면 못 건다', a2.armed === false && typeof a2.blocked === 'string', J(a2));
    const { s, st } = boot();
    const a3 = engine.armFastForward(s, st, true);
    ck('② 수요일엔 걸린다 (meta.ff)', a3.armed === true && !!a3.state.meta.ff, J(a3.state.meta.ff));
    const a4 = engine.armFastForward(s, a3.state, false);
    ck('② 풀기', a4.armed === false && !a4.state.meta.ff, '');
  }
  {
    // 수 15:00에 걸고 보냄 → 수·목·금·토 닫기 네 번 → 일 07:00
    const { s, st } = boot();
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const L = look(s, send.state);
    ck('② 수에 걸고 보내면 일요일 07:00', engine.weekdayNow(s, send.state.vars) === '일' && L('hour') === 7 && L('minute') === 0, `${engine.weekdayNow(s, send.state.vars)} ${L('clock')}`);
    ck('② 날마다 그날 칸으로 생산 (수 우유·금 우유 = 20), 연료 네 번', send.state.vars.milk === 20 && send.state.vars.fuel === 5, J([send.state.vars.milk, send.state.vars.fuel]));
    ck('② ffRan = 4일 · settle · 수 → 일', J(send.state.meta.ffRan) === J({ days: 4, stop: 'settle', from: '수', to: '일' }), J(send.state.meta.ffRan));
    ck('② 정산날에 닿으면 풀린다', !send.state.meta.ff, '');
    const pb = send.promptBlock;
    const want = ['[빨리 가기] 수 → 일 (4일)', '[수] 우유 — 우유 +10 · 연료 -1', '[목] 꿀 — 연료 -1', '[금] 우유 — 우유 +10 · 연료 -1', '[토] 휴식 — 연료 -1',
      '[빨리 가기] 일 정산날에 닿았다.', '지나간 날들을 짧게 몰아 쓰고, 정산날 아침 장면에서 멈춰라.'];
    const missing = want.filter((w) => !pb.includes(w));
    ck('② 프롬프트에 머리·날 줄 넷·정산 줄·지침', !missing.length, missing.join(' / '));
    ck('② 줄 순서: 머리 → 수 → 토 → 정산 → 지침', pb.indexOf(want[0]) < pb.indexOf(want[1]) && pb.indexOf(want[4]) < pb.indexOf(want[5]) && pb.indexOf(want[5]) < pb.indexOf(want[6]), '');
    ck('② 그 턴 보조의 시간 창구를 닫는다 (meta.timePin)', !!send.state.meta.timePin, J(send.state.meta.timePin));
    ck('② 하루 닫기 액션이 이번 전송에 돈 것으로 친다', send.state.meta.firedThisSend.sleep === true, J(send.state.meta.firedThisSend));
    // 리롤 — 같은 pre·같은 rng면 같은 결과 (검토 초점 1)
    const again = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('② 리롤해도 같은 결과 (상태·프롬프트)', J(again.state) === J(send.state) && again.promptBlock === send.promptBlock, '');
  }
  {
    // 위기 — 연료 2로 시작: 수 닫기 1, 목 닫기 0 → 금 아침 crisis, 풀림
    const { s, st } = boot(); st.vars.fuel = 2;
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('② stopWhen(연료 바닥) → 금 아침 crisis, 닫기 2번, 풀림', J(send.state.meta.ffRan) === J({ days: 2, stop: 'crisis', from: '수', to: '금' }) && !send.state.meta.ff, J(send.state.meta.ffRan));
    ck('② crisis 줄', send.promptBlock.includes('[빨리 가기] 금 아침에서 멈췄다 — fuel <= 0 (빨리 가기 풀림)'), '');
  }
  {
    // 하루 닫기 조건이 거짓 → gate, 닫기 0, 머리 줄 없음
    const g = clone(BOT); g.actions[0].when = 'fuel > 100';
    const { s, st } = boot(g);
    const armed = engine.armFastForward(s, st, true);
    const send = sendOf(s, armed.state);
    ck('② 하루 닫기 when 거짓 → gate, 0일, 풀림', send.state.meta.ffRan && send.state.meta.ffRan.stop === 'gate' && send.state.meta.ffRan.days === 0 && !send.state.meta.ff, J(send.state.meta.ffRan));
    ck('② gate 줄만, 머리 줄 없음', send.promptBlock.includes('[빨리 가기] 하루를 닫을 수 없어 멈췄다 (빨리 가기 풀림)') && !send.promptBlock.includes('[빨리 가기] 수 →'), '');
  }
  {
    // [하루 마감] 버튼 + 빨리 가기 같이 → 수요일은 버튼이, 목~토는 반복이 (검토 초점 2)
    const { s, st } = boot();
    const both = engine.armFastForward(s, engine.toggleAction(s, st, 'sleep').state, true).state;
    const send = sendOf(s, both);
    ck('② 버튼 + 빨리 가기: 닫기 4번(버튼 1 + 반복 3), 일요일', engine.weekdayNow(s, send.state.vars) === '일' && send.state.vars.fuel === 5 && send.state.vars.milk === 20 && send.state.meta.ffRan.days === 3,
      J([engine.weekdayNow(s, send.state.vars), send.state.vars, send.state.meta.ffRan]));
  }
  {
    // 수요일 새벽 2시 — 첫 닫기는 수 07:00 (검토 초점 3)
    const { s, st } = boot(BOT, '2026-05-20 02:00');
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('② 새벽에 걸어도 일요일까지: 닫기 5번(수·수·목·금·토), settle', engine.weekdayNow(s, send.state.vars) === '일' && J(send.state.meta.ffRan) === J({ days: 5, stop: 'settle', from: '수', to: '일' }) && send.state.vars.fuel === 4,
      J([send.state.meta.ffRan, send.state.vars.fuel]));
  }
  {
    // 시간 고정표(set) 하루 닫기 — 효과에 skip_min 식이 없어도 고정표가 날을 넘긴다.
    // set의 min은 "흐를 분"(시각이 아니다) — 하루치 1440분이면 수 15:00 → 일 15:00, 닫기 4번
    const P = clone(BOT); P.actions[0].effects = P.actions[0].effects.filter((e) => e.set !== 'skip_min');
    P.time.pins = [{ action: 'sleep', mode: 'set', min: 1440, label: '하루' }];
    const { s, st } = boot(P);
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const L = look(s, send.state);
    ck('② 시간 고정표(set 1440분)로도 일요일, 4일', engine.weekdayNow(s, send.state.vars) === '일' && L('hour') === 15 && send.state.meta.ffRan.days === 4, J([engine.weekdayNow(s, send.state.vars), L('clock'), send.state.meta.ffRan]));
    ck('② 그때 meta.timePin은 마지막 set 고정', send.state.meta.timePin && send.state.meta.timePin.min === 1440, J(send.state.meta.timePin));
  }
  {
    // 옵트인 — 일정 없는 스키마의 전송 상태엔 ff·ffRan이 없다
    const plain = clone(BOT); delete plain.schedule;
    const st = engine.initState(plain); st.meta.setupDone = true;
    const send = engine.sendPhase(plain, st, { rng: rngOf(0, 's') });
    ck('② 일정 없는 스키마: meta.ff·ffRan 키 없음', !('ff' in send.state.meta) && !('ffRan' in send.state.meta), J(Object.keys(send.state.meta)));
  }
} else if (sch) {
  ck('② engine.armFastForward가 있다', false, typeof engine.armFastForward);
}

// ── ③ 사건 날 미리 보기 (작업 4) ──
if (sch && typeof engine.armFastForward === 'function') {
  const withEvents = (events) => { const b = clone(BOT); b.rules = { events }; return b; };
  const outOf = (s, st, i = 0) => engine.outputPhase(s, st, {}, {}, { rng: rngOf(i, 'o') });
  {
    // 금요일에 새로 참이 되는 조건 이벤트 → 금 아침에서 선다, 걸린 채 남는다, 그 턴에 이벤트가 터진다
    const s0 = withEvents([{ id: 'fri', when: 'weekday == "금"', once: true, notify: '[사건] 금요일 장날', effects: [] }]);
    const { s, st } = boot(s0);
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('③ 조건 이벤트가 새로 참이 되는 금요일 아침에서 event, 닫기 2번', J(send.state.meta.ffRan) === J({ days: 2, stop: 'event', from: '수', to: '금' }), J(send.state.meta.ffRan));
    ck('③ event면 걸린 채 남는다', !!send.state.meta.ff, '');
    ck('③ event 줄', send.promptBlock.includes('[빨리 가기] 금 아침에서 잠시 멈췄다 — 남은 날은 나중에 이어 간다.'), '');
    const out = outOf(s, send.state);
    ck('③ 그 턴 출력 단계에서 이벤트가 터진다', out.firedEvents.includes('fri'), J(out.firedEvents));
    // 설계 §5.3 "그 턴을 사건에 내주고" — 사건 소식은 다음 전송에 실리므로 그 전송은 반복을 쉰다 (최종 검토)
    const held = sendOf(s, out.state, 1);
    ck('③ 다음 입력은 사건 턴 — 반복은 쉬고 걸린 채, 사건 소식이 실린다', !held.state.meta.ffRan && !!held.state.meta.ff && held.promptBlock.includes('[사건] 금요일 장날'),
      J([held.state.meta.ffRan, held.state.meta.ff]));
    const next = sendOf(s, outOf(s, held.state, 1).state, 2);
    ck('③ 그다음 입력에 금·토를 닫고 일요일 settle, 풀림', J(next.state.meta.ffRan) === J({ days: 2, stop: 'settle', from: '금', to: '일' }) && !next.state.meta.ff, J(next.state.meta.ffRan));
  }
  {
    // 건 시점에 이미 참인 이벤트는 멈추게 하지 않는다
    const { s, st } = boot(withEvents([{ id: 'wed', when: 'weekday == "수"', notify: 'x', effects: [] }]));
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('③ 건 시점에 이미 참인 이벤트로는 안 선다', send.state.meta.ffRan.stop === 'settle' && send.state.meta.ffRan.days === 4, J(send.state.meta.ffRan));
  }
  {
    // 이미 터진 once는 안 멈춘다
    const { s, st } = boot(withEvents([{ id: 'fri', when: 'weekday == "금"', once: true, notify: 'x', effects: [] }]));
    st.meta.firedOnce = { fri: true };
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('③ 이미 터진 once 이벤트로는 안 선다', send.state.meta.ffRan.stop === 'settle', J(send.state.meta.ffRan));
  }
  {
    // 사건 게이지(흔들림 0, 하루 25) — 60에서 시작. 미리 보기는 출력 단계와 같은 셈(이번 전송에 흐른 시간만, 최종 검토):
    // 수 15:00 → 목 07:00(16h, 76.7) → 금 07:00(40h, 101.7) — 금 아침에서 서고 그 턴 출력이 터뜨린다
    const g = clone(BOT); g.rules = { randomEvents: { gauge: { perDay: 25, jitter: 0 }, table: [{ id: 'visit', notify: '[사건] 손님', effects: [] }] } };
    const a = boot(g); a.st.vars.re_gauge = 60;
    const sa = sendOf(a.s, engine.armFastForward(a.s, a.st, true).state);
    ck('③ 게이지가 100을 넘는 날(금) 아침에서 event, 닫기 2번', J(sa.state.meta.ffRan) === J({ days: 2, stop: 'event', from: '수', to: '금' }), J(sa.state.meta.ffRan));
    const b = boot(g); b.st.vars.re_gauge = 60; b.st.vars.re_cool = 1;
    const sb = sendOf(b.s, engine.armFastForward(b.s, b.st, true).state);
    ck('③ 식힘 1일이면 하루 늦게(토)', J(sb.state.meta.ffRan) === J({ days: 3, stop: 'event', from: '수', to: '토' }), J(sb.state.meta.ffRan));
    const c = clone(g); c.rules.randomEvents = { chancePerTurn: 0.5, table: [{ id: 'visit', notify: 'x', effects: [] }] };
    const cc = boot(c);
    const sc2 = sendOf(cc.s, engine.armFastForward(cc.s, cc.st, true).state);
    ck('③ 옛 방식(chancePerTurn)만 있으면 미리 못 보고 settle까지', sc2.state.meta.ffRan.stop === 'settle', J(sc2.state.meta.ffRan));
  }
}

// ── ④ 빨리 가기 턴의 보조 시간 입력 · 되감기 (작업 5) ──
if (sch && typeof engine.armFastForward === 'function') {
  const auxText = (s, st) => { const ap = engine.buildAuxPrompt(s, st, '서사', '유저 글', '', {}); return typeof ap === 'string' ? ap : JSON.stringify(ap); };
  const CLOCK_RULE = '시간은 분으로 계산하지 말고 시각으로 보고하라';
  {
    // skip_day는 안 열고 skip_min만 연 봇 — 평소엔 day_passed·시각 보고가 열린다
    const A = clone(BOT); A.updater = { allow: [{ id: 'skip_min', maxGain: 720 }] };
    const { s, st } = boot(A);
    const plain = sendOf(s, st).state;
    const ffSend = sendOf(s, engine.armFastForward(s, st, true).state).state;
    const tp = auxText(s, plain), tf = auxText(s, ffSend);
    ck('④ 평소 턴: 보조 규격에 day_passed·시각 보고·skip_min', tp.includes('day_passed') && tp.includes(CLOCK_RULE) && tp.includes('- skip_min ('), '');
    ck('④ 빨리 가기 턴: day_passed·시각 보고·skip_min 없음', !tf.includes('day_passed') && !tf.includes(CLOCK_RULE) && !tf.includes('- skip_min ('),
      [tf.includes('day_passed'), tf.includes(CLOCK_RULE), tf.includes('- skip_min (')].join());
  }
  {
    // skip_day까지 연 봇 — 빨리 가기 턴엔 skip_day도 닫는다
    const Bs = clone(BOT); Bs.vars.push({ id: 'skip_day', label: '흐른 날', type: 'int', init: 0, min: 0, max: 30 });
    Bs.updater = { allow: [{ id: 'skip_day', maxGain: 30 }, { id: 'skip_min', maxGain: 720 }] };
    const { s, st } = boot(Bs);
    const tp = auxText(s, sendOf(s, st).state);
    const ffSend = sendOf(s, engine.armFastForward(s, st, true).state).state;
    const tf = auxText(s, ffSend);
    ck('④ 평소 턴: skip_day 칸이 열린다', tp.includes('- skip_day ('), '');
    ck('④ 빨리 가기 턴: skip_day 칸이 닫힌다', !tf.includes('- skip_day ('), '');
    // 보조가 "사흘 뒤"라며 날짜·분·시각·day_passed를 다 보내도 날짜는 반복이 정한 그대로 (검토 초점 5)
    const out = engine.outputPhase(s, ffSend, { skip_day: 3, skip_min: 600 }, {}, { rng: rngOf(0, 'o'), dayPassed: true, clock: '09:30' });
    ck('④ 빨리 가기 턴: 보조의 skip_day·skip_min·시각·day_passed가 다 버려진다', out.state.vars[time.EPOCH_KEY] === ffSend.vars[time.EPOCH_KEY] && out.dayClosed === false,
      J([out.state.vars[time.EPOCH_KEY] - ffSend.vars[time.EPOCH_KEY], out.dayClosed]));
    const normal = sendOf(s, st).state;
    const out2 = engine.outputPhase(s, normal, { skip_min: 60 }, {}, { rng: rngOf(0, 'o') });
    ck('④ 평소 턴은 보조의 skip_min이 그대로 반영된다', out2.state.vars[time.EPOCH_KEY] - normal.vars[time.EPOCH_KEY] === 60, String(out2.state.vars[time.EPOCH_KEY] - normal.vars[time.EPOCH_KEY]));
  }
  {
    // 되감기 — 저장해 둔 아침으로 되감으면 걸어 둔 빨리 가기가 풀린다 (검토 초점 4)
    const C = clone(BOT);
    C.actions.push({ id: 'save_cp', label: '저장', mode: 'oneshot', effects: [{ checkpoint: 'save' }] },
      { id: 'load_cp', label: '되감기', mode: 'oneshot', effects: [{ checkpoint: 'load' }] });
    const { s, st } = boot(C);
    const saved = engine.outputPhase(s, sendOf(s, engine.toggleAction(s, st, 'save_cp').state).state, {}, {}, { rng: rngOf(0, 'o') }).state;
    const armed = engine.armFastForward(s, saved, true).state;
    const send = sendOf(s, engine.toggleAction(s, armed, 'load_cp').state, 1);
    ck('④ 빨리 가기를 건 채 되감으면 풀리고 반복도 안 돈다', !send.state.meta.ff && !send.state.meta.ffRan && engine.weekdayNow(s, send.state.vars) === '수',
      J([send.state.meta.ff, send.state.meta.ffRan, engine.weekdayNow(s, send.state.vars)]));
  }
}

// ── ⑧ 최종 검토 수정 — 게이지 날·버튼 뒤 사건·weekday 미노출·몰아 쓰기 지침·짧은 하루·낱말 시간·던지는 식·사건 턴·갈림길·위기 ──
if (sch && typeof engine.armFastForward === 'function') {
  const outOf = (s, st, i = 0, opts = {}) => engine.outputPhase(s, st, {}, {}, { rng: rngOf(i, 'o'), ...opts });
  const ffLines = (pb) => pb.split('\n').filter((l) => l.startsWith('[빨리 가기]'));
  const PAUSE = (d) => `지나간 날들을 짧게 몰아 쓰고, ${d} 아침 장면에서 멈춰라.`;
  const SETTLE_GUIDE = '지나간 날들을 짧게 몰아 쓰고, 정산날 아침 장면에서 멈춰라.';
  const gaugeBot = () => {
    const g = clone(BOT);
    g.rules = { randomEvents: { gauge: { perDay: 25, jitter: 0 }, table: [{ id: 'visit', notify: '[사건] 손님', effects: [] }] } };
    return g;
  };
  {
    // 게이지 — 미리 보기가 출력 단계와 같은 셈이라 멈춘 그 턴에 터지고, 사건 턴 하나 쉬고 이어 간다
    const { s, st } = boot(gaugeBot()); st.vars.re_gauge = 60;
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const out = outOf(s, send.state);
    ck('⑧ 게이지: 멈춘 그 턴 출력에서 터진다', out.firedEvents.includes('visit'), J([send.state.meta.ffRan, out.firedEvents, out.state.vars.re_gauge]));
    const hold = sendOf(s, out.state, 1);
    ck('⑧ 사건 턴: 다음 전송은 반복을 쉰다 (소식만, 빨리 가기 줄 없음, 걸린 채)',
      !hold.state.meta.ffRan && !!hold.state.meta.ff && !ffLines(hold.promptBlock).length && hold.promptBlock.includes('[사건] 손님'),
      J([hold.state.meta.ffRan, hold.state.meta.ff, ffLines(hold.promptBlock)]));
    const next = sendOf(s, outOf(s, hold.state, 1).state, 2);
    ck('⑧ 사건 턴 다음 입력에 이어 간다: 금·토 닫고 일요일 settle', J(next.state.meta.ffRan) === J({ days: 2, stop: 'settle', from: '금', to: '일' }) && !next.state.meta.ff,
      J(next.state.meta.ffRan));
  }
  {
    // 검토 재현(t14) — 보조가 매 턴 120분을 보내도 같은 멈춤 줄이 되풀이되지 않는다
    const g = gaugeBot(); g.updater = { allow: [{ id: 'skip_min', maxGain: 720 }] };
    const { s, st: st0 } = boot(g); st0.vars.re_gauge = 60;
    let st = engine.armFastForward(s, st0, true).state;
    const stops = []; let released = -1;
    for (let i = 0; i < 8 && released < 0; i++) {
      const send = sendOf(s, st, i);
      if (send.state.meta.ffRan) stops.push(send.state.meta.ffRan.stop);
      st = engine.outputPhase(s, send.state, { skip_min: 120 }, {}, { rng: rngOf(i, 'o'), seenText: 'x' }).state;
      if (!st.meta.ff) released = i;
    }
    ck('⑧ 게이지 멈춤은 한 번, 사건 턴 하나 쉬고 정산날에 풀린다', J(stops) === J(['event', 'settle']) && released === 2, J([stops, released]));
  }
  {
    // [하루 마감] 버튼 + 빨리 가기 — 버튼이 넘긴 목요일에 새로 참이 되는 사건도 본다 (기준 = 전송에 들어온 상태)
    const b = clone(BOT); b.rules = { events: [{ id: 'thu', when: 'weekday == "목"', once: true, notify: '[사건] 목요일 손님', effects: [] }] };
    const { s, st } = boot(b);
    const both = engine.armFastForward(s, engine.toggleAction(s, st, 'sleep').state, true).state;
    const send = sendOf(s, both);
    ck('⑧ 버튼 + 빨리 가기: 버튼이 넘긴 목 아침에서 event, 반복 0일', J(send.state.meta.ffRan) === J({ days: 0, stop: 'event', from: '목', to: '목' }) && !!send.state.meta.ff,
      J(send.state.meta.ffRan));
    ck('⑧ 0일 event 줄은 "여기서"', send.promptBlock.includes('[빨리 가기] 여기서 잠시 멈췄다 — 남은 날은 나중에 이어 간다.'), J(ffLines(send.promptBlock)));
    ck('⑧ 버튼 + 빨리 가기: 그 턴 출력에서 목요일 사건이 터진다', outOf(s, send.state).firedEvents.includes('thu'), '');
  }
  {
    // time.expose에 weekday가 없어도 일정이 돈다 — 요일은 epoch에서 바로
    const e = clone(BOT); e.time.expose = ['date', 'clock', 'hour', 'minute'];
    const { s, st } = boot(e);
    ck('⑧ weekday 미노출: weekdayNow = 수', engine.weekdayNow(s, st.vars) === '수', String(engine.weekdayNow(s, st.vars)));
    ck('⑧ weekday 미노출: today_job = 수요일 칸', look(s, st)('today_job') === '우유', String(look(s, st)('today_job')));
    const a = engine.armFastForward(s, st, true);
    ck('⑧ weekday 미노출: 걸린다', a.armed === true, J(a.blocked));
    const send = sendOf(s, a.state);
    ck('⑧ weekday 미노출: 일요일까지 4일, 우유 20', J(send.state.meta.ffRan) === J({ days: 4, stop: 'settle', from: '수', to: '일' }) && send.state.vars.milk === 20,
      J([send.state.meta.ffRan, send.state.vars.milk]));
  }
  {
    // 몰아 쓰기 지침(guide)은 정산날까지 갔을 때만 — 도중에 서면 멈춘 날 아침 장면으로
    const c = boot(); c.st.vars.fuel = 2;
    const cs = sendOf(c.s, engine.armFastForward(c.s, c.st, true).state);
    ck('⑧ crisis 턴: 정산날 지침 없음, 금 아침 줄', !cs.promptBlock.includes(SETTLE_GUIDE) && cs.promptBlock.includes(PAUSE('금')), J(cs.promptBlock.split('\n').slice(-3)));
    const f = boot();
    const fs_ = sendOf(f.s, engine.armFastForward(f.s, f.st, true).state);
    ck('⑧ settle 턴: 정산날 지침 그대로, 멈춘 날 줄 없음', fs_.promptBlock.includes(SETTLE_GUIDE) && !fs_.promptBlock.includes(PAUSE('일')), '');
    const ev = clone(BOT); ev.rules = { events: [{ id: 'fri', when: 'weekday == "금"', once: true, notify: 'x', effects: [] }] };
    const e = boot(ev);
    const es = sendOf(e.s, engine.armFastForward(e.s, e.st, true).state);
    ck('⑧ event 턴: 정산날 지침 없음, 금 아침 줄', !es.promptBlock.includes(SETTLE_GUIDE) && es.promptBlock.includes(PAUSE('금')), J(ffLines(es.promptBlock)));
  }
  {
    // 하루보다 짧은 set 고정(잠 8시간) — 같은 요일을 또 닫지 않는다: 그 닫기는 되돌리고 stuck
    const P = clone(BOT); P.actions[0].effects = P.actions[0].effects.filter((x) => x.set !== 'skip_min');
    P.time.pins = [{ action: 'sleep', mode: 'set', min: 480, label: '잠 8시간' }];
    const { s, st } = boot(P, '2026-05-20 22:00');
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const L = look(s, send.state);
    ck('⑧ set 480분: 수 22:00 → 목 06:00 한 번 닫고 stuck, 풀림', J(send.state.meta.ffRan) === J({ days: 1, stop: 'stuck', from: '수', to: '목' }) && !send.state.meta.ff && L('hour') === 6,
      J([send.state.meta.ffRan, L('clock')]));
    ck('⑧ set 480분: 목요일은 정산 안 됨 (우유 = 수 몫 10, 연료 8)', send.state.vars.milk === 10 && send.state.vars.fuel === 8, J([send.state.vars.milk, send.state.vars.fuel]));
    ck('⑧ set 480분: 되돌린 닫기의 날 줄 없음 + stuck 줄', !send.promptBlock.split('\n').some((l) => l.startsWith('[목]')) && send.promptBlock.includes('[빨리 가기] 하루가 넘어가지 않아 멈췄다 (빨리 가기 풀림)'),
      J(send.promptBlock.split('\n')));
    ck('⑧ set 480분: 그 턴 시간 고정은 성공한 닫기의 것', send.state.meta.timePin && send.state.meta.timePin.min === 480, J(send.state.meta.timePin));
    const w = SC.require('validate').validateSchema(P).warnings;
    ck('⑧ set 고정이 하루보다 짧으면 검증 경고', w.some((x) => x.path.startsWith('$.schedule.fastForward') && /480/.test(x.msg)), J(w));
    const b2 = boot(P);
    const s2 = sendOf(b2.s, engine.armFastForward(b2.s, b2.st, true).state);
    ck('⑧ set 480분을 오후에 걸면 0일 stuck, 상태 그대로', J(s2.state.meta.ffRan) === J({ days: 0, stop: 'stuck', from: '수', to: '수' })
      && s2.state.vars.milk === 0 && s2.state.vars.fuel === 9 && look(b2.s, s2.state)('hour') === 15 && !s2.state.meta.timePin,
      J([s2.state.meta.ffRan, s2.state.vars.milk, s2.state.vars.fuel, s2.state.meta.timePin]));
  }
  {
    // 빨리 가기 턴엔 낱말 시간 고정(add)도 안 얹는다 — 몰아 쓴 서사의 낱말이 시계를 정산날 너머로 밀지 않게
    const P = clone(BOT); P.time.pins = [{ mentions: ['밭일'], mode: 'add', min: 180, label: '밭일' }, { mentions: ['밤샘'], mode: 'add', min: 600, label: '밤샘' }];
    const { s, st } = boot(P);
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const txt = '수요일 밭일, 목요일엔 밤샘으로 탱크를 고쳤다. 일요일 아침이 밝았다.';
    const out = outOf(s, send.state, 0, { pinText: txt, seenText: txt });
    ck('⑧ 빨리 가기 턴: 낱말 add가 시계를 안 민다', out.state.vars[time.EPOCH_KEY] === send.state.vars[time.EPOCH_KEY], String(out.state.vars[time.EPOCH_KEY] - send.state.vars[time.EPOCH_KEY]));
    const plain = sendOf(s, st);
    const out2 = outOf(s, plain.state, 0, { pinText: '밭일을 했다', seenText: '밭일을 했다' });
    ck('⑧ 평소 턴: 낱말 add는 그대로 (+180)', out2.state.vars[time.EPOCH_KEY] - plain.state.vars[time.EPOCH_KEY] === 180, String(out2.state.vars[time.EPOCH_KEY] - plain.state.vars[time.EPOCH_KEY]));
  }
  {
    // 멈춤 이름 · 보고 변수 (v1.29.1) — 식 원문이 프롬프트와 패널에 나가고, 장부용 변수가 여섯 칸을 채워 정작 볼 변화가 잘렸다
    {
      const L = clone(BOT);
      L.schedule.fastForward.stopLabel = '{fuel <= 0 ? "연료가 떨어졌다" : "지쳤다"}';
      L.schedule.fastForward.report = ['fuel', 'milk'];
      const lv = SC.require('validate').validateSchema(L);
      ck('⑨ stopLabel · report 검증 통과', lv.errors.length === 0, J(lv.errors));
      const st = engine.initState(L); st.meta.setupDone = true; st.vars.fuel = 2; st.vars.job_wed = '우유';
      const send = engine.sendPhase(L, engine.armFastForward(L, st, true).state, { rng: seededRng('lbl', 1, 's') });
      ck('⑨ 멈춤 줄이 이름으로 (식 원문 없음)', send.promptBlock.includes('멈췄다 — 연료가 떨어졌다 (빨리 가기 풀림)') && !send.promptBlock.includes('fuel <= 0'), send.promptBlock);
      ck('⑨ 날 줄은 고른 변수만 그 차례로', send.promptBlock.includes('[수] 우유 — 연료 -1 · 우유 +10'), send.promptBlock);
      st.vars.fuel = 0;
      const no = engine.armFastForward(L, st, true);
      ck('⑨ 못 거는 사유도 이름으로', !no.armed && /연료가 떨어졌다/.test(no.blocked) && !/fuel/.test(no.blocked), J(no.blocked));
      const plain = clone(L); plain.schedule.fastForward.stopLabel = '물자가 바닥났다';
      ck('⑨ 그냥 글도 된다', /물자가 바닥났다/.test(engine.armFastForward(plain, st, true).blocked || ''), '');
      const badL = clone(L); badL.schedule.fastForward.stopLabel = '{fuel ?? 0}'; badL.schedule.fastForward.report = ['없는변수'];
      const be = SC.require('validate').validateSchema(badL).errors.map((e) => e.path);
      ck('⑨ 깨진 식 · 없는 변수는 오류', be.some((x) => x.includes('stopLabel')) && be.some((x) => x.includes('report')), J(be));
      const w = SC.require('diagnose');
      const rep = J(w.diagnose ? w.diagnose(L) : w);
      ck('⑨ 진단이 요일 칸을 고정 변수로 안 잡는다 (패널이 바꾼다)', !/'job_(mon|tue|wed|thu|fri|sat)'[^"]*(바꾸는 곳이 하나도|안 변했습니다)/.test(rep), (rep.match(/'job_[a-z]+'[^"]{0,60}/) || [''])[0]);
    }
    // 실행 중에 던지는 식 — 전송이 죽지 않는다 (stopWhen → 걸 때 막고, 걸린 채면 crisis / 하루 닫기 when → gate)
    const B = clone(BOT); B.schedule.fastForward.stopWhen = 'fuel - today_job < 3';
    const { s, st } = boot(B);
    const a = engine.armFastForward(s, st, true);
    ck('⑧ 계산 안 되는 stopWhen은 걸 때 막고 사유', a.armed === false && /멈춤 조건/.test(a.blocked || ''), J(a.blocked));
    const forced = clone(st); forced.meta.ff = { at: forced.meta.turn };
    let send = null, err = null;
    try { send = sendOf(s, forced); } catch (x) { err = x.message; }
    ck('⑧ 계산 안 되는 stopWhen: 전송이 안 죽고 crisis, 풀림', !err && send.state.meta.ffRan.stop === 'crisis' && !send.state.meta.ff, err || J(send.state.meta.ffRan));
    const G = clone(BOT); G.actions[0].when = 'fuel - today_job > 0';
    const g = boot(G);
    let gs = null, gerr = null;
    try { gs = sendOf(g.s, engine.armFastForward(g.s, g.st, true).state); } catch (x) { gerr = x.message; }
    ck('⑧ 계산 안 되는 하루 닫기 when: 전송이 안 죽고 gate, 풀림', !gerr && gs.state.meta.ffRan.stop === 'gate' && !gs.state.meta.ff, gerr || J(gs.state.meta.ffRan));
  }
  {
    // 갈림길이 걸려 있으면 그 전송은 쉰다 — 고르고 나서 이어 간다
    const c = clone(BOT);
    c.rules = { events: [{ id: 'pick', when: 'fuel < 0', choices: [{ label: '가', effects: [] }, { label: '나', effects: [] }], effects: [] }] };
    const { s, st } = boot(c);
    st.meta.pendingChoice = { id: 'pick', turn: 0 };
    const armed = engine.armFastForward(s, st, true).state;
    const wait = sendOf(s, armed);
    ck('⑧ 갈림길 대기: 반복 안 돌고 걸린 채, 빨리 가기 줄 없음', !wait.state.meta.ffRan && !!wait.state.meta.ff && !ffLines(wait.promptBlock).length,
      J([wait.state.meta.ffRan, ffLines(wait.promptBlock)]));
    const picked = clone(armed); picked.meta.pendingChoicePick = 0;
    const go = sendOf(s, picked);
    ck('⑧ 고른 전송: 갈림길 집행 뒤 반복이 돈다 (일요일)', !!go.state.meta.ffRan && go.state.meta.ffRan.stop === 'settle' && !go.state.meta.pendingChoice,
      J([go.state.meta.ffRan, go.state.meta.pendingChoice]));
  }
  {
    // 멈춤 조건이 이미 참이면 못 건다 · 걸린 채 위기가 오면 하루를 닫기 전에 선다
    const { s, st } = boot(); st.vars.fuel = 0;
    const a = engine.armFastForward(s, st, true);
    ck('⑧ 멈춤 조건이 이미 참이면 못 건다 + 사유', a.armed === false && (a.blocked || '').includes('fuel <= 0'), J(a.blocked));
    const forced = clone(st); forced.meta.ff = { at: forced.meta.turn };
    const send = sendOf(s, forced);
    ck('⑧ 걸린 채 위기: 닫지 않고 0일 crisis, 풀림', J(send.state.meta.ffRan) === J({ days: 0, stop: 'crisis', from: '수', to: '수' }) && !send.state.meta.ff && send.state.vars.milk === 0,
      J([send.state.meta.ffRan, send.state.vars.milk]));
    ck('⑧ 0일 crisis 줄', send.promptBlock.includes('[빨리 가기] 멈췄다 — fuel <= 0 (빨리 가기 풀림)'), J(ffLines(send.promptBlock)));
  }
}

// ── ⑨ perTurn 봇 · 보조 원장 (실기 뒤 유저 요청 — 사소함 보류 둘을 고침) ──
if (sch && typeof engine.armFastForward === 'function') {
  const outOf = (s, st, i = 0, opts = {}) => engine.outputPhase(s, st, {}, {}, { rng: rngOf(i, 'o'), ...opts });
  // perTurn(1턴 = 1일) 봇 — 하루 닫기 액션에 시간 효과가 없다 (턴이 하루를 넘긴다)
  const perTurnBot = (events = null) => {
    const P = clone(BOT); P.time.advance = 'perTurn';
    P.actions[0].effects = P.actions[0].effects.filter((x) => x.set !== 'skip_min');
    if (events) P.rules = { events };
    return P;
  };
  {
    const { s, st } = boot(perTurnBot());
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    ck('⑨ perTurn: 반복이 날마다 하루씩 — 수 → 일 4일 (우유 20, 연료 5)',
      J(send.state.meta.ffRan) === J({ days: 4, stop: 'settle', from: '수', to: '일', ticks: 4 }) && send.state.vars.milk === 20 && send.state.vars.fuel === 5,
      J([send.state.meta.ffRan, send.state.vars.milk, send.state.vars.fuel]));
    const out = outOf(s, send.state);
    ck('⑨ perTurn: 빨리 가기 턴 출력은 하루를 더 얹지 않는다 (일요일 그대로)', out.state.vars[time.EPOCH_KEY] === send.state.vars[time.EPOCH_KEY],
      `${engine.weekdayNow(s, out.state.vars)} +${out.state.vars[time.EPOCH_KEY] - send.state.vars[time.EPOCH_KEY]}분`);
    const plain = outOf(s, sendOf(s, st).state);
    ck('⑨ perTurn: 평소 턴은 출력 단계가 하루를 넘긴다 (+1440)', plain.state.vars[time.EPOCH_KEY] - st.vars[time.EPOCH_KEY] === 1440,
      String(plain.state.vars[time.EPOCH_KEY] - st.vars[time.EPOCH_KEY]));
  }
  {
    // 검토 재현(t4) — 하루 닫기가 시각도 넘기는 perTurn 봇: 정산날에 닿은 뒤 출력이 월요일로 넘기지 않는다
    const P = clone(BOT); P.time.advance = 'perTurn';
    const { s, st } = boot(P);
    const send = sendOf(s, engine.armFastForward(s, st, true).state);
    const out = outOf(s, send.state);
    ck('⑨ perTurn + 시각 넘기는 닫기: 정산날에서 끝나고 출력 뒤에도 일요일', send.state.meta.ffRan.stop === 'settle' && engine.weekdayNow(s, out.state.vars) === '일',
      J([send.state.meta.ffRan, engine.weekdayNow(s, out.state.vars)]));
  }
  {
    // perTurn + [하루 마감] 버튼: 버튼이 닫은 오늘의 하루치는 반복이 내고(목부터), 출력은 안 얹는다 — 날마다 한 번씩만 정산
    const { s, st } = boot(perTurnBot());
    const both = engine.armFastForward(s, engine.toggleAction(s, st, 'sleep').state, true).state;
    const send = sendOf(s, both);
    const out = outOf(s, send.state);
    ck('⑨ perTurn + 버튼: 수(버튼)·목·금·토 한 번씩 정산, 출력 뒤에도 일요일',
      J(send.state.meta.ffRan) === J({ days: 3, stop: 'settle', from: '목', to: '일', ticks: 4 }) && send.state.vars.milk === 20 && send.state.vars.fuel === 5
        && engine.weekdayNow(s, out.state.vars) === '일',
      J([send.state.meta.ffRan, send.state.vars.milk, send.state.vars.fuel, engine.weekdayNow(s, out.state.vars)]));
  }
  {
    // perTurn + 사건 날: 멈춘 턴·사건 턴엔 출력이 하루를 안 넘긴다 — 사건 날(금)도 반복이 계획대로 닫는다
    const { s, st } = boot(perTurnBot([{ id: 'fri', when: 'weekday == "금"', once: true, notify: '[사건] 금요일 장날', effects: [] }]));
    const s1 = sendOf(s, engine.armFastForward(s, st, true).state);
    const o1 = outOf(s, s1.state);
    const s2 = sendOf(s, o1.state, 1);
    const o2 = outOf(s, s2.state, 1);
    const s3 = sendOf(s, o2.state, 2);
    ck('⑨ perTurn + 사건 날: 금에서 서고, 사건 턴에도 금, 그다음 금·토를 닫아 일요일 (우유 20)',
      J(s1.state.meta.ffRan) === J({ days: 2, stop: 'event', from: '수', to: '금', ticks: 2 }) && engine.weekdayNow(s, o1.state.vars) === '금'
        && !s2.state.meta.ffRan && engine.weekdayNow(s, o2.state.vars) === '금'
        && J(s3.state.meta.ffRan) === J({ days: 2, stop: 'settle', from: '금', to: '일', ticks: 2 }) && s3.state.vars.milk === 20,
      J([s1.state.meta.ffRan, engine.weekdayNow(s, o1.state.vars), s2.state.meta.ffRan, engine.weekdayNow(s, o2.state.vars), s3.state.meta.ffRan, s3.state.vars.milk]));
  }
  {
    // perTurn + 사건 턴에 보조가 day_passed — 대리 정산이 닫은 그날은 출력 틱으로 넘어간다(안 넘기면 다음 반복이 같은 날을 또 닫는다)
    const { s, st } = boot(perTurnBot([{ id: 'fri', when: 'weekday == "금"', once: true, notify: '[사건] 금요일 장날', effects: [] }]));
    const s1 = sendOf(s, engine.armFastForward(s, st, true).state);
    const o1 = outOf(s, s1.state);
    const s2 = sendOf(s, o1.state, 1);
    const o2 = outOf(s, s2.state, 1, { dayPassed: true });
    const s3 = sendOf(s, o2.state, 2);
    ck('⑨ perTurn + 사건 턴 day_passed: 금은 대리 정산 한 번, 토만 반복이 닫아 일요일 (우유 20, 연료 5)',
      o2.dayClosed === true && engine.weekdayNow(s, o2.state.vars) === '토'
        && J(s3.state.meta.ffRan) === J({ days: 1, stop: 'settle', from: '토', to: '일', ticks: 1 }) && s3.state.vars.milk === 20 && s3.state.vars.fuel === 5,
      J([o2.dayClosed, engine.weekdayNow(s, o2.state.vars), s3.state.meta.ffRan, s3.state.vars.milk, s3.state.vars.fuel]));
  }
  {
    // 보조 원장 — 빨리 가기가 닫은 날은 하나도 빠지지 않는다 (날마다 한 줄 + 흐른 시각 한 줄), 내부 이름이 안 샌다
    const A = clone(BOT); A.updater = { allow: [{ id: 'milk', maxGain: 50 }, { id: 'skip_min', maxGain: 720 }] };
    const auxOf = (s, st) => { const ap = engine.buildAuxPrompt(s, st, '서사', '유저 글', '', {}); return typeof ap === 'string' ? ap : JSON.stringify(ap); };
    const DAYS4 = ['- [빨리 가기 · 수] 우유 0 → 10 (+10) · 연료 9 → 8 (-1)', '- [빨리 가기 · 목] 연료 8 → 7 (-1)',
      '- [빨리 가기 · 금] 우유 10 → 20 (+10) · 연료 7 → 6 (-1)', '- [빨리 가기 · 토] 연료 6 → 5 (-1)'];
    const { s, st } = boot(A);
    const text = auxOf(s, sendOf(s, engine.armFastForward(s, st, true).state).state);
    const miss = DAYS4.filter((w) => !text.includes(w));
    ck('⑨ 보조 원장: 빨리 가기 나흘이 다 실린다 (수·목·금·토)', !miss.length, miss.join(' / '));
    ck('⑨ 보조 원장: 흐른 시각 한 줄 (수 15:00 → 일 07:00, 빨리 가기 4일)', text.includes('- 시각 2026-05-20 15:00 → 2026-05-24 07:00 (빨리 가기 4일'), '');
    ck('⑨ 보조 규칙: 내부 이름 fastForward가 안 보인다', !text.includes('fastForward'), '');
    ck('⑨ 보조 규칙: 날짜는 빨리 가기가 넘겼다는 줄', text.includes('빨리 가기로 넘겼다(수 → 일, 4일)'), '');
    // 앞 원장(상점·의뢰 등)이 꽉 차 있어도 빨리 가기 날은 다 남는다
    const full = clone(st); full.meta.lastChanges = Array.from({ length: 12 }, (_, i) => `상점: 물건 ${i}`);
    const t2 = auxOf(s, sendOf(s, engine.armFastForward(s, full, true).state).state);
    const miss2 = DAYS4.filter((w) => !t2.includes(w));
    ck('⑨ 보조 원장: 앞 원장이 꽉 차 있어도 빨리 가기 날은 다 남는다', !miss2.length, miss2.join(' / '));
    // 평소 턴 — 엔진이 적은 줄(- …)은 8줄 상한, 유저가 산 것은 하나도 안 빠진다 (v1.59.0: 빠진 만큼 보조가 또 셌다)
    const plain = clone(st); plain.meta.lastChanges = Array.from({ length: 12 }, (_, i) => `상점: 물건 ${i}`);
    const ps = sendOf(s, engine.toggleAction(s, plain, 'sleep').state);
    const own = ps.state.meta.lastChanges.filter((l) => l.startsWith('- ')); ck('⑨ 평소 턴 원장 — 엔진 줄은 8줄 상한, 산 것 열두 줄은 다 남는다', own.length <= 8 && ps.state.meta.lastChanges.length === own.length + 12, String(ps.state.meta.lastChanges.length));
  }
}

// ── ⑥ 게임 패널 소스 핀 (작업 6) ──
{
  const fnSeg = (name) => {
    const i = src.indexOf(`function ${name}(`);
    if (i < 0) return null;
    const from = i + `function ${name}(`.length;
    const j = src.slice(from).search(/\n {2}(async )?function /);
    return src.slice(i, j < 0 ? src.length : from + j);
  };
  const rs = fnSeg('renderSchedulePanel');
  const ff = fnSeg('onFastForwardClick');
  ck('⑥ renderSchedulePanel이 있다', !!rs, '');
  ck('⑥ onFastForwardClick이 있다', !!ff, '');
  const hostDialog = /Risuai\.alert|alertConfirm|[^.\w]confirm\(/;
  ck('⑥ 일정 패널·빨리 가기에 리수 알림창·confirm( 없음 (금지 #6)', !!rs && !!ff && !hostDialog.test(rs) && !hostDialog.test(ff), '');
  ck('⑥ 빨리 가기는 턴 진행 중(turnBusy)을 본다', !!ff && ff.includes('turnBusy'), '');
  ck('⑥ 유틸 버튼에 일정 (scheduleButtonSpec)', (fnSeg('utilButtonSpecs') || '').includes('scheduleButtonSpec') && (fnSeg('syncUtilButtons') || '').includes('utilButtonSpecs()'), '');
  ck("⑥ renderGamePanel에 'schedule' 갈래", /gameKind === 'schedule'/.test(fnSeg('renderGamePanel') || ''), '');

  // 패널을 실제로 돌려 본다 — 번들에서 일정 패널 구간을 떼어 가짜 DOM·가짜 세션으로 (test-featuremap의 makeDom과 같은 결)
  const a0 = src.indexOf('  function scheduleWeekdays()');
  const a1 = src.indexOf('  async function onFastForwardClick(');
  if (rs && ff && a0 > 0 && a1 > a0 && typeof engine.armFastForward === 'function') {
    const mkEl = (tag) => {
      const el = { tagName: String(tag).toUpperCase(), children: [], className: '', disabled: false, title: '', _text: '',
        classList: { add(...c) { for (const x of c) if (!el.className.split(' ').includes(x)) el.className = (el.className + ' ' + x).trim(); } },
        appendChild(c) { el.children.push(c); return c; }, append(...cs) { for (const c of cs) el.appendChild(c); },
        addEventListener() {}, click() { return el.onclick?.(); } };
      Object.defineProperty(el, 'textContent', { get() { return el._text + el.children.map((c) => c.textContent).join(''); }, set(v) { el._text = String(v); el.children = []; } });
      Object.defineProperty(el, 'innerHTML', { get: () => '', set() { el.children = []; el._text = ''; } });
      return el;
    };
    const doc = { createElement: mkEl };
    const all = (root, pred, out = []) => { for (const c of root.children) { if (pred(c)) out.push(c); all(c, pred, out); } return out; };
    const button = (root, text) => all(root, (e) => e.tagName === 'BUTTON' && e.textContent.includes(text))[0];
    const mount = (start) => {
      const { s, st } = boot(BOT, start);
      const session = { current: st };
      const hooks = { commits: [], persisted: 0 };
      const api = new Function('document', 'schema', 'session', 'engine', 'scheduleMod', 'timeMod', 'hooks',
        `let gameNotice = null; let scheduleView = { confirm: false }; let turnBusy = false; const TURN_BUSY_MSG = 'BUSY';
         const root = document.createElement('div');
         const renderGamePanel = () => renderSchedulePanel(root);
         const closeGamePanel = () => {};
         const commitPanelChanges = async (changes) => { Object.assign(session.current.vars, changes); hooks.commits.push(changes); renderGamePanel(); };
         const persistCurrent = async () => { hooks.persisted++; };
         const syncControls = async () => {};
         ${src.slice(a0, a1)}
         async ${ff}
         return { root, render: () => renderSchedulePanel(root), notice: () => gameNotice, busy: (b) => { turnBusy = b; } };`,
      )(doc, s, session, engine, sch, time, hooks);
      api.render();
      return { s, session, hooks, api };
    };
    const w = mount(null); // 수 15:00
    const rows = all(w.api.root, (e) => e.className.startsWith('scs-day'));
    ck('⑥ 패널: 요일 줄 7개(월~일), 수에 오늘 표시, 일에 정산날', rows.length === 7 && rows[2].textContent.includes('수 · 오늘') && rows[6].textContent.includes('🧾 정산날'), rows.map((r) => r.textContent).join(' | '));
    const monChips = all(rows[0], (e) => e.tagName === 'BUTTON');
    ck('⑥ 패널: 지난 월요일 칩은 잠김', monChips.length === 3 && monChips.every((c) => c.disabled && !c.onclick), '');
    await_(async () => {
      await all(rows[3], (e) => e.tagName === 'BUTTON' && e.textContent === '우유')[0].click();
      ck('⑥ 패널: 목요일 칩 고르기 → 변수·공지', w.session.current.vars.job_thu === '우유' && w.api.notice() === '✓ 목 — 우유' && w.hooks.commits.length === 1, J([w.session.current.vars.job_thu, w.api.notice()]));
      await button(w.api.root, '빨리 가기').click();
      ck('⑥ 패널: [빨리 가기] → 패널 안 경고 상자 (아직 안 걸림)', !!button(w.api.root, '건너뛰기') && w.api.root.textContent.includes('이번 주를 건너뜁니다') && !w.session.current.meta.ff, '');
      await button(w.api.root, '취소').click();
      ck('⑥ 패널: [취소] → 상자 닫힘, 안 걸림', !button(w.api.root, '건너뛰기') && !w.session.current.meta.ff, '');
      await button(w.api.root, '빨리 가기').click();
      await button(w.api.root, '건너뛰기').click();
      ck('⑥ 패널: [건너뛰기] → 걸림 + 저장 + 버튼 글이 바뀜', !!w.session.current.meta.ff && w.hooks.persisted >= 1 && !!button(w.api.root, '다음 입력에 정산날까지'), w.api.root.textContent);
      await button(w.api.root, '다음 입력에 정산날까지').click();
      ck('⑥ 패널: 걸린 채 누르면 바로 풀림', !w.session.current.meta.ff && w.api.notice() === '⏩ 빨리 가기를 풀었어요', w.api.notice());
      w.api.busy(true);
      await button(w.api.root, '빨리 가기').click();
      ck('⑥ 패널: 턴 진행 중이면 막고 알림', w.api.notice() === 'BUSY' && !button(w.api.root, '건너뛰기'), w.api.notice());
      const sat = mount('2026-05-23 10:00');
      const fb = button(sat.api.root, '빨리 가기');
      ck('⑥ 패널: 토요일엔 빨리 가기 버튼이 잠기고 사유가 보인다', fb && fb.disabled && sat.api.root.textContent.includes('빨리 가기를 쓸 수 없어요'), sat.api.root.textContent);
      // [건너뛰기]를 빠르게 두 번 — 저장을 기다리는 동안 남은 상자의 두 번째 클릭이 풀기로 읽히면 안 된다 (유저 요청으로 고침)
      const dbl = mount(null);
      await button(dbl.api.root, '빨리 가기').click();
      const go = button(dbl.api.root, '건너뛰기');
      await Promise.all([go.click(), go.click()]);
      ck('⑥ 패널: [건너뛰기] 두 번 → 걸린 채 (두 번째는 아무것도 안 한다)', !!dbl.session.current.meta.ff, dbl.api.notice());
    });
  }
}

// ── ⑦ 편집기 [달력] 탭 📅 주간 일정 카드 (작업 7) ──
if (sch) {
  const E = SC.require('editor');
  ck('⑦ TAB_SLICES.calendar에 schedule (탭별 JSON 왕복·번들 조각이 같이 싣는다)', (E.TAB_SLICES.calendar.keys || []).includes('schedule'), J(E.TAB_SLICES.calendar));
  // 실제 편집기를 가짜 DOM에 띄운다 (test-editortabs의 makeDom과 같은 결)
  const makeFullDom = () => {
    const mkEl = (tag) => {
      const el = {
        tagName: String(tag).toUpperCase(), nodeType: 1, children: [], childNodes: [], style: { cssText: '' }, dataset: {}, attrs: {}, _text: '',
        className: '', value: '', checked: false, open: false, disabled: false,
        classList: {
          add(...c) { for (const x of c) if (!el.className.split(' ').includes(x)) el.className = (el.className + ' ' + x).trim(); },
          remove(...c) { el.className = el.className.split(' ').filter((x) => !c.includes(x)).join(' '); },
          contains: (c) => el.className.split(' ').includes(c),
          toggle(c, on) { if (on === false || (on === undefined && el.classList.contains(c))) el.classList.remove(c); else el.classList.add(c); },
        },
        setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'open') el.open = true; if (k === 'disabled') el.disabled = true; },
        getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null), removeAttribute(k) { delete el.attrs[k]; },
        appendChild(c) { el.children.push(c); el.childNodes.push(c); c.parentNode = el; return c; },
        append(...cs) { for (const c of cs) el.appendChild(c); },
        insertBefore(c, ref) { const i = el.children.indexOf(ref); el.children.splice(i < 0 ? el.children.length : i, 0, c); el.childNodes = el.children; c.parentNode = el; return c; },
        removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); el.childNodes = el.children; } return c; },
        remove() { if (el.parentNode) el.parentNode.removeChild(el); },
        addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() { el.onclick?.({ preventDefault() {} }); },
        scrollIntoView() {}, getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 30, bottom: 30, right: 200 }),
        setPointerCapture() {}, releasePointerCapture() {},
        replaceChildren(...cs) { el.children = []; el.childNodes = []; for (const c of cs) el.appendChild(c); },
        prepend(...cs) { el.children.unshift(...cs); el.childNodes = el.children; },
        querySelector: () => null, querySelectorAll: () => [], closest: () => null, contains: () => false, cloneNode: () => mkEl(tag),
      };
      Object.defineProperty(el, 'textContent', {
        get() { return el._text + el.children.map((c) => c.textContent ?? '').join(''); },
        set(v) { el._text = String(v); el.children = []; el.childNodes = []; },
      });
      Object.defineProperty(el, 'innerHTML', { get: () => el._html ?? '', set(v) { el._html = String(v); el.children = []; el.childNodes = []; } });
      Object.defineProperty(el, 'firstChild', { get: () => el.children[0] ?? null });
      Object.defineProperty(el, 'lastChild', { get: () => el.children[el.children.length - 1] ?? null });
      return el;
    };
    const doc = { createElement: mkEl, createElementNS: (_ns, tag) => mkEl(tag),
      createTextNode: (t) => { const n = mkEl('#text'); n.nodeType = 3; n._text = String(t); return n; },
      createDocumentFragment: () => mkEl('#frag'), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
      addEventListener() {}, removeEventListener() {} };
    doc.body = mkEl('body'); doc.head = mkEl('head'); doc.documentElement = mkEl('html');
    return doc;
  };
  const findAll = (root, pred, out = []) => { for (const c of root.children || []) { if (pred(c)) out.push(c); findAll(c, pred, out); } return out; };
  global.document = makeFullDom();
  global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => f(), setTimeout, clearTimeout };
  global.navigator = { clipboard: { writeText: async () => {} } };
  const openCalendar = (schema) => {
    const c = document.createElement('div');
    const ed = E.createSchemaEditor(c, clone(schema), { onChange: () => {} });
    const openLower = () => { for (const d of findAll(c, (e) => e.tagName === 'DETAILS' && e.className.includes('sce-lower'))) d.open = true; };
    openLower();
    findAll(c, (e) => e.tagName === 'BUTTON' && e.className.includes('sce-tab') && (e.textContent || '').includes('달력'))[0].onclick({ preventDefault() {} });
    openLower();
    return { c, ed };
  };
  const fieldOf = (c, label, tag) => {
    const lab = findAll(c, (e) => e.tagName === 'LABEL' && e.children[0] && e.children[0].textContent === label)[0];
    return lab ? findAll(lab, (e) => e.tagName === tag)[0] : null;
  };
  const setSel = (c, label, v) => { const s = fieldOf(c, label, 'SELECT'); s.value = v; s.onchange(); };
  try {
    const { c, ed } = openCalendar(BOT);
    ck('⑦ 달력이 없어도 [달력] 탭에 주간 일정 카드', c.textContent.includes('주간 일정') && fieldOf(c, '월 칸', 'SELECT')?.value === 'job_mon', '');
    ck('⑦ 정산날 칸은 요일 칸 목록에 없다', !fieldOf(c, '일 칸', 'SELECT') && fieldOf(c, '정산날', 'SELECT')?.value === '일', '');
    setSel(c, '월 칸', '');
    ck('⑦ 요일 칸을 "칸 없음"으로 → days에서 빠진다', !('월' in ed.getSchema().schedule.days), J(ed.getSchema().schedule.days));
    setSel(c, '⏩ 빨리 가기', '');
    ck('⑦ 빨리 가기 끄기 → fastForward 없음', !ed.getSchema().schedule.fastForward, '');
    setSel(c, '⏩ 빨리 가기', 'on');
    ck('⑦ 빨리 가기 켜기 → 기본 요일 월~금 (정산날·전날 뺌)', J(ed.getSchema().schedule.fastForward?.days) === J(['월', '화', '수', '목', '금']), J(ed.getSchema().schedule.fastForward));
    const wed = findAll(c, (e) => e.tagName === 'LABEL' && e.className.includes('sce-chip') && e.textContent === '수')[0];
    const cb = wed && findAll(wed, (e) => e.tagName === 'INPUT')[0];
    if (cb) { cb.checked = false; cb.onchange(); }
    ck('⑦ 빨리 가기 요일 체크 해제 → 그 요일만 빠진다', J(ed.getSchema().schedule.fastForward?.days) === J(['월', '화', '목', '금']), J(ed.getSchema().schedule.fastForward));
    setSel(c, '정산날', '토');
    ck('⑦ 정산날을 토로 → 토요일 칸은 비운다', ed.getSchema().schedule.settleDay === '토' && !('토' in ed.getSchema().schedule.days), J(ed.getSchema().schedule));
    const none = clone(BOT); delete none.schedule;
    const n = openCalendar(none);
    const make = findAll(n.c, (e) => e.tagName === 'BUTTON' && e.textContent === '주간 일정 만들기')[0];
    if (make) make.onclick({ preventDefault() {} });
    ck('⑦ [주간 일정 만들기] → 정산날 = 마지막 요일, 칸 없음', J(n.ed.getSchema().schedule) === J({ days: {}, settleDay: '일' }), J(n.ed.getSchema().schedule));
    // 남은 칸 정리 — 요일 이름을 바꾼 뒤 남은 옛 키·JSON으로 들어온 정산날 칸·빨리 가기 요일의 옛 이름을 카드에서 지운다 (유저 요청으로 고침)
    const stale = clone(BOT);
    stale.schedule = { days: { ...DAYS, Mon: 'job_mon', 일: 'job_sat' }, settleDay: '일', fastForward: { days: ['월', 'Tue', '일'] } };
    const sc = openCalendar(stale);
    const staleBtns = findAll(sc.c, (e) => e.tagName === 'BUTTON' && (e.className || '').includes('sce-sched-stale'));
    ck('⑦ 남은 칸 넷이 카드에 보인다 (옛 키 Mon·정산날 칸 일·빨리 가기 Tue·일)', staleBtns.length === 4, staleBtns.map((b) => b.textContent).join(' / '));
    for (const b of staleBtns) b.onclick({ preventDefault() {} });
    const after = sc.ed.getSchema().schedule;
    ck('⑦ 남은 칸 지우기 → 요일 칸·빨리 가기 요일에서 빠진다', !('Mon' in after.days) && !('일' in after.days) && J(after.fastForward.days) === J(['월']) && after.days.월 === 'job_mon',
      J(after));
    // 그리기만 해서는 스키마를 고치지 않는다 — days가 없으면 칸을 고를 때 생긴다
    const bare = clone(BOT); bare.schedule = { settleDay: '일' };
    const bc = openCalendar(bare);
    ck('⑦ 카드를 그리기만 해서는 스키마가 안 바뀐다 (days 없음 그대로)', !('days' in bc.ed.getSchema().schedule), J(bc.ed.getSchema().schedule));
    setSel(bc.c, '월 칸', 'job_mon');
    ck('⑦ 칸을 고르면 그때 days가 생긴다', J(bc.ed.getSchema().schedule.days) === J({ 월: 'job_mon' }), J(bc.ed.getSchema().schedule));
    // 사람별 배정(crew v1.30.0) 봇 — 요일 칸을 그리지 않고 안내만, 스키마는 그대로
    const cr = clone(BOT); cr.schedule = { settleDay: '일', crew: [{ id: 'a', label: '아즈키', job: 'job_mon', rest: 'job_tue' }], restDays: { 휴식: [], 우유: ['목'], 꿀: ['수'] } };
    const cc = openCalendar(cr);
    ck('⑦ 사람별 배정 봇 — 요일 칸 없이 사람 줄이 보이고(v1.53.0부터 여기서 고친다) 스키마는 그대로', !fieldOf(cc.c, '월 칸', 'SELECT') && cc.c.textContent.includes('1. 아즈키') && J(cc.ed.getSchema().schedule) === J(cr.schedule), J(cc.ed.getSchema().schedule));
  } catch (e) {
    ck('⑦ 편집기 카드가 예외 없이 돈다', false, e.stack || String(e));
  }
}

// ── ⑤ 검증 배선 (작업 2) ──
if (sch) {
  const V = SC.require('validate');
  const v = V.validateSchema(BOT);
  ck('⑤ 픽스처 봇 검증 통과 (today_job을 효과 식·템플릿에서 씀)', v.ok && v.warnings.length === 0, J([v.errors, v.warnings]));
  ck("⑤ activeSections에 '일정'", V.activeSections(BOT).includes('일정'), J(V.activeSections(BOT)));
  const b1 = clone(BOT); b1.schedule.days.월 = 'nope';
  const e1 = V.validateSchema(b1).errors;
  ck('⑤ 일정 오류가 $.schedule 경로로 나온다', e1.some((e) => e.path.startsWith('$.schedule')), J(e1));
  const b2 = clone(BOT); delete b2.schedule;
  const e2 = V.validateSchema(b2).errors;
  ck('⑤ 일정이 없으면 today_job은 모르는 이름 (템플릿 오류)', e2.some((e) => e.path === '$.promptState.template' && e.msg.includes('today_job')), J(e2));
  const b3 = clone(BOT); b3.vars.push({ id: 'today_job', label: '가린 이름', type: 'text', init: '' });
  const w3 = V.validateSchema(b3).warnings;
  ck('⑤ today_job 이름의 변수 → 겹침 경고', w3.some((w) => w.path === '$.schedule' && w.msg.includes('today_job')), J(w3));
  const b4 = clone(BOT); b4.updater = { allow: [{ id: 'job_wed', maxDelta: 0 }] };
  const w4 = V.validateSchema(b4).warnings;
  ck('⑤ 요일 칸 변수를 보조가 고칠 수 있음 → 경고', w4.some((w) => w.path.startsWith('$.schedule.days')), J(w4));
  const T = SC.require('templates').TEMPLATES;
  const noisy = Object.entries(T).filter(([, t]) => {
    const r = V.validateSchema(t.schema);
    return [...r.errors, ...r.warnings].some((x) => /schedule|today_job/.test(x.path + x.msg));
  }).map(([k]) => k);
  ck('⑤ 내장 템플릿 16종: 일정 관련 오류·경고 없음', Object.keys(T).length === 16 && !noisy.length, noisy.join(', '));
  ck("⑤ patch 힌트: schedule → '[달력] 탭'", SC.require('patch').UNSUPPORTED_HINT.schedule === '[달력] 탭', String(SC.require('patch').UNSUPPORTED_HINT.schedule));
  const seg = src.slice(src.indexOf('const areaLabel = (path)'));
  const areaBody = seg.slice(0, seg.indexOf("return '작업본';"));
  ck("⑤ 편집기 areaLabel: $.schedule → '달력'", /startsWith\('\$\.schedule'\)\) return '달력'/.test(areaBody), '');
}

Promise.all(ASYNC).then(() => {
  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
});
