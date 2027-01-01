// 주간 일정 — 게임 패널 (v1.28.0). 요일 칸(enum 변수)으로 짜는 한 주 계획과 ⏩ 빨리 가기.
//
// 원칙: **새 저장소를 만들지 않는다** — 요일 칸 = 평범한 enum 변수 (편성표 슬롯과 같은 계약:
// 값 목록 = 고를 일, 제작자가 확정, AI는 명사를 못 만든다). 그래서 상태창 `{job_mon}`·조건식·지시문이 그대로 읽는다.
// 오늘 칸은 엔진이 makeLookup에서 `today_job`으로 노출한다 — 여기는 요일 이름을 받아 값만 고른다.
// 빨리 가기의 반복(하루 닫기 액션을 날마다 돌리기·사건 날 미리 보기)은 엔진 몫이고, 여기는 설정·검증·판정·글만.
// require 없음(순수). 설계: docs/design-바이오로이드-타이쿤.md §5 · 계획: docs/plans/2026-12-21-주간-일정.md

const SCHEDULE_DEFAULTS = Object.freeze({ label: '이번 주 일정', icon: '📅' });
const FF_DEFAULTS = Object.freeze({
  label: '빨리 가기',
  confirm: '이번 주를 건너뜁니다 — 남은 날은 계획대로 흘러가고 정산날에 멈춰요.',
  guide: '지나간 날들을 짧게 몰아 쓰고, 정산날 아침 장면에서 멈춰라.',
});
const FF_MAX_DAYS = 7;   // 빨리 가기 한 번에 닫는 날 상한 (안전판 — 정산날까지는 많아야 6일)
const DELTA_MAX = 6;     // 보고 줄 하나에 싣는 변화 수

const CREW_MAX = 36;     // 사람별 배정 — 패널에 줄로 서는 수

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const str = (x, d) => (typeof x === 'string' && x.trim() ? x : d);

/** 일정 설정 — 없거나 객체가 아니면 null, 나머지는 기본값을 채운 사본 */
function scheduleConfig(schema) {
  const s = schema?.schedule;
  if (!isObj(s)) return null;
  let ff = null;
  if (isObj(s.fastForward)) {
    const f = s.fastForward;
    ff = {
      label: str(f.label, FF_DEFAULTS.label),
      days: Array.isArray(f.days) ? f.days.map(String) : [],
      confirm: str(f.confirm, FF_DEFAULTS.confirm),
      stopWhen: typeof f.stopWhen === 'string' && f.stopWhen.trim() ? f.stopWhen : null,
      stopLabel: str(f.stopLabel, null),                                                   // 멈춘 까닭을 사람 말로 (v1.29.1)
      report: Array.isArray(f.report) && f.report.length ? f.report.map(String) : null,    // 날 줄에 실을 변수 (v1.29.1)
      guide: str(f.guide, FF_DEFAULTS.guide),
    };
  }
  return {
    label: str(s.label, SCHEDULE_DEFAULTS.label),
    icon: str(s.icon, SCHEDULE_DEFAULTS.icon),
    days: isObj(s.days) ? { ...s.days } : {},
    settleDay: typeof s.settleDay === 'string' && s.settleDay ? s.settleDay : null,
    // 사람별 배정 (v1.30.0) — 요일 칸(days) 대신. 사람마다 담당 하나 + 쉬는 날 수, 쉬는 요일은 restDays가 정한다
    crew: Array.isArray(s.crew) ? s.crew.filter((m) => isObj(m) && typeof m.id === 'string' && m.id) : null,
    restDays: isObj(s.restDays) ? s.restDays : {},
    restWord: str(s.restWord, '휴식'),
    off: str(s.off, null),   // 이 식이 참인 날은 다 같이 쉰다 — 명절 (v1.65.0). 정산날은 그대로
    dayInfo: isObj(s.dayInfo) ? { ...s.dayInfo } : {},   // 배정 화면 맨 위의 요일 글 — 그날 요리 · 명절 (v1.78.0)
    ff,
  };
}

/**
 * 검증 — 경로 `$.schedule…`. weekdays가 없으면(시간 체계 없음) 그 하나만 오류.
 * exprIds·checkExpr는 validate.js의 것을 받는다 (checkExpr(src, path, knownIds, err, { allowRand })).
 */
function validateSchedule(schema, { weekdays, varsById, hasDayClose, dayClosePins, allowIds, exprIds, err, warn, checkExpr }) {
  const s = schema?.schedule;
  if (s === undefined) return;
  const P = '$.schedule';
  if (!isObj(s)) { err(P, '일정(schedule)은 객체여야 해요'); return; }
  if (!Array.isArray(weekdays) || !weekdays.length) { err(P, '일정은 시간 체계(time)가 있어야 해요 — 요일로 오늘 칸을 고른다'); return; }
  const wd = new Set(weekdays);

  const hasCrew = s.crew !== undefined;
  if (s.off != null) { if (typeof s.off !== 'string' || !s.off.trim()) err(`${P}.off`, '다 같이 쉬는 날(off)은 조건식이에요'); else checkExpr(s.off, `${P}.off`, exprIds, err, { allowRand: false }); if (!hasCrew) warn(`${P}.off`, 'off는 사람별 배정(crew)에서만 읽어요'); }
  if (hasCrew) {
    if (s.days !== undefined) err(`${P}.days`, '요일 칸(days)과 사람별 배정(crew)은 하나만 써요');
    validateCrew(s, { wd, varsById, allowIds, exprIds, err, warn, checkExpr });
  } else if (!isObj(s.days) || !Object.keys(s.days).length) {
    err(`${P}.days`, '요일 칸이 하나도 없어요 — { "월": "변수 id" } 꼴');
  } else {
    const seen = new Map();
    for (const [day, vid] of Object.entries(s.days)) {
      const p = `${P}.days.${day}`;
      if (!wd.has(day)) { err(p, `'${day}'는 요일 이름이 아니에요 (${weekdays.join('·')})`); continue; }
      const v = varsById?.[vid];
      if (!v) { err(p, `없는 변수 '${vid}'`); continue; }
      if (v.type !== 'enum') { err(p, `'${vid}'는 enum 변수여야 해요 — 값 목록이 고를 일이다`); continue; }
      if (seen.has(vid)) { err(p, `'${vid}'를 '${seen.get(vid)}'에도 썼어요 — 요일마다 다른 변수`); continue; }
      seen.set(vid, day);
      if (allowIds && allowIds.has(vid)) warn(p, `'${vid}'를 보조가 고칠 수 있어요(updater.allow) — 일정은 패널에서 정하는 것`);
    }
  }

  const settle = s.settleDay;
  let settleOk = false;
  if (settle !== undefined && settle !== null) {
    if (typeof settle !== 'string' || !wd.has(settle)) {
      err(`${P}.settleDay`, `정산날 '${settle}'는 요일 이름이 아니에요`);
    } else {
      settleOk = true;
      if (isObj(s.days) && Object.prototype.hasOwnProperty.call(s.days, settle)) {
        err(`${P}.days.${settle}`, `정산날(${settle})엔 칸을 두지 않아요 — 정산하는 날이다`);
      }
    }
  }

  if (s.fastForward !== undefined) {
    const f = s.fastForward;
    const FP = `${P}.fastForward`;
    if (!isObj(f)) { err(FP, '빨리 가기(fastForward)는 객체여야 해요'); return; }
    if (settle == null) err(FP, '빨리 가기는 정산날(settleDay)이 있어야 해요 — 거기까지 간다');
    if (!hasDayClose) err(FP, '빨리 가기는 하루 닫기 액션(actions[].dayClose)이 있어야 해요 — 날마다 그 정산을 돌린다');
    if (!Array.isArray(f.days) || !f.days.length) {
      err(`${FP}.days`, '빨리 가기를 쓸 요일이 없어요');
    } else {
      for (const d of f.days) {
        if (!wd.has(d)) err(`${FP}.days`, `'${d}'는 요일 이름이 아니에요`);
        else if (settleOk && d === settle) err(`${FP}.days`, `정산날(${settle})엔 빨리 가기가 뜻이 없어요`);
      }
      if (settleOk) {
        const before = weekdays[(weekdays.indexOf(settle) + weekdays.length - 1) % weekdays.length];
        if (f.days.includes(before)) warn(`${FP}.days`, `정산날 전날(${before})엔 건너뛸 날이 하루뿐이에요 — 빼도 된다`);
      }
    }
    if (f.stopWhen != null) checkExpr(f.stopWhen, `${FP}.stopWhen`, exprIds, err, { allowRand: false });
    if (f.stopLabel != null) {
      if (typeof f.stopLabel !== 'string') err(`${FP}.stopLabel`, '멈춤 이름(stopLabel)은 글이어야 해요');
      else for (const m of f.stopLabel.matchAll(/\{([^{}]+)\}/g)) checkExpr(m[1], `${FP}.stopLabel`, exprIds, err, { allowRand: false });
    }
    if (f.report != null) {
      if (!Array.isArray(f.report)) err(`${FP}.report`, '보고 변수(report)는 변수 id 배열이어야 해요');
      else for (const id of f.report) {
        const v = varsById?.[id];
        if (!v) err(`${FP}.report`, `없는 변수 '${id}'`);
        else if (v.type !== 'int' && v.type !== 'float') warn(`${FP}.report`, `'${id}'는 숫자가 아니라 날 줄에 안 나와요`);
      }
    }
    // set 고정의 min은 "흐를 분"이다 — 하루(1440분)보다 짧으면 낮에 시작한 닫기가 같은 요일에 머문다
    for (const p of dayClosePins || []) {
      if (p && p.mode === 'set' && Number(p.min) < 1440) {
        warn(FP, `하루 닫기의 시간 고정(set ${p.min}분)이 하루(1440분)보다 짧아요 — 빨리 가기는 요일이 안 넘어간 닫기를 되돌리고 멈춥니다. 이튿날 아침까지 가는 skip_min 식을 권해요`);
      }
    }
  }
}

/** 사람별 배정 검증 (v1.30.0) */
function validateCrew(s, { wd, varsById, allowIds, exprIds, err, warn, checkExpr }) {
  const C = '$.schedule.crew';
  if (!Array.isArray(s.crew) || !s.crew.length) { err(C, 'crew는 사람 줄이 하나 이상인 배열이어야 해요 — [{ id, label, job, rest }]'); return; }
  if (s.crew.length > CREW_MAX) err(C, `사람 줄은 ${CREW_MAX}개까지예요 (지금 ${s.crew.length}개)`);
  const rd = isObj(s.restDays) ? s.restDays : {};
  if (s.restDays !== undefined && !isObj(s.restDays)) err('$.schedule.restDays', '쉬는 요일은 { "2일": ["수", "토"] } 꼴이어야 해요');
  for (const [k, days] of Object.entries(rd)) {
    const p = `$.schedule.restDays.${k}`;
    if (!Array.isArray(days)) { err(p, '쉬는 요일은 요일 이름 배열이어야 해요'); continue; }
    for (const d of days) {
      if (!wd.has(d)) err(p, `'${d}'는 요일 이름이 아니에요`);
      else if (d === s.settleDay) err(p, `정산날(${d})은 원래 쉬는 날이라 넣지 않아요`);
    }
  }
  if (s.dayInfo !== undefined) {
    if (!isObj(s.dayInfo)) err('$.schedule.dayInfo', '요일 글은 { "월": "글" } 꼴이어야 해요');
    else for (const [d, text] of Object.entries(s.dayInfo)) {
      const p = `$.schedule.dayInfo.${d}`;
      if (!wd.has(d)) err(p, `'${d}'는 요일 이름이 아니에요`);
      else if (d === s.settleDay) warn(p, `정산날(${d})은 배정 화면에 안 나와요`);
      if (typeof text !== 'string') err(p, '요일 글은 글이어야 해요');
      else for (const x of text.matchAll(/\{([^{}]+)\}/g)) checkExpr(x[1], p, exprIds, err, { allowRand: false });
    }
  }
  const word = str(s.restWord, '휴식'), workdays = [...wd].filter((d) => d !== s.settleDay).length;
  const ids = new Set(), used = new Map();
  s.crew.forEach((m, i) => {
    const p = `${C}[${i}]`;
    if (!isObj(m)) { err(p, '사람 줄은 객체여야 해요 — { id, label, job, rest }'); return; }
    if (typeof m.id !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(m.id)) err(`${p}.id`, '영문 식별자여야 해요 — 조건식이 today_<id>로 읽는다');
    else if (m.id === 'job') err(`${p}.id`, "'job'은 못 써요 — today_job과 겹친다");
    else if (ids.has(m.id)) err(`${p}.id`, `id '${m.id}'가 겹쳐요`);
    else ids.add(m.id);
    if (typeof m.label !== 'string' || !m.label.trim()) err(`${p}.label`, '이름(label)이 필요해요');
    for (const key of ['job', 'rest']) {
      const vid = m[key], v = varsById?.[vid];
      if (key === 'rest' && vid === undefined) continue;   // 쉬는 날 칸 없이도 된다
      if (!v) { err(`${p}.${key}`, `없는 변수 '${vid}'`); continue; }
      if (v.type !== 'enum') { err(`${p}.${key}`, `'${vid}'는 enum 변수여야 해요`); continue; }
      if (used.has(vid)) err(`${p}.${key}`, `'${vid}'를 ${used.get(vid)}에서도 썼어요 — 칸마다 다른 변수`);
      used.set(vid, `${m.label || m.id}`);
      if (allowIds && allowIds.has(vid)) warn(`${p}.${key}`, `'${vid}'를 보조가 고칠 수 있어요(updater.allow) — 배정은 패널에서 정하는 것`);
      if (key === 'rest') for (const x of v.enum || []) if (!Object.prototype.hasOwnProperty.call(rd, x)) err(`${p}.rest`, `쉬는 날 값 '${x}'의 요일이 restDays에 없어요`);
      if (key === 'job' && (v.enum || []).includes(word)) warn(`${p}.job`, `담당 값 '${word}'이 쉬는 날 글(restWord)과 같아요 — 둘을 못 가린다`);
    }
    if (m.week !== undefined) {   // 요일마다 바꾼 일 (v1.78.0)
      const v = varsById?.[m.week];
      if (!v) err(`${p}.week`, `없는 변수 '${m.week}'`);
      else if (v.type !== 'list') err(`${p}.week`, `'${m.week}'는 list 변수여야 해요 — "수:꿀"처럼 바꾼 날만 담긴다`);
      else {
        if (used.has(m.week)) err(`${p}.week`, `'${m.week}'를 ${used.get(m.week)}에서도 썼어요 — 칸마다 다른 변수`);
        used.set(m.week, `${m.label || m.id}`);
        if (v.maxItems != null && v.maxItems < workdays) warn(`${p}.week`, `'${m.week}'의 maxItems(${v.maxItems})가 일하는 요일 수(${workdays})보다 작아요 — 넘친 날이 사라진다`);
        if (allowIds && allowIds.has(m.week)) warn(`${p}.week`, `'${m.week}'를 보조가 고칠 수 있어요(updater.allow) — 배정은 패널에서 정하는 것`);
      }
    }
    if (m.when != null) checkExpr(m.when, `${p}.when`, exprIds, err, { allowRand: false });
    if (m.info != null) {
      if (typeof m.info !== 'string') err(`${p}.info`, '상태 글(info)은 글이어야 해요');
      else for (const x of m.info.matchAll(/\{([^{}]+)\}/g)) checkExpr(x[1], `${p}.info`, exprIds, err, { allowRand: false });
    }
    if (typeof m.id === 'string' && varsById?.[`today_${m.id}`]) warn(p, `'today_${m.id}'라는 변수가 이미 있어요 — 그 사람의 오늘 일이 가려진다`);
  });
}

/** 요일마다 바꾼 일 (v1.78.0) — "수:꿀"들이 담긴 목록을 { 수: '꿀' }로. 안 적은 날은 담당과 쉬는 날을 따른다 */
function weekPlan(m, vars) {
  const list = m?.week ? vars?.[m.week] : null;
  return Object.fromEntries((Array.isArray(list) ? list : []).map((x) => { const s = String(x), i = s.indexOf(':'); return i > 0 ? [s.slice(0, i), s.slice(i + 1)] : null; }).filter(Boolean));
}

/** 한 사람이 그 요일에 하는 일 — 정산날이면 '', 쉬는 요일이면 쉬는 날 글. jobs = 지금 있는 일들(판이 바뀌어 없어진 일은 못 본 척). 있는 사람인지(when)는 부르는 쪽(엔진)이 본다 */
function crewJob(cfg, m, vars, weekdayName, jobs = null) {
  if (!cfg || !m || weekdayName == null || weekdayName === cfg.settleDay) return '';
  const own = weekPlan(m, vars)[weekdayName];
  if (own && (own === cfg.restWord || !jobs || jobs.includes(own))) return own;
  const off = cfg.restDays[String(vars?.[m.rest])];
  if (Array.isArray(off) && off.includes(weekdayName)) return cfg.restWord;
  const v = vars?.[m.job];
  return v == null ? '' : String(v);
}

/** 이은 글 — "아즈키 우유 · 카나타 휴식". 일이 없는 사람은 뺀다 */
function crewLine(list) { return list.filter((x) => x.job).map((x) => `${x.label} ${x.job}`).join(' · '); }

/** 일하는 요일 — 정산날 다음 날부터. jobs_1 · jobs_2 …의 차례이기도 하다 */
function workDays(cfg, weekdays) {
  return [...(weekdays || [])].filter((d) => d !== cfg?.settleDay).sort((a, b) => weekPos(weekdays, cfg?.settleDay, a) - weekPos(weekdays, cfg?.settleDay, b));
}

/** 배정 고르기 — 바뀔 변수만. 편성표와 달리 같은 일을 여럿이 맡을 수 있다 (남의 칸을 안 비운다). kind 'day' = 그 요일만(value가 없으면 담당대로), 'clear' = 요일마다 바꾼 것을 모두 지운다 */
function applyCrewPick(cfg, varsById, vars, id, kind, value, day = null, weekdays = null) {
  const m = (cfg?.crew || []).find((x) => x.id === id);
  if (!m) return { error: '배정할 사람이 없어요' };
  if (kind === 'day' || kind === 'clear') {
    if (!m.week || varsById?.[m.week]?.type !== 'list') return { error: '요일마다 정할 수 있는 사람이 아니에요' };
    if (kind === 'clear') return { changes: { [m.week]: [] } };
    if (!day || day === cfg.settleDay || (weekdays && !weekdays.includes(day))) return { error: `${day}은 정할 수 있는 요일이 아니에요` };
    if (value != null && value !== cfg.restWord && !(varsById?.[m.job]?.enum || []).includes(value)) return { error: `'${value}'는 고를 수 없어요` };
    const plan = weekPlan(m, vars);
    if (value == null) delete plan[day]; else plan[day] = value;
    return { changes: { [m.week]: Object.entries(plan).map(([d, x]) => `${d}:${x}`) } };
  }
  const vid = kind === 'job' || kind === 'rest' ? m[kind] : null;
  const v = vid ? varsById?.[vid] : null;
  if (!v || v.type !== 'enum' || !Array.isArray(v.enum)) return { error: '고를 수 있는 칸이 아니에요' };
  if (!v.enum.includes(value)) return { error: `'${value}'는 고를 수 없어요` };
  return { changes: { [vid]: value } };
}

/** 오늘 칸 값 — 칸 없는 요일·정산날이면 '' */
function todayJob(cfg, vars, weekdayName) {
  if (!cfg || weekdayName == null || weekdayName === cfg.settleDay) return '';
  const vid = cfg.days[weekdayName];
  if (!vid) return '';
  const v = vars?.[vid];
  return v == null ? '' : String(v);
}

/** 주 안 위치 — 정산날 다음 날 0 … 정산날 6. 정산날이 없으면 weekdays 순서 그대로. 모르는 이름은 -1 */
function weekPos(weekdays, settleDay, name) {
  const n = weekdays.length;
  const i = weekdays.indexOf(name);
  if (i < 0) return -1;
  const s = settleDay != null ? weekdays.indexOf(settleDay) : -1;
  return s < 0 ? i : (i - s - 1 + n) % n;
}

/** 이번 주에 이미 지난 요일인가 — 정산날엔 다음 주를 짜므로 지난 칸이 없다 */
function isPastDay(weekdays, settleDay, day, today) {
  if (settleDay != null && today === settleDay) return false;
  const a = weekPos(weekdays, settleDay, day);
  const b = weekPos(weekdays, settleDay, today);
  return a >= 0 && b >= 0 && a < b;
}

/** 오늘 빨리 가기를 걸 수 있나 — 엔진 걸기·패널 버튼이 같이 쓴다 */
function canFastForward(cfg, today) {
  if (!cfg || !cfg.ff) return { ok: false, reason: '빨리 가기가 없어요' };
  if (!cfg.settleDay) return { ok: false, reason: '정산날이 없어요' };
  if (today === cfg.settleDay || !cfg.ff.days.includes(today)) return { ok: false, reason: `오늘(${today})은 빨리 가기를 쓸 수 없어요` };
  return { ok: true };
}

/** 칩 고르기 — 바뀔 변수만 돌려준다 (적용은 호스트 — 편성표와 같은 계약) */
function applySchedulePick(cfg, varsById, vars, day, value, today, weekdays) {
  if (!cfg) return { error: '일정이 없어요' };
  const vid = day === cfg.settleDay ? null : cfg.days[day];
  if (!vid) return { error: `${day}엔 칸이 없어요` };
  const v = varsById?.[vid];
  if (!v || v.type !== 'enum' || !Array.isArray(v.enum)) return { error: `'${vid}'는 고를 수 있는 칸이 아니에요` };
  if (!v.enum.includes(value)) return { error: `'${value}'는 고를 수 없는 일이에요` };
  if (isPastDay(weekdays, cfg.settleDay, day, today)) return { error: `${day}은 이미 지났어요` };
  return { changes: { [vid]: value } };
}

/** 패널이 그릴 것 — 주 순서(정산날 다음 날부터, 정산날 마지막) */
function panelModel(cfg, varsById, vars, today, weekdays, ffArmed) {
  const order = [...weekdays].sort((a, b) => weekPos(weekdays, cfg.settleDay, a) - weekPos(weekdays, cfg.settleDay, b));
  const days = order.map((name) => {
    const settle = name === cfg.settleDay;
    const vid = settle ? null : (cfg.days[name] || null);
    const v = vid ? varsById?.[vid] : null;
    return {
      name, var: vid,
      value: vid && vars?.[vid] != null ? String(vars[vid]) : '',
      options: v && Array.isArray(v.enum) ? [...v.enum] : [],
      past: isPastDay(weekdays, cfg.settleDay, name, today),
      today: name === today,
      settle,
    };
  });
  let ff = null;
  if (cfg.ff) {
    const c = canFastForward(cfg, today);
    ff = { label: cfg.ff.label, armed: !!ffArmed, can: c.ok, reason: c.reason || '', confirm: cfg.ff.confirm };
  }
  return { title: `${cfg.icon} ${cfg.label}`, days, ff };
}

const fmtNum = (d) => (Number.isInteger(d) ? String(d) : String(Math.round(d * 100) / 100));

/** 빨리 가기 보고 — 닫은 날 하나. all = 제작자가 고른 변수(report)라 개수를 안 자른다 */
function dayLine(day, job, deltas, all = false) {
  const parts = (deltas || [])
    .filter((x) => x && Number.isFinite(x.delta) && x.delta !== 0)
    .slice(0, all ? undefined : DELTA_MAX)
    .map((x) => `${x.label} ${x.delta > 0 ? '+' : '-'}${fmtNum(Math.abs(x.delta))}`);
  return `[${day}] ${job || '일정 없음'} — ${parts.length ? parts.join(' · ') : '변화 없음'}`;
}

function headLine(from, to, n) { return `[빨리 가기] ${from} → ${to} (${n}일)`; }

/**
 * 멈춤 줄 — 'event'만 걸린 채 남고 나머지는 풀린다 (엔진이 판정).
 * days = 이번 전송에 닫은 날 수. 0이면 "아침"을 말하지 않는다 — 걸 때의 시각 그대로다.
 * why = 멈춤 이름(stopLabel)을 지금 값으로 채운 글 — 없으면 멈춤 조건 식 원문.
 * 'event'는 무슨 일인지 말하지 않는다 — 사건은 출력 단계가 터뜨려 다음 턴에 실린다(그 전에 모델이 지어내지 않게).
 */
function stopLine(stop, day, ffCfg, days = 1, why = null) {
  const at = days > 0 ? `${day} 아침에서 ` : '';
  switch (stop) {
    case 'settle': return `[빨리 가기] ${day} 정산날에 닿았다.`;
    case 'event': return `[빨리 가기] ${days > 0 ? at : '여기서 '}잠시 멈췄다 — 남은 날은 나중에 이어 간다.`;
    case 'crisis': return `[빨리 가기] ${at}멈췄다 — ${why ?? ffCfg?.stopWhen ?? '위기'} (빨리 가기 풀림)`;
    case 'gate': return '[빨리 가기] 하루를 닫을 수 없어 멈췄다 (빨리 가기 풀림)';
    case 'stuck': return '[빨리 가기] 하루가 넘어가지 않아 멈췄다 (빨리 가기 풀림)';
    case 'max': return `[빨리 가기] ${FF_MAX_DAYS}일에서 멈췄다 (빨리 가기 풀림)`;
    default: return '';
  }
}

/** 정산날 전에 선 턴의 몰아 쓰기 줄 — 제작자 guide는 정산날까지 간 턴 것이다(기본 글이 "정산날 아침"을 말한다) */
function pauseGuideLine(day) { return `지나간 날들을 짧게 몰아 쓰고, ${day} 아침 장면에서 멈춰라.`; }

/** 게임 패널 유틸 버튼 — 달력·지도와 같은 모양 */
function scheduleButtonSpec(schema) {
  const c = scheduleConfig(schema);
  return c ? { label: c.label, icon: c.icon } : null;
}

module.exports = {
  SCHEDULE_DEFAULTS, FF_DEFAULTS, FF_MAX_DAYS,
  scheduleConfig, validateSchedule, todayJob, weekPlan, crewJob, crewLine, workDays, applyCrewPick, weekPos, isPastDay, canFastForward,
  applySchedulePick, panelModel, dayLine, headLine, stopLine, pauseGuideLine, scheduleButtonSpec,
};
