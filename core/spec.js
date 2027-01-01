// 📐 신기능 규격 글 (v1.52.0) — AI에게 주는 글. 칸 이름은 fields.js의 표에서 나오고, 여기는 언제 쓰고 어떻게 짜는지와 예제를 맡는다.
// 설계: docs/design-기초공사.md §5. 글은 AI가 읽는다 — 이 봇(바이오로이드)을 만들며 배운 것을 규칙으로 옮겼다(§7).
//
// 예제 조각은 전부 같은 작은 우유 가게다. BASE에 차례로 얹으면 돌아가는 봇이 되고, 테스트/test-spec.js가 진짜 검사기에 넣어 본다.
// 예제가 규칙을 이긴다(ai-mistakes.md) — 예제에 나쁜 버릇을 넣지 말 것.

const { FIELDS } = require('./fields');

const KIND = {
  text: '글', tpl: '{변수} 글', area: '긴 글', html: '{변수} HTML', css: 'CSS', icon: '이모지', num: '숫자', bool: 'true/false', expr: '조건식', calc: '식',
  var: '변수 id', action: '액션 id', tab: '탭 id', room: '방 id', asset: '에셋 이름', weekday: '요일', names: '글 배열', tpls: '{변수} 글 배열', vars: '변수 id 배열',
  actions: '액션 id 배열', weekdays: '요일 배열', range: '[최소, 최대]', nums: '숫자 배열', dict: '{ 이름: 글 }', dictNames: '{ 이름: [글] }', effects: '[{ set, expr }]',
};
const kindText = (c) => {
  if (c.kind === 'json') return c.shape;
  if (c.checkpoints) return '효과 배열';
  if (c.single) return c.of + ' 하나 또는 배열';
  if (c.shorthand) return '[' + c.of + ' 또는 글]';
  if (c.kind === 'pick') return c.of.map(([v]) => `"${v}"`).join('|');
  if (c.kind === 'var') return `변수 id(${c.of.join('·')})`;
  if (c.kind === 'num' && Array.isArray(c.of)) return `${c.of[0]}~${c.of[1]}`;
  const at = `\`${c.of}\``;
  return { obj: `{ ${at} }`, rows: `[ ${at} ]`, map: `{ 이름: ${at} }`, members: `["이름" 또는 ${at}]`, words: `{ 이름: "낱말" 또는 [ ${at} ] }` }[c.kind] || KIND[c.kind];
};

/** 표 → AI용 칸 목록. 절 하나가 한 줄이고, 딸린 절도 따라온다. skip = 이미 적은 절 */
function fieldLines(roots, skip = new Set(), compact = false) {
  const out = [], go = (sec) => {
    if (skip.has(sec) || !FIELDS[sec]) return;
    skip.add(sec);
    const f = FIELDS[sec].f.filter((c) => !c.inner && !c.edit && !c.short);
    const cell = c => `\`${c.k}\`${c.need ? '*' : ''}` + (compact ? '' : ` ${kindText(c)}(${c.label})`);
    const shape = FIELDS[sec].shape;
    const title = FIELDS[sec].title + (shape === 'rows' ? ' 배열' : shape === 'both' ? ' 하나 또는 배열' : '');
    out.push(`- \`${sec}\` ${title}: ${f.map(cell).join(compact ? ' ' : ' · ')}`);
    for (const c of f) if (typeof c.of === 'string') go(c.of);
  };
  roots.forEach(go);
  return out;
}
const FIELD_LEGEND = '`*` = 꼭 필요. `{변수} 글` = 자리표시자(`{gold}`, `{milk > 0 ? "있음" : "없음"}`)를 넣을 수 있는 글. 백틱 안의 이름은 아래에 적힌 딸린 묶음입니다.';

const SPEC = {
  close: {
    title: '바로 처리와 하루 닫기 (actions[].instant · dayClose)', roots: [],
    rules: [
      '- `instant: true` — 걸어 두지 않고 **누르는 자리에서** 효과를 냅니다. 장부만 바뀌는 일(팔기 · 갚기 · 고르기 · 켜고 끄기)에 쓰세요. 한 일은 `inject` 글이 다음 전송에 한 줄로 모여 AI에게 갑니다.',
      '- 이야기에 장면이 남을 일(외출 · 만나기 · 잠)은 `instant` 없이 두세요 — 걸어 두었다가 다음 말과 함께 나갑니다.',
      '- `instant` 액션의 effects는 `set` · `list`만, `rand()` 금지. `check` · `dayClose` · `mode: "hold"` · `keywords` · `offstage`와 같이 못 씁니다.',
      '- `dayClose: true` — **하루를 닫는 액션. 봇에 하나만** 둡니다. 날마다 할 정산(생산 · 소모 · 이자 · 날씨)은 전부 이 액션의 effects에 모으세요. 유저가 채팅으로 하루를 넘겨도 이 액션이 대신 돌아서 정산이 두 벌로 안 갈라집니다.',
      '- 하루에 대화가 여러 번 오갑니다. **날마다의 정산을 `rules.onTurn`에 적으면 응답마다 돕니다** — 하루 닫기로 옮기세요.',
      '- 하루 닫기의 시간은 다음 아침까지 가는 식으로: `skip_min` = `((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1` (아침 7시). `skip_day + 1`은 밤 11시에 자면 다음 날 밤 11시가 됩니다.',
      '- **자정을 넘기는 것만으로는 하루 닫기가 돌지 않습니다.** 단추를 눌렀을 때와, 보조 AI가 "다음 날이 됐다"고 알릴 때 돕니다. 그때도 그 액션의 `when`을 보니, 저녁에만 열어 두면 낮에 "한숨 자고 다음 날"이라고 한 말이 정산되지 않습니다 — 조건은 꼭 필요한 것만.',
      '- **굴린 결과를 그 장면에서 말하게 하려면** 걸어 두는 단추의 effects에서 `rand()`(정수)로 굴려 변수에 담고, 그 변수를 `promptState.template`에 보이세요. 본문 AI가 쓰기 전에 정해집니다. `rules.onTurn`과 사건에서 굴린 것은 다음 전송에야 보입니다.',
      '- `inject`의 `{변수}`는 `instant` 액션에서만 채워집니다. 걸어 두는 액션의 `inject`에는 글만 적으세요. `mode: "hold"`는 다시 누를 때까지 켜져 있고 보낼 때마다 효과가 도는 단추입니다.',
      '- `detours: [{ when, effects, inject }]` — **끼어들기**. 걸어 둔 단추를 눌러 보냈는데 조건이 맞으면 그 일이 대신 오고, 원래 액션은 안 한 것이 됩니다(하루를 마치려는데 누가 문을 두드린다 · 떠나려는데 길이 막혔다). 효과로 조건을 꺼서 다시 누르면 할 수 있게 하세요. `inject`의 `{변수}`는 채워집니다.',
      '- 숫자는 시스템이, 글은 AI가 맡습니다. 매출 · 이자 · 생산량을 보조 AI에게 열지 말고(`updater.allow`에 넣지 말고) 액션의 식으로 셈하세요.',
      '- 하루 닫기는 안 해도 손해가 없게 만드세요. 심코어는 이야기를 돕는 쪽이지 유저를 묶는 쪽이 아닙니다.',
    ],
    example: { actions: [
      { id: 'sell_milk', label: '🥛 우유 팔기', mode: 'oneshot', instant: true, when: 'milk > 0', inject: '우유를 모두 팔았다.', effects: [{ set: 'gold', expr: 'gold + milk * 10' }, { set: 'milk', expr: '0' }] },
      { id: 'pay_rent', label: '🏦 임대료 내기', mode: 'oneshot', instant: true, when: 'rent_due == 1 and gold >= 200', inject: '이번 주 임대료를 냈다.', effects: [{ set: 'gold', expr: 'gold - 200' }, { set: 'rent_due', expr: '0' }] },
      { id: 'day_end', label: '🌙 하루 마감', mode: 'oneshot', dayClose: true, inject: '하루 일을 마쳤다. 밤을 짧게 그리고 다음 날 아침에서 이어 간다.', effects: [
        { set: 'milk', expr: 'milk + (today_ann == "우유" ? 6 + shelf * 2 : 0)' }, { set: 'rent_due', expr: 'weekday == "토" ? 1 : rent_due' }, { set: 'soap', expr: 'soap + soap_order' }, { set: 'soap_order', expr: '0' },
        { set: 'skip_min', expr: '((7*60 - (hour*60 + minute)) + 1439) % 1440 + 1' }] },
    ] },
  },
  tablet: {
    title: '태블릿 (party.nav: "apps")', roots: ['party'],
    rules: [
      '- 화면에 표 · 단추 · 고를 것이 많은 봇(경영 · 육성 · 생존)에 쓰세요. `party.nav`를 `"apps"`로 하면 편성표 패널이 **팝업 태블릿**이 되고, `tabs[]` 하나가 앱 하나입니다. 상태창에는 늘 봐야 하는 것만 두고 나머지는 앱으로 옮기세요.',
      '- 앱에 들어가는 것 다섯: `slots`(고르는 자리 — enum 변수) · `actions`(단추 — **이미 있는 액션 id**) · `items`(사거나 올리는 것 — int 변수) · `template`(보여 주기만 하는 판) · `panel`(주간 일정 · 지도 · 톡방 · 방송을 통째로). 한 앱에 섞어도 됩니다.',
      '- 앱은 하는 일마다 하나, 4~8개. 한 화면이 길어지면 밑에 붙이지 말고 `under`로 **앱 안의 탭**을 만드세요(한 겹만).',
      '- **앱마다 `note`에 무엇을 하는 화면인지 한 줄**, 물건과 후보의 `note`에는 고르면 무엇이 좋아지는지 적으세요. 처음 하는 사람은 그것만 읽습니다.',
      '- **못 하는 것은 숨기지 말고 잠그고 까닭을 적으세요.** 단추는 액션의 `when` + `actionInfo`의 `button`(`{milk > 0 ? "팔기" : "재고 없음"}`), 후보는 `choices`의 `when` + `lock`, 물건은 `requires` + `requiresLabel`. 숨기면 그런 기능이 없는 줄 압니다.',
      '- `home.todo`는 오늘 챙길 일입니다. 조건이 맞는 줄만 보이니 급한 것부터 다섯 줄 안팎으로, `tab`으로 그 앱을 가리키세요.',
      '- 태블릿 안의 장부 단추(팔기 · 내기)는 `instant: true` 액션이어야 누르는 자리에서 바뀝니다. 가기 · 자기처럼 이야기로 이어질 단추는 걸어 두는 액션으로 같은 앱에 두고, 상태창에 또 나오지 않게 `statusUI.hidePanelActions: true`를 켜세요.',
      '- 소수로 줄어드는 값은 `{round(food)}`처럼 반올림해 보이세요.',
      '- `items`는 누를 때마다 변수가 1 오르고 비용이 `points`에서 빠집니다. `button: "사기"`를 적으면 사는 물건이 되고, 그 변수는 "오는 중"인 수입니다 — 하루 닫기에서 보관 변수로 옮기고 0으로 비우세요.',
      '- 자리에 인물을 앉히는 것이 아니면 `unique: false`. 늘 하나는 골라 두는 자리는 `keep: true`, 비울 수 있는 자리는 `empty` 값이 그 enum에 있어야 합니다.',
      '- `template` 판의 조각: `<div class="sct-bds">` 안에 `<div class="sct-bd">`(카드, `<h4>` 제목) · `sct-tr`(표 한 줄, `style="--c:1fr 80px"`가 칸 너비, 머리 줄은 `sct-th`를 더함) · `sct-stats` > `sct-stat`(`<small>`이름`</small>` + 숫자) · 색 `sct-c-ok` · `sct-c-warn` · `sct-c-bad`.',
      '- 처음 하는 사람이 태블릿을 찾을 수 있게 `statusUI.panels: true`도 켜세요. `portraits`와 `css`는 제작자 몫이라 만들지 마세요.',
    ],
    example: { party: {
      label: '태블릿', icon: '📟', nav: 'apps', unique: false, points: 'gold',
      home: { bar: ['{date} {weekday}', '{weather}'], right: '{gold}원', todo: [
        { when: 'rent_due == 1', text: '임대료 200원 내기', tab: 'ledger', tone: 'bad' }, { when: 'milk >= 10', text: '우유가 쌓였어요 — {milk}병', tab: 'ledger', tone: 'warn' }] },
      tabs: [
        { id: 'ledger', label: '장부', icon: '📒', note: '우유를 팔고 임대료를 내는 곳이에요.', badge: 'rent_due', page: '사고팔기', actions: ['sell_milk', 'pay_rent'], actionInfo: {
          sell_milk: { title: '우유 {milk}병', note: '모두 팔면 {milk * 10}원', button: '{milk > 0 ? "팔기" : "재고 없음"}' },
          pay_rent: { title: '임대료 200원', note: '토요일마다 나와요', button: '{rent_due == 0 ? "낼 것 없음" : gold < 200 ? "돈이 모자라요" : "내기"}' } } },
        { id: 'sheet', label: '현황판', under: 'ledger', template: '<div class="sct-bds"><div class="sct-bd"><h4>오늘</h4><div class="sct-tr" style="--c:1fr 90px"><span>가진 돈</span><b>{gold}원</b></div><div class="sct-tr" style="--c:1fr 90px"><span>우유</span><b>{milk}병</b></div></div></div>' },
        { id: 'shop', label: '가게', icon: '🛒', note: '산 물건은 다음 날 아침에 와요.', items: [
          { var: 'soap_order', label: '비누', icon: '🧼', group: '물건', note: '지금 {soap}개 있어요', cost: 15, max: 5, button: '사기' },
          { var: 'shelf', label: '선반', icon: '🪵', group: '시설', note: '하루에 우유가 2병씩 더 나와요', cost: '100 + shelf * 100', max: 3, requires: 'elapsed >= 7', requiresLabel: '둘째 주부터', inject: '선반을 {shelf}단으로 늘렸다.' }] },
        { id: 'plan', label: '일정', icon: '📅', panel: 'schedule' },
      ] } },
  },
  schedule: {
    title: '주간 일정과 빨리 가기 (schedule)', roots: ['schedule'],
    rules: [
      '- `time`이 켜진 봇만 됩니다. **사람별 배정 `crew`** 또는 **요일 칸 `days`** 가운데 하나만 쓰세요. 사람이 둘 이상이면 `crew`가 낫습니다.',
      '- `crew[]`의 `job`(담당)과 `rest`(쉬는 날 수)는 각각 enum 변수입니다. 칸마다 다른 변수를 쓰고, `rest`의 값마다 `restDays`에 쉬는 요일을 빠짐없이 적으세요.',
      '- 식에서 `today_<crew의 id>`(그 사람의 오늘 일, 쉬는 날이면 `restWord`)와 `today_job`을 읽습니다. 하루 닫기의 생산 식이 이것을 봅니다.',
      '- 요일마다 다른 일을 맡기려면 사람마다 빈 `list` 변수를 하나씩 만들어 `crew[].week`에 적으세요. 바꾼 날만 담기고, 나머지는 담당과 쉬는 날을 따릅니다. 식에서 `has(jobs_1, "우유")`는 정산날 다음 날 누가 우유를 맡았는가입니다.',
      '- `dayInfo`(요일 → 글)는 배정 화면 맨 위에 요일마다 보입니다. 그날 요리나 날씨처럼 배정을 맞출 것을 적으세요.',
      '- 일정 변수를 `updater.allow`에 넣지 마세요 — 패널에서 고르는 값입니다.',
      '- `settleDay`는 정산하는 요일입니다. `fastForward`(빨리 가기)는 하루 닫기 액션과 `settleDay`가 있어야 하고, 그날까지 하루씩 닫으며 갑니다. `days`에는 정산날과 그 전날을 빼고 적으세요.',
      '- `stopWhen`에는 그냥 지나가면 안 되는 위기(먹을 것이 떨어짐)를, `stopLabel`에는 그 까닭을 사람 말로 적으세요. `report`는 날마다 보여 줄 변수 서너 개.',
    ],
    example: { schedule: { label: '이번 주', settleDay: '일', restDays: { '1일': ['토'], '2일': ['수', '토'] },
      crew: [{ id: 'ann', label: '앤', job: 'job_ann', rest: 'rest_ann', info: '기분 {mood_ann}' }],
      fastForward: { days: ['월', '화', '수', '목', '금'], confirm: '일요일까지 계획대로 흘러가요.', stopWhen: 'mood_ann <= 10', stopLabel: '앤이 너무 지쳤다', report: ['milk', 'gold'] } } },
  },
  assets: {
    title: '에셋 팩 (assets) — 글 속 그림', roots: ['assets'],
    rules: [
      '- **그림 이름을 지어내지 마세요.** 봇 정보의 「카드에 있는 그림」이나 제작자가 준 목록에서만 만들고, 목록이 없으면 이 절을 빼고 무엇이 필요한지 알려 주세요.',
      '- 그림 이름을 칸으로 자른 것이 `slots`입니다. `ann.smile`이면 `sep: "."`, 칸 둘(`who` · `face`). 인물 칸의 id는 꼭 `who`. 모든 이름에 들어가는 낱말도 칸 하나로 둡니다.',
      '- `format`은 화면에 그림을 띄우는 태그입니다. 보통 `<img="{name}">`.',
      '- 같은 그림 여러 장은 이름 끝 번호(`ann.smile.1` · `.2`)로 올리고, 팩에는 **번호 없는 이름**만 적습니다. 고르는 것은 시스템입니다.',
      '- `by`: `"main"`(본문 AI가 글 속에 — VN 무대에 맞음) · `"aux"`(보조가 맨 앞에 한 장) · `"aux_flow"`(보조가 여러 장).',
      '- `usage`는 매번 할 일로 적으세요: "말할 때마다 대사 앞에 한 장". "감정이 크게 바뀔 때만"이라고 적으면 한 장도 안 나옵니다.',
      '- 본문 AI가 그림을 통째로 빠뜨린 응답은 보조 AI가 채웁니다(`fill` — VN 무대를 켠 봇은 안 적어도 켜져 있음). 표정 칸에는 `fallback`을 적어 두세요.',
      '- 어떤 장면에서만 쓰는 그림은 팩을 따로 두고 `when`으로 닫으세요.',
    ],
    example: { assets: { by: 'main', packs: [{ id: 'ann_face', source: '제작자', format: '<img="{name}">', sep: '.', usage: '인물이 말할 때마다 대사 앞에 한 장', slots: [
      { id: 'who', values: ['ann'] }, { id: 'face', values: ['neutral', 'smile', 'surprised', 'angry', 'sad'], fallback: 'neutral' }] }] } },
  },
  vn: {
    title: 'VN 무대 (vn)', roots: ['vn'],
    rules: [
      '- 응답을 **그림 화면 + 대사창**으로 보여 주는 화면 설정입니다. 인물 그림은 에셋 팩에서 오니 `assets`가 먼저 있어야 합니다. 상태와 글은 안 바뀝니다.',
      '- 비주얼 노벨로 만들어 달라는 부탁이면 `assets`(`by: "main"`)와 `vn`을 **같이** 만드세요. 그림 이름은 봇 정보의 「카드에 있는 그림」에 있습니다. 장소 변수의 선택지도 가진 배경에 맞추세요.',
      '- `names`에 그림 이름의 첫 낱말마다 화면에 보일 이름을 적으세요. 그래야 대사에 이름표가 붙습니다.',
      '- 배경 그림 이름은 `bg.pattern`의 `{place}` · `{time}` · `{weather}` 자리에 낱말을 채워 만듭니다. 낱말 표(`places` · `times` · `weather`)는 **제작자가 가진 배경 이름에 맞춰** 적으세요. 없는 그림은 끝 단계부터 떼어 찾으니(`bg.home.day`가 없으면 `bg.home`) 시간이 안 붙은 그림도 손댈 것이 없습니다.',
      '- **가진 배경이 있으면 `places`를 꼭 채우세요** — 왼쪽은 이야기에서 부를 장소 이름, 오른쪽은 그림 이름의 낱말입니다(`{ "산장": "home" }`). 장소 이름을 안 알려 줬으면 낱말의 뜻을 옮겨 지으세요. 배경 그림 이름을 전혀 모를 때만 비워 둡니다.',
      '- 낱말은 이름이 아니라 **그림에 그려진 것**에 맞추세요. 늘 눈밭인 봇이면 맑음도 눈 쌓인 그림으로 잇습니다 — 맑은 날 그림은 보통 초록 여름이라, 이름만 보고 이으면 한겨울에 푸른 숲이 뜹니다.',
      '- 시간대(`times`)를 쓰려면 `time.expose`에 `hour`가 있어야 합니다. 지도가 없는 봇은 `placeVar`에 장소 변수를 적으세요.',
      '- `fx.breathe` · `enter`는 켜 두는 것이 좋습니다. `fx.mood`(표정 효과)는 **가끔 나오는 표정에만** — 자주 나오는 웃음에 걸면 정신없습니다.',
      '- `fx.sound`(`{ "소리 이름": ["표정"] }`)와 `bgm`은 제작자가 mp3 이름을 준 것만 적으세요. `bgm`은 위에서부터 처음 맞는 곡이 흐르니 **조건 없는 곡은 맨 뒤에 하나만**.',
      '- `actions`에는 전체화면에서도 누를 단추 한둘(하루 마감)만. `css`는 제작자 몫입니다.',
    ],
    example: { vn: { on: true, read: 'click', figPct: 90, names: { ann: '앤' }, actions: ['day_end'],
      bg: { placeVar: 'place', places: { 가게: 'shop', 목장: 'farm' }, times: [{ word: 'night', when: 'hour >= 19 or hour < 6' }, { word: 'day', when: 'true' }], weatherVar: 'weather', weather: { 맑음: 'clear', 비: 'rain' }, fallback: { weather: ['clear'] } },
      fx: { breathe: true, enter: true, mood: { pop: ['surprised'], sink: ['sad'] }, sky: [{ fx: 'rain', when: 'weather == "비"' }], indoor: ['가게'] } } },
  },
  start: {
    title: '시작 화면과 게임 방법 (statusUI.startTemplate · vn.guide)', roots: ['statusUI'],
    rules: [
      '- **플레이 전에 정할 것**(난이도 · 첫 인물 · 배정)이 있는 봇에만 만드세요. 새 채팅의 인사말 밑에 상태창 대신 뜹니다. `start: true`와 `panels: true`를 같이 켜세요.',
      '- 고르는 단추 = `instant: true` 액션 + HTML의 `class="sim-hit sim-hitact-<액션 id>"`. [시작] = `sim-hit sim-hitstart-go`(`startText`를 첫 말로 보냅니다), [게임 방법] = `sim-hit sim-hitstart-guide`(`vn.guide`가 있어야 합니다), `{opens}` = 패널 단추 자리.',
      '- 고른 것이 보이게 하세요: `class="… {hard == "쉬움" ? "on" : ""}"`.',
      '- **시작 전인지는 두 가지로** 확인합니다: 첫 응답 뒤에 켜지는 bool(`rules.onTurn`의 `{ "set": "started", "expr": "true" }`)과 첫날(`elapsed == 0`). bool만 보면, 하던 채팅에 새 변수가 꺼진 채 들어와 이미 한참 진행한 판에서 다시 고를 수 있게 됩니다. 이 조건을 파생 변수 하나(`prep`)로 만들어 고르는 액션의 `when`에 쓰세요.',
      '- HTML은 `<style>`을 넣을 수 있고 고정 `id`는 쓰지 마세요. 단추 글에는 고르면 무엇이 달라지는지 한 줄을 같이 적으세요.',
      '- 화면 조작을 허락하지 않은 사람도 있으니 같은 액션을 태블릿 앱에도 두면 좋습니다.',
      '- `vn.guide`는 인물이 한 장면씩 말로 알려 주는 게임 방법입니다. 한 장면에 세 문장 안쪽, 순서는 오늘 할 일 → 돈 버는 법 → 하루 마감. `img`에는 있는 그림 이름만.',
    ],
    example: {
      derived: [{ id: 'prep', label: '시작 전', expr: 'elapsed == 0 and not started' }],
      rules: { onTurn: [{ set: 'started', expr: 'true' }] },
      actions: [{ id: 'pick_easy', label: '🌱 쉬움으로', mode: 'oneshot', instant: true, when: 'prep', effects: [{ set: 'hard', expr: '"쉬움"' }, { set: 'gold', expr: '500' }] },
        { id: 'pick_normal', label: '🌿 보통으로', mode: 'oneshot', instant: true, when: 'prep', effects: [{ set: 'hard', expr: '"보통"' }, { set: 'gold', expr: '300' }] }],
      statusUI: { start: true, panels: true, startText: '가게 문을 연다.',
        startTemplate: '<style>.st b{cursor:pointer;padding:8px 14px;border:1px solid #888;border-radius:8px;display:inline-block;margin:4px}.st b.on{background:#4a78dc;color:#fff}</style><div class="st"><p>난이도</p><b class="sim-hit sim-hitact-pick_easy {hard == "쉬움" ? "on" : ""}">쉬움 — 500원으로 시작</b><b class="sim-hit sim-hitact-pick_normal {hard == "보통" ? "on" : ""}">보통 — 300원으로 시작</b><p><b class="sim-hit sim-hitstart-guide">게임 방법</b><b class="sim-hit sim-hitstart-go">시작</b></p>{opens}</div>' },
      vn: { guide: [{ img: 'ann.smile', cue: '가게', text: '“어서 와요! 우유는 태블릿의 장부에서 팔아요.”' }, { img: 'ann.neutral', text: '“일이 끝나면 하루 마감을 눌러요. 다음 날 아침이 돼요.”' }] },
    },
  },
  time: {
    title: '시간 체계의 모양 (time)', roots: ['time'],
    rules: [
      '- 날짜가 있는 봇이면 켜세요. `start`는 실제로 있는 날짜로, `advance`는 `"explicit"`(이야기에서 흐른 만큼).',
      '- 시간을 흐르게 하는 입구는 int 변수 `skip_min`(분, max 1440)과 `skip_day`(일, max 3650)입니다. `vars`에 만들고 `updater.allow`에 넣으면 보조 AI가 장면에서 흐른 만큼 적습니다. 하루 닫기 액션이 있는 봇은 `skip_min`만 여세요.',
      '- `expose`에 `clock`이 있으면 보조 AI는 분이 아니라 **장면이 끝난 시각**을 적고, 빼기는 시스템이 합니다. 여는 칸은 그대로 `skip_min`이고, `updater.guide`에 "흐른 분을 적어라"라고 쓰지 마세요 — 두 지시가 부딪칩니다.',
      '- **효과가 `skip_min`을 정하는 단추(가기 30분 · 수색 2시간)가 있으면 `byAction: true`를 켜세요.** 그 단추를 누른 전송에서는 보조가 시간을 또 보태지 않습니다. 안 켜면 시계가 두 번 갑니다. `"when": "skip_min == 0"`으로는 못 막습니다 — 보내는 순간 시계로 넘어가고 0이 됩니다.',
      '- 흐른 시간은 `turn_hour`(소수 — 10분이면 0.17) · `turn_day` · `turn_min`으로 읽습니다. `expose`에 안 적어도 되고, 단추와 보조가 보낸 시간을 합친 값입니다. 배고픔 · 연료처럼 시간에 따라 주는 것은 `rules.onTurn`에 `food - turn_hour * 4`로 적으세요. **잠자는 여덟 시간도 `turn_hour`에 들어옵니다** — 시간당 줄어드는 것을 하루 닫기의 effects에 또 적으면 두 번 깎입니다. 하루 닫기에는 날마다 한 번 할 일(생산 · 이자 · 날씨)만 적으세요.',
      '- 한 번 보낼 때의 차례: 단추의 효과 → 시계 → 본문 AI → 보조 AI → 시계 → `rules.onTurn` → 사건. 효과 배열은 어디서나 위에서부터 차례로 셈하고, 아랫줄은 윗줄이 바꾼 값을 읽습니다.',
      '- `expose`에 적은 이름만 식에서 읽습니다. 하루 닫기와 밤낮 배경을 쓰려면 `hour` · `minute` · `weekday` · `elapsed`가 있어야 합니다.',
    ],
    example: { time: { start: '2026-04-01 07:30', advance: 'explicit', byAction: true, expose: ['date', 'clock', 'weekday', 'month', 'dom', 'hour', 'minute', 'elapsed'], format: { date: 'M월 D일', clock: 'HH:mm' } } },
  },
  stream: { title: '라이브 방송 (stream)', roots: ['stream'], rules: [], example: null },
  achievements: {
    title: '업적 (achievements)', roots: ['achievements'],
    rules: [
      '- 이뤘는지는 시스템이 변수로만 가릅니다. 보조 AI에게 판단시키지 마세요. 그래서 **값이 남아 있는 것만** 조건으로 쓸 수 있습니다 — 한순간 지나가는 일(특급이 나왔다)은 그 값이 다음 셈까지 남는지 보고, 안 남으면 세는 변수를 하나 두세요.',
      '- 이루는 법은 셋: `when`(조건) · `have`와 `need`(값이 그만큼, 진행이 보임) · `count`와 `need`(조건이 새로 참이 된 횟수). 시작할 때부터 참인 조건은 첫 답에서 바로 이뤄지니 피하세요.',
      '- 등급은 드문 만큼: 처음 해 본 일은 bronze, 꾸준히 해야 하는 일은 silver, 한 판의 큰 고비는 gold, 이야기의 끝에 닿는 하나둘만 top. gold부터는 화면을 덮고 인물도 알아챕니다.',
      '- 보상으로 돈을 주지 마세요. 업적이 숙제가 되고 밸런스가 흔들립니다. 주더라도 기분 같은 작은 값으로.',
      '- 숨은 업적(`hidden`)은 `hint` 한 줄을 꼭 적으세요. 답을 말하지 말고 결만.',
      '- 난이도가 있는 봇이면 `mode`에 그 변수를 적으세요. 어느 난이도에서 이뤘는지가 처음부터 남고, 나중에 `modes`로 난이도 업적을 더할 수 있습니다.',
      '- `id`는 이룬 기록의 열쇠입니다. 이미 있는 업적의 id를 바꾸지 마세요. 태블릿 봇이면 `party.tabs`에 `{ "panel": "achievements" }` 앱을 두세요.',
    ],
    example: { achievements: { on: true, stamp: '{date}', mode: 'hard', items: [{ id: 'clean_start', name: '깔끔한 가게', desc: '비누를 처음 들여놨다', icon: '🧼', tier: 'bronze', group: '가게', when: 'soap > 0' }, { id: 'full_shelf', name: '꽉 찬 선반', desc: '선반을 끝까지 늘렸다', icon: '🗄️', tier: 'silver', group: '가게', have: 'shelf', need: '3' }, { id: 'rich', name: '우유 부자', desc: '돈 10000', icon: '🥛', tier: 'gold', group: '가게', have: 'gold', need: '10000', tell: '가게 금고가 처음으로 가득 찼다' }, { id: 'empty_purse', name: '동전 한 닢', desc: '가진 돈이 0이 됐다', icon: '🪙', tier: 'bronze', group: '숨은 것', hidden: true, hint: '바닥을 봐야 보이는 것도 있다', when: 'gold == 0' }] }, party: { tabs: [{ id: 'medals', label: '업적', icon: '🏅', panel: 'achievements' }] } },
  },
  papers: {
    title: '결과 종이 (papers)', roots: ['papers'],
    rules: [
      '- 단추를 누른 결과를 종이로 보여 줍니다. 화면에만 있고 이야기 AI에게는 가지 않습니다 — 한 일은 그 액션의 `inject`가 전합니다.',
      '- `after`에 액션 id를 적으면 그 단추가 처리된 바로 뒤에 나옵니다. **누르기 전의 값은 이름 앞에 `was_`**를 붙여 읽습니다(`{was_bonus}`). 처리하면서 바뀌거나 0이 되는 값을 적을 때 쓰세요.',
      '- 모양은 드문 만큼 크게: 한 주의 정산은 `receipt`, 주문을 다 채운 것은 `box`, 중간에 조금 한 것은 `memo`(화면을 안 덮음), 한 판에 한 번뿐인 마무리만 `cert`. 날마다 누르는 단추에는 달지 마세요 — 금방 질립니다.',
      '- 도장은 `stamp`에 위에서부터 조건을 적고 맨 아래는 조건 없이 둡니다. 아쉬운 결과는 `tone: "blue"`. `badge`(금딱지)는 신기록처럼 특별할 때만 — `when`을 꼭 적으세요.',
      '- `photo`는 사진 한 장입니다(나들이 · 데이트 · 기념일). `photo: { bg, people: [{ img, x, y, when? }] }`에 배경과 사람을, `title`에 장소를 적습니다. `bg`에는 `{식}`도 됩니다.',
      '- `day`는 일력입니다 — 특별한 날 아침에 어제 장이 뜯기고 그날의 이름이 찍힙니다. `after` 없이 `when`과 `key`로 부르고, 제목에 그날의 이름을 적습니다. 축제에는 `lamps`(등불)와 `fall`(꽃잎 · 낙엽 · 눈)을.',
      '- `letter`는 손편지입니다 — 화면에 뜨는 종이가 아니라 **부탁**이라, `when`이 새로 참이 되거나 `after`의 단추를 누르면 그 답에서 이야기 AI가 편지를 씁니다. `from`에 쓸 사람들(`로제 · 비올라`), `ask`에 무엇을 쓸지(함께 겪은 일 하나 · 서너 문장), `title`에 편지함에 적힐 까닭. 생일 · 이별 · 답장처럼 드물게만 부르세요. 다시 읽는 곳은 태블릿 앱 `{ "id": "letters", "label": "편지", "panel": "letters" }`.',
      '- 값이 0인 줄은 `when`으로 빼면 종이가 짧아집니다. 나누는 자리에는 `{ "line": true }`.',
    ],
    example: { papers: { on: true, items: [{ id: 'day_bill', look: 'receipt', after: ['sell_milk'], title: '우유 가게', sub: '{date}', rows: [{ label: '우유', value: '{was_milk}병' }, { line: true }, { label: '전에 있던 돈', value: '{was_gold}' }], total: { label: '지금', value: '{gold}' }, stamp: [{ when: 'gold > was_gold', text: '흑자' }, { text: '본전', tone: 'blue' }] }] } },
  },
  bonds: {
    title: '관계 단계 (bonds)', roots: ['bonds'],
    rules: [
      '- 사람마다의 친밀도를 이름 붙은 단계로 나눕니다. 값(`value`)이 `top`까지 차면 유저가 단추를 눌러 **둘만의 장면**을 거치고, 다음 단계(`stage` + 1)에서 0부터 다시 채웁니다.',
      '- 사람마다 변수 둘: 값(int, 0 ~ `top`)과 단계(int, init 0 · max = 마지막 번호). **값만** `updater.allow`에 `maxGain: 3`쯤으로 열고 `desc`에 무엇이 올리고 내리는지 적으세요. `perDay`는 대화로 하루에 오르는 한도입니다(시간 체계 필요) — 없으면 금방 찹니다.',
      '- 지금 단계의 태도는 메인 AI에게 저절로 갑니다. `stages[].manner`에 하나씩, 주요 인물은 `people[].manners`에 성격대로 — 말투와 거리만 한 줄.',
      '- `scenes`는 단계보다 하나 적습니다. **무슨 일이 있는지만** 두 문장으로. 대사 · 유저의 반응 · 시각은 적지 마세요.',
      '- 단계로 여는 것은 조건식으로: `ann_bond >= 1`(`opens`는 보여 주기만). 읽는 이름: `{bond_<id>}` 지금 단계 · `{bond_ready}` 할 이야기가 있는 사람. 태블릿이면 `{ "panel": "bonds" }` 앱을 두세요. VN 무대를 켠 봇에서는 가득 찬 사람의 머리 위에 아이콘이 저절로 뜹니다(`people[].name`이 `vn.names`의 이름과 같아야, 끄려면 `mark: false`).',
    ],
    example: { vars: [{ id: 'ann_love', label: '앤의 마음', type: 'int', init: 0, min: 0, max: 100, desc: '다정한 대화 · 도움이면 +1~3, 무시 · 거짓말이면 −1~5' }, { id: 'ann_bond', label: '앤과의 단계', type: 'int', init: 0, min: 0, max: 1, quiet: true }], updater: { allow: [{ id: 'ann_love', maxGain: 3, maxLoss: 5 }] }, bonds: { on: true, label: '인연', icon: '💞', perDay: 5, stages: [{ name: '낯섦', note: '손님과 주인', manner: '용건만 말한다' }, { name: '친숙', note: '농담을 주고받는다', opens: '먼저 오는 톡이 늘어난다', manner: '먼저 안부를 묻는다', first: 2 }], people: [{ id: 'ann', name: '앤', value: 'ann_love', stage: 'ann_bond', scenes: ['가게 문을 닫은 뒤 앤이 우유 두 잔을 꺼내 놓는다. 이 가게를 물려받은 까닭을 처음으로 말한다.'] }] }, party: { tabs: [{ id: 'ties', label: '인연', icon: '💞', panel: 'bonds' }] } },
  },
  gazette: {
    title: '주간 신문 (gazette)', roots: ['gazette'],
    rules: [
      '- 정한 요일 아침마다 신문이 한 호씩 옵니다. **표는 시스템이, 기사는 보조 AI가** 씁니다(호출 수는 그대로). 태블릿 봇에서만 보이니 `{ "panel": "gazette" }` 앱을 두세요.',
      '- 언제: `day`(요일). 시간 체계가 없으면 `key` — 값이 바뀔 때마다 새 호. 구독제면 `when`에 그 변수를.',
      '- `desk`는 어느 동네의 어떤 신문인지와 글투를 두세 문장, `topics`는 열 가지쯤.',
      '- `facts`에는 실제로 있었던 **공개된** 일만 `{식}`으로, 해당 없으면 빈 글이 되게. 주인공의 속사정은 빼세요.',
      '- 숫자는 `boards`에. `tone`은 `up`/`down`, 한 주 날씨는 `look: "strip"`. `photos`는 장소 그림만.',
    ],
    example: { gazette: { on: true, name: '주간 우유골', day: '월', desk: '골목의 작은 신문. 점잖은 글투로 사소한 일을 크게 적는다.', facts: ['{milk > 20 ? "우유 가게 선반이 꽉 찼다" : ""}'], topics: ['잃어버린 물건'], columns: [{ title: '살림 한마디', ask: '물건값과 날씨를 풀어 쓴다', every: true }, { title: '독자 편지', ask: '이웃이 보낸 짧은 편지' }], boards: [{ title: '이번 주 골목', rows: [{ label: '우유', value: '{milk}병' }] }] }, party: { tabs: [{ id: 'paper', label: '신문', icon: '📰', panel: 'gazette' }] } },
  },
  arcade: {
    title: '놀이판 (arcade)', roots: ['arcade'],
    rules: [
      '- 태블릿에서 여는 작은 게임입니다. 규칙과 화면은 플러그인에 있어 **AI를 부르지 않습니다** — 봇은 물건(`shelf`)과 그 물건으로 하는 종목(`games`)만 적습니다. 태블릿 봇에서만 보이니 `{ "panel": "arcade" }` 앱을 두세요.',
      '- 종목: `omok` 오목 · `chess` 체스 · `thief` 도둑잡기 · `poker` 포커 · `darts` 다트 · `pool` 당구는 같이 하거나 대타를 맡기거나 구경합니다. `fleet` 함대전 · `race` 경주 · `fight` 격투는 저절로 겨룹니다. `games`를 비운 물건은 이름만 보입니다.',
      '- 안 적으면 늘 열려 있고 `people`이 모두 앉습니다. 규칙이 그날의 판을 정하는 봇만 `when`(열리는 때) · `seats`(앉은 사람 이름이 나오는 글) · `invite`(유저도 끼나) · `key`(같은 날을 가르는 값, 보통 `elapsed`)를 적으세요.',
      '- 결과를 이야기에 실으려면 글 변수를 `result`에 적고, `{변수} != ""`일 때 보여 주는 지시문과 `rules.onTurn`에서 비우는 줄을 같이 두세요. 이 변수는 `updater.allow`에 넣지 마세요.',
      '- `people`에는 솜씨(`skill` 0~1) · 얼굴에 드러남(`leak`) · 거짓 표정(`bluff`)과 하는 말(`lines`: start · good · bad · win · lose · joker)을 성격대로 적으세요.',
    ],
    example: { vars: [{ id: 'play_line', label: '놀이 결과', type: 'text', init: '' }], arcade: { on: true, label: '놀이방', me: '나', result: 'play_line', shelf: [{ name: '체스판', icon: '♟️', games: ['chess', 'omok'] }, { name: '트럼프', icon: '🃏', games: ['thief', 'poker'] }], people: [{ name: '앤', skill: 0.6, leak: 0.7, lines: { start: ['살살 해 줘.'], win: ['내가 이겼다!'], lose: ['한 판 더!'] } }, { name: '벤', skill: 0.4, bluff: 0.6 }] },
      directives: [{ id: 'play_told', when: 'play_line != ""', text: '[놀이 결과] {play_line} 이 결과대로 그린다.' }], rules: { onTurn: [{ set: 'play_line', expr: '""' }] }, party: { tabs: [{ id: 'play', label: '놀이방', icon: '🕹️', panel: 'arcade' }] } },
  },
  calendar: {
    title: '한 해의 날 (calendar.marks의 새 칸)', roots: ['calendar'],
    rules: [
      '- 명절 · 축제 · 휴일 · 생일처럼 **그날 무슨 일이 일어나는 날**은 `marks`에 `id`(영문)와 `kind`("festival" · "holiday" · "birthday" · "small")를 같이 적으세요. `id`가 있어야 조건식과 메인 AI가 그날을 압니다. `icon` · `note`(화면 설명) · `tell`(그날 AI에게 갈 한 줄) · `perks`(그날 달라지는 것 — 보여 주기만)도 있습니다.',
      '- 날짜: `month`+`dom`은 매년, `month`+`weekday`+`nth`는 "9월 셋째 토요일"(`nth: -1`은 마지막). `days`는 며칠 이어지나, `skip: "일"`은 그 요일에 걸리면 다음 날로(대체 휴일).',
      '- 조건식: `day_id == "harvest"`(오늘) · `day_kind` · `day_no`(연휴 며칠째) · `day_next` · `day_next_in`(며칠 뒤) · `has(day_ids, "…")`(한 날에 둘이 겹칠 수 있으면). 그날의 일은 있던 기계로 만드세요 — `rules.events`의 `when`, 액션의 `when`, 하루 닫기의 식. **날만 적으면 표시뿐이고 아무 일도 안 일어납니다.**',
      '- `lead`는 그날 앞의 기간(대목 · 준비 기간): `{ "label": "명절 대목", "weekday": "일", "count": 2 }`는 앞의 일요일 두 번부터. 조건식은 `lead_id == "harvest"`. `"only": true`면 띠 없이 그 요일 하루씩만(긴 띠가 무엇을 하라는 것인지 헷갈리면). 앞날은 `lead_next_id` · `lead_next_in`(며칠 뒤, 없으면 999)으로 읽어 미리 주문이나 소식을 보냅니다.',
      '- 날짜가 정해져 있지 않은 날은 글 변수에: `"on": "ann_birth"`(값 "2026-05-13" — 그해부터 해마다, "05-13" — 해마다). `"plus": 100`이면 그날부터 100일째 한 번. 태어난 순간 효과로 `year + "-" + month + "-" + dom`을 넣으면 생일이 저절로 적힙니다(`time.expose`에 셋이 있어야 합니다).',
      '- 유저가 정할 날은 `picks`: `[{ "var": "my_birthday", "label": "내 생일", "icon": "🎂" }]`와 그 변수를 `on`으로 읽는 날 하나. AI에게는 `called`의 이름이 갑니다("내 생일" → "주인공의 생일").',
      '- 메인 AI에게는 `promptState.template`에 `{day_say}`(오늘)와 `{day_soon}`(며칠 안)을 넣어야 갑니다. 태블릿 봇이면 `party.tabs`에 `{ "panel": "calendar" }` 앱을, 그날 아침을 크게 알리려면 `papers`에 `look: "day"`(일력) 한 장을 `"when": "day_id != \\"\\"", "key": "day_id"`로 두세요.',
      '- 한 해에 스무 날 안팎이면 충분합니다. 종류마다 하는 일을 하나로 정하고, 모르고 지나가도 손해는 없게 하세요.',
    ],
    example: { calendar: { label: '달력', icon: '📅', marks: [{ id: 'milk_day', label: '우유 축제', icon: '🥛', kind: 'festival', month: 6, weekday: '토', nth: 1, note: '광장에 우유 가게들이 모인다', tell: '광장에서 우유 축제가 열린다', perks: ['우유가 더 비싸게 팔린다'], lead: { label: '축제 대목', weekday: '일', count: 2 } }, { id: 'my_day', label: '내 생일', icon: '🎉', kind: 'birthday', on: 'my_birthday' }], picks: [{ var: 'my_birthday', label: '내 생일', icon: '🎂' }], counts: [{ label: '임대료', icon: '🧾', in: '(7 - elapsed % 7) % 7', every: 7 }] } },
  },
  rooms: {
    title: '정해 둔 톡방 (messenger.rooms)', roots: ['messenger'], rules: [],
    example: { messenger: { firstChance: 0.04, cooldown: 20, guide: '짧은 말투로 한두 문장. 지금 하는 일이 묻어나게.', context: '지금 {date} {clock}, 날씨 {weather}', carry: 'day',
      rooms: [{ id: 'ann', members: ['앤'] }, { id: 'news', label: '알림', icon: '📋', notice: true }],
      notices: [{ id: 'rent', room: 'news', when: 'rent_due == 1', key: 'floor(elapsed / 7)', title: '임대료', text: '이번 주 임대료 200원을 내는 날이에요.', go: 'ledger' }],
      people: { 앤: { voice: '밝은 존댓말, 웃음이 많다', now: '오늘 맡은 일: {today_ann}', away: { when: 'hour < 6', say: '자고 있어요' }, onTalk: [{ set: 'mood_ann', expr: 'min(100, mood_ann + 1)' }] } } },
    party: { tabs: [{ id: 'talk', label: '톡', icon: '💬', panel: 'messenger' }] } },
  },
};

/** 규격 절이 따로 없는 나머지 — 검사기 원문을 안 실어도 모양을 알게 (v1.52.0) */
const REST = [
  '- **판정** `checks`: `[{ "id", "label", "roll": "rand(1, 20)", "mod": 보정식, "vs": 목표치, "grades": [{ "when": "total >= vs", "label": "성공", "effects": […], "inject": "연출 지시" }, { "label": "실패" }] }]` — `rand()`는 `roll`에만, 등급은 위에서부터 처음 맞는 것, 맨 뒤는 `when` 없이. 액션이나 이벤트의 `check`에 판정 id를 적으면 굴립니다.',
  '- **랜덤 사건** `rules.randomEvents`: `{ "chancePerTurn": 0.05, "table": [{ "id", "when"?, "weight", "cooldown", "effects", "notify", "choices"? }] }`. 대화가 길게 오가니 **한 번 보낼 때 5% 이하**로 — 잦으면 끝없이 사건만 봅니다. 시간 체계가 있으면 `chancePerTurn` 대신 `"gauge": { "perDay": 7, "jitter": 0.5, "cooldown": 3, "omenAt"?: 80 }`: 하루에 perDay씩 차서 100이면 하나 터지고, 터진 뒤 cooldown날 동안은 안 찹니다(그때 항목 `cooldown`은 날 단위, `omen`은 오기 전의 징조 글). 결이 다른 사건(사람 사이의 일)은 `"streams": [{ "id": "people", "perDay": 6, "cooldown": 3, "ff"?: false }], "gap"?: 2`와 항목의 `"stream": "people"`로 따로 셉니다(`ff: false` = 빨리 가기로 건너뛴 날은 안 셈). `notify`와 선택지의 `label` · `inject`에는 `{변수}` · `{who:이/가}`를 쓸 수 있으니, 사람마다 한 벌씩 적지 말고 효과로 "누구"를 글 변수에 넣고 부르세요.',
  '- **갈림길** — 이벤트에 `"choices": [{ "label", "when"?, "effects", "inject"?, "check"? }]`와 `"timeout": 3`. 2~4개, 맨 뒤는 조건 없이(안 고르면 그것이 됩니다). `"strict": "last"`면 안 고르고 보낸 글은 무효.',
  '- **보조 갈림길** `liveChoices`: `{ "label", "icon", "chance": 0.1, "when"?, "count": [2, 3], "timeout": 2, "strict"?: "last", "shuffle"?, "worst"?: 태그 id, "tags": [{ "id", "desc", "effects", "check"?, "inject"? }], "guide" }` — 선택지 글은 보조가 쓰고 결과는 태그가 정합니다.',
  '- **전투** — 판정에 `fight: { "gauge": 상대 체력 식, "reply": 반격 판정 id, "foe": "상대 이름", "win": { "effects", "inject" }, "lose": { "when": "hp <= 0", "inject" } }`를 달면 여러 라운드로 굴립니다. 공격 등급에 `gain`(쌓이는 양)을 적으세요. 달아나는 액션은 `fightEnd: true`.',
  '- **되감기** `checkpoint`: `{ "keep": [되감아도 남길 변수], "notify" }` + 효과 `{ "checkpoint": "save" }` · `{ "checkpoint": "load" }` — 회귀물.',
  '- **후보 풀** `pools`: `[{ "id", "items": [{ "name", "weight"?, "group"? }], "groups"?: { "그룹": { "affinity"?, "max"? } } }]` + 효과 `{ "sample": 풀 id, "into": 목록 변수, "n": 3 }` — 중복 없이 뽑기.',
  '- **행동 제안** `suggest`: `{ "count": 3, "guide" }`. **시작 프리셋** `setup.presets`: `[{ "id", "label", "set": { 변수 id: 값 }, "startAt"? }]`(식은 못 씀). **첫 장면으로 정하기** `setup.ai`: `{ "enabled": true, "vars": [변수 id], "instruction" }`.',
  '- **본문 AI에게** `promptState`: `{ "template": 매번 보낼 상태 한두 줄, "systemGuide": 늘 지킬 것, "position"? }` — 상태창은 유저만 봅니다. AI가 알아야 하는 값은 `template`에 적으세요. **보조 AI에게** `updater`: `{ "allow": [{ "id", "maxDelta"?, "maxGain"?, "maxLoss"?, "when"? }], "guide", "contextTurns"? }` — `maxGain: 0`이면 올리지 못하고 `maxLoss: 0`이면 깎지 못합니다.',
  '- **상태창** `statusUI`: `{ "mode": "auto"|"template"|"off", "layout": "stack"|"tabs"|"accordion"|"popover", "theme": "clean"|"card"|"parchment"|"terminal", "groups": [{ "label", "visibility"?: "show"|"collapsed"|"hidden", "tab"?, "showWhen"?, "items": [{ "var", "label"?, "bar"?: { "max" }, "color"?, "showWhen"? }] }] }`.',
  '- **목록 효과** — `{ "list": 변수 id, "add": ["넣을 글"], "remove": ["뺄 글"] }`(둘 다 **배열**, 식이 아니라 글 그대로), 기한이 지난 항목 지우기는 onTurn에 `{ "list": 변수 id, "expire": "elapsed" }`. 상점의 `perCat`(카테고리마다 입고 `[4, 6]`) · `maxStock` · `staples`(늘 있는 물건 `[{ "name", "price" }]`) · `priceMul`(시세 식) · 의뢰판의 `maxOffers`도 쓸 수 있습니다.',
];

/** 예제들이 함께 쓰는 바탕 — 시험이 여기에 조각을 차례로 얹는다. 규격서에는 변수 줄만 나간다 */
const BASE = {
  simcore: '0.1', meta: { name: '우유 가게' },
  vars: [
    { id: 'gold', label: '돈', type: 'int', init: 300, min: 0, max: 999999, format: '{v}원' }, { id: 'milk', label: '우유', type: 'int', init: 4, min: 0, max: 999 },
    { id: 'rent_due', label: '밀린 임대료', type: 'int', init: 0, min: 0, max: 1 }, { id: 'shelf', label: '선반', type: 'int', init: 0, min: 0, max: 3 },
    { id: 'soap', label: '비누', type: 'int', init: 0, min: 0, max: 99 }, { id: 'soap_order', label: '오는 비누', type: 'int', init: 0, min: 0, max: 5, quiet: true },
    { id: 'mood_ann', label: '앤의 기분', type: 'int', init: 50, min: 0, max: 100, desc: '앤의 기분. 다정한 장면 +1~3, 무심하거나 힘든 장면 -1~3' },
    { id: 'job_ann', label: '앤의 담당', type: 'enum', enum: ['우유', '가게'], init: '우유' }, { id: 'rest_ann', label: '앤의 쉬는 날', type: 'enum', enum: ['1일', '2일'], init: '1일' },
    { id: 'place', label: '장소', type: 'enum', enum: ['가게', '목장'], init: '가게', desc: '지금 장면이 있는 곳' }, { id: 'weather', label: '날씨', type: 'enum', enum: ['맑음', '비'], init: '맑음' },
    { id: 'hard', label: '난이도', type: 'enum', enum: ['쉬움', '보통'], init: '보통' }, { id: 'started', label: '시작했음', type: 'bool', init: false, quiet: true }, { id: 'my_birthday', label: '내 생일', type: 'text', init: '', quiet: true },
    { id: 'skip_min', label: '흐른 분', type: 'int', init: 0, min: 0, max: 1440, desc: '이번 장면에서 흐른 분. 짧은 대화 5~15' },
  ],
  derived: [], rules: { onTurn: [], events: [] }, directives: [], actions: [],
  updater: { allow: [{ id: 'mood_ann', maxDelta: 5 }, { id: 'place' }, { id: 'skip_min', maxDelta: 600 }] },
  promptState: { template: '지금: {date} {clock} · {place} · {weather} · 돈 {gold} · 우유 {milk}병 · 앤의 기분 {mood_ann}' },
  statusUI: { mode: 'auto', groups: [{ label: '가게', items: [{ var: 'date' }, { var: 'gold' }, { var: 'milk' }, { var: 'mood_ann', bar: { max: 100 } }] }] },
};
const EXAMPLE_NOTE = '예제들은 같은 작은 우유 가게입니다(변수: `gold` · `milk` · `rent_due` · `mood_ann` · `job_ann` · `place` · `weather` …). 형태만 보고 이름은 이 봇의 것으로 바꾸세요.';

/** 한 기능의 규격 — 규칙 · 칸 목록 · 예제. rules를 주면 손글 규칙(옛 절)을 앞에 붙인다 */
function specLines(id, { fields = true, example = true, skip } = {}) {
  const S = SPEC[id], out = [...S.rules];
  if (fields && S.roots.length) out.push(`- 칸 목록 — ${FIELD_LEGEND}`, ...fieldLines(S.roots, skip).map((l) => '  ' + l));
  if (example && S.example) out.push('```json', JSON.stringify(S.example), '```');
  return out;
}

// 전체 규격서에는 이미 작성법과 예제가 있다. 개별 탭에서만 형과 이름을 전부 붙인다.
function catalogLines(tab) {
  const roots = Object.keys(FIELDS).filter(k => FIELDS[k].tab && (tab ? FIELDS[k].tab === tab : !['calendar','statusUI'].includes(k)));
  return fieldLines(roots, new Set(), !tab);
}
module.exports = { catalogLines, SPEC, BASE, REST, EXAMPLE_NOTE, FIELD_LEGEND, fieldLines, specLines };
