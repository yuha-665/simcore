const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.73.0 💌 손편지 — 진짜 크롬에서. 전체화면은 편지 쪽에서만 봉투가 열리고 대사창이 비킨다, 넘기면 사라진다 · 채팅 안에서는 글 속의 편지지 · 태블릿의 편지함은 눌러 펼친다. 넓은 · 좁은 화면
// 틀은 test-stream-ui.js의 것을 빌린다. 규칙은 test-letters.js가 본다. 그림으로 보려면: node 테스트/test-letters-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '편지 시험' }, time: { start: '2187-08-09 19:00', advance: 'explicit', calendar: 'gregorian' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'due', label: '때', type: 'bool', init: false }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '' }, tabs: [{ id: 'mail', label: '편지', icon: '💌', panel: 'letters' }] },
  vn: { on: true, layout: 'center', read: 'click', names: { ann: '로제', bea: '비올라' } },
  papers: { on: true, items: [{ id: 'mail', look: 'letter', when: 'due', from: '로제 · 비올라', ask: '함께 겪은 일 하나.', title: '매니저의 생일' }] },
};
const LONG = '매니저에게.\n\n처음 만난 날 비가 왔던 거, 기억나요? 우산이 하나뿐이라 둘 다 반쯤 젖었는데, 저는 그날 하나도 안 추웠어요.\n\n요즘은 아침에 부엌에서 물 끓이는 소리가 나면 매니저가 일어났구나 해요. 그 소리가 좋아서 일부러 조금 더 누워 있을 때도 있어요. 들켰나요?\n\n생일 축하해요. 내년에도 같은 부엌에서 축하하게 해 주세요.';
const TEXT = `<img="ann.smile">\n\n"생일 축하해요!"\n\n로제가 등 뒤에서 봉투를 꺼냈다.\n\n<letter from="ann">${LONG}</letter>\n\n<img="bea.smile">\n\n<letter from="bea">길게는 못 쓰겠다.\n고마워. 진짜로.</letter>\n\n비올라가 고개를 돌렸다.`;

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot = BOT) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); }); await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s]) => T.boot(s, {}), [bot]); return p; };
  const say = (p, n, text, sent = {}) => p.evaluate(async ([n, s, t]) => { Object.assign(session.current.vars, s); const x = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); session.current = engine.outputPhase(schema, x.state, {}, {}, { rng: () => 0.5, pinText: t }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; T.put(n, t); T.paint(); }, [n, sent, text]);
  const seen = (p, q) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, t: e.textContent }; }), q);
  const until = async (p, f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(60); } return false; };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));
  const flip = (p) => p.evaluate(async () => { vnMem().at.get(vnFs.n).done = true; await vnTurn(1); });

  for (const [w, h, name] of [[1500, 844, '넓은'], [390, 800, '좁은']]) job(`전체화면 ${name}`, async () => {
    const p = await open(w, h); await say(p, 1, '<img="ann.smile">\n\n"시작"'); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, TEXT, { due: true }); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    const S = '.x-risu-ltr-fxs .x-risu-ltr-p', B = '.x-risu-sim-vn-box'; ck(`${name} — 첫 쪽에는 편지가 없다`, !(await seen(p, S)).length, J(await seen(p, S)));
    await flip(p); await flip(p); ck(`${name} — 편지 쪽에서 봉투가 먼저`, await until(p, async () => (await seen(p, '.x-risu-ltr-fxs .x-risu-ltr-env')).length === 1, 900), ''); await p.waitForTimeout(480); await shot(p, `${name} 봉투`); await p.waitForTimeout(1800); await shot(p, `${name} 편지`);
    const [l] = await seen(p, S); ck(`${name} — 편지지가 화면 안에 다 들어오고 대사창은 비킨다`, l && l.t.includes('로제') && l.t.includes('같은 부엌에서') && l.x >= -1 && l.r <= w + 1 && l.y >= -1 && l.b <= h - 30 && !(await seen(p, B)).length && !(await seen(p, '.x-risu-ltr-fxs .x-risu-ltr-env')).length, J([l, (await seen(p, B)).length]));
    ck(`${name} — 글이 편지지 밖으로 안 넘친다`, await p.evaluate(() => [...document.querySelectorAll('.x-risu-ltr-fxs .x-risu-ltr-p')].filter((e) => e.getBoundingClientRect().width).every((e) => e.scrollHeight <= e.clientHeight + 2)), '');
    await p.evaluate(() => { T.paint(); T.sync(); }); await p.waitForTimeout(150); ck(`${name} — 다시 그려도 읽던 편지 그대로`, (await seen(p, S)).length === 1 && !(await seen(p, '.x-risu-ltr-fxs .x-risu-ltr-env')).length, '');
    await flip(p); await p.waitForTimeout(2400); const two = await seen(p, S); ck(`${name} — 넘기면 다음 편지`, two.length === 1 && two[0].t.includes('비올라'), J(two)); await flip(p); await p.waitForTimeout(300); ck(`${name} — 다 읽으면 걷히고 대사창이 돌아온다`, !(await seen(p, S)).length && (await seen(p, B)).length === 1, ''); ck(`${name} — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });
  for (const [w, h, name] of [[1500, 844, '넓은'], [390, 800, '좁은']]) job(`긴 편지 ${name}`, async () => {   // 받는 끝(CAPS.TEXT)까지 길어도 한 장에
    const p = await open(w, h), long = '가나다라 마바사 아자차카 타파하 '.repeat(60).slice(0, 790).replace(/(.{200})/g, '$1\n\n'); await say(p, 1, '시작'); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, `첫 줄.\n\n<letter from="ann">${long}</letter>\n\n끝.`, { due: true }); await p.evaluate(() => T.sync()); await p.waitForTimeout(400); await flip(p); await p.waitForTimeout(2300); await shot(p, `긴 편지 ${name}`);
    const l = (await seen(p, '.x-risu-ltr-fxs .x-risu-ltr-p'))[0]; ck(`긴 편지 ${name} — 안 잘리고 화면 안에`, l && l.y >= -1 && l.b <= h + 1 && l.x >= -1 && l.r <= w + 1 && await p.evaluate(() => [...document.querySelectorAll('.x-risu-ltr-fxs .x-risu-ltr-p')].filter((e) => e.getBoundingClientRect().width).every((e) => e.scrollHeight <= e.clientHeight + 2)), J([l, await p.evaluate(() => [...document.querySelectorAll('.x-risu-ltr-fxs .x-risu-ltr-p')].map((e) => [e.scrollHeight, e.clientHeight]))])); await p.close();
  });
  // 글이 많거나 줄이 많아도 편지지가 화면 안에서 끝난다 (v1.74.1) — 글씨체는 받는 PC에 있는 것이라 넓은 것(바탕)과 좁은 것(손글씨 흉내) 둘 다로 잰다
  const four = '가나다라 마바사 아자차카 타파하 ', MANY = { '짧은 글': '생일 축하해요, 매니저.\n\n올해도 같이 있어 줘서 고마워요.', '보통 글': LONG, '줄이 많은 글': Array.from({ length: 14 }, (_, i) => `${i + 1}. 오늘도 고마웠어요`).join('\n'), '문단이 많은 글': Array.from({ length: 9 }, () => '요즘은 아침에 부엌에서 물 끓이는 소리가 나면 매니저가 일어났구나 해요.').join('\n\n'), '끝까지 긴 글': four.repeat(60).slice(0, 800), '띄어쓰기 없는 글': '가나다라마바사'.repeat(120).slice(0, 800), '영어 긴 글': 'Happy birthday, manager. I still remember the rain on that day, wonderful. '.repeat(12).slice(0, 800) };
  for (const [font, face] of [['바탕', null], ['좁은 글씨', '"FakePen"']]) job(`크기 ${font}`, async () => {
    const L = require('../core/letters'), css = [...L.sheetRules(), ...L.overRules()].join('\n').replace(/"Nanum Pen Script"[^;}]*serif/g, (m) => face || m), p = await b.newPage(), bad = [], small = [];
    for (const [w, h] of [[1920, 1080], [1500, 844], [1280, 640], [844, 390], [768, 1024], [430, 932], [390, 800], [390, 664], [360, 640]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const [name, text] of Object.entries(MANY)) {
        await p.setContent(`<!doctype html><style>@font-face{font-family:FakePen;src:local("Batang"),local("바탕"),local("Malgun Gothic");size-adjust:78%}body{margin:0}${css}.ltr-fxs .ltr-o{display:block}.ltr-fxs *{animation:none!important}</style><div class="ltr-fxs">${L.overlay(L.sheet('비올라', text), 0)}</div>`);
        const r = await p.evaluate(() => { const e = document.querySelector('.ltr-fxs .ltr-p'), a = e.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, left: a.left, right: a.right, cut: Math.max(e.scrollHeight - e.clientHeight, e.scrollWidth - e.clientWidth), px: parseFloat(getComputedStyle(e).fontSize) }; });
        if (r.top < -0.5 || r.bottom > h - 30 || r.left < 0 || r.right > w || r.cut > 2) bad.push([`${w}x${h}`, name, r]);
        if (r.px < 10 || (name === '짧은 글' && r.px < 15.9)) small.push([`${w}x${h}`, name, r.px]);
      }
    }
    ck(`${font} — 어느 화면에서도 편지가 안 잘린다`, !bad.length, `${bad.length}곳 ${J(bad.slice(0, 4))}`); ck(`${font} — 글씨가 못 읽게 작아지지 않는다 · 짧은 편지는 그대로 크다`, !small.length, J(small)); await p.close();
  });
  // 스크롤로 읽기 (v1.74.2) — 글 속의 편지가 봉투로 있다가, 거기까지 내리면 제자리에서 열린다
  const SCROLL = { ...BOT, vn: { ...BOT.vn, read: 'scroll' } }, PADDED = `${'첫머리의 글이 길게 이어진다. '.repeat(60)}\n\n${TEXT}\n\n${'그 뒤의 글도 길게 이어진다. '.repeat(60)}`;
  // 편지마다 [봉투가 보이는 정도, 편지지가 보이는 정도]
  const mails = (p) => p.evaluate(() => [...[...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1).querySelectorAll('.x-risu-ltr')].map((e) => { const s = e.querySelector('.x-risu-ltr-sl'), a = (x) => (x && getComputedStyle(x).display !== 'none' ? Math.round(getComputedStyle(x).opacity * 100) / 100 : 0); return [a(s), a(e.querySelector('.x-risu-ltr-p'))]; }));
  // k번째 편지의 윗변이 대사창 아래끝에서 px만큼 올라오게 내린다
  const down = (p, k, px) => p.evaluate(([k, px]) => { const b = [...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1), e = b.querySelectorAll('.x-risu-ltr')[k]; b.scrollTop += e.getBoundingClientRect().top - b.getBoundingClientRect().bottom + px; return b.scrollHeight; }, [k, px]);
  for (const [w, h, name] of [[1500, 844, '넓은'], [390, 800, '좁은']]) job(`스크롤 ${name}`, async () => {
    const p = await open(w, h, SCROLL); await say(p, 1, '시작'); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, PADDED, { due: true }); await p.evaluate(() => T.sync()); await p.waitForTimeout(2200);
    ck(`스크롤 ${name} — 아직 안 닿은 편지는 봉투다`, J(await mails(p)) === '[[1,0],[1,0]]', J(await mails(p)));
    const tall = await down(p, 0, 30); await p.waitForTimeout(1500); ck(`스크롤 ${name} — 끝만 보일 때는 아직 봉투`, J(await mails(p)) === '[[1,0],[1,0]]', J(await mails(p)));
    await down(p, 0, 200); await p.waitForTimeout(60); await shot(p, `스크롤 ${name} 1`); const big = await down(p, 0, 260); await p.waitForTimeout(380); await shot(p, `스크롤 ${name} 2`); const mid = (await mails(p))[0]; await p.waitForTimeout(1500); await shot(p, `스크롤 ${name} 3`);
    ck(`스크롤 ${name} — 닿으면 그 편지만 열린다`, J(await mails(p)) === '[[0,1],[1,0]]', J([mid, await mails(p)])); ck(`스크롤 ${name} — 열려도 글이 안 밀린다`, tall === big, J([tall, big]));
    // 글의 앞이 바뀌어도(리수는 달라진 것만 옮긴다) 열린 편지는 그대로 · 통째로 다시 그려져도 닫힌 채로 갇히지 않는다
    const still = await p.evaluate(async () => { const b = [...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1), low = []; b.querySelector('p').textContent += ' 한 마디 더.'; for (let i = 0; i < 30; i++) { await new Promise(requestAnimationFrame); low.push(+getComputedStyle(b.querySelector('.x-risu-ltr-p')).opacity); } return Math.min(...low); }); ck(`스크롤 ${name} — 앞 글이 바뀌어도 열린 편지는 그대로`, still === 1, still);
    await p.evaluate(async () => { const b = () => [...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1), at = b().scrollTop; await T.paint(); b().scrollTop = at; }); await p.waitForTimeout(1500); ck(`스크롤 ${name} — 통째로 다시 그려도 다시 읽힌다`, J((await mails(p))[0]) === '[0,1]', J(await mails(p)));
    // 조금 위로 굴렸다 내려도 안 깜빡이고, 멀리 갔다 오면 다시 봉투다
    await down(p, 0, 120); await p.waitForTimeout(500); ck(`스크롤 ${name} — 잠깐 위로 굴려도 열린 채`, J((await mails(p))[0]) === '[0,1]', J(await mails(p))); await down(p, 0, 260); await p.waitForTimeout(300); ck(`스크롤 ${name} — 도로 내려도 그대로`, J((await mails(p))[0]) === '[0,1]', J(await mails(p)));
    await p.evaluate(() => { const b = [...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1); b.scrollTop = b.scrollHeight; }); await p.waitForTimeout(2200); ck(`스크롤 ${name} — 끝까지 내리면 다 열려 있다`, J(await mails(p)) === '[[0,1],[0,1]]', J(await mails(p)));
    ck(`스크롤 ${name} — 무대의 봉투는 안 뜬다 · 오류 없음`, !(await seen(p, '.x-risu-ltr-fxs .x-risu-ltr-o')).length && !p.errs.length, J(p.errs));
  });
  job('스크롤 — 짧은 글', async () => {   // 내릴 것이 없는 글 · 한 줄 편지가 글 끝인 글
    const p = await open(1500, 844, SCROLL); await say(p, 1, '시작'); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, '앞 글.\n\n<letter from="bea">고마워.</letter>', { due: true }); await p.evaluate(() => T.sync()); await p.waitForTimeout(2200); ck('스크롤 — 내릴 것이 없어도 편지가 읽힌다', J(await mails(p)) === '[[0,1]]', J(await mails(p)));
    await say(p, 5, `${'앞의 글이 길게 이어진다. '.repeat(120)}\n\n<letter from="bea">고마워.</letter>`); await p.evaluate(() => T.sync()); await p.waitForTimeout(400); await p.evaluate(() => { const b = [...document.querySelectorAll('.x-risu-sim-vn-full .x-risu-sim-vn-box')].at(-1); b.scrollTop = b.scrollHeight; }); await p.waitForTimeout(2200); await shot(p, '스크롤 한 줄'); ck('스크롤 — 글 끝의 한 줄 편지도 열린다', J(await mails(p)) === '[[0,1]]', J(await mails(p)));
  });
  job('스크롤 → 눌러서', async () => {   // 읽는 법을 바꿔도 글 속의 봉투가 무대로 새지 않는다
    const p = await open(1500, 844); await say(p, 1, '시작'); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, TEXT, { due: true }); await p.evaluate(() => T.sync()); await p.waitForTimeout(400); ck('눌러서 읽을 때는 글 속의 봉투가 없다', !(await seen(p, '.x-risu-ltr-sl')).length, J(await seen(p, '.x-risu-ltr-sl')));
  });
  job('채팅 안', async () => { const p = await open(760, 1300); await say(p, 1, TEXT, { due: true }); await p.waitForTimeout(400); await shot(p, '채팅 안'); const l = await seen(p, '.x-risu-sim-vn-box .x-risu-ltr-p'); ck('채팅 안 — 글 속에 편지지 두 장, 봉투는 없다', l.length === 2 && l[0].t.includes('우산') && !(await seen(p, '.x-risu-ltr-env')).length, J(l.map((x) => x.t.slice(0, 20)))); ck('채팅 안 — 오류 없음', !p.errs.length, J(p.errs)); await p.close(); });
  job('편지함', async () => {
    const p = await open(1100, 800); await p.evaluate(() => openGamePanel('party', 'mail')); await p.waitForTimeout(200); ck('편지함 — 비었으면 그렇다고', (await seen(p, '#sc-game .ltr-none')).length === 1, ''); await p.evaluate(() => closeGamePanel());
    await say(p, 1, '시작'); await say(p, 3, TEXT, { due: true }); await p.evaluate(() => openGamePanel('party', 'mail')); await p.waitForTimeout(200); const rows = await seen(p, '#sc-game .ltr-box summary'); ck('편지함 — 두 통, 새것부터 · 날짜와 까닭', rows.length === 2 && rows[0].t.includes('비올라') && rows[1].t.includes('로제') && rows[1].t.includes('2187년 8월 9일') && rows[1].t.includes('매니저의 생일'), J(rows.map((x) => x.t)));
    await p.mouse.click(rows[1].x + 60, rows[1].y + 20); await p.waitForTimeout(250); await shot(p, '편지함'); const l = await seen(p, '#sc-game .ltr-box .ltr-p'); ck('편지함 — 누르면 펼쳐진다', l.length === 1 && l[0].t.includes('같은 부엌에서'), J(l.length)); ck('편지함 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });
  await Promise.all(jobs); await b.close();
})().then(() => { const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) if (!ok) console.log(`✗ ${n} → ${String(x).slice(0, 700)}`); console.log(`test-letters-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0); }).catch((e) => { console.error(e); process.exit(1); });
