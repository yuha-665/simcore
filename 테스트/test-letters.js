const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.73.0 💌 손편지 — 부탁(언제 · 누가 · 무엇을) · 답에서 거두기 · 편지지로 바꾸기 · VN의 쪽 · 편지함. 화면은 test-letters-ui.js
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), M = SC.require('papers'), L = SC.require('letters'), V = SC.require('vn'), { validateSchema } = SC.require('validate'), J = JSON.stringify;
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`✗ ${n} → ${String(x).slice(0, 600)}`); } };
const bot = (f = () => {}) => { const s = {
  simcore: '0.1', meta: { name: '편지 시험' }, time: { start: '2187-08-09 19:00', advance: 'explicit', calendar: 'gregorian', expose: ['month', 'dom'] },
  vars: [{ id: 'due', label: '때', type: 'bool', init: false }, { id: 'who', label: '사람', type: 'text', init: '로제 · 비올라' }], actions: [{ id: 'go', label: '열기', effects: [{ set: 'due', expr: 'true' }] }],
  promptState: { template: '[현황] {who}' }, vn: { on: true, names: { rose: '로제' } },
  papers: { on: true, items: [{ id: 'mail', look: 'letter', when: 'due', from: '{who}', ask: '{month}월의 일을 적는다.', title: '생일' }] } }; f(s); return s; };
const boot = (s) => { const st = E.initState(s); st.meta.setupDone = true; return st; };
const turn = (s, st, { arm = [], text = '', mut } = {}) => { let x = st; for (const a of arm) x = E.toggleAction(s, x, a).state; const send = E.sendPhase(s, x, { rng: () => 0.5 }); if (mut) mut(send.state); return { p: send.promptBlock, st: E.outputPhase(s, send.state, {}, {}, { rng: () => 0.5, pinText: text }).state }; };
const TWO = '문을 열었다.\n\n<letter from="rose">처음 만난 날\n비가 왔죠.\n\n고마워요.</letter>\n\n<letter from="비올라">짧게 쓸게.</letter>\n\n둘이 웃었다.';

{ // 읽기
  const f = (t) => L.find(t).map((x) => [x.who, x.text, x.open]);
  ck('두 통 — 쓴 사람과 글', J(f(TWO)) === J([['rose', '처음 만난 날\n비가 왔죠.\n\n고마워요.', false], ['비올라', '짧게 쓸게.', false]]), J(f(TWO)));
  ck('표식을 틀리게 써도 — 한글 이름 · 작은따옴표 · 따옴표 없이 · 큰 글자', J([f("<편지 from='로제'>가</편지>"), f('<Letter from=로제>나</Letter>'), f('<letter 보낸이="로제">다</letter>')]) === J([[['로제', '가', false]], [['로제', '나', false]], [['로제', '다', false]]]), '');
  ck('안 닫으면 다음 편지나 상태창 표식 앞까지 — 쓰는 중인 것', J(f('<letter from="a">하나\n<letter from="b">둘</letter>')) === J([['a', '하나', true], ['b', '둘', false]]) && J(f('<letter from="a">하나\n\n⟦simcore:3⟧')) === J([['a', '하나', true]]), J(f('<letter from="a">하나\n\n⟦simcore:3⟧')));
  ck('그림 태그와 강조 표시는 걷는다 · 편지가 아닌 말은 안 건드린다', J(f('<letter from="a"><img="rose.smile">**참** 고마워</letter>')) === J([['a', '참 고마워', false]]) && !f('letter from me, <letters> 편지를 썼다').length, '');
  const d = L.dress('앞 글\n<letter from="rose">{gold} <b>x</b> & "y"\n\n둘</letter>뒤 글', { rose: '로제' });
  ck('편지지 — 한 줄짜리 덩이로 앞뒤가 떨어지고, 이름은 보일 이름으로, 글자는 안전하게', d.split('\n\n').length === 3 && d.startsWith('앞 글\n\n<div class="ltr ') && d.endsWith('뒤 글') && d.includes('>로제<') && !d.includes('{gold}') && !d.includes('<b>') && L.dress('그냥 글') === '그냥 글', d);
}
{ // 부탁과 거두기
  const s = bot(), a = turn(s, boot(s)), b = turn(s, a.st, { arm: ['go'], text: TWO }), c = turn(s, b.st, { text: '다음 글' }), box = b.st.papers.box;
  ck('때가 되기 전에는 아무것도 안 간다', !a.p.includes('손편지') && J(a.st.papers.box) === '[]', a.p);
  ck('참이 된 그 답에 부탁 — 쓸 사람 · 꼴 · 무엇을', b.p.includes('[손편지]') && b.p.includes('쓰는 사람: 로제 · 비올라') && b.p.includes('<letter from="쓴 사람 이름">') && b.p.includes('8월의 일을 적는다.'), b.p);
  ck('답에서 거둬 날짜와 까닭을 적는다. 그 뒤에는 다시 안 부탁한다', J(box) === J([{ w: '로제', t: '처음 만난 날\n비가 왔죠.\n\n고마워요.', d: '2187년 8월 9일', y: '생일' }, { w: '비올라', t: '짧게 쓸게.', d: '2187년 8월 9일', y: '생일' }]) && !b.st.papers.ask && !c.p.includes('손편지') && c.st.papers.box.length === 2, J([box, c.p]));
  const n1 = turn(s, a.st, { arm: ['go'], text: '편지를 안 썼다' }), n2 = turn(s, n1.st, { text: '또 안 썼다' }), n3 = turn(s, n2.st, {});
  ck('안 쓰면 다음 답에 한 번만 더', n1.p.includes('[손편지]') && n2.p.includes('[손편지]') && !n3.p.includes('손편지'), '');
  ck('종이로는 안 뜬다', !b.st.papers.now.length && !M.papersOf(s, b.st), J(b.st.papers.now));
  const many = turn(s, { ...b.st, papers: { ...b.st.papers, box: Array.from({ length: L.CAPS.KEEP }, (_, i) => ({ w: 'x' + i, t: 'y' })) } }, { text: TWO }).st.papers.box;
  ck('많아지면 옛것부터 놓는다', many.length === L.CAPS.KEEP && many.at(-1).w === '비올라' && many[0].w === 'x2', J(many[0]));
  const plain = bot((x) => { x.papers.items = [{ id: 'm', look: 'memo', when: 'due', title: '쪽지' }]; }), pp = turn(plain, boot(plain), { text: TWO });
  ck('손편지가 없는 봇 — 상태도 글도 그대로', !('box' in pp.st.papers) && !M.hasLetters(plain) && !V.vnConfig(plain).letters, J(pp.st.papers));
}
{ // VN — 한 통이 한 쪽
  const s = bot(), cfg = V.vnConfig(s), show = (t, more = {}) => V.renderVnMessage(t, { cfg, n: 3, packs: [], assetSet: new Set(), endWords: {}, endPlace: '', statusHtml: '', at: 0, ...more }), r = show(TWO);
  ck('무대 — 네 쪽(글 · 편지 · 편지 · 글), 편지 쪽에만 표시와 봉투', r.pages.length === 4 && (r.html.match(/ sim-vn-lp"/g) || []).length + (r.html.match(/ sim-vn-lp /g) || []).length === 2 && r.html.includes('ltr-o-1') && r.html.includes('ltr-o-2') && !r.html.includes('ltr-o-0"') && r.html.includes(':has(.sim-vn-pg-1.sim-vn-at)'), J([r.pages.length, r.html.match(/ltr-o-\d/g)]));
  ck('편지가 없는 글에는 편지 CSS도 안 싣는다', !show('그냥 글').html.includes('ltr-'), '');
  ck('편지지 CSS에 줄머리 //@ 나 빈 줄이 없다', !/\n\s*\n/.test([...L.sheetRules(), ...L.overRules()].join('')), '');
}
{ // 편지함 · 검증
  const h = L.boxHtml([{ w: '로제', t: '가', d: '8월', y: '생일' }, { w: '비올라', t: '나<', d: '9월' }]);
  ck('편지함 — 새것부터, 눌러 펼친다. 비었으면 그렇다고', h.indexOf('비올라') < h.indexOf('로제') && (h.match(/<details>/g) || []).length === 2 && h.includes('나&lt;') && L.boxHtml([]).includes('아직 받은 편지가 없어요'), h);
  const errs = (f) => { const v = validateSchema(bot(f)); return [v.errors.map((e) => e.path + e.msg), v.warnings.map((e) => e.path + e.msg)]; }, tab = (x) => { x.party = { label: '태블릿', nav: 'apps', tabs: [{ id: 'mail', label: '편지', panel: 'letters' }] }; };
  ck('검증 — 그대로는 통과, 편지함도 된다', !errs()[0].length && !errs(tab)[0].length, J([errs(), errs(tab)]));
  ck('검증 — 편지가 없는 봇의 편지함 · 모르는 변수 · 무엇을 쓸지 없음 · 다른 종이의 from', errs((x) => { tab(x); x.papers.items = [{ id: 'm', look: 'memo', when: 'due' }]; })[0].some((e) => e.includes('손편지가 필요')) && errs((x) => { x.papers.items[0].from = '{nope}'; })[0].length === 1 && errs((x) => { delete x.papers.items[0].ask; })[1].some((e) => e.includes('무엇을')) && errs((x) => { x.papers.items.push({ id: 'm', look: 'memo', when: 'due', from: 'a' }); })[1].some((e) => e.includes('손편지')), '');
}
console.log(`test-letters: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
