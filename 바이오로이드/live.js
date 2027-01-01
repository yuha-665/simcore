'use strict';
// 📡 라이브 방송 — 방송 앱 · 켜고 끄기 · 채팅 설정. schema.js가 부른다. 설계: docs/design-바이오로이드-라이브.md
// 켜서 보는 방송(1단계) 위에 구독자 · 파는 값 덤 · 홍보 담당 · 자유 방송(2단계, rev 47)이 얹혀 있다.
// - 유저의 원칙(2026-12-23): 심코어는 서사를 돕지 유저를 시스템에 묶지 않는다. 홍보는 맡기면 자동이고, 한 번도 안 켜 봐도 다 들어온다. 직접 보면 덤만 있다. 저절로 켜지지 않는다.
// - 구독자(subs)는 밤에만 는다: 홍보 담당 + 직접 본 방송의 반응(cast_fun, 보조가 0~3) + 자유 방송. 일요일 밤마다 조금 준다. 많을수록 파는 값에 덤(cast_up) — 다섯 품목과 가공품에, 주문 보너스에는 안 붙는다.
// - 홍보 담당에게 밤 후원은 없다. 후원은 켜서 볼 때만 오는 덤이다(1단계 그대로).
// - 자유 방송: 토요일 밤에 다음 주 하루를 정하고, 그 전날 밤 기분 좋은 식구 하나가 뽑혀 아침에 톡을 보낸다. 무엇을 할지는 사람마다 둘 가운데 하나(인물/<이름>.js의 air). 숫자는 numbers.js의 cast.
// 사람을 더하면(people.js) 진행자 후보에 저절로 들어간다. GUIDE(시청자 말투) · SHOWS(방송 종류) · GIFTS(후원) · GOALS(목표)는 고쳐 쓰는 자리다.

// 방송 종류 — say 고르는 칸의 한 줄, open 켜는 장면에 덧붙일 말, mood 시청자 채팅의 분위기. at 시작하는 시각 · place 자리(안 적으면 저녁 7시 휴게실), more 시청자 수 배수, need 나오는 사람마다 있어야 할 기분(내켜야 한다)
// 후원은 종류와 무관하게 같다 — 한 가지만 틀게 되지 않게. bgm 자리는 schema.js의 tunes
const NIGHT_SHOW = '18금', SHOWS = {
  '수다': { say: '하루 이야기를 편하게' },
  '질문 받기': { say: '올라오는 질문을 골라 답한다' },
  '요리': { say: '부엌에서 만든 것을 들고 와 맛본다' },
  '공장 구경': { say: '설비와 창고를 돌며 보여 준다' },
  '노래': { say: '신청곡을 받아 부른다', more: 1.2, open: '낡은 마이크를 톡톡 두드려 보고 첫 곡을 고른다. 노랫말은 짧게 지어 부르고 실제 있는 노래의 가사는 옮기지 않는다.', mood: '노래 방송이다. 신청곡과 앙코르를 외치고, 음이 나가면 놀리다가도 잘 부르면 말이 없어진다.' },
  '게임': { say: '옛날 게임기로 한 판', more: 1.1, open: '옛 지구의 낡은 게임기를 화면에 물리고 한 판을 시작한다. 잘하는지 못하는지는 그 사람답게.', mood: '게임 방송이다. 훈수가 끊이지 않고, 지면 놀리고 이기면 제 일처럼 떠든다.' },
  'ASMR': { say: '밤에 작은 소리로 재워 준다', at: 22, place: '숙소', more: 0.8, open: '불을 낮추고 마이크 가까이에서 속삭인다. 소리(천 스치는 소리, 병 두드리는 소리, 숨소리)를 글로 그린다.', mood: 'ASMR 방송이다. 다들 누워서 듣느라 채팅이 느리고 짧다. 말끝을 흐리다 하나둘 자러 간다.' },
  [NIGHT_SHOW]: { say: '성인 인증한 사람만 들어온다', at: 23, place: '숙소', more: 1.5, need: 50, open: '성인 인증을 마친 시청자만 들어오는 심야 방송이다. 나오는 사람이 스스로 고른 방송이고, 어디까지 할지는 그 사람이 정한다 — 싫다고 한 것은 하지 않는다.', mood: '성인 인증을 마친 어른들만 있는 심야 방송이다. 들뜨고 낯뜨거운 농담이 오가지만 진행자가 선을 그으면 바로 따른다. 억지로 시키거나 깎아내리는 말은 없다.' },
};
const LINES = Object.entries(SHOWS), byShow = (f, other) => LINES.filter(([, s]) => f(s) != null).reduceRight((rest, [k, s]) => `(cast_show == ${JSON.stringify(k)} ? ${JSON.stringify(f(s))} : ${rest})`, JSON.stringify(other));
const GUIDE = '섹터 7과 밀브룩 사람들이다 — 농부, 배달부, 협동조합 사람, 야간 근무자, 심심한 익명. 익명 게시판 같은 짧은 반말에 초성(ㅋㅋ, ㄷㄷ)과 드립을 섞는다. 정제소 물건과 동네 소식에 관심이 많고, 서로 티격태격해도 진행자를 깎아내리지는 않는다.' + ` {${byShow((s) => s.mood, '')}}`;
const AIR = 19, NEED = SHOWS[NIGHT_SHOW].need;   // 저녁 방송 시각
const SOLO = '혼자', ALL = '다 같이';
// 후원 (2026-12-26 유저 — 실제 수입으로 조금만, 그날 밤 정산 때). 답마다 CHANCE%로 한 줄: [금액, 몫, 조건]. TIERS = 중간 · 큰 · 대박이 시작되는 금액.
// 한 번에 평균 10cr 남짓이라 방송 한 번이 25cr 안팎, 하루 A_DAY번까지라 오래 틀어도 60cr쯤이다. 처음 하루 벌이가 100cr쯤 — 안 봐도 아쉽지 않은 덤. 대박은 방송 여섯 번에 한 번쯤.
const CHANCE = 70, A_DAY = 5, TIERS = [10, 25, 60];
const GIFTS = [[3, 50], [5, 40], [10, 30], [25, 15], [60, 12], [100, 5, 'fame >= 100'], [150, 4, 'fame >= 220']];
// 목표 — 채우면 시청자들이 뜻을 모은 물건이 휴게실에 들어오고 다 같이 기뻐한다(기분 +GOAL_MOOD). 여덟 가지를 다 모으면 케이크가 되풀이된다
const GOALS = [['전기담요', 40], ['보드게임 한 상자', 60], ['낡은 턴테이블', 80], ['창가 화분', 100], ['빈백 소파', 130], ['새 오븐', 160], ['필름 영사기', 200], ['천체 망원경', 250]];
const CAKE = ['다 같이 먹을 케이크', 120], GOAL_MOOD = 6;

const info = (title, note, button) => ({ title, note, button });

const { byHard, sayHard } = require('./level'), T = require('./numbers'), C = T.cast, PROMO = '홍보';
/** 스스로 켜는 방송 — 사람마다 하고 싶은 것 둘과 그날 아침의 톡. 안 적은 사람은 이것. 심야 방송은 넣지 않는다(고르는 것은 유저) */
const AIR_PLAIN = { shows: ['수다', '질문 받기'], say: ['오늘 저녁 7시에 이야기 방송을 켜 보려고 해. 시간 나면 보러 와.', '오늘 저녁 7시에 질문 받는 방송을 켜 보려고 해. 하나쯤 물어봐 줘.'] };
const steps = (table, x) => table.slice(0, -1).reduceRight((rest, [lo, v]) => `(${x} >= ${lo} ? ${v} : ${rest})`, String(table.at(-1)[1]));
/** 방송 덤 — 파는 단추가 받을 돈(cr 식)에 얹는다. 정산서의 '방송 덤' 줄로 간다. 돈은 부르는 쪽이 promo_n만큼 더한다 */
const promoPlus = (cr) => [{ set: 'promo_n', expr: `round((${cr}) * cast_up / 100)` }, { set: 'wk_promo', expr: 'wk_promo + promo_n' }];
const promoSay = (cr) => `(cast_up > 0 ? " · 방송 덤 +" + round((${cr}) * cast_up / 100) + "cr" : "")`;

/** @param people 봇에 들어가는 사람(그림이 있는 사람)  @param h { int, Q1 } */
function buildLive(people, { int, Q1, ready = 'true' }) {
  const Q = JSON.stringify, names = people.map((p) => p.name), free = (p) => `(${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank)`;
  const can = people.map((p) => `(cast_who == ${Q(p.name)} and ${free(p)})`).join(' or ');
  // 함께 나오는 사람 — 고른 뒤에 진행자를 바꾸거나 그 사람이 쓰러져도 안 어긋나게 늘 지금 상태로 센다
  const joins = (p, w = 'cast_with') => `(cast_who != ${Q(p.name)} and (${w} == ${Q(p.name)} or ${w} == ${Q(ALL)}) and ${free(p)})`;
  // 내켜야 하는 방송(need) — 진행자와 같이 나오는 사람 모두. 안 내키는 사람의 이름을 댄다
  const needs = LINES.filter(([, s]) => s.need), shyOf = (k, s, p) => `(cast_show == ${Q(k)} and (cast_who == ${Q(p.name)} or ${joins(p)}) and ${p.id}_mood < ${s.need})`;
  const byGoal = (f, last) => GOALS.reduceRight((rest, g, i) => `(cast_goal == ${i} ? ${f(g)} : ${rest})`, last);
  const n = (id, label, max) => ({ id, label, type: 'int', init: 0, min: 0, max, quiet: true }), text = (id, label, maxLength = 40) => ({ id, label, type: 'text', init: '', maxLength, quiet: true });
  const airOf = (p) => ({ ...AIR_PLAIN, ...(p.air || {}) }), who = (x, f, other = '""') => people.reduceRight((rest, p) => `(${x} == ${Q(p.name)} ? ${f(p)} : ${rest})`, other), listed = (f) => people.map((p, i) => `(${f(p)} ? ${i ? `(${people.slice(0, i).map(f).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ');
  // ready = 방송 장비가 있다(unlock.js의 방송 세트 — 하던 판은 늘 참). 없으면 홍보를 맡겨도 방송을 못 하고, 아무도 스스로 켜지 않는다
  const onDuty = (p) => `(${ready} and ${p.id}_did == ${Q(PROMO)})`, aired = (p) => `(${onDuty(p)} or has(cast_in, ${Q(p.name)}) or free_who == ${Q(p.name)})`, duty = (p) => `(${ready} and ${p.id}_in and ${p.id}_work == ${Q(PROMO)})`;
  const willing = (p) => `(${ready} and ${free(p)} and ${p.id}_mood >= ${C.free.from} and ${p.id}_work != ${Q(PROMO)})`;   // 스스로 켤 만한 사람 — 홍보 담당은 어차피 날마다 한다
  // 켜는 일 — 두 단추가 같이 쓴다. 나온 사람은 켤 때 적어 둔다(밤에는 고르는 칸이 바뀌어 있을 수 있다)
  const START = [{ set: 'cast_on', expr: 'true' }, { set: 'location', expr: byShow((s) => s.place, '휴게실') }, { set: 'cast_mem', expr: `cast_who + "의 " + (cast_show == ${Q(NIGHT_SHOW)} ? "심야" : cast_show) + " 방송"` },
    { set: 'cast_in', expr: people.map((p) => `(has(cast_in, ${Q(p.name)}) or (cast_who == ${Q(p.name)} and ${free(p)}) or ${joins(p)} ? ${Q(`${p.name} `)} : "")`).join(' + ') },
    { set: 'skip_min', expr: 'hour >= 5 and hour < cast_at ? cast_at * 60 - hour * 60 - minute : 0' }];   // 자정을 넘긴 밤이면 그 자리에서
  const led = (t, cls = '') => `<b class="sct-led ${cls}">${t}</b>`, board = (title, body) => `<div class="sct-bd"><h4>${title}</h4>${body}</div>`;
  // 방송 중에는 접는다 — 채팅 칸이 화면을 쓴다(skin.js의 .cs-hide)
  const TPL = `<div class="sct-bds {cast_on ? "cs-hide" : ""}"><div class="sct-cols">${[
    board('📺 구독자', `${led('{subs}명', 'sct-led-l sct-c-ice')}<div class="sct-gauge"><i style="width:{cast_next == 0 ? 100 : round(100 * subs / cast_next)}%"></i></div><p>{cast_up > 0 ? "파는 값에 +" + cast_up + "%" : "아직 덤이 없다"}{cast_next > 0 ? " · " + cast_next + "명이면 +" + cast_then + "%" : " · 끝까지 올랐다"}{cast_new > 0 ? " · 어제 +" + cast_new + "명" : ""}</p><p>일요일 밤마다 ${Math.round(C.fade * 100)}%쯤 떠난다. 주문 보너스에는 안 붙는다</p>`),
    board('📣 홍보 담당', `${led('{promo_who == "" ? "없음" : promo_who}', 'sct-led-l {promo_who == "" ? "sct-c-dim" : "sct-c-ok"}')}<p>{promo_who == "" ? "주간 배정에서 담당을 홍보로 두면 만드는 대신 날마다 방송해 구독자를 모은다. " + (joined < 3 ? "식구가 셋은 되어야 본전이다" : (joined < 6 ? "지금 식구 수라면 네 주에 한 주쯤이 알맞다" : (joined < 11 ? "지금 식구 수라면 두 주에 한 주쯤이 알맞다" : "식구가 많으니 한 사람이 늘 맡아도 좋다"))) : ""}${people.map((p) => `{${duty(p)} ? ${Q(`${p.name} — 일하는 날 +`)} + ${p.id}_draw + "명" + (${p.id}_air >= ${C.fans.at(-2)[0]} ? "(단골 팬 +" + ${steps(C.fans, `${p.id}_air`)} + ")" : "") + ". " : ""}`).join('')}{promo_who != "" ? "기분이 좋을수록, 방송을 많이 할수록 는다. 켜서 보지 않아도 된다" : ""}</p>`),
    board('🎬 스스로 켜는 방송', `${led('{free_who == "" ? "오늘은 없다" : free_who + " · " + free_show}', 'sct-led-l {free_who == "" ? "sct-c-dim" : "sct-c-warn"}')}<p>한 주에 하루, 기분이 ${C.free.from}을 넘는 식구가 톡을 보내고 제 방송을 켠다. 안 봐도 구독자 +${C.free.subs}명, 그 사람 기분 +${C.free.mood}</p>`),
  ].join('')}</div></div>`;
  const tonight = 'cast_tip > 0 ? "오늘 후원 " + cast_tip + "cr은 밤에 들어온다" : ';
  return {
    vars: [
      { id: 'cast_on', label: '방송 중', type: 'bool', init: false, quiet: true },
      { id: 'cast_who', label: '방송 진행', type: 'enum', enum: names, init: names[0], quiet: true },
      { id: 'cast_with', label: '방송 함께', type: 'enum', enum: [SOLO, ...names, ALL], init: SOLO, quiet: true },
      { id: 'cast_show', label: '방송 종류', type: 'enum', enum: Object.keys(SHOWS), init: Object.keys(SHOWS)[0], quiet: true },
      n('cast_tip', '오늘 방송 후원', 9999), n('cast_cnt', '오늘 후원 횟수', 99), n('cast_got', '지난밤 정산한 방송 후원', 9999), n('cast_fund', '방송 목표에 모인 후원', 9999), n('cast_goal', '이룬 방송 목표 수', GOALS.length),
      n('cast_wk', '이번 주 방송한 날', 99), n('cast_lw', '지난주 방송한 날', 99), text('cast_mem', '마지막 방송'),   // 마을 신문이 읽는다(paper.js)
      // 구독자 — cast_in 오늘 켜서 본 방송에 나온 사람, cast_fun 오늘 방송 반응(보조가 매긴다), cast_new 어제 늘어난 구독자, cast_top 가 본 가장 높은 덤, promo_n 방금 판 값에 붙은 덤
      text('cast_in', '오늘 방송에 나온 사람', 120), { ...n('cast_fun', '오늘 방송 반응', 3), desc: '오늘 생방송의 반응 0~3 — 시청자가 웃거나 감탄하거나 다 같이 떠든 장면이 있으면 +1, 크게 터졌으면 +2. 밋밋했으면 적지 마라.' }, n('cast_new', '어제 늘어난 구독자', 9999), n('cast_top', '가 본 가장 높은 방송 덤', 100), n('promo_n', '방금 붙은 방송 덤', 9999999),
      // 자유 방송 — free_dow 이번 주 며칟날(1~6), free_who 오늘 스스로 켜는 사람, free_no 둘 가운데 무슨 방송
      n('free_dow', '자유 방송 요일', 6), n('free_roll', '자유 방송 굴림', 999), n('free_no', '자유 방송 종류', 2), text('free_who', '오늘 스스로 방송하는 사람'),
    ],
    /** 화면과 AI에게 보이는 것 — 앞자리(보조에게 싣는 관리 항목 24개)를 안 밀게 명성 뒤에 둔다 */
    subs: int('subs', '방송 구독자', 0, 0, 999999, { format: '{v}명' }),
    personVars: (p) => [int(`${p.id}_air`, `${p.name} 방송한 날`, 0, 0, 9999, Q1)],   // 해가 바뀌어도 남는다 — 단골 팬
    derived: [
      { id: 'cast_up', label: '방송 덤', expr: steps(C.up, 'subs'), format: '+{v}%' }, { id: 'cast_next', label: '다음 덤까지 구독자', expr: C.up.slice(0, -1).reduce((rest, [lo]) => `(subs < ${lo} ? ${lo} : ${rest})`, '0') }, { id: 'cast_then', label: '다음 방송 덤', expr: steps(C.up, 'cast_next') },
      ...people.map((p) => ({ id: `${p.id}_draw`, label: `${p.name} 하루 홍보`, expr: `${ready} ? ${steps(C.gain, `${p.id}_mood`)} + ${steps(C.fans, `${p.id}_air`)} : 0`, format: '구독자 +{v}명' })),
      { id: 'promo_who', label: '홍보 담당', expr: listed(duty) },
      { id: 'free_n', label: '스스로 방송할 만한 사람 수', expr: people.map((p) => `(${willing(p)} ? 1 : 0)`).join(' + ') }, { id: 'free_k', label: '그 가운데 몇째', expr: 'free_n > 0 ? free_roll % free_n : 0' },
      { id: 'free_show', label: '오늘 스스로 하는 방송', expr: who('free_who', (p) => { const [a, b] = airOf(p).shows; return `(free_no == 2 ? ${Q(b)} : ${Q(a)})`; }) }, { id: 'free_ok', label: '스스로 하는 방송을 볼 수 있음', expr: `${who('free_who', free, 'false')} and not has(cast_in, free_who)` },
      { id: 'cast_at', label: '방송 시각', expr: byShow((s) => s.at, AIR) }, { id: 'cast_shy', label: '내키지 않는 사람', expr: needs.flatMap(([k, s]) => people.map((p) => [k, s, p])).reduceRight((rest, [k, s, p]) => `(${shyOf(k, s, p)} ? ${Q(p.name)} : ${rest})`, '""') },
      // 앞에 누가 있으면 가운뎃점을 찍고 잇는다 — "카나타 · 아쿠아"
      { id: 'cast_co', label: '방송에 함께 나오는 사람', expr: people.map((p, i) => `(${joins(p)} ? ${i ? `(${people.slice(0, i).map((q) => joins(q)).join(' or ')} ? " · " : "") + ` : ''}${Q(p.name)} : "")`).join(' + ') },
      { id: 'cast_want', label: '방송 목표', expr: byGoal((g) => Q(g[0]), Q(CAKE[0])) }, { id: 'cast_need', label: '방송 목표 금액', expr: byGoal((g) => g[1], CAKE[1]) },
      { id: 'cast_items', label: '시청자들이 보내 준 것', expr: GOALS.map(([name], i) => `(cast_goal > ${i} ? ${Q(`${i ? ' · ' : ''}${name}`)} : "")`).join(' + ') },
    ],
    aired,
    // 하루 마감의 앞쪽 — 한 일이 정해진 뒤, 그날 기분이 바뀌기 전. 홍보 담당은 켜서 보지 않아도 이만큼 는다
    DUSK: [
      ...people.map((p) => ({ set: `${p.id}_got`, expr: `${onDuty(p)} ? ${p.id}_draw + (pair_day == ${Q(p.name)} ? ${T.together.subs} : 0) : ${p.id}_got` })),
      { set: 'cast_new', expr: `${people.map((p) => `(${onDuty(p)} ? ${p.id}_got : 0)`).join(' + ')} + cast_fun * ${C.fun} + (free_who != "" ? ${C.free.subs} : 0)` }, { set: 'subs', expr: 'min(999999, subs + cast_new)' },
      ...people.map((p) => ({ set: `${p.id}_air`, expr: `min(9999, ${p.id}_air + (${aired(p)} ? 1 : 0))` })),
      // 신문이 읽는 셈 — 켜서 본 날과 홍보한 날만. 안 본 자유 방송까지 세면 매주 같은 기사가 난다
      { set: 'cast_wk', expr: `cast_wk + (cast_in != "" or ${people.map(onDuty).join(' or ')} ? 1 : 0)` },
      { set: 'cast_mem', expr: `cast_in != "" ? cast_mem : ${people.reduceRight((rest, p) => `(${onDuty(p)} ? ${Q(`${p.name}의 홍보 방송`)} : ${rest})`, 'cast_mem')}` },
    ],
    // 하루 마감에 얹는다 — 밤을 넘기면 방송도 끝나고, 그날 후원이 장부의 '마을 · 그 밖'으로 들어온다
    night: [
      { set: 'cast_on', expr: 'false' }, { set: 'credits', expr: 'credits + cast_tip' }, { set: 'wk_etc', expr: 'wk_etc + cast_tip' },
      { set: 'cast_got', expr: 'cast_tip' }, { set: 'cast_tip', expr: '0' }, { set: 'cast_cnt', expr: '0' },
      { set: 'cast_lw', expr: 'weekday == "일" ? cast_wk : cast_lw' }, { set: 'cast_wk', expr: 'weekday == "일" ? 0 : cast_wk' },
      // 구독자는 일요일 밤마다 조금 준다. 덤이 새로 올랐으면 협동조합이 알린다
      { set: 'subs', expr: `weekday == "일" ? subs - round(subs * ${C.fade}) : subs` }, { set: 'cast_top', expr: 'max(cast_top, cast_up)' }, { set: 'cast_fun', expr: '0' }, { set: 'cast_in', expr: '""' },
      // 자유 방송 — 스스로 켠 사람은 기분이 좋다. 내일이 그날이면 지금 기분으로 한 사람을 뽑는다
      ...people.map((p) => ({ set: `${p.id}_mood`, expr: `${p.id}_in and free_who == ${Q(p.name)} ? min(100, ${p.id}_mood + ${C.free.mood}) : ${p.id}_mood` })), { set: 'free_who', expr: '""' },
      { set: 'free_roll', expr: 'rand(0, 999)' }, { set: 'free_no', expr: 'rand(1, 2)' },
      { set: 'free_who', expr: `free_dow == dow + 1 and free_n > 0 ? ${people.reduceRight((rest, p, i) => `(${willing(p)} and free_k == ${i ? people.slice(0, i).map((q) => `(${willing(q)} ? 1 : 0)`).join(' + ') : '0'} ? ${Q(p.name)} : ${rest})`, '""')} : ""` },
      { set: 'free_dow', expr: 'weekday == "토" ? rand(1, 6) : free_dow' },
    ],
    // 현황에 얹을 줄 — 없는 날은 빈다
    lines: [`{subs > 0 or promo_who != "" ? "정제소 방송: 구독자 " + subs + "명" + (cast_new > 0 ? "(어제 +" + cast_new + ")" : "") + (promo_who != "" ? " · 홍보 담당 " + promo_who + " — 낮에는 정제소를 알리는 짧은 영상을 찍고 저녁이면 휴게실에서 방송을 켠다" : "") : ""}`, '{free_who != "" ? "오늘 " + free_who + "의 자유 방송 — " + (free_show == "ASMR" ? "밤 10시에 " : "저녁 7시에 ") + free_show + " 방송. 매니저가 시킨 것이 아니라 스스로 켜기로 했다" : ""}', '{cast_got > 0 ? "지난밤 정산: 방송 후원 " + cast_got + "cr이 들어왔다" : ""}', '{cast_goal > 0 ? "휴게실에 시청자들이 보내 준 것: " + cast_items : ""}'],
    actions: [
      {
        id: 'cast_go', label: '📡 방송 보러 가기', mode: 'oneshot', instant: true, when: `${ready} and not cast_on and vy_on == "" and cast_shy == "" and (${can})`,
        inject: `[방송] {cast_at >= 22 ? "밤" : "저녁"}, {location}의 벽 단말로 정제소 생방송을 켰다 — 누가 나오고 무슨 방송인지는 [생방송 중]에 적힌 대로다. 카메라를 켜고 인사하는 장면부터 쓴다. {${byShow((s) => s.open, '')}}`,
        effects: START,
      },
      {
        // 오늘 스스로 켜겠다고 한 사람의 방송 — 누르면 고르는 칸이 그 사람 것으로 바뀐다
        id: 'cast_free', label: '📡 스스로 켠 방송 보러 가기', mode: 'oneshot', instant: true, when: 'not cast_on and vy_on == "" and free_ok',
        inject: `[방송] {cast_at >= 22 ? "밤" : "저녁"}, {location}의 벽 단말로 정제소 생방송이 켜졌다 — 오늘은 {cast_who:이/가} 제가 하고 싶어서 스스로 켠 방송이다. 무슨 방송인지는 [생방송 중]에 적힌 대로다. 매니저는 보러 온 사람이다. 카메라를 켜고 인사하는 장면부터 쓴다. {${byShow((s) => s.open, '')}}`,
        effects: [{ set: 'cast_show', expr: 'free_show' }, { set: 'cast_who', expr: 'free_who' }, { set: 'cast_with', expr: Q(SOLO) }, ...START],
      },
      { id: 'cast_end', label: '⏹ 방송 끝내기', mode: 'oneshot', instant: true, when: 'cast_on', inject: '[방송] 방송을 마치고 카메라를 껐다 — 그 뒤의 장면으로 이어 쓴다.', effects: [{ set: 'cast_on', expr: 'false' }] },
    ],
    tab: {
      id: 'cast', label: '방송', icon: '📡', panel: 'stream', sub: `{cast_on ? "방송 중 — " + cast_who : (cast_at >= 22 ? "밤 " : "저녁 ") + (cast_at - 12) + "시 · " + cast_who}{cast_co == "" ? "" : " · " + cast_co}{cast_on ? "" : " · " + cast_show}{cast_tip > 0 ? " · 오늘 밤 +" + cast_tip + "cr" : ""}{subs > 0 ? " · 구독자 " + subs + "명" : ""}`, template: TPL, top: true, badge: 'free_ok and not cast_on ? 1 : 0',
      slots: [{ var: 'cast_who', label: '누가', say: '방송을 이끈다', keep: true, showWhen: 'not cast_on' }, { var: 'cast_with', label: '누구와', say: '{cast_co == "" ? "혼자 한다" : cast_co + " 같이 나온다"}', keep: true, showWhen: 'not cast_on and joined > 1',
        choices: { ...Object.fromEntries(people.map((p) => [p.name, { when: `cast_who != ${Q(p.name)} and ${free(p)}`, lock: `{cast_who == ${Q(p.name)} ? "진행자다" : (${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다")}` }])),
          [ALL]: { when: people.map((p) => joins(p, Q(ALL))).join(' or '), lock: '같이 나올 사람이 없다' } } }, { var: 'cast_show', label: '무슨 방송', say: `{${byShow((s) => s.say, '')}}`, keep: true, showWhen: 'not cast_on',
        choices: Object.fromEntries(needs.map(([k, s]) => [k, { when: `not (${people.map((p) => shyOf(k, s, p).replace(`cast_show == ${Q(k)} and `, '')).join(' or ')})`, lock: `나오는 사람의 기분이 ${s.need}은 되어야 한다` }])) }],
      choices: Object.fromEntries(people.map((p) => [p.name, { when: free(p), lock: `{${p.id}_in ? "쉬어야 한다" : "아직 깨어나지 않았다"}` }])),
      actions: ['cast_free', 'cast_go', 'cast_end'],
      actionInfo: {
        cast_free: { ...info('🎬 {free_who} · {free_show}', '{free_who:이/가} 스스로 켜는 방송이다. {free_show == "ASMR" ? "밤 10시 숙소" : "저녁 7시 휴게실"}에서 한다. 안 가도 저 혼자 잘 마친다', '보러 가기'), showWhen: 'free_ok and not cast_on' },
        cast_go: { ...info('오늘 방송', `{vy_on != "" ? "여행 중이다. 정제소로 돌아가야 켤 수 있다. " : ""}{cast_shy != "" ? cast_shy + "의 기분이 ${NEED}은 되어야 내켜 한다. " : ""}{hour >= 5 and hour < cast_at ? (cast_at >= 22 ? "밤 " : "저녁 ") + (cast_at - 12) + "시로 넘어가 " : ""}{${byShow((s) => s.place, '휴게실')}}에서 켠다. {${tonight}"켜서 보면 반응에 따라 구독자가 하루 ${C.fun * 3}명까지 더 는다. 안 봐도 손해는 없다"}${sayHard((h) => (h.live < 1 ? '. 후원은 통신망이 절반을 떼고 들어온다' : ''))}`, '방송 보러 가기'), showWhen: 'not cast_on' },
        cast_end: { ...info('방송 중', `{${tonight}"끝내면 다음 장면부터 보통 화면으로 돌아온다"}`, '방송 끝내기'), showWhen: 'cast_on' },
      },
    },
    stream: {
      on: true, when: 'cast_on', title: '섹터 7 정제소 저녁 방송', host: '{cast_who}', with: '{cast_co}', topic: '{cast_show}', viewers: `round((14 + fame * 0.3 + subs * ${C.view}) * ${byShow((s) => s.more, 1)})`, lines: [8, 12], guide: `${GUIDE} {${who('cast_who', (p) => `${p.id}_air`, '0')} >= ${C.fans.at(-2)[0]} ? "진행자를 이름으로 부르며 반기는 단골이 섞여 있다." : ""}`,
      actions: ['cast_end'], send: { as: 'staff', name: '매니저' },
      gift: { chance: `cast_cnt >= ${A_DAY} ? 0 : ${CHANCE}`, table: GIFTS.map(([amount, weight, when]) => ({ amount, weight, ...(when ? { when } : {}) })), unit: 'cr', effects: [{ set: 'cast_tip', expr: byHard((h) => (h.live === 1 ? 'cast_tip + gift' : `cast_tip + max(1, round(gift * ${h.live}))`)) }, { set: 'cast_fund', expr: 'cast_fund + gift' }].concat({ set: 'cast_best', expr: 'max(cast_best, gift)' }, { set: 'cast_cnt', expr: 'cast_cnt + 1' }) },
      fx: {
        tiers: TIERS, smile: ['smile'],
        // 얼굴 자리 — 그림마다, 그리고 그 사람의 기본(끝엣것)
        faces: people.filter((p) => p.eyes).flatMap((p) => { const l = Object.entries(p.eyes), row = (who, [x, y]) => ({ who, x, y }); return [...l.map(([no, at]) => row(`${p.key}.${p.outfit}.smile.${no}`, at)), row(p.key, l[l.length - 1][1])]; }),
        goal: { label: '{cast_want}', have: 'cast_fund', need: 'cast_need', unit: 'cr', effects: [...people.map((p) => ({ set: `${p.id}_mood`, expr: `${p.id}_in ? min(100, ${p.id}_mood + ${GOAL_MOOD}) : ${p.id}_mood` })), { set: 'cast_fund', expr: 'max(0, cast_fund - cast_need)' }, { set: 'cast_goal', expr: `min(${GOALS.length}, cast_goal + 1)` }] },
      },
    },
    // 톡 — 스스로 켜는 날 아침, 덤이 새로 올랐을 때, 식구가 넷이 되면 한 번 권한다
    notices: [
      ...people.map((p) => ({ id: `${p.id}_air`, room: p.id, when: `free_who == ${Q(p.name)}`, key: 'elapsed', go: 'cast', text: `{free_no == 2 ? ${Q(airOf(p).say[1])} : ${Q(airOf(p).say[0])}}` })),
      // 홍보 권유는 덤이 한 번도 없을 때뿐이다. 첫 덤이 붙으면 cast_top이 0에서 바뀌어 새 톡이 온다.
      { id: 'subs_up', room: 'coop', when: `cast_top > 0 or (${ready} and joined >= ${Math.min(4, people.length)} and subs == 0 and promo_who == "")`, key: 'cast_top', go: 'cast',
        title: '{cast_top > 0 ? "방송 구독자 " + subs + "명" : "방송으로 알려 보시면 어떨까요"}',
        text: '{cast_top > 0 ? "방송을 보고 정제소 물건을 찾는 집이 늘었습니다. 이제 파시는 값에 " + cast_up + "%를 더 쳐 드립니다. 납품 웃돈은 그대로입니다." : "식구가 많이 느셨다지요. 요즘은 방송을 보고 물건을 고르는 집이 많습니다. 가끔 한 사람에게 [주간 배정]에서 홍보를 맡겨 보세요. 구독자가 늘면 파시는 값도 오릅니다."}' },
    ],
    todo: [{ when: 'free_ok and not cast_on', text: '📡 오늘 {free_who:이/가} 스스로 방송을 켠다 — {free_show}, {free_show == "ASMR" ? "밤 10시" : "저녁 7시"}', tab: 'cast', tone: 'ok' }],
    allow: [{ id: 'cast_fun', maxGain: 2, when: 'cast_on' }],
  };
}

module.exports = { buildLive, promoPlus, promoSay, PROMO, AIR_PLAIN, NIGHT_SHOW, SHOWS, GIFTS, GOALS, CAKE, A_DAY, CHANCE, TIERS, GOAL_MOOD };
