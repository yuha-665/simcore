// 2026-12 점검 — 편집기에서 나온 것들. 하나마다 유저가 누르는 순서 그대로 눌러 보고, 화면이 아니라 편집기가 들고 있는 스키마를 본다.
//   ① 코어 — node로 바로   ② 크롬 — 편집기만 빈 쪽에 띄우고 진짜 마우스 · 손가락 · 자판으로 누른다
const fs = require('fs'), path = require('path'), R = (...p) => path.resolve(__dirname, '..', ...p);
const J = JSON.stringify, cp = (x) => JSON.parse(J(x));
let pass = 0, fail = 0;
const ck = (name, ok, x = '') => { if (ok) pass++; else { fail++; console.log(`FAIL ${name}${x === '' ? '' : ` → ${String(x).slice(0, 600)}`}`); } };
const only = process.argv.slice(2);   // 묶음 이름의 일부 — 고치는 동안 하나만 돌릴 때

const V = (id, x = {}) => ({ id, label: id, type: 'int', init: 1, min: 0, max: 9999, ...x });
const S = (vars, x = {}) => ({ simcore: '0.1', meta: { name: '봇' }, vars, derived: [], directives: [], rules: { onTurn: [], events: [] }, actions: [], updater: { allow: [] },
  promptState: { template: vars.map((v) => `${v.id} {${v.id}}`).join(' ') }, statusUI: { mode: 'auto', groups: [{ label: '상태', items: vars.map((v) => ({ var: v.id })) }] }, ...x });

// ══ ① 코어 ══
// ── 칸에 적은 글 읽기 ── 1,000이 0이 되고, 조각 하나를 못 읽으면 표가 말없이 지워졌다
{
  const T = require(R('core/typed.js')), f = (n, ...a) => { try { return J(T[n](...a)); } catch (e) { if (!(e instanceof T.Unread)) return '던짐 ' + e.message; return /‘(.*?)’/.exec(e.message)[1] + '?'; } };
  const see = (n, list) => { const bad = list.filter(([x, want]) => f(n, x) !== want).map(([x]) => `${J(x)} → ${f(n, x)}`); ck(`★ 읽기 — ${n}`, !bad.length, bad.join(' · ')); };
  see('readNum', [['', 'null'], [undefined, 'null'], ['1,000', '1000'], ['1,234,567원', '1234567'], ['100G', '100'], [' 7일 ', '7'], ['−5', '-5'], ['0.5', '0.5'], ['1e3', '1000'], ['abc', 'abc?'], ['1만', '1만?'], ['3억', '3억?'], ['2k', '2k?'], ['12,34', '12,34?'], ['1~5', '1~5?']]);
  see('readRate', [['30%', '0.3'], ['0.3', '0.3'], ['2.5 %', '0.025'], ['', 'null'], ['반반', '반반?']]);
  see('readCalc', [['1,000', '1000'], ['4명', '4'], ['gold + 100', '"gold + 100"'], ['(skill+1)*10', '"(skill+1)*10"'], ['30%', '"30%"'], ['2k', '"2k"'], ['', 'null']]);
  see('readRange', [['2~14일', '[2,14]'], ['5', '[5,5]'], ['7-3', '[3,7]'], ['1,000~2,000', '[1000,2000]'], ['', 'null'], ['이틀', '이틀?']]);
  see('readBands', [['일반 1~60, 레어 60~3,000', '{"일반":[1,60],"레어":[60,3000]}'], ['일반 0.5~3G,레어 3-9G', '{"일반":[0.5,3],"레어":[3,9]}'], ['', 'null'], ['일반 1~60, 레어 비쌈', '레어 비쌈?']]);
  see('readUnits', [['골드=10,000, 코퍼=1', '[{"label":"골드","ratio":10000},{"label":"코퍼","ratio":1}]'], ['골드 100', '골드 100?'], ['', 'null']]);
  see('readNums', [['100, 500, 1,000', '[100,500,1000]'], ['60,400', '[60,400]'], ['1,000', '[1000]'], ['', 'null'], ['100, 많이', '많이?']]);
  see('readSets', [['a = a + 1; b=2', '[{"set":"a","expr":"a + 1"},{"set":"b","expr":"2"}]'], ['a == 1', 'a == 1?'], ['', 'null']]);
}

// ══ ② 크롬 ══
function findPlaywright() { for (const p of [process.env.SIMCORE_PLAYWRIGHT, 'playwright', R('../autoqa/node_modules/playwright')]) { if (!p) continue; try { return require(p); } catch { /* 다음 */ } } return null; }
async function launch(pw) {
  try { return await pw.chromium.launch(); } catch { /* 받아 둔 다른 판 */ }
  const root = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const d of (fs.existsSync(root) ? fs.readdirSync(root) : []).filter((x) => x.startsWith('chromium_headless_shell-')).sort().reverse()) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return pw.chromium.launch({ executablePath: exe });
  }
  return null;
}
const SRC = fs.readFileSync(R('simcore.plugin.js'), 'utf8'), CORE = SRC.slice(SRC.indexOf('const SimCore = (() => {'), SRC.indexOf('(async () => {'));

/** 편집기 하나를 세운다 — E = 편집기, draws = 다시 그린 횟수 */
function boot([schema, floor, prefs]) {
  window.draws = 0; window.seen = null;
  const opts = { floor, onChange: (s) => { window.seen = s; }, onRequestFloor: (f) => E.setFloor(f), ...(window.OPTS ? window.OPTS() : {}) };
  if (prefs) opts.uiPrefs = { load: () => new Promise((r) => { window.prefsNow = () => r(prefs); }), save: async () => {} };
  window.E = SimCore.require('editor').createSchemaEditor(document.getElementById('ed'), schema, opts);
  const root = document.querySelector('.sce');
  new MutationObserver((l) => { for (const m of l) if (m.target === root && m.removedNodes.length > 0 && !m.addedNodes.length) window.draws++; }).observe(root, { childList: true });
}

async function browserPart() {
  const pw = findPlaywright(), b = pw && await launch(pw);
  if (!b) { console.log('(플레이라이트가 없어 크롬 시험은 건너뜀)'); return; }
  try { await parts(b); } finally { await b.close(); }   // 시험이 어디서 넘어져도 크롬은 닫는다
}
async function parts(b) {
  const errors = [], jobs = [];
  async function open(schema, { tab, floor = 'deep', size = [1100, 900], touch = false, frame = false, clock = false, prefs = null, before = null } = {}) {
    const ctx = await b.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: touch, isMobile: touch }), page = await ctx.newPage();
    if (clock) await page.clock.install();
    page.setDefaultTimeout(5000); page.errs = []; page.on('pageerror', (e) => { page.errs.push(e.message); errors.push(e.message); });
    const body = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"><div id="ed"></div></body></html>';
    let f = page;
    if (frame) {   // 리수처럼 칸(iframe) 안에 — 칸 밖에서 손을 떼 볼 수 있다
      await page.setContent('<!DOCTYPE html><body style="margin:0"><iframe id="f" sandbox="allow-scripts" style="display:block;border:0;width:900px;height:640px"></iframe><button id="out" style="margin:40px">밖 단추</button></body>');
      await page.evaluate((x) => new Promise((r) => { const el = document.getElementById('f'); el.onload = r; el.srcdoc = x; }), body); f = page.frames().find((x) => x !== page.mainFrame());
    } else await page.setContent(body);
    await f.addScriptTag({ content: CORE }); if (before) await f.evaluate(before);
    await f.evaluate(boot, [schema, floor, prefs]);
    const T = { page, f, at: (sel, o) => f.locator(sel, o), nap: (ms = 60) => page.waitForTimeout(ms), close: () => ctx.close(),
      S: () => f.evaluate(() => E.getSchema()), on: () => f.evaluate(() => document.querySelector('.sce-tab.on')?.textContent), draws: () => f.evaluate(() => { const n = draws; draws = 0; return n; }),
      tab: async (t) => { await f.locator('.sce-tab', { hasText: new RegExp(`^${t}$`) }).click(); },
      tap: (l) => (touch ? l.tap() : l.click({ delay: 40 })), card: (i) => f.locator('.sce-variable-card').nth(i), btn: (t, box = f) => box.locator('button', { hasText: t }),
      /** 접이를 다 편다 — 펼 때 안을 채우는 접이가 있어 몇 번 돈다 */
      unfold: () => f.evaluate(async () => { for (let i = 0; i < 4; i++) { for (const d of document.querySelectorAll('.sce-deep-body details:not([open])')) d.open = true; await new Promise((r) => setTimeout(r, 25)); } }),
      /** 칸의 글을 진짜 자판으로 바꾼다 — 굳히지는 않는다 */
      type: async (l, text) => { await l.click(); await page.keyboard.press('Control+A'); await page.keyboard.type(text); },
      focus: () => f.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? { tag: a.tagName, text: (a.textContent || '').trim().slice(0, 12), value: a.value ?? null, caret: a.selectionStart ?? null, box: a.closest('[data-sce-validation-path]')?.dataset.sceValidationPath ?? null } : null; }) };
    if (tab) await T.tab(tab);
    await T.nap(30); await T.draws();
    return T;
  }
  const part = (name, fn) => { if (!only.length || only.some((x) => name.includes(x))) jobs.push(async () => { const t0 = Date.now(); try { await fn(); } catch (e) { ck(`${name} — 끝까지 돈다`, false, e.message.split('\n').slice(0, 14).join(' ')); } if (only.length) console.log(`  (${name} ${Date.now() - t0}ms)`); }); };

  // ── 첫 클릭 ── 칸을 고치고 곧바로 단추를 누르면, 고친 것이 굳으며 편집기가 다시 그려져 누르던 단추가 사라졌다. 13탭 모두에서 첫 클릭이 헛나갔다
  const three = () => S([V('gold'), V('hp'), V('mp'), V('day')]);
  part('첫 클릭 — 마우스', async () => {
    const T = await open(three()), name = (i) => T.card(i).locator('.sce-variable-title-field input');
    await T.type(name(1), '체력'); await T.tap(T.btn('접기', T.card(1))); await T.nap();
    ck('★ 이름을 고치고 [접기] 한 번 — 접힌다', await T.card(1).evaluate((c) => c.classList.contains('is-collapsed')) && (await T.S()).vars[1].label === '체력', J((await T.S()).vars[1]));
    ck('한 번만 다시 그린다 (고침 + 접기)', await T.draws() <= 2);
    await T.type(name(0), '골드'); await T.tap(T.at('.sce-tab', { hasText: /^액션$/ })); await T.nap();
    ck('★ 이름을 고치고 다른 탭 한 번 — 옮겨 가고 이름도 남는다', await T.on() === '액션' && (await T.S()).vars[0].label === '골드', J([await T.on(), (await T.S()).vars[0].label]));
    await T.tab('변수'); await T.type(name(0), '금'); await T.tap(name(2)); await T.nap(); const at = await T.focus();
    ck('★ 이름을 고치고 다른 칸 한 번 — 그 칸에 초점이 간다', at?.tag === 'INPUT' && at.value === 'mp' && at.box === '$.vars[2]', J(at));
    await T.page.keyboard.press('End'); await T.page.keyboard.type('!'); await T.tap(T.card(3).locator('.sce-variable-ai-allow input').first()); await T.nap(); const s = await T.S();
    ck('★ 이름을 고치고 체크칸 한 번 — 켜진다', s.vars[2].label === 'mp!' && J(s.updater.allow) === '[{"id":"day"}]', J([s.vars[2].label, s.updater.allow]));
    await T.close();
  });

  part('첫 클릭 — 손가락 · Tab', async () => {
    const T = await open(three(), { touch: true, size: [412, 860] }), name = (i, t = T) => t.card(i).locator('.sce-variable-title-field input');
    await T.tap(name(1)); await T.page.keyboard.type('가'); await T.tap(T.btn('접기', T.card(1))); await T.nap(400);
    ck('★ 손가락으로도 — 이름을 고치고 [접기] 한 번', await T.card(1).evaluate((c) => c.classList.contains('is-collapsed')) && /가/.test((await T.S()).vars[1].label), J((await T.S()).vars[1].label)); await T.close();
    const U = await open(three()); await U.type(name(0, U), '골드'); await U.page.keyboard.press('Tab'); await U.nap(); const a = await U.focus(); await U.page.keyboard.press('Tab'); await U.page.keyboard.press('Enter'); await U.nap();
    ck('★ Tab — 다음 것으로 간다. 한 번 더 Tab하고 Enter로 [접기]', a?.tag === 'BUTTON' && a.box === '$.vars[0]' && (await U.S()).vars[0].label === '골드' && await U.card(0).evaluate((c) => c.classList.contains('is-collapsed')), J(a)); await U.close();
  });

  // ── 미룬 그리기는 꼭 한 번 돈다 ──
  part('미룬 그리기 — 뗐다는 소식이 안 올 때', async () => {
    const T = await open(three(), { frame: true }), { page } = T, name = (i) => T.card(i).locator('.sce-variable-title-field input'), head = () => T.at('.sce-variable-section-head .sce-tag').first();
    const hold = async (text) => { await T.type(name(1), text); const q = await T.btn('접기', T.card(1)).boundingBox(); await page.mouse.move(q.x + 5, q.y + 5); await page.mouse.down(); await T.nap(40); const n = await T.draws(); return n; };
    const open1 = async () => !(await T.card(1).evaluate((c) => c.classList.contains('is-collapsed'))) && (await T.S()).vars[1].label;
    let n = await hold('하나'); await page.mouse.move(950, 300, { steps: 4 }); await page.mouse.up(); await T.nap(700); let m = await T.draws();
    ck('★ 누른 채 칸(iframe) 밖에서 떼면 — 한 번 그리고, 단추는 안 눌린다', n === 0 && m === 1 && await open1() === '하나', J([n, m, await open1()]));
    n = await hold('둘'); await T.f.evaluate(() => window.dispatchEvent(new Event('blur'))); await T.nap(250); m = await T.draws(); await page.mouse.up(); await T.nap();
    ck('★ 누른 채 창이 초점을 잃으면 — 한 번 그린다', n === 0 && m === 1 && (await T.S()).vars[1].label === '둘', J([n, m]));
    n = await hold('셋'); await T.f.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))); await T.nap(250); m = await T.draws(); await page.mouse.up(); await T.nap();
    ck('★ 누르다 취소되면(손가락으로 넘기기) — 한 번 그린다', n === 0 && m === 1, J([n, m]));
    await T.type(name(1), '넷'); const o = await page.locator('#out').boundingBox(); await page.mouse.click(o.x + 5, o.y + 5); await T.nap(250); m = await T.draws();
    ck('칸 밖의 단추를 눌러도 — 쓰던 글이 남고 한 번 그린다', m === 1 && (await T.S()).vars[1].label === '넷', J([m, (await T.S()).vars[1].label])); await T.close();
    // 끝내 아무 소식도 없을 때 — 시계를 빨리 돌려 본다
    const U = await open(three(), { clock: true, prefs: {} }); await U.f.evaluate(() => { document.querySelector('.sce-variable-card button').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); prefsNow(); }); await U.nap(30); n = await U.draws();
    await U.page.clock.runFor(4000); const k = await U.draws(); await U.page.clock.runFor(3000); m = await U.draws(); await U.page.clock.runFor(9000);
    ck('★ 뗐다는 소식이 끝내 없어도 — 잠시 뒤 한 번 그린다', n === 0 && k === 0 && m === 1 && await U.draws() === 0, J([n, k, m])); await U.close();
    // 화면이 바쁘면 앞 누름을 푸는 타이머가 다음 누름 뒤에 온다 — 그 누름까지 풀면 안 된다
    const W = await open(three(), { prefs: {} }), go = (...t) => W.f.evaluate((l) => { const el = document.querySelector('.sce-variable-card button'); for (const x of l) el.dispatchEvent(new PointerEvent(x, { bubbles: true, cancelable: true })); }, t);
    await go('pointerdown', 'pointerup', 'pointerdown'); await W.f.evaluate(() => prefsNow()); await W.nap(200); n = await W.draws(); await go('pointerup'); await W.nap(); ck('★ 앞 누름의 뒷정리가 늦게 와도 지금 누름은 지킨다', n === 0 && await W.draws() === 1, n); await W.close();
  });

  // ── 한글 조합 ── 치는 도중에 다시 그리면 글자가 깨지거나 칸이 사라졌다
  part('한글 조합', async () => {
    const T = await open(three(), { prefs: {} }), name = (i) => T.card(i).locator('.sce-variable-title-field input'), cdp = await T.page.context().newCDPSession(T.page);
    const ime = (t) => cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }), done = (t) => cdp.send('Input.insertText', { text: t });
    await name(1).click(); await T.page.keyboard.press('End'); await ime('ㅎ'); await ime('하'); await T.f.evaluate(() => prefsNow()); await T.nap(200); const n = await T.draws();
    await ime('한'); await done('한'); await ime('ㄱ'); await ime('글'); await done('글'); await T.nap(200); const m = await T.draws(), v = await name(1).inputValue();
    ck('★ 조합하는 동안 · 다 칠 때까지는 다시 그리지 않는다', n === 0 && m === 0 && v === 'hp한글', J([n, m, v]));
    await ime('끝'); await T.tap(T.btn('접기', T.card(1))); await T.nap(); const s = await T.S();
    ck('★ 조합을 안 끝내고 [접기]를 눌러도 — 글이 남고 접힌다. 밀린 그리기도 돈다', s.vars[1].label === 'hp한글끝' && await T.card(1).evaluate((c) => c.classList.contains('is-collapsed')) && await T.draws() >= 1, J(s.vars[1].label)); await T.close();
  });

  // ── 다시 그려도 남는 것 ── 초점과 커서 · 펴 둔 접이 · 스크롤 (고칠 때마다 다 사라졌다)
  part('초점 · 접이 · 스크롤', async () => {
    const T = await open(S(Array.from({ length: 24 }, (_, i) => V('v' + i)), { derived: [{ id: 'sum', expr: 'v20 + v21' }] }), { prefs: {} }), { page } = T, card = T.card(20), name = card.locator('.sce-variable-title-field input'), top = () => T.f.evaluate(() => document.scrollingElement.scrollTop);
    await card.locator('.sce-variable-reference-note summary').click(); await T.type(name, '스물'); const y = await top(); await page.keyboard.press('Enter'); await T.nap(); let a = await T.focus();
    ck('★ 고치고 Enter — 그 칸에 그대로 있다. 스크롤도 그대로', a?.value === '스물' && a.caret === 2 && a.box === '$.vars[20]' && y > 500 && Math.abs(await top() - y) < 2 && await T.draws() === 1, J([a, y, await top()]));
    ck('★ 펴 둔 [N곳에서 참조 중]이 안 닫힌다', await card.locator('.sce-variable-reference-note').evaluate((d) => d.open) && await T.at('.sce-variable-reference-note[open]').count() === 1);
    await page.keyboard.press('ArrowLeft'); await T.f.evaluate(() => prefsNow()); await T.nap(200); a = await T.focus(); ck('딴 일로 다시 그려도 커서가 그 자리에', a?.value === '스물' && a.caret === 1 && await T.draws() === 1, J(a));
    // 맨 아래까지 내려간 채로 — 편 접이의 높이만큼 위로 튀지 않는다
    const memo = T.at('.sce-variable-card').last().locator('input[placeholder^="round("]'); await T.f.evaluate(() => scrollTo(0, 1e6)); const z = await top(); await T.type(memo, 'v20 + v21 + 1'); await page.keyboard.press('Enter'); await T.nap(); ck('맨 아래에서 고쳐도 화면이 안 튄다', Math.abs(await top() - z) < 40 && z > 1000, J([z, await top()]));
    // 접는 단추는 누르면 글이 [펼치기]로 바뀐다 — 자판으로 다시 누를 수 있게 초점이 남는다
    await T.btn('접기', T.card(3)).focus(); const shut = () => T.card(3).evaluate((c) => c.classList.contains('is-collapsed')); await page.keyboard.press('Enter'); await T.nap(); const s1 = await shut(); await page.keyboard.press('Enter'); await T.nap(); ck('[접기]를 자판으로 두 번 — 접혔다 펴진다', s1 && !(await shut()));
    await T.f.evaluate((s) => E.setSchema(s), S([V('gold')], { map: { zones: [{ label: '구역', x: 10, y: 10, w: 20, h: 20 }] } })); await T.tab('지도'); await T.at('.sce-map-row input[type=number]').first().click(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await T.nap(30); const up = (await T.S()).map.zones[0].x; ck('★ 숫자 칸에서 ↑ 두 번 — 둘 다 먹는다 (첫 번에 칸이 초점을 잃었다)', up === 12, up);
    await page.keyboard.type('e'); await page.keyboard.press('Tab'); await T.nap(30); ck('숫자 칸에 수가 안 되는 글 — 지우지 않고 말한다', (await T.S()).map.zones[0].x === 12 && /숫자로 적어 주세요/.test(await T.at('.sce-unread').textContent()), (await T.S()).map.zones[0].x); await T.close();
  });

  // ── 끌기 손잡이 ── 손잡이는 초점을 안 옮겨서, 쓰던 이름이 굳지 않은 채 다시 그려져 사라졌다
  part('끌기 손잡이', async () => {
    const T = await open(three()), { page } = T; await T.type(T.card(0).locator('.sce-variable-title-field input'), '골드'); const h = await T.card(0).locator('.sce-variable-drag-handle').boundingBox(), to = await T.card(2).boundingBox();
    await page.mouse.move(h.x + 5, h.y + 5); await page.mouse.down(); await page.mouse.move(h.x + 30, h.y + 60, { steps: 3 }); await page.mouse.move(to.x + 60, to.y + to.height - 12, { steps: 5 }); await page.mouse.up(); await T.nap(80); const s = await T.S();
    ck('★ 이름을 쓰다 곧바로 끌어 옮겨도 — 쓴 이름이 남고 옮겨진다', J(s.vars.map((v) => v.label)) === '["hp","mp","골드","day"]', J(s.vars.map((v) => v.label))); await T.close();
  });

  // ── 미루는 동안 누른 단추는 옛 화면의 번호를 물고 있다 ── 고친 것 때문에 줄의 차례나 수가 달라지면 엉뚱한 줄을 지우면 안 된다
  part('첫 클릭 — 차례가 바뀌는 고침', async () => {
    const bot = () => S([V('gold', { group: '돈' }), V('hp'), V('mp'), V('day')], { promptState: { template: '' }, statusUI: { mode: 'auto', groups: [] } }), ids = async (T) => (await T.S()).vars.map((v) => v.id).join();
    const T = await open(bot()), box = (id) => T.f.locator('.sce-variable-card', { has: T.f.locator(`.sce-variable-grid input[placeholder^="영문"]`) }).filter({ has: T.f.locator(`[data-t="${id}"]`) });
    const tagAll = () => T.f.evaluate(() => { for (const c of document.querySelectorAll('.sce-variable-card')) { const i = c.querySelector('.sce-variable-grid input'); if (i) c.dataset.t = i.value; } }); const card = (id) => T.f.locator(`.sce-variable-card[data-t="${id}"]`);
    const group = (id) => card(id).locator('input[placeholder^="예: 경제"]'), del = (id) => card(id).locator('button[title="삭제"]');
    await tagAll(); await T.type(group('day'), '돈'); await T.tap(del('hp')); await T.nap(); let s = await T.S();
    ck('★ 묶음을 옮기고(카드가 위로 간다) 다른 카드의 ✕ 한 번 — 그 카드만 지워진다', await ids(T) === 'gold,mp,day' && s.vars[2].group === '돈', J(s.vars.map((v) => [v.id, v.group])));
    await tagAll(); await T.type(card('mp').locator('.sce-variable-grid input').first(), 'mana'); await T.tap(del('mp')); await T.nap(); ck('★ 이름표(id)를 바꾸고 그 카드의 ✕ 한 번 — 바꾼 그 카드가 지워진다', await ids(T) === 'gold,day', await ids(T));
    await T.type(T.at('.sce-var-group-name').first(), ' '); await tagAll(); await T.tap(del('gold')); await T.nap(); ck('★ 묶음 이름을 비우고(묶음이 풀린다) 그 안의 ✕ 한 번', await ids(T) === 'day' && !(await T.S()).vars[0].group, J((await T.S()).vars)); await T.close();
    // 고친 것이 그 줄을 없애는 자리 — 명령 이름을 비우면 카드가 사라지고 다음 카드가 그 자리에 온다
    const cmd = (id, c) => V(id, { cmd: c }), U = await open(S([cmd('gold', '돈'), cmd('hp', '체력'), cmd('mp', '마나')]), { tab: '명령' }), cards = () => U.at('.sce-command-card');
    await U.type(cards().nth(0).locator('input'), ' '); await U.tap(U.btn('삭제', cards().nth(0))); await U.nap(); s = await U.S();
    ck('★ 명령 이름을 비우고 그 카드의 [삭제] — 다음 카드가 대신 지워지지 않는다', J(s.vars.map((v) => v.cmd ?? null)) === '[null,"체력","마나"]', J(s.vars.map((v) => v.cmd ?? null)));
    await U.type(cards().nth(0).locator('input'), '피'); await U.tap(U.btn('삭제', cards().nth(1))); await U.nap(); s = await U.S(); ck('명령 이름을 고치고 다음 카드의 [삭제]', J(s.vars.map((v) => v.cmd ?? null)) === '[null,"피",null]', J(s.vars.map((v) => v.cmd ?? null))); await U.close();
  });

  // ── 느린 탭 ── 바이오로이드 [액션]은 칸 하나 고칠 때마다 5초 — 화면의 95%가 아무도 안 펼친 변수 목록이었고, 접힌 카드도 본문을 다 만들었다
  const wide = (x) => S(Array.from({ length: 90 }, (_, i) => V('v' + i, { label: '변수 ' + i })), { actions: Array.from({ length: 30 }, (_, i) => ({ id: 'a' + i, label: '액션 ' + i, effects: Array.from({ length: 5 }, (_, j) => ({ set: i === 0 && j === 1 ? '지워진것' : 'v' + (i + j), expr: 'v0 + 1' })) })), ...x });
  part('느린 탭 — 목록과 접힌 카드', async () => {
    const T = await open(wide(), { tab: '액션', prefs: {} }), sel = (i) => T.at('.sce-action-card').nth(0).locator('.sce-action-effects select').nth(i), look = (l) => l.evaluate((x) => ({ n: x.options.length, v: x.value, at: x.selectedIndex, w: x.offsetWidth, open: x.matches(':open') }));
    const all = await T.f.evaluate(() => [document.querySelectorAll('.sce-action-effects select').length, document.querySelectorAll('.sce-action-effects option').length]); ck('★ 안 만진 목록은 채우지 않는다', all[0] === 150 && all[1] < 400, J(all));
    const a0 = await look(sel(0)); await sel(0).click(); const a1 = await look(sel(0)); ck('★ 누르면 다 채워진 채로 펼쳐진다 — 폭도 값도 그대로', a0.v === 'v0' && a1.n === 90 && a1.v === 'v0' && a1.w === a0.w && a1.open, J([a0, a1]));
    await T.f.evaluate(() => prefsNow()); await T.nap(250); const a2 = await look(sel(0)), d = await T.draws(); await T.page.keyboard.press('ArrowDown'); await T.page.keyboard.press('ArrowDown'); await T.page.keyboard.press('Enter'); await T.nap(80);
    ck('★ 펼친 채로는 다시 그리지 않고, 고르면 들어간다', a2.open && a2.n === 90 && d === 0 && (await T.S()).actions[0].effects[0].set === 'v2', J([a2, d, (await T.S()).actions[0].effects[0]]));
    const g = await look(sel(1)); await sel(1).focus(); const g1 = await look(sel(1)); ck('★ 목록에 없는 값(지워진 변수)은 전처럼 빈 칸 — 딴 변수로 보이지 않는다', g.at === -1 && g1.at === -1 && g1.n === 90 && (await T.S()).actions[0].effects[1].set === '지워진것', J([g, g1]));
    // 자판으로 — 앞 칸에서 Tab으로 들어와 아래 화살표
    await T.btn('접기', T.at('.sce-action-card').nth(1)).focus(); const target = T.at('.sce-action-card').nth(1).locator('.sce-action-effects select').first(); await target.focus(); await T.page.keyboard.press('ArrowDown'); await T.page.keyboard.press('Enter'); await T.nap(80); ck('★ 자판으로 들어와 아래 화살표를 눌러도 다음 것으로', (await T.S()).actions[1].effects[0].set === 'v2', J((await T.S()).actions[1].effects[0]));
    // 식을 고치고 곧바로 목록을 펼쳐 고르기 — 둘 다 남는다
    await T.type(T.at('.sce-action-card').nth(2).locator('.sce-action-effects input').first(), 'v0 + 7'); await T.at('.sce-action-card').nth(2).locator('.sce-action-effects select').nth(1).click(); await T.nap(150); await T.page.keyboard.press('ArrowDown'); await T.page.keyboard.press('Enter'); await T.nap(80); const e = (await T.S()).actions[2].effects;
    ck('★ 식을 고치고 곧바로 다른 목록에서 골라도 — 둘 다 들어간다', e[0].expr === 'v0 + 7' && e[1].set === 'v4', J(e.slice(0, 2)));
    // 접힌 카드
    await T.f.evaluate(() => { const c = document.createElement.bind(document); window.made = 0; document.createElement = (...x) => { window.made++; return c(...x); }; }); await T.btn('모두 접기').first().click(); await T.f.evaluate(() => { made = 0; }); await T.btn('펼치기', T.at('.sce-action-card').nth(3)).first().click(); const made = await T.f.evaluate(() => made);
    ck('★ [모두 접기] 뒤에는 편 카드의 본문만 만든다', await T.at('.sce-action-effects').count() === 1 && made < 1200, J([await T.at('.sce-action-effects').count(), made])); await T.close();
    const U = await open(wide({ derived: [{ id: 'sum', expr: 'v1 + 1' }] }), { prefs: { fold: { vars: { mode: 'closed', except: ['v3'] }, derived: { mode: 'closed', except: [] }, groups: [] } } }); await U.f.evaluate(() => prefsNow()); await U.nap(80); ck('접힌 변수 카드 · 파생 카드도 — 펴 둔 하나만 본문이 있다', await U.at('.sce-variable-card').count() === 91 && await U.at('.sce-variable-card-body').count() === 1 && await U.at('.sce-derived-grid').count() === 0, await U.at('.sce-variable-card-body').count()); await U.close();
  });

  // ── 수 · 범위 · 표 칸 ── 못 읽은 조각이 있으면 옛값을 그대로 두고, 적은 글을 칸에 둔 채 그 밑에 무엇을 못 읽었는지 말한다
  part('수 칸', async () => {
    const shop = { label: '상점', currency: 'gold', buyTo: 'bag', bands: { 일반: [1, 60] }, units: [{ label: '골드', ratio: 1 }], staples: [{ name: '물', price: 3 }] }, quest = { listVar: 'quests', days: [1, 30], accept: [{ set: 'gold', expr: 'gold - 1' }] };
    const L = (id) => ({ id, label: id, type: 'list', init: [] }), T = await open(S([V('gold'), V('hp'), L('bag'), L('quests')], { shop, questBoard: quest, pools: [{ id: 'p', items: ['아린', { name: '바크', weight: 2 }] }] })), vals = (i) => T.card(i).locator('.sce-variable-grid.values input');
    const put = async (l, text) => { await T.type(l, text); await l.evaluate((x) => x.blur()); await T.nap(30); }, note = () => T.f.evaluate(() => [...document.querySelectorAll('.sce-unread')].map((x) => x.textContent)), at = (ph) => T.at(`.sce-deep-body :is(input, textarea)[placeholder^="${ph}"]`).first();
    await put(vals(0).nth(0), '1,000'); await put(vals(0).nth(2), '10,000G'); let v = (await T.S()).vars[0]; ck('★ 시작값 1,000 · 최대 10,000G — 자릿수 쉼표와 단위를 받아 준다', v.init === 1000 && v.max === 10000 && !(await note()).length, J(v));
    await put(vals(0).nth(2), '많이'); v = (await T.S()).vars[0]; ck('★ 못 읽는 글 — 옛값이 그대로이고, 무엇을 못 읽었는지 말하고, 적은 글이 칸에 남는다', v.max === 10000 && /^‘많이’/.test((await note())[0]) && await vals(0).nth(2).inputValue() === '많이', J([v, await note()]));
    await put(vals(1).nth(0), '7'); ck('★ 딴 칸을 고쳐 다시 그려도 안내와 적은 글이 남는다', (await T.S()).vars[1].init === 7 && (await note()).length === 1 && await vals(0).nth(2).inputValue() === '많이', J(await note()));
    await put(vals(0).nth(2), '900'); ck('고쳐 적으면 들어가고 안내가 사라진다', (await T.S()).vars[0].max === 900 && !(await note()).length, J((await T.S()).vars[0]));
    await T.at('.sce-pools > summary').click(); await put(T.at('.sce-pool-items'), '아린\n바크 | 두배'); ck('★ 후보 풀 — 가중치를 못 읽으면 풀이 그대로다', J((await T.S()).pools[0].items) === '["아린",{"name":"바크","weight":2}]' && /두배/.test(await note()), J([(await T.S()).pools, await note()]));
    await T.tab('상점'); await put(at('일반 1~60'), '일반 1~60, 레어 60~3,000'); let s = (await T.S()).shop; ck('★ 가격 밴드 — 60~3,000도 읽는다', J(s.bands) === '{"일반":[1,60],"레어":[60,3000]}', J(s.bands));
    await put(at('일반 1~60'), '일반 1~60, 레어 비쌈'); await put(at('골드=10000'), '골드 100'); await put(at('한 줄에 하나'), '물 | | | 공짜'); await put(at('0.5'), '절반'); s = (await T.S()).shop; const told = (await note()).join(' ');
    ck('★ 밴드 · 단위 · 상시 재고 · 매입률 — 조각 하나를 못 읽었다고 표가 지워지지 않는다', J([s.bands.레어, s.units, s.staples, s.sellRate ?? null]) === '[[60,3000],[{"label":"골드","ratio":1}],[{"name":"물","price":3}],null]' && ['레어 비쌈', '골드 100', '공짜', '절반'].every((x) => told.includes(x)), J([s, told]));
    await T.tab('의뢰판'); await put(at('1~30'), '사흘'); await put(at('stamina = '), 'gold 5 빼기'); s = (await T.S()).questBoard; ck('★ 의뢰판 — 기한과 효과도', J([s.days, s.accept]) === '[[1,30],[{"set":"gold","expr":"gold - 1"}]]' && (await note()).length === 2, J([s, await note()])); await T.close();
  });

  // ── 여러 줄 글 ── 줄을 바꿔 적은 톡방 알림이 한 줄 칸에 담겨, 글자 하나만 고쳐도 줄이 다 붙었다
  part('여러 줄 칸', async () => {
    const T = await open(S([V('gold')], { party: { label: '태블릿', nav: 'apps', tabs: [{ id: 'talk', label: '톡', panel: 'messenger' }] }, messenger: { rooms: [{ id: 'r', label: '방', members: ['앤'], notice: true }], notices: [{ id: 'n', room: 'r', when: 'false', title: '알림', text: '첫 줄\n둘째 줄\n셋째 줄' }] }, actions: [{ id: 'a', label: '일', effects: [], inject: '한 줄\n두 줄' }] }), { tab: '메신저' });
    await T.unfold(); const cell = (k) => T.at(`[data-field="messenger.notice.${k}"] textarea`), N = async () => (await T.S()).messenger.notices[0]; await cell('text').scrollIntoViewIfNeeded();
    const tall = await Promise.all(['title', 'text'].map((k) => cell(k).evaluate((x) => x.offsetHeight))); ck('★ 여러 줄이면 여러 줄 칸, 한 줄이면 한 줄 높이', tall[0] <= 42 && tall[1] > 60, J(tall));
    await cell('text').click(); await T.page.keyboard.press('Control+End'); await T.page.keyboard.type('!'); await cell('text').evaluate((x) => x.blur()); await T.nap(30); ck('★ 톡방 알림 — 글자 하나를 더해도 줄이 그대로', (await N()).text === '첫 줄\n둘째 줄\n셋째 줄!', J((await N()).text));
    await T.type(cell('title'), '새 알림'); await T.page.keyboard.press('Enter'); await cell('title').evaluate((x) => x.blur()); await T.nap(30); ck('한 줄 칸에서 엔터를 쳐도 끝에 빈 줄이 안 붙는다', (await N()).title === '새 알림', J((await N()).title));
    await T.tab('액션'); const inj = T.at('.sce-action-inject textarea'); await inj.click(); await T.page.keyboard.press('Control+End'); await T.page.keyboard.type('.'); await inj.evaluate((x) => x.blur()); await T.nap(30); ck('★ 한 줄 칸이던 자리(액션 전달문)도 줄이 든 글이면 줄을 지킨다', (await T.S()).actions[0].inject === '한 줄\n두 줄.', J((await T.S()).actions[0].inject)); await T.close();
  });

  // ── AI의 이상한 답 ── 목록 자리에 이름표 묶음이 오면 화면이 통째로 비거나 「생성 중」에서 멈췄다. 되돌리기도 안 보였다
  const AI = () => { window.ASK = []; window.SAY = undefined; window.OPTS = () => ({ ai: { generate: (p) => new Promise((r) => { ASK.push(r); if (SAY !== undefined) r(SAY); }), getBotContext: async () => null } }); };
  const full = () => S([V('gold'), V('hp')], { actions: [{ id: 'work', label: '일', effects: [{ set: 'gold', expr: 'gold + 1' }] }], checks: [{ id: 'luck', label: '운', roll: 'rand(1, 20)', grades: [{ label: '성공' }] }] });
  const blank = (T) => T.f.evaluate(() => !document.querySelector('.sce').children.length), told = (T) => T.f.evaluate(() => document.querySelector('.sce').innerText);
  const asked = async (T, tab, ans) => { if (tab) await T.tab(tab); await T.f.evaluate((a) => { SAY = a; }, ans === undefined || typeof ans === 'string' ? ans : J(ans)); await T.f.evaluate(() => { const d = [...document.querySelectorAll('.sce-deep-body details')].find((x) => /AI로/.test(x.querySelector('summary')?.textContent || '')); if (d) d.open = true; }); await T.btn(/만들어 달라기$|^설정 생성$/).first().click(); await T.nap(50); };
  part('이상한 답', async () => {
    const T = await open(full(), { before: AI }), bad = []; const odd = [['판정', { checks: { luck: { label: '운' } } }], ['판정', { checks: [{ id: 'a', roll: '1', grades: { a: 1 } }] }], ['판정', { checks: [null] }], ['액션', { actions: { a: { label: '일' } } }], ['액션', { actions: [{ id: 'a', effects: 'x' }] }], ['액션', { actions: [null] }], ['변수', { vars: '금화' }], ['변수', { vars: [null] }],
      ['규칙·이벤트', { rules: { events: { a: 1 }, onTurn: 'x' } }], ['상태창', { groups: [{ label: '가', items: 'x' }] }], ['비밀', { secrets: { a: { label: '가' } } }], ['비밀', { secrets: [null] }], ['무대 뒤', { fronts: [{ id: 'a', stages: { a: 1 } }] }], ['편성표', { party: { tabs: { a: 1 } } }], ['편성표', { party: { tabs: [{ id: 'a', slots: 'x' }] } }], ['지도', { map: { places: { a: 1 }, zones: 'x' } }], ['의뢰판', { questBoard: { bands: 'x', days: 3 } }], ['상점', { shop: { staples: { a: 1 }, bands: { a: 1 } } }], ['새 시작', { presets: [{ label: '가', set: 'x' }] }], ['새 시작', { presets: { a: 1 } }]];
    for (const [tab, ans] of odd) {
      await T.f.evaluate((s) => E.setSchema(s), full()); const was = J(await T.S()); await asked(T, tab, ans); const say = await told(T), now = J(await T.S());
      if (await blank(T) || /생성 중이에요/.test(say) || (now !== was && !(await T.btn(/되돌리기/).count()))) bad.push(`${tab} ${J(ans)} → ${await blank(T) ? '빈 화면' : /생성 중이에요/.test(say) ? '멈춤' : '되돌릴 길 없음'}`);
    }
    ck(`★ 이상한 답 ${odd.length}가지 — 화면이 비지 않고, 멈추지 않고, 들어갔으면 되돌릴 수 있다`, !bad.length, bad.join(' · '));
    await T.f.evaluate((s) => E.setSchema(s), full()); await asked(T, '판정', { checks: { luck: { label: '운' } } }); ck('★ 못 그릴 모양이면 넣지 않고 까닭을 말한다', J((await T.S()).checks) === J(full().checks) && /넣지 않았어요/.test(await told(T)), (await told(T)).slice(0, 300)); await T.close();
  });
  part('그리다 멈춤', async () => {
    const boom = () => { const c = document.createElement.bind(document); window.BOOM = ''; document.createElement = (t) => { if (window.BOOM && t === window.BOOM) throw new Error('못 그림(시험)'); return c(t); }; };
    const T = await open(full(), { before: boom, tab: '액션' }); await T.f.evaluate(() => { BOOM = 'article'; }); const name = T.at('.sce-action-card input[placeholder="버튼 이름"]'); await T.type(name, '일하기'); await T.page.keyboard.press('Enter'); await T.nap(); const say = await told(T);
    ck('★ 그리다 멈추면 — 탭은 그대로 있고, 무슨 일인지와 [되돌리기] · [JSON 관리자로]가 있다', !(await blank(T)) && await T.at('.sce-tab').count() > 10 && /그리지 못했어요/.test(say) && await T.btn('되돌리기').count() === 1 && await T.btn('JSON 관리자로').count() === 1, say.slice(-400));
    await T.f.evaluate(() => { BOOM = ''; }); await T.btn('되돌리기').click(); await T.nap(); ck('★ [되돌리기] — 이 화면이 보이던 때로 돌아간다', (await T.S()).actions[0].label === '일' && await T.at('.sce-action-card').count() === 1, J((await T.S()).actions[0].label));
    await T.f.evaluate(() => { BOOM = 'article'; }); await T.tab('판정'); await T.btn('JSON 관리자로').click(); await T.nap(); ck('[JSON 관리자로] — 그 층은 그려진다', await T.at('#sce-json').count() === 1); await T.close();
    // 모양이 틀린 작업본을 실어도 — JSON 관리자는 늘 열린다
    const U = await open(full(), { floor: 'json' }), dead = []; for (const [k, x] of [['actions', { a: 1 }], ['checks', [null]], ['vars', [null]], ['vars', '글'], ['rules', { events: 'x', onTurn: { a: 1 } }], ['statusUI', { groups: [{ items: 'x' }] }], ['directives', [null]], ['updater', { allow: 'x' }], ['setup', 'x'], ['time', 3], ['assets', { packs: { a: 1 } }]]) { const s = full(); s[k] = x; await U.f.evaluate((y) => E.setSchema(y), s); if (!(await U.at('#sce-json').count())) dead.push(k + ' ' + J(x)); } ck('★ 틀린 모양을 실어도 JSON 관리자는 그려진다', !dead.length, dead.join(' · ')); await U.close();
  });

  // ── 되돌리기와 변수 정리 ── 넣은 뒤에 손으로 고친 것까지 말없이 같이 돌아갔다. 정리 계획도 띄운 뒤에 고친 것을 지웠다
  part('되돌리기', async () => {
    const T = await open(full(), { before: AI, tab: '판정' }), undo = () => T.btn(/가져오기 되돌리기/), more = () => T.btn('그 뒤에 고친 것도 같이 돌아가요'); await asked(T, null, { checks: [{ id: 'luck', label: '운', roll: 'rand(1, 6)', grades: [{ label: '성공' }] }] });
    ck('AI가 준 것이 들어갔다', (await T.S()).checks[0].roll === 'rand(1, 6)', J((await T.S()).checks)); await undo().click(); await T.nap(); ck('손댄 것이 없으면 한 번에 돌아간다', (await T.S()).checks[0].roll === 'rand(1, 20)');
    await asked(T, null, { checks: [{ id: 'luck', label: '운', roll: 'rand(1, 6)', grades: [{ label: '성공' }] }] }); await T.type(T.at('.sce-check-card input[placeholder^="표시 이름"]'), '행운'); await T.tap(undo()); await T.nap(); let s = await T.S();
    ck('★ 그 뒤에 고친 것이 있으면 — 먼저 알리고 아직 안 돌린다', s.checks[0].roll === 'rand(1, 6)' && s.checks[0].label === '행운' && await more().count() === 1, J([s.checks[0], await more().count()]));
    await T.type(T.at('.sce-check-card input[placeholder^="표시 이름"]'), '행운!'); await T.page.keyboard.press('Enter'); await T.nap(); ck('그사이 또 고치면 처음부터 다시 묻는다', await more().count() === 0 && await undo().count() === 1);
    await undo().click(); await T.nap(); await more().click(); await T.nap(); s = await T.S(); ck('★ 한 번 더 누르면 돌아간다', s.checks[0].roll === 'rand(1, 20)' && s.checks[0].label === '운', J(s.checks[0])); await T.close();
  });
  part('꾸미기 · 설정집 되돌리기', async () => {
    const T = await open(full(), { before: AI, tab: '상태창' }), css = () => T.at('textarea[placeholder^=".sim-status"]'), undo = () => T.btn('꾸미기 되돌리기'), C = async () => (await T.S()).statusUI.customCSS ?? null; await T.unfold(); await T.f.evaluate(() => [...document.querySelectorAll('.sce-deep-body button')].find((x) => /참고서|수첩/.test(x.title)).click()); await T.nap(); const put = await C(); await T.unfold();
    await T.type(css(), '.sim-status { color: red; }'); await css().evaluate((x) => x.blur()); await T.nap(); await T.f.evaluate(() => E.setFloor('top')); await T.btn('결과').first().click(); await T.nap(); await undo().click(); await T.nap(); const kept = await C(), asks = await T.btn('그 뒤에 고친 것도 같이 돌아가요').count();
    await T.btn('그 뒤에 고친 것도 같이 돌아가요').click(); await T.nap(); ck('★ 꾸미기 되돌리기 — 손으로 고친 CSS가 있으면 먼저 알린다', !!put && kept === '.sim-status { color: red; }' && asks === 1 && await C() === null, J([put?.slice(0, 30), kept, asks, await C()])); await T.close();
    const U = await open(full(), { floor: 'bible', before: () => { const card = (n) => ({ id: n, name: n, kind: 'char', keys: [n], body: n + ' 이야기', always: false }); window.OPTS = () => ({ ai: { generate: async () => '', getBotContext: async () => null, loadBible: async () => ({ title: '봇', premise: '', folders: [], sections: [card('아린'), card('바크'), card('세실')] }), saveBible: async () => {} } }); } });
    await U.nap(100); const card = (i) => U.at('.sce-bible-card').nth(i), shut = () => U.f.evaluate(() => [...document.querySelectorAll('.sce-bible-card')].map((d) => +d.open).join('')); await card(1).locator('summary').click(); await U.type(card(1).locator('input').first(), '바크스'); await U.page.keyboard.press('Enter'); await U.nap(); ck('★ 설정집 카드 — 이름을 고쳐도 펴 둔 채로', await shut() === '010' && /바크스/.test(await card(1).textContent()), await shut());
    await U.tap(U.btn('지우기', card(1))); await U.nap(); ck('편 카드를 지워도 다음 카드가 대신 펴지지 않는다', await shut() === '00', await shut()); await card(0).locator('summary').click(); await U.type(card(0).locator('textarea'), '새 이야기'); await U.tap(U.btn(/^↩ 되돌리기/)); await U.nap();
    ck('★ 설정집 되돌리기 — 그 뒤에 고친 글이 있으면 먼저 알린다', await card(0).locator('textarea').inputValue() === '새 이야기' && await U.btn('그 뒤에 고친 것도 같이 돌아가요').count() === 1 && await U.at('.sce-bible-card').count() === 2); await U.btn('그 뒤에 고친 것도 같이 돌아가요').click(); await U.nap(); ck('한 번 더 누르면 지운 카드가 돌아온다', await U.at('.sce-bible-card').count() === 3); await U.close();
  });
  part('변수 정리', async () => {
    const T = await open(full()), clean = () => T.btn('정리하고 지우기'), del = (i) => T.card(i).locator('button[title="삭제"]'), name = (i) => T.card(i).locator('.sce-variable-title-field input');
    await del(0).click(); await T.nap(); ck('쓰이는 변수를 지우려 하면 계획이 뜬다', await clean().count() === 1); await T.type(name(1), '체력'); await T.tap(clean()); await T.nap(); let s = await T.S();
    ck('★ 계획을 띄운 뒤에 고친 이름이 남는다', J(s.vars.map((v) => [v.id, v.label])) === '[["hp","체력"]]' && !s.actions[0].effects.length, J(s.vars)); await T.btn(/^↩ 되돌리기$/).click(); await T.nap(); s = await T.S(); ck('되돌리면 변수와 쓰던 자리가 다 돌아온다 — 그 앞에 고친 이름도', J(s.vars.map((v) => [v.id, v.label])) === '[["gold","gold"],["hp","체력"]]' && s.actions[0].effects.length === 1, J(s.vars));
    await del(0).click(); await T.nap(); await T.card(0).locator('.sce-variable-ai-allow input').first().click(); await T.nap(); await clean().click(); await T.nap(); s = await T.S();
    ck('★ 그사이 쓰는 자리가 늘었으면 — 지우지 않고 목록을 다시 보여 준다', s.vars.length === 2 && await clean().count() === 1 && /허용/.test(await told(T)), J([s.vars.length, (await told(T)).slice(0, 200)])); await clean().click(); await T.nap(); s = await T.S(); ck('한 번 더 누르면 지운다', s.vars.length === 1 && !s.updater.allow.length, J(s.vars.map((v) => v.id))); await T.close();
  });

  // ── 판 바꾸기 ── 편집기 하나로 여러 판을 본다. 앞 판에서 기다리던 답 · 계획 · 되돌리기가 새 판을 덮었다
  part('판 바꾸기', async () => {
    const other = () => ({ ...full(), meta: { name: '다른 판' } }), T = await open(full(), { before: AI, tab: '판정' }), load = async () => { await T.f.evaluate((s) => E.setSchema(s), other()); await T.nap(30); }, want = { checks: [{ id: 'luck', label: '운', roll: 'rand(1, 6)', grades: [{ label: '성공' }] }] };
    await asked(T, null, undefined); ck('만드는 중', /생성 중이에요/.test(await told(T))); await load(); const say = await told(T); await T.f.evaluate((a) => ASK.pop()(a), J(want)); await T.nap(50); let s = await T.S();
    ck('★ 앞 판에 시킨 답이 늦게 와도 — 새 판은 그대로이고, 비웠다고 알린다', J(s.checks) === J(full().checks) && !/생성 중이에요/.test(say) && /다른 작업본을 열어서/.test(say), J([s.checks, say.slice(0, 200)]));
    await T.f.evaluate((s0) => E.setSchema(s0), full()); await asked(T, null, want); ck('되돌리기가 보인다', await T.btn(/가져오기 되돌리기/).count() === 1); await load(); ck('★ 앞 판의 되돌리기가 새 판에 안 남는다', await T.btn(/가져오기 되돌리기/).count() === 0);
    await T.f.evaluate((s0) => E.setSchema(s0), full()); await asked(T, null, { checks: [] }); ck('사라지는 것이 있으면 묻는다', await T.btn(/그래도 적용/).count() === 1); await load(); ck('★ 앞 판의 확인 상자가 새 판에 안 남는다', await T.btn(/그래도 적용/).count() === 0 && J((await T.S()).checks) === J(full().checks));
    await T.tab('변수'); await T.card(0).locator('button[title="삭제"]').click(); await T.nap(); await load(); ck('★ 변수 정리 계획도', await T.btn('정리하고 지우기').count() === 0 && (await T.S()).vars.length === 2); await T.type(T.card(0).locator('.sce-variable-title-field input'), '금'); await T.page.keyboard.press('Enter'); await T.nap(); ck('알림은 다음에 고칠 때 사라진다', !/다른 작업본을 열어서/.test(await told(T))); await T.close();
  });

  // ── 보기만 했는데 ── 탭을 열기만 해도 빈 목록이 생겨, 고친 적 없는 판이 「고친 것」이 되고 프로필의 덧칠이 부풀었다
  part('보기만 하기', async () => {
    const F = require('./fixtures/fields-full.js'), T0 = require(R('core/templates.js')).TEMPLATES, bots = { MAIN: F.MAIN, PLAIN: F.PLAIN, rpg: T0.rpg.schema };
    try { bots.얼헌 = JSON.parse(fs.readFileSync(R('얼헌/헌터-신안.json'), 'utf8')); } catch { /* 그 봇이 없는 사본 */ }
    // 덜 적힌 절 — 효과 없는 이벤트 · 막 · 등급, 글로만 적은 지도 분류처럼 손으로 쓴 스키마에 흔한 꼴
    bots['덜 적힌 봇'] = S([V('gold'), V('hp')], { rules: { onTurn: [], events: [{ id: 'e', when: 'false', notify: '알림' }], randomEvents: { chancePerTurn: 0.1, table: [{ id: 'r', notify: '사건' }] } }, scenario: { acts: [{ id: 'a1', title: '1막' }, { id: 'a2', title: '2막', unlock: 'gold > 5' }] }, checks: [{ id: 'c', label: '판정', roll: 'rand(1, 20)' }, { id: 'f', label: '싸움', roll: 'rand(1, 20)', grades: [{ label: '성공', gain: 1 }], fight: { gauge: 10, win: {}, lose: { when: 'hp <= 0' } } }],
      fronts: [{ id: 'f1', about: '음모', rate: 3, stages: [{ at: 30, hint: '징후' }] }], map: { label: '지도', categories: ['산', '강'], places: [{ id: 'p', label: '집', x: 1, y: 1, cat: '산' }] }, statusUI: { mode: 'template', template: '<div>{gold}</div>', groups: [{ label: '빈 묶음' }] }, setup: { presets: [{ id: 'p1', label: '쉬움' }], ai: { enabled: true } }, party: { label: '편성', tabs: [{ id: 't', label: '하나' }] }, secrets: [{ id: 's', label: '비밀' }], assets: { packs: [{ id: 'p' }] }, actions: [{ id: 'a', label: '일' }], derived: [{ id: 'd', expr: 'gold' }], liveChoices: { chance: 0.1 }, calendar: {}, time: { start: '2026-01-01 09:00' }, stream: { on: false }, vn: { on: true } });
    const T = await open(three(), {}), bad = []; let seen = 0;
    for (const [name, bot] of Object.entries(bots)) {
      const out = await T.f.evaluate(async (bot) => {
        const nap = (ms) => new Promise((r) => setTimeout(r, ms)), unfold = async () => { for (let i = 0; i < 3; i++) { const l = document.querySelectorAll('.sce details:not([open])'); if (!l.length) return; for (const d of l) d.open = true; await nap(0); } }, out = [];
        const where = (a, b, p = '$') => { if (JSON.stringify(a) === JSON.stringify(b)) return null; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return p; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const w = where(a[k], b[k], `${p}.${k}`); if (w) return w; } return p; };
        E.setFloor('deep'); E.setSchema(bot); let was = E.getSchema(); const look = async (n) => { await unfold(); const now = E.getSchema(), w = where(was, now); if (w) { out.push(`${n} ${w}`); was = now; } if (/그리지 못했어요/.test(document.querySelector('.sce').textContent)) out.push(`${n} 못 그림`); };
        for (const t of [...document.querySelectorAll('.sce-tab')].map((x) => x.textContent)) { [...document.querySelectorAll('.sce-tab')].find((x) => x.textContent === t).click(); await look(t); }
        for (const f of ['top', 'json', 'assets', 'bible']) { E.setFloor(f); await look(f); } return out;
      }, bot); seen++; bad.push(...out.map((x) => `${name}: ${x}`));
    }
    ck(`★ 봇 ${seen}개 — 모든 층과 탭을 열고 접이를 다 펴도 작업본이 한 글자도 안 바뀐다`, seen >= 4 && !bad.length, `${bad.length}곳 ${bad.slice(0, 14).join(' · ')}`);
    // 없던 목록에 첫 줄 — 그때 생긴다
    await T.f.evaluate((s) => { E.setFloor('deep'); E.setSchema(s); }, bots['덜 적힌 봇']); const add = async (tab, text, n = 0) => { await T.tab(tab); await T.unfold(); await T.f.evaluate(([t, i]) => [...document.querySelectorAll('.sce-deep-body button')].filter((x) => x.textContent.trim() === t)[i].click(), [text, n]); await T.nap(30); return T.S(); }, first = [];
    let s = await add('규칙·이벤트', '+ 수치 효과', 1); first.push(['이벤트 효과', s.rules.events[0].effects?.length]); s = await add('규칙·이벤트', '+ 태그'); first.push(['갈림길 태그', s.liveChoices.tags?.length]); s = await add('판정', '+ 등급'); first.push(['판정 등급', s.checks[0].grades?.length]); s = await add('비밀', '+ 단계 추가'); first.push(['비밀 단계', s.secrets[0].tiers?.length]);
    s = await add('달력', '기념일 추가'); first.push(['기념일', s.calendar.marks?.length]); s = await add('새 시작', '+ 시작값'); first.push(['프리셋 값', Object.keys(s.setup.presets[0].set || {}).length]); s = await add('상태창', '+ 조건부 템플릿 추가'); first.push(['조건부 템플릿', s.statusUI.templates?.length]);
    await T.tab('지도'); await T.type(T.at('input[placeholder="분류 이름"]').first(), '높은 산'); await T.page.keyboard.press('Enter'); await T.nap(); s = await T.S(); first.push(['지도 분류', J([s.map.categories, s.map.places[0].cat]) === '[[{"label":"높은 산"},"강"],"높은 산"]' ? 1 : J(s.map.categories)]);
    ck('★ 없던 목록은 첫 줄을 더할 때 생긴다', first.every(([, n]) => n === 1), J(first)); await T.close();
  });

  // ── 대화의 설명 ── 붙은 수정안이 틀려 한 번 더 시키면, 두 번째 답에는 JSON만 와서 첫 답의 설명이 사라졌다. 두 번째 호출이 실패하면 답이 통째로 사라졌다
  part('대화의 설명', async () => {
    const chatAI = () => { window.LINE = []; window.STORE = null; window.OPTS = () => ({ ai: { generate: async () => { const a = LINE.shift(); return typeof a === 'function' ? a() : a; }, getBotContext: async () => null, saveChats: async (c) => { STORE = c; } } }); };
    const T = await open(full(), { floor: 'top', before: chatAI }), talk = () => T.f.evaluate(() => [...document.querySelectorAll('.sce-chat-msg')].map((x) => x.innerText).join('\n---\n')), fence = (o) => '\n```json\n' + J(o) + '\n```', wrong = fence({ add: { vars: 'x' } }), right = fence({ patchVersion: 1, add: { vars: [V('fame')] } });
    const x = T.at('.sce-first-install-close:visible'); if (await x.count()) await x.click(); await T.btn('대화').first().click(); await T.nap(); const say = async (text, ...line) => { await T.f.evaluate((l) => { LINE = l; }, line); await T.at('textarea.sce-chat-input').fill(text); await T.btn(/^보내기$/).last().click(); await T.nap(80); };
    await say('명성을 넣어 줘', '명성은 소문으로 오르는 값이에요.' + wrong, right.trim()); let t = await talk(); ck('★ 한 번 더 시켜 수정안을 받아도 첫 답의 설명이 남는다', /명성은 소문으로 오르는 값이에요/.test(t) && !/설명 없이/.test(t) && await T.btn(/반영/).count() > 0, t.slice(-300));
    await say('다른 것도', '두 번째 설명이에요.' + wrong, null); t = await talk(); ck('★ 한 번 더 시킨 호출이 실패해도 — 첫 답의 설명과 까닭이 남는다', /두 번째 설명이에요/.test(t) && /호출 실패/.test(await told(T)), t.slice(-300)); ck('그 답은 저장도 된다', await T.f.waitForFunction(() => JSON.stringify(STORE || '').includes('두 번째 설명')).then(() => true, () => false));
    await say('그건?', '', ''); ck('첫 호출이 실패하면 전처럼 실패만 말한다', /호출 실패/.test(await told(T))); await T.f.evaluate((s) => { LINE = [() => { E.setSchema({ ...s, meta: { name: '다른 판' } }); return '셋째 설명이에요.\n```json\n{"patchVersion":1,"add":{"vars":[{"id":"zeal","label":"열의","type":"int","init":0}]}}\n```'; }]; }, full());
    await T.at('textarea.sce-chat-input').fill('열의도'); await T.btn(/^보내기$/).last().click(); await T.nap(100); t = await talk(); ck('★ 답을 기다리는 사이 다른 판을 열면 — 설명은 남기고 수정안은 담지 않는다', /셋째 설명이에요/.test(t) && /담지 않았어요/.test(t) && await T.btn(/개 반영/).count() === 0 && !(await T.S()).vars.some((v) => v.id === 'zeal'), t.slice(-300)); await T.close();
    const U = await open(full(), { floor: 'bible', before: chatAI }), bad = fence({ sections: 'x' }); await U.f.evaluate((l) => { LINE = l; }, ['아린은 순찰대원이에요.' + bad, null]); await U.at('textarea.sce-chat-input').fill('아린을 만들자'); await U.btn(/^보내기$/).last().click(); await U.nap(80); t = await talk.call(null).catch(() => ''); t = await U.f.evaluate(() => document.querySelector('.sce').innerText); ck('★ 봇 제작 대화도 — 첫 답의 설명이 남는다', /아린은 순찰대원이에요/.test(t), t.slice(-300)); await U.close();
  });

  // ── 껐다 켜기 ── 체크를 실수로 껐다 다시 켜면 한도 · 낱말 · 잠금이 다 사라져 있었다. 시간의 진행 방식을 다시 고르러 들어가면 나올 길이 없었다
  part('껐다 켜기', async () => {
    const allow = [{ id: 'hp', maxGain: 5, mentions: ['다쳤', '부상'], when: 'gold > 1' }, { id: 'gold', maxLoss: 3 }], T = await open(S([V('gold'), V('hp')], { updater: { allow }, time: { start: '2026-01-01 09:00', advance: 'explicit' } })), box = (i) => T.card(i).locator('.sce-variable-ai-allow input').first(), A = async () => (await T.S()).updater.allow;
    await box(1).click(); await T.nap(); const off = await A(); ck('끄면 명단에서 빠지고, 다시 켜면 돌아온다고 말한다', J(off) === J([allow[1]]) && /다시 켜면/.test(await T.card(1).textContent()), J(off)); await box(1).click(); await T.nap(); ck('★ 다시 켜면 한도 · 낱말 · 잠금이 제자리로 돌아온다', J(await A()) === J(allow), J(await A()));
    await box(0).click(); await T.nap(); await T.f.evaluate((s) => E.setSchema(s), S([V('gold'), V('hp')])); await box(0).click(); await T.nap(); ck('다른 작업본으로는 안 따라간다', J(await A()) === '[{"id":"gold"}]', J(await A()));
    await T.f.evaluate((s) => E.setSchema(s), S([V('gold'), V('hp')], { updater: { allow } })); await T.tab('AI 설정'); const gate = () => T.at('.sce-ai-settings-gate', { hasText: '낱말 게이트' }).first().locator('input[type=checkbox]'); await gate().click(); await T.nap(); const g = (await A())[0].mentions ?? null; await gate().click(); await T.nap();
    ck('★ 낱말 게이트도 — 적어 둔 낱말이 돌아온다', g === null && J((await A())[0].mentions) === '["다쳤","부상"]', J([g, (await A())[0]]));
    await T.f.evaluate((s) => E.setSchema(s), S([V('gold')], { time: { start: '2030-05-05 09:00', advance: 'explicit' } })); await T.tab('시간'); await T.btn('뒤로가기').click(); await T.nap(); const inside = await T.at('.sce-time-enable-grid').count(); await T.btn('그대로 두고 돌아가기').click(); await T.nap();
    ck('★ 시간 — 진행 방식을 다시 고르러 들어갔다가 그대로 돌아 나온다', inside === 1 && await T.at('.sce-time-enable-grid').count() === 0 && (await T.S()).time.start === '2030-05-05 09:00' && await T.at('input[placeholder^="2026-04-01"]').count() === 1, inside);
    await T.f.evaluate((s) => E.setSchema(s), S([V('gold')])); await T.nap(); ck('처음 켜는 화면에는 돌아갈 곳이 없다', await T.at('.sce-time-enable-grid').count() === 1 && await T.btn('그대로 두고 돌아가기').count() === 0); await T.close();
  });

  // ── 검사 보고 ── [기본 변수 만들기]는 눌러도 아무 일이 없었고, [이 위치로 이동]은 화면을 합칠 때 단추가 사라졌다
  part('검사 보고', async () => {
    const none = () => S([], { promptState: { template: '' }, statusUI: { mode: 'auto', groups: [] } });
    for (const [floor, tab] of [['deep', '액션'], ['json', null]]) {
      const T = await open(none(), { floor, tab }); await T.btn('기본 변수 만들기').click(); await T.nap(120); const s = await T.S(), at = await T.focus(); ck(`★ [기본 변수 만들기] — ${floor === 'json' ? 'JSON 관리자' : '세부 편집기'}에서 누르면 변수가 생기고 그 칸으로 간다`, s.vars.length === 1 && s.vars[0].id === 'var1' && await T.on() === '변수' && at?.box === '$.vars[0]', J([s.vars, await T.on(), at])); await T.close();
    }
    // 절마다 하나씩 틀린 봇 — [틀린 자리, 가야 할 탭, 거기서 보여야 할 카드]
    const T = await open(three(), {}), bad = [], TAB = { vars: '변수', derived: '변수', pools: '변수', updater: 'AI 설정', promptState: 'AI 설정', suggest: 'AI 설정', rules: '규칙·이벤트', directives: '규칙·이벤트', liveChoices: '규칙·이벤트', statusUI: '상태창', party: '편성표', calendar: '달력', schedule: '달력', time: '시간', setup: '새 시작', messenger: '메신저', questBoard: '의뢰판', map: '지도', board: '보드', shop: '상점', assets: '에셋', vn: '에셋', stream: '에셋', actions: '액션', checks: '판정', scenario: '시나리오', checkpoint: '시나리오', secrets: '비밀', fronts: '무대 뒤', sheets: '시트' };
    const many = (f, n = 3) => Array.from({ length: n }, (_, i) => f(i)), broken = { actions: many((i) => ({ id: 'a' + i, label: '일' + i, when: i === 2 ? 'nope > 1' : undefined, effects: [] })), checks: many((i) => ({ id: 'c' + i, label: '판정' + i, roll: i === 2 ? 'nope' : 'rand(1, 6)', grades: [{ label: '성공' }] })), derived: [{ id: 'd', expr: 'nope + 1' }], directives: [{ id: 'x', when: 'nope', text: '글' }], pools: [{ id: 'p', items: [] }], updater: { allow: [{ id: 'nope' }] },
      rules: { onTurn: [], events: many((i) => ({ id: 'e' + i, when: i === 2 ? 'nope' : 'false', notify: '글', effects: [] })), randomEvents: { chancePerTurn: 0.1, table: many((i) => ({ id: 'r' + i, when: i === 2 ? 'nope' : undefined, notify: '글', effects: [] })) } }, statusUI: { mode: 'auto', groups: [{ label: '가', items: [{ var: 'nope' }] }] }, setup: { presets: [{ id: 's', label: '쉬움', set: { nope: 1 } }] }, scenario: { acts: [{ id: 'a1', title: '1막' }, { id: 'a2', title: '2막', unlock: 'nope' }] },
      secrets: [{ id: 's1', about: '비밀', tiers: [{ when: 'nope', text: '글' }] }], fronts: [{ id: 'f1', about: '음모', rate: 'nope', stages: [{ at: 30, hint: '징후' }] }], time: { start: '어제' }, calendar: { marks: [{ label: '날' }] }, board: { hot: { every: 5 }, when: 'nope' }, messenger: { rooms: [{ id: 'r', label: '방', members: ['앤'] }], when: 'nope' }, shop: { currency: 'nope', buyTo: 'nope' }, questBoard: { listVar: 'nope' }, map: { places: [{ id: 'p1', name: '집', x: 1, y: 1, known: 'nope' }] },
      party: { label: '편성', tabs: [{ id: 't1', label: '하나', slots: [] }, { id: 't2', label: '둘', slots: [{ var: 'nope', label: '전위' }] }] }, assets: { packs: [{ id: 'p', slots: [{ id: 'who', values: [] }] }] }, vn: { on: true, layout: '이상한' }, stream: { on: true, when: 'nope' }, sheets: { every: 'x' }, liveChoices: { chance: 'nope', tags: [] }, suggest: { count: 'x' }, checkpoint: { keep: 'x' }, schedule: { days: { 월: 'nope' } } };
    // 한 봇에 다 넣고 하나씩 눌러 본다. 시간은 따로 — 틀린 시간이 섞이면 달력이 안 그려진다
    for (const s of [{ ...three(), ...broken, time: { start: '2026-01-01 09:00' } }, { ...three(), time: broken.time }]) {
      const keys = Object.keys(broken).filter((k) => (k === 'time') === !s.actions.length);
      bad.push(...await T.f.evaluate(async ([s, keys, TAB]) => {
        const nap = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 5))), out = []; E.setSchema(s);
        for (const k of keys) {
          E.setFloor('deep'); [...document.querySelectorAll('.sce-tab')].find((x) => x.textContent === (TAB[k] === '변수' ? '액션' : '변수')).click(); E.setFloor('json');
          const c = [...document.querySelectorAll('.sce-validation-issue')].filter((x) => new RegExp(`^\\$\\.${k}\\b`).test(x.querySelector('code').textContent)).pop(), path = c?.querySelector('code').textContent, go = c?.querySelector('[data-sce-validation-jump]'); if (!go) { out.push(`${path ?? k}: ${c ? '단추 없음' : '이 절의 지적이 없음'}`); continue; }
          go.click(); await nap(); const tab = document.querySelector('.sce-assets-intro') ? '에셋' : document.querySelector('.sce-tab.on')?.textContent; if (tab !== TAB[k]) { out.push(`${path} → ${tab} (${TAB[k]}이어야)`); continue; }
          const card = [...document.querySelectorAll('.sce [data-sce-validation-path]')].filter((x) => { const q = x.dataset.sceValidationPath; return path === q || (path.startsWith(q) && /[.[]/.test(path[q.length])); }).sort((x, y) => y.dataset.sceValidationPath.length - x.dataset.sceValidationPath.length)[0], r = card?.getBoundingClientRect();
          if (/\[\d+\]/.test(path) && !card) out.push(`${path}: 카드가 안 보임`); else if (card && !(r.height > 0 && r.bottom > 0 && r.top < innerHeight)) out.push(`${path}: ${card.dataset.sceValidationPath}가 화면 밖`);
        } return out;
      }, [s, keys, TAB]));
    }
    ck(`★ [이 위치로 이동] — 절 ${Object.keys(broken).length}개가 다 맞는 탭의 그 카드로 간다`, Object.keys(broken).length > 25 && !bad.length, bad.join(' · '));
    // 접어 둔 카드 · 여럿 가운데 하나 — 펴서 보여 준다
    await T.f.evaluate((s) => { E.setSchema(s); E.setFloor('deep'); }, { ...three(), actions: broken.actions }); await T.tab('액션'); await T.btn('모두 접기').first().click(); await T.nap(30); await T.at('[data-sce-validation-jump]').first().click(); await T.nap(80); ck('★ 접어 둔 카드는 펴서 보여 준다', await T.at('.sce-action-card').nth(2).evaluate((c) => !c.classList.contains('is-collapsed') && !!c.querySelector('input')) && await T.at('.sce-action-card').nth(0).evaluate((c) => c.classList.contains('is-collapsed')));
    await T.f.evaluate((s) => { E.setSchema(s); E.setFloor('json'); }, { ...three(), party: broken.party }); await T.at('[data-sce-validation-jump]').last().click(); await T.nap(80); ck('★ 편성표는 틀린 그 앱(편성표)을 연다', await T.at('.sce-party-formation-tab.is-active').textContent() === '둘', await T.at('.sce-party-formation-tab.is-active').textContent());
    const row = (i) => ({ set: 'gold', expr: i === 70 ? 'nope + 1' : 'gold + 1' }); await T.f.evaluate((s) => { E.setSchema(s); E.setFloor('deep'); }, { ...three(), rules: { onTurn: many(row, 80), events: [] } }); await T.at('[data-sce-validation-jump]').first().click(); await T.nap(80);
    const line = await T.at('[data-sce-validation-path="$.rules.onTurn[70]"]').evaluate((x) => { const r = x.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight && x.querySelector('input').value; }); ck('★ 매 턴 줄이 여든 개여도 틀린 그 줄로', line === 'nope + 1', line);
    await T.f.evaluate((s) => { E.setSchema(s); E.setFloor('deep'); }, { ...three(), rerollStableRng: 'x', meta: 3 }); const nojump = await T.f.evaluate(() => [...document.querySelectorAll('.sce-validation-issue')].filter((c) => /^\$\.(rerollStableRng|meta)/.test(c.querySelector('code').textContent)).map((c) => !!c.querySelector('[data-sce-validation-jump]'))); ck('갈 곳이 없는 지적에는 단추가 없다', nojump.length > 0 && nojump.every((x) => !x), J(nojump)); await T.close();
  });

  const at = Date.now(); await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await jobs.shift()(); }));
  ck('화면에서 난 오류 없음', !errors.length, errors.join(' | '));
  if (only.length) console.log(`  (모두 ${Date.now() - at}ms)`);
}

(async () => {
  try { await browserPart(); } catch (e) { ck('크롬 시험이 끝까지 돈다', false, e.stack); }
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
