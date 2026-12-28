const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { chromium } = require('C:/claude/autoqa/node_modules/playwright');
const { repo, fixtures, bible } = require('./fixtures.cjs');
const read = file => fs.readFileSync(path.join(repo, file), 'utf8');
const source = read('build.js');
const bundle = vm.runInNewContext(source.slice(0, source.indexOf('function buildPlugin()')) + '\nbundleCore();', { require, __dirname: repo });
const adapter = read('adapter/risu-plugin.js');
const hook = `
  clearInterval(switchTimer);
  window.__guide = {
    init(s, state) {
      schema = JSON.parse(JSON.stringify(s)); baseSchema = schema;
      session = { current: state || engine.initState(schema), snapshots: {} };
      session.current.meta.setupDone = true;
      panelStatus = { state:'ok', charName:'그림가이드 예제', report:[], warnings:[] };
      currentProfile = ''; editorProfile = ''; profileList = [];
      mapMod.recordVisit(schema, session.current, engine.makeLookup);
    },
    getState() { return JSON.parse(JSON.stringify(session.current)); },
    setState(s) { session.current = JSON.parse(JSON.stringify(s)); },
    game(kind) {
      buildGameSkeleton(); gameKind = kind; gameNotice = null;
      shopView = { shopId:null, cat:null, exchQty:'' };
      mapUi = { cat:null, sel:null, sheet:null };
      applyGameCss(); renderGamePanel();
      const el = document.getElementById('sc-game');
      el.style.cssText = 'display:flex;position:relative;inset:auto;min-height:0;height:auto;padding:18px;background:#111723';
      el.querySelectorAll('.scg-card').forEach(card => { card.style.maxHeight='none'; card.style.overflow='visible'; });
    },
    host(page) {
      buildPanelSkeleton(); renderPanel();
      const el=document.getElementById('sc-root');
      el.style.display='block'; el.style.position='relative'; el.style.inset='auto'; el.style.height='auto';
      el.querySelectorAll('.sc-page').forEach(p=>p.classList.toggle('on',p.id==='sc-page-'+page));
      el.querySelectorAll('.sc-maintab').forEach(p=>p.classList.toggle('on',p.dataset.page===page));
    },
    profiles(list) { profileList = list; renderProfileManage(); },
    schema() { return schema; },
  };
`;
const end = adapter.lastIndexOf('})();');
const plugin = bundle + '\n' + adapter.slice(0, end) + hook + adapter.slice(end);
async function start() {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--disable-background-networking'] });
  const context = await browser.newContext({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 1.5 });
  await context.route(/^https?:/, r => r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body style="margin:0;background:#111723"><div id="editor" style="width:820px;max-width:calc(100% - 36px);margin:18px auto"></div></body></html>');
  await page.evaluate(() => {
    const storage = new Map();
    window.Risuai = {
      getCharacter: async () => ({ chaId:'guide', name:'그림가이드 예제', globalLore:[], chats:[], chatPage:0 }),
      setCharacter: async () => {}, getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0,
      getChatFromIndex: async () => ({ id:'guide', message:[], scriptstate:{} }), setChatToIndex: async () => {},
      pluginStorage: { getItem: async k => storage.get(k), setItem: async (k,v) => storage.set(k,v), removeItem: async k => storage.delete(k), keys: async () => [...storage.keys()] },
      addRisuReplacer: async () => {}, addRisuScriptHandler: async () => {}, getArgument: async () => '',
      getRootDocument: async () => { throw new Error('No Risu host in source preview'); },
      registerButton: async () => 'guide', registerSetting: async () => 'guide', showContainer: async () => {}, hideContainer: async () => {}, onUnload: async () => {},
      runLLMModel: async () => { throw new Error('No network or AI calls in source preview'); },
    };
  });
  await page.addScriptTag({ content: plugin + '\nwindow.__SC=SimCore;' });
  await page.waitForFunction(() => !!window.__guide);
  async function editor(id, tab, floor = 'deep') {
    await page.evaluate(({ s, floor, bible }) => {
      document.getElementById('sc-game')?.style.setProperty('display','none');
      document.getElementById('sc-root')?.style.setProperty('display','none');
      document.getElementById('guide-result')?.remove();
      const el=document.getElementById('editor');el.style.display='block';window.guideEditor?.destroy();
      const ai = {
        generate: async () => ({ error:'가이드 캡처 환경: AI를 호출하지 않습니다.' }),
        getBotContext: async () => ({ name:'숲 옆 마을', desc:'여관과 잡화점이 있는 마을에서 모험을 시작한다.', lore:[], folders:[] }),
        getGenModel: async () => ({ choice:'aux' }), setGenModel: async () => {}, getModelIds: async () => [],
        loadBible: async () => bible, saveBible: async () => {},
        loadChats: async () => null, saveChats: async () => {},
        getAssetNames: async () => ['arin_normal','arin_smile','arin_worried'],
        getAssetSources: async () => ({ card:['arin_normal','arin_smile','arin_worried'], modules:[] }),
      };
      window.guideEditor=window.__SC.require('editor').createSchemaEditor(el,s,{ floor,isInstalled:true,ai,getFirstInstallGuideDismissed:()=>true });
    }, { s: fixtures[id], floor, bible });
    if (tab) await page.locator('.sce-tab').filter({ hasText: new RegExp('^'+tab+'$') }).click();
    await page.waitForTimeout(80);
    return page.locator('#editor');
  }
  async function host(id, pageName, state) {
    await page.evaluate(({ s, pageName, state }) => {
      document.getElementById('editor').style.display='none';document.getElementById('guide-result')?.remove();
      document.getElementById('sc-game')?.style.setProperty('display','none');
      window.__guide.init(s,state);window.__guide.host(pageName);
    }, { s:fixtures[id], pageName, state });
    return page.locator('#sc-page-'+pageName);
  }
  async function game(id, kind, state) {
    await page.evaluate(({s,kind,state}) => {
      document.getElementById('editor').style.display='none';document.getElementById('guide-result')?.remove();
      document.getElementById('sc-root')?.style.setProperty('display','none');
      window.__guide.init(s,state);window.__guide.game(kind);
    }, {s:fixtures[id],kind,state});
    return page.locator('#sc-game');
  }
  async function shot(locator, file, maxHeight = 1400) {
    fs.mkdirSync(path.dirname(file),{recursive:true});
    await page.mouse.move(0,0);
    await page.evaluate(()=>document.activeElement?.blur());
    await locator.scrollIntoViewIfNeeded();
    // Page clips use document coordinates. Keep the top of tall sections in frame.
    await page.evaluate(()=>window.scrollTo(0,0));
    const box = await locator.boundingBox();
    if (!box || box.width < 2 || box.height < 2) throw new Error('Empty screenshot '+file);
    if (box.height > maxHeight) {
      await page.screenshot({ path:file, fullPage:true, clip:{ x:Math.max(0,box.x),y:Math.max(0,box.y),width:box.width,height:maxHeight }, captureBeyondViewport:true });
    } else await locator.screenshot({ path:file });
    console.log('CAPTURED '+path.basename(file));
  }
  return { browser, context, page, errors, editor, host, game, shot };
}
module.exports = { start, bundle };
