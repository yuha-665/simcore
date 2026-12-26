const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.65.0 📅 달력 — 어댑터의 진짜 조각과 진짜 바이오로이드 스키마를 진짜 크롬에서. 달 · 한 해 · 날 고르기 · 약속 적고 지우기 · 내 생일 · 좁은 화면 · 태블릿이 아닌 봇 · 아침의 일력.
// 틀은 test-stream-ui.js의 것을 빌린다. 규칙은 test-days.js와 tycoon-vars.js가 본다. 그림으로 보려면: node 테스트/test-days-ui.js <폴더>
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(__P('test-stream-ui.js'), 'utf8'), head = base.slice(0, base.indexOf('\n(async () => {'));
const { PAGE, HTML, findPlaywright, launch } = new Function('require', '__dirname', 'process', `${head}\nreturn { PAGE, HTML, findPlaywright, launch };`)(require, __dirname, process);
const ad = fs.readFileSync(__P('../adapter/risu-plugin.js'), 'utf8'), seg = (a, b) => { const i = ad.indexOf(a), j = ad.indexOf(b, i); if (i < 0 || j < 0) throw new Error('어댑터에 없음: ' + a); return ad.slice(i, j); };
const one = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('틀이 바뀜: ' + a); return s.replace(a, () => b); };
let PAGE2 = one(PAGE, 'calBody = () => null, ', '');
PAGE2 = one(PAGE2, 'const humanCond =', "const aimView = async () => {}, inView = () => true, sameChat = () => true; let gameCalMode = 'month', gameCalDraft = ''; const humanCond =");
PAGE2 = one(PAGE2, '  function renderGamePanel() {', `  ${seg('  /** 새 달력 (v1.65.0)', '\n    const view = calendarMod.monthView(')}\n    throw new Error('옛 달력'); }\n  ${seg('  async function onPlanAdd(', '  async function commitPanelChanges(')}\n  const currentListOf = (id) => session.current.vars[id] ?? [];\n  function renderGamePanel() { if (gameKind === 'calendar') { renderCalendarPanel(document.getElementById('sc-game')); return; }`);
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), out = process.argv[2];
const read = (f) => JSON.parse(fs.readFileSync(__P('..', f), 'utf8')), BIO = read('바이오로이드/바이오로이드-스키마.json'), SAVE = read('바이오로이드/점검세이브/17-달력-대목.json').current.vars, EVE = read('바이오로이드/점검세이브/18-명절-앞날.json').current.vars;
// 그림은 안 부른다 — 달력과 일력만 본다
const PLAIN = { simcore: '0.1', meta: { name: '학교' }, vars: [{ id: 'my', label: '생일', type: 'text', init: '' }], time: { start: '2026-05-01 08:00', expose: ['date', 'weekday', 'month', 'dom', 'elapsed'] },
  calendar: { label: '학사 일정', icon: '🗓️', note: '한 해의 일정', marks: [{ id: 'fest', label: '축제', icon: '🎪', kind: 'festival', month: 5, weekday: '금', nth: 2, note: '운동장에서' }, { id: 'my', label: '내 생일', icon: '🎉', kind: 'birthday', on: 'my' }], picks: [{ var: 'my', label: '내 생일', icon: '🎂' }] } };

(async () => {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  const open = async (w, h, bot, vars, kind = 'party', tab = 'cal') => {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => { if (/오류|실패/.test(m.text())) p.errs.push(m.text()); });
    await p.setContent(HTML); await p.addScriptTag({ content: PAGE2 }); await p.evaluate(([s, v]) => T.boot(s, v), [bot, vars]);
    await p.evaluate(([k, t]) => { gameKind = k; gameOpenTab = t; gameVisible = true; const g = document.getElementById('sc-game'); g.style.display = ''; renderGamePanel(); }, [kind, tab]); await p.waitForTimeout(350); return p;
  };
  const shot = async (p, n) => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.waitForTimeout(250); await p.screenshot({ path: path.join(out, `${n}.png`) }); } };
  const text = (p, q) => p.evaluate((x) => (document.querySelector(x)?.textContent || '').replace(/\s+/g, ' ').trim(), q), vars = (p, k) => p.evaluate((x) => session.current.vars[x], k);
  const over = (p) => p.evaluate(() => { const v = document.querySelector('.sct-view') || document.querySelector('.scg-card'); return [v.scrollWidth - v.clientWidth, [...document.querySelectorAll('.scy-yi,.scy-rb,.scy-b')].filter((e) => e.offsetWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent).slice(0, 5)]; });
  const jobs = [], job = (name, f) => jobs.push(f().catch((e) => ck(name, false, e.stack || e.message)));

  job('넓은 태블릿', async () => {
    const fit = await (async () => { const q = await open(1500, 844, BIO, SAVE), r = await q.evaluate(() => { const v = document.querySelector('.sct-view'), g = document.querySelector('.scy-go').getBoundingClientRect(), d = [...document.querySelectorAll('.scy-d')].at(-1).getBoundingClientRect(), b = v.getBoundingClientRect().bottom; return [Math.round(b - g.bottom), Math.round(b - d.bottom)]; }); await q.close(); return r; })(); ck('1500×844에서 마지막 주와 [적기]까지 한 화면에', fit[0] >= 0 && fit[1] >= 0, J(fit));
    const p = await open(1500, 844, BIO, SAVE), sum = await p.evaluate(() => ({ days: document.querySelectorAll('.scy-d').length, holi: document.querySelectorAll('.scy-is-holiday').length, fest: document.querySelectorAll('.scy-is-festival').length, band: document.querySelectorAll('.scy-rb').length, today: document.querySelector('.scy-today .scy-n').textContent, canvas: document.querySelectorAll('.scy canvas').length }));
    await shot(p, '달'); ck('9월 — 서른 칸, 휴일 셋(침묵 · 온달절 이틀), 축제 하나, 대목은 그 일요일 한 칸, 오늘 9일', sum.days === 30 && sum.holi === 3 && sum.fest === 1 && sum.band === 1 && sum.today.startsWith('9'), J(sum));
    ck('도트 글자가 켜진다', sum.canvas > 0, J(sum)); ck('가로로 안 넘치고 잘린 글이 없다', J(await over(p)) === '[0,[]]', J(await over(p)));
    await p.click('[data-scy-day="15"]'); const d = await text(p, '.scy-sd'); await shot(p, '수확제'); ck('날을 누르면 설명 — 종류 · 며칠 뒤 · 달라지는 것', /축제/.test(d) && /6일 뒤/.test(d) && /다녀오면 모두 기분/.test(d), d);
    await p.click('[data-scy-day="9"]'); const lead = await text(p, '.scy-sd'); await shot(p, '대목'); ck('대목 칸을 누르면 무엇을 하는 날인지', /수확제 대목 — 이날까지 내는 납품 주문/.test(lead) && /보너스 두 배/.test(lead), lead);
    await p.click('[data-scy-day="3"]'); ck('휴일 설명에 수당이 지금 값으로', /유급 휴일 — 한 사람에 \d+cr/.test(await text(p, '.scy-sd')), await text(p, '.scy-sd'));
    await p.click('[data-scy-day="20"]'); await p.fill('.scy-in', '온천 가기'); await p.keyboard.press('Enter'); await p.waitForTimeout(250);
    const plan = await vars(p, 'plans'); ck('약속을 적으면 그 칸에 뜬다', plan.length === 1 && /^온천 가기 @\d+$/.test(plan[0]) && /온천 가기/.test(await text(p, '[data-scy-day="20"]')) && (await p.inputValue('.scy-in')) === '', J(plan));
    await p.click('[data-scy-del]'); await p.waitForTimeout(200); ck('✕로 지운다', (await vars(p, 'plans')).length === 0, '');
    await p.click('[data-scy-day="25"]'); await p.click('[data-scy-pick]'); await p.waitForTimeout(200); await shot(p, '내생일');
    ck('내 생일로 정하면 해마다 그날', (await vars(p, 'my_birth')) === '09-25' && /내 생일/.test(await text(p, '[data-scy-day="25"]')) && /지우기/.test(await text(p, '[data-scy-pick]')), await vars(p, 'my_birth'));
    await p.click('[data-scy-pick]'); await p.waitForTimeout(150); ck('다시 누르면 지운다', (await vars(p, 'my_birth')) === '', '');
    await p.click('[data-scy-mode="year"]'); await p.waitForTimeout(250); await shot(p, '한해'); const y = await p.evaluate(() => [...document.querySelectorAll('.scy-ym')].map((e) => e.textContent.replace(/\s+/g, ' ').trim())), all = y.join(' ');
    ck('한 해 — 4월부터 열두 달, 태어난 날도', y.length === 12 && y[0].includes('파종제') && y[0].includes('2187년') && y[9].includes('고리설 3일') && y[9].includes('2188년') && /탄생/.test(all) && /100일/.test(all), all.slice(0, 300)); ck('한 해도 안 넘친다', J(await over(p)) === '[0,[]]', J(await over(p)));
    await p.click('.scy-ym:nth-child(9)'); await p.waitForTimeout(200); ck('달을 누르면 그 달의 첫 특별한 날로', /12월 24일/.test(await p.evaluate(() => document.querySelector('.scy-sd b')?.getAttribute('aria-label') || document.querySelector('.scy-sel')?.getAttribute('aria-label') || '')), '');
    await p.click('[data-scy-now]'); ck('오늘로 돌아온다', (await p.evaluate(() => document.querySelector('.scy-today.scy-sel') != null)), '');
    ck('휴일 특근 단추 — 걸고 풀기', /특근 걸기/.test(await text(p, '.sct-view')), ''); await p.evaluate(() => [...document.querySelectorAll('button')].find((e) => /특근 걸기/.test(e.textContent)).click()); await p.waitForTimeout(250); ck('누르면 걸린다', (await vars(p, 'over')) === true && /특근 풀기/.test(await text(p, '.sct-view')), '');
    ck('홈 — 앱 밑글에 다음 날', await p.evaluate(() => { gameOpenTab = null; renderGamePanel(); return /온달절 4일 뒤/.test(document.querySelector('#sc-game').textContent); }), ''); await shot(p, '홈');
    ck('오류 없음(넓은)', !p.errs.length, J(p.errs)); await p.close();
  });
  job('좁은 화면', async () => {
    const p = await open(390, 844, BIO, SAVE); await shot(p, '좁은-달'); ck('좁은 화면 — 가로로 안 넘친다', (await over(p))[0] === 0, J(await over(p)));
    const c = await p.evaluate(() => { const r = document.querySelector('[data-scy-day="15"]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }); ck('칸이 손가락에 닿을 만하다', c[0] >= 42 && c[1] >= 60, J(c));
    await p.click('[data-scy-mode="year"]'); await shot(p, '좁은-한해'); ck('좁은 한 해도', (await over(p))[0] === 0, J(await over(p))); ck('오류 없음(좁은)', !p.errs.length, J(p.errs)); await p.close();
  });
  job('태블릿이 아닌 봇', async () => {
    const p = await open(900, 800, PLAIN, {}, 'calendar'); await shot(p, '패널'); ck('달력 단추의 패널에도 새 달력', /학사 일정/.test(await text(p, '.scg-title')) && (await p.evaluate(() => document.querySelectorAll('.scy-d').length)) === 31 && /축제/.test(await text(p, '[data-scy-day="8"]')), '');
    await p.click('[data-scy-day="9"]'); await p.click('[data-scy-pick]'); await p.waitForTimeout(150); ck('태블릿 없이도 생일을 정한다', (await vars(p, 'my')) === '05-09', await vars(p, 'my')); ck('오류 없음(패널)', !p.errs.length, J(p.errs)); await p.close();
  });
  job('아침의 일력', async () => {
    const p = await open(1500, 844, BIO, EVE); await p.evaluate(() => { document.getElementById('sc-game').style.display = 'none'; gameVisible = false; Risuai.getCharacter = async () => ({ additionalAssets: [], globalLore: [] }); window.LOG = []; new MutationObserver((l) => { for (const m of l) for (const a of m.addedNodes) if (a.tagName === 'AUDIO') LOG.push(a.src.length); }).observe(document.body, { subtree: true, childList: true }); });
    const morning = async (n, nights) => p.evaluate(async ([n, k]) => { for (let i = 0; i < k; i++) { session.current = engine.sendPhase(schema, engine.toggleAction(schema, session.current, 'sleep').state, { rng: () => 0.5 }).state; delete session.current.meta.firedThisSend; if (i < k - 1) session.current = engine.outputPhase(schema, session.current, {}, {}, { rng: () => 0.5 }).state; } session.current = engine.outputPhase(schema, session.current, {}, {}, { rng: () => 0.5 }).state; histStates.set(n, JSON.parse(JSON.stringify(session.current))); lastOutIndex = n; T.put(n, '아침이 밝았다.\n\n정제소 마당에 볕이 들었다.'); achBirth(n); await T.paint(); return (session.current.papers?.now || []).map((x) => x.id); }, [n, nights]);
    const got = await morning(1, 1); await p.evaluate(() => vnFsOn()); await p.waitForTimeout(200); await p.evaluate(() => T.sync());
    const seen = async (q) => p.evaluate((x) => { const e = document.querySelector(x); return !!e && e.getBoundingClientRect().width > 0; }, q); let up = false; for (let i = 0; i < 40 && !up; i++) { up = await seen('.x-risu-ppr-pad'); if (!up) await p.waitForTimeout(80); }
    await p.waitForTimeout(950); await shot(p, '일력-뜯김'); await p.waitForTimeout(1500); await shot(p, '일력-온달절');
    const box = await p.evaluate(() => { const r = document.querySelector('.x-risu-ppr-pad')?.getBoundingClientRect(); return r && [Math.round(r.left + r.width / 2), Math.round(r.top), Math.round(r.bottom)]; });
    ck('명절 아침 — 일력이 화면 가운데에 뜬다', got[0] === 'morning' && up && box && Math.abs(box[0] - 750) < 5 && box[1] > 0 && box[2] < 844, J([got, up, box])); ck('소리가 난다', (await p.evaluate(() => LOG.some((x) => x > 5000))), '');
    let gone = false; for (let i = 0; i < 60 && !gone; i++) { gone = !(await seen('.x-risu-ppr-pad')); if (!gone) await p.waitForTimeout(100); } ck('저절로 걷힌다', gone, '');
    for (let i = 0; i < 90 && await p.evaluate(() => !!vnFs?.show); i++) await p.waitForTimeout(100);   // 이어 나온 업적까지 다 끝난 뒤에 — 앞 글의 것이 나오는 동안 다음 글의 것은 기다린다
    const g2 = await morning(3, 1); ck('연휴 둘째 날에는 안 나온다', !g2.length, J(g2)); const g3 = await morning(5, 1); await p.evaluate(() => T.sync()); await p.waitForTimeout(2900); await shot(p, '일력-수확제'); ck('이어지는 수확제에는 나온다 — 등불도', g3[0] === 'morning' && await seen('.x-risu-ppr-lamps i'), J(g3));
    ck('오류 없음(일력)', !p.errs.length, J(p.errs)); await p.close();
  });
  await Promise.all(jobs); await b.close();
})().then(() => { for (const [ok, n, x] of R) console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : ' → ' + String(x).slice(0, 700)}`); const f = R.filter((r) => !r[0]).length; console.log(`test-days-ui: ${R.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); });
