const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.9.28 — 검증 리포트의 "어느 탭 문제인가" 이름표 회귀.
// 계기: 커뮤니티 UI 기여본이 오류 경로(`$.questBoard[0].when`)를 접기 뒤로 숨기고 대신
// "○○에서 확인이 필요해요"를 앞세웠는데, 이름표가 $.setup·$.liveChoices·$.suggest·$.promptState를
// 놓쳐 그 넷은 "작업본에서 확인이 필요해요"로 뭉개졌다 — 경로까지 숨긴 마당이라 갈 곳을 알 수가 없다.
// 여기서 못 박는 것:
//   · validate가 내는 경로 접두는 **전부** 이름이 있어야 한다 (새 기능이 생기면 여기서 걸린다)
//   · 그 이름은 3층 탭 이름(TABS)이거나 허용된 예외여야 한다 — 없는 탭 이름을 대면 유저가 헤맨다
//   · guidedWorldMode가 보증 문구와 💬 링크를 지우지 않았는가 (이식 때 빠졌던 둘)
//   · 새 CSS가 쓰는 변수가 팔레트에 정의돼 있는가 (기여본이 정의 없이 쓰던 둘)
const fs = require('fs');
const editorSrc = fs.readFileSync(__P('../core/editor.js'), 'utf8');
const validateSrc = fs.readFileSync(__P('../core/validate.js'), 'utf8');
const bundle = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);

// ── 절 → 탭 표(SPOTS)만 떠낸다 ── 이름표와 [이 위치로 이동]이 같이 본다 (v1.59.0 — 전엔 세 곳이 따로 적었다)
const seg = editorSrc.slice(editorSrc.indexOf('const SPOTS = ['));
const body = seg.slice(0, seg.indexOf('\n  ];'));
const spots = [...body.matchAll(/\['([\w.]+)', '(\w+)'/g)].map((m) => [m[1], m[2]]);
ck('SPOTS 표 추출', spots.length >= 25 && spots[0][0] === 'vars', `${spots.length}줄`);

// 이름표가 붙은 경로 접두
const labeled = new Set(spots.map(([k]) => k));
ck('이름표가 붙은 경로 10종 이상', labeled.size >= 10, `${labeled.size}종`);

// validate가 실제로 내는 경로 접두 — 절마다 제 모듈이 검사하기도 한다(sheet.js · sample.js …)
const emitted = new Set();
const emitSrc = validateSrc + fs.readdirSync(__P('../core')).filter((f) => !['editor.js', 'templates.js', 'validate.js'].includes(f)).map((f) => fs.readFileSync(__P('../core', f), 'utf8')).join('\n');
for (const m of emitSrc.matchAll(/['"`]\$\.(\w+)/g)) emitted.add(m[1]);
ck('검증이 내는 경로 접두 추출', emitted.size >= 15, `${emitted.size}종`);

// 이름표가 필요 없는 것 — 탭이 없거나(스키마 머리·내부 토글) 유저가 고칠 칸이 아닌 것
const NO_TAB = new Set(['simcore', 'meta', 'rerollStableRng']);

{
  const missing = [...emitted].filter((k) => !labeled.has(k) && !NO_TAB.has(k));
  ck('★ 검증이 내는 경로에 이름 없는 것이 없다 (있으면 "작업본"으로 뭉개진다)',
    missing.length === 0, missing.join(', '));
}

// ── 이름표가 실제 탭 이름인가 ──
{
  const tabs = new Set(), nameOf = { assets: '에셋 팩' };
  const tabSeg = editorSrc.slice(editorSrc.indexOf('const TABS = ['));
  for (const m of tabSeg.slice(0, tabSeg.indexOf('];')).matchAll(/'([a-zA-Z]+)', '([^']+)'/g)) { tabs.add(m[2]); nameOf[m[1]] = m[2]; }
  ck('3층 탭 이름 목록 추출 (25개 — v1.10.0 [비밀]·v1.12.0 [무대 뒤]·v1.23.0 [지도]·v1.27.0 [시트]·v1.63.0 [업적]·v1.64.0 [결과창]·v1.67.0 [관계]·v1.74.0 [신문]·v1.79.0 [놀이판] 포함)', tabs.size === 25, `${tabs.size}개: ${[...tabs].join(',')}`);
  // 탭이 아닌 층(에셋 팩)은 예외
  const FLOOR = new Set(['에셋 팩']);
  const names = spots.map(([, t]) => nameOf[t] ?? `(없는 탭 ${t})`);
  const bad = names.filter((n) => !tabs.has(n) && !FLOOR.has(n));
  ck('★ 모든 이름표가 실제 탭(또는 층) 이름이다', bad.length === 0, bad.join(', '));
  // 이식 때 실제로 틀렸던 것들 — 탭은 달력/시간이 따로인데 "시간·달력"으로, 보드는 "커뮤니티 보드"로 불렀다
  const at = Object.fromEntries(spots.map(([k, t]) => [k, nameOf[t]]));
  ck('달력·시간을 뭉뚱그리지 않는다', at.calendar === '달력' && at.schedule === '달력' && at.time === '시간', JSON.stringify([at.calendar, at.schedule, at.time]));
  ck('보드는 탭 이름 그대로', at.board === '보드', at.board);
}

// ── 이식 때 빠졌던 둘이 살아 있는가 ──
{
  ck('★ 직결 생성 안내에 "없는 이름은 지어내지 못한다" 보증이 있다',
    /guidedWorldMode[\s\S]{0,400}이미 있는 변수 목록이 함께 나가서 없는 이름은 지어내지 못해요/.test(editorSrc), '');
  ck('★ 💬 어시스턴트로 가는 jumpRow가 guidedWorldMode에서도 붙는다',
    !/if \(!guidedWorldMode\) exportBox\.appendChild\(jumpRow/.test(editorSrc)
    && /exportBox\.appendChild\(jumpRow/.test(editorSrc), '');
}

// ── 접이식 창구에 "눌러서 펼치기" 힌트 (실기 제보 v1.9.28) ──
// "접이식은 좋은데 숨겨져 있으면 모를 수도 있으니 힌트는 필요하겠다" — 꺾쇠(⌄)만으론 약했다.
// 글자는 DOM이 아니라 CSS ::after가 넣는다 (다시 그리지 않고 펼침/접힘에 따라 뒤집히려면 그 방법뿐).
{
  ck('★ 접이식에 "눌러서 펼치기" 힌트',
    /\.sce-ai-fold-hint::after \{ content:'눌러서 펼치기'; \}/.test(editorSrc), '');
  ck('★ 펼치면 "접기"로 뒤집힌다 (details 전체를 받아 새 창구도 저절로)',
    /details\[open\] > summary \.sce-ai-fold-hint::after \{ content:'접기'; \}/.test(editorSrc), '');
  ck('중첩된 "외부 AI로 만들기"는 가운뎃점으로 가른다 (옆에 다른 말이 이미 있다)',
    /sce-tab-ai-world-fallback > summary \.sce-ai-fold-hint::after \{ content:'· 눌러서 펼치기'; \}/.test(editorSrc), '');

  // ★ AI 창구 접이식 **전부**에 붙어야 한다 — 몇 곳만 붙으면 "힌트 있는 줄 알았는데 여긴 없네"가
  //   되어 안 다느니만 못하다 (실기에서 [새 시작] 탭 창구가 빠진 게 이렇게 드러났다).
  const aiFolds = [...editorSrc.matchAll(/h\('details', \{ class: '(sce-[a-z-]*(?:-ai|-ai-tools|-fallback)[a-z-]*)'/g)]
    .map((m) => m[1]).filter((c) => !c.includes('advanced'));
  const uniq = [...new Set(aiFolds)];
  ck('AI 창구 접이식 목록 추출', uniq.length >= 10, `${aiFolds.length}곳 / ${uniq.length}종`);
  const hints = (editorSrc.match(/class: 'sce-ai-fold-hint'/g) ?? []).length;
  ck('★ AI 창구 수만큼 힌트가 붙어 있다 (하나라도 빠지면 그 탭만 조용히 안 보인다)',
    hints >= aiFolds.length, `창구 ${aiFolds.length}곳 / 힌트 ${hints}곳`);
  ck('힌트는 꺾쇠와 한 묶음으로 오른쪽에 (space-between이 흩뜨리지 않게)',
    /\.sce-ai-fold-more \{ display:flex; flex:none;/.test(editorSrc), '');
  // ⚠ 꺾쇠는 [open]에 180° 회전한다 — 힌트를 그 **안**에 넣으면 글자가 뒤집힌다
  ck('★ 힌트가 회전하는 꺾쇠 안에 들어가지 않았다',
    !/chevron'[^}]*\}, *h\('span', \{ class: 'sce-ai-fold-hint'/.test(editorSrc), '');
}

// ── 편집기 글자엔 마크다운이 안 통한다 (실기 스샷 v1.9.28) ──
// "**이미 정의된 변수 목록이 함께 나가서**"가 별표째 화면에 나왔다. 편집기는 마크다운을 안 거치므로
// 강조는 <b> 요소로 하거나 별표를 뗀다. 프롬프트 문자열(build*Prompt 등)의 마크다운은 정상이다
// — 그건 AI에게 가는 글이라 오히려 있어야 한다. 그래서 **UI를 그리는 함수 안**만 본다.
{
  const lines = editorSrc.split('\n');
  const uiStar = [];
  let fn = '';
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s{0,2}(?:async )?function ([A-Za-z_][\w]*)\s*\(/);
    if (m) fn = m[1];
    if (!/^\s*\/\//.test(lines[i]) && /'[^']*\*\*[^']*'/.test(lines[i])
      && /^(tab|render|build.*(?:Box|Row|Pane|Card|UI)$)/.test(fn)) uiStar.push(`${i + 1}:${fn}`);
  }
  ck('★ UI를 그리는 함수의 글자에 리터럴 ** 가 없다', uiStar.length === 0, uiStar.join(', '));
  ck('강조는 <b>로 남아 있다', /h\('b', \{\}, '고친 것만'\)/.test(editorSrc), '');
}

// ── 검증 리포트 성공 카드 줄바꿈 (실기 스샷 v1.9.28) ──
// "설정 확인 완료확인할 내용 1개가 있지만…"으로 붙어 나왔다 — 오류·경고 카드(sce-validation-copy)는
// strong·span 둘 다 display:block인데 성공 카드만 빠져 있었다.
{
  const okStrong = /\.sce-validation-ok strong \{ display:block;/.test(editorSrc);
  const okSpan = /\.sce-validation-ok span \{ display:block;/.test(editorSrc);
  ck('★ 성공 카드 제목·설명이 각자 줄을 쓴다', okStrong && okSpan, `strong=${okStrong} span=${okSpan}`);
}

// ── 새 CSS가 쓰는 변수가 정의돼 있는가 (var()가 무효면 감싼 color-mix까지 죽는다) ──
{
  // 폴백 있는 var(--x, 기본값)은 정의가 없어도 산다 — 폴백 없는 것만 본다
  const used = new Set();
  for (const m of editorSrc.matchAll(/var\(--(sce-[a-z-]+)\)/g)) used.add(m[1]);
  const undef = [...used].filter((v) => !new RegExp(`--${v}\\s*:`).test(editorSrc));
  ck('★ 폴백 없이 쓰는 --sce-* 변수가 전부 정의돼 있다 (무효 var는 선언째 죽인다)',
    undef.length === 0, undef.join(', '));
  for (const v of ['sce-warning-bg', 'sce-success-bg', 'sce-danger-bg']) {
    ck(`팔레트에 --${v}`, new RegExp(`--${v}\\s*:`).test(editorSrc), '');
  }
}

// ── 번들에도 실려 있는가 (build.js CORE 누락 방지) ──
{
  ck('번들에 areaLabel 실림', bundle.includes('const areaLabel = (path)'), '');
  ck('번들에 새 섹션 UI 실림', bundle.includes('sce-board-section') && bundle.includes('sce-tab-ai-world'), '');
  ck('번들에 검증 리포트 카드 실림', bundle.includes('sce-validation-issue'), '');
  // 기여본 머리에 "runtime logic is unchanged"가 붙어 있었는데 사실이 아니었다(네 함수가 다시 쓰였다).
  // 그 줄이 번들에 따라 들어오면 다음 사람이 디프를 건너뛴다 — 안 실렸는지 본다.
  // (체인지로그가 그 문구를 인용하므로 문장이 아니라 **머리 주석 형태**로 찾는다)
  ck('⚠ 기여본 머리의 잘못된 주석 줄은 안 실렸다',
    !bundle.includes('// Local compatibility rebuild'), '');
}

let p = 0, f = 0;
for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
