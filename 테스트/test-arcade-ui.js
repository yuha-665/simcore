const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.79.0 🕹️ 놀이판 — 진짜 크롬에서. 판을 고르는 화면 · 구경하고 결과가 변수에 적힌다 · 대타 · 손으로 두다가 대타로 넘긴다 · 다른 앱으로 가면 멈춘다 · 답을 받는 중이면 끝난 뒤에 적는다 · 게임기 · 넓은 · 좁은 화면에서 안 넘친다
// 틀은 test-stream-ui.js의 것을 빌린다. 규칙은 test-arcade.js가 본다. 그림으로 보려면: node 테스트/test-arcade-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '놀이판 시험' }, vn: { on: true },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'day', label: '날', type: 'int', init: 1, min: 0, max: 99 }, { id: 'open', label: '열림', type: 'bool', init: true }, { id: 'item', label: '물건', type: 'text', init: '' },
    { id: 'b', label: '둘째 사람', type: 'text', init: '벤' }, { id: 'asked', label: '초대', type: 'bool', init: true }, { id: 'line', label: '결과', type: 'text', init: '' }],
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '' }, tabs: [{ id: 'play', label: '휴게실', icon: '🕹️', panel: 'arcade' }, { id: 'memo', label: '메모', icon: '📝', template: ['딴 앱'] }] },
  arcade: { on: true, label: '휴게실', when: 'open', closed: '쉬는 날에 열려요', key: 'day', item: '{item}', seats: ['앤', '{b}'], invite: 'asked', uninvited: '오늘은 둘이서 노는 판이에요', me: '매니저', result: 'line', tell: '이 줄이 다음 글에 실려요',
    shelf: [{ name: '트럼프', icon: '🃏', games: ['thief', 'poker'] }, { name: '체스판', icon: '♟️', games: ['chess', 'omok'] }, { name: '다트판', icon: '🎯', games: ['darts'] }, { name: '당구대', icon: '🎱', when: 'day > 50', games: ['pool'] }, { name: '게임기', icon: '🎮', games: ['fleet', 'race', 'fight'] }, { name: '보드게임', icon: '🎲' }],
    people: [{ name: '앤', color: '#e46a8d', skill: 0.7, leak: 0.2, faces: { calm: 'ann.default', good: 'ann.smile' }, lines: { start: ['살살 해 줘.'], win: ['이겼다!'] } }, { name: '벤', skill: 0.3, faces: { calm: 'no.face' } }, { name: '사이', skill: 0.5 }] },
};

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, vars = {}) => { const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 500 }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|다르다|못 열었/.test(m.text()) || m.type() === 'error') p.errs.push(m.text()); }); await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s, v]) => T.boot(s, v), [BOT, vars]); return p; };
  const app = (p) => p.evaluate(() => openGamePanel('party', 'play')), shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const box = (p, q) => p.evaluate((q) => [...document.querySelectorAll(q)].map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, t: e.textContent, off: e.disabled === true }; }), q);
  const go = async (p, game, mode) => { await p.locator(`#sc-game [data-arc-go="${game}|${mode}"]`).click(); await p.waitForTimeout(120); };
  const inside = (p, f, arg) => p.evaluate(([f, arg]) => { const sh = document.querySelector('#sc-game [data-arc-stage] > div')?.shadowRoot; return sh ? new Function('sh', 'arg', `return (${f})(sh, arg)`)(sh, arg) : null; }, [f.toString(), arg]);
  const until = async (p, f, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(f)) return true; await p.waitForTimeout(150); } return false; };
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  for (const [w, h, name] of [[1500, 900, '넓은'], [390, 800, '좁은']]) job(name, async () => {
    const p = await open(w, h); await p.evaluate(() => openGamePanel('party', null)); await p.waitForTimeout(80);
    ck(`${name} — 홈의 앱에 오늘의 판과 숫자 1`, (await box(p, '#sc-game .sct-app'))[0].t.includes('휴게실') && (await box(p, '#sc-game .sct-app u')).length === 1, J((await box(p, '#sc-game .sct-app')).map((x) => x.t)));
    await app(p); await p.waitForTimeout(80); await shot(p, `${name} 고르기`);
    const cards = await box(p, '#sc-game .arc-g'), view = (await box(p, '#sc-game .sct-view'))[0], its = await box(p, '#sc-game .arc-it');
    ck(`${name} — 가진 물건의 종목이 다 보이고, 안 가진 당구대는 잠겨 보인다`, cards.length === 8 && its.length === 6 && its.find((x) => x.t.includes('당구대')).t.includes('아직 없어요') && (await box(p, '#sc-game .arc-now'))[0].t.includes('앤 · 벤'), J([cards.length, its.map((x) => x.t)]));
    ck(`${name} — 화면 밖으로 안 넘친다`, cards.every((c) => c.x >= view.x - 1 && c.r <= view.r + 1) && await p.evaluate(() => { const v = document.querySelector('#sc-game .sct-view'); return v.scrollWidth <= v.clientWidth + 1; }), J([view.x, view.r]));
    // 구경 — 포커. 자리가 채워지고 얼굴 그림이 실린다
    await go(p, 'poker', 'watch'); await p.waitForTimeout(500);
    const st = await inside(p, (sh) => ({ ttl: sh.getElementById('ttl').textContent, seats: sh.querySelectorAll('.seat').length, img: sh.querySelectorAll('.face img').length, auto: sh.getElementById('auto').hidden, skip: sh.getElementById('skip').hidden, peek: sh.getElementById('peek').hidden, wide: sh.getElementById('live').scrollWidth <= sh.getElementById('live').clientWidth + 1 }));
    ck(`${name} — 구경: 앉은 둘에 한 사람이 더 앉고, 그림이 있는 사람은 얼굴이 실린다. 대타 단추는 없다`, st && st.ttl === '포커 — 앤 · 벤 · 사이' && st.seats === 3 && st.img === 1 && st.auto && !st.skip && !st.peek && st.wide, J(st)); await shot(p, `${name} 포커`);
    await p.locator('#sc-game [data-arc-stage] button[data-x="4"]').click(); await p.waitForTimeout(700);
    const n0 = await p.evaluate(() => arcUi.view.game.n);
    // 다른 앱으로 가면 멈춘다
    await p.evaluate(() => openGamePanel('party', 'memo')); await p.waitForTimeout(1500); const n1 = await p.evaluate(() => [arcUi.view.game.n, arcUi.view.paused, arcUi.host.isConnected]); await p.waitForTimeout(900); const n2 = await p.evaluate(() => arcUi.view.game.n);
    ck(`${name} — 다른 앱으로 가면 판이 멈춰 있다`, n1[1] === true && n1[2] === false && n2 === n1[0], J([n0, n1, n2]));
    await app(p); ck(`${name} — 돌아오면 이어진다`, await until(p, () => !arcUi.view.paused && arcUi.host.isConnected, 4000) && await until(p, `arcUi.view.game.n > ${n2}`, 15000), '');
    await p.locator('#sc-game [data-arc-stage] #skip').click(); await p.waitForTimeout(250); await shot(p, `${name} 포커 끝`);
    const end = await p.evaluate(() => ({ line: session.current.vars.line, last: session.current.arcade?.last?.line, n: session.current.arcade?.n, same: arcUi.view.same, note: document.querySelector('#sc-game .arc-bar span')?.textContent, saved: T.peek().saved }));
    ck(`${name} — 끝난 판의 한 줄이 결과 변수에 적히고 저장된다(미리 낸 결과와 같다)`, end.line.startsWith('포커(앤, 벤, 사이') && end.last === end.line && end.n === 1 && end.same === true && end.note.includes('결과를 적었어요') && end.saved > 0 && (await inside(p, (sh) => sh.getElementById('line').textContent)) === end.line, J(end));
    const seed1 = await p.evaluate(() => arcUi.view.game.ps.map((x) => x.name).join());
    await p.locator('#sc-game [data-arc-stage] #again').click(); await p.waitForTimeout(300);
    ck(`${name} — [한 판 더]는 새 판을 연다`, await p.evaluate(() => !!arcUi.view && !arcUi.view.game.over && arcUi.round === 2) && !!seed1, '');
    await p.locator('#sc-game [data-arc-leave]').click(); await p.waitForTimeout(120);
    ck(`${name} — 판 고르기로 돌아오면 방금 끝난 판과 전적이 보인다`, (await box(p, '#sc-game .arc-last'))[0]?.t.includes('다음 글에 실려요') && (await box(p, '#sc-game .arc-tally span')).length === 3 && await p.evaluate(() => arcUi.view === null), '');
    ck(`${name} — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });

  job('대타', async () => {
    const p = await open(1300, 850, { b: '' }); await app(p); await p.waitForTimeout(80);
    const c = (await box(p, '#sc-game .arc-g')).find((x) => x.t.startsWith('체스')); ck('혼자 노는 날 — 체스의 구경은 잠기고 까닭이 적혀 있다', c.t.includes('앤 혼자라') && (await box(p, '#sc-game [data-arc-go="chess|watch"]'))[0].off, c.t);
    await go(p, 'omok', 'stand'); await p.locator('#sc-game [data-arc-stage] button[data-x="4"]').click();
    const s0 = await inside(p, (sh) => ({ ttl: sh.getElementById('ttl').textContent, auto: sh.getElementById('auto').getAttribute('aria-pressed'), hidden: sh.getElementById('auto').hidden, skip: sh.getElementById('skip').hidden }));
    ck('대타 — 내가 앉은 판인데 단추가 켜져 있고 [결과만 보기]가 된다', /매니저/.test(s0.ttl) && s0.auto === 'true' && !s0.hidden && !s0.skip, J(s0));
    ck('대타 — 내 차례에도 돌이 놓인다', await until(p, () => arcUi.view.game.n >= 6, 30000), ''); await shot(p, '대타 오목');
    // 도중에 끄면 내 차례에서 기다린다 → 손으로 둔다 → 다시 맡긴다
    await p.locator('#sc-game [data-arc-stage] #auto').click();
    ck('대타를 끄면 내 차례에서 기다린다', await until(p, () => arcUi.view.dev.mine(), 15000) && await p.evaluate(() => arcUi.pick.mode === 'play'), '');
    const n = await p.evaluate(() => arcUi.view.game.n); await p.waitForTimeout(1200);
    const spot = await inside(p, (sh) => { const g = arcUi.view.game, r = sh.querySelector('.bd').getBoundingClientRect(); for (let i = 0; i < 225; i++) if (!g.b[i] && g.can(i)) return { x: r.left + ((30 + (i % 15) * 38.5) / 600) * r.width, y: r.top + ((30 + Math.floor(i / 15) * 38.5) / 600) * r.height, i }; return null; });
    ck('기다리는 동안 판이 안 나아간다', (await p.evaluate(() => arcUi.view.game.n)) === n && !!spot, '');
    await p.mouse.click(spot.x, spot.y); await p.waitForTimeout(200);
    ck('손으로 둔 돌이 놓인다', await p.evaluate((i) => arcUi.view.game.b[i] !== 0, spot.i), J(spot));
    await p.locator('#sc-game [data-arc-stage] #auto').click(); await p.waitForTimeout(100); await p.locator('#sc-game [data-arc-stage] #skip').click(); await p.waitForTimeout(250);
    const end = await p.evaluate(() => ({ line: session.current.vars.line, mode: arcUi.pick.mode, tally: session.current.arcade.tally }));
    ck('다시 맡기고 끝까지 — 결과 줄에 내 이름이 있다', end.line.startsWith('오목: ') && end.line.includes('매니저') && end.mode === 'stand' && end.tally.매니저[1] === 1, J(end));
    ck('대타 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });

  job('턴 중', async () => {
    const p = await open(1300, 850, { item: '다트판' }); await app(p); await p.waitForTimeout(80);
    ck('오늘 꺼낸 물건의 종목만 열린다', (await box(p, '#sc-game .arc-g')).length === 1 && (await box(p, '#sc-game .arc-it')).filter((x) => x.w > 0).length === 6, '');
    await go(p, 'darts', 'watch'); await p.evaluate(() => T.set('turnBusy', true)); const saved = await p.evaluate(() => T.peek().saved);
    await p.locator('#sc-game [data-arc-stage] #skip').click(); await p.waitForTimeout(300);
    const mid = await p.evaluate(() => ({ line: session.current.vars.line, note: document.querySelector('#sc-game .arc-bar span')?.textContent, saved: T.peek().saved, arcade: !!session.current.arcade, host: arcUi.host.isConnected }));
    ck('답을 받는 중에 끝난 판 — 아직 안 적고 기다린다고 말한다(판은 그대로 보인다)', mid.line === '' && mid.note.includes('끝나면 결과를 적을게요') && mid.saved === saved && !mid.arcade && mid.host, J(mid));
    await p.evaluate(() => T.set('turnBusy', false));
    ck('답이 끝나면 적는다', await until(p, () => session.current.vars.line.startsWith('다트('), 5000) && await p.evaluate((s) => T.peek().saved > s && session.current.arcade.n === 1, saved), '');
    ck('턴 중 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });

  job('게임기', async () => {
    const p = await open(1300, 850, { item: '게임기' }); await app(p); await p.waitForTimeout(80); await shot(p, '게임기 고르기');
    const cards = await box(p, '#sc-game .arc-g'), fits = await box(p, '#sc-game [data-arc-fit]');
    ck('게임기 — 대타 단추가 없고, 끼는 단추는 「끼어서 보기」, 함대를 고를 수 있다', cards.length === 3 && !(await box(p, '#sc-game [data-arc-go$="|stand"]')).length && cards[0].t.includes('끼어서 보기') && fits.length === 5, J(cards.map((x) => x.t)));
    await p.locator('#sc-game [data-arc-fit="미사일"]').click(); await p.locator('#sc-game [data-arc-rival="벤"]').click(); await p.waitForTimeout(60); await go(p, 'fleet', 'play'); await p.waitForTimeout(900); await shot(p, '함대전');
    const s = await inside(p, (sh) => { const c = sh.getElementById('cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lit = 0; for (let i = 0; i < d.length; i += 4000) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++; return { ttl: sh.getElementById('ttl').textContent, lit, w: c.width, faces: sh.querySelectorAll('.face').length }; });
    ck('함대전 — 고른 상대와 붙고 화면이 그려진다', s && /매니저/.test(s.ttl) && /벤/.test(s.ttl) && s.lit > 20 && s.w > 300 && s.faces === 2, J(s));
    await p.locator('#sc-game [data-arc-stage] #skip').click();
    ck('함대전 — 끝나면 결과가 적힌다', await until(p, () => session.current.vars.line.startsWith('우주 함대전: '), 20000) && await p.evaluate(() => arcUi.view.same === true), await p.evaluate(() => session.current.vars.line));
    ck('게임기 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });

  job('닫힌 날', async () => {
    const p = await open(1300, 850, { open: false }); await app(p); await p.waitForTimeout(80); await shot(p, '닫힌 날');
    ck('닫힌 날 — 까닭이 보이고 종목은 없다. 가진 것은 그대로 보인다', (await box(p, '#sc-game .arc-shut'))[0]?.t.includes('쉬는 날에 열려요') && !(await box(p, '#sc-game .arc-g')).length && (await box(p, '#sc-game .arc-it')).length === 6, '');
    await p.evaluate(() => { session.current.vars.open = true; session.current.vars.asked = false; renderGamePanel(); }); await p.waitForTimeout(60);
    const g = (await box(p, '#sc-game .arc-g'))[0]; ck('초대받지 않은 날 — 같이 하기와 대타가 잠기고 까닭이 그 아래에 적힌다', g.t.includes('오늘은 둘이서 노는 판이에요') && (await box(p, '#sc-game [data-arc-go="thief|play"]'))[0].off && !(await box(p, '#sc-game [data-arc-go="thief|watch"]'))[0].off, g.t);
    // 판을 벌인 뒤에 상태가 바뀌면(세이브를 갈아 끼웠다 · 날이 넘어갔다) 그 판은 접는다. 기다리던 결과도 안 적는다
    await go(p, 'thief', 'watch'); await p.evaluate(() => { T.set('turnBusy', true); }); await p.locator('#sc-game [data-arc-stage] #skip').click(); await p.waitForTimeout(200);
    await p.evaluate(() => { session.current.vars.day = 2; T.set('turnBusy', false); renderGamePanel(); }); await p.waitForTimeout(1300);
    ck('날이 넘어가면 하던 판을 접고, 못 적은 옛 결과는 버린다', await p.evaluate(() => arcUi.view === null && arcUi.done === null && session.current.vars.line === '' && !session.current.arcade) && (await box(p, '#sc-game .sct-notice'))[0]?.t.includes('하던 판을 접었어요') && (await box(p, '#sc-game .arc-g')).length > 0, await p.evaluate(() => JSON.stringify([!!arcUi.view, arcUi.done, session.current.vars.line])));
    ck('닫힌 날 — 오류 없음', !p.errs.length, J(p.errs)); await p.close();
  });
  await Promise.all(jobs); await b.close();
})().then(() => { const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) if (!ok) console.log(`✗ ${n} → ${String(x).slice(0, 700)}`); console.log(`test-arcade-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0); }).catch((e) => { console.error(e); process.exit(1); });
