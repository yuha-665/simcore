const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.62.0 🎆 라이브 후원 연출 — 어댑터의 진짜 조각을 진짜 크롬에서. 전체화면에서는 소리 다음에 그림, 한 번만, 누르면 건너뛰기. 메시지 안에서는 스크롤이 켠다. 끝내면 영수증.
// 틀과 가짜 리수는 test-stream-ui.js의 것을 빌린다. 규칙은 test-castfx.js가 본다. 그림으로 보려면: node 테스트/test-castfx-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const PAGE2 = PAGE.replace('const humanCond =', 'const aimView = async () => {}, inView = () => true, sameChat = () => true; const humanCond =');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const BOT = {
  simcore: '0.1', meta: { name: '연출 시험' },
  vars: [{ id: 'live_on', label: '방송', type: 'bool', init: false }, { id: 'fund', label: '모은 돈', type: 'int', init: 40, min: 0, max: 99999 }],
  actions: [{ id: 'end', label: '⏹ 방송 끝내기', instant: true, mode: 'oneshot', when: 'live_on', effects: [{ set: 'live_on', expr: 'false' }] }],
  assets: { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea', 'cat', 'dan'] }, { id: 'emo', values: ['smile', 'sad'] }] }] },
  party: { label: '태블릿', icon: '📟', nav: 'apps', led: true, home: { bar: ['낮'], right: '{fund}' }, tabs: [{ id: 'cast', label: '방송', icon: '📡', panel: 'stream' }] },
  vn: { on: true, layout: 'right', read: 'click', names: { ann: '앤', bea: '비', cat: '캣', dan: '댄' } },
  stream: { on: true, when: 'live_on', title: '저녁 방송', host: '앤', topic: '질문 받아요', viewers: '128', guide: '반말', actions: ['end'], gift: { chance: 0, table: [{ amount: 100 }], unit: 'cr', effects: [{ set: 'fund', expr: 'fund + 400' }] },
    fx: { tiers: [50, 200, 500], open: false, faces: ['ann', 'bea', 'cat', 'dan'].map((who) => ({ who, x: 50, y: 20 })), goal: { label: '새 오븐', have: 'fund', need: '1000', unit: 'cr' } } },
};
const tag = (w, t) => `<img="${w}.smile">\n\n"${t}"`, TEXT = [tag('ann', '하나'), tag('bea', '둘'), tag('ann', '셋'), tag('bea', '넷')].join('\n\n');
const LINES = [{ who: 'ㅇㅇ', text: '왔다' }, { who: '배달', text: '저녁 뭐임' }, { who: '농부', text: '힘내요', gift: true }, { who: 'ㅇㅇ', text: '오오' }, { who: '배달', text: 'ㅋㅋ' }, { who: '물방아', text: '좋다' }, { who: '심심', text: '굿' }, { who: '야근', text: '퇴근' }];

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot = BOT, vars = {}) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패|후원 연출:|영수증:/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s, v]) => T.boot(s, v), [bot, { live_on: true, ...vars }]);
    await p.evaluate(() => {   // 무엇이 언제 켜졌나 — 소리와 재생 표를 받아 적는다
      window.LOG = []; const at = () => Math.round(performance.now());
      new MutationObserver((l) => { for (const m of l) { const e = m.target, c = typeof e.className === 'string' ? e.className : ''; if (m.type === 'childList' && /cfx-snd/.test(c)) for (const a of m.addedNodes) if (a.tagName === 'AUDIO') LOG.push(['소리', at(), a.src.length]); if (m.type === 'attributes' && /cfx-w /.test(c + ' ')) { const k = /cfx-k-(\w+)/.exec(c)[1], was = m.oldValue || ''; if (/sim-cast-play/.test(c) && !/sim-cast-play/.test(was)) LOG.push([k, at()]); if (/sim-cast-was/.test(c) && !/sim-cast-was/.test(was)) LOG.push([`${k} 끝`, at()]); } } })
        .observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    });
    return p;
  };
  /** 앞 응답 하나 뒤에, 이 금액이 온 응답을 그린다 */
  const give = (p, n, a, text = TEXT) => p.evaluate(async ([n, a, t, l]) => { if (n === 1 || !session.current.stream?.live) { const s = engine.sendPhase(schema, session.current, { rng: () => 0.5 }); session.current = engine.outputPhase(schema, s.state, {}, {}, { rng: () => 0.5, stream: [{ who: '가', text: '시작' }] }).state; } session.current.stream.next = a; await T.turn(n, t, a ? l : l.map(({ gift, ...x }) => x)); }, [n, a, text, LINES]);
  const rectOf = (p, c) => p.evaluate((q) => { const e = [...document.querySelectorAll(`.x-risu-${q}`)].filter((x) => x.getBoundingClientRect().width > 0).at(-1); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, c);
  const hit = async (p, c) => { const r = await rectOf(p, c); if (!r) throw new Error('안 보임: ' + c); return p.evaluate(([x, y]) => T.click(x, y), [r.x + r.w / 2, r.y + r.h / 2]); };
  const next = (p) => p.evaluate(async () => { const a = vnMem().at.get(vnFs.n); a.done = true; await vnTurn(1); }), page = (p) => p.evaluate(() => vnMem().at.get(vnFs.n).i), log = (p) => p.evaluate(() => LOG.map((x) => x[0])), show = (p) => p.evaluate(() => vnFs.show?.k ?? null);
  const until = async (p, f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await p.waitForTimeout(60); } return false; };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  job('눌러 읽기', async () => {   // 전체화면 · 눌러 읽기
    const p = await open(1500, 844); await give(p, 1, 0, tag('ann', '시작')); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(400);
    await give(p, 3, 60); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    ck('그 줄을 읽기 전에는 안 나온다', !(await log(p)).length && await show(p) === null, J(await log(p)));
    await next(p); ck('후원 줄이 있는 쪽을 넘기면 나온다', await until(p, async () => (await log(p)).includes('m')), J(await p.evaluate(() => LOG)));
    const L = await p.evaluate(() => LOG); ck('소리가 먼저, 그림이 바로 뒤', L[0][0] === '소리' && L[1][0] === 'm' && L[1][1] - L[0][1] >= 30 && L[1][1] - L[0][1] < 400 && L[0][2] > 5000, J(L));
    await p.waitForTimeout(500); await shot(p, '중간후원'); const card = await rectOf(p, 'cfx-card'), low = await rectOf(p, 'sim-cast-low'), stage = await rectOf(p, 'sim-vn-stage');
    ck('카드는 방송 화면 안, 이름 띠 바로 위', card && card.x >= stage.x && card.r < stage.r && card.b <= low.y + 2 && low.y - card.b < 60, J([card, low]));
    await next(p); ck('작은 연출 중에는 그대로 다음 쪽으로 넘어간다', await page(p) === 2, String(await page(p)));
    await p.evaluate(() => vnTurn(-1)); await p.evaluate(() => vnTurn(-1)); await p.waitForTimeout(100); await next(p); await p.waitForTimeout(500);
    ck('되짚었다 다시 와도 한 번뿐', (await log(p)).filter((x) => x === 'm').length === 1, J(await log(p)));
    await until(p, async () => (await log(p)).includes('m 끝'), 7000); ck('끝나면 걷는다', (await log(p)).includes('m 끝') && !(await rectOf(p, 'cfx-card')) && await show(p) === null, J(await log(p)));
    await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(400);
    ck('다시 그려져도 또 안 나온다', (await log(p)).filter((x) => x === 'm').length === 1 && !(await rectOf(p, 'cfx-card')), J(await log(p)));
    const pin = await rectOf(p, 'cfx-pin'), chat = await rectOf(p, 'sim-cast-list'); ck('이름이 채팅 위에 걸려 있다 — 채팅을 안 덮는다', pin && pin.w > 60 && pin.b <= chat.y + 2, J([pin, chat]));
    ck('목표 막대가 오른 만큼 찼다', await p.evaluate(() => { const e = [...document.querySelectorAll('.x-risu-cfx-goal .x-risu-nw')].at(-1); return e.style.width === '44%' && [...document.querySelectorAll('.x-risu-gw .x-risu-b')].at(-1).offsetWidth > 0; }), '');
    ck('오류 없음(눌러 읽기)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('대박과 달성', async () => {   // 대박 → 누르면 건너뛰기 → 같은 쪽의 달성이 이어서
    const p = await open(1500, 844, BOT, { fund: 700 }); await give(p, 1, 0, tag('ann', '시작')); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300);
    await give(p, 3, 600, tag('ann', '한 쪽짜리 답')); await p.evaluate(() => T.sync());
    ck('한 쪽짜리 답 — 대박부터', await until(p, async () => await show(p) === 'x' && (await log(p)).includes('x')), J(await log(p)));
    await p.waitForTimeout(1500); await shot(p, '대박'); const cover = await rectOf(p, 'cfx-x'), stage = await rectOf(p, 'sim-vn-stage');
    ck('방송 화면을 꽉 덮는다', cover && Math.abs(cover.w - stage.w) < 20 && Math.abs(cover.h - stage.h) < 20, J([cover, stage]));
    ck('달성은 아직 — 겹치지 않는다', !(await log(p)).includes('film'), J(await log(p)));
    await hit(p, 'sim-vn-box'); await p.waitForTimeout(80);
    ck('누르면 연출부터 끝난다', (await log(p)).includes('x 끝') && !(await rectOf(p, 'cfx-x')) && await p.evaluate(() => !document.querySelector('.x-risu-cfx-snd').innerHTML || LOG.at(-1)[0] !== 'x 끝'), J(await log(p)));
    ck('이어서 엔딩이 나온다', await until(p, async () => (await log(p)).includes('film')), J(await log(p)));
    await p.waitForTimeout(600); await p.evaluate(() => T.paint()); await p.evaluate(() => T.sync()); await p.waitForTimeout(150); ck('나오는 도중에 글이 다시 그려져도 끊기지 않는다', await show(p) === 'film' && !!(await rectOf(p, 'cfx-ed')), J(await log(p)));
    await p.waitForTimeout(2300); await shot(p, '엔딩'); ck('엔딩의 제목이 보인다', await p.evaluate(() => { const h = document.querySelector('.x-risu-cfx-ed .x-risu-tl'); return h && h.offsetWidth > 100 && h.textContent.replace(/\u00a0/g, ' ') === '새 오븐'; }), '');
    await hit(p, 'sim-vn-box'); await p.waitForTimeout(100); ck('엔딩도 한 번 누르면 끝난다', await show(p) === null && !(await rectOf(p, 'cfx-ed')), J(await log(p)));
    ck('오류 없음(대박)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('스크롤 읽기', async () => {   // 전체화면 · 스크롤, 소리 끔
    const S = JSON.parse(J(BOT)); S.vn.read = 'scroll'; const p = await open(1500, 844, S); await give(p, 1, 0, tag('ann', '시작')); await p.evaluate(() => vnFsOn()); await p.evaluate(() => { vnFs.mute = true; });
    await give(p, 3, 60, [TEXT, ...Array.from({ length: 12 }, (_, i) => `서술 ${i} `.repeat(30))].join('\n\n')); await p.evaluate(() => T.sync()); await p.waitForTimeout(500);
    ck('스크롤 — 내리기 전에는 안 나온다', !(await log(p)).length, J(await log(p)));
    await p.evaluate(() => { const b = [...document.querySelectorAll('.x-risu-sim-vn-box')].at(-1); b.scrollTop = b.scrollHeight * 0.45; });
    ck('그 줄이 뜨는 데까지 내리면 나온다', await until(p, async () => (await log(p)).includes('m')), J(await log(p)));
    ck('소리를 끄면 소리 없이', !(await log(p)).includes('소리'), J(await log(p)));
    ck('오류 없음(스크롤)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('메시지 안', async () => {   // 전체화면 없이 — CSS만으로
    const p = await open(900, 900); await give(p, 1, 60, [TEXT, ...Array.from({ length: 12 }, (_, i) => `서술 ${i} `.repeat(30))].join('\n\n')); await p.waitForTimeout(300);
    const card = () => p.evaluate(() => { const e = document.querySelector('.x-risu-cfx-card'); return e ? [e.offsetWidth, e.getAnimations()[0]?.currentTime ?? null] : null; });
    const a = await card(); await p.evaluate(() => { const b = document.querySelector('.x-risu-sim-vn-box'); b.scrollTop = b.scrollHeight * 0.45; }); await p.waitForTimeout(500); const c = await card(); await shot(p, '메시지안');
    ck('메시지 안 — 스크롤이 그 줄을 켜면 처음부터 재생된다', a[0] === 0 && c[0] > 200 && c[1] > 100 && c[1] < 1500, J([a, c]));
    await p.waitForTimeout(300); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(900);
    ck('읽다가 전체화면으로 — 벌써 본 연출은 또 안 나온다', !(await log(p)).includes('m') || await p.evaluate(() => vnMem().at.get(1).i) === 0, J(await log(p)));
    ck('오류 없음(메시지 안)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('영수증', async () => {
    const p = await open(1500, 844); await give(p, 1, 0, tag('ann', '시작')); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(300); await give(p, 3, 600); await p.evaluate(() => T.sync()); await p.waitForTimeout(200);
    await p.evaluate(() => onActionButton('end')); ck('끝내기를 누르면 그 화면에 영수증이 나온다', await until(p, async () => !!(await rectOf(p, 'cfx-end'))), J(p.errs));
    await p.waitForTimeout(3500); await shot(p, '영수증');
    const r = await p.evaluate(() => { const e = document.querySelector('.x-risu-cfx-bill'); return { t: e.textContent, imgs: e.querySelectorAll('img').length, st: getComputedStyle(e.querySelector('.x-risu-st')).opacity, bill: vnFs.bill }; }), e = await rectOf(p, 'cfx-end'), stage = await rectOf(p, 'sim-vn-stage');
    ck('제목 · 후원 · 합계 · 목표 · 도장이 적혀 있고 사람이 서 있다', ['저녁 방송', '농부', '600cr', '목표 · 새 오븐', '44%', '대성황!'].every((x) => r.t.includes(x)) && r.imgs === 1 && r.st === '1' && r.bill === 3, J(r)); ck('방송 화면 자리에', Math.abs(e.w - stage.w) < 20 && Math.abs(e.h - stage.h) < 20, J([e, stage]));
    ck('[닫기]로 닫는다', await hit(p, 'sim-hitvn-bill') === 'bill' && !(await rectOf(p, 'cfx-end')) && await p.evaluate(() => vnFs.bill) === null, '');
    await p.evaluate(() => openGamePanel('party', 'cast')); await p.waitForTimeout(400); await shot(p, '태블릿 영수증');
    const T2 = await p.evaluate(() => { const e = document.querySelector('#sc-game .cfx-end'), r = e?.getBoundingClientRect(), c = e?.querySelector('.rc').getBoundingClientRect(); return e && { t: e.textContent.includes('대성황!'), w: r.width, h: r.height, in: c.left >= r.left && c.right <= r.right }; });
    ck('태블릿 방송 앱에 지난 방송의 영수증이 남는다', T2 && T2.t && T2.w > 300 && T2.h > 300 && T2.in, J(T2));
    ck('오류 없음(영수증)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('메시지 안 영수증', async () => {
    const p = await open(390, 780); await give(p, 1, 0); await p.waitForTimeout(300); await p.evaluate(() => onActionButton('end'));
    ck('메시지 안에서 끝내도 나온다 — 조용한 밤', await until(p, async () => !!(await rectOf(p, 'cfx-end'))) && /오붓한 밤/.test(await p.evaluate(() => document.querySelector('.x-risu-cfx-bill').textContent)), J(p.errs));
    await p.waitForTimeout(3400); await shot(p, '좁은 영수증'); const [e, c] = [await rectOf(p, 'cfx-end'), await rectOf(p, 'rc')]; ck('좁은 창에서도 종이가 화면 안이다', c.x >= e.x - 1 && c.r <= e.r + 1, J([e, c]));
    ck('오류 없음(좁은 영수증)', !p.errs.length, J(p.errs)); await p.close();
  });

  job('채팅 모양', async () => {
    for (const chat of ['caption', 'glass', 'slant']) {
      const S = JSON.parse(J(BOT)); S.stream.fx.chat = chat; const p = await open(1500, 844, S); await give(p, 1, 60, tag('ann', '하나')); await p.waitForTimeout(900); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(1500); await shot(p, `채팅-${chat}`);
      const L = await p.evaluate(() => { const l = document.querySelector('.x-risu-sim-cast-list').getBoundingClientRect(), tx = [...document.querySelectorAll('.x-risu-sim-cast-tx')].map((e) => { const r = e.getBoundingClientRect(), a = e.querySelector('.x-risu-cfx-av'), v = a && a.offsetWidth ? a.getBoundingClientRect() : null; return { cut: Math.max(0, l.top - r.top) / r.height, op: +getComputedStyle(e).opacity, gap: v ? v.left - Math.max(r.left, l.left) : 9, order: r.top }; }); return { tx, up: tx.every((t, i) => !i || t.order > tx[i - 1].order) }; });
      ck(`${chat} — 위로 넘친 줄은 반만 남지 않는다 · 구슬이 안 잘린다 · 새 줄이 아래`, L.tx.length === 9 && L.up && L.tx.every((t) => t.cut < 0.25 || t.op < 0.3) && L.tx.every((t) => t.gap >= 2) && L.tx.at(-1).op === 1, J(L)); ck(`오류 없음(${chat})`, !p.errs.length, J(p.errs)); await p.close();
    }
  });

  await Promise.all(jobs); await b.close();
})().catch((e) => ck('크롬 시험', false, e.stack || e.message)).finally(() => {
  for (const [ok, n, x] of R) if (!ok) console.log('✗', n, x ? `→ ${String(x).slice(0, 900)}` : '');
  console.log(`test-castfx-ui: ${R.filter((r) => r[0]).length} passed, ${R.filter((r) => !r[0]).length} failed`);
  process.exit(R.every((r) => r[0]) ? 0 : 1);
});
