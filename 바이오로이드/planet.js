'use strict';
// 🪐 행성 시장 — 빚을 다 갚은 뒤의 2부. 지역 다섯 · 경쟁 회사 · 점유율 · 지점 · 판촉 · 뒤의 세 막. schema.js가 부른다. 설계: docs/design-바이오로이드-행성-시장.md, 숫자는 numbers.js의 planet
//
// - 일요일 밤에 한 번 센다. 장터와 납품에서 판 것을 지역마다 견줘 볼 뿐이고, 파는 값과 단추는 그대로다.
// - 점유율은 0.5%p씩 오르니 변수(sh_)에는 두 배로 센다(HALF). 화면에는 half()로 되돌려 보인다.
// - 오늘 밤 얼마나 오를지(gp_)를 파생으로 한 번만 셈한다 — 화면의 미리보기와 밤의 정산이 같은 값을 쓴다.
// - 축제의 간판(voyage.js)이 올려 줄 몫은 vb_에 적혀 온다 — 여기서는 일요일 밤에 같이 더할 뿐이다.
// - 한 번 채운 목표 아래로는 안 내려간다. 낮다고 받는 벌은 없다. 안 봐도 손해가 없다.
// - 이름(지역 · 회사)은 REGIONS 한 곳. 아스테르 합성만 1부에서 왔다(story.js의 COMPANY). id는 변수 이름이라 바꾸지 않는다.
// - 명성의 뒤 등급(numbers.js의 fame.far, rev 61)이 여기에 닿는다: 지점 값이 싸지고(fame_off), 집중 지역이 일요일 밤마다 조금 더 오른다(fame_pull). 축제 간판 값은 voyage.js가 같은 값으로 깎는다.
// - 소식은 협동조합의 편지와 신문으로 온다. 그곳에 직접 가는 것은 여행이다(voyage.js).
const T = require('./numbers'), { COMPANY } = require('./story'), N = T.planet, Q = JSON.stringify;
const HALF = 2, STEP = N.step * HALF, TOP = 3, NONE = '없음', FAR = T.fame.far;
/** 등급마다의 값 — 뒤 등급(FAR.from부터)만 list의 값, 앞은 0 */
const byFar = (list) => T.fame.names.map((_, k) => (k >= FAR.from ? list[k - FAR.from] : 0));
const batchim = (s) => (s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0, iga = (s) => s + (batchim(s) ? '이' : '가'), eun = (s) => s + (batchim(s) ? '은' : '는'), eul = (s) => s + (batchim(s) ? '을' : '를'), won = (n) => n.toLocaleString('en-US');
/** 세 자리마다 쉼표 — 식을 받아 글을 내는 식으로 */
const won3 = (x) => `((${x}) >= 1000 ? floor((${x}) / 1000) + "," + ((${x}) % 1000 < 10 ? "00" : ((${x}) % 1000 < 100 ? "0" : "")) + (${x}) % 1000 : "" + (${x}))`;

// rest 우리도 경쟁 회사도 아닌 몫(%, 화면에만), at 별 지도의 자리(%) — 그림-주문-행성.md의 ①과 같은 자리, who 회사 한 줄, spots 지점 1 · 2 · 3단계의 모습
const REGIONS = [
  { id: 'veldra', name: '벨드라 전역', icon: '🌾', goods: ['우유', '식수'], rival: '벨드라 낙농연합', rest: 25, at: [13, 60], who: '섹터마다 창고를 둔 큰 조합. 느긋하고 텃세가 세다',
    spots: ['남쪽 섹터 교역소 한쪽에 판매대를 하나 얻었다', '교역소 옆의 빈 곡물 창고를 가게로 고쳤다', '교역소 정문 앞에 정제소 이름을 건 본점을 열었다'] },
  { id: 'ring', name: '고리 정거장', icon: '🛰️', goods: ['술', '연료'], rival: '오르빗 보급', rest: 20, at: [29, 30], who: '배가 닿는 곳이면 어디든 있는 보급 회사. 싸고 맛이 없다',
    spots: ['화물 부두에 자판기 한 대를 들였다', '전망 복도 끝의 닫혀 있던 음료 판매대를 이어받았다', '도착 홀 정면에 가게를 냈다'] },
  { id: 'torva', name: '토르바 광산 위성', icon: '⛏️', goods: ['식수', '연료'], rival: '토르바 자원', rest: 10, at: [47, 64], who: '광부의 월급도 식권도 물도 이 회사 것이다',
    spots: ['승강기 입구에 교대 시간마다 서는 손수레를 냈다', '광장 모퉁이의 빈집을 가게로 고쳤다', '광부 식당과 벽을 튼 큰 가게를 열었다'] },
  { id: 'linea', name: '휴양 행성 리네아', icon: '🏝️', goods: ['꿀', '우유'], rival: '리네아 식품', rest: 25, at: [64, 28], who: '포장이 물건보다 비싸다',
    spots: ['물 위 숙소의 아침 식탁에 작은 병으로 올리기로 했다', '산책로에 차양을 친 가게를 냈다', '선착장 앞에 통유리 가게를 열었다'] },
  { id: 'core', name: '코어 월드', icon: '🏙️', goods: ['꿀', '술'], rival: COMPANY, rest: 20, at: [86, 60], who: '정제소를 사려던 화학 회사',
    spots: [`${COMPANY} 맞은편의 좁은 가게를 얻었다`, '옆 가게까지 터서 두 배로 넓혔다', '건물 한 층을 빌려 본점으로 꾸몄다'] },
].map((r, i, all) => ({ ...r, ...N.regions[r.id], sh: `sh_${r.id}`, br: `br_${r.id}`, gn: `gn_${r.id}`, gp: `gp_${r.id}`, vb: `vb_${r.id}`, on: `pl_${r.id}`, prev: i ? { name: all[i - 1].name, sh: `sh_${all[i - 1].id}` } : null }));
const LAST = REGIONS[REGIONS.length - 1];

// 1부(story.js의 ACTS) 뒤에 잇는 세 막. 규칙은 같다 — notify는 글 그대로 실려 {…}가 안 풀리고, now(direct)와 secret은 풀린다. said = 회사 편지에 고른 답을 지침에 이어 적는다
const ACTS = [
  { id: 'beyond', label: '섹터 7 밖으로', said: true, now: '정제소 물건이 섹터 7 밖에도 나간다. 매니저와 식구들은 여전히 정제소에서 살고, 바깥 소식은 협동조합의 편지와 신문으로 온다.',
    unlock: `debt <= 0 and pl_wait >= ${N.wait} and story_reply != "—"`, enter: [{ set: 'pl_on', expr: 'true' }],
    notify: '협동조합에서 두툼한 봉투가 왔다. 빚을 다 갚은 것을 축하한다는 말 뒤에 본론이 있다 — 정제소 물건을 섹터 7 밖에도 내 보자는 것이다. 벨드라의 다른 섹터부터 시작해 고리 정거장으로, 더 멀리까지. 배편과 자리는 협동조합이 알아볼 테니 어디에 힘을 실을지만 정하면 된다고 한다. 봉투 안쪽에는 접힌 옛 종이가 한 장 더 있었다. 친척이 오래전에 같은 일을 하려고 쓴 신청서다. 날짜만 있고 도장이 없다.',
    secret: '친척도 한 번 정제소 물건을 섹터 7 밖에 내 보려 했다. 신청서까지 썼지만 그해 흉년이 들었고, 내다 팔 물건을 마을에 외상으로 내주느라 그만두었다.' },
  { id: 'across', label: '맞은편 가게', said: true, now: `${iga(COMPANY)} 길 건너의 경쟁 상대가 됐다. 장사로만 맞선다 — 사람을 보내거나 해코지하지 않는다.`,
    unlock: LAST.on,
    notify: `코어 월드에도 지점을 낼 수 있게 됐다는 소식과 함께 협동조합이 자리 사진을 보내왔다. 큰길가의 좁은 가게다. 가만히 들여다보면 빈 가게의 유리창에 길 건너 건물이 비친다 — ${COMPANY}의 본사다. 편지 끝에 한 줄이 덧붙어 있다. “맞은편에서 벌써 그 가게가 누구 것이 되는지 물어 왔습니다.”`,
    secret: `코어 월드에서 정제소가 알아본 가게는 ${COMPANY}의 본사 맞은편이다. 회사는 그 가게가 누구 것이 되는지 먼저 물어 왔다.` },
  { id: 'noauction', label: '경매는 없다', now: '오래 끌던 일이 끝났다. 회사는 이제 거래처다.',
    unlock: `${LAST.sh} >= ${STEP * TOP}`,
    first: [['거절', '지난번에 보내 주신 답장은 아직 가지고 있습니다.'], ['태움', '지난번 편지에는 답을 받지 못했습니다. 그것도 답이었겠지요.'], ['보관', '지난번 편지를 아직 가지고 계시다면 이제 버리셔도 됩니다.']],
    notify: `${COMPANY}에서 두꺼운 종이에 찍은 편지가 왔다. 인수하겠다는 말은 어디에도 없다. 코어 월드에서 정제소 물건을 찾는 손님이 회사 손님보다 많아졌으니, 회사의 식당과 매점에도 꿀과 우유를 대 줄 수 있겠느냐는 주문서다. 맨 아래에 누가 손으로 한 줄을 적어 두었다. “경매에서 뵐 일은 없겠습니다.”`,
    secret: `${eun(COMPANY)} 정제소를 사려던 일을 접고 손님이 됐다. 코어 월드에서 정제소의 몫이 회사보다 커졌고, 회사가 먼저 물건을 대 달라고 청했다.` },
];

/** 파는 단추가 부른다 — 그 품목을 판 값을 이번 주 몫에 더한다. cr은 재고를 비우기 전의 식 */
const sold = (v, cr) => ({ set: `sw_${v}`, expr: `sw_${v} + ${cr}` });

/** @param h { int, enm, Q1, SUN, goods: { 품목: { v } }, icons, lit: { led, board, boards, cols } } */
function buildPlanet({ int, enm, Q1, SUN, goods, icons, lit }) {
  const { led, board, boards, cols } = lit, R = REGIONS, text = (id, label) => ({ id, label, type: 'text', init: '', maxLength: 80, ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });
  const byLevel = (list, x) => list.slice(1).reduceRight((rest, v, i) => `(${x} == ${i + 1} ? ${v} : ${rest})`, String(list[0])), at = (x, f, other) => R.reduceRight((rest, r) => `(${x} == ${Q(r.name)} ? ${f(r)} : ${rest})`, String(other));
  const half = (x) => `(floor((${x}) / ${HALF}) + ((${x}) % ${HALF} == 1 ? ".5" : ""))`;
  const wants = (r) => `(${r.goods.map((j) => `sw_${goods[j].v}`).join(' + ')})`, room = (r) => `(${r.br} * ${STEP} - ${r.sh})`, floorOf = (r) => `floor(${r.sh} / ${STEP}) * ${STEP}`, focused = (r) => `pl_focus == ${Q(r.name)}`;
  const names = (f, sep = ' · ') => R.map((r, i) => `(${f(r)} ? ${i ? `(${R.slice(0, i).map(f).join(' or ')} ? ${Q(sep)} : "") + ` : ''}${Q(r.name)} : "")`).join(' + ');
  const P = Object.entries(N.promo), promo = (i) => P.slice(1).reduceRight((rest, [k, x]) => `(pl_promo == ${Q(k)} ? ${x[i] * (i ? HALF : 1)} : ${rest})`, '0');
  const ready = (r) => `(${r.on} and ${room(r)} > 0 and ${wants(r)} > 0)`;   // 오늘 밤 오를 수 있다 — 지점이 있고, 상한 아래고, 찾는 것을 팔았다
  const base = (r) => { const [[most, a], [some, b], [, c]] = N.gain; return `(${wants(r)} > sw_sum * ${most} ? ${a * HALF} : (${wants(r)} >= sw_sum * ${some} ? ${b * HALF} : ${c * HALF}))`; };
  const prey = (r) => `(${r.on} and ${r.sh} > ${floorOf(r)})`, onSun = (id, expr) => ({ set: id, expr: `${SUN} ? ${expr} : ${id}` });
  // 그 지역이 찾는 것을 맡은 사람이 없다 — 안 만들면 영영 안 오르니 까닭을 알려 준다(on_은 schema.js의 담당 수)
  const nobody = (r) => `(${r.on} and ${room(r)} > 0 and ${wants(r)} == 0 and ${r.goods.map((j) => `on_${goods[j].v}`).join(' + ')} == 0)`, orOf = (r) => `${r.goods[0]}${batchim(r.goods[0]) ? '이나' : '나'} ${r.goods[1]}`;
  const waits = (r) => (r.prev ? `${iga(r.prev.name)} ${N.open}%를 채우면 열린다` : '');

  const vars = [
    bool('pl_on', '행성 시장이 열림'), int('pl_wait', '빚을 다 갚고 지난 밤', 0, 0, 99, Q1),
    enm('pl_focus', '집중 지역', R.map((r) => r.name), R[0].name, Q1), enm('pl_promo', '판촉', P.map(([k]) => k), NONE, Q1),
    ...R.flatMap((r) => [int(r.sh, `${r.name} 점유율(두 배)`, 0, 0, STEP * TOP, Q1), int(r.br, `${r.name} 지점`, 0, 0, TOP, Q1), int(r.gn, `${r.name} 지난주에 오른 점유율(두 배)`, 0, -STEP, STEP, Q1)]),
    ...Object.entries(goods).map(([j, g]) => int(`sw_${g.v}`, `이번 주에 판 ${j}`, 0, 0, 9999999, Q1)),
    int('pl_ad', '지난주에 쓴 판촉비', 0, 0, 99999, Q1), int('pl_got', '지난주에 받은 행성 보너스', 0, 0, 99999, Q1), text('pl_hit', '지난주에 목표를 채운 지역'), int('rv_roll', '경쟁 회사 굴림', 0, 0, 999, Q1), text('rv_at', '지난주에 경쟁 회사가 할인한 지역'),
  ];
  /** 지점 한 단계의 값 — 이름값만큼 싸다 */
  const cost = (r) => `round(${byLevel([...r.cost, 0], r.br)} * (100 - fame_off) / 100)`;
  const derived = [
    { id: 'fame_off', label: '이름값 — 지점과 간판 값 할인', expr: byLevel(byFar(FAR.off), 'rank'), format: '{v}%' },
    { id: 'fame_pull', label: '이름값 — 집중 지역에 더 오르는 점유율(두 배)', expr: byLevel(byFar(FAR.pull.map((x) => x * HALF)), 'rank') },
    ...R.map((r) => ({ id: r.on, label: `${r.name} 열림`, expr: r.prev ? `pl_on and ${r.prev.sh} >= ${N.open * HALF}` : 'pl_on' })),
    { id: 'sw_sum', label: '이번 주 출하값', expr: Object.values(goods).map((g) => `sw_${g.v}`).join(' + ') },
    // 낼 것과 사료값을 빼고 남는 돈으로만 — 판촉 때문에 굶지 않게
    { id: 'pl_fee', label: '오늘 밤 나갈 판촉비', expr: `${at('pl_focus', ready, 'false')} and spare_cash >= ${promo(0)} ? ${promo(0)} : 0` },
    ...R.map((r) => ({ id: r.gp, label: `${r.name} 오늘 밤 오를 점유율(두 배)`, expr: `${r.on} and ${room(r)} > 0 ? min(${room(r)}, (${ready(r)} ? ${base(r)} * (${focused(r)} ? ${N.focus} : 1) + (${focused(r)} and pl_fee > 0 ? ${promo(1)} : 0) + (${focused(r)} ? fame_pull : 0) : 0) + ${r.vb}) : 0` })),
    { id: 'pl_pay', label: '행성 보너스', expr: R.map((r) => byLevel([0, ...r.pay], `floor(${r.sh} / ${STEP})`)).join(' + '), format: '매주 {v}cr' },
    { id: 'pl_goals', label: '채운 목표', expr: R.map((r) => `floor(${r.sh} / ${STEP})`).join(' + ') },
    { id: 'pl_prey', label: '경쟁 회사가 노릴 만한 지역 수', expr: R.map((r) => `(${prey(r)} ? 1 : 0)`).join(' + ') },
    { id: 'pl_full', label: '집중 지역이 상한에 닿음', expr: `pl_on and ${at('pl_focus', (r) => `${room(r)} <= 0`, 'false')}` },
    { id: 'pl_idle', label: '집중 지역이 찾는 것을 맡은 사람이 없음', expr: `pl_on and ${at('pl_focus', nobody, 'false')}` },
    { id: 'pl_need', label: '지점을 올릴 만한 지역', expr: `pl_on ? ${R.reduceRight((rest, r) => `(${r.on} and ${r.br} < ${TOP} and ${room(r)} <= 0 ? ${Q(r.name)} : ${rest})`, '""')} : ""` },
    { id: 'pl_need_cost', label: '그 지점의 값', expr: at('pl_need', cost, 0) },
  ];

  // 일요일 밤 — 이자와 정산서 넘기기보다 먼저(schema.js). 판촉비와 보너스는 정산서의 '마을 · 그 밖'으로 간다
  const NIGHT = [
    { set: 'pl_wait', expr: 'debt <= 0 ? min(99, pl_wait + 1) : 0' },
    ...R.map((r) => onSun(r.gn, r.gp)), onSun('pl_ad', 'pl_fee'),   // 돈이 빠지기 전에 다 셈해 둔다
    ...['credits', 'wk_etc'].map((id) => onSun(id, `${id} - pl_ad`)),
    onSun('pl_hit', names((r) => `floor((${r.sh} + ${r.gn}) / ${STEP}) > floor(${r.sh} / ${STEP})`)),
    ...R.map((r) => onSun(r.sh, `${r.sh} + ${r.gn}`)),
    // 경쟁 회사의 할인 — 목표를 채우고 남은 몫만 깎는다
    onSun('rv_roll', 'rand(0, 999)'),
    onSun('rv_at', `(rv_roll % ${N.rival.every} == 0 and pl_prey > 0 ? ${R.reduceRight((rest, r, i) => `(${prey(r)} and floor(rv_roll / ${N.rival.every}) % pl_prey == ${i ? R.slice(0, i).map((x) => `(${prey(x)} ? 1 : 0)`).join(' + ') : '0'} ? ${Q(r.name)} : ${rest})`, '""')} : "")`),
    ...R.flatMap((r) => { const cut = `(rv_at == ${Q(r.name)} ? min(${N.rival.down * HALF}, ${r.sh} - ${floorOf(r)}) : 0)`; return [onSun(r.gn, `${r.gn} - ${cut}`), onSun(r.sh, `${r.sh} - ${cut}`)]; }),
    onSun('pl_got', 'pl_pay'), ...['credits', 'wk_etc'].map((id) => onSun(id, `${id} + pl_got`)),
    ...Object.values(goods).map((g) => onSun(`sw_${g.v}`, '0')), ...R.map((r) => onSun(r.vb, '0')),
  ];

  // ── 태블릿 ── 별 지도(고리가 한 바퀴 차면 60%) → 셈 셋 → 지역마다 한 장
  const star = (r) => `<div class="pm-n pm-${r.id} {${r.on} ? "" : "pm-off"} {${r.on} and ${focused(r)} ? "pm-focus" : ""}" style="left:${r.at[0]}%;top:${r.at[1]}%;--v:{round(100 * ${r.sh} / ${STEP * TOP})}"><u><i></i></u>${led(r.name, 'sct-led-s')}<small>{${r.on} ? ${half(r.sh)} + "%" : "🔒"}</small></div>`;
  // 잠긴 곳은 바로 다음에 열릴 하나만 카드로 — 나머지는 지도에서 보인다
  const card = (r, i) => `<div class="sct-bd pm-card {${r.on} ? "" : ${i ? `(${R[i - 1].on} ? "pm-lock" : "pm-hide")` : '"pm-lock"'}}"><h4>${r.icon} ${r.name}</h4>${led(`{${r.on} ? ${half(r.sh)} + "%" : "🔒"}`, `sct-led-l {${r.sh} >= ${STEP * TOP} ? "sct-c-ok" : "sct-c-warn"}`)}`
    + `<div class="pm-bar"><i class="pm-us" style="width:{${r.sh} / ${HALF}}%"></i><i class="pm-co" style="width:{${100 - r.rest} - ${r.sh} / ${HALF}}%"></i></div>`
    + `<p>{${r.on} ? ${Q(`${r.rival} `)} + ${half(`${(100 - r.rest) * HALF} - ${r.sh}`)} + ${Q(`% · 그 밖 ${r.rest}%`)} : ${Q(waits(r))}}</p><p>찾는 것 — ${r.goods.map((j) => `${icons[j]} ${j}`).join(' · ')}</p>`
    + `<p>{not ${r.on} ? "" : (${r.sh} >= ${STEP * TOP} ? ${Q(`목표를 다 채웠다 — 매주 ${r.pay[TOP - 1]}cr`)} : (${room(r)} <= 0 ? (${r.br} == 0 ? "지점을 내면 오르기 시작한다" : "지점의 상한에 닿았다 — 지점을 올리면 더 오른다") : ${byLevel(r.pay.map((x, i) => Q(`목표 ${N.step * (i + 1)}%를 채우면 매주 ${x}cr`)), `floor(${r.sh} / ${STEP})`)}))}</p>`
    + `<p>{${r.gp} > 0 ? "오늘까지 판 것으로 일요일 밤 +" + ${half(r.gp)} + "%p" + (${r.vb} > 0 ? " · 축제 간판의 몫까지" : "") : (${r.gn} > 0 ? "지난주 +" + ${half(r.gn)} + "%p" : (${r.gn} < 0 ? "지난주 −" + ${half(`0 - ${r.gn}`)} + "%p" : (${nobody(r)} ? ${Q(`${eul(orOf(r))} 맡은 사람이 없다 — 주간 배정에서 맡겨야 오른다`)} : "")))}{rv_at == ${Q(r.name)} ? (${r.gp} > 0 ? " · 지난주에 " : " · ") + ${Q(`${iga(r.rival)} 할인을 걸었다`)} : ""}</p></div>`;
  const TPL = `<div class="pm">${R.map(star).join('')}</div>` + boards(cols(
    board('💰 행성 보너스', led(`매주 {pl_pay}cr`, 'sct-led-l {pl_pay > 0 ? "sct-c-warn" : "sct-c-dim"}') + `<p>목표 {pl_goals} / ${R.length * TOP} — 일요일 밤에 들어온다. 정산서에는 '마을 · 그 밖'으로 적힌다</p>`),
    board('📣 판촉', led('{pl_promo == "없음" ? "안 함" : pl_promo}', 'sct-led-l {pl_promo == "없음" ? "sct-c-dim" : "sct-c-ok"}') + `<p>{pl_promo == "없음" ? "돈을 쓰면 집중 지역이 더 빨리 오른다" : (pl_fee > 0 ? "일요일 밤에 " + ${won3('pl_fee')} + "cr이 나간다" : (${at('pl_focus', (r) => `${room(r)} <= 0`, 'false')} ? "집중 지역이 상한이라 이번 주는 돈이 안 나간다" : (${at('pl_focus', (r) => `${wants(r)} > 0`, 'false')} ? "낼 것을 빼면 모자라 이번 주는 쉰다" : "집중 지역이 찾는 것을 팔아야 나간다")))}</p>`),
    board('🏷️ 오르는 법', `<p>그 주에 판 것 가운데 그 지역이 찾는 품목이 절반을 넘으면 +${N.gain[0][1]}%p, 4분의 1이 넘으면 +${N.gain[1][1]}%p, 조금이라도 팔면 +${N.gain[2][1]}%p. 집중 지역은 ${N.focus}배{fame_pull > 0 ? ", 거기에 이름값 +" + floor(fame_pull / ${HALF}) + (fame_pull % ${HALF} == 1 ? ".5" : "") + "%p" : ""}. 정제소 등급이 「${T.fame.names[FAR.from]}」부터면 이름값이 붙는다 — 집중 지역 +${FAR.pull.join(' → ')}%p, 지점과 축제 간판 값 −${FAR.off.join(' → ')}%. 가끔 경쟁 회사가 할인을 걸면 ${N.rival.down}%p까지 깎이지만, 한 번 채운 목표 아래로는 안 내려간다</p>`)), `<div class="pm-cards">${R.map(card).join('')}</div>`);
  const tabs = [
    {
      id: 'planet', label: '행성', icon: '🪐', when: 'pl_on', page: '시장', view: 'board', top: true, badge: `${SUN} and pl_need != "" and relief_owed == 0 and spare_cash >= pl_need_cost ? 1 : 0`, sub: '매주 {pl_pay}cr · 목표 {pl_goals}/' + R.length * TOP,
      note: '일요일 장터와 납품에서 판 것을 지역마다 견줘, 일요일 밤에 점유율이 오른다. 파는 값은 그대로다. 안 바꾸면 다음 주에도 그대로 간다.', template: TPL,
      slots: [
        { var: 'pl_focus', label: '집중 지역', keep: true, bad: 'pl_full or pl_idle', say: `{pl_full ? "상한에 닿았다" : (pl_idle ? "찾는 것을 만드는 사람이 없다" : "${N.focus}배로 오른다" + (fame_pull > 0 ? " · 이름값 +" + floor(fame_pull / ${HALF}) + (fame_pull % ${HALF} == 1 ? ".5" : "") + "%p" : ""))}`, choices: Object.fromEntries(R.map((r) => [r.name, { note: `${r.goods.join(' · ')} · 지금 {${half(r.sh)}}%{${r.sh} >= ${STEP * TOP} ? " · 다 채웠다" : (${room(r)} <= 0 ? " · 지점부터" : "")}`, ...(r.prev ? { when: r.on, lock: waits(r) } : {}) }])) },
        { var: 'pl_promo', label: '판촉', keep: true, say: '{pl_promo == "없음" ? "돈을 안 쓴다" : "매주 저절로 나간다"}', choices: Object.fromEntries(P.map(([k, [cost, up]]) => [k, { note: cost ? `한 주 ${won(cost)}cr · 집중 지역 +${up}%p 더` : '돈을 안 쓴다' }])) },
      ],
    },
    {
      id: 'branch', under: 'planet', label: '지점', icon: '🏢', when: 'pl_on', note: `지점 한 단계가 점유율 ${N.step}%까지 연다. 목표를 채우면 매주 보너스가 들어온다. 일요일에만 올린다. 정제소 등급이 「${T.fame.names[FAR.from]}」부터면 이름값으로 값이 ${FAR.off.join(' → ')}% 싸진다.`,   // 탭의 note는 틀을 안 푼다 — 지금 할인은 줄마다의 note에 적는다
      items: R.map((r) => ({ var: r.br, label: r.name, icon: r.icon, max: TOP, cost: cost(r), requires: `${SUN} and relief_owed == 0 and ${r.on}`, requiresLabel: r.prev ? `일요일에만 · ${waits(r)}` : '일요일에만 · 구제 대출이 있으면 갚은 뒤에',
        note: `지금 {${half(r.sh)}}% · 상한 {${r.br} * ${N.step}}%{${r.br} < ${TOP} ? " → " + (${r.br} + 1) * ${N.step} + "%" : ""}. 목표마다 매주 ${r.pay.join(' → ')}cr{fame_off > 0 ? " · 이름값으로 " + fame_off + "% 싸다" : ""}. 상대는 ${r.rival} — ${r.who}`,
        inject: `[행성 시장] ${r.name} — {${byLevel(['""', ...r.spots.map(Q)], r.br)}}. 협동조합이 사진을 보내왔다. 매니저가 그곳에 간 것은 아니다.` })),
    },
  ];
  return {
    vars, derived, NIGHT, tabs, acts: ACTS, sold,
    todo: [
      { when: `${SUN} and pl_need != "" and relief_owed == 0 and spare_cash >= pl_need_cost`, text: `{pl_need}의 지점을 올릴 수 있다 — {${won3('pl_need_cost')}}cr`, tab: 'branch', tone: 'ok' },
      { when: `${SUN} and pl_full and (${R.map((r) => `(${r.on} and ${room(r)} > 0)`).join(' or ')})`, text: '집중 지역이 상한에 닿았다 — 다른 곳에 힘을 싣거나 지점을 올린다', tab: 'planet', tone: 'warn' },
      { when: `${SUN} and pl_idle`, text: `행성 — 집중 지역이 찾는 {${at('pl_focus', (r) => Q(orOf(r)), '""')}} 담당이 없다`, tab: 'crew', tone: 'warn' },
    ],
    notices: [
      { id: 'pl_open', room: 'coop', when: 'pl_on', go: 'planet', title: '섹터 7 밖에 내 보시겠습니까', text: `벨드라의 다른 섹터부터 자리를 알아 두었습니다. 태블릿의 행성 앱에서 지점을 내고, 힘을 실을 곳만 정해 주세요. 나머지는 저희가 합니다.` },
      { id: 'pl_hit', room: 'coop', when: 'pl_hit != ""', key: 'week', go: 'planet', title: '목표를 채웠습니다', text: '{pl_hit}에서 정제소 물건을 찾는 집이 부쩍 늘었습니다. 이제 매주 {pl_pay}cr이 더 들어갑니다.' },
      { id: 'pl_rival', room: 'coop', when: 'rv_at != ""', key: 'week', go: 'planet', quiet: true, title: '맞은편의 할인', text: `{${at('rv_at', (r) => Q(`${r.name}에서 ${iga(r.rival)} 값을 크게 내렸습니다.`), '""')}} 손님이 조금 빠졌지만 단골은 남았습니다.` },
    ],
    // 신문이 아는 것 — 공개된 일만(paper.js)
    facts: [`{pl_hit != "" ? "섹터 7 정제소의 물건이 " + pl_hit + "에서 부쩍 잘 팔린다는 소식이 왔다 — 마을의 자랑거리다" : ""}`, `{${at('rv_at', (r) => Q(`${r.name}에서 ${iga(r.rival)} 값을 크게 내려, 섹터 7 정제소의 물건이 조금 덜 나갔다`), '""')}}`],
    line: `{pl_on ? "행성 시장(점유율): " + ${R.map((r, i) => `(${r.on} ? ${Q(`${i ? ' · ' : ''}${r.name} `)} + ${half(r.sh)} + "%" + (${r.br} == 0 ? "(지점 없음)" : "") : "")`).join(' + ')} + " · 힘 싣는 곳 " + pl_focus : ""}`,
    directives: [{ id: 'planet_market', when: 'pl_on', text: `[행성 시장] 정제소 물건은 협동조합을 거쳐 다른 지역에도 나간다. 지역마다 버티고 있는 회사가 있다 — ${R.map((r) => `${r.name}: ${r.rival}`).join(', ')}. 회사는 장사 상대일 뿐 악당이 아니다. {vy_been != "" ? "매니저가 직접 가 본 곳: " + vy_been + ". 나머지는 아직 가 본 적이 없다." : "매니저와 식구들은 아직 그곳에 가 본 적이 없다."} 소식은 편지 · 신문 · 메신저로 온다. 그곳에 가는 것은 유저가 여행을 걸었을 때뿐이니 이야기에서 저절로 떠나지 않는다. 점유율과 지점은 현황의 숫자대로만 말하고, 평소의 하루가 먼저다.` }],
    paper: { id: 'planet_deal', look: 'cert', when: 'scn_act == "noauction" and scn_turns >= 1', title: '납품 계약서', sub: '코어 월드 · {year}년 {month}월 {dom}일', text: `${COMPANY}의 식당과 매점에`, amount: '꿀 · 우유', more: '섹터 7 바이오 정제소가 물건을 댄다. 값은 정제소가 정한다.', sign: `${COMPANY} 구매부`, seal: '계약', stamp: [{ text: '체결' }] },
    feats: { most: `max(${R.map((r) => r.sh).join(', ')}) / ${HALF}`, opened: R.map((r) => `(${r.sh} >= ${STEP} ? 1 : 0)`).join(' + '), core: `${LAST.sh} / ${HALF}` },
  };
}

module.exports = { buildPlanet, sold, won3, REGIONS, ACTS, HALF, STEP, TOP };
