const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.61.0 — 모양(CSS) 한 번만 싣기 (커뮤니티 제보 2026-12-21 · 12-26: 답마다 CSS가 붙어 채팅이 길어지면 무겁다). 카드의 배경 임베딩에 표시 한 줄이 있는 봇만.
//   ① 나누기 — 어느 답에서나 같은 글자와 답마다 달라야 하는 것({uid}) ② 표시 — 더하고 빼면 글자까지 제자리
//   ③ 흐름 — 가짜 리수에 통째로: 지난 답만 빼고, 지금 답은 늘 제 CSS를 갖고, 배경이 안 그려지면 지금까지처럼 ④ 크롬 — 켜기 전과 뒤의 모양이 요소마다 같다
// 그림으로 보려면: node 테스트/test-css-once.js <폴더>
const fs = require('fs'), path = require('path');
const { boot, ok, until, sleep, J, C, SRC } = require('./fixtures/fake-risu');
const SC = new Function(SRC.slice(SRC.indexOf('const SimCore = (() => {'), SRC.indexOf('(async () => {')) + '; return SimCore;')();
const { safeStyles } = SC.require('outside');   // v1.78.1 — 배경에 실을 때도 남의 정규식에 안 걸리는 꼴로
const { splitCustom, onceStyles, onceSaving, addCssSlot, dropCssSlot, hasCssSlot, fillCssSlot, renderStatusHtml } = SC.require('render'), engine = SC.require('engine'), vn = SC.require('vn');
const R = [], ck = (n, c, x = '') => R.push([!!c, n, x]);
const styles = (h) => [...String(h).matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).filter((x) => x !== '.sim-status{}');   // 자리만 지키는 빈 것은 뺀다
const read = (f) => { const j = JSON.parse(fs.readFileSync(__P(f), 'utf8')); return j.schema || (j.lorebook ? JSON.parse(j.lorebook.find((l) => l.comment === '⚙simcore').content) : j); };
const BOT = (ui = {}) => ({ simcore: '0.1', meta: { name: '모양 시험' }, vars: [{ id: 'hp', label: '체력', type: 'int', init: 50, min: 0, max: 100 }], updater: { allow: [{ id: 'hp', maxDelta: 100 }] },
  statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'hp', bar: { max: 100 } }] }], customCSS: '.sim-group{color:#fa3}', ...ui } });

// ── ① 나누기 ──
{
  const cut = (css, more = {}) => splitCustom(BOT({ customCSS: css, ...more }));
  ck('다 같은 글자면 통째로 한 번', J(cut('.a{color:red}.b{top:0}')) === J({ once: '.sim-status .a{color:red}.sim-status .b{top:0}', each: '' }), J(cut('.a{color:red}.b{top:0}')));
  const t = cut('.a{color:#fff}#t1-{uid}:checked ~ .p1{display:block}.b{top:0}');
  ck('★ {uid} 규칙만 답에 남고 나머지는 한 번', t.once === '.sim-status .a{color:#fff}.sim-status .b{top:0}' && /^\.sim-status #t1-\w+:checked ~ \.p1\{display:block\}$/.test(t.each), J(t));
  const cls = cut('.a{top:0}.p-{uid}{top:1px}.b{top:2px}');
  ck('id가 아닌 {uid} 규칙은 순서가 뜻이 있다 — 거기서부터 끝까지 답에 남는다', cls.once === '.sim-status .a{top:0}' && /p-\w+\{top:1px\}\.sim-status \.b\{top:2px\}$/.test(cls.each), J(cls));
  const mixed = cut('#t1-{uid}:checked ~ .p1{top:0}#fixed .b{top:2px}');
  ck('뒤에 {uid} 없는 #id 규칙이 있어도 순서를 지킨다', mixed.once === '' && mixed.each.includes('#fixed'), J(mixed));
  const media = cut('.a{top:0}@media (max-width:500px){#t1-{uid}:checked ~ .p1{top:0}}.b{top:2px}');
  ck('묶음(@media) 안의 {uid}도 순서를 지킨다', media.once === '.sim-status .a{top:0}' && media.each.startsWith('@media') && media.each.endsWith('.b{top:2px}'), J(media));
  ck('카드 그림 주소는 한 번 실어도 된다', cut('.a{background:url({{raw::질감}})}').each === '' && cut('.a{background:url({{raw::질감}})}').once.includes('{{raw::질감}}'), '');
  ck('다른 CBS는 값이 답마다 다를 수 있다 — 통째로 답에', [cut('.a{width:{{getvar::x}}px}'), cut('{{#when::1}}.a{top:0}{{/when}}'), cut('.a{background:url({{raw::{{getvar::x}}}})}')].every((x) => x.once === '' && x.each), '');
  ck('괄호가 안 맞는 CSS도 통째로 답에', cut('.a{top:0').once === '', '');
  ck('템플릿 속 <style>도 같다', (() => { const x = splitCustom(BOT({ mode: 'template', template: '<style>.box{top:0}#a-{uid}:checked ~ .c{top:1px}</style><div class="box">{hp}</div>' })); return x.once.includes('.box{top:0}') && x.each.includes('#a-') && !x.each.includes('.box'); })(), '');
  const bot = BOT({ customCSS: '.a{color:red}#t-{uid}:checked ~ .p{top:0}' }), st = engine.initState(bot), full = renderStatusHtml(bot, st, null, null, { includeStyle: true, uid: '7' }), lean = renderStatusHtml(bot, st, null, null, { includeStyle: true, uid: '7', lean: true });
  ck('★ lean이면 그 답 번호의 규칙만', J(styles(lean)) === J(['.sim-status #t-7:checked ~ .p{top:0}']) && lean.replace(/<style>[\s\S]*?<\/style>/g, '') === full.replace(/<style>[\s\S]*?<\/style>/g, ''), J(styles(lean)));
  const bare = BOT(), b0 = engine.initState(bare), shape = (o) => renderStatusHtml(bare, b0, null, null, { includeStyle: true, uid: '7', ...o }).replace(/(?:<style>[\s\S]*?<\/style>)+/g, '<style/>');
  ck('★ 답에 실을 것이 없어도 <style> 자리는 남는다 — 없애면 리수가 넣는 빈 문단이 사라져 지난 글이 되는 순간 84px 준다', shape({ lean: true }) === shape({}) && shape({}).startsWith('<style/>'), shape({ lean: true }).slice(0, 60));
  ck('배경에 싣는 것 + 답에 남는 것 = 전에 싣던 것', [...styles(onceStyles(bot)), ...styles(lean)].join('').length === styles(full).join('').length, '');
  ck('안 켜면 옵션이 없던 때와 글자까지 같다', renderStatusHtml(bot, st, null, null, { includeStyle: true, uid: '7', lean: false }) === full, '');
  const bio = read('../바이오로이드/바이오로이드-스키마.json');
  ck('VN 봇은 무대의 것까지 한 번에 — 컷이 몇이든 다 들었다', onceStyles(bio).includes('.sim-vn-l-59{') && onceStyles(bio).includes('.sim-cast-chat') && onceSaving(bio) > 40000, `${onceStyles(bio).length} · 답마다 ${onceSaving(bio)}`);
  ck('상태창을 끈 봇에는 상태창의 것이 없다', onceStyles({ ...BOT(), statusUI: { mode: 'off' } }) === '', '');
}

// ── ② 표시 ──
{
  const olds = ['', '<style>.x{}</style>', '<div>\n배경\n</div>\n', undefined];
  ck('★ 더했다 빼면 글자까지 제자리', olds.every((h) => dropCssSlot(addCssSlot(h)) === (h ?? '') && hasCssSlot(addCssSlot(h)) && !hasCssSlot(h)), '');
  ck('두 번 더해도 하나 · 원래 글 뒤에 붙는다', addCssSlot(addCssSlot('가')) === addCssSlot('가') && addCssSlot('가').startsWith('가\n<!-- ⚙simcore:css -->'), '');
  ck('표시 자리만 바뀐다 — $가 든 CSS도 그대로', fillCssSlot('앞\n' + addCssSlot('') + '\n뒤', "<style>.a::after{content:'$&$1'}</style>") === "앞\n<style>.a::after{content:'$&$1'}</style>\n뒤", '');
  ck('묻히는 자리면 안 채운다 — 안 닫힌 주석 · <style>', fillCssSlot(addCssSlot('<!-- 열림'), 'x') === null && fillCssSlot(addCssSlot('<style>.a{}'), 'x') === null && fillCssSlot('표시 없음', 'x') === null, '');
}

// ── ③ 흐름 ──
const st = (hp, turn, more = {}) => J({ vars: { hp, ...more }, meta: { turn, setupDone: true, armed: {}, actionLastUsed: {}, eventLastFired: {}, firedOnce: {}, pendingNotifies: [] } });
const talk = (id, n) => ({ id, message: Array.from({ length: n * 2 }, (_, i) => (i % 2 ? { role: 'char', data: `장면 ${i}.\n\n⟦simcore:${i}⟧` } : { role: 'user', data: `말 ${i}` })) });
const saves = (id, n, cha = 'c0', more = {}) => Array.from({ length: n }, (_, k) => [`sim:${cha}:${id}:out:${k * 2 + 1}`, st(50 + k, k + 1, more)]);
const SLOT = addCssSlot('<div class="mine">내 배경</div>');
/** 답마다 <style>이 몇 개 붙었나 — 번호: 개수 */
const heavy = (w) => w.screen().filter((x) => /⟦|sim-status/.test(x.html)).sort((a, b) => a.i - b.i).map((x) => `${x.i}:${styles(x.html).length}`).join(' ');
const open = async (o) => { const w = await boot({ screen: true, ...o }); await w.painted(); await sleep(20); await w.painted(); return w; };
const flow = async () => {
  {
    const w = await open({ schema: BOT(), chars: [{ chats: [talk('A', 5)] }], store: new Map(saves('A', 5)) });
    ck('표시가 없는 봇은 지금까지처럼 답마다', heavy(w) === '1:2 3:2 5:2 7:2 9:2' && w.backs === 0, heavy(w));
  }
  {
    const w = await open({ schema: BOT(), chars: [{ bg: SLOT, chats: [talk('A', 5), talk('B', 3)] }], store: new Map([...saves('A', 5), ...saves('B', 3)]) });
    ck('★ 채팅을 열면 지난 답에는 CSS가 없고, 지금 답에만 있다', heavy(w) === '1:0 3:0 5:0 7:0 9:2', heavy(w));
    ck('★ 배경에 한 번 — 카드의 원래 배경은 그대로', styles(w.bg).join('') === styles(safeStyles(onceStyles(BOT()))).join('') && w.bg.startsWith('<div class="mine">내 배경</div>') && !w.bg.includes('⚙simcore'), w.bg.slice(0, 80));
    ck('카드에는 표시만 남는다 — CSS를 안 적는다', w.cur().backgroundHTML === SLOT, '');
    await w.send('간다', '새 장면.'); await w.settle(); await w.painted();
    ck('★ 새 답이 오면 앞 답의 CSS가 빠진다', heavy(w) === '1:0 3:0 5:0 7:0 9:0 11:2', heavy(w));
    await w.reroll('다시 쓴 장면.'); await w.settle(); await w.painted();
    ck('리롤해도 지금 답은 제 CSS를 갖는다', heavy(w) === '1:0 3:0 5:0 7:0 9:0 11:2', heavy(w));
    w.go(0, 1); await until(() => w.session()?.chatId === 'B'); await w.painted(); await sleep(20); await w.painted();
    ck('다른 채팅으로 옮겨도 같다', heavy(w) === '1:0 3:0 5:2' && styles(w.bg).length === 2, heavy(w));
    w.redraw(); await w.painted();
    ck('화면을 새로 그려도 같다 — 그사이에도 지금 답의 CSS는 화면에 있다', heavy(w) === '1:0 3:0 5:2' && styles(w.bg).length === 2, heavy(w));
    w.edit((m) => m.splice(4, 2)); await w.painted(); await sleep(60); await w.painted();
    ck('지금 답을 지우면 앞 답은 맨몸이어도 배경이 입힌다', styles(w.bg).length === 2, heavy(w));
    // 끄기 · 켜기 · 제거
    const off = await globalThis.__simcoreCssOnce.set(false); w.redraw(); await w.painted();
    ck('★ 끄면 카드의 원래 글만 남고 답마다 싣는다', off.ok && w.cur().backgroundHTML === '<div class="mine">내 배경</div>' && !/:0/.test(heavy(w)), J([off, heavy(w)]));
    const on = await globalThis.__simcoreCssOnce.set(true); w.redraw(); await w.painted(); await sleep(20); await w.painted();
    ck('★ 켜면 표시 한 줄만 더해진다', on.ok && w.cur().backgroundHTML === SLOT && heavy(w).startsWith('1:0'), J([on, heavy(w)]));
  }
  { // 배경을 안 그리는 리수
    const w = await open({ schema: BOT(), back: false, chars: [{ bg: SLOT, chats: [talk('A', 4)] }], store: new Map(saves('A', 4)), speed: 10 });
    await until(() => /7:2/.test(heavy(w)) && /1:2/.test(heavy(w)));
    ck('★ 배경을 안 그리는 리수에서는 지금까지처럼 답마다', heavy(w) === '1:2 3:2 5:2 7:2' && globalThis.__simcoreCssOnce.state().dead, heavy(w));
    const t = Date.now(); w.redraw(); await w.painted();
    ck('한 번 안 왔으면 다음부터는 안 기다린다', Date.now() - t < 40, `${Date.now() - t}ms`);
  }
  { // 배경이 답보다 늦게 그려진다
    const w = await open({ schema: BOT(), back: 150, chars: [{ bg: SLOT, chats: [talk('A', 4)] }], store: new Map(saves('A', 4)), speed: 1 });
    ck('배경이 조금 늦으면 기다렸다가 뺀다', heavy(w) === '1:0 3:0 5:0 7:2', heavy(w));
  }
  { // 묻히는 자리
    const w = await open({ schema: BOT(), chars: [{ bg: addCssSlot('<!-- 닫지 않은 주석'), chats: [talk('A', 3)] }], store: new Map(saves('A', 3)) });
    await until(() => /1:2/.test(heavy(w)));
    ck('카드의 배경 글이 표시를 삼키면 답마다 싣는다', heavy(w) === '1:2 3:2 5:2' && !styles(w.bg).length, heavy(w));
  }
  { // 다른 봇 — 앞 봇의 배경을 믿지 않는다
    const w = await open({ schema: BOT(), chars: [{ bg: SLOT, chats: [talk('A', 3)] }, { schema: BOT({ customCSS: '.sim-group{color:#0af}' }), chats: [talk('Z', 3)] }], store: new Map([...saves('A', 3), ...saves('Z', 3, 'c1')]) });
    w.go(1, 0); await until(() => w.session()?.chatId === 'Z'); await w.painted(); await sleep(20); await w.painted();
    ck('★ 표시가 없는 봇으로 옮기면 그 봇은 답마다', heavy(w) === '1:2 3:2 5:2', heavy(w));
    w.go(0, 0); await until(() => w.session()?.chatId === 'A'); await w.painted(); await sleep(20); await w.painted();
    ck('돌아오면 다시 한 번만', heavy(w) === '1:0 3:0 5:2', heavy(w));
  }
  { // 프로필마다 다른 모양
    const lore = [{ comment: '⚙simcore:파랑', content: J({ simcoreProfile: 1, diff: {} }) }], pf = SC.require('profile'), blue = BOT({ customCSS: '.sim-group{color:#00f}' });
    lore[0].content = pf.entryContent(pf.diffSchema(BOT(), blue), {});
    const w = await open({ schema: BOT(), chars: [{ bg: SLOT, lore, chats: [talk('A', 3), talk('B', 3)] }], store: new Map([...saves('A', 3), ...saves('B', 3, 'c0', { sim_profile: '파랑' })]) });
    const a = heavy(w), red = styles(w.bg).join('');
    w.go(0, 1); await until(() => w.session()?.chatId === 'B'); await w.painted(); await sleep(60); await w.painted();
    ck('★ 🔀 프로필마다 모양이 달라도 그 채팅의 것이 실린다', a === '1:0 3:0 5:2' && heavy(w) === a && red.includes('#fa3') && styles(w.bg).join('').includes('#00f') && !styles(w.bg).join('').includes('#fa3'), J([a, heavy(w)]));
  }
  { // VN 봇
    const vb = { ...BOT(), assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann'] }, { id: 'emo', values: ['smile'] }] }] }, vn: { on: true, names: { ann: '앤' } } };
    const chat = talk('A', 4); for (const m of chat.message) if (m.role === 'char') m.data = `<img="ann.smile">\n\n"안녕."\n\n${m.data}`;
    const w = await open({ schema: vb, chars: [{ bg: SLOT, chats: [chat], assets: [['ann.smile', 'x', 'webp']] }], store: new Map(saves('A', 4)) }), big = w.screen().sort((a, b) => a.i - b.i).filter((x) => x.i % 2).map((x) => x.html.length);
    ck('★ VN 무대의 CSS도 지난 답에서 빠진다', /^1:0 3:0 5:0 7:[3-9]/.test(heavy(w)) && big[0] < big[3] / 5 && styles(w.bg).join('').includes('.sim-vn-stage') && w.screen().every((x) => x.i % 2 === 0 || x.html.includes('sim-vn-frame')), J([heavy(w), big]));
  }
};

// ── ④ 크롬 ──
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); }
  return null;
}
// 리수의 마크다운 — <style>을 감추고 진짜 markdown-it을 태운다(리스바드가 있는 PC에서만. 없으면 HTML 그대로)
const MDIT = __P('../../RisuBard-v0.9.34-win-x64/node_modules/markdown-it'), md = fs.existsSync(MDIT) ? require(MDIT)({ html: true, breaks: true, typographer: true }).disable(['code']) : null;
const risu = (h) => (md ? md.render(h.replace(/<style>([\s\S]*?)<\/style>/g, (_, c) => `<risu-style>${Buffer.from(c).toString('hex')}</risu-style>`)).replace(/<risu-style>(\w*)<\/risu-style>/g, (_, x) => `<style>${Buffer.from(x, 'hex').toString()}</style>`) : h);
const chrome = async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('  (플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  try {
    const bots = [['바이오로이드', read('../바이오로이드/바이오로이드-스키마.json')], ['베리디아', read('../베리디아/베리디아-번들.json')], ['눈 속의 난로', fs.existsSync(__P('../설원/설원-스키마.json')) ? read('../설원/설원-스키마.json') : null],
      ['탭 템플릿({uid})', BOT({ mode: 'template', template: '<style>.tabs label{padding:4px}.p{display:none;color:#8cf}#a-{uid}:checked ~ .p1{display:block}#b-{uid}:checked ~ .p2{display:block;color:#fc8}.p{margin:6px}</style><div class="tabs"><input type="radio" name="t-{uid}" id="a-{uid}"><input type="radio" name="t-{uid}" id="b-{uid}" checked><label for="a-{uid}">하나</label><label for="b-{uid}">둘</label><div class="p p1">첫 {hp}</div><div class="p p2">둘째 {hp}</div></div>' })],
      ...Object.entries(SC.require('templates').TEMPLATES).map(([k, t]) => [`템플릿 ${k}`, t.schema || (typeof t.build === 'function' ? t.build() : null)])].filter(([, s]) => s?.statusUI);
    const look = (p) => p.evaluate(() => [...document.querySelectorAll('.m *')].filter((e) => e.tagName !== 'STYLE').flatMap((e) => { const layer = /sim-vn-l-\d/.test(e.className); return ['', '::before', '::after'].map((x) => { const c = getComputedStyle(e, x || null), r = x ? '' : (({ x, y, width, height }) => [x, y, width, height].map(Math.round).join())(e.getBoundingClientRect()); return [`${e.tagName}.${e.className}${x} ${r}`, ...[...c].filter((k) => !layer || !k.startsWith('animation')).map((k) => `${k}: ${c.getPropertyValue(k)}`)].join('\n'); }); }));
    // 그림 층(sim-vn-l-N)의 animation-* 설정값만 뺀다: 배경의 것에는 컷 60개의 전환이 다 들어 컷이 하나인 글의 층에도 걸린다. 컷이 여럿인 글과 섞인 채팅에서는 전부터 그랬고, 보이는 값(투명도 · 자리)은 여기서 그대로 견준다
    const bad = [], seen = [];
    const queue = bots.slice(), worker = async () => {
     const p = await b.newPage({ viewport: { width: 760, height: 900 } }); await p.emulateMedia({ reducedMotion: 'reduce' });
     for (let one; (one = queue.shift());) {
      const [name, s] = one;
      const state = engine.initState(s), msg = (uid, lean) => { const h = renderStatusHtml(s, state, null, null, { includeStyle: true, uid, lean }), cfg = vn.vnConfig(s); return cfg ? vn.renderVnMessage('"어서 와."\n\n문이 열렸다.', { cfg, packs: s.assets?.packs || [], n: Number(uid), assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, prevChars: [], statusHtml: h, statusTop: false, buttons: [], fsOk: true, fs: null, cast: null, lean, aired: false }).html : h; };
      const page = (lean) => `<!doctype html><body style="margin:0;background:#222;color:#ddd;font:15px/1.6 sans-serif"><style>p{margin:1.25em 0}</style><div>${lean ? onceStyles(s) : ''}</div>${['1', '3', '5'].map((u) => `<div class="m">${risu('첫 문단.\n\n' + msg(u, lean && u !== '5'))}</div>`).join('')}`;
      const got = [];
      for (const lean of [false, true]) { await p.setContent(page(lean)); await p.waitForTimeout(vn.vnConfig(s) ? 250 : 30); got.push(await look(p)); if (out && lean) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, name.replace(/[^\w가-힣]/g, '_') + '.png'), fullPage: true }); } }
      const at = got[0].findIndex((v, i) => v !== got[1][i]); seen.push(got[0].length);
      if (got[0].length < 6 || got[0].length !== got[1].length || at >= 0) bad.push(`${name}: ${at >= 0 ? `${got[0][at].split('\n')[0].slice(0, 60)} — ${got[0][at].split('\n').filter((l, i) => l !== got[1][at].split('\n')[i]).join(', ').slice(0, 300)}` : got.map((g) => g.length)}`);
     }
     await p.close();
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    ck(`★ 켜기 전과 뒤의 모양이 요소마다 같다 — 봇 ${bots.length}벌, 요소 ${seen.reduce((a, x) => a + x, 0)}개`, bots.length >= 12 && !bad.length, bad.join(' / '));
  } finally { await b.close(); }
};
(async () => { await chrome(); await flow(); })().catch((e) => ck('시험이 던졌다', false, e.stack.slice(0, 400))).finally(() => {
  for (const [good, n, x] of R) console.log(good ? 'PASS' : 'FAIL', n, good ? '' : '→ ' + x);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
