const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.64.0 🧾 결과 종이 — 어댑터의 진짜 조각을 진짜 크롬에서. 태블릿에서 누르면 그 위에 · 누를 때까지 남는다 · 업적은 그다음, 글 위에서는 저절로 걷힌다 · 좁은 화면 · 사진의 얼굴 자리.
// 틀은 test-stream-ui.js · test-achieve-ui.js의 것을 빌린다. 규칙은 test-papers.js가 본다. 그림으로 보려면: node 테스트/test-papers-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '종이 시험' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, ...[['gold', 40], ['debt', 60], ['milk', 40]].map(([id, init]) => ({ id, label: id, type: 'int', init, min: -99999, max: 99999 }))],
  actions: [
    { id: 'settle', label: '💰 정산', instant: true, mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold + 1000' }] }, { id: 'lose', label: '손해', instant: true, mode: 'oneshot', effects: [{ set: 'gold', expr: 'gold - 500' }] },
    { id: 'ship', label: '🚚 납품', instant: true, mode: 'oneshot', effects: [{ set: 'milk', expr: '0' }] }, { id: 'part', label: '조금', instant: true, mode: 'oneshot', effects: [{ set: 'milk', expr: 'milk - 5' }] }, { id: 'pay', label: '🔑 갚기', instant: true, mode: 'oneshot', effects: [{ set: 'debt', expr: '0' }] },
  ],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '{gold}' }, tabs: [{ id: 'shop', label: '장부', icon: '📒', actions: ['settle', 'lose', 'ship', 'part', 'pay'] }] },
  vn: { on: true, layout: 'right', read: 'click', names: { ann: '앤' } },
  achievements: { on: true, items: [{ id: 'free', name: '우리 공장', icon: '🔑', tier: 'top', when: 'debt == 0' }] },
  papers: { on: true, maker: '섹터 7 정제소', items: [
    { id: 'bill', after: ['settle', 'lose'], sub: '12주차 정산 · 6월 24일 일요일', rows: [['출하', '+2860'], ['납품 보너스', '+400'], ['마을 · 그 밖', '+310'], 0, ['이자', '−300'], ['공과금', '−146'], ['사료', '−180'], ['간식 · 용품', '−95'], 0, ['남은 빚', '24500cr']].map((r) => (r ? { label: r[0], value: r[1] } : { line: true })), total: { label: '순수익', value: '{gold}cr' }, bars: [{ label: '지난주', have: '900' }, { label: '이번 주', have: 'gold' }], stamp: [{ when: 'gold > was_gold', text: '대흑자' }, { text: '적자', tone: 'blue' }], badge: [{ when: 'gold > was_gold', text: '지금까지 최고' }], note: '수고하셨습니다' },
    { id: 'box', look: 'box', after: ['ship'], title: '납품 송장', sub: '6월 24일', icon: '🥛', total: { label: '우유', value: '40병' }, gauge: { have: '40', need: '40' }, rows: [{ label: '받은 값', value: '620cr' }, { label: '주문 보너스', value: '+250cr' }, { label: '명성', value: '+10' }], note: '받는 곳 · 브램 머서의 잡화점', stamp: [{ text: '납품 완료' }] },
    { id: 'memo', look: 'memo', after: ['part'], title: '주문 몫으로 우유 5병', sub: '40병 가운데 28병 · 남은 것 12병', gauge: { have: '28', need: '40' } },
    { id: 'free', look: 'cert', after: ['pay'], title: '완납 증명서', sub: '중앙신용청 · 6월 24일', text: '섹터 7 정제소에 딸려 있던 빚', amount: '30000cr', more: '전액을 마지막 한 푼까지 갚았음을 증명한다.', sign: '중앙신용청 출납관', seal: '채무 말소', stamp: [{ text: '완납' }], old: { title: '차용증', text: '섹터 7 정제소를 넘겨받는 이는 아래의 빚을 함께 떠안으며, 다 갚을 때까지 매주 일요일에 이자를 낸다.', amount: '금 30000cr', more: '담보 — 정제소 건물과 설비 일체', sign: '채권자 중앙신용청' },
      photo: { note: '이제 여기는 우리 공장', people: ['ann', 'bea', 'no', 'cat'].map((n) => ({ img: `${n}.smile.1`, x: 50, y: 22 })) } },
    { id: 'low', when: 'gold < 0', title: '바닥' },
  ] },
};
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, TEXT = [tag('ann', '하나'), tag('bea', '둘')].join('\n\n');

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot = BOT) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|연출:|종이:/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s]) => T.boot(s, {}), [bot]);
    await p.evaluate(() => { window.PLAYED = []; HTMLMediaElement.prototype.play = function () { PLAYED.push(this.src.length); return Promise.resolve(); }; });
    return p;
  };
  const say = (p, n, { sent = {}, text = TEXT } = {}) => p.evaluate(async ([n, s, t]) => { const x = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); Object.assign(x.state.vars, s); session.current = engine.outputPhase(schema, x.state, {}, {}, { rng: () => 0.5 }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; T.put(n, t); achBirth(n); T.paint(); }, [n, sent, text]);
  const rectOf = (p, q, all = false) => p.evaluate(([q, all]) => { const l = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }); return all ? l : l.at(-1) || null; }, [q, all]);
  const until = async (p, f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(60); } return false; };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const inside = (r, w, h) => r && r.x >= -1 && r.y >= -1 && r.r <= w + 1 && r.b <= h + 1;
  const tablet = async (w, h) => { const p = await open(w, h); await say(p, 1, { text: tag('ann', '시작') }); await p.evaluate(() => openGamePanel('party', 'shop')); await p.waitForTimeout(200); p.press = (id) => p.evaluate((id) => document.querySelector(`#sc-game [data-sct-act="${id}"]`).click(), id); return p; };
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  for (const [w, h, name] of [[1500, 844, '넓은'], [390, 800, '좁은']]) job(`태블릿 ${name}`, async () => {
    const p = await tablet(w, h);
    await p.press('settle'); ck(`${name} 화면 — 정산하면 영수증이 태블릿 위에`, await until(p, async () => !!(await rectOf(p, '#sc-ach .ppr-rc'))), J(await p.evaluate(() => document.getElementById('sc-ach')?.innerHTML.slice(0, 200)))); ck(`${name} 화면 — 소리도 한 번`, await until(p, () => p.evaluate(() => PLAYED.length === 1)), '');
    await p.waitForTimeout(3500); await shot(p, `${name} 영수증`); const rc = await rectOf(p, '#sc-ach .ppr-rc'), st = await rectOf(p, '#sc-ach .ppr-seal'), last = (await rectOf(p, '#sc-ach .ppr-li', true)).at(-1), bar = (await rectOf(p, '#sc-ach .ppr-br', true)).at(-1);
    ck(`${name} 화면 — 영수증이 화면 안에 다 들어온다`, inside(rc, w, h), J(rc)); ck(`${name} 화면 — 도장이 숫자를 안 가린다`, st && st.y > last.b - 4 && st.y > bar.b - 8, J([st, last, bar]));
    await p.waitForTimeout(700); ck(`${name} 화면 — 누를 때까지 남는다`, !!(await rectOf(p, '#sc-ach .ppr-rc')), ''); await p.mouse.click(w / 2, h - 60); ck(`${name} 화면 — 누르면 닫히고 태블릿은 그대로`, await until(p, async () => !(await rectOf(p, '#sc-ach .ppr-rc')), 1500) && await p.evaluate(() => gameVisible), '');
    await p.press('ship'); await until(p, async () => !!(await rectOf(p, '#sc-ach .ppr-bill'))); await p.waitForTimeout(3100); await shot(p, `${name} 상자`); const box = await rectOf(p, '#sc-ach .ppr-kb'), bill = await rectOf(p, '#sc-ach .ppr-bill'), mark = await rectOf(p, '#sc-ach .ppr-mark');
    ck(`${name} 화면 — 상자와 송장이 화면 안에, 송장이 그림을 안 덮는다`, inside(box, w, h) && inside(bill, w, h) && bill.r <= mark.x + 4, J([box, bill, mark])); ck(`${name} 화면 — 상자는 저절로 실려 나간다`, await until(p, async () => !(await rectOf(p, '#sc-ach .ppr-kb')), 3500), '');
    await p.press('pay'); await until(p, async () => !!(await rectOf(p, '#sc-ach .ppr-iou'))); await p.waitForTimeout(1900); await shot(p, `${name} 차용증`); await p.waitForTimeout(4300); await shot(p, `${name} 증명서`);
    const cert = await rectOf(p, '#sc-ach .ppr-cert'), sg = await rectOf(p, '#sc-ach .ppr-sg'), wax = await rectOf(p, '#sc-ach .ppr-wax'), pho = await rectOf(p, '#sc-ach .ppr-ph'), tx = await rectOf(p, '#sc-ach .ppr-tx');
    ck(`${name} 화면 — 증명서가 화면 안에, 글 · 사진 · 서명 · 봉랍이 안 겹친다`, inside(cert, w, h) && sg.r <= wax.x + 2 && (pho.r <= sg.x + 6 || pho.b <= sg.y + 6) && pho.y >= tx.b - 8, J([cert, tx, pho, sg, wax]));
    const face = await p.evaluate(() => [...document.querySelectorAll('#sc-ach .ppr-fc')].map((c) => { const r = c.getBoundingClientRect(), i = c.querySelector('img').getBoundingClientRect(); return [(i.left + i.width / 2 - r.left) / r.width, (i.top + i.height * 0.22 - r.top) / r.height]; })); ck(`${name} 화면 — 못 읽은 그림은 빠지고, 눈 자리가 칸 가운데에`, face.length === 3 && face.every(([x, y]) => Math.abs(x - 0.5) < 0.17 && Math.abs(y - 0.42) < 0.17), J(face));
    ck(`${name} 화면 — 업적은 기다린다`, !(await rectOf(p, '#sc-ach .acv-A')), ''); await p.mouse.click(w / 2, 30); ck(`${name} 화면 — 증명서를 닫으면 업적이 이어진다`, await until(p, async () => !!(await rectOf(p, '#sc-ach .acv-A')), 1500), ''); ck(`${name} 화면 — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });

  job('쪽지 · 아쉬운 결과', async () => {
    const p = await tablet(1500, 844); await p.press('part'); await until(p, async () => !!(await rectOf(p, '#sc-ach .ppr-memo'))); await p.waitForTimeout(500); await shot(p, '쪽지'); const m = await rectOf(p, '#sc-ach .ppr-memo'); ck('쪽지 — 구석에 작게, 화면을 안 막는다', inside(m, 1500, 844) && m.w < 520 && await p.evaluate(() => getComputedStyle(document.getElementById('sc-ach')).pointerEvents === 'none'), J(m));
    ck('쪽지는 저절로 들어간다', await until(p, async () => !(await rectOf(p, '#sc-ach .ppr-memo')), 4000), ''); await p.press('lose'); await until(p, async () => !!(await rectOf(p, '#sc-ach .ppr-seal'))); await p.waitForTimeout(3000); await shot(p, '적자'); ck('아쉬운 결과 — 파란 도장, 안 흔들린다', await p.evaluate(() => !!document.querySelector('#sc-ach .ppr-blue') && !document.querySelector('#sc-ach .ppr-hit')), '');
    ck('띄운 것은 상태에 안 남는다', await p.evaluate(() => !session.current.papers.wait.length), ''); await p.evaluate(() => closeGamePanel()); ck('태블릿을 닫으면 종이도 걷힌다', await until(p, async () => !(await rectOf(p, '#sc-ach .ppr-rc')), 1500), ''); ck('오류 없음(쪽지)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('글 위', async () => {   // 전체화면 — 마지막 쪽에서, 저절로 걷힌다
    const p = await open(1500, 844); await say(p, 1, { text: tag('ann', '시작') }); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3, { sent: { gold: -5 } }); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    ck('첫 쪽에서는 아직', !(await rectOf(p, '.x-risu-ppr-rc')), ''); await p.evaluate(async () => { vnMem().at.get(vnFs.n).done = true; await vnTurn(1); }); ck('마지막 쪽에서 뜬다', await until(p, async () => !!(await rectOf(p, '.x-risu-ppr-rc'))), ''); await p.waitForTimeout(3300); await shot(p, '글 위');
    const rc = await rectOf(p, '.x-risu-ppr-rc'); ck('글 위 — 화면 안에', inside(rc, 1500, 844), J(rc)); ck('누르지 않아도 저절로 걷힌다', await until(p, async () => !(await rectOf(p, '.x-risu-ppr-rc')), 7000), ''); await p.evaluate(() => { T.paint(); T.sync(); }); await p.waitForTimeout(600); ck('다시 그려져도 또 안 뜬다', !(await rectOf(p, '.x-risu-ppr-rc')), '');
    await say(p, 5); await p.evaluate(() => T.sync()); await p.waitForTimeout(400); ck('다음 글에는 없다', !(await p.evaluate(() => document.querySelectorAll('[class*="ppr-"]').length)), ''); ck('오류 없음(글 위)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('채팅 안 — 줄 서기', async () => {   // v1.65.0 — 전체화면이 아니면 문지기(어댑터)가 없다. 한꺼번에 걸린 것은 CSS가 차례를 세운다
    const bot = { ...BOT, papers: { on: true, maker: '정제소', items: [{ id: 'note', look: 'memo', when: 'gold < 0', title: '쪽지' }, { id: 'crate', look: 'box', when: 'gold < 0', title: '송장', icon: '🥛' }] } };
    const p = await open(700, 800, bot), look = () => p.evaluate(() => [['쪽지', 'ppr-memo'], ['상자', 'ppr-kb'], ['업적', 'acv-A']].filter(([, c]) => [...document.querySelectorAll(`.x-risu-${c}`)].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); })).map(([n]) => n).join());   // 다 걷힌 것은 투명하게 남는다 — 눈에 보이는 것만 센다
    await say(p, 1, { text: tag('ann', '시작') }); await say(p, 3, { text: tag('ann', '하나'), sent: { gold: -5, debt: 0 } });
    const order = []; for (const t = Date.now(); Date.now() - t < 12500;) { const k = await look(); if (order.at(-1) !== k) order.push(k); await p.waitForTimeout(110); }
    ck('채팅 안 — 한꺼번에 걸려도 하나씩: 쪽지, 상자, 업적', order.filter(Boolean).slice(0, 3).join(' > ') === '쪽지 > 상자 > 업적', J(order)); ck('오류 없음(채팅 안)', !p.errs.length, J(p.errs)); await p.close();
  });

  await Promise.all(jobs); await b.close();
})().then(() => {
  const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
  console.log(`test-papers-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
