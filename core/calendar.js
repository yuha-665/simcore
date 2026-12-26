// 달력 패널 — 게임 패널 2호 (v0.61). 월 그리드 + 기한·기념일 마킹 + 날짜 클릭 일정 등록.
//
// 원칙: **새 저장소를 만들지 않는다** — 일정 = 평범한 list 변수 항목 + `@기한` 규약 재사용.
// 그래서 공짜로 따라오는 것들:
//   (1) 지난 일정 자동 정리 = 기존 onTurn expire 규칙
//   (2) AI가 서사로 일정 잡기 = updater.allow + `@+N` 상대 기한 (엔진이 절대값으로 굳힘)
//   (3) 조건식 연동 = has(약속, "축제") — 일정이 이벤트·지시문·showWhen의 재료가 된다
// 시간 산술은 전부 time.js 몫 — 여기서는 셀 배치와 마킹 대조만 한다. 상태를 바꾸는 것은
// 일정 등록/삭제뿐이고, 그마저 "바뀔 목록 연산"만 돌려준다 (적용은 호스트 — party와 같은 계약).
//
// `@값`의 단위 문제: 항목의 @D는 그 목록을 만료시키는 expire 식의 단위로 적혀 있다
// (engine.resolveRelativeExpiry와 같은 원칙 — 등록과 만료를 같은 시계로 잰다).
// 그래서 날짜↔@D 변환은 [절대일 = 오늘절대일 + (D − 지금의 expire 식 값)]으로 잇고,
// expire 규칙이 없는 목록만 elapsed(시작부터 경과일) 규약으로 간주한다.

const { timeConfig, calendarOf, epochFrom, daysInMonth, MIN_PER_DAY, EPOCH_KEY, startOf } = require('./time');
const { itemExpiry, evaluate, truthy } = require('./expr');

// ── 한 해의 날 (v1.65.0) — 설계: docs/design-달력.md ──
//   marks의 새 칸: id · icon · kind · nth(그 달의 몇째 요일, -1 = 마지막) · days(며칠) · skip(이 요일이면 다음 날로) · on(날짜를 담은 글 변수) · plus(그날부터 며칠 뒤 한 번)
//     · first(on의 바로 그날에 보일 이름) · when · tell(그날 메인 AI에게) · called(AI에게 줄 이름) · mini(칸 구석에 그림만) · perks(그날 달라지는 것 — 화면에만) · lead(앞에 걸치는 띠. only면 그 요일 하루씩만)
//   id가 있는 날만 조건식(day_id …)과 메인 AI(day_say · day_soon)가 안다. 새 칸을 하나도 안 쓴 봇은 옛 달력 그대로다.
const KINDS = ['festival', 'holiday', 'birthday', 'small'];
const DAY_NAMES = ['day_id', 'day_ids', 'day_name', 'day_kind', 'day_no', 'day_note', 'day_icon', 'day_next', 'day_next_id', 'day_next_kind', 'day_next_in', 'lead_id', 'lead_name', 'lead_next', 'lead_next_id', 'lead_next_in', 'day_say', 'day_soon'];
const NEW_KEYS = ['id', 'icon', 'kind', 'nth', 'days', 'skip', 'on', 'plus', 'first', 'when', 'tell', 'called', 'perks', 'lead', 'mini'];
const CAPS = { MARKS: 160, DAYS: 14, LEAD: 60, SOON: 31, PEEK: 14, LINES: 5 };
const NONE_AHEAD = 999;   // 다음 날이 없을 때의 day_next_in
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다
const marksOf = (c) => (Array.isArray(c?.marks) ? c.marks.filter((m) => isObj(m) && filled(m.label)) : []);
const isNew = (m) => NEW_KEYS.some((k) => m[k] != null);
/** 새 칸을 하나라도 쓴 달력인가 — 화면을 새것으로 그린다 */
function richCalendar(schema) {
  const c = calendarConfig(schema);
  return !!c && (marksOf(c).some(isNew) || ['counts', 'picks'].some((k) => Array.isArray(c[k]) && c[k].length) || isObj(c.peek));
}
/** 조건식이 읽을 이름이 생기는 달력인가 */
const namesDays = (schema) => isObj(schema?.calendar) && marksOf(schema.calendar).some((m) => filled(m.id));

/** "2187-05-13" · "08-09" → { y|null, m, d }. 못 읽으면 null */
function parseDay(v) {
  const m = /^\s*(?:(\d{1,5})-)?(\d{1,2})-(\d{1,2})\s*$/.exec(typeof v === 'string' ? v : '');
  if (!m) return null;
  const o = { y: m[1] ? Number(m[1]) : null, m: Number(m[2]), d: Number(m[3]) };
  return o.m >= 1 && o.m <= 12 && o.d >= 1 && o.d <= 31 ? o : null;
}
const dayText = (y, m, d) => `${y == null ? '' : `${y}-`}${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dayOf = (cfg, y, m, d) => dayIdx(epochFrom({ y, m, d: Math.min(d, daysInMonth(y, m, cfg.calendar)), h: 0, mi: 0 }, cfg.calendar));
const calAt = (cfg, day) => calendarOf(day * MIN_PER_DAY, cfg.calendar);

/** 이 날에 시작하나 → null | { first?, n? }. n = 몇 해째(on에 해가 적혀 있을 때) */
function startsOn(mk, c, day, cfg, vars) {
  if (mk.on != null) {
    const b = parseDay(vars?.[mk.on]);
    if (!b) return null;
    const born = b.y == null ? null : dayOf(cfg, b.y, b.m, b.d);
    if (mk.plus != null) return born != null && day === born + Math.round(Number(mk.plus)) ? {} : null;
    if (born != null && day < born) return null;
    if (c.m !== b.m || c.d !== Math.min(b.d, daysInMonth(c.y, b.m, cfg.calendar))) return null;
    if (born === day) return filled(mk.first) ? { first: true } : null;
    return born == null ? {} : { n: c.y - b.y };
  }
  if (mk.month == null && mk.dom == null && mk.weekday == null) return null;
  if ((mk.year != null && mk.year !== c.y) || (mk.month != null && mk.month !== c.m) || (mk.dom != null && mk.dom !== c.d)) return null;
  if (mk.weekday != null && cfg.weekdays[c.wd] !== mk.weekday) return null;
  if (mk.nth != null && (mk.weekday == null || (mk.nth === -1 ? c.d + 7 <= daysInMonth(c.y, c.m, cfg.calendar) : Math.ceil(c.d / 7) !== mk.nth))) return null;
  return {};
}
/** 앞에 걸치는 띠가 시작하는 날 */
function leadStart(cfg, lead, start) {
  if (!isObj(lead)) return null;
  if (filled(lead.weekday)) {
    let left = Math.max(1, Math.min(8, Math.round(Number(lead.count)) || 1)), d = start;
    if (!cfg.weekdays.includes(lead.weekday)) return null;
    while (left > 0) { d--; if (cfg.weekdays[calAt(cfg, d).wd] === lead.weekday) left--; }
    return d;
  }
  const n = Math.round(Number(lead.days));
  return n >= 1 ? start - Math.min(n, CAPS.LEAD) : null;
}
/** 그날이 이 날의 대목인가. only = 띠가 아니라 그 요일 하루씩만 */
const leadOn = (cfg, ev, d) => !!ev.lead && ev.lead[0] <= d && d <= ev.lead[1] && (ev.mk.lead.only !== true || (d < ev.start && cfg.weekdays[calAt(cfg, d).wd] === ev.mk.lead.weekday));
/** today 다음에 오는 대목의 첫날 — 띠는 시작하는 날, only는 그 요일마다. 없으면 null */
function leadNext(cfg, ev, today) {
  if (!ev.lead) return null;
  if (ev.mk.lead.only !== true) return ev.lead[0] > today ? ev.lead[0] : null;
  for (let d = Math.max(today + 1, ev.lead[0]); d < ev.start; d++) if (leadOn(cfg, ev, d)) return d;
  return null;
}
const leadName = (ev) => (filled(ev.mk.lead.label) ? ev.mk.lead.label.trim() : `${nameOf(ev)} 대목`);
/**
 * [lo, hi]에 걸치는 날들 — when은 안 따진다. 차례는 시작하는 날, 같은 날이면 적은 순서.
 * → [{ i(marks 자리), mk, days: [절대일…], start, first?, n?, lead: [시작, 그날] | null }]
 */
function daysIn(cfg, marks, vars, lo, hi) {
  const out = [], back = CAPS.DAYS * 2, fore = marks.some((m) => m.lead) ? CAPS.LEAD : 0;
  for (let day = lo - back; day <= hi + fore; day++) {
    const c = calAt(cfg, day);
    marks.forEach((mk, i) => {
      const hit = startsOn(mk, c, day, cfg, vars);
      if (!hit) return;
      const len = hit.first ? 1 : Math.max(1, Math.min(CAPS.DAYS, Math.round(Number(mk.days)) || 1)), skip = filled(mk.skip) && !hit.first ? mk.skip : null, days = [];
      for (let d = day, guard = 0; days.length < len && guard < CAPS.DAYS * 2; d++, guard++) if (cfg.weekdays[calAt(cfg, d).wd] !== skip) days.push(d);
      if (!days.length) return;
      const a = hit.first ? null : leadStart(cfg, mk.lead, days[0]);
      if (days[days.length - 1] < lo || (days[0] > hi && (a == null || a > hi))) return;
      out.push({ i, mk, days, start: days[0], ...hit, lead: a == null ? null : [a, days[0]] });
    });
  }
  return out.sort((x, y) => x.start - y.start || x.i - y.i);
}
const say = (text, ev) => String(text ?? '').replace(/\{n\}/g, ev.n ?? '').trim();
const calledOf = (ev) => (filled(ev.mk.called) ? say(ev.mk.called, ev) : nameOf(ev));   // '내 생일'은 AI에게 누구의 생일인지 모를 말이다
const nameOf = (ev) => (ev.first ? say(ev.mk.first, ev) : say(ev.mk.label, ev));

const memo = new WeakMap();   // calendar 절 → { key, list }. 조건식마다 한 해를 다시 세지 않게
function yearAhead(schema, cfg, vars, today) {
  const marks = marksOf(schema.calendar).filter((m) => filled(m.id)), key = `${today}|${JSON.stringify(marks)}|${marks.map((m) => (m.on ? vars?.[m.on] ?? '' : '')).join('|')}`;
  const had = memo.get(schema.calendar);
  if (had?.key === key) return had.list;
  const list = daysIn(cfg, marks, vars, today, today + 400);
  memo.set(schema.calendar, { key, list });
  return list;
}
/** 조건식과 메인 AI가 읽는 값 한 벌. look = 그 자리의 조회기 */
function dayValues(schema, vars, look) {
  const cfg = timeConfig(schema);
  if (!cfg || !namesDays(schema)) return null;
  const today = dayIdx(Number(vars?.[EPOCH_KEY] ?? cfg.startEpoch)), known = new Map();
  const on = (ev) => { if (!filled(ev.mk.when)) return true; if (!known.has(ev.i)) { let v = false; try { v = truthy(evaluate(ev.mk.when, look, null)); } catch { v = false; } known.set(ev.i, v); } return known.get(ev.i); };
  const all = yearAhead(schema, cfg, vars, today).filter((ev) => !ev.first), now = all.filter((ev) => ev.days.includes(today) && on(ev)).sort((a, b) => a.i - b.i);
  const next = all.find((ev) => ev.start > today && on(ev)), lead = all.find((ev) => leadOn(cfg, ev, today) && on(ev)), top = now[0];
  const ahead = all.map((ev) => [ev, leadNext(cfg, ev, today)]).filter(([ev, d]) => d != null && on(ev)).sort((a, b) => a[1] - b[1])[0];
  const put = (text, ev) => { try { return String(E().renderTemplate(say(text, ev), look)).trim(); } catch { return ''; } };
  const when = (d) => { const c = calAt(cfg, d); return `${c.m}월 ${c.d}일(${cfg.weekdays[c.wd]})`; };
  const plans = plansOf(schema, vars, today, cfg), soon = Math.max(0, Math.min(CAPS.SOON, Math.round(Number(schema.calendar.soon ?? 7)) || 0));
  return {
    day_id: top?.mk.id ?? '', day_ids: now.map((ev) => ev.mk.id), day_name: top ? nameOf(top) : '', day_kind: top?.mk.kind ?? '', day_no: top ? top.days.indexOf(today) + 1 : 0, day_note: top ? say(top.mk.note, top) : '', day_icon: top?.mk.icon ?? '',
    day_next: next ? nameOf(next) : '', day_next_id: next?.mk.id ?? '', day_next_kind: next?.mk.kind ?? '', day_next_in: next ? next.start - today : NONE_AHEAD,
    lead_id: lead?.mk.id ?? '', lead_name: lead ? leadName(lead) : '', lead_next: ahead ? leadName(ahead[0]) : '', lead_next_id: ahead?.[0].mk.id ?? '', lead_next_in: ahead ? ahead[1] - today : NONE_AHEAD,
    day_say: [...now.map((ev) => { const t = put(ev.mk.tell ?? ev.mk.note, ev); return `${calledOf(ev)}${ev.days.length > 1 ? `(${ev.days.length}일 연휴의 ${ev.days.indexOf(today) + 1}일째)` : ''}${t ? ` — ${t}` : ''}`; }), ...plans.filter((p) => p.day === today).map((p) => `약속 「${p.label}」`)].join(' / '),
    day_soon: soon ? [...all.filter((ev) => ev.start > today && ev.start <= today + soon && on(ev)).map((ev) => [ev.start, calledOf(ev)]), ...plans.filter((p) => p.day > today && p.day <= today + soon).map((p) => [p.day, `약속 「${p.label}」`])]
      .sort((a, b) => a[0] - b[0]).slice(0, CAPS.LINES).map(([d, n]) => `${when(d)} ${n}`).join(' · ') : '',
    _top: top, _next: next, _lead: lead,   // 화면이 쓴다 — 조건식은 못 읽는다
  };
}

function dayIdx(epochMin) { return Math.floor(epochMin / MIN_PER_DAY); }

/** 달력 설정 (시간 체계가 꺼져 있으면 null — 달력은 시계 위에서만 선다) */
function calendarConfig(schema) {
  const c = schema?.calendar;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if (!timeConfig(schema)) return null;
  return c;
}

/** 사이드바 버튼 사양 — 어댑터가 registerButton에 그대로 쓴다 (party와 같은 계약) */
function calendarButtonSpec(schema) {
  const c = calendarConfig(schema);
  if (!c) return null;
  return { label: c.label ?? '달력', icon: c.icon ?? '📅' };
}

/** 항목에서 기한 표기를 걷어낸 표시용 라벨 ("영화 약속 @12" → "영화 약속") */
function planLabel(item) {
  // 음수 기한(@-22, 이미 지난 것)도 뗀다 — 안 떼면 달력 칸에 '-22'가 남는다.
  // 낱말 끝까지 무는 것도 engine의 dueText와 같은 규칙 ('회의 @3일' → '회의', not '회의 일')
  return String(item).replace(/@[+-]?\d+(?:\.\d+)?\S*/g, '').trim();
}

// 이 목록의 expire 식이 지금 가리키는 값 — @D와 같은 단위의 "현재". 규칙이 없거나
// 평가가 안 되면 null (호출부가 elapsed 규약으로 폴백).
function expireNow(schema, state, listId) {
  // 지연 require — 번들 순서 무관 (engine은 calendar 뒤에 실린다). 상태창 칩의 기한 환산과
  // 달력의 기한 표시가 같은 시계를 봐야 하므로 구현을 하나로 둔다 (v1.7.1).
  try { return require('./engine').listClockNow(schema, state, listId); } catch { return null; }
}

// 의뢰판과 목록을 같이 쓰는 봇(아틀리에)에서 이 항목이 맡은 의뢰인가 (v1.59.0) — 맞으면 그 의뢰판의 이름. 달력의 ✕ 한 번이 의뢰를 벌점도 알림도 없이 지웠다
const questOwner = (schema, listId, item) => require('./quest').ownerOf(schema, listId, item);

/** 일정 목록의 항목마다 어느 날인가 → [{ day, label, item }] */
function plansOf(schema, vars, todayDay, cfg) {
  const id = schema.calendar?.list;
  if (!id) return [];
  const items = vars?.[id] ?? (schema.vars || []).find((v) => v?.id === id)?.init ?? [], now = expireNow(schema, { vars }, id), startDay = dayIdx(startOf(cfg, vars)), out = [];
  for (const it of Array.isArray(items) ? items : []) {
    const D = itemExpiry(it);
    if (D != null) out.push({ day: now != null ? todayDay + Math.round(D - now) : startDay + Math.round(D), label: planLabel(it), item: String(it) });
  }
  return out;
}

/**
 * 한 달치 그리기 재료. 상태를 바꾸지 않는다.
 * opts { year, month } — 생략하면 오늘이 든 달.
 * 반환: { year, month, label, weekdays, lead, today: {y,m,d}, canRegister, listLabel,
 *         prev: {year,month}, next: {year,month},
 *         cells: [{ dom, weekday, today, marks: [{kind:'mark'|'plan'|'due', label, note?, from?, item?, held?}] }] }   held = 여기서 못 지우는 의뢰 — 그 의뢰판의 이름
 */
function monthView(schema, state, opts = {}) {
  const c = calendarConfig(schema);
  if (!c) return null;
  const cfg = timeConfig(schema);
  const epoch = Number(state.vars?.[EPOCH_KEY] ?? cfg.startEpoch);
  const today = calendarOf(epoch, cfg.calendar);
  const y = opts.year ?? today.y;
  const m = opts.month ?? today.m;
  const dim = daysInMonth(y, m, cfg.calendar);
  const todayDay = dayIdx(epoch);
  const absOf = (d) => dayIdx(epochFrom({ y, m, d, h: 0, mi: 0 }, cfg.calendar));
  const byId = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));

  // 절대일 → 그 칸에 붙을 마크들
  const byDay = new Map();
  const put = (absDay, mark) => {
    if (!byDay.has(absDay)) byDay.set(absDay, []);
    byDay.get(absDay).push(mark);
  };

  // ① 일정 (calendar.list) — 유저·AI가 등록한 항목
  for (const p of plansOf(schema, state.vars, todayDay, cfg)) {   // 기한 없는 항목은 달력에 못 앉는다 (목록에는 그대로 있다)
    const held = questOwner(schema, c.list, p.item);
    put(p.day, { kind: 'plan', label: p.label, item: p.item, ...(held ? { held } : {}) });
  }
  // ② 기한 (다른 목록의 @기한 — 계약 만료·버프 종료가 달력에 저절로 보인다)
  for (const rule of (schema.rules?.onTurn || [])) {
    if (!rule || !rule.list || !rule.expire || rule.list === c.list) continue;
    const now = expireNow(schema, state, rule.list);
    if (now == null) continue;
    const items = state.vars?.[rule.list] ?? byId[rule.list]?.init ?? [];
    for (const it of (Array.isArray(items) ? items : [])) {
      const D = itemExpiry(it);
      if (D == null) continue;
      put(todayDay + Math.round(D - now), {
        kind: 'due', label: planLabel(it), from: byId[rule.list]?.label ?? rule.list,
      });
    }
  }

  const marks = Array.isArray(c.marks) ? c.marks : [];
  // ④ 한 해의 날 · 계산으로 나오는 날 · 앞날의 그림 (v1.65.0)
  const rich = richCalendar(schema), leads = new Map(), peeks = new Map();
  if (rich) {
    const look = E().makeLookup(schema, state.vars), yes = (w) => { if (!filled(w)) return true; try { return truthy(evaluate(w, look, null)); } catch { return false; } };
    const lo = absOf(1), hi = absOf(dim), fresh = marks.filter((mk) => isObj(mk) && filled(mk.label) && isNew(mk)), seen = new Map();
    const evs = daysIn(cfg, fresh, state.vars, lo, hi).filter((ev) => { if (!seen.has(ev.i)) seen.set(ev.i, yes(ev.mk.when)); return seen.get(ev.i); });
    for (const ev of [...evs].sort((a, b) => a.i - b.i)) {
      if (ev.mk.mini === true) { ev.days.forEach((d) => put(d, { kind: 'count', label: nameOf(ev), icon: ev.mk.icon ?? '' })); continue; }
      ev.days.forEach((d, i) => put(d, { kind: 'mark', type: ev.mk.kind ?? 'small', label: nameOf(ev), note: say(ev.mk.note, ev) || null, icon: ev.mk.icon ?? '', id: ev.first ? null : ev.mk.id ?? null, no: i + 1, of: ev.days.length, ...(Array.isArray(ev.mk.perks) && !ev.first ? { perks: ev.mk.perks.filter(filled).map((t) => { try { return String(E().renderTemplate(say(t, ev), look)).trim(); } catch { return t; } }).filter(Boolean) } : {}), ...(ev.first ? { first: true } : {}) }));
      if (ev.lead) for (let d = Math.max(lo, ev.lead[0]); d <= Math.min(hi, ev.lead[1]); d++) if (!leads.has(d) && leadOn(cfg, ev, d)) leads.set(d, { id: ev.mk.id ?? null, label: leadName(ev), name: nameOf(ev), ...(filled(ev.mk.lead.icon) ? { icon: ev.mk.lead.icon } : {}), ...(ev.mk.lead.only === true ? { only: true } : {}), head: ev.mk.lead.only === true || d === ev.lead[0], tail: ev.mk.lead.only === true || d === ev.lead[1], peak: filled(ev.mk.lead.weekday) && cfg.weekdays[calAt(cfg, d).wd] === ev.mk.lead.weekday, peakSay: ev.mk.lead.peak ?? '', note: ev.mk.lead.note ?? '' });
    }
    for (const k of Array.isArray(c.counts) ? c.counts : []) {
      if (!isObj(k) || !filled(k.label) || !yes(k.when)) continue;
      let n; try { n = Number(typeof k.in === 'number' ? k.in : evaluate(k.in, look, null)); } catch { continue; }
      const step = Math.round(Number(k.every)) || 0;
      if (!Number.isFinite(n) || n < 0) continue;
      for (let d = todayDay + Math.round(n), i = 0; d <= hi && i < 60; d += step, i++) { if (d >= lo) put(d, { kind: 'count', label: k.label.trim(), icon: k.icon ?? '' }); if (step < 1) break; }
    }
    if (isObj(c.peek)) {
      const n = Math.max(1, Math.min(CAPS.PEEK, Math.round(Number(c.peek.days ?? 7)) || 7));
      for (let i = 0; i < n; i++) { const d = todayDay + i; if (d < lo || d > hi) continue; try { const v = evaluate(c.peek.icon, (x) => (x === 'ahead' ? i : look(x)), null); if (v !== '' && v != null) peeks.set(d, String(v)); } catch { /* 그림 하나 없는 셈 */ } }
    }
  }
  const cells = [];
  for (let d = 1; d <= dim; d++) {
    const wd = calendarOf(epochFrom({ y, m, d, h: 0, mi: 0 }, cfg.calendar), cfg.calendar).wd;
    const cellMarks = [];
    // ③ 제작자 기념일 — 적힌 성분이 전부 맞아야 그 칸 (month+dom=매년, dom만=매달, weekday만=매주)
    for (const mk of marks) {
      if (!mk || !mk.label || isNew(mk)) continue;   // 새 칸을 쓴 것은 위에서
      if (mk.year != null && mk.year !== y) continue; // 1회 지정(연도) — 편집기가 쓰는데 엔진이 안 읽어 매년 반복되던 것 (v1.14.9)
      if (mk.month != null && mk.month !== m) continue;
      if (mk.dom != null && mk.dom !== d) continue;
      if (mk.weekday != null && cfg.weekdays[wd] !== mk.weekday) continue;
      if (mk.month == null && mk.dom == null && mk.weekday == null) continue;
      cellMarks.push({ kind: 'mark', label: mk.label, note: mk.note ?? null });
    }
    cellMarks.push(...(byDay.get(absOf(d)) ?? []));
    cells.push({
      dom: d, weekday: wd,
      today: y === today.y && m === today.m && d === today.d,
      marks: cellMarks,
      ...(rich ? { day: absOf(d), lead: leads.get(absOf(d)) ?? null, peek: peeks.get(absOf(d)) ?? '' } : {}),
    });
  }

  return {
    year: y, month: m, label: `${y}년 ${m}월`,
    weekdays: cfg.weekdays, lead: cells[0]?.weekday ?? 0,
    today: { y: today.y, m: today.m, d: today.d },
    canRegister: !!c.list, listLabel: c.list ? (byId[c.list]?.label ?? c.list) : null,
    prev: m <= 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 },
    next: m >= 12 ? { year: y + 1, month: 1 } : { year: y, month: m + 1 },
    cells,
    ...(rich ? { rich: true, todayDay } : {}),
  };
}

/** 한 해를 열두 달로 — 게임을 시작한 달부터. 새 칸을 쓴 날과 해마다 오는 옛 표시만 */
function yearView(schema, state) {
  const c = calendarConfig(schema);
  if (!c) return null;
  const cfg = timeConfig(schema), epoch = Number(state.vars?.[EPOCH_KEY] ?? cfg.startEpoch), now = calendarOf(epoch, cfg.calendar), first = calendarOf(startOf(cfg, state.vars), cfg.calendar).m;
  const y0 = now.m >= first ? now.y : now.y - 1, lo = dayOf(cfg, y0, first, 1), hi = dayOf(cfg, y0 + 1, first, 1) - 1, look = E().makeLookup(schema, state.vars), seen = new Map();
  const yes = (ev) => { if (!filled(ev.mk.when)) return true; if (!seen.has(ev.i)) { let v = false; try { v = truthy(evaluate(ev.mk.when, look, null)); } catch { v = false; } seen.set(ev.i, v); } return seen.get(ev.i); };
  const evs = daysIn(cfg, marksOf(c).filter((m) => m.mini !== true && (isNew(m) || m.month != null)), state.vars, lo, hi).filter((ev) => ev.start >= lo && ev.start <= hi && yes(ev));
  const months = Array.from({ length: 12 }, (_, i) => { const m = (first - 1 + i) % 12 + 1, y = m >= first ? y0 : y0 + 1; return { year: y, month: m, now: y === now.y && m === now.m, past: y * 12 + m < now.y * 12 + now.m, items: [] }; });
  for (const ev of evs) { const d = calAt(cfg, ev.start), box = months.find((x) => x.year === d.y && x.month === d.m); if (box) box.items.push({ dom: d.d, label: nameOf(ev), icon: ev.mk.icon ?? '', type: ev.mk.kind ?? 'small', of: ev.days.length, lead: isObj(ev.mk.lead) ? ev.mk.lead.short ?? '' : '' }); }
  return { months };
}

/** 달력 화면 한 벌 (calview.js) — ym 보고 있는 달, dom 고른 날(없으면 오늘 · 그 달의 첫 특별한 날) */
function calView(schema, state, { ym = null, dom = null } = {}) {
  const month = monthView(schema, state, ym ?? {});
  if (!month) return null;
  const v = dayValues(schema, state.vars, E().makeLookup(schema, state.vars)), t = month.todayDay ?? 0, c = calendarConfig(schema), cells = month.cells;
  const sel = cells.find((x) => x.dom === dom) ?? cells.find((x) => x.today) ?? cells.find((x) => x.marks.some((m) => m.type)) ?? cells[0];
  const top = v?._top, next = v?._next, lead = v?._lead, icon = (ev) => (ev?.mk.icon ? `${ev.mk.icon} ` : '');
  const strip = top || next ? { text: top ? `${icon(top)}${nameOf(top)} — 오늘` : `${icon(next)}${nameOf(next)} ${v.day_next_in}일 뒤`, note: lead ? `${lead.mk.lead.only === true ? '오늘' : '지금'} ${v.lead_name}${filled(lead.mk.lead.note) ? ` — ${lead.mk.lead.note}` : ''}` : say((top ?? next).mk.note, top ?? next) } : null;
  const kinds = [...new Set(marksOf(c).filter((m) => isNew(m) && m.mini !== true).map((m) => m.kind ?? 'small'))], minis = marksOf(c).filter((m) => m.mini === true);
  return { month, today: t, sel, strip, picks: picksFor(schema, state, { year: month.year, month: month.month, dom: sel.dom }), kinds, hasLead: marksOf(c).some((m) => m.lead), counts: [...new Map([...(c.counts || []), ...minis].filter(isObj).map((k) => [k.label, { label: k.label, icon: k.icon ?? '' }])).values()] };
}

/** 유저가 날을 골라 적는 단추들 — 이 날에 이미 적혀 있으면 on */
function picksFor(schema, state, { year, month, dom }) {
  const c = calendarConfig(schema), look = c && E().makeLookup(schema, state.vars);
  return (Array.isArray(c?.picks) ? c.picks : []).map((p, i) => ({ p, i })).filter(({ p }) => isObj(p) && filled(p.var) && filled(p.label)).filter(({ p }) => { if (!filled(p.when)) return true; try { return truthy(evaluate(p.when, look, null)); } catch { return false; } })
    .map(({ p, i }) => { const b = parseDay(state.vars?.[p.var]); return { i, label: p.label.trim(), icon: p.icon ?? '', on: !!b && b.m === month && b.d === dom && (b.y == null || p.year !== true || b.y === year), at: b ? `${b.m}월 ${b.d}일` : '' }; });
}
/** 고른 날을 변수에 — 같은 날을 또 누르면 지운다. 바뀔 값만 돌려준다 (적용은 호스트) */
function pickDay(schema, state, i, { year, month, dom }) {
  const c = calendarConfig(schema), p = c?.picks?.[i], now = c && picksFor(schema, state, { year, month, dom }).find((x) => x.i === i);
  if (!now) return { ok: false, reason: '정할 수 없는 날이에요' };
  return { ok: true, id: p.var, value: now.on ? '' : dayText(p.year === true ? year : null, month, dom), label: now.label, off: now.on };
}

/**
 * 일정 등록 — 바뀔 목록 연산만 돌려준다 (적용은 호스트).
 * 반환: { ok, listId, item } | { ok: false, reason }
 */
function addPlan(schema, state, { year, month, dom, label }) {
  const c = calendarConfig(schema);
  if (!c) return { ok: false, reason: '달력이 정의되지 않음' };
  if (!c.list) return { ok: false, reason: '일정 목록(list)이 지정되지 않음 — 보기 전용 달력' };
  const cfg = timeConfig(schema);
  const def = (schema.vars || []).find((v) => v.id === c.list);
  // '@'는 기한 표기 문자라 라벨에서 걷어낸다 — 안 걷으면 itemExpiry가 엉뚱한 걸 기한으로 읽는다
  const name = String(label ?? '').replace(/@/g, '').trim();
  if (!name) return { ok: false, reason: '일정 내용을 적어 주세요' };
  if (dom < 1 || dom > daysInMonth(year, month, cfg.calendar)) {
    return { ok: false, reason: `${year}년 ${month}월에 ${dom}일은 없어요` };
  }
  const epoch = Number(state.vars?.[EPOCH_KEY] ?? cfg.startEpoch);
  const todayDay = dayIdx(epoch);
  const targetDay = dayIdx(epochFrom({ y: year, m: month, d: dom, h: 0, mi: 0 }, cfg.calendar));
  if (targetDay < todayDay) return { ok: false, reason: '지난 날짜에는 등록할 수 없어요' };
  const now = expireNow(schema, state, c.list);
  const D = now != null
    ? Math.round(now + (targetDay - todayDay))
    : targetDay - dayIdx(startOf(cfg, state.vars));
  const item = `${name} @${D}`;
  const cur = state.vars?.[c.list] ?? def?.init ?? [];
  const maxItems = def?.maxItems ?? 20;   // 안 적은 목록도 스무 칸이다 (engine DEFAULT_LIST_MAX_ITEMS, v1.59.0) — 넘게 적으면 뒤의 것이 말없이 사라진다
  if (cur.length >= maxItems) return { ok: false, reason: `일정이 가득 찼어요 (최대 ${maxItems}개)` };
  // coerce의 길이 자르기에 맡기면 `@D`가 잘려 무기한 일정이 된다 — 여기서 막는다
  if (def?.itemMaxLength && item.length > def.itemMaxLength) {
    return { ok: false, reason: `내용이 너무 길어요 (기한 표기 포함 ${def.itemMaxLength}자까지)` };
  }
  return { ok: true, listId: c.list, item };
}

/** 일정 삭제 — 달력이 등록한 목록의 항목만, 정확히 일치할 때만 */
function removePlan(schema, state, item) {
  const c = calendarConfig(schema);
  if (!c?.list) return { ok: false, reason: '일정 목록이 없음' };
  const def = (schema.vars || []).find((v) => v.id === c.list);
  const cur = state.vars?.[c.list] ?? def?.init ?? [];
  if (!Array.isArray(cur) || !cur.includes(String(item))) {
    return { ok: false, reason: '이미 없는 일정이에요' };
  }
  const held = questOwner(schema, c.list, item);
  if (held) return { ok: false, reason: `맡은 의뢰예요 — 취소는 ${held}에서 해요` };
  return { ok: true, listId: c.list, item: String(item) };
}

// ── 검증 · 변수 쓰임 (v1.65.0의 칸) — 옛 칸은 validate.js가 본다 ──
function validateDays(schema, { varById, allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const c = schema.calendar, P = '$.calendar', cfg = timeConfig(schema);
  if (!isObj(c)) return;
  const ids = new Set([...allIds].filter((n) => !DAY_NAMES.includes(n))), seen = new Set(), week = cfg?.weekdays || [];
  const expr = (x, at, more = []) => { if (x == null || typeof x === 'number') return; if (!filled(x)) err(at, '표현식 문자열이어야 해요'); else checkExpr(x, at, more.length ? new Set([...ids, ...more]) : ids, err, { allowRand: false }); };   // 달력의 식은 day_*를 못 읽는다 — 서로 물고 돈다
  const text = (x, at) => { if (x != null && typeof x !== 'string') err(at, '문자열이어야 해요'); };
  const whole = (x, at, lo, hi, what) => { if (x != null && !(Number.isInteger(x) && x >= lo && x <= hi)) err(at, `${what} ${lo}~${hi} 정수예요`); };
  const day = (x, at) => { if (x != null && cfg && !week.includes(x)) err(at, `'${x}'는 요일 이름이 아니에요 — 이 봇의 요일: ${week.join(', ')}`); };
  (Array.isArray(c.marks) ? c.marks : []).forEach((m, i) => {
    if (!isObj(m)) return;
    const at = `${P}.marks[${i}]`;
    if (m.id != null) { if (!filled(m.id) || !/^[A-Za-z_]\w*$/.test(m.id)) err(`${at}.id`, 'id는 영문으로 적어요 — 조건식이 day_id로 읽어요'); else if (seen.has(m.id)) err(`${at}.id`, `같은 id '${m.id}'가 둘이에요`); else seen.add(m.id); }
    if (m.kind != null && !KINDS.includes(m.kind)) err(`${at}.kind`, `kind는 ${KINDS.join(' · ')} 중 하나예요`);
    if (m.nth != null) { if (!(m.nth === -1 || (Number.isInteger(m.nth) && m.nth >= 1 && m.nth <= 5))) err(`${at}.nth`, 'nth는 1~5나 -1(마지막)이에요'); if (m.weekday == null) err(`${at}.nth`, 'nth는 weekday와 같이 적어요 — 그 달의 몇째 무슨 요일인가'); if (m.dom != null) warn(`${at}.nth`, 'dom과 nth를 같이 적으면 둘 다 맞는 해에만 와요'); if (m.nth === 5) warn(`${at}.nth`, '다섯째 요일이 없는 달이 많아요 — 마지막이면 -1을 적어요'); }
    whole(m.days, `${at}.days`, 1, CAPS.DAYS, '이어지는 날은'); day(m.skip, `${at}.skip`);
    if (m.mini != null && typeof m.mini !== 'boolean') err(`${at}.mini`, 'mini는 true/false예요');
    for (const k of ['icon', 'first', 'tell', 'called']) text(m[k], `${at}.${k}`);
    if (m.perks != null && (!Array.isArray(m.perks) || m.perks.some((x) => typeof x !== 'string'))) err(`${at}.perks`, 'perks는 글의 배열이에요'); else (m.perks || []).forEach((x, j) => checkTemplateRefs(x.replace(/\{n\}/g, ''), `${at}.perks[${j}]`, ids, err));
    if (m.on != null) { const v = varById[m.on]; if (!v) err(`${at}.on`, `날짜를 담을 변수 '${m.on}'가 vars에 없어요`); else if (v.type !== 'text') err(`${at}.on`, `날짜를 담는 변수는 글(text)이어야 해요 (지금: ${v.type})`); for (const k of ['month', 'dom', 'weekday', 'nth', 'year']) if (m[k] != null) warn(`${at}.${k}`, `on을 적으면 날짜는 그 변수가 정해요 — ${k}는 안 읽어요`); }
    if (m.plus != null) { if (m.on == null) err(`${at}.plus`, 'plus는 on과 같이 적어요 — 그 날짜부터 며칠 뒤'); whole(m.plus, `${at}.plus`, 1, 3650, '며칠 뒤는'); }
    if (m.first != null && (m.on == null || m.plus != null)) warn(`${at}.first`, 'first는 on에 해까지 적힌 날에만 쓰여요');
    expr(m.when, `${at}.when`);
    if (filled(m.tell)) checkTemplateRefs(m.tell.replace(/\{n\}/g, ''), `${at}.tell`, ids, err);
    if (m.tell != null && m.id == null) warn(`${at}.tell`, 'id가 없는 날은 AI에게 안 가요 — id를 적어 주세요');
    if (m.lead != null) { if (!isObj(m.lead)) err(`${at}.lead`, 'lead는 { label, weekday, count } 나 { label, days } 예요'); else { for (const k of ['label', 'icon', 'short', 'note', 'peak']) text(m.lead[k], `${at}.lead.${k}`); day(m.lead.weekday, `${at}.lead.weekday`); whole(m.lead.count, `${at}.lead.count`, 1, 8, '몇 번 앞은'); whole(m.lead.days, `${at}.lead.days`, 1, CAPS.LEAD, '며칠 앞은'); if (m.lead.only != null && typeof m.lead.only !== 'boolean') err(`${at}.lead.only`, 'only는 true/false예요'); else if (m.lead.only === true && m.lead.weekday == null) err(`${at}.lead.only`, 'only는 어느 요일인지가 있어야 해요 — weekday를 적어요'); if (m.lead.weekday == null && m.lead.days == null) err(`${at}.lead`, '언제부터인지가 없어요 — weekday와 count, 또는 days를 적어요'); } }
  });
  if (Array.isArray(c.marks) && c.marks.length > CAPS.MARKS) err(`${P}.marks`, `날은 ${CAPS.MARKS}개까지예요`);
  whole(c.soon, `${P}.soon`, 0, CAPS.SOON, '며칠 앞까지는');
  for (const [k, f] of [['counts', (x, at) => { if (!filled(x.label)) err(`${at}.label`, '이름을 적어요'); text(x.icon, `${at}.icon`); if (x.in == null) err(`${at}.in`, '며칠 뒤인지 적어요'); expr(x.in, `${at}.in`); expr(x.when, `${at}.when`); whole(x.every, `${at}.every`, 1, 366, '며칠마다는'); }],
    ['picks', (x, at) => { if (!filled(x.label)) err(`${at}.label`, '단추에 적을 이름이 필요해요'); text(x.icon, `${at}.icon`); const v = varById[x.var]; if (!v) err(`${at}.var`, `변수 '${x.var}'가 vars에 없어요`); else if (v.type !== 'text') err(`${at}.var`, '날짜를 담는 변수는 글(text)이어야 해요'); expr(x.when, `${at}.when`); if (x.year != null && typeof x.year !== 'boolean') err(`${at}.year`, 'year는 true/false예요'); }]]) {
    if (c[k] == null) continue;
    if (!Array.isArray(c[k])) err(`${P}.${k}`, `${k}는 배열이에요`); else c[k].forEach((x, i) => { const at = `${P}.${k}[${i}]`; if (!isObj(x)) err(at, '객체여야 해요'); else f(x, at); });
  }
  if (c.peek != null) { if (!isObj(c.peek)) err(`${P}.peek`, 'peek는 { days, icon } 이에요'); else { whole(c.peek.days, `${P}.peek.days`, 1, CAPS.PEEK, '며칠은'); if (!filled(c.peek.icon)) err(`${P}.peek.icon`, '앞날에 보일 그림을 고르는 식이 필요해요'); else expr(c.peek.icon, `${P}.peek.icon`, ['ahead']); } }
  if (namesDays(schema)) for (const n of DAY_NAMES) if (varById[n] || (schema.derived || []).some((d) => d?.id === n)) warn(P, `'${n}'라는 변수가 이미 있어서 달력의 값이 가려져요 — 다른 id를 권해요`);
}
/** 식 · 글 · 변수를 쓰는 자리를 차례로 부른다 — 편집기의 변수 쓰임 · 삭제 막기 */
function calRefs(c, { ex, tpl, id }) {
  if (!isObj(c)) return;
  if (c.list) id(c.list, '일정 목록');
  for (const m of Array.isArray(c.marks) ? c.marks : []) if (isObj(m)) { const at = m.label || '날'; ex(m.when, at); tpl(m.tell, at); for (const t of Array.isArray(m.perks) ? m.perks : []) tpl(t, at); if (m.on) id(m.on, at); }
  for (const k of Array.isArray(c.counts) ? c.counts : []) if (isObj(k)) { ex(k.in, k.label || '계산한 날'); ex(k.when, k.label || '계산한 날'); }
  for (const p of Array.isArray(c.picks) ? c.picks : []) if (isObj(p)) { id(p.var, p.label || '날 정하기'); ex(p.when, p.label || '날 정하기'); }
  if (isObj(c.peek)) ex(c.peek.icon, '앞날 그림');
}

module.exports = { KINDS, DAY_NAMES, CAPS, NONE_AHEAD, calendarConfig, calendarButtonSpec, richCalendar, namesDays, parseDay, dayText, daysIn, dayValues, monthView, yearView, calView, picksFor, pickDay, addPlan, removePlan, planLabel, validateDays, calRefs };
