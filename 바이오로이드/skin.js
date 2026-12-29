'use strict';
// 바이오로이드 타이쿤 화면 꾸미기 — 사파이어 + 검은 에나멜. 색은 C만 고친다. 시안: 시안/태블릿-시안.html
// 처음엔 흰 에나멜이었다. 유저 브라우저의 자동 다크 모드가 흰색을 검게 뒤집어 보여 왔고, 유저가 둘을 보고 검은 쪽을 골랐다 (2026-12-23 "검은색이 더 괜찮은거같긴해").
//   그래서 그 모드가 만든 색을 재서 그대로 옮겼다. DARK = "이 화면은 이미 어둡다" — 그 모드가 다시 손대지 않아 누구에게나 같은 색으로 보인다. 흰 바탕을 새로 쓰지 말 것.
// 셋이 같은 색을 쓴다: 대화창 틀(vn.css) · 상태창(statusUI.customCSS) · 팝업 태블릿(party.css — 엔진의 --sct-* 변수)
// 리수 메시지 CSS 규칙: 한 줄짜리 규칙만, 중첩 없음. 그림 파일은 안 쓴다.
const C = {
  case: 'linear-gradient(160deg,#121212,#242a32 30%,#303c4e 75%,#a9bbdb)', rim: '#7f97c4', caseInk: '#b6c9ff',
  screen: 'linear-gradient(180deg,#10234f,#0b1939)', bar: '#0a1531', card: '#152a5c', line: '#2c4988', ink: '#f3f6ff', dim: '#a3b6dd', ice: '#9cc2ff',
  say: '#c993ff', tell: '#dfdfdf', think: '#8ab4f8', act: '#f09862', aside: '#87d88d', head: '#e5b380',   // 대사창의 글 — 대사 · 지문 · 생각(기울임) · 강조 · 작은따옴표 · 제목
  btn: 'linear-gradient(#121212,#263244)', btnInk: '#e9eeff', btnLine: '#55637e', edge: '#45484d', blue: 'linear-gradient(#5c93ff,#2458cc)', ok: '#8fdcd2', warn: '#ffdf9e', bad: '#ff9aa8', badCard: '#33204a',
};
//   ⚠ 이걸 단 상자 안의 글자색은 다 여기서 정한다. 테마가 라이트 모드용 어두운 색을 주면 전에는 브라우저가 밝게 뒤집어 줬지만, 이제는 어두운 바탕에 어두운 글이 된다 (유저 실기 2026-12-23).
const DARK = 'color-scheme:only dark';   // only가 있어야 듣는다
const GEM = 'content:"";position:absolute;width:13px;height:13px;transform:rotate(45deg);background:linear-gradient(135deg,#a9ccff,#2a62d8 45%,#0f2f86);box-shadow:0 0 0 2px #1e2126,0 0 10px rgba(79,134,247,.65);z-index:2;pointer-events:none';

// 눌러서 켜 둔 단추 — 고른 칸의 램프와 같은 호박색 (유저 2026-12-24: 눌렀으면 색이 바뀌어 알려 줄 것)
const ON = `background:#2b2413;border-color:${C.warn};color:${C.warn};box-shadow:0 0 12px rgba(255,217,138,.3)`;

const HOME_COLS = 5, HOME_ROWS = 5;   // 태블릿 홈 — 넓은 화면에서 한 줄에 몇 개, 스크롤 없이 몇 줄 (크롬에서 잰 값. 아래 TABLET의 홈 줄)

const TABLET = [
  `.sct{${DARK};--sct-case:${C.case};--sct-rim:${C.rim};--sct-case-ink:${C.caseInk};--sct-screen:${C.screen};--sct-bar:${C.bar};--sct-card:${C.card};--sct-line:${C.line};--sct-ink:${C.ink};--sct-dim:${C.dim};--sct-accent:${C.ice};--sct-btn:${C.blue};--sct-btn-ink:#fff;--sct-chip:#1d3874;--sct-tile:linear-gradient(160deg,#121212,#283445);--sct-ok:${C.ok};--sct-warn:${C.warn};--sct-bad:${C.bad};--sct-bad-card:${C.badCard}}`,
  `.sct::before{${GEM};left:50%;top:-6px;margin-left:-6px}`,
  `.sct::after{${GEM};left:50%;bottom:-6px;margin-left:-6px}`,
  `.sct-right.sct-led{color:${C.warn}}`, `.sct-hd h2.sct-led{color:${C.ice}}`,
  // 홈의 앱 — 넓은 화면에서는 한 줄에 다섯(엔진 기본은 넷). 앱이 스물다섯이 되자 일곱 줄이 되어 홈을 굴려야 했다 (유저 2026-12-29).
  //   다섯 줄까지가 1920×950에서 스크롤 없이 들어온다 — HOME_COLS × HOME_ROWS를 넘기면 자체 시험이 알린다. 1200px보다 좁으면 칸이 좁아 아래 글이 세 줄로 접히니 넷 그대로
  `@media (min-width:1200px){.sct .sct-apps{grid-template-columns:repeat(${HOME_COLS},minmax(0,1fr))}}`,
  // 판 · 표 · 눈금은 엔진의 전광판 조각(core/tablet.js sct-bd …)을 쓴다. 여기는 이 봇만의 것
  '@media (max-width:640px){.sct .bt-price{--c:minmax(0,1.5fr) repeat(4,minmax(0,1fr))!important}}',
  // 🧬 배양조 — 점 하나가 하룻밤, 넘치는 점은 숨긴다
  '.sct .sct-view[data-sct-view="mail"] .sct-grid{grid-template-columns:repeat(4,minmax(0,1fr))}', '@media (max-width:900px){.sct .sct-view[data-sct-view="mail"] .sct-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}',   // 상점 — 일곱 가지가 네 칸 · 세 칸으로
  // 🌱 밭·목장 — 우리는 밭 아래 새 줄부터. 아직 안 열린 칸은 단추 없이 점선 테두리로
  '.sct .sct-view[data-sct-view="field"] .sct-card:has([data-sct-pick^="pen_1|"]){grid-column-start:1}', '.sct .sct-view[data-sct-view="field"] .sct-card:has(.sct-chip[disabled]){border-style:dashed;opacity:.75}', '.sct .sct-view[data-sct-view="field"] .sct-card:has(.sct-chip[disabled]) .sct-chips{display:none}',
  // 🧀 가공실 — 유리통에 재운 만큼 차오른다. 물빛은 물건마다
  '.sct .ct-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:4px 0 14px}',
  `.sct .ct-vat{display:flex;gap:16px;align-items:center;padding:14px 16px;border:1px solid ${C.line};border-radius:12px;background:#060d20;box-shadow:inset 0 0 22px rgba(80,130,255,.13)}`, '.sct .ct-vat.ct-off{border-style:dashed;opacity:.55}',
  '.sct .ct-jar{position:relative;flex:0 0 74px;height:104px;border:2px solid #7f9fd8;border-top-width:7px;border-radius:9px 9px 20px 20px;background:linear-gradient(90deg,rgba(255,255,255,.10),rgba(255,255,255,.02) 30%,rgba(255,255,255,0) 70%,rgba(255,255,255,.08));overflow:hidden}',
  '.sct .ct-jar i{position:absolute;left:0;right:0;bottom:0;border-top:2px solid rgba(255,255,255,.55);background:radial-gradient(circle at 26% 82%,rgba(255,255,255,.55) 0 2px,transparent 3px),radial-gradient(circle at 68% 58%,rgba(255,255,255,.45) 0 3px,transparent 4px),radial-gradient(circle at 45% 28%,rgba(255,255,255,.4) 0 2px,transparent 3px),var(--ct,#3b62b8);transition:height .6s}', '.sct .ct-jar i[style*="height:0%"]{border:0}',
  '.sct .ct-busy .ct-jar i{animation:ct-bub 3.2s ease-in-out infinite}', '@keyframes ct-bub{50%{background-position:3px -7px,-4px -10px,3px -6px,0 0}}', '@media (prefers-reduced-motion:reduce){.sct .ct-busy .ct-jar i{animation:none}}',
  '.sct .ct-jar b{position:absolute;inset:0;display:grid;place-items:center;font-size:30px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}',
  `.sct .ct-vat>div:last-child{display:flex;flex-direction:column;gap:3px;min-width:0}.sct .ct-vat small{color:${C.dim}}.sct .ct-vat strong{font-size:18px;color:${C.ice}}.sct .ct-vat span{color:${C.ink}}.sct .ct-vat em{font-style:normal;font-weight:700;color:${C.warn}}`,
  ...Object.entries({ cheese: '#d9a520', butter: '#e8c65a', hcookie: '#b9772f', hbread: '#cf8b3e', brandy: '#8b2c3c', whisky: '#b05f16', soda: '#58b4ea', juice: '#e8743b', charcoal: '#4d4f5c', rocket: '#3fae9f' }).map(([k, c]) => `.sct .ct-jar .ct-${k}{--ct:${c}}`),
  '.sct .sct-view[data-sct-view="craft"] .sct-board{grid-template-columns:repeat(3,minmax(0,1fr))}', '@media (min-width:900px){.sct .sct-view[data-sct-view="craft"] .sct-picks{grid-template-columns:repeat(5,minmax(0,1fr))}}',
  '@media (max-width:640px){.sct .ct-row{gap:6px}.sct .ct-vat{flex-direction:column;gap:8px;padding:10px 6px;text-align:center}.sct .ct-jar{flex-basis:auto;width:58px;height:84px}.sct .ct-vat strong{font-size:15px}}',
  // 🪐 행성 시장 — 별 지도. 행성을 두른 고리가 점유율이다(한 바퀴 = 60%). 그 아래 지역마다 한 장
  `.sct .pm{position:relative;height:250px;margin:0 0 12px;border:1px solid ${C.line};border-radius:14px;overflow:hidden;background:radial-gradient(circle at 18% 24%,rgba(255,255,255,.95) 0 1px,transparent 1.6px) 0 0/97px 83px,radial-gradient(circle at 70% 62%,rgba(255,255,255,.7) 0 1px,transparent 1.5px) 0 0/61px 71px,radial-gradient(circle at 44% 81%,rgba(255,255,255,.55) 0 1.4px,transparent 2px) 0 0/173px 139px,radial-gradient(ellipse at 32% 30%,rgba(120,88,214,.38),transparent 46%),radial-gradient(ellipse at 78% 74%,rgba(40,140,160,.34),transparent 48%),#050a1c}`,
  '.sct .pm-n{position:absolute;transform:translate(-50%,-36px);width:136px;display:flex;flex-direction:column;align-items:center;gap:2px;text-align:center}',
  `.sct .pm-n u{display:grid;place-items:center;width:72px;height:72px;border-radius:50%;text-decoration:none;background:conic-gradient(#e0a93f calc(var(--v)*1%),#22366a 0)}`,
  '.sct .pm-n i{width:58px;height:58px;border-radius:50%;box-shadow:inset -9px -9px 16px rgba(0,0,0,.55),0 0 0 3px #050a1c}',
  `.sct .pm-n b{white-space:nowrap;word-break:keep-all;text-shadow:0 0 6px #050a1c,0 0 3px #050a1c}`, `.sct .pm-n small{color:${C.warn};font-weight:700}`,
  '.sct .pm-focus u{box-shadow:0 0 18px rgba(255,217,138,.75)}', `.sct .pm-off{opacity:.45}.sct .pm-off small{color:${C.dim}}`,
  ...Object.entries({ veldra: '#c3d277,#6fa84a 55%,#2f5b34', ring: '#d8c5a2,#b39c76 55%,#6f5d42', torva: '#f0a184,#a9452f 55%,#58211a', linea: '#8fe6dc,#3fb8c4 55%,#17637f', core: '#e6c766,#b98a3a 45%,#3b3f74' }).map(([k, c]) => `.sct .pm-${k} i{background:radial-gradient(circle at 34% 30%,${c})}`),
  '.sct .pm-ring u{position:relative}.sct .pm-ring u::after{content:"";position:absolute;left:-12px;right:-12px;top:30px;height:12px;border:3px solid rgba(236,220,188,.8);border-radius:50%;transform:rotate(-14deg)}',
  '.sct .pm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px}', '.sct .pm-lock{opacity:.55}.sct .pm-hide{display:none}',
  '.sct .pm-bar{display:flex;height:12px;margin:8px 0;border-radius:4px;overflow:hidden;background:#3a4a72}', `.sct .pm-bar .pm-us{background:#e0a93f}.sct .pm-bar .pm-co{background:#a04e6c}`,
  // 🎫 여행 수첩 — 도장 다섯. 다녀온 곳만 도장이 찍힌다
  '.sct .vy-book{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}', `.sct .vy-s{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px;border:1px dashed ${C.line};border-radius:12px;text-align:center}`,
  '.sct .vy-s i{display:grid;place-items:center;width:58px;height:58px;border-radius:50%;border:2px dashed #3a5590;font-style:normal;font-size:26px;filter:grayscale(1);opacity:.45}', `.sct .vy-s b{color:${C.ink};font-size:13.5px;line-height:1.3;word-break:keep-all}`, `.sct .vy-s small{color:${C.dim};line-height:1.35;word-break:keep-all}`,
  `.sct .vy-on{border-style:solid;background:#0c1734}.sct .vy-on i{filter:none;opacity:1;border:3px double ${C.warn};box-shadow:0 0 14px rgba(255,217,138,.3);transform:rotate(-8deg)}.sct .vy-on small{color:${C.warn}}`, '.sct .vy-off{opacity:.55}',
  // 축제 줄 — 다녀오면 색이 들어오고, 간판을 걸었던 축제를 다녀오면 금빛, 지금 열려 있으면 테두리가 밝다
  `.sct .vy-f{align-self:stretch;margin-top:auto;padding:7px 6px;border:1px dashed ${C.line};border-radius:9px;font-style:normal}.sct .vy-f b{display:block;color:${C.dim};font-size:12.5px}.sct .vy-f small{font-size:11.5px}.sct .vy-seen{border-style:solid;background:#13204a}.sct .vy-seen b{color:${C.ink}}`,
  `.sct .vy-gold{border-color:${C.warn};background:linear-gradient(160deg,#3a2c10,#171d3c)}.sct .vy-gold b{color:${C.warn}}.sct .vy-live{border:1px solid #ffb35c;box-shadow:0 0 12px rgba(255,179,92,.28)}.sct .vy-live b,.sct .vy-live small{color:#ffcf96}`,
  '@media (max-width:640px){.sct .vy-book{grid-template-columns:minmax(0,1fr);gap:6px}.sct .vy-s{display:grid;grid-template-columns:44px minmax(0,1fr);grid-template-rows:auto auto;gap:0 10px;align-items:center;padding:7px 10px;text-align:left}.sct .vy-s i{grid-row:1 / 3;width:40px;height:40px;font-size:19px}.sct .vy-f{grid-column:1 / 3;margin-top:6px;padding:5px 9px;display:flex;flex-wrap:wrap;gap:0 8px;align-items:baseline}}',
  '@media (max-width:640px){.sct .pm{height:230px}.sct .pm-n{width:78px;transform:translate(-50%,-26px)}.sct .pm-n u{width:50px;height:50px}.sct .pm-n i{width:40px;height:40px}.sct .pm-n b{white-space:normal;font-size:11px;line-height:1.2}.sct .pm-ring u::after{left:-9px;right:-9px;top:20px;height:9px}}',
  '.sct .cs-hide{display:none}', '.sct .sct-view[data-sct-view="cast"] .sct-grid{order:2;margin-top:4px}',   // 방송 앱 — 방송 중에는 구독자 판을 접는다 · 보러 가는 단추를 고르는 칸(식구가 늘수록 길다) 위로
  '.sct .sk-off{display:none}',   // 숙련도 앱 — 아직 없는 식구의 판
  '.sct .bt-dots{flex-wrap:wrap;margin:12px 0 4px}', '.sct .bt-dots i.bt-none{display:none}', '.sct .bt-dots:not(:has(i:not(.bt-none))){display:none}', '.sct-bd .sct-dots~.sct-stats{margin-top:12px}', '.sct .sct-stat:has(small:empty){display:none}',
  // 🌤️ 일기예보 — 이레를 한 줄에, 더운 날은 붉게 추운 날은 푸르게
  '.sct .wx-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}',
  `.sct .wx-day{display:flex;flex-direction:column;align-items:center;gap:5px;padding:11px 2px 9px;border:1px solid ${C.line};border-bottom:3px solid ${C.line};border-radius:10px;background:#060d20;box-shadow:inset 0 0 22px rgba(80,130,255,.13);text-align:center;color:${C.ice}}`,
  '.sct .wx-day i{font-style:normal;font-size:26px;line-height:1.2}', '.sct .wx-day strong{font-size:18px;font-variant-numeric:tabular-nums}', `.sct .wx-day b,.sct .wx-day small{color:${C.dim};font-weight:600}`,
  '.sct .wx-day.wx-hot{color:#ff8d7d;background:#1f0b14;border-color:#7a3040;border-bottom-color:#ff7a6b}', '.sct .wx-day.wx-warm{color:#ffb25e;border-bottom-color:#ffb25e}', '.sct .wx-day.wx-mild{color:#8fdcd2}', '.sct .wx-day.wx-cool{border-bottom-color:#8fc4ff}', '.sct .wx-day.wx-cold{color:#d8efff;background:#0a1f3f;border-color:#2f6099;border-bottom-color:#d8efff}', '.sct .wx-day.wx-past{opacity:.4}',
  // 철 · 큰 날씨의 띠 (weather.js) — 다가오는 것은 테두리만, 지금인 것은 바탕까지
  `.sct .wx-band{padding:10px 14px;border:1px solid #4a7fd6;border-left:5px solid ${C.warn};border-radius:10px;background:#0c1c42;color:${C.ice}}`, `.sct .wx-band b{color:${C.warn};font-size:17px}`, '.sct .wx-band p{margin:4px 0 0}', '.sct .wx-band.wx-soon{background:transparent;border-left-color:#4a7fd6}', '.sct .wx-band.wx-none{display:none}',
  '.sct .wx-n-hot{color:#ff8d7d}', '.sct .wx-n-warm{color:#ffb25e}', '.sct .wx-n-cold{color:#d8efff}', '.sct .wx-t{--c:120px 110px minmax(0,1fr)}',
  '@media (max-width:640px){.sct .wx-week{gap:3px}.sct .wx-day i{font-size:20px}.sct .wx-day strong{font-size:14px}.sct .wx-day small{font-size:11px}.sct .wx-t{--c:62px 74px minmax(0,1fr)}}',
].join('\n');

// 상태창 — 작은 태블릿. 제목 줄이 기기 이름표, 탭과 본문이 화면
const STATUS = [
  `.sim-status{${DARK};position:relative;display:flex;flex-direction:column;padding:8px 12px 12px;border:0;border-radius:18px;background:${C.case};box-shadow:inset 0 0 0 1px #121212,0 0 0 1px ${C.rim},0 10px 26px rgba(0,0,0,.45);color:${C.ink}}`,
  `.sim-status details>summary{color:${C.caseInk};opacity:1;font-size:.86em;padding:0 6px 6px}`,
  `.sim-tabs{border-radius:11px;overflow:hidden;background:${C.screen};box-shadow:inset 0 0 0 1px #3c63b5}`,
  `.sim-tabbar{flex-wrap:wrap;gap:0;margin:0;background:${C.bar};border-bottom:1px solid ${C.line};scrollbar-width:none;--sim-tab-on-bg:${C.card};--sim-tab-on-line:transparent}`,
  // 여백은 좁게 — 자리가 남으면 flex가 고르게 벌린다. 사람이 여섯이면 탭이 열하나라 모자라면 둘째 줄로 내린다(한 줄로 밀면 끝 탭이 가려 있는 줄도 모른다)
  `.sim-tab{flex:1 0 auto;text-align:center;margin:0;padding:8px 5px;border:0;border-radius:0;color:${C.dim};opacity:1;font-weight:600}`,
  `.sim-panels{padding:10px 16px 14px;color:${C.ink}}`,
  `.sim-row{margin:0;padding:5px 0;border-bottom:1px solid #223b73}`,
  '.sim-row:last-child{border-bottom:0}',
  `.sim-label{opacity:1;color:${C.dim}}`,
  '.sim-value,.sim-badge{margin-left:auto;text-align:right}',
  '.sim-badge{background:none;padding:0;font-size:1em}',
  '.sim-bar{height:9px;border-radius:3px;background:#081229}',
  `.sim-bar-fill{border-radius:3px;background:${C.ice}}`,
  // 고르는 사건 — 화면 아래에 뜬 알림 한 장. 줄마다 단추
  `.sim-choices{margin-top:8px;padding:10px 12px;border:1px solid ${C.warn};border-radius:11px;background:${C.card};color:${C.ink}}`,
  '.sim-choices-desc{opacity:1;font-size:.9em;margin-bottom:8px}', `.sim-choices-hint{opacity:1;color:${C.dim}}`,
  `.sim-choice{margin:5px 0;padding:7px 12px;border-radius:8px;border:1px solid ${C.btnLine};background:${C.btn};color:${C.btnInk};font-weight:600}`,
  `.sim-choice.sim-locked{opacity:1;background:${C.bar};border-color:${C.line};color:${C.dim};font-weight:400}`,
  // 변화 알림 — 태블릿을 밀어내지 않게 아래에 작은 알약으로
  '.sim-cards{order:2;flex-direction:row;flex-wrap:wrap;gap:5px;margin:9px 2px 0}',
  '.sim-card{padding:2px 11px;border-width:1px;border-radius:12px;font-size:.82em}', '.sim-card-now{display:none}',
  `.sim-card{background:${C.card};border-color:${C.line};border-left-color:${C.ice};color:${C.ink}}`,
  `.sim-card.good{border-left-color:${C.ok}}`, `.sim-card.bad{border-left-color:${C.bad}}`,
  `.sim-card .d-up{color:${C.ok}}`, `.sim-card .d-down{color:${C.bad}}`,
  `.sim-log{opacity:1;margin-top:8px;padding:6px 12px;border-radius:9px;background:${C.screen};color:${C.dim}}`,
  `.sim-status details.sim-log>summary{color:${C.dim};padding:0}`,
  `.sim-log-diff.plus{color:${C.ok}}`, `.sim-log-diff.minus{color:${C.bad}}`,
  `.sim-actions{justify-content:center;padding:2px 4px 0;color:${C.caseInk}}`,
  `.sim-action{background:${C.blue};border-color:#1d469f;color:#fff;padding:7px 22px;border-radius:10px;font-weight:600}`,
  `.sim-action.sim-armed{${ON}}`,
].join('\n');

// 지도 — 노선도(core/route.js). 줄 색은 village.js
const MAP = [
  `.scm-frame{border:1px solid ${C.line};border-radius:12px;box-shadow:inset 0 0 0 1px #3c63b5}`,
  `.scm-sbtn{border-color:${C.line};background:#0c1734;color:${C.ink};padding:9px 24px;border-radius:9px;font-size:15.5px}`, `.scm-sbtn.scm-on{background:#2b2413;border-color:${C.warn};color:${C.warn};box-shadow:0 0 12px rgba(255,217,138,.22)}`,
  `.scm-hereline{border-color:${C.line};background:#060d20}`,
  `.scm-rn:not(.scm-sel):not(.scm-off) i{background:#121212}`, `.scm-rn.scm-sel span{background:#121212;color:${C.btnInk}}`,   // 엔진 기본은 흰 점 · 흰 이름표
  `.scm-rgate{background:${C.blue};color:#fff}`,
  `.scm-detail{border-color:#6c9bff;background:rgba(6,13,34,.92);color:${C.ink}}`, `.scm-dt-title{color:${C.warn}}`,
  // 여행 지도 — 구역 칸을 쓰는 장은 여기뿐이다. 행성을 두르는 고리와 그 아래의 이름표
  '.scm-zone{padding:0;border:2px solid rgba(255,223,158,.55);border-radius:50%;background:none}', `.scm-zone:hover,.scm-zone:focus-visible{border-color:${C.warn};box-shadow:0 0 18px rgba(255,217,138,.45)}`, `.scm-zone.scm-sel{outline:none;border-color:${C.warn};box-shadow:0 0 0 2px ${C.warn},0 0 22px rgba(255,217,138,.5)}`,
  `.scm-zone.scm-here{border-color:${C.ok};box-shadow:0 0 0 2px ${C.ok},0 0 22px rgba(143,220,210,.55)}`, '.scm-zone.scm-fog{border:2px dashed rgba(180,196,234,.4);background:rgba(5,10,28,.62)}',
  `.scm-zone .scm-zl{left:50%;top:calc(100% + 5px);transform:translateX(-50%);max-width:none;overflow:visible;padding:2px 8px;border-radius:7px;background:rgba(6,13,34,.86);color:${C.ink};font-size:clamp(9.5px,1.2cqw,14px);line-height:1.35}`, '.scm-zone.scm-fog .scm-zl{top:50%;color:#b4c4ea;font-size:20px}', `.scm-zhere{display:block;margin:0;color:${C.ok}}`,
  `.scm-exit{padding:4px 12px;border-color:#6c9bff;border-radius:8px;background:${C.blue};color:#fff;font-size:12.5px}`, '.scm-exit.scm-door{text-decoration:none}', `.scm-exit.scm-door:hover,.scm-exit.scm-door:focus-visible{background:#3f78ea}`,
  `.scm-dt-go{background:${C.blue};border-color:#6c9bff;color:#fff;padding:8px 16px;font-size:14px}`,
].join('\n');

// 대화창 — 메시지 안(작은 화면)에서는 검은 틀, 전체화면에서는 가운데 기둥만 선으로 두른다
const VN = [
  `.sim-vn-frame{${DARK}}`,
  `.sim-vn-screen{border:8px solid ${C.edge};border-radius:14px;box-shadow:0 0 0 1px ${C.rim},0 12px 30px rgba(0,0,0,.5);background:#0a1734}`,
  `.sim-vn-box{background:linear-gradient(180deg,#12275a,#0c1b3e);border-top:2px solid #6c9bff;color:${C.ink};padding:4px 20px 14px}`,
  // 글자색 — 테마(.box-wrapper p · mark[risu-mark] …)와 리수(.chattext p …)보다 세게. 색은 유저 화면에 보이던 그대로 쟀다
  `.sim-vn-box p,.sim-vn-box li{color:${C.tell}}`, `.sim-vn-box em{color:${C.think}}`, `.sim-vn-box strong{color:${C.act}}`, `.sim-vn-box h1,.sim-vn-box h2,.sim-vn-box h3{color:${C.head};border-color:${C.line}}`,
  `.sim-vn-box mark[risu-mark="quote2"],.sim-vn-box mark[risu-mark="blockquote2"]{color:${C.say};border-left-color:${C.say};--bg-quote2:rgba(201,147,255,.1)}`,
  `.sim-vn-box mark[risu-mark="quote1"],.sim-vn-box mark[risu-mark="blockquote1"]{color:${C.aside};border-left-color:${C.aside};--bg-quote1:rgba(135,216,141,.15)}`,
  `.sim-vn-box .vn-say{color:${C.say}}`,   // 게임 방법의 대사 — 마크다운을 안 타서 리수의 따옴표 색이 안 붙는다
  `.sim-vn-who{background:linear-gradient(#121212,#27303e);color:#d1dcff;box-shadow:0 0 0 1px #6c9bff,0 2px 6px rgba(0,0,0,.4);padding:2px 18px;border-radius:15px}`,
  `.sim-vn-place{background:rgba(10,23,52,.78);border:1px solid #6c9bff;border-radius:11px;padding:2px 12px}`,
  `.sim-vn-frame::before{${GEM};left:-5px;top:min(38vh,430px)}`,
  `.sim-vn-frame::after{${GEM};right:-5px;top:min(38vh,430px)}`,
  '.sim-vn-frame.sim-vn-full::before,.sim-vn-frame.sim-vn-full::after{display:none}',
  '.sim-vn-frame.sim-vn-full .sim-vn-screen{border:0;border-radius:0;box-shadow:none}',
  `.sim-vn-frame.sim-vn-full .sim-vn-box{background:rgba(12,27,62,.86);border-top:2px solid #6c9bff}`,
  `.sim-vn-frame.sim-vn-full.sim-vn-center .sim-vn-box{border-left:2px solid ${C.edge};border-right:2px solid ${C.edge}}`,
  `.sim-vn-frame.sim-vn-full .sim-status{border-radius:0;box-shadow:inset 0 0 0 1px #121212}`,
  '.sim-vn-frame.sim-vn-full .sim-status>*{flex:none}',
  // 눌러서 읽기 — 전광판 바탕. 아래쪽에 낮게 깔리니 네 변을 다 두른다
  `.sim-vn-frame.sim-vn-full.sim-vn-paged .sim-vn-box{background:radial-gradient(circle,rgba(130,165,255,.1) 0 1px,transparent 1.4px) 0 0/5px 5px,rgba(8,18,46,.92);box-shadow:inset 0 0 26px rgba(80,130,255,.16)}`,
  `.sim-vn-frame.sim-vn-full.sim-vn-paged .sim-vn-back{background:${C.btn};color:#c9d4ff;font-weight:600}`, `.sim-vn-frame.sim-vn-full.sim-vn-paged .sim-vn-more{color:${C.warn}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-pb.sim-vn-armed{${ON}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-btns{grid-template-columns:repeat(auto-fit,minmax(96px,1fr));background:${C.case};border:0;border-top:1px solid ${C.rim}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-pb{background:${C.btn};border:1px solid ${C.btnLine};color:#c9d4ff;font-weight:600}`,
  // 선택지 (v1.71.0) — 대사창과 같은 전광판 바탕, 고르는 줄은 단추와 같은 쇠
  `.sim-vn-aq{border:1px solid #6c9bff;background:radial-gradient(circle,rgba(130,165,255,.1) 0 1px,transparent 1.4px) 0 0/5px 5px,rgba(8,18,46,.94);box-shadow:inset 0 0 26px rgba(80,130,255,.16),0 14px 40px rgba(0,0,0,.5);color:${C.ink}}`,
  `.sim-vn-askt>.sim-vn-aq{background:rgba(4,10,28,.45);box-shadow:none}`, `.sim-vn-aqi{background:${C.btn};border-color:${C.btnLine}}`, `.sim-vn-aqh b{color:${C.warn}}`,
].join('\n');

module.exports = { C, TABLET, MAP, STATUS, VN, HOME_COLS, HOME_ROWS };
