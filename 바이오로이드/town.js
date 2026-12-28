'use strict';
// 🏘️ 마을에서 온 일 — 밀브룩과 길에서 찾아오는 사건 열여섯, 새 장소가 문 여는 날과 첫 주. schema.js가 부른다.
// 설계: docs/design-바이오로이드-날씨와-마을.md §4, 숫자는 numbers.js의 events(여기 열여섯)와 trip.fresh
//
// - 공장 줄기(events.js)와 한 게이지를 쓴다 — 종류가 늘어도 횟수는 안 는다. 마을을 키울수록 나올 수 있는 것이 늘어 공장의 궂은일이 차지하는 몫이 준다.
// - 사건을 더하려면: numbers.js의 events에 한 줄 → 여기 table에 한 줄 → tycoon-vars.js의 PROBE(나올 수 있는 상태)에 한 줄.
// - 며칠 가는 일은 남은 날(_left)로 적고 밤마다 하나씩 줄인다. 지금 무엇이 걸려 있는지는 town_say 한 줄로만 모델에게 간다.
// - 뒤집어 봐야 아는 일(옛 술통 · 낚시 대회)은 사건이 터질 때 ev_no에 미리 뽑아 둔다 — 고르기 전에는 어디에도 안 보인다.
// - 문 여는 날의 모습은 village.js의 open. 투자 단추의 [한 일]에 실려 그 답에서 바로 장면이 된다(사건이 아니라 빨리 가기를 안 세운다).
const T = require('./numbers'), X = T.events, { byHard, sayHard } = require('./level');
const TOWN = require('./village'), Q = JSON.stringify;
const IDS = ['peddler', 'cat', 'bees', 'barrel', 'craftsman', 'dispute', 'letters', 'spy', 'fishing', 'band', 'checkup', 'lecture', 'sale', 'spark', 'lunch', 'sailors'];

/** @param h { people, int, Q1, SUN, goods: { 품목: { v, val } }, larder: { 재료: 변수 }, crops: [변수], items: 통신판매 물건(shop.js), trips: 나들이 장소 } */
function buildTown({ people, int, Q1, SUN, goods, larder, crops, items, trips }) {
  const bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 }), openAt = (name) => TOWN.openWhen(TOWN.LIST.find((p) => p.name === name)), zones = Object.values(TOWN.ZONES);
  const vars = [
    int('town_n', '마을에서 온 일', 0, 0, 9999, Q1), int('mice_n', '쥐가 든 횟수', 0, 0, 999, Q1),
    bool('cat', '창고 고양이'), { id: 'cat_name', label: '창고 고양이 이름', type: 'text', init: '', maxLength: 12, desc: '창고에 사는 고양이의 이름만. 이야기에서 이름을 지어 주거나 바꿨을 때만 적는다.' },
    int('bee_year', '벌통을 놓은 해', 0, 0, 999999, Q1), int('barrel_year', '술통이 나온 해', 0, 0, 999999, Q1),
    bool('craft_on', '떠돌이 장인이 묵음'), int('work_paid', '이번 일요일 시설 공사값', 0, 0, 9999999, Q1),
    int('sale_left', '개점 세일 남은 날', 0, 0, 9, Q1), bool('spark_on', '전기비 없는 주'),
    { id: 'rumor_good', label: '값이 흔들린 품목', type: 'text', init: '', ...Q1 }, int('rumor_by', '값이 흔들린 폭', 0, -9, 9, Q1), int('rumor_left', '값이 흔들린 남은 날', 0, 0, 9, Q1),
    // 토요일 밤의 구역 단계 — 지금 단계가 더 높으면 그 사이에 연 곳은 '문 연 첫 주'다. −1 = 아직 안 적음(하던 판에 들어오면 다음 토요일 밤부터)
    ...zones.map((z) => int(`${z.v}_old`, `${z.label} 지난주 단계`, -1, -1, 9, Q1)), int('open_trips', '문 연 첫 주에 간 나들이', 0, 0, 999, Q1),
  ];

  const fresh = (p) => `(${p.v}_old >= 0 and ${p.v}_old < ${p.lv} and ${p.v} >= ${p.lv})`, later = TOWN.LIST.filter((p) => p.lv);
  /** 참인 것의 이름만 가운뎃점으로 잇는다 — 앞에 하나라도 있으면 점부터 */
  const names = (list) => list.map((p, i) => `(${fresh(p)} ? ${i ? `(${list.slice(0, i).map(fresh).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ');
  const top = `max(${Object.values(goods).map((g) => `${g.v}_worth`).join(', ')})`;
  const derived = [
    ...zones.map((z) => ({ id: `${z.v}_new`, label: `${z.label} 새로 연 곳`, expr: names(later.filter((p) => p.v === z.v)) })),
    { id: 'town_new', label: '이번 주에 문 연 곳', expr: zones.map((z, i) => `(${z.v}_new != "" ? ${i ? `(${zones.slice(0, i).map((y) => `${y.v}_new != ""`).join(' or ')} ? " · " : "") + ` : ''}${z.v}_new : "")`).join(' + ') },
    { id: 'trip_fresh', label: '나들이할 곳이 문 연 첫 주', expr: trips.filter((p) => p.lv).map((p) => `(trip == ${Q(p.name)} and ${fresh(p)})`).join(' or ') },
    { id: 'fresh_trips', label: '문 연 첫 주인 나들이 장소 수', expr: trips.filter((p) => p.lv).map((p) => `(${fresh(p)} ? 1 : 0)`).join(' + ') },
    { id: 'bee_on', label: '밭가의 벌통', expr: `bee_year > 0 and bee_year == year and month <= ${X.bees.until}` },
    { id: 'mouths', label: '일요일마다 먹이', expr: `ranch_feed + (cat ? ${X.cat.feed} : 0)`, format: '{v}포대' },
    { id: 'mouths_who', label: '먹이를 먹는 쪽', expr: 'ranch_feed > 0 ? (cat ? "새와 고양이가" : "새가") : "고양이가"' },
    { id: 'craft_deal', label: '장인이 깎아 주는 공사가 남음', expr: 'craft_on and work_paid == 0' },
    { id: 'top_worth', label: '제일 값나가는 재고', expr: top },
    { id: 'top_good', label: '제일 값나가는 품목', expr: Object.entries(goods).reduceRight((rest, [j, g]) => `(${g.v}_worth == top_worth ? ${Q(j)} : ${rest})`, '""') },
    { id: 'rumor_say', label: '소문과 시세', expr: 'rumor_left > 0 ? " · " + (rumor_by > 0 ? "우주항 선원들 덕에 " : "정보가 새어 나가 ") + rumor_good + " " + (rumor_by > 0 ? "+" + rumor_by : "−" + abs(rumor_by)) : ""' },
    // 모델에게 가는 한 줄 — 숫자 없이
    { id: 'town_say', label: '요즘 정제소와 마을', expr: [
      ['cat', '"창고에 고양이가 산다(이름 " + (cat_name == "" ? "아직 없음" : cat_name) + ")"'], ['bee_on', '"밭가 벌통에 벌이 산다"'], ['craft_on', '"떠돌이 장인이 묵고 있다 — 일요일 공사를 거들고 떠난다"'],
      ['sale_left > 0', '"복합상가가 개점 세일 중이고 통신판매도 싸다"'], ['spark_on', '"발전 시설이 남는 전기를 나눠 줘 이번 주는 전기비가 없다"'], ['rumor_left > 0', '(rumor_by > 0 ? "우주항 선원들이 술을 찾아 술값이 올랐다" : "견학 온 사람에게 비결이 새어 " + rumor_good + " 값이 조금 내렸다")'], ['town_new != ""', '"이번 주에 새로 문을 연 곳은 " + town_new'],
    ].map(([when, say]) => `(${when} ? ${say} + ". " : "")`).join(' + ') },
  ];

  // ── 효과 도구 ──
  const all = (what, n, only = 'true') => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${p.id}_in${only === 'true' ? '' : ` and ${only}`} ? clamp(${p.id}_${what} + ${n}, 0, 100) : ${p.id}_${what}` })), set = (id, expr) => ({ set: id, expr: String(expr) });
  /** 정산서에도 — etc는 부호째, 나머지 줄(gift · feed)은 쓴 돈 */
  const cash = (n, line = 'etc', only = '') => [set('credits', `credits + ${only ? `(${only} ? ${n} : 0)` : `(${n})`}`), set(`wk_${line}`, `wk_${line} + ${only ? `(${only} ? ${n} : 0)` : line === 'etc' ? `(${n})` : Math.abs(n)}`)];
  const fame = (n) => byHard((h) => Math.round(n * h.fame)), fameSay = (n) => sayHard((h) => Math.round(n * h.fame));   // 명성은 난이도만큼
  /** 창고에 넣기 — 용량을 넘기면 못 받는다. 값을 먼저 */
  const stock = (j, n, cr) => { const g = goods[j], got = `min(${n}, max(0, ${g.v}_cap - ${g.v}))`; return [set(g.val, `${g.val} + ${got} * ${cr}`), set(g.v, `${g.v} + ${got}`)]; };
  /** 창고에서 덜어 내기 — 든 값도 그만큼 */
  const spend = (j, n) => { const g = goods[j]; return [set(g.val, `max(0, ${g.val} - round(${g.val} * ${n} / max(${g.v}, 1)))`), set(g.v, `max(0, ${g.v} - ${n})`)]; };
  const feed = (n) => set('feed', `max(0, feed - ${n})`), TODAY = set('ev_dow', 'dow'), sameDay = 'dow == ev_dow', flip = set('ev_no', 'rand(1, 2)'), TIMEOUT = 3, warm = 'season != "겨울"';
  const packed = X.peddler.snack.items.map((n) => items.find((i) => i.name === n));
  if (packed.some((x) => !x)) throw new Error('봇짐장수의 간식이 통신판매에 없다');
  // 사람이 오가는 일이다 — 길이 막힌 날, 방송 중, 데이트를 나온 날, 밤에 누가 찾아온 때에는 안 온다
  const free = 'not snow_shut and not cast_on and not in_town and date_day == "" and night_on == ""';
  const ev = (id, body) => ({ id, weight: X[id].weight, cooldown: X[id].rest, ...body, when: body.when ? `(${body.when}) and ${free}` : free, effects: [...(body.effects || []), set('town_n', 'town_n + 1')], ...(body.choices ? { timeout: TIMEOUT } : {}) });

  const table = [
    // ── 길에서 ──
    ev('peddler', { when: warm, effects: [TODAY], notify: '등짐을 멘 봇짐장수가 정제소 마당에 자리를 폈다 — 간식 꾸러미와 재료 꾸러미를 싸게 내놓고, 해가 지면 떠난다고 한다.',
      choices: [
        { label: `🍬 간식 꾸러미를 산다 (${X.peddler.snack.cost}cr · ${packed.map((x) => x.name).join(' · ')} 하나씩)`, when: `${sameDay} and credits >= ${X.peddler.snack.cost}`, effects: [...cash(-X.peddler.snack.cost, 'gift'), ...packed.map((x) => set(x.it, `min(${x.it} + 1, ${T.shop.keep})`))],
          inject: '[봇짐장수] 간식 꾸러미를 사서 보관함에 넣어 뒀다 — 봇짐장수가 덤으로 다른 마을 소식을 풀어놓는다.' },
        { label: `🥕 재료 꾸러미를 산다 (${X.peddler.food.cost}cr · 재료 다섯 가지 ${X.peddler.food.each}개씩)`, when: `${sameDay} and credits >= ${X.peddler.food.cost}`, effects: [...cash(-X.peddler.food.cost), ...Object.values(larder).map((v) => set(v, `min(${v} + ${X.peddler.food.each}, ${T.field.max})`))],
          inject: '[봇짐장수] 재료 꾸러미를 사서 부엌에 들였다 — 며칠 식탁이 넉넉하겠다.' },
        { label: `🍵 차만 대접해 보낸다 (모두 기분 +${X.peddler.tea})`, effects: all('mood', X.peddler.tea), inject: '[봇짐장수] 살 것은 없지만 차를 대접했다 — 봇짐장수가 먼 마을 이야기를 한참 들려주고 떠났다.' },
      ] }),
    ev('cat', { when: 'mice_n > 0 and not cat', notify: '야위고 꾀죄죄한 고양이 한 마리가 창고에서 쥐를 물고 나왔다 — 사람을 보고도 달아나지 않고 사료 포대 위에 자리를 잡는다.',
      choices: [
        { label: `🐈 창고에 들인다 (매주 사료 ${X.cat.feed}포대 · 다시는 쥐가 안 든다)`, effects: [set('cat', 'true'), set('cat_name', '""')], inject: '[고양이] 창고에 고양이를 들이기로 했다 — 이름은 아직 없다. 식구들이 저마다 이름을 하나씩 대 본다. 이름은 매니저가 정한다.' },
        { label: `🥣 먹이만 주고 보낸다 (사료 ${X.cat.feed}포대 · 모두 기분 +${X.cat.treat})`, effects: [feed(X.cat.feed), ...all('mood', X.cat.treat)], inject: '[고양이] 한 그릇 배불리 먹여 보냈다 — 고양이는 담장 위에서 한 번 돌아보고 사라졌다.' },
      ] }),
    ev('barrel', { when: 'barrel_year != year and elapsed >= 14', effects: [set('barrel_year', 'year'), flip], notify: '헛간을 치우다 짚 더미 밑에서 전 주인이던 친척이 묻어 둔 술통이 나왔다 — 마개에 찍힌 해가 까마득하다. 잘 익었는지 식초가 됐는지는 따 봐야 안다.',
      choices: [
        { label: `🍶 따 본다 (반은 특급 술 ${X.barrel.good}병, 반은 식초와 웃음 — 모두 기분 +${X.barrel.laugh})`, effects: [...stock('술', `(ev_no == 1 ? ${X.barrel.good} : 0)`, T.goods.술.best), ...all('mood', X.barrel.laugh, 'ev_no == 2')],
          inject: '[옛 술통] 마개를 땄다 — {ev_no == 1 ? "잘 익은 향이 헛간에 가득 퍼졌다. 어디에 내놔도 특급이다. 병에 나눠 창고에 넣었다." : "시큼한 냄새가 코를 찔렀다. 식초다. 먼저 맛본 사람의 얼굴을 보고 다들 한참을 웃었다."}' },
        { label: `💰 따지 않고 그대로 판다 (${X.barrel.sell}cr)`, effects: cash(X.barrel.sell), inject: '[옛 술통] 마개를 따지 않고 잡화점에 넘겼다 — 무엇이 들었는지는 끝내 모른다.' },
      ] }),
    ev('craftsman', { when: `works_left > 0 and dow >= 1 and feed >= ${X.craftsman.feed} and not craft_on`, notify: '연장통 하나를 멘 떠돌이 장인이 잘 곳을 묻는다 — 며칠 재워 주면 일요일 공사를 거들고 떠나겠다고 한다.',
      choices: [
        { label: `🔨 묵게 한다 (사료 ${X.craftsman.feed}포대 · 이번 일요일 시설 공사 하나가 4분의 1 싸다, ${X.craftsman.max}cr까지)`, effects: [feed(X.craftsman.feed), set('craft_on', 'true'), set('work_paid', 0)], inject: '[떠돌이 장인] 일요일까지 묵게 했다 — 장인은 벌써 삐걱대는 문짝부터 손본다.' },
        { label: '👋 읍내로 가는 길을 알려 준다', effects: [], inject: '[떠돌이 장인] 읍내로 가는 길을 알려 주고 보냈다 — 장인은 모자를 들어 보이고 떠났다.' },
      ] }),
    ev('letters', { when: 'rank >= 1', effects: all('mood', X.letters.mood), notify: '우편함에 손글씨 편지가 한 묶음 꽂혀 있었다 — 정제소 물건을 받아 쓰는 사람들이 보낸 감사 인사다. 식구들이 한 장씩 돌려 읽는다.' }),
    ev('spy', { when: `rank >= 2 and rumor_left == 0 and top_worth >= ${X.spy.from}`, notify: '말쑥하게 차려입은 사람이 견학을 청해 왔다 — 묻는 것이 배관과 배합뿐인 걸 보니 다른 공장에서 살피러 온 모양이다. 견학료는 두둑이 내겠다고 한다.',
      choices: [
        { label: `🕵️ 알고도 견학시켜 준다 (${X.spy.pay}cr · 이레 동안 {top_good} 시세 −${X.spy.down})`, when: 'top_good != ""', effects: [...cash(X.spy.pay), set('rumor_good', 'top_good'), set('rumor_by', -X.spy.down), set('rumor_left', X.spy.days)], inject: '[견학] 알면서도 한 바퀴 구경시켜 줬다 — 손님은 수첩을 빼곡히 채워 돌아갔다. 두고 봐야겠다.' },
        { label: `🚪 정중히 돌려보낸다 (모두 기분 +${X.spy.mood})`, effects: all('mood', X.spy.mood), inject: '[견학] 정중히 돌려보냈다 — 식구들은 우리 비결을 지켰다고 어깨를 편다.' },
      ] }),
    // ── 마을의 장소마다 ── 그곳이 열린 뒤에만
    ev('bees', { when: `(${openAt('숲속 산책로')}) and month >= 4 and month <= 9 and not bee_on`, notify: '숲에서 날아온 벌 떼가 밭 끝 울타리에 집을 지었다 — 벌집이 벌써 묵직하게 늘어졌다.',
      choices: [
        { label: `🍯 꿀을 얻는다 (꿀 ${X.bees.honey}병)`, effects: stock('꿀', X.bees.honey, T.goods.꿀.price[1]), inject: '[벌집] 연기를 피우고 꿀을 조금 얻었다 — 벌들은 숲으로 돌아갔다.' },
        { label: `🌸 밭가에 벌통을 놓아 준다 (${X.bees.until}월까지 토요일마다 1구획에서 하나 더)`, effects: [set('bee_year', 'year')], inject: '[벌집] 밭가에 벌통을 짜서 벌들을 옮겨 줬다 — 올해 밭은 열매가 더 잘 맺히겠다.' },
      ] }),
    ev('dispute', { when: openAt('마을회관'), notify: '밀브룩의 두 이웃이 물길을 두고 다투다 마을회관까지 왔다 — 정제소 매니저가 가운데 서 주었으면 한다.',
      choices: [
        { label: `👂 끝까지 들어 준다 (명성 +${fameSay(X.dispute.fame)} · 모두 기분 −${X.dispute.tired})`, effects: [set('fame', `fame + ${fame(X.dispute.fame)}`), ...all('mood', -X.dispute.tired)], inject: '[이웃 다툼] 마을회관에서 두 사람의 말을 끝까지 들어 줬다 — 진이 빠졌지만 물길은 반씩 나누기로 했다.' },
        { label: `🍶 술 ${X.dispute.booze}병을 내놓고 푼다 (명성 +${fameSay(X.dispute.fame)} · 모두 기분 +${X.dispute.mood})`, when: `liquor >= ${X.dispute.booze}`, effects: [...spend('술', X.dispute.booze), set('fame', `fame + ${fame(X.dispute.fame)}`), ...all('mood', X.dispute.mood)], inject: '[이웃 다툼] 정제소 술을 탁자에 올려놓았다 — 잔이 몇 번 돌자 두 사람이 먼저 웃었다.' },
        { label: '🙏 끼지 않는다', effects: [], inject: '[이웃 다툼] 이번 일에는 끼지 않기로 했다 — 마을 일은 마을에 맡겼다.' },
      ] }),
    ev('fishing', { when: `(${openAt('호수 공원')}) and ${warm} and weather != "비"`, effects: [TODAY, flip], notify: '호수 공원에서 낚시 대회가 열린다 — 제일 큰 고기를 낚으면 상금이 있다. 정제소 식구도 나와 보라고 한다.',
      choices: [
        { label: `🎣 다 같이 나간다 (모두 기분 +${X.fishing.mood} · 컨디션 −${X.fishing.cond} · 반은 상금 ${X.fishing.prize}cr)`, when: sameDay, effects: [...all('mood', X.fishing.mood), ...all('cond', -X.fishing.cond), ...cash(X.fishing.prize, 'etc', 'ev_no == 1')],
          inject: '[낚시 대회] 다 같이 호수 공원으로 갔다 — {ev_no == 1 ? "정제소 식구가 그날 제일 큰 고기를 낚아 상금을 탔다. 누가 낚았는지는 글에서 정한다." : "해가 기울도록 찌는 꼼짝도 안 했다. 상금은 놓쳤지만 다들 물가에서 잘 놀았다."}' },
        { label: `🧺 일을 마치고 구경만 한다 (모두 기분 +${X.fishing.watch})`, effects: all('mood', X.fishing.watch), inject: '[낚시 대회] 일을 마치고 물가에 앉아 구경만 했다 — 남의 고기를 보고도 다들 제 것처럼 떠든다.' },
      ] }),
    ev('band', { when: `(${openAt('광장')}) and weather != "비"`, effects: all('mood', X.band.mood), notify: '떠돌이 악단이 광장에 판을 벌였다 — 바람을 타고 정제소 마당까지 아코디언 소리가 들린다. 식구들의 발끝이 저절로 까딱거린다.' }),
    ev('checkup', { when: openAt('의료센터'), effects: all('cond', X.checkup.cond), notify: '의료센터에서 무료 검진을 나왔다 — 의사가 한 사람씩 맥을 짚고 약차를 달여 주고 갔다. 다들 몸이 한결 가뿐하다.' }),
    ev('lecture', { when: openAt('교육센터'), notify: '교육센터에서 저녁 강좌를 맡아 달라고 한다 — 마을 어른들 앞에서 정제소 일을 이야기하는 자리다.',
      choices: [
        { label: `🎓 맡는다 (강사료 ${X.lecture.pay}cr · 명성 +${fameSay(X.lecture.fame)} · 모두 컨디션 −${X.lecture.cond})`, effects: [...cash(X.lecture.pay), set('fame', `fame + ${fame(X.lecture.fame)}`), ...all('cond', -X.lecture.cond)], inject: '[저녁 강좌] 강좌를 맡기로 했다 — 식구들이 무엇을 보여 줄지 머리를 맞대고, 저녁이면 교실에 불이 켜진다.' },
        { label: `📞 다음으로 미룬다 (모두 컨디션 +${X.lecture.calm})`, effects: all('cond', X.lecture.calm), inject: '[저녁 강좌] 이번에는 어렵다고 전했다 — 덕분에 저녁은 다들 푹 쉰다.' },
      ] }),
    ev('sale', { when: `(${openAt('복합상가')}) and sale_left == 0`, effects: [set('sale_left', X.sale.days)], notify: '복합상가에 새 가게가 문을 열며 크게 세일을 한다 — 며칠 동안 통신판매 값까지 같이 내린다.' }),
    ev('spark', { when: `(${openAt('발전 시설')}) and not spark_on`, effects: [set('spark_on', 'true'), set('acc_power', 0)], notify: '발전 시설의 풍차들이 바람을 제대로 탔다 — 남는 전기를 이웃에 나눠 준다고 한다. 이번 주 정제소는 전기비가 없다.' }),
    ev('lunch', { when: `(${openAt('건설단지')}) and ${crops.join(' + ')} >= ${X.lunch.need}`, notify: '건설단지에서 새참을 부탁해 왔다 — 밭에서 난 것을 한 광주리 보내 주면 값을 잘 쳐주겠다고 한다.',
      choices: [
        // 많은 것부터가 아니라 차례대로 — 몇 개를 덜었는지는 bought(남은 몫)와 deal_n(이번 칸에서 던 것)에 담아 센다
        { label: `🧺 한 광주리 보낸다 (밭에서 난 재료 ${X.lunch.need}개 → ${X.lunch.pay}cr)`, when: `${crops.join(' + ')} >= ${X.lunch.need}`, effects: [set('bought', X.lunch.need), ...crops.flatMap((c) => [set('deal_n', `min(${c}, bought)`), set(c, `${c} - deal_n`), set('bought', 'bought - deal_n')]), ...cash(X.lunch.pay)], inject: '[새참] 밭에서 난 것으로 새참을 한 광주리 싸서 건설단지로 보냈다 — 빈 광주리에 고맙다는 쪽지가 담겨 돌아왔다.' },
        { label: '🙅 이번에는 어렵다고 한다', effects: [], inject: '[새참] 이번에는 어렵다고 전했다 — 식구들 먹을 것이 먼저다.' },
      ] }),
    ev('sailors', { when: `(${openAt('소형 우주항')}) and rumor_left == 0`, effects: [set('rumor_good', '"술"'), set('rumor_by', X.sailors.up), set('rumor_left', X.sailors.days)], notify: '소형 우주항에 먼 항로를 도는 배가 내렸다 — 선원들이 벨드라 술을 찾는다. 며칠 동안 술값이 오르겠다.' }),
  ];

  // 밤 — 그날 정산(공과금 · 나들이)이 다 끝난 뒤. 구역 단계를 적는 것은 토요일 밤이라 일요일에 연 곳은 다음 토요일까지가 첫 주다
  const SAT = 'weekday == "토"';
  const NIGHT = [
    set('open_trips', 'open_trips + (went != "—" and trip_fresh ? 1 : 0)'), ...zones.map((z) => set(`${z.v}_old`, `${SAT} ? ${z.v} : ${z.v}_old`)),
    set('sale_left', 'max(0, sale_left - 1)'), set('spark_on', `spark_on and not (${SAT})`), set('rumor_left', 'max(0, rumor_left - 1)'),
    set('craft_on', `craft_on and not (${SUN})`), set('work_paid', `${SUN} ? 0 : work_paid`),
  ];
  const begin = zones.map((z) => set(`${z.v}_old`, 0));   // 새 판 — 인수한 날에 연 곳부터 첫 주로 친다

  const todo = [
    { when: `${SUN} and craft_deal and relief_owed == 0`, text: '🔨 떠돌이 장인이 거든다 — 오늘 시설 공사 하나가 4분의 1 싸다', tab: 'works', tone: 'ok' },
    { when: 'sale_left > 0', text: `🛍️ 개점 세일 — 간식과 용품이 ${Math.round(X.sale.off * 10)}할 싸다, {sale_left == 1 ? "오늘까지" : sale_left + "일 남았다"}`, tab: 'mail', tone: 'ok' },
    { when: 'rumor_left > 0 and rumor_by > 0 and liquor > 0', text: '🚀 우주항 선원들이 술을 찾는다 — 술 시세 +{rumor_by}, {rumor_left == 1 ? "오늘까지" : rumor_left + "일 남았다"}', tab: 'market', tone: 'ok' },
    { when: `fresh_trips > 0 and not trip_fresh`, text: `🎀 새로 연 곳이 있다 — 이번 주에 나들이로 가면 기분 +${T.trip.fresh} 더`, tab: 'trip', tone: 'ok' },
  ];
  const notices = [
    { id: 'town_open', room: 'coop', when: 'town_new != ""', key: 'town_sum', go: 'map', title: '새로 문을 열었습니다', text: '{town_new}\n정제소 덕분입니다. 이번 주에 꼭 한번 들러 주세요.' },
    { id: 'town_sale', room: 'coop', when: 'sale_left > 0', go: 'mail', title: '복합상가 개점 세일', text: `통신판매 간식과 용품을 ${X.sale.days}일 동안 ${Math.round(X.sale.off * 10)}할 싸게 드립니다.` },
    { id: 'town_spark', room: 'coop', when: 'spark_on', quiet: true, title: '이번 주 전기비 없음', text: '발전 시설에서 남는 전기를 나눠 드립니다. 토요일 고지서에 전기비는 적히지 않습니다.' },
    { id: 'town_ship', room: 'bram', when: 'rumor_left > 0 and rumor_by > 0', go: 'market', title: '술 있나', text: '우주항에 배가 들어왔다. 선원들이 벨드라 술만 찾아. 이레 동안은 병마다 {rumor_by}cr 더 쳐줄 수 있어.' },
  ];

  return {
    vars, derived, table, NIGHT, begin, todo, notices, line: '{town_say != "" ? "요즘: " + town_say : ""}', allow: [{ id: 'cat_name', when: 'cat' }],
    price: Object.fromEntries(Object.keys(goods).map((j) => [j, `(rumor_left > 0 and rumor_good == ${Q(j)} ? rumor_by : 0)`])),
    /** 시설 값 — 장인이 묵는 일요일의 첫 공사만 */
    deal: (cost) => `(${cost}) - (craft_deal ? min(${X.craftsman.max}, round((${cost}) * ${X.craftsman.off})) : 0)`,
    /** 통신판매 값 — 세일 동안 */
    sale: (cost) => `sale_left > 0 ? ${Math.round(cost * (1 - X.sale.off))} : ${cost}`,
    /** 토요일 수확에 더하는 몫 — 벌통 옆 첫 구획에 심은 작물에서만. 심은 작물마다로 하면 밭이 작은 집이 한 주에 140cr쯤 더 벌어 꿀을 고를 까닭이 없었다(모의실험) */
    bee: (id) => { const crop = Object.keys(larder).find((k) => larder[k] === id); return `(bee_on and plot_1 == ${Q(crop)} ? ${X.bees.more} : 0)`; },
    freshAt: (name) => { const p = TOWN.LIST.find((x) => x.name === name); return p.lv ? fresh(p) : 'false'; },
  };
}

module.exports = { buildTown, IDS };
