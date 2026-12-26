'use strict';
// 가이드 VN편 「처음 만들어 보기」의 짤 — 플러그인 전체를 크롬에 띄우고 빈 봇에서 시작해 처음부터 끝까지 누른다.
//   node 배포/가이드북/시연/make-start.js [내보낼 폴더] [찍을 것 …]
// AI의 답은 진짜 모델에게서 한 번 받아 시작-응답.json에 적어 둔 것이다. 새로 받으려면 다리(tools/cli-bridge)를 켜고 SIMCORE_LIVE=http://127.0.0.1:5181
const fs = require('fs'), path = require('path'), { open, launch } = require('./panel.js'), { record, CURSOR_CSS } = require('./record.js');
const O = path.resolve(process.argv[2] || path.join(__dirname, '../짤')), ONLY = process.argv.slice(3), LIVE = process.env.SIMCORE_LIVE, FILE = path.join(__dirname, '시작-응답.json');
const KEEP = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}, MODEL = 'claude-code:sonnet', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HINT = 'rose는 로제, viola는 비올라야. 배경은 home이 산장, forest가 숲길, lake가 호수야.', LOVE = '로제와 비올라의 호감도를 넣고 싶어. 처음엔 20이고, 높아질수록 말투가 다정해지게 해 줘.', MAP = '산장, 숲길, 호수를 길로 이은 지도를 넣어 줘.';

/** 다리 흉내 — 적어 둔 답을 차례로 준다. LIVE면 진짜로 받아 적는다 */
function bridge(name) {
  const old = KEEP[name] || [], got = []; let i = 0;
  return { save: () => { if (LIVE) { KEEP[name] = got; fs.writeFileSync(FILE, JSON.stringify(KEEP, null, 1) + '\n'); } },
    fetch: async (u, o) => {
      if (!LIVE) { const r = old[i++]; if (!r) throw new Error(`${name}: 적어 둔 답이 없다`); await sleep(/health/.test(u) ? 500 : 1300); return r; }
      const r = await fetch(u.replace(/^https?:\/\/[^/]+/, LIVE), { method: o.method || 'GET', headers: o.headers, body: o.body }); let text = await r.text();
      if (/health/.test(u)) { const j = JSON.parse(text); for (const k of Object.keys(j.backends || {})) for (const x of Object.keys(j.backends[k])) if (/path|bin|exe|user|mail|account/i.test(x)) delete j.backends[k][x]; text = JSON.stringify(j); }   // 이 PC의 경로는 안 적는다
      got.push({ status: r.status, text }); return got.at(-1);
    } };
}
const GEN = { 'sim:genmodel': JSON.stringify({ choice: 'cli', staticId: '', cliUrl: 'http://127.0.0.1:5181', cliModel: MODEL }) };

(async () => {
  const b = await launch(); let bad = 0;
  const job = async (name, opts, prep, fn) => {
    if (ONLY.length && !ONLY.includes(name)) return;
    const br = bridge(name), p = await open(b, { w: 1180, h: 800, fetch: br.fetch, ...opts }); await p.addStyleTag({ content: CURSOR_CSS });
    const tap = (t) => p.locator('button:visible,[role=tab]:visible', { hasText: t }).first().click();
    const until = async (f, ms = 90000) => { for (const t = Date.now(); Date.now() - t < ms; await p.waitForTimeout(200)) if (await p.evaluate(f)) return; throw new Error(`${name}: 기다리던 것이 안 왔다`); };
    const see = async (l, block = 'center') => { await l.evaluate((e, x) => e.scrollIntoView({ behavior: 'smooth', block: x }), block); await p.waitForTimeout(700); };
    const btn = (t, i = 0) => p.locator('button:visible,[role=tab]:visible,.sc-maintab:visible', { hasText: t }).nth(i);
    try { await prep({ p, tap, until, see, btn });
      await record(p, name, O, async (u) => { const hit = async (l) => { const r = await l.boundingBox(); await u.tap([r.x + r.width / 2, r.y + r.height / 2]); }; await fn({ ...u, p, until, see, btn, hit }); }, { errs: p.errs, webp: 1000, q: 62, start: [620, 440] });
      br.save();
    } catch (e) { bad++; console.log('❗', e.message.slice(0, 300)); if (!p.isClosed()) await p.close(); }
  };
  const installed = () => ({ char: { globalLore: [{ comment: '⚙simcore', content: JSON.stringify(KEEP.schema), key: '', mode: 'normal' }] } });

  await job('시작-연결', {}, async () => {}, async (u) => {
    const pick = u.p.locator('select:visible').filter({ hasText: '이 PC의 Claude Code' });
    u.go(); await u.wait(900); await u.cap('1. AI 어시스턴트 열기'); await u.hit(u.btn('AI 어시스턴트')); await u.wait(1000);
    await u.cap('2. 아래로 내려 생성 모델 고르기'); await u.see(pick); await u.wait(500); await u.hit(pick); await pick.selectOption('cli'); await u.wait(900);
    await u.see(u.btn('연결 확인')); await u.cap('3. 연결 확인'); await u.hit(u.btn('연결 확인')); await u.until(() => /✓ Claude/.test(document.body.innerText)); await u.wait(2400);
  });
  await job('시작-카드', { store: GEN }, async ({ tap, p }) => { await tap('AI 어시스턴트'); await p.waitForTimeout(500); }, async (u) => {
    const card = u.btn('VN 무대'), field = u.p.locator('.sce-feature-request input'); await u.see(card); u.go(); await u.wait(700);
    await u.cap('이름을 알려 주고'); await u.hit(field); await u.p.keyboard.type(HINT, { delay: 32 }); await u.wait(500);
    await u.cap('VN 무대 누르기'); await u.hit(card); await u.until(() => /만들기가 끝났어요/.test(document.body.innerText)); await u.see(u.p.locator('.sce-feature-box .sce-block').last()); await u.cap('다 됐다는 글이 뜨면'); await u.wait(2300);
    const go = u.btn('지금 적용'); await u.see(go); await u.cap('맨 위의 지금 적용'); await u.wait(400); await u.hit(go); await u.until(() => /적용됐어요|로드됨/.test(document.body.innerText)); await u.wait(1900);
    { KEEP.schema = JSON.parse(await u.p.evaluate(() => W.chars[0].globalLore.find((l) => /simcore/.test(l.comment)).content)); fs.writeFileSync(FILE, JSON.stringify(KEEP, null, 1) + '\n'); }
  });
  await job('시작-대화', { store: GEN, ...(KEEP.schema ? installed() : {}) }, async ({ tap, p }) => { await tap('AI 어시스턴트'); await p.waitForTimeout(400); await p.locator('.sce-first-install-close').click(); await tap('대화'); await p.waitForTimeout(400); }, async (u) => {
    const box = u.p.locator('textarea.sce-chat-input:visible'), idle = () => [...document.querySelectorAll('button')].some((e) => e.offsetWidth && e.textContent.trim() === '보내기'); await u.see(box, 'end'); u.go(); await u.wait(600);
    await u.cap('바라는 것을 말로'); await u.hit(box); await u.p.keyboard.type(LOVE, { delay: 28 }); await u.wait(300); await u.hit(u.btn('보내기')); await u.wait(500); await u.until(idle); await u.cap('답을 읽어 보고'); await u.wait(2600);
    await u.see(u.btn('정리해서 반영'), 'end'); await u.cap('괜찮으면 정리해서 반영'); await u.hit(u.btn('정리해서 반영').last()); await u.wait(500); await u.until(idle); const put = u.btn('선택한'); await u.see(put); await u.cap('넣을 것만 체크하고 반영'); await u.wait(1600); await u.hit(put); await u.wait(2300);
  });
  await job('시작-맡기기', { store: GEN, ...(KEEP.schema ? installed() : {}) }, async ({ tap, p }) => { await tap('AI 어시스턴트'); await p.waitForTimeout(400); await p.locator('.sce-first-install-close').click(); await tap('대화'); await p.waitForTimeout(400); }, async (u) => {
    const box = u.p.locator('textarea.sce-chat-input:visible'), idle = () => [...document.querySelectorAll('button')].some((e) => e.offsetWidth && e.textContent.trim() === '보내기'); await u.see(box, 'end'); u.go(); await u.wait(500);
    await u.cap('지도도 말로'); await u.hit(box); await u.p.keyboard.type(MAP, { delay: 30 }); await u.wait(300); await u.see(u.btn('정리해서 반영'), 'end'); await u.hit(u.btn('정리해서 반영').last()); await u.wait(500); await u.until(idle);
    const put = u.btn('선택한'); if (await put.count()) { await u.see(put); await u.cap('준비물부터 반영'); await u.wait(900); await u.hit(put); await u.wait(900); }
    const hand = u.btn('지도 맡기기'); await u.see(hand); await u.cap('지도 맡기기'); await u.wait(1500); await u.hit(hand); await u.until(() => /✅ 지도/.test(document.body.innerText)); await u.see(u.p.locator('.sce-ask-box')); await u.cap('다 됐으면'); await u.wait(1900);
    const go = u.btn('지금 적용'); await u.see(go); await u.cap('맨 위의 지금 적용'); await u.wait(400); await u.hit(go); await u.until(() => /적용됐어요|로드됨/.test(document.body.innerText)); await u.wait(1700);
  });
  await b.close(); if (bad) process.exit(1);
})().catch((e) => { console.error('❗', e.stack); process.exit(1); });
