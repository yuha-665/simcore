const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.67.0 💞 관계 단계 — 어댑터의 진짜 조각을 진짜 크롬에서. 태블릿 앱 · 누르면 걸리고 다시 누르면 풀린다 · 턴 중에는 막힌다 · 카드는 글의 마지막 쪽에서 한 번 · 태블릿이 없는 봇 · 좁은 화면.
// 틀은 test-stream-ui.js의 것을 빌린다. 규칙은 test-bond.js가 본다. 그림으로 보려면: node 테스트/test-bond-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true, attachPortrait = (img, n) => { img.src = fig(n.split(".")[0]); img.style.display = ""; }, syncControls = async () => {}; const humanCond =').replace("else if (gameKind === 'ach') renderAchPanel(root);", "else if (gameKind === 'ach') renderAchPanel(root); else if (gameKind === 'bond') renderBondPanel(root);");
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const WHO = [['ann', '앤', 100, 0], ['bea', '비', 45, 2], ['cat', '캣', 100, 3], ['dan', '이름이 아주 긴 사람 하나', 7, 4]];
const BOT = {
  simcore: '0.1', meta: { name: '관계 시험' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, ...WHO.flatMap(([id, n, v, b]) => [{ id: `${id}_l`, label: n, type: 'int', init: v, min: 0, max: 100 }, { id: `${id}_b`, label: `${n} 단계`, type: 'int', init: b, min: 0, max: 4 }])],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: WHO.map((x) => x[0]) }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], todo: [{ when: 'bond_ready != ""', text: '{bond_ready}', tab: 'ties' }] }, tabs: [{ id: 'ties', label: '인연', icon: '💞', panel: 'bonds' }] },
  vn: { on: true, layout: 'right', read: 'click', names: { ann: '앤' } },
  bonds: { on: true, label: '인연', stages: [{ name: '낯섦', note: '일로 만난 사이' }, { name: '친숙', note: '농담하고 먼저 말을 건다', opens: '먼저 오는 톡이 늘어난다' }, { name: '친애', note: '챙겨 주고 응석도 부린다' }, { name: '연모', note: '둘만 있으면 달라진다' }, { name: '상애', note: '서로 마음을 안다' }], people: WHO.map(([id, name]) => ({ id, name, value: `${id}_l`, stage: `${id}_b`, img: `${id}.smile.1`, x: 50, y: 22 })) },
};
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, TEXT = [tag('ann', '하나'), tag('bea', '둘')].join('\n\n');

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot = BOT) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s]) => T.boot(s, {}), [bot]);
    await p.evaluate(() => { window.PLAYED = []; HTMLMediaElement.prototype.play = function () { PLAYED.push(this.src.length); return Promise.resolve(); }; });
    return p;
  };
  const say = (p, n, text = TEXT) => p.evaluate(async ([n, t]) => { const x = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); window.PROMPT = x.promptBlock; session.current = engine.outputPhase(schema, x.state, {}, {}, { rng: () => 0.5 }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; T.put(n, t); achBirth(n); T.paint(); }, [n, text]);
  const rectOf = (p, q, all = false) => p.evaluate(([q, all]) => { const l = [...document.querySelectorAll(q)].filter((x) => x.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }); return all ? l : l.at(-1) || null; }, [q, all]);
  const until = async (p, f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(60); } return false; };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const inside = (r, w, h) => r && r.x >= -1 && r.y >= -1 && r.r <= w + 1 && r.b <= h + 1;
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));
  const press = (p, id) => p.evaluate((id) => document.querySelector(`#sc-game [data-bnd-ask="${id}"]`).click(), id), asked = (p) => p.evaluate(() => session.current.vars.bond_ask);

  for (const [w, h, name] of [[1500, 844, '넓은'], [390, 800, '좁은']]) job(`앱 ${name}`, async () => {
    const p = await open(w, h); await say(p, 1, tag('ann', '시작')); await p.evaluate(() => openGamePanel('party', 'ties')); await until(p, async () => (await rectOf(p, '#sc-game .bnd-face img', true)).length === 4); await shot(p, `앱 ${name}`);
    const cards = await rectOf(p, '#sc-game .bnd-p', true), go = await rectOf(p, '#sc-game .bnd-go', true), li = await rectOf(p, '#sc-game .bnd-tr li', true), wide = await p.evaluate(() => [...document.querySelectorAll('#sc-game .bnd-p, #sc-game .bnd-tr li, #sc-game .bnd-h')].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    ck(`${name} 화면 — 네 사람, 찬 두 사람만 단추, 옆으로 안 넘친다`, cards.length === 4 && go.length === 2 && li.length === 20 && cards.every((r) => r.x >= 0 && r.r <= w) && !wide, J([cards.length, go.length, li.length, wide]));
    ck(`${name} 화면 — 단추는 누르기 좋은 크기`, go.every((r) => r.h >= 44), J(go));
    const face = await p.evaluate(() => [...document.querySelectorAll('#sc-game .bnd-face')].map((c) => { const r = c.getBoundingClientRect(), i = c.querySelector('img').getBoundingClientRect(); return [(i.left + i.width / 2 - r.left) / r.width, (i.top + i.height * 0.22 - r.top) / r.height]; })); ck(`${name} 화면 — 눈 자리가 동그라미 가운데에`, face.every(([x, y]) => Math.abs(x - 0.5) < 0.05 && Math.abs(y - 0.44) < 0.05), J(face));
    await press(p, 'ann'); ck(`${name} 화면 — 누르면 걸리고 저장된다`, await until(p, async () => (await asked(p)) === '앤') && await p.evaluate(() => T.peek().saved > 0) && /다음 입력에 시작/.test(await p.evaluate(() => document.querySelector('[data-bnd="ann"]').textContent)), await asked(p)); await shot(p, `걸림 ${name}`);
    await press(p, 'cat'); ck(`${name} 화면 — 다른 사람을 누르면 그 사람으로`, await until(p, async () => (await asked(p)) === '캣'), ''); await press(p, 'cat'); ck(`${name} 화면 — 다시 누르면 풀린다`, await until(p, async () => (await asked(p)) === ''), '');
    await p.evaluate(() => T.set('turnBusy', true)); await press(p, 'ann'); await p.waitForTimeout(150); ck(`${name} 화면 — 턴 중에는 막힌다`, (await asked(p)) === '' && /바쁨/.test(await p.evaluate(() => document.getElementById('sc-game').textContent)), ''); ck(`${name} 화면 — 오류 없음`, !p.errs.length, J(p.errs)); await p.close();
  });

  job('카드', async () => {
    const p = await open(1500, 844); await say(p, 1, tag('ann', '시작')); await p.evaluate(() => openGamePanel('party', 'ties')); await until(p, async () => !!(await rectOf(p, '#sc-game .bnd-go'))); await press(p, 'ann'); await until(p, async () => (await asked(p)) === '앤'); await p.evaluate(() => closeGamePanel());
    await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await say(p, 3); ck('다음 답이 그 사람의 장면이다', await p.evaluate(() => PROMPT.includes('[둘만의 장면]') && session.current.vars.ann_b === 1 && session.current.vars.ann_l === 0), ''); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    ck('카드 — 첫 쪽에서는 아직', !(await rectOf(p, '.x-risu-ppr-bf')), ''); await p.evaluate(async () => { vnMem().at.get(vnFs.n).done = true; await vnTurn(1); }); ck('카드 — 마지막 쪽에서 뜬다', await until(p, async () => !!(await rectOf(p, '.x-risu-ppr-bf'))), ''); ck('카드 — 소리가 난다', await until(p, () => p.evaluate(() => [...document.querySelectorAll('.x-risu-cfx-snd audio')].some((a) => a.src.length > 100000)), 1500), ''); await p.waitForTimeout(2200); await shot(p, '카드');
    const all = await Promise.all(['.x-risu-ppr-bf', '.x-risu-ppr-bw', '.x-risu-ppr-bo'].map((q) => rectOf(p, q))); ck('카드 — 얼굴 · 단계 · 열린 것이 화면 안에 차례로', all.every((r) => inside(r, 1500, 844)) && all[0].b <= all[1].y + 2 && all[1].b <= all[2].y + 2, J(all));
    ck('카드 — 저절로 걷힌다', await until(p, async () => !(await rectOf(p, '.x-risu-ppr-bf')), 7000), ''); await p.evaluate(() => { T.paint(); T.sync(); }); await p.waitForTimeout(500); ck('카드 — 다시 그려져도 또 안 뜬다', !(await rectOf(p, '.x-risu-ppr-bf')), ''); await say(p, 5); await p.waitForTimeout(400); ck('다음 글에는 없다', !(await rectOf(p, '.x-risu-ppr-bf')), ''); ck('오류 없음(카드)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('태블릿이 아닌 봇', async () => {
    const bot = { ...BOT }; delete bot.party; const p = await open(700, 800, bot); await say(p, 1, tag('ann', '시작')); ck('단추가 따로 선다', await p.evaluate(() => utilButtonSpecs().some((s) => s.kind === 'bond' && s.label === '인연')), ''); await p.evaluate(() => openGamePanel('bond')); await until(p, async () => (await rectOf(p, '#sc-game .bnd-p', true)).length === 4); await press(p, 'ann'); ck('패널에서도 걸린다', await until(p, async () => (await asked(p)) === '앤') && /둘만의 장면이 시작돼요/.test(await p.evaluate(() => document.getElementById('sc-game').textContent)), ''); await shot(p, '패널'); ck('오류 없음(패널)', !p.errs.length, J(p.errs)); await p.close();
  });

  await Promise.all(jobs); await b.close();
})().then(() => {
  const bad = R.filter((x) => !x[0]); for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ` → ${String(x).slice(0, 700)}`}`);
  console.log(`test-bond-ui: ${R.length - bad.length} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
}).catch((e) => { console.error(e); process.exit(1); });
