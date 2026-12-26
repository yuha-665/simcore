const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.56.0 🎬 처음 시작하는 길을 플러그인 통째로 — 진짜 크롬, 리수와 AI만 가짜. 빈 봇 → [VN 무대] → [지금 적용] → 설치된 것 확인.
// 전엔 편집기에서 고쳐도 [지금 적용]이 안 떠서, 다 만들고도 적용할 자리를 못 찾았다. 플레이라이트나 크롬이 없으면 건너뛴다
let kit = null, b = null; try { kit = require(__P('../배포/가이드북/시연/panel.js')); } catch { /* 플레이라이트 없음 */ }
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? pass++ : fail++; };
const NAMES = ['rose.default', 'rose.smile', 'viola.default', 'viola.smile', 'bg.home', 'bg.lake.day', 'bg.lake.night'], VN = JSON.stringify({ vn: { on: true, names: { rose: '로제', viola: '비올라' }, bg: { pattern: 'bg.{place}.{time}', places: { 산장: 'home', 호수: 'lake' } } } });
(async () => {
  try { b = kit && await kit.launch(); } catch { /* 크롬 없음 */ }
  if (!b) { console.log('(크롬이 없어 건너뜀)\n0 passed, 0 failed'); return; }
  const asked = [], p = await kit.open(b, { assets: NAMES, llm: async (r) => { asked.push(JSON.stringify(r)); await new Promise((ok) => setTimeout(ok, 1200)); return VN; } });
  const btn = (t) => p.locator('button:visible', { hasText: t }).first(), go = async (t) => { await p.locator('.sc-maintab', { hasText: t }).click(); await p.waitForTimeout(300); };
  const banners = () => p.evaluate(() => [...document.querySelectorAll('.sc-apply-now')].filter((e) => e.offsetWidth).length), until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms; await p.waitForTimeout(100)) if (await p.evaluate(f)) return true; return false; };
  await go('AI 어시스턴트'); ck('손대기 전엔 적용 배너가 없다', await banners() === 0, '');
  await btn('VN 무대').click(); await p.waitForTimeout(900);
  ck('만드는 중이라는 글이 화면 안에 보인다', await p.evaluate(() => { const e = [...document.querySelectorAll('.sce-hint')].find((x) => /만드는 중/.test(x.textContent)), r = e?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; }), '');
  ck('카드가 끝까지 간다', await until(() => /VN 무대 만들기가 끝났어요/.test(document.body.innerText)), (await p.evaluate(() => document.body.innerText)).slice(0, 600)); await p.waitForTimeout(400);
  ck('★ 만들자마자 [지금 적용]이 뜬다', await banners() === 1, '');
  await p.evaluate(() => { document.querySelector('.sc-apply-now').dataset.mine = '1'; }); await p.locator('.sce-feature-request input').fill('메모'); await p.waitForTimeout(500);
  ck('배너가 그대로면 다시 그리지 않는다', await p.evaluate(() => document.querySelector('.sc-apply-now')?.dataset.mine) === '1', '');
  await btn('지금 적용').click(); ck('적용됐다고 말한다', await until(() => /캐릭터에 적용됐어요/.test(document.body.innerText)), '');
  const s = await p.evaluate(() => JSON.parse(W.chars[0].globalLore.find((l) => l.comment === '⚙simcore')?.content || 'null'));
  ck('★ 캐릭터에 그림 팩 · VN · 장소 · 시계가 설치된다', s?.vn?.on === true && s.assets.by === 'main' && s.assets.packs[0].slots[0].values.join() === 'rose,viola' && s.vars.some((v) => v.id === s.vn.bg.placeVar) && s.time.expose.includes('hour'), JSON.stringify(s)?.slice(0, 600));
  await p.waitForTimeout(3900); ck('적용한 뒤엔 배너가 사라진다', await banners() === 0, '');
  await go('에셋 관리자'); await p.locator('select:visible').filter({ hasText: '메인 모델' }).first().selectOption('aux_flow'); await p.waitForTimeout(500); ck('설치된 봇에서 고쳐도 바로 뜬다', await banners() === 1, '');
  await p.locator('select:visible').filter({ hasText: '메인 모델' }).first().selectOption('main'); await p.waitForTimeout(500); ck('되돌리면 사라진다', await banners() === 0, '');
  ck('그림 이름이 AI에게 갔다 · 오류 없음', asked.length === 1 && /bg\.lake\.night/.test(asked[0]) && !p.errs.length, p.errs.join(' / '));
  await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.log('FAIL', e.message.slice(0, 500)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
