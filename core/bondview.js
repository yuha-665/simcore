// 💞 관계 단계 — 인연 앱의 그림 (v1.67.0). 규칙은 bond.js, 단계가 오른 카드는 paperview.js(look 'bond'). 설계: docs/design-바이오로이드-인연.md
//   · 초상은 카드의 그림 한 장을 얼굴만 보이게 놓는다 — 두 눈 사이(x · y %)가 동그라미의 가운데, 위에서 44%에 온다. 그림은 어댑터가 나중에 채운다(data-bnd-img).
//   · 단계의 색은 몇 단계든 처음에서 끝까지 다섯 빛으로 나눈다(tint).

const TINTS = ['#a9bbdc', '#7fd8bd', '#ffc777', '#ff9cc3', '#ff6f91'];
/** 몇 번째 빛인가 — 0 첫 단계 … 4 마지막 단계 */
const tint = (at, n) => Math.max(0, Math.min(TINTS.length - 1, Math.round(at / Math.max(1, n - 1) * (TINTS.length - 1))));
const H = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => Math.max(0, Math.min(100, b > 0 ? a / b * 100 : 0)).toFixed(1);

function personHtml(x, view, aim) {
  const { stages, top, icon } = view.cfg, n = stages.length;
  const track = stages.map((s, i) => `<li class="${i < x.at ? 'bnd-past' : i === x.at ? 'bnd-now' : 'bnd-yet'} bnd-c${tint(i, n)}">${H(s.name)}</li>`).join('');
  const go = x.asked ? `<button type="button" class="bnd-go bnd-set" data-bnd-ask="${H(x.id)}">다음 입력에 시작 · 취소</button>`
    : x.full ? `<button type="button" class="bnd-go" data-bnd-ask="${H(x.id)}"${x.can ? '' : ' disabled'}>${H(icon)} ${x.can ? '둘이 이야기하기' : '지금은 만날 수 없어요'}</button>` : '';
  return `<section class="bnd-p bnd-c${tint(x.at, n)}${x.full ? ' bnd-full' : ''}${x.last ? ' bnd-last' : ''}${aim === x.id ? ' bnd-aim' : ''}" data-bnd="${H(x.id)}">`
    + `<div class="bnd-face"><span>${H([...x.name][0] || '')}</span>${x.img ? `<img alt="" data-bnd-img="${H(x.img)}" style="display:none;left:50%;top:44%;transform:translate(-${x.x.toFixed(1)}%,-${x.y.toFixed(1)}%)">` : ''}</div>`
    + `<div class="bnd-tx"><div class="bnd-h"><b>${H(x.name)}</b><span class="bnd-st">${H(x.stage.name)}</span><em>${x.last ? `${H(icon)} ${x.v}` : `${x.v} / ${top}`}</em></div>`
    + `<div class="bnd-bar"><i style="width:${pct(x.v, top)}%"></i></div><ol class="bnd-tr">${track}</ol>`
    + (x.stage.note ? `<div class="bnd-no">${H(x.stage.note)}</div>` : '')
    + (x.full ? '<div class="bnd-nx">마음이 가득 찼어요. 할 이야기가 있는 눈치예요.</div>' : x.next ? `<div class="bnd-nx">다음 <b>${H(x.next.name)}</b>${x.next.opens ? ` — ${H(x.next.opens)}` : ''}</div>` : '')
    + (x.today && !x.full && !x.last ? `<div class="bnd-td">${x.today.n ? `오늘 대화로 ${x.today.n} 올랐어요 · 하루 ${x.today.of}까지` : `대화로는 하루 ${x.today.of}까지 올라요`}</div>` : '') + go + '</div></section>';
}

/** 인연 앱. view = bond.bondView, aim = 무대에서 부른 사람의 id (v1.68.0) — 그 칸이 반짝인다 */
function appHtml(view, aim = null) {
  if (!view.people.length) return '<div class="bnd"><p class="bnd-hint">아직 아무도 없어요.</p></div>';
  return `<div class="bnd"><p class="bnd-hint">마음이 가득 차면 둘만의 장면을 할 수 있어요. 그 장면이 끝나면 다음 단계로 넘어가요. 오른 단계는 내려가지 않아요.</p><div class="bnd-grid">${view.people.map((x) => personHtml(x, view, aim)).join('')}</div></div>`;
}

const APP_CSS = `
#sc-game .bnd{--bl:var(--sct-line,#2f3e60);--bd:var(--sct-dim,#a0aec8);color-scheme:only dark;color:var(--sct-ink,#eef2fa);font-size:14px;line-height:1.5;word-break:keep-all}
${TINTS.map((c, i) => `#sc-game .bnd-c${i}{--bc:${c}}`).join('')}
#sc-game .bnd-hint{margin:0 0 14px;color:var(--bd)}#sc-game .bnd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:12px}
#sc-game .bnd-p{display:flex;gap:15px;padding:15px;border:1px solid var(--bl);border-radius:12px;background:linear-gradient(150deg,color-mix(in srgb,var(--bc) 13%,transparent),transparent 58%),var(--sct-board,#0b1326)}
#sc-game .bnd-p.bnd-full{border-color:var(--bc);box-shadow:0 0 20px color-mix(in srgb,var(--bc) 32%,transparent)}
#sc-game .bnd-aim{animation:bnd-aim 1.1s ease-out 2}@keyframes bnd-aim{0%,100%{outline:0 solid transparent}35%{outline:4px solid color-mix(in srgb,var(--bc) 70%,transparent)}}
#sc-game .bnd-face{position:relative;flex:0 0 84px;width:84px;height:84px;overflow:hidden;border-radius:50%;background:#17213c;box-shadow:0 0 0 3px var(--bc);color:var(--bc);font-size:32px;font-weight:700;line-height:84px;text-align:center}#sc-game .bnd-face img{position:absolute;width:176px;height:auto;max-width:none}
#sc-game .bnd-tx{flex:1;min-width:0}#sc-game .bnd-h{display:flex;align-items:baseline;gap:9px}#sc-game .bnd-h b{font-size:17px}#sc-game .bnd-st{flex:none;color:var(--bc);font-size:15px;font-weight:700}#sc-game .bnd-h em{flex:none;margin-left:auto;white-space:nowrap;color:var(--bd);font-style:normal;font-variant-numeric:tabular-nums}
#sc-game .bnd-bar{height:8px;margin:7px 0 9px;overflow:hidden;border-radius:5px;background:rgba(255,255,255,.11)}#sc-game .bnd-bar i{display:block;height:100%;border-radius:5px;background:var(--bc)}
#sc-game .bnd-tr{display:flex;margin:0 0 9px;padding:0;list-style:none}#sc-game .bnd-tr li{position:relative;flex:1;padding-top:14px;color:var(--bd);font-size:12.5px;text-align:center}#sc-game .bnd-tr li::before{content:"";position:absolute;z-index:1;left:50%;top:0;width:9px;height:9px;margin-left:-4.5px;border-radius:50%;background:#26345a}#sc-game .bnd-tr li+li::after{content:"";position:absolute;left:-50%;top:3.5px;width:100%;height:2px;background:#26345a}
#sc-game .bnd-tr :is(.bnd-past,.bnd-now)::before,#sc-game .bnd-tr li+:is(.bnd-past,.bnd-now)::after{background:var(--bc)}#sc-game .bnd-tr .bnd-now{color:var(--bc);font-weight:700}#sc-game .bnd-tr .bnd-now::before{box-shadow:0 0 0 3px color-mix(in srgb,var(--bc) 35%,transparent)}
#sc-game .bnd-nx{color:var(--bd)}#sc-game .bnd-nx b{color:var(--sct-ink,#eef2fa)}#sc-game .bnd-full .bnd-nx{color:var(--bc)}#sc-game .bnd-td{color:var(--bd);font-size:13px}
#sc-game .bnd button.bnd-go{display:block;box-sizing:border-box;width:100%;text-align:center;min-height:44px;margin-top:10px;padding:9px 14px;border:1px solid var(--bc);border-radius:9px;background:var(--bc);color:#2a1020;font:inherit;font-size:15px;font-weight:700;cursor:pointer}#sc-game .bnd button.bnd-go.bnd-set{background:transparent;color:var(--bc)}#sc-game .bnd button.bnd-go:disabled{border-color:var(--bl);background:transparent;color:var(--bd);cursor:default}
@media (max-width:640px){#sc-game .bnd-p{padding:12px;gap:12px}#sc-game .bnd-face{flex-basis:66px;width:66px;height:66px;font-size:26px;line-height:66px}#sc-game .bnd-face img{width:138px}}
`.trim();

module.exports = { TINTS, tint, appHtml, APP_CSS };
