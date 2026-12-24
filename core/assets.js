// 에셋 슬롯/팩 — 이미지 태그 자동화의 순수 로직 (설계: docs/design-에셋-슬롯.md)
//
// 핵심: 조합(C×E)을 슬롯(C+E)으로 — 목록이 곱셈에서 덧셈이 된다.
// emit을 SimCore가 소유하므로 AI는 어떤 모듈의 사설 규약도 배울 필요가 없다.
// 팩(pack)이 관리 단위: 모듈마다 출력 방언(format)·구분자(sep)·어휘가 달라도 팩이 흡수한다.
// 표시(정규식/CSS)는 건드리지 않는다 — 팩 format이 그 봇의 방언 그대로 내보내므로
// 기존 표시 계층이 손대지 않아도 작동한다 (디스플레이 자동화는 v1.1 후보, [live-test] 뒤).
//
// 게이트(when) 평가는 lookup(엔진 makeLookup)을 받아서 한다. lookup이 없으면(상태 미상)
// when 있는 팩은 닫힌 것으로 취급 — 모르는 상태에서 성인 팩을 여는 사고가 없게.

const { evaluate, truthy } = require('./expr');

/** 팩의 게이트가 열려 있나 (enabled 토글 + when 조건) */
function packOpen(pack, lookup) {
  if (!pack || pack.enabled === false) return false;
  if (pack.when == null || pack.when === '') return true;
  if (!lookup) return false;
  try { return truthy(evaluate(pack.when, lookup, null)); } catch { return false; }
}

/** 게이트가 열린 팩들 (선언 순서 유지) */
function openPacks(schema, lookup) {
  return (schema?.assets?.packs || []).filter((p) => packOpen(p, lookup));
}

function whoSlot(pack) {
  return (pack.slots || []).find((s) => s.id === 'who') || null;
}

/** 이 팩이 담당하는 인물 목록 — who 칸 값 ∪ 팩 레벨 chars */
function packChars(pack) {
  const ws = whoSlot(pack);
  return [...(pack.chars || []), ...(ws ? ws.values || [] : [])];
}

/**
 * 라우팅 — 인물을 담당하는 열린 팩 **전부** (선언 순). v0.87.3부터 한 인물에 구조가 다른
 * 팩이 공존한다 (실사고: 일반 감정 팩 + 성행위 팩이 인물을 공유하는데 뒷팩이 통째로 죽었다
 * — "사용처가 다른데 겹친다는 이유로 못 쓰게 만든다"). 어느 팩이냐는 보조가 **채운 칸**이
 * 고른다 (resolveImage의 구조 라우팅). 보조에게 팩 id를 고르게 하지 않는 원칙은 그대로다.
 */
function routePacks(schema, who, lookup) {
  if (!who) return [];
  return openPacks(schema, lookup).filter((p) => packChars(p).includes(who));
}

/** 첫 후보 팩 — 먼저 선언된 팩 우선 (조용한 덮어쓰기 금지, 왕복 패치의 충돌 원칙과 같다) */
function routePack(schema, who, lookup) {
  return routePacks(schema, who, lookup)[0] || null;
}

/**
 * 칸 값들을 팩 규약대로 조합해 에셋 이름을 만든다.
 * choice = { 칸id: 값 } — 필수 칸이 비면 null (조합 불가), optional 칸은 빠져도 된다.
 * dropOptional = true면 optional 칸을 값이 있어도 뺀다 (폴백 사다리용).
 */
function composeName(pack, choice, dropOptional = false) {
  const parts = [];
  for (const s of pack.slots || []) {
    const v = choice ? choice[s.id] : undefined;
    if (v == null || v === '') {
      if (s.optional) continue;
      return null;
    }
    if (s.optional && dropOptional) continue;
    parts.push(String(v));
  }
  return parts.length ? parts.join(pack.sep ?? '_') : null;
}

/** 팩 format의 {name}·{칸id} 자리표시자를 채워 출력 태그를 만든다 */
function renderTag(pack, name, choice) {
  return String(pack.format || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    if (key === 'name') return name ?? '';
    const v = choice ? choice[key] : undefined;
    return v == null ? '' : String(v);
  });
}

// ── 실존 대조 Set · 번호 변형 (v1.27.2) ───────────────────────
// 같은 감정 그림 여러 장 — PC에선 같은 이름 파일을 못 두니 'azki.nude.determined.1/.2/.3'처럼 번호를 붙여 올린다.
// 리수(리수바드 1.1.4 소스 실측, docs/design-에셋-슬롯.md "번호 변형")는 정확히 같은 이름이 없으면 비슷한 이름을 찾는다:
// 확장자와 구분자(공백~'.' · '_')를 지운 뒤 글자 차이를 세고(에셋 최대 차이, 기본 4), **똑같이 가까운 이름을 전부 모아**
// '캐릭터 + 메시지 위치'로 고정된 난수로 하나를 고른다. 그래서 번호 없는 이름으로 부르면 그 번호들이 다 후보다.
// 심코어는 고르지 않는다 — 그 이름이 "있다"고만 쳐서 실존 대조·폴백 사다리에서 떨어뜨리지 않는다.
// 알려진 이미지 확장자만 뗀다 — 일반 꼬리 규칙(\.[a-z0-9]+$)은 'Nakano_Miku.default'를 깎는다 (v0.83.2 실사고).
const IMG_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
// 번호 = 이름 끝 1~3자리 숫자. 구분자(. _ - 공백)가 있으면 앞이 숫자로 끝나도 되고(outfit2-1 → outfit2),
// 붙여 쓰면 앞이 글자로 끝나야 한다(happy3 → happy). 네 자리 이상(img_2024)·숫자뿐인 이름은 번호가 아니다.
const VARIANT_SEP_RE = /^(.*[^._\- ])[._\- ](\d{1,3})$/;
const VARIANT_TIGHT_RE = /^(.*[^._\-\s\d])(\d{1,3})$/;

function stripImgExt(name) {
  return String(name ?? '').replace(IMG_EXT_RE, '');
}

/** 이름 끝 번호를 뗀다 — { base: 부를 이름, num: 번호 글자 } 또는 null (확장자는 먼저 뗀다) */
function variantOf(name) {
  const n = stripImgExt(name);
  const m = VARIANT_SEP_RE.exec(n) || VARIANT_TIGHT_RE.exec(n);
  return m ? { base: m[1], num: m[2] } : null;
}

/**
 * 실존 대조 Set — 원래 이름 + 확장자 뗀 꼴(v1.4.1, 리수 버전마다 이름에 확장자가 붙기도 한다) + 번호 뗀 이름(v1.27.2).
 * 런타임(어댑터 getAssetNameSet)과 편집기 커버리지가 같이 쓴다 — 둘이 다르게 세면 커버리지 표시가 거짓말이 된다.
 * 이름이 하나도 없으면 null (대조 생략 — 정조합 신뢰, 예전 규약 그대로).
 */
function assetNameSet(names) {
  const set = new Set();
  for (const raw of names || []) {
    if (raw == null) continue;
    const n = String(raw);
    set.add(n);
    const b = stripImgExt(n);
    if (b && b !== n) set.add(b);
    const v = variantOf(b);
    if (v) set.add(v.base);
  }
  return set.size ? set : null;
}

/**
 * 번호 무리 — 편집기 진단용. [{ base, picks, wider, shadowed }] (처음 나온 순서)
 * picks    = 리수가 고르는 후보: 번호 자릿수가 가장 짧은 것들 (리수는 글자 차이가 가장 적은 이름만 모은다 —
 *            1~9 옆의 10은 한 글자 더 멀어서 빠진다. 01~12처럼 자릿수를 맞추면 전부 후보)
 * wider    = 자릿수가 더 길어 안 나오는 것
 * shadowed = 번호 없는 같은 이름이 있다 — 그게 정확히 맞아 먼저 잡히므로 번호 붙은 그림은 안 나온다
 */
function variantGroups(names) {
  const plain = new Set();
  const groups = new Map();
  for (const raw of names || []) {
    if (raw == null || raw === '') continue;
    const n = stripImgExt(raw);
    const v = variantOf(n);
    if (!v) { plain.add(n); continue; }
    if (!groups.has(v.base)) groups.set(v.base, []);
    groups.get(v.base).push({ name: n, width: v.num.length });
  }
  return [...groups.entries()].map(([base, all]) => {
    const min = Math.min(...all.map((x) => x.width));
    const names = (keep) => [...new Set(all.filter(keep).map((x) => x.name))];
    return {
      base,
      picks: names((x) => x.width === min),
      wider: names((x) => x.width > min),
      shadowed: plain.has(base),
    };
  });
}

/**
 * 실존 대조 + 폴백 사다리 (팩 단위) — 슬롯 방식의 유일한 약점(비어 있는 칸 조합)을 흡수한다.
 * 인물별 이미지 개수·감정 목록이 달라도 팩은 합집합 한 번만 선언하면 되는 이유.
 *
 * assetSet: 실물 에셋 이름 Set. null이면 대조 불가 환경 — 사다리 없이 정조합을 그대로 믿는다.
 * 사다리: ① 정조합 → ② optional 칸 제거 → ③-a 한 칸씩 폴백 치환(채운 값은 지킨다)
 *         → ③-b 폴백값 전부 치환(who 제외, ±optional 제거) → 전부 실패면 null (삽입 생략).
 * demoted = 정조합이 아닌 걸로 살아남았다는 표시 (폴백률 진단용).
 * 라우팅과 분리해 둔 이유: 편집기 커버리지가 "이 빠진 조합, 폴백으로 구제되나"를 같은
 * 사다리로 미리 재기 위해 (구제 여부가 다르게 계산되면 표시가 거짓말이 된다).
 */
function resolveInPack(pack, choice, assetSet) {
  // verify:false — 실존 대조를 끄고 정조합을 신뢰한다 (v0.54.6). 에셋이 모듈에 살아서
  // 플러그인이 이름 목록을 못 읽는 환경(실측: db 권한 잠긴 리수)용. 이게 없으면 캐릭터
  // 이름만 든 부분 Set이 모듈 조합을 전부 "없음"으로 걸러 이미지가 영영 안 나간다.
  const set = pack.verify === false ? null : assetSet;
  const tryName = (c, dropOpt) => {
    const name = composeName(pack, c, dropOpt);
    if (!name) return null;
    if (set && !set.has(name)) return null;
    return name;
  };

  let name = tryName(choice, false);
  let demoted = false;
  let used = choice;
  if (name == null) {
    name = tryName(choice, true);
    if (name != null) demoted = true;
  }
  if (name == null) {
    // ③-a 한 칸씩만 폴백 치환 (v0.87.3) — 채운 값(예: wear=nude)을 지키면서 없는 칸만
    //     강등한다. 전부 치환이 먼저면 유효한 wear까지 cloth로 뒤집힌 채 구제되는 사고.
    for (const s of pack.slots || []) {
      if (s.id === 'who' || s.fallback == null) continue;
      const one = { ...choice, [s.id]: s.fallback };
      name = tryName(one, false) ?? tryName(one, true);
      if (name != null) { demoted = true; used = one; break; }
    }
  }
  if (name == null) {
    // ③-b 폴백값 전부 치환 — who는 그대로 (같은 인물의 폴백 조합으로 강등)
    const fb = { ...choice };
    let has = false;
    for (const s of pack.slots || []) {
      if (s.id === 'who' || s.fallback == null) continue;
      fb[s.id] = s.fallback; has = true;
    }
    if (has) {
      name = tryName(fb, false) ?? tryName(fb, true);
      if (name != null) { demoted = true; used = fb; }
    }
  }
  return name == null ? null : { name, used, demoted };
}

/**
 * 라우팅 + 사다리 + 태그 렌더 — aux 모드의 한 장 해소 경로.
 *
 * 구조 라우팅 (v0.87.3): 인물의 후보 팩이 여럿이면 어느 팩이냐는 **채운 칸**이 고른다.
 * 1차 — 정조합(폴백 사다리 없이)이 되는 팩을 선언 순으로: {who, wear, act}는 emo가 필수인
 *   감정 팩을 조용히 지나 성행위 팩에 안착한다. 사다리보다 먼저 해야 하는 이유: 앞 팩의
 *   폴백(emo→default)이 뒷팩용 선택을 삼켜 엉뚱한 기본 감정 이미지가 나가는 것을 막는다.
 * 2차 — 전부 실패하면 기존 폴백 사다리를 선언 순으로 (앞 팩에 없는 이미지는 뒷팩이 예비).
 */
function resolveImage(schema, choice, assetSet, lookup) {
  const who = choice && choice.who;
  const cands = routePacks(schema, who, lookup);
  if (!cands.length) return { ok: false, reason: 'no-pack', who: who ?? null };
  for (const pack of cands) {
    const set = pack.verify === false ? null : assetSet;
    const name = composeName(pack, choice, false);
    if (name != null && (!set || set.has(name))) {
      return { ok: true, name, tag: renderTag(pack, name, choice), pack: pack.id, demoted: false };
    }
  }
  // 사다리도 **구조가 맞는 팩 먼저** — 채운 칸이 필수 칸을 다 덮는 팩이 이 선택의 의도다.
  // 순서를 안 가리면 앞 팩의 전체 폴백이 남의 선택을 구조째 삼킨다 (act 선택이
  // 앞 팩 폴백으로 emo=default·wear까지 뒤집힌 채 나가는 실측 사고).
  const filled = new Set(Object.keys(choice || {}).filter((k) => choice[k] != null && choice[k] !== ''));
  const fits = (p) => (p.slots || []).every((s) => s.id === 'who' || s.optional || filled.has(s.id));
  for (const pack of [...cands.filter(fits), ...cands.filter((p) => !fits(p))]) {
    const r = resolveInPack(pack, choice, assetSet);
    if (r) return { ok: true, name: r.name, tag: renderTag(pack, r.name, r.used), pack: pack.id, demoted: r.demoted };
  }
  return { ok: false, reason: 'no-asset', who, pack: cands[0].id };
}

// ── 서사 위치 삽입 (by: 'aux_flow') ──────────────────────────
// 위치를 서수("3번째 문단 뒤")가 아니라 본문 인용(앵커)으로 받는다 — 실존 대조와 같은 원리로,
// 검증할 수 없는 답은 받지 않는다. 인용은 본문에서 찾아지거나, 못 찾으면 놓지 않으면 그만이다.

/**
 * 앵커 탐색 사다리 — ① 정확 일치 → ② 공백 정규화(보조가 줄바꿈을 뭉개 인용하는 경우)
 * → ③ 정규화 앞 12자(인용 뒷부분이 어긋난 경우). 전부 실패면 -1.
 */
function findAnchor(content, anchor) {
  if (!content || anchor == null) return -1;
  const a = String(anchor).trim();
  if (!a) return -1;
  let i = content.indexOf(a);
  if (i >= 0) return i;
  const norm = (s) => s.replace(/\s+/g, ' ');
  const nc = norm(content), na = norm(a);
  i = nc.indexOf(na);
  if (i < 0 && na.length >= 6) i = nc.indexOf(na.slice(0, 12));
  return i < 0 ? -1 : mapNormIndex(content, i);
}

/** 공백 정규화된 문자열의 인덱스를 원본 인덱스로 역매핑 */
function mapNormIndex(content, target) {
  let n = 0, prevWs = false;
  for (let i = 0; i < content.length; i++) {
    const ws = /\s/.test(content[i]);
    if (ws && prevWs) continue;
    if (n === target) return i;
    n++;
    prevWs = ws;
  }
  return content.length;
}

/**
 * 항목마다 앵커를 찾아 그 문단 바로 뒤에 태그를 놓는다.
 * items = [{ tag, anchor }] (이미 resolveImage를 통과한 태그만).
 * 못 찾은 항목은 생략하되, 한 장도 못 놓았는데 살아남은 항목이 있으면
 * 첫 장을 맨 앞에 놓는다 (aux 단일 모드로 강등 — 이미지가 아예 없는 턴 방지).
 * 반환 { text, placed, dropped, demoted } — demoted = 맨 앞 강등이 일어났다는 표시.
 */
function placeImages(content, items) {
  const seen = new Set();
  const uniq = (items || []).filter((x) => x && x.tag).slice(0, 4).filter((x) => {
    const k = x.tag + '\n' + (x.anchor ?? ''); // 태그에 개행이 없으니 안전한 구분자
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  const points = [];
  let dropped = 0;
  uniq.forEach((it, idx) => {
    const i = findAnchor(content, it.anchor);
    if (i < 0) { dropped++; return; }
    const para = content.indexOf('\n\n', i); // 앵커가 든 문단의 끝 (없으면 본문 끝)
    points.push({ at: para >= 0 ? para : content.length, tag: it.tag, idx });
  });
  if (!points.length) {
    if (uniq.length) return { text: uniq[0].tag + '\n\n' + content, placed: 1, dropped: uniq.length - 1, demoted: true };
    return { text: content, placed: 0, dropped, demoted: false };
  }
  // 뒤에서부터 삽입해야 앞 인덱스가 안 밀린다. 같은 지점은 선언 순서가 본문 순서가 되게 역순 처리
  points.sort((a, b) => b.at - a.at || b.idx - a.idx);
  let text = content;
  for (const p of points) text = text.slice(0, p.at) + '\n\n' + p.tag + text.slice(p.at);
  return { text, placed: points.length, dropped, demoted: false };
}

/**
 * main 모드 주입문 — 지금 손으로 쓰던 이미지 지침 블록을 SimCore가 대신 쓴다.
 * 곱셈이 덧셈이 되고(Σ 인물+감정), 닫힌 팩은 통째로 빠진다. 모델에게 가는 문구라 영어.
 * 대조가 불가능한 모드라 "확신 없으면 태그 생략"을 항상 깐다.
 */
function mainInjectionText(schema, lookup) {
  if ((schema?.assets?.by ?? 'aux') !== 'main') return '';
  const packs = openPacks(schema, lookup);
  if (!packs.length) return '';
  // "넣어도 된다"로 시작하면 모델이 통째로 건너뛰는 응답이 가끔 나온다 (유저 실기 2026-12-24 — 여섯 명 장면, 대사 18줄에 0장). 한 번 빠지면
  // 다음 응답이 그걸 본받는다(콜드 스타트). 쓰임새(usage)를 적은 봇은 그 자리에 매번 넣으라고 한다 (v1.55.0)
  const out = [packs.some((p) => p.usage)
    ? '[Image tags] Insert image tags in the narration wherever a pack\'s "use for" note calls for one — in every reply, even if an earlier reply had none.'
    : '[Image tags] You may insert image tags in the narration.',
    'Compose tag names ONLY from the values below and never invent one. If no value fits, use the one marked (default); if none is marked, omit the tag.'];
  const told = new Map();   // 긴 목록은 한 번만 — 여섯 명이 같은 표정 목록을 쓰면 여섯 벌이 실려 지시가 묻혔다 (14,000자 중 12,500자)
  for (const p of packs) {
    // ⚠ 구분자 좌우에 공백을 덧대는 건 sep이 눈에 보이는 문자일 때만 (v1.5.4).
    // sep=' '인 팩을 ` ${sep} `로 이으면 포맷 줄이 "who   outfit   [emo]" — 세 칸짜리
    // 본보기가 되고, 모델이 그대로 베껴 <img="A   B   C">를 쓴다. 에셋 이름은 한 칸이라
    // 대조가 통째로 죽는다 (실사고: "에셋이 안 나온다" 제보의 뿌리).
    const sep = p.sep ?? '_';
    const order = (p.slots || []).map((s) => s.optional ? `[${s.id}]` : s.id)
      .join(sep.trim() ? ` ${sep} ` : sep);
    out.push(`- pack "${p.id}": format ${p.format} · name = ${order}`);
    if (p.usage) out.push(`  use for: ${p.usage}`); // 쓰임새 — 팩이 여럿일 때 선택 기준 (v0.88)
    for (const s of p.slots || []) {
      const list = (s.values || []).join(', '), key = s.id + '\n' + list, seen = list.length > 60 ? told.get(key) : null;
      if (!told.has(key)) told.set(key, p.id);
      out.push(`  ${s.id}${s.optional ? ' (optional)' : ''}${s.fallback != null && (s.values || []).includes(s.fallback) ? ` (default: ${s.fallback})` : ''}: ${seen ? `same list as pack "${seen}"` : list}`);
    }
    if (p.chars && p.chars.length) out.push(`  for characters: ${p.chars.join(', ')}`);
  }
  return out.join('\n');
}

/**
 * aux 계열 모드용 지시 조각 — 보조 응답 JSON에 이미지 필드를 얹어 받기 위한 스펙.
 * 보조는 인물·감정만 고른다 (팩 선택·조합·대조는 SimCore 몫 — 고를 것이 늘면 틀릴 것도 는다).
 * by:'aux'      → "image" 단일 객체 (맨 앞 1장)
 * by:'aux_flow' → "images" 배열 + 앵커(본문 인용) — 위치까지 고르되 검증 가능한 형태로만
 * 반환: { instruction, whoValues, slotIds } — 팩이 없으면 instruction ''.
 */
function auxImageSpec(schema, lookup) {
  const by = schema?.assets?.by ?? 'aux';
  if (by !== 'aux' && by !== 'aux_flow') return { instruction: '', whoValues: [], slotIds: [] };
  const packs = openPacks(schema, lookup);
  if (!packs.length) return { instruction: '', whoValues: [], slotIds: [] };
  const whoValues = [...new Set(packs.flatMap((p) => packChars(p)))];
  const slotVals = new Map(); // 칸 id → 값 합집합 (who 제외)
  for (const p of packs) {
    for (const s of p.slots || []) {
      if (s.id === 'who') continue;
      const set = slotVals.get(s.id) || new Set();
      for (const v of s.values || []) set.add(v);
      slotVals.set(s.id, set);
    }
  }

  // ⚠ 인물마다 **필요한 칸이 다르다** (v0.75). 팩이 하나면 합집합 = 그 팩이라 평평한 목록이
  //   정확하지만, 둘부터는 거짓말이 된다: 보조는 "이 인물에 어울리는 칸만" 채우는데 그 인물의
  //   팩이 요구하는 필수 칸을 모르니 빠뜨리고, composeName이 null을 내 이미지가 통째로 사라진다.
  //   (실측 제보: "종류와 형식이 조금만 복잡해지면 거의 안 돌아간다")
  //   구조는 **라우팅되는 팩**이 정한다 — composeName이 그 팩의 칸만 읽기 때문이다.
  //   어휘는 그 인물을 담당하는 열린 팩들의 합집합: values는 강제되지 않고 실존 대조로만
  //   걸러지므로, 게이트 팩이 어휘를 넓히는 기존 설계가 그대로 산다.
  // 인물별 구조 변형 (v0.87.3) — 후보 팩의 칸 id 집합이 앞 변형의 **부분집합**이면 그
  // 변형에 어휘만 넓힌다 (성인 게이트 팩이 emo 어휘를 더하는 기존 패턴 그대로). 새 칸 id를
  // 가진 팩은 **별도 변형**으로 나란히 제시한다 — 감정 팩과 성행위 팩이 인물을 공유하는
  // 패턴 (실사고: 뒷팩이 통째로 죽어 "사용처가 다른데 못 쓴다"). 채운 칸이 팩을 고르므로
  // (resolveImage 구조 라우팅) 보조는 여전히 팩 id를 모른다.
  const groups = []; const bySig = new Map();
  for (const who of whoValues) {
    const cands = routePacks(schema, who, lookup);
    if (!cands.length) continue;
    const variants = []; // [{ ids: [{id, optional}], packs: [팩] }]
    for (const p of cands) {
      const ids = (p.slots || []).filter((s) => s.id !== 'who').map((s) => ({ id: s.id, optional: !!s.optional }));
      const host = variants.find((v) => ids.every((f) => v.ids.some((g) => g.id === f.id)));
      if (host) { host.packs.push(p); continue; }
      variants.push({ ids, packs: [p] });
    }
    // usage(쓰임새 한 줄, v0.88) — 같은 인물에 field set이 여럿이면 "어느 쪽을 언제 쓰나"의
    // 판단 기준이 없어 보조가 헷갈린다 (실기 지적: "에셋 명 조합만 받으면 헷갈릴듯").
    // 팩 제작자가 적은 한 줄을 그 변형의 선택 기준으로 실어 보낸다.
    const varData = variants.map((v) => ({
      fields: v.ids.map((f) => ({
        id: f.id,
        optional: f.optional,
        values: [...new Set(v.packs.flatMap((p) => (p.slots || [])
          .filter((x) => x.id === f.id).flatMap((x) => x.values || [])))],
      })),
      usage: [...new Set(v.packs.map((p) => p.usage).filter(Boolean))].join(' / ') || null,
    }));
    const sig = JSON.stringify(varData);
    if (bySig.has(sig)) { bySig.get(sig).chars.push(who); continue; }
    const g = { chars: [who], variants: varData };
    bySig.set(sig, g); groups.push(g);
  }

  // 구조가 한 가지뿐이면 예전 평평한 형태 그대로 — 팩 하나짜리 봇(대다수)에 군더더기를 안 붙인다
  const uniform = groups.length <= 1 && (groups[0]?.variants.length ?? 1) <= 1;
  const multiSet = groups.some((g) => g.variants.length > 1);
  const shape = uniform
    ? ['"who": <character>', ...[...slotVals.keys()].map((k) => `"${k}": <${k}>`)].join(', ')
    : '"who": <character>, plus that character\'s own fields';
  const fieldText = (f) => `"${f.id}"${f.optional ? ' (optional)' : ''}: one of [${f.values.join(', ')}]`;
  const variantText = (v) => (v.fields.length ? v.fields.map(fieldText).join(' · ') : '(no extra fields)')
    + (v.usage ? ` — use for: ${v.usage}` : '');
  const soloUsage = uniform ? (groups[0]?.variants[0]?.usage
    ?? ([...new Set(packs.map((p) => p.usage).filter(Boolean))].join(' / ') || null)) : null;
  const vocab = uniform
    ? [
      `who: one of [${whoValues.join(', ')}]`,
      ...[...slotVals.entries()].map(([k, set]) => `${k}: one of [${[...set].join(', ')}]`),
      ...(soloUsage ? [`use for: ${soloUsage}`] : []),
    ]
    : [
      'Fields differ per character. Fill EXACTLY the fields listed on that character\'s line — omitting a listed field drops the image entirely.',
      ...(multiSet ? ['Where a character lists multiple field sets, pick the ONE set that fits the current scene (each set\'s "use for" note is the criterion) and fill ALL its fields.'] : []),
      ...groups.map((g) => g.variants.length === 1
        ? `- ${g.chars.join(', ')} — ${variantText(g.variants[0])}`
        : `- ${g.chars.join(', ')} — one of ${g.variants.length} field sets: `
          + g.variants.map((v, i) => `(${i + 1}) ${variantText(v)}`).join('  OR  ')),
    ];
  const lines = by === 'aux_flow'
    ? [
      `Also include "images": [{ ${shape}, "anchor": <quote> }] — up to 3 entries in narrative order, one per beat where the visual focus changes.`,
      'anchor: a short quote (10-25 chars) copied EXACTLY, verbatim, from the narrative above. The image is inserted right after the paragraph containing it; if the quote is not found verbatim, that image is dropped.',
      ...vocab,
      'If no clear scene focus, set "images": [].',
    ]
    : [
      `Also include "image": { ${shape} } for the main character of this scene.`,
      ...vocab,
      'If no clear scene focus, set "image": null.',
    ];
  return { instruction: lines.join('\n'), whoValues, slotIds: [...slotVals.keys()] };
}

// ── 빠진 그림 채우기 (v1.55.0, assets.fill) ─────────────────
// 본문 AI가 그림을 고르는 봇(by: 'main')에서 태그가 통째로 빠진 응답이 가끔 온다. VN 무대는 인물 · 이름표 · 간격을 그 태그로 세우니 화면이 맨글이 되고,
// 다음 응답이 그걸 본받아 계속 빠진다. 어차피 매 턴 부르는 보조에게 **대사 번호마다 누구 · 무슨 표정인지**만 묻고, 이름 조합과 자리는 여기서 정한다.
// 번호는 서사에서 다시 세면 똑같이 나온다 — 인용(앵커)처럼 못 찾는 일이 없다.
const SAID_RE = /^[ \t]*["“”「『]/;
const FILL_MAX = 40;

/** 켜져 있나 — VN 봇은 안 적어도 켜짐, 다른 봇은 fill: true일 때만 */
function fillOn(schema) {
  const A = schema?.assets;
  return !!A && A.by === 'main' && (A.packs?.length ?? 0) > 0 && (typeof A.fill === 'boolean' ? A.fill : schema.vn?.on === true);
}

/** 대사로 시작하는 줄들 → [{ at, text, tagged }]. 울타리 코드와 <쪽지> 안은 뺀다 */
function saidLines(text, ends) {
  const out = [];
  let at = 0, fence = false, memo = null;
  for (const line of String(text ?? '').split('\n')) {
    const t = line.trim();
    if (/^(```|~~~)/.test(t)) fence = !fence;
    else if (!fence) {
      const open = /^<([a-zA-Z][\w-]*)>$/.exec(t);
      if (memo) { if (t === `</${memo}>`) memo = null; } else if (open && text.includes(`</${open[1]}>`, at)) memo = open[1];
      else if (SAID_RE.test(line)) out.push({ at, text: t, tagged: ends.has(text.slice(0, at).trimEnd().length) });
    }
    at += line.length + 1;
  }
  return out;
}

/** 이 응답에 물을 것 — { lines: [{ n, at, text }], people: Map(인물 → { pack, asks, fixed }), groups } 또는 null(멀쩡하거나 해당 없음) */
function fillAsk(schema, lookup, narrative) {
  if (!fillOn(schema) || !narrative) return null;
  const text = String(narrative), ends = new Set();
  let tags = 0;
  for (const { re } of require('./vn').tagPatterns(schema.assets.packs)) for (const m of text.matchAll(re)) { const e = m.index + m[0].length; if (!ends.has(e)) { ends.add(e); tags++; } }
  const said = saidLines(text, ends);
  if (!said.length || tags >= Math.max(1, said.length * 0.25)) return null;   // 유저 대사가 섞여 있어 보통 절반쯤만 붙는다 — 넷에 하나도 안 되면 빠뜨린 것
  const people = new Map(), groups = new Map();
  for (const who of new Set(openPacks(schema, lookup).flatMap((p) => packChars(p)))) {
    const cands = routePacks(schema, who, lookup), rest = (p) => (p.slots || []).filter((s) => s.id !== 'who');
    const pack = cands.find((p) => rest(p).every((s) => s.optional || s.fallback != null || (s.values || []).length === 1)) || cands[0];
    if (!pack) continue;
    const asks = rest(pack).filter((s) => !s.optional && (s.values || []).length > 1), key = JSON.stringify(asks.map((s) => [s.id, s.values]));
    people.set(who, { pack, asks, fixed: Object.fromEntries(rest(pack).filter((s) => (s.values || []).length === 1 && !s.optional).map((s) => [s.id, s.values[0]])) });
    if (!groups.has(key)) groups.set(key, { who: [], asks });
    groups.get(key).who.push(who);
  }
  const lines = said.filter((l) => !l.tagged).slice(0, FILL_MAX).map((l, i) => ({ n: i + 1, ...l }));
  return people.size && lines.length ? { lines, people, groups: [...groups.values()] } : null;
}

/** 보조 프롬프트에 얹는 글 — 빠진 것이 없으면 '' */
function fillInstruction(schema, lookup, narrative) {
  const q = fillAsk(schema, lookup, narrative);
  if (!q) return '';
  const names = schema.vn?.names || {}, call = (w) => (typeof names[w] === 'string' && names[w] !== w ? `${w} = ${names[w]}` : w);
  const cut = (t) => (t.length > 70 ? t.slice(0, 70) + '…' : t);
  return [
    `- 이번 서사는 대사 위에 붙을 그림이 빠졌다. 아래 번호의 대사마다 말한 사람과 그 표정을 최상위(changes 바깥) "faces" 배열에 적어라: [[번호, "인물", ${q.groups[0].asks.map((s) => `"${s.id}"`).join(', ') || '…'}], …]. 앞뒤 서술로 누가 말했는지 정한다. 아래 인물이 아닌 사람(유저 포함)의 대사와 누구 말인지 모르겠는 대사는 빼라.`,
    ...q.groups.map((g) => `  인물 ${g.who.map(call).join(' · ')}${g.asks.map((s) => ` / ${s.id}: ${(s.values || []).join(', ')}`).join('')}`),
    ...q.lines.map((l) => `  ${l.n}. ${cut(l.text)}`),
  ].join('\n');
}

/** 보조가 적어 온 faces → 태그를 끼운 글. 대사 바로 윗줄 — 본문 AI가 제대로 썼을 때와 같은 모양이다. 반환 { text, placed } */
function placeFaces(schema, lookup, content, faces, assetSet) {
  const same = { text: content, placed: 0 }, q = Array.isArray(faces) ? fillAsk(schema, lookup, content) : null;
  if (!q) return same;
  const low = (x) => String(x ?? '').trim().toLowerCase(), names = Object.entries(schema.vn?.names || {});
  const whoOf = (x) => [...q.people.keys()].find((w) => low(w) === low(x)) ?? names.find(([w, n]) => q.people.has(w) && low(n) === low(x))?.[0];
  const at = new Map();
  for (const f of faces) {
    const row = Array.isArray(f) ? f : f && typeof f === 'object' ? [f.n, f.who] : null;
    const line = row && q.lines.find((l) => l.n === Number(row[0])), who = row && whoOf(row[1]);
    if (!line || !who || at.has(line.at)) continue;
    const { pack, asks, fixed } = q.people.get(who), choice = { ...fixed, who };
    asks.forEach((s, i) => { const v = Array.isArray(f) ? row[i + 2] : f[s.id]; choice[s.id] = (s.values || []).find((x) => low(x) === low(v)) ?? s.fallback ?? s.values[0]; });
    const hit = resolveInPack(pack, choice, assetSet);
    if (hit) at.set(line.at, renderTag(pack, hit.name, hit.used));
  }
  let text = content;
  for (const [i, tag] of [...at].sort((a, b) => b[0] - a[0])) text = text.slice(0, i) + tag + '\n' + text.slice(i);
  return { text, placed: at.size };
}

// ── 모듈 팩 매니페스트 (v0.94) ────────────────────────────────
// 치명적 배포 구멍의 처방: 이미지는 모듈에 실어 보낼 수 있는데(module_assets) 팩 정의 —
// 에셋 지침(format·슬롯·usage·when) — 는 스키마에만 살아서, 에셋 애드온을 모듈로 낼 방법이
// 없었다. 규약: 모듈 로어북에 comment가 '⚙simcore-pack'인 항목을 두고 내용에 팩 JSON을
// 싣는다 (⚙simcore 세이브 동봉 스키마와 같은 규약 계열). 스키마가 assets.moduleManifests로
// 옵트인하면 어댑터가 활성 모듈을 스캔해 여기 병합기로 팩을 얹는다 — 받는 쪽은 임포트만.
const MANIFEST_COMMENT = '⚙simcore-pack';
/** 로어북 이름(코멘트)이 매니페스트 표식인가 — 이모지 변형 선택자(U+FE0F)·앞뒤 공백·대소문자는 무시한다 (v1.9.25).
 *  실기: 리수 로어북 이름 칸에 ⚙️(변형 선택자 붙은 이모지)로 들어가면 정확 일치가 깨져 "항목이 없어요"만 떴다. */
function isManifestComment(c) {
  return String(c ?? '').replace(/\uFE0F/g, '').trim().toLowerCase() === MANIFEST_COMMENT;
}

/** 매니페스트 내용 → 팩 후보 배열. {packs:[...]} / [...] / 단일 팩 객체 다 받는다 */
function parseManifest(text) {
  let v;
  try { v = JSON.parse(String(text ?? '')); }
  catch (e) { return { packs: [], error: 'JSON 파싱 실패: ' + e.message }; }
  const arr = Array.isArray(v) ? v : (v && Array.isArray(v.packs)) ? v.packs
    : (v && typeof v === 'object') ? [v] : null;
  if (!arr) return { packs: [], error: '팩 객체·배열·{packs:[...]} 중 하나여야 함' };
  return { packs: arr.filter((p) => p && typeof p === 'object'), error: null };
}

/**
 * 모듈 팩 병합 — 후보를 하나씩 스키마에 얹어 validateFn(validateSchema)으로 검사하고,
 * 통과한 것만 origin:'module' 표시를 달아 받아들인다. 스키마는 로드 시점에 이미 유효하므로
 * 새 오류는 전부 그 후보의 몫이다. id 충돌은 검증(중복 id)이 잡는다 — 스키마 팩과
 * 먼저 온 모듈 팩이 우선. source가 비면 모듈 이름을 넣는다 (고아 팩 추적).
 * manifests = [{ label, content }] (활성 모듈 순서 = 우선순위)
 */
function mergeModulePacks(schema, manifests, validateFn, cap = 8) {
  const warnings = [];
  const accepted = [];
  const basePacks = (schema?.assets?.packs || []).filter((p) => p && p.origin !== 'module');
  for (const m of manifests || []) {
    const { packs, error } = parseManifest(m.content);
    if (error) { warnings.push(`모듈 '${m.label}': ${error}`); continue; }
    for (const raw of packs) {
      if (accepted.length >= cap) {
        warnings.push(`모듈 팩 상한(${cap}) 초과 — '${m.label}'의 나머지는 무시`);
        break;
      }
      const cand = { ...raw, origin: 'module' };
      if (!cand.source) cand.source = `모듈 ${m.label}`;
      const test = {
        ...schema,
        assets: { ...(schema.assets || {}), packs: [...basePacks, ...accepted, cand] },
      };
      let v;
      try { v = validateFn(test); } catch (e) { v = { ok: false, errors: [{ path: '$', msg: e.message }] }; }
      if (v && v.ok) accepted.push(cand);
      else {
        const why = (v?.errors || []).slice(0, 2).map((x) => x.msg).join(' / ') || '검증 실패';
        warnings.push(`모듈 '${m.label}' 팩 '${raw.id ?? '?'}' 제외 — ${why}`);
      }
    }
  }
  return { packs: accepted, warnings };
}

/**
 * 그림 이름 목록을 AI에게 보낼 짧은 글로 (v1.56.0) — 한 칸만 다른 이름을 묶는다: `bg.[lake · forest].[day · night]`.
 * 묶은 것을 풀면 원래 이름과 정확히 같다(없는 조합을 만들지 않는다). 확장자와 끝 번호는 뗀다. { text, count }
 */
const SOUND_EXT_RE = /\.(mp3|ogg|wav|m4a|aac|flac|opus|webm)$/i;
function assetDigest(names, cap = 4096) {
  const base = [...new Set((names || []).map((n) => { const s = stripImgExt(String(n ?? '').trim()).replace(SOUND_EXT_RE, ''); return variantOf(s)?.base ?? s; }).filter(Boolean))];
  const kinds = new Map(), size = (s) => new TextEncoder().encode(s).length;
  for (const n of base) {
    const sep = ['.', '_', '-', ' '].find((x) => n.includes(x)) || '', cols = sep ? n.split(sep) : [n], key = `${sep}|${cols.length}`;
    if (!kinds.has(key)) kinds.set(key, { sep, rows: [] });
    kinds.get(key).rows.push(cols.map((c) => [c]));
  }
  const out = [];
  for (const { sep, rows } of kinds.values()) {
    let now = rows;
    for (let c = rows[0].length - 1; c >= 0; c--) {
      const by = new Map();
      for (const r of now) { const k = JSON.stringify(r.map((v, i) => (i === c ? 0 : v))); if (by.has(k)) by.get(k)[c].push(...r[c]); else by.set(k, r.map((v) => [...v])); }
      now = [...by.values()];
    }
    for (const r of now) out.push([r.map((v) => (v.length > 1 ? `[${v.join(' · ')}]` : v[0])).join(sep), r.reduce((n, v) => n * v.length, 1)]);
  }
  const lines = []; let used = 0, left = base.length;
  for (const [line, n] of out) { if (used + size(line) + 1 > cap - 40) break; lines.push(line); used += size(line) + 1; left -= n; }
  if (left > 0) lines.push(`… 이름 ${left}개 더`);
  return { text: lines.join('\n'), count: base.length };
}

module.exports = {
  assetDigest,
  packOpen, openPacks, packChars, whoSlot, routePack, routePacks,
  composeName, renderTag, resolveInPack, resolveImage, findAnchor, placeImages,
  IMG_EXT_RE, stripImgExt, variantOf, assetNameSet, variantGroups,
  mainInjectionText, auxImageSpec, fillOn, fillAsk, fillInstruction, placeFaces,
  MANIFEST_COMMENT, isManifestComment, parseManifest, mergeModulePacks,
};
