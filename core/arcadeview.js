// 🕹️ 놀이판 — 태블릿 앱의 그림 (v1.79.0). 규칙은 arcade.js, 판 자체의 화면은 playroomview.js · playwatchview.js.
//
// 여기는 판을 고르는 화면과, 판이 벌어지는 동안의 틀만 그린다. 어댑터가 끼우고 위임 클릭(data-arc-*)을 받는다.
// 못 하는 것도 숨기지 않는다 — 단추를 잠그고 까닭을 그 아래에 적는다.

const H = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WAYS = [['play', '같이 하기'], ['stand', '대타 맡기기'], ['watch', '구경하기']];

const ARCADE_CSS = `
#sc-game .arc{display:flex;flex-direction:column;gap:12px}
#sc-game .arc-now{padding:13px 16px;border-radius:12px;background:var(--sct-card)}#sc-game .arc-now b{font-size:16px}#sc-game .arc-now p{margin:4px 0 0;color:var(--sct-dim);font-size:13.5px}#sc-game .arc-now.arc-shut b{color:var(--sct-warn)}
#sc-game .arc-games{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
#sc-game .arc-g{display:flex;flex-direction:column;gap:8px;padding:13px 15px;border-radius:12px;background:var(--sct-card)}#sc-game .arc-g h4{margin:0;font-size:16px}#sc-game .arc-g small{color:var(--sct-dim);font-size:13px}
#sc-game .arc-ways{display:flex;flex-wrap:wrap;gap:7px;margin-top:auto}#sc-game .arc-ways .sct-go{flex:1 1 auto;padding:9px 12px}
#sc-game .arc-why{margin:0;color:var(--sct-warn);font-size:12.5px;line-height:1.4}
#sc-game .arc-opt{display:flex;flex-wrap:wrap;align-items:center;gap:7px;padding:10px 14px;border-radius:12px;background:var(--sct-card)}#sc-game .arc-opt>span{color:var(--sct-dim);font-size:13.5px;margin-right:3px}
#sc-game .arc-last{padding:11px 15px;border-radius:12px;background:var(--sct-card);border-left:3px solid var(--sct-ok)}#sc-game .arc-last small{display:block;color:var(--sct-dim);font-size:12.5px}
#sc-game .arc h3{margin:6px 0 0;color:var(--sct-dim);font-size:14px;font-weight:600}
#sc-game .arc-shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px}
#sc-game .arc-it{display:flex;gap:10px;align-items:center;padding:9px 12px;border-radius:10px;background:var(--sct-card);min-width:0}#sc-game .arc-it i{font-style:normal;font-size:22px;line-height:1}#sc-game .arc-it b,#sc-game .arc-it small{display:block}#sc-game .arc-it small{color:var(--sct-dim);font-size:12.5px;overflow-wrap:anywhere}
#sc-game .arc-it.arc-no{opacity:.5}#sc-game .arc-it.arc-on{box-shadow:inset 0 0 0 1px var(--sct-accent)}
#sc-game .arc-tally{display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--sct-dim);font-size:13.5px}#sc-game .arc-tally b{color:var(--sct-ink)}
#sc-game .arc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:10px}#sc-game .arc-bar span{color:var(--sct-warn);font-size:13px}#sc-game .arc-stage{min-height:200px}
@media (max-width:640px){#sc-game .arc-games{grid-template-columns:1fr}#sc-game .arc-shelf{grid-template-columns:1fr 1fr}}
`.trim();

/** 종목 한 장 — 세 가지 방법의 단추. 잠긴 단추는 까닭을 아래에 모아 적는다 */
function gameCard(g) {
  const ways = WAYS.filter(([k]) => g[k]), whys = [...new Set(ways.filter(([k]) => !g[k].ok).map(([k]) => g[k].why))];
  // 게임기는 끼어도 저절로 움직인다 — 단추 이름으로 알린다
  const label = (k, t) => (g.kind === 'watch' && k === 'play' ? '끼어서 보기' : t);
  return `<div class="arc-g"><div><h4>${H(g.name)}</h4><small>${H(g.note)} · ${g.seats[0] === g.seats[1] ? `${g.seats[0]}명` : `${g.seats[0]}~${g.seats[1]}명`}${g.kind === 'watch' ? ' · 저절로 겨뤄요' : ''}</small></div>`
    + `<div class="arc-ways">${ways.map(([k, t]) => `<button class="sct-go" data-arc-go="${H(g.id)}|${k}"${g[k].ok ? '' : ` disabled title="${H(g[k].why)}"`}>${H(label(k, t))}</button>`).join('')}</div>`
    + whys.map((w) => `<p class="arc-why">🔒 ${H(w)}</p>`).join('') + '</div>';
}

/**
 * 판을 고르는 화면.
 * @param view arcade.arcadeView의 것
 * @param ui { rival 고른 상대, fit 고른 함대, note 알림 한 줄 }
 */
function appHtml(view, ui = {}) {
  const who = view.players.join(' · '), duo = view.open && view.invited && view.players.length > 1 && view.games.some((g) => g.seats[1] === 2);
  const fleet = view.open && view.invited && view.games.some((g) => g.id === 'fleet'), rival = view.players.includes(ui.rival) ? ui.rival : view.players[0];
  const head = view.open
    ? `<div class="arc-now"><b>${H([view.item, who].filter(Boolean).join(' — ') || view.label)}</b><p>${view.invited ? `${H(view.me)}도 낄 수 있어요. 직접 하기 어려우면 대타를 맡기면 대신 둬 줘요.` : '이번 판은 구경만 할 수 있어요.'}${view.n ? ` · 오늘 ${view.n}판 했어요` : ''}</p></div>`
    : `<div class="arc-now arc-shut"><b>🔒 ${H(view.closed)}</b></div>`;
  return `<div class="arc">${ui.note ? `<div class="sct-notice">${H(ui.note)}</div>` : ''}${head}`
    + (view.games.length ? `<div class="arc-games">${view.games.map(gameCard).join('')}</div>` : '')
    + view.plain.map((x) => `<div class="arc-now"><b>${H(x.icon)} ${H(x.name)}</b><p>${H(x.note)}</p></div>`).join('')
    + (duo ? `<div class="arc-opt"><span>둘이 하는 판의 내 상대</span>${view.players.map((n) => `<button class="sct-chip${n === rival ? ' sct-on' : ''}" data-arc-rival="${H(n)}">${H(n)}</button>`).join('')}</div>` : '')
    + (fleet ? `<div class="arc-opt"><span>함대전에 끼면 내 함대</span>${view.fits.map((f) => `<button class="sct-chip${f === (ui.fit || view.fits[0]) ? ' sct-on' : ''}" data-arc-fit="${H(f)}">${H(f)}</button>`).join('')}</div>` : '')
    + (view.last ? `<div class="arc-last"><small>${view.tells ? '방금 끝난 판 — 다음 글에 실려요' : '방금 끝난 판'}</small>${H(view.last.line)}</div>` : '')
    + `<h3>가진 것</h3><div class="arc-shelf">${view.shelf.map((x) => `<div class="arc-it${x.own ? '' : ' arc-no'}${x.today ? ' arc-on' : ''}"><i>${H(x.icon)}</i><span><b>${H(x.name)}</b><small>${x.own ? H(x.games.join(' · ') || x.note) : '🔒 아직 없어요'}</small></span></div>`).join('')}</div>`
    + (view.tally.length ? `<h3>전적</h3><div class="arc-tally">${view.tally.map((r) => `<span><b>${H(r.name)}</b> ${r.all}판 ${r.win}승</span>`).join('')}</div>` : '')
    + '</div>';
}

/** 판이 벌어지는 동안의 틀 — 어댑터가 data-arc-stage 안에 판의 상자를 끼운다 */
function stageHtml(ui = {}) {
  return `<div class="arc"><div class="arc-bar"><button class="sct-back" data-arc-leave>‹ 판 고르기</button>${ui.note ? `<span>${H(ui.note)}</span>` : ''}</div><div class="arc-stage" data-arc-stage></div></div>`;
}

module.exports = { ARCADE_CSS, appHtml, stageHtml };
