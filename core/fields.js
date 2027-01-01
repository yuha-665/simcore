// 🧱 칸 표 (v1.52.0) — 설정의 칸을 한 자리에 적는다. 설계: docs/design-기초공사.md §4
//
// 칸마다 검사기의 모르는 칸 경고, AI 규격서, 편집기 입력칸, 변수와 효과의 사용처가 같이 정해진다.
// 엔진에 칸을 새로 넣으면 여기 한 줄을 적는다 — 잊으면 테스트/test-fields.js가 잡는다(엔진이 읽는 칸을 받아 적어 대조한다).
// 변수 · 이벤트 · 액션 · 판정 같은 옛 절은 validate.js의 KNOWN_KEYS가 맡는다.
// 순수 모듈 — 아무것도 require하지 않는다.
//
// 칸 = { k 이름, kind 형, label 화면 이름, help 설명, ex 예, need 꼭 필요, def 안 적었을 때, of 딸린 절 · 고를 것, only 'apps' = 태블릿에서만, short = 탭 하나짜리 줄임꼴, inner = 제작자가 적는 칸이 아님, edit = 편집기에만 보이는 이름 }
// kind
//   text 그대로 나가는 글 · tpl {변수}를 채우는 글 · area 긴 지침 · html · css · icon 이모지
//   num · bool · expr 조건식 · calc 숫자가 나오는 식(숫자도 됨) · pick 고르기(of: [[값, 이름]])
//   var 변수 하나(of: 받는 형) · action 액션 id · tab 앱(탭) id · room 방 id · asset 에셋 이름 · weekday 요일
//   names 글 배열 · tpls {변수} 글 배열 · vars 변수 id 배열 · actions 액션 id 배열 · weekdays 요일 배열 · range [최소, 최대] · nums 숫자 배열
//   obj 딸린 절 하나 · rows 딸린 절의 줄들 · map 이름 → 딸린 절 · dict 이름 → 글 · dictNames 이름 → 글 배열
//   members 사람들(이름 또는 { name, when }) · words 이름 → 낱말(또는 [{ word, when }]) · effects 효과 [{ set, expr }]

//   json 복합 형식(shape 설명) · single 한 객체도 허용 · shorthand 글로 줄여 쓸 때의 칸
//   ref 참조 형식 · writer 바꾸는 기능 · checkpoints 저장/되감기도 되는 효과 목록
//   requiresChange 목표 달성에 먼저 필요한 값 · locals 템플릿 안에서만 쓰는 이름
const apps = { only: 'apps' };
const PANELS = [['schedule', '주간 일정'], ['map', '지도'], ['messenger', '톡방'], ['stream', '라이브 방송'], ['achievements', '업적'], ['calendar', '달력'], ['bonds', '관계'], ['letters', '받은 편지'], ['gazette', '주간 신문'], ['arcade', '놀이판']];
const GRADES = [['bronze', '동'], ['silver', '은'], ['gold', '금'], ['top', '최고 등급']];

// 오래된 절은 이미 전용 편집기가 있다. tab은 그 편집기에서 표의 칸을 펼칠 곳.
// 편집용 줄임꼴과 입력 형식이 여럿인 칸은 표를 읽는 것만으로 바뀌면 안 된다.
const field = (k, label, kind = 'text', more = {}) => ({ k, label, kind, ...more });
const variable = (k, label, of, writer) => field(k, label, 'var', { of, writer });
const child = (k, label, of, kind = 'rows', extra) => field(k, label, kind, { of, ...extra });
const effects = (k, label, writer, checkpoints = true) => field(k, label, 'effects', { writer, checkpoints });
const section = (title, f, tab, shape) => ({ title, f, tab, shape });
const name = field('label', '이름'), icon = field('icon', '아이콘', 'icon'), id = field('id', '내부 ID');
const css = field('css', '스타일', 'css'), guide = field('guide', 'AI 지침', 'area'), when = field('when', '조건', 'expr');
const note = field('note', '메모', 'area'), desc = field('desc', '설명', 'area');
const mainInject = field('mainInject', '본문에 전달', 'bool', { def: true });
const amounts = ['int', 'float'], list = ['list'];
const quote = field('bands', '등급별 범위', 'json', { shape: '{등급:[최소,최대]}' });
const shopFields = [
  name, icon, when, variable('currency', '지갑', amounts, '상점'), variable('buyTo', '구매 목록', list, '상점'),
  variable('sellFrom', '매입 목록', list, '상점'), field('categories', '분류', 'names'), field('grades', '등급', 'names'), quote,
  field('sellRate', '매입 비율', 'num'), field('maxStock', '재고 상한', 'num'), field('perCat', '분류별 입고', 'range'),
  field('priceMul', '시세 배율', 'json', { shape: '수·식·분류별 표', ref: 'calc' }),
  child('exchange', '환전', 'shop.exchange', 'rows', { single: true }), child('units', '화폐 단위', 'shop.unit'),
  child('staples', '상시 재고', 'shop.staple'), guide, css,
];
const geography = [
  name, field('ratio', '세로÷가로', 'num'), field('bg', '배경', 'asset'), note, field('fog', '안개', 'bool', { inherit: true }),
  child('zones', '구역', 'map.zone'), child('places', '장소', 'map.place'), child('exits', '출구', 'map.exit'), child('routes', '노선', 'map.route'),
];
const xy = [field('x', '가로 위치', 'num'), field('y', '세로 위치', 'num')];
const cat = field('cat', '분류'), known = field('known', '공개 조건', 'json', { shape: '참거짓·식', ref: 'expr' }), to = field('to', '연결할 장');
const slots = child('slots', '시트 칸', 'sheets.slot');
const showWhen = field('showWhen', '표시 조건', 'expr'), template = field('template', '템플릿', 'html');
const CATALOG = {
  shop: section('상점', shopFields, 'shop'),
  shops: section('상점', [id, ...shopFields], 'shop', 'rows'),
  'shop.exchange': section('환전', [variable('var', '환전 지갑', amounts, '상점'), field('rate', '환율', 'num'), field('spread', '수수료율', 'num'), name]),
  'shop.unit': section('단위', [name, field('ratio', '환산 비율', 'num')]),
  'shop.staple': section('상시 재고', [field('name', '품명'), cat, field('grade', '등급'), field('price', '가격', 'num'), note]),
  board: section('보드', [name, icon, when, field('topics', '화제', 'area'), guide, field('categories', '분류', 'names'),
    field('postsPerTurn', '한 턴의 게시 수', 'json', { shape: '수·[최소,최대]' }), field('maxPosts', '보관 수', 'num'),
    child('hot', '주기 기사', 'board.hot', 'obj'), mainInject, field('echo', '내 글 전달', 'bool', { def: true }), css], 'board'),
  'board.hot': section('주기 기사', [name, field('every', '발행 간격', 'num'), guide]),
  questBoard: section('의뢰판', [name, icon, when, variable('listVar', '수락 목록', list, '의뢰판'),
    field('format', '기록 형식'), field('grades', '등급', 'names'), quote, field('unit', '단위'),
    field('days', '기한', 'range'), field('postDays', '게시 기간', 'range'), field('maxOffers', '게시 상한', 'num'),
    field('minOffers', '보충 기준', 'num'), field('refillEvery', '보충 간격', 'num'),
    effects('accept', '수락 효과', '의뢰판', false), effects('cancel', '취소 효과', '의뢰판', false), guide, mainInject, css], 'quest'),
  map: section('지도', [icon, ...geography, variable('locVar', '현재 위치', ['enum','text']), variable('seenVar', '발자취', list, '지도'),
    variable('listVar', '찾아낸 곳', list, o => o.addPlace === true ? '지도' : null), field('moreLists', '함께 읽는 목록', 'vars'), field('addPlace', '직접 추가', 'bool'),
    field('placeBg', '장소 배경', 'bool'), child('categories', '분류', 'map.category', 'rows', { shorthand: 'label' }),
    child('sheets', '추가 장', 'map.sheet'), css], 'map'),
  'map.sheet': section('추가 장', [id, ...geography, field('bgAlways', '배경 항상 표시', 'bool')]),
  'map.category': section('분류', [name, field('color', '색')]),
  'map.zone': section('구역', [name, ...xy, field('w', '너비', 'num'), field('h', '높이', 'num'), cat, field('color', '색'), desc, known, field('match', '일치하는 말', 'names')]),
  'map.place': section('장소', [field('name', '이름'), ...xy, field('alias', '별칭', 'names'), cat, field('sub', '부제'), desc, field('rumor', '소문'), known, to]),
  'map.exit': section('출구', [name, field('dir', '방향'), field('at', '위치', 'num'), known, to]),
  'map.route': section('노선', [name, field('color', '색'), field('path', '경로', 'json', { shape: '경유지 배열' })]),
  scenario: section('시나리오', [name, child('acts', '막', 'scenario.act')], 'scenario'),
  'scenario.act': section('막', [id, name, field('unlock', '해금 조건(unlock)', 'expr'), field('minTurns', '최소 턴', 'num'),
    field('direct', '연출', 'tpl'), field('secret', '숨은 글', 'tpl'), field('intensity', '강도'),
    effects('onEnter', '진입 효과', '시나리오'), field('notify', '알림', 'tpl')]),
  secrets: section('비밀', [id, name, field('kind', '종류'), field('about', '대상'), field('tell', '존재 알림'), child('tiers', '단계', 'secrets.tier')], 'secrets', 'rows'),
  'secrets.tier': section('공개 단계', [when, field('text', '내용', 'tpl'), field('notify', '알림', 'tpl')]),
  fronts: section('무대 뒤', [id, name, field('about', '대상'), when, field('max', '상한', 'num'), field('init', '시작값', 'num'),
    field('rate', '진행 속도', 'calc'), child('stages', '단계', 'fronts.stage')], 'fronts', 'rows'),
  'fronts.stage': section('문턱', [field('at', '문턱 값', 'num'), field('hint', '단서', 'tpl'), field('backstage', '이후 지시', 'tpl'),
    field('surface', '표면화', 'tpl'), effects('effects', '문턱 효과', '무대 뒤')]),
  checkpoint: section('되감기', [field('keep', '남길 변수', 'vars'), field('keepSecrets', '비밀 유지', 'bool', { def: true }), field('notify', '안내', 'tpl')], 'scenario'),
  liveChoices: section('보조 갈림길', [id, name, icon, when, desc, field('chance', '확률', 'calc'), field('count', '개수', 'range'),
    field('strict', '선택 강제', 'json', { shape: '참거짓·last·random' }), field('timeout', '제한 턴', 'num'), field('shuffle', '섞기', 'bool'),
    field('showTags', '태그 표시', 'bool', { def: true }), field('worst', '최악 태그'), child('tags', '태그', 'liveChoices.tag'), guide], 'rules', 'both'),
  'liveChoices.tag': section('갈림길 태그', [id, desc, field('check', '판정'), field('inject', '연출', 'tpl'), effects('effects', '태그 효과', '보조선택')]),
  pools: section('후보 풀', [id, name, child('items', '후보', 'pools.item', 'rows', { shorthand: 'name' }), child('groups', '그룹', 'pools.group', 'map')], 'vars', 'rows'),
  'pools.item': section('후보', [field('name', '이름'), field('weight', '가중치', 'num'), field('group', '그룹')]),
  'pools.group': section('그룹', [field('affinity', '친화도', 'num'), field('max', '상한', 'num')]),
  sheets: section('동적 시트', [slots, child('items', '시트별 설정', 'sheets.item'), guide, field('every', '갱신 간격', 'num'),
    field('minGap', '최소 간격', 'num'), field('command', '명령 사용', 'bool', { def: true }), field('moment', '일단락 감지', 'bool'),
    field('notes', '메모', 'bool', { def: true })], 'sheets'),
  'sheets.item': section('시트별 설정', [id, slots, field('keepOnRewind', '되감기 때 유지', 'bool')]),
  'sheets.slot': section('시트 칸', [id, desc, field('max', '최대 길이', 'num')]),
  'statusUI.group': section('그룹', [name, field('visibility', '표시 방법'), field('tab', '장 이름'), showWhen, child('items', '항목', 'statusUI.item')]),
  'statusUI.item': section('표시 항목', [field('var', '표시 대상', 'text', { ref: 'var' }), name, showWhen, field('color', '색상 식', 'expr'), child('bar', '막대', 'statusUI.bar', 'obj')]),
  'statusUI.bar': section('막대', [field('max', '최댓값', 'calc')]),
  'statusUI.template': section('조건부 템플릿', [id, when, template]),
};

const FIELDS = {
  ...CATALOG,
  // ── 편성표 · 태블릿 ──
  party: { area: '편성표', title: '편성표 · 태블릿', f: [
    { k: 'label', kind: 'text', label: '버튼 이름', ex: '태블릿' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '📟' },
    { k: 'note', kind: 'text', label: '설명', help: '패널 맨 위에 보이는 한 줄이에요' },
    { k: 'nav', kind: 'pick', label: '보기 방식', def: 'tabs', of: [['tabs', '이름 버튼으로 전환'], ['select', '목록에서 검색해 선택'], ['apps', '태블릿 — 홈 화면에서 앱으로']] },
    { k: 'empty', kind: 'text', label: '빈 자리 표시', help: '자리를 비웠을 때의 값이에요. 자리 변수의 고를 값에 이 글자가 있어야 해요', ex: '없음' },
    { k: 'roster', kind: 'var', of: ['list'], label: '보유 목록', help: '이 목록에 있는 이름만 앉힐 수 있어요' },
    { k: 'points', kind: 'var', of: ['int', 'float'], label: '비용을 낼 변수', help: '물건과 업그레이드의 값이 여기서 빠져요' },
    { k: 'unique', kind: 'bool', def: true, label: '한 사람은 한 자리에만' },
    { k: 'wide', kind: 'bool', label: '넓은 패널' },
    { k: 'led', kind: 'bool', ...apps, label: '전광판으로 보이기' },
    { k: 'portraits', kind: 'dict', label: '초상', help: '이름마다 카드에 넣은 그림 이름을 적어요' },
    { k: 'css', kind: 'css', label: '패널 CSS' },
    { k: 'home', kind: 'obj', of: 'party.home', ...apps, label: '홈 화면' },
    { k: 'tabs', kind: 'rows', of: 'party.tab', label: '탭 (태블릿에서는 앱)' },
    // 탭 하나짜리 줄임꼴 — tabs와 같이 못 쓴다
    { k: 'slots', kind: 'rows', of: 'party.slot', short: true, label: '자리' },
    { k: 'actions', kind: 'actions', short: true, label: '단추' },
    { k: 'items', kind: 'rows', of: 'party.item', short: true, label: '물건 · 업그레이드' },
    { k: 'template', kind: 'html', short: true, label: '판' },
    { k: 'fab', kind: 'icon', inner: true, label: '바로 가기 단추 (탭에만 적어요 — 검사기가 따로 알려요)' },
  ] },
  'party.home': { title: '태블릿 홈', f: [
    { k: 'bar', kind: 'tpls', label: '윗줄 글', help: '홈 맨 위에 늘어서는 짧은 글이에요', ex: ['{date}', '{weather}'] },
    { k: 'right', kind: 'tpl', label: '오른쪽 글', help: '윗줄 오른쪽 끝이에요. 돈을 많이 적어요', ex: '{gold}원' },
    { k: 'todoLabel', kind: 'text', label: '할 일 제목', def: '오늘 할 일' },
    { k: 'todoDone', kind: 'text', label: '다 했을 때 글', def: '급한 일은 다 했어요' },
    { k: 'todo', kind: 'rows', of: 'party.todo', label: '할 일', help: '조건이 맞는 줄만 보이고, 누르면 그 앱이 열려요' },
  ] },
  'party.todo': { title: '할 일', f: [
    { k: 'text', kind: 'tpl', need: true, label: '글', ex: '이자 {interest}원 내기' },
    { k: 'when', kind: 'expr', label: '보일 조건', ex: 'interest_due == 1' },
    { k: 'tab', kind: 'tab', label: '누르면 여는 앱' },
    { k: 'tone', kind: 'pick', label: '색', of: [['bad', '빨강 — 급한 일'], ['warn', '노랑 — 챙길 일'], ['ok', '초록 — 좋은 소식']] },
  ] },
  'party.tab': { title: '탭 · 앱', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '영문으로 적어요' },
    { k: 'label', kind: 'text', need: true, label: '이름', ex: '장부' },
    { k: 'icon', kind: 'icon', ...apps, label: '아이콘', ex: '📒' },
    { k: 'note', kind: 'text', label: '안내 한 줄', help: '이 화면이 무엇을 하는 곳인지 적어요. 처음 하는 사람이 제일 먼저 읽어요' },
    { k: 'sub', kind: 'tpl', ...apps, label: '밑글', help: '홈에서 앱 이름 밑에 보여요', ex: '{gold}원' },
    { k: 'badge', kind: 'calc', ...apps, label: '빨간 숫자', help: '0보다 크면 앱 위에 숫자가 떠요', ex: 'orders_ready' },
    { k: 'when', kind: 'expr', label: '보일 조건', help: '거짓이면 통째로 숨어요. 아직 못 쓰는 것은 숨기기보다 잠그고 까닭을 적는 편이 좋아요' },
    { k: 'panel', kind: 'pick', ...apps, label: '넣을 화면', of: PANELS },
    { k: 'under', kind: 'tab', ...apps, label: '어느 앱 안의 탭인지', help: '적으면 홈에 안 나오고 그 앱 안에서 오가요. 화면이 길어질 때 나눠요' },
    { k: 'page', kind: 'text', ...apps, label: '앱 안에서의 이름', help: '안 적으면 이름을 그대로 써요' },
    { k: 'view', kind: 'pick', ...apps, label: '자리 모양', of: [['board', '격자 — 누르면 아래에 후보가 펴져요']] },
    { k: 'top', kind: 'bool', ...apps, label: '판을 맨 위에' },
    { k: 'actFirst', kind: 'bool', ...apps, label: '단추를 물건보다 위에' },
    { k: 'slots', kind: 'rows', of: 'party.slot', label: '자리' },
    { k: 'choices', kind: 'map', of: 'party.choice', label: '후보 설명과 잠금', help: '자리에서 고를 값마다 적어요' },
    { k: 'roster', kind: 'var', of: ['list'], label: '보유 목록' },
    { k: 'actions', kind: 'actions', label: '단추' },
    { k: 'actionInfo', kind: 'map', of: 'party.actionInfo', ...apps, label: '단추 설명', help: '단추마다 제목과 설명을 적어 한 줄로 보여요' },
    { k: 'items', kind: 'rows', of: 'party.item', label: '물건 · 업그레이드' },
    { k: 'points', kind: 'var', of: ['int', 'float'], label: '비용을 낼 변수' },
    { k: 'template', kind: 'html', label: '판', help: '{변수}를 넣은 HTML이에요. 표나 정산서처럼 보여 주기만 하는 것을 적어요' },
    { k: 'fab', kind: 'icon', label: '바로 가기 단추', help: '적으면 화면 오른쪽 위에 이 탭 단추가 따로 생겨요' },
  ] },
  'party.slot': { title: '자리', f: [
    { k: 'var', writer: '편성', kind: 'var', of: ['enum'], need: true, label: '저장할 변수', help: '이 변수의 고를 값이 곧 후보예요' },
    { k: 'label', kind: 'text', label: '이름' },
    { k: 'say', kind: 'tpl', ...apps, label: '밑글', help: '자리 아래에 한 줄로 보여요' },
    { k: 'bad', kind: 'expr', ...apps, label: '빨갛게 할 조건', ex: 'fuel < 5' },
    { k: 'showWhen', kind: 'expr', label: '보일 조건' },
    { k: 'keep', kind: 'bool', label: '비우기 없음', help: '늘 하나는 골라 두는 자리예요' },
    { k: 'choices', kind: 'map', of: 'party.choice', label: '이 자리만의 후보 설명', help: '같은 이름이 여러 자리에 있을 때 여기 것이 먼저예요' },
  ] },
  'party.choice': { title: '후보', f: [
    { k: 'note', kind: 'tpl', label: '설명', help: '고르면 무엇이 좋은지 적어요' },
    { k: 'when', kind: 'expr', label: '고를 수 있는 조건', help: '거짓이면 잠겨요' },
    { k: 'lock', kind: 'tpl', label: '잠긴 까닭', ex: '부엌 2단계부터' },
    { k: 'group', kind: 'text', label: '묶음 제목', help: '앞 후보와 달라질 때 한 번 보여요' },
  ] },
  'party.actionInfo': { title: '단추 설명', f: [
    { k: 'title', kind: 'tpl', label: '제목', ex: '우유 {milk}병' },
    { k: 'note', kind: 'tpl', label: '설명', ex: '팔면 {milk * price}원' },
    { k: 'button', kind: 'tpl', label: '단추 글', ex: '{milk > 0 ? "팔기" : "재고 없음"}' },
    { k: 'showWhen', kind: 'expr', label: '보일 조건' },
  ] },
  'party.item': { title: '물건 · 업그레이드', f: [
    { k: 'var', writer: '편성', kind: 'var', of: ['int'], need: true, label: '올라갈 변수', help: '누를 때마다 1씩 올라요' },
    { k: 'label', kind: 'text', label: '이름' },
    { k: 'icon', kind: 'icon', ...apps, label: '아이콘' },
    { k: 'group', kind: 'text', ...apps, label: '묶음 제목', help: '앞 물건과 달라질 때 한 번 보여요' },
    { k: 'note', kind: 'tpl', label: '설명', help: '사면 무엇이 좋아지는지 적어요' },
    { k: 'cost', kind: 'calc', label: '값', ex: '50 + level * 50' },
    { k: 'max', kind: 'num', label: '최대', help: '1이면 한 번만 사요' },
    { k: 'requires', kind: 'expr', label: '살 수 있는 조건' },
    { k: 'requiresLabel', kind: 'text', label: '못 살 때의 까닭', ex: '창고 2단계부터' },
    { k: 'button', kind: 'text', ...apps, label: '단추 글', help: '"사기"처럼 적으면 단계 표시가 빠지고 사는 물건이 돼요', def: '올리기' },
    { k: 'tally', writer: '편성', kind: 'var', of: ['int'], label: '쓴 돈을 모을 변수', help: '정산서에 쓸 돈을 더해 둬요' },
    { k: 'inject', kind: 'tpl', label: '이야기에 전할 글', help: '다음 말을 보낼 때 AI에게 한 줄로 가요', ex: '부엌을 {kitchen}단계로 넓혔다.' },
  ] },

  // ── 업적 ──
  achievements: { title: '업적', f: [
    { k: 'on', kind: 'bool', need: true, label: '업적 켜기' },
    { k: 'items', kind: 'rows', of: 'achievements.item', need: true, label: '업적 목록' },
    { k: 'label', kind: 'text', def: '업적', label: '부르는 이름', ex: '업적' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '🏅' },
    { k: 'small', kind: 'pick', def: 'plate', label: '작은 알림', of: [['plate', '명판 — 떨어지고 나사가 조인다'], ['led', '전광판 — 윗줄에 불이 켜진다'], ['slip', '작업표 — 종이에 도장을 찍는다']] },
    { k: 'big', kind: 'pick', def: 'press', label: '큰 알림', of: [['press', '달군 쇠에 찍기'], ['wall', '업적 벽에 걸기']] },
    { k: 'bigFrom', kind: 'pick', def: 'gold', label: '큰 알림을 쓸 등급', help: '이 등급부터 화면을 덮고 나와요', of: [...GRADES.map(([v, n]) => [v, `${n}부터`]), ['none', '안 써요 — 모두 작은 알림']] },
    { k: 'tellFrom', kind: 'pick', def: 'gold', label: '인물이 알아챌 등급', help: '이 등급부터 다음 장면에서 인물이 자연스럽게 반응해요', of: [...GRADES.map(([v, n]) => [v, `${n}부터`]), ['none', '안 알려요']] },
    { k: 'names', kind: 'names', label: '네 등급의 이름', help: '낮은 것부터 네 개', ex: ['동', '은', '금', '백금'] },
    { k: 'maker', kind: 'text', label: '새기는 이름', help: '프레스와 작업표에 찍혀요. 안 적으면 봇 이름이에요', ex: '섹터 7 정제소' },
    { k: 'stamp', kind: 'tpl', label: '이룬 때', help: '명판에 남는 날짜예요. 안 적으면 날짜(시간 체계가 있을 때)나 몇 번째 답인지가 남아요', ex: '{week}주차 {weekday}' },
    { k: 'mode', kind: 'expr', label: '난이도 변수', help: '어느 난이도에서 이뤘는지 기록에 남고, 업적마다 [이룰 수 있는 난이도]를 정할 수 있어요', ex: 'difficulty' },
    { k: 'rewards', kind: 'rows', of: 'achievements.reward', label: '등급마다의 보상' },
    { k: 'keep', kind: 'bool', def: true, label: '다른 채팅에서 이룬 것도 벽에 남기기' },
    { k: 'sound', kind: 'bool', def: true, label: '알림 소리', help: '카드에 소리를 안 넣어도 나요' },
    { k: 'sounds', kind: 'obj', of: 'achievements.sounds', label: '내 소리로 바꾸기' },
  ] },
  'achievements.item': { title: '업적', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '영문으로 적어요. 이룬 기록이 이 이름으로 남으니 나중에 바꾸지 마세요', ex: 'first_sale' },
    { k: 'name', kind: 'text', need: true, label: '이름', ex: '첫 출하' },
    { k: 'desc', kind: 'text', label: '설명', ex: '만든 것을 처음 내다 팔았다' },
    { k: 'icon', kind: 'icon', label: '그림', ex: '🚚' },
    { k: 'tier', kind: 'pick', def: 'bronze', label: '등급', of: GRADES },
    { k: 'group', kind: 'text', label: '묶음', help: '업적 앱에서 이 이름끼리 모여요', ex: '정제소' },
    { k: 'when', kind: 'expr', label: '이루는 조건', ex: 'sold > 0' },
    { k: 'have', kind: 'calc', label: '모으는 값', help: '이 값이 아래의 [채울 만큼]이 되면 이뤄요. 앱에 진행이 보여요', ex: 'fame' },
    { k: 'count', kind: 'expr', label: '세는 조건', help: '이 조건이 새로 참이 될 때마다 하나씩 세요. [모으는 값]과 같이 못 써요', ex: 'order_done' },
    { k: 'need', kind: 'calc', label: '채울 만큼', ex: '100' },
    { k: 'modes', kind: 'names', label: '이룰 수 있는 난이도', help: '비우면 어느 난이도에서나 돼요. 난이도 변수의 값 그대로 적어요', ex: ['어려움'] },
    { k: 'hidden', kind: 'bool', label: '숨은 업적', help: '이루기 전에는 이름 대신 힌트만 보여요' },
    { k: 'hint', kind: 'text', label: '힌트', ex: '눈이 오는 날이 좋다고 한다' },
    { k: 'effects', writer: '업적', kind: 'effects', label: '이뤘을 때의 효과' },
    { k: 'tell', kind: 'tpl', label: '인물에게 알릴 글', help: '안 적으면 설명을 써요', ex: '오늘 공장의 빚을 다 갚았다' },
  ] },
  'achievements.reward': { title: '등급 보상', f: [
    { k: 'tier', kind: 'pick', need: true, label: '등급', of: GRADES },
    { k: 'effects', writer: '업적', kind: 'effects', need: true, label: '효과' },
  ] },
  'achievements.sounds': { title: '내 소리', f: [{ k: 'small', kind: 'asset', label: '작은 알림' }, { k: 'big', kind: 'asset', label: '큰 알림' }] },

  // ── 관계 단계 ──
  bonds: { title: '관계 단계', f: [
    { k: 'on', kind: 'bool', need: true, label: '관계 단계 켜기' },
    { k: 'mark', kind: 'bool', def: true, label: '무대의 인물 머리 위에 아이콘', help: 'VN 무대에서, 마음이 가득 찬 사람 위에 떠요. 누르거나 잠깐 올려 두면 관계 앱이 열려요' },
    { k: 'stages', kind: 'rows', of: 'bonds.stage', need: true, label: '단계', help: '첫 단계부터 차례로 적어요. 나중에 가운데를 빼거나 끼우면 하던 채팅의 단계가 밀려요' },
    { k: 'people', kind: 'rows', of: 'bonds.person', need: true, label: '사람' },
    { k: 'label', kind: 'text', def: '관계', label: '부르는 이름', ex: '인연' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '💞' },
    { k: 'top', kind: 'num', def: 100, label: '단계마다 채울 값' },
    { k: 'perDay', kind: 'num', label: '대화로 하루에 오르는 만큼', help: '한 사람이 하루에 이만큼까지만 올라요. 선물이나 사건의 효과는 따로예요', ex: 5 },
    { k: 'ready', kind: 'expr', label: '둘만의 장면을 할 수 있는 때', help: '안 적으면 언제든 돼요', ex: 'not in_battle' },
    { k: 'scene', locals: ['name', 'from', 'to'], kind: 'tpl', label: '둘만의 장면 — 기본 글', help: '사람마다 따로 안 적은 장면에 써요. {name} 사람 · {from} 지금 단계 · {to} 다음 단계', ex: '해가 진 뒤 {name}이 할 말이 있다며 부른다.' },
    { k: 'guide', kind: 'tpl', label: 'AI에게 갈 머리말', help: '지금 사이를 어떻게 다룰지 적어요. 안 적으면 기본 글이 가요', ex: '지금 주인공과의 사이다. 말투와 거리를 여기에 맞춘다.' },
    { k: 'sound', kind: 'bool', def: true, label: '카드 소리', help: '카드에 소리를 안 넣어도 나요' },
  ] },
  'bonds.stage': { title: '단계', f: [
    { k: 'name', kind: 'text', need: true, label: '이름', ex: '친숙' },
    { k: 'note', kind: 'text', label: '앱에 보일 한 줄', ex: '농담하고 먼저 말을 건다' },
    { k: 'opens', kind: 'text', label: '이 단계에서 열리는 것', help: '앱의 [다음 단계]와 단계가 오른 카드에 보여요. 보여 주기만 하니 실제로 여는 조건은 단계 변수로 적어요', ex: '먼저 오는 톡이 늘어난다' },
    { k: 'manner', kind: 'tpl', label: 'AI에게 갈 태도', help: '사람마다 따로 안 적었을 때 써요', ex: '말끝이 풀리고 가벼운 농담을 건다' },
    { k: 'first', kind: 'num', def: 1, label: '먼저 오는 톡', help: '메신저가 있으면 이 단계의 사람이 먼저 보낼 확률이 몇 배가 돼요', ex: 2 },
  ] },
  'bonds.person': { title: '사람', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '영문으로 적어요. {bond_이름}으로 지금 단계를 읽어요', ex: 'ann' },
    { k: 'name', kind: 'text', need: true, label: '이름', help: '메신저의 사람 이름과 같게 적어요', ex: '앤' },
    { k: 'value', writer: '관계', kind: 'var', of: ['int', 'float'], need: true, label: '친밀도 변수' },
    { k: 'stage', writer: '관계', kind: 'var', of: ['int'], need: true, label: '단계 변수', help: '0이 첫 단계예요. AI에게는 열지 마세요' },
    { k: 'when', kind: 'expr', label: '함께 있을 조건', ex: 'ann_met' },
    { k: 'ready', kind: 'expr', label: '만날 수 있는 때', help: '먼 데 있거나 아픈 동안 둘만의 장면을 막아요. 안 적으면 언제든 돼요', ex: 'not ann_away' },
    { k: 'img', kind: 'asset', label: '얼굴 그림' },
    { k: 'x', kind: 'num', def: 50, label: '눈 자리 가로 %', help: '두 눈 사이가 그림의 왼쪽에서 몇 %인지' },
    { k: 'y', kind: 'num', def: 22, label: '눈 자리 세로 %', help: '두 눈 사이가 그림의 위에서 몇 %인지' },
    { k: 'manners', locals: ['name', 'from', 'to'], kind: 'tpls', label: '단계마다의 태도', help: '첫 단계부터 한 줄씩이에요. 비운 줄은 단계의 태도를 써요' },
    { k: 'scenes', locals: ['name', 'from', 'to'], kind: 'tpls', label: '둘만의 장면', help: '첫 줄은 첫 단계에서 둘째 단계로 가는 장면이에요. 무슨 일이 있는지만 적고 대사는 적지 마세요' },
  ] },

  // ── 주간 신문 ──
  gazette: { title: '주간 신문', f: [
    { k: 'on', kind: 'bool', need: true, label: '주간 신문 켜기' },
    { k: 'name', kind: 'text', ref: 'tpl', label: '제호', def: '주간 신문', ex: '주간 밀브룩' },
    { k: 'motto', kind: 'tpl', label: '제호 옆 한마디', ex: '작은 일도 큰 소리로 알립니다' },
    { k: 'by', kind: 'tpl', label: '펴낸 곳', ex: '마을회관 2층' },
    { k: 'day', kind: 'weekday', label: '나오는 요일', help: '그 요일 아침마다 한 호씩 나와요. 시간 체계가 있어야 해요' },
    { k: 'key', kind: 'expr', label: '새 호가 나오는 기준', help: '요일이 없는 봇에서 써요. 이 값이 바뀔 때마다 한 호가 나와요', ex: 'chapter' },
    { k: 'when', kind: 'expr', label: '받아 보는 조건', help: '구독했을 때만 오게 하려면 그 변수를 적어요. 안 적으면 늘 와요', ex: 'news_sub' },
    { k: 'desk', kind: 'area', label: '편집국 지침', help: '어떤 동네의 어떤 신문인지, 무엇을 다루고 어떤 글투로 쓰는지 적어요', ex: '항구 마을의 작은 신문. 배와 날씨, 이웃의 자랑과 말다툼을 다룬다. 점잖지만 은근히 웃기다.' },
    { k: 'facts', kind: 'tpls', label: '쓸 수 있는 사실', help: '그 주에 실제로 있었던 일을 {변수}로 적어요. 비는 줄은 저절로 빠져요. 공개해도 되는 것만 적어요', ex: ['{market_up != "" ? "이달에 오른 것: " + market_up : ""}'] },
    { k: 'topics', kind: 'tpls', label: '다뤄 볼 거리', help: '호마다 둘씩 돌아가며 AI에게 가요. 많이 적을수록 덜 되풀이돼요', ex: ['잃어버린 물건', '오래된 가게'] },
    { k: 'columns', kind: 'rows', of: 'gazette.column', label: '꼭지', help: '이름이 정해진 작은 칸이에요' },
    { k: 'boards', kind: 'rows', of: 'gazette.board', label: '표', help: '시세 · 날씨 · 이번 주 일정처럼 시스템이 그날 값으로 찍는 칸이에요' },
    { k: 'photos', kind: 'rows', of: 'gazette.photo', label: '1면 사진', help: 'AI가 기사에 맞는 이름을 고르면 그 그림이 흑백으로 실려요' },
    { k: 'briefs', kind: 'num', def: 3, label: '작은 기사 수', help: '0~5' },
    { k: 'ads', kind: 'num', def: 2, label: '쪽광고 수', help: '0~4' },
    { k: 'keep', kind: 'num', def: 6, label: '모아 둘 호 수', help: '1~12. 지난 호를 넘겨 볼 수 있어요' },
    { k: 'tell', kind: 'bool', def: true, label: '이야기 AI에게 1면 알리기', help: '제목과 첫 문장만 가요. 인물들이 신문 이야기를 할 수 있어요' },
  ] },
  'gazette.column': { title: '꼭지', f: [
    { k: 'title', kind: 'tpl', need: true, label: '이름', ex: '독자 편지' },
    { k: 'ask', kind: 'tpl', need: true, label: '무엇을 쓸지', ex: '이웃 한 사람이 보낸 짧은 편지. 부탁이나 자랑' },
    { k: 'every', kind: 'bool', label: '늘 싣기', help: '끄면 다른 꼭지와 한 호씩 돌아가며 실려요' },
  ] },
  'gazette.board': { title: '표', f: [
    { k: 'title', kind: 'tpl', label: '이름', ex: '이달의 시세' },
    { k: 'look', kind: 'pick', def: 'table', label: '모양', of: [['table', '줄마다 하나'], ['strip', '옆으로 늘어선 칸 — 한 주 날씨처럼']] },
    { k: 'when', kind: 'expr', label: '싣는 조건' },
    { k: 'rows', kind: 'rows', of: 'gazette.row', need: true, label: '줄' },
  ] },
  'gazette.row': { title: '줄', f: [
    { k: 'label', kind: 'tpl', label: '이름', ex: '우유 1병' },
    { k: 'value', kind: 'tpl', label: '값', ex: '{milk_price}원' },
    { k: 'note', kind: 'tpl', label: '덧붙이는 글', ex: '{milk_up > 0 ? "▲" + milk_up : ""}' },
    { k: 'tone', kind: 'tpl', label: '덧붙이는 글의 색', help: 'up이면 붉은 잉크, down이면 푸른 잉크예요. 식으로 적을 수 있어요', ex: '{milk_up > 0 ? "up" : "down"}' },
    { k: 'when', kind: 'expr', label: '싣는 조건' },
  ] },
  'gazette.photo': { title: '사진', f: [
    { k: 'name', kind: 'text', need: true, label: '이름', help: 'AI가 보고 고르는 말이에요', ex: '항구' },
    { k: 'img', kind: 'asset', need: true, label: '그림', ex: 'bg.harbor.day' },
    { k: 'when', kind: 'expr', label: '쓰는 조건' },
  ] },

  // ── 놀이판 ──
  arcade: { title: '놀이판', f: [
    { k: 'on', kind: 'bool', need: true, label: '놀이판 켜기' },
    { k: 'label', kind: 'text', label: '이름', def: '놀이판', ex: '휴게실' },
    { k: 'when', kind: 'expr', label: '판이 열리는 때', help: '안 적으면 늘 열려 있어요', ex: 'game_on' },
    { k: 'closed', kind: 'tpl', label: '닫힌 동안 보일 글', ex: '쉬는 날에 열려요' },
    { k: 'key', kind: 'expr', label: '같은 날을 가르는 값', help: '이 값이 같은 동안은 같은 날의 판이에요. 날짜가 있는 봇은 elapsed를 적어요', ex: 'elapsed' },
    { k: 'item', kind: 'tpl', label: '오늘 꺼낸 물건', help: '물건 이름이 나오게 적으면 그 물건의 종목만 열려요. 안 적으면 가진 물건이 다 열려요', ex: '{game_item}' },
    { k: 'seats', kind: 'tpls', label: '오늘 앉은 사람', help: '한 줄에 한 사람이에요. 비는 줄은 빠져요. 안 적으면 놀 수 있는 사람이 모두 앉아요', ex: ['{game_a}', '{game_b}'] },
    { k: 'invite', kind: 'expr', label: '나도 끼는 조건', help: '안 적으면 늘 낄 수 있어요', ex: 'game_invite' },
    { k: 'uninvited', kind: 'tpl', label: '못 끼는 날의 까닭', ex: '오늘은 둘이서 노는 판이에요' },
    { k: 'me', kind: 'tpl', label: '내 자리의 이름', def: '나', ex: '매니저' },
    { k: 'stand', kind: 'num', def: 0.55, label: '대타의 솜씨', help: '0~1. 대타를 맡기면 이 솜씨로 대신 둬요' },
    { k: 'table', kind: 'num', def: 4, label: '카드놀이의 자리 수', help: '2~6. 도둑잡기와 포커는 모자라는 자리를 사람 표에서 채워요' },
    { k: 'result', writer: '놀이판', kind: 'var', of: ['text'], label: '결과를 적을 변수', help: '끝난 판의 한 줄이 여기에 적혀요. 지시문에서 읽어 이야기에 실어요' },
    { k: 'tell', kind: 'tpl', label: '결과 아래 한 줄', ex: '이 줄이 다음 글에 실려요' },
    { k: 'shelf', kind: 'rows', of: 'arcade.item', need: true, label: '물건' },
    { k: 'people', kind: 'rows', of: 'arcade.person', label: '사람', help: '솜씨와 버릇, 얼굴 그림, 하는 말이에요. 안 적은 사람은 보통 솜씨로 나와요' },
  ] },
  'arcade.item': { title: '물건', f: [
    { k: 'name', kind: 'text', need: true, label: '이름', ex: '트럼프' },
    { k: 'icon', kind: 'icon', label: '그림', ex: '🃏' },
    { k: 'when', kind: 'expr', label: '가진 조건', help: '안 적으면 늘 가진 것으로 봐요', ex: 'it_cards > 0' },
    { k: 'games', kind: 'names', label: '이 물건으로 하는 종목', help: 'omok 오목 · chess 체스 · thief 도둑잡기 · poker 포커 · darts 다트 · pool 당구 · fleet 함대전 · race 경주 · fight 격투. 비우면 화면 없는 물건이에요', ex: ['thief', 'poker'] },
    { k: 'note', kind: 'tpl', label: '화면이 없는 물건의 한 줄', ex: '화면 없이 이야기로만 놀아요' },
  ] },
  'arcade.person': { title: '사람', f: [
    { k: 'name', kind: 'text', need: true, label: '이름', ex: '앤' },
    { k: 'when', kind: 'expr', label: '빈자리에 앉을 수 있는 조건', ex: 'ann_in' },
    { k: 'color', kind: 'text', label: '색', help: '여섯 자리 색이에요', ex: '#e46a8d' },
    { k: 'skill', kind: 'num', def: 0.5, label: '솜씨', help: '0~1' },
    { k: 'skills', kind: 'json', shape: '{ 종목: 0~1 }', label: '종목마다의 솜씨', help: '안 적은 종목은 솜씨 값을 써요', ex: { chess: 0.8, darts: 0.3 } },
    { k: 'nerve', kind: 'num', def: 0.5, label: '겁 없음', help: '0~1. 높으면 크게 걸고 덤벼요' },
    { k: 'leak', kind: 'num', def: 0.4, label: '얼굴에 드러남', help: '0~1. 높으면 패가 표정에 보여요' },
    { k: 'bluff', kind: 'num', def: 0.2, label: '거짓 표정', help: '0~1. 높으면 표정으로 속여요' },
    { k: 'fit', kind: 'pick', def: '균형', label: '함대', of: [['균형', '균형'], ['주포', '주포'], ['실드', '실드'], ['편대', '편대'], ['미사일', '미사일']] },
    { k: 'look', kind: 'json', shape: '{ hair 머리 색, style twin·long·pony·short, suit 옷 색, trim 줄 색, skin 살색, deco 장식 색 }', label: '게임기 속 모습', help: '안 적으면 색에서 만들어요' },
    { k: 'faces', kind: 'dict', label: '표정 그림', help: 'calm 평소 · think 생각 · hope 기대 · tense 긴장 · good 잘됨 · bad 꼬임 · win 이김 · lose 짐. 카드에 넣은 그림 이름을 적어요', ex: { calm: 'ann.default', good: 'ann.smile' } },
    { k: 'x', kind: 'num', def: 50, label: '눈 자리 가로 %', help: '두 눈 사이가 그림의 왼쪽에서 몇 %인지' },
    { k: 'y', kind: 'num', def: 22, label: '눈 자리 세로 %', help: '두 눈 사이가 그림의 위에서 몇 %인지' },
    { k: 'lines', kind: 'dictNames', label: '하는 말', help: 'start 시작 · good 잘됐을 때 · bad 꼬였을 때 · win 이겼을 때 · lose 졌을 때 · joker 조커를 뽑았을 때', ex: { start: ['살살 해 줘.'], win: ['내가 이겼다!'] } },
  ] },

  // ── 결과 종이 ──
  papers: { title: '결과 종이', prefix: 'was_', f: [
    { k: 'on', kind: 'bool', need: true, label: '결과 종이 켜기' },
    { k: 'items', kind: 'rows', of: 'papers.item', need: true, label: '종이 목록' },
    { k: 'maker', kind: 'text', label: '맨 위 이름', help: '제목을 안 적은 종이에 들어가요. 안 적으면 봇 이름이에요', ex: '섹터 7 정제소' },
    { k: 'sound', kind: 'bool', def: true, label: '소리', help: '카드에 소리를 안 넣어도 나요' },
  ] },
  'papers.item': { title: '종이', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '영문으로 적어요', ex: 'week_receipt' },
    { k: 'look', kind: 'pick', def: 'receipt', label: '모양', of: [['receipt', '영수증 — 뽑혀 나오고 도장이 찍힌다'], ['box', '상자 — 송장이 붙고 실려 나간다'], ['memo', '쪽지 — 구석에 잠깐'], ['cert', '증명서 — 한 번뿐인 큰 마무리'], ['day', '일력 — 특별한 날 아침에 한 장 뜯긴다'], ['photo', '사진 — 찰칵, 한 장이 떨어진다'], ['letter', '손편지 — AI가 쓰고, 봉투가 열린다']] },
    { k: 'after', kind: 'actions', label: '이 단추를 누른 뒤', help: '단추가 처리된 바로 뒤에 나와요' },
    { k: 'when', kind: 'expr', label: '나오는 조건', help: '위의 단추를 골랐으면 그때 맞아야 나와요. 안 골랐으면 이 조건이 새로 참이 될 때 나와요', ex: 'debt <= 0' },
    { k: 'key', kind: 'expr', label: '다시 나오는 기준', help: '단추 없이 나오는 종이에서, 이 값이 바뀔 때마다 다시 나와요', ex: 'day_id' },
    { k: 'title', kind: 'tpl', label: '제목', ex: '섹터 7 정제소' },
    { k: 'sub', kind: 'tpl', label: '제목 아래 한 줄', ex: '{week}주차 정산 · {date}' },
    { k: 'icon', kind: 'tpl', label: '그림', help: '상자와 일력에서 보여요', ex: '🥛' },
    { k: 'rows', kind: 'rows', of: 'papers.row', label: '줄' },
    { k: 'total', kind: 'obj', of: 'papers.total', label: '큰 숫자' },
    { k: 'bars', kind: 'rows', of: 'papers.bar', label: '견줄 막대', help: '영수증에서만 보여요. 맨 아래 막대가 이번 것이에요' },
    { k: 'gauge', kind: 'obj', of: 'papers.gauge', label: '채운 만큼', help: '상자와 쪽지에서 보여요' },
    { k: 'stamp', kind: 'rows', of: 'papers.stamp', label: '도장', help: '위에서부터 조건이 맞는 첫 도장이 찍혀요' },
    { k: 'badge', kind: 'rows', of: 'papers.word', label: '금딱지', help: '특별할 때만 붙이는 한마디예요. 조건을 꼭 적으세요' },
    { k: 'note', kind: 'tpl', label: '맨 아래 한 줄', ex: '남은 빚 {debt}원' },
    { k: 'text', kind: 'tpl', label: '증명서 — 글', ex: '아래의 돈을' },
    { k: 'amount', kind: 'tpl', label: '증명서 — 금액', ex: '30000원' },
    { k: 'more', kind: 'tpl', label: '증명서 — 이어지는 글', ex: '모두 갚았음을 증명한다.' },
    { k: 'sign', kind: 'tpl', label: '증명서 — 서명한 곳', ex: '중앙신용청 출납관' },
    { k: 'seal', kind: 'tpl', label: '증명서 — 봉랍의 글', help: '두 낱말이면 두 줄로 나뉘어요', ex: '채무 말소' },
    { k: 'old', kind: 'obj', of: 'papers.old', label: '증명서 — 먼저 나와 찢기는 종이', help: '도장이 이 종이에 찍힌 뒤 찢겨요' },
    { k: 'photo', kind: 'obj', of: 'papers.photo', label: '사진', help: '증명서에 붙이거나, 모양이 사진일 때 그 한 장이에요' },
    { k: 'from', kind: 'tpl', label: '손편지 — 쓸 사람', help: '이름을 가운뎃점으로 이어 적어요. 한 사람이 한 통씩 써요', ex: '로제 · 비올라' },
    { k: 'ask', kind: 'tpl', label: '손편지 — 무엇을 쓸지', help: '그때 한 번만 AI에게 가요', ex: '함께 겪은 일 하나를 꺼내 고마운 마음을 적는다. 서너 문장' },
    { k: 'ink', kind: 'tpl', label: '일력 — 글씨 색', help: 'red · blue · pink 중 하나예요. 안 적으면 red예요', ex: '{day_kind == "birthday" ? "pink" : "red"}' },
    { k: 'fall', kind: 'tpl', label: '일력 — 흩날리는 것', help: 'petal 꽃잎 · leaf 낙엽 · snow 눈 · drop 물방울 · spark 색종이 · star 별 중 하나예요', ex: 'leaf' },
    { k: 'lamps', kind: 'expr', label: '일력 — 등불을 거는 조건', ex: 'day_kind == "festival"' },
  ] },
  'papers.row': { title: '줄', f: [
    { k: 'label', kind: 'tpl', label: '이름', ex: '출하' },
    { k: 'value', kind: 'tpl', label: '값', ex: '+{sold}' },
    { k: 'when', kind: 'expr', label: '보이는 조건', ex: 'sold > 0' },
    { k: 'line', kind: 'bool', label: '점선으로 나누기', help: '켜면 이 줄은 점선이 돼요' },
  ] },
  'papers.total': { title: '큰 숫자', f: [{ k: 'label', kind: 'tpl', label: '이름', ex: '순수익' }, { k: 'value', kind: 'tpl', label: '값', ex: '{net}원' }] },
  'papers.bar': { title: '막대', f: [{ k: 'label', kind: 'tpl', label: '이름', ex: '지난주' }, { k: 'have', kind: 'calc', need: true, label: '길이가 될 값', ex: 'last_net' }, { k: 'show', kind: 'tpl', label: '옆에 적을 글', help: '안 적으면 값을 그대로 적어요' }, { k: 'when', kind: 'expr', label: '보이는 조건' }] },
  'papers.gauge': { title: '채운 만큼', f: [{ k: 'have', kind: 'calc', need: true, label: '지금', ex: 'sent' }, { k: 'need', kind: 'calc', need: true, label: '다 채우면', ex: '40' }] },
  'papers.stamp': { title: '도장', f: [{ k: 'text', kind: 'tpl', need: true, label: '글자', ex: '흑자' }, { k: 'when', kind: 'expr', label: '찍는 조건', ex: 'net >= 0' }, { k: 'tone', kind: 'pick', def: 'red', label: '색', of: [['red', '빨강'], ['blue', '파랑 — 아쉬운 결과']] }] },
  'papers.word': { title: '금딱지', f: [{ k: 'text', kind: 'tpl', need: true, label: '글자', ex: '지금까지 최고' }, { k: 'when', kind: 'expr', label: '붙이는 조건', ex: 'net > was_best' }] },
  'papers.old': { title: '찢기는 종이', f: [{ k: 'title', kind: 'tpl', label: '제목', ex: '차용증' }, { k: 'text', kind: 'tpl', label: '글' }, { k: 'amount', kind: 'tpl', label: '금액' }, { k: 'more', kind: 'tpl', label: '이어지는 글' }, { k: 'sign', kind: 'tpl', label: '맨 아래 이름' }] },
  'papers.photo': { title: '사진', f: [
    { k: 'people', kind: 'rows', of: 'papers.face', need: true, label: '사람' },
    { k: 'bg', kind: 'asset', label: '배경 그림' },
    { k: 'note', kind: 'tpl', label: '사진 아래 글', ex: '우리 가게' },
    { k: 'max', kind: 'num', def: 4, label: '몇 명까지', help: '많아도 넷이에요' },
  ] },
  'papers.face': { title: '사진 속 사람', f: [
    { k: 'img', kind: 'asset', need: true, label: '그림' },
    { k: 'x', kind: 'num', def: 50, label: '눈 자리 가로 %', help: '두 눈 사이가 그림의 왼쪽에서 몇 %인지' },
    { k: 'y', kind: 'num', def: 22, label: '눈 자리 세로 %', help: '위에서 몇 %인지' },
    { k: 'when', kind: 'expr', label: '나오는 조건' },
    { k: 'by', kind: 'calc', label: '앞에 세울 순서', help: '큰 사람부터 골라요', ex: 'love' },
  ] },

  // ── 라이브 방송 ──
  stream: { title: '라이브 방송', f: [
    { k: 'on', kind: 'bool', need: true, label: '방송 켜기', help: 'VN 무대를 켠 봇에서만 돼요' },
    { k: 'when', usage: '켜지는 조건', kind: 'expr', need: true, label: '방송 중인 조건', help: '켜고 끄는 단추가 바꾸는 변수를 적어요', ex: 'live_on' },
    { k: 'title', kind: 'tpl', label: '방송 제목', ex: '저녁 방송' },
    { k: 'host', kind: 'tpl', label: '진행하는 사람', help: 'VN 무대의 이름표와 같은 이름이어야 해요', ex: '{live_host}' },
    { k: 'with', kind: 'tpl', label: '함께 나오는 사람' },
    { k: 'topic', kind: 'tpl', label: '아래 자막', ex: '질문 받아요' },
    { k: 'sub', kind: 'tpl', label: '제목 옆 글', ex: '구독 {subs}' },
    { k: 'viewers', kind: 'calc', label: '시청자 수', help: '숫자는 시스템이 정해요. AI에게 맡기지 않아요', ex: 'subs * 0.4' },
    { k: 'lines', kind: 'range', def: [8, 12], label: '한 번에 올라올 채팅 수' },
    { k: 'guide', ref: 'tpl', kind: 'area', label: '시청자 말투', help: '어떤 사람들이 어떤 말투로 채팅하는지 적어요. {식}으로 방송마다 다르게 할 수 있어요. 금액과 인원은 적지 마세요' },
    { k: 'actions', kind: 'actions', label: '방송 중에 보일 단추', help: '방송 끝내기 같은 것이에요' },
    { k: 'gift', kind: 'obj', of: 'stream.gift', label: '시청자 후원' },
    { k: 'send', kind: 'obj', of: 'stream.send', label: '내가 보내기' },
    { k: 'fx', kind: 'obj', of: 'stream.fx', label: '후원 연출 · 목표 · 채팅 모양', help: '켜면 후원이 금액에 따라 카드 · 띠 · 컷인으로 뜨고, 방송이 끝나면 영수증이 나와요' },
    { k: 'css', kind: 'css', label: '방송 CSS' },
  ] },
  'stream.gift': { title: '시청자 후원', usage: '시청자 후원', f: [
    { k: 'chance', kind: 'calc', def: 100, label: '올 확률 (%)', help: '아래 표에서 뽑을 때 써요. 방송을 켠 첫 답에는 안 와요', ex: '50 + fame * 0.2' },
    { k: 'table', kind: 'rows', of: 'stream.row', label: '금액 표', help: '답마다 확률로 한 줄이 뽑혀요. 이 표를 쓰면 아래의 조건과 금액은 안 적어요' },
    { k: 'when', kind: 'expr', label: '후원이 오는 조건', help: '표 없이 직접 정할 때', ex: 'tip > 0' },
    { k: 'amount', kind: 'calc', label: '금액', help: '표 없이 직접 정할 때', ex: 'tip' },
    { k: 'unit', kind: 'text', label: '단위', ex: '원' },
    { k: 'effects', writer: '방송', usage: '시청자 후원', kind: 'effects', label: '효과', help: '식에서 gift가 이번 금액이에요. 조건으로 정하는 후원은 여기서 조건을 꺼야 한 번만 와요', ex: 'fund + gift' },
  ] },
  'stream.row': { title: '금액 한 줄', f: [
    { k: 'amount', kind: 'num', need: true, label: '금액', ex: 50 },
    { k: 'weight', kind: 'num', def: 1, label: '나올 몫', help: '클수록 자주 나와요. 다른 줄과 견준 비율이에요' },
    { k: 'when', kind: 'expr', label: '나올 수 있는 조건', help: '안 적으면 늘 나와요', ex: 'fame >= 40' },
  ] },
  'stream.fx': { title: '후원 연출', f: [
    { k: 'chat', kind: 'pick', def: 'caption', label: '채팅 모양', of: [['caption', '자막 — 조용하고 또렷하게'], ['glass', '유리 — 뒤가 비치는 말풍선'], ['slant', '컷인 톤 — 비스듬한 이름표'], ['plain', '지금까지의 모양']] },
    { k: 'power', kind: 'pick', def: 'normal', label: '세기', of: [['soft', '은은하게 — 번쩍임과 흔들림 없이'], ['normal', '보통'], ['full', '화려하게']] },
    { k: 'tiers', kind: 'nums', label: '단계를 가르는 금액', help: '이 금액부터 중간 · 큰 · 대박이에요. 안 적으면 모두 작은 카드로 나와요', ex: [50, 200, 500] },
    { k: 'big', kind: 'pick', def: 'both', label: '대박 연출', of: [['both', '번갈아'], ['cut', '컷인 — 눈매만 크게'], ['tear', '화면이 찢어지며 얼굴']] },
    { k: 'faces', kind: 'rows', of: 'stream.face', label: '눈 자리', help: '대박과 엔딩에서 얼굴을 맞추는 데 써요. 위의 [눈 자리 찍기]에서 그림을 누르면 저절로 채워져요' },
    { k: 'smile', kind: 'names', label: '웃는 표정 낱말', help: '연출에는 이 표정의 그림이 나와요. 그림 이름의 낱말을 앞에서부터 찾아요', ex: ['smile', 'happy'] },
    { k: 'goal', kind: 'obj', of: 'stream.goal', label: '오늘의 목표' },
    { k: 'open', kind: 'bool', def: true, label: '켤 때 막 열기' },
    { k: 'receipt', kind: 'bool', def: true, label: '끝낼 때 영수증' },
    { k: 'sound', kind: 'bool', def: true, label: '연출 소리', help: '카드에 소리를 안 넣어도 나요. 전체화면에서만 들려요' },
    { k: 'sounds', kind: 'obj', of: 'stream.sounds', label: '내 소리로 바꾸기' },
  ] },
  'stream.face': { title: '눈 자리', f: [
    { k: 'who', kind: 'text', need: true, label: '사람', help: '그림 이름의 인물 낱말이나 보이는 이름이에요. 한 그림만 다르면 그 그림 이름을 적어요', ex: 'anne' },
    { k: 'x', kind: 'num', need: true, label: '가로 (%)', help: '두 눈 사이가 그림 왼쪽에서 얼마나 떨어졌나', ex: 50 },
    { k: 'y', kind: 'num', need: true, label: '세로 (%)', help: '그림 위에서 얼마나 내려왔나', ex: 22 },
  ] },
  'stream.goal': { title: '오늘의 목표', usage: '방송 목표', f: [
    { k: 'label', kind: 'tpl', need: true, label: '이름', ex: '휴게실 새 오븐' },
    { k: 'have', kind: 'calc', need: true, label: '모은 만큼', help: '후원의 효과가 더하는 변수예요', ex: 'fund' },
    { k: 'need', kind: 'calc', need: true, label: '채울 만큼', ex: '800' },
    { k: 'unit', kind: 'text', label: '단위', ex: '원' },
    { k: 'end', kind: 'pick', def: 'film', label: '채웠을 때', of: [['film', '엔딩 컷신 (12초)'], ['ribbon', '띠 하나 (5초)']] },
    { k: 'effects', writer: '방송', requiresChange: 'have', kind: 'effects', label: '채웠을 때의 효과', help: '모은 것을 비우고 다음 목표로 넘기는 자리예요' },
  ] },
  'stream.sounds': { title: '내 소리', f: [
    { k: 'small', kind: 'asset', label: '작은 후원' }, { k: 'mid', kind: 'asset', label: '중간 후원' }, { k: 'big', kind: 'asset', label: '큰 후원' }, { k: 'jackpot', kind: 'asset', label: '대박' },
    { k: 'goal', kind: 'asset', label: '목표 달성' }, { k: 'open', kind: 'asset', label: '방송 켜기' }, { k: 'receipt', kind: 'asset', label: '영수증' },
  ] },
  'stream.send': { title: '내가 보내기', f: [
    { k: 'as', kind: 'pick', def: 'staff', label: '내 자격', of: [['staff', '운영자'], ['viewer', '시청자 — 닉네임을 고를 수 있어요']] },
    { k: 'name', kind: 'tpl', label: '보내는 이름' },
    { k: 'chat', kind: 'bool', def: true, label: '채팅 보내기' },
    { k: 'give', kind: 'obj', of: 'stream.give', label: '후원 보내기' },
  ] },
  'stream.give': { title: '후원 보내기', f: [
    { k: 'var', writer: '방송에 낸 돈', usage: '후원할 돈', kind: 'var', of: ['int', 'float'], need: true, label: '돈이 빠질 변수' },
    { k: 'amounts', kind: 'nums', need: true, label: '고를 금액', ex: [100, 500, 1000] },
    { k: 'unit', kind: 'text', label: '단위', ex: '코인' },
    { k: 'into', writer: '방송', kind: 'var', of: ['int', 'float'], label: '합계를 모을 변수' },
    { k: 'effects', writer: '방송', kind: 'effects', label: '한 번마다의 효과', help: '식에서 gift가 보낸 금액이에요' },
  ] },

  // ── 메신저 · 정해 둔 톡방 ──
  messenger: { title: '메신저', f: [
    { k: 'label', kind: 'text', label: '메신저 이름' },
    { k: 'icon', kind: 'icon', label: '아이콘' },
    { k: 'contactsVar', kind: 'var', of: ['list'], label: '연락처 목록', help: '방을 정해 두면 필요 없어요' },
    { k: 'notesVar', kind: 'var', of: ['list'], label: '인물 변화 목록' },
    { k: 'firstChance', kind: 'num', def: 0.25, label: '먼저 연락 올 확률', help: '0~1이에요. 잦으면 금방 물려요 — 0.04 안팎이 좋아요' },
    { k: 'cooldown', kind: 'num', def: 3, label: '연락 사이 간격 (입력 수)' },
    { k: 'firstGap', kind: 'num', def: 0, label: '누구든 톡이 오간 뒤 쉬는 간격 (입력 수)', help: '사람이 많거나 관계 단계로 먼저 오는 톡이 늘 때 쏟아지지 않게 해요' },
    { k: 'when', kind: 'expr', label: '통신 되는 조건' },
    { k: 'medium', kind: 'pick', def: 'text', label: '매체', of: [['text', '문자'], ['letter', '편지']] },
    { k: 'guide', kind: 'area', label: '말투 지침' },
    { k: 'rooms', kind: 'rows', of: 'messenger.room', ...apps, label: '정해 둔 방', help: '적으면 유저가 방을 만드는 대신 이 방들이 열려요. 태블릿에 톡방 앱이 있어야 해요' },
    { k: 'notices', kind: 'rows', of: 'messenger.notice', ...apps, label: '알림', help: '시스템이 보내는 톡이에요. AI를 부르지 않아요' },
    { k: 'people', kind: 'map', of: 'messenger.person', ...apps, label: '사람' },
    { k: 'context', kind: 'tpl', ...apps, label: '지금 상황', help: '톡을 쓸 때 AI에게 같이 가는 한 줄이에요' },
    { k: 'carry', kind: 'pick', ...apps, label: '본편에 싣기', of: [['day', '오늘 나눈 톡을 이야기에 이어요']] },
    { k: 'css', kind: 'css', label: '패널 CSS' },
  ] },
  'messenger.room': { title: '방', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID' },
    { k: 'label', kind: 'text', label: '방 이름', help: '단체방과 알림 방에는 꼭 있어야 해요' },
    { k: 'icon', kind: 'icon', label: '아이콘' },
    { k: 'sub', kind: 'tpl', label: '밑글' },
    { k: 'members', kind: 'members', of: 'messenger.member', label: '사람', help: '둘 이상이면 단체방이에요' },
    { k: 'when', kind: 'expr', label: '열리는 조건' },
    { k: 'notice', kind: 'bool', label: '알림 전용', help: '글을 쓸 수 없는 방이에요' },
  ] },
  'messenger.member': { title: '방에 있는 사람', f: [
    { k: 'name', kind: 'text', need: true, label: '이름' },
    { k: 'when', kind: 'expr', label: '있는 조건' },
  ] },
  'messenger.notice': { title: '알림', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID' },
    { k: 'room', kind: 'room', need: true, label: '올 방' },
    { k: 'from', kind: 'text', label: '보낸 사람' },
    { k: 'when', kind: 'expr', need: true, label: '오는 조건', help: '거짓이다가 참이 될 때 한 통 와요' },
    { k: 'key', kind: 'calc', label: '다시 올 기준', help: '조건이 참인 채로 이 값이 바뀌면 또 와요. 매주 오는 것은 주 번호를 적어요 — 빨리 가기로 건너뛰어도 안 빠져요', ex: 'week' },
    { k: 'title', kind: 'tpl', label: '제목' },
    { k: 'text', kind: 'tpl', need: true, label: '글' },
    { k: 'go', kind: 'tab', label: '누르면 여는 앱' },
    { k: 'quiet', kind: 'bool', label: '조용히', help: '안 읽은 수를 안 올려요. 내가 누른 일의 영수증에 써요' },
  ] },
  'messenger.person': { title: '톡 상대', f: [
    { k: 'voice', kind: 'area', label: '톡 말투' },
    { k: 'now', kind: 'tpl', label: '지금 하는 일', help: 'AI가 답을 쓸 때 봐요' },
    { k: 'status', kind: 'tpl', label: '이름 밑의 상태' },
    { k: 'away', kind: 'obj', of: 'messenger.away', label: '자리 비움' },
    { k: 'onTalk', writer: '톡', kind: 'effects', label: '그날 첫 답장의 효과', ex: [{ set: 'mood', expr: 'mood + 1' }] },
  ] },
  'messenger.away': { title: '자리 비움', f: [
    { k: 'when', kind: 'expr', need: true, label: '조건', help: '참이면 AI를 부르지 않고, 보낸 톡만 남아요' },
    { k: 'say', kind: 'tpl', label: '대신 보일 글', ex: '방송 중이라 나중에 봐요' },
  ] },

  // ── 주간 일정 · 빨리 가기 ──
  schedule: { title: '주간 일정', f: [
    { k: 'label', kind: 'text', def: '이번 주 일정', label: '버튼 이름' },
    { k: 'icon', kind: 'icon', def: '📅', label: '아이콘' },
    { k: 'days', ref: 'vars', writer: '일정', kind: 'dict', label: '요일 칸', help: '요일마다 enum 변수 하나예요. 사람별 배정과 같이 못 써요', ex: { 월: 'job_mon' } },
    { k: 'crew', kind: 'rows', of: 'schedule.crew', label: '사람별 배정', help: '사람마다 담당 하나와 쉬는 날을 골라요. 요일 칸과 같이 못 써요' },
    { k: 'restDays', kind: 'dictNames', label: '쉬는 요일', help: '쉬는 날 변수의 값마다 어느 요일에 쉬는지 적어요', ex: { '2일': ['수', '토'] } },
    { k: 'restWord', kind: 'text', def: '휴식', label: '쉬는 날의 글' },
    { k: 'dayInfo', kind: 'dict', ref: 'tpl', label: '요일 글', help: '배정 화면 맨 위에 요일마다 한 줄씩 보여 줘요. {변수}를 쓸 수 있어요. 사람별 배정에서만 보여요', ex: { 월: '{menu_mon}' } },
    { k: 'off', kind: 'expr', label: '다 같이 쉬는 날', help: '이 조건이 맞는 날은 정해 둔 요일이 아니어도 모두 쉬어요. 명절에 써요', ex: 'day_kind == "holiday"' },
    { k: 'settleDay', kind: 'weekday', label: '정산날', help: '이날에는 칸을 두지 않아요. 빨리 가기는 여기까지 가요' },
    { k: 'fastForward', kind: 'obj', of: 'schedule.fastForward', label: '빨리 가기' },
  ] },
  'schedule.crew': { title: '사람별 배정', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '조건식에서 today_ID로 그 사람의 오늘 일을 읽어요' },
    { k: 'label', kind: 'text', need: true, label: '이름' },
    { k: 'job', writer: '일정', kind: 'var', of: ['enum'], need: true, label: '담당 변수' },
    { k: 'rest', writer: '일정', kind: 'var', of: ['enum'], label: '쉬는 날 변수' },
    { k: 'week', writer: '일정', kind: 'var', of: ['list'], label: '요일별 변수', help: '목록 변수를 적으면 요일마다 다른 일을 맡길 수 있어요. 바꾼 날만 담겨요' },
    { k: 'when', kind: 'expr', label: '있는 조건', help: '아직 안 온 사람은 거짓이에요' },
    { k: 'info', kind: 'tpl', label: '상태 글', ex: '컨디션 {condition}' },
  ] },
  'schedule.fastForward': { title: '빨리 가기', f: [
    { k: 'label', kind: 'text', def: '빨리 가기', label: '단추 이름' },
    { k: 'days', kind: 'weekdays', need: true, label: '쓸 수 있는 요일' },
    { k: 'confirm', kind: 'text', label: '누르기 전 경고 글' },
    { k: 'stopWhen', kind: 'expr', label: '멈춤 조건', ex: 'fuel <= 0' },
    { k: 'stopLabel', kind: 'tpl', label: '멈춘 까닭', ex: '연료가 떨어졌다' },
    { k: 'report', kind: 'vars', label: '날마다 보여 줄 변수' },
    { k: 'guide', kind: 'area', label: '몰아 쓰기 지침' },
  ] },

  // ── VN 무대 ──
  vn: { title: 'VN 무대', f: [
    { k: 'on', kind: 'bool', need: true, label: 'VN 무대 켜기' },
    { k: 'layout', kind: 'pick', def: 'right', label: '전체화면 배치', of: [['right', 'UI 1 — 왼쪽 무대 · 오른쪽 기둥'], ['center', 'UI 2 — 가운데 기둥 · 양옆 인물']] },
    { k: 'read', kind: 'pick', def: 'scroll', label: '전체화면에서 읽는 법', of: [['scroll', '스크롤'], ['click', '누를 때마다 한 묶음씩']] },
    { k: 'stagePct', kind: 'num', def: 60, of: [25, 85], label: '메시지 안 무대 높이 (%)' },
    { k: 'sideW', kind: 'num', def: 28, of: [18, 50], label: '기둥 폭 (%)' },
    { k: 'statusPct', kind: 'num', def: 34, of: [0, 60], label: '상태창 칸 최대 높이 (%)' },
    { k: 'buttonsPct', kind: 'num', def: 15, of: [0, 30], label: '단추 칸 높이 (%)' },
    { k: 'figPct', kind: 'num', def: 100, of: [60, 150], label: '전체화면 인물 크기 (%)' },
    { k: 'leave', kind: 'bool', def: true, label: '떠난 사람은 내려보내기', help: '장면이 바뀐 뒤 안 나오거나 한참 조용한 사람을 무대에서 내려요. 끄면 자리를 뺏길 때까지 서 있어요' },
    { k: 'names', kind: 'dict', label: '이름표', help: '그림 이름의 첫 낱말마다 화면에 보일 이름을 적어요', ex: { ann: '앤' } },
    { k: 'actions', kind: 'actions', label: '전체화면 단추 칸에 둘 액션', help: '하루 마감처럼 자주 쓰는 것만 둬요' },
    { k: 'bg', kind: 'obj', of: 'vn.bg', label: '배경' },
    { k: 'fx', kind: 'obj', of: 'vn.fx', label: '움직임' },
    { k: 'bgm', kind: 'rows', of: 'vn.bgm', label: '배경음악', help: '위에서부터 처음 맞는 곡이 전체화면에서 흘러요. 조건 없는 곡은 맨 뒤에 둬요' },
    { k: 'guide', kind: 'rows', of: 'vn.guide', label: '게임 방법', help: '시작 화면의 [게임 방법]이 여는 장면들이에요. AI를 부르지 않아요' },
    { k: 'css', kind: 'css', label: '무대 CSS' },
  ] },
  'vn.bg': { title: '배경', f: [
    { k: 'pattern', kind: 'text', def: 'bg.{place}.{time}.{weather}', label: '배경 그림 이름 꼴', help: '{place} · {time} · {weather} 자리에 아래 낱말이 들어가요' },
    { k: 'placeVar', kind: 'var', of: ['enum', 'text'], label: '장소 변수', help: '지도가 있으면 안 적어도 돼요' },
    { k: 'places', kind: 'words', of: 'vn.word', label: '장소 낱말', ex: { 부엌: 'kitchen' } },
    { k: 'times', kind: 'rows', of: 'vn.word', label: '시간대', ex: [{ word: 'night', when: 'hour >= 20 or hour < 5' }] },
    { k: 'weatherVar', kind: 'var', of: ['enum', 'text'], label: '날씨 변수' },
    { k: 'weather', kind: 'dict', label: '날씨 낱말', ex: { 비: 'rain' } },
    { k: 'fallback', kind: 'obj', of: 'vn.fallback', label: '그림이 없을 때', help: '그 시간이나 날씨의 그림이 없으면 대신 찾을 낱말이에요' },
  ] },
  'vn.word': { title: '낱말', f: [
    { k: 'word', kind: 'text', need: true, label: '낱말' },
    { k: 'when', kind: 'expr', need: true, label: '조건' },
  ] },
  'vn.fallback': { title: '대신할 낱말', f: [
    { k: 'time', kind: 'names', label: '시간', ex: ['day'] },
    { k: 'weather', kind: 'names', label: '날씨', ex: ['clear'] },
  ] },
  'vn.fx': { title: '움직임', f: [
    { k: 'breathe', kind: 'bool', label: '숨쉬기' },
    { k: 'enter', kind: 'bool', label: '등장' },
    { k: 'drift', kind: 'bool', label: '배경이 천천히 다가오기' },
    { k: 'power', kind: 'num', def: 1, of: [0.3, 2], label: '세기' },
    { k: 'mood', kind: 'obj', of: 'vn.mood', label: '표정 효과', help: '가끔 나오는 표정만 넣어요' },
    { k: 'sound', kind: 'dictNames', label: '표정 소리', help: '카드에 넣은 mp3 이름마다 그 소리를 낼 표정을 적어요', ex: { se_surprise: ['surprised'] } },
    { k: 'sky', kind: 'rows', of: 'vn.sky', label: '날씨 효과' },
    { k: 'indoor', kind: 'names', label: '실내 장소', help: '여기 적은 곳에는 비와 눈이 안 내려요' },
  ] },
  'vn.mood': { title: '표정 효과', f: [
    { k: 'pop', kind: 'names', label: '톡 튀기', ex: ['surprised'] },
    { k: 'shake', kind: 'names', label: '흔들기', ex: ['angry'] },
    { k: 'close', kind: 'names', label: '얼굴로 다가오기', ex: ['embarrassed'] },
    { k: 'sink', kind: 'names', label: '가라앉기', ex: ['sad'] },
  ] },
  'vn.sky': { title: '날씨 효과', f: [
    { k: 'fx', kind: 'pick', need: true, label: '효과', of: [['rain', '비'], ['snow', '눈'], ['heat', '무더위']] },
    { k: 'when', kind: 'expr', need: true, label: '조건', ex: 'weather == "비"' },
  ] },
  'vn.bgm': { title: '배경음악', f: [
    { k: 'name', kind: 'asset', need: true, label: '곡 이름', help: '카드에 넣은 mp3 이름이에요' },
    { k: 'when', usage: '배경음악', kind: 'expr', label: '조건' },
    { k: 'packs', kind: 'names', label: '그림 팩', help: '그 팩의 그림이 나온 때부터 그 글이 끝날 때까지 흘러요' },
    { k: 'skip', kind: 'names', label: '뺄 그림' },
  ] },
  'vn.guide': { title: '게임 방법 장면', f: [
    { k: 'text', kind: 'tpl', need: true, label: '글', help: '따옴표로 시작하면 이름표가 붙어요. 세 문장 안쪽이 좋아요', ex: '“여기가 부엌이에요.”' },
    { k: 'img', kind: 'tpl', label: '그림 이름', ex: 'ann.smile' },
    { k: 'cue', kind: 'tpl', label: '장소', ex: '부엌 | 밤' },
    { k: 'when', kind: 'expr', label: '조건' },
  ] },

  statusUI: { area: '상태창', title: '상태창', tab: 'status', f: [
    field('mode', '표시 방식'), field('layout', '배치'), field('theme', '테마'), field('customCSS', '사용자 스타일', 'css'),
    field('collapsible', '접기 가능', 'bool', { def: true }), template, child('templates', '조건부 템플릿', 'statusUI.template'),
    child('groups', '그룹', 'statusUI.group'), field('actionHint', '행동 힌트'), field('highlights', '강조'),
    field('changeLog', '변화 기록'), field('position', '표시 위치'),
    { k: 'start', kind: 'bool', label: '인사말 밑에도 상태창' },
    { k: 'panels', kind: 'bool', label: '상태창에 패널 단추' },
    { k: 'hidePanelActions', kind: 'bool', label: '태블릿에 있는 단추는 상태창에서 빼기', help: '걸어 둔 것은 취소할 수 있게 남아요' },
    { k: 'startTemplate', kind: 'html', label: '시작 화면', help: '상태창 대신 보일 화면이에요. {opens} 자리에 패널 단추가 나와요' },
    { k: 'startText', kind: 'tpl', label: '[시작]이 보낼 말', ex: '시작' },
  ] },

  calendar: { title: '달력', tab: 'calendar', f: [
    name, icon, note, css, variable('list', '일정 목록', list, '달력'),
    { k: 'soon', kind: 'num', def: 7, label: '며칠 앞까지 AI에게 알릴까', help: '이만큼 안에 오는 날과 약속이 day_soon에 담겨요. 0이면 안 담아요' },
    { k: 'marks', kind: 'rows', of: 'calendar.mark', label: '날' },
    { k: 'counts', kind: 'rows', of: 'calendar.count', label: '계산으로 나오는 날', help: '납품 마지막 날처럼 며칠 뒤인지 식으로 정하는 날이에요' },
    { k: 'picks', kind: 'rows', of: 'calendar.pick', label: '유저가 정하는 날', help: '달력에서 날을 누르면 이 단추가 나와요. 내 생일에 쓰면 좋아요' },
    { k: 'peek', kind: 'obj', of: 'calendar.peek', label: '앞날 칸의 작은 그림', help: '일기예보를 넣기 좋아요' },
  ] },
  'calendar.mark': { title: '날', f: [
    name, field('month', '월', 'num'), field('dom', '일', 'num'), field('year', '연도', 'num'), field('weekday', '요일', 'weekday'), note,
    { k: 'id', kind: 'text', label: '내부 ID', help: '영문으로 적어요. 적으면 조건식이 day_id로 읽고 메인 AI도 그날을 알아요', ex: 'harvest' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '🌾' },
    { k: 'kind', kind: 'pick', label: '종류', of: [['festival', '축제'], ['holiday', '휴일'], ['birthday', '생일'], ['small', '기념일']] },
    { k: 'nth', kind: 'num', label: '몇째 요일', help: '요일과 같이 적어요. 셋째 토요일이면 3, 마지막이면 -1이에요' },
    { k: 'days', kind: 'num', def: 1, label: '며칠 이어지나' },
    { k: 'skip', kind: 'weekday', label: '건너뛸 요일', help: '이 요일에 걸리면 다음 날로 미뤄요. 대체 휴일이에요' },
    { k: 'on', kind: 'var', of: ['text'], label: '날짜를 담은 변수', help: '값은 08-09나 2187-05-13처럼 적어요. 해까지 적으면 그해부터 해마다 와요' },
    { k: 'plus', kind: 'num', label: '그날부터 며칠 뒤 한 번', help: '100일 기념에 써요. 위의 변수에 해까지 적혀 있어야 해요', ex: '100' },
    { k: 'first', kind: 'text', label: '바로 그날에 보일 이름', help: '태어난 그날처럼 처음 한 번만 보이는 이름이에요', ex: '카나타 탄생' },
    { k: 'when', kind: 'expr', label: '있는 조건', ex: 'kanata_in' },
    { k: 'tell', kind: 'tpl', label: '그날 AI에게 줄 한 줄', help: '안 적으면 날짜 메모가 가요', ex: '광장에서 마을 사람들과 상을 차린다' },
    { k: 'called', kind: 'text', label: 'AI에게 줄 이름', help: '내 생일처럼 누구의 것인지 모를 이름일 때 적어요', ex: '매니저의 생일' },
    { k: 'perks', kind: 'tpls', label: '그날 달라지는 것', help: '달력에서 그날을 누르면 보여요. 규칙은 따로 만들어야 해요', ex: ['간식 효과가 두 배'] },
    { k: 'mini', kind: 'bool', label: '칸 구석에 그림만', help: '자주 오는 날에 켜요. 이름은 눌렀을 때 보여요' },
    { k: 'lead', kind: 'obj', of: 'calendar.lead', label: '앞에 걸치는 띠', help: '그날까지 이어지는 기간이에요. 조건식은 lead_id(지금)와 lead_next_in(며칠 뒤)으로 읽어요' },
  ] },
  'calendar.lead': { title: '앞에 걸치는 띠', f: [
    { k: 'label', kind: 'text', label: '이름', ex: '명절 대목' },
    { k: 'weekday', kind: 'weekday', label: '이 요일부터', help: '그날 앞의 이 요일을 거꾸로 세요' },
    { k: 'count', kind: 'num', def: 1, label: '몇 번 앞의 요일부터', ex: '2' },
    { k: 'only', kind: 'bool', label: '띠 없이 그 요일 하루만', help: '일요일 하루에만 표시하고, 조건식도 그날에만 참이에요' },
    { k: 'days', kind: 'num', label: '며칠 앞부터', help: '요일 대신 날 수로 정할 때 적어요', ex: '14' },
    { k: 'note', kind: 'text', label: '설명', ex: '일요일 장터에서 꿀에 웃돈' },
    { k: 'icon', kind: 'text', label: '그림글자', ex: '🏮', help: '안 적으면 📈' },
    { k: 'peak', kind: 'text', label: '그 요일 칸에 적을 말', ex: '웃돈' },
    { k: 'short', kind: 'text', label: '한 해 보기에 붙일 말', ex: '꿀' },
  ] },
  'calendar.count': { title: '계산으로 나오는 날', f: [
    { k: 'label', kind: 'text', need: true, label: '이름', ex: '납품 마지막 날' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '🚚' },
    { k: 'in', kind: 'calc', need: true, label: '며칠 뒤', help: '오늘이면 0이에요', ex: 'tank_left' },
    { k: 'every', kind: 'num', label: '며칠마다 되풀이', ex: '7' },
    { k: 'when', kind: 'expr', label: '보이는 조건', ex: 'order_left > 0' },
  ] },
  'calendar.pick': { title: '유저가 정하는 날', f: [
    { k: 'label', kind: 'text', need: true, label: '이름', ex: '내 생일' },
    { k: 'icon', kind: 'icon', label: '아이콘', ex: '🎂' },
    { k: 'var', writer: '달력', kind: 'var', of: ['text'], need: true, label: '날짜를 담을 변수' },
    { k: 'year', kind: 'bool', label: '해까지 적기', help: '100일이나 몇 주년을 셀 날이면 켜요' },
    { k: 'when', kind: 'expr', label: '단추가 보이는 조건' },
  ] },
  'calendar.peek': { title: '앞날 칸의 작은 그림', f: [
    { k: 'days', kind: 'num', def: 7, label: '며칠 앞까지' },
    { k: 'icon', kind: 'calc', need: true, label: '그림을 고르는 식', help: '이 식에서 ahead는 며칠 뒤인지예요. 오늘이면 0이에요', ex: 'ahead == 0 and weather == "비" ? "🌧️" : ""' },
  ] },

  // ── 시간 체계 ──
  time: { title: '시간 체계', f: [
    { k: 'start', kind: 'text', need: true, label: '시작 시점', ex: '2026-04-01 07:30' },
    { k: 'advance', kind: 'pick', def: 'explicit', label: '시간이 흐르는 법', of: [['explicit', '이야기에서 흐른 만큼'], ['perTurn', '한 번 보낼 때 하루 (옛 방식)']] },
    { k: 'calendar', kind: 'pick', def: 'gregorian', label: '달력', of: [['gregorian', '실제 달력'], ['flat30', '한 달 30일']] },
    { k: 'expose', kind: 'names', label: '식에서 읽을 이름', help: 'date · clock · weekday · season · year · month · dom · hour · minute · elapsed에서 골라요', ex: ['date', 'clock', 'weekday', 'hour'] },
    { k: 'weekdays', kind: 'names', label: '요일 이름', help: '월요일부터 일곱 개예요' },
    { k: 'seasons', kind: 'names', label: '계절 이름', help: '봄부터 네 개예요' },
    { k: 'format', kind: 'obj', of: 'time.format', label: '표시 꼴' },
    { k: 'startRandom', kind: 'obj', of: 'time.startRandom', label: '시작 시점 무작위' },
    { k: 'pins', kind: 'rows', of: 'time.pin', label: '시간 고정표', help: '정해 둔 행동은 늘 이만큼 걸려요' },
    { k: 'byAction', kind: 'bool', label: '단추가 정한 시간만 세기', help: '효과가 skip_min이나 skip_day를 정한 액션을 누른 전송에서는 보조 AI가 시간을 또 보태지 않아요' },
  ] },
  'time.format': { title: '표시 꼴', f: [
    { k: 'date', kind: 'text', def: 'YYYY-MM-DD', label: '날짜' },
    { k: 'clock', kind: 'text', def: 'HH:mm', label: '시각' },
  ] },
  'time.startRandom': { title: '시작 시점 무작위', f: [
    { k: 'year', kind: 'range', label: '년' }, { k: 'month', kind: 'range', label: '월' }, { k: 'dom', kind: 'range', label: '일' },
    { k: 'hour', kind: 'range', label: '시', ex: [6, 22] }, { k: 'minute', kind: 'range', label: '분' },
  ] },
  'time.pin': { title: '시간 고정', f: [
    { k: 'label', kind: 'text', label: '이름' },
    { k: 'action', kind: 'action', label: '액션' },
    { k: 'mentions', kind: 'names', label: '낱말', help: '액션 대신 유저의 말에 이 낱말이 있으면 걸려요' },
    { k: 'min', kind: 'num', need: true, label: '걸리는 시간 (분)' },
    { k: 'mode', kind: 'pick', def: 'set', label: '방식', of: [['set', '이만큼으로 정하기'], ['add', '더하기']] },
  ] },

  // ── 에셋 팩 ──
  assets: { title: '에셋 팩', f: [
    { k: 'by', kind: 'pick', label: '그림을 고르는 쪽', of: [['main', '본문 AI가 글 속에'], ['aux', '보조 AI가 맨 앞에 한 장'], ['aux_flow', '보조 AI가 글 사이에 여러 장']] },
    { k: 'moduleManifests', kind: 'bool', label: '모듈이 가져온 팩도 쓰기' },
    { k: 'fill', kind: 'bool', label: '빠진 그림 채우기', help: '본문 AI가 그림 태그를 빠뜨린 응답이면 보조 AI가 대사마다 채워요. VN 무대를 켠 봇은 안 적어도 켜져 있어요' },
    { k: 'packs', kind: 'rows', of: 'assets.pack', label: '팩' },
  ] },
  'assets.pack': { title: '팩', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID' },
    { k: 'source', kind: 'text', label: '출처' },
    { k: 'format', kind: 'text', need: true, label: '그림 태그 꼴', ex: '<img="{name}">' },
    { k: 'sep', kind: 'text', def: '_', label: '이름 사이 글자', ex: '.' },
    { k: 'when', kind: 'expr', label: '쓰는 조건' },
    { k: 'usage', kind: 'text', label: '쓰임새', help: '언제 부르는지 한 줄로 적어요. 말할 때마다 한 장처럼 매번 할 일로 적어야 해요' },
    { k: 'chars', kind: 'names', label: '맡는 인물' },
    { k: 'slots', kind: 'rows', of: 'assets.slot', need: true, label: '이름의 칸' },
    { k: 'verify', kind: 'bool', def: true, label: '그림이 있는지 확인' },
    { k: 'enabled', kind: 'bool', def: true, label: '쓰기' },
    { k: 'origin', kind: 'text', inner: true, label: '모듈에서 온 팩 표시' },
  ] },
  'assets.slot': { title: '이름의 칸', f: [
    { k: 'id', kind: 'text', need: true, label: '내부 ID', help: '인물 칸은 who로 적어요' },
    { k: 'label', kind: 'text', edit: true, label: '표시명' },
    { k: 'values', kind: 'names', need: true, label: '들어갈 낱말' },
    { k: 'optional', kind: 'bool', label: '없어도 됨' },
    { k: 'fallback', kind: 'text', label: '못 찾으면 쓸 낱말' },
  ] },
};

/** 최상위 키 → 절. 여기 없는 최상위 키는 이 표가 안 본다 */
const ROOTS = ['party', 'stream', 'achievements', 'papers', 'bonds', 'gazette', 'arcade', 'messenger', 'schedule', 'vn', 'time', 'assets',
  ...Object.keys(FIELDS).filter(k => FIELDS[k].tab)];

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

/** 스키마에서 표가 아는 자리를 차례로 부른다 — fn(절 이름, 그 자리의 객체, 경로). 형이 틀린 자리는 건너뛴다(오류는 검사기 몫) */
function walk(schema, fn) {
  const go = (sec, o, path) => {
    const S = FIELDS[sec];
    if (!S || !isObj(o)) return;
    fn(sec, o, path);
    for (const c of S.f) {
      if (typeof c.of !== 'string') continue;
      const v = o[c.k], at = `${path}.${c.k}`;
      if (v == null) continue;
      if (c.kind === 'obj' || (c.single && isObj(v))) go(c.of, v, at);
      else if (c.kind === 'rows' || c.kind === 'members') { if (Array.isArray(v)) v.forEach((x, i) => go(c.of, x, `${at}[${i}]`)); }
      else if (c.kind === 'map') { if (isObj(v)) for (const [n, x] of Object.entries(v)) go(c.of, x, `${at}.${n}`); }
      else if (c.kind === 'words') { if (isObj(v)) for (const [n, l] of Object.entries(v)) if (Array.isArray(l)) l.forEach((x, i) => go(c.of, x, `${at}.${n}[${i}]`)); }
    }
  };
  for (const r of ROOTS) {
    const v = schema?.[r], shape = FIELDS[r].shape;
    if (shape && Array.isArray(v)) v.forEach((x, i) => go(r, x, '$.' + r + '[' + i + ']'));
    else if (shape !== 'rows') go(r, v, '$.' + r);
  }
}

const NAMES = Object.fromEntries(Object.entries(FIELDS).map(([s, S]) => [s, new Set(S.f.map((c) => c.k))]));

/** 표에 없는 칸 — [{ path, key, sec, title, known }]. 밑줄로 시작하는 칸은 제작자 메모라 넘어간다 */
function unknownFields(schema) {
  const out = [];
  walk(schema, (sec, o, path) => {
    for (const k of Object.keys(o)) if (!NAMES[sec].has(k) && !k.startsWith('_')) out.push({ path, key: k, sec, title: FIELDS[sec].title, known: [...NAMES[sec]] });
  });
  return out;
}

/** 검사기가 부른다 — 글을 여기 두는 까닭: AI 규격서가 validateSchema의 원문을 싣는다 */
function warnUnknown(schema, warn) {
  for (const u of module.exports.unknownFields(schema)) {
    // 후보 풀의 검사기는 독립 호출도 받는다. 표시 조건 오타에는 전용 안내를 쓴다.
    if (u.sec === 'pools' || u.sec.startsWith('pools.')) continue;
    if (u.key === 'when' && (u.sec === 'statusUI.group' || u.sec === 'statusUI.item')) {
      warn(u.path + '.when', '상태창의 표시 조건은 showWhen에 적습니다 — when은 읽지 않아서 늘 보입니다');
      continue;
    }
    warn(u.path, `알 수 없는 칸 '${u.key}' — 엔진이 읽지 않아요 (${u.title}에서 쓰는 칸: ${u.known.join(', ')})`);
  }
}

module.exports = { FIELDS, ROOTS, walk, unknownFields, warnUnknown };
