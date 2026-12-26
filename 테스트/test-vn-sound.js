const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.43.0 🔊 표정 소리 — 규칙은 코어로, 언제 나는지는 진짜 크롬에서 재생이 시작된 순간(playing)을 잡아 본다. 틀은 test-stream-ui.js의 것을 떼어 쓴다.
// 플레이라이트가 없으면 크롬 시험은 건너뛴다. 그림으로 보려면: node 테스트/test-vn-sound.js <폴더>
const fs = require('fs'), path = require('path'), R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), eq = (n, a, b) => ck(n, J(a) === J(b), `${J(a)} ≠ ${J(b)}`);
const kit = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), { PAGE, HTML, BOT, CORE, findPlaywright, launch } = new Function('require', '__dirname', `${kit.slice(0, kit.indexOf('const tag = (w, t)'))}\nreturn { PAGE, HTML, BOT, CORE, findPlaywright, launch };`)(require, __dirname);
(0, eval)(`${CORE}\n;globalThis.__SC = SimCore;`);
const vn = __SC.require('vn'), { validateSchema } = __SC.require('validate'), { decodeHitClass } = __SC.require('render');

const EMO = ['calm', 'wow', 'mad', 'shy', 'sad'], MOOD = { pop: ['wow'], shake: ['mad'], close: ['shy'], sink: ['sad'] }, SOUND = { se_pop: ['wow'], se_mad: ['mad'], se_shy: ['shy'], se_none: ['sad'] };
const bot = (fx) => ({ ...BOT, assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: EMO }] }] }, vn: { ...BOT.vn, fx } });
const lead = (x) => x > 100 && x < 800;   // 소리를 튼 때 → 그림이 움직인 때(ms). 한가하면 0.15~0.25초, 시험을 한꺼번에 돌리는 바쁜 PC에서는 더 걸린다 — 지킬 것은 순서다
const close = (x) => x > 20 && x < 800;   // 스크롤로 읽을 때 — 거의 같이, 그래도 소리가 먼저. 한가하면 0.06초쯤 (v1.44.1)
const S = bot({ breathe: true, enter: true, mood: MOOD, sound: SOUND }), NAMES = [...['ann', 'bea'].flatMap((w) => EMO.map((e) => `${w}.${e}`)), 'se_pop', 'se_mad', 'se_shy'];
const say = (...l) => l.map(([w, e, t]) => `<img="${w}.${e}">\n\n"${t || e}"`).join('\n\n');

// ── 규칙 ──
{
  const run = (sound) => { const r = validateSchema(bot({ mood: MOOD, sound })), at = (l) => l.map((x) => x.path).filter((p) => /fx/.test(p)); return [at(r.errors), at(r.warnings)]; };
  eq('검증: 맞게 적으면 조용하다', run(SOUND), [[], []]);
  eq('검증: 배열 · 글 · 못 쓰는 이름은 오류', [run([])[0], run({ se: 'wow' })[0], run({ 'a:b': ['wow'] })[0], run({ se: [1] })[0]], [['$.vn.fx.sound'], ['$.vn.fx.sound.se'], ['$.vn.fx.sound.a:b'], ['$.vn.fx.sound.se']]);
  eq('검증: 없는 표정은 경고', run({ se: ['wow', 'zzz'] }), [[], ['$.vn.fx.sound.se[1]']]);
  eq('설정: 빈 줄 · 못 쓰는 줄은 뺀다', vn.vnConfig(bot({ sound: { a: [' wow '], b: [], 'c}': ['wow'] } })).fx.sound, [{ name: 'a', of: ['wow'] }]);
  ck('설정: 쓸 소리가 없으면 칸이 없다', !('sound' in vn.vnConfig(bot({ sound: {} })).fx) && !('sound' in vn.vnConfig(bot({ mood: MOOD })).fx), '');
  const TEXT = say(['ann', 'calm'], ['ann', 'wow'], ['ann', 'wow', '또'], ['bea', 'mad'], ['ann', 'shy'], ['ann', 'sad'], ['ann', 'wow']);
  const draw = (fx, names = NAMES, o = {}) => vn.renderVnMessage(TEXT, { cfg: vn.vnConfig(bot(fx)), n: 1, assetSet: names && new Set(names), picks: new Map(), packs: S.assets.packs, prevChars: [], statusHtml: '', buttons: [], ...o }).html;
  const html = draw(S.vn.fx), rings = [...html.matchAll(/sim-vn-layer sim-vn-l-(\d+)[^"]*?(?: sim-vn-(rg-\d+))?"/g)].map((m) => m[2] || '-');
  eq('층마다: 소리 번호 — 이어지는 표정과 카드에 없는 소리는 없음', rings, ['-', 'rg-0', '-', 'rg-1', 'rg-2', '-', 'rg-0']);
  eq('소리 자리: 이 글에 나오는 것만 한 번씩, 미리 받지 않는다', [...html.matchAll(/<audio class="sim-vn-se-(\d)" preload="none" src="\{\{raw::(\w+)\}\}">/g)].map((m) => m[2]), ['se_pop', 'se_mad', 'se_shy']);
  // 리수는 추가 에셋 이름에 확장자를 붙여 두기도 한다(se_pop.mp3) — 유저 실기: 동작은 되는데 소리만 없었다 (v1.43.1)
  const MP3 = NAMES.map((x) => (/^se_/.test(x) ? `${x}.mp3` : `${x}.webp`)).concat(NAMES.filter((x) => !/^se_/.test(x)));
  const srcs = (h) => [...h.matchAll(/<audio class="sim-vn-se-\d" preload="none" src="\{\{raw::([^}]+)\}\}">/g)].map((m) => m[1]);
  eq('카드 이름에 .mp3가 붙어 있어도 찾고, 부를 때는 카드에 있는 이름 그대로', srcs(draw(S.vn.fx, MP3)), ['se_pop.mp3', 'se_mad.mp3', 'se_shy.mp3']);
  eq('봇이 .mp3까지 적었는데 카드에는 없어도 찾는다', srcs(draw({ ...S.vn.fx, sound: { 'se_pop.mp3': ['wow'] } })), ['se_pop']);
  ck('소리 자리에는 저절로 나는 것이 없다', !/autoplay/.test(html), '');
  const plain = draw({ ...S.vn.fx, sound: undefined });
  ck('안 적은 봇: 소리 흔적이 없다', !/sim-vn-(se|snd|ring|rg-|mute|go)/.test(plain) && !/<audio/.test(plain), '');
  const bare = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '');
  ck('카드에 소리가 없으면 단추도 자리도 없다 · 이름을 못 읽었을 때도', bare(draw(S.vn.fx, NAMES.filter((x) => !/^se_/.test(x)))) === bare(plain) && !/<audio/.test(draw(S.vn.fx, null)), '');
  ck('꺼 둔 채 다시 그려지면 꺼진 단추로', /sim-vn-mute/.test(draw(S.vn.fx, NAMES, { fs: { mute: true } }).slice(0, 200)) && !/sim-vn-mute/.test(draw({ mood: MOOD }, NAMES, { fs: { mute: true } }).slice(0, 200)), '');
  eq('단추: 클릭 자리', [decodeHitClass('x-risu-sim-hit x-risu-sim-hitvn-snd'), decodeHitClass('sim-hitvn-swap'), decodeHitClass('sim-hitvn-menu')], [{ kind: 'vn', op: 'snd' }, { kind: 'vn', op: 'swap' }, { kind: 'vn', op: 'menu' }]);
}

// ── 크롬 ──
/** 0.3초짜리 소리 — 소리마다 길이가 조금씩 다르다 */
const wav = (sec) => { const n = Math.round(8000 * sec), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin(i / 3)), 44 + i * 2); return `data:audio/wav;base64,${b.toString('base64')}`; };
const SND = { se_pop: wav(0.3), se_mad: wav(0.32), se_shy: wav(0.34).replace('audio/wav', 'image/png') };   // 마지막 것은 서비스워커 없는 웹 리수가 주는 꼴
(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw), out = process.argv[2];
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const jobs = [], page = PAGE.replace('fig(w)))', 'window.SND[w] || fig(w)))');
  if (page === PAGE) throw new Error('틀이 바뀌었다 — 그림 주소를 바꿔 끼울 자리가 없다');
  const open = async (w = 1400, h = 820, live = false) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML);
    await p.evaluate((snd) => {   // 실제로 난 소리와 실제로 움직이기 시작한 때를 적는다
      window.SND = snd; window.HEARD = []; window.pose = () => { const s = [...document.querySelectorAll('.x-risu-sim-vn-scene')].filter((e) => e.offsetWidth && getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity > 0.5).at(-1), m = new DOMMatrix(getComputedStyle(s.querySelector('[class*="sim-vn-do-"]')).transform); return Math.hypot(m.a, m.b); }; window.MOVED = []; window.PUT = []; window.HUSH = 0; const tail = (u) => String(u).split(',')[1], name = (u) => Object.keys(snd).find((k) => tail(snd[k]) === tail(u)) || u;
      document.addEventListener('playing', (e) => { const n = name(e.target.currentSrc); if (/^data:/.test(n)) HUSH++; else HEARD.push([n, performance.now()]); }, true);
      new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((x) => { if (x.nodeName === 'AUDIO' && x.autoplay && name(x.getAttribute('src')) in snd) PUT.push(performance.now()); }))).observe(document, { childList: true, subtree: true });
      document.addEventListener('animationstart', (e) => { if (/simvn-(pop|shake)/.test(e.animationName)) MOVED.push([e.animationName, performance.now()]); }, true);
      document.addEventListener('transitionstart', (e) => { if (e.propertyName === 'transform' && /sim-vn-do-/.test(e.target.className)) MOVED.push([/sim-vn-do-(\w+)/.exec(e.target.className)[1], performance.now()]); }, true);
    }, SND);
    await p.addScriptTag({ content: page });
    await p.evaluate(([s, v, n]) => { modulePackState.moduleAssetNames = n; window.KV = {}; Risuai.pluginStorage = { getItem: async (k) => KV[k] ?? null, setItem: async (k, x) => { KV[k] = x; } }; return T.boot(s, v); }, [S, { live_on: live }, NAMES.map((x) => (x === 'se_mad' ? 'se_mad.mp3' : x))]);   // 하나는 확장자가 붙은 이름으로 (v1.43.1)
    return p;
  };
  const heard = (p) => p.evaluate(() => { const l = HEARD.map((x) => x[0]); HEARD.length = MOVED.length = PUT.length = 0; return l; });
  const rings = async (p) => { await p.waitForFunction(() => HEARD.length, null, { timeout: 3000 }).catch(() => {}); return heard(p); };   // 나야 하는 소리 — 바쁜 PC에서는 장치가 늦게 열린다
  const stir = (p) => p.waitForFunction(() => MOVED.length, null, { timeout: 3000 }).catch(() => {});   // 움직여야 하는 그림 — 바쁜 PC에서는 0.7초 안에 첫 장면이 안 나온다
  const full = async (p) => { await p.evaluate(() => vnFsOn()); await p.waitForFunction(() => HUSH, null, { timeout: 5000 }).catch(() => {}); };
  const turn = async (p, step = 1, wait = 700) => { await p.evaluate((s) => { vnMem().at.get(vnFs.n).done = true; return vnTurn(s); }, step); await p.waitForTimeout(wait); };
  const press = (p, c) => p.evaluate((q) => { const e = [...document.querySelectorAll(`.x-risu-${q}`)].filter((x) => x.getBoundingClientRect().width > 0).at(-1), r = e.getBoundingClientRect(); return T.click(r.x + r.width / 2, r.y + r.height / 2); }, c);
  const hit = async (p, c) => { if (!(await p.evaluate((q) => [...document.querySelectorAll(`.x-risu-${q}`)].some((x) => x.getBoundingClientRect().width > 0), c))) await press(p, 'sim-vn-gear'); return press(p, c); };   // 배치 · 읽기 · 소리 · 음악은 [설정]을 펼쳐야 나온다 (v1.51.0)
  const show = async (p, n, text) => { await p.evaluate(([k, t]) => T.turn(k, t, null), [n, text]); };
  const STORY = say(['ann', 'calm'], ['ann', 'wow'], ['ann', 'wow', '또'], ['ann', 'mad'], ['ann', 'shy'], ['ann', 'sad'], ['ann', 'calm']);

  jobs.push((async () => {   // 눌러서 읽기
    const p = await open(); await show(p, 1, STORY); await p.waitForTimeout(500);
    eq('전체화면이 아니면 조용하다', await heard(p), []);
    await full(p); await p.waitForTimeout(300);
    eq('전체화면을 켜는 것만으로는 안 난다 — 안 들리는 무음으로 장치만 깨운다', [await heard(p), await p.evaluate(() => HUSH)], [[], 1]);
    await turn(p); await stir(p); const sync = await p.evaluate(() => [PUT.length, MOVED.length, MOVED[0]?.[1] - PUT[0]]);
    ck('놀람 — 소리가 한 번 나고, 그 뒤에 그림이 한 번 튄다', sync[0] === 1 && sync[1] === 1 && lead(sync[2]), J(sync)); eq('놀람 — 그 소리', await rings(p), ['se_pop']);
    await turn(p); eq('같은 표정이 이어지면 또 안 난다', await heard(p), []);
    await turn(p); eq('화남', await rings(p), ['se_mad']);
    const t0 = await p.evaluate(() => performance.now()); await turn(p); await stir(p); const lag = await p.evaluate((t) => PUT[0] - t, t0);
    const near = await p.evaluate(() => [MOVED.map((x) => x[0]), MOVED[0]?.[1] - PUT[0]]);
    ck('반함 — 넘기자마자(0.25초 안) 소리, 그다음에 다가온다', lag < 250 && J(near[0]) === '["close"]' && lead(near[1]), J([lag, near])); eq('반함', await rings(p), ['se_shy']);
    await turn(p); eq('카드에 없는 소리는 조용히 넘어간다', await heard(p), []);
    await turn(p, -1); const back = await p.evaluate(() => [PUT.length, pose()]); ck('◀로 되짚으면 소리 없이 자세만 잡는다', back[0] === 0 && back[1] > 1.05, J(back)); await turn(p, -1); eq('◀로 되짚을 때는 안 난다', await heard(p), []);
    await p.evaluate(async () => { const at = vnMem().at.get(1); at.i = 0; await T.paint(); }); await p.waitForTimeout(500); await heard(p);
    await turn(p, 1, 60); await turn(p, 1, 700); eq('빨리 넘기면 지나친 그림은 조용하다', await heard(p), []);
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(500); eq('다시 그려져도 안 난다', await heard(p), []);

    await p.evaluate(() => { HUSH = 0; vnFs.rang = Date.now() - 6000; }); await turn(p, -1, 300); await turn(p, 1, 600); eq('오래 조용했으면 넘길 때 한 번 깨운다', await p.evaluate(() => HUSH), 1); await heard(p);

    // 끄고 켜기
    const lab = () => p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-snd')].at(-1).innerText.trim());
    await press(p, 'sim-vn-gear'); eq('단추 — 켜짐', await lab(), '🔊 소리 켜짐');
    eq('눌러 끈다 — 기억한다', [await hit(p, 'sim-vn-snd'), await lab(), await p.evaluate(() => KV['sim:vn-sound:c'])], ['snd', '🔇 소리 꺼짐', 'off']);
    await heard(p); await turn(p); await stir(p); eq('끄면 소리만 없고 그림은 움직인다', await p.evaluate(() => [PUT.length, MOVED.length]), [0, 1]); await heard(p);
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); eq('다시 그려져도 꺼진 채 · 펼친 채', [await lab(), await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-snd')].at(-1).offsetHeight > 0)], ['🔇 소리 꺼짐', true]);
    await p.evaluate(async () => { await vnFsOff(); await vnFsOn(); }); await p.waitForTimeout(300); eq('전체화면을 껐다 켜면 접힌다', await p.evaluate(() => [...document.querySelectorAll('.x-risu-sim-vn-snd')].at(-1).offsetHeight), 0); await press(p, 'sim-vn-gear'); eq('전체화면을 껐다 켜도 꺼진 채', await lab(), '🔇 소리 꺼짐');
    await hit(p, 'sim-vn-snd'); await turn(p); eq('다시 켜면 난다', [await lab(), await rings(p), await p.evaluate(() => KV['sim:vn-sound:c'])], ['🔊 소리 켜짐', ['se_shy'], 'on']);
    ck('진단 줄 — 카드에 있는 소리 수', /표정 소리 3\/4/.test(await p.evaluate(() => vnStateText())), await p.evaluate(() => vnStateText()));
    if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, '소리-단추.png') }); }

    // 새 글
    await show(p, 3, say(['ann', 'wow'], ['ann', 'calm'])); await p.waitForTimeout(1100); await stir(p); const born = await p.evaluate(() => [MOVED[0]?.[1] - PUT[0], MOVED.length]);
    ck('막 온 글의 첫 그림 — 여기서도 소리가 먼저, 동작은 한 번', lead(born[0]) && born[1] === 1, J(born)); eq('막 온 글의 첫 그림 — 한 번', await rings(p), ['se_pop']);
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(500); eq('그 글이 다시 그려져도 또 안 난다', await heard(p), []);
    await p.evaluate(() => vnFsOff()); await p.waitForTimeout(700);
    ck('걷으면 꺼짐 표시도 안 남는다', !(await p.evaluate(() => !!document.querySelector('[class*="sim-vn-mute"],[class*="sim-vn-full"],[class*="sim-vn-menuon"]'))), '');
    ck('눌러서 읽기 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  jobs.push((async () => {   // 스크롤로 읽기
    const p = await open(); await show(p, 1, STORY); await full(p); await hit(p, 'sim-vn-read'); await p.waitForTimeout(700); await heard(p);
    const to = (k, ms = 1100) => p.evaluate(([i, w]) => { const x = [...document.querySelectorAll('.x-risu-sim-vn-box')].at(-1), m = x.querySelector(`.x-risu-sim-vn-s-${i}`), a = x.getBoundingClientRect(); x.scrollTop += m.getBoundingClientRect().top - a.top - a.height * 0.3; return new Promise((ok) => setTimeout(ok, w)); }, [k, ms]);
    const t0 = await p.evaluate(() => performance.now()); await to(1); await stir(p); const one = await p.evaluate((t) => [PUT[0] - t, MOVED[0]?.[1] - PUT[0], MOVED.length], t0);
    ck('스크롤 — 멈추면 곧(0.35초 안) 소리가 나고, 그 뒤에 그림이 한 번 움직인다', one[0] < 350 && close(one[1]) && one[2] === 1, J(one)); eq('스크롤 — 멈춘 그림에서 난다', await rings(p), ['se_pop']);
    await p.waitForTimeout(600); eq('스크롤 — 가만히 있으면 한 번뿐', await heard(p), []);
    await p.evaluate(async () => { const x = [...document.querySelectorAll('.x-risu-sim-vn-box')].at(-1); for (const i of [2, 3, 4, 6]) { const m = x.querySelector(`.x-risu-sim-vn-s-${i}`), a = x.getBoundingClientRect(); x.scrollTop += m.getBoundingClientRect().top - a.top - a.height * 0.3; await new Promise((ok) => setTimeout(ok, 50)); } }); await p.waitForTimeout(1100);   // 페이지 안에서 한 번에 — 오가는 시간이 끼면 바쁜 PC에서는 '머문' 것이 된다
    eq('스크롤 — 휙 지나친 그림은 조용하다', await heard(p), []);
    for (let i = 0; i < 3; i++) await p.evaluate(async () => {   // 멈췄다가 곧(0.11초) 다시 굴린다 — 멈춘 줄 알고 지나가던 그림의 소리를 내지 않는다 (v1.50.3)
      const x = [...document.querySelectorAll('.x-risu-sim-vn-box')].at(-1), go = (i) => { const m = x.querySelector(`.x-risu-sim-vn-s-${i}`), a = x.getBoundingClientRect(); x.scrollTop += m.getBoundingClientRect().top - a.top - a.height * 0.3; }, rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
      x.scrollTop = 0; await rest(700); const end = new Promise((ok) => document.addEventListener('scrollend', ok, { once: true, capture: true })); go(2); await end; await rest(105); go(4); await rest(50); go(6); await rest(700);
    }); eq('★ 스크롤 — 멈추는 듯하다 다시 굴리면 지나간 그림은 조용하다', await heard(p), []);
    await to(3); eq('스크롤 — 거슬러 올라가면 안 난다', await heard(p), []);
    await to(4); await stir(p); const again = await p.evaluate(() => [MOVED[0]?.[1] - PUT[0], pose()]); ck('스크롤 — 다가오기도 소리가 먼저', close(again[0]) && again[1] > 1.05, J(again)); eq('스크롤 — 다시 내려가면 난다', await rings(p), ['se_shy']);
    await p.evaluate(() => T.paint()); await p.waitForTimeout(500); await heard(p);
    ck('스크롤 — 오류 없음', !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  // 서술로 여는 글 (v1.50.2) — 첫 그림 앞에 서술이 있거나, 그 서술에서 장소가 바뀌는 글. 유저 실기: 버튼형은 나는데 스크롤형은 조용했다
  const PROSE = Array.from({ length: 5 }, (_, i) => `${i + 1}번째 서술이다. ${'비포장 진입로 끝에서 흙먼지가 가라앉자 녹슨 배관이 모습을 드러냈다. '.repeat(3)}`).join('\n\n'), LEAD = `${PROSE}\n\n무거운 문을 열자 김이 흩어졌다.\n\n${say(['ann', 'wow'], ['ann', 'calm'], ['ann', 'mad'])}`;
  const down = (p, emo, ms = 1100) => p.evaluate(([k, w]) => { const f = [...document.querySelectorAll('.x-risu-sim-vn-frame')].at(-1), x = f.querySelector('.x-risu-sim-vn-box'), m = f.querySelectorAll('.x-risu-sim-vn-m:not(.x-risu-sim-vn-bgm)')[k], a = x.getBoundingClientRect(); x.scrollTop += m.getBoundingClientRect().top - a.top - a.height * 0.3; return new Promise((ok) => setTimeout(ok, w)); }, [emo, ms]);
  const figs = (p) => p.evaluate(() => { const f = [...document.querySelectorAll('.x-risu-sim-vn-frame')].at(-1), s = [...f.querySelectorAll('.x-risu-sim-vn-scene')].filter((e) => getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity > 0.5).at(-1); return s.querySelectorAll('img').length; });
  for (const moved of [true, false]) jobs.push((async () => {
    const p = await open(), W = moved ? '장소가 바뀌는 글' : '서술로 여는 글', at = moved ? [1, 2, 3] : [0, 1, 2];
    const bring = async (n) => { await p.evaluate(([k, t, mv]) => T.turn(k, t, null).then(() => { if (!mv) return null; session.current.meta.vnMove = { anchor: '무거운 문을 열자' }; return T.paint(); }), [n, LEAD, moved]); };
    await show(p, 1, STORY); await full(p); await hit(p, 'sim-vn-read'); await p.waitForTimeout(700); await heard(p);
    await bring(3); await p.waitForTimeout(1200); eq(`★ ${W} · 스크롤 — 막 왔을 때는 조용하다. 놀라는 대사는 아직 저 밑이다`, [await p.evaluate(() => [PUT.length, MOVED.length]), await figs(p)], [[0, 0], moved ? 0 : 1]); await heard(p);
    await down(p, at[0]); await stir(p); const a = await p.evaluate(() => [PUT.length, MOVED.length, MOVED[0]?.[1] - PUT[0]]); ck(`★ ${W} · 스크롤 — 놀라는 대사에 닿으면 소리와 함께 튄다`, a[0] === 1 && a[1] === 1 && close(a[2]), J(a)); eq(`${W} · 스크롤 — 그 소리`, await rings(p), ['se_pop']);
    await down(p, at[1]); eq(`${W} · 스크롤 — 소리 없는 표정은 조용하다`, await heard(p), []);
    await down(p, at[2]); eq(`${W} · 스크롤 — 다음 표정도 제 소리`, await rings(p), ['se_mad']);
    await hit(p, 'sim-vn-read'); await p.waitForTimeout(300); await heard(p); await bring(5); await p.waitForTimeout(900);
    const top = await heard(p); for (let i = 0; i < 5; i++) await turn(p, 1, 250); const before = await heard(p); await turn(p); const b = await rings(p);   // 서술 여섯 묶음 뒤가 대사
    eq(`${W} · 눌러서 읽기 — 서술에서는 조용하고 그 대사에서 난다`, [top, before, b], [[], [], ['se_pop']]);
    ck(`${W} — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  jobs.push((async () => {   // 스크롤로 읽는 중에 온 새 글 — 첫 줄이 바로 놀라는 대사. 리수를 부르는 데 시간이 걸려도 순찰이 소리를 끊지 않는다 (v1.50.2)
    const p = await open(); await show(p, 1, STORY); await full(p); await hit(p, 'sim-vn-read'); await p.waitForTimeout(700); await heard(p);
    await p.evaluate(() => { const o = vnPart; window.vnPart = async (...a) => { if (/sim-vn-se-/.test(a[1])) await new Promise((ok) => setTimeout(ok, 500)); return o(...a); }; });
    await show(p, 3, say(['ann', 'wow'], ['ann', 'calm'])); await p.waitForTimeout(2200); eq('스크롤 — 막 온 글의 첫 그림, 리수가 느려도 한 번 난다', [await p.evaluate(() => [PUT.length, MOVED.length]), await rings(p)], [[1, 1], ['se_pop']]); await p.close();
  })());

  jobs.push((async () => {   // 멈춤 신호(scrollend)를 못 쓰는 곳 · 소리 자리를 못 읽는 때 — 그래도 그림은 움직인다
    const p = await open(); await p.evaluate(() => { window.NO_END = true; }); await show(p, 1, STORY); await full(p); await hit(p, 'sim-vn-read'); await p.waitForTimeout(700); await heard(p);
    const to = (k) => p.evaluate((i) => { const x = [...document.querySelectorAll('.x-risu-sim-vn-box')].at(-1), m = x.querySelector(`.x-risu-sim-vn-s-${i}`), a = x.getBoundingClientRect(); x.scrollTop += m.getBoundingClientRect().top - a.top - a.height * 0.3; return new Promise((ok) => setTimeout(ok, 1300)); }, k);
    await to(1); await stir(p); const g = await p.evaluate(() => MOVED[0]?.[1] - PUT[0]); ck('멈춤 신호가 없으면 순찰이 대신한다 — 순서는 같다', close(g), String(g)); await heard(p);
    await p.evaluate(() => document.querySelectorAll('[class*="sim-vn-se-"]').forEach((e) => e.remove())); await to(3); await stir(p); eq('소리를 못 읽어도 그림은 움직인다', await p.evaluate(() => [PUT.length, MOVED.map((x) => x[0])]), [0, ['simvn-shake']]);
    await p.close();
  })());

  jobs.push((async () => {   // 이미 보고 있던 글을 전체화면으로 — 다시 튀지 않고, 자세도 안 풀린다
    const p = await open(); await show(p, 1, say(['ann', 'shy'], ['ann', 'calm'])); await p.waitForTimeout(2600); await heard(p);
    const a = await p.evaluate(() => pose()); await full(p); await p.waitForTimeout(500); const b = await p.evaluate(() => [pose(), PUT.length, MOVED.length]);
    ck('전체화면을 켜도 서 있던 자세 그대로 · 조용하다', a > 1.05 && Math.abs(b[0] - a) < 0.01 && b[1] === 0 && b[2] === 0, J([a, b])); await p.close();
  })());

  for (const [w, h] of [[1400, 820], [390, 780]]) jobs.push((async () => {   // 라이브 방송에서도, 단추가 안 겹친다
    const p = await open(w, h, true); await show(p, 1, STORY); await full(p); await press(p, 'sim-vn-gear'); await heard(p);
    const r = await p.evaluate(() => ['fs', 'read', 'snd'].map((c) => { const e = [...document.querySelectorAll(`.x-risu-sim-vn-${c}`)].at(-1).getBoundingClientRect(); return [Math.round(e.top), Math.round(e.bottom), Math.round(e.height)]; }));
    ck(`라이브 ${w} — 왼쪽 단추 셋이 안 겹친다`, r.every((x) => x[2] > 10) && r[0][1] <= r[1][0] && r[1][1] <= r[2][0], J(r));
    await turn(p); eq(`라이브 ${w} — 소리가 난다`, await rings(p), ['se_pop']);
    if (out) await p.screenshot({ path: path.join(out, `소리-라이브-${w}.png`) });
    ck(`라이브 ${w} — 오류 없음`, !p.errs.length, p.errs.join(' / ')); await p.close();
  })());

  await Promise.all(jobs.map((j) => j.catch((e) => ck('크롬 시험', false, e.stack || String(e)))));
  await b.close();
})().catch((e) => ck('크롬 시험', false, e.stack || String(e))).finally(() => {
  const n = R.filter((r) => r[0]).length;
  for (const [ok, name, x] of R) console.log(`${ok ? '✓' : '✗'} ${name}${!ok && x !== '' ? ` → ${String(x).slice(0, 600)}` : ''}`);
  console.log(`\ntest-vn-sound: ${n} passed, ${R.length - n} failed`);
  process.exit(n === R.length ? 0 : 1);
});
