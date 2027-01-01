const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.78.1 🛡 남의 정규식 — 리수는 우리가 낸 화면에도 프리셋 · 모듈의 화면용 정규식을 건다. 소악마 모듈이 VN을 지우고 CSS ERROR를 냈다(2027-01-01 제보).
//   ① CSS의 뜻은 그대로(크롬이 읽은 규칙으로 견준다)이면서 한 줄짜리 꾸미기에 안 걸린다  ② `# Response` 앞을 지워도 무대 · 상태창 · 편지가 남는다
// 정규식은 같은 일을 하는 것을 여기서 새로 썼다 — 남의 모듈은 옮기지 않는다.
const fs = require('fs'), path = require('path'), J = JSON.stringify;
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
const SC = new Function(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '; return SimCore;')();
const O = SC.require('outside'), V = SC.require('vn'), render = SC.require('render');
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${String(x).slice(0, 400)}`); ok ? pass++ : fail++; };
const styles = (h) => [...String(h).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);

// ── 흔한 꾸미기들 ──
const DRESS = {
  '"대사"를 상자로': [/((?:^|[\s.!?,"'}>\]-]))("(?:(?!").|"(?=[a-zA-Z]))*?[-.,?!~…*)]")/g, '$1\n\n<div class="q">$2</div>\n\n'],
  '"대사" 색': [/(?<!url\()"([^"\n]+)"/g, '<span class="q">"$1"</span>'],
  "'생각'": [/(?<!url\()'([^'\n]+)'/g, "<i>'$1'</i>"],
  '*강조*': [/\*([^*\n]+)\*/g, '<em>$1</em>'],
  '**굵게**': [/\*\*([^*\n]+)\*\*/g, '<b>$1</b>'],
};
const hurt = (css) => Object.entries(DRESS).filter(([, [re, to]]) => css.replace(re, to) !== css).map(([n]) => n);

// ── 봇들 ──
const find = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (/^(?:node_modules|\.git|dist|이전판)$/.test(e.name) ? [] : find(path.join(dir, e.name))) : e.name.endsWith('.json') ? [path.join(dir, e.name)] : []));
const bots = [];
for (const d of ['베리디아', '얼헌', '아틀리에', '바이오로이드', '설원']) for (const f of fs.existsSync(__P('..', d)) ? find(__P('..', d)) : []) {
  let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  const s = j.vars && j.statusUI ? j : (j.lorebook || []).filter((x) => x.comment === '⚙simcore').map((x) => { try { return JSON.parse(x.content); } catch { return null; } })[0];
  if (s?.statusUI) bots.push([path.relative(__P('..'), f), s]);
}
const sheets = new Map();
for (const [n, s] of bots) { const c = V.vnConfig(s), p = render.statusCssParts(s, '7'); for (const [k, css] of [...(c ? styles(V.vnStyles(c, 12)).map((x, i) => [`${n} VN ${i}`, x]) : []), [`${n} 상태창`, p.base], [`${n} 꾸밈`, p.custom]]) if (css.trim() && ![...sheets.values()].includes(css)) sheets.set(k, css); }
sheets.set('편지지', SC.require('letters').sheetRules().join(''));
const OWN = '/* "제목" 같은 *메모* */.a[class*="x-y"]>*,.a *:hover{content:"a * b /* c */";background:url("a;b{c}.png");width:calc(100% * 2 - 1px*3)}.a[data-k="3"],.a[style*="auto"]{font-family:"Noto Serif",\'x\';margin:0/**/1px}@media (min-width:1px){.a::after{content:"★";color:red}.b{--v:{{getvar::c}};top:{{? {{getvar::a}} * 2}}px}}';
sheets.set('손으로 쓴 것', OWN.replace(/\{\{[^{}]*\{\{[^{}]*\}\}[^{}]*\}\}|\{\{[^{}]*\}\}/g, '1'));

{
  ck('봇의 CSS를 모았다', sheets.size > 8 && [...sheets.keys()].some((k) => k.includes('VN')), [...sheets.keys()].join());
  const vn = [...sheets].filter(([k]) => k.includes(' VN '));
  ck('고치기 전의 VN CSS는 걸린다 — 시험이 헛돌지 않는다', vn.some(([, c]) => hurt(c).includes('"대사"를 상자로')) && vn.some(([, c]) => hurt(c).includes('*강조*')), '');
  const bad = [...sheets, ['글자가 든 것', '.a::before{content:"★"}.b::after{content:"끝!"}.c{font-family:"Noto Serif","A B"}']].filter(([k]) => k !== '손으로 쓴 것').flatMap(([k, c]) => hurt(O.safeCss(c)).map((h) => `${k}: ${h}`));
  ck('★ 대사와 강조를 꾸미는 정규식이 우리 CSS를 안 건드린다', !bad.length, bad.join(' | '));
  const own = O.safeCss(OWN);
  ck('★ CSS 속 CBS는 글자까지 그대로', own.includes('{{getvar::c}}') && own.includes('{{? {{getvar::a}} * 2}}'), own);
  ck('따옴표 안과 주소는 그대로 · 주석은 빠진다', own.includes('"\\\na * b /* c */"') && own.includes('url("a;b{c}.png")') && !/제목|메모/.test(own) && /margin:0 1px/.test(own), own);
  ck('두 번 태워도 같은 규칙', O.safeCss(own).replace(/\s+/g, '') === own.replace(/\s+/g, ''), '');
  ck('<style> 밖은 글자까지 그대로', O.safeStyles('"어서 와." *웃는다* <style>.a{x:""}.b{}</style> "응; {그래}"').replace(/<style>[\s\S]*<\/style>/, '') === '"어서 와." *웃는다*  "응; {그래}"', '');
  ck('망가진 CSS에서도 안 죽는다', ['', null, '"', "'", '/*', '{{', '}}', '[a="', '*', '.a{content:"'].every((x) => typeof O.safeCss(x) === 'string'), '');
  const all = [...sheets.values()].join(''), t0 = process.hrtime.bigint(); for (let i = 0; i < 10; i++) O.safeCss(all); const ms = Number(process.hrtime.bigint() - t0) / 1e7;
  ck('빠르다 — 10만 자에 10ms 안', ms / all.length * 1e5 < 10, `${all.length}자 ${ms.toFixed(1)}ms`);
}

// ── 머리글 ──
const STORY = '아침이 밝았다.\n\n<img="rose.smile">\n"좋은 아침!"\n\n<img="viola.smile">\n"벌써 일어났어?"';
{
  const o = O.openReply;
  ck('★ 머리글이 없으면 글자까지 그대로', [STORY, '# 첫째 날\n\n글', '응답이 없었다.\n\n# 응답하라\n', 'C# Response', '<Thoughts>\na\n</Thoughts>\n글'].every((t) => o(t) === t), '');
  for (const h of ['# Response', '# 응답', '## **Response**', '**# 응답**', '#応答', '# 响应  ', '# OOC']) ck(`머리글만 걷는다: ${h}`, o(`${h}\n\n${STORY}`) === STORY, o(`${h}\n\n${STORY}`));
  ck('★ 그 앞에 적힌 것은 생각으로', o(`먼저 로제를 부른다.\n\n# Response\n\n${STORY}`) === `<Thoughts>\n먼저 로제를 부른다.\n</Thoughts>\n\n${STORY}`, o(`먼저 로제를 부른다.\n\n# Response\n\n${STORY}`));
  ck('벌써 생각으로 묶였거나 여는 표식만 빠졌어도 한 벌', [`<Thoughts>\n계획\n</Thoughts>\n\n# 응답\n${STORY}`, `계획\n</Thoughts>\n\n# 응답\n${STORY}`, `<Thoughts>\n계획\n\n# 응답\n${STORY}`].every((t) => o(t) === `<Thoughts>\n계획\n</Thoughts>\n\n${STORY}`), '');
  ck('★ 늘 지워지는 번호 줄도 같이', o(`# 응답\n\n## 볼륨 1: 봄\n### 챕터 2: 밭\n\n#### Chatindex: 3∮\n\n${STORY}`) === `## 볼륨 1: 봄\n### 챕터 2: 밭\n\n\n${STORY}`, o(`# 응답\n\n## 볼륨 1: 봄\n### 챕터 2: 밭\n\n#### Chatindex: 3∮\n\n${STORY}`));
  const tail = o(`# 응답\n\n${STORY}\n\n# OOC\n\n다음은 어떻게 할까요?`); ck('★ 글 뒤에 붙은 OOC는 본문을 안 삼킨다', tail === `${STORY}\n\n**OOC**\n\n다음은 어떻게 할까요?`, tail);
  ck('머리글 없이 그림이 든 본문 뒤의 OOC도', o(`${STORY}\n\n# OOC\n\n질문`) === `${STORY}\n\n**OOC**\n\n질문`, o(`${STORY}\n\n# OOC\n\n질문`));
  ck('윈도우 줄바꿈', o(`계획\r\n# Response\r\n\r\n${STORY}`) === `<Thoughts>\n계획\n</Thoughts>\n\n${STORY}`, J(o(`계획\r\n# Response\r\n\r\n${STORY}`)));
}

// ── 훅까지 — 그린 것에 지우는 정규식을 걸어 본다 ──
const HEAD = '#[*\\t ]*(?:Response|응답|OOC)[*\\t ]*(?=\\r?\\n|$)';
/** 생각을 숨기는 모듈이 하는 일: 머리글 앞의 태그와 글을 지우고, 글 처음을 생각으로 열어 </Thoughts>까지 지운다. 번호 줄도 지운다 */
const hideThink = (h) => h.replace(new RegExp(`</?[A-Za-z][\\w:-]*(?:[ \\t][^>\\r\\n]*)?>(?=[\\s\\S]*?${HEAD})`, 'gm'), '').replace(/^/, '<Thoughts>\n\n').replace(new RegExp(`^${HEAD}(?:\\r?\\n)?`, 'im'), '</Thoughts>\n\n')
  .replace(/<Thoughts\b[^>]*>[\s\S]*?<\/Thoughts[ \t]*>/gi, '').replace(/^#+\s*Chatindex.*\n?/gm, '');
const PACK = [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['rose', 'viola'] }, { id: 'emo', values: ['smile'] }] }];
const REPLIES = { '보통 답': STORY, '머리글': `# Response\n\n${STORY}`, '생각과 머리글': `<Thoughts>\n계획을 세운다.\n</Thoughts>\n\n# 응답\n\n#### Chatindex: 3∮\n\n${STORY}`, '안 묶인 생각': `계획을 세운다.\n\n# 응답\n\n${STORY}` };
{
  const cfg = V.vnConfig({ vn: { on: true } }), make = (t) => V.renderVnMessage(t, { cfg, n: 1, assetSet: new Set(['rose.smile', 'viola.smile']), picks: null, packs: PACK, buttons: [], statusHtml: '<div class="sim-status">상태</div>', at: { i: 0, age: 0 }, fresh: false }), base = make(STORY);
  for (const [n, t] of Object.entries(REPLIES)) {
    const r = make(t), seen = hideThink(O.safeStyles(r.html));
    ck(`★ VN · ${n} — 무대와 그림 둘, 상태창이 남고 쪽 수가 같다`, /class="sim-vn-frame/.test(seen) && (seen.match(/<div class="sim-vn-layer /g) || seen.match(/sim-vn-l-\d/g) || []).length > 0 && /raw::rose\.smile/.test(seen) && /raw::viola\.smile/.test(seen) && /sim-status/.test(seen) && r.pages.length === base.pages.length && !/계획을|Chatindex/.test(seen), `${r.pages.length}/${base.pages.length} ${seen.slice(0, 200)}`);
  }
}
const BOT = (ui = {}, more = {}) => ({
  simcore: '0.1', meta: { name: '시험' }, vars: [{ id: 'gold', label: '금화', type: 'int', init: 100, min: 0, max: 99999 }], rules: { onTurn: [], events: [] }, actions: [],
  promptState: { template: '금화 {gold}' }, updater: { allow: [{ id: 'gold', maxDelta: 9000 }] }, statusUI: { mode: 'auto', groups: [{ label: '상태', items: [{ var: 'gold' }] }], ...ui }, ...more,
});
(async () => {
  const { boot } = require('./fixtures/fake-risu');
  const LETTER = '[편지: 로제]\n오늘도 고마워요.\n[/편지]';
  const cases = [['상태창이 아래', BOT()], ['상태창이 위', BOT({ position: 'top' })], ['VN', BOT({}, { vn: { on: true }, assets: { packs: PACK } })], ['VN · 상태창이 위', BOT({ position: 'top' }, { vn: { on: true }, assets: { packs: PACK } })]];
  for (const [n, schema] of cases) {
    const got = [];
    for (const [rn, t] of Object.entries(REPLIES)) {
      const w = await boot({ schema, assets: [], screen: true, chars: [{ assets: [['rose.smile', 'x', 'png'], ['viola.smile', 'x', 'png']] }] });
      await w.send('안녕', t); await w.painted(); const html = w.screen().at(-1).html, seen = hideThink(html);
      if (!/<div class="sim-status"/.test(seen) || (schema.vn && !/class="sim-vn-frame/.test(seen)) || !/벌써 일어났어/.test(seen) || /계획을/.test(seen)) got.push(`${rn}: ${seen.replace(/<style>[\s\S]*?<\/style>/g, '').slice(0, 160)}`);
      if (styles(html).some((c) => hurt(c).length)) got.push(`${rn}: CSS가 걸린다`);
    }
    ck(`★ 훅까지 · ${n} — 어느 답에서도 ${schema.vn ? '상태창과 무대가' : '상태창이'} 남는다`, !got.length, got.join(' ∥ '));
  }
  {
    const plain = async (schema, t) => { const w = await boot({ schema, screen: true }); await w.send('안녕', t); await w.painted(); return w.screen().at(-1).html; };
    const t = `<Thoughts>\n계획\n</Thoughts>\n\n${STORY}`, h = await plain(BOT({ position: 'top' }), t);
    ck('위에 놓는 상태창은 생각 뒤에', h.startsWith('<Thoughts>') && h.indexOf('</Thoughts>') < h.indexOf('sim-status') && h.indexOf('sim-status') < h.indexOf('아침이 밝았다'), h.slice(0, 120));
    const low = await plain(BOT(), `# 응답\n\n${STORY}`); ck('상태창이 아래인 봇의 글은 머리글까지 그대로', low.startsWith(`# 응답\n\n${STORY}`), low.slice(0, 80));
  }

  // ── 크롬 — 규칙이 그대로인가 ──
  const pw = [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')].reduce((a, p) => { if (a || !p) return a; try { return require(p); } catch { return a; } }, null);
  const b = pw && await (async () => { try { return await pw.chromium.launch(); } catch { const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'); for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); } return null; } })();
  if (!b) console.log('  (플레이라이트가 없어 크롬 시험은 건너뜀)');
  else {
    const p = await b.newPage();
    const diff = await p.evaluate((list) => { const read = (css) => { const e = document.createElement('style'); e.textContent = css; document.head.append(e); const t = [...e.sheet.cssRules].map((r) => r.cssText.replace(/\s+/g, ' ').replace(/ ?\* ?/g, '*')); e.remove(); return t; }; return list.map(([k, x, y]) => { const a = read(x), c = read(y), i = a.findIndex((t, n) => t !== c[n]); return { k, n: a.length, ok: a.length === c.length && i < 0, was: a[i], now: c[i] }; }); }, [...sheets].map(([k, c]) => [k, c, O.safeCss(c)]));
    const bad = diff.filter((d) => !d.ok);
    ck(`★ 크롬이 읽은 규칙이 고치기 전과 하나도 안 다르다 (${diff.length}장 ${diff.reduce((s, d) => s + d.n, 0)}개)`, !bad.length && diff.every((d) => d.n), J(bad.slice(0, 2)));
    await b.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
