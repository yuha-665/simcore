// 🚉 노선도 (v1.34.0) — 지도 한 장을 그림 대신 길로 이은 점들로 그린다. map.routes · sheets[].routes 가 있는 장만.
//
//   routes: [{ label?, color?, path: ["장소 이름", …] }]   path에는 그 장의 장소 이름이나 이정표 이름.
//   · 아직 안 보이는 장소(known이 거짓 · 안개)는 이름 없이 꺼진 점으로, 거기로 가는 길은 점선으로.
//   · 넓은 화면에서는 고른 곳의 사정이 오른쪽 위에 뜬다 — 그 자리(가로 73% 오른쪽 · 세로 40% 위)는 비워 둘 것.
//   · 좁은 화면에서는 가로세로를 바꿔 세로로 선다.
// 지도(map.js)가 부른다. 고르기(data-scm) · 문(data-scm-go)은 지도와 같은 속성이라 어댑터는 그대로다.

const CAP_ROUTES = 12;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const LINE_COLORS = ['#7fa6e8', '#f2b661', '#4fae8b', '#c58af0', '#e88a8a', '#8fd6e0', '#c3cde2', '#d3c35f'];
const EXIT_AT = { left: (at) => [4, at], right: (at) => [96, at], top: (at) => [at, 5], bottom: (at) => [at, 95] };

const hasRoutes = (sh) => Array.isArray(sh?.routes) && sh.routes.some((r) => isObj(r) && Array.isArray(r.path) && r.path.length > 1);

/** 보여 줄 장 하나의 노선 재료. places · exits = mapView가 만든 것. 모르는 이름은 건너뛴다(검증이 알린다) */
function routesView(routes, places, exits) {
  const at = new Map();
  for (const e of exits) { const [x, y] = EXIT_AT[e.edge](e.at); at.set(e.label, { key: e.key, x, y, lit: true }); }
  for (const p of places) at.set(p.name, { key: p.key, x: p.x, y: p.y, lit: p.state !== 'hidden' });
  return routes.filter((r) => isObj(r) && Array.isArray(r.path)).slice(0, CAP_ROUTES)
    .map((r, i) => ({ label: str(r.label), color: str(r.color) || LINE_COLORS[i % LINE_COLORS.length], stops: r.path.map((n) => at.get(str(n))).filter(Boolean) }))
    .filter((r) => r.stops.length > 1);
}

/** 꺾은 길 하나 — 곧게 가다가 비스듬히. w · h = 그림 칸, tall이면 가로세로를 바꾼다 */
function bendPath(a, b, w, h, tall) {
  const [ax, ay, bx, by] = [a.x * w / 100, a.y * h / 100, b.x * w / 100, b.y * h / 100], dx = bx - ax, dy = by - ay, m = Math.min(Math.abs(dx), Math.abs(dy));
  const k = Math.abs(dx) >= Math.abs(dy) ? [bx - Math.sign(dx) * m, ay] : [ax, by - Math.sign(dy) * m];
  const n = (v) => Math.round(v * 10) / 10, p = (x, y) => (tall ? `${n(y)} ${n(x)}` : `${n(x)} ${n(y)}`);
  return `M${p(ax, ay)}L${p(...k)}L${p(bx, by)}`;
}

/** 장소 열쇠 → 처음 지나는 노선 (점 색 · 사정 카드의 줄 이름) */
function lineOf(routes, key) { return routes.find((r) => r.stops.some((s) => s.key === key)) || null; }

/** 노선도 바탕 안쪽 HTML — 길 두 벌(넓은 화면 · 좁은 화면)과 점들 */
function routeSurface(view, sel, { esc, safeColor }) {
  const W = 200, H = Math.round(W * view.ratio), out = ['<div class="scm-rshade"></div>'];
  const col = (c) => `--scm-c:${safeColor(c) || LINE_COLORS[0]}`;
  for (const tall of [false, true]) {
    out.push(`<svg class="scm-rl ${tall ? 'scm-rtall' : 'scm-rwide'}" viewBox="0 0 ${tall ? `${H} ${W}` : `${W} ${H}`}" preserveAspectRatio="none" aria-hidden="true">`);
    for (const lit of [false, true]) for (const r of view.routes) for (let i = 1; i < r.stops.length; i++) {   // 켜진 길을 위에
      const [a, b] = [r.stops[i - 1], r.stops[i]];
      if ((a.lit && b.lit) === lit) out.push(`<path${lit ? '' : ' class="scm-off"'} d="${bendPath(a, b, W, H, tall)}" style="${col(r.color)}"/>`);
    }
    out.push('</svg>');
  }
  const spot = (x, y) => `--x:${x}%;--y:${y}%;`;
  for (const p of view.places) {
    const r = lineOf(view.routes, p.key);
    if (p.state === 'hidden') { if (r) out.push(`<span class="scm-rn scm-off" style="${spot(p.x, p.y)}" aria-hidden="true"><i></i></span>`); continue; }
    out.push(`<button type="button" class="scm-rn${p.here ? ' scm-here' : ''}${sel === p.key ? ' scm-sel' : ''}" data-scm="${p.key}" style="${spot(p.x, p.y)}${col(p.color || r?.color)}" aria-label="${esc(p.name)}${p.here ? ' (현재 위치)' : ''}"><i></i><span>${esc(p.name)}${p.state === 'known' && view.fog ? ' ?' : ''}</span></button>`);
  }
  for (const d of view.pins) out.push(`<button type="button" class="scm-rn scm-rdyn${d.here ? ' scm-here' : ''}${sel === d.key ? ' scm-sel' : ''}" data-scm="${d.key}" style="${spot(d.x, d.y)}${col(d.color)}" aria-label="${esc(d.name)}"><i></i><span>${esc(d.name)}</span></button>`);
  for (const e of view.exits) {
    const [x, y] = EXIT_AT[e.edge](e.at);
    out.push(e.to ? `<button type="button" class="scm-rgate scm-ge-${e.edge}" data-scm-go="${esc(e.to.id)}" style="${spot(x, y)}">${e.arrow} ${esc(e.label)}</button>` : `<span class="scm-rgate scm-ge-${e.edge}" style="${spot(x, y)}">${e.arrow} ${esc(e.label)}</span>`);
  }
  return out.join('');
}

const routeLegend = (view, { esc, safeColor }) => {
  const named = view.routes.filter((r) => r.label);
  return `<div class="scm-rlegend">${view.note && !view.veiled ? `<span class="scm-rnote">${esc(view.note)}</span>` : ''}${named.map((r) => `<b style="--scm-c:${safeColor(r.color) || LINE_COLORS[0]}">${esc(r.label)}</b>`).join('')}</div>`;
};

/** 노선 검증 — here = 그 장에 있는 장소 · 이정표 이름 Set */
function validateRoutes(routes, p, here, { err, warn }) {
  if (routes == null) return;
  if (!Array.isArray(routes)) { err(p, '노선(routes)은 [{ label, color, path }] 배열'); return; }
  if (routes.length > CAP_ROUTES) err(p, `노선은 한 장에 ${CAP_ROUTES}개까지`);
  routes.forEach((r, i) => {
    const rp = `${p}[${i}]`;
    if (!isObj(r)) { err(rp, '노선은 객체'); return; }
    for (const k of ['label', 'color']) if (r[k] != null && typeof r[k] !== 'string') err(`${rp}.${k}`, `${k}는 문자열`);
    if (!Array.isArray(r.path) || r.path.some((n) => typeof n !== 'string')) { err(`${rp}.path`, 'path는 장소 이름 배열 (지나는 차례대로)'); return; }
    if (r.path.length < 2) warn(`${rp}.path`, '장소가 둘은 있어야 길이 그려집니다');
    const lost = r.path.filter((n) => !here.has(n.trim()));
    if (lost.length) warn(`${rp}.path`, `이 장에 없는 이름은 건너뜁니다: ${lost.slice(0, 5).join(', ')}`);
  });
}

const ROUTE_CSS = `
.scm-rwrap{position:relative;container:scmr / inline-size}
.scm-rlegend{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px 16px;margin:2px 0 9px;font-size:13px}
.scm-rnote{margin-right:auto;opacity:.75}
.scm-rlegend b{font-weight:600}
.scm-rlegend b::before{content:'';display:inline-block;width:18px;height:5px;margin-right:6px;border-radius:3px;background:var(--scm-c);vertical-align:middle}
.scm-route .scm-surface{background:#0b1530;color:#eef2fa}
.scm-rshade{position:absolute;inset:0;background:radial-gradient(circle,rgba(6,13,34,.3) 0 1.1px,transparent 1.5px) 0 0/4px 4px,rgba(7,15,40,.52)}
.scm-rl{position:absolute;inset:0;width:100%;height:100%}
.scm-rl path{fill:none;stroke:var(--scm-c);stroke-width:8px;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 5px var(--scm-c))}
.scm-rl path.scm-off{stroke:#b4c4ea;stroke-width:3px;stroke-dasharray:2 9;opacity:.8;filter:none}
.scm-rtall{display:none}
.scm-rn,.scm-rgate{position:absolute;left:var(--x);top:var(--y);transform:translate(-50%,-50%);margin:0;padding:0;border:0;background:none;color:#fff;font-family:inherit;z-index:3}
.scm-rn{width:60px;height:60px;cursor:pointer}
.scm-rn i{position:absolute;left:50%;top:50%;width:34px;height:34px;margin:-17px 0 0 -17px;box-sizing:border-box;border-radius:50%;background:#fff;border:6px solid var(--scm-c);box-shadow:0 0 0 3px #071130,0 0 16px var(--scm-c);transition:transform .12s}
.scm-rn span{position:absolute;left:50%;top:51px;transform:translateX(-50%);padding:2px 8px;border-radius:7px;background:rgba(6,13,34,.86);font-size:clamp(12px,1.15cqw,16px);font-weight:700;line-height:1.35;white-space:nowrap}
.scm-rn:hover i,.scm-rn:focus-visible i{transform:scale(1.18)}
.scm-rn:hover span,.scm-rn:focus-visible span{background:#24407e}
.scm-rn.scm-sel i{background:var(--scm-c);border-color:#fff}
.scm-rn.scm-sel span{background:#fff;color:#0b2257}
.scm-rn.scm-here{z-index:4}
.scm-rn.scm-here::after{content:'';position:absolute;inset:4px;border:3px solid #ffdf9e;border-radius:50%;pointer-events:none;animation:scm-ping 1.7s ease-out infinite}
.scm-rn.scm-off{cursor:default;z-index:2;pointer-events:none}
.scm-rn.scm-off i{width:14px;height:14px;margin:-7px 0 0 -7px;background:#0a1534;border:2px solid #b4c4ea;box-shadow:0 0 0 2px rgba(7,17,48,.6)}
.scm-rn.scm-rdyn i{width:22px;height:22px;margin:-11px 0 0 -11px;border-width:4px}
.scm-rn.scm-rdyn span{top:43px;font-size:13px}
.scm-rgate{padding:9px 16px;border-radius:9px;background:#eaf1ff;color:#0b2257;font-size:15.5px;font-weight:700;line-height:1.3;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.45)}
.scm-rgate.scm-ge-left{left:.8%;transform:translateY(-50%)}
.scm-rgate.scm-ge-right{left:auto;right:.8%;transform:translateY(-50%)}
button.scm-rgate{cursor:pointer}
button.scm-rgate:hover,button.scm-rgate:focus-visible{background:#fff}
.scm-route .scm-detail{position:absolute;right:1.2%;top:1.2cqw;z-index:5;width:24%;margin:0;padding:14px 16px;border:1px solid #6c9bff;border-radius:12px;background:rgba(6,13,34,.88);color:#eef2fa}
.scm-route .scm-dt-title{font-size:19px}
.scm-route .scm-dt-head{gap:4px 8px}
.scm-route .scm-dt-badge{margin-left:0}
.scm-route .scm-dt-where,.scm-route .scm-dt-sub{color:#a3b6dd}
.scm-route .scm-dt-badge{color:#ffdf9e;border-color:#ffdf9e}
.scm-rfix .scm-rwrap{container-name:none}
@container scmr (max-width:640px){
.scm-route .scm-frame::before{padding-top:var(--scm-tall)}
.scm-rwide{display:none}.scm-rtall{display:block}
.scm-rl path{stroke-width:6px}
.scm-rn,.scm-rgate,.scm-rgate.scm-ge-left,.scm-rgate.scm-ge-right{left:var(--y);right:auto;top:var(--x);transform:translate(-50%,-50%)}
.scm-rn{width:46px;height:46px}
.scm-rn i{width:28px;height:28px;margin:-14px 0 0 -14px;border-width:5px}
.scm-rn span{top:39px;box-sizing:border-box;width:max-content;max-width:62px;padding:0 4px;font-size:11.5px;line-height:1.25;text-align:center;white-space:normal;word-break:keep-all}
.scm-rn.scm-rdyn span{top:35px;font-size:10.5px}
.scm-rgate{padding:6px 11px;font-size:13px}
.scm-route .scm-detail{position:sticky;bottom:0;right:auto;top:auto;width:auto;margin-top:8px;padding:10px 12px}
}
@media (prefers-reduced-motion:reduce){.scm-rn.scm-here::after{animation:none}.scm-rn i{transition:none}}
`.trim();

module.exports = { CAP_ROUTES, LINE_COLORS, ROUTE_CSS, hasRoutes, routesView, bendPath, lineOf, routeSurface, routeLegend, validateRoutes };
