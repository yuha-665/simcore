const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.59.0 — VN 메시지의 CSS를 가볍게. 리수는 메시지마다 <style>을 통째로 해석하는데 한 덩이가 길수록 제곱으로 느려진다(4.5만 자 22ms → 여섯으로 나누면 9ms).
//   ① 규칙 사이에서만 나눠 싣는다 — 이어 붙이면 예전과 글자까지 같다. 제작자 CSS는 제 <style>에 따로: 오타가 있어도 틀은 남는다
//   ② 방송 규칙은 방송을 한 적이 있는 채팅에만 — 메시지의 CSS는 서로 덮으므로, 든 글과 안 든 글이 섞여도 모양이 같은지 크롬에서 견준다
const fs = require('fs'), path = require('path'), J = JSON.stringify;
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), ADAPTER = src.slice(src.indexOf('(async () => {'));
const SC = new Function(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '; return SimCore;')();
const vn = SC.require('vn'), R = [], ck = (n, ok, x = '') => R.push([!!ok, n, x]);

const PACK = { id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat'] }, { id: 'emo', values: ['smile', 'sad'] }] };
const BOT = (o = {}) => ({ vn: { on: true, names: { ann: '앤', bea: '비' }, fx: { breathe: true, enter: true, drift: true, sky: [{ fx: 'rain', when: '1' }], mood: { pop: ['smile'], sink: ['sad'] } }, ...o }, stream: { on: true, when: '1', title: '방송', css: '.sim-cast-top{color:#fed}' } });
const live = { live: { title: '저녁 방송', host: '앤', topic: '질문', viewers: 12, from: 1 }, chat: [{ i: 1, k: 'c', w: 'ㅇㅇ', b: '안녕' }, { i: 2, k: 'g', w: '언덕', b: '받아', a: 100, u: '코인' }], tools: true, post: true };
const TEXT = '<img="ann.smile">\n\n"어서 와."\n\n문이 열렸다.\n\n<img="bea.sad">\n\n"비가 와."\n\n<img="cat.smile">\n\n"그러게."';
const draw = (bot, o = {}) => vn.renderVnMessage(TEXT, { cfg: vn.vnConfig(bot), packs: [PACK], n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, startSky: 'rain', endSky: 'rain',
  prevChars: [], statusHtml: '<div class="sim-status">상태</div>', statusTop: false, buttons: [], fsOk: true, fs: null, cast: null, ...o }).html;
const styles = (h) => [...h.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
/** 괄호 짝이 맞나 — 나눈 자리가 규칙 사이인가 */
const whole = (css) => { let d = 0; for (const c of css) { if (c === '{') d++; else if (c === '}' && --d < 0) return false; } return d === 0; };

// ── ① 나눠 싣기 ──
{
  const cfg = vn.vnConfig(BOT()), h = draw(BOT()), s = styles(h);
  ck('★ 여러 <style>로 나뉜다 — 한 덩이가 1만 자를 안 넘는다', s.length > 2 && s.every((x) => x.length <= 10000), J(s.map((x) => x.length)));
  ck('★ 이어 붙이면 vnCss와 글자까지 같다 — 규칙도 순서도 그대로', s.join('') === vn.vnCss(cfg, 3), `${s.join('').length} / ${vn.vnCss(cfg, 3).length}`);
  ck('나눈 자리는 늘 규칙 사이다', s.every(whole) && s.every((x) => x), '');
  ck('자리는 예전 그대로 — 무대와 대사창 사이에 붙어 있다', /<\/div>(?:<style>[^<]*<\/style>)+<div class="sim-vn-box">/.test(h), '');
  ck('컷이 많아도(60) 규칙 사이에서만', (() => { const many = vn.vnStyles(cfg, 60); return [...many.matchAll(/<style>([^<]*)<\/style>/g)].every((m) => whole(m[1])) && many.replace(/<\/?style>/g, '') === vn.vnCss(cfg, 60); })(), '');
  const own = styles(draw(BOT({ css: '.sim-vn-box{color:#abc}' })));
  ck('★ 제작자 CSS는 제 <style>에 따로 — 우리 규칙과 안 섞인다', own.at(-1) === '.sim-vn-frame .sim-vn-box{color:#abc}.sim-vn-frame .sim-cast-top{color:#fed}' && !/#abc/.test(own.slice(0, -1).join('')), own.at(-1));
  const bad = styles(draw(BOT({ css: '.sim-vn-box{color:#abc' })));
  ck('★ 제작자 CSS에 닫는 괄호가 빠져도 우리 <style>은 성하다', bad.slice(0, -1).every(whole) && !whole(bad.at(-1)) && bad.slice(0, -1).join('') === own.slice(0, -1).join(''), '');
  const none = { vn: { on: true } };
  ck('제작자 CSS가 없으면 빈 <style>을 안 싣는다', styles(draw(none)).every((x) => x.trim()) && styles(draw(none)).join('') === vn.vnCss(vn.vnConfig(none), 3), '');
}

// ── ② 방송 규칙 ──
{
  const not = draw(BOT(), { aired: false }), yes = draw(BOT(), { aired: true }), on = draw(BOT(), { aired: false, cast: live });
  ck('★ 방송을 한 적이 없는 채팅에는 방송 규칙이 없다', !/sim-cast|\.sim-vn-frame\.sim-vn-live|sim-vn-k\d/.test(not) && not.length < yes.length - 8000, `${not.length} / ${yes.length}`);
  ck('방송을 한 적이 있으면 방송이 아닌 글에도 싣는다 · 안 알려 주면(게임 방법) 싣는다', /sim-cast/.test(yes) && styles(yes).join('') === styles(draw(BOT())).join(''), '');
  ck('방송인 글에는 무엇을 넘기든 싣는다', styles(on).join('') === styles(yes).join(''), '');
  const bare = BOT(); delete bare.stream.css;   // 방송 꾸밈은 맨 끝에 붙는다 — 가운데 덩이만 견주려고 뺀다
  const a = styles(draw(bare, { aired: false })).join(''), b = styles(draw(bare)).join(''), i = b.indexOf('.sim-vn-frame.sim-vn-live');
  ck('나머지 규칙은 글자도 순서도 같다 — 방송 덩이 하나만 빠진다', i > 0 && b.slice(0, i) === a.slice(0, i) && b.endsWith(a.slice(i)) && b.length > a.length, `${a.length} / ${b.length}`);
  ck('어댑터: 이 글이 방송이거나, 이 채팅에 방송 채팅이 쌓인 적이 있으면 싣는다', /aired: !!onAir \|\| session\.current\.stream\?\.seq > 1/.test(ADAPTER), '');
}

// ── ③ 크롬 — 섞여도 모양이 같다 ──
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', __P('../../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) { const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe }); }
  return null;
}
(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) console.log('  (플레이라이트가 없어 크롬 시험은 건너뜀)');
  else {
    try {
      const pic = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect x="260" y="60" width="312" height="1156" fill="#c88"/></svg>');
      const show = (hs) => `<!doctype html><html><body style="margin:0;background:#222;color:#ddd;font:16px/1.6 sans-serif">${hs.map((h, i) => `<div class="chattext" id="m${i}">${h.replace(/\{\{raw::[^}]*\}\}/g, pic)}</div>`).join('')}</body></html>`;
      const look = async (p, id) => p.evaluate((q) => [...document.querySelectorAll(`#${q} *`)].filter((e) => e.tagName !== 'STYLE').flatMap((e) => ['', '::before', '::after'].map((x) => { const c = getComputedStyle(e, x); return `${e.className}${x}|${[...c].map((k) => `${k}:${c.getPropertyValue(k)}`).join(';')}`; })), id);
      const air = draw(BOT(), { cast: live, n: 1 }), plain = (aired) => draw(BOT(), { aired, n: 3 });
      for (const w of [1100, 390]) {
        const p = await b.newPage({ viewport: { width: w, height: 900 } });
        await p.emulateMedia({ reducedMotion: 'reduce' });   // 움직이는 중의 값이 섞이지 않게
        const got = {};
        for (const [k, hs] of [['둘 다 실음', [air, plain(true)]], ['뒤 글에는 없음', [air, plain(false)]]]) { await p.setContent(show(hs)); await p.waitForTimeout(600); got[k] = [await look(p, 'm0'), await look(p, 'm1')]; }
        const [x, y] = Object.values(got), diff = (i) => x[i].findIndex((v, n) => v !== y[i][n]);
        for (const paged of [false, true]) {   // 앞 글이 방송 전의 것이고, 뒤의 방송 글이 전체화면일 때
          const full = draw(BOT(), { cast: live, n: 3, fs: { pin: { left: 0, top: 0, width: w, height: 900 }, paged } }), l = [];
          for (const aired of [true, false]) { await p.setContent(show([draw(BOT(), { aired, n: 1 }), full])); await p.waitForTimeout(400); l.push(await look(p, 'm1')); }
          const at = l[0].findIndex((v, n) => v !== l[1][n]);
          ck(`★ ${w}px 전체화면(${paged ? '눌러 읽기' : '스크롤'}): 앞 글에 방송 규칙이 없어도 방송 글이 그대로다`, l[0].length > 60 && at < 0, at < 0 ? '' : l[0][at].slice(0, 80));
        }
        ck(`★ ${w}px: 방송 글 뒤에 방송 규칙이 없는 글이 와도 방송 글이 그대로다`, x[0].length > 60 && x[0].length === y[0].length && diff(0) < 0, diff(0) < 0 ? String(x[0].length) : x[0][diff(0)].slice(0, 80));
        ck(`${w}px: 규칙이 없는 글도 있는 글과 모양이 같다`, x[1].length > 60 && diff(1) < 0, diff(1) < 0 ? '' : x[1][diff(1)].slice(0, 80));
        await p.close();
      }
    } finally { await b.close(); }
  }
  const bad = R.filter(([ok]) => !ok);
  for (const [ok, n, x] of R) if (!ok || process.argv.includes('-v')) console.log(ok ? '  ok  ' : '  XX  ', n, ok ? '' : `→ ${x}`);
  console.log(`[test-vn-style] ${R.length - bad.length}/${R.length} 통과`);
  if (bad.length) process.exit(1);
})().catch((e) => { console.log(e); process.exit(1); });
