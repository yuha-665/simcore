const __P = (...p) => require('path').resolve(__dirname, ...p);
// 에셋 슬롯/팩 코어 — 검증·라우팅·조합·실존 대조·폴백 사다리·두 모드 지시문
// (설계: docs/design-에셋-슬롯.md — 1단계: 순수 로직, UI·배선 없음)
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const AS = SC.require('assets');
const { validateSchema } = SC.require('validate');
const { compile } = SC.require('expr');

const R = []; const ck = (n, c, x = '') => R.push([c, n, x]);

// v1.2.2 회귀 — 편집기가 모듈 팩(origin:'module')을 편집 가능한 척 보여줬다:
// 저장이 걸러내고 [다시 읽기]가 매니페스트로 덮어써 "대조 해제가 자꾸 되살아남" (실사고).
ck('편집기 — 모듈 팩은 읽기 전용 카드', src.includes('모듈에서 온 팩이라 여기서는 못 고칩니다')
  && src.includes('"verify": false 를 직접 넣고'), '');

// v1.2.3 회귀 — 설치 재로드(ask=false 스캔)가 모듈 팩을 잃으면 by:'main' 주입이 통째로
// 침묵 (실사고: "메인으로 해도 태그 안 나옴"). 설치 후 권한 팝업 허용 재스캔 + sig가
// 모듈 팩을 걷어내고 비교하는지.
ck('설치 후 모듈 팩 재스캔 (ask=true)', src.includes("parsed?.assets?.moduleManifests === true")
  && src.includes('await scanModulePacks(true);'), '');
ck('sig 비교는 모듈 팩 제외', src.includes("c.assets.packs.filter((p) => !p || p.origin !== 'module')"), '');

// v1.2.4 — 실행 중 실황 진단줄: 작업본이 아니라 설치·병합된 스키마 기준으로
// 삽입 주체·팩 수·메인 주입문 크기를 보여줘 "왜 안 나오지"를 실측으로 가른다
ck('에셋 주입 실황 훅 (어댑터)', src.includes('getAssetInjection: () => {')
  && src.includes('mainText = assetsMod.mainInjectionText(schema, lookup);'), '');
ck('에셋 탭 실황 진단줄 (편집기)', src.includes('지금 실행 중: 삽입 주체')
  && src.includes('저장(설치)해야 반영돼요') && src.includes('메인 주입문 0자'), '');
// v1.5.2 — 실황줄(자, 현재 상태)과 비용 칸(토큰, 게이트 닫힘)의 숫자가 달라 문의가 왔다.
// 같은 줄에 자·토큰을 같이 적고 기준 차이를 밝힌다 + 조건이 닫힌 팩을 표시한다.
ck('실황줄에 자·토큰 병기 + 기준 차이 설명', src.includes('자 ≈ ${estTokens(live.mainText)} tok')
  && src.includes('아래 비용 칸은 게이트를 닫은 최소치라 더 작습니다'), '');
ck('조건 닫힌 팩 표시', src.includes("'(조건 닫힘)'"), '');
// v1.2.5 — 진단줄이 그리드 셀로 흘러들어 셀렉트가 짜부라짐 (스샷 실사고) → 전폭 행 고정
ck('진단줄은 전폭 행 (그리드 셀 침범 금지)', src.includes('sce-assets-live')
  && src.includes('.sce .sce-assets-live { grid-column:1 / -1;'), '');

// 간이 lookup — 엔진 makeLookup 대역 (게이트 평가용)
const mkLookup = (vars) => (name) => {
  if (!(name in vars)) throw new Error(`unknown var ${name}`);
  return vars[name];
};

// 실험대 — 맨션봇 축소판: 시뮬 팩(who 칸) + 성인 게이트 팩 + 단일 캐릭 모듈 팩(chars, 다른 방언)
const BASE = {
  simcore: '0.1', meta: { name: '에셋 실험대' },
  vars: [{ id: 'nsfw_on', label: '성인', type: 'bool', init: false }],
  statusUI: { mode: 'auto', groups: [] },
  assets: {
    by: 'aux',
    packs: [
      { id: 'mansion', source: '맨션봇', sep: '_', format: '<img="{name}">',
        slots: [
          { id: 'who', label: '인물', values: ['Hiromi', 'Seiko'] },
          { id: 'emo', label: '감정', values: ['angry', 'smile', 'neutral'], fallback: 'neutral' },
          { id: 'wear', label: '의상', optional: true, values: ['apron', 'coat'] },
        ] },
      { id: 'mansion_nsfw', source: '맨션봇', sep: '_', format: '<img="{name}">', when: 'nsfw_on',
        slots: [
          { id: 'who', values: ['Hiromi', 'Seiko'] },
          { id: 'emo', values: ['blush'] },
        ] },
      { id: 'noz', source: '노조미 모듈 v1.2', sep: '-', chars: ['Nozomi'],
        format: '<char-noz emotion="{emo}">',
        slots: [{ id: 'emo', label: '감정', values: ['happy', 'sad'] }] },
    ],
  },
};
const snap = () => JSON.parse(JSON.stringify(BASE));
const L = mkLookup({ nsfw_on: false });
const Lon = mkLookup({ nsfw_on: true });

// ── 검증 ──
{
  const v = validateSchema(BASE);
  ck('실험대 스키마 유효', v.ok, v.errors.map((e) => `${e.path}: ${e.msg}`).join(' / '));

  const noAssets = snap(); delete noAssets.assets;
  ck('★ assets 없으면 아무 영향 없음', validateSchema(noAssets).ok, '');

  const dup = snap(); dup.assets.packs[1].id = 'mansion';
  ck('중복 팩 id 거부', !validateSchema(dup).ok, '');

  const badFmt = snap(); badFmt.assets.packs[0].format = '<img="{nam}">';
  ck('★ format의 정체불명 자리표시자 거부', !validateSchema(badFmt).ok, '');

  const noSlots = snap(); noSlots.assets.packs[0].slots = [];
  ck('칸 0개 거부', !validateSchema(noSlots).ok, '');

  const badWhen = snap(); badWhen.assets.packs[1].when = 'ghost_var > 3';
  ck('게이트 조건의 없는 변수 거부', !validateSchema(badWhen).ok, '');

  // 임포터가 "비워 둬라"를 ""로 내는 건 정상 — packOpen(항상 열림)과 같은 해석이어야 한다.
  // 실측: 검증기만 깐깐해서 "표현식 필요" 3연발로 변환 반영이 막혔다 (MIKU&BRS).
  const emptyWhen = snap(); emptyWhen.assets.packs[1].when = '';
  ck('★ 빈 when은 "항상 열림"으로 유효 (표현식 오류 아님)', validateSchema(emptyWhen).ok,
    validateSchema(emptyWhen).errors.map((e) => e.msg).join('/'));

  // v0.79부터 문장이 둘이다 — 한 명이면 '먼저 선언된 팩이 우선', 여럿이면 팩 단위로 접은
  // '먼저 선언된 쪽이 담당하므로 … 안 쓰입니다'. 있고 없고를 재는 자리라 둘 다 잡는다.
  const isShadow = (w) => /먼저 선언된 (팩이 우선|쪽이 담당)/.test(w.msg);
  const overlap = snap(); overlap.assets.packs[2].chars = ['Hiromi'];
  const vo = validateSchema(overlap);
  ck('★ 인물 중복 담당은 경고 + 먼저 선언 우선 안내', vo.ok && vo.warnings.some(isShadow), '');

  // 게이트가 다른 변형 팩(성인/임신 패턴)의 인물 겹침은 의도된 공존 — 경고 없어야 한다.
  // BASE 자체가 그 패턴이다: mansion(상시)과 mansion_nsfw(when)가 같은 인물을 담당.
  ck('★ 게이트 다른 변형 팩 공존은 경고 없음 (성인/임신 변형 패턴)',
    !validateSchema(snap()).warnings.some(isShadow), '');
  const sameGate = snap(); sameGate.assets.packs[1].when = undefined; // nsfw 게이트 제거 → 진짜 충돌
  ck('게이트까지 같으면 여전히 경고', validateSchema(sameGate).warnings.some(isShadow), '');

  const orphan = snap(); delete orphan.assets.packs[2].chars;
  ck('담당 인물 없는 팩은 경고 (라우팅 불가)', validateSchema(orphan).warnings.some((w) => w.msg.includes('라우팅되지')), '');

  const noSrc = snap(); delete noSrc.assets.packs[2].source;
  ck('source 없으면 고아 경고', validateSchema(noSrc).warnings.some((w) => w.msg.includes('고아')), '');

  const badFb = snap(); badFb.assets.packs[0].slots[1].fallback = 'ghost';
  ck('values에 없는 fallback 경고', validateSchema(badFb).warnings.some((w) => w.msg.includes('fallback')), '');
}

// ── 게이트 ──
{
  const S = snap();
  ck('닫힌 게이트 팩 제외', AS.openPacks(S, L).map((p) => p.id).join(',') === 'mansion,noz', '');
  ck('★ 게이트 열리면 포함', AS.openPacks(S, Lon).map((p) => p.id).join(',') === 'mansion,mansion_nsfw,noz', '');
  ck('★ lookup 없으면 when 팩은 닫힘 (모르는 상태에서 성인 팩 안 엶)',
    AS.openPacks(S, null).map((p) => p.id).join(',') === 'mansion,noz', '');
  const off = snap(); off.assets.packs[0].enabled = false;
  ck('enabled:false 토글 제외 (삭제가 아니라 끄기)', !AS.openPacks(off, L).some((p) => p.id === 'mansion'), '');
}

// ── 라우팅 ──
{
  const S = snap();
  ck('who 칸 값으로 라우팅', AS.routePack(S, 'Hiromi', L)?.id === 'mansion', '');
  ck('★ chars 팩으로 라우팅 (단일 캐릭 모듈)', AS.routePack(S, 'Nozomi', L)?.id === 'noz', '');
  ck('모르는 인물은 null', AS.routePack(S, 'Ghost', L) === null, '');
  ck('who 없으면 null', AS.routePack(S, null, L) === null, '');
  const overlap = snap(); overlap.assets.packs[2].chars = ['Hiromi', 'Nozomi'];
  ck('★ 겹치면 먼저 선언된 팩 우선', AS.routePack(overlap, 'Hiromi', L)?.id === 'mansion', '');
  ck('게이트 닫힌 팩으로는 라우팅 안 됨 — blush는 nsfw 전용',
    AS.routePack(snap(), 'Hiromi', L)?.id === 'mansion', '');
}

// ── 조합·태그 ──
{
  const S = snap();
  const pk = S.assets.packs[0];
  ck('기본 조합', AS.composeName(pk, { who: 'Hiromi', emo: 'angry' }) === 'Hiromi_angry', '');
  ck('optional 칸 포함 조합', AS.composeName(pk, { who: 'Hiromi', emo: 'angry', wear: 'apron' }) === 'Hiromi_angry_apron', '');
  ck('★ 필수 칸 빠지면 조합 불가', AS.composeName(pk, { who: 'Hiromi' }) === null, '');
  ck('dropOptional은 값 있어도 뺌', AS.composeName(pk, { who: 'Hiromi', emo: 'angry', wear: 'apron' }, true) === 'Hiromi_angry', '');
  const noz = S.assets.packs[2];
  ck('팩마다 다른 구분자', AS.composeName(noz, { emo: 'happy' }) === 'happy', '');
  ck('{name} 태그', AS.renderTag(pk, 'Hiromi_angry', {}) === '<img="Hiromi_angry">', '');
  ck('★ 칸 자리표시자 방언 (모듈 규약 흡수)', AS.renderTag(noz, 'happy', { emo: 'happy' }) === '<char-noz emotion="happy">', '');
}

// ── 실존 대조 + 폴백 사다리 ──
{
  const S = snap();
  const assets = new Set(['Hiromi_angry', 'Hiromi_neutral', 'Hiromi_smile_apron', 'Seiko_neutral']);
  const r1 = AS.resolveImage(S, { who: 'Hiromi', emo: 'angry' }, assets, L);
  ck('① 정조합 적중', r1.ok && r1.name === 'Hiromi_angry' && !r1.demoted, JSON.stringify(r1));
  ck('태그까지 조립', r1.tag === '<img="Hiromi_angry">', r1.tag);

  const r2 = AS.resolveImage(S, { who: 'Hiromi', emo: 'smile', wear: 'coat' }, assets, L);
  ck('② 의상 조합이 없으면... 폴백 경로로 생존', r2.ok, JSON.stringify(r2));

  const r3 = AS.resolveImage(S, { who: 'Seiko', emo: 'angry' }, assets, L);
  ck('★ ③ 같은 인물의 폴백 감정으로 강등 (Seiko_angry 없음 → neutral)',
    r3.ok && r3.name === 'Seiko_neutral' && r3.demoted, JSON.stringify(r3));

  const r4 = AS.resolveImage(S, { who: 'Hiromi', emo: 'blush' }, assets, L);
  ck('게이트 닫힌 어휘는 폴백으로 강등돼 생존 (mansion 팩의 neutral)', r4.ok && r4.name === 'Hiromi_neutral' && r4.demoted, JSON.stringify(r4));

  const r5 = AS.resolveImage(S, { who: 'Ghost', emo: 'angry' }, assets, L);
  ck('담당 팩 없으면 no-pack', !r5.ok && r5.reason === 'no-pack', '');

  const empty = AS.resolveImage(S, { who: 'Seiko', emo: 'angry' }, new Set(), L);
  ck('★ 전부 실패면 삽입 생략 (깨진 이미지 0)', !empty.ok && empty.reason === 'no-asset', '');

  const noSet = AS.resolveImage(S, { who: 'Hiromi', emo: 'angry' }, null, L);
  ck('대조 불가 환경(Set 없음)은 정조합 그대로', noSet.ok && noSet.name === 'Hiromi_angry' && !noSet.demoted, '');

  // verify:false (v0.54.6) — 에셋이 모듈에 살아 이름을 못 읽는 환경. 부분 Set(캐릭터만)이
  // 모듈 조합을 전부 걸러버리는 사고를 팩 단위로 끈다.
  const nv = snap(); nv.assets.packs[0].verify = false;
  const rv = AS.resolveImage(nv, { who: 'Hiromi', emo: 'smile' }, assets, L);
  ck('★ verify:false 팩은 부분 Set에 걸러지지 않고 정조합 신뢰', rv.ok && rv.name === 'Hiromi_smile' && !rv.demoted, JSON.stringify(rv));
}

// ── main 주입문 (Σ 덧셈 + 게이트 절감 + 생략 지시) ──
{
  const S = snap(); S.assets.by = 'main';
  const t = AS.mainInjectionText(S, L);
  ck('★ 주입문에 어휘가 덧셈으로 실림', t.includes('Hiromi, Seiko') && t.includes('angry, smile, neutral'), '');
  ck('★ 닫힌 성인 팩은 통째로 빠짐 (최대 절감)', !t.includes('blush'), '');
  ck('게이트 열리면 실림', AS.mainInjectionText(S, Lon).includes('blush'), '');
  ck('모듈 방언 format 안내', t.includes('<char-noz'), '');
  ck('★ 확신 없으면 생략 지시 상시', t.includes('omit the tag'), '');
  ck('영어로 나감 (모델용 문구 규칙)', !/[가-힣]/.test(t), '');
  ck('aux 모드에서는 주입문 없음', AS.mainInjectionText(snap(), L) === '', '');
  const bare = { assets: { by: 'main', packs: [] } };
  ck('팩 없으면 빈 문자열', AS.mainInjectionText(bare, L) === '', '');

  // ── 공백 sep 포맷 줄 (v1.5.4 실사고) — ` ${sep} ` 패딩이 sep=' '에서 세 칸을 만들어
  // 모델이 <img="A   B   C">를 베꼈다. 얼헌 팩 5종 전부 sep=' '라 전부 죽었다.
  const SP = { assets: { by: 'main', packs: [{ id: 'wear', format: '<img="{name}">', sep: ' ',
    slots: [{ id: 'who', values: ['Go Eun-bi'] }, { id: 'outfit', values: ['Casual clothes 2-1'] },
      { id: 'emo', optional: true, values: ['scared'] }] }] } };
  const spLine = AS.mainInjectionText(SP, L).split('\n').find((l) => l.includes('name = '));
  ck('★ 공백 sep 포맷 줄은 한 칸 (who outfit [emo])', spLine.includes('name = who outfit [emo]'), spLine);
  ck('★ 포맷 줄 어디에도 연속 공백 본보기 없음', !/name = .*\S {2,}/.test(spLine), spLine);
  // 보이는 sep(_)은 종전대로 패딩 유지 — "who _ emo"가 구분자 안내로 읽힌다
  const US = { assets: { by: 'main', packs: [{ id: 'e', format: '<img="{name}">', sep: '_',
    slots: [{ id: 'who', values: ['A'] }, { id: 'emo', values: ['x'] }] }] } };
  ck('보이는 sep은 패딩 유지 (who _ emo)', AS.mainInjectionText(US, L).includes('name = who _ emo'), '');
}

// ── aux 지시 조각 (보조는 인물·감정만 — 팩 선택은 SimCore 몫) ──
{
  const S = snap();
  const spec = AS.auxImageSpec(S, L);
  ck('★ who 후보 = 열린 팩들의 담당 합집합', spec.whoValues.join(',') === 'Hiromi,Seiko,Nozomi', spec.whoValues.join(','));
  ck('감정 어휘 합집합 (칸 id 기준)', spec.slotIds.includes('emo') && spec.instruction.includes('happy'), '');
  ck('★ 팩 id는 지시에 안 나옴 (보조에게 팩을 고르게 하지 않는다)',
    !spec.instruction.includes('mansion') && !spec.instruction.includes('noz'), '');
  ck('닫힌 팩 어휘 제외', !spec.instruction.includes('blush'), '');
  ck('장면 초점 없으면 null 지시', spec.instruction.includes('"image": null'), '');
  ck('main 모드에서는 빈 스펙', AS.auxImageSpec({ assets: { by: 'main', packs: BASE.assets.packs } }, L).instruction === '', '');

  // ── 인물별 칸 구조 (v0.75) — "복잡해지면 안 돌아간다"의 원인 ────────────────
  // 팩이 둘 이상이고 칸 구성이 다르면, 평평한 합집합 지시는 거짓말이 된다: 보조는 그 인물에
  // 필요한 필수 칸을 모르고 빠뜨리고 → composeName null → 이미지가 통째로 사라진다.
  // 구조는 **라우팅되는 팩**이 정하고(composeName이 그 팩의 칸만 읽는다), 어휘는 그 인물을
  // 담당하는 열린 팩들의 합집합이다(게이트 팩이 어휘를 넓히는 설계 유지).
  ck('★ 인물별 줄로 쪼개짐 — Nozomi(모듈 팩, who 칸 없음)는 자기 어휘만',
    /- Nozomi — "emo": one of \[happy, sad\]/.test(spec.instruction), spec.instruction);
  ck('★ 같은 구조를 쓰는 인물은 한 줄로 묶임 (인물 26명이어도 줄 수는 팩 수)',
    /- Hiromi, Seiko — /.test(spec.instruction), '');
  ck('★ 맨션 인물 줄에 노조미 어휘가 안 샌다 (칸 id가 같아도 팩이 다르면 분리)',
    !/- Hiromi, Seiko — [^\n]*happy/.test(spec.instruction), '');
  ck('★ 빠뜨리면 이미지가 사라진다는 경고 + optional 표시',
    spec.instruction.includes('omitting a listed field drops the image')
    && spec.instruction.includes('"wear" (optional)'), '');
  ck('★ 그래도 팩 id는 여전히 안 나옴 (보조에게 팩을 고르게 하지 않는다)',
    !spec.instruction.includes('mansion') && !spec.instruction.includes('noz'), '');

  // 게이트 팩은 어휘를 넓힌다 — 라우팅은 먼저 선언한 팩이지만 values는 강제가 아니라
  // 실존 대조로만 걸리므로, 열린 성인 팩의 어휘가 그 인물 줄에 합쳐져야 한다
  ck('★ 게이트 열리면 그 인물 줄에 어휘가 합쳐진다 (성인 팩 설계 유지)',
    /- Hiromi, Seiko — [^\n]*blush/.test(AS.auxImageSpec(snap(), Lon).instruction),
    AS.auxImageSpec(snap(), Lon).instruction);

  // 팩이 하나면 예전 평평한 형태 그대로 — 대다수 봇에 군더더기를 안 붙인다
  const one = snap(); one.assets.packs = [one.assets.packs[0]];
  const s1 = AS.auxImageSpec(one, L);
  ck('★ 팩 하나면 평평한 지시 유지 (기존 봇 무회귀)',
    s1.instruction.includes('"emo": <emo>') && s1.instruction.includes('who: one of [Hiromi, Seiko]')
    && !s1.instruction.includes('Fields differ per character'), s1.instruction);
}

// ── 구조 라우팅 (v0.87.3) — 인물을 공유하는 구조 다른 팩의 공존 ──
// 실사고: 감정 팩(who·wear·emo)과 성행위 팩(who·wear·act)이 인물을 공유하자 뒷팩이
// 통째로 죽었다. 어느 팩이냐는 보조가 채운 칸이 고른다 — 팩 id는 여전히 안 나간다.
{
  const KS = {
    simcore: '0.1', meta: { name: '코노스바 패턴' },
    vars: [],
    statusUI: { mode: 'auto', groups: [] },
    assets: {
      by: 'aux',
      packs: [
        { id: 'ks', source: '가이드', sep: '_', format: '<img ks="{name}">', usage: '일반 장면의 표정 연출',
          slots: [
            { id: 'who', values: ['megumin', 'aqua'] },
            { id: 'wear', values: ['cloth', 'nude'], fallback: 'cloth' },
            { id: 'emo', values: ['angry', 'default'], fallback: 'default' },
          ] },
        { id: 'ks_s', source: '가이드', sep: '_', format: '<img s="{name}">', usage: '성행위 장면에서만',
          slots: [
            { id: 'who', values: ['megumin', 'aqua'] },
            { id: 'wear', values: ['cloth', 'nude'], fallback: 'cloth' },
            { id: 'act', values: ['handjob_default', 'paizuri_default'], fallback: 'handjob_default' },
          ] },
      ],
    },
  };
  const set = new Set(['megumin_cloth_angry', 'megumin_cloth_default', 'megumin_nude_handjob_default']);
  const Lk = mkLookup({});

  ck('★ 구조 겹침 공존은 경고 없음 (필수 칸이 다르면 정상 설계)',
    !validateSchema(KS).warnings.some((w) => /먼저 선언된/.test(w.msg)),
    validateSchema(KS).warnings.map((w) => w.msg).join(' / '));

  const emo = AS.resolveImage(KS, { who: 'megumin', wear: 'cloth', emo: 'angry' }, set, Lk);
  ck('★ 감정 칸을 채우면 감정 팩으로', emo.ok && emo.pack === 'ks' && emo.tag === '<img ks="megumin_cloth_angry">', JSON.stringify(emo));
  const act = AS.resolveImage(KS, { who: 'megumin', wear: 'nude', act: 'handjob_default' }, set, Lk);
  ck('★ 성행위 칸을 채우면 뒷팩으로 (뒷팩이 죽지 않는다)',
    act.ok && act.pack === 'ks_s' && act.tag === '<img s="megumin_nude_handjob_default">', JSON.stringify(act));
  ck('★ 앞 팩 폴백이 뒷팩용 선택을 삼키지 않는다 (act 선택이 emo=default로 강등되지 않음)',
    act.demoted === false, JSON.stringify(act));
  const miss = AS.resolveImage(KS, { who: 'megumin', wear: 'nude', act: 'paizuri_default' }, set, Lk);
  ck('없는 성행위 조합은 그 팩의 사다리로 강등 (폴백 act)',
    miss.ok && miss.pack === 'ks_s' && miss.name === 'megumin_nude_handjob_default' && miss.demoted, JSON.stringify(miss));

  const spec = AS.auxImageSpec(KS, Lk);
  ck('★ 지시에 두 field set이 나란히 실린다 (겹쳐도 둘 다 전송)',
    /one of 2 field sets/.test(spec.instruction) && /"emo"/.test(spec.instruction) && /"act"/.test(spec.instruction),
    spec.instruction);
  ck('★ 한 세트를 통째로 채우라는 규칙이 실린다', /ONE set that fits/.test(spec.instruction), '');
  ck('팩 id는 여전히 안 나옴', !/\bks_s\b/.test(spec.instruction), '');

  // ── 쓰임새 한 줄 (v0.88) — "어느 세트를 언제 쓰나"의 판단 기준 ──
  ck('★ 각 field set에 쓰임새가 실린다 (use for)',
    /use for: 일반 장면의 표정 연출/.test(spec.instruction) && /use for: 성행위 장면에서만/.test(spec.instruction),
    spec.instruction);
  ck('★ 쓰임새가 둘 다 있으면 공존 경고 없음',
    !validateSchema(KS).warnings.some((w) => w.msg.includes('쓰임새')), '');
  const noUse = JSON.parse(JSON.stringify(KS));
  delete noUse.assets.packs[1].usage;
  ck('★ 구조 공존인데 쓰임새가 빠지면 경고 (아무 세트나 고르는 사고 예방)',
    validateSchema(noUse).warnings.some((w) => w.msg.includes('쓰임새(usage)')),
    validateSchema(noUse).warnings.map((w) => w.msg).join(' / '));
  // main 모드에도 팩 줄에 실린다
  const mainT = AS.mainInjectionText({ assets: { by: 'main', packs: KS.assets.packs } }, Lk);
  ck('main 주입문에도 쓰임새가 실린다', /use for: 성행위 장면에서만/.test(mainT), mainT);
  // 팩 하나(uniform)여도 쓰임새는 나간다
  const oneKs = JSON.parse(JSON.stringify(KS)); oneKs.assets.packs = [oneKs.assets.packs[0]];
  ck('팩 하나(평평한 지시)에도 쓰임새 한 줄', /use for: 일반 장면의 표정 연출/.test(AS.auxImageSpec(oneKs, Lk).instruction), '');

  // 기존 성인 게이트 패턴(칸 id 부분집합)은 변형으로 갈라지지 않고 어휘만 넓어져야 한다
  const S2 = snap();
  const s2 = AS.auxImageSpec(S2, Lon);
  ck('★ 부분집합 팩(성인 게이트)은 별도 세트로 갈라지지 않는다 (어휘 확장 유지)',
    !/field sets/.test(s2.instruction) && /- Hiromi, Seiko — [^\n]*blush/.test(s2.instruction), s2.instruction);
}

// ── 서사 위치 삽입 (by:'aux_flow', v0.54) — 앵커 탐색 사다리 + 배치 ──
// 위치를 서수가 아니라 본문 인용으로 받는 이유: 실존 대조와 같은 원리 —
// 검증할 수 없는 답은 받지 않는다. 못 찾으면 안 놓으면 그만이다.
{
  const body = '히로미가 방으로 들어왔다.\n\n"뭐 하는 거야?" 세이코가 물었다.\n\n창밖에는 비가 내렸다.';
  ck('앵커 ① 정확 일치', AS.findAnchor(body, '세이코가 물었다') > 0, '');
  ck('앵커 ② 공백 정규화 (줄바꿈 뭉갠 인용)', AS.findAnchor('비가\n내렸다', '비가 내렸다') === 0, '');
  ck('앵커 ③ 앞 12자 축약 (인용 뒷부분 어긋남)', AS.findAnchor(body, '창밖에는 비가 내렸다. 그날따라 유독 세차게') > 0, '');
  ck('★ 없는 인용은 -1', AS.findAnchor(body, '전혀 없는 문장') === -1, '');
  ck('빈 앵커는 -1', AS.findAnchor(body, '') === -1 && AS.findAnchor(body, null) === -1, '');

  const two = AS.placeImages(body, [
    { tag: '<img="Hiromi_angry">', anchor: '히로미가 방으로' },
    { tag: '<img="Seiko_neutral">', anchor: '세이코가 물었다' },
  ]);
  const iH = two.text.indexOf('<img="Hiromi_angry">'), iS = two.text.indexOf('<img="Seiko_neutral">');
  ck('★ 앵커 문단 바로 뒤 삽입, 서사 순서 유지', two.placed === 2 && iH > 0 && iS > iH, two.text);
  ck('문단 경계 유지 (빈 줄로 감싸임)', two.text.includes('들어왔다.\n\n<img="Hiromi_angry">\n\n"뭐'), two.text.slice(0, 80));

  const drop = AS.placeImages(body, [
    { tag: '<img="Hiromi_angry">', anchor: '히로미가 방으로' },
    { tag: '<img="Seiko_neutral">', anchor: '이 인용은 본문에 없다' },
  ]);
  ck('★ 못 찾은 장만 생략, 나머지는 정위치', drop.placed === 1 && drop.dropped === 1 && drop.text.includes('Hiromi_angry'), JSON.stringify(drop));

  const front = AS.placeImages(body, [
    { tag: '<img="Hiromi_angry">', anchor: '없는 문장 하나' },
    { tag: '<img="Seiko_neutral">', anchor: '없는 문장 둘' },
  ]);
  ck('★ 전패 시 첫 장 맨 앞 강등 (이미지 없는 턴 방지)', front.demoted && front.text.startsWith('<img="Hiromi_angry">\n\n히로미'), front.text.slice(0, 50));

  const dup = AS.placeImages(body, [
    { tag: '<img="Hiromi_angry">', anchor: '히로미가 방으로' },
    { tag: '<img="Hiromi_angry">', anchor: '히로미가 방으로' },
  ]);
  ck('같은 태그+앵커 중복 제거', dup.placed === 1, '');
  ck('마지막 문단 앵커는 본문 끝에', AS.placeImages(body, [{ tag: '<T>', anchor: '비가 내렸다' }]).text.endsWith('<T>'), '');
  ck('항목 없으면 본문 그대로', AS.placeImages(body, []).text === body, '');
}

// aux_flow 스펙 + 검증
{
  const S = snap(); S.assets.by = 'aux_flow';
  ck('aux_flow 스키마 유효', validateSchema(S).ok, validateSchema(S).errors.map((e) => e.msg).join('/'));
  const bad = snap(); bad.assets.by = 'ghost';
  ck('잘못된 by 거부', !validateSchema(bad).ok, '');
  const spec = AS.auxImageSpec(S, L);
  ck('★ flow 스펙: images 배열 + 앵커 지시', spec.instruction.includes('"images"') && spec.instruction.includes('anchor'), '');
  ck('flow 스펙: 그대로 베끼라는 지시(verbatim)', spec.instruction.includes('verbatim'), '');
  ck('flow 스펙도 어휘 합집합·게이트 제외 동일', spec.instruction.includes('Hiromi') && !spec.instruction.includes('blush'), '');
  ck('★ aux 단일 스펙에는 images 없음 (모드 혼선 방지)', !AS.auxImageSpec(snap(), L).instruction.includes('"images"'), '');
}

// ── 번들 배선 스모크 ──
{
  ck('★ 번들에 assets 모듈 실림', src.includes("'assets'") || src.includes('resolveImage'), '');
  ck('검증기에 assets 절 존재', src.includes('$.assets.packs') || src.includes('잘못된 팩 id'), '');
}

// ── 배선 (2단계): 엔진 프롬프트 합류 ──
const E = SC.require('engine');
{
  const S = snap(); S.updater = { allow: [{ id: 'nsfw_on' }] };
  const st = E.initState(S);
  const p = E.buildAuxPrompt(S, st, '서사', '유저 발화');
  ck('★ aux 프롬프트에 image 피기백 지시가 실린다 (추가 호출 0)',
    p.includes('"image"') && p.includes('Hiromi'), '');
  ck('닫힌 팩 어휘는 피기백 지시에도 없다', !p.includes('blush'), '');
  const pAll = E.buildAuxPrompt(S, st, '서사', null, null, { allowAll: true });
  ck('★ 브리지 템플릿 굽기(allowAll)에는 안 얹는다 (retro 제약)', !pAll.includes('"image"'), '');

  const Sm = snap(); Sm.assets.by = 'main'; Sm.updater = { allow: [{ id: 'nsfw_on' }] };
  ck('by:main이면 aux 프롬프트에는 없다',
    !E.buildAuxPrompt(Sm, E.initState(Sm), '서사', null).includes('"image"'), '');
  const S0 = snap(); delete S0.assets; S0.updater = { allow: [{ id: 'nsfw_on' }] };
  ck('★ assets 없으면 aux 프롬프트 불변', !E.buildAuxPrompt(S0, E.initState(S0), '서사', null).includes('"image"'), '');

  ck('★ by:main이면 전송 promptBlock에 주입문 합류',
    E.sendPhase(Sm, E.initState(Sm)).promptBlock.includes('[Image tags]'), '');
  ck('by:aux면 promptBlock에는 없다 (이중 지시 방지)',
    !E.sendPhase(S, E.initState(S)).promptBlock.includes('[Image tags]'), '');
  // v1.7.11 — 설정 턴(최초설정 대기)에도 붙는다. 아틀리에 실사고: 설정 턴이 곧 첫 장면인 봇에서 첫 응답이 0장 →
  // 모델이 히스토리를 모방해 그 뒤로도 0장(콜드 스타트). 옛 가정("세션 0은 설정 대화")이 틀렸다.
  {
    const Ss = snap(); Ss.assets.by = 'main'; Ss.setup = { ...(Ss.setup || {}), ai: { ...((Ss.setup || {}).ai || {}), enabled: true } };
    const st = E.initState(Ss);
    ck('★ 설정 턴(setup pending)에도 by:main 주입문이 붙는다 (콜드 스타트 방지)',
      E.isSetupPending(Ss, st) === true && E.sendPhase(Ss, st).promptBlock.includes('[Image tags]'), String(E.isSetupPending(Ss, st)));
  }

  const parsed = E.parseAuxResponse('{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"angry"}}');
  ck('★ parseAuxResponse가 image 필드를 통과시킨다', parsed && parsed.image && parsed.image.who === 'Hiromi', JSON.stringify(parsed));
  ck('image 없으면 null', E.parseAuxResponse('{"changes":{}}').image === null, '');

  const pf = E.parseAuxResponse('{"changes":{},"reasons":{},"images":[{"who":"Hiromi","emo":"angry","anchor":"문장"}]}');
  ck('★ parseAuxResponse가 images 배열을 통과시킨다', Array.isArray(pf.images) && pf.images[0].anchor === '문장', JSON.stringify(pf));
  ck('images가 배열이 아니면 null', E.parseAuxResponse('{"changes":{},"images":"x"}').images === null, '');

  const Sf = snap(); Sf.assets.by = 'aux_flow'; Sf.updater = { allow: [{ id: 'nsfw_on' }] };
  ck('★ aux_flow도 보조 프롬프트에 피기백 (추가 호출 0 동일)',
    E.buildAuxPrompt(Sf, E.initState(Sf), '서사', null).includes('"images"'), '');
  ck('aux_flow도 promptBlock에는 없다 (메인 비용 0 유지)',
    !E.sendPhase(Sf, E.initState(Sf)).promptBlock.includes('[Image tags]'), '');
}

// ── 3단계: 🎨 에셋 층 — 감지·커버리지·임포터 (순수 헬퍼) ──
const ED = SC.require('editor');
{
  const det = ED.detectSlotsFromNames(['Hiromi_angry', 'Hiromi_smile', 'Seiko_neutral', 'Hiromi_smile_apron']);
  ck('★ 자동 감지: 구분자', det && det.sep === '_', JSON.stringify(det));
  ck('자동 감지: 칸 어휘 열 단위 합집합', det.cols[0].values.includes('Hiromi') && det.cols[1].values.includes('neutral'), '');
  ck('★ 자동 감지: 넘치는 열은 생략 가능 칸', det.cols[2] && det.cols[2].optional === true, '');
  ck('구분자 없는 무리는 감지 포기 (틀린 초안이 더 해롭다)', ED.detectSlotsFromNames(['alpha', 'beta', 'gamma']) === null, '');
  // v1.4.1 — 확장자 관대화: .webp 붙은 이름이 어휘를 오염("smile.webp")하고 '.'가 구분자로
  // 오인되던 실사고 (유저 제보 "이상하게 짤림"). 알려진 이미지 확장자만 뗀다 (.default 보호)
  {
    const dw = ED.detectSlotsFromNames(['Hiromi_angry.webp', 'Hiromi_smile.webp', 'Seiko_neutral.webp', 'Seiko_smile.webp']);
    ck('★ 확장자 떼고 감지 (.webp 오염 방지)', dw && dw.sep === '_'
      && dw.cols[1].values.includes('smile') && !dw.cols[1].values.some((v) => v.includes('.webp')), JSON.stringify(dw));
    const dd = ED.detectSlotsFromNames(['Miku_default.avif', 'Miku_smile.avif', 'Rin_default.avif']);
    ck('알려진 확장자만 — 이름 속 어휘는 보존', dd && dd.cols[1].values.includes('default')
      && !dd.cols[1].values.some((v) => v.includes('.avif')), JSON.stringify(dd));
    // v1.27.2 — 런타임·편집기가 각자 들고 있던 뗀 꼴 규약을 코어 assetNameSet 하나로 (동작은 아래 번호 변형 절이 함수로 잰다)
    ck('런타임 대조 Set도 뗀 꼴 합류 배선 (코어 assetNameSet 하나)', src.includes('return assetsMod.assetNameSet(names);'), '');
  }
  const draft = ED.packDraftFromDetect(det, 'p1');
  ck('초안 칸 이름 관례 (who/emo)', draft.slots[0].id === 'who' && draft.slots[1].id === 'emo', '');

  const S = snap();
  const cov = ED.packCoverage(S.assets.packs[0], new Set(['Hiromi_angry', 'Hiromi_smile', 'Seiko_neutral']));
  ck('★ 실존 커버리지: 필수 6조합 중 3실존', cov.combos === 6 && cov.exist === 3, JSON.stringify(cov));
  ck('★ 폴백 구제 갈라 세기 (Seiko_angry/smile → Seiko_neutral)', cov.rescued === 2, JSON.stringify(cov));
  ck('예시는 실질 구멍만 (Hiromi_neutral은 폴백 실물도 없음)', cov.missing.join(',') === 'Hiromi_neutral', cov.missing.join(','));
  const noFb = JSON.parse(JSON.stringify(S.assets.packs[0])); delete noFb.slots[1].fallback;
  ck('폴백 없으면 구제 0 (런타임 사다리와 같은 계산)', ED.packCoverage(noFb, new Set(['Hiromi_angry'])).rescued === 0, '');
  ck('대조 불가 환경은 조합 수만', ED.packCoverage(S.assets.packs[0], null).exist === null, '');
  const nvp = JSON.parse(JSON.stringify(S.assets.packs[0])); nvp.verify = false;
  const covS = ED.packCoverage(nvp, new Set(['Hiromi_angry']));
  ck('verify:false 팩은 커버리지 대조 생략(skipped)', covS.skipped === true && covS.exist === null, JSON.stringify(covS));

  const ip = ED.buildPackImportPrompt('인물: A, B / 감정: happy');
  ck('임포터 프롬프트 = 팩 스키마 + 원문', ip.includes('"packs"') && ip.includes('인물: A, B'), '');
  ck('임포터: 지어내기 금지 지시', ip.includes('지어내지 마라'), '');
  ck('임포터: 팩 최소화 기준 (형식·구분자·조건 같으면 합쳐라)', ip.includes('팩 수는 최소로'), '');

  // 추론 모델의 <Thoughts> 서두 — 보조 응답 파서와 같은 추출기로 견뎌야 한다 (실측: 변환 실패)
  const thoughty = '<Thoughts> Analyzing {stuff} deeply... {"note": 1} </Thoughts>\n'
    + '```json\n{"packs": [{"id": "p1", "format": "<img=\\"{name}\\">", "slots": []}]}\n```';
  const ex = SC.require('engine').extractJsonObject(thoughty, 'packs');
  ck('★ 변환 추출기: <Thoughts> 중괄호에 안 걸리고 packs JSON 회수', !!ex && Array.isArray(ex.packs) && ex.packs[0].id === 'p1', JSON.stringify(ex));

  // 비용 추정 (v0.54.1) — "이 기능이 뭘 아끼나"를 숫자로
  ck('토큰 추정: 영문 ~3.5자/tok', ED.estTokens('abcdefg') === 2, String(ED.estTokens('abcdefg')));
  ck('토큰 추정: 한글 ~1.5자/tok', ED.estTokens('가나다') === 2, String(ED.estTokens('가나다')));
  const names = ['Hiromi_angry', 'Hiromi_smile', 'Seiko_neutral', 'Hiromi_smile_apron'];
  const cAux = ED.estAssetCost(S, names);
  ck('★ 비용 추정: aux는 메인 +0, 보조에만 실림', cAux.main === 0 && cAux.aux > 0, JSON.stringify(cAux));
  ck('기준선 = 통짜 목록(실물 이름 전부)', cAux.baseline > 0 && cAux.baseline === ED.estTokens(names.join('\n')), '');
  const Sm2 = snap(); Sm2.assets.by = 'main';
  const cMain = ED.estAssetCost(Sm2, null);
  ck('비용 추정: main은 주입문이 메인에, 보조 +0', cMain.aux === 0 && cMain.main > 0, JSON.stringify(cMain));
  ck('실물 목록 없으면 기준선 null (모르는 건 안 지어냄)', cMain.baseline === null, '');
  const Sf2 = snap(); Sf2.assets.by = 'aux_flow';
  ck('aux_flow도 메인 +0', ED.estAssetCost(Sf2, null).main === 0, '');
}

// ── 번호 변형 (v1.27.2) — 같은 감정 그림 여러 장 ──
// PC에선 같은 이름 파일을 못 두니 'azki.nude.determined.1/.2/.3'처럼 번호를 붙여 올린다. 리수(리수바드 1.1.4 소스 실측)는
// 정확히 같은 이름이 없으면 비슷한 이름을 찾고, 똑같이 가까운 이름은 전부 모아 메시지마다 하나를 고른다 — 번호 없이 부르면
// 그 번호들이 다 후보다. 심코어는 그 이름을 "있다"고 쳐야 실존 대조에서 안 떨어진다. 고르는 건 리수 몫.
{
  const sv = (f) => { try { return f(); } catch (e) { return { __err: e.message }; } };
  const vo = (n) => sv(() => AS.variantOf(n));
  const V = vo('azki.nude.determined.2');
  ck('★ 번호 변형: 끝 번호를 떼면 부를 이름', V && V.base === 'azki.nude.determined' && V.num === '2', JSON.stringify(V));
  ck('번호 변형: 확장자는 먼저 뗀다', vo('azki.nude.determined.2.webp')?.base === 'azki.nude.determined',
    JSON.stringify(vo('azki.nude.determined.2.webp')));
  ck('번호 변형: _01 · 붙여 쓴 3 · 구분자 앞 숫자', vo('Hiromi_smile_01')?.base === 'Hiromi_smile' && vo('Hiromi_smile_01')?.num === '01'
    && vo('happy3')?.base === 'happy' && vo('outfit2-1')?.base === 'outfit2',
    JSON.stringify([vo('Hiromi_smile_01'), vo('happy3'), vo('outfit2-1')]));
  ck('★ 번호 아님: 번호 없는 이름 · 네 자리(연도) · .default · 숫자뿐', vo('Hiromi_angry') === null && vo('img_2024') === null
    && vo('abc1234') === null && vo('Nakano_Miku.default') === null && vo('7') === null,
    JSON.stringify([vo('Hiromi_angry'), vo('img_2024'), vo('abc1234'), vo('Nakano_Miku.default'), vo('7')]));

  const ns = sv(() => AS.assetNameSet(['azki.nude.determined.1.webp', 'azki.nude.determined.2.webp', 'Nakano_Miku.default']));
  ck('★ 대조 Set: 원래 이름 · 확장자 뗀 꼴 · 번호 뗀 이름', ns instanceof Set && ns.has('azki.nude.determined.1.webp')
    && ns.has('azki.nude.determined.1') && ns.has('azki.nude.determined') && ns.has('Nakano_Miku.default'),
    JSON.stringify(ns instanceof Set ? [...ns] : ns));
  ck('대조 Set: 없는 이름을 지어내지 않는다 (.default 보존, 6개)', ns instanceof Set && ns.size === 6,
    JSON.stringify(ns instanceof Set ? [...ns] : ns));
  ck('대조 Set: 이름이 없으면 null (대조 생략 — 예전 규약)',
    sv(() => AS.assetNameSet([])) === null && sv(() => AS.assetNameSet(null)) === null, '');

  const S = snap();
  const vset = sv(() => AS.assetNameSet(['Hiromi_smile_1', 'Hiromi_smile_2', 'Hiromi_smile_3', 'Hiromi_neutral_1', 'Hiromi_neutral_2', 'Seiko_neutral']));
  const r1 = sv(() => AS.resolveImage(S, { who: 'Hiromi', emo: 'smile' }, vset, L));
  ck('★ 번호 붙은 그림만 있어도 번호 없는 이름으로 나간다 (무작위는 리수가)',
    r1?.ok === true && r1.name === 'Hiromi_smile' && r1.tag === '<img="Hiromi_smile">' && r1.demoted === false, JSON.stringify(r1));
  const r2 = sv(() => AS.resolveImage(S, { who: 'Hiromi', emo: 'angry' }, vset, L));
  ck('폴백도 번호 무리로 산다 (angry 없음 → neutral 무리)', r2?.ok === true && r2.name === 'Hiromi_neutral' && r2.demoted === true,
    JSON.stringify(r2));

  const vg = sv(() => AS.variantGroups(['a.x.1', 'a.x.2', 'a.x.3', 'a.y.1.webp', 'a.y.2.webp', 'b.z']));
  const gx = Array.isArray(vg) ? vg.find((g) => g.base === 'a.x') : null;
  const gy = Array.isArray(vg) ? vg.find((g) => g.base === 'a.y') : null;
  ck('★ 번호 무리: 이름마다 장수가 달라도 따로 센다 (번호 없는 b.z는 무리 아님)',
    gx?.picks.length === 3 && gy?.picks.length === 2 && vg.length === 2, JSON.stringify(vg));
  ck('번호 무리: 번호 없는 같은 이름이 없으면 shadowed 아님', gx?.shadowed === false && gx?.wider.length === 0, JSON.stringify(gx));
  const ten = []; for (let k = 1; k <= 11; k++) ten.push('f.' + k);
  const gf = sv(() => AS.variantGroups(ten))?.[0];
  ck('★ 1~9 옆의 10·11은 리수가 안 고른다 (글자 차이가 하나 더 크다)', gf?.picks.length === 9 && gf.wider.join(',') === 'f.10,f.11',
    JSON.stringify(gf));
  const pad = []; for (let k = 1; k <= 12; k++) pad.push('g.' + String(k).padStart(2, '0'));
  const gg = sv(() => AS.variantGroups(pad))?.[0];
  ck('자릿수를 맞추면(01~12) 12장 전부 후보', gg?.picks.length === 12 && gg.wider.length === 0, JSON.stringify(gg));
  const gh = sv(() => AS.variantGroups(['h.webp', 'h.1.webp', 'h.2.webp']))?.[0];
  ck('★ 번호 없는 같은 이름이 있으면 번호 붙은 건 안 나온다 (shadowed)', gh?.base === 'h' && gh.shadowed === true, JSON.stringify(gh));

  const dv = ED.detectSlotsFromNames(['azki.nude.determined.1.webp', 'azki.nude.determined.2.webp', 'azki.nude.determined.3.webp',
    'azki.nude.flustered.1.webp', 'azki.nude.flustered.2.webp']);
  ck('★ 자동 감지: 끝 번호는 칸이 아니다 (인물·의상·감정 3칸)', dv && dv.sep === '.' && dv.cols.length === 3
    && dv.cols[2].values.join(',') === 'determined,flustered', JSON.stringify(dv));
  ck('자동 감지: 번호 붙은 이름 수와 묶인 이름 수', dv?.numbered === 5 && dv.total === 2,
    JSON.stringify(dv && { numbered: dv.numbered, total: dv.total }));
  // v1.55.1 — VN 가이드대로 배경까지 올리고 [자동 감지]를 누르면 'bg'가 인물이 됐다
  const db = ED.detectSlotsFromNames(['rose.smile.1', 'rose.smile.2', 'rose.angry', 'viola.smile', 'bg.lake', 'bg.home.day', 'bg.forest.night.snow', 'bgm_day', 'se_bounce']);
  ck('자동 감지 — 배경 · 음악 · 효과음 이름은 인물로 안 센다', JSON.stringify(db?.cols.map((c) => c.values)) === '[["rose","viola"],["smile","angry"]]' && db.aside === 5, JSON.stringify(db));
  const du = ED.detectSlotsFromNames(['se_bounce', 'rose_smile', 'rose_sad', 'bgm_day']);
  ck('밑줄로 나눈 봇도 같다', JSON.stringify(du?.cols.map((c) => c.values)) === '[["rose"],["smile","sad"]]', JSON.stringify(du));
  ck('배경만 있는 카드는 전처럼 감지한다', JSON.stringify(ED.detectSlotsFromNames(['bg.lake.day', 'bg.home.night'])?.cols[0].values) === '["bg"]', '');
  const dn = ED.detectSlotsFromNames(['Hiromi_angry', 'Hiromi_smile', 'Seiko_neutral']);
  ck('자동 감지: 번호 없는 봇은 numbered 0', dn?.numbered === 0, JSON.stringify(dn));

  const covV = sv(() => ED.packCoverage(S.assets.packs[0], AS.assetNameSet(['Hiromi_angry_1', 'Hiromi_angry_2', 'Hiromi_smile_1', 'Seiko_neutral_1'])));
  ck('★ 커버리지: 번호 무리도 실존으로 센다', covV?.combos === 6 && covV.exist === 3, JSON.stringify(covV));
  ck('편집기 커버리지도 같은 Set (런타임과 한 함수)', src.includes('const nameSet = assetNameSet(assetNames);'), '');
  ck('편집기: 번호 무리 요약줄 · 안 나오는 번호 · 번호 없는 같은 이름 경고', src.includes('번호 붙은 그림 ${')
    && src.includes('안 나오는 번호') && src.includes('번호 없는 같은 이름이 있어'), '');
  ck('편집기: 자동 감지 알림이 번호 묶음을 말한다', src.includes('번호를 떼고 묶었어요'), '');
  ck('기능 지도: 에셋 팩 줄이 번호 변형을 안다 (어시스턴트용)', src.includes('번호 없이 부르면 무작위'), '');
}

// 번들 배선 (3단계)
{
  ck('★ 사이드바에 에셋 작업영역 (v0.70 소제목: 에셋 관리자)', /data-floor="assets"><svg[^\n]*<\/svg><span>에셋 관리자<\/span>/.test(src), '');
  ck('편집기 assets 층 분기', src.includes("floorView === 'assets'"), '');
  ck('★ 호스트 getAssetNames 주입 (output 삽입과 같은 읽기 경로)', src.includes('getAssetNames'), '');
}

// ── 배선 (2단계): 가짜 리스 실부팅 — 보조가 image를 얹어 보내면 본문 맨 앞에 1장 ──
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function bootLive(mutate, worldPatch) {
  const LORE = src.match(/const SCHEMA_LORE_COMMENT = '([^']+)'/)?.[1];
  const SCHEMA = snap(); SCHEMA.updater = { allow: [{ id: 'nsfw_on' }] };
  if (mutate) mutate(SCHEMA);
  const world = {
    // 모듈 에셋 읽기는 v0.83부터 기본 꺼짐이다. 이 하네스는 모듈봇 경로를 재는 게 목적이라 켜 둔다
    moduleAssets: true,
    auxResult: '{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"angry"}}',
    chars: [{
      chaId: 'c-sim', name: '에셋 봇', triggerscript: [],
      globalLore: [{ comment: LORE, content: JSON.stringify(SCHEMA) }],
      // [live-test] 실제 additionalAssets 항목 형태 확인 — 배열/객체 둘 다 받는다
      additionalAssets: [['Hiromi_angry', 'a.png', 'png'], ['Seiko_neutral', 'b.png', 'png']],
    }],
    chats: { 'c-sim:0': { id: 'ch0', modules: ['m-chat'], message: [{ role: 'user', data: '안녕' }] } },
  };
  const store = new Map();
  global.Risuai = {
    getCharacter: async () => world.chars[0],
    // 모듈봇: 이미지가 모듈의 '추가 에셋'에 사는 경우 (실측: MIKU&BRS 모듈).
    // 활성 = 전역 enabledModules(m-on) ∪ 채팅 chat.modules(m-chat, 봇 개별 활성화).
    // 꺼진 모듈(m-off) 이름은 대조에 안 낀다.
    getDatabase: async (keys) => {
      return {
        enabledModules: ['m-on'],
        modules: [
          { id: 'm-on', name: '노조미 모듈', assets: [['happy', 'n1.png', 'png']] },
          { id: 'm-chat', name: '개별 활성 모듈', assets: [['Seiko_smile', 's1.png', 'png']] },
          { id: 'm-off', name: '꺼진 모듈', assets: [['Hiromi_smile', 'x.png', 'png']] },
        ],
      };
    },
    setCharacter: async (c) => { world.chars[0] = c; },
    getCurrentCharacterIndex: async () => 0,
    getCurrentChatIndex: async () => 0,
    getChatFromIndex: async () => world.chats['c-sim:0'],
    setChatToIndex: async (_a, _b, c) => { world.chats['c-sim:0'] = c; },
    registerButton: async () => {}, unregisterUIPart: async () => {}, registerSetting: async () => {},
    addRisuReplacer: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    addRisuScriptHandler: async (k, fn) => { (global.__hooks ??= {})[k] = fn; },
    showContainer: async () => {}, alert: async () => {},
    // v0.83: 모듈 에셋 읽기는 인자로 켠다 (기본 off). 세계가 켰다고 하면 on을 준다
    getArgument: async (k) => (k === 'module_assets' ? (world.moduleAssets ? 'on' : 'off') : 'aux'),
    onUnload: async (fn) => { global.__unload = fn; },
    runLLMModel: async () => ({ type: 'success', result: world.auxResult }),
    pluginStorage: {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
      keys: async () => [...store.keys()],
    },
  };
  Object.assign(world, worldPatch || {});
  const el = () => new Proxy({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    children: [], appendChild() {}, append() {}, remove() {}, setAttribute() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [] }, { get: (t, k) => (k in t ? t[k] : undefined), set: () => true });
  global.document = { createElement: el, getElementById: () => null, body: el(),
    querySelector: () => null, querySelectorAll: () => [], head: el(), addEventListener() {} };
  global.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  (0, eval)(src);
  await sleep(150);
  return world;
}

(async () => {
  const world = await bootLive();
  const hooks = global.__hooks ?? {};
  ck('실부팅: output 훅 등록', typeof hooks.output === 'function', Object.keys(hooks).join(','));

  // 턴 1: 정조합 적중 → 본문 맨 앞 1장 + 마커 유지
  await hooks.beforeRequest([{ role: 'user', content: '안녕' }], 'model');
  const out1 = await hooks.output('히로미가 화를 냈다.');
  ck('★ 실부팅: 이미지 태그가 본문 맨 앞에 1장', out1.startsWith('<img="Hiromi_angry">\n\n'), out1.slice(0, 60));
  ck('실부팅: 마커는 그대로 뒤에 붙는다', /⟦simcore:1⟧$/.test(out1), out1.slice(-30));

  // 턴 2: 모르는 인물 → 조용히 생략 (깨진 이미지 0)
  world.chats['c-sim:0'].message.push({ role: 'char', data: '첫 응답' }, { role: 'user', data: '다음' });
  world.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Ghost","emo":"angry"}}';
  await hooks.beforeRequest([{ role: 'user', content: '다음' }], 'model');
  const out2 = await hooks.output('낯선 사람이 나타났다.');
  ck('★ 실부팅: 모르는 인물은 태그 없이 본문 그대로', out2.startsWith('낯선 사람이'), out2.slice(0, 60));

  // 턴 3: image:null (장면 초점 없음) → 생략
  world.chats['c-sim:0'].message.push({ role: 'char', data: '둘째 응답' }, { role: 'user', data: '셋' });
  world.auxResult = '{"changes":{},"reasons":{},"image":null}';
  await hooks.beforeRequest([{ role: 'user', content: '셋' }], 'model');
  const out3 = await hooks.output('조용한 오후다.');
  ck('실부팅: image:null이면 생략', out3.startsWith('조용한 오후다'), out3.slice(0, 60));

  // 턴 4: 모듈봇 — 이미지가 켜진 모듈의 '추가 에셋'에 사는 경우 (실측: MIKU&BRS)
  world.chats['c-sim:0'].message.push({ role: 'char', data: '셋째 응답' }, { role: 'user', data: '넷' });
  world.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Nozomi","emo":"happy"}}';
  await hooks.beforeRequest([{ role: 'user', content: '넷' }], 'model');
  const out4 = await hooks.output('노조미가 웃었다.');
  ck('★ 실부팅: 켜진 모듈의 에셋도 대조에 합쳐진다 (module_assets=on)',
    out4.startsWith('<char-noz emotion="happy">'), out4.slice(0, 60));

  // 턴 5: 꺼진 모듈의 에셋 이름(Hiromi_smile)은 대조에 안 낀다 → 폴백도 실물 없음 → 생략
  world.chats['c-sim:0'].message.push({ role: 'char', data: '넷째 응답' }, { role: 'user', data: '다섯' });
  world.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"smile"}}';
  await hooks.beforeRequest([{ role: 'user', content: '다섯' }], 'model');
  const out5 = await hooks.output('히로미가 미소지었다.');
  ck('★ 실부팅: 꺼진 모듈의 에셋은 실존으로 안 친다 (렌더 안 될 이미지 차단)', out5.startsWith('히로미가'), out5.slice(0, 60));

  // 턴 6: 봇 개별 활성화 모듈(chat.modules) — 전역 enabledModules에 없어도 활성으로 친다 (실측 MIKU&BRS)
  world.chats['c-sim:0'].message.push({ role: 'char', data: '다섯째 응답' }, { role: 'user', data: '여섯' });
  world.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Seiko","emo":"smile"}}';
  await hooks.beforeRequest([{ role: 'user', content: '여섯' }], 'model');
  const out6 = await hooks.output('세이코가 웃었다.');
  ck('★ 실부팅: 채팅 개별 활성 모듈의 에셋도 대조 합류', out6.startsWith('<img="Seiko_smile">'), out6.slice(0, 60));

  if (global.__unload) global.__unload();

  // ── v0.83: 모듈 읽기를 끄면 db를 **아예 안 부른다** ──
  // 무인자 getDatabase() 폴백도 뺐다 — 리수 DB를 통째로 브리지 너머로 받아 오면서 하는 일은
  // modules 배열 하나 꺼내는 것뿐이라, 편집기가 몇 초씩 멈추는 값을 못 치렀다.
  // ⚠ 여기서 재는 건 "안 읽는다"가 아니라 **안 부른다**는 것이다 — 느림의 원인이 호출 자체였다.
  {
    let dbCalls = 0;
    const w3 = await bootLive(null, { moduleAssets: false });
    const hk = global.__hooks ?? {};
    const realDb = global.Risuai.getDatabase;
    global.Risuai.getDatabase = async (...a2) => { dbCalls++; return realDb(...a2); };
    w3.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"angry"}}';
    await hk.beforeRequest([{ role: 'user', content: '안녕' }], 'model');
    const o = await hk.output('히로미가 화를 냈다.');
    ck('★ 모듈 읽기가 꺼져 있으면 db를 한 번도 안 부른다 (느림의 원인이 호출 자체였다)',
      dbCalls === 0, `${dbCalls}회 호출`);
    ck('★ 꺼져 있어도 캐릭터 에셋 대조는 그대로 산다',
      o.startsWith('<img="Hiromi_angry">'), o.slice(0, 60));
    global.Risuai.getDatabase = realDb;
    if (global.__unload) global.__unload();
  }

  // 규칙 #3 — 기능에는 만질 자리가 있어야 한다. 여기서는 플러그인 인자와 편집기 안내가 그 자리다
  ck('★ module_assets 인자가 선언돼 있다 (끈 걸 켤 방법이 있다)',
    /\/\/@arg module_assets string off=/.test(src), '');
  ck('★ 편집기가 "모듈은 안 읽었다"고 말한다 (0개가 결함처럼 보이지 않게)',
    src.includes('모듈 에셋은 읽지 않았어요') && src.includes('module_assets를 on으로'), '');
  ck('무인자 getDatabase 폴백이 사라졌다', !/getDatabase\(\)\s*;/.test(src)
    && !src.includes('await Risuai.getDatabase();'), '');

  // ── 배선: aux_flow 실부팅 — 보조가 images 배열+앵커를 보내면 서사 위치에 여러 장 ──
  {
    const w2 = await bootLive((s) => { s.assets.by = 'aux_flow'; });
    const hk = global.__hooks ?? {};
    w2.chars[0].additionalAssets.push(['Hiromi_neutral', 'c.png', 'png']);
    w2.auxResult = '{"changes":{},"reasons":{},"images":['
      + '{"who":"Hiromi","emo":"angry","anchor":"히로미가 문을 박찼다"},'
      + '{"who":"Seiko","emo":"neutral","anchor":"세이코는 조용히 고개를"},'
      + '{"who":"Hiromi","emo":"angry","anchor":"본문에 없는 인용문"}]}';
    await hk.beforeRequest([{ role: 'user', content: '가자' }], 'model');
    const body = '히로미가 문을 박찼다.\n\n세이코는 조용히 고개를 저었다.\n\n비가 온다.';
    const outF = await hk.output(body);
    const iH = outF.indexOf('<img="Hiromi_angry">'), iS = outF.indexOf('<img="Seiko_neutral">');
    ck('★ 실부팅 flow: 두 장이 앵커 문단 뒤에, 서사 순서대로', iH > 0 && iS > iH, outF.slice(0, 160));
    ck('실부팅 flow: 앵커 문단 바로 뒤 배치', outF.includes('박찼다.\n\n<img="Hiromi_angry">\n\n세이코는'), outF.slice(0, 120));
    ck('실부팅 flow: 못 찾은 인용 장은 생략 (2장만)', (outF.match(/<img=/g) || []).length === 2, '');
    ck('실부팅 flow: 마커 유지', /⟦simcore:1⟧$/.test(outF), outF.slice(-30));

    if (global.__unload) global.__unload();
  }

  // ── 배선: 본문 AI가 태그를 빠뜨린 응답 (v1.55.0, 유저 실기 2026-12-24) — 같은 보조 호출이 채운다 ──
  {
    const w3 = await bootLive((s) => { s.assets.by = 'main'; s.assets.fill = true; });
    const hk = global.__hooks ?? {};
    w3.chars[0].additionalAssets.push(['Hiromi_neutral', 'c.png', 'png']);
    w3.auxResult = '{"changes":{},"reasons":{},"faces":[[1,"Hiromi","angry"],[2,"Seiko","neutral"]]}';
    await hk.beforeRequest([{ role: 'user', content: '가자' }], 'model');
    const outM = await hk.output('히로미가 문을 박찼다.\n\n"비켜!"\n\n세이코가 고개를 저었다.\n\n"안 돼."');
    ck('★ 실부팅 main: 빠진 태그를 대사 윗줄에 채운다', outM.includes('<img="Hiromi_angry">\n"비켜!"') && outM.includes('<img="Seiko_neutral">\n"안 돼."') && /⟦simcore:1⟧$/.test(outM), outM);
    w3.chats['c-sim:0'].message.push({ role: 'char', data: outM }, { role: 'user', data: '다음' });
    await hk.beforeRequest([{ role: 'user', content: '다음' }], 'model');
    const good = '<img="Hiromi_angry">\n"좋아."\n\n비가 온다.', outG = await hk.output(good);
    ck('실부팅 main: 멀쩡한 응답은 한 글자도 안 바뀐다', outG.startsWith(good) && outG.replace(good, '').trim() === '⟦simcore:3⟧', outG);
    if (global.__unload) global.__unload();
  }
  {
    const w2 = await bootLive((s) => { s.assets.by = 'aux_flow'; });
    const hk = global.__hooks ?? {};
    // 다음 턴: 전부 못 찾는 앵커 → 첫 장 맨 앞 강등
    w2.chats['c-sim:0'].message.push({ role: 'char', data: '첫 응답' }, { role: 'user', data: '다음' });
    w2.auxResult = '{"changes":{},"reasons":{},"images":[{"who":"Hiromi","emo":"angry","anchor":"어디에도 없는 문장"}]}';
    await hk.beforeRequest([{ role: 'user', content: '다음' }], 'model');
    const outD = await hk.output('평화로운 아침이다.');
    ck('★ 실부팅 flow: 전패 시 맨 앞 강등', outD.startsWith('<img="Hiromi_angry">\n\n평화로운'), outD.slice(0, 60));
    if (global.__unload) global.__unload();
  }

  // ── v0.64 에셋 전용 설치 — 변수 0개로도 설치되고, 이미지가 실제로 붙는다 ──
  // 유저 지적: "에셋만 쓸 건데 무조건 변수를 등록하라고 한다". 통행세로 만든 껍데기 변수는
  // 상태창·보조 프롬프트에 평생 따라다닌다.
  {
    const eng = SC.require('engine');
    const { renderStatusHtml } = SC.require('render');
    const { diagnose } = SC.require('diagnose');
    const { schemaIsBlank } = SC.require('editor');

    // 에셋만 쓰는 봇 — 변수·상태창·갱신 허용목록이 통째로 없다
    const ONLY = () => ({
      simcore: '0.1', meta: { name: '에셋만' }, vars: [],
      assets: { by: 'aux', packs: [{
        id: 'p1', source: '모듈A', sep: '_', format: '<img="{name}">',
        slots: [{ id: 'who', values: ['Arin'] }, { id: 'emo', values: ['smile', 'sad'], fallback: 'smile' }],
      }] },
    });

    // ① 설치 — 변수 없이 도는 기능이 켜져 있을 때만 통과. 빈 스키마는 그대로 오류
    const vOnly = validateSchema(ONLY());
    ck('★ 에셋 전용: 변수 0개여도 설치 통과', vOnly.ok, JSON.stringify(vOnly.errors));
    ck('에셋 전용: 대신 경고로 뭐가 안 뜨는지 알려준다',
      vOnly.warnings.some((w) => w.path === '$.vars' && /에셋/.test(w.msg)), JSON.stringify(vOnly.warnings));
    const vEmpty = validateSchema({ simcore: '0.1', vars: [] });
    ck('★ 아무 일도 안 하는 빈 스키마는 여전히 오류',
      !vEmpty.ok && vEmpty.errors.some((e) => e.path === '$.vars'), JSON.stringify(vEmpty.errors));
    const vNoArr = validateSchema({ simcore: '0.1' });
    ck('vars 자체가 없으면 오류 (배열은 있어야 엔진이 돈다)',
      !vNoArr.ok && vNoArr.errors.some((e) => e.path === '$.vars'), JSON.stringify(vNoArr.errors));
    const vSug = validateSchema({ simcore: '0.1', vars: [], suggest: { count: 3 } });
    ck('행동 제안만 켠 봇도 통과 (변수 없이 도는 기능)', vSug.ok, JSON.stringify(vSug.errors));

    // ② 보조 호출 게이트 — 여기가 진짜로 막혀 있던 곳. 개수로 끊으면 이미지가 영영 안 붙는다
    const st0 = eng.initState(ONLY());
    ck('★ auxHasWork: 변수 0개여도 열린 팩이 있으면 부른다', eng.auxHasWork(ONLY(), st0) === true, '');
    ck('auxHasWork: 변수도 팩도 없으면 안 부른다',
      eng.auxHasWork({ vars: [] }, { vars: {}, meta: {} }) === false, '');
    const mainOnly = ONLY(); mainOnly.assets.by = 'main';
    ck("auxHasWork: by:'main'은 본 프롬프트 주입이라 보조와 무관",
      eng.auxHasWork(mainOnly, eng.initState(mainOnly)) === false, '');
    const gated = snap(); gated.assets.packs = gated.assets.packs.filter((p2) => p2.when); gated.updater = { allow: [] };
    ck('auxHasWork: 게이트가 전부 닫힌 턴엔 부를 이유가 없다',
      eng.auxHasWork(gated, eng.initState(gated)) === false, '');
    ck('auxHasWork: 제안만 켜도 부른다',
      eng.auxHasWork({ vars: [], suggest: {} }, { vars: {}, meta: {} }) === true, '');

    // ③ 프롬프트 — 시킬 변수가 없는데 "변화만 출력하라"를 보내면 시킨 일 없는 지시서가 된다
    const pOnly = eng.buildAuxPrompt(ONLY(), st0, '아린이 웃었다', null, '');
    ck('★ 변수 0개 프롬프트: 장면 분석기로 갈아탄다', pOnly.startsWith('너는 장면 분석기다'), pOnly.slice(0, 40));
    ck('변수 0개 프롬프트: 빈 [조정 가능 변수] 목록을 안 붙인다', !pOnly.includes('[조정 가능 변수]'), '');
    ck('변수 0개 프롬프트: 겉껍데기는 유지 (파서 한 갈래)', pOnly.includes('{"changes": {}, "reasons": {}}'), '');
    ck('★ 변수 0개 프롬프트: 이미지 지시는 그대로 실린다',
      pOnly.includes('"image"') && pOnly.includes('who: one of [Arin]'), '');
    const FULL = () => { const s = snap(); s.updater = { allow: [{ id: 'nsfw_on' }] }; return s; };
    const pFull = eng.buildAuxPrompt(FULL(), eng.initState(FULL()), '히로미가 화를 냈다', null, '');
    ck('갱신할 변수가 있는 봇의 프롬프트는 그대로 (회귀 없음)',
      pFull.startsWith('너는 시뮬레이션 상태 관리자다') && pFull.includes('[조정 가능 변수]'), pFull.slice(0, 40));
    // 변수는 있는데 이번 턴에 열린 것이 하나도 없는 경우도 같은 길로 간다 — 빈 목록은 안 보낸다
    const pShut = eng.buildAuxPrompt(snap(), eng.initState(snap()), '조용한 오후다', null, '');
    ck('허용 변수가 비면 변수가 있는 봇도 장면 분석기로 간다', pShut.startsWith('너는 장면 분석기다'), pShut.slice(0, 40));

    // ④ 빈 상자·헛지침 제거
    ck('★ 변수 0개면 상태창 HTML 자체를 안 낸다', renderStatusHtml(ONLY(), st0) === '', renderStatusHtml(ONLY(), st0));
    ck('변수가 있으면 상태창은 그대로 나온다',
      renderStatusHtml(snap(), eng.initState(snap())).includes('sim-status'), '');
    const sendOnly = eng.sendPhase(ONLY(), st0);
    ck('★ 변수 0개면 "수치·상태는 시스템이 관리한다" 기본 지침도 안 붙는다',
      !sendOnly.promptBlock.includes('수치·상태는 시스템이 관리한다'), sendOnly.promptBlock.slice(0, 80));
    ck('변수가 있으면 기본 지침은 그대로',
      eng.sendPhase(snap(), eng.initState(snap())).promptBlock.includes('수치·상태는 시스템이 관리한다'), '');

    // ⑤ 도구가 정상 설계를 벌주지 않게 (v0.52 원칙)
    const dOnly = diagnose(ONLY(), { turns: 10, runs: 1 });
    ck('★ 진단: 에셋 전용 봇을 "패배 변수 없음/프리셋 없음"으로 나무라지 않는다',
      dOnly.findings.every((x) => x.tag === '검증'), JSON.stringify(dOnly.findings.map((x) => x.tag)));
    ck('★ 빈 봇 판정: 팩이 있으면 빈 봇이 아니다 (기능 카드·패치 경로가 열린다)',
      schemaIsBlank(ONLY()) === false && schemaIsBlank({ vars: [] }) === true, '');
  }

  // ── 배선: 변수 0개 봇 실부팅 — 게이트를 개수로 끊던 회귀의 본체 ──
  {
    const w3 = await bootLive((s) => {
      s.vars = [];
      s.updater = { allow: [] };
      s.assets.packs = s.assets.packs.filter((p2) => !p2.when); // 게이트 팩은 변수를 본다
      delete s.statusUI;
    });
    const hk = global.__hooks ?? {};
    w3.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"angry"}}';
    await hk.beforeRequest([{ role: 'user', content: '안녕' }], 'model');
    const outO = await hk.output('히로미가 화를 냈다.');
    ck('★ 실부팅: 변수 0개 봇에서도 이미지가 붙는다 (예전엔 호출 자체를 건너뛰었다)',
      outO.startsWith('<img="Hiromi_angry">\n\n'), outO.slice(0, 60));
    ck('실부팅: 변수 0개여도 마커는 정상', /⟦simcore:1⟧$/.test(outO), outO.slice(-30));

    // ── display 공백 정규화 (v1.5.4) — 이미 저장된 <img="A   B">를 렌더에서 구제 ──
    const disp = await hk.display('민서connected가 놀란다. <img="Go Eun-bi   Casual clothes 2-1   scared">\n\n⟦simcore:1⟧');
    ck('★ display: 태그 안 연속 공백 → 한 칸 (과거 저장분 구제)',
      disp.includes('<img="Go Eun-bi Casual clothes 2-1 scared">'), disp.slice(0, 90));
    const disp2 = await hk.display('모듈 태그도. <mimg=" Hiromi   angry ">\n\n⟦simcore:1⟧');
    ck('mimg + 앞뒤 공백도 정리', disp2.includes('<mimg="Hiromi angry">'), disp2.slice(0, 60));
    const disp3 = await hk.display('마커 없는 글의 <img="A   B">도 받는다');
    ck('마커 없는 메시지(인사말 등)도 정규화', disp3.includes('<img="A B">'), disp3);
    if (global.__unload) global.__unload();
  }

  // ── 배선: 번호 붙은 그림만 있는 카드 (v1.27.2) — 예전엔 실존 대조가 'Hiromi_smile'을 못 찾아 이미지를 뺐다 ──
  {
    const w5 = await bootLive(null, { moduleAssets: false });
    w5.chars[0].additionalAssets.push(['Hiromi_smile_1', 'h1.webp', 'webp'], ['Hiromi_smile_2', 'h2.webp', 'webp']);
    const hk = global.__hooks ?? {};
    w5.auxResult = '{"changes":{},"reasons":{},"image":{"who":"Hiromi","emo":"smile"}}';
    await hk.beforeRequest([{ role: 'user', content: '안녕' }], 'model');
    const outV = await hk.output('히로미가 웃었다.');
    ck('★ 실부팅: 번호 붙은 그림만 있어도 이미지가 붙는다 — 번호 없는 이름으로 (무작위는 리수)',
      outV.startsWith('<img="Hiromi_smile">\n\n'), outV.slice(0, 60));
    if (global.__unload) global.__unload();
  }

  let p = 0, f = 0;
  for (const [ok, n, x] of R) { console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : `→ ${x}`); ok ? p++ : f++; }
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
})();
