//@name simcore
//@api 3.0
//@version 1.79.0
//@display-name SimCore (시뮬 엔진) v1.79.0 🕹️ 놀이판 — 태블릿에서 하는 작은 게임
//@arg aux_model_mode string auto=환경 자동 판별(기본, 권장) / aux=직접 호출 강제 / lua=루아 브리지 강제 / off=상태 자동갱신 끄기 · 비워 두면 지난 설정
//@arg module_assets string off=모듈 에셋 안 읽음(기본, 빠름) / on=활성 모듈의 추가 에셋까지 읽음(이미지가 모듈에 사는 봇용, 느림) · 비워 두면 지난 설정
//@link https://github.com/yuha-665/simcore-release SimCore 배포처
//@update-url https://raw.githubusercontent.com/yuha-665/simcore-release/main/simcore.plugin.js
//
// SimCore 리스 어댑터 — 코어(core/*)는 빌드 시 이 파일 위에 번들됨.
// 빌드: node build.js → dist/simcore.plugin.js
//
// ⚠ [live-test] 표시 지점은 웹리스에서 실제 배선 확인이 필요한 부분.
// ⚠ 리수는 파일의 **모든 줄**에서 `//@`로 시작하는 줄을 머리말로 읽는다 — 본문(코어 포함)에 줄머리 `//@`를 두지 말 것 (test-bundle이 잡는다).
//
// 판마다 무엇이 바뀌었나: https://github.com/yuha-665/simcore-release/blob/main/CHANGELOG.md (소스 리포에서는 docs/업데이트-기록.md)

(async () => {
  const { validateSchema } = SimCore.require('validate');
  const { SimSession, detectInheritSource, stateMark } = SimCore.require('session');
  const { renderStatusHtml, renderPanelTemplate, decodeHitClass, openToken, scopeCss, hasCssSlot, addCssSlot, dropCssSlot, fillCssSlot, onceStyles, onceSaving } = SimCore.require('render');
  const { createSchemaEditor } = SimCore.require('editor');
  const { TEMPLATES } = SimCore.require('templates');
  const engine = SimCore.require('engine');
  const { itemValue, itemExpiry } = SimCore.require('expr');
  const assetsMod = SimCore.require('assets');
  const partyMod = SimCore.require('party');
  const ledMod = SimCore.require('led');         // 💡 전광판 글자 (v1.34.0)
  const tabletMod = SimCore.require('tablet');   // 📟 태블릿 (v1.31.0) — 편성표 패널의 앱 모양
  const calendarMod = SimCore.require('calendar');
  const calView = SimCore.require('calview');   // 📅 달 · 한 해 (v1.65.0)
  const timeMod = SimCore.require('time');
  const boardMod = SimCore.require('board');       // 커뮤니티 보드 (v0.95)
  const shopMod = SimCore.require('shop');         // 상점 (v0.96)
  const msgrMod = SimCore.require('messenger');    // 메신저 (v1.2.0)
  const achMod = SimCore.require('achieve'), achView = SimCore.require('achview');   // 🏅 업적 (v1.63.0) — 규칙 · 그림
  const letterMod = SimCore.require('letters');   // 💌 손편지 (v1.73.0)
  const outside = SimCore.require('outside');   // 🛡 남의 정규식 (v1.78.1)
  const gazMod = SimCore.require('gazette'), gazView = SimCore.require('gazetteview');   // 📰 주간 신문 (v1.74.0) — 규칙 · 그림
  const arcMod = SimCore.require('arcade'), arcView = SimCore.require('arcadeview'), roomView = SimCore.require('playroomview'), watchView = SimCore.require('playwatchview');   // 🕹️ 놀이판 (v1.79.0) — 규칙 · 앱의 그림 · 판의 화면 둘
  const paperMod = SimCore.require('papers'), paperView = SimCore.require('paperview');   // 🧾 결과 종이 (v1.64.0) — 규칙 · 그림
  const bondMod = SimCore.require('bond'), bondView = SimCore.require('bondview');   // 💞 관계 단계 (v1.67.0) — 규칙 · 그림
  const streamMod = SimCore.require('stream'), castView = SimCore.require('streamview');   // 🔴 라이브 방송 (v1.42.0) — 규칙 · 그림
  const talkMod = SimCore.require('msgrapp');      // 💬 톡방 앱 (v1.41.0) — 태블릿 안의 메신저 화면
  const questMod = SimCore.require('quest');       // 의뢰판 (v1.7.9)
  const mapMod = SimCore.require('map');           // 지도 (v1.23.0)
  const vnMod = SimCore.require('vn');             // 🎬 VN 무대 (v1.29.0)
  const startMod = SimCore.require('start');       // 🎮 첫 화면 · 게임 방법 (v1.50.0)
  const bgmMod = SimCore.require('bgm');           // 🎵 배경음악 (v1.46.0)
  const scheduleMod = SimCore.require('schedule'); // 📅 주간 일정 (v1.28.0) — 게임 패널 8호
  const profileMod = SimCore.require('profile');   // 🔀 프로필 (v1.24.0) — 한 봇에 판 여러 벌, 채팅마다 하나
  const githubMod = SimCore.require('github');
  const bundleMod = SimCore.require('bundle');     // 🧩 번들 조각 · 업데이트 병합 (v1.25.0)
  const choiceMod = SimCore.require('choice');     // 보조 갈림길 (v1.8.0) — 지연 경로 적용 (v1.14.6)
  const { makeUnstableRng } = SimCore.require('rng');

  const MARKER_RE = /⟦simcore:(\d+)⟧/g;
  // ── 완성된 ⟦simcore:N⟧만 마커다 (v1.9.27) ──────────────────
  // 포켓리스 제보(2026-09-16): 상태창이 안 뜨고 답변 끝에 `⟦simcore:`만 덩그러니 남는다.
  // 스트리밍 조각이 마커 한가운데서 잘린 채 저장되면 꼬리가 `⟦simcore:`로 끝나는데,
  // 예전엔 판정이 includes('⟦simcore:') 하나여서 **잘린 꼬리도 "마커 있음"**으로 읽혔다.
  // 그 한 줄이 그물 네 개를 동시에 풀었다:
  //   ① output이 "이미 있네" 하고 성한 마커를 안 붙인다  ② display는 MARKER_RE에 안 걸려 상태창을 못 그린다
  //   ③ 마커 유실 복구가 "이미 있다"며 손을 뗀다 (바로 이 사고를 위한 그물인데)
  //   ④ beforeRequest·맥락 추출의 마커 제거가 꼬리를 못 지워 모델에게 새어 나간다
  // → 판정은 완성형만(hasMarker), 꼬리는 지우고 새로 붙인다(stripMarkers).
  const MARKER_ONE_RE = /⟦simcore:\d+⟧/;    // /g는 lastIndex를 끌고 다녀 test()에 쓰면 안 된다
  // 끝에서 잘린 마커 — `⟦`부터 `⟦simcore:123`까지 어느 지점에서 잘렸든 (앞의 빈 줄까지 함께)
  const MARKER_TAIL_RE = /\n*⟦(?:s(?:i(?:m(?:c(?:o(?:r(?:e(?::\d*)?)?)?)?)?)?)?)?$/;
  const hasMarker = (t) => typeof t === 'string' && MARKER_ONE_RE.test(t);
  const stripMarkers = (t) => (typeof t === 'string'
    ? t.replace(MARKER_RE, '').replace(MARKER_TAIL_RE, '').trimEnd()
    : t);
  // ── 번역문에 마커 되붙이기 (v1.10.2) ────────────────────────
  // beforeRequest는 번역 요청에서도 마커를 뗀다 → 번역 결과에 마커가 없다 → 번역문엔 상태창이 안 선다.
  // 떼는 건 그대로 두고, 뗀 번호를 기억했다가 afterRequest에서 결과 끝에 도로 붙인다.
  // 리수가 두 훅을 이어 주지 않으므로 짝은 우리가 맞춘다: 하나면 그것, 여럿이면 숫자·태그 겹침, 애매하면 포기.
  const TR_TTL_MS = 180000;          // 실패한 요청은 afterRequest가 안 온다 — 이만큼 지나면 버린다
  const trPending = [];              // { key, idx: number|null, fp, at }
  let trUnmatched = 0;               // 짝을 못 찾고 지나간 결과 수 — 대기 수를 따라잡으면 전부 끝난 것이라 비운다
  const trHash = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + t.length; };
  const trFingerprint = (t) => {
    const body = String(t ?? '');
    return { nums: body.match(/\d+/g) ?? [], tags: body.match(/<[^<>\n]{1,120}>/g) ?? [] };
  };
  const trOverlap = (a, b) => {       // 다중집합 겹침 / 큰 쪽 크기. 둘 다 비면 null (잴 게 없다)
    if (!a.length && !b.length) return null;
    const bag = new Map();
    for (const x of a) bag.set(x, (bag.get(x) ?? 0) + 1);
    let hit = 0;
    for (const x of b) { const n = bag.get(x) ?? 0; if (n > 0) { hit++; bag.set(x, n - 1); } }
    return hit / Math.max(a.length, b.length);
  };
  const trScore = (src, out) => {
    const parts = [trOverlap(src.nums, out.nums), trOverlap(src.tags, out.tags)].filter((v) => v != null);
    return parts.length ? parts.reduce((x, y) => x + y, 0) / parts.length : null;
  };
  const trExpire = (now) => {
    for (let i = trPending.length - 1; i >= 0; i--) if (now - trPending[i].at > TR_TTL_MS) trPending.splice(i, 1);
    if (!trPending.length) trUnmatched = 0;
  };
  /** 떼기 **전에** 부른다 — 이 요청이 실어 온 마커 번호(마지막 것)와 그걸 실은 메시지 */
  function trFindMarker(messages) {
    let idx = null, carrier = null;
    for (const m of messages ?? []) {
      if (!m || typeof m.content !== 'string') continue;
      const all = [...m.content.matchAll(MARKER_RE)];
      if (all.length) { idx = Number(all[all.length - 1][1]); carrier = m; }
    }
    return { idx, carrier };
  }
  /** 뗀 **뒤에** 부른다 — 대기열에 올린다. 마커 없는 번역도 올린다(안 세면 어긋남을 모른다) */
  function trRemember(messages, found) {
    const now = Date.now();
    trExpire(now);
    const texts = (messages ?? []).map((m) => (m && typeof m.content === 'string' ? m.content : ''));
    const key = trHash(texts.join('\u0001'));
    // 같은 원문 = 같은 요청의 재시도(리수 재시도 루프는 이미 뗀 배열로 다시 온다)거나 [다시 번역] — 합친다.
    // 재시도 때는 마커가 이미 없으니 번호를 null로 덮지 않는다.
    const old = trPending.find((p) => p.key === key);
    if (old) { old.at = now; if (found.idx != null) old.idx = found.idx; return; }
    const body = found.carrier ? found.carrier.content : (texts[texts.length - 1] ?? '');
    trPending.push({ key, idx: found.idx, fp: trFingerprint(body), at: now });
    if (trPending.length > 40) trPending.shift();
  }
  /** 번역 결과에 제 마커를 도로 붙인다. 짝이 애매하면 손대지 않는다 */
  function trRestore(content) {
    const now = Date.now();
    trExpire(now);
    if (!trPending.length) return content;
    const out = trFingerprint(stripMarkers(content));
    let pick = null;
    if (trPending.length === 1) {
      // 하나뿐이면 그게 짝이다. 단 양쪽에 잴 것이 넉넉한데 전혀 안 겹치면 남의 것(제 대기가 만료된 드문 경우)
      const only = trPending[0];
      const s = trScore(only.fp, out);
      const rich = (only.fp.nums.length + only.fp.tags.length >= 3) && (out.nums.length + out.tags.length >= 3);
      if (!(rich && s != null && s < 0.2)) pick = only;
    } else if (out.nums.length + out.tags.length >= 2) {
      const scored = trPending.map((p) => ({ p, s: trScore(p.fp, out) ?? 0 })).sort((a, b) => b.s - a.s);
      if (scored[0].s >= 0.7 && scored[0].s - scored[1].s >= 0.3) pick = scored[0].p;
    }
    if (!pick) {
      trUnmatched++;
      console.log(`[simcore] 번역 결과의 짝을 못 정함 (대기 ${trPending.length}) — 마커를 안 붙입니다. 상태창이 필요하면 [다시 번역]`);
      if (trUnmatched >= trPending.length) { trPending.length = 0; trUnmatched = 0; }   // 떠 있던 번역이 전부 돌아왔다
      return content;
    }
    trPending.splice(trPending.indexOf(pick), 1);
    if (!trPending.length) trUnmatched = 0;
    if (pick.idx == null) return content;
    return stripMarkers(content) + `\n\n⟦simcore:${pick.idx}⟧`;
  }
  const SCHEMA_LORE_COMMENT = '⚙simcore';

  // ── 🔀 프로필 (v1.24.0) — 한 봇에 판 여러 벌, 채팅마다 하나 (core/profile.js · docs/design-프로필.md) ──
  // 기본 판 = ⚙simcore, 프로필 = ⚙simcore:<이름>(기본 판에서 달라진 부분만). 이 채팅의 판 = 상태 예약 키 sim_profile.
  // schema는 늘 "이 채팅이 도는 판"(덧칠 얹은 것)이고, 기본 판은 baseSchema에 따로 둔다.
  let baseSchema = null;        // 기본 판 (⚙simcore 그대로)
  let baseWarnings = [];        // 기본 판 검증 경고
  let profileList = [];         // 캐릭터의 프로필 [{ name, desc, aka, overlay, merged, ok, errors, warnings, error }]
  let currentProfile = null;    // 이 채팅의 판 이름 ('' = 기본) · null = 프로필 없는 봇 (상태에 손대지 않는다)
  let profileNote = null;       // 판을 못 얹어 기본 판으로 돌 때의 알림
  let activeWarnings = null;    // 지금 판의 검증 경고 (같은 채팅 재로드에서도 상태줄이 기본 판 경고로 바뀌지 않게)
  let startProfile = null;      // 새 채팅이 시작할 판 — 캐릭터에 저장. 제 판을 적어 둔 적 없는 시작 전 채팅만 따른다 (v1.27.1 — 판 바꾸기와 따로 고른다)
  let startProfileKey = null;   // sim:start-profile:<캐릭터>
  const profileCache = new Map(); // comment → { base, content, item } — 덧칠·검증은 글이 바뀔 때만 다시
  const PROFILE_KEY = profileMod.PROFILE_KEY;
  /** 로어북 항목 모양 — 스키마·프로필 공용 (키가 절대 안 걸리는 상시 꺼짐 항목) */
  const schemaLoreEntry = (comment, content) => ({
    comment, key: ' __simcore_never__', secondkey: '',
    insertorder: 0, content, mode: 'normal', alwaysActive: false, selective: false,
  });
  /** 캐릭터 로어북의 프로필 목록 — 기본 판 글과 항목 글이 그대로면 지난번 결과를 쓴다 (덧칠+검증은 큰 봇에서 무겁다) */
  function profileListFor(char, base, baseContent) {
    const out = [];
    const seen = new Set();
    for (const l of char?.globalLore || []) {
      const name = profileMod.profileNameOf(l);
      if (name == null || seen.has(name)) continue;
      seen.add(name);
      const c = profileCache.get(l.comment);
      if (c && c.base === baseContent && c.content === l.content) { out.push(c.item); continue; }
      const item = profileMod.readProfile(base, l, validateSchema);
      profileCache.set(l.comment, { base: baseContent, content: l.content, item });
      out.push(item);
    }
    return out;
  }
  /** 이름 → 이 채팅이 돌 판 { schema, profile, note, warnings }. 못 얹으면 기본 판 + 알림 (이름은 지키고 — 고치면 돌아온다) */
  function pickProfileSchema(name) {
    if (!profileList.length) return { schema: baseSchema, profile: null, note: null, warnings: null };
    const n = typeof name === 'string' ? name : '';
    if (!n) return { schema: baseSchema, profile: '', note: null, warnings: null };
    const e = profileMod.findProfile(profileList, n);
    if (!e) return { schema: baseSchema, profile: n, note: `이 채팅의 프로필 '${n}'이(가) 캐릭터에 없어요 — 기본 판으로 돌아요`, warnings: null };
    if (isBlankProfile(e)) {
      return { schema: baseSchema, profile: e.name, note: `프로필 '${e.name}'은(는) 아직 빈 판이에요 — 기본 판으로 돌아요 · [편집 작업공간 → 🔀 프로필 → 편집기에 열기]에서 변수나 기능을 넣고 [캐릭터에 적용]을 누르면 그 판으로 돌아요`, warnings: null };
    }
    if (!e.ok) {
      const why = e.error || `검증 오류 ${e.errors.length}건 (${e.errors.slice(0, 2).map((x) => x.msg).join(' / ')})`;
      return { schema: baseSchema, profile: e.name, note: `프로필 '${e.name}'을(를) 못 얹었어요 — ${why}. 기본 판으로 돌아요 · [편집 작업공간 → 🔀 프로필]에서 고쳐요`, warnings: null };
    }
    return { schema: e.merged, profile: e.name, note: null, warnings: e.warnings };
  }
  /** ⬚ 빈 판 (v1.27.1) — 변수도 켜진 기능도 없는 프로필. 검증을 못 넘어 못 쓰는 판이지만 깨진 게 아니라 아직 안 만든 것이다
   *  (오류 문구는 validate.js의 빈 스키마 오류 — 편집기 검증 리포트도 같은 문구로 알아본다) */
  function isBlankProfile(p) {
    return !!p && !p.ok && !p.error && Array.isArray(p.errors) && p.errors.length === 1
      && p.errors[0].path === '$.vars' && String(p.errors[0].msg || '').startsWith('변수도 켜진 기능도 없음');
  }
  /** 세이브 파일의 판 이름 — 프로필 있는 봇에서만, 없으면 null */
  const savedProfOf = (data) => (profileList.length && typeof data?.current?.vars?.[PROFILE_KEY] === 'string' ? data.current.vars[PROFILE_KEY] : null);
  /** 그 판의 설치본 (편집기 기준선). 못 얹는 프로필도 얹은 모양 그대로 돌려준다 — 고치러 열 수 있게. 없으면 null */
  function installedSchemaFor(name) {
    if (!name) return baseSchema;
    return profileMod.findProfile(profileList, name)?.merged ?? null;
  }
  /** 과거 상태창용 — 그 시점 상태가 돌던 판 (v1.24.0: 프로필을 바꾼 채팅의 옛 메시지가 새 판 모양으로 다시 그려지던 것) */
  function schemaForState(st) {
    if (!profileList.length || !st?.vars) return schema;
    const raw = st.vars[PROFILE_KEY];
    const n = typeof raw === 'string' ? raw : '';
    if (n === (currentProfile ?? '')) return schema;
    if (!n) return baseSchema || schema;
    const e = profileMod.findProfile(profileList, n);
    if (e && e.name === currentProfile) return schema;
    return e && e.ok ? e.merged : (baseSchema || schema);
  }
  /** 루아 브리지에 구울 판들 — 프로필이 없으면 예전처럼 스키마 하나 (지문이 안 바뀌어 설치된 브리지가 노후로 안 뜬다) */
  function bridgeSetCurrent() {
    const ok = profileList.filter((p) => p.ok);
    if (!ok.length || !baseSchema) return schema;
    return [{ name: '', schema: baseSchema }, ...ok.map((p) => ({ name: p.name, schema: p.merged }))];
  }
  /** 같은 것을 캐릭터 로어북에서 바로 — 설치 직후처럼 profileList가 아직 옛것일 때. 기본 판이 없거나 깨졌으면 null */
  function bridgeSetForChar(char) {
    const be = (char?.globalLore || []).find((l) => l.comment === SCHEMA_LORE_COMMENT);
    if (!be) return null;
    let base;
    try { base = JSON.parse(be.content); } catch { return null; }
    const ok = profileListFor(char, base, be.content).filter((p) => p.ok);
    return ok.length ? [{ name: '', schema: base }, ...ok.map((p) => ({ name: p.name, schema: p.merged }))] : base;
  }

  // ── 백업 보관 (v1.59.0) ── 스키마 · 번들 · 프로필 백업이 같이 쓴다. 열쇠 = 머리(종류:캐릭터:) + 때(ms)
  // 봇을 통째로 담아 크다(실측: 설정 파일 27MB 가운데 11MB). 리수는 저장할 때마다 그 파일을 통째로 다시 쓰니 넣을 때 gzip으로 줄인다.
  // 표식이 없는 것은 옛 판이 적은 날것 — 읽는 쪽은 둘 다 받고, 줄일 수 없는 환경이면 날것으로 적는다
  // ── 쓰기 권한 (v1.72.1) ── 리스바드 1.2.0부터 캐릭터 · 채팅에 쓰려면 [데이터베이스 편집] 허락이 있어야 한다. 거부되어 있으면 setCharacter는 오류도 없이
  // 아무것도 안 쓴다 — [캐릭터에 적용]이 카드는 그대로인데 "설치 완료"라고 했다. 묻는 창은 바깥을 눌러도 거부로 굳어서, 단추를 두 번 누르면 둘째 클릭이 거부가 된다.
  // 그래서 켤 때 미리 묻고, 쓰는 단추는 먼저 여기를 거친다
  const WRITE_OFF_WHY = '리수가 심코어의 [데이터베이스 편집] 권한을 막아 두었어요', WRITE_OFF_HOW = '리수 설정 → 플러그인 → SimCore 줄의 방패 단추에서 [데이터베이스 편집]을 [허용됨]으로 바꿔 주세요';
  const WRITE_OFF_MSG = `${WRITE_OFF_WHY} — 아무것도 바꾸지 않았어요. ${WRITE_OFF_HOW}. 그다음 다시 누르면 돼요.`;
  let writeGate = true, writeOff = false;
  /** 써도 되나. 고칠 것이 없는 patchDatabase가 그 허락만 묻는다 — 같은 판에 같이 들어온 함수라, 없으면(던진다) 그 권한도 없는 리수다. 막혔으면 false를 준다 */
  async function canWrite() {
    if (!writeGate) return true;
    try { writeOff = await Risuai.patchDatabase([]) === false; }
    catch (e) { writeOff = false; if (e instanceof TypeError || /not found/i.test(e?.message)) writeGate = false; }
    return !writeOff;
  }
  const PACK_MARK = 'gz1:';
  /** 줄인 글. 못 줄이거나, 펴 보아 원문과 한 글자라도 다르면 받은 글 그대로 */
  async function packText(text) {
    try {
      const buf = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const out = PACK_MARK + btoa(bin);
      return out.length < text.length && await unpackText(out) === text ? out : text;
    } catch { return text; }
  }
  async function unpackText(raw) {
    if (typeof raw !== 'string' || !raw.startsWith(PACK_MARK)) return raw;
    const buf = Uint8Array.from(atob(raw.slice(PACK_MARK.length)), (c) => c.charCodeAt(0));
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  const schemaBkKeyBase = (char) => `sim:schema-backup:${char.chaId ?? char.name}:`;
  const profileBkKeyBase = (char) => `sim:profile-backup:${char.chaId ?? char.name}:`;
  /** 옛것부터 */
  const backupKeys = async (pre) => (await Risuai.pluginStorage.keys()).filter((k) => k.startsWith(pre)).sort();
  const backupRead = async (key) => unpackText(await Risuai.pluginStorage.getItem(key));
  const backupWhen = (key) => new Date(Number(key.slice(key.lastIndexOf(':') + 1))).toLocaleString();
  let backupLast = 0;
  /** 하나 쌓고 keep개만 남긴다. 바로 앞 것과 같으면 안 쌓는다 — 같은 것이 옛 백업을 밀어내지 않게 (same = 때 · 까닭을 빼고 대는 법).
   *  남는 것 가운데 옛 판의 날것은 그 자리에서 줄인다 — 안 그러면 다 밀려날 때까지 설정 파일이 안 가벼워진다. 하나가 안 되면 그것만 날것으로 둔다 */
  async function backupPush(pre, text, keep, same = (a) => a === text) {
    let key = (await backupKeys(pre)).pop();
    if (!key || !same(await backupRead(key).catch(() => null))) {
      key = pre + (backupLast = Math.max(Date.now(), backupLast + 1));   // 같은 밀리초에 두 번 떠도 앞 것을 안 덮는다
      await Risuai.pluginStorage.setItem(key, await packText(text));
      for (const k of (await backupKeys(pre)).slice(0, -keep)) await Risuai.pluginStorage.removeItem(k);
    }
    for (const k of await backupKeys(pre).catch(() => [])) {
      try {
        const raw = await Risuai.pluginStorage.getItem(k), less = typeof raw === 'string' && !raw.startsWith(PACK_MARK) ? await packText(raw) : raw;
        if (less !== raw) await Risuai.pluginStorage.setItem(k, less);
      } catch (e) { console.log('[simcore] 옛 백업 줄이기 실패 (날것 그대로 둠):', e.message); }
    }
    return key;
  }
  /** 백업 목록을 그 자리에 편다 — 날짜 · 무엇 · 단추. rows = [{ key, what, bad }] */
  function backupListInto(el, head, rows, label, onPick) {
    el.innerHTML = '';
    const top = document.createElement('div'); top.textContent = head; el.appendChild(top);
    for (const r of rows) {
      const line = document.createElement('div'); line.style.margin = '4px 0'; line.textContent = `${backupWhen(r.key)} — ${r.what} `;
      if (!r.bad) line.appendChild(mkBtn(label, '', (ev) => onPick(r.key, ev.currentTarget)));
      el.appendChild(line);
    }
  }

  // ── 개조 번들 (v1.0.5) — 로어북+정규식을 한 파일로 배포하고 한 번에 교체 적용 ──
  // 계기: 개조 배포에서 원본 카드 재배포가 비허가 → "원본 카드 + 개조 파일"로 갈랐는데,
  // 리수에 로어북·정규식 일괄삭제가 없어 받는 쪽이 원본 항목을 하나씩 지워야 했다.
  // 번들은 **전체 교체**라 그 수작업이 없다. 스키마 항목(⚙simcore)도 로어북에 실려 함께 간다.
  // 트리거스크립트(루아 브리지 자리)·인사말·이미지는 안 건드린다 — 원본 카드의 것 유지.
  // 📌 작업 지침(meta.notes, v1.9.18)은 제작자 메모라 배포 번들에서 뺀다 — 스키마 로어의 JSON만 다시 쓴다(다른 로어는 그대로)
  function stripNotesFromLore(l) {
    // 프로필(v1.24.0)은 덧칠 안의 meta.notes를 뺀다 — 통째 스키마를 붙여 넣은 프로필은 아래 기본 판과 같은 길
    if (l && profileMod.profileNameOf(l) != null && typeof l.content === 'string') {
      try {
        const o = JSON.parse(l.content);
        if (o && o.simcoreProfile) return { ...l, content: JSON.stringify({ ...o, overlay: profileMod.stripOverlayNotes(o.overlay) }) };
      } catch { return { ...l }; }
    }
    if (!l || !profileMod.isSchemaLore(l) || typeof l.content !== 'string') return { ...l };
    try {
      const s = JSON.parse(l.content);
      if (!s || typeof s !== 'object' || !s.meta || s.meta.notes == null) return { ...l };
      delete s.meta.notes;
      return { ...l, content: JSON.stringify(s) };
    } catch { return { ...l }; }
  }
  function bundleFromChar(char, name) {
    const regex = (char?.customscript || []).map((r) => ({ ...r }));
    return {
      simcoreBundle: 1,
      name: String(name || char?.name || '개조 번들'),
      lorebook: (char?.globalLore || []).map(stripNotesFromLore),
      ...(regex.length ? { regex } : {}),   // 없으면 열쇠째 뺀다 (v1.59.0) — 빈 목록도 "통째 교체"라 받는 카드의 정규식을 전부 지웠다
    };
  }
  /** 번들 형식 검사 — 아니면 이유 문자열, 맞으면 null */
  function bundleShapeError(data) {
    if (!data || data.simcoreBundle !== 1) return '개조 번들 파일이 아님 (simcoreBundle: 1 필요)';
    if (!Array.isArray(data.lorebook) || !data.lorebook.length) return '번들에 로어북이 비어 있음';
    if (data.regex != null && !Array.isArray(data.regex)) return 'regex는 배열이어야 함';
    if (data.regexAdd != null && !Array.isArray(data.regexAdd)) return 'regexAdd는 배열이어야 함';
    for (const [what, list] of [['로어북', data.lorebook], ['정규식', data.regex || []], ['덧붙일 정규식', data.regexAdd || []]]) {
      const i = list.findIndex((x) => !x || typeof x !== 'object' || Array.isArray(x));
      if (i >= 0) return `${what}의 ${i + 1}번째 항목이 비었거나 깨졌어요 — 파일을 다시 받아 주세요`;
    }
    return null;
  }
  /**
   * 번들을 캐릭터에 교체 적용 — 로어북은 통째, 정규식은 두 계약:
   *   regex    — 통째 교체 (얼헌식 개조 번들: 원본 정규식 54종을 심코어판으로 갈아 끼운다)
   *   regexAdd — 덧붙이기 (v1.7.10, 아틀리에 실사고: 퍼메 푸터 제거 3종을 regex로 실었더니 카드의 에셋 정규식까지
   *              통째로 날아가 이미지가 안 나왔다). 카드 정규식은 그대로 두고, 같은 comment만 갈아 끼우고 나머지는 뒤에 붙인다.
   * 순수 함수: char를 고쳐서 돌려줄 뿐 저장(setCharacter)은 호출자 몫.
   * 🔀 프로필(v1.24.0) — 번들에 없는 ⚙simcore:… 항목(유저가 만든 판)은 남긴다. 로어북 통째 교체가 그것까지 지우면
   *   봇 업데이트 한 번에 유저의 판이 사라진다 (정규식 regexAdd와 같은 사연). 번들에 같은 이름이 있으면 번들 것.
   *   (테스트가 이 함수를 소스에서 떼어 돌리므로 바깥 이름을 안 쓴다 — 접두는 글자로)
   */
  function applyBundleToChar(char, data) {
    const incoming = new Set(data.lorebook.map((l) => l && l.comment));
    const keepProfiles = (char.globalLore || []).filter((l) => l && typeof l.comment === 'string'
      && l.comment.startsWith('⚙simcore:') && !incoming.has(l.comment));
    char.globalLore = [...data.lorebook.map((l) => ({ ...l })), ...keepProfiles.map((l) => ({ ...l }))];
    if (Array.isArray(data.regex)) char.customscript = data.regex.map((r) => ({ ...r }));
    if (Array.isArray(data.regexAdd) && data.regexAdd.length) {
      const names = new Set(data.regexAdd.map((r) => r.comment).filter(Boolean));
      const kept = (char.customscript || []).filter((r) => !names.has(r.comment));
      char.customscript = [...kept, ...data.regexAdd.map((r) => ({ ...r }))];
    }
    return char;
  }
  // ── 🧩 번들 조각 · 업데이트 병합 (v1.25.0) — 순수 로직은 core/bundle.js, 여기는 저장과 흐름 ──
  // 번들마다 "이 번들이 준 단위들의 해시"(기준 지문)를 캐릭터별로 저장한다. 같은 번들의 다음 판이 오면 기준·내 것·번들을 대조해
  // 내가 고친 것은 남기고 제작자가 고친 것만 얹는다. 조각(simcoreBundle: 2)은 자기 지문에 있던 단위만 지울 수 있어 여러 조각이 공존한다.
  // 전체 번들(1)은 이번 판에선 지문만 저장한다 — 캐릭터에 쓰는 결과는 통째 교체 그대로 (같은 엔진으로 합치는 건 다음 판).
  const BUNDLE_BK_PREFIX = 'sim:bundle-backup:';
  const bundleBkKeyBase = (char) => `${BUNDLE_BK_PREFIX}${char.chaId ?? char.name}:`;
  const BUNDLE_BASE_PREFIX = 'sim:bundle-base:';
  const bundleBaseKeyBase = (char) => `${BUNDLE_BASE_PREFIX}${char.chaId ?? char.name}:`;
  /** 이 캐릭터에 저장된 기준 지문들 — { 번들 id: { id, name, rev, at, units: { 열쇠: 해시 } } } */
  async function bundleBases(char) {
    const out = Object.create(null); // 번들 id가 열쇠다 — 남이 준 글자라 프로토타입 없는 객체에 담는다
    const pre = bundleBaseKeyBase(char);
    for (const k of (await Risuai.pluginStorage.keys()).filter((x) => x.startsWith(pre))) {
      const id = k.slice(pre.length);
      if (!bundleMod.validBundleId(id)) continue;
      try { const b = JSON.parse(await Risuai.pluginStorage.getItem(k)); if (b && b.units) out[id] = b; }
      catch { /* 깨진 지문은 없는 것으로 — 첫 설치 길로 떨어진다 */ }
    }
    return out;
  }
  const charIdOf = (char) => String(char.chaId ?? char.name);
  async function saveBundleBase(char, data, units) {
    await Risuai.pluginStorage.setItem(bundleBaseKeyBase(char) + data.id, JSON.stringify({
      // format — 전체 번들(1)의 지문을 조각(2) 판정에 쓰지 않게 가른다 (같은 id의 조각 파일이 봇 전체를 "제작자 삭제"로 만들 수 있었다)
      id: data.id, format: data.simcoreBundle === 2 ? 2 : 1, name: String(data.name || ''), rev: Number.isFinite(Number(data.rev)) ? Number(data.rev) : 1, at: Date.now(), units,
    }));
  }
  /** 이 캐릭터의 지문을 전부 지운다 — 통째 교체·[캐릭터에서 제거]처럼 조각이 넣은 것이 다른 길로 사라질 때.
   *  지문만 남으면 같은 조각을 다시 넣을 때 전부 "내가 지움"으로 판정돼 아무것도 안 들어간다 */
  async function clearBundleBases(char) {
    const pre = bundleBaseKeyBase(char);
    for (const k of (await Risuai.pluginStorage.keys()).filter((x) => x.startsWith(pre))) await Risuai.pluginStorage.removeItem(k);
  }
  /** 교체·병합 전 백업 (캐릭터당 최근 3개) — 스키마 백업과 같은 결의 안전망. 지문 사본도 같이 넣어 [교체 되돌리기]가 함께 돌린다.
   *  why = 무엇을 하기 전인지(목록에 보인다), undo = 되돌리기 전 상태. 보관했으면 true */
  async function bundleBackup(char, bases, why = '', undo = false, verify = false) {
    try {
      const head = JSON.stringify({ lorebook: char.globalLore || [], regex: char.customscript || [], bases: bases || {} }).slice(0, -1);
      const saved = await backupPush(bundleBkKeyBase(char), `${head},"why":${JSON.stringify(String(why))}${undo ? ',"undo":true' : ''}}`, undo ? 4 : 3, (a) => typeof a === 'string' && (a === head + '}' || a.startsWith(head + ',"why":')));
      if (verify && !(await backupRead(saved))?.startsWith(head)) return false;
      return true;
    } catch (e) { console.log('[simcore] 번들 백업 실패:', e.message); return false; }
  }
  /** 브리지 재굽기 (v1.14.6) — 스키마를 바꿨는데 브리지가 옛 템플릿이면 옛 선택지·옛 변수로 보조를 부른다. 번들 넣기와 되돌리기가 같이 쓴다 (v1.59.0) */
  async function rebakeBridge(why, target = null) {
    try {
      const c2 = await Risuai.getCharacter();
      if (target && (turnBusy || c2?.chaId !== target)) return;
      const set = c2 ? bridgeSetForChar(c2) : null; // 🔀 프로필이 있으면 판마다 (v1.24.0)
      if (c2 && set && hasLuaBridge(c2) && bridgeIsStale(c2, set)) { installLuaBridgeOn(c2, set); await Risuai.setCharacter(c2); console.log(`[simcore] ${why} 뒤 루아 브리지 다시 구움`); }
    } catch (e) { console.log(`[simcore] ${why} 뒤 브리지 재굽기 실패:`, e.message); }
  }
  /** 캐릭터에 쓴 뒤의 뒷정리 — 되읽기 대조 · 편집기 작업본 · 루아 브리지. 통째 교체와 조각 병합이 같이 쓴다. 반환: 시스템이 그 스키마로 도는가 */
  async function bundleAfterWrite(bundled, target = null) {
    const switched = () => target && (turnBusy || !charKey?.startsWith(target + ':'));
    charKey = null;
    await loadForCurrentChar();
    // 되읽기 레이스 방어 (v0.85.1과 동일 사연) — setCharacter 직후의 getCharacter가 옛
    // 캐릭터를 돌려주면 "⚙simcore 없음"으로 오판된다. 실사고(v1.0.6): 갓 임포트한
    // 원본 카드에 번들을 넣었는데 시스템이 안 뜨고, 편집기(빈 작업본)의 [캐릭터에 적용]은
    // "변수가 하나도 정의되지 않음"으로 거부 — 유저가 세이브 가져오기로 우회해야 했다.
    if (bundled) {
      const want = sig(bundled);
      const gotBase = () => sig((profileList.length ? baseSchema : schema) ?? {}); // 🔀 이 채팅이 프로필이면 schema는 덧칠 얹은 판 (v1.24.0)
      for (let i = 0; i < 3 && !switched() && gotBase() !== want; i++) {
        await new Promise((res) => setTimeout(res, 350));
        charKey = null;
        await loadForCurrentChar();
      }
      // 편집기 작업본도 번들 스키마로 — 세이브 가져오기와 같은 규약. 안 하면 빈/옛
      // 작업본이 더티 배너로 남아 [지금 적용]이 방금 넣은 스키마를 도로 지우려 든다.
      if (target && (switched() || gotBase() !== want || (await Risuai.getCharacter())?.chaId !== target)) return false;
      if (editor) loadIntoEditor(bundled, '');
    }
    if (bundled) await rebakeBridge('번들 교체', target);
    return !!bundled && sig((profileList.length ? baseSchema : schema) ?? {}) === sig(bundled);
  }
  /** 번들 칸에 온 파일이 무엇인가 — { kind: 'piece'|'whole' } 또는 { error } */
  function bundleKindOf(data) {
    const hint = bundleMod.schemaFileHint(data);
    if (hint) return { error: hint };
    if (data && data.simcoreBundle === 2) { const bad = bundleMod.pieceShapeError(data); return bad ? { error: bad } : { kind: 'piece' }; }
    const bad = bundleShapeError(data);
    return bad ? { error: bad } : { kind: 'whole' };
  }
  /** 전체 번들(형식 1) 통째 교체 — v1.0.5부터의 흐름 그대로. 캐릭터에 쓰는 결과는 안 바뀌고, 지문만 정리한다 (v1.25.0) */
  async function bundleWholeApply(data, remote = null) {
    try {
      let char = await Risuai.getCharacter();
      if (remote) remote.check(char);
      if (!char) return { ok: false, html: '<span class="status-bad">캐릭터가 선택되지 않음</span>' };
      if (!await canWrite()) return { ok: false, html: `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>` };
      let bases = {};
      try { bases = await bundleBases(char); } catch { if (remote) throw new Error(BUNDLE_BASE_READ_FAIL); }
      const saved = await bundleBackup(char, bases, `'${data.name || '이름 없는'}' 번들을 넣기 전`, false, !!remote);
      if (remote && !saved) throw new Error('현재 카드의 백업을 확인할 수 없어 업데이트를 중단했어요.');
      // 번들 속 스키마를 미리 읽어 둔다 — 적용 검증(되읽기 대조)과 편집기 갱신에 쓴다
      let bundled = null;
      try {
        const entry = data.lorebook.find((l) => l.comment === SCHEMA_LORE_COMMENT);
        if (entry) { const p = JSON.parse(entry.content); if (validateSchema(p).ok) bundled = p; }
      } catch { /* 동봉 스키마 손상 — 없음으로 취급 */ }
      // 내려받기·백업 사이에 봇이나 작업본이 바뀔 수 있다. 최신 카드에 확인한 내용만 얹는다.
      if (remote) {
        char = await Risuai.getCharacter();
        remote.check(char);
        if (!bundled) throw new Error('업데이트의 스키마를 읽지 못했어요.');
      }
      applyBundleToChar(char, data);
      await Risuai.setCharacter(char);
      // 쓰기가 무시된 환경에서 업데이트 기록만 앞서지 않게 한다.
      if (remote) await remote.verify(char);
      // 🧩 통째 교체는 조각이 넣은 것까지 갈아 끼운다 — 그 지문을 지우고(사본은 위 백업에), id가 있는 번들이면 자기 지문을 남긴다.
      // 캐릭터에 쓴 바로 뒤에 한다: 아래 뒷정리가 던져도 "넣은 것은 사라졌는데 지문만 남은" 상태가 안 되게
      try {
        await clearBundleBases(char);
        if (bundleMod.validBundleId(data.id)) await saveBundleBase(char, data, bundleMod.fingerprintOf(data));
      } catch (e) { console.log('[simcore] 번들 지문 정리 실패:', e.message); }
      let settled = false;
      try { settled = await bundleAfterWrite(bundled, remote ? char.chaId : null); }
      catch (e) { console.log('[simcore] 번들 교체 뒤 뒷정리 실패:', e.message); }
      const profKept = (char.globalLore || []).filter((l) => profileMod.profileNameOf(l) != null).length;
      const profBroken = profileList.filter((x) => !x.ok).map((x) => x.name);
      return { ok: true, html: `<span class="status-ok">✓ 교체 완료 — 로어북 ${data.lorebook.length}개`
        + `${Array.isArray(data.regex) ? ` · 정규식 ${data.regex.length}개로 교체` : ''}`
        + `${Array.isArray(data.regexAdd) && data.regexAdd.length ? ` · 정규식 ${data.regexAdd.length}개 덧붙임 (카드 정규식 ${(char.customscript || []).length - data.regexAdd.length}개 유지)` : ''}`
        + `${settled ? (remote ? ' · 봇 업데이트 완료 — 기존 채팅에서 이어 가세요' : ' · 시스템 인식됨 — 새 채팅에서 [새 시작]으로 시작하세요')
          : bundled ? ' · ⚠ 리수 반영이 늦어요 — 패널을 닫았다 다시 열어 확인해 주세요'
            : data.lorebook.some((l) => l.comment === SCHEMA_LORE_COMMENT)
              ? ' · ⚠ 동봉 ⚙simcore가 검증을 못 넘어 시스템이 꺼졌습니다 — [교체 되돌리기]로 복구'
              : ' · ⚠ 번들에 ⚙simcore가 없어 시스템 로어북이 제거되었습니다 — [교체 되돌리기]로 복구'}`
        + `${profKept ? ` · 🔀 프로필 ${profKept}개` : ''}${profBroken.length ? ` · ⚠ 새 기본 판에 못 얹는 프로필 ${profBroken.length}개(${profBroken.slice(0, 3).map(escapeText).join(', ')}) — 그 판의 채팅은 기본 판으로 돌아요` : ''}</span>` };
    } catch (e) {
      return { ok: false, html: `<span class="status-bad">교체 실패: ${escapeText(e.message)}</span>` };
    }
  }
  /** 조각을 넣을 계획 — 캐릭터와 그 번들의 지문을 읽어 세운다. 아무것도 안 바꾼다 */
  const BUNDLE_BASE_READ_FAIL = '설치 기록(기준 지문)을 읽지 못해 멈췄어요 — 이대로 넣으면 내가 고친 것이 "처음 넣는 것"으로 판정돼 덮일 수 있어요. 잠시 뒤 다시 해 주세요';
  async function bundlePlanFor(data, opts = {}) {
    const char = await Risuai.getCharacter();
    if (!char) return { ok: false, error: '캐릭터가 선택되지 않음' };
    let bases;
    try { bases = await bundleBases(char); } catch (e) { return { ok: false, error: `${BUNDLE_BASE_READ_FAIL} (${e.message})` }; }
    const plan = bundleMod.planPiece({ char, data, base: bases[data && data.id] || null, choices: opts.choices || {}, fresh: !!opts.fresh });
    plan.chaId = charIdOf(char); // 요약을 본 캐릭터 — 적용 직전에 같은 캐릭터·같은 계획인지 댄다
    return plan;
  }
  /** 조각 넣기 — 백업(+지문 사본) → 병합 → 병합 스키마 검증(실패면 무변화) → 저장 → 되읽기·편집기·브리지 → 지문 저장 */
  async function bundlePieceApply(data, opts = {}) {
    try {
      const char = await Risuai.getCharacter();
      if (!char) return { ok: false, html: '<span class="status-bad">캐릭터가 선택되지 않음</span>' };
      const chaId = charIdOf(char);
      // 지문 읽기 실패를 "지문 없음"으로 삼키지 않는다 — 첫 설치 길로 떨어지면 "내 수정 유지"가 "충돌 · 번들 것"이 돼 내 수정이 덮인다
      let bases;
      try { bases = await bundleBases(char); }
      catch (e) { return { ok: false, html: `<span class="status-bad">${escapeText(BUNDLE_BASE_READ_FAIL)} (${escapeText(e.message)})</span>` }; }
      const plan = bundleMod.planPiece({ char, data, base: bases[data && data.id] || null, choices: opts.choices || {}, fresh: !!opts.fresh });
      plan.chaId = chaId;
      if (!plan.ok) return { ok: false, plan, html: `<span class="status-bad">${escapeText(plan.error)}</span>` };
      // 넣는 것은 화면에 보인 계획이 아니라 지금 캐릭터로 다시 세운 계획이다 — 그 사이 캐릭터나 로어북이 바뀌어 계획이 달라졌으면 넣지 않고 돌려준다
      if (opts.expect && (opts.expect.chaId !== chaId || opts.expect.sig !== bundleMod.planSig(plan))) {
        return { ok: false, changed: true, plan, html: '<span class="status-warn">요약을 본 뒤 캐릭터나 로어북이 바뀌었어요 — 아무것도 넣지 않았어요. 새 요약을 확인해 주세요.</span>' };
      }
      if (plan.schemaErrors.length) {
        return { ok: false, plan, html: `<span class="status-bad">병합한 스키마가 검증을 못 넘어 아무것도 바꾸지 않았어요 (${plan.schemaErrors.length}건):<br>`
          + `${plan.schemaErrors.slice(0, 5).map(escapeText).join('<br>')}</span>` };
      }
      if (!plan.lines.length) { // 바뀌는 것이 없다 — 백업 칸(최근 3개)을 쓰지 않고 설치 기록만 이 판으로 맞춘다
        let saved = true;
        try { await saveBundleBase(char, data, plan.fingerprint); } catch (e) { saved = false; console.log('[simcore] 번들 지문 저장 실패:', e.message); }
        return { ok: true, plan, html: `<span class="status-ok">✓ ${escapeText(bundleMod.summaryText(plan))}${saved ? ` · 설치 기록만 r${plan.rev}로 맞췄어요` : ''}</span>` };
      }
      if (!await canWrite()) return { ok: false, plan, html: `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>` };
      await bundleBackup(char, bases, `'${plan.name}' 조각(r${plan.rev})을 넣기 전`);
      bundleMod.applyPlanToChar(char, plan);
      await Risuai.setCharacter(char);
      // 지문은 캐릭터에 쓴 바로 뒤에 — 아래 뒷정리가 던져도 넣은 것과 지문이 어긋나지 않게
      let fpSaved = true;
      try { await saveBundleBase(char, data, plan.fingerprint); }
      catch (e) { fpSaved = false; console.log('[simcore] 번들 지문 저장 실패:', e.message); }
      let merged = null;
      if (plan.result.schemaChanged) {
        try { merged = JSON.parse(char.globalLore.find((l) => l.comment === SCHEMA_LORE_COMMENT).content); } catch { merged = null; }
      }
      let settled = false;
      try { settled = await bundleAfterWrite(merged); }
      catch (e) { console.log('[simcore] 조각 넣기 뒤 뒷정리 실패:', e.message); }
      const profBroken = profileList.filter((x) => !x.ok).map((x) => x.name);
      return { ok: true, plan, html: `<span class="status-ok">✓ 넣기 완료 — ${escapeText(bundleMod.summaryText(plan))}`
        + `${merged ? (settled ? ' · 시스템 인식됨' : ' · ⚠ 리수 반영이 늦어요 — 패널을 닫았다 다시 열어 확인해 주세요') : ''}`
        + `${fpSaved ? '' : ' · ⚠ 설치 기록(기준 지문)을 저장하지 못했어요 — 이 조각의 다음 판은 처음 넣는 것처럼 물을 수 있어요'}`
        + `${profBroken.length ? ` · ⚠ 새 기본 판에 못 얹는 프로필 ${profBroken.length}개(${profBroken.slice(0, 3).map(escapeText).join(', ')}) — 그 판의 채팅은 기본 판으로 돌아요` : ''}`
        + ' · 넣기 전 상태는 [교체 되돌리기]로 돌아가요</span>' };
    } catch (e) {
      return { ok: false, html: `<span class="status-bad">넣기 실패: ${escapeText(e.message)}</span>` };
    }
  }
  /** 교체·넣기 되돌리기 — 로어북·정규식과 함께 지문도 그때 것으로. key = 목록에서 고른 백업, 없으면 가장 새것.
   *  지금 것과 맞바꾼다 (v1.59.0): 되돌리기 전 상태도 백업에 남아 다시 돌아올 수 있다 — 전엔 번들 뒤에 쓴 글과 프로필이 사본도 없이 사라졌다 */
  async function bundleRevert(key = null) {
    try {
      const char = await Risuai.getCharacter();
      if (!char) return { ok: false, html: '<span class="status-bad">캐릭터가 선택되지 않음</span>' };
      const keys = await backupKeys(bundleBkKeyBase(char));
      let used = null, bk = null;
      for (const k of key ? keys.filter((x) => x === key) : keys.reverse()) {
        const b = JSON.parse(await backupRead(k));
        if (key || !b.undo) { used = k; bk = b; break; }   // 안 골랐으면 되돌리며 남긴 것은 건너뛴다 — 되풀이하면 한 단계씩 옛날로
      }
      if (!bk) return { ok: false, html: '<span class="status-warn">이 캐릭터의 번들 교체 백업이 없음</span>' };
      if (!await canWrite()) return { ok: false, html: `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>` };
      if (!(await bundleBackup(char, await bundleBases(char), '', true))) return { ok: false, html: '<span class="status-bad">지금 상태를 보관하지 못해 멈췄어요 — 아무것도 바꾸지 않았어요.</span>' };
      char.globalLore = bk.lorebook || [];
      char.customscript = bk.regex || [];
      await Risuai.setCharacter(char);
      // 🧩 지문도 그때 것으로 (v1.25.0) — 옛 백업(지문 사본 없음)은 지문을 건드리지 않는다
      if (bk.bases && typeof bk.bases === 'object') {
        try {
          await clearBundleBases(char);
          for (const [id, b] of Object.entries(bk.bases)) await Risuai.pluginStorage.setItem(bundleBaseKeyBase(char) + id, JSON.stringify(b));
        } catch (e) { console.log('[simcore] 번들 지문 되돌리기 실패:', e.message); }
      }
      await Risuai.pluginStorage.removeItem(used); // 쓴 백업은 이제 지금 상태다 — 그 자리는 되돌리기 전 상태가 채운다
      charKey = null;
      await loadForCurrentChar();
      // 되읽기 레이스 방어 (v1.25.1, v0.85.1과 같은 사연) — setCharacter 직후의 getCharacter가 옛 캐릭터를 돌려주면 방금 되돌린 스키마가 도로 로드된다.
      // 실기 제보: 심코어 없던 봇에 조각을 넣고 되돌렸는데 지도가 그대로 남아 보였다(캐릭터는 되돌아갔고 플러그인만 옛 판을 들고 있었다).
      // 무엇으로 되돌렸는지는 아니까, 되읽은 것이 그것인지 확인하고 아니면 잠깐 뒤 다시 읽는다.
      const entry = (bk.lorebook || []).find((l) => l.comment === SCHEMA_LORE_COMMENT);
      let restored = null, want = entry ? null : 'none';
      try { if (entry) { restored = JSON.parse(entry.content); want = sig(restored); } } catch { restored = null; want = null; }
      const got = () => (panelStatus && panelStatus.state === 'no-schema' ? 'none' : sig((profileList.length ? baseSchema : schema) ?? {}));
      if (want !== null) {
        for (let i = 0; i < 3 && got() !== want; i++) {
          console.log('[simcore] 되돌리기 되읽기 불일치 — 재시도', i + 1);
          await new Promise((res) => setTimeout(res, 350));
          charKey = null;
          await loadForCurrentChar();
        }
      }
      const late = want !== null && got() !== want;
      await rebakeBridge('되돌리기');
      // 복구본에 ⚙simcore가 있으면 편집기 작업본도 맞춘다 (적용 경로와 같은 규약)
      try { if (restored && validateSchema(restored).ok && editor) loadIntoEditor(restored, ''); }
      catch { /* 복구본 스키마 손상 — 편집기는 그대로 */ }
      return { ok: true, html: `<span class="status-ok">✓ 교체 전 상태로 복구 — 로어북 ${(bk.lorebook || []).length}개 · 정규식 ${(bk.regex || []).length}개`
        + `${entry ? '' : ' · 넣기 전엔 시스템(⚙simcore)이 없던 봇이라 시스템도 내려갔어요'}`
        + ' · 되돌리기 전 상태도 보관했어요 — [교체 되돌리기]를 다시 누르면 목록에 있어요'
        + `${late ? ' · ⚠ 리수 반영이 늦어요 — 패널을 닫았다 다시 열어 확인해 주세요' : ''}</span>` };
    } catch (e) {
      return { ok: false, html: `<span class="status-bad">되돌리기 실패: ${escapeText(e.message)}</span>` };
    }
  }
  /** [교체 되돌리기]가 펴는 목록 (v1.59.0) — 언제 무엇을 넣기 전인지 보고 고른다. 전엔 누르는 순간 되돌아갔다 */
  async function bundleBackupsHtml() {
    const char = await Risuai.getCharacter();
    if (!char) return '<span class="status-bad">캐릭터가 선택되지 않음</span>';
    const rows = [];
    for (const k of (await backupKeys(bundleBkKeyBase(char))).reverse()) {
      let what = '읽을 수 없는 백업', btn = '';
      try {
        const b = JSON.parse(await backupRead(k));
        what = `${b.undo ? '되돌리기 전' : b.why || '번들을 넣기 전'} · 로어북 ${(b.lorebook || []).length}개 · 정규식 ${(b.regex || []).length}개`;
        btn = ` <button data-brevert="${escapeText(k)}" style="padding:1px 8px;font-size:12px;">이때로 되돌리기</button>`;
      } catch { /* 깨진 백업 — 단추 없이 보이기만 */ }
      rows.push(`<div style="margin:4px 0;">${escapeText(backupWhen(k))} — ${escapeText(what)}${btn}</div>`);
    }
    if (!rows.length) return '<span class="status-warn">이 캐릭터의 번들 교체 백업이 없음</span>';
    return '<div>어느 때로 되돌릴까요? 그 뒤에 고친 로어북 · 정규식 · 스키마 · 프로필도 그때 것으로 바뀌어요. 지금 상태도 함께 보관해서 다시 돌아올 수 있어요.</div>' + rows.join('');
  }
  /** 조각 계획의 요약 화면 — 요약 한 줄 + 제작자 설명 + 줄마다 [번들 것]/[내 것]. 충돌·검증에 걸린 줄은 펼친 채, 나머지는 접어 둔다 */
  function bundlePlanHtml(plan, opts = {}) {
    const L = bundleMod.LINE_LABELS;
    const btn = (ln, pick, text) => `<button data-bkey="${escapeText(ln.key)}" data-bpick="${pick}" style="padding:1px 8px;font-size:12px;${ln.choice === pick ? 'font-weight:700;outline:2px solid currentColor;' : 'opacity:.6;'}">${text}</button>`;
    const row = (ln) => `<div style="margin:3px 0;"><b>${L[ln.kind]}</b> ${escapeText(ln.label)}`
      + `${ln.why ? ` <span style="opacity:.7">— ${escapeText(ln.why)}</span>` : ''} `
      + `${ln.locked ? '<span style="opacity:.7">— 보호 항목이라 내 것으로 둬요 (풀려면 편집기에서 🔒 해제)</span>' : btn(ln, 'bundle', '번들 것') + ' ' + btn(ln, 'mine', '내 것')}</div>`;
    const hot = new Set(plan.errorKeys);
    const open = plan.lines.filter((ln) => ln.kind === 'conflict' || hot.has(ln.key));
    const rest = plan.lines.filter((ln) => !open.includes(ln));
    return `<span class="status-warn">🧩 ${escapeText(bundleMod.summaryText(plan))}</span>`
      + `${plan.note ? `<div style="margin:4px 0;opacity:.85">제작자 설명: ${escapeText(plan.note)}</div>` : ''}`
      + `${(plan.bgMissing || []).length ? `<div class="status-warn">🖼 이 조각의 지도 배경 그림 ${plan.bgMissing.length}장(${plan.bgMissing.slice(0, 6).map(escapeText).join(', ')}${plan.bgMissing.length > 6 ? ' …' : ''})이 이 캐릭터에 없어요 — 그림은 번들 파일에 안 실려요. 같은 이름의 이미지 에셋을 카드에 넣어야 보이고, 없어도 지도는 종이 바탕으로 돌아요</div>` : ''}`
      + `${plan.downgrade ? `<div class="status-warn">⚠ 설치된 판보다 낮은 판이에요 (r${plan.rev} &lt; r${plan.installedRev}) — 그래도 넣을 수는 있어요</div>` : ''}`
      + `${plan.schemaErrors.length ? `<div class="status-bad">⚠ 이대로 합치면 스키마가 검증을 못 넘어요 — 아래 줄에서 [번들 것]/[내 것]을 바꿔 보세요:<br>${plan.schemaErrors.slice(0, 5).map(escapeText).join('<br>')}</div>` : ''}`
      + open.map(row).join('')
      + `${rest.length ? `<details${opts.restOpen ? ' open' : ''}><summary>나머지 ${rest.length}줄 — 펼쳐서 하나씩 바꿀 수 있어요</summary>${rest.map(row).join('')}</details>` : ''}`
      + '<div style="margin-top:6px;">내가 따로 만든 것은 그대로 남아요. [번들 넣기]를 한 번 더 누르면 넣어요 (60초 안에 · 넣기 전 상태는 자동 백업).'
      + `${opts.fresh ? ' 지금은 설치 기록을 무시하고 처음 넣는 것처럼 계획했어요. <button data-bfresh="0" style="padding:1px 8px;font-size:12px;">업데이트로 돌아가기</button>'
        : plan.installedRev != null ? ' 넣었던 것이 사라져 다시 안 들어가면 <button data-bfresh="1" style="padding:1px 8px;font-size:12px;">처음부터 다시 넣기</button>' : ''}</div>`;
  }
  // ── 🧩 내보내기 구성(레시피) — 같은 번들을 다시 낼 때 id가 같아야 받는 쪽이 업데이트로 본다 ──
  // 저장소는 편의고 파일이 진실이다: 기기를 옮겨 레시피가 없으면 지난번에 낸 번들 파일을 골라 id·구성을 되살린다.
  const BUNDLE_RECIPE_PREFIX = 'sim:bundle-recipe:';
  const bundleRecipeKey = (char) => `${BUNDLE_RECIPE_PREFIX}${char.chaId ?? char.name}`;
  /** 이 캐릭터의 내보내기 구성 — [{ id, kind: 'piece'|'whole', name, note, rev, picks }] (조각마다 하나 + 전체 번들 하나) */
  async function bundleRecipes(char, strict = false) {
    try {
      const a = JSON.parse((await Risuai.pluginStorage.getItem(bundleRecipeKey(char))) ?? 'null');
      if (a != null && !Array.isArray(a)) throw new Error();
      return Array.isArray(a) ? a.filter((r) => r && typeof r.id === 'string' && (r.kind === 'piece' || r.kind === 'whole')) : [];
    } catch {
      if (strict) throw new Error('지난 배포 기록을 읽지 못해 중단했어요. [지난 번들 파일에서 구성 되살리기]로 복원해 주세요.');
      return [];
    }
  }
  async function saveBundleRecipe(char, recipe) {
    const list = (await bundleRecipes(char)).filter((r) => r.id !== recipe.id && !(recipe.kind === 'whole' && r.kind === 'whole'));
    list.push(recipe);
    await Risuai.pluginStorage.setItem(bundleRecipeKey(char), JSON.stringify(list));
  }
  /** 🔒 keep을 걷어 낸 로어 사본 — 스키마·프로필 항목만 (다른 로어는 원문 그대로). 제작자의 잠금이 실려 가면 받는 쪽에서 그 항목이 영영 안 바뀐다 */
  function stripKeepFromLore(l) {
    if (!l || !profileMod.isSchemaLore(l) || typeof l.content !== 'string') return l;
    try {
      const o = JSON.parse(l.content);
      const next = JSON.stringify(bundleMod.stripKeep(o));
      return next === JSON.stringify(o) ? l : { ...l, content: next };
    } catch { return l; }
  }
  /** 전체 번들 내보내기 — 지금 모양(simcoreBundle: 1) + id·rev. 옛 플러그인도 통째 교체로 그대로 받는다 */
  async function bundleExportWhole(char, github = null) {
    const base = bundleFromChar(char, schema?.meta?.name);
    if (!base.lorebook.length) return { data: base, error: '이 캐릭터의 로어북이 비어 있음 — 내보낼 게 없어요' };
    const prev = (await bundleRecipes(char, !!github)).find((r) => r.kind === 'whole');
    const githubBase = github ? githubMod.baseOf(base.lorebook).schema : null;
    // 보통 파일에 기록된 배포처는 제작자용 내보내기에서만 다음 버전으로 잇는다.
    let source;
    if (github) source = githubMod.sourceOf(githubBase);
    else {
      try { source = githubMod.sourceOf(githubMod.baseOf(base.lorebook).schema); }
      catch { /* 일반 파일은 ⚙simcore 없이도 내보낼 수 있다 */ }
    }
    if (github && source && prev && source.id !== prev.id) throw new Error('카드와 지난 전체 번들의 ID가 달라요. [지난 번들 파일에서 구성 되살리기]로 배포본을 먼저 불러오세요.');
    const id = prev?.id || source?.id || bundleMod.newBundleId();
    const rev = Math.max(Number(prev?.rev) || 0, source?.id === id ? source.rev : 0) + 1;
    let data = { simcoreBundle: 1, id, rev, name: githubBase?.meta.name || base.name, lorebook: base.lorebook.map(stripKeepFromLore), ...(base.regex ? { regex: base.regex } : {}) };
    if (github) data = githubMod.forExport(data, github.url, github.note, validateSchema);
    else if (source) {
      // 일반 파일을 임의로 배포판으로 승격하지 않는다. 상이한 버전 표식은 받는 쪽에 싣지 않는다.
      const { entry, schema: copy } = githubMod.baseOf(data.lorebook);
      delete copy.meta.bundleUpdate;
      data.lorebook = data.lorebook.map(l => l === entry ? { ...l, content: JSON.stringify(copy) } : l);
    }
    const url = github ? githubMod.rawUrl(github.url) : prev?.url;
    try {
      await saveBundleRecipe(char, { id, kind: 'whole', name: data.name, rev, ...(url ? { url } : {}) });
      if (github && !(await bundleRecipes(char, true)).some(r => r.kind === 'whole' && r.id === id && r.rev === rev && r.url === url)) throw new Error();
    } catch (e) {
      if (github) throw new Error('버전 기록을 저장하지 못했어요. 저장 공간을 확인해 주세요.');
      console.log('[simcore] 번들 구성 저장 실패:', e.message);
    }
    return { data };
  }
  /** 조각 내보내기 — 혼자 검증을 못 넘으면 errors만 돌려주고 아무것도 저장하지 않는다(rev도 안 오른다) */
  async function bundleExportPiece(char, picks, info = {}) {
    const prev = info.id ? (await bundleRecipes(char)).find((r) => r.id === info.id && r.kind === 'piece') : null;
    const id = info.id || bundleMod.newBundleId();
    const rev = (prev && Number.isFinite(Number(prev.rev)) ? Number(prev.rev) : 0) + 1;
    const built = bundleMod.buildPiece(char, picks, { id, rev, name: info.name, note: info.note });
    if (built.errors.length) return built;
    const keep = { tabs: [...(picks.tabs || [])], items: JSON.parse(JSON.stringify(picks.items || {})), lore: [...(picks.lore || [])], regex: [...(picks.regex || [])] };
    // sigs — 고른 로어·정규식의 내용 해시. 같은 이름 항목이 끼어 번호(#n)가 밀려도 다음에 내용으로 따라간다
    try { await saveBundleRecipe(char, { id, kind: 'piece', name: built.data.name, note: built.data.note || '', rev, picks: keep, sigs: bundleMod.pickSigs(char, keep) }); }
    catch (e) { console.log('[simcore] 조각 구성 저장 실패:', e.message); }
    return built;
  }
  /** 지난번에 낸 번들 파일에서 구성을 되살린다 — { recipe } 또는 { error } */
  async function bundleRecipeFromFile(char, data) {
    let recipe = null;
    if (data && data.simcoreBundle === 2) {
      const bad = bundleMod.pieceShapeError(data);
      if (bad) return { error: bad };
      const picks = bundleMod.picksFromPiece(data, char); // 같은 이름 로어는 조각 안 번호가 아니라 내용으로 내 봇에서 찾는다
      recipe = { id: data.id, kind: 'piece', name: String(data.name || '조각'), note: typeof data.note === 'string' ? data.note : '',
        rev: Number.isFinite(Number(data.rev)) ? Number(data.rev) : 1, picks, sigs: bundleMod.pickSigs(char, picks) };
    } else if (data && data.simcoreBundle === 1 && bundleMod.validBundleId(data.id)) {
      recipe = { id: data.id, kind: 'whole', name: String(data.name || ''), rev: Number.isFinite(Number(data.rev)) ? Number(data.rev) : 1 };
      try {
        const source = githubMod.sourceOf(githubMod.baseOf(data.lorebook).schema);
        if (source?.id === recipe.id && source.rev === recipe.rev) recipe.url = source.url;
      } catch { /* 예전 번들에는 업데이트 주소가 없다 */ }
    } else return { error: 'id가 든 번들 파일이 아니에요 — v1.25.0부터 내보낸 번들·조각 파일을 골라 주세요' };
    await saveBundleRecipe(char, recipe);
    return { recipe };
  }
  const BUNDLE_BTN = 'padding:1px 8px;font-size:12px;';
  /** [번들 내보내기]를 누르면 뜨는 고르기 — 전체 / 조각 고르기 / 지난 조각 / 지난 파일로 되살리기 */
  function bundleChooserHtml(recipes) {
    const whole = recipes.find((r) => r.kind === 'whole');
    const pieces = recipes.filter((r) => r.kind === 'piece');
    return '<div style="margin-bottom:4px;">무엇을 내보낼까요?</div>'
      + `<button data-bexp="whole" style="${BUNDLE_BTN}">전체 번들 r${(whole ? Number(whole.rev) || 0 : 0) + 1}</button> `
      + `<button data-bexp="piece" style="${BUNDLE_BTN}">🧩 조각 고르기</button>`
      + '<div style="opacity:.75;margin-top:4px;">전체 = 로어북·정규식 통째(받는 쪽은 통째 교체) · 조각 = 고른 것만(받는 봇의 것은 그대로 두고 그 위에 얹어요)</div>'
      + `${pieces.length ? '<div style="margin-top:6px;">지난 조각:</div>' + pieces.map((r) => `<div style="margin:2px 0;">'${escapeText(r.name)}' r${Number(r.rev) || 1} `
        + `<button data-bexp-recipe="${escapeText(r.id)}" style="${BUNDLE_BTN}">구성 열기 → r${(Number(r.rev) || 1) + 1}</button></div>`).join('') : ''}`
      + `<div style="margin-top:6px;"><button data-bexp="file" style="${BUNDLE_BTN}">지난 번들 파일에서 구성 되살리기</button> `
      + '<span style="opacity:.75;">기기를 옮겼거나 기록이 없을 때 — 지난번에 낸 파일을 고르면 같은 id로 이어서 내요</span></div>';
  }
  /** 🧩 조각 고르기 화면 — 순수 문자열. st = { picks, name, note, rev, open: [펼친 접이식 열쇠] } */
  function bundlePickerHtml(pk, built, st) {
    const picks = st.picks;
    const open = new Set(st.open || []);
    const cb = (attrs, label, checked, disabled, tail = '') => `<label style="display:inline-flex;gap:4px;align-items:center;margin:2px 12px 2px 0;${disabled ? 'opacity:.55;' : ''}">`
      + `<input type="checkbox" ${attrs}${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>${escapeText(label)}${tail}</label>`;
    const fold = (key, summary, body) => `<details data-pfold="${escapeText(key)}"${open.has(key) ? ' open' : ''} style="margin:2px 0;"><summary>${summary}</summary><div style="padding:2px 0 4px 14px;">${body}</div></details>`;
    const covered = (lk) => picks.tabs.some((t) => (bundleMod.TAB_COVERS[t] || []).includes(lk));
    let schemaPart;
    if (!pk.hasSchema) schemaPart = '<div style="opacity:.75;">이 캐릭터엔 ⚙simcore가 없어 로어북·정규식만 고를 수 있어요.</div>';
    else {
      const tabs = pk.tabs.filter((t) => t.on).map((t) => cb(`data-ptab="${escapeText(t.key)}"`, t.label, picks.tabs.includes(t.key), false)).join('');
      const lists = pk.lists.filter((l) => l.items.length).map((l) => {
        const mine = picks.items[l.key] || [];
        const auto = new Set((built.auto[l.key] || []));
        const cov = covered(l.key);
        const n = l.items.filter((it) => cov || mine.includes(it.id) || auto.has(it.id)).length;
        return fold('list:' + l.key, `${escapeText(l.label)} (${n}/${l.items.length})`, l.items.map((it) => {
          const forced = cov || (auto.has(it.id) && !mine.includes(it.id));
          return cb(`data-plist="${escapeText(l.key)}" data-pid="${escapeText(it.id)}"`, it.label, forced || mine.includes(it.id), forced, forced && !cov ? ' <span style="opacity:.8">(자동)</span>' : '');
        }).join(''));
      }).join('');
      schemaPart = `<div style="margin:2px 0;">탭 통째: ${tabs || '<span style="opacity:.75">(켜진 탭 없음)</span>'}</div>${lists}`;
    }
    const lorePart = pk.lore.length ? pk.lore.map((l) => {
      if (!l.isFolder) return `<div>${cb(`data-plore="${escapeText(l.key)}"`, l.label, picks.lore.includes(l.key), false)}</div>`;
      const whole = picks.lore.includes(l.key);
      return fold('lore:' + l.key, cb(`data-plore="${escapeText(l.key)}"`, l.label, whole, false, ` <span style="opacity:.8">(${l.children.length})</span>`),
        l.children.map((c) => cb(`data-plore="${escapeText(c.key)}"`, c.label, whole || picks.lore.includes(c.key), whole)).join('') || '<span style="opacity:.75">(빈 폴더)</span>');
    }).join('') : '<div style="opacity:.75;">(로어북 없음)</div>';
    const regexPart = pk.regex.length ? pk.regex.map((r) => cb(`data-pregex="${escapeText(r.key)}"`, r.label, picks.regex.includes(r.key), false)).join('') : '<span style="opacity:.75;">(정규식 없음)</span>';
    const autoBits = [['vars', '변수'], ['derived', '파생'], ['checks', '판정'], ['actions', '액션'], ['allow', 'AI 허용']]
      .filter(([k]) => (built.auto[k] || []).length).map(([k, label]) => `${label} ${built.auto[k].map(escapeText).join(' · ')}`);
    const head = 'font-weight:700;margin:8px 0 2px;';
    return '<div style="border:1px solid currentColor;border-radius:8px;padding:10px;margin-top:8px;">'
      + '<div style="font-weight:700;">🧩 조각 고르기</div>'
      + `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0;"><label>이름 <input id="sc-piece-name" value="${escapeText(st.name || '')}" style="min-width:180px;"></label>`
      + `<label>설명 <input id="sc-piece-note" maxlength="200" value="${escapeText(st.note || '')}" placeholder="원작 링크 · 허락 표시 (받는 분께 보여요)" style="min-width:260px;"></label></div>`
      + `<div style="${head}">스키마</div>${schemaPart}`
      + `<div style="${head}">로어북</div>${lorePart}`
      + `<div style="${head}">정규식</div><div>${regexPart}</div>`
      + `<div style="margin-top:8px;opacity:.85;">같이 따라가는 것 (자동): ${autoBits.length ? autoBits.join(' / ') : '없음'}</div>`
      + (() => { const bgs = bundleMod.mapBgNames(built.data && built.data.schema);   // 🖼 배경 그림은 카드 에셋 — 파일에 안 실린다 (v1.26.0)
        return bgs.length ? `<div class="status-warn" style="margin-top:4px;">🖼 지도 배경 그림 ${bgs.length}장(${bgs.slice(0, 6).map(escapeText).join(', ')}${bgs.length > 6 ? ' …' : ''})은 파일에 안 들어가요 — 받는 분이 같은 이름으로 카드에 이미지 에셋을 넣어야 보여요. 그림 파일을 같이 나눠 주세요</div>` : ''; })()
      + (built.data && built.data.schema && built.data.schema.vn
        ? '<div class="status-warn" style="margin-top:4px;">🖼 VN 무대 배경 그림(bg.… 꼴)은 카드 에셋이라 파일에 안 실려요 — 그림 파일을 같이 나눠 주세요</div>' : '')
      + `<div style="margin-top:4px;">${built.errors.length
        ? `<span class="status-bad">⚠ 이대로는 내보낼 수 없어요:<br>${built.errors.slice(0, 6).map(escapeText).join('<br>')}${built.errors.length > 6 ? `<br>외 ${built.errors.length - 6}건` : ''}</span>`
        : '<span class="status-ok">✓ 이 조각만으로 설치돼요 (검증 통과) — 값(진행 상태)은 안 실리고, 받는 쪽에서 시작값으로 서요</span>'}</div>`
      + `<div style="margin-top:8px;display:flex;gap:8px;"><button id="sc-piece-export"${built.errors.length ? ' disabled' : ''}>내보내기 r${Number(st.rev) || 1}</button>`
      + `${(built.missing || []).length ? '<button id="sc-piece-prune">못 찾은 항목 빼기</button>' : ''}<button id="sc-piece-close">닫기</button></div>`
      + '</div>';
  }
  // 테스트 배수구 (__simcoreDrainTurn과 같은 결) — 순수 로직과 흐름만 노출, 화면은 실기 확인
  try {
    globalThis.__simcoreBundle = { bundleFromChar, bundleShapeError, applyBundleToChar,
      planFor: bundlePlanFor, pieceApply: bundlePieceApply, wholeApply: bundleWholeApply, revert: bundleRevert, backupsHtml: bundleBackupsHtml, unpack: unpackText,
      bases: async () => bundleBases(await Risuai.getCharacter()), kindOf: bundleKindOf, planHtml: bundlePlanHtml,
      exportWhole: async () => bundleExportWhole(await Risuai.getCharacter()),
      exportPiece: async (picks, info) => bundleExportPiece(await Risuai.getCharacter(), picks, info),
      recipes: async () => bundleRecipes(await Risuai.getCharacter()),
      recipeFromFile: async (data) => bundleRecipeFromFile(await Risuai.getCharacter(), data),
      chooserHtml: bundleChooserHtml, pickerHtml: bundlePickerHtml };
  } catch { /* 전역이 막힌 환경 */ }

  // 보조 모델에 붙이는 짧은 유저 턴. system 한 통만 보내면 안 되는 프로바이더가 있다.
  // 구글 계열(버텍스 Gemini)은 system을 contents가 아니라 systemInstruction으로 빼내므로
  // system만 보내면 contents가 빈 배열이 되고, 리수의 요청 빌더가 마지막/첫 원소의 role을
  // 읽다가 `Cannot read properties of undefined (reading 'role')`로 죽는다.
  // OpenAI 호환 엔드포인트(LLM Gateway 포함)는 system-only를 그대로 넘겨서 안 죽는다 —
  // 같은 모델·같은 백엔드인데 프로바이더만 바꾸면 되던 이유가 이것이다.
  // 내용은 프롬프트와 안 싸우게 중립으로 둔다 (연결 테스트·초기설정에도 같이 쓰인다).
  const AUX_NUDGE = '위 지시에 따라 답하라.';

  // ── 보조 모델 호출 (형식 자동 탐지 + 진단) ─────────────────
  // [live-test] runLLMModel의 실제 인자/반환 형식이 불명확하므로 여러 형식을 순차 시도하고
  //             결과를 lastAux에 기록해 패널 [엔진 정보]에 표시한다.
  let lastAux = { status: '아직 호출 안 됨', raw: '', applied: 0 };

  async function streamToText(s) {
    try {
      const reader = s.getReader();
      const dec = new TextDecoder();
      let out = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        out += typeof value === 'string' ? value : dec.decode(value);
      }
      return out;
    } catch { return null; }
  }

  async function extractLLMText(res) {
    if (res == null) return null;
    if (typeof res === 'string') return res;
    let c = res.content ?? res.result ?? res.text ?? res.message ?? null;
    if (c && typeof c === 'object' && typeof c.getReader === 'function') c = await streamToText(c);
    if (typeof c === 'string' && c.trim()) return c;
    return null;
  }

  // messages(선택, v1.9.0) — 💬 대화형 어시스턴트가 이력을 통째로 준다. 없으면 system+AUX_NUDGE 단발.
  //   대화 메시지엔 AUX_NUDGE가 없어 아래 출력 상한 걸쇠 ②에 안 걸린다 — 의도한 것(긴 답이 필요한 자리).
  // opts.quiet (v1.27.0 동적 시트) — [보조 모델] 상태줄(lastAux)을 안 건드린다. 시트 갱신은 뒤에서 매 턴 호출과 겹칠 수 있어, 되살리기로는 새 턴의 줄을 옛 것으로 되돌렸다
  async function callAuxLLM(promptText, maxTokens, messages = null, opts = {}) {
    const quiet = opts && opts.quiet === true;
    const say = (o) => { if (!quiet) lastAux = o; };
    // 확정 시그니처 (리스 소스 requestChatDataMain / plugin API 기준):
    //   runLLMModel({ mode, messages, staticModel?, allowPlugins? }) → { type:'success'|'fail', result }
    // - mode: 'submodel' = 보조모델 (그 외 'model'|'memory'|'emotion'|'otherAx'|'translate')
    // - allowPlugins: true — 보조모델이 플러그인 프로바이더(pluginmodel:::)일 때
    //   기본값이 차단(재귀 IPC 루프 가드)이라 명시적으로 허용해야 함.
    //   ("Plugin calls are blocked by the caller." 의 실제 원인이 이 가드였음)
    // ⚠ maxTokens는 이 API로 전달되지 않는다 (리수 v3.svelte.ts — 위 4개 인자만
    //   requestChatDataMain에 넘긴다). 상한은 bodyIntercepter가 HTTP 바디에서 직접 조인다.
    //   요청분×2(최소 1000) + 추론 예산 — 낮추기만 하므로 유저 설정이 작으면 그대로.
    // ⚠ Gemini는 thinking이 maxOutputTokens **안**에 든다 — 추론 예산을 더해 두지 않으면 추론이 JSON 몫을 먹는다 (v1.9.9)
    // 진행 중인 호출마다 상한을 따로 든다 — 겹친 호출 중 먼저 끝난 쪽이 남은 호출의 상한을 지우지 않게 (클램프는 큰 쪽)
    const capId = ++auxCapSeq;
    auxCaps.set(capId, Math.max(1000, (Number(maxTokens) || 0) * 2) + AUX_THINK_CAP);
    const LATE = {};   // opts.waitMs (v1.59.0) — 이만큼 기다려도 답이 없으면 못 받은 것으로 친다. 늦게 온 답은 아무도 안 본다
    let timer = null;
    try {
      const asked = Risuai.runLLMModel({
        mode: 'submodel',
        messages: messages || [{ role: 'system', content: promptText }, { role: 'user', content: AUX_NUDGE }],
        allowPlugins: true,
      });
      const res = await (opts?.waitMs ? Promise.race([asked, new Promise((r) => { timer = setTimeout(() => r(LATE), opts.waitMs); })]) : asked);
      if (res === LATE) {
        console.log('[simcore] 보조 모델이 제때 답하지 않음 — 기다리지 않는다');
        say({ status: `보조모델이 ${Math.round(opts.waitMs / 1000)}초 안에 답하지 않음`, raw: '', applied: 0, fail: 'timeout', slow: true });
        return null;
      }
      const text = await extractLLMText(res);
      console.log('[simcore] runLLMModel(submodel) →', res?.type,
        text ? text.slice(0, 150) : JSON.stringify(res)?.slice(0, 150));
      if (res && res.type === 'fail') {
        if (text && /blocked by the caller/i.test(text)) {
          // allowPlugins:true 에도 차단이면 구버전 리스 (allowPlugins 미지원) — 루아 브리지로
          await setAuxPath('bridge'); // auto 모드는 다음 턴부터 브리지 경유로 전환된다
          const hasBridge = hasLuaBridge(await Risuai.getCharacter().catch(() => null));
          say({
            status: hasBridge
              ? '이 환경은 플러그인 직접 호출이 차단됨 → 루아 브리지 경유로 자동 전환 (다음 턴부터 정상 갱신)'
              : '이 환경은 플러그인 직접 호출이 차단됨 — [편집 작업공간]의 [루아 브리지 설치/갱신]을 눌러야 수치가 갱신된다',
            raw: text.slice(0, 200), applied: lastAux.applied,
          });
          return { blocked: true };
        }
        say({ status: `보조모델 호출 실패: ${(text || '').slice(0, 120)}`, raw: (text || '').slice(0, 200), applied: 0, fail: text || '까닭을 안 알려 줌' });
        return null;
      }
      if (text) {
        await setAuxPath('direct'); // 직접 호출이 되는 환경으로 확정
        say({ status: '호출 성공 (submodel)', raw: text.slice(0, 200), applied: lastAux.applied });
        return text;
      }
      say({ status: `호출됐지만 텍스트 추출 실패 (${typeof res})`, raw: JSON.stringify(res)?.slice(0, 200) ?? '', applied: 0, fail: '' });
    } catch (e) {
      console.log('[simcore] runLLMModel 예외:', e.message);
      say({ status: `호출 예외: ${e.message}`, raw: '', applied: 0, fail: String(e.message || '까닭을 안 알려 줌') });
    } finally {
      clearTimeout(timer);
      auxCaps.delete(capId);
    }
    return null;
  }

  // ── 보조 호출 출력 상한 (v1.0.1) ───────────────────────────
  // runLLMModel엔 maxTokens 인자가 없어서(위 참조) 보조 호출이 메인과 같은
  // db.maxResponse(예: 10000)에 thinking까지 켠 채 나가고 있었다 (실측 로그 2026-08-29).
  // 유일한 개입 통로는 bodyIntercepter('replacer' 권한 — beforeRequest로 이미 보유).
  // 우리 보조 요청만 이중 걸쇠로 식별한다: ① callAuxLLM 진행 중(auxCapNow() != null)
  // ② 바디에 AUX_NUDGE 문장 실존. 남의 요청(동시 진행 메인 스트림 포함)엔 ②가 없다.
  // 상한은 **낮추기만** 한다 — 유저가 이미 작게 잡았다면 손대지 않는다.
  const auxCaps = new Map();   // 진행 중인 보조 호출들의 출력 상한 (토큰) — 비면 보조 호출 없음 (v1.27.0: 하나짜리 칸은 겹친 호출이 서로 지웠다)
  let auxCapSeq = 0;
  const auxCapNow = () => (auxCaps.size ? Math.max(...auxCaps.values()) : null);
  // v1.9.9: 512 → 2048. 유저 판단(2026-09-11) — 요즘 보조로 쓰는 플래시·소넷급은 성능이 올라 제약의 실익이 비용뿐인데,
  // 보조 프롬프트는 상태값이 매 턴 바뀌어 캐싱도 거의 안 먹고 단가도 낮아 아낄 게 없다. 목록 일곱을 정리하는 턴엔 오히려 돕는다.
  const AUX_THINK_CAP = 2048;  // Gemini thinking 예산 상한 (0은 안 쓴다 — pro 계열은 완전 끄면 400)

  function clampAuxBody(obj, cap) {
    let touched = false;
    const num = (o, k, lim) => {
      if (o && typeof o === 'object' && typeof o[k] === 'number' && o[k] > lim) { o[k] = lim; touched = true; }
    };
    // OpenAI 호환 · 루트형
    num(obj, 'max_tokens', cap); num(obj, 'max_completion_tokens', cap); num(obj, 'maxOutputTokens', cap);
    // Gemini generationConfig (camel/snake 둘 다)
    for (const gc of [obj.generationConfig, obj.generation_config]) {
      if (!gc || typeof gc !== 'object') continue;
      num(gc, 'maxOutputTokens', cap); num(gc, 'max_output_tokens', cap);
      const tc = gc.thinkingConfig ?? gc.thinking_config;
      if (tc && typeof tc === 'object') {
        const k = 'thinkingBudget' in tc ? 'thinkingBudget' : 'thinking_budget';
        // -1(동적)·큰 예산 → 소예산. 완전 0은 안 쓴다 — 끄기 불가 모델(pro)에서 400이 난다
        if (typeof tc[k] === 'number' && (tc[k] < 0 || tc[k] > AUX_THINK_CAP)) { tc[k] = AUX_THINK_CAP; touched = true; }
      }
    }
    // Claude 확장 사고 — API 최소치가 1024라 그 밑으로는 못 내린다
    num(obj.thinking, 'budget_tokens', 1024);
    return touched;
  }

  if (typeof Risuai.registerBodyIntercepter === 'function') {
    try {
      await Risuai.registerBodyIntercepter(async (body, kind) => {
        try {
          const capNow = auxCapNow();
          if (capNow == null || body == null) return body;
          const isStr = typeof body === 'string';
          if (isStr && !body.includes(AUX_NUDGE)) return body;
          const obj = isStr ? JSON.parse(body) : body;
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return body;
          if (!isStr && !JSON.stringify(obj).includes(AUX_NUDGE)) return body;
          if (!clampAuxBody(obj, capNow)) return body;
          console.log('[simcore] 보조 요청 출력 상한 클램프:', capNow, `(${kind})`);
          return isStr ? JSON.stringify(obj) : obj;
        } catch { return body; }   // 무슨 일이 있어도 남의 요청을 죽이면 안 된다 (falsy면 원본 유지)
      });
    } catch (e) { console.log('[simcore] bodyIntercepter 등록 실패(구버전 리수?):', e.message); }
  }

  // ── 보조모델 경로 자동 판별 (배포 대비) ────────────────────
  // 배포 시나리오: 제작자가 [카드 + 세이브]를 배포하고, 받은 사람은 임포트만 하고 논다.
  // 카드에는 스키마·루아 브리지·LLA가 실려 가지만 aux_model_mode는 플러그인 설정이라
  // 안 실려 간다. 받는 사람 환경이 차단인지 아닌지는 사람마다 다른데 그걸 수동으로
  // 맞추라고 할 수는 없다 → 직접 호출을 한 번 시도해보고 차단이면 브리지로 굳힌다.
  // 판정 결과는 pluginStorage(기기 로컬)에 남긴다. 카드가 아니라 환경의 속성이므로.
  const AUX_PATH_KEY = 'sim:auxpath';
  let auxPathCache = undefined; // 'direct' | 'bridge' | null(미판정)

  async function getAuxPath() {
    if (auxPathCache === undefined) {
      try { auxPathCache = (await Risuai.pluginStorage.getItem(AUX_PATH_KEY)) || null; }
      catch { auxPathCache = null; }
    }
    return auxPathCache;
  }

  async function setAuxPath(v) {
    if (auxPathCache === v) return;
    auxPathCache = v;
    try { await Risuai.pluginStorage.setItem(AUX_PATH_KEY, v); } catch {}
    console.log('[simcore] 보조모델 경로 판정:', v === 'bridge' ? '차단 → 루아 브리지' : '직접 호출 가능');
  }

  // ── 플러그인 설정 두 칸 기억 (v1.22.1) ──────────────────────
  // 리수는 업데이트(🔔 버튼)와 손 임포트 때 @arg 값을 기본값('')으로 되돌린다 (importPlugin이 pluginData를 새로 만든다 — risu-facts).
  // 버튼이 생기면 업데이트가 잦아져서 module_assets=on(이미지가 모듈에 사는 봇)은 업데이트마다 이미지가 사라진다.
  // 그래서 칸에 **적힌** 값을 pluginStorage(업데이트에도 남는다)에 기억해 두고, 칸이 비어 있으면 그 값을 이어 쓴다.
  // 기본값으로 돌아가려면 칸에 기본값(auto·off)을 직접 적는다 — 그것도 기억된다. 모르는 값은 예전처럼 기본값으로 읽고 기억하지 않는다.
  // 목록은 함수 안에 둔다 — 최상위 const는 부팅 순서에 따라 TDZ에 걸린다 (v1.0.7 스코프 사고와 같은 유형).
  function argChoices(key) {
    return key === 'aux_model_mode' ? ['auto', 'aux', 'lua', 'off'] : key === 'module_assets' ? ['off', 'on'] : [''];
  }
  /** @returns {{ value: string, from: 'typed'|'kept'|'default'|'invalid', raw: string }} */
  async function readArg(key) {
    const choices = argChoices(key);
    const saved = (readArg.saved ??= {}); // 이번 실행에서 저장소에 이미 적어 둔 값 — 같은 값이면 저장소를 다시 안 건드린다
    let raw = '';
    try { raw = String((await Risuai.getArgument(key)) ?? '').trim().toLowerCase(); } catch { raw = ''; } // 'Lua '·' lua' 도 (v1.14.10)
    const storeKey = `sim:arg:${key}`;
    if (raw && choices.includes(raw)) {
      if (saved[key] !== raw) {
        try { await Risuai.pluginStorage.setItem(storeKey, raw); saved[key] = raw; } catch { /* 기억 못 해도 이번 값은 쓴다 */ }
      }
      return { value: raw, from: 'typed', raw };
    }
    if (!raw) {
      try {
        const kept = await Risuai.pluginStorage.getItem(storeKey);
        if (kept && choices.includes(kept)) return { value: kept, from: 'kept', raw };
      } catch { /* 저장소를 못 읽으면 기본값 */ }
    }
    return { value: choices[0], from: raw ? 'invalid' : 'default', raw };
  }
  /** 패널 표시용 — 칸이 비어 지난 값을 이어 쓰는 중이면 그렇다고 말한다 */
  function argLabel(r) {
    if (r.from === 'kept') return `${r.value} (칸이 비어 있어 지난 설정을 이어 씀 — 업데이트하면 리수가 칸을 비운다)`;
    if (r.from === 'invalid') return `'${r.raw}'는 모르는 값 → ${r.value}`;
    if (r.from === 'default') return `${r.value}(기본)`;
    return r.value;
  }

  /**
   * 이번 턴에 쓸 경로를 결정한다.
   * 설정값이 aux/lua/off면 그 지시를 따르고, auto(기본)면 판정 결과를 따른다.
   * 아직 판정 전이면 직접 호출을 시도해본다 — 차단이면 그 자리에서 브리지로 굳는다.
   * @returns 'aux' | 'lua' | 'off'
   */
  async function resolveAuxMode() {
    const arg = (await readArg('aux_model_mode')).value; // 칸이 비면 지난 설정 (v1.22.1)
    if (arg === 'aux' || arg === 'lua' || arg === 'off') return arg;
    return (await getAuxPath()) === 'bridge' ? 'lua' : 'aux';
  }

  // ── 생성 모델 슬롯 (내장 AI 생성 전용) ─────────────────────
  // 보조 모델(submodel)은 번역·요약용 싼 모델이 꽂혀 있는 자리인데, 스키마 생성은 이
  // 생태계에서 가장 길고 어려운 출력이다 — 첫 시도가 쓰레기면 기능이 거기서 죽는다 (공홈 피드백).
  // 어느 모델로 생성할지는 봇이 아니라 기기·유저의 속성이므로 pluginStorage(로컬)에 둔다.
  const GEN_MODEL_KEY = 'sim:genmodel'; // JSON { choice:'aux'|'main'|'static'|'cli', staticId, cliUrl, cliModel }
  // 메인 모델 경로의 자기 요청 식별표 — beforeRequest가 이걸 보면 주입·정산 없이 통과시킨다.
  // (⟦simcore:N⟧ 마커와 다른 꼴이라 기존 MARKER_RE 제거에 안 걸린다 — 전용 분기에서 지운다)
  const GEN_SENTINEL = '⟦simcore:gen⟧';

  async function getGenModel() {
    try {
      const raw = await Risuai.pluginStorage.getItem(GEN_MODEL_KEY);
      const v = raw ? JSON.parse(raw) : null;
      if (v && (v.choice === 'aux' || v.choice === 'main' || v.choice === 'static' || v.choice === 'cli')) {
        return { choice: v.choice, staticId: String(v.staticId || ''),
          cliUrl: String(v.cliUrl || CLI_DEFAULT_URL), cliModel: String(v.cliModel || 'claude-code') };
      }
    } catch { /* 깨진 저장값은 기본값으로 */ }
    return { choice: 'aux', staticId: '', cliUrl: CLI_DEFAULT_URL, cliModel: 'claude-code' };
  }

  async function setGenModel(v) {
    try {
      await Risuai.pluginStorage.setItem(GEN_MODEL_KEY,
        JSON.stringify({ choice: v && v.choice ? v.choice : 'aux', staticId: (v && v.staticId) || '',
          cliUrl: (v && v.cliUrl) || '', cliModel: (v && v.cliModel) || '' }));
    } catch (e) { console.log('[simcore] 생성 모델 저장 실패:', e.message); }
  }

  // ── 이 PC의 Claude Code · Codex (v1.15.0) ─────────────────────────────
  // 편집기 생성을 리수 모델 대신 PC에서 켜 둔 다리(tools/cli-bridge)로 보낸다. 플러그인은 샌드박스라 프로세스를
  // 못 띄우므로 HTTP 한 번이 전부다 — Risuai.nativeFetch (리수 데스크톱은 네이티브, 셀프호스트는 서버 프록시,
  // 웹은 [직접 요청 보내기](usePlainFetch)를 켜야 localhost에 닿는다 — 실험적. 포켓리스는 불가). RP 채팅·상태 갱신은 건드리지 않는다 —
  // callGenLLM만 이 길을 탄다. 다리는 본문을 어디에도 안 남기고, 이쪽도 인증 정보를 모른다.
  const CLI_DEFAULT_URL = 'http://127.0.0.1:5181';
  const cliBase = (url) => String(url || CLI_DEFAULT_URL).trim().replace(/\/+$/, '');
  async function cliFetch(url, init) {
    if (typeof Risuai.nativeFetch !== 'function') throw new Error('이 리수 버전엔 nativeFetch가 없어요 — 리수를 업데이트해 주세요');
    const res = await Risuai.nativeFetch(url, init);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = null; }
    return { status: res.status, body, text };
  }
  // 리수 화면에 "plain fetch"라는 이름은 없다 — 한국어 UI는 고급 설정 → [비권장 설정 보이기]를 켜야 나오는 [직접 요청 보내기] (v1.21.2 실기)
  const CLI_WEB_PATH = '고급 설정 → [비권장 설정 보이기]를 켜면 나오는 [직접 요청 보내기]';
  const cliErr = (e) => {
    const m = String(e?.message ?? e);
    if (/fetch|network|ECONNREFUSED|refused|load failed|closed|timeout|timed out/i.test(m)) {
      return `다리에 닿지 못했어요 (${m.slice(0, 80)}) — 이 PC에서 cli-bridge.bat 창이 켜져 있는지, 주소가 맞는지 확인해 주세요. 웹 리수는 ${CLI_WEB_PATH}를 켜야 닿고(브라우저가 로컬 네트워크 접근을 물으면 허용), 포켓리스에서는 쓸 수 없어요.`;
    }
    return m;
  };
  // 웹 리수가 [직접 요청 보내기]를 안 켜면 nativeFetch는 리수 프록시(Cloudflare)로 가고, 프록시가 127.0.0.1을 대신 부르다 막혀
  // 403 "error code: 1003"(Cloudflare — IP 직접 접속 불가)이 온다. 다리엔 아무것도 안 닿는다 — 다리는 이 꼴의 답을 안 낸다.
  // 전엔 "다리가 이상한 답을 했어요 (HTTP 403): error code: 1003"으로 떠 다리를 의심하게 했다 (v1.21.2 실기 — 웹 리수, 다리 창엔 아무 줄도 없음)
  const cliViaWebProxy = (r) => /^\s*error code:\s*1\d{3}\b/i.test(r.text || '');
  const CLI_WEB_PROXY_MSG = `웹 리수가 리수 서버를 거쳐 보내서 이 PC의 다리에 못 닿았어요 — ${CLI_WEB_PATH}를 켜고 다시 확인해 주세요. `
    + '실험적이에요: 리수의 모든 요청이 브라우저에서 바로 나가서 모델에 따라 오류가 날 수 있으니, 다리를 쓸 때만 켜 두세요.';
  // 리수 서버가 대신 접속하는 환경(셀프호스트·RisuBard의 /proxy2, 웹의 리수 프록시)에선 다리에 못 닿은 것이 예외가 아니라
  // 서버의 5xx 응답으로 온다 — {"error":"fetch failed"}(서버 쪽 Node fetch의 ECONNREFUSED). 다리 자신의 오류는 늘 {error:{message}}
  // 객체라 문자열 error로 가른다. 전엔 이게 "다리가 이상한 답을 했어요 (HTTP 500)"로 떠 다리를 의심하게 했다 (v1.20.2 실기 — RisuBard에서 다리를 안 켠 채 확인)
  const cliUnreached = (r) => r.status >= 500 && r.body && typeof r.body.error === 'string'
    && /fetch failed|ECONNREFUSED|refused|connect|timed out|aborted|network/i.test(r.body.error);
  const cliUnreachedMsg = (r) => cliErr(new Error(`리수 서버가 대신 접속하다 실패 — ${r.body.error}`));
  // 연결 확인 — 편집기의 [🔌 연결 확인]. 백엔드 상태와 고를 수 있는 모델 목록을 돌려준다.
  async function probeCli(url) {
    try {
      const r = await cliFetch(cliBase(url) + '/health?refresh=1', { method: 'GET', headers: {} });
      if (cliUnreached(r)) return { error: cliUnreachedMsg(r) };
      if (cliViaWebProxy(r)) return { error: CLI_WEB_PROXY_MSG };
      if (!r.body || !r.body.ok) return { error: `다리가 이상한 답을 했어요 (HTTP ${r.status}): ${r.text.slice(0, 80)}` };
      return { ok: true, version: r.body.version, backends: r.body.backends || {},
        models: Array.isArray(r.body.models) ? r.body.models.map((m) => ({ id: m.id, label: m.label || m.id })) : [] };
    } catch (e) { return { error: cliErr(e) }; }
  }
  async function callCliLLM(gm, messages) {
    try {
      const r = await cliFetch(cliBase(gm.cliUrl) + '/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: gm.cliModel || 'claude-code', messages, stream: false }),
      });
      const text = r.body?.choices?.[0]?.message?.content;
      if (r.status === 200 && typeof text === 'string' && text.trim()) return text;
      if (cliUnreached(r)) return { error: `이 PC의 Claude Code·Codex: ${cliUnreachedMsg(r)}` };
      if (cliViaWebProxy(r)) return { error: `이 PC의 Claude Code·Codex: ${CLI_WEB_PROXY_MSG}` };
      const msg = r.body?.error?.message || r.text.slice(0, 160) || `HTTP ${r.status}`;
      return { error: `이 PC의 Claude Code·Codex: ${msg}` };
    } catch (e) { return { error: `이 PC의 Claude Code·Codex: ${cliErr(e)}` }; }
  }

  /**
   * 내장 AI 생성 호출 — 편집기 위층의 generate가 이걸 탄다.
   * - aux(기본): callAuxLLM 그대로 (차단 감지·경로 판정 포함)
   * - main: mode:'model' + GEN_SENTINEL — 우리 beforeRequest는 센티널을 보고 무개입 통과.
   *   ⚠ 센티널 없는 'model' 호출은 여전히 절대 금지 (자기 정산 함정, v0.37.2의 거울상).
   *   [live-test] 다른 플러그인의 'model' 리플레이서는 그대로 탄다 / 응답이 output 핸들러를
   *   타지 않는지(채팅에 안 실리므로 안 탈 것) 확인.
   * - static: mode:'submodel' + staticModel 직접 지정. [live-test] staticModel 지원 범위 —
   *   리수가 무시하면 그냥 보조 모델로 간다 (조용한 폴백, 망가지진 않음).
   */
  // [live-test] 리수 DB에서 메인·보조 모델의 내부 id를 읽는다 — 설정 화면은 표시명만 보여줘서
  // 유저가 staticModel에 넣을 id를 알 방법이 없다. 읽기 API가 없는 버전이면 null.
  async function getModelIds() {
    try {
      const db = await (Risuai.getDatabase ? Risuai.getDatabase() : null);
      if (db && (db.aiModel || db.subModel)) {
        return { main: String(db.aiModel || ''), sub: String(db.subModel || '') };
      }
    } catch (e) { console.log('[simcore] 모델 id 읽기 실패:', e.message); }
    return null;
  }

  // 실패는 { error: '사유' }로 돌려준다 — 편집기가 그대로 화면에 띄운다.
  // "이동은 했는데 아무것도 안 옴"은 디버깅이 불가능한 최악의 실패 모양이다 (실기 제보).
  // input: 프롬프트 문자열(단발 생성) 또는 { system, messages:[{role:'user'|'assistant', content}] } (💬 대화, v1.9.0).
  // 대화는 시스템 뒤에 이력이 그대로 붙는다 — 세 경로(보조·메인·직접 지정) 모두 같은 배열을 쓴다.
  async function callGenLLM(input) {
    const chatIn = input && typeof input === 'object' ? input : null;
    const promptText = chatIn ? String(chatIn.system || '') : String(input ?? '');
    const buildMessages = (sys) => chatIn
      ? [{ role: 'system', content: sys }, ...(chatIn.messages || []).map((m) => ({
          role: m.role === 'ai' || m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '') }))]
      : [{ role: 'system', content: sys }, { role: 'user', content: AUX_NUDGE }];
    const gm = await getGenModel();
    if (gm.choice === 'cli') return callCliLLM(gm, buildMessages(promptText)); // 이 PC 다리 (v1.15.0) — 리수 모델 안 거침
    if (gm.choice === 'aux' || (gm.choice === 'static' && !gm.staticId.trim())) {
      const r = await callAuxLLM(promptText, 8000, chatIn ? buildMessages(promptText) : null);
      if (r === null) return { error: `보조 경로: ${lastAux.status}` };
      return r; // 문자열 또는 { blocked }
    }
    try {
      const req = gm.choice === 'main'
        ? { mode: 'model', messages: buildMessages(GEN_SENTINEL + '\n' + promptText), allowPlugins: true }
        : { mode: 'submodel', staticModel: gm.staticId.trim(), messages: buildMessages(promptText), allowPlugins: true };
      const res = await Risuai.runLLMModel(req);
      const text = await extractLLMText(res);
      console.log(`[simcore] 생성 호출(${gm.choice}) →`, res?.type,
        text ? text.slice(0, 120) : JSON.stringify(res)?.slice(0, 120));
      if (res && res.type === 'fail') {
        if (text && /blocked by the caller/i.test(text)) return { blocked: true };
        let err = `${gm.choice === 'main' ? '메인 모델' : '직접 지정'} 호출 실패: ${(text || JSON.stringify(res) || '').slice(0, 140)}`;
        // [실기 확정 2026-07-30] mode:'model'은 리수가 유저 API 키를 안 붙인다 (Claude 공식 API에서
        // x-api-key 누락으로 확인). 요청 자체는 나갔으므로 센티널 bypass는 정상 — 인증만 빠짐.
        if (gm.choice === 'main' && /x-api-key|authentication_error|api.?key/i.test(text || '')) {
          err += ' — 이 환경은 플러그인의 메인 모델 호출에 인증이 안 붙습니다. [직접 지정]에 모델 id를 넣어보거나, 리수 설정의 보조 모델을 상위 모델로 바꾸는 것이 확실합니다.';
        }
        return { error: err };
      }
      if (typeof text === 'string' && text.trim()) return text;
      return { error: `${gm.choice === 'main' ? '메인 모델' : '직접 지정'} 응답에서 텍스트를 못 뽑음 (${typeof res}): ${JSON.stringify(res)?.slice(0, 120) ?? ''}` };
    } catch (e) {
      console.log('[simcore] 생성 호출 예외:', e.message);
      return { error: `${gm.choice === 'main' ? '메인 모델' : '직접 지정'} 호출 예외: ${e.message}` };
    }
  }

  // ── mentions 침묵 실패 감지 ────────────────────────────────
  // 한국어 낱말 + 영어 채팅처럼 낱말이 채팅 언어와 어긋나면 그 변수는 조용히 영영 안 열린다.
  // 에러가 없는 실패라 원인 찾기가 제일 힘든 유형 → 연속 미개방을 세서 패널에서 소리 나게 한다.
  // (aux 직접 호출 경로 전용 — 루아 브리지는 mentions 필터를 안 쓰므로 셀 것도 없다)
  const MENTION_WARN_TURNS = 6;
  let mentionGate = { turns: 0, opened: {} }; // opened[id] = 열린 횟수 (세션 로드마다 리셋)

  function trackMentionGates(seenText) {
    try {
      const gated = (schema?.updater?.allow || []).filter((a) => a.mentions);
      if (!gated.length || seenText == null) return;
      mentionGate.turns++;
      const open = new Set(engine.auxAllowList(schema, seenText).map((a) => a.id));
      for (const a of gated) if (open.has(a.id)) mentionGate.opened[a.id] = (mentionGate.opened[a.id] || 0) + 1;
    } catch (e) { console.log('[simcore] mentions 추적 실패:', e.message); }
  }

  function mentionGateWarning() {
    const gated = (schema?.updater?.allow || []).filter((a) => a.mentions);
    if (!gated.length || mentionGate.turns < MENTION_WARN_TURNS) return '';
    // whenArmed(액션 잠금)가 같이 걸린 변수는 제외 — 액션을 안 눌러서 닫혀 있는 건 정상이다
    const silent = gated.filter((a) => !a.whenArmed && !(mentionGate.opened[a.id] > 0)).map((a) => a.id);
    if (!silent.length) return '';
    return `\n⚠ 낱말 잠금(mentions) 변수 ${silent.join(', ')} — 최근 ${mentionGate.turns}턴 동안 한 번도 안 열림.`
      + ` 낱말이 채팅 언어와 맞는지 확인할 것 (영챗이면 '골드' 대신 'gold'도 병기)`;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * 파이프라인 밖에서 보조 모델을 재시도 호출 (차단 우회).
   * 성공 시 onText 콜백으로 결과 전달. 최대 4회, 1초 후 시작 + 1.5초 간격.
   */
  function scheduleDeferredAux(promptText, maxTokens, onText, label, onFail = null) {
    setTimeout(async () => {
      for (let attempt = 1; attempt <= 4; attempt++) {
        const r = await callAuxLLM(promptText, maxTokens, null, { waitMs: AUX_WAIT_MS });
        if (typeof r === 'string' && r) {
          console.log(`[simcore] 지연 호출 성공 (${label}, ${attempt}차 시도)`);
          lastAux.status = `지연 호출 성공 (${label}, ${attempt}차 시도)`;
          try { await onText(r); } catch (e) { console.log('[simcore] 지연 적용 오류:', e.message); }
          return;
        }
        await sleep(1500);
      }
      console.log(`[simcore] 지연 호출 실패 (${label}) — 이번 턴 수치 변화 없음`);
      lastAux.status = `지연 호출도 차단/실패 (${label}) — 이 환경은 플러그인 LLM 호출이 전면 차단된 것으로 보임. `
        + `[편집 작업공간]에서 [루아 브리지 설치] 후 플러그인 설정 aux_model_mode를 lua로 바꾸면 우회된다`;
      try { if (onFail) await onFail(); } catch (e) { console.log('[simcore] 실패 알림 오류:', e.message); }
    }, 1000);
  }

  // ── 루아 브리지 (플러그인 LLM 호출이 전면 차단된 환경용 폴백) ──
  // 원리: 루아 트리거의 axLLM은 리스가 허용하는 경로다 (유저 실측으로 확인됨).
  //   설치 시 캐릭터에 Lua onOutput 트리거를 심는다. 트리거는 채팅 변수로 받은
  //   지시(simcore_bridge/simcore_expect)에 따라 보조 모델을 호출하고 결과를
  //   simcore_aux_result/simcore_aux_seq 채팅 변수에 남긴다.
  //   플러그인은 output 이후 채팅 변수를 폴링해 결과를 회수, 상태에 소급 적용한다.
  const LUA_BRIDGE_COMMENT = 'simcore-bridge';

  /** 보조모델에 함께 보낼 최근 대화 턴 수 (1 = 이번 턴만). 1~5로 묶는다 */
  function clampContextTurns(v) {
    const n = Math.round(Number(v));
    return isFinite(n) ? Math.min(5, Math.max(1, n)) : 1;
  }

  function luaLongString(s) {
    let eq = 2;
    while (s.includes(']' + '='.repeat(eq) + ']')) eq++;
    const b = '='.repeat(eq);
    return '[' + b + '[\n' + s + '\n]' + b + ']';
  }

  /**
   * 브리지 코드는 스키마에서 생성된다(프롬프트 템플릿·변수 목록이 루아 안에 박힌다).
   * 그래서 스키마가 바뀌면 반드시 다시 만들어야 한다. 어느 스키마로 구운 코드인지
   * 서명으로 남겨 두고, 어긋나면 경고한다 — 배포된 카드에서 특히 중요하다.
   */
  // 생성되는 루아 코드 자체가 바뀌면 올린다. 지문은 스키마만 해싱하므로 이게 없으면
  // 스키마가 그대로인 한 이미 설치된 (낡은) 브리지가 영영 노후로 안 잡힌다.
  //   2 — axLLM에 user 턴 추가 (버텍스에서 system 한 통만 보내면 죽는 문제)
  //   3 — 지문이 템플릿까지 덮음 (v1.14.6)
  const BRIDGE_GEN = 3;

  function schemaFingerprint(sch) {
    // 지문은 구워지는 것 전부를 덮어야 한다 (v1.14.6) — 전엔 id·type·label·allow·contextTurns뿐이라 enum·desc·상한·guide·suggest를
    // 바꾼 스키마가 노후로 안 잡혀 옛 선택지로 보조를 불렀고, 보조가 고른 옛 값은 coerce에서 조용히 거부됐다. 템플릿 자체를 해시한다
    let t = '';
    try {
      const fake = { vars: Object.fromEntries((sch.vars || []).map((v) => [v.id, '⟦cur:' + v.id + '⟧'])), meta: {} };
      t = engine.buildAuxPrompt(sch, fake, '⟦NARR⟧', '⟦USER⟧', '⟦HIST⟧', { allowAll: true }) + '\n' + engine.buildSetupPrompt(sch, fake, '⟦NARR⟧');
    } catch { t = ''; }
    const src = JSON.stringify({ g: BRIDGE_GEN, v: (sch.vars || []).map((v) => [v.id, v.type, v.label]),
      a: sch.updater?.allow ?? [], c: sch.updater?.contextTurns ?? 1, t });
    let h = 2166136261 >>> 0;
    for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  /**
   * 🔀 프로필 세트의 지문 (v1.24.0) — [{ name, schema }]. 판 하나(또는 스키마 그대로)면 예전 지문 그대로라
   * 프로필 없는 봇의 설치된 브리지가 업데이트만으로 노후로 뜨지 않는다.
   */
  function bridgeFingerprint(x) {
    if (!Array.isArray(x)) return schemaFingerprint(x);
    if (x.length === 1) return schemaFingerprint(x[0].schema);
    const src = x.map((e) => e.name + '\u0001' + schemaFingerprint(e.schema)).join('\u0002');
    let h = 2166136261 >>> 0;
    for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }

  const BRIDGE_SIG_RE = /--\s*simcore-schema:\s*([0-9a-z]+)/;

  /** 설치된 브리지가 현재 스키마로 구워진 것인지 (없으면 null) */
  function bridgeSchemaSig(char) {
    const t = (char?.triggerscript || []).find((x) => x.comment === LUA_BRIDGE_COMMENT);
    const code = t?.effect?.[0]?.code;
    const m = typeof code === 'string' ? code.match(BRIDGE_SIG_RE) : null;
    return m ? m[1] : null;
  }

  function bridgeIsStale(char, sch) {
    if (!hasLuaBridge(char) || !sch) return false;
    const got = bridgeSchemaSig(char);
    return got === null || got !== bridgeFingerprint(sch); // 서명 없는 구버전 브리지도 노후로 본다
  }

  function buildLuaBridgeCode(sch) {
    // 🔀 프로필 (v1.24.0) — sch 자리에 [{ name, schema }] 세트가 오면 판마다 템플릿을 굽고, 루아가 채팅 변수 sim_profile로 고른다.
    // 판 하나면 예전과 글자 하나 다르지 않은 코드 (설치된 브리지가 업데이트만으로 노후로 뜨지 않게).
    const set = Array.isArray(sch) ? sch : null;
    if (set && set.length === 1) sch = set[0].schema;
    const multi = !!set && set.length > 1;
    // 프롬프트 본문은 JS 빌더를 그대로 재사용하고, 현재값 자리만 ⟦cur:id⟧ 자리표시로 채워
    // 루아가 실행 시점에 채팅 변수(미러)로 치환한다 → 빌더 이원화로 인한 드리프트 방지
    const bake = (s) => {
      const fake = { vars: {}, meta: {} };
      for (const v of s.vars) fake.vars[v.id] = '⟦cur:' + v.id + '⟧';
      const ctxTurns = clampContextTurns(s.updater?.contextTurns);
      // 맥락 자리는 루아가 실행 시점에 채운다. 1턴이면 아예 자리를 만들지 않는다.
      // 자리표시자로 굽는 템플릿이라 mentions 필터를 끈다 — 켜 두면 '⟦NARR⟧'에 이름이 없어
      // 인물 호감도가 통째로 닫힌 채 루아에 박힌다. 브리지 모드는 거르지 않는 게 규약이다.
      const deltaT = engine.buildAuxPrompt(s, fake, '⟦NARR⟧', '⟦USER⟧', ctxTurns > 1 ? '⟦HIST⟧' : '',
        { allowAll: true });
      const setupT = engine.buildSetupPrompt(s, fake, '⟦NARR⟧');
      const ids = s.vars.map((v) => "'" + v.id + "'").join(', ');
      return { deltaT, setupT, ids, ctxTurns };
    };
    // 루아 글자열 — 이름 비교용이라 긴 글자열([==[ ]==])은 못 쓴다(끝에 줄바꿈이 붙는다)
    const luaQuote = (x) => '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    let head;
    if (multi) {
      const rows = set.map((e) => {
        const b = bake(e.schema);
        return '  { n = ' + luaQuote(e.name) + ', ctx = ' + b.ctxTurns + ', ids = { ' + b.ids + ' },\n'
          + '    d = ' + luaLongString(b.deltaT) + ',\n    s = ' + luaLongString(b.setupT) + ' },';
      });
      head = [
        '-- SimCore 루아 브리지 — 플러그인이 자동 생성/갱신 (직접 수정 금지)',
        '-- simcore-schema: ' + bridgeFingerprint(set),
        '-- 플러그인의 보조모델 호출이 차단된 환경에서 axLLM으로 대신 호출해',
        '-- 결과를 채팅 변수에 남긴다. 캐릭터의 LLA(low level access) 체크 필요.',
        '-- 🔀 프로필 ' + set.length + '판 — 채팅 변수 sim_profile로 판을 고른다 (없거나 모르는 이름이면 첫 줄 = 기본 판)',
        'local SIMCORE_P = {',
        ...rows,
        '}',
        "local SIMCORE_DELTA_T, SIMCORE_SETUP_T, SIMCORE_IDS, SIMCORE_CTX = '', '', {}, 1",
        'local function simcorePick(id)',
        "  local p = getChatVar(id, 'sim_profile')",
        '  local e = SIMCORE_P[1]',
        '  for _, x in ipairs(SIMCORE_P) do',
        '    if x.n == p then e = x end',
        '  end',
        '  SIMCORE_DELTA_T, SIMCORE_SETUP_T, SIMCORE_IDS, SIMCORE_CTX = e.d, e.s, e.ids, e.ctx',
        'end',
        '',
      ];
    } else {
      const b = bake(sch);
      head = [
        '-- SimCore 루아 브리지 — 플러그인이 자동 생성/갱신 (직접 수정 금지)',
        '-- simcore-schema: ' + schemaFingerprint(sch),
        '-- 플러그인의 보조모델 호출이 차단된 환경에서 axLLM으로 대신 호출해',
        '-- 결과를 채팅 변수에 남긴다. 캐릭터의 LLA(low level access) 체크 필요.',
        'local SIMCORE_DELTA_T = ' + luaLongString(b.deltaT),
        'local SIMCORE_SETUP_T = ' + luaLongString(b.setupT),
        'local SIMCORE_IDS = { ' + b.ids + ' }',
        'local SIMCORE_CTX = ' + b.ctxTurns + '  -- 보조모델에 함께 보낼 최근 대화 턴 수',
        '',
      ];
    }
    return [
      ...head,
      'local function simcoreFill(id, tpl)',
      '  for _, vid in ipairs(SIMCORE_IDS) do',
      "    local val = getChatVar(id, vid)",
      "    if val == nil or val == 'null' then val = '?' end",
      '    tpl = string.gsub(tpl, \'"⟦cur:\' .. vid .. \'⟧"\', function() return val end)',
      '  end',
      '  return tpl',
      'end',
      '',
      'onOutput = async(function(id)',
      "  if getChatVar(id, 'simcore_bridge') ~= 'on' then return end",
      ...(multi ? ['  simcorePick(id)'] : []),
      "  local expect = getChatVar(id, 'simcore_expect')",
      '  local tpl = SIMCORE_DELTA_T',
      "  if expect == 'setup' then tpl = SIMCORE_SETUP_T end",
      "  local narr, user, hist = '', '', ''",
      '  local m = getChat(id, -1)',
      '  if m ~= nil and m.data ~= nil then narr = m.data end',
      '  local uidx = nil',
      '  for i = 2, 8 do',
      '    local mm = getChat(id, -i)',
      '    if mm == nil then break end',
      "    if mm.role == 'user' then user = mm.data or ''; uidx = i; break end",
      '  end',
      '  if uidx ~= nil and SIMCORE_CTX > 1 then',
      '    local parts = {}',
      '    for i = uidx + (SIMCORE_CTX - 1) * 2, uidx + 1, -1 do',
      '      local mm = getChat(id, -i)',
      '      if mm ~= nil and mm.data ~= nil and mm.data ~= \'\' then',
      "        local who = '상대: '",
      "        if mm.role == 'user' then who = '유저: ' end",
      "        parts[#parts + 1] = who .. string.gsub(mm.data, '⟦simcore:%d+⟧', '')",
      '      end',
      '    end',
      "    if #parts > 0 then hist = '[앞선 대화 흐름 — 참고용]\\n' .. table.concat(parts, '\\n') end",
      '  end',
      "  narr = string.gsub(narr, '⟦simcore:%d+⟧', '')",
      // 잘려 저장된 꼬리(`⟦simcore:` · `⟦simcore:12`)도 지운다 — 보조에게 새면 안 된다 (v1.9.27)
      "  narr = string.gsub(narr, '⟦simcore:%d*$', '')",
      '  local prompt = simcoreFill(id, tpl)',
      "  prompt = string.gsub(prompt, '⟦NARR⟧', function() return narr end)",
      "  prompt = string.gsub(prompt, '⟦USER⟧', function() return user end)",
      "  prompt = string.gsub(prompt, '⟦HIST⟧', function() return hist end)",
      '  local okc, res = pcall(function()',
      "    return axLLM(id, { { role = 'system', content = prompt },",
      "                        { role = 'user', content = '" + AUX_NUDGE + "' } })",
      '  end)',
      "  local seq = tonumber(getChatVar(id, 'simcore_aux_seq')) or 0",
      '  if okc and res ~= nil and res.success then',
      "    setChatVar(id, 'simcore_aux_result', res.result)",
      "    setChatVar(id, 'simcore_aux_err', '')",
      '  else',
      "    local msg = 'axLLM 실패'",
      '    if not okc then msg = tostring(res) elseif res ~= nil then msg = tostring(res.result) end',
      "    setChatVar(id, 'simcore_aux_result', '')",
      "    setChatVar(id, 'simcore_aux_err', msg)",
      '  end',
      "  setChatVar(id, 'simcore_aux_seq', tostring(seq + 1))",
      'end)',
    ].join('\n');
  }

  function installLuaBridgeOn(char, sch) {
    const code = buildLuaBridgeCode(sch);
    char.triggerscript = char.triggerscript || [];
    const existing = char.triggerscript.find((t) => t.comment === LUA_BRIDGE_COMMENT);
    if (existing) existing.effect = [{ type: 'triggerlua', code }];
    else char.triggerscript.push({
      comment: LUA_BRIDGE_COMMENT, type: 'output', conditions: [],
      effect: [{ type: 'triggerlua', code }], lowLevelAccess: true,
    });
    char.lowLevelAccess = true; // [live-test] 프로그램적 설정이 UI 체크와 동일하게 먹는지 확인
  }

  function hasLuaBridge(char) {
    return (char?.triggerscript || []).some((t) => t.comment === LUA_BRIDGE_COMMENT);
  }

  // 전송 직전에 브리지 제어 변수 기록 — 루아 onOutput은 이 값을 보고 동작 여부/모드를 정한다
  async function writeBridgeControl(t) {
    try {
      const mode = await resolveAuxMode(), { sess, chaIdx, chatIdx } = t;
      const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      if (!chat || !isChatOf(sess, chat)) return;
      t.seq = chat.scriptstate?.['$simcore_aux_seq'] ?? null;   // 루아 결과의 번호 — 확정 시점에 읽으면 빠른 보조가 이미 올려 둔 뒤다 (v1.14.10)
      chat.scriptstate = chat.scriptstate || {};
      chat.scriptstate['$simcore_bridge'] = mode === 'lua' ? 'on' : 'off';
      chat.scriptstate['$simcore_expect'] =
        engine.isSetupPending(sess.schema, sess.current) ? 'setup' : 'delta';
      // 🔀 프로필 (v1.24.0) — 루아가 판을 고르는 열쇠. 미러보다 먼저 확실히 (기본 판 = 빈 글자)
      if (sess.profile !== null) chat.scriptstate['$' + PROFILE_KEY] = sess.profile;
      await Risuai.setChatToIndex(chaIdx, chatIdx, chat);
    } catch (e) {
      console.log('[simcore] 브리지 제어 기록 실패:', e.message);
    }
  }

  // 루아 브리지 결과 폴링 → 상태 소급 적용 (지연 호출과 같은 멱등 규약: out 스냅샷 덮어쓰기)
  let luaPollTimer = null;
  let luaPoll = null;   // 지금 기다리는 것 { t, outIndex }
  function pollLuaBridge(t, outIndex, isSetup, baseSeq) {
    if (luaPollTimer) clearInterval(luaPollTimer);
    // 다른 채팅에서 새 턴이 끝나 앞 채팅의 결과를 더는 안 기다린다 (v1.59.0) — 말없이 사라지지 않게 표식을 남긴다
    if (luaPollTimer && luaPoll && !sameChat(luaPoll.t.sess, t.sess)) markMiss(luaPoll.t, luaPoll.outIndex, { kind: 'bridge' }).catch(() => {});
    luaPoll = { t, outIndex };
    let tries = 0;
    lastAux = { status: '루아 브리지 응답 대기 중...', raw: '', applied: 0 };
    luaPollTimer = setInterval(async () => {
      tries++;
      try {
        // 부른 채팅을 본다 (v1.14.6) — 전엔 매 틱 "현재 채팅"을 읽어 전환하면 다른 채팅의 묵은 결과를 적용했다
        const chat = await turnSpot(t);
        const ss = chat?.scriptstate || {};
        const seq = ss['$simcore_aux_seq'] ?? null;
        if (chat && seq !== baseSeq) {
          clearInterval(luaPollTimer); luaPollTimer = null;
          const text = ss['$simcore_aux_result'] || '';
          const err = ss['$simcore_aux_err'] || '';
          if (!text) {
            lastAux = { status: `루아 브리지 호출 실패: ${err || '빈 응답'} — 캐릭터의 LLA 체크 확인`, raw: String(err).slice(0, 200), applied: 0 };
            await markMiss(t, outIndex, { kind: 'bridge' });
            return;
          }
          const sess = await landOn(t, outIndex);   // 다른 채팅을 보고 있어도 부른 채팅의 저장본에 (v1.59.0)
          if (!sess) { console.log('[simcore] 브리지 결과 폐기 — 다음 턴이 진행됨'); return; }
          if (isSetup) {
            const r = await sess.onSetupOutput(outIndex, text);
            if (sess === session) lastChangeLog = r.changeLog;
            lastAux = { status: '루아 브리지 최초설정 적용', raw: text.slice(0, 200), applied: r.changeLog.length };
          } else {
            const parsed = engine.parseAuxResponse(text);
            if (!parsed) {
              lastAux = { status: '루아 브리지 응답 JSON 파싱 실패', raw: text.slice(0, 200), applied: 0 };
              await markMiss(t, outIndex, { kind: 'bridge' });
              return;
            }
            const amended = engine.applyChangesToState(sess.schema, sess.current, parsed.changes, parsed.reasons, null, parsed.suggest, parsed.conflicts, parsed.detected,
              { clock: parsed.clock, dayPassed: parsed.dayPassed }); // 브리지 프롬프트는 시각을 안 묻지만, 와 있으면 정규 경로와 같게 (v1.19.0)
            sess.current = amended.state;
            await sess.store.save('out', outIndex, amended.state);
            if (sess === session) lastChangeLog = [...lastChangeLog, ...amended.changeLog];
            lastAux = { status: '루아 브리지 델타 적용' + (parsed.truncated ? ' · ⚠ 응답이 잘려 완성된 항목만' : '') + (amended.rejected?.length ? ` · ⛔ 거부 ${amended.rejected.length}건: ${amended.rejected.slice(0, 4).map((x) => `${x.id}(${x.why})`).join(', ')}` : ''), raw: text.slice(0, 200), applied: amended.changeLog.length };
            console.log('[simcore] 루아 브리지 적용:', amended.changeLog.length + '건',
              amended.changeLog.map((c) => c.id).join(', ') || '(없음)');
          }
          await landed(t, sess, outIndex);
        } else if (tries >= 25) {
          clearInterval(luaPollTimer); luaPollTimer = null;
          lastAux.status = '루아 브리지 응답 없음 (30초) — 캐릭터에 브리지가 설치됐는지, LLA(low level access) 체크가 켜졌는지 확인';
          await markMiss(t, outIndex, { kind: 'bridge' });
        }
      } catch (e) {
        console.log('[simcore] 브리지 폴링 오류:', e.message);
      }
    }, 1200);
  }

  // ── 스키마 로드 ───────────────────────────────────────────
  let session = null;
  let schema = null;
  let lastChangeLog = [];
  // ── 과거 상태창 캐시 (v1.0 #1) — 과거 마커를 그 시점(out:N) 상태로 그린다 ──
  // v0.11부터 주석으로만 남아 있던 원래 의도의 이행: out 저장을 가로채 램에 같이 얹고(loadForCurrentChar에서 배선),
  // 옛 채팅 로드 시엔 배경 프리페치. 캐시에 없으면 display 훅이 그 스냅샷을 기다려 그린다 (v1.27.1 — 리수는 display 훅을
  // 기다려 준다. 전엔 "훅이 동기"라 믿고 지금 값으로 임시로 그렸는데, 리수가 다시 그릴 때까지 그 값이 남았다).
  // 스냅샷이 아예 없으면(keepN 밖 옛 메시지) 현재 상태 폴백.
  let histStates = new Map();       // outIndex(Number) → 그 시점 상태 (조작 유령 제거본)
  let cacheOf = null;               // 그 캐시가 어느 채팅의 것인가 — 저장 접두 (v1.59.0). 다른 채팅을 보는 동안에도 앞 채팅의 응답 처리가 저장한다
  // VN 무대 (v1.29.0) — 구현은 'VN 표시' · 'VN 전체화면' 절. 최초 로드가 vnFsOff를 부르므로 선언은 여기 (TDZ)
  let vnFs = null;                  // 전체화면이 켜져 있으면 { n, pin, comp, hidden, center, … }
  let vnCache = null;               // 채팅별 기억 — vnMem()
  const histPending = new Map();    // outIndex → 적재 약속 (v1.27.1 — display 훅이 기다릴 수 있게. 끝나도 남겨 둬 없는 스냅샷을 렌더마다 다시 묻지 않는다)
  const HIST_CAP = 80;              // SnapshotStore keepN(60)보다 넉넉히
  function histPut(idx, st) {
    try {
      // 🔀 그 시점의 판으로 정합 (v1.24.0) — 지금 판으로 하면 판마다 다른 상한에 옛 값이 깎인다 (마법사 체력 최대 80 → 기본 판 시절 90이 80으로)
      const s = engine.reconcileState(schemaForState(st), JSON.parse(JSON.stringify(st)));
      // 과거 상태창에서 눌리면 안 되는 것 — 갈림길·제안은 좌표 히트테스트로 **현재** 세션을 조작한다
      s.meta.pendingChoice = null;
      s.meta.suggestions = [];
      histStates.set(Number(idx), s);
    } catch { return; }
    if (histStates.size > HIST_CAP) histStates.delete(Math.min(...histStates.keys()));
  }
  function histFetch(idx) {
    if (!session || histStates.has(idx)) return Promise.resolve();
    if (histPending.has(idx)) return histPending.get(idx);
    // 읽는 사이 채팅이 바뀌면(로드가 캐시를 새로 만든다) 옛 채팅의 스냅샷을 새 캐시에 넣지 않는다 (v1.27.1)
    const sess = session, cache = histStates;
    const p = (async () => {
      try {
        const st = await sess.store.load('out', idx);
        if (st && cache === histStates) histPut(idx, st);
      } catch (e) { console.log('[simcore] 과거 스냅샷 적재 실패:', idx, e.message); }
    })();
    histPending.set(idx, p);
    return p;
  }
  async function histPrefetch() {
    if (!session) return;
    try {
      const prefix = session.store.p + ':out:';
      const keys = (await session.store.b.keys()).filter((k) => k.startsWith(prefix));
      for (const k of keys) {
        const idx = parseInt(k.slice(prefix.length), 10);
        if (isFinite(idx)) await histFetch(idx);
      }
    } catch (e) { console.log('[simcore] 과거 스냅샷 프리페치 실패:', e.message); }
  }
  // ── 장기기억 요약에 이야기 속 시각 (v1.18.3) ───────────────
  // 요약기(HypaV3·HypaPlus·HypaMinus)는 채팅 원문을 'memory' 요청으로 보낸다. 원문엔 날짜가 없어 요약본의 "시간:"이 "미정"이 되거나
  // 지어낸 날짜가 됐다. 그 요청에서만 ⟦simcore:N⟧을 그 응답의 시각으로 바꾼다 — 시작 = pre:N-1(그 턴 전송 직전), 끝 = out:N.
  // 서식은 봇의 날짜 표기와 무관하게 고정(요약 플러그인 서식이 YYYY-MM-DD HH:mm을 요구한다). 스냅샷이 없으면 도장 없이 지운다.
  function storyStamp(cfg, startEpoch, endEpoch) {
    // 시계를 안 보이는 봇(expose에 clock·hour·minute 없음 — 하루 단위로 넘기는 영지물 등)은 날짜만. 그 봇의 시계는 하루 종일
    // 시작 시각(08:00)에 서 있어 밤 장면에도 08:00이 찍힌다 — 봇이 안 세는 시각을 넘기면 그게 지어낸 시각이다 (베리디아 실측)
    const clock = timeMod.clockExposed(cfg);
    const unit = clock ? 1 : timeMod.MIN_PER_DAY;
    const at = (e) => {
      const c = timeMod.calendarOf(e, cfg.calendar);
      const hm = clock ? ' ' + timeMod.formatClock('HH:mm', c) : '';
      return { ymd: timeMod.formatDate('YYYY-MM-DD', c), md: timeMod.formatDate('MM-DD', c), y: c.y, hm };
    };
    const b = at(endEpoch);
    // 앞으로 안 갔으면(같은 시각·같은 날·⏪ 되감기) 끝 하나 — 뒤로 가는 범위는 요약 서식에 없다
    if (startEpoch == null || Math.floor(startEpoch / unit) >= Math.floor(endEpoch / unit)) return `[Story time: ${b.ymd}${b.hm}]`;
    const a = at(startEpoch);
    const tail = a.ymd === b.ymd ? b.hm.trim() : a.y === b.y ? `${b.md}${b.hm}` : `${b.ymd}${b.hm}`;
    return `[Story time: ${a.ymd}${a.hm} → ${tail}]`;
  }
  async function snapshotEpoch(phase, idx) {
    if (!session || !(idx >= 0)) return null;
    let st = phase === 'out' ? histStates.get(idx) : null;
    if (!st) { try { st = await session.store.load(phase, idx); } catch { st = null; } }
    const e = st?.vars?.[timeMod.EPOCH_KEY];
    return typeof e === 'number' && isFinite(e) ? e : null;
  }
  /** 'memory' 요청의 마커를 시각 도장으로 바꾸고, 못 바꾼 것은 지운다. 반환: 바꾼 수 */
  async function stampMemoryRequest(messages) {
    const cfg = session && schema ? timeMod.timeConfig(schema) : null;
    const stamps = new Map();
    let n = 0;
    for (const m of messages ?? []) {
      if (!m || typeof m.content !== 'string') continue;
      if (cfg) {
        for (const [, k] of m.content.matchAll(MARKER_RE)) {
          const idx = Number(k);
          if (stamps.has(idx)) continue;
          const end = await snapshotEpoch('out', idx);
          stamps.set(idx, end == null ? null : storyStamp(cfg, await snapshotEpoch('pre', idx - 1), end));
        }
      }
      // 요약 요청은 여러 메시지를 한 통으로 잇는다 — 가운데 마커를 그냥 지우면 앞뒤 빈 줄이 겹치고,
      // 잘린 꼬리(`⟦simcore:` · `⟦simcore:12`)는 끝이 아니라 가운데에 있어 공통 제거(끝 고정)에 안 걸린다
      m.content = m.content
        .replace(/(\n*)⟦simcore:(\d+)⟧/g, (all, nl, k) => {
          const s = stamps.get(Number(k));
          if (!s) return '';
          n++;
          return nl + s;
        })
        .replace(/\n*⟦simcore:\d*(?![\d⟧])/g, '');
    }
    return n;
  }
  let charKey = null;
  // 막간(v1.5.0)이 걷어낼 페르소나 원문 캐시 — db 접근이 느려 한 번만 읽는다.
  // ⚠ 선언은 여기(상태 선언부)에 둘 것: loadForCurrentChar가 부팅 중 먼저 불리므로
  //   쓰는 자리 옆에 let으로 두면 TDZ ReferenceError가 난다 (v1.0.7 스코프 사고와 같은 유형).
  let personaCache = null;   // { text } | null(미조회)
  let currentChaId = null; // 현재 선택된 캐릭터 식별자 (편집기 오염 방지용 — 스키마 유무와 무관하게 항상 갱신)
  // **보고 있는 채팅의** 턴이 도는 중(beforeRequest ~ output) — 그동안의 조작은 응답 처리가 덮으므로 막는다.
  // 생성이 취소되면 output이 안 오므로, 시각을 같이 남겨 오래되면 스스로 풀리게 한다.
  let turnBusy = false;
  // 전송 하나의 묶음 (v1.59.0) — 보낼 때 세션(스키마 포함) · 채팅 · 응답이 앉을 자리를 한 번 잡아, 그 응답이 끝날 때까지 이것만 쓴다. 전엔 응답이 올 때
  // "지금 채팅"을 다시 물어서, 답을 기다리며 다른 채팅을 보면 그 채팅에 적히거나 통째로 버려졌다. 이게 있어 턴 중에도 보이는 채팅의 세션으로 갈아 끼울 수 있다.
  // { sess, chaId, chaIdx, chatIdx, no(전송 번호), out(응답 자리), askId(보낸 글의 id), top(그때 남아 있던 마커의 가장 큰 번호), seq, packNames, seen(출력 훅이 왔다), stream, msgId, head, loose, done }
  let turn = null;
  let turnNo = 0;                  // 유저 글 · 전송마다 +1 — 뒤에서 돌던 [다시 반영]이 그사이 다음 말이 나갔는지 안다
  let working = 0;                 // 응답 처리 · 다시 반영이 도는 수 — 보조가 오래 걸려도 그동안은 2분 셈을 멈춘다
  const newest = new Map();        // 채팅(저장 접두) → 그 채팅의 마지막 전송 번호(turn.no) — 늦게 온 결과가 그 위에 다음 턴이 시작됐는지 안다
  let typed = null, left = null;   // 방금 글을 쓴 채팅 · 막 떠나온 채팅 — 프롬프트를 짜는 사이 옮겨 갔을 때 요청의 주인을 찾는다
  // 세션을 세운 자리 '캐릭터:채팅' · 마지막으로 본 자리 (v1.27.1). 로드마다 여기 적는다 (v1.59.0 — 전엔 전환 감지만 적어서, 전송 · 패널이 읽은 자리를 몰랐다)
  let viewSig = null, lastSwitchSig = null, loadSig = null;
  // 화면이 알려 주는 낌새 (v1.59.0) — 마커 번호 → 마지막으로 그린 글 · 마지막 응답을 그린 때 · 조금 뒤에 볼 타이머 (oddDraw)
  let drawn = new Map(), drawnAt = 0, hunch = null;
  const beyond = new Set();        // 마지막 응답보다 뒤인데 채팅을 확인해 보니 우리 것이 아니던 번호 — 그려질 때마다 또 읽지 않는다
  let away = false;                // 같은 자리에 다른 채팅이 왔는데 아직 못 섰다
  let unsure = true, calmUntil = 0;   // 채팅을 확인한 뒤에 뜻밖에 다시 그려졌다(다른 채팅이 왔을 수 있다) · 이때까지 그려지는 것은 막 읽었거나 턴이 끝나서다
  const onScreen = new Set();      // 이 채팅에서 그린 창의 번호 — 되서면 끝의 것들을 고쳐 쓴다
  let popped = null;               // 리롤이 떼어 낸 응답 { p: 채팅(저장 접두), spot: 그 스냅샷 자리 } — 실패하면 리수가 되돌리므로 새 답이 설 때까지 스냅샷을 남긴다 (v1.59.0)
  let swiped = false;              // 마지막 응답이 상태를 읽은 글과 다른 글로 넘어가 있다 (‹ ›, v1.59.0)
  let modulePackState = { merged: [], warnings: [], moduleAssetNames: [], scanned: false };   // 모듈 팩 스캔 결과 (v0.90). 첫 로드가 쓰므로 여기 있어야 한다 (v1.59.0) — 스캔 함수 옆에 있을 때는 새로고침 직후의 스캔이 늘 던져, 다음 전송까지 모듈의 그림이 없었다
  let nonTurnRequest = false;   // (v1.14.10) 마지막 메시지가 user가 아닌 'model' 요청(루아 LLM()·이어쓰기·미리보기) — 턴이 아니다. output도 건드리지 않는다
  let placeholderRetry = false; // (v1.14.10) 포켓리스가 채팅 본문을 아직 안 채운 자리(_placeholder)를 잡았다 — 다음 전환 틱에 다시 읽는다
  let lastPromptBlock = null;   // (v1.14.10) 리수가 같은 요청을 재시도하면 replacer가 또 돌아 상태 블록이 두세 벌 붙던 것 — 지난 블록은 걷어낸다
  let loadingPromise = null;    // (v1.14.10) 로드가 겹치면 반쯤 만든 세션이 노출되던 것 — 하나로 묶는다
  // 현재 상태 저장 (v1.14.7) — 턴 사이 조작(토글·패널·상점·의뢰·프리셋·명령)은 out:lastOutIndex에, char 메시지가 아직 없으면
  // 첫 전송 전 슬롯(boot:0)에. 전엔 앵커가 -1이면 전부 건너뛰어 새 채팅·빈 채팅의 조작이 재로드에서 증발했다
  async function persistCurrent() {
    if (!session || !session.current) return;
    if (lastOutIndex >= 0) await session.store.save('out', lastOutIndex, session.current);
    else await session.store.save('boot', 0, session.current);
  }
  // 생성 중 조작 금지 문구 (v1.14.6) — 턴 진행 중의 패널·버튼 조작은 응답 처리가 send 스냅샷에서 다시 계산해 사라지고,
  // 직전 out 스냅샷(lastOutIndex)까지 전송 단계 상태로 덮어 리롤 프롬프트에서 [이벤트]·액션 줄이 빠졌다 (점검 영역 2·3)
  const TURN_BUSY_MSG = '⚠ 턴이 진행 중이에요 — 응답이 끝난 뒤 다시 해 주세요 (응답이 오지 않고 끝났다면 새 글을 하나 보내면 풀려요)';
  let turnBusyAt = 0;
  // 마지막 out 스냅샷 인덱스 = 패널 쓰기의 저장 앵커. ⚠ 최초 loadForCurrentChar()가
  // v1.0.4부터 이 값을 쓰므로 선언이 그보다 앞에 있어야 한다 (TDZ — utilBtn류와 같은 사연).
  let lastOutIndex = -1;
  let auxRedo = null;           // [🔄 다시 반영]이 도는 중이면 { n, sess, landing(결과를 적는 중이면 그 약속) } (v1.58.0)
  let auxRedoNote = null;       // 끝난 뒤 입력창 위에 잠깐 적는 한 줄
  let auxRedoTimer = null;
  let startDrawn = 0;   // display 훅이 인사말 밑 상태창을 그려 준 때 (v1.49.1)
  let viewLen = -1, greetings = [];   // 지금 채팅의 메시지 수 · 이 카드의 인사말 조각 (v1.49.0 첫 화면)
  let greetNone = false, greetAt = -1, greetRead = 0;   // 지금 인사말이 비었나 · 몇 번째 인사말인가(-1 = 첫 메시지) · 카드에서 다시 읽은 때 (v1.78.2)
  let panelStatus = { state: 'init', charName: null, report: null }; // 패널 표시용
  let panelWarnOpen = false; // 상태칸 경고 접기 상태 — renderPanel이 매 턴 다시 그려도 유지 (v1.9.10)
  // 사이드바(우상단) 유틸 버튼 상태 (구현은 아래 '사이드바 = 게임 패널 launcher' 절).
  // v0.55: 액션별 플로팅 버튼을 없애고 이 자리를 게임 UI(편성표 등) 여는 버튼에 내줬다 —
  // 액션 토글은 상태창 범례 클릭(v0.42)·조작줄·/액션 명령이 담당한다.
  const UTIL_BTN_PREFIX = 'simcore:util:';
  let utilBtnIds = new Set(); // 현재 등록돼 있는 버튼 id
  let utilBtnSig = null;      // 마지막으로 반영한 버튼 사양 서명 (불필요한 재등록 방지)
  // 게임 패널(#sc-game) 상태 — 구현은 아래 '게임 패널' 절. 최초 loadForCurrentChar()가
  // syncControls()를 부르므로 여기(실행 지점보다 앞)에 있어야 TDZ를 피한다.
  let gameBuilt = false;
  let gameVisible = false;
  let gameKind = null;      // 'party' | 'calendar' — 게임 패널 종류 (다음 패널도 이 통로로)
  let gameNotice = null;    // 마지막 조작 결과 한 줄 (거부 이유 등)
  let gameOpenSlot = null;  // 후보 목록이 펼쳐진 슬롯 var (아코디언 — 한 번에 하나)
  let gameOpenTab = null;   // 열려 있는 편성 탭 id (v0.56 — 함대/수복/제작)
  let gameTabSearch = '';   // nav='select'의 탭 검색어 (v0.58.1 — 인물 많은 봇)
  let gameCalYm = null;     // 달력이 보고 있는 달 {year, month} (v0.61 — null이면 오늘이 든 달)
  let gameCalSel = null;    // 달력에서 선택한 날 dom (하단 상세·일정 등록 칸이 열리는 날)
  let gameCalMode = 'month'; // 달 · 한 해 (v1.65.0)
  let gameCalDraft = '';    // 그날 칸에 쓰던 일정 (v1.58.1) — 턴이 끝나며 판을 다시 그려도 남는다
  // 커뮤니티 보드 패널 (v0.95) — 목록/읽기/쓰기 3면 상태 머신
  let boardView = { mode: 'list', postId: null, cat: null, draft: {} };  // mode: 'list' | 'read' | 'write', cat: 카테고리 필터(null=전체), draft: 쓰던 글 · 댓글 (v1.58.1)
  let boardDelArm = null;    // 두 번 누르기 확인 — 삭제 무장된 글 id (v1.7.2)
  let boardWipeArm = false;  // 두 번 누르기 확인 — 게시판 비우기
  let boardBusy = false;                            // 보드 전용 보조 호출 진행 중 (이중 클릭 방지)
  // 상점 패널 (v0.96) — 카테고리 탭 + 매입(판매) 탭
  let shopView = { shopId: null, cat: null, exchQty: '' };  // shopId: 다중 상점 대상(null=단수/첫) · cat: 카테고리 | '__sell' | '__exch'
  let shopBusy = false;
  // 메신저 패널 (v1.2.0) — 방 목록/방 안/방 만들기 3면 상태 머신
  let msgrView = { mode: 'list', roomId: null, kind: 'dm', picked: [], gname: '', drafts: {} };   // drafts: 방마다 쓰다 만 톡 (v1.41.0 톡방 앱)
  let questView = { tab: 'offers' };                // 의뢰판 (v1.7.9): 'offers' 게시 | 'mine' 수주 중
  let mapBgShown = { sheet: null, url: null, ask: null };   // 지도 뒤에 지금 깔린 장소 배경 (v1.34.0)
  let mapUi = { cat: null, sel: null, sheet: null }; // 지도 (v1.23.0): 분류 거르기 · 고른 장소 열쇠 · 구경 중인 장(v1.26.0, null = 지금 여기를 따라간다)
  let scheduleView = { confirm: false, day: null };  // 주간 일정 (v1.28.0): ⏩ 빨리 가기 경고 상자가 열렸나 · 펼친 요일 칸 '사람:요일' (v1.78.0)
  let questBusy = false;
  let achBorn = null;   // 업적 (v1.63.0): 방금 온 답 { p: 채팅의 저장소, n } — 그 글에서만 뜬다. 채팅을 떠나거나 새로 고치면 지난 것이 또 터지지 않게 비운다. ⚠ 첫 로드가 읽으니 여기 있어야 한다
  let achUi = { group: null, list: false, pick: null, fresh: [] }, achBook = { cha: null, map: {} }, achQueue = [], achRun = null;   // 업적 앱에서 고른 것 · 다른 채팅 기록 · 패널 위에 띄울 차례
  let arcUi = { s: null, view: null, host: null, pick: null, note: '', rival: '', fit: '', done: null, round: 0, timer: 0, sig: '' };   // 놀이판 (v1.79.0): 벌어진 판과 그 상자 · 고른 상대와 함대 · 아직 못 적은 결과 · 판을 벌인 때의 지문
  let gazUi = { s: null, no: null, note: '', opened: null }, gazBusy = false;   // 주간 신문 (v1.74.0): 고른 호 · 한 줄 알림 · 새 호를 처음 편 때 · 원고 받는 중
  let castUi = { body: '', name: null, amount: 0, note: null }, castBusy = false, castSending = false, castDrip = null;   // 라이브 방송 (v1.42.0): 쓰다 만 말 · 채팅 받는 중 · 보내는 중 · 갱신한 채팅을 풀어 놓기 시작한 때 { s: 그 채팅, from, t }
  let msgrBusy = false;                             // 메신저 전용 보조 호출 진행 중
  let msgrBusyRoom = null;                          // 그 답장을 기다리는 방 (v1.41.0)
  let startPresetId = null;  // 이 캐릭터에 저장된 새 시작 프리셋 (v0.85.2 — 새 채팅마다 자동 적용)
  let startPresetKey = null; // 그 저장 키 (sim:start-preset:<캐릭터>)

  // ── CSS 한 번만 싣기 (v1.61.0, 확장층 — docs/design-권한-단계.md) ── 카드의 배경 임베딩에 표시(⚙simcore:css)가 있는 봇만.
  // 리수는 배경을 그릴 때도 display 훅을 부른다 — 그때 거기에 CSS를 채우고, 채운 것과 같은 CSS를 쓰는 **지난 답**만 CSS 없이 그린다.
  // 지금 답은 늘 제 CSS를 갖는다: 리수가 화면을 통째로 다시 그리면 배경이 잠깐 비는데, 그사이 모든 상태창이 맨몸이 되지 않게.
  // 배경을 안 그리는 리수이거나 훅이 안 오면 그냥 지금까지처럼 답마다 싣는다.
  const cssOnce = { on: false, cha: null, key: null, text: null, ever: false, dead: false, wait: null, go: null };
  const onceMem = new WeakMap();
  const onceOf = (sch) => { let t = onceMem.get(sch); if (t === undefined) onceMem.set(sch, t = onceStyles(sch)); return t; };
  const cssShared = (sch) => cssOnce.on && !!sch && cssOnce.text !== null && cssOnce.text === onceOf(sch);
  /** 카드를 읽을 때마다 — 표시가 있나. 다른 카드로 옮겼으면 앞 카드의 배경은 없다 */
  function cssAim(char) {
    const cha = char ? String(char.chaId ?? char.name) : null, key = `${cha}:${char?.chatPage}`;
    cssOnce.on = hasCssSlot(char?.backgroundHTML);
    if (cha !== cssOnce.cha) cssOnce.text = null;
    if (key !== cssOnce.key) cssOnce.dead = !cssOnce.ever && cssOnce.dead;
    Object.assign(cssOnce, { cha, key });
  }
  /** 지난 답을 그리기 전에 배경이 먼저 채워지길 잠깐 기다린다 — 채팅을 열면 둘이 같이 그려진다. 안 오면 이 화면에서는 더 안 기다린다 */
  function cssWait() {
    if (!cssOnce.on || cssOnce.dead || !schema || cssShared(schema)) return null;
    return cssOnce.wait ??= capWait(new Promise((r) => { cssOnce.go = r; }), 500).then(() => { cssOnce.wait = cssOnce.go = null; if (!cssShared(schema)) cssOnce.dead = true; });
  }
  /** 켜고 끈다 — 카드의 배경 임베딩에 표시 한 줄만 더하거나 뺀다. 원래 글은 그대로다 */
  async function cssOnceSet(on) {
    if (turnLocked()) return { ok: false, msg: TURN_BUSY_MSG };
    const char = await Risuai.getCharacter();
    if (!char) return { ok: false, msg: '캐릭터가 선택되지 않음' };
    if (!await canWrite()) return { ok: false, msg: WRITE_OFF_MSG };
    const was = String(char.backgroundHTML ?? ''), now = on ? addCssSlot(was) : dropCssSlot(was);
    if (now !== was) { char.backgroundHTML = now; await Risuai.setCharacter(char); }
    let back = null;
    for (let i = 0; i < 4 && !(back && hasCssSlot(back.backgroundHTML) === on); i++) { if (i) await new Promise((r) => setTimeout(r, 350)); back = await Risuai.getCharacter(); }   // 되읽기가 늦을 수 있다 (v0.85.1)
    if (!back || hasCssSlot(back.backgroundHTML) !== on) return { ok: false, msg: '리수가 [백그라운드 임베딩] 칸을 받아 주지 않았어요 — 지금까지처럼 답마다 싣습니다' };
    cssAim(back);
    if (!on) cssOnce.text = null;
    return { ok: true, msg: on ? '✓ 켰어요 — 이 채팅을 나갔다가 다시 들어오면 적용돼요. 카드를 내보내면 받는 사람에게도 켜진 채로 가요' : '✓ 껐어요 — 이 채팅을 나갔다가 다시 들어오면 답마다 싣습니다' };
  }
  globalThis.__simcoreCssOnce = { set: cssOnceSet, state: () => ({ ...cssOnce, shared: cssShared(schema) }) };   // 시험용
  /** [편집 작업공간 → 캐릭터 설치 관리]의 줄 */
  function renderCssOnce(note = null) {
    const div = document.getElementById('sc-cssonce');
    if (!div) return;
    if (!schema) { div.style.display = 'none'; return; }
    const on = cssOnce.on, kb = Math.max(1, Math.round(onceSaving(schema) / 1024));
    div.style.display = '';
    div.innerHTML = `<span class="muted"><b>모양(CSS) 한 번만 싣기 — ${on ? '켜짐' : '꺼짐'}</b><br>${on
      ? (cssShared(schema) ? `지난 답마다 약 ${kb}KB를 덜 실어요.` : cssOnce.dead ? '⚠ 이 리수가 카드의 배경을 그리지 않아 지금까지처럼 답마다 싣고 있어요. 이 채팅을 나갔다가 다시 들어와도 그대로면 끄셔도 돼요.' : note?.ok ? '' : '이 채팅을 나갔다가 다시 들어오면 적용돼요.')
      : `지금은 답마다 상태창${vnMod.vnConfig(schema) ? '과 VN 무대' : ''}의 모양이 약 ${kb}KB씩 붙어요. 켜면 한 번만 실어서 긴 채팅이 가벼워져요. 캐릭터 설정 → 스크립트(&lt;/&gt;) 탭의 [백그라운드 임베딩] 칸에 표시 한 줄을 적고, 그 칸의 원래 글은 그대로 둬요.`}${note ? `${on && note.ok && !cssShared(schema) && !cssOnce.dead ? '' : '<br>'}<span class="${note.ok ? 'status-ok' : 'status-bad'}">${escapeText(note.msg)}</span>` : ''}</span>`
      + `<button type="button" data-cssonce="${on ? 0 : 1}">${on ? '끄기' : '켜기'}</button>`;
    div.querySelector('button').onclick = async (ev) => {
      ev.target.disabled = true;
      let r;
      try { r = await cssOnceSet(!on); } catch (e) { r = { ok: false, msg: '실패: ' + e.message }; }
      renderCssOnce(r);
    };
  }
  /** 배경이 그려진다 — 표시 자리에 지금 판의 CSS를 채운다 */
  async function cssServe(content) {
    await capWait(syncToView(), VIEW_SYNC_CAP_MS);
    const styles = schema && inView() ? onceOf(schema) : null, html = styles === null ? null : fillCssSlot(content, outside.safeStyles(styles));
    cssOnce.text = html === null ? null : styles;
    if (html !== null) { cssOnce.ever = true; cssOnce.dead = false; }
    cssOnce.go?.();
    return html ?? content;
  }

  // ── 보낸 채팅과 보는 채팅 (v1.59.0) ─────────────────────────
  // session · schema · lastOutIndex는 **보고 있는 채팅의 것**이고 turn은 **보낸 채팅의 것**이다. 응답을 처리하는 길(output 훅 ~ processTurnOutput)은 turn만 쓴다
  const sameChat = (a, b) => !!a && !!b && a.store.p === b.store.p;
  /** 이 채팅이 그 세션의 채팅인가 — id가 없는 옛 채팅은 자리로밖에 모르니 그렇다고 본다 */
  const isChatOf = (sess, chat) => !!sess && !!chat && (chat.id == null || String(chat.id) === String(sess.chatId));
  /** 이 세션의 채팅에서 턴이 아직 도는 중인가 — 2분 동안 아무 소식이 없으면 죽은 것으로 본다 */
  const turnOf = (sess) => !!turn && !turn.done && sameChat(turn.sess, sess) && Date.now() - turnBusyAt < 120000;
  const viewing = (t) => sameChat(t.sess, session);
  /**
   * 이 번호부터는 지금 상태로 그린다 (v1.59.0) — 보통은 마지막 응답. 답을 기다리는 중이면 그 답의 자리부터: 그동안의 지금 상태는 전송 단계까지만 돈 것이라,
   * 앞 응답의 창을 그것으로 그리면 걸어 둔 액션이 벌써 먹은 값이 나온다. 옛 채팅을 막 읽어 앵커가 없으면 캐시의 마지막
   */
  const liveFrom = () => (session?.sent != null ? session.sent + 1 : lastOutIndex >= 0 ? lastOutIndex : (histStates.size ? Math.max(...histStates.keys()) : -1));
  const isView = (sess) => sess === session;
  /** 답을 기다리는 중의 앞 응답 창 (v1.59.0) — 값은 그 응답의 것으로, 단추는 그대로 단다. 상태에서 단추를 셈하는 함수들이 지금 상태를 보므로 잠깐 바꿔 넣고 부른다(그사이 기다리는 일은 없다) */
  const asState = (state, draw) => { const keep = session.current; session.current = state; try { return draw(); } finally { session.current = keep; } };
  /** 스트리밍하던 그 글이 아니다 — 리롤을 멈추면 리수가 원본(다른 id)을 그 자리에 되돌린다 */
  const replaced = (t, msg) => t.msgId != null && msg?.chatId != null && msg.chatId !== t.msgId;
  /** 마지막 응답의 자리 — 분기 채팅 끝의 숨김 주석(role char · isComment)은 응답이 아니다. 없으면 -1 */
  function lastReplyAt(msgs) {
    for (let i = (msgs?.length ?? 0) - 1; i >= 0; i--) if (msgs[i]?.role === 'char' && !msgs[i].isComment) return i;
    return -1;
  }
  /** 지금 세션이 서 있는 채팅의 자리 */
  function spotOfView() {
    if (!session || !viewSig) return null;
    const [chaIdx, chatIdx] = viewSig.split(':').map(Number);
    return { sess: session, chaId: currentChaId, chaIdx, chatIdx, last: lastOutIndex, popped: popped?.p === session.store.p ? popped.spot : null };
  }
  /** 보낸 채팅을 지금 자리에서 읽는다 — 새 채팅 · 분기는 맨 앞에 끼어들어 번호가 밀린다. 지워졌으면 null */
  async function turnSpot(t) {
    const near = [t.chatIdx, t.chatIdx + 1, t.chatIdx - 1];
    for (let k = 0; k < 30 && !t.lost; k++) {
      const i = k < 3 ? near[k] : k - 3;
      if (i < 0 || (k >= 3 && near.includes(i))) continue;
      const chat = await Risuai.getChatFromIndex(t.chaIdx, i);
      if (isChatOf(t.sess, chat)) { t.chatIdx = i; return chat; }
      if (!chat && k >= 3) break;
    }
    t.lost = true;   // 채팅을 지웠다 — 부를 때마다 다 뒤지지 않는다
    return null;
  }
  /** 보낸 채팅의 카드 — 다른 캐릭터를 보고 있어도 그 카드를. 못 읽으면 null */
  async function turnChar(t) {
    const cur = await Risuai.getCharacter();
    if (cur && (cur.chaId ?? cur.name) === t.chaId) return cur;
    const c = typeof Risuai.getCharacterFromIndex === 'function' ? await Risuai.getCharacterFromIndex(t.chaIdx) : null;
    return c && (c.chaId ?? c.name) === t.chaId ? c : null;
  }

  // 어느 경로로 빠져나가든(캐릭터 없음/스키마 없음/검증 실패 포함) 조작줄·유틸 버튼을 현재 상태에 맞춘다
  async function loadForCurrentChar() {
    while (loadingPromise) { // 겹친 호출은 진행 중인 로드를 기다린다 (v1.14.10). 그 로드가 앞 자리를 읽은 것이었으면 한 번 더 읽는다 (v1.59.0)
      try { await loadingPromise; } catch { /* 실패는 부른 쪽이 로그한다 */ }
      const sig = await readSwitchSig();
      if (!loadingPromise && sig === viewSig) return;
    }
    const was = session, from = spotOfView();
    loadingPromise = (async () => {
      try { await loadForCurrentCharInner(from); viewSig = placeholderRetry ? null : loadSig; away = false; if (!session) turnBusy = false; }
      finally {
        loadingPromise = null;
        if (from && !sameChat(was, session)) left = { ...from, at: Date.now() };
        if (from && (session !== was || loadSig !== `${from.chaIdx}:${from.chatIdx}`)) adopting = adoptUnseen(from).catch((e) => { console.log('[simcore] 못 본 분기 챙기기 실패:', e.message); }).finally(() => { adopting = null; });
        if (session !== was) await vnFsOff();   // 채팅 · 캐릭터가 바뀌었다 — 전송마다 부르는 로드에선 안 걷는다
      }
    })();
    try { await loadingPromise; }
    finally {
      try { await syncControls(); }
      catch (e) { console.log('[simcore] 조작 UI 갱신 실패:', e.message); }
      // 클릭 조작은 심코어 봇이 실제로 로드됐을 때 한 번만 켠다 — 권한 확인창이
      // 심코어를 안 쓰는 유저에게까지 뜨면 안 된다
      if (session) { try { await initClickControls(); } catch (e) { console.log('[simcore] 클릭 조작 초기화 실패:', e.message); } }
      try { startBoxSoon(); } catch { /* 부팅 중 */ }   // 이미 그려진 인사말 (v1.49.1)
    }
  }

  /**
   * 떠나온 자리에 못 본 분기가 있으면 지금 베껴 둔다 (v1.59.0). 맨 위 채팅의 마지막 응답에서 분기하면 자리도 글도 그대로라 우리는 모르는데, 그대로 원본에 돌아가
   * 리롤하거나 물건을 사면(저장해 두듯 분기만 떠 둔 것) 나중에 연 분기가 원본의 바뀐 값을 물려받았다
   */
  let adopting = null;
  async function adoptUnseen(from) {
    for (let i = from.chatIdx; i < from.chatIdx + 4; i++) {   // 새 채팅 · 분기는 맨 앞에 끼어든다 — 원본이 나올 때까지만 (보통은 제자리에 있어 한 번 읽고 끝난다)
      const chat = await Risuai.getChatFromIndex(from.chaIdx, i);
      if (!chat || isChatOf(from.sess, chat)) return;
      if (!chat.message?.at(-1)?.isComment || chat._placeholder) continue;
      await inheritFromSibling(new SimSession(from.sess.schema, from.sess.store.b, { chatId: chat.id, prefix: `sim:${from.chaId}:${chat.id}` }), chat, from.chaIdx, from.chaId, from);
    }
  }

  // 시간선 재정렬 (v1.14.7) — 마커 번호와 메시지 번호가 어긋나면(중간 메시지 삭제·삽입) 번호로 찾는 스냅샷이 낡은 시간선이다.
  // 전엔 짝수 개를 지우면 옛 pre:U가 혈통 검사를 통과해 k/2턴 전으로 되감겼고, 홀수 개면 재로드에서 옛 out으로 되감겼다
  // (점검 영역 3 #1). 마지막 char 메시지의 ⟦simcore:N⟧이 가리키는 out:N이 진짜 현재 상태 — 지금 번호 자리로 옮기고 그 뒤를 지운다.
  // 그 메시지보다 뒤였던 과거 메시지들의 상태창은 현재값 폴백으로 그려진다(스냅샷을 잃는다) — 되감김보다 낫다.
  // 반환: 번호가 자리와 어긋난 마커들 [{ i: 자리, n: 번호, id: 글의 id }] — 전송 경로는 채팅 변수를 적을 때 같이 고쳐 쓴다 (v1.59.0)
  async function realignTimeline(chat, lastCharIdx, where, opts = {}) {
    const sess = opts.sess || session;
    let off = [];
    try {
      if (!sess || (lastCharIdx < 0 && opts.popped == null)) return off;
      const msgs = chat?.message || [], pairs = markerPairs(msgs), mapKey = sess.store.p + ':realign';
      off = pairs.filter((p) => p.n !== p.i);
      const lift = opts.popped != null && opts.popped !== opts.next ? await sess.store.load('out', opts.popped) : null;   // 리롤이 떼어 낸 응답도 자리가 당겨졌다 (v1.59.0)
      if (!off.length && !lift) { const kept = await sess.store.b.get(mapKey); if (kept && kept !== '{}') await sess.store.b.set(mapKey, '{}'); return off; }   // 다 맞다 — 이동 기록은 끝
      const { map: rmap, srcOf } = await movedSpots(sess);
      const moves = pairs.filter((p) => srcOf(p) !== p.i);
      if (moves.length || lift) {
        const loaded = new Map(), next = { ids: {} };
        for (const p of pairs) { const st = await sess.store.load('out', srcOf(p)); if (st) loaded.set(p.i, st); }
        for (const p of off) { next[String(p.n)] = p.i; next.ids[String(p.n)] = p.id; }
        // 떼어 낸 응답의 것도 챙긴다 — 리롤이 실패하거나 멈추면 리수가 옛 마커째로 되돌리는데, 치워 버려서 그 응답의 변화가 통째로 사라졌다
        const gone = lift ?? (opts.popped != null ? await sess.store.load('out', opts.popped) : null);
        if (gone) { loaded.set(opts.next, gone); next[Object.keys(rmap).find((n) => rmap[n] === opts.popped) ?? String(opts.popped)] = opts.next; }
        if (moves.length) { await sess.store.pruneFrom(0); for (const [i, st] of loaded) await sess.store.save('out', i, st); }
        else { await sess.store.save('out', opts.next, gone); await sess.store.b.remove(sess.store._k('out', opts.popped)); if (cacheOf === sess.store.p) histStates.delete(opts.popped); }   // 떼어 낸 것만 옮기면 된다 — 앞 응답들의 전송 때 상태는 그대로 둔다. 옛 자리에 남기면 ‹ ›로 그 글에 넘길 때 그것을 집는다
        await sess.store.b.set(mapKey, JSON.stringify(next));
        const cur = loaded.get(lastCharIdx);
        if (cur) sess.current = engine.reconcileState(sess.schema, JSON.parse(JSON.stringify(cur)));
        if (cacheOf === sess.store.p) { histStates = new Map(); histPending.clear(); }
        if (sess === session) lastOutIndex = lastCharIdx;
        if (gone && popped?.p === sess.store.p) popped.spot = opts.next;
        console.log('[simcore] 시간선 재정렬:', moves.map((p) => `${srcOf(p)}→${p.i}`).join(' '), '(' + where + ')');
      }
      // 마커 번호도 자리 번호로 — 로드 경로만, 그리고 쓰기 직전에 채팅을 다시 읽어 그새 바뀌었으면 건드리지 않는다 (v1.14.10)
      if (opts.rewrite !== false && opts.chaIdx != null && opts.chatIdx != null) {
        const fresh = await Risuai.getChatFromIndex(opts.chaIdx, opts.chatIdx);
        const fm = fresh?.message || [];
        if (fm.length === msgs.length && isChatOf(sess, fresh) && fixMarkers(fm, off)) {
          await Risuai.setChatToIndex(opts.chaIdx, opts.chatIdx, fresh);
          console.log('[simcore] 마커 번호 재작성:', off.map((p) => `${p.n}→${p.i}`).join(' '));
        } else console.log('[simcore] 마커 재작성 보류 — 읽는 사이 채팅이 바뀜 (다음 로드에서)');
      }
      return off;
    } catch (e) { console.log('[simcore] 시간선 재정렬 실패:', e.message); return off; }
  }
  /** 글에 박힌 마커와 그 글의 자리 [{ i, n, id, own }]. own = 이 글의 다른 판(swipes)에 제자리 번호가 있다 — 상태는 제자리에 있고, ‹ ›로 옛 번호가 박힌 앞 판에 넘겼을 뿐이다 (v1.59.0) */
  function markerPairs(msgs) {
    const out = [];
    for (let i = 0; i < (msgs?.length ?? 0); i++) {
      const m = msgs[i]; if (!m || m.role !== 'char' || typeof m.data !== 'string') continue;
      const mk = m.data.match(/⟦simcore:(\d+)⟧/), n = Number(mk?.[1]);
      if (mk) out.push({ i, n, id: m.chatId ?? null, own: n !== i && Array.isArray(m.swipes) && m.swipes.some((s) => typeof s === 'string' && s.includes(`⟦simcore:${i}⟧`)) });
    }
    return out;
  }
  /**
   * 이동 기록 (v1.14.10) — 마커를 못 고친 글의 스냅샷이 지금 어디 있나 { 마커 번호: 자리, ids: { 마커 번호: 글의 id } }. 리수는 고친 마커를 옛 글로 되돌리기도 한다
   * (전송 직전 · 실패한 리롤). 그때 옛 번호로 다시 읽으면 남의 자리 스냅샷을 집는다.
   * srcOf(글) = 그 글의 스냅샷 자리. 거기 아무것도 없는데 제자리에는 있으면 제자리다 — ‹ ›로 앞 글로 넘기면 그 글에 박힌 옛 번호가 나온다. 번호가 자리와 같은 마커와 id가 다른 글은 기록을 안 거친다 (v1.59.0) — 지운 뒤에 새로 온 응답의 번호가 옛 기록과 겹쳐, 이어 쓸 때마다 턴이 되돌아갔다
   */
  async function movedSpots(sess) {
    let map = {};
    try { map = JSON.parse((await sess.store.b.get(sess.store.p + ':realign')) || '{}') || {}; } catch { map = {}; }
    const head = sess.store.p + ':out:', have = new Set((await sess.store.b.keys()).filter((k) => k.startsWith(head)).map((k) => Number(k.slice(head.length))));
    const srcOf = (p) => { if (p.own && have.has(p.i)) return p.i; const k = String(p.n), id = map.ids?.[k], at = p.n !== p.i && Number.isInteger(map[k]) && (id == null || p.id == null || id === p.id) ? map[k] : p.n; return !have.has(at) && have.has(p.i) ? p.i : at; };
    return { map, srcOf };
  }
  /** 스냅샷은 벌써 제자리로 옮겼는데 번호가 옛것으로 남은 마커들 — 고쳐 써도 되는 것. 하나라도 아직 안 옮겼으면 빈 목록 */
  async function staleMarkers(sess, msgs) {
    const off = markerPairs(msgs).filter((p) => p.n !== p.i);
    if (!off.length) return off;
    const { srcOf } = await movedSpots(sess);
    return off.every((p) => srcOf(p) === p.i) ? off : [];
  }
  /** 어긋난 마커 번호를 자리 번호로 고친다 — 넘겨 볼 수 있는 앞 글(swipes)의 것도. 하나라도 그사이 달라졌으면 손대지 않고 false */
  function fixMarkers(msgs, off) {
    if (!off?.length || !off.every((p) => typeof msgs?.[p.i]?.data === 'string' && msgs[p.i].data.includes(`⟦simcore:${p.n}⟧`))) return false;
    for (const p of off) {
      const m = msgs[p.i], fix = (s) => (typeof s === 'string' ? s.replace(/⟦simcore:\d+⟧/g, `⟦simcore:${p.i}⟧`) : s);
      m.data = fix(m.data);
      if (Array.isArray(m.swipes)) m.swipes = m.swipes.map(fix);
    }
    return true;
  }

  // ── 되서기 (v1.59.0) ── 유저가 마지막 주고받기를 지웠거나 보낸 것이 답 없이 끝났으면, 세션이 들고 있는 상태는 이제 없는 글의 것이다. 그대로 두면 지운 턴의 값
  // 위에서 사고 걸고, 다음 전송은 그 조작을 말없이 버린다. 남은 글의 마지막 응답 상태로 다시 세운다
  let standing = null;     // 한 번에 하나
  let mirrorDue = false;   // 되섰는데 채팅 변수를 아직 안 맞췄다
  /** spot { chaIdx, chatIdx } — 주면 채팅 변수도 맞춘다. 화면을 그리는 중에는 안 준다: 리수가 그 채팅을 막 고치는 참일 수 있다 */
  function standAt(chat, spot = null) {
    const job = (standing || Promise.resolve()).then(() => standTo(chat, spot)).catch((e) => { console.log('[simcore] 되서기 실패:', e.message); });
    standing = job;
    job.then(() => { if (standing === job) standing = null; });
    return job;
  }
  async function standTo(chat, spot) {
    const sess = session, msgs = chat?.message ?? [];
    if (!sess?.current || !isChatOf(sess, chat) || chat._placeholder) return false;
    if (turnOf(sess)) {
      if (!turnGone(turn, chat)) return false;
      turn.done = true; turnBusy = false;
      console.log('[simcore] 답 없이 끝난 턴 — 앞 응답의 상태로');
    }
    const at = await replySpot(sess, msgs);
    if (session !== sess) return false;
    let moved = at !== lastOutIndex || sess.sent !== null;
    if (moved && at > lastOutIndex && sess.sent === null && !(await sess.store.load('out', at))) moved = false;   // 우리가 처리하지 않은 글이 늘었을 뿐이다
    const was = sess.sent === null ? sess.current : null;
    if (moved && await sess.restand(at)) {
      // 마지막 주고받기를 지웠으면 그 뒤에 걸어 둔 액션은 이어 준다 — 조작줄이 "전송하면 반영"이라고 말해 둔 것이다. 유저 글로 끝나면 그 응답을 다시 받는 것(리롤)이라 보낼 때 그대로
      const on = msgs.at(-1)?.role === 'user' ? [] : Object.keys(was?.meta?.armed ?? {}).filter((id) => was.meta.armed[id] && !was.meta.autoArmed?.[id] && !sess.current.meta.armed[id]);
      for (const id of on) if ((schema.actions || []).some((a) => a.id === id && a.instant !== true)) sess.toggle(id);
      popped = at < lastOutIndex && msgs.at(-1)?.role === 'user' ? { p: sess.store.p, spot: lastOutIndex } : null;
      lastOutIndex = at; lastChangeLog = []; beyond.clear(); mirrorDue = true;
      if (on.length) await persistCurrent();
      await noteCut(chat, at);
      console.log('[simcore] 마지막 응답', at, '의 상태로 되섰다');
      await syncControls();
    }
    if (mirrorDue && spot) { mirrorDue = false; await mirrorVars(spot.chaIdx, spot.chatIdx); }
    await lookSwipe(chat);
    if (!spot && (await staleMarkers(sess, msgs)).length) setTimeout(() => { fixStale(sess).catch(() => {}); }, 1000);   // 실패한 리롤이 옛 번호째로 되돌아왔다. 리수가 막 고친 참이라 조금 뒤에
    return moved;
  }
  async function fixStale(sess) {
    const at = spotOfView();
    if (at?.sess !== sess || turnOf(sess)) return;
    const chat = await Risuai.getChatFromIndex(at.chaIdx, at.chatIdx), off = isChatOf(sess, chat) ? await staleMarkers(sess, chat.message) : [];
    if (!fixMarkers(chat?.message, off)) return;
    drawn.clear();
    await Risuai.setChatToIndex(at.chaIdx, at.chatIdx, chat);
  }
  /** 기다리던 답이 올 일이 없어졌나 — 유저가 보낸 말을 지웠거나, 리수가 실패한 리롤의 원본을 그 자리에 되돌렸다 */
  function turnGone(t, chat) {
    const msgs = (chat.message ?? []).filter((m) => m && !m.isComment), tail = msgs.at(-1);
    if (t.seen) return replaced(t, chat.message?.[t.out]);
    if (t.askId != null && !msgs.some((m) => m.chatId === t.askId)) return true;
    return tail?.role !== 'user' && (!tail || hasMarker(tail.data) || msgs.length <= t.out);   // 리수가 스트리밍을 시작하며 넣어 둔 빈 글은 아니다
  }
  /** 마지막 응답의 스냅샷 자리 — 가운데 글을 지우면 자리가 당겨지므로 그 글의 마커(와 이동 기록)를 따른다. 응답이 없으면 -1 */
  async function replySpot(sess, msgs) {
    const n = lastReplyAt(msgs), pairs = markerPairs(msgs), mine = pairs.find((p) => p.i === n);
    if (!mine || mine.n === n) return n;
    return (await movedSpots(sess)).srcOf(mine);
  }

  // 복사·분기 채팅 상속 (v1.14.13) — 리수가 채팅을 복사·분기하면 새 chat.id를 받아 스냅샷 접두가 달라져 상태가 초기값으로 시작했다
  // (점검 영역 7 보류). 스냅샷이 하나도 없는데 메시지가 있는 채팅이면 원본을 찾아(분기 주석 / 글자 그대로 같은 형제 채팅) 그 스냅샷을
  // 잘라 베낀다. 형제는 스냅샷이 있는 chatId만, 그리고 이 채팅에 마커가 있을 때만 읽는다(심코어 전부터 있던 채팅은 형제를 안 뒤진다).
  // before (v1.59.0) = 바로 앞까지 서 있던 채팅. 맨 위 채팅에서 분기하자마자 리롤하면 리수가 분기 주석까지 떼어 낸 뒤에야 우리가 이 채팅을 본다 — 주석이 없어 처음 상태로 시작했다.
  // 그 채팅의 앞부분과 글 · 적힌 때(또는 id)까지 같으면 거기서 갈라진 것이다
  async function inheritFromSibling(sess, chat, chaIdx, chaId, before = null) {
    const msgs = chat?.message || [];
    if (!msgs.length || !chaId || await sess.hasSnapshots()) return false;
    let found = detectInheritSource(chat, []);   // 분기 주석 — 형제를 안 읽어도 된다
    if (!found && before && before.chaId === chaId && !sameChat(before.sess, sess)) {
      const src = await turnSpot(before), from = src?.message ?? [], twin = (k) => msgs.some((m, i) => m?.[k] != null && m[k] === from[i]?.[k]);
      if (from.length >= msgs.length && msgs.every((m, i) => m?.role === from[i]?.role && String(m?.data ?? '') === String(from[i]?.data ?? '')) && (twin('time') || twin('chatId'))) found = { srcId: String(src.id), cut: msgs.length, how: '분기' };   // 떼어 낸 응답의 것까지 — 실패하면 되돌아온다
    }
    if (!found && msgs.some((m) => hasMarker(m?.data))) {   // 완성형 마커만 (test-marker 규약 — 잘린 꼬리는 마커가 아니다)
      const head = `sim:${chaId}:`;
      const ids = new Set();
      for (const k of await sess.store.b.keys()) {
        if (!k.startsWith(head)) continue;
        const rest = k.slice(head.length); const id = rest.slice(0, rest.indexOf(':'));
        if (id && id !== String(chat.id)) ids.add(id);
      }
      const sibs = [];
      for (let i = 0; i < 400 && ids.size; i++) {
        const c = await Risuai.getChatFromIndex(chaIdx, i);
        if (!c) break;
        if (c.id != null && ids.has(String(c.id))) { sibs.push(c); ids.delete(String(c.id)); }
      }
      found = detectInheritSource(chat, sibs);
    }
    if (!found) return false;
    const n = await sess.inheritFrom(`sim:${chaId}:${found.srcId}`, Math.max(found.cut, ...markerPairs(msgs).map((p) => p.n)));   // 원본이 가운데 글을 지운 채면 스냅샷은 마커 번호 자리에 있다 (v1.59.0)
    console.log(`[simcore] ${found.how} 채팅 상속: ${String(found.srcId).slice(0, 8)}… → ${found.cut}번까지 스냅샷 ${n}개`);
    return n > 0;
  }

  /** before = 지금까지 서 있던 채팅의 자리 */
  async function loadForCurrentCharInner(before = null) {
    placeholderRetry = false;   // 이번 읽기가 또 본문 적재 전이면 다시 선다
    let sig = await readSwitchSig(), char = await Risuai.getCharacter();
    for (let k = 0, now; k < 3 && (now = await readSwitchSig()) !== sig; k++) { sig = now; char = await Risuai.getCharacter(); }   // 읽는 사이 옮겼으면 다시 — 앞 카드와 뒤 채팅이 한 세션에 섞인다 (v1.59.0)
    lastSwitchSig = loadSig = sig;   // 이 로드가 보는 자리 (v1.59.0)
    cssAim(char);
    // 🔀 기본 판이 없거나 깨지면 프로필도 없다 (덧칠할 바탕이 없다)
    const dropProfiles = () => { baseSchema = null; baseWarnings = []; profileList = []; currentProfile = null; profileNote = null; activeWarnings = null; };
    if (!char) { session = null; schema = null; currentChaId = null; dropProfiles(); panelStatus = { state: 'no-char' }; return; }
    currentChaId = char.chaId ?? char.name;
    const lore = (char.globalLore || []).find((l) => l.comment === SCHEMA_LORE_COMMENT);
    if (!lore) {
      session = null; schema = null; dropProfiles();
      panelStatus = { state: 'no-schema', charName: char.name };
      return;
    }
    let parsed;
    try { parsed = JSON.parse(lore.content); }
    catch (e) {
      console.log('[simcore] 스키마 JSON 파싱 실패:', e.message);
      session = null; schema = null; dropProfiles();   // schema도 비운다 (v1.59.0) — 안 비우면 앞에서 보던 봇의 스키마가 이 봇의 편집기에 열려, [적용] 한 번에 남의 봇이 깔렸다
      panelStatus = { state: 'parse-error', charName: char.name, report: [{ path: '$', msg: 'JSON 파싱 실패: ' + e.message }] };
      return;
    }

    const v = validateSchema(parsed);
    if (!v.ok) {
      console.log('[simcore] 스키마 검증 실패:');
      for (const err of v.errors) console.log(`  - ${err.path}: ${err.msg}`);
      session = null; schema = null; dropProfiles();
      panelStatus = { state: 'invalid', charName: char.name, report: v.errors, warnings: v.warnings };
      return;
    }
    for (const w of v.warnings) console.log(`[simcore] 경고 ${w.path}: ${w.msg}`);
    panelStatus = { state: 'ok', charName: char.name, warnings: v.warnings };

    const [chaIdx, chatIdx] = sig.split(':').map(Number);
    const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
    // 포켓리스 지연 로딩 (v1.14.10) — 전환 직후 채팅 본문이 비어 있는 자리표시 사본을 빈 채팅으로 믿으면 initState로 고정되고
    // 다음 전송이 그 초기 상태 위에 저장된다. 다음 틱에 다시 읽는다
    if (chat && chat._placeholder) { placeholderRetry = true; console.log('[simcore] 채팅 본문 적재 전(placeholder) — 다음 틱에 다시'); return; }
    const chatId = chat?.id ?? `${char.chaId}:${chatIdx}`;
    const key = `${char.chaId}:${chatId}`;
    viewLen = (chat?.message ?? []).length; greetAt = Number.isFinite(chat?.fmIndex) ? chat.fmIndex : -1; learnGreet(char);   // v1.49.0
    if (session && charKey === key) { if (activeWarnings) panelStatus.warnings = activeWarnings; await standAt(chat, { chaIdx, chatIdx }); return; } // 이미 로드됨 (경고는 지금 판의 것)
    charKey = key;
    session = null;          // 새 세션이 다 만들어지기 전엔 "로드 안 됨"으로 보인다 (v1.14.10 — 반쯤 만든 세션 노출 방지)
    lastChangeLog = [];      // 다른 채팅의 변화 로그·카드가 새 채팅 최신 상태창에 뜨던 것 (v1.14.10)
    personaCache = null;   // 페르소나는 캐릭터·채팅마다 다를 수 있다 (v1.5.0 막간)
    mentionGate = { turns: 0, opened: {} }; // 세션 단위 통계 리셋
    // 🔀 프로필 (v1.24.0) — 판은 아래에서 이 채팅의 상태를 엿본 뒤 고른다. schema(모듈 팩 병합 포함)는 그 뒤에 선다
    baseSchema = parsed; baseWarnings = v.warnings;
    profileList = profileListFor(char, parsed, lore.content);
    currentProfile = null; profileNote = null; activeWarnings = null;
    schema = parsed;

    // pluginStorage를 SnapshotStore 백엔드로 감싼다
    const backend = {
      get: (k) => Risuai.pluginStorage.getItem(k),
      set: (k, v2) => Risuai.pluginStorage.setItem(k, v2),
      remove: (k) => Risuai.pluginStorage.removeItem(k),
      keys: () => Risuai.pluginStorage.keys(),
    };
    const sess = new SimSession(schema, backend, { chatId, prefix: `sim:${key}` });
    // 과거 상태창 캐시 (v1.0 #1) — out 저장을 한 군데서 가로채 램 캐시를 같이 갱신한다.
    // 저장 지점이 여럿(턴·패널 커밋·보드·수동 설정)이라 개별 배선 대신 저장 자체를 감싼다.
    histStates = new Map(); histPending.clear(); cacheOf = sess.store.p; drawn.clear(); beyond.clear(); onScreen.clear();
    const origStoreSave = sess.store.save.bind(sess.store);
    sess.store.save = async (phase, index, state) => {
      await origStoreSave(phase, index, state);
      if (cacheOf !== sess.store.p) return;   // 다른 채팅을 보는 사이 뒤에서 온 저장 — 보는 채팅의 창에 섞지 않는다 (v1.59.0)
      if (phase === 'out') histPut(index, state);
      else vnForgetStart(index);
    };
    // 유령 시간선 정리(v1.7.3)가 저장소에서 옛 미래를 지우면 램 캐시도 같이 비운다 — 안 비우면
    // display 훅이 지워진 out:N을 캐시에서 꺼내 옛 상태창을 그대로 그린다
    const origPruneFrom = sess.store.pruneFrom.bind(sess.store);
    sess.store.pruneFrom = async (index) => {
      const n = await origPruneFrom(index);
      if (cacheOf === sess.store.p) for (const k of [...histStates.keys()]) if (k >= index) { histStates.delete(k); vnForgetStart(k); }
      return n;
    };

    // 마지막 char 메시지 인덱스에서 상태 복원
    const msgs = chat?.message ?? [];
    let lastCharIdx = lastReplyAt(msgs);
    // 이 채팅의 턴이 아직 도는 중이면(답을 기다리다 나갔다 돌아왔다) 시간선은 그 턴이 맡는다 — 전송 때 스냅샷을 치우면 응답이 설 자리가 없다 (v1.59.0)
    if (turnOf(sess) && turnGone(turn, chat)) turn.done = true;
    // 복사·분기 채팅 상속 (v1.14.13) — 재정렬·복원보다 먼저 (베낀 스냅샷을 그 둘이 읽는다)
    let inherited = false;
    try { inherited = await inheritFromSibling(sess, chat, chaIdx, char.chaId, before); } catch (e) { console.log('[simcore] 채팅 상속 실패:', e.message); }
    if (!turnOf(sess)) await realignTimeline(chat, lastCharIdx, '로드', { chaIdx, chatIdx, sess });
    else lastCharIdx = await replySpot(sess, msgs);   // 기다리는 사이 가운데 글을 지웠으면 스냅샷은 아직 옛 번호 자리다
    // 🔀 판 고르기 (v1.24.0) — 이 채팅의 상태(sim_profile)를 정합 없이 엿보고, 제 판을 적어 둔 적 없는 시작 전(턴 0) 채팅이면 캐릭터에 저장된
    // "새 채팅의 판"을 따른다 (v1.27.1 — 전엔 시작 전이면 늘 새 채팅의 판이 이겼다). 스냅샷이 없는 채팅(다른 기기에서 가져온 것)은 채팅 변수 미러의 $sim_profile을 믿는다.
    startProfileKey = `sim:start-profile:${currentChaId}`;
    try { const raw = await Risuai.pluginStorage.getItem(startProfileKey); startProfile = raw == null ? null : JSON.parse(raw); }
    catch { startProfile = null; }
    let freshSwitch = false;
    let freezePick = false;
    if (profileList.length) {
      let raw = null;
      try { raw = await sess.peekState(lastCharIdx); } catch { raw = null; }
      const mirrorP = chat?.scriptstate?.['$' + PROFILE_KEY];
      const hasMirror = typeof mirrorP === 'string' && mirrorP !== 'null';
      let want = raw ? (typeof raw.vars?.[PROFILE_KEY] === 'string' ? raw.vars[PROFILE_KEY] : '') : (hasMirror ? mirrorP : '');
      const fresh = raw ? ((raw.meta?.turn ?? 0) === 0 && !raw.meta?.setupDone) : !hasMirror;
      // 이 채팅이 제 판을 적어 둔 적이 있나 (v1.27.1) — 스냅샷(시작 전 슬롯 포함)의 sim_profile, 스냅샷이 없으면 채팅 변수 미러.
      // 적어 둔 채팅은 "새 채팅의 판"을 안 따른다. 전엔 시작 전이면 늘 새 채팅의 판이 이겼다 — 판 바꾸기가 새 채팅의 판도 같이 바꿔서
      // 맞아떨어졌을 뿐이고, 둘을 떼자 시작 전 채팅에서 고른 판이 다시 열 때 되돌아갔다(테스트로 잡음)
      const ownPick = raw ? typeof raw.vars?.[PROFILE_KEY] === 'string' : hasMirror;
      // 판 이름 없는 시작 전 슬롯(프로필이 생기기 전에 패널을 만진 채팅) — 여기서 고른 판을 아래에서 한 번 저장해 굳힌다 (v1.27.1 검토).
      // 안 굳히면 이 채팅은 "아직 안 정한 채팅"으로 남아 새 채팅의 판을 바꿀 때마다 따라 뒤집히고 시작 전 값을 잃었다
      freezePick = !!raw && fresh && !ownPick;
      if (fresh && !ownPick && typeof startProfile === 'string' && (startProfile === '' || profileMod.findProfile(profileList, startProfile))) {
        freshSwitch = !!raw && want !== startProfile; // 시작 전 슬롯(boot)이 다른 판으로 서 있었다 — 새 판의 시작값으로 다시 세운다
        want = startProfile;
      }
      const pick = pickProfileSchema(want);
      schema = JSON.parse(JSON.stringify(pick.schema)); // 사본 — 모듈 팩 병합이 캐시된 판을 더럽히지 않게
      currentProfile = pick.profile; profileNote = pick.note;
      activeWarnings = pick.warnings || baseWarnings;
      panelStatus.warnings = activeWarnings;
      sess.useSchema(schema, pick.profile);
      if (pick.note) console.log('[simcore] 🔀', pick.note);
    }
    // 모듈 팩 매니페스트 (v0.94) — 옵트인 봇만 db를 읽는다. 실패해도 로드는 계속. (판을 고른 뒤 — v1.24.0)
    try { await scanModulePacks(false); } catch (e) { console.log('[simcore] 모듈 팩 스캔 오류:', e.message); }
    try { await sess.init(lastCharIdx); }
    catch (e) {
      // 반쯤 초기화된 세션을 남기지 않는다 (v1.14.7) — 전엔 current가 null인 세션이 남아 다음 전송이 initState로 조용히 시작했다 (점검 영역 3 #10)
      console.log('[simcore] 상태 복원 실패:', e.message);
      session = null; charKey = null;
      panelStatus = { state: 'parse-error', charName: char.name, report: [{ path: '$', msg: '상태 복원 실패: ' + e.message }] };
      return;
    }
    // 패널 쓰기의 저장 앵커 (v1.0.4) — 로드 직후 lastOutIndex가 -1이면 boardSaveNow·
    // commitPanelChanges·수동 설정이 전부 조용히 저장을 건너뛰어, 턴 없이 패널만 만진
    // 변화(게시글·거래·보정)가 램에만 살았다. 그러다 리로드(신안 재적용·재부팅·전환)가
    // 오면 스냅샷에서 복원되며 증발 — 실사고 2026-08-30: "글 쓰고 갱신 누르니 내 글만 사라짐"
    // (옛 턴의 NPC 글은 스냅샷에 있어 살고, 유저 글만 램이었다). 세션이 복원된 바로 그
    // 자리(out:lastCharIdx)를 앵커로 승계하면 패널 쓰기가 같은 자리에 저장돼 리로드를 살아남는다.
    lastOutIndex = lastCharIdx;
    // 새 시작 프리셋은 채팅이 아니라 **캐릭터에** 붙는다 (v0.85.2). 패널에서 고른 순간의
    // 채팅에만 적용하던 예전 방식은 새 채팅을 만드는 순간 초기값으로 증발했다 — 실사고:
    // 리얼리티를 골랐는데 새 채팅이 10레벨·팬 200명(초기값)으로 시작. 선택을 저장해 두고
    // 턴 0인 세션이 잡히면 적용한다. 첫 턴이 지나면 스냅샷이 이기므로 안 건드린다. 이미 얹은 채팅(meta.startPreset)도 — 첫 말 전에 산 것 · 고친 값이 남아야 한다 (v1.59.0)
    startPresetKey = `sim:start-preset:${currentChaId}`;
    try { startPresetId = (await Risuai.pluginStorage.getItem(startPresetKey)) || null; }
    catch { startPresetId = null; }
    // 🔀 시작 전 채팅이 다른 판으로 서 있었으면 새 판의 시작값으로 (v1.24.0) — 정합만 하면 이름이 같은 변수가 옛 판의 시작값을 들고 간다
    if (freshSwitch) sess.current = sess.stampProfile(engine.initState(schema, { rng: sess._rng(-1, 'start') }));
    // 유저 글로 끝나는데 그 답의 저장본이 있다 — 리롤이 떼어 낸 것이다 (v1.59.0). 답이 실패하면 리수가 되돌린다
    const torn = msgs.at(-1)?.role === 'user' && !turnOf(sess) && await sess.store.load('out', msgs.length) ? { p: sess.store.p, spot: msgs.length } : null;
    session = sess; // 여기서부터 바깥에 보인다 (v1.14.10)
    if (achBorn && achBorn.p !== sess.store.p) achBorn = null;   // 떠났다 돌아온 채팅의 지난 업적은 다시 안 띄운다 (v1.63.0)
    unsure = false; calmUntil = Date.now() + 1500;
    turnBusy = turnOf(sess); swiped = false; popped = torn; mirrorDue = false; drawnAt = Date.now(); clearTimeout(hunch); hunch = null;   // v1.59.0 — 잠금도 보는 채팅의 것
    // 🔀 판 이름 없는 시작 전 슬롯에 고른 판을 적어 둔다 (v1.27.1 검토) — 프리셋을 얹기 전 상태로 (얹은 표식이 없으니 다음 로드가 다시 얹는다)
    if (freezePick) { try { await persistCurrent(); } catch (e) { console.log('[simcore] 🔀 시작 전 슬롯 판 이름 저장 실패:', e.message); } }
    if (startPresetId && session.current.meta.turn === 0 && !session.current.meta.setupDone && !session.current.meta.startPreset) { // 최초설정이 끝난 턴 0엔 다시 안 덮는다 (v1.14.7, 영역 3 #3)
      if ((schema.setup?.presets || []).some((p) => p.id === startPresetId)) {
        session.applyPreset(startPresetId);
        console.log('[simcore] 새 시작 프리셋 자동 적용:', startPresetId);
      } else startPresetId = null; // 스키마가 바뀌어 이제 없는 프리셋 — 무시
    }
    // 미러는 프리셋을 얹은 뒤에 (v1.27.1 검토) — 첫 턴의 로어북 CBS가 이 미러를 읽는데, 전엔 프리셋 전 시작값이 실렸다
    if (inherited) { try { await mirrorVars(chaIdx, chatIdx); } catch {} }   // 미러는 복사 시점의 원본 최신값 — 상속한 자리의 값으로 (v1.14.13)
    // 🔀 로어북 CBS({{getvar::sim_profile}})는 리수가 프롬프트를 짤 때 읽는다 — 전송 훅의 미러보다 먼저다. 새 채팅이 '새 채팅의 판'으로 서면
    //   첫 턴의 로어가 빈 미러를 읽어 판 안내가 한 턴 늦었다 (v1.24.0 시험 번들 실측). 판 이름이 미러와 다를 때만 여기서 맞춘다.
    //   미러가 아예 없으면 기본 판('')이어도 적는다 (v1.27.1) — 그 이름이 이 채팅의 판으로 굳어, 나중에 "새 채팅의 판"을 바꿔도 이 채팅이 따라가지 않는다
    else if (currentProfile !== null && chat?.scriptstate?.['$' + PROFILE_KEY] !== currentProfile) { try { await mirrorVars(chaIdx, chatIdx); } catch {} }
    try { if (await noteCut(chat, lastCharIdx)) await mirrorVars(chaIdx, chatIdx); await lookSwipe(chat); } catch (e) { console.log('[simcore] 마지막 응답 확인 실패:', e.message); }
    console.log('[simcore] 로드 완료:', schema.meta?.name, currentProfile ? `/ 🔀 ${currentProfile}` : '', '/ 상태:', session.current.vars);
    histPrefetch(); // 과거 상태창 (v1.0 #1) — 배경 적재, 실패해도 무해 (현재 상태 폴백)
  }

  /**
   * 🔀 이 채팅의 판을 그 자리에서 갈아 끼운다 (v1.24.0) — 저장소를 다시 읽지 않는다.
   * 출력 훅 안(되감기가 판까지 돌려놓은 턴)에서도 부르므로 재로드(loadForCurrentChar)를 쓰면 안 된다 —
   * 그 순간 채팅엔 새 응답이 아직 없어 한 턴 전 스냅샷을 현재로 잡는다.
   * @param opts.restart 시작 전(턴 0)이면 새 판의 시작값으로 다시 세운다 (정합만 하면 옛 판의 시작값이 남는다)
   */
  async function applyProfileInPlace(name, opts = {}) {
    if (!session || !baseSchema || !profileList.length) return false;
    const pick = pickProfileSchema(name);
    schema = JSON.parse(JSON.stringify(pick.schema));
    try { await scanModulePacks(false); } catch (e) { console.log('[simcore] 모듈 팩 스캔 오류:', e.message); }
    session.useSchema(schema, pick.profile);
    currentProfile = pick.profile; profileNote = pick.note;
    activeWarnings = pick.warnings || baseWarnings;
    if (panelStatus.state === 'ok') panelStatus.warnings = activeWarnings;
    if (opts.restart) {
      session.current = engine.initState(schema, { rng: session._rng(-1, 'start') });
      if (startPresetId && (schema.setup?.presets || []).some((p) => p.id === startPresetId)) session.applyPreset(startPresetId);
    } else session.current = engine.reconcileState(schema, session.current);
    session.stampProfile();
    lastChangeLog = []; // 옛 판의 변화 카드가 새 판 상태창에 남지 않게
    console.log('[simcore] 🔀 판 교체:', pick.profile || '기본', pick.note ? `(${pick.note})` : '');
    return true;
  }

  /** 🔀 패널에서 판 바꾸기 — 이 채팅에만. "새 채팅의 판"은 따로 고른다 (v1.27.1 — 전엔 같이 저장돼 새 채팅이 마지막으로 고른 판을 따라왔다) */
  async function switchProfile(name) {
    if (!session) return false;
    const fresh = session.current?.meta?.turn === 0 && !session.current?.meta?.setupDone;
    if (!(await applyProfileInPlace(name, { restart: fresh }))) return false;
    await persistCurrent();
    try {
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      await mirrorVars(chaIdx, chatIdx);
    } catch {}
    try { await syncControls(); } catch {}     // 판마다 패널 버튼(지도·상점…)이 다를 수 있다
    try { await refreshStatusDom(); } catch {} // 채팅 속 상태창도 제자리 갱신
    return true;
  }
  // 테스트 배수구 (__simcoreBundle과 같은 결) — 판 고르기·설치를 가짜 리수에서 굴린다
  try {
    globalThis.__simcoreProfile = {
      switchProfile, applyProfileInPlace, installedSchemaFor, schemaForState,
      setStartProfile, renderProfileChips, blankProfileSchema, isBlankProfile,   // v1.27.1 새 채팅의 판 따로 · 빈 판
      install: (parsed, prof, meta) => installSchemaToCurrentChar(parsed, prof, meta),
      state: () => ({ schema, baseSchema, profileList, currentProfile, profileNote, startProfile, session, panelStatus }),
    };
  } catch { /* 전역이 막힌 환경 */ }

  // 부팅 로드 (v1.14.7: 던져도 아래 훅 등록은 계속 — 전엔 여기서 던지면 input·beforeRequest·output·display 훅이 하나도 안 붙었다)
  try { await loadForCurrentChar(); } catch (e) { console.log('[simcore] 부팅 로드 실패:', e.message); }

  // ── 캐릭터/채팅 전환 감지 ─────────────────────────────────
  // API v3에는 전환 이벤트가 없다. 그래서 v0.28까지는 로드 시점이 셋뿐이었다:
  // 플러그인 부팅 / beforeRequest / 패널 열기. 결과적으로 설치가 끝난 봇으로 들어가도
  // "메시지를 한 번 보내거나 패널을 한 번 열기" 전에는 액션 버튼도 상태창도 안 붙었다.
  // 설치는 됐는데 아무 일도 안 일어나는 것처럼 보이는 게 이것 때문이다.
  //
  // 인덱스 두 개만 얕게 폴링하고, 실제로 바뀐 순간에만 무거운 로드를 돌린다.
  // (loadForCurrentChar 자체도 같은 키면 조기 반환하지만, 그 전에 getCharacter +
  //  getChatFromIndex를 이미 부르므로 여기서 먼저 걸러야 의미가 있다.)
  async function readSwitchSig() {
    try { return `${await Risuai.getCurrentCharacterIndex()}:${await Risuai.getCurrentChatIndex()}`; }
    catch (e) { return null; }           // 아직 준비 전이거나 캐릭터가 없음
  }
  // 기준선(lastSwitchSig = 마지막으로 본 자리 · viewSig = 세션을 세운 자리)은 로드가 적는다 (v1.59.0). viewSig가 따로 있는 까닭(v1.27.1): 본문 적재 전(placeholder)이면
  // 자리만 보고 앞 세션이 남는다. 화면 따라잡기(syncToView)는 viewSig와 댄다
  const switchTick = async () => {
    // 턴 중에도 돈다 (v1.59.0) — 응답은 보낼 때 잡은 묶음(turn)이 처리하니, 보이는 채팅의 세션으로 바로 갈아 끼운다
    if (working) turnBusyAt = Date.now();   // 응답을 처리하는 중이면 살아 있는 턴이다
    // 생성이 취소되면 output이 안 와서 플래그가 영영 안 풀린다 — 2분이면 그 턴은 죽은 것으로 본다
    const dead = turnBusy && Date.now() - turnBusyAt >= 120000;
    if (dead) turnBusy = false;
    const sig = await readSwitchSig();
    if (sig === null) return;
    // 부팅이 리스보다 빨라 캐릭터를 못 읽은 경우엔 위치가 그대로여도 다시 시도한다.
    // ('스키마 없음'은 정착된 상태라 재시도하지 않는다 — 안 그러면 대부분의 캐릭터에서
    //  1.5초마다 무거운 로드가 계속 돈다.)
    if (placeholderRetry) { placeholderRetry = false; lastSwitchSig = null; } // 본문 적재 전이었다 — 같은 자리라도 다시 읽는다 (v1.14.10)
    if (sig === lastSwitchSig && panelStatus.state !== 'no-char') { if (dead) await toView(); return; }   // 죽은 턴이면 앞 응답의 상태로 되선다
    lastSwitchSig = sig;
    try { charKey = null; await loadForCurrentChar(); }  // 채팅이 바뀌면 세션도 새로 잡아야 한다
    catch (e) { console.log('[simcore] 전환 감지 로드 실패:', e.message); }
  };
  const switchTimer = setInterval(switchTick, 1500);

  // 화면이 먼저 옮겨 간 채팅 따라잡기 (v1.27.1 실기) — 리수는 채팅을 옮기면 메시지를 바로 그리는데 위 폴링은 1.5초마다라,
  // 그사이 display 훅이 앞 채팅의 세션으로 상태창을 그렸다(최신 창 = 앞 채팅의 지금 값, 지난 창 = 앞 채팅의 같은 번호 스냅샷).
  // 리수는 메시지를 다시 그릴 때까지 그 화면을 둔다 (2026-11-29: 2번 채팅 본문 아래 1번 채팅 상태창). 리수는 display 훅을
  // 기다려 주므로, 마커를 그리기 전에 위치를 한 번 보고 바뀌었으면 그 채팅부터 읽는다. 같이 그려지는 메시지들은 확인 한 번을 같이 기다린다.
  // 같은 번호 자리로 옮기는 전환(맨 위 채팅에서 분기 · 새 채팅 · 지금 채팅을 지움)은 위치로는 안 보인다 — 그건 아래 oddDraw · toView가 본다 (v1.59.0).
  // 새 눈 검토로 고친 셋: ① '폴링이 본 자리'(lastSwitchSig)가 아니라 '세운 자리'(viewSig)와 댄다 — 폴링이 본문 적재 전 사본을 읽었으면
  // 자리만 적히고 앞 세션이 남는다(포켓리스) ② 읽는 중인 로드는 위치를 받은 **뒤에** 기다린다 — 폴링이 막 자리를 적고 읽기 시작했으면
  // 그 결과로 그린다 ③ 세션이 설 때까지만 기다린다 — 로드 꼬리(버튼 재등록·클릭 조작 권한 확인창)까지 기다리면 확인창이 떠 있는 동안
  // 메시지 그리기가 통째로 멈췄다(리수는 훅을 시간 제한 없이 기다린다). 읽기 자체가 멈추는 것은 display 쪽 상한(VIEW_SYNC_CAP_MS)이 받는다.
  const VIEW_SYNC_CAP_MS = 3000;
  const turnLocked = () => turnBusy && Date.now() - turnBusyAt < 120000;
  async function syncToViewOnce(force = false) {
    const sig = await readSwitchSig();
    if (sig === null) return;
    if (loadingPromise) { try { await loadingPromise; } catch {} } // 읽는 중인 로드(폴링·전송·패널) — 이 자리를 읽고 있을 수 있다
    if (sig === viewSig && !placeholderRetry && !force) return;   // 자리는 그대로인데 채팅이 바뀐 것은 oddDraw가 본다
    await standView(sig);
  }
  /** 이 자리의 채팅으로 세션을 세운다 */
  async function standView(sig) {
    lastSwitchSig = sig;          // 폴링이 같은 자리를 또 읽지 않게
    placeholderRetry = false;     // 이번 읽기가 또 본문 적재 전이면 다시 선다
    const all = loadForCurrentChar();   // 같은 채팅이 이미 서 있으면 키를 보고 바로 돌아온다 (charKey를 비우지 않는다)
    all.catch(() => {});                // 꼬리는 뒤에서 — 실패는 그쪽에서 로그한다
    await (loadingPromise || all);      // 세션까지만
  }
  // 도는 사이에 부른 것은 그 다음 한 번을 같이 기다린다 (v1.59.0) — 도는 확인은 채팅을 옮기기 전의 자리를 봤을 수 있어, 옮긴 화면이 그것만 믿고 앞 채팅의 값을 그렸다
  const oneByOne = (job) => { let now = null, next = null; const run = () => { now = job().finally(() => { now = null; }); return now; }; return () => { if (!now) return run(); if (!next) next = now.then(() => { next = null; return run(); }); return next; }; };
  const syncOne = oneByOne(() => syncToViewOnce().catch((e) => { console.log('[simcore] 화면 채팅 따라잡기 실패:', e.message); }));
  function syncToView() { return syncOne(); }
  // ── 같은 자리에서 바뀐 것 (v1.59.0) ── 맨 위 채팅에서 분기하거나 새 채팅을 만들면 자리 번호가 그대로고, 글을 지우거나 ‹ ›로 넘긴 것도 자리로는 안 보인다.
  // 채팅을 읽으면 알지만 비싸다(통째로 베끼고, 리스바드는 최근 글이 달라졌으면 서버까지 다녀온다). 그래서 그려지는 글만 보고 있다가 의심될 때 한 번만 읽는다.
  const lookOne = oneByOne(() => lookOnce().catch((e) => { console.log('[simcore] 보이는 채팅 확인 실패:', e.message); }));
  /** 세션이 지금 보이는 채팅에 서 있나 — 아니면(읽는 중 · 못 읽음) 앞 채팅의 값을 그리거나 앞 채팅을 조작하지 않는다 */
  const inView = () => !!session && viewSig !== null && viewSig === lastSwitchSig && !away;
  /** 지금 보이는 채팅을 읽어 세션을 맞춘다 — 다른 채팅이면 그 채팅으로, 같은 채팅이면 그 마지막 응답에 */
  function toView() { return lookOne(); }
  /** 단추 처리기의 첫 줄 — 누른 것이 보이는 채팅에 들어가게. 확인한 뒤로 다시 그려진 적이 없으면(채팅을 옮기면 꼭 다시 그려진다) 자리만 보고 바로 간다: 채팅을 읽느라 단추가 늦게 듣지 않게 */
  async function aimView() {
    if (!unsure && greetings.length && !turnBusy && session?.sent === null && inView() && await readSwitchSig() === viewSig) return;
    await toView();
  }
  async function lookOnce() {
    const sig = await readSwitchSig();
    if (sig === null) return;
    if (loadingPromise) { try { await loadingPromise; } catch {} }
    const sess = session, shown = lastWindows();
    if (sess && sig === viewSig && !placeholderRetry) {
      const [chaIdx, chatIdx] = sig.split(':').map(Number), chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      if (!chat || chat._placeholder || session !== sess) return;
      if (isChatOf(sess, chat)) { unsure = false; if (await standAt(chat)) repaint(lastWindows()); return; }
      away = true;   // 같은 자리에 다른 채팅이 왔다 — 다시 설 때까지 앞 채팅의 값을 그리지 않는다
    }
    await standView(sig);
    if (sess && session && !sameChat(sess, session)) repaint(shown, true);
  }
  /** 마지막 응답의 창과 요즘 그린 창들 — 리수는 글 수가 바뀌면 끝의 다섯을 다시 그린다. 번호 순으로 고르면 지운 글 · 앞 채팅의 큰 번호가 자리를 다 차지한다 */
  const lastWindows = () => [...new Set([lastOutIndex, ...[...onScreen].slice(-8)])].filter((k) => k >= 0);
  /** 이미 그려진 창을 제자리에서 고쳐 쓴다 (uids가 없으면 지금 창만). 클릭 조작 권한이 없으면 리수가 다시 그릴 때 맞는다. css = 비워 두었거나 다른 봇으로 그린 창 — 이 봇의 모양까지 싣는다 */
  function repaint(uids = null, css = false) { setTimeout(() => { refreshStatusDom(uids, css).catch(() => {}); }, 300); }
  /**
   * 그려지는 글에서 낌새를 챈다 → true = 채팅을 확인하고 그려야 한다. 답을 기다리는 자리에 벌써 마커가 붙은 글이 왔거나(실패한 리롤의 원본),
   * 같은 번호의 글이 달라졌거나(‹ › · 고침 · 다른 채팅), 모르는 새 번호가 왔다. 마지막 응답은 안 그려지는데 앞의 것만 그려지면(지움 · 분기 · 위로 넘겨 봄) 조금 뒤에 한 번 본다
   */
  function oddDraw(content) {
    if (!session) return false;
    const k = Number([...content.matchAll(MARKER_RE)].at(-1)?.[1]), was = drawn.get(k);
    drawn.set(k, content); onScreen.delete(k); onScreen.add(k);   // 늦게 그린 것이 뒤로
    if (drawn.size > 200) drawn.delete(drawn.keys().next().value);
    const waiting = turnOf(session), quiet = () => !(turnOf(session) && turn.seen);   // 아직 글이 안 온다
    if (waiting && turn.seen) return false;   // 글이 오는 중 — 조각마다 그려진다
    if (waiting && k > turn.top) return true;   // 실패한 리롤의 원본 — 가운데를 지운 채면 옛 번호로 돌아온다
    if (k === lastOutIndex) { drawnAt = Date.now(); clearTimeout(hunch); hunch = null; if (waiting) seeSoon(quiet, 1000); }   // 기다리는 중에 앞 응답이 다시 그려진다 — 답이 오기 시작했거나, 실패한 말을 지웠다
    if (!waiting && k > lastOutIndex && !beyond.has(k)) { beyond.add(k); return true; }
    if (!waiting && was !== undefined && was !== content) return true;
    if (k < lastOutIndex) seeSoon(waiting ? quiet : undefined);
    return false;
  }
  /** 조금 뒤에 한 번 본다 — 그사이 마지막 응답이 그려지면 그만둔다. still = 그때도 볼 까닭이 있나 (보통은 턴 중이 아니면) */
  function seeSoon(still = () => !turnLocked(), ms = 300, since = 300) {
    if (hunch || (ms === 300 && Date.now() - drawnAt <= since)) return;
    hunch = setTimeout(() => { hunch = null; if (still()) toView(); }, ms);
  }
  // ── 새 채팅의 첫 화면 (v1.49.0, statusUI.start) ── 인사말에는 마커가 없다. 글이 이 카드의 인사말이면 채팅이 비었는지 보고 상태창을 붙인다.
  // 새 채팅은 맨 앞(0번)에 생겨 0번을 보고 있었으면 자리가 그대로다 — 폴링도 위치 대조도 못 본다. 그래서 인사말일 때만 채팅 id까지 다시 본다(force).
  // 인사말이 아닌 글(유저의 글)은 위치만, 0.5초에 한 번 — 다른 봇에서 막 옮겨 온 화면이면 여기서 이 봇이 선다.
  let greetPeek = 0;
  function flat(t) { return String(t ?? '').replace(/\s+/g, ' ').trim(); }   // 부팅 로드가 이 줄보다 먼저 돈다 — 끌어올려지는 꼴로
  /** 인사말을 알아볼 조각들 — 훅에는 CBS를 푼 글이 온다. 매크로 사이의 글만 뽑는다 */
  function greetPieces(char) {
    return [char?.firstMessage, ...(Array.isArray(char?.alternateGreetings) ? char.alternateGreetings : [])].filter((g) => typeof g === 'string' && g.trim())
    .map((g) => { const l = g.split(/\{\{[^{}]*\}\}|<(?:user|char|bot)>/i).map(flat).filter((x) => x.length >= 6).sort((a, b) => b.length - a.length).slice(0, 3); return l.length ? l : [flat(g)]; });
  }
  /** 카드의 인사말을 익힌다. 비었거나 {{none}} · {{blank}}면 리수가 안 그린다 — 시작 화면이 설 자리가 없다 (v1.78.2) */
  function learnGreet(char) {
    greetings = greetPieces(char);
    greetNone = /^(?:\{\{(?:none|blank)\}\})?$/.test(String((greetAt >= 0 ? char?.alternateGreetings?.[greetAt] : char?.firstMessage) ?? '').trim());
  }
  /** 카드를 연 뒤에 고친 인사말 (v1.78.2) — 카드를 통째로 베껴 오니, 시작 화면을 쓰는 봇의 모르는 글에서만 부른다 */
  const greetAgain = oneByOne(async () => {
    greetRead = Date.now();
    try {
      const char = await Risuai.getCharacter(), was = greetNone;
      if (!char || !session || !String(charKey).startsWith(`${char.chaId}:`)) return;
      learnGreet(char);
      if (was !== greetNone) updateControlStrip().catch(() => {});
    } catch (e) { console.log('[simcore] 인사말 다시 읽기 실패:', e.message); }
  });
  /** 시작 화면을 쓰는 봇인데 그릴 자리가 없다 */
  const greetLost = () => greetNone && !!session && schema?.statusUI?.start === true && schema.statusUI.mode !== 'off';
  const isGreeting = (content) => { const t = flat(content); return greetings.some((l) => l.some((x) => t.includes(x))); };
  async function startStatus(content) {
    try {
      if (schema?.statusUI?.start !== true || !isGreeting(content)) {
        // 같이 그려지는 나머지 글은 기다리지 않는다 — 남의 봇의 글을 늦추지 않게
        if (Date.now() - greetPeek >= 500) { greetPeek = Date.now(); await capWait(syncToView(), VIEW_SYNC_CAP_MS); }
        if (session && (viewLen > 0 || lastOutIndex >= 0 || session.sent !== null || typed?.sess) && isGreeting(content)) seeSoon(() => true, 300, 100);   // 인사말만 그려진다 — 새 채팅일 수 있다. 답을 기다리는 중에도 만든다 (v1.59.0)
        else if (session && lastOutIndex >= 0 && !turnOf(session)) seeSoon();   // 유저 글만 그려진다 — 응답을 다 지웠을 수 있다. 마지막 응답도 같이 그려지면 그만둔다
        else if (session && lastOutIndex >= 0 && !turn.seen) seeSoon(() => !(turnOf(session) && turn.seen), 1000);   // 기다리는 중에도 — 답이 실패한 뒤 지웠을 수 있다
      }
      if (schema?.statusUI?.start !== true || schema.statusUI.mode === 'off') return '';
      if (!isGreeting(content) && (viewLen === 0 || Date.now() - greetRead >= 500)) await capWait(greetAgain(), VIEW_SYNC_CAP_MS);
      if (!isGreeting(content)) return '';
      await capWait(syncToViewOnce(true), VIEW_SYNC_CAP_MS);
      if (!session || schema?.statusUI?.start !== true || viewLen !== 0 || turnLocked()) return '';   // 잠금은 맞춘 뒤에 본다 (v1.59.0) — 앞 채팅의 턴에 막혀 새 채팅의 첫 화면이 안 떴다
      startDrawn = Date.now();
      // 허락을 안 했던 사람 — 방패로 권한을 되돌리고 이 화면을 다시 열었으면 여기서 또 물어본다. 그대로 거부면 창 없이 끝난다 (v1.50.0)
      const opts = startOpts();
      if (opts.clickable === false) setTimeout(async () => { try { await initClickControls(); if (hitState === 'on') { await refreshStatusDom(); startBoxSoon(); } } catch { /* 안내는 화면에 있다 */ } }, 600);
      return renderStatusHtml(schema, session.current, null, currentActionStates(), opts);
    } catch (e) { console.log('[simcore] 첫 화면 상태창 실패:', e.message); return ''; }
  }
  /** 첫 화면을 그릴 때의 옵션 — clickable은 허락을 안 한 것이 분명할 때만 false (부팅 중에는 아직 모른다) */
  function startOpts(extra = {}) {
    let clickable = null;
    try { clickable = hitState === 'on' ? true : hitState === 'denied' || hitState === 'error' ? false : null; } catch { /* 부팅 중 — 클릭 조작이 아직 안 섰다 */ }
    return { includeStyle: true, uid: 'start', start: !session?.current?.meta?.loaded, clickable, opens: statusOpens(), ...extra };
  }
  // 상한을 둔 기다림 — 넘기면 그냥 그린다 (예전처럼 지금 세션으로. 세션을 다시 세우는 중이면 마커만 숨는다)
  function capWait(p, ms) {
    let t = null;
    return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t));
  }

  // ── ① 전송: 상태 주입 (beforeRequest) ─────────────────────
  // ── ⓪ 유저 입력: 채팅 명령 ───────────────────────────────
  // 배포받은 유저가 플러그인 패널을 열지 않고도 상태를 고칠 수 있는 유일한 통로.
  // 상태창 안의 버튼은 리스가 클릭 이벤트에서 target을 잘라 넘겨서 구조적으로 못 쓴다.
  // [live-test] 'input' 훅이 유저 메시지 저장 전에 걸리는지, 반환값이 실제로 반영되는지 확인 필요.
  // ── 동적 시트 (v1.27.0) 시작 ── 설계 docs/design-동적-시트.md
  // 마커(⟦시트:이름⟧)를 단 시트에 채팅별 '지금 달라진 점' 칸을 끼운다. **리수 데이터는 읽기만 한다** — 이 구간에 쓰기 API가 없음을
  // test-sheet-adapter가 핀으로 잡는다. db(페르소나)는 전송 때(beforeRequest)만 — 패널이 떠 있을 때 권한 확인창이 뜨면
  // 자동 거부가 영구 저장되어 막간·모듈 에셋까지 막힌다(금지 #6, risu-facts "플러그인 권한"). 그 밖의 경로는 그때 읽은 사본만 쓴다.
  const sheetMod = SimCore.require('sheet');
  let sheetPersonaMem = null;   // { key, persona: { id, name, text } } — 이 채팅에서 전송 때 읽은 페르소나
  const sheetSrcKey = () => (charKey ? 'sim:sheetsrc:' + charKey : null);

  /** 전송 때만 부른다 (db 권한). 읽은 페르소나를 메모리 + pluginStorage에 사본으로 */
  async function readSheetPersona(char, chat) {
    const key = sheetSrcKey();
    if (!key) return null;
    let persona = null;
    try {
      const db = await Risuai.getDatabase(['personas', 'selectedPersona']);
      const sel = pickPersona(db, char, chat);   // 채팅에 묶인 페르소나 먼저 (리수와 같은 순서 — 막간 절 pickPersona)
      if (sel) persona = { id: String(sel.id ?? ''), name: String(sel.name ?? ''), text: String(sel.personaPrompt ?? sel.desc ?? '') };
    } catch (e) { console.log('[simcore] 시트 — 페르소나 읽기 실패:', e?.message ?? e); }
    if (!persona) return null;
    sheetPersonaMem = { key, persona };
    if (!personaCache) personaCache = { text: persona.text.trim() };   // 막간이 같은 턴에 db를 또 부르지 않게
    // 시트가 없는 페르소나면 사본 열쇠를 지운다 — 페르소나를 바꾼 뒤로 옛 원본이 패널·편집기·갱신에 남지 않게 (사소 11)
    try {
      if (sheetMod.hasSheetMarker(persona.text)) await Risuai.pluginStorage.setItem(key, JSON.stringify({ persona, at: Date.now() }));
      else await Risuai.pluginStorage.removeItem(key);
    } catch { /* 사본 저장 실패 — 메모리 사본으로 */ }
    return persona;
  }

  /** 사본만 — db를 안 부른다 (패널·편집기·응답 뒤 갱신). 없으면 null("한 번 보낸 뒤에") */
  async function sheetPersonaCopy() {
    const key = sheetSrcKey();
    if (!key) return null;
    if (sheetPersonaMem && sheetPersonaMem.key === key) return sheetPersonaMem.persona;
    try {
      const raw = await Risuai.pluginStorage.getItem(key);
      const p = raw ? JSON.parse(raw)?.persona : null;
      if (p && typeof p.text === 'string') { sheetPersonaMem = { key, persona: p }; return p; }
    } catch { /* 깨진 사본 — 없는 것으로 */ }
    return null;
  }

  /** 원본 모으기 (순수) — { [시트 이름]: [{ where: 'desc'|'lore'|'chatlore'|'persona', label, raw }] }. ⚙simcore 항목은 원본이 아니다 */
  function collectSheetSources(char, chat, persona) {
    const out = Object.create(null);   // 시트 이름이 열쇠 — toString 같은 이름이 물려받은 함수를 집지 않게 (최종 검토)
    const put = (where, label, raw) => {
      if (typeof raw !== 'string' || !raw.includes('⟦시트:')) return;
      for (const id of sheetMod.findMarkers(raw)) (out[id] = out[id] || []).push({ where, label, raw });
    };
    put('desc', '카드 설명', char?.desc ?? char?.description ?? '');
    for (const l of char?.globalLore || []) {
      if (!l || l.mode === 'folder' || (typeof l.comment === 'string' && l.comment.startsWith('⚙simcore'))) continue;
      put('lore', l.comment || '(제목 없음)', l.content);
    }
    for (const l of chat?.localLore || []) if (l && l.mode !== 'folder') put('chatlore', l.comment || '(제목 없음)', l.content);
    if (persona) put('persona', persona.name || '페르소나', persona.text);
    return out;
  }

  /** 프롬프트에 실린 시트 이름들 */
  function sheetSeenIn(messages) {
    const ids = [];
    for (const m of Array.isArray(messages) ? messages : []) {
      if (m && typeof m.content === 'string') for (const id of sheetMod.findMarkers(m.content)) if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  let lastSheetSeen = null;     // { key: 캐릭터|전송 자리, ids } — 리수 재시도가 같은 턴의 본 시트를 잃지 않게 (사소 1)

  // 채팅마다의 db 기억 (사소 10·11) — missing: 페르소나까지 뒤져도 원본이 없던 시트(모듈 로어북 등), checked: 다시 읽어 봤는데 프롬프트에 안 실린
  // 페르소나 시트. 둘 다 매 전송 db를 다시 읽지 않으려고 둔다. 세션(채팅)이 바뀌면 비운다
  const sheetChatKey = (s) => (s && s.store ? s.store.p : null);
  let sheetDbMemo = { key: null, missing: new Set(), checked: new Set() };
  const sheetMemo = () => {
    const k = sheetChatKey(session);
    if (sheetDbMemo.key !== k) sheetDbMemo = { key: k, missing: new Set(), checked: new Set() };
    return sheetDbMemo;
  };

  /**
   * 전송 때만 — 카드·채팅에 원본이 없는 마커가 실렸으면 페르소나 시트다(그때 db를 읽는다). 페르소나까지 없던 시트는 기억해 두고 다시 안 읽는다.
   * 사본의 페르소나 시트가 이번 프롬프트에 안 실렸으면 페르소나를 바꿨을 수 있어 한 번 다시 읽는다.
   */
  async function sheetMaybeReadPersona(seenIds, chat) {
    const copy = await sheetPersonaCopy();
    if (!seenIds.length && !copy) return;
    const char = await Risuai.getCharacter();
    const known = collectSheetSources(char, chat, null);
    const memo = sheetMemo();
    const unknown = seenIds.filter((id) => !known[id]);
    const unseenCopy = copy ? sheetMod.findMarkers(copy.text).filter((id) => !seenIds.includes(id)) : [];
    if (!unknown.some((id) => !memo.missing.has(id)) && !unseenCopy.some((id) => !memo.checked.has(id))) return;
    const p = await readSheetPersona(char, chat);
    const pIds = p ? sheetMod.findMarkers(p.text) : [];
    for (const id of unknown) { if (pIds.includes(id)) memo.missing.delete(id); else memo.missing.add(id); }
    for (const id of pIds) { if (seenIds.includes(id)) memo.checked.delete(id); else memo.checked.add(id); }
  }

  /** 우리가 비운 메시지만 뺀다 — 빈 content를 거부하는 API가 있다(막간과 같은 규약). 원래 빈 메시지는 남의 것이라 그대로 (사소 2) */
  const sheetDropEmpty = (messages, emptied) => (emptied.size ? messages.filter((m) => !emptied.has(m)) : messages);

  /** 마커 → 이 채팅의 칸 (시트 기능이 꺼진 봇은 마커만 뗀다) */
  function sheetInsert(messages, state, sch = schema) {
    if (!Array.isArray(messages)) return messages;
    const cfg = sheetMod.sheetsConfig(sch);
    const emptied = new Set();
    for (const m of messages) {
      if (!m || typeof m.content !== 'string' || !m.content.includes('⟦시트:')) continue;
      m.content = cfg
        ? sheetMod.replaceMarkers(m.content, (id) => sheetMod.renderDelta(sheetMod.own(state?.sheets?.slots, id), sheetMod.frameFor(cfg, id)))
        : sheetMod.stripSheetMarkers(m.content);
      if (!m.content.trim()) emptied.add(m);
    }
    return sheetDropEmpty(messages, emptied);
  }

  /** 우리 턴이 아닌 요청 — 칸을 끼우지 않고 마커만 뗀다 (금지 #1) */
  function sheetStripAll(messages) {
    if (!Array.isArray(messages)) return messages;
    const emptied = new Set();
    for (const m of messages) {
      if (m && typeof m.content === 'string' && m.content.includes('⟦시트:')) {
        m.content = sheetMod.stripSheetMarkers(m.content);
        if (!m.content.trim()) emptied.add(m);
      }
    }
    return sheetDropEmpty(messages, emptied);
  }

  /** 이 채팅의 지금 칸 (편집기 [시트] 탭 — 실기 2026-11-29: 편집기에서 갱신된 글을 볼 곳이 없었다). 읽기만 */
  async function sheetSlotNow() {
    await loadForCurrentChar();
    return session ? sheetMod.slotView(session.current, sheetMod.sheetsConfig(schema)) : {};
  }

  /** 손으로 칸 고치기 (패널) — 턴 진행 중엔 안 받는다. 마지막 out(없으면 boot)에 저장 */
  async function sheetSetSlot(id, slot, text) {
    await loadForCurrentChar();
    const cfg = session && sheetMod.sheetsConfig(schema);
    if (!cfg || !session.current || turnBusy) return false;
    const ok = sheetMod.setSlot(session.current, id, slot, text, sheetMod.frameFor(cfg, id));
    if (ok) await persistCurrent();
    return ok;
  }

  // ── 뒤에서 갱신 (설계 §13) — 응답 처리를 붙잡지 않는다. 다음 전송(beforeRequest)·입력(input)이 끝나기를 기다린다(상한) ──
  // 적용 직전 대조는 out:U에 심은 갱신 토큰으로 한다 — 리롤·메시지 삭제 뒤 새 응답은 out:U를 send에서 다시 계산하므로 토큰이 사라진다.
  // (저장 글 해시는 이미지 태그·마커가 붙어 응답 글과 달라 흔들린다.) 실패해도 칸은 그대로, 자동 재시도는 없다(루프 방지).
  let sheetRun = null;                       // { job, promise } — 진행 중인 갱신 하나
  let sheetWaitMs = sheetMod.LIMITS.waitMs;  // 전송이 기다리는 상한 (테스트가 줄인다)
  let sheetCallMs = sheetMod.LIMITS.callMs;  // 갱신 호출 한 번의 상한 — 보조가 끝내 답하지 않아도 풀린다 (테스트가 줄인다)
  let lastSheet = { state: 'idle', ids: [], msg: '', changed: [], dropped: [], trimmed: [], missing: [], unseen: [], chat: null, at: 0 };
  // 상태줄은 그 갱신을 부른 채팅의 것 — 다른 채팅 패널엔 안 뜬다(같은 이름 시트에 "이전 → 이후"가 뜨던 것, 사소 8)
  const sheetStatus = (o, sess = session) => { lastSheet = { ids: [], msg: '', changed: [], dropped: [], trimmed: [], missing: [], unseen: [], ...o, chat: sheetChatKey(sess), at: Date.now() }; };
  const sheetStatusFor = (sess) => (lastSheet.chat === sheetChatKey(sess) ? lastSheet : null);
  // 버린 결과의 상태줄은 그 job이 아직 지금 갱신일 때만 — 리롤 뒤 새 갱신이 돌고 있으면 옛 job이 그 줄을 덮지 않는다
  const sheetStatusIfCurrent = (job, o) => { if (!sheetRun || sheetRun.job === job) sheetStatus(o, job.sess); };

  /** 응답 단계가 세운 meta.sheetDue → 토큰을 심고 뒤에서 갱신 시작. aux 모드 off면 자동 시점은 건너뛴다(명령·효과는 돈다) */
  // replyText — 비스트리밍은 output 훅이 끝난 뒤에야 리수가 응답을 채팅에 넣는다. 갱신은 그 전에 시작되므로 응답 글을 들고 간다
  async function sheetScheduleFromOutput(t, outIndex, mode, replyText = '') {
    if (!viewing(t)) {   // 다른 채팅을 보고 있다 (v1.59.0) — 갱신은 보고 있는 채팅의 것만 돈다
      const { sess } = t, ids = sess.current?.meta?.sheetDue?.ids;
      if (!ids?.length) return;
      delete sess.current.meta.sheetDue;
      await sess.store.save('out', outIndex, sess.current);
      sheetStatus({ state: 'skip', ids, msg: '다른 채팅을 보고 있어서 이번 갱신은 건너뛰었어요 — [지금 갱신]으로 다시' }, sess);
      return;
    }
    const due = session?.current?.meta?.sheetDue, { chaIdx, chatIdx } = t;
    if (!due || !Array.isArray(due.ids) || !due.ids.length) return;
    if (mode === 'off' && !due.explicit) {
      delete session.current.meta.sheetDue;
      await session.store.save('out', outIndex, session.current);
      sheetStatus({ state: 'skip', ids: due.ids, msg: '상태 자동갱신이 꺼져 있어 자동 시점은 건너뛰었어요 (명령·버튼·효과는 돌아요)' });
      return;
    }
    const token = Math.random().toString(36).slice(2, 10);
    session.current.meta.sheetDue = { ...due, token };
    await session.store.save('out', outIndex, session.current);
    const job = { sess: session, key: charKey, chaIdx, chatIdx, outIndex, due: { ...due, token }, late: false, replyText: typeof replyText === 'string' ? replyText : '' };
    sheetStart(job);
  }

  function sheetStart(job) {
    const promise = runSheetUpdate(job).catch((e) => { sheetStatus({ state: 'fail', ids: job.ids || job.due?.ids || [], msg: '갱신 오류: ' + (e?.message ?? e) }, job.sess); return { ok: false, why: 'error' }; });
    sheetRun = { job, promise };
    promise.finally(() => { if (sheetRun && sheetRun.job === job) sheetRun = null; try { if (panelBuilt) renderPanel(); } catch { /* 패널 없음 */ } });
    return promise;
  }

  /** 진행 중인 갱신을 기다린다 (상한). 넘기면 그 job은 늦음 — 결과가 와도 버린다. 제때 끝났으면 true. 요청을 안 가린다 — 훅은 waitSheetForRequest */
  async function waitSheetRun(ms = sheetWaitMs) {
    const run = sheetRun;
    if (!run) return true;
    if (run.job.late || run.job.stale) return false;   // 이미 늦음·덮일 것 — 두 번 기다리지 않는다
    let timer = null;
    const ok = await Promise.race([run.promise.then(() => true, () => true), new Promise((res) => { timer = setTimeout(() => res(false), ms); })]);
    clearTimeout(timer);
    if (!ok) {
      run.job.late = true;
      sheetStatus({ state: 'late', ids: run.job.ids || run.job.due?.ids || [], msg: '갱신이 늦어 이번 턴엔 옛 칸으로 보냈어요 — 패널 [지금 갱신]으로 다시' }, run.job.sess);
      console.log('[simcore] 시트 갱신이 상한을 넘김 — 옛 칸으로 전송, 늦은 결과는 버린다');
    }
    return ok;
  }

  /** 지금 요청의 자리 — pendingUser = 입력 훅(유저 글이 아직 채팅에 없다: 그 글은 message.length 자리에 들어간다) */
  async function sheetReqCtx(pendingUser = false) {
    const chaIdx = await Risuai.getCurrentCharacterIndex();
    const chatIdx = await Risuai.getCurrentChatIndex();
    const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
    const msgs = Array.isArray(chat?.message) ? chat.message : [];
    if (pendingUser) return { chaIdx, chatIdx, realTurn: true, sendIndex: msgs.length };
    const sendIndex = Math.max(0, msgs.length - 1);
    return { chaIdx, chatIdx, realTurn: msgs[sendIndex]?.role === 'user', sendIndex };
  }

  /**
   * 훅(입력·전송)의 기다림 — 그 갱신이 실릴 전송만 기다린다 (최종 검토: 전엔 요청을 안 가려 리롤·루아 LLM()·다른 봇 전송까지 최대 45초 붙잡았다).
   * 다른 채팅·턴이 아닌 요청(이어쓰기·루아 LLM()·미리보기)이면 안 기다리고 늦음도 안 찍는다. 그 응답 자리 이하로 보내면(리롤·지우고 다시 쓰기)
   * 그 갱신은 새 응답이 덮을 것이라 덮일 것(stale)으로 두고 안 기다린다. 자리를 못 읽으면 전처럼 기다린다.
   */
  async function waitSheetForRequest({ pendingUser = false } = {}) {
    const run = sheetRun;
    if (!run || run.job.late || run.job.stale) return true;
    const job = run.job;
    let ctx = null;
    try { ctx = await sheetReqCtx(pendingUser); } catch { ctx = null; }
    if (ctx) {
      if (ctx.chaIdx !== job.chaIdx || ctx.chatIdx !== job.chatIdx) return true;
      if (!ctx.realTurn) return true;
      if (Number.isInteger(job.outIndex) && ctx.sendIndex <= job.outIndex) {
        job.stale = true;
        console.log('[simcore] 시트 갱신 — 그 응답 자리를 다시 쓰는 전송(리롤·삭제 뒤) — 결과는 버린다');
        return true;
      }
    }
    return waitSheetRun();
  }

  async function sheetClearDue(job) {
    if (job.manual) return;
    const sess = job.sess;
    try {
      const out = await sess.store.load('out', job.outIndex);
      if (out?.meta?.sheetDue && out.meta.sheetDue.token === job.due.token) { delete out.meta.sheetDue; await sess.store.save('out', job.outIndex, out); }
      if (sess.current?.meta?.sheetDue?.token === job.due.token) delete sess.current.meta.sheetDue;
    } catch { /* 저장소 오류 — 다음 응답 단계가 due를 새로 판정한다 */ }
  }

  /** 갱신 한 번 — 원본 모으기 → 프롬프트 → 보조 호출 → 정제 → 적용 직전 대조 → 적용. 버튼이면 job = { manual: true, ids } */
  async function runSheetUpdate(job) {
    const cfg = sheetMod.sheetsConfig(schema);
    if (!cfg || !session) return { ok: false, why: 'no-sheets' };
    const manual = job.manual === true;
    const base = manual ? session.current : await session.store.load('out', job.outIndex);
    if (!base || !base.sheets) return { ok: false, why: 'no-state' };
    const ids = manual ? job.ids : job.due.ids;
    const say = (o) => sheetStatus(o, job.sess);   // 이 갱신을 부른 채팅의 상태줄
    say({ state: 'running', ids, msg: '갱신 중…' });
    try { if (panelBuilt) renderPanel(); } catch { /* 패널 없음 */ }
    const chaIdx = job.chaIdx ?? await Risuai.getCurrentCharacterIndex();
    const chatIdx = job.chatIdx ?? await Risuai.getCurrentChatIndex();
    const char = await Risuai.getCharacter();
    const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
    const persona = await sheetPersonaCopy();   // db 없음 — 전송 때 읽은 사본
    const sources = collectSheetSources(char, chat, persona);
    // 머리줄은 아는 이름만(모르면 "대화에서 찾는다" — 사소 9), 원본의 {{user}} 자리는 '주인공' (글자 그대로 두면 칸을 타고 메인에 생 매크로가 간다)
    const names = { user: persona?.name || '', char: char?.name || '' };
    const cbsNames = { user: persona?.name || '주인공', char: char?.name || '' };
    const missing = ids.filter((id) => !sources[id]);
    const targets = ids.filter((id) => sources[id]).map((id) => ({
      id,
      frame: sheetMod.frameFor(cfg, id),
      // 부분마다 마커 쪽 LIMITS.sourceChars자만 — 세계관까지 든 카드 설명이 갱신마다 통째로 가지 않게 (사소 3)
      original: sources[id].map((p) => sheetMod.sourceText(p.raw, id, cbsNames)).filter(Boolean).join('\n\n'),
      current: sheetMod.own(base.sheets.slots, id) || {},
      notes: (base.sheets.notes || []).filter((n) => n && n.id === id),
    }));
    // 계획 작업 8 "⚠ 마커 못 봄" — 원본은 있는데 이 채팅의 프롬프트에 한 번도 안 실린 시트 (로어북이 안 켜졌거나 페르소나가 다르다). 칸은 실릴 때 보인다
    const unseen = targets.map((t) => t.id).filter((id) => !Number.isInteger(sheetMod.own(base.sheets.seen, id)));
    if (!targets.length) {
      say({ state: 'skip', ids, missing, msg: '원본을 못 읽은 시트: ' + missing.join(', ') + ' (페르소나 시트면 한 번 보낸 뒤에 · 모듈 로어북의 시트는 원본을 못 읽어요)' });
      await sheetClearDue(job);
      return { ok: false, why: 'no-source' };
    }
    const outIndex = manual ? lastOutIndex : job.outIndex;
    const cut = Number.isInteger(base.sheets.cut) ? base.sheets.cut : -1;
    const from = Math.min(...targets.map((t) => Math.max(sheetMod.own(base.sheets.last, t.id)?.outIndex ?? -1, cut))) + 1;
    // 이번 응답이 아직 채팅에 없으면(비스트리밍 — 리수는 output 훅 뒤에 넣는다) 들고 온 응답 글로 그 자리를 채운다
    const msgs = (chat?.message || []).slice(0, outIndex + 1);
    if (!manual && job.replyText && !(msgs[outIndex] && msgs[outIndex].role === 'char')) msgs[outIndex] = { role: 'char', data: job.replyText };
    for (let i = 0; i < msgs.length; i++) if (msgs[i]?.role === 'char' && typeof msgs[i].data === 'string') msgs[i] = { ...msgs[i], data: engine.dropThoughts(msgs[i].data) };   // 추론 모델의 생각은 뺀다 (v1.58.0)
    const conversation = sheetMod.conversationText(msgs, { fromIndex: from, toIndex: outIndex, maxChars: sheetMod.LIMITS.convChars, charName: char?.name || '캐릭터' });
    const prompt = sheetMod.buildUpdatePrompt({ cfg, targets, conversation, names });
    // quiet — 패널 [보조 모델] 상태줄은 매 턴 보조 호출의 것이라 시트 호출은 안 건드린다(되살리기는 그사이 끝난 새 턴의 줄을 옛 것으로 되돌렸다, 사소 5).
    // 보조가 끝내 답하지 않아도(hang) 잠긴 채로 두지 않는다 — 상한이 지나면 실패로 풀고 늦게 온 답은 버린다 (사소 7)
    const TIMEOUT = {};
    let timer = null;
    const text = await Promise.race([
      callAuxLLM(prompt, sheetMod.updateBudget(cfg, targets), null, { quiet: true }),
      new Promise((res) => { timer = setTimeout(() => res(TIMEOUT), sheetCallMs); }),
    ]);
    clearTimeout(timer);
    if (text === TIMEOUT) {
      say({ state: 'fail', ids, missing, msg: `보조 모델이 ${Math.round(sheetCallMs / 1000)}초 안에 응답하지 않았어요 — 칸은 그대로, [지금 갱신]으로 다시` });
      await sheetClearDue(job);
      return { ok: false, why: 'timeout' };
    }
    if (!text || typeof text !== 'string') {
      say({ state: 'fail', ids, missing, msg: text && text.blocked ? '이 환경은 플러그인 직접 호출이 막혀 시트 갱신을 못 불러요 (루아 브리지 경유는 다음 판)' : '보조 모델 호출이 실패했어요 — 칸은 그대로' });
      await sheetClearDue(job);
      return { ok: false, why: 'call' };
    }
    const obj = engine.extractJsonObject(text, 'sheets');
    if (!obj || !obj.sheets || typeof obj.sheets !== 'object') {
      say({ state: 'fail', ids, missing, msg: '보조 응답을 못 읽었어요 — 칸은 그대로' });
      await sheetClearDue(job);
      return { ok: false, why: 'parse' };
    }
    const r = sheetMod.sanitizeUpdate(obj, targets);
    const tIds = targets.map((t) => t.id);
    const STALE_MSG = '그사이 응답이 바뀌어(리롤·삭제) 갱신 결과를 버렸어요';
    if (job.stale) { sheetStatusIfCurrent(job, { state: 'late', ids, missing, msg: STALE_MSG }); return { ok: false, why: 'stale' }; }
    if (job.late || job.sess !== session || job.key !== charKey) {
      sheetStatusIfCurrent(job, { state: 'late', ids, missing, msg: '갱신 결과가 늦게 와서 버렸어요 — [지금 갱신]으로 다시' });
      return { ok: false, why: 'stale' };
    }
    if (manual) {
      if (turnBusy) { say({ state: 'late', ids, missing, msg: '그사이 턴이 시작돼 결과를 버렸어요 — 응답 뒤 다시' }); return { ok: false, why: 'busy' }; }
      const changed = sheetMod.applyUpdate(session.current, tIds, r.updates, { turn: session.current.meta.turn - 1, outIndex, why: '손으로' });
      await persistCurrent();
      say({ state: 'done', ids: tIds, changed, dropped: r.dropped, trimmed: r.trimmed, missing, unseen });
      return { ok: true, changed };
    }
    // 부른 세션의 저장소로만 읽고 쓴다 — 읽는 사이(await) 채팅이 바뀌면 그 채팅 저장소에 이 채팅 상태를 쓰던 구멍 (최종 검토)
    const sess = job.sess;
    const out = await sess.store.load('out', job.outIndex);
    if (job.stale || job.late || sess !== session || job.key !== charKey
      || !out || !out.meta || !out.meta.sheetDue || out.meta.sheetDue.token !== job.due.token || lastOutIndex !== job.outIndex) {
      sheetStatusIfCurrent(job, { state: 'late', ids, missing, msg: STALE_MSG });
      return { ok: false, why: 'stale' };
    }
    const changed = sheetMod.applyUpdate(out, tIds, r.updates, { turn: job.due.turn, outIndex: job.outIndex, why: (job.due.why || []).join(' · ') });
    delete out.meta.sheetDue;
    await sess.store.save('out', job.outIndex, out);
    if (sess === session && sess.current && lastOutIndex === job.outIndex) {
      sess.current.sheets = JSON.parse(JSON.stringify(out.sheets));
      if (sess.current.meta) delete sess.current.meta.sheetDue;
    }
    say({ state: 'done', ids: tIds, changed, dropped: r.dropped, trimmed: r.trimmed, missing, unseen });
    console.log('[simcore] 시트 갱신:', tIds.join(', '), '· 바뀐 칸', changed.length, r.dropped.length ? '· 버림 ' + r.dropped.join(',') : '', r.trimmed.length ? '· 자름 ' + r.trimmed.join(',') : '');
    return { ok: true, changed };
  }

  /** 패널 [지금 갱신] — 턴 밖에서 바로, 지금 상태 기준. 턴 진행·다른 갱신 중엔 안 받는다 */
  async function sheetRunNow(id) {
    await loadForCurrentChar();
    // 자리를 같이 들고 간다 — 전송 훅이 이 갱신을 기다릴지 가른다 (같은 채팅의 다음 턴만 기다린다). 읽은 뒤에 바쁨을 본다(읽는 사이 턴이 시작될 수 있다)
    const chaIdx = await Risuai.getCurrentCharacterIndex();
    const chatIdx = await Risuai.getCurrentChatIndex();
    if (!session || turnBusy || sheetRun) return { ok: false, why: 'busy' };
    return sheetStart({ manual: true, ids: [id], sess: session, key: charKey, chaIdx, chatIdx, outIndex: lastOutIndex });
  }

  // ── 패널 시트 카드 (설계 §14) — 칸 보기·손으로 고치기·↩ 되돌리기·[지금 갱신]. db는 안 부른다(페르소나는 사본) ──
  /** 카드 본문 HTML (순수 — 배수구로 테스트). cfg가 없으면 '' */
  // busy: 'turn'(또는 true) = 턴 진행 중, 'sheet' = 시트 갱신 중 — 잠그는 건 같고 안내가 다르다 (턴이 아닐 때 "턴이 진행 중"이라 하던 것, 사소 7)
  function sheetPanelHtml({ cfg = sheetMod.sheetsConfig(schema), state = session?.current, sources = {}, status = sheetStatusFor(session), busy = false } = {}) {
    if (!cfg) return '';
    const sh = state?.sheets || {};
    const esc = escapeText;
    const WHERE = { desc: '카드 설명', lore: '로어북', chatlore: '채팅 로어북', persona: '페르소나' };
    const ids = [...new Set([...Object.keys(sources), ...Object.keys(sh.slots || {}), ...Object.keys(sh.seen || {})])];
    const out = [];
    if (busy) out.push(`<div class="sc-sheet-status late">${esc(busy === 'sheet' ? '⏳ 시트 갱신이 끝나면 다시 눌러요' : TURN_BUSY_MSG)}</div>`);
    if (status && status.state && status.state !== 'idle') {
      const head = { running: '⏳ ', done: '✓ 갱신했어요', fail: '⚠ ', late: '⚠ ', skip: 'ℹ ' }[status.state] || '';
      const extra = [];
      if (status.trimmed?.length) extra.push(`✂ 손질 ${status.trimmed.length}건`);
      if (status.dropped?.length) extra.push(`⛔ 버림 ${status.dropped.length}건`);
      if (status.missing?.length) extra.push(`원본 못 읽음: ${status.missing.join(', ')}`);
      if (status.unseen?.length) extra.push(`⚠ 마커를 못 본 시트: ${status.unseen.join(', ')} — 프롬프트에 실려야 칸이 보여요`);
      out.push(`<div class="sc-sheet-status ${esc(status.state)}">${esc(head + (status.msg || ''))}${extra.length ? ' · ' + esc(extra.join(' · ')) : ''}</div>`);
    }
    if (!ids.length) {
      out.push('<p class="muted">아직 찾은 시트가 없어요 — 시트 본문 끝에 <code>⟦시트:이름⟧</code> 한 줄을 붙이세요 (편집기 [시트] 탭에서 복사).</p>');
      return out.join('');
    }
    const own = sheetMod.own;   // 시트 이름이 열쇠 — 물려받은 이름(toString 등)이 함수를 집지 않게
    const memo = sheetMemo();   // 전송 때 페르소나까지 뒤져 본 시트 (사소 13 — 모듈 로어북 시트는 보내도 원본이 안 생긴다)
    const MODULE_HINT = '모듈 로어북의 시트는 원본을 못 읽어요 (카드나 채팅 로어북으로 옮기면 돼요)';
    for (const id of ids) {
      const src = own(sources, id) || [];
      const where = src.length
        ? src.map((x) => (WHERE[x.where] || x.where) + ((x.where === 'lore' || x.where === 'chatlore') ? ` '${x.label}'` : '')).join(' · ')
        : (memo.missing.has(id)
          ? `⚠ 원본을 못 찾음 — 카드 설명·로어북·채팅 로어북·페르소나 어디에도 없어요 · ${MODULE_HINT}`
          : `⚠ 원본을 못 찾음 — 페르소나 시트면 이 채팅에서 한 번 보낸 뒤에 보여요 · ${MODULE_HINT}`);
      const frame = sheetMod.frameFor(cfg, id);
      const slots = own(sh.slots, id) || {};
      const last = own(sh.last, id);
      const recent = status?.state === 'done' && Array.isArray(status.changed) ? status.changed.filter((c) => c.id === id) : [];
      const dis = (x) => (x ? ' disabled' : '');
      out.push(`<div class="sc-sheet">`
        + `<div class="sc-sheet-head"><span class="sc-sheet-name">🪪 ${esc(id)}</span>`
        + `<button type="button" class="sc-sheet-btn" data-act="sheet-undo" data-sheet="${esc(id)}"${dis(busy || !own(sh.prev, id))}>↩ 되돌리기</button>`
        + `<button type="button" class="sc-sheet-btn" data-act="sheet-run" data-sheet="${esc(id)}"${dis(busy || !src.length)}>지금 갱신</button></div>`
        + `<div class="sc-sheet-meta">${esc(where)} · ${esc(last ? `${last.turn}턴 · ${last.why || '-'}` : '아직 갱신 전')}</div>`
        + (recent.length ? `<div class="sc-sheet-diff">${recent.map((c) => esc(`${c.slot}: ${c.from || '(없음)'} → ${c.to || '(비움)'}`)).join('<br>')}</div>` : '')
        + frame.map((s) => `<label class="sc-sheet-slot"><span>${esc(s.id)}</span><textarea rows="2" maxlength="${s.max}" data-sheet="${esc(id)}" data-slot="${esc(s.id)}"${dis(busy)}>${esc(typeof own(slots, s.id) === 'string' ? slots[s.id] : '')}</textarea></label>`).join('')
        + '</div>');
    }
    return out.join('');
  }

  let sheetCardSeq = 0;
  let sheetWired = false;
  /** 현황 카드 그리기 — renderPanel이 부른다. 원본 목록은 카드·채팅을 읽고 페르소나는 사본만 */
  async function renderSheetsCard() {
    const card = document.getElementById('sc-sheets-card');
    const body = document.getElementById('sc-sheets');
    if (!card || !body) return;
    const cfg = session && sheetMod.sheetsConfig(schema);
    if (!cfg) { card.style.display = 'none'; return; }
    card.style.display = '';
    const seq = ++sheetCardSeq;
    let sources = {};
    try {
      const char = await Risuai.getCharacter();
      const chat = await Risuai.getChatFromIndex(await Risuai.getCurrentCharacterIndex(), await Risuai.getCurrentChatIndex());
      sources = collectSheetSources(char, chat, await sheetPersonaCopy());
    } catch { /* 못 읽으면 칸만 */ }
    if (seq !== sheetCardSeq) return;   // 더 새 그리기가 있다
    body.innerHTML = sheetPanelHtml({ cfg, state: session?.current, sources, status: sheetStatusFor(session), busy: turnBusy ? 'turn' : (sheetRun ? 'sheet' : false) });
    const badge = document.getElementById('sc-sheets-badge');
    if (badge) badge.textContent = `${Object.keys(sources).length}장`;
    if (sheetWired) return;
    sheetWired = true;
    body.addEventListener('click', async (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-act]') : null;
      if (!btn || btn.disabled) return;
      const id = btn.getAttribute('data-sheet');
      btn.disabled = true;
      if (btn.getAttribute('data-act') === 'sheet-run') await sheetRunNow(id);
      else if (btn.getAttribute('data-act') === 'sheet-undo') await sheetUndo(id);
      renderPanel();
    });
    body.addEventListener('change', async (ev) => {
      const ta = ev.target;
      if (!ta || ta.tagName !== 'TEXTAREA' || !ta.getAttribute('data-sheet')) return;
      const ok = await sheetSetSlot(ta.getAttribute('data-sheet'), ta.getAttribute('data-slot'), ta.value);
      if (!ok && turnBusy) sheetStatus({ state: 'late', msg: TURN_BUSY_MSG });
      renderPanel();
    });
  }

  /** ↩ 마지막 갱신 되돌리기 (한 단계) — 턴 진행 중엔 안 받는다 */
  async function sheetUndo(id) {
    await loadForCurrentChar();
    if (!session?.current || turnBusy) return false;
    const ok = sheetMod.undoLast(session.current, id);
    if (ok) await persistCurrent();
    return ok;
  }

  // 테스트·디버그 배수구 (__simcoreDrainTurn 선례)
  try {
    globalThis.__simcoreSheet = {
      collectSheetSources, sheetPersonaCopy, forgetPersonaMem: () => { sheetPersonaMem = null; },
      setSlotNow: sheetSetSlot,
      armNow: async (id) => { await loadForCurrentChar(); const r = session ? session.toggle(id) : null; await persistCurrent(); return r; },
      runSheetUpdate, waitSheetRun, sheetRunNow, status: () => lastSheet, setWaitMs: (ms) => { sheetWaitMs = ms; }, sheetPanelHtml, sheetUndo, slotNow: sheetSlotNow,
      current: async () => { await loadForCurrentChar(); return session ? session.current : null; },
      // 사소함 수정 (2026-11-28) — 보조 호출 상태줄·출력 상한·응답 없는 호출 상한
      callAux: (p, n) => callAuxLLM(p, n), auxStatus: () => lastAux, auxCapNow,
      setCallMs: (ms) => { sheetCallMs = ms; }, running: () => !!sheetRun,
    };
  } catch { /* 전역이 막힌 환경 */ }
  // ── 동적 시트 끝 ──

  // 건 훅을 적어 두었다가 물러날 때 거둔다 (v1.60.0) — 리수는 플러그인을 갈아 끼울 때 옛 훅을 안 지운다. 없어진 우리를 기다리느라, 업데이트한 뒤 새로고침할 때까지 답이 안 왔다
  const hooked = [], hook = Object.fromEntries(['addRisuScriptHandler', 'addRisuReplacer'].map((add) => [add, async (name, f) => { await Risuai[add](name, f); hooked.push([add.replace('add', 'remove'), name, f]); }]));

  await hook.addRisuScriptHandler('input', async (content) => {
    turnNo++;   // 새 유저 글 (v1.59.0) — 뒤에서 돌던 [다시 반영]은 여기서부터 낡은 것이다
    // 리수는 답을 만드는 동안 새 글을 안 받는다 — 확정을 기다리는 응답이 아니면 앞 턴은 답 없이 끝난 것이다(오류 · 정지). 아래 로드가 앞 응답의 상태로 되세운다
    if (!outSettle && !outSettleRunning) { if (turn) turn.done = true; turnBusy = false; }
    try {
      if (auxRedo?.landing) await auxRedo.landing;   // 막 적고 있는 [다시 반영]의 결과 위에 명령을 얹는다
      if (!content || !content.trim()) return content;
      const hasCmd = content.includes('/');
      // 낱말 자동 무장(v1.7.7)은 '/' 없는 글도 봐야 한다 — 스키마에 keywords가 없으면 전처럼 바로 돌려준다
      if (!hasCmd) { await loadForCurrentChar(); if (!(schema?.actions || []).some((a) => Array.isArray(a.keywords) && a.keywords.length)) return content; }
      else await loadForCurrentChar();
      if (!inView() || !schema) return content;
      const settling = !!(outSettle || outSettleRunning);
      await flushOutputSettle();   // 미확정 스트리밍 턴이 있으면 그 결과 위에 명령을 얹는다
      await waitSheetForRequest({ pendingUser: true }); // 동적 시트 (v1.27.0) — 진행 중인 갱신이 out에 얹힌 뒤에 명령을 얹는다 (상한 뒤엔 옛 칸, 그 응답을 지운 뒤면 안 기다림)
      if (settling) await loadForCurrentChar();   // 기다리는 사이 그 응답을 지웠으면 남은 글에 다시 선다 (v1.59.0)
      turnProcessedKey = null;     // 새 유저 글 = 새 턴 (v1.14.10 — replacer 권한이 거부된 환경에선 beforeRequest가 안 돌아 영영 안 풀렸다)
      const persist = async () => {
        await persistCurrent();
        const chaIdx = await Risuai.getCurrentCharacterIndex();
        const chatIdx = await Risuai.getCurrentChatIndex();
        await mirrorVars(chaIdx, chatIdx);
        if (panelBuilt) renderPanel();
      };
      // ⓪-1 낱말 자동 무장 (v1.7.7) — 유저 글에 액션 낱말이 있으면 버튼 없이 그 턴에 켠다
      let touched = false;
      // 명령 줄(/액션 X 등)은 낱말 판정에서 뺀다 (v1.14.10 — '/액션 X'의 라벨 낱말이 먼저 켜고 명령이 도로 껐다)
      // hold 낱말 창 (v1.14.12) — 로어북 스캔 깊이처럼 최근 메시지(앞 4개 + 이번 글)에 낱말이 있는 동안만 hold를 켜 둔다.
      // 채팅을 못 읽으면(placeholder·오류) 창을 모르는 것으로 넘겨 끄지 않는다
      let recent = null;
      if ((schema.actions || []).some((a) => a && a.mode === 'hold' && Array.isArray(a.keywords) && a.keywords.length)) {
        try {
          const c0 = await Risuai.getChatFromIndex(await Risuai.getCurrentCharacterIndex(), await Risuai.getCurrentChatIndex());
          if (c0 && !c0._placeholder && Array.isArray(c0.message)) recent = c0.message.slice(-4).map((m) => engine.dropThoughts(stripMarkers(String(m?.data ?? ''))));
        } catch {}
      }
      const kw = engine.autoArmActions(schema, session.current, content.split('\n').filter((l) => !/^[ \t]*\//.test(l)).join('\n'), { recent });
      if (kw.armed.length || kw.released.length) { session.current = kw.state; touched = true; }
      if (kw.armed.length) console.log('[simcore] 낱말 무장', kw.armed.join(', '));
      if (kw.released.length) console.log('[simcore] 낱말 창에서 사라져 hold 해제', kw.released.join(', '));
      if (kw.skipped.length) console.log('[simcore] 낱말 무장 건너뜀', kw.skipped.map((x) => `${x.id}(${x.reason})`).join(', '));
      if (!hasCmd) { if (touched) await persist(); return content; }
      const r = engine.applyChatCommands(schema, session.current, content);
      // ⚠ 상태가 안 바뀌어도 **엔진이 우리 명령으로 알아본 줄**은 답을 돌려줘야 한다.
      // 도움말(`/날짜`), 오류('읽을 수 없음'), 거부('쿨다운') 응답이 전부 여기 온다 —
      // applied 개수로 끊고 있어서 그것들이 통째로 버려졌고, 유저 글 '/날짜'가 그대로
      // 모델에게 나갔다(실측: "인풋에 치니 그냥 채팅이 보내진다"). 모르는 명령은 엔진이
      // 손대지 않으므로 text가 달라졌다 = 우리 명령이었다는 뜻이다.
      if (!r.applied.length) { if (touched) await persist(); return r.text !== content ? r.text : content; }
      session.current.vars = r.vars;
      if (r.msgr) session.current.msgr = r.msgr;   // /액션으로 즉시 처리한 것이 톡방 알림을 냈다 (v1.59.0)
      // /선택은 기록만 — 집행은 다음 전송 단계(sendPhase)가 한다. pre 스냅샷에 실려 리롤에도 산다.
      if (r.pick != null) session.current.meta = { ...session.current.meta, pendingChoicePick: r.pick };
      // /액션이 무장을 바꿨으면 meta 통째로 반영 (toggleAction이 만든 새 meta)
      if (r.meta) session.current.meta = r.pick != null ? { ...r.meta, pendingChoicePick: r.pick } : r.meta;
      // /시트 (v1.27.0) — 깃발만. meta 통째 반영(/액션) 뒤에 얹어야 같은 글의 /액션이 지우지 않는다. 갱신은 이번 응답 뒤
      if (r.sheetAsk) {
        const q = Array.isArray(session.current.meta?.sheetQueue) ? session.current.meta.sheetQueue : [];
        session.current.meta = { ...session.current.meta, sheetQueue: [...q, { ids: r.sheetAsk.ids, why: '명령' }] };
      }
      await persist();
      console.log('[simcore] 채팅 명령', r.applied.map((a) => `${a.id} ${a.how}`).join(', '));
      return r.text;
    } catch (e) {
      console.log('[simcore] 채팅 명령 오류:', e.message);
      return content;
    } finally { typed = spotOfView() ?? { sess: null, sig: lastSwitchSig }; }
  });

  // ⚠ 이 훅은 메인 생성에만 걸리는 게 아니다. 리수는 앱에서 나가는 **모든** 요청에
  // `replacer(formated, model)`로 부르고, model은 'model'|'submodel'|'memory'|'emotion'|
  // 'translate'|'otherAx' 중 하나다. 즉 모듈의 루아 axLLM('otherAx')도, 다른 플러그인의
  // runLLMModel도, 번역·요약도 전부 여기를 지나간다. type을 안 보면 남의 프롬프트에
  // 우리 상태 블록을 얹어 그 기능을 죽이고, onSend까지 불러 우리 턴을 몰래 넘기게 된다.
  // ── 막간: 페르소나 칸 걷어내기 (v1.5.0) ───────────────────
  // 지시문만으로도 대개 되지만, 페르소나 원문이 프롬프트에 남아 있으면 모델이 주인공을 자꾸
  // 무대로 끌어온다 (유저: "페르소나가 존재하면 억지로 계속 등장시켜서"). 유저가 손으로 하던
  // "프롬프트 토글에서 페르소나 칸 빼기"를 막간 액션이 켜진 턴에만 대신한다.
  // 실패(db 권한 거부·문구 불일치)는 조용히 넘어간다 — 지시문이 여전히 일을 한다.

  /**
   * 리수가 이 채팅의 프롬프트에 쓰는 페르소나 — 채팅에 묶인 페르소나(chat.bindedPersona)가 먼저다:
   * 캐릭터 전용 목록 → 전역 목록, 어디에도 없으면 전역 선택 (리수 personaScopes.getEffectivePersona와 같은 순서).
   * 전역 선택만 보면 채팅마다 페르소나를 묶어 쓰는 유저는 엉뚱한 페르소나를 읽는다 — 막간이 못 걷어내고, 페르소나 시트는 원본을 못 찾았다 (나루토봇 실기 2026-11-28)
   */
  function pickPersona(db, char, chat) {
    const list = Array.isArray(db?.personas) ? db.personas : [];
    const bound = typeof chat?.bindedPersona === 'string' ? chat.bindedPersona : '';
    if (bound) {
      const hit = (Array.isArray(char?.personas) ? char.personas : []).find((p) => p && p.id === bound)
        || list.find((p) => p && p.id === bound);
      if (hit) return hit;
    }
    return typeof db?.selectedPersona === 'number'
      ? list[db.selectedPersona]
      : (list.find((p) => p && (p.id === db?.selectedPersona || p.name === db?.selectedPersona)) ?? list[0]);
  }

  async function readPersonaText(chat) {
    if (personaCache) return personaCache.text;
    let text = '';
    try {
      const db = await Risuai.getDatabase(['personas', 'selectedPersona']);
      const sel = pickPersona(db, await Risuai.getCharacter(), chat);
      text = String(sel?.personaPrompt ?? sel?.desc ?? '').trim();
    } catch (e) { console.log('[simcore] 페르소나 읽기 실패:', e.message); }
    personaCache = { text };
    return text;
  }

  /**
   * 이 요청을 보낸 채팅 { sess, chaId, chaIdx, chatIdx, chat } — 심코어 봇의 것이 아니면 null (v1.59.0). 프롬프트를 짜는 동안(장기기억 요약이면 몇십 초) 유저가 다른 채팅으로
   * 갔을 수 있다. 방금 글을 쓴 채팅이 따로 있고 그 글이 실렸으면 그 채팅, 보이는 채팅의 유저 글이 틀림없이 실린 것이 아니고 막 떠나온 채팅의 끝(유저 글)이 더 뒤에 실렸으면 그 채팅(리롤을 누르고 옮겼다)이 주인이다.
   * 짧은 글만 맞고 견줄 앞 글이 없으면, 그 글의 답을 받은 적이 있을 때만(떼어 냈으니 리롤이다) 떠나온 채팅으로 본다
   */
  async function requestSpot(messages) {
    const all = (messages ?? []).map((m) => (typeof m?.content === 'string' ? m.content : '')).join('\n'), plain = (m) => engine.dropThoughts(stripMarkers(String(m?.data ?? ''))).trim();
    // 2 = 틀림없다(긴 글이거나 앞 응답까지 실렸다) · 1 = 짧은 글("응")만 맞고 견줄 앞 응답이 없다 · 0 = 안 실렸다
    const carried = (chat) => { const ms = (chat?.message ?? []).filter((m) => m && !m.isComment && !m.disabled), a = plain(ms.at(-1)).slice(0, 60), b = plain(ms.slice(0, -1).reverse().find((m) => m.role === 'char')).slice(0, 40); return !a || !all.includes(a) ? 0 : a.length >= 12 || (b.length >= 12 && all.includes(b)) ? 2 : b ? 0 : 1; };
    let here = null;
    for (let k = 0; k < 2 && session && !here; k++) {
      const at = spotOfView(), chat = at && await Risuai.getChatFromIndex(at.chaIdx, at.chatIdx);
      if (at && isChatOf(at.sess, chat)) here = { ...at, chat }; else { charKey = null; await loadForCurrentChar(); }   // 읽는 사이 같은 자리에 다른 채팅이 왔다
    }
    if (here && typed?.sess && sameChat(typed.sess, here.sess)) return here;
    const sure = here ? carried(here.chat) : 0;
    if (typed && !typed.sess && (!here || typed.sig !== viewSig) && sure < 2) return null;   // 심코어를 안 쓰는 채팅에서 쓴 글이다
    const owns = async (at, need) => { if (!at?.sess || sameChat(at.sess, here?.sess)) return null; const chat = await turnSpot(at); return chat?.message?.at(-1)?.role === 'user' && carried(chat) >= need ? { ...at, chat } : null; };
    const mine = await owns(typed, sure === 2 ? 2 : 1);
    const asks = sure === 2 && here.chat.message.at(-1)?.role === 'user', at = (f) => messages.map((m) => typeof m?.content === 'string' && f(m.content, m.role)).lastIndexOf(true);
    // 그 유저 글이 앞 응답 뒤에 한 칸으로 통째로 실렸나 — "간다"는 "간다 가자"에도, 맨 앞의 "간다"에도 들어 있다
    const whole = (chat) => { const s = plain(chat.message.at(-1)), b = plain(chat.message[lastReplyAt(chat.message)]).slice(0, 40); const j = b ? at((x) => x.includes(b)) : -1; return !!s && (!b || j >= 0) && at((x, role) => role === 'user' && x.trim() === s) > j; };
    if (mine || (asks && whole(here.chat))) return mine ?? here;
    const gone = left && Date.now() - left.at < 600000 ? await owns(left, 1) : null;
    if (!gone) return here;
    if (!here) {   // 심코어를 안 쓰는 채팅을 보고 있다 — 거기서 리롤한 것인가
      const [chaIdx, chatIdx] = String(await readSwitchSig()).split(':').map(Number), chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      if (chat?.message?.at(-1)?.role === 'user' && whole(chat)) return null;
    }
    if (asks) return whole(gone.chat) ? gone : here;
    const end = (chat) => { const s = plain((chat.message ?? []).filter((m) => m && !m.isComment && !m.disabled).at(-1)).slice(0, 60); return all.lastIndexOf(s) + s.length; };   // 둘 다 실렸으면(분기 · 복사한 채팅) 더 뒤에 실린 쪽
    if (carried(gone.chat) === 2) return sure === 2 && end(gone.chat) <= end(here.chat) ? here : gone;
    return (sure === 0 || end(gone.chat) > end(here.chat)) && (gone.popped ?? gone.last) > await replySpot(gone.sess, gone.chat.message) ? gone : here;
  }

  /** 프롬프트에서 페르소나 원문을 지운다. 반환: 손질된 배열 (빈 껍데기 메시지는 빠진다) */
  async function stripPersona(messages, chat) {
    const txt = await readPersonaText(chat);
    // 짧은 페르소나("나는 김철수다.")를 지우려다 남의 문장까지 도려낼 수 있다 — 길이로 문턱을 둔다
    if (!txt || txt.length < 24) {
      if (txt) console.log('[simcore] 막간: 페르소나 문구가 너무 짧아 제거 생략 — 지시문만 나갑니다');
      return messages;
    }
    let hit = 0;
    // 마지막 유저 메시지(이번 입력)는 건드리지 않는다 — 우리가 지울 것이 있을 자리가 아니다
    const lastUserIdx = messages.map((m) => m?.role).lastIndexOf('user');
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (!m || i === lastUserIdx || typeof m.content !== 'string') continue;
      if (!m.content.includes(txt)) continue;
      m.content = m.content.split(txt).join('').replace(/\n{3,}/g, '\n\n').trim();
      hit++;
    }
    if (!hit) { console.log('[simcore] 막간: 프롬프트에서 페르소나 문구를 못 찾음 — 지시문만 나갑니다'); return messages; }
    // 페르소나만 들어 있던 칸은 빈 껍데기가 된다 — 빈 content는 일부 API가 거부하므로 통째로 뺀다
    return messages.filter((m) => !(m && typeof m.content === 'string' && !m.content.trim()));
  }

  canWrite().then((ok) => { if (!ok) console.log('[simcore] 쓰기 권한이 막혀 있음 —', WRITE_OFF_HOW); });   // 아래 권한과 한 창에 같이 묻게 기다리지 않는다 (v1.72.1)
  await hook.addRisuReplacer('beforeRequest', async (messages, type) => {
    // 마커 제거만 전 타입 공통 — ⟦simcore:N⟧이 모듈의 줄번호 계산이나 번역문에 새면 안 된다.
    // try 바깥이므로 여기서 던지면 앱의 모든 요청이 죽는다. 타입을 확인하고 만진다.
    // 번역 요청만은 뗀 번호를 기억해 둔다 — afterRequest가 결과 끝에 도로 붙인다 (v1.10.2).
    // 떼기 전에 찾고, 뗀 뒤에 올린다(대기열의 열쇠·지문은 뗀 글 기준 — 재시도는 뗀 배열로 다시 온다).
    // 장기기억 요약만은 떼기 전에 그 응답의 시각 도장으로 바꾼다 (v1.18.3) — 못 바꾼 마커는 거기서 같이 지운다(여러 메시지를 이은 글이라).
    let trFound = null;
    if (type === 'translate') { try { trFound = trFindMarker(messages); } catch { trFound = null; } }
    if (type === 'memory') {
      try {
        const n = await stampMemoryRequest(messages);
        if (n) console.log(`[simcore] 장기기억 요약 요청에 이야기 시각 ${n}개`);
      } catch (e) { console.log('[simcore] 요약 시각 도장 실패:', e?.message ?? e); }
    }
    // 표지가 든 메시지만 손댄다 (v1.22.1) — 전엔 모든 요청의 모든 메시지에 stripMarkers를 돌려 끝 공백까지 잘랐다.
    // 심코어가 없는 봇·남의 플러그인 요청까지 다듬는 것이라 금지 #1(우리 턴이 아닌 요청은 안 만진다)에 어긋났다. 잘린 꼬리도 '⟦'로 시작한다
    for (const m of messages ?? []) {
      if (m && typeof m.content === 'string') m.content = vnMod.dropCues(m.content);   // 무대 지시는 화면에만 듣는다 (v1.38.0)
      if (m && typeof m.content === 'string' && m.content.includes('⟦')) m.content = stripMarkers(m.content);
    }
    if (trFound) { try { trRemember(messages, trFound); } catch (e) { console.log('[simcore] 번역 마커 기억 실패:', e?.message ?? e); } }
    if (type !== 'model') messages = sheetStripAll(messages); // 동적 시트 마커 — 남의 요청엔 칸을 안 끼우고 떼기만 (v1.27.0)
    if (type !== 'model') return messages;   // 우리 턴이 아닌 요청엔 아무것도 얹지 않는다

    // 내장 AI 생성의 메인 모델 경로(callGenLLM 'main') — 우리가 만든 요청이다.
    // 상태 블록도 정산(onSend·turnBusy)도 없이 통과시킨다. 이게 없으면 자기 요청을
    // 진짜 턴으로 알고 턴을 몰래 넘긴다 (v0.37.2 자기 정산 함정의 거울상).
    if ((messages ?? []).some((m) => m && typeof m.content === 'string' && m.content.includes(GEN_SENTINEL))) {
      for (const m of messages) {
        if (m && typeof m.content === 'string' && m.content.includes(GEN_SENTINEL)) {
          m.content = m.content.split(GEN_SENTINEL).join('').trim(); // 식별표는 모델에게 안 보낸다
        }
      }
      return sheetStripAll(messages); // 편집기 생성 요청 — 봇 컨텍스트에 실린 시트 마커는 떼기만 (v1.27.0)
    }

    // 직전 턴의 스트리밍 확정이 남아 있으면 먼저 정산한다 — onSend가 그 위에 서야 한다.
    // turnBusy를 세우기 **전에** (v1.14.10 — 확정의 finally가 turnBusy를 내려 새 턴 내내 가드가 꺼졌다)
    try { await waitSheetForRequest(); } catch { /* 동적 시트 (v1.27.0) — 이미 돌던 갱신(버튼 등)을 기다린다 (상한 뒤엔 옛 칸으로 · 리롤·다른 채팅·턴 아닌 요청은 안 기다림) */ }
    if (adopting) await adopting;   // 못 본 분기가 원본의 지금 값을 베끼는 중이다 — 전송이 그것을 바꾸기 전에
    try { await flushOutputSettle(); } catch (e) { console.log('[simcore] 확정 정산 실패:', e.message); }
    const held = [turnBusy, turnBusyAt], prior = turn;
    turn = null;   // 여기서 오류가 나도 이 응답을 앞 턴의 자리에 적지 않게 (v1.59.0)
    turnBusy = true; turnBusyAt = Date.now();
    try {
      // 호출부(리수 request.ts)에 try/catch가 없다 — 여기서 던지면 요청 자체가 죽는다
      await waitSheetForRequest(); // 동적 시트 (v1.27.0) — 방금 확정(스트리밍)이 건 갱신까지 기다린다 (상한 · 가리는 것은 위와 같다)
      if (auxRedo?.landing) await auxRedo.landing;
      lastSettledKey = null;   // 새 턴 — 리롤이 같은 자리(outIndex)를 다시 쓸 수 있게 걸쇠 해제
      turnProcessedKey = null; // 턴당 1회 정산 가드도 새 턴에 푼다 (v1.7.5) — 리롤이 같은 자리를 다시 굴릴 수 있게
      await loadForCurrentChar();
      // 심코어를 안 쓰는 캐릭터의 요청 — 그 응답도 안 건드린다 (v1.59.0: 전엔 답이 올 때 보고 있던 심코어 채팅의 턴으로 처리했다)
      const spot = await requestSpot(messages);
      if (!spot) { typed = null; turn = prior; nonTurnRequest = true; [turnBusy, turnBusyAt] = held; if (!session) turnBusy = false; return messages; }

      // sendIndex = 보낸 채팅의 메시지 수 - 1 (방금 추가된 유저 메시지)
      // [live-test] 리롤 시 이 값이 원래 전송과 같게 나오는지 확인 (마지막 char 제거 후 재전송이므로 같아야 함)
      const { sess, chaIdx, chatIdx, chat } = spot, schema = sess.schema;   // 이 아래의 스키마는 보낸 채팅의 것 (v1.59.0)
      const sendIndex = Math.max(0, (chat?.message?.length ?? 1) - 1);
      // 진짜 턴은 "채팅 마지막 메시지가 user"일 때뿐 (v1.14.10) — 루아 LLM()·이어쓰기·요청 미리보기도 type 'model'로 여기를 지난다.
      // 전엔 그것들에 전송 단계를 돌려 유령 턴(무장 소비·이벤트 발동·턴 +1)이 생기고 다음 진짜 턴이 그 위에 또 돌았다
      const userMsg = chat?.message?.[sendIndex];
      if (!userMsg || userMsg.role !== 'user') {
        turn = prior; nonTurnRequest = true; [turnBusy, turnBusyAt] = held;   // 돌던 [다시 반영]의 잠금은 그대로 (v1.59.0)
        console.log('[simcore] 턴이 아닌 model 요청(마지막 메시지가 ' + (userMsg?.role ?? '없음') + ') — 정산·상태 블록 없이 통과');
        return sheetInsert(messages, sess.current, schema); // 시트 칸은 읽기 전용이라 그대로 끼운다 (v1.27.0)
      }
      nonTurnRequest = false;

      // 전투 안무 (v1.6.0) — 유저 입력 길이로 맡김/내 수를 가른다. 굴림에는 안 쓰인다 (리롤 안정)
      // 유저 글은 채팅 메시지에서 (v1.14.10 — 프롬프트 배열의 마지막 user는 프리셋의 후첨·탈옥 블록일 수 있어 본문 선택을 놓치고 그 블록을 대체문으로 덮었다)
      const userText = typeof userMsg.data === 'string' ? stripMarkers(userMsg.data) : '';
      const lastUser = [...messages].reverse().find((m) => m && m.role === 'user' && typeof m.content === 'string' && m.content.trim() === userText.trim())
        || [...messages].reverse().find((m) => m && m.role === 'user');
      // 마지막 char 메시지의 마커가 번호와 어긋나면(중간 삭제) 전송 전에 시간선을 맞춘다 (v1.14.7, v1.14.10 멱등). 답을 못 받은 유저 글 · 분기 주석이 사이에 있어도 (v1.59.0)
      const prev = lastReplyAt(chat.message.slice(0, sendIndex));
      const lifted = spot.popped ?? (spot.last > (await replySpot(sess, chat.message)) ? spot.last : null);   // 리롤이 떼어 낸 응답
      const off = await realignTimeline(chat, prev, '전송', { rewrite: false, sess, next: sendIndex + 1, popped: lifted });
      // 동적 시트 (v1.27.0) — 이번 프롬프트에 실린 시트를 send 상태에 적고, 카드·채팅에 원본이 없는 마커가 있으면 페르소나를 읽는다(db — 전송 때만)
      // 리수 재시도(requestRetrys·금지어)는 이미 바꾼 그 배열로 다시 온다 — 마커가 칸으로 바뀌어 있어 다시 모으면 빈다. 지난 블록이 남아 있으면 재시도다 (사소 1)
      const sheetRetry = !!lastPromptBlock && (messages ?? []).some((m) => m && m.role === 'system' && m.content === lastPromptBlock);
      const seenKey = `${sess.store.p}|${sendIndex}`;
      let seenSheets = sheetSeenIn(messages);
      if (sheetRetry && lastSheetSeen && lastSheetSeen.key === seenKey) seenSheets = lastSheetSeen.ids.slice();
      lastSheetSeen = { key: seenKey, ids: seenSheets.slice() };
      if (sheetMod.sheetsConfig(schema) && sess === session) await sheetMaybeReadPersona(seenSheets, chat);
      const missed = !!sess.current?.meta?.auxMiss || !!auxRedoNote || swiped;
      turn = { sess, chaId: spot.chaId, chaIdx, chatIdx, out: sendIndex + 1, askId: userMsg.chatId ?? null, top: Math.max(-1, ...markerPairs(chat.message).map((p) => p.n)), seq: null, packNames: sess === session ? modulePackState.moduleAssetNames : [] };
      turn.no = ++turnNo; newest.set(sess.store.p, turn.no); typed = null; turnBusy = viewing(turn); turnBusyAt = Date.now();
      const r = await sess.onSend(sendIndex, userText, { seenSheets, prev, keep: lifted == null ? null : sendIndex + 1 });
      if (sess === session) { lastChangeLog = r.changeLog; swiped = false; }
      if (missed) { auxRedoNote = null; updateControlStrip().catch(() => {}); }   // 앞 응답의 알림을 걷는다 (v1.58.0)
      // 강제 갈림길 (v1.8.0 strict) — 유저가 선택지 밖의 글을 보냈으면 모델은 원문을 못 본다. 대체문으로 바꾼다
      // (채팅 로그의 원문은 그대로 — 리수 메시지는 안 고친다). 리롤도 같은 길을 타므로 같은 대체문이 나간다.
      if (r.typedChoice) console.log('[simcore] 갈림길 본문 선택:', r.typedChoice.idx + 1, r.typedChoice.label);
      if (r.userTextOverride && lastUser && typeof lastUser.content === 'string') {
        lastUser.content = r.userTextOverride;
        console.log('[simcore] 강제 갈림길 — 유저 글 대체:', r.forcedChoice?.label);
      }
      // 리수 재시도(requestRetrys·금지어)마다 replacer가 또 돌아 상태 블록이 겹겹이 붙던 것 (v1.14.10) — 지난 블록을 걷어낸다
      if (lastPromptBlock) messages = messages.filter((m) => !(m && m.role === 'system' && m.content === lastPromptBlock));
      lastPromptBlock = r.promptBlock;
      messages.push({ role: 'system', content: r.promptBlock });
      // 막간 (v1.5.0) — 이 턴만 페르소나 칸을 걷어낸다 (지시문은 promptBlock 끝에 이미 실렸다)
      if (r.offstage) messages = await stripPersona(messages, chat);
      messages = sheetInsert(messages, r.state, schema); // 동적 시트 (v1.27.0) — 막간 뒤에 (막간은 마커가 든 페르소나 원문과 글자로 대조한다)
      await mirrorVars(chaIdx, chatIdx, sess, off?.length ? (c) => { if (fixMarkers(c.message, off) && sess === session) drawn.clear(); } : null);   // 가운데 글을 지운 뒤면 어긋난 마커 번호도 (v1.59.0)
      await writeBridgeControl(turn);
    } catch (e) {
      console.log('[simcore] beforeRequest 오류:', e.message);
    }
    return messages;
  });

  // ── 번역 결과에 마커 되붙이기 (v1.10.2) ───────────────────
  // ⚠ 이 훅도 **모든** 성공 응답에 걸린다(메인 비스트리밍·보조·요약·남의 플러그인) — translate가 아니면 글자 하나
  // 안 건드린다. 호출부(request.ts)에 try/catch가 없으니 안에서 던지지 않는다. 옛 리수엔 이 훅 이름이 없어
  // 등록이 던질 수 있다 — 그러면 되붙이기만 조용히 포기한다(나머지 기능은 그대로).
  try {
    await hook.addRisuReplacer('afterRequest', async (content, type) => {
      if (type !== 'translate' || typeof content !== 'string') return content;
      try { return trRestore(content); } catch (e) {
        console.log('[simcore] 번역 마커 되붙이기 실패:', e?.message ?? e);
        return content;
      }
    });
  } catch (e) {
    console.log('[simcore] afterRequest 훅을 못 걸었습니다 — 번역문 마커 되붙이기 생략:', e?.message ?? e);
  }

  // ── 에셋 이미지 (v0.48) ─────────────────────────────────
  // 보조가 고른 {who, 감정…}을 팩 규약으로 조합해 실물과 대조한 뒤 본문 맨 앞에 1장 삽입.
  // 실패(팩 없음·조합 없음)는 조용히 생략 — 깨진 이미지 태그가 본문에 나가는 것이 최악이다.

  // 실물 에셋 이름 수집 — 출처별로 나눠 담는다 (편집기가 구성·실패 사유를 보여줄 수 있게).
  // [live-test] additionalAssets 항목이 [이름, 경로, ext] 배열인지 {name,...} 객체인지 — 둘 다 받는다.
  // v0.54.3~4: 모듈봇 지원 — 이미지가 모듈의 '추가 에셋'에 사는 봇(실측: MIKU&BRS).
  //   활성 모듈 = 전역 enabledModules ∪ 현재 채팅의 chat.modules (봇 개별 활성화는 채팅에 산다
  //   — schemas.md. 실측: 전역만 봐서는 개별 활성화 모듈이 안 보였다).
  //   getDatabase는 db 권한 동의가 필요하고 거부되면 null — 조용히 삼키지 말고 사유를 남긴다.
  function collectAssetNames(arr) {
    const out = [];
    if (!Array.isArray(arr)) return out;
    for (const a of arr) {
      if (Array.isArray(a)) { if (a[0] != null) out.push(String(a[0])); }
      else if (a && typeof a === 'object' && a.name != null) out.push(String(a.name));
    }
    return out;
  }

  // db 읽기 사다리 (v0.54.5) — 실측: getDatabase가 권한 팝업도 없이 조용히 null을 준다.
  // ① includeOnly로 호출 → ② (ask일 때만) requestPluginPermission('db')로 팝업을 직접 띄우고 재시도.
  // ask는 편집기 버튼 경로에서만 true — 채팅 턴 중에 권한 팝업이 튀어나오면 안 된다.
  //
  // ⚠ v0.83에서 **무인자 getDatabase() 폴백을 뺐다.** 인자 없이 부르면 리수 DB를 통째로
  //   샌드박스 브리지 너머로 직렬화해 넘겨받는다 — 캐릭터·채팅·로어북이 다 실린 수십 MB다.
  //   그걸 받아서 하는 일은 modules 배열 하나 꺼내는 것뿐이고, 그마저도 실기에서는 모듈
  //   에셋이 안 읽혔다(제보). 얻는 것 없이 편집기가 몇 초씩 멈추는 경로였다.
  //   includeOnly를 모르는 옛 리수에서는 이제 모듈 에셋을 못 읽는다 — 대신 안 멈춘다.
  async function readModulesDb(ask) {
    const call = async () => {
      try { return await Risuai.getDatabase(['modules', 'enabledModules']); }
      catch (e) { return { __err: (e && e.message) || 'getDatabase 실패' }; }
    };
    let db = await call();
    if (db && db.__err) return db;
    if ((!db || typeof db !== 'object') && ask && Risuai.requestPluginPermission) {
      try { await Risuai.requestPluginPermission('db'); } catch { /* 권한 API 없음/실패 — 여기서 끝 */ }
      db = await call();
    }
    return db;
  }

  // 모듈 에셋을 읽을까 (v0.83) — **기본은 안 읽는다.**
  // 이미지가 모듈에 사는 봇(MIKU&BRS)을 위해 만든 길인데, 실기에서 거의 안 읽히는 데다
  // db 접근이 느려서 [에셋 목록 불러오기]가 몇 초씩 멈춘다는 제보가 왔다. 쓰는 사람만 켜게 뒀다.
  // 켜는 곳: 리수 플러그인 설정의 module_assets = on
  let moduleAssetsMode = null;
  async function moduleAssetsOn(fresh) {
    if (fresh) moduleAssetsMode = null;   // 편집기 버튼 경로 — 방금 설정을 바꿨을 수 있다
    if (moduleAssetsMode === null) {
      // 칸이 비면 지난 설정 (v1.22.1) — 업데이트마다 칸이 비어 모듈 이미지가 사라지던 것. readArg는 안에서 오류를 삼킨다
      moduleAssetsMode = (await readArg('module_assets')).value;
    }
    return moduleAssetsMode === 'on';
  }

  // t (v1.59.0) = 보낸 채팅 — 답을 기다리는 동안 다른 캐릭터를 보고 있어도 제 카드의 에셋을 읽는다
  async function getAssetSources(ask, t = null) {
    const sources = []; // { label, names }
    let dbErr = null;
    try {
      const char = t ? await turnChar(t) : await Risuai.getCharacter();
      const n = collectAssetNames(char?.additionalAssets);
      if (n.length) sources.push({ label: '캐릭터', names: n });
    } catch { /* 캐릭터 접근 실패 — 모듈만으로도 진행 */ }
    // 꺼져 있으면 db를 아예 안 건드린다 — 여기가 느린 자리라 "안 읽는다"가 곧 "안 멈춘다"다
    if (!(await moduleAssetsOn(ask))) {
      return { sources, dbErr: null, moduleOff: true };
    }
    try {
      const db = await readModulesDb(ask);
      if (db && db.__err) dbErr = db.__err;
      else if (!db || typeof db !== 'object') {
        dbErr = 'db 권한 거부 또는 미지원 — 팝업이 안 떴다면 리수 설정 > 플러그인에서 simcore의 권한을 확인';
      } else {
        const active = new Set(Array.isArray(db.enabledModules) ? db.enabledModules : []);
        try {
          const chat = t ? await turnSpot(t) : await Risuai.getChatFromIndex(await Risuai.getCurrentCharacterIndex(), await Risuai.getCurrentChatIndex());
          for (const id of chat?.modules || []) active.add(id);
        } catch { /* 채팅 접근 실패 — 전역 활성만으로 진행 */ }
        for (const m of db.modules || []) {
          if (!m || !active.has(m.id)) continue;
          const n = collectAssetNames(m.assets);
          if (n.length) sources.push({ label: `모듈 ${m.name ?? m.id}`, names: n });
        }
      }
    } catch (e) { dbErr = (e && e.message) || 'getDatabase 실패'; }
    return { sources, dbErr, moduleOff: false };
  }

  /** 대조용 Set — 출처 무관 합집합. 하나도 없으면 null(대조 생략, 정조합 신뢰). 권한 요청 없음. */
  async function getAssetNameSet(t = null) {
    if (t && !(await turnChar(t))) throw new Error('보낸 채팅의 카드를 못 읽었다');   // 대조할 것이 없으면 그림을 안 넣는다 — 깨진 태그가 나가는 것이 최악이다
    const { sources } = await getAssetSources(false, t);
    // 규약은 코어 assets.assetNameSet 하나 — 편집기 커버리지와 같은 함수다 (v1.27.2, 전엔 둘이 따로 들고 있었다):
    // 확장자 관대화 (v1.4.1) — 리수 버전마다 에셋 이름에 확장자가 붙기도 한다. 팩 조합명엔 확장자가 없으니 뗀 꼴도 넣는다 —
    //   안 넣으면 .webp 붙은 카드에서 실존 대조가 전부 실패해 이미지가 조용히 생략된다 (알려진 이미지 확장자만 — .default 보호).
    // 번호 변형 (v1.27.2) — 같은 감정 그림 여러 장은 번호를 붙여 올린다(azki.nude.happy.1/.2). 번호 없는 이름으로 부르면 리수가
    //   그중 하나를 고르므로 그 이름도 "있다"로 친다 — 안 치면 번호 붙은 그림만 있는 카드에서 이미지가 통째로 빠진다.
    // 매니페스트 모듈의 이미지 이름 — module_assets가 꺼져 있어도 실존 대조에 넣는다
    // (매니페스트 팩의 이미지는 그 모듈에 산다. 팩만 받고 대조를 못 하면 전부 강등된다)
    const names = [...sources.flatMap((s) => s.names), ...(t ? t.packNames || [] : modulePackState.moduleAssetNames)];
    return assetsMod.assetNameSet(names);
  }

  // ── 모듈 팩 매니페스트 (v0.94) ────────────────────────────
  // 에셋 애드온 모듈이 로어북 항목(⚙simcore-pack, 내용=팩 JSON)으로 자기 지침을 실어 나른다.
  // 스키마가 assets.moduleManifests: true로 옵트인한 봇에서만 db를 읽는다 — 기본 봇은
  // 로드가 1ms도 느려지지 않는다 (v0.83 "안 읽는다 = 안 멈춘다" 원칙 유지).
  // 스캔 시점: 스키마 로드 1회 + 편집기 [다시 읽기](ask=true, 권한 팝업 허용).
  // 채팅 개별 활성 모듈이 판 중간에 바뀌면 편집기에서 다시 읽어야 한다 (문서화).
  async function scanModulePacks(ask) {
    const reset = () => {
      if (schema?.assets?.packs) schema.assets.packs = schema.assets.packs.filter((p) => p.origin !== 'module');
      modulePackState = { merged: [], warnings: [], moduleAssetNames: [], scanned: false, activeCount: 0, entryCount: 0 };
    };
    if (!schema?.assets || schema.assets.moduleManifests !== true) { reset(); return modulePackState; }
    const warnings = [];
    const manifests = [];
    const assetNames = [];
    let activeSeen = 0, entrySeen = 0;   // 진단 (v1.9.25) — "항목이 없어요"만으로는 모듈이 꺼진 건지 이름이 다른 건지 모른다
    const db = await readModulesDb(ask);
    if (db && db.__err) warnings.push('모듈 읽기 실패: ' + db.__err);
    else if (!db || typeof db !== 'object') {
      warnings.push('db 권한 거부 또는 미지원 — 편집기 에셋 탭 [모듈 팩 다시 읽기]로 권한을 요청할 수 있어요');
    } else {
      const active = new Set(Array.isArray(db.enabledModules) ? db.enabledModules : []);
      try {
        const chaIdx = await Risuai.getCurrentCharacterIndex();
        const chatIdx = await Risuai.getCurrentChatIndex();
        const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
        for (const id of chat?.modules || []) active.add(id);
      } catch { /* 채팅 접근 실패 — 전역 활성만으로 진행 */ }
      for (const m of db.modules || []) {
        if (!m || !active.has(m.id)) continue;
        activeSeen++;
        const entries = (m.lorebook || []).filter((l) => l && assetsMod.isManifestComment(l.comment));
        if (!entries.length) continue;
        entrySeen += entries.length;
        const label = m.name ?? m.id;
        for (const l of entries) manifests.push({ label, content: l.content });
        assetNames.push(...collectAssetNames(m.assets));   // 매니페스트 모듈의 이미지는 대조에 필요
      }
    }
    // 병합 — 통과한 팩만 origin:'module'로 스키마에 얹는다. 저장·편집 경로는 이 표시를 걸러낸다.
    const r = assetsMod.mergeModulePacks(schema, manifests, validateSchema);
    schema.assets.packs = [...schema.assets.packs.filter((p) => p.origin !== 'module'), ...r.packs];
    modulePackState = {
      merged: r.packs.map((p) => ({ id: p.id, source: p.source })),
      warnings: [...warnings, ...r.warnings],
      moduleAssetNames: assetNames,
      scanned: true,
      activeCount: activeSeen,
      entryCount: entrySeen,
    };
    if (r.packs.length || modulePackState.warnings.length) {
      console.log('[simcore] 모듈 팩:', r.packs.map((p) => p.id).join(', ') || '(없음)',
        modulePackState.warnings.length ? '/ 경고: ' + modulePackState.warnings.join(' | ') : '');
    }
    return modulePackState;
  }

  /** 보조 응답의 image 필드 → 출력 태그 (실패 시 null — 삽입 생략) */
  async function resolveImageTag(imageChoice, t) {
    try {
      const { schema, current } = t.sess;
      if (!imageChoice || typeof imageChoice !== 'object' || !imageChoice.who) return null;
      if ((schema.assets?.by ?? 'aux') !== 'aux' || !schema.assets?.packs?.length) return null;
      const lookup = engine.makeLookup(schema, current.vars);
      const res = assetsMod.resolveImage(schema, imageChoice, await getAssetNameSet(t), lookup);
      if (!res.ok) { console.log('[simcore] 이미지 생략:', res.reason, res.who ?? ''); return null; }
      console.log('[simcore] 이미지 삽입:', res.name + (res.demoted ? ' (폴백 강등)' : ''));
      return res.tag;
    } catch (e) { console.log('[simcore] 이미지 처리 오류:', e.message); return null; }
  }

  /** 보조 응답의 images 배열 → 본문 서사 위치 삽입 (by: 'aux_flow', v0.54).
   *  위치는 보조가 인용한 본문 구절(앵커)로 받는다 — 못 찾으면 그 장은 생략, 어긋난 위치가
   *  나갈 통로가 없다. 한 장도 못 놓으면 첫 장을 맨 앞에 (aux 단일 모드로 강등). */
  async function resolveImagesFlow(content, imageList, t) {
    try {
      const { schema, current } = t.sess;
      if (!Array.isArray(imageList) || !imageList.length) return content;
      if ((schema.assets?.by ?? 'aux') !== 'aux_flow' || !schema.assets?.packs?.length) return content;
      const lookup = engine.makeLookup(schema, current.vars);
      const assetSet = await getAssetNameSet(t);
      const items = [];
      for (const c of imageList.slice(0, 4)) {
        const res = assetsMod.resolveImage(schema, c, assetSet, lookup);
        if (!res.ok) { console.log('[simcore] 이미지 생략:', res.reason, res.who ?? ''); continue; }
        items.push({ tag: res.tag, anchor: c && c.anchor, name: res.name + (res.demoted ? '(폴백)' : '') });
      }
      if (!items.length) return content;
      const placed = assetsMod.placeImages(content, items);
      console.log('[simcore] 이미지 서사 삽입:', `${placed.placed}장`
        + (placed.dropped ? `, 앵커 못 찾음 ${placed.dropped}장` : '')
        + (placed.demoted ? ' (맨 앞 강등)' : ''), '—', items.map((i) => i.name).join(', '));
      return placed.text;
    } catch (e) { console.log('[simcore] 이미지 처리 오류:', e.message); return content; }
  }

  /** 본문 AI가 그림 태그를 빠뜨린 응답 — 보조가 고른 faces를 대사 윗줄에 끼운다 (by: 'main', v1.55.0). 빠진 게 없으면 그대로 */
  async function fillFaces(content, faces, t) {
    try {
      const { schema, current } = t.sess;
      if (!Array.isArray(faces) || !assetsMod.fillOn(schema)) return content;
      const body = engine.dropThoughts(content), head = content.slice(0, content.length - body.length);   // 물어볼 때와 같은 글에서 센다 (v1.58.0)
      const r = assetsMod.placeFaces(schema, engine.makeLookup(schema, current.vars), body, faces, await getAssetNameSet(t));
      if (r.placed) { lastAux.status = `${lastAux.status || ''} · 🖼 빠진 그림 ${r.placed}장 채움`; console.log('[simcore] 빠진 그림 채움:', r.placed + '장'); }
      return head + r.text;
    } catch (e) { console.log('[simcore] 빠진 그림 처리 오류:', e.message); return content; }
  }
  /** 늦게 온 보조 답(지연 경로)의 faces — 이미 저장된 메시지에 소급한다. 그 자리가 그 응답이 아니면 손대지 않는다 */
  async function fillSaved(t, outIndex, faces) {
    if (!Array.isArray(faces) || !faces.length) return;
    const chat = await turnSpot(t), msg = chat?.message?.[outIndex];
    if (!msg || msg.role !== 'char' || typeof msg.data !== 'string' || !msg.data.includes(`⟦simcore:${outIndex}⟧`)) return;
    const bare = stripMarkers(msg.data), full = await fillFaces(bare, faces, t);
    if (full !== bare) await putText(t, outIndex, full);
  }
  /** 저장된 그 응답의 글을 갈아 쓴다 — ‹ ›로 넘겼다 돌아와도 남게 그 글의 자리(swipes)에도 (v1.59.0). 그사이 다른 글이 됐으면 손대지 않는다 */
  async function putText(t, outIndex, text) {
    const chat = await turnSpot(t), msg = chat?.message?.[outIndex];
    if (!msg || msg.role !== 'char' || typeof msg.data !== 'string' || replaced(t, msg)) return;
    msg.data = text + `\n\n⟦simcore:${outIndex}⟧`;
    if (Array.isArray(msg.swipes) && typeof msg.swipes[msg.swipeId] === 'string') msg.swipes[msg.swipeId] = msg.data;
    if (viewing(t)) drawn.delete(outIndex);   // 우리가 고친 것 — 글이 달라졌다고 채팅을 다시 읽지 않는다
    await Risuai.setChatToIndex(t.chaIdx, t.chatIdx, chat);
  }

  // ── 마커 유실 자가 복구 (v0.89.2) ──
  // 마커는 output 반환값(파이프라인 13단계)으로 붙지만, 그 뒤에 도는 스크립트 —
  // 특히 Lua onOutput에서 setChat으로 메시지를 다시 쓰는 트리거(챕터요약 등) — 가
  // 낡은 사본으로 덮으면 조용히 사라진다 (실사고 2026-08-17: ⟦simcore:18⟧ 증발, 상태창 실종).
  // 저장 몇 초 뒤 두 번 들여다보고 마커가 통째로 없으면 도로 붙인다.
  //   · 어떤 마커든 있으면 손대지 않는다 (리롤로 새 마커가 붙은 메시지)
  //   · turnBusy 중엔 손대지 않는다 (다음 턴 파이프라인이 도는 중 — 다음 기회에 본다)
  //   · 그 자리에 char 메시지가 없으면 손대지 않는다 (리롤로 지워진 중)
  function scheduleMarkerHeal(t, outIndex) {
    const attempt = async (label) => {
      try {
        if (working || (turn && turn !== t && !turn.done)) return;
        const chat = await turnSpot(t);   // 다른 채팅으로 옮긴 뒤 그 채팅의 메시지에 마커를 붙이지 않는다 (v1.14.7, 영역 3 #16)
        const msg = chat?.message?.[outIndex];
        if (!msg || msg.role !== 'char') return;
        if (typeof msg.data !== 'string' || hasMarker(msg.data)) return;
        // 잘린 꼬리(`⟦simcore:`)가 남아 있으면 지우고 성한 것으로 갈아 붙인다 (v1.9.27 포켓리스)
        msg.data = stripMarkers(msg.data) + `\n\n⟦simcore:${outIndex}⟧`;
        await Risuai.setChatToIndex(t.chaIdx, t.chatIdx, chat);
        console.log(`[simcore] 마커 유실 복구 (${label}):`, outIndex);
      } catch (e) { console.log('[simcore] 마커 복구 실패:', e.message); }
    };
    setTimeout(() => attempt('4초'), 4000);
    setTimeout(() => attempt('12초'), 12000);
  }

  // ── 스트리밍 확정 처리 (v1.0.1) ─────────────────────────────
  // 리수는 스트리밍 중 **청크/플러시마다** editoutput을 다시 돌린다 (index.svelte.ts 실측 —
  // 부분 텍스트마다 우리 핸들러가 통째로 돌아 보조 호출 10회+/틱 중복이 났다, 2026-08-29 제보).
  // → 부분 호출은 마커만 붙이고, 호출이 잠잠해진 뒤(SETTLE_MS + 안정성 이중 확인) 저장된
  //   실물 메시지를 최종본으로 삼아 **한 번만** 확정 처리한다. 이미지는 소급 삽입.
  const SETTLE_MS = 1200;
  let outSettle = null;          // { key, t(보낸 채팅의 묶음), outIndex, content, timer }
  let outSettleRunning = null;   // 확정 처리 진행 중 promise (flush 대기용)
  let lastSettledKey = null;     // 같은 턴의 늦은 조각으로 두 번 확정하지 않는 걸쇠 (새 턴에 해제)
  let turnProcessedKey = null;   // 이 턴에서 processTurnOutput을 이미 굴린 채팅(cha:chat) — 재진입 차단 (v1.7.5, 새 턴에 해제)

  function scheduleOutputSettle(t, outIndex, content) {
    const key = `${t.sess.store.p}:${outIndex}`;
    if (key === lastSettledKey) return;   // 이미 확정한 턴의 늦은 조각 (defer 후처리 설정 등)
    if (outSettle && outSettle.key !== key) { clearTimeout(outSettle.timer); outSettle = null; }
    if (outSettle) {
      outSettle.content = content;
      clearTimeout(outSettle.timer);
    } else {
      outSettle = { key, t, outIndex, content, timer: null };
    }
    outSettle.timer = setTimeout(() => { finalizeOutputSettle(false); }, SETTLE_MS);
  }

  /** 저장된 그 응답 → { chat, msg, text }. 저장 전이거나 못 읽으면 text가 null */
  async function readSavedOut(s) {
    try {
      const chat = await turnSpot(s.t), msg = chat?.message?.[s.outIndex];
      return { chat, msg, text: (msg?.role === 'char' && typeof msg.data === 'string' && stripMarkers(msg.data)) || null };
    } catch { return { chat: null, msg: null, text: null }; }
  }

  async function finalizeOutputSettle(immediate) {
    const s = outSettle;
    if (!s) { if (outSettleRunning) await outSettleRunning; return; }
    outSettle = null;                      // 선점 — 같은 턴이 두 번 돌지 않는다
    clearTimeout(s.timer);
    let rearmed = false;                   // 재무장으로 끝난 확정은 turnBusy를 내리지 않는다 (v1.14.10)
    const { t } = s;                       // 보고 있는 채팅이 바뀌었어도 보낸 채팅의 것으로 확정한다 (v1.59.0)
    const run = (async () => {
      let gone = false;
      working++;
      try {
        let now = await readSavedOut(s);
        if (!immediate) {
          // 리수 깃발이 으뜸 (v1.14.10) — 숨은 탭에선 rAF가 멈춰 저장 글도 editoutput도 멎지만 우리 타이머는 돌아, 생성 중인데
          // 앞부분만으로 확정하고 꼬리를 영영 잃었다(이미지 봇은 부분 글로 덮어 소실). 아직 스트리밍이면 재무장만
          if (now.chat?.isStreaming === true) {
            if (!outSettle) outSettle = { ...s, timer: setTimeout(() => finalizeOutputSettle(false), SETTLE_MS) };
            turnBusyAt = Date.now();       // 글이 잠깐 쉬는 것이지 죽은 턴이 아니다
            rearmed = true;
            return;
          }
          // 안정성 이중 확인: 생성이 잠깐 쉰 것일 수 있다 — 더 기다려 같은 값일 때만 확정
          await sleep(400);
          const again = await readSavedOut(s);
          if (again.text !== now.text) {
            if (!outSettle) {   // 아직 자라는 중 — 재무장 (핸들러 호출이 더 안 와도 다시 본다)
              outSettle = { ...s, content: again.text ?? s.content, timer: setTimeout(() => finalizeOutputSettle(false), SETTLE_MS) };
            }
            rearmed = true;
            return;
          }
          now = again;
        }
        // 리롤을 멈춰 원본이 돌아왔거나 유저가 그 글을 지웠다 (v1.59.0) — 없는 글이다. 돌아온 원본을 이 턴의 답으로 알고 보조를 또 부르고, 그 뒤에 산 것까지 지웠다
        gone = t.msgId != null && !!now.chat && (!now.msg || replaced(t, now.msg));
        if (gone) return;
        // 저장 실물이 없으면(비정상·테스트 하네스) 마지막 부분 텍스트로라도 굴린다
        const text = now.text ?? stripMarkers(s.content);
        lastSettledKey = s.key;
        const r = await processTurnOutput(t, s.outIndex, text, now.chat);
        // 이미지 삽입 등으로 본문이 달라졌으면 저장된 메시지에 소급 반영 (마커 보존)
        if (r && typeof r.content === 'string' && r.content !== text) await putText(t, s.outIndex, r.content);
        if (viewing(t)) repaint();   // 글이 안 바뀌면 리수는 다시 안 그린다 (v1.59.0) — 확정된 값이 다음 글이 올 때까지 상태창에 안 나타났다
        console.log('[simcore] 스트리밍 턴 확정 처리 완료:', s.key);
      } catch (e) {
        console.log('[simcore] 스트리밍 턴 확정 오류:', e.message);
      } finally {
        working--;
        if (!rearmed) {
          turnBusy = false;                // 이 턴의 busy는 여기서 푼다 (핸들러가 아니라)
          turnOver(t);
          try { await t.sess.store.b.remove(t.sess.store.p + ':open'); } catch { /* 다음 로드가 글의 id를 보고 지운다 */ }
          if (!gone) scheduleMarkerHeal(t, s.outIndex);
          else if (viewing(t)) { try { await standAt(await turnSpot(t)); repaint(lastWindows()); } catch { /* 다음 말에서 맞춘다 */ } }
        }
      }
    })();
    outSettleRunning = run;
    await run;
    if (outSettleRunning === run) outSettleRunning = null;
  }

  async function flushOutputSettle() {
    // 대기 중이면 즉시 확정, 진행 중이면 끝까지 기다린다 — 다음 턴 onSend가 이 턴 위에 서야 한다
    let guard = 0;
    while ((outSettle || outSettleRunning) && guard++ < 8) {
      if (outSettle) await finalizeOutputSettle(true);
      else await outSettleRunning;
    }
  }
  // 테스트·디버그 배수구 — 대기 중인 스트리밍 확정을 즉시 끝낸다
  try { globalThis.__simcoreDrainTurn = flushOutputSettle; } catch { /* 전역이 막힌 환경 */ }

  // ── ②③ 응답: 보조 모델 → 상태 갱신 → 마커 부착 ────────────
  /** 전송 훅이 안 도는 환경(replacer 권한 거부) — 보고 있는 채팅을 이 응답의 채팅으로 본다. 끝나면 다음 응답은 새로 잡는다 */
  function turnFromView() {
    const at = spotOfView();
    turn = at && { ...at, out: -1, seq: null, packNames: modulePackState.moduleAssetNames, loose: true };
    if (turn) { turn.no = ++turnNo; newest.set(turn.sess.store.p, turn.no); turnBusy = true; turnBusyAt = Date.now(); }
    return turn;
  }
  await hook.addRisuScriptHandler('output', async (content) => {
    if (nonTurnRequest) return content; // 이어쓰기·루아 LLM()·미리보기의 응답 — 정산하면 send 스냅샷 재계산으로 그 뒤 조작이 사라진다 (v1.14.10)
    const t = turn && !(turn.loose && turn.done) ? turn : turnFromView();   // 보낼 때 잡은 채팅 — 지금 보고 있는 채팅이 아니다 (v1.59.0)
    if (!t) { turnBusy = false; return content; }
    turnBusyAt = Date.now();   // 글이 오고 있다 — 2분 셈은 마지막 조각부터. 긴 답 + 보조가 2분을 넘기면 그사이 턴 중 가드가 풀렸다 (v1.58.1)
    // 이 턴의 글이라고 한 번 판정했으면 다음 조각부터는 채팅을 안 읽는다 (v1.59.0) — 조각마다 통째로 베꼈고, 리스바드는 글이 달라질 때마다 서버까지 다녀온다.
    // 자리는 안 움직인다(리수도 처음 잡은 번호에 쓴다). 앞머리가 이어지지 않는 글(남이 돌린 훅)과 확정이 끝난 뒤의 조각만 아래에서 다시 판정한다
    if (t.stream && !t.done) {
      const body = stripMarkers(content);
      if (body.startsWith(t.head)) { t.head = body.slice(0, 40); scheduleOutputSettle(t, t.out, body); return body + `\n\n⟦simcore:${t.out}⟧`; }
    }
    let outIndexRef = null;   // catch·finally에서도 마커 자리를 알아야 한다
    let deferred = false;     // 스트리밍 — 확정은 settle이 한다
    working++;
    try {
      const chat = await turnSpot(t);
      const msgs = chat?.message ?? [];
      // outIndex/스트리밍 판정 (리수 index.svelte.ts 실측 — v1.0.1):
      //  · 비스트리밍: editoutput은 push **전**에 한 번 → outIndex = length, 여기서 전부 처리
      //  · 스트리밍: 빈 char 메시지를 **미리 push**한 뒤 청크마다 다시 돈다 → outIndex = length-1
      //    (예전 length 계산은 스트리밍에서 +1로 밀려 있었다). 부분 텍스트에는 아무것도 안 굴린다.
      const last = msgs.length ? msgs[msgs.length - 1] : null;
      let streaming = false;
      let outIndex = msgs.length;
      if (!chat) outIndex = t.out;   // 보낸 채팅을 지웠으면 보낼 때 잡은 자리 (v1.59.0)
      if (last && last.role === 'char' && !last.isComment && typeof last.data === 'string') {
        const bare = stripMarkers(last.data);
        // ① 리수의 깃발이 으뜸 — chat.isStreaming은 스트림 시작에 true, finally에 false
        //    (index.svelte.ts 실측: 1.8.1·1.11.2 동일). 글자 비교와 달리 카드 정규식에 안 흔들린다.
        // ② 깃발이 없는 옛 리수: 마지막 char 글이 이번 스트림의 부분 텍스트일 때만 글자 비교
        //    (그룹챗 등 남의 완결 글이면 아님). ⚠ editoutput 정규식이 저장 글의 머리를 바꾸는 카드에선
        //    매 청크 빗나간다 — v1.7.5 실사고, 그래서 위 걸쇠와 ①이 있다.
        if (chat?.isStreaming === true
          || bare === '' || content.startsWith(bare) || bare.startsWith(content)
          || bare.slice(0, 120) === content.slice(0, 120)) {
          streaming = true; outIndex = msgs.length - 1;
        }
      }
      if (t.stream && !streaming) { deferred = true; return content; }   // 이 턴의 글은 따로 있고 그것과도 다르다 — 남의 글이다. 확정은 그대로 기다린다
      outIndexRef = outIndex;
      t.seen = true;
      // 들어온 글에 마커 자국이 있으면(우리 반환값을 도로 먹이는 프론트·잘려 저장된 꼬리) 전부 걷고
      // 우리가 끝에 하나만 새로 붙인다 — "마커는 완성형 하나, 항상 끝" (v1.9.27)
      const body = stripMarkers(content);
      if (streaming) {
        deferred = true;
        if (!t.stream) { try { await t.sess.store.b.set(t.sess.store.p + ':open', JSON.stringify({ out: outIndex, id: last.chatId ?? null })); } catch { /* 못 적으면 끊겼을 때 out이 없는 것으로만 안다 */ } }
        Object.assign(t, { stream: true, msgId: last.chatId ?? null, head: body.slice(0, 40) });
        await placeTurn(t, outIndex, chat);
        scheduleOutputSettle(t, outIndex, body);
        if (viewing(t)) lastOutIndex = outIndex;
        return body + `\n\n⟦simcore:${outIndex}⟧`;
      }
      // 판정이 빗나가 청크마다 여기로 떨어져도 processTurnOutput의 턴당 1회 가드가 두 번째부터
      // 막는다 (v1.7.5) — 마커만 붙어 나간다.
      const r = await processTurnOutput(t, outIndex, body, chat);
      if (viewing(t)) { lastOutIndex = outIndex; drawn.delete(outIndex); }
      return r.content + `\n\n⟦simcore:${outIndex}⟧`;
    } catch (e) {
      console.log('[simcore] output 오류:', e.message);
      // 실패해도 마커는 붙인다 — 상태는 못 굴렸지만 상태창까지 죽을 이유는 없다
      // (표시 핸들러는 마커가 있으면 현재 상태를 그린다. 마커가 없으면 그 메시지의 상태창이 영영 실종)
      return outIndexRef != null ? stripMarkers(content) + `\n\n⟦simcore:${outIndexRef}⟧` : content;
    } finally {
      working--;
      // 스트리밍 확정이 걸려 있으면 busy를 유지한다 — finalize의 finally가 푼다
      if (!deferred) {
        turnBusy = false;                // 실패해도 반드시 풀어야 전환 감지가 영영 멈추지 않는다
        turnOver(t);
        if (outIndexRef != null) scheduleMarkerHeal(t, outIndexRef);
      }
    }
  });
  /** 턴이 끝났다 — 이 뒤에 잠깐 그려지는 것은 이 응답 때문이다. 기다리는 사이 앞에 새 채팅이 끼어들었으면 보이는 것은 다른 채팅이다 */
  function turnOver(t) {
    t.done = true;
    if (viewing(t)) { calmUntil = Date.now() + 1500; unsure = `${t.chaIdx}:${t.chatIdx}` !== viewSig; }
  }
  /**
   * 보낼 때의 상태를 이 응답의 자리에 놓는다 (v1.59.0) — 기다리는 사이 2분이 지나 앞 응답의 상태로 되섰거나(늦게라도 온 답은 보낼 때의 상태에서 이어진다),
   * 유저가 앞 글을 지워 자리가 당겨졌을 수 있다
   */
  async function placeTurn(t, outIndex, chat) {
    const { sess } = t, from = t.out;
    t.out = outIndex;
    if (t.loose || (sess.sent !== null && from === outIndex)) return;
    const st = await sess.store.load('send', from - 1);
    if (!st) return;
    if (from !== outIndex) {
      t.off = await realignTimeline(chat, lastReplyAt((chat?.message ?? []).slice(0, outIndex)), '응답', { rewrite: false, sess });
      await sess.store.save('send', outIndex - 1, st);
    }
    sess.current = engine.reconcileState(sess.schema, st);
    sess.sent = outIndex - 1;
  }

  // ── 이번 응답을 보조에게 묻기 ── (v1.58.0에 processTurnOutput에서 떼었다 — [🔄 다시 반영]이 같은 길을 쓴다)
  /** 물어볼 글과 출력 상한. msgs = 이 응답 앞까지의 메시지, narr = 생각을 뗀 응답, state = 전송 단계가 끝난 상태. 반환 { prompt, cap, seenText } */
  function auxTurn(msgs, narr, state, schema) {
    let lastUserText = null, lastUserIdx = -1;
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') { lastUserText = msgs[i].data; lastUserIdx = i; break; }
    }
    // 앞선 대화 맥락 — 스키마가 정한 턴 수만큼 (1 = 이번 턴만, 지금까지의 동작)
    const ctxTurns = clampContextTurns(schema.updater?.contextTurns);
    let historyText = '';
    if (ctxTurns > 1 && lastUserIdx > 0) {
      const back = (ctxTurns - 1) * 2;
      historyText = engine.formatHistory(
        msgs.slice(Math.max(0, lastUserIdx - back), lastUserIdx)
          .map((m) => ({ role: m.role, text: engine.dropThoughts(stripMarkers(vnMod.dropCues(String(m.data ?? '')))).replace(/<m?img="[^"]*">/g, '') }))); // 마커·이미지 태그 · 생각은 보조에게 안 샌다 (v1.14.6 · v1.58.0, 브리지와 같은 규약)
    }
    return engine.auxRequest(schema, state, narr, lastUserText, historyText);
  }

  /**
   * 보조를 부른다. 잠깐 끊긴 것이면 한 번 더(runLLMModel은 리수의 재시도를 안 탄다), 못 읽을 답이면 JSON만 다시 청하고, 잘렸으면 상한을 늘려 한 번 더.
   * 반환: 읽을 수 있는 답(글) | { blocked } | { miss: 까닭 }
   */
  // 다 합쳐 180초까지만 기다린다 (v1.59.0) — 보조가 끝내 답하지 않으면 비스트리밍은 본문조차 안 나타났고, 스트리밍은 다음 말이 영영 안 나갔다. 넘으면 못 받은 것으로 알린다
  const AUX_WAIT_MS = 180000;
  async function auxAsk(prompt, cap, setup = false) {
    const read = setup ? engine.parseSetupResponse : engine.parseAuxResponse;
    const until = Date.now() + AUX_WAIT_MS, ask = (p, c) => callAuxLLM(p, c, null, { waitMs: Math.max(1000, until - Date.now()) });
    let text = await ask(prompt, cap);
    if (text === null && !lastAux.slow && engine.auxFailure(lastAux.fail).kind === 'down') {
      console.log('[simcore] 보조 호출이 끊겼다 — 한 번 더');
      await sleep(1500);
      text = await ask(prompt, cap);
    }
    if (text && text.blocked) return text;
    if (typeof text !== 'string') return { miss: engine.auxFailure(lastAux.fail) };
    if (!read(text)) {
      // 긴 응답인데 못 읽었다 = 완성된 항목 하나 없이 잘렸을 가능성 — 상한을 곱절로 다시 (v1.9.8)
      const retryCap = text.length > 200 ? cap * 2 : cap;
      console.log('[simcore] 보조 응답 JSON 파싱 실패 — 재시도(상한 ' + retryCap + '). 원문:', text.slice(0, 200));
      text = await ask(prompt + `\n\n주의: 반드시 ${setup ? '{"values":{...},"reasons":{...}}' : '{"changes":{...},"reasons":{...}}'} 형식의 JSON만 출력하라. 다른 텍스트 금지.`, retryCap);
      if (typeof text !== 'string') return { miss: engine.auxFailure(lastAux.fail) };
      if (!read(text)) { lastAux.status = '보조 모델의 답을 못 읽음 — 오류'; lastAux.applied = 0; return { miss: engine.auxFailure(text, true) }; }
    }
    if (read(text).truncated) {
      // 잘린 응답 (v1.14.6) — 구제는 거래 반쪽(gold −300만 들어가고 검은 없음)을 낳을 수 있다. 상한을 곱절로 한 번 더 받아 보고
      // 온전하면 그걸 쓴다. 그래도 잘리면 구제본 그대로 (경고는 부르는 쪽에서).
      console.log('[simcore] 보조 응답 잘림 — 상한 곱절(' + (cap * 2) + ')로 재시도');
      const again = await ask(prompt + '\n\n주의: 직전 출력이 상한에 잘렸다. reasons를 더 짧게, JSON만 다시 출력하라.', cap * 2);
      const p2 = typeof again === 'string' ? read(again) : null;
      if (p2 && !p2.truncated) return again;
    }
    return text;
  }

  /**
   * 응답 처리가 끝난 뒤에 온 결과(루아 브리지 · 지연 호출)를 얹을 세션 (v1.59.0) — 보고 있는 채팅이 아직 그 응답에 서 있으면 그 세션, 다른 채팅을 보고 있으면 보낸 채팅의
   * 저장본에서 다시 세운 것. 그 위에 다음 턴이 시작됐으면 null — 얹으면 그 턴과 어긋난다. 전엔 채팅을 옮긴 것만으로 말없이 버렸다
   */
  async function landOn(t, outIndex) {
    while (loadingPromise) { try { await loadingPromise; } catch { /* 못 읽었으면 아래에서 저장본으로 */ } }
    const { sess } = t;
    if (newest.get(sess.store.p) !== t.no) return null;
    if (viewing(t)) return lastOutIndex === outIndex && !turnBusy ? session : null;
    const st = await sess.store.load('out', outIndex);
    if (st) sess.current = engine.reconcileState(sess.schema, st);
    return sess;
  }
  /** landOn으로 얹은 결과를 채팅 변수와, 그사이 돌아온 화면에 */
  async function landed(t, sess, outIndex) {
    if (sess !== session) await handOver(t, outIndex);
    await mirrorTurn(t);
    try { await syncControls(); } catch {} // 소급 적용분(제안 포함)을 조작줄에 반영
    if (viewing(t)) repaint();
  }
  /**
   * 처리한 결과를 보고 있는 채팅에 넘긴다 — 그 채팅을 보고 있을 때만 true (v1.59.0). 나갔다 돌아왔거나 답을 기다리며 스키마를 적용해 세션을 다시 세웠으면 새 세션이 이어받는다
   */
  async function handOver(t, outIndex) {
    while (loadingPromise) { try { await loadingPromise; } catch { /* 다음 로드가 저장본을 읽는다 */ } }   // 막 읽는 중인 로드는 이 결과보다 앞의 것을 읽었을 수 있다
    if (!viewing(t)) return false;
    if (session !== t.sess) { session.current = engine.reconcileState(session.schema, JSON.parse(JSON.stringify(t.sess.current))); session.sent = null; repaint(null, true); }
    lastOutIndex = outIndex; swiped = false; popped = null;
    achBirth(outIndex);   // 업적 (v1.63.0)
    return true;
  }

  /** 응답 처리가 끝난 뒤에 온 델타를 지금 상태 위에 얹는다 (지연 호출 · 손댄 뒤의 다시 반영). 반환: 바뀐 것들 또는 null(못 읽음) */
  async function applyLate(text, { t, sess, outIndex, seenText }) {
    const here = isView(sess), session = sess, { schema } = sess;   // 이 안의 session · schema는 얹을 채팅의 것 (processTurnOutput과 같다)
    const parsed = engine.parseAuxResponse(text);
    if (!parsed) { console.log('[simcore] 지연 응답 JSON 파싱 실패:', text.slice(0, 150)); return null; }
    if (parsed.truncated) console.log('[simcore] 지연 응답 잘림 — 완성된 항목만 반영');
    const amended = engine.applyChangesToState(schema, session.current, parsed.changes, parsed.reasons, seenText, parsed.suggest, parsed.conflicts, parsed.detected,
      { sceneMoves: parsed.sceneMoves, clock: parsed.clock, dayPassed: parsed.dayPassed, moveAt: parsed.moveAt, sceneStart: parsed.sceneStart }); // 지연 경로도 시각 보고 프롬프트로 물었다 — 안 넘기면 시간이 멈춘다 (v1.19.0)
    session.current = amended.state;
    // 보드 델타 (v0.95) — 지연 경로에서도 적용. 표류 rng는 비시드(소급이라 리롤 정합 무관)
    if (parsed.board && boardMod.boardConfig(schema)) {
      boardMod.applyDelta(schema, session.current, parsed.board, { rng: makeUnstableRng(Math.random) });
    }
    // 상점 첫 입고 (v0.96) — 지연 경로에서도 적용
    if (parsed.shop && shopMod.shopConfig(schema)) {
      shopMod.applyStock(schema, session.current, parsed.shop, undefined, engine.makeLookup);   // 조회기가 있어야 열린 상점을 고른다 (v1.58.1)
    }
    // 메신저 선톡 (v1.2.0) — 지연 경로에서도 적용
    if (parsed.msgr && msgrMod.msgrConfig(schema)) {
      msgrMod.applyDelta(schema, session.current, parsed.msgr);
    }
    // 라이브 채팅 (v1.42.0) — 후원은 응답 단계가 이미 붙였다
    if (parsed.stream && streamMod.streamConfig(schema)) { streamMod.applyLines(schema, session.current, parsed.stream); if (here) castPaint().catch(() => {}); }
    if (parsed.gazette && session.current.gazette) gazMod.fill(schema, session.current, parsed.gazette);   // 주간 신문 원고 (v1.74.0)
    // 의뢰판 게시 (v1.7.9) — 지연 경로에서도 적용
    if (parsed.quests && questMod.questConfig(schema)) {
      questMod.applyOffers(schema, session.current, parsed.quests, { now: questMod.nowOf(schema, session.current, engine.makeLookup) });
    }
    // 보조 갈림길 (v1.8.0) — 지연 경로에서도 건다 (깃발은 즉시 경로의 빈 응답에서 살아남는다, v1.14.5)
    if (parsed.choices && choiceMod.liveConfig(schema)) {
      const lr = choiceMod.applyLive(schema, session.current, parsed.choices, makeUnstableRng(Math.random));
      if (lr.posted) console.log('[simcore] 지연 경로 보조 갈림길 게시:', lr.posted + '개');
    }
    if (parsed.dayPassed) console.log('[simcore] 지연 응답의 하루 넘김 신고는 소급 정산하지 않는다 — 다음 턴 버튼으로');
    if (parsed.truncated) lastAux.status = `${lastAux.status || ''} · ⚠ 지연 응답이 잘려 완성된 항목만 반영`;
    if (amended.rejected?.length) lastAux.status = `${lastAux.status || ''} · ⛔ 거부 ${amended.rejected.length}건: ${amended.rejected.slice(0, 4).map((x) => `${x.id}(${x.why})`).join(', ')}`;
    await session.store.save('out', outIndex, amended.state);
    if (here) lastChangeLog = [...lastChangeLog, ...amended.changeLog];
    lastAux.applied = amended.changeLog.length;
    await landed(t, sess, outIndex);
    try { await fillSaved(t, outIndex, parsed.faces); } catch (e) { console.log('[simcore] 빠진 그림 소급 실패:', e.message); }
    console.log('[simcore] 델타 지연 적용:', amended.changeLog.length + '건',
      amended.changeLog.map((c) => c.id).join(', ') || '(없음)');
    return amended.changeLog;
  }

  /** 🔀 되감기(체크포인트)가 판까지 돌려놓았으면 이 자리에서 그 판으로 (v1.24.0) — 칸에 실린 sim_profile이 이긴다 */
  async function followProfile(outIndex) {
    if (!profileList.length || session.profile === null) return;
    const pNow = session.current?.vars?.[PROFILE_KEY];
    if (typeof pNow !== 'string' || pNow === session.profile) return;
    try { await applyProfileInPlace(pNow); await session.store.save('out', outIndex, session.current); }
    catch (e) { console.log('[simcore] 되감기 뒤 판 교체 실패:', e.message); }
  }

  // ── ⚠ 보조가 답하지 못한 응답 (v1.58.0) ── 입력창 위에 알리고, 본문은 둔 채 상태만 다시 받는다
  /** 응답 처리가 끝난 뒤에 실패한 것(지연 호출 · 루아 브리지)을 스냅샷에 적고 알린다 */
  // 저장본을 불러와 표식만 얹는다 (v1.59.0) — 전엔 지금 상태를 통째로 적어서, 다음 말의 답을 기다리는 사이 표식이 오면 전송 단계까지 돈 상태가 앞 응답의 저장본이 됐다(소식이 사라지고 리롤이 갈라진다)
  async function markMiss(t, outIndex, miss) {
    const { sess } = t, st = await sess.store.load('out', outIndex);
    if (!st?.meta) return;
    st.meta.auxMiss = { ...miss, mark: stateMark(st) };
    await sess.store.save('out', outIndex, st);
    if (!viewing(t) || lastOutIndex !== outIndex || turnBusy || session.sent !== null) return;
    session.current.meta.auxMiss = st.meta.auxMiss;
    await updateControlStrip();
  }
  async function blockedMiss(t, outIndex) {
    const char = await turnChar(t).catch(() => null);
    await markMiss(t, outIndex, { kind: hasLuaBridge(char) ? 'switch' : 'blocked' });
  }
  /**
   * 처리하다 끊긴 응답 (v1.59.0) — 보조를 기다리는 사이 새로고침하거나 창을 닫으면 글은 남고 상태만 빠졌는데 아무 말이 없었다. 다시 열 때 표식을 세워 알림과
   * [🔄 다시 반영]으로 잇는다. 정기 계산은 보조가 답하지 못한 응답과 똑같이 여기서 돈다. 반환: 세웠나.
   * 그 자리에 저장본(out)이 있어도 리롤로 갈린 옛 응답의 것일 수 있다 — 스트리밍을 시작할 때 적어 둔 표시(:open)의 글 id가 지금 글과 같으면 끊긴 것이다
   */
  async function noteCut(chat, n) {
    const sess = session, msgs = chat?.message ?? [], msg = msgs[n];
    if (!sess || turnOf(sess)) return false;
    let open = null;
    try { open = JSON.parse((await sess.store.b.get(sess.store.p + ':open')) || 'null'); if (open) await sess.store.b.remove(sess.store.p + ':open'); } catch { open = null; }
    if (n < 1 || msg?.role !== 'char' || !String(msg.data ?? '').includes(`⟦simcore:${n}⟧`)) return false;
    const cut = !!open && open.out === n && open.id != null && open.id === msg.chatId;
    const send = !cut && (await sess.store.load('out', n)) ? null : await sess.store.load('send', n - 1);
    if (!send) return false;
    const mode = await resolveAuxMode(), narr = engine.dropThoughts(stripMarkers(msg.data)), setup = await sess.isSetupTurn(n);
    const work = mode !== 'off' && (setup || engine.auxHasWork(sess.schema, send, narr)), miss = work ? { kind: mode === 'lua' ? 'bridge' : 'cut' } : null;
    if (setup) await sess.onSetupOutput(n, null, miss);
    else await sess.onOutput(n, null, null, [narr, [...msgs.slice(0, n)].reverse().find((m) => m.role === 'user')?.data].filter(Boolean).join('\n'), miss);
    if (session !== sess) return false;
    lastOutIndex = n;
    await followProfile(n);
    console.log('[simcore] 처리하다 끊긴 응답', n, miss ? '— 다시 반영할 수 있다' : '');
    return true;
  }
  /**
   * 마지막 응답을 다른 글로 넘겼나 (‹ ›, v1.59.0) — 그래도 상태는 넘기기 전 글의 것이다. 상태를 읽은 글은 늘 마지막에 받은 것이고(리롤은 끝에 쌓인다),
   * [다시 반영]으로 다른 글을 읽었으면 그 번호를 적어 둔다. 글이 아니라 번호만 본다 — 오타를 고친 것에는 안 뜬다
   */
  async function lookSwipe(chat) {
    if (turnBusy) return;   // 보내거나 다시 반영하면 거기서 걷는다. 다른 채팅의 전송을 준비하는 틈에 이 채팅의 알림을 걷지 않게
    const sess = session, msgs = chat?.message ?? [], n = lastReplyAt(msgs), msg = msgs[n], len = msg?.swipes?.length ?? 0, kept = sess?.current?.meta?.swipe;
    let off = len > 1 && Number.isInteger(msg.swipeId) && msg.swipeId !== (Number.isInteger(kept) && kept < len ? kept : len - 1)
      && n === lastOutIndex && !msgs.slice(n + 1).some((m) => !m.isComment);
    if (off) off = await resolveAuxMode() === 'aux' && !!(await sendOf(sess, n));
    if (session !== sess || off === swiped) return;
    swiped = off;
    await updateControlStrip();
  }

  /** 마지막 응답(n번)을 보낼 때의 상태 — 그 응답의 것이 아니면 null. 가운데 글을 지우고 누른 리롤이 멈추거나 실패하면, 되돌아온 글의 앞자리에 그 전송의 것이 있다 (v1.59.0) */
  async function sendOf(sess, n) {
    const st = await sess.store.load('send', n - 1), gap = (sess.current?.meta?.turn ?? 0) - (st?.meta?.turn ?? 0);
    return st && (gap === 1 || gap === 0) ? st : null;   // 0 = AI 최초설정은 턴을 안 센다
  }
  /**
   * 마지막 응답을 보조에게 다시 묻는다. 그 뒤로 손댄 것이 없으면 전송 때 상태에서 통째로 다시 계산한다 — 처음부터 답이 온 것과 같고, 정기 틱 · 이벤트가 두 번 돌지 않는다.
   * 손댄 것(산 것 · 고친 값)이 있으면 지금 상태 위에 얹는다. 못 받은 표식이 없는 응답(패널에서 누른 것)은 늘 통째로 — 얹으면 두 번 센다.
   * 도는 동안은 턴 중과 같이 잠근다 (v1.59.0) — 답이 오면 전송 때 상태에서 다시 계산하므로, 그사이 산 것 · 고친 값은 "샀어요"라고 해 놓고 되돌아갔다.
   * 그사이 유저가 말을 보내면 막지 않고 늦은 답을 버린다 — 보낸 말이 먼저다.
   * 반환 { ok: true, count } | { ok: false, why, told } — told: 까닭을 입력창 위 알림이 이미 말한다
   */
  async function redoAux() {
    const no = (why, told = false) => ({ ok: false, why, told }), at = turnNo;
    await toView();
    if (!inView() || !session.current) return no('이 채팅의 상태를 아직 못 읽었어요.');
    if (auxRedo) return sameChat(auxRedo.sess, session) ? no('지금 반영하는 중이에요.', true) : no('다른 채팅의 응답을 반영하는 중이에요. 조금 뒤에 눌러 주세요.');
    const taken = () => turnBusy || working || outSettle || outSettleRunning || (turn && turnOf(turn.sess)) || turnNo !== at;   // 다른 채팅의 답을 기다리는 중에도 — 늦게 끝난 쪽이 앞의 것을 덮지 않게
    if (taken()) return no(TURN_BUSY_MSG);
    const mode = await resolveAuxMode();
    if (mode === 'off') return no('보조 모델을 꺼 둔 설정이에요 — 플러그인 설정의 aux_model_mode를 확인해 주세요.');
    if (mode === 'lua') return no('이 리수에서는 루아 브리지로 받아서, 리롤로만 다시 받을 수 있어요.');
    const sess = session, t = { ...spotOfView(), packNames: modulePackState.moduleAssetNames };
    const msgs = (await turnSpot(t))?.message ?? [], n = lastReplyAt(msgs), sw = msgs[n]?.swipes?.length > 1 && Number.isInteger(msgs[n].swipeId) ? msgs[n].swipeId : null;
    if (n < 1 || n !== lastOutIndex || msgs.slice(n + 1).some((m) => !m.isComment)) return no('다시 반영할 응답이 없어요.');
    const miss = sess.current.meta.auxMiss || null, send = await sendOf(sess, n);
    if (!miss && !send) return no('이 응답을 보낼 때의 기록이 남아 있지 않아요 — 리롤해 주세요.');
    const clean = !!send && (!miss || miss.mark === stateMark(sess.current));
    const base = clean ? engine.reconcileState(schema, send) : sess.current;
    const narr = engine.dropThoughts(stripMarkers(String(msgs[n].data ?? ''))), setup = await sess.isSetupTurn(n);
    if (!setup && !engine.auxHasWork(schema, base, narr)) return no('이 봇은 보조 모델에게 시킬 일이 없어요.');
    const vnCfg = vnMod.vnConfig(schema), scene = () => (vnCfg ? JSON.stringify([vnScene(schema, vnCfg, sess.current), sess.current.meta.vnMove]) : ''), was = scene();
    if (sess !== session || taken()) return no(TURN_BUSY_MSG);   // 읽는 사이 말을 보냈다
    let release = null;
    auxRedo = { n, sess }; auxRedoNote = null; clearTimeout(auxRedoTimer);
    turnBusy = true; turnBusyAt = Date.now(); working++;
    let res = null;
    try {
      await updateControlStrip();
      if (panelBuilt) renderPanel();
      const q = setup ? { prompt: engine.buildSetupPrompt(schema, base, narr), cap: 500, seenText: null } : auxTurn(msgs.slice(0, n), narr, base, schema);
      const a = await auxAsk(q.prompt, q.cap, setup);
      if (sess !== session || lastOutIndex !== n || turnNo !== at) { console.log('[simcore] 다시 반영 — 그사이 채팅이 넘어가서 버린다'); return (res = no('그사이 다음 말을 보냈거나 채팅을 옮겨서 넣지 않았어요.')); }
      if (typeof a !== 'string') {
        const why = a.blocked ? { kind: 'blocked' } : a.miss;
        if (miss) sess.current.meta.auxMiss = { ...why, mark: miss.mark };
        if (miss) await sess.store.save('out', n, sess.current);
        return (res = no(engine.auxMissText(why).why, !!miss));
      }
      auxRedo.landing = new Promise((r) => { release = r; });
      let log;
      if (clean) {
        const { meta: keep, sheets } = sess.current, said = [...msgs.slice(0, n)].reverse().find((m) => m.role === 'user')?.data;
        const r = setup ? await sess.onSetupOutput(n, a) : await sess.onOutput(n, a, q.seenText, [narr, said].filter(Boolean).join('\n'));
        sess.current.meta.armed = keep.armed || {};   // 걸어 둔 액션 · 고른 선택지는 이어 준다
        if (keep.pendingChoicePick != null && sess.current.meta.pendingChoice && sess.current.meta.pendingChoice.id === keep.pendingChoice?.id) sess.current.meta.pendingChoicePick = keep.pendingChoicePick;
        // 시트는 보조가 답하지 못한 뒤에도 혼자 갱신됐거나 유저가 고쳤을 수 있다 — 전송 때 상태에는 없으니 이어 주고, 벌써 갱신한 시트는 또 안 부른다 (v1.59.0)
        if (miss && sheets && sess.current.sheets) {
          for (const k of ['slots', 'prev', 'last']) if (sheets[k]) sess.current.sheets[k] = sheets[k];
          const due = sess.current.meta.sheetDue;
          if (due?.ids) { due.ids = due.ids.filter((id) => sheetMod.own(sheets.last, id)?.outIndex !== n); if (!due.ids.length) delete sess.current.meta.sheetDue; }
        }
        await sess.store.save('out', n, sess.current);
        lastChangeLog = log = r.changeLog;
        if (!setup) {
          await followProfile(n);
          try { await fillSaved(t, n, r.auxParsed?.faces); } catch (e) { console.log('[simcore] 빠진 그림 소급 실패:', e.message); }
          try { await sheetScheduleFromOutput(t, n, mode, narr); } catch (e) { console.log('[simcore] 시트 갱신 예약 실패:', e?.message ?? e); }
        }
      } else if (setup) {
        const p = engine.parseSetupResponse(a), r = engine.setupPhase(schema, sess.current, p.values, p.reasons);
        delete r.state.meta.auxMiss;
        sess.current = r.state;
        await sess.store.save('out', n, sess.current);
        lastChangeLog = log = r.changeLog;
      } else log = await applyLate(a, { t, sess, outIndex: n, seenText: q.seenText }) || [];
      swiped = false;
      if (sw !== null && sess.current.meta.swipe !== sw) { sess.current.meta.swipe = sw; await sess.store.save('out', n, sess.current); }   // 이 상태는 지금 보이는 글의 것이다 (v1.59.0)
      const count = log.filter((c) => c.source === 'llm' || c.source === 'setup').length;
      lastAux.applied = count;
      auxRedoNote = count ? `✓ 상태창에 반영했어요 — 바뀐 것 ${count}가지` : '✓ 다시 봤어요 — 바뀐 것은 없어요';
      auxRedoTimer = setTimeout(() => { auxRedoNote = null; updateControlStrip().catch(() => {}); }, 8000);
      await mirrorTurn(t);
      if (vnCfg && scene() !== was) await redrawMessage(t.chaIdx, t.chatIdx, n);   // 장소가 바뀌었으면 배경도 다시 그린다
      console.log('[simcore] 다시 반영:', count + '건', clean ? '(전송 때 상태에서)' : '(지금 상태 위에)');
      return (res = { ok: true, count });
    } catch (e) {
      console.log('[simcore] 다시 반영 오류:', e.message);
      return (res = no(`처리하다 오류가 났어요 — ${e.message}`));
    } finally {
      auxRedo = null; working--;
      if (release) release();
      if (turnNo === at && sess === session) turnBusy = false;   // 그사이 보낸 말이 있으면 잠금은 그 턴의 것이다
      try { await syncControls(); } catch (e) { console.log('[simcore] 조작 UI 갱신 실패:', e.message); }
      if (res?.ok) { try { await refreshStatusDom(); } catch { /* 다음 렌더에서 */ } }
      if (panelBuilt) renderPanel();
    }
  }

  /** 리수가 그 메시지를 다시 그리게 한다 — 리수는 글이 바뀌어야 다시 그린다. 끝의 줄바꿈 하나만 넣거나 뺀다 */
  async function redrawMessage(ca, ci, n) {
    const chat = await Risuai.getChatFromIndex(ca, ci), msg = chat?.message?.[n];
    if (!msg || msg.role !== 'char' || typeof msg.data !== 'string') return;
    msg.data = msg.data.endsWith('\n') ? msg.data.slice(0, -1) : msg.data + '\n';
    await Risuai.setChatToIndex(ca, ci, chat);
  }

  // 한 턴의 실제 처리 — 최초설정/보조 델타/틱·이벤트/이미지. 마커는 붙이지 않는다 (호출자 몫).
  // 비스트리밍은 output 핸들러가 인라인으로, 스트리밍은 finalizeOutputSettle이 한 번만 부른다.
  // t = 보낼 때 잡은 묶음. 이 안의 session · schema는 **보낸 채팅의 것**이다 (v1.59.0) — 보고 있는 채팅의 것(바깥의 같은 이름)을 가린다
  async function processTurnOutput(t, outIndex, content, chat) {
      const session = t.sess; let schema = session.schema;
      // ── 턴당 1회 가드 (v1.7.5) — 어느 경로(인라인·스트리밍 확정·후처리 재호출)로 오든 한 전송에 한 정산 ──
      // 실사고: editoutput 정규식이 저장 글의 머리를 바꾸는 카드에서 output 핸들러의 글자 접두 판정이
      // 매 청크 빗나가 청크마다 여기까지 왔다 → 보조 호출·틱·이벤트가 한 턴에 수십 번 (상태 중복 갱신),
      // 메인 스트림은 보조 응답을 기다리느라 정지 (v1.0.1 증상 재발). lastSettledKey는 확정 경로만
      // 지켰고 인라인 재진입 방어가 없었다 (협업자 진단 그대로).
      // 키는 outIndex를 안 넣고 채팅까지만 — 판정이 빗나간 인라인은 length로, 뒤늦게 판정이
      // 맞은 확정 경로는 length-1로 **같은 글을 다른 번호**로 부르므로 outIndex를 넣으면 둘 다 굴러간다.
      // 가드는 beforeRequest(새 턴·리롤)에서 풀린다. multiline 다중 응답은 첫 글만 굴린다.
      const turnKey = session.store.p;
      if (turnKey === turnProcessedKey) {
        console.log('[simcore] 같은 턴 재진입 차단 — 마커만 (outIndex', outIndex + ')');
        return { content };
      }
      turnProcessedKey = turnKey;
      await placeTurn(t, outIndex, chat);
      const mode = await resolveAuxMode();
      const narr = engine.dropThoughts(content), think = content.slice(0, content.length - narr.length);   // 추론 모델의 생각은 보조에게 안 보낸다 (v1.58.0) — 저장되는 글에는 그대로
      // 전송 시점의 seq가 기준 (v1.14.10) — 확정 시점(마지막 조각 1.6초 뒤)에 읽으면 빠른 보조가 이미 올려 둔 뒤라 30초 '응답 없음'으로 델타를 잃었다
      const baseSeq = t.seq ?? (chat?.scriptstate?.['$simcore_aux_seq'] ?? null);

      // 최초설정 턴: 절대값 세팅 경로 (정기 틱·이벤트 없음)
      if (await session.isSetupTurn(outIndex)) {
        if (mode === 'lua') {
          // 루아 브리지가 setup 프롬프트로 호출 중 — 결과를 폴링해 적용 (설정 소비는 그때)
          if (viewing(t)) lastOutIndex = outIndex;
          pollLuaBridge(t, outIndex, true, baseSeq);
          return { content };
        }
        let setupText = null, miss = null;
        if (mode !== 'off') {
          setupText = await auxAsk(session.getSetupPrompt(narr), 500, true);
          if (setupText.miss) { miss = setupText.miss; setupText = null; }
        }
        if (setupText && setupText.blocked) {
          // 차단됨: 설정을 소비하지 않고 파이프라인 밖에서 재시도
          const setupPrompt = session.getSetupPrompt(narr);
          scheduleDeferredAux(setupPrompt, 500, async (text) => {
            const sess = await landOn(t, outIndex);   // 다음 턴이 진행됐으면 버린다 (v1.14.6)
            if (!sess) { console.log('[simcore] 최초설정 지연 결과 폐기 — 턴이 바뀜'); return; }
            const r = await sess.onSetupOutput(outIndex, text);
            if (viewing(t)) lastChangeLog = r.changeLog;
            lastAux.applied = r.changeLog.length;
            await landed(t, sess, outIndex);
            console.log('[simcore] 최초설정 지연 적용:', r.changeLog.length, '개 변수');
          }, '최초설정', () => blockedMiss(t, outIndex));
          if (viewing(t)) lastOutIndex = outIndex;
          return { content };
        }
        const r = await session.onSetupOutput(outIndex, typeof setupText === 'string' ? setupText : null, miss);
        if (await handOver(t, outIndex)) lastChangeLog = r.changeLog;
        await mirrorTurn(t);
        await updateControlStrip();   // 못 받았으면 알린다 (v1.58.0)
        console.log('[simcore] 최초설정 적용:', r.changeLog.length, '개 변수');
        return { content };
      }

      let auxText = null, miss = null;   // miss — 보조가 답하지 못한 까닭 (v1.58.0)
      // 프롬프트를 만들 때 본 글. 델타를 받을 때 같은 글로 같은 필터를 돌려야 어긋나지 않는다.
      // (aux 경로에서만 채워진다 — 브리지 모드는 필터를 안 쓰므로 null 그대로 둔다)
      let seenText = null;
      const allowCount = schema.updater?.allow?.length ?? 0;
      // ⚠ 호출 여부는 허용 변수 개수로 정하지 않는다. 이미지와 행동 제안이 이 호출에
      // 얹혀 가기 때문이다 — 변수 0개(에셋 전용) 봇에서 개수로 끊으면 이미지가 영영 안 붙었다.
      const hasWork = engine.auxHasWork(schema, session.current, narr);
      console.log('[simcore] output 처리 시작:', { outIndex, mode, allowCount, hasWork });
      if (mode === 'off') {
        lastAux = { status: '호출 건너뜀 — 설정값이 off', raw: '', applied: 0 };
      } else if (!hasWork) {
        lastAux = { status: schema.vars.length
          ? '호출 건너뜀 — 허용 변수 목록이 비어 있음 ([세부 편집기]→[AI 설정]에서 추가 필요)'
          : '호출 건너뜀 — 시킬 일이 없음 (변수도 에셋 팩도 없는 봇)', raw: '', applied: 0 };
      }
      // 낱말 시간 고정표 판정 글 (v1.14.6) — 모드와 무관하게 서사+이번 유저 글. 전엔 aux 경로에서만 채워져 루아·off 모드에선
      // "수업"→50분 같은 고정이 영영 안 걸렸다 (seenText가 v1.9.11부터 두 번째 쓰임새를 얻었는데 어댑터는 그대로였다)
      let pinUserText = null;
      { const ms = chat?.message ?? []; for (let i = ms.length - 1; i >= 0; i--) if (ms[i].role === 'user') { pinUserText = ms[i].data; break; } }
      const pinText = [narr, pinUserText].filter(Boolean).join('\n');
      if (mode === 'aux' && hasWork) {
        const q = auxTurn((chat?.message ?? []).slice(0, outIndex), narr, session.current, schema);
        seenText = q.seenText;
        if (viewing(t)) trackMentionGates(seenText); // 침묵 실패 감지용 개방 통계
        const a = await auxAsk(q.prompt, q.cap);
        if (typeof a === 'string') auxText = a;
        else if (a.blocked) {
          // 차단됨: 델타를 파이프라인 밖에서 받아 소급 적용 — 즉시 경로에서는 변화 없이 진행 (틱·이벤트는 아래에서 정상 처리).
          // 이미지는 소급 삽입 안 한다 — 본문은 이미 확정돼 나갔다 (다음 턴부터 정상)
          scheduleDeferredAux(q.prompt, q.cap, async (text) => {
            const sess = await landOn(t, outIndex);
            if (!sess) { console.log('[simcore] 지연 결과 폐기 — 다음 턴이 진행됨 (out', outIndex, '/ 지금', lastOutIndex + ')'); lastAux.status = `${lastAux.status || ''} · 지연 결과가 늦게 와서 버림`; return; }
            await applyLate(text, { t, sess, outIndex, seenText });
            if ((sess.current.meta.vnMove?.moves || sess.current.meta.vnMove?.start) && viewing(t) && lastOutIndex === outIndex && !turnBusy) {
              await redrawMessage(t.chaIdx, t.chatIdx, outIndex);
            }
          }, '델타', () => blockedMiss(t, outIndex));
        } else miss = a.miss;
        if (!auxText) console.log('[simcore] 즉시 경로 변화 없음 (지연 적용 대기 중이거나 응답 없음)');
      }

      const r = await session.onOutput(outIndex, typeof auxText === 'string' ? auxText : null, seenText, pinText, miss);
      const here = await handOver(t, outIndex);   // 보고 있는 채팅이면 화면도 이 결과로 (v1.59.0)
      if (here) {
        await followProfile(outIndex);
        schema = session.schema;
      }
      // 이미지 게이트(when)는 갱신 후 상태로 판단 — 이번 턴 서사가 반영된 값이 기준이다
      let imgTag = null;
      if (mode === 'aux') {
        if ((schema.assets?.by ?? 'aux') === 'aux_flow') content = think + await resolveImagesFlow(narr, r.auxParsed?.images, t);
        else imgTag = await resolveImageTag(r.auxParsed?.image, t);
        content = await fillFaces(content, r.auxParsed?.faces, t);
      }
      if (viewing(t)) lastChangeLog = r.changeLog;
      lastAux.applied = r.changeLog.filter((c) => c.source === 'llm').length;
      // 동적 시트 (v1.27.0) — 갱신 시점이면 토큰만 심고 뒤에서 돈다 (응답을 붙잡지 않는다, 설계 §13)
      try { await sheetScheduleFromOutput(t, outIndex, mode, content); } catch (e) { console.log('[simcore] 시트 갱신 예약 실패:', e?.message ?? e); }
      // 잘린 응답 구제 (v1.9.8) — 완성된 항목만 들어갔다. 패널 [보조 모델]과 콘솔에서 보이게
      if (r.auxParsed?.truncated) {
        lastAux.status = (lastAux.status || '') + ' · ⚠ 보조 응답이 출력 상한에 잘려 완성된 항목만 반영 (' + lastAux.applied + '건) — 보조 모델의 최대 응답 길이를 올려라';
        console.log('[simcore] 보조 응답 잘림 — 완성된 항목만 반영:', lastAux.applied + '건');
      }
      // 불일치 신고 (v0.71) — 변수에는 반영 안 됨. 패널 [보조 모델] 요약과 콘솔에서 보인다
      const confs = engine.sanitizeConflicts(r.auxParsed?.conflicts);
      if (confs.length) {
        lastAux.status = `${lastAux.status || ''} · ⚠ 서사-시스템 불일치 신고 ${confs.length}건: ${confs.join(' / ')}`;
        console.log('[simcore] 서사-시스템 불일치 신고 (반영 안 함):', confs.join(' / '));
      }
      // 감지 신고 (v0.74) — 이번 턴엔 반영 안 됨. 다음 전송 한 번만 그 변수가 낱말 없이 열린다.
      // 꺼진 봇에서는 표시도 안 한다 — 프롬프트가 안 시켰는데 온 신고는 엔진도 버린다
      const dets = schema.updater?.wordDetect === false ? []
        : engine.sanitizeDetected(schema, r.auxParsed?.detected);
      if (dets.length) {
        const names = dets.map((id) => schema.vars.find((v) => v.id === id)?.label ?? id).join(', ');
        lastAux.status = `${lastAux.status || ''} · 🔎 잠긴 변수 감지 ${dets.length}건: ${names} — 다음 턴 열림`;
        console.log('[simcore] 잠긴 변수 감지 신고 (다음 턴 개방):', dets.join(', '));
      }
      // 거부 원장 (v1.14.5) — 보조 제안 중 안 받은 것과 그 이유. 전엔 "N개 제안 / M건 적용" 건수뿐이라 왜 빠졌는지 알 길이 없었다
      if (r.rejected?.length) {
        const hard = r.rejected.filter((x) => !x.soft), soft = r.rejected.filter((x) => x.soft);
        const txt = (xs) => xs.slice(0, 6).map((x) => `${x.id}(${x.why})`).join(', ');
        if (hard.length) lastAux.status = `${lastAux.status || ''} · ⛔ 거부 ${hard.length}건: ${txt(hard)}`;
        if (soft.length) lastAux.status = `${lastAux.status || ''} · ✂ 손질 ${soft.length}건: ${txt(soft)}`;
        console.log('[simcore] 보조 제안 거부·손질:', txt(r.rejected));
      }
      console.log('[simcore] 이번 턴 적용된 변화:', r.changeLog.length + '건',
        r.changeLog.map((c) => c.id).join(', ') || '(없음)',
        '/ 보조 파싱:', r.auxParsed ? Object.keys(r.auxParsed.changes).length + '개 제안' : '실패');
      await mirrorTurn(t);
      if (gameNotice === TURN_BUSY_MSG) gameNotice = null;   // 턴이 끝났다 — 이제 눌러도 된다 (v1.58.1)
      await syncControls(); // 턴이 지나며 쿨다운·조건이 바뀌었으므로 조작 UI 갱신
      // 루아 브리지 모드: 틱·이벤트는 위에서 즉시 처리, 델타는 브리지 결과 폴링으로 소급
      if (mode === 'lua' && allowCount > 0) pollLuaBridge(t, outIndex, false, baseSeq);
      return { content: (imgTag ? imgTag + '\n\n' : '') + content };
  }

  // ── VN 표시 ── (v1.29.0) 설계 docs/design-VN-무대.md §9 — 재료를 모아 vn.renderVnMessage에 넘긴다. 화면 전용: 상태 · 저장된 글은 안 바꾼다.
  // 이 구간과 아래 'VN 전체화면' 구간은 test-vn이 떼어 돌린다 — 새 바깥 이름을 부르면 그쪽 목록에도 넣을 것 (금지 #8)
  const VN_KEEP = 80;            // 메시지별로 기억하는 것의 상한 (histStates와 같은 크기)
  const VN_ASSETS_TTL_MS = 10000;
  let vnGen = -1;
  /** 채팅별 기억 — 상태 캐시(histStates)가 새로 서면 같이 새로 선다 (채팅 전환 · 초기화) */
  function vnMem() {
    if (!vnCache || vnCache.key !== histStates) vnCache = { key: histStates, gen: ++vnGen, start: new Map(), chars: new Map(), btns: new Map(), pages: new Map(), at: new Map(), hot: new Map(), shows: new Map(), assets: null, assetsAt: 0 };
    return vnCache;
  }
  function vnKeep(map, k, v) {
    map.set(k, v);
    if (map.size > VN_KEEP) map.delete(Math.min(...map.keys()));
  }
  /** 전송 · 되감기로 시작 상태가 새로 저장되면 옛 것을 버린다 (리롤이 같은 번호를 다시 쓴다). 그 답을 읽던 자리도 끝났다 — 새 답은 첫 쪽부터 (v1.59.0) */
  function vnForgetStart(index) {
    if (!vnCache) return;
    vnCache.start.delete(Number(index));
    const at = vnCache.at.get(Number(index) + 1);
    if (at) at.over = true;
  }

  let vnPaints = false, vnSpied = 0;
  /** 달라진 것만 옮겨 그리는 리수인가 (리수바드, v1.59.0). 원래 리수는 글이 바뀔 때마다 메시지를 통째로 새로 그린다 — 도는 동작을 이어 두면 그때마다 처음부터 다시 돈다 */
  function vnSpy() {
    if (vnPaints || !hitDoc || Date.now() - vnSpied < 1000) return;
    vnSpied = Date.now();
    Promise.resolve(hitDoc.querySelector('[data-painter-body]')).then((el) => { vnPaints = !!el; vnFree([el]); }).catch(() => {});
  }
  // 한 그림의 동작이 끝나기까지(ms) — 0.25초 기다렸다 0.6초. 소리가 딸리면 순찰이 소리를 트는 데까지 더 걸린다. 통째로 새로 그리는 리수에서는 시작하기 전까지만
  const VN_MOVE_MS = 900, VN_LOUD_MS = 1600, VN_STILL_MS = 300;
  /**
   * 글 하나를 읽던 자리 (v1.59.0) — { i 묶음, t 켜진 때, done 다 켜짐, head · keys 글의 지문, textAt 글이 바뀐 때, gen 처음으로 돌린 횟수, fx 지금 그림의 동작 · 소리, born 그것이 생긴 때, ring 아직 안 낸 소리, go · goAt 소리를 튼 층과 때 }.
   * 읽던 쪽까지의 글이 그대로면 자리를 지키고 다른 답이면 첫 쪽부터. 글이 나오고 있던 참이면(1초) 늘 지킨다 — 다 온 순간 출력 정규식이 앞쪽 글을 다듬는다.
   * 동작과 소리는 글이 아니라 **그 그림이 생긴 때부터** 한 번 — 흘러나오는 글은 첫 조각에 그림이 아직 없다.
   */
  function vnSeat(mem, n, last, { pages, idle, head, keys }) {
    const now = Date.now(), was = mem.at.get(n), m = was ? Math.min(was.i, keys.length - 1) : 0;
    const same = was && !was.over && (!was.keys || now - was.textAt < 1000 || (m ? was.keys[m] === keys[m] : head.startsWith(was.head) || was.head.startsWith(head)));
    const at = same ? was : { i: 0, t: now, done: false, gen: was ? was.gen + 1 : mem.gen, ...(was && !was.over ? { fx: was.fx, born: was.born, ring: was.ring } : {}) };
    if (!same) vnKeep(mem.at, n, at);
    const end = pages[pages.length - 1];
    if (end?.late && at.whole === keys[keys.length - 1]) { Object.assign(end, end.late); end.late = null; }   // 그림으로 끝난 글 — 순찰이 벌써 켰다
    const pg = pages[Math.min(at.i, pages.length - 1)], reread = same && !was.keys;   // reread — 화면에서 되읽은 자리: 그림은 벌써 서 있었다
    if (idle) at.t = now;
    if (pg?.fx && pg.fx !== at.fx) Object.assign(at, { fx: pg.fx }, n >= last && !reread ? { born: now, ring: pg.se ? now : null, go: null } : {});
    if (at.keys?.[at.keys.length - 1] !== keys[keys.length - 1]) at.textAt = now;
    Object.assign(at, { head, keys });
    return { i: at.i, age: at.done ? 1e9 : now - at.t, fresh: n >= last && !at.done && now - at.t < 300, gen: at.gen, go: at.go,
      moving: now < (vnPaints ? Math.max((at.born || 0) + (pg?.se ? VN_LOUD_MS : VN_MOVE_MS), (at.goAt || 0) + VN_MOVE_MS) : (at.born || 0) + VN_STILL_MS) };
  }

  /** 메시지 N의 시작 상태 = 전송 스냅샷 send:N-1 → pre:N-1 → 앞 메시지의 끝 out:N-2(메시지를 지워 시간선이 다시 선 채팅) → 없음(null). 저장소는 번호마다 한 번만 읽는다 */
  function vnStartState(n) {
    const mem = vnMem(), at = n - 1;
    if (!mem.start.has(at)) {
      const store = session.store;
      vnKeep(mem.start, at, (async () => {
        try {
          const fit = (st) => (st ? engine.reconcileState(schemaForState(st), st) : null), sent = await store.load('send', at), before = (await store.load('pre', at)) ?? (await store.load('out', at - 1));
          return { st: fit(sent ?? before), left: sent ? fit(before) : null };   // left = 보내기 직전, 곧 앞 글이 끝난 때 (v1.69.0) — 단추가 장소를 바꿨는지 견준다
        } catch (e) { console.log('[simcore] VN 시작 상태 읽기 실패:', at, e.message); return { st: null, left: null }; }
      })());
    }
    return mem.start.get(at);
  }

  /**
   * 이 글의 후원 연출 가운데 이미 보여 준 것 (v1.62.0) — { key, list, done, t }. 다시 그려져도 또 나오지 않게 한다. 리롤하면(글이 다르면) 처음부터.
   * 메시지 안에서는 CSS가 혼자 재생해 무엇이 나왔는지 모른다 — 처음 그리고 4초가 지나 다시 그려지면 다 나온 것으로 친다(내려 읽던 자리 위의 것이 한꺼번에 터진다).
   */
  function castSeen(mem, n, tag, content) {
    const key = `${tag}|${String(content).replace(/\s+/g, '').slice(0, 60)}`, was = mem.shows.get(n), now = Date.now();
    if (was?.key === key) { if (!vnFs && now - was.t > 4000) for (const x of was.list) was.done.add(x.n); return was; }
    const it = { key, list: [], done: new Set(), t: now, fs: !!vnFs, now: () => (vnFs?.show?.on && vnFs.show.id === n ? vnFs.show.n : null) };   // now = 지금 나오는 중인 것 — 다시 그려도 그대로 둔다(끊기지 않게)
    vnKeep(mem.shows, n, it);
    return it;
  }

  /** 에셋 이름 — 실존 대조 Set과 번호 무리. 스트리밍 조각마다 카드를 다시 읽지 않게 잠깐 들고, 오래되면 뒤에서 새로 읽는다 */
  function vnAssetIndex() {
    const mem = vnMem();
    const read = async () => {
      try {
        const { sources } = await getAssetSources(false);
        const names = [...sources.flatMap((s) => s.names), ...modulePackState.moduleAssetNames];
        return { set: assetsMod.assetNameSet(names), picks: new Map(assetsMod.variantGroups(names).filter((g) => !g.shadowed).map((g) => [g.base, g.picks])) };
      } catch (e) { console.log('[simcore] VN 에셋 이름 읽기 실패:', e.message); return { set: null, picks: new Map() }; }
    };
    if (!mem.assets) { mem.assets = read(); mem.assetsAt = Date.now(); }
    else if (Date.now() - mem.assetsAt > VN_ASSETS_TTL_MS) {
      mem.assetsAt = Date.now();
      read().then((v) => { mem.assets = Promise.resolve(v); });
    }
    return mem.assets;
  }

  /** 머리 위 아이콘에 실을 것 (v1.68.0) — 싣는 글의 번호를 적어 두고, 마우스가 머무는지 보는 순찰을 세운다 */
  function tieMarks(n) {
    try {
      const marks = bondMod.bondMarks(schema, session.current);
      if (marks) tieWatch(n);
      return marks;
    } catch { return null; /* 부팅 중 */ }
  }

  /** 마지막 답의 번호 — liveFrom과 같다(이 구간은 시험이 떼어 돌린다) */
  const vnLast = () => (session.sent != null ? session.sent + 1 : lastOutIndex >= 0 ? lastOutIndex : (histStates.size ? Math.max(...histStates.keys()) : -1));
  /** n번 글의 대사창에 띄울 선택지 (v1.71.0) — 마지막 글에만, 답을 기다리는 동안은 없다 */
  function vnAsk(n) {
    if (turnBusy || session?.sent != null || !session?.current?.meta?.pendingChoice || vnFs?.guide || n < vnLast()) return '';
    try { return vnMod.askHtml(schema, session.current); } catch (e) { console.log('[simcore] 대사창 선택지:', e.message); return ''; }
  }

  const vnScene = (sch, cfg, st) => vnMod.stateScene(sch, cfg, st, { makeLookup: engine.makeLookup, mapView: mapMod.mapView });

  /** 걸어 둔 액션 id들 — 전체화면 단추에 ✓를 단다 */
  function vnArmed() {
    try { return [...currentActionStates().filter((s) => s.armed).map((s) => s.id), ...(session.current.meta.did || [])]; } catch { return []; }   // did — 즉시 처리해 둔 것 (v1.49.0)
  }

  /** 마커가 붙은 글 하나 → VN 틀 HTML. VN 봇이 아니거나 못 그리면 null — 훅이 지금까지의 길로 그린다 */
  async function vnRender(content, renderFor, thin = null) {
    const base = vnMod.vnConfig(schema);
    if (!base || !session) return null;
    const marks = [...content.matchAll(MARKER_RE)];
    if (!marks.length) return null;
    vnSpy();
    try {
      const idxStr = marks[marks.length - 1][1], n = Number(idxStr);
      const mem = vnMem();
      const [{ st: start, left }, assets] = await Promise.all([vnStartState(n), vnAssetIndex()]);
      if (!session || mem.key !== histStates) return null;   // 기다리는 사이 채팅이 바뀌었다
      // '지난 메시지' 판정은 renderFor와 같다 — 앵커보다 작은 번호만
      const last = vnLast();
      const snap = last >= 0 && n < last ? histStates.get(n) ?? null : session.current;
      const st = snap || session.current;
      const sch = snap && snap !== session.current ? schemaForState(snap) : schema;
      const cfg = { ...base, bg: (vnMod.vnConfig(sch) || base).bg };   // 칸 값은 지금 판 — 메시지마다 다르면 CSS가 서로 덮는다
      const end = vnScene(sch, cfg, st);
      const from = start && snap ? vnScene(schemaForState(start), cfg, start) : null;
      const lookup = engine.makeLookup(sch, st.vars);
      const packs = sch.assets?.packs || [], open = assetsMod.openPacks(sch, lookup);
      let prev = -1;
      for (const k of mem.chars.keys()) if (k < n && k > prev) prev = k;
      // vn.actions (v1.31.0) — 전체화면 단추 칸에 함께 둘 액션(하루 마감처럼 늘 쓰는 것). 누르면 상태창 단추와 같은 길로 걸린다
      const onAir = base.cast && st.stream && st.stream.live ? st.stream : null;   // 🔴 라이브 방송 (v1.42.0) — 이 글이 나올 때 라이브였나(스냅샷)
      const acts = [...(cfg.actions || []), ...(onAir ? streamMod.streamConfig(sch)?.actions || [] : [])].map((id) => (schema.actions || []).find((a) => a.id === id)).filter(Boolean).map((a) => ({ key: `act_${a.id}`, kind: 'action', tab: a.id, label: a.label ?? a.id, icon: '', armed: vnArmed().includes(a.id) }));
      const buttons = cfg.buttonsPct ? [...utilButtonSpecs(), ...acts] : [];
      let clickable = false;
      try { clickable = hitState === 'on'; } catch { /* 부팅 중 — 클릭 조작이 아직 안 섰다 */ }
      if (base.fx?.sound) mem.sounds = [base.fx.sound.filter((x) => vnMod.soundFile(x.name, assets.set)).length, base.fx.sound.length];   // 표정 소리 (v1.43.0) — 첫 그림의 소리는 순찰이 한 번 튼다
      if (base.bgm) { const l = [...new Set(base.bgm.map((x) => x.name))]; mem.tunes = [l.filter((x) => vnMod.soundFile(x, assets.set)).length, l.length]; }   // 배경음악 (v1.46.0)
      const feats = n >= last && session.sent == null ? achPops(n) : null;   // 업적 (v1.63.0) — 방금 온 글에만
      const notes = n >= last && session.sent == null ? paperPops(n) : null;   // 결과 종이 (v1.64.0)
      const shown = ((cfg.castFx && onAir) || notes || feats) && n >= last && session.sent == null ? castSeen(mem, n, cfg.castFx && onAir ? onAir.live.from : 'a', content) : null;   // 후원 연출 (v1.62.0) — 답이 다 온 마지막 글에만
      const r = vnMod.renderVnMessage(stripMarkers(content), {
        cfg, n, assetSet: assets.set, picks: assets.picks,
        packs: [...open, ...packs.filter((p) => !open.includes(p))],   // 닫힌 팩도 뒤에 — 이미 쓴 태그는 조건이 닫힌 뒤에도 그림이다
        startWords: from && from.words, startPlace: from && from.place, endWords: end.words, endPlace: end.place, startSky: from && from.sky, endSky: end.sky, startTune: from && from.tune, endTune: end.tune, wasHot: !!mem.hot.get(Math.max(-1, ...[...mem.hot.keys()].filter((k) => k < n))),
        cueScenes: (specs) => { let s = st; return specs.map((x) => vnScene(sch, cfg, s = vnMod.cueState(sch, cfg, s, x))); },   // 무대 지시 (v1.38.0) — 앞 지시에 이어 쌓는다
        sceneMoves: n <= last ? snap?.meta?.vnMove?.moves : null,
        placeScene: (place, at = null) => (at != null && left ? vnScene(schemaForState(left), cfg, vnMod.stateAt(schemaForState(left), left, place, at)) : vnScene(sch, cfg, vnMod.stateAt(sch, start || st, place))),   // at = 단추를 누르기 전 날의 시계 (v1.77.1)
        sceneStart: n <= last ? snap?.meta?.vnMove?.start ?? null : null, ...vnMod.leftClock(left, start),
        moveAnchor: n <= last ? snap?.meta?.vnMove?.anchor ?? null : null,   // 생성 중인 글엔 지난 턴의 인용이 남아 있다
        prevChars: prev >= 0 ? mem.chars.get(prev) : [], left: left && start && snap ? vnScene(schemaForState(left), cfg, left) : null,   // 단추로 떠난 턴은 답을 쓰기 전에 장소가 바뀌어 있다 — 글이 떠나는 장면부터 시작하면 배경이 앞서간다 (v1.69.0)
        statusHtml: renderFor(idxStr), statusTop: sch.statusUI?.position === 'top', buttons, fsOk: clickable,
        cast: onAir ? { live: onAir.live, chat: onAir.chat, drip: n >= last && castDrip?.s === session ? castDrip : null, tools: n >= last && clickable, post: streamMod.canPost(schema, session.current).ok, ...(cfg.castFx ? { show: onAir.show, play: !!shown, done: shown && new Set([...shown.done].filter((k) => k !== shown.now())), playing: shown?.now() } : {}) } : null,
        papers: notes && { pops: notes, done: new Set([...shown.done].filter((k) => k !== shown.now())), playing: shown.now() },
        ach: feats && { pops: feats, done: new Set([...shown.done].filter((k) => k !== shown.now())), playing: shown.now(), wall: achWall(feats) },
        lean: !!thin && thin(n, schema),   // 같은 CSS가 배경에 실려 있다 (v1.61.0)
        aired: !!onAir || session.current.stream?.seq > 1,   // 방송을 한 적이 없는 채팅에는 방송 CSS를 안 싣는다 (v1.59.0)
        ties: n >= last && session.sent == null && !onAir ? tieMarks(n) : null,   // 머리 위 아이콘 (v1.68.0)
        ask: n >= last ? vnAsk(n) : null,
        at: (x) => vnSeat(mem, n, last, x), more: turnBusy && n >= last,
        fs: vnFs && vnFs.pin && n >= vnFs.n ? { pin: vnFs.pin, hidden: vnFs.hidden, center: vnFs.center, paged: vnFs.paged, menu: vnFs.menu, redo: vnFs.redo?.n === n, mute: vnFs.mute, level: vnFs.bgm?.level } : null,
      });
      const late = r.pages[r.pages.length - 1]?.late;
      if (late) late.t = Date.now();
      if (shown) shown.list = r.shows || [];
      vnKeep(mem.pages, n, r.pages);
      vnKeep(mem.hot, n, r.hot);
      vnKeep(mem.chars, n, r.lastChars);   // 다 내려간 글도 적는다 (v1.69.0) — 안 적으면 다음 글이 그 앞의 글에서 사람을 데려온다
      vnKeep(mem.btns, n, buttons);
      return r.html;
    } catch (e) { console.log('[simcore] VN 표시 오류 — 지금까지의 모양으로 그린다:', e.message); return null; }
  }
  // ── VN 표시 끝 ──

  // ── VN 전체화면 ── (v1.29.0, 확장층 — docs/design-권한-단계.md) 마지막 VN 메시지의 틀을 채팅 칸에 고정한다.
  // 플레이어가 [⛶]를 누르는 것이 곧 허가다: 누르기 전엔 메인 화면에 아무것도 안 쓰고, [▭] · 채팅 전환 · 언로드 · 제거에서 전부 걷는다.
  // 리수바드는 fixed를 화면이 아니라 어느 조상(main[data-chat-pane], contain:layout)에 가둔다 — 놓인 자리를 재서 어긋난 만큼 메운다.
  const VN_FULL = ['sim-vn-full', 'sim-vn-hidebox', 'sim-vn-center', 'sim-vn-paged', 'sim-vn-menuon', 'sim-vn-redoon', 'sim-vn-mute', 'sim-vn-mu-low', 'sim-vn-mu-off', 'sim-vn-mu-high'];
  let vnSyncing = null;
  /**
   * 리수에게 물은 것의 답을 ms까지만 기다린다 (v1.34.0). 답은 드물게 영영 안 온다 — 그때 기다리는 채로 두면 클릭 잠금 · 순찰이 안 풀려
   * [▭ 최소화]까지 다 먹통이 되고 새로고침해야 했다(2026-12-22 실기). 늦으면 던지고, 부르는 쪽이 잠금을 푼다.
   */
  function vnWithin(p, ms, what) {
    let t;
    const late = new Promise((_, no) => { t = setTimeout(() => no(new Error(`리수의 답이 ${ms}ms 안에 안 왔다 — ${what}`)), ms); });
    return Promise.race([p, late]).finally(() => clearTimeout(t));
  }
  /** 다 쓴 화면 요소를 놓는다 — 리수는 건네준 요소를 우리가 놓을 때까지 붙들고 있다. 놓기가 없는 판이면 조용히 넘어간다 */
  function vnFree(els) {
    for (const el of els) { try { if (el && typeof el.release === 'function') Promise.resolve(el.release()).catch(() => {}); } catch { /* 놓기가 없는 판 */ } }
  }
  /** used를 주면 받은 요소를 거기 적어 둔다 — 부르는 쪽이 끝나고 vnFree로 놓는다 */
  async function vnList(root, sel, used) {
    const els = await root.querySelectorAll(sel);
    if (used && typeof els.at === 'function') used.push(els);
    const n = typeof els.length === 'function' ? await els.length() : els.length;
    const out = await Promise.all(Array.from({ length: n }, (_, i) => (typeof els.at === 'function' ? els.at(i) : els[i])));
    if (used) used.push(...out);
    return out;
  }
  /** 클래스 이름이 꼭 맞는 요소 하나 — 번호가 붙은 이름은 부분 일치로 찾으면 1이 10에 걸린다 */
  async function vnPart(root, c, used) {
    const el = await root.querySelector(`.x-risu-${c},.${c}`);
    if (used) used.push(el);
    return el;
  }
  /** 전체화면을 켜고 끌 때 — 선택지는 대사창이 맡으므로 입력창 위의 것을 떼고 붙인다 (v1.71.0) */
  const vnStrip = () => { if (session?.current?.meta?.pendingChoice) updateControlStrip().catch(() => {}); };
  /** 지금 갈림길을 대사창이 보여 주나 */
  const vnAsks = () => { if (!vnFs?.up || vnFs.guide || !vnMod.vnConfig(schema)?.ask) return false; try { return CSS.supports('animation-timeline: --x'); } catch { return true; } };
  const VN_SHOWN = '[class*="sim-vn-frame"]:not([style*="display:none"]):not([style*="display: none"])';
  /** 화면의 VN 틀들 — [{ el, cls, n }]. shown = 우리가 숨긴 지난 글은 빼고 (v1.59.0) */
  async function vnFrames(used, shown = false) {
    const els = (await vnList(hitDoc, shown ? VN_SHOWN : '[class*="sim-vn-frame"]', used)).filter(Boolean);
    const cls = await Promise.all(els.map((el) => safeCall(el, 'getClassName', 'className')));
    return els.map((el, i) => ({ el, cls: String(cls[i] ?? ''), n: Number(/sim-vn-n-(\d+)/.exec(String(cls[i] ?? ''))?.[1] ?? -1) }));
  }
  /** n번 글의 틀 — 화면의 글을 다 훑지 않고 번호로 바로 (v1.59.0). 그렇게 못 찾는 화면이면 훑는다 */
  async function vnFrame(n, used) {
    const el = await vnPart(hitDoc, `sim-vn-n-${n}`, used);
    return el ? { el, n } : (await vnFrames(used)).find((f) => f.n === n);
  }
  // 클래스는 리수가 붙이는 x-risu- 꼴과 맨 꼴을 같이 — 어느 쪽 CSS가 살아 있든 맞게
  async function vnSetClass(el, c, on) {
    await Promise.all([`x-risu-${c}`, c].map((k) => (on ? el.addClass(k) : el.removeClass(k))));
  }

  /** 입력창 칸 — 입력창을 품은, 채팅 상자 바로 아래 자식 */
  async function vnBar(chatEl, used) {
    let box = await chatEl.querySelector('.text-input-area');
    used.push(box);
    for (let i = 0; box && i < 12; i++) {
      const up = await box.getParent();
      used.push(up);
      if (!up || /(?:^|\s)default-chat-screen(?:\s|$)/.test(String(await safeCall(up, 'getClassName', 'className') ?? ''))) { if (!up) box = null; break; }
      box = up;
    }
    return box;
  }
  /** 고정할 칸 — 채팅 상자에서 입력창 칸과 그 위 플러그인 패널(조작줄)을 뺀 곳. me를 주면 입력창 칸을 거기 들고 있다가 다시 쓴다 — 안 바뀌는 것을 0.2초마다 거슬러 올라가 찾지 않게 (v1.59.0) */
  async function vnMeasure(chatEl, used = [], me = null) {
    used.push(chatEl);
    const c = chatEl && await chatEl.getBoundingClientRect();
    if (!c || !(c.width > 0 && c.height > 0)) return null;
    let bottom = c.bottom, strip = false, ir = me?.bar && await safeCall(me.bar, 'getBoundingClientRect');
    if (!(ir?.height > 0)) {   // 처음이거나, 리수가 그 칸을 새로 그렸다
      const box = await vnBar(chatEl, used);
      if (me) { vnFree([me.bar]); me.bar = box; if (box) used.splice(used.lastIndexOf(box), 1); }
      ir = box && await box.getBoundingClientRect();
    }
    const lower = (r) => r && r.height > 0 && r.top > c.top + 80 && r.top < bottom;   // 채팅이 밀려 화면 밖에 있는 패널은 무시
    if (lower(ir)) bottom = ir.top;
    for (const p of await vnList(chatEl, '[data-plugin-chat-panel]', used)) {
      const r = p && await p.getBoundingClientRect();
      if (lower(r)) { bottom = r.top; strip = true; }
    }
    return { left: c.left, top: c.top, width: c.width, height: Math.max(120, bottom - c.top), strip };
  }

  /**
   * ↻ 리롤 (v1.60.0, 유저 요청) — 전체화면은 메시지 밑의 리롤 단추를 덮는다. 플러그인은 리수의 단추를 대신 누를 수 없다(화면 요소에 click이 없다). 그래서 메뉴를 펼친 동안
   * 리수의 진짜 단추를 안 보이게 우리 칸 위에 얹어 둔다 — 누르면 리수가 평소처럼 리롤한다(되묻기 · 앞 답 보관 · 실패하면 되돌리기가 다 리수의 것이다). 접거나 끄면 제자리로.
   * 순찰이 0.2초마다 다시 본다: 창 크기가 바뀌거나 리수가 단추를 새로 그리면 어긋난다. 답을 만드는 중이거나 단추를 못 찾으면 칸을 숨긴다.
   */
  async function vnRedo(me, frame) {
    if (me.redoing || (!me.menu && !me.redo)) return;
    const used = [], here = () => vnFs === me && me.menu, was = me.redo;
    me.redoing = true;
    try {
      // 옆에 같은 이름의 ›(다음 답)도 있다 — 마지막 것이 순수한 리롤이다. 첫 글(-1)의 것은 다른 인사말로 넘기는 단추라 뺀다
      const el = here() && !turnBusy && frame.n >= 0 ? (await vnList(hitDoc, `[data-chat-index="${frame.n}"] .button-icon-reroll`, used)).pop() : null;
      if (el && here()) {
        if (was?.n !== frame.n || !/sim-vn-redoon/.test(frame.cls || '')) await vnSetClass(frame.el, 'sim-vn-redoon', true);
        const item = await vnPart(frame.el, 'sim-vn-redo', used), [r, b, css] = await Promise.all([item?.getBoundingClientRect(), el.getBoundingClientRect(), safeCall(el, 'getStyleAttribute')]);
        if (r?.width > 0 && here()) {
          if (['left', 'top', 'width', 'height'].some((k) => Math.abs(r[k] - b[k]) > 1) || !/opacity/.test(css || '')) await el.setStyleAttribute(`position:fixed!important;display:block!important;left:${r.left - me.comp.x}px;top:${r.top - me.comp.y}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:41;opacity:0;cursor:pointer`);
          me.redo = { n: frame.n, el, box: r };
          used.splice(used.indexOf(el), 1);
          if (was) vnFree([was.el]);
        }
        if (here()) return;
      }
      if (me.redo) await vnRedoOff(me);
      if (/sim-vn-redoon/.test(frame.cls || '') || was) await vnSetClass(frame.el, 'sim-vn-redoon', false);
    } catch (e) { console.log('[simcore] VN 리롤 단추:', e.message); }
    finally { me.redoing = false; vnFree(used); }
  }
  async function vnRedoOff(me) {
    const r = me.redo;
    me.redo = null;
    if (r) { try { await r.el.setStyleAttribute(''); } catch { /* 리롤하며 그 글째로 없어졌다 */ } vnFree([r.el]); }
  }

  /**
   * 대사창의 선택지를 지금 것으로 (v1.71.0) — 골랐거나, 보조의 답이 늦게 와 이제 걸렸거나, 말을 보내 답을 기다리는 중이면 화면의 것과 달라진다. 글을 다시 안 그리고 그 자리만 바꾼다.
   * 무엇이 그려져 있나는 화면에 묻는다: 리수는 제가 그린 것과 견줘 달라진 데만 고쳐서, 우리가 바꾼 자리가 언제 옛것으로 돌아왔는지 따로 셀 수 없다.
   */
  async function vnAskSync(me, top, used) {
    const want = vnAsk(top.n), id = /sim-vn-aq-\w+/.exec(want)?.[0] || '', key = `${top.n}|${id}`;
    if (!id && me.ask === key) return;
    const [seen, ...boxes] = await Promise.all([top.el.querySelector(id ? `.x-risu-${id},.${id}` : '[class*="sim-vn-aq-"]'), ...['sim-vn-asks', 'sim-vn-askt'].map((c) => vnPart(top.el, c, used))]);
    used.push(seen);
    if (vnFs !== me) return;
    me.ask = key;
    if (!seen === !id) return;
    await Promise.all(boxes.filter(Boolean).map((el) => el.setInnerHTML(castClasses(want))));
  }

  /** 한 번 맞추기 — 가장 큰 번호의 틀을 칸에 고정하고 나머지는 숨긴다. 200ms마다 돈다(창 크기 · 새 메시지 · 다시 그리기) */
  function vnSync() {
    if (!vnFs || !hitDoc) return Promise.resolve();
    if (vnSyncing) return vnSyncing;
    const me = vnFs;
    const gone = () => vnFs !== me;   // 도는 사이 걷었다 — 아무것도 더 쓰지 않는다
    const used = [];
    const run = async () => {
      try {
        // 숨겨 둔 지난 글은 안 잰다 (v1.59.0) — 답이 많을수록 느려졌다. 서 있는 것이 없으면(맨 위 글을 지웠다) 그 자리에서 전부 다시 본다
        const [t, seen] = await Promise.all([vnMeasure(await hitDoc.querySelector('.default-chat-screen'), used, me), vnFrames(used, true)]);
        const waits = (f) => /sim-vn-wait/.test(f.cls), frames = seen.some((f) => !waits(f)) ? seen : await vnFrames(used);
        if (gone()) return;
        // 틀이 섰나 — 서 있는 동안 리수 화면의 심코어 버튼을 뗀다 (v1.35.1). 다시 그리는 찰나에 잠깐 없는 것은 넘긴다
        me.miss = t && frames.length ? 0 : (me.miss || 0) + 1;
        const up = !me.miss || (!!me.up && me.miss < 5);
        if (up !== !!me.up) { me.up = up; syncUtilButtons().catch(() => {}); vnStrip(); }
        if (me.miss) { if (me.miss >= 5) bgmWant(me, null); return; }   // 다른 화면으로 갔다 — 음악도 쉰다
        const top = (frames.every(waits) ? frames : frames.filter((f) => !waits(f))).reduce((a, b) => (b.n > a.n ? b : a));   // 아직 생각뿐인 글(wait)은 안 세운다
        if (me.bill != null && me.bill !== top.n) me.bill = null;   // 새 글이 왔다
        me.live = /sim-vn-live/.test(top.cls);   // 라이브 방송은 제 배치가 있다 — 가운데 배치 · 대화창 숨기기를 안 건다 (v1.42.0)
        const rects = await Promise.all(frames.map((f) => f.el.getBoundingClientRect()));
        const place = () => { me.pin = { left: t.left - me.comp.x, top: t.top - me.comp.y, width: t.width, height: t.height, fit: me.fit }; return top.el.setStyleAttribute(vnMod.vnPinStyle(me.pin)); };
        const off = (r) => Math.max(Math.abs(r.left - t.left), Math.abs(r.top - t.top), Math.abs(r.width - t.width), Math.abs(r.height - t.height)) > 1;
        // 상태창 칸은 내용만큼만 — 대사창이 그 바로 밑에서 시작하게 높이를 재서 싣는다 (v1.35.0)
        const fit = async () => {
          if (me.hidden || me.live || gone()) return;
          const st = await top.el.querySelector('[class*="sim-status"]');
          used.push(st);
          const a = st && await st.getBoundingClientRect();
          if (!a) return;
          if (!(a.height > 0) || Math.abs((me.fit || 0) - a.height) <= 1.5 || gone()) return;
          me.fit = Math.round(a.height * 10) / 10;
          await place();
        };
        // 걸어 둔 액션의 ✓ — 다른 데(조작줄 · 상태창)서 걸거나 풀어도 따라간다
        const marks = async () => {
          const on = vnArmed(), news = utilButtonSpecs().some((x) => x.news), sig = `${on.join()}${news ? '|새 톡' : ''}`;   // 안 읽은 톡 점도 같이 (v1.41.0)
          if (me.armed === sig || gone()) return;
          me.armed = sig;
          const btns = vnMem().btns.get(me.n) || [];
          for (let k = 0; k < btns.length; k++) {
            if (btns[k].kind !== 'action' && btns[k].key !== 'party') continue;
            const el = await vnPart(top.el, `sim-hitvn-btn-${k}`, used);
            if (el) await (btns[k].kind === 'action' ? vnSetClass(el, 'sim-vn-armed', on.includes(btns[k].tab)) : vnSetClass(el, 'sim-vn-new', news));
          }
        };
        me.strip = t.strip;
        for (let i = 0; i < frames.length; i++) {
          if (gone()) return;
          if (frames[i] !== top) { if (rects[i].height > 0) await frames[i].el.setStyleAttribute('display:none'); continue; }
          me.n = top.n;
          if (!off(rects[i])) { await fit(); await marks(); continue; }
          // 메시지 안에서 보던 글을 전체화면으로 — 서 있던 그림은 이미 움직였다. 소리를 기다리게 하면 자세가 풀리고 또 튄다 (v1.44.0)
          if (me.snd && !/sim-vn-full/.test(top.cls)) { const seen = await vnPart(top.el, `sim-vn-l-${me.paged ? vnMem().pages.get(top.n)?.[vnMem().at.get(top.n)?.i ?? 0]?.layer ?? 0 : 0}`, used); if (seen) await vnSetClass(seen, 'sim-vn-was', true); }
          await place();
          for (const [c, on] of [['sim-vn-full', true], ['sim-vn-hidebox', me.hidden && !me.live], ['sim-vn-center', me.center && !me.live], ['sim-vn-paged', me.paged], ['sim-vn-menuon', me.menu], ['sim-vn-redoon', me.redo?.n === top.n], ...(me.snd || me.air ? [['sim-vn-mute', me.mute]] : []), ...(me.bgm ? ['low', 'off', 'high'].map((x) => [`sim-vn-mu-${x}`, me.bgm.level === x]) : [])]) await vnSetClass(top.el, c, on);
          me.pins++;
          if (gone()) return;
          const r = await top.el.getBoundingClientRect();
          if (Math.abs(r.left - t.left) > 1 || Math.abs(r.top - t.top) > 1) {
            me.comp = { x: me.comp.x + r.left - t.left, y: me.comp.y + r.top - t.top };
            if (!gone()) await place();
          }
          await fit();
          if (me.live && me.paged && !gone()) {   // 라이브 — 읽은 글이 위에 남는다. 다시 그려진 틀은 맨 위로 돌아가 있으니 지금 글까지 내린다 (v1.42.0)
            const now = await vnPart(top.el, `sim-vn-pg-${vnMem().at.get(top.n)?.i ?? 0}`, used);
            if (now) await now.scrollIntoView({ behavior: 'auto', block: 'start' });
          }
        }
        if (/sim-vn-menuon/.test(top.cls) !== me.menu && !gone()) await vnSetClass(top.el, 'sim-vn-menuon', me.menu);   // 리롤을 누르면 그 글이 없어지고 앞 글이 선다 — 펼쳐진 채로 (v1.60.0)
        if (!gone()) await vnAskSync(me, top, used);
        if (!gone()) await vnRedo(me, top);
        const at = vnMem().at.get(top.n), pages = vnMem().pages.get(top.n);
        if (me.paged && at && pages?.length && !gone()) {   // ▼ — 끝까지 읽은 뒤에 뒤가 더 왔으면 다시 보인다 (v1.59.0)
          const done = at.i >= pages.length - 1;
          if (done !== /sim-vn-last(?:\s|$)/.test(top.cls)) await vnSetClass(top.el, 'sim-vn-last', done);
        }
        const end = pages?.[pages.length - 1];
        if (end?.late && Date.now() - end.late.t > 1000 && !gone()) {   // 그림으로 끝난 글 — 1초 동안 그 뒤로 온 말이 없다 (v1.59.0)
          const [from, to] = await Promise.all([end.layer, end.late.layer].map((k) => vnPart(top.el, `sim-vn-l-${k}`, used)));
          const { layer, se, fx } = end.late;
          Object.assign(end, { layer, se, fx, late: null });
          if (at) at.whole = at.keys?.[at.keys.length - 1];
          if (to && me.paged && at && at.i >= pages.length - 1) {
            Object.assign(at, { fx, born: Date.now(), ring: se ? Date.now() : null, go: null });
            await Promise.all([vnSetClass(to, 'sim-vn-lon', true), from && vnSetClass(from, 'sim-vn-lon', false)]);
          }
        }
        if ((me.live || vnMem().shows.get(top.n)?.list.length) && !gone()) await castShow(me, top.el, used);   // 후원 연출 (v1.62.0) · 업적 (v1.63.0)
        if (me.snd && !gone()) {   // 표정 소리 (v1.43.0) — 막 온 글의 첫 그림, 그리고 스크롤로 읽다 멈춘 그림
          if (at?.ring) {
            const k = me.paged ? pages?.[at.i]?.layer ?? 0 : 0, late = Date.now() - at.ring > 2000;   // 늦었으면 소리 없이 자세만
            const lay = await vnPart(top.el, `sim-vn-l-${k}`, used);
            // 지은 글이 아직 화면에 안 들어왔으면 다음 바퀴에 (v1.59.0) — 전엔 그냥 지나가 소리가 빠졌다
            if (late || /sim-vn-rg-/.test(String((lay && await safeCall(lay, 'getClassName', 'className')) ?? ''))) {
              at.ring = null;
              if (!me.paged && !late) me.still = { n: top.n, y: null, moved: false, k: 0 };   // 첫 그림은 여기서 맡았다 — 아래 순찰이 처음 본 그림으로 알고 소리를 끊지 않게 (v1.50.2)
              vnRing(me, k, late);
            }
          }
          if (!me.paged && !at?.ring) await vnStill(me, top, used);
          if (!me.rang) await vnHush(me, top.el, used);   // 전체화면을 켠 때
        } else if (me.bgm && !me.paged && !gone()) await vnStill(me, top, used);
        if (me.bgm && !gone()) {   // 배경음악 (v1.46.0) — 지금 보이는 층의 곡
          const lay = await vnPart(top.el, me.paged ? 'sim-vn-lon' : `sim-vn-l-${me.still?.n === top.n ? me.still.k ?? 0 : 0}`, used);
          const m = /sim-vn-tu-(\d+)/.exec(String((lay && await safeCall(lay, 'getClassName', 'className')) ?? ''));
          if (lay) bgmWant(me, m && me.show?.k !== 'film' ? me.bgm.names[Number(m[1])] ?? null : null);   // 엔딩에는 제 곡이 있다
        }
      } catch (e) { console.log('[simcore] VN 전체화면 맞추기 실패:', e.message); }
    };
    const mine = vnSyncing = vnWithin(run(), 3000, '전체화면 맞추기').catch((e) => { me.lost = (me.lost || 0) + 1; console.log('[simcore] VN 전체화면:', e.message); })
      .finally(() => { vnFree(used); if (vnSyncing === mine) vnSyncing = null; });
    return vnSyncing;
  }

  // ── 표정 소리 (v1.43.0, vn.fx.sound) ──
  // 플러그인 칸(격리된 iframe)에서 직접 틀면 그 칸을 한 번 누르기 전까지 브라우저가 막는다. 그래서 메시지 틀 안에 <audio autoplay>를 끼운다 — 본문은 늘 눌러 가며 읽으니 바로 난다.
  // 오래 조용하면 브라우저가 소리 장치를 닫아 다음 소리가 0.1~0.6초 늦는다(크롬 159, 15초까지는 괜찮고 30초면 늦는 때가 있다) — 읽는 동안 안 들리는 무음을 가끔 틀어 열어 둔다(vnHush).
  // 한 번에 하나: 새 소리가 앞 소리를 밀어낸다. 틀 안에만 쓰므로 메시지가 다시 그려지거나 전체화면을 걷으면 같이 사라진다.
  const VN_HUSH = `data:audio/wav;base64,${btoa(`RIFF\xb4\x01\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x90\x01\0\0${'\x80'.repeat(400)}`)}`;   // 0.05초 무음
  async function vnHush(me, root, used) {
    if (!me.snd || me.mute || Date.now() - (me.rang || 0) < 5000) return;
    me.rang = Date.now();
    const el = await vnPart(root, 'sim-vn-hush', used);
    if (el) await el.setInnerHTML(`<audio autoplay src="${VN_HUSH}"></audio>`);
  }
  // 소리가 먼저, 그림이 나중 (v1.44.0): 소리가 딸린 그림은 sim-vn-go가 붙어야 움직인다(vn.js moodRules). 소리를 트는 데 걸리는 시간이 들쭉날쭉해도 순서가 안 뒤집힌다.
  const VN_LEAD = { click: 150, scroll: 30 };   // 소리를 튼 뒤 그림이 움직이기까지(ms), 유저가 둘 다 실기로 고름. 여기에 0.03초쯤 더 든다. 스크롤은 멈춘 것을 아는 데 이미 뜸이 들어 거의 같이 (v1.44.1)
  const VN_STAY = 120;   // 이만큼 머문 그림에서만(ms) — 휙 지나친 그림마다 소리가 나면 한꺼번에 터진다
  /** 그 층의 소리를 한 번 틀고 그림을 움직이게 한다. quiet = 소리 없이(되짚기 · 다시 보기). 그사이 또 넘기면(ringNo) 안 튼다. 소리를 못 틀어도 그림은 움직인다 */
  async function vnRing(me, k, quiet = false) {
    if (!me.snd) return;
    const no = me.ringNo = (me.ringNo || 0) + 1, used = [], here = () => vnFs === me && me.lay === k;
    const can = () => !quiet && here() && me.ringNo === no && !me.mute && !(me.hidden && !me.live);
    let layer = null, m = null;
    me.lay = k;
    try {
      const f = await vnFrame(me.n, used);
      layer = f && await vnPart(f.el, `sim-vn-l-${k}`, used);
      m = /sim-vn-rg-(\d+)/.exec(String((layer && await safeCall(layer, 'getClassName', 'className')) ?? ''));
      if (!m || quiet) { if (f) await vnHush(me, f.el, used); return; }
      if (me.paged) await new Promise((ok) => setTimeout(ok, VN_STAY));   // 스크롤로 읽을 때는 vnEnd가 이미 기다렸다
      if (!can()) return;
      const [src, box] = await Promise.all([vnPart(f.el, `sim-vn-se-${m[1]}`, used), vnPart(f.el, 'sim-vn-ring', used)]);
      // 서비스워커가 없는 웹 리수는 모든 에셋을 data:image/png로 준다 — 그대로는 크롬이 소리로 안 튼다. 리수 추가 에셋이 받는 소리는 mp3뿐이다
      const url = /\ssrc="([^"]+)"/.exec(String((src && await src.getOuterHTML()) ?? ''))?.[1]?.replace(/^data:image\/[\w.+-]+/, 'data:audio/mpeg');
      if (!url || !box || !can()) return;
      me.rang = Date.now();
      await box.setInnerHTML(`<audio autoplay src="${url}"></audio>`);
      await new Promise((ok) => setTimeout(ok, me.paged ? VN_LEAD.click : VN_LEAD.scroll));
    } catch (e) { console.log('[simcore] 표정 소리 실패:', e.message); } finally {
      if (m && here()) {
        const at = vnMem().at.get(me.n);
        if (at) Object.assign(at, { go: k, goAt: Date.now() });   // 동작이 도는 중에 다시 그려져도 이어지게 — HTML에도 싣는다 (v1.59.0)
        try { await vnSetClass(layer, 'sim-vn-go', true); } catch { /* 그사이 다시 그려졌다 */ }
      }
      vnFree(used);
    }
  }
  /** 글 맨 위 자의 높이 — 얼마나 내렸나 */
  async function vnTopY(root, used) { const el = await vnPart(root, 'sim-vn-top', used); return el ? (await el.getBoundingClientRect()).top : null; }
  /** 스크롤로 읽을 때 — 가만히 멈춘 그림에서만. 앞으로 나아갔으면 소리도, 되짚었으면 조용히 자세만. endY = 스크롤이 멈췄다는 신호를 받았을 때의 자리(순찰은 두 바퀴 같은 자리여야 멈춘 것으로 본다) */
  async function vnStill(me, top, used, endY = null) {
    const y = await vnTopY(top.el, used);   // 글 맨 위 자 — 그림 표식은 0번이 없을 수 있다(시작 층, v1.50.2)
    if (y == null) return;
    const s = me.still && me.still.n === top.n ? me.still : (me.still = { n: top.n, y: null, moved: false, k: null });
    if (s.y == null || Math.abs(y - s.y) > 1) { s.y = y; s.t = Date.now(); s.moved = true; if (endY == null) return; }
    if (!s.moved) return;
    if (endY == null ? Date.now() - s.t < VN_STAY : Math.abs(y - endY) > 1) return;   // 그사이 또 굴렸다(v1.50.3) — 지나가는 그림이다. 다음 멈춤 신호나 순찰이 본다
    s.moved = false;
    const box = await vnPart(top.el, 'sim-vn-box', used), b = await box.getBoundingClientRect();
    const marks = await vnList(top.el, '[class*="sim-vn-s-"]', used), tops = await Promise.all(marks.map(async (el) => (await el.getBoundingClientRect()).top));
    // 첫 표식의 번호 — 시작 층 · 여는 층이 앞에 있는 글은 1부터다. 0부터로 치면 층이 하나씩 밀리고, 0번을 찾으면 글 전체가 조용해진다 (v1.50.2, 유저 실기)
    const no0 = marks.length ? Number(/sim-vn-s-(\d+)/.exec(String(await safeCall(marks[0], 'getClassName', 'className') ?? ''))?.[1] ?? 0) : 0;
    let k = 0;
    if (b.top - y >= vnMod.VN_HOLD_PX / 2 - 1) tops.forEach((t, i) => { if (t <= b.top + b.height * 0.42) k = i + no0; });   // 그림이 바뀌는 자리 — vn.js의 cover 58%와 같다. 맨 위에서는 첫 그림만(vn.js의 head)
    const from = s.k;
    s.k = k;
    if (k === from) return;
    vnRing(me, k, from == null || k < from);
    const gone = from != null && await vnPart(top.el, `sim-vn-l-${from}`, used), at = vnMem().at.get(top.n);   // 떠난 그림 — 다시 오면 또 소리를 기다린다
    if (at && at.go === from) at.go = null;
    if (gone) await vnSetClass(gone, 'sim-vn-go', false);
  }
  /** 스크롤이 멈췄다 (v1.44.0) — 순찰을 안 기다리고 바로 본다. 휠 한 칸마다 신호가 오는 브라우저도 있어 잠깐 더 가만히 있는지 본다 */
  async function vnEnd(me) {
    if (vnFs !== me || me.paged) return;
    const no = me.endNo = (me.endNo || 0) + 1, used = [];
    const look = async () => { const top = await vnFrame(me.n, used); return top && { top, y: await vnTopY(top.el, used) }; };
    try {
      const [was] = await Promise.all([look(), new Promise((ok) => setTimeout(ok, VN_STAY))]);
      if (was && was.y != null && vnFs === me && !me.paged && me.endNo === no) await vnStill(me, was.top, used, was.y);
    } catch { /* 순찰이 마저 본다 */ } finally { vnFree(used); }
  }

  // ── 후원 연출 (v1.62.0, stream.fx) ──
  // 연출은 메시지 안에 들어 있고(streamview.castShows), 채팅의 후원 줄과 같은 스위치로 켜진다. 전체화면에서는 여기가 문지기다: 켜진 것을 보면 소리를 먼저 틀고 그림을 켜고(sim-cast-play), 끝나면 걷는다.
  // 차례로 하나씩 — 후원과 목표 달성이 같은 쪽에 걸려도 안 겹친다. 한 번 나온 것은 기억해 두어 되짚거나 다시 그려져도 또 안 나온다.
  const CAST_LEAD = 40;   // 소리를 끼운 뒤 그림을 켜기까지(ms)
  /** 켜진 연출이 있으면 튼다. 순찰(0.2초)과 쪽 넘김이 부른다 — 기다리지 않는다 */
  async function castShow(me, root, used) {
    const it = vnMem().shows.get(me.n);
    if (!it || me.show || me.bill) return;
    const on = async (x) => { const el = await vnPart(root, `cfx-cue-${x.n}`, used); return !!el && (await el.getBoundingClientRect()).width > 1; };
    const left = it.list.filter((x) => !it.done.has(x.n));
    if (!it.fs) { it.fs = true; for (const x of left) if (await on(x)) it.done.add(x.n); }   // 메시지 안에서 읽다 전체화면으로 — 켜져 있던 것은 거기서 벌써 나왔다
    const x = left.find((q) => !it.done.has(q.n));
    if (!x || me.show) return;
    if (!(await on(x))) { x.seen = 0; return; }
    if (!me.paged && Date.now() - (x.seen ||= Date.now()) < 150) return;   // 글이 막 들어온 찰나에는 스크롤 자리가 아직 안 재어져 다 켜져 보인다 — 다음 바퀴에도 켜져 있으면
    if (me.show || vnFs !== me) return;
    it.done.add(x.n);
    const run = me.show = { ...x, id: me.n, t: Date.now(), timer: null };
    run.timer = setTimeout(() => { castPlay(me, run).catch((e) => { me.show = null; console.log('[simcore] 후원 연출:', e.message); }); }, me.paged ? x.d * 700 : 0);   // 눌러 읽기는 채팅이 0.7초 간격으로 올라온다 — 제 줄과 같이
  }
  async function castPlay(me, run) {
    const used = [], here = () => vnFs === me && me.show === run;
    try {
      const f = here() && await vnFrame(run.id, used), box = f && await vnPart(f.el, `cfx-w-${run.n}`, used);
      if (!box || !here()) { if (me.show === run) me.show = null; return; }
      if (!me.mute && !run.quiet) { await castRing(f.el, run.snd, run.own, used); me.rang = Date.now(); await new Promise((ok) => setTimeout(ok, CAST_LEAD)); }
      if (!here()) return;
      await vnSetClass(box, 'sim-cast-play', true);
      Object.assign(run, { on: true, t: Date.now() });
      run.timer = setTimeout(() => { castStop(me, run).catch(() => {}); }, run.ms + 120);
    } finally { vnFree(used); }
  }
  /** 연출 소리를 튼다 — 카드에 제 소리(own)를 넣었으면 그것, 아니면 심코어가 만든 것 */
  async function castRing(root, key, own, used) {
    const [box, mine] = await Promise.all([vnPart(root, 'cfx-snd', used), vnPart(root, `cfx-se-${own}`, used)]);
    const url = /\ssrc="([^"]+)"/.exec(String((mine && await mine.getOuterHTML()) ?? ''))?.[1]?.replace(/^data:image\/[\w.+-]+/, 'data:audio/mpeg') || SimCore.require('castsound').dataUrl(key);
    if (box && url) await box.setInnerHTML(`<audio autoplay src="${url}"></audio>`);
  }
  /** 연출을 걷는다. cut = 다 끝나기 전에(누름) — 소리도 끈다 */
  async function castStop(me, run, cut = false) {
    if (me.show !== run) return;
    me.show = null;
    clearTimeout(run.timer);
    const used = [];
    try {
      const f = await vnFrame(run.id, used), box = f && await vnPart(f.el, `cfx-w-${run.n}`, used), snd = cut && f && await vnPart(f.el, 'cfx-snd', used);
      if (snd) await snd.setInnerHTML('');
      if (box) await Promise.all([vnSetClass(box, 'sim-cast-was', true), vnSetClass(box, 'sim-cast-play', false)]);
    } finally { vnFree(used); }
  }
  /** 화면을 덮은 연출(대박 · 엔딩)이나 영수증을 눌렀나 — 그것부터 끝내고 true. 이 누름으로 쪽을 넘기지 않는다 */
  async function castSkip(me) {
    const s = me.show;
    if (me.bill) { await castBillOff(me); return true; }
    if (!s?.on || !(s.lock > Date.now() - s.t)) return false;
    if (Date.now() - s.t > 400) await castStop(me, s, true);   // 막 켜진 찰나의 누름은 앞 쪽을 읽던 손이다
    return true;
  }
  /** 이미 지나간 묶음의 것은 나온 것으로 — 읽는 법을 바꾸며 여러 쪽을 한 번에 건너뛸 때 */
  function castPass(n, to) { const it = vnMem().shows.get(n); if (it) for (const x of it.list) if (x.r <= to) it.done.add(x.n); }

  /**
   * 방송 끝 (v1.62.0) — 끝내기 단추를 누른 자리의 방송 화면에 영수증을 뽑는다. 아직 새 답이 없어 화면은 방송 그대로다. 그림은 그 화면에 떠 있는 것을 그대로 쓴다.
   */
  async function castBill(r) {
    if (!r || hitState !== 'on' || !hitDoc) return false;
    const used = [], me = vnFs;
    try {
      const top = (await vnFrames(used)).reduce((a, b) => (!a || b.n > a.n ? b : a), null), box = top && /sim-vn-live/.test(top.cls) && await vnPart(top.el, 'cfx-bill', used);
      if (!box) return false;
      if (me?.show) await castStop(me, me.show, true);
      const lay = await vnPart(top.el, 'sim-vn-lon', used) || await vnPart(top.el, 'sim-vn-l-0', used), html = String((lay && await lay.getOuterHTML()) ?? '');
      const bg = /<div[^>]*sim-vn-bg[^>]*style="([^"]*)"/.exec(html)?.[1], people = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => [/sim-vn-ch-([lcr])/.exec(m[0])?.[1], /\ssrc="([^"]+)"/.exec(m[0])?.[1]]).filter(([p, s]) => p && s).sort((a, b) => 'lcr'.indexOf(a[0]) - 'lcr'.indexOf(b[0])).map((x) => x[1]);
      await box.setInnerHTML(castClasses(SimCore.require('castfx').receiptHtml(r, { pics: { bg, people }, close: '<span class="cfx-x9 sim-hit sim-hitvn-bill">닫기</span>' })));
      if (me) me.bill = top.n;
      let quiet = me ? me.mute : false;
      if (!me) { try { quiet = await Risuai.pluginStorage.getItem(vnSoundKey()) === 'off'; } catch { /* 켜짐으로 */ } }
      if (!quiet && streamMod.streamConfig(schema)?.fx?.sound) await castRing(top.el, 'bill', 'bill', used);
      return true;
    } catch (e) { console.log('[simcore] 방송 영수증:', e.message); return false; } finally { vnFree(used); }
  }
  /** 태블릿에서 끝냈을 때 — 방금 이 칸을 눌렀으니 여기서 바로 튼다 */
  async function castBillSound() {
    if (!streamMod.streamConfig(schema)?.fx?.sound || typeof Audio === 'undefined') return;
    try { if (await Risuai.pluginStorage.getItem(vnSoundKey()) !== 'off') await new Audio(SimCore.require('castsound').dataUrl('bill')).play(); } catch { /* 소리 없이 */ }
  }
  async function castBillOff(me = vnFs) {
    const used = [];
    if (me) me.bill = null;
    try { for (const c of ['cfx-bill', 'cfx-snd']) for (const el of await vnList(hitDoc, `.x-risu-${c},.${c}`, used)) await el.setInnerHTML(''); } catch { /* 그사이 다시 그려졌다 */ } finally { vnFree(used); }
  }
  /** 메시지 CSS의 접두 규칙 그대로 — 우리가 끼우는 HTML의 클래스에도 x-risu-를 */
  const castClasses = (html) => html.replace(/class="([^"]*)"/g, (_, cls) => `class="${cls.split(/\s+/).filter(Boolean).map((c) => (/^x-risu-/.test(c) ? c : `x-risu-${c}`)).join(' ')}"`);

  // ── 🏅 업적 (v1.63.0, achievements) ──
  // 글 위에 뜨는 것은 후원 연출과 같은 길(cfx-w · castShow)을 탄다. 태블릿이나 패널을 보고 있을 때 이룬 것은 그 위(#sc-ach)에 바로 띄운다.
  const achBookKey = () => `sim:ach:${currentChaId}`;
  /** 이 캐릭터의 다른 채팅에서 이룬 것 (플러그인 저장소) */
  async function achBookLoad() {
    if (achBook.cha === currentChaId) return achBook.map;
    const cha = currentChaId;
    let map = {};
    try { map = JSON.parse((await Risuai.pluginStorage.getItem(achBookKey())) || '{}') || {}; } catch { /* 처음이거나 깨졌다 — 빈 책으로 */ }
    if (cha === currentChaId) achBook = { cha, map };
    return map;
  }
  /** 이 채팅에서 이룬 것을 책에 적는다. 달라졌을 때만 쓴다 */
  async function achKeep(sess = session) {
    if (!sess || !achMod.achConfig(sess.schema)?.keep) return;
    try {
      const next = achMod.noteBook(sess.schema, sess.current, await achBookLoad(), sess.store.p);
      if (next && sess === session) { achBook.map = next; await Risuai.pluginStorage.setItem(achBookKey(), JSON.stringify(next)); }
    } catch (e) { console.log('[simcore] 업적 책 저장 실패:', e.message); }
  }
  /** 답이 다 왔다 — 그 글에 알림을 띄울 수 있다 */
  function achBirth(n) {
    if (!session?.current?.ach && !session?.current?.papers) return;
    achBorn = { p: session.store.p, n };
    if (!session.current.ach) return;
    achUi.fresh = session.current.ach.now.map((x) => x.id);
    achKeep();
  }
  /** n번 글에 뜰 것. 방금 온 글이 아니면 null */
  const achPops = (n) => (achBorn && achBorn.n === n && achBorn.p === session.store.p ? achMod.popsOf(schema, session.current) : null);
  /** n번 글에 뜰 결과 종이 (v1.64.0) */
  const paperPops = (n) => (achBorn && achBorn.n === n && achBorn.p === session.store.p ? paperMod.papersOf(schema, session.current) : null);
  /** 벽에 벌써 걸린 것들 — 벽에 거는 연출의 배경 */
  const achWall = (pops) => (pops.cfg.big === 'wall' ? pops.cfg.items.filter((it) => !pops.list.some((x) => x.id === it.id)).map((it) => ({ icon: it.icon, name: it.name, tier: it.tier, got: Object.hasOwn(session.current.ach.got, it.id) })) : []);
  /** 화면에서 조작한 직후 — 이룬 것을 기록하고, 패널을 보고 있으면 거기 띄울 것을 돌려준다. 저장하기 전에 부른다 */
  function achEarn() {
    if ((!session?.current?.ach && !session?.current?.papers && !session?.current?.gazette) || turnBusy) return null;   // 신문 — 막 구독했으면 이번 주 호가 바로 온다 (v1.74.0)
    const got = engine.earn(schema, session.current, 'panel');
    if (!got.length) return null;
    achUi.fresh = got.map((g) => g.id);
    return gameVisible ? achMod.takeWait(schema, session.current) : null;
  }
  /** 결과 종이 다음에 업적 — 증명서의 사진은 먼저 읽어 둔다 (v1.64.0) */
  async function paperToast(notes, feats) {
    if (notes) {
      const sess = session, names = [...new Set(notes.list.flatMap((d) => (d.photo ? [d.photo.bg, ...d.photo.people.map((p) => p[0])] : [])).filter(Boolean))], urls = new Map();
      await Promise.all(names.map(async (x) => { try { urls.set(x, await resolvePortraitUrl(x)); } catch { /* 사진에서 빠진다 */ } }));
      if (sess !== session || !gameVisible) return;
      achQueue.push(...paperView.framesOf(notes, { hold: true, pic: (x) => urls.get(x) || '' }).map((f) => ({ ...f, wrap: 'ppr-fxs', quiet: !notes.cfg.sound })));
    }
    if (feats) achToast(feats); else if (!achRun) achNext();
  }
  /** 패널 위에 차례로 띄운다 */
  function achToast(pops) {
    if (!pops) return;
    achQueue.push(...achView.framesOf(pops, achWall(pops)).map((f) => ({ ...f, quiet: !pops.cfg.sound })));
    if (!achRun) achNext();
  }
  function achNext() {
    const box = document.getElementById('sc-ach') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'sc-ach' })), f = achQueue.shift();
    clearTimeout(achRun?.timer);
    box.className = ''; box.onclick = null; box.replaceChildren(); achRun = null;
    if (!f || !gameVisible) { achQueue = []; return; }
    box.innerHTML = `<div class="${f.wrap || 'acv-fxs'}">${f.html}</div>`;
    const run = achRun = { timer: f.ms ? setTimeout(() => { if (achRun === run) achNext(); }, f.ms) : null };   // ms 0 = 누를 때까지
    if (f.lock) { box.className = 'acv-lock'; const t = Date.now(); box.onclick = () => { if (Date.now() - t > 400 && achRun === run) { try { run.audio?.pause(); } catch { /* 벌써 끝났다 */ } achNext(); } }; }
    if (!f.quiet && typeof Audio !== 'undefined') (async () => {
      try { if (await Risuai.pluginStorage.getItem(vnSoundKey()) === 'off' || achRun !== run) return; run.audio = new Audio(SimCore.require('castsound').dataUrl(f.snd)); await run.audio.play(); } catch { /* 소리 없이 */ }
    })();
  }
  /** VN이 아닌 봇 — 상태창 앞에 이번에 이룬 것을 한 줄로 */
  function achStrip(idxStr) {
    if (!session?.current?.ach || session.sent != null || Number(idxStr) < liveFrom()) return '';
    const pops = achMod.popsOf(schema, session.current);
    return pops ? `${achView.stripHtml(pops, !!achPops(Number(idxStr))).replace('>', () => `><style>${achView.stripRules().join('')}</style>`)}\n\n` : '';
  }
  /** VN이 아닌 봇 — 상태창 앞에 이번 결과를 종이 그대로 (v1.64.0) */
  function paperStrip(idxStr) {
    if (!session?.current?.papers || session.sent != null || Number(idxStr) < liveFrom()) return '';
    const notes = paperMod.papersOf(schema, session.current);
    return notes ? `${paperView.stripHtml(notes).replace('>', () => `><style>${paperView.stripRules().join('')}</style>`)}\n\n` : '';
  }
  /** 업적 앱을 끼운다 */
  function achBody(mount, led = false) {
    const view = achMod.achView(schema, session.current, achBook.cha === currentChaId ? achBook.map : null, session.store.p);
    if (!view) return;
    if (achBook.cha !== currentChaId) achBookLoad().then(() => { if (gameVisible) renderGamePanel(); }).catch(() => {});
    if (!view.items.some((x) => x.id === achUi.pick)) achUi.pick = achUi.fresh.find((id) => view.items.some((x) => x.id === id)) ?? view.items.find((x) => x.state === 'got')?.id ?? null;
    mount.innerHTML = achView.appHtml(view, { ...achUi, led });
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-acv-pick')) achUi.pick = b.getAttribute('data-acv-pick');
      else if (b.hasAttribute('data-acv-group')) achUi.group = b.getAttribute('data-acv-group') || null;
      else if (b.hasAttribute('data-acv-list')) achUi.list = !achUi.list;
      else return;
      renderGamePanel();
    });
  }
  function renderAchPanel(root) {
    const card = document.createElement('div'), title = document.createElement('div'), body = document.createElement('div'), cfg = achMod.achConfig(schema);
    card.className = 'scg-card scb-wide'; title.className = 'scg-title';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    title.append(Object.assign(document.createElement('span'), { textContent: `${cfg?.icon ?? '🏅'} ${cfg?.label ?? '업적'}` }), Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기', onclick: () => closeGamePanel() }));
    card.append(title, body);
    achBody(body);
    root.replaceChildren(card);
  }

  // ── 💞 관계 단계 (v1.67.0, bonds) — 그림은 코어(bondview.js), 여기는 끼우기 · 초상 · 누르기만. 단계가 오른 카드는 결과 종이와 같은 길로 나간다 ──
  function bondBody(mount) {
    const view = bondMod.bondView(schema, session.current);
    if (!view) return;
    const aim = Date.now() - tie.aimAt < 2200 ? tie.aim : null;   // 열면서 두 번 그려질 수 있다
    mount.innerHTML = bondView.appHtml(view, aim);
    if (aim) { setTimeout(() => { try { document.querySelector(`#sc-game [data-bnd="${aim}"]`)?.scrollIntoView({ block: 'center' }); } catch { /* 그사이 닫았다 */ } }, 0); }   // 무대에서 부른 사람의 칸으로
    for (const img of mount.querySelectorAll('[data-bnd-img]')) attachPortrait(img, img.getAttribute('data-bnd-img'));
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('[data-bnd-ask]') : null;
      if (b && !b.disabled) onBondAsk(b.getAttribute('data-bnd-ask'));
    });
  }
  // 머리 위 아이콘 (v1.68.0) — 마음이 가득 찬 사람 위에 뜬다. 누르면(클릭 조작) 바로, 올려 두면 0.6초 뒤에 관계 앱이 열린다. 스치기만 해도 열리면 글을 읽다가 자꾸 뜬다.
  // 마우스가 무엇 위에 있는지는 화면에 물어야 안다(:hover) — 아이콘이 켜져 있는 동안만, 0.2초마다 한 번. 닫은 뒤에는 한 번 벗어나야 다시 열린다.
  const TIE_STAY = 550, tie = { n: -1, timer: null, busy: false, since: 0, held: false, aim: null, aimAt: 0 };
  function tieWatch(n) {
    tie.n = n;
    if (!tie.timer) tie.timer = setInterval(() => { tieLook().catch(() => {}); }, 200);
  }
  function tieUnwatch() { clearInterval(tie.timer); Object.assign(tie, { timer: null, since: 0, held: false }); }
  async function tieLook() {
    const marks = session && schema ? bondMod.bondMarks(schema, session.current) : null;
    if (!marks) { tieUnwatch(); return; }
    if (tie.busy || hitState !== 'on' || !hitDoc || !marks.people.some((p) => p.on)) return;
    if (document.hidden) { tie.since = 0; return; }   // 딴 창을 보는 중
    if (panelVisible) { tie.since = 0; tie.held = true; return; }
    const used = [];
    tie.busy = true;
    try {
      const el = await vnWithin(hitDoc.querySelector('[class*="sim-vn-bon"]>[class*="sim-vn-bi"]:hover'), 1500, '아이콘');
      used.push(el);
      if (!el) { tie.since = 0; tie.held = false; return; }
      if (tie.held || vnFs?.show) return;
      if (!tie.since) { tie.since = Date.now(); return; }
      if (Date.now() - tie.since < TIE_STAY) return;
      const hit = decodeHitClass(await safeCall(el, 'getClassName', 'className'));
      if (hit?.op !== 'bond') return;
      tie.since = 0; tie.held = true;
      await tieOpen(hit.idx);
    } finally { tie.busy = false; vnFree(used); }
  }
  /** 표의 k번째 사람으로 관계 앱을 연다 — 태블릿에 그 앱이 있으면 거기, 없으면 따로 선 창 */
  async function tieOpen(k) {
    const id = bondMod.bondConfig(schema)?.people[k]?.id;
    if (!id) return;
    tie.aim = id; tie.aimAt = Date.now();
    const tab = schema.party?.nav === 'apps' && partyMod.partyTabs(schema).find((t) => t.panel === 'bonds');
    await (tab ? openGamePanel('party', tab.id) : openGamePanel('bond'));
  }
  /** 창에서 바뀐 것을 그려져 있는 글에 — 걸었다 · 풀었다 · 선물로 가득 찼다. 글을 다시 그리지 않고 클래스만 바꾼다 */
  async function tieSync() {
    const marks = tie.timer && hitState === 'on' && hitDoc && session && schema ? bondMod.bondMarks(schema, session.current) : null;
    if (!marks) return;
    const used = [];
    try {
      const f = await vnFrame(tie.n, used);
      if (f) await Promise.all(marks.people.map(async (p) => Promise.all((await vnList(f.el, `.x-risu-sim-vn-bk-${p.k},.sim-vn-bk-${p.k}`, used)).filter(Boolean).map(async (el) => { await vnSetClass(el, 'sim-vn-bon', p.on); await vnSetClass(el, 'sim-vn-bset', p.set); }))));
    } catch (e) { console.log('[simcore] 머리 위 아이콘 맞추기 실패:', e.message); } finally { vnFree(used); }
  }
  async function onBondAsk(id) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = bondMod.askBond(schema, session.current, id);
    if (r.blocked) { gameNotice = `⚠ ${r.blocked}`; renderGamePanel(); return; }
    gameNotice = r.armed ? `✓ 다음 입력을 보내면 둘만의 장면이 시작돼요 — ${r.name}` : '✓ 둘만의 장면을 취소했어요';
    try { await persistCurrent(); } catch (e) { console.log('[simcore] 둘만의 장면 저장 실패:', e.message); }
    await syncControls();
    await refreshStatusDom();
    renderGamePanel();
  }
  function renderBondPanel(root) {
    const card = document.createElement('div'), title = document.createElement('div'), body = document.createElement('div'), cfg = bondMod.bondConfig(schema);
    card.className = 'scg-card scb-wide'; title.className = 'scg-title';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    title.append(Object.assign(document.createElement('span'), { textContent: `${cfg?.icon ?? '💞'} ${cfg?.label ?? '관계'}` }), Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기', onclick: () => closeGamePanel() }));
    card.append(title);
    if (gameNotice) card.append(Object.assign(document.createElement('div'), { className: 'scg-notice', textContent: gameNotice }));
    card.append(body);
    bondBody(body);
    root.replaceChildren(card);
  }

  // ── 배경음악 (v1.46.0, vn.bgm) ──
  // 소리 요소는 메시지 밖(문서 맨 끝의 안 보이는 칸)에 둔다 — 메시지는 다시 그려지거나 새 글에 밀리므로 거기 두면 그때마다 처음부터 난다.
  // 칸이 둘이다: 하나에서 앞 곡의 꼬리가 작아지는 동안 다른 하나에서 새 곡이 커진다. 리수는 소리에 음량을 못 주게 하므로 조각마다 음량을 고친 mp3를 만들어 끼운다(core/bgm.js).
  // 무엇을 틀지는 순찰(0.2초)이 정한다. 글을 빨리 넘길 때 곡이 따라 튀지 않게 0.5초 머문 장면의 곡만.
  const BGM_DB = { mid: -6, low: -12, high: 0 }, BGM_NEXT = { mid: 'low', low: 'off', off: 'high', high: 'mid' }, BGM_STAY = 500, BGM_LAG = 0.1;   // 파일은 −20 LUFS, 표정 소리(−28dB쯤)가 묻히지 않게 보통이 −6dB. LAG = 끼운 뒤 소리가 나기까지(초), 크롬에서 잰 값
  const bgmData = new Map();   // 카드에서 읽은 곡 — 캐릭터가 바뀌면 비운다
  async function bgmLoad(name) {
    if (bgmData.cha !== currentChaId) { bgmData.clear(); bgmData.cha = currentChaId; }
    if (!bgmData.has(name)) bgmData.set(name, (async () => {
      const list = (await Risuai.getCharacter())?.additionalAssets || [], file = vnMod.soundFile(name, new Set(list.map((a) => a?.[0]))), hit = file && list.find((a) => a?.[0] === file);
      if (!hit || !Risuai.readImage) return null;
      const got = await Risuai.readImage(hit[1]);
      const bytes = typeof got === 'string' ? Uint8Array.from(atob(got.slice(got.indexOf(',') + 1)), (c) => c.charCodeAt(0)) : got && (got instanceof Uint8Array ? got : new Uint8Array(got));
      const info = bytes && bgmMod.parse(bytes);
      return info ? { bytes, info } : null;
    })().catch((e) => { console.log('[simcore] 배경음악 읽기 실패:', name, e.message); return null; }));
    return bgmData.get(name);
  }
  /** 이 곡이 흐르게 한다(null = 멈춤). 순찰이 부른다 — 기다리지 않는다 */
  function bgmWant(me, name) {
    const b = me.bgm, now = Date.now();
    if (!b) return;
    const want = b.level === 'off' || (typeof document !== 'undefined' && document.hidden) || b.bad.has(name) ? null : name;
    if (want !== b.want) { b.want = want; b.wantAt = now; }
    if (b.busy || (b.play?.name ?? null) === want || (want && b.play && now - b.wantAt < BGM_STAY)) return;
    vnWithin(bgmPlay(me, want), 15000, '배경음악').catch((e) => { b.busy = false; console.log('[simcore] 배경음악:', e.message); });
  }
  const bgmHere = (b) => bgmMod.where(b.play, (Date.now() - b.play.t) / 1000 - BGM_LAG, b.play.sec);
  /** 앞 곡을 재우고 새 곡을 튼다. again = 같은 곡을 듣던 데서 음량만 바꿔 */
  async function bgmPlay(me, name, again = false) {
    const b = me.bgm, db = BGM_DB[b.level] ?? 0;
    b.busy = true;
    try {
      const data = name ? await bgmLoad(name) : null;
      if (name && !data) { b.bad.add(name); console.log('[simcore] 배경음악을 못 틀었다 — 카드 추가 에셋에 mp3로 있는지:', name); return; }
      if (vnFs !== me) return;
      if (!b.root) {
        for (const x of await vnList(hitDoc, '.sim-bgm')) await x.remove();   // 갑자기 꺼진 판이 남긴 것
        const root = await hitDoc.createElement('div'), boxes = [await hitDoc.createElement('div'), await hitDoc.createElement('div')];
        await root.setClassName('sim-bgm'); await root.setStyleAttribute('display:none');
        for (const x of boxes) await root.appendChild(x);
        await (await hitDoc.querySelector('body')).appendChild(root);
        Object.assign(b, { root, boxes, cur: 0 });
      }
      const old = b.play, from = data ? (again && old ? bgmHere(b) : b.at.get(name) ?? 0) : 0;
      const opt = { from, db, ...(again ? { fadeIn: 0.15 } : {}) }, url = data && bgmMod.dataUrl(bgmMod.song(data.bytes, data.info, opt));   // 오래 걸리는 계산을 먼저 — 그다음 앞 곡을 재운다
      if (old && !again) {
        const at = bgmHere(b), was = await bgmLoad(old.name);
        b.at.set(old.name, at);
        await b.boxes[b.cur].setInnerHTML(was ? `<audio autoplay src="${bgmMod.dataUrl(bgmMod.tail(was.bytes, was.info, { at, db: old.db }))}"></audio>` : '');
        b.cur = 1 - b.cur;
      }
      b.play = null;
      if (data && vnFs === me) {
        await b.boxes[b.cur].setInnerHTML(`<audio autoplay loop src="${url}"></audio>`);
        b.play = { name, from, db, count: bgmMod.span(data.info, from, 150), n: data.info.n, sec: data.info.sec, t: Date.now() };
      }
    } catch (e) { console.log('[simcore] 배경음악 실패:', e.message); if (name) b.bad.add(name); }
    finally { b.busy = false; if (vnFs !== me) bgmEnd(me); }
  }
  /** 전부 걷는다 — 흐르던 곡은 꼬리를 남기고. now = 바로(언로드) */
  async function bgmEnd(me, now = false) {
    const b = me?.bgm, root = b?.root;
    if (!root || b.busy) return;   // 트는 중이면 bgmPlay가 끝에서 부른다
    b.root = null;
    const drop = async () => { try { await root.remove(); vnFree([root, ...b.boxes]); } catch { /* 이미 없다 */ } };
    try {
      const was = !now && b.play && await bgmLoad(b.play.name);
      if (was) { await b.boxes[b.cur].setInnerHTML(`<audio autoplay src="${bgmMod.dataUrl(bgmMod.tail(was.bytes, was.info, { at: bgmHere(b), db: b.play.db, sec: 1 }))}"></audio>`); setTimeout(drop, 1300); }
      else await drop();
    } catch { await drop(); }
    b.play = null;
  }

  const vnBgmKey = () => `sim:vn-bgm:${currentChaId}`;
  const vnLayoutKey = () => `sim:vn-layout:${currentChaId}`, vnReadKey = () => `sim:vn-read:${currentChaId}`, vnSoundKey = () => `sim:vn-sound:${currentChaId}`;
  /** extra = 이 판에만 얹을 것 — 게임 방법(v1.50.0)이 제 단추(guide)와 걷을 때 할 일(close)을 건다 */
  async function vnFsOn(extra = null) {
    const cfg = vnMod.vnConfig(schema);
    if (vnFs || !hitDoc || !cfg) return;
    const me = vnFs = { n: -1, pin: null, comp: { x: 0, y: 0 }, hidden: false, center: cfg.layout === 'center', paged: cfg.read === 'click', menu: false, fit: 0, armed: vnArmed().join(), pins: 0, strip: false, timer: null, snd: !!cfg.fx?.sound, air: !!(cfg.castFx || cfg.achSound), mute: false,
      bgm: cfg.bgm ? { names: cfg.bgm.map((r) => r.name), level: 'mid', want: undefined, wantAt: 0, play: null, busy: false, at: new Map(), bad: new Set(), root: null } : null };
    try {
      const [saved, read] = await Promise.all([vnLayoutKey(), vnReadKey()].map((k) => Risuai.pluginStorage.getItem(k)));
      if (saved === 'center' || saved === 'right') me.center = saved === 'center';
      if (read === 'click' || read === 'scroll') me.paged = read === 'click';
      if (me.snd || me.air) me.mute = await Risuai.pluginStorage.getItem(vnSoundKey()) === 'off';
      if (me.bgm) { const lv = await Risuai.pluginStorage.getItem(vnBgmKey()); if (BGM_NEXT[lv]) me.bgm.level = lv; }
    } catch { /* 못 읽으면 봇 기본 배치 */ }
    if (extra) Object.assign(me, extra);
    if (vnFs !== me) return;
    if (me.snd) {   // 멈춘 순간을 바로 안다 — 못 거는 곳에서는 순찰(0.2초)이 본다
      try { me.end = await hitDoc.addEventListener('scrollend', () => { vnEnd(me); }, true); } catch { /* 순찰로 */ }
      if (vnFs !== me) { vnUnend(me); return; }
    }
    try { me.down = await hitDoc.addEventListener('pointerdown', (e) => { const p = me.pin, x = p && e.clientX - p.left - me.comp.x, y = p && e.clientY - p.top - me.comp.y; me.over = p && x >= 0 && y >= 0 && x <= p.width && y <= p.height ? vnWithin(vnCovered(e.clientX, e.clientY), 600, '덮은 창').catch(() => false) : null; }, true);   // 무대 밖(조작줄 · 입력창)은 hitBox가 가린다
    } catch { /* 못 거는 곳에서는 예전처럼 */ }
    if (vnFs !== me) { vnUnend(me); return; }
    me.timer = setInterval(vnSync, 200);
    await vnSync();
    vnWake();
  }
  const vnUnend = (me) => { for (const [k, type] of [['end', 'scrollend'], ['down', 'pointerdown']]) if (me[k] && hitDoc) { try { Promise.resolve(hitDoc.removeEventListener(type, me[k], true)).catch(() => {}); } catch { /* 이미 없다 */ } me[k] = null; } };
  /** 묶음 읽기가 화면에 막 켜졌다 — 지금 묶음의 글이 이제부터 켜진다 */
  function vnWake() {
    const at = vnFs?.paged && vnMem().at.get(vnFs.n);
    if (at && !at.done) at.t = Date.now();
  }
  async function vnClear(which) {
    if (vnFs || !hitDoc) return;   // 기다리는 사이 다시 켰다
    const used = [];
    try {
      await Promise.all((await vnFrames(used)).filter(which).map(async ({ el, cls }) => {
        await el.setStyleAttribute('');
        for (const c of VN_FULL) if (cls.includes(c)) await vnSetClass(el, c, false);
      }));
    } finally { vnFree(used); }
  }
  /** 전부 걷는다 — 고정 · 숨김 · 클래스 · 순찰. 켜져 있지 않으면 아무 일도 안 한다 */
  async function vnFsOff(now = false) {
    if (!vnFs) return;
    clearInterval(vnFs.timer);
    vnUnend(vnFs);
    const was = vnFs;
    vnFs = null;
    if (!now) vnStrip();
    if (was.show) { clearTimeout(was.show.timer); if (!now) castStop(was, was.show, true).catch(() => {}); }
    bgmEnd(was, now);
    if (was.close) { try { await was.close(); } catch { /* 이미 없다 */ } }
    try {
      if (vnSyncing) await vnSyncing;
      vnFree([was.bar]);
      await vnRedoOff(was);
      await vnClear(() => true);
      // 걷기 직전에 훅이 만든 고정 HTML이 이제야 화면에 들어올 수 있다 — 조금 뒤 남은 것만 한 번 더
      setTimeout(() => { vnClear((f) => /sim-vn-full/.test(f.cls)).catch(() => {}); }, 600);
    } catch (e) { console.log('[simcore] VN 전체화면 걷기 실패:', e.message); }
  }

  /** VN 단추가 눌렸다 — 클릭 조작(onDocClick)이 부른다 */
  async function vnOnHit(hit) {
    if (hit.op === 'fs') {
      if (!vnFs) { await vnFsOn(); return; }
      const off = vnFsOff();   // 꺼진 것으로 바로 바뀐다 — 버튼은 걷는 답을 기다리지 않고 돌려준다
      syncUtilButtons().catch(() => {});
      await off;
      return;
    }
    if (hit.op === 'chat') { await castMore(); return; }   // 라이브 방송 — 메시지 안에서도 눌린다 (v1.42.0)
    if (hit.op === 'say') { await castOpen(); return; }
    if (hit.op === 'bill') { await castBillOff(); return; }   // 영수증 닫기 (v1.62.0)
    if (hit.op === 'bond') { if (!(vnFs && await castSkip(vnFs))) await tieOpen(hit.idx); return; }   // 머리 위 아이콘 (v1.68.0) — 메시지 안에서도. 연출이 덮고 있으면 그것부터 끝낸다
    if (!vnFs) return;   // 나머지 단추는 전체화면에만 있다
    if (hit.op === 'btn') {
      const sp = vnMem().btns.get(vnFs.n)?.[hit.idx];   // 그 틀을 그릴 때의 목록 — 그사이 상점 문이 닫혀도 번호가 안 밀린다
      if (sp?.kind === 'guide') await vnFs.guide?.(sp.tab);   // 게임 방법의 단추 (v1.50.0)
      else if (sp?.kind === 'action') await onActionButton(sp.tab);
      else if (sp) await openGamePanel(sp.kind, sp.tab);
      return;
    }
    if (hit.op === 'back') { await vnTurn(-1); return; }
    if (hit.op === 'read') { await vnRead(); return; }
    if (hit.op === 'redo') return;   // 얹기 전에 눌렀다 — 아직 아무 일도 안 났다. 얹힌 뒤의 것은 onDocClick이 자리로 안다
    /** 지금 글의 틀에 클래스를 — 다 쓰면 놓는다 */
    const paint = async (list) => { const used = []; try { const f = await vnFrame(vnFs?.n ?? -1, used); if (f) for (const [c, on] of list) await vnSetClass(f.el, c, on); } finally { vnFree(used); } };
    if (hit.op === 'bgm') {   // 보통 → 작게 → 꺼짐 → 크게
      const me = vnFs, b = me.bgm;
      if (!b) return;
      b.level = BGM_NEXT[b.level];
      await paint(['low', 'off', 'high'].map((x) => [`sim-vn-mu-${x}`, b.level === x]));
      if (b.play && !b.busy && b.level !== 'off') await bgmPlay(me, b.play.name, true);
      try { await Risuai.pluginStorage.setItem(vnBgmKey(), b.level); } catch { /* 기억만 못 한다 */ }
      return;
    }
    const [k, c] = { menu: ['menu', 'sim-vn-menuon'], swap: ['center', 'sim-vn-center'], hide: ['hidden', 'sim-vn-hidebox'], snd: ['mute', 'sim-vn-mute'] }[hit.op];
    const on = vnFs[k] = !vnFs[k];
    await paint([[c, on]]);
    if (k === 'menu') { const used = [], me = vnFs; try { const f = me && await vnFrame(me.n, used); if (f) await vnRedo(me, f); } finally { vnFree(used); } }   // ↻ 리롤 — 펼치면 얹고, 접으면 돌려놓는다
    const keep = { swap: [vnLayoutKey(), on ? 'center' : 'right'], snd: [vnSoundKey(), on ? 'off' : 'on'] }[hit.op];
    if (hit.op === 'snd' && on && vnFs?.show) { const used = []; try { const f = await vnFrame(vnFs.n, used), box = f && await vnPart(f.el, 'cfx-snd', used); if (box) await box.setInnerHTML(''); } finally { vnFree(used); } }   // 울리던 연출 소리도 바로
    if (keep) { try { await Risuai.pluginStorage.setItem(...keep); } catch { /* 기억만 못 한다 */ } }
  }

  /**
   * 무대를 덮은 리수의 창(되묻기 · 알림)을 누르나 (v1.60.0) — [취소]를 눌렀는데 뒤의 대사가 넘어갔다. 그런 창은 누르는 순간 닫혀서, 클릭을 받고 물으면 벌써 없다 —
   * 누르기 시작할 때(pointerdown) 마우스 바로 밑의 것이 무엇인지 물어 둔다. 우리 무대도 아니고 무대를 품은 상자도 아닌 것이 그 자리에 있거나, 묻는 사이 없어졌으면 덮인 것이다.
   */
  async function vnCovered(x, y) {
    const used = [], OURS = '[class*="sim-vn-full"]';
    try {
      const [own, over] = await Promise.all([hitDoc.querySelector(`${OURS}:hover`), hitDoc.querySelectorAll(':hover')]);
      used.push(own, over);
      if (own) return false;
      const n = await over.length(), leaf = n ? await over.at(n - 1) : null;
      used.push(leaf);
      const r = leaf && await leaf.getBoundingClientRect(), holds = leaf && await leaf.querySelector(OURS);
      used.push(holds);
      return !!r && !holds && (!(r.width > 0 || r.height > 0) || (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom));
    } catch { return false; /* 물을 길이 없는 리수 */ } finally { vnFree(used); }
  }

  /**
   * 클릭 자리에서 단추를 찾을 상자 — 전체화면이면 눌린 칸 하나만. 덮인 메시지의 단추나, 스크롤 상자 밖으로 밀려 안 보이는 상태창 단추도
   * 좌표로는 그 자리에 있어서, 화면 전체에서 찾으면 대사창을 눌렀을 때 엉뚱한 액션이 켜진다. null = 누를 것이 없는 칸(대사창)
   */
  async function vnHitRoot(x, y, used = []) {
    if (!vnFs) return hitDoc;
    const inside = async (el) => { const r = el && await el.getBoundingClientRect(); return !!r && r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    const part = async (q) => { const el = await f.el.querySelector(q); used.push(el); return el; };
    const f = await vnFrame(vnFs.n, used);
    if (!f || !(await inside(f.el))) return hitDoc;
    const ask = vnMod.vnConfig(schema)?.ask && session?.current?.meta?.pendingChoice;
    for (const c of [...(vnFs.bill != null ? ['cfx-end'] : []), 'sim-vn-menu', ...(ask ? ['sim-vn-asks'] : []), 'sim-cast-ft', 'sim-vn-pgbar', 'sim-status', 'sim-vn-btns']) {
      const el = await part(c === 'sim-vn-asks' ? '[class*="sim-vn-asks"]>[class*="sim-vn-aq"]' : `[class*="${c}"]`);
      if (!(await inside(el))) continue;
      if (c !== 'sim-vn-pgbar') return el;
      const no = await part('[class*="sim-vn-pgno"]'), r = no && await no.getBoundingClientRect();   // 쪽 번호와 ▼는 대사창처럼 다음 쪽으로 — "다음"이라고 깜빡이면서 눌러도 가만히 있었다 (v1.59.0)
      return r && r.width > 0 && x >= r.left - 5 ? null : el;
    }
    if (await inside(await part('[class*="sim-vn-box"]'))) {   // 글 끝의 선택지(v1.71.0)는 대사창 안에 있다
      const el = ask && await part('[class*="sim-vn-askt"]>[class*="sim-vn-aq"]');
      return (await inside(el)) ? el : null;
    }
    return part('[class*="sim-vn-stage"]');
  }

  /**
   * 눌러서 읽기 (v1.35.0) — 묶음(이름표 + 대사, 또는 서술 한 문단)을 하나씩 넘긴다. step = 1 다음 · -1 앞.
   * 글이 켜지는 중에 누르면 넘기지 않고 마저 켠다 — 연출이 겹치지 않고, 급하면 두 번 눌러 넘어간다. 칸보다 긴 글은 끝을 보인 뒤에.
   */
  async function vnTurn(step) {
    const me = vnFs;
    if (me && step > 0 && await castSkip(me)) return;   // 화면을 덮은 연출은 한 번 누르면 끝난다 (v1.62.0)
    if (!me || (me.hidden && !me.live) || !me.paged) return;   // 스크롤로 읽을 때는 눌러도 가만히
    const mem = vnMem(), used = [];
    try {
      const f = await vnFrame(me.n, used);
      if (!f) return;
      const { pages, at } = await vnPlace(me, f, used);
      if (!pages.length) return;
      const i = Math.min(at.i, pages.length - 1), went = Date.now() - at.t;
      const now = await vnPart(f.el, `sim-vn-pg-${i}`, used);
      if (!now) return;
      if (step > 0) {
        if (!at.done && went < pages[i].step * vnMod.VN_TYPE_STEP) {
          if (went < 150) return;   // 방금 넘긴 클릭이 두 번 들어온 것
          at.done = true;
          await vnSetClass(now, 'sim-vn-done', true);
          return;
        }
        const box = await vnPart(f.el, 'sim-vn-box', used);
        const [a, b, y] = await Promise.all([now.getBoundingClientRect(), box.getBoundingClientRect(), vnTopY(f.el, used)]);
        if (a.bottom > b.bottom + 4) {
          // 칸보다 긴 글 — 한 줄 겹치게 한 칸씩, 끝에서는 마지막 줄이 쪽수 줄 위로 오게 내린다 (v1.59.0). 전엔 끝으로 한 번에 뛰어 가운데를 못 봤다.
          // 리수는 스크롤 자리를 못 쓰게 하므로 글 맨 위 자를 잠깐 갈 자리에 놓고 거기로 간다
          const hop = Math.max(40, b.bottom - b.top - VN_PAD), ruler = y != null && await vnPart(f.el, 'sim-vn-top', used);
          if (!ruler) { await now.scrollIntoView({ behavior: 'smooth', block: 'end' }); return; }
          await ruler.setStyleAttribute(`top:${Math.round(b.top - y + 14 + Math.min(hop, a.bottom + 44 - b.bottom))}px`);
          try { await ruler.scrollIntoView({ behavior: 'smooth', block: 'start' }); } finally { await ruler.setStyleAttribute(''); }
          return;
        }
      }
      await vnMove(me, f, pages, at, i, i + step, used);
    } finally { vnFree(used); }
  }
  const VN_PAD = 86;   // 대사창 높이에서 뺄 것 — 위 여백 14 + 쪽수 줄 44 + 겹쳐 보일 한 줄 28
  /** 지금 글의 묶음들과 읽던 자리. 채팅을 다시 읽어 기억이 비었으면 화면에 그려진 것에서 되읽는다 */
  async function vnPlace(me, f, used) {
    const mem = vnMem();
    let pages = mem.pages.get(me.n), at = mem.at.get(me.n);
    if (!pages || !at) {
      const els = await vnList(f.el, '[class*="sim-vn-pg-"]', used);
      const cls = (await Promise.all(els.map((el) => safeCall(el, 'getClassName', 'className')))).map(String), num = (c, k) => Number(new RegExp(`sim-vn-${k}-(\\d+)`).exec(c)?.[1] ?? 0);
      vnKeep(mem.pages, me.n, pages = cls.map((c) => ({ layer: num(c, 'pl'), step: num(c, 't') })));
      vnKeep(mem.at, me.n, at = { i: Math.max(0, cls.findIndex((c) => /sim-vn-at(?:\s|$)/.test(c))), t: 0, done: true, gen: mem.gen });
    }
    return { pages, at };
  }
  /** 묶음 i에서 to로 — 화면의 글 · 그림 · 쪽수를 옮긴다. still = 읽는 법을 바꿀 때(v1.59.0): 이미 본 글이라 소리 없이 */
  async function vnMove(me, f, pages, at, i, to, used, still = false) {
    if (to < 0 || to >= pages.length || to === i || vnFs !== me) return;
    const [now, next] = await Promise.all([vnPart(f.el, `sim-vn-pg-${i}`, used), vnPart(f.el, `sim-vn-pg-${to}`, used)]), fore = to > i;
    if (!next) return;
    Object.assign(at, { i: to, t: Date.now(), done: !fore, fx: pages[to].fx, born: Date.now(), ring: null, go: null });   // 되짚어 볼 때는 다시 켜지 않는다
    const layer = (k) => vnPart(f.el, `sim-vn-l-${pages[k].layer}`, used), moved = pages[to].layer !== pages[i].layer;
    const [off, on, no] = await Promise.all([moved && layer(i), moved && layer(to), vnPart(f.el, 'sim-vn-pgno', used)]);
    if (on && me.snd) await vnSetClass(on, 'sim-vn-go', false);   // 다시 온 그림도 소리를 기다린다 (v1.44.0)
    if (on && fore && !still) await vnSetClass(on, 'sim-vn-was', false);   // 되짚었다 다시 온 그림 — 소리가 나면 동작도 (v1.59.0)
    const airy = me.live || vnMem().shows.get(me.n)?.list.length;   // 읽는 만큼 켜지는 것이 있는 글 — 라이브 채팅 · 업적 알림(v1.63.0)
    const rows = airy ? Array.from({ length: Math.abs(to - i) }, (_, k) => (fore ? i + 1 + k : i - k)) : [];   // 읽는 만큼 채팅도 올라오고, 되짚으면 떠난 묶음의 것이 내려간다 (v1.45.1)
    const cast = (await Promise.all(rows.map((k) => vnList(f.el, `.x-risu-sim-cast-r-${k},.sim-cast-r-${k}`, used)))).flat();
    await Promise.all([
      vnSetClass(next, 'sim-vn-done', !fore), vnSetClass(next, 'sim-vn-at', true), now && vnSetClass(now, 'sim-vn-at', false),
      on && vnSetClass(on, 'sim-vn-lon', true), off && vnSetClass(off, 'sim-vn-lon', false),
      ...cast.map((el) => vnSetClass(el, 'sim-cast-on', fore)),
      vnSetClass(f.el, 'sim-vn-last', to === pages.length - 1), no && no.setTextContent(`${to + 1} / ${pages.length}`),
    ]);
    if (me.snd) { if (moved) vnRing(me, pages[to].layer, still || !fore); else { me.ringNo = (me.ringNo || 0) + 1; await vnHush(me, f.el, used); } }   // 넘기면 기다리던 앞 소리는 접는다 (v1.43.0)
    await next.scrollIntoView({ behavior: 'auto', block: 'start' });
    if (airy) { if (still) castPass(me.n, to); else await castShow(me, f.el, used); }
  }
  /** [읽는 법] — 보던 자리를 들고 간다 (v1.59.0). 전엔 스크롤로 바꾸면 글 맨 위로, 눌러 읽기로 바꾸면 스크롤하기 전의 쪽으로 돌아갔다 */
  async function vnRead() {
    const me = vnFs, used = [], on = me.paged = !me.paged;
    me.still = null;
    try {
      const f = await vnFrame(me.n, used);
      if (f) {
        const { pages, at } = await vnPlace(me, f, used), i = Math.min(at.i, pages.length - 1);
        if (on && pages.length) {   // 대사창 맨 위에 보이는 묶음 — 한 줄도 안 남은 것은 다 읽은 것이다
          const [box, ...els] = await Promise.all([vnPart(f.el, 'sim-vn-box', used), ...pages.map((_, k) => vnPart(f.el, `sim-vn-pg-${k}`, used))]);
          const [b, ...rs] = await Promise.all([box, ...els].map((el) => el && el.getBoundingClientRect())), to = b ? rs.findIndex((r) => r && r.bottom > b.top + 28) : -1;
          await vnMove(me, f, pages, at, i, to < 0 ? pages.length - 1 : to, used, true);
        }
        await vnSetClass(f.el, 'sim-vn-paged', on);
        const now = !on && await vnPart(f.el, `sim-vn-pg-${i}`, used);
        if (now) await now.scrollIntoView({ behavior: 'auto', block: 'start' });
        else vnWake();
      }
    } finally { vnFree(used); }
    try { await Risuai.pluginStorage.setItem(vnReadKey(), on ? 'click' : 'scroll'); } catch { /* 기억만 못 한다 */ }
  }

  /** 클릭 조작이 늦게 켜졌을 때 — 이미 그려진 틀에도 [⛶]를 보인다 (다음 렌더부터는 훅이 싣는다) */
  async function vnRevealFs() {
    if (!vnMod.vnConfig(schema) || !hitDoc) return;
    const used = [];
    try { for (const f of await vnFrames(used)) await vnSetClass(f.el, 'sim-vn-fsok', true); }
    catch (e) { console.log('[simcore] VN 전체화면 단추 보이기 실패:', e.message); } finally { vnFree(used); }
  }

  function vnStateText() {
    if (!vnMod.vnConfig(schema)) return '';
    let css = '모름';
    try { css = CSS.supports('animation-timeline: --x') ? '됨' : '안 됨'; } catch { /* 플러그인 쪽에 CSS가 없다 */ }
    const full = hitState !== 'on' ? '권한 없음 → [⛶] 숨김'
      : !vnFs ? '꺼짐'
        : `켜짐(${vnFs.n}번 메시지 · 다시 고정 ${vnFs.pins}${vnFs.lost ? ` · 끊긴 답 ${vnFs.lost}` : ''} · 갇힘 보정 ${Math.round(vnFs.comp.x)},${Math.round(vnFs.comp.y)}${vnFs.strip ? ' · 조작줄 비킴' : ''})`;
    const se = vnMem().sounds, mu = vnMem().tunes;   // 표정 소리 (v1.43.0) · 배경음악 (v1.46.0) — 카드에 있는 것 / 봇이 쓰는 것
    return `VN 무대 · CSS 전환 ${css} · 전체화면 ${full}${se ? ` · 표정 소리 ${se[0]}/${se[1]}${vnFs?.mute ? '(끔)' : ''}` : ''}${mu ? ` · 배경음악 ${mu[0]}/${mu[1]}${vnFs?.bgm ? `(${vnFs.bgm.play?.name ?? '쉼'})` : ''}` : ''}`;
  }
  // ── VN 전체화면 끝 ──

  // ── ④ 표시: 마커 → 상태창 HTML ────────────────────────────
  await hook.addRisuScriptHandler('display', async (content) => {
    if (hasCssSlot(content)) return cssServe(content);   // 메시지가 아니라 카드의 배경이다 (v1.61.0)
    if (Date.now() > calmUntil && !turnOf(session)) unsure = true;   // 채팅을 막 옮긴 화면이면 그 채팅부터 읽는다 (v1.27.1 — syncToView). 마커가 있는 글만 — 메시지마다 위치를 묻지 않게
    if (hasMarker(content)) await capWait(syncToView(), VIEW_SYNC_CAP_MS);
    else { const first = await startStatus(content); if (first) return vnMod.dropCues(content) + '\n\n' + outside.safeStyles(first); }   // 새 채팅의 인사말 (v1.49.0)
    if (hasMarker(content) && session && viewSig === lastSwitchSig && oddDraw(content)) await capWait(toView(), VIEW_SYNC_CAP_MS);   // 자리는 그대로인데 채팅이 달라진 낌새 (v1.59.0)
    // 상한을 넘겨 아직 이 채팅에 못 섰다 (v1.59.0) — 앞 채팅의 값 대신 빈 창을 두고, 서면 제자리에서 채운다
    if (hasMarker(content) && (viewSig !== lastSwitchSig || away)) {
      const uids = [...content.matchAll(MARKER_RE)].map((m) => m[1]);
      syncToView().then(() => { if (inView()) repaint(uids, true); });
      return vnMod.dropCues(content.replace(MARKER_TAIL_RE, '')).replace(MARKER_RE, (_, uid) => `<div class="sim-status" id="simst-${uid}"></div>`);
    }
    // 에셋 태그 공백 정규화 (v1.5.4) — 모델이 <img="A   B">처럼 칸을 여러 개 쓰면
    // 이름 대조가 죽어 이미지가 안 나온다 (주입문 세 칸 본보기 사고의 과거분 구제 —
    // 이미 저장된 메시지와, 제 출력을 본보기 삼아 또 그러는 미래분까지 렌더에서 받는다).
    // 저장본은 안 고친다 — output 훅의 스트리밍 판정이 저장본과의 문자열 일치를 전제한다.
    // 우리 display는 정규식 스크립트(에셋 디스플레이)보다 먼저 돌므로 여기서 고치면 닿는다.
    if (session && schema?.assets?.packs?.length && content.includes('img=')) {
      content = content.replace(/<(m?img)="([^"\n]+)">/g,
        (_, t, n) => `<${t}="${n.replace(/\s+/g, ' ').trim()}">`);
    }
    // 설치본이 없는 캐릭터(제거했거나 애초에 없던)에서도 지난 메시지의 ⟦simcore:N⟧은 숨긴다 (v1.15.1) —
    // [캐릭터에서 제거] 뒤 옛 대화마다 표식이 날것으로 보이던 것. 저장본은 안 건드린다(다시 설치하면 그 번호로 과거 상태가 돌아온다).
    if (!session) return hasMarker(content) ? stripMarkers(content.replace(MARKER_TAIL_RE, '')) : content;
    // 잘린 마커 꼬리는 화면에서도 치운다 (v1.9.27 포켓리스 — 답변 끝에 `⟦simcore:`가 덩그러니).
    // 상태창 자체는 유실 복구가 성한 마커를 도로 붙인 다음 렌더부터 선다.
    content = content.replace(MARKER_TAIL_RE, '');
    if (!hasMarker(content)) return vnMod.dropCues(content);
    // 지난 창은 그 시점 스냅샷을 기다려 그린다 (v1.27.1) — 캐시에 없으면 저장소에서 읽는다. 전엔 지금 값으로 임시로 그렸고 리수가 다시 그릴 때까지 남았다
    {
      const anchor = liveFrom();
      const waits = [];
      for (const m of content.matchAll(MARKER_RE)) {
        const i = Number(m[1]);
        if (isFinite(i) && anchor >= 0 && i < anchor && !histStates.has(i)) waits.push(histFetch(i));
        if (isFinite(i) && anchor >= 0 && i < anchor && i !== lastOutIndex) { const w = cssWait(); if (w) waits.push(w); }
      }
      if (waits.length) await Promise.all(waits);
      if (!session) return stripMarkers(content); // 기다리는 사이 채팅이 또 바뀌어 다시 읽는 중 — 틀린 값 대신 빈자리 (리수가 다시 그릴 때 선다)
    }
    const thin = (idx, sch) => liveFrom() >= 0 && idx < liveFrom() && idx !== lastOutIndex && cssShared(sch);   // CSS를 빼고 그려도 되는 지난 답인가 (v1.61.0)
    const renderFor = (idxStr) => {
      try {
        // 마지막 메시지의 마커는 실시간 상태, 과거 마커는 해당 시점 스냅샷 (v1.0 #1 —
        // v0.11부터 예고만 있던 것. 스냅샷이 아예 없으면 현재 상태 폴백 — 적재는 위에서 기다렸다, v1.27.1).
        // 과거 렌더는 하이라이트(changeLog)·액션 범례 없이 — 범례는 지금 조작으로 오독된다.
        // CSS는 메시지에 자체 포함 (mainDom 권한 불필요)
        // 액션은 '범례'로 넣는다 — 우상단 버튼은 글리프 하나만 보여줄 수 있어서
        // 여기서 글리프↔라벨을 짝지어주지 않으면 무슨 버튼인지 알 수가 없다.
        // (클릭은 여전히 우상단 버튼 몫: 메시지 안 버튼은 리스가 target을 잘라내 동작하지 않는다)
        // idxStr = 이 마커가 박힌 메시지 번호. 탭의 라디오 id·name에 섞여 메시지끼리
        // 서로의 탭을 건드리는 걸 막는다 (같은 id가 여럿이면 label[for]은 첫 번째만 집는다).
        const idx = Number(idxStr);
        // 기준 = 마지막 out 인덱스. 옛 채팅을 막 로드해 아직 턴이 안 돈 동안(lastOutIndex -1)은
        // 캐시의 최대 인덱스가 그 역할을 한다 (session.init이 복원한 바로 그 스냅샷).
        const lastIdx = liveFrom();
        // ⚠ '과거'는 앵커보다 **작은** 번호만이다 (v1.5.1). idx !== lastIdx로 재면, 메시지
        // 삭제·편집으로 앵커가 뒤처진 채팅에서 마지막 메시지까지 과거로 몰려 범례가
        // 아예 사라진다 — 그러면 액션을 켤 자리가 없어진다. 앵커보다 새 번호는 현재로 본다.
        if (isFinite(idx) && lastIdx >= 0 && idx < lastIdx) {
          const cached = histStates.get(idx);
          if (cached && idx === lastOutIndex) return asState(cached, () => renderStatusHtml(schema, cached, null, currentActionStates(), { includeStyle: true, uid: idxStr, opens: statusOpens() }));
          if (cached) {
            // 🔀 그 시점의 판으로 (v1.24.0) — 판을 바꾼 채팅의 옛 메시지가 새 판 모양에 옛 값으로 그려지던 것
            return renderStatusHtml(schemaForState(cached), cached, null, null, { includeStyle: true, uid: idxStr, past: true, lean: thin(idx, schemaForState(cached)) });
          }
          // 스냅샷이 없다 (위에서 기다려 읽었다 — keepN 밖 옛 메시지, 시간선 재정렬로 잃은 자리) — 지금 값으로, 범례 없이.
          // ⚠ v1.5.1 — 캐시가 없어도 '과거'라는 사실은 이미 안다. 예전엔 여기서 아래로 떨어져
          // **현재 상태 + 범례**로 임시 렌더를 했는데, 갓 연 채팅은 캐시가 비어 있어 과거
          // 메시지마다 범례가 보이다가 배경 적재가 끝나는 순간(≈1초) 전부 사라졌다
          // (실사고: "액션을 눌러도 UI가 1초 만에 사라지고 반응 없는 것처럼 보인다" —
          //  토글은 실제로 됐고 조작줄엔 무장이 떴는데, 누른 자리의 ✅만 증발했다).
          // 값은 현재 것으로 임시로 보여도, 범례·하이라이트는 처음부터 안 그린다.
          return renderStatusHtml(schema, session.current, null, null, { includeStyle: true, uid: idxStr, past: true, lean: thin(idx, schema) });
        }
        return renderStatusHtml(schema, session.current, lastChangeLog, currentActionStates(),
          { includeStyle: true, uid: idxStr, opens: statusOpens() });
      } catch (e) {
        console.log('[simcore] display 오류:', e.message);
        return '';
      }
    };
    // 🎬 VN 무대 (v1.29.0, 옵트인) — 켠 봇만. null이면 아래 지금까지의 길
    const vnHtml = await vnRender(content, renderFor, thin);
    if (vnHtml != null) return outside.safeStyles(vnHtml);
    content = vnMod.dropCues(content);   // 무대 지시는 무대가 있을 때만 뜻이 있다
    const top = schema?.statusUI?.position === 'top', mail = paperMod.hasLetters(schema) ? letterMod.dress(content, schema.vn?.names) : content, ahead = [];   // ahead = 글 앞에 놓는 것
    if (mail !== content) { content = mail; ahead.push(`<div><style>${letterMod.sheetRules().join('')}</style></div>`); }   // 손편지 (v1.73.0)
    if (top || ahead.length) content = outside.openReply(content);
    // 위치 (v1.0.2) — statusUI.position: 'top'이면 상태창을 본문 **앞**에 그린다.
    // 저장되는 마커는 항상 끝 고정 (스트리밍 부분 반환·마커 유실 복구·beforeRequest 제거가
    // 전부 "끝에 있다"를 전제) — 옮기는 건 렌더 시점의 이 분기뿐이다.
    const blocks = [], drawn = content.replace(MARKER_RE, (_, idxStr) => { if (!top) return paperStrip(idxStr) + achStrip(idxStr) + renderFor(idxStr); const b = renderFor(idxStr); if (b) blocks.push(paperStrip(idxStr) + achStrip(idxStr) + b); return ''; });
    if (!blocks.length && !ahead.length) return outside.safeStyles(drawn);   // 빈 블록(mode off)은 빈 줄도 안 남긴다
    // 생각보다는 뒤에 (v1.78.1) — 생각을 지우는 정규식은 글 처음부터 </Thoughts>까지 본다
    const body = engine.dropThoughts(drawn), think = drawn.slice(0, drawn.length - body.length).trim();
    return outside.safeStyles([think, ...blocks, ...ahead, blocks.length ? body.trimEnd() : body].filter(Boolean).join('\n\n'));
  });

  // (상태창 CSS는 메시지 내 <style>로 자체 포함되므로 메인 DOM 스타일 주입 불필요)

  // ── 사이드바 = 게임 패널 launcher (v0.55) ─────────────────────
  // 우상단 registerButton(location:'action') 자리의 역사:
  //   v0.11~v0.54 — 액션별 플로팅 버튼. 상태창 내 <button>이 구조적으로 죽어 있어서
  //   (리스가 클릭 이벤트의 target을 잘라 넘긴다) 액션 토글의 유일한 통로였다.
  //   v0.42 — 클릭 조작(좌표 히트테스트)이 생기며 상태창 범례가 진짜 버튼이 됐다.
  //   v0.55 — 같은 버튼이 양쪽에 있을 이유가 없어져 플로팅 버튼을 걷어내고,
  //   이 자리를 **게임 UI 패널(편성표 등)을 여는 유틸 버튼**에 내줬다.
  // 액션 토글 통로 셋: ① 상태창 범례 클릭(mainDom) ② 편집기 패널 ③ /액션 채팅 명령
  // (③이 v0.55 신설 — mainDom 권한이 거부된 환경의 폴백이다).
  // (상태 변수 UTIL_BTN_PREFIX/utilBtnIds/utilBtnSig는 위 '스키마 로드' 절에 선언 —
  //  최초 loadForCurrentChar()가 이 지점보다 먼저 실행되므로 TDZ를 피하려면 앞에 있어야 한다)

  /**
   * 액션 사용 가능 여부 (방어형).
   * 조건식이 지금 상태에 없는 변수를 참조하면 평가기가 예외를 던진다. 그대로 두면 버튼 갱신이나
   * 패널 렌더 전체가 죽으므로, 그 액션 하나만 '사용 불가'로 낮추고 이유를 보여준다.
   */
  function safeAvailability(a) {
    try { return engine.actionAvailability(schema, session.current, a); }
    catch (e) { return { ok: false, reason: `조건식 오류 — ${e.message}` }; }
  }

  /**
   * 액션의 현재 상태. 우상단 버튼과 상태창 범례가 같은 값을 봐야 짝이 맞으므로 한 곳에서 만든다.
   * (actionGlyph는 render 모듈이 갖고 있다 — 범례도 같은 글리프를 써야 하기 때문)
   */
  // 잠금 이유를 사람 말로 (v0.85.3) — '조건 미충족'만으로는 왜 잠겼는지 알 길이 없다.
  // 실사고: 업무가 잡혀 있어 거리 홍보가 잠긴 것을 난이도 설정 미스로 오해했다.
  // 변수 id를 라벨로 바꿔 조건을 그대로 보여준다 — 완전한 번역은 아니어도
  // "이 버튼이 무엇을 보고 있는가"는 전달된다.
  function humanCond(when) {
    if (!when || !schema) return String(when ?? '');
    const names = Object.fromEntries([...(schema.vars || []), ...(schema.derived || [])]
      .map((v) => [v.id, v.label || v.id]));
    return String(when)
      .replace(/\bnot\s+([A-Za-z_][A-Za-z0-9_]*)/g, '$1 아님')
      .replace(/[A-Za-z_][A-Za-z0-9_]*/g, (t) => names[t] ?? t)
      .replace(/\band\b/g, '그리고').replace(/\bor\b/g, '또는');
  }

  function currentActionStates() {
    if (!session || !schema) return [];
    return (schema.actions || []).map((a) => {
      const avail = safeAvailability(a);
      return {
        id: a.id,
        label: a.label ?? a.id,
        armed: !!session.current.meta.armed[a.id],
        disabled: !avail.ok,
        reason: !avail.ok && avail.reason === '조건 미충족' && a.when
          ? engine.lockReason(schema, session.current, a.when) ?? `조건 미충족 — ${humanCond(a.when)}` : (avail.reason ?? ''),   // 봇이 까닭을 글로 적어 두는 조건(why == "")이면 그 글을 그대로 (v1.78.0)
      };
    });
  }

  // 상태가 바뀔 때마다 부르는 종합 갱신 — 조작줄 + 유틸 버튼 + (열려 있으면) 게임 패널
  async function syncControls() {
    // 조작줄은 무장 외에 갈림길 상태도 보므로 항상 함께 갱신한다
    await updateControlStrip();
    await syncUtilButtons();
    if (gameVisible) { try { renderGamePanel(); } catch (e) { console.log('[simcore] 게임 패널 갱신 실패:', e.message); } }
  }

  /** 지금 봇에 달 게임 패널 단추 — 우상단 단추와 VN 단추 칸(v1.29.0)이 같은 목록 · 같은 문을 쓴다 */
  function utilButtonSpecs() {
    // 유틸 버튼은 스키마에 그 패널이 정의돼 있을 때만 단다 — 배포받은 유저에게
    // 빈 패널 버튼이 보이면 안 된다. 사양이 안 바뀌면 재등록도 안 한다.
    const specs = [];
    if (session && schema) {
      const p = partyMod.partyButtonSpec(schema);
      const inTablet = (kind) => schema.party?.nav === 'apps' && partyMod.partyTabs(schema).some((t) => t.panel === kind);   // 태블릿 앱으로 들어간 것은 단추를 따로 안 둔다 (v1.31.0 일정 · v1.32.0 지도 · v1.41.0 톡방)
      const news = inTablet('messenger') ? msgrMod.unread(session.current) : 0;   // 안 읽은 톡 — 우상단 단추는 숫자, VN 단추는 점
      if (p) specs.push({ key: 'party', kind: 'party', tab: null, ...p, ...(news ? { news } : {}) });
      // 탭별 플로팅 버튼 (v0.89) — fab이 적힌 탭마다 전용 버튼. 누르면 그 탭으로 바로 열린다.
      for (const f of partyMod.partyFabSpecs(schema)) {
        specs.push({ key: `partytab_${f.id}`, kind: 'party', tab: f.id, label: f.label, icon: f.icon });
      }
      const c = calendarMod.calendarButtonSpec(schema);
      if (c && !inTablet('calendar')) specs.push({ key: 'calendar', kind: 'calendar', tab: null, ...c });
      // 커뮤니티 보드 (v0.95) — 게임 패널 3호. 스키마가 board를 켠 봇만.
      const b = boardMod.boardConfig(schema);
      if (b) specs.push({ key: 'board', kind: 'board', tab: null, label: b.label, icon: b.icon });
      // 상점 (v0.96) — 게임 패널 4호. when 게이트가 닫혀 있으면 버튼째 숨긴다
      // (store_on 같은 정책 변수 — 이 판에 상점이 없는 세계면 버튼도 없어야 한다)
      // v1.4.0 다중 상점: 상점마다 버튼 하나씩 (tab이 목적지 상점 id) — 게이트도 상점별 독립
      for (const sh of shopMod.shopConfigs(schema)) {
        if (!shopMod.shopOpen(sh, schema, session.current?.vars || {}, engine.makeLookup)) continue;
        specs.push({ key: sh.id == null ? 'shop' : `shop_${sh.id}`, kind: 'shop', tab: sh.id, label: sh.label, icon: sh.icon });
      }
      // 의뢰판 (v1.7.9) — 게임 패널 6호. when이 닫히면 버튼째 숨긴다 (상점 규약 — 그 자리에 의뢰판이 없다)
      const qb = questMod.questConfig(schema);
      if (qb && questMod.questOpen(qb, schema, session.current?.vars || {}, engine.makeLookup)) {
        specs.push({ key: 'quest', kind: 'quest', tab: null, label: qb.label, icon: qb.icon });
      }
      // 지도 (v1.23.0) — 게임 패널 7호. 보기 전용이라 게이트가 없다
      const mp = mapMod.mapButtonSpec(schema);
      // 라이브 방송 (v1.42.0) — 방송 중이고 태블릿에 방송 앱이 없을 때만
      if (streamMod.streamConfig(schema) && !inTablet('stream') && streamMod.isLive(schema, session.current)) specs.push({ key: 'stream', kind: 'stream', tab: null, label: '방송 채팅', icon: '📡' });
      if (mp && !inTablet('map')) specs.push({ key: 'map', kind: 'map', tab: null, label: mp.label, icon: mp.icon });
      const ac = achMod.achConfig(schema);   // 🏅 업적 (v1.63.0)
      if (ac && !inTablet('achievements')) specs.push({ key: 'ach', kind: 'ach', tab: null, label: ac.label, icon: ac.icon });
      const bc = bondMod.bondConfig(schema);   // 💞 관계 단계 (v1.67.0)
      if (bc && !inTablet('bonds')) specs.push({ key: 'bond', kind: 'bond', tab: null, label: bc.label, icon: bc.icon });
      const sc = scheduleMod.scheduleButtonSpec(schema);   // 📅 주간 일정 (v1.28.0)
      if (sc && !inTablet('schedule')) specs.push({ key: 'schedule', kind: 'schedule', tab: null, label: sc.label, icon: sc.icon });
      // 메신저 (v1.2.0) — 게임 패널 5호. 열람은 항상이므로 when이 닫혀도 버튼은 둔다 (보드 규약)
      const mg = msgrMod.msgrConfig(schema);
      if (mg && !inTablet('messenger')) specs.push({ key: 'msgr', kind: 'msgr', tab: null, label: mg.label, icon: mg.icon });
    }
    return specs;
  }

  /** 상태창 단추 줄에 낄 게임 패널 단추 (v1.49.0, statusUI.panels) — 우상단 단추와 같은 목록 · 같은 문 */
  const statusOpens = () => (schema?.statusUI?.panels === true ? utilButtonSpecs().map((sp) => ({ key: sp.key, label: sp.label, icon: sp.icon, news: sp.news })) : null);
  async function onOpenHit(key) { const sp = utilButtonSpecs().find((x) => openToken(x.key) === key); if (sp) await openGamePanel(sp.kind, sp.tab); }

  /** 전체화면이 떠 있고, 그 단추 칸에 같은 단추가 다 있다 (v1.35.1) */
  function vnHasButtons() { return !!(vnFs?.up && vnMod.vnConfig(schema)?.buttonsPct); }

  async function syncUtilButtons() {
    const specs = vnHasButtons() ? [] : utilButtonSpecs();
    const sig = JSON.stringify(specs);
    if (sig === utilBtnSig) return;
    utilBtnSig = sig;
    // 단 것 · 뗄 것을 기다리기 전에 적고 한꺼번에 보낸다 (v1.35.1) — 전체화면을 빠르게 켰다 끄면 두 번이 겹쳐, 늦게 끝난 쪽이 단 것을 잊었다
    const old = utilBtnIds, wanted = utilBtnIds = new Set(specs.map((sp) => UTIL_BTN_PREFIX + sp.key));
    await Promise.all([
      ...specs.map((sp) => Risuai.registerButton(
        { name: sp.news ? `${sp.label} 💬${sp.news}` : sp.label, icon: escapeText(sp.icon), iconType: 'html', location: 'action', id: UTIL_BTN_PREFIX + sp.key },
        // 프로미스를 돌려줘야 클릭 처리가 클릭 단위로 직렬화된다 (v0.42 교훈)
        () => openGamePanel(sp.kind, sp.tab),
      )),
      ...[...old].filter((id) => !wanted.has(id)).map(async (id) => { try { await Risuai.unregisterUIPart(id); } catch {} }),
    ]);
  }

  async function onActionButton(actionId) {
    const was = session;
    await aimView();   // 지금 보이는 채팅으로 (v1.59.0) — 맨 위 채팅에서 분기하면 자리 번호가 같아, 누른 것이 원본 채팅에 들어갔다
    if (!inView()) return;
    if (was && !sameChat(was, session) && was.current?.meta?.armed?.[actionId] && !session.current.meta.armed?.[actionId]) return;   // 앞 채팅의 조작줄에 남아 있던 ✕ — 이 채팅에 걸면 거꾸로다
    if (turnBusy) {
      if (gameVisible) { gameNotice = TURN_BUSY_MSG; try { renderGamePanel(); } catch {} } else { try { await Risuai.alert(TURN_BUSY_MSG); } catch {} }
      return;
    }
    const airing = streamMod.streamConfig(schema)?.fx?.receipt && session.current.stream?.show?.no > 0 && streamMod.isLive(schema, session.current);   // 방송 중이었나 (v1.62.0)
    const r = session.toggle(actionId);
    if (r.done) {   // 즉시 액션 (v1.31.0) — 벌써 처리됐다. 편성표 조작과 같은 길로 저장 · 미러 · 상태창 갱신
      gameNotice = `✓ ${schema.actions.find((a) => a.id === actionId)?.label ?? actionId}`;
      await commitPanelChanges({}, `즉시 처리 ${actionId}`);
      await syncUtilButtons();
      if (airing && !streamMod.isLive(schema, session.current)) { castUi.bill = Date.now(); if (!gameVisible) await castBill(streamMod.reportOf(schema, session.current)); else { renderGamePanel(); await castBillSound(); } }   // 방송이 끝났다 — 화면에, 태블릿을 보고 있으면 거기에
      return;
    }
    console.log('[simcore] 액션', actionId, r.armed ? '무장 ●' : '해제', r.blocked ? `(차단: ${r.blocked})` : '');
    if (r.blocked) {
      const def = schema?.actions?.find((a) => a.id === actionId);
      const label = def?.label ?? actionId;
      // 이유가 '조건 미충족'뿐이면 조건을 사람 말로 풀어 붙인다 (v0.85.3)
      const why = r.blocked === '조건 미충족' && def?.when
        ? engine.lockReason(schema, session.current, def.when) ?? `조건 미충족 — ${humanCond(def.when)}` : r.blocked;
      // 규칙 #6 — 게임 패널이 떠 있는 동안 호스트 알림(Risuai.alert)은 우리 전체화면 iframe
      // **뒤에** 떠서 문구가 안 보이고 닫을 수도 없다 (실사고: 패널의 잠긴 액션 클릭).
      // 패널이 보이면 패널 안 공지줄(gameNotice)로, 아니면 기존대로 호스트 알림으로.
      if (gameVisible) {
        gameNotice = `🔒 ${label} — ${why}`;
        // syncControls가 패널을 다시 그리지만, 실패해도 공지는 떠야 하므로 여기서도 그린다
        try { renderGamePanel(); } catch {}
      } else {
        const did = (session.current.meta.did || []).includes(actionId);   // 방금 처리해서 조건이 닫혔다 (v1.49.0)
        try { await Risuai.alert(did ? `'${label}' 이미 처리했어요 — 다음 글부터 반영돼요` : `'${label}' 지금은 쓸 수 없어 — ${why}`); } catch {}
      }
    } else if (gameVisible && gameNotice && gameNotice.startsWith('🔒')) {
      gameNotice = null; // 성공 토글이 이전 잠금 공지를 지운다 — 낡은 이유가 계속 떠 있지 않게
    }
    if (!r.blocked) {
      // 범례 클릭의 ✅(발동 대기) 표시도 제자리 갱신 (v0.86.2) — 상태창은 리수가 메시지를
      // 다시 그릴 때만 바뀌므로, 여기서 안 그리면 무장이 됐는지 다음 메시지까지 안 보인다
      // (실기 제보: "눌렀는데 안 나온다"). 패널 조작(v0.85.4)과 같은 길이다.
      try { await refreshStatusDom(); } catch {}
      // 무장은 램에만 있었다 (v1.5.1) — /액션 명령 경로는 저장하는데 버튼 경로만 안 했다.
      // 리로드·전환이 오면 세션이 스냅샷에서 복원되며 무장이 조용히 풀린다.
      try {
        await persistCurrent(); // 무장 유지
      } catch (e) { console.log('[simcore] 무장 저장 실패:', e.message); }
    }
    await syncControls();
    if (panelBuilt) renderPanel();
  }

  // ── 게임 패널 (#sc-game) — 유틸 버튼이 여는 팝업 UI (v0.55) ────────────
  // 편집기(#sc-root)와 같은 iframe 컨테이너를 쓰지만 겉모습은 팝업이다:
  // 어두운 배경막 + 가운데 카드. 컨테이너가 fullscreen 하나뿐이라(showContainer 사양)
  // "팝업처럼 보이는 전체화면"으로 만든다. 우리 iframe 안이므로 클릭이 온전하다 —
  // 좌표 히트테스트의 취약함(메인 DOM 격자 리렌더)이 여기엔 아예 없다.
  // 제작자 CSS: schema.party.css를 #sc-game 범위로 가둬 주입한다 (상태창 customCSS와 같은 scopeCss).
  // (상태 변수 gameBuilt/gameVisible/gameKind/gameNotice/gameOpenSlot은 위 '스키마 로드' 절에 선언)

  function buildGameSkeleton() {
    if (gameBuilt) return;
    gameBuilt = true;
    const style = document.createElement('style');
    style.id = 'sc-game-base';
    style.textContent = `
      #sc-game { position:fixed; inset:0; z-index:2147483100; display:flex; align-items:center;
        justify-content:center; padding:18px; background:rgba(6,10,20,.72);
        font-family: system-ui, 'Apple SD Gothic Neo', sans-serif; font-size:14px; line-height:1.5;
        color:#e6ebf5; text-align:left; --scc-surface:#131b2e; --scc-surface-soft:#0e1526;
        --scc-line:#2a3a5e; --scc-line-strong:#3d5384; --scc-text:#dfe7f5; --scc-muted:#8a99b5;
        --scc-sat:#82b4ff; --scc-sun:#ff9eaa; --scc-sat-bg:rgba(130,180,255,.055);
        --scc-sun-bg:rgba(255,158,170,.055); --scc-focus:#6b93f2; --scc-selected:#c8a050; }
      #sc-game * { box-sizing:border-box; }
      #sc-game .scg-card { width:min(440px, 100%); max-height:calc(100vh - 36px); overflow:auto;
        background:#131b2e; border:1px solid #35486e; border-radius:14px; padding:16px 16px 14px;
        box-shadow:0 18px 48px rgba(0,0,0,.5); }
      #sc-game .scg-title { display:flex; align-items:center; gap:8px; font-size:15.5px; font-weight:700;
        color:#fff; margin:0 0 4px; }
      #sc-game .scg-title .scg-x { margin-left:auto; background:transparent; border:none; color:#8a99b5;
        font-size:18px; cursor:pointer; padding:2px 8px; border-radius:8px; }
      #sc-game .scg-title .scg-x:hover { background:#24345c; color:#fff; }
      #sc-game .scg-note { color:#a7b4cc; font-size:12.5px; margin:0 0 10px; }
      #sc-game .scg-tpl { margin-top:8px; }
      #sc-game .scg-tpl img { max-width:100%; }
      #sc-game .scg-tpl .sim-tag { display:inline-block; border:1px solid #35486e; border-radius:999px;
        background:#0e1526; padding:1px 9px; margin:2px 3px 2px 0; font-size:12.5px; }
      #sc-game .scg-tpl .sim-empty { color:#5d6b87; font-size:12.5px; }
      #sc-game .scg-slot { border:1px solid #2a3a5e; border-radius:10px; background:#0e1526;
        margin-top:8px; overflow:hidden; }
      #sc-game .scg-slot-row { display:flex; align-items:center; gap:10px; padding:9px 12px; cursor:pointer; }
      #sc-game .scg-slot-row:hover { background:#16203a; }
      #sc-game .scg-slot-label { color:#9db8e8; font-size:12px; letter-spacing:.04em; min-width:52px; }
      #sc-game .scg-slot-val { font-weight:700; color:#f2ecff; }
      #sc-game .scg-slot-val.scg-empty { color:#5d6b87; font-weight:400; }
      #sc-game .scg-slot-arrow { margin-left:auto; color:#5d6b87; font-size:11px; }
      #sc-game .scg-cands { display:flex; flex-wrap:wrap; gap:6px; padding:4px 12px 11px; }
      #sc-game .scg-chip { border:1px solid #3d5384; border-radius:999px; background:#1c2740;
        color:#dfe7f5; padding:4px 12px; font-size:13px; cursor:pointer; }
      #sc-game .scg-chip:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scg-chip.scg-on { background:#3660d9; border-color:#6b93f2; color:#fff; font-weight:600; }
      #sc-game .scg-chip.scg-used { border-style:dashed; color:#a7b4cc; }
      #sc-game .scg-chip.scg-locked { opacity:.38; cursor:not-allowed; }
      #sc-game .scg-chip.scg-clear { border-color:#8f3a4c; color:#f2aab6; background:#241019; }
      #sc-game .scg-roster { margin-top:10px; color:#7d8aa5; font-size:12px; }
      #sc-game .scg-notice { margin-top:10px; font-size:12.5px; color:#ffd166; min-height:1.2em; background:inherit; }
      /* 화면보다 긴 판(scg-long)의 알림은 아래쪽에 붙잡아 둔다 (v1.59.0) — 보던 자리를 지키니, 안 붙잡으면 샀다는 말이 화면 아래에 숨는다 */
      #sc-game .scg-long > .scg-notice:last-child:not(:empty) { position:sticky; bottom:-14px; z-index:5; margin-bottom:-14px; padding-block:6px 14px; }
      #sc-game .scs-day { display:flex; align-items:center; gap:10px; padding:7px 10px; border-bottom:1px solid #1f2b47; }
      #sc-game .scs-crew { padding:8px 0 4px; border-bottom:1px solid #2b3d63; }
      #sc-game .scs-crew-head { display:flex; flex-wrap:wrap; align-items:baseline; gap:4px 10px; padding:0 10px 2px; }
      #sc-game .scs-crew .scs-day { border-bottom:0; padding:4px 10px; }
      #sc-game .scs-day.scs-today { background:#16203a; border-radius:8px; }
      #sc-game .scs-day.scs-past { opacity:.55; }
      #sc-game .scs-name { flex:0 0 auto; min-width:56px; color:#9db8e8; font-size:12.5px; }
      #sc-game .scs-chips { display:flex; flex-wrap:wrap; gap:6px; }
      #sc-game .scs-mark { color:#5d6b87; font-size:12px; }
      /* 요일 글과 요일별 칸 (v1.78.0) */
      #sc-game .scs-week { display:grid; grid-template-columns:repeat(auto-fit,minmax(118px,1fr)); gap:6px; padding:6px 10px 8px; }
      #sc-game .scs-wd { display:flex; gap:7px; align-items:baseline; min-width:0; padding:6px 9px; border:1px solid #2b3d63; border-radius:8px; font-size:12px; line-height:1.4; color:#a7b4cc; }
      #sc-game .sct .scs-week { padding:0 0 9px; }
      #sc-game .sct .scs-wd { font-size:13px; background:var(--sct-card); border-color:var(--sct-line); color:var(--sct-dim); }
      #sc-game .sct .scs-wd.scs-today { border-color:var(--sct-accent); }
      #sc-game .scs-wd b { flex:0 0 auto; color:#dfe7f5; }
      #sc-game .sct .scs-wd b { color:var(--sct-ink); }
      #sc-game .scs-wd span { min-width:0; overflow-wrap:anywhere; }
      #sc-game .scs-wd.scs-today { border-color:#5b8def; }
      #sc-game .scs-wd.scs-past, #sc-game .scs-dc.scs-past { opacity:.5; }
      #sc-game .scs-dc small { margin-right:5px; font-size:.85em; opacity:.7; }
      #sc-game .scs-dc.scs-open { outline:2px solid #5b8def; outline-offset:1px; opacity:1; }
      #sc-game .scs-crew .scs-open-row { margin:2px 10px 4px; padding:8px 0; border-top:1px dashed #2b3d63; align-items:flex-start; }
      #sc-game .scs-open-row .scs-mark { align-self:center; }
      #sc-game .scs-reset { border-style:dashed; color:#a7b4cc; }
      #sc-game .scs-ff { margin-top:12px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
      #sc-game .scs-confirm { border:1px solid #7a5d1e; border-radius:10px; background:#241c0b; padding:10px 12px; }
      #sc-game .scs-confirm p { margin:0 0 4px; width:100%; color:#ffd166; font-size:13px; }
      /* 상점 (v0.96) — 기본 스킨. 봇의 shop.css가 덮어쓴다 */
      #sc-game .sch-wallet { font-size:13px; color:#8fd6a8; font-weight:700; margin:2px 0 6px; }
      #sc-game .sch-tabs { display:flex; gap:4px; flex-wrap:wrap; margin-bottom:8px; }
      #sc-game .sch-tab { border:1px solid #3d5384; border-radius:999px; background:#1c2740; color:#dfe7f5;
        padding:3px 11px; font-size:12.5px; cursor:pointer; }
      #sc-game .sch-tab.sch-on { background:#3660d9; border-color:#6b93f2; color:#fff; font-weight:600; }
      #sc-game .sch-item { display:flex; gap:8px; align-items:center; padding:7px 8px;
        border-bottom:1px solid #22304f; }
      #sc-game .sch-item .sch-name { flex:1; color:#e6ebf5; font-size:13px; min-width:0; }
      #sc-game .sch-item .sch-name small { display:block; color:#7d8aa5; font-size:11px; }
      #sc-game .sch-grade { font-size:11px; border:1px solid #3d5384; border-radius:6px; padding:0 6px;
        color:#9db8e8; white-space:nowrap; }
      #sc-game .sch-price { color:#ffd166; font-size:12.5px; font-weight:700; white-space:nowrap; }
      #sc-game .sch-qty { color:#e2938f; font-size:11px; white-space:nowrap; }
      #sc-game .sch-sect { margin:10px 0 2px; font-size:11px; font-weight:600; letter-spacing:.04em; color:#7d8aa5; }
      #sc-game .sch-item.sch-staple { background:rgba(255,255,255,.025); }
      @media (max-width:620px) {
        #sc-game .sch-item.sch-stock-item { flex-wrap:wrap; gap:5px 8px; }
        #sc-game .sch-item.sch-stock-item .sch-name { flex:1 0 100%; overflow-wrap:anywhere; }
        #sc-game .sch-item.sch-stock-item .sch-name small { overflow-wrap:anywhere; }
        #sc-game .sch-item.sch-stock-item .sch-grade { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
        #sc-game .sch-item.sch-stock-item > .scb-btn { margin-left:auto; white-space:nowrap; }
      }
      #sc-game .sch-log { margin-top:8px; border-top:1px dashed #2a3a5e; padding-top:6px;
        color:#7d8aa5; font-size:11.5px; }
      #sc-game .sch-exch-qty { flex:1; min-width:0; background:#131b2e; border:1px solid #3d5384;
        border-radius:8px; color:#e6ebf5; padding:6px 10px; font-size:13px; }
      /* 의뢰판 (v1.7.9) — 기본 스킨 (상점 .sch-* 위에 얹는다). 봇의 questBoard.css가 덮어쓴다 */
      #sc-game .scq-days { color:#9db8e8; font-size:11.5px; white-space:nowrap; }
      #sc-game .scq-left { color:#7d8aa5; font-size:11px; white-space:nowrap; }
      #sc-game .scq-cap { font-size:12px; color:#8fd6a8; margin:2px 0 6px; }
      /* 커뮤니티 보드 (v0.95) — 기본 스킨. 봇의 board.css가 덮어쓴다 */
      #sc-game .scg-card.scb-wide { width:min(640px, 100%); }
      #sc-game .scg-card.scm-card { width:min(600px, 100%); }
      #sc-game .scb-toolbar { display:flex; gap:6px; margin:6px 0 8px; flex-wrap:wrap; }
      #sc-game .scb-btn { border:1px solid #3d5384; border-radius:8px; background:#1c2740; color:#dfe7f5;
        padding:5px 12px; font-size:12.5px; cursor:pointer; }
      #sc-game .scb-btn:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scb-btn:disabled { opacity:.4; cursor:wait; }
      #sc-game .scb-row { display:flex; gap:8px; align-items:baseline; padding:7px 8px; cursor:pointer;
        border-bottom:1px solid #22304f; }
      #sc-game .scb-row:hover { background:#16203a; }
      #sc-game .scb-row:focus-visible { outline:2px solid #9db8e8; outline-offset:2px; }
      #sc-game .scb-row .scb-num { color:#5d6b87; font-size:11.5px; min-width:26px; }
      #sc-game .scb-row .scb-title { flex:1; color:#e6ebf5; font-size:13px; overflow:hidden;
        text-overflow:ellipsis; white-space:nowrap; }
      #sc-game .scb-row .scb-meta { color:#7d8aa5; font-size:11.5px; white-space:nowrap; }
      @media (max-width:620px) {
        #sc-game .scb-row { flex-wrap:wrap; }
        #sc-game .scb-row .scb-title { min-width:0; }
        #sc-game .scb-row .scb-meta { flex-basis:100%; min-width:0; white-space:normal; overflow-wrap:anywhere; }
      }
      #sc-game .scb-view-title { font-size:14.5px; font-weight:700; color:#fff; margin:4px 0 2px; }
      #sc-game .scb-view-info { color:#7d8aa5; font-size:11.5px; margin-bottom:8px; }
      #sc-game .scb-body { white-space:pre-wrap; color:#dfe7f5; font-size:13px; background:#0e1526;
        border:1px solid #22304f; border-radius:10px; padding:10px 12px; margin-bottom:10px; }
      #sc-game .scb-re { border-top:1px dashed #2a3a5e; padding:6px 4px; font-size:12.5px; }
      #sc-game .scb-re .scb-re-a { color:#9db8e8; margin-right:6px; }
      #sc-game .scb-del { color:#6b7789; font-style:italic; }
      #sc-game .scb-re-x { color:#6b7789; cursor:pointer; opacity:.5; }
      #sc-game .scb-re-x:hover { color:#c98a7a; opacity:1; }
      #sc-game .scb-input, #sc-game .scb-ta { width:100%; background:#0e1526; border:1px solid #2a3a5e;
        border-radius:8px; color:#e6ebf5; padding:7px 10px; font-size:13px; margin-bottom:6px;
        font-family:inherit; }
      #sc-game .scb-ta { min-height:96px; resize:vertical; }
      #sc-game .scb-empty { text-align:center; color:#5d6b87; padding:24px 0; }
      #sc-game .scb-hot { border:1px solid #3a4f80; border-radius:10px; background:#101a30;
        padding:8px 11px; margin-bottom:8px; }
      #sc-game .scb-hot-head { color:#ffd98a; font-size:13px; font-weight:700; cursor:pointer; }
      #sc-game .scb-hot-body { white-space:pre-wrap; color:#dfe7f5; font-size:12.5px; margin-top:6px;
        border-top:1px dashed #2a3a5e; padding-top:6px; }
      #sc-game .scb-hot .scb-meta { color:#7d8aa5; font-size:11px; margin-top:4px; }
      /* 메신저 (v1.2.0) — 기본 스킨. 봇의 messenger.css가 덮어쓴다 */
      #sc-game .scm-log { max-height:52vh; overflow-y:auto; padding:6px 2px; display:flex;
        flex-direction:column; gap:6px; }
      #sc-game .scm-row { display:flex; }
      #sc-game .scm-row.scm-mine { justify-content:flex-end; }
      #sc-game .scm-bubble { max-width:78%; background:#182338; border:1px solid #2a3a5e;
        border-radius:12px 12px 12px 4px; padding:7px 11px; }
      #sc-game .scm-mine .scm-bubble { background:#24406e; border-color:#3d5c96;
        border-radius:12px 12px 4px 12px; }
      #sc-game .scm-from { color:#9db8e8; font-size:11.5px; font-weight:700; margin-bottom:2px; }
      #sc-game .scm-body { color:#e6ebf5; font-size:13px; white-space:pre-wrap; word-break:break-word; }
      #sc-game .scm-time { color:#5d6b87; font-size:10.5px; margin-top:3px; text-align:right; }
      #sc-game .scm-head { color:#e6ebf5; font-weight:700; font-size:13.5px; margin:4px 0; }
      #sc-game .scm-pick { padding:6px 10px; border:1px solid #2a3a5e; border-radius:8px;
        margin-top:6px; cursor:pointer; color:#c5d0e6; font-size:13px; }
      #sc-game .scm-pick.scm-on { background:#1d3055; border-color:#5b8def; color:#fff; }
      #sc-game .scm-input { min-height:44px; }
      #sc-game .scg-points { margin:8px 0 2px; font-size:13px; color:#8fd6a8; font-weight:600; }
      #sc-game .scg-item { display:flex; align-items:center; gap:9px; border:1px solid #2a3a5e;
        border-radius:10px; background:#0e1526; margin-top:8px; padding:9px 12px; flex-wrap:wrap; }
      #sc-game .scg-item-name { font-weight:700; color:#f2ecff; }
      #sc-game .scg-item-lv { color:#9db8e8; font-size:12px; font-variant-numeric:tabular-nums; }
      #sc-game .scg-pips { letter-spacing:2px; font-size:11px; color:#5b8def; }
      #sc-game .scg-pips .off { color:#2a3a5e; }
      #sc-game .scg-cost { margin-left:auto; color:#ffd166; font-size:12px; font-variant-numeric:tabular-nums; }
      #sc-game .scg-buy { border:1px solid #3d5384; border-radius:8px; background:#1c2740; color:#dfe7f5;
        padding:4px 12px; font-size:13px; cursor:pointer; }
      #sc-game .scg-buy:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scg-buy:disabled { opacity:.4; cursor:not-allowed; }
      #sc-game .scg-item-note { flex-basis:100%; color:#7d8aa5; font-size:11.5px; }
      #sc-game .scg-maxed { color:#8fd6a8; font-size:12px; font-weight:700; }
      #sc-game .scg-face { width:38px; height:38px; border-radius:8px; object-fit:cover;
        border:1px solid #35486e; flex:0 0 auto; }
      #sc-game .scg-chip-face { width:20px; height:20px; border-radius:50%; object-fit:cover;
        vertical-align:-5px; margin:-2px 6px -2px -4px; }
      #sc-game .scg-nav { display:flex; gap:6px; margin:2px 0 10px; }
      #sc-game .scg-nav-search { flex:1 1 auto; min-width:0; background:#0a101f; color:#e6ebf5;
        border:1px solid #35486e; border-radius:8px; padding:6px 10px; font-size:13px; }
      #sc-game .scg-nav-search:focus { border-color:#5b8def; outline:none; }
      #sc-game .scg-nav-sel { flex:0 1 46%; background:#1c2740; color:#dfe7f5; border:1px solid #3d5384;
        border-radius:8px; padding:6px 8px; font-size:13px; }
      #sc-game .scg-tabs { display:flex; gap:4px; flex-wrap:wrap; border-bottom:2px solid #24304a;
        margin:2px 0 8px; }
      #sc-game .scg-tab { border:1px solid transparent; border-bottom:none; border-radius:8px 8px 0 0;
        background:transparent; color:#a7b4cc; padding:5px 12px; font-size:13px; cursor:pointer; }
      #sc-game .scg-tab.scg-on { color:#fff; background:#3660d9; border-color:#6b93f2; font-weight:600; }
      #sc-game .scg-acts { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
      #sc-game .scg-act { border:1px solid #4a5f8e; border-radius:9px;
        background:#182240; color:#cfe0ff; padding:6px 13px; font-size:13px; cursor:pointer; }
      #sc-game .scg-act:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scg-act.scg-armed { border-color:#c8a050; background:rgba(200,160,80,.18); color:#ffe2a8; font-weight:600; }
      #sc-game .scg-act.scg-locked { opacity:.4; cursor:not-allowed; }
      /* .scg-card를 겹쳐 적지 않는다 (v1.59.0) — 봇이 준 카드 색(.scg-card)보다 세져서, 밝은 종이를 쓰는 봇의 달력이 남색 바탕에 어두운 글자로 나왔다 */
      #sc-game .scc-card { border-color:var(--scc-line-strong); border-radius:12px;
        background:var(--scc-surface); box-shadow:0 16px 42px rgba(0,0,0,.42); }
      #sc-game .scc-card > .scg-title { margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid var(--scc-line); }
      #sc-game .scc-nav { display:grid; grid-template-columns:auto minmax(0,1fr) auto auto;
        align-items:center; gap:5px; margin:0 0 10px; }
      #sc-game .scc-nav .scc-month { min-width:0; text-align:center; font-weight:700; color:#fff;
        font-size:14px; font-variant-numeric:tabular-nums; }
      #sc-game .scc-nav button { min-width:34px; min-height:31px; border:1px solid var(--scc-line-strong);
        border-radius:5px; background:#1c2740; color:var(--scc-text); padding:4px 9px; font-size:13px; cursor:pointer; }
      #sc-game .scc-nav button:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scc-grid { display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); gap:4px; }
      #sc-game .scc-wd { text-align:center; color:#9db8e8; font-size:11px; font-weight:650;
        padding:2px 0 4px; letter-spacing:.04em; }
      #sc-game .scc-wd.scc-sat { color:var(--scc-sat); }
      #sc-game .scc-wd.scc-sun { color:var(--scc-sun); }
      #sc-game .scc-day { min-height:40px; border:1px solid var(--scc-line); border-radius:4px;
        background:var(--scc-surface-soft); padding:4px 5px; cursor:pointer; font-size:12px;
        color:var(--scc-text); position:relative; }
      #sc-game .scc-day.scc-sat { background:var(--scc-sat-bg); }
      #sc-game .scc-day.scc-sun { background:var(--scc-sun-bg); }
      #sc-game .scc-day.scc-sat .scc-num { color:var(--scc-sat); }
      #sc-game .scc-day.scc-sun .scc-num { color:var(--scc-sun); }
      #sc-game .scc-day:hover { background:#16203a; border-color:var(--scc-line-strong); }
      #sc-game .scc-day.scc-blank { visibility:hidden; }
      #sc-game .scc-day.scc-today { border-color:var(--scc-focus); background:#1a2a52; font-weight:700; }
      #sc-game .scc-day.scc-sel { border-color:var(--scc-selected); box-shadow:0 0 0 1px var(--scc-selected) inset; }
      #sc-game .scc-day .scc-num { font-variant-numeric:tabular-nums; }
      #sc-game .scc-dots { display:flex; gap:2px; flex-wrap:wrap; margin-top:2px; }
      #sc-game .scc-dot { width:6px; height:6px; border-radius:50%; }
      #sc-game .scc-dot.scc-mark { background:#c8a050; }
      #sc-game .scc-dot.scc-plan { background:#5b8def; }
      #sc-game .scc-dot.scc-due { background:#e06c75; }
      #sc-game .scc-detail { margin-top:10px; border:1px solid var(--scc-line); border-radius:6px;
        background:var(--scc-surface-soft); padding:9px 10px; }
      #sc-game .scc-detail-slot { min-height:132px; max-height:220px; overflow-y:auto; margin-top:9px;
        padding-top:9px; border-top:1px solid var(--scc-line); scrollbar-gutter:stable; }
      #sc-game .scc-detail-slot .scc-detail { margin-top:0; }
      #sc-game .scc-detail-empty { min-height:38px; display:flex; align-items:center;
        padding:8px 10px; color:#7d8aa5; font-size:12px; }
      #sc-game .scc-detail-date { font-weight:700; color:#fff; font-size:13px; margin-bottom:5px; }
      #sc-game .scc-entry { display:flex; align-items:center; gap:7px; font-size:13px; padding:2px 0; }
      #sc-game .scc-entry .scc-kind { font-size:11px; color:#9db8e8; flex:0 0 auto; }
      #sc-game .scc-entry .scc-del { margin-left:auto; background:transparent; border:none; color:#8a99b5;
        cursor:pointer; font-size:13px; padding:0 4px; border-radius:6px; }
      #sc-game .scc-entry .scc-del:hover { background:#24345c; color:#f2aab6; }
      #sc-game .scc-entry-note { color:#7d8aa5; font-size:11.5px; margin-left:20px; }
      #sc-game .scc-add { display:flex; gap:6px; margin-top:7px; }
      #sc-game .scc-add input { flex:1; min-width:0; background:#0a101f; color:#e6ebf5;
        border:1px solid #35486e; border-radius:8px; padding:6px 10px; font-size:13px; }
      #sc-game .scc-add input:focus { border-color:#5b8def; outline:none; }
      #sc-game .scc-add button { border:1px solid #3d5384; border-radius:8px; background:#1c2740;
        color:#dfe7f5; padding:6px 12px; font-size:13px; cursor:pointer; }
      #sc-game .scc-add button:hover { background:#24345c; border-color:#5b8def; }
      #sc-game .scc-legend { display:flex; flex-wrap:wrap; gap:12px; margin-top:9px; padding-top:8px;
        border-top:1px solid var(--scc-line); color:#7d8aa5; font-size:11px; }
      #sc-game .scc-legend .scc-dot { display:inline-block; vertical-align:0; margin-right:4px; }
      #sc-game .scg-title .scg-x:focus-visible, #sc-game .scg-chip:focus-visible,
      #sc-game .scg-tab:focus-visible, #sc-game .scg-act:focus-visible, #sc-game .scg-buy:focus-visible,
      #sc-game .sch-tab:focus-visible, #sc-game .scb-btn:focus-visible, #sc-game .scc-nav button:focus-visible,
      #sc-game .scc-day:focus-visible, #sc-game .scc-entry .scc-del:focus-visible,
      #sc-game .scc-add button:focus-visible, #sc-game .scg-nav-search:focus-visible,
      #sc-game .scg-nav-sel:focus-visible, #sc-game .sch-exch-qty:focus-visible,
      #sc-game .scb-input:focus-visible, #sc-game .scb-ta:focus-visible,
      #sc-game .scc-add input:focus-visible { outline:2px solid #9db8e8; outline-offset:2px; }
    `;
    document.head.appendChild(style);
    // 지도 (v1.23.0) — 기본 모양은 코어(map.js)에 산다. 편집기 미리보기와 같은 그림이어야 해서 한 벌만 둔다 (.scm-* 고유 접두)
    const mapStyle = document.createElement('style');
    mapStyle.id = 'sc-game-map';
    mapStyle.textContent = mapMod.MAP_CSS;
    document.head.appendChild(mapStyle);
    // 📟 태블릿 (v1.31.0) — 지도처럼 기본 모양은 코어에 (.sct-* 고유 접두)
    document.head.appendChild(Object.assign(document.createElement('style'), { id: 'sc-game-tablet', textContent: `${tabletMod.TABLET_CSS}\n${talkMod.TALK_CSS}\n${castView.PANEL_CSS}\n${achView.APP_CSS}\n${calView.CAL_CSS}\n${paperView.showRules().join('\n')}\n${bondView.APP_CSS}\n${letterMod.PANEL_CSS}\n${gazView.PANEL_CSS}\n${arcView.ARCADE_CSS}\n${ledMod.LED_CSS}` }));
    const root = document.createElement('div');
    root.id = 'sc-game';
    root.style.display = 'none';
    // 배경막 클릭 = 닫기 (카드 안 클릭은 stopPropagation). 누르기 시작한 곳도 배경일 때만 (v1.59.0) —
    // 쓰던 글을 긁다가 카드 밖에서 손을 떼면 브라우저는 그것도 배경 클릭으로 알려, 판이 닫히고 글이 날아갔다
    let fromBackdrop = false;
    root.addEventListener('pointerdown', (ev) => { fromBackdrop = ev.target === root; });
    root.addEventListener('click', (ev) => { if (ev.target === root && fromBackdrop) closeGamePanel(); });
    document.body.appendChild(root);
  }

  // 제작자 CSS는 별도 <style>로 — 스키마가 바뀔 때마다 갈아끼운다. 상태창과 같은 scopeCss로
  // #sc-game 밖(편집기·다른 패널)을 못 건드리게 가둔다.
  function applyGameCss() {
    let el = document.getElementById('sc-game-custom');
    if (!el) { el = document.createElement('style'); el.id = 'sc-game-custom'; document.head.appendChild(el); }
    const css = gameKind === 'party' ? [schema?.party?.css, schema?.party?.nav === 'apps' && schema.map?.css, schema?.party?.nav === 'apps' && schema.messenger?.css].filter(Boolean).join('\n')   // 태블릿 안의 지도 · 톡방도 제 모양으로
      : gameKind === 'calendar' ? schema?.calendar?.css
        : gameKind === 'board' ? schema?.board?.css
          : gameKind === 'shop' ? shopMod.shopConfig(schema, shopView?.shopId ?? undefined)?.css
            : gameKind === 'msgr' ? schema?.messenger?.css
              : gameKind === 'quest' ? schema?.questBoard?.css
                : gameKind === 'map' ? schema?.map?.css : null;
    el.textContent = css ? scopeCss(String(css), '#sc-game') : '';
  }

  async function openGamePanel(kind, tabId = null) {
    await loadForCurrentChar();
    if (!session || !schema) {
      try { await Risuai.alert('SimCore 봇이 아니거나 스키마를 읽지 못했어요.'); } catch {}
      return;
    }
    buildGameSkeleton();
    gameKind = kind;
    gameNotice = null;
    gameOpenSlot = null;
    // 탭별 플로팅 버튼(v0.89)이 목적지 탭을 들고 온다 — 없으면 열 때마다 첫 탭부터.
    // 그 탭이 표시 조건(when)으로 지금 숨어 있으면 renderPartyPanel의 폴백(첫 탭)이 받는다.
    gameOpenTab = tabId;
    gameTabSearch = '';
    gameCalYm = null; gameCalMode = 'month';   // 달력은 열 때마다 오늘이 든 달부터
    gameCalSel = null; gameCalDraft = '';
    boardView = { mode: 'list', postId: null, cat: null, draft: {} };  // 보드는 열 때마다 목록·전체 칸부터
    // 상점은 열 때마다 첫 카테고리부터. 다중 상점(v1.4.0)은 버튼이 목적지 상점 id를 tab으로 들고 온다
    shopView = { shopId: kind === 'shop' ? tabId : null, cat: null, exchQty: '' };
    msgrView = { mode: 'list', roomId: null, kind: 'dm', picked: [], gname: '', draft: '', drafts: {} }; // 메신저는 방 목록부터
    questView = { tab: 'offers' };   // 의뢰판은 열 때마다 게시부터
    mapBgShown = { sheet: null, url: null, ask: null };
    mapUi = { cat: null, sel: null, sheet: null };   // 지도는 열 때마다 전체·고른 것 없이 · 지금 여기의 장부터
    scheduleView = { confirm: false, day: null };    // 주간 일정은 경고 상자 닫힌 채로
    castUi = { body: '', name: null, amount: 0, note: null };
    achUi = { ...achUi, group: null, pick: null };
    applyGameCss();
    // 편집기 패널이 같은 컨테이너에 있다 — 겹치면 안 되므로 자리를 비켜 준다
    const editorRoot = document.getElementById('sc-root');
    if (editorRoot) editorRoot.style.display = 'none';
    renderGamePanel();
    document.getElementById('sc-game').style.display = 'flex';
    gameVisible = true;
    panelVisible = true; // 컨테이너가 화면을 덮는 동안 좌표 히트테스트는 쉰다 (편집기와 같은 규약)
    await Risuai.showContainer('fullscreen');
  }

  function closeGamePanel() {
    gameVisible = false;
    panelVisible = false;
    const el = document.getElementById('sc-game');
    if (el) el.style.display = 'none';
    achQueue = []; if (achRun) achNext();
    if (arcUi.s !== session) arcStop();   // 놀이판 (v1.79.0) — 다른 채팅의 판이 남아 돌지 않게
    tieSync().catch(() => {});   // 머리 위 아이콘 (v1.68.0)
    Risuai.hideContainer();
    // 패널이 떠 있어 미뤘던 클릭 초기화를 이제 시도한다 (편집기 닫기와 같은 규약)
    if (hitState === 'pending') setTimeout(() => { initClickControls().catch(() => {}); }, 400);
  }

  /**
   * 같은 화면을 다시 그리면 보던 자리를 지킨다 (v1.59.0, 태블릿은 제 안에서) — 살 때마다 맨 위로 튀어, 같은 자리를 한 번 더 누르면 다른 물건이 사졌다.
   * 그리기 전에 부르고, 돌려준 것을 그린 뒤에 부른다
   */
  function holdPanelScroll(root) {
    const view = () => JSON.stringify([gameKind, gameOpenTab, shopView.shopId, shopView.cat, boardView.mode, boardView.postId, boardView.cat, msgrView.mode, msgrView.roomId, msgrView.kind, questView.tab]);
    const now = view(), was = root.querySelector('.scg-card'), top = was && root.dataset.view === now ? was.scrollTop : 0;
    return () => {
      root.dataset.view = view();   // 그리는 쪽이 탭 · 칸을 고쳐 잡기도 한다
      const card = root.querySelector('.scg-card');
      if (!card) return;
      card.classList.toggle('scg-long', card.scrollHeight > card.clientHeight);
      if (top && root.dataset.view === now) card.scrollTop = top;
    };
  }

  function renderGamePanel() {
    const root = document.getElementById('sc-game');
    if (!root || !session || !schema) return;
    const backToPlace = holdPanelScroll(root);
    if (gameKind === 'party') renderPartyPanel(root);
    else if (gameKind === 'calendar') renderCalendarPanel(root);
    else if (gameKind === 'board') renderBoardPanel(root);
    else if (gameKind === 'shop') renderShopPanel(root);
    else if (gameKind === 'msgr') renderMsgrPanel(root);
    else if (gameKind === 'quest') renderQuestPanel(root);
    else if (gameKind === 'map') renderMapPanel(root);
    else if (gameKind === 'schedule') renderSchedulePanel(root);
    else if (gameKind === 'stream') renderStreamPanel(root);
    else if (gameKind === 'ach') renderAchPanel(root);
    else if (gameKind === 'bond') renderBondPanel(root);
    backToPlace();
  }

  // ── 주간 일정 (v1.28.0) — 게임 패널 8호 ────────────────────────────
  // 요일 칸(enum 변수)마다 칩 · 지난 요일 잠금 · 오늘 표시. 고르기는 편성표와 같은 길(commitPanelChanges).
  // [⏩ 빨리 가기]는 설정 요일(보통 월~금)에만 — 누르면 패널 안 경고 상자(금지 #6: 패널이 떠 있으면 리수 알림창이 가려진다),
  // [건너뛰기]면 걸어 두고 다음 입력에 엔진(전송 1.6)이 정산날까지 하루씩 닫는다. 걸린 채 누르면 바로 푼다.
  function scheduleWeekdays() { return timeMod.timeConfig(schema)?.weekdays || []; }

  function renderSchedulePanel(root) {
    const cfg = scheduleMod.scheduleConfig(schema);
    if (!cfg) { root.innerHTML = ''; return; }
    const varsById = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
    const today = engine.weekdayNow(schema, session.current.vars);
    const m = scheduleMod.panelModel(cfg, varsById, session.current.vars, today, scheduleWeekdays(), !!session.current.meta?.ff);
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scs-card';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    const title = document.createElement('div');
    title.className = 'scg-title';
    title.append(Object.assign(document.createElement('span'), { textContent: m.title }));
    const x = Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기' });
    x.onclick = () => closeGamePanel();
    title.appendChild(x);
    card.appendChild(title);
    scheduleBody(card, cfg, m);
    if (gameNotice) card.appendChild(Object.assign(document.createElement('div'), { className: 'scg-notice', textContent: gameNotice }));
    root.appendChild(card);
  }

  /** 📅 본문 — 제목 아래 전부. 패널과 태블릿 앱(v1.31.0)이 같이 쓴다 */
  function scheduleBody(card, cfg, m, opts = {}) {
    // 사람별 배정 (v1.30.0) — 사람마다 이름·상태 한 줄, 담당 칩, 쉬는 날 칩
    const crew = engine.crewPanel(schema, session.current), week = engine.weekPanel(schema, session.current);
    const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
    if (week.length) {   // 요일 글 (v1.78.0) — 그날 요리와 명절을 보며 배정을 맞춘다
      const strip = make('div', 'scs-week');
      for (const d of week) {
        const cell = make('div', `scs-wd${d.today ? ' scs-today' : ''}${d.past ? ' scs-past' : ''}`);
        cell.append(make('b', '', d.day), make('span', '', d.text));
        strip.appendChild(cell);
      }
      card.appendChild(strip);
    }
    for (const c of crew) {
      const box = document.createElement('div');
      box.className = 'scs-crew';
      const head = document.createElement('div');
      head.className = 'scs-crew-head';
      if (opts.led) {   // 💡 전광판 (v1.36.0) — 이름과 숫자는 도트로, 숫자 이름은 그 위에 작게
        head.append(Object.assign(document.createElement('b'), { className: 'sct-led', textContent: c.label }));
        for (const [i, x] of [...(c.today ? [{ name: '오늘', value: c.today }] : []), ...tabletMod.statBits(c.info)].entries()) {
          const cell = Object.assign(document.createElement('span'), { className: x.value == null ? 'scs-mark' : 'sct-stat' });
          if (x.value == null) cell.textContent = x.name;
          else cell.append(Object.assign(document.createElement('small'), { textContent: x.name }), Object.assign(document.createElement('span'), { className: `sct-led sct-led-s ${c.today && !i ? 'sct-c-warn' : 'sct-c-ok'}`, textContent: x.value }));
          head.append(cell);
        }
      } else head.append(
        Object.assign(document.createElement('b'), { textContent: c.label }),
        Object.assign(document.createElement('span'), { className: 'scs-mark', textContent: [c.today ? `오늘 ${c.today}` : '', c.info].filter(Boolean).join(' · ') }));
      box.appendChild(head);
      for (const [kind, name] of [['job', '담당'], ['rest', '쉬는 날']]) {
        const cell = c[kind];
        if (!cell) continue;
        const row = document.createElement('div');
        row.className = 'scs-day';
        row.appendChild(Object.assign(document.createElement('span'), { className: 'scs-name', textContent: name }));
        const chips = document.createElement('div');
        chips.className = 'scs-chips';
        for (const opt of cell.options) {
          const chip = Object.assign(document.createElement('button'), { className: 'scg-chip' + (opt === cell.value ? ' scg-on' : ''), textContent: opt });
          chip.onclick = () => onCrewPick(c, kind, opt);
          chips.appendChild(chip);
        }
        if (kind === 'rest' && c.off.length) chips.appendChild(Object.assign(document.createElement('span'), { className: opts.led ? 'sct-led sct-led-s sct-c-dim' : 'scs-mark', textContent: c.off.join(' · ') }));
        row.appendChild(chips);
        box.appendChild(row);
      }
      if (c.week) crewWeek(box, c, week);
      card.appendChild(box);
    }
    for (const d of crew.length || cfg.crew ? [] : m.days) {
      const row = document.createElement('div');
      row.className = 'scs-day' + (d.today ? ' scs-today' : '') + (d.past ? ' scs-past' : '') + (d.settle ? ' scs-settle' : '');
      row.appendChild(Object.assign(document.createElement('span'), { className: 'scs-name', textContent: d.today ? `${d.name} · 오늘` : d.name }));
      const chips = document.createElement('div');
      chips.className = 'scs-chips';
      if (d.settle) chips.appendChild(Object.assign(document.createElement('span'), { className: 'scs-mark', textContent: '🧾 정산날' }));
      else if (!d.var) chips.appendChild(Object.assign(document.createElement('span'), { className: 'scs-mark', textContent: '—' }));
      else {
        for (const opt of d.options) {
          const chip = Object.assign(document.createElement('button'), {
            className: 'scg-chip' + (opt === d.value ? ' scg-on' : '') + (d.past ? ' scg-locked' : ''), textContent: opt,
          });
          if (d.past) { chip.disabled = true; chip.title = '이미 지난 요일이에요'; } else chip.onclick = () => onSchedulePick(d.name, opt);
          chips.appendChild(chip);
        }
      }
      row.appendChild(chips);
      card.appendChild(row);
    }
    if (m.ff) {
      const box = document.createElement('div');
      box.className = 'scs-ff';
      if (scheduleView.confirm && !m.ff.armed) {
        box.classList.add('scs-confirm');
        box.appendChild(Object.assign(document.createElement('p'), { textContent: `⏩ ${m.ff.confirm}` }));
        const go = Object.assign(document.createElement('button'), { className: 'scg-act', textContent: '건너뛰기' });
        go.onclick = () => onFastForwardClick('go');
        const no = Object.assign(document.createElement('button'), { className: 'scg-act', textContent: '취소' });
        no.onclick = () => { scheduleView.confirm = false; renderGamePanel(); };
        box.append(go, no);
      } else {
        const b = Object.assign(document.createElement('button'), {
          className: m.ff.armed ? 'scg-act scg-armed' : 'scg-act', textContent: m.ff.armed ? '⏩ 다음 입력에 정산날까지 · 누르면 취소' : `⏩ ${m.ff.label} → 정산날`,
        });
        if (!m.ff.armed && !m.ff.can) { b.disabled = true; b.title = m.ff.reason; }
        b.onclick = () => onFastForwardClick(null);
        box.appendChild(b);
        if (!m.ff.armed && !m.ff.can && m.ff.reason) box.appendChild(Object.assign(document.createElement('div'), { className: 'scg-note', textContent: m.ff.reason }));
      }
      card.appendChild(box);
    }
  }

  /** 요일별 줄 (v1.78.0) — 요일마다 그날 하는 일. 누르면 그날 고를 것이 아래에 펼쳐지고, 고른 뒤에도 펼친 채라 다른 요일로 바로 넘어간다 */
  function crewWeek(box, c, info) {
    const make = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
    const row = (name, cls = '') => { const r = make('div', `scs-day${cls}`), chips = make('div', 'scs-chips'); r.append(make('span', 'scs-name', name), chips); box.appendChild(r); return chips; };
    const days = row('요일별'), open = c.week.find((d) => scheduleView.day === `${c.id}:${d.day}`);
    for (const d of c.week) {
      const chip = make('button', `scg-chip scs-dc${d.set ? ' scg-on' : ''}${d === open ? ' scs-open' : ''}${d.past ? ' scs-past' : ''}`);
      chip.append(make('small', '', d.day), make('span', '', d.job));
      chip.title = d.past ? '지난 요일이에요 — 바꾸면 다음 주부터예요' : d.set ? '이날만 따로 정했어요' : '담당과 쉬는 날을 따라요';
      chip.onclick = () => { scheduleView.day = d === open ? null : `${c.id}:${d.day}`; gameNotice = null; renderGamePanel(); };
      days.appendChild(chip);
    }
    if (c.week.some((d) => d.set)) {
      const all = make('button', 'scg-chip scs-reset', '↺ 모두 담당대로');
      all.onclick = () => onCrewPick(c, 'clear', null);
      days.appendChild(all);
    }
    if (!open) return;
    const chips = row(`${open.day}요일`, ' scs-open-row'), note = info.find((x) => x.day === open.day)?.text;
    for (const opt of [null, ...c.job.options, c.restWord]) {
      const chip = make('button', `scg-chip${(opt == null ? !open.set : open.set && opt === open.job) ? ' scg-on' : ''}`, opt ?? '담당대로');
      chip.onclick = () => onCrewPick(c, 'day', opt, open.day);
      chips.appendChild(chip);
    }
    if (note) chips.appendChild(make('span', 'scs-mark', note));
  }

  async function onSchedulePick(day, value) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }   // v1.58.1 — 턴 중에 고르면 응답이 덮어 사라진다
    const cfg = scheduleMod.scheduleConfig(schema);
    const varsById = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
    const today = engine.weekdayNow(schema, session.current.vars);
    const r = scheduleMod.applySchedulePick(cfg, varsById, session.current.vars, day, value, today, scheduleWeekdays());
    if (r.error) { gameNotice = `⚠ ${r.error}`; renderGamePanel(); return; }
    gameNotice = `✓ ${day} — ${value}`;
    await commitPanelChanges(r.changes, '일정 변경');
  }

  async function onCrewPick(c, kind, value, day = null) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const varsById = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
    const r = scheduleMod.applyCrewPick(scheduleMod.scheduleConfig(schema), varsById, session.current.vars, c.id, kind, value, day, scheduleWeekdays());
    if (r.error) { gameNotice = `⚠ ${r.error}`; renderGamePanel(); return; }
    gameNotice = `✓ ${c.label} — ${kind === 'clear' ? '모든 요일을 담당대로' : kind === 'day' ? `${day}요일 ${value ?? '담당대로'}` : `${kind === 'rest' ? '쉬는 날 ' : ''}${value}`}`;
    await commitPanelChanges(r.changes, '배정 변경');
  }

  // step 'go' = 경고 상자의 [건너뛰기]. 걸린 채 누르면 경고 없이 바로 푼다.
  async function onFastForwardClick(step) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const armedNow = !!session.current.meta?.ff;
    // 이미 걸렸는데 [건너뛰기]가 또 오면(저장을 기다리는 동안 남은 상자를 한 번 더 누름) 풀지 않고 상자만 닫는다
    if (armedNow && step === 'go') { scheduleView.confirm = false; renderGamePanel(); return; }
    if (!armedNow && step !== 'go') { scheduleView.confirm = true; gameNotice = null; renderGamePanel(); return; }
    const r = engine.armFastForward(schema, session.current, !armedNow);
    scheduleView.confirm = false;
    if (r.blocked) { gameNotice = `⚠ ${r.blocked}`; renderGamePanel(); return; }
    const meta = { ...session.current.meta };
    if (r.armed) meta.ff = r.state.meta.ff; else delete meta.ff;
    session.current.meta = meta;
    gameNotice = r.armed ? '⏩ 다음 입력을 보내면 정산날까지 계획대로 흘러가요' : '⏩ 빨리 가기를 풀었어요';
    try { await persistCurrent(); } catch (e) { console.log('[simcore] 빨리 가기 저장 실패:', e.message); }
    await syncControls();
    renderGamePanel();
  }

  // ── 지도 (v1.23.0) — 게임 패널 7호 ────────────────────────────────
  // 그림은 코어(mapMod.renderMapHtml)가 HTML 한 벌로 만든다 — 편집기 미리보기와 같은 그림. 여기는 제목·닫기와
  // 위임 클릭(분류 단추 data-scm-cat · 장소 data-scm)만. 우리 iframe DOM이라 data-*가 산다 (상태창 새니타이저와 무관).
  // 배경 그림(map.bg)은 카드 에셋 이름 — 초상과 같은 길(resolvePortraitUrl)로 읽고, 늦게 오면 자리에 끼운다.
  // 장 여러 개 (v1.26.0): 문(data-scm-go)·띠(data-scm-sheet)를 누르면 그 장을 구경한다 — mapUi.sheet(램)만 바뀌고 상태는 안 건드린다.
  // 위치 변수가 다른 장으로 가면 따라가고(sheet가 null일 때), 구경 중이면 보던 장에 머문다.
  /** 지금 보일 장의 재료 — 패널과 태블릿 앱이 같이 쓴다 */
  function mapViewNow() {
    const view = mapMod.mapView(schema, session.current, engine.makeLookup, { sheet: mapUi.sheet });
    if (!view) return null;
    // 보던 장이 사라졌거나(번들 교체) 지금 여기의 장이 됐으면 구경을 끝낸다 — 그 뒤로는 위치를 따라간다
    if (mapUi.sheet && (view.sheet !== mapUi.sheet || !view.peek)) mapUi = { ...mapUi, sheet: null };
    // 장이 바뀌면 고른 것을 놓는다 — 열쇠(p0·z0)는 장 안에서만 뜻이 있다
    if (mapUi.shown !== view.sheet) mapUi = { ...mapUi, sel: mapUi.shown === undefined ? mapUi.sel : null, shown: view.sheet };
    if (mapUi.sel && !mapMod.detailOf(view, mapUi.sel)) mapUi.sel = null; // 정산으로 사라진 것을 고르고 있었으면 놓는다
    return view;
  }
  function renderMapPanel(root) {
    const view = mapViewNow();
    if (!view) { root.innerHTML = ''; return; }
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scm-card';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    const title = document.createElement('div');
    title.className = 'scg-title';
    title.append(Object.assign(document.createElement('span'), { textContent: `${view.icon} ${view.label}` }));
    const x = Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기', type: 'button' });
    x.onclick = () => closeGamePanel();
    title.appendChild(x);
    card.appendChild(title);
    mapBody(card, view);
    if (gameNotice) card.appendChild(Object.assign(document.createElement('div'), { className: 'scg-notice', textContent: gameNotice }));
    root.appendChild(card);
  }

  /** 지도 본문 — 제목 아래 전부. 패널과 태블릿 앱(v1.32.0, tabs[].panel: 'map')이 같이 쓴다 */
  function mapBody(card, view, opts = {}) {
    const spot = mapMod.bgPlaceOf(view, mapUi.sel);   // 🚉 고른 장소의 배경 (v1.34.0, map.placeBg) — 이름은 VN 무대의 배경 표로 찾는다
    const cacheKey = !spot && view.bg ? `${currentChaId}:${view.bg}` : null;
    const bgUrl = spot ? (mapBgShown.sheet === view.sheet ? mapBgShown.url : null) : cacheKey && portraitCache.has(cacheKey) ? portraitCache.get(cacheKey) : null;
    const body = document.createElement('div');
    // 장소 적기 (v1.26.0) — 칸의 글자는 mapUi.form에 두고(턴이 돌아 다시 그려도 안 날아가게), 지우기는 같은 단추 두 번(60초 — 리수 확인창은 패널에 가린다)
    const armedRaw = mapUi.armDel && Date.now() < mapUi.armDel.until ? mapUi.armDel.raw : null;
    body.innerHTML = mapMod.renderMapHtml(view, { ...mapUi, armDel: armedRaw }, { bgUrl, led: opts.led });
    const syncForm = (ev) => {
      const el = ev && ev.target; if (!mapUi.form || !el || !el.classList) return;
      if (el.classList.contains('scm-in-name')) mapUi.form.name = String(el.value ?? '');
      else if (el.classList.contains('scm-in-zone')) mapUi.form.zone = String(el.value ?? '');
    };
    body.addEventListener('input', syncForm);
    body.addEventListener('change', syncForm);
    const mapAct = async (name) => {
      const fromDom = (sel, fallback) => { const el = body.querySelector ? body.querySelector(sel) : null; return el && el.value != null ? String(el.value) : fallback; };
      if (name === 'add-open') { mapUi = { ...mapUi, form: { kind: 'add', name: '', zone: view.addZones[0] || '', error: '' }, armDel: null }; renderGamePanel(); return; }
      if (name === 'form-cancel') { mapUi = { ...mapUi, form: null }; renderGamePanel(); return; }
      const dt = mapMod.detailOf(view, mapUi.sel);
      if (name === 'rename-open') {
        if (!dt || !dt.own) return;
        mapUi = { ...mapUi, form: { kind: 'rename', raw: dt.raw, name: dt.title, error: '' }, armDel: null }; renderGamePanel(); return;
      }
      if (name === 'add-save' || name === 'rename-save') {
        const form = mapUi.form;
        if (!form || (form.kind === 'add') !== (name === 'add-save')) return;
        const nm = fromDom('.scm-in-name', form.name), zone = fromDom('.scm-in-zone', form.zone);
        const keep = (error) => { mapUi = { ...mapUi, form: { ...form, name: nm, zone, error } }; renderGamePanel(); };
        if (turnBusy) { keep(TURN_BUSY_MSG); return; }
        const r = form.kind === 'add' ? mapMod.addFind(schema, session.current, engine.makeLookup, { name: nm, zone, sheet: view.sheet })
          : mapMod.renameFind(schema, session.current, engine.makeLookup, { raw: form.raw, name: nm });
        if (!r.ok) { keep(r.reason); return; }
        mapUi = { ...mapUi, form: null, sel: null, armDel: null };
        gameNotice = form.kind === 'add' ? `✓ ${r.item} — 지도에 적었어요` : `✓ ${r.item} — 이름을 고쳤어요`;
        await commitPanelChanges({ [r.listId]: r.next }, form.kind === 'add' ? '지도 장소 적기' : '지도 장소 이름 고치기');
        return;
      }
      if (name === 'del') {
        if (!dt || !dt.own) return;
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        if (armedRaw !== dt.raw) { mapUi = { ...mapUi, armDel: { raw: dt.raw, until: Date.now() + 60000 }, form: null }; renderGamePanel(); return; }
        const r = mapMod.removeFind(schema, session.current, { raw: dt.raw });
        mapUi = { ...mapUi, armDel: null, sel: null };
        if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
        gameNotice = `✓ ${dt.title} — 지도에서 지웠어요`;
        await commitPanelChanges({ [r.listId]: r.next }, '지도 장소 지우기');
      }
    };
    body.addEventListener('click', (ev) => {
      const t = ev.target && ev.target.closest ? ev.target.closest('[data-scm-act],[data-scm-go],[data-scm-sheet],[data-scm-cat],[data-scm]') : null;
      if (!t) return;
      if (t.hasAttribute('data-scm-act')) return mapAct(t.getAttribute('data-scm-act'));
      if (t.hasAttribute('data-scm-go') || t.hasAttribute('data-scm-sheet')) {
        const id = t.hasAttribute('data-scm-go') ? t.getAttribute('data-scm-go') : t.getAttribute('data-scm-sheet');
        mapUi = { ...mapUi, sheet: id || null, sel: null, form: null, armDel: null };   // 장을 옮기면 열어 둔 칸·지우기 무장도 놓는다
      } else if (t.hasAttribute('data-scm-cat')) {
        const c = t.getAttribute('data-scm-cat') || null;
        mapUi = { ...mapUi, cat: mapUi.cat === c ? null : c };
      } else {
        const k = t.getAttribute('data-scm');
        mapUi = { ...mapUi, sel: mapUi.sel === k ? null : k, armDel: null, form: mapUi.form && mapUi.form.kind === 'add' ? mapUi.form : null };
      }
      renderGamePanel();
    });
    card.appendChild(body);
    if (spot) {   // 새 그림이 올 때까지 앞 그림을 둔다 — 누를 때마다 깜빡이지 않게
      const ask = (mapBgShown.ask = {});
      (async () => {
        const name = vnMod.placeBgName(schema, session.current, spot, await vnAssetIndex(), engine.makeLookup) || view.bg;
        const url = name ? await resolvePortraitUrl(name) : null;
        const surf = body.querySelector('.scm-surface');
        if (mapBgShown.ask !== ask || !surf || !surf.isConnected) return;
        mapBgShown = { sheet: view.sheet, url, ask };
        let img = surf.querySelector('.scm-bg');
        if (!url) { if (img) img.remove(); return; }
        if (!img) { img = document.createElement('img'); img.className = 'scm-bg'; img.alt = ''; surf.insertBefore(img, surf.firstChild); }
        if (img.src !== url) img.src = url;
      })().catch((e) => console.log('[simcore] 장소 배경 읽기 실패:', e.message));
    }
    if (cacheKey && !portraitCache.has(cacheKey)) {
      resolvePortraitUrl(view.bg).then((url) => {
        const surf = body.querySelector('.scm-surface');
        if (!url || !surf || !surf.isConnected) return;
        const img = document.createElement('img');
        img.className = 'scm-bg'; img.alt = ''; img.src = url;
        surf.insertBefore(img, surf.firstChild);
      }).catch(() => {});
    }
  }

  // ── 초상 (v0.57) — party.portraits의 에셋 이름을 실물 이미지로 ────────────
  // 캐릭터 additionalAssets([이름, assetId, 확장자])에서 이름을 찾아 readImage로 읽는다.
  // 환경에 따라 readImage가 없거나 막혀 있을 수 있다 (v0.54 db처럼) — 실패하면 조용히
  // 글자 폴백(이미지 없이 이름만)으로 남고, 콘솔에 한 번만 이유를 적는다.
  const portraitCache = new Map(); // `${chaId}:${에셋이름}` → blob URL | null(실패 확정)
  let portraitWarned = false;
  async function resolvePortraitUrl(assetName) {
    const key = `${currentChaId}:${assetName}`;
    if (portraitCache.has(key)) return portraitCache.get(key);
    let url = null;
    try {
      const char = await Risuai.getCharacter();
      // 이름 맞추기는 party 모듈이 한다 — 이름 안에 점이 있는 에셋(Nakano_Miku.default.avif)에서
      // 짝이 안 맞던 자리라, 규칙을 한 군데 두고 테스트로 못 박았다 (matchAssetName)
      const hit = partyMod.matchAssetName(char?.additionalAssets || [], assetName);
      if (hit && Risuai.readImage) {
        const data = await Risuai.readImage(hit[1]);
        if (data != null) {
          // 환경마다 반환형이 다를 수 있다 — Uint8Array/ArrayBuffer/데이터URL 문자열 전부 방어
          if (typeof data === 'string') url = data.startsWith('data:') ? data : null;
          else {
            const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
            if (bytes.length) url = URL.createObjectURL(new Blob([bytes]));
          }
        }
      }
    } catch (e) {
      if (!portraitWarned) { portraitWarned = true; console.log('[simcore] 초상 읽기 실패 (글자 폴백):', e.message); }
    }
    if (url == null && !portraitWarned && !Risuai.readImage) {
      portraitWarned = true; console.log('[simcore] 이 환경에는 readImage가 없어 편성 초상을 못 그립니다 — 이름만 표시');
    }
    portraitCache.set(key, url);
    return url;
  }

  // 렌더는 동기, 이미지는 나중에 도착 — 자리(img)를 만들어 두고 로드가 끝나면 채운다.
  // 리렌더로 img가 떨어져 나갔으면 isConnected가 false라 조용히 버려진다.
  function attachPortrait(img, assetName) {
    resolvePortraitUrl(assetName).then((url) => {
      if (url && img.isConnected) { img.src = url; img.style.display = ''; }
    }).catch(() => {});
  }

  // ── 📟 태블릿 (v1.31.0) — party.nav: 'apps'. 그림은 코어(tablet.js), 여기는 끼우기 · 위임 클릭 · 스크롤 자리 지키기만 ──
  function renderTablet(root, view) {
    const old = root.querySelector('.sct-view');
    const at = old ? { id: old.getAttribute('data-sct-view'), top: old.scrollTop } : null;
    const box = document.createElement('div');
    box.style.display = 'contents';
    box.innerHTML = tabletMod.renderTabletHtml(view, {
      tab: gameOpenTab, slot: gameOpenSlot, notice: gameNotice,
      tpl: (t) => { try { return renderPanelTemplate(schema, session.current, t.template); } catch (e) { return escapeText(`화면을 못 그렸어요 — ${e.message}`); } },
    });
    const mount = box.querySelector('[data-sct-mount="schedule"]');
    const cfg = mount && scheduleMod.scheduleConfig(schema);
    if (cfg) {
      const varsById = Object.fromEntries((schema.vars || []).map((v) => [v.id, v]));
      scheduleBody(mount, cfg, scheduleMod.panelModel(cfg, varsById, session.current.vars, engine.weekdayNow(schema, session.current.vars), scheduleWeekdays(), !!session.current.meta?.ff), { led: view.led });
    }
    const mapAt = box.querySelector('[data-sct-mount="map"]'), mapNow = mapAt && mapViewNow();
    if (mapNow) mapBody(mapAt, mapNow, { led: view.led });
    const talkAt = box.querySelector('[data-sct-mount="messenger"]'), settle = talkAt && talkBody(talkAt, root, view);   // 💬 톡방 (v1.41.0)
    const castAt = box.querySelector('[data-sct-mount="stream"]'), settleCast = castAt && castBody(castAt, root);   // 🔴 라이브 방송 (v1.42.0)
    const achAt = box.querySelector('[data-sct-mount="achievements"]');
    if (achAt) achBody(achAt, view.led);   // 🏅 업적 (v1.63.0)
    const bondAt = box.querySelector('[data-sct-mount="bonds"]');
    if (bondAt) bondBody(bondAt);   // 💞 관계 단계 (v1.67.0)
    const mailAt = box.querySelector('[data-sct-mount="letters"]');
    if (mailAt) mailAt.innerHTML = letterMod.boxHtml(session.current.papers?.box);   // 💌 받은 편지 (v1.73.0)
    const newsAt = box.querySelector('[data-sct-mount="gazette"]');
    if (newsAt) gazBody(newsAt);   // 📰 주간 신문 (v1.74.0)
    const playAt = box.querySelector('[data-sct-mount="arcade"]');
    if (playAt) arcBody(playAt);   // 🕹️ 놀이판 (v1.79.0) — 두던 판의 상자를 새 자리에 옮겨 끼운다
    const calAt = box.querySelector('[data-sct-mount="calendar"]'), settleCal = calAt && calBody(calAt, root);   // 📅 달력 (v1.65.0)
    box.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b) { if (ev.target === root) closeGamePanel(); return; }
      if (b.disabled) return;
      const d = (k) => b.getAttribute(`data-sct-${k}`);
      if (d('close') != null) return closeGamePanel();
      if (d('go') != null) { gameOpenTab = d('go') === tabletMod.HOME ? null : d('go'); if (!gameOpenTab) msgrView.roomId = null; gameOpenSlot = null; gameNotice = null; scheduleView.confirm = false; renderGamePanel(); return; }
      if (d('slot') != null) { gameOpenSlot = gameOpenSlot === d('slot') ? null : d('slot'); gameNotice = null; renderGamePanel(); return; }
      if (d('pick') != null) { const p = d('pick'), i = p.indexOf('|'), keep = gameOpenSlot; onPartyPick(p.slice(0, i), p.slice(i + 1), keep); return; }
      if (d('buy') != null) { onUpgradeClick(d('buy')); return; }
      if (d('act') != null) onActionButton(d('act'));
    });
    root.replaceChildren(box);
    const now = root.querySelector('.sct-view');
    if (at && now && now.getAttribute('data-sct-view') === at.id) now.scrollTop = at.top;
    if (settle) settle();
    if (settleCast) settleCast();
    if (settleCal) settleCal();
    ledMod.lightLeds(box, window).catch((e) => console.log('[simcore] 전광판 글자 실패:', e.message));   // 💡 (v1.34.0)
  }

  // ── 🕹️ 놀이판 앱 (v1.79.0) — 태블릿 안. 규칙은 코어(arcade.js), 판의 화면은 playroomview.js · playwatchview.js, 여기는 고르기 · 판 끼우기 · 결과 적기 ──
  // 판은 상자(host) 하나에 산다. 태블릿을 다시 그릴 때마다 그 상자를 새 자리에 옮겨 끼워서 두던 판이 안 끊기고, 다른 앱으로 가거나 태블릿을 닫으면 화면에서 빠져 멈춰 있는다.
  // 판은 턴과 상관없이 둘 수 있다(상태를 안 바꾼다). 끝난 판을 적는 것만 턴이 끝나기를 기다린다(금지 #24).
  function arcStop() {
    try { arcUi.view?.stop(); } catch (e) { console.log('[simcore] 놀이판 멈추기:', e.message); }
    arcUi.view = null; arcUi.host = null; arcUi.pick = null;
  }
  function arcBody(mount) {
    if (arcUi.s !== session) { arcStop(); clearTimeout(arcUi.timer); arcUi = { s: session, view: null, host: null, pick: null, note: '', rival: '', fit: '', done: null, round: 0, timer: 0, sig: '' }; }
    const v = arcMod.arcadeView(schema, session.current);
    if (!v) return;
    // 판을 벌인 뒤에 날이 넘어갔거나, 세이브를 갈아 끼웠거나, 되감았다 — 그 판은 옛 판이다. 못 적은 결과도 같이 버린다
    if (arcUi.view && arcUi.sig !== arcMod.tableSign(schema, session.current)) { arcStop(); clearTimeout(arcUi.timer); arcUi.done = null; arcUi.note = '판이 바뀌어서 하던 판을 접었어요'; }
    if (arcUi.view && arcUi.host) { mount.innerHTML = arcView.stageHtml(arcUi); mount.querySelector('[data-arc-stage]').append(arcUi.host); }
    else mount.innerHTML = arcView.appHtml(v, arcUi);
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b || b.disabled) return;
      const d = (k) => b.getAttribute(`data-arc-${k}`);
      if (d('go') != null) { const [game, mode] = d('go').split('|'); arcStart(game, mode); }
      else if (d('rival') != null) { arcUi.rival = d('rival'); renderGamePanel(); }
      else if (d('fit') != null) { arcUi.fit = d('fit'); renderGamePanel(); }
      else if (d('leave') != null) { arcStop(); arcUi.note = ''; renderGamePanel(); }
    });
  }
  /** 판 하나를 차려 연다 — mode: play 같이 하기 · stand 대타 · watch 구경 */
  function arcStart(game, mode) {
    if (!session || !schema) return;
    const t = arcMod.arcadeTable(schema, session.current, { game, mode, rival: arcUi.rival, fit: arcUi.fit }, `${session.store.p}|${arcUi.round++}`);
    if (!t) return;
    if (t.blocked) { arcUi.note = `🔒 ${t.blocked}`; renderGamePanel(); return; }
    arcStop();
    const host = document.createElement('div'), sess0 = session;
    const opt = { game, seed: t.seed, face: (name) => resolvePortraitUrl(name), tell: t.tell, again: '한 판 더', leave: '판 고르기',
      onEnd: (r) => { if (sess0 !== session) return; arcUi.done = r; arcCommit().catch((e) => console.log('[simcore] 놀이판 결과:', e.message)); },
      onAuto: (on) => { if (arcUi.host === host && arcUi.pick && arcUi.pick.mode !== 'watch') arcUi.pick.mode = on ? 'stand' : 'play'; },   // 판 도중에 대타를 켜고 껐으면 [한 판 더]도 그대로
      onAgain: () => arcStart(game, arcUi.pick?.mode || mode), onLeave: () => { arcStop(); arcUi.note = ''; renderGamePanel(); } };
    try { arcUi.view = t.kind === 'watch' ? watchView.mount(host, { ...opt, sides: t.ps }) : roomView.mount(host, { ...opt, ps: t.ps, auto: t.auto }); }
    catch (e) { console.log('[simcore] 놀이판을 못 열었어요:', e.message); arcUi.view = null; arcUi.note = `판을 못 열었어요 — ${e.message}`; renderGamePanel(); return; }
    arcUi.host = host; arcUi.pick = { game, mode }; arcUi.note = ''; arcUi.sig = arcMod.tableSign(schema, session.current);
    renderGamePanel();
  }
  /** 끝난 판을 적는다 — 답을 받는 중이면 끝난 뒤에. 결과 변수는 편성표 조작과 같은 길로 저장 · 상태창 갱신 */
  async function arcCommit() {
    const at = arcUi, r = at.done;
    clearTimeout(at.timer);
    if (!r || !session || !schema || at.s !== session) return;
    if (at.sig !== arcMod.tableSign(schema, session.current)) { at.done = null; return; }   // 기다리는 사이 날이 넘어갔다 — 옛 판의 결과는 안 적는다
    if (turnBusy) { at.note = '답을 받는 중이에요 — 끝나면 결과를 적을게요'; at.timer = setTimeout(() => { arcCommit().catch(() => {}); }, 900); if (gameVisible) renderGamePanel(); return; }
    at.done = null;
    const out = arcMod.record(schema, session.current, r);
    if (!out) return;
    at.note = Object.keys(out.changes).length ? '✓ 결과를 적었어요 — 다음 글에 실려요' : '';
    await commitPanelChanges(out.changes, '놀이판 결과');
  }

  // ── 📰 주간 신문 앱 (v1.74.0) — 태블릿 안. 그림은 코어(gazetteview.js), 여기는 호 넘기기 · 원고 받기 · 사진 끼우기 ──
  function gazBody(mount) {
    const mine = gazUi.s === session, v = gazMod.gazetteView(schema, session.current, mine ? gazUi.no : null);
    if (!v) return;
    if (!mine) gazUi = { s: session, no: null, note: '', opened: null };
    if (v.last && gazMod.markRead(session.current)) { gazUi.opened = { no: v.issue.no, t: Date.now() }; if (!turnBusy) boardSaveNow('신문 읽음'); }   // 새 호를 처음 폈다 — 턴 중에는 저장하지 않는다(톡방 읽음과 같은 까닭)
    const o = gazUi.opened, it = v.issue;
    mount.innerHTML = gazView.paperHtml(v, { busy: gazBusy, note: gazUi.note, spin: o && it && o.no === it.no ? Date.now() - o.t : null });
    for (const fig of mount.querySelectorAll('[data-gz-pic]')) resolvePortraitUrl(fig.getAttribute('data-gz-pic')).then((url) => { if (url) { fig.querySelector('img').src = url; fig.classList.add('gz-on'); } }).catch(() => { /* 사진 없이 */ });
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b || b.disabled) return;
      if (b.getAttribute('data-gz-no')) { gazUi.no = Number(b.getAttribute('data-gz-no')); renderGamePanel(); }
      else if (b.hasAttribute('data-gz-get')) gazGet();
    });
  }
  /** 원고만 따로 받는다 — 그 주 첫 답에서 못 받았을 때. 보조 호출 한 번 */
  async function gazGet() {
    if (gazBusy || !session || !schema) return;
    const sess0 = session, tell = (note) => { if (sess0 !== session) return; gazUi.note = note; if (gameVisible) renderGamePanel(); };
    if (turnBusy) { tell(TURN_BUSY_MSG); return; }
    const prompt = gazMod.askPrompt(schema, session.current);
    if (!prompt) return;
    gazBusy = true;
    let note = '';
    try {
      tell('');
      const res = await callAuxLLM(prompt, 2300);
      if (sess0 !== session || turnBusy) note = '기다리는 사이 이야기가 넘어갔어요 — 다시 눌러 주세요';
      else if (res && res.blocked) note = '이 환경은 플러그인의 직접 보조 호출이 막혀 있어 원고를 따로 받을 수 없어요';
      else if (typeof res !== 'string') note = '원고를 못 받았어요 — 보조 모델을 확인해 주세요';
      else if (gazMod.fill(schema, session.current, gazMod.parseAsk(res, engine.extractJsonObject))) await boardSaveNow('신문 원고');
      else { note = '원고를 못 알아들었어요 — 다시 눌러 주세요'; console.log('[simcore] 신문 원고 파싱 실패:', res.slice(0, 200)); }
    } catch (e) { note = `원고를 못 받았어요 — ${e.message}`; }
    finally { gazBusy = false; tell(note); }
  }

  // ── 💬 톡방 앱 (v1.41.0) — 태블릿 안. 그림은 코어(msgrapp.js), 여기는 방 고르기 · 보내기 · 글칸과 스크롤 지키기 ──
  /** 톡방을 끼우고, 화면에 붙은 뒤 할 일(글칸 · 스크롤 되돌리기)을 돌려준다. old = 다시 그리기 전 화면 */
  function talkBody(mount, old, view) {
    const cfg = msgrMod.msgrConfig(schema);
    if (!cfg) return null;
    let v = msgrMod.appView(schema, session.current);
    const id = v.rooms.some((r) => r.id === msgrView.roomId) ? msgrView.roomId : null;
    msgrView.roomId = id;
    if (id != null && v.rooms.find((r) => r.id === id).unread) {   // 열면 읽은 것. 턴 중에는 저장하지 않는다 — 직전 스냅샷을 전송 단계 상태로 덮는다
      msgrMod.markRead(session.current, id);
      v = msgrMod.appView(schema, session.current);
      if (!turnBusy) boardSaveNow('톡방 읽음');
      syncUtilButtons();
    }
    const was = old.querySelector('.sctk textarea'), log0 = old.querySelector('.sctk-log'), same = log0 && log0.getAttribute('data-sctk-log') === String(id);
    const caret = was && same && document.activeElement === was ? [was.selectionStart, was.selectionEnd] : null;
    const top = same && log0.scrollHeight - log0.scrollTop - log0.clientHeight > 60 ? log0.scrollTop : null;   // 위로 올려 읽던 중이면 그 자리
    mount.innerHTML = talkMod.renderTalkHtml(v, { room: id, draft: msgrView.drafts[id], busy: msgrBusy ? msgrBusyRoom : null, led: view.led, max: msgrMod.msgLen(cfg), apps: view.tabs });
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null, d = (k) => b && b.getAttribute(`data-sctk-${k}`);
      if (!b || b.disabled) return;
      if (d('room') != null) { msgrView.roomId = Number(d('room')); gameNotice = null; renderGamePanel(); }
      else if (d('back') != null) { msgrView.roomId = null; gameNotice = null; renderGamePanel(); }
      else if (d('send') != null) talkSend(Number(d('send')));
      else if (d('again') != null) callMsgrAux(Number(d('again')));
    });
    const ta = mount.querySelector('textarea');
    if (ta) {
      ta.oninput = () => { msgrView.drafts[id] = ta.value; };
      ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); talkSend(id); } };   // isComposing — 한글을 맺는 Enter에는 안 보낸다
    }
    return () => {
      const log = mount.querySelector('.sctk-log');
      if (log) log.scrollTop = top != null ? top : log.scrollHeight;
      if (ta && caret) { ta.focus({ preventScroll: true }); try { ta.setSelectionRange(caret[0], caret[1]); } catch { /* 글이 짧아졌다 */ } }
    };
  }

  async function talkSend(roomId) {
    if (msgrBusy || !session) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }   // 쓰던 글은 그대로 남는다
    const body = String(msgrView.drafts[roomId] || '').trim(), can = msgrMod.canSend(schema, session.current, roomId);
    if (!body) return;
    if (!can.ok) { gameNotice = `🔒 ${can.reason}`; renderGamePanel(); return; }
    if (!msgrMod.userMsg(schema, session.current, roomId, body)) return;
    msgrView.drafts[roomId] = '';
    gameNotice = null;
    await boardSaveNow('톡 보냄');
    if (can.wait) renderGamePanel(); else await callMsgrAux(roomId);   // 답할 사람이 없으면 남겨만 둔다
  }

  function renderPartyPanel(root) {
    // 액션 상태는 범례·조작줄과 같은 출처(currentActionStates) — 탭 버튼과 짝이 맞아야 한다
    const view = partyMod.partyView(schema, session.current, { actionStates: currentActionStates() });
    if (!view) { root.innerHTML = ''; return; }
    if (schema.party?.nav === 'apps') { renderTablet(root, view); return; }   // 📟 (v1.31.0)
    root.innerHTML = '';
    const card = document.createElement('div');
    // party.wide (v1.7.6) — 대장 템플릿이 넓을 때 게시판과 같은 640px
    card.className = 'scg-card' + (schema.party?.wide === true ? ' scb-wide' : '');
    card.addEventListener('click', (ev) => ev.stopPropagation());

    const title = document.createElement('div');
    title.className = 'scg-title';
    title.append(Object.assign(document.createElement('span'), { textContent: `${view.icon} ${view.label}` }));
    const x = Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기' });
    x.onclick = () => closeGamePanel();
    title.appendChild(x);
    card.appendChild(title);
    if (view.note) card.appendChild(Object.assign(document.createElement('p'), { className: 'scg-note', textContent: view.note }));

    // 탭 내비 (v0.56 탭 바 / v0.58.1 셀렉트+검색). 하나뿐이면 안 그린다.
    // 표시 방식은 제작자 몫(party.nav) — 인물 몇 명이면 탭 바, 수십 명이면 셀렉트+검색.
    const tab = view.tabs.find((t) => t.id === gameOpenTab) ?? view.tabs[0];
    // 모든 탭이 표시 조건(when, v0.59)에 걸려 숨은 경우 — 빈 카드 대신 이유를 말해 준다
    if (!tab) {
      card.appendChild(Object.assign(document.createElement('p'), { className: 'scg-note',
        textContent: '지금 표시할 탭이 없습니다 — 탭 표시 조건이 전부 거짓입니다 (예: 아직 아무도 편성되지 않음).' }));
      root.appendChild(card);
      return;
    }
    const goTab = (id) => { gameOpenTab = id; gameOpenSlot = null; gameNotice = null; renderGamePanel(); };
    if (view.tabs.length > 1 && schema.party?.nav === 'select') {
      const nav = document.createElement('div');
      nav.className = 'scg-nav';
      const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();
      const sel = document.createElement('select');
      sel.className = 'scg-nav-sel';
      const fill = () => {
        const q = norm(gameTabSearch);
        sel.replaceChildren(...view.tabs
          .filter((t) => t === tab || !q || norm(t.label).includes(q) || norm(t.id).includes(q))
          .map((t) => Object.assign(document.createElement('option'),
            { value: t.id, textContent: t.label, selected: t === tab })));
      };
      const search = Object.assign(document.createElement('input'),
        { className: 'scg-nav-search', placeholder: '🔍 탭 검색', value: gameTabSearch });
      // 타이핑마다 전체 리렌더를 하면 입력 포커스가 죽는다 — 셀렉트 옵션만 갈아끼운다
      search.oninput = () => { gameTabSearch = search.value; fill(); };
      sel.onchange = () => goTab(sel.value);
      fill();
      nav.append(search, sel);
      card.appendChild(nav);
    } else if (view.tabs.length > 1) {
      const bar = document.createElement('div');
      bar.className = 'scg-tabs';
      for (const t of view.tabs) {
        const b = Object.assign(document.createElement('button'),
          { className: 'scg-tab' + (t === tab ? ' scg-on' : ''), textContent: t.label });
        b.dataset.tab = t.id;
        b.onclick = () => goTab(t.id);
        bar.appendChild(b);
      }
      card.appendChild(bar);
    }
    if (tab.note) card.appendChild(Object.assign(document.createElement('p'), { className: 'scg-note', textContent: tab.note }));

    // 대장(臺帳) 템플릿 (v0.89) — 상태창과 같은 자리표시자 HTML을 탭 본문으로.
    // 우리 iframe DOM이라 innerHTML이 그대로 산다 (새니타이저·x-risu- 접두 문제가 처음부터 없다).
    // 렌더 실패는 이 탭만 문구로 낮춘다 — 패널 전체가 죽으면 원인 볼 곳이 사라진다.
    if (tab.template) {
      const tpl = document.createElement('div');
      tpl.className = 'scg-tpl';
      try { tpl.innerHTML = renderPanelTemplate(schema, session.current, tab.template); }
      catch (e) { tpl.textContent = `대장 템플릿 렌더 실패 — ${e.message}`; }
      card.appendChild(tpl);
    }

    for (const slot of tab.slots) {
      const box = document.createElement('div');
      box.className = 'scg-slot';
      box.dataset.slot = slot.var;
      box.dataset.val = slot.value ?? '';
      const row = document.createElement('div');
      row.className = 'scg-slot-row';
      const open = gameOpenSlot === slot.var;
      row.innerHTML = `<span class="scg-slot-label">${escapeText(slot.label)}</span>`
        + `<span class="scg-slot-val${slot.isEmpty ? ' scg-empty' : ''}">${escapeText(slot.isEmpty ? '(비어 있음)' : String(slot.value ?? '—'))}</span>`
        + `<span class="scg-slot-arrow">${open ? '▲' : '▼ 변경'}</span>`;
      if (slot.portrait) {
        // 초상 — 로드 전엔 숨겨 두고 도착하면 나타난다 (실패 시 이름만 남는 글자 폴백)
        const face = document.createElement('img');
        face.className = 'scg-face';
        face.style.display = 'none';
        row.insertBefore(face, row.firstChild);
        attachPortrait(face, slot.portrait);
      }
      row.onclick = () => { gameOpenSlot = open ? null : slot.var; gameNotice = null; renderGamePanel(); };
      box.appendChild(row);

      if (open) {
        const cands = document.createElement('div');
        cands.className = 'scg-cands';
        for (const c of slot.candidates) {
          const chip = document.createElement('button');
          chip.className = 'scg-chip'
            + (c.name === slot.value ? ' scg-on' : '')
            + (c.usedBy ? ' scg-used' : '')
            + (c.locked ? ' scg-locked' : '');
          chip.dataset.val = c.name;
          chip.textContent = c.name;
          if (c.portrait) {
            const face = document.createElement('img');
            face.className = 'scg-chip-face';
            face.style.display = 'none';
            chip.insertBefore(face, chip.firstChild);
            attachPortrait(face, c.portrait);
          }
          if (c.locked) chip.title = `아직 보유하지 않음 — ${tab.roster?.label ?? '보유 목록'}에 없어요`;
          else if (c.usedBy) {
            // 이동해 오는 원래 자리 — 딴 탭일 수도 있다 (한 인물 = 한 자리)
            const from = view.tabs.flatMap((t) => t.slots).find((s) => s.var === c.usedBy);
            chip.title = `${from?.label ?? c.usedBy}에서 이동해 와요`;
          }
          chip.onclick = () => onPartyPick(slot.var, c.name);
          cands.appendChild(chip);
        }
        if (view.empty != null && !slot.isEmpty && !slot.keep) {
          const clear = Object.assign(document.createElement('button'),
            { className: 'scg-chip scg-clear', textContent: '비우기' });
          clear.onclick = () => onPartyPick(slot.var, view.empty);
          cands.appendChild(clear);
        }
        box.appendChild(cands);
      }
      card.appendChild(box);
    }

    // 업그레이드 항목 (v0.58) — 스킬트리·시설 레벨·특성 찍기. 우리 iframe이라 클릭이 온전하다.
    if (tab.items.length) {
      if (tab.points) {
        card.appendChild(Object.assign(document.createElement('div'), {
          className: 'scg-points',
          textContent: `${tab.points.label}: ${tab.points.value}`,
        }));
      }
      for (const it of tab.items) {
        const row = document.createElement('div');
        row.className = 'scg-item';
        row.dataset.item = it.var;
        const name = Object.assign(document.createElement('span'), { className: 'scg-item-name', textContent: it.label });
        const lv = Object.assign(document.createElement('span'), {
          className: 'scg-item-lv',
          textContent: it.max != null ? `Lv ${it.level}/${it.max}` : `Lv ${it.level}`,
        });
        row.append(name, lv);
        if (it.max != null && it.max <= 10) {
          const pips = document.createElement('span');
          pips.className = 'scg-pips';
          pips.innerHTML = '●'.repeat(Math.max(0, Math.min(it.max, it.level))) + `<span class="off">${'●'.repeat(Math.max(0, it.max - it.level))}</span>`; // 음수·초과 레벨에 RangeError 나던 것 (v1.14.8)
          row.appendChild(pips);
        }
        if (it.maxed) {
          row.appendChild(Object.assign(document.createElement('span'), { className: 'scg-cost scg-maxed', textContent: 'MAX' }));
        } else {
          if (it.cost != null && it.cost > 0) {
            row.appendChild(Object.assign(document.createElement('span'), {
              className: 'scg-cost', textContent: `비용 ${it.cost}${tab.points ? ` ${tab.points.label}` : ''}`,
            }));
          }
          const buy = Object.assign(document.createElement('button'), { className: 'scg-buy', textContent: '＋ 찍기' });
          if (!it.canBuy) { buy.disabled = true; buy.title = it.reason || '지금은 찍을 수 없음'; }
          else buy.title = '레벨을 올린다 — 되돌릴 수 없음';
          buy.onclick = () => onUpgradeClick(it.var);
          row.appendChild(buy);
        }
        const noteBits = [it.note, (!it.maxed && it.locked && it.reason) ? `🔒 ${it.reason}` : null].filter(Boolean);
        if (noteBits.length) {
          row.appendChild(Object.assign(document.createElement('span'), { className: 'scg-item-note', textContent: noteBits.join(' · ') }));
        }
        card.appendChild(row);
      }
    }

    // 탭의 액션 버튼 (v0.56) — 기존 액션을 그대로 무장/해제한다. 액션이 이미 이벤트·규칙·
    // 판정으로 배선돼 있으므로(effects/check/inject) 이 칩 하나로 "출격·수복·제작"이 연결된다.
    if (tab.actions.length) {
      const acts = document.createElement('div');
      acts.className = 'scg-acts';
      for (const a of tab.actions) {
        const chip = document.createElement('button');
        chip.className = 'scg-act' + (a.armed ? ' scg-armed' : '') + (a.disabled ? ' scg-locked' : '');
        chip.dataset.act = a.id;
        chip.textContent = `${a.label}${a.armed ? ' ●' : ''}`;
        if (a.disabled) chip.title = a.reason || '지금은 쓸 수 없음';
        else chip.title = a.armed ? '눌러서 해제 — 전송하면 반영' : '눌러서 준비 — 다음 메시지에 반영';
        chip.onclick = () => onActionButton(a.id); // 범례·조작줄과 같은 토글 경로 (syncControls가 패널도 다시 그린다)
        acts.appendChild(chip);
      }
      card.appendChild(acts);
    }

    if (tab.roster) {
      card.appendChild(Object.assign(document.createElement('div'), {
        className: 'scg-roster',
        textContent: `${tab.roster.label}: ${tab.roster.items.length ? tab.roster.items.join(', ') : '(없음)'}`,
      }));
    }
    const notice = Object.assign(document.createElement('div'), { className: 'scg-notice' });
    notice.textContent = gameNotice ?? '';
    card.appendChild(notice);
    root.appendChild(card);
  }

  // 게임 패널이 변수를 고친 뒤 항상 같이 해야 하는 것들 — 스냅샷 저장 + CBS 미러
  // (편집기 commitVars와 같은 규약). 실패해도 화면은 갱신한다.
  // ── 달력 패널 (v0.61) — 월 그리드 + 기한·기념일 마킹 + 날짜 클릭 일정 등록 ──────
  // 일정 = calendar.list(평범한 list 변수) 항목 + `@기한` 규약. 새 저장소 없음 —
  // 그래서 expire 자동 정리·AI의 @+N 등록·has() 조건식이 전부 기존 기계로 돈다.
  /** 새 달력 (v1.65.0) — 태블릿 앱과 따로 뜨는 패널이 같이 쓴다. 화면에 붙은 뒤 할 일(글칸 되살리기)을 돌려준다 */
  function calBody(mount, old) {
    const v = calendarMod.calView(schema, session.current, { ym: gameCalYm, dom: gameCalSel });
    if (!v) return null;
    const was = old && old.querySelector('.scy-in'), caret = was && document.activeElement === was ? [was.selectionStart, was.selectionEnd] : null, m = v.month;
    mount.innerHTML = calView.calHtml({ ...v, draft: gameCalDraft }, gameCalMode === 'year' ? calendarMod.yearView(schema, session.current) : null);
    const add = () => { const inp = mount.querySelector('.scy-in'); if (inp && inp.value.trim()) onPlanAdd(m.year, m.month, v.sel.dom, inp.value); };
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null, d = (k) => b && b.getAttribute(`data-scy-${k}`);
      if (!b) return;
      if (d('add') != null) return add();
      if (d('del') != null) return void onPlanRemove(d('del'));
      if (d('pick') != null) return void onDayPick(Number(d('pick')), { year: m.year, month: m.month, dom: v.sel.dom });
      if (d('ym') != null) { const [y, mo] = d('ym').split(',').map(Number); gameCalYm = { year: y, month: mo }; gameCalSel = null; gameCalMode = 'month'; }
      else if (d('now') != null) { gameCalYm = null; gameCalSel = null; }
      else if (d('mode') != null) gameCalMode = d('mode');
      else if (d('day') != null) gameCalSel = Number(d('day'));
      else return;
      gameCalDraft = ''; gameNotice = null; renderGamePanel();
    });
    const inp = mount.querySelector('.scy-in');
    if (inp) { inp.oninput = () => { gameCalDraft = inp.value; }; inp.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }; }
    return () => { if (inp && caret) { inp.focus({ preventScroll: true }); try { inp.setSelectionRange(caret[0], caret[1]); } catch { /* 글이 짧아졌다 */ } } };
  }
  /** 고른 날을 변수에 적는다 — 내 생일처럼 (calendar.picks) */
  async function onDayPick(i, at) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = calendarMod.pickDay(schema, session.current, i, at);
    if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
    gameNotice = r.off ? `✓ ${r.label} 지움` : `✓ ${r.label} — ${at.month}월 ${at.dom}일로 정했어요`;
    await commitPanelChanges({ [r.id]: r.value }, '날 정하기');
  }

  function renderCalendarPanel(root) {
    if (calendarMod.richCalendar(schema)) {   // 새 칸을 쓴 달력 (v1.65.0) — 태블릿이 아닌 봇
      const card = document.createElement('div'), title = document.createElement('div'), body = document.createElement('div'), c = schema.calendar;
      card.className = 'scg-card scb-wide'; title.className = 'scg-title';
      card.addEventListener('click', (ev) => ev.stopPropagation());
      title.append(Object.assign(document.createElement('span'), { textContent: `${c.icon ?? '📅'} ${c.label ?? '달력'}` }), Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기', onclick: () => closeGamePanel() }));
      card.append(title);
      if (c.note) card.append(Object.assign(document.createElement('p'), { className: 'scg-note', textContent: c.note }));
      if (gameNotice) card.append(Object.assign(document.createElement('div'), { className: 'scg-notice', textContent: gameNotice }));
      card.append(body);
      const settle = calBody(body, root);
      root.replaceChildren(card);
      if (settle) settle();
      return;
    }
    const view = calendarMod.monthView(schema, session.current, gameCalYm ?? {});
    if (!view) { root.innerHTML = ''; return; }
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scc-card';
    card.addEventListener('click', (ev) => ev.stopPropagation());

    const c = schema.calendar || {};
    const title = document.createElement('div');
    title.className = 'scg-title';
    title.append(Object.assign(document.createElement('span'), { textContent: `${c.icon ?? '📅'} ${c.label ?? '달력'}` }));
    const x = Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기' });
    x.onclick = () => closeGamePanel();
    title.appendChild(x);
    card.appendChild(title);
    if (c.note) card.appendChild(Object.assign(document.createElement('p'), { className: 'scg-note', textContent: c.note }));

    // 달 내비 — [오늘]은 오늘이 든 달로 복귀 (gameCalYm=null이 그 뜻)
    const nav = document.createElement('div');
    nav.className = 'scc-nav';
    const goYm = (ym) => { gameCalYm = ym; gameCalSel = null; gameCalDraft = ''; gameNotice = null; renderGamePanel(); };
    const prev = Object.assign(document.createElement('button'), { textContent: '◀' });
    prev.onclick = () => goYm(view.prev);
    const next = Object.assign(document.createElement('button'), { textContent: '▶' });
    next.onclick = () => goYm(view.next);
    const todayBtn = Object.assign(document.createElement('button'), { textContent: '오늘' });
    todayBtn.onclick = () => goYm(null);
    nav.append(prev,
      Object.assign(document.createElement('div'), { className: 'scc-month', textContent: view.label }),
      next, todayBtn);
    card.appendChild(nav);

    // 그리드 — 요일 헤더 + 항상 42칸(6주) 날짜 영역 (점 = 그 날의 마크, 최대 4개)
    const grid = document.createElement('div');
    grid.className = 'scc-grid';
    const blankCell = () => {
      const blank = Object.assign(document.createElement('div'), { className: 'scc-day scc-blank' });
      blank.setAttribute('aria-hidden', 'true');
      return blank;
    };
    view.weekdays.forEach((wd, weekday) => {
      grid.appendChild(Object.assign(document.createElement('div'), {
        className: `scc-wd${weekday === 5 ? ' scc-sat' : weekday === 6 ? ' scc-sun' : ''}`,
        textContent: wd,
      }));
    });
    for (let i = 0; i < view.lead; i++) {
      grid.appendChild(blankCell());
    }
    for (const cell of view.cells) {
      const el = document.createElement('div');
      el.className = 'scc-day'
        + (cell.weekday === 5 ? ' scc-sat' : cell.weekday === 6 ? ' scc-sun' : '')
        + (cell.today ? ' scc-today' : '') + (gameCalSel === cell.dom ? ' scc-sel' : '');
      el.appendChild(Object.assign(document.createElement('div'), { className: 'scc-num', textContent: String(cell.dom) }));
      if (cell.marks.length) {
        const dots = document.createElement('div');
        dots.className = 'scc-dots';
        for (const mk of cell.marks.slice(0, 4)) {
          dots.appendChild(Object.assign(document.createElement('span'), { className: `scc-dot scc-${mk.kind}` }));
        }
        el.appendChild(dots);
      }
      el.onclick = () => { gameCalSel = gameCalSel === cell.dom ? null : cell.dom; gameCalDraft = ''; gameNotice = null; renderGamePanel(); };
      grid.appendChild(el);
    }
    const trailing = Math.max(0, 42 - (view.lead + view.cells.length));
    for (let i = 0; i < trailing; i++) grid.appendChild(blankCell());
    card.appendChild(grid);

    const legend = document.createElement('div');
    legend.className = 'scc-legend';
    legend.innerHTML = '<span><span class="scc-dot scc-mark"></span>기념일</span>'
      + (view.canRegister ? '<span><span class="scc-dot scc-plan"></span>일정</span>' : '')
      + '<span><span class="scc-dot scc-due"></span>기한</span>';
    card.appendChild(legend);

    // 선택한 날 상세 — 항상 공간을 예약해 월 이동·날짜 선택 때 팝업 높이를 안정화한다
    const detailSlot = document.createElement('div');
    detailSlot.className = 'scc-detail-slot';
    detailSlot.setAttribute('aria-live', 'polite');
    const sel = view.cells.find((cl) => cl.dom === gameCalSel);
    if (sel) {
      const box = document.createElement('div');
      box.className = 'scc-detail';
      box.appendChild(Object.assign(document.createElement('div'), {
        className: 'scc-detail-date',
        textContent: `${view.month}월 ${sel.dom}일 (${view.weekdays[sel.weekday]})${sel.today ? ' — 오늘' : ''}`,
      }));
      if (!sel.marks.length) {
        box.appendChild(Object.assign(document.createElement('div'), {
          className: 'scc-entry-note', textContent: '이 날에는 아무것도 없어요.' }));
      }
      const KIND = { mark: '📌', plan: '📝', due: '⏳' };
      for (const mk of sel.marks) {
        const row = document.createElement('div');
        row.className = 'scc-entry';
        row.appendChild(Object.assign(document.createElement('span'), { className: 'scc-kind', textContent: KIND[mk.kind] ?? '' }));
        row.appendChild(Object.assign(document.createElement('span'), {
          textContent: mk.label + (mk.from ? ` (${mk.from})` : '') }));
        if (mk.kind === 'plan' && !mk.held) {
          const del = Object.assign(document.createElement('button'), { className: 'scc-del', textContent: '✕', title: '일정 삭제' });
          del.onclick = () => onPlanRemove(mk.item);
          row.appendChild(del);
        }
        box.appendChild(row);
        const note = mk.held ? `취소는 ${mk.held}에서 해요` : mk.note;   // 맡은 의뢰 — 벌점과 알림은 의뢰판의 취소가 한다 (v1.59.0)
        if (note) box.appendChild(Object.assign(document.createElement('div'), { className: 'scc-entry-note', textContent: note }));
      }
      if (view.canRegister) {
        const add = document.createElement('div');
        add.className = 'scc-add';
        const inp = Object.assign(document.createElement('input'), {
          placeholder: `${view.listLabel}에 등록 — 예: 영화 약속`, maxLength: 60, value: gameCalDraft });
        inp.oninput = () => { gameCalDraft = inp.value; };
        const btn = Object.assign(document.createElement('button'), { textContent: '등록' });
        const submit = () => onPlanAdd(view.year, view.month, sel.dom, inp.value);
        btn.onclick = submit;
        inp.onkeydown = (ev) => { if (ev.key === 'Enter') submit(); };
        add.append(inp, btn);
        box.appendChild(add);
      }
      detailSlot.appendChild(box);
    } else {
      const empty = Object.assign(document.createElement('div'), {
        className: 'scc-detail scc-detail-empty',
        textContent: '날짜를 선택하면 일정과 기념일을 확인할 수 있어요.',
      });
      empty.setAttribute('aria-hidden', 'true');
      detailSlot.appendChild(empty);
    }
    card.appendChild(detailSlot);

    if (gameNotice) card.appendChild(Object.assign(document.createElement('div'), { className: 'scg-notice', textContent: gameNotice }));
    root.appendChild(card);
  }

  const currentListOf = (listId) =>
    session.current.vars[listId] ?? (schema.vars.find((v) => v.id === listId)?.init ?? []);

  async function onPlanAdd(year, month, dom, label) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = calendarMod.addPlan(schema, session.current, { year, month, dom, label });
    if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
    const next = [...currentListOf(r.listId), r.item];
    gameCalDraft = '';
    gameNotice = `✓ ${calendarMod.planLabel(r.item)} — ${month}월 ${dom}일 등록`;
    await commitPanelChanges({ [r.listId]: next }, '일정 등록');
  }

  async function onPlanRemove(item) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = calendarMod.removePlan(schema, session.current, item);
    if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
    // filter가 아니라 한 개만 — 같은 이름 일정이 여럿이어도 누른 것 하나만 지운다
    const next = [...currentListOf(r.listId)];
    const idx = next.indexOf(r.item);
    if (idx >= 0) next.splice(idx, 1);
    gameNotice = `✓ ${calendarMod.planLabel(r.item)} 삭제`;
    await commitPanelChanges({ [r.listId]: next }, '일정 삭제');
  }

  async function commitPanelChanges(changes, what) {
    engine.noteHands(schema, session.current, Object.fromEntries(Object.keys(changes).map((id) => [id, session.current.vars[id]])));   // 올리기 · 일정 · 의뢰 — 보조에게 이미 센 변화라고 알려 준다 (v1.59.0). 그 장면을 읽고 돈을 또 뺄 수 있었다
    Object.assign(session.current.vars, changes);
    const feats = achEarn();   // 업적 (v1.63.0) — 저장하기 전에
    const notes = gameVisible && !turnBusy && session.current.papers ? paperMod.takePapers(schema, session.current) : null;   // 결과 종이 (v1.64.0)
    try {
      await persistCurrent();
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      await mirrorVars(chaIdx, chatIdx);
    } catch (e) { console.log(`[simcore] ${what} 저장 실패:`, e.message); }
    console.log(`[simcore] ${what}:`, JSON.stringify(changes));
    // 채팅 속 상태창도 제자리 갱신 (v0.85.4) — 안 되는 환경(mainDom 거부 등)이면
    // 공지줄에 "다음 메시지에서 갱신"을 붙여 헛갈리지 않게 한다
    const refreshed = await refreshStatusDom();
    if (!refreshed && gameNotice && gameNotice.startsWith('✓')) {
      gameNotice += ' · 채팅 속 상태창은 다음 메시지에서 갱신돼요';
    }
    renderGamePanel();
    if (notes || feats) paperToast(notes, feats).catch((e) => console.log('[simcore] 결과 종이:', e.message));
    if (feats) achKeep();
    await updateControlStrip();
    if (panelBuilt) renderPanel();
  }

  // ── 🔴 라이브 방송 (v1.42.0) — 채팅 갱신 · 보내기. 규칙은 stream.js, 그림은 streamview.js ──
  /** 우상단 단추 · 메시지 안 [보내기] — 태블릿에 방송 앱이 있으면 그 앱으로, 없으면 판 하나로 */
  async function castOpen() {
    const tab = schema?.party?.nav === 'apps' ? partyMod.partyTabs(schema).find((t) => t.panel === 'stream') : null;
    await openGamePanel(tab ? 'party' : 'stream', tab ? tab.id : null);
  }

  /** 화면에 떠 있는 마지막 라이브 글의 채팅만 갈아 끼운다 — 글을 다시 그리면 읽던 자리를 잃는다. note = 채팅 아래 한 줄, just = 방금 보낸 줄 */
  async function castPaint(note = '', just = null) {
    const s = session?.current?.stream;
    if (!s || !s.live || hitState !== 'on' || !hitDoc) return;
    const used = [];
    try {
      const top = (await vnFrames(used)).reduce((a, b) => (!a || b.n > a.n ? b : a), null);
      if (!top || !/sim-vn-live/.test(top.cls)) return;
      const [list, line] = await Promise.all(['sim-cast-list', 'sim-cast-note'].map((c) => vnPart(top.el, c, used)));
      const mem = vnMem(), at = mem.at.get(top.n)?.i ?? 0, pages = Math.max(1, mem.pages.get(top.n)?.length ?? 1);
      const html = castClasses(castView.castList(s.chat, { from: s.live.from, more: castView.moreOf(s.live), pages, at, drip: castDrip?.s === session ? castDrip : null, just, fx: streamMod.streamConfig(schema)?.fx }));
      if (list) { if (typeof list.setInnerHTML === 'function') await list.setInnerHTML(html); else list.innerHTML = html; }
      if (line) await line.setTextContent(note);
      if (s.show) for (const c of s.chat) if (c.a > 0 && c.i >= s.live.from && c.b) for (const [k, t] of [['tw', c.w], ['tb', c.b]]) for (const el of await vnList(top.el, `.x-risu-cfx-${k}-${c.i},.cfx-${k}-${c.i}`, used)) await el.setTextContent(t);   // 늦게 온 후원자의 이름과 말 (v1.62.0)
      await vnSetClass(top.el, 'sim-cast-busy', castBusy);
    } catch (e) { console.log('[simcore] 방송 채팅 제자리 갱신 실패:', e.message); }
    finally { vnFree(used); }
  }

  /** 채팅만 더 받는다 — 본문은 안 바뀐다. 보조 호출 한 번 */
  async function castMore() {
    if (castBusy || !session || !schema) return;
    const tell = async (note) => { castUi.note = note || null; if (gameVisible) renderGamePanel(); await castPaint(note || ''); };
    if (turnBusy) { await tell(TURN_BUSY_MSG); return; }
    const sess0 = session, prompt = streamMod.refreshPrompt(schema, session.current, { narrative: await boardNarrative() });
    if (!prompt || castBusy) return;
    castBusy = true;
    let note = '';
    try {
      await tell('채팅을 받는 중…');
      const res = await callAuxLLM(prompt, 900);
      if (sess0 !== session || turnBusy) { note = '기다리는 사이 이야기가 넘어가서 받은 채팅을 버렸어요'; return; }
      if (res && res.blocked) note = '이 환경은 플러그인의 직접 보조 호출이 막혀 있어 채팅을 더 받을 수 없어요';
      else if (typeof res !== 'string') note = '채팅을 못 받았어요 — 보조 모델을 확인해 주세요';
      else {
        const list = streamMod.parseRefresh(res, engine.extractJsonObject);
        const s = session.current.stream, first = s?.seq;
        if (list && streamMod.applyMore(schema, session.current, list)) {
          // 2초에 하나씩 — 앞서 받은 것이 아직 다 안 나왔으면 그 뒤에 이어 붙는다
          if (castDrip?.s !== session || castDrip.from + (Date.now() - castDrip.t) / castView.DRIP >= first) castDrip = { s: session, from: first, t: Date.now() };
          await boardSaveNow('방송 채팅');
        }
        else { note = '채팅을 못 알아들었어요 — 다시 눌러 주세요'; console.log('[simcore] 방송 채팅 파싱 실패:', res.slice(0, 200)); }
      }
    } catch (e) { note = `채팅을 못 받았어요 — ${e.message}`; }
    finally { castBusy = false; if (sess0 === session) await tell(note); }
  }

  /** 채팅 · 후원을 보낸다 — 돈은 이때 한 번 빠지고, 다음 전송에 실린다 */
  async function castSend() {
    if (!session || castSending) return;
    if (turnBusy) { castUi.note = TURN_BUSY_MSG; renderGamePanel(); return; }   // 쓰던 글은 그대로 남는다
    castSending = true;
    try {
      const r = engine.castSend(schema, session.current, { name: castUi.name, body: castUi.body, amount: castUi.amount });
      if (!r.ok) { castUi.note = r.why; renderGamePanel(); return; }
      session.current = r.state;
      Object.assign(castUi, { body: '', amount: 0, note: null });
      await commitPanelChanges({}, '방송 채팅');
      await castPaint('', session.current.stream?.chat.at(-1)?.i ?? null);
    } finally { castSending = false; }
  }

  /** 보내는 판을 끼우고, 붙은 뒤 할 일(글칸 · 스크롤)을 돌려준다 */
  function castBody(mount, old) {
    const v = streamMod.panelView(schema, session.current);
    if (!v) return null;
    const was = document.activeElement, key = old.contains(was) ? was.getAttribute('data-scair') : null, caret = key ? [was.selectionStart, was.selectionEnd] : null;
    if (castUi.amount && !v.give?.amounts.some((a) => a.n === castUi.amount && a.ok)) castUi.amount = 0;
    mount.innerHTML = castView.renderPanelHtml(v, { ...castUi, busy: castBusy, fresh: Date.now() - (castUi.bill || 0) < 6000 });
    mount.addEventListener('click', (ev) => {
      const b = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!b || b.disabled) return;
      if (b.hasAttribute('data-scair-amt')) { castUi.amount = Number(b.getAttribute('data-scair-amt')) || 0; castUi.note = null; renderGamePanel(); }
      else if (b.hasAttribute('data-scair-send')) castSend();
      else if (b.hasAttribute('data-scair-more')) castMore();
    });
    for (const el of mount.querySelectorAll('input')) {
      const k = el.getAttribute('data-scair');
      el.oninput = () => { castUi[k] = el.value; };
      el.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); castSend(); } };
    }
    return () => {
      const log = mount.querySelector('.scair-log'), el = key && mount.querySelector(`[data-scair="${key}"]`);
      if (log) log.scrollTop = log.scrollHeight;
      if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(caret[0], caret[1]); } catch { /* 글이 짧아졌다 */ } }
    };
  }

  function renderStreamPanel(root) {
    const card = document.createElement('div'), title = document.createElement('div'), body = document.createElement('div');
    card.className = 'scg-card scb-wide'; title.className = 'scg-title';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    title.append(Object.assign(document.createElement('span'), { textContent: '📡 라이브 방송' }), Object.assign(document.createElement('button'), { className: 'scg-x', textContent: '✕', title: '닫기', onclick: () => closeGamePanel() }));
    card.append(title, body);
    const settle = castBody(body, root);
    root.replaceChildren(card);
    if (settle) settle();
  }

  // ── 커뮤니티 보드 패널 (v0.95) — 게임 패널 3호 ─────────────────
  // 목록/읽기/쓰기 3면. 글쓰기·댓글·새로고침은 **채팅 없는 전용 보조 호출**로 보드만 갱신한다.
  // 규약: turnBusy 중엔 호출 안 함 (턴 파이프라인의 보조 호출과 경합 금지). 적용 후에는
  // out:lastOutIndex 스냅샷을 덮어써 리롤과 정합 유지 (manualSet·commitPanelChanges와 같은 규약).
  async function boardSaveNow(what) {
    try { await persistCurrent(); }
    catch (e) { console.log(`[simcore] ${what} 저장 실패:`, e.message); }
  }

  async function boardNarrative() {
    // 인터랙션 보조에게 줄 이야기 맥락 — 최근 메시지 몇 개 (마커 제거)
    try {
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      const msgs = (await Risuai.getChatFromIndex(chaIdx, chatIdx))?.message ?? [];
      return msgs.slice(-4).map((m) => engine.dropThoughts(stripMarkers(String(m.data || ''))).trim())
        .filter(Boolean).join('\n---\n').slice(-2400);
    } catch { return ''; }
  }

  async function callBoardAux(kind, payload = {}) {
    if (!session || !schema || boardBusy) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    boardBusy = true;
    gameNotice = '⏳ 게시판 사용자들이 반응하는 중…';
    renderGamePanel();
    try {
      const sess0 = session;
      const prompt = boardMod.interactionPrompt(schema, session.current, kind,
        { ...payload, narrative: await boardNarrative() });
      // [새 소식]은 자율형이면 새 글 4~5개를 통째로 받는다 — 800으론 잘린다 (v1.1.0)
      const res = await callAuxLLM(prompt, kind === 'refresh' ? 1600 : 800);
      if (sess0 !== session || turnBusy) { gameNotice = '⚠ 기다리는 사이 턴이 시작됐거나 채팅이 바뀌어 결과를 버렸어요'; return; } // (v1.14.10)
      if (res && res.blocked) {
        gameNotice = '⚠ 이 환경은 플러그인의 직접 보조 호출이 차단돼 있어요 — 보드 실시간 반응은 쓸 수 없고, 턴 갱신만 돌아요';
      } else if (typeof res === 'string') {
        const delta = boardMod.parseInteraction(res, engine.extractJsonObject);
        if (delta) {
          const r = boardMod.applyDelta(schema, session.current, delta, { rng: makeUnstableRng(Math.random), asked: true });
          if (payload.echo) boardMod.userEcho(schema, session.current, kind, payload, payload.echo);   // 달린 반응까지 흔적에 얹는다
          await boardSaveNow('보드 갱신');
          gameNotice = kind === 'refresh'
            ? `✓ 새 소식 — 새 글 ${r.added}건, 댓글 ${r.replied}건`
            : (r.added || r.replied) ? `✓ 반응이 달렸어요 — 새 글 ${r.added} · 댓글 ${r.replied}` : '조용하네요 — 아직 반응이 없어요';
        } else {
          gameNotice = '⚠ 응답을 알아듣지 못했어요 — 다시 시도해 보세요';
          console.log('[simcore] 보드 인터랙션 파싱 실패:', res.slice(0, 200));
        }
      } else {
        gameNotice = '⚠ 보조 모델 호출 실패 — 콘솔을 확인하세요';
      }
    } catch (e) {
      gameNotice = `⚠ 보드 갱신 실패: ${e.message}`;
    } finally {
      boardBusy = false;
      renderGamePanel();
    }
  }

  function renderBoardPanel(root) {
    const cfg = boardMod.boardConfig(schema);
    if (!cfg) { root.innerHTML = ''; return; }
    const board = boardMod.ensureBoard(session.current);
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scb-wide';
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const btn = (label, onClick, disabled = false) => {
      const b = el('button', 'scb-btn', label);
      b.type = 'button';
      b.disabled = disabled || boardBusy;
      b.onclick = onClick;
      return b;
    };

    // 제목줄 + 닫기 (다른 패널과 같은 규약)
    const title = el('div', 'scg-title', `${cfg.icon} ${cfg.label}`);
    const x = el('button', 'scg-x', '✕');
    x.type = 'button';
    x.onclick = closeGamePanel;
    title.appendChild(x);
    card.appendChild(title);
    const draft = boardView.draft ||= {};   // 쓰던 것 — 턴이 끝나며 판을 다시 그려도 남는다 (v1.58.1)

    if (boardView.mode === 'write') {
      // ── 글쓰기 ──
      card.appendChild(el('div', 'scg-note', '새 글을 쓰면 등록 즉시 실리고, 다른 사용자들의 반응이 이어서 달립니다 (채팅 턴 소모 없음).'));
      const ti = el('input', 'scb-input'); ti.placeholder = '제목';
      ti.maxLength = boardMod.CAPS.TITLE;
      const ai = el('input', 'scb-input'); ai.placeholder = '닉네임 (비우면 익명)';
      ai.maxLength = boardMod.CAPS.AUTHOR;
      const ta = el('textarea', 'scb-ta'); ta.placeholder = '내용';
      ta.maxLength = boardMod.CAPS.BODY;
      let ci = null;
      if (cfg.categories) {
        ci = el('select', 'scb-input');
        for (const c of cfg.categories) {
          const o = el('option', null, c); o.value = c;
          // 지금 보던 칸을 기본으로 (모집 탭에서 글쓰기 → 모집 글)
          if (c === (draft.cat ?? boardView.cat ?? cfg.categories[0])) o.selected = true;
          ci.appendChild(o);
        }
        ci.onchange = () => { draft.cat = ci.value; };
        card.appendChild(ci);
      }
      // 빈 칸 안내 (v1.7.13 개조본 이식) — 공지 한 줄 대신 칸 바로 아래에, 포커스도 옮긴다
      const titleError = el('div', 'scg-notice');
      const bodyError = el('div', 'scg-notice');
      titleError.id = 'scb-write-title-error'; bodyError.id = 'scb-write-body-error';
      titleError.hidden = true; bodyError.hidden = true;
      titleError.setAttribute('role', 'status'); bodyError.setAttribute('role', 'status');
      ti.setAttribute('aria-describedby', titleError.id);
      ta.setAttribute('aria-describedby', bodyError.id);
      ti.value = draft.title || ''; ai.value = draft.author || ''; ta.value = draft.body || '';
      ti.oninput = () => { draft.title = ti.value; if (ti.value.trim()) { titleError.hidden = true; ti.removeAttribute('aria-invalid'); } };
      ai.oninput = () => { draft.author = ai.value; };
      ta.oninput = () => { draft.body = ta.value; if (ta.value.trim()) { bodyError.hidden = true; ta.removeAttribute('aria-invalid'); } };
      card.appendChild(ti); card.appendChild(titleError); card.appendChild(ai);
      card.appendChild(ta); card.appendChild(bodyError);
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('등록', async () => {
        if (!ti.value.trim() || !ta.value.trim()) {
          titleError.textContent = '제목을 입력해 주세요.';
          bodyError.textContent = '내용을 입력해 주세요.';
          titleError.hidden = !!ti.value.trim(); bodyError.hidden = !!ta.value.trim();
          ti.setAttribute('aria-invalid', String(!ti.value.trim()));
          ta.setAttribute('aria-invalid', String(!ta.value.trim()));
          (!ti.value.trim() ? ti : ta).focus();
          return;
        }
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        const cat = ci ? ci.value : undefined, mine = { title: ti.value, author: ai.value, body: ta.value, cat };
        mine.postId = boardMod.applyUserPost(schema, session.current, mine);
        // 다음 전송에 실릴 흔적은 글과 같이 적는다 (v1.59.0) — 반응을 받고 적으면, 그사이 채팅을 옮기거나 다음 말을 보냈을 때 남의 채팅 · 턴 중인 상태에 적힌다
        mine.echo = boardMod.userEcho(schema, session.current, 'user_post', mine);
        await boardSaveNow('보드 글 등록');
        boardView = { ...boardView, mode: 'read', postId: mine.postId, draft: {} };
        gameNotice = '✓ 등록됐어요';
        renderGamePanel();
        await callBoardAux('user_post', mine);
      }));
      bar.appendChild(btn('← 목록', () => { boardView = { ...boardView, mode: 'list', postId: null }; renderGamePanel(); }));
      card.appendChild(bar);
    } else if (boardView.mode === 'read') {
      // ── 읽기 ──
      const post = board.posts.find((p) => p.id === boardView.postId);
      if (!post) { boardView = { ...boardView, mode: 'list', postId: null }; renderGamePanel(); return; }
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('← 목록', () => { boardView = { ...boardView, mode: 'list', postId: null }; renderGamePanel(); }));
      card.appendChild(bar);
      if (post.del) {
        // 묘비 (v1.7.2) — 번호·시각은 남기고 내용만 지운 자리
        card.appendChild(el('div', 'scb-view-title scb-del', '삭제된 게시글입니다'));
        card.appendChild(el('div', 'scb-view-info', post.time));
      } else {
        card.appendChild(el('div', 'scb-view-title', post.cat ? `[${post.cat}] ${post.title}` : post.title));
        card.appendChild(el('div', 'scb-view-info',
          `${post.author} · ${post.time} · 조회 ${post.views} · 추천 ${post.up}`));
        card.appendChild(el('div', 'scb-body', post.body));
      }
      post.re.forEach((r, ri) => {
        const row = el('div', r.del ? 'scb-re scb-del' : 'scb-re');
        if (r.del) { row.appendChild(document.createTextNode('삭제된 댓글입니다')); }
        else {
          row.appendChild(el('span', 'scb-re-a', r.author));
          row.appendChild(document.createTextNode(r.body));
          const x = el('span', 'scb-re-x', ' 🗑');
          x.addEventListener('click', async () => {
            if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
            if (!boardMod.deleteReply(session.current, post.id, ri)) return;
            await boardSaveNow('보드 댓글 삭제');
            gameNotice = '✓ 댓글을 지웠어요';
            renderGamePanel();
          });
          row.appendChild(x);
        }
        card.appendChild(row);
      });
      const ci = el('input', 'scb-input'); ci.placeholder = '댓글 (닉네임은 "닉: 내용"으로, 없으면 익명)';
      ci.maxLength = boardMod.CAPS.RE_BODY + boardMod.CAPS.AUTHOR + 2;
      ci.value = draft.re || ''; ci.oninput = () => { draft.re = ci.value; };
      if (!post.del) card.appendChild(ci);
      const bar2 = el('div', 'scb-toolbar');
      if (!post.del) {
        // 글 삭제 — 두 번 누르기로 확인 (패널 중 host alert 금지 규칙)
        bar2.appendChild(btn(boardDelArm === post.id ? '🗑 한 번 더 누르면 삭제' : '🗑 글 삭제', async () => {
          if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
          if (boardDelArm !== post.id) { boardDelArm = post.id; renderGamePanel(); return; }
          boardDelArm = null;
          boardMod.deletePost(session.current, post.id);
          await boardSaveNow('보드 글 삭제');
          gameNotice = '✓ 지웠어요 — 자리는 "삭제된 게시글입니다"로 남아요';
          renderGamePanel();
        }));
      }
      if (!post.del) bar2.appendChild(btn('댓글 달기', async () => {
        const raw = ci.value.trim();
        if (!raw) return;
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        const m = raw.match(/^([^:]{1,20}):\s+(.+)$/s);   // 쌍점 뒤에 빈칸이 있을 때만 닉네임 (v1.59.0) — "오늘 12:30에 봐요"가 닉네임 "오늘 12"가 됐다
        const author = m ? m[1].trim() : '';
        const body = m ? m[2] : raw;
        if (!boardMod.applyUserComment(session.current, post.id, { author, body })) {
          gameNotice = '⚠ 댓글을 달 수 없어요 (글이 삭제됐거나 댓글 상한)';
          renderGamePanel(); return;
        }
        draft.re = '';
        const mine = { postId: post.id, author, body };
        mine.echo = boardMod.userEcho(schema, session.current, 'user_comment', mine);
        await boardSaveNow('보드 댓글');
        gameNotice = '✓ 댓글이 달렸어요';
        renderGamePanel();
        await callBoardAux('user_comment', mine);
      }));
      card.appendChild(bar2);
    } else {
      // ── 목록 ──
      boardDelArm = null;   // 목록으로 오면 삭제 무장 해제
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('✍ 글쓰기', () => { boardView = { ...boardView, mode: 'write', postId: null, draft: {} }; renderGamePanel(); }));
      bar.appendChild(btn('🔄 새 소식', () => callBoardAux('refresh')));
      // 비우기 (v1.7.2) — 오염된 게시판을 통째로 리셋. 두 번 누르기로 확인
      if (board.posts.length) {
        bar.appendChild(btn(boardWipeArm ? '🧹 한 번 더 누르면 비웁니다' : '🧹 비우기', async () => {
          if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
          if (!boardWipeArm) { boardWipeArm = true; renderGamePanel(); return; }
          boardWipeArm = false;
          const n = boardMod.resetBoard(session.current);
          await boardSaveNow('보드 비우기');
          gameNotice = `✓ 글 ${n}개를 비웠어요`;
          boardView = { ...boardView, mode: 'list', postId: null };
          renderGamePanel();
        }));
      }
      card.appendChild(bar);
      // 카테고리 탭 (v0.98) — 전체 + 칸별 필터 (모집판 같은 "게시판 안의 게시판")
      if (cfg.categories) {
        const tabs = el('div', 'sch-tabs');
        const tabBtn = (label, val) => {
          const b = el('button', `sch-tab${boardView.cat === val ? ' sch-on' : ''}`, label);
          b.type = 'button';
          b.onclick = () => { boardView = { ...boardView, cat: val }; renderGamePanel(); };
          return b;
        };
        tabs.appendChild(tabBtn('전체', null));
        for (const c of cfg.categories) tabs.appendChild(tabBtn(c, c));
        card.appendChild(tabs);
      }
      // 현재 화제 기사 (v1.1.0) — 목록 최상단 고정, 접었다 펼 수 있다.
      // 첫 기사 전엔 자리 표시 (v1.2.1 — "기능이 없는 건가" 오인 방지, 실사고)
      if (cfg.hot && board.hot?.title) {
        const hotBox = el('div', 'scb-hot');
        const hd = el('div', 'scb-hot-head', `📰 [${cfg.hot.label}] ${board.hot.title}`);
        hd.onclick = () => { boardView = { ...boardView, hotOpen: !boardView.hotOpen }; renderGamePanel(); };
        hotBox.appendChild(hd);
        if (boardView.hotOpen) hotBox.appendChild(el('div', 'scb-hot-body', board.hot.body));
        hotBox.appendChild(el('div', 'scb-meta', `${board.hot.time ?? ''} · ${cfg.hot.every}턴마다 갱신`));
        card.appendChild(hotBox);
      } else if (cfg.hot) {
        const hotBox = el('div', 'scb-hot');
        hotBox.appendChild(el('div', 'scb-hot-head', `📰 [${cfg.hot.label}] 아직 기사가 없어요`));
        hotBox.appendChild(el('div', 'scb-meta', `다음 턴에 첫 기사가 발행됩니다 · 이후 ${cfg.hot.every}턴마다 갱신`));
        card.appendChild(hotBox);
      }
      const posts = boardView.cat ? board.posts.filter((p) => p.cat === boardView.cat) : board.posts;
      if (!board.posts.length) {
        card.appendChild(el('div', 'scb-empty', '아직 글이 없어요 — 이야기가 흐르면 글이 올라오기 시작합니다.'));
      } else if (!posts.length) {
        card.appendChild(el('div', 'scb-empty', '이 칸은 아직 비어 있어요 — [✍ 글쓰기]로 첫 글을 올려 보세요.'));
      }
      for (const p of posts) {
        const row = el('div', 'scb-row');
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.setAttribute('aria-label', `글 보기: ${p.title}`);
        row.onkeydown = (ev) => {
          if (ev.key !== 'Enter' && ev.key !== ' ') return;
          ev.preventDefault();
          if (!ev.repeat) row.click();
        };
        row.appendChild(el('span', 'scb-num', `#${p.id}`));
        row.appendChild(el('span', 'scb-title',
          `${p.cat && !boardView.cat ? `[${p.cat}] ` : ''}${p.title}${p.re.length ? ` [${p.re.length}]` : ''}`));
        row.appendChild(el('span', 'scb-meta', `${p.author} · ${p.time} · 👁${p.views} · 👍${p.up}`));
        row.onclick = () => { boardView = { ...boardView, mode: 'read', postId: p.id, draft: {} }; renderGamePanel(); };
        card.appendChild(row);
      }
    }

    if (gameNotice) card.appendChild(el('div', 'scg-notice', gameNotice));
    root.appendChild(card);
  }

  // ── 메신저 패널 (v1.2.0) — 게임 패널 5호 ─────────────────────
  // 방은 유저만 판다 (연락처 풀 = contactsVar — "파티를 맺을 정도면 연락처는 안다").
  // 발신·답장은 채팅 턴 없는 전용 보조 호출. 핵심: **활성 방 하나만** 다음 인풋에 실린다 —
  // 비활성 방은 순수 패널 전용 대화 (서사는 모른다). turnBusy·저장 규약은 보드와 동일.
  async function buildMsgrPersona(members) {
    // 품질 리스크("누구세요" 답장)의 해법 — 캐릭터 로어북에서 멤버 이름이 키워드·제목에
    // 걸리는 문항을 인물당 1건 발췌해 실어준다 (유저 아이디어: "캐릭터 로어북을 보낼 수 있으면")
    try {
      const char = await Risuai.getCharacter();
      const lore = Array.isArray(char?.globalLore) ? char.globalLore : [];
      const parts = [];
      // v1.13.2 — 정확히 맞는 것부터 (messenger.personaEntry). 부분 일치만 보면 "리아나"가 앞에 있는
      // "릴리아나" 문항에 걸려 리아나의 답장을 릴리아나의 인격으로 썼다 (베리디아).
      const pool = lore.filter((l) => l && !profileMod.isSchemaLore(l)); // 프로필(⚙simcore:이름)도 빼고 (v1.24.0 — 이름이 인물과 같으면 걸렸다)
      for (const name of members) {
        const hit = msgrMod.personaEntry(pool, name);
        if (hit) parts.push(`◆ ${name}\n${msgrMod.personaText(hit.content, 700)}`);
      }
      return parts.join('\n').slice(0, 2800);
    } catch { return ''; }
  }

  async function callMsgrAux(roomId) {
    if (!session || !schema || msgrBusy) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const room = session.current.msgr?.rooms?.find((r) => r.id === roomId);
    if (!room) return;
    const cfg = msgrMod.msgrConfig(schema);
    const app = cfg.rooms.length > 0;   // 톡방 앱 (v1.41.0) — 기다리는 표시는 대화 안의 램프가 한다
    msgrBusy = true; msgrBusyRoom = roomId;
    gameNotice = app ? null : cfg?.medium === 'letter' ? '⏳ 답장이 오는 중…' : '⏳ 상대가 입력 중…';
    renderGamePanel();
    try {
      const prompt = msgrMod.interactionPrompt(schema, session.current, roomId, {
        persona: await buildMsgrPersona(room.members),
        narrative: await boardNarrative(),
      });
      const letter = cfg?.medium === 'letter';   // v1.13.2 — 편지 한 통은 600자까지
      const sess0 = session;
      const res = await callAuxLLM(prompt, (room.kind === 'group' ? 1000 : 800) + (letter ? 700 : 0));
      if (sess0 !== session || turnBusy) { gameNotice = '⚠ 기다리는 사이 턴이 시작됐거나 채팅이 바뀌어 결과를 버렸어요'; return; } // (v1.14.10)
      if (res && res.blocked) {
        gameNotice = '⚠ 이 환경은 플러그인의 직접 보조 호출이 차단돼 있어요 — 메신저 답장은 쓸 수 없어요';
      } else if (typeof res === 'string') {
        const delta = msgrMod.parseInteraction(res, engine.extractJsonObject);
        if (delta) {
          const r = msgrMod.applyDelta(schema, session.current, delta);
          // 보고 있는 방이면 바로 읽은 것 — 딴 방 · 홈으로 갔거나 닫았으면 안 읽음으로 남긴다 (v1.41.0)
          const seen = gameVisible && msgrView.roomId === roomId && (gameKind === 'msgr' || (gameKind === 'party' && partyMod.partyTabs(schema).find((t) => t.id === gameOpenTab)?.panel === 'messenger'));
          if (seen) msgrMod.markRead(session.current, roomId);
          engine.noteHands(schema, session.current, Object.fromEntries([...r.changeLog].reverse().filter((c) => c.from !== undefined).map((c) => [c.id, c.from])));   // 답장이 낸 효과도 (v1.59.0)
          if (r.changeLog.length) await commitPanelChanges({}, '톡방 답장'); else await boardSaveNow('메신저 답장');   // 그날 대화 효과가 났으면 상태창까지
          gameNotice = r.received ? null : (cfg?.medium === 'letter' ? '답장이 오지 않았어요' : '읽씹이네요 — 답이 없어요');
        } else {
          gameNotice = '⚠ 응답을 알아듣지 못했어요 — 다시 시도해 보세요';
          console.log('[simcore] 메신저 파싱 실패:', res.slice(0, 200));
        }
      } else {
        gameNotice = '⚠ 보조 모델 호출 실패 — 콘솔을 확인하세요';
      }
    } catch (e) {
      gameNotice = `⚠ 메신저 호출 실패: ${e.message}`;
    } finally {
      msgrBusy = false; msgrBusyRoom = null;
      renderGamePanel();
      syncUtilButtons();
    }
  }

  function renderMsgrPanel(root) {
    const cfg = msgrMod.msgrConfig(schema);
    if (!cfg) { root.innerHTML = ''; return; }
    const msgr = msgrMod.ensureMsgr(session.current);
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scb-wide';
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const btn = (label, onClick, disabled = false) => {
      const b = el('button', 'scb-btn', label);
      b.type = 'button';
      b.disabled = disabled || msgrBusy;
      b.onclick = onClick;
      return b;
    };
    const title = el('div', 'scg-title', `${cfg.icon} ${cfg.label}`);
    const x = el('button', 'scg-x', '✕');
    x.type = 'button';
    x.onclick = closeGamePanel;
    title.appendChild(x);
    card.appendChild(title);

    const room = msgrView.roomId != null ? msgr.rooms.find((r) => r.id === msgrView.roomId) : null;
    if (msgrView.mode === 'create') {
      // ── 방 만들기 — 연락처(contactsVar)에서만 고른다 ──
      const pool = msgrMod.contacts(cfg, session.current);
      card.appendChild(el('div', 'scg-note',
        `연락처는 ${schema.vars.find((v) => v.id === cfg.contactsVar)?.label ?? cfg.contactsVar} 목록과 함께 움직여요 — 서사에서 동료가 되면 여기 나타납니다.`));
      const kindBar = el('div', 'sch-tabs');
      for (const [k, lbl] of [['dm', '1:1'], ['group', '단체방']]) {
        const b = el('button', `sch-tab${msgrView.kind === k ? ' sch-on' : ''}`, lbl);
        b.type = 'button';
        b.onclick = () => { msgrView = { ...msgrView, kind: k, picked: [] }; renderGamePanel(); };
        kindBar.appendChild(b);
      }
      card.appendChild(kindBar);
      if (!pool.length) {
        card.appendChild(el('div', 'scb-empty', '아직 연락처가 없어요 — 이야기에서 동료를 만들면 채워집니다.'));
      }
      const maxPick = msgrView.kind === 'dm' ? 1 : msgrMod.CAPS.GROUP_MEMBERS;
      for (const name of pool) {
        const row = el('div', 'scm-pick' + (msgrView.picked.includes(name) ? ' scm-on' : ''),
          `${msgrView.picked.includes(name) ? '☑' : '☐'} ${name}`);
        row.onclick = () => {
          const has = msgrView.picked.includes(name);
          let picked = has ? msgrView.picked.filter((p) => p !== name) : [...msgrView.picked, name];
          if (!has && picked.length > maxPick) picked = msgrView.kind === 'dm' ? [name] : picked.slice(1);
          msgrView = { ...msgrView, picked };
          renderGamePanel();
        };
        card.appendChild(row);
      }
      let gi = null;
      if (msgrView.kind === 'group') {
        gi = el('input', 'scb-input');
        gi.placeholder = `방 이름 (비우면 멤버 이름) — 상대 2~${msgrMod.CAPS.GROUP_MEMBERS}명, 본인 포함 ${msgrMod.CAPS.GROUP_MEMBERS + 1}인`;
        gi.maxLength = msgrMod.CAPS.ROOM_NAME;
        gi.value = msgrView.gname || '';
        gi.oninput = () => { msgrView.gname = gi.value; };
        card.appendChild(gi);
      }
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('만들기', async () => {
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        const r = msgrMod.createRoom(cfg, session.current, {
          kind: msgrView.kind, members: msgrView.picked, name: msgrView.gname,
        });
        if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
        await boardSaveNow('메신저 방 생성');
        gameNotice = null;
        msgrView = { ...msgrView, mode: 'room', roomId: r.id, picked: [], gname: '', draft: '' };
        renderGamePanel();
      }, !msgrView.picked.length));
      bar.appendChild(btn('취소', () => { msgrView = { ...msgrView, mode: 'list', picked: [], gname: '' }; renderGamePanel(); }));
      card.appendChild(bar);
    } else if (msgrView.mode === 'room' && room) {
      // ── 방 안 — 말풍선 + 입력. 열람 즉시 안읽음 소거 ──
      if (room.unread) { msgrMod.markRead(session.current, room.id); if (!turnBusy) boardSaveNow('메신저 읽음'); }
      const isActive = msgr.active === room.id;
      const head = el('div', 'scm-head',
        `${room.kind === 'group' ? '👥' : '💬'} ${room.name}${room.kind === 'group' ? ` (${room.members.join(', ')})` : ''}`);
      card.appendChild(head);
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('← 목록', () => { msgrView = { ...msgrView, mode: 'list', roomId: null }; renderGamePanel(); }));
      bar.appendChild(btn(isActive ? '🟢 활성 — 서사로 전달 중' : '⚪ 비활성 — 패널 전용', async () => {
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        msgrMod.setActive(session.current, isActive ? null : room.id);
        await boardSaveNow('메신저 활성 전환');
        renderGamePanel();
      }));
      bar.appendChild(btn('나가기', async () => {
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
        if (msgrView.confirmLeave === room.id) {
          msgrMod.leaveRoom(session.current, room.id);
          await boardSaveNow('메신저 방 나가기');
          msgrView = { ...msgrView, mode: 'list', roomId: null, confirmLeave: null };
        } else {
          // 규칙 #6 — 패널 위 확인은 패널 자체 UI로 (두 번 누르기)
          msgrView = { ...msgrView, confirmLeave: room.id };
          gameNotice = '⚠ 대화가 통째로 사라져요 — 한 번 더 누르면 나갑니다';
        }
        renderGamePanel();
      }));
      card.appendChild(bar);
      card.appendChild(el('div', 'scg-note', isActive
        ? '이 방의 최근 대화가 다음 인풋에 서사로 전달됩니다 (활성은 한 방만).'
        : '패널 전용 대화예요 — 서사는 이 대화를 모릅니다. 전달하려면 활성으로.'));
      const log = el('div', 'scm-log');
      const letter = cfg.medium === 'letter';   // v1.13.2
      if (!room.msgs.length) log.appendChild(el('div', 'scb-empty', letter ? '첫 편지를 보내 보세요.' : '첫 메시지를 보내 보세요.'));
      for (const m of room.msgs) {
        const mine = m.from === 'me';
        const row = el('div', `scm-row${mine ? ' scm-mine' : ''}`);
        const bubble = el('div', 'scm-bubble');
        if (!mine && room.kind === 'group') bubble.appendChild(el('div', 'scm-from', m.from));
        bubble.appendChild(el('div', 'scm-body', m.body));
        bubble.appendChild(el('div', 'scm-time', m.time));
        row.appendChild(bubble);
        log.appendChild(row);
      }
      card.appendChild(log);
      const ta = el('textarea', 'scb-ta scm-input');
      ta.placeholder = msgrBusy ? (letter ? '답장을 기다리는 중…' : '상대가 입력 중…')
        : (letter ? '편지 (Enter 보내기, Shift+Enter 줄바꿈)' : '메시지 (Enter 전송, Shift+Enter 줄바꿈)');
      ta.maxLength = msgrMod.msgLen(cfg);
      ta.value = msgrView.draft || '';
      ta.oninput = () => { msgrView.draft = ta.value; };
      const doSend = async () => {
        const body = ta.value.trim();
        if (!body || msgrBusy) return;
        if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }   // 턴 중에 적으면 응답이 덮어 사라진다 (v1.41.0)
        const can = msgrMod.canSend(schema, session.current, room.id);   // when이 닫힌 곳(게이트 안)에서는 안 닿는다 (v1.59.0, 톡방 앱과 같은 자) — 쓰던 글은 남는다
        if (!can.ok) { gameNotice = `🔒 ${can.reason}`; renderGamePanel(); return; }
        msgrMod.userMsg(schema, session.current, room.id, body);
        msgrView.draft = '';
        await boardSaveNow('메신저 발신');
        callMsgrAux(room.id);   // 렌더는 callMsgrAux가 한다 (⏳ → 답장)
      };
      ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); doSend(); } };   // 한글을 맺는 Enter에는 안 보낸다 (v1.41.0)
      card.appendChild(ta);
      const sendBar = el('div', 'scb-toolbar');
      sendBar.appendChild(btn(letter ? '보내기' : '전송', doSend));
      card.appendChild(sendBar);
      // 새 메시지가 보이게 스크롤 바닥으로 (렌더 뒤 한 틱)
      setTimeout(() => { try { log.scrollTop = log.scrollHeight; } catch {} }, 0);
    } else {
      // ── 방 목록 ──
      const bar = el('div', 'scb-toolbar');
      bar.appendChild(btn('＋ 새 방', () => { msgrView = { ...msgrView, mode: 'create', picked: [], gname: '' }; renderGamePanel(); }));
      card.appendChild(bar);
      card.appendChild(el('div', 'scg-note',
        `1:1 최대 ${msgrMod.CAPS.DM_MAX}개 · 단체방 최대 ${msgrMod.CAPS.GROUP_MAX}개. 🟢 활성 방 하나만 서사로 전달돼요. 리롤하면 그 턴의 대화도 함께 되감깁니다.`));
      if (!msgr.rooms.length) {
        card.appendChild(el('div', 'scb-empty', '방이 없어요 — [＋ 새 방]으로 연락처의 상대와 대화를 시작하세요.'));
      }
      for (const r of msgr.rooms) {
        const row = el('div', 'scb-row');
        row.appendChild(el('span', 'scb-num', r.kind === 'group' ? '👥' : '💬'));
        const last = r.msgs.length ? r.msgs[r.msgs.length - 1] : null;
        row.appendChild(el('span', 'scb-title',
          `${msgr.active === r.id ? '🟢 ' : ''}${r.name}${last ? ` — ${(last.from === 'me' ? '나: ' : '') + last.body}`.slice(0, 40) : ''}`));
        row.appendChild(el('span', 'scb-meta', `${r.unread ? `🔴${r.unread} · ` : ''}${last?.time ?? ''}`));
        row.onclick = () => { msgrView = { ...msgrView, mode: 'room', roomId: r.id, draft: '', confirmLeave: null }; renderGamePanel(); };
        card.appendChild(row);
      }
    }
    if (gameNotice) card.appendChild(el('div', 'scg-notice', gameNotice));
    root.appendChild(card);
  }

  // ── 상점 패널 (v0.96) — 게임 패널 4호 ─────────────────────────
  // 구매는 보조 호출 없이 즉시 정산 (숫자는 시스템이). 물갈이·감정만 전용 보조 호출.
  // 거래 통지는 meta.pendingNotifies로 다음 전송에 실리고 자동 소거 — "쌓지 않는 내역".
  async function callShopAux(kind, payload = {}) {
    if (!session || !schema || shopBusy) return null;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return null; }
    shopBusy = true;
    gameNotice = kind === 'appraise' ? '⏳ 감정 중…' : '⏳ 상점이 진열을 새로 짜는 중…';
    renderGamePanel();
    try {
      const prompt = shopMod.interactionPrompt(schema, session.current, kind,
        { ...payload, shopId: shopView.shopId ?? undefined, narrative: await boardNarrative() });
      // 새로고침(물갈이)도 재고 전체를 다시 받는다 — 900(1800토큰)은 빠듯했다 (v1.0.8).
      // v1.0.9: perCat 도입으로 최대 36개 JSON — 1400도 부족해 2400으로.
      const sess0 = session;
      const res = await callAuxLLM(prompt, 2400);
      if (sess0 !== session || turnBusy) { gameNotice = '⚠ 기다리는 사이 턴이 시작됐거나 채팅이 바뀌어 결과를 버렸어요'; return null; } // (v1.14.10)
      if (res && res.blocked) {
        gameNotice = '⚠ 이 환경은 플러그인의 직접 보조 호출이 차단돼 있어요 — 상점 물갈이·감정은 쓸 수 없어요';
        return null;
      }
      if (typeof res !== 'string') { gameNotice = '⚠ 보조 모델 호출 실패 — 콘솔을 확인하세요'; return null; }
      const parsed = shopMod.parseInteraction(res, engine.extractJsonObject);
      if (!parsed) {
        gameNotice = '⚠ 응답을 알아듣지 못했어요 — 다시 시도해 보세요';
        console.log('[simcore] 상점 인터랙션 파싱 실패:', res.slice(0, 200));
        return null;
      }
      return parsed;
    } catch (e) {
      gameNotice = `⚠ 상점 호출 실패: ${e.message}`;
      return null;
    } finally {
      shopBusy = false;
    }
  }

  async function onShopRestock() {
    const sid = shopView.shopId;   // 누른 상점 (v1.59.0) — 기다리는 사이 다른 상점을 열면 물건이 거기로 들어갔다
    const parsed = await callShopAux('restock');
    if (parsed) {
      const r = shopMod.applyStock(schema, session.current, parsed, sid ?? undefined);
      await boardSaveNow('상점 물갈이');
      const where = sid === shopView.shopId ? '' : `${shopMod.shopConfig(schema, sid ?? undefined)?.label ?? '상점'} — `;
      gameNotice = r.stocked
        ? `✓ ${where}새 진열 ${r.stocked}종 · 매입 시세 ${r.buying ?? 0}종` + (r.rejected?.length ? ` (규격 밖 ${r.rejected.length}종 거부)` : '')
        : '⚠ 쓸 만한 진열이 안 왔어요 — 다시 시도해 보세요';
    }
    renderGamePanel();
  }

  async function onShopBuy(itemId) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = shopMod.buy(schema, session.current, itemId, shopView.shopId ?? undefined, engine.makeLookup);
    gameNotice = r.ok ? `✓ ${r.line}` : `⚠ ${r.reason}`;
    if (r.ok) await commitPanelChanges({}, '상점 구매'); // 지갑·소지품이 바뀌었다 — 저장·미러·상태창 갱신
    else renderGamePanel();
  }

  // 환전 (v0.97, v1.3.0 다짝) — 결정적: 환율·수수료 계산은 엔진, 보조 호출 없음
  async function onShopExchange(dir, exVar) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const qty = parseInt(shopView.exchQty, 10);
    const r = shopMod.exchange(schema, session.current, qty, dir, exVar, shopView.shopId ?? undefined);
    gameNotice = r.ok ? `✓ ${r.line}` : `⚠ ${r.reason}`;
    if (r.ok) { shopView.exchQty = ''; await commitPanelChanges({}, '환전'); }
    else renderGamePanel();
  }

  async function onShopSell(itemText) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const sid = shopView.shopId ?? undefined;
    let r = shopMod.sell(schema, session.current, itemText, null, sid, engine.makeLookup);
    if (!r.ok && r.needAppraisal) {
      const parsed = await callShopAux('appraise', { item: itemText });
      if (parsed == null) { renderGamePanel(); return; }
      const val = Number(parsed.appraisal);
      if (!isFinite(val) || val <= 0) { gameNotice = '⚠ 감정 불가 판정이에요 — 이 물건은 여기서 안 받아요'; renderGamePanel(); return; }
      r = shopMod.sell(schema, session.current, itemText, val, sid, engine.makeLookup);
    }
    gameNotice = r.ok ? `✓ ${r.line}` : `⚠ ${r.reason}`;
    if (r.ok) await commitPanelChanges({}, '상점 판매');
    else renderGamePanel();
  }

  function renderShopPanel(root) {
    // 대상 상점이 스키마에서 사라졌으면(편집 중 삭제 등) 첫 상점으로 폴백
    const cfg = shopMod.shopConfig(schema, shopView.shopId ?? undefined) ?? shopMod.shopConfig(schema);
    if (!cfg) { root.innerHTML = ''; return; }
    if (cfg.id !== shopView.shopId) shopView.shopId = cfg.id;
    const shop = shopMod.shopStateOf(session.current, cfg);
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scb-wide';
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const btn = (label, cls, onClick, disabled = false) => {
      const b = el('button', cls, label);
      b.type = 'button';
      b.disabled = disabled || shopBusy;
      b.onclick = onClick;
      return b;
    };

    const title = el('div', 'scg-title', `${cfg.icon} ${cfg.label}`);
    const x = el('button', 'scg-x', '✕');
    x.type = 'button'; x.onclick = closeGamePanel;
    title.appendChild(x);
    card.appendChild(title);

    // 다중 상점 (v1.4.0) — 열린 상점이 여럿이면 패널 안에서도 오갈 수 있게 칩 한 줄
    const allShops = shopMod.shopConfigs(schema)
      .filter((c) => shopMod.shopOpen(c, schema, session.current.vars, engine.makeLookup));
    if (allShops.length > 1) {
      const srow = el('div', 'sch-tabs');
      for (const c of allShops) {
        srow.appendChild(btn(`${c.icon} ${c.label}`, `sch-tab${c.id === cfg.id ? ' sch-on' : ''}`, () => {
          shopView = { shopId: c.id, cat: null, exchQty: '' };
          gameNotice = null;
          applyGameCss();
          renderGamePanel();
        }));
      }
      card.appendChild(srow);
    }

    const walletDef = schema.vars.find((v) => v.id === cfg.currency);
    const walletVal = session.current.vars[cfg.currency] ?? 0;
    // 표기 단위(v1.3.0)가 있으면 사다리 표기("12골드 34실버 56코퍼")가 format보다 우선
    const fmtWallet = cfg.units ? shopMod.fmtMoney(cfg, walletVal)
      : walletDef?.format ? String(walletDef.format).replace('{v}', walletVal) : String(walletVal);
    card.appendChild(el('div', 'sch-wallet', `💰 ${walletDef?.label ?? cfg.currency}: ${fmtWallet}`));

    // 카테고리 탭 + 매입 창구 탭
    const cats = cfg.categories;
    const active = shopView.cat ?? cats[0];
    const tabs = el('div', 'sch-tabs');
    for (const c of cats) {
      tabs.appendChild(btn(c, `sch-tab${active === c ? ' sch-on' : ''}`, () => { shopView.cat = c; renderGamePanel(); }));
    }
    if (cfg.sellFrom) {
      tabs.appendChild(btn('📤 매입', `sch-tab${active === '__sell' ? ' sch-on' : ''}`, () => { shopView.cat = '__sell'; renderGamePanel(); }));
    }
    if (cfg.exchange) {
      tabs.appendChild(btn('💱 환전', `sch-tab${active === '__exch' ? ' sch-on' : ''}`, () => { shopView.cat = '__exch'; renderGamePanel(); }));
    }
    tabs.appendChild(btn('🔄 새로고침', 'sch-tab', onShopRestock));
    // 시세 (v1.7.8) — 1이 아닌 칸만 한 줄. 결제·표시가 같은 배율을 본다
    const shopLookup = engine.makeLookup(schema, session.current.vars);
    const mulRows = shopMod.priceMulTable(cfg, shopLookup);
    card.appendChild(tabs);
    if (mulRows.length) card.appendChild(el('div', 'scg-note', '📈 시세: ' + mulRows.map(([c, m]) => `${c} ×${m.toFixed(2).replace(/\.?0+$/, '')}`).join(' · ')));

    if (active === '__exch') {
      // ── 환전 창구 (v0.97, v1.3.0 다짝) — 통화 ↔ 상대 지갑들, 환율·수수료는 시스템이 (뇌절 없음) ──
      const curName = walletDef?.label ?? cfg.currency;
      const qrow = el('div', 'sch-item');
      const inp = el('input', 'sch-exch-qty');
      inp.type = 'number'; inp.min = '1'; inp.placeholder = `${curName} 수량${cfg.units ? ` (${cfg.units[cfg.units.length - 1].label})` : ''}`;
      inp.value = shopView.exchQty ?? '';
      inp.oninput = () => { shopView.exchQty = inp.value; };
      qrow.appendChild(inp);
      card.appendChild(qrow);
      for (const ex of cfg.exchanges) {
        const rates = shopMod.exchangeRates(cfg, ex.var);
        const exDef = schema.vars.find((v) => v.id === ex.var);
        const exVal = session.current.vars[ex.var] ?? 0;
        const exName = exDef?.label ?? ex.var;
        const fmtEx = exDef?.format ? String(exDef.format).replace('{v}', exVal) : String(exVal);
        card.appendChild(el('div', 'sch-wallet', `👛 ${exName}: ${fmtEx}`));
        const row = el('div', 'sch-item');
        row.appendChild(el('span', 'sch-name', `${ex.label} — ${curName} 1 사기 ${rates.buy} ${exName} · 팔기 ${rates.sell} ${exName}`));
        row.appendChild(btn('사기', 'scb-btn', () => onShopExchange('buy', ex.var)));
        row.appendChild(btn('팔기', 'scb-btn', () => onShopExchange('sell', ex.var)));
        card.appendChild(row);
      }
    } else if (active === '__sell') {
      // ── 매입 창구 — 소지 목록에서 판다. 시세판 매치는 즉시가, 아니면 감정 ──
      card.appendChild(el('div', 'scg-note', '시세가 잡힌 물건은 바로 팔리고, 나머지는 감정을 거칩니다 (감정가의 일부만 쳐줘요).'));
      const bag = Array.isArray(session.current.vars[cfg.sellFrom]) ? session.current.vars[cfg.sellFrom] : [];
      if (!bag.length) card.appendChild(el('div', 'scb-empty', '팔 수 있는 물건이 없어요.'));
      for (const item of bag) {
        const row = el('div', 'sch-item');
        row.appendChild(el('span', 'sch-name', item));
        const q0 = shopMod.quoteFor(shop, item);
        const q = q0 != null ? Math.max(1, Math.round(q0 * shopMod.priceMulFor(cfg, '*', shopLookup))) : null;
        row.appendChild(el('span', 'sch-price', q != null ? `매입 ${shopMod.fmtMoney(cfg, q)}` : '감정 필요'));
        row.appendChild(btn('판매', 'scb-btn', () => onShopSell(item)));
        card.appendChild(row);
      }
      if (shop.buying.length) {
        const bx = el('div', 'sch-log');
        bx.textContent = '📋 매입 시세판: ' + shop.buying.map((b) => `${b.name} ${shopMod.fmtMoney(cfg, b.price)}`).join(' · ');
        card.appendChild(bx);
      }
    } else {
      // ── 진열 — 카테고리 필터. 상시 재고(v1.7.14, 설정)와 변동 진열(상태)을 두 묶음으로 ──
      const stockRow = (it) => {
        const row = el('div', `sch-item sch-stock-item${it.staple ? ' sch-staple' : ''}`);
        const nm = el('span', 'sch-name', it.name);
        if (it.note) nm.appendChild(el('small', null, it.note));
        row.appendChild(nm);
        if (it.grade) row.appendChild(el('span', 'sch-grade', it.grade));
        if (it.qty != null) row.appendChild(el('span', 'sch-qty', `한정 ${it.qty}`));
        const eff = shopMod.effectivePrice(cfg, it, shopLookup);
        row.appendChild(el('span', 'sch-price', shopMod.fmtMoney(cfg, eff)));
        row.appendChild(btn('구매', 'scb-btn', () => onShopBuy(it.id), walletVal < eff));
        return row;
      };
      const staples = cfg.staples.filter((it) => it.cat === active);
      const items = shop.stock.filter((it) => it.cat === active);
      const split = cfg.staples.length > 0;   // 상시 재고가 있는 상점만 묶음 머리를 단다
      if (staples.length) {
        card.appendChild(el('div', 'sch-sect', '📌 늘 있는 것'));
        for (const it of staples) card.appendChild(stockRow(it));
      }
      if (split) card.appendChild(el('div', 'sch-sect', '🧺 오늘의 물건'));
      if (!shop.stock.length) {
        card.appendChild(el('div', 'scb-empty', shop.stocked
          ? '진열이 비었어요 — [🔄 새로고침]으로 새 물건을 받아 보세요.'
          : '첫 입고 대기 중 — 다음 응답이 오면 상품이 채워져요. 급하면 [🔄 새로고침].'));
      } else if (!items.length) {
        card.appendChild(el('div', 'scb-empty', split ? '오늘은 이 칸에 새 물건이 없어요.' : '이 칸은 지금 비어 있어요.'));
      }
      for (const it of items) card.appendChild(stockRow(it));
    }

    if (shop.log.length) card.appendChild(el('div', 'sch-log', '🧾 최근 거래: ' + shop.log.join(' · ')));
    if (gameNotice) card.appendChild(el('div', 'scg-notice', gameNotice));
    root.appendChild(card);
  }

  // ── 의뢰판 패널 (v1.7.9) — 게임 패널 6호 ─────────────────────────
  // 수락·취소는 보조 호출 없이 즉시 (숫자·목록은 시스템이). 새로고침만 전용 보조 호출.
  // 통지는 meta.pendingNotifies로 다음 전송에 실리고 자동 소거 — 상점과 같은 규약.
  async function onQuestRefresh() {
    if (!session || !schema || questBusy) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    questBusy = true;
    gameNotice = '⏳ 의뢰판을 새로 붙이는 중…';
    renderGamePanel();
    try {
      const prompt = questMod.interactionPrompt(schema, session.current, 'refresh', { narrative: await boardNarrative() });
      const sess0 = session;
      const res = await callAuxLLM(prompt, 1200);
      if (sess0 !== session || turnBusy) { gameNotice = '⚠ 기다리는 사이 턴이 시작됐거나 채팅이 바뀌어 결과를 버렸어요'; return; } // (v1.14.10)
      if (res && res.blocked) { gameNotice = '⚠ 이 환경은 플러그인의 직접 보조 호출이 차단돼 있어요 — 새로고침은 쓸 수 없어요 (게시는 턴마다 채워져요)'; return; }
      if (typeof res !== 'string') { gameNotice = '⚠ 보조 모델 호출 실패 — 콘솔을 확인하세요'; return; }
      const parsed = questMod.parseInteraction(res, engine.extractJsonObject);
      if (!parsed) { gameNotice = '⚠ 응답을 알아듣지 못했어요 — 다시 시도해 보세요'; console.log('[simcore] 의뢰판 파싱 실패:', res.slice(0, 200)); return; }
      const r = questMod.applyOffers(schema, session.current, parsed, { replace: true, now: questMod.nowOf(schema, session.current, engine.makeLookup) });
      await boardSaveNow('의뢰판 새로고침');
      gameNotice = r.posted ? `✓ 새 의뢰 ${r.posted}건` + (r.rejected?.length ? ` (규격 밖 ${r.rejected.length}건 거부)` : '')
        : '⚠ 쓸 만한 의뢰가 안 왔어요 — 다시 시도해 보세요';
    } catch (e) {
      gameNotice = `⚠ 의뢰판 호출 실패: ${e.message}`;
    } finally {
      questBusy = false;
      renderGamePanel();
    }
  }

  async function onQuestAccept(offerId) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = questMod.accept(schema, session.current, offerId, engine.makeLookup);
    gameNotice = r.ok ? `✓ ${r.line}` : `⚠ ${r.reason}`;
    if (r.ok) { questView.tab = 'mine'; await commitPanelChanges(r.changes, '의뢰 수락'); }
    else renderGamePanel();
  }

  async function onQuestCancel(itemText) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    // 되돌릴 수 없는 조작 — 패널 안에서 두 번 누르기 (규칙 #6: alertConfirm은 패널에 가려진다)
    if (questView.confirm !== itemText) { questView.confirm = itemText; gameNotice = '⚠ 한 번 더 누르면 의뢰를 포기해요'; renderGamePanel(); return; }
    questView.confirm = null;
    const r = questMod.cancel(schema, session.current, itemText, engine.makeLookup);
    gameNotice = r.ok ? `✓ ${r.line}` : `⚠ ${r.reason}`;
    if (r.ok) await commitPanelChanges(r.changes, '의뢰 취소');
    else renderGamePanel();
  }

  function renderQuestPanel(root) {
    const cfg = questMod.questConfig(schema);
    if (!cfg) { root.innerHTML = ''; return; }
    const qb = questMod.ensureQuestBoard(schema, session.current);
    const now = questMod.nowOf(schema, session.current, engine.makeLookup);
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'scg-card scb-wide';
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const btn = (label, cls, onClick, disabled = false) => {
      const b = el('button', cls, label);
      b.type = 'button';
      b.disabled = disabled || questBusy;
      b.onclick = onClick;
      return b;
    };

    const title = el('div', 'scg-title', `${cfg.icon} ${cfg.label}`);
    const x = el('button', 'scg-x', '✕');
    x.type = 'button'; x.onclick = closeGamePanel;
    title.appendChild(x);
    card.appendChild(title);

    const listDef = schema.vars.find((v) => v.id === cfg.listVar);
    const mine = Array.isArray(session.current.vars[cfg.listVar]) ? session.current.vars[cfg.listVar] : [];
    const maxItems = listDef?.maxItems ?? 20;
    card.appendChild(el('div', 'scq-cap', `📒 ${listDef?.label ?? cfg.listVar}: ${mine.length}/${maxItems}`));

    const tabs = el('div', 'sch-tabs');
    tabs.appendChild(btn(`📜 게시 (${qb.offers.length})`, `sch-tab${questView.tab === 'offers' ? ' sch-on' : ''}`, () => { questView.tab = 'offers'; questView.confirm = null; renderGamePanel(); }));
    tabs.appendChild(btn(`📒 수주 중 (${mine.length})`, `sch-tab${questView.tab === 'mine' ? ' sch-on' : ''}`, () => { questView.tab = 'mine'; renderGamePanel(); }));
    tabs.appendChild(btn('🔄 새로고침', 'sch-tab', onQuestRefresh));
    card.appendChild(tabs);

    if (questView.tab === 'mine') {
      card.appendChild(el('div', 'scg-note', '완료·납품은 이야기에서 — 시스템이 정산하고 목록에서 지웁니다. 여기서는 포기만 할 수 있어요.'));
      if (!mine.length) card.appendChild(el('div', 'scb-empty', '받은 의뢰가 없어요.'));
      for (const item of mine) {
        const row = el('div', 'sch-item');
        row.appendChild(el('span', 'sch-name', engine.dueText(item, engine.listClockNow(schema, session.current, cfg.listVar))));
        row.appendChild(btn(questView.confirm === item ? '정말 포기' : '취소', 'scb-btn', () => onQuestCancel(item)));
        card.appendChild(row);
      }
    } else {
      card.appendChild(el('div', 'scg-note', '수락하면 수첩에 오르고, 다음 이야기에 의뢰인·내용·보수·기한이 그대로 전해져요.'));
      if (!qb.offers.length) {
        card.appendChild(el('div', 'scb-empty', qb.stocked
          ? '붙어 있는 의뢰가 없어요 — 다음 턴에 새로 붙거나, [🔄 새로고침].'
          : '첫 게시 대기 중 — 다음 응답이 오면 의뢰가 붙어요. 급하면 [🔄 새로고침].'));
      }
      for (const o of qb.offers) {
        const row = el('div', 'sch-item sch-stock-item');   // 폰에서는 상점 줄처럼 제목이 한 줄을 다 쓴다 (v1.59.0) — 제목이 한 글자씩 세로로 섰다
        const nm = el('span', 'sch-name', `${o.client} · ${o.title}`);
        if (o.note) nm.appendChild(el('small', null, o.note));
        row.appendChild(nm);
        if (o.grade) row.appendChild(el('span', 'sch-grade', o.grade));
        row.appendChild(el('span', 'scq-days', `기한 ${o.days}일`));
        row.appendChild(el('span', 'sch-price', `+${o.pay}${cfg.unit}`));
        const left = questMod.offerLeft(o, now);
        if (left != null) row.appendChild(el('span', 'scq-left', `게시 ${left}`));
        row.appendChild(btn('수락', 'scb-btn', () => onQuestAccept(o.id), mine.length >= maxItems));
        card.appendChild(row);
      }
    }

    if (qb.log.length) card.appendChild(el('div', 'sch-log', '🧾 최근: ' + qb.log.join(' · ')));
    if (gameNotice) card.appendChild(el('div', 'scg-notice', gameNotice));
    root.appendChild(card);
  }

  // keepSlot — 태블릿(v1.31.0)은 고른 뒤에도 칸을 열어 둔다 (바꾼 결과를 보며 다시 고르게)
  async function onPartyPick(slotVar, value, keepSlot = null) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = partyMod.applyPartyPick(schema, session.current, slotVar, value);
    if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
    gameOpenSlot = keepSlot;
    if (Object.keys(r.changes).length) {
      const moved = r.moved ? ` (${r.moved.from}에서 이동)` : '';
      gameNotice = `✓ ${value === (schema.party?.empty ?? null) ? '비웠어요' : schema.party?.nav === 'apps' ? value : `${value} 편성${moved}`}`;
      await commitPanelChanges(r.changes, '편성 변경');
    } else renderGamePanel();
  }

  // 업그레이드 찍기 (v0.58) — 내리기 없음 (게임 표준·포인트 세탁 방지)
  async function onUpgradeClick(itemVar) {
    if (!session || !schema) return;
    if (turnBusy) { gameNotice = TURN_BUSY_MSG; renderGamePanel(); return; }
    const r = partyMod.applyUpgrade(schema, session.current, itemVar);
    if (!r.ok) { gameNotice = `⚠ ${r.reason}`; renderGamePanel(); return; }
    const label = (schema.vars.find((v) => v.id === itemVar)?.label) ?? itemVar;
    gameNotice = r.bought ? `✓ ${label} — 샀어요` : `✓ ${label} Lv ${r.level}`;
    if (r.deed) engine.noteDeed(session.current, r.deed);   // v1.32.0
    await commitPanelChanges(r.changes, '업그레이드');
  }

  // ── 클릭 조작 (v0.42) — 상태창 범례·갈림길 선택지를 진짜 버튼으로 ──────────
  // 리스는 메시지 안 클릭의 target을 잘라 넘기지만 clientX/Y는 남기고, SafeElement에는
  // getBoundingClientRect가 있다. "어디를 눌렀는지"는 못 받아도 **그 좌표에 우리 버튼이
  // 있는지는 우리가 잴 수 있다** — render가 심어 둔 sim-hit 클래스의 사각형과 클릭 좌표를
  // 대조한다 (지난 메시지의 같은 버튼도 같은 논리 버튼이라 어느 것에 맞아도 결과가 같다).
  // mainDom 권한(1회 확인창)이 필요하고, 거부하면 조용히 꺼진다 — 범례는 표시용으로 남고
  // 우상단 버튼·/선택 명령은 그대로 동작한다.
  // ⚠ 플러그인은 게스트(iframe)에서 돌고, getRootDocument가 주는 것은 RPC 프록시다 —
  //   프록시의 **모든 메서드 호출이 Promise를 반환**한다 (프로퍼티 접근 자체가 원격 호출 함수가 된다).
  //   v0.42가 이걸 동기값처럼 다뤄 매 클릭이 조용히 무산됐다. 전부 await + 양쪽 형태 방어.
  // ⚠ 권한 확인창은 alertConfirm이다 — 우리 전체화면 패널이 떠 있는 동안 부르면 창이 패널에
  //   가려져 자동 falsy = **거부로 영구 저장**된다 (리수가 거부를 기억한다). 패널이 닫혀 있을
  //   때만 시도하고, 걸려 있으면 패널 닫힐 때로 미룬다. 이미 저장된 거부는 플러그인이 못 풀며,
  //   리수 설정 → 플러그인 → simcore 줄의 방패 아이콘(권한 초기화)으로만 풀린다.
  let hitDoc = null;
  let hitState = 'idle'; // idle | pending(패널 닫히면 시도) | on | denied | error
  let hitLastClick = null; // 진단용 — 마지막으로 받은 클릭 { x, y, cand, hit }
  async function initClickControls() {
    if (hitState === 'on') return;
    if (panelVisible) { hitState = 'pending'; return; } // 권한창이 패널에 가려 자동 거부되는 사고 방지
    try { hitDoc = await Risuai.getRootDocument(); } catch { hitDoc = null; }
    if (!hitDoc) {
      hitState = 'denied';
      console.log('[simcore] 클릭 조작 꺼짐 (mainDom 권한 없음) — 우상단 버튼·/선택 명령은 그대로 동작. '
        + '거부한 적이 있다면 리수 설정 → 플러그인 → simcore의 방패 아이콘(권한 초기화) 후 재시도');
      return;
    }
    try {
      // 캡처 단계(true)로 등록한다 — document 캡처 리스너는 이벤트 경로에서 **가장 먼저** 불리므로,
      // 입력창·조작줄처럼 중간 어딘가가 버블을 삼키는 영역의 클릭도 반드시 잡힌다.
      // (SafeDocument.addEventListener는 options의 capture를 그대로 통과시킨다 — 소스 확인)
      await hitDoc.addEventListener('click', (ev) => { onDocClick(ev); }, true);
      hitState = 'on';
      console.log('[simcore] 클릭 조작 켜짐 — 상태창 범례·선택지·제안 칩을 직접 누를 수 있다');
      if (session?.current?.meta?.auxMiss || greetLost()) updateControlStrip().catch(() => {});   // 알림의 단추 (v1.58.0)
      // 이 사이에 그려지던 메시지는 단추 없이 들어온다 — 조금 뒤에도 훑는다
      for (const ms of [0, 1000, 3000]) setTimeout(() => { vnRevealFs().catch(() => {}); }, ms);
    } catch (e) { hitDoc = null; hitState = 'error'; console.log('[simcore] 클릭 리스너 등록 실패:', e.message); }
  }

  // RPC 프록시(메서드형)와 실물 DOM(프로퍼티형) 어느 쪽이 와도 읽히게 — 환경이 갈려도 죽지 않는다
  async function safeCall(obj, method, prop) {
    try {
      if (typeof obj[method] === 'function') return await obj[method]();
      return prop != null ? obj[prop] : undefined;
    } catch { return prop != null ? obj[prop] : undefined; }
  }

  // ── 상태창 즉시 갱신 (v0.85.4) ────────────────────────────
  // 채팅 속 상태창은 리수가 그 메시지를 다시 그릴 때만 갱신된다 — 패널에서 레슨을 찍어도
  // 다음 메시지 전까지는 옛 숫자가 보였다 (실사고: "찍었는데 상태창은 그대로" 신고).
  // mainDom이 열려 있으면 상태창 루트(id=simst-<uid>)를 찾아 본체를 새로 그려 넣는다.
  // 쓰기는 SafeElement가 DOMPurify로 새니타이즈한다. 반영 여부를 되읽어 확인하고,
  // 실패면 false를 돌려 호출자가 "다음 메시지에서 갱신" 안내를 붙이게 한다.
  // [live-test] SafeElement innerHTML 대입이 실제 반영되는지 웹리스에서 확인 필요.
  let refreshNonce = 0; // 되읽기 검증용 일련번호 — 렌더마다 숨은 스팬에 박아 "내가 쓴 판"임을 확인
  /**
   * 메시지 파이프라인이 붙이는 x-risu- 접두를 우리가 붙인다 — 제자리 쓰기는 파이프라인을 안 탄다 (v0.86.5 실사고: 접두 없이 갈아 끼우면
   * 이미 접두된 CSS와 안 맞아 상태창이 통짜 글로 깨진다). x-risu-·hljs로 시작하면 그대로라 거듭 태워도 같다. <style>의 선택자도 같이 (v1.49.1)
   */
  function chatPrefix(html) {
    const add = (c) => (/^(x-risu-|hljs)/.test(c) ? c : 'x-risu-' + c);
    return html.replace(/<style>([\s\S]*?)<\/style>/g, (_, css) => `<style>${css.replace(/[^{}]+(?=\{)/g, (sel) => (/^\s*@/.test(sel) ? sel : sel.replace(/\.(-?[A-Za-z_][\w-]*)/g, (m, c) => '.' + add(c))))}</style>`)
      .replace(/class="([^"]*)"/g, (_, cls) => `class="${cls.split(/\s+/).filter(Boolean).map(add).join(' ')}"`);
  }

  // only (v1.59.0) = 고쳐 쓸 창의 번호들 — 저마다 제 스냅샷으로. css = 그 창에 이 봇의 CSS가 없을 수 있어 같이 싣는다
  async function refreshStatusDom(only = null, css = false) {
    if (!session || !schema || hitState !== 'on' || !hitDoc) return false;
    const used = [];
    try {
      // 지금 창만 찾는다 — 과거 창은 display 훅의 스냅샷 렌더가 진실이다(v1.14.8). 앵커보다 새 번호는 지금으로 본다(v1.5.1). 'start' = 새 채팅의 인사말 밑 (v1.49.0).
      // ⚠ 리수의 요소에는 id를 읽는 길이 없다 (v1.49.1 — 리수바드 1.1.9 확인). 전엔 없는 getId를 불러 매번 조용히 건너뛰었고, 상태창이 한 번도 제자리에서 안 바뀌었다
      const last = lastOutIndex >= 0 ? lastOutIndex : (histStates.size ? Math.max(...histStates.keys()) : -1);
      const uids = last >= 0 ? [0, 1, 2, 3].map((k) => String(last + k)) : ['start', 'guide', '0', '1', '2', '3'];
      if (only) uids.splice(0, uids.length, ...new Set(only.map(String)));
      const past = (uid) => liveFrom() >= 0 && Number(uid) < liveFrom();
      if (only) await Promise.all(uids.filter(past).map((uid) => histFetch(Number(uid))));
      const found = (await Promise.all(uids.map(async (uid) => (await vnList(hitDoc, `#simst-${uid}`, used)).filter(Boolean).map((el) => [uid, el])))).flat();
      let verified = false;
      for (const [uid, el] of found) {
        used.push(el);
        // 갱신 전에 지금 보고 있는 탭을 붙잡아 둔다 — 라디오를 새로 쓰면 checked가 기본
        // (첫 탭)으로 돌아가, 칩을 누를 때마다 보던 탭이 첫 탭으로 튕긴다 (v0.87.1 —
        // 탭이 13장이 되면서 실기에서 "누르면 상태창이 널뛴다"로 체감된 문제).
        let tabIdx = -1, folded = false;
        try {
          const cur = await el.querySelector('input:checked');
          used.push(cur);
          if (cur) {
            const tm = /(?:sim-tabin|mp-in)-(\d+)/.exec(String(await safeCall(cur, 'getClassName', 'className') ?? '')); // 템플릿 탭(mp-in)도 (v1.14.8 — 전엔 칩을 누를 때마다 첫 탭으로 튕겼다)
            if (tm) tabIdx = +tm[1];
          }
          const box = await el.querySelector('details');   // 접어 둔 상태창은 접힌 채로 (v1.49.1)
          used.push(box);
          folded = !!box && !(await box.matches('[open]'));
        } catch {}
        const old = past(uid) ? histStates.get(Number(uid)) || session.current : null;   // 지난 창 — 단추 없이 그 시점 값으로 (표시 훅과 같다)
        const html = old && Number(uid) === lastOutIndex ? asState(old, () => renderStatusHtml(schema, old, null, currentActionStates(), { includeStyle: css, uid, opens: statusOpens() }))
          : old ? renderStatusHtml(old === session.current ? schema : schemaForState(old), old, null, null, { includeStyle: css, uid, past: true })
          : renderStatusHtml(schema, session.current, lastChangeLog, currentActionStates(), uid === 'start' ? startOpts({ includeStyle: false }) : { includeStyle: css, uid, opens: statusOpens() });
        // 루트 껍데기는 이미 DOM에 있다 — 본체만 갈아 끼운다
        let inner = await inlineRaw(chatPrefix(html.replace(/^<div class="sim-status"[^>]*>/, '').replace(/<\/div>$/, '')));
        if (folded) inner = inner.replace(/<details open/, '<details');
        // 붙잡아 둔 탭을 되살린다 — 새 렌더의 checked(첫 탭)를 지우고 그 자리 라디오에 단다.
        // 탭 수가 줄어 자리가 사라졌으면(게이트 변화) 그냥 기본 첫 탭으로 둔다.
        if (tabIdx > 0 && new RegExp(`(?:sim-tabin|mp-in)-${tabIdx}[" ]`).test(inner)) {
          inner = inner.replace(/(<input[^>]*(?:sim-tabin|mp-in)-\d+[^>]*?) checked(>| )/g, '$1$2');
          inner = inner.replace(new RegExp(`(<input[^>]*(?:sim-tabin|mp-in)-${tabIdx}"[^>]*?)>`), '$1 checked>');
        }
        // 되읽기 검증 표식 — setInnerHTML은 기본 DOMPurify를 타서 마크업이 정규화된다
        // (실측: <details open> → open="") — 원문 앞부분 비교는 항상 어긋난다 (v0.87.1에서
        // 발견). 렌더마다 숨은 스팬에 일련번호를 박고 그게 되읽히는지로만 확인한다.
        // 이 스팬은 리수가 그 글을 다시 그릴 때도 쓸모가 있다 — 자식 수가 달라 리수가 조각을 견주지 않고 통째로 새로 그린다.
        const nonce = `x-risu-sim-refnonce-${++refreshNonce}`;
        inner += `<span class="${nonce}" style="display:none"></span>`;
        // 쓰기 직전에 한 번 더 — 번호를 고쳐 쓰는 중이면 그사이 리수가 이 자리를 다른 번호의 창으로 바꿔 그렸을 수 있다 (v1.59.0). 지난 창에 지금 값이 남았다
        try { if (await el.matches(`#simst-${uid}`) === false) continue; } catch { /* 물을 길이 없으면 그대로 */ }
        try {
          if (typeof el.setInnerHTML === 'function') await el.setInnerHTML(inner);
          else el.innerHTML = inner;
        } catch { continue; }
        // 되읽어 반영 확인 — 프록시가 쓰기를 조용히 버리는 환경이면 여기서 걸린다
        try {
          const back = String(await safeCall(el, 'getInnerHTML', 'innerHTML') ?? '');
          if (back.includes(nonce)) verified = true;
        } catch {}
      }
      return verified;
    } catch (e) { console.log('[simcore] 상태창 즉시 갱신 실패:', e.message); return false; }
    finally { vnFree(used); }
  }

  // ── 그림 주소 (v1.50.0) ── {{raw::이름}}은 리수가 메시지를 그릴 때 주소로 바꾼다. 우리가 화면에 바로 쓰는 글은 그 길을 안 타서, 카드에서 읽어 data 주소로 넣는다.
  const rawData = new Map(), RAW_NONE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';   // 없는 그림 — 투명한 점
  function rawUrl(name, card) {
    if (rawData.cha !== currentChaId) { rawData.clear(); rawData.cha = currentChaId; }
    if (!rawData.has(name)) rawData.set(name, (async () => {
      const list = (await card())?.additionalAssets || [], bare = (x) => assetsMod.stripImgExt(String(x ?? ''));
      const hit = list.find((a) => a?.[0] === name) || list.find((a) => bare(a?.[0]) === bare(name));
      const got = hit && Risuai.readImage ? await Risuai.readImage(hit[1]) : null;
      if (!got) return null;
      if (typeof got === 'string') return got.startsWith('data:') ? got : `data:image/webp;base64,${got}`;
      const b = got instanceof Uint8Array ? got : new Uint8Array(got);
      const kind = (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) ? 'audio/mpeg' : b[0] === 0x89 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpeg' : b[0] === 0x47 ? 'gif' : b[4] === 0x66 && b[5] === 0x74 ? 'avif' : 'webp';
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      return `data:${kind.includes('/') ? kind : `image/${kind}`};base64,${btoa(s)}`;   // 표정 소리(mp3)도 이 길로 (v1.50.1)
    })().catch((e) => { console.log('[simcore] 그림 읽기 실패:', name, e.message); rawData.delete(name); return null; }));
    return rawData.get(name);
  }
  async function inlineRaw(html) {
    const names = [...new Set([...html.matchAll(/\{\{raw::([^{}]+)\}\}/g)].map((m) => m[1]))];
    if (!names.length) return html;
    let read = null;   // 카드는 통째로 온다 — 그림이 스무 장이어도 한 번만 읽는다 (v1.59.0)
    const urls = new Map(await Promise.all(names.map(async (n) => [n, await rawUrl(n, () => (read ??= Risuai.getCharacter()))])));
    return html.replace(/\{\{raw::([^{}]+)\}\}/g, (_, n) => urls.get(n) || RAW_NONE);
  }

  // ── 이미 그려진 인사말 (v1.49.1) ── 플러그인이나 스키마를 막 넣은 채팅에서는 인사말이 벌써 그려져 있고, 리수는 훅이 새로 달려도 다시 안 그린다.
  // 그래서 처음 받은 사람은 채팅을 나갔다 들어와야 상태창을 봤다. 클릭 조작 권한이 있으면 리수가 그리는 칸(painter) 바깥에 끼운다 —
  // 안에 끼우면 리수가 다음에 견줘 그릴 때 헷갈린다. 리수가 제 손으로 그리거나 첫 말을 보내면 뺀다.
  let startBoxed = false, startBoxing = false;   // startBoxing — 그림을 읽는 사이 한 번 더 불려도 둘이 끼우지 않게 (v1.50.0)
  async function startBox() {
    if (startBoxing || hitState !== 'on' || !hitDoc) return;
    const want = !!session && schema?.statusUI?.start === true && schema.statusUI.mode !== 'off' && viewLen === 0 && !turnLocked();
    if (!want && !startBoxed) return;
    const used = [];
    startBoxing = true;
    try {
      const mine = (await vnList(hitDoc, '[class*="sim-startbox"]', used)).filter(Boolean);
      used.push(...mine);
      const own = want && await hitDoc.querySelector('[data-painter-body] #simst-start');
      if (own) used.push(own);
      if (!want || own) { await Promise.all(mine.map((el) => el.remove())); startBoxed = false; return; }
      if (mine.length || Date.now() - startDrawn < 3000) return;   // 훅이 막 그려 준 것이 화면에 들어오는 중이다
      const body = await hitDoc.querySelector('[data-chat-index="-1"] [data-painter-body]'), at = body && await body.getParent();
      used.push(body, at);
      if (!at) return;
      const box = await hitDoc.createElement('div');
      used.push(box);
      await box.addClass('x-risu-sim-startbox');
      // 상자로 한 겹 싼다 — 맨 앞의 <style>은 DOMPurify가 머리로 보내 버린다
      await box.setInnerHTML(`<div>${await inlineRaw(chatPrefix(renderStatusHtml(schema, session.current, null, currentActionStates(), startOpts())))}</div>`);
      startBoxed = true;
      await at.appendChild(box);
    } catch (e) { console.log('[simcore] 인사말 밑 상태창 끼우기 실패:', e.message); }
    finally { startBoxing = false; vnFree(used); }
  }
  /** 조금 뒤에 본다 — 리수가 같은 인사말을 그리는 중일 수 있다. 늦게 그려지는 화면을 위해 한 번 더 */
  function startBoxSoon() {
    if (schema?.statusUI?.start !== true && !startBoxed) return;
    for (const ms of [700, 3500]) setTimeout(() => { startBox().catch(() => {}); }, ms);
  }

  // ── 첫 화면의 [시작] · [게임 방법] (v1.50.0) ── 설계 docs/design-바이오로이드-첫화면.md
  /** [시작] — 첫 말을 대신 보낸다. 못 보내는 연결이면 직접 보내라고 알려 준다 */
  async function startGo() {
    await aimView();
    if (!inView()) return;
    const tell = async (t) => { try { await Risuai.alert(t); } catch {} };
    if (chatSending()) { if (Date.now() - chatSent > 1500) await tell(TURN_BUSY_MSG); return; }   // 두 번 눌린 것은 조용히
    if (viewLen !== 0) {   // [이대로 시작]을 눌렀는데 답이 못 온 채 게임 방법이 남아 있다 — 전엔 아무 말이 없었다 (v1.59.0)
      if (vnFs?.guide) await tell('첫 말은 벌써 보냈어요. 답이 안 왔으면 [그만 보기]로 닫고, 입력창을 비운 채 보내기를 눌러 답을 다시 받아 주세요.');
      return;
    }
    if (turnBusy) { await tell(TURN_BUSY_MSG); return; }
    const text = String(engine.renderTemplate(schema.statusUI?.startText || '시작', engine.makeLookup(schema, session.current.vars))).trim();
    trySendChat(text).then((why) => (why ? tell(`지금 연결에서는 대신 보낼 수 없어요. 고른 것은 그대로 적용돼 있으니, 입력창에 아무 말이나 적어 보내면 시작해요.\n\n예: ${text}`) : null));   // 기다리지 않는다 — trySendChat
  }

  // [게임 방법] — 인물이 VN 무대에서 기능을 알려 준다. 보통 메시지와 같은 틀(renderVnMessage)을 0번으로 그려 인사말 곁에 끼우고 전체화면으로 연다.
  // 저장되는 글이 아니고 AI도 안 부른다. 닫거나 채팅을 옮기면 걷고, [시작]을 누르면 첫 글이 설 때까지 그 자리에 둔다.
  let guideBusy = false, guideTimer = null;
  async function guideDrop() {
    clearInterval(guideTimer); guideTimer = null;
    if (!hitDoc) return;
    const used = [];
    try { const mine = (await vnList(hitDoc, '[class*="sim-guidebox"]', used)).filter(Boolean); used.push(...mine); await Promise.all(mine.map((el) => el.remove())); }
    catch (e) { console.log('[simcore] 게임 방법 걷기 실패:', e.message); } finally { vnFree(used); }
  }
  async function guideHit(op) { if (op === 'go') await startGo(); else await vnFsOff(); }   // 걷기는 vnFsOff가 close로 부른다
  async function guideOn() {
    const base = vnMod.vnConfig(schema);
    if (guideBusy || !base || !session || !hitDoc || viewLen !== 0) return;
    const lookup = engine.makeLookup(schema, session.current.vars), used = [];
    const text = startMod.guideText(schema, lookup, (t) => String(engine.renderTemplate(t, lookup)));
    if (!text) return;
    guideBusy = true;
    const wait = async (on) => { for (const el of (await vnList(hitDoc, '[class*="sim-hitstart-guide"]', used)).filter(Boolean)) { used.push(el); await vnSetClass(el, 'sim-wait', on); } };
    try {
      await wait(true).catch(() => {});   // 그림을 읽는 동안 — 눌린 것이 보이게
      if (vnFs) await vnFsOff();
      await guideDrop();
      const [assets, chatEl] = await Promise.all([vnAssetIndex(), hitDoc.querySelector('.default-chat-screen')]);
      const pin = await vnMeasure(chatEl, used), end = vnScene(schema, base, session.current), mem = vnMem();
      const buttons = [{ key: 'guide_go', kind: 'guide', tab: 'go', label: '이대로 시작', icon: '▶' }, { key: 'guide_off', kind: 'guide', tab: 'off', label: '그만 보기', icon: '✕' }, ...utilButtonSpecs()];
      const r = vnMod.renderVnMessage(text, {
        cfg: base, n: 0, assetSet: assets.set, picks: assets.picks, packs: schema.assets?.packs || [],
        startWords: end.words, startPlace: end.place, endWords: end.words, endPlace: end.place, startSky: end.sky, endSky: end.sky, startTune: end.tune, endTune: end.tune,
        cueScenes: (specs) => { let s = session.current; return specs.map((x) => vnScene(schema, base, s = vnMod.cueState(schema, base, s, x))); },
        prevChars: [], statusHtml: renderStatusHtml(schema, session.current, null, null, { includeStyle: true, uid: 'guide', opens: statusOpens() }), buttons, fsOk: true,
        at: { i: 0, age: 0 }, fresh: true, fs: pin ? { pin: { left: pin.left, top: pin.top, width: pin.width, height: pin.height }, center: base.layout === 'center', paged: true } : null,
      });
      const html = await inlineRaw(chatPrefix(r.html.replace(/<div class="sim-vn-inline">[\s\S]*?<\/div>/g, '')));
      if (!session || viewLen !== 0 || mem !== vnMem()) return;   // 그림을 읽는 사이 채팅이 바뀌었다
      const body = await hitDoc.querySelector('[data-chat-index="-1"] [data-painter-body]'), at = (body && await body.getParent()) || chatEl;
      used.push(body, at);
      if (!at) return;
      const box = await hitDoc.createElement('div');
      used.push(box);
      await box.addClass('x-risu-sim-guidebox');
      await box.setInnerHTML(`<div>${html}</div>`);
      vnKeep(mem.pages, 0, r.pages); vnKeep(mem.at, 0, { i: 0, t: Date.now(), sig: null, done: false, ring: Date.now() });   // 첫 그림의 소리도 (v1.50.1)
      vnKeep(mem.btns, 0, buttons);
      await at.appendChild(box);
      await vnFsOn({ paged: true, guide: guideHit, close: guideDrop });
      guideTimer = setInterval(async () => { const seen = []; try { if ((await vnFrames(seen)).some((f) => f.n > 0 && !/sim-vn-wait/.test(f.cls))) { if (vnFs) vnFs.close = null; await guideDrop(); } } catch { /* 다음에 다시 본다 */ } finally { vnFree(seen); } }, 1000);
    } catch (e) { console.log('[simcore] 게임 방법 열기 실패:', e.message); await guideDrop(); }
    finally { await wait(false).catch(() => {}); vnFree(used); guideBusy = false; }
  }
  async function onStartHit(op) { if (op === 'go') await startGo(); else await guideOn(); }

  // ⚠ 스캔은 병렬로 (v0.87.1). 예전엔 후보마다 at(i)·getBoundingClientRect를 **차례로**
  // await했다 — RPC 한 왕복씩 n번. 액션이 80개를 넘고(아이돌 v0.87.0) 상태창이 메시지마다
  // 그려지니 후보가 수백 개가 되고, 클릭 한 번에 몇 초씩 걸려 "버튼이 안 눌린다"로 체감됐다
  // (실기 제보 세 번째만에 잡음). 전 후보의 좌표를 한꺼번에 띄우면 왕복 시간이 겹쳐서
  // 전체가 한 왕복 수준으로 줄고, className은 명중한 것만 읽는다.
  // 스캔이 도는 동안 온 클릭은 버린다 — 밀린 스캔이 줄줄이 도는 것보다 낫다.
  // ⚠ 잠금에는 기한이 있다 (v1.34.0) — 리수의 답이 한 번이라도 끊기면 전엔 잠금이 영영 안 풀려 모든 단추가 먹통이 됐다(새로고침해야 풀렸다).
  // 자리를 찾는 동안은 2.5초(전체화면 1.2초), 단추가 일하는 동안(알림창을 닫을 때까지 기다리기도 한다)은 30초. 기한이 지난 옛 클릭은 뒤늦게 답이 와도 아무 일도 안 한다.
  const HIT_SCAN_MS = 2500, HIT_ACT_MS = 30000;
  let hitScan = null;   // 지금 처리 중인 클릭 { until }
  const HIT_HOME = ':is([data-chat-index],.chattext,[data-plugin-chat-panel])', HIT_ANY = '[class*="sim-hit"]';
  /**
   * 단추를 찾을 상자 (v1.59.0) — 눌린 글 하나, 또는 조작줄. null = 우리 것이 아닌 것을 눌렀다.
   * 좌표만으로는 입력창이나 리수가 띄운 창에 **덮인** 단추도 그 자리에 있다 — 입력창을 눌렀는데 밑에 깔린 액션이 켜졌다. 마우스가 무엇 위에 있는지(:hover) 물어 가린다.
   * 누르자마자 마우스를 옮긴 사람의 클릭은 안 버린다: 마우스가 벌써 딴 데 있으면(손가락이면 아예 없으면) 예전처럼 화면 전체에서 찾는다. 물을 길이 없는 리수도 그렇게.
   */
  async function hitBox(x, y, used) {
    const one = async (root, q) => { const el = await root.querySelector(q); used.push(el); return el; };
    const at = async (el) => { const r = el && await el.getBoundingClientRect(); return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    try {
      for (let again = false; ; again = true) {
        const home = await one(hitDoc, `${HIT_HOME}:hover`);
        if (await at(home)) return home;
        const over = await hitDoc.querySelectorAll(':hover'), n = await over.length(), leaf = n ? await over.at(n - 1) : null;   // 바깥부터 안쪽 차례 — 끝이 마우스 바로 밑의 것
        used.push(over, leaf);
        if (!(await at(leaf)) || await one(hitDoc, `${HIT_ANY}:hover`)) return hitDoc;
        if (await one(leaf, HIT_ANY)) return leaf;   // 상자의 빈 데 — 그 안의 단추만 본다
        if (again) return null;
        await new Promise((ok) => setTimeout(ok, 24));   // 마우스를 옮기자마자 누르면 한 프레임 늦게 안다
      }
    } catch { return hitDoc; }
  }
  async function onDocClick(ev) {
    if (hitScan && Date.now() < hitScan.until) return;
    if (hitScan) { console.log('[simcore] 앞 클릭의 답이 끊겨 잠금을 풀었다'); if (vnFs) vnFs.lost = (vnFs.lost || 0) + 1; }
    const mine = hitScan = { until: Date.now() + (vnFs ? 1200 : HIT_SCAN_MS) }, used = [];   // 전체화면은 살필 것이 적어 보통 0.1초 안에 끝난다
    const act = async (job, ms = HIT_ACT_MS) => { if (hitScan !== mine) return; mine.until = Date.now() + ms; await job(); };
    try {
      if (!session || !schema || !hitDoc || panelVisible) return; // 우리 전체화면 패널이 덮는 동안은 무시
      if ((ev.button ?? 0) !== 0) return;
      const redo = vnFs?.redo?.box, over = vnFs?.over;
      if (redo && ev.clientX >= redo.left && ev.clientX <= redo.left + redo.width && ev.clientY >= redo.top && ev.clientY <= redo.top + redo.height) {   // ↻ 리롤 — 리수의 단추가 벌써 눌렸다. 글이 바뀌는 중이라 화면에 묻지 않고 메뉴만 접는다 (v1.60.0)
        vnFs.menu = false;
        await vnRedoOff(vnFs);
        await vnSync();
        return;
      }
      if (over) { vnFs.over = null; if (await over) return; }
      const root = vnFs ? await vnHitRoot(ev.clientX, ev.clientY, used) : await hitBox(ev.clientX, ev.clientY, used);   // VN 전체화면이면 눌린 칸 하나만 (v1.29.0)
      if (!root && vnFs) { await vnTurn(1); return; }   // 대사창 — 다음 자리로 (v1.33.0)
      const els = root ? await root.querySelectorAll(HIT_ANY) : [];
      used.push(els);
      const n = typeof els.length === 'function' ? await els.length() : els.length;
      // 진단 보강: 후보가 0일 때 "상태창/조작줄이 화면에 있기나 한가"까지 같이 남긴다 —
      // 빈 채팅에서 눌러 보고 "안 된다"로 읽는 사고를 진단 줄이 스스로 걸러 준다
      let stCnt = null, stripCnt = null;
      if (!n) try {
        const st = await hitDoc.querySelectorAll('[class*="sim-status"]'), sp = await hitDoc.querySelectorAll('[data-plugin-chat-panel]');
        used.push(st, sp);
        stCnt = typeof st.length === 'function' ? await st.length() : st.length;
        stripCnt = typeof sp.length === 'function' ? await sp.length() : sp.length;
      } catch {}
      hitLastClick = { x: ev.clientX, y: ev.clientY, cand: n, st: stCnt, strip: stripCnt, hit: null };
      if (!root) return;   // 입력창 · 리수가 띄운 창 · 옆 메뉴
      const inside = (await Promise.all(Array.from({ length: n }, async (_, i) => {
        try {
          const el = typeof els.at === 'function' ? await els.at(i) : els[i];
          if (!el) return null;
          used.push(el);
          const r = await el.getBoundingClientRect();
          if (!r || !(r.width > 0) || !(r.height > 0)) return null; // 접혀 있거나 화면에 없는 요소
          if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return null;
          return el;
        } catch { return null; }
      }))).filter(Boolean);
      for (const el of inside) {
        const hit = decodeHitClass(await safeCall(el, 'getClassName', 'className'));
        if (!hit) continue;
        hitLastClick.hit = hit;
        if (hit.kind === 'action') await act(() => onActionButton(hit.id));
        else if (hit.kind === 'open') await act(() => onOpenHit(hit.key));
        else if (hit.kind === 'choice') await act(async () => { if (!(vnFs && await castSkip(vnFs))) await onChoiceClick(hit.idx); });   // 연출이 덮고 있으면 그것부터 끝낸다 (v1.71.0)
        else if (hit.kind === 'suggest') await act(async () => { onSuggestionClick(hit.idx).catch((e) => console.log('[simcore] 제안 칩 오류:', e.message)); });   // 답이 다 올 때까지 기다리지 않는다 (v1.59.0)
        else if (hit.kind === 'start') await act(() => onStartHit(hit.op));   // 첫 화면 (v1.50.0)
        else if (hit.kind === 'aux') redoAux().then(async (r) => { if (!r.ok && !r.told) { try { await Risuai.alert(r.why); } catch { /* 알림 없는 판 */ } } });   // [🔄 다시 반영] (v1.58.0) — 모델을 기다리는 동안 다른 단추를 안 막는다
        else if (hit.kind === 'vn') await act(() => vnOnHit(hit), hit.op === 'btn' ? HIT_ACT_MS : HIT_SCAN_MS);   // 전체화면 켜고 끄기에는 기다릴 알림창이 없다
        return; // 첫 명중 하나만
      }
      if (vnFs && root !== hitDoc && /sim-vn-stage|cfx-end/.test(String(await safeCall(root, 'getClassName', 'className') ?? ''))) await vnTurn(1);   // 무대의 빈 곳
    } catch (e) { console.log('[simcore] 클릭 처리 오류:', e.message); }
    finally { vnFree(used); if (hitScan === mine) hitScan = null; }
  }

  // 제안 칩 클릭 (v0.43) — 그 문장을 유저 메시지로 바로 전송한다 (공식 sendChat API, 전용 권한 1회).
  // 전송이 막힌 환경(플러그인 프로바이더 메인 모델·권한 거부·API 부재)에서는 **클립보드 복사**로
  // 강등한다 (v0.43.3) — "담아주기" API가 리수에 없어서, 복사 + 붙여넣기가 가장 가까운 근사치다.
  // 클립보드까지 막힌 iframe 환경이면 1회 안내 후 표시 전용. 실패는 조용히 죽이지 않는다.
  let sendChatDenied = false;      // 전송 불가 확정 → 클릭 = 복사 모드
  let sugClipboardBlocked = false; // 복사도 불가 확정 → 표시 전용
  let sugCopied = -1;              // 방금 복사된 제안 번호 (칩에 ✓ 표시)
  let lastSugSig = '';             // 제안 목록 서명 — 갈리면 ✓ 리셋
  let sugNotice = null;            // 진단용 — 마지막 제안 클릭의 결말
  async function copySuggestion(idx, text, firstTime) {
    try {
      await navigator.clipboard.writeText(text);
      sugCopied = idx;
      sugNotice = '복사됨';
      console.log('[simcore] 제안 복사:', text);
      if (firstTime) {
        try { await Risuai.alert('이 환경에선 리수가 플러그인의 자동 전송을 막아서, 대신 문장을 복사해 드려요 — 입력창에 붙여넣어 쓰세요.'); } catch {}
      }
      try { await updateControlStrip(); } catch {}
    } catch (e) {
      sugClipboardBlocked = true;
      sugNotice = '복사 불가: ' + e.message;
      console.log('[simcore] 클립보드 접근 불가:', e.message);
      try { await Risuai.alert('전송도 클립보드도 막힌 환경이라 자동으로 못 옮겨요 — 칩의 문장을 보고 따라 입력해 주세요.'); } catch {}
      try { await updateControlStrip(); } catch {}
    }
  }
  async function onSuggestionClick(idx) {
    const was = session;
    await aimView();
    if (!inView() || !sameChat(was, session)) return;   // 앞 채팅의 제안이다 (v1.59.0)
    const sug = session?.current?.meta?.suggestions || [];
    const text = sug[idx];
    if (!text) return;
    const known = sendChatDenied;
    if (await trySendChat(text) !== 'denied') return;
    if (!known) await copySuggestion(idx, text, true);
    else if (!sugClipboardBlocked) await copySuggestion(idx, text, false);
  }
  let chatSent = 0;   // 대신 보내고 답을 기다리기 시작한 때 (v1.59.0)
  const chatSending = () => Date.now() - chatSent < 120000;   // 리수의 답이 끊겨도 2분이면 다시 보낼 수 있게
  /**
   * 유저의 말로 보낸다 → null = 보냈다 · 'denied' = 이 환경에선 못 보낸다 · 'busy' = 앞에 보낸 것이 아직 안 끝났다 · 그 밖의 글 = 지금만 안 되는 까닭.
   * ⚠ 리수의 sendChat은 **생성이 끝나야** 돌아온다 — 클릭 처리에서 기다리면 그동안 모든 단추가 먹통이다(최대 30초, v1.59.0). 띄워 두고 돌아갈 것
   */
  async function trySendChat(text) {
    if (sendChatDenied) return 'denied';
    if (chatSending()) return 'busy';
    if (typeof Risuai.sendChat !== 'function') {
      sendChatDenied = true;
      sugNotice = '전송 API 없음 (이 리수 버전)';
      return 'denied';
    }
    const mine = chatSent = Date.now();
    try {
      console.log('[simcore] 대신 전송 시도:', text);
      const ok = await Risuai.sendChat(text);
      if (ok === false) {
        sendChatDenied = true;
        sugNotice = '전송 권한 거부됨';
        return 'denied';
      }
      sugNotice = '전송됨';
      console.log('[simcore] 대신 전송:', text);
      return null;
    } catch (e) {
      // 메인 모델이 플러그인 프로바이더(게이트웨이류)면 리수가 플러그인 전송을 정책적으로 막는다.
      if (String(e.message).includes('plugin-based model')) {
        sendChatDenied = true;
        sugNotice = '전송 차단 (플러그인 프로바이더 모델)';
        return 'denied';
      }
      // 생성 중(doingChat) 등 일시적 실패 — 진단 줄에만 남긴다
      sugNotice = '실패: ' + e.message;
      console.log('[simcore] 대신 전송 불가:', e.message);
      return e.message || '실패';
    } finally { if (chatSent === mine) chatSent = 0; }   // 2분이 지나 새로 보낸 것이 있으면 그것의 잠금은 안 푼다
  }

  // 클릭으로 갈림길 고르기 — /선택 명령과 같은 검증(pickChoice)·같은 기록 경로.
  // 기록만 하고 집행은 다음 전송이 한다 (효과식 rand·변화 로그·리롤 안정이 거기 있다).
  async function onChoiceClick(idx) {
    const was = session;
    await aimView();
    if (!inView() || !sameChat(was, session)) return;   // 앞 채팅의 갈림길이다 (v1.59.0)
    if (turnBusy) { try { await Risuai.alert(TURN_BUSY_MSG); } catch {} return; }
    const v = engine.pickChoice(schema, session.current, idx);
    if (!v.ok) { try { await Risuai.alert(`선택 — ${v.reason}`); } catch {} return; }
    session.current.meta = { ...session.current.meta, pendingChoicePick: idx };
    if (vnFs) await vnSync().catch(() => {});   // 대사창의 것 (v1.71.0)
    try { await refreshStatusDom(); } catch {}   // 누른 자리에 고른 표시를 (v1.70.1) — 전엔 조작줄만 바뀌어 안 눌린 줄 알았다
    await persistCurrent();
    console.log('[simcore] 갈림길 클릭 선택:', idx + 1, v.label);
    await syncControls();
    if (panelBuilt) renderPanel();
  }

  // ── 조작줄 — 입력창 위 도킹 패널 (setChatPanel) ─────────────────────────
  // 무장된 액션·걸린 갈림길을 항상 보이는 자리에 요약한다. 클릭 피드백이자
  // "지금 전송하면 뭐가 반영되나"의 답. 여기 칩들도 같은 히트테스트로 눌린다
  // (setChatPanel은 class에 x-risu- 접두가 안 붙는다 — decodeHitClass가 양쪽 다 읽는다).
  // 보여줄 게 없으면 패널 자체를 없앤다 (null = 제거).
  const GREET_LOST = '이 카드의 첫 메시지가 비어 있어 시작 화면을 못 띄웠어요.';
  async function updateControlStrip() {
    try {
      if (!session || !schema) { await Risuai.setChatPanel(null, { id: 'simcore-strip' }); return; }
      const armed = currentActionStates().filter((s) => s.armed);
      const ev = engine.pendingChoiceEvent(schema, session.current); // 스키마 갈림길·보조 갈림길(v1.8.0) 공용
      const pick = session.current.meta.pendingChoicePick;
      const chip = 'display:inline-block;margin:2px 4px 2px 0;padding:2px 9px;border:1px solid rgba(128,128,128,.45);border-radius:9px;font-size:.85em;cursor:pointer';
      let html = '';
      // 보조가 답하지 못한 응답 (v1.58.0) — 본문은 멀쩡히 와서 말해 주지 않으면 모른다
      const miss = session.current.meta.auxMiss ?? (swiped ? { kind: 'swipe' } : null), box = 'margin:2px 0 4px;padding:6px 10px;border:1px solid #d9a14a;border-radius:9px;font-size:.88em;line-height:1.55';
      if (auxRedo && sameChat(auxRedo.sess, session)) html += `<div style="${box}">⏳ 이 응답을 상태창에 반영하는 중이에요…</div>`;
      else if (miss) {
        const t = engine.auxMissText(miss, { vars: schema.vars.length > 0 }), byHand = ['bridge', 'blocked', 'switch'].includes(miss.kind);   // 단추로 못 받는 까닭들
        html += `<div style="${box}">⚠ <b>${escapeText(t.title)}</b> ${escapeText(t.why)}`
          + (byHand ? '' : hitState === 'on' ? ` <span class="sim-hit sim-hitaux-again" style="${chip};border-color:#d9a14a">🔄 다시 반영</span>`
            : ' <span style="opacity:.8">(⚙ SimCore 패널 [현황]의 [마지막 응답 다시 반영])</span>') + '</div>';
      } else if (auxRedoNote) html += `<div style="opacity:.8;font-size:.85em">${escapeText(auxRedoNote)}</div>`;
      if (greetLost() && viewLen === 0 && session.sent == null) {   // 시작 화면이 말없이 안 뜨던 것 (v1.78.2)
        const opens = hitState === 'on' ? statusOpens() || [] : [];
        html += `<div style="${box}">⚠ <b>${GREET_LOST}</b> 캐릭터 설정의 [첫 메시지]에 아무 글이나 적으면 바로 나와요.`
          + (opens.length ? ` 지금은 여기서 준비할 수 있어요: ${opens.map((o) => `<span class="sim-hit sim-hitopen-${openToken(o.key)}" style="${chip};border-color:#d9a14a">${escapeText(`${o.icon || ''} ${o.label || ''}`.trim())}</span>`).join('')}` : '') + '</div>';
      }
      if (ev && !vnAsks()) {   // VN 전체화면에서는 대사창이 띄운다 (v1.71.0)
        html += `<div><span style="opacity:.65;font-size:.8em">${ev.live ? escapeText(`${ev.icon} ${ev.label}`) : '⌛ 선택'}</span> `;
        ev.choices.forEach((c, i) => {
          const ok = engine.pickChoice(schema, session.current, i).ok;
          const picked = pick === i;
          const cls = picked || !ok ? '' : ` class="sim-hit sim-hitchoice-${i}"`;
          const mark = picked ? '✅ ' : (ok ? '' : '🔒 ');
          const extra = picked ? ';border-color:#7fc78a;cursor:default' : (ok ? '' : ';opacity:.45;cursor:default');
          html += `<span${cls} style="${chip}${extra}">${mark}${i + 1}. ${escapeText(String(c.label ?? ''))}</span>`;
        });
        html += pick != null ? '<span style="opacity:.6;font-size:.8em">전송하면 반영</span>' : '';
        html += '</div>';
      }
      if (armed.length) {
        html += '<div><span style="opacity:.65;font-size:.8em">⚡ 준비된 행동</span> ';
        for (const s of armed) {
          html += `<span class="sim-hit sim-hitact-${s.id}" style="${chip};border-color:#c8a050">${escapeText(s.label)} ✕</span>`;
        }
        html += '<span style="opacity:.6;font-size:.8em">전송하면 반영 · 누르면 해제</span></div>';
      }
      // 다음 행동 제안 (v0.43) — 보조 AI가 만든 "다음 인풋" 후보. 누르면 그대로 전송된다.
      // 전송이 막힌 환경은 클릭 = 복사(✓ 표시), 클립보드까지 막히면 표시 전용 (v0.43.3).
      const sugs = session.current.meta.suggestions || [];
      // 제안이 갈리면 ✓(복사됨) 표시를 리셋한다 — 지난 턴 표시가 새 칩에 남으면 안 된다
      const sugSig = sugs.join('|');
      if (sugSig !== lastSugSig) { lastSugSig = sugSig; sugCopied = -1; }
      if (sugs.length) {
        const dead = sendChatDenied && sugClipboardBlocked; // 아무 조작도 못 하는 환경
        html += '<div><span style="opacity:.65;font-size:.8em">💡 다음 행동</span> ';
        sugs.forEach((t, i) => {
          const cls = dead ? '' : ` class="sim-hit sim-hitsug-${i}"`;
          const mark = sendChatDenied && sugCopied === i ? '✓ ' : '';
          html += `<span${cls} style="${chip}${dead ? ';cursor:default' : ''}${mark ? ';border-color:#7fc78a' : ''}">${mark}${escapeText(t)}</span>`;
        });
        const hint = dead ? '전송·복사가 막힌 환경 — 보고 따라 입력'
          : sendChatDenied ? '누르면 복사 — 입력창에 붙여넣기'
          : '누르면 그대로 전송';
        html += `<span style="opacity:.6;font-size:.8em">${hint}</span></div>`;
      }
      await Risuai.setChatPanel(html || null, { id: 'simcore-strip' });
    } catch (e) { console.log('[simcore] 조작줄 갱신 실패:', e.message); }
  }

  /** 현재 채팅의 마지막 char 메시지 인덱스 (없으면 -1) — 상태 앵커·복원 기준점 */
  async function lastCharIndex(chaIdx, chatIdx) {
    try {
      const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      return lastReplyAt(chat?.message);
    } catch {}
    return -1;
  }

  // ── CBS 호환 미러링: chat.scriptstate['$'+id] ─────────────
  // 그 자리에 다른 채팅이 와 있으면 적지 않는다 (v1.59.0). edit = 같은 쓰기에 얹어 고칠 것. 반환: 적었나
  async function mirrorVars(chaIdx, chatIdx, sess = session, edit = null) {
    try {
      const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      if (!chat || !sess?.current || !isChatOf(sess, chat) || !await canWrite()) return false;
      chat.scriptstate = chat.scriptstate || {};
      for (const [id, val] of Object.entries(sess.current.vars)) {
        chat.scriptstate['$' + id] = String(val); // 채팅 변수는 문자열 규약
      }
      if (edit) edit(chat);
      await Risuai.setChatToIndex(chaIdx, chatIdx, chat);
      return true;
    } catch (e) {
      console.log('[simcore] 미러링 실패:', e.message);
      return false;
    }
  }
  /** 채팅 변수를 **보낸 채팅에** 적는다 (v1.59.0). 기다리는 사이 앞 글을 지워 자리가 당겨졌으면(t.off) 마커 번호도 */
  async function mirrorTurn(t) {
    let clean = false;
    const sess = viewing(t) ? session : t.sess, edit = (chat) => { if (fixMarkers(chat.message, t.off) && viewing(t)) drawn.clear(); clean = markerPairs(chat.message).every((p) => p.n === p.i); };
    if (!(await mirrorVars(t.chaIdx, t.chatIdx, sess, edit)) && await turnSpot(t)) await mirrorVars(t.chaIdx, t.chatIdx, sess, edit);   // 새 채팅 · 분기가 앞에 끼어들어 자리가 밀렸다
    t.off = null;
    const key = t.sess.store.p + ':realign';   // 새 응답이 섰고 번호도 다 맞다 — 되돌릴 원본이 없으니 이동 기록은 끝. 남겨 두면 다음에 지웠을 때 남의 번호로 읽는다
    if (clean && !['{}', null, undefined].includes(await t.sess.store.b.get(key))) await t.sess.store.b.set(key, '{}');
  }

  // ── 관리 패널 (플러그인 자체 iframe UI — 제약 없는 DOM) ────
  // (lastOutIndex 선언은 v1.0.4에 전환 감지 절 앞으로 이사 — 최초 로드가 앵커를 쓰게 됨)
  let panelBuilt = false;
  let panelVisible = false; // 전체화면 패널이 떠 있는 동안은 클릭 히트테스트를 쉰다
  let lastManualApply = { id: '', at: 0 };
  let auxRedoSure = 0, auxRedoSay = '';     // 패널의 [마지막 응답 다시 반영] — 두 번 누르기 · 마지막 결과 (v1.58.0)
  let presetAsk = null;                     // 진행 중인 채팅에서 누른 새 시작 프리셋 — 어디에 쓸지 묻는 중 { key: 채팅, id, sure } (v1.59.0)
  const FIRST_INSTALL_GUIDE_KEY = 'sim:ui:first-install-guide-dismissed';

  let panelDrawn = null, panelDrawnBusy = false;   // renderPanel이 마지막으로 그린 상태 · 그때 턴 중이었나 (v1.59.0)
  const busyNoted = new Set();

  /** 턴 중이면 그 자리에 알리고 true (금지 #24). 패널이 떠 있는 동안 리수 알림은 뒤에 가려진다(#6) — 글은 턴이 끝나면 redrawPanel이 지운다 */
  function turnBusyNote(el) {
    if (!turnBusy) return false;
    if (el) { el.hidden = false; el.textContent = TURN_BUSY_MSG; busyNoted.add(el); }
    return true;
  }
  /** 열려 있는 패널을 새 상태로 다시 그린다 — 쓰던 글과 커서는 그대로 */
  function redrawPanel() {
    const drafts = () => [...document.querySelectorAll('#sc-page-play [data-draft]')];
    const kept = drafts().filter((el) => el.value !== el.dataset.from || el === document.activeElement).map((el) => ({ k: el.dataset.draft, v: el.value === el.dataset.from ? null : el.value, on: el === document.activeElement, at: el.selectionStart }));
    if (!turnBusy) { for (const el of busyNoted) if (el.textContent === TURN_BUSY_MSG) el.textContent = ''; busyNoted.clear(); }   // 턴 중에 다시 그려도 까닭은 남는다
    renderPanel();
    for (const d of kept) {
      const el = drafts().find((x) => x.dataset.draft === d.k); if (!el) continue;
      if (d.v !== null) { el.value = d.v; el.dispatchEvent(new Event('input')); }
      if (d.on) { el.focus(); try { el.setSelectionRange(d.at, d.at); } catch { /* 고르기 칸 */ } }
    }
  }
  // 전엔 답이 와도 열린 패널에 옛 표가 남아, 거기서 ✕를 누르면 방금 얻은 물건까지 지워지고 [+1시간]이 시계를 뒤로 돌렸다 (v1.59.0).
  // 상태는 단계마다 새 객체로 갈리므로 객체만 대 본다 — 도는 값이 싸다
  const panelWatch = setInterval(() => {
    if (!panelVisible || !session || turnBusy || (panelDrawn === session.current && !panelDrawnBusy)) return;
    // 현황 표의 칸은 redrawPanel이 지킨다. 그 밖의 칸(시트 칸 · 프로필 이름)에 쓰는 중이면 벗어날 때까지 기다린다 — 다시 그리면 커서를 잃는다
    if (document.activeElement?.matches?.('textarea:not([data-draft]), input:not([data-draft], [type=checkbox], [type=file])')) return;
    try { redrawPanel(); } catch (e) { console.log('[simcore] 열린 패널 다시 그리기 실패:', e.message); }
  }, 1000);
  /** 되돌릴 수 없는 단추는 8초 안에 두 번 (v1.59.0) — 두 번째면 true, 첫 번째면 단추 글만 바꾼다 */
  function pressTwice(btn, text) {
    const off = () => { btn.textContent = btn.dataset.was; delete btn.dataset.sure; };
    if (btn.dataset.sure) { off(); return true; }
    const at = btn.dataset.sure = String(Date.now()); btn.dataset.was = btn.textContent; btn.textContent = text;
    setTimeout(() => { if (btn.dataset.sure === at) off(); }, 8000);
    return false;
  }

  async function getFirstInstallGuideDismissed() {
    try { return (await Risuai.pluginStorage.getItem(FIRST_INSTALL_GUIDE_KEY)) === '1'; }
    catch { return false; }
  }

  async function setFirstInstallGuideDismissed(value) {
    try { await Risuai.pluginStorage.setItem(FIRST_INSTALL_GUIDE_KEY, value ? '1' : '0'); }
    catch {}
  }

  // GitHub 업데이트 — 패널을 열면 로컬 표식만 읽는다. 확인할 때 받은 사본을 그대로 적용한다.
  let syncGithubCard = null;
  function bindGithubCard(download, clearFilePlan) {
    const el = (key) => document.getElementById('sc-gh-' + key);
    const address = el('url'), check = el('check'), apply = el('apply'), report = el('report');
    const publish = el('export'), note = el('note'), result = el('result');
    const changed = '봇이나 설정이 바뀌었어요. 현재 봇에서 다시 확인해 주세요.';
    const expired = '확인 시간이 지났어요. [업데이트 확인]을 다시 눌러 주세요.';
    let view, pending, timer;
    function say(target, text, status = '') {
      target.className = status ? 'status-' + status : '';
      target.textContent = text;
    }
    function reset() {
      clearTimeout(timer);
      pending = null;
      apply.hidden = el('cancel').hidden = true;
      say(report, '');
    }
    function lock(on) {
      check.disabled = publish.disabled = apply.disabled = address.disabled = note.disabled = on;
    }
    function guard() {
      if (turnBusy) throw new Error(TURN_BUSY_MSG);
      if (editorDiffersFromInstalled()) throw new Error('편집기에 적용하지 않은 작업본이 있어요. 편집 작업공간에서 먼저 정리해 주세요.');
    }
    function ensure(char) {
      if (!char?.chaId || !charKey || !charKey.startsWith(char.chaId + ':') || panelStatus.state !== 'ok')
        throw new Error('이 봇의 심코어를 먼저 불러오세요. 처음 설치할 때는 [번들 넣기]를 써 주세요.');
    }
    const snapshot = (char) => JSON.stringify([char.globalLore, char.customscript || []]);
    function assertSame(p, char) {
      guard();
      if (view !== p.view || char?.chaId !== p.id || charKey !== p.key || address.value !== p.input || snapshot(char) !== p.snapshot)
        throw new Error(changed);
      if (p.until && Date.now() > p.until) throw new Error(expired);
    }
    // 쓰기를 거부하고도 성공을 돌려주는 환경, 직후 잠깐 옛 값을 읽는 환경 양쪽을 다룬다.
    async function verify(written) {
      const wanted = snapshot(written);
      for (let i = 0; i <= 3; i++) {
        if (i) await new Promise(resolve => setTimeout(resolve, 350));
        const c = await Risuai.getCharacter();
        if (c?.chaId !== written.chaId) throw new Error('캐릭터가 바뀌어 결과를 확인하지 못했어요. 원래 카드에서 확인해 주세요.');
        if (snapshot(c) === wanted) return;
      }
      throw new Error('카드에서 새 번들을 확인하지 못했어요. 쓰기 권한과 [교체 되돌리기]를 확인해 주세요.');
    }
    function describe(source) {
      el('version').textContent = source ? '설치됨 · r' + source.rev : '처음 연결';
      el('source').textContent = source
        ? '배포처 · ' + decodeURIComponent(source.url.split('/').slice(3, 5).join('/')) + '　·　' + source.id
        : '신뢰하는 제작자의 파일만 확인하세요. 첫 적용 후 주소를 기억해요.';
    }
    el('cancel').onclick = reset;
    address.oninput = () => { reset(); say(result, ''); };
    check.onclick = async () => {
      if (check.disabled) return;
      reset();
      if (turnBusyNote(report)) return;
      const p = { view, key: charKey, input: address.value };
      lock(true);
      try {
        guard();
        const url = githubMod.rawUrl(p.input);
        const char = await Risuai.getCharacter();
        ensure(char);
        const current = githubMod.sourceOf(githubMod.baseOf(char.globalLore).schema);
        if (current && current.url !== url) throw new Error('연결한 배포처와 달라요. 주소가 바뀌었다면 새 파일을 확인하고 [번들 넣기]로 교체하세요.');
        p.id = char.chaId;
        p.snapshot = snapshot(char);
        assertSame(p, char);
        say(report, 'GitHub에서 번들을 확인하고 있어요…');
        const data = await githubMod.fetchBundle(Risuai, url);
        const bases = await bundleBases(char);
        assertSame(p, await Risuai.getCharacter());
        const plan = githubMod.prepare(char, data, url, validateSchema, bases[data?.id]);
        const revs = (plan.prev ? '현재 r' + plan.prev : '첫 연결') + ' → 배포 r' + plan.data.rev;
        if (plan.status !== 'new') {
          say(report, revs + (plan.status === 'current' ? ' · 최신 버전이에요.' : ' · 설치된 버전이 더 높아요.'), 'ok');
          return;
        }
        // 배포자가 쓴 내용은 자체 안내와 구분하고 HTML로 해석하지 않는다.
        const line = (text, cls = '') => {
          const node = document.createElement('div');
          node.textContent = text;
          node.className = cls;
          report.appendChild(node);
        };
        say(report, '');
        line(revs + '　·　' + plan.name, 'sc-gh-title');
        line(url, 'sc-gh-meta');
        line('번들 ID · ' + data.id + (plan.oldCrew || plan.newCrew ? '　·　배정 인원 ' + plan.oldCrew + '명 → ' + plan.newCrew + '명' : ''), 'sc-gh-meta');
        if (typeof data.note === 'string' && data.note.trim()) {
          line('제작자 변경 내역', 'sc-gh-label');
          line(data.note.trim().slice(0, 1000), 'sc-gh-changes');
        }
        const regex = data.regex ? '정규식 전체 교체 (' + data.regex.length + '개)' : data.regexAdd?.length ? '정규식 ' + data.regexAdd.length + '개 추가·갱신' : '정규식 유지';
        line('로어북 전체 교체 (' + data.lorebook.length + '개) · ' + regex, 'sc-gh-label status-warn');
        if (Object.values(bases).some(b => b.format === 2)) line('기존 조각은 업데이트 후 다시 넣어야 할 수 있어요.');
        line('직접 수정한 내용도 교체돼요. 자동 백업 후 적용합니다. 60초 안에 눌러 주세요.');
        pending = { ...p, data: plan.data, until: Date.now() + 60000 };
        apply.hidden = el('cancel').hidden = false;
        timer = setTimeout(() => { reset(); say(report, expired, 'warn'); }, 60000);
      } catch (e) {
        if (p.view === view) say(report, '확인 실패 · ' + e.message, 'bad');
      } finally { lock(false); }
    };
    apply.onclick = async () => {
      if (apply.disabled || !pending) return;
      const p = pending;
      reset();
      if (turnBusyNote(report)) return;
      lock(true);
      try {
        clearFilePlan();
        say(report, '기존 설정을 백업하고 적용하고 있어요…');
        const r = await bundleWholeApply(p.data, { check: c => assertSame(p, c), verify });
        if (r.ok) renderPanel();
        if (p.key === charKey || p.view === view) report.innerHTML = r.html;
      } catch (e) { say(report, '업데이트 실패 · ' + e.message, 'bad'); }
      finally { lock(false); }
    };
    // 제작용 원본에는 배포 표식을 덮어쓰지 않는다. 지난 발행 주소는 이 카드의 내보내기 기록에서만 꺼낸다.
    el('card').querySelector('details').ontoggle = async (ev) => {
      if (!ev.target.open) return;
      const start = view;
      try {
        const char = await Risuai.getCharacter();
        ensure(char);
        const prev = (await bundleRecipes(char, true)).find(r => r.kind === 'whole');
        if (start !== view || !prev?.url) return;
        const url = githubMod.rawUrl(prev.url);
        if (!address.value && !address.disabled) address.value = url;
        say(el('last'), '지난 배포 r' + prev.rev + ' · ' + url + ' (주소를 옮기면 기존 사용자는 새 파일을 직접 넣어야 해요.)');
      } catch (e) { if (start === view) say(el('last'), e.message, 'warn'); }
    };
    publish.onclick = async () => {
      if (publish.disabled || turnBusyNote(result)) return;
      reset();
      const start = view;
      lock(true);
      try {
        guard();
        const url = githubMod.rawUrl(address.value);
        const char = await Risuai.getCharacter();
        ensure(char);
        if (view !== start) throw new Error(changed);
        const r = await bundleExportWhole(char, { url, note: note.value });
        if (r.error) throw new Error(r.error);
        const now = await Risuai.getCharacter();
        if (view !== start || now?.chaId !== char.chaId || snapshot(now) !== snapshot(char)) throw new Error(changed);
        guard();
        const filename = decodeURIComponent(url.split('/').pop()).replace(/[<>:"|?*]/g, '_');
        download(r.data, filename);
        say(el('last'), '최근 내보내기 r' + r.data.rev + ' · ' + url);
        say(result, 'r' + r.data.rev + ' · ' + r.data.id + ' · ' + filename + '\n전체 로어북과 카드 정규식을 확인한 뒤 위 주소에 직접 올리세요. 봇과 저장소는 변경하지 않았어요.', 'ok');
      } catch (e) { say(result, '내보내기 실패 · ' + e.message, 'bad'); }
      finally { lock(false); }
    };
    return () => {
      const meta = panelStatus.state === 'ok' && session ? baseSchema?.meta : null;
      const key = JSON.stringify([charKey, meta?.bundleUpdate]);
      if (view === key) return;
      view = key;
      reset();
      address.value = note.value = '';
      say(el('last'), '');
      el('card').querySelector('details').open = false;
      say(result, '');
      try {
        const source = githubMod.sourceOf({ meta });
        describe(source);
        if (source) address.value = source.url;
      } catch (e) { describe(null); say(report, e.message, 'warn'); }
    };
  }

  function buildPanelSkeleton() {
    if (panelBuilt) return;
    panelBuilt = true;
    const style = document.createElement('style');
    style.textContent = `
      #sc-root button:hover { background:#24345c !important; border-color:#5b8def !important; }
      #sc-root button.primary:hover { background:#4370e8 !important; }
      #sc-root button.danger:hover { background:#4a1f2e !important; border-color:#d9596f !important; }
      #sc-root .chip button:hover { background:#4a1f2e !important; color:#f2aab6 !important; }
      /* 편집기(.sce) 버튼류 — 위 #sc-root button !important 전역 규칙이 id 특이도로 편집기
         탭 선택 표시·위험 버튼 색을 눌러 죽인다 (실기 제보: 어느 탭을 눌렀는지 안 보임). 여기서 되살린다 */
      #sc-root .sce .sce-tab { 
        border-bottom:none !important; }
      #sc-root .sce .sce-btn.sce-add:hover { color:#cfe0ff !important; }
      #sc-root .sce .sce-btn.sce-danger:hover { border-color:#d9596f !important; background:#331722 !important; color:#f2aab6 !important; }
      #sc-root .sc-navdiv { display:none; }
      /* 범주 캡션 (v0.70 메뉴 재편성) — 좁은 화면(가로 탭)에서는 자리만 먹어 숨긴다 */
      #sc-root .sc-navcat { display:none; }
      /* 넓은 화면 = 사이드바 내비 (데스크톱에서 노는 좌우 여백 활용).
         좁은 화면 = 위 기본값 그대로 상단 탭 — 모바일에서 변수 보정하러 들어온 유저를 깨지 않는다. */
      @media (min-width: 920px) {
        #sc-root .wrap { max-width:1360px; display:grid; grid-template-columns:190px minmax(0,1fr);
          gap:4px 28px; align-items:start; }
        #sc-root .sc-side { position:sticky; top:16px; }
        #sc-root h1 { flex-direction:column; align-items:stretch; }
        #sc-root .sc-maintabs { flex-direction:column; gap:5px; border-bottom:none;
          border-right:2px solid #24304a; padding-right:12px; margin-bottom:0; }
        #sc-root .sc-maintab { border:1px solid transparent !important; border-radius:9px !important;
          text-align:left !important; padding:8px 12px !important; }
        #sc-root .sc-maintab.on { border-color:#6b93f2 !important; }
        #sc-root .sc-navdiv { display:block; height:1px; background:#24304a; margin:5px 2px; }
        #sc-root .sc-navcat { display:block; font-size:11px; font-weight:700; letter-spacing:0.08em;
          color:#7b8db0; margin:10px 4px 2px; }
      }
      #sc-root .sc-clock-now { font-size:15px; margin-bottom:8px; }
      #sc-root .sc-clock-quick button { padding:4px 10px; }
      #sc-root .sc-clock-set { margin-top:8px; }
      #sc-root input:focus, #sc-root textarea:focus { border-color:#5b8def !important; outline:none !important; }
      #sc-root .sc-help h3 { padding-top:14px; border-top:1px solid #24304a; }
      #sc-root .sc-help h3:first-of-type { border-top:none; padding-top:0; }
      @keyframes sc-slide { from { margin-left:0%; } to { margin-left:65%; } }
      @keyframes sc-rot { to { transform:rotate(360deg); } }

      /* v0.61 UI 재병합: 관리 패널의 기능·DOM은 그대로 두고 공통 시각 규칙만 덮어쓴다. */
      #sc-root h2 { border-left-color:var(--sc-accent); }
      #sc-root button { 
        border-color:var(--sc-line-strong) !important; }
      #sc-root input, #sc-root textarea, #sc-root select { 
        border-color:var(--sc-line-strong) !important;
        }
      #sc-root .sce .sce-tab.on { 
        border-color:transparent !important; }
      @media (prefers-reduced-motion:reduce) {
        #sc-root *, #sc-root *::before, #sc-root *::after { animation:none !important; }
      }

      #sc-root { position:fixed !important; inset:0 !important; overflow:auto !important;
        --sc-bg:#171a1f; --sc-surface:#1d2127; --sc-surface-soft:#242a31; --sc-field:#12161b;
        --sc-line:#3b4652; --sc-line-strong:#526171; --sc-text:#e3e7eb; --sc-text-strong:#f7f9fb;
        --sc-muted:#b6bec8; --sc-muted-soft:#98a2ad; --sc-accent:#78a9ff; --sc-accent-strong:#4f7fe8;
        --sc-focus:#9ac2ff; --sc-success:#79d99a; --sc-warning:#f1cb72; --sc-danger:#ff9292;
        --sc-nav-play:#78a9ff; --sc-nav-ai:#c9a6ff; --sc-nav-json:#f1cb72; --sc-nav-assets:#79d99a;
        --sc-nav-deep:#7fd3e8; --sc-nav-bible:#f2a5c8; --sc-nav-work:#ffb37a; --sc-nav-save:#8fd8c9; --sc-nav-help:#b6bec8;
        --sc-danger-bg:#3a2225; --sc-font-body:'Pretendard Variable',Pretendard,'SUIT Variable',
          'Noto Sans KR',system-ui,'Apple SD Gothic Neo',sans-serif;
        --sc-font-mono:'D2Coding','JetBrains Mono',ui-monospace,monospace;
        background:var(--sc-bg) !important; color:var(--sc-text) !important; color-scheme:dark;
        z-index:2147483000 !important; font-family:var(--sc-font-body) !important; font-size:15px !important;
        font-weight:450; line-height:1.65 !important; text-align:left !important; overflow-wrap:anywhere;
        text-rendering:optimizeLegibility; -webkit-font-smoothing:antialiased; }
      #sc-root { scrollbar-gutter:stable both-edges; }
      #sc-root * { box-sizing:border-box; }
      #sc-root [hidden] { display:none !important; }
      #sc-root .wrap { max-width:760px; margin:0 auto; padding:16px 16px 80px; }
      #sc-root .sc-brand { display:grid; gap:3px; min-width:0; }
      #sc-root .sc-brand-sub { color:var(--sc-muted); font-family:var(--sc-font-mono); font-size:11.5px;
        line-height:1.4; letter-spacing:.035em; }
      #sc-root .sc-header-actions { display:flex; gap:7px; flex-wrap:wrap; }
      #sc-root .sc-header-actions button { flex:1 1 auto; }
      #sc-root h1 { font-size:20px; line-height:1.2; color:var(--sc-text-strong); display:flex;
        justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin:0 0 14px;
        letter-spacing:-.025em; }
      #sc-root h2 { font-size:14px; color:var(--sc-text-strong); margin:23px 0 10px; padding-left:9px;
        border-left:3px solid var(--sc-accent); letter-spacing:.01em; }
      #sc-root button { min-height:38px; background:var(--sc-surface-soft) !important;
        color:var(--sc-text-strong) !important; border:1px solid var(--sc-line-strong) !important;
        border-radius:5px !important; padding:7px 12px !important; cursor:pointer !important;
        font-family:var(--sc-font-body) !important; font-size:13.5px !important; font-weight:600;
        line-height:1.25 !important; white-space:nowrap; word-break:keep-all; }
      #sc-root button.primary { background:var(--sc-accent-strong) !important; border-color:var(--sc-accent) !important;
        color:#ffffff !important; font-weight:700; }
      #sc-root button.danger { background:var(--sc-danger-bg) !important; border-color:#b85d65 !important;
        color:#ffb4b4 !important; }
      #sc-root button:active:not(:disabled) { transform:translateY(1px); }
      #sc-root button:disabled { opacity:.5 !important; cursor:not-allowed !important; }
      #sc-root button[aria-busy="true"] { cursor:progress !important; }
      #sc-root .chips { display:flex; flex-wrap:wrap; gap:5px; min-width:0; }
      /* 칩은 접힌다 (v1.10.1). nowrap이면 항목이 칸보다 조금만 길어도 칩이 칸 밖으로 자라고,
         감싼 .sc-var-current의 overflow-x:hidden이 그 바깥을 잘라 낸다 — ✕는 칩의 맨 끝에 있으니
         가장 먼저 잘린다. 보이지도 않고 누를 수도 없어 목록 항목을 지울 방법이 사라졌다(실기 제보).
         글자만 접고 숫자·기한·✕는 flex:0 0 auto로 안 쪼갠다. 반지름 999px → 14px: 한 줄일 땐
         같아 보이고, 여러 줄이 되면 999px가 옆구리를 뭉갠다. */
      #sc-root .chip { display:inline-flex; align-items:center; gap:5px; padding:2px 4px 2px 8px;
        border:1px solid var(--sc-line-strong); border-radius:14px; background:var(--sc-surface-soft);
        font-size:12.5px; white-space:normal; max-width:100%; min-width:0; }
      #sc-root .chip > span:first-child { min-width:0; overflow-wrap:anywhere; word-break:break-word; }
      #sc-root .chip .num { flex:0 0 auto; white-space:nowrap;
        color:var(--sc-success); font-variant-numeric:tabular-nums; }
      #sc-root .chip .nonum { flex:0 0 auto; white-space:nowrap;
        color:var(--sc-muted-soft); font-size:11.5px; }
      #sc-root .chip button { flex:0 0 auto; min-height:28px; padding:0 6px !important; font-size:12px !important;
        line-height:1.4 !important; border:none !important; background:transparent !important;
        color:var(--sc-muted) !important; border-radius:999px !important; }
      #sc-root .chip-sum { color:var(--sc-text); font-size:12.5px; margin-left:2px; }
      #sc-root button.armed { border-color:var(--sc-accent) !important;
        background:var(--sc-accent-strong) !important; color:#ffffff !important; }
      #sc-root .sce .sce-tab { background:transparent !important; border:0 !important;
        border-radius:0 !important; color:var(--sc-muted) !important; }
      #sc-root .sce .sce-tab.on { color:var(--sc-text-strong) !important;
        background:transparent !important; box-shadow:inset 0 -2px 0 var(--sc-accent); font-weight:650; }
      #sc-root .sce .sce-btn.sce-add { border-style:dashed !important; color:var(--sc-accent) !important; }
      #sc-root .sce .sce-btn.sce-danger { color:var(--sc-danger) !important; }
      #sc-root .sce .sce-status-primary { background:var(--sc-accent-strong) !important;
        border-color:var(--sc-accent) !important; color:#ffffff !important; }
      /* ⚠ 관리 패널의 #sc-root input { width:130px } 는 id 특이도라 편집기의 .sce-w-* 폭 체계를
         전부 이긴다 (v0.47.8의 탭 색 사고와 같은 종류다 — 그때는 button이었고 이번엔 input이다).
         flex 컨테이너 안에서는 .sce-w-l의 flex:1이 대신 버텨 줘서 여태 안 드러났고, **격자로
         짠 곳에서만** 입력칸이 130px에 눌어붙었다 (실기 제보: 에셋 팩 편집 화면 전체).
         편집기 안에서는 우리 폭 체계가 다시 이기도록 같은 무게로 되돌린다. */
      #sc-root .sce input { width:auto; }
      #sc-root .sce input.sce-w-s { width:76px; }
      #sc-root .sce input.sce-w-m { width:120px; }
      #sc-root .sce .sce-setup-start-at { min-width:0; max-width:100%; }
      #sc-root .sce input.sce-setup-start-at-input { width:180px; min-width:0; max-width:100%; }
      #sc-root .sce input.sce-w-l { width:100%; min-width:140px; }
      #sc-root .sce input[type="checkbox"] { width:auto; }
      #sc-root .sc-maintabs { display:flex; gap:4px; overflow-x:auto; scrollbar-width:thin;
        border-bottom:1px solid var(--sc-line); margin-top:16px; margin-bottom:14px; }
      #sc-root .sc-maintab { border:1px solid transparent !important; border-bottom:none !important;
        border-radius:6px 6px 0 0 !important; background:transparent !important; color:var(--sc-muted) !important;
        display:inline-flex; align-items:center; gap:8px; line-height:1.3; flex:0 0 auto; }
      #sc-root .sc-nav-icon { width:17px; height:17px; flex:0 0 17px; display:block;
        fill:none; stroke:currentColor; stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round;
        overflow:visible; }
      #sc-root .sc-maintab.on { color:var(--sc-text-strong) !important; background:var(--sc-surface-soft) !important;
        border-color:var(--sc-line-strong) !important; font-weight:650; }
      /* v1.7.15 사이드 내비 색 — 항목마다 토큰 하나(--nav). 아이콘은 늘 그 색, 켜지면 띠 + 옅은 바탕 */
      #sc-root .sc-maintab[data-page="play"] { --nav:var(--sc-nav-play); }
      #sc-root .sc-maintab[data-floor="top"] { --nav:var(--sc-nav-ai); }
      #sc-root .sc-maintab[data-floor="json"] { --nav:var(--sc-nav-json); }
      #sc-root .sc-maintab[data-floor="assets"] { --nav:var(--sc-nav-assets); }
      #sc-root .sc-maintab[data-floor="deep"] { --nav:var(--sc-nav-deep); }
      #sc-root .sc-maintab[data-floor="bible"] { --nav:var(--sc-nav-bible); }
#sc-root.sc-floor-bible #sc-status.sc-panel-status-warn { display:none; } /* 봇 제작 층 — 스키마 없음·경고 배너는 이 층과 무관 (v1.18.1). 오류(bad)는 그대로 */
      #sc-root .sc-maintab[data-page="work"] { --nav:var(--sc-nav-work); }
      #sc-root .sc-maintab[data-page="save"] { --nav:var(--sc-nav-save); }
      #sc-root .sc-maintab[data-page="help"] { --nav:var(--sc-nav-help); }
      #sc-root .sc-maintab .sc-nav-icon { color:var(--nav, currentColor); }
      #sc-root .sc-maintab.on { box-shadow:inset 0 -2px 0 var(--nav, var(--sc-accent)); }
      #sc-root .sc-side, #sc-root .sc-main { min-width:0; }
      @media (min-width:920px) {
        #sc-root .wrap { max-width:1600px; display:grid; grid-template-columns:210px minmax(0,1fr);
          gap:4px 28px; align-items:start; }
        #sc-root .sc-side { position:sticky; top:16px; }
        #sc-root .sc-header-actions { display:grid; grid-template-columns:1fr; margin-top:12px; }
        #sc-root .sc-maintabs { flex-direction:column; gap:6px; border-bottom:none;
          padding-right:8px; margin-bottom:0; }
        #sc-root .sc-maintab { border:1px solid transparent !important; border-radius:5px !important;
          text-align:left !important; padding:9px 12px !important; }
        #sc-root .sc-maintab.on { border-color:var(--sc-line-strong) !important; border-left:3px solid var(--nav, var(--sc-accent)) !important;
          box-shadow:none; background:color-mix(in srgb, var(--nav, var(--sc-accent)) 14%, var(--sc-surface-soft)) !important; }
        #sc-root .sc-navcat { color:var(--sc-muted); }
      }
      #sc-root .status-ok { color:var(--sc-success); font-weight:650; }
      #sc-root .status-bad { color:var(--sc-danger); font-weight:650; }
      #sc-root .status-warn { color:var(--sc-warning); }
      #sc-root table { width:100%; border-collapse:collapse; font-size:14px; }
      #sc-root th { color:var(--sc-text-strong); font-weight:650; }
      #sc-root td, #sc-root th { padding:7px 8px; border-bottom:1px solid var(--sc-line); text-align:left; }
      #sc-root input, #sc-root textarea, #sc-root select { min-height:38px; background:var(--sc-field) !important;
        color:var(--sc-text-strong) !important; border:1px solid var(--sc-line-strong) !important;
        border-radius:5px !important; padding:6px 9px !important; font-family:var(--sc-font-body) !important;
        font-size:13.5px !important; }
      #sc-root input::placeholder, #sc-root textarea::placeholder { color:#929ca7; opacity:1; }
      #sc-root input[type="checkbox"] { width:auto !important; min-height:auto; padding:0 !important;
        accent-color:var(--sc-accent-strong); }
      #sc-root input { width:130px; }
      #sc-root textarea { line-height:1.55; }
      #sc-root button:focus-visible, #sc-root input:focus-visible, #sc-root textarea:focus-visible,
      #sc-root select:focus-visible, #sc-root summary:focus-visible, #sc-root a:focus-visible {
        outline:2px solid var(--sc-focus) !important; outline-offset:2px; border-color:var(--sc-accent) !important;
      }
      #sc-root .report { font-family:var(--sc-font-mono); font-size:12.5px; white-space:pre-wrap; margin-top:7px; }
      /* 지적이 수십 줄로 쏟아질 때 나머지를 접는 자리 (v0.79) */
      #sc-root .sc-report-more > summary { margin-top:7px; cursor:pointer; font-size:12.5px; color:var(--sc-muted); }
      #sc-root .sc-report-more[open] > summary { color:var(--sc-text-strong); }
      #sc-root .muted { color:var(--sc-muted); font-size:13px; }
      #sc-root .row { display:flex; gap:7px; flex-wrap:wrap; margin-top:8px; align-items:center; }
      /* 🔀 프로필 (v1.24.0) — 현황의 판 고르기 · 작업공간의 판 관리 */
      #sc-root .sc-profile-box { margin-bottom:4px; }
      #sc-root .sc-profile-row { display:flex; gap:7px; flex-wrap:wrap; align-items:center; margin-top:6px; }
      #sc-root .sc-profile-list { display:grid; gap:8px; margin-top:4px; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); }
      #sc-root .sc-profile-item { border:1px solid var(--sc-line); border-radius:8px; padding:8px 10px; }
      #sc-root .sc-profile-item .sc-profile-name { font-weight:600; color:var(--sc-text-strong); }
      #sc-root .sc-profile-item .row input { flex:1 1 140px; min-width:0; }
      #sc-root .sc-page { display:none; } #sc-root .sc-page.on { display:block; }
      /* Hallmark-inspired editorial rhythm: restrained hierarchy, existing tokens, no interaction. */
      #sc-root .sc-help { width:100%; max-width:1000px; line-height:1.75; color:var(--sc-text);
        counter-reset:sc-help-section; }
      #sc-root .sc-help h3 { display:grid; grid-template-columns:32px minmax(0,1fr); gap:10px;
        align-items:baseline; margin:31px 0 13px; padding:0 0 10px;
        border-bottom:1px solid var(--sc-line); color:var(--sc-text-strong); font-size:16px; }
      #sc-root .sc-help h3::before { counter-increment:sc-help-section;
        content:counter(sc-help-section, decimal-leading-zero); color:var(--sc-accent);
        font-family:var(--sc-font-mono); font-size:11px; font-weight:700; letter-spacing:.06em; }
      #sc-root .sc-help h3:first-of-type { margin-top:0; }
      #sc-root .sc-help p { margin:9px 0 9px 42px; font-size:14px; }
      #sc-root .sc-help ul { margin:10px 0 10px 42px; padding-left:20px; }
      #sc-root .sc-help li { margin:7px 0; padding-left:2px; font-size:14px; }
      #sc-root .sc-help b { color:var(--sc-text-strong); }
      #sc-root .sc-help-steps { display:grid; grid-template-columns:repeat(4, minmax(0,1fr));
        gap:8px; margin:11px 0 11px 42px; }
      #sc-root .sc-help-step { min-width:0; padding:11px 12px; border:1px solid var(--sc-line);
        border-top:2px solid var(--sc-accent); border-radius:5px; background:var(--sc-field); }
      #sc-root .sc-help-step-num { display:block; margin-bottom:6px; color:var(--sc-accent);
        font-family:var(--sc-font-mono); font-size:10.5px; letter-spacing:.06em; }
      #sc-root .sc-help-step-title { display:block; margin-bottom:5px; color:var(--sc-text-strong);
        font-size:13.5px; font-weight:700; }
      #sc-root .sc-help-step-desc { display:block; color:var(--sc-muted); font-size:12.5px;
        line-height:1.55; overflow-wrap:anywhere; }
      #sc-root .sc-help-steps-two { grid-template-columns:repeat(2, minmax(0,1fr)); max-width:720px; }
      #sc-root .sc-help-grid { display:grid; grid-template-columns:repeat(2, minmax(0,1fr));
        gap:8px; margin:11px 0 11px 42px; padding:0; list-style:none; }
      #sc-root .sc-help-grid li { min-width:0; margin:0; padding:11px 12px;
        border:1px solid var(--sc-line); border-radius:5px; background:var(--sc-field); }
      #sc-root .sc-help-grid li b { display:block; margin-bottom:4px; }
      #sc-root .sc-help-var-grid { gap:12px; font-family:var(--sc-font-body); }
      #sc-root .sc-help-var-card { position:relative; padding:17px 18px 16px 20px !important; overflow:hidden; }
      #sc-root .sc-help-var-card::before { content:""; position:absolute; inset:0 auto 0 0; width:3px;
        background:var(--sc-accent); }
      #sc-root .sc-help-var-card[data-kind="float"]::before { background:#79b9d1; }
      #sc-root .sc-help-var-card[data-kind="text"]::before { background:var(--sc-success); }
      #sc-root .sc-help-var-card[data-kind="bool"]::before { background:#72c6b6; }
      #sc-root .sc-help-var-card[data-kind="enum"]::before { background:var(--sc-warning); }
      #sc-root .sc-help-var-card[data-kind="list"]::before { background:#ef9f76; }
      #sc-root .sc-help-var-kicker { display:flex; gap:6px; align-items:center; color:var(--sc-muted);
        font-size:12.5px; font-weight:650; line-height:1.45; }
      #sc-root .sc-help-var-code { color:#d7e5ff; font-family:var(--sc-font-mono); font-size:12px; font-weight:600; }
      #sc-root .sc-help-var-title { display:block; margin:6px 0 5px !important; color:var(--sc-text-strong);
        font-size:17px; font-weight:750; line-height:1.4; }
      #sc-root .sc-help-var-desc { display:block; color:var(--sc-text); font-size:14.5px; line-height:1.7; }
      #sc-root .sc-help-var-fields { margin:12px 0 0; padding:2px 0 0; border-top:1px solid var(--sc-line); }
      #sc-root .sc-help-var-fields > div { display:grid; grid-template-columns:64px minmax(0,1fr); gap:10px;
        padding-top:8px; color:var(--sc-text); font-size:13.5px; line-height:1.6; }
      #sc-root .sc-help-var-fields dt { color:var(--sc-text-strong); font-weight:700; }
      #sc-root .sc-help-var-fields dd { min-width:0; margin:0; }
      #sc-root .sc-help-var-example { color:#d7e5ff; font-family:var(--sc-font-body); font-size:13px;
        font-variant-numeric:tabular-nums; }
      #sc-root .sc-example-label { display:block; margin:11px 0 5px 42px; color:var(--sc-muted);
        font-family:var(--sc-font-mono); font-size:11px; letter-spacing:.04em; }
      #sc-root .sc-flow, #sc-root .sc-code { background:var(--sc-field); border:1px solid var(--sc-line);
        border-left:2px solid var(--sc-line-strong); border-radius:4px; padding:12px 14px;
        margin:10px 0 10px 42px;
        font-family:var(--sc-font-mono); font-size:13px; line-height:1.7; white-space:pre-wrap;
        overflow-x:auto; color:#d7e5ff; }
      #sc-root .sc-code-i { font-family:var(--sc-font-mono); font-size:12px; background:var(--sc-field);
        border:1px solid var(--sc-line); border-radius:4px; padding:1px 5px; color:#d7e5ff; }
      #sc-root .sc-note { background:#202a38; border:1px solid var(--sc-line);
        border-left:3px solid var(--sc-accent); border-radius:5px; padding:11px 13px;
        margin:10px 0 10px 42px; color:var(--sc-text); font-size:14px; }
      #sc-root .sc-help table { width:calc(100% - 42px); margin:10px 0 10px 42px;
        background:var(--sc-field); }
      #sc-root .sc-help th { color:var(--sc-text-strong); background:var(--sc-surface-soft); }
      #sc-root .sc-help th, #sc-root .sc-help td { padding:10px 11px; vertical-align:top; }
      #sc-root .sc-weight-table { max-width:720px; table-layout:fixed; }
      #sc-root .sc-weight-table th:nth-child(1) { width:46%; }
      #sc-root .sc-weight-table th:nth-child(2) { width:18%; }
      #sc-root .sc-weight-table td:nth-child(2), #sc-root .sc-weight-table td:nth-child(3) {
        font-family:var(--sc-font-mono); font-variant-numeric:tabular-nums; }
      #sc-root .sc-weight-table tfoot td { color:var(--sc-muted); background:var(--sc-surface); font-size:12.5px; }
      #sc-root .sc-help-facts { display:grid; max-width:720px; margin:10px 0 10px 42px;
        border-top:1px solid var(--sc-line); border-bottom:1px solid var(--sc-line); }
      #sc-root .sc-help-facts > div { display:grid; grid-template-columns:108px minmax(0,1fr); gap:12px;
        padding:9px 0; }
      #sc-root .sc-help-facts > div + div { border-top:1px solid var(--sc-line); }
      #sc-root .sc-help-facts dt { color:var(--sc-text-strong); font-weight:700; }
      #sc-root .sc-help-facts dd { min-width:0; margin:0; color:var(--sc-text); }
      #sc-root .sc-check { display:inline-flex; align-items:center; gap:7px; font-size:13.5px; cursor:pointer; }
      #sc-root .sc-check input { width:auto !important; cursor:pointer; }
      #sc-root .sc-prog { margin-top:8px; }
      #sc-root .sc-prog-label { font-size:12.5px; color:var(--sc-text); margin-bottom:4px;
        display:flex; gap:8px; align-items:center; }
      #sc-root .sc-prog-bar { height:8px; background:var(--sc-field); border:1px solid var(--sc-line-strong);
        border-radius:99px; overflow:hidden; }
      #sc-root .sc-prog-fill { height:100%; background:var(--sc-accent-strong); width:0%;
        transition:width .12s linear; }
      #sc-root .sc-prog-fill.indet { width:35% !important; animation:sc-slide 1s ease-in-out infinite alternate; }
      @keyframes sc-slide { from { margin-left:0%; } to { margin-left:65%; } }
      #sc-root .sc-spin { display:inline-block; width:12px; height:12px; border:2px solid var(--sc-line-strong);
        border-top-color:var(--sc-accent); border-radius:50%; animation:sc-rot .7s linear infinite; }
      @keyframes sc-rot { to { transform:rotate(360deg); } }
      #sc-root #sc-status:not(:empty) { position:relative; width:100%; margin-bottom:14px; padding:10px 12px 10px 31px;
        border:1px solid var(--sc-line); border-radius:6px; background:var(--sc-surface); }
      #sc-root #sc-status:not(:empty)::before { content:""; position:absolute; left:12px; top:16px; width:7px; height:7px;
        border-radius:50%; background:var(--sc-muted); }
      #sc-root #sc-status.sc-panel-status-ok { display:inline-flex; width:auto; max-width:100%; padding-top:7px;
        padding-bottom:7px; }
      #sc-root #sc-status.sc-panel-status-ok::before { top:13px; background:var(--sc-success); }
      #sc-root #sc-status.sc-panel-status-warn::before { background:var(--sc-warning); }
      #sc-root #sc-status.sc-panel-status-bad::before { background:var(--sc-danger); }
      #sc-root .sc-page-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px;
        margin:0 0 14px; padding-bottom:12px; border-bottom:1px solid var(--sc-line); }
      #sc-root .sc-page-head h2 { margin:0 0 4px; padding:0; border:0; font-size:18px; letter-spacing:-.02em; }
      #sc-root .sc-page-head p { margin:0; color:var(--sc-muted); font-size:13.5px; }
      #sc-root .sc-card { min-width:0; padding:14px; border:1px solid var(--sc-line); border-radius:4px;
        background:var(--sc-surface); }
      #sc-root .sc-card-head { display:flex; justify-content:space-between; align-items:flex-start; gap:10px;
        margin-bottom:11px; }
      #sc-root .sc-card-title { margin:0; color:var(--sc-text-strong); font-size:15px; font-weight:700;
        line-height:1.35; letter-spacing:-.015em; }
      #sc-root .sc-card-desc { margin:4px 0 0; color:var(--sc-muted); font-size:13px; line-height:1.55; }
      #sc-root .sc-card-body { min-width:0; }
      /* 동적 시트 카드 (v1.27.0) — 글은 접고 버튼은 안 줄인다 (금지 #16: 잘라 내는 상자 안 버튼이 사라지지 않게) */
      #sc-root .sc-sheet { padding:8px 0; border-top:1px solid var(--sc-line); }
      #sc-root .sc-sheet:first-of-type { border-top:0; }
      #sc-root .sc-sheet-head { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
      #sc-root .sc-sheet-name { flex:1 1 auto; min-width:0; font-weight:600; overflow-wrap:anywhere; }
      #sc-root .sc-sheet-btn { flex:0 0 auto; }
      #sc-root .sc-sheet-meta, #sc-root .sc-sheet-diff { font-size:.85em; color:var(--sc-muted); overflow-wrap:anywhere; }
      #sc-root .sc-sheet-slot { display:flex; gap:6px; align-items:flex-start; margin-top:4px; }
      #sc-root .sc-sheet-slot > span { flex:0 0 5.5em; }
      #sc-root .sc-sheet-slot > textarea { flex:1 1 auto; min-width:0; resize:vertical; }
      #sc-root .sc-sheet-status { font-size:.85em; margin-bottom:6px; overflow-wrap:anywhere; }
      #sc-root .sc-sheet-status.fail, #sc-root .sc-sheet-status.late { color:var(--sc-warning); }
      #sc-root .sc-sheet-status.done { color:var(--sc-success); }
      #sc-root .sc-card-actions { display:flex; gap:7px; flex-wrap:wrap; align-items:center; margin-top:11px; }
      #sc-root .sc-card-badge { display:inline-flex; width:fit-content; padding:2px 7px;
        border:1px solid var(--sc-line-strong); border-radius:2px; color:var(--sc-muted);
        background:transparent; font-family:var(--sc-font-mono); font-size:10.5px;
        font-weight:650; letter-spacing:.03em; white-space:nowrap; }
      #sc-root .sc-card-badge.ok { color:var(--sc-success); border-color:var(--sc-success); }
      #sc-root .sc-card-badge.warn { color:var(--sc-warning); border-color:var(--sc-warning); }
      #sc-root .sc-divider { height:1px; background:var(--sc-line); margin:12px 0; }
      #sc-root .sc-editor-diff { margin:12px 0 2px; padding:12px 14px; border:1px solid var(--sc-line);
        border-left:3px solid var(--sc-warning); border-radius:6px; background:var(--sc-surface); }
      #sc-root .sc-editor-diff-title { color:var(--sc-text-strong); font-size:13.5px; font-weight:700; }
      #sc-root .sc-editor-diff-copy { margin-top:3px; color:var(--sc-muted); font-size:12.5px; line-height:1.55; }
      #sc-root .sc-editor-diff-meta { display:flex; gap:8px 16px; flex-wrap:wrap; margin-top:9px;
        padding-top:9px; border-top:1px solid var(--sc-line); color:var(--sc-text); font-size:12px; }
      #sc-root .sc-editor-diff-meta span { min-width:0; }
      /* 배너 안의 [지금 적용] (v0.78) — 편집 도구에서 작업공간으로 안 넘어가고 끝내는 자리 */
      #sc-root .sc-editor-diff-act { display:flex; gap:10px; align-items:flex-start; flex-wrap:wrap; margin-top:10px; }
      #sc-root .sc-editor-diff-act .sc-apply-report { flex:1; min-width:160px; font-size:12.5px; line-height:1.5; }
      #sc-root .sc-schema-validation { margin:10px 0 2px; padding:12px 14px; border:1px solid var(--sc-line);
        border-left:3px solid var(--sc-danger); border-radius:6px; background:var(--sc-surface); }
      #sc-root .sc-schema-validation.is-start { border-left-color:var(--sc-accent); }
      #sc-root .sc-schema-validation-title { color:var(--sc-text-strong); font-size:13.5px; font-weight:700; }
      #sc-root .sc-schema-validation-copy { margin-top:3px; color:var(--sc-muted); font-size:12.5px; line-height:1.55; }
      #sc-root .sc-schema-validation details { margin-top:9px; padding-top:8px; border-top:1px solid var(--sc-line); }
      #sc-root .sc-schema-validation summary { color:var(--sc-muted); font-size:12px; cursor:pointer; }
      #sc-root .sc-schema-validation-item { display:grid; grid-template-columns:minmax(90px,auto) minmax(0,1fr);
        gap:8px; margin-top:7px; font-size:12px; }
      #sc-root .sc-schema-validation-path { color:var(--sc-muted); font-family:var(--sc-font-mono); }
      #sc-root .sc-schema-validation-message { color:var(--sc-text); }

      /* Visual polish · play dashboard — match the approved blue-gray dashboard without
         reintroducing equal-height stretching on the variable/engine row. */
      #sc-root #sc-page-play {
        --sc-play-surface:var(--sc-surface); --sc-play-line:var(--sc-line); --sc-play-field:var(--sc-field);
        --sc-play-muted:var(--sc-muted);
      }
      #sc-root #sc-page-play .sc-card { background:var(--sc-play-surface); border-color:var(--sc-play-line); }
      #sc-root #sc-page-play .sc-card-desc, #sc-root #sc-page-play .muted { color:var(--sc-play-muted); }
      #sc-root #sc-page-play .sc-divider { background:var(--sc-play-line); }
      #sc-root #sc-page-play .sc-card-badge { background:var(--sc-play-field);
        border-color:var(--sc-line-strong); color:var(--sc-text); }
      #sc-root #sc-page-play .sc-card-badge.ok { color:var(--sc-success); border-color:var(--sc-success); }
      #sc-root #sc-page-play .sc-card-badge.warn { color:var(--sc-warning); border-color:var(--sc-warning); }
      #sc-root #sc-page-play .sc-metric-grid, #sc-root #sc-page-play .sc-metric {
        border-color:var(--sc-play-line); }
      #sc-root .sc-play-grid > .sc-card:nth-child(1),
      #sc-root .sc-play-grid > .sc-card:nth-child(2) { align-self:stretch; }
      #sc-root .sc-play-grid > .sc-card:nth-child(1) > .sc-card-body,
      #sc-root .sc-play-grid > .sc-card:nth-child(2) > .sc-card-body { flex:1 1 auto; }

      #sc-root .sc-play-grid, #sc-root .sc-connect-grid { display:grid;
        grid-template-columns:repeat(2, minmax(0,1fr)); gap:10px; align-items:start; }
      #sc-root .sc-play-grid > .sc-card, #sc-root .sc-connect-grid > .sc-card {
        display:flex; flex-direction:column; min-height:0; }
      #sc-root .sc-play-grid > .sc-card { height:auto; align-self:start; }
      #sc-root .sc-connect-grid > .sc-card { height:100%; }
      #sc-root .sc-play-grid > .sc-card:not(#sc-clock-card) > .sc-card-head { min-height:78px; }
      #sc-root .sc-play-grid > .sc-card > .sc-card-body,
      #sc-root .sc-connect-grid > .sc-card > .sc-card-body { flex:1 1 auto; min-width:0; }
      #sc-root .sc-play-grid > .sc-card > .sc-card-actions { margin-top:auto; }
      #sc-root .sc-play-grid > #sc-clock-card { grid-column:1 / -1; }
      #sc-root .sc-connect-grid { margin-top:10px; align-items:start; }
      #sc-root .sc-connect-grid > .sc-card { border-top-color:var(--sc-line-strong); }
      #sc-root .sc-table-wrap { width:100%; min-width:0; overflow-x:auto; }
      #sc-root #sc-vars { max-height:min(420px, 52vh); overflow-x:auto; overflow-y:auto;
        overscroll-behavior:contain; scrollbar-gutter:stable; }
      #sc-root #sc-vars table { width:100%; min-width:0; table-layout:fixed; }
      #sc-root #sc-vars th, #sc-root #sc-vars td { padding-left:6px; padding-right:6px; }
      #sc-root #sc-vars th:first-child, #sc-root #sc-vars td:first-child { width:36%; }
      #sc-root #sc-vars th:nth-child(2), #sc-root #sc-vars td:nth-child(2) { width:18%; }
      #sc-root #sc-vars th:nth-child(3), #sc-root #sc-vars td:nth-child(3) {
        width:auto; padding-right:3px;
      }
      #sc-root #sc-vars th:nth-child(4), #sc-root #sc-vars td:nth-child(4) {
        width:58px; padding-left:3px; white-space:nowrap;
      }
      #sc-root #sc-vars input, #sc-root #sc-vars select { width:100%; min-width:0; }
      #sc-root #sc-vars td:nth-child(2) { font-variant-numeric:tabular-nums; }
      #sc-root #sc-vars .sc-var-current { max-height:132px; overflow-y:auto; overflow-x:hidden;
        overflow-wrap:anywhere; word-break:break-word; white-space:pre-wrap; scrollbar-gutter:stable;
        min-width:0; }
      /* 목록 행: 칩 아래 한 줄 (v1.10.1). 칸을 가로로 나눌 폭이 없어 추가 입력을 밑으로 내렸다 */
      #sc-root #sc-vars .sc-var-add { display:flex; gap:6px; align-items:center; margin-top:8px; min-width:0; }
      #sc-root #sc-vars .sc-var-add input { flex:1 1 auto; min-width:0; width:auto; }
      #sc-root #sc-vars .sc-var-add button { flex:0 0 auto; }
      #sc-root #sc-vars td:nth-child(4) button { width:100%; min-width:48px; padding-left:7px !important;
        padding-right:7px !important; }
      #sc-root #sc-actions { display:flex; gap:9px; flex-wrap:wrap; align-items:flex-start; }
      #sc-root #sc-actions button { margin-right:0 !important; }
      #sc-root .sc-action-item { display:grid; gap:4px; min-width:0; }
      #sc-root .sc-action-reason { max-width:240px; color:var(--sc-warning); font-size:11.5px;
        line-height:1.4; overflow-wrap:anywhere; }
      #sc-root .sc-summary { display:grid; gap:8px; min-height:1.5em; color:var(--sc-text);
        font-family:var(--sc-font-body); font-size:13px; white-space:pre-wrap; }
      #sc-root .sc-metric-grid { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:0;
        border:1px solid var(--sc-line); }
      #sc-root .sc-metric { min-width:0; padding:9px 10px; border:0; border-right:1px solid var(--sc-line);
        border-bottom:1px solid var(--sc-line); border-radius:0; background:transparent; }
      #sc-root .sc-metric:nth-child(3n) { border-right:0; }
      #sc-root .sc-metric:nth-last-child(-n+3) { border-bottom:0; }
      #sc-root .sc-metric-label { display:block; color:var(--sc-muted); font-family:var(--sc-font-mono);
        font-size:11px; line-height:1.4; letter-spacing:.03em; }
      #sc-root .sc-metric-value { display:block; margin-top:4px; color:var(--sc-text-strong);
        font-family:var(--sc-font-mono); font-size:14px; font-weight:650; line-height:1.35;
        font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
      #sc-root .sc-connection-state { margin-top:9px; padding-top:9px; border-top:1px solid var(--sc-line);
        color:var(--sc-muted); font-size:12.5px; white-space:pre-wrap; overflow-wrap:anywhere; }
      #sc-root .sc-connection-details { margin-top:10px; padding-top:8px; border-top:1px solid var(--sc-line); }
      #sc-root .sc-connection-details summary { width:fit-content; color:var(--sc-muted); font-size:12px; cursor:pointer; }
      #sc-root .sc-install-layout { display:grid; gap:12px; margin-bottom:16px; }
      #sc-root .sc-install-actions { display:flex; gap:7px; flex-wrap:wrap; align-items:center; }
      #sc-root .sc-danger-zone { display:flex; justify-content:space-between; align-items:center; gap:12px;
        margin-top:12px; padding-top:12px; border-top:1px solid var(--sc-line); }
      #sc-root .sc-danger-zone .muted { max-width:720px; }
      #sc-root .sc-install-secondary { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px; }
      #sc-root .sc-template-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:7px; align-items:center; }
      #sc-root .sc-template-row select { width:100%; min-width:0; }
      #sc-root .sc-editor-shell { min-width:0; border-top:1px solid var(--sc-line); padding-top:15px; }
      #sc-root .sc-result-stack { display:grid; gap:8px; }
      #sc-root .sc-save-grid { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:12px; }
      #sc-root .sc-save-action { display:flex; flex-direction:column; min-width:0; height:100%; }
      #sc-root .sc-save-action .sc-card-body { display:flex; flex:1; flex-direction:column; }
      #sc-root .sc-save-action .sc-card-desc { flex:1; }
      #sc-root .sc-save-action button { width:100%; margin-top:12px; }
      #sc-root .sc-option-card { margin-top:12px; }
      #sc-root #sc-gh-card { overflow-wrap:anywhere; }
      #sc-root #sc-gh-card .sc-card-head { align-items:center; flex-wrap:wrap; margin-bottom:8px; }
      #sc-root #sc-gh-version { color:var(--sc-muted); font-size:12px; }
      #sc-root #sc-gh-card .sc-gh-row { display:flex; flex-wrap:wrap; gap:8px; margin:5px 0 7px; }
      #sc-root #sc-gh-url { flex:1 1 250px; min-width:0; width:100%; }
      #sc-root #sc-gh-card button { flex:0 0 auto; max-width:100%; }
      #sc-root #sc-gh-note { width:100%; min-width:0; resize:vertical; margin:5px 0; }
      #sc-root #sc-gh-card details { margin-top:12px; border-top:1px solid var(--sc-line); padding-top:10px; }
      #sc-root #sc-gh-card summary { cursor:pointer; font-size:13px; font-weight:600; }
      #sc-root #sc-gh-card details label { display:block; font-size:13px; margin-top:8px; }
      #sc-root #sc-gh-report:not(:empty), #sc-root #sc-gh-result:not(:empty) { white-space:pre-wrap; margin-top:10px; padding:10px; background:var(--sc-field); border-radius:4px; font-size:13px; line-height:1.6; }
      #sc-root #sc-gh-card .sc-gh-title { color:var(--sc-text-strong); font-size:15px; font-weight:700; margin-bottom:4px; }
      #sc-root #sc-gh-card .sc-gh-meta { color:var(--sc-muted); font-size:12px; }
      #sc-root #sc-gh-card .sc-gh-label { margin-top:10px; font-weight:700; }
      #sc-root #sc-gh-card .sc-gh-changes { padding:5px 10px; border-left:2px solid #5b8def; background:var(--sc-surface); margin-top:4px; }
      #sc-root #sc-gh-report ~ button { margin:10px 5px 0 0; }
      #sc-root #sc-gh-card button[hidden] { display:none; }
      @media (hover:hover) and (pointer:fine) {
        #sc-root button:hover:not(:disabled) { background:#2c343d !important; border-color:var(--sc-accent) !important; }
        #sc-root .sce .sce-feature-button:hover:not(:disabled) { background:transparent !important;
          border-color:transparent !important; color:var(--sce-accent) !important; }
        #sc-root button.primary:hover:not(:disabled) { background:#5b8cf0 !important; }
        #sc-root button.danger:hover:not(:disabled), #sc-root .chip button:hover:not(:disabled),
        #sc-root .sce .sce-btn.sce-danger:hover:not(:disabled) {
          background:var(--sc-danger-bg) !important; border-color:var(--sc-danger) !important; color:#ffc1c1 !important;
        }
      }
      @media (max-width:600px) {
        #sc-root { font-size:14.5px !important; }
        #sc-root button, #sc-root input, #sc-root textarea, #sc-root select { min-height:44px; }
        #sc-root .chip { min-height:44px; }
        #sc-root .chip button { min-width:40px; min-height:40px; }
        #sc-root .sc-header-actions { width:100%; }
        #sc-root .sc-header-actions button { flex:1 1 0; }
        #sc-root .sc-page-head { flex-direction:column; }
        #sc-root .sc-template-row { grid-template-columns:1fr; }
        #sc-root .sc-template-row button { width:100%; }
        #sc-root .sc-save-grid { grid-template-columns:1fr; }
        #sc-root #sc-vars { overflow-x:auto; overflow-y:auto; }
        #sc-root .sc-metric-grid { grid-template-columns:repeat(2, minmax(0,1fr)); }
        #sc-root .sc-metric { border-right:1px solid var(--sc-line); border-bottom:1px solid var(--sc-line); }
        #sc-root .sc-metric:nth-child(2n) { border-right:0; }
        #sc-root .sc-metric:nth-last-child(-n+2) { border-bottom:0; }
        #sc-root .sc-help h3 { grid-template-columns:26px minmax(0,1fr); gap:7px; }
        #sc-root .sc-help p, #sc-root .sc-help ul, #sc-root .sc-flow, #sc-root .sc-code,
        #sc-root .sc-note, #sc-root .sc-help-steps, #sc-root .sc-help-grid,
        #sc-root .sc-example-label { margin-left:0; }
        #sc-root .sc-help-steps, #sc-root .sc-help-grid { grid-template-columns:1fr; }
        #sc-root .sc-help-facts { margin-left:0; }
        #sc-root .sc-help-facts > div { grid-template-columns:1fr; gap:3px; }
        #sc-root .sc-help table { width:100%; margin-left:0; }
      }
      @media (max-width:840px) {
        #sc-root .sc-play-grid, #sc-root .sc-connect-grid, #sc-root .sc-install-secondary {
          grid-template-columns:1fr;
        }
      }
      @media (max-width:420px) {
        #sc-root .sc-metric-grid { grid-template-columns:1fr; }
        #sc-root .sc-metric, #sc-root .sc-metric:nth-child(2n) { border-right:0; border-bottom:1px solid var(--sc-line); }
        #sc-root .sc-metric:last-child { border-bottom:0; }
      }
      @media (prefers-reduced-motion:reduce) {
        #sc-root *, #sc-root *::before, #sc-root *::after {
          scroll-behavior:auto !important; transition:none !important;
        }
        #sc-root button:active:not(:disabled) { transform:none; }
        #sc-root .sc-prog-fill.indet, #sc-root .sc-spin { animation:none !important; }
      }
    `;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = 'sc-root';
    root.style.cssText = 'position:fixed;inset:0;background:#0e1526;color:#e6ebf5;overflow:auto;z-index:2147483000;';
    root.innerHTML = `
      <div class="wrap">
        <div class="sc-side">
          <h1>SimCore
            <span class="row">
              <button id="sc-reload">스키마 다시 읽기</button>
              <button id="sc-close" class="primary">닫기</button>
            </span>
          </h1>
          <div class="sc-maintabs">
            <button class="sc-maintab on" data-page="play"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19v-6M10 19V9M15 19V5M20 19v-8"/></svg><span>현황</span></button>
            <div class="sc-navcat">작업도구</div>
            <button class="sc-maintab" data-page="edit" data-floor="top"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l8.5-8.5M9.5 14.5l3 3M15 3l.7 2.3L18 6l-2.3.7L15 9l-.7-2.3L12 6l2.3-.7L15 3zM19 12l.5 1.5L21 14l-1.5.5L19 16l-.5-1.5L17 14l1.5-.5L19 12z"/></svg><span>AI 어시스턴트</span></button>
            <button class="sc-maintab" data-page="edit" data-floor="json"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M10 13l-2 2 2 2M14 13l2 2-2 2"/></svg><span>JSON 관리자</span></button>
            <button class="sc-maintab" data-page="edit" data-floor="assets"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.4"/><path d="m4 17 4.5-4.5 3.5 3.5 2.5-2.5L20 19"/></svg><span>에셋 관리자</span></button>
            <button class="sc-maintab" data-page="edit" data-floor="deep"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h6M14 7h6M10 4v6M4 17h2M10 17h10M6 14v6"/></svg><span>세부 편집기</span></button>
            <button class="sc-maintab" data-page="edit" data-floor="bible"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6.5a1.5 1.5 0 0 1 1.5 1.5V20a1.5 1.5 0 0 0-1.5-1.5H4zM20 5h-6.5a1.5 1.5 0 0 0-1.5 1.5V20a1.5 1.5 0 0 1 1.5-1.5H20zM7 9h3M14 9h3M7 12.5h3M14 12.5h3"/></svg><span>봇 제작</span></button>
            <div class="sc-navcat">파일관리</div>
            <button class="sc-maintab" data-page="work"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h7l2 2h9v10H3zM3 7V5h7l2 2"/></svg><span>편집 작업공간</span></button>
            <button class="sc-maintab" data-page="save"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h12l2 2v16H5zM8 3v6h8V3M8 21v-7h8v7"/></svg><span>세이브</span></button>
            <div class="sc-navdiv"></div>
            <button class="sc-maintab" data-page="help"><svg class="sc-nav-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.8 9a2.4 2.4 0 114.2 1.6c-.9.9-2 1.3-2 3M12 17h.01"/></svg><span>도움말</span></button>
          </div>
        </div>
        <div class="sc-main">
        <div id="sc-status"></div>

        <div class="sc-page on" id="sc-page-play">
          <header class="sc-page-head">
            <div>
              <h2>현황</h2>
              <p>현재 채팅의 시작 설정, 변수와 엔진 상태를 확인하고 필요한 항목만 조정해요.</p>
            </div>
          </header>
          <div class="sc-play-grid">
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">새 시작</h3>
                  <p class="sc-card-desc">고른 프리셋(✓)으로 <b>새 채팅을 시작</b>해요. 시작 전인 채팅에는 바로 들어가고, 진행 중인 채팅이면 어디에 쓸지 먼저 물어봐요.<br>AI 최초설정이 켜진 스키마는 첫 대화에서 시작 상황을 정해요.<br>프로필이 있는 봇은 여기서 이 채팅의 판(🔀)도 골라요.</p>
                </div>
                <span class="sc-card-badge">시작 설정</span>
              </div>
              <div id="sc-profiles" class="sc-card-body sc-profile-box" style="display:none"></div>
              <div id="sc-presets" class="sc-card-body row">-</div>
              <div id="sc-start-say" class="status-warn" role="status" hidden></div>
              <div class="sc-divider"></div>
              <div class="sc-card-actions">
                <span class="muted">이 채팅의 상태와 기록을 전부 지우고 처음부터 시작해요. 되돌릴 수 없어요.</span>
                <button id="sc-resetall" class="danger">상태 완전 초기화</button>
              </div>
            </section>
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">다음 행동 준비</h3>
                  <p class="sc-card-desc">다음 메시지에서 사용할 행동을 미리 골라둘 수 있어요.<br>지금 쓸 수 없는 행동은 이유를 함께 보여줘요.</p>
                </div>
                <span id="sc-actions-count" class="sc-card-badge">0개 선택</span>
              </div>
              <div id="sc-actions" class="sc-card-body muted">-</div>
            </section>
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">상태 변수</h3>
                  <p class="sc-card-desc">엔진이 저장한 현재 값을 확인하고 필요한 경우에만 수동으로 보정해요.</p>
                </div>
                <span class="sc-card-badge">수동 보정</span>
              </div>
              <div id="sc-vars" class="sc-card-body sc-table-wrap muted">스키마 로드 후 표시</div>
            </section>
            <section class="sc-card" id="sc-sheets-card" style="display:none">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">🪪 시트</h3>
                  <p class="sc-card-desc">마크한 시트마다 이 채팅의 '지금 달라진 점' 칸이에요. 원본(카드·로어북·페르소나)은 안 바뀌어요.</p>
                </div>
                <span id="sc-sheets-badge" class="sc-card-badge">-</span>
              </div>
              <div id="sc-sheets" class="sc-card-body"></div>
            </section>
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">엔진 요약</h3>
                  <p class="sc-card-desc">현재 채팅에서 실제로 사용 중인 핵심 상태예요.</p>
                </div>
                <span id="sc-engine-badge" class="sc-card-badge">확인 중</span>
              </div>
              <div id="sc-info" class="sc-card-body sc-summary muted"></div>
            </section>
            <section class="sc-card" id="sc-clock-card" style="display:none">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">세션 시계</h3>
                  <p class="sc-card-desc">지금 이야기 속 시각이에요. 서사와 어긋났다면 여기서 바로 맞출 수 있어요.</p>
                </div>
                <span class="sc-card-badge">시간</span>
              </div>
              <div id="sc-clock" class="sc-card-body muted">-</div>
            </section>
          </div>
          <div class="sc-connect-grid">
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">클릭 조작</h3>
                  <p class="sc-card-desc">상태창의 행동과 선택지를 직접 누를 수 있는지 확인해요.</p>
                </div>
                <span id="sc-hit-badge" class="sc-card-badge">확인 전</span>
              </div>
              <button id="sc-hitretry">클릭 조작 다시 연결</button>
              <details class="sc-connection-details">
                <summary>상세 진단</summary>
                <div id="sc-hitstate" class="sc-connection-state">-</div>
                <div id="sc-vnstate" class="sc-connection-state" hidden></div>
              </details>
            </section>
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">보조 모델 연결 테스트</h3>
                  <p class="sc-card-desc">실제 검증 응답을 받아 연결 여부를 확인하고, 사용된 모델과 호출 경로를 표시해요.</p>
                </div>
                <span id="sc-aux-badge" class="sc-card-badge">확인 전</span>
              </div>
              <button id="sc-auxtest">연결 테스트 실행</button>
              <div class="sc-divider"></div>
              <p id="sc-auxredo-say" class="sc-card-desc" style="margin-bottom:8px"></p>
              <button id="sc-auxredo">🔄 마지막 응답 다시 반영</button>
              <details class="sc-connection-details">
                <summary>연결 상세</summary>
                <div id="sc-aux-info" class="sc-connection-state">아직 확인하지 않았어요.</div>
              </details>
            </section>
          </div>
        </div>

        <div class="sc-page" id="sc-page-edit">
          <header class="sc-page-head">
            <div>
              <h2 id="sc-edit-title">AI 어시스턴트</h2>
              <p id="sc-edit-desc">봇 설정을 읽혀 대화로 작업본을 만들고 진단으로 굴려 봐요.
                어느 도구에서 수정해도 같은 작업본이고, 캐릭터 반영은 [파일관리 → 편집 작업공간]에서 해요.</p>
              <p id="sc-edit-prof" class="muted" style="display:none"></p>
            </div>
          </header>
          <div class="sc-result-stack">
            <div id="sc-editor-warn"></div>
          </div>
          <div class="sc-editor-shell"><div id="sc-editor"></div></div>
        </div>

        <div class="sc-page" id="sc-page-work">
          <header class="sc-page-head">
            <div>
              <h2>편집 작업공간</h2>
              <p>작업본을 캐릭터에 반영하거나 템플릿에서 새로 시작해요. 어느 편집 도구에서 수정해도 같은 작업본에 저장돼요.</p>
            </div>
          </header>
          <div id="sc-work-warn"></div>
          <div class="sc-install-layout">
            <section class="sc-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">캐릭터 설치 관리</h3>
                  <p class="sc-card-desc">편집기의 작업본을 캐릭터에 적용하거나 기존 설치본을 불러와요.</p>
                </div>
              </div>
              <div class="sc-install-actions">
                <button id="sc-install" class="primary">캐릭터에 적용</button>
                <button id="sc-copy">설치본 불러오기</button>
                <button id="sc-schema-restore">백업 복원</button>
              </div>
              <div class="sc-danger-zone" id="sc-cssonce"></div>
              <div class="sc-danger-zone">
                <span class="muted">제거하기 전 현재 스키마가 자동으로 백업돼요.</span>
                <button id="sc-uninstall" class="danger">캐릭터에서 제거</button>
              </div>
            </section>
            <section class="sc-card" id="sc-profile-card">
              <div class="sc-card-head">
                <div>
                  <h3 class="sc-card-title">🔀 프로필 — 한 봇에 판 여러 벌</h3>
                  <p class="sc-card-desc">채팅마다 다른 판(변수·상태창·규칙)을 골라 써요 — 고르는 곳은 [현황 → 새 시작].
                    프로필은 기본 판에서 <b>달라진 부분만</b> 저장해서, 봇이 업데이트돼도 그 위에 다시 얹혀요.</p>
                </div>
              </div>
              <div id="sc-profile-manage" class="sc-card-body">-</div>
              <div id="sc-profile-report" class="report"></div>
            </section>
            <div class="sc-install-secondary">
              <section class="sc-card">
                <div class="sc-card-head">
                  <div>
                    <h3 class="sc-card-title">템플릿에서 시작</h3>
                    <p class="sc-card-desc">선택한 템플릿은 편집기에만 열려요. 적용 버튼을 누르기 전에는 캐릭터가 바뀌지 않아요.</p>
                  </div>
                </div>
                <div class="sc-template-row">
                  <select id="sc-template" aria-label="새 스키마 템플릿"></select>
                  <button id="sc-new">편집기에 열기</button>
                </div>
              </section>
              <section class="sc-card">
                <div class="sc-card-head">
                  <div>
                    <h3 class="sc-card-title">Lua 브리지</h3>
                    <p class="sc-card-desc">플러그인의 직접 보조 모델 호출이 차단된 환경에서 사용하는 우회 연결이에요.</p>
                  </div>
                </div>
                <div class="sc-install-actions">
                  <button id="sc-luabridge">설치/갱신</button>
                  <button id="sc-luabridge-rm" class="danger">브리지 제거</button>
                </div>
                <p class="sc-card-desc">설치 후 플러그인 설정의 <span class="sc-code-i">aux_model_mode</span>를 <span class="sc-code-i">lua</span>로 설정해요.</p>
              </section>
            </div>
          </div>
          <div id="sc-schema-report" class="report"></div>
        </div>

        <div class="sc-page" id="sc-page-save">
          <header class="sc-page-head">
            <div>
              <h2>세이브</h2>
              <p>현재 채팅의 상태를 파일로 보관하거나 다른 채팅과 기기에서 복원해요.</p>
            </div>
          </header>
          <div class="sc-save-grid">
            <section class="sc-card sc-save-action">
              <div class="sc-card-body">
                <h3 class="sc-card-title">파일로 내보내기</h3>
                <p class="sc-card-desc">현재 상태, 스냅샷 이력과 스키마를 하나의 SimCore 세이브 파일로 저장해요.</p>
                <button id="sc-export">세이브 내보내기</button>
              </div>
            </section>
            <section class="sc-card sc-save-action">
              <div class="sc-card-body">
                <h3 class="sc-card-title">파일에서 가져오기</h3>
                <p class="sc-card-desc">SimCore 세이브 JSON을 읽어 현재 채팅에 상태와 스냅샷을 복원해요. 무엇이 바뀌는지 먼저 보여 주고, 한 번 더 누르면 넣어요.</p>
                <button id="sc-import">세이브 가져오기</button>
                <input type="file" id="sc-import-file" accept=".json" style="display:none">
              </div>
            </section>
            <section class="sc-card sc-save-action">
              <div class="sc-card-body">
                <h3 class="sc-card-title">채팅 미러에서 복원</h3>
                <p class="sc-card-desc">다른 기기에서 옮겨 온 채팅처럼 기록이 없을 때, 채팅 미러에 남은 변수값을 되살려요. 게시판 · 메신저 · 시트 칸은 지금 것 그대로예요.</p>
                <button id="sc-mirror">미러에서 복원</button>
              </div>
            </section>
          </div>
          <section class="sc-card sc-option-card">
            <label class="sc-check"><input type="checkbox" id="sc-import-schema" checked>
              가져올 때 동봉된 스키마도 함께 복원</label>
            <p class="sc-card-desc">켜면 세이브의 변수·규칙·이벤트·액션까지 복원해요. 기존 스키마는 자동 백업되며
              편집 작업공간의 백업 복원으로 되돌릴 수 있어요. 끄면 현재 스키마를 유지하고 호환되는 변수값만 가져와요.</p>
          </section>
          <section class="sc-card sc-option-card" id="sc-gh-card">
            <div class="sc-card-head">
              <h3 class="sc-card-title">GitHub 봇 업데이트</h3>
              <span id="sc-gh-version"></span>
            </div>
            <label for="sc-gh-url" class="sc-card-desc">공개 GitHub 번들 주소</label>
            <div class="sc-gh-row">
              <input id="sc-gh-url" type="url" spellcheck="false" autocomplete="off" maxlength="2048" placeholder="제작자가 안내한 .json 파일 주소">
              <button id="sc-gh-check">업데이트 확인</button>
            </div>
            <p class="sc-card-desc" id="sc-gh-source"></p>
            <div id="sc-gh-report" aria-live="polite"></div>
            <button id="sc-gh-apply" class="primary" hidden>업데이트 적용</button>
            <button id="sc-gh-cancel" hidden>취소</button>
            <details>
              <summary>제작자용 · GitHub 배포</summary>
              <p class="sc-card-desc">위에 배포할 파일의 주소를 넣고, 내려받은 전체 번들을 직접 GitHub에 올려 주세요. 다음 판도 같은 카드에서 내보내 같은 주소의 파일을 교체하세요. 심코어에는 계정이나 토큰을 입력하지 마세요.</p>
              <div class="sc-card-desc" id="sc-gh-last"></div>
              <label for="sc-gh-note">변경 내용 (선택)</label>
              <textarea id="sc-gh-note" rows="2" maxlength="1000" placeholder="받는 사람이 적용 전에 볼 내용"></textarea>
              <button id="sc-gh-export">GitHub용 전체 번들 내보내기</button>
              <div id="sc-gh-result" aria-live="polite"></div>
            </details>
          </section>
          <section class="sc-card sc-option-card">
            <h3 class="sc-card-title">🧳 개조 번들 (배포 도구)</h3>
            <p class="sc-card-desc">이 캐릭터의 로어북 전체와 정규식을 한 파일로 묶어요. 개조판을 나눌 때 카드 대신
              이 파일을 배포하면, 받는 분은 원본 카드 위에 [번들 넣기] 한 번으로 끝나요 — 시스템(⚙simcore)도
              로어북에 실려 함께 갑니다. <b>🧩 조각</b>은 원하는 것만 골라(지도 하나, 로어 폴더 하나 …) 내는 번들이에요:
              받는 봇의 것은 그대로 두고 그 위에 얹고, 같은 조각의 다음 판을 넣으면 받는 분이 고친 것은 남긴 채 바뀐 것만 들어가요.
              넣기 전 상태는 자동 백업되고 [교체 되돌리기]로 복구할 수 있어요. 인사말·이미지·트리거는 건드리지 않아요.</p>
            <div class="sc-card-body" style="display:flex;gap:8px;flex-wrap:wrap;">
              <button id="sc-bundle-export">번들 내보내기</button>
              <button id="sc-bundle-apply">번들 넣기</button>
              <button id="sc-bundle-revert">교체 되돌리기</button>
              <input type="file" id="sc-bundle-file" accept=".json" style="display:none">
              <input type="file" id="sc-bundle-recipe-file" accept=".json" style="display:none">
            </div>
            <div id="sc-bundle-report" class="report"></div>
            <div id="sc-bundle-picker" class="report"></div>
          </section>
          <div id="sc-save-report" class="report"></div>
        </div>

        <div class="sc-page" id="sc-page-help">
          <header class="sc-page-head">
            <div>
              <h2>개념 정리 — 이것만 알면 돼요</h2>
              <p>개념이 헷갈리면 [편집 작업공간]의 [템플릿에서 시작]으로 장르 템플릿을 열어보세요. 실제 설정 예시를 함께 보면 더 쉽게 이해할 수 있어요.</p>
            </div>
          </header>
          <div class="sc-help">
            <h3 id="sc-help-flow">한 턴의 진행 순서</h3>
            <div class="sc-help-steps">
              <div class="sc-help-step">
                <span class="sc-help-step-num">01</span>
                <span class="sc-help-step-title">입력 준비</span>
                <span class="sc-help-step-desc">현재 상태, 지시문과 지난 턴의 이벤트 알림을 준비해요.</span>
              </div>
              <div class="sc-help-step">
                <span class="sc-help-step-num">02</span>
                <span class="sc-help-step-title">이야기 작성</span>
                <span class="sc-help-step-desc">준비한 정보를 받은 메인 모델이 이야기를 작성해요.</span>
              </div>
              <div class="sc-help-step">
                <span class="sc-help-step-num">03</span>
                <span class="sc-help-step-title">변화 분석</span>
                <span class="sc-help-step-desc">보조 모델이 이야기를 분석하고 변화량을 JSON으로 반환해요.</span>
              </div>
              <div class="sc-help-step">
                <span class="sc-help-step-num">04</span>
                <span class="sc-help-step-title">엔진 처리</span>
                <span class="sc-help-step-desc">변화량, 정기 계산, 조건 이벤트와 랜덤 이벤트를 순서대로 처리해요.</span>
              </div>
            </div>
            <div class="sc-note">⚠ <b>규칙과 이벤트의 조건식·가중치는 모델에 전달되지 않아요.</b>
              해당 계산은 플러그인이 직접 처리하고 모델에는 결과만 전달해요.
              발생한 이벤트를 모델에게 알려야 한다면 <b>notify</b>를 작성해 주세요.</div>
            <div class="sc-note">💡 <b>메시지 끝의 ⟦simcore:N⟧ 번호는 턴 순번이 아니라 몇 번째 메시지인가예요.</b>
              유저 메시지도 번호를 하나씩 차지해서 봇 메시지끼리는 번호가 건너뛰는 게 정상이에요
              (붙어 있는 번호는 유저 입력 없이 보낸 턴이고요). 리롤과 메시지 삭제 복원이
              이 번호를 기준으로 맞아 들어가니 이상 현상이 아니에요.</div>

            <h3 id="sc-help-vars">변수 (vars)</h3>
            <p>시뮬레이션이 직접 저장하고 변경하는 값이에요. 모든 변수에는 영문 ID, 표시 이름, 타입과 설명을 적을 수 있어요.
              실제로 지원하는 여섯 가지 타입과 타입별 설정은 다음과 같아요.</p>
            <ul class="sc-help-grid sc-help-var-grid">
              <li class="sc-help-var-card" data-kind="int">
                <span class="sc-help-var-kicker">숫자 <span class="sc-help-var-code">int</span></span>
                <b class="sc-help-var-title">정수</b>
                <span class="sc-help-var-desc">체력, 자금, 인구처럼 소수점 없이 세는 값이에요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>시작값 · 최소 · 최대 · 표시 형식</dd></div>
                  <div><dt>갱신</dt><dd>현재 값에 정수 변화량을 더해요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">자금 100 → 변화량 −5 → 95</dd></div>
                </dl>
              </li>
              <li class="sc-help-var-card" data-kind="float">
                <span class="sc-help-var-kicker">숫자 <span class="sc-help-var-code">float</span></span>
                <b class="sc-help-var-title">실수</b>
                <span class="sc-help-var-desc">온도나 비율처럼 소수점이 필요한 값이에요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>시작값 · 최소 · 최대 · 표시 형식</dd></div>
                  <div><dt>갱신</dt><dd>현재 값에 소수 변화량을 더해요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">온기 2.5 → 변화량 +0.5 → 3.0</dd></div>
                </dl>
              </li>
              <li class="sc-help-var-card" data-kind="text">
                <span class="sc-help-var-kicker">문장 <span class="sc-help-var-code">text</span></span>
                <b class="sc-help-var-title">텍스트</b>
                <span class="sc-help-var-desc">상황이나 관계처럼 문장으로 표현하는 값이에요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>시작값 · 최대 글자 수</dd></div>
                  <div><dt>갱신</dt><dd>기존 내용을 새 문장 전체로 교체해요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">관계: "경계함" → "조금 신뢰함"</dd></div>
                </dl>
              </li>
              <li class="sc-help-var-card" data-kind="bool">
                <span class="sc-help-var-kicker">상태 <span class="sc-help-var-code">bool</span></span>
                <b class="sc-help-var-title">참·거짓</b>
                <span class="sc-help-var-desc">기근 여부처럼 켜짐과 꺼짐으로 구분해요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>시작 시 켜짐 또는 꺼짐</dd></div>
                  <div><dt>갱신</dt><dd><span class="sc-help-var-code">true</span> 또는 <span class="sc-help-var-code">false</span>로 바꿔요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">기근: false → true</dd></div>
                </dl>
              </li>
              <li class="sc-help-var-card" data-kind="enum">
                <span class="sc-help-var-kicker">고정 선택 <span class="sc-help-var-code">enum</span></span>
                <b class="sc-help-var-title">선택지</b>
                <span class="sc-help-var-desc">계절처럼 미리 정해 둔 값 중 하나를 사용해요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>선택지 목록 · 시작값</dd></div>
                  <div><dt>갱신</dt><dd>등록된 선택지 중 하나로 교체해요. 다른 값은 거부해요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">봄 · 여름 · 가을 · 겨울</dd></div>
                </dl>
              </li>
              <li class="sc-help-var-card" data-kind="list">
                <span class="sc-help-var-kicker">여러 항목 <span class="sc-help-var-code">list</span></span>
                <b class="sc-help-var-title">목록</b>
                <span class="sc-help-var-desc">인벤토리나 단서처럼 여러 항목을 함께 저장해요.</span>
                <dl class="sc-help-var-fields">
                  <div><dt>설정</dt><dd>시작 아이템 · 최대 개수 · 아이템 글자 수</dd></div>
                  <div><dt>갱신</dt><dd>목록 전체를 바꾸지 않고 필요한 항목만 추가하거나 제거해요.</dd></div>
                  <div><dt>예시</dt><dd class="sc-help-var-example">추가: 지도 / 제거: 빈 물통</dd></div>
                </dl>
              </li>
            </ul>

            <h3 id="sc-help-derived">파생 변수 (derived)</h3>
            <p>다른 변수로 <b>자동 계산하는 읽기 전용 값</b>이에요. 따로 저장하지 않으며 규칙이나 AI가 직접 변경할 수 없어요.
              인구가 늘면 세수도 늘어나는 것처럼, 반복해서 사용하는 계산 관계를 한 줄로 정리할 때 사용해요.</p>
            <span class="sc-example-label">계산 예시</span>
            <pre class="sc-code">월세수  = round(인구 * 0.3)      ← 인구가 바뀌면 자동으로 따라 바뀜
순익   = 매출 - 인건비 - 임대료   ← 파생끼리 이어 붙일 수도 있다</pre>
            <div class="sc-note">파생 변수를 사용하면 규칙을 짧게 유지할 수 있어요.
              긴 계산식을 매번 반복하는 대신 <b>자금 = 자금 + 순익</b>처럼 작성하면 돼요.</div>

            <h3 id="sc-help-rules">규칙 · 이벤트 (rules)</h3>
            <ul class="sc-help-grid">
              <li><b>정기 계산(onTurn)</b> — 매 턴 반드시 실행해요. 시간 경과, 이자, 식량 소비 등에 사용해요.
                위에서부터 순서대로 계산하므로 <b>배치 순서에 따라 결과가 달라질 수 있어요.</b></li>
              <li><b>조건 이벤트(events)</b> — <b>when</b> 조건이 참이면 발동해요. 조건이 계속 참이면 다음 턴에도 다시 발동해요.
                한 번만 실행하려면 <b>once</b>를 켜거나, 실행 후 조건이 거짓이 되도록 설정해 주세요.
                <br>예: <span class="sc-code-i">기근 시작</span>의 조건을 <span class="sc-code-i">식량 &lt;= 0 <b>and not 기근</b></span>으로 설정하면,
                발동하면서 기근이 켜지고 다음 턴에는 조건이 거짓이 돼요.</li>
              <li><b>랜덤 이벤트(randomEvents)</b> — 정해진 확률과 조건에 따라 발생하는 예측 불가능한 사건이에요.</li>
            </ul>

            <h3 id="sc-help-weight">가중치 (weight)와 랜덤 이벤트</h3>
            <p>먼저 이번 턴에 랜덤 이벤트가 발생할지 정하고, 발생한다면 조건을 통과한 후보 중 하나를 골라요.</p>
            <div class="sc-help-steps sc-help-steps-two">
              <div class="sc-help-step">
                <span class="sc-help-step-num">01</span>
                <span class="sc-help-step-title">이번 턴에 발생하는가</span>
                <span class="sc-help-step-desc"><b>chancePerTurn</b>이 턴당 발생률이에요.<br><span class="sc-code-i">0.3 → 매 턴 30%</span><br>
                  시간이 흐르는 봇이면 <b>⏳ 게이지</b>(v1.14)를 권해요 — 보이지 않는 게이지가 작중 하루마다 차고 100이면 터져요. 채팅을 빨리 넘기든 한 날에 오래 머물든 작중 시간 기준이에요.</span>
              </div>
              <div class="sc-help-step">
                <span class="sc-help-step-num">02</span>
                <span class="sc-help-step-title">어느 이벤트가 선택되는가</span>
                <span class="sc-help-step-desc">조건과 쿨다운을 통과한 후보끼리 <b>weight</b>를 비교해 하나를 선택해요.</span>
              </div>
            </div>
            <span class="sc-example-label">세 이벤트가 모두 선택 가능한 경우</span>
            <table class="sc-weight-table">
              <thead><tr><th>후보 이벤트</th><th>weight</th><th>선택 확률</th></tr></thead>
              <tbody>
                <tr><td>산적 습격</td><td>3</td><td>3 / 6 · 50%</td></tr>
                <tr><td>행상인 방문</td><td>2</td><td>2 / 6 · 약 33%</td></tr>
                <tr><td>역병</td><td>1</td><td>1 / 6 · 약 17%</td></tr>
              </tbody>
              <tfoot><tr><td>합계</td><td>6</td><td>후보끼리 나눠 가짐</td></tr></tfoot>
            </table>
            <dl class="sc-help-facts">
              <div><dt>weight</dt><dd><b>고정 확률이 아니라 상대 비중</b>이에요. 합계를 100으로 맞출 필요는 없어요.</dd></div>
              <div><dt>cooldown</dt><dd>이벤트가 발생한 뒤, 다시 후보가 되기까지 기다리는 턴 수예요.</dd></div>
            </dl>

            <h3 id="sc-help-directives">지시문 (directives)</h3>
            <p>조건이 참인 <b>동안 매 턴</b> 메인 모델에 전달하는 연출 지침이에요. 변수를 바꾸지 않고 <b>이야기의 표현 방향</b>만 정해요.
              <b>notify</b>가 발생한 사건을 한 번 알리는 기능이라면, 지시문은 현재 상태에 맞는 표현을 계속 요청하는 기능이에요.</p>
            <span class="sc-example-label">지시문 예시</span>
            <pre class="sc-code">조건: 기근            → "굶주림과 흉흉한 민심이 묘사에 배어야 한다"
조건: 관계 == "썸"    → "연인이 아니다. 확신 대신 망설임으로 그려라"
조건: 진상 미공개      → "범인을 직접 말하지 마라. 단서만 흘려라"</pre>

            <h3 id="sc-help-actions">액션 (actions)</h3>
            <p>유저가 직접 선택하는 행동 버튼이에요. 버튼을 누르면 바로 실행되지 않고 <b>다음 메시지에 쓸 행동으로 준비(●)</b>돼요.
              이후 <b>다음 메시지를 보낼 때</b> 효과와 AI 전달문을 함께 적용해요.</p>
            <ul class="sc-help-grid">
              <li><b>1회성</b> — 한 번 적용하면 자동으로 준비 상태가 풀려요.</li>
              <li><b>지속</b> — 직접 끌 때까지 다음 턴에도 계속 적용해요.</li>
              <li><b>조건(when)</b>을 만족하지 않거나 <b>쿨다운</b> 중이면 사용할 수 없어요.</li>
            </ul>

            <h3 id="sc-help-ai">AI 설정 (updater)</h3>
            <p>AI 설정에 <b>등록한 변수만</b> 보조 모델이 변경할 수 있어요.
              등록하지 않은 변수는 규칙·이벤트·액션을 통해서만 변경돼요.</p>
            <ul class="sc-help-grid">
              <li><b>증감 한도</b>를 설정해 주세요. 한도가 없으면 보조 모델이 지나치게 큰 변화량을 제안할 수 있어요.</li>
              <li><b>얻는 한도와 잃는 한도</b>를 따로 설정할 수 있어요. 예를 들어 호감도를
                <span class="sc-code-i">최대 +8 / 최대 −15</span>로 설정하면 천천히 오르고 빠르게 떨어지도록 만들 수 있어요.</li>
              <li>정기 계산에서 이미 처리하는 변화는 AI 안내문에 <b>중복 반영하지 말아 달라</b>고 적어 주세요.</li>
            </ul>

            <h3 id="sc-help-status">상태창과 프롬프트의 차이</h3>
            <table>
              <tr><th>항목</th><th>보는 쪽</th><th>쓰임</th></tr>
              <tr><td>상태창(statusUI)</td><td><b>유저</b></td><td>메시지에 표시하는 표예요. 숨길 값은 제외할 수 있어요.</td></tr>
              <tr><td>프롬프트 상태(promptState)</td><td><b>메인 모델</b></td><td>현재 상황을 메인 모델에 알려주는 상태 블록이에요.</td></tr>
              <tr><td>변수 설명(desc)</td><td><b>보조 모델</b></td><td>변수를 언제 얼마나 바꿔야 하는지 알려주는 설명이에요.</td></tr>
            </table>
            <div class="sc-note">추리 템플릿의 <b>진상</b> 변수가 대표적인 예예요.
              메인 모델은 진상을 알아야 하므로 프롬프트에는 포함하지만, 유저에게 숨겨야 하므로 상태창에서는 제외해요.</div>

            <h3 id="sc-help-expr">수식에서 사용할 수 있는 표현</h3>
            <span class="sc-example-label">지원 연산자와 함수</span>
            <pre class="sc-code">+ - * / %        비교: == != &gt; &lt; &gt;= &lt;=      and  or  not
조건 ? 참값 : 거짓값
round() floor() ceil() abs() min(a,b) max(a,b) clamp(값,최소,최대)
rand(최소,최대)   ← 규칙·이벤트 효과에서만 사용할 수 있어요. 조건식에서는 사용할 수 없어요.
count(목록)  has(목록, "항목")</pre>
            <div class="sc-note">대입문, 반복문, 사용자 함수 정의는 지원하지 않아요.
              봇 설정을 코드가 아닌 안전한 <b>규칙표</b>로 처리하기 위한 제한이에요.</div>

          </div>
        </div>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    // 메인 탭 전환
    // 작업도구 4항목은 같은 edit 페이지 — 층만 바꾸므로 페이지 머리글도 여기서 같이 간다
    const FLOOR_HEADS = {
      top: ['AI 어시스턴트', '봇 설정을 읽혀 대화로 작업본을 만들고 진단으로 굴려 봐요.'],
      json: ['JSON 관리자', 'JSON을 통째로 붙여 넣거나 패치를 검사해 작업본에 적용해요.'],
      assets: ['에셋 관리자', '캐릭터 에셋을 팩으로 묶어 상황에 맞는 이미지가 서사에 실리게 해요.'],
      deep: ['세부 편집기', '변수·규칙·이벤트·상태창을 항목별로 직접 편집해요.'],
      bible: ['봇 제작', '봇 설정을 대화로 정리해 설정집을 만들고, 로어북(폴더째)·캐릭터 시트 초안을 복사해 가요. 캐릭터엔 아무것도 쓰지 않아요.'],
    };
    const FLOOR_HEAD_TAIL = ' 어느 도구에서 수정해도 같은 작업본이고, 캐릭터 반영은 [파일관리 → 편집 작업공간]에서 해요.';
    for (const tab of root.querySelectorAll('.sc-maintab')) {
      tab.onclick = () => {
        for (const t of root.querySelectorAll('.sc-maintab')) t.classList.toggle('on', t === tab);
        for (const p of root.querySelectorAll('.sc-page')) p.classList.toggle('on', p.id === 'sc-page-' + tab.dataset.page);
        root.classList.toggle('sc-floor-bible', tab.dataset.page === 'edit' && tab.dataset.floor === 'bible'); // 봇 제작 층엔 스키마 경고 배너를 안 보인다 (v1.18.1)
        if (tab.dataset.page === 'edit') {
          ensureEditor();
          editor.setFloor(tab.dataset.floor || 'top'); // 층 = 사이드 내비 항목 (v0.47.4)
          const head = FLOOR_HEADS[tab.dataset.floor || 'top'];
          if (head) {
            document.getElementById('sc-edit-title').textContent = head[0];
            document.getElementById('sc-edit-desc').textContent = head[1] + (tab.dataset.floor === 'bible' ? '' : FLOOR_HEAD_TAIL); // 봇 제작은 작업본과 무관 (v1.18.1)
          }
        }
        // 작업공간의 [캐릭터에 적용]은 편집기의 작업본을 읽는다 — 편집 도구를 안 거치고
        // 바로 들어와도 눌리게 여기서 준비한다 (없으면 설치본이 그대로 실려 무해)
        if (tab.dataset.page === 'work') ensureEditor();
      };
    }

    document.getElementById('sc-close').onclick = () => {
      panelVisible = false; Risuai.hideContainer();
      // 패널이 떠 있어 미뤘던 클릭 초기화를 이제 시도한다 (권한창이 가려지지 않는 시점)
      if (hitState === 'pending') setTimeout(() => { initClickControls().catch(() => {}); }, 400);
    };
    document.getElementById('sc-reload').onclick = async () => { charKey = null; await loadForCurrentChar(); renderPanel(); };
    document.getElementById('sc-resetall').onclick = async () => {
      if (!session || turnBusyNote(document.getElementById('sc-start-say'))) return;
      if (!pressTwice(document.getElementById('sc-resetall'), '한 번 더 누르면 전부 지워요')) return;
      const rep = document.getElementById('sc-status');
      await withProgress(rep, ['sc-resetall', 'sc-reload'], '상태 초기화 중',
        (progress) => session.resetAll(progress));
      histStates = new Map(); histPending.clear();   // 램 캐시도 비운다 (v1.7.3) — 옛 out:N이 상태창으로 되살아나지 않게
      lastOutIndex = -1;
      lastChangeLog = [];
      if (startPresetId) session.applyPreset(startPresetId);   // 새 채팅과 같은 자리에서 시작한다 (v1.59.0) — 전엔 나갔다 와야 얹혀, 그사이 고친 값을 덮었다
      await persistCurrent();   // 첫 전송 전 슬롯에 저장 (v1.14.12) — 전엔 초기화 직후 전송 없이 재로드하면 채팅 시드의 시작 시각으로 돌아갔다
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      await mirrorVars(chaIdx, chatIdx);
      await syncControls();
      renderPanel();
    };

    // ── 봇 편집: 블록 편집기 + 설치 ──
    // installSchemaToCurrentChar·runInstall은 스켈레톤 밖(IIFE 레벨)에 산다 (v1.0.7) —
    // renderPanel의 더티 배너 [지금 적용]도 부르는데, 여기 안에 두면 그 참조가 끊긴다.
    document.getElementById('sc-install').onclick = () => runInstall(document.getElementById('sc-schema-report'));
    // 자동 백업에서 편집기로 복원 (바로 설치하지 않고 검토 후 [설치]를 누르게 함)
    document.getElementById('sc-schema-restore').onclick = async () => {
      const rep = document.getElementById('sc-schema-report');
      const char = await Risuai.getCharacter();
      if (!char) return;
      // 전엔 다섯 개를 쌓아 두고 맨 위 하나만 열어 주었다 — 두 번 적용한 뒤에는 그 앞 판으로 갈 길이 없었다 (v1.59.0)
      const keys = (await backupKeys(schemaBkKeyBase(char))).reverse(), rows = [];
      if (!keys.length) { rep.innerHTML = '<span class="status-warn">이 캐릭터의 스키마 자동 백업이 없음</span>'; return; }
      for (const key of keys) {
        try { const s = JSON.parse(await backupRead(key)); rows.push({ key, what: `'${s.meta?.name ?? '이름 없음'}' · 변수 ${[].concat(s.vars ?? []).length}개` }); }
        catch { rows.push({ key, what: '읽을 수 없는 백업', bad: true }); }
      }
      backupListInto(rep, '어느 때의 스키마를 편집기에 열까요? 열기만 해서는 캐릭터가 안 바뀌어요.', rows, '편집기에 열기', async (key, btn) => {
        if (!draftGate(btn)) return;
        try {
          loadIntoEditor(JSON.parse(await backupRead(key)), ''); // 이 백업은 기본 판(⚙simcore)의 것 — 프로필 백업은 [🔀 프로필 → ↶ 되돌리기] (v1.24.0)
          rep.innerHTML = `<span class="status-ok">✓ ${escapeText(backupWhen(key))} 백업을 편집기에 불러옴 — 내용 확인 후 [캐릭터에 적용]을 눌러야 적용됨${profileList.length ? ' · 기본 판으로 들어가요' : ''}</span>`;
        } catch (e) {
          rep.innerHTML = `<span class="status-bad">백업 해석 실패: ${escapeText(e.message)}</span>`;
        }
      });
    };
    document.getElementById('sc-uninstall').onclick = async () => {
      const char = await Risuai.getCharacter();
      if (!char?.globalLore) return;
      if (!await canWrite()) { document.getElementById('sc-schema-report').innerHTML = `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>`; return; }
      // 제거 전에도 자동 백업 (제거 → 새 설치 흐름에서 이전 스키마가 영영 사라지는 사고 방지)
      const removing = char.globalLore.find((l) => l.comment === SCHEMA_LORE_COMMENT);
      if (removing) {
        try { await backupPush(schemaBkKeyBase(char), removing.content, 5); }
        catch (e) { console.log('[simcore] 스키마 백업 실패:', e.message); }
      }
      char.globalLore = char.globalLore.filter((l) => l.comment !== SCHEMA_LORE_COMMENT);
      char.triggerscript = (char.triggerscript || []).filter((t) => t.comment !== LUA_BRIDGE_COMMENT);
      if (hasCssSlot(char.backgroundHTML)) char.backgroundHTML = dropCssSlot(char.backgroundHTML);   // (v1.61.0)
      // 🧩 번들 지문도 지운다 (v1.25.0) — 조각이 넣은 스키마 단위가 같이 사라지는데 지문만 남으면, 그 조각을 다시 넣을 때 전부 "내가 지움"으로 판정된다
      try { await clearBundleBases(char); } catch (e) { console.log('[simcore] 번들 지문 정리 실패:', e.message); }
      // 🔀 프로필(⚙simcore:이름)은 남긴다 (v1.24.0) — 키가 절대 안 걸리는 꺼진 항목이라 무해하고, 기본 판을 다시 설치하면 그대로 이어진다
      const keptProfiles = char.globalLore.filter((l) => profileMod.profileNameOf(l) != null).length;
      await Risuai.setCharacter(char);
      await vnFsOff();
      charKey = null; session = null; schema = null;
      await loadForCurrentChar();
      renderPanel();
      if (keptProfiles) {
        const rep = document.getElementById('sc-schema-report');
        if (rep) rep.innerHTML = `<span class="status-ok">✓ 제거 완료 — 🔀 프로필 ${keptProfiles}개는 로어북에 남겨 뒀어요 (꺼진 항목이라 무해 · 기본 판을 다시 설치하면 그대로 이어져요. 지우려면 리수 로어북에서 ⚙simcore:… 항목을)</span>`;
      }
    };
    document.getElementById('sc-copy').onclick = async () => {
      const char = await Risuai.getCharacter();
      const lore = (char?.globalLore || []).find((l) => l.comment === SCHEMA_LORE_COMMENT);
      if (!lore) return;
      // 🔀 프로필이 있으면 이 채팅이 도는 판의 설치본 (v1.24.0) — 다른 판은 [🔀 프로필 → 편집기에 열기]
      if (profileList.length) {
        const t = editorTargetNow();
        if (t.schema) { loadIntoEditor(t.schema, t.profile); editorChatProfile = currentProfile ?? ''; renderPanel(); }
        return;
      }
      try { loadIntoEditor(JSON.parse(lore.content)); renderPanel(); } catch {}
    };
    const tplSelect = document.getElementById('sc-template');
    for (const [key, t] of Object.entries(TEMPLATES)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = t.label;
      tplSelect.appendChild(opt);
    }
    document.getElementById('sc-new').onclick = () => {
      const t = TEMPLATES[tplSelect.value];
      if (!t || !draftGate(document.getElementById('sc-new'))) return;
      ensureEditor();
      editor.setSchema(JSON.parse(JSON.stringify(t.schema))); // 기준선은 갱신하지 않음 → '설치본과 다름' 경고가 뜬다
      renderPanel();
    };

    // ── 보조 모델 연결 테스트 (유저 제스처 컨텍스트에서의 차단 여부 확정 진단) ──
    document.getElementById('sc-auxtest').onclick = async () => {
      lastAux = { status: '테스트 호출 중...', raw: '', applied: lastAux.applied };
      renderPanel();
      const r = await callAuxLLM('연결 테스트다. 정확히 {"ok":true} 만 출력하라.', 60);
      if (r && r.blocked) {
        lastAux.status = '테스트 결과: 차단됨 — 버튼 클릭 시점에도 차단이므로 이 환경은 플러그인 LLM 호출 전면 차단. '
          + '[편집 작업공간]의 [루아 브리지 설치] + aux_model_mode=lua 사용을 권장';
      } else if (typeof r === 'string') {
        lastAux.status = '테스트 결과: 성공 — 플러그인 호출 자체는 허용됨 (자동 갱신이 안 되면 다시 알려줘)';
      } else {
        lastAux.status = '테스트 결과: 실패 — ' + lastAux.status;
      }
      renderPanel();
    };

    // ── 마지막 응답 다시 반영 (v1.58.0) ── 못 받은 응답이면 바로, 멀쩡한 응답이면 두 번 눌러야 — 그 뒤에 손댄 것이 응답 직후로 돌아간다
    document.getElementById('sc-auxredo').onclick = async () => {
      if (!session?.current?.meta?.auxMiss && Date.now() - auxRedoSure > 8000) {
        auxRedoSure = Date.now(); auxRedoSay = ''; renderPanel();
        setTimeout(() => { if (panelBuilt) renderPanel(); }, 8100);
        return;
      }
      auxRedoSure = 0; auxRedoSay = '';
      const r = await redoAux();
      auxRedoSay = r.ok ? (r.count ? `✓ 상태창에 반영했어요 — 바뀐 것 ${r.count}가지` : '✓ 다시 봤어요 — 바뀐 것은 없어요') : r.told ? '' : `⚠ ${r.why}`;
      renderPanel();
    };

    // ── 클릭 조작 다시 연결 (v0.43) ──
    // 권한 확인창(alertConfirm)은 이 패널 뒤에 뜨면 자동 거부로 저장되므로, 반드시 패널을
    // 먼저 닫고 나서 시도한다. 이미 거부가 저장돼 있으면 창 없이 즉시 null — 그건 리수 설정의
    // 방패 아이콘(권한 초기화)으로만 풀 수 있어 안내만 한다.
    document.getElementById('sc-hitretry').onclick = async () => {
      panelVisible = false;
      await Risuai.hideContainer();
      setTimeout(async () => {
        hitState = 'idle';
        try { await initClickControls(); } catch {}
        const msg = hitState === 'on'
          ? '클릭 조작 켜짐 — 상태창의 액션 범례·갈림길 선택지를 직접 누를 수 있어요.'
          : '클릭 조작을 켜지 못했어요 (권한 없음). 방금 권한 창에서 거부했거나 이전에 거부한 적이 있다면, 리수 설정 → 플러그인 → simcore 줄의 방패 아이콘(권한 초기화)을 누른 뒤 다시 시도해 주세요.';
        try { await Risuai.alert(msg); } catch {}
      }, 400);
    };

    // ── 루아 브리지 설치/제거 ──
    document.getElementById('sc-luabridge').onclick = async () => {
      const rep = document.getElementById('sc-schema-report');
      if (!schema) { rep.innerHTML = '<span class="status-bad">먼저 스키마를 캐릭터에 설치해야 함</span>'; return; }
      const char = await Risuai.getCharacter();
      if (!char) { rep.innerHTML = '<span class="status-bad">캐릭터가 선택되지 않음</span>'; return; }
      if (!await canWrite()) { rep.innerHTML = `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>`; return; }
      installLuaBridgeOn(char, bridgeSetCurrent()); // 🔀 프로필이 있으면 판마다 (v1.24.0)
      await Risuai.setCharacter(char);
      rep.innerHTML = '<span class="status-ok">✓ 루아 브리지 설치/갱신 완료 — 이제 플러그인 설정에서 aux_model_mode를 lua로 바꾸면 '
        + '다음 턴부터 루아 경로(axLLM)로 변수 갱신이 돈다. 캐릭터의 LLA(low level access) 체크는 자동으로 켰지만, '
        + '캐릭터 설정 → Scripts에서 켜져 있는지 한번 확인해줘.</span>';
    };
    document.getElementById('sc-luabridge-rm').onclick = async () => {
      const rep = document.getElementById('sc-schema-report');
      const char = await Risuai.getCharacter();
      if (!char) return;
      if (!await canWrite()) { rep.innerHTML = `<span class="status-bad">${escapeText(WRITE_OFF_MSG)}</span>`; return; }
      char.triggerscript = (char.triggerscript || []).filter((t) => t.comment !== LUA_BRIDGE_COMMENT);
      await Risuai.setCharacter(char);
      rep.innerHTML = '<span class="status-ok">✓ 루아 브리지 제거됨</span>';
    };

    // ── 세이브 ──
    const SAVE_BTNS = ['sc-export', 'sc-import', 'sc-mirror'];
    document.getElementById('sc-export').onclick = async () => {
      if (!session) return;
      const rep = document.getElementById('sc-save-report');
      try {
        const data = await withProgress(rep, SAVE_BTNS, '세이브 내보내는 중',
          (progress) => session.exportData(lastOutIndex, progress));
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `simcore-save-${(schema.meta?.name ?? 'save').replace(/[^\w가-힣-]/g, '_')}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        const n = Object.keys(data.snapshots || {}).length;
        rep.innerHTML = `<span class="status-ok">✓ 내보내기 완료 — 스냅샷 ${n}개, 스키마 동봉됨</span>`;
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">내보내기 실패: ${escapeText(e.message)}</span>`;
      }
    };
    // 세이브 가져오기는 이 채팅의 기록을 통째로 간다 — 번들처럼 요약을 보이고 한 번 더 눌러야 넣는다 (v1.59.0).
    // 전엔 파일을 고르는 순간 바뀌어, 남의 봇 세이브를 잘못 집으면 봇 설정과 이 채팅의 게시판 · 톡방이 말없이 사라졌다
    let importPending = null;   // { data, until, at } — at = 요약을 본 캐릭터 · 채팅
    const importSpot = async () => { const c = await Risuai.getCharacter(); return `${c?.chaId ?? c?.name}:${await Risuai.getCurrentChatIndex()}`; };
    document.getElementById('sc-import').onclick = () => {
      if (importPending && Date.now() < importPending.until) return runSaveImport();
      if (importPending) document.getElementById('sc-save-report').innerHTML = '<span class="status-warn">확인 시간이 지나 처음부터 다시 — 파일을 다시 골라 주세요.</span>';
      importPending = null;
      document.getElementById('sc-import-file').click();
    };
    document.getElementById('sc-import-schema').onchange = () => { if (importPending) showImportPlan(); };
    document.getElementById('sc-import-file').onchange = async (ev) => {
      const rep = document.getElementById('sc-save-report');
      const file = ev.target.files?.[0];
      ev.target.value = '';   // 늘 비운다 — 남아 있으면 같은 파일을 다시 골라도 브라우저가 알려 주지 않는다
      importPending = null;
      if (!file || turnBusyNote(rep)) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || data.simcoreSave !== 1 || !data.current?.vars) {
          rep.innerHTML = '<span class="status-bad">세이브 파일 형식이 아님</span>'; return;
        }
        const { saved, why } = importSchemaOf(data);
        if (!session && !saved) { rep.innerHTML = `<span class="status-bad">이 캐릭터에 스키마가 없어서 가져올 수 없어요 — ${escapeText(why)}. 먼저 [편집 작업공간]에서 스키마를 설치해 주세요.</span>`; return; }
        importPending = { data, until: Date.now() + 60000, at: await importSpot() };
        showImportPlan();
      } catch (e) {
        importPending = null;   // 요약이 안 뜬 것은 넣지 않는다
        rep.innerHTML = `<span class="status-bad">가져오기 실패: ${escapeText(e.message)}</span>`;
      }
    };
    /** 동봉 스키마 — 넣을 수 있으면 { saved }, 아니면 { why: 까닭 } */
    function importSchemaOf(data) {
      if (!data.schema) return { why: '이 세이브에는 스키마가 들어 있지 않아요 (옛 형식)' };
      const v = validateSchema(data.schema);
      return v.ok ? { saved: data.schema } : { why: `이 세이브에 든 스키마가 지금 판의 검증을 못 넘어요 (오류 ${v.errors.length}건 — ${v.errors[0].path}: ${v.errors[0].msg})` };
    }
    /** 넣기 전 요약 — 어느 봇의 몇 턴 것인지, 무엇이 바뀌는지 */
    function showImportPlan() {
      const { data } = importPending, { saved, why } = importSchemaOf(data), ids = Object.keys(data.current.vars), prof = data.current.vars[PROFILE_KEY];
      const mine = session ? [...new Set([baseSchema, schema, ...profileList.map((p) => p.merged)].map((s) => s?.meta?.name).filter(Boolean))] : [], bot = data.schemaName ?? data.schema?.meta?.name;
      const lines = [`<b>'${escapeText(bot ?? '이름 없는 봇')}'</b>의 세이브 — ${Number(data.current.meta?.turn) || 0}턴 · 변수 ${ids.length}개${typeof prof === 'string' && prof ? ` · 🔀 ${escapeText(prof)} 판` : ''}`];
      if (bot && mine.length && !mine.includes(bot)) lines.push(`<span class="status-bad">⚠ 지금 봇은 '${escapeText(mine[0])}'이에요 — 다른 봇의 세이브가 아닌지 봐 주세요.</span>`);
      if (session) lines.push(data.chatId && data.chatId === session.chatId ? '이 채팅에서 내보낸 것이에요. 그때로 되돌리고, 그 뒤의 기록은 지워요.'
        : `<b>다른 채팅</b>에서 내보낸 것이에요. 이 채팅의 지금 상태(${session.current?.meta?.turn ?? 0}턴)와 기록이 이것으로 바뀌고, 되돌릴 수 없어요.`);
      if (!session) lines.push('이 캐릭터에는 스키마가 없어서, 동봉된 것을 같이 설치해요.');
      else if (why) lines.push(`${escapeText(why)}. 값만 가져오고, 봇 설정은 지금 것을 그대로 써요.`);
      else if (sig(saved) !== sig((savedProfOf(data) !== null ? installedSchemaFor(savedProfOf(data)) : schema) ?? {})) {
        const orphan = ids.filter((id) => id !== PROFILE_KEY && !(schema.vars || []).some((v) => v.id === id));
        if (document.getElementById('sc-import-schema')?.checked) lines.push(`봇 설정도 동봉된 것으로 바꿔요 (변수 ${(schema.vars || []).length}개 → ${(saved.vars || []).length}개, 이 봇의 다른 채팅에도 적용). 지금 설정은 자동 백업돼요 — 안 바꾸려면 아래 칸을 꺼 주세요.${editorDiffersFromInstalled() ? ' <b>편집기의 적용 안 한 작업본도 동봉된 것으로 바뀌어요.</b>' : ''}`);
        else lines.push(`봇 설정은 지금 것을 그대로 써요${orphan.length ? ` — 세이브의 변수 ${orphan.length}개(${escapeText(orphan.slice(0, 3).join(', '))}${orphan.length > 3 ? ' …' : ''})는 지금 설정에 없어서 안 보여요` : ''}.`);
      }
      document.getElementById('sc-save-report').innerHTML = `<div class="status-warn">${lines.join('<br>')}<br>[세이브 가져오기]를 한 번 더 누르면 넣어요 (60초 안에).</div>`;
    }
    async function runSaveImport() {
      const rep = document.getElementById('sc-save-report');
      const { data, at } = importPending;
      importPending = null;
      if (turnBusyNote(rep)) return;
      try {
        if (await importSpot() !== at) { rep.innerHTML = '<span class="status-warn">요약을 본 뒤 캐릭터나 채팅이 바뀌었어요 — 아무것도 바꾸지 않았어요. 파일을 다시 골라 주세요.</span>'; return; }
        // ① 스키마: 세이브에 동봉돼 있고 설치본과 다르면 함께 복원한다.
        //    (상태만 되돌리고 스키마는 그대로 두면 "가져왔는데 아무것도 안 변한다"가 된다)
        const { saved, why } = importSchemaOf(data);
        let schemaNote = why ? ` · ⚠ ${why} — 봇 설정은 지금 것 그대로` : '';
        // 🔀 세이브가 다른 판의 것이면 그 판으로 먼저 (v1.24.0) — 아래 대조·남는 변수 알림이 그 판 기준이 된다
        { const sp = savedProfOf(data); if (session && sp !== null && sp !== (currentProfile ?? '')) await applyProfileInPlace(sp); }
        if (!session) {
          if (!saved) { rep.innerHTML = `<span class="status-bad">이 캐릭터에 스키마가 없어서 가져올 수 없어요 — ${escapeText(why)}</span>`; return; }
          const r = await installSchemaToCurrentChar(saved);
          if (!r.ok || !session) {
            rep.innerHTML = `<span class="status-bad">세이브의 스키마 설치 실패: ${escapeText(r.msg || '세션 생성 안 됨')}</span>`; return;
          }
          if (editor) loadIntoEditor(saved, ''); // 봇 편집 탭도 복원본을 보게
          schemaNote = ' · 동봉 스키마 설치됨';
        } else if (saved && sig(saved) !== sig((savedProfOf(data) !== null ? installedSchemaFor(savedProfOf(data)) : schema) ?? {})) {
          // 🔀 프로필 판의 세이브면 그 판의 설치본과 댄다 (v1.24.0 — 이 채팅의 판과 대면, 또 기본 판으로 복원하면 덧칠 얹은 판이 기본 판을 덮었다)
          // 확인은 이 패널 안의 체크박스로 받는다.
          // (호스트의 alertConfirm은 메인 앱 DOM에 뜨는데 이 패널이 fullscreen으로 그 위를 덮고 있어서
          //  화면에 보이지도, 누를 수도 없다 — 실제로 늘 '취소'로 떨어져 스키마가 복원되지 않았다)
          const yes = !!document.getElementById('sc-import-schema')?.checked;
          if (yes) {
            const sp = savedProfOf(data) || '';
            const r = await installSchemaToCurrentChar(saved, sp);
            if (!r.ok || !session) {
              rep.innerHTML = `<span class="status-bad">세이브의 스키마 설치 실패: ${escapeText(r.msg || '세션 생성 안 됨')}</span>`; return;
            }
            // 스키마를 통째로 되돌렸으니 [봇 편집]의 변수·규칙·이벤트도 복원본으로 교체.
            // (편집기가 옛 내용을 들고 있으면 다음 [설치]에서 방금 복원한 걸 다시 날린다)
            if (editor) loadIntoEditor(saved, sp);
            schemaNote = sp ? ` · 동봉 스키마로 🔀 '${sp}' 프로필 복원됨 (편집기 작업본도 갱신)` : ' · 동봉 스키마로 복원됨 (편집기 작업본도 갱신)';
          } else {
            // 스키마를 안 바꾸면 세이브의 변수 중 현재 스키마에 없는 것은 갈 곳이 없다.
            // (상태는 reconcileState로 정합화되므로 깨지진 않지만, 값이 무시된다는 건 알려야 한다)
            const curIds = new Set((schema.vars || []).map((v) => v.id));
            const orphan = Object.keys(data.current.vars).filter((id) => !curIds.has(id));
            schemaNote = orphan.length
              ? ` · ⚠ 스키마는 현재 것 유지 — 세이브의 변수 ${orphan.length}개(${orphan.slice(0, 3).join(', ')}${orphan.length > 3 ? '…' : ''})가 현재 스키마에 없어 표시되지 않음`
              : ' · 스키마는 현재 것 유지';
          }
        }

        // ② 상태: 스키마 설치로 세션이 새로 만들어졌을 수 있으므로 반드시 이 뒤에 적용
        // 🔀 세이브의 판으로 먼저 (v1.24.0) — 가져오기의 정합이 다른 판 스키마로 돌면 그 판에만 있는 선택지 값이 깎인다.
        // 위에서 스키마를 설치했으면 재로드가 이 채팅의 옛 스냅샷으로 판을 다시 골랐으니 여기서 한 번 더
        { const sp = savedProfOf(data); if (session && sp !== null && sp !== (currentProfile ?? '')) await applyProfileInPlace(sp); }
        const chaIdx = await Risuai.getCurrentCharacterIndex();
        const chatIdx = await Risuai.getCurrentChatIndex();
        const anchor = await lastCharIndex(chaIdx, chatIdx);
        const res = await withProgress(rep, SAVE_BTNS, '세이브 가져오는 중',
          (progress) => session.importData(data, anchor, progress));
        if (!res || !res.ok) { rep.innerHTML = '<span class="status-bad">세이브 파일 형식이 아님</span>'; return; }
        lastOutIndex = res.sameChat && typeof data.lastOutIndex === 'number' ? data.lastOutIndex : anchor;
        // 저장소는 파일대로 갈아끼웠는데 램 캐시에 옛 out:N이 남으면 display 훅이 그걸로 옛 상태창을
        // 그린다 (v1.7.3 — "세이브에서 지워도 어디서 똑같은 거 긁어온다"의 세 번째 출처)
        histStates = new Map(); histPending.clear();
        await mirrorVars(chaIdx, chatIdx);
        await syncControls();
        try { await refreshStatusDom(); } catch {}   // 화면의 상태창도 가져온 값으로 (v1.49.0) — 전엔 채팅을 나갔다 들어와야 했다
        rep.innerHTML = `<span class="status-ok">✓ 가져오기 완료 — 엔진 턴 ${session.current?.meta?.turn ?? '?'}, 변수 ${Object.keys(session.current?.vars ?? {}).length}개`
          + `${res.sameChat ? ' (같은 채팅: 스냅샷 이력까지 복원)' : ` (다른 채팅: ${anchor < 0 ? '첫 메시지' : anchor + '번 메시지'}에 상태 앵커)`}`
          + `${escapeText(schemaNote)}</span>`;
        renderPanel();
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">가져오기 실패: ${escapeText(e.message)}</span>`;
      }
    }
    document.getElementById('sc-mirror').onclick = async () => {
      const rep = document.getElementById('sc-save-report');
      if (!session || turnBusyNote(rep)) return;
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      const chat = await Risuai.getChatFromIndex(chaIdx, chatIdx);
      const n = session.restoreFromMirror(chat?.scriptstate || {});
      if (n > 0) { try { await persistCurrent(); } catch (e) { console.log('[simcore] 미러 복원 저장 실패:', e.message); } } // 복원분을 스냅샷에 (v1.14.7)
      rep.innerHTML = n > 0
        ? `<span class="status-ok">✓ 값 ${n}개 복원 — 날짜·막·비밀·진영·게이지·교전 키 포함. 게시판 · 메신저 · 시트 칸은 그대로예요</span>`
        : '<span class="status-warn">미러에 복원할 값이 없음</span>';
      renderPanel();
    };

    syncGithubCard = bindGithubCard((data, file) => downloadJson(data, file), () => {
      bundlePending = bundleHeld = null;
      bundleRep().textContent = '';
    });
    // ── 개조 번들 (v1.0.5) · 🧩 조각 (v1.25.0) ──
    const bundleRep = () => document.getElementById('sc-bundle-report');
    let bundlePending = null; // { data, kind: 'piece'|'whole', until, choices, fresh, restOpen }
    // 내보내기 (v1.25.0) — 누르면 고르기가 먼저 뜬다: 전체 번들 / 🧩 조각 고르기 / 지난 조각 / 지난 파일로 구성 되살리기
    const pickerEl = () => document.getElementById('sc-bundle-picker');
    const downloadJson = (data, filename) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    const fileSafe = (s) => String(s || '').replace(/[^\w가-힣-]/g, '_');
    let piecePick = null; // { char, pk, id, rev, name, note, picks } — 🧩 조각 고르기 화면의 상태
    document.getElementById('sc-bundle-export').onclick = async () => {
      const rep = bundleRep();
      try {
        const char = await Risuai.getCharacter();
        if (!char) { rep.innerHTML = '<span class="status-bad">캐릭터가 선택되지 않음</span>'; return; }
        bundlePending = null;
        rep.innerHTML = bundleChooserHtml(await bundleRecipes(char));
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">내보내기 실패: ${escapeText(e.message)}</span>`;
      }
    };
    async function runWholeExport() {
      const rep = bundleRep();
      try {
        const char = await Risuai.getCharacter();
        if (!char) { rep.innerHTML = '<span class="status-bad">캐릭터가 선택되지 않음</span>'; return; }
        const { data, error } = await bundleExportWhole(char);
        if (error) { rep.innerHTML = `<span class="status-bad">${escapeText(error)}</span>`; return; }
        const hasSchema = data.lorebook.some((l) => l.comment === SCHEMA_LORE_COMMENT);
        downloadJson(data, `simcore-bundle-${fileSafe(data.name)}.json`);
        const profN = data.lorebook.filter((l) => profileMod.profileNameOf(l) != null).length; // 🔀 (v1.24.0)
        rep.innerHTML = `<span class="status-ok">✓ 내보내기 완료 (r${data.rev}) — 로어북 ${data.lorebook.length}개 · 정규식 ${data.regex ? `${data.regex.length}개` : '0개 (받는 카드의 정규식은 안 건드려요)'}`
          + `${hasSchema ? ' · ⚙simcore 동봉' : ' · <b>⚠ ⚙simcore 없음 — 스키마를 먼저 [설치/업데이트] 하고 다시 내보내세요</b>'}`
          + `${profN ? ` · 🔀 프로필 ${profN}개 동봉` : ''}</span>`;
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">내보내기 실패: ${escapeText(e.message)}</span>`;
      }
    }
    async function renderPiecePicker() {
      const el = pickerEl();
      if (!el) return;
      if (!piecePick) { el.innerHTML = ''; return; }
      // 다시 그리기 전에 입력 중이던 글과 펼친 접이식을 챙긴다 (체크 하나마다 통째로 다시 그린다)
      const nameEl = el.querySelector('#sc-piece-name'), noteEl = el.querySelector('#sc-piece-note');
      if (nameEl) piecePick.name = nameEl.value;
      if (noteEl) piecePick.note = noteEl.value;
      const open = [...el.querySelectorAll('details[open]')].map((d) => d.dataset.pfold);
      // 그릴 때마다 캐릭터를 다시 읽는다 — 이 화면은 패널을 닫았다 열어도 남아서, 연 순간의 사본으로 내보내면 그 뒤 고친 로어·스키마가 빠진다
      const pick = piecePick;
      const char = await Risuai.getCharacter();
      if (piecePick !== pick) return;
      if (!char || String(char.chaId ?? char.name) !== pick.chaId) {
        piecePick = null;
        el.innerHTML = '<span class="status-warn">캐릭터가 바뀌어 조각 고르기를 닫았어요 — [번들 내보내기]부터 다시 해 주세요.</span>';
        return;
      }
      pick.char = char;
      const built = bundleMod.buildPiece(char, pick.picks, { id: pick.id || 'b_preview', rev: pick.rev, name: pick.name, note: pick.note });
      el.innerHTML = bundlePickerHtml(bundleMod.pickables(char), built, { picks: pick.picks, name: pick.name, note: pick.note, rev: pick.rev, open });
    }
    async function openPiecePicker(char, recipe) {
      // 저장된 구성은 지금 봇에 다시 맞춘다 — 같은 이름 로어가 끼어 번호가 밀렸으면 내용 해시로 따라간다
      const p = recipe && recipe.picks ? bundleMod.relocatePicks(char, recipe.picks, recipe.sigs) : { tabs: [], items: {}, lore: [], regex: [] };
      piecePick = { char, chaId: String(char.chaId ?? char.name), id: recipe ? recipe.id : null, rev: (recipe ? Number(recipe.rev) || 0 : 0) + 1,
        name: (recipe && recipe.name) || '', note: (recipe && recipe.note) || '', picks: p };
      const el = pickerEl();
      if (el) el.innerHTML = '';
      await renderPiecePicker();
    }
    pickerEl().addEventListener('change', async (ev) => {
      const t = ev.target;
      if (!piecePick || !t || t.type !== 'checkbox') return;
      const tog = (arr, v) => { const at = arr.indexOf(v); if (t.checked && at < 0) arr.push(v); if (!t.checked && at >= 0) arr.splice(at, 1); };
      if (t.dataset.ptab) tog(piecePick.picks.tabs, t.dataset.ptab);
      else if (t.dataset.plist) tog(piecePick.picks.items[t.dataset.plist] || (piecePick.picks.items[t.dataset.plist] = []), t.dataset.pid);
      else if (t.dataset.plore) tog(piecePick.picks.lore, t.dataset.plore);
      else if (t.dataset.pregex) tog(piecePick.picks.regex, t.dataset.pregex);
      else return;
      await renderPiecePicker();
    });
    pickerEl().addEventListener('click', async (ev) => {
      const t = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!t || !piecePick) return;
      if (t.id === 'sc-piece-close') { piecePick = null; await renderPiecePicker(); return; }
      if (t.id === 'sc-piece-prune') { piecePick.picks = bundleMod.prunePicks(piecePick.char, piecePick.picks); await renderPiecePicker(); return; }
      if (t.id !== 'sc-piece-export') return;
      const rep = bundleRep();
      try {
        await renderPiecePicker(); // 이름·설명 칸의 글을 상태로 + 캐릭터를 다시 읽는다
        const pick = piecePick;
        if (!pick) return;
        const r = await bundleExportPiece(pick.char, pick.picks, { id: pick.id, name: pick.name, note: pick.note });
        if (piecePick !== pick) return; // 내보내는 사이 닫았다
        if (r.errors.length) { rep.innerHTML = `<span class="status-bad">내보낼 수 없어요 — ${escapeText(r.errors[0])}</span>`; await renderPiecePicker(); return; }
        downloadJson(r.data, `simcore-piece-${fileSafe(r.data.name)}-r${r.data.rev}.json`);
        const sN = r.data.schema ? bundleMod.schemaUnits(r.data.schema).length : 0;
        rep.innerHTML = `<span class="status-ok">✓ 조각 내보내기 완료 — '${escapeText(r.data.name)}' r${r.data.rev} · 스키마 단위 ${sN}개`
          + ` · 로어북 ${(r.data.lorebook || []).length}개 · 정규식 ${(r.data.regex || []).length}개. 받는 분은 💾 세이브 탭의 [번들 넣기]로 넣어요 (v1.25.0 이상).</span>`;
        pick.id = r.data.id; pick.rev = r.data.rev + 1;
        await renderPiecePicker();
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">조각 내보내기 실패: ${escapeText(e.message)}</span>`;
      }
    });
    document.getElementById('sc-bundle-recipe-file').onchange = async (ev) => {
      const rep = bundleRep();
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      try {
        const char = await Risuai.getCharacter();
        if (!char) { rep.innerHTML = '<span class="status-bad">캐릭터가 선택되지 않음</span>'; return; }
        const r = await bundleRecipeFromFile(char, JSON.parse(await file.text()));
        if (r.error) { rep.innerHTML = `<span class="status-bad">${escapeText(r.error)}</span>`; return; }
        if (r.recipe.kind === 'piece') {
          rep.innerHTML = `<span class="status-ok">✓ '${escapeText(r.recipe.name)}' r${r.recipe.rev}의 구성을 되살렸어요 — 아래에서 확인하고 내보내면 r${r.recipe.rev + 1}이에요</span>`;
          await openPiecePicker(char, r.recipe);
        } else {
          rep.innerHTML = `<span class="status-ok">✓ 전체 번들 '${escapeText(r.recipe.name)}'의 id를 이었어요 — 다음 [전체 번들] 내보내기는 r${r.recipe.rev + 1}이에요</span>`;
        }
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">파일 읽기 실패: ${escapeText(e.message)}</span>`;
      }
    };
    // 교체는 파괴적이라 패널 안 2단 확인 (규칙 #6 — 패널 위 host alert 금지). 파일을 먼저
    // 읽어 형식·개수를 보여준 상태에서 같은 버튼을 한 번 더 눌러야 실제로 갈아 끼운다.
    // 🧩 조각(v1.25.0)은 교체가 아니라 병합 — 요약 줄마다 [번들 것]/[내 것]을 바꿀 수 있고, 바꿀 때마다 다시 계획한다.
    let bundleHeld = null;    // 더티 작업본 때문에 멈춘 파일 — [작업본 버리고 계속]이 이어 간다
    document.getElementById('sc-bundle-apply').onclick = () => {
      if (bundlePending && Date.now() < bundlePending.until) return runBundleApply();
      // 만료 후 클릭이 조용히 파일창만 다시 열면 "적용이 안 된다"로 읽힌다 (실사고 v1.0.7 —
      // 안내문 읽는 사이 15초가 지나 두 번째 클릭이 적용 대신 파일 선택으로 돌아갔다)
      if (bundlePending) bundleRep().innerHTML = '<span class="status-warn">확인 시간이 지나 처음부터 다시 — 파일을 다시 선택해 주세요.</span>';
      bundlePending = null;
      document.getElementById('sc-bundle-file').click();
    };
    document.getElementById('sc-bundle-file').onchange = async (ev) => {
      const rep = bundleRep();
      const file = ev.target.files?.[0];
      ev.target.value = '';
      if (!file) return;
      bundlePending = null;
      try {
        const data = JSON.parse(await file.text());
        const k = bundleKindOf(data);
        if (k.error) { rep.innerHTML = `<span class="status-bad">${escapeText(k.error)}</span>`; return; }
        // 적용 안 한 편집기 작업본 (v1.25.0) — 병합의 "내 것"은 캐릭터에 설치된 판이지 작업본이 아니고, 넣은 뒤 작업본은 결과로 바뀐다.
        // 전엔 말없이 작업본을 덮었다
        if (editorDiffersFromInstalled()) {
          bundleHeld = { data, kind: k.kind };
          rep.innerHTML = '<span class="status-warn">편집기에 아직 캐릭터에 적용하지 않은 작업본이 있어요 — 번들을 넣으면 작업본이 넣은 결과로 바뀌어요. '
            + '먼저 편집 작업공간에서 [캐릭터에 적용]을 하거나 <button data-bdiscard="1" style="padding:1px 8px;font-size:12px;">작업본 버리고 계속</button></span>';
          return;
        }
        await showBundlePlan(data, k.kind);
      } catch (e) {
        rep.innerHTML = `<span class="status-bad">번들 읽기 실패: ${escapeText(e.message)}</span>`;
      }
    };
    async function renderPiecePlan() {
      const p = bundlePending;
      const plan = await bundlePlanFor(p.data, { choices: p.choices, fresh: p.fresh });
      if (bundlePending !== p) return;
      if (!plan.ok) { bundlePending = null; bundleRep().innerHTML = `<span class="status-bad">${escapeText(plan.error)}</span>`; return; }
      p.until = Date.now() + 60000;
      p.chaId = plan.chaId; p.sig = bundleMod.planSig(plan);
      bundleRep().innerHTML = bundlePlanHtml(plan, { fresh: p.fresh, restOpen: p.restOpen });
    }
    async function showBundlePlan(data, kind) {
      const rep = bundleRep();
      if (kind === 'piece') {
        bundlePending = { data, kind, until: Date.now() + 60000, choices: {}, fresh: false, restOpen: false };
        await renderPiecePlan();
        return;
      }
      bundlePending = null;   // 요약을 다 그린 뒤에 세운다 (v1.59.0) — 먼저 세우면 요약이 안 뜬 채로도 한 번 더 누른 것이 들어갔다
      const hasSchema = data.lorebook.some((l) => l.comment === SCHEMA_LORE_COMMENT);
      // 적용 전에 알린다 (v1.14.9) — 전엔 ⚙simcore 없는 번들이 현재 시스템까지 지우고 "시스템은 그대로"라고 했고, 검증 실패 스키마도 그대로 설치됐다
      let schemaWarn = '';
      if (hasSchema) {
        try {
          const p = JSON.parse(data.lorebook.find((l) => l.comment === SCHEMA_LORE_COMMENT).content);
          const v = validateSchema(p);
          if (!v.ok) schemaWarn = ` · <b>⚠ 동봉 ⚙simcore가 검증 실패(${v.errors.length}건)</b> — 적용하면 시스템이 꺼집니다`;
        } catch { schemaWarn = ' · <b>⚠ 동봉 ⚙simcore JSON 손상</b> — 적용하면 시스템이 꺼집니다'; }
      } else if (schema) schemaWarn = ' · <b>⚠ 번들에 ⚙simcore가 없어 현재 시스템 로어북이 제거</b>됩니다';
      // 🔀 유저가 만든 프로필 중 번들에 없는 것은 남는다 (v1.24.0)
      let keepN = 0, pieceN = 0, chaId = null, own = 0;
      try {
        const c0 = await Risuai.getCharacter();
        if (c0) { chaId = String(c0.chaId ?? c0.name); own = (c0.customscript || []).length; }
        const inc = new Set(data.lorebook.map((l) => l && l.comment));
        keepN = (c0?.globalLore || []).filter((l) => profileMod.profileNameOf(l) != null && !inc.has(l.comment)).length;
        pieceN = c0 ? Object.keys(await bundleBases(c0)).filter((id) => id !== data.id).length : 0;
      } catch { keepN = 0; }
      rep.innerHTML = `<span class="status-warn">'${escapeText(data.name)}' — 로어북 ${data.lorebook.length}개`
        + `${Array.isArray(data.regex) ? ` · 정규식 ${data.regex.length}개` : ''}${hasSchema ? ' · ⚙simcore 동봉' : ''}${schemaWarn}.<br>`
        + `이 캐릭터의 <b>로어북 전체${data.regex ? '와 정규식이' : '가'} 교체</b>됩니다 (이전 상태는 자동 백업). `
        + (data.regex && !data.regex.length && own ? `<b>⚠ 파일의 정규식 목록이 비어 있어 이 카드의 정규식 ${own}개가 지워져요.</b> ` : '')
        + (data.regexAdd?.length ? `정규식 ${data.regexAdd.length}개를 덧붙여요. ` : data.regex ? '' : '정규식은 그대로예요. ')
        + (keepN ? `🔀 이 캐릭터에서 만든 프로필 ${keepN}개는 남겨요. ` : '')
        + (pieceN ? `🧩 따로 넣은 조각 ${pieceN}개의 내용도 같이 갈려요 — 교체 뒤 그 조각을 다시 넣어 주세요. ` : '')
        + '[번들 넣기]를 한 번 더 누르면 적용해요 (60초 안에).</span>';
      bundlePending = { data, kind, until: Date.now() + 60000, chaId };
    }
    // 요약 화면 안의 단추 — 줄 바꾸기 · 처음부터 다시 넣기 · 작업본 버리고 계속 (보고 칸은 통째로 다시 그려지므로 위임으로 받는다)
    bundleRep().addEventListener('click', async (ev) => {
      const t = ev.target && ev.target.closest ? ev.target.closest('button') : null;
      if (!t) return;
      try {
        if (t.dataset.bdiscard) {
          const held = bundleHeld; bundleHeld = null;
          if (held) await showBundlePlan(held.data, held.kind);
          return;
        }
        if (t.dataset.brevert) {
          if (!draftGate(t)) return;
          const top = document.getElementById('sc-bundle-revert');
          top.disabled = true; bundleRep().innerHTML = '<span class="status-warn">되돌리는 중이에요…</span>';
          try { const r = await bundleRevert(t.dataset.brevert); bundleRep().innerHTML = r.html; if (r.ok) renderPanel(); } finally { top.disabled = false; }
          return;
        }
        if (t.dataset.bexp === 'whole') { await runWholeExport(); return; }
        if (t.dataset.bexp === 'file') { document.getElementById('sc-bundle-recipe-file').click(); return; }
        if (t.dataset.bexp === 'piece' || t.dataset.bexpRecipe) {
          const char = await Risuai.getCharacter();
          if (!char) { bundleRep().innerHTML = '<span class="status-bad">캐릭터가 선택되지 않음</span>'; return; }
          const recipe = t.dataset.bexpRecipe ? (await bundleRecipes(char)).find((r) => r.id === t.dataset.bexpRecipe && r.kind === 'piece') : null;
          bundleRep().innerHTML = '<span class="status-ok">아래에서 실을 것을 골라 주세요 — 고른 항목이 쓰는 변수는 자동으로 따라와요.</span>';
          await openPiecePicker(char, recipe || null);
          return;
        }
        if (!bundlePending || bundlePending.kind !== 'piece') return;
        if (t.dataset.bkey) {
          bundlePending.choices[t.dataset.bkey] = t.dataset.bpick === 'mine' ? 'mine' : 'bundle';
          if (t.closest('details')) bundlePending.restOpen = true;
          await renderPiecePlan();
        } else if (t.dataset.bfresh != null) {
          bundlePending.fresh = t.dataset.bfresh === '1';
          bundlePending.choices = {};
          await renderPiecePlan();
        }
      } catch (e) {
        bundleRep().innerHTML = `<span class="status-bad">번들 계획 실패: ${escapeText(e.message)}</span>`;
      }
    });
    async function runBundleApply() {
      const rep = bundleRep();
      const p = bundlePending;
      bundlePending = null;
      const SWAPPED = '<span class="status-warn">요약을 본 뒤 캐릭터가 바뀌었어요 — 아무것도 넣지 않았어요. 이 캐릭터에 넣으려면 파일을 다시 골라 주세요.</span>';
      if (p.kind !== 'piece') {
        // 패널을 닫고 다른 봇으로 옮겨 다시 열어도 보고 칸과 대기 상태는 남는다 — 요약을 본 캐릭터가 아니면 넣지 않는다
        const c = await Risuai.getCharacter();
        if (p.chaId != null && (!c || String(c.chaId ?? c.name) !== p.chaId)) { rep.innerHTML = SWAPPED; return; }
        const r = await bundleWholeApply(p.data);
        rep.innerHTML = r.html;
        if (r.ok) renderPanel();
        return;
      }
      const r = await bundlePieceApply(p.data, { choices: p.choices, fresh: p.fresh, expect: { chaId: p.chaId, sig: p.sig } });
      if (!r.ok && r.plan && r.plan.ok) {
        if (r.plan.chaId !== p.chaId) { rep.innerHTML = SWAPPED; return; }
        // 계획이 달라졌거나 검증에 막혔다 — 고른 줄을 지킨 채 요약을 다시 보여 주고 한 번 더 누르게 한다
        bundlePending = p;
        p.until = Date.now() + 60000;
        p.sig = bundleMod.planSig(r.plan);
        rep.innerHTML = (r.changed ? r.html + '<br>' : '') + bundlePlanHtml(r.plan, { fresh: p.fresh, restOpen: p.restOpen });
        return;
      }
      rep.innerHTML = r.html;
      if (r.ok) renderPanel();
    }
    document.getElementById('sc-bundle-revert').onclick = async () => {
      bundlePending = null;   // 목록이 뜨면 앞의 요약은 지나간 것 — 안 보이는 요약을 [번들 넣기]가 넣지 않게
      try { bundleRep().innerHTML = await bundleBackupsHtml(); } catch (e) { bundleRep().innerHTML = `<span class="status-bad">백업을 읽지 못했어요: ${escapeText(e.message)}</span>`; }
    };
  }

  // 블록 편집기 (봇 편집 탭 첫 진입 시 생성)
  let editor = null;
  let editorChaId = null;      // 편집기 내용이 어느 캐릭터 기준인지
  let editorLoadedSig = null;  // 편집기에 불러온 직후, 편집기가 빈 칸을 채운 뒤의 서명 (이후 손댔는지 판정용)
  let editorBaseSig = null;    // 그때 불러온 원본의 서명 (설치본을 불러왔는지 판정용 — 위와 따로 둔다, v1.21.4)
  // 🔀 프로필 (v1.24.0) — 편집기가 고치는 판. [캐릭터에 적용]은 이 판에만 들어간다 (전엔 "지금 채팅의 판"이 받아서,
  // 검사 판을 열어 둔 채 마법사 채팅으로 옮겨 적용하면 마법사 판이 검사 판으로 덮였다)
  let editorProfile = '';      // '' = 기본 판
  let editorChatProfile = '';  // 편집기를 마지막으로 맞출 때 이 채팅의 판 — 채팅이 판을 바꿨는지 알려고
  const BLANK_SCHEMA = () => ({
    simcore: '0.1', meta: { name: '새 시뮬레이션' }, vars: [], statusUI: { mode: 'auto', groups: [] },
  });
  // 스키마 비교 서명 — 모듈 팩(origin:'module')은 걷어내고 잰다 (v1.2.3): 저장본에 안 실리는
  // 손님이라, 세면 설치 되읽기·더티 판정이 모듈 팩 봇에서 영영 안 맞는다 (실사고).
  // 키 순서·편집기 빈 칸은 안 본다 (v1.24.0) — 프로필은 기본 판에 덧칠을 얹어 만드는데, 얹은 판은 기본 판의 키 순서·모양을 따라
  // 편집기 작업본(빈 칸을 채운 것)과 글자로는 늘 달라 "반영 안 된 변경" 배너가 안 꺼졌다. 빈 칸 채우기는 profile.shapeFill = editor normalize
  const sig = (o) => {
    try {
      const c = JSON.parse(JSON.stringify(o));
      if (c && c.assets && Array.isArray(c.assets.packs)) {
        c.assets.packs = c.assets.packs.filter((p) => !p || p.origin !== 'module');
      }
      return profileMod.shapeSig(c);
    } catch { return null; }
  };
  const editorSig = () => { try { return editor ? sig(editor.getSchema()) : null; } catch { return null; } };
  /** 편집기 내용이 불러온 뒤 사용자 손을 탔는가 */
  function editorIsDirty() {
    return !!editor && editorLoadedSig !== null && editorSig() !== editorLoadedSig;
  }
  /** 🔀 이 채팅이 도는 판의 설치본과 이름 — 편집기가 따라갈 기준 (프로필 없는 봇은 예전 그대로 schema) */
  function editorTargetNow() {
    if (!profileList.length) return { profile: '', schema };
    const p = currentProfile ?? '';
    const s = installedSchemaFor(p);
    return s ? { profile: p, schema: s } : { profile: '', schema: baseSchema ?? schema };
  }
  /** 🔀 편집기가 고치는 판의 설치본 (더티 배너의 기준). 그 판이 없어졌으면 null */
  function editorInstalledRef() {
    if (!editorProfile) return profileList.length ? (baseSchema ?? schema) : schema;
    return installedSchemaFor(editorProfile);
  }
  /** 편집기 내용이 설치본과 다른가 (더티 배너) — 손댔거나, 설치본이 아닌 것을 불러왔을 때만.
   *  편집기는 실을 때 빈 칸(statusUI.groups·rules.events …)을 채우므로 편집기 내용과 설치본을 글자로 대면 늘 다르다 (v1.21.4 —
   *  생성기 봇(베리디아)은 번들을 넣을 때마다 [지금 적용]을 한 번 더 눌러야 배너가 사라졌다. 적용은 이미 끝난 뒤였다). */
  function editorDiffersFromInstalled() {
    if (!editor) return false;
    const installed = sig(editorInstalledRef() ?? BLANK_SCHEMA());
    if (editorSig() === installed) return false;
    return editorIsDirty() || editorBaseSig !== installed;
  }
  /** 적용 안 한 작업본을 갈아 끼우는 단추 — 있을 때만 한 번 더 묻는다 (v1.59.0, 번들·프로필은 전부터). 눌러도 되면 true */
  function draftGate(btn) { return !editorDiffersFromInstalled() || pressTwice(btn, '한 번 더 누르면 적용 안 한 작업본을 버려요'); }
  /** 편집기에 열린 것이 지금 고른 캐릭터의 것인가 (v1.59.0) — 패널이 뜬 채 캐릭터가 바뀌면 앞 봇의 작업본이 이 봇을 덮는다. 아니면 까닭 */
  async function editorElsewhere() {
    const c = await Risuai.getCharacter();
    return c && editorChaId !== null && String(c.chaId ?? c.name) !== String(editorChaId) ? '편집기에 열린 것은 다른 캐릭터의 작업본이에요 — 패널을 닫았다 다시 열어 주세요. 아무것도 바꾸지 않았어요.' : null;
  }
  /** 편집기에 스키마를 싣고 기준선을 갱신. prof를 주면 편집기가 고치는 판도 그것으로 (🔀 v1.24.0) */
  function loadIntoEditor(next, prof) {
    // 캐릭터가 바뀌었으면 편집기를 새로 만든다 (v1.16.3) — 인스턴스가 전역이라 캐릭터별 상태(캐릭터 정보 캐시·보낼 것 선택·설정집·
    // 대화·작업 내역·접힘)가 이전 봇 것으로 남던 것. 사이드바가 가리키는 층은 그대로 복원한다.
    if (editor && editorChaId !== currentChaId) {   // 캐릭터를 안 고른 채 세운 것(null)도 새로 세운다 (v1.59.0) — 저장 칸이 세운 캐릭터에 묶인다
      const floorBtn = typeof document !== 'undefined' ? document.querySelector('#sc-root .sc-maintab.on[data-page="edit"]') : null;
      try { editor.destroy(); } catch (e) { console.log('[simcore] 편집기 정리 실패:', e.message); }
      editor = null;
      ensureEditor();
      if (floorBtn && editor) { try { editor.setFloor(floorBtn.dataset.floor || 'top'); } catch { /* 층 복원 실패는 치명적이지 않다 */ } }
    }
    ensureEditor();
    const copy = JSON.parse(JSON.stringify(next));
    editor.setSchema(copy);
    editorChaId = currentChaId;
    if (typeof prof === 'string') editorProfile = prof;
    editorBaseSig = sig(copy);
    editorLoadedSig = editorSig();
  }
  /**
   * 현재 캐릭터에 스키마 설치 (공용 — [설치] 버튼, 세이브 가져오기 부트스트랩).
   * 기존 스키마를 다른 내용으로 덮어쓸 때는 pluginStorage에 자동 백업을 남긴다
   * (캐릭터당 최근 5개, 키: sim:schema-backup:<chaId>:<ts>).
   * ⚠ 스켈레톤(buildPanelSkeleton) 안에 넣지 말 것 (v1.0.7) — renderPanel의 더티 배너
   *   [지금 적용]이 runInstall을 부르는데, 스켈레톤 안이면 바깥에서 참조가 끊겨
   *   "runInstall is not defined"로 죽는다 (실사고 — 번들 첫 실기에서 발견).
   */
  async function installSchemaToCurrentChar(parsed, prof = '', meta = null) {
    const char = await Risuai.getCharacter();
    if (!char) return { ok: false, msg: '캐릭터가 선택되지 않음' };
    if (!await canWrite()) return { ok: false, msg: WRITE_OFF_MSG };
    char.globalLore = char.globalLore || [];
    let backedUp = false;
    if (prof) {
      // 🔀 프로필 (v1.24.0) — 기본 판에서 달라진 부분만 ⚙simcore:<이름>에. 기본 판은 손대지 않는다
      const baseEntry = char.globalLore.find((l) => l.comment === SCHEMA_LORE_COMMENT);
      if (!baseEntry) return { ok: false, msg: '기본 판(⚙simcore)이 없어 프로필을 저장할 수 없어요 — 기본 판부터 설치하세요' };
      let base;
      try { base = JSON.parse(baseEntry.content); } catch (e) { return { ok: false, msg: '기본 판 JSON 손상: ' + e.message }; }
      const comment = profileMod.profileComment(prof);
      const existing = char.globalLore.find((l) => l.comment === comment);
      let keep = { desc: '', aka: [] };
      if (existing) { const pe = profileMod.parseEntry(existing.content, base); if (!pe.error) keep = { desc: pe.desc, aka: pe.aka }; }
      if (meta && typeof meta.desc === 'string') keep.desc = meta.desc;
      const content = profileMod.entryContent(profileMod.diffSchema(base, parsed), keep);
      if (existing && existing.content !== content) backedUp = await backupProfileEntry(char, existing, '수정');
      if (existing) existing.content = content;
      else {
        await backupProfileEntry(char, { comment, content: null }, '만들기');   // 만들기도 적어야 되돌리기가 이것을 물린다 (v1.59.0)
        char.globalLore.push(schemaLoreEntry(comment, content));
      }
    } else {
      const existing = char.globalLore.find((l) => l.comment === SCHEMA_LORE_COMMENT);
      const content = JSON.stringify(parsed);
      if (existing && existing.content !== content) {
        try { await backupPush(schemaBkKeyBase(char), existing.content, 5); backedUp = true; }
        catch (e) { console.log('[simcore] 스키마 백업 실패:', e.message); }
      }
      if (existing) existing.content = content;
      else char.globalLore.push(schemaLoreEntry(SCHEMA_LORE_COMMENT, content));
    }
    // 브리지 자동 동기화 (허용 목록/변수 변경 반영) — 프로필이 있으면 판마다 (v1.24.0)
    if (hasLuaBridge(char)) { const set = bridgeSetForChar(char); if (set) installLuaBridgeOn(char, set); }
    await Risuai.setCharacter(char);
    charKey = null;
    await loadForCurrentChar();
    // 모듈 팩 재확보 (v1.2.3) — 재로드의 자동 스캔은 권한 팝업을 못 띄운다(ask=false).
    // db 권한이 안 잡힌 환경이면 빈손이 되고, 팩 0개면 by:'main' 주입문이 통째로 침묵한다
    // (실사고: "삽입 주체를 메인으로 해도 태그가 안 나옴" — [다시 읽기] 직후엔 되다가
    // 저장하는 순간 사라짐). 설치는 버튼 경로라 권한 팝업을 허용해 한 번 더 스캔한다.
    if (parsed?.assets?.moduleManifests === true) {
      try { await scanModulePacks(true); } catch (e) { console.log('[simcore] 설치 후 모듈 팩 재스캔 실패:', e.message); }
    }
    // 되읽기 레이스 방어 (v0.85.1) — setCharacter 직후의 getCharacter가 아직 옛 캐릭터를
    // 돌려줄 수 있다. 그러면 방금 쓴 스키마 대신 옛 스키마가 다시 로드되고, 더티 배너가
    // "여전히 미반영"으로 되그려져 **적용 버튼이 안 먹히는 것처럼 보인다** (실사고 — 배너의
    // [지금 적용]만 안 먹히는 느낌이고 나중에 누른 [캐릭터에 적용]은 된다는 신고. 시차다).
    // 우리가 무엇을 썼는지는 아니까, 되읽은 것이 그것인지 확인하고 아니면 잠깐 뒤 다시 읽는다.
    // 🔀 대조는 쓴 그 판과 (v1.24.0) — schema는 "이 채팅의 판"이라 다른 판을 고쳤거나 이 채팅이 프로필이면 영영 안 맞는다
    const want = sig(parsed);
    const got = () => sig((prof ? installedSchemaFor(prof) : (profileList.length ? baseSchema : schema)) ?? {});
    for (let i = 0; i < 3 && got() !== want; i++) {
      console.log('[simcore] 설치 되읽기 불일치 — 재시도', i + 1);
      await new Promise((res) => setTimeout(res, 350));
      charKey = null;
      await loadForCurrentChar();
    }
    if (got() !== want) {
      console.log('[simcore] ⚠ 설치 되읽기가 계속 옛 스키마');
      // 늦는 것인지 안 써진 것인지는 카드의 글이 안다 (v1.72.1) — 우리가 쓴 글이 없으면 됐다고 하지 않는다
      const mark = prof ? profileMod.profileComment(prof) : SCHEMA_LORE_COMMENT, ours = (c) => c?.globalLore?.find((l) => l.comment === mark)?.content;
      if (ours(await Risuai.getCharacter()) !== ours(char)) return { ok: false, msg: '리수가 카드에 받아 적지 않았어요 — 카드는 안 바뀌었어요. 리수를 새로고침한 뒤 다시 눌러 주세요.' };
    }
    return { ok: true, backedUp, brokenProfiles: profileList.filter((p) => !p.ok).map((p) => p.name) };
  }
  /** 🔀 프로필 항목을 바꾸기 전에 남긴다 (v1.24.0) — 캐릭터당 최근 8개, [↶ 프로필 되돌리기]의 목록이 된다. content null = 그때는 없던 프로필 */
  async function backupProfileEntry(char, entry, why, extra = {}) {
    try {
      await backupPush(profileBkKeyBase(char), JSON.stringify({ comment: entry.comment, content: entry.content ?? null, why, ...extra }), 8);
      return true;
    } catch (e) { console.log('[simcore] 프로필 백업 실패:', e.message); return false; }
  }
  // 적용은 두 곳에서 부른다 (v0.78): [편집 작업공간]의 [캐릭터에 적용] 버튼과,
  // 편집 도구 화면 위에 뜨는 더티 배너의 [지금 적용]. 예전엔 작업공간 전용이라
  // 한 칸 고칠 때마다 페이지를 옮겨야 했다 — 배너가 이미 "반영 안 됨"을 알고 있으니
  // 거기서 바로 끝내는 게 맞다. 로직은 한 벌만 둔다.
  async function runInstall(rep) {
    if (!editor) return;
    const parsed = editor.getSchema();
    const v = validateSchema(parsed);
    if (!v.ok) {
      // 빈 작업본 — validate의 빈 스키마 오류 문구로 알아본다 (v1.27.1: 옛 문구 '변수가 하나도…'와 대고 있어서 빈 판에 [적용]을 누르면 "확인할 항목 1개"가 떴다)
      const needsFirstBuild = v.errors.some((x) => x.path === '$.vars' && String(x.msg || '').startsWith('변수도 켜진 기능도 없음'));
      const title = needsFirstBuild
        ? '작업본을 먼저 만들어 주세요.'
        : `작업본에서 확인할 항목이 ${v.errors.length}개 있어요.`;
      const copy = needsFirstBuild
        ? '아직 설치할 내용이 없어요. [작업도구]의 [AI 어시스턴트]에서 작업본을 만든 뒤 [캐릭터에 적용]을 다시 눌러 주세요.'
        : '세부 내용을 확인해 수정한 뒤 다시 적용해 주세요. [AI 어시스턴트]에서 수정을 요청할 수도 있어요.';
      const details = v.errors.map((x) => '<div class="sc-schema-validation-item">'
        + `<span class="sc-schema-validation-path">${escapeText(x.path)}</span>`
        + `<span class="sc-schema-validation-message">${escapeText(x.msg)}</span>`
        + '</div>').join('');
      rep.innerHTML = `<div class="sc-schema-validation${needsFirstBuild ? ' is-start' : ''}">`
        + `<div class="sc-schema-validation-title">${escapeText(title)}</div>`
        + `<div class="sc-schema-validation-copy">${escapeText(copy)}</div>`
        + `<details><summary>세부 오류 ${v.errors.length}개</summary>${details}</details>`
        + '</div>';
      return;
    }
    const wrong = await editorElsewhere();
    if (wrong) { rep.innerHTML = `<span class="status-bad">${escapeText(wrong)}</span>`; return; }
    const prof = editorProfile; // 🔀 편집기가 고치는 판에만 (v1.24.0)
    const r = await installSchemaToCurrentChar(parsed, prof);
    if (!r.ok) { rep.innerHTML = `<span class="status-bad">${escapeText(r.msg)}</span>`; return; }
    // 방금 설치한 내용 = 이 캐릭터의 설치본 → 편집기 기준선을 여기로 맞춘다 (더 이상 dirty 아님)
    editorChaId = currentChaId;
    editorBaseSig = sig(parsed);
    editorLoadedSig = editorSig();
    const where = prof ? ` — 🔀 '${escapeText(prof)}' 프로필에 (기본 판에서 달라진 부분만 저장)` : (profileList.length ? ' — 기본 판에' : '');
    const broken = !prof && r.brokenProfiles?.length
      ? ` · ⚠ 프로필 ${r.brokenProfiles.length}개(${r.brokenProfiles.slice(0, 3).map(escapeText).join(', ')})가 새 기본 판에 못 얹혀요 — 그 판을 쓰는 채팅은 기본 판으로 돌아요` : '';
    rep.innerHTML = `<span class="status-ok">✓ 설치 완료${where}${v.warnings.length ? ` (경고 ${v.warnings.length}건)` : ''}`
      + `${r.backedUp ? (prof ? ' — 이전 판은 자동 백업됨 ([🔀 프로필 → ↶ 되돌리기])' : ' — 이전 스키마는 자동 백업됨 ([백업 복원]으로 되돌리기 가능)') : ''}${broken}</span>`;
    renderPanel();
  }
  // 편집기 위층(✨ AI에게 맡기기)에 동봉할 봇 컨텍스트.
  // ⚙simcore(스키마) 항목은 뺀다 — 생성 프롬프트에 다이제스트로 이미 실리므로 이중 전송 금지.
  async function getBotContextForEditor() {
    const char = await Risuai.getCharacter();
    if (!char) throw new Error('현재 선택된 캐릭터를 찾지 못했습니다.');
    const all = (char.globalLore || []).filter((l) => !profileMod.isSchemaLore(l)); // 프로필 항목도 (v1.24.0)
    // 📁 폴더 (v1.17.0) — 리수 폴더 = mode:'folder' 항목(key가 폴더 id), 자식은 folder: <그 key>. 봇 제작이 "리수에 있는 폴더"로 보여 주고
    // 그 key로 내보내면 같은 캐릭터로 가져올 때 그 폴더 안으로 들어간다. 폴더 항목은 로어북 목록에서 뺀다(본문이 없다).
    const folders = all.filter((l) => l.mode === 'folder').map((l) => ({ key: String(l.key || ''), name: l.comment || '' })).filter((f) => f.key);
    const nameOf = new Map(folders.map((f) => [f.key, f.name]));
    // 🖼 카드의 그림 · 소리 이름 (v1.56.0) — 모르면 AI가 그림 팩과 VN을 못 만든다. 권한은 새로 묻지 않는다
    let pics = null;
    try { pics = assetsMod.assetDigest((await getAssetSources(false)).sources.flatMap((s) => s.names)); } catch { /* 이름 없이 보낸다 */ }
    return {
      name: char.name || '',
      desc: char.desc ?? char.description ?? '', // [live-test] 리수 캐릭터의 설명 필드명
      folders,
      lore: all.filter((l) => l.mode !== 'folder')
        .map((l) => ({ name: l.comment || '', content: l.content || '', ...(l.folder && nameOf.has(l.folder) ? { folder: nameOf.get(l.folder) } : {}) })),
      pics,
    };
  }

  function ensureEditor() {
    if (editor) return;
    // 읽고 쓰는 저장 칸은 편집기를 세운 이 캐릭터로 묶는다 (v1.59.0) — 저장하는 순간의 currentChaId를 쓰면, AI 답을 기다리다 다른 봇으로 옮겼을 때
    // 이 봇의 대화 · 설정집이 그 봇 것을 덮었다. 다른 봇의 패널을 열면 편집기를 새로 세운다(loadIntoEditor)
    const cha = currentChaId;
    // 🔀 이 채팅이 도는 판의 설치본으로 시작 (v1.24.0 — 못 얹는 프로필도 얹은 모양 그대로: 고치러 연다). 프로필 없는 봇은 예전 그대로 schema
    const target = editorTargetNow();
    editorProfile = target.profile; editorChatProfile = currentProfile ?? '';
    const base = target.schema ? JSON.parse(JSON.stringify(target.schema)) : BLANK_SCHEMA();
    // 모듈 매니페스트로 병합된 팩은 편집·저장 대상이 아니다 — 모듈이 관리한다.
    // 여기서 안 걸러내면 편집기 저장이 스키마에 눌러 붙여 모듈 제거 후에도 유령으로 남는다.
    if (base.assets?.packs) base.assets.packs = base.assets.packs.filter((p) => p.origin !== 'module');
    editor = createSchemaEditor(document.getElementById('sc-editor'), base, {
      onChange: () => editorWarnSoon(),   // [지금 적용] 배너 (v1.56.0)
      // 지도 미리보기의 배경 그림 (v1.26.0) — 패널이 쓰는 그 길(카드 에셋 이름 → readImage). 편집기는 리수를 모르니 읽어 주기만 한다
      assetUrl: (name) => resolvePortraitUrl(name),
      // [시트] 탭의 찾은 시트 목록 (v1.27.0) — 카드·채팅을 읽고 페르소나는 사본만(db 안 부름). 조건 블록 수는 보조에게 보낼 때와 같은 trimCbs로 센다
      sheetSources: async () => {
        const char = await Risuai.getCharacter();
        const chat = await Risuai.getChatFromIndex(await Risuai.getCurrentCharacterIndex(), await Risuai.getCurrentChatIndex());
        const src = collectSheetSources(char, chat, await sheetPersonaCopy());
        const out = {};
        for (const [id, parts] of Object.entries(src)) out[id] = parts.map((p) => { const t = sheetMod.trimCbs(p.raw, {}); return { where: p.where, label: p.label, cbsBlocks: t.blocks, unclosed: t.unclosed }; });
        return out;
      },
      sheetNow: () => sheetSlotNow(),   // 이 채팅의 지금 칸 — ② 찾은 시트 아래에 (실기 2026-11-29)
      // 편집 화면 취향 (v1.9.29) — 변수 카드 접힘·기본 모드. 캐릭터별 pluginStorage(기기 로컬). 스키마엔 안 남는다.
      uiPrefs: {
        load: async () => {
          try { const raw = await Risuai.pluginStorage.getItem(`sim:ui:editor:${cha}`); return raw ? JSON.parse(raw) : null; }
          catch { return null; }
        },
        save: async (prefs) => {
          try { await Risuai.pluginStorage.setItem(`sim:ui:editor:${cha}`, JSON.stringify(prefs || {})); }
          catch (e) { console.log('[simcore] 편집 화면 취향 저장 실패:', e.message); }
        },
      },
      ai: {
        // ⚠ 자기 정산 함정 — callGenLLM만 쓸 것. 'main' 선택 시에도 GEN_SENTINEL로
        //   우리 beforeRequest가 자기 요청을 알아보고 무개입 통과한다.
        //   센티널 없는 mode:'model' 직접 호출은 여전히 절대 금지 (v0.37.2의 거울상).
        generate: (promptText) => callGenLLM(promptText),
        getBotContext: getBotContextForEditor,
        getGenModel,
        setGenModel,
        getModelIds,
        probeCli: (url) => probeCli(url), // 이 PC 다리 연결 확인 (v1.15.0)
        // 작업 내역 (v1.9.7) — 캐릭터별 pluginStorage(기기 로컬). 편집기는 리수를 모르니 읽기·쓰기만 준다.
        // 대화는 안 남긴다 — 적용된 변경의 요약만 (유저 결정 2026-09-10).
        loadWorkLog: async () => {
          try { const raw = await Risuai.pluginStorage.getItem(`sim:worklog:${cha}`); const l = raw ? JSON.parse(raw) : []; return Array.isArray(l) ? l : []; }
          catch { return []; }
        },
        saveWorkLog: async (list) => {
          try { await Risuai.pluginStorage.setItem(`sim:worklog:${cha}`, JSON.stringify(list || [])); }
          catch (e) { console.log('[simcore] 작업 내역 저장 실패:', e.message); }
        },
        // 🧑‍🎨 봇 제작 설정집 (v1.16.0) — 캐릭터별 pluginStorage(기기 로컬). 카드·번들에 안 실린다. 편집기는 리수를 모르니 읽기·쓰기만 준다.
        loadBible: async () => {
          try { const raw = await Risuai.pluginStorage.getItem(`sim:bible:${cha}`); return raw ? JSON.parse(raw) : null; }
          catch { return null; }
        },
        saveBible: async (bible) => {
          try { await Risuai.pluginStorage.setItem(`sim:bible:${cha}`, JSON.stringify(bible || {})); }
          catch (e) { console.log('[simcore] 설정집 저장 실패:', e.message); }
        },
        // 🪪 시트 형식(OOC 명령어) 같은 기기 공통 취향 (v1.17.0) — 캐릭터 무관 pluginStorage. 카드·번들에 안 실린다.
        loadBiblePrefs: async () => {
          try { const raw = await Risuai.pluginStorage.getItem('sim:bible:prefs'); return raw ? JSON.parse(raw) : null; }
          catch { return null; }
        },
        saveBiblePrefs: async (prefs) => {
          try { await Risuai.pluginStorage.setItem('sim:bible:prefs', JSON.stringify(prefs || {})); }
          catch (e) { console.log('[simcore] 봇 제작 취향 저장 실패:', e.message); }
        },
        // 💬 대화 저장 (v1.16.0) — 지금 채팅 + 📂 지난 채팅을 캐릭터별 pluginStorage에. 편집기가 모양·상한을 맞춰 준다.
        // ("대화는 안 남긴다" 2026-09-10 결정을 뒤집음 — 노벨 스튜디오의 새 채팅·지난 채팅을 유저가 원했다)
        loadChats: async () => {
          try { const raw = await Risuai.pluginStorage.getItem(`sim:chats:${cha}`); return raw ? JSON.parse(raw) : null; }
          catch { return null; }
        },
        saveChats: async (obj) => {
          try { await Risuai.pluginStorage.setItem(`sim:chats:${cha}`, JSON.stringify(obj || {})); }
          catch (e) { console.log('[simcore] 대화 저장 실패:', e.message); }
        },
        // 🎨 에셋 층의 자동 감지·실존 대조용 — output 삽입과 같은 읽기 경로를 쓴다
        getAssetNames: async () => { const s = await getAssetNameSet(); return s ? [...s] : null; },
        // 출처 구성·모듈 접근 실패 사유까지 — "왜 0개인가"를 편집기가 말할 수 있게 (v0.54.4).
        // 버튼 경로라 ask=true — 권한 팝업을 여기서만 띄운다 (v0.54.5)
        getAssetSources: () => getAssetSources(true),
        // 모듈 팩 매니페스트 (v0.94) — 다시 읽기 + 현황. 버튼 경로라 ask=true.
        // ⚠ 편집기 미저장 스키마가 아니라 **설치된 스키마** 기준으로 스캔한다 — 체크박스를
        //   막 켰다면 저장(설치) 후에 눌러야 반영된다 (편집기 안내문이 이를 말한다).
        getModulePacks: () => scanModulePacks(true),
        // 에셋 주입 실황 (v1.2.4) — "메인으로 했는데 태그가 안 나옴"을 추측 없이 특정하는
        // 진단. 편집기 작업본이 아니라 **실행 중인 스키마** 기준 실측 (모듈 팩 병합·게이트 포함).
        getAssetInjection: () => {
          if (!schema) return null;
          const by = schema.assets?.by ?? 'aux';
          // 게이트는 **현재 상태**로 판정한다 (아래 비용 칸은 상태를 모르는 채로 재므로 서로
          // 다른 숫자가 나온다 — 유저 문의 "6675자 vs 1519 tok". 그래서 여기서 닫힌 팩을
          // 표시하고, 편집기는 자·토큰을 같이 적어 둘을 견줄 수 있게 한다)
          let lookup = null;
          const liveVars = session?.current?.vars ?? {};
          try { lookup = engine.makeLookup(schema, liveVars); } catch { lookup = null; }
          let openIds = null;
          try { openIds = new Set(assetsMod.openPacks(schema, lookup).map((p) => p.id)); } catch { openIds = null; }
          const packs = (schema.assets?.packs || []).map((p) => `${p.id}`
            + (p.origin === 'module' ? '(모듈)' : '')
            + (p.enabled === false ? '(꺼짐)' : (openIds && !openIds.has(p.id) ? '(조건 닫힘)' : '')));
          let mainText = null;
          if (by === 'main') {
            try { mainText = assetsMod.mainInjectionText(schema, lookup); }
            catch (e) { mainText = ''; }
          }
          return { by, packs, mainText };
        },
      },
      floor: 'top', // 층은 사이드 내비가 고른다 — 스택형은 플레이그라운드 몫
      // 편집기 안의 [✨ 말로 시키기] 점프 — 사이드바 탭을 실제로 눌러서 하이라이트까지 같이 이동
      onRequestFloor: (f) => {
        const btn = document.querySelector(`#sc-root .sc-maintab[data-floor="${f}"]`);
        if (btn) btn.click();
      },
      isInstalled: () => panelStatus.state === 'ok',
      getFirstInstallGuideDismissed,
      setFirstInstallGuideDismissed,
    });
    editorChaId = currentChaId;
    editorBaseSig = sig(base);
    editorLoadedSig = editorSig();
  }
  /**
   * ⚠ 사고 방지 (2026-07-24 영지봇 스키마 소실 사건): 편집기는 전역이라 캐릭터를 바꾸거나
   * 설치본이 교체돼도(세이브 가져오기 등) 이전 내용이 그대로 남는다. 그 상태로 [설치]를
   * 누르면 현재 캐릭터의 스키마가 엉뚱한 내용으로 덮여 날아간다.
   * - 캐릭터가 바뀌었으면: 무조건 현재 설치본으로 되돌린다 (남의 봇 내용을 들고 있을 이유가 없다).
   * - 같은 캐릭터인데 설치본이 바뀌었으면: 편집기를 손대지 않은 상태일 때만 따라간다.
   *   손댄 상태면 작업물을 지우지 않고, 대신 renderPanel이 경고 배너를 띄운다.
   */
  function syncEditorToChar() {
    if (!editor) return;
    const target = editorTargetNow();
    if (editorChaId !== currentChaId) { loadIntoEditor(target.schema ?? BLANK_SCHEMA(), target.profile); editorChatProfile = currentProfile ?? ''; return; }
    if (editorIsDirty()) return;
    // 🔀 프로필 (v1.24.0) — 손대지 않은 편집기는 채팅이 판을 바꾸면 따라간다. [편집기에 열기]로 일부러 연 다른 판은
    // 채팅이 그대로인 동안 붙잡아 둔다 (늘 "이 채팅의 판"과 대면 열자마자 되돌아간다)
    if (profileList.length && (currentProfile ?? '') !== editorChatProfile) {
      loadIntoEditor(target.schema ?? BLANK_SCHEMA(), target.profile); editorChatProfile = currentProfile ?? ''; return;
    }
    const mine = editorInstalledRef();
    if (editorProfile && !mine) { loadIntoEditor(target.schema ?? BLANK_SCHEMA(), target.profile); editorChatProfile = currentProfile ?? ''; return; } // 고치던 판이 없어졌다
    if (sig(mine ?? BLANK_SCHEMA()) !== editorBaseSig) loadIntoEditor(mine ?? BLANK_SCHEMA());
  }

  function escapeText(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); // 속성 안에서도 안전하게 (v1.14.8)
  }

  /**
   * 오래 걸리는 작업(세이브 내보내기/가져오기/초기화)을 진행 표시와 함께 실행한다.
   * 스냅샷 하나하나가 샌드박스 브리지 왕복이라 수십~수백 건이면 체감될 만큼 걸린다.
   * 그동안 버튼을 잠가 중복 실행을 막고, 멈춘 것처럼 보이지 않게 진행률을 그린다.
   * @param fn (progress) => Promise — progress(done, total, phase)
   */
  async function withProgress(reportEl, buttonIds, title, fn) {
    const btns = buttonIds.map((id) => document.getElementById(id)).filter(Boolean);
    const prevDisabled = btns.map((b) => b.disabled);
    btns.forEach((b) => { b.disabled = true; });
    reportEl.innerHTML =
      `<div class="sc-prog">
         <div class="sc-prog-label"><span class="sc-spin"></span><span id="sc-prog-text">${escapeText(title)}</span></div>
         <div class="sc-prog-bar"><div class="sc-prog-fill indet" id="sc-prog-fill"></div></div>
       </div>`;
    const textEl = document.getElementById('sc-prog-text');
    const fillEl = document.getElementById('sc-prog-fill');
    let lastPaint = 0;
    const progress = (done, total, phase) => {
      if (!textEl || !fillEl) return;
      const now = Date.now();
      // 진행률 100%나 국면 전환은 항상, 그 외엔 60ms 간격으로만 다시 그린다 (렌더가 작업을 방해하지 않게)
      if (now - lastPaint < 60 && done !== total) return;
      lastPaint = now;
      if (total > 1) {
        const pct = Math.round((done / total) * 100);
        fillEl.classList.remove('indet');
        fillEl.style.width = pct + '%';
        textEl.textContent = `${phase || title} — ${done}/${total} (${pct}%)`;
      } else {
        fillEl.classList.add('indet');
        fillEl.style.width = '';
        textEl.textContent = phase || title;
      }
    };
    try {
      return await fn(progress);
    } finally {
      btns.forEach((b, i) => { b.disabled = prevDisabled[i]; });
    }
  }

  // ── 🔀 프로필 화면 (v1.24.0) ─────────────────────────────
  // 현황 [새 시작] 카드 = 이 채팅의 판 고르기 · 작업공간 [🔀 프로필] 카드 = 만들기·편집기에 열기·이름·지우기·되돌리기.
  // 확인은 패널 안 두 번 누르기 (규칙 #6 — 패널이 떠 있는 동안 리수 alert는 안 보이고 confirm은 조용히 '취소'가 된다)
  let profileArm = null; // 현황: 진행 중 채팅의 판 바꾸기 { name, until }
  const profUi = { edit: null, editName: '', editDesc: '', delArm: null, openArm: null, blankArm: null, newName: '', newDesc: '', busy: false };
  const profSay = (cls, html) => { const r = document.getElementById('sc-profile-report'); if (r) r.innerHTML = `<span class="${cls}">${html}</span>`; };
  const profTaken = (except) => profileList.filter((p) => p.name !== except).flatMap((p) => [p.name, ...(p.aka || [])]);
  const mkBtn = (text, cls, onclick) => { const b = document.createElement('button'); b.textContent = text; if (cls) b.className = cls; b.onclick = onclick; return b; };
  const mkInput = (value, placeholder, oninput) => {
    const i = document.createElement('input'); i.type = 'text'; i.value = value; i.placeholder = placeholder;
    i.oninput = () => oninput(i.value); return i;
  };

  function renderProfileChips(div) {
    if (!session || !profileList.length || currentProfile === null) { div.style.display = 'none'; div.innerHTML = ''; return; }
    div.style.display = '';
    const cur = currentProfile ?? '';
    const fresh = session.current?.meta?.turn === 0 && !session.current?.meta?.setupDone;
    const armOn = profileArm && Date.now() < profileArm.until ? profileArm.name : null;
    const items = [{ name: '', label: '기본', desc: '', bad: false, blank: false },
      ...profileList.map((p) => ({ name: p.name, label: p.name, desc: p.desc, bad: !p.ok, blank: isBlankProfile(p) }))];
    const mark = (it) => (it.blank ? ' (빈 판)' : it.bad ? ' ⚠' : '');
    div.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'muted';
    head.innerHTML = '<b>🔀 이 채팅의 판</b> — ' + (fresh
      ? '시작 전이라 바로 바뀌어요. 이 채팅만 바뀌어요.'
      : '진행 중에 바꾸면 이름이 같은 변수는 값이 이어지고 새 변수는 시작값에서 출발해요. 지난 메시지의 상태창은 그때 판 그대로예요.');
    div.appendChild(head);
    const row = document.createElement('div');
    row.className = 'sc-profile-row';
    for (const it of items) {
      const on = it.name === cur;
      const armed = !on && armOn === it.name;
      const b = mkBtn((on ? '✓ ' : '') + it.label + mark(it) + (armed ? ' — 한 번 더 누르면 바꿔요' : ''), on ? 'primary' : '', async () => {
        if (on) return;
        if (turnBusy) { head.textContent = TURN_BUSY_MSG; return; }
        if (!fresh && !armed) { profileArm = { name: it.name, until: Date.now() + 8000 }; renderPanel(); return; }
        profileArm = null;
        b.disabled = true;
        try { await switchProfile(it.name); } catch (e) { console.log('[simcore] 판 바꾸기 실패:', e.message); }
        syncEditorToChar(); // 손대지 않은 편집기는 새 판을 따라간다 (패널이 열린 채라 openPanel의 맞추기를 기다리지 않는다)
        renderPanel();
      });
      if (it.desc) b.title = it.desc;
      row.appendChild(b);
    }
    div.appendChild(row);
    const curItem = profileMod.findProfile(profileList, cur);
    if (curItem?.desc) { const d = document.createElement('div'); d.className = 'muted'; d.textContent = curItem.desc; div.appendChild(d); }
    // 🆕 새 채팅의 판 (v1.27.1) — 판 바꾸기와 따로 고른다. 판이 아직 안 정해진 채팅(처음 여는 새 채팅)만 따른다.
    // 저장된 이름이 없거나 사라진 판이면 새 채팅은 기본 판으로 선다 (로드 규칙과 같은 판정)
    const startItem = typeof startProfile === 'string' && startProfile ? profileMod.findProfile(profileList, startProfile) : null;
    const startCur = startItem ? startItem.name : '';
    const sh = document.createElement('div');
    sh.className = 'muted';
    sh.innerHTML = '<b>🆕 새 채팅은</b> — 처음 여는 새 채팅이 이 판으로 시작해요. 이미 판이 정해진 채팅은 그대로예요.';
    div.appendChild(sh);
    const srow = document.createElement('div');
    srow.className = 'sc-profile-row sc-profile-start';
    for (const it of items) {
      const on = it.name === startCur;
      const b = mkBtn((on ? '✓ ' : '') + it.label + mark(it), on ? 'primary' : '', async () => {
        if (on) return;
        b.disabled = true;
        let ok = false;
        try { ok = await setStartProfile(it.name); } catch (e) { console.log('[simcore] 새 채팅의 판 저장 실패:', e.message); }
        if (!ok) console.log('[simcore] 🔀 새 채팅의 판으로 못 고름 (없거나 아직 못 쓰는 판):', it.name);
        renderPanel();
      });
      if (it.desc) b.title = it.desc;
      // 빈 판·못 얹는 판은 새 채팅의 판으로 못 고른다 (v1.27.1 검토) — 고르면 새 채팅마다 그 이름으로 굳은 채 기본 판으로 돈다.
      // 이 채팅 줄에선 고를 수 있다(빈 판을 만들면서 이 채팅에 쓰는 흐름)
      if (!on && it.bad) {
        b.disabled = true;
        b.title = it.blank ? '빈 판은 변수나 기능을 넣고 [캐릭터에 적용]한 뒤에 새 채팅의 판으로 고를 수 있어요' : '못 얹는 판은 고친 뒤에 새 채팅의 판으로 고를 수 있어요';
      }
      srow.appendChild(b);
    }
    div.appendChild(srow);
  }

  function renderProfileManage() {
    const div = document.getElementById('sc-profile-manage');
    if (!div) return;
    const editHead = document.getElementById('sc-edit-prof');
    if (editHead) {
      const show = !!editor && (profileList.length > 0 || !!editorProfile);
      editHead.style.display = show ? '' : 'none';
      if (show) editHead.textContent = `🔀 편집기가 고치는 판: ${editorProfile || '기본'} — [캐릭터에 적용]은 이 판에만 들어가요`
        + ((currentProfile ?? '') !== editorProfile ? ` (이 채팅은 '${currentProfile || '기본'}' 판)` : '');
    }
    if (!baseSchema) { div.innerHTML = '<span class="muted">기본 판(⚙simcore)을 먼저 설치하면 프로필을 만들 수 있어요.</span>'; return; }
    const cur = currentProfile ?? '';
    div.innerHTML = '';
    const top = document.createElement('div');
    top.className = 'muted';
    top.innerHTML = `편집기가 고치는 판: <b>${escapeText(editor ? (editorProfile || '기본') : '(편집기 열기 전 — 이 채팅의 판)')}</b>`
      + (session ? ` · 이 채팅: <b>${escapeText(cur || '기본')}</b>` : '');
    div.appendChild(top);
    const list = document.createElement('div');
    list.className = 'sc-profile-list';
    for (const it of [{ base: true, name: '' }, ...profileList]) {
      const box = document.createElement('div');
      box.className = 'sc-profile-item';
      const bits = [];
      const blank = !it.base && isBlankProfile(it);
      if (it.base) bits.push(`기본 판 · 변수 ${(baseSchema.vars || []).length}개`);
      else if (blank) bits.push('⬚ 빈 판 — 아직 넣은 기능이 없어요. [편집기에 열기]로 변수나 기능을 넣고 [캐릭터에 적용]을 누르면 쓸 수 있어요');
      else {
        if (!it.ok) bits.push(`⚠ 못 얹음 — ${it.error || `검증 오류 ${it.errors.length}건`}`);
        const sum = it.error ? [] : profileMod.summarizeOverlay(baseSchema, it.overlay);
        bits.push(sum.length ? '덧칠: ' + sum.slice(0, 6).join(' · ') + (sum.length > 6 ? ' …' : '') : '기본 판과 같음');
        if (it.full) bits.push('통째 스키마로 적혀 있음 (한 번 적용하면 덧칠로 바뀜)');
      }
      const head = document.createElement('div');
      head.innerHTML = `<span class="sc-profile-name">🔀 ${escapeText(it.base ? '기본' : it.name)}</span>`
        + (session && it.name === cur ? ' <span class="muted">✓ 이 채팅</span>' : '')
        + (editor && it.name === editorProfile ? ' <span class="muted">✎ 편집기</span>' : '')
        + (!it.base && it.desc ? ` <span class="muted">— ${escapeText(it.desc)}</span>` : '')
        + `<div class="muted">${escapeText(bits.join(' · '))}</div>`
        + (!it.base && !blank && !it.ok && it.errors?.length
          ? `<details class="sc-report-more"><summary>오류 ${it.errors.length}건 보기</summary>${it.errors.slice(0, 12)
            .map((x) => `<div class="report status-bad">✗ ${escapeText(x.path)} — ${escapeText(x.msg)}</div>`).join('')}</details>` : '');
      box.appendChild(head);
      const row = document.createElement('div');
      row.className = 'row';
      if (!it.base && profUi.edit === it.name) {
        row.appendChild(mkInput(profUi.editName, '이름', (v) => { profUi.editName = v; }));
        row.appendChild(mkInput(profUi.editDesc, '한 줄 설명 (선택)', (v) => { profUi.editDesc = v; }));
        row.appendChild(mkBtn('저장', 'primary', () => renameProfile(it.name, profUi.editName.trim(), profUi.editDesc)));
        row.appendChild(mkBtn('취소', '', () => { profUi.edit = null; renderPanel(); }));
      } else {
        row.appendChild(mkBtn(profUi.openArm === it.name ? '한 번 더 누르면 작업본을 버리고 열어요' : '편집기에 열기', '', () => openProfileInEditor(it.name)));
        if (!it.base) {
          row.appendChild(mkBtn('이름·설명', '', () => { profUi.edit = it.name; profUi.editName = it.name; profUi.editDesc = it.desc || ''; renderPanel(); }));
          row.appendChild(mkBtn(profUi.delArm === it.name ? '한 번 더 누르면 지워요' : '지우기', 'danger', () => deleteProfile(it.name)));
        }
      }
      box.appendChild(row);
      list.appendChild(box);
    }
    div.appendChild(list);
    // 새 프로필 — 지금 편집기 작업본으로 (기본 판을 연 채면 기본 판 복제)
    const full = profileList.length >= profileMod.PROFILE_MAX;
    const nr = document.createElement('div');
    nr.className = 'row';
    nr.appendChild(mkInput(profUi.newName, `새 프로필 이름 (${profileMod.NAME_MAX}자까지)`, (v) => { profUi.newName = v; }));
    nr.appendChild(mkInput(profUi.newDesc, '한 줄 설명 (선택)', (v) => { profUi.newDesc = v; }));
    const nb = mkBtn('＋ 지금 작업본을 새 프로필로', 'primary', () => createProfileFromEditor(profUi.newName.trim(), profUi.newDesc));
    nb.disabled = full || profUi.busy;
    nr.appendChild(nb);
    // ⬚ 빈 판에서 (v1.27.1) — 기본 판을 안 물려받고 처음부터. 반영 안 한 작업본이 있으면 두 번 누르기 (작업본을 빈 판으로 바꾼다)
    const bb = mkBtn(profUi.blankArm && profUi.blankArm === profUi.newName.trim() ? '한 번 더 누르면 작업본을 버리고 빈 판으로' : '⬚ 빈 판으로 새 프로필', '',
      () => createBlankProfile(profUi.newName.trim(), profUi.newDesc));
    bb.disabled = full || profUi.busy;
    nr.appendChild(bb);
    div.appendChild(nr);
    const hint = document.createElement('div');
    hint.className = 'muted';
    hint.textContent = full ? `프로필은 ${profileMod.PROFILE_MAX}개까지예요.`
      : '작업본 = 편집기에 열린 내용. 기본 판을 연 채로 누르면 기본 판을 복제한 새 판이 생겨요 — 그다음 편집기에서 고치고 [캐릭터에 적용]을 누르면 그 판에만 들어가요. '
        + '[⬚ 빈 판으로]는 기본 판의 변수·기능을 하나도 안 물려받은 판을 만들고 편집기에 열어요 — 다른 캐릭터로 처음부터 할 때.';
    div.appendChild(hint);
    const ur = document.createElement('div');
    ur.className = 'row';
    const ub = mkBtn('↶ 프로필 되돌리기', '', () => showProfileBackups());
    ub.disabled = true;
    ur.appendChild(ub);
    div.appendChild(ur);
    backupKeys(`sim:profile-backup:${currentChaId}:`).then(({ length: n }) => {
      ub.disabled = !n;
      ub.textContent = `↶ 프로필 되돌리기${n ? ` (보관 ${n}개)` : ' (보관 없음)'}`;
    }).catch(() => {});
  }

  /** 편집기에 그 판을 연다 — 반영 안 한 변경이 있으면 두 번 누르기 */
  function openProfileInEditor(name) {
    const target = installedSchemaFor(name);
    if (!target) { profSay('status-bad', '그 판을 찾지 못했어요'); return; }
    if (editor && editorDiffersFromInstalled() && profUi.openArm !== name) { // 설치본과 다른 작업본 — 불러온 채 적용 안 한 것도 (v1.27.1 검토)
      profUi.openArm = name;
      profSay('status-warn', '편집기에 아직 반영 안 한 변경이 있어요 — [편집기에 열기]를 한 번 더 누르면 그 작업을 버리고 열어요.');
      renderPanel(); return;
    }
    profUi.openArm = null;
    loadIntoEditor(target, name);
    editorChatProfile = currentProfile ?? ''; // 채팅이 판을 바꾼 게 아니다 — 맞추기가 도로 되돌리지 않게
    profSay('status-ok', `✓ 편집기에 '${escapeText(name || '기본')}' 판을 열었어요 — 고친 뒤 [캐릭터에 적용]을 누르면 이 판에만 들어가요`
      + (session && name !== (currentProfile ?? '') ? ' (이 채팅은 다른 판이라 적용해도 여기엔 안 보여요)' : ''));
    renderPanel();
  }

  async function createProfileFromEditor(name, desc) {
    if (profUi.busy) return;
    const bad = profileMod.checkProfileName(name, profTaken(null));
    if (bad) { profSay('status-bad', escapeText(bad)); return; }
    if (profileList.length >= profileMod.PROFILE_MAX) { profSay('status-bad', `프로필은 ${profileMod.PROFILE_MAX}개까지예요`); return; }
    ensureEditor();
    const wrong = await editorElsewhere();
    if (wrong) { profSay('status-bad', escapeText(wrong)); return; }
    const parsed = editor.getSchema();
    const v = validateSchema(parsed);
    if (!v.ok) { profSay('status-bad', `작업본에 오류가 ${v.errors.length}건 있어요 — 고친 뒤 다시 (첫 오류: ${escapeText(v.errors[0].msg)})`); return; }
    profUi.busy = true;
    try {
      const r = await installSchemaToCurrentChar(parsed, name, { desc });
      if (!r.ok) { profSay('status-bad', escapeText(r.msg)); return; }
      editorProfile = name; editorBaseSig = sig(parsed); editorLoadedSig = editorSig(); editorChatProfile = currentProfile ?? '';
      profUi.newName = ''; profUi.newDesc = '';
      profSay('status-ok', `✓ '${escapeText(name)}' 프로필을 만들었어요 — 편집기가 이제 이 판을 고쳐요. 이 채팅에 쓰려면 [현황 → 새 시작]에서 🔀 ${escapeText(name)}`);
    } finally { profUi.busy = false; renderPanel(); }
  }

  /** ⬚ 빈 판 스키마 (v1.27.1) — 편집기의 빈 작업본과 같은 모양, 이름만 그 판으로 */
  function blankProfileSchema(name) {
    const s = BLANK_SCHEMA();
    s.meta = { name: String(name || '') || s.meta.name };
    return s;
  }
  /**
   * ⬚ 빈 판에서 새 프로필 (v1.27.1 — 커뮤니티 댓글 "다른 캐릭터로 새로 할 때 기존 것이 남지 않게").
   * 빈 판을 먼저 프로필로 저장하고(검증을 못 넘는 "아직 빈 판" — 고르면 기본 판으로 돈다) 편집기가 그 판을 붙잡는다.
   * 작업본만 비우면 안 된다: 편집기가 고치는 판이 기본 판으로 남아 [캐릭터에 적용]이 기본 판을 빈 것으로 덮고,
   * 없는 판 이름으로 붙잡으면 맞추기(syncEditorToChar)가 "고치던 판이 없어졌다"며 되돌린다.
   */
  async function createBlankProfile(name, desc) {
    if (profUi.busy) return;
    const bad = profileMod.checkProfileName(name, profTaken(null));
    if (bad) { profSay('status-bad', escapeText(bad)); return; }
    if (profileList.length >= profileMod.PROFILE_MAX) { profSay('status-bad', `프로필은 ${profileMod.PROFILE_MAX}개까지예요`); return; }
    // 설치본과 다른 작업본이면 두 번 누르기 — [백업 복원]·템플릿처럼 불러온 채 아직 적용 안 한 작업본도 (손댄 것만 보면 그건 말없이 버려진다)
    if (editor && editorDiffersFromInstalled() && profUi.blankArm !== name) {
      profUi.blankArm = name;
      profSay('status-warn', '편집기에 아직 반영 안 한 변경이 있어요 — [⬚ 빈 판으로]를 한 번 더 누르면 그 작업을 버리고 빈 판을 열어요.');
      renderPanel(); return;
    }
    profUi.blankArm = null;
    profUi.busy = true;
    try {
      const blank = blankProfileSchema(name);
      const r = await installSchemaToCurrentChar(blank, name, { desc });
      if (!r.ok) { profSay('status-bad', escapeText(r.msg)); return; }
      loadIntoEditor(installedSchemaFor(name) ?? blank, name);
      editorChatProfile = currentProfile ?? ''; // 채팅이 판을 바꾼 게 아니다 — 맞추기가 도로 되돌리지 않게
      profUi.newName = ''; profUi.newDesc = '';
      profSay('status-ok', `✓ '${escapeText(name)}' 빈 판을 만들고 편집기에 열었어요 — 변수나 기능을 하나 넣고 [캐릭터에 적용]을 누르면 쓸 수 있어요. 그 전엔 이 판을 골라도 기본 판으로 돌아요`);
    } finally { profUi.busy = false; renderPanel(); }
  }

  /** 프로필 항목 하나를 고쳐 쓰고 다시 읽는다 — fn(char, entry, base)가 항목을 고친다. 브리지는 판 세트로 다시 굽는다 */
  async function editProfileEntry(name, fn) {
    const char = await Risuai.getCharacter();
    if (!char?.globalLore) return { ok: false, msg: '캐릭터가 선택되지 않음' };
    const entry = char.globalLore.find((l) => l.comment === profileMod.profileComment(name));
    if (!entry) return { ok: false, msg: `'${name}' 프로필 항목을 찾지 못했어요` };
    if (!await canWrite()) return { ok: false, msg: WRITE_OFF_MSG };
    const baseEntry = char.globalLore.find((l) => l.comment === SCHEMA_LORE_COMMENT);
    let base = {};
    try { base = baseEntry ? JSON.parse(baseEntry.content) : {}; } catch { base = {}; }
    const r = await fn(char, entry, base);
    if (r && r.ok === false) return r;
    if (hasLuaBridge(char)) { const set = bridgeSetForChar(char); if (set) installLuaBridgeOn(char, set); }
    await Risuai.setCharacter(char);
    charKey = null;
    await loadForCurrentChar();
    return { ok: true };
  }
  const saveStartProfile = async () => { try { if (startProfileKey) await Risuai.pluginStorage.setItem(startProfileKey, JSON.stringify(startProfile ?? '')); } catch {} };
  /** 🆕 새 채팅이 시작할 판을 고른다 (v1.27.1) — 판 바꾸기와 따로. 지금 채팅은 안 건드린다.
   *  없는 판·아직 못 쓰는 판(빈 판·못 얹는 판)이면 false — 새 채팅이 그 이름으로 굳은 채 기본 판으로 돌게 되므로 */
  async function setStartProfile(name) {
    const n = typeof name === 'string' ? name : '';
    const e = n ? profileMod.findProfile(profileList, n) : null;
    if (n && (!e || !e.ok)) return false;
    startProfile = e ? e.name : '';
    await saveStartProfile();
    return true;
  }
  /** 이름이 바뀌면 붙잡고 있던 이름들(새 채팅의 판·편집기)도 따라간다 */
  const followRename = async (from, to) => {
    if (startProfile === from) { startProfile = to; await saveStartProfile(); }
    if (editorProfile === from) editorProfile = to;
    if (editorChatProfile === from) editorChatProfile = to;
  };

  async function renameProfile(oldName, newName, desc) {
    if (profUi.busy) return;
    if (newName !== oldName) {
      const bad = profileMod.checkProfileName(newName, profTaken(oldName));
      if (bad) { profSay('status-bad', escapeText(bad)); return; }
    }
    profUi.busy = true;
    try {
      const r = await editProfileEntry(oldName, async (char, entry, base) => {
        const pe = profileMod.parseEntry(entry.content, base);
        if (pe.error) return { ok: false, msg: `항목이 깨져 있어요 (${pe.error}) — 리수 로어북에서 고치거나 지우세요` };
        // 옛 이름은 aka로 — 그 이름을 적어 둔 채팅(스냅샷)이 새 이름을 찾아온다
        const aka = newName !== oldName ? [...pe.aka.filter((x) => x !== newName), oldName] : pe.aka;
        await backupProfileEntry(char, entry, '이름·설명', newName !== oldName ? { renamedTo: profileMod.profileComment(newName) } : {});
        entry.comment = profileMod.profileComment(newName);
        entry.content = profileMod.entryContent(pe.overlay, { desc, aka });
        return { ok: true };
      });
      if (!r.ok) { profSay('status-bad', escapeText(r.msg)); return; }
      if (newName !== oldName) await followRename(oldName, newName);
      profUi.edit = null;
      profSay('status-ok', newName !== oldName
        ? `✓ '${escapeText(oldName)}' → '${escapeText(newName)}' — 옛 이름을 쓰던 채팅도 새 이름으로 이어져요`
        : '✓ 설명을 고쳤어요');
    } finally { profUi.busy = false; renderPanel(); }
  }

  async function deleteProfile(name) {
    if (profUi.busy) return;
    if (profUi.delArm !== name) {
      profUi.delArm = name;
      profSay('status-warn', `'${escapeText(name)}' 프로필을 지울까요? [한 번 더 누르면 지워요]를 누르세요. 그 판을 쓰던 채팅은 기본 판으로 돌아요.`);
      renderPanel(); return;
    }
    profUi.delArm = null;
    profUi.busy = true;
    try {
      const r = await editProfileEntry(name, async (char, entry) => {
        await backupProfileEntry(char, entry, '삭제');
        char.globalLore = char.globalLore.filter((l) => l !== entry);
        return { ok: true };
      });
      if (!r.ok) { profSay('status-bad', escapeText(r.msg)); return; }
      if (startProfile === name) { startProfile = ''; await saveStartProfile(); }
      syncEditorToChar(); // 지운 판을 들고 있던 깨끗한 편집기 → 이 채팅의 판 (손댄 편집기는 그대로 — 배너가 "아직 없는 프로필"이라 알린다)
      profSay('status-ok', `✓ '${escapeText(name)}' 프로필을 지웠어요 — 그 판을 쓰던 채팅은 기본 판으로 돌아요 (이름은 채팅에 남아서 같은 이름으로 다시 만들면 이어져요). [↶ 되돌리기]로 되살릴 수 있어요`);
    } finally { profUi.busy = false; renderPanel(); }
  }

  /** [↶ 프로필 되돌리기] — 언제 무엇을 하기 전인지 목록에서 고른다 (v1.59.0). 전엔 누르는 순간 맨 위 하나를 되돌렸는데, 만들기는 안 적혀 있어
   *  방금 만든 것을 물리려다 다른 프로필의 앞 수정이 사라졌고 돌아올 길도 없었다 */
  async function showProfileBackups() {
    const char = await Risuai.getCharacter(), rep = document.getElementById('sc-profile-report');
    if (!char || !rep) return;
    const rows = [], name = (c) => `'${profileMod.profileNameOf({ comment: c }) ?? c}'`;
    for (const key of (await backupKeys(profileBkKeyBase(char))).reverse()) {
      try {
        const b = JSON.parse(await backupRead(key)), none = b.content === null ? ' (없던 때)' : '';
        const what = { 수정: '고치기 전', 삭제: '지우기 전', 만들기: '만들기 전', 되돌리기: '되돌리기 전' }[b.why] || '바꾸기 전';
        rows.push({ key, what: b.renamedTo && b.why !== '되돌리기' ? `${name(b.comment)} → ${name(b.renamedTo)} 이름 바꾸기 전` : `${name(b.comment)} ${what}${none}` });
      } catch { rows.push({ key, what: '읽을 수 없는 백업', bad: true }); }
    }
    if (!rows.length) { profSay('status-warn', '되돌릴 프로필 변경이 없어요'); return; }
    backupListInto(rep, '어느 때로 되돌릴까요? 그 프로필만 바뀌고, 지금 것도 함께 보관해요.', rows, '이때로', (key) => undoProfileChange(key));
  }
  async function undoProfileChange(key) {
    if (profUi.busy) return;
    profUi.busy = true;
    try {
      const char = await Risuai.getCharacter();
      if (!char) { profSay('status-bad', '캐릭터가 선택되지 않음'); return; }
      const last = (await backupKeys(profileBkKeyBase(char))).find((k) => k === key);
      if (!last) { profSay('status-warn', '되돌릴 프로필 변경이 없어요'); return; }
      const bk = JSON.parse(await backupRead(last));
      if (!await canWrite()) { profSay('status-bad', escapeText(WRITE_OFF_MSG)); return; }
      profSay('status-warn', '되돌리는 중이에요…');
      char.globalLore = char.globalLore || [];
      // 지금 것을 먼저 보관한다 — 이름을 바꾼 것이면 새 이름의 것과(되돌리면 다시 그 이름으로), 옛 이름을 새로 쓰고 있던 것까지
      const now = (c) => ({ comment: c, content: char.globalLore.find((l) => l.comment === c)?.content ?? null }), held = now(bk.comment);
      const kept = bk.renamedTo ? (held.content === null || await backupProfileEntry(char, held, '되돌리기')) && await backupProfileEntry(char, now(bk.renamedTo), '되돌리기', { renamedTo: bk.comment })
        : await backupProfileEntry(char, held, '되돌리기');
      if (!kept) { profSay('status-bad', '지금 것을 보관하지 못해 멈췄어요 — 아무것도 바꾸지 않았어요'); return; }
      if (bk.renamedTo) char.globalLore = char.globalLore.filter((l) => l.comment !== bk.renamedTo);
      const ex = char.globalLore.find((l) => l.comment === bk.comment);
      if (bk.content === null) char.globalLore = char.globalLore.filter((l) => l !== ex);
      else if (ex) ex.content = bk.content; else char.globalLore.push(schemaLoreEntry(bk.comment, bk.content));
      if (hasLuaBridge(char)) { const set = bridgeSetForChar(char); if (set) installLuaBridgeOn(char, set); }
      await Risuai.setCharacter(char);
      await Risuai.pluginStorage.removeItem(last); // 쓴 백업은 이제 지금 상태다 (번들 되돌리기와 같은 규약)
      const oldN = profileMod.profileNameOf({ comment: bk.comment });
      if (bk.renamedTo) await followRename(profileMod.profileNameOf({ comment: bk.renamedTo }), oldN);
      if (bk.content === null && startProfile === oldN) { startProfile = ''; await saveStartProfile(); }
      charKey = null;
      await loadForCurrentChar();
      syncEditorToChar();
      profSay('status-ok', bk.content === null ? `✓ 되돌렸어요 — '${escapeText(oldN)}' 프로필을 뺐어요. 다시 살리려면 [↶ 프로필 되돌리기]의 맨 위예요` : `✓ 되돌렸어요 — '${escapeText(oldN)}' (${escapeText(bk.why || '변경')} 전으로)`);
    } catch (e) {
      profSay('status-bad', `되돌리기 실패: ${escapeText(e.message)}`);
    } finally { profUi.busy = false; renderPanel(); }
  }

  /** 편집기에서 고칠 때마다 배너만 다시 본다 (v1.56.0) — 전엔 패널이 통째로 다시 그려질 때만 봐서, 고쳐도 [지금 적용]이 안 떴다. 뜬 것이 그대로면 안 건드린다 */
  let editorWarnTimer = null, editorWarnKey = null;
  function editorWarnSoon() {
    clearTimeout(editorWarnTimer);
    editorWarnTimer = setTimeout(() => {
      let key = '';
      try { if (editorDiffersFromInstalled()) { const s = editor.getSchema(); key = `${s.meta?.name}|${(s.vars || []).length}`; } } catch { /* 못 재면 다시 그린다 */ }
      if (key === editorWarnKey) return;
      try { renderEditorWarn(); } catch (e) { console.log('[simcore] 적용 배너 그리기 실패:', e.message); }
      editorWarnKey = key;
    }, 200);
  }
  function renderEditorWarn() {
    editorWarnKey = null;
    // 편집기 내용 ≠ 설치본 경고 — [설치]가 설치본을 덮어쓰기 전에 눈으로 알 수 있게.
    // 편집 도구(작업 중)와 편집 작업공간([적용] 버튼이 있는 곳) 양쪽에 같은 배너를 띄운다
    const warnEls = [document.getElementById('sc-editor-warn'), document.getElementById('sc-work-warn')].filter(Boolean);
    for (const warnEl of warnEls) {
      const cur = editorSig();
      if (editor && cur !== null && editorDiffersFromInstalled()) {
        const inst = editorInstalledRef(); // 🔀 편집기가 고치는 판의 설치본 (v1.24.0)
        let editorSummary = '확인할 수 없어요.';
        let installedSummary = inst ? '확인할 수 없어요.' : (editorProfile ? '아직 없는 프로필이에요.' : '아직 설치되지 않았어요.');
        try {
          const eS = editor.getSchema();
          editorSummary = `'${eS.meta?.name ?? '이름 없음'}' · 변수 ${(eS.vars || []).length}개`;
          if (inst) installedSummary = `'${inst.meta?.name ?? '이름 없음'}' · 변수 ${(inst.vars || []).length}개`;
        } catch {}
        // 프로필이 있으면 어느 판에 들어가는지 — 이 채팅의 판과 다르면 그것도 (이 채팅엔 안 보인다)
        const profLine = profileList.length || editorProfile
          ? `<span><b>판</b> 🔀 ${escapeText(editorProfile || '기본')}${(currentProfile ?? '') !== editorProfile
            ? ` <span class="muted">(이 채팅은 '${escapeText(currentProfile || '기본')}' — 적용해도 이 채팅엔 안 보여요)</span>` : ''}</span>` : '';
        warnEl.innerHTML = '<div class="sc-editor-diff">'
          + '<div class="sc-editor-diff-title">캐릭터에 아직 반영하지 않은 변경이 있어요.</div>'
          + '<div class="sc-editor-diff-copy">아래 [지금 적용]을 누르면 여기서 바로 반영돼요. '
          + '기존 설치본으로 돌아가려면 [편집 작업공간]의 [설치본 불러오기]를 누르세요.</div>'
          + '<div class="sc-editor-diff-meta">'
          + profLine
          + `<span><b>작업본</b> ${escapeText(editorSummary)}</span>`
          + `<span><b>설치본</b> ${escapeText(installedSummary)}</span>`
          + '</div>'
          + '<div class="sc-editor-diff-act"><button class="sc-btn sc-apply-now">💾 지금 적용</button>'
          + '<div class="sc-apply-report"></div></div>'
          + '</div>';
        // 배너는 innerHTML로 다시 그려지므로 매번 다시 묶는다. 보고는 배너 자기 칸에 —
        // 편집 도구 화면에는 #sc-schema-report가 없다 (작업공간 전용 노드다).
        const btn = warnEl.querySelector('.sc-apply-now');
        const rep = warnEl.querySelector('.sc-apply-report');
        if (btn) {
          btn.onclick = async () => {
            btn.disabled = true;
            rep.innerHTML = '<span class="status-warn">적용 중…</span>';
            try {
              await runInstall(rep);
              // 성공하면 renderPanel이 배너를 통째로 지운다 — 흔적 없이 사라지면 "안 먹혔나?"가
              // 되므로 그 자리에 확인 한 줄을 잠깐 남긴다 (v0.85.1). 실패·검증 오류면 배너가
              // 그대로 남아 rep의 보고가 보이므로 여기서는 아무것도 안 한다.
              if (!warnEl.querySelector('.sc-apply-now')) {
                warnEl.innerHTML = '<div class="sc-editor-diff"><span class="status-ok">✓ 캐릭터에 적용됐어요.</span></div>';
                setTimeout(() => { if (!warnEl.querySelector('.sc-apply-now')) renderPanel(); }, 3500);
              }
            } catch (e) { rep.innerHTML = `<span class="status-bad">${escapeText(e.message)}</span>`; }
            btn.disabled = false;
          };
        }
      } else {
        warnEl.innerHTML = '';
      }
    }
  }

  function renderPanel() {
    buildPanelSkeleton();
    syncGithubCard?.();
    panelDrawn = session?.current ?? null; panelDrawnBusy = turnBusy;
    const st = document.getElementById('sc-status');
    const charName = String(panelStatus.charName || '').trim();
    // 캐릭터 이름·스키마 이름은 카드에서 온 글 — 플러그인 iframe엔 새니타이저가 없다 (v1.14.8)
    const namedCharacter = charName ? `'${escapeText(charName)}' 캐릭터` : '현재 캐릭터';
    const loadedPrefix = charName ? `'${escapeText(charName)}' — ` : '';
    const stateMsg = {
      'no-char': ['선택된 캐릭터 없음', 'status-warn'],
      'no-schema': [`${namedCharacter}에 SimCore 스키마가 없어요.<br>AI 어시스턴트나 JSON 관리자에서 작업본을 연 뒤 [편집 작업공간]에서 설치하세요`, 'status-warn'],
      'parse-error': [`${namedCharacter}의 스키마 JSON 파싱 실패`, 'status-bad'],
      'invalid': [`${namedCharacter}의 스키마 검증 실패`, 'status-bad'],
      'ok': [`${loadedPrefix}${escapeText(schema?.meta?.name ?? '스키마')} 로드됨${profileList.length && currentProfile !== null ? ` · 🔀 ${escapeText(currentProfile || '기본')}` : ''}`, 'status-ok'],
      'init': ['초기화 중', 'muted'],
    }[panelStatus.state] || ['?', 'muted'];
    const panelTone = (panelStatus.report || []).length
      ? 'bad'
      : (panelStatus.warnings || []).length || stateMsg[1] === 'status-warn' || greetLost() || (panelStatus.state === 'ok' && profileNote)
        ? 'warn'
        : stateMsg[1] === 'status-bad'
          ? 'bad'
          : 'ok';
    st.className = `sc-panel-status-${writeOff ? 'bad' : panelTone}`;
    // 오류·경고 목록 — 앞 몇 줄만 펼쳐 두고 나머지는 접는다 (v0.79). 큰 봇에서는 한 종류의
    // 지적이 수십~수백 줄로 쏟아져 정작 급한 오류를 덮는다 (실측: 에셋 팩 겹침 145줄).
    // 검증기 쪽에서도 같은 지적을 묶고 있지만, 화면은 **어떤 검사가 터지든** 안 넘치게 막는다.
    const SHOW = 6;
    const list = (items, cls, mark) => {
      if (!items || !items.length) return '';
      const row = (e) => `<div class="report ${cls}">${mark} ${escapeText(e.path)} — ${escapeText(e.msg)}</div>`;
      if (items.length <= SHOW + 2) return items.map(row).join('');
      const rest = items.length - SHOW;
      return items.slice(0, SHOW).map(row).join('')
        + `<details class="sc-report-more"><summary>${rest}줄 더 보기</summary>`
        + items.slice(SHOW).map(row).join('') + '</details>';
    };
    // 경고는 **항상 한 줄**로 접는다 (v1.9.10) — 커뮤니티 제보(변수 51개 봇): 낱말 경고 여섯 줄이 상단에 고정으로
    // 붙어 "길어져서 사실상 의미가 없는 수준". 오류는 급하니 위 규칙(앞 6줄) 그대로, 경고는 건수만 보이고 눌러야 펼쳐진다.
    // 딱 한 건이면 접을 이유가 없어 그대로 보인다.
    const warnList = (items) => {
      if (!items || !items.length) return '';
      const row = (e) => `<div class="report status-warn">⚠ ${escapeText(e.path)} — ${escapeText(e.msg)}</div>`;
      if (items.length === 1) return row(items[0]);
      return `<details class="sc-report-more sc-report-warns"${panelWarnOpen ? ' open' : ''}><summary>⚠ 경고 ${items.length}건 — 눌러서 펼치기</summary>`
        + items.map(row).join('') + '</details>';
    };
    st.innerHTML = `<div class="${stateMsg[1]}">${stateMsg[0]}</div>`
      + (writeOff ? `<div class="report status-bad">🔑 ${escapeText(`${WRITE_OFF_WHY} — 적용 · 번들 넣기 · 채팅 변수가 카드에 안 적혀요. ${WRITE_OFF_HOW}.`)}</div>` : '')
      + (panelStatus.state === 'ok' && profileNote ? `<div class="report status-warn">🔀 ${escapeText(profileNote)}</div>` : '')
      + (greetLost() ? `<div class="report status-warn">⚠ ${GREET_LOST} 캐릭터 설정의 [첫 메시지]에 아무 글이나 적고 새 채팅을 여세요.</div>` : '')
      + list(panelStatus.report, 'status-bad', '✗')
      + warnList(panelStatus.warnings);
    // 🔀 프로필 관리 카드 (v1.24.0) — 세션이 없어도(기본 판 미설치) 안내는 그린다
    try { renderProfileManage(); } catch (e) { console.log('[simcore] 프로필 카드 그리기 실패:', e.message); }
    try { renderCssOnce(); } catch (e) { console.log('[simcore] CSS 한 번만 싣기 줄 그리기 실패:', e.message); }
    const warnFold = st.querySelector('details.sc-report-warns');
    if (warnFold) warnFold.addEventListener('toggle', () => { panelWarnOpen = warnFold.open; });

    renderEditorWarn();

    renderSheetsCard().catch(() => {}); // 동적 시트 카드 (v1.27.0) — 원본 목록을 읽느라 비동기
    const varsDiv = document.getElementById('sc-vars');
    const actionsDiv = document.getElementById('sc-actions');
    const infoDiv = document.getElementById('sc-info');
    const auxInfoDiv = document.getElementById('sc-aux-info');
    const actionsCountEl = document.getElementById('sc-actions-count');
    const engineBadgeEl = document.getElementById('sc-engine-badge');
    const hitStateEl = document.getElementById('sc-hitstate');
    const hitBadgeEl = document.getElementById('sc-hit-badge');
    const auxBadgeEl = document.getElementById('sc-aux-badge');
    const vnStateEl = document.getElementById('sc-vnstate');   // VN 켠 봇만 (v1.29.0)
    if (vnStateEl) { const t = vnStateText(); vnStateEl.textContent = t; vnStateEl.hidden = !t; }
    if (hitStateEl) {
      const label = { idle: '아직 시도 안 함', pending: '패널이 닫히면 켜기를 시도', on: '✓ 켜짐',
        denied: '꺼짐 — mainDom 권한 없음 (거부했었다면 리수 설정 → 플러그인 → simcore 방패 아이콘으로 초기화)',
        error: '오류 — 콘솔 로그 확인' }[hitState] || hitState;
      const lc = hitLastClick ? ` · 마지막 클릭 (${hitLastClick.x},${hitLastClick.y}) 후보 ${hitLastClick.cand}개(상태창 ${hitLastClick.st ?? '?'}·조작줄 ${hitLastClick.strip ?? '?'}) ${hitLastClick.hit ? '→ 명중 ' + hitLastClick.hit.kind : '→ 명중 없음'}` : '';
      hitStateEl.textContent = `${label}${lc}${sugNotice ? ` · 제안 클릭: ${sugNotice}` : ''}`;
      if (hitBadgeEl) {
        const badge = { idle: ['확인 전', ''], pending: ['연결 대기', 'warn'], on: ['연결됨', 'ok'],
          denied: ['권한 필요', 'warn'], error: ['오류', 'warn'] }[hitState] || [String(hitState), ''];
        hitBadgeEl.textContent = badge[0];
        hitBadgeEl.className = 'sc-card-badge' + (badge[1] ? ` ${badge[1]}` : '');
      }
    }
    if (auxBadgeEl) {
      const auxStatus = String(lastAux.status || '');
      const badge = /성공|적용/.test(auxStatus) ? ['응답 확인', 'ok']
        : /중|대기/.test(auxStatus) ? ['확인 중', 'warn']
          : /실패|차단|오류|없음/.test(auxStatus) ? ['확인 필요', 'warn']
            : ['확인 전', ''];
      auxBadgeEl.textContent = badge[0];
      auxBadgeEl.className = 'sc-card-badge' + (badge[1] ? ` ${badge[1]}` : '');
    }
    const redoBtn = document.getElementById('sc-auxredo'), redoSay = document.getElementById('sc-auxredo-say');   // v1.58.0
    if (redoBtn && redoSay) {
      const miss = session?.current?.meta?.auxMiss, sure = !miss && Date.now() - auxRedoSure <= 8000;
      const t = miss ? engine.auxMissText(miss, { vars: (schema?.vars?.length ?? 0) > 0 }) : null;
      redoBtn.disabled = !session || !!auxRedo;
      redoBtn.className = miss || sure ? 'primary' : '';
      redoBtn.textContent = auxRedo ? '⏳ 반영하는 중…' : sure ? '한 번 더 누르면 시작해요' : '🔄 마지막 응답 다시 반영';
      redoSay.textContent = sure ? '이 응답 뒤에 산 것이나 손으로 고친 값은 응답 직후로 돌아가요.'
        : auxRedoSay || (t ? `⚠ ${t.title} ${t.why}` : '본문은 그대로 두고, 마지막 응답에서 무엇이 바뀌었는지만 보조 모델에게 다시 물어요.');
    }
    const presetsDiv = document.getElementById('sc-presets');
    const clockCard = document.getElementById('sc-clock-card');
    // 🔀 이 채팅의 판 고르기 (v1.24.0) — 프로필이 있는 봇에서만 보인다
    const profDiv = document.getElementById('sc-profiles');
    if (profDiv) { try { renderProfileChips(profDiv); } catch (e) { console.log('[simcore] 프로필 단추 그리기 실패:', e.message); } }
    if (!session) {
      varsDiv.textContent = '스키마 로드 후 표시'; actionsDiv.textContent = '-';
      infoDiv.textContent = ''; presetsDiv.textContent = '-';
      if (clockCard) clockCard.style.display = 'none';
      if (auxInfoDiv) auxInfoDiv.textContent = '스키마 로드 후 표시';
      if (actionsCountEl) actionsCountEl.textContent = '확인 전';
      if (engineBadgeEl) { engineBadgeEl.textContent = '스키마 없음'; engineBadgeEl.className = 'sc-card-badge warn'; }
      return;
    }

    // 프리셋 버튼
    presetsDiv.innerHTML = '';
    const presets = schema.setup?.presets || [];
    const going = () => session.current.meta.turn > 0 || session.current.meta.setupDone === true;   // 시작한 채팅 — 누른 순간에 본다
    const startSay = document.getElementById('sc-start-say'); if (startSay && !turnBusy) startSay.hidden = true;
    if (!presets.length) presetsDiv.innerHTML = '<span class="muted">정의된 프리셋 없음</span>';
    for (const p of presets) {
      const btn = document.createElement('button');
      // 저장된 선택엔 ✓ — 새 채팅마다 자동 적용되는 것이 무엇인지 보여야 한다 (v0.85.2)
      btn.textContent = (p.id === startPresetId ? '✓ ' : '') + (p.label ?? p.id);
      btn.onclick = async () => {
        if (turnBusyNote(startSay)) return;
        // 진행 중인 채팅 (v1.59.0) — 다음 채팅에 쓰려고 누른 한 번에 지금 값과 시계가 시작값으로 돌아갔다(베리디아에서 24개). 어디에 쓸지 먼저 묻는다
        if (going()) { presetAsk = { key: charKey, id: p.id, sure: false }; renderPanel(); return; }
        await usePreset(p, true);
      };
      presetsDiv.appendChild(btn);
    }
    /** 고른 것을 캐릭터에 저장한다 — 이후 새 채팅은 이 프리셋으로 시작한다 (v0.85.2). now면 이 채팅에도 얹는다 */
    async function usePreset(p, now) {
      if (turnBusyNote(startSay)) return;
      presetAsk = null;
      startPresetId = p.id;
      try { if (startPresetKey) await Risuai.pluginStorage.setItem(startPresetKey, p.id); } catch {}
      if (now) {
        session.applyPreset(p.id);
        // ⚠ 스냅샷 저장을 빼먹으면 프리셋이 메모리에만 남는다 — 채팅을 옮겼다 돌아오면
        // 마지막 저장본으로 되돌아가 조용히 사라진다 (v0.85.1, 변수 수동 보정과 같은 규약)
        await persistCurrent();
        const chaIdx = await Risuai.getCurrentCharacterIndex();
        const chatIdx = await Risuai.getCurrentChatIndex();
        await mirrorVars(chaIdx, chatIdx);
        try { await refreshStatusDom(); } catch {} // 채팅 속 상태창도 제자리 갱신 (v0.85.4)
      }
      renderPanel();
    }
    const askP = presetAsk && presetAsk.key === charKey && going() ? presets.find((p) => p.id === presetAsk.id) : null;
    if (askP) {
      const box = document.createElement('div'), n = Object.keys(askP.set || {}).length, row = document.createElement('div');
      box.style.flexBasis = '100%'; row.className = 'row';
      const say = document.createElement('div'); say.className = 'status-warn';
      say.textContent = `'${askP.label ?? askP.id}' — 어디에 쓸까요? 지금 채팅에도 쓰면 여기 든 값 ${n}개${askP.startAt ? '와 시계' : ''}가 시작값으로 바뀌고, 되돌릴 수 없어요.`;
      row.appendChild(mkBtn('새 채팅부터 쓰기', 'primary', () => usePreset(askP, false)));
      row.appendChild(mkBtn(presetAsk.sure ? '한 번 더 누르면 지금 값을 지워요' : '지금 채팅도 처음 값으로 (지금 값이 지워져요)', 'danger', () => { if (presetAsk.sure) return usePreset(askP, true); presetAsk.sure = true; renderPanel(); }));
      row.appendChild(mkBtn('그만두기', '', () => { presetAsk = null; renderPanel(); }));
      box.appendChild(say); box.appendChild(row); presetsDiv.appendChild(box);
    }
    if (engine.isSetupPending(schema, session.current)) {
      const note = document.createElement('div');
      note.className = 'muted';
      note.textContent = '⏳ AI 최초설정 대기 중 — 첫 대화에서 시작 상황이 확정되면 자동으로 값이 잡힌다';
      presetsDiv.appendChild(note);
    }

    // 변수 테이블
    varsDiv.innerHTML = '';
    const table = document.createElement('table');
    table.innerHTML = '<tr><th>변수</th><th>현재값</th><th>수정</th><th></th></tr>';
    // 값을 고친 뒤 항상 같이 해야 하는 것들 — 스냅샷 저장 + CBS 미러 + 다시 그리기
    const commitVars = async () => {
      if (turnBusy) { console.log('[simcore] 턴 진행 중 패널 수정 — 저장하지 않는다 (응답 처리가 send 스냅샷 기준이라 덮인다)'); renderPanel(); return; } // (v1.14.10)
      await persistCurrent();
      const chaIdx = await Risuai.getCurrentCharacterIndex();
      const chatIdx = await Risuai.getCurrentChatIndex();
      await mirrorVars(chaIdx, chatIdx);
      try { await refreshStatusDom(); } catch {} // 채팅 속 상태창도 제자리 갱신 (v0.85.4)
      redrawPanel();   // 다른 칸에 쓰던 글은 그대로
    };

    for (const v of schema.vars) {
      const tr = document.createElement('tr');
      const cur = session.current.vars[v.id];
      const nameCell = `<td>${escapeText(v.label ?? v.id)} <span class="muted">(${escapeText(v.id)})</span></td>`;

      // 목록은 통짜 텍스트로 못 고친다(coerce가 배열만 받는다). 항목별 ✕ + 추가 칸으로 낸다.
      // 서사로 맺은 계약을 서사로 파기했을 때 사용자가 직접 지우는 자리이기도 하다.
      if (v.type === 'list') {
        const items = Array.isArray(cur) ? cur : [];
        tr.innerHTML = nameCell;
        // 목록 행은 현재값 칸이 나머지 열을 다 쓴다 (v1.10.1). 표가 table-layout:fixed라
        // 현재값 열이 18%로 고정인데, 칩을 그 폭에 욱여넣으면 항목이 조금만 길어도 ✕가
        // 칸 밖으로 밀려 잘린다. 추가 칸은 칩 아래로 내린다 — 가로로 나눌 폭이 없다.
        const tdCur = document.createElement('td');
        tdCur.colSpan = 3;
        const curBox = document.createElement('div');
        curBox.className = 'sc-var-current';
        curBox.tabIndex = 0;
        curBox.setAttribute('aria-label', `${v.label ?? v.id} 현재값`);
        const chips = document.createElement('div');
        chips.className = 'chips';
        if (!items.length) chips.innerHTML = '<span class="muted">(비어 있음)</span>';
        items.forEach((it, i) => {
          const val = itemValue(it);
          const exp = itemExpiry(it);
          const chip = document.createElement('span');
          chip.className = 'chip';
          chip.innerHTML = `<span>${escapeText(String(it))}</span>`
            + (val === null ? '<span class="nonum">숫자 없음</span>'
              : `<span class="num">${val > 0 ? '+' : ''}${val}</span>`)
            + (exp === null ? '' : `<span class="nonum">기한 ${exp}</span>`);
          const x = document.createElement('button');
          x.textContent = '✕';
          x.title = '이 항목 제거';
          x.onclick = async () => {
            if (turnBusyNote(addError)) return;
            const now = [].concat(session.current.vars[v.id] ?? []), at = now[i] === it ? i : now.indexOf(it);   // 그린 뒤에 바뀌었을 수 있다 — 지금 목록에서 이 항목만 뺀다
            if (at >= 0) session.current.vars[v.id] = now.filter((_, k) => k !== at);
            await commitVars();
          };
          chip.appendChild(x);
          chips.appendChild(chip);
        });
        curBox.appendChild(chips);
        if (items.some((it) => itemValue(it) !== null)) {
          const s = items.reduce((a, it) => a + (itemValue(it) ?? 0), 0);
          const tot = document.createElement('div');
          tot.className = 'chip-sum';
          tot.textContent = `sum() = ${s}`;
          curBox.appendChild(tot);
        }
        tdCur.appendChild(curBox);

        const addRow = document.createElement('div');
        addRow.className = 'sc-var-add';
        const addIn = document.createElement('input');
        addIn.dataset.draft = 'add:' + v.id; addIn.dataset.from = '';
        addIn.placeholder = '항목 추가 (끝에 숫자)';
        addRow.appendChild(addIn);
        const addError = document.createElement('div');
        addError.className = 'status-bad'; addError.setAttribute('role', 'status');
        addError.hidden = true;
        const addBtn = document.createElement('button');
        addBtn.textContent = '추가';
        addBtn.disabled = true;
        addIn.oninput = () => { addBtn.disabled = !addIn.value.trim(); };
        addBtn.onclick = async () => {
          const text = addIn.value.trim();
          if (!text || turnBusyNote(addError)) return;
          const now = [].concat(session.current.vars[v.id] ?? []), to = engine.applyListOps(v, now, { add: [text] });
          if (to === undefined || JSON.stringify(to) === JSON.stringify(now)) {
            addError.hidden = false;
            addError.textContent = '항목이 추가되지 않았어요. 목록 개수·항목 길이 제한을 확인해 주세요. 예: 회복약 1';
            return;
          }
          session.current.vars[v.id] = to;
          addIn.value = '';
          await commitVars();
        };
        addRow.appendChild(addBtn);
        tdCur.appendChild(addRow);
        tdCur.appendChild(addError);
        tr.appendChild(tdCur);
        table.appendChild(tr);
        continue;
      }

      tr.innerHTML = nameCell
        + `<td><div class="sc-var-current" tabindex="0" aria-label="${escapeText(v.label ?? v.id)} 현재값">${escapeText(String(cur))}</div></td>`;
      const tdIn = document.createElement('td');
      const input = document.createElement(v.type === 'bool' ? 'select' : 'input');
      if (v.type === 'bool') {
        for (const [value, label] of [['true', '켜짐'], ['false', '꺼짐']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          input.appendChild(option);
        }
      }
      input.value = String(cur);
      input.dataset.draft = 'var:' + v.id; input.dataset.from = input.value;
      tdIn.appendChild(input);
      const editError = document.createElement('div');
      editError.className = 'status-bad'; editError.setAttribute('role', 'status');
      editError.hidden = true;
      tdIn.appendChild(editError);
      const showEditError = (invalid) => {
        editError.hidden = !invalid;
        input.setAttribute('aria-invalid', String(invalid));
        if (invalid) editError.textContent = v.type === 'enum'
          ? `등록된 선택지와 일치하지 않아요. 입력 가능한 값: ${(v.enum || []).join(', ')}${v.enum?.length ? ` · 예: ${v.enum[0]}` : ' · 변수 탭에서 선택지를 먼저 설정해 주세요.'}`
          : '이 변수 형식으로 저장할 수 없는 값이에요. 변수 탭의 값 형식과 시작값 예시를 확인해 주세요.';
      };
      const tdBtn = document.createElement('td');
      const btn = document.createElement('button');
      const wasJustApplied = lastManualApply.id === v.id && Date.now() - lastManualApply.at < 1400;
      btn.textContent = wasJustApplied ? '적용됨' : '적용';
      const readEditedValue = () => {
        let val = input.value;
        if (v.type === 'int' || v.type === 'float') val = Number(val);
        if (v.type === 'bool') val = val === 'true';
        return engine.coerce(v, val);
      };
      const syncApplyState = () => {
        const to = readEditedValue();
        const changed = to !== undefined && JSON.stringify(to) !== JSON.stringify(cur);
        showEditError(to === undefined);
        btn.disabled = !changed;
        if (changed || !wasJustApplied) btn.textContent = '적용';
      };
      input.addEventListener('input', syncApplyState);
      input.addEventListener('change', syncApplyState);
      syncApplyState();
      btn.onclick = async () => {
        if (turnBusyNote(editError)) return;
        const to = readEditedValue();
        if (to === undefined) { showEditError(true); return; }
        session.current.vars[v.id] = to;
        lastManualApply = { id: v.id, at: Date.now() };
        await commitVars();
        setTimeout(() => {
          if (lastManualApply.id !== v.id) return;
          lastManualApply = { id: '', at: 0 };
          if (panelVisible && !turnBusy) redrawPanel();   // 턴 중이면 답이 온 뒤 panelWatch가 그린다 — 방금 띄운 까닭을 지우지 않게
        }, 1400);
      };
      tdBtn.appendChild(btn);
      tr.appendChild(tdIn);
      tr.appendChild(tdBtn);
      table.appendChild(tr);
    }
    varsDiv.appendChild(table);

    // ── 세션 시계 (v0.70) — time 섹션이 있는 스키마에서만 보인다 ──
    // 시계가 서사와 밀렸을 때 유저가 즉석에서 되돌리는 자리. 수정은 변수 수동 보정과
    // 같은 규약을 탄다: current 갱신 → out 스냅샷 덮어쓰기 → CBS 미러 (리롤 정합 유지).
    const clockDiv = document.getElementById('sc-clock');
    const tcfg = timeMod.timeConfig(schema);
    if (clockCard && clockDiv) {
      if (!tcfg) {
        clockCard.style.display = 'none';
      } else {
        clockCard.style.display = '';
        const rawEpoch = session.current.vars[timeMod.EPOCH_KEY];
        const epoch = typeof rawEpoch === 'number' && isFinite(rawEpoch) ? rawEpoch : tcfg.startEpoch;
        const cal = timeMod.calendarOf(epoch, tcfg.calendar);
        const day0 = timeMod.startOf(tcfg, session.current.vars), startCal = timeMod.calendarOf(day0, tcfg.calendar);   // 이 채팅이 시작한 날 (v1.59.0) — 시작 달을 뽑거나 프리셋이 정한 판은 time.start와 다르다
        clockDiv.classList.remove('muted');
        clockDiv.innerHTML = '';
        // by — 누른 순간의 시각에서 셈한다 (그린 뒤에 시간이 흘렀을 수 있다)
        const setEpoch = async (by) => {
          if (turnBusyNote(clockError)) return;
          const at = session.current.vars[timeMod.EPOCH_KEY], next = by(typeof at === 'number' && isFinite(at) ? at : tcfg.startEpoch);
          session.current.vars[timeMod.EPOCH_KEY] = next;
          await commitVars();
        };
        const now = document.createElement('div');
        now.className = 'sc-clock-now';
        const elapsed = Math.floor(epoch / 1440) - Math.floor(day0 / 1440);
        now.innerHTML = `<b>${escapeText(timeMod.formatDate(tcfg.dateFmt, cal))}</b>`
          + ` (${escapeText(tcfg.weekdays[cal.wd])}) <b>${escapeText(timeMod.formatClock(tcfg.clockFmt, cal))}</b>`
          + `<span class="muted"> · 시작 ${escapeText(timeMod.formatDate(tcfg.dateFmt, startCal))}부터 ${elapsed}일째</span>`;
        clockDiv.appendChild(now);
        // 빠른 조정 — "한나절쯤 밀렸다"를 버튼 몇 번으로 되돌린다
        const quick = document.createElement('div');
        quick.className = 'row sc-clock-quick';
        for (const [label, delta] of [['−1일', -1440], ['−1시간', -60], ['+1시간', 60], ['+1일', 1440]]) {
          const b = document.createElement('button');
          b.textContent = label;
          b.onclick = () => setEpoch((at) => at + delta);
          quick.appendChild(b);
        }
        clockDiv.appendChild(quick);
        // 직접 지정 — 브라우저 date 입력은 판타지 달력(flat30)과 1000년 미만 연도를 못 담아
        // 텍스트 칸으로 받는다. 해석은 스키마 검증과 같은 parseStart라 존재하지 않는 날짜는 거부된다.
        const setRow = document.createElement('div');
        setRow.className = 'row sc-clock-set';
        const dateIn = document.createElement('input');
        dateIn.value = `${cal.y}-${String(cal.m).padStart(2, '0')}-${String(cal.d).padStart(2, '0')}`;
        dateIn.placeholder = 'YYYY-MM-DD';
        dateIn.setAttribute('aria-label', '날짜 (YYYY-MM-DD)');
        const clockIn = document.createElement('input');
        clockIn.value = `${String(cal.h).padStart(2, '0')}:${String(cal.mi).padStart(2, '0')}`;
        clockIn.placeholder = 'HH:mm';
        clockIn.setAttribute('aria-label', '시각 (HH:mm)');
        for (const [el, k] of [[dateIn, 'clock:date'], [clockIn, 'clock:time']]) { el.dataset.draft = k; el.dataset.from = el.value; }
        const clockError = document.createElement('div');
        clockError.className = 'status-bad'; clockError.setAttribute('role', 'status');
        clockError.hidden = true;
        const applyBtn = document.createElement('button');
        applyBtn.textContent = '적용';
        applyBtn.onclick = async () => {
          const parts = timeMod.parseStart(`${dateIn.value.trim()} ${clockIn.value.trim()}`.trim(), tcfg.calendar);
          if (!parts) {
            clockError.hidden = false;
            clockError.textContent = '날짜·시각 형식이 맞지 않거나 현재 달력에 없는 날짜예요. 예: 2026-01-15 / 09:30 (시 00~23, 분 00~59)';
            return;
          }
          await setEpoch(() => timeMod.epochFrom(parts, tcfg.calendar));
        };
        setRow.appendChild(dateIn);
        setRow.appendChild(clockIn);
        setRow.appendChild(applyBtn);
        clockDiv.appendChild(setRow);
        clockDiv.appendChild(clockError);
      }
    }

    // 액션 토글
    actionsDiv.innerHTML = '';
    const actSay = document.createElement('div'); actSay.className = 'status-warn'; actSay.setAttribute('role', 'status'); actSay.hidden = true;
    if (!(schema.actions || []).length) actionsDiv.textContent = '정의된 액션 없음';
    for (const a of schema.actions || []) {
      const avail = safeAvailability(a);
      const item = document.createElement('div');
      item.className = 'sc-action-item';
      const btn = document.createElement('button');
      const armed = !!session.current.meta.armed[a.id];
      btn.textContent = a.label + (armed ? ' ●' : '');
      btn.className = armed ? 'armed' : '';
      if (!avail.ok && !armed) {
        const reason = document.createElement('span');
        const reasonId = `sc-action-reason-${String(a.id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
        reason.id = reasonId;
        reason.className = 'sc-action-reason';
        reason.textContent = avail.reason || '현재 조건에서는 사용할 수 없어요.';
        btn.disabled = true;
        btn.title = reason.textContent;
        btn.setAttribute('aria-describedby', reasonId);
        item.appendChild(btn);
        item.appendChild(reason);
      } else {
        item.appendChild(btn);
      }
      btn.onclick = async () => { // 가드·저장 (v1.14.10 — 전엔 turnBusy 무시, 저장 없음, blocked 무시)
        if (turnBusyNote(actSay)) return;
        const r = session.toggle(a.id);
        if (r.blocked) console.log('[simcore] 액션 차단:', a.id, r.blocked);
        else if (r.done) await commitPanelChanges({}, `즉시 처리 ${a.id}`);   // v1.31.0
        else { try { await persistCurrent(); } catch (e) { console.log('[simcore] 무장 저장 실패:', e.message); } }
        await syncControls(); renderPanel();
      };
      actionsDiv.appendChild(item);
    }
    if ((schema.actions || []).length) actionsDiv.appendChild(actSay);

    const armedIds = Object.keys(session.current.meta.armed);
    const armedSummary = armedIds.join(', ') || '없음';
    if (actionsCountEl) {
      actionsCountEl.textContent = `${armedIds.length}개 선택`;
      actionsCountEl.className = 'sc-card-badge' + (armedIds.length ? ' ok' : '');
    }
    if (engineBadgeEl) {
      engineBadgeEl.textContent = '정상 작동';
      engineBadgeEl.className = 'sc-card-badge ok';
    }
    const metrics = [
      ['엔진 턴', session.current.meta.turn],
      ['마지막 출력', lastOutIndex],
      ['대기 이벤트', `${session.current.meta.pendingNotifies.length}건`],
      ['선택한 행동', armedSummary],
      ['마지막 AI 적용', `${lastAux.applied}건`],
      ['허용 변수', `${schema?.updater?.allow?.length ?? 0}개`],
    ];
    infoDiv.innerHTML = '<div class="sc-metric-grid">' + metrics.map(([label, value]) =>
      `<div class="sc-metric"><span class="sc-metric-label">${escapeText(label)}</span>`
      + `<strong class="sc-metric-value">${escapeText(value)}</strong></div>`).join('') + '</div>';
    if (auxInfoDiv) {
      auxInfoDiv.textContent =
        `최근 호출 상태: ${lastAux.status}\n` +
        `마지막 실제 턴 적용: ${lastAux.applied}건\n` +
        (lastAux.raw ? `응답 원문(앞 200자): ${lastAux.raw}\n` : '') +
        mentionGateWarning();
    }
    // 모드/브리지 상태는 비동기로 뒤에 덧붙임
    Promise.all([readArg('aux_model_mode'), Risuai.getCharacter(), resolveAuxMode(), getAuxPath()])
      .then(([m, char, resolved, path]) => {
        const pathTxt = path === 'bridge' ? '차단 확인됨 → 브리지 경유'
          : path === 'direct' ? '직접 호출 가능 확인됨' : '아직 판정 전 (첫 턴에 자동 판정)';
        let bridgeTxt = hasLuaBridge(char) ? '설치됨' : '없음';
        if (bridgeIsStale(char, bridgeSetCurrent())) bridgeTxt += ' ⚠ 현재 스키마와 불일치 — [루아 브리지 설치/갱신] 필요';
        if (auxInfoDiv) {
          auxInfoDiv.textContent += `\n설정: ${argLabel(m)} → 이번 턴 경로: ${resolved}`
            + `\n환경 판정: ${pathTxt}`
            + `\nLua 브리지: ${bridgeTxt}`;
        }
      }).catch(() => {});
  }

  async function openPanel() {
    if (writeOff) await canWrite();   // 설정에서 풀고 돌아왔을 수 있다 (v1.72.1)
    await loadForCurrentChar();
    syncEditorToChar(); // 캐릭터가 바뀌었으면 편집기를 현재 캐릭터 설치본으로 (오염된 설치 사고 방지)
    // 게임 패널과 같은 컨테이너를 나눠 쓴다 — 떠 있으면 내리고 편집기 루트를 되살린다
    if (gameVisible) { gameVisible = false; const g = document.getElementById('sc-game'); if (g) g.style.display = 'none'; }
    renderPanel();
    const editorRoot = document.getElementById('sc-root');
    if (editorRoot) editorRoot.style.display = '';
    panelVisible = true;
    await Risuai.showContainer('fullscreen');
  }

  // 진입점: 채팅 버튼 + 설정 메뉴 양쪽에 등록
  try {
    await Risuai.registerButton({ name: 'SimCore', icon: '⚙️', iconType: 'html', location: 'chat' }, openPanel);
    await Risuai.registerSetting('SimCore 관리 패널', openPanel, '⚙️', 'html');
  } catch (e) {
    console.log('[simcore] UI 등록 실패:', e.message);
  }

  // Risu 본체 사이드 메뉴(햄버거)에서도 관리 패널을 바로 연다 (v1.7.13 개조본 이식) — 구형 Risu엔 없는 위치라 실패해도 조용히
  try {
    await Risuai.registerButton({
      name: 'SimCore',
      icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;margin:auto"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1"/><circle cx="15" cy="9" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="9" cy="15" r="1"/><circle cx="15" cy="15" r="1"/></svg>',
      iconType: 'html',
      location: 'hamburger',
      id: 'simcore-hamburger',
    }, openPanel);
  } catch (e) {
    console.log('[simcore] hamburger launcher 등록 실패:', e.message);
  }

  await Risuai.onUnload(() => {
    const vnOff = vnFsOff(true);   // 배경음악은 꼬리 없이 바로. 고정 · 숨김을 걷는다 (v1.29.0) — 여러 왕복이라 끝날 때까지 리수가 기다리게 약속을 돌려준다
    clearInterval(switchTimer);
    clearInterval(panelWatch);
    tieUnwatch();
    if (luaPollTimer) clearInterval(luaPollTimer);
    if (outSettle) { clearTimeout(outSettle.timer); outSettle = null; }
    clearTimeout(auxRedoTimer);
    try { delete globalThis.__simcoreDrainTurn; } catch { /* 전역이 막힌 환경 */ }
    try { delete globalThis.__simcoreBundle; } catch { /* 전역이 막힌 환경 */ }
    console.log('[simcore] 언로드');
    return Promise.all([vnOff, ...hooked.map(async ([drop, name, f]) => { try { await Risuai[drop](name, f); } catch { /* 거두는 길이 없는 리수 */ } })]);
  });
  // 부팅 로드는 이 파일 아래쪽의 이름들이 서기 전에 돈다 — 모듈 팩 · 조작줄 · 클릭 조작 · 첫 화면 끼우기가 그때마다 조용히 실패하고, 다음 로드(채팅을 옮기거나 말을 보낼 때)까지 안 켜졌다.
  // 다 선 지금 그 넷만 다시 한다 (v1.50.0 — 플러그인을 통째로 크롬에 띄운 시험이 잡았다)
  if (session) {
    try { await scanModulePacks(false); } catch (e) { console.log('[simcore] 모듈 팩 스캔 오류:', e.message); }
    try { await syncControls(); } catch (e) { console.log('[simcore] 조작 UI 갱신 실패:', e.message); }
    try { await initClickControls(); } catch (e) { console.log('[simcore] 클릭 조작 초기화 실패:', e.message); }
    startBoxSoon();
  }
  console.log('[simcore] 플러그인 초기화 완료 — 채팅 화면의 ⚙️ 버튼 또는 설정 메뉴에서 패널 열기');
})();
