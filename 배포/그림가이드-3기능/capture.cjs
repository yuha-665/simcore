const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { chromium } = require('C:/claude/autoqa/node_modules/playwright');
const repo = 'C:/claude/simcore';
const out = __dirname;
const images = path.join(out, 'images');
fs.mkdirSync(images, { recursive: true });
const read = p => fs.readFileSync(path.join(repo, p), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const engine = require(path.join(repo, 'core/engine.js'));
const { validateSchema } = require(path.join(repo, 'core/validate.js'));
const shop = require(path.join(repo, 'core/shop.js'));
const map = require(path.join(repo, 'core/map.js'));

const statusSchema = {
  simcore: '0.1', meta: { name: '작은 모험 기록' },
  vars: [
    { id: 'hp', label: '체력', type: 'int', init: 100, min: 0, max: 100 },
    { id: 'gold', label: '소지금', type: 'int', init: 100, min: 0, format: '{v} G' },
    { id: 'location', label: '현재 위치', type: 'enum', init: '시작 마을', enum: ['시작 마을', '숲 입구', '오래된 탑'] },
    { id: 'bag', label: '가방', type: 'list', init: [], maxItems: 20, itemMaxLength: 40 },
  ],
  statusUI: { mode: 'auto', layout: 'stack', groups: [
    { label: '모험가', items: [{ var: 'hp', bar: { max: 100 } }, { var: 'gold' }, { var: 'location' }, { var: 'bag' }] },
  ] },
  promptState: { position: 'history_end', template: '[현재 상태] 체력 {hp}/100 · 소지금 {gold} G · 위치 {location} · 가방 {bag}', includeEvents: true },
  updater: { model: 'aux', allow: [{ id: 'hp', maxDelta: 30 }, { id: 'location' }] },
};
const shopSchema = clone(statusSchema);
shopSchema.meta.name = '마을 잡화점 예제';
shopSchema.shop = {
  label: '마을 잡화점', icon: '🛒', currency: 'gold', buyTo: 'bag',
  categories: ['소모품'], grades: ['일반'], bands: { '일반': [1, 60] },
  units: [{ label: 'G', ratio: 1 }],
  staples: [{ name: '물약', cat: '소모품', grade: '일반', price: 30, note: '상시 재고 예제' }],
  guide: '작은 마을의 잡화점. 일반 소모품만 취급한다. 물약은 상시 재고이므로 변동 진열에 중복으로 넣지 않는다.',
};
const mapSchema = clone(statusSchema);
mapSchema.meta.name = '방문하며 채우는 지도';
mapSchema.vars.push({ id: 'visited', label: '발자취', type: 'list', init: [], maxItems: 20, itemMaxLength: 40 });
mapSchema.statusUI.groups = [{ label: '탐사 기록', items: [{ var: 'location' }, { var: 'visited' }] }];
mapSchema.map = {
  label: '마을 주변', ratio: 0.66, locVar: 'location', seenVar: 'visited', fog: true,
  categories: [{ label: '마을', color: '#5a8b63' }, { label: '탐사', color: '#8a6a40' }],
  zones: [{ label: '마을 들판', x: 3, y: 7, w: 40, h: 84 }, { label: '동쪽 숲', x: 49, y: 7, w: 46, h: 84 }],
  places: [
    { name: '시작 마을', x: 23, y: 50, cat: '마을', known: true, desc: '여행을 시작한 마을.' },
    { name: '숲 입구', x: 64, y: 48, cat: '탐사', rumor: '숲길이 이어진다는 소문.', desc: '직접 찾아온 숲 입구.' },
    { name: '오래된 탑', x: 81, y: 24, cat: '탐사', desc: '숲 깊은 곳의 탑.' },
  ],
};
const fixtures = { status: statusSchema, shop: shopSchema, map: mapSchema };
const evidence = { sourceVersion: read('adapter/risu-plugin.js').match(/\/\/@version ([^\r\n]+)/)[1], fixtures: {}, screenshots: [] };
for (const [id, schema] of Object.entries(fixtures)) {
  const result = validateSchema(schema);
  if (!result.ok) throw new Error(id + ': ' + JSON.stringify(result.errors));
  evidence.fixtures[id] = { valid: true, warnings: result.warnings };
  fs.mkdirSync(path.join(out, 'examples'), { recursive: true });
  fs.writeFileSync(path.join(out, 'examples', id + '.json'), Buffer.from(JSON.stringify(schema, null, 2) + '\n', 'utf8'));
}
const transactionState = engine.initState(shopSchema);
const transaction = shop.buy(shopSchema, transactionState, 'st:0', undefined, engine.makeLookup);
if (!transaction.ok || transactionState.vars.gold !== 70 || !transactionState.vars.bag.some(x => x.includes('물약'))) throw new Error('Purchase example failed');
evidence.purchase = { result: transaction, vars: transactionState.vars };
const travelState = engine.initState(mapSchema);
map.recordVisit(mapSchema, travelState, engine.makeLookup);
travelState.vars.location = '숲 입구';
map.recordVisit(mapSchema, travelState, engine.makeLookup);
if (!travelState.vars.visited.includes('숲 입구')) throw new Error('Visit example failed');
evidence.travel = travelState.vars;
const damage = engine.applyChangesToState(statusSchema, engine.initState(statusSchema), { hp: -25 }, { hp: '예시: 전투에서 입은 피해' });
if (damage.state.vars.hp !== 75) throw new Error('Status update example failed');
evidence.statusUpdate = { hp: damage.state.vars.hp, changeLog: damage.changeLog, rejected: damage.rejected };

const buildPrefix = read('build.js').split('function buildPlugin()')[0];
const bundle = vm.runInNewContext(buildPrefix + '\nbundleCore();', { require, __dirname: repo });
const adapter = read('adapter/risu-plugin.js');
const hook = `
  clearInterval(switchTimer);
  window.__guide = {
    init(s) { schema = JSON.parse(JSON.stringify(s)); session = { current: engine.initState(schema) }; mapMod.recordVisit(schema, session.current, engine.makeLookup); },
    state() { return JSON.parse(JSON.stringify(session.current)); },
    buy() { return shopMod.buy(schema, session.current, 'st:0', undefined, engine.makeLookup); },
    move() { session.current.vars.location = '숲 입구'; mapMod.recordVisit(schema, session.current, engine.makeLookup); },
    panel(kind) {
      buildGameSkeleton(); gameKind = kind; gameNotice = null;
      shopView = { shopId: null, cat: null, exchQty: '' };
      mapUi = { cat: null, sel: null, sheet: null };
      applyGameCss(); renderGamePanel();
      const r = document.getElementById('sc-game'); r.style.display = 'flex';
      r.style.position = 'relative'; r.style.inset = 'auto'; r.style.minHeight = '0';
      r.style.height = 'auto'; r.style.padding = '20px'; r.style.background = '#111723';
      r.querySelectorAll('.scg-card').forEach(e => { e.style.maxHeight = 'none'; e.style.overflow = 'visible'; });
    }
  };
`;
const closeIndex = adapter.lastIndexOf('})();');
if (closeIndex < 0) throw new Error('Adapter boundary missing');
const capturePlugin = bundle + '\n' + adapter.slice(0, closeIndex) + hook + adapter.slice(closeIndex);

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--disable-background-networking'] });
  const context = await browser.newContext({ viewport: { width: 980, height: 960 }, deviceScaleFactor: 1.5 });
  await context.route('**/*', route => route.request().url().startsWith('http') ? route.abort() : route.continue());
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  await page.setContent('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body style="margin:0;background:#111723"><div id="editor" style="max-width:940px;margin:18px auto"></div></body></html>');
  await page.evaluate(() => {
    const storage = new Map();
    window.Risuai = {
      getCharacter: async () => ({ chaId: 'guide', name: '가이드 예제', globalLore: [], chats: [], chatPage: 0 }),
      setCharacter: async () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0,
      getChatFromIndex: async () => ({ id: 'guide', message: [], scriptstate: {} }), setChatToIndex: async () => {},
      pluginStorage: { getItem: async k => storage.get(k), setItem: async (k,v) => storage.set(k,v), removeItem: async k => storage.delete(k), keys: async () => [...storage.keys()] },
      addRisuReplacer: async () => {}, addRisuScriptHandler: async () => {},
      getArgument: async () => '', getRootDocument: async () => { throw new Error('Guide fixture has no host DOM'); },
      registerButton: async () => 'guide', registerSetting: async () => 'guide', showContainer: async () => {}, hideContainer: async () => {}, onUnload: async () => {},
      runLLMModel: async () => { throw new Error('No AI calls are used in guide captures'); },
    };
  });
  await page.addScriptTag({ content: capturePlugin + '\nwindow.__SC = SimCore;' });
  await page.waitForFunction(() => !!window.__guide);
  async function openEditor(id, tab) {
    await page.evaluate(s => {
      document.getElementById('sc-game')?.remove();
      window.guideEditor?.destroy();
      window.guideEditor = window.__SC.require('editor').createSchemaEditor(document.getElementById('editor'), s, { floor: 'deep', isInstalled: true });
    }, fixtures[id]);
    await page.locator('.sce-tab').filter({ hasText: tab }).first().click();
    return page.locator('#editor');
  }
  async function shot(locator, filename, source, options = {}) {
    await locator.scrollIntoViewIfNeeded();
    await locator.screenshot({ path: path.join(images, filename), ...options });
    evidence.screenshots.push({ file: filename, source });
    console.log('CAPTURED', filename);
  }
  async function markFields(selector, names) {
    await page.evaluate(({ selector, names }) => {
      for (const field of document.querySelectorAll(selector)) {
        const label = field.querySelector(':scope > span');
        const idx = label ? names.indexOf(label.textContent.trim()) : -1;
        if (idx < 0) continue;
        const badge = document.createElement('b');
        badge.textContent = ['①','②','③','④','⑤'][idx];
        badge.style.cssText = 'display:inline-block;margin-left:8px;color:#ffd477;font-size:16px';
        label.appendChild(badge);
      }
    }, { selector, names });
  }
  const status = await openEditor('status', '상태창');
  fs.writeFileSync(path.join(out, 'inspect-status.txt'), await status.innerText(), 'utf8');
  await markFields('.sce-status-settings > label', ['구성 방식','그룹 표시 방식']);
  await shot(page.locator('.sce-status-settings'), '01-status-settings.png', 'core/editor.js:8476 / 실제 상태창 설정 영역');
  await shot(page.locator('.sce-status-group').first(), '02-status-items.png', 'core/editor.js:8712 / 실제 그룹과 항목 영역');
  await page.evaluate(s => {
    document.getElementById('editor').innerHTML = '';
    const host = document.createElement('div'); host.id = 'guide-result';
    host.style.cssText = 'width:700px;max-width:calc(100% - 48px);margin:24px auto;padding:22px;background:#111723;color:#e7edf7;font:14px/1.6 system-ui';
    const e = window.__SC.require('engine'); const r = window.__SC.require('render');
    const css = document.createElement('style'); css.textContent = r.buildStatusCss(s); document.head.appendChild(css);
    const before = e.initState(s);
    const after = e.applyChangesToState(s,before,{hp:-25},{hp:'예시: 전투에서 입은 피해'});
    host.innerHTML = '<p style="margin:0 0 12px;color:#b6c7e1">처음 상태 · 체력 100</p>' + r.renderStatusHtml(s,before,null,null,{uid:'before'})
      + '<p style="margin:28px 0 12px;color:#ffd477">체력이 25 줄어든 뒤 · 실제 갱신 결과</p>' + r.renderStatusHtml(s,after.state,after.changeLog,null,{uid:'after'});
    document.body.appendChild(host);
  }, statusSchema);
  await shot(page.locator('#guide-result'), '03-status-result.png', 'core/engine.js applyChangesToState + core/render.js renderStatusHtml');
  await page.locator('#guide-result').evaluate(el => el.remove());
  const shopEditor = await openEditor('shop', '상점');
  fs.writeFileSync(path.join(out, 'inspect-shop.txt'), await shopEditor.innerText(), 'utf8');
  await markFields('.sce-shop-field', ['지갑','구매품 목록','가격 밴드','상시 재고']);
  await shot(page.locator('.sce-shop-section').nth(0), '04-shop-bindings.png', 'core/editor.js shopFieldBlock / 기본 설정');
  // 입력칸만 발췌한다. 아래 고급 설정은 예제에 필요하지 않다.
  await page.locator('.sce-shop-section').nth(1).evaluate(section => {
    const fields = [...section.querySelectorAll('.sce-shop-field')];
    fields.forEach(field => {
      const label = field.querySelector(':scope > span')?.textContent || '';
      if (!['카테고리','등급 어휘','가격 밴드'].some(name => label.startsWith(name))) field.style.display = 'none';
    });
  });
  await shot(page.locator('.sce-shop-section').nth(1), '05-shop-prices.png', 'core/editor.js shopFieldBlock / 상품 분류·등급·가격 입력칸 발췌');
  // 상시 재고는 실제 textarea를 별도 캡처해 긴 설명과 다른 설정이 글자를 가리지 않게 한다.
  await openEditor('shop', '상점');
  const stockField = page.locator('.sce-shop-field').filter({ has: page.locator('span', { hasText: /^상시 재고$/ }) });
  await stockField.locator('small').evaluate(el => { el.style.visibility = 'hidden'; });
  await shot(stockField.locator('textarea'), '06-shop-stock.png', 'core/editor.js 상시 재고 textarea / 입력 예시');
  const mapEditor = await openEditor('map', '지도');
  fs.writeFileSync(path.join(out, 'inspect-map.txt'), await mapEditor.innerText(), 'utf8');
  await markFields('.sce-map-editor .sce-board-field', ['현재 위치 변수','발자취 목록']);
  await shot(page.locator('.sce-map-editor .sce-board-section').filter({ has: page.locator('.sce-board-section-title', { hasText: /^위치와 채워지는 지도$/ }) }), '08-map-bindings.png', 'core/editor.js tabMap / 위치와 채워지는 지도');
  await shot(page.locator('.sce-map-editor .sce-board-section').filter({ has: page.locator('.sce-board-section-title', { hasText: /^미리보기$/ }) }), '09-map-preview.png', 'core/editor.js tabMap / 미리보기와 장소 찍기');
  await shot(page.locator('.sce-map-editor .sce-board-section').filter({ has: page.locator('.sce-board-section-title', { hasText: /^장소$/ }) }), '10-map-places.png', 'core/editor.js tabMap / 장소 이름·공개 방식');
  for (const id of ['shop','map']) {
    await page.evaluate(s => { document.getElementById('editor').innerHTML = ''; window.__guide.init(s); }, fixtures[id]);
    const panels = [];
    for (const stage of ['before','after']) {
      if (stage === 'after') await page.evaluate(key => key === 'shop' ? window.__guide.buy() : window.__guide.move(), id);
      await page.evaluate(key => window.__guide.panel(key), id);
      panels.push(await page.locator('#sc-game').innerHTML());
    }
    await page.evaluate(({ panels, id }) => {
      const root = document.getElementById('sc-game');
      root.style.cssText = 'display:flex;position:relative;inset:auto;flex-direction:column;align-items:center;gap:16px;width:700px;max-width:calc(100% - 24px);margin:12px auto;padding:18px;background:#111723;height:auto';
      root.replaceChildren();
      panels.forEach((html,i) => {
        const label = document.createElement('div');
        label.style.cssText = 'align-self:flex-start;color:#c2d4ef;font:600 15px/1.6 system-ui';
        label.textContent = id === 'shop' ? (i ? '구매 후 · 70 G + 거래 기록' : '구매 전 · 100 G') : (i ? '숲 입구에 도착한 뒤' : '시작 마을에 있을 때');
        const shell = document.createElement('div'); shell.style.cssText = 'width:100%'; shell.innerHTML = html;
        shell.querySelectorAll('.scg-card').forEach(card => { card.style.maxHeight = 'none'; card.style.overflow = 'visible'; card.style.margin = '0 auto'; });
        root.append(label,shell);
      });
    }, { panels, id });
    await shot(page.locator('#sc-game'), id === 'shop' ? '07-shop-result.png' : '11-map-result.png', 'adapter/risu-plugin.js render' + (id === 'shop' ? 'ShopPanel + core/shop.js buy' : 'MapPanel + core/map.js recordVisit'));
  }
  evidence.pageErrors = pageErrors;
  fs.writeFileSync(path.join(out, 'evidence.json'), Buffer.from(JSON.stringify(evidence, null, 2) + '\n', 'utf8'));
  await browser.close();
  console.log('CAPTURE COMPLETE', JSON.stringify({ pageErrors, imageDir: images }));
})().catch(error => { console.error(error); process.exitCode = 1; });
