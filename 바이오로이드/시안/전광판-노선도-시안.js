'use strict';
// 전광판 글자 · 노선도 시안 만들기 — 진짜 tablet.js 껍데기와 세이브 값 위에 두 화면만 새로 그린다.
// node 바이오로이드/시안/전광판-노선도-시안.js [Galmuri11-Bold.woff2 자리] → 전광판-노선도-시안.html (글꼴 자리를 안 주면 지난 시안에 든 것을 쓴다)
// 배경은 유저 PC의 E:/0.Risu/nai 그림을 상대 경로로 부른다 — 다른 PC에서는 배경 없이 보인다.
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../..') + '/', out = path.join(__dirname, '전광판-노선도-시안.html');
const src = fs.readFileSync(root + 'simcore.plugin.js', 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC=SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), tab = SC.require('tablet'), party = SC.require('party'), R = SC.require('render');
const S = require(root + '바이오로이드/바이오로이드-스키마.json'), T = require(root + '바이오로이드/numbers.js'), TOWN = require(root + '바이오로이드/village.js'), SKIN = require(root + '바이오로이드/skin.js'), { LOCATION_BG } = require(root + '바이오로이드/schema.js');
const C = SKIN.C, save = JSON.parse(fs.readFileSync(root + '바이오로이드/점검세이브/1-일요일-장터.json', 'utf8'));
const st = E.initState(S); Object.assign(st.vars, save.current.vars, { order_left: 31, news_roll: 0 });
const L = E.makeLookup(S, st.vars), g = (id) => { try { return L(id); } catch (e) { return st.vars[id]; } };
const font = process.argv[2] ? fs.readFileSync(process.argv[2]).toString('base64') : /font\/woff2;base64,([^)]+)\)/.exec(fs.readFileSync(out, 'utf8'))[1];

// ── 태블릿 껍데기 ──
const view = party.partyView(S, st, { actionStates: [] });
const shell = (id, body) => tab.renderTabletHtml(view, { tab: id, slot: null, notice: null, tpl: () => '@@BODY@@' }).replace(/<div data-sct-mount="map"><\/div>/, '').replace(/<div class="sct-tpl">@@BODY@@<\/div>|(?<=<\/div>)(?=<\/div>\s*<\/div>\s*<\/div>$)/, () => body);

// ── 시세 · 주문 ──
const adj = (v) => Number(g(`${v}_adj`)) || 0, VAR = { 우유: 'milk', 꿀: 'honey', 술: 'liquor' }, ICON = { 우유: '🥛', 꿀: '🍯', 술: '🍶' };
const now = R.renderPanelTemplate(S, st, S.party.tabs.find((t) => t.id === 'market').template);
const led = (t, o = {}) => `<span class="led" data-t="${t}" data-p="${o.p || 3}" data-c="${o.c || C.ice}"${o.run ? ' data-run="1"' : ''}>${t}</span>`;
const rows = Object.entries(T.goods).map(([j, x]) => { const a = adj(VAR[j]); return [ICON[j], j, x.price.map((p) => p + a), a]; });
const order = g('order_good'), all = T.goods[order] ? T.goods[order].order : 0, left = Number(g('order_left')) || 0;
const news = `📮 이달 시세 ${g('market')}    🚚 ${g('order_label')}    🏅 정제소 등급 ${g('rank_name')}`;
const board = `<div class="bd">
<div class="bd-run">${led(news, { c: C.warn, run: 1 })}</div>
<div class="bd-tb"><div class="bd-h"><span></span><span>상급</span><span>보통</span><span>불량</span><span>이달</span></div>
${rows.map(([i, j, p, a]) => `<div class="bd-r"><span>${led(`${i} ${j}`, { c: C.ink })}</span>${p.map((x) => `<span>${led(String(x))}</span>`).join('')}<span>${led(a > 0 ? `▲${a}` : a < 0 ? `▼${-a}` : '―', { c: a > 0 ? C.ok : a < 0 ? C.bad : C.dim })}</span></div>`).join('')}</div>
<div class="bd-2"><div class="bd-c"><h4>🚚 납품 주문</h4>${led(`${order} ${all - left}/${all}`, { p: 4, c: C.warn })}<div class="bd-g">${Array.from({ length: 30 }, (_, i) => `<i${i < Math.round((all - left) / all * 30) ? ' class="on"' : ''}></i>`).join('')}</div><p>${g('order_label')}</p></div>
<div class="bd-c"><h4>🏅 정제소 등급</h4>${led(String(g('rank_name')), { p: 4, c: C.ok })}<p>명성 ${g('fame')} · 다음 등급까지 ${g('rank_next')}</p><p>주문을 다 채우면 명성 +${T.fame.order}, 상급이 나온 날 한 사람마다 +${T.fame.fine}</p></div></div>
<p class="bd-n">식수 ${T.utility.식수.price} · 연료 ${T.utility.연료.price} · 사료 ${T.living.feed}cr — 시세는 달마다, 주문은 2주마다 바뀐다. 일요일 아침에 미리 알리고 그날 밤부터 적용된다.</p></div>`;

// ── 노선도 ── at = [가로, 세로] %. 폰에서는 가로세로를 바꿔 선다
const Z = Object.fromEntries(Object.values(TOWN.ZONES).map((z) => [z.label, z.color]));
const MAPS = {
  millbrook: { name: '밀브룩', gate: ['정제소', 3.5, 52, '마을 중심가'], lines: [
    ['생활', Z.생활, [['마을 중심가', 13, 52], ['광장', 23, 52], ['농산물 시장', 33, 52], ['식당가', 43, 52], ['주택가', 53, 52], ['마을회관', 63, 52], ['의료센터', 73, 52], ['교육센터', 83, 52], ['복합상가', 93, 52]]],
    ['자연', Z.자연, [['마을 중심가', 13, 52], ['언덕 전망대', 13, 30], ['호수 공원', 23, 12], ['숲속 산책로', 34, 12], ['강변', 45, 12], ['꽃밭', 56, 12], ['해변', 67, 12]]],
    ['휴양', Z.휴양, [['광장', 23, 52], ['캠핑장', 34, 32], ['온천', 45, 32], ['천문 관측소', 56, 32], ['놀이공원', 67, 32]]],
    ['산업·교통', Z['산업·교통'], [['광장', 23, 52], ['공동 농업단지', 33, 74], ['물류 터미널', 43, 74], ['발전 시설', 53, 74], ['건설단지', 63, 74], ['철도역', 73, 74], ['연구센터', 83, 74], ['소형 우주항', 93, 74]]],
  ] },
  plant: { name: '정제소', gate: ['밀브룩', 22, 76, '진입로'], lines: [
    ['공장동', '#7fa6e8', [['배양조 구역', 14, 50], ['정제 설비', 29, 50], ['생산실', 44, 50], ['보일러실', 59, 50], ['창고', 74, 50]]],
    ['생활동', '#f2b661', [['숙소', 14, 24], ['부엌', 29, 24], ['관리 사무실', 44, 24], ['생산실', 44, 50]]],
    ['농장 구역', '#4fae8b', [['관리 사무실', 44, 24], ['밭', 57, 24], ['닭장', 67, 10]]],
    ['바깥 마당', '#c3cde2', [['창고', 74, 50], ['하역장', 74, 76], ['차고', 59, 76], ['진입로', 44, 76]]],
  ] },
};
const lvOf = Object.fromEntries(TOWN.LIST.map((p) => [p.name, p.lv])), descOf = { ...Object.fromEntries(TOWN.LIST.map((p) => [p.name, p.d])), ...Object.fromEntries(TOWN.PLANT.map((p) => [p[0], p[3]])) };
const NAI = path.resolve(root, '../nai'), bgOf = (name) => {
  const w = TOWN.PLACES[name] ? TOWN.PLACES[name].w : LOCATION_BG[name];
  for (const [d, x] of [['배경 webp (심코어)', 'webp'], ['배경 webp', 'webp'], ['밀브룩 배경', 'png']]) for (const n of [`bg.${w}.day.clear`, `bg.${w}`]) if (fs.existsSync(`${NAI}/${d}/${n}.${x}`)) return encodeURI(`../../../nai/${d}/${n}.${x}`);
  return '';
};
/** 꺾은 길 — 곧게 가다가 45도로. 200×100 칸 */
const bend = (a, b, flip) => {
  const [ax, ay, bx, by] = [a[1] * 2, a[2], b[1] * 2, b[2]], dx = bx - ax, dy = by - ay, m = Math.min(Math.abs(dx), Math.abs(dy));
  const k = Math.abs(dx) >= Math.abs(dy) ? [bx - Math.sign(dx) * m, ay] : [ax, by - Math.sign(dy) * m], p = (x, y) => (flip ? `${y} ${x}` : `${x} ${y}`);
  return `M${p(ax, ay)}L${p(...k)}L${p(bx, by)}`;
};
function mapHtml(key) {
  const M = MAPS[key], seg = [], seen = new Map();
  for (const [z, c, ps] of M.lines) ps.forEach((p, i) => { if (!seen.has(p[0])) seen.set(p[0], { p, c, z }); if (i) seg.push([ps[i - 1], p, c]); });
  const home = M.lines.flatMap((l) => l[2]).find((p) => p[0] === M.gate[3]); seg.push([[M.gate[0], M.gate[1], M.gate[2]], home, '#dfe7f5']);
  const lv = (n) => lvOf[n] || 0;
  const svg = (flip) => `<svg class="rt-l ${flip ? 'rt-tall' : 'rt-wide'}" viewBox="0 0 ${flip ? '100 200' : '200 100'}" preserveAspectRatio="none">${seg.map(([a, b, c]) => `<path d="${bend(a, b, flip)}" data-lv="${Math.max(lv(a[0]), lv(b[0]))}" style="--c:${c}"/>`).join('')}</svg>`;
  return `<div class="rt" data-map="${key}"><div class="rt-tabs"><button data-go="plant" class="${key === 'plant' ? 'on' : ''}">정제소</button><button data-go="millbrook" class="${key === 'millbrook' ? 'on' : ''}">밀브룩</button><span class="rt-key">${M.lines.map(([z, c]) => `<b style="--c:${c}">${z}</b>`).join('')}</span></div>
<div class="rt-s"><div class="rt-bg"></div>${svg(false)}${svg(true)}
<button class="rt-gate" data-go="${key === 'plant' ? 'millbrook' : 'plant'}" style="--x:${M.gate[1]}%;--y:${M.gate[2]}%">${key === 'plant' ? '◀' : '◀'} ${M.gate[0]}</button>
${[...seen.values()].map(({ p, c, z }) => `<button class="rt-n" data-n="${p[0]}" data-z="${z}" data-lv="${lv(p[0])}" data-bg="${bgOf(p[0])}" data-d="${descOf[p[0]] || ''}" style="--x:${p[1]}%;--y:${p[2]}%;--c:${c}"><i></i><span>${p[0]}</span></button>`).join('')}
<div class="rt-card"></div></div></div>`;
}

const scope = (css) => R.scopeCss(css, '#sc-game');
const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>전광판 · 노선도 시안</title>
<style>${tab.TABLET_CSS}\n${scope(SKIN.TABLET)}</style><style>
@font-face{font-family:GalLed;src:url(data:font/woff2;base64,${font})}
*{box-sizing:border-box}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#1b1f2a;color:${C.ink};font:15px/1.6 "Malgun Gothic",system-ui,sans-serif}
.ctl{display:flex;flex-wrap:wrap;gap:6px 18px;padding:9px 16px;background:#11141d;align-items:center}.ctl div{display:flex;gap:5px;align-items:center}.ctl b{font-size:13px;color:${C.dim}}
.ctl button{font:inherit;font-size:13.5px;padding:4px 12px;border-radius:8px;border:1px solid ${C.line};background:${C.bar};color:${C.ink};cursor:pointer}.ctl button[aria-pressed=true]{background:${C.btn};color:${C.btnInk};font-weight:600}
#sc-game{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:14px}#sc-game>.pg{display:none;width:100%;height:100%;align-items:center;justify-content:center}#sc-game>.pg.on{display:flex}
body.phone #sc-game{width:390px;margin:0 auto;padding:6px}body.phone .bd-2{grid-template-columns:1fr!important}
.lk{display:none}.lk.on{display:block}
.bd{display:flex;flex-direction:column;gap:14px}.bd p{margin:4px 0 0;color:${C.dim};font-size:14px}.bd h4{margin:0 0 8px;font-size:14.5px;color:${C.dim}}
.bd-run,.bd-tb,.bd-c{background:#060d20;border:1px solid ${C.line};border-radius:10px;box-shadow:inset 0 0 22px rgba(80,130,255,.13)}.bd-run{overflow:hidden;padding:8px 0;white-space:nowrap}.bd-c{padding:13px 16px}
.bd-tb{padding:10px 18px}.bd-h,.bd-r{display:grid;grid-template-columns:1.5fr 1fr 1fr 1fr 1fr;align-items:center;gap:6px}.bd-h{color:${C.dim};font-size:13px}.bd-r{padding:7px 0;border-top:1px solid #16264f}
.bd-2{display:grid;grid-template-columns:1fr 1fr;gap:14px}.bd-g{display:flex;gap:4px;margin:10px 0 6px;flex-wrap:wrap}.bd-g i{width:9px;height:9px;border-radius:50%;background:#1a2850}.bd-g i.on{background:${C.warn};box-shadow:0 0 6px ${C.warn}}
.led{display:inline-block;vertical-align:middle;line-height:1.2;color:var(--k)}.led canvas{display:block;max-width:none}
.lk-grid .led{font-weight:800;font-size:calc(var(--p)*9.5px);letter-spacing:.04em;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--k) 55%,transparent))}
.lk-grid .led>span{display:inline-block;-webkit-mask:radial-gradient(circle,#000 38%,transparent 56%) 0 0/3px 3px;mask:radial-gradient(circle,#000 38%,transparent 56%) 0 0/3px 3px}
.run{display:inline-flex;animation:run 26s linear infinite;gap:90px;padding-right:90px}@keyframes run{to{transform:translateX(-50%)}}@media (prefers-reduced-motion:reduce){.run{animation:none}}
.rt{display:flex;flex-direction:column;gap:10px}.rt-tabs{display:flex;gap:7px;align-items:center;flex-wrap:wrap}#sc-game .sct .rt-tabs button{padding:6px 18px;border-radius:8px;background:${C.card};border:1px solid ${C.line}}#sc-game .sct .rt-tabs button.on{background:${C.blue};border-color:#6c9bff}
.rt-key{margin-left:auto;display:flex;gap:14px;font-size:13px}.rt-key b{font-weight:600}.rt-key b::before{content:"";display:inline-block;width:18px;height:5px;border-radius:3px;background:var(--c);margin-right:6px;vertical-align:middle}
.rt-s{position:relative;container-type:inline-size;aspect-ratio:2.17/1;border-radius:12px;overflow:hidden;background:#081230;border:1px solid ${C.line}}body.phone .rt-s{aspect-ratio:1/2.05}
.rt-bg{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.62;transition:opacity .3s}.rt-bg::after{content:"";position:absolute;inset:0;background:radial-gradient(circle,rgba(8,18,48,.34) 0 1.1px,transparent 1.5px) 0 0/4px 4px,linear-gradient(rgba(7,15,40,.5),rgba(7,15,40,.66))}
.rt-l{position:absolute;inset:0;width:100%;height:100%}.rt-l path{fill:none;stroke:var(--c);stroke-width:7px;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round;filter:drop-shadow(0 0 5px var(--c))}.rt-l path.off{stroke:#7487b5;stroke-width:3px;stroke-dasharray:2 9;filter:none;opacity:.6}
.rt-tall{display:none}body.phone .rt-tall{display:block}body.phone .rt-wide{display:none}
#sc-game .sct .rt-n,#sc-game .sct .rt-gate{position:absolute;left:var(--x);top:var(--y);transform:translate(-50%,-50%)}body.phone #sc-game .sct .rt-n,body.phone #sc-game .sct .rt-gate{left:var(--y);top:var(--x)}
#sc-game .sct .rt-n{width:26px;height:26px}.rt-n i{position:absolute;inset:3px;border-radius:50%;background:#fff;border:4px solid var(--c);box-shadow:0 0 0 2px #071130,0 0 14px var(--c)}
.rt-n span{position:absolute;left:50%;top:28px;transform:translateX(-50%);white-space:nowrap;font-size:14px;font-weight:700;line-height:1.3;padding:1px 8px;border-radius:6px;background:rgba(6,13,34,.82);color:#fff}body.phone .rt-n span{font-size:11px!important;padding:0 4px;top:24px}
.rt-n.off i{inset:8px;background:#0a1534;border:2px solid #7487b5;box-shadow:none}.rt-n.off span{display:none}#sc-game .sct .rt-n.off{cursor:default}
.rt-n:not(.off):hover i{transform:scale(1.2)}.rt-n.sel i{background:var(--c);border-color:#fff}.rt-n.sel span{background:#fff;color:${C.btnInk}}
.rt-n.here i{border-color:${C.warn};box-shadow:0 0 0 2px #071130,0 0 18px ${C.warn}}.rt-n.here::after{content:"";position:absolute;inset:-7px;border:3px solid ${C.warn};border-radius:50%;animation:ping 1.7s ease-out infinite}@keyframes ping{from{opacity:.95;transform:scale(.7)}to{opacity:0;transform:scale(1.6)}}
#sc-game .sct .rt-gate{white-space:nowrap;padding:5px 12px;border-radius:7px;background:${C.btn};color:${C.btnInk};font-weight:700;font-size:13.5px}
.rt-card{position:absolute;right:1.2%;top:2.4%;width:23.5%;padding:14px 16px;border-radius:12px;background:rgba(6,13,34,.86);border:1px solid var(--c,${C.line});color:${C.ink}}.rt-card p{margin:9px 0 0;font-size:14.5px;line-height:1.6}.rt-card small{display:block;margin-top:5px;color:${C.dim}}
body.phone .rt-card{left:3%;right:3%;top:auto;bottom:1.5%;width:auto;min-height:0;padding:9px 12px}body.phone .rt-card p{font-size:13px;margin-top:4px}
@media (prefers-reduced-motion:reduce){.rt-n.here::after{animation:none}}
</style>
<div class="ctl"><div><b>화면</b><button data-pg="market">시세·주문</button><button data-pg="map">지도</button></div>
<div id="c-led"><b>글자</b><button data-lk="now">지금</button><button data-lk="grid">① 점 격자 씌우기</button><button data-lk="font">② 도트 글꼴</button></div>
<div id="c-map"><b>마을</b><button data-gw="0">처음</button><button data-gw="2">자라는 중</button><button data-gw="5">다 자람</button></div>
<div><b>크기</b><button data-sz="pc">PC 1.5배</button><button data-sz="phone">폰</button></div></div>
<div id="sc-game"><div class="pg" data-p="market">${shell('market', `<div class="lk lk-now sct-tpl">${now}</div><div class="lk lk-grid">${board}</div><div class="lk lk-font">${board}</div>`)}</div>
<div class="pg" data-p="map">${shell('map', `<div data-slot="plant" hidden>${mapHtml('plant')}</div><div data-slot="millbrook">${mapHtml('millbrook')}</div>`)}</div></div>
<script>
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],Q=new URLSearchParams(location.hash.slice(1));
const cur={pg:Q.get('pg')||'market',lk:Q.get('lk')||'font',gw:+(Q.get('gw')||2),sz:Q.get('sz')||'pc',map:Q.get('map')||'millbrook',sel:Q.get('sel')||'',here:'마을 중심가'};
const EMO=/\\p{Extended_Pictographic}/u;
/** 글을 12px 도트로 찍어 읽고, 켜진 점마다 동그라미를 하나씩 그린다. 이모지는 제 색으로 */
function dots(t,p,c){
  const a=document.createElement('canvas'),x=a.getContext('2d',{willReadFrequently:true}),F='12px GalLed',parts=[...new Intl.Segmenter('ko').segment(t)].map(s=>s.segment);
  x.font=F;let w=0;const at=parts.map(s=>{const o=w;w+=EMO.test(s)?14:Math.ceil(x.measureText(s).width)+(/[0-9A-Za-z]/.test(s)?1:0);return o;});
  const H=14;a.width=Math.max(1,w);a.height=H;x.textBaseline='alphabetic';
  parts.forEach((s,i)=>{const e=EMO.test(s);x.font=e?'11px "Segoe UI Emoji",sans-serif':F;x.fillStyle=c;x.fillText(s,at[i],e?11:11);});
  const d=x.getImageData(0,0,w,H).data,r=window.devicePixelRatio||1,o=document.createElement('canvas');o.width=w*p*r;o.height=H*p*r;o.style.width=w*p+'px';o.style.height=H*p+'px';
  const g=o.getContext('2d');g.scale(r,r);
  for(let j=0;j<H;j++)for(let i=0;i<w;i++){const k=(j*w+i)*4,on=d[k+3]>110;g.fillStyle=on?'rgb('+d[k]+','+d[k+1]+','+d[k+2]+')':'rgba(120,160,255,.09)';g.shadowColor=on?g.fillStyle:'transparent';g.shadowBlur=on?p*.9*r:0;g.beginPath();g.arc(i*p+p/2,j*p+p/2,p*(on?.43:.3),0,7);g.fill();}
  return o;
}
function light(root){for(const e of $$('.led',root)){const t=e.dataset.t,p=+e.dataset.p*(cur.sz==='phone'?.62:1),run=e.dataset.run,big=run?Math.min(p,2.6):p;e.style.setProperty('--k',e.dataset.c);e.style.setProperty('--p',big);e.setAttribute('aria-label',t);e.innerHTML='';
  const one=()=>{if(e.closest('.lk-grid')){const s=document.createElement('span');s.textContent=t;s.style.whiteSpace='pre';return s;}return dots(t,big,e.dataset.c);};
  if(run){const b=document.createElement('span');b.className='run';b.append(one(),one());e.append(b);}else e.append(one());}}
function drawMap(){
  $$('[data-slot]').forEach(s=>s.hidden=s.dataset.slot!==cur.map);const M=$('[data-slot="'+cur.map+'"]'),here=cur.map==='plant'?'숙소':cur.here;if(!$('.rt-n[data-n="'+cur.sel+'"]',M))cur.sel=here;
  $$('.rt-n',M).forEach(n=>{const off=+n.dataset.lv>cur.gw;n.classList.toggle('off',off);n.classList.toggle('sel',n.dataset.n===cur.sel&&!off);n.classList.toggle('here',n.dataset.n===here);n.tabIndex=off?-1:0;if(off&&n.dataset.n===cur.sel)cur.sel=here;});
  $$('.rt-l path',M).forEach(p=>p.classList.toggle('off',+p.dataset.lv>cur.gw));
  const n=$('.rt-n[data-n="'+cur.sel+'"]',M);n.classList.add('sel');$('.rt-bg',M).style.backgroundImage='url("'+n.dataset.bg+'")';
  const k=$('.rt-card',M);k.style.setProperty('--c',n.style.getPropertyValue('--c'));k.innerHTML='';k.append(dots(cur.sel,cur.sz==='phone'?2:2.6,'#ffdf9e'));k.insertAdjacentHTML('beforeend','<small>'+n.dataset.z+(cur.sel===here?' · 📍 지금 여기':'')+'</small><p>'+n.dataset.d+'</p>');
}
function ui(){for(const k of['pg','lk','gw','sz'])$$('[data-'+k+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[k]===String(cur[k]))));
  document.body.classList.toggle('phone',cur.sz==='phone');$$('.pg').forEach(p=>p.classList.toggle('on',p.dataset.p===cur.pg));$('#c-led').hidden=cur.pg!=='market';$('#c-map').hidden=cur.pg!=='map';
  $$('#c-led,#c-map').forEach(e=>e.style.display=e.hidden?'none':'');$$('.lk').forEach(e=>e.classList.toggle('on',e.classList.contains('lk-'+cur.lk)));if(cur.pg==='market')light($('.lk.on'));else drawMap();}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;if(d.pg)cur.pg=d.pg;else if(d.lk)cur.lk=d.lk;else if(d.gw)cur.gw=+d.gw;else if(d.sz)cur.sz=d.sz;else if(d.go&&/plant|millbrook/.test(d.go)){cur.map=d.go;cur.sel='';}else if(d.n){if(b.classList.contains('off'))return;cur.sel=d.n;}else return;ui();});
document.fonts.load('12px GalLed','가').then(ui,ui);
</script></html>`;
fs.writeFileSync(out, html);
const names = Object.values(MAPS).flatMap((m) => m.lines.flatMap((l) => l[2].map((p) => p[0])));
console.log(`${(html.length / 1024).toFixed(0)}KB · 빠진 곳:`, [...TOWN.LIST.map((p) => p.name), ...TOWN.PLANT.map((p) => p[0])].filter((n) => !names.includes(n)).join() || '없음', '· 그림 없는 곳:', [...new Set(names)].filter((n) => !bgOf(n)).join() || '없음');
