'use strict';
// 가이드 VN편의 시연 짤 — 진짜 플러그인 조각(어댑터의 VN · 태블릿)을 크롬에서 돌려 찍는다. 리수 앱을 찍은 것은 아니다(메시지 칸만 흉내).
//   node 배포/가이드북/시연/make-clips.js [내보낼 폴더] [찍을 것 …]     예: … 짤 전후 배경
// 봇은 「눈 속의 난로」를 그대로 쓰고 인물만 바꾼다: 로제(긴 머리) · 비올라(리본). 그림은 유저의 nai 폴더에서 옷 입은 것만 — 번호는 아래 FACES.
// 필요한 것: SIMCORE_PLAYWRIGHT(플레이라이트 폴더), FFMPEG(ffmpeg.exe). 결과: <이름>.webp(움직이는 그림 — 리포에 싣는다)와 mp4/<이름>.mp4(더 선명한 것 — 안 싣는다)
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const R = path.resolve(__dirname, '../../..'), T0 = path.join(R, '테스트'), O = path.resolve(process.argv[2] || path.join(__dirname, '../짤')), ONLY = process.argv.slice(3);
const FF = process.env.FFMPEG || 'E:/comfyUi/ComfyUI/comfyui_hooking_server/.tools/ffmpeg-8.1.2-essentials_build/bin/ffmpeg.exe';
const pw = require(process.env.SIMCORE_PLAYWRIGHT || 'C:/Users/chang/autoqa/node_modules/playwright');
const kit = fs.readFileSync(path.join(T0, 'test-stream-ui.js'), 'utf8');
const { PAGE, HTML } = new Function('require', '__dirname', kit.slice(0, kit.indexOf('const tag = (w, t)')) + '\nreturn {PAGE,HTML};')(require, T0);

// ── 봇 ── 인물 이름과 그림 이름만 바꾼다
const S = JSON.parse(fs.readFileSync(path.join(R, '설원/설원-스키마.json'), 'utf8').replace(/아즈키/g, '로제').replace(/azki/g, 'rose').replace(/"nude"/g, '"dress"').replace(/\.nude\./g, '.dress.'));
S.assets.packs[0].slots[0].values = ['rose', 'viola']; S.vn.names = { rose: '로제', viola: '비올라' };
Object.assign(S.vn.bg, { weather: { 맑음: 'clear', 흐림: 'cloudy', 눈: 'snow', 눈보라: 'snow' } });   // 배경 짤에서 맑은 날도 보여 준다
const CLEAR = JSON.stringify(S), SNOW = JSON.stringify({ ...S, vn: { ...S.vn, bg: { ...S.vn.bg, weather: { 맑음: 'snow', 흐림: 'snow', 눈: 'snow', 눈보라: 'snow' } } } });

// ── 그림 ──
const NAI = 'E:/0.Risu/nai/', SRC = NAI + 'NAI-images_(2026-12-20_22-34-16)_1-of-1/', PICS = fs.readdirSync(SRC).sort();
const FACES = { rose: { base: 94, smile: 95 }, viola: { base: 16, smile: 16 } }, HAPPY = /smile|joyful|proud|relieved|curious|eureka|determined/;
const data = (f) => `data:image/webp;base64,${fs.readFileSync(f).toString('base64')}`, cache = {};
const picOf = (n) => cache[n] ??= (() => { const m = /^(rose|viola)\.dress\.(\w+)/.exec(n); if (m) return data(SRC + PICS[FACES[m[1]][HAPPY.test(m[2]) ? 'smile' : 'base']]);
  for (const d of ['배경 webp (심코어)', '밀브룩 배경 webp (심코어)', '추가 배경 webp (심코어)']) { const f = `${NAI}${d}/${n}.webp`; if (fs.existsSync(f)) return data(f); } return ''; })();
const FACE_NAMES = ['rose', 'viola'].flatMap((w) => S.assets.packs[0].slots.at(-1).values.map((f) => `${w}.dress.${f}`));
const BG_NAMES = Object.values(S.vn.bg.places).flatMap((p) => (p === 'lounge' ? ['bg.lounge'] : ['day', 'evening', 'night'].flatMap((t) => ['clear', 'cloudy', 'snow'].map((w) => `bg.${p}.${t}.${w}`))));

// 시험 도구의 두 자리를 진짜로 바꾼다 — 그림 주소와 상태창
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('시험 도구가 바뀌었다: ' + a.slice(0, 40)); return s.replace(a, () => b); };
let PG = PAGE; { const i = PG.search(/\.replace\(\/[^/]*raw::/), j = PG.indexOf('fig(w))', i) + 7; PG = PG.slice(0, i) + '.replace(/\\{\\{raw::([^}]+)\\}\\}/g, (_, w) => PICS[w] || "")' + PG.slice(j); }
PG = swap(PG, `'<div class="sim-status" id="simst-' + i + '">상태 ' + i + '</div>'`, `Q('render').renderStatusHtml(schema, session.current, null, null, { uid: String(i), includeStyle: true })`);
const LOOK = `html,body{background:#17191f}.text-input-area{background:#22252d!important;border:1px solid #3a3f4a!important;border-radius:8px}.default-chat-screen{box-sizing:border-box}.msgs{max-width:900px;margin:0 auto;padding:22px 18px}.chattext{line-height:1.75}
.dm-cur{position:fixed;z-index:2147483600;left:0;top:0;width:26px;height:26px;pointer-events:none;transition:transform .45s cubic-bezier(.3,.7,.3,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
.dm-cur.dm-tap::after{content:"";position:absolute;left:-14px;top:-14px;width:34px;height:34px;border-radius:50%;border:3px solid #ffce6b;animation:dmtap .4s ease-out both}@keyframes dmtap{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
.dm-cap{position:fixed;z-index:2147483500;left:24px;bottom:22px;padding:9px 18px;border-radius:10px;background:rgba(10,12,18,.82);color:#fff;font:700 21px/1.4 "Malgun Gothic",sans-serif;transition:opacity .3s}
.dm-old{max-width:760px;margin:0 auto;padding:26px 10px;color:#dfe3ea;font-size:17px;line-height:1.85}.dm-old img{height:230px;display:block;margin:6px 0;border-radius:8px;background:#23262e}`;

(async () => {
  fs.mkdirSync(path.join(O, 'mp4'), { recursive: true });
  const b = await pw.chromium.launch({ channel: 'chrome' }), W = 1280, H = 800;
  /** 한 짤 — 화면을 찍으며 fn을 돌린다 */
  async function clip(name, schema, vars, fn, { read = 'click' } = {}) {
    if (ONLY.length && !ONLY.includes(name)) return;
    const p = await b.newPage({ viewport: { width: W, height: H } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.setContent(HTML); await p.addStyleTag({ content: LOOK });
    await p.evaluate(([m, n]) => { window.PICS = m; window.NAMES = n; }, [Object.fromEntries([...FACE_NAMES, ...BG_NAMES].map((n) => [n, picOf(n)])), [...FACE_NAMES, ...BG_NAMES]]);
    await p.addScriptTag({ content: PG });
    await p.evaluate(([s, v, r]) => { modulePackState.moduleAssetNames = NAMES; Risuai.pluginStorage = { getItem: async (k) => ({ 'sim:vn-read:c': r, 'sim:vn-bgm:c': 'off', 'sim:vn-sound:c': 'off' })[k] ?? null, setItem: async () => {} };
      const c = document.createElement('div'); c.className = 'dm-cur'; c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 12h-7l4 7-3 1.6-4-7L4 20z" fill="#fff" stroke="#111" stroke-width="1.3"/></svg>'; c.style.transform = 'translate(900px,640px)'; document.body.appendChild(c);
      return T.boot(JSON.parse(s), v); }, [schema, vars, read]);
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
    const run = (...a) => { const r = spawnSync(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...a], { encoding: 'utf8' }); if (r.status) throw new Error(`${name}: ${r.stderr.slice(0, 300)}`); };
    run('-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', path.join(O, 'mp4', `${name}.mp4`));
    run('-vf', 'fps=12,scale=760:-2:flags=lanczos', '-c:v', 'libwebp_anim', '-loop', '0', '-q:v', '50', '-compression_level', '4', path.join(O, `${name}.webp`));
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
  let bad = 0; for (const job of jobs) await job().catch((e) => { bad++; console.log('❗', e.message); });
  await b.close(); if (bad) process.exit(1);
})().catch((e) => { console.error('❗', e.stack); process.exit(1); });
