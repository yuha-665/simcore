const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.74.0 📰 주간 신문 — 진짜 크롬에서. 새 호를 펴면 날아들고 숫자가 꺼진다 · 다시 그려도 안 돈다 · 지난 호로 넘긴다 · 사진은 있는 것만 · 원고를 따로 받는다(받는 사이 이야기가 넘어가면 버린다) · 넓은 · 좁은 화면에서 안 넘친다
// 틀은 test-stream-ui.js의 것을 빌린다. 규칙은 test-gazette.js가 본다. 그림으로 보려면: node 테스트/test-gazette-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '신문 시험' }, time: { start: '2187-04-01 08:00', advance: 'explicit', calendar: 'gregorian' }, vn: { on: true },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'skip_day', label: '날', type: 'int', init: 0, min: 0, max: 99 }, { id: 'milk', label: '우유값', type: 'int', init: 15, min: 0, max: 99 }],
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '' }, tabs: [{ id: 'paper', label: '신문', icon: '📰', panel: 'gazette' }] },
  gazette: { on: true, name: '주간 밀브룩', motto: '작은 일도 큰 소리로 알립니다', by: '마을회관 2층', day: '월', desk: '작은 마을의 신문', topics: ['가', '나', '다'], columns: [{ title: '살림과 시세', ask: '풀어 쓴다', every: true }, { title: '독자 편지', ask: '편지' }],
    boards: [{ title: '이달의 시세', rows: ['🥛 우유 1병', '🍯 꿀 1병', '🍶 술 1병'].map((label) => ({ label, value: '{milk}cr', note: '▲3', tone: 'up' })) }, { title: '이번 주 날씨', look: 'strip', rows: [...'월화수목금토일'].map((label) => ({ label, value: '☀️', note: '24°' })) }, { title: '이번 주 마을', rows: [{ label: '토요일', value: '개척 기념일' }, { label: '방송', value: '정제소의 저녁 방송이 지난주에 세 번 나갔다. 제일 붐빈 날은 마흔한 명이 봤다' }] }],
    photos: [{ name: '호수 공원', img: 'bg.lake' }, { name: '없는 곳', img: 'no.bg' }] },
};
const P = '새로 깐 나무 데크 끝자리 벤치를 두고 이번 주 내내 말이 많았다. 아침마다 제일 먼저 나오는 노인 하나가 그 자리를 제 자리로 정해 두었는데, 화요일에 낚시꾼 둘이 먼저 와 앉으면서 일이 시작됐다.';
const PAPER = (t, photo = '호수 공원') => ({ lead: { title: t, sub: '“먼저 앉은 사람이 임자” 대 “내 이름이 새겨져 있다”', body: `${P}\n${P}\n${P}`, photo, caption: '말썽이 난 물가' }, briefs: ['사라진 염소', '분수가 멈춘 까닭', '굴뚝에 새 둥지'].map((title) => ({ title, body: P.slice(0, 95) })), columns: [{ name: '살림과 시세', title: '우유가 귀해지는 달', body: P }, { name: '독자 편지', title: '밤에 노래하는 분께', body: P }], ads: ['찾습니다 — 왼쪽 장화 한 짝', '팝니다 — 낚싯대 두 대 🎣'] });

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); }); await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s]) => T.boot(s, {}), [BOT]); return p; };
  const go = (p, n, days, paper) => p.evaluate(async ([n, d, g]) => { session.current.vars.skip_day = d; const x = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); session.current = engine.outputPhase(schema, x.state, {}, {}, { rng: () => 0.5, gazette: g }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; }, [n, days, paper]);
  const seen = (p, q) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, t: e.textContent }; }), q);
  const paper = (p) => p.evaluate(() => openGamePanel('party', 'paper')), shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  for (const [w, h, name] of [[1500, 900, '넓은'], [820, 1000, '가운데'], [390, 800, '좁은']]) job(name, async () => {
    const p = await open(w, h); await paper(p); ck(`${name} — 첫 호가 나오기 전`, (await seen(p, '#sc-game .gz-none'))[0]?.t.includes('월요일 아침'), ''); await p.evaluate(() => closeGamePanel());
    await go(p, 1, 0, null); await go(p, 3, 1, PAPER('호수 공원 벤치, 주인이 셋이나 나타났다')); await p.evaluate(() => openGamePanel('party', null)); await p.waitForTimeout(80);
    ck(`${name} — 홈의 앱에 새 호 숫자와 1면 제목`, (await seen(p, '#sc-game .sct-app'))[0].t.includes('1호 — 호수 공원 벤치') && (await seen(p, '#sc-game .sct-app u')).length === 1, J((await seen(p, '#sc-game .sct-app')).map((x) => x.t)));
    await paper(p); await p.waitForTimeout(250); ck(`${name} — 처음 펴면 날아드는 중`, await p.evaluate(() => !!document.querySelector('#sc-game .gz-in') && document.querySelector('#sc-game .gz-p').getAnimations().some((a) => a.playState === 'running')), ''); await shot(p, `${name} 날아드는 중`);
    await p.evaluate(() => renderGamePanel()); ck(`${name} — 도는 사이 다시 그려도 처음부터 안 돈다`, await p.evaluate(() => { const a = document.querySelector('#sc-game .gz-p').getAnimations()[0]; return a && a.effect.getComputedTiming().localTime - a.effect.getComputedTiming().delay > 200; }), '');
    await p.waitForTimeout(1200); await p.evaluate(() => renderGamePanel()); await p.waitForTimeout(120); await shot(p, `${name}`);
    const [s, t] = [(await seen(p, '#sc-game .gz-p'))[0], (await seen(p, '#sc-game .sct-view'))[0]];
    ck(`${name} — 다 펴진 뒤에는 멈춰 있고, 읽은 것이 저장됐다`, await p.evaluate(() => !document.querySelector('#sc-game .gz-in') && session.current.gazette.seen === 1 && T.peek().saved > 0), '');
    ck(`${name} — 종이가 화면 안, 안의 것이 종이 밖으로 안 나간다`, s.x >= t.x - 1 && s.r <= t.r + 1 && !(await p.evaluate(() => { const g = document.querySelector('#sc-game .gz-p').getBoundingClientRect(); return [...document.querySelectorAll('#sc-game .gz-p *')].some((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > g.right + 1 || r.left < g.left - 1); }); })) && await p.evaluate(() => { const v = document.querySelector('#sc-game .sct-view'); return v.scrollWidth <= v.clientWidth + 1; }), J([s.x, s.r, t.x, t.r]));
    ck(`${name} — 종이는 밝고 글은 어둡다 · 사진이 실렸다 · 이모지는 흑백`, await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#sc-game .gz-p')), n = (x) => x.match(/\d+/g).slice(0, 3).reduce((a, v) => a + +v, 0); return n(c.backgroundColor) > 600 && n(c.color) < 150 && c.colorScheme.includes('light') && document.querySelector('#sc-game .gz-pic.gz-on img').naturalWidth > 0 && getComputedStyle(document.querySelector('#sc-game .gz-e')).filter.includes('grayscale'); }), '');
    await go(p, 5, 7, PAPER('둘째 호', '없는 곳')); await p.evaluate(() => { closeGamePanel(); return openGamePanel('party', 'paper'); }); await p.waitForTimeout(1300);
    ck(`${name} — 새 호는 사진이 없으면 사진 칸째 접힌다`, (await seen(p, '#sc-game .gz-lead h3'))[0].t === '둘째 호' && !(await seen(p, '#sc-game .gz-pic')).length, '');
    const nav = await seen(p, '#sc-game .gz-nav button'); await p.mouse.click(nav[0].x + 20, nav[0].y + 12); await p.waitForTimeout(120); ck(`${name} — [지난 호]로 넘긴다. 다시 안 돈다`, (await seen(p, '#sc-game .gz-lead h3'))[0].t.includes('호수 공원') && !(await p.evaluate(() => !!document.querySelector('#sc-game .gz-in'))), '');
    ck(`${name} — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });
  job('원고 받기', async () => {
    const p = await open(1300, 850); await go(p, 1, 0, null); await go(p, 3, 1, null); await paper(p); await p.waitForTimeout(100); await shot(p, '원고 전');
    ck('원고를 기다리는 호 — 표는 읽히고 [지금 받아 보기]가 있다', (await seen(p, '#sc-game .gz-bd')).length === 3 && (await seen(p, '#sc-game [data-gz-get]')).length === 1, '');
    const hit = async () => { const [x] = await seen(p, '#sc-game [data-gz-get]'); await p.mouse.click(x.x + 30, x.y + 12); await p.waitForTimeout(80); };
    await hit(); await shot(p, '받는 중'); ck('받는 중 — 단추가 잠기고 부탁은 한 번', await p.evaluate(() => document.querySelector('#sc-game [data-gz-get]').disabled && T.peek().prompts.length === 1 && T.peek().prompts[0].includes('주간 밀브룩 1호')), '');
    await p.evaluate(() => T.reply('모르겠어요')); await p.waitForTimeout(80); ck('못 알아들은 답 — 까닭을 말하고 다시 누를 수 있다', (await seen(p, '#sc-game .gz-wait'))[0].t.includes('다시 눌러') && await p.evaluate(() => !document.querySelector('#sc-game [data-gz-get]').disabled), ''); p.errs = p.errs.filter((e) => !/파싱 실패/.test(e));
    await hit(); await p.evaluate(() => { T.set('turnBusy', true); T.reply('{}'); }); await p.waitForTimeout(80); ck('기다리는 사이 이야기가 넘어가면 안 싣는다', await p.evaluate(() => { T.set('turnBusy', false); return !session.current.gazette.issues[0].lead; }) && (await seen(p, '#sc-game .gz-wait'))[0].t.includes('이야기가 넘어갔어요'), '');
    await hit(); await p.evaluate((g) => T.reply(`\`\`\`json\n${JSON.stringify({ gazette: g })}\n\`\`\``), PAPER('늦게 온 원고')); await p.waitForTimeout(200); ck('받으면 그 자리에서 실린다', (await seen(p, '#sc-game .gz-lead h3'))[0]?.t === '늦게 온 원고' && await p.evaluate(() => session.current.gazette.seen === 1 && !session.current.gazette.issues[0].wait), '');
    ck('원고 받기 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });
  job('움직임 줄이기', async () => { const p = await open(1300, 850); await p.emulateMedia({ reducedMotion: 'reduce' }); await go(p, 1, 0, null); await go(p, 3, 1, PAPER('조용히')); await paper(p); await p.waitForTimeout(60); ck('움직임 줄이기 — 안 돌고 바로 펴진다', await p.evaluate(() => !document.querySelector('#sc-game .gz-p').getAnimations().length), ''); await p.close(); });
  await Promise.all(jobs); await b.close();
})().then(() => { const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) if (!ok) console.log(`✗ ${n} → ${String(x).slice(0, 700)}`); console.log(`test-gazette-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0); }).catch((e) => { console.error(e); process.exit(1); });
