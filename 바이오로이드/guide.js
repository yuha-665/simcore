'use strict';
// 게임 방법 — 두 군데에 나간다. ① 첫 화면의 [게임 방법]: 고른 바이오로이드가 VN 무대에서 말로 알려 준다(vn.guide)  ② 태블릿 [게임 방법] 앱: 같은 내용을 짧은 글로(plain)
// 사람마다 할 말과 표정은 인물/<이름>.js의 guide에 있다 — 열쇠는 제목에서 앞 그림만 뺀 글이다. 없는 사람은 plain을 그대로 읽는다.
//   cue = 무대 지시(장소 | 시각). {…}는 지금 값으로 채워진다
const T = require('./numbers'), PEOPLE = require('./people'), { sayHard, rentSay } = require('./level');
const n = (x) => Number(x).toLocaleString('en-US');
// 난이도마다 다른 말 — RENT 한 주 이자, GROW 둘째 배양비, BONUS 첫 주문의 웃돈, WHEN 시세가 바뀌는 때, IF('이자랑 ') 이자가 없는 난이도에서 빠지는 말
const RENT = '{round(rent_full * debt / max(debt_from, 1))}cr', GROW = sayHard((h) => `${n(T.priced(T.cost.사람[0], h.grow))}cr`), BONUS = sayHard((h) => `${Math.round(T.fame.bonus[0] * h.order)}cr`), WHEN = sayHard((h) => (h.weekly ? '일요일마다' : '달마다')), IF = rentSay;

const SCENES = [
  {
    title: '👋 읽는 법', cue: '배양조 구역',
    plain: '대사창을 누르면 다음으로 넘어가고, ◀를 누르면 앞으로 돌아간다. 전체화면은 글 위의 [⛶]로 켜고 [▭ 최소화]로 끈다.',
  },
  {
    title: '🎯 목표', cue: '관리 사무실',
    plain: `정제소와 함께 떠안은 빚 {debt_from_say}cr를 갚는다. ${IF('이자는 매주 일요일에 내고, 첫 이자는 5월 6일이다. ', '이자는 없으니 서두르지 않아도 된다. ')}빚을 다 갚으면 정제소는 온전히 매니저의 것이 된다.`,
  },
  {
    title: '🌙 하루와 한 주', cue: '생산실',
    plain: '이야기를 나누며 하루를 보내고, 끝낼 때 [🌙 하루 마감]을 누른 뒤 아무 말이나 보낸다. 그날의 생산과 소비가 정산되고 이튿날 아침이 된다. 월요일부터 토요일까지 만들고, 일요일은 팔고 준비하는 날이다.',
  },
  {
    title: '🤝 같이 일하기', cue: '생산실',
    plain: `무엇을 할지 모르겠으면 [🤝 같이 일하기]를 누르고 아무 말이나 보낸다. 그날 일하는 사람 곁에서 같이 일하는 장면이 열리고, 그날 밤 그 사람의 상급 확률이 조금 오른다. 하루에 한 사람, 월요일부터 토요일까지 오후 ${T.together.until - 12}시 전에. 안 해도 손해는 없다.`,
  },
  {
    title: '⏩ 빨리 가기', cue: '생산실',
    plain: '태블릿 [주간 배정]의 [빨리 가기]를 누르면 일요일 아침까지 한 번에 넘어간다. 대화가 없는 날은 기분이 안 오른다. 급한 일이 생기면 그날 멈춘다.',
  },
  {
    title: '📊 상태창', cue: '숙소',
    plain: '글 위의 창에 오늘 · 사람 · 창고 · 공장 · 마을 · 장부가 나온다. 컨디션이 60 아래로 내려가면 불량이 나고, 기분이 좋으면 비싼 상급이 잘 나온다. 포만이 60 아래면 덜 만든다.',
  },
  {
    title: '📟 태블릿', cue: '관리 사무실',
    plain: '정제소 일은 모두 [📟 태블릿]에서 정한다. 홈 화면 왼쪽의 [오늘 할 일]을 위에서부터 하나씩 누르면 된다.',
  },
  {
    title: '📅 담당과 쉬는 날', cue: '생산실',
    plain: `[주간 배정]에서 누가 무엇을 만들지, 언제 쉴지 정한다. 일하면 하루에 컨디션이 10쯤 떨어지고 쉬면 ${T.body.rest} 오른다. 한 사람이면 이틀쯤 쉬는 것이 좋다.`,
  },
  {
    title: '🎖️ 생산품과 숙련도', cue: '정제 설비',
    plain: '우유 · 꿀 · 술 · 식수 · 연료, 다섯 가지를 만든다. 자주 만든 것은 숙련도가 F에서 S까지 올라 비싼 등급이 잘 나온다. 소질이 있는 것은 1.5배 빨리 오른다.',
  },
  {
    title: '🍳 식단과 밭', cue: '부엌',
    plain: `[식단]에서 월요일부터 토요일까지 요리를 고른다. 재료마다 잘되는 일이 있다: ${Object.entries(T.pair).map(([c, g]) => `${c} → ${g}`).join(' · ')}. 재료는 [밭·목장]에 심은 것을 토요일마다 거둔다. 요리를 안 하는 날은 사료를 먹는다.`,
  },
  {
    title: '🚚 장터', cue: '하역장',
    plain: `일요일마다 하역장에 트럭이 온다. [장터]에서 만든 것을 팔고 ${IF('이자와 ')}공과금을 낸다. 시세는 ${WHEN} 바뀌고, 납품 주문을 기한 안에 채우면 웃돈 ${BONUS}부터 받는다.`,
  },
  {
    title: '📮 첫 납품', cue: '하역장',
    plain: '첫 납품 주문은 시작할 때 고른 배합의 품목으로 온다. 4월 15일까지 모아 [장터]에서 [납품하기]를 누르면 값에 웃돈이 붙는다. 평일에도 보낼 수 있다. 그다음부터는 두 주마다 다른 품목을 주문한다.',
  },
  {
    title: '📦 통신판매', cue: '진입로',
    plain: '[상점]에서 사료 · 간식 · 용품을 시키면 이튿날 아침에 온다. 간식은 기분을, 용품은 컨디션을 올린다. 사람마다 좋아하는 물건이 있어 그것을 건네면 더 좋다.',
  },
  {
    title: '💡 공과금', cue: '보일러실',
    plain: `수도 · 전기 · 연료비가 토요일 밤에 고지서로 나온다. 밀리면 밤마다 전력이 ${T.bill.cut}씩 떨어지고, ${T.tank.cold} 아래로 내려가면 탱크가 식는다. 살림을 살 돈마저 없으면 [장터]에서 구제 대출을 받을 수 있다.`,
  },
  {
    title: '🧬 새 식구와 투자', cue: '배양조 구역',
    plain: `돈이 모이면 일요일에 투자한다. [배양조]에서 새 바이오로이드를 키우고(${GROW} · 재료 ${T.tank.need.grow[0]}개 · 두 주), [시설]을 올리고, [밀브룩]에 투자해 매주 수익과 나들이 갈 곳을 늘린다. 시설에서 가공실을 지으면 [가공실]에서 우유로 치즈를, 술로 위스키를 만들어 더 비싸게 판다.`,
  },
  {
    title: '📆 달력과 명절', cue: '휴게실',
    plain: '[달력]에 축제와 명절이 적혀 있다. 휴일은 한 해에 스무 날쯤이고 저절로 다 같이 쉰다. 한 해에 여섯 번, 큰 날 앞 일요일은 대목이다. 두세 주 전에 그날 쓸 품목으로 납품 주문이 오고, 기한까지 다 채우면 보너스가 두 배다. 오르는 시세를 노릴지 대목을 노릴지는 고르기 나름이다. 달력에서 날을 누르면 약속을 적거나 [내 생일]을 정할 수 있다.',
  },
  {
    title: '💞 인연', cue: '휴게실',
    plain: `식구마다의 사이는 낯섦 · 친숙 · 친애 · 연모 · 상애, 다섯 단계다. 다정하게 이야기하고 좋아하는 것을 건네면 마음이 찬다. 대화로는 하루에 ${T.bond.day}까지 오른다. 가득 차면 그 사람이 톡으로 부르고, 무대에서는 머리 위에 💞가 뜬다. 누르거나 잠깐 올려 두면 [인연]이 열린다. [둘이 이야기하기]를 누르면 다음 입력이 둘만의 장면이 되고, 끝나면 다음 단계로 간다. 친숙이면 낮에 찾아오고, 친애면 쉬는 날 [나들이]에서 둘이서 떠날 수 있고, 연모면 밤에 찾아온다.`,
  },
  {
    title: '💬 그 밖의 재미', cue: '휴게실',
    plain: '[메신저]로 식구와 거래처에 톡을 보내고, [방송]을 켜면 저녁에 시청자와 이야기한다. 후원은 그날 밤 들어온다. 쉬는 날에는 [나들이]로 밀브룩에 다녀온다.',
  },
  {
    title: '🗓️ 첫날에 할 일', cue: '배양조 구역',
    plain: '4월 1일은 일요일이라 생산이 없다. ① [주간 배정]에서 담당과 쉬는 날 ② [식단]에서 요리 ③ [밭·목장]에서 심을 것을 정하고 [🌙 하루 마감]을 누르면 월요일부터 일이 시작된다.',
  },
];
// 사람 파일의 guide를 장면에 끼운다 — say · face = { 사람 id: … }, calm = 이자가 없는 난이도의 말(목표의 셋째 칸)
const TOLD = PEOPLE.filter((p) => p.guide).map((p) => [p.id, p.guide({ T, RENT, GROW, BONUS, WHEN, IF })]);
const PAGES = SCENES.map((s) => {
  const key = s.title.slice(s.title.indexOf(' ') + 1), pick = (k) => Object.fromEntries(TOLD.filter(([, g]) => g[key]).map(([id, g]) => [id, g[key][k]]));
  return { ...s, face: pick(0), say: pick(1), calm: pick(2) };
});

/** @returns {{ pages: object[], tpl: (board, boards) => string }} */
function buildGuide(people) {
  const Q = JSON.stringify;
  return {
    pages: PAGES.flatMap((g) => people.flatMap((p) => {
      const page = (say, more = '') => ({ when: `start_who == ${Q(p.name)}${more}`, cue: g.cue, img: `${p.key}.${p.outfit}.${g.face[p.id] || 'smile'}`, text: say ? `<span class="vn-say">“${say}”</span>` : g.plain });
      return g.calm[p.id] ? [page(g.say[p.id], ' and rent_full > 0'), page(g.calm[p.id], ' and rent_full == 0')] : [page(g.say[p.id])];
    })),
    /** 태블릿 앱 — 읽는 법은 뺀다(무대에서만 쓰는 말) */
    tpl: (board, boards) => boards(...PAGES.slice(1).map((g) => board(g.title, `<p>${g.plain}</p>`))),
  };
}

module.exports = { buildGuide, PAGES };
