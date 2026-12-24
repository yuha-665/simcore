'use strict';
// 가이드 VN편의 시연 짤 — 진짜 플러그인 조각(어댑터의 VN · 태블릿)을 크롬에서 돌려 찍는다. 리수 앱을 찍은 것은 아니다(메시지 칸만 흉내).
//   node 배포/가이드북/시연/make-clips.js [내보낼 폴더] [찍을 것 …]     예: … 짤 전후 배경
// 봇은 「눈 속의 난로」를 그대로 쓰고 인물만 바꾼다: 로제(긴 머리) · 비올라(리본). 그림은 유저의 nai 폴더에서 옷 입은 것만 — 번호는 아래 FACES.
// 필요한 것: SIMCORE_PLAYWRIGHT(플레이라이트 폴더), FFMPEG(ffmpeg.exe). 결과: <이름>.webp(움직이는 그림 — 리포에 싣는다)와 mp4/<이름>.mp4(더 선명한 것 — 안 싣는다)
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process');
const R = path.resolve(__dirname, '../../..'), T0 = path.join(R, '테스트'), O = path.resolve(process.argv[2] || path.join(__dirname, '../짤')), ONLY = process.argv.slice(3);
const FF = process.env.FFMPEG || 'E:/comfyUi/ComfyUI/comfyui_hooking_server/.tools/ffmpeg-8.1.2-essentials_build/bin/ffmpeg.exe';
const pw = require(process.env.SIMCORE_PLAYWRIGHT || 'C:/Users/chang/autoqa/node_modules/playwright');
const kit = fs.readFileSync(path.join(T0, 'test-stream-ui.js'), 'utf8');
const { PAGE, HTML, fnOf } = new Function('require', '__dirname', kit.slice(0, kit.indexOf('const tag = (w, t)')) + '\nreturn {PAGE,HTML,fnOf};')(require, T0);

// ── 봇 ── 인물 이름과 그림 이름만 바꾼다
const S = JSON.parse(fs.readFileSync(path.join(R, '설원/설원-스키마.json'), 'utf8').replace(/아즈키/g, '로제').replace(/azki/g, 'rose').replace(/"nude"/g, '"dress"').replace(/\.nude\./g, '.dress.'));
S.assets.packs[0].slots[0].values = ['rose', 'viola']; S.vn.names = { rose: '로제', viola: '비올라' };
Object.assign(S.vn.bg, { weather: { 맑음: 'clear', 흐림: 'cloudy', 눈: 'snow', 눈보라: 'snow' } });   // 배경 짤에서 맑은 날도 보여 준다
const CLEAR = JSON.stringify(S), SNOW = JSON.stringify({ ...S, vn: { ...S.vn, bg: { ...S.vn.bg, weather: { 맑음: 'snow', 흐림: 'snow', 눈: 'snow', 눈보라: 'snow' } } } });

const copy = (x) => JSON.parse(JSON.stringify(x));
// 방송하는 봇 — 라이브 절과 끝내기 단추만 더한다
const L = copy(S); L.vn.bg.weather = { 맑음: 'snow', 흐림: 'snow', 눈: 'snow', 눈보라: 'snow' };
L.vars.push({ id: 'cast_on', label: '방송', type: 'bool', init: false });
L.actions.push({ id: 'cast_end', label: '⏹ 방송 끝내기', instant: true, mode: 'oneshot', when: 'cast_on', effects: [{ set: 'cast_on', expr: 'false' }] });
L.stream = { on: true, when: 'cast_on', title: '눈 오는 밤 수다 방송', host: '로제', with: '비올라', topic: '눈사람 이름 짓기', viewers: '128', guide: '단골 시청자들. 짧은 반말', actions: ['cast_end'], send: { as: 'viewer', name: '새벽반' } };
L.vn.actions = [];
const LIVE = JSON.stringify(L);
// 지도 봇 — 바이오로이드의 마을 노선도를 빌린다. 몇 곳은 아직 안 열린 곳으로 둔다
const B = JSON.parse(fs.readFileSync(path.join(R, '바이오로이드/바이오로이드-스키마.json'), 'utf8')), TOWN = B.map.sheets.find((x) => x.id === 'millbrook'), M = copy(S);
const SHUT = ['발전 시설', '건설단지', '연구센터', '소형 우주항', '교육센터'], word = (v) => (Array.isArray(v) ? v.at(-1).word : v);
M.map = { label: '마을 지도', icon: '🗺️', ratio: TOWN.ratio, locVar: 'loc', placeBg: true, routes: TOWN.routes.filter((r) => r.label),
  places: TOWN.places.map(({ name, x, y, desc }) => ({ name, x, y, desc: name === '언덕 전망대' ? '낡은 난간 너머로 밀밭과 급수탑, 마을이 한눈에 보인다.' : desc, known: !SHUT.includes(name) })),
  css: '.scm-frame{border:1px solid #7d5a3c;border-radius:12px;box-shadow:inset 0 0 0 1px #50412f}.scm-hereline{border-color:#50412f;background:#1a1410}.scm-rn:not(.scm-sel):not(.scm-off) i{background:#1a1410}.scm-rn.scm-sel span{background:#1a1410;color:#f4eadc}.scm-detail{border-color:#ffb066}.scm-dt-title{color:#ffce8a}' };
Object.assign(M.vars.find((v) => v.id === 'loc'), { enum: M.map.places.map((x) => x.name), init: '광장' });
M.vn.bg.places = Object.fromEntries(M.map.places.map((x) => [x.name, word(B.vn.bg.places[x.name])]));
M.vn.actions = []; { const t = M.party.tabs.find((x) => x.id === 'map'); delete t.under; Object.assign(t, { icon: '🗺️', note: '누르면 그곳의 사정과 풍경이 보여요.' }); }   // 첫 화면에 앱으로
M.time.start = '2071-05-06 10:00'; M.derived.find((d) => d.id === 'temp').expr = '18'; M.party.note = '마을을 돌아보며 적어 두는 수첩이에요.'; Object.assign(M.party.home, { right: '', todoDone: '급한 일은 없어요.' });   // 봄날의 마을로
const MAP = JSON.stringify(M), GO = ['광장', '호수 공원', '꽃밭', '해변', '놀이공원', '식당가'], keyOf = (n) => `[data-scm="p${M.map.places.findIndex((x) => x.name === n)}"]`;

// ── 그림 ──
const NAI = 'E:/0.Risu/nai/', SRC = NAI + 'NAI-images_(2026-12-20_22-34-16)_1-of-1/', PICS = fs.readdirSync(SRC).sort();
const FACES = { rose: { base: 94, smile: 95 }, viola: { base: 16, smile: 16 } }, HAPPY = /smile|joyful|proud|relieved|curious|eureka|determined/;
const data = (f) => `data:image/webp;base64,${fs.readFileSync(f).toString('base64')}`, cache = {};
const picOf = (n) => cache[n] ??= (() => { const m = /^(rose|viola)\.dress\.(\w+)/.exec(n); if (m) return data(SRC + PICS[FACES[m[1]][HAPPY.test(m[2]) ? 'smile' : 'base']]);
  for (const d of ['배경 webp (심코어)', '밀브룩 배경 webp (심코어)', '추가 배경 webp (심코어)']) { const f = `${NAI}${d}/${n}.webp`; if (fs.existsSync(f)) return data(f); } return ''; })();
const FACE_NAMES = ['rose', 'viola'].flatMap((w) => S.assets.packs[0].slots.at(-1).values.map((f) => `${w}.dress.${f}`));
const BG_NAMES = Object.values(S.vn.bg.places).flatMap((p) => (p === 'lounge' ? ['bg.lounge'] : ['day', 'evening', 'night'].flatMap((t) => ['clear', 'cloudy', 'snow'].map((w) => `bg.${p}.${t}.${w}`))));
const TOWN_BG = GO.flatMap((n) => ['day', 'night'].map((t) => `bg.${M.vn.bg.places[n]}.${t}.clear`));   // 짤에서 누르는 곳만

// 시험 도구의 두 자리를 진짜로 바꾼다 — 그림 주소와 상태창
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('시험 도구가 바뀌었다: ' + a.slice(0, 40)); return s.replace(a, () => b); };
let PG = PAGE; { const i = PG.search(/\.replace\(\/[^/]*raw::/), j = PG.indexOf('fig(w))', i) + 7; PG = PG.slice(0, i) + '.replace(/\\{\\{raw::([^}]+)\\}\\}/g, (_, w) => PICS[w] || "")' + PG.slice(j); }
PG = swap(PG, `'<div class="sim-status" id="simst-' + i + '">상태 ' + i + '</div>'`, `Q('render').renderStatusHtml(schema, session.current, null, null, { uid: String(i), includeStyle: true })`);
// 지도는 시험 도구가 비워 둔 자리라 어댑터의 진짜 조각을 끼운다
PG = swap(PG, ', mapViewNow = () => null;', `, portraitCache = new Map(), resolvePortraitUrl = async (n) => PICS[n] || null;${['function mapViewNow(', 'function mapBody('].map(fnOf).join('\n')}`);
const LOOK = `html,body{background:#17191f}.text-input-area{background:#22252d!important;border:1px solid #3a3f4a!important;border-radius:8px}.default-chat-screen{box-sizing:border-box}.msgs{max-width:900px;margin:0 auto;padding:22px 18px}.chattext{line-height:1.75}
.dm-cur{position:fixed;z-index:2147483600;left:0;top:0;width:26px;height:26px;pointer-events:none;transition:transform .45s cubic-bezier(.3,.7,.3,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
.dm-cur.dm-tap::after{content:"";position:absolute;left:-14px;top:-14px;width:34px;height:34px;border-radius:50%;border:3px solid #ffce6b;animation:dmtap .4s ease-out both}@keyframes dmtap{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
.dm-cap{position:fixed;z-index:2147483500;left:24px;bottom:22px;padding:9px 18px;border-radius:10px;background:rgba(10,12,18,.82);color:#fff;font:700 21px/1.4 "Malgun Gothic",sans-serif;transition:opacity .3s}
.dm-old{max-width:760px;margin:0 auto;padding:26px 10px;color:#dfe3ea;font-size:17px;line-height:1.85}.dm-old img{height:230px;display:block;margin:6px 0;border-radius:8px;background:#23262e}`;

(async () => {
  fs.mkdirSync(path.join(O, 'mp4'), { recursive: true });
  const b = await pw.chromium.launch({ channel: 'chrome' }), W = 1280, H = 800;
  /** 한 짤 — open으로 봇을 띄우고, clip이 화면을 찍으며 fn을 돌린다 */
  async function open(schema, vars, { read = 'click', bgs = BG_NAMES } = {}) {
    const names = [...FACE_NAMES, ...bgs], p = await b.newPage({ viewport: { width: W, height: H } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.setContent(HTML); await p.addStyleTag({ content: LOOK });
    await p.evaluate(([m, n]) => { window.PICS = m; window.NAMES = n; }, [Object.fromEntries(names.map((n) => [n, picOf(n)])), names]);
    await p.addScriptTag({ content: PG });
    await p.evaluate(([s, v, r]) => { modulePackState.moduleAssetNames = NAMES; Risuai.pluginStorage = { getItem: async (k) => ({ 'sim:vn-read:c': r, 'sim:vn-bgm:c': 'off', 'sim:vn-sound:c': 'off' })[k] ?? null, setItem: async () => {} };
      const c = document.createElement('div'); c.className = 'dm-cur'; c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 12h-7l4 7-3 1.6-4-7L4 20z" fill="#fff" stroke="#111" stroke-width="1.3"/></svg>'; c.style.transform = 'translate(900px,640px)'; document.body.appendChild(c);
      return T.boot(JSON.parse(s), v); }, [schema, vars, read]);
    return { p, errs };
  }
  async function clip(name, schema, vars, fn, opts) {
    if (ONLY.length && !ONLY.includes(name)) return;
    const { p, errs } = await open(schema, vars, opts);
    const dir = path.join(O, `_${name}`), frames = []; fs.mkdirSync(dir, { recursive: true });
    const cdp = await p.context().newCDPSession(p); let on = false;
    cdp.on('Page.screencastFrame', (f) => { if (on) { const n = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`); fs.writeFileSync(n, Buffer.from(f.data, 'base64')); frames.push([n, f.metadata.timestamp]); } cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
    const u = {
      p, wait: (ms) => p.waitForTimeout(ms), go: () => { on = true; },
      cap: (t) => p.evaluate((x) => { let e = document.querySelector('.dm-cap'); if (!e) { e = document.createElement('div'); e.className = 'dm-cap'; document.body.appendChild(e); } e.style.opacity = x ? 1 : 0; if (x) e.textContent = x; }, t),
      at: (sel, k = -1) => p.evaluate(([q, n]) => { const l = [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), e = l.at(n); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [sel, k]),
      async tap(sel, how, k) { const c = Array.isArray(sel) ? sel : await u.at(sel, k); if (!c) throw new Error(`${name}: 안 보임 ${sel}`);
        await p.evaluate(([x, y]) => { document.querySelector('.dm-cur').style.transform = `translate(${x - 4}px,${y - 3}px)`; }, c); await p.waitForTimeout(500);
        await p.evaluate(() => { const e = document.querySelector('.dm-cur'); e.classList.remove('dm-tap'); void e.offsetWidth; e.classList.add('dm-tap'); }); await p.waitForTimeout(120);
        if (how === 'vn') await p.evaluate(async ([x, y]) => { if ((await T.click(x, y)) == null) await vnTurn(1); }, c);   // 단추가 아닌 곳을 누르면 다음 글
        else if (how) await how(c); else await p.mouse.click(c[0], c[1]); },
    };
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, everyNthFrame: 1 });
    try { await fn(u); } finally { await p.evaluate(() => { document.querySelector('.dm-cur').style.opacity = document.querySelector('.dm-cur').style.opacity === '0.99' ? 1 : 0.99; }); await p.waitForTimeout(120); on = false; await cdp.send('Page.stopScreencast').catch(() => {}); await p.close(); }
    const list = path.join(dir, 'list.txt'); fs.writeFileSync(list, frames.map(([f, t], i) => `file '${path.basename(f)}'\nduration ${Math.max(0.01, Math.min(3, (frames[i + 1]?.[1] ?? t + 0.6) - t)).toFixed(3)}`).join('\n') + `\nfile '${path.basename(frames.at(-1)[0])}'\n`);
    const run = (...a) => new Promise((ok, no) => { const c = spawn(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...a]); let e = ''; c.stderr.on('data', (d) => { e += d; }); c.on('error', no); c.on('close', (k) => (k ? no(new Error(`${name}: ${e.slice(0, 300)}`)) : ok())); });
    await Promise.all([run('-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', path.join(O, 'mp4', `${name}.mp4`)),
      run('-vf', 'fps=12,scale=760:-2:flags=lanczos', '-c:v', 'libwebp_anim', '-loop', '0', '-q:v', '50', '-compression_level', '4', path.join(O, `${name}.webp`))]);
    for (const [f] of frames) fs.unlinkSync(f); fs.unlinkSync(list); fs.rmdirSync(dir);   // 방금 만든 조각만
    const kb = (x) => `${(fs.statSync(path.join(O, x === 'mp4' ? 'mp4' : '', `${name}.${x}`)).size / 1048576).toFixed(1)}MB`;
    console.log(`${name}: ${(frames.at(-1)[1] - frames[0][1]).toFixed(1)}초 · 장면 ${frames.length} · mp4 ${kb('mp4')} · webp ${kb('webp')}${errs.length ? ' · 오류 ' + errs.slice(0, 2).join(' / ') : ''}`);
  }
  const img = (w, f) => `<img="${w}.dress.${f}">`;
  const TALK = `난로 안에서 장작이 탁, 하고 갈라진다. 창밖에는 눈이 소리 없이 쌓이고 있다.\n\n${img('rose', 'default')}\n“일어나셨어요? 불은 제가 지켜보고 있었어요.”\n\n${img('viola', 'smile')}\n“나도 있었거든? 장작은 내가 넣었어.”\n\n${img('rose', 'smile')}\n“후후, 맞아요. 비올라 덕분에 아침까지 따뜻했어요.”\n\n비올라가 헛기침을 하며 고개를 돌린다.\n\n${img('viola', 'smile')}\n“그래서, 오늘은 어디로 갈 건데?”`;
  const next = (u, n, ms) => (async () => { for (let i = 0; i < n; i++) { await u.wait(ms); await u.tap('.x-risu-sim-vn-more', 'vn'); } })();
  const say = (u, t) => u.p.evaluate((x) => T.turn(1, x, null), t), full = (u) => u.p.evaluate(() => vnFsOn());

  const jobs = [
    () => clip('전후', SNOW, { started: true, weather: '눈' }, async (u) => {
      await u.p.evaluate(([t]) => { document.querySelector('.msgs').innerHTML = '<div class="dm-old">' + t.split('\n\n').map((x) => '<p>' + x.replace(/<img="([^"]+)">\n?/g, (_, n) => `<img src="${PICS[n]}">`) + '</p>').join('') + '</div>'; }, [TALK]);
      await u.cap('보통 채팅'); await u.wait(300); u.go(); await u.wait(1300);
      await u.p.evaluate(() => { const c = document.querySelector('.default-chat-screen'); let y = 0; const k = setInterval(() => { c.scrollTop = y += 7; if (y > 520) clearInterval(k); }, 16); }); await u.wait(1900);
      await u.p.evaluate(() => { document.querySelector('.default-chat-screen').scrollTop = 0; }); await say(u, TALK); await full(u); await u.cap('같은 글, VN 화면'); await u.wait(1500); await next(u, 3, 1300); await u.wait(1300);
    }),
    () => clip('눌러서-읽기', SNOW, { started: true, weather: '눈' }, async (u) => { await say(u, TALK); await full(u); await u.wait(900); u.go(); await next(u, 5, 1450); await u.wait(1500); }),
    () => clip('배경', CLEAR, { started: true, loc: '주택가', weather: '맑음' }, async (u) => {
      const at = (w, h, t) => `⟦무대: 주택가 | ${w} | ${h}시⟧\n${img('rose', 'smile')}\n“${t}”`;
      await say(u, [at('맑음', 12, '맑은 한낮이에요. 빨래가 잘 마르겠어요.'), at('맑음', 17, '벌써 노을이 지네요.'), at('맑음', 21, '밤이 되면 창문마다 불이 켜져요.'), at('눈', 12, '눈이 내리면 지붕까지 하얘지고요.'), at('눈', 21, '눈 오는 밤은 유난히 조용해요.')].join('\n\n'));
      await full(u); await u.wait(900); u.go(); await next(u, 4, 1700); await u.wait(2200);
    }),
    () => clip('태블릿', SNOW, { started: true, weather: '눈', fire: 1, wood: 8, warmth: 46, food: 38, water: 41 }, async (u) => {
      await say(u, `${img('rose', 'default')}\n“불이 많이 줄었어요. 수첩에서 장작을 넣어 주시겠어요?”`); await full(u); await u.wait(900); u.go(); await u.wait(1300);
      await u.tap('.x-risu-sim-hitvn-btn-0', 'vn'); await u.wait(1300);
      const tab = async (id) => { await u.tap(`[data-sct-go="${id}"]`, null, 0); await u.wait(900); }, act = async (id, n = 1) => { for (let i = 0; i < n; i++) { await u.tap(`[data-sct-act="${id}"]`, null, 0); await u.wait(650); } };
      await tab('stove'); await act('add_wood', 3); await u.tap('.sct-back', null, 0); await u.wait(700); await tab('meal'); await act('eat'); await act('drink'); await u.wait(500);
      await u.tap('[data-sct-close]', null, 0); await u.p.evaluate(() => T.paint()); await u.wait(1700);
    }),
    () => clip('시작-화면', SNOW, {}, async (u) => {
      const draw = () => u.p.evaluate(() => { document.querySelector('.msgs').innerHTML = '<div class="chattext"><p style="margin:0 0 18px">눈이 그치지 않는 겨울, 난로 하나가 있는 작은 대피소.</p>' + risu(Q('render').renderStatusHtml(schema, session.current, null, null, { uid: 'start', start: true, includeStyle: true, opens: [{ key: 'party', label: schema.party.label, icon: schema.party.icon }] })) + '</div>'; });
      const pick = async (id) => { await u.tap(`.x-risu-sim-hitact-${id}`, () => u.p.evaluate((x) => { const d = engine.runInstant(schema, session.current, x); if (d.done) session.current = d.state; }, id)); await draw(); await u.wait(800); };
      await draw(); await u.wait(400); u.go(); await u.wait(1100); await pick('pick_danger'); await pick('pick_normal');
      await u.tap('.x-risu-sim-hitstart-guide', async () => { await u.p.evaluate(() => T.turn(1, Q('start').guideText(schema, engine.makeLookup(schema, session.current.vars), (t) => String(engine.renderTemplate(t, engine.makeLookup(schema, session.current.vars)))), null)); await full(u); });
      await u.wait(900); await next(u, 3, 1500); await u.wait(1700);
    }),
  ];
  jobs.push(
    () => clip('배치', SNOW, { started: true, weather: '눈' }, async (u) => {
      await say(u, TALK); await full(u); await next(u, 2, 300); await u.cap('대화창 가운데'); await u.wait(900); u.go(); await u.wait(1300);
      await u.tap('.x-risu-sim-hitvn-menu', 'vn'); await u.wait(700); await u.tap('.x-risu-sim-hitvn-swap', 'vn'); await u.cap('대화창 오른쪽'); await u.wait(1500);
      await next(u, 2, 700); await u.wait(1300); await u.tap('.x-risu-sim-hitvn-swap', 'vn'); await u.cap('다시 가운데'); await u.wait(1000); await u.tap('.x-risu-sim-hitvn-menu', 'vn'); await u.wait(500);
      await u.tap('.x-risu-sim-hitvn-hide', 'vn'); await u.cap('잠깐 숨기기'); await u.wait(1700); await u.tap('.x-risu-sim-hitvn-hide', 'vn'); await u.cap(''); await u.wait(1200);
    }),
    () => clip('라이브', LIVE, { started: true, weather: '눈', cast_on: true }, async (u) => {
      const text = `${img('rose', 'smile')}\n“어서 오세요. 눈 오는 밤 수다 방송이에요.”\n\n${img('viola', 'smile')}\n“벌써 이렇게 많이 왔어? 다들 안 자고 뭐 해.”\n\n${img('rose', 'default')}\n“첫 번째 이야기예요. 문 앞 눈사람, 이름이 아직 없거든요.”\n\n${img('viola', 'smile')}\n“굴뚝이로 하자. 나는 이미 정했어.”`;
      const chat = [['장작반장', '왔다 왔어'], ['ㅇㅇ', '안 자고 기다렸음'], ['언덕너머', '비올라 오늘도 있네 ㅋㅋ'], ['호빵', '눈 오는데 방송이라니 최고'], ['ㅇㅇ', '눈사람 사진 보여줘'], ['새벽반', '당근이 어때'], ['장작반장', '굴뚝이 ㅋㅋㅋㅋ'], ['언덕너머', '굴뚝이 찬성']].map(([who, text]) => ({ who, text }));
      await u.p.evaluate(([t, l]) => T.turn(1, t, l), [text, chat]); await full(u); await u.wait(900); u.go(); await u.wait(1300); await next(u, 3, 1700); await u.wait(1500);
      const c = await u.at('.x-risu-sim-hitvn-chat'); await u.tap(c, () => { u.p.evaluate(([x, y]) => { T.click(x, y); }, c); }); await u.wait(900);
      await u.p.evaluate((l) => T.reply(JSON.stringify({ stream: l })), [{ who: '호빵', text: '그럼 옆에 하나 더 만들자' }, { who: 'ㅇㅇ', text: '둘째 이름은 아궁이' }, { who: '새벽반', text: '당근이는…?' }]); await u.wait(5600);
    }),
    () => clip('지도', MAP, { started: true, weather: '맑음', loc: '광장' }, async (u) => {
      await say(u, `⟦무대: 광장⟧\n${img('rose', 'smile')}\n“광장까지 나왔네요. 다음엔 어디로 가 볼까요?”`); await full(u); await u.wait(900); u.go(); await u.wait(1100);
      await u.tap('.x-risu-sim-hitvn-btn-0', 'vn'); await u.wait(900); await u.tap('[data-sct-go="map"]', null, 0); await u.wait(1500);
      for (const n of GO.slice(1)) { await u.tap(keyOf(n), null, 0); await u.wait(1000); }
      await u.p.evaluate(() => { session.current.vars.time_epoch = (session.current.vars.time_epoch || 0) + 11 * 60; renderGamePanel(); }); await u.cap('같은 곳, 밤에 열면'); await u.wait(1700);
      for (const n of ['해변', '놀이공원']) { await u.tap(keyOf(n), null, 0); await u.wait(1300); }
    }, { bgs: TOWN_BG }),
    async () => {   // 정지 그림 — 배경이 남은 그림과 투명한 그림을 같은 자리에 세운다
      if (ONLY.length && !ONLY.includes('투명-비교')) return;
      const shots = [];
      for (const flat of [true, false]) { const { p } = await open(SNOW, { started: true, weather: '눈', loc: '숲길' });
        if (flat) await p.evaluate(async () => { for (const n of Object.keys(PICS).filter((x) => /^(rose|viola)\./.test(x))) { const i = new Image(); i.src = PICS[n]; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.fillStyle = '#e8e6ea'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0); PICS[n] = c.toDataURL('image/webp', 0.9); } });
        await p.evaluate((t) => T.turn(1, t, null), `${img('rose', 'smile')}\n“숲길이 하얗게 덮였어요. 발자국도 우리 것뿐이네요.”`); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(1600);
        shots.push(`data:image/png;base64,${(await p.screenshot()).toString('base64')}`); await p.close(); }
      const p = await b.newPage({ viewport: { width: 1280, height: 400 } }), tmp = path.join(O, '_투명-비교.png');
      await p.setContent(`<style>body{margin:0;display:flex;gap:0;background:#f6f4ee;font:700 21px/1 "Malgun Gothic",sans-serif}div{position:relative;width:640px;height:400px;overflow:hidden}img{width:640px;display:block}span{position:absolute;left:14px;bottom:14px;padding:11px 16px;border-radius:9px;color:#fff}</style><div><img src="${shots[0]}"><span style="background:#8c3b30">배경이 남은 그림</span></div><div><img src="${shots[1]}"><span style="background:#2f6b45">배경이 투명한 그림</span></div>`);
      await p.waitForTimeout(200); await p.screenshot({ path: tmp }); await p.close();
      const r = spawnSync(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-i', tmp, '-c:v', 'libwebp', '-q:v', '82', path.join(O, '투명-비교.webp')], { encoding: 'utf8' }); if (r.status) throw new Error(r.stderr.slice(0, 200));
      fs.unlinkSync(tmp); console.log('투명-비교: 그림 한 장');
    },
  );
  let bad = 0; for (const job of jobs) await job().catch((e) => { bad++; console.log('❗', e.message); });
  await b.close(); if (bad) process.exit(1);
})().catch((e) => { console.error('❗', e.stack); process.exit(1); });
