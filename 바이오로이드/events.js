'use strict';
// 랜덤 사건 — 종류 · 나오는 때 · 고르는 사건. 숫자(효과 · 드문 정도)는 numbers.js의 events. schema.js가 부른다.
// 사건을 더하려면: numbers.js의 events에 한 줄 → 여기 표에 한 줄 → tycoon-vars.js의 PROBE(그 사건이 나올 수 있는 상태)에 한 줄.
//
// - 평균 일주일에 한 번(게이지, schema.js rules). 종류가 늘어도 횟수는 안 는다 — 나올 수 있는 것끼리 weight로 나눈다.
// - 통지 글엔 숫자를 쓰지 않는다. 숫자는 효과가, 묘사는 모델이. 고르는 단추에만 값을 적는다(유저가 보는 글).
// - 축제는 여기 없다 — 날짜가 정해진 것은 days.js.
// - 날씨에 걸린 사건은 그 날씨가 예보된 날에만 — 예보와 어긋나지 않게.
// - 고르는 사건은 사흘째 입력까지 안 고르면 맨 끝 항목으로 흘러간다. '오늘'인 것은 날이 바뀌면 그 항목이 잠긴다(ev_dow).
const T = require('./numbers'), { onlyIf } = require('./level'), { hit, upSale } = require('./feats');   // 업적의 셈
const X = T.events, HELL = onlyIf((h) => h.bad > 0);   // 나쁜 일이 더 끼는 난이도(지옥)

/** @param h { people, lead, iga, openAt(장소) → 조건식, goods: { 품목: { v, val } } } */
function buildEvents({ people, lead, iga, openAt, goods }) {
  const add = (v, n, hi) => `clamp(${v} + ${n}, 0, ${hi})`;
  /** 식구 모두 — 합류 전인 사람은 그대로 */
  const all = (what, n) => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${p.id}_in ? ${add(`${p.id}_${what}`, n, 100)} : ${p.id}_${what}` }));
  const one = (p, what, n) => ({ set: `${p.id}_${what}`, expr: add(`${p.id}_${what}`, n, 100) });
  const lose = (v, n) => ({ set: v, expr: `max(${v} - ${n}, 0)` });
  /** 돈이 오가면 정산서에도 — 줄 이름은 schema.js의 BOOK */
  const cash = (n, line = 'etc') => [{ set: 'credits', expr: `credits ${n < 0 ? '-' : '+'} ${Math.abs(n)}` }, { set: `wk_${line}`, expr: `wk_${line} + ${line === 'etc' ? `(${n})` : Math.abs(n)}` }];
  const TODAY = { set: 'ev_dow', expr: 'dow' }, sameDay = 'dow == ev_dow', TIMEOUT = 3;
  const idle = (j) => `not (order_good == "${j}" and order_left > 0)`;   // 주문 몫을 털어 가지 않게
  const ev = (id, body) => ({ id, weight: X[id].weight, ...(X[id].rest ? { cooldown: X[id].rest } : {}), ...body });

  const table = [
    // ── 정제소 ──
    ev('boiler_heat', { omen: '보일러실에서 가끔 쇳소리가 난다.',
      notify: '보일러 압력계 바늘이 빨간 칸을 넘었다 — 밤새 연료를 평소보다 많이 먹었고(이번 공과금이 더 나온다), 배관이 한동안 덜 따뜻했다.',
      effects: [{ set: 'acc_heat', expr: `acc_heat + ${X.boiler_heat.cost}` }, lose('power', X.boiler_heat.power)] }),
    ev('blackout', { omen: '형광등이 평소보다 자주 깜빡인다.',
      notify: '배전반 차단기가 내려가 있었다 — 탱크 순환 펌프가 한동안 멈춰 있었다.',
      effects: [lose('power', X.blackout.power)] }),
    // 첫 사람(start_who)은 늘 식구다. 알림 글에는 자리표시자를 못 써서 사람마다 한 줄
    ...people.map((p) => ({ ...ev('tank_alert', { when: `start_who == "${p.name}"`, omen: '배양조 모니터의 그래프가 가끔 튄다.',
      notify: `배양조 모니터에 이상 신호가 떴다 — ${iga(p.name)} 하루 종일 기운이 없었다.`,
      effects: [lose(`${p.id}_cond`, X.tank_alert.cond)] }), id: p === lead ? 'tank_alert' : `${p.id}_tank_alert` })),
    ev('mice', { when: `bean + beet + veg >= ${X.mice.from}`, omen: '밤이면 창고 벽 안쪽에서 사각거리는 소리가 난다.',
      notify: '창고에 쥐가 들었다 — 재료 자루마다 귀퉁이가 갉혀 있고, 사료 포대에도 구멍이 났다.',
      effects: [...['bean', 'beet', 'veg'].map((v) => lose(v, X.mice.food)), lose('feed', X.mice.feed)] }),
    ev('ducklings', { when: 'upg_ranch == 2',
      notify: '닭장 구석의 둥지에서 새끼 오리들이 알을 깨고 나왔다 — 노란 솜털 뭉치들이 사람 뒤를 졸졸 따라다닌다.',
      effects: all('mood', X.ducklings.mood) }),
    // ── 날씨 ──
    ev('storm', { when: 'weather == "비"', omen: '서쪽 하늘이 낮게 깔리고 바람이 눅눅하다.',
      notify: '밤새 폭우가 쏟아져 창고 지붕이 샜다 — 사료 몇 포대가 젖어 못 쓰게 됐다.',
      effects: [lose('feed', X.storm.feed)] }),
    ev('sunshine', { when: 'weather == "맑음" and (season == "봄" or season == "여름")',
      notify: '볕 좋은 날이 이어져 밭에서 거둔 것이 넉넉했다 — 사료가 늘었다.',
      effects: [{ set: 'feed', expr: `feed + ${X.sunshine.feed}` }] }),
    ev('snowed_in', { when: 'weather == "눈" and snow_seen == 2',   // 첫눈 날은 피한다
      notify: '밤새 내린 눈에 진입로가 파묻혔다 — 아침부터 다 같이 삽을 들고 길을 냈다. 이웃 농가가 트랙터를 몰고 와 거들었다.',
      effects: [...all('cond', X.snowed_in.cond), ...all('mood', X.snowed_in.mood)] }),
    ev('meteors', { when: `(${openAt('천문 관측소')}) and weather == "맑음"`,
      notify: '천문 관측소에서 오늘 밤 별똥별이 쏟아질 거라고 알려 왔다 — 정제소 마당에서도 보인다고 한다.',
      effects: all('mood', X.meteors.mood) }),
    // ── 마을 ── 그 장소가 열린 뒤에만
    ev('merchant', { when: `liquor >= 2 and ${idle('술')}`,
      notify: '밀브룩 잡화점의 브램 머서가 들러, 술을 웃돈을 얹어 전부 사 갔다.',
      effects: [...upSale('liquor_adj', `liquor_worth + liquor * ${X.merchant.over}`), { set: 'wk_sell', expr: `wk_sell + liquor_worth + liquor * ${X.merchant.over}` }, { set: 'credits', expr: `credits + liquor_worth + liquor * ${X.merchant.over}` }, { set: 'liquor', expr: '0' }, { set: 'liquor_val', expr: '0' }] }),
    ev('market_day', { when: `(${openAt('농산물 시장')}) and honey >= ${X.market_day.from} and ${idle('꿀')}`,
      notify: '농산물 시장에 큰 장이 섰다 — 정제소 꿀이 좌판에 오르자마자 웃돈까지 붙어 전부 팔렸다.',
      effects: [...upSale('honey_adj', `honey_worth + honey * ${X.market_day.over}`), { set: 'wk_sell', expr: `wk_sell + honey_worth + honey * ${X.market_day.over}` }, { set: 'credits', expr: `credits + honey_worth + honey * ${X.market_day.over}` }, { set: 'honey', expr: '0' }, { set: 'honey_val', expr: '0' }] }),
    ev('coop_news', { notify: '섹터 7 협동조합 소식지가 우편함에 꽂혀 있었다 — 밀브룩과 이웃 농가의 소식이 실렸다.', effects: [] }),
    ev('train_guest', { when: `(${openAt('철도역')}) and feed >= heads + 1`,
      notify: '막차를 놓친 여행객이 정제소 문을 두드렸다 — 하룻밤 재워 주면 숙박비를 치르겠다고 한다.',
      effects: [TODAY], timeout: TIMEOUT, choices: [
        { label: `🛏️ 재워 준다 (숙박비 ${X.train_guest.pay}cr · 모두 컨디션 −${X.train_guest.cond})`, when: sameDay, effects: [...cash(X.train_guest.pay), lose('feed', 1), ...all('cond', -X.train_guest.cond)],
          inject: '[손님] 여행객을 하룻밤 재워 주기로 했다 — 방을 내주고 밥상을 하나 더 차린다.' },
        { label: `🚪 마을 여관을 알려 준다 (모두 푹 쉬어 컨디션 +${X.train_guest.calm})`, effects: all('cond', X.train_guest.calm),
          inject: '[손님] 여행객에게 마을 여관 가는 길을 알려 주고 보냈다 — 정제소는 조용한 밤을 보낸다.' },
      ] }),
    ev('researcher', { when: `(${openAt('연구센터')}) and weekday != "일"`,
      notify: '연구센터에서 연구원이 찾아왔다 — 체내 생산 설비를 하루 동안 재고 기록하게 해 주면 사례금을 내겠다고 한다.',
      effects: [TODAY], timeout: TIMEOUT, choices: [
        { label: `🔬 협조한다 (사례금 ${X.researcher.pay}cr · 모두 컨디션 −${X.researcher.cond} · 기분 −${X.researcher.mood})`, when: sameDay, effects: [...cash(X.researcher.pay), ...all('cond', -X.researcher.cond), ...all('mood', -X.researcher.mood)],
          inject: '[연구원] 하루 동안의 측정에 협조하기로 했다 — 온종일 기계를 달고 지낸다.' },
        { label: `✋ 정중히 거절한다 (모두 기분 +${X.researcher.trust})`, effects: all('mood', X.researcher.trust),
          inject: '[연구원] 측정 제안을 거절했다 — 연구원은 명함만 남기고 돌아갔다. 식구들은 내심 마음을 놓은 눈치다.' },
      ] }),
    // ── 사람 ── 누구에게나. 그 사람만의 사건은 시트가 온 뒤 lead의 들꽃처럼 따로 더한다
    ev('azki_gift', { when: `${lead.id}_in and (${lead.id}_bond > 0 or ${lead.id}_int >= 30)`,
      notify: `${iga(lead.name)} 밭 가장자리에서 꺾어 온 들꽃을 관리 사무실 책상에 놓아 두었다.`,
      effects: [one(lead, 'int', X.azki_gift.int)] }),
    ...people.flatMap((p) => [
      { ...ev('nightmare', { when: `${p.id}_in and ${p.id}_mood < ${X.nightmare.under}`,
        notify: `${iga(p.name)} 악몽에 잠을 설쳤다 — 눈가가 붉고, 매니저가 곁에 있는지 자꾸 돌아본다.`,
        effects: [one(p, 'cond', -X.nightmare.cond), one(p, 'int', X.nightmare.int)] }), id: `${p.id}_nightmare` },
      { ...ev('catalog', { when: `${p.id}_in and (${p.id}_bond > 0 or ${p.id}_int >= ${X.catalog.from}) and credits >= ${X.catalog.cost}`,
        notify: `${iga(p.name)} 통신판매 카탈로그의 한쪽을 몰래 접어 두었다 — 갖고 싶은 물건이 있는 모양이다.`,
        effects: [], timeout: TIMEOUT, choices: [
          { label: `🎁 사 준다 (${X.catalog.cost}cr · ${p.name} 기분 +${X.catalog.mood})`, when: `credits >= ${X.catalog.cost}`, effects: [...cash(-X.catalog.cost, 'gift'), one(p, 'mood', X.catalog.mood)],
            inject: `[카탈로그] ${iga(p.name)} 접어 둔 물건을 주문해 선물했다. 무엇인지는 ${p.name}에게 어울리는 소박한 것으로 정한다.` },
          { label: '📖 모른 척 다음으로 미룬다', effects: [],
            inject: `[카탈로그] 접힌 쪽을 보았지만 이번에는 넘어갔다 — ${p.name}에게 따로 말하지는 않았다.` },
        ] }), id: `${p.id}_catalog` },
    ]),
    // ── 👹 지옥에만 ── 고를 것 없이 당한다. 상하는 것은 창고에서 제일 값나가는 품목 하나
    ...Object.entries(goods).map(([j, g]) => { const worth = Object.values(goods).map((x) => `${x.v}_worth`), X0 = X.hell_spoil; return { ...ev('hell_spoil', { when: `(${HELL}) and ${g.v}_worth >= ${X0.from} and ${g.v}_worth == max(${worth.join(', ')})`, omen: '창고 안쪽 벽에 물기가 번져 있다.',
      notify: `창고 한쪽에 습기가 차 쌓아 둔 ${iga(j)} 상했다 — 못 쓰게 된 것을 골라 내다 버렸다. 셋에 하나꼴이다.`,
      effects: [{ set: g.val, expr: `${g.val} - round(${g.val} * ${X0.part})` }, { set: g.v, expr: `${g.v} - round(${g.v} * ${X0.part})` }, hit('spoil')] }), id: `hell_spoil_${g.v}` }; }),
    ev('hell_pipe', { when: HELL, omen: '벽 속에서 물 새는 소리가 난다.',
      notify: '벽 속 배관이 터져 바닥이 물바다가 됐다 — 급히 수리 기사를 불렀고, 값은 이번 공과금에 얹혀 나온다.',
      effects: [{ set: 'acc_water', expr: `acc_water + ${X.hell_pipe.cost} + ${X.hell_pipe.each} * joined` }, hit('pipe')] }),
    ev('hell_flu', { when: HELL, omen: '아침부터 여기저기서 재채기 소리가 난다.',
      notify: '몸살이 돌아 정제소 식구가 다 같이 앓았다 — 열은 내렸지만 다들 기운이 없다.', effects: [...all('cond', -X.hell_flu.cond), hit('flu')] }),
    ev('hell_rumor', { when: HELL, omen: '마을 사람들이 정제소 이야기를 하다 말을 멈춘다.',
      notify: '밀브룩에 정제소를 헐뜯는 소문이 돌았다 — 식구들도 전해 듣고 풀이 죽었다.', effects: [...all('mood', -X.hell_rumor.mood), hit('rumor')] }),
  ];
  // 첫눈은 굴리지 않는다 — 그해 처음 눈이 오는 날 늘 온다. snow_seen: 0 아직 · 1 오늘이 첫눈 · 2 그 뒤 (4월에 0으로)
  const events = [
    { id: 'first_snow', when: 'weather == "눈" and snow_seen == 0', notify: '올겨울 첫눈이 내린다 — 정제소 굴뚝과 밀밭이 하얗게 덮였다.',
      effects: [{ set: 'snow_seen', expr: '1' }, ...all('mood', X.first_snow.mood)] },
  ];
  const NIGHT = [
    { set: 'fest', expr: 'false' },
    { set: 'snow_seen', expr: 'month >= 4 and month <= 10 ? 0 : (snow_seen == 1 ? 2 : snow_seen)' },
  ];
  // 명절 · 축제 · 생일에는 안 온다 — 그날은 그날의 일로 채운다(days.js)
  for (const e of table) e.when = e.when ? `(${e.when}) and day_id == ""` : 'day_id == ""';
  return { table, events, NIGHT };
}

module.exports = { buildEvents };
