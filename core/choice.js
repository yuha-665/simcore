// 보조가 쓰는 갈림길 (v1.8.0) — liveChoices. 갈림길 확장 셋의 셋째 조각 (docs/design-갈림길-확장.md).
//
// 스키마 갈림길(events[].choices)은 제작자가 미리 적은 고정 선택지다 — "이 순간의 갈림길"로는 맞지만,
// "지금 곁에 있는 사람·지금 장면에 걸맞은 선택지"는 미리 적을 수 없다. 노우코메(내 뇌내 선택지가…)류
// 봇이 그 벽에서 실패했다: 선택지를 모델이 내고 강제도 모델이 하니, 유저가 무시하면 모델도 따라갔다.
//
// 의뢰판(quest)과 같은 규약으로 푼다 — **보조가 쓰고 시스템이 쥔다**:
//   · 전송 단계에서 "이번 응답 뒤 선택지를 부탁할지"를 추첨(chance, 시드 rng) → meta.liveAsk
//   · 보조 호출에 얹혀 간다(추가 호출 0). 보조는 라벨 + 태그만 쓴다 — 결과(판정·효과·전달문)는 태그가 정한다.
//     태그 어휘가 스키마에 고정돼 있어 라벨이 즉석이어도 결과는 시스템 손에 남는다
//   · 응답 단계에서 정제해 pendingChoice로 건다 (id '@live', 항목은 상태에 산다 — 스냅샷과 함께 되감김)
//   · 그 뒤는 스키마 갈림길과 같은 기계: /선택·클릭·타임아웃·strict(강제)·allow 동결
//   · worst 태그: 그 항목을 맨 끝에 둔다 — 타임아웃·strict 'last'의 "안 고르면 최악" 규약과 맞물린다
//
// 스키마 (옵트인):
//   liveChoices: { label?, icon?, when?, chance?, count?, tags?, worst?, strict?, timeout?, guide?, desc?, showTags? }
//   · chance: 0~1 숫자 또는 식 — 매 전송 추첨. 0이면 이벤트 트리거(events[].liveChoices: true)로만 연다
//   · tags: [{ id, desc?, check?, effects?, inject? }] — 보조가 항목마다 붙이는 어휘. 없으면 라벨만(결과는 서사)
//   · strict: true('last') | 'last' | 'random' | false — 고르지 않고 보내면 시스템이 정한다
//
// 여러 벌 (v1.13.0, 조퇴악녀 "면접은 면접대로, 평소엔 능력치 판정 선택지"): liveChoices가 **배열**이면 벌마다 { id, … }.
//   · 추첨은 배열 순서대로 — 먼저 열리고 먼저 붙은 한 벌만 (동시 1개 상한은 그대로)
//   · 깃발 meta.liveAsk = true(첫 벌 — 옛 세이브·한 벌 봇과 같은 값) | 'id'(둘째 벌부터). 이벤트 트리거는 true | 'id'
//   · 걸린 것엔 벌 id가 같이 산다(pendingChoice.live.cfg) — 합성·집행이 그 벌의 태그를 쓴다
// 섞기 (v1.13.0, 조퇴악녀 실기 "실언은 늘 3번, 정답은 늘 1번"): shuffle: true면 항목 순서를 시드 rng로 섞는다.
//   worst를 맨 끝에 두지 않는 대신 타임아웃·strict 'last'가 **자리 대신 worst 태그**로 떨어질 곳을 찾는다 (fallbackIndex)

const { evaluate, truthy } = require('./expr');

const LIVE_ID = '@live';
const CAPS = { LABEL: 60, DESC: 160, TAG: 16, TAGS_MAX: 8, COUNT_MIN: 2, COUNT_MAX: 4, GUIDE: 600 };

const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const effectsOf = (raw) => (Array.isArray(raw) ? raw : [])
  .filter((e) => e && typeof e === 'object' && ((typeof e.set === 'string' && e.set) || (typeof e.list === 'string' && e.list)
    || e.checkpoint === 'save' || e.checkpoint === 'load')); // 체크포인트 (v1.11.0) — "최악" 태그가 게임오버일 수 있다

/** strict 값 → 모드. true는 'last'(맨 끝 = 최악 규약). 그 밖은 null(강제 아님) */
function strictMode(v) {
  if (v === true || v === 'last') return 'last';
  if (v === 'random') return 'random';
  return null;
}

/** 스키마의 벌 원본들 — 객체 하나면 [그것], 배열이면 객체만 (v1.13.0) */
function liveRaw(schema) {
  const L = schema?.liveChoices;
  if (Array.isArray(L)) return L.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
  return L && typeof L === 'object' ? [L] : [];
}
const DEFAULT_LIVE_ID = 'main';

/** 정규화한 벌 전부 */
function liveConfigs(schema) {
  return liveRaw(schema).map((L, i) => normLive(L, i));
}

/** 벌 하나 — id 없으면(또는 true) 첫 벌. 한 벌 봇에서 쓰던 liveConfig(schema)는 예전 그대로 첫(유일한) 벌 */
function liveConfig(schema, id = null) {
  const all = liveConfigs(schema);
  if (!all.length) return null;
  if (id == null || id === true) return all[0];
  return all.find((c) => c.id === id) || null;
}

/** 깃발이 가리키는 벌 — true = 첫 벌, 'id' = 그 벌. 사라진 벌이면 null */
function askedConfig(schema, m) {
  if (!m?.liveAsk) return null;
  return liveConfig(schema, m.liveAsk === true ? null : m.liveAsk);
}

/** 깃발 값 — 첫 벌은 true(옛 값 그대로), 그 뒤는 id */
function askValue(schema, cfg) {
  const all = liveConfigs(schema);
  return all.length && all[0].id === cfg.id ? true : cfg.id;
}

function normLive(L, i = 0) {
  let count = [CAPS.COUNT_MIN, 3];
  if (Array.isArray(L.count) && L.count.length === 2 && L.count.every((n) => Number.isInteger(n))) {
    const a = Math.max(CAPS.COUNT_MIN, Math.min(CAPS.COUNT_MAX, L.count[0]));
    const b = Math.max(CAPS.COUNT_MIN, Math.min(CAPS.COUNT_MAX, L.count[1]));
    count = [Math.min(a, b), Math.max(a, b)];
  }
  const tags = (Array.isArray(L.tags) ? L.tags : [])
    .filter((t) => t && typeof t === 'object' && typeof t.id === 'string' && t.id.trim())
    .slice(0, CAPS.TAGS_MAX)
    .map((t) => ({
      id: cut(t.id, CAPS.TAG),
      desc: typeof t.desc === 'string' ? cut(t.desc, 120) : '',
      check: typeof t.check === 'string' && t.check ? t.check : null,
      effects: effectsOf(t.effects),
      inject: typeof t.inject === 'string' && t.inject.trim() ? t.inject : null,
    }));
  const worst = typeof L.worst === 'string' && tags.some((t) => t.id === L.worst) ? L.worst : null;
  return {
    id: typeof L.id === 'string' && L.id.trim() ? L.id.trim() : (i === 0 ? DEFAULT_LIVE_ID : `set${i + 1}`),
    label: typeof L.label === 'string' && L.label.trim() ? L.label.trim() : '선택지',
    icon: typeof L.icon === 'string' && L.icon.trim() ? L.icon.trim() : '⌛',
    when: typeof L.when === 'string' ? L.when : '',
    chance: (typeof L.chance === 'number' || typeof L.chance === 'string') ? L.chance : 0,
    count,
    tags,
    worst,
    strict: strictMode(L.strict),
    timeout: Number.isInteger(L.timeout) && L.timeout >= 1 ? L.timeout : null,
    guide: typeof L.guide === 'string' ? L.guide.slice(0, CAPS.GUIDE) : '',
    desc: typeof L.desc === 'string' && L.desc.trim() ? L.desc.trim() : '',
    showTags: L.showTags !== false,
    shuffle: L.shuffle === true,
  };
}

function liveOpen(cfg, schema, vars, makeLookup) {
  if (!cfg.when) return true;
  try { return truthy(evaluate(cfg.when, makeLookup(schema, vars), null)); }
  catch { return false; }
}

/** 이번 전송의 부탁 확률 — 숫자 또는 식(0~1 스케일). 깨진 식은 0 (검증이 미리 잡는다) */
function liveChance(cfg, schema, vars, makeLookup) {
  let c = 0;
  if (typeof cfg.chance === 'string') {
    try { c = Number(evaluate(cfg.chance, makeLookup(schema, vars), null)); } catch { c = 0; }
  } else c = Number(cfg.chance) || 0;
  return isFinite(c) ? Math.max(0, Math.min(1, c)) : 0;
}

/**
 * 전송 단계 추첨 — "이번 응답 뒤 보조에게 선택지를 부탁할까". 깃발만 세운다 (meta.liveAsk).
 * rng는 설정이 있을 때만 소비한다 — 없는 봇의 리롤 시드 순서를 흔들지 않는다.
 * 이미 깃발이 서 있으면(이벤트 트리거) 추첨하지 않는다.
 */
function rollAsk(schema, state, rng, makeLookup) {
  const cfgs = liveConfigs(schema);
  if (!cfgs.length || !rng) return false;
  const m = state.meta;
  if (m.pendingChoice) return false;
  // 깃발이 선 벌이 닫혔으면 접어 두고 다른 벌을 본다 (v1.59.0) — 닫힌 벌의 깃발이 남아 있으면 모든 벌이 영영 안 떴다.
  // 버리지는 않는다: 한 번뿐인 사건이 부탁한 것일 수 있어, 다시 열리면 그때 먼저 묻는다
  const open = (v) => { const c = askedConfig(schema, { liveAsk: v }); return !!c && liveOpen(c, schema, state.vars, makeLookup); };
  if (m.liveAsk) {
    if (cfgs.length < 2 || open(m.liveAsk)) return false;
    m.liveHeld = [...new Set([...(m.liveHeld || []), m.liveAsk])]; m.liveAsk = false;
  }
  const back = (m.liveHeld || []).find(open);
  if (back) { m.liveAsk = back; m.liveHeld = m.liveHeld.filter((v) => v !== back); if (!m.liveHeld.length) delete m.liveHeld; return true; }
  // 여러 벌은 배열 순서대로 — 열리고 확률이 있는 벌만 rng를 쓴다 (한 벌 봇의 시드 순서는 예전 그대로)
  for (const cfg of cfgs) {
    if (!liveOpen(cfg, schema, state.vars, makeLookup)) continue;
    const p = liveChance(cfg, schema, state.vars, makeLookup);
    if (p <= 0) continue;
    if (rng() < p) { m.liveAsk = askValue(schema, cfg); return true; }
  }
  return false;
}

/** 보조가 준 선택지를 규격으로 거른다 — 라벨 길이·태그 어휘·중복·개수. worst 태그는 맨 끝으로 (섞는 벌은 전부 섞는다) */
function sanitizeItems(cfg, raw, rng = null) {
  const out = { desc: '', items: [], rejected: [] };
  if (!raw || typeof raw !== 'object') return out;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : Array.isArray(raw.choices) ? raw.choices : [];
  out.desc = Array.isArray(raw) ? '' : cut(raw.desc, CAPS.DESC);
  const seen = new Set();
  const tagIds = new Set(cfg.tags.map((t) => t.id));
  for (const it of list) {
    if (out.items.length >= cfg.count[1]) break;
    const label = typeof it === 'string' ? cut(it, CAPS.LABEL) : cut(it?.label, CAPS.LABEL);
    if (!label) continue;
    const key = label.replace(/\s+/g, '').toLowerCase();
    if (seen.has(key)) { out.rejected.push(`${label} (중복)`); continue; }
    let tag = typeof it === 'object' && it && it.tag != null ? cut(it.tag, CAPS.TAG) : '';
    if (cfg.tags.length) {
      if (!tagIds.has(tag)) {
        // 어휘 밖 태그 — 앞머리·부분 일치로 한 번 구제한다 (보조가 "굴욕적"처럼 꼬리를 붙이는 일이 잦다)
        const hit = cfg.tags.filter((t) => tag && (tag.startsWith(t.id) || t.id.startsWith(tag) || tag.includes(t.id)));
        if (hit.length === 1) tag = hit[0].id;
        else { out.rejected.push(`${label} (태그 '${tag || '없음'}')`); continue; }
      }
    } else tag = '';
    seen.add(key);
    out.items.push({ label, tag });
  }
  if (out.items.length < cfg.count[0]) { out.rejected.push(`(항목 ${out.items.length}개 — 최소 ${cfg.count[0]})`); out.items = []; return out; }
  // worst는 하나만, 맨 끝으로 — 여럿이면 첫째만 남기고 나머지는 태그를 지운다(라벨은 산다)
  if (cfg.worst) {
    const ws = out.items.filter((x) => x.tag === cfg.worst);
    if (ws.length) {
      const rest = out.items.filter((x) => x.tag !== cfg.worst);
      ws.slice(1).forEach((x) => { x.tag = cfg.tags.find((t) => t.id !== cfg.worst)?.id ?? ''; });
      out.items = [...rest, ...ws.slice(1), ws[0]];
    }
  }
  // 섞기 (v1.13.0) — 모델은 좋은 답을 먼저 쓰는 버릇이 있고, worst는 늘 끝이라 자리만 봐도 답이 보였다. 시드 rng라 리롤에 안정
  if (cfg.shuffle && typeof rng === 'function') {
    for (let i = out.items.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1)) % (i + 1);
      [out.items[i], out.items[j]] = [out.items[j], out.items[i]];
    }
  }
  return out;
}

/**
 * 안 고르면 떨어질 자리 (v1.13.0) — 타임아웃·strict 'last' 공용. worst 태그가 있는 보조 갈림길은 그 항목(섞여 있어도),
 * 아니면 예전처럼 맨 끝. open을 주면 그 안에서만 (강제는 열린 것 중에서 고른다).
 */
function fallbackIndex(ev, open = null) {
  const idxs = open || (ev?.choices || []).map((c, i) => i);
  if (!idxs.length) return null;
  if (ev?.worst) {
    const w = idxs.find((i) => ev.choices[i]?.tag === ev.worst);
    if (w != null) return w;
  }
  return idxs[idxs.length - 1];
}

/**
 * 응답 단계 — 부탁했던 턴(liveAsk)에 온 것을 건다. 깃발은 여기서 소비된다.
 * 다른 갈림길이 걸려 있으면 깃발을 **남긴다** (auxSpec도 그때는 안 물었다 — 다음 턴에 다시).
 */
function applyLive(schema, state, raw, rng = null) {
  const m = state.meta;
  if (!m.liveAsk) return { posted: 0 };
  const cfg = askedConfig(schema, m);
  if (!cfg) { m.liveAsk = false; return { posted: 0 }; } // 스키마에서 사라진 벌 — 깃발만 치운다
  if (m.pendingChoice) return { posted: 0, deferred: true };
  const clean = sanitizeItems(cfg, raw, rng);
  // 깃발은 걸릴 때까지 산다 (v1.14.5, design-갈림길-확장) — 전엔 정제 전에 껐다. 보조 실패·빈 응답·항목 미달이면 once 트리거의 부탁이 영영 사라졌다
  if (!clean.items.length) return { posted: 0, rejected: clean.rejected, cfg };
  m.liveAsk = false;
  m.pendingChoice = { id: LIVE_ID, turn: m.turn, live: { cfg: cfg.id, desc: clean.desc || cfg.desc || '', items: clean.items } };
  m.pendingChoicePick = null;
  return { posted: clean.items.length, rejected: clean.rejected, cfg };
}

/**
 * 걸린 보조 갈림길을 이벤트 모양으로 합성한다 — 엔진의 갈림길 기계(집행·타임아웃·동결·렌더)가
 * 스키마 갈림길과 같은 코드로 돌게. 항목의 판정·효과·전달문은 태그에서 온다.
 */
function synthEvent(schema, pc) {
  if (!pc || pc.id !== LIVE_ID || !pc.live || !Array.isArray(pc.live.items)) return null;
  const cfg = liveConfig(schema, pc.live.cfg ?? null); // 옛 세이브(cfg 없음)는 첫 벌
  if (!cfg) return null;
  const byTag = Object.fromEntries(cfg.tags.map((t) => [t.id, t]));
  const choices = pc.live.items.map((it) => {
    const t = it.tag ? byTag[it.tag] : null;
    return { label: it.label, tag: it.tag || null, effects: t?.effects || [], inject: t?.inject || null, check: t?.check || null };
  });
  if (!choices.length) return null;
  return { id: LIVE_ID, live: true, label: cfg.label, icon: cfg.icon, notify: pc.live.desc || '',
    timeout: cfg.timeout, strict: cfg.strict, showTags: cfg.showTags, worst: cfg.worst, shuffle: cfg.shuffle, choices };
}

/** 보조 지시 본문 — 부탁한 턴에만 얹힌다 (평턴 비용 0) */
function auxSpec(schema, state, makeLookup) {
  const m = state?.meta;
  if (!m?.liveAsk || m.pendingChoice) return '';
  const cfg = askedConfig(schema, m);
  if (!cfg) return '';
  if (!liveOpen(cfg, schema, state.vars, makeLookup)) return '';
  const n = cfg.count;
  const tagLine = cfg.tags.length
    ? `- 항목마다 태그(tag)를 다음 중 하나로만 붙여라: ${cfg.tags.map((t) => t.desc ? `${t.id}(${t.desc})` : t.id).join(' | ')}. 그 밖의 태그는 시스템이 버린다.`
    : null;
  const worstLine = cfg.worst
    ? `- 그중 정확히 하나는 태그 '${cfg.worst}' — 유저가 고르지 않으면 그 항목으로 흘러간다.`
    : null;
  return ['',
    `[${cfg.label} — 선택지 쓰기] (필수 항목)`,
    `- "choices" 필드로 지금 이 장면의 유저에게 내밀 선택지 ${n[0]}~${n[1]}개를 써라. 각각 유저 시점의 행동 한 줄(${CAPS.LABEL}자 이내), 서로 다른 방향으로. 지금 곁에 있는 인물·방금 벌어진 일에 맞춰라 — 일반론은 금지.`,
    tagLine, worstLine,
    cfg.guide ? `- ${cfg.guide}` : null,
    '- "desc"는 이 선택이 무엇에 대한 것인지 한 줄 (선택지 자체를 되풀이하지 마라). 유저가 골라야 진행되니, 서사에서 고른 척하지 마라.',
    `- choices 형식: {"desc":"한 줄","items":[{"label":"행동 한 줄"${cfg.tags.length ? ',"tag":"태그"' : ''}}]}`,
  ].filter((x) => x !== null).join('\n');
}

/** 강제 결정 때 모델에게 보일 유저 턴 대체문 — 어댑터가 마지막 유저 메시지 본문을 이걸로 바꾼다 */
function overrideText(forced) {
  return `[선택 강제] ${forced.idx + 1}. ${forced.label} — 유저는 선택지 밖의 행동을 적었고, 시스템이 이 항목으로 정했다.`;
}

/** 본문으로 고르기 (v1.9.4) — 이번 유저 글이 선택지 항목 **그대로**면 그 번호. 리수는 클릭이 입력창을 못 채워 유저가
 *  상태창의 라벨을 복사해 그대로 보내는 습관이 있다 (실기) — 그 글은 "선택지 밖의 입력"이 아니다. 받는 꼴은 완전일치만:
 *  `N` · `N. 라벨` · `N) 라벨` · `라벨` (+ 보조 갈림길의 태그 꼬리표, 앞뒤 ✅🔒 표식, 끝 마침표는 무시).
 *  일부만 같거나 말을 덧붙이면 null — 회색지대는 안 받는다 (강제 갈림길에선 그게 "안 고른 것"이다). 열림 검사는 호출자 몫. */
function normChoiceText(v) {
  return String(v ?? '').replace(/[✅🔒]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.。!]+$/, '').trim().toLowerCase();
}
function matchTypedChoice(ev, text) {
  const t = normChoiceText(text);
  if (!t || t.length > 200 || !ev || !Array.isArray(ev.choices)) return null;
  const n = ev.choices.length;
  if (/^\d+$/.test(t)) { const i = Number(t) - 1; return i >= 0 && i < n ? i : null; }
  for (let i = 0; i < n; i++) {
    const c = ev.choices[i];
    const label = normChoiceText(c && c.label);
    if (!label) continue;
    const forms = [label, `${i + 1}. ${label}`, `${i + 1}) ${label}`, `${i + 1} ${label}`];
    const tag = normChoiceText(c.tag);
    if (tag) for (const f of forms.slice()) forms.push(`${f} ${tag}`);
    if (forms.includes(t)) return i;
  }
  return null;
}

module.exports = { LIVE_ID, DEFAULT_LIVE_ID, CAPS, strictMode, liveRaw, liveConfigs, liveConfig, askedConfig, askValue, liveOpen, liveChance, rollAsk,
  sanitizeItems, fallbackIndex, applyLive, synthEvent, auxSpec, overrideText, matchTypedChoice };
