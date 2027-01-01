'use strict';
// 📅 한 해 — 축제 여덟 · 휴일 스무 날 · 작은 날 여섯 · 생일. schema.js가 부른다. 설계: docs/design-달력.md, 숫자는 numbers.js의 year
//
// - 날을 더하려면 YEAR에 한 줄. id는 조건식(day_id)이 읽는 이름이라 바꾸지 않는다.
// - 휴일은 날만 적으면 저절로 쉰다. 축제는 GO에 한 줄(가면 무엇이 다른가)을 같이 적는다. 그 밖의 일은 아래 night · 상점(gift_x) · schema.js(전기비 · 수확 · 마을 수입)에 있다.
// - 사건은 조건이 참인 동안 매번 나오니 '올해 그날은 봤다'(day_seen)를 적어 한 번만. 휴일과 작은 날은 사건 없이 현황 줄(day_say)로만 알린다 — 빨리 가기를 안 세운다.
// - 식구 생일은 깨어난 아침에 저절로 적힌다(born). 나이나 돌 이야기는 쓰지 않는다 — 처음부터 성인체다. 아이들이 나오는 말도 쓰지 않는다.
const T = require('./numbers'), Y = T.year, { byHard, sayHard } = require('./level'), fameOf = (n) => byHard((h) => Math.round(n * h.fame));   // 명성은 난이도만큼
const Q = JSON.stringify, batchim = (name) => (name.charCodeAt(name.length - 1) - 0xac00) % 28 > 0, iga = (name) => name + (batchim(name) ? '이' : '가'), ida = (name) => name + (batchim(name) ? '이다' : '다');
const GOODS = Object.keys(T.goods);

// kind: festival 축제 · holiday 휴일 · small 작은 날. big = 큰 명절(사건으로 알리고 빨리 가기가 선다). lead = 대목 품목(그 앞 일요일이 마감인 납품 주문이 이 품목으로 온다. 여럿이면 굴린다)
const YEAR = [
  { id: 'sail', icon: '🚀', label: '항해자의 날', kind: 'holiday', month: 4, dom: 12, note: '옛 지구에서 첫 사람이 별로 나간 날', tell: '언덕에서 종이배에 불을 실어 띄우고, 저마다 가 보고 싶은 별을 말한다' },
  { id: 'seed', icon: '🌱', label: '파종제', kind: 'festival', month: 4, weekday: '토', nth: 3, note: '한 해 농사를 여는 날', tell: '이웃들이 씨앗을 나누고 서로의 밭에 물을 뿌려 준다', perks: ['다녀오면 오늘 밤 밭에서 두 배로 거둔다'] },
  { id: 'labor', icon: '🛠️', label: '일꾼의 날', kind: 'holiday', month: 5, dom: 1, note: '일하는 이들이 쉬는 날. 읍내 가게도 문을 닫는다', tell: '읍내 가게도 문을 닫고 다들 늦잠을 잔다' },
  { id: 'flower', icon: '🌼', label: '꽃시장', kind: 'festival', month: 5, weekday: '토', nth: 3, lead: ['꿀'], note: '마을 한가운데가 화분과 꽃다발로 덮인다', tell: '@P이 화분과 꽃다발로 덮이고, 꿀 바른 과자를 파는 좌판이 줄을 선다', perks: [`꽃을 사면 한 사람에 ${Y.flower.cost}cr, 모두 친밀도 +${Y.flower.int}`] },
  { id: 'charter', icon: '📜', label: '헌장의 날', kind: 'holiday', month: 5, dom: 29, note: '바이오로이드에게 이름과 쉬는 날을 준 헌장이 선 날', tell: '바이오로이드의 이름과 쉴 권리를 적은 헌장을 다 같이 읽는다. 식구들에게는 남다른 날이다', perks: ['오늘 일을 시키면 다른 휴일보다 더 서운해한다'] },
  { id: 'found', icon: '🏘️', label: '개척 기념일', kind: 'festival', month: 6, weekday: '토', nth: 3, note: '첫 개척선이 벨드라에 내린 날. 밀브룩의 생일이다', tell: '첫 개척선이 내린 날을 기념해 마을 사람들이 긴 식탁을 펴고 옛날이야기를 나눈다', perks: ['다녀오면 이번 주 마을 수입이 두 배'] },
  { id: 'signal', icon: '📡', label: '첫 신호의 날', kind: 'holiday', month: 6, dom: 28, note: '벨드라가 보낸 인사가 코어 월드에 닿은 날', tell: '오래 못 본 이에게 안부를 묻는 날이라 벽 단말이 종일 울린다' },
  { id: 'star', icon: '🌌', label: '별맞이 밤', kind: 'small', month: 7, dom: 7, note: '고리 행성이 가장 밝은 밤. 종이에 소원을 적어 언덕에 매단다', tell: '밤이면 언덕에 올라 소원을 적은 종이를 매단다. 누가 무엇을 적었는지는 서로 묻지 않는 것이 예의다', perks: [`모두 친밀도 +${Y.star}`] },
  { id: 'step', icon: '👣', label: '첫 발자국의 날', kind: 'holiday', month: 7, dom: 20, note: '사람이 처음 다른 땅을 밟은 날', tell: '마당에 물을 뿌리고 맨발로 발자국을 찍어 남긴다' },
  { id: 'water', icon: '💦', label: '물놀이 축제', kind: 'festival', month: 7, weekday: '토', nth: 4, lead: ['식수'], note: '소방차가 온 마을에 물을 뿌린다', tell: '소방차가 @P에 물을 뿌리고 모두 흠뻑 젖는다. 더위에 지친 바이오로이드가 가장 기다리는 날이다', perks: [`다녀오면 컨디션 +${Y.water} 더`] },
  { id: 'summer', icon: '🏖️', label: '여름 휴가', kind: 'holiday', month: 8, dom: 15, days: 3, note: '한여름의 사흘. 마을 전체가 느긋해진다', tell: '마을 전체가 느긋해져 그늘과 물가에서 하루를 보낸다' },
  { id: 'silence', icon: '🕯️', label: '침묵의 날', kind: 'holiday', month: 9, dom: 3, note: '통신이 끊긴 사흘을 버틴 해를 기린다', tell: '통신이 끊겼던 해를 기려 단말을 끄고 촛불을 켠다. 저녁이면 마을에 전깃불이 하나도 없다', perks: ['오늘은 전기비가 안 나온다'] },
  { id: 'moon', icon: '🌕', label: '온달절', kind: 'holiday', big: 1, month: 9, weekday: '목', nth: 2, days: 2, note: '고리 행성이 가장 둥글게 차는 밤. 흩어진 식구가 모인다', tell: '벨드라의 한가위. 고리 행성이 가장 둥글게 차는 밤이라, 흩어진 식구가 모여 햇곡식으로 빚은 떡을 나누고 밤늦게까지 하늘을 본다', perks: [`모두 기분 +${Y.big} 더`] },
  { id: 'harvest', icon: '🌾', label: '수확제', kind: 'festival', big: 1, month: 9, weekday: '토', nth: 3, lead: GOODS, note: '한 해의 가장 큰 잔치. 거둔 것을 한 상에 올린다', tell: '한 해의 가장 큰 잔치. @P에 긴 상을 차리고 거둔 것을 이웃과 나눈다', perks: [`다녀오면 모두 기분 +${Y.harvest} 더`] },
  { id: 'leap', icon: '✨', label: '도약의 날', kind: 'holiday', month: 10, dom: 4, note: '빛보다 빠른 배가 처음 별 사이를 건넌 날', tell: '밤이면 들판 너머로 불꽃이 오르고, 배가 지나간 자리라며 하늘을 손가락으로 긋는다' },
  { id: 'fair', icon: '🏆', label: '섹터 7 품평회', kind: 'festival', month: 10, weekday: '토', nth: 2, note: '이웃 마을까지 모여 올해 가장 좋은 것을 가린다', tell: '이웃 마을까지 모여 올해 가장 좋은 우유와 꿀과 술을 가린다', perks: [`창고에 ${Y.fair.need}개 넘게 있는 것 가운데 제일 좋은 품목이 나간다`, `상등품이 많을수록 등수가 오른다 — 명성과 상금(${Y.fair.prize.slice(0, 3).map((x) => `${x}`).join(' · ')}cr)`] },
  { id: 'mask', icon: '🎃', label: '가면의 밤', kind: 'small', month: 10, dom: 31, note: '가면을 쓰고 술집과 골목을 돌며 단것을 나누는 저녁', tell: '저녁이면 다들 가면을 쓰고 술집과 골목을 돌며 단것을 나눈다. 누가 누군지 모르는 척하는 것이 재미다', perks: ['오늘 건네는 간식은 효과가 두 배'] },
  { id: 'eclipse', icon: '🌑', label: '대일식', kind: 'holiday', month: 11, dom: 8, note: '고리 행성이 해를 가려 한낮이 밤이 된다', tell: '고리 행성이 해를 가려 한낮이 밤처럼 캄캄하다. 모두 마당에 나와 하늘을 올려다본다' },
  { id: 'wine', icon: '🍷', label: '햇술 여는 날', kind: 'festival', month: 11, weekday: '토', nth: 3, lead: ['술'], note: '브램 머서가 한 해에 한 번 웃는 날', tell: '잡화점 앞에 술통이 늘어서고, 브램 머서가 한 해에 한 번 웃는다', perks: [`다녀오면 명성 +${Y.wine}`] },
  { id: 'xmas', icon: '🎄', label: '성탄절', kind: 'holiday', big: 1, month: 12, dom: 24, days: 2, lead: ['우유'], note: '난로 곁에서 선물을 주고받는다', tell: '난로 곁에 나무를 세우고 선물을 주고받는다. 이틀 동안 읍내에도 불이 켜져 있다', perks: ['건네는 물건은 효과가 두 배', `모두 기분 +${Y.big} 더`] },
  { id: 'close', icon: '🧾', label: '결산의 밤', kind: 'small', month: 12, dom: 31, note: '장부를 덮고, 저녁에 송년회를 연다', tell: '{ye_seen != year ? "한 해의 장부를 덮는 밤. 저녁에 휴게실에서 송년회가 열린다 — 식구들이 낮부터 틈틈이 상을 준비한다. 시상은 [송년회] 줄이 온 답에서만 그리고, 그 전에는 준비하는 모습까지만 쓴다" : "한 해의 장부를 덮는 밤. 휴게실의 송년회 자리에서 올해 있었던 일을 하나씩 꺼낸다"}', perks: ['한 해의 영수증이 나온다', '저녁에 휴게실에서 송년회 — 가장 많이 만든 품목 셋의 1 · 2 · 3등상과 농담 상 하나', `모두 기분 +${T.yearend.all.mood} · 포만도 +${T.yearend.all.sat} · 친밀도 +${T.yearend.all.int}, 상을 받은 사람은 더`] },   // 송년회는 yearend.js
  { id: 'new', icon: '🎍', label: '새해', kind: 'holiday', big: 1, month: 1, dom: 1, note: '첫 해가 정제소 굴뚝 위로 뜬다', tell: '굴뚝 위로 뜨는 첫 해를 다 같이 보고 올해 바라는 것을 하나씩 말한다', perks: [`모두 기분 +${Y.big} 더`] },
  { id: 'ring', icon: '🪐', label: '고리설', kind: 'holiday', big: 1, month: 1, weekday: '목', nth: 3, days: 3, note: '고리 행성이 한 바퀴를 마치는 날. 뜨거운 떡국과 새해 인사', tell: '벨드라의 설날. 고리 행성이 한 바퀴를 마치는 날이라, 뜨거운 떡국을 먹고 서로 새해 인사를 하며 작은 봉투를 건넨다', perks: [`모두 기분 +${Y.big} 더`] },
  { id: 'snow', icon: '☃️', label: '눈꽃 축제', kind: 'festival', month: 2, weekday: '토', nth: 1, lead: ['연료'], note: '눈 조각이 서고 화톳불이 줄지어 탄다', tell: '@P에 눈 조각이 서고 화톳불이 줄지어 탄다. 마을 사람들이 껴입은 틈에서 바이오로이드의 몸은 난로처럼 따뜻하다', perks: [`다녀오면 컨디션 +${Y.snow} 더`] },
  { id: 'choco', icon: '🍫', label: '밸런타인', kind: 'small', month: 2, dom: 14, note: '초콜릿을 건네는 날', tell: '마음에 둔 이에게 초콜릿을 건네는 날이라 다들 아침부터 은근히 눈치를 본다', perks: ['초콜릿은 효과가 두 배', '받은 사람은 다음 달 답례의 날에 갚는다'] },
  { id: 'first', icon: '🧬', label: '첫 배양의 날', kind: 'holiday', month: 3, dom: 6, note: '첫 바이오로이드가 탱크에서 눈을 뜬 날', tell: '첫 바이오로이드가 눈을 뜬 날을 기려 배양조 앞에 꽃을 놓는다', perks: ['배양조가 하룻밤 더 나아간다'] },
  { id: 'reply', icon: '🎁', label: '답례의 날', kind: 'small', month: 3, dom: 14, note: '지난달 초콜릿을 받은 사람이 무언가를 들고 온다', tell: '지난달에 초콜릿을 받은 사람이 답례를 들고 오는 날이다', perks: [`초콜릿을 준 사람마다 친밀도 +${Y.reply}와 쿠키 하나`] },
];
// 축제에 가면 — [단추에 더 적을 말, 그 자리에서 나는 효과(h → 효과 배열), 그날의 지시]. 밤에 나는 것은 schema.js의 하루 마감
const GO = {
  seed: ['오늘 밤 밭 수확 두 배', () => [], '씨앗을 나누고 서로의 밭에 물을 뿌린다'],
  flower: ['', () => [], '꽃 좌판 사이를 돌아다닌다'],
  found: ['이번 주 마을 수입 두 배', () => [], '긴 식탁에 마을 사람들과 섞여 앉는다'],
  water: [`컨디션 +${Y.water} 더`, (h) => h.all('cond', Y.water), '온종일 물을 맞는다'],
  harvest: [`기분 +${Y.harvest} 더`, (h) => h.all('mood', Y.harvest), '정제소에서 가져간 것도 상에 올린다'],
  fair: ['제일 좋은 품목을 내놓는다', () => [{ set: 'fair_item', expr: 'fair_best' }, { set: 'fair_place', expr: `fair_score >= ${Y.fair.at[0]} ? 1 : (fair_score >= ${Y.fair.at[1]} ? 2 : (fair_score >= ${Y.fair.at[2]} ? 3 : 4))` },
    { set: 'credits', expr: 'credits + fair_prize' }, { set: 'wk_etc', expr: 'wk_etc + fair_prize' }, { set: 'fame', expr: 'fame + fair_fame' }], '정제소에서 제일 잘된 것을 심사대에 올린다. 등수는 현황의 품평회 줄을 따른다'],
  wine: [`명성 +${sayHard((h) => Math.round(Y.wine * h.fame))}`, () => [{ set: 'fame', expr: `fame + ${fameOf(Y.wine)}` }], '잡화점 앞 술통 곁에서 브램 머서와 잔을 부딪친다'],
  snow: [`컨디션 +${Y.snow} 더`, (h) => h.all('cond', Y.snow), '화톳불 곁에서 눈 조각을 구경한다'],
};
const PLACE = ['', '최우수', '우수', '장려', '참가'];

/** @param h { people, lead, int, Q1, SUN, square(광장이 열렸나 — 식), goods: { 품목: { v, val, unit } }, counts 달력 위의 셈에 더할 줄(weather.js), marks 더 적을 날(서약한 날 — vow.js) } */
function buildDays({ people, int, Q1, SUN, square, goods, counts = [], marks = [] }) {
  const add = (v, n, hi) => `clamp(${v} + ${n}, 0, ${hi})`, day = (id) => `day_id == ${Q(id)}`;
  const all = (what, n) => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${p.id}_in ? ${add(`${p.id}_${what}`, n, 100)} : ${p.id}_${what}` }));
  const KEY = '"" + year + day_id', once = (cond) => `(${cond}) and day_seen != ${KEY}`, seen = { set: 'day_seen', expr: KEY };
  const pickBy = (x, rows, other) => rows.reduceRight((rest, [k, e]) => `(${x} == ${Q(k)} ? ${e} : ${rest})`, other);
  const LEADS = YEAR.filter((d) => d.lead);

  // ── 달력 ──
  const calendar = {
    label: '달력', icon: '📅', list: 'plans', soon: 7,
    marks: [
      { id: 'my_day', icon: '🎉', label: '내 생일', called: '매니저의 생일', kind: 'birthday', on: 'my_birth',   // tell에서 day_*에 기대는 파생(my_due …)을 부르면 달력을 세는 도중이라 빈 값이 굳는다
        note: '식구들이 며칠 전부터 몰래 무언가를 준비한다', tell: '{my_seen != year ? "저녁까지는 다들 모르는 척한다" : "저녁에 식구들이 몰래 준비한 자리를 열어 줬다"}', perks: ['저녁에 휴게실에서 무언가 열린다', `모두 기분 +${Y.mine}`] },
      ...YEAR.map(({ lead, big, ...d }) => ({ ...d, ...(d.kind === 'holiday' ? { perks: ['유급 휴일 — 한 사람에 {holiday_pay}cr', ...(d.perks || [])] } : {}), tell: d.tell.replace('@P이', `{${square} ? "광장이" : "마을 중심가가"}`).replace('@P', `{${square} ? "광장" : "마을 중심가"}`), ...(d.kind === 'holiday' ? { skip: '일' } : {}),
        ...(lead ? { lead: { label: `${lead.length > 1 ? d.label : lead[0]} 대목`, icon: '🏮', weekday: '일', count: 1, only: true, short: lead.length > 1 ? '대목' : `${lead[0]} 대목`,
          note: `${lead.length > 1 ? '이날까지 내는 납품 주문은 보너스 두 배. 품목은 두세 주 전에 알린다' : `이날까지 내는 납품 주문이 ${lead[0]}로 온다. 보너스 두 배`}, 시세가 내려도 평소 값` } } : {}) })),
      { id: 'year', icon: '🏭', label: '인수 기념일', kind: 'small', on: 'took', first: '정제소를 맡은 날', note: '정제소를 맡은 지 {n}년이 됐다', tell: '정제소를 맡은 지 {n}년째 되는 날이다. 첫날의 이야기를 꺼내기 좋다', perks: [`모두 기분 +${Y.year}`] },
      ...people.flatMap((p) => [
        { id: `birth_${p.id}`, icon: '🎂', label: `${p.name} 생일`, called: `${p.name}의 생일`, kind: 'birthday', on: `${p.id}_birth`, first: `${p.name} 탄생`, when: `${p.id}_in`, note: '배양조에서 깨어난 날이 돌아왔다', tell: `${iga(p.name)} 배양조에서 깨어난 날이 돌아왔다`, perks: ['저녁에 휴게실에서 파티', '오늘 건네는 물건은 효과가 두 배'] },
        { id: `d100_${p.id}`, icon: '🎂', label: `${p.name} 100일`, called: `${iga(p.name)} 식구가 된 지 100일`, kind: 'birthday', on: `${p.id}_birth`, plus: 100, when: `${p.id}_in`, note: '식구가 된 지 100일', tell: `${iga(p.name)} 깨어나 정제소 식구가 된 지 100일이다`, perks: ['저녁에 휴게실에서 파티', '오늘 건네는 물건은 효과가 두 배'] },
      ]),
      ...marks,
      { icon: '📈', label: '오늘 밤 시세가 바뀐다', weekday: '일', nth: -1, mini: true },
    ],
    counts: [
      { label: '장터 · 이자와 공과금', icon: '💰', in: 'dow == 0 ? 0 : 7 - dow', every: 7 },
      { label: '납품 마지막 날', icon: '🚚', in: '(dow == 0 ? 0 : 7 - dow) + max(0, order_weeks - 1) * 7', when: 'order_left > 0' },
      { label: '배양조가 끝나는 아침', icon: '🧬', in: 'grow_left', when: 'grow_left > 0 and not tank_cold' },
      ...counts,
    ],
    // 예보는 이번 주 일요일까지(일요일에는 다음 한 주)
    peek: { days: 8, icon: `ahead == 0 ? sky_icon : (dow + ahead > 7 ? "" : ${[1, 2, 3, 4, 5, 6, 7].reduceRight((rest, k) => `(dow + ahead == ${k} ? sky_i${k} : ${rest})`, '""')})` },
    picks: [
      { var: 'my_birth', label: '내 생일', icon: '🎉' },
      // 하던 판에서 벌써 있던 식구 — 깨어난 날을 모르니 유저가 고른다
      ...people.map((p) => ({ var: `${p.id}_birth`, label: `${iga(p.name)} 깨어난 날`, icon: '🧬', year: true, when: `${p.id}_in and ${p.id}_birth == ""` })),
    ],
  };

  const text = (id, label, init = '', more = {}) => ({ id, label, type: 'text', init, maxLength: 24, ...Q1, ...more });
  const vars = [
    { id: 'plans', label: '약속', type: 'list', init: [], maxItems: 12, itemMaxLength: 40, ...Q1, desc: '이야기에서 **날을 정한** 약속만 "무엇 @+며칠 뒤"로 더한다(예: 온천 가기 @+3). 날을 안 정했거나 이미 있는 약속이면 적지 마라. 지난 것은 시스템이 지운다.' },
    text('my_birth', '매니저 생일'), text('took', '정제소를 맡은 날', '2187-04-01'), text('day_seen', '알린 날'), int('my_seen', '생일을 챙긴 해', 0, 0, 99999, Q1),   // 내 생일의 저녁은 birth.js
    { id: 'over', label: '휴일 특근', type: 'bool', init: false, ...Q1 },
    text('order_feast', '주문한 축제'), text('feast_next', '다음 주문의 축제'), int('order_span', '주문 받은 일요일 수', T.order.every, 1, T.order.every + 1, Q1),   // 대목 주문 — schema.js의 NEWS가 굴린다
    text('fair_item', '품평회에 낸 것'), int('fair_place', '품평회 등수', 0, 0, 4, Q1),
    int('yr_in', '올해 수입', 0, -9999999, 99999999, Q1), int('yr_out', '올해 지출', 0, 0, 99999999, Q1), int('yr_best', '올해 가장 많이 번 주', 0, 0, 9999999, Q1), int('yr_off', '올해 쉰 휴일', 0, 0, 366, Q1),
  ];
  const personVars = (p) => [text(`${p.id}_birth`, `${p.name} 깨어난 날`), { id: `${p.id}_choco`, label: `${p.name} 초콜릿 받음`, type: 'bool', init: false, ...Q1 }];

  const score = (g, j) => `(${g.v} >= ${Y.fair.need} ? round(100 * ${g.val} / (${g.v} * ${T.goods[j].price[0]})) : 0)`, scores = Object.entries(goods).map(([j, g]) => [j, score(g, j)]);
  const derived = [
    // 휴일 — 일요일은 정산날이라 안 건드린다(달력이 월요일로 미룬다). 배양조에 있거나 쓰러진 사람은 그대로
    { id: 'holiday', label: '오늘 휴일', expr: 'day_kind == "holiday" and not over' },
    { id: 'holiday_pay', label: '휴일 수당', expr: Y.holiday.pay.slice(1).reduceRight((rest, v, i) => `(rank == ${i + 1} ? ${v} : ${rest})`, String(Y.holiday.pay[0])), format: '한 사람에 {v}cr' },
    { id: 'overtime', label: '오늘 특근', expr: `day_kind == "holiday" and over and not (${SUN})` },
    // 대목 주문 — 예고가 와 있으면 그것을, 아니면 지금 주문을 말한다
    { id: 'feast_now', label: '대목 주문의 축제', expr: `order_next != "없음" ? feast_next : order_feast` },
    { id: 'feast_name', label: '대목', expr: pickBy('feast_now', LEADS.map((d) => [d.id, Q(d.label)]), '""') },
    { id: 'feast_done', label: '낸 대목', expr: pickBy('order_feast', LEADS.map((d) => [d.id, Q(`${d.label} 대목 ▸ 보너스 두 배`)]), '""') },   // 송장의 띠 — 일요일에는 다음 예고와 겹쳐 있어 지금 주문만 본다
    { id: 'order_next_w', label: '다음 주문의 기한', expr: `feast_next != "" and lead_next_id == feast_next ? clamp(round(lead_next_in / 7), 1, ${T.order.every + 1}) : ${T.order.every}` },
    { id: 'next_day', label: '다음 날', expr: 'day_id != "" ? "오늘 " + day_name : (day_next_in < 999 ? day_next + " " + day_next_in + "일 뒤" : "")' },
    ...people.map((p) => ({ id: `${p.id}_bday`, label: `${p.name} 축하할 날`, expr: `has(day_ids, ${Q(`birth_${p.id}`)}) or has(day_ids, ${Q(`d100_${p.id}`)})` })),
    // 내일이 누구의 날인가 — 다른 식구가 전날 귀띔한다
    { id: 'eve_who', label: '내일의 주인공', expr: `day_next_in != 1 ? "" : ${people.reduceRight((rest, p) => `(day_next_id == ${Q(`birth_${p.id}`)} or day_next_id == ${Q(`d100_${p.id}`)} ? ${Q(p.name)} : ${rest})`, '""')}` },
    { id: 'eve_from', label: '귀띔하는 식구', expr: `eve_who == "" ? "" : ${people.reduceRight((rest, p) => `(${p.id}_in and eve_who != ${Q(p.name)} ? ${Q(p.name)} : ${rest})`, '""')}` },
    { id: 'fair_score', label: '품평회 점수', expr: `max(${scores.map((s) => s[1]).join(', ')})` },
    { id: 'fair_best', label: '제일 좋은 품목', expr: scores.reduceRight((rest, [j, e]) => `(fair_score > 0 and ${e} == fair_score ? ${Q(j)} : ${rest})`, '"없음"') },
    { id: 'fair_prize', label: '품평회 상금', expr: [1, 2, 3].reduceRight((rest, k) => `(fair_place == ${k} ? ${Y.fair.prize[k - 1]} : ${rest})`, `(fair_place == 4 and fair_item != "없음" ? ${Y.fair.prize[3]} : 0)`) },
    { id: 'fair_fame', label: '품평회 명성', expr: [1, 2, 3].reduceRight((rest, k) => `(fair_place == ${k} ? ${fameOf(Y.fair.fame[k - 1])} : ${rest})`, `(fair_place == 4 and fair_item != "없음" ? ${fameOf(Y.fair.fame[3])} : 0)`) },
    { id: 'fair_say', label: '품평회', expr: `fair_place == 0 ? "" : (fair_item == "없음" ? "내놓을 것이 없어 구경만 했다" : fair_item + " — " + ${[1, 2, 3].reduceRight((rest, k) => `(fair_place == ${k} ? ${Q(PLACE[k] + '상')} : ${rest})`, Q('등수에는 못 들었다'))})` },
  ];

  const actions = [{
    id: 'over_set', label: '⚙️ 휴일 특근', mode: 'oneshot', instant: true, when: 'true',
    inject: '[휴일 특근] {over ? "다음 휴일 하루는 쉬지 않고 일하기로 했다" : "휴일 특근을 물렀다 — 다 같이 쉰다"}.',
    effects: [{ set: 'over', expr: 'not over' }],
  }];

  const F = Y.fest;
  const stay = { label: `🏭 오늘은 일한다 (기분 +${F.stay})`, effects: all('mood', F.stay), inject: '[축제] 축제에는 안 가고 평소대로 일했다 — 이웃이 축제 음식을 한 바구니 싸다 줬다.' };
  const goText = (d) => `[축제] 오늘은 일을 쉬고 정제소 식구가 다 같이 ${d.label}에 간다 — ${GO[d.id][2]}.`;
  const events = [
    ...YEAR.filter((d) => d.kind === 'festival').map((d) => {
      const [more, fx] = GO[d.id], base = `생산 없음 · 기분 +${F.mood} · 컨디션 +${F.cond}`;
      const go = { label: `🎪 다 같이 간다 (${base}${more ? ` · ${more}` : ''})`, when: day(d.id), effects: [{ set: 'fest', expr: 'true' }, ...fx({ all })], inject: goText(d) };
      const buy = d.id === 'flower' ? [{ label: `💐 가서 꽃도 산다 (한 사람에 ${Y.flower.cost}cr · 모두 친밀도 +${Y.flower.int})`, when: `${day(d.id)} and credits >= joined * ${Y.flower.cost}`,
        effects: [{ set: 'fest', expr: 'true' }, { set: 'wk_gift', expr: `wk_gift + joined * ${Y.flower.cost}` }, { set: 'credits', expr: `credits - joined * ${Y.flower.cost}` }, ...all('int', Y.flower.int)], inject: `${goText(d)} 매니저가 한 사람마다 어울리는 꽃을 골라 준다.` }] : [];
      return { id: `fest_${d.id}`, when: once(day(d.id)), effects: [seen], timeout: 3, choices: [go, ...buy, stay], notify: `오늘은 ${ida(d.label)} — ${d.note}. 아침부터 마을 쪽에서 음악이 들리고, 정제소 식구들도 놀러 오라는 전갈이 왔다.` };
    }),
    ...YEAR.filter((d) => d.big && d.kind === 'holiday').map((d) => ({ id: `big_${d.id}`, when: once(day(d.id)), effects: [seen], notify: `오늘은 ${d.days > 1 ? `${d.label}, ${['', '', '이틀', '사흘'][d.days]} 연휴의 첫날이다` : ida(d.label)} — ${d.note}.` })),
    // 하던 판 — 첫 사람은 인수하던 날 아침에 깨어났다. 그것만은 저절로 채운다(소식은 없다)
    { id: 'first_birth', when: `begun and (${people.map((p) => `(start_who == ${Q(p.name)} and ${p.id}_birth == "")`).join(' or ')})`, once: true, effects: people.map((p) => ({ set: `${p.id}_birth`, expr: `start_who == ${Q(p.name)} and ${p.id}_birth == "" ? took : ${p.id}_birth` })) },
    { id: 'reply_day', when: once(`${day('reply')} and (${people.map((p) => `${p.id}_choco`).join(' or ')})`),
      effects: [seen, ...people.map((p) => ({ set: `${p.id}_int`, expr: `${p.id}_choco ? ${add(`${p.id}_int`, Y.reply, 100)} : ${p.id}_int` })), { set: 'it_cookie', expr: `min(it_cookie + ${people.map((p) => `(${p.id}_choco ? 1 : 0)`).join(' + ')}, ${T.shop.keep})` }, ...people.map((p) => ({ set: `${p.id}_choco`, expr: 'false' }))],
      notify: '지난달 매니저에게 초콜릿을 받은 식구가 저마다 답례를 들고 왔다 — 손수 구운 쿠키다.' },
  ];

  /** 하루 마감 — 그날의 일이 끝난 뒤, 날짜가 넘어가기 전 */
  const NIGHT = [
    // 유급 휴일 — 협동조합이 식구 수만큼 준다. 특근하면 없다
    ...['credits', 'wk_etc'].map((id) => ({ set: id, expr: `${id} + (holiday ? joined * holiday_pay : 0)` })),
    ...all('mood', `(day_id == "year" ? ${Y.year} : (holiday and (${YEAR.filter((d) => d.big && d.kind === 'holiday').map((d) => day(d.id)).join(' or ')}) ? ${Y.big} : (overtime ? (${day('charter')} ? ${Y.over.charter} : ${Y.over.mood}) : 0)))`),
    ...all('int', `(${day('star')} ? ${Y.star} : 0)`),
    { set: 'grow_left', expr: `${day('first')} and grow_left > 1 ? grow_left - 1 : grow_left` },
    { set: 'yr_off', expr: 'yr_off + (holiday ? 1 : 0)' }, { set: 'over', expr: 'day_kind == "holiday" ? false : over' }, { set: 'fair_place', expr: '0' },
    // 한 해 장부 — 새해 첫날 밤에 새로 센다
    ...[['yr_in', 'wk_in'], ['yr_out', 'wk_out']].map(([y, w]) => ({ set: y, expr: `${day('new')} ? 0 : ${y} + (${SUN} ? ${w} : 0)` })), { set: 'yr_best', expr: `${day('new')} ? 0 : (${SUN} ? max(yr_best, wk_net) : yr_best)` }, { set: 'yr_off', expr: `${day('new')} ? 0 : yr_off` },
  ];

  const papers = [
    // 특별한 날 아침 — 일력 한 장. 연휴는 첫날에만(key가 그대로라)
    { id: 'morning', look: 'day', when: 'day_id != ""', key: 'day_id', title: '{day_name}', sub: '{day_note}', icon: '{day_icon}', ink: '{day_kind == "birthday" ? "pink" : (day_kind == "small" ? "blue" : "red")}', lamps: 'day_kind == "festival"',
      fall: '{day_kind == "birthday" ? "spark" : (day_id == "water" ? "drop" : (day_id == "moon" or day_id == "ring" or day_id == "star" or day_id == "eclipse" or day_id == "leap" or day_id == "sail" ? "star" : (month == 12 or month <= 2 ? "snow" : (month <= 5 ? "petal" : (month >= 9 ? "leaf" : "spark")))))}' },
    { id: 'fair', look: 'cert', when: 'fair_place >= 1 and fair_place <= 3', title: '상장', sub: '섹터 7 품평회 · {year}년', text: '섹터 7 바이오 정제소의', amount: `{fair_item} — {fair_place == 1 ? "${PLACE[1]}상" : (fair_place == 2 ? "${PLACE[2]}상" : "${PLACE[3]}상")}`,
      more: '올해 섹터 7에서 난 것 가운데 뛰어난 솜씨를 보였기에 이 상장과 상금 {fair_prize}cr을 드립니다.', sign: '섹터 7 협동조합장', seal: '품평회 심사' },
    { id: 'year', look: 'receipt', when: day('close'), title: '섹터 7 정제소', sub: '{year}년 결산', rows: [{ label: '수입', value: '+{yr_in + wk_in}' }, { label: '지불', value: '−{yr_out + wk_out}' }, { line: true }, { label: '식구', value: '{joined}명' }, { label: '정제소 등급', value: '{rank_name}' }, { label: '다 같이 쉰 휴일', value: '{yr_off}일' }, { label: '가장 많이 번 주', value: '{max(yr_best, wk_net)}cr' }, { label: '남은 빚', value: '{debt_say}cr' }],
      total: { label: '한 해 순수익', value: '{yr_in + wk_in - yr_out - wk_out}cr' }, stamp: [{ when: 'yr_in + wk_in >= yr_out + wk_out', text: '흑자' }, { text: '적자', tone: 'blue' }], note: '올해도 고생 많았습니다' },
  ];

  const notices = [
    ...(people.length > 1 ? people.map((p) => ({ id: `${p.id}_eve`, room: p.id, when: `eve_from == ${Q(p.name)}`, key: 'eve_who', go: 'mail', text: p.eve || '내일은 {day_next}. 좋아하는 것을 하나 준비해 두면 좋겠다.' })) : []),
  ];

  const tab = { id: 'cal', label: '달력', icon: '🗓️', panel: 'calendar', sub: '{next_day}', actions: ['over_set'],
    actionInfo: { over_set: { title: '휴일 특근', note: `{over ? "걸어 뒀다 — 다음 휴일 하루는 평소처럼 일한다. 수당은 없고 그날 밤 모두 기분 −${-Y.over.mood}" : "휴일은 저절로 쉬고 수당이 나온다(한 사람에 " + holiday_pay + "cr). 급한 주문이 있을 때 걸어 두면 다음 휴일 하루만 평소처럼 일한다 — 수당이 없고 모두 기분 −${-Y.over.mood}"}`, button: '{over ? "특근 풀기" : "특근 걸기"}' } } };

  /** 대목 주문 — 내일(일요일) 새 주문이 나가는데 두세 주 안에 대목이 있으면 그 몫으로. 바로 내일이 대목이면 아니다 */
  const feast = {
    due: 'lead_next_in > 1 and lead_next_in <= 22', good: (roll) => pickBy('feast_next', LEADS.filter((d) => d.lead.length === 1).map((d) => [d.id, Q(d.lead[0])]), roll),
    times: (v) => `(${v} != "" ? ${Y.feast} : 1)`, name: (v) => pickBy(v, LEADS.map((d) => [d.id, Q(d.label)]), '""'),
  };

  // 쉬는 날은 아침의 일력과 달력 앱에만 보였다 — 평일이 명절이면 일하는 날인 줄 알고 [같이 일하기]를 눌렀다(rev 66)
  const todo = { when: 'holiday', text: '{day_icon} 오늘은 {day_name} — 다 같이 쉬는 날. 일하려면 휴일 특근을 켠다', tab: 'cal', tone: 'ok' };

  return { calendar, feast, vars, personVars, derived, actions, events, NIGHT, papers, notices, tab, todo,
    onTurn: [{ list: 'plans', expire: 'elapsed' }], allow: [{ id: 'plans' }],
    born: (p) => ({ set: `${p.id}_birth`, expr: 'year + "-" + month + "-" + dom' }),
    line: '{day_say != "" or day_soon != "" or fair_say != "" ? "달력: " + (day_say != "" ? "오늘 " + day_say : "") + (fair_say != "" ? " · 품평회 " + fair_say : "") + (day_say != "" and day_soon != "" ? " / " : "") + (day_soon != "" ? "이레 안 " + day_soon : "") : ""}' };
}

module.exports = { YEAR, GO, buildDays };
