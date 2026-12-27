const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.69.0 떠난 사람은 무대에서 내려간다 — core/exits.js(규칙) · core/vn.js(컷 · 무대 · 그리기)
//
// 유저 실기(2026-12-27): 생산실에서 인사만 하고 헤어진 초텐쨩이 놀이공원 데이트 내내 옆에 서 있었다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const vn = globalThis.__SC.require('vn'), X = globalThis.__SC.require('exits');
const R = []; const ck = (n, c, x = '') => R.push([!!c, n, x]);
const J = JSON.stringify, eq = (n, got, want) => ck(n, J(got) === J(want), `받음 ${J(got)} · 기대 ${J(want)}`);

// ── ① 규칙 ── a · b = 그림, A · B = 서술에 이름, . = 이름 없는 서술, / = 장면이 바뀌는 자리
const plan = (s, o) => [...X.exitPlan([...s].map((c) => (c === '/' ? { k: 'turn' } : /[a-z]/.test(c) ? { k: 'img', who: c } : { k: 'say', of: c === '.' ? [] : [c.toLowerCase()] })), o)].map(([i, w]) => `${i}${w.join('')}`).join(' ');
eq('① 장면이 바뀌고 다음 장면에 안 나오면 그 자리에서 내려간다', plan('.a./.b.b'), '3a');
eq('① 같이 간 사람은 남는다 — 그림이 있거나, 서술에 이름이 있거나', [plan('ab/.a.b'), plan('ab/B.a')], ['', '']);
eq('① 그 장면에만 없고 나중에 다시 나와도 그 장면에서는 없다', plan('ab/a./b'), '2b 5a');
eq('① 뒤에 글이 없는 구분선은 장면이 아니다', plan('ab/'), '');
eq('① 그림 없는 장면에는 아무도 안 선다', plan('ab/..'), '2ab');
eq('① 다른 사람만 넷 — 두 번째에서 비킨다', plan('a.b.b.b.b'), '4a');
eq('① 셋까지는 듣고 있는 사람이다', [plan('abbb'), plan('abbba')], ['', '']);
eq('① 이름이 나오면 그때부터 다시 센다', [plan('abbAbb'), plan('aAbbbb')], ['', '3a']);
eq('① 한참 뒤에 다시 말해도 그 사이에는 비켜 있다 (끝에 발소리만 난 사람도)', [plan('abbbba'), plan('abbbbbA')], ['2a', '2a']);
eq('① 자리가 둘이면 셋째가 온 사람과 바뀐 사람은 이미 없다', plan('abc/c'), '3b');
eq('① 앞 글에서 이어 선 사람도 내려간다', [plan('./.', { here: ['a'] }), plan('./A', { here: ['a'] })], ['1a', '']);
eq('① 쓰는 중에는 새 장면의 그림이 나올 때까지 기다린다', [plan('ab/.', { live: true }), plan('ab/.a', { live: true }), plan('ab/./a', { live: true })], ['', '2b', '2ab']);
{
  const on = ['***', '---', '* * *', '───', '◇ ◇ ◇', '※', '◆', '<hr>', '  ***  ', '~~~~'], off = ['', '-', '**', '…', '* 하나', '**굵게**', '--- 뒤', '1.', '"***"'];
  eq('① 구분선으로 보는 줄', [on.filter((x) => !X.TURN_RE.test(x)), off.filter((x) => X.TURN_RE.test(x))], [[], []]);
  eq('① 서술만 — 대사 · 태그를 뺀다', ['앤이 웃었다. "베라도 와!" 앤이 갔다.', '“베라는?” 앤.', '"닫는 걸 잊은 베라', '<b>앤</b>'].map((t) => X.narration(t).replace(/\s+/g, ' ').trim()), ['앤이 웃었다. 앤이 갔다.', '앤.', '', '앤']);
}

// ── ② 글 → 컷 → 무대 ──
const who = ['ann', 'bea', 'cat'], names = { ann: '앤', bea: '베라', cat: '캣' };
const packs = [{ id: 'f', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', label: '인물', values: who }, { id: 'e', label: '표정', values: ['calm', 'smile', 'sad'] }] }];
const T = (w, e = 'calm') => `<img="${w}.${e}">\n"말."`;
const S = (x = {}, more = {}) => ({ vn: { on: true, names, bg: { placeVar: 'loc', places: { 공장: 'factory', 놀이공원: 'park' } }, ...x }, ...more });
const show = (text, ctx = {}, x = {}) => vn.renderVnMessage(text, { cfg: vn.vnConfig(S(x)), n: 3, assetSet: null, picks: new Map(), packs, startWords: { place: 'factory' }, startPlace: '공장', endWords: { place: 'factory' }, endPlace: '공장', prevChars: [], statusHtml: '', buttons: [], ...ctx });
const layers = (html) => html.split(/<div class="(?:sim-vn-lon )?sim-vn-layer /).slice(1).map((l) => ({ bg: /raw::bg\.(\w+)/.exec(l)?.[1] || '-', who: [...l.matchAll(/<img class="sim-vn-ch sim-vn-ch-([lcr])([^"]*)" src="\{\{raw::(\w+)/g)].map((m) => `${m[1]}${/solo/.test(m[2]) ? '+' : ''}${/slip/.test(m[2]) ? '~' : ''}:${m[3]}`).join(' ') }));
const stage = (t, c, x) => layers(show(t, c, x).html).map((l) => l.who);
const DATE = `공장 문 앞.\n\n${T('ann')}\n\n베라가 문을 열었다.\n\n***\n\n놀이공원 문은 낮았다.\n\n${T('bea')}\n\n베라가 뛰었다.\n\n${T('bea', 'smile')}`;
eq('② ★ 헤어진 사람은 구분선에서 내려가고, 둘째 장면은 빈 배경에서 시작한다', stage(DATE), ['c:ann', '', 'c:bea', 'c:bea']);
eq('② 구분선 바로 뒤가 그림이면 그 그림과 한 장면', stage(`${T('ann')}\n\n***\n\n${T('bea')}`), ['c:ann', 'c:bea']);
eq('② 내려갈 사람이 없으면 구분선은 컷이 아니다', stage(`${T('ann')}\n\n${T('bea')}\n\n***\n\n둘이 걸었다.\n\n${T('ann')}\n\n${T('bea')}`), ['c:ann', 'l:ann r:bea', 'l:ann r:bea', 'l:ann r:bea']);
eq('② 한참 조용한 사람은 비키고, 남은 사람은 제 쪽에 선다', stage([T('ann'), ...Array(4).fill(T('bea'))].join('\n\n')), ['c:ann', 'l:ann r:bea', 'r+~:bea', 'r+:bea', 'r+:bea']);
eq('② 오른쪽 사람이 비키면 왼쪽 사람은 가운데로', stage([T('ann'), T('bea'), ...Array(4).fill(T('ann'))].join('\n\n')), ['c:ann', 'l:ann r:bea', 'l:ann r:bea', 'c~:ann', 'c:ann', 'c:ann']);
eq('② 새로 온 사람은 빈 왼쪽에 선다 — 남아 있던 사람은 안 움직인다', stage([T('ann'), ...Array(4).fill(T('bea')), T('cat')].join('\n\n')).slice(-2), ['r+:bea', 'l:cat r:bea']);
eq('② 돌아온 사람은 다시 등장한다', (show([T('ann'), ...Array(4).fill(T('bea')), T('ann')].join('\n\n')).html.match(/sim-vn-ch-l sim-vn-in" src="\{\{raw::ann/g) || []).length, 1);
eq('② 장소 이동 — 따라간 사람만 남는다', stage(`${T('ann')}\n\n${T('bea')}\n\n놀이공원에 닿았다.\n\n베라가 웃었다.\n\n${T('bea', 'smile')}`, { moveAnchor: '놀이공원에 닿았다', endWords: { place: 'park' }, endPlace: '놀이공원' }), ['c:ann', 'l:ann r:bea', 'r+~:bea', 'r+:bea']);
eq('② 끄면 전처럼 자리를 뺏길 때까지 (leave: false)', stage(DATE, {}, { leave: false }), ['c:ann', 'l:ann r:bea', 'l:ann r:bea']);
eq('② 떠난 글이 끝난 뒤 다음 글에 이어 설 사람', [show(DATE).lastChars, show(`${T('ann')}\n\n***\n\n아무도 없었다.`).lastChars], [['bea.smile'], []]);
{   // 라이브 방송은 다 같이 앉아 있는 자리
  const C = { ...S(), stream: { on: true } }, cfg = vn.vnConfig(C), live = { host: '앤', members: [], from: 1 };
  let got = null; try { got = layers(vn.renderVnMessage([T('ann'), ...Array(5).fill(T('bea'))].join('\n\n'), { cfg, n: 3, assetSet: null, picks: new Map(), packs, endWords: { place: 'factory' }, endPlace: '공장', prevChars: [], statusHtml: '', buttons: [], cast: { live, chat: [], drip: null } }).html).map((l) => l.who); } catch (e) { got = e.message; }
  eq('② 라이브 방송에서는 아무도 안 내린다', Array.isArray(got) ? got.at(-1) : got, 'l:ann r:bea');
}
eq('② 앞 글에서 이어 선 사람 — 그림 없는 글의 구분선에서도', [stage('하나.\n\n***\n\n둘.', { prevChars: ['ann.calm'] }), stage('하나.\n\n***\n\n앤이 웃었다.', { prevChars: ['ann.calm'] }), stage('하나.', { prevChars: ['ann.calm'] })], [['c:ann', ''], ['c:ann'], ['c:ann']]);
{
  const t = `${T('ann')}\n\n${T('bea')}\n\n***\n\n둘이`;
  eq('② 쓰는 중 — 새 장면이 막 시작했을 때는 그대로, 그림이 나오면 정한다', [stage(t, { more: true }).at(-1), stage(`${t} 걸었다.\n\n${T('bea')}`, { more: true }).at(-1), stage(t).at(-1)], ['l:ann r:bea', 'r+:bea', '']);
}
eq('② 코드 울타리 · 상자 안의 줄은 장면이 아니다', [stage(`${T('ann')}\n\n\`\`\`\n***\n\`\`\`\n\n글.`), stage(`${T('ann')}\n\n<div>\n---\n</div>\n\n글.`).length], [['c:ann'], 1]);
{
  const many = Array.from({ length: 80 }, (_, i) => `${T(who[i % 2])}\n\n***\n\n글.`).join('\n\n'), h = show(many);
  ck('② 구분선이 많아도 층은 60까지', layers(h.html).length <= 60 && h.pages.every((p) => p.layer < 200), layers(h.html).length);
}

// ── ③ 단추로 떠난 턴 — 배경이 앞서가지 않는다 ──
{
  const go = { startWords: { place: 'park' }, startPlace: '놀이공원', endWords: { place: 'park' }, endPlace: '놀이공원', left: { words: { place: 'factory' }, place: '공장', sky: '', tune: null } };
  const bg = (t, c = {}, x = {}) => layers(show(t, { ...go, ...c }, x).html).map((l) => l.bg).join(' ');
  eq('③ ★ 떠나는 장면은 떠난 곳의 배경, 구분선부터 새 곳', bg(DATE), 'factory park park park');
  eq('③ 처음부터 그곳이면 그대로 (구분선 앞 서술에 새 장소가 나온다)', bg(`놀이공원 문을 지났다.\n\n${T('bea')}\n\n***\n\n놀이공원이 저물었다.\n\n${T('bea')}`), 'park park');
  eq('③ 구분선 앞의 대사에 나온 것은 아직 도착이 아니다', bg(`"놀이공원 가자."\n\n${T('ann')}\n\n***\n\n놀이공원 문은 낮았다.\n\n${T('bea')}`), 'factory park park');
  eq('③ 구분선이 없거나, 새 장면에 장소가 안 나오면 전과 같다', [bg(`문을 열었다.\n\n${T('bea')}\n\n놀이공원.`), bg(`문.\n\n${T('ann')}\n\n***\n\n한낮.\n\n${T('bea')}`)], ['park', 'park park park']);
  eq('③ 장소가 그대로인 턴 · 끈 봇은 상관없다', [bg(DATE, { left: { ...go.left, place: '놀이공원' } }), bg(DATE, {}, { leave: false })], ['park park park park', 'park park park']);
  eq('③ 첫 줄이 그림이 아니어도 첫 화면은 떠난 곳이다', bg(`문.\n\n***\n\n놀이공원.\n\n${T('bea')}`), 'factory park park');
  eq('③ 단추로 떠났으면 앞 글의 사람은 안 데려온다', layers(show('아직 쓰는 중', { ...go, prevChars: ['ann.calm'], more: true }).html).map((l) => l.who), ['']);
}

// ── ④ 손으로 적는 퇴장 ──
{
  const two = `${T('ann')}\n\n${T('bea')}\n\n`;
  eq('④ ⟦무대: 앤 퇴장⟧ — 이름표의 이름으로도, 그림 이름으로도', ['앤 퇴장', '퇴장 ann', '모두 퇴장', '앤, 베라 퇴장'].map((c) => stage(`${two}⟦무대: ${c}⟧\n\n글. 앤과 베라.`).at(-1)), ['r+~:bea', 'r+~:bea', '', '']);
  const r = show(`${two}⟦무대: 앤 퇴장⟧\n\n베라가 남았다.`);
  ck('④ 배경은 안 바뀌고, 글에도 안 보인다', new Set(layers(r.html).map((l) => l.bg)).size === 1 && !/퇴장/.test(r.html), layers(r.html).map((l) => l.bg));
  const cs = (specs) => specs.map((s) => ({ words: { place: 'park' }, place: s }));
  eq('④ 장소와 함께', layers(show(`${two}⟦무대: 놀이공원 | 앤 퇴장⟧\n\n베라.`, { cueScenes: cs }).html).at(-1), { bg: 'park', who: 'r+~:bea' });
  eq('④ 모델에게는 안 보낸다', vn.dropCues('하나.\n⟦무대: 앤 퇴장⟧\n둘.'), '하나.\n둘.');
}

// ── ⑤ 설정 · CSS ──
{
  const errs = (leave) => { const out = []; vn.validateVn(S({ leave }), { varsById: new Map(), exprIds: new Set(['loc']), mapNames: null, hasHour: true, packCount: 1, err: (p, m) => out.push(p), warn: () => {}, checkExpr: () => {} }); return out; };
  eq('⑤ leave는 true/false', [errs(true), errs(false), errs(undefined), errs('no')], [[], [], [], ['$.vn.leave']]);
  eq('⑤ 켠 것이 기본 — 설정에 안 적힌다', ['leave' in vn.vnConfig(S()), vn.vnConfig(S({ leave: true })).leave, vn.vnConfig(S({ leave: false })).leave], [false, undefined, false]);
  for (const layout of ['right', 'center']) {
    const css = vn.vnCss(vn.vnConfig(S({ layout })), 3);
    ck(`⑤ CSS: 혼자 남은 사람의 자리가 있다 (${layout})`, /\.sim-vn-ch-r\.sim-vn-solo\{left:/.test(css) && !/undefined|NaN/.test(css), '');
  }
}

const bad = R.filter(([c]) => !c);
for (const [c, n, x] of R) if (!c) console.log(`❌ ${n}${x ? ` — ${x}` : ''}`);
console.log(`\n[test-vn-exit] ${R.length - bad.length}/${R.length} 통과`);
process.exit(bad.length ? 1 : 0);
