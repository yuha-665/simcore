const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.54.0 📱 좁은 화면의 VN 전체화면 — 폰 너비에서 대사창이 기둥(28%)에 갇혀 한 줄에 네 글자이던 것. 진짜 크롬에서 자리와 폭을 잰다.
// 도구는 test-stream-ui.js의 것(어댑터의 진짜 조각)을 그대로 쓴다. 그림으로 보려면: node 테스트/test-vn-narrow.js <폴더>
const fs = require('fs'), path = require('path');
const kit = fs.readFileSync(__P('test-stream-ui.js'), 'utf8');
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', kit.slice(0, kit.indexOf('const tag = (w, t)')) + '\nreturn {PAGE,HTML,findPlaywright,launch};')(require, __dirname);
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const BOT = (vn) => ({
  simcore: '0.1', meta: { name: '좁은 화면' }, vars: [{ id: 'gold', label: '돈', type: 'int', init: 1, min: 0, max: 9 }],
  actions: [{ id: 'home', label: '🏠 돌아가기', effects: [] }, { id: 'sleep', label: '🌙 잠자기', effects: [] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  vn: { on: true, figPct: 90, statusPct: 40, buttonsPct: 10, names: { ann: '앤', bea: '비' }, actions: ['home', 'sleep'], ...vn },
});
// 상태창은 여섯 줄쯤 되는 진짜 크기로
const ROWS = Array.from({ length: 6 }, (_, i) => `<div style="padding:3px 12px">상태 줄 ${i + 1}</div>`).join('');
const MARK = `상태 ' + i + '</div>`; if (!PAGE.includes(MARK)) throw new Error('시험 도구의 상태창 자리가 바뀌었다');
const PG = PAGE.replace(MARK, () => `${ROWS}</div>`);
const TEXT = '눈이 그친 아침이다. 창밖이 온통 하얗고 난로에서 장작이 탁탁 소리를 낸다.\n\n<img="ann.smile">\n\n“일어나셨어요? 불은 제가 지켜보고 있었어요. 오늘은 숲길부터 가 볼까요?”\n\n<img="bea.sad">\n\n“저는 조금 더 자고 싶은데요.”';

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const view = async (w, h, vn) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    await p.setContent(HTML); await p.addScriptTag({ content: PG });
    await p.evaluate(([s, t, how]) => { Risuai.pluginStorage = { getItem: async (k) => ({ 'sim:vn-read:c': how })[k] ?? null, setItem: async () => {} }; return T.boot(s, {}).then(() => T.turn(1, t, null)).then(() => vnFsOn()); }, [BOT(vn), TEXT, vn.read]);
    await p.waitForTimeout(900);
    return p;
  };
  const box = (p) => p.evaluate(() => {
    const f = [...document.querySelectorAll('.x-risu-sim-vn-frame')].filter((e) => e.offsetWidth).at(-1), get = (c) => { const e = [...f.querySelectorAll('.x-risu-' + c)].find((x) => x.getBoundingClientRect().width > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; };
    return { frame: (({ left, top, width, height }) => ({ x: left, y: top, w: width, h: height, b: top + height }))(f.getBoundingClientRect()), status: get('sim-status'), text: get('sim-vn-box'), btns: get('sim-vn-btns'), menu: get('sim-vn-menu'), hide: get('sim-vn-hide'), place: get('sim-vn-place') };
  });
  const over = (a, c) => !!a && !!c && a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1;
  const jobs = [];
  for (const layout of ['right', 'center']) for (const read of ['click', 'scroll']) for (const [w, h] of [[390, 844], [360, 640]]) jobs.push((async () => {
    const n = `${w}×${h} ${layout === 'center' ? '가운데' : '오른쪽'} · ${read === 'click' ? '눌러서' : '스크롤로'}`, p = await view(w, h, { layout, read }), m = await box(p), F = m.frame;
    ck(`${n} — 상태창 · 대사창 · 단추가 화면 폭을 다 쓴다`, [m.status, m.text, m.btns].every((e) => e && Math.abs(e.w - F.w) <= 2), J(m));
    ck(`${n} — 서로 안 겹친다`, !over(m.status, m.text) && !over(m.text, m.btns) && !over(m.menu, m.status) && !over(m.menu, m.hide) && !over(m.hide, m.status), J(m));
    ck(`${n} — 대사창이 읽을 만하다 (화면의 1/4 이상)`, m.text.h >= F.h * 0.25, J(m.text)); ck(`${n} — 단추까지 화면 안에 있다`, m.btns.b <= F.b + 1 && m.hide.r <= F.w + 1, J([m.btns, m.hide]));
    ck(`${n} — 상태창과 대사창 사이로 인물이 보인다`, m.text.y - m.status.b >= (h > 700 ? 80 : 20), `${m.text.y - m.status.b}px`);
    if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${w}-${layout}-${read}.png`) }); }
    const press = async (e) => { await p.evaluate(([x, y]) => T.click(x, y), [e.x + e.w / 2, e.y + e.h / 2]); await p.waitForTimeout(700); return box(p); }, z = await press(m.hide); if (out) await p.screenshot({ path: path.join(out, `${w}-${layout}-${read}-숨김.png`) });
    ck(`${n} — 숨기면 손잡이만 남고 눌러서 되돌릴 수 있다`, z.hide && z.hide.b <= F.b + 1 && z.hide.r <= F.w + 1 && !over(z.menu, z.hide) && (z.text.y >= F.b - 2 || z.text.x >= F.w - 2), J(z));
    const y = await press(z.hide); ck(`${n} — 다시 누르면 제자리`, J([y.text, y.hide]) === J([m.text, m.hide]), J(y));
    ck(`${n} — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
  })());
  for (const layout of ['right', 'center']) jobs.push((async () => {   // PC는 그대로 — 기둥 28%
    const p = await view(1280, 800, { layout, read: 'click' }), m = await box(p), W = Math.round(m.frame.w * 0.28);
    ck(`PC ${layout} — 기둥 폭은 예전 그대로`, [m.status, m.text, m.btns].every((e) => Math.abs(e.w - W) <= 1) && Math.abs(m.text.x - (layout === 'center' ? m.frame.w * 0.36 : m.frame.w * 0.72)) <= 2, J(m)); await p.close();
  })());
  await Promise.all(jobs); await b.close();
})().catch((e) => ck('시험', false, e.stack)).then(() => {
  for (const [ok, n, x] of R) console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`);
  const bad = R.filter((r) => !r[0]).length; console.log(`\n${R.length - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
});
