// 🏅 업적 (v1.63.0) — 규칙 · 기록 · 알릴 글 · 검증. 그림은 achview.js. 설계: docs/design-업적.md
//
//   · **옵트인** — achievements.on === true이고 업적이 하나라도 있을 때만. 안 적은 봇은 상태도 프롬프트도 한 글자도 안 바뀐다.
//   · 이뤘는지는 시스템이 값으로만 가른다. 보조 AI에게는 아무것도 안 가고, 메인에게는 큰일만 한 줄 간다(tellFrom).
//   · 상태에 살아서 리롤 · 메시지 삭제에 같이 되돌아간다. 되감기(checkpoint)는 변수만 되돌리므로 업적은 남는다.
//
// 스키마:
//   achievements: { on, label?, icon?, small?: 'plate' | 'led' | 'slip', big?: 'press' | 'wall', bigFrom?, tellFrom?(등급 또는 'none'), names?: [네 등급 이름], maker?, stamp?(글), mode?(난이도 — 식),
//     keep?, sound?, sounds?: { small, big }, rewards?: [{ tier, effects }],
//     items: [{ id, name, desc?, icon?, tier?, group?, when?, have?, need?, count?, hidden?, hint?, modes?: [난이도], effects?, tell?(글) }] }
//   이루는 법: when(조건) · have ≥ need(값) · count(조건이 새로 참이 된 횟수 ≥ need). 섞으면 다 맞아야 한다.
//   state.ach = { got: { id: { a: 언제, t: 턴, m?: 난이도 } }, n: { id: 센 수 }, on: { id: 1 }(count의 조건이 지금 참), now: [{ id, p }](이번 글에 뜰 것 — p 0 첫 쪽 · 1 마지막 쪽),
//     late?: 켜기 전에 벌써 이룬 수, wait: [id](화면에서 이룬 것), tell: [글], first?: 1(하던 채팅에 막 켰다) }

const { evaluate, truthy } = require('./expr');

const TIERS = ['bronze', 'silver', 'gold', 'top'], NAMES = ['동', '은', '금', '백금'], SMALLS = ['plate', 'led', 'slip'], BIGS = ['press', 'wall'], NONE = 'none';
const CAPS = { ITEMS: 200, NOW: 12, TELL: 4 };

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const text = (x, d = '') => (filled(x) ? x.trim() : d);
const one = (v, list, d) => (list.includes(v) ? v : d);
const E = () => require('./engine');   // 서로 부르는 사이 — 쓸 때 부른다
const tierNo = (t, d) => (t === NONE ? TIERS.length : TIERS.includes(t) ? TIERS.indexOf(t) : d);

/** 설정 — 꺼져 있거나 업적이 없으면 null */
function achConfig(schema) {
  const s = schema?.achievements;
  if (!isObj(s) || s.on !== true || !Array.isArray(s.items)) return null;
  const seen = new Set(), items = [];
  for (const x of s.items) {
    if (!isObj(x) || !filled(x.id) || !filled(x.name) || seen.has(x.id) || (!filled(x.when) && x.have == null && !filled(x.count))) continue;
    seen.add(x.id);
    items.push({
      id: x.id, name: x.name.trim(), desc: text(x.desc), icon: text(x.icon, '🏅'), tier: tierNo(x.tier === NONE ? null : x.tier, 0), group: text(x.group, '업적'), when: filled(x.when) ? x.when : null, have: x.have ?? null, need: x.need ?? null, count: filled(x.count) ? x.count : null,
      hidden: x.hidden === true, hint: text(x.hint), modes: Array.isArray(x.modes) ? x.modes.map(String) : [], effects: Array.isArray(x.effects) ? x.effects : [], tell: text(x.tell),
    });
  }
  if (!items.length) return null;
  const rewards = {};
  for (const r of Array.isArray(s.rewards) ? s.rewards : []) if (isObj(r) && TIERS.includes(r.tier) && Array.isArray(r.effects)) (rewards[TIERS.indexOf(r.tier)] ??= []).push(...r.effects);
  const time = isObj(schema.time) && Array.isArray(schema.time.expose) && schema.time.expose.includes('date');
  return {
    label: text(s.label, '업적'), icon: text(s.icon, '🏅'), small: one(s.small, SMALLS, 'plate'), big: one(s.big, BIGS, 'press'), bigFrom: tierNo(s.bigFrom, 2), tellFrom: tierNo(s.tellFrom, 2),
    names: NAMES.map((n, i) => text(s.names?.[i], n)), maker: text(s.maker, text(schema.meta?.name)), stamp: filled(s.stamp) ? s.stamp : time ? '{date}' : null, mode: filled(s.mode) ? s.mode : null,
    keep: s.keep !== false, sound: s.sound !== false, sounds: isObj(s.sounds) ? { ...(filled(s.sounds.small) ? { small: s.sounds.small.trim() } : {}), ...(filled(s.sounds.big) ? { big: s.sounds.big.trim() } : {}) } : {}, rewards, items,
  };
}

/** 켠 봇에만 자리를 만든다. 하던 채팅에 나중에 켰으면 first — 벌써 이룬 것을 한꺼번에 터뜨리지 않는다 */
function ensureAch(schema, state) {
  if (!achConfig(schema)) return;
  const A = isObj(state.ach) ? state.ach : (state.ach = state.meta?.turn > 0 ? { first: 1 } : {});
  for (const k of ['got', 'n', 'on']) if (!isObj(A[k])) A[k] = {};
  for (const k of ['now', 'wait', 'tell']) if (!Array.isArray(A[k])) A[k] = [];
}

const val = (x, look) => (typeof x === 'number' ? x : evaluate(x, look, null));
const num = (x, look) => { const n = Number(val(x, look)); return Number.isFinite(n) ? n : 0; };
const needOf = (it, look) => (it.need == null ? 1 : num(it.need, look));
/** 지금의 난이도 — 안 적은 봇이면 null */
function modeNow(cfg, look) { if (!cfg.mode) return null; try { const m = evaluate(cfg.mode, look, null); return m == null ? null : String(m); } catch { return null; } }

/** 전송 단계 첫머리 — 화면에서 이룬 것(wait)은 이번 답의 첫 쪽에 뜬다 */
function beginAch(state) {
  const A = state.ach;
  if (!A) return;
  A.now = A.wait.slice(0, CAPS.NOW).map((id) => ({ id, p: 0 }));
  A.wait = [];
  delete A.late;
}

/**
 * 지금 값으로 이룬 것을 가린다. where = 'send'(전송 단계 끝 → 첫 쪽) · 'out'(응답 단계 끝 → 마지막 쪽) · 'panel'(화면에서 조작한 직후).
 * 반환 = 이번에 이룬 업적들 [{ …업적, effects(보상까지) }]. 효과는 부르는 쪽(engine.earn)이 낸다.
 */
function sweep(schema, state, where) {
  const cfg = achConfig(schema), A = state.ach;
  if (!cfg || !A || (A.first && where === 'panel')) return [];   // 막 켠 채팅은 다음 전송에서 한꺼번에 채운다
  const { makeLookup, renderTemplate } = E(), look = makeLookup(schema, state.vars), mode = modeNow(cfg, look), out = [];
  for (const it of cfg.items) {
    if (Object.hasOwn(A.got, it.id) || (it.modes.length && !it.modes.includes(mode))) continue;
    try {
      let ok = true;
      if (it.count) {   // 새로 참이 된 때만 센다
        const now = truthy(evaluate(it.count, look, null));
        if (now && !A.on[it.id]) A.n[it.id] = (A.n[it.id] || 0) + 1;
        if (now) A.on[it.id] = 1; else delete A.on[it.id];
        ok = (A.n[it.id] || 0) >= needOf(it, look);
      } else if (it.have != null) ok = num(it.have, look) >= needOf(it, look);
      if (ok && it.when) ok = truthy(evaluate(it.when, look, null));
      if (ok) out.push(it);
    } catch (e) { E().failLine(state, `업적 ${it.name}`, e); }
  }
  if (A.first && !out.length) { delete A.first; return []; }
  let when = '';
  if (!A.first) { try { when = cfg.stamp ? String(renderTemplate(cfg.stamp, look)).trim() : `${(state.meta?.turn || 0) + 1}번째 답`; } catch { /* 언제인지 없이 */ } }
  for (const it of out) {
    A.got[it.id] = { a: when, t: state.meta?.turn || 0, ...(mode != null ? { m: mode } : {}) };
    delete A.n[it.id]; delete A.on[it.id];
  }
  if (A.first) { delete A.first; A.late = out.length; return []; }   // 켜기 전에 이룬 것 — 효과도 알림도 없이 채우고 한 장으로 알린다
  if (where === 'panel') A.wait.push(...out.map((it) => it.id));
  else A.now = [...A.now, ...out.map((it) => ({ id: it.id, p: where === 'send' ? 0 : 1 }))].slice(0, CAPS.NOW);
  for (const it of out) if (it.tier >= cfg.tellFrom && A.tell.length < CAPS.TELL) A.tell.push(String(renderTemplate(it.tell || it.desc || it.name, look)).trim());
  return out.map((it) => ({ ...it, effects: [...it.effects, ...(cfg.rewards[it.tier] || [])] }));
}

/** 메인에게 갈 줄 — 큰일을 이룬 뒤 한 번. 없으면 '' */
function takeTell(state) {
  const A = state.ach;
  if (!A?.tell?.length) return '';
  const t = A.tell.splice(0).map((x) => x.replace(/[.。]$/, '')).join(' / ');
  return `[큰일] ${t}. 인물들이 이번 장면에서 자연스럽게 알아채고 반응한다. 업적 · 달성 · 등급 같은 게임 말은 이야기에 쓰지 않는다.`;
}

/** 이번 글에 뜰 것 — { list: [{ …업적, p }], late } */
function popsOf(schema, state) {
  const cfg = achConfig(schema), A = state?.ach;
  if (!cfg || !A) return null;
  const by = new Map(cfg.items.map((it) => [it.id, it])), list = (A.now || []).filter((x) => by.has(x.id)).map((x) => ({ ...by.get(x.id), p: x.p, at: A.got[x.id]?.a || '' }));
  return list.length || A.late ? { cfg, list, late: A.late || 0 } : null;
}
/** 화면에서 이룬 것을 거기서 바로 띄우려고 꺼낸다 — 꺼내면 다음 글에는 안 뜬다 */
function takeWait(schema, state) {
  const cfg = achConfig(schema), A = state?.ach;
  if (!cfg || !A?.wait?.length) return null;
  const ids = A.wait.splice(0), list = ids.map((id) => cfg.items.find((it) => it.id === id)).filter(Boolean).map((it) => ({ ...it, p: 0, at: A.got[it.id]?.a || '' }));
  return list.length ? { cfg, list, late: 0 } : null;
}

/** 다른 채팅 기록에 보탤 것 — 이 채팅에서 이룬 것. book = { id: { a, m: [난이도], c: 채팅 } }. 달라졌으면 새 책, 아니면 null */
function noteBook(schema, state, book, chat) {
  const cfg = achConfig(schema), A = state?.ach;
  if (!cfg?.keep || !A) return null;
  const next = { ...(isObj(book) ? book : {}) };
  let hit = false;
  for (const it of cfg.items) {
    const g = Object.hasOwn(A.got, it.id) && A.got[it.id], was = Object.hasOwn(next, it.id) && isObj(next[it.id]) ? next[it.id] : null, m = was && Array.isArray(was.m) ? was.m : [];
    if (!g || (was && (g.m == null || m.includes(g.m)))) continue;
    next[it.id] = { a: was ? was.a : g.a, m: g.m == null ? m : [...m, g.m], c: was ? was.c : chat };
    hit = true;
  }
  return hit ? next : null;
}

/** 업적 앱에 보일 것. book = 다른 채팅 기록, chat = 이 채팅. total = 이 난이도에서 이룰 수 있는 수(이미 이룬 것까지) — 한 채팅에서 끝까지 채울 수 있게 (v1.66.0) */
function achView(schema, state, book = null, chat = null) {
  const cfg = achConfig(schema);
  if (!cfg) return null;
  const A = state?.ach || { got: {}, n: {} }, look = E().makeLookup(schema, state?.vars || {}), mode = modeNow(cfg, look);
  const items = cfg.items.map((it) => {
    const g = Object.hasOwn(A.got, it.id) ? A.got[it.id] : null, b = cfg.keep && isObj(book) && Object.hasOwn(book, it.id) && isObj(book[it.id]) ? book[it.id] : null, away = !g && b && b.c !== chat, shut = !g && it.modes.length > 0 && !it.modes.includes(mode);   // away — 이 채팅에서 이뤘다가 되돌린 것은 안 세운다. shut — 이 난이도에서는 못 이룬다
    let bar = null;
    if (!g && !shut && !it.hidden && (it.count || it.have != null)) try { const need = needOf(it, look), have = it.count ? A.n[it.id] || 0 : num(it.have, look); if (need > 1 || it.have != null) bar = { have: Math.max(0, Math.min(have, need)), need }; } catch { /* 진행 없이 */ }
    const veil = it.hidden && !g && !away;
    return {
      id: it.id, tier: it.tier, group: it.group, name: veil ? '???' : it.name, desc: veil ? it.hint || '숨은 업적' : it.desc, icon: veil ? '❔' : it.icon, state: g ? 'got' : away ? 'away' : 'none', veil, at: g ? g.a : away ? b.a || '' : '',
      modes: it.modes, mode: g?.m ?? null, past: away || g ? (Array.isArray(b?.m) ? b.m : []) : [], shut, bar,
    };
  });
  return { cfg, items, soon: !!A.first, groups: [...new Set(items.map((x) => x.group))], got: items.filter((x) => x.state === 'got').length, total: items.filter((x) => !x.shut).length, tiers: cfg.names.map((name, i) => ({ name, n: items.filter((x) => x.state === 'got' && x.tier === i).length, all: items.filter((x) => x.tier === i).length })) };
}

// ── 검증 · 변수 쓰임 ─────────────────────────────────────────

function validateAch(schema, { allIds, varById, err, warn, checkExpr, checkTemplateRefs }) {
  const s = schema.achievements, P = '$.achievements';
  if (s == null) return;
  if (!isObj(s)) { err(P, '업적(achievements)은 객체여야 해요'); return; }
  if (typeof s.on !== 'boolean') err(`${P}.on`, 'on은 true/false — true일 때만 켜져요');
  const expr = (x, at) => { if (typeof x === 'number') return; if (!filled(x)) err(at, '표현식 문자열이어야 해요'); else checkExpr(x, at, allIds, err, { allowRand: false }); };
  const tpl = (x, at) => { if (x == null) return; if (typeof x !== 'string') err(at, '문자열이어야 해요'); else checkTemplateRefs(x, at, allIds, err); };
  const effects = (list, at) => {
    if (list == null) return;
    if (!Array.isArray(list)) { err(at, 'effects는 [{ set, expr }] 배열이에요'); return; }
    list.forEach((f, i) => { if (!isObj(f) || !varById[f.set]) err(`${at}[${i}]`, `set은 있는 변수여야 해요${f?.set ? ` ('${f.set}'이 없음)` : ''}`); else expr(f.expr, `${at}[${i}].expr`); });
  };
  for (const k of ['label', 'icon', 'maker']) if (s[k] != null && typeof s[k] !== 'string') err(`${P}.${k}`, '문자열이어야 해요');
  for (const [k, list] of [['small', SMALLS], ['big', BIGS], ['bigFrom', [...TIERS, NONE]], ['tellFrom', [...TIERS, NONE]]]) if (s[k] != null && !list.includes(s[k])) err(`${P}.${k}`, `${k}는 ${list.join(' · ')} 중 하나예요`);
  for (const k of ['keep', 'sound']) if (s[k] != null && typeof s[k] !== 'boolean') err(`${P}.${k}`, `${k}는 true/false예요`);
  if (s.names != null && (!Array.isArray(s.names) || s.names.length > 4 || s.names.some((n) => typeof n !== 'string'))) err(`${P}.names`, 'names는 네 등급의 이름이에요 — ["동", "은", "금", "백금"]');
  if (s.sounds != null) { if (!isObj(s.sounds)) err(`${P}.sounds`, 'sounds는 { small, big }에 카드의 mp3 이름을 적어요'); else for (const [k, v] of Object.entries(s.sounds)) if (!['small', 'big'].includes(k) || typeof v !== 'string') err(`${P}.sounds.${k}`, 'small(작은 알림) · big(큰 알림)에 카드의 mp3 이름을 적어요'); }
  tpl(s.stamp, `${P}.stamp`);
  if (s.mode != null) expr(s.mode, `${P}.mode`);
  if (s.rewards != null) { if (!Array.isArray(s.rewards)) err(`${P}.rewards`, 'rewards는 [{ tier, effects }] 배열이에요'); else s.rewards.forEach((r, i) => { if (!isObj(r) || !TIERS.includes(r.tier)) err(`${P}.rewards[${i}]`, `tier는 ${TIERS.join(' · ')} 중 하나예요`); else effects(r.effects, `${P}.rewards[${i}].effects`); }); }
  if (!Array.isArray(s.items)) { err(`${P}.items`, 'items는 업적의 배열이에요'); return; }
  if (s.items.length > CAPS.ITEMS) err(`${P}.items`, `업적은 ${CAPS.ITEMS}개까지예요`);
  const seen = new Set(), varOfMode = filled(s.mode) ? varById[s.mode.trim()] : null, open = varOfMode?.type === 'enum' ? varOfMode.enum : null;
  s.items.forEach((it, i) => {
    const at = `${P}.items[${i}]`;
    if (!isObj(it)) { err(at, '업적은 { id, name, … } 객체예요'); return; }
    if (!filled(it.id)) err(`${at}.id`, '업적마다 id가 필요해요 — 한 번 정하면 바꾸지 마세요, 이룬 기록이 id로 남아요');
    else if (seen.has(it.id)) err(`${at}.id`, `같은 id '${it.id}'가 둘이에요`); else seen.add(it.id);
    if (!filled(it.name)) err(`${at}.name`, '이름(name)이 필요해요');
    for (const k of ['desc', 'icon', 'group', 'hint']) if (it[k] != null && typeof it[k] !== 'string') err(`${at}.${k}`, '문자열이어야 해요');
    if (it.tier != null && !TIERS.includes(it.tier)) err(`${at}.tier`, `tier는 ${TIERS.join(' · ')} 중 하나예요`);
    if (it.when == null && it.have == null && it.count == null) err(at, '언제 이루는지가 없어요 — when(조건) · have와 need(값) · count와 need(횟수) 가운데 하나를 적어요');
    for (const k of ['when', 'have', 'need', 'count']) if (it[k] != null) expr(it[k], `${at}.${k}`);
    if (it.have != null && it.count != null) err(`${at}.count`, 'have(값)와 count(횟수)는 같이 못 써요');
    if (it.have != null && it.need == null) warn(`${at}.need`, '얼마가 되면 이루는지(need)가 없어요 — 1로 봐요');
    if (it.need != null && it.have == null && it.count == null) warn(`${at}.need`, 'need는 have나 count와 같이 써요 — 지금은 안 읽어요');
    if (it.hidden != null && typeof it.hidden !== 'boolean') err(`${at}.hidden`, 'hidden은 true/false예요');
    if (it.hint != null && it.hidden !== true) warn(`${at}.hint`, '힌트(hint)는 숨은 업적(hidden)에만 보여요');
    tpl(it.tell, `${at}.tell`); effects(it.effects, `${at}.effects`);
    if (it.modes != null) {
      if (!Array.isArray(it.modes) || it.modes.some((m) => typeof m !== 'string')) err(`${at}.modes`, 'modes는 난이도 이름의 배열이에요');
      else if (it.modes.length && !filled(s.mode)) err(`${at}.modes`, '난이도를 담은 변수(achievements.mode)를 먼저 적어요 — 없으면 이 업적은 영영 못 이뤄요');
      else if (open) for (const m of it.modes) if (!open.includes(m)) err(`${at}.modes`, `'${m}'은 '${s.mode.trim()}'에 없는 값이에요 (${open.join(' · ')})`);
    }
  });
  if (s.on === true && !s.items.length) warn(`${P}.items`, '업적이 하나도 없어요');
  if (s.on === true && schema.party?.nav === 'apps' && Array.isArray(schema.party.tabs) && !schema.party.tabs.some((t) => t?.panel === 'achievements')) warn(P, "태블릿에 업적 앱이 없어요 — party.tabs에 { id, label, icon, panel: 'achievements' }를 두면 거기로 들어가요. 없으면 단추가 따로 서요");
}

/** 식 · 글 · 변수를 쓰는 자리를 차례로 부른다 — 편집기의 변수 쓰임 · 삭제 막기 */
function achRefs(S, { ex, tpl, set }) {
  if (!isObj(S)) return;
  ex(S.mode, '난이도'); tpl(S.stamp, '이룬 때');
  const fx = (list, at) => { for (const f of Array.isArray(list) ? list : []) if (isObj(f)) { set(f.set, at); ex(f.expr, at); } };
  for (const r of Array.isArray(S.rewards) ? S.rewards : []) if (isObj(r)) fx(r.effects, '등급 보상');
  for (const it of Array.isArray(S.items) ? S.items : []) if (isObj(it)) { const at = it.name || it.id || '업적'; for (const k of ['when', 'have', 'need', 'count']) ex(it[k], at); tpl(it.tell, at); fx(it.effects, at); }
}

module.exports = { TIERS, NAMES, SMALLS, BIGS, CAPS, achConfig, ensureAch, beginAch, sweep, takeTell, popsOf, takeWait, noteBook, achView, validateAch, achRefs };
