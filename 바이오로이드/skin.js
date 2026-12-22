'use strict';
// 바이오로이드 타이쿤 화면 꾸미기 — 사파이어 + 흰 에나멜 (유저 2026-12-22 "고급지게"). 색은 C만 고친다. 시안: 시안/태블릿-시안.html
// 셋이 같은 색을 쓴다: 대화창 틀(vn.css) · 상태창(statusUI.customCSS) · 팝업 태블릿(party.css — 엔진의 --sct-* 변수)
// 리수 메시지 CSS 규칙: 한 줄짜리 규칙만, 중첩 없음. 그림 파일은 안 쓴다.
const C = {
  case: 'linear-gradient(160deg,#fff,#e6edf9 30%,#c9d6ec 75%,#a9bbdb)', rim: '#7f97c4', caseInk: '#23427f',
  screen: 'linear-gradient(180deg,#10234f,#0b1939)', bar: '#0a1531', card: '#152a5c', line: '#2c4988', ink: '#f3f6ff', dim: '#a3b6dd', ice: '#9cc2ff',
  btn: 'linear-gradient(#fff,#d6e3fa)', btnInk: '#0b2257', blue: 'linear-gradient(#5c93ff,#2458cc)', ok: '#8fdcd2', warn: '#ffdf9e', bad: '#ff9aa8', badCard: '#33204a',
};
const GEM = 'content:"";position:absolute;width:13px;height:13px;transform:rotate(45deg);background:linear-gradient(135deg,#a9ccff,#2a62d8 45%,#0f2f86);box-shadow:0 0 0 2px #f5f8ff,0 0 10px rgba(79,134,247,.65);z-index:2;pointer-events:none';

const TABLET = [
  `.sct{--sct-case:${C.case};--sct-rim:${C.rim};--sct-case-ink:${C.caseInk};--sct-screen:${C.screen};--sct-bar:${C.bar};--sct-card:${C.card};--sct-line:${C.line};--sct-ink:${C.ink};--sct-dim:${C.dim};--sct-accent:${C.ice};--sct-btn:${C.btn};--sct-btn-ink:${C.btnInk};--sct-chip:#1d3874;--sct-tile:linear-gradient(160deg,#fff,#d3e0f6);--sct-ok:${C.ok};--sct-warn:${C.warn};--sct-bad:${C.bad};--sct-bad-card:${C.badCard}}`,
  `.sct::before{${GEM};left:50%;top:-6px;margin-left:-6px}`,
  `.sct::after{${GEM};left:50%;bottom:-6px;margin-left:-6px}`,
  `.sct button.sct-x{background:${C.blue};color:#fff}`,
  // 🌤️ 일기예보 — 이레를 한 줄에, 더운 날은 붉게 추운 날은 푸르게
  '.sct .sct-tpl .wx-week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px;padding:0 0 12px;border:0}',
  `.sct .sct-tpl .wx-day{display:flex;flex-direction:column;align-items:center;gap:3px;padding:11px 2px;border:0;border-bottom:3px solid ${C.line};border-radius:10px;background:${C.card};text-align:center}`,
  '.sct .wx-day i{font-style:normal;font-size:26px;line-height:1.2}', '.sct .wx-day strong{font-size:18px;font-variant-numeric:tabular-nums}', `.sct .wx-day b,.sct .wx-day small{color:${C.dim};font-weight:600}`,
  '.sct .sct-tpl .wx-day.wx-hot{background:#4a2140;border-bottom-color:#ff7a6b}', '.sct .sct-tpl .wx-day.wx-warm{border-bottom-color:#ffb25e}', '.sct .sct-tpl .wx-day.wx-cool{border-bottom-color:#8fc4ff}', '.sct .sct-tpl .wx-day.wx-cold{background:#17427a;border-bottom-color:#d8efff}', '.sct .wx-day.wx-past{opacity:.4}',
  '@media (max-width:640px){.sct .sct-tpl .wx-week{gap:3px}.sct .wx-day i{font-size:20px}.sct .wx-day strong{font-size:14px}.sct .wx-day small{font-size:11px}}',
].join('\n');

// 상태창 — 작은 태블릿. 제목 줄이 기기 이름표, 탭과 본문이 화면
const STATUS = [
  `.sim-status{position:relative;display:flex;flex-direction:column;padding:8px 12px 12px;border:0;border-radius:18px;background:${C.case};box-shadow:inset 0 0 0 1px #fff,0 0 0 1px ${C.rim},0 10px 26px rgba(0,0,0,.45);color:${C.ink}}`,
  `.sim-status details>summary{color:${C.caseInk};opacity:1;font-size:.86em;padding:0 6px 6px}`,
  `.sim-tabs{border-radius:11px;overflow:hidden;background:${C.screen};box-shadow:inset 0 0 0 1px #3c63b5}`,
  `.sim-tabbar{flex-wrap:nowrap;overflow-x:auto;gap:0;margin:0;background:${C.bar};border-bottom:1px solid ${C.line};scrollbar-width:none;--sim-tab-on-bg:${C.card};--sim-tab-on-line:transparent}`,
  `.sim-tab{flex:1 0 auto;text-align:center;margin:0;padding:8px 13px;border:0;border-radius:0;color:${C.dim};opacity:1;font-weight:600}`,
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
  `.sim-choice{margin:5px 0;padding:7px 12px;border-radius:8px;border:1px solid #8ea6d2;background:${C.btn};color:${C.btnInk};font-weight:600}`,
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
  `.sim-action.sim-armed{background:${C.btn};border-color:#8ea6d2;color:${C.btnInk}}`,
].join('\n');

// 지도 — 종이 대신 화면. 구역 색은 village.js
const MAP = [
  `.scm-frame{border:1px solid ${C.line};border-radius:12px;box-shadow:inset 0 0 0 1px #3c63b5}`,
  `.scm-surface{color:${C.ink};background-color:#0d1c43;background-image:linear-gradient(rgba(156,194,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(156,194,255,.07) 1px,transparent 1px);background-size:26px 26px}`,
  '.scm-zone{border:1px solid var(--scm-c);background:color-mix(in srgb,var(--scm-c) 16%,transparent);border-radius:12px}',
  '.scm-zone:hover{border-color:#fff}', `.scm-zone.scm-sel{outline:2px solid ${C.ice}}`,
  `.scm-zl{color:#fff;background:none;font-size:12px;left:8px;top:5px;text-shadow:0 1px 2px #081229}`,
  `.scm-dot{background:${C.ice};border-color:#fff}`,
  `.scm-name{color:${C.ink};background:rgba(10,21,49,.88);border-color:${C.line};font-size:12px;line-height:18px;padding:0 7px}`,
  `.scm-pin:hover .scm-name,.scm-pin:focus-visible .scm-name{background:${C.card};border-color:${C.ice}}`,
  `.scm-pin.scm-sel .scm-name{background:#fff;color:${C.btnInk};border-color:#fff}`,
  `.scm-pin.scm-here .scm-dot{background:${C.warn};border-color:#fff}`, `.scm-pin.scm-here .scm-dot::after{border-color:${C.warn}}`,
  `.scm-pin.scm-here .scm-name{border-color:${C.warn}}`, `.scm-now,.scm-zhere{color:${C.warn}}`, `.scm-pin.scm-sel .scm-now{color:#8a5b00}`,
  `.scm-exit{color:${C.btnInk};background:${C.btn};border-color:#8ea6d2;font-size:12px;line-height:20px;padding:0 9px}`, '.scm-exit.scm-door{text-decoration:none}', '.scm-exit.scm-door:hover,.scm-exit.scm-door:focus-visible{background:#fff}',
  `.scm-sbtn{border-color:${C.line};background:${C.card};color:${C.ink};padding:6px 16px;font-size:13.5px}`, `.scm-sbtn.scm-on{background:${C.blue};border-color:#6c9bff;color:#fff}`,
  `.scm-hereline{border-color:${C.line};background:${C.card}}`,
  `.scm-detail{background:${C.card};color:${C.ink};border-left-color:${C.ice}}`, `.scm-dt-sub,.scm-dt-where{color:${C.dim}}`, `.scm-dt-badge{color:${C.warn};border-color:${C.warn}}`,
  '@media (max-width:640px){.scm-frame::before{padding-top:175%}.scm-name{font-size:10.5px;line-height:15px;padding:0 4px;top:-8px}.scm-zl{font-size:11px;left:5px;top:3px}.scm-exit{font-size:11px;line-height:16px}}',   // 폰 — 세로로 길게
  `.scm-dt-list span{border-color:${C.line};background:${C.bar}}`, `.scm-dt-go{background:${C.btn};border-color:#8ea6d2;color:${C.btnInk}}`,
].join('\n');

// 대화창 — 메시지 안(작은 화면)에서는 흰 틀, 전체화면에서는 가운데 기둥만 흰 선으로 두른다
const VN = [
  `.sim-vn-screen{border:8px solid #dfe7f5;border-radius:14px;box-shadow:0 0 0 1px ${C.rim},0 12px 30px rgba(0,0,0,.5);background:#0a1734}`,
  `.sim-vn-box{background:linear-gradient(180deg,#12275a,#0c1b3e);border-top:2px solid #6c9bff;color:${C.ink};padding:4px 20px 14px}`,
  `.sim-vn-who{background:linear-gradient(#fff,#dbe5f7);color:#12306f;box-shadow:0 0 0 1px #6c9bff,0 2px 6px rgba(0,0,0,.4);padding:2px 18px;border-radius:15px}`,
  `.sim-vn-place{background:rgba(10,23,52,.78);border:1px solid #6c9bff;border-radius:11px;padding:2px 12px}`,
  `.sim-vn-frame::before{${GEM};left:-5px;top:min(38vh,430px)}`,
  `.sim-vn-frame::after{${GEM};right:-5px;top:min(38vh,430px)}`,
  '.sim-vn-frame.sim-vn-full::before,.sim-vn-frame.sim-vn-full::after{display:none}',
  '.sim-vn-frame.sim-vn-full .sim-vn-screen{border:0;border-radius:0;box-shadow:none}',
  `.sim-vn-frame.sim-vn-full .sim-vn-box{background:rgba(12,27,62,.86);border-top:2px solid #6c9bff}`,
  '.sim-vn-frame.sim-vn-full.sim-vn-center .sim-vn-box{border-left:2px solid #dfe7f5;border-right:2px solid #dfe7f5}',
  `.sim-vn-frame.sim-vn-full .sim-status{border-radius:0;box-shadow:inset 0 0 0 1px #fff}`,
  '.sim-vn-frame.sim-vn-full .sim-status>*{flex:none}',
  `.sim-vn-frame.sim-vn-full .sim-vn-btns{grid-template-columns:repeat(auto-fit,minmax(96px,1fr));background:${C.case};border:0;border-top:1px solid ${C.rim}}`,
  `.sim-vn-frame.sim-vn-full .sim-vn-pb{background:${C.btn};border:1px solid #8ea6d2;color:#16357a;font-weight:600}`,
].join('\n');

module.exports = { C, TABLET, MAP, STATUS, VN };
