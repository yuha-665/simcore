// 🔴 라이브 방송 (v1.42.0) — 규칙 · 상태 · 프롬프트. 그림은 streamview.js, 무대는 vn.js. 설계: docs/design-바이오로이드-라이브.md
//
//   · **옵트인** — stream.on === true 일 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다. VN을 켠 봇에서만 쓴다.
//   · 시청자 수 · 후원이 있는지 · 얼마인지는 시스템이 정하고, AI는 채팅 글만 쓴다.
//   · 그 응답이 라이브였는지는 응답 단계 첫머리에 찍는다(state.stream.live) — 켜고 꺼도 이미 나온 글의 모양은 안 바뀐다.
//   · 채팅은 state.stream에 산다(스냅샷과 함께 되감긴다). 턴 갱신은 기존 보조 호출에 얹고, [채팅 갱신]만 따로 부른다.
//
// 스키마:
//   stream: { on, when(라이브인가 — 식), title, host?, with?(함께 나오는 사람 — 글, v1.45.0), topic?, sub?(글), viewers?(식), lines?(8~12 → 수 또는 [적게, 많게]), guide?, css?,
//     gift?: { when, amount, unit?, effects? }                 이번 응답에 시청자 후원 한 건
//     send?: { as: 'staff' | 'viewer', name?, chat?, give?: { var, amounts, unit?, into?, effects? } }   내가 보내기
//     actions?: [액션 id],                                      라이브 동안 단추 칸에 더 둘 액션(끝내기 등)
//     fx?: { … } }                                              후원 연출 · 목표 · 영수증 · 채팅 모양 (v1.62.0, castfx.js) — 안 적으면 지금까지와 한 글자도 안 다르다
//   gift는 조건식 대신 추첨으로도 된다 (v1.62.0): { chance: 60(%), table: [{ amount, weight, when? }], unit?, effects? } — 다음 응답에 올 것을 응답 단계 끝에서 굴려 상태에 적어 둔다(리롤해도 같은 금액)
//   후원 효과(gift.effects · give.effects)의 식에서 gift는 이번 금액이다 (v1.62.0)
//   state.stream = { seq, chat: [{ i, k: 'c' | 'g' | 'me', w, b, a?, u? }], live: { title, host, with?, topic, sub, viewers, from, more? } | null, out: [...], me? }
//     fx를 켠 봇은 여기에 더: next(다음 응답의 후원), show{ no, gifts: [{ i, w, a, k, t }], sum, views, lines, bigs, goal? } = 이번 방송의 기록, live.no · live.pins · live.goal · live.end
//     from = 이번 응답의 첫 줄, more = 그 뒤 [채팅 갱신]으로 받은 첫 줄 (v1.45.0 — 앞 판은 from을 옮기고 all: 1을 달았다)

const { evaluate, truthy } = require('./expr');
const fxMod = require('./castfx');

const CAPS = { KEEP: 40, WHO: 12, TEXT: 80, SAY: 120, OUT: 3, LINES: [1, 16], AMOUNTS: 6, MAX_ON: 3, SHOW: 14, INJECT: 5 };
const DEF_LINES = [8, 12];

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const cut = (s, n) => [...String(s ?? '').replace(/\s+/g, ' ').trim()].slice(0, n).join('');
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다

function linesOf(x) {
  const [a, b] = Array.isArray(x) ? x : typeof x === 'number' ? [x, x] : DEF_LINES;
  const ok = (n) => Number.isInteger(n) && n >= CAPS.LINES[0] && n <= CAPS.LINES[1];
  return ok(a) && ok(b) && a <= b ? [a, b] : DEF_LINES;
}

/** 후원 표의 쓸 수 있는 줄 */
const tableOf = (g) => (Array.isArray(g?.table) ? g.table.filter((r) => isObj(r) && typeof r.amount === 'number' && r.amount > 0 && (r.weight == null || (typeof r.weight === 'number' && r.weight >= 0))) : []);

/** 설정 — 꺼져 있거나 언제 켜지는지(when)가 없으면 null */
function streamConfig(schema) {
  const s = schema?.stream;
  if (!isObj(s) || s.on !== true || !filled(s.when)) return null;
  const g = isObj(s.gift) && (tableOf(s.gift).length || (filled(s.gift.when) && s.gift.amount != null)) ? s.gift : null;
  const d = isObj(s.send) ? s.send : {}, give = isObj(d.give) && filled(d.give.var) ? d.give : null;
  const amounts = give && Array.isArray(give.amounts) ? give.amounts.filter((n) => typeof n === 'number' && n > 0).slice(0, CAPS.AMOUNTS) : [];
  return {
    when: s.when, title: s.title || '', host: s.host || '', with: s.with || '', topic: s.topic || '', sub: s.sub || '', viewers: s.viewers ?? null,
    lines: linesOf(s.lines), guide: filled(s.guide) ? s.guide.trim() : '',   // {식}을 쓸 수 있다 (v1.74.0) — 방송 종류마다 분위기를 바꾸게
    gift: g && { ...(tableOf(g).length ? { chance: g.chance ?? 100, table: tableOf(g) } : { when: g.when, amount: g.amount }), unit: g.unit || '', effects: Array.isArray(g.effects) ? g.effects : [] },
    send: {
      as: d.as === 'viewer' ? 'viewer' : 'staff', name: d.name || (d.as === 'viewer' ? '시청자' : '운영자'), chat: d.chat !== false,
      give: give && amounts.length ? { var: give.var, amounts, unit: give.unit || '', into: filled(give.into) ? give.into : null, effects: Array.isArray(give.effects) ? give.effects : [] } : null,
    },
    actions: Array.isArray(s.actions) ? s.actions.filter(filled) : [],
    fx: fxMod.fxConfig(s),
  };
}

function reader(schema, state) {
  let lk = null;
  const look = () => (lk ??= E().makeLookup(schema, state.vars));
  return {
    yes: (x) => { try { return truthy(evaluate(String(x), look(), null)); } catch { return false; } },
    num: (x) => { try { const n = Number(evaluate(String(x), look(), null)); return Number.isFinite(n) ? n : 0; } catch { return 0; } },
    say: (t, n = 60) => (filled(t) ? cut(E().renderTemplate(t, look()), n) : ''),
  };
}

function initStream() { return { seq: 1, chat: [], live: null, out: [] }; }
/** 구세이브 · 중간에 켠 봇 — 빠진 칸만 채운다 */
function ensureStream(schema, state) {
  if (!streamConfig(schema)) return null;
  const s = isObj(state.stream) ? state.stream : (state.stream = initStream());
  if (!Array.isArray(s.chat)) s.chat = [];
  if (!Array.isArray(s.out)) s.out = [];
  if (!Number.isInteger(s.seq)) s.seq = s.chat.reduce((a, c) => Math.max(a, (c?.i || 0) + 1), 1);
  if (!isObj(s.live)) s.live = null;
  return s;
}

/** 지금 라이브를 켜 둔 상태인가 — 다음 응답이 라이브로 나온다 */
function isLive(schema, state) {
  const cfg = streamConfig(schema);
  return !!cfg && !!state?.vars && reader(schema, state).yes(cfg.when);
}
/** 화면 머리에 걸 값들 — 지금 상태로 읽는다 */
function sceneOf(cfg, rd) {
  const title = rd.say(cfg.title) || '생방송', topic = rd.say(cfg.topic), co = rd.say(cfg.with, 40);
  return { title, host: rd.say(cfg.host, 20), ...(co ? { with: co } : {}), topic: topic === title ? '' : topic, sub: rd.say(cfg.sub, 24), viewers: cfg.viewers == null ? null : Math.max(0, Math.round(rd.num(cfg.viewers))) };
}
/** 이번 응답에 시청자 후원이 있나 — 상태만 보고 정한다(보조 요청과 응답 단계가 같은 답을 얻는다) */
function giftOf(cfg, rd, s) {
  if (cfg.gift?.table) return s?.next > 0 && s.live ? { amount: s.next, unit: cfg.gift.unit } : null;   // 굴려 둔 것 — 켠 첫 응답에는 없다
  if (!cfg.gift || !rd.yes(cfg.gift.when)) return null;
  const amount = Math.round(rd.num(cfg.gift.amount));
  return amount > 0 ? { amount, unit: cfg.gift.unit } : null;
}

/** 다음 응답에 올 후원을 굴린다 (v1.62.0) — 응답 단계의 끝. 방송 중이 아니면 지운다 */
function roll(schema, state, rng = Math.random) {
  const cfg = streamConfig(schema), s = state.stream, g = cfg?.gift;
  if (!g?.table || !s) return;
  const rd = reader(schema, state);
  delete s.next;
  if (!s.live || !rd.yes(cfg.when) || rng() * 100 >= rd.num(g.chance)) return;
  const rows = g.table.filter((r) => !filled(r.when) || rd.yes(r.when)), all = rows.reduce((t, r) => t + (r.weight ?? 1), 0);
  let at = rng() * all;
  const hit = rows.find((r) => (at -= r.weight ?? 1) < 0);
  if (hit) s.next = Math.round(hit.amount);
}

// ── 방송의 기록 · 목표 (v1.62.0, fx를 켠 봇만) ──
const goalNow = (cfg, rd) => { const g = cfg.fx?.goal; if (!g) return null; const need = rd.num(g.need); return need > 0 ? { label: rd.say(g.label, 30), have: Math.max(0, rd.num(g.have)), need, unit: g.unit } : null; };
/** 목표에 찬 만큼 — 이 후원의 효과를 미리 내 보고 읽는다(프롬프트가 "이번에 채운다"를 알게) */
function goalAfter(schema, state, cfg, gift) {
  if (!cfg.fx?.goal) return null;
  const now = goalNow(cfg, reader(schema, state));
  const sh = state.stream?.show, was = sh?.goal && sh.goal.label === now?.label ? sh.goal.have : now?.have;   // 앞 응답에서 본 값 — 그사이 유저가 보낸 후원으로 찼을 수 있다
  if (!now || !gift) return now && { ...now, hit: was < now.need && now.have >= now.need };
  const st = JSON.parse(JSON.stringify(state));
  E().applySets(schema, st, cfg.gift.effects, null, [], 'stream:gift', { gift: gift.amount });
  const then = goalNow(cfg, reader(schema, st));
  return { ...now, hit: !!then && then.label === now.label && was < now.need && then.have >= then.need };
}
/** 후원 한 줄을 기록에 */
function noteGift(cfg, s, line) {
  if (!cfg.fx || !s.show) return;
  const k = fxMod.kindOf(cfg.fx, line.a), sh = s.show;
  if (k === 'x') s.bigs = (s.bigs || 0) + 1;   // 대박은 컷인과 찢기가 번갈아 — 방송을 넘겨 센다
  sh.gifts.push({ i: line.i, w: line.w, a: line.a, ...(line.u ? { u: line.u } : {}), k, ...(k === 'x' ? { b: s.bigs % 2 ? 'tear' : 'cut' } : {}), t: (s.live?.no ?? 0) + (line.n ? 1 : 0) });
  if (sh.gifts.length > 60) sh.gifts.splice(0, sh.gifts.length - 60);
  sh.sum += line.a;
}
/** 응답 단계 — 이번 후원의 효과까지 낸 뒤. 목표 막대의 앞뒤와 달성을 찍는다. 반환: 달성했을 때 낼 효과 */
function settle(schema, state) {
  const cfg = streamConfig(schema), s = state.stream, sh = s?.show;
  if (!cfg?.fx || !s.live || !sh) return [];
  s.live.no = sh.no;
  sh.lines += s.chat.filter((c) => c.i >= s.live.from).length;
  if (s.live.viewers != null) { sh.views.push(s.live.viewers); if (sh.views.length > 24) sh.views.splice(0, sh.views.length - 24); }
  s.live.pins = sh.gifts.filter((g) => g.t < sh.no && fxMod.PINS[g.k] >= sh.no - g.t).reverse().slice(0, 3).map((g) => ({ w: g.w, a: g.a, ...(g.u ? { u: g.u } : {}), k: g.k, left: (fxMod.PINS[g.k] + 1 - (sh.no - g.t)) / (fxMod.PINS[g.k] + 1) }));
  const now = goalNow(cfg, reader(schema, state));
  if (!now) { delete sh.goal; return []; }
  const was = sh.goal && sh.goal.label === now.label ? sh.goal.have : s.live.goal?.have ?? now.have, hit = was < now.need && now.have >= now.need;
  s.live.goal = { ...now, was, ...(hit ? { hit: 1 } : {}) };
  sh.goal = { label: now.label, have: now.have, need: now.need, ...(hit || (sh.goal?.hit && sh.goal.label === now.label) ? { hit: 1 } : {}) };
  if (hit) sh.done = now.label;
  return hit ? cfg.fx.goal.effects : [];
}
const donorsOf = (sh) => [...sh.gifts.reduce((m, g) => m.set(g.w, (m.get(g.w) || 0) + g.a), new Map())].sort((a, b) => b[1] - a[1]);
/** 지난 방송의 영수증 — 방송이 꺼져 있을 때만. 도장: 목표를 이뤘거나 대박이 왔거나 큰 후원의 1.5배를 모았으면 대성황 */
function reportOf(schema, state) {
  const cfg = streamConfig(schema), s = state?.stream, sh = s?.show;
  if (!cfg?.fx?.receipt || !sh?.no || isLive(schema, state)) return null;
  const T = cfg.fx.tiers, big = !!sh.done || sh.gifts.some((g) => g.k === 'x') || (T[1] != null && sh.sum >= T[1] * 1.5), good = sh.gifts.some((g) => g.k !== 's') || (T[0] != null && sh.sum >= T[0]);
  return { ...sh.head, no: sh.no, views: sh.views, peak: sh.views.length ? Math.max(...sh.views) : null, lines: sh.lines, donors: donorsOf(sh), sum: sh.sum, unit: cfg.gift?.unit || cfg.send.give?.unit || '',
    goal: sh.done ? { label: sh.done, hit: true, have: 1, need: 1 } : sh.goal ? { ...sh.goal, hit: false } : null, stamp: big ? 'grand' : good ? 'good' : 'calm' };
}

const push = (s, line) => { const at = { i: s.seq++, ...line }; s.chat.push(at); if (s.chat.length > CAPS.KEEP) s.chat.splice(0, s.chat.length - CAPS.KEEP); return at; };

/** 응답 단계 첫머리 — 이 응답이 라이브인지 찍고 이번 후원을 정한다. 반환 { live, gift } */
function begin(schema, state) {
  const cfg = streamConfig(schema);
  if (!cfg) return { live: false, gift: null };
  const s = ensureStream(schema, state), rd = reader(schema, state);
  if (!rd.yes(cfg.when)) { s.live = null; for (const c of s.chat) delete c.n; return { live: false, gift: null }; }   // 보내고 바로 끈 말이 다음 방송에 '방금 한 말'로 끼지 않게
  const first = !s.live, gift = giftOf(cfg, rd, s);
  if (first) s.chat = s.chat.filter((c) => c.k === 'me' && c.n);   // 새 방송이면 지난 방송의 채팅은 비운다. 켜고 나서 보낸 말은 남긴다
  s.live = { ...sceneOf(cfg, rd), from: s.seq };
  if (cfg.fx) {
    if (first || !s.show) s.show = { no: 0, gifts: (s.show?.gifts || []).filter((g) => s.chat.some((c) => c.i === g.i)).map((g) => ({ ...g, t: 1 })), sum: 0, views: [], lines: 0 };
    if (first) s.show.sum = s.show.gifts.reduce((t, g) => t + g.a, 0);
    s.show.no++; s.live.no = s.show.no;
    s.show.head = { title: s.live.title, host: s.live.host, ...(s.live.with ? { with: s.live.with } : {}), topic: s.live.topic };
    const g = goalNow(cfg, rd);   // 효과를 내기 전의 값
    if (g) s.live.goal = g;
  }
  for (const c of s.chat) if (c.n) { s.live.from = Math.min(s.live.from, c.i); delete c.n; }   // 이 응답을 부른 내 말도 이번 것
  return { live: true, gift };
}

/** 보조가 쓴 것 → 깨끗한 줄. 플레이어 이름을 단 줄 · 빈 줄 · 같은 글은 버린다 */
function sanitize(raw, { max, mine }) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.stream) ? raw.stream : Array.isArray(raw?.chat) ? raw.chat : [];
  const out = [], seen = new Set();
  for (const x of list) {
    if (out.length >= max) break;
    const who = cut(isObj(x) ? x.who ?? x.name ?? x.author : '', CAPS.WHO), text = cut(isObj(x) ? x.text ?? x.body ?? x.msg : typeof x === 'string' ? x : '', CAPS.TEXT);
    if (!text || seen.has(text) || (who && mine.has(who))) continue;
    seen.add(text);
    out.push({ who: who || '익명', text, gift: isObj(x) && x.gift === true });
  }
  return out;
}

/** 채팅을 붙인다. gift = 이번에 정해진 후원 — 모델이 표를 안 달았으면 끝 줄에, 아예 안 왔으면 글 없는 줄로. 반환: 붙은 줄 수 */
function applyLines(schema, state, raw, { gift = null } = {}) {
  const cfg = streamConfig(schema), s = cfg && ensureStream(schema, state);
  if (!s || !s.live) return 0;
  const mine = new Set([reader(schema, state).say(cfg.send.name, CAPS.WHO), s.me].filter(Boolean));
  const list = sanitize(raw, { max: cfg.lines[1], mine });
  let at = gift ? list.findIndex((x) => x.gift) : -1;
  if (gift && at < 0) { if (!list.length) list.push({ who: '익명', text: '' }); at = list.length - 1; }
  const wait = !gift && cfg.fx && s.chat.find((c) => c.y && c.i >= s.live.from), late = wait ? list.findIndex((x) => x.gift) : -1;   // 채팅이 늦게 온 글 — 이름 없이 서 있던 후원 줄에 이름과 말을 채운다
  if (late >= 0) { const [x] = list.splice(late, 1), g = s.show?.gifts.find((q) => q.i === wait.i); Object.assign(wait, { w: x.who, b: x.text }); if (g) g.w = x.who; }
  if (wait) delete wait.y;
  list.forEach((x, k) => { const line = push(s, k === at ? { k: 'g', w: x.who, b: x.text, a: gift.amount, ...(gift.unit ? { u: gift.unit } : {}), ...(cfg.fx && !x.text ? { y: 1 } : {}) } : { k: 'c', w: x.who, b: x.text }); if (k === at) noteGift(cfg, s, line); });
  return list.length + (late >= 0 ? 1 : 0);
}

/** [채팅 갱신]으로 받은 줄 — 이번 응답의 줄은 읽는 만큼 그대로 올라오고, 새 줄은 어디를 읽고 있든 시간으로 올라온다. 반환: 붙은 줄 수 */
function applyMore(schema, state, raw) {
  const s = state.stream, first = s?.seq, n = s?.live ? applyLines(schema, state, raw) : 0;
  if (n && s.live.more == null) s.live.more = first;
  return n;
}

// ── 내가 보내기 ──────────────────────────────────────────────

/** 지금 보낼 수 있나 — { ok, why } */
function canPost(schema, state) {
  const cfg = streamConfig(schema);
  if (!cfg) return { ok: false, why: '방송 기능이 꺼져 있어요' };
  if (!isLive(schema, state)) return { ok: false, why: '방송이 꺼져 있어요' };
  if (!cfg.send.chat && !cfg.send.give) return { ok: false, why: '이 방송은 채팅을 받지 않아요' };
  return { ok: true, why: '' };
}

/**
 * 채팅 · 후원을 남긴다. 상태를 제자리에서 바꾼다. 돈과 효과는 부르는 쪽(engine.castSend)이 돌려받은 값으로 처리한다.
 * 반환 { ok: false, why } 또는 { ok: true, amount, give }
 */
function post(schema, state, { name, body, amount = 0 } = {}) {
  const can = canPost(schema, state);
  if (!can.ok) return can;
  const cfg = streamConfig(schema), s = ensureStream(schema, state), give = cfg.send.give, text = cut(body, CAPS.SAY);
  const pay = Number(amount) || 0;
  if (pay) {
    if (!give || !give.amounts.includes(pay)) return { ok: false, why: '고를 수 없는 금액이에요' };
    const have = Number(state.vars[give.var]) || 0;
    if (have < pay) return { ok: false, why: `가진 돈이 모자라요 — 지금 ${have}${give.unit}` };
  } else if (!text) return { ok: false, why: '보낼 말을 적어 주세요' };
  else if (!cfg.send.chat) return { ok: false, why: '후원할 금액을 골라 주세요' };
  if (cfg.send.as === 'viewer' && filled(name)) s.me = cut(name, CAPS.WHO);
  const who = meOf(cfg, s, reader(schema, state)), money = pay ? { a: pay, ...(give.unit ? { u: give.unit } : {}) } : {};
  const line = push(s, { k: 'me', w: who, b: text, ...money, n: 1 });
  if (pay && cfg.fx) { if (!s.show || (!s.live && s.show.no)) s.show = { no: 0, gifts: [], sum: 0, views: [], lines: 0 }; noteGift(cfg, s, line); }   // 켜고 첫 응답 전에 보낸 후원 — 지난 방송의 기록은 여기서 비운다
  s.out.push({ w: who, b: text, ...money });
  // 넘치면 후원 없는 말만 오래된 것부터 뺀다 — 돈을 낸 말은 몇 번이든 다 전한다 (v1.59.0, 네 번째부터 첫 후원이 돈만 빠지고 안 실렸다). 방금 한 말은 안 뺀다
  const extra = () => (s.out.length > CAPS.OUT ? s.out.findIndex((x, k) => !x.a && k < s.out.length - 1) : -1);
  for (let i = extra(); i >= 0; i = extra()) s.out.splice(i, 1);
  return { ok: true, why: '', amount: pay, give: pay ? give : null };
}
const meOf = (cfg, s, rd) => (cfg.send.as === 'viewer' && s?.me) || rd.say(cfg.send.name, CAPS.WHO) || (cfg.send.as === 'viewer' ? '시청자' : '운영자');

// ── 프롬프트 ─────────────────────────────────────────────────

const lineText = (c) => `  ${c.w}: ${c.a ? `[후원 ${c.a}${c.u || ''}] ` : ''}${c.b || '(말 없이)'}`;

/** 메인에 실을 글. 보낸 것(out)은 전송 단계가 이 뒤에 비운다 */
function mainLine(schema, state) {
  const cfg = streamConfig(schema);
  if (!cfg) return null;
  const s = state.stream || initStream(), rd = reader(schema, state), live = rd.yes(cfg.when);
  const staff = cfg.send.as === 'staff', got = s.out.map(lineText);
  if (!live) {
    const r = s.live && reportOf(schema, state);   // 방금 끝난 방송 — 한 번만(응답 단계가 live를 비운다)
    return [...(r ? [`[방송] 방금 끝난 방송 "${r.title}" — ${[r.peak != null && `시청자 최고 ${r.peak}명`, r.sum && `후원 합계 ${r.sum}${r.unit}(${r.donors.slice(0, 3).map(([w, a]) => `${w} ${a}`).join(' · ')})`, r.goal && `목표 "${r.goal.label}" ${r.goal.hit ? '달성' : '아직'}`].filter(Boolean).join(' · ')}.`] : []),
      ...(got.length ? [`[방송] 방송이 끝나기 직전에 ${staff ? '운영자가 채팅에' : '시청자가'} 남긴 말:`, ...got] : [])].join('\n') || null;
  }
  const v = sceneOf(cfg, rd), host = v.host || '진행자';
  const gift = giftOf(cfg, rd, s), goal = goalAfter(schema, state, cfg, gift), tier = gift && cfg.fx ? fxMod.kindOf(cfg.fx, gift.amount) : '', recent = s.live ? s.chat.filter((c) => !c.n).slice(-CAPS.INJECT).map(lineText) : [];
  return [
    `[생방송 중] "${v.title}"${v.topic ? ` — ${v.topic}` : ''} · 진행 ${host}${v.viewers != null ? ` · 시청자 ${v.viewers}명` : ''}. 지금 장면은 그대로 방송에 나가고 있다.`,
    ...(v.with ? [`함께 나오는 사람: ${v.with} — 방송 내내 ${host} 옆에 같이 앉아 있다. 장면마다 저마다 말하거나 반응한다.`] : []),
    ...(goal ? [`오늘의 목표: ${goal.label} — ${goal.have} / ${goal.need}${goal.unit}`] : []),
    ...(recent.length ? ['최근 채팅:', ...recent] : ['방송을 막 켰다.']),
    ...(got.length ? [`방금 ${staff ? '운영자가 채팅에 쓴 말' : '들어온 채팅과 후원'} — 이번 장면에서 ${host}이(가) 읽고 반응한다:`, ...got] : []),
    ...(gift ? [`이번 장면 중에 시청자 한 명이 ${gift.amount}${gift.unit}을(를) 후원한다 — ${host}이(가) 알아채고 반응한다.${{ l: ' 보통보다 큰 금액이다.', x: ' 좀처럼 없는 큰돈이다 — 다들 놀라서 하던 것을 멈춘다.' }[tier] || ''}`] : []),
    ...(goal?.hit ? [`이 후원으로 목표 "${goal.label}"을(를) 채운다 — 장면 끝에서 다 같이 기뻐하고 고마움을 전한다.`] : []),
    `- 채팅은 화면에 따로 나온다. 본문에 채팅창을 그리거나 채팅 글을 줄줄이 옮겨 적지 마라 — ${host}이(가) 골라 읽고 답하는 것은 좋다. 시청자 수와 후원 금액은 지어내지 마라.`,
    `- 화면에 나오는 사람은 한 번에 ${CAPS.MAX_ON}명까지.`,
  ].join('\n');
}

/** 채팅을 쓰는 규칙 — 턴 갱신과 [채팅 갱신]가 같이 쓴다 */
function chatRules(cfg, rd, s, { gift, n, goal = null }) {
  const me = meOf(cfg, s, rd), tier = gift && cfg.fx ? fxMod.kindOf(cfg.fx, gift.amount) : '';
  return [
    `- 여러 시청자가 저마다 한 줄씩, ${n[0] === n[1] ? n[0] : `${n[0]}~${n[1]}`}줄. 장면이 흘러가는 차례대로 쓴다. 한 줄은 ${CAPS.TEXT}자까지, 대부분 아주 짧게. 닉네임은 ${CAPS.WHO}자까지, 단골 몇은 다시 나온다.`,
    cfg.guide ? `- ${cfg.guide.includes('{') ? rd.say(cfg.guide, 900) : cfg.guide}` : null,
    '- 시청자는 화면에 나온 것과 들린 말만 안다. 속마음이나 방송 밖의 일을 알아채면 안 된다. 거래나 약속을 만들지 마라.',
    `- "${me}"은(는) 유저다 — 그 이름으로 쓰지 마라. 유저가 방금 쓴 말이 있으면 몇 명은 거기에 반응한다.`,
    gift ? `- 이번에 시청자 한 명이 ${gift.amount}${gift.unit}을(를) 후원했다. 그 한 줄에만 "gift": true를 달고 후원하며 남긴 말을 적는다. 금액은 글에 쓰지 마라.${{ l: ' 큰 금액이라 바로 뒤의 채팅이 들썩인다.', x: ' 좀처럼 없는 큰돈이라 바로 뒤의 채팅이 한꺼번에 터진다.' }[tier] || ''}`
      : '- 이번에는 후원이 없다 — 후원했다는 말을 지어내지 마라.',
    goal?.hit ? `- 그 후원으로 방송의 목표 "${goal.label}"이(가) 채워진다. 끝의 몇 줄은 같이 기뻐한다.` : goal ? `- 방송의 목표는 "${goal.label}"이고 아직 덜 찼다(${Math.floor(goal.have / goal.need * 100)}%).` : null,
  ].filter(Boolean);
}
const sceneLine = (v) => `- 방송: "${v.title}"${v.topic ? ` — ${v.topic}` : ''} · 진행 ${v.host || '진행자'}${v.with ? ` · 함께 ${v.with}` : ''}${v.viewers != null ? ` · 시청자 ${v.viewers}명` : ''}`;
const FORMAT = '"stream": [{"who":"닉네임","text":"채팅"}, …]';

/** 턴 갱신 — 라이브인 턴만 기존 보조 호출에 얹는다 */
function auxSpec(schema, state) {
  const cfg = streamConfig(schema);
  if (!cfg || !isLive(schema, state)) return '';
  const rd = reader(schema, state), s = state.stream || initStream(), tail = s.live || s.chat.some((c) => c.n) ? s.chat.slice(-8) : [];
  return [
    '',
    '[생방송 채팅] (필수 항목)',
    '- 이번 장면은 생방송으로 나가는 중이다. "stream" 필드에 시청자 채팅을 담아라.',
    sceneLine(sceneOf(cfg, rd)),
    ...(tail.length ? ['- 바로 앞 채팅 (되풀이하지 마라):', ...tail.map(lineText)] : []),
    ...chatRules(cfg, rd, s, { gift: giftOf(cfg, rd, s), n: cfg.lines, goal: goalAfter(schema, state, cfg, giftOf(cfg, rd, s)) }),
    `- 형식: ${FORMAT}`,
  ].join('\n');
}

/** [채팅 갱신] — 채팅만 따로 부른다. 후원은 새로 안 만든다 */
function refreshPrompt(schema, state, { narrative = '' } = {}) {
  const cfg = streamConfig(schema), s = state.stream;
  if (!cfg || !s?.live) return null;
  const rd = reader(schema, state);
  return [
    '너는 생방송의 시청자 채팅창이다. 방송은 그대로 이어지고 잠깐 사이에 올라온 채팅만 쓴다. JSON만 출력하라.',
    sceneLine(s.live),
    ...(narrative ? ['', '[방금 방송에 나간 장면]', String(narrative).slice(-1800)] : []),
    '', '[바로 앞 채팅 — 되풀이하지 말고 이어서]', ...(s.chat.slice(-12).map(lineText)), '',
    ...chatRules(cfg, rd, s, { gift: null, n: cfg.lines }),
    `출력 형식: {${FORMAT}}`,
  ].join('\n');
}
function parseRefresh(text, extract) {
  const obj = extract(text, 'stream');
  const list = Array.isArray(obj) ? obj : obj?.stream;
  return Array.isArray(list) ? list : null;
}

// ── 화면에 줄 값 ─────────────────────────────────────────────

/** 보내는 판에 그릴 것 */
function panelView(schema, state) {
  const cfg = streamConfig(schema);
  if (!cfg) return null;
  const s = ensureStream(schema, state), rd = reader(schema, state), can = canPost(schema, state), give = cfg.send.give, have = give ? Number(state.vars[give.var]) || 0 : 0;
  return {
    live: rd.yes(cfg.when), ...sceneOf(cfg, rd), chat: s.live ? s.chat : s.chat.filter((c) => c.n),   // 막 켠 방송이면 지난 방송의 채팅은 안 보인다
    from: s.live ? s.live.from : 0, can, max: CAPS.SAY, whoMax: CAPS.WHO,
    as: cfg.send.as, me: meOf(cfg, s, rd), talk: cfg.send.chat,
    give: give && { unit: give.unit, have, amounts: give.amounts.map((n) => ({ n, ok: have >= n })) }, waiting: s.out.length,
    ...(cfg.fx ? { goal: goalNow(cfg, rd), report: reportOf(schema, state) } : {}),
  };
}

// ── 검증 · 변수 쓰임 ─────────────────────────────────────────

function validateStream(schema, { allIds, varById, err, warn, checkExpr, checkTemplateRefs }) {
  require('./start').validateStart(schema, { allIds, err, warn, checkExpr, checkTemplateRefs });   // 첫 화면 · 게임 방법 (v1.50.0) — 늘 도는 자리를 빌린다
  const s = schema.stream, P = '$.stream';
  if (s == null) return;
  if (!isObj(s)) { err(P, '라이브 방송(stream)은 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  const expr = (x, at, ids = allIds) => { if (typeof x === 'number') return; if (!filled(x)) err(at, '표현식 문자열이어야 해요'); else checkExpr(x, at, ids, err, { allowRand: false }); };
  const text = (x, at) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 해요'); else checkTemplateRefs(x, at, allIds, err); };
  const effects = (list, at, ids) => {
    if (list == null) return;
    if (!Array.isArray(list)) { err(at, 'effects는 [{ set, expr }] 배열이에요'); return; }
    list.forEach((f, i) => { if (!isObj(f) || !varById[f.set]) err(`${at}[${i}]`, `set은 있는 변수여야 해요${f?.set ? ` ('${f.set}'이 없음)` : ''}`); else expr(f.expr, `${at}[${i}].expr`, ids); });
  }, withGift = new Set([...allIds, 'gift']);   // 후원 효과의 식에서만 — 이번 금액
  const numVar = (id, at, name) => { if (!varById[id]) err(at, `${name} '${id}'가 vars에 없어요`); else if (!['int', 'float'].includes(varById[id].type)) err(at, `${name} '${id}'는 숫자 변수여야 해요 (현재: ${varById[id].type})`); };
  if (s.on === true && !(isObj(schema.vn) && schema.vn.on === true)) err(P, '라이브 방송은 VN 무대를 켠 봇에서만 돼요 — vn.on을 true로');
  if (!filled(s.when)) err(`${P}.when`, '언제 라이브인지(when) 식이 필요해요 — 보통 켜고 끄는 bool 변수'); else expr(s.when, `${P}.when`);
  for (const k of ['title', 'host', 'with', 'topic', 'sub']) text(s[k], `${P}.${k}`);
  if (typeof s.guide === 'string') checkTemplateRefs(s.guide, `${P}.guide`, allIds, warn);   // 전부터 {}를 글로 쓰던 봇이 막히지 않게 경고만 (v1.74.0)
  for (const k of ['guide', 'css']) if (s[k] != null && typeof s[k] !== 'string') err(`${P}.${k}`, '문자열이어야 해요');
  if (s.viewers != null) expr(s.viewers, `${P}.viewers`);
  if (s.lines != null && linesOf(s.lines) === DEF_LINES) err(`${P}.lines`, `lines는 ${CAPS.LINES.join('~')} 정수 하나 또는 [적게, 많게]예요`);
  if (s.gift != null) {
    if (!isObj(s.gift)) err(`${P}.gift`, 'gift는 { when, amount, unit, effects }예요');
    else if (s.gift.table != null) {
      effects(s.gift.effects, `${P}.gift.effects`, withGift);
      if (s.gift.chance != null) expr(s.gift.chance, `${P}.gift.chance`);
      if (!Array.isArray(s.gift.table) || !s.gift.table.length || tableOf(s.gift).length !== s.gift.table.length) err(`${P}.gift.table`, 'table은 [{ amount: 0보다 큰 수, weight?: 0 이상, when?: 식 }] — 한 줄에 금액 하나예요');
      else s.gift.table.forEach((r, i) => { if (r.when != null) expr(r.when, `${P}.gift.table[${i}].when`); });
      if (s.gift.when != null || s.gift.amount != null) warn(`${P}.gift`, 'table(추첨)을 적으면 when · amount는 안 읽어요');
    } else { expr(s.gift.when, `${P}.gift.when`); expr(s.gift.amount, `${P}.gift.amount`); effects(s.gift.effects, `${P}.gift.effects`, withGift);
      if (!Array.isArray(s.gift.effects) || !s.gift.effects.length) warn(`${P}.gift`, '후원에 효과(effects)가 없어요 — 조건이 참인 동안 응답마다 같은 후원이 또 나와요'); }
  }
  if (s.send != null) {
    if (!isObj(s.send)) err(`${P}.send`, 'send는 { as, name, chat, give }예요');
    else {
      if (s.send.as != null && !['staff', 'viewer'].includes(s.send.as)) err(`${P}.send.as`, "as는 'staff'(운영자) 또는 'viewer'(시청자)예요");
      text(s.send.name, `${P}.send.name`);
      if (s.send.chat != null && typeof s.send.chat !== 'boolean') err(`${P}.send.chat`, 'chat은 true/false예요');
      const g = s.send.give;
      if (g != null) {
        if (!isObj(g)) err(`${P}.send.give`, 'give는 { var, amounts, unit, into, effects }예요');
        else {
          numVar(g.var, `${P}.send.give.var`, '돈 변수');
          if (!Array.isArray(g.amounts) || !g.amounts.length || g.amounts.length > CAPS.AMOUNTS || g.amounts.some((n) => typeof n !== 'number' || !(n > 0))) err(`${P}.send.give.amounts`, `amounts는 0보다 큰 금액 1~${CAPS.AMOUNTS}개예요`);
          if (g.into != null) numVar(g.into, `${P}.send.give.into`, '후원 합계 변수');
          effects(g.effects, `${P}.send.give.effects`, withGift);
        }
      }
    }
  }
  if (s.actions != null) {
    const ids = new Set((schema.actions || []).map((a) => a?.id));
    if (!Array.isArray(s.actions)) err(`${P}.actions`, 'actions는 액션 id 배열이에요'); else s.actions.forEach((id, i) => { if (!ids.has(id)) err(`${P}.actions[${i}]`, `'${id}'는 없는 액션 id예요`); });
  }
  if (s.fx != null) validateFx(s.fx, `${P}.fx`, { s, err, warn, expr, text, effects });
  if (!s.guide) warn(P, '시청자 말투 지침(guide)이 없어요 — 어떤 사람들이 어떤 말투로 채팅하는지 적어 주세요');
}

/** 연출 (v1.62.0) */
function validateFx(x, P, { s, err, warn, expr, text, effects }) {
  if (!isObj(x)) { err(P, 'fx는 객체예요 — 빈 객체 {}도 돼요'); return; }
  for (const [k, list] of [['power', fxMod.POWERS], ['chat', fxMod.CHATS], ['big', fxMod.BIGS]]) if (x[k] != null && !list.includes(x[k])) err(`${P}.${k}`, `${k}는 ${list.join(' · ')} 중 하나예요`);
  for (const k of ['open', 'receipt', 'sound']) if (x[k] != null && typeof x[k] !== 'boolean') err(`${P}.${k}`, `${k}는 true/false예요`);
  if (x.tiers != null && (!Array.isArray(x.tiers) || !x.tiers.length || x.tiers.length > 3 || x.tiers.some((n, i) => typeof n !== 'number' || !(n > 0) || (i && n <= x.tiers[i - 1])))) err(`${P}.tiers`, 'tiers는 [중간, 큰, 대박]이 시작되는 금액이에요 — 작은 것부터 셋까지');
  if (x.faces != null) {
    if (!Array.isArray(x.faces)) err(`${P}.faces`, 'faces는 [{ who, x, y }]예요');
    else x.faces.forEach((f, i) => { if (!isObj(f) || !filled(f.who) || ![f.x, f.y].every((n) => typeof n === 'number' && n >= 0 && n <= 100)) err(`${P}.faces[${i}]`, '사람 이름(who)과 두 눈 사이의 자리(x · y, 그림의 0~100%)를 적어요'); });
  }
  if (x.smile != null && (!Array.isArray(x.smile) || x.smile.some((w) => !filled(w)))) err(`${P}.smile`, 'smile은 웃는 표정 낱말의 배열이에요');
  if (x.sounds != null) { if (!isObj(x.sounds)) err(`${P}.sounds`, 'sounds는 { small, mid, big, jackpot, goal, open, receipt }에 카드의 mp3 이름을 적어요'); else for (const [k, v] of Object.entries(x.sounds)) if (!fxMod.SOUNDS[k] || typeof v !== 'string') err(`${P}.sounds.${k}`, `소리 자리는 ${Object.keys(fxMod.SOUNDS).join(' · ')}예요`); }
  const g = x.goal;
  if (g != null) {
    if (!isObj(g)) err(`${P}.goal`, 'goal은 { label, have, need, unit, end, effects }예요');
    else {
      if (!filled(g.label)) err(`${P}.goal.label`, '목표의 이름(label)이 필요해요'); else text(g.label, `${P}.goal.label`);
      expr(g.have, `${P}.goal.have`); expr(g.need, `${P}.goal.need`); effects(g.effects, `${P}.goal.effects`);
      if (g.end != null && !fxMod.ENDS.includes(g.end)) err(`${P}.goal.end`, `end는 ${fxMod.ENDS.join(' · ')} 중 하나예요`);
    }
  }
  const pays = [...tableOf(s.gift).map((r) => r.amount), ...(Array.isArray(s.send?.give?.amounts) ? s.send.give.amounts : [])];
  if (!s.gift && !s.send?.give) warn(P, '후원이 오는 자리(gift)도 보내는 자리(send.give)도 없어요 — 후원 연출은 볼 일이 없고 채팅 모양과 영수증만 바뀌어요');
  else if (!x.tiers) warn(`${P}.tiers`, '단계를 가르는 금액(tiers)이 없어요 — 모든 후원이 작은 카드로 나와요');
  else if (Array.isArray(x.tiers) && x.tiers[2] > 0 && !(Array.isArray(x.faces) && x.faces.length) && (!pays.length || pays.some((n) => n >= x.tiers[2]))) warn(`${P}.faces`, '눈 자리(faces)를 안 찍었어요 — 대박 후원이 컷인 대신 띠로 나와요');
}

/** 식 · 글 · 변수를 쓰는 자리를 차례로 부른다 — 편집기의 변수 쓰임 · 삭제 막기 */
function streamRefs(S, { ex, tpl, set }) {
  if (!isObj(S)) return;
  ex(S.when, '켜지는 조건'); ex(S.viewers, '시청자 수');
  for (const [k, n] of [['title', '제목'], ['host', '진행자'], ['with', '함께 나오는 사람'], ['topic', '자막'], ['sub', '채팅 머리 글'], ['guide', '시청자 말투']]) tpl(S[k], n);
  const fx = (list, at) => { for (const f of Array.isArray(list) ? list : []) if (isObj(f)) { set(f.set, at); ex(f.expr, at); } };
  if (isObj(S.gift)) { ex(S.gift.when, '시청자 후원'); ex(S.gift.amount, '시청자 후원'); ex(S.gift.chance, '시청자 후원'); for (const r of tableOf(S.gift)) ex(r.when, '시청자 후원'); fx(S.gift.effects, '시청자 후원'); }
  if (isObj(S.fx?.goal)) { const g = S.fx.goal; tpl(g.label, '방송 목표'); ex(g.have, '방송 목표'); ex(g.need, '방송 목표'); fx(g.effects, '방송 목표'); }
  if (isObj(S.send)) { tpl(S.send.name, '보내는 이름'); const g = S.send.give; if (isObj(g)) { set(g.var, '후원할 돈'); if (g.into) set(g.into, '후원 합계'); fx(g.effects, '후원 효과'); } }
}

module.exports = {
  roll, settle, reportOf, donorsOf,
  CAPS, streamConfig, ensureStream, isLive, begin, applyLines, applyMore, canPost, post, mainLine, auxSpec, refreshPrompt, parseRefresh, panelView, validateStream, streamRefs,
};
