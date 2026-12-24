'use strict';
// 플러그인 전체를 크롬에 띄운다 — 리수만 가짜(캐릭터 하나 · 채팅 하나). 리수 모델 호출은 opts.llm, 이 PC 다리 호출은 opts.fetch가 받는다.
// 처음 하는 사람이 되어 눌러 보는 데 쓴다: 2026-12-24에 이것으로 걸어 보고 빈 봇에서 VN이 안 만들어지던 것을 찾았다
const fs = require('fs'), path = require('path');
const R = path.resolve(__dirname, '../../..'), NAI = 'E:/0.Risu/nai/', SRC = NAI + 'NAI-images_(2026-12-20_22-34-16)_1-of-1/';
const pw = require(process.env.SIMCORE_PLAYWRIGHT || 'C:/Users/chang/autoqa/node_modules/playwright'), PICS = fs.existsSync(SRC) ? fs.readdirSync(SRC).sort() : [];   // 그림이 없는 PC에서도 시험은 돈다
const BGD = ['배경 webp (심코어)', '밀브룩 배경 webp (심코어)', '추가 배경 webp (심코어)'].map((d) => NAI + d + '/');
const bgFile = (n) => BGD.map((d) => d + n + '.webp').find((f) => fs.existsSync(f));
const FILES = { 'rose.default': SRC + PICS[94], 'rose.smile': SRC + PICS[95], 'viola.default': SRC + PICS[16], 'viola.smile': SRC + PICS[16],
  'bg.home': bgFile('bg.lounge'), 'bg.forest.day': bgFile('bg.forest_trail.day.snow'), 'bg.forest.night': bgFile('bg.forest_trail.night.snow'), 'bg.lake.day': bgFile('bg.lake.day.snow'), 'bg.lake.night': bgFile('bg.lake.night.snow') };
async function launch() { return pw.chromium.launch({ channel: 'chrome' }); }
async function open(b, { w = 1280, h = 860, assets = Object.keys(FILES), llm, fetch: fx, store = {}, char = {}, src } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.errs = []; p.logs = [];
  p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => p.logs.push(m.text()));
  await p.setContent('<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body spellcheck="false" style="margin:0;background:#17191f"></body></html>');
  await p.exposeFunction('__llm', llm || (async () => { throw new Error('모델 없음'); }));
  await p.exposeFunction('__fetch', fx || (async () => ({ status: 0, text: '' })));
  const pics = Object.fromEntries(assets.map((n) => [n, (FILES[n] && fs.existsSync(FILES[n]) ? `data:image/webp;base64,${fs.readFileSync(FILES[n]).toString('base64')}` : 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=')]));
  await p.evaluate(([names, pics, kv, ch]) => {
    const store = new Map(Object.entries(kv)); window.W = { store, alerts: [], opened: null, chars: [{ chaId: 'c1', name: '눈 오는 산장', type: 'character', desc: '눈 덮인 산장에서 로제와 비올라와 함께 겨울을 나는 이야기. 로제는 차분하고 다정하며 존댓말을 쓴다. 비올라는 장난스럽고 반말을 쓴다.', firstMessage: '창밖에는 눈이 내리고 있다.', globalLore: [], customscript: [], triggerscript: [], additionalAssets: names.map((n) => [n, 'id:' + n, 'webp']), chats: [], ...ch }], chat: { id: 'chat1', name: '새 채팅', message: [], localLore: [], scriptstate: {} } };
    window.Risuai = {
      getCharacter: async () => JSON.parse(JSON.stringify(W.chars[0])), setCharacter: async (c) => { W.chars[0] = JSON.parse(JSON.stringify(c)); }, getDatabase: async () => ({ enabledModules: [], modules: [], characters: [] }),
      getCurrentCharacterIndex: async () => 0, getCurrentChatIndex: async () => 0, getChatFromIndex: async () => JSON.parse(JSON.stringify(W.chat)), setChatToIndex: async (_a, _b, c) => { W.chat = JSON.parse(JSON.stringify(c)); },
      registerButton: async (o, fn) => { (W.btn ||= []).push([o, fn]); return 'b'; }, unregisterUIPart: async () => {}, registerSetting: async (_n, fn) => { W.open = fn; },
      addRisuReplacer: async (k, fn) => { (W.hook ||= {})[k] = fn; }, addRisuScriptHandler: async (k, fn) => { (W.hook ||= {})[k] = fn; }, registerBodyIntercepter: async () => {}, requestPluginPermission: async () => true,
      showContainer: async () => {}, hideContainer: async () => {}, alert: async (t) => { W.alerts.push(t); }, getArgument: async () => 'aux', onUnload: async () => {}, getRootDocument: async () => null, setChatPanel: async () => {}, sendChat: async () => {},
      readImage: async (id) => pics[String(id).slice(3)] || null,
      runLLMModel: async (r) => { try { return { type: 'success', result: await __llm(r) }; } catch (e) { return { type: 'fail', result: e.message }; } },
      nativeFetch: async (u, o) => { const r = await __fetch(u, o ? { method: o.method, headers: o.headers, body: o.body ? (typeof o.body === 'string' ? o.body : new TextDecoder().decode(o.body)) : undefined } : {}); return new Response(r.text, { status: r.status || 599 }); },
      pluginStorage: { getItem: async (k) => (store.has(k) ? store.get(k) : null), setItem: async (k, v) => { store.set(k, v); }, removeItem: async (k) => { store.delete(k); }, keys: async () => [...store.keys()] },
    };
  }, [assets, pics, store, char]);
  await p.addScriptTag({ content: src || fs.readFileSync(R + '/simcore.plugin.js', 'utf8') }); await p.waitForTimeout(400);
  await p.evaluate(() => W.open()); await p.waitForTimeout(500);
  return p;
}
module.exports = { open, launch, FILES, R };
