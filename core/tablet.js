// 📟 태블릿 (v1.31.0) — 편성표 패널의 세 번째 모양 (party.nav: 'apps'). 홈 화면에 앱(탭)이 깔리고, 누르면 그 탭이 열린다.
// 계획: docs/plans/2026-12-22-태블릿-화면.md
//
// 지도(map.js)와 같은 방식이다: 여기서 HTML 한 벌을 만들고, 어댑터는 끼우고 위임 클릭(data-sct-*)만 받는다. 우리 iframe DOM이라 data-*가 산다.
// 값은 전부 esc를 거친다. 탭 템플릿만 어댑터가 render.renderPanelTemplate으로 만든 HTML을 그대로 받는다(거기서 이미 이스케이프).
// 색은 --sct-* 변수 — 봇은 party.css에서 이것만 바꿔도 된다.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TONES = ['bad', 'warn', 'ok'];

const TABLET_CSS = `
#sc-game .sct{--sct-case:linear-gradient(160deg,#59657c,#3b465c 45%,#2a3346);--sct-rim:#6f7f9f;--sct-case-ink:#dfe7f5;--sct-screen:#101828;--sct-bar:#0b1120;--sct-card:#1a2540;
 --sct-line:#2f3e60;--sct-ink:#eef2fa;--sct-dim:#a0aec8;--sct-accent:#8fb4ff;--sct-btn:linear-gradient(#4a78dc,#345fc0);--sct-btn-ink:#fff;--sct-chip:#24314f;--sct-tile:linear-gradient(160deg,#33456e,#22304f);
 --sct-ok:#8fd6b4;--sct-warn:#ffd98a;--sct-bad:#ff9d9d;--sct-bad-card:#3a2230;
 position:relative;width:min(1470px,100%);height:min(900px,100%);display:flex;flex-direction:column;padding:10px 18px 18px;border-radius:24px;background:var(--sct-case);box-shadow:0 0 0 1px var(--sct-rim),0 18px 44px rgba(0,0,0,.6);color:var(--sct-ink);font-size:15px;line-height:1.55}
#sc-game .sct button:where(:not(.scm *)){font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;text-align:inherit}
#sc-game .sct button:focus-visible{outline:2px solid var(--sct-accent);outline-offset:2px}
#sc-game .sct-plate{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 4px 8px;color:var(--sct-case-ink);font-size:12.5px;font-weight:700}
#sc-game .sct button.sct-x{padding:5px 14px;border-radius:14px;background:var(--sct-btn);color:var(--sct-btn-ink);font-size:14px;white-space:nowrap}
#sc-game .sct-scr{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;border-radius:12px;background:var(--sct-screen);box-shadow:inset 0 0 0 1px var(--sct-line)}
#sc-game .sct-bar{display:flex;align-items:center;gap:4px 16px;flex-wrap:wrap;padding:8px 16px;background:var(--sct-bar);color:var(--sct-dim);font-size:13.5px;font-variant-numeric:tabular-nums}
#sc-game .sct-bar b{color:var(--sct-ink)}#sc-game .sct-bar .sct-right{margin-left:auto;color:var(--sct-warn);font-weight:700}
#sc-game .sct-view{flex:1;min-height:0;overflow:auto;padding:16px;overscroll-behavior:contain}
#sc-game .sct-home{display:grid;grid-template-columns:minmax(240px,300px) 1fr;gap:18px;align-items:start}
#sc-game .sct-home.sct-notodo{grid-template-columns:1fr}
#sc-game .sct-todo{background:var(--sct-card);border-radius:12px;padding:13px 16px}#sc-game .sct-todo h3{display:block;margin:0 0 6px;font-size:15px}
#sc-game .sct button.sct-do{display:flex;gap:10px;width:100%;padding:8px 0;border-top:1px solid var(--sct-line)}#sc-game .sct button.sct-do:not([disabled]):hover{color:var(--sct-accent)}#sc-game .sct button.sct-do[disabled]{cursor:default}
#sc-game .sct-do i{flex:0 0 10px;height:10px;margin-top:.45em;border-radius:50%;background:var(--sct-dim)}
#sc-game .sct-t-bad{--c:var(--sct-bad)}#sc-game .sct-t-warn{--c:var(--sct-warn)}#sc-game .sct-t-ok{--c:var(--sct-ok)}#sc-game .sct-do.sct-t-bad i,#sc-game .sct-do.sct-t-warn i,#sc-game .sct-do.sct-t-ok i{background:var(--c)}
#sc-game .sct-apps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px 8px}
#sc-game .sct button.sct-app{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;font-size:14px;min-width:0}
#sc-game .sct-app i{font-style:normal;width:68px;height:68px;border-radius:16px;display:grid;place-items:center;font-size:31px;line-height:1;background:var(--sct-tile);box-shadow:0 0 0 1px var(--sct-line),0 5px 14px rgba(0,0,0,.35);transition:transform .12s}#sc-game .sct-app:hover i{transform:translateY(-3px)}
#sc-game .sct-app small{color:var(--sct-dim);font-size:12px;line-height:1.3;overflow-wrap:anywhere}
#sc-game .sct-app u{position:absolute;top:-6px;left:calc(50% + 22px);min-width:21px;padding:0 5px;border-radius:11px;background:var(--sct-bad);color:#3d0a14;font-size:12px;font-weight:700;line-height:21px;text-decoration:none}
#sc-game .sct-hd{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin-bottom:12px}#sc-game .sct-hd h2{margin:0;font-size:19px}#sc-game .sct-hd span{color:var(--sct-dim)}
#sc-game .sct button.sct-back{padding:7px 14px 7px 10px;border-radius:8px;background:var(--sct-card);white-space:nowrap}
#sc-game .sct-note{margin:0 0 12px;color:var(--sct-dim);font-size:13.5px}
#sc-game .sct-board{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}
#sc-game .sct button.sct-cell{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:104px;padding:10px 7px;border-radius:10px;background:var(--sct-card);border:1px solid transparent;text-align:center;overflow-wrap:anywhere}
#sc-game .sct button.sct-cell:hover,#sc-game .sct button.sct-cell.sct-sel{border-color:var(--sct-accent)}#sc-game .sct-cell b{color:var(--sct-dim);font-weight:600}#sc-game .sct-cell small{color:var(--sct-ok);font-size:12.5px;line-height:1.35}
#sc-game .sct button.sct-cell.sct-no{background:var(--sct-bad-card)}#sc-game .sct-cell.sct-no small{color:var(--sct-bad)}
#sc-game .sct-pickhd{margin:16px 0 8px;font-size:15px}#sc-game .sct-picks+.sct-row{margin-top:14px}#sc-game .sct-view>.sct-tpl:not(:last-child){margin-bottom:14px}
#sc-game .sct-group{grid-column:1/-1;margin:6px 0 0;color:var(--sct-dim);font-size:15px}#sc-game .sct-group:first-child{margin-top:0}
#sc-game .sct-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}
#sc-game .sct button.sct-pick{padding:10px 13px;border-radius:10px;background:var(--sct-card);border:1px solid transparent}#sc-game .sct button.sct-pick:not([disabled]):hover,#sc-game .sct button.sct-pick.sct-on{border-color:var(--sct-accent)}
#sc-game .sct-pick b,#sc-game .sct-pick small{display:block}#sc-game .sct-pick small{color:var(--sct-dim)}#sc-game .sct button[disabled]{cursor:not-allowed}#sc-game .sct button.sct-pick[disabled]{opacity:.45}
#sc-game .sct-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px;margin-bottom:10px}
#sc-game .sct-card{display:flex;flex-direction:column;gap:5px;background:var(--sct-card);border-radius:10px;padding:12px 15px;min-width:0}#sc-game .sct-card h4,#sc-game .sct-row h4{margin:0;font-size:15.5px}#sc-game .sct-card small,#sc-game .sct-row small{color:var(--sct-dim);font-size:13px}
#sc-game .sct-pages{display:flex;flex-wrap:wrap;gap:7px}
#sc-game .sct-pips{letter-spacing:3px;color:var(--sct-accent)}
#sc-game .sct-chips{display:flex;flex-wrap:wrap;gap:7px}#sc-game .sct button.sct-chip,#sc-game .sct button.scg-chip{padding:6px 13px;border-radius:8px;background:var(--sct-chip);border:1px solid var(--sct-line);color:var(--sct-ink);font-size:14px}
#sc-game .sct button.sct-chip:not([disabled]):hover,#sc-game .sct button.scg-chip:hover{border-color:var(--sct-accent)}#sc-game .sct button.sct-chip.sct-on,#sc-game .sct button.scg-chip.scg-on{background:var(--sct-btn);color:var(--sct-btn-ink);border-color:var(--sct-accent);font-weight:700}#sc-game .sct button.sct-chip[disabled]{opacity:.45}
#sc-game .sct button.sct-go,#sc-game .sct button.scg-act{padding:9px 18px;border-radius:9px;border:0;background:var(--sct-btn);color:var(--sct-btn-ink);font-weight:700;font-size:14.5px;text-align:center}#sc-game .sct button.sct-go[disabled],#sc-game .sct button.scg-act[disabled]{background:var(--sct-chip);color:var(--sct-dim)}
#sc-game .sct button.sct-go.sct-armed,#sc-game .sct button.scg-act.scg-armed{background:var(--sct-chip);color:var(--sct-warn);box-shadow:inset 0 0 0 1px var(--sct-warn)}
#sc-game .sct-card .sct-go{margin-top:auto}#sc-game .sct-full{color:var(--sct-ok);font-weight:600}
#sc-game .sct-row{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;background:var(--sct-card);border-radius:10px;padding:12px 15px;margin-bottom:9px}#sc-game .sct-row>div{flex:1 1 210px;min-width:0}#sc-game .sct-row small{display:block}
#sc-game .sct-tpl{overflow-wrap:anywhere}#sc-game .sct-tpl>div{padding:6px 2px;border-bottom:1px solid var(--sct-line)}#sc-game .sct-tpl>div:last-child{border-bottom:0}#sc-game .sct-tpl>div:empty{display:none}
#sc-game .sct-notice{padding:9px 16px;background:var(--sct-bar);color:var(--sct-warn);font-size:13.5px}
#sc-game .sct .scs-crew{background:var(--sct-card);border:0;border-radius:10px;padding:11px 5px 8px;margin-bottom:9px}#sc-game .sct .scs-crew-head{font-size:15px}#sc-game .sct .scs-mark,#sc-game .sct .scs-name{color:var(--sct-dim);font-size:13px}#sc-game .sct .scs-confirm{background:var(--sct-bad-card);border-color:var(--sct-bad)}#sc-game .sct .scs-confirm p{color:var(--sct-ink)}
@media (max-width:640px){#sc-game:has(>.sct){padding:6px}#sc-game .sct{height:100%;padding:8px 8px 11px;border-radius:20px}#sc-game .sct-home{grid-template-columns:1fr}#sc-game .sct-app i{width:58px;height:58px;font-size:27px}#sc-game .sct-app small{display:none}
#sc-game .sct-board{grid-template-columns:repeat(3,minmax(0,1fr))}#sc-game .sct-view{padding:13px 11px}#sc-game .sct-bar{padding:8px 11px;gap:4px 10px}#sc-game .sct-bar .sct-min{display:none}#sc-game .sct-picks{grid-template-columns:1fr}#sc-game .sct .scs-day{align-items:flex-start}}
/* 지도 앱 (v1.32.0) — 고른 곳의 소개는 화면 아래에 붙는다. 지도가 길어 밑으로 밀리면 눌러도 안 보인다 */
#sc-game .sct .scm{display:flex;flex-direction:column}#sc-game .sct .scm-under{display:contents}#sc-game .sct .scm-hereline{align-self:flex-start;margin-top:9px}#sc-game .sct .scm:not(.scm-route) .scm-detail{position:sticky;bottom:0;z-index:6;box-shadow:0 -6px 18px rgba(0,0,0,.35)}
@media (prefers-reduced-motion:reduce){#sc-game .sct-app i{transition:none}}
/* 💡 전광판 판 (v1.36.0) — 탭 템플릿이 쓰는 조각. sct-bds(묶음) > sct-bd(판) · sct-cols(나란히) · sct-tr(표 줄, --c = 칸) · sct-stat(이름 + 숫자) · sct-gauge(점 눈금) · sct-c-*(색) */
#sc-game .sct{--sct-board:#060d20;--sct-off:#1a2850}
#sc-game .sct-tpl>.sct-bds{display:flex;flex-direction:column;gap:14px;padding:0;border:0}#sc-game .sct-bds p{margin:0;color:var(--sct-dim);font-size:14px}#sc-game .sct-bds p:empty{display:none}
#sc-game .sct-bd{min-width:0;padding:13px 18px;background:var(--sct-board);border:1px solid var(--sct-line);border-radius:10px;box-shadow:inset 0 0 22px rgba(80,130,255,.13)}#sc-game .sct-bd h4{margin:0 0 8px;color:var(--sct-dim);font-size:14.5px}#sc-game .sct-bd p{margin-top:6px}
#sc-game .sct-bd.sct-belt{padding:8px 0;overflow:hidden;color:var(--sct-warn)}
#sc-game .sct-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:14px}
#sc-game .sct-tr{display:grid;grid-template-columns:var(--c,repeat(auto-fit,minmax(0,1fr)));align-items:center;gap:6px 12px;padding:7px 0;border-top:1px solid rgba(120,155,255,.16)}#sc-game .sct-tr:first-child{border-top:0}#sc-game .sct-tr.sct-th{padding:0 0 4px;color:var(--sct-dim);font-size:13px}
#sc-game .sct-stats{display:flex;flex-wrap:wrap;gap:8px 26px}#sc-game .sct-stat small{display:block;margin-bottom:4px;color:var(--sct-dim);font-size:13px;line-height:1.4}
#sc-game .sct-gauge{position:relative;height:13px;margin:9px 0 5px;background:radial-gradient(circle,var(--sct-off) 4px,transparent 4.6px) 0 0/13px 13px}#sc-game .sct-gauge i{position:absolute;left:0;top:0;bottom:0;max-width:100%;background:radial-gradient(circle,var(--sct-warn) 4px,transparent 5px) 0 0/13px 13px;filter:drop-shadow(0 0 3px var(--sct-warn))}#sc-game .sct-tr .sct-gauge{margin:0}
#sc-game .sct-c-ice{color:var(--sct-accent)}#sc-game .sct-c-ok{color:var(--sct-ok)}#sc-game .sct-c-warn{color:var(--sct-warn)}#sc-game .sct-c-bad{color:var(--sct-bad)}#sc-game .sct-c-dim{color:var(--sct-dim)}
/* party.led — 태블릿 전체를 전광판으로: 카드는 판, 고른 것은 켜진 램프. 버튼을 색으로만 가르지 않게 램프 점을 같이 켠다 */
#sc-game .sct.sct-lit{--sct-card:var(--sct-board);--sct-chip:#0c1734;--sct-tile:var(--sct-board);--sct-bad-card:#2a0f1e}
#sc-game .sct.sct-lit :is(.sct-todo,.sct-card,.sct-row,.sct-cell,.sct-pick,.sct-back,.scs-crew,.sct-tpl:not(:has(.sct-bds))){border:1px solid var(--sct-line);box-shadow:inset 0 0 22px rgba(80,130,255,.13)}#sc-game .sct.sct-lit .sct-tpl:not(:has(.sct-bds)):not(:empty){padding:6px 16px;border-radius:10px;background:var(--sct-board)}
#sc-game .sct.sct-lit :is(.sct-todo h3,.sct-card h4,.sct-row h4,.sct-pick b,.scs-crew-head b){color:var(--sct-accent)}#sc-game .sct.sct-lit .sct-cell>span{color:var(--sct-warn);font-weight:700}#sc-game .sct.sct-lit .sct-cell.sct-no>span{color:var(--sct-bad)}
#sc-game .sct.sct-lit :is(.sct-chip,.scg-chip)::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:#2a3a6b;vertical-align:.08em}
#sc-game .sct.sct-lit :is(.sct-chip.sct-on,.scg-chip.scg-on){background:#2b2413;border-color:var(--sct-warn);color:var(--sct-warn);box-shadow:0 0 12px rgba(255,217,138,.22)}#sc-game .sct.sct-lit :is(.sct-on,.scg-on)::before{background:var(--sct-warn);box-shadow:0 0 8px var(--sct-warn)}
#sc-game .sct.sct-lit .sct-pick.sct-on{background:#2b2413;border-color:var(--sct-warn)}#sc-game .sct.sct-lit .sct-pick.sct-on b{color:var(--sct-warn)}
#sc-game .sct.sct-lit .sct-do i{box-shadow:0 0 8px var(--c,transparent)}#sc-game .sct-dots{display:flex;gap:6px;padding:3px 0}#sc-game .sct-dots i{width:12px;height:12px;border-radius:50%;background:var(--sct-off)}#sc-game .sct-dots i.sct-lamp{background:var(--sct-warn);box-shadow:0 0 8px var(--sct-warn)}
#sc-game .sct.sct-lit .scs-crew{padding:13px 8px 10px}#sc-game .sct.sct-lit .scs-crew-head{align-items:center;gap:6px 26px;padding-bottom:8px}#sc-game .sct.sct-lit .scs-chips{align-items:center}
@media (max-width:640px){#sc-game .sct-bd{padding:10px 12px}#sc-game .sct-tpl>.sct-bds,#sc-game .sct-cols{gap:9px}#sc-game .sct-stats{gap:7px 18px}#sc-game .sct.sct-lit .scs-crew-head{gap:6px 16px}}
`.trim();

const HOME = '~';   // 탭 id로 못 쓰는 글자 (v1.59.0) — 'home'이던 때는 id가 home인 앱(집)이 눌러도 안 열렸다
/** 전광판이면 도트 글자의 클래스를, 아니면 빈 글을 — ' class="…"'째로 */
const litAs = (led, size = 's', more = '') => { const c = [led && 'sct-led', led && size !== 'm' && `sct-led-${size}`, led && more].filter(Boolean).join(' '); return c ? ` class="${c}"` : ''; };
/** '컨디션 60 · 기분 59' → [{ name: '컨디션', value: '60' }, …]. 숫자로 안 끝나는 조각은 value가 null */
const statBits = (text) => String(text ?? '').split(' · ').map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^(.*\S)\s+([-+−]?\d\S*)$/.exec(x); return m ? { name: m[1], value: m[2] } : { name: x, value: null }; });

/** 앱(탭) 한 장의 본문 — 칸 → 업그레이드 → 단추 → 템플릿 차례. tplHtml = 이미 만든 템플릿 HTML */
function appBody(tab, ui, tplHtml) {
  let h = '';
  if (tab.panel) h += `<div data-sct-mount="${esc(tab.panel)}"></div>`;
  const pick = (s, c, cls, inner) => `<button type="button" class="${cls}${c.name === s.value ? ' sct-on' : ''}" data-sct-pick="${esc(s.var)}|${esc(c.name)}"${c.locked ? ` disabled title="${esc(c.lockReason || '아직 고를 수 없어요')}"` : ''}>${inner}</button>`;
  if (tab.slots.length && tab.view === 'board') {
    const open = tab.slots.find((s) => s.var === ui.slot) || (tab.slots.length === 1 ? tab.slots[0] : undefined);   // 칸이 하나뿐이면 늘 펴 둔다
    h += `<div class="sct-board">${tab.slots.map((s) => `<button type="button" class="sct-cell${s.bad ? ' sct-no' : ''}${s === open ? ' sct-sel' : ''}" data-sct-slot="${esc(s.var)}"><b>${esc(s.label)}</b><span${litAs(ui.led && !s.isEmpty, 's', 'sct-led-w')}>${esc(s.isEmpty ? '비움' : s.value)}</span>${s.say ? `<small>${esc(s.say)}</small>` : ''}</button>`).join('')}</div>`;
    h += `<h4 class="sct-pickhd">${open ? `${esc(open.label)} — 무엇으로 할까요?` : '칸을 누르면 고를 수 있어요'}</h4>`;
    if (open) {
      let shelf = null;   // 후보 묶음 제목 (v1.47.0) — 앞 후보와 다를 때만
      const headOf = (g) => { const out = g && g !== shelf ? `<h3 class="sct-group">${esc(g)}</h3>` : ''; shelf = g || null; return out; };
      h += '<div class="sct-picks">' + open.candidates.map((c) => headOf(c.group) + pick(open, c, 'sct-pick', `<b${litAs(ui.led && !c.locked, 's', 'sct-led-w')}>${c.locked ? '🔒 ' : ''}${esc(c.name)}</b>${c.locked && c.lockReason ? `<small>${esc(c.lockReason)}</small>` : c.note ? `<small>${esc(c.note)}</small>` : ''}`)).join('');
      if (ui.empty != null && !open.isEmpty && !open.keep) h += `<button type="button" class="sct-pick" data-sct-pick="${esc(open.var)}|${esc(ui.empty)}"><b>비우기</b></button>`;
      h += '</div>';
    }
  } else if (tab.slots.length) {
    h += `<div class="sct-grid">${tab.slots.map((s) => `<div class="sct-card"><h4${litAs(ui.led)}>${esc(s.label)}</h4><div class="sct-chips">${s.candidates.map((c) => pick(s, c, 'sct-chip', `${c.locked ? '🔒 ' : ''}${esc(c.name)}`)).join('')}`
      + `${ui.empty != null && !s.keep ? `<button type="button" class="sct-chip${s.isEmpty ? ' sct-on' : ''}" data-sct-pick="${esc(s.var)}|${esc(ui.empty)}">비움</button>` : ''}</div>${s.say ? `<small>${esc(s.say)}</small>` : ''}</div>`).join('')}</div>`;
  }
  const rows = tab.actions.filter((x) => !x.hidden).map((a) => {
    const why = a.disabled ? a.reason || '지금은 쓸 수 없어요' : '';
    return `<div class="sct-row"><div><h4${litAs(ui.led)}>${esc(a.title || a.label)}</h4>${a.note ? `<small>${esc(a.note)}</small>` : ''}${why && !a.note ? `<small>${esc(why)}</small>` : ''}</div>`
      + `<button type="button" class="sct-go${a.armed ? ' sct-armed' : ''}" data-sct-act="${esc(a.id)}"${a.disabled ? ` disabled title="${esc(why)}"` : ''}>${esc(a.armed ? '예약됨 · 취소' : a.button || (a.instant ? '하기' : '예약하기'))}</button></div>`;
  }).join('');
  if (tab.actFirst) h += rows;
  if (tab.items.length) {
    const unit = tab.points?.unit ?? '';
    let grouped = null;   // 묶음 제목 (v1.40.0) — 앞 항목과 다를 때만. 격자 안에서 한 줄을 다 쓴다
    h += `<div class="sct-grid">${tab.items.map((it) => {
      const head = it.group && it.group !== grouped ? `<h3 class="sct-group">${esc(it.group)}</h3>` : '';
      grouped = it.group || null;
      const pips = it.button ? '' : it.max != null && it.max <= 10 && ui.led ? `<span class="sct-dots" title="${it.level}단계">${Array.from({ length: it.max }, (_, i) => `<i${i < it.level ? ' class="sct-lamp"' : ''}></i>`).join('')}</span>`
        : it.max != null && it.max <= 10 ? `<span class="sct-pips" title="${it.level}단계">${'■'.repeat(Math.max(0, Math.min(it.max, it.level)))}${'□'.repeat(Math.max(0, it.max - it.level))}</span>` : `<span>Lv ${esc(it.level)}</span>`;
      const buy = it.maxed ? `<span class="sct-full">${it.button ? '더 담을 수 없어요' : '끝까지 올렸어요'}</span>`
        : `<button type="button" class="sct-go" data-sct-buy="${esc(it.var)}"${it.canBuy ? '' : ' disabled'}>${it.cost > 0 ? `${Number(it.cost).toLocaleString('en-US')}${esc(unit)} ` : ''}${esc(it.button || '올리기')}</button>`;
      return `${head}<div class="sct-card"><h4${litAs(ui.led)}>${it.icon ? esc(it.icon) + ' ' : ''}${esc(it.label)}</h4>${pips}${it.note ? `<small>${esc(it.note)}</small>` : ''}${!it.maxed && !it.canBuy && it.reason ? `<small>🔒 ${esc(it.reason)}</small>` : ''}${buy}</div>`;
    }).join('')}</div>`;
  }
  if (!tab.actFirst) h += rows;
  const tpl = tplHtml ? `<div class="sct-tpl">${tplHtml}</div>` : '';
  return tab.top ? tpl + h : h + tpl;
}

/**
 * 태블릿 한 벌. view = party.partyView 결과, ui = { tab, slot, notice, tpl(탭 → HTML) }.
 * tab이 null이거나 지금 숨은 탭이면 홈.
 */
function renderTabletHtml(view, ui = {}) {
  const led = view.led ? ' sct-led sct-led-s' : '';   // 💡 party.led — 제목 · 이름 · 숫자는 도트로, 카드는 전광판 판으로 (v1.34.0 제목만 → v1.36.0 전체)
  const home = view.home || { bar: [], right: '', todo: [] };
  const tab = view.tabs.find((t) => t.id === ui.tab) || null;
  // 앱 안의 탭 (v1.48.0) — under를 적은 탭은 홈에 없고, 큰 앱의 제목 옆 줄에서 오간다
  const inside = (id) => view.tabs.filter((t) => t.under === id), app = (tab?.under && view.tabs.find((t) => t.id === tab.under)) || tab;
  const total = (t) => inside(t.id).reduce((n, x) => n + (x.badge || 0), t.badge || 0);
  const pages = app && inside(app.id).length ? `<div class="sct-pages">${[app, ...inside(app.id)].map((t) => `<button type="button" class="sct-chip${t === tab ? ' sct-on' : ''}" data-sct-go="${esc(t.id)}">${esc(t.page || t.name)}</button>`).join('')}</div>` : '';
  const bar = `<div class="sct-bar">${home.bar.filter(Boolean).map((x, i) => (i ? `<span${i > 1 ? ' class="sct-min"' : ''}>${esc(x)}</span>` : `<b>${esc(x)}</b>`)).join('')}${home.right ? `<span class="sct-right${led}">${esc(home.right)}</span>` : ''}</div>`;
  let body;
  if (tab) {
    body = `<div class="sct-hd"><button type="button" class="sct-back" data-sct-go="${HOME}">‹ 홈</button><h2${led ? ` class="${led.trim()}"` : ''}>${esc(app.name)}</h2>${pages}${(tab.sub || app.sub) && tab.panel !== 'messenger' ? `<span>${esc(tab.sub || app.sub)}</span>` : ''}</div>`
      + (tab.note ? `<p class="sct-note">${esc(tab.note)}</p>` : '')
      + appBody(tab, { slot: ui.slot, empty: view.empty, led: !!led }, tab.template && ui.tpl ? ui.tpl(tab) : '');
  } else {
    const has = home.todoLabel != null;
    const todo = !has ? '' : `<div class="sct-todo"><h3${litAs(led)}>${esc(home.todoLabel)}</h3>${home.todo.length
      ? home.todo.map((t) => `<button type="button" class="sct-do sct-t-${TONES.includes(t.tone) ? t.tone : 'none'}"${t.tab ? ` data-sct-go="${esc(t.tab)}"` : ' disabled'}><i></i><span>${esc(t.text)}</span></button>`).join('')
      : `<span class="sct-full">${esc(home.todoDone)}</span>`}</div>`;
    body = `<div class="sct-home${has ? '' : ' sct-notodo'}">${todo}<div class="sct-apps">${view.tabs.filter((t) => !t.under).map((t) => `<button type="button" class="sct-app" data-sct-go="${esc(t.id)}"><i${litAs(led, 'l')}>${esc(t.icon || '📄')}</i>${esc(t.name)}${t.sub ? `<small>${esc(t.sub)}</small>` : ''}${total(t) > 0 ? `<u>${esc(total(t))}</u>` : ''}</button>`).join('')}</div></div>`;
  }
  return `<div class="sct${led ? ' sct-lit' : ''}" role="dialog" aria-label="${esc(view.label)}"><div class="sct-plate"><span>${esc(view.note || view.label)}</span><button type="button" class="sct-x" data-sct-close="1">✕ 닫기</button></div>`
    + `<div class="sct-scr">${bar}<div class="sct-view" data-sct-view="${esc(tab ? tab.id : HOME)}">${body}</div>${ui.notice ? `<div class="sct-notice" role="status">${esc(ui.notice)}</div>` : ''}</div></div>`;
}

// ── 검증 ── validate.js가 부른다. 여기 두는 까닭: AI 규격서가 validate.js 원문을 통째로 싣는다(128KB 상한, test-aischema)

/** 즉시 처리 액션 — 턴을 안 기다리니 턴에 기대는 것과 같이 못 쓴다 */
function validateInstant(a, p, err) {
  const clash = [a.check && 'check', a.dayClose === true && 'dayClose', a.fightEnd && 'fightEnd', a.offstage === true && 'offstage', a.keywords && 'keywords', a.mode === 'hold' && 'mode: hold'].filter(Boolean);
  if (clash.length) err(p + '.instant', `즉시 처리는 ${clash.join(' · ')}와(과) 같이 못 씁니다 — 턴이 돌 때 처리하는 기능입니다`);
  (a.effects || []).forEach((r, j) => {
    if (!r || (r.set == null && r.list == null)) err(`${p}.effects[${j}]`, '즉시 처리 액션의 효과는 set · list만 됩니다');
    else if (/\brand\s*\(/.test(JSON.stringify(r))) err(`${p}.effects[${j}]`, '즉시 처리 액션에는 rand()를 못 씁니다 — 굴림은 턴이 돌 때만 합니다');
  });
}

/** 탭에 적는 태블릿 칸들 */
function validateTab(t, p, { schema, slots, acts, varById, allIds, err, warn, checkExpr, checkTemplateRefs }) {
  const P = schema.party;
  const str = (k, max) => { if (t[k] != null && (typeof t[k] !== 'string' || (max && t[k].trim().length > max))) err(`${p}.${k}`, max ? `${k}은 이모지 한두 글자` : `${k}는 문자열이어야 함`); };
  const tplRef = (s, at) => { if (s == null) return; if (typeof s !== 'string') err(at, '문자열이어야 함'); else checkTemplateRefs(s, at, allIds, err); };
  str('icon', 8); tplRef(t.sub, `${p}.sub`);
  if (t.badge != null) checkExpr(t.badge, `${p}.badge`, allIds, err, { allowRand: false });
  if (t.top != null && typeof t.top !== 'boolean') err(`${p}.top`, 'top은 true/false — 판(template)을 칸 · 단추보다 위에');
  if (t.actFirst != null && typeof t.actFirst !== 'boolean') err(`${p}.actFirst`, 'actFirst는 true/false — 단추 줄을 항목(items)보다 위에');
  str('page');
  if (t.under != null) {
    const all = Array.isArray(P.tabs) ? P.tabs : [], up = all.find((x) => x && x.id != null && x.id === t.under);
    if (!up || up === t) err(`${p}.under`, `'${t.under}'은(는) 없는 탭 id — 어느 앱 안에 넣을지 그 앱의 id를 적으세요`);
    else if (up.under != null) err(`${p}.under`, `'${t.under}'도 다른 앱 안의 탭입니다 — 탭 안의 탭은 한 겹만`);
    if (P.nav !== 'apps') warn(`${p}.under`, "앱 안의 탭은 nav: 'apps'(태블릿)에서만 묶입니다");
  }
  if (t.view != null && t.view !== 'board') err(`${p}.view`, "view는 'board'(칸을 격자로)");
  if (t.panel != null) {
    if (!['schedule', 'map', 'messenger', 'stream', 'achievements', 'calendar', 'bonds', 'letters', 'gazette', 'arcade'].includes(t.panel)) err(`${p}.panel`, "panel은 'schedule'(📅 주간 일정) · 'map'(🗺️ 지도) · 'messenger'(💬 톡방) · 'stream'(📡 라이브 방송) · 'achievements'(🏅 업적) · 'calendar'(📅 달력) · 'bonds'(💞 관계) · 'letters'(💌 받은 편지) · 'gazette'(📰 주간 신문) · 'arcade'(🕹️ 놀이판)");
    else if (t.panel === 'letters') { if (!require('./papers').hasLetters(schema)) err(`${p}.panel`, "편지함에는 손편지가 필요합니다 — papers.items에 look: 'letter'인 것을 먼저 적으세요"); }
    else if (t.panel === 'messenger') { if (!Array.isArray(schema.messenger?.rooms) || !schema.messenger.rooms.length) err(`${p}.panel`, '톡방 앱에는 정해 둔 방(messenger.rooms)이 필요합니다'); }
    else if (!schema[t.panel]) err(`${p}.panel`, t.panel === 'stream' ? 'stream이 없습니다 — 라이브 방송을 먼저 적으세요' : t.panel === 'achievements' ? 'achievements가 없습니다 — 업적을 먼저 적으세요' : t.panel === 'map' ? 'map이 없습니다 — 지도를 먼저 만드세요' : t.panel === 'calendar' ? 'calendar가 없습니다 — 달력을 먼저 적으세요' : t.panel === 'bonds' ? 'bonds가 없습니다 — 관계 단계를 먼저 적으세요' : t.panel === 'gazette' ? 'gazette가 없습니다 — 주간 신문을 먼저 적으세요' : t.panel === 'arcade' ? 'arcade가 없습니다 — 놀이판을 먼저 적으세요' : 'schedule이 없습니다 — 주간 일정을 먼저 만드세요');
    if (P.nav !== 'apps') warn(`${p}.panel`, "panel은 nav: 'apps'에서만 보입니다");
  }
  (Array.isArray(t.items) ? t.items : []).forEach((it, i) => { if (P.nav === 'apps') tplRef(it?.note, `${p}.items[${i}].note`); tplRef(it?.inject, `${p}.items[${i}].inject`); if (it?.group != null && typeof it.group !== 'string') err(`${p}.items[${i}].group`, 'group은 묶음 제목 글');
    if (it?.button != null && (typeof it.button !== 'string' || !it.button.trim())) err(`${p}.items[${i}].button`, "button은 단추 글 — '사기'처럼. 적으면 단계 표시가 빠진다");
    if (it?.tally != null) { const d = varById[it.tally]; if (!d || d.type !== 'int') err(`${p}.items[${i}].tally`, 'tally는 쓴 돈을 모을 int 변수'); else if (it.tally === it.var || it.tally === (t.points ?? P.points)) err(`${p}.items[${i}].tally`, 'tally는 항목 변수 · 포인트 변수와 달라야 함'); } });
  slots.forEach((s, i) => { tplRef(s?.say, `${p}.slots[${i}].say`); if (s?.bad != null) checkExpr(s.bad, `${p}.slots[${i}].bad`, allIds, err, { allowRand: false });
    if (s?.showWhen != null) checkExpr(s.showWhen, `${p}.slots[${i}].showWhen`, allIds, err, { allowRand: false });
    if (s?.keep != null && typeof s.keep !== 'boolean') err(`${p}.slots[${i}].keep`, 'keep은 true/false — 비우기 없는 칸'); });
  const choices = (map, at, among, whose) => {
    if (map == null) return;
    if (typeof map !== 'object' || Array.isArray(map)) { err(at, 'choices는 { "후보": { note, when, lock } }'); return; }
    for (const [name, c] of Object.entries(map)) {
      const cp = `${at}.${name}`;
      if (!among.some((s) => varById[s?.var]?.enum?.includes(name))) warn(cp, `'${name}'이(가) 이 ${whose}의 후보에 없습니다`);
      if (!c || typeof c !== 'object') { err(cp, '객체여야 함'); continue; }
      tplRef(c.note, `${cp}.note`); tplRef(c.lock, `${cp}.lock`);
      if (c.group != null && typeof c.group !== 'string') err(`${cp}.group`, 'group은 묶음 제목 글');
      if (c.when != null) checkExpr(c.when, `${cp}.when`, allIds, err, { allowRand: false });
    }
  };
  choices(t.choices, `${p}.choices`, slots, '탭');
  slots.forEach((s, i) => choices(s?.choices, `${p}.slots[${i}].choices`, [s], '칸'));   // v1.45.0
  if (t.actionInfo != null) {
    if (typeof t.actionInfo !== 'object' || Array.isArray(t.actionInfo)) err(`${p}.actionInfo`, 'actionInfo는 { "액션 id": { title, note, button, showWhen } }');
    else for (const [id, c] of Object.entries(t.actionInfo)) {
      const cp = `${p}.actionInfo.${id}`;
      if (!acts.includes(id)) err(cp, `'${id}'는 이 탭의 actions에 없습니다`);
      for (const k of ['title', 'note', 'button']) tplRef(c?.[k], `${cp}.${k}`);
      if (c?.showWhen != null) checkExpr(c.showWhen, `${cp}.showWhen`, allIds, err, { allowRand: false });
    }
  }
}

/** party.home */
function validateHome(P, { tabIds, allIds, err, warn, checkExpr, checkTemplateRefs }) {
  if (P.led != null) {
    if (typeof P.led !== 'boolean') err('$.party.led', 'led는 true/false');
    else if (P.led && P.nav !== 'apps') warn('$.party.led', "전광판 제목은 nav: 'apps'(태블릿)에서만 보입니다");
  }
  if (P.home != null) {
    const H = P.home, ref = (s, at) => { if (s == null) return; if (typeof s !== 'string') err(at, '문자열이어야 함'); else checkTemplateRefs(s, at, allIds, err); };
    if (typeof H !== 'object' || Array.isArray(H)) err('$.party.home', 'home은 객체여야 함');
    else {
      if (P.nav !== 'apps') warn('$.party.home', "home은 nav: 'apps'에서만 보입니다");
      if (H.bar != null && !Array.isArray(H.bar)) err('$.party.home.bar', 'bar는 글 배열이어야 함');
      else (H.bar || []).forEach((s, i) => ref(s, `$.party.home.bar[${i}]`));
      ref(H.right, '$.party.home.right');
      if (H.todo != null && !Array.isArray(H.todo)) err('$.party.home.todo', 'todo는 배열이어야 함');
      else (H.todo || []).forEach((x, i) => {
        const at = `$.party.home.todo[${i}]`;
        if (!x || typeof x !== 'object' || typeof x.text !== 'string') { err(at, 'text(글)가 필요함'); return; }
        ref(x.text, `${at}.text`);
        if (x.when != null) checkExpr(x.when, `${at}.when`, allIds, err, { allowRand: false });
        if (x.tab != null && !tabIds.has(x.tab)) err(`${at}.tab`, `'${x.tab}'은(는) 없는 탭 id`);
        if (x.tone != null && !['bad', 'warn', 'ok'].includes(x.tone)) err(`${at}.tone`, 'tone은 bad · warn · ok');
      });
    }
  }
}

module.exports = { TABLET_CSS, HOME, TONES, renderTabletHtml, validateInstant, validateTab, validateHome, statBits };
