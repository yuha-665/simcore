const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.56.0 🎬 VN을 처음 붙이는 길 — 빈 봇에서 "비주얼 노벨처럼 만들어 줘"라고 시키면 그림도 VN도 없는 봇이 말없이 왔다 (2026-12-24, 진짜 모델로 확인).
//   ① AI가 카드의 그림 이름을 안다   ② [VN 무대] 카드 하나로 팩까지   ③ VN을 켜면 대사마다 그림   ④ 빠진 것은 말해 준다
const fs = require('fs'), src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8'), J = JSON.stringify;
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, A = SC.require('assets'), E = SC.require('editor'), { validateSchema } = SC.require('validate');
let pass = 0, fail = 0; const ck = (n, ok, x = '') => { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? pass++ : fail++; };

// ── ① 이름 묶기 ──
const open = (line) => { const sep = /[.]/.test(line) ? '.' : '_'; let out = ['']; for (const [i, c] of line.split(/(?<![\[·] ?)[._](?![^\[]*\])/).entries()) { const v = c.startsWith('[') ? c.slice(1, -1).split(' · ') : [c]; out = out.flatMap((a) => v.map((b) => (i ? a + sep : '') + b)); } return out; };
{
  const names = ['rose.default', 'rose.smile.1', 'rose.smile.2', 'viola.default', 'viola.smile.webp', 'bg.home', ...['lake', 'forest_trail'].flatMap((p) => ['day', 'night'].map((t) => `bg.${p}.${t}`)), 'se_pop', 'se_sigh', 'cover'];
  const d = A.assetDigest(names), lines = d.text.split('\n'), back = lines.flatMap(open).sort();
  const want = [...new Set(names.map((n) => n.replace(/\.webp$/, '').replace(/\.\d$/, '')))].sort();
  ck('★ 풀면 원래 이름과 정확히 같다 — 없는 이름을 만들지 않는다', J(back) === J(want), J([lines, back]));
  ck('한 칸만 다른 이름은 한 줄로', lines.includes('[rose · viola].[default · smile]') && lines.includes('bg.[lake · forest_trail].[day · night]') && lines.length === 5, d.text);
  ck('몇 개인지 — 번호는 뗀 수', d.count === want.length, d.count);
  ck('비면 빈 글', A.assetDigest([]).text === '' && A.assetDigest(null).count === 0, '');
  const hole = A.assetDigest(['a.x', 'a.y', 'b.x']); ck('★ 빠진 조합(b.y)이 있으면 묶지 않는다', J(hole.text.split('\n').flatMap(open).sort()) === J(['a.x', 'a.y', 'b.x']), hole.text);
  const many = A.assetDigest(Array.from({ length: 3000 }, (_, i) => `p${i}.q${i}`), 2000); ck('길면 자르고 몇 개 남았는지 적는다', Buffer.byteLength(many.text) < 2100 && /이름 \d+개 더/.test(many.text), many.text.slice(-60));
}

// ── 편집기 — 가짜 DOM에서 진짜로 누른다 ──
const kit = fs.readFileSync(__P('test-featuremap.js'), 'utf8');
const K = new Function('E', kit.slice(kit.indexOf('function makeDom()'), kit.indexOf('/** 진짜 편집기에서')) + '\nreturn { boot, findAll, settle };')(E);
const NAMES = ['rose.default', 'rose.smile', 'viola.default', 'viola.smile', 'bg.home', 'bg.lake.day', 'bg.lake.night'];
async function boot(schema, { names = NAMES, reply } = {}) {
  K.boot(); const asked = [], root = document.createElement('div');
  const ed = E.createSchemaEditor(root, JSON.parse(J(schema)), { onChange: () => {}, ai: {
    generate: async (p) => { asked.push(typeof p === 'string' ? p : p.system); return reply(asked.length, p); },
    getBotContext: async () => ({ name: '눈 오는 산장', desc: '산장 이야기', lore: [], pics: A.assetDigest(names) }),
    getGenModel: async () => ({ choice: 'aux', staticId: '' }), setGenModel: async () => {}, getModelIds: async () => null, loadChats: async () => null, saveChats: async () => {},
    getAssetSources: async () => ({ sources: names.length ? [{ label: '캐릭터', names }] : [], moduleOff: true }), getAssetNames: async () => names,
  } });
  const btn = (t) => K.findAll(root, (e) => e.tagName === 'BUTTON' && e.textContent.includes(t))[0];
  await K.settle();
  return { ed, root, asked, btn, text: () => root.textContent || '', area: () => K.findAll(root, (e) => e.className === 'sce-ai-request')[0],
    press: async (t) => { const b = btn(t); if (!b) throw new Error('단추 없음: ' + t); b.click(); for (let i = 0; i < 6; i++) await K.settle(); } };
}
const BLANK = () => ({ simcore: '0.1', meta: { name: '새 시뮬레이션' }, vars: [], statusUI: { mode: 'auto', groups: [] } });
const VN = J({ vn: { on: true, names: { rose: '로제', viola: '비올라' }, bg: { places: { 호수: 'lake', 산장: 'home' } } } });

(async () => {
  {   // ② 빈 봇에서 카드 하나로
    const t = await boot(BLANK(), { reply: () => VN });
    ck('★ 빈 봇에도 [VN 무대] 카드가 뜬다 — 그것 하나만', !!t.btn('VN 무대') && !t.btn('스킬트리'), t.text().slice(0, 200));
    await t.press('VN 무대'); const s = t.ed.getSchema();
    ck('★ 한 번 눌러 그림 팩과 VN이 같이 생긴다', s.assets?.packs?.length === 1 && J(s.assets.packs[0].slots.map((x) => x.values)) === J([['rose', 'viola'], ['default', 'smile']]) && s.vn?.on === true, J([s.assets, s.vn]));
    ck('★ 그림은 대사마다 — 본문 AI가 고른다', s.assets.by === 'main' && /말할 때마다/.test(s.assets.packs[0].usage || ''), J(s.assets));
    ck('기본 표정이 폴백으로 들어간다', s.assets.packs[0].slots[1].fallback === 'default', J(s.assets.packs[0].slots[1]));
    ck('배경 이름을 AI에게 보낸다', /bg\.lake\.night/.test(t.asked[0]), '');
    ck('다음에 누를 곳을 알려 준다', /\[지금 적용\]/.test(t.text()), t.text().slice(-400));
    const v = s.vars.find((x) => x.id === s.vn.bg.placeVar);
    ck('★ 배경이 있으면 장소를 기억할 변수도 — 없으면 배경이 영영 안 뜬다', v?.type === 'enum' && J(v.enum) === '["호수","산장"]' && v.init === '호수' && s.updater.allow.some((x) => x.id === v.id) && s.promptState.template.includes(`{${v.id}}`) && /장소/.test(t.text()), J([v, s.vn.bg, s.updater, s.promptState]));
    ck('★ 낮 그림과 밤 그림이 있으면 시계도 — 없으면 늘 한 장만 나온다', J(s.vn.bg.times) === '[{"word":"night","when":"hour >= 19 or hour < 5"},{"word":"day","when":"true"}]' && s.time?.expose.includes('hour') && ['skip_min', 'skip_day'].every((id) => s.vars.some((x) => x.id === id && x.quiet) && s.updater.allow.some((x) => x.id === id)) && s.promptState.template.includes('{clock}') && /시계/.test(t.text()), J([s.vn.bg, s.time, s.vars.map((x) => x.id)]));
    ck('★ 상태창에 장소와 시각이 보이고, 이름은 캐릭터 이름을 따른다', J(s.statusUI.groups) === J([{ label: '지금', items: [{ var: 'place' }, { var: 'clock', label: '시각' }] }]) && s.meta.name === '눈 오는 산장', J([s.statusUI, s.meta]));
    ck('이야기와 어긋날 날짜는 AI에게 안 보낸다', !/\{date\}/.test(s.promptState.template) && !s.time.expose.includes('date'), J(s.time));
    ck('만든 봇은 검증을 경고 없이 넘는다', validateSchema(s).ok && !validateSchema(s).warnings.some((w) => /vn|assets|time/.test(w.path)), J([validateSchema(s).errors, validateSchema(s).warnings]));
    ck('만든 뒤엔 다른 카드도 뜬다', !!t.btn('스킬트리'), '');
  }
  {   // 그림이 없을 때
    const t = await boot(BLANK(), { names: [], reply: () => VN }); await t.press('VN 무대');
    ck('★ 카드에 그림이 없으면 AI를 부르지 않고 이름 붙이는 법을 말한다', t.asked.length === 0 && /추가 에셋/.test(t.text()) && /rose\.smile/.test(t.text()), t.text().slice(0, 900));
    const b = await boot(BLANK(), { names: ['bg.lake.day', 'bg.home'], reply: () => VN }); await b.press('VN 무대');
    ck('배경만 있어도 인물 그림을 달라고 한다', b.asked.length === 0 && !b.ed.getSchema().assets?.packs?.length, J(b.ed.getSchema().assets));
  }
  for (const names of [['rose.smile'], ['rose.smile.1', 'rose.smile.2']]) {   // 한 장만 올려 보는 사람
    const t = await boot(BLANK(), { names, reply: () => J({ vn: { on: true, names: { rose: '로제' } } }) }); await t.press('VN 무대'); const s = t.ed.getSchema();
    ck(`한 사람 한 표정(${names.join(', ')})이어도 된다`, J(s.assets?.packs?.[0]?.slots.map((x) => x.values)) === J([['rose'], ['smile']]) && s.vn?.on === true, J(s.assets));
  }
  {   // 제작자가 이미 정한 것은 안 건드린다
    const pack = { id: 'mine', format: '<img="{name}">', sep: '.', slots: [{ id: 'who', values: ['rose', 'viola'] }, { id: 'emo', values: ['default'] }] };
    const t = await boot({ ...BLANK(), assets: { by: 'aux_flow', packs: [pack] } }, { reply: () => VN }); await t.press('VN 무대'); const s = t.ed.getSchema();
    ck('★ 삽입 주체를 고른 봇은 그대로 둔다', s.assets.by === 'aux_flow' && s.assets.packs.length === 1 && !s.assets.packs[0].usage, J(s.assets));
    const w = validateSchema({ ...s, assets: { ...s.assets, by: 'aux' } }).warnings.map((x) => x.msg).join('|');
    ck('맨 앞 1장으로 두면 검증이 까닭을 말한다', /대사마다/.test(w), w);
    ck('여러 장 · 메인이면 말하지 않는다', !validateSchema(s).warnings.some((x) => /대사마다/.test(x.msg)), '');
  }
  {   // 장소 변수가 이미 있거나, 배경 표가 비었으면 안 만든다
    const base = { ...BLANK(), meta: { name: '내 봇' }, statusUI: { mode: 'auto', groups: [{ label: '내 것', items: [{ var: 'loc' }] }] }, vars: [{ id: 'loc', label: '있는 곳', type: 'enum', init: '호수', enum: ['호수', '산장'] }, { id: 'place', label: '등수', type: 'int', init: 1 }], updater: { allow: [{ id: 'loc' }] } };
    const spots = ['rose.default', 'rose.smile', 'bg.home', 'bg.lake'], own = await boot(base, { names: spots, reply: () => J({ vn: { on: true, bg: { placeVar: 'loc', places: { 호수: 'lake' } } } }) }); await own.press('VN 무대');
    ck('장소 변수를 정한 봇은 그대로', own.ed.getSchema().vars.length === 2 && own.ed.getSchema().vn.bg.placeVar === 'loc', J(own.ed.getSchema().vars));
    const clash = await boot({ ...base, statusUI: { mode: 'auto', groups: [] }, vars: base.vars.slice(1), updater: { allow: [] } }, { names: spots, reply: () => VN }); await clash.press('VN 무대'); const c = clash.ed.getSchema();
    ck('이름이 겹치면 다른 이름으로', c.vars.length === 2 && c.vn.bg.placeVar === 'place2' && c.vars[1].id === 'place2' && validateSchema(c).ok, J([c.vars, validateSchema(c).errors]));
    const none = await boot(BLANK(), { names: ['rose.default', 'rose.smile'], reply: () => J({ vn: { on: true, names: { rose: '로제' } } }) }); await none.press('VN 무대');
    ck('배경이 없으면 변수도 없고, 빈 상태창은 끈다', !none.ed.getSchema().vars.length && none.ed.getSchema().statusUI.mode === 'off' && validateSchema(none.ed.getSchema()).ok, J([none.ed.getSchema().vars, none.ed.getSchema().statusUI]));
    ck('상태창이 이미 있는 봇은 안 건드린다', J(own.ed.getSchema().statusUI.groups) === '[{"label":"내 것","items":[{"var":"loc"}]}]' && own.ed.getSchema().meta.name === '내 봇', J([own.ed.getSchema().statusUI, own.ed.getSchema().meta]));
  }
  {   // 시계 — 필요할 때만
    const at = async (names, extra = {}, vn = { on: true, bg: { places: { 호수: 'lake' } } }) => { const t = await boot({ ...BLANK(), ...extra }, { names: ['rose.default', 'rose.smile', ...names], reply: () => J({ vn }) }); await t.press('VN 무대'); return t.ed.getSchema(); };
    const day = await at(['bg.lake.day']); ck('낮 그림뿐이면 시계 없이 낮으로', !day.time && J(day.vn.bg.times) === '[{"word":"day","when":"true"}]' && !validateSchema(day).warnings.some((w) => /hour/.test(w.msg)), J([day.vn.bg, validateSchema(day).warnings]));
    const three = await at(['bg.lake.day', 'bg.lake.evening', 'bg.lake.night']); ck('저녁도 있으면 셋', J(three.vn.bg.times.map((x) => x.word)) === '["night","evening","day"]', J(three.vn.bg.times));
    const own = await at(['bg.lake.day', 'bg.lake.night'], { time: { start: '2030-05-05 10:00', advance: 'explicit', expose: ['hour'] }, vars: [{ id: 'skip_min', label: '분', type: 'int', init: 0, min: 0, max: 60 }], updater: { allow: [{ id: 'skip_min' }] } }, { on: true, bg: { places: { 호수: 'lake' }, times: [{ word: 'day', when: 'true' }] } });
    ck('시간 체계가 있는 봇은 안 건드린다', own.time.start === '2030-05-05 10:00' && own.vn.bg.times.length === 1 && own.vars.filter((v) => v.id === 'skip_min').length === 1, J([own.time, own.vn.bg]));
  }
  {   // 대화가 지금 VN 설정을 안다 — 못 보면 "시간대 변수를 만들라"는 틀린 답이 나온다 (진짜 모델로 확인)
    const s = { ...BLANK(), vars: [{ id: 'place', label: '장소', type: 'enum', init: '호수', enum: ['호수'] }], assets: { by: 'main', packs: [{ id: 'p', format: '<img="{name}">', sep: '.', slots: [{ id: 'who', values: ['rose', 'viola'] }, { id: 'emo', values: ['default', 'smile'] }] }] }, vn: { on: true, css: '.비밀{}', names: { rose: '로제' }, bg: { pattern: 'bg.{place}.{time}', placeVar: 'place', places: { 호수: 'lake' }, times: [{ word: 'night', when: 'hour >= 19' }] } } };
    const t = await boot(s, { reply: () => '{"note":"[시간] 탭"}' }), a = t.area(); a.value = '밤 배경'; a.oninput?.({}); await t.press('수정안 생성');
    const p = t.asked[0], line = p.split('\n').find((l) => l.startsWith('- **VN 무대**: ')) || '';
    ck('★ 현황에 이름표 · 장소 · 시간 낱말과 장소 변수가 실린다', /"호수":"lake"/.test(line) && /hour >= 19/.test(line) && /"rose":"로제"/.test(line) && /`place` \*\*remove 금지/.test(line) && !line.includes('비밀'), line);
    ck('★ 낮밤은 시간 체계가 정한다고 적는다 · VN을 맡기면 같이 켜진다 (v1.57.1)', /시간 체계[^.]*꺼짐/.test(line) && /시간 체계를 켜고/.test(line) && /맡길 때 같이 켜집니다/.test(line), line);
    ck('그림 팩에 누가 있는지도', /`p`\(rose · viola\)/.test(p), '');
  }
  {   // ① ④ 한 문장으로 전부
    const full = { ...BLANK(), vars: [{ id: 'love', label: '호감', type: 'int', init: 0 }], updater: { allow: [{ id: 'love' }] }, note: '그림 이름을 몰라 VN은 뺐어요.' };
    const t = await boot(BLANK(), { reply: () => J(full) }); const a = t.area(); a.value = '이 봇을 비주얼 노벨처럼 만들어 줘'; a.oninput?.({}); await t.press('작업본 생성');
    ck('★ 카드의 그림 이름이 요청에 실린다', t.asked[0].includes('[rose · viola].[default · smile]') && t.asked[0].includes('카드에 있는 그림'), '');
    ck('비주얼 노벨이면 둘을 같이 만들라고 적혀 있다', /비주얼 노벨[^\n]*`assets`[^\n]*`vn`/.test(t.asked[0]), '');
    ck('★ AI의 말(note)이 보이고, 부탁한 VN이 빠졌다고 알린다', t.text().includes('그림 이름을 몰라 VN은 뺐어요') && /VN 무대가 빠졌어요/.test(t.text()), t.text().slice(0, 1500));
    await t.press('편집기에 넣기'); ck('note는 작업본에 안 들어간다', !('note' in t.ed.getSchema()), '');
  }
  {
    const full = { ...BLANK(), assets: { packs: [{ id: 'p', format: '<img="{name}">', sep: '.', slots: [{ id: 'who', values: ['rose'] }, { id: 'emo', values: ['default'], fallback: 'default' }] }] }, vn: { on: true, names: { rose: '로제' } } };
    const t = await boot(BLANK(), { reply: () => J(full) }); const a = t.area(); a.value = 'VN으로 만들어 줘'; a.oninput?.({}); await t.press('작업본 생성');
    ck('도착 줄에 그림 팩과 VN이 보인다', /그림 팩 1/.test(t.text()) && /VN 무대 켬/.test(t.text()) && !/빠졌어요/.test(t.text()), t.text().slice(0, 1200));
    await t.press('편집기에 넣기'); ck('이 길로 와도 대사마다 그림', t.ed.getSchema().assets.by === 'main', J(t.ed.getSchema().assets));
  }
  const ad = src.slice(src.indexOf('async function getBotContextForEditor'), src.indexOf('async function getBotContextForEditor') + 2200);
  ck('어댑터가 그림 이름을 건넨다 — 권한을 새로 묻지 않고', /assetDigest\(/.test(ad) && /getAssetSources\(false\)/.test(ad), '');
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
