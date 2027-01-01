// 스키마 검증 — 제작자 경험의 절반. 오류는 위치(path)와 함께 전부 수집해서 돌려준다.

const { compile, referencedVars, ExprError, parse, JOSA_RE } = require('./expr');
const fightMod = require('./fight'); // 전투 안무 (v1.6.0) — checks[].fight 검증·예약 이름
const tabletMod = require('./tablet');
const msgrMod = require('./messenger');
const streamMod = require('./stream'); // 라이브 방송 (v1.42.0) — stream 절 검증
const calMod = require('./calendar'); // 한 해의 날 (v1.65.0) — calendar의 새 칸
const achMod = require('./achieve'); // 업적 (v1.63.0) — achievements 절 검증
const paperMod = require('./papers'); // 결과 종이 (v1.64.0) — papers 절 검증
const bondMod = require('./bond'); // 관계 단계 (v1.67.0) — bonds 절 검증
const gazMod = require('./gazette'); // 주간 신문 (v1.74.0) — gazette 절 검증
const arcMod = require('./arcade'); // 놀이판 (v1.79.0) — arcade 절 검증
const secretMod = require('./secret'); // 비밀 (v1.10.0) — 예약 이름 sec_<id>·종류·단계 검증
const cpMod = require('./checkpoint'); // 체크포인트 (v1.11.0) — 되감기 효과·칸 짝 검증
const frontMod = require('./front'); // 무대 뒤 (v1.12.0) — 예약 이름 fr_·frs_·문턱·개입 효과 검증
const gaugeMod = require('./gauge'); // 사건 게이지 (v1.14.0) — 예약 이름 re_gauge·re_cool·설정·개입 효과 검증
const sampleMod = require('./sample'); // 추첨 (v1.18.0) — 후보 풀(pools)·추첨 효과 검증
const mapMod = require('./map'); // 지도 (v1.23.0) — map 절 검증(validateMap)
const sheetMod = require('./sheet'); // 동적 시트 (v1.27.0) — sheets 절·sheet 효과 검증
const vnMod = require('./vn'); // VN 무대 (v1.29.0) — vn 절 검증(validateVn)
const scheduleMod = require('./schedule'); // 주간 일정 (v1.28.0) — schedule 절 검증(validateSchedule)
const questMod = require('./quest'); // 의뢰판 — 수첩 한 줄에 남는 자리 (v1.59.0)
const fieldsMod = require('./fields'); // 칸 표 (v1.52.0) — 신기능 절의 모르는 칸
const { parseStart, timeConfig, EXPOSABLE, SKIP_DAY, SKIP_MIN, EPOCH_KEY, START_KEY, TURN_EXPOSED,
  RANDOM_BOUNDS: TIME_RANDOM_BOUNDS } = require('./time');

const VAR_TYPES = ['int', 'float', 'text', 'bool', 'enum', 'list'];
// 섹션별 "아는 키" 표 (v1.14.4) — 엔진·편집기·검증기가 읽는 키 전부와 한 줄 뜻. 두 군데가 이 표에서 나온다:
//   ① 검증기 끝의 "알 수 없는 키" 경고 (모든 섹션)   ② AI 요청서·어시스턴트의 "필드 사전" (editor.js fieldDictLines)
// 제보로 드러난 구멍(v1.14.2~3): 어시스턴트가 text 최대 글자를 고치랬더니 `maxLen`을 지어냈고, 패치 병합은 보낸 필드를
// 그대로 얹으니 효과 없는 키만 붙었다 — 값은 보였지만 키 이름이 프롬프트 어디에도 없었고, 검증기도 변수 말고는 모르는 키를
// 말없이 통과시켰다. 감사(2026-10-09)로 allow maxGain/maxLoss·actions keywords·checks roll/mod/vs 등 같은 구멍 열몇 개가 더 나왔다.
// 한 표에서 경고와 요청서가 같이 나오면 둘이 어긋날 수 없다. 밑줄로 시작하는 키(_note)는 제작자 메모로 보고 넘어간다.
// 새 필드를 엔진에 넣으면 여기 한 줄을 같이 적는다 — 안 적으면 그 필드를 쓴 봇마다 경고가 뜬다 (테스트가 템플릿 전부로 잡는다).
const KNOWN_KEYS = {
  vars: [['id', ''], ['label', '화면 이름'], ['type', 'int|float|text|bool|enum|list'], ['init', '시작값'], ['min', ''], ['max', '숫자 범위'],
    ['enum', '선택지 배열'], ['maxLength', 'text 글자 상한, 기본 200'], ['maxItems', ''], ['itemMaxLength', 'list 상한'], ['format', '표시 형식 {v}'],
    ['desc', 'AI용 설명 — 보조 계약표에 실림'], ['cmd', '채팅 명령 이름'], ['group', '편집기 묶음'], ['keep', '🔒 보호'], ['quiet', '장부용(true 또는 조건식) — 변화 카드·원장에 안 보임']],
  derived: [['id', ''], ['label', ''], ['expr', '계산식'], ['format', ''], ['group', ''], ['keep', '🔒']],
  events: [['id', ''], ['when', '조건식'], ['effects', '[{set,expr} | {list,add,remove,expire} | {sample,into,n,leader?,exclude?,stable?,append?} | {sheet: true | [시트 이름]}]'], ['notify', '다음 턴 서술'], ['once', '한 번만'],
    ['check', '판정 id'], ['choices', '갈림길 선택지'], ['timeout', '갈림길 자동 결정 턴'], ['strict', '갈림길 엄격'], ['liveChoices', '보조 갈림길'],
    ['keep', '🔒']],
  randomEvents: [['id', ''], ['when', '조건식(선택)'], ['effects', ''], ['notify', ''], ['weight', '가중치'], ['cooldown', '재발동 간격 — 턴, 게이지면 일'],
    ['omen', '징조 글(게이지)'], ['stream', '사건 줄기 id — 안 적으면 본 줄기'], ['check', '판정 id'], ['choices', ''], ['timeout', ''], ['strict', ''], ['liveChoices', ''], ['keep', '🔒']],
  actions: [['id', ''], ['label', '맨 앞 이모지가 아이콘'], ['mode', 'oneshot|hold'], ['when', '사용 조건'], ['effects', ''], ['cooldown', '턴'],
    ['keywords', '자동 무장 낱말 배열'], ['check', '판정 id'], ['inject', '발동 시 AI에게'], ['offstage', '막간'], ['dayClose', '하루 닫기 정산'],
    ['fightEnd', '교전 이탈'], ['instant', '즉시 처리'], ['detours', '끼어들기 [{when,effects?,inject?}] — 누른 것 대신 오는 일'], ['impactExempt', '진단 지적 끄기'], ['keep', '🔒']],
  checks: [['id', ''], ['label', ''], ['roll', '굴림식, rand 가능'], ['mod', '보정식'], ['vs', '목표치'], ['grades', '[{when?,label,effects,inject?}]'],
    ['fight', '전투 안무'], ['keep', '🔒']],
  directives: [['id', ''], ['when', '조건식'], ['text', '지시문'], ['keep', '🔒']],
  allow: [['id', '변수 id'], ['maxDelta', '증감 한도 양쪽'], ['maxGain', '증가 한도'], ['maxLoss', '감소 한도'], ['maxLength', 'text 글자 상한'],
    ['mentions', '낱말 게이트'], ['whenArmed', '액션 잠금'], ['when', '조건 잠금'], ['values', 'enum 값마다 여는 조건식'], ['keep', '🔒']],
  choices: [['id', '(선택) 표식'], ['label', ''], ['when', '선택지 조건'], ['effects', ''], ['inject', ''], ['check', '판정 id']],
  detours: [['id', '(선택) 표식'], ['when', '끼어드는 조건'], ['effects', ''], ['inject', '그때 AI에게 — {변수}를 채워 준다']],
  grades: [['id', '(선택) 표식'], ['label', ''], ['when', 'roll·mod·total·vs 식'], ['effects', ''], ['inject', ''], ['gain', '전투 게이지 유효량']],
  // 추첨 후보 풀 (v1.18.0) — 최상위 pools[]. 검증은 sample.validatePools(알 수 없는 키도 거기서), 이 줄은 AI 필드 사전용
  pools: [['id', ''], ['label', '편집기 이름'], ['items', '[{name,weight?,group?}] 또는 이름 문자열'], ['groups', '{ 그룹: { affinity, max } }']],
};
const STREAM_KEYS = ['id', 'label', 'perDay', 'perTurn', 'jitter', 'cooldown', 'omenAt', 'ff'];   // rules.randomEvents.streams[] (v1.70.0)
const KNOWN_SET = Object.fromEntries(Object.entries(KNOWN_KEYS).map(([k, v]) => [k, new Set(v.map(([n]) => n))]));
// 아는 이름이지만 그 섹션에선 안 읽는 키 (v1.14.5) — 점검에서 드러남: 조건 이벤트에 cooldown을 표에 넣었는데 엔진은
// 랜덤 표·액션에서만 읽는다(조건 이벤트는 참인 동안 매 턴). 일반 "알 수 없는 키" 대신 왜 안 되는지와 대안을 말한다.
const KNOWN_BUT_IGNORED = {
  events: { cooldown: '조건 이벤트엔 쿨다운이 없습니다 — 조건이 참인 동안 매 턴 발동합니다. 반복을 막으려면 once(일회성)나 래치 짝(경보 변수)을 쓰세요' },
};
const KNOWN_LABEL = { vars: '변수', derived: '파생 변수', events: '이벤트', randomEvents: '랜덤 이벤트', actions: '액션', checks: '판정',
  directives: '지시문', allow: 'allow 항목', choices: '선택지', grades: '등급', detours: '끼어들기', pools: '후보 풀' };
const ID_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

// 숫자 대응표 라벨 감지 — "계절 (0겨울 1봄 2여름 3가을)"처럼 코드북을 라벨에 넣는 AI 상습 실수.
// 한 자리 숫자+낱말 짝이 **서로 다른 숫자로 3개 이상**이어야 잡는다 ("201호"·"2층 3호"류 오탐 방지).
function codebookDigits(label) {
  if (typeof label !== 'string') return 0;
  const re = /(?<![0-9가-힣a-zA-Z])([0-9])[=:]?[가-힣a-zA-Z]/g;
  const digits = new Set();
  let m;
  while ((m = re.exec(label))) digits.add(m[1]);
  return digits.size;
}
const RESERVED = new Set(['true', 'false', 'and', 'or', 'not',
  'round', 'floor', 'ceil', 'abs', 'min', 'max', 'clamp', 'rand', 'count', 'has', 'sum']);

/**
 * 변수 하나 없이도 실제로 뭔가를 하는 기능이 켜져 있나 — 에셋 전용 설치의 통과 조건.
 * 나머지 기능(상태창·이벤트·시간·편성·달력·판정)은 전부 변수를 읽거나 쓰므로 여기 없다.
 */
// 변수 없이도 도는 절 (v1.15.1) — 켜진 것의 이름표. 변수 0개 판정·설치 경고·편집기 빈 변수 탭이 같은 목록을 본다.
// v0.64엔 에셋 팩 하나였고 v0.7x에 행동 제안이 붙었다. 그 뒤 게시판·메신저·상점·의뢰판·시나리오·비밀·무대 뒤·되감기·
// 사건 게이지…가 생겨 "변수가 없으면 할 일이 없다"가 거짓이 됐는데 판정은 그대로라, 변수를 안 쓰는 봇에 껍데기 변수를
// 강요했다 (커뮤니티: "한번 만들어지면 제거하는 법이 없다"). 변수에 기대는 절(onTurn·명령·허용 목록·상태창 그룹)은
// 여기 없다 — 그것들은 변수가 없으면 각자의 검증이 따로 잡는다.
function activeSections(schema) {
  const s = schema && typeof schema === 'object' ? schema : {};
  const n = (a) => (Array.isArray(a) ? a.length : 0);
  const obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const out = [];
  if (n(s.assets?.packs)) out.push('에셋 팩');
  if (obj(s.vn) && s.vn.on === true) out.push('VN 무대');
  if (obj(s.stream) && s.stream.on === true) out.push('라이브 방송');
  if (obj(s.achievements) && s.achievements.on === true) out.push('업적');
  if (obj(s.papers) && s.papers.on === true) out.push('결과 종이');
  if (obj(s.bonds) && s.bonds.on === true) out.push('관계 단계');
  if (obj(s.gazette) && s.gazette.on === true) out.push('주간 신문');
  if (obj(s.arcade) && s.arcade.on === true) out.push('놀이판');
  if (s.suggest) out.push('행동 제안');
  if (obj(s.board)) out.push('게시판');
  if (obj(s.messenger)) out.push('메신저');
  if (obj(s.shop) || n(s.shops)) out.push('상점');
  if (obj(s.questBoard)) out.push('의뢰판');
  if (obj(s.map)) out.push('지도');
  if (obj(s.sheets)) out.push('시트');
  if (n(s.scenario?.acts)) out.push('시나리오');
  if (n(s.secrets)) out.push('비밀');
  if (obj(s.calendar)) out.push('달력');
  if (obj(s.schedule)) out.push('일정');
  if (obj(s.party)) out.push('편성표');
  if (n(s.fronts)) out.push('무대 뒤');
  if (obj(s.checkpoint)) out.push('되감기');
  if (obj(s.liveChoices) || n(s.liveChoices)) out.push('보조 갈림길');
  if (obj(s.time)) out.push('시간');
  if (n(s.directives)) out.push('지시문');
  if (n(s.checks)) out.push('판정');
  if (n(s.actions)) out.push('액션');
  if (n(s.rules?.events)) out.push('이벤트');
  if (n(s.rules?.randomEvents?.table)) out.push('랜덤 사건');
  return out;
}
function varFreeWork(schema) { return activeSections(schema).length > 0; }
// 상태창 그룹이 묶일 장 이름 (v1.12.1) — render.mergeTabs와 같은 판정
const tabName = (g) => (typeof g?.tab === 'string' && g.tab.trim()) || '';

function validateSchema(schema) {
  const errors = [];
  const warnings = [];
  const err = (path, msg) => errors.push({ path, msg });
  const warn = (path, msg) => warnings.push({ path, msg });

  if (!schema || typeof schema !== 'object') {
    return { ok: false, errors: [{ path: '$', msg: '스키마가 JSON 객체가 아님' }], warnings };
  }
  if (schema.simcore !== '0.1') warn('$.simcore', `지원 버전은 0.1 (현재: ${schema.simcore})`);
  // 📌 작업 지침 (v1.9.18) — 어시스턴트·요청서가 답하기 전에 먼저 읽는 제작자 상시 규칙. 문자열만, 너무 길면 경고.
  if (schema.meta && schema.meta.notes != null) {
    if (typeof schema.meta.notes !== 'string') err('$.meta.notes', '작업 지침(notes)은 문자열이어야 함');
    else if (schema.meta.notes.length > 4000) warn('$.meta.notes', `작업 지침이 ${schema.meta.notes.length}자 — 매 턴 프롬프트에 실리니 4000자 안으로 줄이는 게 좋습니다`);
  }

  // ── vars ──
  const vars = Array.isArray(schema.vars) ? schema.vars : [];
  TYPES = typesOf(vars); HINT = warn;   // 식 검사(checkExpr)가 글과 숫자를 섞은 자리를 알려 준다
  // 변수 0개 — v0.64까지는 무조건 오류였다. 그런데 에셋 팩(이미지 태그 자동화)은 상태를
  // 하나도 안 본다. 그것만 쓰려는 제작자에게 "쓰지도 않을 변수를 하나 만들어라"라고 하는 건
  // 설계가 아니라 통행세다. 그래서 **변수 없이도 도는 기능이 실제로 켜져 있으면** 통과시키고,
  // 정말로 아무 일도 안 하는 빈 스키마만 막는다.
  if (!Array.isArray(schema.vars)) {
    err('$.vars', 'vars는 배열이어야 합니다 (변수를 안 쓰더라도 빈 배열 []은 있어야 함)');
  } else if (!vars.length) {
    const on = activeSections(schema);
    if (on.length) {
      warn('$.vars', `변수가 없습니다 — 변수·변수 상태창 없이 ${on.join('·')}만으로 설치됩니다. `
        + '수치 갱신·채팅 명령·변수 상태창은 뜨지 않습니다 (기억할 수치가 생기면 그때 만들면 됩니다)');
    } else {
      // 편집기 검증 리포트가 이 문구('변수도 켜진 기능도 없음')로 첫 안내 블록을 세운다 — 바꾸면 같이
      err('$.vars', '변수도 켜진 기능도 없음 — 아무 일도 안 하는 스키마라 설치하지 않습니다. 변수를 하나 만들거나 '
        + '다른 탭에서 기능(시나리오·게시판·에셋 팩…)을 켜 주세요. 심코어를 이 캐릭터에서 빼려는 거라면 '
        + '[편집 작업공간 → 캐릭터 설치 관리 → 캐릭터에서 제거]입니다');
    }
  }
  const ids = new Set();
  const cmdNames = new Set();
  for (let i = 0; i < vars.length; i++) {
    const v = vars[i], p = `$.vars[${i}]`;
    if (!v.id || !ID_RE.test(v.id)) { err(p, `잘못된 id: '${v.id}' (영문자/숫자/_, 영문자 시작)`); continue; }
    if (RESERVED.has(v.id)) err(p, `'${v.id}'는 예약어라 변수 id로 쓸 수 없음`);
    if (v.id === 'sim_profile') err(p, `'sim_profile'은 이 채팅의 프로필 이름을 담는 예약 키입니다 (v1.24.0) — 변수 id를 바꾸세요`);
    if (ids.has(v.id)) err(p, `중복된 id: '${v.id}'`);
    ids.add(v.id);
    // 모르는 키 (v1.14.2) — 실제 제보: AI에게 변수 설명을 채우게 했더니 `description`을 지어 넣어 영문 설명이 통째로
    // 버려졌는데 경고 한 줄이 없었다. 엔진은 desc 하나만 읽는다. description은 desc가 비었으면 옮겨 주고(설정 없이,
    // 결정된 동작), 둘 다 있으면 desc를 지키며 알린다. 그 밖의 모르는 키(오타 discription 등)는 이름만 알린다.
    if (v.description != null) {
      if (!String(v.desc ?? '').trim()) {
        v.desc = String(v.description);
        delete v.description;
        warn(p, `'description'은 읽지 않는 키라 desc로 옮겼습니다 — 변수 설명은 desc 하나만 봅니다`);
      } else {
        warn(p, `'description'은 읽지 않습니다 — 보조 AI는 desc만 봅니다. description을 지우거나 desc에 합치세요`);
      }
    }
    // (그 밖의 모르는 키는 검증기 끝의 통합 패스가 모든 섹션에 대해 경고한다 — v1.14.4)
    if (v.quiet !== undefined && typeof v.quiet !== 'boolean' && typeof v.quiet !== 'string') err(`${p}.quiet`, 'quiet(장부용)는 true/false 또는 조건식');
    if (!VAR_TYPES.includes(v.type)) err(p, `알 수 없는 type: '${v.type}'`);
    if (v.type === 'enum') {
      if (!Array.isArray(v.enum) || v.enum.length < 2) err(p, 'enum 타입은 enum 배열(2개 이상) 필요');
      else if (v.init !== undefined && !v.enum.includes(v.init)) err(p, `init '${v.init}'이 enum 목록에 없음`);
    }
    if ((v.type === 'int' || v.type === 'float')) {
      if (v.init !== undefined && typeof v.init !== 'number') err(p, 'init은 숫자여야 함');
      if (v.min != null && v.max != null && v.min > v.max) err(p, 'min > max');
      if (v.init !== undefined && v.min != null && v.init < v.min) err(p, 'init < min');
      if (v.init !== undefined && v.max != null && v.init > v.max) err(p, 'init > max');
      if (codebookDigits(v.label) >= 3) {
        warn(p, `라벨에 숫자 대응표가 보입니다 ('${v.label}') — 이 용도는 enum 타입이 정답입니다. `
          + `type: "enum", enum: ["겨울","봄",…]으로 바꾸면 화면과 보조 AI 양쪽에 숫자 대신 낱말이 갑니다`);
      }
    }
    if (v.type === 'bool' && v.init !== undefined && typeof v.init !== 'boolean')
      err(p, 'bool의 init은 true/false여야 함');
    if (v.type === 'text') {
      if (v.init !== undefined && typeof v.init !== 'string') err(p, 'text의 init은 문자열이어야 함');
      if (v.maxLength != null && (typeof v.maxLength !== 'number' || v.maxLength < 1))
        err(p, 'maxLength는 양수여야 함');
    }
    // 채팅 명령 이름 — 공백/'-'가 들어가면 파서가 인자와 구분을 못 한다
    // 상태창 자리표시자와 이름이 겹치면 {commands}가 그 변수로 잡혀 명령 목록이 안 나온다.
    if (['commands', 'lastcheck', 'scenario', 'fight', 'secrets', 'uid', 'choices'].includes(v.id)) { // uid·choices도 예약 자리 (v1.14.8)
      warn(p, `'${v.id}'는 상태창 자리표시자 {${v.id}}가 쓰는 이름입니다 — 변수 id를 바꾸세요`);
    }
    if (v.cmd != null) {
      if (typeof v.cmd !== 'string' || !v.cmd.trim()) err(p, 'cmd는 비어있지 않은 문자열이어야 함');
      else if (/[\s\/-]/.test(v.cmd)) err(p, `cmd '${v.cmd}'에 공백·'/'·'-'는 쓸 수 없음`);
      else if (cmdNames.has(v.cmd)) err(p, `중복된 cmd: '${v.cmd}'`);
      else {
        cmdNames.add(v.cmd);
        // '/선택'은 갈림길(choices) 내장 명령 — 변수가 이 이름을 쓰면 갈림길 선택이 막힌다
        if (v.cmd === '선택') warn(p, `'선택'은 갈림길 선택 명령(/선택)이 쓰는 이름입니다 — 다른 이름을 권합니다`);
      }
    }
    if (v.type === 'list') {
      if (v.init !== undefined && !Array.isArray(v.init)) err(p, 'list의 init은 배열이어야 함');
      if (Array.isArray(v.init) && v.init.some((x) => typeof x !== 'string')) err(p, 'list 항목은 전부 문자열');
      if (v.maxItems != null && (typeof v.maxItems !== 'number' || v.maxItems < 1)) err(p, 'maxItems는 양수');
      if (v.itemMaxLength != null && (typeof v.itemMaxLength !== 'number' || v.itemMaxLength < 1)) err(p, 'itemMaxLength는 양수');
      // 시작값이 칸보다 많으면 처음부터 가득 차 있다 — 아무것도 못 넣는다 (v1.59.0)
      const cap = typeof v.maxItems === 'number' && v.maxItems >= 1 ? v.maxItems : 20;   // engine DEFAULT_LIST_MAX_ITEMS
      if (Array.isArray(v.init) && v.init.length > cap) warn(p, `시작값이 ${v.init.length}개인데 최대 ${cap}개까지 담는 목록입니다${v.maxItems == null ? '(maxItems를 안 적으면 20개)' : ''} — 새 항목이 들어갈 자리가 없습니다. maxItems를 늘리세요`);
    }
  }

  // ── derived ──
  const derived = Array.isArray(schema.derived) ? schema.derived : [];
  const allIds = new Set(ids);
  // 시간 노출 파생(date/clock/…)은 조건식·템플릿에서 변수처럼 쓰인다 —
  // 파생·규칙 검사보다 먼저 이름을 등록해야 `hour >= 22` 같은 식이 통과한다.
  const tcfg = timeConfig(schema);
  const exposedNames = new Set(tcfg ? tcfg.expose : []);
  for (const n of exposedNames) allIds.add(n);
  // 이번 정산에서 흐른 시간 (v1.9.11) — 시간이 켜진 봇은 turn_min/turn_hour/turn_day를 조건식·onTurn에서 읽는다
  if (tcfg) for (const n of TURN_EXPOSED) allIds.add(n);
  // 편성 가상 목록 (v0.59) — 편성표가 있으면 'deployed'(편성 슬롯에 앉은 이름들)를
  // 어느 조건식·자리표시자에서든 쓸 수 있다: has(deployed, '아린'). 실행은 engine.makeLookup이 맡는다.
  if (schema.party != null && typeof schema.party === 'object' && !Array.isArray(schema.party)) {
    allIds.add('deployed');
  }
  // 주간 일정 (v1.28.0) — 일정이 있으면 'today_job'(오늘 요일 칸의 값)을 조건식·자리표시자에서 쓴다. 실행은 engine.makeLookup.
  if (schema.schedule != null && typeof schema.schedule === 'object' && !Array.isArray(schema.schedule)) {
    allIds.add('today_job');
    if (Array.isArray(schema.schedule.crew)) for (const m of schema.schedule.crew) if (m && typeof m.id === 'string') allIds.add(`today_${m.id}`);   // 사람별 배정 (v1.30.0)
    if (Array.isArray(schema.schedule.crew)) scheduleMod.workDays(schema.schedule, timeConfig(schema)?.weekdays).forEach((_, i) => allIds.add(`jobs_${i + 1}`));   // 그날 하는 일들 (v1.78.0)
  }
  if (tcfg && calMod.namesDays(schema)) for (const n of calMod.DAY_NAMES) allIds.add(n);   // 한 해의 날 (v1.65.0) — id가 있는 날이 하나라도 있으면
  for (const n of bondMod.exposedNames(schema)) allIds.add(n);   // 관계 단계 (v1.67.0) — bond_<id> · bond_ready · bond_ask
  // 시나리오 노출 (v0.90) — scn_act(막 id)·scn_label(라벨)·scn_turns(막 경과 턴).
  // 규칙·파생 검사보다 먼저 등록해야 `scn_act == "act2"` 같은 조건이 통과한다.
  if (schema.scenario != null && typeof schema.scenario === 'object' && !Array.isArray(schema.scenario)) {
    for (const n of ['scn_act', 'scn_label', 'scn_turns']) allIds.add(n);
  }
  // 비밀 예약 이름 (v1.10.0) — sec_<id> = 열린 최고 단계(-1=아직). 조건식·상태창이 읽는다 (`sec_lina >= 1`).
  // 같은 id의 변수/파생이 있으면 조건이 비밀이 아니라 그 변수를 읽는다 — 아래 secrets 절에서 오류로 잡는다.
  for (const n of secretMod.secretExposedNames(schema)) allIds.add(n);
  // 무대 뒤 예약 이름 (v1.12.0) — fr_<id>(시계)·frs_<id>(열린 단계)
  for (const n of frontMod.frontExposedNames(schema)) allIds.add(n);
  const frontIds = new Set((frontMod.frontsConfig(schema) || []).map((f) => f.id));
  // 사건 게이지 예약 이름 (v1.14.0) — re_gauge(0~100)·re_cool(남은 식힘). 조건식이 읽는다(`re_gauge >= 80` 전조 지시문).
  // 엔진이 vars에 직접 쓰는 키라 변수/파생이 같은 이름을 쓰면 오류 — 덮어쓰기 사고를 구조로 막는다 (전투 안무와 같은 규약)
  const gaugeOn = !!gaugeMod.gaugeConfig(schema);
  const streamIds = new Set((Array.isArray(schema.rules?.randomEvents?.streams) ? schema.rules.randomEvents.streams : []).map((s) => s?.id).filter(Boolean));   // 사건 줄기 (v1.70.0)
  const sheetsOn = !!sheetMod.sheetsConfig(schema); // 동적 시트 (v1.27.0) — checkSet의 sheet 분기가 쓴다
  if (gaugeOn) {
    const declared = new Set([...ids, ...derived.map((d) => d && d.id)]);
    for (const rid of gaugeMod.reservedOf(schema)) {
      if (declared.has(rid)) err('$.rules.randomEvents.gauge', `'${rid}'는 사건 게이지 예약 이름입니다 — 변수/파생에 쓸 수 없음`);
      allIds.add(rid);
    }
  }
  // 전투 안무 예약 이름 (v1.6.0) — fight 달린 판정이 있으면 fight_*·fight_on을 조건식·자리표시자에서
  // 쓸 수 있다 (`when: 'fight_on'`, `{fight_gauge}`). 엔진이 vars에 직접 쓰는 키라 변수/파생이 같은
  // 이름을 쓰면 오류 — 덮어쓰기 사고를 구조로 막는다.
  if (fightMod.fightChecks(schema).length) {
    const declared = new Set([...ids, ...derived.map((d) => d && d.id)]);
    for (const rid of fightMod.FIGHT_RESERVED) {
      if (declared.has(rid)) err('$.checks', `'${rid}'는 전투 안무 예약 이름입니다 — 변수/파생에 쓸 수 없음`);
      allIds.add(rid);
    }
  }
  // 파생 순서 무관 (v1.9.16) — 엔진(makeLookup)은 파생을 이름으로 지연 계산해 순서를 안 타는데, 검증만
  // 위에서부터 id를 하나씩 등록해 "앞 파생이 뒤 파생을 참조"를 알 수 없는 변수로 거부했다. 커뮤니티 제보(에렌샤):
  // 어시스턴트가 새 파생을 맨 아래 붙이니 기존 표시용 파생이 걸려 "드래그로 내려 달라"를 매번 시켰다.
  // 이제 id를 먼저 전부 등록하고 식을 검사하며, 순환(a→b→a·자기 참조)만 오류로 잡는다.
  const derivedOk = [];   // 이름이 유효한 파생 — 식 검사·순환 검사는 이들만
  for (let i = 0; i < derived.length; i++) {
    const d = derived[i], p = `$.derived[${i}]`;
    if (!d.id || !ID_RE.test(d.id)) { err(p, `잘못된 id: '${d.id}'`); continue; }
    // 시간 노출 이름과의 충돌은 "중복"이라고만 하면 원인을 못 찾는다 —
    // 파생 목록에는 하나뿐이라 유저가 아무리 봐도 짝을 못 찾는다 (실측: 변수 탭 통째 교체 후).
    if (exposedNames.has(d.id)) {
      err(p, `'${d.id}'는 시간 체계가 이미 쓰는 이름입니다 — 파생 이름을 바꾸거나, `
        + `[시간] 탭의 노출 목록에서 '${d.id}'를 빼세요 (직접 계산하는 달력을 쓰려면 시간 체계를 끄세요)`);
    } else if (allIds.has(d.id)) err(p, `중복된 id: '${d.id}'`);
    allIds.add(d.id);
    derivedOk.push(i);
  }
  {
    // 순환 검사 — 참조 그래프를 DFS. 식이 안 풀리는 항목은 아래 checkExpr가 따로 잡으니 여기선 건너뛴다.
    const idxOf = new Map(derivedOk.map((i) => [derived[i].id, i]));
    const refs = new Map();
    for (const i of derivedOk) {
      try { refs.set(i, referencedVars(derived[i].expr || '').filter((n) => idxOf.has(n)).map((n) => idxOf.get(n))); }
      catch { refs.set(i, []); }
    }
    const state = new Map();   // 0 진행 중 · 1 끝
    const reported = new Set();
    const walk = (i, trail) => {
      if (state.get(i) === 1) return;
      if (state.get(i) === 0) {
        const at = trail.indexOf(i);
        const cyc = trail.slice(at).concat(i).map((k) => derived[k].id);
        const key = cyc.slice().sort().join('>');
        if (!reported.has(key)) {
          reported.add(key);
          err(`$.derived[${i}].expr`, `파생 순환 참조: ${cyc.join(' → ')} — 서로가 서로를 읽어 값을 정할 수 없습니다`);
        }
        return;
      }
      state.set(i, 0);
      for (const j of refs.get(i) || []) walk(j, trail.concat(i));
      state.set(i, 1);
    };
    for (const i of derivedOk) walk(i, []);
  }
  for (const i of derivedOk) {
    const d = derived[i], p = `$.derived[${i}]`;
    checkExpr(d.expr, p + '.expr', allIds, err, { allowRand: false });
    if (codebookDigits(d.label) >= 3) {
      warn(p, `라벨에 숫자 대응표가 보입니다 ('${d.label}') — 파생은 식이 낱말을 직접 반환할 수 있습니다. `
        + `조건식으로 "겨울"·"봄" 같은 문자열을 돌려주게 바꾸면 화면에 숫자 대신 낱말이 뜹니다`);
    }
  }

  // 리롤 안정 난수 (기본 켜짐) — 배선은 v0.1부터 있었는데 검증이 없어 오타가 조용히
  // 무시됐다. `rerollStable: false`라고 적고 "왜 리롤해도 같지"로 헤매는 자리다 (실기 제보).
  if (schema.rerollStableRng != null && typeof schema.rerollStableRng !== 'boolean')
    err('$.rerollStableRng', `rerollStableRng는 true/false여야 함 (현재: '${schema.rerollStableRng}')`);

  // ── time (시간 체계 — 설계: docs/design-시간.md) ──
  if (schema.time != null) {
    const T = schema.time;
    if (typeof T !== 'object' || Array.isArray(T)) err('$.time', 'time은 객체여야 함');
    else {
      const calendar = T.calendar ?? 'gregorian';
      if (!['gregorian', 'flat30'].includes(calendar))
        err('$.time.calendar', `calendar는 gregorian(실제 달력) | flat30(한 달 30일 × 12달) (현재: '${T.calendar}')`);
      if (T.start == null) err('$.time.start', 'start 필요 — "YYYY-MM-DD" 또는 "YYYY-MM-DD HH:mm"');
      else if (!parseStart(T.start, calendar === 'flat30' ? 'flat30' : 'gregorian'))
        err('$.time.start', `'${T.start}'를 시작 시점으로 읽을 수 없음 — "YYYY-MM-DD HH:mm" 형식의 실재하는 날짜여야 함`);
      if (T.advance != null && !['explicit', 'perTurn'].includes(T.advance))
        err('$.time.advance', `advance는 explicit(명시적 진행만) | perTurn(턴마다 하루) (현재: '${T.advance}')`);
      // 시작 시각 무작위 (v0.80) — 칸마다 [최소, 최대]. 안 적은 칸은 start 값을 그대로 쓴다.
      // 조용히 무시되면 "켠 줄 알았는데 늘 같은 시각"이 되므로 형태 오류는 전부 잡는다.
      if (T.startRandom != null) {
        const SR = T.startRandom;
        const LABEL = { year: '년', month: '월', dom: '일', hour: '시', minute: '분' };
        if (typeof SR !== 'object' || Array.isArray(SR)) {
          err('$.time.startRandom', 'startRandom은 객체 — { hour: [6, 22], dom: [1, 28] } 처럼 칸마다 [최소, 최대]');
        } else {
          const keys = Object.keys(SR);
          if (!keys.length) warn('$.time.startRandom', '범위가 하나도 없습니다 — 무작위 시작이 꺼진 것과 같습니다 (칸을 채우거나 startRandom을 지우세요)');
          for (const k of keys) {
            const p = `$.time.startRandom.${k}`;
            if (!TIME_RANDOM_BOUNDS[k]) {
              err(p, `모르는 칸 '${k}' — ${Object.keys(TIME_RANDOM_BOUNDS).join(', ')} 중에서 고르세요`);
              continue;
            }
            const [bl, bh] = TIME_RANDOM_BOUNDS[k];
            const r = SR[k];
            if (!Array.isArray(r) || r.length !== 2 || r.some((n) => typeof n !== 'number' || !isFinite(n))) {
              err(p, `${LABEL[k]} 범위는 숫자 두 개 — [최소, 최대] (허용 ${bl}~${bh})`);
            } else if (r[0] > r[1]) {
              err(p, `${LABEL[k]} 범위의 최소가 최대보다 큽니다 (${r[0]} > ${r[1]})`);
            } else if (r[0] < bl || r[1] > bh) {
              err(p, `${LABEL[k]} 범위가 ${bl}~${bh}를 벗어납니다 (현재 ${r[0]}~${r[1]})`);
            }
          }
          // flat30은 한 달이 30일 — 31일을 뽑아 봐야 말일로 당겨지므로 알려 준다
          if (calendar === 'flat30' && Array.isArray(SR.dom) && SR.dom[1] > 30)
            warn('$.time.startRandom.dom', 'flat30 달력은 한 달이 30일입니다 — 31은 30으로 당겨집니다');
        }
      }
      if (T.format != null) {
        if (typeof T.format !== 'object' || Array.isArray(T.format)) err('$.time.format', 'format은 객체 — { date, clock }');
        else {
          if (T.format.date != null && (typeof T.format.date !== 'string' || !/YYYY|YY|MM|M|DD|D/.test(T.format.date)))
            err('$.time.format.date', `날짜 형식에 YYYY/YY/MM/M/DD/D 토큰이 하나도 없음 (현재: '${T.format.date}')`);
          if (T.format.clock != null && (typeof T.format.clock !== 'string' || !/HH|H|mm|m/.test(T.format.clock)))
            err('$.time.format.clock', `시각 형식에 HH/H/mm/m 토큰이 하나도 없음 (현재: '${T.format.clock}')`);
        }
      }
      if (T.weekdays != null && (!Array.isArray(T.weekdays) || T.weekdays.length !== 7
          || T.weekdays.some((w) => typeof w !== 'string' || !w.trim())))
        err('$.time.weekdays', '요일은 7개짜리 문자열 배열이어야 함 — 첫 칸이 월요일');
      if (T.seasons != null && (!Array.isArray(T.seasons) || T.seasons.length !== 4
          || T.seasons.some((s) => typeof s !== 'string' || !s.trim())))
        err('$.time.seasons', '계절은 4개짜리 문자열 배열이어야 함 — 봄·여름·가을·겨울 순');
      if (T.expose != null) {
        if (!Array.isArray(T.expose)) err('$.time.expose', 'expose는 이름 배열이어야 함');
        else for (const n of T.expose) {
          if (!EXPOSABLE.includes(n))
            err('$.time.expose', `'${n}'은 노출 가능한 이름이 아님 — 가능: ${EXPOSABLE.join(', ')}`);
        }
      }
      // 이름 충돌 — 노출 파생은 변수처럼 쓰이므로 같은 이름의 변수가 있으면 어느 쪽인지 알 수 없다.
      // (파생과의 충돌은 위 derived 검사가 그 자리에서 더 구체적으로 알려 준다)
      if (tcfg) {
        for (const n of tcfg.expose) {
          if (ids.has(n))
            err('$.time.expose', `노출 이름 '${n}'이 변수와 겹칩니다 — 변수를 지우거나(정리 마법사) expose에서 빼세요`);
        }
      }
      if (ids.has(START_KEY)) err('$.vars', `'${START_KEY}'는 이 채팅이 시작한 날을 담는 예약 키입니다 — 변수 id를 바꾸세요`);
      if (ids.has(EPOCH_KEY))
        err('$.vars', `'${EPOCH_KEY}'는 시간 체계가 쓰는 예약 키입니다 — 변수 id를 바꾸세요`);
      for (const rn of TURN_EXPOSED) {
        if (ids.has(rn)) err('$.vars', `'${rn}'은 시간 체계의 예약 이름입니다(이번 정산에서 흐른 시간) — 변수 id를 바꾸세요`);
      }
      // 시간 고정표 (v1.9.11) — 사람이 정한 행동·상황의 고정 시간
      if (T.byAction != null && typeof T.byAction !== 'boolean') err('$.time.byAction', 'byAction은 true/false — 액션이 시간을 정한 전송에서 보조가 시간을 또 세지 않게');
      if (T.pins != null) {
        if (!Array.isArray(T.pins)) err('$.time.pins', 'pins는 배열 — [{ action 또는 mentions, min, mode }]');
        else {
          const actionIds = new Set((schema.actions || []).map((a) => a && a.id).filter(Boolean));
          T.pins.forEach((p, i) => {
            const pp = `$.time.pins[${i}]`;
            if (!p || typeof p !== 'object' || Array.isArray(p)) { err(pp, '고정 항목은 객체여야 함'); return; }
            const min = Number(p.min);
            if (!isFinite(min) || min < 0) err(pp + '.min', 'min은 0 이상의 분(숫자) — 한 시간 60, 반나절 360, 하루 1440');
            const hasAct = typeof p.action === 'string' && p.action.trim();
            const hasWords = Array.isArray(p.mentions) && p.mentions.some((k) => typeof k === 'string' && k.trim());
            if (!hasAct && !hasWords) err(pp, '행동(action) 또는 낱말(mentions) 중 하나는 있어야 함');
            if (hasAct && !actionIds.has(p.action.trim())) err(pp + '.action', `'${p.action}' 액션이 없음`);
            else if (hasAct && (schema.actions || []).some((x) => x?.instant === true && x.id === p.action.trim())) warn(pp + '.action', `'${p.action}'는 누르는 즉시 처리하는 액션(instant)이라 시간 고정이 걸리지 않습니다 — 효과에 skip_min을 적으세요`);
            if (p.mode != null && !['set', 'add'].includes(p.mode)) err(pp + '.mode', 'mode는 set(고정 — 추정을 버림) | add(더하기)');
            if (hasWords) for (const k of p.mentions) {
              if (typeof k === 'string' && k.trim().length === 1) warn(pp + '.mentions', `낱말 '${k}'는 한 글자라 아무 문장에나 걸립니다`);
            }
          });
          if (T.pins.length && !vars.some((v) => v.id === SKIP_MIN))
            warn('$.time.pins', `고정표는 ${SKIP_MIN} 변수에 굳힙니다 — 변수가 없어 고정값이 버려집니다. 시간 탭 [진행 변수 만들기]로 만드세요`);
        }
      }
      // 진행 입구 — explicit인데 skip 변수가 하나도 없으면 시간이 영영 안 흐른다
      const skipDefs = vars.filter((v) => v.id === SKIP_DAY || v.id === SKIP_MIN);
      if ((T.advance ?? 'explicit') === 'explicit' && !skipDefs.length)
        warn('$.time', `advance가 explicit인데 ${SKIP_DAY}/${SKIP_MIN} 변수가 없습니다 — 시간을 진행할 입구가 없어 `
          + '날짜가 영영 멈춥니다. int 변수를 만들어 allow에 올리거나(보조가 보고) 액션 효과로 굳히세요');
      for (const sv of skipDefs) {
        if (sv.type !== 'int')
          err(`$.vars`, `'${sv.id}'는 시간 진행 입구라 int여야 합니다 (현재: ${sv.type}) — 엔진이 매 턴 소비 후 0으로 되돌립니다`);
        else if (sv.min == null || sv.min < 0)
          warn('$.vars', `'${sv.id}'에 min: 0을 권합니다 — 음수 진행은 무시되지만 화면에는 음수가 남습니다`);
      }
    }
  }

  const listIds = new Set(vars.filter((v) => v.type === 'list').map((v) => v.id));
  // 판정 id는 여기서 미리 모은다 — 이벤트·액션의 check 참조 검사가 checks 구조 검증보다 먼저 돈다
  const checkIds = new Set((Array.isArray(schema.checks) ? schema.checks : []).map((c) => c.id).filter(Boolean));
  const checkRef = (x, p) => {
    if (x.check != null && (typeof x.check !== 'string' || !checkIds.has(x.check)))
      err(p, `check '${x.check}'가 checks(판정)에 없음`);
  };
  // 갈림길(choices) — 이벤트의 속성. 터지면 pending으로 들어가 유저가 /선택으로 고른다.
  // strict(v1.8.0) 어휘 — true/'last'(맨 끝 = 최악 규약) · 'random' · false/없음
  const strictOk = (v) => v == null || v === true || v === false || v === 'last' || v === 'random';
  // 보조 갈림길 트리거 (v1.8.0) — events[].liveChoices: true. 설정(liveChoices)이 없으면 깃발은 안 선다
  // 여러 벌(v1.13.0): 배열이면 벌마다 id — 트리거는 true(첫 벌) 또는 그 id
  const liveSets = Array.isArray(schema.liveChoices) ? schema.liveChoices : schema.liveChoices != null ? [schema.liveChoices] : [];
  const checkLiveTrigger = (e, p) => {
    if (e.liveChoices == null) return;
    if (typeof e.liveChoices === 'string') {
      if (!liveSets.some((L) => L?.id === e.liveChoices)) err(p, `liveChoices '${e.liveChoices}' — 그 id의 보조 갈림길 벌이 없습니다`);
      return;
    }
    if (typeof e.liveChoices !== 'boolean') { err(p, 'liveChoices는 true/false 또는 벌 id (보조 갈림길 트리거)'); return; }
    if (e.liveChoices && !liveSets.length) warn(p, 'liveChoices: true인데 최상위 liveChoices 설정이 없습니다 — 트리거가 무시됩니다');
    if (e.liveChoices && Array.isArray(e.choices) && e.choices.length) warn(p, '이 이벤트는 스키마 갈림길(choices)이라 보조 갈림길 트리거는 그 갈림길이 풀린 뒤에야 듣습니다 (동시 1개)');
  };
  // 사건 글의 {변수} (v1.70.0) — 못 채우는 것은 그대로 나가니 경고만. 전부터 글자로 {…}를 쓰던 봇이 갑자기 안 깔리면 안 된다
  const softRefs = (text, p) => checkTemplateRefs(text, p, allIds, (at, msg) => warn(at, `${msg} — 못 채우고 그대로 나갑니다`));
  const checkChoices = (e, p) => {
    if (e.choices == null) {
      if (e.timeout != null) warn(p, 'timeout은 choices(갈림길)와 함께 쓰는 값입니다 — choices가 없어 무시됩니다');
      if (e.strict != null) warn(p, 'strict는 choices(갈림길)와 함께 쓰는 값입니다 — choices가 없어 무시됩니다');
      return;
    }
    if (!Array.isArray(e.choices) || !e.choices.length) { err(p, 'choices는 비어있지 않은 배열이어야 함'); return; }
    if (e.choices.length === 1) warn(p, '선택지가 하나뿐입니다 — 갈림길이 아닙니다. 둘 이상을 두거나 choices를 빼세요');
    if (!strictOk(e.strict)) err(p, "strict는 true/false 또는 'last'/'random'이어야 함 (고르지 않고 보내면 시스템이 정하는 강제 갈림길)");
    e.choices.forEach((c, ci) => {
      const cp = `${p}.choices[${ci}]`;
      if (!c.label || typeof c.label !== 'string' || !c.label.trim()) err(cp, '선택지 label 필요');
      if (c.when != null) checkExpr(c.when, cp + '.when', allIds, err, { allowRand: false });
      (c.effects || []).forEach((r, j) => checkSet(r, `${cp}.effects[${j}]`));
      if (c.inject != null && typeof c.inject !== 'string') err(cp, 'inject는 문자열');
      for (const k of ['label', 'inject']) if (typeof c[k] === 'string') softRefs(c[k], `${cp}.${k}`);
      checkRef(c, cp); // 선택지 판정 (v1.8.0) — 고르면 굴린다
    });
    const last = e.choices[e.choices.length - 1];
    const strict = e.strict === true || e.strict === 'last' || e.strict === 'random';
    if (last && last.when)
      warn(p, '마지막 선택지에 조건(when)이 있습니다 — 타임아웃 자동 결정은 마지막 항목을 고르는데, '
        + '잠겨 있으면 아무 효과 없이 지나갑니다. 마지막은 조건 없는 항목("외면한다"류)을 권합니다');
    if (e.timeout == null && !strict)
      warn(p, 'timeout이 없습니다 — 고를 때까지 다른 갈림길이 전부 막히고, 선택지가 만질 변수는 보조 AI에서 계속 빠집니다. 2~4턴을 권합니다');
    else if (e.timeout != null && (typeof e.timeout !== 'number' || !Number.isInteger(e.timeout) || e.timeout < 1))
      err(p, 'timeout은 1 이상의 정수여야 함');
    const seen = new Set();
    for (const c of e.choices) {
      const k = String(c.label ?? '').trim();
      if (k && seen.has(k)) { warn(p, `선택지 라벨 '${k}'이 겹칩니다 — /선택 이름 매칭이 모호해집니다 (번호로는 됩니다)`); break; }
      seen.add(k);
    }
  };
  // exprIds: 판정 등급의 when/effects는 roll/mod/total(/vs)을 임시 식별자로 쓸 수 있다
  // 추첨 (v1.18.0) — 풀 id·풀별 이름·변수 정의 (checkSet의 sample 분기가 쓴다)
  const poolIds = new Set(sampleMod.poolsConfig(schema).map((x) => x.id));
  const poolNamesById = sampleMod.poolNames(schema);
  const varDefs = new Map(vars.filter((v) => v && typeof v === 'object').map((v) => [v.id, v]));
  /** 식이 통째로 내는 글자들 — 'A' 또는 조건 ? 'A' : 'B' 꼴만 */
  const literalsOf = (src) => { const out = [], walk = (n) => { if (n.t === 'str') out.push(n.v); else if (n.t === 'ternary') { walk(n.a); walk(n.b); } }; try { walk(parse(String(src))); } catch { /* 문법 오류는 checkExpr가 말한다 */ } return out; };
  const checkSet = (rule, p, exprIds = allIds) => {
    // 효과 줄에 적은 조건은 읽지 않는다 (v1.59.0) — "when"을 달아 두고 조건이 맞을 때만 도는 줄로 알았는데 매 턴 돌았다
    if (rule && typeof rule === 'object') for (const k of ['when', 'if', 'cond', 'condition']) if (rule[k] !== undefined) warn(p, `효과 줄의 ${k}는 읽지 않습니다 — 늘 실행됩니다. 조건은 식 안에 적으세요: "조건 ? 바뀐 값 : 지금 값"`);
    // 추첨 (v1.18.0) { sample, into, n, leader?, exclude?, stable?, append? }
    if (rule && typeof rule === 'object' && rule.sample !== undefined) {
      sampleMod.validateSampleEffect(rule, p, { err, warn, listIds, poolIds, poolNames: poolNamesById, varDefs,
        checkExpr: (src, pp) => checkExpr(src, pp, exprIds, err, { allowRand: true }) });
      return;
    }
    // 동적 시트 (v1.27.0) { sheet: true | [시트 이름] } — 갱신 요청. 이름은 마커(스키마 밖)에 있을 수 있어 존재는 안 본다
    if (rule && typeof rule === 'object' && rule.sheet !== undefined) {
      sheetMod.validateSheetEffect(rule, p, { err, warn });
      if (!sheetsOn) err(p, 'sheet 효과를 쓰려면 sheets 절(시트 기능)이 켜져 있어야 함 — [시트] 탭에서 켜세요');
      return;
    }
    // 체크포인트 (v1.11.0)
    if (rule && typeof rule === 'object' && rule.checkpoint !== undefined) {
      if (!cpMod.CP_OPS.includes(rule.checkpoint)) err(p, `checkpoint는 'save' 또는 'load' (현재: '${rule.checkpoint}')`);
      if (rule.slot != null && (typeof rule.slot !== 'string' || !cpMod.SLOT_RE.test(rule.slot)))
        err(p, `checkpoint slot은 영문 식별자 24자 이내 (현재: '${rule.slot}')`);
      if (rule.set !== undefined || rule.list !== undefined)
        err(p, 'checkpoint 효과에 set/list를 같이 쓸 수 없음 — 효과를 두 줄로 나누세요');
      return;
    }
    // 무대 뒤 개입 (v1.12.0)
    if (rule && typeof rule === 'object' && rule.front !== undefined) {
      if (!frontIds.has(rule.front)) err(p, `front 효과 대상 '${rule.front}'이 fronts에 없음`);
      if (rule.set !== undefined || rule.list !== undefined || rule.checkpoint !== undefined)
        err(p, 'front 효과에 set/list/checkpoint를 같이 쓸 수 없음 — 효과를 두 줄로 나누세요');
      if (rule.add == null || rule.add === '') err(p, 'front 효과엔 add(더할 양 — 음수면 늦춘다)가 필요함');
      else checkExpr(String(rule.add), p + '.add', exprIds, err, { allowRand: true });
      return;
    }
    // 사건 게이지 개입 (v1.14.0) { gauge: 식 } — 더할 양(음수면 늦춘다)
    if (rule && typeof rule === 'object' && rule.gauge !== undefined) {
      if (!gaugeOn) err(p, 'gauge 효과를 쓰려면 rules.randomEvents.gauge(사건 게이지)가 켜져 있어야 함');
      if (rule.set !== undefined || rule.list !== undefined || rule.checkpoint !== undefined || rule.front !== undefined)
        err(p, 'gauge 효과에 set/list/checkpoint/front를 같이 쓸 수 없음 — 효과를 두 줄로 나누세요');
      if (rule.gauge == null || rule.gauge === '') err(p, 'gauge 효과엔 더할 양이 필요함 (음수면 늦춘다)');
      else checkExpr(String(rule.gauge), p + '.gauge', exprIds, err, { allowRand: true });
      if (rule.stream != null && !streamIds.has(rule.stream)) err(p, `gauge 효과의 줄기 '${rule.stream}'이 rules.randomEvents.streams에 없음`);
      return;
    }
    // 목록 효과 { list, add, remove, expire }
    if (rule.list !== undefined) {
      if (!listIds.has(rule.list)) err(p, `list 효과 대상 '${rule.list}'이 목록(list) 변수가 아님`);
      if (rule.add != null && !Array.isArray(rule.add)) err(p, 'add는 배열이어야 함');
      if (rule.remove != null && !Array.isArray(rule.remove)) err(p, 'remove는 배열이어야 함');
      if (rule.expire != null) {
        if (typeof rule.expire !== 'string') err(p, 'expire는 수식 문자열이어야 함 (예: "day")');
        else checkExpr(rule.expire, p + '.expire', exprIds, err, { allowRand: false });
      }
      if (rule.keepOverdue != null) {
        if (typeof rule.keepOverdue !== 'boolean') err(p, 'keepOverdue는 true/false');
        else if (rule.keepOverdue && rule.expire == null)
          warn(p, 'keepOverdue는 expire(기한 시계)와 같이 써야 뜻이 있음 — 시계가 없으면 @기한을 셀 수 없다');
      }
      if (rule.add == null && rule.remove == null && rule.expire == null)
        warn(p, 'add/remove/expire가 모두 없는 list 효과');
      return;
    }
    if (!ids.has(rule.set)) err(p, `set 대상 '${rule.set}'이 vars에 없음 (derived는 set 불가)`);
    else if (listIds.has(rule.set)) err(p, `목록 '${rule.set}'은 수식 set 불가 — list 효과(add/remove)를 사용`);
    const kind = checkExpr(rule.expr, p + '.expr', exprIds, err, { allowRand: true }), def = varDefs.get(rule.set);
    if ((def?.type === 'int' || def?.type === 'float') && (kind === 'str' || kind === 'text')) warn(p + '.expr', `숫자 변수 '${rule.set}'에 글이 들어갑니다 — 0이 되거나 엉뚱한 수가 됩니다`);
    if (def?.type === 'enum' && Array.isArray(def.enum)) for (const w of literalsOf(rule.expr)) if (!def.enum.includes(w)) warn(p + '.expr', `'${w}'은(는) '${rule.set}'의 선택지(${def.enum.slice(0, 6).join(' | ')}${def.enum.length > 6 ? ' …' : ''})에 없습니다 — 이 효과는 아무것도 안 바꿉니다`);
  };

  // ── rules ──
  const rules = schema.rules || {};
  (rules.onTurn || []).forEach((r, i) => {
    checkSet(r, `$.rules.onTurn[${i}]`);
    if (r && r.sheet !== undefined) err(`$.rules.onTurn[${i}]`, 'onTurn에서 시트 갱신(sheet)을 걸면 매 턴 갱신이 돈다 — 이벤트·액션·막 진입에 두세요');
    if (r && r.checkpoint === 'load') err(`$.rules.onTurn[${i}]`, 'onTurn에서 되감기(load)를 하면 매 턴 되감겨 이야기가 영영 제자리입니다 — 게임오버 이벤트·선택지에 두세요');
  });
  // 시간 등호 + 래치 없음 — 명시적 진행에서는 하루가 여러 턴이라 `dom == 급여일`이 래치 없이는
  // 그 날 내내 매 턴 발동한다 (실측: 맨션봇 급여일 중복 지급). 진단 시뮬은 하루=1턴을 가정해
  // 이 사고를 못 보므로 정적 린트가 유일한 방어선이다. 랜덤 표는 추첨+쿨다운이 빈도를 이미
  // 조절하므로 조건 이벤트만 본다 (계절 분위기 랜덤까지 잡으면 정상 설계를 나무라게 된다).
  if (tcfg && tcfg.advance === 'explicit' && tcfg.expose.length) {
    const eqRe = new RegExp(`\\b(${tcfg.expose.join('|')})\\s*==`);
    (rules.events || []).forEach((e, i) => {
      if (!e.when || e.once) return;
      const m = String(e.when).match(eqRe);
      if (!m) return;
      let whenVars = [];
      try { whenVars = referencedVars(e.when).filter((n) => ids.has(n)); } catch { return; }
      // 효과가 조건 속 변수를 만지면 래치로 본다 (rent_billed 패턴)
      if ((e.effects || []).some((f) => whenVars.includes(f.set))) return;
      warn(`$.rules.events[${i}]`, `'${e.id}'의 시간 등호 조건(\`${m[1]} ==\`)은 그 날(시각) 내내 참입니다 — `
        + '명시적 진행에서는 하루가 여러 턴이라 매 턴 발동합니다. '
        + '경보 플래그 래치(when에 "and not 플래그" + 효과로 플래그 세움)나 "마지막 처리 월" 기록 변수로 막으세요');
    });
  }
  const eventIds = new Set();
  (rules.events || []).forEach((e, i) => {
    const p = `$.rules.events[${i}]`;
    if (!e.id) err(p, '이벤트 id 필요');
    else if (eventIds.has(e.id)) err(p, `중복 이벤트 id: '${e.id}'`);
    else eventIds.add(e.id);
    checkExpr(e.when, p + '.when', allIds, err, { allowRand: false });
    (e.effects || []).forEach((r, j) => checkSet(r, `${p}.effects[${j}]`));
    if (e.notify != null && typeof e.notify !== 'string') err(p, 'notify는 문자열');
    else softRefs(e.notify, p + '.notify');
    checkRef(e, p);
    checkChoices(e, p);
    checkLiveTrigger(e, p);
  });
  const re = rules.randomEvents;
  if (re) {
    // 사건 게이지 (v1.14.0) — 있으면 chancePerTurn 대신 이것이 빈도를 정한다
    const g = re.gauge;
    const checkGauge = (g, gp, mine) => {   // 줄기마다 같은 검사 (v1.70.0)
        const rateOk = (x, k) => {
          if (x == null) return;
          if (typeof x === 'string') { if (x.trim()) checkExpr(x, `${gp}.${k}`, allIds, err, { allowRand: false }); }
          else if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) err(`${gp}.${k}`, `${k}는 0 이상 숫자 또는 식`);
        };
        rateOk(g.perDay, 'perDay'); rateOk(g.perTurn, 'perTurn');
        if (g.jitter != null && (typeof g.jitter !== 'number' || g.jitter < 0 || g.jitter > 1)) err(`${gp}.jitter`, 'jitter는 0~1 (0.5면 차는 양이 ×0.5~×1.5)');
        if (g.cooldown != null && (typeof g.cooldown !== 'number' || !Number.isFinite(g.cooldown) || g.cooldown < 0)) err(`${gp}.cooldown`, 'cooldown은 0 이상 숫자 (터진 뒤 안 차는 날 — 시간 체계가 없으면 턴)');
        const zero = (x) => x == null || x === 0 || (typeof x === 'string' && !x.trim());
        if (zero(g.perDay) && zero(g.perTurn)) warn(gp, '게이지가 영영 안 찹니다 — perDay·perTurn이 둘 다 0이면 gauge 효과로만 찹니다');
        if (!tcfg && !zero(g.perDay)) warn(`${gp}.perDay`, '시간 체계(time)가 없는 봇이라 perDay는 한 턴 = 하루로 찹니다');
        // 징조 선 (v1.14.1) — 1~99, 끄려면 0/false. 비우면 표에 omen이 있을 때 80
        if (g.omenAt != null && g.omenAt !== false && (typeof g.omenAt !== 'number' || g.omenAt < 0 || g.omenAt >= 100))
          err(`${gp}.omenAt`, 'omenAt은 1~99 (게이지가 이 선을 넘으면 다음 사건의 징조가 비친다) — 끄려면 0');
        const omens = (re.table || []).filter((e) => e && mine(e) && typeof e.omen === 'string' && e.omen.trim()).length;
        if ((g.omenAt === 0 || g.omenAt === false) && omens) warn(`${gp}.omenAt`, `징조가 꺼져 있어 omen ${omens}개가 안 비칩니다`);
    };
    // 사건 줄기 (v1.70.0) — 게이지를 켠 봇만. 줄기마다 제 게이지로 차고 제 표에서 뽑는다
    if (re.streams != null) {
      const P = '$.rules.randomEvents.streams';
      if (!Array.isArray(re.streams)) err(P, 'streams는 [{ id, label?, perDay, jitter?, cooldown?, ff? }] 배열이어야 함');
      else {
        const seen = new Set();
        if (re.streams.length && !gaugeOn) err(P, '사건 줄기는 게이지(gauge)를 켠 봇에서만 씁니다 — 본 줄기의 gauge부터 넣으세요');
        re.streams.forEach((s, i) => {
          const sp = `${P}[${i}]`;
          if (!s || typeof s !== 'object' || Array.isArray(s)) { err(sp, '줄기는 객체여야 함 — { id, perDay, … }'); return; }
          if (typeof s.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(s.id)) err(sp, '줄기 id 필요 — 영문자로 시작, 영문 · 숫자 · _만 (예: people)');
          else if (seen.has(s.id)) err(sp, `줄기 id '${s.id}'이 두 번 있음`);
          else seen.add(s.id);
          for (const k of Object.keys(s)) if (!STREAM_KEYS.includes(k) && !k.startsWith('_')) warn(`${sp}.${k}`, `알 수 없는 칸 '${k}' — 줄기가 읽는 칸은 ${STREAM_KEYS.join(' · ')}`);
          if (s.label != null && typeof s.label !== 'string') err(`${sp}.label`, 'label은 문자열');
          if (s.ff != null && typeof s.ff !== 'boolean') err(`${sp}.ff`, 'ff는 true/false — false면 ⏩ 빨리 가기로 건너뛴 날은 안 셉니다');
          checkGauge(s, sp, (e) => e.stream === s.id);
          if (typeof s.id === 'string' && !(re.table || []).some((e) => e && e.stream === s.id)) warn(sp, `줄기 '${s.id}'에 든 사건이 없습니다 — 사건 항목에 "stream": "${s.id}"를 적으세요`);
        });
      }
    }
    if (re.gap != null) {
      if (typeof re.gap !== 'number' || !Number.isFinite(re.gap) || re.gap < 0) err('$.rules.randomEvents.gap', 'gap은 0 이상 숫자 (줄기가 달라도 사건 사이에 띄우는 날)');
      else if (re.gap && !streamIds.size) warn('$.rules.randomEvents.gap', 'gap은 사건 줄기(streams)가 있을 때만 씁니다 — 줄기 하나면 gauge.cooldown이 그 몫을 합니다');
    }
    if (g != null) {
      const gp = '$.rules.randomEvents.gauge';
      if (typeof g !== 'object' || Array.isArray(g)) err(gp, 'gauge는 객체여야 함 — { perDay, perTurn, jitter, cooldown }');
      else {
        checkGauge(g, gp, (e) => !streamIds.has(e.stream));
        if (re.chancePerTurn != null && re.chancePerTurn !== 0) warn('$.rules.randomEvents.chancePerTurn', '게이지(gauge)가 켜져 있어 chancePerTurn은 안 쓰입니다');
      }
    } else if (typeof re.chancePerTurn === 'string') {
      // 숫자 또는 식 (v0.89.1) — 식은 0~1 스케일. 난이도 변수를 읽어 프리셋마다 빈도가 달라진다.
      checkExpr(re.chancePerTurn, '$.rules.randomEvents.chancePerTurn', allIds, err, { allowRand: false });
    } else if (typeof re.chancePerTurn !== 'number' || re.chancePerTurn < 0 || re.chancePerTurn > 1)
      err('$.rules.randomEvents.chancePerTurn', '0~1 사이 숫자 또는 식(0~1 스케일) 필요 — 또는 gauge(사건 게이지)');
    (re.table || []).forEach((e, i) => {
      const p = `$.rules.randomEvents.table[${i}]`;
      if (!e.id) err(p, '이벤트 id 필요');
      else if (eventIds.has(e.id)) err(p, `중복 이벤트 id: '${e.id}'`);
      else eventIds.add(e.id);
      if (e.weight != null && (typeof e.weight !== 'number' || e.weight <= 0)) err(p, 'weight는 양수');
      // cooldown 타입 (v1.14.5) — 문자열이면 엔진 비교가 NaN이 되어 쿨다운이 조용히 꺼진다
      if (e.cooldown != null && (typeof e.cooldown !== 'number' || !Number.isFinite(e.cooldown) || e.cooldown < 0)) err(p + '.cooldown', 'cooldown은 0 이상의 숫자');
      if (e.when != null) checkExpr(e.when, p + '.when', allIds, err, { allowRand: false });
      // 징조 글 (v1.14.1) — 사건 게이지가 미리 뽑아 둔 다음 사건이면 메인에 이유 없는 징후로 깔린다. 게이지가 없으면 비칠 자리가 없다
      if (e.omen != null) {
        if (typeof e.omen !== 'string') err(p + '.omen', 'omen은 문자열 (그 사건이 오기 전 주변에 비치는 겉모습)');
        else if (e.omen.trim() && !gaugeOn) warn(p + '.omen', 'omen(징조)은 사건 게이지(gauge)에서만 비칩니다 — 확률 방식에선 다음 사건을 미리 모른다');
      }
      if (e.stream != null && !streamIds.has(e.stream)) err(p + '.stream', `줄기 '${e.stream}'이 rules.randomEvents.streams에 없음${streamIds.size ? ` — 있는 것: ${[...streamIds].join(' · ')}` : ''}`);
      if (typeof e.notify === 'string') softRefs(e.notify, p + '.notify');
      (e.effects || []).forEach((r, j) => checkSet(r, `${p}.effects[${j}]`));
      checkRef(e, p);
      checkChoices(e, p);
      checkLiveTrigger(e, p);
    });
  }

  // ── updater ──
  const up = schema.updater || {};
  if (up.contextTurns != null
      && (typeof up.contextTurns !== 'number' || !Number.isInteger(up.contextTurns)
          || up.contextTurns < 1 || up.contextTurns > 5))
    err('$.updater.contextTurns', '보조모델에 보낼 최근 대화 턴 수는 1~5 사이 정수여야 함');
  // 감지 신고 (v0.74) — 기본 켜짐이라 false만 저장된다. 다른 값이 오면 조용히 켜진 채
  // 돌아가므로 알려 준다
  if (up.wordDetect != null && typeof up.wordDetect !== 'boolean')
    err('$.updater.wordDetect', `wordDetect는 true/false여야 함 (현재: '${up.wordDetect}')`);
  const varById = Object.fromEntries(vars.map((v) => [v.id, v]));
  const allowSeen = new Set();
  (up.allow || []).forEach((a, i) => {
    const p = `$.updater.allow[${i}]`;
    const v = varById[a.id];
    if (!v) { err(p, `allow 대상 '${a.id}'이 vars에 없음`); return; }
    // 중복 id (v1.14.5) — 둘 다 열리면 프롬프트엔 상한이 다른 두 줄, 적용은 마지막 항목의 상한
    if (allowSeen.has(a.id)) err(p, `allow에 '${a.id}'이 두 번 있음 — 하나로 합치세요`);
    allowSeen.add(a.id);
    // 한도를 거는 쪽이 오히려 드물다. 변수 자체에 min/max가 있으면 값이 이미 묶여 있으므로
    // 경고하지 않는다 — 안 그러면 숫자 변수 수만큼 경고가 쏟아져 진짜 지적이 묻힌다.
    // 위아래 어느 쪽으로도 막혀 있지 않은 변수만 남긴다.
    if ((v.type === 'int' || v.type === 'float')
        && a.maxDelta == null && a.maxGain == null && a.maxLoss == null
        && v.min == null && v.max == null)
      warn(p, `숫자형 '${a.id}'은 범위(min/max)도 증감 한도(maxDelta)도 없습니다 — AI가 어떤 값으로도 바꿀 수 있습니다`);
    for (const capKey of ['maxDelta', 'maxGain', 'maxLoss']) {
      if (a[capKey] != null && (typeof a[capKey] !== 'number' || a[capKey] < 0))
        err(p, `${capKey}는 0 이상의 숫자여야 함`);
    }
    // mentions — 이번 턴 글에 그 낱말이 있을 때만 열어 준다 (로어북 키워드와 같은 방식)
    if (a.mentions != null) {
      if (a.mentions === true) {
        if (!v.label) err(p, `mentions: true는 label을 낱말로 씁니다 — '${a.id}'에 label이 없습니다`);
        else if (v.label.length <= 1)
          warn(p, `'${v.label}'은 한 글자라 아무 문장에나 걸립니다 — mentions에 더 긴 말을 직접 적으세요`);
      } else {
        const keys = [].concat(a.mentions);
        if (!keys.length || keys.some((k) => typeof k !== 'string' || !k.trim()))
          err(p, 'mentions는 true이거나 비어있지 않은 문자열(또는 그 배열)이어야 함');
        else if (keys.some((k) => k.trim().length <= 1))
          warn(p, `${p}의 낱말 중 한 글자짜리가 있습니다 — 아무 문장에나 걸립니다`);
        else {
          // 문장 종결형 낱말 (v0.73) — 부분일치는 음절 단위라 "다쳤다"는 그 한 꼴에만 걸린다
          // ("다쳤고"를 놓친다. ⚠ 어간 "다치"도 답이 아니다 — "다치었다"→"다쳤다" 축약으로
          // 어간 음절이 사라진다). 끝의 '다'만 떼면("다쳤") 걸리는 폭이 순증한다. 과거형 축약
          // 음절 + '다'로 끝나는 키만 잡는다 — 명사가 이 꼴로 끝나는 일은 없어 오탐이 없다.
          const conj = keys.find((k) => /[했됐였았었쳤졌렸겼났왔갔섰샀탔]다$/.test(k.trim()));
          if (conj) warn(p, `'${conj.trim()}'은 그 꼴 그대로일 때만 걸립니다 — 끝의 '다'를 떼세요`
            + ` ("${conj.trim().slice(0, -1)}"이면 "${conj.trim().slice(0, -1)}고" 같은 다른 어미에도 걸립니다)`);
        }
      }
      // 낱말이 어떤 변수의 format 단위 문자열에 들어 있으면 사실상 항상 열린다 —
      // 상태창이 매 턴 그 단위를 찍고("70골드"), 모델도 같은 단위로 값을 말하기 때문이다.
      // (실측 사고: 대장간 봇 — funds의 낱말 "골드"가 "{v}골드" 포맷에 포함 → 매 턴 개방 → 돈 자동 증식)
      {
        const mentionKeys = (a.mentions === true ? [v.label] : [].concat(a.mentions))
          .filter((k) => typeof k === 'string' && k.trim());
        const fmtOwners = vars.concat(schema.derived || []).filter((x) => typeof x.format === 'string');
        for (const k of mentionKeys) {
          const hit = fmtOwners.find((x) => x.format.toLowerCase().includes(k.trim().toLowerCase()));
          if (hit) {
            warn(p, `낱말 '${k.trim()}'이 '${hit.id}'의 표시 형식('${hit.format}')에 들어 있습니다`
              + ` — 상태창이 매 턴 이 단위를 찍으므로 사실상 항상 열립니다. 거래가 실제로 일어났을 때만 나오는 표현으로 바꾸세요`);
            break; // 변수당 한 번이면 충분 — 경고 폭주 방지
          }
        }
      }
    }
    // whenArmed(액션 잠금) — 그 액션이 무장·발동된 턴에만 보조 AI에게 열린다
    if (a.whenArmed != null) {
      const ids = [].concat(a.whenArmed);
      const actionIds = new Set((schema.actions || []).map((x) => x.id)), instantIds = new Set((schema.actions || []).filter((x) => x?.instant === true).map((x) => x.id));
      if (!ids.length || ids.some((k) => typeof k !== 'string' || !k.trim()))
        err(p, 'whenArmed는 액션 id 문자열(또는 그 배열)이어야 함');
      else {
        for (const k of ids) {
          if (!actionIds.has(k)) err(p, `whenArmed의 '${k}'가 actions에 없음`);
          else if (instantIds.has(k)) warn(p, `whenArmed의 '${k}'는 누르는 즉시 처리하는 액션(instant)입니다 — 걸리는 턴이 없어 이 변수는 영영 안 열립니다. when(조건)으로 여세요`);
        }
      }
    }
    // 조건 잠금 (v1.14.3) — 변수 상태로 여닫는 조건식. rand 금지: 턴마다 흔들리면 열림이 복권이 된다
    if (a.when != null) {
      if (typeof a.when !== 'string') err(p + '.when', 'when(조건 잠금)은 조건식 문자열이어야 함');
      else checkExpr(a.when, p + '.when', allIds, err, { allowRand: false });
    }
    // 값마다 여닫기 (v1.32.0) — 닫힌 값은 보조가 보지도 고르지도 못한다
    if (a.values != null) {
      const v = varById[a.id];
      if (typeof a.values !== 'object' || Array.isArray(a.values)) err(p + '.values', 'values는 { "값": "조건식" } 객체여야 함');
      else if (v && v.type !== 'enum') err(p + '.values', 'values는 enum 변수에만 씁니다');
      else for (const [k, e] of Object.entries(a.values)) {
        if (v && !v.enum?.includes(k)) err(`${p}.values.${k}`, `'${k}'은(는) '${a.id}'의 enum에 없음`);
        checkExpr(e, `${p}.values.${k}`, allIds, err, { allowRand: false });
      }
    }
    // (text의 maxLength 미지정은 기본 200자가 적용되는 정상 동작이라 경고하지 않음)
  });

  // 한 낱말이 다른 낱말 안에 들어 있는 건 auxAllowList가 '가려짐'으로 처리하므로 결함이 아니다.
  // 문제가 될 수 있는 건 **똑같은 낱말**이다 — 어느 쪽을 열지 가릴 방법이 없어 늘 함께 열린다.
  // 단, 한 인물의 변수 묶음(호감·기분·위치…)이 낱말을 공유하는 건 정상 설계다. 그래서
  // 낱말 집합이 완전히 같은 변수들은 묶음당 한 줄로 접고(인물당 5~6개면 수백 줄이 나온다),
  // 서로 다른 묶음에 걸친 낱말만 진짜 겹침으로 경고한다.
  {
    const entries = [];
    for (const a of (up.allow || [])) {
      if (!a.mentions) continue;
      const v = varById[a.id];
      const keys = [...new Set((a.mentions === true ? [v?.label] : [].concat(a.mentions))
        .filter((k) => typeof k === 'string' && k.trim())
        .map((k) => k.trim().toLowerCase()))];
      if (keys.length) entries.push({ id: a.id, keys, sig: [...keys].sort().join('\u0000') });
    }
    const bySig = new Map(); // 낱말 집합 서명 → 그 집합을 그대로 쓰는 변수 id들
    for (const e of entries) {
      if (!bySig.has(e.sig)) bySig.set(e.sig, []);
      bySig.get(e.sig).push(e.id);
    }
    for (const [sig, ids] of bySig) {
      if (ids.length < 2) continue;
      const words = sig.split('\u0000');
      const wordStr = words.slice(0, 3).map((w) => `'${w}'`).join('·')
        + (words.length > 3 ? ` 외 ${words.length - 3}낱말` : '');
      warn('$.updater.allow', `${wordStr}을 ${ids[0]} 등 ${ids.length}개 변수가 같이 씁니다 — 늘 함께 열립니다.`
        + ' 한 인물·주제 묶음이면 정상이고, 무관한 변수라면 낱말을 나누세요');
    }
    // 묶음 경계를 넘는 낱말 — 이 낱말 하나가 서로 다른 묶음을 전부 열어버린다
    const byWord = new Map(); // 낱말 → { sigs, ids }
    for (const e of entries) {
      for (const k of e.keys) {
        if (!byWord.has(k)) byWord.set(k, { sigs: new Set(), ids: [] });
        const slot = byWord.get(k);
        slot.sigs.add(e.sig); slot.ids.push(e.id);
      }
    }
    for (const [k, slot] of byWord) {
      if (slot.sigs.size < 2) continue;
      warn('$.updater.allow', `'${k}'가 서로 다른 묶음의 변수 ${slot.ids.length}개(${slot.ids.slice(0, 2).join(', ')} …)에 걸쳐 있습니다`
        + ' — 이 낱말이 나오면 그 변수들이 전부 함께 열립니다. 의도가 아니면 한쪽을 다르게 적으세요');
    }
  }

  // ── suggest (다음 행동 제안, v0.43) ──
  if (schema.suggest != null) {
    if (typeof schema.suggest !== 'object' || Array.isArray(schema.suggest)) {
      err('$.suggest', 'suggest는 객체여야 함 — { count, guide }');
    } else {
      const sg = schema.suggest;
      if (sg.count != null && (!Number.isInteger(sg.count) || sg.count < 2 || sg.count > 4))
        err('$.suggest.count', '제안 개수는 2~4 사이 정수여야 함');
      if (sg.guide != null && typeof sg.guide !== 'string')
        err('$.suggest.guide', '제안 지침은 문자열이어야 함');
      if (typeof sg.guide === 'string' && sg.guide.length > 400)
        warn('$.suggest.guide', '제안 지침이 400자를 넘습니다 — 매 턴 보조 프롬프트에 실리는 글입니다');
      // (허용 변수가 없어도 제안을 켰으면 보조를 부른다 — engine.auxHasWork. 전엔 "제안도 뜨지 않습니다"라고 틀리게 말했다, v1.59.0)
    }
  }

  // ── promptState / statusUI ──
  if (schema.promptState?.template) {
    checkTemplateRefs(schema.promptState.template, '$.promptState.template', allIds, err);
  } else if (schema.statusUI && schema.statusUI.mode !== 'off' && (vars.length >= 6 || schema.time)) {
    // v1.5.3 실사고(얼헌) — 상태창은 화면에만 있다. 유저는 날짜를 보는데 모델은 못 봐서 서사가 혼자 날아갔다.
    // 문턱(변수 6개+ 또는 시간 체계)은 장난감 스키마를 벌주지 않기 위한 것
    warn('$.promptState.template',
      '상태창은 있는데 모델용 상태 블록(promptState.template)이 없습니다 — 상태창 HTML은 화면 전용이라 '
      + '메인 모델에게 가지 않습니다. 지금 이대로면 모델은 날짜·위치·소지금을 모른 채 씁니다. '
      + '"지금: {date} {time} · {location} · 소지금 {won}원" 식으로 한두 줄만 적어 주세요 (내장 템플릿은 150~550자).');
  }
  if (typeof schema.promptState?.eventPriority === 'string') {
    checkTemplateRefs(schema.promptState.eventPriority, '$.promptState.eventPriority', allIds, err);
  }
  if (typeof schema.promptState?.checkGuide === 'string') {
    checkTemplateRefs(schema.promptState.checkGuide, '$.promptState.checkGuide', allIds, err);
  }
  const ui = schema.statusUI || {};
  // 리수 채팅이 한 번 더 읽어서 생기는 고장 (v1.21.3) — 미리보기는 멀쩡해 보이니 여기서 알려 준다
  const chatCss = (css, p) => {
    const r = cssChatProblems(css);
    if (r.kill.length) warn(p, `리수 채팅이 이 CSS를 통째로 버립니다 — ${r.kill.join(' · ')}. 미리보기는 그 규칙만 빼고 그려서 멀쩡해 보입니다`);
    if (r.dead.length) warn(p, `${r.dead.join('·')} 안의 규칙은 리수 채팅에서 안 먹습니다 (리수가 안쪽 클래스에 접두를 안 붙입니다) — 밖으로 꺼내세요`);
  };
  const chatTpl = (tpl, p) => {
    const md = chatMarkdownLines(String(tpl).replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ''));
    if (md.length) warn(p, `"${md[0].slice(0, 40)}" 줄${md.length > 1 ? ` 외 ${md.length - 1}줄` : ''}이 리수 채팅에서 마크다운 문단(<p>·<br>)이 됩니다 — `
      + '미리보기엔 안 보이는 줄바꿈·여백이 낍니다. 감싸는 태그를 <div>로 시작하게 하거나, 그 앞 맨 바깥 빈 줄을 지우세요');
    const ids = fixedIdRefs(tpl);
    if (ids.length) warn(p, `${ids.slice(0, 3).join(' ')}에 {uid}가 없습니다 — 상태창은 메시지마다 그려져서 다른 메시지의 체크박스·탭이 눌립니다 (예: id="tab1-{uid}")`);
    chatCss(extractStyleCss(tpl), p);
  };
  if (typeof ui.customCSS === 'string' && ui.customCSS.trim()) chatCss(ui.customCSS, '$.statusUI.customCSS');
  if (ui.mode === 'template') {
    // <style> 블록은 CSS이므로 자리표시자 검사에서 제외 (통짜 붙여넣기 지원)
    const stripStyle = (s) => String(s).replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
    const conds = Array.isArray(ui.templates) ? ui.templates : [];
    if (!conds.length && (typeof ui.template !== 'string' || !ui.template.trim()))
      err('$.statusUI.template', '템플릿 모드인데 template이 비어 있음');
    if (typeof ui.template === 'string' && ui.template.trim()) {
      checkTemplateRefs(stripStyle(ui.template), '$.statusUI.template', allIds, err);
      chatTpl(ui.template, '$.statusUI.template');
    }

    const tplIds = new Set();
    let sawUnconditional = false;
    conds.forEach((t, i) => {
      const p = `$.statusUI.templates[${i}]`;
      if (!t || typeof t !== 'object') { err(p, '객체가 아님'); return; }
      // id는 CSS 클래스(.sim-tpl-<id>)가 되므로 반드시 안전한 이름이어야 한다
      if (!t.id || !ID_RE.test(t.id)) err(p, `잘못된 템플릿 id: '${t.id}' (영문자로 시작, 영문·숫자·_만)`);
      else if (tplIds.has(t.id)) err(p, `중복 템플릿 id: '${t.id}'`);
      else tplIds.add(t.id);
      if (typeof t.template !== 'string' || !t.template.trim()) err(p, 'template이 비어 있음');
      else { checkTemplateRefs(stripStyle(t.template), p + '.template', allIds, err); chatTpl(t.template, p + '.template'); }
      if (t.when != null && String(t.when).trim()) {
        checkExpr(t.when, p + '.when', allIds, err, { allowRand: false });
        if (sawUnconditional) warn(p, '조건 없는 템플릿보다 뒤에 있어 영원히 안 뜸 — 위로 올리세요');
      } else if (sawUnconditional) {
        warn(p, '조건 없는 템플릿이 이미 위에 있어 영원히 안 뜸');
      } else {
        sawUnconditional = true;
      }
    });
    // 어떤 조건도 안 맞을 때 그릴 게 없으면 상태창이 통째로 사라진다
    if (conds.length && !sawUnconditional && !(typeof ui.template === 'string' && ui.template.trim()))
      warn('$.statusUI.templates', '전부 조건부입니다 — 어느 조건도 안 맞는 순간엔 상태창이 안 보입니다. 조건 없는 템플릿을 맨 뒤에 하나 두세요');
    // 갈림길이 있는 봇의 템플릿 모드 — {choices}가 없으면 유저는 무슨 선택지가 있는지 알 길이 없다
    // (그룹 모드는 자동으로 붙으므로 해당 없음)
    {
      const hasChoiceEvents = [...(rules.events || []), ...(rules.randomEvents?.table || [])]
        .some((e) => Array.isArray(e.choices) && e.choices.length)
        || (schema.liveChoices != null && typeof schema.liveChoices === 'object'); // 보조 갈림길(v1.8.0)도 같은 자리에 그려진다
      const hasSlot = (typeof ui.template === 'string' && ui.template.includes('{choices}'))
        || conds.some((t) => String(t.template || '').includes('{choices}'));
      if (hasChoiceEvents && !hasSlot)
        warn('$.statusUI.template', '갈림길(choices) 이벤트가 있는데 템플릿 어디에도 {choices}가 없습니다 — 선택의 순간이 와도 유저는 선택지를 볼 수 없습니다');
    }
  }
  // 배치 — 탭·팝업은 두 장부터 의미가 있다. 한 장이면 조용히 쌓기로 되돌아가므로 알려 준다.
  if (ui.layout != null) {
    if (!['stack', 'tabs', 'accordion', 'popover'].includes(ui.layout))
      err('$.statusUI.layout', `layout은 stack|tabs|accordion|popover (현재: '${ui.layout}')`);
    else if (ui.mode === 'template')
      warn('$.statusUI.layout', '템플릿 모드에서는 배치를 제작자가 정하므로 layout이 무시됩니다');
    else if (['tabs', 'popover'].includes(ui.layout)) {
      const shown = (ui.groups || []).filter((g) => (g.visibility ?? 'show') !== 'hidden');
      const sheets = new Set(shown.map((g, i) => (tabName(g) ? 't:' + tabName(g) : i))).size; // 같은 tab은 한 장
      if (sheets < 2)
        warn('$.statusUI.layout', `${ui.layout}는 보이는 장이 둘 이상일 때 동작합니다 (현재 ${sheets}장) — 지금은 그냥 쌓입니다`);
      if (shown.some((g) => !g.label && !tabName(g)))
        warn('$.statusUI.layout', '이름 없는 그룹이 있습니다 — 탭·버튼에 "그룹 N"으로 나옵니다');
    }
  }
  if ((ui.layout ?? 'stack') === 'stack' && ui.mode !== 'template' && (ui.groups || []).some(tabName))
    warn('$.statusUI.layout', '그룹에 tab이 있지만 배치가 쌓기라 안 묶입니다 — tabs·accordion·popover에서 한 장이 됩니다');
  // 위치 (v1.0.2) — 렌더 위치만 바꾼다 (저장 마커는 항상 끝). 값이 틀리면 조용히 하단이 된다
  if (ui.position != null && !['top', 'bottom'].includes(ui.position))
    err('$.statusUI.position', `position은 top|bottom (현재: '${ui.position}')`);
  // 변화 로그 표시 (v0.72) — 값이 틀리면 조용히 기본값(collapsed)으로 그려지므로 알려 준다
  if (ui.changeLog != null && !['open', 'collapsed', 'off'].includes(ui.changeLog))
    err('$.statusUI.changeLog', `changeLog는 open|collapsed|off (현재: '${ui.changeLog}')`);
  (ui.groups || []).forEach((g, i) => {
    if (g.visibility != null && !['show', 'collapsed', 'hidden'].includes(g.visibility))
      err(`$.statusUI.groups[${i}]`, `visibility는 show|collapsed|hidden (현재: '${g.visibility}')`);
    if (g.showWhen != null) checkExpr(g.showWhen, `$.statusUI.groups[${i}].showWhen`, allIds, err, { allowRand: false });
    if (g.tab != null && !tabName(g)) err(`$.statusUI.groups[${i}].tab`, 'tab은 장 이름(글자) — 안 묶으려면 칸을 지운다');
    (g.items || []).forEach((it, j) => {
      const p = `$.statusUI.groups[${i}].items[${j}]`;
      if (!allIds.has(it.var)) err(p, `표시 대상 '${it.var}'이 정의되지 않음`);
      if (it.showWhen != null) checkExpr(it.showWhen, p + '.showWhen', allIds, err, { allowRand: false });
      if (it.bar?.max != null) checkExpr(String(it.bar.max), p + '.bar.max', allIds, err, { allowRand: false });
      if (it.color != null) checkExpr(it.color, p + '.color', allIds, err, { allowRand: false });
    });
  });

  // ── directives (상태 지시문) ──
  const dirIds = new Set();
  (schema.directives || []).forEach((d, i) => {
    const p = `$.directives[${i}]`;
    if (!d.id) err(p, '지시문 id 필요');
    else if (dirIds.has(d.id)) err(p, `중복 지시문 id: '${d.id}'`);
    else dirIds.add(d.id);
    checkExpr(d.when, p + '.when', allIds, err, { allowRand: false });
    if (typeof d.text !== 'string' || !d.text.trim()) err(p, '지시문 내용(text) 필요');
    else {
      checkTemplateRefs(d.text, p + '.text', allIds, err);
      // 지시문이 보조 담당 변수를 본문에서 직접 다루라고 지시 — 지시문은 메인 모델 전용이라
      // 그 규칙을 정작 상태를 갱신하는 보조 AI가 못 읽는다 (실측: day_gate가 day_advance
      // 세우기를 지시문에 적어 날짜가 계속 튐). {자리표시자}는 표시용이라 제외하고,
      // stage처럼 산문에 자연히 나오는 일반 영단어 id는 오탐이 커서 '_' 든 id만 본다.
      const bare = d.text.replace(/\{[^{}]*\}/g, '');
      const hit = (up.allow || []).map((a) => a.id)
        .filter((x) => typeof x === 'string' && x.includes('_'))
        .find((x) => new RegExp(`\\b${x}\\b`).test(bare));
      if (hit) {
        warn(p, `지시문 '${d.id}'가 보조 AI 담당 변수 '${hit}'를 직접 조작하라고 지시하는 것으로 보입니다 — `
          + '지시문은 메인 모델 전용이라, 상태를 갱신하는 보조 AI는 이 규칙을 영영 못 읽습니다. '
          + `그 규칙은 '${hit}'의 desc(설명)나 updater.guide로 옮기세요`);
      }
    }
  });

  // ── setup ──
  const setup = schema.setup;
  if (setup) {
    const presetIds = new Set();
    (setup.presets || []).forEach((p, i) => {
      const path = `$.setup.presets[${i}]`;
      if (!p.id) err(path, '프리셋 id 필요');
      else if (presetIds.has(p.id)) err(path, `중복 프리셋 id: '${p.id}'`);
      else presetIds.add(p.id);
      if (!p.label) warn(path, 'label 없음 — id가 버튼에 표시됨');
      // startAt — 이 프리셋으로 시작할 때의 작중 시각 (시간 체계 전용)
      if (p.startAt != null) {
        if (typeof p.startAt !== 'string') err(path, 'startAt은 "YYYY-MM-DD HH:mm" 문자열이어야 함');
        else if (!tcfg) warn(path, 'startAt(시작 시점)은 시간 체계(time)를 켠 봇에서만 적용됩니다 — 지금은 무시됩니다');
        else if (!parseStart(p.startAt, tcfg.calendar))
          err(path, `startAt '${p.startAt}'을 시작 시점으로 읽을 수 없음 — "YYYY-MM-DD" 또는 "YYYY-MM-DD HH:mm" 형식의 실재하는 날짜여야 함`);
      }
      for (const [id, val] of Object.entries(p.set || {})) {
        const v = varById[id];
        if (!v) { err(path, `set 대상 '${id}'이 vars에 없음`); continue; }
        if ((v.type === 'int' || v.type === 'float') && typeof val !== 'number') err(path, `'${id}'는 숫자여야 함`);
        if (v.type === 'enum' && !v.enum?.includes(val)) err(path, `'${id}' 값 '${val}'이 enum 목록에 없음`);
        if (v.type === 'bool' && typeof val !== 'boolean') err(path, `'${id}'는 true/false여야 함`);
        if (v.type === 'list' && !Array.isArray(val)) err(path, `'${id}'는 배열이어야 함`);
      }
    });
    if (setup.ai) {
      (setup.ai.vars || []).forEach((id, i) => {
        if (!ids.has(id)) err(`$.setup.ai.vars[${i}]`, `'${id}'이 vars에 없음`);
      });
      if (setup.ai.enabled && setup.ai.vars && setup.ai.vars.length === 0)
        warn('$.setup.ai.vars', '빈 배열 — AI가 아무 변수도 설정할 수 없음');
    }
  }

  // ── actions ──
  const actionIds = new Set();
  (schema.actions || []).forEach((a, i) => {
    const p = `$.actions[${i}]`;
    if (!a.id || !ID_RE.test(a.id)) err(p, `잘못된 액션 id: '${a.id}'`);
    else if (actionIds.has(a.id)) err(p, `중복 액션 id: '${a.id}'`);
    else actionIds.add(a.id);
    if (a.mode && !['oneshot', 'hold'].includes(a.mode)) err(p, `mode는 oneshot|hold (현재: '${a.mode}')`);
    if (a.when != null) checkExpr(a.when, p + '.when', allIds, err, { allowRand: false });
    (a.effects || []).forEach((r, j) => checkSet(r, `${p}.effects[${j}]`));
    // 즉시 처리 (v1.31.0) — 턴을 안 기다리니 턴에 기대는 것과 같이 못 쓴다
    if (a.instant != null && typeof a.instant !== 'boolean') err(p + '.instant', 'instant는 true/false (누르는 즉시 처리)');
    if (a.instant === true) tabletMod.validateInstant(a, p, err);
    // 끼어들기 (v1.68.0) — 걸어 둔 액션이 나갈 때 조건이 맞으면 그 일이 대신 온다
    if (a.detours != null) {
      if (!Array.isArray(a.detours)) err(p + '.detours', '끼어들기(detours)는 [{ when, effects, inject }] 배열이에요');
      else {
        if (a.instant === true || a.mode === 'hold') err(p + '.detours', `끼어들기(detours)는 걸어 두는 1회성 액션에만 달아요 — ${a.instant === true ? '즉시 처리(instant)' : '지속형(hold)'}와는 같이 못 써요`);
        a.detours.forEach((d, j) => {
          const dp = `${p}.detours[${j}]`;
          if (!d || typeof d !== 'object' || Array.isArray(d)) { err(dp, '끼어들기 한 줄은 { when, effects, inject } 객체예요'); return; }
          if (typeof d.when !== 'string' || !d.when.trim()) err(dp + '.when', '언제 끼어드는지(when) 조건식이 필요해요 — 없으면 원래 액션을 영영 못 해요');
          else checkExpr(d.when, dp + '.when', allIds, err, { allowRand: false });
          if (!(Array.isArray(d.effects) && d.effects.length) && !(typeof d.inject === 'string' && d.inject.trim())) err(dp, '할 일이 없어요 — effects나 inject를 적으세요');
          (Array.isArray(d.effects) ? d.effects : []).forEach((r, k) => checkSet(r, `${dp}.effects[${k}]`));
          if (d.inject != null && typeof d.inject !== 'string') err(dp + '.inject', '문자열이어야 해요');
          else if (d.inject) checkTemplateRefs(d.inject, dp + '.inject', allIds, err);
        });
      }
    }
    if (a.cooldown != null && (typeof a.cooldown !== 'number' || a.cooldown < 0)) err(p, 'cooldown은 0 이상');
    // 낱말 자동 무장 (v1.7.7) — 유저 글에 이 낱말이 있으면 버튼 없이 무장
    if (a.keywords != null) {
      if (!Array.isArray(a.keywords) || !a.keywords.length || a.keywords.some((k) => typeof k !== 'string' || !k.trim()))
        err(p + '.keywords', 'keywords는 빈칸 없는 문자열 배열 — 유저 글에 이 낱말이 있으면 버튼 없이 무장');
      else if (a.keywords.some((k) => k.trim().length < 2)) warn(p + '.keywords', '한 글자 낱말은 아무 글에나 걸립니다');
    }
    // 막간 (v1.5.0) — 이 액션이 발동한 턴엔 주인공이 등장하지 않는다 (지시문 + 페르소나 칸 제거)
    if (a.offstage != null && typeof a.offstage !== 'boolean') err(p + '.offstage', 'offstage는 true/false');
    // 하루 닫기 (v1.7.0) — 버튼을 안 눌러도 서사가 하루를 넘기면 시스템이 이 액션을 대신 돌린다
    if (a.dayClose != null && typeof a.dayClose !== 'boolean')
      err(p + '.dayClose', 'dayClose는 true/false (하루를 닫는 정산 액션 — 서사가 하루를 넘기면 시스템이 대신 돌린다)');
    // 교전 이탈 (v1.6.0) — 열린 교전을 닫는 액션. fight 달린 판정이 없으면 닫을 교전이 없다
    if (a.fightEnd != null && typeof a.fightEnd !== 'boolean' && typeof a.fightEnd !== 'string') err(p + '.fightEnd', 'fightEnd는 true/false 또는 문자열 (교전을 닫는 액션 — 문자열이면 그 줄이 [교전 종료] 안내를 대신한다, v1.9.5)');
    else if ((a.fightEnd === true || (typeof a.fightEnd === 'string' && a.fightEnd.trim())) && !fightMod.fightChecks(schema).length)
      warn(p + '.fightEnd', 'fight 달린 판정이 없어 닫을 교전이 없습니다 — checks[].fight를 먼저 두세요');
    checkRef(a, p);
  });
  {
    // 낱말 자동 무장 — 같은 낱말이 두 액션에 있으면 한 글에 둘 다 켜진다
    const seen = new Map();
    (schema.actions || []).forEach((a, i) => {
      for (const k of (a && Array.isArray(a.keywords) ? a.keywords : [])) {
        const kk = String(k).trim(); if (!kk) continue;
        if (seen.has(kk)) warn(`$.actions[${i}].keywords`, `'${kk}'가 ${seen.get(kk)}에도 있습니다 — 한 글에 둘 다 무장됩니다`);
        else seen.set(kk, a.id);
      }
    });
  }
  {
    // 하루 닫기 (v1.7.0) — 정산이 한 벌이어야 날짜가 안 튄다. 둘이면 어느 쪽이 대리로 돌지 모른다
    const dcs = (schema.actions || []).filter((a) => a && a.dayClose === true);
    if (dcs.length > 1)
      warn('$.actions', `하루 닫기(dayClose) 액션이 ${dcs.length}개입니다 — 대리 정산은 맨 앞의 것만 씁니다. `
        + '하루를 닫는 정산은 한 벌이어야 날짜가 안 튑니다 (버튼을 여러 개 두려면 효과는 한 액션에 모으세요)');
    if (dcs.length === 1) {
      const dcp = `$.actions[${(schema.actions || []).indexOf(dcs[0])}].dayClose`;
      if (!(dcs[0].effects || []).length)
        warn(dcp, '하루 닫기 액션에 효과(effects)가 없습니다 — 대신 돌릴 정산이 없어 날짜가 그대로입니다');
      if ((dcs[0].mode || 'oneshot') !== 'oneshot')
        warn(dcp, '하루 닫기는 1회성(oneshot)이어야 합니다 — 지속형은 켜 둔 내내 매 턴 하루가 넘어갑니다');
    }
    const off = (schema.actions || []).filter((a) => a && a.offstage === true);
    if (off.length > 1) {
      warn('$.actions', `막간(offstage) 액션이 ${off.length}개입니다 — 하나면 충분해요 (어느 쪽이든 켜지면 같은 효과)`);
    }
    // 켜고 끄는 스위치가 아니라 1회용이면 "한 장면만 막간"이 된다 — 의도한 것인지만 짚어 준다
    for (const a of off) {
      if ((a.mode || 'oneshot') !== 'hold') {
        warn(`$.actions[${(schema.actions || []).indexOf(a)}].offstage`,
          '막간 액션이 oneshot입니다 — 딱 한 장면만 주인공이 빠집니다. 껄 때까지 계속 두려면 mode를 hold로');
      }
    }
  }

  // ── checks (판정 — "완벽 주사위") ──
  // 결과(roll/total/grade)는 변수가 아니라 meta에 남으므로 updater.allow에 올릴 수 있는
  // 형태 자체가 없다 — "판정 결과 변수 allow 금지"는 검증이 아니라 구조로 달성된다.
  {
    const seen = new Set();
    const fightIds = new Set(fightMod.fightChecks(schema).map((c) => c.id));
    (Array.isArray(schema.checks) ? schema.checks : []).forEach((c, i) => {
      const p = `$.checks[${i}]`;
      if (!c.id || !ID_RE.test(c.id)) err(p, `잘못된 판정 id: '${c.id}'`);
      else if (seen.has(c.id)) err(p, `중복 판정 id: '${c.id}'`);
      else {
        seen.add(c.id);
        if (allIds.has(c.id)) err(p, `판정 id '${c.id}'가 변수/파생과 겹침 — 다른 이름을 쓸 것`);
      }
      if (!c.label) warn(p, 'label 없음 — [판정] 줄과 상태창에 id가 그대로 표시됨');
      // roll은 rand가 허용되는 유일한 굴림 자리. mod/vs/등급 조건에는 금지 (완벽 주사위 — 굴림은 한 번)
      checkExpr(c.roll, p + '.roll', allIds, err, { allowRand: true });
      if (c.mod != null) checkExpr(String(c.mod), p + '.mod', allIds, err, { allowRand: false });
      if (c.vs != null && typeof c.vs !== 'number') checkExpr(String(c.vs), p + '.vs', allIds, err, { allowRand: false });
      const gradeIds = new Set([...allIds, 'roll', 'mod', 'total', ...(c.vs != null ? ['vs'] : [])]);
      const grades = Array.isArray(c.grades) ? c.grades : [];
      if (!grades.length) err(p, 'grades(등급) 1개 이상 필요');
      let sawCatchAll = false;
      grades.forEach((g, gi) => {
        const gp = `${p}.grades[${gi}]`;
        if (!g.label) err(gp, '등급 label 필요');
        if (sawCatchAll) warn(gp, '조건 없는 등급(기본 결과)보다 뒤에 있어 영원히 안 나옴 — 위로 올리세요');
        if (!g.when) sawCatchAll = true;
        else checkExpr(g.when, gp + '.when', gradeIds, err, { allowRand: false });
        (g.effects || []).forEach((r, j) => checkSet(r, `${gp}.effects[${j}]`, gradeIds));
        if (g.inject != null && typeof g.inject !== 'string') err(gp, 'inject는 문자열');
      });
      if (grades.length && !sawCatchAll)
        warn(p, '조건 없는 등급이 없습니다 — 어느 조건도 안 맞으면 판정이 등급 없이 끝납니다. 맨 뒤에 기본 등급(예: 실패)을 두세요');
      if (c.vs == null && grades.some((g) => g.when && /\bvs\b/.test(g.when)))
        err(p, '등급 조건이 vs를 쓰는데 판정에 vs(목표치)가 없음');
      // 전투 안무 (v1.6.0) — fight 달린 판정: 게이지·반격·등급 gain (규약은 core/fight.js 머리말)
      if (c.fight != null) fightMod.checkFightConfig(c, p, { err, warn, checkExpr, checkSet, checkIds, allIds, fightIds });
    });
    // 판정이 있는 스키마에서 roll/mod/total/vs 이름의 변수는 등급식 안에서 판정값에 가려진다
    if (seen.size) {
      for (const shadowed of ['roll', 'mod', 'total', 'vs']) {
        if (allIds.has(shadowed))
          warn('$.checks', `변수/파생 '${shadowed}'는 판정 등급식 안에서 판정값에 가려집니다 — 헷갈리지 않게 다른 이름을 권합니다`);
      }
    }
  }

  // ── assets (에셋 팩 — 이미지 태그 자동화) ─────────────────
  // 없으면 아무것도 안 바뀐다. 설계: docs/design-에셋-슬롯.md
  if (schema.assets != null) {
    const A = schema.assets;
    if (typeof A !== 'object' || Array.isArray(A)) err('$.assets', 'assets는 객체여야 함');
    else {
      if (A.by != null && !['aux', 'aux_flow', 'main'].includes(A.by))
        err('$.assets.by', "by는 'aux'(맨 앞 1장), 'aux_flow'(서사 위치 여러 장) 또는 'main'");
      if (schema.vn?.on === true && (A.by ?? 'aux') === 'aux' && Array.isArray(A.packs) && A.packs.some((p) => p?.enabled !== false))
        warn('$.assets.by', 'VN 무대는 대사마다 그림이 있어야 인물이 바뀌어요 — 지금은 답 맨 앞에 한 장만 나와요. [에셋 관리자]의 삽입 주체를 메인 모델로 바꾸세요');
      // v0.94 — 활성 모듈의 ⚙simcore-pack 매니페스트(팩 정의)를 런타임 병합할지 (옵트인)
      if (A.fill != null && typeof A.fill !== 'boolean') err('$.assets.fill', 'fill은 true/false — 본문 AI가 그림 태그를 빠뜨린 응답을 보조가 채울지');
      if (A.moduleManifests != null && typeof A.moduleManifests !== 'boolean')
        err('$.assets.moduleManifests', 'moduleManifests는 true/false');
      if (!Array.isArray(A.packs)) err('$.assets.packs', 'packs 배열이 필요함');
      const packIds = new Set();
      const claim = new Map(); // 인물 → 먼저 담당을 선언한 팩 id (조용한 덮어쓰기 금지)
      (Array.isArray(A.packs) ? A.packs : []).forEach((pk, i) => {
        const p = `$.assets.packs[${i}]`;
        if (!pk || typeof pk !== 'object') { err(p, '팩은 객체여야 함'); return; }
        if (!pk.id || !ID_RE.test(pk.id)) err(p, `잘못된 팩 id: '${pk.id}' (영문자/숫자/_, 영문자 시작)`);
        else if (packIds.has(pk.id)) err(p, `중복된 팩 id: '${pk.id}'`);
        else packIds.add(pk.id);
        if (pk.sep != null && typeof pk.sep !== 'string') err(p + '.sep', 'sep(구분자)는 문자열이어야 함');
        if (typeof pk.format !== 'string' || !pk.format.includes('{'))
          err(p + '.format', 'format 필요 — {name} 또는 {칸id} 자리표시자를 포함한 출력 문자열');
        if (!pk.source) warn(p, 'source(출처)가 없습니다 — 모듈을 뗀 뒤 어느 팩이 고아인지 알 수 없게 됩니다');
        // 빈 when은 "항상 열림" — packOpen과 같은 해석. 임포터가 "비워 둬라"를 ""로 내는 게 정상이다
        if (pk.when != null && String(pk.when).trim() !== '') checkExpr(pk.when, p + '.when', allIds, err, { allowRand: false });
        if (pk.usage != null && typeof pk.usage !== 'string') err(p + '.usage', 'usage(쓰임새)는 문자열이어야 함');
        else if (pk.usage && pk.usage.length > 200) warn(p + '.usage', '쓰임새가 200자를 넘습니다 — 매 턴 지시문에 실리는 한 줄이니 짧게 쓰세요');
        if (pk.chars != null && (!Array.isArray(pk.chars) || pk.chars.some((c) => typeof c !== 'string')))
          err(p + '.chars', 'chars는 문자열 배열이어야 함');

        const slots = Array.isArray(pk.slots) ? pk.slots : [];
        if (!slots.length) err(p + '.slots', '칸(slots)이 최소 1개 필요');
        const slotIds = new Set();
        slots.forEach((s, si) => {
          const sp = `${p}.slots[${si}]`;
          if (!s || !s.id || !ID_RE.test(s.id)) { err(sp, `잘못된 칸 id: '${s && s.id}'`); return; }
          if (slotIds.has(s.id)) err(sp, `중복된 칸 id: '${s.id}'`);
          slotIds.add(s.id);
          if (!Array.isArray(s.values) || !s.values.length || s.values.some((v) => typeof v !== 'string' || !v.trim()))
            err(sp + '.values', '값 목록(values)은 비어있지 않은 문자열 배열이어야 함');
          else if (s.fallback != null && !s.values.includes(s.fallback))
            warn(sp, `fallback '${s.fallback}'이 values 목록에 없습니다 — 폴백도 실물 이름 규칙을 따라야 대조를 통과합니다`);
          // 필수 칸의 폴백은 마지막 방어선 (v0.75) — 보조가 이 칸을 빠뜨리면 조합 자체가
          // 성립하지 않아 이미지가 통째로 사라진다. optional 칸은 사다리가 빼고 다시 시도하므로
          // 해당 없고, who는 폴백 대상이 아니다(다른 인물이 나올 수는 없다).
          if (s.id !== 'who' && !s.optional && s.fallback == null && Array.isArray(s.values) && s.values.length)
            warn(sp, `필수 칸 '${s.id}'에 fallback이 없습니다 — 보조 AI가 이 칸을 빠뜨리거나 없는 조합을 고르면 이미지가 통째로 사라집니다`);
        });

        // format 자리표시자 — {name} 또는 이 팩의 칸 id만
        if (typeof pk.format === 'string') {
          for (const m of pk.format.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
            if (m[1] !== 'name' && !slotIds.has(m[1]))
              err(p + '.format', `'{${m[1]}}'는 이 팩의 칸 id도 {name}도 아닙니다`);
          }
        }

        // 라우팅 — 담당 인물 선언 + 팩끼리 겹침은 먼저 선언한 쪽 우선.
        // 단, 게이트(when)가 서로 다른 팩의 겹침은 의도된 변형(성인/임신 팩 패턴)이라
        // 경고하지 않는다 — 정상 설계에 경고를 내면 아무도 그 설계를 안 쓴다 (v0.52 원칙).
        // v0.87.3부터 **필수 칸 구성이 다른 팩의 겹침도 정상 설계다** (감정 팩 + 성행위 팩 —
        // 채운 칸이 팩을 고른다, assets.js 구조 라우팅). 경고는 앞 팩의 필수 칸이 이 팩
        // 필수 칸의 부분집합이라 정조합을 앞 팩이 반드시 먼저 채가는 경우에만 낸다.
        const whoVals = slots.find((s) => s && s.id === 'who')?.values || [];
        const owns = [...(Array.isArray(pk.chars) ? pk.chars : []), ...whoVals];
        if (!owns.length) warn(p, '담당 인물이 없습니다 (who 칸도 chars도 없음) — aux 모드에서 이 팩으로 라우팅되지 않습니다');
        // ⚠ 겹침은 **먼저 담당하는 팩 단위로 한 줄** (v0.79). 인물마다 한 줄씩 내면
        //   명단이 큰 봇에서 같은 문장이 그 인원수만큼 쏟아져 다른 오류를 덮는다
        //   (실측: 145명 명단을 두 팩에 넣자 똑같은 경고가 145줄 — 낱말 경고가 147줄
        //   쏟아졌던 v0.44.1과 같은 병이다). 겹친 팩 쌍이 몇인지가 정보고, 누구인지는
        //   앞 셋이면 찾아갈 수 있다.
        const reqIds = slots.filter((s) => s && s.id !== 'who' && !s.optional).map((s) => s.id);
        const shadow = new Map(); // 먼저 담당하는 팩 id → 이 팩과 겹친 인물들
        const coexist = new Set(); // 구조가 달라 공존하는 앞 팩 id (usage 권고용, v0.88)
        for (const c of owns) {
          const prev = claim.get(c) || [];
          const same = prev.find((x) => x.id !== pk.id && (x.when ?? '') === (pk.when ?? '')
            && x.req.every((id) => reqIds.includes(id)));
          if (same) {
            if (!shadow.has(same.id)) shadow.set(same.id, []);
            shadow.get(same.id).push(c);
          } else {
            // 구조가 다른 인물 공유 = 채운 칸이 팩을 고르는 공존 (v0.87.3). 보조가 어느
            // field set을 쓸지 고르려면 판단 기준이 필요하다 — 쓰임새(usage) 없이 두 세트를
            // 받으면 헷갈린다 (실기 지적). 어느 한쪽이라도 비어 있으면 짚어 준다.
            const other = prev.find((x) => x.id !== pk.id && (x.when ?? '') === (pk.when ?? ''));
            if (other && (!pk.usage || !other.usage)) coexist.add(other.id);
          }
          prev.push({ id: pk.id, when: pk.when ?? '', req: reqIds, usage: pk.usage || '' });
          claim.set(c, prev);
        }
        for (const prevId of coexist) {
          warn(p, `팩 '${prevId}'와 인물을 나눠 쓰는 구조 공존입니다 — 두 팩 모두 쓰임새(usage)를 `
            + '적어야 보조 AI가 장면에 맞는 field set을 고릅니다 (예: "성행위 장면에서만")');
        }
        for (const [prevId, names] of shadow) {
          const head = names.slice(0, 3).map((n) => `'${n}'`).join(', ');
          warn(p, names.length === 1
            ? `인물 ${head}는 팩 '${prevId}'가 먼저 담당합니다 — 필수 칸 구성이 겹쳐 먼저 선언된 팩이 우선하고, `
              + `이 팩은 앞 팩에 없는 이미지의 예비·어휘 확장으로만 쓰입니다`
            : `인물 ${names.length}명이 팩 '${prevId}'와 겹칩니다 — 필수 칸 구성이 겹쳐 먼저 선언된 쪽이 담당하고, `
              + `이 팩은 앞 팩에 없는 이미지의 예비·어휘 확장으로만 쓰입니다 (${head}${names.length > 3 ? ` 외 ${names.length - 3}명` : ''})`);
        }
      });
    }
  }

  // ── party (편성표 — 게임 패널 1호) ─────────────────────────
  // 슬롯 = enum 변수, 보유 = list 변수, 탭 = 여러 편성/시설 (칸코레 모델, v0.56).
  // 설계: docs/design-편성표.md
  if (schema.party != null) {
    const P = schema.party;
    if (typeof P !== 'object' || Array.isArray(P)) err('$.party', 'party는 객체여야 함');
    else {
      const varById = {};
      for (const v of vars) if (v && v.id) varById[v.id] = v;
      const actionIds = new Set((Array.isArray(schema.actions) ? schema.actions : []).map((a) => a && a.id));
      const hasTabs = Array.isArray(P.tabs) && P.tabs.length > 0;
      // 축약형(slots/actions/items 직접)과 tabs를 섞으면 어느 쪽이 이기는지 아무도 모른다 — 막는다
      if (hasTabs && (Array.isArray(P.slots) && P.slots.length || Array.isArray(P.actions) && P.actions.length
        || Array.isArray(P.items) && P.items.length || typeof P.template === 'string' && P.template.trim())) {
        err('$.party', 'tabs와 최상위 slots/actions/items/template을 같이 쓸 수 없음 — 전부 tabs 안으로 옮기세요');
      }
      // 정규화된 탭 목록으로 한 번에 검사 (단일 탭 축약형 = 탭 하나)
      const tabs = hasTabs
        ? P.tabs.map((t, i) => ({ t, p: `$.party.tabs[${i}]` }))
        : [{ t: { slots: P.slots, actions: P.actions, items: P.items, template: P.template, fab: P.fab, roster: undefined, points: P.points }, p: '$.party' }];

      const seen = new Set();   // 슬롯 변수 — 탭을 가로질러 한 번만 (한 인물 = 한 자리 계산의 전제)
      const tabIds = new Set();
      let anySlot = false, anyContent = false;
      for (const { t, p } of tabs) {
        if (!t || typeof t !== 'object') { err(p, '탭은 객체여야 함'); continue; }
        if (hasTabs && t.id != null) {
          if (!ID_RE.test(t.id)) err(p, `잘못된 탭 id: '${t.id}'`);
          else if (tabIds.has(t.id)) err(p, `중복된 탭 id: '${t.id}'`);
          else tabIds.add(t.id);
        }
        // 탭 표시 조건 (v0.59) — 거짓이면 탭이 통째로 숨는다. 인물별 스킬트리 탭을
        // has(deployed, '이름')으로 걸면 편성된 인물의 탭만 목록에 남는다.
        if (hasTabs && t.when != null) checkExpr(t.when, `${p}.when`, allIds, err, { allowRand: false });
        const slots = Array.isArray(t.slots) ? t.slots : [];
        const acts = Array.isArray(t.actions) ? t.actions : [];
        const items = Array.isArray(t.items) ? t.items : [];
        // 대장 템플릿 (v0.89) — 상태창과 같은 자리표시자 검사를 여기서도 돈다.
        // 오타 난 변수는 렌더에서 {이름} 리터럴로 남아 유저 화면에 그대로 보인다 — 미리 잡는다.
        const tpl = typeof t.template === 'string' && t.template.trim() ? t.template : null;
        if (t.template != null && typeof t.template !== 'string') err(`${p}.template`, 'template은 문자열이어야 함');
        if (tpl) {
          const stripStyle = (s) => String(s).replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
          checkTemplateRefs(stripStyle(tpl), `${p}.template`, allIds, err);
        }
        // 탭별 플로팅 버튼 (v0.89) — 우상단 버튼에 들어가는 글리프라 길면 잘려 보인다
        if (t.fab != null) {
          if (typeof t.fab !== 'string' || !t.fab.trim()) err(`${p}.fab`, 'fab(플로팅 버튼)은 아이콘 글리프 문자열이어야 함');
          else if (t.fab.trim().length > 8) err(`${p}.fab`, 'fab은 이모지 한두 글자만 — 긴 글은 버튼에 안 들어갑니다');
          else if (!hasTabs) warn(`${p}.fab`, 'fab은 tabs 구조에서만 씁니다 — 축약형(탭 하나)은 편성표 버튼이 이미 그 탭을 엽니다');
        }
        tabletMod.validateTab(t, p, { schema, slots, acts, varById, allIds, err, warn, checkExpr, checkTemplateRefs });   // 태블릿 (v1.31.0)
        if (t.panel != null && P.nav === 'apps') { anyContent = true; if (!slots.length && !acts.length && !items.length && !tpl) continue; }
        if (!slots.length && !acts.length && !items.length && !tpl) {
          err(p, '슬롯도 액션도 없는 탭 — slots(편성)·actions(시설 버튼)·items(업그레이드)·template(대장) 중 하나는 필요합니다');
          continue;
        }
        anyContent = true;
        slots.forEach((s, i) => {
          const sp = `${p}.slots[${i}]`;
          if (!s || typeof s !== 'object') { err(sp, '슬롯은 객체여야 함'); return; }
          const def = varById[s.var];
          if (!def) { err(sp, `슬롯 변수 '${s.var}'가 vars에 없음`); return; }
          if (def.type !== 'enum') {
            err(sp, `슬롯 변수 '${s.var}'는 enum 타입이어야 함 (현재: ${def.type}) — 후보 목록이 enum 값 목록입니다`);
            return;
          }
          if (seen.has(s.var)) err(sp, `슬롯 변수 '${s.var}' 중복 — 탭이 달라도 슬롯마다 다른 변수를 쓰세요`);
          seen.add(s.var);
          anySlot = true;
          // 빈값(empty)이 그 슬롯 enum에 없으면 한 번 앉힌 뒤 비울 방법이 없다
          if (P.empty != null && s.keep !== true && Array.isArray(def.enum) && !def.enum.includes(P.empty)) {
            err(sp, `빈값 '${P.empty}'이 '${s.var}'의 enum 목록에 없음 — 슬롯을 비울 수 없게 됩니다`);
          }
        });
        // 탭의 버튼은 기존 액션을 가리킨다 — 액션이 이미 이벤트·규칙·판정 배선이므로
        acts.forEach((id, i) => {
          if (!actionIds.has(id)) err(`${p}.actions[${i}]`, `'${id}'는 actions에 없는 액션 id — [액션] 탭에서 먼저 만드세요`);
        });
        // 탭별 보유 목록 (수복 후보 따로 등) — 없으면 공용 roster
        if (t.roster != null && t.roster !== P.roster) {
          const r = varById[t.roster];
          if (!r) err(`${p}.roster`, `보유 목록 '${t.roster}'가 vars에 없음`);
          else if (r.type !== 'list') err(`${p}.roster`, `보유 목록 '${t.roster}'는 list 타입이어야 함 (현재: ${r.type})`);
        }
        // 업그레이드 항목 (v0.58) — 스킬트리·시설 레벨·특성(max 1). 항목 = int 변수 하나.
        const tabPoints = t.points ?? P.points;
        if (tabPoints != null) {
          const pv = varById[tabPoints];
          if (!pv) err(`${p}.points`, `포인트 변수 '${tabPoints}'가 vars에 없음`);
          else if (pv.type !== 'int' && pv.type !== 'float') err(`${p}.points`, `포인트 변수 '${tabPoints}'는 숫자 타입이어야 함 (현재: ${pv.type})`);
        }
        items.forEach((it, i) => {
          const ip = `${p}.items[${i}]`;
          if (!it || typeof it !== 'object') { err(ip, '항목은 객체여야 함'); return; }
          const def = varById[it.var];
          if (!def) { err(ip, `항목 변수 '${it.var}'가 vars에 없음`); return; }
          if (def.type !== 'int') { err(ip, `항목 변수 '${it.var}'는 int 타입이어야 함 (현재: ${def.type}) — 레벨은 정수입니다`); return; }
          if (seen.has(it.var)) err(ip, `'${it.var}'가 다른 슬롯/항목과 겹침 — 변수 하나는 한 자리에만`);
          seen.add(it.var);
          if (it.max != null && (typeof it.max !== 'number' || it.max < 1)) err(ip, 'max는 1 이상 숫자');
          if (it.max != null && def.max != null && it.max > def.max) warn(ip, `항목 max(${it.max})가 변수 '${it.var}'의 max(${def.max})보다 큽니다 — ${def.max}까지만 올라갑니다`);   // v1.59.0
          if (it.max == null && def.max == null) {
            warn(ip, `'${it.var}'에 max가 없습니다 (변수에도 상한 없음) — 무한히 찍을 수 있게 됩니다. 의도가 아니면 max를 정하세요`);
          }
          if (it.cost != null) {
            if (typeof it.cost === 'string') checkExpr(it.cost, ip + '.cost', allIds, err, { allowRand: false });
            else if (typeof it.cost !== 'number' || it.cost < 0) err(ip + '.cost', 'cost는 0 이상 숫자 또는 표현식');
            const costly = typeof it.cost !== 'number' || it.cost > 0;
            if (costly && tabPoints == null) {
              err(ip, `비용이 있는데 포인트 변수(points)가 없습니다 — 탭이나 party에 points를 정하세요`);
            }
          }
          if (it.requires != null) checkExpr(it.requires, ip + '.requires', allIds, err, { allowRand: false });
        });
      }
      if (!anyContent) err('$.party', '슬롯 또는 액션이 있는 탭이 최소 1개 필요');
      // 모든 탭에 표시 조건이 걸리면 전부 거짓인 순간 편성표가 텅 비어 보인다 — 상시 탭 하나를 권한다
      if (hasTabs && P.tabs.length && P.tabs.every((t) => t && t.when != null)) {
        warn('$.party.tabs', '모든 탭에 표시 조건(when)이 있습니다 — 전부 거짓이면 편성표가 비어 보입니다. '
          + '조건 없는 탭(기본 편성 등)을 하나 두는 것을 권합니다');
      }
      // 'deployed'는 편성 가상 목록이 쓰는 이름 — 같은 id의 변수/파생이 있으면 그쪽이 가려서
      // has(deployed, ...)가 편성을 안 보게 된다 (시간 노출 이름 충돌과 같은 종류의 사고)
      if (varById.deployed || (Array.isArray(schema.derived) && schema.derived.some((d) => d && d.id === 'deployed'))) {
        warn('$.party', "'deployed'라는 변수/파생이 이미 있습니다 — 편성 가상 목록(deployed)이 가려져 "
          + 'has(deployed, ...)가 편성 슬롯을 읽지 않습니다. 다른 id를 권합니다');
      }

      if (P.empty != null && typeof P.empty !== 'string') err('$.party.empty', 'empty(빈값)는 문자열이어야 함');
      if (P.roster != null) {
        const r = varById[P.roster];
        if (!r) err('$.party.roster', `보유 목록 '${P.roster}'가 vars에 없음`);
        else if (r.type !== 'list') err('$.party.roster', `보유 목록 '${P.roster}'는 list 타입이어야 함 (현재: ${r.type})`);
      }
      for (const [k, name] of [['label', '이름'], ['icon', '아이콘'], ['note', '설명'], ['css', 'CSS']]) {
        if (P[k] != null && typeof P[k] !== 'string') err(`$.party.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      // 탭 표시 방식 (v0.58.1) — 탭이 적으면 탭 바, 인물이 많으면 셀렉트+검색. 제작자가 고른다.
      if (P.nav != null && !['tabs', 'select', 'apps'].includes(P.nav)) {
        err('$.party.nav', "nav는 'tabs'(탭 바) · 'select'(셀렉트+검색) · 'apps'(태블릿 홈 + 앱)");
      }
      if (P.nav === 'apps' && !hasTabs) err('$.party.nav', "nav: 'apps'는 tabs 구조에서만 씁니다 — 탭 하나가 앱 하나입니다");
      tabletMod.validateHome(P, { tabIds, allIds, err, warn, checkExpr, checkTemplateRefs });
      // 넓은 패널 (v1.7.6) — 대장 템플릿(지도·도감)이 넓을 때 640px
      if (P.wide != null && typeof P.wide !== 'boolean') err('$.party.wide', 'wide는 true/false');
      // 초상 (v0.57) — 이름 → 에셋 이름. 오타는 이미지가 조용히 안 뜨는 사고가 되므로 여기서 잡는다
      if (P.portraits != null) {
        if (typeof P.portraits !== 'object' || Array.isArray(P.portraits)) {
          err('$.party.portraits', 'portraits는 { "이름": "에셋이름" } 객체여야 함');
        } else {
          const allNames = new Set();
          for (const { t } of tabs) {
            for (const s of (Array.isArray(t?.slots) ? t.slots : [])) {
              const def = varById[s?.var];
              for (const nm of (def?.enum || [])) allNames.add(nm);
            }
          }
          for (const [nm, asset] of Object.entries(P.portraits)) {
            if (typeof asset !== 'string' || !asset.trim()) err('$.party.portraits', `'${nm}'의 에셋 이름이 비어 있음`);
            if (allNames.size && !allNames.has(nm)) {
              warn('$.party.portraits', `'${nm}'은 어느 슬롯 후보에도 없는 이름입니다 — 오타이거나 명단에서 빠진 인물입니다`);
            }
          }
        }
      }
      if (P.empty == null && anySlot) {
        warn('$.party', 'empty(빈값)가 없습니다 — 슬롯을 비울 수 없고, 인물을 옮기면 맞교환만 됩니다. '
          + '각 슬롯 enum에 "없음" 같은 값을 넣고 empty로 지정하는 것을 권합니다');
      }
    }
  }

  // ── calendar (달력 패널 — 게임 패널 2호, v0.61) ─────────────
  // 월 그리드 + 기념일 마킹 + 일정 등록(list 변수 + @기한 규약). 시간 체계 위에서만 선다.
  if (schema.calendar != null) {
    const C = schema.calendar;
    if (typeof C !== 'object' || Array.isArray(C)) err('$.calendar', 'calendar는 객체여야 함');
    else {
      const ct = timeConfig(schema);
      if (!ct) {
        err('$.calendar', '달력 패널은 시간 체계(time)가 켜져 있어야 합니다 — 시계 없는 달력은 그릴 날짜가 없습니다. [시간] 탭에서 먼저 켜세요');
      }
      for (const [k, name] of [['label', '이름'], ['icon', '아이콘'], ['css', 'CSS'], ['note', '팝업 설명']]) {
        if (C[k] != null && typeof C[k] !== 'string') err(`$.calendar.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      if (C.list != null) {
        const lv = vars.find((v) => v && v.id === C.list);
        if (!lv) err('$.calendar.list', `일정 목록 '${C.list}'가 vars에 없음`);
        else if (lv.type !== 'list') err('$.calendar.list', `일정 목록 '${C.list}'는 list 타입이어야 함 (현재: ${lv.type})`);
        else if (!(schema.rules?.onTurn || []).some((r) => r && r.list === C.list && r.expire)) {
          warn('$.calendar.list', `'${C.list}'에 만료 규칙이 없습니다 — 지난 일정이 저절로 안 지워집니다. `
            + `onTurn에 { "list": "${C.list}", "expire": "elapsed" }를 권합니다`);
        }
      }
      if (C.marks != null) {
        if (!Array.isArray(C.marks)) err('$.calendar.marks', 'marks는 배열이어야 함');
        else C.marks.forEach((mk, i) => {
          const p = `$.calendar.marks[${i}]`;
          if (!mk || typeof mk !== 'object') { err(p, '기념일은 객체여야 함'); return; }
          if (!mk.label || typeof mk.label !== 'string' || !mk.label.trim()) err(p, '기념일 label 필요');
          if (mk.on == null && mk.month == null && mk.dom == null && mk.weekday == null) {
            err(p, '언제인지가 없습니다 — month(월)·dom(일)·weekday(요일) 중 하나는 필요합니다 '
              + '(month+dom=매년, dom만=매달, weekday만=매주)');
          }
          if (mk.month != null && (!Number.isInteger(mk.month) || mk.month < 1 || mk.month > 12)) err(p, 'month는 1~12 정수');
          if (mk.year != null && !Number.isInteger(mk.year)) err(p, 'year는 정수 (1회 지정 — 그 해에만 표시)');
          const maxDom = ct?.calendar === 'flat30' ? 30 : 31;
          if (mk.dom != null && (!Number.isInteger(mk.dom) || mk.dom < 1 || mk.dom > maxDom)) err(p, `dom은 1~${maxDom} 정수`);
          // 존재하지 않는 날짜(2월 30일 등)는 영영 안 오는 기념일이다 — 윤년 2/29는 허용
          if (ct && mk.month != null && mk.dom != null) {
            const cap = ct.calendar === 'flat30' ? 30 : [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mk.month - 1];
            if (mk.dom > cap) err(p, `${mk.month}월 ${mk.dom}일은 없는 날짜입니다`);
          }
          if (ct && mk.weekday != null && !ct.weekdays.includes(mk.weekday)) {
            err(p, `'${mk.weekday}'는 요일 이름이 아닙니다 — 이 봇의 요일: ${ct.weekdays.join(', ')}`);
          }
          if (mk.note != null && typeof mk.note !== 'string') err(p, 'note는 문자열');
        });
      }
    }
  }

  // ── board (커뮤니티 보드 v0.95 — 옵트인, 설계 docs/design-얼헌-개조.md §P4) ──
  // 세계 안의 미니 게시판. 상태는 스냅샷에, 턴 갱신은 기존 보조 호출에 얹힌다.
  if (schema.board != null) {
    const B = schema.board;
    if (typeof B !== 'object' || Array.isArray(B)) err('$.board', 'board는 객체여야 함');
    else {
      for (const [k, name] of [['label', '이름'], ['topics', '관심사'], ['guide', '생성 지침'], ['css', 'CSS']]) {
        if (B[k] != null && typeof B[k] !== 'string') err(`$.board.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      if (!B.label || !String(B.label).trim()) warn('$.board.label', '보드 이름이 없습니다 — 패널 제목이 "게시판"이 됩니다');
      if (B.icon != null && (typeof B.icon !== 'string' || B.icon.length > 8)) {
        err('$.board.icon', '아이콘은 이모지 한두 글자 (8자 이내)');
      }
      // postsPerTurn (v1.1.0): 숫자 = 반응형 (서사에 반응할 때만 0~N), [min,max] = 자율형
      // (매턴 min~max개, 대부분 주인공 무관 — 다양성 리워크의 본체)
      if (B.postsPerTurn != null) {
        if (Array.isArray(B.postsPerTurn)) {
          const P = B.postsPerTurn;
          if (P.length !== 2 || !Number.isInteger(P[0]) || !Number.isInteger(P[1])
            || P[0] < 1 || P[0] > P[1] || P[1] > 6) {
            err('$.board.postsPerTurn', '자율형은 [최소, 최대] 정수 (1 ≤ 최소 ≤ 최대 ≤ 6) — 매턴 그만큼 새 글이 올라옵니다');
          }
        } else if (!Number.isInteger(B.postsPerTurn) || B.postsPerTurn < 0 || B.postsPerTurn > 6) {
          err('$.board.postsPerTurn', '턴당 새 글은 0~6 정수 (또는 자율형 [최소, 최대])');
        }
      }
      // hot (v1.1.0) — N턴 주기 "현재 화제" 기사 슬롯
      if (B.hot != null) {
        if (typeof B.hot !== 'object' || Array.isArray(B.hot)) {
          err('$.board.hot', 'hot은 { every?, label?, guide? } 객체 — N턴마다 갱신되는 세계 뉴스 기사 한 편');
        } else {
          if (B.hot.every != null && (!Number.isInteger(B.hot.every) || B.hot.every < 2 || B.hot.every > 20)) {
            err('$.board.hot.every', '기사 갱신 주기는 2~20턴 정수 (기본 5)');
          }
          if (B.hot.label != null && typeof B.hot.label !== 'string') err('$.board.hot.label', 'label은 문자열');
          if (B.hot.guide != null && typeof B.hot.guide !== 'string') err('$.board.hot.guide', 'guide는 문자열');
          if (!B.hot.guide) warn('$.board.hot', '기사 지침(guide)이 없습니다 — 어떤 화제를 다루는 기사인지 적어 주세요 (예: S랭크 동향, 게이트 브레이크 활약담)');
        }
      }
      if (B.maxPosts != null && (!Number.isInteger(B.maxPosts) || B.maxPosts < 4 || B.maxPosts > 40)) {
        err('$.board.maxPosts', '보존 글 수는 4~40 정수');
      }
      if (B.mainInject != null && typeof B.mainInject !== 'boolean') err('$.board.mainInject', 'mainInject는 true/false');
      // 카테고리 (v0.98) — 패널 탭 + 글별 cat (어휘 밖은 첫 칸 보정)
      if (B.categories != null && (!Array.isArray(B.categories) || !B.categories.length
        || B.categories.length > 6 || B.categories.some((c) => typeof c !== 'string' || !c.trim()))) {
        err('$.board.categories', '카테고리는 문자열 1~6개 배열 (첫 칸이 기본 칸)');
      }
      if (B.when != null) {
        if (typeof B.when !== 'string') err('$.board.when', 'when은 표현식 문자열이어야 함');
        else if (B.when.trim()) checkExpr(B.when, '$.board.when', allIds, err, { allowRand: false });
      }
      if (!B.topics && !B.guide) {
        warn('$.board', '관심사(topics)도 생성 지침(guide)도 없습니다 — 보조가 아무 얘기나 지어냅니다. 게시판이 무엇에 대해 떠드는지 적어 주세요');
      }
      // 보드는 보조 호출에 얹혀 갱신된다 — 보조가 아예 안 도는 봇이면 영영 빈 게시판이다
      if (!(schema.updater?.allow?.length) && !schema.suggest && !(schema.assets?.packs?.length)) {
        warn('$.board', '이 봇은 보드 외에 보조 AI가 할 일이 없습니다 — 보드 갱신만을 위해 매 턴 보조가 호출됩니다 (의도한 것인지 확인)');
      }
    }
  }

  // ── messenger (메신저 v1.2.0 — 옵트인. 단말기 문자: 방은 유저만, 활성 방 하나만 주입) ──
  if (schema.messenger != null) {
    const M = schema.messenger;
    if (typeof M !== 'object' || Array.isArray(M)) err('$.messenger', 'messenger는 객체여야 함');
    else {
      for (const [k, name] of [['label', '이름'], ['icon', '아이콘'], ['guide', '지침'], ['css', 'CSS']]) {
        if (M[k] != null && typeof M[k] !== 'string') err(`$.messenger.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      // 연락처 풀 — 방 파기의 유일한 근거 (유저 결정: 파티/동료 축과 같이 움직인다)
      msgrMod.validateRooms(schema, { allIds, varById: Object.fromEntries((schema.vars || []).map((v) => [v.id, v])), err, warn, checkExpr, checkTemplateRefs });   // 정해 둔 방 (v1.41.0)
      const cv = (schema.vars || []).find((v) => v.id === M.contactsVar);
      if (Array.isArray(M.rooms) && M.rooms.length) { /* 방이 정해져 있으면 연락처가 필요 없다 */ }
      else if (!M.contactsVar || typeof M.contactsVar !== 'string') err('$.messenger.contactsVar', '연락처 목록 변수(contactsVar)가 필요합니다 — 방은 이 목록의 인물과만 팔 수 있어요');
      else if (!cv) err('$.messenger.contactsVar', `연락처 변수 '${M.contactsVar}'가 vars에 없음`);
      else if (cv.type !== 'list') err('$.messenger.contactsVar', `연락처 '${M.contactsVar}'는 list 타입이어야 함 (현재: ${cv.type})`);
      if (M.notesVar != null) {
        const nv = (schema.vars || []).find((v) => v.id === M.notesVar);
        if (!nv) err('$.messenger.notesVar', `인물 변화 변수 '${M.notesVar}'가 vars에 없음`);
        else if (nv.type !== 'list') err('$.messenger.notesVar', `'${M.notesVar}'는 list 타입이어야 함 — "이름 — 변화" 꼴 델타 목록`);
      }
      if (M.firstGap != null && !(Number.isInteger(M.firstGap) && M.firstGap >= 0 && M.firstGap <= 60)) err('$.messenger.firstGap', '먼저 오는 톡의 간격은 0~60 (입력 수)');
      if (M.firstChance != null && (typeof M.firstChance !== 'number' || M.firstChance < 0 || M.firstChance > 1)) {
        err('$.messenger.firstChance', '선톡 확률은 0~1 숫자 (기본 0.25, 0이면 선톡 없음)');
      }
      if (M.cooldown != null && (!Number.isInteger(M.cooldown) || M.cooldown < 0 || M.cooldown > 20)) {
        err('$.messenger.cooldown', '선톡 쿨다운은 0~20턴 정수 (기본 3)');
      }
      // v1.13.2 — 매체. 'letter'면 보조에게 가는 말이 "문자 말투로 짧게"에서 편지 말로 바뀐다
      if (M.medium != null && M.medium !== 'text' && M.medium !== 'letter') {
        err('$.messenger.medium', "매체(medium)는 'text'(단말기 문자, 기본) 또는 'letter'(편지)");
      }
      if (M.when != null) {
        if (typeof M.when !== 'string') err('$.messenger.when', 'when은 표현식 문자열이어야 함');
        else if (M.when.trim()) checkExpr(M.when, '$.messenger.when', allIds, err, { allowRand: false });
      }
      if (!M.guide) warn('$.messenger', '문자 말투 지침(guide)이 없습니다 — 상대들이 어떤 말투로 문자하는지 적어 주세요 (인물별 말투는 로어북·명단이 근거)');
    }
  }

  // ── shop (상점 v0.96 — 옵트인. 로어북 상점의 뇌절·가격 계산을 구조로 잡는다) ──
  // v1.4.0: 다중 상점 shops[] — 몸통 검증은 단수와 같아서 함수 하나를 두 형태가 나눠 쓴다
  const checkShopBody = (SH, P) => {
    for (const [k, name] of [['label', '이름'], ['guide', '입고 지침'], ['css', 'CSS']]) {
      if (SH[k] != null && typeof SH[k] !== 'string') err(`${P}.${k}`, `${name}(${k})은 문자열이어야 함`);
    }
    if (SH.icon != null && (typeof SH.icon !== 'string' || SH.icon.length > 8)) err(`${P}.icon`, '아이콘은 이모지 한두 글자 (8자 이내)');
    // 지갑 — 숫자 변수 필수
    const wallet = vars.find((v) => v && v.id === SH.currency);
    if (!SH.currency || typeof SH.currency !== 'string') err(`${P}.currency`, '지갑 변수(currency)가 필요합니다');
    else if (!wallet) err(`${P}.currency`, `지갑 변수 '${SH.currency}'가 vars에 없음`);
    else if (wallet.type !== 'int' && wallet.type !== 'float') err(`${P}.currency`, `지갑 '${SH.currency}'는 숫자 타입이어야 함 (현재: ${wallet.type})`);
    // 구매품이 들어갈 목록 — list 변수 필수
    const bagVar = (id, path, req) => {
      if (id == null) { if (req) err(path, '목록 변수가 필요합니다'); return; }
      const v = vars.find((x) => x && x.id === id);
      if (!v) err(path, `목록 변수 '${id}'가 vars에 없음`);
      else if (v.type !== 'list') err(path, `'${id}'는 list 타입이어야 함 (현재: ${v.type})`);
    };
    bagVar(SH.buyTo, `${P}.buyTo`, true);
    bagVar(SH.sellFrom, `${P}.sellFrom`, false);
    if (SH.categories != null && (!Array.isArray(SH.categories) || !SH.categories.length || SH.categories.length > 8
      || SH.categories.some((c) => typeof c !== 'string'))) {
      err(`${P}.categories`, '카테고리는 문자열 1~8개 배열');
    }
    if (SH.grades != null && (!Array.isArray(SH.grades) || !SH.grades.length || SH.grades.some((g) => typeof g !== 'string'))) {
      err(`${P}.grades`, '등급 어휘는 문자열 배열');
    }
    if (SH.bands != null) {
      if (typeof SH.bands !== 'object' || Array.isArray(SH.bands)) err(`${P}.bands`, 'bands는 { 등급: [최소, 최대] } 객체');
      else for (const [g, band] of Object.entries(SH.bands)) {
        if (!Array.isArray(band) || band.length !== 2 || !band.every((n) => typeof n === 'number' && n >= 0)
          || band[0] > band[1]) err(`${P}.bands.${g}`, '밴드는 [최소, 최대] (0 이상, 최소 ≤ 최대)');
        if (SH.grades && !SH.grades.includes(g)) warn(`${P}.bands.${g}`, `밴드의 등급 '${g}'가 grades 목록에 없습니다 — 영영 안 쓰입니다`);
      }
      if (SH.grades) for (const g of SH.grades) {
        if (!SH.bands[g]) warn(`${P}.bands`, `등급 '${g}'에 가격 밴드가 없습니다 — 그 등급은 가격 상한 없이 들어옵니다`);
      }
    }
    if (SH.sellRate != null && (typeof SH.sellRate !== 'number' || SH.sellRate <= 0 || SH.sellRate > 1)) {
      err(`${P}.sellRate`, '매입률은 0 초과 1 이하 숫자 (감정가 대비 지급 비율)');
    }
    if (SH.maxStock != null && (!Number.isInteger(SH.maxStock) || SH.maxStock < 4 || SH.maxStock > 48)) {
      err(`${P}.maxStock`, '진열 상한은 4~48 정수');
    }
    // perCat (v1.0.9) — 카테고리마다 몇 개씩 채울지. 총량 지시만으로는 카테고리당 1~2개로 뭉갠다
    if (SH.perCat != null) {
      const PC = SH.perCat;
      if (!Array.isArray(PC) || PC.length !== 2 || !Number.isInteger(PC[0]) || !Number.isInteger(PC[1])
        || PC[0] < 1 || PC[0] > PC[1] || PC[1] > 9) {
        err(`${P}.perCat`, 'perCat은 [최소, 최대] 정수 (1 ≤ 최소 ≤ 최대 ≤ 9) — 카테고리마다 몇 개씩');
      } else if (Array.isArray(SH.categories) && SH.maxStock != null
        && PC[0] * SH.categories.length > SH.maxStock) {
        warn(`${P}.perCat`, `카테고리 ${SH.categories.length}개 × 최소 ${PC[0]}개 = ${PC[0] * SH.categories.length}개가 maxStock(${SH.maxStock})을 넘습니다 — 최소 요구를 채울 수 없어요`);
      }
    }
    // 시세 (v1.7.8) — 식 하나 또는 { 카테고리: 식, '*': 기본 }. 값이 0.2~5 밖이면 엔진이 묶는다
    if (SH.priceMul != null) {
      if (typeof SH.priceMul === 'string') { if (SH.priceMul.trim()) checkExpr(SH.priceMul, `${P}.priceMul`, allIds, err, { allowRand: false }); }
      else if (SH.priceMul && typeof SH.priceMul === 'object' && !Array.isArray(SH.priceMul)) {
        for (const [k, v] of Object.entries(SH.priceMul)) {
          if (typeof v !== 'string' || !v.trim()) err(`${P}.priceMul.${k}`, '시세 식은 비어 있지 않은 문자열');
          else checkExpr(v, `${P}.priceMul.${k}`, allIds, err, { allowRand: false });
          if (k !== '*' && Array.isArray(SH.categories) && SH.categories.length && !SH.categories.includes(k))
            warn(`${P}.priceMul.${k}`, `'${k}'는 categories에 없는 칸입니다 — 영영 안 쓰입니다 ('*'는 기본·매입)`);
        }
      } else err(`${P}.priceMul`, "priceMul은 식 문자열 또는 { 카테고리: 식, '*': 기본 }");
    }
    if (SH.when != null) {
      if (typeof SH.when !== 'string') err(`${P}.when`, 'when은 표현식 문자열이어야 함');
      else if (SH.when.trim()) checkExpr(SH.when, `${P}.when`, allIds, err, { allowRand: false });
    }
    // 상시 재고 (v1.7.14) — 보조가 못 빼는 고정 진열. 가격이 없으면 등급 밴드 중간값이라 밴드도 없으면 값을 못 정한다
    if (SH.staples != null) {
      if (!Array.isArray(SH.staples) || SH.staples.length > 20) err(`${P}.staples`, '상시 재고(staples)는 { name, cat?, grade?, price?, note? } 최대 20개 배열');
      else {
        const names = new Set();
        SH.staples.forEach((st, i) => {
          const Q = `${P}.staples[${i}]`;
          if (!st || typeof st !== 'object' || typeof st.name !== 'string' || !st.name.trim() || st.name.length > 30) { err(Q, '이름(name)은 1~30자 문자열'); return; }
          if (names.has(st.name)) warn(Q, `'${st.name}'이 상시 재고에 두 번 있습니다 — 뒤의 것은 무시됩니다`);
          names.add(st.name);
          if (st.cat != null && Array.isArray(SH.categories) && SH.categories.length && !SH.categories.includes(st.cat))
            warn(`${Q}.cat`, `'${st.cat}'는 categories에 없는 칸입니다 — 첫 칸('${SH.categories[0]}')으로 들어갑니다`);
          if (st.grade != null && Array.isArray(SH.grades) && !SH.grades.includes(st.grade))
            err(`${Q}.grade`, `등급 '${st.grade}'는 grades 어휘에 없습니다`);
          if (st.price != null && (typeof st.price !== 'number' || st.price < 0)) err(`${Q}.price`, '가격은 0 이상 숫자');
          const g = st.grade ?? (Array.isArray(SH.grades) ? SH.grades[0] : null);
          if (st.price == null && !(SH.bands && g && SH.bands[g])) err(`${Q}.price`, `가격이 없고 등급${g ? ` '${g}'` : ''}의 밴드도 없어 값을 정할 수 없습니다 — price를 적거나 bands를 두세요`);
          if (st.note != null && (typeof st.note !== 'string' || st.note.length > 60)) err(`${Q}.note`, '메모(note)는 60자 이내 문자열');
        });
      }
    }
    if (!SH.guide) warn(P, '입고 지침(guide)이 없습니다 — 무엇을 파는 상점인지, 가격 감각을 적어 주세요 (뇌절 방지의 절반은 지침입니다)');
    if (!SH.grades || !SH.bands) warn(P, '등급 어휘(grades)와 가격 밴드(bands)가 없으면 진열가를 시스템이 강제할 수 없습니다 — 로어북 상점의 뇌절이 재현됩니다');
    // 표기 단위 (v1.3.0) — 골드/실버/코퍼는 화폐 3개가 아니라 돈 하나의 표기 사다리
    if (SH.units != null) {
      if (!Array.isArray(SH.units) || !SH.units.length || SH.units.length > 4) {
        err(`${P}.units`, '표기 단위(units)는 { label, ratio } 1~4개 배열 — 예: [{"label":"골드","ratio":10000},{"label":"코퍼","ratio":1}]');
      } else {
        const ratios = [];
        SH.units.forEach((u, i) => {
          if (!u || typeof u !== 'object' || typeof u.label !== 'string' || !u.label.trim() || u.label.length > 8) {
            err(`${P}.units[${i}]`, '단위 이름(label)은 1~8자 문자열');
          }
          if (!Number.isInteger(u?.ratio) || u.ratio < 1) err(`${P}.units[${i}]`, '비율(ratio)은 1 이상의 정수 — 이 단위 하나가 최소 단위 몇 개인가');
          else ratios.push(u.ratio);
        });
        if (ratios.length === SH.units.length && !ratios.includes(1)) {
          err(`${P}.units`, '최소 단위(ratio 1)가 하나 있어야 잔돈을 표기할 수 있습니다 — 예: 코퍼=1');
        }
        if (new Set(ratios).size !== ratios.length) err(`${P}.units`, '같은 ratio의 단위가 겹칩니다');
      }
    }
    // 환전 (v0.97, v1.3.0 배열 허용) — 상점 통화 ↔ 다른 지갑, 환율·수수료는 시스템 계산
    if (SH.exchange != null) {
      const isArr = Array.isArray(SH.exchange);
      const exArr = isArr ? SH.exchange : [SH.exchange];
      if (isArr && (!exArr.length || exArr.length > 4)) err(`${P}.exchange`, '환전 창구는 1~4개');
      const seenVars = new Set();
      exArr.forEach((EX, i) => {
        const XP = isArr ? `${P}.exchange[${i}]` : `${P}.exchange`;
        if (!EX || typeof EX !== 'object' || Array.isArray(EX)) { err(XP, 'exchange는 { var, rate, spread?, label? } 객체 (여러 창구는 배열)'); return; }
        const xv = (schema.vars || []).find((v) => v.id === EX.var);
        if (!EX.var || typeof EX.var !== 'string') err(`${XP}.var`, '상대 지갑 변수(var)가 필요합니다');
        else if (!xv) err(`${XP}.var`, `상대 지갑 '${EX.var}'가 vars에 없음`);
        else if (xv.type !== 'int' && xv.type !== 'float') err(`${XP}.var`, `상대 지갑 '${EX.var}'는 숫자 타입이어야 함 (현재: ${xv.type})`);
        else if (EX.var === SH.currency) err(`${XP}.var`, '상대 지갑이 상점 통화와 같습니다 — 환전이 성립하지 않아요');
        else if (seenVars.has(EX.var)) err(`${XP}.var`, `상대 지갑 '${EX.var}' 창구가 겹칩니다 — 지갑 하나에 창구 하나`);
        else seenVars.add(EX.var);
        if (typeof EX.rate !== 'number' || !isFinite(EX.rate) || EX.rate <= 0) {
          err(`${XP}.rate`, '환율(rate)은 양수 — 통화 1이 상대 지갑으로 얼마인가');
        }
        if (EX.spread != null && (typeof EX.spread !== 'number' || EX.spread < 0 || EX.spread > 0.9)) {
          err(`${XP}.spread`, '수수료(spread)는 0~0.9 — 살 때 rate×(1+s), 팔 때 rate×(1-s)');
        }
      });
    }
  };
  if (schema.shop != null && schema.shops != null) {
    err('$.shops', 'shop(단수)과 shops(배열)를 같이 쓸 수 없습니다 — 2호점부터는 전부 shops 배열로 옮기세요');
  }
  if (schema.shop != null) {
    if (typeof schema.shop !== 'object' || Array.isArray(schema.shop)) err('$.shop', 'shop은 객체여야 함 (여러 상점은 shops 배열)');
    else checkShopBody(schema.shop, '$.shop');
  }
  // 다중 상점 (v1.4.0) — 상점마다 지갑·재고·when이 독립, 우상단 버튼도 하나씩
  if (schema.shops != null && schema.shop == null) {
    if (!Array.isArray(schema.shops) || !schema.shops.length || schema.shops.length > 4) {
      err('$.shops', 'shops는 상점 1~4개 배열 (1개면 단수 shop도 됩니다)');
    } else {
      const shopIds = new Set();
      schema.shops.forEach((SH, i) => {
        const P = `$.shops[${i}]`;
        if (!SH || typeof SH !== 'object' || Array.isArray(SH)) { err(P, '상점은 객체여야 함'); return; }
        if (typeof SH.id !== 'string' || !SH.id.trim()) err(`${P}.id`, '다중 상점은 id가 필수입니다 — 상태·버튼이 id로 갈립니다 (예: "store", "black_market")');
        else if (SH.id.trim().length > 24) err(`${P}.id`, '상점 id는 24자 이내');
        else if (shopIds.has(SH.id.trim())) err(`${P}.id`, `상점 id '${SH.id.trim()}'가 겹칩니다`);
        else shopIds.add(SH.id.trim());
        checkShopBody(SH, P);
      });
    }
  }

  // ── questBoard (의뢰판 v1.7.9 — 옵트인. 게시판 의뢰의 "메인이 원문을 모른다·수락이 보조 기록에만 의존한다"를 버튼으로 잡는다) ──
  if (schema.questBoard != null) {
    const Q = schema.questBoard; const P = '$.questBoard';
    if (typeof Q !== 'object' || Array.isArray(Q)) err(P, 'questBoard는 객체여야 함');
    else {
      for (const [k, name] of [['label', '이름'], ['guide', '게시 지침'], ['css', 'CSS'], ['format', '항목 형식'], ['unit', '보수 단위']]) {
        if (Q[k] != null && typeof Q[k] !== 'string') err(`${P}.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      if (Q.icon != null && (typeof Q.icon !== 'string' || Q.icon.length > 8)) err(`${P}.icon`, '아이콘은 이모지 한두 글자 (8자 이내)');
      if (Q.unit != null && typeof Q.unit === 'string' && Q.unit.length > 8) err(`${P}.unit`, '보수 단위는 8자 이내');
      // 수락한 의뢰가 들어갈 목록 — list 변수 필수
      if (Q.mainInject != null && typeof Q.mainInject !== 'boolean') err(`${P}.mainInject`, 'mainInject는 true/false여야 함');
      const lv = vars.find((v) => v && v.id === Q.listVar);
      if (!Q.listVar || typeof Q.listVar !== 'string') err(`${P}.listVar`, '수락한 의뢰가 들어갈 목록 변수(listVar)가 필요합니다');
      else if (!lv) err(`${P}.listVar`, `목록 변수 '${Q.listVar}'가 vars에 없음`);
      else if (lv.type !== 'list') err(`${P}.listVar`, `'${Q.listVar}'는 list 타입이어야 함 (현재: ${lv.type})`);
      else {
        const allowed = Array.isArray(schema.updater?.allow) && schema.updater.allow.some((a) => a && a.id === Q.listVar);
        if (!allowed) warn(`${P}.listVar`, `'${Q.listVar}'가 updater.allow에 없습니다 — 수락·취소는 버튼이 하지만, 완료·납품으로 지우는 건 보조의 몫이라 열려 있어야 합니다`);
      }
      const fmt = typeof Q.format === 'string' ? Q.format : '{client} · {title} ({grade}) @+{days} +{pay}';
      if (!fmt.includes('{title}')) warn(`${P}.format`, '항목 형식에 {title}이 없습니다 — 무엇을 하는 의뢰인지 목록에 안 남습니다');
      const fit = questMod.entryRoom(schema);
      if (fit && fit.room < 30) warn(`${P}.format`, `수락한 의뢰 한 줄(${fit.cap}자)에서 의뢰인과 제목에 남는 자리가 ${Math.max(0, fit.room)}자쯤이라 제목이 줄어 적힙니다 — '${Q.listVar}'의 itemMaxLength를 ${Math.ceil((fit.cap - fit.room + 40) / 10) * 10}쯤으로 늘리세요`);
      if (fmt.includes('@+{days}') && !timeConfig(schema)) warn(`${P}.format`, '시간 체계(time)가 없어 "@+{days}" 기한이 돌지 않습니다 — 기한을 쓰려면 [시간] 탭에서 먼저 켜세요');
      if (Q.grades != null && (!Array.isArray(Q.grades) || !Q.grades.length || Q.grades.some((g) => typeof g !== 'string'))) {
        err(`${P}.grades`, '등급 어휘는 문자열 배열');
      }
      if (Q.bands != null) {
        if (typeof Q.bands !== 'object' || Array.isArray(Q.bands)) err(`${P}.bands`, 'bands는 { 등급: [최소, 최대] } 객체');
        else for (const [g, band] of Object.entries(Q.bands)) {
          if (!Array.isArray(band) || band.length !== 2 || !band.every((n) => typeof n === 'number' && n >= 0) || band[0] > band[1]) {
            err(`${P}.bands.${g}`, '보수 밴드는 [최소, 최대] (0 이상, 최소 ≤ 최대)');
          } else if (Array.isArray(Q.grades) && !Q.grades.includes(g)) warn(`${P}.bands.${g}`, `등급 '${g}'는 grades 어휘에 없습니다 — 이 밴드는 쓰이지 않습니다`);
        }
      }
      const pairChk = (k, name, lo, hi) => {
        if (Q[k] == null) return;
        if (!Array.isArray(Q[k]) || Q[k].length !== 2 || !Q[k].every((n) => Number.isInteger(n) && n >= lo && n <= hi) || Q[k][0] > Q[k][1]) {
          err(`${P}.${k}`, `${name}은 [최소, 최대] 정수 (${lo}~${hi}, 최소 ≤ 최대)`);
        }
      };
      pairChk('days', '의뢰 기한 범위(days)', 1, 365);
      pairChk('postDays', '게시 유지 기간(postDays)', 1, 365);
      const intChk = (k, name, lo, hi) => {
        if (Q[k] != null && (!Number.isInteger(Q[k]) || Q[k] < lo || Q[k] > hi)) err(`${P}.${k}`, `${name}은 ${lo}~${hi} 정수`);
      };
      intChk('maxOffers', '게시 상한(maxOffers)', 3, 12);
      intChk('minOffers', '보충 기준(minOffers)', 0, 12);
      intChk('refillEvery', '보충 간격(refillEvery)', 1, 20);
      if (Number.isInteger(Q.minOffers) && Number.isInteger(Q.maxOffers) && Q.minOffers > Q.maxOffers) err(`${P}.minOffers`, 'minOffers는 maxOffers 이하');
      // 수락·취소 효과 — [{ set, expr }]. 식은 그 의뢰의 pay·days·grade를 읽을 수 있다
      const fxIds = new Set([...allIds, ...exposedNames, 'pay', 'days', 'grade']);
      for (const k of ['accept', 'cancel']) {
        if (Q[k] == null) continue;
        if (!Array.isArray(Q[k])) { err(`${P}.${k}`, `${k}는 [{ set, expr }] 배열`); continue; }
        Q[k].forEach((e, i) => {
          const ep = `${P}.${k}[${i}]`;
          if (!e || typeof e !== 'object') { err(ep, '{ set, expr } 객체여야 함'); return; }
          const tv = vars.find((v) => v && v.id === e.set);
          if (typeof e.set !== 'string' || !e.set) err(`${ep}.set`, '대상 변수(set)가 필요합니다');
          else if (!tv) err(`${ep}.set`, `변수 '${e.set}'가 vars에 없음`);
          else if (tv.type === 'list') err(`${ep}.set`, '효과는 목록 변수를 못 바꿉니다 (숫자·불·enum·text만)');
          checkExpr(e.expr, `${ep}.expr`, fxIds, err, { allowRand: false });
        });
      }
      if (Q.when != null) checkExpr(Q.when, `${P}.when`, new Set([...allIds, ...exposedNames]), err, { allowRand: false });
    }
  }

  // ── map (지도 v1.23.0 — 옵트인) — 검증은 map.validateMap (규격서가 이 함수 소스를 통째로 실어 크기 상한이 있다 — 추첨 풀과 같은 길) ──
  sheetMod.validateSheets(schema, { err, warn }); // 동적 시트 (v1.27.0)
  mapMod.validateMap(schema, { vars, exprIds: new Set([...allIds, ...exposedNames]), allIds, err, warn, checkExpr });

  vars.forEach((v, i) => { if (v && typeof v.quiet === 'string') checkExpr(v.quiet, `$.vars[${i}].quiet`, new Set([...allIds, ...exposedNames]), err, { allowRand: false }); });
  // ── schedule (주간 일정 v1.28.0 — 옵트인) — 검증은 schedule.validateSchedule ──
  scheduleMod.validateSchedule(schema, {
    weekdays: tcfg ? tcfg.weekdays : null,
    varsById: varById,
    hasDayClose: (schema.actions || []).some((a) => a && a.dayClose === true),
    // 하루 닫기 액션의 시간 고정 — 하루보다 짧은 set이면 빨리 가기가 같은 요일에서 멈춘다 (경고)
    dayClosePins: tcfg ? tcfg.pins.filter((p) => p.action && (schema.actions || []).some((a) => a && a.dayClose === true && a.id === p.action)) : [],
    allowIds: new Set(((schema.updater && schema.updater.allow) || []).map((a) => (typeof a === 'string' ? a : a && a.id))),
    exprIds: new Set([...allIds, ...exposedNames]), err, warn, checkExpr,
  });
  // ── stream (라이브 방송 v1.42.0 — 옵트인) — 검증은 stream.validateStream ──
  streamMod.validateStream(schema, { allIds: new Set([...allIds, ...exposedNames]), varById, err, warn, checkExpr, checkTemplateRefs });
  calMod.validateDays(schema, { varById, allIds: new Set([...allIds, ...exposedNames]), err, warn, checkExpr, checkTemplateRefs });   // 한 해의 날 (v1.65.0)
  achMod.validateAch(schema, { allIds: new Set([...allIds, ...exposedNames]), varById, err, warn, checkExpr, checkTemplateRefs });   // 업적 (v1.63.0)
  paperMod.validatePapers(schema, { allIds: new Set([...allIds, ...exposedNames]), err, warn, checkExpr, checkTemplateRefs });   // 결과 종이 (v1.64.0)
  bondMod.validateBonds(schema, { allIds: new Set([...allIds, ...exposedNames]), varById, declared: new Set([...ids, ...derived.map((d) => d && d.id)]), err, warn, checkExpr, checkTemplateRefs });   // 관계 단계 (v1.67.0)
  gazMod.validateGazette(schema, { allIds: new Set([...allIds, ...exposedNames]), err, warn, checkExpr, checkTemplateRefs });   // 주간 신문 (v1.74.0)
  arcMod.validateArcade(schema, { allIds: new Set([...allIds, ...exposedNames]), err, warn, checkExpr, checkTemplateRefs });   // 놀이판 (v1.79.0)
  // ── vn (VN 무대 v1.29.0 — 옵트인) — 검증은 vn.validateVn ──
  vnMod.validateVn(schema, {
    varsById: varById,
    exprIds: new Set([...allIds, ...exposedNames]),
    mapNames: mapMod.mapConfig(schema)
      ? new Set(mapMod.sheetsOf(schema.map).flatMap((sh) => [...(Array.isArray(sh.places) ? sh.places.map((p) => p?.name) : []), ...(Array.isArray(sh.zones) ? sh.zones.map((z) => z?.label) : [])])
        .filter((x) => typeof x === 'string').map((x) => x.trim()))
      : null,
    hasHour: exposedNames.has('hour'),
    packCount: Array.isArray(schema.assets?.packs) ? schema.assets.packs.length : 0,
    err, warn, checkExpr,
  });
  // 'today_job'은 오늘 칸 노출 이름 — 같은 id의 변수/파생이 있으면 그쪽이 가린다 (편성 deployed와 같은 종류의 사고)
  if (schema.schedule != null && typeof schema.schedule === 'object' && !Array.isArray(schema.schedule)
    && (varById.today_job || derived.some((d) => d && d.id === 'today_job'))) {
    warn('$.schedule', "'today_job'이라는 변수/파생이 이미 있습니다 — 오늘 칸(today_job)이 가려져 일정을 읽지 않습니다. 다른 id를 권합니다");
  }

  // ── liveChoices (보조가 쓰는 갈림길 v1.8.0 — 옵트인. 라벨은 보조가 즉석에서, 결과는 태그가 정한다 — docs/design-갈림길-확장.md) ──
  const liveIds = new Set();
  liveSets.forEach((L, li) => {
    const multi = Array.isArray(schema.liveChoices);
    const P = multi ? `$.liveChoices[${li}]` : '$.liveChoices';
    if (!L || typeof L !== 'object' || Array.isArray(L)) err(P, multi ? '벌마다 { id, … } 객체' : 'liveChoices는 객체(한 벌) 또는 배열(여러 벌)');
    else {
      if (multi || L.id != null) {
        if (typeof L.id !== 'string' || !ID_RE.test(L.id)) err(`${P}.id`, '벌 id 필요 (영문 식별자 — 이벤트 트리거가 부른다)');
        else if (liveIds.has(L.id)) err(`${P}.id`, `중복 벌 id '${L.id}'`);
        else liveIds.add(L.id);
      }
      if (L.shuffle != null && typeof L.shuffle !== 'boolean') err(`${P}.shuffle`, 'shuffle은 true/false');
      const exprIds = new Set([...allIds, ...exposedNames]);
      for (const [k, name] of [['label', '이름'], ['guide', '지침'], ['desc', '기본 설명']]) {
        if (L[k] != null && typeof L[k] !== 'string') err(`${P}.${k}`, `${name}(${k})은 문자열이어야 함`);
      }
      if (L.icon != null && (typeof L.icon !== 'string' || L.icon.length > 8)) err(`${P}.icon`, '아이콘은 이모지 한두 글자 (8자 이내)');
      if (L.when != null) checkExpr(L.when, `${P}.when`, exprIds, err, { allowRand: false });
      if (typeof L.chance === 'string') checkExpr(L.chance, `${P}.chance`, exprIds, err, { allowRand: false });
      else if (L.chance != null && (typeof L.chance !== 'number' || L.chance < 0 || L.chance > 1)) err(`${P}.chance`, 'chance는 0~1 사이 숫자 또는 식(0~1 스케일)');
      const hasTrigger = [...(rules.events || []), ...(rules.randomEvents?.table || [])]
        .some((e) => e && ((e.liveChoices === true && li === 0) || (L.id != null && e.liveChoices === L.id)));
      if ((L.chance == null || L.chance === 0) && !hasTrigger)
        warn(`${P}.chance`, 'chance가 없고(0) 트리거(events[].liveChoices: true)도 없습니다 — 선택지가 영영 안 옵니다');
      if (L.count != null && (!Array.isArray(L.count) || L.count.length !== 2 || !L.count.every((n) => Number.isInteger(n) && n >= 2 && n <= 4) || L.count[0] > L.count[1]))
        err(`${P}.count`, 'count는 [최소, 최대] 정수 (2~4, 최소 ≤ 최대)');
      if (L.strict != null && !strictOk(L.strict)) err(`${P}.strict`, "strict는 true/false 또는 'last'/'random'");
      if (L.timeout != null && (!Number.isInteger(L.timeout) || L.timeout < 1)) err(`${P}.timeout`, 'timeout은 1 이상의 정수');
      if (L.showTags != null && typeof L.showTags !== 'boolean') err(`${P}.showTags`, 'showTags는 true/false');
      const tagIds = new Set();
      if (L.tags != null) {
        if (!Array.isArray(L.tags)) err(`${P}.tags`, 'tags는 [{ id, desc?, check?, effects?, inject? }] 배열');
        else {
          if (L.tags.length > 8) err(`${P}.tags`, '태그는 8개까지');
          L.tags.forEach((t, i) => {
            const tp = `${P}.tags[${i}]`;
            if (!t || typeof t !== 'object') { err(tp, '{ id, … } 객체여야 함'); return; }
            if (typeof t.id !== 'string' || !t.id.trim()) err(`${tp}.id`, '태그 id 필요 (보조가 항목에 붙일 낱말)');
            else if (t.id.length > 16) err(`${tp}.id`, '태그 id는 16자 이내');
            else if (tagIds.has(t.id)) err(`${tp}.id`, `중복 태그 '${t.id}'`);
            else tagIds.add(t.id);
            if (t.desc != null && typeof t.desc !== 'string') err(`${tp}.desc`, 'desc는 문자열');
            if (t.inject != null && typeof t.inject !== 'string') err(`${tp}.inject`, 'inject는 문자열');
            checkRef(t, tp);
            if (t.effects != null) {
              if (!Array.isArray(t.effects)) err(`${tp}.effects`, 'effects는 배열');
              else t.effects.forEach((r, j) => checkSet(r, `${tp}.effects[${j}]`));
            }
          });
        }
      }
      if (L.worst != null) {
        if (typeof L.worst !== 'string') err(`${P}.worst`, 'worst는 태그 id 문자열');
        else if (!tagIds.has(L.worst)) err(`${P}.worst`, `worst 태그 '${L.worst}'가 tags에 없습니다`);
      }
      const strict = L.strict === true || L.strict === 'last' || L.strict === 'random';
      if (L.timeout == null && !strict)
        warn(`${P}.timeout`, 'timeout이 없고 strict도 아닙니다 — 고를 때까지 다른 갈림길이 전부 막힙니다. timeout 2~4턴 또는 strict를 권합니다');
      if (!tagIds.size) warn(`${P}.tags`, '태그가 없습니다 — 선택지는 라벨뿐이라 판정·효과 없이 서사만 갈립니다 (그게 의도면 그대로 두세요)');
      if (L.shuffle === true && !L.worst && (L.timeout != null || strict))
        warn(`${P}.shuffle`, '섞는데 worst가 없습니다 — 안 고르면 섞인 순서의 맨 끝(아무 항목)으로 흘러갑니다');
    }
  });
  if (Array.isArray(schema.liveChoices) && !liveSets.length) warn('$.liveChoices', '빈 배열 — 보조 갈림길이 없습니다');

  // ── scenario (시나리오레이터 v0.90 — 설계 docs/design-시나리오레이터.md) ──
  // 이야기의 척추: 선형 acts, 조건식 해금, minTurns 페이스 바닥.
  // 은닉이 요점이라 검증도 그 축이다 — 영영 안 열리는 막·모델에게 새어 나갈 이름 충돌을 잡는다.
  if (schema.scenario != null) {
    const S = schema.scenario;
    if (typeof S !== 'object' || Array.isArray(S)) err('$.scenario', 'scenario는 객체여야 함');
    else {
      if (S.label != null && typeof S.label !== 'string') err('$.scenario.label', 'label은 문자열이어야 함');
      // 예약 이름 충돌 — scn_idx·scn_turns는 세이브 예약 키, scn_act·scn_label은 노출 이름.
      // 같은 id의 변수/파생이 있으면 조건식이 시나리오가 아니라 그 변수를 읽는다 (시간 노출 충돌과 같은 사고).
      for (const rn of ['scn_idx', 'scn_turns', 'scn_act', 'scn_label']) {
        if (ids.has(rn) || derived.some((d) => d && d.id === rn)) {
          err('$.scenario', `'${rn}'는 시나리오가 쓰는 예약 이름입니다 — 그 변수/파생의 id를 바꾸세요`);
        }
      }
      const acts = Array.isArray(S.acts) ? S.acts : null;
      if (!acts || !acts.length) err('$.scenario.acts', '막(acts)이 최소 1개 필요합니다');
      else {
        const actIds = new Set();
        const INTENSITY_KEYS = ['잠복', '전개', '고조', '절정', '해소'];
        acts.forEach((a, i) => {
          const p = `$.scenario.acts[${i}]`;
          if (!a || typeof a !== 'object') { err(p, '막은 객체여야 함'); return; }
          if (a.id != null && !ID_RE.test(a.id)) err(p, `잘못된 막 id: '${a.id}' (영문자로 시작, 영문·숫자·_만)`);
          const aid = a.id || `act${i + 1}`;
          if (actIds.has(aid)) err(p, `중복 막 id: '${aid}'`);
          actIds.add(aid);
          if (a.label != null && typeof a.label !== 'string') err(p, 'label은 문자열이어야 함');
          // 해금식 — 첫 막은 즉시 시작이라 무시되고, 중간 막에 없으면 그 뒤가 전부 죽는다
          if (i === 0 && a.unlock != null) {
            warn(p, '첫 막의 unlock은 무시됩니다 — 첫 막은 즉시 시작합니다');
          }
          if (i > 0) {
            if (typeof a.unlock !== 'string' || !a.unlock.trim()) {
              err(p, `'${aid}' 막에 해금 조건(unlock)이 없습니다 — 이 막부터 뒤가 영영 안 열립니다`);
            } else {
              // rand() 금지 — 전환은 결정적이어야 진단·리롤·세이브가 어긋나지 않는다.
              // 우연에 걸고 싶으면 랜덤 이벤트가 세운 변수를 읽게 하라 (2단 구조 그대로).
              checkExpr(a.unlock, p + '.unlock', allIds, err, { allowRand: false });
            }
          }
          if (a.minTurns != null && (!Number.isInteger(a.minTurns) || a.minTurns < 0)) {
            err(p, 'minTurns는 0 이상의 정수여야 함');
          }
          if (i === 0 && a.minTurns != null) warn(p, '첫 막의 minTurns는 무시됩니다 — 들어오는 전환이 없습니다');
          if (a.direct != null) {
            if (typeof a.direct !== 'string') err(p, 'direct(연출 지시)는 문자열이어야 함');
            else checkTemplateRefs(a.direct, p + '.direct', allIds, err);
          }
          if (a.secret != null) {
            if (typeof a.secret !== 'string') err(p, 'secret(내막)은 문자열이어야 함');
            else checkTemplateRefs(a.secret, p + '.secret', allIds, err);
          }
          if (!String(a.direct || '').trim() && !a.intensity) {
            warn(p, `'${aid}' 막에 direct도 intensity도 없습니다 — 이 막이 열려도 모델에게 가는 연출 지시가 없습니다`);
          }
          if (a.intensity != null && !INTENSITY_KEYS.includes(a.intensity)) {
            err(p, `intensity는 ${INTENSITY_KEYS.join('/')} 중 하나 (현재: '${a.intensity}')`);
          }
          if (a.onEnter != null) {
            if (!Array.isArray(a.onEnter)) err(p, 'onEnter는 효과 배열이어야 함');
            else a.onEnter.forEach((r, j) => checkSet(r, `${p}.onEnter[${j}]`));
          }
          if (a.notify != null && typeof a.notify !== 'string') err(p, 'notify는 문자열이어야 함');
        });
        // 해금 변수의 기록 기준 (v0.93.1) — 해금이 읽는 변수를 보조 AI가 움직인다면(allow),
        // 그 변수의 desc가 곧 페이스 손잡이다: 보조 AI는 계약표의 desc를 보고 "언제 움직일지"를
        // 정한다 (판단은 조건식+minTurns 몫, AI는 기록만). desc가 비면 AI가 감으로 움직여
        // 막 페이스가 운에 맡겨진다. 이벤트·판정이 세우는 변수(allow 밖)는 대상이 아니다 — 오탐 0.
        const allowIds = new Set((schema.updater?.allow || []).map((x) => x && x.id).filter(Boolean));
        const descWarned = new Set();
        acts.forEach((a, i) => {
          if (i === 0 || typeof a.unlock !== 'string') return;
          // 문자열 리터럴 안의 단어를 변수로 오인하지 않게 벗겨 낸다 (stage == "friend" 류)
          const bare = a.unlock.replace(/"[^"]*"|'[^']*'/g, '');
          for (const m of bare.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
            const id = m[0];
            if (descWarned.has(id) || !allowIds.has(id)) continue;
            const v = (schema.vars || []).find((x) => x && x.id === id);
            if (!v || String(v.desc || '').trim()) continue;
            descWarned.add(id);
            warn(`$.scenario.acts[${i}].unlock`,
              `해금이 읽는 '${id}'는 보조 AI 담당인데 desc가 없습니다 — 보조 AI는 desc를 보고 언제 움직일지 정합니다. 변수 탭에서 기록 기준(예: "서사에서 실제로 확보했을 때만 +1")을 적어 주세요`);
          }
        });
      }
    }
  }

  // ── checkpoint (v1.11.0) ──
  {
    const used = cpMod.slotsUsed(schema);
    const C = schema.checkpoint;
    if (C != null) {
      if (typeof C !== 'object' || Array.isArray(C)) err('$.checkpoint', 'checkpoint는 객체여야 함 ({ keep, keepSecrets, notify })');
      else {
        if (C.keep != null && !Array.isArray(C.keep)) err('$.checkpoint.keep', 'keep은 변수 id 배열이어야 함');
        else (C.keep || []).forEach((id, i) => {
          if (typeof id !== 'string' || !vars.some((v) => v && v.id === id)) err(`$.checkpoint.keep[${i}]`, `keep의 '${id}'가 vars에 없음 (derived·예약 키는 못 남긴다)`);
        });
        if (C.keepSecrets != null && typeof C.keepSecrets !== 'boolean') err('$.checkpoint.keepSecrets', 'keepSecrets는 true/false');
        if (C.notify != null) {
          if (typeof C.notify !== 'string') err('$.checkpoint.notify', 'notify는 문자열이어야 함');
          else checkTemplateRefs(C.notify, '$.checkpoint.notify', allIds, err);
        }
        if (!used.save.size && !used.load.size)
          warn('$.checkpoint', '체크포인트 설정은 있는데 저장·되감기 효과가 하나도 없습니다 — 막 onEnter에 저장, 게임오버 이벤트에 되감기를 두세요');
      }
    }
    for (const slot of used.load) {
      if (!used.save.has(slot)) warn('$.checkpoint', `되감기 칸 '${slot}'을 저장하는 효과가 없습니다 — 저장된 적 없는 칸으로는 되감기가 아무 일도 안 합니다`);
    }
  }

  // ── fronts (무대 뒤 v1.12.0) ──
  if (schema.fronts != null) {
    if (!Array.isArray(schema.fronts)) err('$.fronts', 'fronts는 배열이어야 함');
    else {
      const seen = new Set();
      const touched = new Set();
      for (const { effects } of cpMod.allEffectLists(schema)) for (const f of effects) if (f && f.front !== undefined) touched.add(f.front);
      schema.fronts.forEach((f, i) => {
        const p = `$.fronts[${i}]`;
        if (!f || typeof f !== 'object') { err(p, '진영은 객체여야 함'); return; }
        if (f.id != null && !ID_RE.test(f.id)) err(p, `잘못된 진영 id: '${f.id}' (영문자로 시작, 영문·숫자·_만)`);
        const fid = f.id || `front${i + 1}`;
        if (seen.has(fid)) err(p, `중복 진영 id: '${fid}'`);
        seen.add(fid);
        for (const rn of [frontMod.frKey(fid), frontMod.frsKey(fid)]) {
          if (ids.has(rn) || derived.some((d) => d && d.id === rn)) err(p, `'${rn}'는 이 진영이 쓰는 예약 이름입니다 — 그 변수/파생의 id를 바꾸세요`);
        }
        for (const k of ['about', 'label']) if (f[k] != null && typeof f[k] !== 'string') err(p, `${k}는 문자열이어야 함`);
        if (f.when != null) {
          if (typeof f.when !== 'string') err(p, 'when(흐르는 조건)은 수식 문자열이어야 함');
          else if (f.when.trim()) checkExpr(f.when, p + '.when', allIds, err, { allowRand: false });
        }
        const max = f.max == null ? frontMod.DEFAULT_MAX : Number(f.max);
        if (f.max != null && !(typeof f.max === 'number' && f.max > 0)) err(p, 'max는 양수여야 함');
        if (f.init != null && !(typeof f.init === 'number' && f.init >= 0 && f.init <= max)) err(p, `init은 0~${max} 숫자여야 함`);
        if (f.rate != null) {
          if (typeof f.rate === 'string') { if (f.rate.trim()) checkExpr(f.rate, p + '.rate', allIds, err, { allowRand: false }); }
          else if (typeof f.rate !== 'number' || !Number.isFinite(f.rate)) err(p, 'rate(흐르는 속도)는 숫자 또는 수식이어야 함');
        }
        const rateZero = f.rate == null || f.rate === 0 || (typeof f.rate === 'string' && !f.rate.trim());
        if (rateZero && !touched.has(fid)) warn(p, `'${fid}' 시계가 영영 안 흐릅니다 — rate가 0이고 이 시계를 건드리는 효과({ front, add })도 없습니다`);
        const stages = Array.isArray(f.stages) ? f.stages : null;
        if (!stages || !stages.length) { err(p, '문턱(stages)이 최소 1개 필요합니다'); return; }
        let prev = -Infinity;
        let lastSurface = -1;
        stages.forEach((st, j) => { if (st && typeof st === 'object' && typeof st.surface === 'string' && st.surface.trim()) lastSurface = j; });
        stages.forEach((st, j) => {
          const sp = `${p}.stages[${j}]`;
          if (!st || typeof st !== 'object') { err(sp, '문턱은 객체여야 함'); return; }
          if (typeof st.at !== 'number' || !Number.isFinite(st.at) || st.at <= 0 || st.at > max) err(sp, `at(문턱)은 0 초과 ${max} 이하의 숫자여야 함`);
          else if (st.at <= prev) err(sp, `문턱은 앞 단계보다 커야 함 (${prev} 다음에 ${st.at})`);
          else prev = st.at;
          for (const k of ['hint', 'backstage', 'surface']) {
            if (st[k] == null) continue;
            if (typeof st[k] !== 'string') err(sp, `${k}는 문자열이어야 함`);
            else checkTemplateRefs(st[k], `${sp}.${k}`, allIds, err);
          }
          if (st.effects != null) {
            if (!Array.isArray(st.effects)) err(sp, 'effects는 효과 배열이어야 함');
            else st.effects.forEach((r, k) => checkSet(r, `${sp}.effects[${k}]`));
          }
          const has = ['hint', 'backstage', 'surface'].some((k) => typeof st[k] === 'string' && st[k].trim()) || (Array.isArray(st.effects) && st.effects.length);
          if (!has) warn(sp, '이 문턱엔 징후·밑작업·표면화·효과가 하나도 없습니다 — 넘어도 아무 일도 안 일어납니다');
          if (typeof st.backstage === 'string' && st.backstage.trim() && j > lastSurface) {
            warn(sp, '이 밑작업 뒤로 표면화(surface) 단계가 없습니다 — 밑작업은 표면화될 때 열리므로 이 글은 영영 모델에게 안 갑니다');
          }
        });
      });
    }
  }
  {
    const frNames = frontMod.frontExposedNames(schema);
    const tpl = String(schema.promptState?.template || '');
    const hit = frNames.find((n) => tpl.includes(`{${n}}`));
    if (hit) warn('$.promptState.template', `메인 프롬프트에 무대 뒤 시계 {${hit}}가 실립니다 — 모델이 숨은 진행을 알게 됩니다`);
    for (const [gi, g] of (Array.isArray(schema.statusUI?.groups) ? schema.statusUI.groups : []).entries()) {
      for (const it of (Array.isArray(g?.items) ? g.items : [])) {
        if (it && frNames.includes(it.var)) warn(`$.statusUI.groups[${gi}]`, `상태창에 무대 뒤 시계 '${it.var}'가 보입니다 — 유저가 숨은 진행을 봅니다`);
      }
    }
  }

  // ── secrets (비밀 v1.10.0 — 설계 docs/design-비밀.md) ──
  // 모르는 건 말할 수 없다: 단계(tiers)가 열려야 text가 프롬프트에 실린다. 은닉이 요점이라 검증도 그 축이다 —
  // 예약 이름 충돌(조건이 비밀 대신 변수를 읽는다)·영영 안 열리는 단계(when 없음)·빈 text(열려도 줄 게 없다)를 잡는다.
  if (schema.secrets != null) {
    if (!Array.isArray(schema.secrets)) err('$.secrets', 'secrets는 배열이어야 함');
    else {
      const secIds = new Set();
      schema.secrets.forEach((s, i) => {
        const p = `$.secrets[${i}]`;
        if (!s || typeof s !== 'object') { err(p, '비밀은 객체여야 함'); return; }
        if (s.id != null && !ID_RE.test(s.id)) err(p, `잘못된 비밀 id: '${s.id}' (영문자로 시작, 영문·숫자·_만)`);
        const sid = s.id || `secret${i + 1}`;
        if (secIds.has(sid)) err(p, `중복 비밀 id: '${sid}'`);
        secIds.add(sid);
        // 예약 이름 충돌 — sec_<id>는 세이브 예약 키이자 조건식 노출 이름
        const rn = secretMod.secKey(sid);
        if (ids.has(rn) || derived.some((d) => d && d.id === rn)) {
          err(p, `'${rn}'는 이 비밀이 쓰는 예약 이름입니다 — 그 변수/파생의 id를 바꾸세요`);
        }
        if (s.kind != null && !secretMod.KINDS.includes(s.kind)) {
          err(p, `kind는 ${secretMod.KINDS.join('/')} 중 하나 (현재: '${s.kind}')`);
        }
        if (s.tell != null && !secretMod.TELLS.includes(s.tell)) {
          err(p, `tell은 ${secretMod.TELLS.join('/')} 중 하나 (현재: '${s.tell}')`);
        }
        if (s.about != null && typeof s.about !== 'string') err(p, 'about(누구·무엇의 비밀인가)은 문자열이어야 함');
        if (s.label != null && typeof s.label !== 'string') err(p, 'label은 문자열이어야 함');
        const kind = secretMod.KINDS.includes(s.kind) ? s.kind : 'person';
        const tell = secretMod.TELLS.includes(s.tell) ? s.tell : secretMod.defaultTell(kind);
        // 존재를 알리는데 누구의 비밀인지 없으면 모델이 "누가 숨기는지"를 모른다
        if (tell === 'exists' && !String(s.about || '').trim() && !String(s.label || '').trim()) {
          warn(p, '존재를 알리는(tell: exists) 비밀인데 about(누구·무엇)이 비어 있습니다 — 모델이 누가 숨기는지 모릅니다');
        }
        // 반전에 존재 신호는 스포일러다 — 막지는 않되 알린다 (제작자가 일부러 그럴 수도 있다)
        if (kind === 'plot' && s.tell === 'exists') {
          warn(p, '반전(plot) 비밀에 tell: exists — "숨긴 게 있다"는 신호 자체가 반전을 예고합니다. 의도가 아니면 tell을 지우세요');
        }
        const tiers = Array.isArray(s.tiers) ? s.tiers : null;
        if (!tiers || !tiers.length) { err(p, '단계(tiers)가 최소 1개 필요합니다'); return; }
        tiers.forEach((t, j) => {
          const tp = `${p}.tiers[${j}]`;
          if (!t || typeof t !== 'object') { err(tp, '단계는 객체여야 함'); return; }
          // 0단계는 when 생략 = 처음부터(복선). 그 뒤 단계는 when이 없으면 영영 안 열린다
          if (j > 0 && (typeof t.when !== 'string' || !t.when.trim())) {
            err(tp, `${j + 1}단계에 조건(when)이 없습니다 — 이 단계부터 영영 안 열립니다`);
          } else if (typeof t.when === 'string' && t.when.trim()) {
            // rand() 금지 — 공개는 결정적이어야 진단·리롤·세이브가 어긋나지 않는다 (시나리오와 같은 이유)
            checkExpr(t.when, tp + '.when', allIds, err, { allowRand: false });
          }
          if (typeof t.text !== 'string' || !t.text.trim()) err(tp, '단계의 text(밝혀지는 내용)가 비어 있습니다');
          else checkTemplateRefs(t.text, tp + '.text', allIds, err);
          if (t.notify != null && typeof t.notify !== 'string') err(tp, 'notify는 문자열이어야 함');
        });
      });
    }
  }

  // 🔒 보호 표식 (v1.9.13) — 있으면 불린이어야 한다. 엔진은 안 읽고 패치·통짜 교체만 본다
  const SEC_OF_BASE = { '$.vars': 'vars', '$.derived': 'derived', '$.checks': 'checks', '$.rules.events': 'events',
    '$.rules.randomEvents.table': 'randomEvents', '$.directives': 'directives', '$.actions': 'actions', '$.updater.allow': 'allow' };
  const unknownKeys = (obj, sec, path) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !KNOWN_SET[sec]) return;
    const known = KNOWN_SET[sec];
    for (const k of Object.keys(obj)) {
      if (known.has(k) || k.startsWith('_') || (sec === 'vars' && k === 'description')) continue; // description은 변수 루프가 따로 알렸다
      const ignored = KNOWN_BUT_IGNORED[sec]?.[k];
      if (ignored) { warn(path, `'${k}' — ${ignored}`); continue; }
      warn(path, `알 수 없는 키 '${k}' — 엔진이 읽지 않습니다 (${KNOWN_LABEL[sec]}이 쓰는 키: ${[...known].join(', ')})`);
    }
  };
  {
    const lists = [['$.vars', schema.vars], ['$.derived', schema.derived], ['$.checks', schema.checks],
      ['$.rules.events', schema.rules && schema.rules.events],
      ['$.rules.randomEvents.table', schema.rules && schema.rules.randomEvents && schema.rules.randomEvents.table],
      ['$.directives', schema.directives], ['$.actions', schema.actions], ['$.updater.allow', schema.updater && schema.updater.allow]];
    for (const [base, arr] of lists) {
      if (!Array.isArray(arr)) continue;
      const sec = SEC_OF_BASE[base];
      arr.forEach((e, i) => {
        if (e && e.keep != null && typeof e.keep !== 'boolean') err(`${base}[${i}].keep`, 'keep은 true/false — 🔒 보호 표식');
        // 알 수 없는 키 (v1.14.4) — 모든 섹션 + 갈림길 선택지·판정 등급. 변수만 보던 v1.14.2 경고의 확장.
        unknownKeys(e, sec, `${base}[${i}]`);
        if ((sec === 'events' || sec === 'randomEvents') && e && Array.isArray(e.choices))
          e.choices.forEach((c, j) => unknownKeys(c, 'choices', `${base}[${i}].choices[${j}]`));
        if (sec === 'actions' && e && Array.isArray(e.detours)) e.detours.forEach((d, j) => unknownKeys(d, 'detours', `${base}[${i}].detours[${j}]`));
        if (sec === 'checks' && e && Array.isArray(e.grades))
          e.grades.forEach((g, j) => unknownKeys(g, 'grades', `${base}[${i}].grades[${j}]`));
        // 변수 그룹 (v1.9.14) — 변수·파생만. 편집기 묶음 이름이라 짧은 문자열
        if ((base === '$.vars' || base === '$.derived') && e && e.group != null) {
          if (typeof e.group !== 'string') err(`${base}[${i}].group`, 'group은 문자열 — 편집기 묶음 이름');
          else if (!e.group.trim()) warn(`${base}[${i}].group`, 'group이 비어 있습니다 — 지우거나 이름을 적으세요');
          else if (e.group.length > 40) warn(`${base}[${i}].group`, 'group 이름이 40자를 넘습니다 — 편집기 머리가 길어집니다');
        }
      });
    }
  }

  // ── pools (추첨 후보 풀 v1.18.0) — 풀 id·후보·그룹 보정. 효과 쪽 참조는 checkSet의 sample 분기
  sampleMod.validatePools(schema, { err, warn, ids: allIds });
  // ── 신기능 절의 모르는 칸 (v1.52.0) — 표는 core/fields.js 하나 ──
  fieldsMod.warnUnknown(schema, warn);

  TYPES = HINT = null;
  return { ok: errors.length === 0, errors, warnings };
}

// ── 글과 숫자를 섞은 식 (v1.59.0) ──
// 등급이 F · E · D인 변수에 "rank >= 2"를 적으면 셈이 던져 그 줄이 영영 안 돈다. 지금까지는 저장이 되고 콘솔에만 남았다.
// 확실한 것만 말한다 — 모르는 이름 · 숫자 꼴 선택지 · 파생은 지나간다. 오류가 아니라 경고다: 이미 깔린 봇이 새 판에서 막히면 안 된다.
// TYPES = 이번 검사의 { 이름: 'num' | 'str' | 'text' | 'list' }, HINT = 경고 함수. validateSchema가 세우고 걷는다.
let TYPES = null, HINT = null;
const numeric = (s) => String(s).trim() !== '' && !isNaN(Number(s));
function typesOf(vars) {
  const out = Object.create(null);
  for (const v of vars) if (v && typeof v.id === 'string') out[v.id] = v.type === 'enum' ? (Array.isArray(v.enum) && v.enum.some((x) => !numeric(x)) ? 'str' : undefined) : v.type === 'text' ? 'text' : v.type === 'list' ? 'list' : 'num';
  for (const n of ['date', 'weekday', 'season']) if (!(n in out)) out[n] = 'str';
  return out;
}
/** 식의 형. 섞인 자리를 만나면 say(무엇, 형)를 부른다 */
function exprType(n, say) {
  const need = (x) => { const t = exprType(x, say); if (t === 'str' || t === 'text' || t === 'list') say(x, t); return 'num'; };
  switch (n.t) {
    case 'num': return 'num';
    case 'str': return n.v === '' || numeric(n.v) ? undefined : 'str';
    case 'var': return TYPES[n.name];
    case 'un': if (n.op === '-') return need(n.e); exprType(n.e, say); return 'num';
    case 'ternary': { exprType(n.c, say); const a = exprType(n.a, say), b = exprType(n.b, say); return a === b ? a : undefined; }
    case 'call': { const any = ['count', 'has', 'sum'].includes(n.fn); for (const x of n.args) any ? exprType(x, say) : need(x); return 'num'; }
    case 'bin': {
      if (n.op === 'and' || n.op === 'or') { exprType(n.l, say); exprType(n.r, say); return 'num'; }
      if (n.op === '==' || n.op === '!=') { const a = exprType(n.l, say), b = exprType(n.r, say); if (a === 'list' && b === 'num') say(n.l, a); if (b === 'list' && a === 'num') say(n.r, b); return 'num'; }
      if (n.op === '+') { const a = exprType(n.l, say), b = exprType(n.r, say); if (a === 'list') say(n.l, a); if (b === 'list') say(n.r, b); return a === 'num' && b === 'num' ? 'num' : a === 'str' || b === 'str' || a === 'text' || b === 'text' ? 'str' : undefined; }
      need(n.l); need(n.r); return 'num';
    }
  }
  return undefined;
}
const MIXED = { str: '글자라서 셈하거나 크기를 견줄 수 없습니다 — 이 줄은 돌 때마다 건너뜁니다. 같은지만 볼 수 있어요 (== \'값\')', text: '글 변수라서 숫자가 아닌 글이 들어 있으면 이 줄은 건너뜁니다', list: '목록이라서 셈할 수 없습니다 — 개수는 count(목록), 합은 sum(목록)' };
function hintMixed(src, path) {
  if (!TYPES || !HINT) return undefined;
  return exprType(parse(src), (n, t) => HINT(path, `${n.t === 'var' ? `'${n.name}'은(는)` : n.t === 'str' ? `'${n.v}'은(는)` : '이 식은'} ${MIXED[t]}`));
}

function checkExpr(src, path, knownIds, err, { allowRand }) {
  if (typeof src !== 'string' || !src.trim()) { err(path, '표현식 필요'); return undefined; }
  try {
    compile(src); // 문법 검사
    for (const name of referencedVars(src)) {
      if (!knownIds.has(name)) err(path, `알 수 없는 변수 '${name}'`);
    }
    if (!allowRand && /\brand\s*\(/.test(src)) err(path, '이 위치에서는 rand() 사용 불가');
    return hintMixed(src, path);
  } catch (e) {
    if (e instanceof ExprError) err(path, `표현식 오류: ${e.message}`);
    else throw e;
  }
}

// 수식이 아니라 렌더러가 채워 넣는 자리 — 변수가 아니므로 참조 검사에서 빼야 한다.
// uid = 이 상태창이 그려진 메시지의 꼬리표. 템플릿에서 라디오 id·name에 섞어 쓴다.
// lastcheck = 마지막 판정 한 줄 (판정 전에는 빈 문자열). choices = 걸린 갈림길의 선택지 목록.
// scenario = 시나리오 진행 칩(현재 막 라벨 + i/N막, v0.93 — 시나리오가 없으면 빈 문자열).
const RESERVED_SLOTS = new Set(['commands', 'uid', 'lastcheck', 'choices', 'scenario', 'fight', 'secrets']); // fight: 교전 게이지 칩 (v1.6.0) / secrets: 비밀 자물쇠 칩 (v1.10.0)

// {id} / {expr ? a : b} 템플릿 참조 검사
function checkTemplateRefs(tpl, path, knownIds, err) {
  const re = /\{([^{}]+)\}/g;
  let m;
  while ((m = re.exec(tpl))) {
    // 리수 CBS({{...}})는 우리 문법이 아니다 — renderTemplate과 같은 기준으로 건너뛴다 (v0.76).
    // 예전엔 여기서 하드 오류가 나 `{{img::지도}}` 하나만 있어도 설치가 거부됐다 (렌더는 멀쩡했다).
    if (tpl[m.index - 1] === '{' && tpl[m.index + m[0].length] === '}') continue;
    const inner = m[1].trim().replace(/:tags(?::[^{}]+)?$/, '').replace(JOSA_RE, '$1'); // {id:tags}·{id:tags:필터}(v0.98) · {id:이/가}(v1.70.0) 접미사 제거 후 검사
    if (RESERVED_SLOTS.has(inner)) continue;
    try {
      compile(inner);
      for (const name of referencedVars(inner)) {
        if (!knownIds.has(name)) err(path, `템플릿의 알 수 없는 변수 '${name}'`);
      }
    } catch (e) {
      err(path, `템플릿 '{${inner}}' 해석 불가: ${e.message}`);
    }
  }
}

// ── 리수 채팅이 상태창을 한 번 더 읽는 규칙 (v1.21.3 실사 — RisuAI main parser.svelte.ts 2026-11-03) ──
// 편집기 미리보기는 innerHTML 그대로라 아래 둘을 안 거친다. 그래서 "미리보기는 멀쩡한데 채팅에서 찌그러진다"가 된다.
// ① 메시지 HTML은 markdown-it(html·breaks, 들여쓴 코드 끔)을 탄다. HTML 블록은 블록 태그(div·table…)로 시작하는 줄에서 열려 빈 줄에서 끝난다.
//    그 밖의 줄은 문단이 되어 <p>로 싸이고 줄마다 <br>이 낀다 — 그리드 칸이 <p>에 묶이고 탭 라벨이 라디오의 형제가 아니게 된다.
//    덫 셋: 빈 줄 · 4칸 넘는 들여쓰기(<div>여도 블록을 못 연다) · 상태창 머리 줄(<style>로 시작해 문단이다)에 템플릿 첫 줄이 붙는 것.
// ② 메시지 <style>은 @adobe/css-tools 4.4.4가 읽는다. 하나라도 못 읽으면 그 <style> 블록을 통째로 버린다 (브라우저는 그 규칙 하나만 버린다).
//    @media·@supports·@container 안만 클래스 접두(x-risu-)를 붙여서 @layer·@starting-style·@scope 안 규칙은 채팅에서 아무것도 못 집는다.
const MD_BLOCK6 = /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
const MD_BLOCK7 = /^(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$/;
const MD_RAW = [ // 1~5형 — 끝 표시가 나오는 줄까지 그대로 통과
  [/^<(?:script|pre|style|textarea)(?:\s|>|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^<!--/, /-->/], [/^<\?/, /\?>/], [/^<![A-Za-z]/, />/], [/^<!\[CDATA\[/, /\]\]>/]];
const VOID_TAG = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
const tagDepth = (line, depth) => {
  for (const m of line.matchAll(/<(\/?)([A-Za-z][\w-]*)\b[^>]*?(\/?)>/g)) {
    if (!m[3] && !VOID_TAG.test(m[2])) depth = m[1] ? Math.max(0, depth - 1) : depth + 1;
  }
  return depth;
};

/**
 * 템플릿 HTML을 리수 채팅이 HTML 그대로 읽게 다듬는다 (렌더러가 매 렌더에 쓴다). 화면은 미리보기와 같다 —
 * 태그 안쪽의 빈 줄은 빈 주석으로 메우고(HTML 블록이 거기서 안 끊기게), 블록 태그로 시작하는 줄은 들여쓰기를 뗀다.
 * 맨 바깥(태그 밖) 빈 줄과 글자 줄은 그대로 둔다 — 글자만 쓴 템플릿은 그 줄바꿈이 채팅에서 <br>이 되는 걸 믿고 있다.
 * blockFirst = 첫 줄이 블록 태그 → 렌더러가 상태창을 <div>로 시작하게 내보내 머리 줄째 HTML 블록이 된다.
 */
function chatSafeTemplate(html) {
  let depth = 0;
  const lines = String(html).split('\n').map((line, i) => {
    const d0 = depth;
    depth = tagDepth(line, depth);
    if (!line.trim()) return i > 0 && d0 > 0 ? '<!---->' : line; // 첫 줄은 머리 줄에 붙어 있어 빈 줄이 아니다
    const s = line.trimStart();
    return MD_BLOCK6.test(s) ? s : line;
  });
  const first = lines.find((l) => l.trim());
  return { html: lines.join('\n'), blockFirst: !!first && MD_BLOCK6.test(first.trimStart()) };
}

/** chatSafeTemplate를 거친 뒤에도 리수 채팅이 마크다운 문단으로 읽는 줄 — 태그 안쪽(깊이 1 이상)만. 미리보기와 갈라지는 자리다 */
function chatMarkdownLines(rawHtml) {
  const { html, blockFirst } = chatSafeTemplate(rawHtml);
  const out = [];
  let state = blockFirst ? 'html' : 'para', end = null, depth = 0; // 첫 줄은 상태창 머리 줄의 이음 (머리 줄이 <div>면 HTML 블록, <style>이면 문단)
  for (const [i, line] of html.split('\n').entries()) {
    const d0 = depth;
    depth = tagDepth(line, depth);
    if (i === 0) continue;
    if (end) { if (end.test(line)) end = null; continue; }
    if (!line.trim()) { state = 'none'; continue; }
    if (state === 'html') continue;
    let ind = 0;
    for (const ch of line) { if (ch === ' ') ind++; else if (ch === '\t') ind += 4 - (ind % 4); else break; }
    const s = line.trimStart();
    if (ind <= 3) {
      const raw = MD_RAW.find(([a]) => a.test(s));
      if (raw) { state = 'none'; if (!raw[1].test(s)) end = raw[1]; continue; }
      if (MD_BLOCK6.test(s) || (state === 'none' && MD_BLOCK7.test(s))) { state = 'html'; continue; } // 7형(태그 하나만 있는 줄)은 문단을 못 끊는다
    }
    state = 'para';
    if (d0 > 0) out.push(s);
  }
  return out;
}

/**
 * CSS 속 CBS를 괄호 없는 자리표로 감춘다 (v1.27.3) — { text, restore(글), splitLead(머리) }.
 * 리수는 <style> 안의 CBS를 CSS 해석 **전에** 푼다({{raw::이름}}은 display 직후 에셋 주소로, 나머지는 decodeStyleContent의 CBS 해석이).
 * 그러니 CBS는 CSS 문법이 아니라 글자 덩어리다 — 중괄호로 CSS를 읽는 우리 도구(scopeCss·cssChatProblems)가 {{를 블록으로 읽으면
 * CSS가 망가지거나 오진한다 (커뮤니티 제보 2026-12-21: 질감을 `url({{raw::질감}})`으로 못 걸어 base64로 박다 보니 상태창마다 CSS가 수십 KB).
 * 평범한 CSS엔 {{가 없다(블록이 선택자 없이 바로 열리지 않는다). 중첩({{#when::{{getvar::x}}::is::1}})은 짝을 세어 한 덩어리로,
 * 안 닫힌 {{는 그 뒤를 손대지 않는다(예전처럼 CSS 읽기가 본다).
 * splitLead — 규칙 머리 앞에 붙은 CBS({{#when}}·{{/when}})를 선택자와 떼어 준다: 선택자가 아니라 규칙을 감싼 것이다.
 */
const CBS_MARK_RE = /\uE000(\d+)\uE001/g;
function maskCbs(css) {
  const s = String(css ?? '');
  const saved = [];
  let text = '';
  let i = 0;
  while (i < s.length) {
    if (s.startsWith('{{', i)) {
      let depth = 0, j = i;
      while (j < s.length) {
        if (s.startsWith('{{', j)) { depth++; j += 2; }
        else if (s.startsWith('}}', j)) { depth--; j += 2; if (depth === 0) break; }
        else j++;
      }
      if (depth !== 0) { text += s.slice(i); break; }
      saved.push(s.slice(i, j));
      text += `\uE000${saved.length - 1}\uE001`;
      i = j;
      continue;
    }
    text += s[i++];
  }
  const restore = (t) => String(t).replace(CBS_MARK_RE, (_, n) => saved[Number(n)] ?? '');
  const splitLead = (head) => {
    const m = /^(?:\s*\uE000\d+\uE001)+/.exec(head);
    return m ? [m[0].trim(), head.slice(m[0].length).trim()] : ['', head];
  };
  return { text, restore, splitLead };
}

/** 상태창 CSS에서 리수 채팅이 걸리는 것 — kill = <style> 블록 통째로 버림, dead = 안쪽 규칙이 채팅에서 안 먹음 */
function cssChatProblems(css) {
  const kill = [], dead = [];
  const PH = /\{\s*([A-Za-z_][\w.]*(?:\s*[-+*/%]\s*[\w.]+)*)\s*\}/g; // CSS엔 값이 안 들어간다 — {uid}만 렌더러가 메시지 번호로 바꾼다
  // CBS({{raw::질감}}·{{user}}·{{#when}})는 리수가 CSS 해석 전에 푼다 — 감추고 본다 (v1.27.3, 전엔 {{를 중첩 CSS로 오진했다)
  const src = maskCbs(String(css).replace(/\/\*[\s\S]*?\*\//g, '')).text;
  const ph = [...new Set([...src.matchAll(PH)].map((m) => m[1]).filter((n) => n !== 'uid'))];
  if (ph.length) kill.push(`{${ph.slice(0, 3).join('}·{')}} 자리표시자 (CSS엔 값이 안 들어갑니다 — {uid}만 됩니다)`);
  if (/#\{\s*uid\s*\}/.test(src)) kill.push('#{uid} (메시지 번호는 숫자라 #7 같은 id 선택자가 됩니다 — id="tab-{uid}"처럼 앞에 글자를)');
  const stack = [];
  let head = '', nested = false;
  for (const c of src.replace(PH, '0')) {
    if (c === '{') {
      if (stack[stack.length - 1] === 'rule') nested = true;
      const h = head.trim();
      if (/^@(?:layer|starting-style|scope)\b/i.test(h)) dead.push(h.split(/\s/)[0]);
      stack.push(/^@(?:-webkit-)?keyframes\b/i.test(h) ? 'kf' : /^@(?:media|supports|container|layer|document|scope|starting-style)\b/i.test(h) ? 'wrap' : 'rule');
      head = '';
    } else if (c === '}') { stack.pop(); head = ''; }
    else if (c === ';' && stack[stack.length - 1] !== 'rule') head = '';
    else head += c;
  }
  if (nested) kill.push('중첩 CSS (.a { .b {…} } · &:hover) 또는 따옴표 안의 {');
  if (stack.length) kill.push(`닫는 } ${stack.length}개 빠짐`);
  return { kill, dead: [...new Set(dead)] };
}

/** 메시지마다 똑같이 찍혀 다른 메시지와 엉키는 id·for·라디오 name ({uid}가 없는 것) */
function fixedIdRefs(html) {
  const bad = new Set();
  const val = (m) => m[2] ?? m[3] ?? '';
  for (const tag of String(html).match(/<(?:input|label)\b[^>]*>/gi) || []) {
    const isInput = /^<input/i.test(tag);
    for (const m of tag.matchAll(/\s(id|for|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const a = m[1].toLowerCase();
      if (a === 'for' && isInput) continue;
      if (a === 'name' && !(isInput && /\stype\s*=\s*["']?radio/i.test(tag))) continue; // name이 묶는 건 라디오뿐
      if (a === 'id' && !isInput) continue;
      if (!val(m).includes('{uid}')) bad.add(`${a}="${val(m)}"`);
    }
  }
  return [...bad];
}

function extractStyleCss(tpl) {
  return [...String(tpl).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
}

/** 템플릿의 빈 줄을 지운다 (<style> 안은 그대로) — 리수 채팅에서 HTML 블록이 끊기지 않게. AI가 만든 템플릿을 넣을 때 쓴다 */
function dropBlankLines(html) {
  return String(html).split(/(<style[^>]*>[\s\S]*?<\/style>)/i)
    .map((part, i) => (i % 2 ? part : part.replace(/\n[ \t]*(?=\n)/g, ''))).join('');
}

// 편집기의 필드 사전(fieldDictLines)이 읽는다 — 테스트 하네스가 편집기 구간을 validateSchema만 주입해 단독 평가하므로 함수에 매단다
validateSchema.KNOWN_KEYS = KNOWN_KEYS;
validateSchema.spec = require('./spec'); // 신기능 규격 글 (v1.52.0) — 편집기 요청서가 같은 길로 읽는다
// 동적 시트 (v1.27.0) — 편집기 [시트] 탭이 쓰는 상수. 편집기는 sheet 모듈을 따로 부르지 않고 이 사본으로 읽는다(금지 #8 — 하니스가 validateSchema만 주입한다)
validateSchema.SHEET = { ID_RE: sheetMod.SHEET_ID_RE, SLOT_ID_RE: sheetMod.SLOT_ID_RE, LIMITS: sheetMod.LIMITS, DEFAULT_SLOTS: sheetMod.DEFAULT_SLOTS, DEFAULT_GUIDE: sheetMod.DEFAULT_GUIDE };
// 같은 이유로 편집기 🎨 적용 경로가 쓰는 것도 매단다 (v1.21.3)
validateSchema.dropBlankLines = dropBlankLines;
validateSchema.cssChatProblems = cssChatProblems;
// ── 모양부터 어긋난 스키마 (v1.59.0) ──
// 목록 자리에 객체 하나가 오면(AI가 effects를 [ ] 없이 보내는 일이 흔하다) 위 검사가 도중에 던졌다. 부르는 쪽은 오류 목록만 보므로 대화가 끝없이 기다리고,
// [반영]이 안 눌리고, 그런 스키마가 깔린 봇은 패널조차 안 열렸다 → 던졌을 때만 목록 자리를 훑어 어디인지 짚어 준다 (멀쩡한 스키마의 결과는 그대로)
const EFFECT_OWNERS = ['actions[]', 'actions[].detours[]', 'rules.events[]', 'rules.events[].choices[]', 'rules.randomEvents.table[]', 'rules.randomEvents.table[].choices[]', 'checks[].grades[]', 'checks[].fight.win'];
const LIST_SPOTS = ['vars', 'vars[].enum', 'derived', 'directives', 'actions', 'checks', 'checks[].grades', 'rules.onTurn', 'rules.events', 'rules.events[].choices', 'rules.randomEvents.table', 'rules.randomEvents.table[].choices',
  'updater.allow', 'statusUI.groups', 'statusUI.groups[].items', 'statusUI.templates', 'setup.presets', 'setup.ai.vars', 'scenario.acts', 'scenario.acts[].onEnter', 'assets.packs', 'assets.packs[].slots', 'assets.packs[].slots[].values',
  'shop.grades', 'shops', 'shops[].grades', ...EFFECT_OWNERS.map((o) => o + '.effects')];
function shapeErrors(schema) {
  const out = [];
  const step = (o, path, [head, ...rest]) => {
    if (!o || typeof o !== 'object') return;
    const many = head.endsWith('[]'), k = many ? head.slice(0, -2) : head, v = o[k], p = `${path}.${k}`;
    if (v == null) return;
    if (rest.length) { if (!many) step(v, p, rest); else if (Array.isArray(v)) v.forEach((x, i) => step(x, `${p}[${i}]`, rest)); return; }
    if (!Array.isArray(v)) out.push({ path: p, msg: `목록 자리에 ${typeof v === 'object' ? '객체' : '값'} 하나가 왔습니다 — 하나뿐이어도 [ ]로 감싸세요` });
    else v.forEach((x, i) => { if (x === null) out.push({ path: `${p}[${i}]`, msg: '빈 항목(null)이 끼어 있습니다 — 지우거나 채우세요' }); });
  };
  for (const spot of LIST_SPOTS) step(schema, '$', spot.split('.'));
  return out;
}
/** 밖에서 부르는 검증 — 던지지 않는다 */
function safeValidate(schema) {
  try { return validateSchema(schema); } catch (e) {
    let at = []; try { at = shapeErrors(schema); } catch { /* 훑는 것도 안 되는 모양 — 아래 한 줄로 */ }
    return { ok: false, errors: at.length ? at : [{ path: '$', msg: `스키마의 모양이 어긋나 검사를 끝내지 못했습니다 — ${e.message}` }], warnings: [] };
  }
}
// 위에서 매단 것(KNOWN_KEYS · spec · SHEET …)도 그대로. source = 규격서 부록의 '검증기 원문'이 싣는 검사 본문 (editor buildSchemaSpecPrompt)
Object.assign(safeValidate, validateSchema, { source: validateSchema });

module.exports = { validateSchema: safeValidate, varFreeWork, KNOWN_KEYS, activeSections, chatSafeTemplate, chatMarkdownLines, cssChatProblems, fixedIdRefs, dropBlankLines, maskCbs };
