const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.63.0 🏅 업적 — 어댑터의 진짜 조각을 진짜 크롬에서. 전체화면에서는 소리 다음에 그림 · 한 번만 · 누르면 건너뛰기, 메시지 안에서는 스크롤이 켠다. 태블릿에서 이루면 그 위에 바로.
// 틀과 가짜 리수는 test-stream-ui.js의 것을 빌린다. 규칙은 test-achieve.js가 본다. 그림으로 보려면: node 테스트/test-achieve-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '업적 시험' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'gold', label: '돈', type: 'int', init: 40, min: 0, max: 99999 }, { id: 'debt', label: '빚', type: 'int', init: 100, min: 0, max: 999 }, { id: 'hard', label: '난이도', type: 'enum', enum: ['보통', '위험'], init: '보통' }],
  actions: [{ id: 'earn', label: '💰 벌기', instant: true, mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold + 100' }] }, { id: 'pay', label: '🔑 갚기', instant: true, mode: 'oneshot', effects: [{ set: 'debt', expr: '0' }] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '{gold}' }, tabs: [{ id: 'medals', label: '업적', icon: '🏅', panel: 'achievements' }, { id: 'shop', label: '장부', icon: '📒', actions: ['earn', 'pay'] }] },
  vn: { on: true, layout: 'right', read: 'click', names: { ann: '앤', bea: '비', cat: '캣', dan: '댄' } },
  achievements: {
    on: true, names: ['동', '은', '금', '사파이어'], maker: '섹터 7 정제소', stamp: '3주차 수요일', mode: 'hard',
    items: [
      { id: 'first', name: '첫 출하', desc: '만든 것을 처음 내다 팔았다', icon: '🚚', tier: 'bronze', group: '정제소', when: 'gold >= 100' }, { id: 'rich', name: '넉넉한 금고', desc: '돈 1000', icon: '💰', tier: 'silver', group: '정제소', have: 'gold', need: '1000' },
      { id: 'free', name: '우리 공장', desc: '빚을 다 갚았다', icon: '🔑', tier: 'top', group: '정제소', when: 'debt == 0' }, { id: 'risk', name: '벼랑 끝', desc: '위험에서 빚을 다 갚았다', icon: '🧗', tier: 'gold', group: '난이도', when: 'debt == 0', modes: ['위험'] },
      { id: 'veil', name: '빈 주머니', desc: '돈이 0', icon: '🕳️', tier: 'bronze', group: '숨은 것', hidden: true, hint: '바닥을 봐야 보인다', when: 'gold == 0' },
    ],
  },
};
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, TEXT = [tag('ann', '하나'), tag('bea', '둘'), tag('ann', '셋')].join('\n\n');

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot = BOT, vars = {}) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|연출:/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s, v]) => T.boot(s, v), [bot, vars]);
    await p.evaluate(() => {
      window.LOG = []; window.PLAYED = []; HTMLMediaElement.prototype.play = function () { PLAYED.push(this.src.length); return Promise.resolve(); };
      new MutationObserver((l) => { for (const m of l) { const e = m.target, c = typeof e.className === 'string' ? e.className : ''; if (m.type === 'childList' && /cfx-snd/.test(c)) for (const a of m.addedNodes) if (a.tagName === 'AUDIO') LOG.push(['소리', Math.round(performance.now()), a.src.length]);
        if (m.type === 'attributes' && /cfx-w(\s|$)/.test(c) && /sim-cast-play/.test(c) !== /sim-cast-play/.test(m.oldValue || '')) LOG.push([/sim-cast-play/.test(c) ? '켬' : '끔', Math.round(performance.now())]); } })
        .observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    });
    return p;
  };
  /** 한 응답 — sent: 전송 뒤에 고칠 값(응답 단계가 본다), before: 보내기 전에 고칠 값(전송 단계가 본다) */
  const say = (p, n, { before = {}, sent = {}, text = TEXT, born = true } = {}) => p.evaluate(async ([n, a, s, t, f]) => { Object.assign(session.current.vars, a); const x = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); Object.assign(x.state.vars, s); session.current = engine.outputPhase(schema, x.state, {}, {}, { rng: () => 0.5 }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; if (f) achBirth(n); T.put(n, t); await T.paint(); }, [n, before, sent, text, born]);
  const rectOf = (p, q, all = false) => p.evaluate(([q, all]) => { const l = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }); return all ? l : l.at(-1) || null; }, [q, all]);
  const until = async (p, f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(60); } return false; };
  const log = (p) => p.evaluate(() => LOG.map((x) => x[0])), shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const next = (p) => p.evaluate(async () => { vnMem().at.get(vnFs.n).done = true; await vnTurn(1); });
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  job('눌러 읽기', async () => {   // 전체화면 — 첫 쪽의 것, 마지막 쪽의 큰 것
    const p = await open(1500, 844); await say(p, 1, { text: tag('ann', '시작') }); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300);
    await say(p, 3, { before: { gold: 120 }, sent: { debt: 0 } }); await p.evaluate(() => T.sync());
    ck('전송에서 이룬 것 — 첫 쪽에서 바로 뜬다', await until(p, async () => (await log(p)).includes('켬')), J(await log(p)));
    const L = await p.evaluate(() => LOG); ck('소리가 먼저, 그림이 바로 뒤', L[0][0] === '소리' && L[0][2] > 5000 && L[1][0] === '켬' && L[1][1] - L[0][1] >= 30 && L[1][1] - L[0][1] < 400, J(L));
    await p.waitForTimeout(900); await shot(p, '명판'); const pl = await rectOf(p, '.x-risu-acv-pl'), box = await rectOf(p, '.x-risu-sim-vn-box');
    ck('명판은 그림 위 — 상태창과 글 기둥을 안 덮는다', pl && pl.w > 180 && pl.y >= 0 && pl.r <= box.x, J([pl, box]));
    await next(p); ck('작은 알림 중에도 쪽은 넘어간다', await p.evaluate(() => vnMem().at.get(3).i) === 1, '');
    ck('작은 것이 끝나면 걷는다', await until(p, async () => (await log(p)).includes('끔'), 7000), J(await log(p)));
    await next(p); ck('마지막 쪽 — 큰 알림이 화면을 덮는다', await until(p, async () => (await log(p)).filter((x) => x === '켬').length === 2) && (await rectOf(p, '.x-risu-acv-A'))?.w === 1500, J([await log(p), await rectOf(p, '.x-risu-acv-A')]));
    await p.waitForTimeout(1900); await shot(p, '프레스'); await p.waitForTimeout(2300); await shot(p, '프레스-식음');
    const big = await rectOf(p, '.x-risu-acv-A .x-risu-acv-pl'); ck('큰 명판은 가운데, 화면 안', big && Math.abs(big.x + big.w / 2 - 750) < 4 && big.y > 0 && big.b < 844, J(big));
    await p.evaluate(() => vnTurn(1)); ck('누르면 끝난다 — 소리도', await until(p, async () => !(await rectOf(p, '.x-risu-acv-A')), 1500) && await p.evaluate(() => ![...document.querySelectorAll('.x-risu-cfx-snd')].some((e) => e.innerHTML)), '');
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(500); await p.evaluate(() => vnTurn(-1)); await next(p); await p.waitForTimeout(500);
    ck('다시 그려지거나 되짚어도 또 안 뜬다', (await log(p)).filter((x) => x === '켬').length === 2, J(await log(p)));
    await say(p, 5, {}); await p.evaluate(() => T.sync()); await p.waitForTimeout(500); ck('다음 글에는 없다 — 지난 글에서도 걷힌다', !(await p.evaluate(() => document.querySelectorAll('[class*="acv-"]').length)), '');
    ck('오류 없음(눌러 읽기)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('메시지 안', async () => {   // CSS만으로 — 첫 쪽의 것은 바로, 마지막 것은 내려야
    const p = await open(860, 900); const long = Array.from({ length: 14 }, (_, i) => `${i + 1}번째 문단이다. 앤이 병을 하나씩 닦아 선반에 올리고 창밖을 오래 내다봤다. 바람이 낮게 불었다.`).join('\n\n');
    await say(p, 1, { before: { gold: 120 }, sent: { debt: 0 }, text: `${tag('ann', '하나')}\n\n${long}` }); await p.waitForTimeout(700); await shot(p, '메시지안');
    const st = await rectOf(p, '.x-risu-sim-vn-stage'), pl = await rectOf(p, '.x-risu-acv-sm .x-risu-acv-pl'); ck('메시지 안 — 첫 쪽의 명판이 무대 안에', pl && pl.y >= st.y && pl.b <= st.b && pl.r <= st.r, J([st, pl]));
    ck('마지막 것은 아직', !(await rectOf(p, '.x-risu-acv-A')), ''); await p.evaluate(() => { const e = document.querySelector('.x-risu-sim-vn-box'); e.scrollTop = 1e6; }); await p.waitForTimeout(400);
    const big = await rectOf(p, '.x-risu-acv-A'); ck('끝까지 내리면 큰 것이 무대를 덮는다', big && Math.abs(big.h - st.h) < 3 && Math.abs(big.w - st.w) < 3, J([big, st])); ck('메시지 안에서는 소리 없이', !(await log(p)).includes('소리'), '');
    ck('오류 없음(메시지)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('떠났다 오면', async () => {   // 방금 온 글이 아니면 안 뜬다
    const p = await open(1200, 800); await say(p, 1, { before: { gold: 120 }, born: false }); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(600);
    ck('새로 고친 뒤의 글 — 안 뜬다', !(await p.evaluate(() => document.querySelectorAll('[class*="acv-"]').length)) && !(await log(p)).length, ''); await p.close();
  });

  job('좁은 화면', async () => {
    const p = await open(390, 800); await say(p, 1, { text: tag('ann', '시작') }); await p.evaluate(() => vnFsOn()); await say(p, 3, { before: { gold: 120 }, sent: { debt: 0 } }); await p.evaluate(() => T.sync()); await until(p, async () => (await log(p)).includes('켬')); await p.waitForTimeout(700); await shot(p, '좁은 명판');
    const pl = await rectOf(p, '.x-risu-acv-pl'), bar = await rectOf(p, '.x-risu-sim-vn-mbar'); ck('좁은 화면 — 명판이 안 넘치고 단추 줄을 안 덮는다', pl && pl.x >= 0 && pl.r <= 390 && pl.y >= bar.b - 1, J([pl, bar]));
    await until(p, async () => (await log(p)).includes('끔'), 7000); await next(p); await next(p); await until(p, async () => (await log(p)).filter((x) => x === '켬').length === 2); await p.waitForTimeout(3900); await shot(p, '좁은 프레스'); const big = await rectOf(p, '.x-risu-acv-A .x-risu-acv-pl'); ck('좁은 화면 — 큰 명판도 안에', big && big.x >= 0 && big.r <= 390, J(big)); ck('오류 없음(좁은)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('태블릿', async () => {
    const p = await open(1500, 844); await say(p, 1, { text: tag('ann', '시작') }); await p.evaluate(() => openGamePanel('party', 'shop')); await p.waitForTimeout(200);
    const press = (id) => p.evaluate((id) => document.querySelector(`#sc-game [data-sct-act="${id}"]`).click(), id);
    await press('earn'); ck('태블릿에서 이루면 그 위에 바로', await until(p, async () => !!(await rectOf(p, '#sc-ach .acv-pl'))), J(await p.evaluate(() => document.getElementById('sc-ach')?.innerHTML.slice(0, 200)))); await p.waitForTimeout(800); await shot(p, '태블릿 명판');
    ck('소리도 한 번', (await p.evaluate(() => PLAYED.length)) === 1, String(await p.evaluate(() => PLAYED.length))); ck('띄운 것은 다음 글에 안 뜬다', await p.evaluate(() => !session.current.ach.wait.length && 'first' in session.current.ach.got), '');
    await press('pay'); ck('큰 것은 차례를 기다린다', !(await rectOf(p, '#sc-ach .acv-A')), ''); ck('앞의 것이 끝나면 큰 것', await until(p, async () => !!(await rectOf(p, '#sc-ach .acv-A')), 7000), ''); await p.waitForTimeout(4300); await shot(p, '태블릿 프레스');
    await p.mouse.click(700, 400); ck('누르면 걷힌다 — 태블릿은 그대로', await until(p, async () => !(await rectOf(p, '#sc-ach .acv-A')), 1500) && await p.evaluate(() => gameVisible), '');
    await p.evaluate(() => { gameOpenTab = 'medals'; renderGamePanel(); }); await p.waitForTimeout(300); await shot(p, '업적 앱');
    const app = await p.evaluate(() => ({ t: document.querySelector('.acv')?.textContent, n: document.querySelectorAll('.acv-it').length, got: document.querySelectorAll('.acv-got1').length, bar: !!document.querySelector('.acv-bar') })); ck('업적 앱 — 이룬 것 둘, 진행, 숨은 것은 힌트만', app.n === 5 && app.got === 2 && app.bar && app.t.includes('???') && app.t.includes('바닥을 봐야 보인다') && !app.t.includes('빈 주머니') && /위험 난이도/.test(app.t), J(app));
    await p.evaluate(() => [...document.querySelectorAll('.acv-it')].find((e) => e.textContent.includes('벼랑')).click()); ck('명판을 누르면 — 이 난이도에서는 못 이룬다고', (await p.evaluate(() => document.querySelector('.acv-det').textContent)).includes('이 난이도에서는 못 이뤄요'), await p.evaluate(() => document.querySelector('.acv-det').textContent));
    await p.evaluate(() => [...document.querySelectorAll('.acv-chip')].find((e) => e.textContent === '줄로 보기').click()); await p.waitForTimeout(150); await shot(p, '업적 줄로'); const rows = await rectOf(p, '.acv-it', true); ck('줄로 보기', rows.length === 5 && rows.every((r) => r.h < 90 && r.w > 600), J(rows[0]));
    await p.evaluate(() => { [...document.querySelectorAll('.acv-chip')].find((e) => e.textContent === '숨은 것').click(); }); ck('묶음 고르기', await p.evaluate(() => document.querySelectorAll('.acv-it').length) === 1, ''); ck('오류 없음(태블릿)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('태블릿 없는 봇', async () => {
    const bot = JSON.parse(J(BOT)); delete bot.party; const p = await open(900, 800, bot); await say(p, 1, { before: { gold: 120 } }); const sp = await p.evaluate(() => utilButtonSpecs().filter((x) => x.kind === 'ach')); ck('업적 단추가 따로 선다', sp.length === 1 && sp[0].label === '업적', J(sp));
    await p.evaluate(() => openGamePanel('ach')); await p.waitForTimeout(250); await shot(p, '업적 판'); const c = await rectOf(p, '.scg-card'), it = await rectOf(p, '.acv-it', true); ck('판 하나로 열린다', it.length === 5 && it.every((r) => r.x >= c.x && r.r <= c.r), J([c, it[0]])); ck('오류 없음(판)', !p.errs.length, J(p.errs)); await p.close();
  });

  await Promise.all(jobs); await b.close();
})().then(() => {
  const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
  console.log(`test-achieve-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
