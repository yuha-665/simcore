'use strict';
// 🧬 배양조 시안 만들기 — node 바이오로이드/시안/배양조-시안.js → 배양조-시안.html
// 화면은 엔진의 tablet.js · led.js와 이 봇의 skin.js를 그대로 싣고, 여기서는 그 위에 얹을 상태만 흉내 낸다. 설계: docs/design-바이오로이드-배양조.md
// 요리 · 장사 · 사건은 안 돈다. 숫자는 설계 문서의 어림값이다.
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../..') + '/', out = path.join(__dirname, '배양조-시안.html');
const src = (f) => fs.readFileSync(root + f, 'utf8'), { scopeCss } = require(root + 'core/render.js');
const { TABLET_CSS } = require(root + 'core/tablet.js'), { LED_CSS } = require(root + 'core/led.js'), { FONT_B64 } = require(root + 'core/led-font.js');
const SKIN = require(root + '바이오로이드/skin.js'), S = require(root + '바이오로이드/바이오로이드-스키마.json'), C = SKIN.C;
const apps = S.party.tabs.map((t) => ({ id: t.id, name: t.label, icon: t.icon }));
const mod = (f) => `(()=>{const module={exports:{}},require=()=>({FONT_B64:window.__FONT});\n${src(f)}\nreturn module.exports;})()`;

/** 브라우저에서 도는 부분 — 문자열로 실린다 */
function page() {
  const $ = (s) => document.querySelector(s), DAYS = '일월화수목금토', COLD = 40, NIGHTS = { grow: 14, tune: 4 }, COST = 1650, NEED = { grow: 8, tune: 6 };
  const MIX = { 단백: { item: '콩', jobs: '우유' }, 당분: { item: '사탕무', jobs: '꿀 · 술' }, 수분: { item: '채소', jobs: '식수 · 연료' } };
  const fresh = () => ({ day: 0, credits: 2400, 콩: 14, 사탕무: 10, 채소: 3, 고기: 4, power: 75, fuel: true, who: '카나타', mix: '당분', slot: 'mix', tab: 'tank', tank: null, notice: '',
    people: { 아즈키: { in: true, good: '우유', weak: '술', apt: '' }, 카나타: { in: false, good: '꿀', weak: '연료', apt: '' } } });
  let G = fresh();
  const temp = () => 8 + Math.round(G.power * 0.12), dow = () => G.day % 7, kind = (n) => (G.people[n].in ? 'tune' : 'grow');
  const have = (m) => G[MIX[m].item] + (m === '단백' ? G.고기 : 0), un = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return s + (c % 28 ? '이' : '가'); };
  const led = (t, c = '') => `<span class="sct-led ${c}">${t}</span>`, stat = (n, v, c = '') => `<div class="sct-stat"><small>${n}</small>${led(v, `sct-led-s ${c}`)}</div>`;

  function boards() {
    const T = G.tank, cold = G.power < COLD, all = T ? NIGHTS[T.kind] : 0;
    const tank = T
      ? `${led(`${T.who} ${T.kind === 'grow' ? '배양' : '재조정'} 중`, 'sct-led-l sct-c-warn')}<div class="sct-dots bt-dots">${Array.from({ length: all }, (_, i) => `<i${i < all - T.left ? ' class="sct-lamp"' : ''}></i>`).join('')}</div>`
        + `<p>${T.left}밤 남음 — ${cold ? '탱크가 식어 오늘 밤은 못 센다. 연료를 채우면 전력이 하루 15%씩 돌아온다' : T.kind === 'grow' ? '깨어나면 새 식구가 된다' : '그동안 일은 쉬고 컨디션이 오른다'}</p>`
      : `${led('비어 있음', 'sct-led-l sct-c-dim')}<p>${dow() ? '투입은 일요일에만' : '사람과 배합을 고르고 투입한다'}</p>`;
    const stats = `<div class="sct-stats">${stat('탱크 온도', `${temp()}°C ${cold ? '식음' : '적정'}`, cold ? 'sct-c-bad' : 'sct-c-ok')}${stat('전력', `${G.power}%`, cold ? 'sct-c-bad' : '')}${T ? stat('배합', T.mix) + stat('붙을 소질', MIX[T.mix].jobs, 'sct-c-ok') : ''}</div>`;
    const rows = Object.entries(G.people).map(([n, p]) => `<div class="sct-tr bt-apt">${led(n, `sct-led-s ${p.in ? '' : 'sct-c-dim'}`)}<span>${p.good}</span>${p.apt ? led(MIX[p.apt].jobs, 'sct-led-s sct-c-ok') : '<span class="sct-c-dim">—</span>'}<span>${p.weak}</span></div>`).join('');
    return `<div class="sct-bds"><div class="sct-cols"><div class="sct-bd"><h4>🧬 탱크</h4>${tank}${stats}</div>`
      + `<div class="sct-bd"><h4>🧑‍🔬 타고난 것</h4><div class="sct-tr sct-th bt-apt"><span>이름</span><span>특기</span><span>소질</span><span>약점</span></div>${rows}<p>소질이 맞는 일이면 상급 +10%p, 불량 −10%p</p></div></div></div>`;
  }
  function view() {
    const T = G.tank, k = kind(G.who), need = NEED[k], short = need - have(G.mix), item = MIX[G.mix].item;
    const why = dow() ? '투입은 일요일에만' : short > 0 ? `${un(item)} ${short}개 모자란다` : k === 'grow' && G.credits < COST ? '돈이 모자란다' : '';
    const pay = G.mix === '단백' && G.콩 < need ? `콩 ${G.콩}개와 고기 ${need - G.콩}개` : `${item} ${need}개`;
    const tank = { id: 'tank', name: '배양조', icon: '🧬', view: 'board', items: [], template: 1,
      sub: T ? `${T.who} ${T.kind === 'grow' ? '배양' : '재조정'} — ${T.left}밤 남음` : '비어 있음', badge: T && G.power < COLD ? 1 : 0,
      slots: T ? [] : [
        { var: 'who', label: '누구를', value: G.who, say: k === 'grow' ? '배양' : '재조정', candidates: Object.keys(G.people).map((n) => ({ name: n, note: G.people[n].in ? '재조정 — 월·화·수를 탱크에서 쉬고 목요일 아침에 나온다. 돈은 안 든다' : `배양 — 열네 밤 뒤 일요일 아침에 깨어난다. ${COST.toLocaleString()}cr` })) },
        { var: 'mix', label: '배합', value: G.mix, say: MIX[G.mix].jobs, bad: short > 0, candidates: Object.keys(MIX).map((m) => { const lack = need - have(m); return { name: m, note: `${MIX[m].item} ${need}개 (지금 ${G[MIX[m].item]}${m === '단백' ? ` · 고기 ${G.고기}` : ''}) → 소질: ${MIX[m].jobs}`, locked: lack > 0, lockReason: `${un(MIX[m].item)} ${lack}개 모자란다 → 소질: ${MIX[m].jobs}` }; }) },
      ],
      actions: T ? [] : [{ id: 'go', instant: true, title: `${G.who} ${k === 'grow' ? '배양' : '재조정'} · ${G.mix} 배합`, disabled: !!why,
        note: why ? `🔒 ${why}` : `${pay}${k === 'grow' ? ` · ${COST.toLocaleString()}cr. 키우는 동안 한 사람 몫을 더 먹는다` : ' · 돈은 안 든다'}. 넣으면 끝날 때까지 못 뺀다`, button: '투입하기' }] };
    const todo = [T && G.power < COLD && { text: '배양조가 식었다 — 연료를 채워야 날수를 센다', tab: 'tank', tone: 'bad' }, !T && !dow() && { text: '배양조가 비어 있다', tab: 'tank', tone: 'ok' }].filter(Boolean);
    return { led: true, label: '태블릿', note: 'SECTOR 7 현장 단말', empty: null, home: { bar: [`${Math.floor(G.day / 7) + 1}주차 ${DAYS[dow()]}요일`, `콩 ${G.콩} · 사탕무 ${G.사탕무} · 채소 ${G.채소} · 고기 ${G.고기}`], right: `${G.credits.toLocaleString()}cr`, todoLabel: '오늘 할 일', todoDone: '급한 일은 다 했어요', todo },
      tabs: window.__APPS.map((a) => (a.id === 'tank' ? tank : { ...a, slots: [], items: [], actions: [] })) };
  }
  function draw() {
    $('#sc-game').innerHTML = window.__TAB.renderTabletHtml(view(), { tab: G.tab, slot: G.slot, notice: G.notice, tpl: boards });
    const tpl = $('.sct-tpl'), hd = $('.sct-hd'); if (tpl && hd) hd.after(tpl);   // 판을 단추 위로 — 엔진에 더할 옵션(설계 §5)
    $('#fuel').textContent = G.fuel ? '🔥 연료 끊기' : '🔥 연료 채우기';
    window.__LED.lightLeds(document.body, window);
  }
  function night() {
    const T = G.tank; G.notice = '';
    G.power = G.fuel ? Math.min(100, G.power + 15) : Math.max(0, G.power - 30);
    if (T && G.power >= COLD) T.left--; else if (T) G.notice = '탱크가 식어 지난밤은 날수를 못 셌다';
    if (dow() === 6) { G.콩 = Math.min(30, G.콩 + 4); G.사탕무 = Math.min(30, G.사탕무 + 2); G.credits += 600; }
    G.day++;
    if (T && !T.left) { const p = G.people[T.who]; p.in = true; p.apt = T.mix; G.tank = null; G.notice = `${un(T.who)} ${T.kind === 'grow' ? '눈을 떴다 — 새 식구' : '탱크에서 나왔다'} · 소질: ${MIX[T.mix].jobs}`; }
    draw();
  }
  function put() {
    const k = kind(G.who), need = NEED[k], item = MIX[G.mix].item, first = Math.min(G[item], need);
    G[item] -= first; if (first < need) G.고기 -= need - first;
    if (k === 'grow') G.credits -= COST;
    G.tank = { who: G.who, mix: G.mix, kind: k, left: NIGHTS[k] }; G.notice = `${G.who} — ${G.mix} 배합을 넣고 탱크를 닫았다`; draw();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (b.id === 'night') return night();
    if (b.id === 'week') { do night(); while (dow()); return; }
    if (b.id === 'fuel') { G.fuel = !G.fuel; return draw(); }
    if (b.id === 'reset') { G = fresh(); return draw(); }
    if (b.id === 'phone') { const f = $('#ph'); if (f) { f.remove(); document.body.classList.remove('ph'); } else { document.body.classList.add('ph'); document.body.insertAdjacentHTML('beforeend', `<iframe id="ph" title="폰 크기" src="${location.href.split('#')[0]}#in"></iframe>`); } return; }
    G.notice = '';
    if (d.sctGo) { if (d.sctGo !== 'home' && d.sctGo !== 'tank') G.notice = '시안에는 배양조 앱만 있다'; else G.tab = d.sctGo; }
    else if (d.sctSlot) G.slot = d.sctSlot;
    else if (d.sctPick) { const [v, n] = d.sctPick.split('|'); G[v] = n; if (v === 'who') G.slot = 'mix'; }
    else if (d.sctAct) return put();
    draw();
  });
  if (location.hash === '#in') $('#phone').remove();
  draw();
}

const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>배양조 시안</title>
<style>${TABLET_CSS}\n${LED_CSS}\n${scopeCss(SKIN.TABLET, '#sc-game')}
*{box-sizing:border-box}body{margin:0;height:100vh;height:100dvh;display:flex;flex-direction:column;background:#1b1f2a;color:${C.ink};font:15px/1.6 "Malgun Gothic",system-ui,sans-serif;color-scheme:only dark}
.ctl{display:flex;flex-wrap:wrap;gap:6px;padding:9px 14px;background:#11141d}.ctl button{font:inherit;font-size:13.5px;padding:5px 13px;border-radius:8px;border:1px solid ${C.line};background:${C.bar};color:${C.ink};cursor:pointer}
#sc-game{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:14px}
body.ph #sc-game{display:none}#ph{flex:1;width:390px;margin:10px auto;border:1px solid ${C.line};border-radius:14px}
#sc-game .sct .bt-apt{--c:minmax(0,1.2fr) minmax(0,.8fr) minmax(0,1.3fr) minmax(0,.8fr)}#sc-game .sct .bt-dots{margin:12px 0 4px;flex-wrap:wrap}#sc-game .sct-bd .sct-stats{margin-top:12px}#sc-game .sct-view>.sct-tpl{margin-bottom:14px}#sc-game .sct-picks+.sct-row{margin-top:14px}
</style>
<div class="ctl"><button id="night">🌙 하루 넘기기</button><button id="week">⏩ 일요일까지</button><button id="fuel"></button><button id="reset">처음으로</button><button id="phone">📱 폰 크기</button></div>
<div id="sc-game"></div>
<script>window.__FONT=${JSON.stringify(FONT_B64)};window.__APPS=${JSON.stringify(apps)};
window.__TAB=${mod('core/tablet.js')};
window.__LED=${mod('core/led.js')};
(${page})();
</script></html>`;
fs.writeFileSync(out, html);
console.log(`${(html.length / 1024).toFixed(0)}KB → ${path.relative(root, out)}`);
