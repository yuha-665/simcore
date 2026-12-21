// 바이오로이드 타이쿤 — 스키마 생성기 겸 자체 시험
// 설계: docs/design-바이오로이드-타이쿤.md §6.4 · 계획: docs/plans/2026-12-22-바이오로이드-봇-스키마.md
//
//   node 바이오로이드/list-assets.js   → 에셋-이름.json (그림 폴더가 있는 이 PC에서만 — 그림을 다시 정리했을 때)
//   node 바이오로이드/tycoon-vars.js   → 바이오로이드-스키마.json (❗가 하나라도 있으면 쓰지 않는다)
//
// 숫자는 시스템, 묘사는 LLM — 생산·재고·돈은 🌙 하루 마감과 통신판매 버튼의 효과식만 움직인다.
const fs = require('fs');
const __P = (...p) => require('path').resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const { validateSchema } = SC.require('validate');
const assetsMod = SC.require('assets');
const engine = SC.require('engine');
const { seededRng } = SC.require('rng');

let bad = 0;
const ok = (name, cond, got = '') => {
  console.log(`  ${cond ? '✓' : '❗'} ${name}${got !== '' && got != null ? ' → ' + got : ''}`);
  if (!cond) bad++;
};
const J = (x) => JSON.stringify(x);

// ── 그림 이름 — list-assets.js가 뽑은 목록 (번호 붙은 파일 이름 그대로) ──
const NAMES = JSON.parse(fs.readFileSync(__P('에셋-이름.json'), 'utf8'));
const PREFIX = 'azki.nude.';
const baseOf = (n) => (assetsMod.variantOf(n)?.base ?? n);
// 팩 값 = 번호 뗀 이름에서 인물·의상 칸을 뗀 것. 장면은 단계까지 한 값(cowgirl.hard) — 행위마다 있는 단계가 달라서(§6.4)
const valuesOf = (list) => [...new Set(list.map(baseOf))].map((b) => b.slice(PREFIX.length));
const FACE_VALUES = valuesOf(NAMES.face);
const SCENE_VALUES = valuesOf(NAMES.scene);

// ═══ 스키마 ═══
const S = {
  simcore: '0.1',
  meta: { name: '바이오로이드 타이쿤' },
  vars: [],
};

// ═══ 에셋 팩 (작업 1) — 메인이 글 속에 태그를 쓴다. 메인 방식은 심코어가 이름을 고쳐 주지 않고 값 목록만 준다 ═══
// 그래서 장면 값은 행위와 단계를 한 값으로 묶었다 — 따로 고르게 하면 없는 조합(deep_kiss.cum)을 쓴다.
// 대체 값(fallback)은 보조 방식·검증용 — 칸이 통째로 비어 그림이 사라지는 일을 막는다.
S.assets = {
  by: 'main',
  packs: [
    {
      id: 'azki_face',
      source: '아즈키 감정 (심코어) — 바이오로이드/에셋-이름.json',
      sep: '.', format: '<img="{name}">',
      usage: '아즈키가 등장하거나 말할 때마다 그 대화문 앞에 1장 — 지금 표정으로. 못 고르겠으면 default.',
      slots: [
        { id: 'who', label: '인물', values: ['azki'] },
        { id: 'outfit', label: '의상', values: ['nude'], fallback: 'nude' },
        { id: 'emotion', label: '표정', values: FACE_VALUES, fallback: 'default' },
      ],
    },
    {
      id: 'azki_scene',
      source: '아즈키 NSFW (심코어) — 바이오로이드/에셋-이름.json',
      sep: '.', format: '<img="{name}">',
      // §7 쓰임새 — 생산 품목마다 맞는 그림. 200자 안(검증)
      usage: '생산·관계 장면이면 표정 대신 그 행위 1장. 생산: 우유 hand_milking·nipples_*, 꿀 female_ejaculation·masturbation, '
        + '식수 pee, 연료 bowel_movements, 술 alcohol. 단계(normal·hard·cum)는 장면 강도대로.',
      slots: [
        { id: 'who', label: '인물', values: ['azki'] },
        { id: 'outfit', label: '의상', values: ['nude'], fallback: 'nude' },
        { id: 'act', label: '행위', values: SCENE_VALUES, fallback: 'pillow_talking' },
      ],
    },
  ],
};

// ═══ 턴 도우미 (작업 2부터) ═══
let turnNo = 0;
/** 새 판 — 설정 턴을 건너뛴 시작 상태에 값을 얹는다 */
function fresh(schema, vars = {}) {
  const st = engine.initState(schema);
  st.meta.setupDone = true;
  Object.assign(st.vars, vars);
  return st;
}
/** 한 턴 — 버튼 무장 · ⏩ 걸기 → 전송 → 응답(보조 변화 changes · 하루 넘김 신고 dayPassed) */
function turn(schema, st, { arm = [], ff = false, changes = {}, dayPassed = false } = {}) {
  let s = st;
  for (const id of arm) {
    const r = engine.toggleAction(schema, s, id);
    if (!r.armed) throw new Error(`${id} 못 걸음: ${r.blocked || '?'}`);
    s = r.state;
  }
  if (ff) {
    const r = engine.armFastForward(schema, s, true);
    if (!r.armed) throw new Error(`⏩ 못 걸음: ${r.blocked || '?'}`);
    s = r.state;
  }
  const n = turnNo++;
  const send = engine.sendPhase(schema, s, { rng: seededRng('tycoon', n, 's') });
  const out = engine.outputPhase(schema, send.state, changes, {}, { rng: seededRng('tycoon', n, 'o'), dayPassed });
  return { send, state: out.state };
}

// ═══ 시험 ═══
console.log('━━ 에셋 팩 ━━');
{
  const v = validateSchema(S);
  ok('검증 오류 0', v.errors.length === 0, v.errors.length ? J(v.errors.slice(0, 3)) : `경고 ${v.warnings.length}`);
  const nameSet = assetsMod.assetNameSet([...NAMES.face, ...NAMES.scene]);
  const pack = (id) => (S.assets?.packs || []).find((p) => p.id === id);
  const slotValues = (p, id) => (p?.slots || []).find((s) => s.id === id)?.values || [];
  // 조합은 엔진이 태그를 만드는 길(composeName) 그대로
  const faceNames = slotValues(pack('azki_face'), 'emotion')
    .map((e) => assetsMod.composeName(pack('azki_face'), { who: 'azki', outfit: 'nude', emotion: e }));
  const sceneNames = slotValues(pack('azki_scene'), 'act')
    .map((a) => assetsMod.composeName(pack('azki_scene'), { who: 'azki', outfit: 'nude', act: a }));
  const has = (n) => !!n && nameSet.has(n);
  ok('표정 팩 값 32개 전부 실존', faceNames.length === 32 && faceNames.every(has), `${faceNames.filter(has).length}/${faceNames.length}`);
  ok('장면 팩 값 73개 전부 실존', sceneNames.length === 73 && sceneNames.every(has), `${sceneNames.filter(has).length}/${sceneNames.length}`);
  const bases = new Set([...NAMES.face, ...NAMES.scene].map(baseOf));
  const combos = new Set([...faceNames, ...sceneNames]);
  const orphans = [...bases].filter((b) => !combos.has(b));
  ok('폴더 그림 이름이 다 어느 팩 값', bases.size === 105 && orphans.length === 0, orphans.length ? orphans.slice(0, 5).join(', ') : `${bases.size}개`);
  const vbad = assetsMod.variantGroups([...NAMES.face, ...NAMES.scene]).filter((g) => g.wider.length || g.shadowed);
  ok('번호 무리 경고 0 (자릿수·번호 없는 같은 이름)', vbad.length === 0, vbad.map((g) => g.base).slice(0, 5).join(', '));
}

if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
fs.writeFileSync(__P('바이오로이드-스키마.json'), JSON.stringify(S, null, 2) + '\n');
console.log(`\n저장: 바이오로이드-스키마.json (${(fs.statSync(__P('바이오로이드-스키마.json')).size / 1024).toFixed(1)}KB)`);
