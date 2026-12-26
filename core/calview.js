// 📅 달력 — 그림 (v1.65.0). 달 · 한 해 두 화면. 규칙은 calendar.js. 설계: docs/design-달력.md §5, 모양: 바이오로이드/시안/달력-시안.html
//   태블릿의 앱과 따로 뜨는 패널이 같은 HTML을 쓴다. 클릭은 어댑터(calBody)가 data-scy-*로 받는다. 색은 태블릿의 --sct-*를 물려받고, 없으면 여기 값.
//   값은 전부 esc를 거친다.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KIND = { festival: '축제', holiday: '휴일', birthday: '생일', small: '기념일' };
const btn = (attr, text, cls = '', more = '') => `<button type="button" class="scy-b${cls}" ${attr}${more}>${text}</button>`;
const led = (text) => `<b class="sct-led sct-led-s">${esc(text)}</b>`;
const nameTag = (k, icon, text) => `<span class="scy-nm scy-k-${k}">${esc(icon)}<span> ${esc(text)}</span></span>`;

function monthHtml(v) {
  const m = v.month, last = m.weekdays.length;
  let h = m.weekdays.map((w, i) => `<span class="scy-wd${i === last - 1 ? ' scy-sun' : i === last - 2 ? ' scy-sat' : ''}">${esc(w)}</span>`).join('') + '<span class="scy-no"></span>'.repeat(m.lead);
  m.cells.forEach((c, i) => {
    const big = c.marks.filter((x) => x.type), rest = c.marks.filter((x) => x.kind === 'plan' || x.kind === 'due' || (x.kind === 'mark' && !x.type)), small = c.marks.filter((x) => x.kind === 'count'), L = c.lead, ahead = c.day - v.today;
    const names = [...big.map((x) => nameTag(x.type, x.icon, x.label)), ...rest.map((x) => nameTag(x.kind, x.kind === 'plan' ? '📝' : x.kind === 'due' ? '⏳' : '📌', x.label))];
    const cls = `scy-d${c.weekday === last - 1 ? ' scy-sun' : ''}${big[0] && !big[0].first ? ` scy-is-${big[0].type}` : ''}${ahead < 0 ? ' scy-past' : ''}${c.today ? ' scy-today' : ''}${v.sel === c ? ' scy-sel' : ''}`;
    const band = L ? `<span class="scy-rb${L.head ? ' scy-ra' : ''}${L.tail ? ' scy-rz' : ''}">${L.head || c.weekday === 0 || i === 0 ? `${esc(L.icon ?? '📈')}<span> ${esc(L.label)}</span>` : L.peak ? esc(L.peakSay) : ''}</span>` : '';
    h += `<button type="button" class="${cls}" data-scy-day="${c.dom}" aria-label="${esc([`${m.month}월 ${c.dom}일`, ...c.marks.map((x) => x.label)].join(' '))}"><span class="scy-n">${c.dom}<i>${esc(c.peek)}</i></span>${names.slice(0, L ? 1 : 2).join('')}${band}<span class="scy-au">${small.map((x) => esc(x.icon)).join('')}${names.length > (L ? 1 : 2) ? ' ＋' : ''}</span></button>`;
  });
  const legend = [...v.kinds.map((k) => `<span class="scy-k-${k}"><i></i>${KIND[k]}</span>`), ...(v.hasLead ? ['<span class="scy-k-lead"><i></i>대목</span>'] : []), ...(m.canRegister ? ['<span class="scy-k-plan"><i></i>약속</span>'] : []), ...v.counts.map((k) => `<span>${esc(k.icon)} ${esc(k.label)}</span>`)];
  return `<div class="scy-two"><div><div class="scy-mon">${h}</div><div class="scy-lg">${legend.join('')}</div></div>${sideHtml(v)}</div>`;
}
function sideHtml(v) {
  const m = v.month, c = v.sel, n = c.day - v.today, big = c.marks.filter((x) => x.type), L = c.lead;
  const row = (icon, text, cls = '', tail = '') => `<li${cls ? ` class="${cls}"` : ''}><span>${esc(icon)}</span><div>${esc(text)}</div>${tail}</li>`;
  const rows = [...(L && (!L.tail || L.only) ? [row(L.icon ?? '📈', `${L.label}${L.note ? ` — ${L.note}` : ''}`, 'scy-k-lead')] : []),
    ...c.marks.filter((x) => !x.type).map((x) => (x.kind === 'plan' ? row('📝', x.label, 'scy-k-plan', x.held ? '' : `<button type="button" class="scy-x" data-scy-del="${esc(x.item)}" aria-label="${esc(x.label)} 지우기">✕</button>`) : row(x.kind === 'count' ? x.icon || '•' : x.kind === 'due' ? '⏳' : '📌', `${x.label}${x.from ? ` (${x.from})` : ''}${x.note ? ` — ${x.note}` : ''}${x.held ? ` — 취소는 ${x.held}에서` : ''}`)))];
  return `<div class="scy-sd"><div class="scy-dt">${led(`${m.month}월 ${c.dom}일 ${m.weekdays[c.weekday]}`)}<small>${n === 0 ? '오늘' : n > 0 ? `${n}일 뒤` : `${-n}일 전`}</small></div>`
    + big.map((x) => `<div class="scy-bx scy-k-${x.type}"><h4><span class="scy-tg">${KIND[x.type]}</span>${esc(x.icon)} ${esc(x.label)}</h4>${x.of > 1 ? `<small>${x.of}일 연휴의 ${x.no}일째</small>` : ''}${x.note ? `<p>${esc(x.note)}</p>` : ''}${x.perks?.length ? `<ul>${x.perks.map((t) => row('◆', t, 'scy-good')).join('')}</ul>` : ''}</div>`).join('')
    + (rows.length ? `<ul>${rows.join('')}</ul>` : big.length ? '' : '<p class="scy-mt">아무 일도 없는 날이에요.</p>')
    + `<div class="scy-ad">${v.picks.length ? `<div>${v.picks.map((p) => btn(`data-scy-pick="${p.i}"`, `${esc(p.icon)} ${esc(p.label)}${p.on ? ' 지우기' : '로 정하기'}`, p.on ? ' scy-on' : '', p.at && !p.on ? ` title="지금은 ${esc(p.at)}"` : '')).join('')}</div>` : ''}`
    + `${m.canRegister && n >= 0 ? `<div><input class="scy-in" maxlength="40" placeholder="약속 적기 — 예: 온천 가기" aria-label="약속 적기" value="${esc(v.draft ?? '')}">${btn('data-scy-add', '적기', ' scy-go')}</div>` : ''}</div></div>`;
}
function yearHtml(y) {
  return `<div class="scy-yr">${y.months.map((m, i) => `<button type="button" class="scy-ym${m.now ? ' scy-today' : ''}${m.past ? ' scy-past' : ''}" data-scy-ym="${m.year},${m.month}"><span class="scy-mt">${led(`${m.month}월`)}${i === 0 || m.month === 1 ? ` ${m.year}년` : ''}</span>${m.items.map((x) => `<span class="scy-yi scy-k-${x.type}"><i>${x.dom}</i>${esc(x.icon)} ${esc(x.label)}${x.of > 1 ? ` ${x.of}일` : ''}${x.lead ? `<em> · ${esc(x.lead)}</em>` : ''}</span>`).join('')}</button>`).join('')}</div>`;
}
/** v = calendar.calView(…) + draft, year = calendar.yearView(…)(한 해를 볼 때만) */
function calHtml(v, year = null) {
  const m = v.month, at = (o) => `data-scy-ym="${o.year},${o.month}"`, tab = (k, text, on) => btn(`data-scy-mode="${k}"`, text, on ? ' scy-on' : '', ` aria-pressed="${on}"`);
  return `<div class="scy"><div class="scy-top">${year ? '' : `<div>${btn(at(m.prev), '◀', '', ' aria-label="앞 달"')}<span class="scy-ml">${led(m.label)}</span>${btn(at(m.next), '▶', '', ' aria-label="다음 달"')}${btn('data-scy-now', '오늘')}</div>`}<div>${tab('month', '달', !year)}${tab('year', '한 해', !!year)}</div></div>`
    + `${v.strip ? `<div class="scy-next">${led(v.strip.text)}${v.strip.note ? `<small>${esc(v.strip.note)}</small>` : ''}</div>` : ''}${year ? yearHtml(year) : monthHtml(v)}</div>`;
}

const G = '#sc-game .scy';
const CAL_CSS = [
  `${G}{--card:var(--sct-card,#1a2540);--deep:var(--sct-bar,#0b1120);--line:var(--sct-line,#2f3e60);--ink:var(--sct-ink,#eef2fa);--dim:var(--sct-dim,#a0aec8);--hot:var(--sct-accent,#8fb4ff);--warn:var(--sct-warn,#ffd98a);color:var(--ink);font-size:15px;line-height:1.55;word-break:keep-all}`,
  `${G} button{font:inherit;color:inherit;cursor:pointer;margin:0}`, `${G} button:focus-visible{outline:2px solid var(--hot);outline-offset:2px}`, `${G} i,${G} em{font-style:normal}`,
  ...[['festival', '#ffc95e'], ['holiday', '#ff9aa8'], ['birthday', '#ff9fdc'], ['small', '#b7a4ff'], ['lead', '#6fd3c4'], ['plan', '#9cc2ff'], ['due', '#ffdf9e'], ['mark', '#cdd8f3']].map(([k, c]) => `${G} .scy-k-${k}{--k:${c}}`),
  `${G} .scy-top{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px 16px;margin-bottom:9px}`, `${G} .scy-top>div{display:flex;align-items:center;gap:8px}`, `${G} .scy-top>div:first-child:not(:last-child){margin-right:auto}`, `${G} .scy-ml{min-width:8.5em;text-align:center;font-size:18px;font-weight:700}`,
  `${G} .scy-b{padding:7px 14px;border:0;border-radius:8px;background:var(--card);white-space:nowrap}`, `${G} .scy-b:hover{color:var(--hot)}`, `${G} .scy-b.scy-on{background:#2b2413;color:var(--warn);box-shadow:inset 0 0 0 1px var(--warn)}`, `${G} .scy-b.scy-go{background:var(--sct-btn,linear-gradient(#4a78dc,#345fc0));color:var(--sct-btn-ink,#fff);font-weight:700}`,
  `${G} .scy-next{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin-bottom:9px;padding:6px 14px;border-radius:10px;background:var(--deep);box-shadow:inset 0 0 0 1px var(--line)}`, `${G} .scy-next b{color:var(--warn);font-size:18px}`, `${G} .scy-next small{color:var(--dim);font-size:13.5px}`,
  `${G} .scy-two{display:grid;grid-template-columns:minmax(0,1fr) 318px;gap:14px}`, `${G} .scy-mon{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px 5px}`, `${G} .scy-wd{text-align:center;color:var(--dim);font-size:13px;font-weight:600}`, `${G} .scy-wd.scy-sat{color:#ffc95e}`, `${G} .scy-wd.scy-sun{color:#ff9aa8}`,
  `${G} .scy-d{position:relative;display:flex;flex-direction:column;gap:1px;height:76px;padding:4px 7px;border:1px solid transparent;border-radius:9px;background:var(--card);text-align:left}`, `${G} .scy-d:hover{border-color:var(--hot)}`, `${G} .scy-d.scy-past{opacity:.45}`,
  `${G} .scy-n{display:flex;justify-content:space-between;align-items:center;font-size:16.5px;line-height:1.25;font-variant-numeric:tabular-nums}`, `${G} .scy-n i{font-size:14px}`, `${G} .scy-d.scy-sun .scy-n,${G} .scy-is-holiday .scy-n{color:#ff9aa8}`,
  `${G} .scy-nm{display:block;overflow:hidden;color:var(--k);font-size:13px;font-weight:700;line-height:1.3;white-space:nowrap;text-overflow:ellipsis}`, `${G} .scy-au{margin-top:auto;overflow:hidden;font-size:11px;line-height:1.15;letter-spacing:1px;white-space:nowrap}`,
  `${G} .scy-is-festival{background:linear-gradient(165deg,#4a3410,#20264f 78%);box-shadow:inset 0 0 0 1px #8a6a26}`, `${G} .scy-is-holiday{background:linear-gradient(165deg,#451c33,#1b2756 78%);box-shadow:inset 0 0 0 1px #7c3b58}`, `${G} .scy-is-birthday{background:linear-gradient(165deg,#43204a,#1b2756 78%);box-shadow:inset 0 0 0 1px #7d4482}`,
  `${G} .scy-d.scy-today,${G} .scy-ym.scy-today{box-shadow:0 0 0 2px var(--warn),0 0 16px rgba(255,217,138,.35)}`, `${G} .scy-d.scy-sel{border-color:#fff}`,
  `${G} .scy-rb{position:absolute;z-index:1;left:-3px;right:-3px;bottom:16px;height:15px;padding:0 7px;overflow:hidden;background:linear-gradient(#1d6a61,#124842);color:#c9fff5;font-size:11px;font-weight:700;line-height:15px;white-space:nowrap;pointer-events:none}`, `${G} .scy-rb.scy-ra{left:3px;border-radius:9px 0 0 9px}`, `${G} .scy-rb.scy-rz{right:3px;border-radius:0 9px 9px 0}`, `${G} .scy-rb.scy-ra.scy-rz{border-radius:9px}`, `${G} .scy-d:nth-child(7n) .scy-rb{right:0}`, `${G} .scy-d:nth-child(7n+1) .scy-rb{left:0}`,
  `${G} .scy-lg{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:10px;color:var(--dim);font-size:13px}`, `${G} .scy-lg i{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:3px;background:var(--k)}`,
  `${G} .scy-sd{display:flex;flex-direction:column;gap:9px;padding:14px 16px;border-radius:12px;background:var(--deep);box-shadow:inset 0 0 0 1px var(--line)}`, `${G} .scy-dt b{color:var(--hot);font-size:19px}`, `${G} .scy-dt small{margin-left:9px;color:var(--dim);font-size:13.5px;font-weight:600}`,
  `${G} .scy-bx h4{display:block;margin:0;color:var(--k);font-size:18px;line-height:1.4}`, `${G} .scy-bx small{color:var(--dim)}`, `${G} .scy-bx p{margin:6px 0 8px;color:var(--ink)}`, `${G} .scy-tg{display:inline-block;margin-right:7px;padding:1px 9px;border-radius:99px;background:var(--k);color:#161007;font-size:12.5px;font-weight:800;vertical-align:2px}`,
  `${G} .scy-sd ul{margin:0;padding:0;list-style:none}`, `${G} .scy-sd li{display:flex;align-items:flex-start;gap:9px;margin:0;padding:6px 0;border-top:1px solid var(--line);color:var(--k,var(--ink));font-size:14.5px;line-height:1.5}`, `${G} .scy-sd li div{flex:1}`, `${G} .scy-sd li.scy-good{color:var(--sct-ok,#8fd6b4)}`, `${G} .scy-x{padding:0 8px;border:0;background:none;color:var(--dim)}`, `${G} .scy-mt{margin:0;color:var(--dim)}`,
  `${G} .scy-ad{display:grid;gap:8px;margin-top:auto;padding-top:8px}`, `${G} .scy-ad>div{display:flex;flex-wrap:wrap;gap:7px}`, `${G} .scy-ad .scy-b:not(.scy-go):not(.scy-on){background:var(--sct-chip,#24314f);box-shadow:inset 0 0 0 1px var(--line)}`, `${G} .scy-in{flex:1;min-width:0;box-sizing:border-box;padding:7px 11px;border:1px solid var(--line);border-radius:8px;background:var(--sct-screen,#101828);color:var(--ink);font:inherit}`,
  `${G} .scy-yr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}`, `${G} .scy-ym{display:flex;flex-direction:column;min-height:138px;padding:8px 12px 7px;border:1px solid transparent;border-radius:10px;background:var(--card);text-align:left}`, `${G} .scy-ym:hover{border-color:var(--hot)}`, `${G} .scy-ym.scy-past{opacity:.62}`, `${G} .scy-ym .scy-mt{margin-bottom:3px;font-size:12.5px;font-weight:600}`, `${G} .scy-ym b{color:var(--hot);font-size:16.5px}`,
  `${G} .scy-yi{display:block;overflow:hidden;color:var(--k);font-size:13.5px;line-height:1.6;white-space:nowrap;text-overflow:ellipsis}`, `${G} .scy-yi i{display:inline-block;width:1.5em;margin-right:7px;color:var(--dim);text-align:right;font-variant-numeric:tabular-nums}`, `${G} .scy-yi em{color:#6fd3c4}`,
  `@media (max-width:900px){${G} .scy-two{grid-template-columns:1fr}${G} .scy-yr{grid-template-columns:repeat(2,minmax(0,1fr))}}`,
  `@media (max-width:640px){${G} .scy-mon{gap:3px}${G} .scy-d{height:64px;padding:3px 4px}${G} .scy-n{font-size:14px}${G} .scy-n i{font-size:11px}${G} .scy-nm{font-size:15px;line-height:1.2;overflow:visible;text-overflow:clip}${G} .scy-nm span,${G} .scy-rb span{display:none}${G} .scy-au{font-size:9.5px;letter-spacing:0}${G} .scy-rb{bottom:16px;height:13px;padding:0 4px;font-size:9.5px;line-height:13px}${G} .scy-ml{min-width:7em}${G} .scy-ym{min-height:0;padding:8px}${G} .scy-yi{font-size:12.5px}}`,
].join('\n');

module.exports = { KIND, CAL_CSS, calHtml };
