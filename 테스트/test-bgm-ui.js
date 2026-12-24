const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.46.0 🎵 배경음악 — 어댑터의 진짜 조각을 진짜 크롬에서 튼다. 곡은 봇의 mp3 둘. 리수의 요소 감싸개만 가짜다(틀은 test-stream-ui.js와 같다). 플레이라이트가 없으면 건너뛴다.
const fs = require('fs'), path = require('path');
const kit = fs.readFileSync(__P('test-stream-ui.js'), 'utf8');
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', `${kit.slice(0, kit.indexOf('const tag = (w, t)'))}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname);
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]);
const song = (n) => fs.readFileSync(__P(`../바이오로이드/소리/배경음악/${n}.mp3`)).toString('base64');
const BOT = {
  simcore: '0.1', meta: { name: '음악 시험' }, vars: [{ id: 'sky', type: 'enum', enum: ['맑음', '비'], init: '맑음' }, { id: 'air', type: 'bool', init: false }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'emo', values: ['smile', 'sad'] }] }, { id: 'act', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'do', values: ['hug'] }] }] },
  vn: { on: true, read: 'click', names: { ann: '앤', bea: '비' }, bg: { weatherVar: 'sky' }, bgm: [{ name: 'm_night', packs: ['act'] }, { name: 'm_none', when: 'air' }, { name: 'm_day' }] },
};
const PRE = `
  hitDoc = wrap(document.documentElement);
  const store = new Map(); Risuai.pluginStorage = { getItem: async (k) => store.get(k) ?? null, setItem: async (k, v) => { store.set(k, v); } };
  const RAW = {}; Risuai.getCharacter = async () => ({ additionalAssets: [['m_day.mp3', 'a/day', 'mp3'], ['m_night.mp3', 'a/night', 'mp3']] }); Risuai.readImage = async (p) => { log.reads = (log.reads || 0) + 1; return Uint8Array.from(atob(RAW[p]), (c) => c.charCodeAt(0)); };
  modulePackState.moduleAssetNames = ['m_day.mp3', 'm_night.mp3', 'ann.smile', 'ann.sad', 'ann.hug', 'bea.smile'];
  // 갈아 끼우기 직전의 진짜 자리 — 어댑터의 어림과 견준다
  const swaps = []; { const p = Element.prototype, d = Object.getOwnPropertyDescriptor(p, 'innerHTML'); Object.defineProperty(p, 'innerHTML', { ...d, set(v) { const a = this.parentElement?.className === 'sim-bgm' && this.querySelector('audio[loop]'); if (a && vnFs?.bgm) swaps.push({ t: a.currentTime, name: vnFs.bgm.play?.name, from: vnFs.bgm.play?.from, at: vnFs.bgm.at.get(vnFs.bgm.play?.name) }); d.set.call(this, v); } }); }
  window.B = {
    raw: (o) => Object.assign(RAW, o), now: () => [...document.querySelectorAll('.sim-bgm audio')].map((a) => ({ loop: a.loop, t: a.currentTime, d: a.duration, on: !a.paused && !a.ended })), play: () => vnFs?.bgm?.play && { ...vnFs.bgm.play }, level: () => vnFs?.bgm?.level, swaps: () => swaps, store: () => [...store], hide: (x) => Object.defineProperty(document, 'hidden', { value: x, configurable: true }),
    turn: (s) => vnTurn(s), fast: () => { vnMem().at.get(vnFs.n).done = true; }, reads: () => log.reads, state: () => vnStateText(),
    async rms(from) { const a = document.querySelector('.sim-bgm audio[loop]'), b = await (await fetch(a.src)).arrayBuffer(), x = (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(b)).getChannelData(0), at = (s, n) => { let z = 0; const i = Math.floor((s < 0 ? x.length / 44100 + s : s) * 44100), m = Math.floor(n * 44100); for (let k = i; k < i + m && k < x.length; k++) z += x[k] * x[k]; return Math.round(10 * Math.log10(z / m + 1e-9)); }; return from.map(([s, n]) => at(s, n)); },
  };`;
const page = PAGE.replace(/\};\s*$/, `};${PRE}`);
const tag = (n, t) => `<img="${n}">\n\n"${t}"`;

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const raw = { 'a/day': song('bgm_day'), 'a/night': song('bgm_night') };
  const open = async (vars = {}) => {
    const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|못 틀/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: page }); await p.evaluate((x) => B.raw(x), raw); await p.evaluate(([s, v]) => T.boot(s, v), [BOT, vars]); await p.evaluate(() => { hitDoc = wrap(document.documentElement); });
    await p.mouse.click(5, 5); return p;
  };
  const until = async (p, f, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await p.waitForTimeout(60)) if (await p.evaluate(f)) return true; return false; };
  const jobs = [];
  jobs.push((async () => {   // 틀기 · 넘기기 · 되돌아오기
    const p = await open(); await p.evaluate((t) => T.turn(1, t, null), [tag('ann.smile', '하나'), tag('ann.sad', '둘'), tag('ann.hug', '셋'), tag('bea.smile', '넷')].join('\n\n'));
    await p.waitForTimeout(700); ck('전체화면이 아니면 안 난다', !(await p.evaluate(() => B.now())).length, '');
    await p.evaluate(() => vnFsOn());
    ck('전체화면 — 장면의 곡이 되풀이로 흐른다', await until(p, () => B.play()?.name === 'm_day' && B.now().some((x) => x.loop && x.on && x.t > 0.3)), J(await p.evaluate(() => [B.play(), B.now()])));
    const len = (await p.evaluate(() => B.now())).find((x) => x.loop).d; ck('한 번에 2분 반 넘게 — 되풀이하는 자리가 드물다', len >= 150 && len < 300, len);
    const v = await p.evaluate(() => B.rms([[0.02, 0.15], [20, 5], [-0.25, 0.2]])); ck('서서히 커지며 시작하고 서서히 작아지며 끝난다', v[0] < v[1] - 12 && v[2] < v[1] - 12, J(v));
    const go = async (n) => { for (let i = 0; i < Math.abs(n); i++) { await p.evaluate(() => B.fast()); await p.evaluate((s) => B.turn(s), Math.sign(n)); } };
    await go(1); await p.waitForTimeout(1200); const same = await p.evaluate(() => [B.play().name, B.now().filter((x) => x.on).length]); ck('같은 장면에서 넘기면 끊기지 않는다', J(same) === J(['m_day', 1]) && !(await p.evaluate(() => B.swaps())).length, J(same));
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(500); ck('메시지가 다시 그려져도 이어진다', (await p.evaluate(() => B.now())).some((x) => x.loop && x.t > 1.5) && !(await p.evaluate(() => B.swaps())).length, J(await p.evaluate(() => B.now())));
    await go(1); await p.waitForTimeout(150); await go(-1); await p.waitForTimeout(900); ck('휙 지나친 장면의 곡은 안 튼다', (await p.evaluate(() => B.play().name)) === 'm_day' && !(await p.evaluate(() => B.swaps())).length, '');
    await go(1); ck('그림이 나오면 그 곡으로 — 앞 곡은 꼬리로 남아 작아진다', await until(p, () => B.play()?.name === 'm_night') && await until(p, () => { const l = B.now(); return l.length === 2 && l.filter((x) => x.on).length === 2 && l.some((x) => !x.loop && x.d < 2.2); }, 1500), J(await p.evaluate(() => B.now())));
    const s1 = (await p.evaluate(() => B.swaps()))[0], sec = 1152 / 44100, real = s1.from * sec + s1.t, est = s1.at * sec; ck('꼬리가 듣던 자리에서 이어진다(0.12초 안)', Math.abs(real - est) < 0.12, `진짜 ${real.toFixed(3)} 어림 ${est.toFixed(3)}`);
    await p.waitForTimeout(2000); ck('꼬리는 끝나고 새 곡만 남는다', J((await p.evaluate(() => B.now())).map((x) => [x.loop, x.on]).sort()) === J([[false, false], [true, true]]), J(await p.evaluate(() => B.now())));
    await go(1); await p.waitForTimeout(900); ck('그 글이 끝날 때까지 그 곡이다', (await p.evaluate(() => B.play().name)) === 'm_night', '');
    await go(-2); ck('떠났던 곡으로 돌아오면 듣던 데서', await until(p, () => B.play()?.name === 'm_day') && (await p.evaluate(() => B.play().from)) === s1.at, J(await p.evaluate(() => B.play())));
    await p.evaluate((t) => T.turn(3, t, null), tag('ann.smile', '새 글')); await p.evaluate(() => T.sync()); await p.waitForTimeout(1000); ck('새 글이 와도 같은 장면이면 이어진다', (await p.evaluate(() => [B.play().name, B.now().filter((x) => x.loop && x.on).length])).join() === 'm_day,1' && (await p.evaluate(() => B.swaps())).length === 2, J(await p.evaluate(() => B.swaps())));
    ck('곡은 한 번씩만 읽는다', (await p.evaluate(() => B.reads())) === 2, await p.evaluate(() => B.reads())); ck('진단 줄에 나온다', /배경음악 2\/3\(m_day\)/.test(await p.evaluate(() => B.state())), await p.evaluate(() => B.state()));
    await p.evaluate(() => vnFsOff()); await p.waitForTimeout(250); const end = await p.evaluate(() => B.now()); await p.waitForTimeout(1500);
    ck('전체화면을 끄면 작아지며 멎고 흔적이 없다', end.every((x) => !x.loop) && !(await p.evaluate(() => document.querySelectorAll('.sim-bgm').length)), J(end));
    ck('오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
  })());
  jobs.push((async () => {   // 단추 · 가려진 탭 · 없는 곡
    const p = await open(); await p.evaluate((t) => T.turn(1, t, null), tag('ann.smile', '하나')); await p.evaluate(() => vnFsOn()); await until(p, () => B.play()); await p.evaluate(() => { const r = [...document.querySelectorAll('.x-risu-sim-vn-gear')].at(-1).getBoundingClientRect(); return T.click(r.left + r.width / 2, r.top + r.height / 2); });
    const press = () => p.evaluate(async () => { const r = [...document.querySelectorAll('.x-risu-sim-vn-bgm')].at(-1).getBoundingClientRect(); return T.click(r.left + r.width / 2, r.top + r.height / 2); }), label = () => p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-bgm')].at(-1).innerText.trim()), loud = () => p.evaluate(() => B.rms([[5, 5]])).then((x) => x[0]);
    const l0 = [await label(), await loud()], op = await press(); await p.waitForTimeout(400); const l1 = [await label(), await loud(), await p.evaluate(() => B.play().from > 0)];
    ck('[🎵 음악] — 보통에서 누르면 작게, 듣던 데서 6dB 아래로', op === 'bgm' && l0[0] === '🎵 음악 보통' && l1[0] === '🎵 음악 작게' && l1[1] < l0[1] - 3 && l1[2], J([l0, l1]));
    await press(); const off = await until(p, () => !B.play() && !B.now().some((x) => x.loop), 1500); ck('한 번 더 누르면 꺼진다', off && await label() === '🎵 음악 꺼짐', await label());
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); ck('다시 그려져도 단추의 글이 그대로다', await label() === '🎵 음악 꺼짐', await label());
    await press(); ck('또 누르면 크게 다시 튼다 — 단계는 기억한다', await until(p, () => B.play()?.db === 0) && await label() === '🎵 음악 크게' && J(await p.evaluate(() => B.store())).includes('high'), J(await p.evaluate(() => B.store())));
    await p.evaluate(() => B.hide(true)); ck('탭이 가려지면 쉰다', await until(p, () => !B.play(), 1500), ''); await p.evaluate(() => B.hide(false)); ck('돌아오면 다시 흐른다', await until(p, () => B.play()?.name === 'm_day', 1500), '');
    await p.evaluate(() => { document.querySelector('.msgs').style.display = 'none'; document.querySelector('.msgs').replaceChildren(); }); ck('다른 화면으로 가면 쉰다', await until(p, () => !B.play(), 3000), ''); await p.close();
    const q = await open({ air: true }); await q.evaluate((t) => T.turn(1, t, null), tag('ann.smile', '하나')); await q.evaluate(() => vnFsOn()); await q.waitForTimeout(1500);
    ck('카드에 없는 곡은 조용히 건너뛰고 까닭을 적는다. 되풀이해 찾지 않는다', !(await q.evaluate(() => B.play())) && q.errs.filter((x) => /m_none/.test(x)).length === 1, J(q.errs)); await q.close();
  })());
  await Promise.all(jobs.map((j) => j.catch((e) => ck('크롬 시험', false, e.stack || String(e)))));
  await b.close();
})().catch((e) => ck('크롬 시험', false, e.stack || String(e))).finally(() => {
  const n = R.filter((r) => r[0]).length;
  for (const [ok, name, x] of R) console.log(`${ok ? '✓' : '✗'} ${name}${!ok && x !== '' ? ` → ${String(x).slice(0, 500)}` : ''}`);
  console.log(`\ntest-bgm-ui: ${n} passed, ${R.length - n} failed`);
  process.exit(n === R.length ? 0 : 1);
});
