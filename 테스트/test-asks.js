const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.57.0 🤝 말로 끝까지 — 가이드대로 "rose는 로제야, 배경은 home이 산장"이라고 부탁했더니 "[에셋 관리자]에서 손으로 고쳐 주세요"가 왔다 (2026-12-25 실기).
//   ① 답이 맡길 일(asks)을 실어 온다   ② 단추 하나로 그 기능의 AI가 만든다   ③ 이름 칸을 비워도 배경 표는 안 빈다   ④ 이름을 바꾸면 장소 변수도 따라간다
const fs = require('fs'), src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), J = JSON.stringify;
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, A = SC.require('assets'), E = SC.require('editor'), P = SC.require('patch'), { validateSchema } = SC.require('validate'), BIZ = SC.require('templates').TEMPLATES.business.schema;
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? pass++ : fail++; };
const kit = fs.readFileSync(__P('test-featuremap.js'), 'utf8');
const K = new Function('E', kit.slice(kit.indexOf('function makeDom()'), kit.indexOf('/** 진짜 편집기에서')) + '\nreturn { boot, findAll, settle };')(E);
const NAMES = ['rose.default', 'rose.smile', 'viola.default', 'viola.smile', 'bg.home', 'bg.forest.day', 'bg.forest.night', 'bg.lake.day', 'bg.lake.night'];
async function boot(schema, reply, chats = null, desc = '산장 이야기') {
  K.boot(); const asked = [], saved = [], root = document.createElement('div');
  const ed = E.createSchemaEditor(root, JSON.parse(J(schema)), { onChange: () => {}, ai: {
    generate: async (p) => { asked.push(typeof p === 'string' ? p : `${p.system}\n${p.messages.map((m) => m.content).join('\n')}`); return reply(asked.length, asked.at(-1)); },
    getBotContext: async () => ({ name: '눈 오는 산장', desc, lore: [], pics: A.assetDigest(NAMES) }),
    getGenModel: async () => ({ choice: 'cli', staticId: '' }), setGenModel: async () => {}, getModelIds: async () => null, loadChats: async () => chats, saveChats: async (c) => { saved.push(JSON.parse(J(c))); },
    getAssetSources: async () => ({ sources: [{ label: '캐릭터', names: NAMES }], moduleOff: true }), getAssetNames: async () => NAMES,
  } });
  const all = (f) => K.findAll(root, f), btn = (t) => all((e) => e.tagName === 'BUTTON' && e.textContent.includes(t))[0], idle = async () => { for (let i = 0; i < 8; i++) await K.settle(); };
  await idle();
  return { ed, root, asked, saved, btn, all, text: () => root.textContent || '', press: async (t) => { const b = btn(t); if (!b) throw new Error('단추 없음: ' + t); b.click(); await idle(); },
    write: async (cls, v) => { const a = all((e) => e.tagName === 'TEXTAREA' && e.className === cls)[0]; a.value = v; a.oninput(); await idle(); } };
}
const BLANK = { simcore: '0.1', meta: { name: '새 시뮬레이션' }, vars: [], statusUI: { mode: 'auto', groups: [] } };
// 유저의 봇 그대로 — 이름 칸을 비우고 카드를 눌러 배경 표가 빈 채 만들어졌다
const STUCK = { simcore: '0.1', meta: { name: '산장' }, vars: [], statusUI: { mode: 'auto', groups: [] }, assets: { by: 'main', packs: [{ id: 'pack1', source: '자동 감지', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', label: '인물', values: ['rose', 'viola'] }, { id: 'emo', label: '감정', values: ['default', 'smile'], fallback: 'default' }] }] },
  vn: { on: true, names: { rose: '로즈', viola: '비올라' }, bg: { pattern: 'bg.{place}.{time}', places: {} } } };
const LINE = 'rose는 로제, viola는 비올라야. 배경은 home이 산장, forest가 숲길, lake가 호수야.', GOOD = J({ vn: { on: true, names: { rose: '로제', viola: '비올라' }, bg: { pattern: 'bg.{place}.{time}', places: { 산장: 'home', 숲길: 'forest', 호수: 'lake' } } } });
const ASK = { asks: [{ tab: 'vn', want: LINE }] };

(async () => {
  {
    const s = E.sanitizeAsks([{ tab: 'vn', want: ' 이름 ' }, { tab: 'messenger', want: '방 하나' }, { tab: '없는 곳', want: 'x' }, { tab: '__proto__', want: 'x' }, { tab: 'map', want: '' }, { tab: 'vn', want: '배경' }, null, 3]);
    ck('★ 있는 창구만, 한 창구에 하나 — 스키마 키로 적은 것도 받는다', J(s) === J([{ tab: 'vn', want: '이름\n배경' }, { tab: 'msgr', want: '방 하나' }]), J(s));
    ck('목록이 아니면 빈 것 · 다섯까지', !E.sanitizeAsks('vn').length && !E.sanitizeAsks(null).length && E.sanitizeAsks(Object.keys(E.ASK_TABS).map((tab) => ({ tab, want: 'x' }))).length === 5, '');
    const K2 = new Function(src.slice(src.indexOf('const TAB_SLICES = {'), src.indexOf('};', src.indexOf('const TAB_SLICES = {')) + 2) + '\nreturn TAB_SLICES;')();
    ck('창구 이름이 전부 진짜 창구다', Object.keys(E.ASK_TABS).every((k) => K2[k]), Object.keys(E.ASK_TABS).filter((k) => !K2[k]).join());
    const cover = new Set(Object.keys(E.ASK_TABS).flatMap((k) => K2[k]?.keys || [])), off = E.FEATURE_MAP.filter((f) => f.keys.length && !f.keys.some((k) => cover.has(k))).map((f) => f.id).sort();
    ck('★ 단추가 없는 기능은 프롬프트가 말하는 그것들뿐 — 새 기능이 생기면 여기서 걸린다', J(off) === J(['checkpoint', 'pools', 'sheets', 'suggest']), J(off));
    ck('패치에 붙어 와도 거부하지 않는다', P.parsePatch({ patchVersion: 1, add: { vars: [{ id: 'gold', type: 'int', init: 0 }] }, ...ASK }).patch?.asks?.length === 1, J(P.parsePatch({ add: {}, ...ASK })));
    const sp = E.splitProposal(J({ patchVersion: 1, add: {}, ...ASK, note: '확인' })); ck('맡길 일만 있으면 패치 본문은 없다', sp.ok && sp.body === null && sp.asks.length === 1 && sp.note === '확인', J(sp));
  }
  {   // ② 창작 — 유저가 막힌 바로 그 자리
    const t = await boot(STUCK, (n) => (n === 1 ? J(ASK) : GOOD));
    await t.write('sce-ai-request', LINE); await t.press('수정안 생성');
    ck('★ 규격서가 손으로 고치라고 시키지 않는다', /손으로 고치라고 하지도 마세요/.test(t.asked[0]) && /"asks"/.test(t.asked[0]) && /`vn`\(VN 무대\)/.test(t.asked[0]), '');
    ck('★ [VN 무대 맡기기] 단추가 뜬다 — 무엇을 맡기는지 보인다', !!t.btn('VN 무대 맡기기') && t.text().includes('숲길') && /이어서 맡길 일/.test(t.text()), t.text().slice(-500));
    ck('누르기 전엔 아무것도 안 바뀐다', J(t.ed.getSchema().vn.names) === '{"rose":"로즈","viola":"비올라"}' && t.asked.length === 1, '');
    await t.press('VN 무대 맡기기'); const s = t.ed.getSchema();
    ck('★ 한 번 눌러 이름과 배경이 들어간다', s.vn.names.rose === '로제' && s.vn.bg.places.산장 === 'home' && t.asked.length === 2 && t.asked[1].includes(LINE), J(s.vn));
    ck('장소 변수와 시계까지 이어진다', J(s.vars.find((v) => v.id === s.vn.bg.placeVar)?.enum) === '["산장","숲길","호수"]' && s.time?.expose.includes('hour'), J(s.vars));
    ck('끝났다고 말하고 다음 할 일을 알려 준다', /✅ VN 무대/.test(t.text()) && /\[지금 적용\]/.test(t.text()) && !!t.btn('되돌리기'), t.text().slice(-500));
    ck('검증을 넘는다', validateSchema(s).ok, J(validateSchema(s).errors));
    await t.press('가져오기 되돌리기'); ck('되돌리면 다시 맡길 수 있다', t.ed.getSchema().vn.names.rose === '로즈' && !!t.btn('▶ VN 무대 맡기기'), t.text().slice(-400));
  }
  {   // v1.57.1 — 끝났는데도 AI에게 전한 "…바꿔 주세요"만 보여서, 유저에게 시키는 말로 읽혔다 (2026-12-25 실기)
    const say = { asks: [{ tab: 'vn', want: "이름표 rose를 '로즈'에서 '로제'로 바꿔 주세요." }], note: 'bg.home은 한 장뿐이에요.' };
    const t = await boot(STUCK, (n) => (n === 1 ? J(say) : GOOD), null, ''); await t.write('sce-ai-request', LINE); await t.press('수정안 생성');
    const box = () => t.all((e) => String(e.className).includes('sce-ask-box'))[0], quote = () => t.all((e) => e.className === 'sce-ask-quote')[0];
    ck('★ 누르기 전 — 직접 할 것은 없다고 말하고, 부탁 글은 AI에게 가는 말이라고 적는다', /직접 고치실 것은 없어요/.test(box().textContent) && /AI에게 전할 말/.test(box().textContent) && /바꿔 주세요/.test(quote().textContent), box().textContent);
    ck('★ 덧붙인 말은 상자 안 맨 밑에 — 노란 경고로 먼저 뜨지 않는다', /AI가 덧붙인 말 — bg\.home은 한 장뿐/.test(box().textContent) && !t.all((e) => e.className === 'sce-warn' && /한 장뿐/.test(e.textContent)).length, t.text().slice(-400));
    await t.press('VN 무대 맡기기'); const txt = box().textContent, at = (s) => txt.indexOf(s);
    ck('★ 끝나면 무엇이 바뀌었는지가 먼저', at('✅ VN 무대 — 작업본에 넣었어요') >= 0 && at('바뀐 것: 로즈 → 로제 · 장소 산장 · 장소 숲길 · 장소 호수') > 0 && at('바뀐 것') < at('[지금 적용]') && at('[지금 적용]') < at('바꿔 주세요'), txt);
    ck('부탁 글은 접어 둔다', t.all((e) => e.tagName === 'DETAILS' && /AI에게 전한 말/.test(e.textContent) && /바꿔 주세요/.test(e.textContent)).some((e) => !e.open), txt);
    ck('★ 설명이 빈 캐릭터면 알려 준다', /설명이 비어 있어요/.test(txt), txt);
    ck('되돌리면 바뀐 것도 사라진다', await t.press('가져오기 되돌리기').then(() => !/바뀐 것/.test(box().textContent) && /AI에게 전할 말/.test(box().textContent)), box().textContent);
    ck('★ 쉬운 말로, 시키는 말투 없이 적으라고 한다', /사용자 화면에도 그대로 보이니/.test(t.asked[0]) && /심코어를 처음 쓰는 사용자가 읽습니다/.test(t.asked[0]), '');
    ck('★ 시간이 안 붙은 배경은 그대로 된다고 알려 준다', /`bg\.home\.day`가 없으면 `bg\.home`/.test(t.asked[0]) && /확인을 부탁하지 마세요/.test(t.asked[0]), '');
    const c = await boot(BLANK, () => GOOD, null, ''); await c.press('VN 무대'); ck('카드로 만들어도 설명이 비었으면 알려 준다', /설명이 비어 있어요/.test(c.text()), '');
    const d = await boot(BLANK, () => GOOD); await d.press('VN 무대'); ck('설명이 있으면 안 뜬다', !/설명이 비어 있어요/.test(d.text()), '');
  }
  {   // 배경 표를 나중에 채운 봇 — 상태창에 시각만 있었다
    const late = JSON.parse(J(STUCK)); late.time = { start: '2026-01-01 09:00', advance: 'explicit', expose: ['clock', 'hour'] }; late.statusUI = { mode: 'auto', groups: [{ label: '지금', items: [{ var: 'clock', label: '시각' }] }] };
    const run = async (s) => { const t = await boot(s, (n) => (n === 1 ? J(ASK) : GOOD)); await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); await t.press('VN 무대 맡기기'); return t.ed.getSchema().statusUI.groups; };
    ck('★ 장소가 생기면 상태창에도', J((await run(late))[0].items.map((x) => x.var)) === '["place","clock"]', J(await run(late)));
    const named = JSON.parse(J(late)); named.meta = { name: '새 시뮬레이션' }; const nt = await boot(named, (n) => (n === 1 ? J(ASK) : GOOD)); await nt.write('sce-ai-request', 'x'); await nt.press('수정안 생성'); await nt.press('VN 무대 맡기기'); ck('봇 이름을 나중에 지었어도 상태창 제목이 따라간다', nt.ed.getSchema().meta.name === '눈 오는 산장', J(nt.ed.getSchema().meta));
    const mine = JSON.parse(J(late)); mine.statusUI.groups[0].label = '내 칸'; ck('손댄 상태창은 그대로', J((await run(mine))[0].items.map((x) => x.var)) === '["clock"]', J(await run(mine)));
  }
  {   // 지도 — AI가 몇 곳만 돌려주면 먼저 묻는다
    const M = JSON.parse(J(BIZ)); M.vars.push({ id: 'loc', label: '위치', type: 'enum', init: '광장', enum: ['광장', '시장', '항구'] }); M.map = { locVar: 'loc', places: ['광장', '시장', '항구'].map((name, i) => ({ name, x: 20 + i * 20, y: 50 })) };
    const t = await boot(M, (n) => J(n === 1 ? { asks: [{ tab: 'map', want: '항구 옆에 등대' }] } : { map: { locVar: 'loc', places: [{ name: '등대', x: 80, y: 40 }] } })); await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); await t.press('지도 맡기기');
    ck('★ 지도에서 사라질 장소가 있으면 넣기 전에 묻는다', /3개가 사라집니다/.test(t.text()) && /장소 시장/.test(t.text()) && t.ed.getSchema().map.places.length === 3 && !/작업본에 넣었어요/.test(t.text()), t.text().slice(-500));
  }
  {   // 준비물이 같이 오면 패치가 먼저
    const t = await boot(BIZ, (n) => (n === 1 ? J({ patchVersion: 1, add: { vars: [{ id: 'bag_x', label: '가방', type: 'list', init: [] }] }, asks: [{ tab: 'shop', want: '잡화점' }] }) : J({ shop: { currency: 'gold', buyTo: 'bag_x' } })));
    await t.write('sce-ai-request', '상점을 넣어 줘'); await t.press('수정안 생성');
    ck('★ 준비물이 든 제안이 떠 있으면 단추가 잠긴다', t.btn('상점 맡기기')?.disabled === true && /먼저 반영하거나/.test(t.text()), String(t.btn('상점 맡기기')?.disabled));
    const put = t.all((e) => e.tagName === 'BUTTON' && /적용$|적용 \(|패치 적용/.test(e.textContent)).at(-1) || t.btn('적용'); put.click(); for (let i = 0; i < 8; i++) await K.settle();
    ck('반영하면 풀린다', t.ed.getSchema().vars.some((v) => v.id === 'bag_x') && t.btn('상점 맡기기')?.disabled !== true, put.textContent);
  }
  {   // 못 받으면 끝난 척하지 않는다
    const t = await boot(STUCK, (n) => (n === 1 ? J(ASK) : { error: '연결 끊김' })); await t.write('sce-ai-request', LINE); await t.press('수정안 생성'); await t.press('VN 무대 맡기기');
    ck('호출이 실패하면 까닭을 보이고 단추가 남는다', /연결 끊김/.test(t.text()) && !!t.btn('▶ VN 무대 맡기기') && t.ed.getSchema().vn.names.rose === '로즈', t.text().slice(-300));
    const q = await boot(STUCK, () => J({ patchVersion: 1, note: '이미 그렇게 되어 있어요' })); await q.write('sce-ai-request', 'x'); await q.press('수정안 생성');
    ck('안내만 온 답은 전처럼 그대로 보인다', /이미 그렇게 되어 있어요/.test(q.text()) && !/이어서 맡길 일/.test(q.text()), '');
  }
  {   // 대화 → 🗂
    const t = await boot(STUCK, (n) => (n === 1 ? '좋아요, 그렇게 할게요. [🗂 정리해서 반영]을 누르세요.' : n === 2 ? J(ASK) : n === 3 ? GOOD : J({ note: '없어요' })));
    await t.press('💬 대화'); await t.write('sce-chat-input', LINE); await t.press('보내기');
    ck('★ 대화도 🗂로 된다고 안내받는다', /맡기는 단추가 나옵니다/.test(t.asked[0]) && !/안 들어갑니다/.test(t.asked[0]), '');
    await t.press('정리해서 반영'); ck('★ 정리하면 맡기는 단추', !!t.btn('VN 무대 맡기기') && /아래 단추를 누르면/.test(t.text()), t.text().slice(-400));
    await t.press('VN 무대 맡기기'); ck('누르면 들어간다', t.ed.getSchema().vn.bg.places.호수 === 'lake', J(t.ed.getSchema().vn));
    for (let i = 0; i < 99 && !t.saved.length; i++) await K.settle();   // 대화 저장은 0.4초 모아서 한다 — 빠른 PC에서는 아직 안 됐다
    const last = t.saved.at(-1).current.msgs.at(-1); ck('저장한 대화에도 남는다 — 했는지까지', last.asks?.[0]?.tab === 'vn' && last.asks[0].done === true && !('from' in last.asks[0]) && !('log' in last.asks[0]), J(last));
    await t.press('정리해서 반영'); ck('★ 다시 정리할 때 이미 한 일이라고 알려 준다', /VN 무대 AI에게 맡길 일 — 작업본에 적용됨/.test(t.asked[3]), t.asked[3].slice(-500));
    const r = await boot(STUCK, () => GOOD, { current: { id: 'c1', title: '', msgs: [{ role: 'user', text: '해 줘' }, { role: 'ai', kind: 'extract', text: '정리', asks: [{ tab: 'vn', want: LINE }, { tab: 'nope', want: 'x' }] }] }, shelf: [] });
    await r.press('💬 대화'); await r.press('VN 무대 맡기기'); ck('다시 열어도 단추가 산다', r.ed.getSchema().vn.names.rose === '로제', '');
  }
  {   // ③ 이름 칸을 비우고 카드만 — AI가 표를 비워 와도
    const t = await boot(BLANK, () => J({ vn: { on: true, names: { rose: '로즈' }, bg: { pattern: 'bg.{place}.{time}', places: {} } } }));
    const order = t.all((e) => String(e.className).includes('sce-feature-request') || String(e.className).includes('sce-feature-list')).map((e) => e.className); ck('★ 이름 칸이 단추보다 위다', order.length === 2 && /request/.test(order[0]), J(order));
    await t.press('VN 무대'); const s = t.ed.getSchema();
    ck('★ 가진 배경은 장소 표에 전부 — 빈 표로 끝나지 않는다', J(s.vn.bg.places) === '{"home":"home","forest":"forest","lake":"lake"}' && s.vars.some((v) => v.id === s.vn.bg.placeVar && v.enum.length === 3), J(s.vn.bg));
    ck('이름을 바꾸는 법을 알려 준다 · AI에게 표를 채우라고 한다', /home은 산장/.test(t.text()) && /빠짐없이 표에/.test(t.asked[0]) && !/그 표는 비워 두세요/.test(t.asked[0]), '');
    ck('가진 표정만 쓰라고 목록을 준다', /감정: default · smile/.test(t.asked[0]) && /있는 표정만/.test(t.asked[0]), '');
    // ④ 나중에 이름을 바꾸면
    s.vars.find((v) => v.id === 'place').init = 'lake';
    const u = await boot(s, (n) => (n === 1 ? J(ASK) : GOOD)); await u.write('sce-ai-request', LINE); await u.press('수정안 생성'); await u.press('VN 무대 맡기기');
    ck('사라지는 이름이 있으면 먼저 물어본다', !!u.btn('그래도 적용'), u.text().slice(-400)); await u.press('그래도 적용'); const z = u.ed.getSchema(), v = z.vars.find((x) => x.id === z.vn.bg.placeVar);
    ck('★ 장소 변수의 선택지도 따라간다 — 처음 장소는 같은 그림으로', J(v.enum) === '["산장","숲길","호수"]' && v.init === '호수' && z.vars.filter((x) => /^place/.test(x.id)).length === 1, J(v)); ck('AI가 빠뜨린 시간 낱말도 이어진다 — 밤 그림이 안 사라진다', J(z.vn.bg.times) === J(s.vn.bg.times) && s.vn.bg.times.length === 2, J(z.vn.bg)); ck('검증도 넘는다', validateSchema(z).ok && /✅ VN 무대/.test(u.text()), J(validateSchema(z).errors));
  }
  {   // 반영을 눌러야 드러나던 오류 — 보여 주기 전에 고치게 한다 (진짜 모델이 즉시 처리 단추에 rand를 썼고, 뒤에 맡길 일까지 다 막혔다)
    const bad = { patchVersion: 1, add: { vars: [{ id: 'fans', label: '구독자', type: 'int', init: 0 }], actions: [{ id: 'end', label: '종료', mode: 'oneshot', instant: true, effects: [{ set: 'fans', expr: 'fans + rand(1, 5)' }] }] }, ...ASK }, ok = JSON.parse(J(bad)); ok.add.actions[0].effects[0].expr = 'fans + 3';
    for (const [name, go] of [['창작', async (t) => { await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); }], ['대화', async (t) => { await t.press('💬 대화'); await t.write('sce-chat-input', 'x'); await t.press('정리해서 반영'); }]]) {
      const t = await boot(STUCK, (n) => J(n === 1 ? bad : ok)); await go(t);
      ck(`★ ${name} — 넣어 보고 걸리면 까닭을 붙여 한 번 더 시킨다`, t.asked.length === 2 && /rand\(\)를 못 씁니다/.test(t.asked[1]) && !/rand\(\)를 못 씁니다/.test(t.text()), J([t.asked.length, t.asked[1]?.slice(-300)]));
      const u = await boot(STUCK, () => J(bad)); await go(u); ck(`${name} — 두 번째도 걸리면 버리지 않고 오류와 함께 보여 준다`, u.asked.length === 2 && /rand\(\)를 못 씁니다/.test(u.text()) && /구독자/.test(u.text()), u.text().slice(-500));
    }
    const TIME = { time: { start: '2026-03-02 17:00', advance: 'explicit', expose: ['date', 'clock', 'hour'] } }, t = await boot(STUCK, (n) => J(n === 1 ? { asks: [{ tab: 'time', want: '저녁 시작' }] } : TIME)); await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); await t.press('시간 체계 맡기기'); const s = t.ed.getSchema(), v = validateSchema(s);
    ck('★ 시간 체계를 맡기면 시간이 흐를 입구까지', s.vars.some((x) => x.id === 'skip_min') && s.vars.some((x) => x.id === 'skip_day') && /\{date\} \{clock\}/.test(s.promptState.template) && v.ok && !v.warnings.some((w) => /멈춥니다/.test(w.msg)), J([s.vars, s.promptState, v.warnings]));
  }
  {   // 시계를 먼저 맡기고 VN을 나중에 — 시간 낱말이 비면 bg.lake.night를 못 찾는다
    const clocked = JSON.parse(J(STUCK)); clocked.time = { start: '2026-03-02 17:00', advance: 'explicit', expose: ['clock', 'hour'] };
    const t = await boot(clocked, (n) => (n === 1 ? J(ASK) : GOOD)); await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); await t.press('VN 무대 맡기기'); const s = t.ed.getSchema();
    ck('★ 시계가 이미 있으면 낮밤 낱말만 잇는다', s.vn.bg.times?.length === 2 && s.time.start === '2026-03-02 17:00', J([s.vn.bg, s.time]));
  }
  {   // 제작자가 손수 지은 장소 변수는 안 건드린다
    const own = JSON.parse(J(STUCK)); own.vars = [{ id: 'loc', label: '위치', type: 'enum', init: '방', enum: ['방', '마당', '숲'] }]; own.vn.bg = { placeVar: 'loc', places: { 방: 'home', 숲: 'forest' } };
    const t = await boot(own, (n) => (n === 1 ? J(ASK) : J({ vn: { ...own.vn, bg: { placeVar: 'loc', places: { 방: 'home', 숲: 'forest', 마당: 'lake' } } } }))); await t.write('sce-ai-request', 'x'); await t.press('수정안 생성'); await t.press('VN 무대 맡기기');
    ck('손수 지은 선택지는 그대로', J(t.ed.getSchema().vars[0].enum) === '["방","마당","숲"]', J(t.ed.getSchema().vars));
  }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
