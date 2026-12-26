'use strict';
// 💬 톡방 — 방 · 사람 · 알림. schema.js가 부른다. 설계: docs/design-바이오로이드-톡방.md
// 사람을 더하면(people.js) 그 사람 방과 단체방 자리는 저절로 생긴다. 말투는 lore.js 시트의 말투 줄(Speech: 또는 성격:)에서 뽑는다. HELLO는 있으면 적고 없어도 된다.
// 알림은 시스템이 쓴다 — 조건이 참이 되거나 key가 바뀌는 순간 한 통. 숫자는 그때 값으로 굳는다. AI는 알림을 못 쓴다.
const T = require('./numbers'), LORE = require('./lore');

const HELLO = {
  a: '매니저님, 단말 연결됐습니다. 필요하신 일이 있으면 여기로도 말씀해 주세요.',
  b: '연결됐다! 이거 진짜 가는 거 맞죠?! 저 카나타예요!',
  c: '드디어 연결됐네! 매니저, 이 아쿠아한테 제일 먼저 톡해야 하는 거 알지? 자주 안 해 주면 삐질 거야. …그러니까 빨리 답장해 줘, 응?',
  d: '연결 완료! 초텐쨩, 강림! 자, 매니저, 환영 인사는? …아니 진짜로, 읽고 답 안 하는 것만은 하지 마. 그거 은근히 상처거든.',
  e: '하아? 이제야 연결된 거야? 단말이 이렇게 느려서 일이 되겠어? 볼일 있으면 바로바로 톡해. 답이 늦으면 가만 안 둬!',
  f: '후후, 드디어 주연의 전용 회선이 열렸군! 팬레터라면 언제든 환영이야. …저기, 간식 시간도 여기로 알려 주면 안 될까?',
  g: '안녕, 반디야. 떨어져 있어도 이걸로 얘기할 수 있대. 급한 일이 아니어도 괜찮으니까… 하늘이 예쁜 날엔 알려 줘. 아, 일 얘기도 물론이고!',
  h: '찾았다. 여기로 부르면 네가 대답하는 거지? 심심하면 아무 때나 톡할 테니까, 너도 심심하면 불러. 격식 같은 건 빼고.',
};
const BRAM = '브램 머서';

/** 시트에서 말투 줄 — 없으면 빈 글 */
function voiceOf(person) {
  const sheet = LORE.find((l) => l.person === person.key)?.content || '';
  const m = /^[-*\s]*(?:Speech|말투)[^:\n]{0,20}:\s*(.+)$/m.exec(sheet) || /^[-*\s]*성격:\s*(.+)$/m.exec(sheet);
  return m ? m[1].trim().slice(0, 480) : '';
}

/** @param h { people, SUN(일요일 식), NONE, orderQty(품목 식) → 식, unitOf(품목 식) → 식, buyers: { 품목: 주문처 } } */
function buildTalk({ people, SUN, NONE, orderQty, unitOf, buyers }) {
  const Q = JSON.stringify, every = T.order.every;
  const coopGoods = Object.keys(buyers).filter((g) => !buyers[g].startsWith(BRAM)), bramGoods = Object.keys(buyers).filter((g) => buyers[g].startsWith(BRAM));
  const oneOf = (v, goods) => `(${goods.map((g) => `${v} == ${Q(g)}`).join(' or ')})`;
  /** 한 주문처의 알림 셋 — 새 주문(예고 때 한 번, 시작할 때 또 안 온다) · 마지막 날 · 다 받음. key = 그 주문이 시작하는 주 */
  const orders = (id, room, goods, say) => {
    const wk = 'floor((elapsed + 6) / 7)';   // week와 같되 시작하는 일요일은 0 — week는 그날도 1이라 월요일에 같은 주문이 또 왔다 (rev 24)
    const next = oneOf('order_next', goods), now = oneOf('order_good', goods);
    return [
      { id: `${id}_order`, room, when: `${next} or (order_next == ${Q(NONE)} and ${now} and order_left > 0)`, key: `${next} ? ${wk} + 1 : ${wk} - (${every} - order_weeks)`, go: 'market',
        title: say.title, text: `{${next} ? order_next + " " + ${orderQty('order_next')} + ${unitOf('order_next')} : order_good + " " + order_left + ${unitOf('order_good')}}\n{${next} ? "내일부터 ${every}주 안에" : order_due}\n{elapsed < 7 and order_good == start_job ? ${say.first} : ""}${say.order}` },   // 첫 주문은 맡긴 배합의 품목 — 까닭을 한마디
      { id: `${id}_due`, room, when: `${SUN} and ${now} and order_left > 0 and order_weeks <= 1`, key: 'week', go: 'shop', title: say.dueTitle, text: `{order_good} {order_left}{${unitOf('order_good')}}, ${say.due}` },
      { id: `${id}_done`, room, when: `${now} and order_left == 0`, quiet: true, title: say.doneTitle, text: say.done },
    ];
  };
  return {
    label: '메신저', icon: '💬', carry: 'day',   // '톡방'으로 하지 않는다 — 도트 글꼴에서 '독방'으로 읽힌다
    firstChance: 0.04, cooldown: 20,   // 방마다 따로 굴린다 — 혼자 스물두 입력, 셋이면 아홉, 여섯이면 대여섯 입력에 한 번꼴(재 봄). 전의 0.06 · 10은 여섯이면 서너 입력에 한 번이 됐다
   
    guide: '정제소 벽마다 붙은 낡은 단말로 주고받는 톡이다. 한 통에 한두 문장, 그 사람 말투 그대로 — 이모티콘은 그 사람다울 때만. 매니저와 지금 같은 자리에 있는 사람은 먼저 톡을 보내지 않는다. 값 · 수량 · 날짜는 적힌 것만 쓰고, 거래나 약속을 새로 만들지 마라 — 사고파는 일은 톡이 아니라 장터에서 한다.',
    context: '[지금] {date}({weekday}) {tod} · 날씨 {weather} {temp}°C · 매니저는 {location}에 있다',
    people: {
      ...Object.fromEntries(people.map((p) => [p.name, {
        voice: voiceOf(p),
        now: `오늘 {${p.id}_now} · 컨디션 {${p.id}_cond} · 기분 {${p.id}_mood} · 포만 {${p.id}_sat} · 매니저와의 친밀도 {${p.id}_int} (모두 100 만점) · 오늘 식탁 {dish_today}`,
        status: `{${p.id}_now} · 컨디션 {${p.id}_cond} · 기분 {${p.id}_mood}`,
        away: { when: `${p.id}_tank`, say: '탱크에서 재조정 중' },
        onTalk: [{ set: `${p.id}_care`, expr: `clamp(${p.id}_care + ${T.heart.talk}, -5, ${T.heart.care})` }],
      }])),
      [BRAM]: {
        voice: '말이 짧고 무뚝뚝한 반말. 잡화점을 하며 픽업트럭을 모는 장사꾼이다. 술 이야기면 반색하고, 가끔 마을 소문을 한마디 흘린다.',
        now: `정제소에 넣은 술 주문 — {${oneOf('order_good', bramGoods)} and order_left > 0 ? order_left + "병 남음, " + order_due : "지금은 없다"} · 이달 술값은 {liquor_adj > 0 ? "올랐다" : (liquor_adj < 0 ? "내렸다" : "평소와 같다")}`,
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
      { id: 'bram_hello', room: 'bram', when: 'true', text: '정제소 새 매니저지. 잡화점 브램이다. 술 남으면 딴 데 넘기지 말고 나한테 먼저 보여 줘.' },
      ...orders('coop', 'coop', coopGoods, { title: '새 납품 주문', first: '"인수를 축하드립니다. " + order_good + " 소질로 배양을 맡기셨다기에 첫 주문은 " + order_good + "로 넣었습니다. "', order: '다 채우시면 웃돈 {order_bonus}cr를 드립니다.', dueTitle: '납품 마지막 날', due: '아직 남았습니다. 오늘 밤에 마감합니다.', doneTitle: '납품 확인', done: '{order_good} 주문을 모두 받았습니다. 웃돈까지 장부에 넣었습니다.' }),
      ...orders('bram', 'bram', bramGoods, { title: '술 주문', first: '"술 소질로 배양을 맡겨 뒀다며. 그래서 첫 주문은 술이다. "', order: '다 채우면 {order_bonus}cr 더 얹어 준다.', dueTitle: '오늘까지다', due: '아직 안 왔어. 문 닫기 전에 보내.', doneTitle: '잘 받았다', done: '약속한 웃돈도 넣었다. 다음에도 부탁해.' }),
      { id: 'market', room: 'coop', when: 'market_next != "—"', key: 'week', go: 'market', title: '다음 달 시세표', text: '{market_next}\n오늘 밤부터 바뀝니다. 오늘까지는 이달 값입니다.' },
      { id: 'sky', room: 'coop', when: `${SUN} and (hot_days >= 2 or cold_days >= 2)`, key: 'week', go: 'sky', title: '날씨 주의', text: '다음 주 {hot_days >= 2 ? "폭염 " + hot_days + "일" : ""}{hot_days >= 2 and cold_days >= 2 ? " · " : ""}{cold_days >= 2 ? "한파 " + cold_days + "일" : ""}\n쉬는 날을 넉넉히 잡아 두세요.{cold_days >= 2 ? " 난방을 더 때니 공과금도 더 나옵니다." : ""}' },
      { id: 'rank', room: 'coop', when: 'rank >= 1', key: 'rank', title: '새 등급 · {rank_name}', text: '이번 소식지에 정제소 이야기를 실었습니다. 이제 주문 웃돈은 {order_bonus}cr입니다.' },
      { id: 'relief', room: 'coop', when: 'relief_ok', key: 'week', go: 'shop', title: '살림이 어려우시면', text: '한 주 치 사료를 외상으로 실어 보내고 공과금도 대신 내 드립니다. 갚으실 돈은 {relief_cost}cr입니다.' },
      { id: 'bill', room: 'coop', when: `${SUN} and owed > 0`, key: 'week', go: 'shop', title: '공과금 고지서 {owed}cr', text: '{owed_say}\n밀리면 전력이 밤마다 떨어집니다.' },
      { id: 'relief_sent', room: 'coop', when: 'relief_owed > 0', quiet: true, title: '외상으로 보냈습니다', text: '갚으실 돈 {relief_owed}cr' },
      { id: 'rent', room: 'bank', when: `${SUN} and interest > 0 and not interest_paid`, key: 'week', go: 'shop', title: '이번 주 이자 {interest}cr', text: '오늘 안에 내 주십시오. 넘기면 연체로 적고 이자를 빚에 얹습니다.\n남은 빚 {debt}cr' },
      { id: 'rent_paid', room: 'bank', when: `${SUN} and interest_paid and debt > 0`, key: 'week', quiet: true, title: '납부 확인', text: '이번 주 이자를 받았습니다.\n남은 빚 {debt}cr' },
      { id: 'late', room: 'bank', when: 'late > 0', key: 'late', title: '연체 {late}회', text: '밀린 이자를 빚에 얹었습니다. 남은 빚 {debt}cr\n{late >= 2 ? "이어지면 설비를 차압할 수 있습니다." : ""}' },
      { id: 'debt_clear', room: 'bank', when: 'debt <= 0', title: '완납 증명', text: '빚을 모두 갚으셨습니다. 정제소는 이제 온전히 매니저님의 것입니다.' },
    ],
  };
}

module.exports = { buildTalk, voiceOf };
