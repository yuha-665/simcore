const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.65.0 📅 한 해의 날 — calendar.marks의 새 칸(id · nth · days · skip · on · plus · lead …)과 조건식 이름(day_* · lead_*), counts · picks · peek, 결과 종이의 일력과 key. 설계: docs/design-달력.md
// 화면은 test-days-ui.js, 봇의 한 해는 바이오로이드/tycoon-vars.js가 본다. 옛 칸은 test-calendar.js
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const Q = globalThis.__SC.require, C = Q('calendar'), V = Q('calview'), E = Q('engine'), T = Q('time'), P = Q('papers'), PV = Q('paperview'), { validateSchema } = Q('validate');
const R = [], J = JSON.stringify, clone = (o) => JSON.parse(J(o)), ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const BOT = {
  simcore: '0.1', meta: { name: '가게' },
  vars: [{ id: 'skip_day', label: '날', type: 'int', init: 0, min: 0, max: 3650 }, { id: 'gold', label: '돈', type: 'int', init: 10, min: 0, max: 999 }, { id: 'born', label: '태어난 날', type: 'text', init: '2026-05-13' }, { id: 'my', label: '내 생일', type: 'text', init: '08-09' }, { id: 'in', label: '합류', type: 'bool', init: true },
    { id: 'plans', label: '약속', type: 'list', init: [], maxItems: 5 }, { id: 'hits', label: '센 수', type: 'int', init: 0, min: 0, max: 99 }],
  time: { start: '2026-04-01 08:00', advance: 'explicit', expose: ['date', 'weekday', 'year', 'month', 'dom', 'hour', 'elapsed'] },
  rules: { onTurn: [{ list: 'plans', expire: 'elapsed' }], events: [] }, updater: { allow: [{ id: 'skip_day' }] }, promptState: { template: '{day_say}|{day_soon}' },
  calendar: { list: 'plans', marks: [
    { id: 'fair', label: '장날 축제', icon: '🎪', kind: 'festival', month: 9, weekday: '토', nth: 3, note: '큰 장', tell: '돈은 {gold}원', perks: ['값이 오른다'], lead: { label: '축제 대목', weekday: '일', count: 2, note: '웃돈', peak: '웃돈', short: '우유' } },
    { id: 'rest', label: '여름 휴가', icon: '🏖️', kind: 'holiday', month: 8, dom: 15, days: 3, skip: '일' }, { id: 'last', label: '마지막 일요일', month: 6, weekday: '일', nth: -1 },
    { id: 'my_day', label: '내 생일', called: '주인의 생일', icon: '🎉', kind: 'birthday', on: 'my' }, { id: 'birth', label: '앤 생일 {n}', kind: 'birthday', on: 'born', first: '앤 탄생', when: 'in' }, { id: 'd100', label: '앤 100일', kind: 'birthday', on: 'born', plus: 100, when: 'in', lead: { label: '준비', days: 3 } },
    { label: '장터', icon: '🧺', weekday: '일', nth: 1, mini: true }, { label: '정산', dom: 1 }] },
};
const S = clone(BOT), at = (y, m, d, vars = {}, s = S) => { const st = E.initState(s); st.meta.setupDone = true; Object.assign(st.vars, vars); st.vars.time_epoch = T.epochFrom({ y, m, d, h: 8, mi: 0 }); return st; };
const look = (st, k, s = S) => E.makeLookup(s, st.vars)(k), all = (st, s = S) => Object.fromEntries(C.DAY_NAMES.map((n) => [n, look(st, n, s)]));
const errs = (f) => { const s = clone(BOT); f(s); const v = validateSchema(s); return v.errors.map((e) => e.path); }, warns = (f) => { const s = clone(BOT); f(s); return validateSchema(s).warnings.map((e) => e.path); };

{ const v = validateSchema(clone(BOT)); ck('본보기 봇 — 오류 0 · 경고 0', v.ok && !v.errors.length && !v.warnings.length, J([v.errors, v.warnings])); }
ck('셋째 토요일 — 2026년 9월 19일, 2027년 9월 18일', look(at(2026, 9, 19), 'day_id') === 'fair' && look(at(2027, 9, 18), 'day_id') === 'fair' && look(at(2026, 9, 12), 'day_id') === '', '');
ck('마지막 일요일 — 6월 28일만', look(at(2026, 6, 28), 'day_id') === 'last' && look(at(2026, 6, 21), 'day_id') === '', '');
ck('사흘 연휴 — 가운데 일요일은 건너뛴다(15토 · 17월 · 18화)', J([15, 16, 17, 18, 19].map((d) => look(at(2026, 8, d), 'day_no'))) === '[1,0,2,3,0]', J([15, 16, 17, 18, 19].map((d) => look(at(2026, 8, d), 'day_no'))));
{ const s = clone(BOT); s.calendar.marks[1] = { id: 'rest', label: '하루', kind: 'holiday', month: 8, dom: 16, skip: '일' }; ck('일요일에 걸린 휴일은 월요일로', look(at(2026, 8, 16, {}, s), 'day_id', s) === '' && look(at(2026, 8, 17, {}, s), 'day_id', s) === 'rest', ''); }
{ const f = at(2026, 5, 13), n = at(2027, 5, 13), h = at(2026, 8, 21); ck('태어난 날 — 바로 그날은 보이기만, 이듬해부터 생일, 100일째 한 번', look(f, 'day_id') === '' && look(n, 'day_name') === '앤 생일 1' && look(h, 'day_id') === 'd100' && look(at(2027, 8, 21), 'day_id') === '', J([all(f), look(n, 'day_name')])); }
ck('날짜 변수가 비었거나 이상하면 없는 날', ['', '없음', '13-40', '5월 3일'].every((v) => look(at(2026, 8, 9, { my: v }), 'day_id') === ''), '');
ck('2월 29일 생일은 평년에 28일', look(at(2027, 2, 28, { my: '02-29' }), 'day_id') === 'my_day' && look(at(2028, 2, 29, { my: '02-29' }), 'day_id') === 'my_day' && look(at(2028, 2, 28, { my: '02-29' }), 'day_id') === '', '');
ck('when이 거짓인 날은 조건식 · AI · 화면 어디에도 없다', (() => { const st = at(2026, 8, 18, { in: false }), m = C.monthView(S, st, {}); return !look(st, 'day_soon').includes('앤') && !J(m).includes('앤') && !J(C.yearView(S, st)).includes('앤'); })(), '');
{ const a = all(at(2026, 9, 6)), b = all(at(2026, 9, 5)), c = all(at(2026, 9, 19)), d = all(at(2026, 9, 20)); ck('대목 — 앞 일요일 두 번부터 그날까지', a.lead_id === 'fair' && a.lead_name === '축제 대목' && b.lead_id === '' && c.lead_id === 'fair' && d.lead_id === '' && look(at(2026, 8, 18), 'lead_id') === 'd100', J([a, b])); }
{ // 그 요일 하루만 (lead.only) — 유저 2026-12-26: 띠가 너무 길어 무엇을 하라는 것인지 모르겠다
  const s = clone(BOT); s.calendar.marks[0].lead = { label: '우유 대목', icon: '🏮', weekday: '일', count: 1, only: true, note: '우유 주문이 온다' };
  const id = (d) => look(at(2026, 9, d, {}, s), 'lead_id', s), m = C.monthView(s, at(2026, 9, 1, {}, s), {}), h = V.calHtml(C.calView(s, at(2026, 9, 13, {}, s), {}));
  ck('하루만 — 바로 앞 일요일 하루에만 lead_id, 달에도 그 칸 하나', J([12, 13, 14, 18, 19].map(id)) === '["","fair","","",""]' && J(m.cells.filter((c) => c.lead).map((c) => c.dom)) === '[13]' && m.cells[12].lead.head && m.cells[12].lead.tail, J(m.cells.filter((c) => c.lead).map((c) => [c.dom, c.lead])));
  ck('하루만 — 제 그림, 고른 날의 설명, 위 줄은 오늘이라고', h.includes('🏮<span> 우유 대목') && h.includes('우유 대목 — 우유 주문이 온다') && h.includes('오늘 우유 대목') && !h.includes('📈'), h.slice(0, 900));
  const n = (y, mo, d, x = s) => { const st = at(y, mo, d, {}, x); return [look(st, 'lead_next_id', x), look(st, 'lead_next', x), look(st, 'lead_next_in', x)]; };
  ck('다음 대목까지 며칠 — 하루짜리는 그날, 띠는 시작하는 날. 오늘 것은 안 센다', J([n(2026, 9, 1), n(2026, 9, 12), n(2026, 9, 13), n(2026, 9, 1, S)]) === J([['fair', '우유 대목', 12], ['fair', '우유 대목', 1], ['fair', '우유 대목', 364], ['fair', '축제 대목', 5]]), J([n(2026, 9, 1), n(2026, 9, 12), n(2026, 9, 13), n(2026, 9, 1, S)]));
  ck('하루만은 요일이 있어야 한다', errs((x) => { x.calendar.marks[0].lead = { label: '띠', days: 7, only: true }; }).some((p) => p.endsWith('lead.only')) && !errs((x) => { x.calendar.marks[0].lead.only = true; }).length, '');
}
{ const s = clone(BOT); s.calendar.marks[3].on = 'born'; const st = at(2027, 5, 13, {}, s), v = all(st, s); ck('한 날에 둘 — 적은 순서가 앞선 것이 day_id, 둘 다 day_ids에', v.day_id === 'my_day' && J(v.day_ids) === '["my_day","birth"]' && !!Q('expr').evaluate('has(day_ids, "birth")', E.makeLookup(s, st.vars), null) && v.day_say.includes(' / '), J(v)); }
{ const st = at(2026, 9, 17, { plans: ['온천 @171'], gold: 7 }), v = all(st); ck('다음 날 · 며칠 뒤 · AI에게 갈 글(약속까지)', v.day_next === '장날 축제' && v.day_next_in === 2 && v.day_next_kind === 'festival' && v.day_soon === '9월 19일(토) 장날 축제 · 9월 19일(토) 약속 「온천」', J(v)); const w = all(at(2026, 9, 19, { gold: 7 })); ck('오늘 글은 tell을 지금 값으로', w.day_say === '장날 축제 — 돈은 7원' && w.day_icon === '🎪' && w.day_note === '큰 장', w.day_say); }
ck('AI에게는 called의 이름', look(at(2026, 8, 9), 'day_say') === '주인의 생일' && look(at(2026, 8, 5), 'day_soon').includes('주인의 생일') && look(at(2026, 8, 9), 'day_name') === '내 생일', look(at(2026, 8, 9), 'day_say'));
ck('다음 날이 없으면 999', (() => { const s = clone(BOT); s.calendar.marks = [{ id: 'once', label: '한 번', year: 2026, month: 4, dom: 2 }]; return look(at(2026, 5, 1, {}, s), 'day_next_in', s) === 999; })(), '');
{ // 사건 · 응답까지 — 하루를 넘기면 그 아침에
  const s = clone(BOT); s.rules.events = [{ id: 'e', when: 'day_id == "fair" and hits == 0', effects: [{ set: 'hits', expr: 'hits + 1' }], notify: '장이 섰다' }]; let st = at(2026, 9, 18, {}, s); st = E.outputPhase(s, E.sendPhase(s, st, { rng: () => 0.5 }).state, { skip_day: 1 }, {}, { rng: () => 0.5 }).state;
  const send = E.sendPhase(s, st, { rng: () => 0.5 }); ck('하루가 넘어간 그 응답에서 사건이 선다. 현황에 오늘이 실린다', st.vars.hits === 1 && J(send).includes('장날 축제 — 돈은'), J([st.vars.hits]));
}
{ const st = at(2026, 9, 6), m = C.monthView(S, st, {}), c = (d) => m.cells[d - 1]; ck('달 — 종류 · 띠의 머리와 꼬리 · 웃돈 칸 · 구석 그림', c(19).marks[0].type === 'festival' && J(c(19).marks[0].perks) === '["값이 오른다"]' && c(6).lead.head && c(19).lead.tail && c(13).lead.peak && !c(14).lead.peak && c(6).marks.some((x) => x.kind === 'count' && x.label === '장터') && m.rich === true, J(c(6))); ck('옛 칸만 쓴 날은 그대로 섞인다', c(1).marks[0].label === '정산' && c(1).marks[0].type === undefined, J(c(1).marks)); }
{ const s = clone(BOT); s.calendar.counts = [{ label: '납품', icon: '🚚', in: 'gold', every: 7 }, { label: '숨음', in: '1', when: 'false' }]; s.calendar.peek = { days: 3, icon: 'ahead == 0 ? "☀️" : (ahead == 2 ? "🌧️" : "")' }; const m = C.monthView(s, at(2026, 9, 1, { gold: 3 }, s), {}); const days = m.cells.filter((c) => c.marks.some((x) => x.label === '납품')).map((c) => c.dom); ck('계산한 날 — 사흘 뒤부터 이레마다, 앞날 그림은 ahead로', J(days) === '[4,11,18,25]' && J(m.cells.slice(0, 4).map((c) => c.peek)) === '["☀️","","🌧️",""]' && !J(m).includes('숨음'), J(days)); }
{ const y = C.yearView(S, at(2026, 9, 1)).months; ck('한 해 — 시작한 달부터 열두 달, 이듬해 3월까지. 구석 그림만인 날은 뺀다', y.length === 12 && y[0].month === 4 && y[0].year === 2026 && y[11].month === 3 && y[11].year === 2027 && y[5].now && y[4].past && y[4].items.some((x) => x.label === '여름 휴가' && x.of === 3) && !J(y).includes('장터') && y[5].items[0].lead === '우유', J(y[5])); const n = C.yearView(S, at(2027, 5, 1)).months; ck('해가 바뀌면 다음 열두 달', n[0].year === 2027 && n[1].now, ''); }
{ const s = clone(BOT); s.calendar.picks = [{ var: 'my', label: '내 생일', icon: '🎂' }, { var: 'born', label: '앤 태어난 날', year: true, when: 'born == ""' }]; const st = at(2026, 9, 1, {}, s), d = { year: 2026, month: 9, dom: 5 }; ck('날 정하기 — 고르고, 같은 날을 또 고르면 지운다. 조건이 안 맞는 단추는 없다', J(C.pickDay(s, st, 0, d).value) === '"09-05"' && C.pickDay(s, st, 0, { year: 2026, month: 8, dom: 9 }).value === '' && !C.pickDay(s, st, 1, d).ok && C.pickDay(s, at(2026, 9, 1, { born: '' }, s), 1, d).value === '2026-09-05', ''); }
{ const s = clone(BOT); s.calendar.marks[0].label = '<img src=x onerror=1>'; s.calendar.marks[0].note = '"><b>'; const st = at(2026, 9, 19, { plans: ['<i>약속</i> @171'] }, s), h = V.calHtml({ ...C.calView(s, st, {}), draft: '"><u>' }), y = V.calHtml(C.calView(s, st, {}), C.yearView(s, st)); ck('제작자와 유저의 글은 태그가 못 된다', !/<img|<b>|<i>약속|<u>/.test(h + y), ''); }
{ // 옛 봇 — 새 칸을 안 쓰면 이름도 화면도 안 바뀐다
  const s = clone(BOT); s.promptState.template = '{gold}'; s.calendar = { list: 'plans', marks: [{ label: '생일', month: 9, dom: 19, note: '메모' }, { label: '정산', dom: 1 }, { label: '장날', weekday: '일' }] }; const st = at(2026, 9, 19, {}, s), m = C.monthView(s, st, {});
  ck('옛 달력 봇 — 조건식 이름이 안 생기고, 칸의 모양도 그대로', look(st, 'day_id', s) === undefined && !C.richCalendar(s) && J(m.cells[18]) === '{"dom":19,"weekday":5,"today":true,"marks":[{"kind":"mark","label":"생일","note":"메모"}]}' && !('rich' in m) && validateSchema(s).ok, J(m.cells[18]));
  const own = clone(BOT); own.vars.push({ id: 'day_id', label: '내 것', type: 'text', init: '내 값' }); ck('같은 이름의 변수가 있으면 그쪽이 이긴다 — 검사기가 알린다', look(at(2026, 9, 19, {}, own), 'day_id', own) === '내 값' && validateSchema(own).warnings.some((w) => /day_id/.test(w.msg)), '');
}
{ // 검사기
  const g = [errs((s) => { s.calendar.marks[0].kind = 'x'; }), errs((s) => { s.calendar.marks[0].nth = 6; }), errs((s) => { delete s.calendar.marks[0].weekday; }), errs((s) => { s.calendar.marks[1].id = 'fair'; }), errs((s) => { s.calendar.marks[1].id = '한글'; }), errs((s) => { s.calendar.marks[3].on = 'gold'; }), errs((s) => { s.calendar.marks[3].on = 'nope'; }), errs((s) => { delete s.calendar.marks[5].on; }),
    errs((s) => { s.calendar.marks[1].days = 40; }), errs((s) => { s.calendar.marks[0].lead = { label: '띠' }; }), errs((s) => { s.calendar.marks[0].when = 'day_id == "x"'; }), errs((s) => { s.calendar.counts = [{ label: '셈', in: 'nope' }]; }), errs((s) => { s.calendar.picks = [{ label: '내 날', var: 'gold' }]; }), errs((s) => { s.calendar.peek = { icon: 'ahead + nope' }; }), errs((s) => { s.calendar.marks[0].tell = '{nope}'; })];
  ck('검사기 — 잘못 적은 자리마다 오류', g.every((x) => x.length > 0), J(g.map((x) => x.length)));
  ck('검사기 — 안 읽는 칸과 AI에게 안 가는 글은 경고', warns((s) => { delete s.calendar.marks[0].id; }).some((p) => /tell/.test(p)) && warns((s) => { s.calendar.marks[3].month = 3; }).length > 0, '');
  ck('조건식에서 day_*를 쓰는 봇이 검사를 지난다', !errs((s) => { s.rules.events = [{ id: 'e', when: 'day_kind == "holiday" and day_next_in < 3 and lead_id != ""', effects: [], notify: '쉬는 날' }]; }).length, '');
  const t0 = process.hrtime.bigint(), st = at(2026, 9, 1); for (let i = 0; i < 400; i++) look(st, 'day_id'); const ms = Number(process.hrtime.bigint() - t0) / 1e6; ck('400번 물어도 0.4초 안', ms < 400, `${ms.toFixed(0)}ms`);
}
{ // 일력과 key
  const s = clone(BOT); s.papers = { on: true, items: [{ id: 'am', look: 'day', when: 'day_id != ""', key: 'day_id', title: '{day_name}', sub: '{day_note}', icon: '{day_icon}', lamps: 'day_kind == "festival"', fall: '{month == 9 ? "leaf" : ""}', ink: '{day_kind == "birthday" ? "pink" : "red"}' }] };
  s.calendar.marks.push({ id: 'after', label: '뒤풀이', month: 9, dom: 20 }); ck('일력 봇 — 검사 오류 없음', !validateSchema(s).errors.length, J(validateSchema(s).errors));
  let st = at(2026, 9, 17, {}, s); const day = () => { st = E.outputPhase(s, E.sendPhase(s, st, { rng: () => 0.5 }).state, { skip_day: 1 }, {}, { rng: () => 0.5 }).state; return (st.papers?.now || []).map((x) => [x.title, x.cal?.[0]?.[2], x.cal?.[1]?.[2], x.lamps || 0, x.fall || '']); };
  const g = [day(), day(), day(), day()]; ck('일력 — 그날 아침 한 장, 이어지는 다른 날에는 다시', J(g) === '[[],[["장날 축제",18,19,1,"leaf"]],[["뒤풀이",19,20,0,"leaf"]],[]]', J(g));
  const d = { id: 'am', look: 'day', title: '수확제', sub: '<b>', icon: '🌾', cal: [[2026, 9, 18, '금'], [2026, 9, 19, '토']], lamps: 1, fall: 'leaf' }, h = PV.showHtml(d); ck('일력의 그림 — 어제와 오늘 두 장, 등불, 태그가 못 되는 글', (h.match(/ppr-leaf/g) || []).length === 2 && /토요일/.test(h) && /ppr-lamps/.test(h) && !/<b>/.test(h.replace(/<b class/g, '')), h.slice(0, 200));
  const r = PV.messageRules({ day: false }).join(''), r2 = PV.messageRules({ day: true }).join(''); ck('일력 규칙은 일력이 뜰 때만 메시지에', !/ppr-pad|ppr-lamps/.test(r) && /ppr-pad/.test(r2) && r2.length - r.length > 5000, `${r.length} · ${r2.length}`);
  ck('검사기 — 일력의 색과 흩날리는 것', errs((x) => { x.papers = { on: true, items: [{ id: 'a', look: 'day', when: 'gold > 1', fall: 'rain' }] }; }).length > 0 && errs((x) => { delete x.time; x.calendar = undefined; x.promptState.template = '{gold}'; x.rules.onTurn = []; x.papers = { on: true, items: [{ id: 'a', look: 'day', when: 'gold > 1' }] }; }).some((p) => /look/.test(p)), '');
}
for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ' → ' + String(x).slice(0, 700)}`);
const bad = R.filter((r) => !r[0]).length; console.log(`test-days: ${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
