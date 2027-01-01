'use strict';
// 💬 톡방 — 방 · 사람 · 알림. schema.js가 부른다. 설계: docs/design-바이오로이드-톡방.md
// 사람을 더하면(인물/) 그 사람 방과 단체방 자리는 저절로 생긴다. 말투는 짧은 톡용 설명(voice)이 없으면 시트의 말투 줄에서 뽑는다. 첫인사(hello)는 있으면 적고 없어도 된다.
// 알림은 시스템이 쓴다 — 조건이 참이 되거나 key가 바뀌는 순간 한 통. 숫자는 그때 값으로 굳는다. AI는 알림을 못 쓴다.
const T = require('./numbers'), LORE = require('./lore'), PEOPLE = require('./people'), { onlyIf } = require('./level');

const HELLO = Object.fromEntries(PEOPLE.filter((p) => p.hello).map((p) => [p.id, p.hello]));
const BRAM = '브램 머서';

/** 톡용 말투가 있으면 긴 시트의 문장이 중간에서 잘리지 않게 그쪽을 쓴다. */
function voiceOf(person) {
  if (person.voice?.trim()) return person.voice.trim();
  const sheet = LORE.find((l) => l.person === person.key)?.content || '';
  const m = /^[-*\s]*(?:Speech|말투)[^:\n]{0,20}:\s*(.+)$/m.exec(sheet) || /^[-*\s]*성격:\s*(.+)$/m.exec(sheet);
  return m ? m[1].trim().slice(0, 480) : '';
}

/** @param h { people, SUN(일요일 식), NONE, orderQty(품목 식) → 식, unitOf(품목 식) → 식, buyers: { 품목: 주문처 }, more: 달력의 알림(days.js) } */
function buildTalk({ people, SUN, NONE, orderQty, unitOf, buyers, more = [] }) {
  const Q = JSON.stringify;
  const coopGoods = Object.keys(buyers).filter((g) => !buyers[g].startsWith(BRAM)), bramGoods = Object.keys(buyers).filter((g) => buyers[g].startsWith(BRAM));
  const oneOf = (v, goods) => `(${goods.map((g) => `${v} == ${Q(g)}`).join(' or ')})`;
  /** 한 주문처의 알림 셋 — 새 주문(예고 때 한 번, 시작할 때 또 안 온다) · 마지막 날 · 다 받음. key = 그 주문이 시작하는 주 */
  const orders = (id, room, goods, say) => {
    const wk = 'floor((elapsed + 6) / 7)';   // week와 같되 시작하는 일요일은 0 — week는 그날도 1이라 월요일에 같은 주문이 또 왔다 (rev 24)
    const next = oneOf('order_next', goods), now = oneOf('order_good', goods);
    return [
      { id: `${id}_order`, room, when: `${next} or (order_next == ${Q(NONE)} and ${now} and order_left > 0)`, key: `${next} ? ${wk} + 1 : ${wk} - (order_span - order_weeks)`, go: 'market',
        title: say.title, text: `{${next} ? order_next + " " + ${orderQty('order_next')} + ${unitOf('order_next')} : order_good + " " + order_left + ${unitOf('order_good')}}\n{${next} ? "내일부터 " + order_next_w + "주 안에" : order_due}\n{elapsed < 7 and order_good == start_job ? ${say.first} : ""}${say.order}` },   // 첫 주문은 맡긴 배합의 품목 — 까닭을 한마디
      { id: `${id}_due`, room, when: `${SUN} and ${now} and order_left > 0 and order_weeks <= 1`, key: 'week', go: 'shop', title: say.dueTitle, text: `{order_good} {order_left}{${unitOf('order_good')}}, ${say.due}` },
      { id: `${id}_done`, room, when: `${now} and order_left == 0`, quiet: true, title: say.doneTitle, text: say.done },
    ];
  };
  // 20인판 알림 160개 안에서 발신처별 한 줄을 쓴다. 첫 인사는 예전 키 1 그대로, 의뢰는 번호마다 제안·완료 한 통씩.
  const first = 'side_no == 0', offer = 'side_stage == "제안"', done = 'side_stage == "완료"';
  const posted = `side_no > 0 and ((${offer} and elapsed <= side_due) or ${done})`, byBram = `side_buyer == ${Q(BRAM)}`;
  const sideKey = `side_no * 2 + (${done} ? 1 : 0)`;
  const item = 'side_good + " " + side_qty + side_unit';
  const intro = '정제소 새 매니저지. 이번에도 안 올 줄 알았는데. 잡화점 브램이다. 술 남으면 딴 데 넘기지 말고 나한테 먼저 보여 줘.';
  const bramPost = {
    id: 'bram_hello', room: 'bram', go: 'orders', when: `${first} or (${byBram} and ${posted})`, key: `${first} ? 1 : ${sideKey}`,
    title: `{${first} ? "" : (${offer} ? "납품 의뢰" : "의뢰한 물건 잘 받았다")}`,
    text: `{${first} ? ${Q(intro)} : (${offer} ? side_title + " — " + side_deadline + " " + ${item} + " 부탁할 수 있겠나? 되면 의뢰를 받아 줘." : ${item} + " 다 왔다. 총 " + side_paid + "cr 보냈어. 덕분에 한시름 놨다.")}`,
  };
  const coopPost = {
    id: 'coop_side', room: 'coop', go: 'orders', when: `side_buyer != "" and side_buyer != ${Q(BRAM)} and ${posted}`, key: sideKey,
    title: `{${offer} ? "납품 의뢰" : "의뢰 완료"} · {side_buyer}`,
    text: `{${offer} ? side_title + " — " + side_deadline + " " + ${item} + " 부탁드립니다. 의뢰를 확인하고 수락하거나 거절해 주세요." : ${item} + " 모두 받았습니다. 총 " + side_paid + "cr 지급했습니다. 제때 보내 주셔서 감사합니다."}`,
  };
  return {
    label: '메신저', icon: '💬', carry: 'day',   // '톡방'으로 하지 않는다 — 도트 글꼴에서 '독방'으로 읽힌다
    firstChance: 0.04, cooldown: 20, firstGap: T.bond.gap,   // 방마다 따로 굴린다 — 혼자 스물두 입력, 셋이면 아홉, 여섯이면 대여섯 입력에 한 번꼴(재 봄). 전의 0.06 · 10은 여섯이면 서너 입력에 한 번이 됐다
   
    guide: '정제소 벽마다 붙은 낡은 단말로 주고받는 톡이다. 한 통에 한두 문장, 그 사람 말투 그대로 — 이모티콘은 그 사람다울 때만. 매니저와 지금 같은 자리에 있는 사람은 먼저 톡을 보내지 않는다. 값 · 수량 · 날짜는 적힌 것만 쓰고, 거래나 약속을 새로 만들지 마라. 의뢰 제안은 아직 수락 전이다. 수락·거절과 납품은 장터에서 처리한 결과만 따른다.',
    context: '[지금] {date}({weekday}) {tod} · 날씨 {sky_name} {temp}°C · 매니저는 {location}에 있다',
    people: {
      ...Object.fromEntries(people.map((p) => [p.name, {
        voice: voiceOf(p),
        now: `오늘 {${p.id}_now} · 컨디션 {${p.id}_cond} · 기분 {${p.id}_mood} · 포만 {${p.id}_sat} (모두 100 만점) · 오늘 식탁 {dish_today}`,
        status: `{${p.id}_now} · 컨디션 {${p.id}_cond} · 기분 {${p.id}_mood}`,
        away: { when: `${p.id}_tank`, say: '탱크에서 재조정 중' },
        onTalk: [{ set: `${p.id}_care`, expr: `clamp(${p.id}_care + ${T.heart.talk}, -5, ${T.heart.care})` }],
      }])),
      [BRAM]: {
        voice: '말이 짧고 무뚝뚝한 반말. 잡화점을 하며 픽업트럭을 모는 장사꾼이다. 술 이야기면 반색하고, 가끔 마을 소문을 한마디 흘린다.',
        now: `정제소에 넣은 정기 술 주문 — {${oneOf('order_good', bramGoods)} and order_left > 0 ? order_left + "병 남음, " + order_due : "지금은 없다"}{${byBram} and side_no > 0 ? " · 별도 의뢰 " + side_stage + " — " + side_title + " · " + ${item} + (${offer} ? ", " + side_deadline : (side_stage == "수락" ? " 중 " + side_left + side_unit + " 남음, " + side_deadline : "")) : ""} · {price_when} 술값은 {liquor_adj > 0 ? "올랐다" : (liquor_adj < 0 ? "내렸다" : "평소와 같다")} · 정제소의 전 주인(매니저의 먼 친척) 이야기 — {story_told ? "오랜 친구였다고 매니저에게 다 털어놓은 뒤다. 물으면 짧게 답한다" : "물으면 다음에 하자며 얼버무린다"}`,
      },
    },
    rooms: [
      ...(people.length > 1 ? [{ id: 'home', label: '정제소 식구', icon: '🏭', members: people.map((p) => ({ name: p.name, when: `${p.id}_in` })) }] : []),
      ...people.map((p) => ({ id: p.id, icon: '🧬', members: [p.name], when: `${p.id}_in` })),
      { id: 'bram', icon: '🛻', sub: '마을 외곽 잡화점', members: [BRAM] },
      { id: 'coop', label: '섹터 7 협동조합', icon: '🌾', sub: '주문 · 시세 · 공과금 알림', notice: true },
      { id: 'bank', label: '중앙신용청', icon: '🏦', sub: '이자와 빚 알림', notice: true },
    ],
    notices: [
      ...people.filter((p) => HELLO[p.id]).map((p) => ({ id: `${p.id}_hello`, room: p.id, when: 'true', text: HELLO[p.id] })),
      bramPost, coopPost,
      ...orders('coop', 'coop', coopGoods, { title: '{feast_name != "" ? "대목 주문" : "새 납품 주문"}', first: '"인수를 축하드립니다. " + order_good + " 소질로 배양을 맡기셨다기에 첫 주문은 " + order_good + "로 넣었습니다. "', order: '{feast_name != "" ? feast_name + "에 쓸 몫이라 웃돈이 두 배입니다. 시세가 내려도 평소 값은 쳐 드립니다. " : ""}다 채우시면 웃돈 {order_ask}cr를 드립니다.', dueTitle: '납품 마지막 날', due: '아직 남았습니다. 오늘 밤에 마감합니다.', doneTitle: '납품 확인', done: '{order_good} 주문을 모두 받았습니다. 웃돈까지 장부에 넣었습니다.' }),
      ...orders('bram', 'bram', bramGoods, { title: '{feast_name != "" ? "대목 술 주문" : "술 주문"}', first: '"술 소질로 배양을 맡겨 뒀다며. 그래서 첫 주문은 술이다. "', order: '{feast_name != "" ? feast_name + "에 풀 술이다. 웃돈은 두 배, 술값이 내려도 평소 값은 쳐 준다. " : ""}다 채우면 {order_ask}cr 더 얹어 준다.', dueTitle: '오늘까지다', due: '아직 안 왔어. 문 닫기 전에 보내.', doneTitle: '잘 받았다', done: '약속한 웃돈도 넣었다. 다음에도 부탁해.' }),
      ...more,
      // 월간 예고와 주간 시세는 난이도에 따라 한쪽만 온다. 협동조합의 같은 주 알림으로 센다.
      { id: 'market', room: 'coop', when: `market_next != "—" or (${SUN} and elapsed > 0 and (${onlyIf((h) => h.weekly)}))`, key: 'week', go: 'market',
        title: '{market_next != "—" ? "다음 달 시세표" : "이번 주 시세표"}',
        text: '{market_next != "—" ? market_next : market}\n{market_next != "—" ? "오늘 밤부터 바뀝니다. 오늘까지는 이달 값입니다." : "밤사이 값이 뒤집혔습니다. 다음 일요일 아침까지 이 값입니다."}' },
      { id: 'sky', room: 'coop', when: `${SUN} and (hot_days >= 2 or cold_days >= 2)`, key: 'week', go: 'sky', title: '날씨 주의', text: '다음 주 {hot_days >= 2 ? "폭염 " + hot_days + "일" : ""}{hot_days >= 2 and cold_days >= 2 ? " · " : ""}{cold_days >= 2 ? "한파 " + cold_days + "일" : ""}\n쉬는 날을 넉넉히 잡아 두세요.{cold_days >= 2 ? " 난방을 더 때니 공과금도 더 나옵니다." : ""}' },
      { id: 'rank', room: 'coop', when: 'rank >= 1', key: 'rank', title: '새 등급 · {rank_name}', text: '이번 소식지에 정제소 이야기를 실었습니다. 이제 주문 웃돈은 {order_base}cr입니다.{fame_off > 0 ? " 다른 지역의 지점과 축제 간판 자리도 " + fame_off + "% 싸게 잡아 드립니다." : ""}' },
      { id: 'relief', room: 'coop', when: 'relief_ok', key: 'week', go: 'shop', title: '살림이 어려우시면', text: '한 주 치 사료를 외상으로 실어 보내고 공과금도 대신 내 드립니다. 갚으실 돈은 {relief_cost}cr입니다.' },
      { id: 'bill', room: 'coop', when: `${SUN} and owed > 0`, key: 'week', go: 'shop', title: '공과금 고지서 {owed}cr', text: '{owed_say}\n밀리면 전력이 밤마다 떨어집니다.' },
      { id: 'relief_sent', room: 'coop', when: 'relief_owed > 0', quiet: true, title: '외상으로 보냈습니다', text: '갚으실 돈 {relief_owed}cr' },
      { id: 'rent', room: 'bank', when: `${SUN} and rent_due > 0`, key: 'week', go: 'shop', title: '이번 주 이자 {rent_due}cr', text: '{arrear > 0 ? "밀린 이자 " + arrear + "cr까지 합친 돈입니다. 오늘 밤을 넘기면 수수료를 얹어 " + seize_next + "cr을 소지금에서 바로 거둡니다." : "오늘 안에 내 주십시오. 넘기면 연체로 적고 독촉장을 보냅니다."}\n남은 빚 {debt_say}cr' },
      { id: 'rent_up', room: 'bank', when: `joined >= 2 and debt > 0 and (${onlyIf((h) => Array.isArray(h.interest))})`, title: '이자 조정 안내', text: '식구가 늘어 정제소 규모를 다시 심사했습니다. 이제 이자는 매주 {rent_full}cr부터 셉니다.' },
      { id: 'rent_paid', room: 'bank', when: `${SUN} and interest_paid and rent_full > 0 and debt > 0`, key: 'week', quiet: true, title: '납부 확인', text: '이번 주 이자를 받았습니다.\n남은 빚 {debt_say}cr' },
      { id: 'debt_clear', room: 'bank', when: 'debt <= 0', title: '완납 증명', text: '빚을 모두 갚으셨습니다. 정제소는 이제 온전히 매니저님의 것입니다.' },
    ],
  };
}

module.exports = { buildTalk, voiceOf };
