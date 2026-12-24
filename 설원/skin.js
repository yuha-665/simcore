'use strict';
// 눈 속의 난로 화면 꾸미기 — 밤눈의 남색 위에 난로의 불빛. 색은 C만 고친다.
// 리수 메시지 CSS 규칙: 한 줄짜리 규칙만, 중첩 없음. color-scheme:only dark = 브라우저 자동 다크 모드가 다시 손대지 않게(바이오로이드에서 배운 것).
const C = { night: '#121821', slate: '#1b2430', line: '#33414f', ink: '#eef2f6', dim: '#a9b6c4', ember: '#ffb066', emberDeep: '#b8621f', ice: '#9cc7e8', bad: '#ff8f7a', ok: '#a9d6a0',
  leather: 'linear-gradient(160deg,#5a3d28,#432c1c 45%,#2c1d13)', page: '#231c16', pageBar: '#1a1410', card: '#30271f', cardLine: '#50412f', pageInk: '#f4eadc', pageDim: '#c6b39a' };
const DARK = 'color-scheme:only dark';

// 📓 수첩 — 가죽 표지에 실로 꿰맨 자국, 안은 그을린 종이
const NOTEBOOK = [
  `.sct{${DARK};--sct-case:${C.leather};--sct-rim:#7d5a3c;--sct-case-ink:#f0dcc0;--sct-screen:${C.page};--sct-bar:${C.pageBar};--sct-card:${C.card};--sct-line:${C.cardLine};--sct-ink:${C.pageInk};--sct-dim:${C.pageDim};--sct-accent:${C.ember};--sct-btn:linear-gradient(#cf7630,#9c5019);--sct-btn-ink:#fff;--sct-chip:#43352a;--sct-tile:linear-gradient(160deg,#4a3a2c,#33281e);--sct-ok:${C.ok};--sct-warn:#ffd08a;--sct-bad:${C.bad};--sct-bad-card:#47251d}`,
  '.sct::before{content:"";position:absolute;left:5px;right:5px;top:5px;bottom:5px;border:1px dashed rgba(240,205,160,.38);border-radius:19px;pointer-events:none}',
  '.sct .sct-scr{background-image:linear-gradient(rgba(255,236,205,.028) 1px,transparent 1px);background-size:100% 30px}',
  `.sct .sct-bd{background:${C.pageBar};border-color:${C.cardLine};box-shadow:none}`, `.sct .sct-bd h4{color:${C.pageDim}}`, `.sct .sct-bd p{margin:2px 0;color:${C.pageInk}}`,
].join('\n');

// 🗺️ 지도 — 연필로 그린 듯 어두운 종이
const MAP = '';

// 🎬 대사창 틀
const STAGE = [
  `.sim-vn-frame{${DARK}}`,
  `.sim-vn-screen{border:1px solid ${C.line};border-radius:12px;background:${C.night};box-shadow:0 10px 26px rgba(0,0,0,.45)}`,
  `.sim-vn-box{background:linear-gradient(180deg,#1a222d,#121821);border-top:2px solid ${C.ember};color:${C.ink};padding:4px 20px 14px}`,
  '.sim-vn-box p,.sim-vn-box li{color:#dfe5eb}', `.sim-vn-box em{color:${C.ice}}`, `.sim-vn-box strong{color:${C.ember}}`,
  '.sim-vn-box mark[risu-mark="quote2"],.sim-vn-box mark[risu-mark="blockquote2"]{color:#ffd3a1;border-left-color:#ffb066;--bg-quote2:rgba(255,176,102,.1)}',
  '.sim-vn-box mark[risu-mark="quote1"],.sim-vn-box mark[risu-mark="blockquote1"]{color:#b9d9ee;border-left-color:#9cc7e8;--bg-quote1:rgba(156,199,232,.12)}',
  '.sim-vn-box .vn-say{color:#ffd3a1}',
  `.sim-vn-who{background:#3a2616;color:#ffe2c2;box-shadow:0 0 0 1px ${C.ember},0 2px 6px rgba(0,0,0,.4);padding:2px 18px;border-radius:15px}`,
  `.sim-vn-place{background:rgba(18,24,33,.8);border:1px solid ${C.line};border-radius:11px;padding:2px 12px}`,
  '.sim-vn-frame.sim-vn-full .sim-vn-screen{border:0;border-radius:0;box-shadow:none}',
  `.sim-vn-frame.sim-vn-full .sim-vn-box{background:rgba(18,24,33,.88);border-top:2px solid ${C.ember}}`,
  '.sim-vn-frame.sim-vn-full .sim-status{border-radius:0}', '.sim-vn-frame.sim-vn-full .sim-status>*{flex:none}',
  `.sim-vn-frame.sim-vn-full.sim-vn-paged .sim-vn-back{background:#2a3542;color:${C.ink};font-weight:600}`, `.sim-vn-frame.sim-vn-full.sim-vn-paged .sim-vn-more{color:${C.ember}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-btns{grid-template-columns:repeat(auto-fit,minmax(92px,1fr));background:${C.night};border-top:1px solid ${C.line}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-pb{background:#24303d;border:1px solid ${C.line};color:${C.ink};font-weight:600}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-pb.sim-vn-armed{background:#4a3018;border-color:${C.ember};color:#ffe2c2}`,
].join('\n');

// 🪟 상태창 — 한 줄 머리, 눈금 두 칸, 짐 한 줄
const STATUS = [
  `.sim-status{${DARK};padding:10px 12px;border:1px solid ${C.line};border-radius:14px;background:linear-gradient(170deg,${C.slate},${C.night});color:${C.ink}}`,
  '.sn-top{display:flex;flex-wrap:wrap;gap:3px 14px;align-items:baseline;padding:0 2px 8px;font-variant-numeric:tabular-nums}', '.sn-top b{font-size:1.06em}', `.sn-top span{color:${C.dim}}`, `.sn-top .sn-fire{margin-left:auto;color:${C.ember};font-weight:700}`, `.sn-top .sn-out{color:${C.bad}}`,
  '.sn-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}', `.sn-p{padding:8px 12px 9px;border-radius:10px;background:rgba(0,0,0,.22);border:1px solid ${C.line}}`,
  `.sn-h{display:flex;justify-content:space-between;gap:8px;margin-bottom:4px;font-weight:700}`, `.sn-h small{color:${C.dim};font-weight:400;white-space:nowrap}`,
  '.sn-r{display:grid;grid-template-columns:46px minmax(0,1fr) 28px;align-items:center;gap:8px;padding:2px 0;font-variant-numeric:tabular-nums}', `.sn-r>span:first-child{color:${C.dim}}`, '.sn-r>b{text-align:right}',
  '.sn-bar{display:block;height:8px;border-radius:4px;background:#0c1117;overflow:hidden}', '.sn-bar>span{display:block;height:100%;border-radius:4px}',
  '.sn-warm{background:linear-gradient(90deg,#c9621f,#ffb066)}', '.sn-food{background:#a8b06a}', '.sn-water{background:#6aa7d2}', '.sn-hp{background:#c97084}', '.sn-bond{background:#c98fb8}', `.sn-bar>.sn-low{background:${C.bad}}`,
  `.sn-bag{display:flex;flex-wrap:wrap;gap:2px 16px;padding:8px 2px 0;color:${C.dim};font-variant-numeric:tabular-nums}`, `.sn-bag b{color:${C.ink}}`,
  '@media (max-width:460px){.sn-two{grid-template-columns:minmax(0,1fr)}}',
  // 단추 줄 — 할 일은 수첩에 다 있으니 수첩 단추와 걸어 둔 것만 남긴다
  '.sim-actions{margin-top:9px}', '.sim-actions .sim-action:not(.sim-open):not(.sim-armed){display:none}', '.sim-actlocked{display:none}',
  `.sim-action{padding:6px 18px;border-radius:9px;border-color:#7d5a3c;background:#4a3322;color:#ffe2c2;font-weight:600}`, `.sim-action.sim-armed{background:#4a3018;border-color:${C.ember};color:${C.ember}}`,
  `.sim-log{opacity:1;color:${C.dim}}`,
].join('\n');
const row = (label, v, cls, low = 30) => `<div class="sn-r"><span>${label}</span><span class="sn-bar"><span class="${cls} {${v} < ${low} ? "sn-low" : ""}" style="width:{round(${v})}%"></span></span><b>{round(${v})}</b></div>`;
const STATUS_HTML = '<div class="sn"><div class="sn-top"><b>{date} {clock}</b><span>{weather} {temp}도</span><span>📍 {loc}</span><span class="sn-fire {fire <= 0 ? "sn-out" : ""}">🔥 {fire <= 0 ? "꺼짐" : fire_left + "시간"}</span></div>'
  + `<div class="sn-two"><div class="sn-p"><div class="sn-h">나</div>${row('체온', 'warmth', 'sn-warm')}${row('포만', 'food', 'sn-food')}${row('수분', 'water', 'sn-water')}${row('체력', 'hp', 'sn-hp', 40)}</div>`
  + `<div class="sn-p"><div class="sn-h">아즈키<small>{close ? "곁에 붙어 있음" : "떨어져 있음"}</small></div>${row('열량', 'az_food', 'sn-warm')}${row('기운', 'az_stam', 'sn-food', 20)}${row('친밀도', 'bond', 'sn-bond', 0)}</div></div>`
  + '<div class="sn-bag"><span>🪵 장작 <b>{wood}</b></span><span>🥫 통조림 <b>{cans}</b></span><span>🐟 생선 <b>{fish}</b></span><span>💧 물 <b>{bottles}</b></span><span>💊 약 <b>{med}</b></span><span>⚙️ 부품 <b>{parts}/{need_parts}</b></span></div></div>';

// ▶ 시작 화면
const PICKS = [['pick_peace', '평화', '🕊️', '덜 춥고 배도 천천히 꺼져요.', '장작 12 · 통조림 10 · 물 5'], ['pick_normal', '보통', '🌨️', '날마다 나가야 버틸 수 있어요.', '장작 6 · 통조림 5 · 물 3'], ['pick_danger', '위험', '🐺', '더 춥고 눈보라가 잦아요.', '장작 4 · 통조림 4 · 물 2']];
const START = '<style>' + [
  '.sn-st{display:flex;flex-direction:column;gap:12px}', '.sn-hero{position:relative;min-height:190px;border-radius:12px;background-size:cover;background-position:center 60%;overflow:hidden}',
  '.sn-hero>div{position:absolute;left:0;right:0;bottom:0;padding:44px 18px 14px;background:linear-gradient(transparent,rgba(10,14,20,.88));color:#eef2f6;text-shadow:0 1px 3px #000}', '.sn-hero b{display:block;font-size:1.5em;color:#ffd3a1}', '.sn-hero small{font-size:.95em;color:#dbe3ea}',
  '.sn-pick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}', `.sn-pick>span{display:flex;flex-direction:column;gap:3px;padding:11px 12px;border:2px solid ${C.line};border-radius:11px;background:#202a36;color:${C.ink};cursor:pointer;user-select:none;word-break:keep-all}`,
  `.sn-pick small{color:${C.dim}}`, `.sn-pick>.sn-on{border-color:${C.ember};background:#3d2916;color:#ffe2c2}`, '.sn-pick>.sn-on small{color:#e3c4a0}',
  '.sn-go{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}', `.sn-go>span{padding:9px 22px;border-radius:10px;border:1px solid ${C.line};background:#24303d;color:${C.ink};font-weight:600;cursor:pointer;user-select:none}`, '.sn-go>.sn-main{border-color:#9c5019;background:linear-gradient(#cf7630,#9c5019);color:#fff}', `.sn-go>.sim-wait{background:#3d2916;border-color:${C.ember};color:${C.ember}}`,
  '@media (max-width:520px){.sn-pick{grid-template-columns:minmax(0,1fr)}}',
].join('\n') + '</style><div class="sn-st"><div class="sn-hero" style="background-image:url({{raw::bg.railway_station.night.snow}})"><div><b>눈 속의 난로</b><small>세상은 눈에 덮여 멈췄고, 남은 것은 난로 하나와 아즈키예요. 봄까지 두 달이에요.</small></div></div><div class="sn-pick">'
  + PICKS.map(([id, name, icon, a, b]) => `<span class="sim-hit sim-hitact-${id} {hard == "${name}" ? "sn-on" : ""}"><b>${icon} ${name}</b><small>${a}</small><small>${b}</small></span>`).join('')
  + '</div><div class="sn-go"><span class="sim-hit sim-hitstart-guide">📖 게임 방법</span><span class="sn-main sim-hit sim-hitstart-go">▶ 이대로 시작</span>{opens}</div></div>';

module.exports = { NOTEBOOK, MAP, STAGE, STATUS, STATUS_HTML, START };
