// 상태창 렌더 (auto 모드) + 커스텀 CSS 스코핑
// 산출물은 리스 표시 파이프라인(DOMPurify)을 통과하므로 표준 태그 + 인라인/클래스 스타일만 사용.

const { makeLookup, quietIds, renderTemplate, quoteSafe, dueClock, dueText, commandSpecs: engineCommandSpecs, pendingChoiceEvent, checkOdds } = require('./engine');
const { evaluate, truthy } = require('./expr');
const { exposedDefs, SKIP_DAY, SKIP_MIN } = require('./time');
const { scenarioConfig, currentActIndex } = require('./scenario');
const { fightChipHtml } = require('./fight'); // 전투 안무 칩 (v1.6.0) — 교전 중일 때만 그려진다
const { secretChipHtml } = require('./secret'); // 비밀 자물쇠 칩 (v1.10.0) — 반전은 아예 안 그린다
const { chatSafeTemplate, maskCbs } = require('./validate'); // 리수 채팅 마크다운이 템플릿 HTML을 안 끊게 (v1.21.3) · CSS 속 CBS 감추기 (v1.27.3)

// 내장 테마 — .sim-status 하위 오버라이드
const THEMES = {
  clean: '',
  parchment: `
.sim-status{background:rgba(233,221,196,.09);border-color:#8a6d3b66}
.sim-status summary{color:#c9a86a}
.sim-bar-fill{background:#a8865a}
.sim-badge{background:#8a6d3b33}
.sim-action{border-color:#8a6d3b88}
.sim-action.sim-armed{border-color:#c9a86a;background:#8a6d3b33}`,
  terminal: `
.sim-status{background:#04110a;border-color:#1f5c3d;font-family:ui-monospace,monospace}
.sim-status summary{color:#4ade80}
.sim-value,.sim-label{color:#86efac}
.sim-bar{background:#14351f}
.sim-bar-fill{background:#22c55e}
.sim-badge{background:#14351f;color:#86efac}
.sim-action{border-color:#1f5c3d;color:#86efac}
.sim-action.sim-armed{border-color:#22c55e;background:#14351f}`,
  card: `
.sim-status{background:rgba(91,141,239,.06);border:none;box-shadow:0 2px 12px rgba(0,0,0,.25);border-radius:14px}
.sim-group{background:rgba(128,128,128,.08);border-radius:10px;padding:8px 10px}
.sim-bar-fill{background:linear-gradient(90deg,#5b8def,#8b5bef)}`,
};

/** 상태창용 전체 CSS (기본 + 테마 + 스코프된 커스텀) — 메시지 내 <style> 자체 포함용 */
function buildStatusCss(schema, uid = null) {
  const c = statusCssParts(schema, uid);
  return c.base + '\n' + c.custom;
}

/**
 * 기본(+배치·테마)과 제작자 CSS를 따로 (v1.21.3). 리수 채팅은 <style> 한 블록에서 하나라도 못 읽으면 그 블록을 통째로 버린다 —
 * 한 블록이던 때는 제작자 CSS의 오타 하나가 기본 CSS까지 지워 상태창이 날것으로 나왔다. 렌더러는 둘을 <style> 두 개로 싣는다.
 * uid를 주면 제작자 CSS의 {uid}를 그 메시지 번호로 바꾼다 — `#tab1-{uid}:checked ~ …`가 그대로 돈다
 * (전엔 안 바뀐 {uid}의 중괄호 때문에 리수가 CSS를 통째로 버렸다. 미리보기는 그 규칙만 빠져 멀쩡해 보였다).
 */
function statusCssParts(schema, uid = null) {
  const ui = schema?.statusUI || {};
  const theme = THEMES[ui.theme] ?? '';
  const U = (css) => (uid == null ? css : String(css).replace(/\{\s*uid\s*\}/g, uid));
  let custom = ui.customCSS ? scopeCss(U(ui.customCSS)) : '';
  if (ui.mode === 'template') {
    if (ui.template) {
      const embedded = extractTemplateParts(ui.template).css;
      if (embedded.trim()) custom += '\n' + scopeCss(U(embedded));
    }
    // 여기서 state를 볼 수 없으니 어느 템플릿이 뜰지 모른다 → 전부 싣되, 각자 자기 id 껍데기에 가둔다.
    // 그래서 두 템플릿이 `.status-modal-window`를 똑같이 정의해도 서로를 덮어쓰지 않는다.
    for (const t of (ui.templates || [])) {
      if (!t?.template) continue;
      const embedded = extractTemplateParts(t.template).css;
      if (!embedded.trim()) continue;
      custom += '\n' + (t.id ? scopeCss(U(embedded), `.sim-status .sim-tpl-${t.id}`) : scopeCss(U(embedded)));
    }
  }
  return { base: BASE_CSS + layoutCss(ui) + theme, custom };
}

// ── CSS 한 번만 싣기 (v1.61.0) ── 메시지의 CSS는 채팅 전체에 걸리니(리수가 .chattext로 붙인다) 답마다 같은 글자를 되풀이할 까닭이 없다.
// 카드의 배경 임베딩에는 표시 한 줄(CSS_SLOT)만 적고, 리수가 배경을 그릴 때 display 훅이 거기에 CSS를 채운다(어댑터 cssServe) — 카드에 사본이 없어 낡을 일이 없다.
// 답마다 달라야 하는 것({uid})은 지금처럼 그 답에 남는다. 설계: docs/design-권한-단계.md
const CSS_SLOT = '<!-- ⚙simcore:css --><!-- 심코어가 상태창 모양(CSS)을 여기에 한 번만 싣습니다. 지우면 답마다 싣습니다. --><!-- /⚙simcore:css -->';
const CSS_SLOT_RE = /<!-- ⚙simcore:css -->[\s\S]*?<!-- \/⚙simcore:css -->/;
const hasCssSlot = (html) => CSS_SLOT_RE.test(String(html ?? ''));
/** 맨 뒤에 붙인다 — 카드의 배경 CSS보다 우리 것이 뒤에 오던 순서 그대로 */
const addCssSlot = (html) => { const h = String(html ?? ''); return hasCssSlot(h) ? h : h + (h ? '\n' : '') + CSS_SLOT; };
const dropCssSlot = (html) => String(html ?? '').replace(new RegExp(`\\n?${CSS_SLOT_RE.source}`, 'g'), '');
/** 표시 자리에 CSS를 채운다. 앞에 안 닫힌 주석이나 <style>이 있어 묻힐 자리면 null */
function fillCssSlot(html, styles) {
  const at = String(html).search(CSS_SLOT_RE);
  if (at < 0) return null;
  const head = html.slice(0, at), n = (re) => (head.match(re) || []).length;
  if (n(/<!--/g) > n(/-->/g) || n(/<style\b/gi) > n(/<\/style\s*>/gi)) return null;
  return html.replace(CSS_SLOT_RE, () => styles);
}

const UID_MARK = 'zzsimuidzz';
/** 맨 바깥 규칙들로 나눈다. 괄호 짝이 안 맞으면 null */
function topRules(css) {
  const cbs = maskCbs(css), s = cbs.text, out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth < 0) return null;
    if (depth === 0 && (s[i] === '}' || s[i] === ';')) { out.push(cbs.restore(s.slice(from, i + 1))); from = i + 1; }
  }
  if (depth) return null;
  if (s.slice(from).trim()) out.push(cbs.restore(s.slice(from)));
  return out;
}
/**
 * 제작자 CSS를 둘로 — once: 어느 답에서나 같은 글자, each: 답마다 실어야 하는 것({uid}는 UID_MARK로 적혀 있다).
 * each는 once보다 뒤에 실리게 되니, 순서가 바뀌어도 모양이 같을 때만 {uid} 규칙만 골라낸다: 그 규칙의 선택자는 모두 #id가 들어 더 세고, 뒤의 나머지에는 #id가 없다.
 * 아니면 처음 나온 {uid} 규칙부터 끝까지를 답에 남긴다. 그림 주소({{raw::}} · {{path::}}) 말고 다른 CBS가 있으면 값이 답마다 다를 수 있어 통째로 남긴다
 */
function splitCustom(schema) {
  const all = statusCssParts(schema, UID_MARK).custom, keep = { once: '', each: all };
  if (!all.trim()) return { once: '', each: '' };
  if (/\{\{(?!\s*(?:raw|path)\s*::[^{}]*\}\})/i.test(all)) return keep;
  const rules = topRules(all);
  if (!rules) return keep;
  const own = (r) => r.includes(UID_MARK), k = rules.findIndex(own);
  if (k < 0) return { once: all, each: '' };
  const heads = (r) => r.replace(/\{[^{}]*\}/g, '{}');   // 선언을 뺀 나머지 — 색 #fff를 id로 안 읽게
  const lift = rules.slice(k).every((r) => (own(r) ? !/^\s*@/.test(r) && r.slice(0, r.indexOf('{')).split(',').every((x) => x.includes('#')) : !heads(r).includes('#')));
  return lift ? { once: rules.filter((r) => !own(r)).join(''), each: rules.filter(own).join('') } : { once: rules.slice(0, k).join(''), each: rules.slice(k).join('') };
}
/** 배경에 한 번 싣는 <style>들 — VN 무대의 것까지. 컷 수 · 방송은 다 든 것으로: 섞인 채팅에서도 모양이 같다(vn.vnStyles) */
function onceStyles(schema) {
  const vn = require('./vn'), cfg = vn.vnConfig(schema), once = splitCustom(schema).once;
  return (cfg ? vn.vnStyles(cfg, vn.VN_MAX_CUTS) : '')
    + (schema?.statusUI?.mode === 'off' ? '' : `<style>${statusCssParts(schema).base}</style>${once.trim() ? `<style>${once}</style>` : ''}`);
}
/** 한 번만 싣기를 켜면 지난 답마다 줄어드는 크기(바이트) — VN은 컷 넷짜리 보통 글로 셈한다 */
function onceSaving(schema) {
  const vn = require('./vn'), cfg = vn.vnConfig(schema), css = schema?.statusUI?.mode === 'off' ? '' : statusCssParts(schema).base + splitCustom(schema).once;
  return new TextEncoder().encode((cfg ? vn.vnStyles(cfg, 4, false) : '') + css).length;
}

const BASE_CSS = `
.sim-status{border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:10px 12px;margin-top:10px;font-size:.92em;line-height:1.5}
.sim-status summary{cursor:pointer;font-weight:600;opacity:.85}
.sim-group{margin-top:8px}
.sim-group-label{font-weight:600;opacity:.7;font-size:.85em;margin-bottom:4px}
.sim-row{display:flex;align-items:center;gap:8px;margin:3px 0}
.sim-label{min-width:5.5em;opacity:.75}
.sim-value{font-variant-numeric:tabular-nums}
.sim-bar{display:block;flex:1;height:8px;border-radius:4px;background:rgba(128,128,128,.25);overflow:hidden;min-width:60px}
.sim-bar-fill{display:block;height:100%;border-radius:4px;background:#5b8def;transition:width .3s}
.sim-badge{display:inline-block;padding:1px 8px;border-radius:8px;background:rgba(128,128,128,.2);font-size:.85em}
.sim-tags{display:flex;flex-wrap:wrap;gap:4px;flex:1;justify-content:flex-end}
.sim-tag{display:inline-block;padding:1px 8px;border-radius:8px;background:rgba(128,128,128,.18);border:1px solid rgba(128,128,128,.25);font-size:.83em}
.sim-empty{opacity:.45;font-size:.85em}
.sim-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.sim-choices{margin-top:8px;padding:7px 10px;border:1px solid rgba(200,160,80,.5);border-radius:7px}
.sim-choices-title{font-weight:700;font-size:.88em;opacity:.85;margin-bottom:4px}
.sim-choices-desc{font-size:.84em;opacity:.75;margin-bottom:5px}
.sim-choice{padding:2px 0;font-size:.92em}
.sim-choice.sim-locked{opacity:.45}
.sim-choice.sim-picked{padding-left:8px;border-radius:7px}
.sim-status .sim-choice.sim-picked{background:rgba(255,184,77,.18);box-shadow:inset 0 0 0 2px #ffb84d;font-weight:700}
.sim-choices-hint{margin-top:4px;font-size:.8em;opacity:.6}
.sim-choice-tag{display:inline-block;white-space:nowrap;font-style:normal;font-size:.78em;opacity:.65;margin-left:4px;padding:0 5px;border:1px solid rgba(128,128,128,.4);border-radius:8px}
.sim-scn{display:inline-flex;align-items:baseline;gap:6px;padding:2px 10px;border-radius:8px;background:rgba(128,128,128,.16);border:1px solid rgba(128,128,128,.22);font-size:.86em}
.sim-scn-prog{opacity:.55;font-size:.9em}
.sim-secs{display:inline-flex;flex-wrap:wrap;gap:6px}
.sim-sec{display:inline-flex;align-items:baseline;gap:5px;padding:2px 9px;border-radius:8px;background:rgba(128,128,128,.12);border:1px dashed rgba(128,128,128,.35);font-size:.84em;opacity:.85}
.sim-sec.is-open{border-style:solid;opacity:1}
.sim-sec-prog{opacity:.55;font-size:.9em}
.sim-cards{display:flex;flex-direction:column;gap:5px;margin-bottom:7px}
.sim-card{padding:7px 11px;border:1px solid rgba(128,128,160,.35);border-left:3px solid rgba(128,140,220,.9);border-radius:8px;font-size:.93em;line-height:1.45}
.sim-card.good{border-left-color:rgba(80,180,120,.95)}
.sim-card.bad{border-left-color:rgba(200,80,80,.95)}
.sim-card .d-up{color:#5fb87d;font-weight:700}
.sim-card .d-down{color:#d16a6a;font-weight:700}
.sim-card-now{opacity:.6;font-size:.88em}
.sim-card-more{opacity:.55;font-size:.85em;border-left-color:rgba(128,128,160,.4)}
.sim-actlocked{display:block;width:100%;margin-top:4px}
.sim-actlocked summary{cursor:pointer;font-size:.8em;opacity:.55;user-select:none}
.sim-actlocked[open] summary{margin-bottom:3px}
/* 클릭 조작(v0.42) — 어댑터가 좌표 히트테스트로 이 클래스가 붙은 자리를 진짜 버튼으로 만든다.
   mainDom 권한이 없으면 그냥 표시용 범례다 (기존 동작 그대로) */
.sim-hit{cursor:pointer}
.sim-hit:hover{filter:brightness(1.25)}
.sim-noclick{margin-bottom:10px;padding:9px 12px;border:1px solid #ffce6b;border-radius:8px;color:#ffe2a8;background:rgba(255,206,107,.14);font-size:.92em}
.sim-action-hint{flex-basis:100%;font-size:.78em;opacity:.55;margin-bottom:1px}
.sim-action{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:8px;border:1px solid rgba(128,128,128,.4);font-size:.88em;background:transparent}
.sim-action-glyph{font-size:1.15em;line-height:1}
.sim-action-state{font-size:.85em;opacity:.7}
.sim-action.sim-armed{border-color:#5b8def;background:rgba(91,141,239,.15);font-weight:600}
.sim-action.sim-disabled{opacity:.45}
.sim-log{margin-top:8px;font-size:.82em;opacity:.7}
.sim-log-item{margin:1px 0;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}
.sim-log-name{font-weight:600}
.sim-log-diff.plus{color:#3fb950;font-weight:600}
.sim-log-diff.minus{color:#f85149;font-weight:600}
.sim-log-reason{margin-left:auto;opacity:.75;text-align:right}
.sim-log-open{opacity:.92}
.sim-log-open .sim-log-item{padding:3px 0;border-bottom:1px solid rgba(128,128,128,.15)}
.sim-log-open .sim-log-item:last-child{border-bottom:0}
.sim-cmds{margin-top:10px;border-top:1px solid rgba(128,128,128,.25);padding-top:7px;font-size:.9em}
.sim-cmds-open{cursor:pointer;opacity:.75;font-size:.88em;font-weight:600;list-style:none}
.sim-cmds-hint{opacity:.6;font-size:.82em;margin:5px 0 7px}
.sim-cmds-body{display:flex;flex-direction:column;gap:7px}
.sim-cmd-name{font-size:.8em;opacity:.6;margin-bottom:2px}
.sim-cmd-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;margin:1px 0}
/* 배경을 칠했으면 글자색도 반드시 같이 정한다. 안 그러면 바깥 테마가 넣은 색과 겹쳐 글자가 사라진다.
   inherit이라 밝은 장부든 어두운 밀서든 그 상태창의 본문 색을 그대로 따라간다. */
.sim-cmd-syntax{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.86em;color:inherit;
  padding:1px 7px;border-radius:6px;background:rgba(128,128,128,.16);border:1px solid rgba(128,128,128,.22);white-space:nowrap}
.sim-cmd-why{opacity:.6;font-size:.82em}

/* ── 배치(statusUI.layout) ── 전부 JS 없이 CSS만으로 전환된다.
   메시지 안 버튼은 리스가 클릭 이벤트의 target을 잘라내서 스크립트로는 못 받는다.
   ⚠ 숨김 라디오는 display:none이어야 한다. position:absolute 0×0으로 숨기면 라벨 클릭 때
   브라우저가 라디오에 포커스를 주며 scrollIntoView를 하는데, 리수의 overflow:hidden 앱
   컨테이너까지 스크롤시켜 화면 전체가 밀리고(아래는 검은 여백) 유저는 되돌릴 수도 없다.
   display:none이면 포커스 자체가 불가능하고, 라벨의 체크 전달과 형제 선택자는 그대로 동작한다. */
.sim-tabin{display:none}
.sim-tabbar{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 7px;border-bottom:1px solid rgba(128,128,128,.28)}
.sim-tab{cursor:pointer;padding:4px 11px;margin-bottom:-1px;border:1px solid transparent;border-bottom:none;
  border-radius:8px 8px 0 0;font-size:.88em;font-weight:600;opacity:.55}
.sim-panel{display:none}
/* 자리별 :checked 규칙은 그룹 수만큼 layoutCss()가 찍어 낸다 */
.sim-acc{margin-top:6px;border:1px solid rgba(128,128,128,.22);border-radius:8px;padding:5px 9px}
.sim-acc>summary{font-weight:600;opacity:.75;font-size:.88em}
.sim-pops{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.sim-pop{position:relative;outline:none}
.sim-pop-btn{display:inline-block;cursor:pointer;padding:3px 11px;border-radius:8px;
  border:1px solid rgba(128,128,128,.4);font-size:.88em;font-weight:600}
.sim-pop:focus-within .sim-pop-btn{background:rgba(128,128,128,.18)}
/* 팝업은 본문 위로 떠서 뒤가 비치면 안 된다 → 배경을 칠하고 글자색도 같이 정한다.
   Canvas/CanvasText는 시스템 색이라 밝은 테마·어두운 테마를 스스로 따라간다.
   봇 CSS에서 --sim-pop-bg / --sim-pop-fg로 덮어쓸 수 있다. */
.sim-pop-body{display:none;position:absolute;z-index:5;top:calc(100% + 5px);left:0;
  min-width:min(17em,72vw);max-width:min(24em,88vw);max-height:50vh;overflow:auto;
  padding:9px 11px;border:1px solid rgba(128,128,128,.4);border-radius:10px;
  background:var(--sim-pop-bg,Canvas);color:var(--sim-pop-fg,CanvasText);box-shadow:0 6px 22px rgba(0,0,0,.34)}
.sim-pop:focus-within .sim-pop-body{display:block}
`;

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * 라벨에서 대표 글리프 하나를 뽑는다.
 * 리스의 플로팅 버튼은 아이콘 칸이 한 칸으로 고정돼 있고 style/class가 제거돼 넓힐 수가 없다.
 * 두 글자를 넣으면 둘째 글자가 버튼 밖으로 흘러나오므로 무조건 한 칸으로 줄여야 한다.
 * 상태창 범례도 같은 글리프를 써야 짝이 맞으므로 여기(공용 모듈)에 둔다.
 * 정규식 유니코드 속성(\p{...})은 구형 엔진에서 파싱 단계에 터져 파일 전체를 죽일 수 있어 코드포인트를 직접 본다.
 */
/** 그림문자(이모지·기호)인가 — 라벨이 아이콘으로 시작하는지 판정용 */
function isPictograph(ch) {
  const c = String(ch ?? '').codePointAt(0);
  if (c === undefined) return false;
  return (c >= 0x1f000 && c <= 0x1faff) || (c >= 0x2600 && c <= 0x27bf)
    || (c >= 0x2b00 && c <= 0x2bff) || (c >= 0x2190 && c <= 0x21ff)
    || (c >= 0x23f0 && c <= 0x23ff) || c === 0x203c || c === 0x2049;
}

function actionGlyph(label) {
  const s = String(label ?? '').trim();
  if (!s) return '•';
  const chars = [...s];
  const isRegional = (ch) => {
    const c = ch.codePointAt(0);
    return c >= 0x1f1e6 && c <= 0x1f1ff;
  };
  // 국기는 지역표시자 두 개가 모여 한 글자다 (🇰 + 🇷 = 🇰🇷) — 반쪽만 남기면 빈 네모가 뜬다
  if (isRegional(chars[0]) && chars[1] && isRegional(chars[1])) return chars[0] + chars[1];
  // 뒤따르는 결합 문자를 흡수한다: 변이 선택자(⚙️), 키캡(1️⃣), ZWJ 조합(🧑‍🍳).
  // 이모지가 아니면 결합 문자가 따라오지 않으므로 자연히 첫 글자 하나만 남는다.
  let out = chars[0], i = 1;
  while (i < chars.length) {
    const c = chars[i];
    if (c === '️' || c === '︎' || c === '⃣') { out += c; i += 1; continue; }
    if (c === '‍' && chars[i + 1] !== undefined) { out += c + chars[i + 1]; i += 2; continue; }
    break;
  }
  return out;
}

/**
 * 상태창 HTML 생성
 * @param changeLog outputPhase의 changeLog (변화 로그 표시용, null 가능)
 * @param actionStates [{id,label,armed,disabled,reason}] (액션 버튼, null이면 생략)
 */
/**
 * 상태창의 {commands} 자리에 들어가는 명령 모음집.
 *
 * 여기 두는 이유: 명령 이름은 제작자가 정하는데 유저가 그걸 알 곳이 없었다.
 * 패널에 넣는 건 답이 안 된다 — 배포받은 유저가 패널을 안 여는 게 애초에 채팅 명령을 만든 이유다.
 * 그래서 유저가 늘 보는 화면에 두되, **자리와 노출 여부는 제작자가 정한다**(자리표시자를 안 박으면 안 나온다).
 */
/**
 * 걸려 있는 갈림길의 선택지 목록. 번호는 배열 순서 그대로라 어느 메시지의 상태창에서 봐도 같다.
 * 조건(when)이 거짓인 항목은 🔒로 잠가 두되 번호는 유지한다 — 번호가 밀리면 지난 메시지와 어긋난다.
 * (상태창 안 버튼은 리스가 클릭 target을 잘라 구조적으로 못 쓴다 — 그래서 /선택 채팅 명령이 통로다)
 */
function choicesHtml(schema, state, past = false) {
  const m = choiceModel(schema, state);
  if (!m) return '';
  // 고른 것 (v1.70.1) — 눌러도 이 상자가 그대로라 안 눌린 줄 알았다. past = 지난 글의 창: 그때 무엇을 골랐는지만 보여 준다(누르면 지금 갈림길이 골라졌다)
  let out = `<div class="sim-choices${m.live ? ' sim-choices-live' : ''}"><div class="sim-choices-title">${esc(m.title)}</div>`;
  // 무엇에 대한 선택인지 — 발동 순간의 notify를 다시 보여준다. 알림은 그 턴에 흘러가 버려서
  // 다음 메시지의 선택 블록만 보면 맥락이 없었다 (실기 제보: 빚 얘긴 줄 알았는데 일감 제안이었다)
  if (m.notify) out += `<div class="sim-choices-desc">${esc(m.notify)}</div>`;
  for (const x of m.items) {
    // 잠긴 항목에는 히트 클래스를 안 붙인다 — 눌러도 안 되는 걸 버튼처럼 보이게 하지 않는다
    const hit = x.picked ? ' sim-picked' : x.locked || past ? '' : ` sim-hit sim-hitchoice-${x.i}`;
    const chk = x.odds ? ` <em class="sim-choice-tag sim-choice-check">${esc(x.odds)}</em>` : '', tag = x.tag ? ` <em class="sim-choice-tag">${esc(x.tag)}</em>` : '';
    out += `<div class="sim-choice${x.locked ? ' sim-locked' : ''}${hit}">${x.picked ? '✅ ' : ''}${x.i + 1}. ${esc(x.label)}${chk}${tag}${x.locked ? ' 🔒' : ''}</div>`;
  }
  if (past || m.on >= 0) return `${out}${m.on < 0 ? '' : `<div class="sim-choices-hint">${m.on + 1}번을 골랐어요${past ? '' : ` — ${PICKED_HINT}`}</div>`}</div>`;
  out += `<div class="sim-choices-hint">눌러서 고르거나, 채팅에 /선택 번호 (예: /선택 1) — 항목 글을 그대로 보내도 된다${m.tail ? ` · ${m.tail}` : ''}</div></div>`;
  return out;
}
const PICKED_HINT = '이대로 말을 보내면 그렇게 이어져요. 다른 것을 누르면 바뀌어요';

/** 걸려 있는 갈림길에 그릴 것 (v1.71.0) — 상태창(choicesHtml)과 VN 대사창(askHtml)이 같은 것을 본다. 없으면 null */
function choiceModel(schema, state) {
  if (!state?.meta?.pendingChoice) return null;
  // 스키마 갈림길·보조가 쓴 갈림길(v1.8.0 liveChoices) 공용 — 출처는 엔진이 가른다
  const ev = pendingChoiceEvent(schema, state);
  if (!ev) return null;
  const lookup = makeLookup(schema, state.vars);
  const checkById = Object.fromEntries((schema.checks || []).map((k) => [k.id, k])), pick = state.meta.pendingChoicePick ?? null;
  const items = ev.choices.map((c, i) => {
    let locked = false;
    if (c.when) { try { locked = !truthy(evaluate(c.when, lookup, null)); } catch { locked = true; } }
    // 판정 달린 항목 (v1.13.0) — 무슨 판정이고 지금 몇 %인지. 킹덤컴식: 고르기 전에 무게를 잰다. 이 칩이 있으면 태그 꼬리표는 안 단다
    // (보조 갈림길의 태그가 곧 판정 이름이라 두 번 말하게 된다)
    const odds = c.check ? checkOdds(schema, state, checkById[c.check]) : null;
    // 보조 갈림길의 태그 꼬리표 — 결과(판정·효과)는 태그가 정하니 유저가 무게를 잴 근거다 (showTags로 숨김)
    return { i, locked, picked: !locked && pick === i, label: String(c.label ?? ''), odds: odds ? `🎲 ${odds.label} ${odds.pct}%` : '', tag: !odds && ev.live && ev.showTags !== false && c.tag ? String(c.tag) : '' };
  });
  // 강제(strict, v1.8.0): 고르지 않고 보내면 그 자리에서 시스템이 정한다 — 타임아웃 안내 대신 이 말이 맞다
  const strict = ev.strict === true || ev.strict === 'last' ? 'last' : ev.strict === 'random' ? 'random' : null;
  // (v1.13.0) 섞는 보조 갈림길(worst 태그)은 떨어질 곳이 "마지막"이 아니다 — 태그를 보이는 벌이면 그 태그로, 숨기는 벌이면 뭉뚱그린다
  const fall = ev.live && ev.worst && ev.shuffle ? (ev.showTags !== false ? `'${ev.worst}' 항목` : '시스템이 정한 항목') : '마지막 항목';
  const tail = strict
    ? `고르지 않고 보내면 ${strict === 'random' ? '아무 항목' : fall}으로 흘러간다 — 선택지 밖의 행동은 없었던 일이 된다`
    : (ev.timeout != null ? `${ev.timeout}턴 안에 안 고르면 ${fall}으로 흘러간다` : '');
  return { live: !!ev.live, title: ev.live ? `${ev.icon} ${ev.label}` : '⌛ 선택의 순간', notify: ev.notify ? String(ev.notify) : '', items, on: items.findIndex((x) => x.picked), tail };
}

/**
 * VN 대사창의 선택지 (v1.71.0) — 글을 끝까지 읽으면 무대 아래에 뜬다. 없으면 ''. 상태창의 것과 같은 자리(sim-hitchoice-N)로 눌린다.
 * 이름 끝의 괄호("… (15cr · 기분 +9)")는 무엇이 걸렸는지라 작은 글씨로 아랫줄에. 맨 앞의 지문(sim-vn-aq-…)은 화면에 그려진 것이 지금 것인지 어댑터가 견주는 데 쓴다.
 */
function askHtml(schema, state) {
  const m = choiceModel(schema, state);
  if (!m) return '';
  const rows = m.items.map((x) => {
    const [, main, sub] = /^([\s\S]*\S)\s*[(（]([^()（）]+)[)）]\s*$/.exec(x.label) || [null, x.label, ''], chip = [x.odds, x.tag].filter(Boolean).map((t) => `<em class="sim-vn-aqt">${esc(t)}</em>`).join('');
    return `<div class="sim-vn-aqi${x.picked ? ' sim-vn-aqon' : x.locked ? ' sim-vn-aqno' : ` sim-hit sim-hitchoice-${x.i}`}"><span class="sim-vn-aqn">${x.picked ? '✓' : x.locked ? '🔒' : x.i + 1}</span><span class="sim-vn-aql"><span>${esc(main)}${chip}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</span></div>`;
  }).join('');
  const hint = m.on >= 0 ? PICKED_HINT : m.tail;
  const body = `<div class="sim-vn-aqh"><b>${esc(m.title)}</b>${m.notify ? `<span>${esc(m.notify)}</span>` : ''}</div>${rows}${hint ? `<div class="sim-vn-aqf">${esc(hint)}</div>` : ''}`;
  let h = 0x811c9dc5;
  for (const ch of body) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  // 한 줄로 — 틀의 HTML 줄 안에 들어가서, 빈 줄이 끼면 거기서 마크다운이 끊긴다
  return `<div class="sim-vn-aq sim-vn-aq-${h.toString(36)}">${body.replace(/\s*\n\s*/g, ' ')}</div>`;
}

/**
 * 게임 패널 단추의 이름 (v1.59.0) — 클래스에는 영문 · 숫자만 온전히 실린다. 그 밖의 글자가 든 것(id가 한글이거나 빈칸이 있는 상점)은 지문으로 바꿔 싣고, 어댑터도 같은 지문으로 찾는다.
 * 전엔 한글이 잘려 어느 상점을 눌러도 아무 일이 없었다. 영문 id는 예전 이름 그대로라, 벌써 그려진 글의 단추도 열린다.
 */
function openToken(key) {
  const s = String(key ?? '');
  if (/^[A-Za-z0-9_-]+$/.test(s)) return s;
  let h = 0x811c9dc5;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return `k-${h.toString(36)}`;
}
/**
 * 히트 클래스 해독 — 어댑터의 좌표 히트테스트가 명중한 요소에서 "무슨 버튼인지"를 읽는다.
 * 메시지 파이프라인은 class에 x-risu- 접두를 붙이므로 붙었든 안 붙었든(조작줄) 다 잡는다.
 */
function decodeHitClass(className) {
  const s = String(className ?? '');
  let m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitact-([A-Za-z_][A-Za-z0-9_]*)/);
  if (m) return { kind: 'action', id: m[1] };
  m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitopen-([A-Za-z0-9_-]+)/);   // 게임 패널 단추 (v1.49.0)
  if (m) return { kind: 'open', key: m[1] };
  m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitstart-(go|guide)(?=\s|$)/);   // 첫 화면의 [시작] · [게임 방법] (v1.50.0)
  if (m) return { kind: 'start', op: m[1] };
  m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitchoice-(\d+)/);
  if (m) return { kind: 'choice', idx: Number(m[1]) };
  m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitsug-(\d+)/); // 다음 행동 제안 칩 (v0.43, 조작줄 전용)
  if (m) return { kind: 'suggest', idx: Number(m[1]) };
  if (/(?:^|\s)(?:x-risu-)?sim-hitaux-again(?=\s|$)/.test(s)) return { kind: 'aux', op: 'again' };   // [🔄 다시 반영] (v1.58.0, 조작줄 전용)
  m = s.match(/(?:^|\s)(?:x-risu-)?sim-hitvn-(fs|hide|menu|swap|read|snd|bgm|redo|back|chat|say|bill|btn|bond)(?:-(\d+))?(?=\s|$)/); // VN 무대의 단추 (v1.29.0)
  if (m) return m[1] === 'btn' || m[1] === 'bond' ? { kind: 'vn', op: m[1], idx: Number(m[2]) } : { kind: 'vn', op: m[1] };
  return null;
}

function commandsHtml(schema) {
  const specs = engineCommandSpecs(schema);
  if (!specs.length) return '';
  const rows = specs.map((s) => {
    const lines = s.usage.map(([syntax, why]) =>
      // ⚠ <code>를 쓰면 안 된다. 상태창은 리스의 메시지 렌더를 타므로 마크다운/테마 CSS가
      //   code에 자기 색을 먹인다 — 여기서 배경만 칠해 두면 글자색이 그쪽 것이 되어
      //   배경과 같은 색으로 겹쳐 통째로 안 보인다(실제로 그렇게 났다). span은 그 규칙에 안 걸린다.
      `<div class="sim-cmd-line"><span class="sim-cmd-syntax">${esc(syntax)}</span>`
      + `<span class="sim-cmd-why">${esc(why)}</span></div>`).join('');
    return `<div class="sim-cmd"><div class="sim-cmd-name">${esc(s.label)}</div>${lines}</div>`;
  }).join('');
  return `<details class="sim-cmds"><summary class="sim-cmds-open">⌨ 채팅창에 칠 수 있는 명령 ${specs.length}가지</summary>`
    + `<div class="sim-cmds-hint">서사가 알아서 반영합니다. 아래는 <b>AI가 잘못 넣었을 때 직접 고치는</b> 용도예요.</div>`
    + `<div class="sim-cmds-body">${rows}</div></details>`;
}

/**
 * 시나리오 진행 칩 (v0.93) — 현재 막 라벨 + 진행(i/N막)만. direct·secret은 절대 안 실린다 —
 * 상태창은 유저 눈이고, 은닉 보장(scenario §3-1)은 여기서도 지켜져야 한다.
 * 템플릿 모드에선 {scenario} 자리에, 자동 구성(그룹) 모드에선 상태창 맨 위에 자동으로 선다.
 * 대장(패널) 탭에도 같은 자리표시자로 나온다 — 그쪽은 sim-* CSS가 없어 맨글자로 뜨지만
 * 패널 템플릿은 어차피 <style>을 품으므로 .sim-scn을 제 손으로 입히면 된다.
 */
function scenarioChipHtml(schema, vars) {
  const cfg = scenarioConfig(schema);
  if (!cfg) return '';
  const idx = currentActIndex(cfg, vars);
  const act = cfg.acts[idx];
  return `<span class="sim-scn">📖 ${cfg.label ? esc(cfg.label) + ' · ' : ''}<b>${esc(act.label || act.id)}</b>`
    + ` <span class="sim-scn-prog">${idx + 1}/${cfg.acts.length}막</span></span>`;
}

/**
 * 하이라이트 카드 — 이번 턴의 체감 나는 변화만 골라 게임 알림처럼 세운다 (v0.86.4).
 * 전체 영수증(이번 턴 변화)과 역할이 다르다: 로그는 빠짐없이·접혀서, 카드는 골라서·세워서.
 * 규칙: 판정은 무조건 카드 / 숫자는 합산 델타(0이면 생략) / 목록은 넣고 뺀 것 /
 *       enum·text는 A → B / bool은 안 세운다 (대부분 시스템 깃발이라 소음이다).
 * 출처는 액션·판정·이벤트·랜덤·보조 AI만 — onTurn 틱·시간 소비는 매 턴 있는 배경이다.
 * statusUI.highlights: 'off' 로 끌 수 있다.
 */
function highlightCards(schema, changeLog, varById, dueNow = null, quiet = new Set()) {
  if (schema.statusUI?.highlights === 'off') return '';
  if (!changeLog || !changeLog.length) return '';
  const keep = changeLog.filter((c) => (c.source === 'llm' || c.source?.startsWith('action:')
    || c.source?.startsWith('check:') || c.source?.startsWith('event:')
    || c.source?.startsWith('random:') || c.source?.startsWith('choice')
    || c.source?.startsWith('scenario:') || c.source?.startsWith('secret:') || c.source?.startsWith('fight:') || c.source?.startsWith('checkpoint:') || c.source?.startsWith('msgr:'))
    // 시간 우편함(skip_day/skip_min)은 보조가 적어도 카드가 아니다 — 같은 턴에 시각으로 굳고 0이 된다 (v1.12.2,
    // 조퇴악녀 실기 "📊 분 진행 +5 (현재 5)": 현재는 이미 0인데 스탯 오른 것처럼 섰다. 보조 원장 changeMemoLines와 같은 규칙)
    && c.id !== SKIP_DAY && c.id !== SKIP_MIN && !quiet.has(c.id));
  if (!keep.length) return '';
  const cards = [];
  // 막 전환 — 이야기가 다음 막으로 넘어간 순간은 이번 턴의 머리기사다 (§6 미결 3: notify는
  // AI쪽 통지라 유저 눈에 안 보였다 — 유저에게 보이는 답이 이 카드다). 엔진이 전환 때
  // 원장에 남긴 의사 항목(id=시나리오 라벨, 변수 아님)을 여기서 세운다. onEnter 효과는
  // 변수 항목이라 아래 일반 경로(📊·🎒)로 자연히 흐른다.
  for (const c of keep) {
    if (!c.source?.startsWith('scenario:') || varById[c.id]) continue;
    cards.push(`<div class="sim-card">📖 <b>${esc(String(c.id))}</b> ${esc(String(c.from ?? ''))} → <b>${esc(String(c.to ?? ''))}</b></div>`);
  }
  // 비밀 단계 열림 (v1.10.0) — 밝혀지는 순간도 머리기사다. 원장엔 라벨·단계 번호만 있어 내용은 카드에도 안 샌다.
  for (const c of keep) {
    if (!c.source?.startsWith('secret:') || varById[c.id]) continue;
    cards.push(`<div class="sim-card good">🔓 <b>${esc(String(c.id))}</b> ${esc(String(c.from ?? ''))} → <b>${esc(String(c.to ?? ''))}</b></div>`);
  }
  // 새 톡 (v1.41.0) — 보낸 곳과 몇 통인지만. 내용은 톡방에서
  for (const c of keep) if (c.source?.startsWith('msgr:') && !varById[c.id]) cards.push(`<div class="sim-card">💬 <b>${esc(String(c.id))}</b> ${esc(String(c.to ?? ''))}</div>`);
  // 판정 요약줄 — 성패가 색을 정한다 (성공 계열 초록 / 실패 계열 붉음).
  // ⚠ 등급 효과의 변수 변화도 source가 check:라서, "요약줄 = id가 변수가 아닌 것"으로 가른다
  const isCheckSummary = (c) => c.source?.startsWith('check:') && !varById[c.id];
  for (const c of keep) {
    if (!isCheckSummary(c)) continue;
    const txt = String(c.to ?? '');
    const tone = /대실패|실패|사고|헛|거절/.test(txt) ? ' bad' : (/성공|만석|전설|수확|노다지|발견|합류/.test(txt) ? ' good' : '');
    cards.push(`<div class="sim-card${tone}">🎲 <b>${esc(String(c.id))}</b> ${esc(txt)}</div>`);
  }
  // 변수 — 같은 변수를 여러 효과가 만졌으면 처음→끝으로 합쳐 하나의 카드로
  const byVar = new Map();
  for (const c of keep) {
    if (isCheckSummary(c)) continue;
    const def = varById[c.id];
    if (!def || def.type === 'bool') continue;
    const prev = byVar.get(c.id);
    if (prev) prev.to = c.to;
    else byVar.set(c.id, { id: c.id, from: c.from, to: c.to, def });
  }
  // 우선순위 — 소지품·돈이 멤버별 잔카드에 밀려 상한 밖으로 떨어지지 않게:
  // 소지품(1) → 돈(2) → 상태 전환(3) → 나머지 숫자(4). 같은 순위끼리는 일어난 순서.
  const varCards = [];
  for (const { id, from, to, def } of byVar.values()) {
    const label = esc(def.label ?? id);
    if (Array.isArray(from) || Array.isArray(to)) {
      const fa = Array.isArray(from) ? from : []; const ta = Array.isArray(to) ? to : [];
      // 다중집합 차 (v1.14.8) — 전엔 집합 차집합이라 '포션' 하나 더 얻은 것·하나 쓴 것이 카드에서 빠졌다 (목록은 중복을 허용한다)
      const cnt = (arr) => { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return m; };
      const fc = cnt(fa), tc = cnt(ta);
      const added = [], removed = [];
      for (const [k, n] of tc) for (let i = (fc.get(k) || 0); i < n; i++) added.push(k);
      for (const [k, n] of fc) for (let i = (tc.get(k) || 0); i < n; i++) removed.push(k);
      if (!added.length && !removed.length) continue;
      // 차집합은 저장된 원문끼리 낸 뒤, 글자만 환산해 보여준다 (v1.7.1)
      const show = dueNow ? (x) => dueText(String(x), dueNow(id)) : String;
      const bits = [...added.map((x) => `<span class="d-up">+${esc(show(x))}</span>`),
        ...removed.map((x) => `<span class="d-down">−${esc(show(x))}</span>`)];
      varCards.push({ pri: 1, html: `<div class="sim-card">🎒 <b>${label}</b> ${bits.join(' ')}</div>` });
    } else if (typeof to === 'number' || typeof from === 'number') {
      const d = (Number(to) || 0) - (Number(from) || 0);
      if (!d) continue;
      const fmt = (v) => def.format ? def.format.replace('{v}', fmtNum(Math.abs(v))) : fmtNum(Math.abs(v));
      const money = /만원|골드|G\b|원/.test(String(def.format ?? ''));
      varCards.push({ pri: money ? 2 : 4, html: `<div class="sim-card">${money ? '💰' : '📊'} <b>${label}</b> `
        + `<span class="${d > 0 ? 'd-up' : 'd-down'}">${d > 0 ? '+' : '−'}${fmt(d)}</span>`
        + ` <span class="sim-card-now">(현재 ${esc(def.format ? def.format.replace('{v}', fmtNum(to)) : fmtNum(to))})</span></div>` });
    } else if (String(from) !== String(to)) {
      varCards.push({ pri: 3, html: `<div class="sim-card">🔔 <b>${label}</b> ${esc(String(from))} → <b>${esc(String(to))}</b></div>` });
    }
  }
  varCards.sort((a, b) => a.pri - b.pri);
  cards.push(...varCards.map((c) => c.html));
  if (!cards.length) return '';
  const MAX = 8;
  const shown = cards.slice(0, MAX);
  const more = cards.length > MAX ? `<div class="sim-card sim-card-more">…외 ${cards.length - MAX}건 — 아래 '이번 턴 변화'에서</div>` : '';
  return `<div class="sim-cards">${shown.join('')}${more}</div>`;
}

function renderStatusHtml(schema, state, changeLog = null, actionStates = null, opts = {}) {
  const ui = schema.statusUI || {};
  // 표시하지 않기 (v1.15.1) — statusUI.mode 'off'는 검증 한 줄에만 있고 아무도 안 읽었다. 채팅에 상태창을
  // 안 그린다. 마커는 그대로 박힌다(상태·되감기·과거 스냅샷은 산다) — display 훅이 빈 문자열로 바꿀 뿐.
  if (ui.mode === 'off') return '';
  const lookup = makeLookup(schema, state.vars);
  const dueNow = dueClock(schema, state);   // 목록 기한 환산용 시계 (목록마다 1회 평가)
  const quiet = changeLog && changeLog.length ? quietIds(schema, state.vars) : new Set();   // 장부용 변수 (v1.30.0)
  // uid — 이 상태창이 그려진 메시지를 가리키는 꼬리표. 템플릿에서 {uid}로 쓴다.
  // 라디오/체크박스로 탭을 짤 때 id·name에 반드시 섞어야 메시지끼리 안 엉킨다.
  const uid = String(opts.uid ?? 'x').replace(/[^A-Za-z0-9_-]/g, '') || 'x';
  // {lastcheck} = 마지막 판정 한 줄 (예: "근력 판정: 14 + 2 = 16 vs 13 → 성공"). 판정 전에는 빈 문자열.
  const lc = state.meta?.lastCheck;
  const extras = { commands: commandsHtml(schema), uid,
    lastcheck: lc ? esc(`${lc.label}: ${lc.summary}`) : '',
    choices: choicesHtml(schema, state, opts.past === true),
    scenario: scenarioChipHtml(schema, state.vars),
    secrets: secretChipHtml(schema, state.vars, esc), // {secrets} = 비밀 자물쇠 칩 (v1.10.0, 없으면 빈 문자열)
    fight: fightChipHtml(state.vars, esc) };   // {fight} = 교전 게이지 칩 (교전 없으면 빈 문자열)
  // 파생 변수 + 시간 노출 파생(날짜·시각·요일…)도 포함 (표시 이름·포맷 조회용)
  const varById = Object.fromEntries(
    [...schema.vars, ...(schema.derived || []), ...exposedDefs(schema)].map((v) => [v.id, v]));

  let inner = '';
  let blockFirst = false; // 템플릿 첫 줄이 블록 태그 — 상태창을 <div>로 시작해 머리 줄째 HTML 블록으로 낸다 (v1.21.3)

  // 새 채팅의 첫 화면 (v1.50.0, statusUI.startTemplate) — 상태창 대신 제작자의 시작 화면. 고르는 단추는 액션(sim-hitact-…)이고 시작 · 게임 방법은 sim-hitstart-go · guide.
  // 플러그인 단추 줄은 {opens} 자리에. 클릭을 못 받는 환경이면 까닭과 다른 길을 맨 위에 적는다
  const first = opts.start === true && typeof ui.startTemplate === 'string' && ui.startTemplate.trim() ? ui.startTemplate : null;
  const openChips = () => (opts.opens || []).map((o) => `<span class="sim-action sim-open sim-hit sim-hitopen-${openToken(o.key)}">${o.icon ? esc(o.icon) + ' ' : ''}${esc(o.label)}${o.news ? ` 💬${esc(o.news)}` : ''}</span>`).join('');
  if (first) {
    const tplHtml = extractTemplateParts(first).html;
    blockFirst = chatSafeTemplate(tplHtml).blockFirst;
    if (opts.clickable === false) inner += '<div class="sim-noclick">🔒 단추가 안 눌려요 — 화면 조작을 아직 허락하지 않았어요. 리수 설정 → 플러그인에서 SimCore 줄의 방패(🛡)를 누르고 이 채팅을 나갔다 들어오면 다시 물어봐요(안 물어보면 새로고침). 그 창에서 허락해 주세요.'
      + ' 허락하지 않아도 화면 오른쪽 위의 아이콘으로 고르거나, 그대로 첫 말을 보내면 시작해요.</div>';
    inner += chatSafeTemplate(renderTemplate(tplHtml, lookup, { ...extras, opens: openChips() }, quoteSafe, dueNow)).html;
    actionStates = null; changeLog = null; opts = { ...opts, opens: null };
  } else if (ui.mode === 'template' && (ui.template || (ui.templates || []).length)) {
    // 조건부 템플릿: 조건이 참인 첫 번째 것만 그린다 (한 봇에 두 가지 플레이가 있을 때).
    // 그린 것을 자기 id 클래스로 감싸는 게 핵심 — 두 템플릿이 똑같은 클래스명을 써도
    // CSS가 각자 자기 껍데기 안으로 갇혀서 서로를 덮어쓰지 않는다.
    const pick = pickTemplate(ui, lookup);
    if (pick) {
      const tplHtml = extractTemplateParts(pick.template).html;
      // 리수 채팅은 상태창 HTML을 마크다운으로 한 번 더 읽는다 — 태그 안 빈 줄·4칸 들여쓰기에서 HTML이 끊겨 <p>·<br>이 끼던 것 (v1.21.3 실기 제보:
      // "미리보기는 깔끔한데 채팅에서 2열 그리드가 찌그러진다"). 머리 줄 선택은 치환 전 템플릿으로 — {choices}가 떴다 말았다 해도 판마다 같게
      blockFirst = chatSafeTemplate(tplHtml).blockFirst;
      const html = chatSafeTemplate(renderTemplate(tplHtml, lookup, extras, quoteSafe, dueNow)).html;
      inner = pick.id ? `<div class="sim-tpl-${esc(pick.id)}">${html}</div>` : html;
    }
  } else {
    const panes = [];
    for (const g of ui.groups || []) {
      const visibility = g.visibility ?? 'show'; // 'show' | 'collapsed' | 'hidden'
      if (visibility === 'hidden') continue; // 내부관리용 — 채팅 상태창에서 제외 (패널에서만)
      if (g.showWhen && !truthy(evalSafe(g.showWhen, lookup) ?? 0)) continue; // 조건부 그룹
      let rows = '';
      for (const it of g.items || []) {
        if (it.showWhen && !truthy(evalSafe(it.showWhen, lookup) ?? 0)) continue; // 조건부 항목
        const def = varById[it.var];
        let val;
        try { val = lookup(it.var); } catch { val = '?'; } // 파생 하나의 런타임 오류가 상태창 전체를 비우지 않게 (v1.14.8)
        if (val === undefined) continue;
        const label = esc(it.label || def?.label || it.var); // 빈 문자열 라벨은 id로 폴백
        let valueHtml;
        if (def?.type === 'list' || Array.isArray(val)) {
          const items = Array.isArray(val) ? val : [];
          // 기한 `@450`은 절대 경과값이라 칩에 그대로 뜨면 읽을 수 없다 → `(3일)`로 환산 (v1.7.1)
          const now = dueNow(it.var);
          valueHtml = items.length
            ? `<span class="sim-tags">${items.map((x) => `<span class="sim-tag">${esc(dueText(x, now))}</span>`).join('')}</span>`
            : `<span class="sim-empty">비어 있음</span>`;
        } else if (def?.type === 'bool') {
          valueHtml = `<span class="sim-badge">${truthy(val) ? 'ON' : 'OFF'}</span>`;
        } else if (def?.type === 'enum' || def?.type === 'text' || typeof val === 'string') {
          valueHtml = `<span class="sim-badge">${esc(val)}</span>`;
        } else {
          const fmt = def?.format ? def.format.replace('{v}', fmtNum(val)) : fmtNum(val);
          valueHtml = `<span class="sim-value">${esc(fmt)}</span>`;
        }
        let barHtml = '';
        if (it.bar) {
          const max = Math.max(1, numOr(evalSafe(String(it.bar.max ?? 100), lookup), 100));
          const pct = Math.max(0, Math.min(100, (numOr(val, 0) / max) * 100));
          let color = '';
          if (it.color) {
            const c = evalSafe(it.color, lookup);
            if (typeof c === 'string') color = `;background:${esc(c).replace(/[;{}]/g, '')}`; // ';position:fixed…' 같은 스타일 탈출 차단 (v1.14.8)
          }
          barHtml = `<span class="sim-bar"><span class="sim-bar-fill" style="width:${pct.toFixed(1)}%${color}"></span></span>`;
        }
        rows += `<div class="sim-row"><span class="sim-label">${label}</span>${barHtml}${valueHtml}</div>`;
      }
      panes.push({ label: g.label ?? `그룹 ${panes.length + 1}`, rows, collapsed: visibility === 'collapsed',
        tab: typeof g.tab === 'string' && g.tab.trim() ? g.tab.trim() : null });
    }
    // 그룹 모드는 배치를 플러그인이 정한다 — 자리표시자를 박을 데가 없으니 여기서 붙인다.
    // (템플릿 모드는 반대다: 제작자가 {scenario}/{commands}/{choices}를 박은 자리에만 나온다)
    if (extras.scenario) inner += `<div>${extras.scenario}</div>`; // 이야기 진행은 머리에
    if (extras.fight) inner += `<div>${extras.fight}</div>`;       // 교전 게이지도 머리에 (v1.6.0)
    if (extras.secrets) inner += `<div>${extras.secrets}</div>`;   // 비밀 자물쇠도 머리에 (v1.10.0) — 수집 요소
    inner += layoutGroups(panes, ui.layout ?? 'stack', extras.uid);
    inner += extras.choices;
    inner += extras.commands;
  }

  // 액션 범례 — v0.55부터 이게 액션의 정면이다 (우상단 플로팅 버튼은 게임 패널에 자리를 내줬다).
  // 클릭 조작(v0.42, mainDom)이 켜져 있으면 여기가 진짜 버튼이고,
  // 꺼져 있으면 표시용 범례 + /액션 명령이 토글을 맡는다.
  // (메시지 안의 <button>은 리스가 클릭 이벤트의 target을 잘라내 구조적으로 동작하지 않는다 —
  //  그래서 버튼 태그가 아니라 좌표 히트테스트다)
  // 태블릿 · 편성표에 자리가 있는 즉시 액션(v1.31.0)은 여기 또 늘어놓지 않는다 — 상태창에서 잘못 눌러 바로 처리되는 일도 막는다
  // statusUI.hidePanelActions (v1.54.0)면 걸어 두는 액션도 — 할 일을 전부 태블릿으로 옮긴 봇. 이미 걸린 것은 남긴다: 무엇이 예약됐는지 보고 취소하는 자리다
  const dropAll = schema.statusUI?.hidePanelActions === true;
  if (actionStates?.length && (dropAll || (schema.actions || []).some((a) => a.instant === true))) {
    const inPanel = new Set(require('./party').partyTabs(schema).flatMap((t) => t.actions));
    actionStates = actionStates.filter((a) => !(inPanel.has(a.id) && ((dropAll && !a.armed) || schema.actions.find((x) => x.id === a.id)?.instant === true)));
  }
  // 게임 패널 단추 (v1.49.0, statusUI.panels) — 태블릿 · 게시판처럼 우상단에 아이콘만 뜨던 문을 이름과 같이. 고르는 것은 어댑터
  const opens = openChips();
  if (opens && !actionStates?.length) inner += `<div class="sim-actions">${opens}</div>`;
  if (actionStates && actionStates.length) {
    const actionChip = (a) => {
      // 클릭 조작(v0.42): 잠긴 액션은 히트 없음 — 눌러도 잠김 안내만 나올 자리라 아예 비활성
      const hit = a.disabled ? '' : ` sim-hit sim-hitact-${a.id}`;
      const cls = ['sim-action', a.armed ? 'sim-armed' : '', a.disabled ? 'sim-disabled' : ''].filter(Boolean).join(' ') + hit;
      const title = a.disabled && a.reason ? ` title="${esc(a.reason)}"` : '';
      // 라벨이 이모지로 시작하면 그게 곧 버튼 아이콘이다 → 배지로 떼어내고 본문에서는 지운다.
      // (안 지우면 '🔥 🔥 화로 최대'처럼 두 번 나온다)
      const lead = actionGlyph(a.label);
      const hasIcon = isPictograph(lead);
      const text = hasIcon ? (String(a.label).trim().slice(lead.length).trim() || a.label) : String(a.label);
      // 이모지가 없는 라벨은 버튼에 첫 글자가 뜬다. 그건 라벨 앞글자와 같으므로
      // 배지를 또 달면 '휴 휴식'이 된다 — 상태 표시가 있을 때만 배지를 붙인다.
      const badge = a.disabled ? '🔒' : (a.armed ? '✅' : (hasIcon ? lead : ''));
      const tail = a.armed ? ' <span class="sim-action-state">발동 대기</span>'
        : (a.disabled && a.reason ? ` <span class="sim-action-state">${esc(a.reason)}</span>` : '');
      return `<span class="${cls}"${title}>`
        + (badge ? `<span class="sim-action-glyph">${esc(badge)}</span>` : '')
        + `${esc(text)}${tail}</span>`;
    };
    // 지금 누를 수 있는 것만 펼치고, 잠긴 것은 접는다 (v0.86.2) — 액션이 60개가 되자
    // 잠금 사유가 벽지가 됐다 (실기 제보: 모바일 지옥). 해금 조건은 "다음 목표"라는
    // 가치가 있으므로 지우지 않고 접힌 상자 안에 그대로 남긴다.
    const open = actionStates.filter((a) => !a.disabled);
    const locked = actionStates.filter((a) => a.disabled);
    inner += `<div class="sim-actions">`;
    if (schema.statusUI?.actionHint !== 'off') inner += `<span class="sim-action-hint">눌러서 무장 (안 눌리면 /액션 이름 으로도 된다)</span>`; // 상태창 탭 '액션 사용 안내 — 숨김'이 아무 일도 안 하던 것 (v1.14.9)
    inner += opens;
    for (const a of open) inner += actionChip(a);
    if (locked.length) {
      inner += `<details class="sim-actlocked"><summary>🔒 잠긴 액션 ${locked.length}개 — 해금 조건 보기</summary>`
        + locked.map(actionChip).join('') + `</details>`;
    }
    inner += `</div>`;
  }

  // 변화 로그 — statusUI.changeLog: 'collapsed'(기본, 접힘) | 'open'(영수증처럼 펼침) | 'off'(숨김).
  // 내용은 엔진 changeLog에서 그려지므로 "실제로 커밋된 변화"의 영수증이다 — 상한에 잘렸으면
  // 잘린 값이 찍힌다. 모델이 직접 쓰는 텍스트 영수증(주장)과 출처가 반대라는 게 이 칸의 가치.
  const logMode = ['open', 'collapsed', 'off'].includes(schema.statusUI?.changeLog)
    ? schema.statusUI.changeLog : 'collapsed';
  if (logMode !== 'off' && changeLog && changeLog.length) {
    const items = changeLog
      .filter((c) => !quiet.has(c.id))   // 장부용 변수 (v1.30.0)
      .filter((c) => c.source === 'llm' || c.source?.startsWith('event:') || c.source?.startsWith('random:')
        || c.source?.startsWith('action:') || c.source?.startsWith('check:') || c.source?.startsWith('scenario:')
        || c.source?.startsWith('fight:') || c.source?.startsWith('choice:') || c.source?.startsWith('checkpoint:'))
      .map((c) => {
        // 갈림길 결정·되감기 줄 (v1.14.8) — 변수 변화가 아니라 사건 요약 (from 없음, to = 요약). 효과의 변수 변화는 아래 diff로
        if ((c.source?.startsWith('choice:') || c.source?.startsWith('checkpoint:')) && c.from == null && typeof c.to === 'string') {
          return `<div class="sim-log-item">${c.source.startsWith('choice:') ? '🔀' : '⏪'} ${esc(String(c.id))} ${esc(String(c.to))}</div>`;
        }
        // 액션 취소 줄 (v1.14.12) — 조건 미충족으로 풀린 oneshot (id '액션', to = 요약). 효과는 안 돌았으니 변수 변화도 없다
        if (c.source?.startsWith('action:') && c.id === '액션' && c.from == null && typeof c.to === 'string') {
          return `<div class="sim-log-item">🧭 ${esc(String(c.to))}</div>`;
        }
        // 교전 줄 (v1.6.0) — 개전·결착·이탈은 굴림 결과와 같은 꼴 (from 없음, to = 요약). win effects의 변수 변화는 아래 diff로
        if (c.source?.startsWith('fight:') && c.from == null && typeof c.to === 'string') {
          return `<div class="sim-log-item">⚔ ${esc(String(c.to))}</div>`;
        }
        // 판정 줄 — 변수 변화가 아니라 굴림 결과라 diff 형식이 안 맞는다 (id = 판정 라벨, to = 요약)
        if (c.source?.startsWith('check:')) {
          return `<div class="sim-log-item">🎲 ${esc(String(c.id))} ${esc(String(c.to))}</div>`;
        }
        const def = varById[c.id];
        const name = def?.label ?? c.id;
        let diff;
        let tone = ''; // 숫자 델타만 색을 얻는다 — 텍스트 교체·목록 증감 혼합에 색을 칠하면 거짓말이 된다
        if (typeof c.to === 'number' && typeof c.from === 'number') {
          const d = c.to - c.from;
          diff = `${d > 0 ? '+' : ''}${fmtNum(d)}`;
          tone = d > 0 ? ' plus' : d < 0 ? ' minus' : '';
        } else if (Array.isArray(c.to) || Array.isArray(c.from)) {
          const fromArr = Array.isArray(c.from) ? c.from : [];
          const toArr = Array.isArray(c.to) ? c.to : [];
          const counted = (arr) => { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return m; }; // Map — 'constructor' 같은 항목이 프로토타입 이름과 부딪히던 것 (v1.14.8)
          const fc = counted(fromArr), tc = counted(toArr);
          const parts = [];
          const shown = (k) => esc(dueText(String(k), dueNow(c.id)));
          for (const k of new Set([...fromArr, ...toArr])) {
            const d = (tc.get(k) || 0) - (fc.get(k) || 0);
            if (d > 0) parts.push(`+${shown(k)}${d > 1 ? '×' + d : ''}`);
            if (d < 0) parts.push(`-${shown(k)}${d < -1 ? '×' + -d : ''}`);
          }
          diff = parts.join(', ') || '변화 없음';
        } else {
          diff = `${esc(String(c.from))} → ${esc(String(c.to))}`;
        }
        return `<div class="sim-log-item"><span class="sim-log-name">${esc(name)}</span>`
          + `<span class="sim-log-diff${tone}">${diff}</span>`
          + (c.reason ? `<span class="sim-log-reason">${esc(c.reason)}</span>` : '')
          + '</div>';
      }).join('');
    if (items) {
      inner += logMode === 'open'
        ? `<details class="sim-log sim-log-open" open><summary>이번 턴 변화</summary>${items}</details>`
        : `<details class="sim-log"><summary>이번 턴 변화</summary>${items}</details>`;
    }
  }

  // 에셋만 쓰는 봇(변수 0개) — 그릴 것이 하나도 없으면 빈 상자도 만들지 않는다.
  // 변수가 있는 봇에서 조건 때문에 잠깐 비는 것과는 다르다. 그쪽은 상자가 남아 있어야
  // 다음 턴에 값이 돌아왔을 때 같은 자리에서 이어진다.
  if (!inner && !schema.vars.length) return '';

  const title = esc(schema.meta?.name ?? '상태');
  const body = first ? inner : ui.collapsible !== false
    ? `<details open><summary>${title}</summary>${inner}</details>`
    : inner;
  // 하이라이트 카드 (v0.86.4) — 접힌 상자 **바깥**, 상태창 맨 위. 이번 턴의 체감 나는
  // 변화(판정 성패·돈·소지품·스탯)를 게임 알림처럼 세운다. 실기 제보: 변화가 전부
  // 접힌 로그 속에 있어서 "플레이가 남긴 흔적"이 채팅에서 안 보였다.
  const cards = highlightCards(schema, changeLog, varById, dueNow, quiet);
  let styleTag = '';
  if (opts.includeStyle) {
    // lean (v1.61.0) — 같은 CSS가 배경에 실려 있다. 이 답의 번호가 든 규칙만 싣는다. 실을 것이 없어도 빈 <style> 하나는 둔다: 리수는 <style>로 시작하는 줄을
    // 문단으로 읽어 앞뒤에 빈 줄을 남긴다. 없애면 그 답이 지난 글이 되는 순간 84px 줄어 화면이 튄다 (진짜 앱에서 잰 값)
    const css = opts.lean ? { base: '', custom: splitCustom(schema).each.split(UID_MARK).join(uid) } : statusCssParts(schema, uid);
    styleTag = (css.base ? `<style>${css.base}</style>` : '') + (css.custom.trim() ? `<style>${css.custom}</style>` : '') || '<style>.sim-status{}</style>';
    const own = first ? extractTemplateParts(first).css : '';   // 첫 화면의 CSS는 첫 화면에만 싣는다 (v1.50.0)
    if (own.trim()) styleTag += `<style>${scopeCss(own.replace(/\{\s*uid\s*\}/g, uid))}</style>`;
  }
  // id에 uid를 섞는다 (규칙 #4) — 어댑터가 패널 조작 직후 이 손잡이로 상태창을 찾아
  // 제자리 갱신한다 (v0.85.4). 새니타이저 허용 속성이 id뿐이라 data-*는 못 쓴다.
  const box = `<div class="sim-status" id="simst-${uid}">${cards}${body}</div>`;
  // 블록 태그로 시작하는 템플릿은 <style>을 뒤로 (v1.21.3) — 리수가 <style>을 <risu-style>로 바꾼 뒤 마크다운을 돌려서, 그게 맨 앞이면
  // 머리 줄이 문단이 되고 거기 붙은 템플릿 첫 줄들이 <br>을 먹는다 (제목 밑 빈 <p> 여백도 여기서 났다). <div>로 시작하면 통째로 HTML 블록이다.
  // 그룹 모드·글자로 시작하는 템플릿은 예전 그대로 — 글자 줄은 그 문단의 <br>을 믿고 있다. 제자리 갱신은 루트 안만 갈아서 <style>이 어디 있든 무관
  return blockFirst ? box + styleTag : styleTag + box;
}

/**
 * 커스텀 CSS를 .sim-status 하위로 강제 스코핑.
 * 주석 제거 후 중괄호 단위로 파싱 — @keyframes 내부(from/to/%)는 스코핑하지 않고,
 * @media/@supports/@container는 통과시키되 내부 셀렉터는 스코핑한다.
 * CSS 속 CBS({{raw::질감}} · {{#when}}…{{/when}})는 감춘 채 읽고 그대로 돌려놓는다 (v1.27.3 — validate.maskCbs).
 * 전엔 {{를 블록으로 읽어 `url({{raw::질감}})`이 망가졌다 → 제작자가 질감을 base64로 박아 상태창마다 CSS가 수십 KB였다.
 */
function scopeCss(css, prefix = '.sim-status') {
  const cbs = maskCbs(String(css).replace(/\/\*[\s\S]*?\*\//g, '')); // 주석 제거 → CBS 감추기
  css = cbs.text;
  const scopeSel = (sel) => sel.split(',').map((s) => {
    s = s.trim();
    if (!s) return s;
    if (s.startsWith(prefix)) return s;
    // :root는 상자 자신 (v1.14.8 — 전엔 '.sim-status :root'가 되어 변수 선언이 죽었다)
    if (s === ':root') return prefix;
    // templates[] 접두('.sim-status .sim-tpl-X') 아래에서 '.sim-status …'로 쓴 셀렉터는 접두가 그 자리를 대신한다 (v1.14.8 —
    // 전엔 '.sim-status .sim-tpl-X .sim-status …'가 되어 상자·제목줄 스타일이 조용히 사라졌다)
    if (s.startsWith('.sim-status') && prefix.startsWith('.sim-status ') ) return prefix + s.slice('.sim-status'.length);
    return `${prefix} ${s}`;
  }).filter(Boolean).join(', ');

  let out = '';
  let buf = '';
  const stack = []; // 'kf'(keyframes: 스코핑 금지) | 'wrap'(media 등) | 'rule'
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '{') {
      // 규칙을 감싼 CBS({{#when::…}}·{{/when}})는 선택자가 아니다 — 떼어 앞에 두고 접두는 그 뒤에만 (v1.27.3).
      // 안 떼면 '.sim-status {{#when}} .a'가 되어, 리수가 CBS를 지운 자리에 '.sim-status '만 남아 다음 규칙 머리에 붙는다
      const [lead, head] = cbs.splitLead(buf.trim());
      buf = '';
      if (lead) out += lead + ' ';
      if (head.startsWith('@')) {
        const isKf = /^@(-webkit-)?keyframes/i.test(head);
        stack.push(isKf ? 'kf' : 'wrap');
        out += head + '{';
      } else {
        const inKf = stack.includes('kf');
        stack.push('rule');
        out += (inKf ? head : scopeSel(head)) + '{';
      }
    } else if (c === '}') {
      out += buf.trim() + '}';
      buf = '';
      stack.pop();
    } else if (c === ';' && !stack.length) {
      // 블록 밖의 문장형 at-rule(@import …; @layer base; @charset) — 그대로 내보낸다 (v1.14.8). 전엔 다음 규칙의 머리에 붙어
      // '@import url(x); *{…}'가 통째로 at-rule로 취급돼 '*'가 스코프 없이 채팅 전체에 샜다
      out += buf.trim() + ';';
      buf = '';
    } else {
      buf += c;
    }
  }
  out += buf.trim();
  return cbs.restore(out);
}

/**
 * 그룹들을 배치 방식대로 그린다. 'stack'(기본)은 예전 그대로.
 *
 * 탭·팝업은 **순수 CSS로만** 동작해야 한다 — 메시지 안의 버튼은 리스가 클릭 이벤트에서
 * target을 잘라 넘겨서 JS로는 어느 것이 눌렸는지 알 수가 없다(§메인 DOM 클릭 주석 참고).
 * 그래서 탭은 라디오+라벨, 팝업은 tabindex+:focus-within으로 만든다. 둘 다 새니타이저
 * 기본 허용 목록에 있는 것만 쓴다(input/label/details/summary + type·checked·id·for·name·tabindex).
 *
 * ⚠ uid가 핵심이다. 상태창은 마커가 달린 **모든 메시지마다** 그려지므로 id를 고정해 버리면
 * 메시지 열 개에 같은 id가 열 개 생기고, `<label for>`은 문서에서 처음 만난 것을 집는다
 * → 최신 메시지의 탭을 눌렀는데 맨 위 메시지의 탭이 바뀐다. 라디오 name도 같이 묶여
 * 다른 메시지의 선택이 풀린다. 그래서 메시지 인덱스를 id·name에 섞는다.
 * (아코디언·팝업은 id를 안 쓰므로 이 문제에서 자유롭다)
 */
function layoutGroups(panes, layout, uid) {
  if (!panes.length) return '';
  const u = String(uid ?? 'x').replace(/[^A-Za-z0-9_-]/g, '') || 'x';
  // 한 장에 여러 그룹 (v1.12.1) — 같은 `tab` 이름의 그룹은 한 장 안에 쌓여 들어간다. 쌓기는 장이 없으니 무시.
  const sheets = layout === 'stack' ? panes : mergeTabs(panes);

  // 탭·팝업은 두 장 이상일 때만 의미가 있다 — 한 장짜리 탭바는 잡음이라 쌓기로 되돌린다.
  if (layout === 'tabs' && sheets.length > 1) {
    let h = '<div class="sim-tabs">';
    // 입력·탭바·패널이 모두 형제여야 `:checked ~`가 닿는다 (그래서 input을 앞에 몰아 둔다)
    sheets.forEach((p, i) => {
      h += `<input class="sim-tabin sim-tabin-${i}" type="radio" name="simtab-${u}"`
        + ` id="simtab-${u}-${i}"${i === 0 ? ' checked' : ''}>`;
    });
    h += '<div class="sim-tabbar">';
    sheets.forEach((p, i) => {
      h += `<label class="sim-tab sim-tab-${i}" for="simtab-${u}-${i}">${esc(p.label)}</label>`;
    });
    h += '</div><div class="sim-panels">';
    sheets.forEach((p, i) => { h += `<div class="sim-panel sim-panel-${i}">${p.rows}</div>`; });
    return h + '</div></div>';
  }

  if (layout === 'accordion') {
    // 첫 장만 펼쳐 둔다. 여러 장을 동시에 펼쳐 볼 수 있는 게 탭과 다른 점이다.
    return sheets.map((p, i) =>
      `<details class="sim-group sim-acc"${i === 0 ? ' open' : ''}>`
      + `<summary class="sim-group-label">${esc(p.label)}</summary>${p.rows}</details>`).join('');
  }

  if (layout === 'popover' && sheets.length > 1) {
    return '<div class="sim-pops">' + sheets.map((p) =>
      `<div class="sim-pop" tabindex="0"><span class="sim-pop-btn">${esc(p.label)}</span>`
      + `<div class="sim-pop-body">${p.rows}</div></div>`).join('') + '</div>';
  }

  // stack — 예전 동작 그대로 (collapsed 그룹은 개별로 접힌다). 한 장으로 줄어든 탭도 여기로 — 묶기 전 그룹으로 쌓는다.
  return panes.map(stackGroup).join('');
}

/** 쌓기 한 칸 — 탭 한 장 안에 묶인 그룹도 같은 모양으로 쌓인다 */
function stackGroup(p) {
  return p.collapsed
    ? `<details class="sim-group"><summary class="sim-group-label">${esc(p.label)}</summary>${p.rows}</details>`
    : `<div class="sim-group">${p.label ? `<div class="sim-group-label">${esc(p.label)}</div>` : ''}${p.rows}</div>`;
}

/**
 * 같은 `tab` 이름의 그룹을 한 장으로 (v1.12.1). 장 순서 = 그 이름이 처음 나온 자리.
 * `tab`이 없는 그룹은 예전처럼 제 이름으로 한 장. 한 장에 묶인 그룹은 제 이름표를 달고 쌓인다 —
 * 탭 "현황" 안에 "로제타"·"관계"가 나뉘어 보이게. 조건(showWhen)으로 다 숨은 이름은 장째로 빠진다.
 */
function mergeTabs(panes) {
  if (!panes.some((p) => p.tab)) return panes;
  const out = [];
  const byName = new Map();
  for (const p of panes) {
    if (!p.tab) { out.push(p); continue; }
    const sheet = byName.get(p.tab);
    if (sheet) { sheet.rows += stackGroup(p); continue; }
    const fresh = { label: p.tab, rows: stackGroup(p) };
    byName.set(p.tab, fresh);
    out.push(fresh);
  }
  return out;
}

/**
 * 탭은 몇 장이 될지 스키마마다 다르므로 `:checked ~` 규칙을 그룹 수만큼 찍어 낸다.
 * nth-of-type 대신 자리별 클래스를 쓴다 — 조건부 그룹(showWhen)으로 장수가 줄어도
 * 입력과 패널이 같은 번호로 짝지어져 어긋나지 않는다.
 */
function layoutCss(ui) {
  if ((ui.layout ?? 'stack') !== 'tabs') return '';
  const n = (ui.groups || []).length; // 묶인 탭(v1.12.1)은 장이 그룹보다 적다 — 남는 규칙은 닿을 데가 없을 뿐
  let css = '';
  for (let i = 0; i < n; i++) {
    // 고른 탭의 색은 봇 CSS가 --sim-tab-on-bg / --sim-tab-on-line으로 덮는다 (v1.12.1) — 자리별 규칙을 손으로 안 찍게
    css += `.sim-tabin-${i}:checked ~ .sim-tabbar .sim-tab-${i}{opacity:1;background:var(--sim-tab-on-bg,rgba(128,128,128,.14));border-color:var(--sim-tab-on-line,rgba(128,128,128,.28))}\n`;
    css += `.sim-tabin-${i}:checked ~ .sim-panels .sim-panel-${i}{display:block}\n`;
  }
  return css;
}

/**
 * 다중 패널 템플릿 뼈대를 그 봇의 **실제 변수로 채워서** 뽑아낸다.
 * `layout` 옵션이 손 안 대고 쓰는 길이라면 이쪽은 뜯어고치려는 사람을 위한 출발점이다.
 * 빈 예제를 주면 결국 변수명을 하나하나 갈아 끼워야 하므로, 그 일을 여기서 대신 한다.
 *
 * 클래스는 `mp-`를 쓴다 — 기본 상태창 CSS(.sim-*)와 안 부딪혀야 마음대로 뜯어고칠 수 있다.
 * 임베드된 <style>은 저장될 때 .sim-status 아래로 자동 스코핑된다.
 */
function multiPanelTemplate(schema, kind = 'tabs') {
  const ui = schema?.statusUI || {};
  const varById = Object.fromEntries(
    [...(schema?.vars || []), ...(schema?.derived || []), ...exposedDefs(schema)].map((v) => [v.id, v]));

  let panes = (ui.groups || [])
    .filter((g) => (g.visibility ?? 'show') !== 'hidden')
    .map((g) => ({ label: g.label || '분류', ids: (g.items || []).map((it) => it.var).filter((id) => varById[id]) }))
    .filter((p) => p.ids.length);
  if (!panes.length) {
    // 그룹을 안 만들어 둔 봇 — 변수를 여섯 개씩 끊어 임시로 나눠 준다 (이름은 고쳐 쓰라고 남긴다)
    const ids = (schema?.vars || []).map((v) => v.id);
    for (let i = 0; i < ids.length; i += 6) panes.push({ label: `${Math.floor(i / 6) + 1}쪽`, ids: ids.slice(i, i + 6) });
  }
  if (!panes.length) panes = [{ label: '상태', ids: [] }];

  const rows = (ids) => ids.map((id) => {
    const d = varById[id];
    const val = d?.type === 'list' ? `{${id}:tags}` : `{${id}}`;
    return `    <div class="mp-row"><span class="mp-k">${esc(d?.label ?? id)}</span><span class="mp-v">${val}</span></div>`;
  }).join('\n') || '    <div class="mp-row"><span class="mp-k">(항목을 넣으세요)</span></div>';

  const base = `.mp-row{display:flex;justify-content:space-between;gap:10px;margin:3px 0}
.mp-k{opacity:.72}
.mp-v{font-variant-numeric:tabular-nums;font-weight:600}`;

  if (kind === 'accordion') {
    return `<style>
${base}
.mp-acc{margin-top:6px;border:1px solid rgba(128,128,128,.24);border-radius:8px;padding:5px 10px}
.mp-acc>summary{cursor:pointer;font-weight:600;opacity:.78;font-size:.9em}
</style>
${panes.map((p, i) => `<details class="mp-acc"${i === 0 ? ' open' : ''}>
  <summary>${esc(p.label)}</summary>
${rows(p.ids)}
</details>`).join('\n')}`;
  }

  if (kind === 'popover') {
    return `<style>
${base}
.mp-pops{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.mp-pop{position:relative;outline:none}
.mp-btn{display:inline-block;cursor:pointer;padding:3px 11px;border-radius:8px;
  border:1px solid rgba(128,128,128,.4);font-size:.88em;font-weight:600}
.mp-pop:focus-within .mp-btn{background:rgba(128,128,128,.18)}
/* 본문이 글 위로 뜨므로 배경과 글자색을 함께 정한다. Canvas/CanvasText는 시스템 색이라
   밝은 테마·어두운 테마를 스스로 따라간다 — 고정색을 쓰고 싶으면 여기만 바꾸면 된다. */
.mp-body{display:none;position:absolute;z-index:5;top:calc(100% + 5px);left:0;
  min-width:min(16em,72vw);max-width:min(24em,88vw);max-height:50vh;overflow:auto;
  padding:9px 11px;border:1px solid rgba(128,128,128,.4);border-radius:10px;
  background:Canvas;color:CanvasText;box-shadow:0 6px 22px rgba(0,0,0,.34)}
.mp-pop:focus-within .mp-body{display:block}
</style>
<div class="mp-pops">
${panes.map((p) => `  <div class="mp-pop" tabindex="0"><span class="mp-btn">${esc(p.label)}</span>
    <div class="mp-body">
${rows(p.ids)}
    </div>
  </div>`).join('\n')}
</div>`;
  }

  // tabs — 라디오가 탭바·패널과 형제여야 `:checked ~`가 닿는다.
  // ⚠ name·id에 {uid}가 반드시 들어가야 한다. 상태창은 메시지마다 그려지므로
  //   고정 id를 쓰면 최신 메시지의 탭을 눌렀는데 맨 위 메시지가 바뀐다.
  const rulesCss = panes.map((p, i) =>
    `.mp-in-${i}:checked ~ .mp-bar .mp-tab-${i}{opacity:1;background:rgba(128,128,128,.14);border-color:rgba(128,128,128,.28)}
.mp-in-${i}:checked ~ .mp-panels .mp-panel-${i}{display:block}`).join('\n');
  return `<style>
${base}
.mp-in{display:none}
.mp-bar{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 7px;border-bottom:1px solid rgba(128,128,128,.28)}
.mp-tab{cursor:pointer;padding:4px 11px;margin-bottom:-1px;border:1px solid transparent;border-bottom:none;
  border-radius:8px 8px 0 0;font-size:.88em;font-weight:600;opacity:.55}
.mp-panel{display:none}
${rulesCss}
</style>
<div class="mp-tabs">
${panes.map((p, i) => `  <input class="mp-in mp-in-${i}" type="radio" name="mp{uid}" id="mp{uid}-${i}"${i === 0 ? ' checked' : ''}>`).join('\n')}
  <div class="mp-bar">
${panes.map((p, i) => `    <label class="mp-tab mp-tab-${i}" for="mp{uid}-${i}">${esc(p.label)}</label>`).join('\n')}
  </div>
  <div class="mp-panels">
${panes.map((p, i) => `    <div class="mp-panel mp-panel-${i}">
${rows(p.ids)}
    </div>`).join('\n')}
  </div>
</div>`;
}

/**
 * 지금 그릴 템플릿 하나를 고른다.
 * `templates[]`에서 조건이 참인 첫 번째, 없으면 조건 없는 것, 그것도 없으면 `template`(구버전 필드).
 * 조건 평가가 터지면 그 항목만 건너뛴다 — 상태창이 통째로 사라지는 것보다 낫다.
 */
function pickTemplate(ui, lookup) {
  for (const t of (ui.templates || [])) {
    if (!t || !t.template) continue;
    if (!t.when) return t;
    try { if (truthy(evalSafe(t.when, lookup) ?? 0)) return t; } catch (e) { /* 다음 것으로 */ }
  }
  return ui.template ? { id: null, template: ui.template } : null;
}

/** 템플릿에서 <style> 블록을 분리 — AI 결과물 통짜 붙여넣기 지원 */
function extractTemplateParts(template) {
  let css = '';
  const html = String(template ?? '').replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (m, c) => {
    css += c + '\n';
    return '';
  });
  return { html, css };
}

/**
 * 게임 패널 대장(臺帳) 탭 렌더 (v0.89) — party.tabs[].template을 HTML로.
 * 상태창 템플릿과 같은 자리표시자({변수}·{목록:tags}·{commands}·{lastcheck})를 그대로 쓴다 —
 * 상태창에서 패널로 옮길 때 템플릿 조각을 복사만 하면 되게 하기 위해서다.
 * 다른 점 둘:
 *   {uid} → 'scg' 고정 — 패널은 메시지마다가 아니라 한 장뿐이라 구분자가 필요 없다.
 *   {choices} → 빈 문자열 — 갈림길 클릭은 메인 DOM 좌표 히트테스트 기계라 패널에선 안 눌린다.
 *     안 눌리는 버튼을 그리면 고장으로 보이므로 아예 안 그린다.
 * 임베드 <style>은 #sc-game 범위로 가둬 함께 돌려준다 (party.css와 같은 안전 규약).
 */
const panelSafe = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function renderPanelTemplate(schema, state, tpl) {
  const lookup = makeLookup(schema, state.vars);
  const lc = state.meta?.lastCheck;
  const extras = { commands: commandsHtml(schema), uid: 'scg',
    lastcheck: lc ? esc(`${lc.label}: ${lc.summary}`) : '', choices: '',
    scenario: scenarioChipHtml(schema, state.vars),
    secrets: secretChipHtml(schema, state.vars, esc), // {secrets} = 비밀 자물쇠 칩 (v1.10.0, 없으면 빈 문자열)
    fight: fightChipHtml(state.vars, esc) };
  const parts = extractTemplateParts(tpl);
  const styleTag = parts.css.trim() ? `<style>${scopeCss(parts.css, '#sc-game')}</style>` : '';
  // 값은 전부 이스케이프 (v1.14.8) — 게임 패널은 플러그인 iframe이라 DOMPurify가 없다. 전엔 quoteSafe(큰따옴표만)라 보조가 text·목록에
  // 쓴 값이 날것으로 꽂혔다(점검 영역 8 F1 — 서사 주입으로 보조가 <img onerror>를 쓰게 하면 플러그인 권한이 넘어간다). 템플릿 HTML 자체는 제작자 신뢰
  return styleTag + renderTemplate(parts.html, lookup, extras, panelSafe, dueClock(schema, state));
}

function evalSafe(src, lookup) {
  try { return evaluate(src, lookup, null); } catch { return undefined; }
}
function numOr(v, d) { const n = Number(v); return isFinite(n) ? n : d; }
function fmtNum(n) {
  return Number.isInteger(n) ? n.toLocaleString('en-US') : (Math.round(n * 100) / 100).toLocaleString('en-US');
}

module.exports = { hasCssSlot, addCssSlot, dropCssSlot, fillCssSlot, splitCustom, onceStyles, onceSaving, renderStatusHtml, renderPanelTemplate, actionGlyph, scopeCss, buildStatusCss, statusCssParts, extractTemplateParts,
  pickTemplate,
  layoutGroups, layoutCss, multiPanelTemplate, askHtml, decodeHitClass, openToken, scenarioChipHtml, BASE_CSS, THEMES };
