'use strict';
// 📰 주간 밀브룩 — 월요일 아침마다 오는 마을 신문. schema.js가 부른다. 엔진은 gazette(core/gazette.js), 판정은 docs/plans/2026-12-27-주간-신문.md
//
// - 시세 · 날씨 · 이번 주 일정은 시스템이 찍고, 기사는 보조 AI가 쓴다. 다루는 것은 마을의 소소한 일이고, 효과는 없다 — 안 봐도 손해가 없다.
// - 고쳐 쓰는 자리: DESK(편집국 지침) · TOPICS(호마다 둘씩 돈다) · COLUMNS(하나씩 돈다) · facts(그 주에 정말 있었던 공개된 일). 장소를 더하면(village.js) 사진 후보에 저절로 들어간다.
// - 신문이 알 리 없는 것(장부 · 빚 · 식구의 마음 · 몸)은 facts에 넣지 않는다. 사진은 장소 그림만 — 식구 그림은 안 싣는다.
// - 정제소의 큰일 넷은 싣는다(rev 60) — 등급이 오름 · 완납 증명서 · 반지를 나눔 · 송년회의 상. 마을이 다 아는 일이고 숫자는 안 적는다(빚이 얼마 남았는지는 여전히 모른다).
//   등급과 완납은 일요일 밤에 지난 일요일과 견준다(…_seen, -1 = 하던 판에 처음 덮은 주라 견줄 것이 없다 — 그 주는 안 싣는다).
//   서약과 송년회는 그 자리에서 적어 두고(…_wk, 아래 told) 일요일 밤에 지난주 것으로 넘긴다. 월요일 신문은 지난주 것만 읽는다.
// - 인수 축하로 넉 주는 그냥 온다. 그 뒤는 [구독하기]를 누른 사람에게만 한 주 FEE — 말없이 돈을 빼지 않는다.
const T = require('./numbers'), TOWN = require('./village');
const { fee: FEE, free: FREE } = T.paper, NAME = '주간 밀브룩', Q = JSON.stringify;
const KEPT = { vow: '반지를 나눈 사람', ye: '나눈 송년회의 상' };
/** 그 자리에서 적어 두는 큰일 — k는 vow(서약한 사람의 이름) · ye(송년회의 상). 한 주에 여럿이면 가운뎃점으로 잇는다. vow.js · yearend.js가 부른다 */
const told = (k, expr) => { if (!KEPT[k]) throw new Error(`신문이 모르는 큰일: ${k}`); return { set: `paper_${k}_wk`, expr: `paper_${k}_wk + (paper_${k}_wk == "" ? "" : " · ") + (${expr})` }; };

const DESK = '개척 행성 벨드라 섹터 7의 농촌 마을 밀브룩에서 나오는 네 쪽짜리 주간지다. 농가와 협동조합, 브램 머서의 잡화점, 이장, 우체부, 철 따라 드나드는 장사꾼이 단골로 나온다. 마을 끝에는 바이오로이드 식구들이 우유 · 꿀 · 술 · 식수 · 연료를 만들어 파는 낡은 정제소가 있다. 하늘에는 고리 행성이 떠 있다. 편집장 혼자 쓰고 찍는 신문이라 큰일보다 작은 일을 정성껏 적고, 점잖은 글투 끝에 슬쩍 웃음을 흘린다. 정제소 식구를 다룰 때는 이웃으로 대하고, 아래 사실에 없는 말이나 행동을 지어내지 않는다. 등장하는 사람은 모두 어른이고, 아이나 학생 이야기와 아이 물건은 싣지 않는다.';
const TOPICS = [
  '잃어버린 물건과 뜻밖의 임자', '이웃끼리의 사소한 말다툼과 그 뒤', '밭에서 난 이상하게 생긴 것', '낡은 기계를 고쳐 낸 사람', '먼 항로의 배가 전해 온 소문', '누가 더 잘하나 — 솜씨 겨루기', '밤하늘의 고리 행성', '들짐승과 가축이 벌인 소동',
  '가게에 새로 들어온 물건과 몇 해째 안 팔리는 물건', '개척 시절의 옛이야기', '이름을 안 밝힌 선행', '통신망이 엉뚱하게 이어진 일', '길과 다리와 물길 손보기', '저녁마다 같은 자리에 앉는 단골', '엉뚱한 집에 간 편지', '새로 이사 온 이웃이 겪은 첫 주',
];
const COLUMNS = [
  { title: '살림과 시세', ask: '위의 시세표와 이번 주 날씨를 살림하는 눈으로 풀어 쓴다. 오르고 내린 까닭은 마을 사정으로 그럴듯하게. 앞날의 값을 점치지는 않는다', every: true },
  { title: '독자 편지', ask: '이웃 한 사람이 보낸 짧은 편지. 부탁이나 자랑이나 투덜거림. 끝에 어디 사는 누구인지 애매하게 적는다' },
  { title: '이 사람', ask: '마을 사람 하나와의 짧은 문답. 하는 일과 요즘의 고민, 엉뚱한 버릇 하나' },
  { title: '그때 그 시절', ask: '첫 개척선이 내린 무렵의 이야기 하나. 지금 마을의 무엇이 거기서 왔는지로 맺는다' },
  { title: '이번 주 한 그릇', ask: '지금 철에 나는 것으로 하는 요리 하나. 만드는 법을 서너 줄로, 틀리기 쉬운 데를 꼭 짚는다' },
  { title: '고리 별점', ask: '고리 행성의 기울기로 보는 엉터리 별점. 이번 주에 조심할 것 하나와 해 볼 만한 것 하나를 자신 있게 적는다' },
];

/** @param h { people, int, Q1, SUN, goods: { 품목: { v, unit } }, icons, openAt(장소) → 식, plant(정제소 사진 이름), more 다른 모듈이 보태는 사실(planet.js) } */
function buildPaper({ people, int, Q1, SUN, goods, icons, openAt, plant, more = [] }) {
  const bool = (id, label, init) => ({ id, label, type: 'bool', init, ...Q1 }), text = (id, label) => ({ id, label, type: 'text', init: '', maxLength: 60, ...Q1 }), set = (id, expr) => ({ set: id, expr: String(expr) });
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const wide = (id, label) => ({ id, label, type: 'text', init: '', maxLength: 240, ...Q1 });
  const BIG = [text('paper_rank', '지난주에 오른 등급'), int('rank_seen', '지난 일요일의 등급', -1, -1, 9, Q1), bool('paper_debt', '지난주에 빚을 다 갚음', false), int('debt_seen', '지난 일요일에 빚을 다 갚았나', -1, -1, 1, Q1),
    ...Object.entries(KEPT).flatMap(([k, label]) => [wide(`paper_${k}_wk`, `이번 주에 ${label}`), wide(`paper_${k}`, `지난주에 ${label}`)])];
  const vars = [...BIG, bool('paper_on', '신문을 받아 봄', true), bool('paper_sub', '신문 구독', false), bool('paper_intro', '첫 신문 안내', false), int('paper_free', '신문을 그냥 받는 주', FREE, 0, 99, Q1), text('paper_fest', '지난 토요일의 축제'), text('paper_new', '지난주에 깨어난 식구')];
  const derived = [
    { id: 'paper_day', label: '이번 주에 있는 날', expr: `day_id != "" ? "오늘" : (day_next_in <= (dow == 0 ? 7 : 7 - dow) ? (${DAYS.map((d, i) => `((dow + day_next_in) % 7 == ${i} ? ${Q(`${d}요일`)} : "")`).join(' + ')}) : "")` },
  ];
  // 밤 — 토요일에 그날 축제를 적어 두고, 월요일 아침 신문이 나간 뒤 밤에 지운다. 일요일 밤에 다음 주 것을 받을지와 값
  const NIGHT = [
    set('paper_fest', `weekday == "토" ? (day_kind == "festival" ? day_name + (fest ? " · 정제소 식구도 다 같이 나왔다" : "") : "") : (dow == 1 ? "" : paper_fest)`), set('paper_new', 'dow == 1 ? "" : paper_new'),
  ];
  // 일요일 밤 — 지난주의 큰일을 신문 몫으로 넘긴다. 등급과 완납은 견주는 값(…_seen)을 그 뒤에 고친다
  const ROLL = [
    set('paper_rank', `${SUN} ? (rank_seen >= 0 and rank > rank_seen ? rank_name : "") : paper_rank`), set('rank_seen', `${SUN} ? rank : rank_seen`),
    set('paper_debt', `${SUN} ? (debt_seen == 0 and debt <= 0) : paper_debt`), set('debt_seen', `${SUN} ? (debt <= 0 ? 1 : 0) : debt_seen`),
    ...Object.keys(KEPT).flatMap((k) => [set(`paper_${k}`, `${SUN} ? paper_${k}_wk : paper_${k}`), set(`paper_${k}_wk`, `${SUN} ? "" : paper_${k}_wk`)]),
  ];
  const PAY = [
    ...ROLL, set('paper_intro', 'elapsed == 0'),
    set('paper_on', `${SUN} ? paper_free > 0 or (paper_sub and credits >= ${FEE}) : paper_on`),
    ...['credits', 'wk_etc'].map((id) => set(id, `${id} - (${SUN} and paper_on and paper_free == 0 ? ${FEE} : 0)`)), set('paper_free', `${SUN} ? max(0, paper_free - 1) : paper_free`),
  ];
  const actions = [
    { id: 'paper_join', label: '📰 신문 구독', mode: 'oneshot', instant: true, when: `not paper_sub and (paper_on or credits >= ${FEE})`, inject: `[신문] 「${NAME}」을 계속 받아 보기로 했다 — 월요일 아침마다 벽 단말로 온다.`,
      effects: [set('paper_sub', 'true'), ...['credits', 'wk_etc'].map((id) => set(id, `${id} - (paper_on ? 0 : ${FEE})`)), set('paper_on', 'true')] },
    { id: 'paper_quit', label: '📰 신문 그만 보기', mode: 'oneshot', instant: true, when: 'paper_sub', inject: `[신문] 「${NAME}」 구독을 끊었다.`, effects: [set('paper_sub', 'false')] },
  ];
  const tab = {
    id: 'paper', label: '신문', icon: '📰', panel: 'gazette', actions: actions.map((a) => a.id),
    actionInfo: {
      paper_join: { title: '구독', note: `{paper_free > 0 ? "인수를 축하하는 뜻으로 앞으로 " + paper_free + "주는 무료로 온다. 미리 구독해 두면 그 뒤에도 이어진다 · 한 주 ${FEE}cr" : (paper_on ? "이번 주 것까지 무료로 왔다. 계속 보려면 구독한다 · 한 주 ${FEE}cr, 일요일 밤에 나간다" : "월요일 아침마다 온다 · 한 주 ${FEE}cr, 일요일 밤에 나간다. 이번 주 것부터 바로 온다")}`, button: '구독하기', showWhen: 'not paper_sub' },
      paper_quit: { title: '구독 중', note: `{paper_free > 0 ? "앞으로 " + paper_free + "주는 무료로 오고, 그 뒤로 한 주 ${FEE}cr" : "한 주 ${FEE}cr, 일요일 밤에 나간다"}. 끊어도 온 신문은 남는다`, button: '그만 보기', showWhen: 'paper_sub' },
    },
  };
  const notices = [
    // 첫 호와 무료 마지막 호는 같은 신문 앱으로 간다. 첫날 밤을 직접 지난 판만 첫 인사를 보내고, 예전 마지막 호의 키 1은 남긴다.
    { id: 'paper_last', room: 'coop', when: 'elapsed > 0 and (paper_intro and paper_free > 0 or paper_free == 0 and not paper_sub)', key: 'paper_free > 0 ? 2 : 1', go: 'paper',
      title: `{paper_free > 0 ? "「${NAME}」을 넣어 드립니다" : "무료로 보내 드리는 신문은 이번 주까지입니다"}`,
      text: `{paper_free > 0 ? "월요일 아침마다 나오는 마을 신문입니다. 인수를 축하하는 뜻으로 ${FREE}주 동안 무료로 보내 드립니다. 마을 소식과 시세, 한 주 날씨가 실립니다." : "계속 보시려면 신문 앱에서 구독해 주세요. 한 주 ${FEE}cr입니다. 그만 보셔도 됩니다."}` },
  ];
  const price = (j) => T.goods[j].price[1];
  const gazette = {
    on: true, name: NAME, motto: '작은 일도 큰 소리로 알립니다', by: `{${openAt('마을회관')} ? "밀브룩 마을회관 2층" : "브램 머서네 잡화점 뒷방"}`, day: '월', when: 'paper_on', desk: DESK,
    facts: [
      '지금은 {season}, {month}월이다', '마을은 {town_stage == 0 ? "아직 조용한 시골" : (town_stage == 1 ? "집과 가게가 하나둘 느는 중" : "불빛이 끊이지 않는 읍내가 다 됐다")}{town_stage == 2 ? "" : "이다"}. 지금 있는 곳은 {open_places} — 여기 없는 시설은 아직 안 생겼으니 있는 것처럼 쓰지 않는다',
      `{town_new != "" ? "이번에 새로 문을 연 곳: " + town_new + " — 1면감이다" : ""}`,
      '{paper_fest != "" ? "지난 토요일의 축제: " + paper_fest : ""}', '{paper_fest != "" and fair_place > 0 and has(paper_fest, "품평회") ? "품평회에 정제소가 낸 것: " + fair_say : ""}',
      '{paper_new != "" ? "정제소의 배양조에서 새 식구가 깨어났다: " + paper_new : ""}',
      '{lw_order > 0 ? "정제소가 지난주에 납품 주문을 제때 다 채웠다" : ""}',
      '{paper_rank != "" ? "정제소가 지난주에 협동조합 등급이 올라 이제 「" + paper_rank + "」로 불린다 — 마을의 자랑이라 1면감이다" : ""}',
      '{paper_debt ? "정제소가 지난주에 중앙신용청의 완납 증명서를 받았다 — 물려받은 짐을 다 벗은 것이라 마을 사람들이 제 일처럼 반긴다. 1면감이다. 액수는 적지 않는다" : ""}',
      '{paper_vow != "" ? "정제소에서 지난주에 매니저와 반지를 나눈 식구: " + paper_vow + " — 축하 인사를 짧게 싣는다. 사연은 지어내지 않는다" : ""}',
      '{paper_ye != "" ? "정제소가 송년회에서 한 해의 상을 나눴다: " + paper_ye : ""}',
      '{cast_lw > 0 ? "정제소가 지난주에 저녁 방송을 " + cast_lw + "번 내보냈다. 마지막은 " + cast_mem + (subs >= 80 ? ". 구독자는 " + subs + "명이다" : "") : ""}',
      '{sale_left > 0 ? "복합상가에 새 가게가 문을 열어 며칠 동안 세일한다" : ""}', '{spark_on ? "발전 시설이 남는 전기를 이웃에 나눠 준다" : ""}', '{rumor_left > 0 and rumor_by > 0 ? "소형 우주항에 배가 내려 선원들이 술을 찾는다" : ""}',
      '{wx_head != "" ? "이번 주 날씨의 큰일: " + wx_head : ""}', '{wx_kind != "" and wx_sat != "" ? "요즘은 " + wx_kind + "철이다" : ""}',
      '{paper_day != "" ? "이번 주에 있는 날: " + paper_day + " " + (day_id != "" ? day_name : day_next) : ""}', ...more,
    ],
    topics: TOPICS, columns: COLUMNS,
    boards: [
      { title: '{price_when}의 시세', rows: Object.entries(goods).map(([j, g]) => ({ label: `${icons[j]} ${j} 1${g.unit}`, value: `{${price(j)} + ${g.v}_adj}cr`, note: `{${g.v}_adj > 0 ? "▲" + ${g.v}_adj : (${g.v}_adj < 0 ? "▼" + abs(${g.v}_adj) : "―")}`, tone: `{${g.v}_adj > 0 ? "up" : (${g.v}_adj < 0 ? "down" : "")}` })) },
      { title: '{dow == 0 ? "다음" : "이번"} 주 날씨', look: 'strip', rows: ['월', '화', '수', '목', '금', '토', '일'].map((d, i) => ({ label: d, value: `{sky_i${i + 1}}`, note: `{ft_${i + 1}}°` })) },
      { title: '이번 주 밀브룩', rows: [
        { label: '{paper_day}', value: '{day_id != "" ? day_name : day_next}', when: 'paper_day != ""' }, { label: '새로 연 곳', value: '{town_new}', when: 'town_new != ""' }, { label: '세일', value: '복합상가, {sale_left}일 남음', when: 'sale_left > 0' }, { label: '전기', value: '이번 주는 무료', when: 'spark_on' },
        { label: '일요일', value: '장터 트럭 오는 날' },
      ] },
    ],
    // 마을 모습이 바뀌면 사진도 바뀐다(언덕 전망대 · 마을 중심가). 이름은 하나고 조건으로 가른다
    photos: [{ name: '정제소', img: plant }, ...TOWN.LIST.flatMap((p) => {
      const w = TOWN.bgWord(p), open = TOWN.openWhen(p), pic = (word, when) => ({ name: p.name, img: `bg.${word}.day.clear`, ...(when && when !== 'true' ? { when } : {}) });
      return Array.isArray(w) ? w.map((x, i) => pic(x.word, w.slice(0, i).map((y) => `not (${y.when})`).concat(x.when === 'true' ? [] : x.when).join(' and '))) : [pic(w, open)];
    })],
    keep: 8,
  };
  /** 깨어난 아침 — 그 주 월요일 신문에 실린다. 사람마다의 _wake 사건에 붙인다 */
  const born = (p) => set('paper_new', `paper_new + (paper_new == "" ? "" : " · ") + ${Q(p.name)}`);
  return { vars, derived, NIGHT, PAY, actions, tab, notices, gazette, born };
}

module.exports = { buildPaper, told, NAME, FEE, FREE, TOPICS, COLUMNS, DESK };
