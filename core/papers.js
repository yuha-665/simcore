// 🧾 결과 종이 (v1.64.0) — 단추를 누른 결과를 영수증 · 상자 · 쪽지 · 증명서로. 일력(day, v1.65.0)은 특별한 날 아침에 한 장 뜯긴다. 규칙 · 찍기 · 검증. 그림은 paperview.js. 설계: docs/plans/2026-12-26-결과-종이.md
//
//   · **옵트인** — papers.on === true이고 종이가 하나라도 있을 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다.
//   · 화면에만 있다. AI에게는 아무것도 안 간다 — 한 일은 액션의 inject가 이미 전한다.
//   · 글은 누른 그 자리의 값으로 굳혀 상태에 둔다. 리롤 · 메시지 삭제에 같이 되돌아간다.
//
// 스키마:
//   papers: { on, maker?, sound?,
//     items: [{ id, after?: [액션 id], when?(식), key?(식 — 값이 바뀔 때마다 다시), look?: 'receipt' | 'box' | 'memo' | 'cert' | 'day' | 'photo' | 'letter', title?, sub?, icon?, rows?: [{ label, value, when? } | { line: true }], total?: { label, value },
//       bars?: [{ label, have(식), show?, when? }], gauge?: { have, need }, stamp?: [{ text, when?, tone?: 'red' | 'blue' }], badge?: [{ text, when? }], note?,
//       text?, amount?, more?, sign?, seal?, old?: { title, text, amount, more, sign }, photo?: { bg?, note?, max?, people: [{ img, x, y, when?, by? }] },   // 이 줄은 증명서만(photo는 사진에서도)
//       ink?: 'red' | 'blue' | 'pink', fall?: 'petal' | 'leaf' | 'snow' | 'drop' | 'spark' | 'star', lamps?(식) }] }   // 이 줄은 일력만. 날짜는 그날의 것이 저절로
//   look: 'letter'(손편지, v1.73.0)는 화면에 뜨는 종이가 아니라 부탁이다 — 때가 되면 모델에게 편지를 쓰게 하고(from 쓸 사람들 · ask 무엇을), 답에서 거둬 state.papers.box에 모은다. 그림은 letters.js
//   after가 있으면 그 액션이 처리된 뒤(when은 거르는 조건), 없으면 when이 새로 참이 될 때.
//   after가 있는 종이의 식과 글에서는 was_이름 = 누르기 전의 값.
//   state.papers = { on: { id: 1 }(when이 지금 참), now: [{ …종이, p }](이번 글에 뜰 것 — p 0 첫 쪽 · 1 마지막 쪽), wait: [종이](화면에서 나온 것), first?: 1(아직 지금 값을 안 적었다) }

const { evaluate, truthy } = require('./expr');
const { timeConfig, calendarOf, EPOCH_KEY, MIN_PER_DAY } = require('./time');
const letterMod = require('./letters');

const LOOKS = ['receipt', 'box', 'memo', 'cert', 'day', 'photo', 'letter'], TONES = ['red', 'blue'], INKS = ['red', 'blue', 'pink'], FALLS = ['petal', 'leaf', 'snow', 'drop', 'spark', 'star'], WAS = 'was_';
const CAPS = { ITEMS: 40, ROWS: 14, BARS: 4, PEOPLE: 60, SHOWN: 4, NOW: 4, LINE: 60, TEXT: 240 };

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const listOf = (x) => (Array.isArray(x) ? x : isObj(x) ? [x] : []);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다
/** 네 자리부터 쉼표 — 줄의 값과 큰 숫자에만(날짜가 든 제목에는 안 쓴다) */
const comma = (s) => s.replace(/(?<![\d.])\d{4,}/g, (m) => m.replace(/\B(?=(\d{3})+$)/g, ','));

/** 설정 — 꺼져 있거나 쓸 종이가 없으면 null */
function paperConfig(schema) {
  // 관계 단계(bond.js, v1.67.0)의 카드도 이 통로로 나간다 — 종이를 안 켠 봇이면 종이 없이 통로만 연다
  const tie = isObj(schema?.bonds) && schema.bonds.on === true, s = isObj(schema?.papers) && schema.papers.on === true && Array.isArray(schema.papers.items) ? schema.papers : tie ? { items: [] } : null;
  if (!s) return null;
  const seen = new Set(), items = [];
  for (const x of s.items) {
    if (!isObj(x) || !filled(x.id) || seen.has(x.id)) continue;
    const after = Array.isArray(x.after) ? x.after.filter(filled) : filled(x.after) ? [x.after] : [];
    if (!after.length && !filled(x.when)) continue;
    seen.add(x.id);
    items.push({ ...x, after, look: LOOKS.includes(x.look) ? x.look : 'receipt' });
  }
  return items.length || tie ? { maker: filled(s.maker) ? s.maker.trim() : filled(schema.meta?.name) ? schema.meta.name.trim() : '', sound: s.sound !== false && !(tie && s !== schema.papers && schema.bonds.sound === false), items } : null;
}

/** 켠 봇에만 자리를 만든다 */
function ensurePapers(schema, state) {
  if (!paperConfig(schema)) return;
  const P = isObj(state.papers) ? state.papers : (state.papers = { first: 1 });
  if (!isObj(P.on)) P.on = {};
  for (const k of ['now', 'wait', ...(hasLetters(schema) ? ['box'] : [])]) if (!Array.isArray(P[k])) P[k] = [];
}
/** 손편지를 쓰는 봇인가 (v1.73.0) */
const hasLetters = (schema) => !!paperConfig(schema)?.items.some((it) => it.look === 'letter');

/** 지금 값 + was_(누르기 전 값) */
function peek(schema, vars, before) {
  const now = E().makeLookup(schema, vars);
  if (!before) return now;
  const was = E().makeLookup(schema, before), own = new Set([...(schema.vars || []), ...(schema.derived || [])].map((v) => v?.id));
  return (n) => (typeof n === 'string' && n.startsWith(WAS) && !own.has(n) ? was(n.slice(WAS.length)) : now(n));
}

/** 일력에 찍을 날 — 뜯기는 어제와 오늘 [[년, 월, 일, 요일], [년, 월, 일, 요일]]. 시간 체계가 없으면 null */
function leaves(schema, vars) {
  const t = timeConfig(schema);
  if (!t) return null;
  const at = (e) => { const c = calendarOf(e, t.calendar); return [c.y, c.m, c.d, t.weekdays[c.wd]]; }, now = Number(vars?.[EPOCH_KEY] ?? t.startEpoch);
  return [at(now - MIN_PER_DAY), at(now)];
}

/** 종이 한 장을 지금 값으로 채운다 — 빈 칸은 안 싣는다(상태에 남는 것이라 작게). all = 조건을 안 따진다(편집기 미리 보기) */
function fill(cfg, it, look, all = false, days = null) {
  const { renderTemplate } = E(), cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const say = (t, n = CAPS.LINE) => (filled(t) ? cut(String(renderTemplate(t, look)).trim(), n) : ''), big = (t) => comma(say(t));
  const yes = (w) => all || !filled(w) || truthy(evaluate(w, look, null)), num = (x) => { const v = Number(typeof x === 'number' ? x : filled(x) ? evaluate(x, look, null) : 0); return Number.isFinite(v) ? v : 0; };
  const pick = (l) => listOf(l).find((x) => filled(x.text) && yes(x.when)), d = { id: it.id, look: it.look }, put = (k, v) => { if (v !== '' && v != null) d[k] = v; };
  put('title', say(it.title) || cfg.maker); put('sub', say(it.sub)); put('icon', say(it.icon, 8)); put('note', say(it.note));
  const rows = [];
  for (const r of listOf(it.rows).slice(0, CAPS.ROWS * 2)) {
    if (!isObj(r) || !yes(r.when)) continue;
    if (r.line === true) { if (rows.length && rows[rows.length - 1] !== 0) rows.push(0); } else rows.push([say(r.label), big(r.value)]);
  }
  while (rows[rows.length - 1] === 0) rows.pop();
  if (rows.length) d.rows = rows.slice(0, CAPS.ROWS);
  if (isObj(it.total)) d.total = [say(it.total.label), big(it.total.value)];
  const bars = listOf(it.bars).filter((b) => isObj(b) && yes(b.when)).slice(0, CAPS.BARS).map((b) => { const v = num(b.have); return [say(b.label), v, big(b.show) || comma(String(Math.round(v * 10) / 10))]; });
  if (bars.length) d.bars = bars;
  if (isObj(it.gauge)) d.gauge = [num(it.gauge.have), num(it.gauge.need)];
  const stamp = pick(it.stamp), badge = pick(it.badge);
  if (stamp) d.stamp = [say(stamp.text, 12), stamp.tone === 'blue' ? 1 : 0];
  if (badge) d.badge = say(badge.text, 40);
  if (it.look === 'day') { if (days) d.cal = days; const ink = say(it.ink, 8), fall = say(it.fall, 8); if (INKS.includes(ink)) d.ink = ink; if (FALLS.includes(fall)) d.fall = fall; if (filled(it.lamps) && yes(it.lamps)) d.lamps = 1; }
  if (it.look === 'cert') {
    const page = (o) => Object.fromEntries([['title', say(o.title)], ['text', say(o.text, CAPS.TEXT)], ['amount', big(o.amount)], ['more', say(o.more, CAPS.TEXT)], ['sign', say(o.sign)]].filter(([, v]) => v !== ''));
    Object.assign(d, page({ ...it, title: it.title })); put('seal', say(it.seal, 12)); d.title ??= cfg.maker;
    if (isObj(it.old)) d.old = page(it.old);
  }
  if (it.look === 'cert' || it.look === 'photo') {   // 사진 (v1.68.0에서 모양 하나로 떼었다) — 증명서에는 붙고, 사진은 그것 한 장이다
    if (isObj(it.photo)) {
      const who = listOf(it.photo.people).filter((p) => isObj(p) && filled(p.img) && yes(p.when)).map((p, i) => [say(p.img, 120), num(p.x ?? 50), num(p.y ?? 22), p.by == null ? 0 : num(p.by), i]);
      const max = Math.max(1, Math.min(CAPS.SHOWN, Math.floor(num(it.photo.max ?? CAPS.SHOWN)) || 1));
      const bg = say(it.photo.bg, 120), note = say(it.photo.note), people = who.sort((a, b) => b[3] - a[3] || a[4] - b[4]).slice(0, max).map(([img, x, y]) => [img, x, y]);
      if (people.length || (bg && it.look === 'photo')) d.photo = { ...(bg ? { bg } : {}), ...(note ? { note } : {}), people };
    }
  }
  return d;
}

function add(schema, state, cfg, it, look, where) {
  try {
    if (it.look === 'letter') {   // 부탁만 적어 둔다 — 이번(전송 단계) 또는 다음 답에서 쓴다
      const say = (t, n) => (filled(t) ? String(E().renderTemplate(t, look)).trim().slice(0, n) : '');
      state.papers.ask = [...(state.papers.ask || []).filter((x) => x.id !== it.id), { id: it.id, from: say(it.from, 200), ask: say(it.ask, 600), why: say(it.title, CAPS.LINE) }].slice(-2);
      return;
    }
    const d = fill(cfg, it, look, false, it.look === 'day' ? leaves(schema, state.vars) : null), P = state.papers;
    if (where === 'panel') P.wait = [...P.wait.filter((x) => x.id !== it.id), d].slice(-CAPS.NOW);   // 연달아 누르면 마지막 것만
    else P.now = [...P.now, { ...d, p: where === 'send' ? 0 : 1 }].slice(0, CAPS.NOW);
  } catch (e) { E().failLine(state, `결과 종이 ${it.id}`, e); }
}
/** when이 참인 동안의 이름표 — key가 있으면 그 값. 바뀌면 다시 나온다 */
const keyOf = (state, it, look) => { if (!filled(it.key)) return 1; try { return `k:${evaluate(it.key, look, null)}`; } catch (e) { E().failLine(state, `결과 종이 ${it.id}`, e); return 1; } };
const holds = (state, it, look) => { try { return truthy(evaluate(it.when, look, null)); } catch (e) { E().failLine(state, `결과 종이 ${it.id}`, e); return null; } };

/** 지금 참인 조건을 적어 둔다 — 막 켰을 때 벌써 참인 것이 튀어나오지 않게. 효과를 내기 전에 부른다 */
function basePapers(schema, state) {
  const P = state.papers, cfg = P?.first ? paperConfig(schema) : null;
  if (!cfg) return;
  delete P.first;
  const look = peek(schema, state.vars);
  for (const it of cfg.items) if (!it.after.length && holds(state, it, look)) P.on[it.id] = keyOf(state, it, look);
}
/** 전송 단계 첫머리 — 화면에서 나왔는데 못 띄운 것은 이번 답의 첫 쪽에 */
function beginPapers(schema, state) {
  const P = state.papers;
  if (!P) return;
  basePapers(schema, state);
  P.now = P.wait.splice(0).map((d) => ({ ...d, p: 0 }));
}
/** 이 액션 뒤에 나올 종이가 있나 — 있을 때만 누르기 전 값을 떠 둔다 */
const wantsPaper = (schema, state, actionId) => !!state.papers && !!paperConfig(schema)?.items.some((it) => it.after.includes(actionId));
/** 액션이 처리된 직후. before = 누르기 전의 변수들. where = 'send' · 'out' · 'panel' */
function firePapers(schema, state, actionId, before, where) {
  const cfg = state.papers ? paperConfig(schema) : null;
  if (!cfg) return;
  const look = peek(schema, state.vars, before);
  for (const it of cfg.items) if (it.after.includes(actionId) && (!filled(it.when) || holds(state, it, look))) add(schema, state, cfg, it, look, where);
}
/** when만 있는 종이 — 새로 참이 됐나 */
function sweepPapers(schema, state, where) {
  const P = state.papers, cfg = P ? paperConfig(schema) : null;
  if (!cfg) return;
  if (P.first) { basePapers(schema, state); return; }
  const look = peek(schema, state.vars);
  for (const it of cfg.items) {
    if (it.after.length) continue;
    const now = holds(state, it, look);
    if (now === null) continue;
    const key = now ? keyOf(state, it, look) : null;
    if (now && P.on[it.id] !== key) add(schema, state, cfg, it, look, where);
    if (now) P.on[it.id] = key; else delete P.on[it.id];
  }
}

/** 편지를 쓰라는 줄 (v1.73.0) — 부탁이 있는 답에만. 없으면 '' */
const askLetters = (state) => (state.papers?.ask || []).map((x) => letterMod.askLine(x.from, x.ask)).join('\n');
/** 답에서 편지를 거둔다. 부탁했는데 한 통도 안 왔으면 다음 답에 한 번만 더 부탁한다. names = 표식의 이름 → 보일 이름(vn.names) */
function takeLetters(schema, state, text) {
  const P = state.papers;
  if (!P || !hasLetters(schema)) return 0;
  const list = letterMod.find(text).filter((l) => l.text), asked = P.ask || [];
  delete P.ask;
  if (!list.length) { const again = asked.filter((x) => !x.n).map((x) => ({ ...x, n: 1 })); if (again.length) P.ask = again; return 0; }
  const t = timeConfig(schema), c = t ? calendarOf(Number(state.vars?.[EPOCH_KEY] ?? t.startEpoch), t.calendar) : null, day = c ? `${c.y}년 ${c.m}월 ${c.d}일` : '', why = asked[0]?.why || '';
  P.box = [...(P.box || []), ...list.map((l) => ({ w: letterMod.nameOf(schema.vn?.names, l.who), t: l.text, ...(day ? { d: day } : {}), ...(why ? { y: why } : {}) }))].slice(-letterMod.CAPS.KEEP);
  return list.length;
}

/** 이번 글에 뜰 것 */
function papersOf(schema, state) { const cfg = state?.papers?.now?.length ? paperConfig(schema) : null; return cfg ? { cfg, list: state.papers.now } : null; }
/** 화면에서 나온 것을 거기서 바로 띄우려고 꺼낸다 */
function takePapers(schema, state) { const cfg = state?.papers?.wait?.length ? paperConfig(schema) : null; return cfg ? { cfg, list: state.papers.wait.splice(0).map((d) => ({ ...d, p: 0 })) } : null; }

// ── 검증 · 변수 쓰임 ─────────────────────────────────────────

/** 종이 하나의 식과 글을 차례로 — 검증과 편집기의 변수 쓰임이 같이 쓴다 */
function walk(it, { ex, tpl }) {
  const ask = (l, k, at) => listOf(l).forEach((x, i) => { if (isObj(x)) { for (const n of k) tpl(x[n], `${at}[${i}].${n}`); ex(x.when, `${at}[${i}].when`); } });
  ex(it.when, 'when'); ex(it.key, 'key'); ex(it.lamps, 'lamps');
  for (const k of ['title', 'sub', 'icon', 'note', 'text', 'amount', 'more', 'sign', 'seal', 'ink', 'fall', 'from', 'ask']) tpl(it[k], k);
  ask(it.rows, ['label', 'value'], 'rows'); ask(it.stamp, ['text'], 'stamp'); ask(it.badge, ['text'], 'badge'); ask(it.bars, ['label', 'show'], 'bars');
  listOf(it.bars).forEach((b, i) => ex(b?.have, `bars[${i}].have`));
  if (isObj(it.total)) for (const k of ['label', 'value']) tpl(it.total[k], `total.${k}`);
  if (isObj(it.gauge)) for (const k of ['have', 'need']) ex(it.gauge[k], `gauge.${k}`);
  if (isObj(it.old)) for (const k of ['title', 'text', 'amount', 'more', 'sign']) tpl(it.old[k], `old.${k}`);
  if (isObj(it.photo)) { for (const k of ['bg', 'note']) tpl(it.photo[k], `photo.${k}`); listOf(it.photo.people).forEach((p, i) => { if (isObj(p)) { tpl(p.img, `photo.people[${i}].img`); ex(p.when, `photo.people[${i}].when`); ex(p.by, `photo.people[${i}].by`); } }); }
}

function validatePapers(schema, { allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const s = schema.papers, P = '$.papers';
  if (s == null) return;
  if (!isObj(s)) { err(P, '결과 종이(papers)는 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  if (s.maker != null && typeof s.maker !== 'string') err(`${P}.maker`, '문자열이어야 해요');
  if (s.sound != null && typeof s.sound !== 'boolean') err(`${P}.sound`, 'sound는 true/false예요');
  if (!Array.isArray(s.items)) { err(`${P}.items`, 'items는 종이의 배열이에요'); return; }
  if (s.items.length > CAPS.ITEMS) err(`${P}.items`, `종이는 ${CAPS.ITEMS}개까지예요`);
  if (s.on === true && !s.items.length) warn(`${P}.items`, '종이가 하나도 없어요');
  const seen = new Set(), acts = new Set((schema.actions || []).map((a) => a?.id)), withWas = new Set([...allIds, ...[...allIds].map((x) => WAS + x)]);
  s.items.forEach((it, i) => {
    const at = `${P}.items[${i}]`;
    if (!isObj(it)) { err(at, '종이는 { id, look, … } 객체예요'); return; }
    if (!filled(it.id)) err(`${at}.id`, '종이마다 id가 필요해요'); else if (seen.has(it.id)) err(`${at}.id`, `같은 id '${it.id}'가 둘이에요`); else seen.add(it.id);
    if (it.look != null && !LOOKS.includes(it.look)) err(`${at}.look`, `look은 ${LOOKS.join(' · ')} 중 하나예요`);
    const after = Array.isArray(it.after) ? it.after : it.after == null ? [] : [it.after], ids = after.length ? withWas : allIds;
    for (const a of after) if (!acts.has(a)) err(`${at}.after`, `'${a}'라는 액션이 없어요`);
    if (!after.length && !filled(it.when)) err(at, '언제 나오는지가 없어요 — after(이 단추를 누른 뒤)나 when(이 조건이 새로 참이 될 때)을 적어요');
    const text = (x, k) => { if (x == null) return; if (typeof x !== 'string') err(`${at}.${k}`, '문자열이어야 해요'); else checkTemplateRefs(x, `${at}.${k}`, ids, err); };
    const expr = (x, k) => { if (x == null || typeof x === 'number') return; if (!filled(x)) err(`${at}.${k}`, '표현식 문자열이어야 해요'); else checkExpr(x, `${at}.${k}`, ids, err, { allowRand: false }); };
    walk(it, { ex: expr, tpl: text });
    for (const [k, l] of [['rows', it.rows], ['bars', it.bars]]) if (l != null && !Array.isArray(l)) err(`${at}.${k}`, `${k}는 배열이에요`);
    if (Array.isArray(it.rows) && it.rows.filter((r) => r?.line !== true).length > CAPS.ROWS) warn(`${at}.rows`, `줄은 ${CAPS.ROWS}개까지 보여요`);
    listOf(it.stamp).forEach((x, j) => { if (x?.tone != null && !TONES.includes(x.tone)) err(`${at}.stamp[${j}].tone`, `tone은 ${TONES.join(' · ')} 중 하나예요`); });
    if (isObj(it.gauge) && (it.gauge.have == null || it.gauge.need == null)) err(`${at}.gauge`, 'gauge는 { have, need } 둘 다 적어요');
    if (it.key != null && after.length) warn(`${at}.key`, 'key는 단추 없이 나오는 종이에서만 읽어요');
    if (it.look === 'day' && !timeConfig(schema)) err(`${at}.look`, '일력은 시간 체계(time)가 켜져 있어야 해요');
    for (const [k, l] of [['ink', INKS], ['fall', FALLS]]) if (filled(it[k]) && !it[k].includes('{') && !l.includes(it[k])) err(`${at}.${k}`, `${k}는 ${l.join(' · ')} 중 하나예요`);
    if (it.look !== 'day') for (const k of ['ink', 'fall', 'lamps']) if (it[k] != null) warn(`${at}.${k}`, `${k}는 일력(look: 'day')에서만 보여요`);
    if (it.look === 'letter') { if (!filled(it.ask)) warn(`${at}.ask`, '무엇을 쓰라고 할지(ask)를 적어요 — 안 적으면 편지가 다 비슷해져요'); } else for (const k of ['from', 'ask']) if (it[k] != null) warn(`${at}.${k}`, `${k}은 손편지(look: 'letter')에서만 읽어요`);
    if (it.look === 'photo' && !isObj(it.photo)) err(`${at}.photo`, '사진(look: \'photo\')에는 photo가 있어야 해요 — { bg, people: [{ img, x, y }] }');
    if (it.look !== 'cert') for (const k of ['old', ...(it.look === 'photo' ? [] : ['photo']), 'seal', 'sign', 'text', 'amount', 'more']) if (it[k] != null) warn(`${at}.${k}`, `${k}는 증명서(look: 'cert')에서만 보여요`);
    if (isObj(it.photo)) { const l = it.photo.people; if (it.photo.max != null && !(it.photo.max >= 1 && it.photo.max <= CAPS.SHOWN)) err(`${at}.photo.max`, `사진에는 1~${CAPS.SHOWN}명이에요`); if (!Array.isArray(l) || !l.length) err(`${at}.photo.people`, '사진에 넣을 사람을 적어요 — [{ img, x, y }]'); else l.forEach((p, j) => { for (const k of ['x', 'y']) if (p?.[k] != null && (typeof p[k] !== 'number' || p[k] < 0 || p[k] > 100)) err(`${at}.photo.people[${j}].${k}`, '두 눈 사이의 자리예요 — 그림의 0~100%'); }); }
  });
}

/** 식 · 글 · 액션을 쓰는 자리를 차례로 부른다 — 편집기의 변수 쓰임 · 삭제 막기 */
function paperRefs(S, { ex, tpl }) {
  for (const it of Array.isArray(S?.items) ? S.items : []) if (isObj(it)) { const at = filled(it.title) ? it.title : it.id || '종이', bare = (x) => (typeof x === 'string' ? x.replace(/\bwas_(?=\w)/g, '') : x); walk(it, { ex: (x) => ex(bare(x), at), tpl: (x) => tpl(bare(x), at) }); }
}

module.exports = { LOOKS, TONES, INKS, FALLS, WAS, leaves, CAPS, paperConfig, ensurePapers, basePapers, beginPapers, wantsPaper, firePapers, sweepPapers, papersOf, takePapers, hasLetters, askLetters, takeLetters, fill, peek, validatePapers, paperRefs };
