const __P = (...p) => require('path').resolve(__dirname, ...p);
// 베리디아 — 변수 + 상태창만. 이벤트·액션 없음.
//
// 목적 한 줄: AI가 서술하면서 동시에 계산하다 내는 찐빠를 없앤다.
// 그래서 판단 기준은 딱 하나 — "이 값을 AI가 매 턴 머리로 굴려야 하나?"
//   굴려야 한다  → 시스템이 맡는다 (int + onTurn + 파생)
//   서사가 정한다 → AI가 맡는다 (updater.allow + 상한)
//
// 지금 스키마의 가장 큰 문제: 사기·보건·노동력·군사·보안이 전부 text다.
// "열악함"에서 "보통"으로 올릴지를 AI가 매 턴 판단한다 — 정확히 찐빠가 나는 지점이다.
// 숫자로 굴리고, 화면과 프롬프트에는 파생 변수가 만든 서술 척도를 내보낸다.
// 지금의 말투(절망/열악함/매우 취약)를 그대로 쓰면서 판단만 시스템이 가져온다.
const fs = require('fs');
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC;
const { validateSchema } = SC.require('validate');
const { diagnose } = SC.require('diagnose');
const engine = SC.require('engine');
const { renderStatusHtml } = SC.require('render');
const { seededRng } = SC.require('rng');

// 숫자 → 그 봇의 말투. 지금 쓰던 어휘를 그대로 가져왔다.
const scale = (id, steps) => steps.slice(0, -1).reduceRight(
  (acc, [n, w]) => `${id} >= ${n} ? ${JSON.stringify(w)} : (${acc})`, JSON.stringify(steps[steps.length - 1][1]));

const POLICY = [
  //             밭    건설  경비  탐사
  ['생존 우선', 0.60, 0.10, 0.20, 0.10],
  ['재건 우선', 0.35, 0.40, 0.20, 0.05],
  ['방비 우선', 0.35, 0.15, 0.45, 0.05],
  ['개척 우선', 0.35, 0.15, 0.20, 0.30],
];
const share = (col) => POLICY.slice(0, -1).reduceRight(
  (acc, p, i) => `labor_policy == ${JSON.stringify(p[0])} ? ${p[col]} : (${acc})`,
  String(POLICY[POLICY.length - 1][col]));

// ── 탐사 v2 (2026-10-18, 설계 §16 — 유저 결정: 위협·자원·지형을 따로) ──
// 무엇이 발견되는지는 여전히 시스템이 정하지 않는다. 계약과 같은 구조다 — 시스템은 '이번에 어느 종류가 나올 차례인가'까지,
// 그게 구체적으로 뭔지는 서사가 짓고 보조가 목록에 얹는다.
// 옛 판은 방향마다 자리 5개를 넷(자원·위협·지형·숨은 장소)이 나눠 써서, 위협이 하나 나오면 자원이 하나 덜 나오고 다섯을 다 쓰면
// 그 방향이 끝났다. 위협 발견은 위치 메모 한 줄뿐이라 치울 대상도 없었다. 이제 셋을 따로 센다 [유저]:
//   위협 = 치울 거리 — 방향마다 둥지 한 자리, 치우면 더 깊은 곳의 다음 것이 나온다(순환).
//   자원 = 특산품이 될 재료 — 땅에 묻힌 수가 정해져 있다(한정·영구). 탐사로 찾은 것만 특산품이 된다 — 서사로 찾은 건 자원지(sites).
//   지형 = 활용할 땅 — 땅은 무한하지 않다(한정·영구). 숨은 장소(폐허·나루터·옛 수로)는 "고쳐 쓰는 땅"이라 여기에 합쳤다.
//   [방향키, 키(exp_ 뒤 한 글자 — 게이지는 exr_·ext_·exh_ + 키), 지역명, 눈에 보이는 것, 가중치 [자원, 지형, 위협]] — 가중치가 그 방향의 정체성이다
//   (북은 험해서 위협, 서는 숲이라 자원, 남은 땅 자체가 자산이라 지형, 동은 반반).
const EXPLORE = [
  ['북 산맥', 'exp_n', '칼날 능선', '가파른 맨바위와 녹지 않는 눈. 몬스터가 내려오는 길이다.', [2, 1, 3]],
  ['서 숲', 'exp_w', '속삭이는 숲', '빛이 바닥까지 닿지 않는 원시림.', [3, 2, 1]],
  ['남 평원', 'exp_s', '잿빛 평원', '지평선까지 굳은 잿빛 껍질. 평평한 것 하나는 확실하다.', [1, 3, 1]],
  ['동 강가', 'exp_e', '강가', '흙탕이 섞여 빠르게 흐르는 물. 배를 댈 자리는 없다.', [2, 2, 1]],
];
// ── 자원 자리 — 특산품이 될 것 (방향마다 수가 정해져 있다) ──
// 예시는 강제가 아니다 (2026-08-17 유저 선택: 고정 대신 예시) — 통지가 "어디까지나 예시, 더 어울리는 게 있으면 그쪽"을 명시한다.
// 쏠림 완화: 자리마다 2개씩, 자리 간 겹침 없음 + "이미 나온 것과 겹치지 말라".
// 방향마다 넷 (2026-11-07 유저 "왜 자원이 4가 아니고 지형이랑 나눠먹게 표시돼") — 옛 판은 북 2 · 서 2 · 남 1 · 동 2라
// 지형 수와 합쳐 방향마다 네 칸쯤을 나눠 먹는 꼴이었다. 지형은 따로 센다(TER — 방향마다 셋). 셋째·넷째 자리 예시는 새로 지었다.
const RES = {
  n: ['드러난 화강암 노두(성벽 쌓을 돌), 바위산의 산양 떼(모피와 젖)',
    '한여름에도 얼음이 안 녹는 동굴(천연 얼음 곳간), 쇠 냄새 나는 붉은 흙(철광 징후)',
    '바위틈에 뿌리내린 고산 약초(해열·진통), 절벽 새 둥지의 깃털(화살깃·이불솜)',
    '켜켜이 쪼개지는 점판암(지붕돌), 눈 녹은 샘가의 이끼 군락(염료·불쏘시개)'],
  w: ['도끼날이 튕기는 은빛 나무 군락(쇠처럼 단단한 목재), 꿀벌이 든 큰 고목',
    '볕 드는 골짜기 하나가 통째로 약초밭, 송진 많은 수지 숲(횃불·방수)',
    '가을마다 굵은 열매가 떨어지는 도토리·밤 숲(가루·돼지 먹이), 버섯이 줄지어 나는 썩은 통나무 군락',
    '사슴·멧돼지가 다니는 짐승길(사냥감·가죽), 껍질을 벗기면 질긴 섬유가 나오는 덩굴(밧줄)'],
  s: ['바람에 마른 소금 껍질 평원(먹을 건 못 돼도 팔 것은 된다), 이탄층(캐서 때는 흙)',
    '재가 굳어 된 가벼운 부석층(연마석·단열재), 바람이 모아 둔 고운 잿빛 모래(유리·회반죽)',
    '재를 뚫고 자라는 질긴 억새밭(이엉·종이), 땅을 파면 나오는 하얀 석회층(회반죽·밭 거름)',
    '땅 갈라진 틈의 노란 유황(약재·불쏘시개), 재에 섞여 반짝이는 흑요석 조각(날붙이·장신구)'],
  e: ['구우면 벽돌이 되는 차진 점토층, 지붕 이엉과 바구니 감이 되는 갈대밭',
    '물고기가 회유하는 여울(어장), 강자갈 무더기(골재)',
    '강물에 쓸려 와 쌓인 사금 섞인 모래톱(체로 거른다), 물가 버드나무 숲(껍질은 해열제, 가지는 울타리)',
    '강바닥 진흙 속 민물조개(살과 진주층), 강가 바위의 숫돌감(칼 가는 돌)'],
};
// ── 지형 자리 — [쓰임, 예시] (방향마다 수가 정해져 있다) ──
// 쓰임이 '개간'이면 찾는 순간 경작 상한이 오른다 — 밭으로 일구는 건 서사의 몫이고, 상한은 "일굴 땅이 있느냐"다.
// 유저 배치 (2026-10-18): 수원지(정본) = 서쪽 숲 초입 북서쪽 — 현 서사가 찾은 자리다. 나루터 = 동 강가. 폐허 = 북쪽.
// 방향마다 셋 (2026-11-07 유저) — 옛 수(북 1 · 서 2 · 남 3 · 동 2)는 옛 다섯 자리의 지형+숨은 장소를 그대로 옮긴 것이었다.
//   배치된 자리는 순서 그대로 두고 뒤에 덧붙였다. 덧붙인 자리에 개간은 없다 — 경작 상한(최대 16)은 그대로.
//   서쪽 셋째의 예시는 옛 숨은 장소 예시(2026-08-17 find_w_3)를 살려 왔다.
const TER = {
  n: [['유적', '무너진 옛 산성 터(성벽 돌이 그대로 남은 자리), 버려진 광부 마을(갱도 입구와 빈집들)'],
    ['부지', '바람이 막힌 높은 분지(망루·요새 터), 아래가 훤히 내려다보이는 바위 턱(봉화대 자리)'],
    ['물길', '능선을 넘는 옛 고갯길(북쪽 영지로 가는 지름길), 눈 녹은 물이 몰려 떨어지는 바위 골(물레를 돌릴 낙차)']],
  w: [['수원', null], ['개간', '숲이 갈라진 볕 든 빈터, 쓰러진 고목들 아래 두껍게 쌓인 부엽토'],
    ['유적', '버려진 숯가마 터, 옛 사냥꾼의 오두막']],
  s: [['개간', '재를 걷어내면 나오는 기름진 검은 흙(이 땅은 죽은 게 아니라 덮여 있었다), 재가 얕게 덮여 먼저 갈 수 있는 띠'],
    ['부지', '큰 건물 앉힐 단단한 반석 지대, 바람을 막아 주는 낮은 언덕 자락'],
    ['유적', '재 아래 옛 전장(쓸 만한 무구, 그리고 파낸 자들이 앓는 무언가), 무너진 파수탑']],
  e: [['물길', '자갈밭에 걸러진 맑은 지류(떠 마셔도 되는 물), 걸어 건널 여울목'],
    ['유적', '무너진 옛 나루터의 말뚝 잔해, 가라앉은 짐배'],
    ['부지', '큰물에도 안 잠기는 높은 둔덕(창고·물방앗간 터), 강물이 깎아 낸 절벽 아래 바위굴(서늘한 저장고)']],
};
//   쓰임 → [무슨 일이 있었나, 덧붙일 말]
const TER_USE = {
  '개간': ['갈아서 밭으로 만들 수 있는 땅이 나왔다', ' 찾은 것만으로 영지의 경작 상한이 늘어난다 — 밭으로 일구는 것은 서사의 몫이다.'],
  '부지': ['큰 것을 앉힐 수 있는 터가 나왔다', ''],
  '물길': ['물이나 길이 되는 자리가 나왔다', ''],
  '유적': ['사람 손이 닿았던 자리가 나왔다', ' 누가 만들었고 왜 버려졌는지가 이 발견의 절반이다.'],
  '수원': ['물이 나는 자리를 찾았다', ''],
};
// ── 탐사 띠 (지도, 2026-11-15 유저) ──
// "탐사는 가까운 곳부터 먼 곳으로" — 방향마다 띠 셋(가까운 곳 · 중간 · 경계)을 두고 자리마다 어느 띠인지 정해 둔다.
// 자리 순서가 고정이라(자원 1→4 · 지형 1→3) 띠는 안쪽부터만 열린다: 중간 자리는 가까운 자리가 먼저 나와야 나온다.
// 이름은 지도 구역 이름이자 발견 기록의 꼬리표다("은빛 목재 (서 숲 초입)") — 방향 글자로 시작해 어느 쪽 것인지 기록만 봐도 안다.
const BANDS = {
  n: ['북 산기슭', '북 산허리', '북 능선 너머'],   // 지역 이름(칼날 능선)을 띠 이름에 쓰지 않는다 — 통지가 "칼날 능선에서 … 찾은 곳은 「북 산기슭」"이라 헷갈린다
  w: ['서 숲 초입', '서 깊은 숲', '서 숲 끝'],   // 세로로 긴 띠는 폭이 좁다 — 이름표가 잘리지 않게 다섯 자 안으로
  s: ['남 가도 변', '남 마른 벌판', '남 평원 끝'],
  e: ['동 강기슭', '동 강줄기', '동 강 건너'],
};
const RES_BAND = [0, 1, 1, 2];   // 자원 자리 1~4 → 띠
const TER_BAND = [0, 1, 2];      // 지형 자리 1~3 → 띠 (서쪽 첫 지형 = 정본 "숲 초입 북서쪽" 취수구 — 가까운 띠와 맞는다)
// ── 띠마다 탐사 속도 (2026-11-30 유저 "초반은 가까운 지형이니 빠르게, 멀어질수록 오래") ──
// 다음에 나올 자리의 띠가 그 종류 게이지가 차는 속도를 정한다 — 가까운 곳 3배 · 안쪽 그대로 · 끝 0.6배.
// 척후 12명 서 숲 실측(옛 → 새, 며칠째): 자원1 29→10 · 지형1 42→15 · 자원2 52→38 · 지형2 71→56 · 자원3 70→66 · 자원4 86→114 · 지형3 90→121.
// 옛 "건진 게 있는 방향은 지리를 아니까 빨라진다(+0.1씩, 다섯 번까지)"는 뺐다 — 먼 곳일수록 오래 걸린다는 것과 거꾸로 돈다.
// 진척 %는 "다음 자리까지 얼마나 왔나"라 100이 문턱인 건 그대로다(표시·발견·넘친 몫). 집중 답사·소문(pushFx)도 같은 배율을 받는다.
// 둥지는 띠가 없는 순환 자리라 배율 1.
const BAND_SPEED = [3, 1, 0.6];   // 가까운 곳 · 안쪽 · 끝
for (const k of Object.keys(RES)) {
  if (RES[k].length !== RES_BAND.length || TER[k].length !== TER_BAND.length) throw new Error(`띠 표와 자리 수가 다르다: ${k}`);
}
// 그 방향에서 다음 자원(r)·지형(t) 자리의 띠 배율 — 다 나온 뒤의 값은 몫이 0이라 안 쓰인다
const bandSpeed = (kind, k) => {
  const [cnt, bands] = kind === 'r' ? [`res_${k}`, RES_BAND] : [`ter_${k}`, TER_BAND];
  return bands.slice(0, -1).reduceRight((acc, b, i) => `(${cnt} == ${i} ? ${BAND_SPEED[b]} : ${acc})`,
    String(BAND_SPEED[bands[bands.length - 1]]));
};
const LAND_FARM_GAIN = 2;   // 개간지 하나 = 경작 상한 +2 (12 → 최대 16) [초안]
// ── 정본 발견 (로어북 다이어트, 2026-08-17) ──
// 로어북에 적혀 있던 "정답"들 — 방향마다 뭐가 사는지, 수맥이 어디 갇혀 있는지 — 을 여기로 옮겼다.
// 로어북에 적히면 모델이 0턴부터 안다: 실제 사고로, 아데레가 첫 장면에서 "마력 감응으로 느껴진다"며
// 수맥 위치를 불어 버렸다. 탐사도 고민도 없이 정답이 나오면 운영 놀이가 통째로 죽는다.
// 여기 있으면 그 자리의 발견 이벤트가 터지는 턴에만 통지로 실린다 — 그 전엔 프롬프트 어디에도 없다.
// (스키마 JSON은 모델이 못 본다. 시나리오레이터 secret과 같은 은닉 논리.)
// 지형 정본 — 서쪽 첫 지형. 북(옛 find_n_3)에서 옮겼다 [유저 2026-10-18: 현 서사가 찾은 수원지가 서쪽 숲 초입 북서쪽].
//   서사가 먼저 찾아 쓰고 있을 수 있다(현 세이브가 그렇다) — 그때는 같은 것을 두 번 발견하지 않게 "그 위쪽의 본줄기"로 받는다.
const TER_CANON = {
  w: ['숲 초입 북서쪽, 산맥에서 내려온 지하수가 암반 아래 갇힌 자리 — 무너진 옛 수로의 취수구다. 옛 사람들은 여기서 마을까지 물을 끌었다. '
    + '손이 모자라 버려졌을 뿐이다. 바위를 깨고 수로를 다시 잇는 큰 공사감이지만, 뚫으면 물 문제가 뿌리부터 풀린다. '
    + '이미 서사에서 이 취수구를 찾아 쓰고 있다면, 이번에 척후가 찾은 것은 그 위쪽에서 갈라져 나오는 수맥의 본줄기다 — 더 깊고 물이 많다. '
    + '같은 것을 두 번 발견하지 마라.'],
};
// 둥지 정본 — 방향마다 처음 나오는 것(북은 둘째까지). 그 뒤는 "이 방향에 사는 것" 가운데 서사가 정한다.
const LAIR_CANON = {
  n: ['고블린 부족들이다 — 능선 곳곳에 퍼져 살고, 수가 많다. 밤에 내려오는 길목이 이제 지도에 잡혔다.',
    '하피들이다 — 상승기류를 타고 봉우리 사이를 돈다. 높은 둥지 자리가 잡혔다.'],
  w: ['거대 거미들이다 — 그리고 숲 안쪽에는 식물이라고만 하기 어려운 것들이 자란다.'],
  s: ['오크 습격대다 — 여기 사는 것이 아니라 남쪽 저편에서 온다. 이 평원이 그들의 내습로다.'],
  e: ['리자드맨이다 — 갈대밭에 살고, 제 영역을 넘는 것을 가만히 지켜보고 있다.'],
};
const LAIR_KIN = { n: '고블린·하피·산짐승', w: '거대 거미·숲의 짐승·이상한 식물', s: '오크 습격대·떠도는 짐승', e: '리자드맨·물가의 짐승' };
const LAIR_MAX = 10;
// 랜덤 사건이 겹치지 않게 하는 공통 조건 — 이미 곤경 중이면 새 곤경은 안 온다.
const QUIET = 'disaster == "" and route == "없음"';

// ── 난이도 ──
// 프리셋은 변수 초기값만 바꾼다. 사건 게이지 속도 같은 스키마 상수는 못 건드린다.
// 그래서 "나쁜 일이 얼마나 자주 오나"를 변수 하나(hardship)로 옮긴다.
//
// ⚠ 사건을 켜고 끄는 게 아니라 **문턱을 민다.** 노말에서도 역병은 온다 — 정말 앓아누웠을 때만 올 뿐이다.
//   켜고 끄면 노말은 300턴을 굴려도 그 사건을 한 번도 못 보고, 그건 쉬운 게 아니라 판이 좁은 것이다.
//
//   thr('health', '<=', 20, 60)  →  health <= 20 + hardship * 0.4
//     시련 0에서 20, 시련 100에서 60. 노말(35)은 34, 하드(85)는 54 —
//     같은 사건이 하드에선 세 배 넓은 창으로 들어온다.
const thr = (v, op, at0, at100) => {
  const k = +((at100 - at0) / 100).toFixed(4);
  return `${v} ${op} ${at0} ${k < 0 ? '-' : '+'} hardship * ${Math.abs(k)}`;
};

// ── 이번 정산에서 재고가 빈 날 수 (2026-09-27, 도약 캡 철폐의 짝) ──
// 재고 x, 하루 증감 s, 흐른 날 span. s < 0이면 k일째 끝에 x + s·k <= 0이 되는 날부터 끝까지가 빈 날이다 —
//   첫 빈 날 = ceil(x / -s) (x가 0이면 첫날부터), 그래서 span - ceil(x / -s) + 1 을 [0, span]으로 자른다.
// s >= 0이면 재고가 안 준다 — x도 0이고 s도 0일 때만 내내 빈다 (옛 식 "깎은 뒤 0인가"와 같은 판정).
// span이 1이면 "x + s <= 0"과 정확히 같다 → 하루씩 가는 평소 턴은 옛 식과 값이 한 끗도 안 다르다.
const lackDays = (x, s) => `${s} >= 0 ? (${x} <= 0 and ${s} == 0 ? span : 0)`
  + ` : clamp(span - ceil(${x} / (0 - ${s})) + 1, 0, span)`;

// 한정 자리 총수 (자원 7 + 지형 8) — 영토 파악 %의 분모. 둥지는 순환이라 안 센다
const FINITE_TOTAL = EXPLORE.reduce((a, [, v]) => a + RES[v.slice(4)].length + TER[v.slice(4)].length, 0);
// ── 종류별 게이지 (2026-11-07, 유저 결정 "비율로 나눠 쌓기") ──
// §16은 자리 수만 따로 셌고 진척 게이지는 방향마다 하나였다 — 100%가 되면 자원·지형·둥지 중 하나를 가중치로 뽑아서,
// 지형이 하나 나오면 자원 하나 몫의 진척이 그리로 갔다(유저 "자원이랑 지형이 여전히 같이 할당량을 분배받고 있다").
// 이제 게이지가 종류마다 따로다 — exr_* 자원 · ext_* 지형 · exh_* 둥지. 척후 진척은 그 방향 가중치 비율로 갈려 셋에 동시에 쌓인다
// (서 숲 3:2:1이면 하루 7% → 3.5 · 2.3 · 1.2). 다 나온 종류와 둥지가 살아 있는 동안의 둥지 몫은 비율에서 빠져 남은 쪽으로 간다 —
// 전체 발견 속도는 옛 판과 같다. 게이지는 float: int면 쪼갠 몫이 매번 반올림돼 척후가 적을 때 1.2%가 0이나 1로 뭉개진다.
//   게이지는 100을 넘어도 그대로 쌓인다(천장 GAUGE_MAX — "한 달 뒤" 330%면 발견 셋). 발견 하나가 100을 꺼낸다.
//   그 턴에 무엇이 나왔는지는 방향마다 칸 하나(xfind_*)에 적는다 — 칸이 하나라 한 방향에서 한 턴에 하나만 나온다
//   (자원 → 지형 → 둥지 순. 밀린 것은 100 이상으로 기다렸다 다음 턴에). 부호: 110 + 자원 자리 · 120 + 지형 자리 · 130 둥지 · 140 막힘.
const GAUGE_MAX = 1000;
const KIND_GAUGE = { r: 'exr', t: 'ext', h: 'exh' };
// 그 종류가 지금 진척을 받는 몫의 무게 — 자원·지형은 남은 자리가 있을 때, 둥지는 살아 있는 둥지가 없을 때
const kindW = (k, [wr, wt, wh]) => ({
  r: `(res_${k} < ${RES[k].length} ? ${wr} : 0)`,
  t: `(ter_${k} < ${TER[k].length} ? ${wt} : 0)`,
  h: `(lair_on_${k} ? 0 : ${wh})`,
});
// 그 방향에서 그 종류가 받는 몫(0~1). 셋 다 0이면(자원·지형이 다 나왔는데 둥지가 살아 있다) 둥지 게이지가 통째로 받는다 —
//   그때의 둥지 게이지는 찾을 것을 재는 게 아니라 "막힘"을 잰다. 100에 닿으면 막힘 통지(140).
const shareExpr = (k, w, kind) => {
  const W = kindW(k, w), TOT = `(${W.r} + ${W.t} + ${W.h})`;
  return kind === 'h' ? `(${TOT} == 0 ? 1 : ${W.h} / ${TOT})` : `(${TOT} == 0 ? 0 : ${W[kind]} / ${TOT})`;
};
const pctTxt = (g) => `(${g} >= 100 ? "정리 중" : floor(${g}) + "%")`;
// 방향 하나의 현황 — 자원·지형을 얼마나 건졌고 각각 얼마나 훑었는지, 둥지가 살아 있는지.
// 무엇을 찾았는지(이름)는 특산품·개척지 목록에 있다 — 여러 개라 한 칸에 안 들어간다.
const foundExpr = (k) => {
  const liveR = `res_${k} < ${RES[k].length}`, liveT = `ter_${k} < ${TER[k].length}`;
  return `"자원 " + res_${k} + "/${RES[k].length}" + (${liveR} and exr_${k} > 0 ? " (" + ${pctTxt(`exr_${k}`)} + ")" : "")`
    + ` + " · 지형 " + ter_${k} + "/${TER[k].length}" + (${liveT} and ext_${k} > 0 ? " (" + ${pctTxt(`ext_${k}`)} + ")" : "")`
    + ` + (lair_on_${k} ? " · 둥지 " + (lairname_${k} != "" ? lairname_${k} : "이름 없음") + "(세력 " + lair_${k} + ")"`
    + ` + (${liveR} or ${liveT} ? "" : " — 길을 막고 있다")`
    + ` : (exh_${k} > 0 ? " · 둥지 찾는 중 " + ${pctTxt(`exh_${k}`)} : ""))`;
};
// 지금 훑는 방향의 게이지만 — "자원 35% · 지형 12% · 둥지 8%". 다 나온 종류·살아 있는 둥지는 뺀다(구분자는 앞에 뭐가 있을 때만, 식에 trim이 없다)
const scoutTxt = (k) => {
  const liveR = `res_${k} < ${RES[k].length}`, liveT = `ter_${k} < ${TER[k].length}`, liveH = `not lair_on_${k}`;
  return `(${liveR} ? "자원 " + ${pctTxt(`exr_${k}`)} : "")`
    + ` + (${liveT} ? (${liveR} ? " · " : "") + "지형 " + ${pctTxt(`ext_${k}`)} : "")`
    + ` + (${liveH} ? (${liveR} or ${liveT} ? " · " : "") + "둥지 " + ${pctTxt(`exh_${k}`)} : "")`
    + ` + (${liveR} or ${liveT} or ${liveH} ? "" : "둥지가 길을 막음")`;
};
// 판정·소문이 지금 훑는 방향을 n만큼 민다 — 종류별 몫(xs_*)대로 갈라서, 자원·지형은 다음 자리의 띠 배율까지. 100을 넘친 몫도 게이지에 그대로 남는다.
const kindSpeed = (kind, k) => (kind === 'h' ? '' : ` * ${bandSpeed(kind, k)}`);
const pushFx = (n) => EXPLORE.flatMap(([d, v2]) => {
  const k = v2.slice(4), on = `explore_dir == ${JSON.stringify(d)}`;
  return Object.entries(KIND_GAUGE).map(([kind, g]) =>
    ({ set: `${g}_${k}`, expr: `${on} ? min(${GAUGE_MAX}, ${g}_${k} + ${n} * xs_${kind}${kindSpeed(kind, k)}) : ${g}_${k}` }));
});
// 찾은 지형 중 개간지 수 — 자리 순서가 고정이라 "몇 개 찾았나"로 어느 쓰임까지 나왔는지 안다
const landFarmExpr = EXPLORE.flatMap(([, v]) => {
  const k = v.slice(4);
  return TER[k].map(([use], i) => (use === '개간' ? `(ter_${k} > ${i} ? 1 : 0)` : null)).filter(Boolean);
}).join(' + ') || '0';
// 현상금·출정이 가장 센 둥지를 dmg만큼 깎는 효과 — 대상을 먼저 굳힌다(hunt_target). 효과는 차례로 적용되므로
//   lair_top을 그때그때 읽으면 첫 방향을 깎는 순간 "가장 센 것"이 바뀌어 둘을 깎는다.
const huntFx = (dmg) => [{ set: 'hunt_target', expr: 'lair_top' },
  ...EXPLORE.map(([, v]) => {
    const k = v.slice(4);
    return { set: `lair_${k}`, expr: `hunt_target == "${k}" ? max(0, lair_${k} - ${dmg}) : lair_${k}` };
  })];

// ── 연중행사 ──
// 판타지니 모든 달을 30일로 통일했다. 12달 × 30일 = 360일.
// 축일은 "며칠"보다 "이번 달에 뭐가 있나"가 중요하다 — 행사는 준비 기간이 서사를 만든다.
// [달, 일, 이름, 그날이 어떤 날인지]
// ── 이웃 영지 ──
// 로어북 [Heartland Geo-Matrix]에서 "변하는 것"만 떼어 왔다.
// 거리·이름·지형은 안 변하니 로어북이 계속 든다. 여기 있는 건 하나뿐 — 저쪽이 베리디아를 어떻게 보는가.
// 로어북은 그걸 'At the start, Neighboring Lords view Veridia as Non-existent'라고 적어 놨는데,
// 그 한 줄은 첫 턴이 지나는 순간부터 거짓말이 된다. 안 변하는 문서에 변하는 걸 적어 놨으니까.
// 거리는 파생 문자열에 박아 넣는다 — 매 턴 이름 옆에 붙어 나가니 AI가 '4일 거리'를 흘릴 수가 없다.
//   [변수, 방위, 이름, 거리, 초기값]
const NEIGH = [
  ['rel_n',   '북',   '모르웬 백작',   '5일',     0],
  ['rel_e',   '동',   '리아나 백작',   '강 4일·길 7일', 0],   // 로어북에 두 경로가 적혀 있다 — 한쪽만 실으면 어긋난다
  ['rel_s',   '남',   '발레리우스 백작', '3일',    0],
  ['rel_w',   '서',   '실바나 후작',   '6일',     0],
  ['rel_cap', '왕도', '알라릭 여왕',   '14일',   10],   // 세무서와 메이드 학원만, 그것도 서류상
];
const REL_STEPS = [[85, '동맹'], [65, '우호'], [45, '거래 상대'], [25, '관망'], [10, '이름만 앎'], [0, '미인지']];
// 광휘회(§14-3)의 시선은 이웃과 같은 눈금에 다른 말 — 교단은 거래 상대가 아니라 "빛 아래 두는가"를 본다.
// 10 = 장부에만: 왕국의 모든 영지는 대성당 장부에 있다(국교). 모르는 게 아니라 볼 이유가 없는 것.
const CH_STEPS = [[85, '축복'], [65, '신임'], [45, '인정'], [25, '지켜봄'], [10, '장부에만'], [0, '모름']];

// ── 인물 호감도 ──
// rel_*(영지)와 다른 축이다. 모르웬의 병사들이 베리디아를 인정해도 모르웬 본인은 남작을 싫어할 수 있다.
//   rel_*  그 영지가 이 땅을 어떻게 보는가 — 공적·행정적
//   b_*    그 사람이 남작을 어떻게 보는가 — 사적
// 배역이 로어북에 통째로 고정되어 있으니 목록이 아니라 변수로 둔다.
// 목록 항목의 숫자는 자주 변하는 값에 안 맞는다 — 바꾸려면 문자열을 글자까지 맞춰 지웠다 다시 넣어야 하니까.
// 0 = 아직 아무 사이도 아님. 음수 = 척졌음. 0인 사람은 프롬프트에도 상태창에도 안 뜬다.
//   [변수 꼬리, 이름, 초기값]
// 두 부류가 섞여 있고 성격이 전혀 다르다.
//   왕족·귀족 — 만나는 상대. 우호로 갈지 적대로 갈지는 플레이가 정한다. 등급 없음.
//   메이드·수녀 — 고용하는 풀. 전원 아카데미/대성당에 있고, 명성과 금화를 치러야 온다.
//     그래서 이쪽은 등급이 곧 값이자 문턱이다 (아래 TIER).
//   [변수 꼬리, 이름, 초기 호감, 등급]
const CAST = {
  '왕가와 동행': [
    ['adere', '아데레', 40, null], ['alaric', '알라릭 여왕', 0, null], ['cassandra', '카산드라', 0, null],
    ['orelia', '오렐리아', 0, null], ['liliana', '릴리아나', 0, null],
  ],
  '귀족': [
    ['eleonora', '엘레오노라', 0, null], ['silvana', '실바나', 0, null], ['valerius', '발레리우스', 0, null],
    ['liana', '리아나', 0, null], ['morwen', '모르웬', 0, null],
  ],
  // 신참 광휘회원은 원래 베리디아 같은 오지에 배정되어 신심을 증명한다 — 스텔라가 현실적인 첫 손이다.
  // 베아트릭스는 주교라 고용 대상이 아니다 — 등급을 안 주면 몸값 체계 밖에 선다.
  // 그래도 호감도는 있다. 지역 최고 권위자이자 왕가 정치 고문이라 만나는 상대이긴 하니까.
  '광휘회': [
    ['stella', '스텔라', 0, 'J'], ['celestia', '셀레스티아', 0, 'I'],
    ['lapis', '라피스', 0, 'S'], ['beatrix', '베아트릭스', 0, null],
  ],
  '메이드군단': [
    ['philia', '필리아', 0, 'J'], ['serie', '세리에', 0, 'J'],
    ['livia', '리비아', 0, 'I'], ['fiora', '피오라', 0, 'I'], ['meryl', '메릴', 0, 'I'],
    ['clarice', '클라리스', 0, 'S'], ['cassia', '카시아', 0, 'S'], ['lulu', '룰루', 0, 'S'], ['lara', '라라', 0, 'S'],
    ['yustina', '유스티나', 0, 'E'], ['algeria', '알제리아', 0, 'E'], ['lirica', '리리카', 0, 'E'],
  ],
};
// [등급키, 표시, 기본 몸값, 명성 문턱, 일 봉급]
// 명성이 문턱이고 금화가 값이다 — 로어북의 "depends on Reputation and the amount of Gold offered" 그대로.
//
// ⚠ 몸값은 문턱일 뿐이고 진짜 비용은 봉급이다. 유지비가 없으면 한 번 부자가 된 순간
//   열여섯을 전부 불러 놓고 게임이 닫힌다. 봉급이 있어야 "정예 하나(30) vs 중급 셋(24)"이 판단이 된다.
//   정예 하나가 한 해 10,800 — 몸값 8,000보다 무겁다. 그게 맞다.
const TIER = [
  ['J', '초급', 400, 0, 4], ['I', '중급', 1200, 25, 8],
  ['S', '상급', 3000, 50, 15], ['E', '정예', 8000, 75, 30],
];
const CAST_ALL = Object.values(CAST).flat();
// 고용할 수 있는 자매 셋 (주교는 빼고) — 머무는 자매 수(sis_n)와 교단의 등급 문턱(sis_open)이 이 이름으로 corps를 센다
const SISTERS = CAST['광휘회'].filter(([, , , rank]) => rank).map(([, name]) => name);
const RANKNAME = Object.fromEntries(TIER.map(([k, label]) => [k, label]));

// ── 직무 배치 (리메이크 P3, docs/design-베리디아-리메이크.md §4-1) ──
// 고용한 군단·수녀를 직무 자리에 앉힌다 (게임 패널 배치 탭). 능력 프로필은 변수가 아니라
// 이 표다 — 안 변하는 것은 변수 자리가 아니다. 변하는 것은 "누가 어디 앉았나"(duty_* enum)뿐.
//   [키, 라벨, 효과 한 줄(패널 설명용)]
const DUTY = [
  ['home', '가사', '사기 회복 + 식량 소비 절감'],
  ['guard', '호위', '경비 인력 가산 (내부 불안 압력 완화)'],
  ['admin', '행정', '내부 불안 회복'],
  ['care', '의무', '보건 회복'],
  ['scout', '탐사', '척후 인력 가산 (탐사·채집 가속)'],
  ['build', '건설', '건설 인력 가산'],
];
// 특기 [주, 부] — 카드 로어북의 Core Ability 실측 (유저 검수 완료, 2026-08-15).
// 주특기 100% / 부특기 50% / 무특기 25% (유스티나만 만능 50%) — 완만하게: 개방 원칙의
// "정답 배치 금지". 호감도나 서사 사정으로 딴 자리에 앉혀도 손해가 아프지 않아야 한다.
const SPEC = {
  yustina: ['guard', 'home'], algeria: ['guard', 'build'], lirica: ['scout', 'guard'],
  clarice: ['home', 'build'], cassia: ['admin', null], lulu: ['guard', 'build'], lara: ['home', 'guard'],
  livia: ['scout', 'guard'], fiora: ['build', 'home'], meryl: ['home', 'care'],
  philia: ['home', null], serie: ['scout', 'home'],
  lapis: ['care', null], celestia: ['care', 'home'], stella: ['care', null],
};
const TIER_POWER = { J: 1, I: 2, S: 3, E: 4 };
const HIRE = CAST_ALL.filter(([, , , rank]) => rank);   // 고용 대상 15명 (등급 있는 이들)
// 아데레 — 포로 왕족 시종 (유저 확정, 2026-08-16). 고용 조건 없음: 시작할 때 동행 여부만
// 고른다. corps 밖(몸값·봉급 0)이라 배치 축을 뒤집는다 — "사람을 자리에" 대신
// **"직임을 아데레에게"**(adere_duty). 책사(행정 주) + 시종(가사 부), S급 상당.
// ally가 아데레가 아니면(동행 없이 시작한 판) 효과 0 + 패널 탭도 숨는다.
const ADERE_POWER = (label) => label === '행정' ? 3 : label === '가사' ? 1.5 : 0.75;
const dutyPower = (tail, rank, duty) => {
  const [main, sub] = SPEC[tail] || [];
  const mult = main === duty ? 1 : sub === duty ? 0.5 : (tail === 'yustina' ? 0.5 : 0.25);
  return TIER_POWER[rank] * mult;
};
// 만난 사람만 이어 붙인다 — 스물여섯을 매 턴 다 내보내면 프롬프트가 인물표가 된다.
// 고용 대상은 이름 옆에 등급을 붙인다 — 값이 얼마인지 바로 읽히게.
const bondLine = (rows) => rows.map(([id, name, , rank]) =>
  `(b_${id} != 0 ? ${JSON.stringify(name + (rank ? `(${RANKNAME[rank]}) ` : ' '))} + b_${id} + " " : "")`).join(' + ');
// 명성이 낮으면 더 부른다. 명성 0에 1.3배, 50에 정가, 100에 0.7배.
// hire_mult는 난이도 손잡이다 — 나중에 프리셋에서 이 하나만 올리면 몸값도 봉급도 같이 오른다.
// 상수로 박아 두면 프리셋이 못 건드린다(프리셋은 변수 초기값만 바꾼다). 그래서 변수로 둔다.
const hireCost = (base) => `round(${base} * hire_mult * 0.01 * (1.3 - fame * 0.006))`;
const hireWage = (w) => `round(${w} * hire_mult * 0.01)`;

// ── 서신 상대 (§14-2) ── 영지 밖의 이름 있는 사람들: 왕가 넷 + 귀족 다섯 + 주교. 메이드·수녀는 고용 풀이라 뺀다(오면 곁에 있다).
// 여왕은 CAST 표기("알라릭 여왕")를 그대로 — 어댑터가 이름의 한 낱말(알라릭·여왕)로도 로어북 문항을 찾는다 (v1.13.2).
const PEN = [...CAST['왕가와 동행'].slice(1), ...CAST['귀족'], ['beatrix', '베아트릭스']].map(([, name]) => name);

// ── 청원인 무리 (§14-2) ── 청원함의 등급 = 누가 청하나. 사례 밴드가 무리마다 다르다 — 영지민에게 금화를 바라는 영주는 없다.
//   [무리, 사례 최소, 최대, 언제 청하나(보조 게시 지침)]
const PET_CIRCLES = [
  ['영지민', 0, 30, '언제나 — 우물·다리·밭 경계 다툼·혼례·장례·아픈 식구·겨울 땔감. 사례는 대개 달걀 한 바구니, 아니면 마음이다'],
  ['유랑민', 0, 20, '관문 앞에 사람이 기다릴 때만(drifters) — 들여 달라, 일자리, 빵, 흩어진 식구 찾기, 병든 아이'],
  ['상단', 60, 500, '거래가 텄거나 이름이 났을 때 — 곡물·목재를 사겠다, 짐수레 호위(도적이 많을수록), 장터 자리, 창고 빌리기'],
  ['길드', 40, 300, '모험가 길드 연락소가 들어와 있을 때만 — 현상금 반씩 대기, 다친 모험가 치료, 사냥터 출입, 소란 뒷수습'],
  ['광휘회', 0, 200, '교단이 지켜볼 때(rel_ch 25↑)나 예배당·자매·역병과 얽혔을 때 — 예배당 손보기, 순례자 재워 주기, 구호 곡식, 십일조, 이단 소문 조사'],
  ['이웃 영지', 100, 800, '그 영지가 이쪽을 "관망" 이상으로 알 때만(rel_* 25↑) — 이웃은 저마다 세는 것을 청한다'],
  ['왕도', 0, 400, '왕도가 이쪽을 볼 때만(rel_cap 35↑) — 호구 조사, 징발 명단, 감찰관 접대, 세납 앞당기기, 왕녀 쪽 부탁'],
];

// ── 혼담 (§14-4) ── 정조역전 [원본]: 여자가 원하는 남자를 "차지"하고 책임진다 — 남자에게 가장 큰 영예는 강한 여자에게 선택받아
// 보호받는 것. 그래서 혼담은 남작이 청하는 게 아니라 가문(대개 그 집의 여자 본인)이 **차지하러 오는 것**이다. 번영할수록 온다.
// 여왕은 없다 — "외교 혼담은 책상에서 밀어낸다" [원본 여왕]. 실바나는 가문의 뜻으로는 안 온다 — "누구와 혼인해야 하는지 정해 주는 것"을
// 싫어한다 [원본 실바나]: 개인 호감으로만. 왕녀 셋은 계승 판세와 맞물린다 — 받아들이면 지지가 공개로 굳는다.
//   { k: enum 값(= 사람 이름), label: 화면 이름, bond: 호감 변수, rel: 영지 인식 변수(없으면 null), gate: 청혼 조건,
//     pw: 왕녀면 세력 변수, gift: 혼례 예물 효과, giftList: 목록 예물, gift_txt: 예물 한 줄, ask: 청혼 통지,
//     omen: 청혼이 다음 차례로 정해졌을 때 주변에 비치는 징조 (§14-7 — 누가 무엇 하러 오는지는 말하지 않는다) }
const SUITORS = [
  { k: '모르웬', label: '모르웬 백작', bond: 'b_morwen', rel: 'rel_n', gate: '(rel_n >= 35 or b_morwen >= 25)',
    gift: [{ set: 'army', expr: 'army + 20' }, { set: 'threat', expr: 'clamp(threat - 10, 0, 100)' }], gift_txt: '북부 병사 스물과 몬스터 전선의 칼',
    omen: '북쪽에서 온 병사 몇이 주막에서 남작의 나이와 성품을 묻고 갔다고 한다.',
    ask: '[혼담 — 북에서] 모르웬 백작 쪽에서 사람이 왔다. 정치에 서툰 사람답게 돌려 말하지 않는다 — 모르웬 가문이 이 땅의 남작을 차지하고 '
      + '책임지겠다는 것. 백작 본인이 나섰는지 가문의 누구를 내세웠는지는 이번 장면에서 정하라.' },
  { k: '리아나', label: '리아나 백작', bond: 'b_liana', rel: 'rel_e', gate: '(rel_e >= 35 or b_liana >= 25)',
    gift: [], giftList: ['리아나 가문 뱃길 +12'], gift_txt: '강 아래 뱃길 — 하루 +12',
    omen: '동쪽 뱃사람들이 요즘 남작 이야기를 자주 한다 — 누가 물어보라고 시킨 것처럼.',
    ask: '[혼담 — 동에서] 리아나 백작의 혼담이 왔다. 계산이 붙어 있다는 걸 숨기지 않는다 — 무너진 부두, 쌓인 빚, 그걸 일으킬 사람과 땅. '
      + '그래도 청은 청이고, 이 세계에서 여자가 남자를 차지하겠다는 건 책임지겠다는 말이다. 누가 나섰는지는 이번 장면에서 정하라.' },
  { k: '발레리우스', label: '발레리우스 백작', bond: 'b_valerius', rel: 'rel_s', gate: '(rel_s >= 35 or b_valerius >= 25)',
    gift: [{ set: 'food', expr: 'food + 2000' }], giftList: ['발레리우스 가문 곡물 거래 +8'], gift_txt: '곡물 2000과 곡물 거래 하루 +8',
    omen: '남쪽 곡물상이 곳간 크기와 올해 수확을 유난히 꼼꼼히 묻고 갔다.',
    ask: '[혼담 — 남에서] 발레리우스 가문이 혼담을 보냈다. 효율을 보는 집이다 — 이 땅의 수확, 그리고 그걸 거둔 남자. '
      + '혼인이 흡수의 다른 이름일 수 있다는 걸 모두 안다. 백작 본인인지 가문의 누구인지는 이번 장면에서 정하라.' },
  { k: '실바나', label: '실바나 후작', bond: 'b_silvana', rel: 'rel_w', gate: 'b_silvana >= 30',
    gift: [{ set: 'fame', expr: 'clamp(fame + 3, 0, 100)' }], giftList: ['실바나 가문 숲 물산 +10'], gift_txt: '서쪽 숲의 물산 하루 +10',
    omen: '서쪽 숲 쪽에서 매 한 마리가 며칠째 성채 위를 돈다.',
    ask: '[혼담 — 서에서] 가문이 아니라 실바나 본인이다. 정해 주는 혼인을 누구보다 싫어하던 그녀가 제 뜻으로 — 묶이는 걸 제일 싫어하는 '
      + '사람이 먼저 이 남자를 차지하겠다고 한다. 바람 같은 청혼이다.' },
  { k: '엘레오노라', label: '엘레오노라 공작', bond: 'b_eleonora', rel: null, gate: 'my_weight >= 25 and (rel_cap >= 30 or b_eleonora >= 25)',
    gift: [{ set: 'gold', expr: 'gold + 3000' }, { set: 'unrest', expr: 'clamp(unrest - 15, 0, 100)' }], gift_txt: '금화 3000과 중앙 공작가의 질서',
    omen: '공작가 문장을 단 기수 둘이 가도에서 성채를 한참 올려다보고 갔다.',
    ask: '[혼담 — 중앙 공작가] 엘레오노라 공작은 묻지 않는다 — 청이라기보다 통보에 가깝다. "남자를 데려가는 건 협상이 아니라 차지하는 것." '
      + '공작가가 이 땅을 발밑에 두겠다는 뜻이기도 하다.' },
  ...[['카산드라', 'b_cassandra', 'pw_cass', '제1왕녀 카산드라의 사람이 은밀히 왔다 — 판 위의 모든 말을 확인해야 직성이 풀리는 그녀가 이 땅의 남작을 제 판에 올리려 한다.',
      '왕도에서 온 서기 하나가 남작의 이력을 적어 갔다는 말이 돈다.'],
    ['오렐리아', 'b_orelia', 'pw_orel', '제2왕녀 오렐리아가 다정한 편지로 청혼했다 — 고아원의 성녀. 그 얼굴 뒤를 아는 사람은 드물다.',
      '고아원 수녀들이 남작을 위해 기도했다는 소식이 닿았다 — 누가 청했는지는 모른다.'],
    ['릴리아나', 'b_liliana', 'pw_lili', '제3왕녀 릴리아나가 — 규칙을 싫어하는 그녀답게 — 느닷없이 청혼했다. 장난인지 진심인지는 장면이 정한다.',
      '왕도 사교계에서 남작 이름으로 내기가 걸렸다는 소문이 돈다.'],
  ].map(([k, bond, pw, line, omen]) => ({
    k, label: `${k} 왕녀`, bond, rel: 'rel_cap', pw, omen,
    gate: `rel_cap >= 35 and my_weight >= 30 and (stance == "${k}" or ${bond} >= 25 or (stance == "중립" and frontrunner == "${k}"))`,
    gift: [{ set: 'gold', expr: 'gold + 2000' }, { set: pw, expr: `clamp(${pw} + 8, 5, 100)` }], gift_txt: `금화 2000과 궁정의 자리 (${k} 세력 +8)`,
    ask: `[혼담 — 왕도에서] ${line} 받아들이면 계승 다툼에서 더는 숨을 수 없다 — 왕녀의 배필은 곧 그 왕녀의 편이다.`,
  })),
];
const SUIT_KEYS = SUITORS.map((s) => s.k);
const suitId = (s) => s.bond.slice(2);   // 이벤트 id 꼬리 — b_morwen → morwen
// 받아들임 = 혼약. 그 가문의 인식 +10 · 그 사람의 호감 +12 · 예순 날 뒤 혼례. 왕녀면 지지가 그 왕녀로 굳고 전부 드러난다(혼약은 못 숨긴다).
const acceptFx = (s) => [
  ...(s.rel ? [{ set: s.rel, expr: `clamp(${s.rel} + 10, 0, 100)` }] : []),
  { set: s.bond, expr: `clamp(${s.bond} + 12, -50, 100)` },
  ...(s.pw ? [{ set: 'stance', expr: JSON.stringify(s.k) }, { set: 'exposed', expr: '100' }] : []),
  { set: 'spouse', expr: JSON.stringify(s.k) }, { set: 'wed_at', expr: 'day + 60' },
];
// 물림 = 원한. 엘레오노라는 더 — 그녀에겐 물음이 아니었다
const refuseFx = (s, rel, bond) => [
  ...(s.rel ? [{ set: s.rel, expr: `clamp(${s.rel} - ${rel}, 0, 100)` }] : []),
  { set: s.bond, expr: `clamp(${s.bond} - ${s.k === '엘레오노라' ? bond + 4 : bond}, -50, 100)` },
];
// 누가 청했는지가 변수(suit·spouse)에 있을 때 — 같은 효과를 청혼인마다 갈래로 (답을 들으러 온 턴·혼약 파기)
const byWho = (who, varId, per) => {
  const arms = SUITORS.map((s) => [s.k, per(s)]).filter(([, e]) => e != null);
  return { set: varId, expr: arms.reduceRight((acc, [k, e]) => `${who} == ${JSON.stringify(k)} ? ${e} : (${acc})`, varId) };
};
const RELS = [...new Set(SUITORS.map((s) => s.rel).filter(Boolean))];
const fxByWho = (who, fx) => [
  ...RELS.map((rv) => byWho(who, rv, (s) => { const e = fx(s).find((f) => f.set === rv); return e ? e.expr : null; })),
  ...SUITORS.map((s) => byWho(who, s.bond, (x) => (x === s ? fx(s).find((f) => f.set === s.bond).expr : null))),
];

const FEST = [
  [1, 15, '한밤절', '한 해에서 밤이 가장 긴 무렵. 불을 끄지 않고 새운다. 이 밤에 화로가 꺼진 집은 한 해 내내 입에 오른다.'],
  [2, 5, '잿날', '겨울에 죽은 이를 태워 보내는 날. 언 땅에 묻지 못한 시신이 이날 한꺼번에 화장된다.'],
  [3, 10, '파종절', '첫 씨앗을 뿌리는 날. 영주가 첫 고랑을 파는 것이 관례다. 남작이 흙을 만지는 걸 사람들이 지켜본다.'],
  [4, 22, '강신제', '봄비를 부르는 날. 강물을 떠다 밭에 뿌린다. 비가 오면 길조, 안 오면 흉흉한 말이 돈다.'],
  [5, 15, '초록절', '겨우내 굶은 뒤 처음 푸른 것을 먹는 날. 나물 한 줌이라도 온 마을이 나눈다.'],
  [6, 8, '성 알드릭 축일', '변경을 지키다 죽은 기사 성인의 날. 무기를 손질하고 젊은 사내들이 겨룬다.'],
  [7, 20, '화톳날', '낮이 가장 긴 날. 밤새 언덕마다 불을 피운다. 불이 크면 그 영지가 산다는 말이 있다.'],
  [8, 12, '기우절', '가뭄이 드는 달, 비를 비는 날. 이날까지 비가 없으면 가을을 포기하는 이야기가 나온다.'],
  [9, 25, '수확제', '한 해 가장 큰 축일. 사흘간 일을 멈춘다. 곳간이 비어 있어도 사람들은 잔치를 기대한다.'],
  [10, 10, '세납일', '백작령에 세를 바치는 날. 축일이 아니라 두려운 날이다. 못 내면 문책이 오고, 그것이 다음 겨울을 정한다.'],
  [11, 1, '위령절', '죽은 자를 기리는 밤. 전쟁에서 죽은 이가 많은 땅이라 이 밤은 유난히 길다.'],
  [12, 28, '긴밤제', '한 해의 끝. 남은 것을 헤아리고 겨울을 셈한다. 이날 곳간을 열어 보이는 것이 관례다.'],
];
// 달을 넣으면 그 달 축일의 [일자 / 이름 / 설명]을 돌려주는 조회식.
const festAt = (monthExpr, col) => FEST.slice(0, -1).reduceRight(
  (acc, f) => `${monthExpr} == ${f[0]} ? ${JSON.stringify(f[col])} : (${acc})`,
  JSON.stringify(FEST[FEST.length - 1][col]));

// ── 생일 (2026-10-17) ──
// 카드·로어북 어디에도 생일이 없어 새로 정했다. 날짜는 안 변하는 설정이라 표에 두고,
// 알릴지는 변하는 것(고용·호감·동행)이 정한다 — 모르는 귀족 생일까지 매번 떠들면 소음이다.
// 날짜는 그 사람의 계열(원소·자리)에 맞췄다. 축일 날과 안 겹치고, 생일끼리 6일 이상 떨어져
// 사흘 전 예고가 서로 안 겹친다 (생일 검증이 지킨다). 룰루·라라는 쌍둥이라 한 날 한 줄.
//   [호감 꼬리(b_*) 목록, 표시 이름, 달, 일]
const BDAY = [
  [['lulu', 'lara'], '룰루·라라', 1, 8],     // 쌍둥이 — 라라가 얼음 술사, 한겨울
  [['morwen'], '모르웬', 1, 27],             // 북방 방어선 사령관 — 회색 변경의 한겨울
  [['cassandra'], '카산드라', 2, 9],         // 번개·감시망의 방첩 수장 — 늦겨울
  [['yustina'], '유스티나', 2, 20],          // 수석 메이드 — 겨울의 끝
  [['livia'], '리비아', 3, 16],              // 바람 궁수 — 봄바람
  [['stella'], '스텔라', 3, 24],             // 갓 서품된 막내 수녀 — 시작 동행(희망)이면 부임 3주 뒤 첫 생일
  [['fiora'], '피오라', 4, 7],               // 짐승 돌봄 — 새끼들이 나는 철
  [['meryl'], '메릴', 4, 18],                // 물 마법 — 강신제(봄비) 나흘 전
  [['orelia'], '오렐리아', 5, 19],           // 고아원 후원자 — 초록절(나누는 날) 나흘 뒤
  [['silvana'], '실바나', 5, 27],            // 바람 대마도사 — 늦봄
  [['alaric'], '알라릭 여왕', 6, 14],        // 대륙을 통일한 군주 — 성 알드릭 축일(무인의 날) 엿새 뒤
  [['philia'], '필리아', 6, 24],             // 불 마법 — 초여름
  [['beatrix'], '베아트릭스', 7, 9],         // 광휘회 주교 — 빛의 계절
  [['lapis'], '라피스', 7, 16],              // 태양 합성 — 화톳날(낮이 가장 긴 날) 나흘 전
  [['celestia'], '셀레스티아', 7, 27],       // 광휘회 — 화톳날 이레 뒤
  [['liliana'], '릴리아나', 8, 3],           // 화염술사 — 한여름
  [['lirica'], '리리카', 8, 21],             // 번개 — 늦여름 뇌우 철
  [['valerius'], '발레리우스', 9, 8],        // 수확을 세는 남부 백작 — 수확철 첫머리
  [['algeria'], '알제리아', 9, 17],          // 흙 연금 — 가을
  [['eleonora'], '엘레오노라', 10, 3],       // 대지·중력, 왕국의 곡창 — 세납일 이레 전
  [['serie'], '세리에', 10, 19],             // 흙 마법 — 가을
  [['adere'], '아데레', 11, 7],              // 망국의 공주 — 위령절(전쟁 망자의 밤) 엿새 뒤
  [['clarice'], '클라리스', 11, 22],         // 무너진 명문가 출신 — 늦가을
  [['cassia'], '카시아', 12, 9],             // 그림자·정신 술사 — 긴 밤
  [['liana'], '리아나', 12, 16],             // 물·얼음 건축, 빚진 해안 — 겨울 바다
];
// 알 만한 사이인가 — 아데레는 곁에 있을 때(동행), 고용 대상은 고용 중이거나 아는 사이, 나머지는 만난 적 있을 때(b_* ≠ 0).
const HIRE_NAME = Object.fromEntries(HIRE.map(([tail, name]) => [tail, name]));
const bdayKnown = (tails) => '(' + tails.map((tail) => (tail === 'adere' ? 'ally == "아데레"'
  : HIRE_NAME[tail] ? `b_${tail} != 0 or sum(corps, ${JSON.stringify(HIRE_NAME[tail])}) > 0` : `b_${tail} != 0`)).join(' or ') + ')';
// 오늘(doy)부터 그 생일까지 며칠 — 해를 넘겨도 맞게 360으로 돈다.
const bdayLeft = (m, d) => `(${(m - 1) * 30 + d} - doy + 360) % 360`;
// 사흘 안에 든, 알 만한 사이의 생일 하나 (생일끼리 6일 이상 떨어져 있어 둘이 같이 걸리지 않는다).
const bdayChain = (hit, miss) => BDAY.reduceRight((acc, [tails, name, m, d]) =>
  `(${bdayLeft(m, d)} <= 3 and ${bdayKnown(tails)}) ? ${hit(name, m, d)} : (${acc})`, miss);

// 부임일(day=0)이 1499년 3월 1일. 3월 1일 = 그 해의 60번째 날.
const BASE_YEAR = 1499;
const EPOCH = (3 - 1) * 30 + (1 - 1);

const S = {
  simcore: '0.1',
  meta: { name: '베리디아 남작령' },
  // ── 시간 체계 (flat30 이행, 유저 확정 2026-08-15 / 실행 08-16) ──
  // 수제 360일 달력(파생 7개)을 time 1급으로. 한 달 30일 × 12달 = 같은 360일이라
  // 날짜·축일·계절이 한 눈금도 안 어긋난다. 진행은 explicit — 날짜는 보조가 skip_day에
  // 적었을 때만 흐른다 ("1아웃풋=1일" 왜곡 해소). 시각(🕗아침)은 서사 전용 enum으로 존치.
  time: {
    start: '1499-03-01 08:00',
    advance: 'explicit',
    calendar: 'flat30',
    format: { date: 'YYYY년 M월 D일' },
    seasons: ['🍀봄', '🌻여름', '🍂가을', '⛄겨울'],   // seasonIndex: 3~5월=봄 — 기존 매핑과 동일
    expose: ['date', 'season', 'year', 'month', 'dom', 'elapsed'],
  },
  // 달력 패널 (🕐) — 축일 12종과 생일(BDAY)이 기념일로, 계약·공사 기한이 점으로 걸린다.
  // 일정 목록(list)은 안 단다 — 예정(appt) 체계가 이미 그 자리를 맡고 있다.
  calendar: {
    label: '달력', icon: '🕐',
    note: '축일·생일과 기한(계약·공사)이 날짜에 걸린다.',
    marks: [
      ...FEST.map(([m, d, name, note]) => ({ month: m, dom: d, label: name, note })),
      ...BDAY.map(([, name, m, d]) => ({ month: m, dom: d, label: `🎂 ${name}`, note: `${name}의 생일` })),
    ],
    // 양피지 팔레트 — party.css와 같은 결 (달력 패널이 열릴 때만 이 CSS로 갈아끼워진다)
    css: `
.scg-card { background:#f0e5d1; border:5px solid #4a2c2a; border-radius:4px; color:#3d352a;
  width:min(520px,100%); font-family:'Noto Serif KR','Nanum Myeongjo',serif; }
.scg-title { color:#4a2c2a; border-bottom:2px double #bda27e; padding-bottom:6px; }
.scg-title .scg-x { color:#4a2c2a; }
.scg-note { color:#6b5744; }
.scc-nav .scc-month { color:#4a2c2a; }
.scc-nav button { background:#f0e5d1; border:1px solid #bda27e; color:#3d352a; }
.scc-nav button:hover { background:#e2d3b6; border-color:#4a2c2a; }
.scc-wd { color:#6b5744; }
.scc-day { background:rgba(255,255,255,.35); border-color:#d8c6a4; color:#3d352a; }
.scc-day:hover { background:rgba(74,44,42,.08); border-color:#bda27e; }
.scc-day.scc-today { border-color:#a12a2a; background:#f5e3e3; }
.scc-day.scc-sel { border-color:#4a2c2a; box-shadow:0 0 0 1px #4a2c2a inset; }
.scc-dot.scc-mark { background:#bda27e; }
.scc-dot.scc-due { background:#a12a2a; }
.scc-detail { background:rgba(255,255,255,.35); border-color:#bda27e; }
.scc-detail-date { color:#4a2c2a; }
.scc-entry .scc-kind { color:#6b5744; }
.scc-legend { color:#6b5744; }`,
  },
  vars: [
    // ── 시간·환경 ──
    // 날짜와 계절은 이제 AI가 아니라 day가 정한다(아래 derived).
    // AI가 손댈 수 없으니 "지난주가 4월이었는데 이번 주가 3월"인 사고가 원천봉쇄된다.
    // 시간을 건너뛰는 건 RP에서 당연한 일이다("다음 날 아침", "그로부터 사흘 뒤").
    // 그런데 시스템이 한 턴을 하루로만 세면 서사는 사흘이 지났는데 곳간은 하루치만 준다.
    // AI가 며칠이 지났는지 적어 주면 다음 정산이 그만큼 몰아서 이뤄진다.
    // ⚠ init이 0인 것은 실수가 아니다. 보조 AI가 내는 숫자는 절대값이 아니라 증감값으로 붙는다
    //   (엔진이 from + delta로 적용한다). init을 1로 두면 AI가 "사흘"이라고 3을 써도 1+3=4일이 된다.
    //   0에서 출발해야 AI가 쓴 숫자가 그대로 날수가 되고, 아무 말 안 한 턴은 0 → 아래 span이 1로 받는다.
    // flat30 이행 (2026-08-16): 엔진 예약 이름 skip_day — 보조가 적은 날수를 엔진이 소비해
    // 시계(time_epoch)에 굳힌다. 옛 days_passed와 결정적 차이: **0이면 날짜가 안 흐른다.**
    // 같은 날 안의 장면 여러 턴이 며칠씩 흐르던 "1아웃풋=1일" 왜곡(design-시간.md)이 사라진다.
    // ⚠ 진행 규칙은 이 desc에 적는다 — 지시문은 메인 전용이라 보조가 못 읽는다.
    // 도약 캡 철폐 (2026-09-27, 플러그인 규칙 #10 "달력은 서사를 따라간다"): 옛 max 14는 "석 달 뒤"를 14일로 깎아
    //   달력·정산이 서사에 뒤처지게 했다. 3650은 한계가 아니라 날짜 오기입(20260305) 백스톱 — 내장 템플릿과 같은 값.
    //   긴 도약에서 곳간이 도중에 비는 경우는 아래 lack_* 가 굶은 날만큼만 벌한다.
    { id: 'skip_day', label: '흐른 날', type: 'int', init: 0, min: 0, max: 3650,
      desc: 'Days that passed in this response. Next morning = 1, three days later = 3, next week = 7, a month later = 30, '
        + 'a whole winter = 90 — write the full number the narration covers; there is no cap. '
        + 'Leave it at 0 while the scene stays within the same day — the date, daily consumption and '
        + 'harvest all move only with this.' },
    // 시각·날씨는 종류가 유한하다 → text로 두면 AI가 매번 다른 표기를 만든다. enum이면 못 벗어난다.
    { id: 'time', label: '시각', type: 'enum', init: '🕗아침',
      enum: ['🌅새벽', '🕗아침', '🕛낮', '🕗저녁', '🌙밤'] },
    { id: 'weather', label: '날씨', type: 'enum', init: '☀️맑음',
      enum: ['☀️맑음', '⛅흐림', '🌧비', '⛈폭풍우', '❄️눈', '🌫안개', '🔥폭염', '🥶한파'] },
    { id: 'location', label: '위치', type: 'text', init: '베리디아 성채', maxLength: 24 },
    // 재해는 종류가 무한하니 이름은 text로 두되, "며칠 남았나"는 시스템이 센다.
    // 이 쌍이 있어야 재해가 저절로 끝나고, 진행 중일 때 새 재해가 겹치는 걸 막을 수 있다.
    { id: 'disaster', label: '진행 중인 재해', type: 'text', init: '', maxLength: 40,
      desc: 'Name of the disaster currently underway; empty string if none. Start a new one only when disaster_days is 0.' },
    { id: 'disaster_days', label: '재해 잔여', type: 'int', init: 0, min: 0, max: 30,
      desc: 'How many more days the disaster runs. The system counts it down and clears it at 0. Set it only at the start.' },
    // day는 시계(elapsed)의 거울 변수다 — onTurn 첫 규칙이 매 턴 동기화한다.
    // ⚠ 파생 별칭(expr: 'elapsed')으로 두면 안 된다: lookup이 vars를 파생보다 먼저 읽는데
    //   reconcile은 잉여 키를 안 걷어내서, 구세이브에 남은 옛 vars.day가 별칭을 영구히 가린다
    //   (날짜 동결 + 첫 span 폭주). 변수면 옛 값이 있어도 첫 턴에 새 시계로 스냅된다.
    { id: 'day', label: '경과일', type: 'int', init: 0, min: 0,
      desc: '부임 후 며칠째. 시계(elapsed)에서 매 턴 동기화된다. 시스템이 센다. 손대지 말 것.' },
    { id: 'day_prev', label: '(내부) 지난 정산일', type: 'int', init: 0, min: 0,
      desc: '지난 턴 정산 시점의 경과일. 시스템 전용이니 직접 바꾸지 마라.' },
    // 이번 정산(span일) 중 곳간·물·금고가 빈 날 수 (2026-09-27). 정산은 span배로 몰아 하는데, 옛 식은 "도약이 끝난
    //   뒤 바닥인가"만 보고 span일 전부를 굶은 날로 쳤다 — 90일을 건너뛰다 85일째 비어도 90일치 벌. 도약 캡(14)이
    //   그걸 가려 주고 있었다. 하루씩 가는 평소 턴(span 1)에선 옛 식과 값이 한 끗도 안 다르다 (생성기 대조로 확인).
    // 성인 이미지 팩(nsfw) 게이트 — 원본 모듈 토글 toggle_TerritoryNSFW 승계. 심코어 식은 리수 전역 변수를 못 읽어서
    //   얼헌(alter_on)·아틀리에(nsfw_on)처럼 봇 변수로 옮긴다. 유저가 /수위 0·1로 켜고 끈다 — 보조 계약표(allow)엔 없다.
    { id: 'nsfw_on', label: '수위', type: 'bool', init: true, cmd: '수위',
      desc: '성행위 장면 이미지(<🏰💕|…>) 허용. 유저가 /수위 로 끈다 — 보조는 손대지 않는다.' },
    { id: 'lack_food', label: '(내부) 이번 정산의 굶은 날', type: 'int', init: 0, min: 0,
      desc: '시스템 전용. 이번 정산 기간 중 곳간이 빈 날 수.' },
    { id: 'lack_water', label: '(내부) 이번 정산의 목마른 날', type: 'int', init: 0, min: 0,
      desc: '시스템 전용. 이번 정산 기간 중 물이 빈 날 수.' },
    { id: 'lack_gold', label: '(내부) 이번 정산의 빈 금고 날', type: 'int', init: 0, min: 0,
      desc: '시스템 전용. 이번 정산 기간 중 금고가 빈 날 수.' },

    // ── 달력에 적어 두는 예정 하나 ──
    // "사흘 뒤 백작의 사자가 온다"를 AI가 기억하고 있을 거라 기대하면 안 된다.
    // 적어 두면 시스템이 세어 주고, 그날이 지나면 저절로 지워진다.
    { id: 'appt', label: '예정', type: 'text', init: '', maxLength: 60,
      desc: 'One thing set to happen. e.g. "Count\'s envoy arrives". The system deletes it once the day has passed.' },
    { id: 'appt_in', label: '예정까지', type: 'int', init: 0, min: -1, max: 60,
      desc: 'How many days off appt is. Tomorrow = 1, three days = 3. Do not log something happening today — just narrate it. '
        + 'The system counts down; 0 is the day.' },

    // ── 인구·민생: 시스템이 굴린다 ──
    { id: 'pop', label: '주민', type: 'int', init: 110, min: 0, format: '{v}명' },
    { id: 'health', label: '보건', type: 'int', init: 20, min: 0, max: 100 },
    { id: 'morale', label: '사기', type: 'int', init: 25, min: 0, max: 100 },
    { id: 'labor_policy', label: '노동 배분', type: 'enum', enum: POLICY.map((p) => p[0]), init: '생존 우선' },

    // ── 자원: 시스템이 소비·산출을 굴리고, 거래·사고는 AI가 상한 안에서 ──
    { id: 'food', label: '식량', type: 'int', init: 1200, min: 0,
      desc: 'Unit is person-days; one resident eats 1 per day. The system settles this every turn — do not deduct it yourself.' },
    { id: 'water', label: '식수', type: 'int', init: 500, min: 0, desc: 'Unit is person-days.' },
    { id: 'gold', label: '재정', type: 'int', init: 0, min: 0, format: '{v}G', cmd: '금' },
    // ── 지속 수입원 등록부 ──
    // 어떤 계약을 맺을지는 미리 알 수 없다. 그래서 스키마에 적어 두는 대신 목록을 열어 둔다.
    // AI는 계약이 성사된 그 턴에 한 줄 추가하기만 하면 되고, 매일 더하는 건 시스템이 한다.
    // 파기되면 remove로 빼면 그만 — 사용자도 SimCore 패널에서 ✕로 지울 수 있다.
    { id: 'contracts', label: '지속 수입', type: 'list', init: [], maxItems: 8, itemMaxLength: 48, cmd: '계약',
      desc: 'What comes in or goes out every day: trade deals, market dues, infrastructure revenue, levies. '
        + 'The per-day number MUST come last — "헤세 상단 양모 계약 +12", "제분소 5", "성벽 보수 부담 -4". '
        + 'For a fixed term add "@+days" (a year is 360 days), e.g. a 3-year deal is "@+1080" — the system dates it. '
        + 'No @ means indefinite. No trailing number counts as 0. Never add an entry already listed.' },
    // 계약과 짝을 이루는 목록. 계약은 금화가 오가는 것, 이쪽은 물건이 들어오는 것.
    // 값은 시스템이 매기니 계약에 따로 음수를 적으면 이중 청구가 된다.
    { id: 'supply', label: '수입', type: 'list', init: [], maxItems: 6, itemMaxLength: 32, cmd: '수입',
      desc: 'Standing deliveries of goods coming IN, paid for automatically out of the treasury. '
        + 'Every entry MUST begin with 식량 or 식수 and end with the amount arriving per day — '
        + '"식량 헤세 상단 밀 40", "식수 강물 수레 25". Nothing else belongs here: a one-off purchase '
        + 'moves food or gold directly, and money owed with no goods attached is a contract. '
        + 'Never write the cost — the system prices it. Remove the line when the arrangement ends.' },
    { id: 'stock', label: '보유 물자', type: 'list', init: ['목재 100'], maxItems: 10, cmd: '물자',
      desc: 'Things stacked in store, with how much. Not places — places go in the lists below.' },

    // ── 지은 것 ──
    // 하나로 뭉쳐 두면 AI가 매 턴 "이게 밭인가 건물인가"를 다시 판단한다. 쓰는 순간 갈라 두면 그 일이 없어진다.
    // 갈라 두면 목록마다 숫자를 하나씩 물릴 수 있는 게 더 크다 — 계약이 sum()으로 수입을 내듯,
    // 여기서도 목록이 곧 수치가 된다. 서사에 지은 것과 상태창 숫자가 어긋날 방법이 없어진다.
    //   갈림길은 하나로 고정한다: **먹을 게 나오면 경작지, 팔 게 나오면 자원지, 나머지는 인프라.**
    { id: 'houses', label: '주거', type: 'list', init: ['남은 오두막 90', '성채 헛간 30'],
      maxItems: 8, itemMaxLength: 32, cmd: '주거',
      desc: 'Where people sleep. The number MUST come last and is how many it houses — "장옥 60", "흙집 12". '
        + 'Their sum is the hard ceiling on population: nobody new settles once it is reached.' },
    { id: 'infra', label: '인프라', type: 'list',
      init: ['무너진 병영', '잡초 연병장', '폐허 대장간', '오염된 우물'],
      maxItems: 14, itemMaxLength: 24, cmd: '인프라',
      desc: 'What keeps the holding running — water works, baths, chapel, forge, walls, roads, storage. '
        + 'Name only, no number. Wells and channels belong here; when one is finished raise wells too.' },
    { id: 'farms', label: '경작지', type: 'list', init: ['묵은 밭 4'],
      maxItems: 8, itemMaxLength: 28, cmd: '경작지',
      desc: 'Ground that FEEDS people — fields, orchards, pasture, fishing waters, mushroom caves. '
        + 'The number MUST come last: how much it adds to farmland quality (a cleared plot ~1, a whole '
        + 'reclaimed valley ~4). Their sum drives the harvest, so never write one without a number.' },
    { id: 'sites', label: '자원지', type: 'list', init: [],
      maxItems: 8, itemMaxLength: 28, cmd: '자원지',
      desc: 'Places that yield goods to SELL — mines, quarries, salt flats, clay beds, silk groves. '
        + 'The number MUST come last: gold per day once it is actually being worked, 0 while it is only known about. '
        + 'Their sum is added to daily income.' },
    // 탐사 v2 (§16) — 탐사로 찾은 것만 들어가는 목록 둘. 숫자를 안 적는다: 특산품 값은 시스템이 매기고(가동 수 × 단가),
    //   개척지는 그 위에 무엇을 짓느냐가 밭·거처·인프라 목록으로 간다. 서사로만 찾은 것은 자원지(sites) 단서로 — 이게 둘을 가르는 선이다.
    // 꼴은 "이름 (곳)" (2026-11-15 — 옛 "이름 · 방향"). 곳 = 통지가 알려 주는 띠 이름이고, 지도가 그 꼬리표를 읽어 그 띠에 핀을 꽂는다.
    //   옛 꼴로 적힌 항목은 그 방향의 가까운 띠에 꽂힌다(지도 구역의 match). 길이는 꼬리표(최대 10자)만큼 늘렸다.
    { id: 'specials', label: '특산품', type: 'list', init: [], maxItems: 8, itemMaxLength: 34, cmd: '특산품',
      desc: 'ONLY from a [탐사 · 자원] notice — "이름 (곳)", no number (see DISCOVERIES).' },
    { id: 'lands', label: '개척지', type: 'list', init: [], maxItems: 10, itemMaxLength: 34, cmd: '개척지',
      desc: 'ONLY from a [탐사 · 지형] notice — "이름 (곳)", no number (see DISCOVERIES).' },
    // ── 길 ──
    // 무역로를 목록으로 두면 "길이 있다"만 적히고 정작 중요한 "지금 막혔나"가 안 잡힌다.
    // 길은 상태가 아니라 사건이다 — 얼고, 무너지고, 도적이 앉고, 다시 뚫린다.
    // disaster와 따로 두는 이유: 역병이 도는 중에 강이 얼 수 있다. 둘은 같은 축이 아니다.
    { id: 'route', label: '막힌 길', type: 'enum', init: '없음',
      enum: ['없음', '북 산길', '동 강길', '남 가도', '서 숲길'],
      desc: 'Which road is impassable right now. Set it back to "없음" the moment the narration says it is cleared '
        + '— soldiers driving off the bandits, a thaw, a bridge rebuilt. It does not have to run its full term.' },
    { id: 'route_days', label: '통행 재개까지', type: 'int', init: 0, min: 0, max: 120,
      desc: 'Days the closure is expected to last. The system counts it down and reopens the road at zero.' },

    // 밭이 상한 정도. arable이 목록의 합이 된 뒤로 재해가 농지를 때릴 방법이 없어졌다 —
    // 목록에서 항목을 빼려면 문자열을 글자까지 맞춰야 하니 이벤트가 못 한다. 그래서 감산 변수를 둔다.
    // 밭 자체는 그대로 있고 그 철 소출만 죽는 것이다 — 그래서 **그 철이 끝나는 날**(blight_until)에 한꺼번에 아문다 (§14-6).
    //   옛 판은 하루 1씩 아물어 우박이 사흘~엿새면 원상이었다("올해 나올 것이 크게 줄었다"가 거짓말). 서서히 아물게 하려면
    //   거듭제곱이 필요한데 식에 없다 — 선형으로 깎으면 한 턴에 열흘 넘기는 판과 하루씩 넘기는 판이 달라진다. 날짜는 둘 다 같다.
    { id: 'blight', label: '농지 피해', type: 'int', init: 0, min: 0, max: 8 },
    { id: 'blight_until', label: '(내부) 밭이 아무는 날', type: 'int', init: 0, min: 0,
      desc: '시스템 전용 — 우박·늦서리·들불이 세운다. 이 날이 오면 농지 피해가 0이 된다.' },
    { id: 'wells', label: '식수원', type: 'int', init: 0, min: 0, max: 5,
      desc: 'How many usable wells and channels stand. At 0, water must be hauled from the river. '
        + 'Raise it only together with a matching entry in infra.' },

    // ── 탐사 (v2, §16) ──
    // 지형 자체(북=산, 서=숲, 남=평원, 동=강)는 영지 중앙에서 눈으로 보인다. 그건 고정이다.
    // 변주되는 것은 그 안에서 "무엇이 나오느냐"다. 그래야 매 판 같은 전개가 안 된다.
    //
    // 게이지는 종류마다 따로다 (2026-11-07 — 위 KIND_GAUGE 주석). 진척 게이지 exr_*·ext_*·exh_*는 100을 넘어도 쌓이고,
    // 그 턴에 나온 것은 방향마다 칸 하나(xfind_*)에 적는다: 0 없음 · 110+i 자원 자리 i · 120+i 지형 자리 i · 130 둥지 · 140 막힘.
    //   ⚠ 칸 비우기는 이벤트 효과에서 한다 — 이벤트는 앞 이벤트의 효과를 보고 평가되므로, 안 비우면 같은 턴에
    //     다음 자리(자원 개수 +1 → 110 + 다음 i)가 연달아 터진다. onTurn은 매 턴 칸을 새로 적는다.
    //   한 방향을 계속 파도 된다 — 자원·지형이 다 나와도 둥지가 순환한다. 옛 판의 "다 훑음"(척후가 영영 할 일 없음)은 없다.
    //   자리 순서는 고정이다(옛 판의 시작점 굴림 o_*는 폐지) — 판마다 다른 건 서사가 짓는 이름이다.
    { id: 'explore_dir', label: '탐사 방향', type: 'enum', cmd: '탐사',
      enum: ['없음', '북 산맥', '서 숲', '남 평원', '동 강가'], init: '없음',
      desc: 'Where the survey party is working (see SCOUTS). A standing order stays set through nights at home; '
        + '"없음" means no search is under way.' },
    // 종류별 진척 게이지 + 그 턴에 나온 것 — 시스템 전용. 보조 계약표(allow)에 없다
    ...EXPLORE.flatMap(([dir, v]) => {
      const k = v.slice(4), d = dir.slice(0, 1);
      return [
        { id: `exr_${k}`, label: `${d} 자원 탐사`, type: 'float', init: 0, min: 0, max: GAUGE_MAX },
        { id: `ext_${k}`, label: `${d} 지형 탐사`, type: 'float', init: 0, min: 0, max: GAUGE_MAX },
        { id: `exh_${k}`, label: `${d} 둥지 탐사`, type: 'float', init: 0, min: 0, max: GAUGE_MAX },
        { id: `xfind_${k}`, label: `(내부) ${d} 이번 발견`, type: 'int', init: 0, min: 0, max: 140 },
      ];
    }),
    ...EXPLORE.flatMap(([dir, v]) => {
      const k = v.slice(4), d = dir.slice(0, 1);
      return [
        // 자원: 찾은 수 / 가동 수 — 가동은 서사가 실제로 캐기 시작할 때 보조가 올린다 (찾은 수를 못 넘는다 — onTurn이 깎는다)
        //   desc는 짧게 — 규칙은 guide의 SPECIALTIES·LAIRS·DISCOVERIES에 한 번만 (방향 넷이라 desc에 쓰면 보조 프롬프트에 네 벌)
        { id: `res_${k}`, label: `${d} 자원 발견`, type: 'int', init: 0, min: 0, max: RES[k].length },
        { id: `resw_${k}`, label: `${d} 특산 가동`, type: 'int', init: 0, min: 0, max: RES[k].length,
          desc: `Worked specialties in the ${dir} (see SPECIALTIES).` },
        { id: `ter_${k}`, label: `${d} 지형 발견`, type: 'int', init: 0, min: 0, max: TER[k].length },
        // 둥지: 세력(0 = 없음) — 보조는 깎기만 한다(실제 전투). 두면 자란다(onTurn). 0이 되면 토벌 이벤트가 깃발을 내린다
        { id: `lair_${k}`, label: `${d} 둥지 세력`, type: 'int', init: 0, min: 0, max: LAIR_MAX,
          desc: `Known lair strength in the ${dir}, 0 = none (see LAIRS — lower only).` },
        { id: `lairs_${k}`, label: `${d} 둥지 발견 수`, type: 'int', init: 0, min: 0, max: 99 },
        { id: `lair_on_${k}`, label: `(내부) ${d} 둥지 있음`, type: 'bool', init: false },
        { id: `lairname_${k}`, label: `${d} 둥지`, type: 'text', init: '', maxLength: 24,
          desc: `Name of the ${dir} lair (see DISCOVERIES).` },
      ];
    }),
    // 현상금·출정이 노리는 둥지 — 등급 효과가 차례로 적용되는 동안 대상이 안 바뀌게 먼저 굳힌다
    { id: 'hunt_target', label: '(내부) 토벌 대상', type: 'text', init: '', maxLength: 2 },

    // ── 안전 ──
    { id: 'army', label: '상비군', type: 'int', init: 0, min: 0, format: '{v}명' },
    // 배급 수위 (P4) — 액션 토글로만 움직인다 (updater 금지: "배급을 줄여라"는 유저의 결단이지
    // 분위기가 아니다). 절약이면 소비 25% 절감, 대신 사기·보건이 매일 1씩 샌다.
    { id: 'rations', label: '배급', type: 'enum', init: '평시', enum: ['평시', '절약'],
      desc: '식량 배급 수위. 액션 버튼(배급 축소/복구)으로만 바꾼다.' },
    { id: 'unrest', label: '내부 불안', type: 'int', init: 15, min: 0, max: 100 },
    // 위협은 탐낼 거리를 따라간다 (§14-5, 유저 2026-09-27: "아무것도 없는 마을에 도적도 몬스터도 굳이 오지 않는다").
    //   시스템이 매일 0.5씩 threat_goal 쪽으로 민다 — 하루 1 미만이라 소수로 둔다 (bandits와 같은 이유).
    { id: 'threat', label: '외부 위협', type: 'float', init: 40, min: 0, max: 100,
      desc: 'How much the wild and the lawless around Veridia are turned toward it. The system drifts it every day toward how much '
        + 'the holding has worth taking — an empty village is left alone, a thriving one is watched. Raise it only when the narration '
        + 'finds a new danger close by; lower it only when one is actually cleared. It settles back on its own afterwards.' },
    { id: 'fame', label: '명성', type: 'int', init: 0, min: 0, max: 100,
      desc: 'Standing among the folk of Veridia itself. What other domains think is rel_* — do not move both for the same event.' },

    // ── 흘러드는 사람들 · 모험가 길드 (2026-09-27, 설계 §14 — 생존 이후 콘텐츠 1차) ──
    // 전쟁이 끝나고 풀려난 사람들(난민·퇴역병·일거리 잃은 용병)은 한 흐름이다 [유저 소재]. 명성이 끌어당기고,
    // 들어오는 길은 남쪽 가도 하나뿐이라 [원본 영지 구역] 남쪽 관문 앞에 모인다. 무엇이 될지는 영주의 관문 방침이 정한다 [초안]:
    // 들이면 주민·일손(대신 거처·식량·불안), 돌려보내면 갈 곳 없는 이의 일부가 길 위의 도적이 된다.
    { id: 'drift_policy', label: '관문 방침', type: 'enum', cmd: '관문', init: '가려 받음',
      enum: ['받아들임', '가려 받음', '돌려보냄'],
      desc: "The Baron's standing order at the south gate for drifters (war refugees, discharged soldiers, masterless mercenaries). "
        + '받아들임 = let everyone in / 가려 받음 = only as many as there are beds, the rest wait or drift off / 돌려보냄 = nobody. '
        + 'Change it ONLY when the narration shows him giving that order. The system admits and turns people away every day.' },
    { id: 'drifters', label: '관문 앞 유랑민', type: 'int', init: 0, min: 0, max: 400, format: '{v}명',
      desc: 'People camped outside the south gate waiting to be let in. The system adds arrivals and admits or turns them away by '
        + 'the gate order — never move them into pop yourself. Lower it only when the narration sends a specific group elsewhere '
        + '(hired as soldiers → also raise army; sent on with bread → just lower).' },
    // 소수로 둔다 — 하루 증감이 1 미만(떠난 이 3명 × 0.3 − 경비 0.75)이라 정수면 반올림이 증가분을 매 턴 먹는다
    // 시작 15 = "소문이 돈다" — 전쟁 직후 길 위가 비어 있을 리 없다 (희망적 프리셋만 0). 경비가 있으면 곧 잦아든다.
    { id: 'bandits', label: '도적 세력', type: 'float', init: 15, min: 0, max: 100,
      desc: 'How strong the bandit bands on the roads around Veridia are (0 = none). The system moves it: people turned away with '
        + 'nowhere to go feed it, the guard and the army wear it down. Lower it only when the narration actually breaks a band — '
        + 'a fight won, a camp burned. Never raise it.' },
    // 모험가 길드 — 전쟁 용병이 몬스터 사냥으로 돌아서는 시기 [유저 소재]. 0 없음 / 1 연락소 / 2 지부 / 3 큰 지부. 시스템만 움직인다.
    { id: 'guild', label: '모험가 길드', type: 'int', init: 0, min: 0, max: 3 },
    { id: 'guild_since', label: '(내부) 길드 연 날', type: 'int', init: 0, min: 0,
      desc: '시스템 전용. 연락소를 허가한 날의 경과일 — 지부 승격이 이걸로 잰다.' },
    // 조건 이벤트엔 쿨다운이 없다 — 거절하면 이 날짜까지 다시 안 온다 (래치). 첫 달은 조용히.
    { id: 'guild_ask', label: '(내부) 길드가 다시 올 날', type: 'int', init: 30, min: 0,
      desc: '시스템 전용. 길드 사람이 다시 찾아올 수 있는 가장 이른 경과일.' },
    // 이번 정산에 들인·떠난 유랑민 — 정산 안에서만 뜻이 있어 끝에 0 (lack_*와 같은 임시 변수)
    { id: 'drift_adm', label: '(내부) 이번 정산에 들인 유랑민', type: 'int', init: 0, min: 0,
      desc: '시스템 전용.' },
    { id: 'drift_out', label: '(내부) 이번 정산에 떠난 유랑민', type: 'int', init: 0, min: 0,
      desc: '시스템 전용.' },

    // ── 바깥 ──
    // 이 봇의 진짜 진행도다. 폐허를 일으키는 것보다 "아무도 모르는 땅"에서 벗어나는 쪽이 어렵다.
    // 다섯을 따로 두는 이유: 부두를 지으면 강 아래 리아나가 먼저 알고, 세납을 못 내면 왕도만 떨어진다.
    // 하나로 묶으면 그 구분이 사라진다.
    ...NEIGH.map(([id, dir, name, , init]) => ({
      id, label: `${dir} ${name}`, type: 'int', init, min: 0, max: 100,
    })),
    // ── 광휘회 (§14-3) ── 왕국의 유일한 국교이자 유일한 의사 [원본] — 왕실과 나란한 또 하나의 권력 [유저: 어머니회].
    //   이웃(rel_*)과 같은 "저쪽이 이 땅을 어떻게 보나"지만 소수다: 십일조·자매·예배당이 하루 0.05~0.25씩 민다 (정수면 반올림에 먹힌다).
    //   70부터는 저절로 안 오른다 — 그 위는 주교의 판단과 교단·왕실 사이의 선택이 올린다.
    { id: 'rel_ch', label: '광휘회', type: 'float', init: 10, min: 0, max: 100,
      desc: 'How the Sisterhood of Luminous Grace — the High Church — regards Veridia. The system moves it slowly by the tithe, '
        + 'the sisters serving here and the chapel. Move it yourself only when something the Church hears of actually happens: '
        + 'a donation delivered, a Luminary honoured or mistreated, a heresy sheltered, a vow kept before a priestess.' },
    { id: 'tithe', label: '십일조', type: 'enum', enum: ['바치지 않음', '1할', '2할'], init: '바치지 않음', cmd: '십일조',
      desc: 'The Baron\'s standing order on the Church\'s tenth of the daily income (paid every day by the system). '
        + 'Change it only when the narration shows him giving that order.' },
    // 예배당 — 0 폐허 · 1 다시 선 예배당(⛪ 버튼) · 2 광휘회 분원(교단이 인정). 로어북 "폐허 예배당" 항목의 결 그대로 [원본]
    { id: 'chapel', label: '예배당', type: 'int', init: 0, min: 0, max: 2,
      desc: '시스템 전용. 0 폐허 · 1 다시 선 예배당 · 2 광휘회 분원.' },
    { id: 'chapel_at', label: '(내부) 예배당 완공일', type: 'int', init: 0, min: 0, desc: '시스템 전용. 0이면 공사 중이 아니다.' },
    // 주교 — "파견되지 않는다, 보러 온다" [원본]. 오는 날(bishop_at)과 다시 볼 수 있는 날(bishop_next, 래치 — 조건 이벤트엔 쿨다운이 없다)
    { id: 'bishop_at', label: '(내부) 주교가 오는 날', type: 'int', init: 0, min: 0, desc: '시스템 전용. 0이면 오는 중이 아니다.' },
    { id: 'bishop_next', label: '(내부) 주교가 다시 볼 날', type: 'int', init: 60, min: 0, desc: '시스템 전용.' },
    // ── 혼담 (§14-4) ── 전부 시스템 것 — 청혼(랜덤 갈림길) → 받아들임·물림·시간을 청함(30일 뒤 답을 들으러 온다) → 혼약 → 예순 날 뒤 혼례.
    //   청혼은 한 번에 하나(suit), 오면 75일은 다른 청혼이 없다(suit_next 래치). 차지된 뒤(spouse)엔 아무도 안 온다.
    { id: 'suit', label: '답을 기다리는 청혼', type: 'enum', enum: ['없음', ...SUIT_KEYS], init: '없음', desc: '시스템 전용.' },
    { id: 'suit_until', label: '(내부) 답을 들으러 오는 날', type: 'int', init: 0, min: 0, desc: '시스템 전용.' },
    { id: 'suit_next', label: '(내부) 다음 청혼이 올 수 있는 날', type: 'int', init: 90, min: 0, desc: '시스템 전용.' },
    { id: 'spouse', label: '배필', type: 'enum', enum: ['없음', ...SUIT_KEYS], init: '없음',
      desc: '시스템 전용. 이 남작을 차지한 쪽 — 혼약이든 혼인이든.' },
    { id: 'wed_at', label: '(내부) 혼례일', type: 'int', init: 0, min: 0, desc: '시스템 전용. 혼례가 지나면 0.' },

    // ── 동행자 ──
    // 캐릭터 시트는 로어북에 있다. 스키마가 들고 있어야 할 것은 로어북이 못 담는 것뿐 —
    // "지금 곁에 있나", "관계가 어떤가". 외모·성격을 여기 또 적으면 두 벌이 어긋나기 시작한다.
    // 이름을 정식 표기로 쓰는 것이 중요하다: 상태창·프롬프트에 실린 이름이 로어북 키워드를 때린다.
    { id: 'ally', label: '동행', type: 'text', init: '아데레', maxLength: 16,
      desc: 'The one who came along from the exile road. Change only if they leave or are replaced.' },
    { id: 'ally_role', label: '직임', type: 'text', init: '책사', maxLength: 12,
      desc: 'The post the companion holds here. e.g. 책사(advisor), 집사(steward), 호위(guard).' },
    // 유대는 로어북이 못 담는 유일한 것 — 매 턴 변하니까. 그래서 시스템이 든다.
    // 동행의 유대는 이제 따로 두지 않는다. 아래 배역표에서 그 사람 것을 끌어다 쓴다(파생 ally_bond).
    // 동행이 바뀌어도 원래 사람의 호감도가 남아 있어야 하니까.
    ...CAST_ALL.map(([id, name, init]) => ({
      id: `b_${id}`, label: name, type: 'int', init, min: -50, max: 100,
    })),
    // ── 난이도 손잡이 둘 ──
    // 둘 다 AI 관할에 안 넣는다. 시세도 시련도 서사가 흔들 값이 아니다.
    // 100 = 기준. 프리셋에서 이 하나만 올리면 몸값도 봉급도 함께 오른다.
    { id: 'hire_mult', label: '고용 시세', type: 'int', init: 100, min: 40, max: 400, format: '{v}%' },
    // 나쁜 일의 문턱을 미는 값. 높을수록 조금만 삐끗해도 사건이 들어온다(위 thr 참고).
    // 좋은 일은 반대로 문턱이 올라간다 — 아무도 모르는 땅에는 행운도 안 굴러온다.
    { id: 'hardship', label: '시련', type: 'int', init: 55, min: 0, max: 100, format: '{v}' },

    // ── 왕위 계승 ──
    // 원래 '왕궁 시종' 판으로 따로 만들려던 것을 남작의 자리에서 다시 짰다.
    // 시종이 아니라 지지자다 — 궁정은 내가 가는 곳이 아니라 나를 찾아오는 것이라,
    // mode 전환이 필요 없고 영지 루프도 안 끊긴다.
    //
    // 세 왕녀의 '평가'는 새로 안 만든다. 배역표의 b_cassandra / b_orelia / b_liliana가 이미 그거다.
    // 여기 있는 건 판세뿐 — 저들끼리의 세력 다툼.
    { id: 'pw_cass', label: '카산드라 세력', type: 'int', init: 52, min: 5, max: 100 },
    { id: 'pw_orel', label: '오렐리아 세력', type: 'int', init: 46, min: 5, max: 100 },
    { id: 'pw_lili', label: '릴리아나 세력', type: 'int', init: 41, min: 5, max: 100 },
    // ⚠ 선두를 파생으로 읽으면 안 된다. 파생은 값 하나가 바뀔 때마다 다시 계산되므로
    //   카산드라를 깎은 직후 선두가 오렐리아로 넘어가 오렐리아까지 연달아 깎인다.
    //   이번 턴의 선두를 변수에 박아 두고 세 줄이 같은 기준을 보게 한다.
    //
    // ⚠⚠ 그리고 숫자가 아니라 **이름**이어야 한다. 처음엔 선두 값(int)을 박고 `>= lead_pw`로 비교했는데,
    //   동률이면 둘이 같이 깎여서 합이 샌다. 셋이 수렴할수록 동률이 잦아지니 결국 셋 다 바닥으로
    //   흘러내렸다(실측 139 → 15). 이름으로 박으면 어느 턴에도 깎이는 건 정확히 하나다.
    { id: 'lead_who', label: '(내부) 이번 턴 선두', type: 'text', init: '카산드라', maxLength: 8 },
    { id: 'stance', label: '지지', type: 'enum', cmd: '지지',
      enum: ['중립', '카산드라', '오렐리아', '릴리아나'], init: '중립',
      desc: 'Which claimant the Baron backs. Change it only when the narration shows him actually committing — '
        + 'a letter sent, a word given before witnesses, levies promised. Wondering aloud is not backing.' },
    { id: 'exposed', label: '드러난 정도', type: 'int', init: 0, min: 0, max: 100,
      desc: 'How widely known his allegiance is. The system moves it; leave it alone unless the narration '
        + 'shows it deliberately announced or deliberately buried.' },
    // 명단 인물과 현지인을 갈라 둔다. 한 목록에 두 형식을 섞으면 AI가 매 턴 "얘는 어느 쪽이지"를
    // 다시 판단하고, 그때마다 표기가 흔들린다 — 경작지·자원지·인프라를 쪼갠 것과 같은 이유다.
    // 그리고 갈라야 봉급을 sum()으로 셀 수 있다. 계약에 섞으면 길이 막혔을 때 인건비까지 깎인다.
    { id: 'corps', label: '군단·수녀', type: 'list', init: [], maxItems: 16, itemMaxLength: 24, cmd: '군단',
      desc: 'Maids and sisters actually serving here, hired from the roster. Format is ONLY "Name wage" with the '
        + 'daily wage last — "리비아 8", "스텔라 4". No role, no description. Their sum is paid out of the treasury '
        + 'every day, so an entry without a number is a free servant and that is wrong.' },
    // 현지인. 이름과 직임만 — 설명은 쓰지 마라, 로어북에 있다.
    // 직무 배치 (P3) — 슬롯 = enum 하나 = 게임 패널 배치 탭의 자리 하나.
    // roster(corps) 잠금이 있어 고용 안 한 이름은 패널에서 잠긴 채 보인다 (영입하면 열린다).
    // ⚠ updater allow 금지 — 배치는 유저가 패널에서 정한다. AI가 서사 분위기로 옮기면
    //   보너스가 소리 없이 움직여 "왜 곳간이 줄지" 못 찾게 된다.
    ...DUTY.map(([k, label, eff]) => ({
      id: `duty_${k}`, label: `${label} 담당`, type: 'enum', init: '없음',
      enum: ['없음', ...HIRE.map(([, name]) => name)],
      desc: `${label} 직무 담당자 (${eff}). 게임 패널 [배치] 탭에서 앉힌다.`,
    })),
    { id: 'adere_duty', label: '아데레 직임', type: 'enum', init: '없음',
      enum: ['없음', ...DUTY.map(([, label]) => label)],
      desc: '아데레에게 맡긴 직무 (게임 패널 [아데레] 탭). 동행이 아데레가 아니면 무효.' },
    { id: 'staff', label: '현지 고용인', type: 'list', init: [], maxItems: 12, itemMaxLength: 30, cmd: '고용',
      desc: 'Local people taken on at the holding — never a maid or a sister, they go in corps. '
        + 'Format is ONLY "Name · role" — "요한 · 목수", "톰 · 마구간지기". No individual wage: their keep is '
        + 'already counted in the daily upkeep. Spell the name exactly as the narration spells it. Do not list passers-by.' },
    // 로어북이 못 하는 유일한 것 — "만났다"는 사실. 설정은 미리 쓸 수 있어도 만남은 플레이가 만든다.
    // 여기 적는 건 명단이지 인물집이 아니다. 생김새·성격을 적기 시작하면 로어북과 두 벌이 되어 어긋난다.
    // 빚·약속 (귀족 축, 리메이크 4-2) — 남작이 이름 있는 상대와 주고받은 채무·언약의 장부.
    // ⚠ 자동 만료를 걸지 않는다 — 빚은 만기가 오는 순간이 제일 중요한데, expire는 그날
    //   조용히 지운다. 기한은 @절대일로 굳혀 표시만 하고, 정리(이행·파기)는 서사가 한다.
    { id: 'favors', label: '빚·약속', type: 'list', init: [], maxItems: 10, itemMaxLength: 40, cmd: '약속',
      desc: 'Debts and promises between the Baron and named parties. One line each; deadline as @+days when one exists. '
        + 'Past the deadline the line stays (shown overdue) until it is settled or broken.' },
    // ── 청원함 (§14-2) ── 집무실 청원함(의뢰판)에서 영주가 [수락]으로 맡은 청원. 줄은 버튼이 넣고, 이행은 서사가, 셈은 시스템이.
    //   빚·약속(favors)과 가른 이유: 저쪽은 지나도 남는 약속(keepOverdue), 이쪽은 기한을 넘기면 떨어지고 실망이 세진다.
    //   이행과 기한 넘김은 개수 차로 가른다 (onTurn) — 사례 0짜리 영지민 청원도 헷갈리지 않는다.
    { id: 'petitions', label: '맡은 청원', type: 'list', init: [], maxItems: 4, itemMaxLength: 96, cmd: '청원',
      desc: 'Petitions the Baron took up from the petition box. The box\'s [accept] button writes these lines — never add one yourself; '
        + 'a request the Baron grants in person during a scene is a promise and goes in favors. Format "청원인 · 무엇 (무리) @기한 +사례". '
        + 'When the narration shows one actually done, remove its line exactly as stored and copy the number at its end into pet_pay. '
        + 'Past the deadline the system drops it by itself — do not remove it for that.' },
    { id: 'pet_pay', label: '(내부) 청원 사례 정산', type: 'int', init: 0, min: 0, max: 2000,
      desc: 'When a petition is fulfilled, copy the number at the end of its line here (+0 means 0). Never decide the amount yourself. '
        + 'The system pays it into gold and resets it — do not also add it to gold.' },
    { id: 'pet_n', label: '(내부) 맡은 청원 수', type: 'int', init: 0, min: 0, max: 4,
      desc: '시스템 전용. 지난 정산 때의 맡은 청원 수 — 수락·취소 버튼이 같이 움직인다.' },
    // 이번 정산에 이행한·기한 넘긴 청원 — onTurn이 매 턴 새로 세고 조건 이벤트가 읽는다 (다음 정산에 다시 센다)
    { id: 'pet_kept', label: '(내부) 이번에 이행한 청원', type: 'int', init: 0, min: 0, max: 4, desc: '시스템 전용.' },
    { id: 'pet_lost', label: '(내부) 이번에 기한 넘긴 청원', type: 'int', init: 0, min: 0, max: 4, desc: '시스템 전용.' },
    // ── 서신 (§14-2) ── 메신저를 편지로 (플러그인 v1.13.2 medium 'letter'). 방은 유저가 연다.
    //   ⚠ 이름은 로어북 문항 제목·키워드와 맞아야 답장에 그 사람의 인격이 실린다 (어댑터가 이름으로 문항을 찾는다).
    //   만나기 전에도 쓸 수 있다 — 남작은 누구에게든 인장을 찍어 보낼 수 있고, 모르는 사이의 답장은 모르는 사람의 답장이다.
    { id: 'pen', label: '서신 상대', type: 'list', init: PEN, maxItems: 14, itemMaxLength: 12, cmd: '서신',
      desc: 'People the Baron can exchange letters with. The system keeps it; change it only by the user\'s command.' },
    // 건설 큐 (P4-2) — 공사 중인 것들. "@+일수"가 완공일이 되고, 그날 시스템이 목록에서
    // 내리며 완공 이벤트가 "무엇이 완성됐는지 옮겨 적어라"를 통지한다.
    { id: 'projects', label: '공사 중', type: 'list', init: [], maxItems: 6, itemMaxLength: 40, cmd: '공사',
      desc: 'Constructions under way. Completion date as @+days; the system announces completion.' },
    { id: 'projects_n', label: '(내부) 공사 수', type: 'int', init: 0, min: 0, max: 6,
      desc: '완공 감지용 내부 카운터. 시스템 전용이니 직접 바꾸지 마라.' },
    { id: 'contacts', label: '아는 사람 · 조직', type: 'list', init: [], maxItems: 10, itemMaxLength: 32, cmd: '인맥',
      desc: 'Everyone met OUTSIDE the holding — merchants, envoys, orders, houses, other domains. '
        + 'Format is ONLY "Name · one clause": "헤세 상단 · 곡물", "케빈 상단장 · 강 무역". '
        + 'Never describe appearance or history — the lorebook holds that. Spell names exactly as the narration does; '
        + 'reuse the existing entry rather than adding a second spelling of the same party. '
        + 'Add on first real dealing, not on a name being mentioned. Remove when the tie is broken.' },
    { id: 'focus', label: '집중 목표', type: 'text', init: '사람들을 굶기지 않는 것', maxLength: 60 },
    { id: 'alert', label: '긴급 통지', type: 'text', init: '', maxLength: 120 },
  ],

  derived: [
    // 이번 턴이 며칠어치인가. AI가 아무 말 안 했으면(0) 하루로 친다.
    // ── 시간 (flat30 이행) — 날짜·계절·월·일은 time 체계의 노출 파생(date/season/month/dom/elapsed)이 낸다 ──
    // 수제 달력 파생(yday·year·month·dom·date·season)이 지워졌다. day는 변수로 존치 (vars 참조).
    // span = 이번 턴에 흐른 날수. **0일 수 있다** — 같은 날 안의 장면은 정산도 멈춘다.
    { id: 'span', label: '흐른 날', expr: 'max(0, day - day_prev)' },

    // ── 다음 축일 ──
    // 이번 달 축일이 아직 안 지났으면 그것, 지났으면 다음 달 것.
    { id: 'nmonth', label: '다음 달', expr: 'month % 12 + 1' },
    { id: 'fest_md', label: '이달 축일일', expr: festAt('month', 1) },
    { id: 'fest_nmd', label: '다음달 축일일', expr: festAt('nmonth', 1) },
    { id: 'fest_month', label: '축일 달', expr: 'fest_md >= dom ? month : nmonth' },
    { id: 'fest_dom', label: '축일 날짜', expr: 'fest_md >= dom ? fest_md : fest_nmd' },
    { id: 'fest_in', label: '축일까지', expr: 'fest_md >= dom ? fest_md - dom : 30 - dom + fest_nmd' },
    { id: 'fest', label: '다음 축일', expr: festAt('fest_month', 2) },
    { id: 'fest_desc', label: '축일 설명', expr: festAt('fest_month', 3) },
    { id: 'fest_when', label: '축일 일자', expr: 'fest_month + "월 " + fest_dom + "일"' },
    // ── 다가오는 생일 (BDAY) ── 사흘 안에 든, 알 만한 사이의 생일 하나. 없으면 "" / -1.
    { id: 'doy', label: '(내부) 올해 몇째 날', expr: '(month - 1) * 30 + dom' },
    { id: 'bday_who', label: '다가오는 생일', expr: bdayChain((name) => JSON.stringify(name), '""') },
    { id: 'bday_in', label: '생일까지', expr: bdayChain((name, m, d) => bdayLeft(m, d), '-1') },
    // ── 탐사 현황 (v2, §16) ──
    ...EXPLORE.map(([, v, label]) => ({ id: 'found_' + v.slice(4), label, expr: foundExpr(v.slice(4)) })),
    // 🗺️ 탐사 지도용 — 종류마다 한 줄, 게이지는 0%여도 보인다 (2026-11-07 유저 "여전히 똑같은데": 한 줄에 묶여 있으면 나뉜 게 안 보인다)
    ...EXPLORE.flatMap(([, v]) => {
      const k = v.slice(4);
      const blocked = `res_${k} >= ${RES[k].length} and ter_${k} >= ${TER[k].length}`;
      return [
        { id: `fr_${k}`, label: '(내부) 자원 줄', expr: `res_${k} + "/${RES[k].length} · " + (res_${k} >= ${RES[k].length} ? "다 찾음" : ${pctTxt(`exr_${k}`)})` },
        { id: `ft_${k}`, label: '(내부) 지형 줄', expr: `ter_${k} + "/${TER[k].length} · " + (ter_${k} >= ${TER[k].length} ? "다 찾음" : ${pctTxt(`ext_${k}`)})` },
        { id: `fh_${k}`, label: '(내부) 둥지 줄',
          expr: `lair_on_${k} ? (lairname_${k} != "" ? lairname_${k} : "이름 없음") + " (세력 " + lair_${k} + ")" + (${blocked} ? " — 길을 막고 있다" : "")`
            + ` : "없음 · " + ${pctTxt(`exh_${k}`)}` },
      ];
    }),
    // 영지를 얼마나 알아냈나 — 한정 자리(자원·지형)만 센다. 둥지는 순환이라 분모에 없다.
    // format은 자리표시자 치환에 안 먹는다 — 프롬프트·상태창 둘 다 template이라 문자열로 만들어 둔다.
    { id: 'finds', label: '발견 총계', expr: EXPLORE.map(([, v]) => `res_${v.slice(4)} + ter_${v.slice(4)}`).join(' + ') },
    { id: 'survey', label: '영토 파악', expr: `round(finds * 100 / ${FINITE_TOTAL}) + "%"` },
    { id: 'scouting', label: '탐사 진척',
      expr: EXPLORE.reduceRight(
        (acc, [dir, v]) => `explore_dir == ${JSON.stringify(dir)} ? ${scoutTxt(v.slice(4))} : (${acc})`,
        '"보내지 않음"') },
    // 지금 훑는 방향 — 이번 정산에 척후가 쌓는 진척(척후 1명당 하루 0.6)과 그걸 종류별로 가르는 몫.
    // 정산(onTurn)과 답사·소문(pushFx)이 같은 몫을 읽고, 자원·지형은 거기에 다음 자리의 띠 배율(bandSpeed)이 붙는다.
    //   옛 "건진 게 있는 방향은 지리를 아니까 빨라진다(+0.1씩)"는 2026-11-30 띠 속도로 바꾸며 뺐다 — BAND_SPEED 주석
    { id: 'xgain', label: '(내부) 척후 진척',
      expr: 'explore_dir != "없음" ? round(scout_men * 0.6) * span : 0' },
    ...Object.keys(KIND_GAUGE).map((kind) => ({
      id: `xs_${kind}`, label: `(내부) ${{ r: '자원', t: '지형', h: '둥지' }[kind]} 몫`,
      expr: EXPLORE.reduceRight((acc, [dir, v, , , w]) =>
        `explore_dir == ${JSON.stringify(dir)} ? ${shareExpr(v.slice(4), w, kind)} : (${acc})`, '0'),
    })),
    // 가장 많이 훑은 게이지 (지금 방향, 찾을 게 남은 종류만) — "가까워졌다" 지시문
    { id: 'scout_top', label: '(내부) 가장 가까운 발견',
      expr: EXPLORE.reduceRight((acc, [dir, v]) => {
        const k = v.slice(4);
        return `explore_dir == ${JSON.stringify(dir)} ? max(res_${k} < ${RES[k].length} ? exr_${k} : 0,`
          + ` ter_${k} < ${TER[k].length} ? ext_${k} : 0, lair_on_${k} ? 0 : exh_${k}) : (${acc})`;
      }, '0') },
    // 둥지 — 세력 합이 위협 목표에 얹히고(threat_goal), 현상금·출정은 가장 센 것을 노린다(같으면 북·서·남·동 순)
    { id: 'lair_sum', label: '둥지 세력 합', expr: EXPLORE.map(([, v]) => `lair_${v.slice(4)}`).join(' + ') },
    { id: 'lair_top', label: '가장 센 둥지',
      expr: 'lair_n > 0 and lair_n >= max(lair_w, lair_s, lair_e) ? "n" : (lair_w > 0 and lair_w >= max(lair_s, lair_e) ? "w"'
        + ' : (lair_s > 0 and lair_s >= lair_e ? "s" : (lair_e > 0 ? "e" : "")))' },
    { id: 'lair_top_str', label: '가장 센 둥지 세력', expr: 'max(lair_n, lair_w, lair_s, lair_e)' },
    // "북 능선 고블린 굴(세력 4) · 남 오크 내습로(세력 3)" — 구분자는 앞에 살아 있는 둥지가 있을 때만 (식에 trim이 없다)
    { id: 'lairs_txt', label: '알려진 둥지',
      expr: `lair_sum <= 0 ? "알려진 둥지 없음" : (`
        + EXPLORE.map(([dir, v], i) => {
          const k = v.slice(4);
          const before = EXPLORE.slice(0, i).map(([, v2]) => `lair_${v2.slice(4)} > 0`).join(' or ');
          return `(lair_${k} > 0 ? ${before ? `(${before} ? " · " : "") + ` : ''}"${dir.slice(0, 1)} " + (lairname_${k} != "" ? lairname_${k} : "둥지") + "(세력 " + lair_${k} + ")" : "")`;
        }).join(' + ') + ')' },
    // 특산품 — 가동 1곳당 하루 단가. 이름이 알려질수록(명성) 값이 붙는다 [초안: 6 + 2 × ⌊명성/25⌋]
    { id: 'spec_found', label: '찾은 특산품', expr: EXPLORE.map(([, v]) => `res_${v.slice(4)}`).join(' + ') },
    { id: 'spec_worked', label: '가동 특산품', expr: EXPLORE.map(([, v]) => `resw_${v.slice(4)}`).join(' + ') },
    { id: 'spec_unit', label: '특산품 한 곳 산출', expr: '6 + 2 * floor(fame / 25)' },
    { id: 'spec_income', label: '특산품 산출', expr: 'spec_worked * spec_unit' },
    // 지형 — 개간지가 경작 상한을 민다. 12는 옛 고정 상한(수확 공식이 견디는 범위) — 거기서 찾은 땅만큼만 넓어진다
    { id: 'land_farm', label: '찾은 개간지', expr: landFarmExpr },
    { id: 'arable_cap', label: '경작 상한', expr: `12 + land_farm * ${LAND_FARM_GAIN}` },

    // 지금 곁에 있는 사람의 호감도를 배역표에서 끌어온다. 이름이 배역에 없으면(고용인 등) 0.
    { id: 'ally_bond', label: '유대',
      expr: CAST_ALL.reduceRight((acc, [id, name]) =>
        `ally == ${JSON.stringify(name)} ? b_${id} : (${acc})`, '0') },
    { id: 'bond_txt', label: '유대',
      expr: scale('ally_bond', [[80, '한 몸처럼'], [60, '믿는다'], [40, '데면데면'], [20, '서먹함'], [1, '남남'], [-9999, '척졌다']]) },

    // ── 배역 호감도 ──
    // 0인 사람은 아예 안 나온다. 스물여섯을 매 턴 다 실으면 프롬프트가 인물표가 된다.
    ...Object.entries(CAST).flatMap(([group, rows], i) => {
      const key = `bond${i}`;
      return [
        { id: `${key}_raw`, expr: bondLine(rows) },
        { id: key, label: group, expr: `${key}_raw == "" ? "—" : ${key}_raw` },
      ];
    }),
    // format은 자리표시자 치환에 안 먹는다 — 문자열로 만들어 둔다
    // ── 계승 판세 ──
    ...[['cass', '카산드라'], ['orel', '오렐리아'], ['lili', '릴리아나']].map(([k]) => ({
      id: `pw_${k}_txt`,
      expr: scale(`pw_${k}`, [[80, '압도적'], [62, '우세'], [45, '대등'], [28, '열세'], [0, '미미']]),
    })),
    { id: 'frontrunner', label: '선두',
      expr: 'pw_cass >= pw_orel and pw_cass >= pw_lili ? "카산드라"'
        + ' : (pw_orel >= pw_lili ? "오렐리아" : "릴리아나")' },
    // ── 내 지지의 무게 ──
    // 이 봇에서 명성과 군사가 영지 밖에서 값을 하는 첫 자리다.
    // 폐허 남작의 지지는 아무도 안 찾지만(시작값 2), 주민 400에 상비군을 세운 남작이
    // 어느 편에 서느냐는 판세를 흔든다. 두 판을 한 봇으로 묶는 이유가 이 한 줄이다.
    { id: 'my_weight', label: '내 지지의 무게',
      // + 광휘회(§14-3) — 교단이 뒤에 있는 남작은 궁정도 무게를 잰다 (왕실과 나란한 권력 [유저])
      expr: 'min(100, round(fame * 0.45 + min(army, 120) * 0.25 + min(gold, 3000) * 0.006 + rel_cap * 0.15 + rel_ch * 0.1))' },
    { id: 'weight_txt', label: '조정에서의 무게',
      expr: scale('my_weight', [[70, '판을 흔든다'], [45, '셈에 들어간다'], [22, '이름은 나온다'], [8, '변방 하나'], [0, '아무도 안 찾는다']]) },
    { id: 'exposed_txt', label: '알려진 정도',
      expr: 'stance == "중립" ? (exposed >= 40 ? "줄을 안 선다는 것 자체가 알려졌다" : "눈에 안 띈다")'
        + ' : ' + scale('exposed', [[75, '공공연하다'], [45, '소문이 돈다'], [20, '눈치챈 자가 있다'], [0, '아직 조용하다']]) },
    { id: 'court_txt', label: '계승 판세',
      expr: '"카산드라 " + pw_cass_txt + " · 오렐리아 " + pw_orel_txt + " · 릴리아나 " + pw_lili_txt'
        + ' + " | 선두 " + frontrunner + " | 내 지지 " + stance + "(" + weight_txt + ")"' },

    { id: 'bond_known', label: '아는 얼굴',
      expr: `(${CAST_ALL.map(([id]) => `(b_${id} != 0 ? 1 : 0)`).join(' + ')}) + "/${CAST_ALL.length}"` },

    // ── 고용 ──
    // 메이드도 수녀도 저절로 나타나지 않는다. 명성이 문을 열고 금화가 값을 치른다.
    // 이게 있어야 fame이 인구 증가 말고도 쓸 데가 생기고, "왜 돈을 모으는가"에 답이 선다.
    ...TIER.map(([k, , base, , wage]) => [
      { id: `fee_${k}`, expr: hireCost(base) },
      { id: `wage_${k}`, expr: hireWage(wage) },
    ]).flat(),
    { id: 'payroll', label: '봉급 총액', expr: 'sum(corps)' },
    // 직무 효과치 (P3) — 앉은 사람의 등급×특기 승수. 떠난 사람(corps에서 빠짐)은 0이 된다:
    // sum(corps, 이름)은 그 사람 봉급 줄이 있을 때만 양수라 "아직 고용 중" 검사로 쓴다.
    // 자리가 비면('없음') 0. 값 범위 0~4 (E 주특기 4) — 쓰는 쪽 공식이 알아서 환산한다.
    ...DUTY.map(([k, label]) => ({
      id: `d_${k}`,
      expr: '(' + HIRE.reduceRight(
        (acc, [tail, name, , rank]) => `duty_${k} == ${JSON.stringify(name)}`
          + ` ? (sum(corps, ${JSON.stringify(name)}) > 0 ? ${dutyPower(tail, rank, k)} : 0) : (${acc})`,
        '0')
        + `) + (adere_duty == ${JSON.stringify(label)} and ally == "아데레" ? ${ADERE_POWER(label)} : 0)`,
    })),
    // 대기조 — 고용은 했는데 직무가 없는 이들. 저택이 윤택해진다 (3명당 사기 +1/일, 최대 +2).
    // 6칸에 15명이면 태반이 놀게 되는데, 노는 손이 0의 가치면 고용 자체가 벌이 된다 —
    // 붕 뜨는 대신 "시중"이라는 낮고 넓은 보너스로 받는다 (하렘 플레이의 기계적 등가물).
    { id: 'duty_seated',
      expr: DUTY.map(([k]) => `(duty_${k} != "없음" and sum(corps, duty_${k}) > 0 ? 1 : 0)`).join(' + ') },
    { id: 'duty_idle', label: '대기', expr: 'max(0, count(corps) - duty_seated)', format: '{v}명' },
    // 배치 한 줄 — 프롬프트·인물 대장용. 아무도 없으면 "없음" (bond_txt와 같은 2단 패턴).
    // 떠난 사람(corps에서 빠짐)은 줄에서도 뺀다 — 효과는 이미 0인데 이름만 남으면 프롬프트가 거짓말한다.
    { id: 'duty_raw', expr: DUTY.map(([k, label]) =>
      `(duty_${k} == "없음" or sum(corps, duty_${k}) <= 0 ? "" : "${label} " + duty_${k} + "  ")`).join(' + ')
      + ' + (adere_duty == "없음" or ally != "아데레" ? "" : adere_duty + " 아데레  ")' },
    { id: 'duty_line', label: '배치', expr: 'duty_raw == "" ? "없음" : duty_raw' },
    { id: 'hire_open', label: '부를 수 있는 등급',
      expr: TIER.slice().reverse().reduceRight(
        (acc, [, label, , gate]) => `fame >= ${gate} ? ${JSON.stringify(label + '까지')} : (${acc})`,
        '"아무도"') },
    // 몸값과 봉급을 함께 보여 준다 — 둘 중 무거운 쪽이 봉급이라 나란히 놔야 판단이 선다
    { id: 'hire_txt', label: '몸값',
      expr: TIER.map(([k, label, , gate]) => {
        const one = `${JSON.stringify((gate === 0 ? '' : ' · ') + label + ' ')} + fee_${k} + "(일 " + wage_${k} + ")"`;
        return gate === 0 ? one : `(fame >= ${gate} ? ${one} : "")`;
      }).join(' + ') },
    { id: 'retinue', label: '사람', expr: 'count(staff) + 1', format: '{v}명' },
    { id: 'appt_txt', label: '예정',
      expr: 'appt == "" ? "없음" : (appt_in <= 0 ? appt + " — 오늘" : appt + " — " + appt_in + "일 뒤")' },

    // ── 노동력: 총 → 가용 → 배치 ──
    // 노인·여자·부상병이 태반이라 처음엔 절반도 일을 못 한다. 보건이 오르면 나아진다.
    // ── 지은 것이 곧 수치다 ──
    // 예전엔 arable이 AI가 눈대중으로 밀던 정수였다. 이제 밭 목록의 합이라 서사와 어긋날 수가 없고,
    // 유저가 /경작지- 로 하나 빼면 수확이 바로 준다. 상한 12는 수확 공식이 견디는 범위라 남긴다 —
    // 탐사로 개간지를 찾으면 그만큼만 넓어진다(arable_cap, §16: 땅은 무한하지 않다).
    { id: 'arable', label: '경작 적성', expr: 'max(0, min(arable_cap, sum(farms)) - blight)' },
    { id: 'farm_txt', label: '경작지 상태',
      expr: '(blight > 0 ? "적성 " + arable + " — 밭이 상했다(-" + blight + ", " + max(0, blight_until - day) + "일 뒤 아묾)" : "적성 " + arable)'
        + ' + (dis_farm < 1 ? " · " + disaster + "(수확 -" + round((1 - dis_farm) * 100) + "%)" : "")' },
    { id: 'extract', label: '자원지 산출', expr: 'sum(sites)' },
    // 인구 상한. 이게 없으면 "마을을 늘려야 한다"는 동기가 서사에 안 생긴다.
    { id: 'cap', label: '수용 한계', expr: 'sum(houses)', format: '{v}명' },
    { id: 'crowd', label: '수용률', expr: 'round(pop * 100 / max(1, cap))' },
    { id: 'crowd_txt', label: '거처',
      expr: scale('crowd', [[130, '터져 나감'], [105, '포화 — 더 못 받는다'], [85, '빠듯함'], [55, '여유'], [0, '텅 빔']]) },

    { id: 'able', label: '가용 노동력', expr: 'round(pop * (0.38 + health * 0.0035))', format: '{v}명' },
    { id: 'farm_men', label: '경작', expr: `round(able * (${share(1)}))`, format: '{v}명' },
    // 담당자(建·探)가 이끌면 실질 인력이 는다 — d_* × 2명 몫 (P3)
    { id: 'build_men', label: '건설', expr: `round(able * (${share(2)})) + round(d_build * 2)`, format: '{v}명' },
    { id: 'guard_men', label: '경비', expr: `round(able * (${share(3)}))`, format: '{v}명' },
    { id: 'scout_men', label: '탐사', expr: `round(able * (${share(4)})) + round(d_scout * 2)`, format: '{v}명' },
    // 먹이고 재운 정도가 곧 능률. "식량 쓰고 쉬면 게이지가 찬다"를 미시관리 없이 흡수한다.
    { id: 'efficiency', label: '능률', expr: 'clamp(35 + health * 0.45 + morale * 0.2, 20, 100)' },

    // 날씨·계절이 이제 enum이라 수치에 물릴 수 있다. text였으면 불가능했던 연결이다.
    { id: 'weather_farm', label: '날씨 영향(경작)',
      expr: 'weather == "⛈폭풍우" ? 0.55 : (weather == "🥶한파" or weather == "❄️눈" ? 0.6'
        + ' : (weather == "🔥폭염" ? 0.75 : (weather == "🌧비" ? 1.1 : (weather == "☀️맑음" ? 1.05 : 0.95))))' },
    { id: 'season_farm', label: '계절 영향',
      expr: 'season == "⛄겨울" ? 0.4 : (season == "🍂가을" ? 1.35 : (season == "🌻여름" ? 1.05 : 0.85))' },
    { id: 'weather_water', label: '날씨 영향(취수)',
      expr: 'weather == "🌧비" or weather == "⛈폭풍우" ? 1.35 : (weather == "🔥폭염" ? 0.8 : 1)' },
    // 재해가 수급을 친다 (§14-6 이름값) — 옛 판의 가뭄은 이름만 가뭄이었다(사기 −2/일뿐, 물도 소출도 그대로).
    //   가뭄: 밭 ×0.6 · 강에서 길어 오는 물 ×0.5 · 우물 ×0.8 — 우물이 곧 가뭄 보험이다(가뭄 자체도 우물이 적어야 온다).
    //   들불: 불을 끊는 동안 일손이 밭에 없다 ×0.8.
    { id: 'dis_farm', label: '재해 영향(경작)', expr: 'disaster == "가뭄" ? 0.6 : (disaster == "들불" ? 0.8 : 1)' },

    // ── 수급: 이게 이 봇의 심장. AI가 절대 손으로 계산하면 안 되는 부분 ──
    { id: 'harvest', label: '일 수확',
      expr: 'round((farm_men * (2.2 + arable * 0.55) + scout_men * 1.2) * efficiency * 0.01 * weather_farm * season_farm * dis_farm)' },
    { id: 'draw_water', label: '일 취수',
      expr: 'round((wells * 60 * efficiency * 0.01 * (disaster == "가뭄" ? 0.8 : 1) + pop * 0.9 * (disaster == "가뭄" ? 0.5 : 1)) * weather_water)' },
    // 가사 담당이 곳간 낭비를 줄인다 (라라의 빙결 보존이 대표 서사) — E 주특기 기준 -6/일.
    // 배급 절약은 25% 절감 — 대신 onTurn에서 사기·보건이 매일 샌다 (버튼의 대가).
    { id: 'eaten', label: '일 소비', expr: 'max(0, round((pop + army) * (rations == "절약" ? 0.75 : 1)) - round(d_home * 1.5))' },

    // ── 수입 ──
    // 계약 목록은 금화만 나른다. 그래서 "밀 수입 -15"를 계약에 적으면 돈만 나가고 밀은 안 들어왔다.
    // 이 목록은 반대다 — 물건이 들어오고 값은 시스템이 매긴다. 한 줄이 둘을 다 한다.
    // sum()의 필터가 부분일치라 항목에 "식량"/"식수"가 들어 있으면 알아서 갈린다.
    //
    // ⚠ 길이 막히면 0이 된다. 이게 이 구조의 핵심이다 —
    //   밀을 사다 먹던 영지는 강이 어는 순간 기근을 맞는다. 랜덤 사건 다섯 개가 여기서 무게를 얻는다.
    { id: 'sup_food', label: '식량 유입', expr: 'route == "없음" ? sum(supply, "식량") : 0' },
    { id: 'sup_water', label: '식수 유입', expr: 'route == "없음" ? sum(supply, "식수") : 0' },
    // 팔 땐 0.5, 살 땐 0.8. 상인이 떼 가는 몫이고, 자급이 교역보다 낫다는 게 숫자로 성립한다.
    { id: 'import_cost', label: '수입 대금', expr: 'round(sup_food * 0.8 + sup_water * 0.5)' },

    // 자체 생산과 총 수지를 갈라 둔다. 사 온 곡식을 되팔아 손해 보는 고리가 생기지 않게 —
    // 0.8에 사서 0.5에 파는 걸 시스템이 자동으로 해 버리면 금고가 조용히 샌다.
    { id: 'grown', label: '자체 생산 수지', expr: 'harvest - eaten' },
    { id: 'drawn', label: '자체 취수 수지', expr: 'draw_water - eaten' },
    { id: 'surplus', label: '식량 수지', expr: 'grown + sup_food' },
    { id: 'water_bal', label: '식수 수지', expr: 'drawn + sup_water' },
    { id: 'food_days', label: '식량 잔여', expr: 'surplus >= 0 ? 99 : floor(food / max(1, 0 - surplus))' },
    { id: 'water_days', label: '식수 잔여', expr: 'water_bal >= 0 ? 99 : floor(water / max(1, 0 - water_bal))' },

    // ── 재정: 지속 수입은 세 갈래다 ──
    // ① 인구세 — 사람이 곧 세원이라 인구를 늘리는 게 곧 재정 성장이 된다.
    //    단 성난 땅에서는 안 걷힌다. 민심 관리가 숫자로 보상받는 지점.
    { id: 'tax_mult', label: '징세 효율', expr: 'clamp(0.3 + morale * 0.006 + (100 - unrest) * 0.002, 0.2, 1.15)' },
    { id: 'tax', label: '인구세', expr: 'round(pop * 0.2 * tax_mult)' },
    // ② 잉여 판매 — 남는 곡식은 돈이 된다. 농사에 재정적 의미가 생긴다.
    { id: 'sold', label: '잉여 판매', expr: 'grown > 0 ? round(grown * 0.5) : 0' },
    // ③ 계약·시설 — 서사가 만든 것. 여기만 AI 관할이고, 매일 더하는 건 시스템이 한다.
    { id: 'deals', label: '계약 수입', expr: 'sum(contracts)' },
    // 길이 막히면 짐이 안 움직인다. 계약서가 살아 있어도 들어오는 건 절반 아래다 —
    // 계약을 지우지 않는 게 중요하다. 길이 뚫리면 그대로 되살아나야 하니까.
    { id: 'deals_net', label: '실수령 계약', expr: 'route == "없음" ? deals : round(deals * 0.4)' },
    // ④ 길드 (§14) — 모험가가 쓰고 가는 돈(여관·술집·수리) / 도적 통행세 — 계약 짐수레가 뜯기는 몫 (도적 100이면 절반)
    // ⑤ 특산품 (§16) — 탐사로 찾고 서사가 캐기 시작한 것. 값은 시스템이 매긴다(보조가 숫자를 안 적는다 — 자원지와 가르는 선)
    { id: 'income', label: '일 수입', expr: 'tax + sold + deals_net + extract + spec_income + guild_income - bandit_toll' },
    { id: 'guild_income', label: '길드 수입', expr: 'guild <= 0 ? 0 : guild * 2 + round(adv_n * 0.3)' },
    { id: 'bandit_toll', label: '도적 통행세', expr: 'round(max(0, deals_net) * bandits / 200)' },
    { id: 'route_txt', label: '길',
      expr: 'route == "없음" ? "모두 열림" : route + " 막힘 (" + route_days + "일)"' },
    // 군대는 공짜가 아니다. 식량만 먹던 army에 급료가 붙는다.
    { id: 'upkeep', label: '일 지출', expr: 'round(army * 1.2) + round(pop * 0.05) + payroll + import_cost + tithe_amt' },
    { id: 'net_gold', label: '재정 수지', expr: 'income - upkeep' },
    // 세납일에 바칠 액수 — 이것도 AI가 어림잡을 게 아니라 시스템이 정한다.
    { id: 'tribute', label: '세납액', expr: 'round(pop * 1.5 + fame * 2 + 30)' },
    { id: 'gold_txt', label: '재정 사정',
      expr: 'net_gold < 0 and gold <= 0 ? "빈 금고 — 급료가 밀린다"'
        + ' : (net_gold < 0 ? "축내는 중" : (net_gold > 0 ? "쌓이는 중" : "겨우 맞는다"))' },

    // ── 흘러드는 사람들 · 모험가 길드 (§14) ──
    // 하루 유입 — "여기 가면 살 수 있다"(명성)가 끌어당기고 잉여가 소문을 키운다. 리얼리티는 갈 곳 없는 이가 더 많다.
    //   남쪽 가도가 막히면 아무도 못 온다(유일한 입구). 명성 25마다 +1 → 중반(명성 50·잉여) 하루 3명 = 한 달 90명.
    //   과밀이면 발길이 준다 — 거처 단계(crowd_txt) 그대로: 포화(105%↑) 절반, 터져 나감(130%↑) 끊김.
    //   ⚠ 이게 없으면 받아들임이 한 해 만에 수용 120에 주민 1080이 됐다 (수확이 일손에 비례해 먹을 게 모자라지 않으므로).
    { id: 'drift_rate', label: '하루 유입',
      expr: 'route == "남 가도" or fame < 5 or crowd >= 130 ? 0'
        + ' : floor((floor(fame / 25) + (surplus > 4 ? 1 : 0) + (hardship >= 60 ? 1 : 0)) / (crowd >= 105 ? 2 : 1))' },
    { id: 'gate_txt', label: '관문',
      expr: '(drifters > 0 ? drifters + "명 대기" : "조용함") + " — 방침 " + drift_policy' },
    // 모험가 수 — 길드 규모 + 사냥감(몬스터 위협·도적 현상금)이 사람을 부른다
    { id: 'adv_n', label: '모험가', expr: 'guild <= 0 ? 0 : guild * 8 + round(threat / 8) + round(bandits / 10)' },
    { id: 'guild_txt', label: '길드',
      expr: 'guild <= 0 ? "없음" : (guild == 1 ? "연락소" : (guild == 2 ? "지부" : "큰 지부")) + " · 모험가 " + adv_n + "명"' },
    { id: 'bounty_cost', label: '현상금', expr: '40 + guild * 20' },
    { id: 'bandit_txt', label: '도적',
      expr: scale('bandits', [[70, '횡행 — 소굴이 있다'], [40, '출몰 — 길이 위험하다'], [15, '소문이 돈다'], [0, '잠잠함']]) },
    // ⑤ 탐낼 거리 (§14-5) — 밖에서 보이는 이 땅의 값. 도적도 몬스터도 털 것이 있는 곳으로 온다.
    //   세운 것(거처·밭·우물·새로 지은 인프라·길드·예배당) + 오가는 돈(계약·자원지) + 쌓인 것(곳간·금고, 각 10까지).
    //   쌓인 것은 작게 — 곳간은 일손만큼 불어나서(경제 미결) 크게 두면 아무것도 안 지은 판이 곡식만으로 눈에 띈다. 유저 기준은 "시설".
    //   인프라는 이름뿐이라 폐허도 한 줄로 센다 — 그래서 개막 네 줄을 빼고 "새로 선 것"만 센다.
    //   프리셋 개막: 희망 42 · 보통 28 · 리얼리티 9. 거처 400·밭 12·우물 3·인프라 열 줄이면 100에 닿는다.
    { id: 'lure', label: '탐낼 거리',
      expr: 'clamp(round(cap * 0.12 + min(arable_cap, sum(farms)) * 1.5 + wells * 3 + max(0, count(infra) - 4) * 3'
        + ' + max(0, sum(sites)) * 0.5 + spec_income * 0.5 + max(0, deals) * 0.4 + guild * 4 + chapel * 3'
        + ' + min(max(food, 0), 6000) / 600 + min(max(gold, 0), 5000) / 500), 0, 100)' },
    { id: 'lure_txt', label: '눈길',
      expr: scale('lure', [[70, '노리는 눈이 많다'], [45, '눈에 띈다'], [20, '지나가다 볼 만하다'], [0, '털 것이 없다']]) },
    // 위협이 따라가는 곳 — 같은 값이어도 시련이 셀수록 더 많이 끈다 (희망 ×0.55 · 보통 ×0.73 · 리얼리티 ×1.0)
    //   알려진 둥지는 세력 × 2를 얹는다 (§16) — 치우지 않은 둥지가 곧 습격이 오는 자리다. 치우면 목표가 내려가 위협도 따라 내려간다
    { id: 'threat_goal', label: '위협이 향하는 곳', expr: 'clamp(round(lure * (0.5 + hardship * 0.005)) + lair_sum * 2, 0, 100)' },
    { id: 'threat_n', label: '외부 위협(표시)', expr: 'round(threat)' },

    // ── 표시용 척도: 지금 쓰던 말투 그대로 ──
    { id: 'morale_txt', label: '사기',
      expr: scale('morale', [[80, '드높음'], [60, '견실함'], [40, '보통'], [25, '흔들림'], [10, '불안'], [0, '절망']]) },
    { id: 'health_txt', label: '보건',
      expr: scale('health', [[80, '양호'], [60, '무난함'], [40, '보통'], [25, '나쁨'], [0, '열악함']]) },
    { id: 'labor_txt', label: '노동력',
      expr: scale('able', [[300, '풍부'], [150, '넉넉함'], [80, '보통'], [40, '부족'], [15, '태부족'], [0, '없음']]) },
    { id: 'army_txt', label: '군사',
      expr: scale('army', [[200, '강건'], [80, '상당함'], [30, '미약'], [10, '이름뿐'], [0, '없음']]) },
    { id: 'sec_out_txt', label: '외부보안',
      expr: scale('threat', [[75, '매우 취약'], [55, '취약'], [35, '불안'], [15, '보통'], [0, '안정']]) },
    { id: 'sec_in_txt', label: '내부보안',
      expr: scale('unrest', [[75, '매우 취약'], [55, '취약'], [35, '불안'], [15, '보통'], [0, '안정']]) },
    { id: 'fame_txt', label: '명성',
      expr: scale('fame', [[80, '드높음'], [55, '알려짐'], [30, '들리는 정도'], [10, '미미함'], [0, '무명']]) },
    // 어느 프리셋으로 시작했는지 200턴 뒤에도 알아볼 수 있게. 프롬프트엔 안 싣는다 — AI가 알 일이 아니다.
    { id: 'diff_txt', label: '난이도',
      expr: `(${scale('hardship', [[75, '가혹'], [45, '보통'], [0, '온건']])})`
        + ' + " (시련 " + hardship + " · 시세 " + hire_mult + "%)"' },

    // ── 이웃 ──
    ...NEIGH.map(([id]) => ({ id: `${id}_txt`, expr: scale(id, REL_STEPS) })),
    // 지도 한 줄. 이름 · 거리 · 저쪽의 인식이 한 덩어리로 붙어 나간다.
    // 로어북 지도 항목을 상시로 켜 두는 것보다 짧고, 무엇보다 이건 낡지 않는다.
    { id: 'neighbors', label: '이웃',
      expr: NEIGH.map(([id, dir, name, dist]) =>
        `${JSON.stringify(`${dir} ${name} ${dist} `)} + ${id}_txt`).join(' + " | " + ') },
    { id: 'rel_top', label: '가장 아는 쪽',
      expr: `max(max(max(rel_n, rel_e), max(rel_s, rel_w)), rel_cap)` },

    // ── 광휘회 (§14-3) ──
    { id: 'rel_ch_txt', label: '교단의 시선', expr: scale('rel_ch', CH_STEPS) },
    { id: 'chapel_txt', label: '예배당',
      expr: 'chapel >= 2 ? "광휘회 분원" : (chapel == 1 ? "다시 선 예배당" : (chapel_at > 0 ? "다시 짓는 중 (" + max(0, chapel_at - day) + "일)" : "폐허"))' },
    { id: 'sis_n', label: '머무는 자매', expr: SISTERS.map((n) => `(sum(corps, ${JSON.stringify(n)}) > 0 ? 1 : 0)`).join(' + '), format: '{v}명' },
    // 교단은 제 눈으로 사람을 보낸다 — 아카데미 문턱(명성)과 별개로. 오지엔 신참이 신심을 증명하러 온다 [원본]
    { id: 'sis_open', label: '교단이 보내는 자매',
      expr: `rel_ch >= 45 ? "${SISTERS.join('·')}까지" : (rel_ch >= 25 ? "${SISTERS.slice(0, 2).join('·')}까지" : "${SISTERS[0]}(신참)만 — 오지는 신참이 신심을 증명하는 자리다")` },
    // 십일조 — 그날 수입의 1할·2할. 지출에 붙는다(upkeep). 수입이 없는 날은 없다
    { id: 'tithe_amt', label: '십일조', expr: 'tithe == "바치지 않음" ? 0 : round(max(0, income) * (tithe == "2할" ? 0.2 : 0.1))' },
    // 교단의 시선이 저절로 움직이는 폭(하루) [초안]. 예배당을 세워 놓고 십일조를 안 내면 식는다 — 교구가 제 몫을 기다린다.
    //   식는 건 장부(10)까지 — 괘씸한 것과 잊은 것은 다르다 (한 해 두면 "모름"까지 떨어지던 것)
    { id: 'ch_drift',
      expr: '(rel_ch < 70 ? (tithe == "2할" ? 0.25 : (tithe == "1할" ? 0.1 : 0)) + sis_n * 0.05 + chapel * 0.05 : 0)'
        + ' - (chapel >= 1 and tithe == "바치지 않음" and rel_ch > 10 ? 0.1 : 0)' },
    { id: 'chapel_cost', label: '예배당 재건비', expr: 'round(400 * hire_mult / 100)' },
    { id: 'chapel_days', label: '예배당 공기', expr: 'clamp(36 - build_men * 2, 10, 36)' },
    // 열병 구호 헌금 — 광휘회는 이 나라의 유일한 의사다 [원본]. 머무는 자매가 있으면 덜 청한다
    { id: 'plague_cost', label: '구호 헌금', expr: 'max(50, round(100 + pop * 1.5) - sis_n * 50)' },
    // 주교가 볼 것 — 앓는 이를 어떻게 두었나 · 영주가 무엇을 감추나 · 자매 · 분원. **돈은 없다**: 그녀의 인정은 살 수 없다 [원본].
    // 숨김이 -2로 제일 무겁다 — "빛을 피해 숨는 것이 첫째 죄" [원본 베아트릭스]. 중립은 숨김이 아니다(감출 편이 없다).
    { id: 'bish_care', expr: 'health >= 50 ? 1 : (health < 30 ? -1 : 0)' },
    { id: 'bish_truth', expr: 'stance != "중립" and exposed < 40 ? -2 : 0' },
    { id: 'bish_score', label: '주교의 판단', expr: 'bish_care + bish_truth + (sis_n > 0 ? 1 : 0) + (chapel >= 2 ? 1 : 0)' },
    { id: 'bish_txt', label: '주교가 볼 것',
      expr: '"앓는 이 " + (bish_care > 0 ? "잘 돌봄" : (bish_care < 0 ? "버려짐" : "그럭저럭"))'
        + ' + " · 영주의 속 " + (bish_truth < 0 ? "감춘 편이 있다(" + stance + ")" : "감출 것이 없다")'
        + ' + " · 자매 " + (sis_n > 0 ? sis_n + "명 머묾" : "없음") + " · 예배당 " + chapel_txt' },
    { id: 'bishop_txt', label: '주교',
      expr: 'bishop_at > 0 ? (bishop_at - day <= 0 ? "오늘 온다" : (bishop_at - day) + "일 뒤 온다") : "오는 길이 아니다"' },
    { id: 'bish_in', expr: 'bishop_at - day <= 0 ? "today" : "in " + (bishop_at - day) + " days"' },
    // ── 혼담 (§14-4) ──
    { id: 'suit_label', expr: SUITORS.reduceRight((acc, s) => `suit == "${s.k}" ? "${s.label}" : (${acc})`, '"없음"') },
    { id: 'spouse_label', expr: SUITORS.reduceRight((acc, s) => `spouse == "${s.k}" ? "${s.label}" : (${acc})`, '"없음"') },
    { id: 'suit_txt', label: '청혼',
      expr: 'suit == "없음" ? "없음" : suit_label + " — 답을 기다린다 (" + max(0, suit_until - day) + "일 뒤 답을 들으러 온다)"' },
    { id: 'spouse_txt', label: '배필',
      expr: 'spouse == "없음" ? "없음" : spouse_label + (wed_at > 0 ? " — 혼약, 혼례 " + (wed_at - day <= 0 ? "오늘" : (wed_at - day) + "일 뒤") : " — 혼인")' },
    { id: 'ch_txt', label: '광휘회',
      expr: 'rel_ch_txt + " · 예배당 " + chapel_txt + " · 십일조 " + tithe + (tithe_amt > 0 ? "(" + tithe_amt + "/일)" : "")'
        + ' + " · 자매 " + sis_n + "명" + (bishop_at > 0 ? " · 주교 " + bishop_txt : "")' },
    { id: 'food_txt', label: '식량 사정',
      expr: 'food <= 0 ? "바닥 — 오늘 굶는다" : (food_days <= 3 ? "사흘치도 없다" : (surplus >= 0 ? "자급된다" : "축내는 중"))' },
    { id: 'water_txt', label: '식수 사정',
      expr: 'water <= 0 ? "바닥 — 오늘 마실 물이 없다" : (water_days <= 3 ? "사흘치도 없다" : (water_bal >= 0 ? "자급된다" : "축내는 중"))' },
    { id: 'phase', label: '국면',
      expr: 'pop >= 400 ? "번성" : (pop >= 220 ? "성장" : (grown > 0 and drawn > 0 ? "자립" : "연명"))' },
  ],

  // ── 매 턴 자동 정산. AI는 이 계산에 손대지 않는다 ──
  rules: {
    onTurn: [
      // 반드시 첫 규칙: 시계 거울 동기화. 시계 소비(⑤.5)가 onTurn(⑥)보다 먼저라 elapsed는
      // 이미 이 턴이 끝나는 날이고, 여기서 day에 비추면 아래 모든 규칙(expire·span)이 그걸 본다.
      // 구세이브의 옛 day 값도 이 줄이 첫 턴에 새 시계로 스냅한다.
      { set: 'day', expr: 'elapsed' },
      // 기한이 다한 계약부터 턴다. 정산보다 먼저여야 끝난 계약이 하루치를 더 받아 가지 않는다.
      // 기준은 그냥 'day' — 위 동기화 덕에 이미 이 턴이 끝나는 날이다 (옛 'day + span' 보정 불요).
      { list: 'contracts', expire: 'day' },
      // 공사 완공 (P4-2) — 완공일이 지난 항목이 목록에서 내려간다. "무엇이 완성됐나"의 통지는
      // 아래 proj_done 이벤트 몫 (onTurn ⑥ → 조건 이벤트 ⑦ 순서라 같은 턴에 감지된다).
      { list: 'projects', expire: 'day' },
      // 빚·약속 — 기한은 세되 지우지 않는다 (v1.13.1 keepOverdue, 2026-09-27). 약속은 이행·파기 전엔 안 사라지는 게 설계라
      // 만료 규칙을 일부러 안 달았는데, 그러면 `@+30`이 굳지 않아 상태창·프롬프트에 "(30일)"이 영영 멈춰 있었다.
      // 이제 같은 시계로 굳고 줄어들며, 지나면 "(지남)"으로 남아 서사가 독촉·파기를 쓸 거리가 된다.
      { list: 'favors', expire: 'day', keepOverdue: true },
      // ── 맡은 청원 (§14-2) ── 이행과 기한 넘김을 **개수 차**로 가른다. 보조가 지운 줄(⑤ 보조 델타)은 여기 오기 전에 이미 빠져 있고
      //   (= 이행), 기한 넘긴 줄은 바로 아래 expire가 떨군다 (= 실망). expire 앞뒤로 세면 둘이 안 섞인다 — 사례 0짜리 청원도.
      //   pet_n은 지난 정산의 개수이고 [수락]·[취소] 버튼이 같이 움직인다(청원함 accept/cancel) — 패널이 넣고 뺀 건 이행이 아니다.
      { set: 'pet_kept', expr: 'max(pet_n - count(petitions), 0)' },
      { set: 'gold', expr: 'gold + (pet_kept > 0 ? pet_pay : 0)' },   // 지운 줄 없이 적힌 사례는 안 준다 (지어낸 수입 차단)
      { set: 'pet_pay', expr: '0' },
      { set: 'pet_lost', expr: 'count(petitions)' },
      { list: 'petitions', expire: 'day' },
      { set: 'pet_lost', expr: 'pet_lost - count(petitions)' },
      // 말을 지킨 영주 / 잊은 영주 — 명성은 소문, 사기는 영지민이 보는 얼굴 [초안]
      { set: 'fame', expr: 'clamp(fame + pet_kept - pet_lost * 3, 0, 100)' },
      { set: 'morale', expr: 'clamp(morale + pet_kept - pet_lost * 2, 0, 100)' },
      { set: 'pet_n', expr: 'count(petitions)' },
      // ── 광휘회 (§14-3) ── 교단의 시선이 십일조·자매·예배당만큼 흐른다 (ch_drift). 십일조 돈은 지출(upkeep)이 이미 뺐다
      { set: 'rel_ch', expr: 'clamp(rel_ch + ch_drift * span, 0, 100)' },
      // ── 혼인한 가문 (§14-4) ── 차지한 쪽은 이 남작을 제 사람으로 센다 — 그 가문의 인식은 50(거래 상대↑) 밑으로 안 떨어진다
      ...RELS.map((rv) => {
        const ks = SUITORS.filter((s) => s.rel === rv).map((s) => `spouse == "${s.k}"`);
        return { set: rv, expr: `(${ks.join(' or ')}) and wed_at == 0 ? max(${rv}, 50) : ${rv}` };
      }),
      // ── 흘러드는 사람들 (§14) ── 도착 → 관문 방침대로 들이기·떠나보내기 → 떠난 이의 일부가 도적으로.
      // 식량 정산(아래 lack_*·food)보다 먼저 — 오늘 들어온 입도 오늘 먹는다.
      { set: 'drifters', expr: 'min(400, drifters + drift_rate * span)' },
      // 가려 받음 = 빈 잠자리만큼 (거처를 지어야 더 받는다)
      { set: 'drift_adm', expr: 'drift_policy == "받아들임" ? drifters : (drift_policy == "가려 받음" ? min(drifters, max(0, cap - pop)) : 0)' },
      // 돌려보냄 = 남은 이 전부가 떠난다 / 가려 받음 = 못 들어간 이 중 하루 10%가 기다리다 떠난다
      { set: 'drift_out', expr: 'drift_policy == "돌려보냄" ? drifters - drift_adm : round((drifters - drift_adm) * min(1, 0.1 * span))' },
      { set: 'pop', expr: 'pop + drift_adm' },
      { set: 'drifters', expr: 'drifters - drift_adm - drift_out' },
      // 새 얼굴은 마찰을 부른다 — 들인 열 명마다 불안 +1 (거처가 모자라면 아래 unrest 정산의 pop > cap이 또 민다)
      { set: 'unrest', expr: 'clamp(unrest + floor(drift_adm / 10), 0, 100)' },
      // 도적 — 갈 곳 없이 떠난 이의 일부가 길 위로(길드가 있으면 칼 든 이들이 모험가로 빠져 덜 간다) + 전후의 바탕(시련)
      //   − 경비·상비군이 매일 깎는다: 경비 15·상비군 0이면 하루 0.75, 상비군 30이면 1.75. 가만두면 저절로 잦아든다.
      { set: 'bandits', expr: 'clamp(bandits + drift_out * (0.3 - guild * 0.07) + (hardship * 0.004 - 0.5 - (guard_men + army * 2) / 60) * span, 0, 100)' },
      // 위협 (§14-5) — 하루 0.5씩 탐낼 거리가 정한 곳으로. 몬스터가 올려 놓은 것도, 현상금이 깎은 것도 이 줄이 되돌린다
      //   (옛 판은 위협을 내리는 길이 현상금뿐이라 리얼리티가 한 해 만에 100에 붙었다 — 몬스터가 위협을 올려 다시 몬스터를 불렀다)
      { set: 'threat', expr: 'clamp(threat + clamp(threat_goal - threat, -0.5 * span, 0.5 * span), 0, 100)' },
      // ⚠ 아래 정산은 전부 span배(=흐른 날수)로 몰아서 이뤄진다.
      //   "사흘 뒤"로 넘어갔으면 사흘치 곡식이 사라져야 서사와 수치가 안 어긋난다.
      // 빈 날 세기는 재고를 깎기 **전에** — 깎은 뒤엔 "언제 비었나"를 알 수 없다 (lackDays 주석 참고).
      { set: 'lack_food', expr: lackDays('food', 'surplus') },
      { set: 'lack_water', expr: lackDays('water', 'water_bal') },
      { set: 'lack_gold', expr: lackDays('gold', 'net_gold') },
      { set: 'food', expr: 'max(0, food + surplus * span)' },
      { set: 'water', expr: 'max(0, water + water_bal * span)' },
      { set: 'gold', expr: 'max(0, gold + net_gold * span)' },
      // 굶거나 목마르면 무너지고, 곳간이 있는 동안은 천천히 회복된다.
      // (잉여가 나야 회복되게 짜면 교착이다 — 보건이 낮아 잉여가 안 나는데 잉여가 없어 보건도 안 오른다)
      // 의무·가사 담당의 회복 보정 (P3) — E 주특기 기준 +2/일. 굶는 날의 -7은 못 이긴다 (의도).
      // 배급 절약(P4)은 사기·보건을 매일 1씩 깎는다 — 소비 25% 절감의 대가.
      // 굶은 날(곳간·물 둘 중 하나라도 빈 날)만 -7, 나머지 날은 회복 — 둘 다 뒤꼬리 구간이라 합집합은 큰 쪽이다.
      { set: 'health', expr: 'clamp(health - 7 * max(lack_food, lack_water) + (surplus > 0 ? 2 : 1) * (span - max(lack_food, lack_water))'
        + ' + (round(d_care * 0.5) + (chapel >= 2 ? 1 : 0) - (rations == "절약" ? 1 : 0)) * span, 0, 100)' },   // 분원 = 앓는 이를 들이는 방 (§14-3)
      { set: 'morale', expr: 'clamp(morale - 6 * lack_food + (span - lack_food) + (round(d_home * 0.5) + min(floor(duty_idle / 3), 2)'
        + ' - (rations == "절약" ? 1 : 0) - (unrest >= 55 ? 3 : 0) - (disaster != "" ? 2 : 0)) * span, 0, 100)' },
      // 사람이 늘수록 경비가 더 필요하다 — 성장이 곧 새 문제
      // 급료를 못 준 병사가 얌전할 리 없다 — 군대를 키우는 데 재정이 물린다
      // 호위 담당은 경비 인력 몫으로(d_guard×2명), 행정 담당은 회복 보정으로 (P3)
      { set: 'unrest', expr: 'clamp(unrest + ((guard_men + army + d_guard * 2 < round(pop * 0.10) ? 2 : -3)'
        + ' + (pop > cap ? 3 : 0) - round(d_admin * 0.5)) * span'
        + ' + 5 * lack_food + (army > 0 or count(corps) > 0 ? 3 * lack_gold : 0), 0, 100)' },
      // 명성은 "여기 가면 살 수 있다"는 소문
      { set: 'fame', expr: 'clamp(fame + ((surplus > 4 ? 2 : 0) - (unrest >= 60 ? 2 : 0)) * span, 0, 100)' },
      // 굶으면 사람이 줄고, 먹이고 이름이 나면 흘러든다.
      // 인구 변동은 비율이라 열흘치를 한 번에 곱하면 몰살이 된다 — 닷새분까지만 몰아서 친다.
      { set: 'pop', expr: 'max(0, pop + ((surplus > 4 and fame >= 12 and pop < cap ? round(min(surplus * 0.2, 5)) : 0)'
        + ' - (health <= 10 ? round(pop * 0.03) : 0)) * min(span, 5) - round(pop * 0.04) * min(lack_food, 5))' },
      // ── 탐사 진척 (종류별 게이지, 2026-11-07) ──
      // ① 척후 진척(xgain)을 종류별 몫(xs_*)대로 쌓는다 — 지금 훑는 방향에만. 다 나온 종류의 게이지는 0으로(남은 몫은 버린다).
      //   자원·지형은 다음 자리의 띠 배율을 곱한다(가까운 곳 3 · 안쪽 1 · 끝 0.6 — BAND_SPEED).
      //   둥지가 살아 있는 동안 둥지 게이지는 몫이 0이라 멈춰 있다 — 치우면 거기서 다시 찬다.
      // ② 100에 닿은 게이지가 있으면 **그 턴에** 칸(xfind_*)에 적는다 — 같은 턴의 발견 이벤트가 보고 터진다.
      //   칸이 하나라 한 방향에서 한 턴에 하나 — 자원 → 지형 → 둥지 순이고, 밀린 것은 다음 턴에. 척후를 불러들여도 이미 찬 것은 나온다.
      ...EXPLORE.flatMap(([dir, v]) => {
        const k = v.slice(4), on = `explore_dir == ${JSON.stringify(dir)}`;
        const liveR = `res_${k} < ${RES[k].length}`, liveT = `ter_${k} < ${TER[k].length}`;
        return [
          { set: `exr_${k}`, expr: `${liveR} ? min(${GAUGE_MAX}, exr_${k} + (${on} ? xgain * xs_r * ${bandSpeed('r', k)} : 0)) : 0` },
          { set: `ext_${k}`, expr: `${liveT} ? min(${GAUGE_MAX}, ext_${k} + (${on} ? xgain * xs_t * ${bandSpeed('t', k)} : 0)) : 0` },
          { set: `exh_${k}`, expr: `min(${GAUGE_MAX}, exh_${k} + (${on} ? xgain * xs_h : 0))` },
          { set: `xfind_${k}`, expr: `${liveR} and exr_${k} >= 100 ? 110 + res_${k}`
            + ` : (${liveT} and ext_${k} >= 100 ? 120 + ter_${k}`
            + ` : (exh_${k} >= 100 ? (lair_on_${k} ? (${liveR} or ${liveT} ? 0 : 140) : 130) : 0))` },
        ];
      }),
      // 둥지는 두면 자란다 — 하루 1/20 확률로 +1 (며칠을 건너뛰면 그만큼 높게, 스무 날이면 확실히). 천장 LAIR_MAX
      ...EXPLORE.map(([, v]) => {
        const k = v.slice(4);
        return { set: `lair_${k}`, expr: `lair_on_${k} and lair_${k} > 0 and lair_${k} < ${LAIR_MAX} and rand(1, 20) <= span ? lair_${k} + 1 : lair_${k}` };
      }),
      // 가동 특산품은 찾은 수를 못 넘는다 (보조가 앞서 나가도 여기서 깎인다)
      ...EXPLORE.map(([, v]) => ({ set: `resw_${v.slice(4)}`, expr: `min(resw_${v.slice(4)}, res_${v.slice(4)})` })),
      // (day 증가는 사라졌다 — 시계는 엔진이 skip_day 소비로 굴리고, day는 elapsed 별칭이다)
      // 재해는 저절로 끝난다. AI가 "언제 끝났더라"를 기억할 필요가 없다.
      { set: 'disaster_days', expr: 'max(0, disaster_days - span)' },
      { set: 'blight', expr: 'day >= blight_until ? 0 : blight' },   // 그 철이 끝나는 날 한꺼번에 아문다 (§14-6)
      { set: 'disaster', expr: 'disaster_days <= 0 ? "" : disaster' },
      // 길도 같은 방식으로 저절로 뚫린다. 다만 AI가 route를 "없음"으로 바꾸면 그 즉시 열린다 —
      // 도적을 쳐내는 것도 길을 여는 방법이고, 그건 기다리는 것보다 나은 선택이어야 한다.
      { set: 'route_days', expr: 'route == "없음" ? 0 : max(0, route_days - span)' },
      { set: 'route', expr: 'route_days <= 0 ? "없음" : route' },
      // 예정도 마찬가지. 세어 주고, 지난 건 지운다.
      // 줄인 뒤에 지운다 — 0이 된 날은 "오늘"로 한 번 보여 주고 그다음 턴에 사라진다.
      // 며칠을 건너뛰어 예정일을 지나쳐 버렸으면 음수로 떨어뜨리지 않고 0에 세운다.
      // 그래야 "그날이 왔다"가 최소 한 번은 서사에 노출되고 조용히 증발하지 않는다.
      { set: 'appt_in', expr: 'appt == "" ? 0 : (appt_in > 0 and appt_in - span < 0 ? 0 : max(-1, appt_in - span))' },
      { set: 'appt', expr: 'appt_in < 0 ? "" : appt' },
      { set: 'appt_in', expr: 'appt == "" ? 0 : appt_in' },  // 지운 뒤엔 0으로 — AI의 다음 등록이 밀리지 않게
      // ── 계승 다툼 ──
      // 이 판의 심장. 선두는 나머지 둘의 연합에 눌리고 뒤처진 쪽은 동정표를 얻는다.
      // 이게 없으면 한 명이 달아나 다툼이 서너 턴 만에 끝난다.
      // 며칠을 건너뛰어도 궁정은 그만큼 빨리 안 움직인다 — span을 2일까지만 친다.
      { set: 'lead_who', expr: 'pw_cass >= pw_orel and pw_cass >= pw_lili ? "카산드라"'
        + ' : (pw_orel >= pw_lili ? "오렐리아" : "릴리아나")' },
      // ⚠ 합이 지켜져야 한다. 선두 -3 / 나머지 +1로 짰더니 매 턴 1씩 새서
      //   120턴 뒤 셋 다 바닥(8/6/5)이었다. 판세라는 게 없어진다.
      //   선두 -2 / 나머지 각 +1 이면 합이 0이라 셋이 서로를 붙들고 돈다.
      // 내 지지도 같은 이유로 제로섬이다. 내 편에 +2k, 나머지 둘에 각 -k —
      //   한쪽에만 더해 주면 총량이 불어나 결국 셋 다 천장에 붙는다(실측 88/90/91).
      //   k는 무게의 2.5%라 폐허 남작(무게 8)은 k=0, 아무것도 못 움직인다. 그게 맞다.
      ...[['cass', '카산드라'], ['orel', '오렐리아'], ['lili', '릴리아나']].map(([k, name]) => ({
        set: `pw_${k}`,
        expr: `clamp(pw_${k} + ((lead_who == ${JSON.stringify(name)} ? -2 : 1)`
          + ` + (stance == ${JSON.stringify(name)} ? round(my_weight * 0.05)`
          + ` : (stance == "중립" ? 0 : 0 - round(my_weight * 0.025)))) * min(span, 2), 5, 100)`,
      })),
      // 줄을 서면 나머지 둘이 나를 싫어한다 — 단, 알려진 뒤부터다. 아무도 모르는 지지는 아무도 안 미워한다.
      // 중립은 아무도 미워하지 않지만 아무도 밀어주지 않는다.
      // ⚠ 저절로 흐르는 호감에는 바닥과 천장을 따로 둔다. 안 그러면 표명 한 번으로
      //   반대편 둘이 120턴 만에 -50(최저)에 박혀 그 인물들과의 서사가 통째로 죽는다.
      //   줄을 섰다는 사실만으로 갈 수 있는 건 -20까지. 그보다 미워지려면 서사에 이유가 있어야 한다.
      //   호감도 마찬가지로 +40까지만 저절로 오른다 — 진짜 정은 장면에서 얻는 것이다.
      ...[['cassandra', '카산드라'], ['orelia', '오렐리아'], ['liliana', '릴리아나']].map(([id, name]) => ({
        set: `b_${id}`,
        expr: `clamp(b_${id} + (stance == ${JSON.stringify(name)} ? (b_${id} >= 40 ? 0 : 1)`
          + ` : (stance == "중립" or exposed < 40 ? 0 : (b_${id} <= -20 ? 0 : -1))) * min(span, 2), -50, 100)`,
      })),
      // 표명하면 빠르게 알려지고, 중립이면 천천히 잊힌다 — 다만 오래 버티면 그 침묵이 알려진다.
      // 계승 다툼에서 중립은 안전지대가 아니라 유예기간이다.
      { set: 'exposed',
        expr: 'clamp(exposed + (stance == "중립" ? (day >= 60 ? 1 : -2) : 4) * min(span, 2), 0, 100)' },

      // 반드시 마지막. 위 정산이 전부 span(=day - day_prev)을 읽은 뒤에 박자를 당겨야 한다.
      { set: 'day_prev', expr: 'day' },
      // 빈 날 수는 이번 정산 안에서만 뜻이 있다 — 끝에 0으로 돌려 상태에 흔적을 안 남긴다 (진단도 임시 변수로 읽는다)
      { set: 'lack_food', expr: '0' }, { set: 'lack_water', expr: '0' }, { set: 'lack_gold', expr: '0' },
      { set: 'drift_adm', expr: '0' }, { set: 'drift_out', expr: '0' },
    ],
    // ── 발견 (v2, §16) ──
    // 어느 종류의 어느 자리가 열렸는지는 onTurn이 이미 정했다(xfind_* 칸). 여기는 그걸 서사에게 넘기는 자리다.
    // 물건 이름은 여기서 안 정한다 — 계약과 같다. 시스템은 "무엇이 나올 차례"까지, 그게 뭔지는 서사가 짓고 보조가 목록에 옮긴다.
    // 효과는 개수 · 그 게이지에서 100 꺼내기 · 칸 비우기뿐이다(⚠ 칸을 안 비우면 같은 턴에 다음 자리 이벤트가 연달아 터진다 — 변수 블록 ⚠ 참고).
    // 자원·지형: once — 한 자리는 한 번만. 둥지: 정본(방향마다 첫 것 — 북은 둘째까지)은 once, 그 뒤는 몇 번이고.
    events: EXPLORE.flatMap(([dir, ev, place]) => {
      const k = ev.slice(4), v = `xfind_${k}`;
      // 꺼내기 — 100을 넘친 몫은 그 게이지에 남아 다음 발견으로 간다
      const back = (g) => [{ set: `${g}_${k}`, expr: `max(0, ${g}_${k} - 100)` }, { set: v, expr: '0' }];
      const tail = ' 이름이 붙지 않으면 기록에 남지 않는다.';
      // 찾은 곳 = 그 자리의 띠 (BANDS) — 서사는 거기서 찾은 것으로 그리고, 보조는 꼬리표로 옮긴다
      const spot = (b) => ` 찾은 곳은 「${BANDS[k][b]}」이다 — 기록에는 "이름 (${BANDS[k][b]})" 꼴로 올린다.`;
      const hint = (h) => ` 예컨대 ${h} — 어디까지나 예시다. 이 땅에 더 어울리는 것이 떠오르면 그쪽을 써라. 이미 나온 것과 겹치지만 마라.`;
      const res = RES[k].map((h, i) => ({
        id: `find_${k}_res_${i + 1}`, once: true, when: `${v} == ${110 + i}`,
        effects: [{ set: `res_${k}`, expr: `res_${k} + 1` }, ...back('exr')],
        notify: `[탐사 · ${dir} · 자원] ${place}에서 캐거나 베거나 걷어 낼 것이 나왔다 — 이 영지의 특산품이 될 만한 것이다. `
          + `무엇이고 어디에 쓰는 것인지 이번 장면에서 정하고 이름을 붙여라.${tail} 캐거나 거두기 시작하면 그 값은 시스템이 매긴다.${hint(h)}${spot(RES_BAND[i])}`,
      }));
      const ter = TER[k].map(([use, h], i) => {
        const canon = TER_CANON[k]?.[i];
        return {
          id: `find_${k}_ter_${i + 1}`, once: true, when: `${v} == ${120 + i}`,
          effects: [{ set: `ter_${k}`, expr: `ter_${k} + 1` }, ...back('ext')],
          notify: canon
            ? `[탐사 · ${dir} · 지형] ${place}에서 ${TER_USE[use][0]}. 정체는 이미 정해져 있다 — ${canon} `
              + '이 사실 그대로 이번 장면에 그리고 기록에 올려라. 다른 것으로 바꾸지 마라.' + spot(TER_BAND[i])
            : `[탐사 · ${dir} · 지형] ${place}에서 ${TER_USE[use][0]}. 어떤 자리인지 이번 장면에서 정하고 이름을 붙여라.${tail}`
              + `${TER_USE[use][1]}${hint(h)}${spot(TER_BAND[i])}`,
        };
      });
      // 둥지 — 세력은 3~4에서 시작해 그 방향에서 앞서 나온 수만큼 세진다(깊은 곳의 것). 이름은 서사가 짓고 보조가 lairname_*에
      const lairFx = [{ set: `lair_${k}`, expr: `clamp(3 + lairs_${k} + rand(0, 1), 3, ${LAIR_MAX})` },
        { set: `lair_on_${k}`, expr: 'true' }, { set: `lairs_${k}`, expr: `lairs_${k} + 1` }, { set: `lairname_${k}`, expr: '""' }, ...back('exh')];
      const lairTail = ' 위치를 알아낸 것이 이번 성과다 — 당장 쳐들어오지는 않는다. 두면 커지고, 습격은 거기서 온다.';
      const lairs = LAIR_CANON[k].map((canon, j) => ({
        id: `find_${k}_lair_${j + 1}`, once: true, when: `${v} == 130 and lairs_${k} == ${j}`,
        effects: lairFx,
        notify: `[탐사 · ${dir} · 위협] ${place}에서 거기 사는 것과 마주쳤다. 정체는 이미 정해져 있다 — ${canon} `
          + '이 사실 그대로 이번 장면에 그리고 기록에 올려라. 다른 것으로 바꾸지 마라. 그 무리나 둥지에 이름을 붙여라.' + lairTail,
      }));
      // 정본 뒤 — 정본 이벤트가 이미 터졌으면 칸을 비워 놓아서 여기는 같은 턴에 안 걸린다
      lairs.push({
        id: `find_${k}_lair_more`, when: `${v} == 130`,
        effects: lairFx,
        notify: `[탐사 · ${dir} · 위협] ${place}에서 또 다른 것이 자리를 잡은 것을 찾았다 — 앞서 나온 것보다 깊은 곳의 것이다. `
          + `이 방향에 사는 것(${LAIR_KIN[k]}) 가운데 무엇이 몇이나 되는지 이번 장면에서 정하고 이름을 붙여라.` + lairTail,
      });
      const blocked = {
        id: `find_${k}_blocked`, when: `${v} == 140`, effects: [{ set: v, expr: '0' }, { set: `exh_${k}`, expr: '0' }],   // 막힘은 둥지 게이지를 통째로 비운다 — 넘친 몫이 남으면 매 턴 막힘 통지
        notify: `[탐사 · ${dir}] 척후가 더 깊이 들어가지 못했다 — 알려진 둥지가 길목을 막고 있다. 그것을 치워야 그 너머를 훑을 수 있다.`,
      };
      // 토벌 — 세력이 0이 된 턴(현상금·출정·서사 속 전투 어느 쪽이든). 몬스터를 치운 땅은 북쪽 변경이 세는 단 하나의 보고다 [원본]
      const cleared = {
        id: `lair_clear_${k}`, when: `lair_on_${k} and lair_${k} <= 0`,
        effects: [{ set: `lair_on_${k}`, expr: 'false' }, { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' },
          { set: 'threat', expr: 'clamp(threat - 8, 0, 100)' }, { set: 'rel_n', expr: 'clamp(rel_n + 2, 0, 100)' },
          { set: 'morale', expr: 'clamp(morale + 3, 0, 100)' }],
        notify: `[토벌 · ${dir}] ${place}의 둥지가 무너졌다 — 남은 것은 흩어졌고 그 자리는 비었다. 어떻게 끝났고 무엇을 거뒀는지는 이번 장면에서 정하라. `
          + '척후가 다시 나가면 더 깊은 곳의 것이 나올 수 있다.',
      };
      return [...res, ...ter, ...lairs, blocked, cleared];
    }).concat([
      // ── 공사 완공 감지 (P4-2) — 개수 카운터 비교, 목록 내용은 안 읽는다 ──
      // proj_track: 새 공사가 등록되면 조용히 따라간다 (통지 없음 — 등록은 서사가 이미 그렸다).
      // proj_done: 만기 정리(위 onTurn expire)로 개수가 줄면 "완공"으로 친다.
      // ⚠ 같은 턴에 하나 끝나고 하나 새로 잡히면 개수가 안 변해 통지가 빠진다 — 드문 경우고,
      //   그 턴 서사가 어차피 둘 다 그리고 있으므로 감수한다.
      { id: 'proj_track', when: 'count(projects) > projects_n',
        effects: [{ set: 'projects_n', expr: 'count(projects)' }] },
      { id: 'proj_done', when: 'count(projects) < projects_n',
        effects: [{ set: 'projects_n', expr: 'count(projects)' }],
        notify: '[공사가 끝났다] 공사 목록에서 기한이 찬 것이 내려갔다. 무엇이 완성되었는지 이번 장면에서'
          + ' 보여주고, 완성된 것을 인프라·경작지·식수원 중 맞는 자리에 옮겨 적어라 — 옮겨 적지 않으면'
          + ' 지은 것이 수치에 잡히지 않는다.' },

      // ── 모험가 길드 (§14) ── 전쟁 용병이 몬스터 사냥으로 돌아서는 시기 [유저]. 몬스터가 들끓는 이 땅은 그들에게 일터다.
      // 갈림길 — 허가는 영주의 결단이라 버튼으로 묻는다. 안 고르면(3턴) 마지막 "아직은"이 된다. 거절해도 60일 뒤 다시 온다.
      //   §14-5: 문턱은 위협 + 도적 (옛 위협 25) — 위협이 탐낼 거리를 따라 내려가면서 몬스터만으로는 못 넘게 됐다.
      //   현상금 일감은 몬스터든 도적이든 같다 (grow2의 threat + bandits와 같은 셈)
      { id: 'guild_offer',
        when: 'guild == 0 and day >= guild_ask and pop >= 80 and fame >= 15 and threat + bandits >= 25 and route == "없음"',
        effects: [{ set: 'guild_ask', expr: 'day + 60' }],
        notify: '[길드에서 사람이 왔다] 모험가 길드의 사람이 영주를 찾아왔다. 전쟁이 끝나 칼 쓸 데를 잃은 용병들이 이제 '
          + '몬스터 사냥과 현상금으로 먹고산다 — 숲의 것이든 길 위의 도적이든, 목에 값을 걸 일이 있는 이 땅은 그들에게 일터다. '
          + '연락소 하나 둘 자리와 영주의 허가를 청한다. '
          + '누가 왔는지·어떤 사람인지는 이번 장면에서 정하라.',
        timeout: 3,
        choices: [
          { label: '연락소를 허가한다',
            effects: [{ set: 'guild', expr: '1' }, { set: 'guild_since', expr: 'day' }, { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' }],
            inject: 'The Baron grants the Guild a house by the south gate. Adventurers will start drifting in — and the Baron can now post bounties there.' },
          { label: '아직은 안 된다',
            inject: 'The Baron turns the Guild down for now. The envoy leaves politely; the Guild will ask again in a season or two.' },
        ] },
      // 승격 — 사냥감(몬스터·도적)과 사람이 있으면 커진다. 되돌아가지 않는다.
      { id: 'guild_grow2', once: true,
        when: 'guild == 1 and day - guild_since >= 60 and pop >= 150 and threat + bandits >= 30',
        effects: [{ set: 'guild', expr: '2' }],
        notify: '[연락소가 지부가 됐다] 길드 본부가 이곳을 지부로 올렸다. 게시판이 두 배가 되고, 제 무기를 고치러 대장간을 '
          + '찾는 사람이 늘었다. 사냥감이 있는 한 모험가는 모인다.' },
      { id: 'guild_grow3', once: true,
        when: 'guild == 2 and day - guild_since >= 180 and pop >= 280 and fame >= 45',
        effects: [{ set: 'guild', expr: '3' }],
        notify: '[큰 지부] 이름 있는 파티들이 이곳을 거점으로 삼기 시작했다. 다른 영지의 모험가가 여기 소문을 듣고 온다 — '
          + '돈과 말썽이 같이 온다.' },

      // ── 청원 (§14-2) ── 셈은 onTurn이 끝냈다 (금고·명성·사기). 여기는 서사에 건네는 말뿐.
      { id: 'pet_done', when: 'pet_kept > 0',
        notify: '[청원을 들어줬다] 맡았던 청원이 이행돼 장부에서 내려갔다 — 사례가 있었다면 금고에 들었다. '
          + '말이 돈다: 이 영주는 청을 들어준다. 청원인의 반응은 다음에 마주칠 때 짧게 비추면 된다 — 따로 장면을 만들지 마라.' },
      { id: 'pet_expired', when: 'pet_lost > 0',
        notify: '[청원 기한이 지났다] 맡아 놓고 기한 안에 못 한 청원이 장부에서 떨어졌다 — 어제까지 맡은 청원 목록에 (오늘)로 떠 있던 줄이다. '
          + '청원인은 영주가 잊었다고 여긴다. 실망이 어떤 모양으로 돌아오는지(원망, 체념, 다른 데 가서 하는 말)를 짧게.' },

      // ── 광휘회 (§14-3) ── 예배당: ⛪ 버튼(재건비·공기) → 완공 → 교단이 인정하면 분원. 인프라 줄은 시스템이 직접 적는다
      { id: 'chapel_done', when: 'chapel == 0 and chapel_at > 0 and day >= chapel_at',
        effects: [{ set: 'chapel', expr: '1' }, { set: 'chapel_at', expr: '0' },
          { set: 'rel_ch', expr: 'clamp(rel_ch + 5, 0, 100)' }, { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' },
          { list: 'infra', add: ['다시 세운 예배당'] }],
        notify: '[예배당이 다시 섰다] 언덕 위 무너진 예배당에 지붕이 다시 얹혔고, 더럽혀진 제단을 닦아 냈다. 아직 머무는 자매는 없다 — '
          + '빈 예배당이 대성당에 닿는 소식이 되고, 교단이 이 땅을 장부 밖에서 보기 시작한다. 인프라 목록엔 시스템이 올렸다.' },
      // 분원 — "다시 세우고 헌금이 대성당에 닿으면 교단이 자매를 보낸다. 이름을 가진 사람으로 와서 머문다" [원본 영지 구역 5].
      //   그래서 자매가 있어야 분원이 되는 게 아니라, 분원이 되면 자매가 온다 (재건비 + 교단의 인정 = 청과 헌금). 봉급은 영지가 댄다.
      { id: 'chapel_branch', once: true, when: 'chapel == 1 and rel_ch >= 50',
        effects: [{ set: 'chapel', expr: '2' }, { set: 'fame', expr: 'clamp(fame + 3, 0, 100)' },
          { list: 'infra', remove: ['다시 세운 예배당'], add: ['광휘회 분원'] }],
        notify: '[분원이 되었다] 대성당이 이 예배당을 광휘회의 분원으로 올리고 자매 한 사람을 보냈다 — 아직 이 땅에 없는 자매 중 '
          + '교단이 보내는 등급 안에서 한 사람이 이름을 가진 사람으로 와서 머문다(셋 다 이미 있으면 새로 오지 않는다). '
          + '누가 왔는지를 장면으로 보여라. 앓는 이를 들이는 방이 생겼고, 순례자가 들르는 길목이 된다.' },
      // 주교 — "파견되지 않는다, 보러 온다. 판단하고 떠난다" [원본]. 예고(이레) → 그동안 지시문이 "무엇을 볼지"를 서사에 건넨다 → 판단 셋.
      //   교단이 이 땅을 지켜보기 시작해야(35) 그리고 볼 예배당이 있어야 온다. 한 번 오면 150일은 안 온다.
      { id: 'bishop_notice', when: 'bishop_at == 0 and day >= bishop_next and rel_ch >= 35 and chapel >= 1 and route != "남 가도"',
        effects: [{ set: 'bishop_at', expr: 'day + 7' }, { set: 'bishop_next', expr: 'day + 150' }],
        notify: '[주교가 온다] 대성당에서 전갈이 왔다 — 베아트릭스 주교가 이레 뒤 이 땅을 보러 온다. 돕는 걸음이 아니라 판단하는 걸음이다. '
          + '무엇을 볼지는 상태 블록의 지시에 있다 — 영주에게 준비할 이레가 있다.' },
      // 판단 셋 — 띠가 겹치지 않는다(bish_score 2↑ / 0~1 / 음수). 돈이 들어가는 항목이 없다: 그녀의 인정은 살 수 없다
      { id: 'bishop_pleased', when: 'bishop_at > 0 and day >= bishop_at and bish_score >= 2',
        effects: [{ set: 'rel_ch', expr: 'clamp(rel_ch + 12, 0, 100)' }, { set: 'b_beatrix', expr: 'clamp(b_beatrix + 6, -50, 100)' },
          { set: 'bishop_at', expr: '0' }],
        notify: '[주교가 보고 갔다 — 흡족] 베아트릭스 주교가 앓는 이들을 보고, 영주와 마주 앉고, 떠났다. 판단은 좋은 쪽이다 — '
          + '대성당 장부에 이 땅이 "빛 아래 있는 곳"으로 적힌다. 그녀가 무엇을 보고 그렇게 여겼는지를 장면으로.' },
      { id: 'bishop_even', when: 'bishop_at > 0 and day >= bishop_at and bish_score >= 0 and bish_score < 2',
        effects: [{ set: 'rel_ch', expr: 'clamp(rel_ch + 4, 0, 100)' }, { set: 'b_beatrix', expr: 'clamp(b_beatrix + 2, -50, 100)' },
          { set: 'bishop_at', expr: '0' }],
        notify: '[주교가 보고 갔다 — 보류] 베아트릭스 주교는 판단을 미뤘다. 나쁘지 않으나 아직 모자란다 — 다음에 다시 볼 것이다. '
          + '그녀가 무엇이 모자라다고 짚었는지를 짧게.' },
      { id: 'bishop_cold', when: 'bishop_at > 0 and day >= bishop_at and bish_score < 0',
        effects: [{ set: 'rel_ch', expr: 'clamp(rel_ch - 10, 0, 100)' }, { set: 'b_beatrix', expr: 'clamp(b_beatrix - 5, -50, 100)' },
          { set: 'bishop_at', expr: '0' }],
        notify: '[주교가 보고 갔다 — 차갑게] 베아트릭스 주교는 빛 아래 두지 못한 것을 보았다 — 버려진 앓는 이, 혹은 영주가 감춘 속. '
          + '그녀는 돌려 말하지 않는다. 짚은 것을 그 자리에서 말하고 떠난다.' },

      // ── 혼담 (§14-4) ── 시간을 청한 혼담 — 서른 날 뒤 답을 들으러 온다. 이번엔 미룰 수 없다(안 고르면 물린 것 — 기다리게 하고 물렸으니 더 아프다)
      { id: 'suit_ask', when: 'suit != "없음" and day >= suit_until',
        notify: '[답을 들으러 왔다] 시간을 청했던 혼담의 가문이 답을 들으러 왔다 — 누구인지는 상태 블록 "혼담" 줄에 있다. 이번엔 미룰 수 없다.',
        timeout: 3,
        choices: [
          { label: '받아들인다',
            effects: [...fxByWho('suit', (s) => acceptFx(s).filter((f) => f.set === s.rel || f.set === s.bond)),
              byWho('suit', 'stance', (s) => (s.pw ? JSON.stringify(s.k) : null)), byWho('suit', 'exposed', (s) => (s.pw ? '100' : null)),
              { set: 'spouse', expr: 'suit' }, { set: 'wed_at', expr: 'day + 60' }, { set: 'suit', expr: '"없음"' }],
            inject: 'After taking time to think, the Baron accepts the suit — that house claims him. Betrothal now; the wedding in sixty days.' },
          { label: '물린다',
            effects: [...fxByWho('suit', (s) => refuseFx(s, 8, 10)), { set: 'suit', expr: '"없음"' }],
            inject: 'After making them wait, the Baron declines the suit. Being kept waiting and then refused stings more than a quick no.' },
        ] },
      // 혼례 — 차지한 쪽이 책임의 예물을 가져온다 (정조역전: 여자가 남자를 차지하고 책임진다 [원본]). 명성·사기는 공통
      ...SUITORS.map((s) => ({
        id: `wedding_${suitId(s)}`, when: `spouse == "${s.k}" and wed_at > 0 and day >= wed_at`,
        effects: [{ set: 'wed_at', expr: '0' }, { set: 'fame', expr: 'clamp(fame + 8, 0, 100)' }, { set: 'morale', expr: 'clamp(morale + 10, 0, 100)' },
          ...s.gift, ...(s.giftList ? [{ list: 'contracts', add: s.giftList }] : [])],
        notify: `[혼례] ${s.label} 쪽과의 혼례가 치러졌다 — 이제 이 남작은 차지된 사람이다. 차지한 쪽이 책임의 예물을 가져왔다: ${s.gift_txt}`
          + (s.giftList ? ' (지속 수입엔 시스템이 올렸다)' : '') + '. 영지 사람들이 잔치를 기억할 것이다. 누가 와서 어떻게 치렀는지를 장면으로.',
      })),
    ]),

    // ── 굴러 들어오는 것 ──
    // 보이지 않는 게이지가 작중 하루마다 차고, 100이 되면 조건을 통과한 것 중 하나가 터진다 (v1.14.0 사건 게이지 — §14-7).
    // 조건에 QUIET(재해도 없고 길도 열려 있을 때)를 전부 붙였다 — 곤경이 겹쳐 쌓이면 서사가 수습을 못 한다.
    //   게이지는 후보가 하나도 없으면 안 찬다 — 재해·길 막힘이 이어지는 동안 멈췄다가 끝나면 이어서 찬다(끝나자마자 터지지 않는다).
    // 여기 있는 건 전부 "밖에서 오는 것"이다. 안에서 나는 일(곳간이 빈다, 사람이 앓는다)은
    // 이미 onTurn 정산이 만들어 낸다. 그걸 여기 또 넣으면 같은 불행이 두 배로 온다.
    randomEvents: {
      // 옛 방식(턴마다 chancePerTurn 0.04 + 시련×0.0004로 굴림)은 채팅 속도가 빈도를 정했다 — 보통 기준 하루 세 턴이면
      // 한 해 나쁜 일 26번, 한 턴이면 10번, 닷새에 한 턴이면 2번. 유저 판정(2026-09-27): 보이지 않는 게이지로, 서사나 확률로 차게.
      //   하루에 차는 양 = 바탕(시련이 민다) + 서사가 만든 긴장(위협·불안이 민다). 개막 기준 희망 ≈5 · 보통 ≈7 · 리얼리티 ≈11 →
      //   평균 23 · 17 · 12일에 한 번(쉬는 사흘 포함). 옛 방식을 하루 한 턴으로 놀던 빈도에 맞췄다 — 이제 하루에 몇 턴을 쓰든 그대로다.
      //   흔들림 ±50%, 터진 뒤 사흘은 안 찬다. 항목 cooldown도 이제 날(日)이다 — 숫자는 옛 "하루 한 턴" 가정 그대로라 뜻이 같다.
      // when 문턱이 "어떤 사건이 들어오나"를 밀고, 이 식은 "세상이 얼마나 자주 두드리나"를 민다. 랜디 맛은 빈도보다 창(thr 세 배)이 낸다.
      //   징조(v1.14.1, 유저 "주변에 징조가 있으면 갑자기 터지는 것보다 자연스럽다") — 게이지가 80을 넘으면 다음 사건이 미리 정해지고,
      //   그 사건의 omen 글이 메인에 이유 없는 징후로 깔린다(보통 사나흘). 글은 겉모습만 — 무엇이 오는지 말하면 스포일러다.
      //   작은 순풍 넷(꿀·술통·고양이·감사 편지)은 징조 없이 갑자기 온다 — 작은 기쁨은 갑자기 와야 맛이다.
      gauge: { perDay: '4 + hardship * 0.05 + (threat + unrest) * 0.02', jitter: 0.5, cooldown: 3, omenAt: 80 },
      table: [
        // ① 길 — 무역로는 목록이 아니라 사건이다. 얼고, 무너지고, 도적이 앉는다.
        { id: 'road_ice', weight: 2, cooldown: 40,
          omen: '강가 얕은 데 살얼음이 끼기 시작했다. 뱃사공들이 물빛을 오래 들여다본다.',
          when: `${QUIET} and (month >= 12 or month <= 2)`,
          effects: [{ set: 'route', expr: '"동 강길"' }, { set: 'route_days', expr: '10 + rand(0, 8)' }],
          notify: '[강이 얼었다] 나루에 배가 얼어붙었다. 하류에서 오던 것이 이제 안 온다. '
            + '녹기 전까지는 어느 쪽으로도 짐이 못 움직인다.' },
        { id: 'road_snow', weight: 2, cooldown: 40,
          omen: '북쪽 고개 위 구름이 며칠째 내려오지 않는다. 산 쪽 바람이 무겁다.',
          when: `${QUIET} and (month >= 11 or month <= 3)`,
          effects: [{ set: 'route', expr: '"북 산길"' }, { set: 'route_days', expr: '8 + rand(0, 10)' }],
          notify: '[고개가 닫혔다] 밤새 눈이 고개를 메웠다. 북쪽은 봄까지 남의 나라다.' },
        // 로어북의 WorldReactivity 그대로 — 살 만해지면 눈이 붙는다
        // §14: 도적 세력이 크면 번 게 없어도 앉고, 경비 문턱도 그만큼 높아진다 (bandits 0이면 옛 조건 그대로)
        //   §14-5: 단, 오가는 짐이 있을 만한 땅이어야 — 털 것 없는 길목엔 무리가 크든 작든 앉지 않는다
        { id: 'road_bandit', weight: 3, cooldown: 30,
          omen: '남쪽 가도로 오는 짐수레가 줄었다. 오던 행상들이 길에서 본 얼굴들 이야기를 흐린다.',
          when: `${QUIET} and (deals >= 15 or gold >= 300 or (bandits >= 35 and ${thr('lure', '>=', 35, 15)}))`
            + ' and guard_men + army * 2 < round(pop * (0.1 + hardship * 0.0012)) + round(bandits * 0.3)',
          effects: [{ set: 'route', expr: '"남 가도"' }, { set: 'route_days', expr: '4 + rand(0, 6)' },
            { set: 'unrest', expr: 'clamp(unrest + 6, 0, 100)' }],
          notify: '[가도에 앉았다] 짐수레가 털렸다. 한 무리가 포장도로 길목을 잡고 통행세를 받는다. '
            + '이건 저절로 안 풀린다 — 쫓아내면 그날로 길이 열린다.' },
        { id: 'road_wood', weight: 2, cooldown: 36,
          omen: '서쪽 숲길에서 돌아오는 짐꾼이 자꾸 늦는다. 숲 가장자리가 이상하게 조용하다.',
          when: `${QUIET} and ${thr('threat', '>=', 68, 45)}`,
          effects: [{ set: 'route', expr: '"서 숲길"' }, { set: 'route_days', expr: '5 + rand(0, 8)' }],
          notify: '[숲길이 삼켜졌다] 서쪽으로 간 짐꾼이 돌아오지 않았다. 숲이 길을 지운 건지 무언가가 지키는 건지 모른다.' },
        { id: 'road_flood', weight: 2, cooldown: 40,
          omen: '상류 쪽에서 흙탕물이 섞여 내려온다. 강 냄새가 달라졌다.',
          when: `${QUIET} and month >= 4 and month <= 8 and weather != "☀️맑음"`,
          effects: [{ set: 'route', expr: '"동 강길"' }, { set: 'route_days', expr: '4 + rand(0, 6)' }],
          notify: '[강이 넘쳤다] 물이 둔치를 삼키고 갈대밭까지 올라왔다. 나루 자리를 다시 찾아야 한다.' },

        // ② 밖에서 오는 사람 — 수용 한계가 있어야 이게 축복이자 부담이 된다
        { id: 'refugees', weight: 3, cooldown: 25,
          omen: '남쪽 길에서 온 사람마다 같은 말을 한다 — 저 아래 마을들이 비어 간다고.',
          // 터져 나가는 게 눈에 보이면 발길이 끊긴다 — 그래도 수용 한계까진 밀고 들어온다
          when: `${QUIET} and ${thr('fame', '>=', 2, 18)} and food > 200 and crowd < 125`,
          // §14: 곧장 주민이 되지 않는다 — 관문 앞에 서고, 들일지는 관문 방침이 다음 정산에서 정한다
          effects: [{ set: 'drifters', expr: 'min(400, drifters + min(round(cap * 0.12) + rand(0, 8), 30))' }],
          notify: '[관문 앞에 무리가 섰다] 남쪽 가도로 한 무리가 걸어 와 관문 앞에 멈췄다. 여기가 사람을 받는다는 말을 듣고 '
            + '왔다고 한다 — 전쟁에 집을 잃은 식구, 제대한 병사, 일거리를 잃은 칼잡이가 섞여 있다. 재울 자리가 있는지는 '
            + '그들이 알 바 아니다. 들일지는 관문 방침이 정한다.' },
        // 칼 든 이들이 섞여 있다 — 병사로 사거나(서사가 army를 올리고 drifters를 내린다) 돌려보내면 길 위로 간다
        { id: 'merc_band', weight: 2, cooldown: 40,
          omen: '관문 앞 무리 속에 칼 찬 이들이 따로 뭉쳐 다닌다. 서로 누구 눈치를 보는지가 보인다.',
          when: `${QUIET} and drifters >= 20 and guild == 0`,
          effects: [],
          notify: '[칼잡이 한 패] 관문 앞 무리 속에 무장한 한 패가 있다 — 전쟁이 끝나 일거리를 잃은 용병단이다. '
            + '병사로 사겠다면 지금이고, 돌려보내면 그 칼은 길 위로 간다. 몇 명이고 누가 이끄는지는 이번 장면에서 정하라.' },
        { id: 'peddler', weight: 3, cooldown: 20,
          omen: '길 쪽에서 방울 소리를 들었다는 아이가 있다.',
          when: `${QUIET} and rel_top >= 15`,
          effects: [],
          notify: '[봇짐장수가 들렀다] 길을 잘못 든 장사치 하나가 하룻밤 묵어 간다. '
            + '팔 것과 살 것이 있다면 오늘이다 — 계약이 성사되면 그 조건을 적어라.' },

        // ③ 밖에서 오는 위협
        { id: 'raid', weight: 3, cooldown: 22,
          omen: '변두리 울타리 밖에 낯선 발자국이 찍혀 있었다. 개들이 밤새 한쪽을 보고 짖는다.',
          // 보건이 오르면 가용 노동력이 늘어 경비 인원도 같이 는다 — 예전 기준(pop*0.10)은
          // 자리를 잡은 순간 영원히 안 걸렸다. 상비군을 두 배로 세는 건 훈련된 병사가 척후 몇보다 낫기 때문.
          when: `${QUIET} and ${thr('threat', '>=', 80, 45)} and guard_men + army * 2 < round(pop * 0.15)`,
          effects: [{ set: 'threat', expr: 'clamp(threat + 8, 0, 100)' },
            { set: 'unrest', expr: 'clamp(unrest + 8, 0, 100)' }],
          notify: '[변두리가 털렸다] 외곽 집 몇 채가 밤사이 비었다. 사람이 상했는지 도망친 건지는 아침에 안다. '
            + '경비가 모자라다는 걸 저쪽이 먼저 알아챘다.' },
        { id: 'plague', weight: 2, cooldown: 45,
          omen: '기침하는 집이 하나둘 늘었다. 열이 올랐다 내렸다 한다는 말이 우물가에서 돈다.',
          when: `${QUIET} and ${thr('health', '<=', 20, 60)} and crowd >= 85`,
          effects: [{ set: 'disaster', expr: '"열병"' }, { set: 'disaster_days', expr: '8 + rand(0, 10)' },
            { set: 'health', expr: 'clamp(health - 10, 0, 100)' }],
          notify: '[열이 돈다] 한 집에서 시작한 것이 사흘 만에 옆집으로 갔다. 사람이 붙어 자니 막을 방법이 없다. '
            + '이 나라의 의사는 광휘회의 자매뿐이다 — 교단에 손을 벌릴지는 영주가 정한다.',
          // §14-3 치료 독점 — 교단은 오되 교단으로 온다: 헌금을 받고, 빚을 남긴다. 교단이 이 땅을 장부에서라도 알아야 온다
          timeout: 2,
          choices: [
            { label: '광휘회에 구호를 청한다', when: 'rel_ch >= 10 and gold >= plague_cost',
              effects: [{ set: 'gold', expr: 'max(0, gold - plague_cost)' }, { set: 'health', expr: 'clamp(health + 15, 0, 100)' },
                { set: 'disaster_days', expr: 'max(1, disaster_days - 6)' }, { set: 'rel_ch', expr: 'clamp(rel_ch + 3, 0, 100)' },
                { list: 'favors', add: ['광휘회에 열병 구호의 빚'] }],
              inject: 'The Baron sends to the Sisterhood for help and pays the donation. Luminaries come and lay hands on the sick — '
                + 'they come as the Church, not as hired hands, and the Church will remember that Veridia asked.' },
            { label: '우리 손으로 버틴다',
              inject: 'The Baron keeps the Church out of it. The village nurses its own with what it has.' },
          ] },
        { id: 'drought', weight: 2, cooldown: 60,
          omen: '비가 올 듯하다 그치는 날이 이어진다. 개울 물소리가 작아졌다.',
          when: `${QUIET} and month >= 6 and month <= 8 and ${thr('wells', '<=', 0, 2)}`,
          effects: [{ set: 'disaster', expr: '"가뭄"' }, { set: 'disaster_days', expr: '12 + rand(0, 14)' }],
          notify: '[비가 그쳤다] 논둑이 갈라지기 시작했다. 강까지 물을 이고 나르는 줄이 길어진다.' },

        // ④ 밖에서 오는 눈길 — 이웃이 이쪽을 처음 쳐다보는 순간
        { id: 'assessor', weight: 3, cooldown: 50,
          omen: '낯선 사람이 인근 마을에서 여기 곳간과 병영을 묻고 다녔다고 한다.',
          when: `${QUIET} and rel_top >= 30 and rel_top < 70`,
          effects: [],
          notify: '[누가 보러 왔다] 이웃 영지 사람이 볼일 없이 마을을 한 바퀴 돌고 갔다. 세는 눈이었다. '
            + '어느 쪽에서 왔고 무엇을 세고 갔는지는 이번 장면에서 정하라.' },

        // ⑤ 하늘이 하는 일 — 막을 수 없고 지나가기를 기다리는 것들.
        //    밭을 때리는 건 blight로, 곳간을 때리는 건 food로 간다. 목록에서 밭을 빼는 건 이벤트가 못 한다.
        { id: 'storm', weight: 3, cooldown: 30,
          omen: '서쪽 하늘이 저녁마다 누렇게 탄다. 제비가 낮게 난다.',
          when: `${QUIET} and (month >= 3 and month <= 5 or month >= 9 and month <= 11)`,
          effects: [{ set: 'disaster', expr: '"큰바람"' }, { set: 'disaster_days', expr: '2 + rand(0, 3)' },
            { set: 'food', expr: 'max(0, food - round(pop * 0.6))' },
            { set: 'morale', expr: 'clamp(morale - 5, 0, 100)' }],
          notify: '[밤새 바람이 불었다] 사람은 상하지 않았지만 세워 둔 것 몇 가지가 견디지 못했다. '
            + '무엇이 무너지고 무엇이 젖었는지는 이 영지에 실제로 서 있는 것들 중에서 골라라 — '
            + '물길을 냈다면 물길이 넘칠 수도 있고, 아직 아무것도 없다면 없는 대로 무너질 것이 있다.' },
        // §14-6 이름값 — 밭 피해는 가진 밭의 몫으로(옛 판은 3~6 고정이라 밭 다섯이면 태반, 열둘이면 티끌), 아무는 날까지 간다.
        //   우박 40~60% · 40~60일(여름 소출과 가을걷이 앞머리) / 늦서리 20~40% · 25~35일(다시 뿌려 올라올 때까지) / 들불 10~20% · 20일
        { id: 'hail', weight: 3, cooldown: 45,
          omen: '한낮인데 공기가 이상하게 차다. 먹구름 밑이 푸르스름하다.',
          when: `${QUIET} and month >= 5 and month <= 8 and sum(farms) > 0`,
          effects: [{ set: 'blight', expr: 'min(8, blight + max(1, round(min(12, sum(farms)) * rand(4, 6) / 10)))' },
            { set: 'blight_until', expr: 'max(blight_until, day + 40 + rand(0, 20))' }],
          notify: '[우박이 왔다] 한나절 만에 이삭이 다 누웠다. 밭이 없어진 건 아니지만 올해 그 자리에서 '
            + '나올 것은 크게 줄었다. 몇 이랑이 살아남았는지는 이번 장면에서 정하라.' },
        { id: 'frost', weight: 2, cooldown: 60,
          omen: '해가 지면 바람이 갑자기 맵다. 늙은이들이 모종 덮을 거적을 찾는다.',
          when: `${QUIET} and month >= 3 and month <= 4 and sum(farms) > 0`,
          effects: [{ set: 'blight', expr: 'min(8, blight + max(1, round(min(12, sum(farms)) * rand(2, 4) / 10)))' },
            { set: 'blight_until', expr: 'max(blight_until, day + 25 + rand(0, 10))' }],
          notify: '[늦서리가 내렸다] 파종이 끝난 뒤에 서리가 왔다. 막 나온 싹이 하룻밤에 검게 죽었다. '
            + '다시 뿌려야 하고, 다시 올라올 때까지 그 자리는 빈 밭이다.' },
        // 불을 끊는 동안은 일손이 밭에 없다 — 들불이 타는 날은 수확 ×0.8 (dis_farm). 탄 자리는 밭 피해로 남는다.
        { id: 'wildfire', weight: 2, cooldown: 50,
          omen: '마른 풀 냄새가 짙다. 먼 능선에 옅은 연기가 오른 날이 있었다.',
          when: `${QUIET} and month >= 6 and month <= 8 and weather == "☀️맑음"`,
          effects: [{ set: 'disaster', expr: '"들불"' }, { set: 'disaster_days', expr: '3 + rand(0, 4)' },
            { set: 'threat', expr: 'clamp(threat - 6, 0, 100)' },
            { set: 'blight', expr: 'min(8, blight + round(min(12, sum(farms)) * rand(1, 2) / 10))' },
            { set: 'blight_until', expr: 'max(blight_until, day + 20)' }],
          notify: '[들에 불이 붙었다] 마른 풀을 타고 번진다. 사람을 붙여 불길을 끊어야 한다. '
            + '탄 자리에서 무엇이 쫓겨 나왔는지는 이번 장면에서 정하라 — 짐승도 불은 피한다.' },
        { id: 'coldsnap', weight: 2, cooldown: 50,
          omen: '밤마다 한기가 한 겹씩 더 내려온다. 장작 값을 묻는 사람이 늘었다.',
          when: `${QUIET} and (month >= 12 or month <= 2) and crowd >= 90`,
          effects: [{ set: 'disaster', expr: '"한파"' }, { set: 'disaster_days', expr: '4 + rand(0, 5)' },
            { set: 'health', expr: 'clamp(health - 8, 0, 100)' }],
          notify: '[숨이 얼 만큼 춥다] 땔감이 모자라고 방 하나에 너무 여럿이 잔다. 노인과 아이부터 앓기 시작했다.' },

        // ⑥ 병 — 여건이 나빠서 나는 것들이라 조건이 곧 원인이다.
        { id: 'foul_water', weight: 3, cooldown: 35,
          omen: '강물에서 비린내가 난다. 배를 쓸어내리는 사람이 보인다.',
          when: `${QUIET} and wells <= 0 and ${thr('health', '<=', 25, 70)}`,
          effects: [{ set: 'disaster', expr: '"배앓이"' }, { set: 'disaster_days', expr: '5 + rand(0, 6)' },
            { set: 'health', expr: 'clamp(health - 7, 0, 100)' }],
          notify: '[강물 탓이다] 마을 절반이 같은 날 배를 잡았다. 오염된 우물을 두고 강물을 길어 온 대가다. '
            + '끓여 먹으라는 말은 지키는 사람만 지킨다.' },
        { id: 'murrain', weight: 2, cooldown: 55,
          omen: '짐승들이 여물을 남긴다. 눈이 흐린 놈이 한둘 보인다.',
          when: `${QUIET} and sum(farms) >= 4`,
          effects: [{ set: 'food', expr: 'max(0, food - round(pop * 0.8))' },
            { set: 'morale', expr: 'clamp(morale - 4, 0, 100)' }],
          notify: '[짐승이 쓰러진다] 기르던 것들 사이에 병이 돌아 사흘 만에 퍼졌다. 죽은 것은 먹을 수 없어 태운다. '
            + '무엇을 치던 자리에서 시작됐는지는 경작지 목록에 있는 것 중에서 골라라.' },

        // ⑦ 짐승과 그보다 나쁜 것 — 방향마다 사는 게 다르다(로어북).
        //    경비가 모자랄 때만 온다. 저쪽이 그걸 먼저 안다.
        { id: 'goblin_raid', weight: 2, cooldown: 24,
          omen: '북쪽 숲 가장자리에서 작은 발자국과 이빨 자국 난 뼈가 나왔다.',
          when: `${QUIET} and ${thr('threat', '>=', 70, 40)} and guard_men + army * 2 < round(pop * 0.18)`,
          effects: [{ set: 'food', expr: 'max(0, food - round(pop * 0.5))' },
            { set: 'threat', expr: 'clamp(threat + 6, 0, 100)' }],
          notify: '[북쪽에서 내려왔다] 고블린 한 떼가 밤에 곳간을 뒤졌다. 싸움이랄 것도 없이 지고 갔다. '
            + '한 번 성공한 자리는 다시 온다.' },
        { id: 'harpy', weight: 2, cooldown: 40,
          omen: '능선 위로 큰 그림자가 도는 걸 봤다는 사람이 있다. 들새들이 조용하다.',
          when: `${QUIET} and ${thr('threat', '>=', 75, 45)} and month >= 4 and month <= 9`,
          effects: [{ set: 'pop', expr: 'max(0, pop - (1 + rand(0, 2)))' },
            { set: 'morale', expr: 'clamp(morale - 6, 0, 100)' }],
          notify: '[하늘에서 왔다] 능선 쪽에서 그림자가 돌더니 들에 있던 사람을 채 갔다. 활이 닿지 않는 높이였다. '
            + '누가 없어졌는지는 이번 장면에서 정하라.' },
        { id: 'orc_scout', weight: 2, cooldown: 45,
          omen: '남쪽 평원 먼 곳에서 연기 몇 줄이 올랐다가 사라졌다.',
          when: `${QUIET} and ${thr('threat', '>=', 80, 55)}`,
          effects: [{ set: 'threat', expr: 'clamp(threat + 10, 0, 100)' },
            { set: 'unrest', expr: 'clamp(unrest + 6, 0, 100)' }],
          notify: '[재 너머에서 봤다] 남쪽 평원에 오크 척후가 다녀갔다. 약탈이 아니라 세러 온 것이다. '
            + '세고 갔다는 건 뒤에 본대가 있다는 뜻이다.' },
        { id: 'nest_near', weight: 2, cooldown: 40,
          omen: '밤에 숲 쪽에서 들어 본 적 없는 소리가 난다. 덫에 걸리던 짐승이 줄었다.',
          when: `${QUIET} and ${thr('threat', '>=', 50, 30)}`,
          effects: [{ set: 'threat', expr: 'clamp(threat + 12, 0, 100)' }],
          notify: '[가까이에 자리를 잡았다] 마을에서 반나절도 안 되는 곳에 무언가가 둥지를 틀었다. '
            + '척후가 찾은 먼 곳이 아니라 코앞이다. 무엇이 어디에 자리 잡았는지 이번 장면에서 정하고 이름을 붙여라 — '
            + '치우면 없어지고, 두면 커진다.' },

        // ⑧ 좋은 것 — 곤경만 굴리면 서사가 한 방향으로만 간다.
        //    문턱이 나쁜 일과 반대로 움직인다. 하드에서 행운이 사라지는 게 아니라,
        //    행운이 걸릴 만큼 뭔가를 세워 놓아야 걸린다.
        { id: 'bumper', weight: 3, cooldown: 60,
          omen: '올해 이삭이 유난히 무겁게 고개를 숙였다. 늙은이들이 밭둑에 오래 서 있다.',
          when: `${QUIET} and month >= 9 and month <= 10 and ${thr('sum(farms)', '>=', 2, 8)} and blight <= 0`,
          effects: [{ set: 'food', expr: 'food + round(pop * 2.5)' },
            { set: 'morale', expr: 'clamp(morale + 8, 0, 100)' },
            { set: 'fame', expr: 'clamp(fame + 3, 0, 100)' }],
          notify: '[올해는 잘 됐다] 걷어 보니 예상보다 훨씬 많다. 이런 해는 자주 오지 않는다는 걸 늙은이들이 안다.' },
        { id: 'wanderer', weight: 3, cooldown: 30,
          omen: '연장 꾸러미를 멘 낯선 이가 이웃 마을에서 여기 이야기를 묻고 갔다고 한다.',
          when: `${QUIET} and ${thr('fame', '>=', 4, 22)} and crowd < 110`,
          effects: [],
          notify: '[손을 가진 사람이 왔다] 떠돌던 장인 하나가 여기서 겨울을 나겠다고 한다. 무엇을 다루는 사람이고 '
            + '왜 떠돌았는지 이번 장면에서 정하고, 눌러앉기로 하면 현지 고용인에 올려라.' },
        { id: 'pilgrims', weight: 2, cooldown: 45,
          omen: '인근 마을에서 이번 축일엔 여기로 가 볼까 하는 말이 들린다.',
          when: `${QUIET} and fest_in <= 3 and ${thr('fame', '>=', 0, 12)}`,
          effects: [{ set: 'morale', expr: 'clamp(morale + 6, 0, 100)' },
            { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' },
            { set: 'gold', expr: 'gold + 20 + rand(0, 40)' }],
          notify: '[축일을 쇠러 왔다] 인근에서 사람들이 걸어 들어왔다. 폐허라도 축일은 축일이라고. '
            + '쓰고 간 돈보다, 여기가 사람 사는 곳으로 보였다는 게 크다.' },
        { id: 'windfall', weight: 2, cooldown: 60,
          omen: '터를 파던 인부들 삽 끝에 자꾸 옛 기와 조각이 걸린다.',
          when: `${QUIET} and ${thr('build_men', '>=', 2, 16)}`,
          effects: [{ set: 'gold', expr: 'gold + 120 + rand(0, 260)' }],
          notify: '[땅에서 나왔다] 터를 파던 인부가 항아리를 깼는데 안에 옛 주화가 들어 있었다. '
            + '누가 왜 묻었는지는 아무도 모른다.' },
        // ⑨ 왕도가 이쪽을 보기 시작할 때 — 계승 다툼이 영지까지 닿는다
        { id: 'envoy', weight: 3, cooldown: 40,
          omen: '왕도 쪽 말을 탄 사람이 인근 역참에서 쉬어 갔다고 한다.',
          when: `${QUIET} and my_weight >= 15 and stance == "중립"`,
          effects: [],
          notify: '[사절이 왔다] 왕도에서 온 사람이 남작을 따로 청했다. 세 왕녀 중 누가 보냈고 무엇을 약속하는지, '
            + '그리고 그 대가로 무엇을 요구하는지는 이번 장면에서 정하라. 지금 판세와 이쪽의 무게를 보고 '
            + '어울리는 쪽이 보냈을 것이다. 답을 그 자리에서 줄 필요는 없다.' },
        { id: 'leak', weight: 3, cooldown: 30,
          omen: '궁정 쪽에서 온 사람들이 남작이 누구와 서신을 주고받는지 넌지시 묻는다.',
          when: `${QUIET} and stance != "중립" and exposed >= 25 and exposed < 75`,
          effects: [{ set: 'exposed', expr: 'clamp(exposed + 20, 0, 100)' }],
          notify: '[말이 돌았다] 남작이 누구 편인지가 이제 궁정 밖에서도 오르내린다. 누구 입에서 나갔는지는 '
            + '이번 장면에서 정하라 — 밀서를 나른 자일 수도, 자랑을 한 식솔일 수도 있다. '
            + '반대편에 선 쪽이 이걸 모를 리 없다.' },
        { id: 'court_turn', weight: 2, cooldown: 55,
          omen: '왕도에서 오는 소식이 뜸하다. 오는 사람마다 말을 아낀다.',
          when: `${QUIET} and day >= 40`,
          effects: [{ set: 'pw_cass', expr: 'clamp(pw_cass + rand(0, 16) - 8, 5, 100)' },
            { set: 'pw_orel', expr: 'clamp(pw_orel + rand(0, 16) - 8, 5, 100)' },
            { set: 'pw_lili', expr: 'clamp(pw_lili + rand(0, 16) - 8, 5, 100)' }],
          notify: '[왕도에서 무슨 일이 있었다] 소식이 열흘 늦게 닿았다. 판세가 눈에 띄게 움직였는데 '
            + '무엇 때문인지는 여기까지 정확히 오지 않는다. 어느 쪽이 웃고 어느 쪽이 다쳤는지는 '
            + '위 세력 수치를 보고 읽어라 — 이유는 지어내되 숫자와 어긋나면 안 된다.' },
        { id: 'summons', weight: 2, cooldown: 70,
          omen: '왕실 인장을 단 전령이 근처 가도를 지났다고 한다.',
          when: `${QUIET} and rel_cap >= 35 and my_weight >= 25`,
          effects: [{ set: 'appt', expr: '"왕도 소환 — 알현"' }, { set: 'appt_in', expr: '14 + rand(0, 7)' }],
          notify: '[부름을 받았다] 왕도에서 소환장이 왔다. 길이 십사 일이니 떠날 채비를 해야 하고, '
            + '떠나 있는 동안 영지는 누가 볼 것인지도 정해야 한다. 왜 지금 부르는지는 이번 장면에서 정하라.' },

        // 문턱이 왕도(rel_cap)였던 것을 교단(rel_ch)으로 (§14-3) — 순회 자매를 보내는 건 대성당이다. 시작값에선 같은 판정
        { id: 'sister_visit', weight: 2, cooldown: 50,
          omen: '순회하는 자매가 이웃 마을에 머물고 있다는 말이 들린다.',
          when: `${QUIET} and health <= 55 and count(corps) <= 0 and ${thr('rel_ch', '>=', 0, 10)}`,
          effects: [{ set: 'health', expr: 'clamp(health + 10, 0, 100)' },
            { set: 'b_stella', expr: 'clamp(b_stella + 4, -50, 100)' }],
          notify: '[광휘회에서 지나갔다] 순회 중이던 자매 하나가 하루 묵으며 앓는 이들을 봐 주었다. '
            + '고용이 아니라 지나는 길이었고, 내일이면 간다.' },
        // 교단과 왕실 — 왕국과 나란한 교단 [유저]. 두 권력이 한 문제로 맞서고 이 땅의 영주에게 편을 묻는다.
        //   무엇을 두고 맞섰는지는 서사가 — 시스템은 "누가 무엇을 원하나"까지. 안 고르면(3턴) 말을 아낀 것 = 양쪽이 조금씩 식는다
        { id: 'church_crown', weight: 2, cooldown: 90,
          omen: '대성당 사람과 왕도 사람이 같은 주막에서 서로를 피해 앉았다고 한다.',
          when: `${QUIET} and rel_ch >= 40 and rel_cap >= 30`,
          effects: [],
          notify: '[교단과 왕실 사이] 대성당과 왕도가 한 문제를 두고 맞섰다 — 의사 임명권, 고아원 기금, 이단 심문, 십일조 면제 중 '
            + '무엇인지는 이번 장면에서 정하라. 양쪽 사람이 저마다 이 땅의 영주에게 어느 편인지 묻는다. 답을 미루는 것도 답이다.',
          timeout: 3,
          choices: [
            { label: '교단 편에 선다',
              effects: [{ set: 'rel_ch', expr: 'clamp(rel_ch + 8, 0, 100)' }, { set: 'rel_cap', expr: 'clamp(rel_cap - 6, 0, 100)' }],
              inject: 'The Baron sides with the Sisterhood. The Cathedral will remember it — and so will the court.' },
            { label: '왕실 편에 선다',
              effects: [{ set: 'rel_cap', expr: 'clamp(rel_cap + 8, 0, 100)' }, { set: 'rel_ch', expr: 'clamp(rel_ch - 6, 0, 100)' }],
              inject: 'The Baron sides with the Crown. The court will remember it — and so will the Cathedral.' },
            { label: '말을 아낀다',
              effects: [{ set: 'rel_ch', expr: 'clamp(rel_ch - 2, 0, 100)' }, { set: 'rel_cap', expr: 'clamp(rel_cap - 2, 0, 100)' }],
              inject: 'The Baron gives neither side an answer. Both notice the silence.' },
          ] },

        // ── ⑧ 등급 사건 (난이도 프리셋 재설계, 2026-08-15) ──
        // 혈전급은 리얼리티에서 창이 세 배 넓지만 어느 판에도 있다 — 켜고 끄지 않는다(원칙).
        // 반대로 순풍급은 시련이 낮을수록 창이 넓다: thr의 기울기를 뒤집으면 된다.
        { id: 'horde', weight: 2, cooldown: 70,
          omen: '짐승들이 한 방향에서 도망쳐 온다. 척후가 돌아와 말을 아낀다.',
          when: `${QUIET} and ${thr('threat', '>=', 92, 62)} and pop >= 40`,
          effects: [
            { set: 'pop', expr: 'max(pop - 6 - rand(0, 8), 20)' },
            { set: 'army', expr: 'max(army - rand(2, 6), 0)' },
            { set: 'morale', expr: 'clamp(morale - 14, 0, 100)' },
            { set: 'threat', expr: 'clamp(threat + 10, 0, 100)' },
          ],
          notify: '[무리가 내려왔다] 척후가 봤다던 것들이 한꺼번에 왔다. 밤새 싸웠고, 아침에 세어 보니 '
            + '빈자리가 있다. 저들은 물러난 것이지 사라진 게 아니다.' },
        { id: 'granary_rot', weight: 2, cooldown: 60,
          omen: '곳간 밑단에서 눅눅한 냄새가 올라온다. 쥐가 늘었다.',
          when: `${QUIET} and ${thr('food', '>=', 1400, 600)}`,
          effects: [{ set: 'food', expr: 'max(food - round(food * (0.08 + hardship * 0.0012)), 0)' },
            { set: 'morale', expr: 'clamp(morale - 4, 0, 100)' }],
          notify: '[곳간이 상했다] 밑단 가마니에서 쉰내가 올라왔다. 젖은 채로 쌓은 것이 속에서 썩었다. '
            + '상한 것을 골라내는 데 하루가 갔고, 골라낸 만큼이 줄었다.' },
        { id: 'deserters', weight: 2, cooldown: 45,
          omen: '몇 집이 짐을 싸 두었다는 말이 돈다. 저녁마다 남쪽 길을 오래 보는 사람들이 있다.',
          when: `${QUIET} and ${thr('morale', '<=', 6, 28)} and pop >= 40`,
          effects: [{ set: 'pop', expr: 'max(pop - 3 - rand(0, 5), 20)' },
            { set: 'morale', expr: 'clamp(morale - 3, 0, 100)' }],
          notify: '[사람이 떠났다] 새벽에 남쪽 길로 몇 집이 조용히 나갔다. 말리는 사람이 없었다는 것이 '
            + '더 나쁜 소식이다. 남은 이들이 그 빈집을 하루 종일 쳐다봤다.' },
        { id: 'settlers', weight: 2, cooldown: 45,
          omen: '연장을 짊어진 가족이 인근에서 빈집이 있느냐고 물었다고 한다.',
          when: `${QUIET} and ${thr('fame', '>=', 6, 30)} and pop < cap and health >= 25`,
          effects: [{ set: 'pop', expr: 'pop + 3 + rand(0, 4)' },
            { set: 'morale', expr: 'clamp(morale + 4, 0, 100)' }],
          notify: '[가족이 정착했다] 손에 연장이 있는 가족이 들어와 빈집을 골랐다. 도망 온 것이 아니라 '
            + '골라서 온 것이다 — 이 땅 이야기가 밖에서 그렇게 돈다는 뜻이다.' },
        { id: 'patron', weight: 2, cooldown: 60,
          omen: '이웃 영지 인장을 단 짐마차가 인근 길에서 보였다.',
          when: `${QUIET} and ${thr('rel_top', '>=', 25, 60)}`,
          effects: [{ set: 'gold', expr: 'gold + 80 + rand(0, 60)' },
            { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' },
            { set: 'morale', expr: 'clamp(morale + 3, 0, 100)' }],
          notify: '[선물이 왔다] 이웃 영지의 인장이 찍힌 궤짝이 도착했다. 답례를 바라는 선물이라는 걸 '
            + '모르는 사람은 없지만, 당장은 금화가 금화다.' },

        // ── ⑨ 분야 문제 훅 (유저 제안, 2026-08-16) — 범용 조건부 말썽 ──
        // 탐사 CAT과 같은 구조: 시스템은 "어느 분야에 문제가 났다"까지만 말하고,
        // 그게 정확히 뭔지(저울 시비인지 혼사 갈등인지 술 사고인지)는 서사가 짓는다.
        // 그래서 같은 사건이 여러 번 와도 판마다 다른 이야기가 된다. 숫자는 가볍게만 민다 —
        // 진짜 결과는 서사가 정하고 보조 AI 상한이 받아 적는다.
        { id: 'trouble_market', weight: 2, cooldown: 35,
          omen: '저잣거리 말소리가 날카롭다. 저울 이야기가 자주 나온다.',
          when: `${QUIET} and (deals >= 5 or gold >= 200)`,
          effects: [{ set: 'unrest', expr: 'clamp(unrest + 3, 0, 100)' }],
          notify: '[장터가 시끄럽다] 저잣거리에서 다툼이 났다. 저울인지 셈인지 자리싸움인지 — '
            + '무엇이 불씨인지는 현장이 안다. 남작이 나서기 전에는 안 가라앉을 크기다.' },
        { id: 'trouble_folk', weight: 2, cooldown: 35,
          omen: '우물가에서 사람들이 편을 갈라 수군거린다.',
          when: `${QUIET} and pop >= 60`,
          effects: [{ set: 'unrest', expr: 'clamp(unrest + 3, 0, 100)' },
            { set: 'morale', expr: 'clamp(morale - 2, 0, 100)' }],
          notify: '[마을에 말썽이 났다] 집과 집 사이의 일이다. 혼사인지 빚인지 금 넘은 울타리인지 — '
            + '사정은 당사자들이 말할 것이다. 사람들이 편을 갈라 서기 시작했다는 게 문제다.' },
        { id: 'trouble_barracks', weight: 2, cooldown: 35,
          omen: '병영에서 밤늦게 웃음소리와 고함이 섞여 들린다.',
          when: `${QUIET} and army >= 5`,
          effects: [{ set: 'unrest', expr: 'clamp(unrest + 2, 0, 100)' },
            { set: 'morale', expr: 'clamp(morale - 2, 0, 100)' }],
          notify: '[병영이 어수선하다] 병사들 사이에 무슨 일이 있었다. 술인지 노름인지 상관 욕인지 — '
            + '기강 문제라는 것만 확실하다. 못 본 척하면 커진다.' },

        // ── ⑩ 소소한 순풍 (유저 제안) — 과하지 않게, 웃고 넘어갈 분위기 환기용 ──
        // 숫자는 티끌(사기 +2~5, 식량 한 줌)이고 난이도 문턱을 안 건다 — 리얼리티의
        // 가뭄에도 단비는 온다. 그래서 쿨다운만 길게.
        { id: 'first_baby', weight: 2, cooldown: 90,
          omen: '산파가 요즘 한 집을 자주 드나든다.',
          when: `${QUIET} and pop >= 40`,
          effects: [{ set: 'pop', expr: 'pop + 1' }, { set: 'morale', expr: 'clamp(morale + 5, 0, 100)' }],
          notify: '[아이가 태어났다] 부임 뒤 태어난 아이다. 이 땅에서 아이를 낳기로 한 집이 있다는 뜻이다. '
            + '이름을 영주가 지어 주는 관례가 있다던가 — 사람들이 성문 앞에서 기다린다.' },
        { id: 'honey_find', weight: 2, cooldown: 80,
          when: `${QUIET} and month >= 4 and month <= 9`,
          effects: [{ set: 'food', expr: 'food + 15' }, { set: 'morale', expr: 'clamp(morale + 3, 0, 100)' }],
          notify: '[벌집을 찾았다] 나무꾼이 숲가에서 통째로 들고 왔다. 꿀이 귀한 땅이라 '
            + '반 통이면 잔칫상 소리가 나온다.' },
        { id: 'old_cask', weight: 1, cooldown: 90,
          when: `${QUIET} and pop >= 30`,
          effects: [{ set: 'morale', expr: 'clamp(morale + 5, 0, 100)' }],
          notify: '[술통이 나왔다] 헛간 바닥에서 전 영주 시절 술통이 나왔다. 상했는지 익었는지는 '
            + '따 봐야 안다 — 어느 쪽이든 오늘 저녁은 시끄럽겠다.' },
        { id: 'cat_hero', weight: 1, cooldown: 70,
          when: `${QUIET} and food >= 100`,
          effects: [{ set: 'morale', expr: 'clamp(morale + 2, 0, 100)' }],
          notify: '[곳간에 고양이가 산다] 어디서 왔는지 모를 고양이가 곳간에 자리를 잡고 쥐를 줄이고 있다. '
            + '이름이 벌써 세 개다.' },
        { id: 'thanks_letter', weight: 2, cooldown: 90,
          when: `${QUIET} and fame >= 5`,
          effects: [{ set: 'fame', expr: 'clamp(fame + 1, 0, 100)' },
            { set: 'morale', expr: 'clamp(morale + 3, 0, 100)' }],
          notify: '[감사가 닿았다] 지난날 거둬 준 사람이 자리 잡은 곳에서 소식을 보내왔다. '
            + '별것 아닌 물건이 같이 왔는데, 별것이 아니라서 좋다.' },

        // ⑥ 도적 (§14) — 몬스터가 아니라 사람. 돌려보낸 이들이 굶다 칼을 든 것이다.
        //   §14-5: 굶는 자도 빈 마을은 안 턴다 — 탐낼 거리가 문턱을 넘어야 온다 (문턱은 시련이 낮춘다: 희망 33 · 보통 26 · 리얼리티 15)
        { id: 'bandit_raid', weight: 3, cooldown: 25,
          omen: '외곽 곳간 근처에 낯선 신발 자국이 찍혀 있었다.',
          when: `${QUIET} and ${thr('bandits', '>=', 50, 30)} and ${thr('lure', '>=', 35, 15)}`
            + ' and guard_men + army * 2 < round(pop * 0.12) + round(bandits * 0.2)',
          effects: [{ set: 'food', expr: 'max(0, food - 40 - rand(0, 40))' }, { set: 'gold', expr: 'max(0, gold - 30 - rand(0, 30))' },
            { set: 'unrest', expr: 'clamp(unrest + 6, 0, 100)' }, { set: 'bandits', expr: 'min(100, bandits + 3)' }],
          notify: '[도적이 변두리를 쳤다] 밤사이 외곽 곳간과 짐수레가 털렸다. 몬스터 짓이 아니다 — 발자국이 신발을 신었다. '
            + '누구 무리인지, 어디로 갔는지는 이번 장면에서 정하라. 한 번 재미를 본 자들은 또 온다.' },
        { id: 'bandit_lair', weight: 2, cooldown: 90,
          omen: '길 위 무리들이 한 사람의 이름을 입에 올리기 시작했다.',
          when: `${QUIET} and bandits >= 70`,
          effects: [{ set: 'bandits', expr: 'min(100, bandits + 5)' }],
          notify: '[소굴이 생겼다] 흩어져 있던 무리가 한 사람 밑으로 모였다. 두목의 이름과 소굴 자리를 이번 장면에서 정하라 — '
            + '전쟁 때 같은 깃발 아래 있던 얼굴일 수도 있다. 그대로 두면 길목마다 통행세를 걷기 시작한다.' },
        // ⑦ 모험가 (§14) — 돈과 말썽이 같이 온다
        { id: 'guild_brawl', weight: 2, cooldown: 30,
          omen: '주막에서 모험가 패거리끼리 눈을 흘기는 게 보인다.',
          when: `${QUIET} and guild >= 1`,
          effects: [{ set: 'unrest', expr: 'clamp(unrest + 4, 0, 100)' }, { set: 'gold', expr: 'max(0, gold - 10 - rand(0, 20))' }],
          notify: '[주막이 부서졌다] 모험가 패거리끼리 술값인지 전리품 몫인지로 붙었다. 탁자 몇 개와 누군가의 이 몇 개가 '
            + '나갔다. 수리비는 영주 앞으로 청구서가 왔다 — 누가 먼저 칼을 뽑았는지는 이번 장면에서 정하라.' },
        // 사냥에서 돌아온 모험가가 척후가 가는 쪽 이야기를 푼다 — 그 방향 답사가 한 걸음 빨라진다 (종류별 몫대로 — pushFx)
        { id: 'adv_rumor', weight: 2, cooldown: 30,
          omen: '사냥에서 돌아온 모험가들이 척후가 가는 쪽 길을 두고 수군거린다.',
          when: `${QUIET} and guild >= 1 and explore_dir != "없음"`,
          effects: pushFx(15),
          notify: '[모험가가 들은 이야기] 사냥에서 돌아온 모험가가 척후들이 가는 쪽 이야기를 풀어놓았다 — 지름길 하나, '
            + '피할 자리 하나. 척후가 그만큼 빨라진다. 무슨 이야기였는지는 이번 장면에서 정하라.' },

        // ── 혼담 (§14-4) ── 번영할수록 차지하러 온다 [유저]. 명성 30 · 90일 이후 · 한 번 오면 75일은 조용 · 차지된 뒤엔 안 온다.
        //   누가 오나는 그 가문의 인식·그 사람의 호감·계승 판세가 가른다 (SUITORS.gate). 안 고르면(3턴) "시간을 청한다" — 서른 날 뒤 다시 온다.
        ...SUITORS.map((s) => ({
          id: `suit_${suitId(s)}`, weight: 2, cooldown: 180, omen: s.omen,
          when: `${QUIET} and spouse == "없음" and suit == "없음" and day >= suit_next and fame >= 30 and ${s.gate}`,
          effects: [{ set: 'suit_next', expr: 'day + 75' }],
          notify: s.ask + ' 이 세계에서 남자에게 가장 큰 영예는 강한 여자에게 선택받아 보호받는 것이다 — 받아들이면 혼약, 예순 날 뒤 혼례다.',
          timeout: 3,
          choices: [
            { label: '받아들인다', effects: acceptFx(s),
              inject: `The Baron accepts — ${s.label}'s side claims him. Betrothal now; the wedding in sixty days.` },
            { label: '정중히 물린다', effects: refuseFx(s, 6, 8),
              inject: `The Baron declines ${s.label}'s suit with courtesy. It will be remembered.` },
            { label: '생각할 시간을 청한다',
              effects: [{ set: 'suit', expr: JSON.stringify(s.k) }, { set: 'suit_until', expr: 'day + 30' }],
              inject: `The Baron asks for time. ${s.label}'s side will come back for an answer in thirty days.` },
          ],
        })),
      ],
    },
  },

  // ── 상태 지시문 ──
  //
  // 판별 기준 하나로 추렸다: **지시문은 AI가 모르는 것만 말한다.**
  // 아는 것을 어떻게 하라고 시키면 railroading이고, 매 판이 똑같아진다.
  //
  // 통과하는 세 가지:
  //   ① 시스템만 아는 사실 — 세납액, 재해 잔여일, 그 축일이 뭐 하는 날인지
  //   ② 모델이 잊는 것 — 재해가 아직 안 끝났다
  //   ③ 모델의 기본 성향을 거스르는 것 — 연명 단계인데 재건을 말하려 드는 경향
  //
  // 떨어진 것 (25 → 11):
  //   · 상태 블록에 이미 있는 값을 산문으로 되풀이 — food_low, health_bad, unrest_high,
  //     threat_high, winter, harsh_weather, broke, deals_on …
  //     척도(열악함/취약/빈 금고)가 이미 블록에 실려 나간다. 그림은 AI가 그리면 된다.
  //   · 인물이 어떻게 굴어야 하는지 규정 — ally_cold / ally_warm / ally_counsel.
  //     "유대 40"은 변수로 관리할 값이지만 "유대가 낮으면 가시가 섞인다"는 서사다.
  //     게다가 아데레의 성격은 로어북 시트에 있다 — 여기 또 적으면 두 벌이 어긋난다.
  //     상태 블록의 '동행 아데레(책사, 유대 데면데면)' 한 줄이면 모델은 알아서 조절한다.
  //
  // ⚠ 조건이 겹치면 여러 줄이 한꺼번에 나간다. 같은 축은 서로 배타적으로 끊었다.
  directives: [
    // ── 문턱을 넘었다는 신호만. 장면은 안 그린다 ──
    // 상태 블록은 값을 평평하게 늘어놓을 뿐이라 "지금 무엇이 비상인가"가 안 드러난다.
    // 그 우선순위 하나만 준다. 배급 줄이니 곪은 상처니는 AI가 알아서 그린다.
    { id: 'famine', when: 'food <= 0',
      text: '[PRIORITY] The granary is empty and people go hungry today. This is the center of the scene, not background.' },
    { id: 'thirst', when: 'water <= 0',
      text: '[PRIORITY] There is no drinking water. Thirst outruns hunger; this outranks everything else today.' },
    // ③ 모델의 성향을 거스르는 줄. 곳간이 비어 가면 모델은 누군가를 보내려 든다 — 그건 ISOLATION이 막는다.
    // 막기만 하고 대안을 안 주면 모델은 장면을 체념으로 끝낸다. 무엇이 허용되는지 여기서 말한다.
    // 하드 프리셋이 이 상태로 시작하므로 첫 턴부터 이 줄이 붙는다.
    { id: 'starving_soon', when: 'food > 0 and food_days <= 5',
      text: '[HUNGER] {food_days} days of food left and the fields do not cover what is eaten. Nothing is coming from '
        + 'outside. What is left is the ground itself — the river, the woods, roots, snares, whatever the folk of a '
        + 'hungry country already know how to eat. That is work, not luck: it costs hands, it takes days, and someone '
        + 'has to decide who goes. A place that actually starts feeding people is a new entry in the farmland list.' },

    // ── 모델의 기본 성향을 거스르는 것 ──
    { id: 'phase_survive', when: 'phase == "연명"',
      text: '[TONE] Still bare survival. Do not speak of rebuilding or prosperity — getting through today is the whole of it.' },
    { id: 'morale_good', when: 'morale >= 60 and food_days > 10',
      text: '[TONE] Things are genuinely good right now. Do not render it stingily — good days are rare here.' },

    // ── 시스템만 아는 사실 ──
    { id: 'disaster_on', when: 'disaster_days > 0',
      text: '[ONGOING] {disaster} — {disaster_days} more days to run. Do not write it as resolved before it ends.' },
    // 축일이 뭐 하는 날인지는 어디에도 없다. {fest_desc}가 그걸 나른다.
    { id: 'fest_today', when: 'fest_in == 0',
      text: '[TODAY — {fest}] {fest_desc} Build the scene around this day. If the holding is in a bad way, it is observed badly.' },
    { id: 'fest_soon', when: 'fest_in >= 1 and fest_in <= 10',
      text: '[UPCOMING] {fest_when} is {fest} — {fest_in} days out. {fest_desc}' },
    // 생일 — 시스템은 날짜만 안다. 남작이 그걸 아는지, 누가 챙기는지는 서사가 정한다 (BDAY).
    { id: 'bday_today', when: 'bday_who != "" and bday_in == 0',
      text: '[TODAY — {bday_who}\'s birthday] Whether the Baron knows, and whether anyone marks it, follows from the story '
        + 'so far — a word from someone close, a quiet gesture, or nothing at all. Let it touch the day; it takes over '
        + 'the scene only if the Baron makes it so.' },
    { id: 'bday_soon', when: 'bday_who != "" and bday_in >= 1',
      text: '[UPCOMING] {bday_who}\'s birthday — {bday_in} days out. Those close to {bday_who} would know; '
        + 'the Baron knows only if he was told or already knew.' },
    // 세납액은 시스템이 계산한다. 모델은 이 숫자를 알 방법이 없다.
    { id: 'tribute_due', when: 'fest == "세납일" and fest_in <= 12',
      text: '[TRIBUTE] Tribute day is {fest_in} days off. {tribute} is owed; the treasury holds {gold}.' },
    { id: 'appt_due', when: 'appt != "" and appt_in <= 0',
      text: '[SCHEDULED] Today was set aside for this — {appt}. If it is put off, show why.' },
    { id: 'appt_near', when: 'appt != "" and appt_in >= 1 and appt_in <= 3',
      text: '[SCHEDULED] {appt_in} days out — {appt}.' },

    // ── 탐사 ──
    // 시스템만 아는 사실이다 — 척후가 어디까지 훑었는지는 서사 어디에도 안 적혀 있다.
    { id: 'scouting_on', when: 'explore_dir != "없음"',
      text: '[SCOUTING] Scouts are working {explore_dir} — how close each kind of find is: {scouting}. '
        + 'What they bring back is fragments, not answers: a track, a smell on the wind, a shape seen at distance. '
        + 'Do not let them deliver the find itself until the system says they have. What the Baron sees with his '
        + 'own eyes may stand as a lead — a thing noted in the ledger, not yet a discovery.' },
    { id: 'scouting_close', when: 'explore_dir != "없음" and scout_top >= 80',
      text: '[SCOUTING] They are close to whatever is out there. The fragments are starting to line up.' },
    // 둥지 (§16) — 시스템만 아는 사실이다: 세력과 자라는 속도는 서사 어디에도 안 적혀 있다.
    //   세력 척도를 말로 준다 — 없으면 "고블린 굴 하나쯤"을 셋이서 한 장면에 쓸어 버린다(치울 거리가 사라진다).
    { id: 'lairs_known', when: 'lair_sum > 0',
      text: '[THREATS] Known lairs: {lairs_txt}. Each grows if left alone, and the raids come from where they sit. '
        + 'Strength runs 1–10: a 3 is a pack a few armed men can break, a 7 needs a real force or several fights. '
        + 'Show what clearing one actually costs.' },

    // ── 길 ──
    // 시스템만 아는 사실이다: 어느 길이 며칠째 막혀 있는지는 서사 어디에도 안 적혀 있다.
    { id: 'route_shut', when: 'route != "없음"',
      text: '[ROUTE CLOSED] {route} has been impassable and is expected to stay shut about {route_days} more days. '
        + 'Nothing moves along it in either direction — no cart, no envoy, no letter. Standing trade on that road pays '
        + 'a fraction meanwhile ({deals_net} against {deals} a day). Whoever insists on travelling it takes a real risk. '
        + 'It can be opened early by doing something about the cause, not by waiting.' },

    // ── 고용 ──
    // 시스템만 아는 숫자다. 이 줄이 없으면 모델은 메이드가 그냥 걸어 들어오게 쓴다.
    { id: 'hire_ready', when: `gold >= fee_J`,
      text: '[RECRUITMENT] The treasury could cover a request to the Academy now — {hire_txt} in gold, and at this '
        + 'reputation they will release {hire_open}. Only the named graduates exist; the Corps does not send nameless '
        + 'girls, and nobody arrives until the Baron actually sends the request and the fee. '
        + 'The Sisterhood works the same way but calls the fee a donation — and it weighs its own regard, not the Academy\'s: '
        + 'right now the Cathedral would send {sis_open}.' },
    // 주교가 오는 이레 — 시스템만 아는 "그녀가 무엇을 볼지"를 서사에 건넨다 (§14-3). 영주가 준비할 수 있게 (공개된 채점표)
    // 차지된 남작 (§14-4) — 정조역전에서 혼약·혼인이 무엇을 뜻하는지는 시스템만 안다(상태 블록엔 이름뿐). 매 턴 짧게
    { id: 'claimed', when: 'spouse != "없음"',
      text: '[CLAIMED] The Baron has been claimed — {spouse_txt}. In this world a woman claims a man and takes responsibility for him: '
        + 'her side now counts him as its own, other houses no longer court him, and what he does reflects on her.' },
    { id: 'bishop_coming', when: 'bishop_at > 0',
      text: '[THE BISHOP IS COMING] Bishop Beatrix arrives {bish_in} to look at this place — she comes to judge, not to help, '
        + 'and her regard cannot be bought. What she would see as things stand: {bish_txt}. She holds concealment to be the '
        + 'first sin; a hidden allegiance or hidden suffering is what she looks for.' },
    // 급료가 밀리는 건 시스템만 아는 사실이다. 그리고 이 사람들은 갈 데가 있다.
    { id: 'wages_unpaid', when: 'gold <= 0 and count(corps) > 0',
      text: '[UNPAID] The treasury is empty and {payroll} a day in wages is owed to trained professionals with '
        + 'somewhere else to go. They do not walk out on the first missed day. They notice, and they talk to each other.' },
    { id: 'hire_locked', when: `gold < fee_J and fame < 25`,
      text: '[RECRUITMENT] Neither the Academy nor the Cathedral would send anyone here yet — no name to speak of and '
        + 'nothing in the treasury. A junior would cost about {fee_J}. Anyone who serves at Veridia right now serves for '
        + 'reasons of their own.' },

    // ── 수입 ──
    // 시스템만 아는 사실이다. 곳간이 아직 차 있어서 서사가 위기를 못 알아본다.
    { id: 'supply_cut', when: 'route != "없음" and count(supply) > 0',
      text: '[SUPPLY CUT] The road is shut, so the standing deliveries have stopped — nothing is arriving. '
        + 'The granary is still what it was this morning; the shortfall shows up over the days ahead, not today. '
        + 'People who are used to the carts coming will notice before the figures do.' },

    // ── 거처 ──
    // 수용 한계는 시스템만 아는 숫자다. 이 줄이 없으면 모델은 사람이 계속 흘러드는 것처럼 쓴다.
    { id: 'housing_full', when: 'pop >= cap',
      // §14: 누가 더 들어오나는 이제 관문 방침이 정한다 — 받아들임이면 거처가 없어도 들어와 남의 바닥에서 잔다
      text: '[HOUSING] Every roof is taken — {pop} people to {cap} places. Anyone let in through the gate now sleeps on '
        + "someone else's floor. The crowding is a daily fact: shared floors, short tempers, sickness moving fast. Building more is the only way out." },

    // ── 흘러드는 사람들 · 모험가 길드 (§14) ──
    // 시스템만 아는 것: 관문 앞에 몇이 있고 방침이 무엇인지 — 모델은 이걸 모르면 관문 장면을 텅 비게 쓰거나 멋대로 들인다.
    { id: 'gate_waiting', when: 'drifters >= 15',
      text: '[AT THE GATE] {drifters} drifters are camped outside the south gate — families who lost their homes in the war, '
        + 'discharged soldiers, sellswords with no war left to sell to. The gate order stands at "{drift_policy}"; the system lets '
        + 'people in or sends them on each day by that order, so never settle them yourself. They belong in any scene at the gate '
        + 'or on the south road — hunger, bargaining, someone asking for the Baron by name.' },
    { id: 'bandits_out', when: 'bandits >= 40',   // bandit_txt "출몰"과 같은 문턱 — "소문"(15~39)엔 이 줄이 과하다
      text: '[BANDITS] Bandits on the roads: {bandit_txt}. Most of them are people who had nowhere to go after the war. '
        + 'Caravans hire guards or stay away; travellers arrive robbed or not at all. Whose band it is and who leads it is yours '
        + 'to decide — keep it consistent once named.' },
    { id: 'guild_here', when: 'guild >= 1',
      text: "[ADVENTURERS] The Adventurers' Guild keeps a {guild_txt} here — ex-mercenaries turned monster hunters who drink, "
        + 'brag, pick fights and spend money in town. They clear land only for posted bounties; a bounty is posted only on the '
        + "Baron's order, so they do not sweep the country on their own." },

    // ── 바깥 ──
    // 모델의 제일 센 버릇을 거스르는 줄이다. 곤경에 빠뜨려 두면 모델은 누군가를 보낸다 —
    // 지나가던 상단, 소식을 들은 수도원, 마침 근처였던 기사. 그런 게 올 수 없는 땅이라는 걸
    // 로어북은 첫 턴에나 말해 주고 만다. 이건 조건이 풀릴 때까지 매 턴 말한다.
    { id: 'unknown_land', when: 'rel_top < 25',
      text: '[ISOLATION] No neighbouring domain has any reason to look here — {neighbors}. '
        + 'Nothing arrives by chance: no caravan takes this road, no envoy, no relief. '
        + 'Whoever appears was sent for, is lost, is fleeing, or wants something. Never solve a shortage with a passing stranger.' },
    { id: 'known_land', when: 'rel_top >= 25',
      text: '[OUTSIDE] Veridia is on other maps now — {neighbors}. '
        + 'Attention runs both ways: it brings offers, and it brings people who come to assess what is here.' },

    // ── 메타 ──
    // 통지 하나하나에 "이건 네가 정해라"를 적는 대신 규칙으로 한 번에 준다.
    // 이게 없으면 폭풍이 늘 지붕을 날리고, 수로를 지은 영지에서도 수로가 안 넘친다.
    // 탐사 발견에는 이 원칙을 적용해 놓고 랜덤 사건에는 빠뜨렸던 걸 메우는 줄이다.
    { id: 'event_detail', when: 'day >= 0',
      text: '[EVENT DETAIL] A system notice fixes only two things: what kind of thing happened, and what it already '
        + 'cost in figures. Everything else is yours — which building, which field, whose door, what it looked like '
        + 'and who saw it. Choose from what this holding actually has: the infra, houses, farms, sites and people '
        + 'listed above. Never damage or invoke something that has never been built here. If a channel was dug, a '
        + 'storm can burst it; if there is no channel, the same storm has to find something else to ruin.' },

    // ── 메타: 이건 규칙이라 성향과 무관하게 매 턴 필요하다 ──
    { id: 'no_numbers', when: 'day >= 0',
      text: '[WRITING RULE] The figures above are your basis for judgment only. Never transcribe numbers or tables into the prose. '
        + 'Not "food 781" but "the granary will hold two months" — render them as something a person would feel. '
        + 'Never write against the figures: no feasting while they starve, no one following gladly when morale is on the floor.' },
  ],
  // ── 판정 (P4) — 성패를 AI 기분이 아니라 주사위가 정한다 ──
  // 개방 원칙과의 궁합: 판정은 시도의 "이름"을 모른다. 보정식이 지금 상태(담당 배치·인력·사기)를
  // 읽을 뿐이라, 유저가 어떤 기상천외한 잔치를 열든 성패 기계는 같은 것을 쓴다.
  // 등급 effects의 숫자는 시스템 공식(clamp·상한)을 그대로 따른다.
  checks: [
    { id: 'chk_fest', label: '잔치 판정',
      roll: 'rand(1, 20)',
      mod: 'round(morale * 0.1) + round(d_home)',   // 민심과 가사 담당의 솜씨가 잔치를 만든다
      vs: 14,
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [{ set: 'morale', expr: 'clamp(morale + 14, 0, 100)' },
            { set: 'fame', expr: 'clamp(fame + 4, 0, 100)' },
            { set: 'unrest', expr: 'clamp(unrest - 6, 0, 100)' }],
          inject: 'The feast becomes the stuff of local legend — describe one moment people will retell for years.' },
        { when: 'total >= vs', label: '성공',
          effects: [{ set: 'morale', expr: 'clamp(morale + 8, 0, 100)' },
            { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' }],
          inject: 'A good feast, warmly received.' },
        { label: '실패',
          effects: [{ set: 'morale', expr: 'clamp(morale + 2, 0, 100)' }],
          inject: 'The feast misfires somehow — burnt food, a brawl, rain, an unwelcome guest. People ate, but the mood soured.' },
      ] },
    { id: 'chk_drill', label: '훈련 판정',
      roll: 'rand(1, 20)',
      mod: 'round(d_guard) + round(army * 0.05)',   // 호위 담당이 교관 노릇을 한다
      vs: 12,
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [{ set: 'army', expr: 'min(army + 6, round(pop * 0.2))' },
            { set: 'threat', expr: 'clamp(threat - 4, 0, 100)' },
            { set: 'morale', expr: 'clamp(morale - 1, 0, 100)' }],
          inject: 'The recruits surpass expectations — word of disciplined ranks spreads beyond the walls.' },
        { when: 'total >= vs', label: '성공',
          effects: [{ set: 'army', expr: 'min(army + 4, round(pop * 0.2))' },
            { set: 'morale', expr: 'clamp(morale - 2, 0, 100)' }],
          inject: 'Hard drilling, decent soldiers.' },
        { label: '실패',
          effects: [{ set: 'army', expr: 'min(army + 1, round(pop * 0.2))' },
            { set: 'morale', expr: 'clamp(morale - 4, 0, 100)' },
            { set: 'health', expr: 'clamp(health - 2, 0, 100)' }],
          inject: 'The drill goes wrong — an injury, a quarrel, or plain exhaustion. Few useful soldiers came of it.' },
      ] },
    { id: 'chk_survey', label: '답사 판정',
      roll: 'rand(1, 20)',
      mod: 'round(d_scout) + round(scout_men * 0.2)',
      vs: 13,
      // 진척은 지금 훑는 방향(explore_dir)에만, 종류별 몫대로 갈라 붙는다 (pushFx). 100을 넘기면 그 턴 정산에서 바로 발견이 나온다.
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [
            ...pushFx(30),
            { set: 'morale', expr: 'clamp(morale + 2, 0, 100)' }],
          inject: 'The survey party finds far more than expected — let the land itself surprise them.' },
        { when: 'total >= vs', label: '성공',
          effects: pushFx(18),
          inject: 'Steady progress through rough country.' },
        { label: '실패',
          effects: [
            ...pushFx(5),
            { set: 'morale', expr: 'clamp(morale - 3, 0, 100)' },
            { set: 'health', expr: 'clamp(health - 1, 0, 100)' }],
          inject: 'The push goes badly — lost trails, a scare, someone hurt. They came back with little.' },
      ] },
    // ── 현상금 (§14) — 메이드를 보내는 대신 돈으로 치우는 길. 길드가 없으면 관문 게시판에 붙이고 관문 앞 칼잡이 떠돌이가 받는다
    //   (떠돌이 20명마다 +1, 최대 +3). 길드가 있으면 전문가가 받아 크게 오른다(규모당 +3, 모험가 10명당 +1). 상대가 셀수록 어렵다.
    // 몬스터를 치운 땅은 북쪽 변경이 세는 단 하나의 보고다 [원본 공작령 지도] — 성공하면 모르웬 쪽(rel_n)에 닿는다.
    // 탐사 v2 (§16): 알려진 둥지가 있으면 가장 센 것을 노린다 — 난이도는 그 세력(8 + 세력), 결과는 세력을 깎는다(0이면 토벌 이벤트).
    //   둥지가 없으면 종전대로 근처를 어슬렁대는 것들을 쳐서 위협 수치만 깎는다.
    { id: 'chk_bounty_beast', label: '몬스터 현상금 판정',
      roll: 'rand(1, 20)',
      mod: 'guild * 3 + round(adv_n / 10) + min(3, floor(drifters / 20))',
      vs: 'lair_top != "" ? 8 + lair_top_str : 10 + round(threat / 12)',
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [...huntFx(5), { set: 'threat', expr: 'hunt_target != "" ? clamp(threat - 8, 0, 100) : clamp(threat - 14, 0, 100)' },
            { set: 'rel_n', expr: 'clamp(rel_n + 3, 0, 100)' }, { set: 'fame', expr: 'clamp(fame + 1, 0, 100)' }],
          inject: 'The adventurers bring back proof of a nest broken — heads, hides, a map mark. If a lair was known, it was the worst '
            + 'of them, and it is badly hurt. The report travels north.' },
        { when: 'total >= vs', label: '성공',
          effects: [...huntFx(3), { set: 'threat', expr: 'hunt_target != "" ? clamp(threat - 5, 0, 100) : clamp(threat - 9, 0, 100)' },
            { set: 'rel_n', expr: 'clamp(rel_n + 2, 0, 100)' }],
          inject: 'The bounty is claimed — the worst known lair (or whatever prowls near the holding) is thinned out.' },
        { label: '실패',
          effects: [...huntFx(1), { set: 'threat', expr: 'hunt_target != "" ? clamp(threat - 2, 0, 100) : clamp(threat - 3, 0, 100)' }],
          inject: 'The adventurers come back with little and a wounded man — the money is mostly gone.' },
      ] },
    // ⚔️ 토벌 출정 (§16 신설) — 현상금이 돈으로 치우는 길이면 이건 상비군으로 치우는 길. 가장 센 둥지를 노린다.
    //   상비군 6명당 +1, 호위 직무(d_guard) 그대로 — 병력은 실패할수록 많이 잃는다.
    { id: 'chk_sortie', label: '토벌 출정 판정',
      roll: 'rand(1, 20)',
      mod: 'round(army / 6) + round(d_guard)',
      vs: '8 + lair_top_str',
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [...huntFx(6), { set: 'army', expr: 'max(0, army - 1)' }, { set: 'fame', expr: 'clamp(fame + 2, 0, 100)' },
            { set: 'rel_n', expr: 'clamp(rel_n + 2, 0, 100)' }],
          inject: 'The column breaks the lair in one hard day — few losses, and the ground around it falls quiet.' },
        { when: 'total >= vs', label: '성공',
          effects: [...huntFx(4), { set: 'army', expr: 'max(0, army - 2)' }, { set: 'morale', expr: 'clamp(morale + 1, 0, 100)' }],
          inject: 'A hard fight — the lair is badly hurt but not finished, and the column brings back its wounded.' },
        { label: '실패',
          effects: [...huntFx(1), { set: 'army', expr: 'max(0, army - 3)' }, { set: 'morale', expr: 'clamp(morale - 4, 0, 100)' },
            { set: 'health', expr: 'clamp(health - 1, 0, 100)' }],
          inject: 'The assault goes wrong — an ambush, bad ground or plain numbers. The column falls back with losses.' },
      ] },
    { id: 'chk_bounty_bandit', label: '도적 현상금 판정',
      roll: 'rand(1, 20)',
      mod: 'guild * 3 + round(adv_n / 10) + min(3, floor(drifters / 20))',
      vs: '10 + round(bandits / 12)',
      grades: [
        { when: 'total >= vs + 5', label: '대성공',
          effects: [{ set: 'bandits', expr: 'max(0, bandits - 25)' }, { set: 'unrest', expr: 'clamp(unrest - 3, 0, 100)' }],
          inject: 'The band is broken — its leader brought back in chains or not at all. The roads are quiet for a while.' },
        { when: 'total >= vs', label: '성공',
          effects: [{ set: 'bandits', expr: 'max(0, bandits - 15)' }],
          inject: 'A bandit camp is burned out; the rest scatter.' },
        { label: '실패',
          effects: [{ set: 'bandits', expr: 'max(0, bandits - 4)' }],
          inject: 'The bandits knew the ground better. A skirmish, a few caught, the band itself untouched.' },
      ] },
  ],

  // ── 액션 (P4) — 보편 행정 스위치만, 사업 종류는 영구 금지 (개방 원칙 §1-4) ──
  // 서사로 말하면 보조 AI가 자주 놓치거나 숫자에 안 닿는 반복 지시 5개. 라벨 맨 앞
  // 이모지가 곧 버튼 아이콘. 판정 달린 셋은 "무장 → 전송 시 굴림 → 같은 턴 서사 반영".
  actions: [
    { id: 'ration_cut', label: '🍲 배급 축소', mode: 'oneshot',
      when: 'rations == "평시"',
      effects: [{ set: 'rations', expr: '"절약"' }],
      inject: 'The Baron orders rations cut by a quarter. The granary drains slower; the people eat thinner and know it.' },
    { id: 'ration_back', label: '🍚 배급 복구', mode: 'oneshot',
      when: 'rations == "절약"',
      effects: [{ set: 'rations', expr: '"평시"' }],
      inject: 'Full rations are restored. Relief at the tables tonight.' },
    { id: 'act_fest', label: '🎉 축일 잔치', mode: 'oneshot', cooldown: 30,
      when: 'gold >= 80 and food >= 150 and disaster == ""',
      check: 'chk_fest',
      effects: [{ set: 'gold', expr: 'max(0, gold - 80)' }, { set: 'food', expr: 'max(0, food - 150)' }],
      inject: 'The Baron throws a feast for the holding — 80 gold and 150 food are spent on it.' },
    { id: 'act_drill', label: '⚔️ 훈련 소집', mode: 'oneshot', cooldown: 15,
      when: 'able >= 20 and food >= 50',
      check: 'chk_drill',
      effects: [{ set: 'food', expr: 'max(0, food - 30)' }],
      inject: 'The Baron calls a muster and drills the able-bodied — 30 food goes to the training tables.' },
    // 방향이 없으면 잠근다 (2026-11-21 유저 실기) — 진척(pushFx)은 지금 훑는 방향에만 붙으니, "없음"에서 누르면
    //   식량 20만 쓰고 진척은 어디에도 안 쌓였다(실패면 사기·보건까지 깎였다).
    { id: 'act_survey', label: '🧭 집중 답사', mode: 'oneshot', cooldown: 12,
      when: 'scout_men >= 3 and explore_dir != "없음"',
      check: 'chk_survey',
      effects: [{ set: 'food', expr: 'max(0, food - 20)' }],
      inject: 'The Baron sends the scouts on a hard push into the current survey direction, provisioned with 20 food.' },
    // ── 현상금 (§14) — 길드가 없어도 건다(관문 게시판 — 칼잡이 떠돌이가 받는다). 돈은 거는 순간 나간다(결과와 무관).
    { id: 'act_bounty_beast', label: '🗡️ 몬스터 현상금', mode: 'oneshot', cooldown: 7,
      when: '(threat >= 10 or lair_sum > 0) and gold >= bounty_cost',
      check: 'chk_bounty_beast',
      effects: [{ set: 'gold', expr: 'max(0, gold - bounty_cost)' }],
      inject: "The Baron posts a monster bounty — at the Adventurers' Guild if there is one, otherwise on the board by the "
        + 'south gate where drifting sellswords read it — and pays it out of the treasury.' },
    { id: 'act_bounty_bandit', label: '🪓 도적 현상금', mode: 'oneshot', cooldown: 7,
      when: 'bandits >= 10 and gold >= bounty_cost',
      check: 'chk_bounty_bandit',
      effects: [{ set: 'gold', expr: 'max(0, gold - bounty_cost)' }],
      inject: "The Baron posts a bounty on the road bandits — at the Adventurers' Guild if there is one, otherwise on the "
        + 'board by the south gate — and pays it out of the treasury.' },
    // §16 — 상비군으로 둥지를 친다. 현상금과 달리 돈이 아니라 사람이 든다(병력 손실은 판정 등급이).
    { id: 'act_sortie', label: '⚔️ 토벌 출정', mode: 'oneshot', cooldown: 10,
      when: 'army >= 5 and lair_sum > 0 and food >= 20',
      check: 'chk_sortie',
      effects: [{ set: 'food', expr: 'max(0, food - 20)' }],
      inject: 'The Baron marches the standing troops against the strongest of the known lairs (see THREATS), '
        + 'with 20 food for the column.' },
    // §14-3 — 폐허 예배당 재건. 공사는 보통 서사(projects)지만 이건 교단 줄기의 문이라 버튼으로 — 값·공기·완공 통지가 시스템 몫
    { id: 'act_chapel', label: '⛪ 예배당 재건', mode: 'oneshot',
      when: 'chapel == 0 and chapel_at == 0 and gold >= chapel_cost',
      effects: [{ set: 'gold', expr: 'max(0, gold - chapel_cost)' }, { set: 'chapel_at', expr: 'day + chapel_days' }],
      inject: 'The Baron orders the ruined chapel on the hill rebuilt — timber, a mason, the defiled altar scrubbed clean — and pays '
        + 'for it out of the treasury. It will take some weeks; the system announces when the roof is on.' },
    // §14-4 — 혼약 파기. 혼례 전까지만 (혼인은 못 무른다). 차지하겠다던 쪽을 물린 것 — 그 가문과 그 사람에게 큰 원한, 소문도 난다.
    //   버튼은 무장(다음 전송에 집행)이라 누른 채 보내기 전엔 되돌릴 수 있다.
    { id: 'act_break_troth', label: '💔 혼약을 깬다', mode: 'oneshot',
      when: 'spouse != "없음" and wed_at > 0',
      effects: [...fxByWho('spouse', (s) => refuseFx(s, 25, 25)), { set: 'fame', expr: 'clamp(fame - 8, 0, 100)' },
        { set: 'suit_next', expr: 'day + 120' }, { set: 'spouse', expr: '"없음"' }],
      inject: 'The Baron breaks off the betrothal. In this world a woman who claimed a man has been refused after the fact — '
        + 'her house takes it as an insult, and the story travels.' },
  ],

  // ── AI 관할과 그 상한 ──
  // 상한이 없으면 "왕가에서 지원이 왔다"로 식량 5만을 만들어 낸다.
  // 있으면 서사는 자유롭게 두면서 숫자만 현실에 묶인다.
  updater: {
    model: 'aux',
    allow: [
      { id: 'time' }, { id: 'weather' },   // 날짜·계절은 이제 파생이라 손댈 수 없다
      { id: 'location' }, { id: 'disaster' }, { id: 'focus' }, { id: 'alert' },
      { id: 'stock' }, { id: 'corps' }, { id: 'houses' }, { id: 'infra' }, { id: 'farms' }, { id: 'sites' },
      { id: 'staff' }, { id: 'contacts' },
      // 빚·약속과 공사는 계약과 같은 전사(옮겨 적기) 규율 — guide의 FAVORS/PROJECTS 항목이 선을 긋는다.
      // projects_n은 절대 열지 않는다 (완공 감지 내부 카운터).
      { id: 'favors' }, { id: 'projects' },
      // §14-2 맡은 청원 — 보조는 **지우기만** (이행). 넣는 건 청원함 버튼. 사례는 줄 끝 숫자를 옮겨 적는다 (두 건 한 턴까지)
      { id: 'petitions' }, { id: 'pet_pay', maxGain: 1600 },
      // §14-3 광휘회 — 교단의 시선은 이웃처럼 "소식이 닿았을 때"만, 십일조는 영주의 명령일 때만. 예배당·주교는 시스템 것
      { id: 'rel_ch', maxDelta: 6 }, { id: 'tithe' },
      // 이웃의 인식. 거리가 있으니 하루에 크게 움직일 수 없다 — 상한이 그걸 대신 지킨다.
      ...NEIGH.map(([id]) => ({ id, maxDelta: 8 })),
      { id: 'ally' }, { id: 'ally_role' },
      // 인물 호감도. 사람 마음은 하루에 크게 안 움직인다.
      // ⚠ mentions — 이번 턴 글에 그 사람 이름이 나왔을 때만 연다(label이 곧 이름이라 true면 된다).
      //   스물여섯을 늘 열어 두면 보조 모델이 그걸 전부 "건드려도 되는 것"으로 읽는다.
      //   나오지도 않은 사람의 호감도가 분위기상 ±1씩 밀리는 게 이 봇에서 제일 조용한 사고였다 —
      //   상한은 크기를 막지 빈도를 못 막는다. 아예 안 보여 주는 게 유일한 방법이다.
      ...CAST_ALL.map(([id]) => ({ id: 'b_' + id, maxDelta: 8, mentions: true })),
      { id: 'appt' }, { id: 'appt_in' }, { id: 'contracts' }, { id: 'supply' },
      // contracts를 AI에게 열어 둔 이유 — 위험한 건 "AI가 등록하는 것"이 아니라
      // "AI가 짐작해서 등록하는 것"이다. 이 둘은 전혀 다르다.
      //   짐작  "상단과 이야기를 나눴다" → 계약을 지어냄            ← 막아야 한다
      //   전사  유저가 "매일 12골드씩 60일"이라 씀 → 옮겨 적음      ← 이건 받아쓰기다
      // guide의 STANDING INCOME 항목이 "숫자가 명시됐을 때만"으로 그 선을 긋는다.
      // 그래도 틀리면 /계약- 이나 패널 ✕로 뺀다 — 목록이라 눈에 보이는 게 이 설계의 이점이다.
      { id: 'labor_policy' }, { id: 'disaster_days', maxDelta: 14 }, { id: 'skip_day', maxGain: 3650 },
      { id: 'route' }, { id: 'route_days', maxDelta: 40 },
      { id: 'stance' }, { id: 'exposed', maxDelta: 15 },   // 유저가 배분을 지시하면 반영
      // 방향은 열어 둔다. 계약과 달리 틀려도 복리로 어긋나지 않는다 —
      // 잘못 가리키면 척후 몇 턴을 버리는 게 전부고, 다음 턴에 고치면 그만이다.
      { id: 'explore_dir' },
      // 탐사 v2 (§16) — 탐사로 찾은 것의 이름(목록 둘 · 둥지 이름), 특산품 가동(한 턴 ±1), 둥지 세력(깎기만 — 올리는 건 시스템의 자람)
      { id: 'specials' }, { id: 'lands' },
      ...EXPLORE.map(([, v]) => ({ id: `resw_${v.slice(4)}`, maxGain: 1, maxLoss: 1 })),
      ...EXPLORE.map(([, v]) => ({ id: `lair_${v.slice(4)}`, maxGain: 0, maxLoss: 5 })),
      ...EXPLORE.map(([, v]) => ({ id: `lairname_${v.slice(4)}`, maxLength: 24 })),
      { id: 'food', maxGain: 400, maxLoss: 300 },   // 거래·약탈·구호·화재
      { id: 'water', maxGain: 300, maxLoss: 200 },
      // ⚠ 금화만 상한이 비대칭이다. 정예 메이드 몸값이 6800인데 손실 상한이 500이면
      //   보조 모델이 고용비를 못 뺀다 — 사람은 왔는데 금고는 그대로인 상태가 된다. 세납도 같은 문제였다.
      //   느슨하게 풀어도 되는 쪽은 손실이다: min 0이 바닥을 받치고, 다 털려도 다시 벌면 된다.
      //   반대로 수입은 조여야 한다. 지어낸 횡재 한 번이면 경제가 영구히 망가진다.
      { id: 'gold', maxGain: 500, maxLoss: 7000 },
      { id: 'pop', maxDelta: 20 },                  // 사건으로 죽거나 흘러드는 정도
      { id: 'army', maxDelta: 30 },
      { id: 'wells', maxDelta: 1 },
      { id: 'health', maxDelta: 12 }, { id: 'morale', maxDelta: 15 },
      { id: 'unrest', maxDelta: 20 }, { id: 'threat', maxDelta: 20 },
      { id: 'fame', maxDelta: 10 },
      // §14 — 관문 방침은 영주의 명령이라 서사로 받는다. 유랑민·도적은 시스템이 굴리고 보조는 **내리기만** (고용해 간 무리, 깨뜨린 도당)
      { id: 'drift_policy' },
      { id: 'drifters', maxGain: 0, maxLoss: 200 },
      { id: 'bandits', maxGain: 0, maxLoss: 30 },
    ],
    // 이 문장은 보조 모델 호출마다 **무조건** 나간다 — 조건부인 지시문보다 더 자주 든다.
    // 그래서 여기가 영어화 이득이 제일 크다. 유저는 이 글을 볼 일이 없다.
    guide: 'Adjust figures only by what actually happened in the narration. Daily consumption, harvest and population '
      + 'change are already settled by the system — never touch them. You change only what the story created as an '
      + 'exception: trade, raids, relief, accidents, consequences. If nothing happened, change nothing.\n'
      + 'TIME: when time moves forward in the narration, put the number of days in skip_day (next morning = 1, '
      + 'three days later = 3, next week = 7, a month later = 30, a whole winter = 90 — the full number, there is no cap). '
      + 'Leave it at 0 while the scene stays within the same day — nothing is '
      + 'consumed and no date passes until you write it. Consumption and harvest settle for exactly that many days and '
      + 'the date and season advance with it — the date is not yours to write. Do not skip past a feast day or a '
      + 'scheduled appointment; pass through it as a scene.\n'
      + 'WEATHER: pick only what fits the season (no heat wave in winter).\n'
      + 'DISASTER: fill disaster only when a new one begins, and put its duration in disaster_days — the system clears it.\n'
      + 'ROADS: route is whichever road is shut. Set it back to "없음" the moment the narration clears it — bandits '
      + 'driven off, a thaw, another ford found — it does not have to run its term, and clearing it early is the '
      + 'point. Never shut a road yourself; only a system notice does that.\n'
      + 'THE GATE: drift_policy is the Baron\'s standing order at the south gate — change it only when the narration shows him '
      + 'giving that order. The system brings drifters in or sends them on every day by that order; never add them to pop yourself. '
      + 'Lower drifters only when a specific group is taken off the road in the narration — hired as soldiers (raise army by the '
      + 'same number), sent on with bread. Lower bandits only when the narration actually breaks a band. Never touch guild — '
      + 'the Guild comes and grows on its own, and bounties go through the Baron\'s buttons.\n'
      + 'APPOINTMENTS: when something is set to happen, write one line in appt and how many days off in appt_in '
      + '(tomorrow = 1). The system counts it down and deletes it once past.\n'
      + 'IMPORTS: supply is for goods arriving on a standing arrangement, one line each, beginning with 식량 or 식수 '
      + 'and ending with the amount per day. The system pays for it automatically, so never also write the cost as a '
      + 'contract — that charges twice. A delivery that happens once moves food or gold directly and goes in no list. '
      + 'While a road is shut the deliveries stop on their own; do not remove the lines for it.\n'
      + 'STANDING INCOME: register a standing item ONLY when BOTH are true — the narration or the user names an '
      + 'explicit recurring amount ("12 gold a day", "for sixty days"), AND the arrangement is actually concluded in '
      + 'this turn. An offer, a proposal, or terms still being haggled over is NOT a contract even when it names a '
      + 'number: "the merchant offered twelve a day" registers nothing; "the baron set his seal to it" does. '
      + 'Never infer one from vague talk. A wrong entry compounds every single day afterwards. When it does qualify, add one line to '
      + 'contracts as "name +perDay" — the number MUST come last with no unit after it ("+12", never "+12G"). '
      + 'For a fixed term add "@+days" (a year is 360 days); the system dates it and drops it when due. '
      + 'Touch gold directly only for money that changed hands once (a sale, a raid, a grant). '
      + 'Never add a deal already listed — check the current contents shown above.\n'
      + 'HIRING: fifteen women can be brought here — twelve maids of the Corps and three sisters. All of them start at '
      + 'the Academy and the Cathedral; none of them is here EXCEPT anyone the corps list above already shows — '
      + 'a starting companion who came with the Baron (no request, no fee; she is simply here). '
      + 'Bishop Beatrix is NOT one of them and can never be hired '
      + 'at any price; she visits and she judges. '
      + 'One joins corps ONLY when the narration shows the request sent, the fee paid and the arrival made; a request '
      + 'in progress puts nothing in the list. On arrival do three things together: add "Name wage" to corps taking '
      + 'the wage for her rank from the figures above, subtract the one-off fee from gold, and give her a small first '
      + 'regard. Never invent a maid or a sister who is not on the roster, and never let one turn up unpaid for. '
      + 'The one exception is a [분원] notice: the Cathedral itself sends a sister to the new branch house — when the narration '
      + 'shows her arrive, add her line with her wage but take no fee (the chapel and the Church\'s regard were the donation). '
      + 'If one leaves, remove her line — the wage stops with her.\n'
      + 'PROJECTS: when construction actually begins in the narration, add one line to projects as "무엇 @+days" — '
      + 'set a realistic duration from the build crew figures above (more builders and a build overseer mean fewer days). '
      + 'The system announces completion; when it does, write the finished thing into infra, farms or wells and describe it. '
      + 'A project merely proposed or funded registers nothing.\n'
      + 'FAVORS: favors is the ledger of debts and promises between the Baron and named parties — one line each '
      + '("모르웬에게 곡물 200 상환 @+30"), the deadline as @+days when one exists. Register only what is actually '
      + 'concluded, and remove the line when it is settled or clearly void — a promise must never vanish silently. '
      + 'The system dates the deadline and counts it down; a line past its deadline stays, shown as overdue, until you '
      + 'remove it — an overdue debt is something the narration should press on or break.\n'
      + 'PETITIONS: petitions holds what the Baron took up from the petition box on his desk — the box\'s buttons write those lines, '
      + 'never you. When the narration shows one actually done, remove its line exactly as stored and copy the number at its end '
      + 'into pet_pay (the system pays it — do not also add it to gold). If it asked for goods or hands — grain sold, timber, '
      + 'soldiers lent — take those out as the narration hands them over. When a neighbouring domain\'s petition is done, move '
      + 'that domain\'s rel_* up once word reaches it. Past its deadline the system drops the line and counts the disappointment — '
      + 'do not remove it for that. A request the Baron grants in person during a scene is a promise: favors, not petitions.\n'
      + 'THE SISTERHOOD: rel_ch is how the High Church regards Veridia. It drifts by itself with the tithe, the sisters serving '
      + 'here and the chapel — move it only for what the Church actually hears of: a donation delivered, a Luminary honoured or '
      + 'mistreated, a heresy sheltered. tithe is the Baron\'s standing order on the Church\'s tenth; change it only when he gives '
      + 'that order — the system pays it daily. The chapel, the Bishop\'s visits and her judgement belong to the system; never write '
      + 'them. The Sisterhood is the kingdom\'s only physicians: they come as the Church, never as hired hands.\n'
      + 'MARRIAGE: in this world women claim men. Suits, betrothals and weddings are the system\'s — they arrive as notices and '
      + 'choices; never write them yourself or record one in favors. What follows from them (regard, a visit, a letter) you record as usual.\n'
      + 'PEOPLE: in staff write only "Name · role" — never appearance or personality, and spell names exactly as the '
      + 'narration spells them (to remove someone the string must match character for character). '
      + 'contacts is the same format but for parties OUTSIDE the holding, added on the first real dealing. '
      + 'Before adding, read the current contents: one party gets one entry, never a second spelling of it.\n'
      + 'SUCCESSION: the three claimants rise and fall on their own — never touch pw_*. stance is whom the Baron '
      + 'backs, and it changes only when he actually commits: a letter sent, levies promised, a word given before '
      + 'witnesses. Wondering aloud is not backing, and neither is being asked. exposed moves by itself too; touch it '
      + 'only when the narration deliberately announces the allegiance or deliberately buries it.\n'
      + 'REGARD: b_* is how one named person feels about the Baron personally — 0 means nothing has passed between '
      + 'them yet, and it goes negative when they are on bad terms. Move one ONLY when that person actually appeared '
      + 'in this turn and something passed between them; a single polite remark is not worth 20. Meeting someone for '
      + 'the first time is a small number, not a large one. This is separate from rel_*: a countess can respect what '
      + 'Veridia is becoming while disliking its lord, and the reverse.\n'
      + 'NEIGHBOURS: rel_* is how much each neighbouring domain knows and thinks of Veridia, 0 meaning they have never '
      + 'heard of it. Move it only when contact actually reached them — an envoy arrived, a caravan stopped, word '
      + 'carried back. Setting out is not arriving: the travel days shown beside each name are the delay, both ways. '
      + 'One domain hearing something does not inform the others.\n'
      // 철수 기준 (2026-11-21 유저 실기) — 08-19 "전원 복귀로 끝나면 철수"가 당일치기 탐사를 매일 저녁 끊었다.
      //   진척은 날이 넘어갈 때만 쌓이는데(span) 그 장면은 늘 마을에서 자는 밤이라 닷새 숲을 돌아도 하루치만 쌓였고,
      //   "오늘도 탐사하러 간다"(남작이 동행)는 척후 파견으로 안 읽혀 다시 켜지지도 않았다. 이제 상시 명령은 밤 귀가로 안 끊기고,
      //   하루짜리 나들이만 전원 복귀가 철수다 — 08-19 사고(하루 원정 뒤 진척이 계속 오름)는 이쪽이 막는다.
      + 'SCOUTS: explore_dir is where the survey party is working — the scouts, or anyone the Baron sends to search a '
      + 'direction (companions leading workers count, and so does the Baron going along himself). Set it the moment the '
      + 'narration sends them out, and again whenever they go back out ("exploring again today"). How it ends depends on '
      + 'the order. A STANDING order — meant for more than today ("for now", "every day", "from now on", "focus on the '
      + 'forest") — stays set while the party searches by day and sleeps at home by night: coming home for the night is '
      + 'NOT a recall. Set "없음" only when the Baron calls the search off, puts the party to other work for days, or '
      + 'sends them elsewhere (then set that direction instead). A ONE-DAY outing ("let\'s look around today") ends when '
      + 'the scene ends with everyone back and no plan to go out again — set "없음". '
      + 'The system tracks how much ground is covered and announces WHEN something is found and of what kind — '
      + 'it never decides what the thing is. Add nothing from exploration unless a [탐사] notice appeared this turn, '
      + 'with ONE exception — a LEAD: when the Baron himself in the narration lays eyes on something real and specific '
      + '(a spring, a ruin, a beast trail), record it as "이름 0" in sites (known, not worked) or a location note in '
      + 'stock. At most one lead per turn, only for things the scene actually showed — never things merely guessed or '
      + 'talked about. A lead is a note, not a find: it yields nothing and opens nothing until real work begins or a '
      + '[탐사] notice makes it real.\n'
      + 'DISCOVERIES: a [탐사] notice says which kind was found — 자원, 지형 or 위협 — and where. The narration names the thing; '
      + 'copy that name, one short line in the narration\'s words: 자원 → specials as "이름 (곳)" (no number — the system '
      + 'prices it), 지형 → lands as "이름 (곳)" (no number), 위협 → lairname_n/w/s/e of that direction. 곳 is the spot the notice names in 「」, '
      + 'copied exactly inside the parentheses — "은빛 목재 (서 숲 초입)" — it is what pins the find on the map. Keep the name itself within 20 characters. Do not raise threat '
      + 'for a found lair — the system does. If the narration named nothing concrete, add nothing — do not invent a name '
      + 'to fill the slot. If the find is a lead already noted (a sites "이름 0" line or a stock note), move it: remove the '
      + 'lead line and add the entry. Nothing found without a [탐사] notice ever goes into specials or lands — that stays a lead.\n'
      + 'SPECIALTIES: raise resw_<dir> by 1 only when the narration shows real work starting on a specialty already in '
      + 'specials from that direction (a pit opened, a crew sent to cut or gather); lower it by 1 if that work is abandoned. '
      + 'What gets built on a land goes to farms/houses/infra as usual, when the narration builds it.\n'
      + 'LAIRS: lower lair_<dir> only when the narration shows real force against THAT lair — 1–2 for a skirmish or a hunt '
      + 'that kills a few, up to 5 for a decisive battle. Never raise it; it grows by itself. At 0 the system announces it cleared.\n'
      + 'BUILDING: five separate lists, and the split is fixed. houses = anywhere people sleep, number last = how '
      + 'many it holds. farms = ground that FEEDS (fields, orchards, pasture, fishing water, mushroom caves), '
      + 'number last = how much farmland quality it adds, 1 for a cleared plot and 4 for a whole valley. '
      + 'sites = places that yield goods to SELL (mines, quarries, salt, clay), number last = gold per day, and 0 '
      + 'while it is merely known about rather than worked. infra = everything else that keeps the place running '
      + '(water works, baths, chapel, forge, walls, roads, storage), name only with no number. stock = goods in '
      + 'store, not places. A farm or a site written without a trailing number counts as zero and the work vanishes '
      + '— always write the number. Add an entry only when the narration says the thing exists or is finished, '
      + 'never when it is merely planned.',
  },

  promptState: {
    // 경과일을 내보내는 이유: 기한부 계약의 "@끝나는날"을 AI가 계산하려면 지금 며칠째인지 알아야 한다
    template: '[베리디아 남작령 — {date} {time} · {season} {weather} · {location} · 경과일 {day}]\n'
      + '다음 축일 {fest_when} {fest} (D-{fest_in}) | 예정 {appt_txt}\n'
      + '국면 {phase} | 주민 {pop} (가용 노동력 {able}, 배분 {labor_policy} → 경작 {farm_men}·건설 {build_men}·경비 {guard_men}·탐사 {scout_men})\n'
      + '직무 배치 {duty_line}\n'
      + '식량 {food} ({food_txt}, 수지 {surplus}/일, 배급 {rations}) | 식수 {water} ({water_txt}, 수지 {water_bal}/일)\n'
      + '재정 {gold} ({gold_txt}, 수지 {net_gold}/일 — 세 {tax}·판매 {sold}·계약 {deals} vs 지출 {upkeep})\n'
      + '지속 수입 {contracts} | 길 {route_txt}\n'
      + '공사 중 {projects} | 빚·약속 {favors} | 맡은 청원 {petitions}\n'
      + '수입 {supply} (식량 +{sup_food}·식수 +{sup_water}, 대금 {import_cost}/일)\n'
      + '사기 {morale_txt} | 보건 {health_txt} | 군사 {army_txt} | 외부보안 {sec_out_txt} | 내부보안 {sec_in_txt} | 명성 {fame_txt}\n'
      + '관문 {gate_txt} | 도적 {bandit_txt} | 모험가 길드 {guild_txt}\n'
      + '탐사 {explore_dir} ({scouting}) · 영토 파악 {survey} — 북 {found_n} · 서 {found_w} · 남 {found_s} · 동 {found_e}\n'
      + '계승 {court_txt}\n'
      + '이웃 {neighbors}\n'
      + '광휘회 {ch_txt}\n'
      + '혼담 청혼 {suit_txt} | 배필 {spouse_txt}\n'
      + '동행 {ally}({ally_role}, 유대 {bond_txt})\n'
      + '군단·수녀 {corps} (봉급 {payroll}/일) | 현지 고용인 {staff}\n'
      + '호감 왕가·동행 {bond0} | 귀족 {bond1} | 광휘회 {bond2} | 메이드 {bond3}\n'
      + '아는 사람 {contacts}\n'
      + '주거 {houses} — 주민 {pop}/{cap} ({crowd_txt})\n'
      + '경작지 {farms} ({farm_txt}) | 자원지 {sites} (산출 {extract}/일)\n'
      + '특산품 {specials} (가동 {spec_worked}/{spec_found}, {spec_income}/일) | 개척지 {lands} (경작 상한 {arable_cap})\n'
      + '인프라 {infra} | 물자 {stock}\n'
      + '목표 {focus}{disaster}{alert}',
    includeEvents: true,
  },
  statusUI: { mode: 'template', collapsible: false, templates: [] },
  // ── 에셋 팩 — 모듈 로어북의 이미지 지침 두 항목을 이식 (2026-09-27, 유저 제공 원문) ──
  // 원본: <🏰|인물_상태_감정> (감정 에셋 모듈) · <🏰💕|인물_nsfw_행위> (NSFW 에셋 모듈, toggle_TerritoryNSFW=1 게이트).
  // 그리는 쪽은 카드 정규식 '에셋'·'야스에셋'이 그대로 한다 — 번들은 정규식을 안 건드린다.
  // by:'main' — 원본이 "인물 대사 바로 앞에 한 장"이라 메인이 서사 자리에 여러 장을 낸다 (얼헌·아틀리에와 같은 결정).
  // ⚠ 원본 지침은 casual을 "그 역할의 기본 복장"이라고만 해서 메이드에게도 casual을 쓰게 뒀는데, 카드 에셋을 세어 보면
  //   메이드는 casual이 없고 bunny뿐이다 (아데레는 cow_bikini뿐, 클라리스만 둘 다). main 모드는 실존 대조가 안 되니
  //   **있는 조합만 보이게** 인물 묶음마다 팩을 나눈다 — 메릴에게 casual이 아예 안 보이면 Meryl_casual_happy를 못 쓴다.
  //   카드 실측(2026-09-27, 1995장): 귀족·수녀 13명 casual·nude·pregnancy / 메이드 11명 bunny·nude·pregnancy /
  //   클라리스 bunny·casual·nude·pregnancy / 아데레 cow_bikini·nude·pregnancy / 26명 전원 nsfw 10종. 감정 22종 공통.
  assets: (() => {
    const EMO = ['admiring', 'ahegao', 'angry', 'aroused', 'bored', 'confused', 'crying', 'despair', 'determined',
      'disgust', 'embarrassed', 'excited', 'happy', 'jealous', 'orgasm', 'sad', 'scared', 'shy', 'smug', 'surprised',
      'thinking', 'worried'];
    const NOBLE = ['Alaric', 'Cassandra', 'Orelia', 'Liliana', 'Eleonora', 'Silvana', 'Valerius', 'Liana', 'Morwen',
      'Beatrix', 'Lapis', 'Celestia', 'Stella'];
    const MAID = ['Yustina', 'Algeria', 'Lirica', 'Cassia', 'Lulu', 'Lara', 'Fiora', 'Livia', 'Meryl', 'Serie', 'Philia'];
    const ACT = ['cowgirl_position_sex', 'cowgirl_position_sex_cum', 'doggystyle_sex', 'doggystyle_sex_cum', 'fellatio',
      'fellatio_cum', 'missionary_sex', 'missionary_sex_cum', 'paizuri', 'paizuri_cum'].map((a) => 'nsfw_' + a);
    const SRC = '베리디아 감정 에셋 모듈 — Veridian Project Integrated Image System';
    const USE = '인물이 말할 때마다 그 대사 바로 앞에 1장 — 인물마다 따로. ';
    const emoPack = (id, who, states, dress, ex) => ({
      id, source: SRC, sep: '_', format: '<🏰|{name}>',
      usage: USE + dress + ' 알몸이면 nude, 임신·배가 부푼 상태면 pregnancy. 예: ' + ex,
      slots: [
        { id: 'who', label: '인물', values: who },
        { id: 'state', label: '복장·상태', values: states, fallback: states[0] },
        { id: 'emo', label: '감정', values: EMO, fallback: 'happy' },
      ],
    });
    return {
      by: 'main',
      packs: [
        emoPack('noble', NOBLE, ['casual', 'nude', 'pregnancy'], '평소 복장은 casual(왕가 드레스·귀족 드레스·수녀복).', '<🏰|Alaric_casual_smug>'),
        emoPack('maid', MAID, ['bunny', 'nude', 'pregnancy'], '메이드의 평소 복장은 bunny(왕립 메이드단 근무복) — casual은 없다.', '<🏰|Philia_bunny_shy>'),
        emoPack('clarice', ['Clarice'], ['bunny', 'casual', 'nude', 'pregnancy'], '근무 중엔 bunny, 사복이면 casual.', '<🏰|Clarice_casual_happy>'),
        emoPack('adere', ['Adere'], ['cow_bikini', 'nude', 'pregnancy'], '아데레의 평소 복장은 cow_bikini — casual은 없다.', '<🏰|Adere_cow_bikini_aroused>'),
        {
          id: 'nsfw', source: '베리디아 NSFW 에셋 모듈 — Veridian NSFW Image System',
          sep: '_', format: '<🏰💕|{name}>',
          when: 'nsfw_on',   // 원본 toggle_TerritoryNSFW 승계 — /수위 0이면 팩째 닫혀 프롬프트에서 빠진다
          usage: '성행위 장면에서만 — 그 행위를 하는 인물 이름_행위 1장. 행위 이름은 목록 그대로(숫자·변형 금지). 장면 밖에선 감정 팩을 쓴다. 예: <🏰💕|Yustina_nsfw_fellatio>',
          slots: [
            { id: 'who', label: '인물', values: [...NOBLE, ...MAID, 'Clarice', 'Adere'] },
            { id: 'act', label: '행위', values: ACT, fallback: 'nsfw_missionary_sex' },
          ],
        },
      ],
    };
  })(),
  // ── 시작 프리셋 ──
  // 새 채팅에서 한 번 누르는 버튼. 수식은 못 쓰고 값만 쓴다. 안 적은 변수는 스키마 시작값 그대로 간다.
  //
  // 두 판을 가르는 축은 셋이고, 셋을 **함께** 민다 (한 축만 반토막 내면 어려워지는 게 아니라 판이 짧아진다).
  //   ① 비축 — 곳간에 며칠치가 있나            보통 14일치 / 하드 3일치
  //   ② 국면 — 땅과 사람이 어떤 상태로 남았나   보통 밭이 살아 있고 우물이 하나 / 하드 밭 전멸·우물 오염·집 절반이 탐
  //   ③ 시련 — 나쁜 일의 문턱                   보통 35 / 하드 85 (위 thr)
  //
  // ⚠ 하드의 arable이 0인 건 실수가 아니라 이 판의 전부다.
  //   계산상 밭 없이는 어떤 인구도 자급이 안 된다(적성 5 언저리가 손익분기). 즉 하드의 첫 수는
  //   "아껴 쓴다"가 아니라 "먹을 자리를 새로 만든다"뿐이고, 그걸 못 하면 반드시 무너진다.
  //   그래서 focus와 alert가 그쪽을 가리키고, starving_soon 지시문이 허용된 길을 알려 준다.
  setup: {
    // ── 난이도 3종 (유저 확정, 2026-08-15) ──
    // 희망적 = 하렘 즐기기용 (영지는 배경) / 보통 = 일반적으로 어려움 / 리얼리티 = 랜디식 혈전.
    // 갈리는 축: hardship(사건 창 + 발동 확률 식) · hire_mult(몸값) · fame(고용 문턱) · 개막 자원.
    // ⚠ 프리셋끼리 갈리는 축은 하나도 생략하지 않는다 — 기본값에 기대면 나중에 스키마 시작값을
    //   손대는 순간 사다리가 조용히 뒤집힌다. 같은 값이어도 세 곳 모두에 적어 둔다.
    presets: [
      {
        id: 'hope',
        label: '🌸 희망적 — 좋은 시절',
        // 영지가 저절로 크진 않지만 저절로 죽지도 않는다. fame 26 — 중급 메이드 문턱(25)이
        // 처음부터 열려 있고 몸값은 6할. 사건은 4.4%/턴, 순풍급(settlers·patron) 창이 제일 넓다.
        set: {
          pop: 120, houses: ['성한 오두막 100', '성채 별채 40'],
          food: 2600, water: 2200, gold: 800,
          health: 42, morale: 52, unrest: 6, threat: 18,
          farms: ['살아있는 밭 5', '개울가 채마밭 2'],   // 적성 7 — 곳간이 저절로 마르진 않는다
          wells: 2,
          infra: ['낡은 병영', '연병장', '대장간', '마을 우물', '돌다리'],
          stock: ['목재 150', '보리 씨 40'],
          route: '없음', route_days: 0, rel_cap: 20, fame: 26,
          rel_ch: 20,                                   // §14-3 — 스텔라가 곁에 있다: 대성당이 이 땅을 지켜보기 직전
          hardship: 10, hire_mult: 60,
          bandits: 0,                                   // §14 — 길 위가 조용한 판
          // 카드 시작 옵션(난이도 0): "중급메이드 메릴과 주니어 수녀 스텔라와 함께 시작" —
          // 프리셋이 corps를 안 심으면 가이드("none of them is here")와 모순되어 보조가 영영 안 올린다 (실사고 2026-08-17)
          corps: ['메릴 8', '스텔라 4'], b_meryl: 20, b_stella: 20,
          focus: '좋은 사람들을 곁에 모으는 것',
        },
      },
      {
        id: 'normal',
        label: '🌾 보통 — 그래도 사람이 산다',
        set: {
          pop: 110, houses: ['남은 오두막 90', '성채 헛간 30'],
          food: 1600, water: 1500, gold: 120,          // 열나흘치. 봄엔 축나고 가을에 메운다
          health: 28, morale: 35, unrest: 12, threat: 34,
          farms: ['묵은 밭 4', '개울가 채마밭 1'],      // 적성 5 — 작지만 살아는 있다
          wells: 1,                                     // 쓸 만한 우물 하나. 이게 곧 식수 자립이다
          infra: ['무너진 병영', '잡초 연병장', '폐허 대장간', '마을 우물'],
          stock: ['목재 100', '보리 씨 20'],
          route: '없음', route_days: 0, rel_cap: 10, fame: 0,
          rel_ch: 10,                                   // §14-3 — 대성당 장부에만 있는 땅
          hardship: 45, hire_mult: 100,                // "일반적으로 어려움" — 구 35/80에서 올림
          bandits: 12,                                  // §14 — 전쟁이 남긴 떠돌이 무리가 소문으로는 있다
          corps: ['메릴 8'], b_meryl: 20,              // 카드 시작 옵션(난이도 1): 메릴과 함께 시작
          focus: '겨울이 오기 전에 밭을 늘리는 것',
        },
      },
      {
        id: 'reality',
        label: '🩸 리얼리티 — 랜디의 혈전',
        // 매 인풋이 생사를 가른다 (림월드 랜디랜덤 철인). 구 '절망'의 개막 + hardship 100 —
        // 사건 8%/턴에 혈전급(horde·granary_rot·deserters) 창 최대, 몸값 1.8배.
        set: {
          // 전쟁이 지나간 자리. 사람이 절반으로 줄었고 남은 절반이 굶는다.
          pop: 70, food: 210, water: 210, gold: 0,     // 딱 사흘치
          health: 12, morale: 12, unrest: 30, threat: 80,
          farms: [],                                    // 다 죽었다. 여기서 다시 만들어야 한다
          wells: 0,
          houses: ['성한 오두막 25', '성채 헛간 20'],    // 수용 45에 일흔 — 처음부터 터져 나간다
          infra: ['불탄 병영', '잡초 연병장', '무너진 대장간', '오염된 우물', '메워진 수로'],
          stock: ['그을린 목재 30'],
          // 산길은 몬스터가 내려오는 길이다. 열나흘은 어차피 곳간을 보고 있을 시간이고,
          // 그동안 랜덤 사건이 안 겹치는 게 오히려 낫다 — 길이 열리는 날부터 세상이 때리기 시작한다.
          route: '북 산길', route_days: 14,
          rel_cap: 5, fame: 0,                          // 왕도조차 서류로만 안다
          rel_ch: 5,                                    // §14-3 — 교단도 잊었다 (순회 자매도 안 들른다)
          hardship: 100, hire_mult: 180,
          bandits: 30,                                  // §14 — 갈 곳 없는 칼잡이가 이미 길 위에 있다
          // 카드 시작 옵션(난이도 2)도 메릴 동행 — 금고 0에 봉급 8/일이 첫날부터 밀린다.
          // wages_unpaid 지시문이 개막부터 붙는데, 그게 리얼리티의 맛이다 (의도)
          corps: ['메릴 8'], b_meryl: 20,
          focus: '사흘 안에 먹을 것을 구하는 것',
          alert: '곳간에 사흘치. 밭은 죽었고 우물은 못 쓴다.',
        },
      },
    ],
    ai: { enabled: false, vars: [] },
  },
};

// ── 상태창: 다이어트판 (리메이크 P2, docs/design-베리디아-리메이크.md) ──
// "오늘 아침 책상 위 한 장" — 매 턴 변하고 매 턴 봐야 하는 것만 남긴다.
// 목록(계약·물자·경작지·인프라)·호감도 26명·계승·주변 영지는 전부 대장 탭(아래 S.party)으로.
// 상태창은 메시지마다 다시 그려지지만 대장은 열었을 때만 그려진다 — 그게 나누는 기준이다.
// 빠진 자리마다 "— 명세는 📖" 같은 길잡이를 남긴다: 어디로 갔는지 화면이 말해야 한다.
// CSS 출처 일원화 (P5) — 옛 세이브 파일에서 읽던 것을 ledger.css로 떼어 냈다.
// 다이어트로 죽은 셀렉터(.status-full-list — 목록이 전부 대장 탭으로 가서)도 그때 걷어냈다.
const oldCss = fs.readFileSync(__P('ledger.css'), 'utf8');
S.statusUI.templates = [{
  id: 'estate',
  template: `<style>${oldCss}</style>`
    // 갈림길(§14 길드 허가 등) — 보고서 모달 **밖**에 둔다. 안에 두면 "영지 보고서 확인"을 눌러야 보여 못 보고 지나친다.
    // 걸린 갈림길이 없으면 빈 문자열이라 자리를 안 먹는다.
    + '{choices}'
    // 토글 id에 {uid} (v1.21.3) — 고정 id면 최신 메시지의 [영지 보고서 확인]이 문서에서 처음 만난(맨 위) 메시지의 체크박스를 눌러
    // 그때 값이 든 옛 보고서가 열렸다 (SimCore 규칙 #4 — 검증기가 이제 경고로 잡는다)
    + '<input type="checkbox" id="sim_status_toggle-{uid}" class="status-checkbox">'
    + '<label for="sim_status_toggle-{uid}" class="status-open-label">영지 보고서 확인</label>'
    + '<div class="status-full-overlay"><div class="status-modal-window">'
    + '<label for="sim_status_toggle-{uid}" class="status-close-label">×</label>'
    + '<div class="status-header"><h1>Veridia Ledger</h1><small>베리디아 남작령 종합 행정 보고서</small></div>'
    + '<div class="status-grid">'
    + '<div class="status-section-title">연대기 및 환경</div>'
    + '<div class="status-entry"><span>연도:</span> <span class="val">{date}</span></div>'
    + '<div class="status-entry"><span>시각:</span> <span class="val">{time}</span></div>'
    + '<div class="status-entry"><span>계절:</span> <span class="val">{season}</span></div>'
    + '<div class="status-entry"><span>날씨:</span> <span class="val">{weather}</span></div>'
    + '<div class="status-entry"><span>위치:</span> <span class="val">{location}</span></div>'
    + '<div class="status-entry"><span>재해:</span> <span class="val">{disaster}</span></div>'
    + '<div class="status-entry status-span2"><span>난이도:</span> <span class="val">{diff_txt}</span></div>'
    + '<div class="status-section-title">🧭 답사</div>'
    + '<div class="status-entry status-span2"><span>척후:</span> '
    + '<span class="val">{explore_dir} ({scouting}) — 영토 파악 {survey}, 지도는 🗺️</span></div>'
    + '<div class="status-section-title">달력</div>'
    + '<div class="status-entry"><span>다음 축일:</span> <span class="val">{fest} ({fest_when}, D-{fest_in})</span></div>'
    + '<div class="status-entry"><span>예정:</span> <span class="val">{appt_txt}</span></div>'
    + '<div class="status-section-title">인구 및 노동</div>'
    + '<div class="status-entry"><span>주민:</span> <span class="val">{pop} / 수용 {cap}</span></div>'
    + '<div class="status-entry"><span>거처:</span> <span class="val">{crowd_txt} ({crowd}%)</span></div>'
    + '<div class="status-entry"><span>국면:</span> <span class="val">{phase}</span></div>'
    + '<div class="status-entry"><span>가용 노동력:</span> <span class="val">{able}</span></div>'
    + '<div class="status-entry"><span>배분:</span> <span class="val">{labor_policy}</span></div>'
    + '<div class="status-entry status-span2"><span>경작/건설/경비/탐사:</span> '
    + '<span class="val">{farm_men} · {build_men} · {guard_men} · {scout_men}</span></div>'
    + '<div class="status-section-title">재정 및 경제 지표</div>'
    + '<div class="status-entry"><span>명성:</span> <span class="val">{fame_txt}</span></div>'
    + '<div class="status-entry"><span>재정:</span> <span class="val">{gold} ({gold_txt})</span></div>'
    + '<div class="status-entry"><span>일 수입:</span> <span class="val">{income} / 지출 {upkeep} (봉급 {payroll})</span></div>'
    + '<div class="status-entry"><span>재정 수지:</span> <span class="val">{net_gold}/일</span></div>'
    + '<div class="status-entry status-span2"><span>통행:</span> <span class="val">{route_txt}</span></div>'
    + '<div class="status-entry status-span2"><span>정기 유입:</span> '
    + '<span class="val">식량 +{sup_food} · 식수 +{sup_water} · 계약 +{deals}/일 — 명세는 📖</span></div>'
    + '<div class="status-entry"><span>식량:</span> <span class="val">{food} ({food_txt} · 배급 {rations})</span></div>'
    + '<div class="status-entry"><span>식수:</span> <span class="val">{water} ({water_txt})</span></div>'
    + '<div class="status-entry"><span>일 수확:</span> <span class="val">{harvest} (+수입 {sup_food}) / 소비 {eaten}</span></div>'
    + '<div class="status-entry"><span>식량 수지:</span> <span class="val">{surplus}/일</span></div>'
    + '<div class="status-entry status-span2"><span>기반:</span> '
    + '<span class="val">경작 {farm_txt} · 자원 산출 {extract}/일 · 특산품 {spec_income}/일 · 식수원 {wells} — 목록은 📖</span></div>'
    + '<div class="status-section-title">민생 및 보안</div>'
    + '<div class="status-entry"><span>사기:</span> <span class="val">{morale_txt}</span></div>'
    + '<div class="status-entry"><span>보건:</span> <span class="val">{health_txt}</span></div>'
    + '<div class="status-entry"><span>노동력:</span> <span class="val">{labor_txt}</span></div>'
    + '<div class="status-entry"><span>군사:</span> <span class="val">{army_txt}</span></div>'
    + '<div class="status-entry"><span>외부보안:</span> <span class="val">{sec_out_txt}</span></div>'
    + '<div class="status-entry"><span>내부보안:</span> <span class="val">{sec_in_txt}</span></div>'
    + '<div class="status-section-title">🚪 관문과 길</div>'
    + '<div class="status-entry status-span2"><span>관문:</span> <span class="val">{gate_txt}</span></div>'
    + '<div class="status-entry"><span>도적:</span> <span class="val">{bandit_txt}</span></div>'
    + '<div class="status-entry"><span>모험가 길드:</span> <span class="val">{guild_txt}</span></div>'
    // §14-2 — 영주의 책상. 청원은 📜 청원함에서 맡고, 약속은 서사가 적는다
    + '<div class="status-section-title">📜 집무실</div>'
    + '<div class="status-entry status-span2"><span>맡은 청원:</span> <span class="val">{petitions} — 청원함은 📜</span></div>'
    + '<div class="status-entry status-span2"><span>빚·약속:</span> <span class="val">{favors}</span></div>'
    // §14-3 — 교단. 예배당은 ⛪ 버튼, 십일조는 /십일조
    + '<div class="status-section-title">⛪ 광휘회</div>'
    + '<div class="status-entry"><span>교단의 시선:</span> <span class="val">{rel_ch_txt}</span></div>'
    + '<div class="status-entry"><span>예배당:</span> <span class="val">{chapel_txt}</span></div>'
    + '<div class="status-entry"><span>십일조:</span> <span class="val">{tithe} ({tithe_amt}/일)</span></div>'
    + '<div class="status-entry"><span>주교:</span> <span class="val">{bishop_txt}</span></div>'
    // §14-4 — 혼담. 청혼은 갈림길로 온다(보고서 밖 {choices}), 혼약 파기는 💔 버튼
    + '<div class="status-section-title">💍 혼담</div>'
    + '<div class="status-entry status-span2"><span>청혼:</span> <span class="val">{suit_txt}</span></div>'
    + '<div class="status-entry status-span2"><span>배필:</span> <span class="val">{spouse_txt}</span></div>'
    + '<div class="status-section-title">👯 곁에 있는 사람</div>'
    + '<div class="status-entry"><span>동행:</span> <span class="val">{ally} ({ally_role})</span></div>'
    + '<div class="status-entry"><span>유대:</span> <span class="val">{bond_txt}</span></div>'
    + '<div class="status-entry status-span2"><span>사람들:</span> '
    + '<span class="val">아는 얼굴 {bond_known} · 군단 봉급 {payroll}/일 — 명부는 📋</span></div>'
    + '<div class="status-section-title">현재 집중 목표</div>'
    + '<div class="status-span2" style="text-align:center; padding:8px; font-weight:bold;">{focus}</div>'
    // 마지막 판정 한 줄 — 판정 전엔 빈 문자열이라 안 보인다 (🎲 아이콘을 박으면 늘 떠서 뺐다)
    + '<div class="status-span2" style="padding:0 8px; font-size:.92em;">{lastcheck}</div>'
    + '<div class="urgent-box"><strong>⚠️ 긴급 통지</strong>{alert}</div>'
    + '<div class="status-span2" style="text-align:center; padding:4px; opacity:.8; font-size:.9em;">'
    + '자세한 장부는 채팅 우상단 버튼 — 📖 영지 대장 · 📋 인물 명부 · 🗺️ 탐사 지도</div>'
    // 명령 이름은 이 스키마가 정한다 — 유저가 그걸 알 곳이 여기뿐이다.
    // 접혀 있어서 평소엔 한 줄이고, 펴면 무엇을 어떻게 고치는지 나온다.
    + '<div class="status-span2">{commands}</div>'
    + '</div></div></div>',
}];

// ── 대장(臺帳) — 게임 패널 (v0.89 template 탭) ──
// 상태창에서 뺀 참고 정보가 전부 여기 산다. 4면: 영지(재정·물자·기반·달력) / 인물(호감도·
// 명부·시세) / 탐사(지도) / 정세(계승·이웃). 자리표시자는 상태창과 같은 파생을 그대로 쓴다 —
// 새 변수 없음, 화면 재배치일 뿐이다. 인물·탐사는 플로팅 버튼(fab)으로 바로 연다.
const sec = (t) => `<div class="vled-sec">${t}</div>`;
const row = (k, v2) => `<div class="vled-row"><span>${k}</span><span class="v">${v2}</span></div>`;
S.party = {
  label: '영지 대장', icon: '📖',
  // ⚠ roster는 배치 탭에만 건다 (전역 금지) — 아데레 탭의 후보는 직무 이름이라
  // corps 대조에 걸리면 전부 잠긴다. empty '없음'은 두 탭 enum 모두에 있다.
  empty: '없음',
  css: `
.scg-card { background:#f0e5d1; border:5px solid #4a2c2a; border-radius:4px; color:#3d352a;
  width:min(520px,100%); font-family:'Noto Serif KR','Nanum Myeongjo',serif; }
.scg-title { color:#4a2c2a; border-bottom:2px double #bda27e; padding-bottom:6px; }
.scg-title .scg-x { color:#4a2c2a; }
.scg-title .scg-x:hover { background:#e2d3b6; color:#4a2c2a; }
.scg-note { color:#6b5744; }
.scg-tabs { border-bottom:2px solid #bda27e; }
.scg-tab { color:#6b5744; }
.scg-tab.scg-on { background:#4a2c2a; border-color:#bda27e; color:#f0e5d1; }
.scg-notice { color:#8a3a2a; }
/* 배치 탭 (P3 슬롯 UI) — 어두운 기본 테마를 양피지로 (P5) */
.scg-slot { border:1px solid #bda27e; background:rgba(255,255,255,.35); }
.scg-slot-row:hover { background:rgba(74,44,42,.08); }
.scg-slot-label { color:#6b5744; }
.scg-slot-val { color:#a12a2a; }
.scg-slot-val.scg-empty { color:#8a7a60; }
.scg-slot-arrow { color:#8a7a60; }
.scg-chip { border:1px solid #bda27e; background:#f0e5d1; color:#3d352a; }
.scg-chip:hover { background:#e2d3b6; border-color:#4a2c2a; }
.scg-chip.scg-on { background:#4a2c2a; border-color:#bda27e; color:#f0e5d1; }
.scg-chip.scg-used { border-style:dashed; color:#6b5744; }
.scg-chip.scg-clear { border-color:#a12a2a; color:#a12a2a; background:#f5e3e3; }
.scg-roster { color:#6b5744; }
.scg-tpl .vled-h { text-align:center; font-size:16px; font-weight:700; letter-spacing:.18em; margin:2px 0 8px; color:#4a2c2a; }
.scg-tpl .vled-h small { display:block; letter-spacing:0; font-size:11.5px; font-weight:400; color:#6b5744; margin-top:2px; }
.scg-tpl .vled-sec { margin:10px 0 4px; padding:3px 9px; background:#4a2c2a; color:#f0e5d1; font-size:12.5px; font-weight:700; border-radius:3px; }
.scg-tpl .vled-row { display:flex; justify-content:space-between; gap:10px; padding:3px 4px; font-size:13px; border-bottom:1px dashed #d8c6a4; }
.scg-tpl .vled-row .v { font-weight:700; text-align:right; }
.scg-tpl .vled-p { padding:2px 6px; font-size:12.5px; color:#5a4c3a; }
.scg-tpl .sim-tag { border:1px solid #bda27e; background:rgba(74,44,42,.06); color:#3d352a; }
.scg-tpl .sim-empty { color:#8a7a60; }`,
  tabs: [
    { id: 'estate', label: '영지', template: ''
      + '<div class="vled-h">영지 대장<small>{date} · {season}</small></div>'
      + sec('재정 — {gold} ({gold_txt})')
      + row('일 수입 / 지출', '{income} / {upkeep} (봉급 {payroll}) → {net_gold}/일')
      + sec('지속 수입 — +{deals}/일') + '{contracts:tags}'
      + sec('정기 수입 — 식량 +{sup_food} · 식수 +{sup_water} (대금 {import_cost}/일)') + '{supply:tags}'
      + row('통행', '{route_txt}')
      // §14 — 관문·도적·길드. 현상금은 액션 버튼, 방침은 /관문 명령
      + sec('관문과 길 — 방침은 /관문, 현상금은 🗡️·🪓')
      + row('관문', '{gate_txt} · 하루 {drift_rate}명 옴')
      + row('도적', '{bandit_txt} · 통행세 {bandit_toll}/일')
      // §14-5 — 왜 위협이 오르내리는지. 세운 만큼 눈길이 붙고, 위협은 하루 0.5씩 그쪽으로 간다
      + row('탐낼 거리', '{lure_txt} ({lure}) · 외부 위협 {threat_n} → {threat_goal}')
      + row('모험가 길드', '{guild_txt} · 수입 {guild_income}/일 · 현상금 {bounty_cost}')
      + sec('보유 물자') + '{stock:tags}'
      + sec('주거 — 수용 {cap} ({crowd_txt} {crowd}%)') + '{houses:tags}'
      + sec('경작지 — {farm_txt} · 일 수확 {harvest}') + '{farms:tags}'
      + sec('자원지 — 산출 {extract}/일') + '{sites:tags}'
      + sec('인프라 — 식수원 {wells}') + '{infra:tags}'
      + sec('공사 중 — 완공일이 오면 시스템이 알린다') + '{projects:tags}'
      + sec('달력')
      + row('다음 축일', '{fest} ({fest_when}, D-{fest_in})')
      + '<div class="vled-p">{fest_desc}</div>' },
    // 배치 (P3) — 고용한 군단·수녀를 직무에 앉힌다. 실제 편성 슬롯 탭 (템플릿 아님).
    { id: 'duty', label: '배치', fab: '👯', roster: 'corps',
      note: '고용한 이들을 직무에 앉힌다. 특기가 맞으면 온전한 효과, 아니면 반감 — 정답 배치는 없다. '
        + '배치 안 된 이들은 저택 시중(대기조 — 사기 보너스). '
        + DUTY.map(([, label, eff]) => `${label}=${eff.split(' (')[0]}`).join(' · '),
      slots: DUTY.map(([k, label]) => ({ var: `duty_${k}`, label })) },
    // 아데레 — corps 밖 특수 인물이라 축을 뒤집은 전용 탭: "직임을 아데레에게".
    // 동행 없이 시작한 판(ally != 아데레)에선 탭이 통째로 숨는다 (v0.59 when).
    { id: 'aide', label: '아데레', when: 'ally == "아데레"',
      note: '포로 왕족의 시종 — 몸값도 봉급도 없다. 직임 하나를 맡긴다 (책사라 행정이 특기).',
      slots: [{ var: 'adere_duty', label: '직임' }] },
    { id: 'people', label: '인물', fab: '📋', template: ''
      + '<div class="vled-h">인물 명부<small>아는 얼굴 {bond_known}</small></div>'
      + sec('배치 — 효과치 (특기 일치 시 최대 4) · 대기 {duty_idle}')
      + row('가사', '{duty_home} ({d_home})') + row('호위', '{duty_guard} ({d_guard})')
      + row('행정', '{duty_admin} ({d_admin})') + row('의무', '{duty_care} ({d_care})')
      + row('탐사', '{duty_scout} ({d_scout})') + row('건설', '{duty_build} ({d_build})')
      + row('아데레', '{adere_duty}')
      + sec('아카데미 · 대성당')
      + '<div class="vled-p">{hire_open} 응한다 — {hire_txt}</div>'
      + sec('군단 · 수녀 — 봉급 {payroll}/일') + '{corps:tags}'
      + sec('호감도')
      + row('왕가 · 동행', '{bond0}') + row('귀족', '{bond1}')
      + row('광휘회', '{bond2}') + row('메이드군단', '{bond3}')
      + sec('현지 고용인') + '{staff:tags}'
      + sec('인맥 · 교역 상대') + '{contacts:tags}' },
    { id: 'survey', label: '탐사', fab: '🧭', template: ''
      + `<div class="vled-h">탐사 지도<small>영토 파악 {survey} ({finds}/${FINITE_TOTAL})</small></div>`
      + row('척후 파견', '{explore_dir} ({scouting}) — 인원 {scout_men}')
      + row('알려진 둥지', '{lairs_txt}')
      + sec('특산품 — 가동 {spec_worked}/{spec_found} · {spec_income}/일') + '{specials:tags}'
      + sec('개척지 — 경작 상한 {arable_cap}') + '{lands:tags}'
      + EXPLORE.map(([d, v2, name, desc]) =>
        sec(`${d.slice(0, 1)} · ${name}`) + `<div class="vled-p">${desc}</div>`
        + row('자원', `{fr_${v2.slice(4)}}`) + row('지형', `{ft_${v2.slice(4)}}`) + row('둥지', `{fh_${v2.slice(4)}}`)).join('') },
    { id: 'court', label: '정세', template: ''
      + '<div class="vled-h">정세 보고<small>{exposed_txt}</small></div>'
      + sec('왕위 계승 — 선두 {frontrunner}')
      + row('카산드라', '{pw_cass_txt}') + row('오렐리아', '{pw_orel_txt}') + row('릴리아나', '{pw_lili_txt}')
      + row('내 지지', '{stance} ({weight_txt})')
      + sec('주변 영지')
      + NEIGH.map(([id, dir, name, dist]) => row(`${dir} · ${name} (${dist})`, `{${id}_txt}`)).join('')
      + sec('빚·약속 — 이행하거나 파기하기 전엔 안 사라진다') + '{favors:tags}'
      + sec('맡은 청원 — 📜 청원함에서 맡는다, 기한을 넘기면 떨어진다') + '{petitions:tags}'
      // §14-3 — 왕실과 나란한 또 하나의 권력
      + sec('광휘회 — {rel_ch_txt}')
      + row('예배당', '{chapel_txt}')
      + row('십일조 (/십일조)', '{tithe} · {tithe_amt}/일')
      + row('머무는 자매', '{sis_n} — 교단이 보내는 자매: {sis_open}')
      + row('주교', '{bishop_txt} · 호감 {b_beatrix}')
      + '<div class="vled-p">주교가 볼 것 — {bish_txt}</div>'
      // §14-4 — 혼담
      + sec('혼담 — 이 세계에선 여자가 남자를 차지한다')
      + row('청혼', '{suit_txt}') + row('배필', '{spouse_txt}') },
  ],
};

// ── 청원함 · 서신 (§14-2) — 패널 스킨 ──
// 패널 css는 "지금 열린 패널"의 것만 주입된다 — 대장(party)의 양피지를 청원함·서신에도 같이 단다.
// 기본 스킨이 색을 박은 클래스(.sch-* 상점 공용 / .scq-* 의뢰판 / .scb-* 버튼·목록 / .scm-* 말풍선)만 덮는다.
const PARCH_PANEL = `
.scg-card { background:#f0e5d1; border:5px solid #4a2c2a; border-radius:4px; color:#3d352a;
  font-family:'Noto Serif KR','Nanum Myeongjo',serif; }
.scg-card.scb-wide { width:min(580px,100%); }
.scg-title { color:#4a2c2a; border-bottom:2px double #bda27e; padding-bottom:6px; }
.scg-title .scg-x { color:#4a2c2a; }
.scg-title .scg-x:hover { background:#e2d3b6; color:#4a2c2a; }
.scg-note { color:#6b5744; }
.scg-notice { color:#8a3a2a; }
.scb-btn { background:#f0e5d1; border:1px solid #bda27e; color:#3d352a; border-radius:3px; }
.scb-btn:hover { background:#e2d3b6; border-color:#4a2c2a; }
.scb-empty { color:#8a7a60; }
.scb-row { border-bottom:1px dashed #d8c6a4; }
.scb-row:hover { background:rgba(74,44,42,.06); }
.scb-row .scb-num { color:#8a7a60; } .scb-row .scb-title { color:#3d352a; } .scb-row .scb-meta { color:#6b5744; }
.scb-input, .scb-ta { background:rgba(255,255,255,.45); border:1px solid #bda27e; color:#3d352a; border-radius:3px; }
.sch-tab { background:#f0e5d1; border:1px solid #bda27e; color:#6b5744; }
.sch-tab.sch-on { background:#4a2c2a; border-color:#bda27e; color:#f0e5d1; }
.sch-item { border-bottom:1px dashed #d8c6a4; }
.sch-item .sch-name { color:#3d352a; } .sch-item .sch-name small { color:#6b5744; }
.sch-grade { border-color:#bda27e; color:#4a2c2a; background:rgba(74,44,42,.06); }
.sch-price { color:#7a5a10; }
.sch-log { border-top:1px dashed #bda27e; color:#6b5744; }
.scq-days { color:#a12a2a; } .scq-left { color:#6b5744; } .scq-cap { color:#4a2c2a; }
.scm-bubble { background:#fbf5e8; border:1px solid #bda27e; border-radius:2px; box-shadow:1px 1px 0 #d8c6a4; }
.scm-mine .scm-bubble { background:#e9dbbf; border-color:#a0845c; border-radius:2px; }
.scm-from { color:#4a2c2a; } .scm-body { color:#3d352a; } .scm-time { color:#8a7a60; } .scm-head { color:#4a2c2a; }
.scm-pick { border:1px solid #bda27e; color:#3d352a; }
.scm-pick.scm-on { background:#4a2c2a; border-color:#bda27e; color:#f0e5d1; }`;

// 청원함 = 의뢰판(v1.7.9). 영주 집무실에 영지 안팎의 청이 쌓인다 — "세상이 이 땅에 무엇을 원하나"의 전달면 [§14 전달면].
// 이웃·교단·길드·마을·유랑민이 한 상자에 모인다 (의뢰판은 봇당 하나 — 무리는 등급으로 가른다).
// 명성 10(미미함) 전엔 닫혀 있다 — 아무도 모르는 땅엔 청하러 오는 사람도 없다. 초반은 생존 루프가 할 일이다.
S.questBoard = {
  label: '영주 집무실 청원함', icon: '📜', listVar: 'petitions', unit: 'G', css: PARCH_PANEL,
  format: '{client} · {title} ({grade}) @+{days} +{pay}',
  grades: PET_CIRCLES.map(([g]) => g),
  bands: Object.fromEntries(PET_CIRCLES.map(([g, lo, hi]) => [g, [lo, hi]])),
  days: [5, 45], postDays: [6, 15], maxOffers: 5, minOffers: 2, refillEvery: 4,
  when: 'fame >= 10',
  // pet_n — 이행 판별의 기준 개수를 버튼이 같이 움직인다 (패널이 넣고 뺀 건 이행도 실망도 아니다)
  accept: [{ set: 'pet_n', expr: 'pet_n + 1' }],
  // 맡았다 물리면 말을 거둔 것 — 사례가 클수록 소문도 크다 [초안]. 기한 넘김(-3)보다는 가볍다: 미리 말한 것이니까
  cancel: [{ set: 'pet_n', expr: 'max(pet_n - 1, 0)' }, { set: 'fame', expr: 'max(fame - 1 - floor(pay / 200), 0)' }],
  guide: '베리디아 남작 집무실의 청원함에 들어오는 청원이다 — 영지 안팎의 누군가가 영주에게 해 달라는 일. '
    + '의뢰인(client)은 누가 청하나(이름이나 무리 — "물레방앗간 한스", "관문 앞 유랑민 대표", "헤세 상단", "모르웬 백작"), '
    + '등급(grade)은 청원인의 무리다. 무리마다 청하러 오는 때가 있다 — 지금 영지 사정(명성·이웃의 인식 rel_*·관문 앞 drifters·도적 bandits·위협 threat)을 보고 고른다: '
    + PET_CIRCLES.map(([g, , , when]) => `${g} = ${when}`).join(' / ') + '. '
    + '이웃은 저마다 세는 것을 청한다 — 북 모르웬 백작은 몬스터를 치운 땅(능선의 둥지·길목), 동 리아나 백작은 강과 부두(뱃길·짐·빚에 쫓긴다), '
    + '남 발레리우스 백작은 수확(곡물을 사겠다·흉년에 나눠 달라), 서 실바나 후작은 숲의 희귀물(약초·단단한 목재·짐승). '
    + '청원은 영주가 무언가를 해 주는 것이다 — 사람을 보내 달라, 곡식을 팔아 달라, 길을 치워 달라, 다툼을 가려 달라, 자리를 허락해 달라. '
    + '물건을 청하면 사례(pay)가 그 값이다. 기한은 급한 일 5~10일, 보통 15~25일, 공사·먼 길 30일 이상. '
    + '제목(title)은 20자 안으로 짧게, note에는 청하는 사정 한 줄(왜 지금인지, 무엇이 걸렸는지). '
    + '한 번에 같은 무리만 내지 마라 — 섞여야 상자다.',
};

// 서신 = 메신저를 편지로 (플러그인 v1.13.2 medium 'letter'). 멀리 있는 인물과 닿는 길 [§14 전달면, 아틀리에 선례].
// 활성 방 하나만 서사로 간다 — 편지가 오간 사실을 메인이 알고, 보조가 이웃 인식(rel_*)·호감(b_*)을 옮겨 적는다.
// 길이 막히면(남 가도) 전령도 못 다닌다. 들어오는 길은 남쪽 가도 하나뿐이다 [원본].
// 인물 최근 변화 = 빚·약속(favors) — 그 사람 이름이 걸린 채무·언약이 답장에 묻어난다 (포함 일치라 "모르웬에게 …"가 걸린다).
S.messenger = {
  label: '서신', icon: '✉', medium: 'letter', css: PARCH_PANEL,
  contactsVar: 'pen', notesVar: 'favors',
  firstChance: 0.15, cooldown: 5,
  when: 'route != "남 가도"',
  guide: '베리디아 남작과 바깥 사람들 사이에 오가는 편지다 — 인장 찍은 서신이 전령·상단 짐수레·광휘회 순례자 편으로 남쪽 가도를 오간다. '
    + '귀족의 편지는 격식과 수사를 갖추고 본론을 뒤에 둔다. 서명은 그 사람의 직함대로. 줄임말·이모티콘 금지. '
    + '거리가 있다 — 북 모르웬 5일, 동 리아나 강 4일·길 7일, 남 발레리우스 3일, 서 실바나 6일, 왕도 14일. 답장은 그만큼 늦게 온 것이다. '
    + '편지는 그 사람이 지금 아는 것까지만 담는다 — 베리디아를 아직 모르는 이는 모르는 사람에게 쓰듯 쓰거나 비서가 대신 쓴다. '
    + '이웃은 저마다 세는 것이 있다: 모르웬은 몬스터를 치운 땅, 리아나는 부두와 뱃길(그리고 빚), 발레리우스는 수확, 실바나는 숲의 희귀물. '
    + '엘레오노라 공작은 중앙의 질서와 충성을 본다. 세 왕녀는 편지 한 통도 계승 다툼의 수로 읽는다 — 누구와 서신을 트는지가 곧 입장이 된다. '
    + '여왕은 겉치레를 싫어하고 짧고 결단력 있게 쓴다. 베아트릭스 주교는 돌려 말하지 않는다.',
};


// ── 🗺️ 지도 (SimCore v1.26.1) — 세 장 ──
// 설계: docs/design-베리디아-지도.md (2026-11-15 유저 확정)
//   첫 장  베리디아 남작령 — 그림 한 장(map_estate, 카드 에셋). 네 방향 × 띠 셋이 안개 구역이고, 척후가 그 띠의 자리를 찾으면 걷힌다.
//   town   성채와 마을 — 그림 없음. 건물은 전부 핀이다: 고쳐지고 새로 서는 것을 그림에 그려 두면 그림이 틀린다(예배당).
//   realm  왕국 전도 — 그림 없음. 이웃 넷과 왕도. 첫 장 가장자리의 길 넷이 여기로 가는 문이다.
// 변수는 새로 하나뿐(발자취 visited — 시스템이 적는다). 위치는 자유 글 그대로 두고 설명에 지도 이름을 일러 준다:
//   선택지로 묶으면 이야기가 지도 밖으로 못 나간다. 보조가 다른 말로 적은 턴엔 "지도 밖"으로 뜨고 첫 장이 보인다.
// 찾아낸 곳 = 개척지 + 특산품, 둘 다 함께 읽는 목록(moreLists)으로. 장소 적기는 끈다 — 두 목록 다 [탐사] 통지로만 차는 시스템의 것이다.
const MAP_DIRS = [
  // [키, 방향 이름(탐사 방향·옛 기록의 꼬리표), 분류, 색, 띠 셋의 자리 { x, y, w, h } — 가까운 곳 · 중간 · 경계]
  ['n', '북 산맥', '산맥', '#8a8f98', [{ x: 24, y: 24, w: 52, h: 11 }, { x: 24, y: 12, w: 52, h: 12 }, { x: 24, y: 0, w: 52, h: 12 }]],
  ['w', '서 숲', '숲', '#5f7a3a', [{ x: 26, y: 37, w: 13, h: 50 }, { x: 13, y: 37, w: 13, h: 50 }, { x: 0, y: 37, w: 13, h: 50 }]],
  ['s', '남 평원', '평원', '#a08f6a', [{ x: 40, y: 71, w: 56, h: 9 }, { x: 40, y: 80, w: 56, h: 10 }, { x: 40, y: 90, w: 56, h: 10 }]],
  ['e', '동 강가', '강', '#4f7f9a', [{ x: 64, y: 37, w: 12, h: 31 }, { x: 76, y: 37, w: 12, h: 31 }, { x: 88, y: 37, w: 12, h: 31 }]],
];
const BAND_DEPTH = ['가까운 곳 — 척후가 먼저 훑는 자리다.', '안쪽 — 가까운 곳을 훑은 뒤에야 닿는다.', '영지의 끝 — 그 너머는 남의 땅이다.'];
// 띠가 걷히는 조건 — 그 띠에 속한 자리가 하나라도 나왔다 (자리 순서가 고정이라 개수로 안다)
const bandKnown = (k, b) => `res_${k} >= ${RES_BAND.indexOf(b) + 1} or ter_${k} >= ${TER_BAND.indexOf(b) + 1}`;
S.map = {
  // 찾아낸 곳 목록(listVar)은 비운다 — 개척지·특산품 둘 다 읽기만 하는 목록이라, 누가 장소 적기를 켜도 플레이어가 못 고친다
  label: '베리디아 남작령', icon: '🗺️', locVar: 'location', seenVar: 'visited', moreLists: ['lands', 'specials'],
  fog: true, bg: 'map_estate', ratio: 1,
  note: '안개는 척후가 찾아낸 만큼 걷힌다 — 가까운 곳부터. 가장자리의 길을 누르면 왕국 전도가 펼쳐진다.',
  categories: [...MAP_DIRS.map(([, , cat, color]) => ({ label: cat, color })), { label: '성채', color: '#7d2a20' }],
  zones: MAP_DIRS.flatMap(([k, dir, cat, , boxes]) => boxes.map((box, b) => ({
    label: BANDS[k][b], ...box, cat,
    desc: `${EXPLORE.find(([d]) => d === dir)[2]} · ${BAND_DEPTH[b]}`,
    known: bandKnown(k, b),
    // 꼬리표를 글자까지 못 옮긴 기록도 받는다 — 방향 글자 없는 이름("숲 초입")은 그 띠가, 방향만("서 숲")·지역 이름("속삭이는 숲")·옛 꼴("· 서")은 가까운 띠가.
    // 장소 적기가 꺼져 있어 "자리를 못 찾은 곳"으로 빠지면 플레이어가 패널에서 고칠 길이 없다
    match: [BANDS[k][b].slice(2), ...(b === 0 ? [dir, `${dir.slice(0, 1)}쪽 ${dir.slice(2)}`, EXPLORE.find(([d]) => d === dir)[2], `· ${dir.slice(0, 1)}`] : [])],
  }))),
  places: [
    { name: '베리디아 성채', x: 50, y: 54, cat: '성채', known: true, alias: ['성채', '성문', '베리디아'], to: 'town',
      desc: '영지 한가운데, 반석 언덕 위의 저택과 그 아래 마을. 네 방향이 다 여기서 보인다.' },
  ],
  exits: [
    // 이름은 짧게, 동·서는 띠 위쪽 빈 모서리에 — 캡처로 보니 긴 이름표가 띠의 핀을 덮었다 (2026-11-15)
    { label: '모르웬령 5일', dir: 'n', to: 'realm' },
    { label: '리아나령 4일', dir: 'e', at: 31, to: 'realm' },
    { label: '발레리우스령 3일', dir: 's', to: 'realm' },
    { label: '실바나령 6일', dir: 'w', at: 31, to: 'realm' },
  ],
  sheets: [
    {
      id: 'town', label: '성채와 마을', fog: false, ratio: 1, bg: 'map_town',   // 그림 = 에셋/map_town.webp (2026-11-16, 핀은 그림의 터에 맞춰 옮겼다). 카드 추가 에셋에 이 이름으로 넣어야 깔린다(없으면 민무늬)
      note: '깨끗한 것은 바람 위·물 위에, 더러운 것은 바람 아래·물 아래에 — 바람은 북서에서 남동으로, 물은 서에서 동으로 흐른다.',
      zones: [
        { label: '성채 언덕', x: 30, y: 26, w: 42, h: 36, cat: '성채', desc: '반석 위의 가운데 언덕. 큰물이 닿지 않고 몰래 다가오기 어렵다 — 행정·방어·금고.' },
        { label: '노을 언덕', x: 2, y: 34, w: 25, h: 40, desc: '서쪽, 바람 위. 샘가의 완만한 비탈 — 거처·목욕탕·신전과 진료소 자리. 공기와 물이 가장 좋다.' },
        { label: '연기 골', x: 74, y: 26, w: 13, h: 42, desc: '동쪽, 바람 아래. 강어귀의 낮은 돌밭 — 대장간·무두질·가마·배수. 연기가 마을을 등지고 강 위로 빠진다.' },
        { label: '기름진 들', x: 16, y: 78, w: 60, h: 20, desc: '남쪽, 평원으로 이어지는 무른 땅 — 마구간·곳간·풍차. 짐승 냄새를 집에서 떼어 둔다.' },
        { label: '강 나루', x: 88, y: 6, w: 11, h: 88, desc: '동쪽 강기슭의 진흙 둔치 — 시장·창고·길드·주점 자리. 바깥 상인이 배를 대는 곳이 될 땅.' },
      ],
      places: [
        { name: '영주 저택', x: 54, y: 36, cat: '성채', alias: ['저택', '집무실', '빛바랜 언덕', '대욕탕', '대욕실'],   // 실제 세이브에서 보조가 적어 온 말들 (위치가 자유 글이라 품은 이름으로 잡힌다)
          desc: '돌로 지은 삼층. 뼈대는 멀쩡하고 속은 털렸다. 이층 집무실 벽에 영지 지도가 붙어 있다.' },
        { name: '병영', x: 37, y: 44, cat: '성채', desc: '돌 병영 — 꽉 채우면 마흔.' },
        { name: '연병장', x: 44, y: 54, cat: '성채', desc: '병영 앞 훈련 마당.' },
        { name: '예배당', x: 16, y: 22, desc: '마을 위 낮은 언덕. 광휘회의 분원이 있던 자리다.' },
        { name: '마을', x: 62, y: 66, alias: ['베리디아 마을'], desc: '언덕 남동쪽 기슭의 오두막들.' },
        { name: '마을 우물', x: 51, y: 70, alias: ['우물'], desc: '마을 사람들이 물을 긷던 자리.' },
        { name: '대장간', x: 80, y: 47, desc: '연기 골의 대장간 터.' },
      ],
      exits: [{ label: '영지 전도', dir: 's', to: 'main' }],
    },
    {
      id: 'realm', label: '왕국 전도', fog: false, ratio: 1.5, bg: 'map_realm',
      note: '거리는 베리디아에서 걸리는 날수다. 편지도 그만큼 걸린다.',
      places: [
        { name: '왕도', sub: '알라릭 여왕', x: 50, y: 12, alias: ['수도'], desc: '여왕의 자리 — 큰길로 14일. 베리디아와 공식으로 닿는 곳은 왕실 세무서와 메이드 학원 둘뿐이다.' },
        { name: '모르웬 백작령', sub: '회색 변경 · 북', x: 50, y: 40, alias: ['회색 변경', '모르웬령'], desc: '북방 방어선 — 산길로 5일. 변경은 영지를 그 땅이 치운 몬스터로 잰다.' },
        { name: '우리 영지', sub: '베리디아 남작령', x: 50, y: 61, cat: '성채', to: 'main', desc: '버려진 방패 — 왕국 남쪽 끝의 완충지. 북은 산, 서는 숲, 남은 평원, 동은 강.' },
        { name: '리아나 백작령', sub: '푸른 해안 · 동', x: 83, y: 57, alias: ['푸른 해안', '리아나령'], desc: '무역로 — 강을 따라 4일, 길로는 7일. 배는 부두가 있는 곳에만 선다.' },
        { name: '발레리우스 백작령', sub: '옛 제국령 · 남', x: 50, y: 85, alias: ['발레리우스령'], desc: '포장된 제국 가도로 3일 — 가장 가깝고, 이 땅에서 무언가 나기 시작하면 가장 먼저 안다.' },
        { name: '실바나 후작령', sub: '고원 · 서', x: 11, y: 55, alias: ['실바나 고원', '실바나령'], desc: '6일 — 길은 속삭이는 숲을 지나는 하나뿐이다. 흔한 물건에는 관심이 없다.' },
      ],
    },
  ],
  // 달력·청원함과 같은 장부 팔레트. 열린 구역은 그림이 비치게 거의 투명. 안개는 옅게 — 앱에서 보니 빗금 띠 열두 개가 그림을 거의 다 덮었다 (2026-11-16)
  css: `
.scg-card.scm-card { background:#f0e5d1; border:5px solid #4a2c2a; border-radius:4px; color:#3d352a; font-family:'Noto Serif KR','Nanum Myeongjo',serif; }
.scg-title { color:#4a2c2a; border-bottom:2px double #bda27e; padding-bottom:6px; }
.scg-title .scg-x { color:#4a2c2a; }
.scm-frame { border:2px solid #4a2c2a; border-radius:3px; box-shadow:0 3px 10px rgba(74,44,42,.35); }
.scm-zone { background:rgba(255,250,238,.05); border-color:rgba(74,44,42,.32); border-radius:4px; }
.scm-zone.scm-fog { background:repeating-linear-gradient(45deg,rgba(74,60,48,.30) 0 6px,rgba(74,60,48,.14) 6px 16px); border-color:rgba(74,44,42,.28); }
.scm-zone.scm-fog .scm-zl { color:rgba(255,248,232,.9); text-shadow:0 1px 3px rgba(40,26,20,.85); }
.scm-name { background:rgba(240,229,209,.94); border-color:#bda27e; color:#3d352a; border-radius:2px; }
.scm-exit { background:#4a2c2a; border-color:#2c1a19; color:#f0e5d1; border-radius:2px; }
.scm-sbtn, .scm-fbtn { border-color:#bda27e; background:#f0e5d1; color:#3d352a; }
.scm-sbtn.scm-on, .scm-fbtn.scm-on { background:#4a2c2a; border-color:#4a2c2a; color:#f0e5d1; }
.scm-dt-go { background:#4a2c2a; border-color:#4a2c2a; color:#f0e5d1; border-radius:3px; }
.scm-note, .scm-count { color:#6b5744; }`,
};
// 지도에 있는 이름 — 위치 설명과 발자취 칸 수가 여기서 나온다 (손으로 두 번 적지 않는다)
const MAP_SHEETS_ALL = [S.map, ...S.map.sheets];
const MAP_PLACE_NAMES = MAP_SHEETS_ALL.flatMap((sh) => (sh.places || []).map((p) => p.name));
const MAP_ZONE_NAMES = MAP_SHEETS_ALL.flatMap((sh) => (sh.zones || []).map((z) => z.label));
// 위치로 적으라고 일러 줄 이름 — 첫 장으로 돌아오는 문 핀(왕국 전도의 "우리 영지")은 뺀다: 그렇게 적으면 영지 안 장면인데 왕국 전도가 뜬다
const MAP_LOC_NAMES = MAP_SHEETS_ALL.flatMap((sh) => (sh.places || []).filter((p) => p.to !== 'main').map((p) => p.name));
{
  const at = S.vars.findIndex((x) => x.id === 'location');
  // 지도는 값이 품은 이름으로 지금 여기를 찾는다(SimCore v1.26.2 — 자유 글 위치) — 그래서 "지도 이름으로 시작하고 방은 그 뒤에"만 일러 주면 된다
  S.vars[at].desc = 'Where the scene is right now, in a few words. When it is at a mapped place, start with that place\'s name and add the room or spot after it '
    + '("영주 저택 집무실", "마을 공터") so the map follows: ' + MAP_LOC_NAMES.join(', ') + '. Out in the country, name the stretch it is in: '
    + Object.values(BANDS).flat().join(', ') + '. Anywhere else, a short name of your own.';
  // 발자취 — 지도가 들른 곳을 적는다 (엔진 정산). 보조 계약표(allow)에 없다. 칸은 장소+구역 수보다 넉넉히
  S.vars.splice(at + 1, 0, { id: 'visited', label: '발자취', type: 'list', init: [], maxItems: MAP_PLACE_NAMES.length + MAP_ZONE_NAMES.length + 6, itemMaxLength: 30,
    desc: '시스템 전용 — 지도가 들른 곳을 적는다.' });
}

const v = validateSchema(S);
console.log('검증:', v.ok ? '통과' : '실패');
for (const e of v.errors) console.log('  ✗', e.path, e.msg);
for (const w of v.warnings) console.log('  ⚠', w.path, w.msg);
if (!v.ok) process.exit(1);

// ── 🗺️ 지도 검증 (v1.26.1) ──
{
  console.log('\n── 지도 — 세 장 · 띠 · 발견 핀 ──');
  const MAPM = SC.require('map');
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  const fresh = (vars = {}) => { const t = engine.initState(S); t.meta.setupDone = true; Object.assign(t.vars, vars); return t; };
  const mv = (vars, opts) => MAPM.mapView(S, fresh(vars), engine.makeLookup, opts);
  const zone = (view, label) => view.zones.find((z) => z.label === label);
  const mapIssues = [...v.errors, ...v.warnings].filter((e) => String(e.path).startsWith('$.map'));
  ok('지도 검증 — 오류·경고 없음', mapIssues.length === 0, mapIssues.map((e) => `${e.path} ${e.msg}`).join(' / ') || '없음');

  let w = mv();
  ok('새 판 — 지금 여기는 첫 장의 베리디아 성채', w.sheet === 'main' && w.here?.name === '베리디아 성채' && w.bg === 'map_estate', `${w.sheet} · ${w.here?.name} · ${w.bg}`);
  ok('새 판 — 띠 열둘이 전부 안개', w.zones.length === 12 && w.zones.every((z) => !z.open), w.zones.filter((z) => z.open).map((z) => z.label).join(',') || '열린 띠 없음');
  ok('장 띠 — 세 장 (성채와 마을·왕국 전도는 안개가 없어 처음부터)', w.strip.map((x) => x.label).join(' / ') === '베리디아 남작령 / 성채와 마을 / 왕국 전도', w.strip.map((x) => x.label).join(' / '));
  ok('문 — 성채 핀은 성채와 마을로, 가장자리 길 넷은 왕국 전도로', w.places[0].to?.id === 'town' && w.exits.length === 4 && w.exits.every((e) => e.to?.id === 'realm'), w.exits.map((e) => e.to?.id).join(','));
  ok('문 — 돌아오는 길 (마을의 이정표 · 왕국 전도의 우리 영지)', mv({}, { sheet: 'town' }).exits[0].to?.id === 'main' && mv({}, { sheet: 'realm' }).places.find((p) => p.name === '우리 영지').to?.id === 'main', '');

  // 위치가 바뀌면 그 장이 뜬다
  const sheetOf = (loc) => { const x = mv({ location: loc }); return `${x.sheet}:${x.here ? x.here.name : '지도 밖'}`; };
  const follow = [['영주 저택', 'town:영주 저택'], ['집무실', 'town:영주 저택'], ['예배당', 'town:예배당'], ['연기 골', 'town:연기 골'],
    ['왕도', 'realm:왕도'], ['회색 변경', 'realm:모르웬 백작령'], ['서 숲 초입', 'main:서 숲 초입'], ['서 숲', 'main:서 숲 초입'], ['성채', 'main:베리디아 성채'],
    ['숲 속 어딘가의 빈터', 'main:지도 밖']];
  ok('위치 → 장 (이름·별칭·구역 · 지도에 없는 글은 첫 장에 "지도 밖")', follow.every(([loc, want]) => sheetOf(loc) === want), follow.map(([loc]) => sheetOf(loc)).join(' | '));
  // 실제 세이브에서 보조가 적어 온 위치 값들 (2026-11-15, 스냅샷 41개) — 방 단위로 적는다
  const real = [['영주 저택 집무실', 'town:영주 저택'], ['마을 공터', 'town:마을'], ['저택 2층 집무실', 'town:영주 저택'], ['속삭이는 숲 옛 취수구', 'main:서 숲 초입'],
    ['영주 저택 대욕실', 'town:영주 저택'], ['베리디아 성채', 'main:베리디아 성채'], ['빛바랜 언덕 집무실', 'town:영주 저택'], ['저택 대욕탕', 'town:영주 저택'], ['저택 집무실', 'town:영주 저택'],
    ['서쪽 숲 취수구', 'main:서 숲 초입'], ['서쪽 숲 옛 도랑길', 'main:서 숲 초입'], ['서쪽 숲 초입', 'main:서 숲 초입'], ['속삭이는 숲', 'main:서 숲 초입'], ['1층 대욕탕', 'town:영주 저택'],
    ['저택 1층 대욕탕', 'town:영주 저택'], ['베리디아 마을 입구', 'town:마을'], ['성문 앞 공터', 'main:베리디아 성채']];
  ok('★ 실제 세이브의 위치 값 열일곱 가지가 전부 지도에 잡힌다 (방까지 적어도)', real.every(([loc, want]) => sheetOf(loc) === want), real.filter(([loc, want]) => sheetOf(loc) !== want).map(([loc]) => `${loc}→${sheetOf(loc)}`).join(' | ') || '전부');
  const locDesc = S.vars.find((x) => x.id === 'location').desc;
  ok('위치 설명이 방까지 적어도 된다고 일러 준다 (지도 이름으로 시작)', /영주 저택 집무실/.test(locDesc), '');
  ok('위치 설명이 지도의 장소 이름과 띠 이름을 다 일러 준다', [...MAP_LOC_NAMES, ...Object.values(BANDS).flat()].every((n) => locDesc.includes(n)), `${locDesc.length}자`);
  ok('★ 위치 설명에 "우리 영지"가 없다 — 그렇게 적으면 영지 안 장면인데 왕국 전도가 뜬다 (검토 중요 1)', !locDesc.includes('우리 영지') && MAP_PLACE_NAMES.includes('우리 영지'), '');
  ok('지도의 모든 이름이 위치 칸(24자)에 들어간다', [...MAP_PLACE_NAMES, ...MAP_ZONE_NAMES].every((n) => n.length <= 24), '');

  // 띠 — 가까운 곳부터
  const openOf = (vars, k) => BANDS[k].map((b) => (zone(mv(vars), b).open ? 'O' : '-')).join('');
  const steps = [[{ res_w: 1 }, 'O--'], [{ ter_w: 1 }, 'O--'], [{ res_w: 2 }, 'OO-'], [{ res_w: 3, ter_w: 1 }, 'OO-'], [{ ter_w: 2 }, 'OO-'], [{ res_w: 4 }, 'OOO'], [{ ter_w: 3 }, 'OOO']];
  ok('띠는 그 띠의 자리가 나와야 걷힌다 (자원 1·지형 1 → 가까운 곳 / 자원 2·3·지형 2 → 중간 / 자원 4·지형 3 → 경계)', steps.every(([vars, want]) => openOf(vars, 'w') === want), steps.map(([vars]) => openOf(vars, 'w')).join(' '));
  ok('한 방향의 발견은 다른 방향을 안 걷는다', ['n', 's', 'e'].every((k) => openOf({ res_w: 4, ter_w: 3 }, k) === '---'), ['n', 's', 'e'].map((k) => openOf({ res_w: 4, ter_w: 3 }, k)).join(' '));

  // 통지 — 자리마다 찾은 곳
  const evOf = (id) => S.rules.events.find((e) => e.id === id);
  const spots = EXPLORE.every(([, ev]) => {
    const k = ev.slice(4);
    return RES_BAND.every((b, i) => evOf(`find_${k}_res_${i + 1}`).notify.includes(`찾은 곳은 「${BANDS[k][b]}」`))
      && TER_BAND.every((b, i) => evOf(`find_${k}_ter_${i + 1}`).notify.includes(`"이름 (${BANDS[k][b]})"`));
  });
  ok('발견 통지 스물여덟 개가 다 찾은 곳(띠)과 기록 꼴을 알려 준다', spots, evOf('find_w_ter_1').notify.slice(-70));
  ok('보조 지침·목록 설명이 새 꼴("이름 (곳)")을 말한다 — 옛 꼴은 안 남았다', !JSON.stringify(S).includes('이름 · 방향') && S.updater.guide.includes('은빛 목재 (서 숲 초입)'), '');
  const longest = Math.max(...Object.values(BANDS).flat().map((b) => b.length));
  ok('목록 한 칸에 이름 스무 자 + 꼬리표가 들어간다', ['specials', 'lands'].every((id) => S.vars.find((x) => x.id === id).itemMaxLength >= 20 + longest + 3), `꼬리표 최대 ${longest + 3}자`);

  // 발견 핀
  w = mv({ res_w: 2, ter_w: 1, specials: ['은빛 목재 (서 숲 초입)', '수지 숲 (서 깊은 숲)'], lands: ['옛 수로 취수구 (서 숲 초입)'] });
  const pinAt = (view, name) => { const p = view.pins.find((x) => x.name === name); return p ? view.zones.find((z) => z.key === p.zone).label : '없음'; };
  ok('특산품·개척지가 둘 다 그 띠에 핀으로 — 이름표엔 꼬리표가 안 붙는다', pinAt(w, '은빛 목재') === '서 숲 초입' && pinAt(w, '수지 숲') === '서 깊은 숲' && pinAt(w, '옛 수로 취수구') === '서 숲 초입' && w.stray.length === 0,
    w.pins.map((p) => `${p.name}@${pinAt(w, p.name)}`).join(' · '));
  w = mv({ specials: ['은빛 목재 · 서', '화강암 노두 · 북 산맥'], lands: ['옛 나루터 (동 강가)', '소금 껍질 벌 · 남쪽'] });
  ok('옛 꼴 기록은 그 방향의 가까운 띠에 꽂힌다 (사라지지 않는다)', pinAt(w, '은빛 목재 · 서') === '서 숲 초입' && pinAt(w, '화강암 노두 · 북 산맥') === '북 산기슭' && pinAt(w, '옛 나루터') === '동 강기슭'
    && pinAt(w, '소금 껍질 벌 · 남쪽') === '남 가도 변' && w.stray.length === 0, w.pins.map((p) => `${p.name}@${pinAt(w, p.name)}`).join(' · ') + (w.stray.length ? ` · 못 찾음 ${w.stray.map((x) => x.name)}` : ''));
  {
    // 꼬리표를 글자까지 못 옮긴 기록 — 통지의 지역 이름을 적거나 방향 글자를 빼거나 붙여 쓴 것 (검토 중요 2)
    const loose = [['화강암 노두 (칼날 능선)', '북 산기슭'], ['이탄층 (잿빛 평원)', '남 가도 변'], ['갈대밭 (강가)', '동 강기슭'], ['꿀 고목 (속삭이는 숲)', '서 숲 초입'],
      ['은빛 목재 (숲 초입)', '서 숲 초입'], ['수지 숲 (서쪽 깊은 숲)', '서 깊은 숲'], ['사금 모래톱 (동강줄기)', '동 강줄기'], ['유황 틈 (평원 끝)', '남 평원 끝']];
    const lw = mv({ specials: loose.map(([raw]) => raw) });
    const got = loose.map(([raw]) => { const p = lw.pins.find((x) => x.raw === raw); return p ? lw.zones.find((z) => z.key === p.zone).label : '못 찾음'; });
    ok('★ 꼬리표를 덜 정확히 옮겨도 제 띠에 꽂힌다 (지역 이름 → 가까운 띠 · 방향 글자 빠짐 · 붙여 씀)', loose.every(([, want], i) => got[i] === want) && lw.stray.length === 0, got.join(' · '));
    const regions = Object.fromEntries(EXPLORE.map(([, ev, place]) => [ev.slice(4), place]));
    ok('★ 띠 이름이 통지의 지역 이름을 품지 않는다 ("칼날 능선에서 … 찾은 곳은 「북 산기슭」" 옆에 "북 칼날 능선"이 있었다)', Object.entries(BANDS).every(([k, bs]) => bs.every((b) => !b.includes(regions[k]))),
      Object.entries(BANDS).flatMap(([k, bs]) => bs.filter((b) => b.includes(regions[k]))).join(',') || '없음');
    ok('우상단 단추 그림이 편성표 탭과 안 겹친다 (🗺️가 둘이었다)', !S.party.tabs.some((x) => x.fab === S.map.icon), S.party.tabs.map((x) => x.fab).join(' '));
    ok('두 목록 다 읽기만 한다 — 찾아낸 곳 목록(listVar) 없이 함께 읽는 목록으로 (누가 장소 적기를 켜도 개척지를 못 고친다)', S.map.listVar === undefined && S.map.moreLists.join() === 'lands,specials'
      && mv({ lands: ['옛 수로 취수구 (서 숲 초입)'] }).pins[0].own === false, JSON.stringify([S.map.listVar, S.map.moreLists]));
    ok('보조 지침이 이름 길이를 일러 준다 (칸을 넘으면 꼬리표가 잘려 자리를 못 찾는다)', /20 characters/.test(S.updater.guide), '');
  }
  ok('핀이 꽂힌 띠는 개수 변수가 없어도 걷힌다 (옛 세이브)', zone(w, '서 숲 초입').open && zone(w, '북 산기슭').open && !zone(w, '서 깊은 숲').open, '');
  // 앱에서 본 것 (2026-11-16): 위치가 '베리디아 마을 입구'인데 첫 장의 성채가 "성채 ?" · 장소 0/1 — 문 너머에 가 봤으면 그 문도 가 본 곳 (SimCore v1.26.3)
  const inTown = mv({ location: '베리디아 마을 입구' }, { sheet: 'main' });
  const hTown = MAPM.renderMapHtml(inTown, {}, {});
  ok('★ 마을에 있으면 첫 장의 성채는 가 본 곳이다 ("성채 ?"가 아니다 · 장소 1 / 1)', inTown.places[0].state === 'seen' && !hTown.includes('베리디아 성채 ?') && hTown.includes('장소 1 / 1'), inTown.places[0].state);
  const chipsOf = (id, vars = {}) => (MAPM.renderMapHtml(mv({ location: '베리디아 마을 입구', ...vars }, { sheet: id }), {}, {}).match(/data-scm-cat="[^"]+"/g) || []).map((x) => x.slice(14, -1)).join(',');
  ok('★ 분류 단추는 그 장에 보이는 것만 — 새 판 첫 장은 성채뿐, 띠가 걷히면 늘고, 왕국 전도엔 강·산맥이 없다', chipsOf('main') === '성채' && chipsOf('main', { res_w: 1, ter_n: 1 }).includes('숲') && !/산맥|강|숲|평원/.test(chipsOf('realm')),
    [chipsOf('main'), chipsOf('main', { res_w: 1, ter_n: 1 }), chipsOf('town'), chipsOf('realm')].join(' | '));
  ok('장소 적기는 꺼져 있다 — 두 목록은 [탐사] 통지로만 찬다', w.canAdd === false && !MAPM.renderMapHtml(w, { sel: w.pins[0].key }, {}).includes('data-scm-act'), '');

  // 발자취 — 영주가 직접 간 띠는 발견이 없어도 남는다
  const t = fresh({ location: '남 가도 변' });
  const rec = MAPM.recordVisit(S, t, engine.makeLookup);
  t.vars.location = '베리디아 성채';
  ok('영주가 직접 간 띠는 떠난 뒤에도 걷혀 있다 (발자취)', rec === '남 가도 변' && zone(MAPM.mapView(S, t, engine.makeLookup), '남 가도 변').open, JSON.stringify(t.vars.visited));
  const vd = S.vars.find((x) => x.id === 'visited');
  ok('발자취 칸이 장소+구역 수보다 넉넉하고 보조 계약표에 없다', vd.maxItems >= MAP_PLACE_NAMES.length + MAP_ZONE_NAMES.length && !S.updater.allow.some((a) => a.id === 'visited'), `${vd.maxItems}칸 / ${MAP_PLACE_NAMES.length + MAP_ZONE_NAMES.length}곳`);

  // 그림 — 예외 없이 그려진다
  const htmls = ['main', 'town', 'realm'].map((id) => MAPM.renderMapHtml(mv({ res_n: 1, specials: ['화강암 노두 (북 산기슭)'] }, { sheet: id }), {}, { bgUrl: id === 'main' ? 'blob:x' : null }));
  ok('세 장이 다 그려진다 — 첫 장만 배경 그림', htmls[0].includes('scm-bg') && !htmls[1].includes('scm-bg') && !htmls[2].includes('scm-bg') && htmls.every((h) => h.includes('scm-sheets')), htmls.map((h) => h.length).join(' / '));
}

// ── flat30 이행 하네스 규약 ──
// 아래 시뮬들은 전부 "1턴 = 최소 하루"를 전제로 짜여 있다 (12일 런·400일 방치·수확 표…).
// explicit 시계에선 아무도 skip_day를 안 적으면 날짜도 정산도 멈추므로, 러너 전용으로
// outputPhase를 감싸 매 턴 하루를 기본 주입한다 — 실플에서 보조 AI가 스스로 적는 것의 등가.
// 개별 검증이 더 큰 값을 넣으면(예정 건너뛰기 6일 등) 그 값이 그대로 이긴다.
const _outputPhase = engine.outputPhase;
engine.outputPhase = (schema, sendState, changes, reasons, opts) => {
  const ch = (changes && typeof changes === 'object') ? changes : {};
  if (ch.skip_day == null) ch.skip_day = 1;
  return _outputPhase(schema, sendState, ch, reasons, opts);
};
// 달력 좌표: day는 이제 elapsed 별칭이라 직접 못 쓴다 — epoch(분)로 민다.
const EP0 = engine.initState(S).vars.time_epoch;
const atDay = (t, d) => { t.vars.time_epoch = EP0 + d * 1440; t.vars.day = d; return t; };

// 굴려 본다 — 시스템이 자동 정산하는 부분만 (AI 없음)
let st = engine.initState(S); st.meta.setupDone = true;
console.log('\n━━ 시스템만으로 12일 (AI 개입 없음) ━━');
for (let i = 0; i < 12; i++) {
  const send = engine.sendPhase(S, st, { rng: seededRng('e', i, 's') });
  st = send.state;
  st = engine.outputPhase(S, st, {}, {}, { rng: seededRng('e', i, 'o') }).state;
  const L = engine.makeLookup(S, st.vars);
  if (i % 3 === 2) {
    console.log(`  ${String(i + 1).padStart(2)}일  주민 ${st.vars.pop}  식량 ${String(st.vars.food).padStart(4)}(${L('surplus')}/일)`
      + `  식수 ${String(st.vars.water).padStart(4)}(${L('water_bal')}/일)  보건 ${L('health_txt')}  사기 ${L('morale_txt')}  [${L('phase')}]`);
  }
}

// ── 달력 검증 ──
// 1) 360일이 정확히 한 바퀴인가  2) 계절이 달과 어긋나지 않는가  3) 축일이 빠짐없이 한 번씩 오는가
const at = (d) => { const t = atDay(engine.initState(S), d); return engine.makeLookup(S, t.vars); };
console.log('\n━━ 달력 ━━');
for (const d of [0, 29, 30, 300, 359, 360, 719, 720]) {
  const L = at(d);
  console.log(`  day ${String(d).padStart(3)} → ${L('date')} ${L('season')}  다음 축일 ${L('fest')} (${L('fest_when')}, D-${L('fest_in')})`);
}
const seen = new Map();
let seasonBad = 0;
for (let d = 0; d < 360; d++) {
  const L = at(d);
  if (L('fest_in') === 0) seen.set(L('fest'), (seen.get(L('fest')) || 0) + 1);
  const m = L('month'), s = L('season');
  const want = (m >= 12 || m <= 2) ? '⛄겨울' : m <= 5 ? '🍀봄' : m <= 8 ? '🌻여름' : '🍂가을';
  if (s !== want) seasonBad++;
}
const sameMD = (a, b) => at(a)('month') === at(b)('month') && at(a)('dom') === at(b)('dom');
console.log(`  1년 = ${sameMD(0, 360) && at(360)('year') === at(0)('year') + 1 ? '✓ 360일 만에 같은 월일, 연도만 +1' : '❗ 어긋남'}`
  + ` · 축일 ${seen.size}/12종이 각 ${[...new Set(seen.values())].join(',')}회 · 계절 불일치 ${seasonBad}일`);

// ── 예정(캘린더 등록) 검증 ──
// ⚠ AI의 숫자는 증감값으로 붙는다 — 진짜 AI가 하듯 outputPhase의 changes로 넣어야 의미 있는 검증이다.
// 등록 → 매일 자동 감소 → 그날 하루 알림 → 다음 턴 자동 삭제
const apptRun = (label, plan) => {
  console.log(`\n━━ 예정 — ${label} ━━`);
  let ct = engine.initState(S); ct.meta.setupDone = true;
  for (let i = 0; i < plan.length; i++) {
    const sp = engine.sendPhase(S, ct, { rng: seededRng('c', i, 's') });
    const L = engine.makeLookup(S, sp.state.vars);
    const fired = (sp.promptBlock.match(/\[예정된 일\][^\n.]*/) || [''])[0];
    console.log(`  ${i}턴  ${L('appt_txt').padEnd(22)} ${fired.slice(0, 40)}`);
    ct = engine.outputPhase(S, sp.state, plan[i] || {}, {}, { rng: seededRng('c', i, 'o') }).state;
  }
};
apptRun('평범하게', [{ appt: '백작의 사자 도착', appt_in: 3 }, null, null, null, null, null]);
apptRun('예정일을 건너뛰어 버림', [{ appt: '백작의 사자 도착', appt_in: 3 }, null, { skip_day: 6 }, null, null]);
apptRun('연달아 두 번 등록', [{ appt: '첫 약속', appt_in: 1 }, null, null, { appt: '둘째 약속', appt_in: 2 }, null, null]);

// ── 지속 수입 검증 ── 등록 → 매일 자동 정산 → 파기
console.log('\n━━ 지속 수입 ━━');
let gt = engine.initState(S); gt.meta.setupDone = true;
const script = [
  [1, null, '계약 없음'],
  [1, { contracts: { add: ['헤세 상단 양모 계약 +12'] } }, '양모 계약 체결 (무기한)'],
  [2, null, '(가만히 둔다)'],
  [1, { contracts: { add: ['제분소 5', '겨울 부역 부담 @14 -4'] } }, '제분소 + 부역(14일까지)'],
  [1, { skip_day: 6 }, '엿새 건너뜀 (하루 아닌 6일이어야)'],
  [2, null, '(가만히 둔다)'],
  [1, null, '기한 당일 — 아직 유효해야'],
  [1, null, '기한 하루 뒤 — 부역이 저절로 빠져야'],
  [1, { contracts: { remove: ['헤세 상단 양모 계약 +12'] } }, '양모 계약 파기'],
  [1, { skip_day: 12 }, '열이틀 건너뜀'],
];
for (const [n, ch, why] of script) {
  for (let k = 0; k < n; k++) {
    const sp = engine.sendPhase(S, gt, { rng: seededRng('g', 0, 's') });
    gt = engine.outputPhase(S, sp.state, k === 0 ? (ch || {}) : {}, {}, { rng: seededRng('g', 0, 'o') }).state;
  }
  const L = engine.makeLookup(S, gt.vars);
  console.log(`  ${String(L('day')).padStart(2)}일  재정 ${String(gt.vars.gold).padStart(4)}`
    + `  계약수입 ${String(L('deals')).padStart(3)}  [${gt.vars.contracts.join(' / ') || '없음'}]`
    + `\n         ← ${why}`);
}

// ── 탐사 검증 (v2, §16 — 위협·자원·지형을 따로) ──
console.log('\n━━ 탐사 ━━');
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  const fresh = (vars = {}) => { const t = engine.initState(S); t.meta.setupDone = true; Object.assign(t.vars, vars); return t; };
  const step = (t, changes = {}, tag = 'x', i = 0) => engine.outputPhase(S, engine.sendPhase(S, t, { rng: seededRng(tag, i, 's') }).state,
    changes, {}, { rng: seededRng(tag, i, 'o') });
  const notes = (o) => o.state.meta.pendingNotifies;
  const look = (t) => engine.makeLookup(S, t.vars);

  // 속도: 배분에 따라 첫 발견까지 몇 턴(하루씩) 걸리나 — 100에 닿는 그 턴에 발견이 나온다(2026-10-18)
  const finds = (v, k) => v[`res_${k}`] + v[`ter_${k}`] + v[`lairs_${k}`];
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  for (const pol of POLICY.map((p) => p[0])) {
    let t = fresh({ labor_policy: pol, explore_dir: '남 평원' });
    const men = look(t)('scout_men');   // 붕괴 전 시작 시점 기준
    let turns = 0;
    while (!finds(t.vars, 's') && turns < 120) { t = step(t, {}, 'x', turns).state; turns++; }
    console.log(`  ${pol}  척후 ${String(men).padStart(2)}명 → 남쪽 첫 발견 ${turns >= 120 ? '120턴+' : turns + '턴째'}`);
  }

  // 종류별 게이지 (2026-11-07) — 하루치 진척이 가중치 비율로 갈려 셋에 동시에 쌓인다. 남 [자원 1 · 지형 3 · 둥지 1]
  //   띠 속도(2026-11-30): 처음엔 자원·지형 다음 자리가 다 가까운 곳(×3), 둥지는 ×1 → 3 : 9 : 1
  {
    const t = step(fresh({ labor_policy: '개척 우선', explore_dir: '남 평원' }), {}, 'sp1', 0).state, v = t.vars;
    const sum = v.exr_s + v.ext_s + v.exh_s;
    ok('하루치가 1 : 3 : 1로 갈리고 가까운 곳은 3배 → 3 : 9 : 1', sum > 0 && near(v.ext_s, v.exr_s * 3) && near(v.exr_s, v.exh_s * 3),
      `하루 ${sum.toFixed(1)}% → 자원 ${v.exr_s.toFixed(2)} · 지형 ${v.ext_s.toFixed(2)} · 둥지 ${v.exh_s.toFixed(2)} · 표시 "${look(t)('scouting')}"`);
  }

  // 띠마다 속도 (2026-11-30 유저) — 다음 자원 자리가 가까운 곳 · 안쪽 · 끝이면 하루치가 3 : 1 : 0.6. 지형도 같다.
  //   찾은 수가 늘어도 기본 진척은 그대로다(옛 +0.1씩 빨라지던 것 없음) — 그래서 끝 자리는 정확히 0.6배가 나온다
  {
    const dayOf = (extra) => step(fresh({ labor_policy: '개척 우선', explore_dir: '남 평원', ...extra }), {}, 'band', 0).state.vars;
    const [a, b, c] = [dayOf({ res_s: 0 }), dayOf({ res_s: 1 }), dayOf({ res_s: 3 })];
    const [ta, tc] = [dayOf({ ter_s: 0 }), dayOf({ ter_s: 2 })];
    ok('띠 속도 — 자원 가까운 곳 · 안쪽 · 끝 = 3 : 1 : 0.6 · 지형 가까운 곳 : 끝 = 3 : 0.6',
      b.exr_s > 0 && near(a.exr_s, b.exr_s * 3) && near(c.exr_s, b.exr_s * 0.6) && tc.ext_s > 0 && near(tc.ext_s * 5, ta.ext_s),
      `자원 하루치 ${a.exr_s.toFixed(2)} · ${b.exr_s.toFixed(2)} · ${c.exr_s.toFixed(2)} / 지형 ${ta.ext_s.toFixed(2)} · ${tc.ext_s.toFixed(2)}`);
  }

  // 지형이 나와도 자원 게이지는 그대로 — 옛 판은 게이지가 하나라 지형 발견이 자원 몫까지 비웠다
  {
    const o = step(fresh({ labor_policy: '개척 우선', explore_dir: '남 평원', exr_s: 50, ext_s: 99 }), {}, 'ind', 0);
    const v = o.state.vars;
    ok('지형 발견 → 자원 게이지는 안 비고 계속 쌓인다', v.ter_s === 1 && v.res_s === 0 && v.exr_s > 50 && v.ext_s > 0 && v.ext_s < 100,
      `지형 ${v.ter_s} · 자원 게이지 50 → ${v.exr_s.toFixed(1)} · 지형 게이지 99 → ${v.ext_s.toFixed(1)}`);
  }

  // 한 턴에 하나 — 셋이 다 찼어도 방향마다 칸이 하나라 자원 → 지형 → 둥지 순으로 하나씩
  {
    let t = fresh({ explore_dir: '없음', exr_w: 100, ext_w: 100, exh_w: 100 });
    const per = [];
    for (let i = 0; i < 4; i++) {
      const [r0, t0, l0] = [t.vars.res_w, t.vars.ter_w, t.vars.lairs_w];
      t = step(t, { skip_day: 0 }, 'one', i).state;
      per.push((t.vars.res_w > r0 ? '자원' : '') + (t.vars.ter_w > t0 ? '지형' : '') + (t.vars.lairs_w > l0 ? '둥지' : '') || '-');
    }
    ok('셋 다 100 → 턴마다 하나씩 (자원 → 지형 → 둥지)', per.join(' ') === '자원 지형 둥지 -' && t.vars.xfind_w === 0, per.join(' · '));
  }

  // 100에 닿는 그 턴에 발견 (옛 판은 100에 세워 두고 다음 턴에 골랐다 — 발견 장면이 두 응답 뒤로 밀렸다)
  {
    const o = step(fresh({ labor_policy: '개척 우선', explore_dir: '남 평원', ext_s: 98 }), {}, 'now', 0);
    const n = notes(o).find((x) => x.startsWith('[탐사 · 남 평원'));
    ok('98% + 하루 → 그 턴에 발견 · 통지 · 넘친 몫은 남음', finds(o.state.vars, 's') === 1 && n && o.state.vars.ext_s > 0 && o.state.vars.ext_s < 100,
      `찾은 수 ${finds(o.state.vars, 's')} · 남은 진척 ${o.state.vars.ext_s.toFixed(1)}% · ${n ? n.slice(0, 24) + '…' : '(통지 없음)'}`);
  }

  // 한 달 뒤 — 넘친 몫은 게이지에 남아 다음 턴에 하나씩 마저 나온다. 그 사이 척후를 불러들여도 이미 찬 것은 보고된다
  {
    // 곳간을 채워 둔다 — 빈 곳간으로 30일을 건너뛰면 그 사이 사람이 줄어 척후가 쌓는 몫 자체가 준다
    const o = step(fresh({ labor_policy: '개척 우선', explore_dir: '남 평원', food: 5000, water: 5000, gold: 2000 }), { skip_day: 60 }, 'mo', 0);
    let t = o.state;
    const g0 = { r: t.vars.exr_s, t: t.vars.ext_s, h: t.vars.exh_s }, first = finds(t.vars, 's');
    // 앞으로 더 나올 수 — 자원·지형은 남은 자리까지, 둥지는 하나(나오면 살아 있어 멈춘다)
    const want = first + Math.min(Math.floor(g0.r / 100), RES.s.length - t.vars.res_s)
      + Math.min(Math.floor(g0.t / 100), TER.s.length - t.vars.ter_s) + (t.vars.lair_on_s ? 0 : Math.min(1, Math.floor(g0.h / 100)));
    t.vars.explore_dir = '없음';
    const per = [first];
    for (let i = 1; i <= 8; i++) {
      const before = finds(t.vars, 's');
      t = step(t, { skip_day: 0 }, 'mo', i).state;
      per.push(finds(t.vars, 's') - before);
    }
    const got = finds(t.vars, 's');
    ok('두 달(60일) 뒤 — 쌓인 만큼 발견이 나온다 · 한 턴에 하나', first === 1 && got >= 3 && got === want && per.every((x) => x <= 1),
      `발견 ${got}개 (턴별 ${per.join('·')}) · 남은 게이지 자원 ${t.vars.exr_s.toFixed(0)} · 지형 ${t.vars.ext_s.toFixed(0)} · 둥지 ${t.vars.exh_s.toFixed(0)}`);
  }

  // 막힘은 둥지 게이지를 비운다 — 안 비우면 매 턴 "길목을 막고" 통지
  {
    const o = step(fresh({ explore_dir: '남 평원', exh_s: 250, res_s: RES.s.length, ter_s: TER.s.length, lair_on_s: true, lair_s: 3 }),
      { skip_day: 0 }, 'bl', 0);
    ok('막힘 → 둥지 게이지 0', notes(o).some((n) => n.includes('길목을 막고')) && o.state.vars.exh_s === 0 && o.state.vars.xfind_s === 0,
      `둥지 게이지 ${o.state.vars.exh_s}`);
    // 둥지가 살아 있어도 자원·지형이 남았으면 막힘이 아니다 — 둥지 게이지만 멈춘다
    const o2 = step(fresh({ explore_dir: '남 평원', exh_s: 250, lair_on_s: true, lair_s: 3 }), { skip_day: 0 }, 'bl', 1);
    ok('찾을 게 남았으면 막힘 없음 · 둥지 게이지는 멈춤', !notes(o2).some((n) => n.includes('길목을 막고')) && o2.state.vars.exh_s === 250,
      `둥지 게이지 250 → ${o2.state.vars.exh_s}`);
  }

  // 🧭 집중 답사도 종류별 몫대로 — 남 지형 몫 3/5 · 자원 1/5, 둘 다 다음 자리가 가까운 곳이라 ×3(2026-11-30 띠 속도).
  //   100을 넘기면 넘친 몫도 남고 발견은 그 턴에 (같은 날 — 판정 몫만)
  {
    let pass = true; const seen = [];
    for (let seed = 0; seed < 12; seed++) {
      const a = engine.toggleAction(S, fresh({ labor_policy: '개척 우선', explore_dir: '남 평원', ext_s: 99, food: 500 }), 'act_survey').state;
      const o = step(a, { skip_day: 0 }, 'sv', seed);
      const g = { 대성공: 30, 성공: 18, 실패: 5 }[o.state.meta.lastCheck?.grade];
      seen.push(o.state.meta.lastCheck?.grade);
      if (!g || finds(o.state.vars, 's') !== 1 || !near(o.state.vars.ext_s, 99 + g * 0.6 * 3 - 100) || !near(o.state.vars.exr_s, g * 0.2 * 3)) pass = false;
    }
    ok('집중 답사 → 몫대로 갈림 · 99% 지형은 그 턴에 발견 · 넘친 몫 보존', pass, [...new Set(seen)].join('·'));
  }

  // 한 방향을 끝까지 — 자원·지형이 다 나와도 척후 일이 남는다(둥지). 둥지가 살아 있고 남은 것도 없으면 막힘
  {
    let t = fresh({ explore_dir: '남 평원', labor_policy: '개척 우선' });
    const kinds = []; let blocked = 0;
    // 곳간을 안 채운 판이라 사람이 줄어 척후가 몇 안 남는다 — 띠 속도(2026-11-30)로 끝 자리가 0.6배가 되며 600턴 안에 다 못 판다. 상한만 늘렸다
    for (let i = 1; i <= 1500 && !blocked; i++) {
      const [r0, t0, l0] = [t.vars.res_s, t.vars.ter_s, t.vars.lairs_s];
      const o = step(t, {}, 'f', i); t = o.state;
      if (notes(o).some((n) => n.includes('길목을 막고'))) blocked = i;
      if (t.vars.res_s > r0) kinds.push(`자원 ${i}턴`);
      if (t.vars.ter_s > t0) kinds.push(`지형 ${i}턴`);
      if (t.vars.lairs_s > l0) kinds.push(`둥지 ${i}턴`);
    }
    console.log('  남쪽 하나만 계속 파기:', kinds.join(' · '), blocked ? `· 막힘 ${blocked}턴` : '');
    ok(`남쪽 자원 ${RES.s.length}·지형 ${TER.s.length}을 다 건지고 둥지도 나온다`,
      t.vars.res_s === RES.s.length && t.vars.ter_s === TER.s.length && t.vars.lairs_s >= 1,
      `자원 ${t.vars.res_s} · 지형 ${t.vars.ter_s} · 둥지 ${t.vars.lairs_s}`);
    ok('다 건진 뒤 둥지가 살아 있으면 "길목을 막고" 통지', blocked > 0 && t.vars.lair_on_s, blocked ? `${blocked}턴` : '없음');
  }

  // 개간지 → 경작 상한 (12 → 14 → 16)
  {
    const cap = (vars) => look(fresh(vars))('arable_cap');
    ok('개간지 없으면 경작 상한 12', cap({}) === 12, cap({}));
    ok('남쪽 첫 지형(개간)을 찾으면 14', cap({ ter_s: 1 }) === 14, cap({ ter_s: 1 }));
    ok('서쪽은 둘째 지형이 개간 — 수원지만이면 12, 둘 다면 14', cap({ ter_w: 1 }) === 12 && cap({ ter_w: 2 }) === 14, `${cap({ ter_w: 1 })} / ${cap({ ter_w: 2 })}`);
    const ar = look(fresh({ ter_s: 3, ter_w: 2, farms: ['묵은 밭 4', '검은 흙 개간지 8', '숲 빈터 밭 4'] }))('arable');
    ok('둘 다 찾고 밭이 넉넉하면 적성 16 (옛 판은 12에서 멈췄다)', ar === 16, ar);
  }

  // 특산품 — 탐사로 찾은 것만, 서사가 캐기 시작하면(보조 +1) 시스템이 값을 매긴다. 찾은 수를 못 넘는다
  {
    let t = step(fresh({ res_w: 1, specials: ['은빛 목재 · 서'] }), { resw_w: 1 }, 'sp', 0).state;
    const L1 = look(t);
    ok('가동 +1 → 특산품 단가만큼 수입', t.vars.resw_w === 1 && L1('spec_income') === L1('spec_unit') && L1('spec_unit') >= 6,
      `가동 ${t.vars.resw_w} · 산출 ${L1('spec_income')}/일 (단가 ${L1('spec_unit')})`);
    t = step(t, { resw_w: 1 }, 'sp', 1).state;
    ok('찾은 수(1)를 못 넘는다', t.vars.resw_w === 1, `가동 ${t.vars.resw_w}`);
    const z = step(fresh(), { resw_n: 1 }, 'sp', 2).state;
    ok('찾은 게 없으면 가동도 0', z.vars.resw_n === 0, `가동 ${z.vars.resw_n}`);
    ok('명성이 오르면 단가가 붙는다 (명성 50 → 10)', look(fresh({ fame: 50 }))('spec_unit') === 10, look(fresh({ fame: 50 }))('spec_unit'));
  }

  // 둥지 — 발견(세력 3~4) → 보조는 못 올림 → 깎이면 토벌 → 다음 것은 더 세다
  {
    // 북쪽 자원·지형이 다 나왔다 치고 둥지 게이지 100 → 둥지 (정본: 고블린)
    let o = step(fresh({ explore_dir: '북 산맥', exh_n: 100, res_n: RES.n.length, ter_n: TER.n.length }), {}, 'lr', 0);
    let t = o.state;
    const gob = notes(o).find((n) => n.includes('[탐사 · 북 산맥 · 위협]'));
    ok('북 첫 둥지 = 정본 고블린 · 세력 3~4 · 깃발', gob && gob.includes('고블린') && t.vars.lair_on_n && t.vars.lair_n >= 3 && t.vars.lair_n <= 4,
      `세력 ${t.vars.lair_n} · ${gob ? gob.slice(0, 48) + '…' : '(통지 없음)'}`);
    const g0 = look(fresh({}))('threat_goal'), g1 = look(fresh({ lair_n: 4, lair_on_n: true }))('threat_goal');
    ok('위협 목표에 세력 × 2', g1 - g0 === 8, `${g0} → ${g1}`);
    o = step(t, { lair_n: 5 }, 'lr', 1);
    ok('보조는 세력을 못 올린다 (maxGain 0)', !o.changeLog.some((c) => c.id === 'lair_n' && c.source === 'llm' && c.to > c.from),
      `세력 ${t.vars.lair_n} → ${o.state.vars.lair_n}`);
    t = o.state;
    const fame0 = t.vars.fame, rel0 = t.vars.rel_n;
    o = step(t, { lair_n: -9 }, 'lr', 2); t = o.state;
    const clr = notes(o).find((n) => n.includes('[토벌 · 북 산맥]'));
    ok('서사 속 전투 −5(상한) → 세력 0 → 토벌 통지 · 깃발 내림 · 명성 +2 · 모르웬 +2',
      clr && !t.vars.lair_on_n && t.vars.lair_n === 0 && t.vars.fame >= fame0 + 2 && t.vars.rel_n >= rel0 + 2,
      `깃발 ${t.vars.lair_on_n} · 명성 ${fame0}→${t.vars.fame} · 모르웬 ${rel0}→${t.vars.rel_n}`);
    t.vars.exh_n = 100; t.vars.explore_dir = '북 산맥';
    o = step(t, {}, 'lr', 3); t = o.state;
    const har = notes(o).find((n) => n.includes('[탐사 · 북 산맥 · 위협]'));
    ok('북 둘째 둥지 = 정본 하피 · 세력 4~5 (깊은 곳)', har && har.includes('하피') && t.vars.lair_n >= 4 && t.vars.lair_n <= 5,
      `세력 ${t.vars.lair_n} · ${har ? har.slice(0, 40) + '…' : '(통지 없음)'}`);
    t.vars.lair_n = 0; t.vars.lair_on_n = false; t.vars.exh_n = 100;
    o = step(t, {}, 'lr', 4); t = o.state;
    const more = notes(o).find((n) => n.includes('[탐사 · 북 산맥 · 위협]'));
    ok('셋째부터는 서사가 정한다 ("이 방향에 사는 것") · 세력 5~6', more && more.includes('또 다른 것') && more.includes('고블린·하피')
      && t.vars.lair_n >= 5 && t.vars.lair_n <= 6, `세력 ${t.vars.lair_n}`);
    // 두면 자란다 — 하루 1/20
    let g = fresh({ lair_e: 3, lair_on_e: true });
    for (let i = 0; i < 100; i++) g = step(g, {}, 'gr', i).state;
    ok('두면 자란다 — 백 날 동안', g.vars.lair_e > 3 && g.vars.lair_e <= LAIR_MAX, `3 → ${g.vars.lair_e}`);
  }

  // 현상금 · 토벌 출정 — 가장 센 둥지를 노린다
  {
    let b = fresh({ lair_n: 3, lair_on_n: true, lair_s: 6, lair_on_s: true, gold: 1000, threat: 50 });
    b = engine.toggleAction(S, b, 'act_bounty_beast').state;
    let sp = engine.sendPhase(S, b, { rng: seededRng('bt', 0, 's') });
    ok('현상금은 가장 센 둥지(남 6)만 깎는다', sp.state.vars.lair_n === 3 && sp.state.vars.lair_s < 6,
      `북 ${sp.state.vars.lair_n} · 남 6→${sp.state.vars.lair_s} (${sp.state.meta.lastCheck?.grade})`);
    const sortie = S.actions.find((a) => a.id === 'act_sortie');
    ok('출정은 상비군 5명부터', !engine.actionAvailability(S, fresh({ army: 0, lair_n: 4, lair_on_n: true }), sortie).ok
      && engine.actionAvailability(S, fresh({ army: 30, lair_n: 4, lair_on_n: true, food: 500 }), sortie).ok, '상비군 0 → 못 누름 · 30 → 누름');
    ok('둥지가 없으면 출정도 없다', !engine.actionAvailability(S, fresh({ army: 30, food: 500 }), sortie).ok, '');
    let a = engine.toggleAction(S, fresh({ army: 30, lair_n: 4, lair_on_n: true, lair_w: 2, lair_on_w: true, food: 500 }), 'act_sortie').state;
    sp = engine.sendPhase(S, a, { rng: seededRng('so', 0, 's') });
    ok('출정 → 판정 · 가장 센 둥지(북)가 깎이고 병력이 준다', sp.state.vars.lair_n < 4 && sp.state.vars.lair_w === 2 && sp.state.vars.army < 30,
      `북 4→${sp.state.vars.lair_n} · 서 ${sp.state.vars.lair_w} · 상비군 30→${sp.state.vars.army} (${sp.state.meta.lastCheck?.grade})`);
  }

  // 정본 · 자리 — 이벤트가 표대로 다 있나 + 0턴 유출 없음 + 서쪽 첫 지형 = 수원지(서사가 먼저 찾았으면 본줄기)
  {
    console.log('\n━━ 정본 발견 검증 ━━');
    const evIds = new Set(S.rules.events.map((e) => e.id));
    const want = EXPLORE.flatMap(([, v]) => {
      const k = v.slice(4);
      return [...RES[k].map((_, i) => `find_${k}_res_${i + 1}`), ...TER[k].map((_, i) => `find_${k}_ter_${i + 1}`),
        ...LAIR_CANON[k].map((_, j) => `find_${k}_lair_${j + 1}`), `find_${k}_lair_more`, `find_${k}_blocked`, `lair_clear_${k}`];
    });
    const miss = want.filter((id) => !evIds.has(id));
    ok(`발견 이벤트 ${want.length}개 (자원 ${FINITE_TOTAL - EXPLORE.reduce((a, [, v]) => a + TER[v.slice(4)].length, 0)} · 지형 `
      + `${EXPLORE.reduce((a, [, v]) => a + TER[v.slice(4)].length, 0)} · 둥지 정본 ${Object.values(LAIR_CANON).flat().length})`, !miss.length, miss.join(', ') || '전부 있음');
    const KEY_WORDS = ['고블린', '수맥', '하피', '거미', '리자드맨', '취수구'];
    const pre = engine.sendPhase(S, fresh(), { rng: seededRng('cn', 0, 's') }).promptBlock;
    const leak = KEY_WORDS.filter((w) => pre.includes(w));
    ok('0턴 프롬프트 정본 유출 없음', !leak.length, leak.join(', ') || '없음');
    // 서쪽 지형 게이지 100 → 첫 지형은 정본 수원지
    const o = step(fresh({ explore_dir: '서 숲', ext_w: 100, lair_on_w: true, lair_w: 3 }), {}, 'cn', 1);
    const vein = notes(o).find((n) => n.includes('[탐사 · 서 숲 · 지형]'));
    ok('서쪽 첫 지형 = 정본 취수구(수맥) · 서사가 먼저 찾았으면 본줄기', vein && vein.includes('취수구') && vein.includes('수맥')
      && vein.includes('본줄기') && o.state.vars.ter_w === 1, vein ? vein.slice(0, 64) + '…' : '(통지 없음)');
    for (const [dir, k, word] of [['남 평원', 's', '오크'], ['서 숲', 'w', '거미'], ['동 강가', 'e', '리자드맨']]) {
      const o2 = step(fresh({ explore_dir: dir, [`exh_${k}`]: 100, [`res_${k}`]: RES[k].length, [`ter_${k}`]: TER[k].length }), {}, 'cn', 2);
      const n2 = notes(o2).find((n) => n.includes(`[탐사 · ${dir} · 위협]`));
      ok(`${dir} 첫 둥지 = 정본 ${word}`, n2 && n2.includes(word), n2 ? n2.slice(0, 44) + '…' : '(통지 없음)');
    }
    const ruin = notes(step(fresh({ explore_dir: '북 산맥', ext_n: 100, lair_on_n: true, lair_n: 3 }), {}, 'cn', 3))
      .find((n) => n.includes('[탐사 · 북 산맥 · 지형]'));
    ok('북 지형 = 폐허 (유저 배치)', ruin && ruin.includes('사람 손이 닿았던 자리') && ruin.includes('산성'), ruin ? ruin.slice(0, 40) + '…' : '(통지 없음)');
    const ferry = notes(step(fresh({ explore_dir: '동 강가', ext_e: 100, ter_e: 1, lair_on_e: true, lair_e: 3 }), {}, 'cn', 4))
      .find((n) => n.includes('[탐사 · 동 강가 · 지형]'));
    ok('동 둘째 지형 = 옛 나루터 (유저 배치)', ferry && ferry.includes('나루터'), ferry ? ferry.slice(0, 40) + '…' : '(통지 없음)');
  }

  // 30턴 흐름 — 남쪽을 보내고, 하나 찾으면 동쪽으로
  {
    let t = fresh({ labor_policy: '개척 우선', explore_dir: '남 평원' });
    const log = [];
    for (let i = 0; i < 30; i++) {
      const o = step(t, {}, 'flow', i); t = o.state;
      for (const n of notes(o)) if (n.startsWith('[탐사') || n.startsWith('[토벌')) log.push(`  ${String(look(t)('day')).padStart(2)}일  ${n.slice(0, 100)}…`);
      if (t.vars.res_s + t.vars.ter_s + t.vars.lairs_s > 0 && t.vars.explore_dir === '남 평원') t.vars.explore_dir = '동 강가';
    }
    console.log(log.join('\n') || '  (30턴 내 발견 없음)');
    const L = look(t);
    console.log(`  30턴 후 — 영토 파악 ${L('survey')} · 남 ${L('found_s')} · 동 ${L('found_e')}`);
    console.log(`  둥지 ${L('lairs_txt')} · 경작 상한 ${L('arable_cap')} · 외부 위협 ${t.vars.threat}`);
  }

  // 메인 프롬프트 — 방향별 현황·특산품 줄·둥지 지시문
  {
    const t = fresh({ lair_n: 4, lair_on_n: true, lairname_n: '능선 고블린 굴', lair_s: 3, lair_on_s: true,
      res_w: 1, resw_w: 1, specials: ['은빛 목재 · 서'] });
    const pb = engine.sendPhase(S, t, { rng: seededRng('pp', 0, 's') }).promptBlock;
    ok('상태 블록 — 방향별 현황에 둥지 이름·세력', pb.includes('둥지 능선 고블린 굴(세력 4)'), (pb.match(/탐사 [^\n]*/) || [''])[0].slice(0, 110));
    ok('상태 블록 — 특산품 줄', /특산품 은빛 목재 · 서 \(가동 1\/1, \d+\/일\)/.test(pb), (pb.match(/특산품 [^\n]*/) || [''])[0]);
    ok('[THREATS] 지시문 — 둥지가 있을 때만 · 구분자', pb.includes('[THREATS] Known lairs: 북 능선 고블린 굴(세력 4) · 남 둥지(세력 3). ')
      && !engine.sendPhase(S, fresh(), { rng: seededRng('pp', 1, 's') }).promptBlock.includes('[THREATS]'), (pb.match(/\[THREATS\][^\n]*/) || [''])[0].slice(0, 90));
  }

  // 🗺️ 탐사 지도 — 종류마다 한 줄, 게이지는 0%여도 보인다 (2026-11-07)
  {
    const L = look(fresh({ exr_w: 35.4, res_n: RES.n.length, ter_n: TER.n.length, lair_on_n: true, lair_n: 4, lairname_n: '능선 고블린 굴' }));
    ok('지도 줄 — 자원·지형·둥지 따로 · 0%도 표시 · 다 찾음 · 막힘', L('fr_w') === `0/${RES.w.length} · 35%` && L('ft_w') === `0/${TER.w.length} · 0%` && L('fh_w') === '없음 · 0%'
      && L('fr_n') === `${RES.n.length}/${RES.n.length} · 다 찾음` && L('fh_n') === '능선 고블린 굴 (세력 4) — 길을 막고 있다',
      `서 ${L('fr_w')} | ${L('ft_w')} | ${L('fh_w')} / 북 ${L('fr_n')} | ${L('fh_n')}`);
    const ui = JSON.stringify(S.party);   // 영지 대장 탭은 party 패널에 산다
    ok('지도 탭은 종류별 세 줄 (옛 진행 한 줄 없음)', ui.includes('{fr_w}') && ui.includes('{ft_s}') && ui.includes('{fh_e}') && !ui.includes('{found_w}'), '');
  }
}
{
  // ── 생일 (2026-10-17) — 표가 지켜야 할 셋 + 알림이 알 만한 사이에게만 가는가 ──
  console.log('\n━━ 생일 ━━');
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  const castTails = CAST_ALL.map(([tail]) => tail);
  const bTails = BDAY.flatMap(([tails]) => tails);
  const missing = castTails.filter((tail) => !bTails.includes(tail));
  const orphan = bTails.filter((tail) => !castTails.includes(tail));
  ok('인물 전원에게 생일 하나씩', !missing.length && !orphan.length && new Set(bTails).size === bTails.length,
    `${bTails.length}명` + (missing.length ? ` · 누락 ${missing.join(',')}` : '') + (orphan.length ? ` · 고아 ${orphan.join(',')}` : ''));
  const festDay = new Set(FEST.map(([m, d]) => `${m}/${d}`));
  const onFest = BDAY.filter(([, , m, d]) => festDay.has(`${m}/${d}`)).map(([, name]) => name);
  ok('축일 날과 안 겹침', !onFest.length, onFest.join(', ') || '없음');
  const doys = BDAY.map(([, , m, d]) => (m - 1) * 30 + d).sort((a, b) => a - b);
  const gap = Math.min(...doys.map((x, i) => (doys[(i + 1) % doys.length] - x + 360) % 360 || 360));
  ok('생일끼리 4일 이상 — 사흘 전 예고가 안 겹침', gap >= 4, `최소 ${gap}일`);
  ok('달력 기념일 = 축일 + 생일', S.calendar.marks.length === FEST.length + BDAY.length, `${S.calendar.marks.length}개`);
  // 부임일(0일째) = 3월 1일. 스텔라 3/24 = 23일째 · 아데레 11/7 = 246일째 · 쌍둥이 1/8 = 307일째(해 넘김)
  const at = (d, patch) => { const t = atDay(engine.initState(S), d); Object.assign(t.vars, patch); return engine.makeLookup(S, t.vars); };
  const hired = at(20, { corps: ['스텔라 4'] });
  ok('고용 중인 스텔라 — 사흘 전 예고', hired('bday_who') === '스텔라' && hired('bday_in') === 3, `${hired('bday_who')} ${hired('bday_in')}일`);
  const stranger = at(20, { corps: [], b_stella: 0 });
  ok('고용도 안 했고 만난 적도 없으면 안 알림', stranger('bday_who') === '', JSON.stringify(stranger('bday_who')));
  const met = at(23, { corps: [], b_stella: 5 });
  ok('만난 적만 있어도 당일 알림', met('bday_who') === '스텔라' && met('bday_in') === 0, `${met('bday_who')} ${met('bday_in')}일`);
  const withAdere = at(246, { ally: '아데레' }), noAdere = at(246, { ally: '' });
  ok('아데레는 동행 중일 때만', withAdere('bday_who') === '아데레' && noAdere('bday_who') === '', `동행 ${withAdere('bday_who')} · 없음 ${JSON.stringify(noAdere('bday_who'))}`);
  const twins = at(305, { b_lara: 12 });
  ok('해 넘김 · 쌍둥이는 한쪽만 알아도 한 줄', twins('bday_who') === '룰루·라라' && twins('bday_in') === 2, `${twins('bday_who')} ${twins('bday_in')}일`);
  // 지시문이 실제 프롬프트에 실리는가 (당일 / 사흘 전)
  const promptAt = (d, patch) => {
    const t = atDay(engine.initState(S), d); t.meta.setupDone = true; Object.assign(t.vars, patch);
    return engine.sendPhase(S, t, { rng: seededRng('bd', d, 's') }).promptBlock;
  };
  const pToday = promptAt(23, { corps: ['스텔라 4'] }), pSoon = promptAt(20, { corps: ['스텔라 4'] });
  ok('프롬프트 — 당일·예고 지시문', pToday.includes("[TODAY — 스텔라's birthday]") && pSoon.includes("스텔라's birthday — 3 days out"),
    (pToday.match(/\[TODAY — [^\]]+\]/) || ['(당일 없음)'])[0] + ' / ' + ((pSoon.match(/\[UPCOMING\] 스텔라[^.]+/) || ['(예고 없음)'])[0]));
}
{
  // ── 시작 동행 검증 — 카드 시작 옵션(난이도 0: 메릴+스텔라 / 1·2: 메릴)과 일치해야 한다 ──
  // 프리셋이 corps를 안 심으면 가이드 "none of them is here"에 막혀 보조가 영영 안 올린다 (실사고)
  console.log('\n━━ 시작 동행 검증 ━━');
  for (const p of S.setup.presets) {
    let t = engine.applyPreset(S, engine.initState(S), p.id).state;
    const c = (t.vars.corps || []).join(', ');
    const L = engine.makeLookup(S, t.vars);
    const okM = c.includes('메릴 8');
    const okS = p.id !== 'hope' || c.includes('스텔라 4');
    console.log(`  ${p.label}: ${okM && okS ? '✓' : '❗'} corps=[${c}]`
      + ` · b_메릴=${t.vars.b_meryl} · 봉급 ${L('payroll')}/일`);
  }
}

const send = engine.sendPhase(S, st, { rng: seededRng('e', 99, 's') });
console.log('\n━━ 모델에게 가는 블록 ━━\n' + send.promptBlock.split('\n').slice(0, 6).join('\n'));
console.log('\n프롬프트 길이:', send.promptBlock.length, '자');

const html = renderStatusHtml(S, st);
console.log('상태창 렌더:', html.length, '자 · 미치환 자리표시자:', /\{[a-z_]+\}/.test(html.replace(/<style[\s\S]*?<\/style>/, '')) ? '❗ 있음' : '✓ 없음');

// 대장 탭 — 자리표시자 오타는 검증이 잡지만, 조건 분기 속 미치환은 실렌더로만 보인다
const { renderPanelTemplate } = SC.require('render');
for (const t of S.party.tabs) {
  if (!t.template) continue;   // 배치 탭은 슬롯 UI — 템플릿 렌더 대상이 아니다
  const ph = renderPanelTemplate(S, st, t.template);
  const left = ph.replace(/<style[\s\S]*?<\/style>/, '').match(/\{[a-z_]+\}/g) || [];
  console.log(`대장 [${t.label}] 렌더:`, ph.length, '자 · 미치환:', left.length ? '❗ ' + left.join(' ') : '✓ 없음');
}

// (산출 파일은 러너 맨 끝에서 신안.json 하나로 저장한다 — 한때 v2 별도 파일을 두다
//  중복임을 발견하고 합쳤다. 리수 적용: 편집기 [JSON] 탭에 그 파일을 통째로 붙여넣고 설치.)

// ── 배치 검증 (P3) — 특기 승수·고용 검사·공식 연결이 실제로 굴러가는가 ──
{
  const t = engine.initState(S); t.meta.setupDone = true;
  const base = engine.makeLookup(S, t.vars)('eaten');
  t.vars.corps = ['유스티나 30', '메릴 8'];
  t.vars.duty_guard = '유스티나'; t.vars.duty_home = '메릴'; t.vars.duty_care = '스텔라';
  const L = engine.makeLookup(S, t.vars);
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 배치 (P3) ━━');
  ok('유스티나(E) 호위 주특기 = 4', L('d_guard') === 4, L('d_guard'));
  ok('메릴(I) 가사 주특기 = 2', L('d_home') === 2, L('d_home'));
  ok('스텔라 미고용 → 의무 0 (corps에 없음)', L('d_care') === 0, L('d_care'));
  ok(`가사 배치로 소비 절감 (${base} → )`, L('eaten') === base - 3, L('eaten'));
  ok('배치 줄 — 미고용 스텔라는 빠진다', String(L('duty_line')).includes('가사 메릴')
    && String(L('duty_line')).includes('호위 유스티나') && !String(L('duty_line')).includes('스텔라'), L('duty_line'));
  t.vars.duty_home = '유스티나'; t.vars.duty_guard = '없음';
  ok('유스티나를 가사로 옮기면 부특기 반감 = 2', engine.makeLookup(S, t.vars)('d_home') === 2, engine.makeLookup(S, t.vars)('d_home'));
  const pv = SC.require('party').partyView(S, t);
  const dutyTab = pv.tabs.find((x) => x.id === 'duty');
  ok('배치 탭 슬롯 6 + 미고용 잠금', dutyTab.slots.length === 6
    && dutyTab.slots[0].candidates.find((c) => c.name === '스텔라').locked
    && !dutyTab.slots[0].candidates.find((c) => c.name === '유스티나').locked, dutyTab.slots.length);

  // 아데레 — corps 밖 특수 축
  t.vars.adere_duty = '행정';
  const La = engine.makeLookup(S, t.vars);
  ok('아데레 행정 주특기 = 3 (봉급 0)', La('d_admin') === 3, La('d_admin'));
  ok('배치 줄에 아데레', String(La('duty_line')).includes('행정 아데레'), La('duty_line'));
  const aide = SC.require('party').partyView(S, t).tabs.find((x) => x.id === 'aide');
  ok('아데레 탭 — 후보가 직무 이름 + 잠금 없음', aide
    && aide.slots[0].candidates.every((c) => !c.locked), JSON.stringify(aide?.slots[0].candidates.map((c) => c.name)));
  t.vars.ally = '';
  const Lb = engine.makeLookup(S, t.vars);
  ok('동행 없이 시작한 판 — 효과 0 · 줄에서 제외 · 탭 숨김',
    Lb('d_admin') === 0 && !String(Lb('duty_line')).includes('아데레')
    && !SC.require('party').partyView(S, t).tabs.some((x) => x.id === 'aide'), Lb('d_admin'));
  t.vars.ally = '아데레';

  // 대기조 — 배치 안 된 고용인의 낮고 넓은 사기 보너스
  t.vars.corps = ['유스티나 30', '메릴 8', '필리아 4', '세리에 4', '리비아 8'];
  const Lc = engine.makeLookup(S, t.vars);
  ok('대기 4명 (5고용, 착석은 가사 유스티나뿐)', Lc('duty_idle') === 4
    && Lc('duty_seated') === 1, `seated=${Lc('duty_seated')} idle=${Lc('duty_idle')}`);
}

// ── 액션·판정 검증 (P4) — 무장 → 전송 시 굴림 → 등급 효과 → 자체 비용 순서 실측 ──
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 액션·판정 (P4) ━━');
  let t = engine.initState(S); t.meta.setupDone = true;
  t.vars.gold = 500; t.vars.food = 1000; t.vars.morale = 40;
  // 배급 토글 — 축소는 평시에만, 복구는 절약에만 열린다
  ok('배급 축소 사용 가능 (평시)', engine.actionAvailability(S, t, S.actions.find((a) => a.id === 'ration_cut')).ok, '');
  ok('배급 복구는 잠김 (평시)', !engine.actionAvailability(S, t, S.actions.find((a) => a.id === 'ration_back')).ok, '');
  const eatenBase = engine.makeLookup(S, t.vars)('eaten');
  t.vars.rations = '절약';
  ok('절약 → 소비 25% 절감', engine.makeLookup(S, t.vars)('eaten') === Math.max(0, Math.round((t.vars.pop + t.vars.army) * 0.75)), `${eatenBase} → ${engine.makeLookup(S, t.vars)('eaten')}`);
  t.vars.rations = '평시';
  // 잔치 — 무장하고 전송하면 판정이 구르고, 등급 효과와 비용이 함께 커밋된다
  t.meta.armed.act_fest = true;
  const before = { gold: t.vars.gold, food: t.vars.food, morale: t.vars.morale };
  const sp = engine.sendPhase(S, t, { rng: seededRng('p4', 1, 's') });
  const v2 = sp.state.vars;
  const lc = sp.state.meta.lastCheck;
  ok('판정이 굴렀다 (lastCheck 기록)', lc && lc.label === '잔치 판정', JSON.stringify(lc?.summary ?? null));
  ok('비용 지출 (금 -80 · 식량 -150)', v2.gold === before.gold - 80 && v2.food === before.food - 150, `gold ${before.gold}→${v2.gold} food ${before.food}→${v2.food}`);
  ok('등급 효과 반영 (사기 변동)', v2.morale !== before.morale, `morale ${before.morale}→${v2.morale}`);
  ok('프롬프트에 [판정] 줄', /\[판정\]|잔치 판정/.test(sp.promptBlock), sp.promptBlock.match(/.*잔치 판정.*/)?.[0]?.slice(0, 60) ?? '(없음)');
  // 집중 답사 — 현재 방향에만 진척이 붙는다
  let t2 = engine.initState(S); t2.meta.setupDone = true;
  t2.vars.ext_s = 40; t2.vars.ext_n = 40; t2.vars.explore_dir = '남 평원';
  t2.meta.armed.act_survey = true;
  const sp2 = engine.sendPhase(S, t2, { rng: seededRng('p4', 2, 's') });
  ok('답사 진척은 현 방향(남)에만', sp2.state.vars.ext_s > 40 && sp2.state.vars.ext_n === 40,
    `남 지형 40→${sp2.state.vars.ext_s} · 북 지형 40→${sp2.state.vars.ext_n}`);
  // 방향이 없으면 잠긴다 — 식량 20만 쓰고 진척은 어디에도 안 쌓이던 것 (2026-11-21)
  const t3 = engine.initState(S); t3.meta.setupDone = true; t3.vars.labor_policy = '개척 우선'; t3.vars.explore_dir = '없음';
  const tg3 = engine.toggleAction(S, t3, 'act_survey');
  const t4 = engine.initState(S); t4.meta.setupDone = true; t4.vars.labor_policy = '개척 우선'; t4.vars.explore_dir = '서 숲';
  const tg4 = engine.toggleAction(S, t4, 'act_survey');
  ok('탐사 방향이 없으면 🧭 집중 답사가 잠긴다 · 방향이 있으면 눌린다', !tg3.armed && tg3.blocked && tg4.armed,
    `없음: ${tg3.armed ? '눌림' : '잠김 (' + tg3.blocked + ')'} · 서 숲: ${tg4.armed ? '눌림' : '잠김 (' + tg4.blocked + ')'}`);
}

// ── 공사 큐 검증 (P4-2) — 등록 → 추적 → 완공일 정리 → 통지 합류 ──
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 공사 큐 (P4-2) ━━');
  let t = engine.initState(S); t.meta.setupDone = true;
  // AI가 출력에서 "남쪽 우물 @+2"를 등록했다 치고 outputPhase로 넣는다 (상대 기한이 절대로 굳는지도 겸사)
  // ⚠ 목록 델타는 {add/remove} 연산 형식 — 전체 교체는 엔진이 버린다 (아이템 증발 방지)
  let r = engine.outputPhase(S, t, { projects: { add: ['남쪽 우물 @+2'] } }, {}, { rng: seededRng('pj', 0, 'o') });
  t = r.state;
  const stamped = t.vars.projects[0];
  ok('상대 기한이 절대일로 굳음 (@+2 → @N)', /@\d+$/.test(stamped) && !stamped.includes('@+'), stamped);
  ok('proj_track이 카운터를 따라감', t.vars.projects_n === 1, t.vars.projects_n);
  // 이틀 진행 — 완공일이 지나며 목록에서 내려가고 proj_done이 통지를 세운다
  let doneNotice = '';
  for (let i = 1; i <= 3 && !doneNotice; i++) {
    const sp = engine.sendPhase(S, t, { rng: seededRng('pj', i, 's') });
    t = sp.state;
    if (/공사가 끝났다/.test(sp.promptBlock)) doneNotice = `(${i}턴째 통지)`;
    t = engine.outputPhase(S, t, {}, {}, { rng: seededRng('pj', i, 'o') }).state;
    if (!doneNotice && t.meta.pendingNotices?.some?.((x) => /공사가 끝났다/.test(String(x)))) doneNotice = `(${i}턴 정산)`;
  }
  // 통지는 다음 전송 promptBlock에 합류한다 — 마지막으로 한 번 더 확인
  if (!doneNotice) {
    const sp = engine.sendPhase(S, t, { rng: seededRng('pj', 9, 's') });
    if (/공사가 끝났다/.test(sp.promptBlock)) doneNotice = '(후속 전송 합류)';
    t = sp.state;
  }
  ok('완공 — 목록에서 내려가고 통지 합류', t.vars.projects.length === 0 && t.vars.projects_n === 0 && doneNotice !== '', doneNotice || '통지 없음');
}

// ── 시간 이행 검증 (flat30) — 새 동작 둘 + 구세이브 스냅 ──
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 시간 이행 (flat30) ━━');
  // ① 같은 날 안의 장면(skip_day 0)은 날짜도 정산도 멈춘다 — 래퍼를 피해 원본 outputPhase로
  let t = engine.initState(S); t.meta.setupDone = true;
  const f0 = t.vars.food, d0 = engine.makeLookup(S, t.vars)('date');
  let r = _outputPhase(S, engine.sendPhase(S, t, { rng: seededRng('tm', 1, 's') }).state, {}, {}, { rng: seededRng('tm', 1, 'o') });
  const L1 = engine.makeLookup(S, r.state.vars);
  ok('skip 0 → 날짜 그대로 · 곳간 그대로', L1('date') === d0 && r.state.vars.food === f0,
    `${d0} · 식량 ${f0} → ${L1('date')} · ${r.state.vars.food}`);
  // ② 사흘을 적으면 사흘치가 한 번에 흐른다
  r = _outputPhase(S, r.state, { skip_day: 3 }, {}, { rng: seededRng('tm', 2, 'o') });
  const L2 = engine.makeLookup(S, r.state.vars);
  ok('skip 3 → 날짜 +3 · 사흘치 정산', L2('elapsed') === 3 && r.state.vars.food < f0,
    `${L2('date')} · 식량 ${f0} → ${r.state.vars.food}`);
  // ③ 구세이브 스냅 — 옛 vars.day(172)가 남아 있어도 첫 턴에 새 시계로 스냅, span 폭주 없음
  let old = engine.initState(S); old.meta.setupDone = true;
  old.vars.day = 172; old.vars.days_passed = 0;   // 이행 전 세이브의 잔재
  const fOld = old.vars.food;
  r = _outputPhase(S, engine.sendPhase(S, old, { rng: seededRng('tm', 3, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('tm', 3, 'o') });
  ok('구세이브 → day 스냅 · 하루치만 정산 (172일치 폭주 없음)',
    r.state.vars.day === engine.makeLookup(S, r.state.vars)('elapsed') && (fOld - r.state.vars.food) < 120,
    `day ${r.state.vars.day} · 식량 ${fOld} → ${r.state.vars.food}`);

  // ④ 도약 캡 철폐 (2026-09-27) — "한 겨울이 지났다" = 90일이 그대로 90일. 옛 max 14는 14일로 깎았다
  t = engine.initState(S); t.meta.setupDone = true;
  r = _outputPhase(S, engine.sendPhase(S, t, { rng: seededRng('tm', 4, 's') }).state, { skip_day: 90 }, {}, { rng: seededRng('tm', 4, 'o') });
  const L4 = engine.makeLookup(S, r.state.vars);
  ok('skip 90 → 날짜 +90 (캡에 안 깎임)', L4('elapsed') === 90 && r.state.vars.day === 90, `${d0} → ${L4('date')} · 경과 ${L4('elapsed')}일`);

  // ⑤ 긴 도약 중 곳간이 비면 **빈 날만** 굶는다. 보건 40이면 하루 -29(보건이 수확을 좌우 — 80이면 흑자라 안 빈다),
  //   곳간 29×8 → 8일째 끝에 바닥, 10일 도약이면 굶은 날 3일: 보건 40 -7×3 +1×7 = 26.
  //   옛 식은 "끝에 바닥이니 10일 내내 굶음"으로 40-70 → 0이었다.
  //   onTurn만 재려고 이벤트·랜덤을 걷은 사본으로 굴린다 (재해·역병이 보건을 건드리면 식이 흔들린다).
  const S0 = { ...S, rules: { ...S.rules, events: [], randomEvents: undefined } };
  const base = () => { const s = engine.initState(S0); s.meta.setupDone = true; Object.assign(s.vars, { water: 5000, health: 40 }); return s; };
  const leap = (food) => {
    const s = base(); s.vars.food = food;
    return _outputPhase(S0, engine.sendPhase(S0, s, { rng: seededRng('tm', 5, 's') }).state, { skip_day: 10 }, {}, { rng: seededRng('tm', 5, 'o') }).state;
  };
  const per = -engine.makeLookup(S0, base().vars)('surplus');
  const a = leap(per * 8), b = leap(0);
  ok(`10일 도약 · 8일째 곳간 바닥(하루 -${per}) → 굶은 3일만 벌 (보건 40→26)`, a.vars.health === 26 && a.vars.food === 0, `보건 ${a.vars.health} · 식량 ${a.vars.food}`);
  ok('처음부터 바닥이면 10일 내내 (보건 40→0, 옛 식과 같음)', b.vars.health === 0, `보건 ${b.vars.health}`);
  ok('빈 날 수는 정산 끝에 0으로 (상태에 흔적 없음)', a.vars.lack_food === 0 && a.vars.lack_water === 0 && a.vars.lack_gold === 0,
    `${a.vars.lack_food}/${a.vars.lack_water}/${a.vars.lack_gold}`);

  // ⑥ 빚·약속 — 기한은 세되 지우지 않는다 (v1.13.1 keepOverdue). 옛 판은 @+5가 안 굳어 "(5일)"로 영영 멈춰 있었다
  t = engine.initState(S); t.meta.setupDone = true;
  const due = (st) => (engine.sendPhase(S, st, { rng: seededRng('tm', 6, 's') }).promptBlock.match(/모르웬에게 곡물 200 상환[^|\n]*/) || ['(없음)'])[0].trim();
  r = _outputPhase(S, engine.sendPhase(S, t, { rng: seededRng('tm', 6, 's') }).state, { favors: { add: ['모르웬에게 곡물 200 상환 @+5'] } }, {}, { rng: seededRng('tm', 6, 'o') });
  const saved = r.state.vars.favors[0];
  ok('약속 @+5 → 날짜로 굳음', /@\d+$/.test(saved), saved);
  r = _outputPhase(S, r.state, { skip_day: 3 }, {}, { rng: seededRng('tm', 7, 'o') });
  ok('사흘 뒤 → (2일)로 줄어든다', due(r.state).endsWith('(2일)'), due(r.state));
  r = _outputPhase(S, r.state, { skip_day: 4 }, {}, { rng: seededRng('tm', 8, 'o') });
  ok('기한 지남 → 목록에 남고 (지남)', r.state.vars.favors.includes(saved) && due(r.state).endsWith('(지남)'), due(r.state));
}

// ── 흘러드는 사람들 · 모험가 길드 (§14) ──
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 흘러드는 사람들 · 모험가 길드 ━━');
  // 이벤트·랜덤을 걷은 사본 — 정산 식만 잰다
  const S0 = { ...S, rules: { ...S.rules, events: [], randomEvents: undefined } };
  const gate = (policy, extra = {}) => {
    const s = engine.initState(S0); s.meta.setupDone = true;
    // 명성 0 → 하루 유입 0 (관문 앞 30명만 본다) · 빈 잠자리 10 · 도적 0 · 경비 효과를 보려고 그대로
    Object.assign(s.vars, { fame: 0, drifters: 30, drift_policy: policy, bandits: 0, pop: 100, houses: ['오두막 110'], ...extra });
    return _outputPhase(S0, engine.sendPhase(S0, s, { rng: seededRng('dr', 1, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('dr', 1, 'o') }).state;
  };
  const acc = gate('받아들임'), sel = gate('가려 받음'), rej = gate('돌려보냄');
  ok('받아들임 → 30명 전부 들어온다', acc.vars.drifters === 0 && acc.vars.pop >= 128, `주민 ${acc.vars.pop} · 대기 ${acc.vars.drifters}`);
  ok('가려 받음 → 빈 잠자리 10만큼, 남은 20 중 2명(10%)이 떠남', sel.vars.drifters === 18 && sel.vars.pop >= 108 && sel.vars.pop < 115,
    `주민 ${sel.vars.pop} · 대기 ${sel.vars.drifters}`);
  ok('돌려보냄 → 아무도 안 들이고 전부 떠나 도적이 는다', rej.vars.drifters === 0 && rej.vars.pop < 105 && rej.vars.bandits > 7,
    `주민 ${rej.vars.pop} · 도적 ${rej.vars.bandits.toFixed(1)}`);
  ok('들인·떠난 수는 정산 끝에 0 (임시 변수)', [acc, sel, rej].every((t) => t.vars.drift_adm === 0 && t.vars.drift_out === 0), '');
  const L = (t) => engine.makeLookup(S0, t.vars);
  const busy = gate('가려 받음', { fame: 60, drifters: 0 });
  const shut = gate('가려 받음', { fame: 60, drifters: 0, route: '남 가도', route_days: 5 });
  ok('명성이 끌어당긴다 (명성 60 → 하루 2~4명)', L(busy)('drift_rate') >= 2, `하루 ${L(busy)('drift_rate')}명`);
  ok('남쪽 가도가 막히면 아무도 못 온다', L(shut)('drift_rate') === 0, `하루 ${L(shut)('drift_rate')}명`);
  // 도적은 경비·상비군이 깎는다
  const calm = gate('가려 받음', { drifters: 0, bandits: 40, army: 30 });
  ok('상비군 30이면 도적이 하루 1 넘게 준다', 40 - calm.vars.bandits > 1, `40 → ${calm.vars.bandits.toFixed(2)}`);
  const packed = gate('받아들임', { fame: 60, drifters: 0, pop: 150 });
  ok('터져 나가면(130%↑) 발길이 끊긴다', engine.makeLookup(S0, packed.vars)('drift_rate') === 0, `거처 ${engine.makeLookup(S0, packed.vars)('crowd')}%`);

  // 길드 — 사람이 오고(갈림길), 허가하면 연락소, 현상금이 전문가 몫으로
  let t = engine.initState(S); t.meta.setupDone = true;
  Object.assign(t.vars, { fame: 30, threat: 40, pop: 120, day: 40, day_prev: 39, guild_ask: 30, route: '없음' });
  t.vars.time_epoch = EP0 + 40 * 1440;
  let r = _outputPhase(S, engine.sendPhase(S, t, { rng: seededRng('gd', 1, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('gd', 1, 'o') });
  ok('길드 사람이 온다 → 갈림길', r.state.meta.pendingChoice?.id === 'guild_offer' && r.state.vars.guild_ask > 40,
    `${r.state.meta.pendingChoice?.id ?? '없음'} · 다시 올 날 ${r.state.vars.guild_ask}`);
  const tpl = String(SC.require('render').renderStatusHtml(S, r.state, {}));
  ok('상태창에 갈림길이 보고서 밖에 뜬다', tpl.indexOf('연락소를 허가한다') >= 0 && tpl.indexOf('연락소를 허가한다') < tpl.indexOf('status-full-overlay'), '');
  r.state.meta.pendingChoicePick = 0;
  r = _outputPhase(S, engine.sendPhase(S, r.state, { rng: seededRng('gd', 2, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('gd', 2, 'o') });
  const Lg = engine.makeLookup(S, r.state.vars);
  ok('허가 → 연락소 · 모험가 · 길드 수입', r.state.vars.guild === 1 && Lg('adv_n') > 0 && Lg('guild_income') > 0,
    `${Lg('guild_txt')} · 수입 ${Lg('guild_income')}/일`);
  const bare = engine.initState(S); bare.meta.setupDone = true; Object.assign(bare.vars, { threat: 40, gold: 500, drifters: 60 });
  ok('현상금은 길드 없이도 건다 (관문 게시판)', engine.actionAvailability(S, bare, S.actions.find((a) => a.id === 'act_bounty_beast')).ok, '');
  const modOf = (vars) => engine.makeLookup(S, vars)('guild') * 3 + Math.round(engine.makeLookup(S, vars)('adv_n') / 10) + Math.min(3, Math.floor(vars.drifters / 20));
  ok('길드가 있으면 판정이 크게 오른다', modOf({ ...r.state.vars, drifters: 0 }) > modOf({ ...bare.vars, drifters: 0 }), `보정 ${modOf({ ...bare.vars, drifters: 0 })} → ${modOf({ ...r.state.vars, drifters: 0 })}`);
  // 몬스터 현상금 한 번 — 돈이 나가고 위협이 는 적은 없다
  let b = { ...r.state, vars: { ...r.state.vars, gold: 500, threat: 60 } };
  const cost = engine.makeLookup(S, b.vars)('bounty_cost');
  const tg = engine.toggleAction(S, b, 'act_bounty_beast'); b = tg.state;
  const sp = engine.sendPhase(S, b, { rng: seededRng('gd', 3, 's') });
  ok('몬스터 현상금 → 돈이 나가고 판정이 굴러 위협이 준다', sp.state.vars.gold <= 500 - cost && sp.state.vars.threat < 60 && /현상금/.test(sp.promptBlock),
    `금 500 → ${sp.state.vars.gold} (현상금 ${cost}) · 위협 60 → ${sp.state.vars.threat}`);

  // 한 해 — 관문 방침별로 (명성 50 고정 · 보통 프리셋 · 이벤트 걷음). 숫자는 참고용, 판정 없음.
  console.log('  · 한 해(360일) 방침별 — 보통 프리셋, 명성 50 고정, 이벤트 없이');
  for (const policy of ['받아들임', '가려 받음', '돌려보냄']) {
    let s = engine.applyPreset(S0, engine.initState(S0), 'normal').state; s.meta.setupDone = true;
    s.vars.drift_policy = policy;
    for (let d = 0; d < 360; d++) {
      s.vars.fame = 50;
      s = _outputPhase(S0, engine.sendPhase(S0, s, { rng: seededRng('yr', d, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('yr', d, 'o') }).state;
    }
    const Ly = engine.makeLookup(S0, s.vars);
    console.log(`    ${policy.padEnd(5)} 주민 ${String(s.vars.pop).padStart(3)}/${String(Ly('cap')).padStart(3)}  대기 ${String(s.vars.drifters).padStart(3)}`
      + `  도적 ${s.vars.bandits.toFixed(0).padStart(3)} (${Ly('bandit_txt')})  불안 ${String(s.vars.unrest).padStart(3)}  식량 ${s.vars.food}`);
  }
}

// ── 청원함 · 서신 (§14-2) ──
// 청원: 게시(보조) → [수락](버튼) → 이행(보조가 줄을 지우고 사례를 옮겨 적음) / 기한 넘김(시스템) / [취소](버튼).
// 이행과 기한 넘김을 개수 차로 가르는 게 핵심이라 둘을 한 판에서 다 굴려 본다.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 청원함 · 서신 ━━');
  const questMod = SC.require('quest'); const msgrMod = SC.require('messenger');
  const S0 = { ...S, rules: { ...S.rules, randomEvents: undefined } };   // 조건 이벤트(통지)는 두고 랜덤만 걷는다
  const qc = questMod.questConfig(S0);
  let t = engine.initState(S0); t.meta.setupDone = true;
  ok('명성 10 전엔 청원함이 닫혀 있다 (아무도 모르는 땅)', !questMod.questOpen(qc, S0, t.vars, engine.makeLookup), `명성 ${t.vars.fame}`);
  t.vars.fame = 30; t.vars.gold = 1000;
  ok('명성 10부터 열린다', questMod.questOpen(qc, S0, t.vars, engine.makeLookup), '');
  const posted = questMod.applyOffers(S0, t, { new: [
    { client: '모르웬 백작', title: '능선 고블린 길목 막기', grade: '이웃 영지', pay: 5000, days: 20, note: '겨울 전에 길목을 막아 달라' },
    { client: '물레방앗간 한스', title: '방앗간 둑 고치기', grade: '영지민', pay: 0, days: 10, note: '물이 새서 방아가 안 돈다' },
    { client: '떠돌이 기사', title: '수상한 부탁', grade: '용병', pay: 100, days: 5 },
  ] }, { now: questMod.nowOf(S0, t, engine.makeLookup), rng: seededRng('pt', 0, 'q') });
  const offers = t.questBoard.offers;
  ok('어휘 밖 무리는 거부 · 사례는 무리 밴드로 (이웃 영지 5000 → 800)', offers.length === 2 && offers[0].pay === 800 && posted.rejected.length === 1,
    offers.map((o) => `${o.grade} ${o.pay}`).join(' · '));
  ok('메인은 붙은 청원을 원문으로 안다', (questMod.mainLine(S0, t, engine.makeLookup) || '').includes('능선 고블린 길목 막기'), '');
  questMod.accept(S0, t, offers[0].id, engine.makeLookup);
  questMod.accept(S0, t, t.questBoard.offers[0].id, engine.makeLookup);
  ok('[수락] → 맡은 청원 두 줄 · pet_n 2 · 기한이 굳는다', t.vars.petitions.length === 2 && t.vars.pet_n === 2
    && t.vars.petitions.every((x) => /\(.+\) @\d+ \+\d+$/.test(x)), JSON.stringify(t.vars.petitions));
  const [morwen, hans] = t.vars.petitions;
  // 이행 — 보조가 모르웬 줄을 지우고 사례 800을 옮겨 적는다. 같은 씨앗의 대조 판과 차이만 본다
  const step = (st, ch, k) => _outputPhase(S0, engine.sendPhase(S0, st, { rng: seededRng('pt', k, 's') }).state, { skip_day: 1, ...ch }, {}, { rng: seededRng('pt', k, 'o') });
  const done = step(engine.clone(t), { petitions: { remove: [morwen] }, pet_pay: 800 }, 1);
  const ctrl = step(engine.clone(t), {}, 1);
  ok('이행 → 사례가 금고로 · 명성 +1 · 사기 +1 · 통지', done.state.vars.gold - ctrl.state.vars.gold === 800
    && done.state.vars.fame - ctrl.state.vars.fame === 1 && done.state.vars.morale - ctrl.state.vars.morale === 1
    && done.firedEvents.includes('pet_done') && !ctrl.firedEvents.includes('pet_done'),
    `금 ${done.state.vars.gold - ctrl.state.vars.gold} · 명성 ${done.state.vars.fame - ctrl.state.vars.fame} · 사기 ${done.state.vars.morale - ctrl.state.vars.morale}`);
  ok('사례 정산은 0으로 · 기준 개수 1', done.state.vars.pet_pay === 0 && done.state.vars.pet_n === 1, '');
  const stray = step(engine.clone(t), { pet_pay: 800 }, 1);
  ok('줄을 안 지우고 적은 사례는 안 준다 (지어낸 수입 차단)', stray.state.vars.gold === ctrl.state.vars.gold && stray.state.vars.pet_pay === 0,
    `금 차이 ${stray.state.vars.gold - ctrl.state.vars.gold}`);
  // 기한 넘김 — 한스의 둑(10일)을 넘겨 12일로 건너뛴다. 이행과 섞이지 않고 실망으로 세진다
  const late = step(engine.clone(done.state), { skip_day: 11 }, 2);
  const lateCtrl = step(engine.clone({ ...done.state, vars: { ...done.state.vars, petitions: [], pet_n: 0 } }), { skip_day: 11 }, 2);
  ok('기한 넘김 → 떨어지고 명성 -3 · 사기 -2 · 통지 (이행으로 안 셈)', late.state.vars.petitions.length === 0 && late.state.vars.pet_lost === 1
    && late.state.vars.pet_kept === 0 && late.firedEvents.includes('pet_expired')
    && lateCtrl.state.vars.fame - late.state.vars.fame === 3 && lateCtrl.state.vars.morale - late.state.vars.morale === 2,
    `놓침 ${late.state.vars.pet_lost} · 명성 ${late.state.vars.fame - lateCtrl.state.vars.fame} · 사기 ${late.state.vars.morale - lateCtrl.state.vars.morale}`);
  // 기한 당일은 살아 있다 ((오늘)) — 넘긴 다음 날 떨어진다 (done은 1일째라 9일을 건너 10일째 = 한스의 기한 날)
  const eve = step(engine.clone(done.state), { skip_day: 9 }, 3);
  ok('기한 당일까지는 남아 (오늘)으로 보인다', eve.state.vars.petitions.includes(hans)
    && engine.dueText(hans, engine.listClockNow(S0, eve.state, 'petitions')).endsWith('(오늘)'), engine.dueText(hans, engine.listClockNow(S0, eve.state, 'petitions')));
  // [취소] — 말을 거둔다: 기준 개수도 같이 내려가 다음 정산이 이행으로 안 센다
  const c = engine.clone(t);
  const f0 = c.vars.fame;
  const cr = questMod.cancel(S0, c, morwen, engine.makeLookup);
  const after = step(c, {}, 4);
  const afterCtrl = step(engine.clone({ ...t, vars: { ...t.vars, petitions: [hans], pet_n: 1 } }), {}, 4);
  ok('[취소] → 명성 -(1 + 사례/200) · 다음 정산이 이행으로 안 센다', cr.ok && c.vars.fame === f0 - 5 && c.vars.pet_n === 1
    && after.state.vars.pet_kept === 0 && !after.firedEvents.includes('pet_done') && after.state.vars.fame === afterCtrl.state.vars.fame - 5,
    `명성 ${f0} → ${c.vars.fame} · 이행 ${after.state.vars.pet_kept}`);

  // 서신 — 상대 열 명이 카드 로어북의 제 문항에 닿나 (어댑터 buildMsgrPersona가 쓰는 personaEntry 그대로)
  const card = JSON.parse(fs.readFileSync(__P('simcore-bundle-베리디아_남작령.json'), 'utf8'));
  const pool = (card.lorebook || []).filter((l) => l && l.comment !== '⚙simcore');
  const want = { '알라릭 여왕': '여왕' };
  const miss = PEN.filter((n) => msgrMod.personaEntry(pool, n)?.comment !== (want[n] ?? n));
  ok(`서신 상대 ${PEN.length}명이 전부 제 로어북 문항에 닿는다`, miss.length === 0,
    miss.length ? miss.map((n) => `${n}→${msgrMod.personaEntry(pool, n)?.comment}`).join(', ') : PEN.join('·'));
  ok('리아나 ≠ 릴리아나 (부분 일치 사고)', msgrMod.personaEntry(pool, '리아나')?.comment === '리아나', '');
  const mc = msgrMod.msgrConfig(S0);
  const road = engine.initState(S0); road.vars.route = '남 가도';
  ok('편지는 편지 — 매체 letter · 남쪽 가도가 막히면 전령도 못 간다', mc.medium === 'letter'
    && msgrMod.msgrOpen(mc, S0, engine.initState(S0).vars, engine.makeLookup) && !msgrMod.msgrOpen(mc, S0, road.vars, engine.makeLookup), '');
}

// ── 광휘회 (§14-3) ──
// 교단의 시선(rel_ch)이 십일조·자매·예배당으로 흐르고, 예배당은 버튼 → 완공 → 분원, 주교는 예고 → 이레 → 판단 셋,
// 열병엔 교단에 손을 벌리는 갈림길, 교단과 왕실 사이의 갈림길. 전부 한 판씩 굴려 본다.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 광휘회 ━━');
  const S0 = { ...S, rules: { ...S.rules, randomEvents: undefined } };
  const L = (st) => engine.makeLookup(S0, st.vars);
  const step = (st, ch, k) => _outputPhase(S0, engine.sendPhase(S0, st, { rng: seededRng('ch', k, 's') }).state, { skip_day: 1, ...ch }, {}, { rng: seededRng('ch', k, 'o') });
  const base = () => { const s = engine.initState(S0); s.meta.setupDone = true; Object.assign(s.vars, { gold: 2000, food: 3000, water: 3000, health: 60 }); return s; };

  // 십일조 — 지출에 붙고, 시선을 민다 (예배당·자매 없이 1할이면 하루 +0.1)
  let t = base(); t.vars.tithe = '1할';
  const inc = L(t)('income');
  ok('십일조 1할 = 그날 수입의 1할이 지출로', L(t)('tithe_amt') === Math.round(Math.max(0, inc) * 0.1)
    && L(t)('upkeep') - L({ vars: { ...t.vars, tithe: '바치지 않음' } })('upkeep') === L(t)('tithe_amt'), `수입 ${inc} → 십일조 ${L(t)('tithe_amt')}/일`);
  let r = step(engine.clone(t), { skip_day: 10 }, 1);
  ok('1할을 열흘 → 교단의 시선 +1', Math.abs(r.state.vars.rel_ch - 11) < 0.01, `10 → ${r.state.vars.rel_ch.toFixed(2)}`);

  // 예배당 — ⛪ 버튼(값·공기) → 완공 이벤트가 인프라에 적고 시선 +5
  t = base();
  const cost = L(t)('chapel_cost'), days = L(t)('chapel_days');
  const tg = engine.toggleAction(S0, t, 'act_chapel'); t = tg.state;
  const sp = engine.sendPhase(S0, t, { rng: seededRng('ch', 2, 's') });
  ok('⛪ 재건 → 재건비가 나가고 완공일이 잡힌다', sp.state.vars.gold === 2000 - cost && sp.state.vars.chapel_at === sp.state.vars.day + days,
    `재건비 ${cost} · 공기 ${days}일 · ${L(sp.state)('chapel_txt')}`);
  r = _outputPhase(S0, sp.state, { skip_day: days }, {}, { rng: seededRng('ch', 2, 'o') });
  ok('완공 → 예배당 1 · 인프라에 시스템이 적는다 · 시선 +5 · 통지', r.state.vars.chapel === 1 && r.state.vars.infra.includes('다시 세운 예배당')
    && r.firedEvents.includes('chapel_done') && r.state.vars.rel_ch >= 15, `${L(r.state)('chapel_txt')} · 시선 ${r.state.vars.rel_ch.toFixed(1)}`);
  ok('예배당만 세우고 십일조를 안 내면 식는다 (교구가 제 몫을 기다린다)', L(r.state)('ch_drift') < 0, `하루 ${L(r.state)('ch_drift')}`);
  ok('예배당이 서면 재건 버튼은 닫힌다', !engine.actionAvailability(S0, r.state, S0.actions.find((a) => a.id === 'act_chapel')).ok, '');

  // 분원 — 교단의 인정(50)이면 분원으로 올리고 자매를 보낸다. 분원은 보건 +1/일
  const b1 = engine.clone(r.state); b1.vars.rel_ch = 50; b1.vars.tithe = '1할';
  const br = step(b1, {}, 3);
  ok('인정 50 → 분원 · 인프라 교체 · 자매를 보낸다는 통지', br.state.vars.chapel === 2 && br.state.vars.infra.includes('광휘회 분원')
    && !br.state.vars.infra.includes('다시 세운 예배당') && br.firedEvents.includes('chapel_branch'), JSON.stringify(br.state.vars.infra.slice(-2)));
  const h2 = step(engine.clone(br.state), { skip_day: 5 }, 4), h1 = step(engine.clone({ ...br.state, vars: { ...br.state.vars, chapel: 1 } }), { skip_day: 5 }, 4);
  ok('분원 = 앓는 이를 들이는 방 (보건 +1/일)', h2.state.vars.health - h1.state.vars.health === 5, `닷새 차이 ${h2.state.vars.health - h1.state.vars.health}`);

  // 주교 — 예고(이레) 동안 지시문이 "무엇을 볼지"를 건넨다 → 판단은 돈 없이: 돌봄·숨김·자매·분원
  const visit = (vars, k) => {
    // day_prev도 같이 — 안 두면 첫 정산이 60일치(span 60)라 막힌 길이 그 안에 뚫린다
    let s = base(); Object.assign(s.vars, { chapel: 1, rel_ch: 40, day: 60, day_prev: 60, bishop_next: 60 }, vars);
    atDay(s, 60);
    const a = step(s, {}, k);
    const pb = engine.sendPhase(S0, engine.clone(a.state), { rng: seededRng('ch', k, 'p') }).promptBlock;
    const b = step(a.state, { skip_day: 7 }, k + 1);
    return { a, pb, b };
  };
  const v1 = visit({ stance: '중립', health: 60, corps: ['스텔라 4'] }, 10);
  ok('예고 → 이레 뒤로 잡히고 다음 방문은 150일 뒤', v1.a.firedEvents.includes('bishop_notice') && v1.a.state.vars.bishop_at === v1.a.state.vars.day + 7
    && v1.a.state.vars.bishop_next === v1.a.state.vars.day + 150, `오는 날 ${v1.a.state.vars.bishop_at} · 다음 ${v1.a.state.vars.bishop_next}`);
  ok('이레 동안 지시문이 주교가 볼 것을 건넨다', /THE BISHOP IS COMING/.test(v1.pb) && /앓는 이 잘 돌봄/.test(v1.pb), (v1.pb.match(/\[THE BISHOP[^\n]*/) || [''])[0].slice(0, 140));
  ok('돌봄 + 자매 → 흡족 (시선 +12 · 주교 호감 +6)', v1.b.firedEvents.includes('bishop_pleased') && v1.b.state.vars.bishop_at === 0
    && v1.b.state.vars.b_beatrix === 6, `${v1.b.firedEvents.filter((x) => x.startsWith('bishop')).join(',')} · 호감 ${v1.b.state.vars.b_beatrix}`);
  const v2 = visit({ stance: '카산드라', exposed: 10, health: 60 }, 20);
  ok('★ 편을 감춘 영주 → 차갑게 (숨김이 첫째 죄 — 돌봄으로도 못 덮는다)', v2.b.firedEvents.includes('bishop_cold') && v2.b.state.vars.b_beatrix === -5,
    `${L(v2.a.state)('bish_txt')}`);
  const v3 = visit({ stance: '카산드라', exposed: 70, health: 40 }, 30);
  ok('드러낸 지지는 숨김이 아니다 → 보류', v3.b.firedEvents.includes('bishop_even'), `점수 ${L(v3.a.state)('bish_score')}`);
  const v4 = visit({ stance: '중립', health: 60, gold: 99999 }, 40);
  ok('금고가 가득해도 판단은 그대로 (그녀의 인정은 살 수 없다)', L(v4.a.state)('bish_score') === L({ vars: { ...v4.a.state.vars, gold: 0 } })('bish_score'), '');
  const shut = visit({ route: '남 가도', route_days: 5 }, 50);
  ok('남쪽 가도가 막히면 주교도 못 온다', !shut.a.firedEvents.includes('bishop_notice'), '');

  // 열병 — 교단에 손을 벌리는 갈림길 (광휘회는 이 나라의 유일한 의사다)
  const plague = S.rules.randomEvents.table.find((e) => e.id === 'plague');
  let p = base(); Object.assign(p.vars, { disaster: '열병', disaster_days: 12, health: 30, rel_ch: 10 });
  p.meta.pendingChoice = { id: 'plague', turn: p.meta.turn };
  const pc = L(p)('plague_cost');
  ok('열병 갈림길 — 둘째(버틴다)는 늘 열림 · 교단이 모르면 첫째가 잠긴다', engine.pickChoice(S, p, 0).ok
    && !engine.pickChoice(S, { ...p, vars: { ...p.vars, rel_ch: 5 } }, 0).ok && engine.pickChoice(S, p, 1).ok && plague.timeout === 2, `헌금 ${pc}`);
  p.meta.pendingChoicePick = 0;
  const ps = engine.sendPhase(S, p, { rng: seededRng('ch', 60, 's') });
  ok('구호를 청하면 → 헌금 · 보건 +15 · 열병이 짧아진다 · 교단에 빚', ps.state.vars.gold === 2000 - pc && ps.state.vars.health === 45
    && ps.state.vars.disaster_days === 6 && ps.state.vars.favors.includes('광휘회에 열병 구호의 빚'), `금 ${ps.state.vars.gold} · 보건 ${ps.state.vars.health} · 남은 날 ${ps.state.vars.disaster_days}`);

  // 교단과 왕실 사이 — 편을 들면 한쪽이 오르고 한쪽이 식는다, 말을 아끼면 둘 다 조금
  const cc = S.rules.randomEvents.table.find((e) => e.id === 'church_crown');
  const pick = (k) => { const s = base(); Object.assign(s.vars, { rel_ch: 50, rel_cap: 40 }); s.meta.pendingChoice = { id: 'church_crown', turn: 0 }; s.meta.pendingChoicePick = k;
    return engine.sendPhase(S, s, { rng: seededRng('ch', 70 + k, 's') }).state.vars; };
  const [c0, c1, c2] = [0, 1, 2].map(pick);
  ok('교단 편 +8/−6 · 왕실 편 −6/+8 · 말을 아낌 −2/−2', c0.rel_ch === 58 && c0.rel_cap === 34 && c1.rel_ch === 44 && c1.rel_cap === 48
    && c2.rel_ch === 48 && c2.rel_cap === 38 && cc.timeout === 3, `${c0.rel_ch}/${c0.rel_cap} · ${c1.rel_ch}/${c1.rel_cap} · ${c2.rel_ch}/${c2.rel_cap}`);
  const w0 = L({ vars: { ...base().vars, rel_ch: 0 } })('my_weight'), w1 = L({ vars: { ...base().vars, rel_ch: 80 } })('my_weight');
  ok('교단이 뒤에 있으면 궁정의 셈에 든다 (지지의 무게)', w1 - w0 === 8, `${w0} → ${w1}`);
  // 교단이 보내는 자매는 교단의 눈으로 — 아카데미 명성 문턱과 별개
  ok('교단이 보내는 자매 — 지켜봄 전엔 신참만', /스텔라\(신참\)만/.test(L({ vars: { ...base().vars, rel_ch: 10 } })('sis_open'))
    && /라피스/.test(L({ vars: { ...base().vars, rel_ch: 50 } })('sis_open')), L({ vars: { ...base().vars, rel_ch: 30 } })('sis_open'));

  // 한 해 — 1할 · 예배당 세우고 · 자매 없이 (보통 프리셋, 이벤트 없이): 교단의 시선이 어디까지 가나. 참고용
  console.log('  · 한 해(360일) 십일조별 — 보통 프리셋, 첫날 예배당 완공, 자매 없이, 이벤트 없이');
  for (const tithe of ['바치지 않음', '1할', '2할']) {
    let s = engine.applyPreset(S0, engine.initState(S0), 'normal').state; s.meta.setupDone = true;
    Object.assign(s.vars, { tithe, chapel: 1 });
    const S1 = { ...S0, rules: { ...S0.rules, events: [] } };
    let paid = 0;
    for (let d = 0; d < 360; d++) {
      paid += engine.makeLookup(S1, s.vars)('tithe_amt');
      s = _outputPhase(S1, engine.sendPhase(S1, s, { rng: seededRng('ty', d, 's') }).state, { skip_day: 1 }, {}, { rng: seededRng('ty', d, 'o') }).state;
    }
    console.log(`    ${tithe.padEnd(6)} 시선 ${s.vars.rel_ch.toFixed(1).padStart(5)} (${engine.makeLookup(S1, s.vars)('rel_ch_txt')})  낸 십일조 ${paid}  금고 ${s.vars.gold}`);
  }
}

// ── 혼담 (§14-4) ──
// 청혼(랜덤 갈림길) → 받아들임·물림·시간을 청함 → (서른 날 뒤 답을 들으러 옴) → 혼약 → 예순 날 뒤 혼례(책임의 예물) → 혼인한 가문은 우호 밑으로 안 떨어짐.
// 왕녀의 청혼은 계승 판세와 맞물린다. 혼례 전엔 💔 파기.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 혼담 ━━');
  const { evaluate, truthy } = SC.require('expr');
  const S0 = { ...S, rules: { ...S.rules, randomEvents: { ...S.rules.randomEvents, gauge: undefined, chancePerTurn: 0 } } };   // 표는 두고(갈림길을 찾아야 한다) 굴림만 끈다
  const L = (st) => engine.makeLookup(S, st.vars);
  const base = (vars = {}) => { const s = engine.initState(S); s.meta.setupDone = true;
    Object.assign(s.vars, { gold: 1000, food: 3000, water: 3000, health: 60, fame: 40, day: 100, day_prev: 100 }, vars); atDay(s, s.vars.day); return s; };
  const ev = (id) => S.rules.randomEvents.table.find((e) => e.id === id);
  const open = (id, st) => truthy(evaluate(ev(id).when, L(st), null));
  const pick = (st, id, k, n) => { const s = engine.clone(st); s.meta.pendingChoice = { id, turn: s.meta.turn }; s.meta.pendingChoicePick = k;
    return engine.sendPhase(S, s, { rng: seededRng('mr', n, 's') }).state; };
  const step = (st, ch, k) => _outputPhase(S0, engine.sendPhase(S0, st, { rng: seededRng('mr', k, 's') }).state, { skip_day: 1, ...ch }, {}, { rng: seededRng('mr', k, 'o') });

  ok('번영해야 온다 — 명성 30 · 90일 · 그 가문이 관망(35) 이상', open('suit_morwen', base({ rel_n: 35 }))
    && !open('suit_morwen', base({ rel_n: 35, fame: 20 })) && !open('suit_morwen', base({ rel_n: 20 })) && !open('suit_morwen', base({ rel_n: 35, day: 60, day_prev: 60 })), '');
  ok('실바나는 가문의 뜻으로는 안 온다 — 제 호감으로만 [원본]', !open('suit_silvana', base({ rel_w: 90 })) && open('suit_silvana', base({ b_silvana: 30 })), '');
  ok('왕녀 — 중립이면 선두가, 지지하면 그 왕녀가, 호감이면 누구든', open('suit_cassandra', base({ rel_cap: 35, army: 60 }))
    && !open('suit_orelia', base({ rel_cap: 35, army: 60 })) && open('suit_orelia', base({ rel_cap: 35, army: 60, stance: '오렐리아' })),
    `무게 ${L(base({ rel_cap: 35, army: 60 }))('my_weight')} · 선두 ${L(base())('frontrunner')}`);
  ok('차지된 뒤엔 아무도 안 온다 · 답을 기다리는 청혼이 있어도', !open('suit_morwen', base({ rel_n: 35, spouse: '리아나' })) && !open('suit_morwen', base({ rel_n: 35, suit: '리아나' })), '');

  // 받아들임 = 혼약
  let t = pick(base({ rel_n: 40 }), 'suit_morwen', 0, 1);
  ok('받아들인다 → 혼약 · 모르웬 인식 +10 · 호감 +12 · 예순 날 뒤 혼례', t.vars.spouse === '모르웬' && t.vars.wed_at === t.vars.day + 60
    && t.vars.rel_n === 50 && t.vars.b_morwen === 12, `${L(t)('spouse_txt')}`);
  const ps = engine.sendPhase(S, engine.clone(t), { rng: seededRng('mr', 2, 'p') }).promptBlock;
  ok('차지된 남작 — 지시문이 정조역전의 뜻을 건넨다', /\[CLAIMED\]/.test(ps) && ps.includes('모르웬 백작'), (ps.match(/\[CLAIMED[^\n]*/) || [''])[0].slice(0, 90));
  const royal = pick(base({ rel_cap: 40, army: 60 }), 'suit_cassandra', 0, 3);
  ok('★ 왕녀의 청혼을 받으면 지지가 그 왕녀로 굳고 전부 드러난다', royal.vars.stance === '카산드라' && royal.vars.exposed === 100 && royal.vars.spouse === '카산드라', '');
  // 물림 = 원한
  const no = pick(base({ rel_n: 40 }), 'suit_morwen', 1, 4), noE = pick(base({ rel_cap: 40, b_eleonora: 30, army: 60 }), 'suit_eleonora', 1, 5);
  ok('정중히 물린다 → 인식 -6 · 호감 -8 (엘레오노라는 -12 — 그녀에겐 물음이 아니었다)', no.vars.rel_n === 34 && no.vars.b_morwen === -8 && noE.vars.b_eleonora === 18
    && no.vars.spouse === '없음', `${no.vars.rel_n}/${no.vars.b_morwen} · 엘레오노라 ${noE.vars.b_eleonora}`);
  // 시간을 청한다 → 서른 날 뒤 답을 들으러 온다 (조건 이벤트 갈림길)
  // 길드 사람(guild_offer)도 갈림길이라 같은 턴이면 먼저 자리를 차지한다(동시 1개) — 여기선 길드를 멀리 둔다
  let d = pick(base({ rel_e: 40, guild_ask: 9999 }), 'suit_liana', 2, 6);
  ok('시간을 청한다 → 답을 기다리는 청혼 · 서른 날', d.vars.suit === '리아나' && d.vars.suit_until === d.vars.day + 30 && d.vars.spouse === '없음', L(d)('suit_txt'));
  const back = step(engine.clone(d), { skip_day: 30 }, 7);
  ok('서른 날 뒤 → 답을 들으러 온다 (갈림길)', back.state.meta.pendingChoice?.id === 'suit_ask' && back.firedEvents.includes('suit_ask'), back.state.meta.pendingChoice?.id ?? '없음');
  const yes = pick(back.state, 'suit_ask', 0, 8), late = pick(back.state, 'suit_ask', 1, 9);
  ok('답 — 받아들이면 리아나와 혼약', yes.vars.spouse === '리아나' && yes.vars.suit === '없음' && yes.vars.rel_e === back.state.vars.rel_e + 10 && yes.vars.b_liana === 12, L(yes)('spouse_txt'));
  ok('답 — 기다리게 하고 물리면 더 아프다 (-8 · -10)', late.vars.spouse === '없음' && late.vars.suit === '없음'
    && late.vars.rel_e === back.state.vars.rel_e - 8 && late.vars.b_liana === -10, `${late.vars.rel_e} · ${late.vars.b_liana}`);
  const dRoyal = pick(pick(base({ rel_cap: 40, army: 60, stance: '오렐리아' }), 'suit_orelia', 2, 10), 'suit_ask', 0, 11);
  ok('답을 들으러 온 왕녀를 받아들여도 지지가 굳는다', dRoyal.vars.spouse === '오렐리아' && dRoyal.vars.stance === '오렐리아' && dRoyal.vars.exposed === 100, '');

  // 혼례 — 책임의 예물
  const w = base({ spouse: '발레리우스', wed_at: 101, contracts: [] });
  const wr = step(w, {}, 12);
  ok('혼례 → 책임의 예물 (발레리우스: 곡물 2000 · 곡물 거래 +8) · 명성 +8 · 혼인', wr.firedEvents.includes('wedding_valerius') && wr.state.vars.wed_at === 0
    && wr.state.vars.contracts.includes('발레리우스 가문 곡물 거래 +8') && L(wr.state)('spouse_txt').endsWith('혼인'), `${L(wr.state)('spouse_txt')} · ${JSON.stringify(wr.state.vars.contracts)}`);
  const wm = step(base({ spouse: '모르웬', wed_at: 101, army: 10, threat: 50 }), {}, 13);
  ok('모르웬의 예물은 칼 — 병사 +20 · 위협 -10', wm.state.vars.army >= 30 && wm.state.vars.threat <= 45, `상비군 ${wm.state.vars.army} · 위협 ${wm.state.vars.threat}`);
  const fl = step(base({ spouse: '모르웬', wed_at: 0, rel_n: 20 }), {}, 14), fl2 = step(base({ spouse: '카산드라', wed_at: 0, rel_cap: 10 }), {}, 15);
  ok('혼인한 가문은 우호 밑으로 안 떨어진다 (50)', fl.state.vars.rel_n === 50 && fl2.state.vars.rel_cap === 50, `${fl.state.vars.rel_n} · 왕도 ${fl2.state.vars.rel_cap}`);
  ok('혼약 중(혼례 전)엔 바닥이 없다 — 아직 차지된 게 아니다', step(base({ spouse: '모르웬', wed_at: 150, rel_n: 20 }), {}, 16).state.vars.rel_n === 20, '');

  // 💔 파기 — 혼례 전에만
  let bk = base({ spouse: '리아나', wed_at: 150, rel_e: 60, b_liana: 30 });
  const act = S.actions.find((a) => a.id === 'act_break_troth');
  ok('💔 파기는 혼례 전에만 열린다', engine.actionAvailability(S, bk, act).ok && !engine.actionAvailability(S, base({ spouse: '리아나', wed_at: 0 }), act).ok, '');
  bk = engine.toggleAction(S, bk, 'act_break_troth').state;
  const bs = engine.sendPhase(S, bk, { rng: seededRng('mr', 17, 's') }).state;
  ok('파기 → 인식 -25 · 호감 -25 · 명성 -8 · 120일은 청혼도 없다', bs.vars.spouse === '없음' && bs.vars.rel_e === 35 && bs.vars.b_liana === 5
    && bs.vars.fame === 32 && bs.vars.suit_next === bs.vars.day + 120, `${bs.vars.rel_e} · ${bs.vars.b_liana} · 명성 ${bs.vars.fame}`);
}

// ── 위협은 탐낼 거리를 따라간다 (§14-5, 2026-09-27) ──
// 유저: "아무것도 없는 마을에 도적도 몬스터도 굳이 오지 않는다 — 시설이 늘면 쳐들어오는 게 맞다".
// 옛 판: 위협이 저절로 안 움직여 희망·보통은 한 해 몬스터 0번, 리얼리티는 몬스터가 위협을 올려 한 해 만에 100에 붙었다.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 위협은 탐낼 거리를 따라간다 ━━');
  const { evaluate, truthy } = SC.require('expr');
  const S0 = { ...S, rules: { ...S.rules, randomEvents: { ...S.rules.randomEvents, gauge: undefined, chancePerTurn: 0 } } };   // 게이지를 걷고 굴림을 끈다
  const L = (st) => engine.makeLookup(S, st.vars);
  const pre = (id, vars = {}) => { let t = engine.initState(S); t.meta.setupDone = true; t = engine.applyPreset(S, t, id).state;
    Object.assign(t.vars, { route: '없음', route_days: 0 }, vars); return t; };
  const open = (id, st) => truthy(evaluate(S.rules.randomEvents.table.find((e) => e.id === id).when, L(st), null));
  const run = (st, days, k) => _outputPhase(S0, engine.sendPhase(S0, st, { rng: seededRng('lu', k, 's') }).state, { skip_day: days }, {}, { rng: seededRng('lu', k, 'o') }).state;
  const RICH = { farms: ['묵은 밭 4', '개간지 4', '개간지 4'], wells: 3, houses: ['장옥 200', '오두막 200'], infra: Array.from({ length: 10 }, (_, i) => `시설 ${i + 1}`),
    contracts: ['헤세 상단 곡물 30'], sites: ['채석장 20'], guild: 2, chapel: 1, food: 6000, gold: 3000 };

  const [h, n, r] = ['hope', 'normal', 'reality'].map((id) => L(pre(id))('lure'));
  ok('개막 — 세워 둔 만큼 눈에 띈다 (희망 > 보통 > 리얼리티, 리얼리티는 털 것이 없다)', h > n && n > r && L(pre('reality'))('lure_txt') === '털 것이 없다', `${h} · ${n} · ${r}`);
  const steps = [{}, { farms: ['묵은 밭 4', '개간지 2', '개간지 2'], wells: 2 }, { houses: ['장옥 120', '오두막 80'], infra: ['무너진 병영', '잡초 연병장', '폐허 대장간', '마을 우물', '목책', '곡물 창고'] }, RICH];
  let acc = {}; const ladder = steps.map((v) => { acc = { ...acc, ...v }; return L(pre('normal', acc))('lure'); });
  ok('밭·우물 → 거처·인프라 → 번영: 세울수록 탐낼 거리가 는다', ladder.every((x, i) => i === 0 || x > ladder[i - 1]) && ladder[3] === 100, ladder.join(' → '));
  const g = ['hope', 'normal', 'reality'].map((id) => L(pre(id, RICH))('threat_goal'));
  ok('같은 번영이어도 시련이 셀수록 더 끈다 (×0.55 · ×0.73 · ×1.0)', g[0] < g[1] && g[1] < g[2] && g[2] === 100, g.join(' · '));

  const t1 = run(pre('normal'), 10, 1);
  ok('하루 0.5씩 따라간다 — 보통 개막 34는 열흘에 29 (목표 20)', Math.abs(t1.vars.threat - 29) < 0.01, `${t1.vars.threat} (목표 ${L(pre('normal'))('threat_goal')})`);
  let rt = pre('reality', { threat: 100 }); for (let i = 0; i < 6; i++) rt = run(rt, 10, 10 + i);
  ok('리얼리티의 100도 풀린다 — 털 것이 없으면 예순 날에 30 내려간다 (옛 판은 한 번 붙으면 영영)', Math.abs(rt.vars.threat - 70) < 0.01, `${rt.vars.threat}`);
  let bt = pre('normal', { ...RICH, threat: 22 });
  const shut = ['nest_near', 'goblin_raid'].filter((id) => !open(id, bt));
  for (let i = 0; i < 10; i++) bt = run({ ...bt, vars: { ...bt.vars, ...RICH } }, 10, 20 + i);
  ok('번영한 보통 — 백 날이면 위협이 올라 둥지·고블린 문이 열린다', shut.length === 2 && open('nest_near', bt) && open('goblin_raid', bt),
    `위협 22 → ${bt.vars.threat.toFixed(1)} (${L(bt)('sec_out_txt')})`);
  const bounty = pre('normal', { ...RICH, threat: 73 }); bounty.vars.threat -= 9;
  const back = run(bounty, 4, 40);
  ok('현상금이 깎은 것은 잠깐이다 — 목표가 위면 하루 0.5씩 되돌아온다', Math.abs(back.vars.threat - 66) < 0.01, `73 → 현상금 64 → 나흘 뒤 ${back.vars.threat}`);

  // 도적 — 굶는 자도 빈 마을은 안 턴다
  const lean = { bandits: 45, army: 0, pop: 70, labor_policy: '생존 우선' };
  const empty = pre('reality', lean), built = pre('reality', { ...lean, farms: ['개간지 3', '개간지 3'], wells: 2 });
  ok('도적 습격 — 리얼리티 개막(털 것 9)은 안 오고, 밭 여섯·우물 둘이면 온다', !open('bandit_raid', empty) && open('bandit_raid', built),
    `털 것 ${L(empty)('lure')} → ${L(built)('lure')} (문턱 15)`);
  const road0 = pre('normal', { bandits: 40, deals: 0, gold: 0, contracts: [], army: 0, food: 0, houses: ['움막 20'], farms: [], wells: 0, pop: 60 });
  const road1 = pre('normal', { bandits: 40, gold: 0, contracts: [], army: 0, pop: 60 });
  ok('가도 점거 — 무리가 커도 짐이 오갈 만한 땅이어야 앉는다', !open('road_bandit', road0) && open('road_bandit', road1),
    `털 것 ${L(road0)('lure')} → ${L(road1)('lure')} (문턱 26)`);
  const gd = S.rules.events.find((e) => e.id === 'guild_offer').when;
  ok('길드는 현상금 일감(위협 + 도적)을 보고 온다', /threat \+ bandits >= 25/.test(gd), '');

  // 한 해에 무엇이 쳐들어오나 — 곳간은 8일치 아래로 안 떨어지게 채운다(굶어 무너진 판은 이 질문의 답이 아니다)
  const MON = new Set(['raid', 'goblin_raid', 'harpy', 'orc_scout', 'nest_near', 'horde', 'road_wood']);
  const BAN = new Set(['road_bandit', 'bandit_raid']);
  const year = (id, vars, tag) => {
    let mon = 0, ban = 0, end = 0; const SEEDS = 6;
    for (let s = 0; s < SEEDS; s++) {
      let t = pre(id, vars);
      for (let d = 0; d < 360; d++) {
        t.vars.food = Math.max(t.vars.food, t.vars.pop * 8); t.vars.water = Math.max(t.vars.water, t.vars.pop * 8);
        if (vars.houses) Object.assign(t.vars, { houses: vars.houses, farms: vars.farms, infra: vars.infra });   // 번영은 유지된다고 둔다
        const o = engine.outputPhase(S, engine.sendPhase(S, t, { rng: seededRng(`yr-${id}-${tag}-${s}`, d, 's') }).state, {}, {},
          { rng: seededRng(`yr-${id}-${tag}-${s}`, d, 'o') });
        t = o.state; mon += o.firedEvents.filter((e) => MON.has(e)).length; ban += o.firedEvents.filter((e) => BAN.has(e)).length;
      }
      end += t.vars.threat;
    }
    return { mon: mon / SEEDS, ban: ban / SEEDS, end: end / SEEDS };
  };
  console.log('  한 해(하루 한 턴) · 곳간 채움     몬스터   도적   위협 끝값');
  for (const id of ['hope', 'normal', 'reality']) for (const [tag, v] of [['개막 그대로', {}], ['번영', RICH]]) {
    const y = year(id, v, tag);
    console.log(`  ${(S.setup.presets.find((p) => p.id === id).label.split(' — ')[0] + ' ' + tag).padEnd(20)} ${y.mon.toFixed(1).padStart(6)}  ${y.ban.toFixed(1).padStart(5)}  ${y.end.toFixed(0).padStart(6)}`);
  }
}

// ── 하늘이 하는 일 — 이름값 (§14-6, 2026-09-27) ──
// 옛 판: 우박·늦서리 밭 피해가 하루 1씩 아물어 사흘~엿새면 원상(90일 수확의 1%), 가뭄은 물·소출을 직접 안 건드렸다(사기만).
// 이제 밭 피해는 가진 밭의 몫 · 아무는 날까지, 가뭄은 밭 ×0.6 · 강물 ×0.5 · 우물 ×0.8, 들불은 타는 동안 ×0.8 + 탄 자리.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 하늘이 하는 일 — 이름값 ━━');
  const S0 = { ...S, rules: { ...S.rules, randomEvents: { ...S.rules.randomEvents, gauge: undefined, chancePerTurn: 0 } } };   // 게이지를 걷고 굴림을 끈다
  const only = (id) => { const ev = S.rules.randomEvents.table.find((e) => e.id === id);
    return { ...S, rules: { ...S.rules, randomEvents: { chancePerTurn: 1, table: [{ ...ev, when: undefined, cooldown: undefined }] } } }; };
  const L = (st) => engine.makeLookup(S, st.vars);
  const at = (d, vars = {}) => { let t = engine.initState(S); t.meta.setupDone = true; t = engine.applyPreset(S, t, 'normal').state;
    Object.assign(t.vars, { route: '없음', route_days: 0, weather: '☀️맑음', food: 8000, water: 8000, gold: 2000, health: 60, morale: 50 }, vars);
    atDay(t, d); t.vars.day_prev = d; return t; };
  const turn = (Sx, st, k, days = 1) => _outputPhase(Sx, engine.sendPhase(Sx, st, { rng: seededRng('sky', k, 's') }).state, { skip_day: days }, {}, { rng: seededRng('sky', k, 'o') });
  const F12 = { farms: ['묵은 밭 4', '개간지 4', '개간지 4'], houses: ['장옥 200'] };

  // 밭 피해 — 가진 밭의 몫, 아무는 날까지
  const hits = (id, vars) => Array.from({ length: 12 }, (_, k) => { const o = turn(only(id), at(90, vars), 100 + k, 0).state;
    return { b: o.vars.blight, left: o.vars.blight_until - o.vars.day }; });
  const h5 = hits('hail', {}), h12 = hits('hail', F12);
  const rng = (xs, f) => `${Math.min(...xs.map(f))}~${Math.max(...xs.map(f))}`;
  ok('우박 — 가진 밭의 40~60% (밭 5 → 2~3 · 밭 12 → 5~7)', h5.every((x) => x.b >= 2 && x.b <= 3) && h12.every((x) => x.b >= 5 && x.b <= 7),
    `밭 5: ${rng(h5, (x) => x.b)} · 밭 12: ${rng(h12, (x) => x.b)}`);
  ok('우박 — 40~60일 간다 (여름 소출과 가을걷이 앞머리)', h12.every((x) => x.left >= 40 && x.left <= 60), `${rng(h12, (x) => x.left)}일`);
  const f12 = hits('frost', F12);
  ok('늦서리 — 20~40% · 25~35일 (다시 뿌려 올라올 때까지)', f12.every((x) => x.b >= 2 && x.b <= 5 && x.left >= 25 && x.left <= 35),
    `${rng(f12, (x) => x.b)} · ${rng(f12, (x) => x.left)}일`);
  let hs = turn(only('hail'), at(90, F12), 120, 0).state; const b0 = hs.vars.blight, until = hs.vars.blight_until;
  hs = turn(S0, hs, 121, 30).state; const mid = hs.vars.blight;
  hs = turn(S0, hs, 122, until - hs.vars.day).state;
  ok('서른 날 뒤에도 그대로, 아무는 날에 한꺼번에 0 (옛 판: 하루 1씩 — 엿새면 원상)', mid === b0 && hs.vars.blight === 0, `${b0} → 30일 ${mid} → ${until}일째 ${hs.vars.blight}`);
  const shown = L(turn(only('hail'), at(90, F12), 123, 0).state)('farm_txt');
  ok('경작지 줄에 "며칠 뒤 아묾"이 보인다', /밭이 상했다\(-\d, \d+일 뒤 아묾\)/.test(shown), shown);

  // 가뭄 — 밭 ×0.6 · 강물 ×0.5 · 우물 ×0.8
  const dry = (vars) => { const a = at(120, vars), b = at(120, { ...vars, disaster: '가뭄', disaster_days: 20 });
    return { h: [L(a)('harvest'), L(b)('harvest')], w: [L(a)('draw_water'), L(b)('draw_water')], txt: L(b)('farm_txt') }; };
  const d0 = dry({ wells: 0 }), d2 = dry({ wells: 2 });
  ok('가뭄 → 수확 ×0.6', Math.abs(d0.h[1] / d0.h[0] - 0.6) < 0.02, `${d0.h[0]} → ${d0.h[1]} · ${d0.txt}`);
  ok('가뭄 → 강에서 길어 오는 물이 반 — 우물이 없으면 취수 반토막', Math.abs(d0.w[1] / d0.w[0] - 0.5) < 0.02, `우물 0: ${d0.w[0]} → ${d0.w[1]}`);
  ok('우물이 곧 가뭄 보험 — 우물 둘이면 덜 준다', d2.w[1] / d2.w[0] > d0.w[1] / d0.w[0] + 0.1, `우물 2: ${d2.w[0]} → ${d2.w[1]} (${Math.round(d2.w[1] * 100 / d2.w[0])}%)`);
  const fire = turn(only('wildfire'), at(120, F12), 130, 0).state;
  ok('들불 → 타는 동안 수확 ×0.8 · 탄 자리는 밭 피해로 스무 날', L(fire)('dis_farm') === 0.8 && fire.vars.blight >= 1 && fire.vars.blight_until - fire.vars.day === 20,
    `${L(fire)('farm_txt')}`);

  // 한 번이 가져가는 것 — 사건 없는 판과 90일을 나란히 굴린 차이 (곳간·물은 넉넉히, 날씨 맑음, 하루 한 턴)
  const loss = (id, d, vars) => {
    let hc = 0, he = 0, df = 0, dw = 0, eaten = 0; const SEEDS = 4;   // 피해 폭·기간이 굴림이라 네 판 평균
    for (let s = 0; s < SEEDS; s++) {
      let c = at(d, vars), e = at(d, vars);
      for (let i = 0; i < 90; i++) {
        hc += L(c)('harvest'); he += L(e)('harvest');
        c = turn(S0, c, 1000 * s + 200 + i).state; e = turn(i === 0 ? only(id) : S0, e, 1000 * s + 200 + i).state;
      }
      eaten += L(c)('eaten'); df += c.vars.food - e.vars.food; dw += c.vars.water - e.vars.water;
    }
    return `수확 -${String(Math.round((hc - he) * 100 / hc)).padStart(2)}% (${String(Math.round(df / eaten)).padStart(2)}일치) · 식수 ${(dw / eaten).toFixed(1)}일치`;
  };
  console.log('  한 번이 가져가는 것 (90일, 사건 없는 판과의 차이 · 네 판 평균 — 일치 = 하루 소비 기준)');
  for (const [id, d, lab] of [['hail', 90, '우박 6월'], ['frost', 20, '늦서리 3월'], ['drought', 120, '가뭄 7월'], ['wildfire', 120, '들불 7월'], ['storm', 190, '큰바람 9월']]) {
    console.log(`  ${lab.padEnd(8)} 보통 개막: ${loss(id, d, {})}   밭 12: ${loss(id, d, F12)}`);
  }
}

// ── 사건 게이지와 징조 (§14-7, 플러그인 v1.14.0~1) ──
// 게이지가 80을 넘으면 다음 사건이 미리 정해지고 그 사건의 징조가 메인에 깔린다. 여기서 재는 것: 징조가 빠짐없이 달렸나,
// 한 해를 굴리면 사건의 몇 할이 징조를 먼저 보이고 오나, 며칠 앞서 보이나 — 하루 한 턴·세 턴·닷새 턴.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  console.log('\n━━ 사건 게이지와 징조 ━━');
  const T = S.rules.randomEvents.table;
  const SUDDEN = ['honey_find', 'old_cask', 'cat_hero', 'thanks_letter'];   // 작은 기쁨은 갑자기 온다
  const bare = T.filter((e) => !(typeof e.omen === 'string' && e.omen.trim())).map((e) => e.id);
  ok(`징조 — ${T.length - bare.length}/${T.length}개 사건 (작은 순풍 넷만 갑자기)`, JSON.stringify(bare.sort()) === JSON.stringify([...SUDDEN].sort()), bare.join(','));
  ok('징조 글은 짧고 이름을 안 댄다 (90자 이내 · 대괄호 없음)', T.every((e) => !e.omen || (e.omen.length <= 90 && !/[[\]]/.test(e.omen))),
    T.filter((e) => e.omen && (e.omen.length > 90 || /[[\]]/.test(e.omen))).map((e) => e.id).join(','));
  ok('선 80 · 하루 속도는 시련·위협·불안이 민다', engine.gaugeConfig(S).omenAt === 80 && /hardship/.test(S.rules.randomEvents.gauge.perDay) && /threat/.test(S.rules.randomEvents.gauge.perDay), '');
  const pre = (id) => { let t = engine.initState(S); t.meta.setupDone = true; return engine.applyPreset(S, t, id).state; };
  const lead = (pid, skipOf, turns) => {
    let fired = 0, warned = 0, leadDays = 0; const SEEDS = 4;
    for (let s = 0; s < SEEDS; s++) {
      let t = pre(pid); Object.assign(t.vars, { route: '없음', route_days: 0 }); let since = null;
      for (let i = 0; i < turns; i++) {
        t.vars.food = Math.max(t.vars.food, t.vars.pop * 8); t.vars.water = Math.max(t.vars.water, t.vars.pop * 8);
        const sp = engine.sendPhase(S, t, { rng: seededRng(`om-${pid}-${s}`, i, 's') });
        if (sp.promptBlock.includes('[징조') && since == null) since = t.vars.day;
        const o = _outputPhase(S, sp.state, { skip_day: skipOf(i) }, {}, { rng: seededRng(`om-${pid}-${s}`, i, 'o') });
        t = o.state;
        const ev = o.firedEvents.find((x) => T.some((e) => e.id === x));
        if (ev) {
          fired++;
          if (since != null) { warned++; leadDays += t.vars.day - since; }
          since = null;
        }
      }
    }
    return `${String(Math.round(warned * 100 / Math.max(1, fired))).padStart(3)}% 징조 먼저 · 평균 ${(leadDays / Math.max(1, warned)).toFixed(1)}일 앞`;
  };
  console.log('  한 해(보통) — 사건 중 징조가 먼저 보인 몫 · 앞선 날');
  for (const [lab, f, n] of [['하루 한 턴', () => 1, 360], ['하루 세 턴', (i) => (i % 3 === 2 ? 1 : 0), 1080], ['닷새에 한 턴', () => 5, 72]]) {
    console.log(`  ${lab.padEnd(8)} ${lead('normal', f, n)}`);
  }
}

// ── 에셋 팩 — 카드 실측 대조 (2026-09-27) ──
// main 모드는 런타임 실존 대조가 없다(메인이 태그를 직접 쓴다). 그래서 **팩이 보여 주는 조합이 카드에 실제로 있나**를
// 여기서 잰다. 이름 목록은 카드(jpeg 653MB)에서 떠 둔 카드-에셋-이름.json — 카드 에셋을 고치면 다시 뜬다.
{
  const ok = (n, c, got) => console.log(`  ${c ? '✓' : '❗'} ${n} → ${got}`);
  const warn = (n, got) => console.log(`  ⚠ ${n} → ${got}`);
  console.log('\n━━ 에셋 팩 — 카드 실측 대조 ━━');
  const assetsMod = SC.require('assets');
  const strip = (s) => String(s).replace(/\.(png|jpe?g|gif|webp|avif|bmp)$/i, '');
  const CARD = JSON.parse(fs.readFileSync(__P('카드-에셋-이름.json'), 'utf8'));
  const have = new Set(CARD.names.map(strip));
  const reach = new Set();
  const combos = (p) => p.slots.reduce((acc, s) => acc.flatMap((a) => s.values.map((v) => (a ? a + (p.sep ?? '_') : '') + v)), ['']);
  for (const p of S.assets.packs) {
    const all = combos(p); const miss = all.filter((n) => !have.has(n)); all.forEach((n) => reach.add(n));
    (miss.length ? warn : (n, g) => ok(n, true, g))(`팩 ${p.id.padEnd(7)} ${all.length}조합 중 카드에 ${all.length - miss.length}`,
      miss.length ? `없음 ${miss.length}: ${miss.join(', ')}` : '전부 있음');
  }
  // 원본 지침의 26명이 어느 팩에든 다 있나 (감정 팩 묶음 + 성인 팩)
  const ROSTER = ['Alaric', 'Cassia', 'Cassandra', 'Algeria', 'Adere', 'Beatrix', 'Meryl', 'Livia', 'Lirica', 'Lulu', 'Lara', 'Yustina',
    'Valerius', 'Stella', 'Silvana', 'Serie', 'Philia', 'Orelia', 'Morwen', 'Liliana', 'Liana', 'Lapis', 'Fiora', 'Eleonora', 'Celestia', 'Clarice'];
  const emoWho = S.assets.packs.filter((p) => p.id !== 'nsfw').flatMap((p) => p.slots[0].values);
  ok('원본 26명 — 감정 팩에 한 번씩', ROSTER.every((w) => emoWho.filter((x) => x === w).length === 1) && emoWho.length === 26, `${emoWho.length}명`);
  ok('원본 26명 — 성인 팩에 전원', ROSTER.every((w) => S.assets.packs.find((p) => p.id === 'nsfw').slots[0].values.includes(w)), '');
  // 어느 팩으로도 닿지 않는 카드 에셋 = 이름이 틀렸거나 지침 밖 (아이콘 등 제외)
  const orphan = [...have].filter((n) => !reach.has(n) && !/^(iconx|main)$/.test(n));
  (orphan.length ? warn : (n, g) => ok(n, true, g))('어느 팩으로도 안 닿는 카드 에셋', orphan.length ? orphan.join(', ') + ' — 이름을 고치면 닿는다' : '없음');
  // 주입문 — 수위를 끄면 성인 팩이 통째로 빠진다
  const inj = (on) => { const t = engine.initState(S); t.vars.nsfw_on = on; return assetsMod.mainInjectionText(S, engine.makeLookup(S, t.vars)); };
  const on = inj(true), off = inj(false);
  ok('주입문 — 수위 켬: 팩 다섯 · 성인 형식 실림', (on.match(/- pack "/g) || []).length === 5 && on.includes('<🏰💕|{name}>'), `${on.length}자`);
  ok('주입문 — 수위 끔: 성인 팩이 프롬프트에서 빠짐', (off.match(/- pack "/g) || []).length === 4 && !off.includes('🏰💕'), `${off.length}자`);
  ok('메이드 팩에 casual이 안 보인다', !/pack "maid"[^]*?state: [^\n]*casual/.test(on.split('- pack "clarice"')[0]), '');
}

const d = diagnose(S, { turns: 60, runs: 6 });
console.log('\n━━ 진단 ━━');
const sev = { high: '🔴', mid: '🟡', low: '🔵' };
for (const f of d.findings) console.log(` ${sev[f.sev]} [${f.tag}] ${f.text.slice(0, 110)}`);

// ── 프리셋 ──
// 라벨에 '절망'이라고 써 놓고 실제로는 더 오래 사는 판이 흔하다. 이름이 아니라 숫자로 줄을 세운다.
{
  const { evaluate, truthy } = SC.require('expr');
  const PRESETS = ['(기본)', ...S.setup.presets.map((p) => p.id)];
  const stOf = (id) => {
    let t = engine.initState(S); t.meta.setupDone = true;
    if (id !== '(기본)') t = engine.applyPreset(S, t, id).state;
    return t;
  };
  const nameOf = (id) => id === '(기본)' ? '(기본)' : S.setup.presets.find((p) => p.id === id).label;

  console.log('\n━━ 프리셋 — 첫날 ━━');
  for (const id of PRESETS) {
    const t = stOf(id); const L = engine.makeLookup(S, t.vars);
    console.log(`  ${nameOf(id).padEnd(20)} 주민 ${String(t.vars.pop).padStart(3)}/${String(L('cap')).padStart(3)}`
      + `  식량 ${String(t.vars.food).padStart(4)}(${String(L('surplus')).padStart(4)}/일, ${L('food_days')}일치)`
      + `  식수 ${String(t.vars.water).padStart(4)}(${String(L('water_bal')).padStart(4)}/일)`
      + `  적성 ${String(L('arable')).padStart(2)}  위협 ${String(t.vars.threat).padStart(2)}`
      + `  ${L('diff_txt')}`);
  }

  // 방치하면 며칠 만에 곳간이 비는가. AI도 유저도 손을 안 대는 최악의 가정이다.
  // ⚠ 400일을 돌린다. 200일은 3월에서 9월까지라 **겨울을 한 번도 안 겪는다** —
  //   이 판에서 계절 계수는 가을 1.35 / 겨울 0.4로 세 배 넘게 벌어지므로, 200일 표는 늘 실제보다 후하게 나온다.
  console.log('\n━━ 프리셋 — 손 놓고 두면 (겨울을 넘겨 400일) ━━');
  for (const id of PRESETS) {
    let t = stOf(id); const pop0 = t.vars.pop; let empty = null, half = null;
    for (let i = 1; i <= 400; i++) {
      t = engine.outputPhase(S, engine.sendPhase(S, t, { rng: seededRng('p', i, 's') }).state,
        {}, {}, { rng: seededRng('p', i, 'o') }).state;
      if (empty === null && t.vars.food <= 0) empty = i;
      if (half === null && t.vars.pop <= pop0 / 2) half = i;
    }
    const L = engine.makeLookup(S, t.vars);
    console.log(`  ${nameOf(id).padEnd(20)} 곳간이 비는 날 ${(empty === null ? '400일+' : empty + '일').padStart(6)}`
      + ` · 사람이 절반 되는 날 ${(half === null ? '400일+' : half + '일').padStart(6)}`
      + ` · 400일 뒤 주민 ${String(t.vars.pop).padStart(3)} [${L('phase')}]`);
  }

  // ⚠ 위 표만 보면 하드는 그냥 고장 난 판이다. 방치하면 반드시 무너지니까.
  //   문제는 "무너지느냐"가 아니라 **손을 쓰면 빠져나올 수 있느냐**다. 그게 없으면 어려운 게 아니라 못 하는 것이다.
  //   그래서 서사가 실제로 할 법한 일만 넣고 다시 굴린다 —
  //   열흘에 한 번 먹을 자리를 하나 만들고(강 어장·숲 채집터), 모자라면 긁어모은다.
  //   보조 모델 상한 안에서만 움직인다(food maxGain 400).
  //
  // ⚠⚠ 곳간을 0으로 떨어뜨리느냐가 이 판의 전부다. 보건은 곳간이 남아 있는 동안 하루 +1,
  //   비는 순간 하루 -7이다. 그리고 손익분기는 밭이 아니라 보건이 정한다(적성 12여도 보건 0이면 적자).
  //   그래서 "바닥나면 그때 구한다"와 "며칠치를 늘 남겨 둔다"는 같은 노력이 아니라 다른 판이다.
  // ⚠⚠⚠ 그리고 진짜 목줄은 식량이 아니라 **식수**다. 우물이 0이면 취수가 인구의 0.9배뿐이라
  //   무슨 짓을 해도 하루 -10%씩 마른다. 그러면 보건 -7이 영구히 걸리고, 밭을 적성 12까지 채워도 못 이긴다.
  //   우물 하나(수로 하나)를 파는 순간 취수가 인구를 넘어선다 — 하드의 첫 두 수는 '먹을 자리'와 '물자리'다.
  //   식량만 대 주는 판(우물 없이)을 같이 굴려서 그게 진짜 목줄인지 확인한다.
  console.log('\n━━ 프리셋 — 손을 쓰면 (열흘에 밭 하나 + 식량 조달, 360일) ━━');
  for (const [tag, cushion, dig] of [['식량만, 우물은 안 팜 ', 12, false], ['식량 + 우물을 판다', 12, true]]) {
    for (const id of PRESETS) {
      let t = stOf(id); let made = 0, starved = 0, dry = 0, got = 0;
      for (let i = 1; i <= 360; i++) {
        const sp = engine.sendPhase(S, t, { rng: seededRng('q', i, 's') });
        const L = engine.makeLookup(S, sp.state.vars);
        const ch = {};
        if (i % 10 === 0 && sp.state.vars.farms.length < 8) ch.farms = { add: [`개간지 ${++made} 2`] };
        if (L('food_days') <= cushion) {
          ch.food = Math.min(400, Math.max(60, Math.round(0 - L('surplus')) * 10));
          got += ch.food;
        }
        // 우물·수로는 하루에 하나씩만 (updater 상한 maxDelta 1). 물이 모자랄 때만 판다.
        if (dig && L('water_days') <= 20 && sp.state.vars.wells < 2) ch.wells = 1;
        t = engine.outputPhase(S, sp.state, ch, {}, { rng: seededRng('q', i, 'o') }).state;
        if (t.vars.food <= 0) starved++;
        if (t.vars.water <= 0) dry++;
      }
      const L = engine.makeLookup(S, t.vars);
      console.log(`  [${tag}] ${nameOf(id).padEnd(20)} 주민 ${String(t.vars.pop).padStart(3)}`
        + `  적성 ${String(L('arable')).padStart(2)}  수지 ${String(L('surplus')).padStart(5)}/일`
        + `  보건 ${L('health_txt').padEnd(4)} [${L('phase')}]`
        + `  굶은 날 ${String(starved).padStart(3)}  목마른 날 ${String(dry).padStart(3)}  조달 ${got}`);
    }
  }

  // 나쁜 일의 문턱이 실제로 갈리는가 — 첫날 판정만 보면 시드 운이 안 섞인다.
  const BAD = new Set(['road_ice', 'road_snow', 'road_bandit', 'road_wood', 'road_flood', 'raid', 'plague',
    'drought', 'storm', 'hail', 'frost', 'wildfire', 'coldsnap', 'foul_water', 'murrain',
    'goblin_raid', 'harpy', 'orc_scout', 'nest_near', 'leak', 'horde', 'granary_rot', 'deserters',
    'trouble_market', 'trouble_folk', 'trouble_barracks']);
  const GOOD = new Set(['bumper', 'wanderer', 'pilgrims', 'windfall', 'sister_visit', 'settlers', 'patron',
    'first_baby', 'honey_find', 'old_cask', 'cat_hero', 'thanks_letter']);
  const kind = (id) => BAD.has(id) ? '나쁨' : GOOD.has(id) ? '좋음' : '중립';

  // 한 해를 열흘 간격으로 훑어 사건 후보를 센다. 계절 조건이 섞이므로 시드 운은 안 들어간다.
  // ⚠ '첫날'만 재면 하드는 좋은 일이 0%로 나오고, 그건 "하드엔 행운이 없다"는 오독을 만든다.
  //   좋은 일의 문턱은 명성·밭·왕도 관계라서 **일어서면 열린다.** 그러니 두 시점을 같이 잰다.
  const composition = (label, t0) => {
    const tally = { 나쁨: 0, 좋음: 0, 중립: 0 };
    const names = new Set();
    for (let d = 0; d < 360; d += 10) {
      const t = engine.clone(t0);
      atDay(t, d); t.vars.route = '없음'; t.vars.route_days = 0; t.vars.disaster = ''; t.vars.disaster_days = 0;
      const L = engine.makeLookup(S, t.vars);
      for (const ev of S.rules.randomEvents.table) {
        if (ev.when && !truthy(evaluate(ev.when, L, null))) continue;
        tally[kind(ev.id)] += ev.weight ?? 1;
        names.add(ev.id);
      }
    }
    const tot = tally.나쁨 + tally.좋음 + tally.중립 || 1;
    const pc = (n) => String(Math.round(n * 100 / tot)).padStart(2) + '%';
    console.log(`  ${label.padEnd(28)} 나쁨 ${pc(tally.나쁨)} · 좋음 ${pc(tally.좋음)} · 중립 ${pc(tally.중립)}`
      + `   (사건 ${String(names.size).padStart(2)}/${S.rules.randomEvents.table.length}종이 후보)`);
  };
  console.log('\n━━ 프리셋 — 한 해에 무엇이 굴러올 수 있나 (길·재해는 열린 것으로 두고) ━━');
  for (const id of PRESETS) composition(nameOf(id) + ' · 첫날', stOf(id));
  // 일어선 뒤: 위 '식량 + 우물' 판이 도달한 곳 — 밭 여덟, 우물 둘, 명성이 붙고 사람이 돌아온 상태.
  for (const id of PRESETS) {
    const t = stOf(id);
    t.vars.wells = 2; t.vars.fame = 40; t.vars.health = 80; t.vars.morale = 70; t.vars.rel_cap = 30;
    t.vars.farms = ['묵은 밭 4', '개간지 2', '개간지 2', '개간지 2'];
    t.vars.houses = ['장옥 120', '오두막 40'];
    composition(nameOf(id) + ' · 일어선 뒤', t);
  }
}

fs.writeFileSync(__P('영지-변수상태창-신안.json'), JSON.stringify(S, null, 2));
console.log('\n저장: ' + __P('영지-변수상태창-신안.json') + '  (변수 ' + S.vars.length + ' · 파생 ' + S.derived.length + ')');
