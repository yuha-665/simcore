'use strict';
// 🫂 식구 사이의 사건 — 질투 · 등급 내기 · 다툼과 화해 · 요리 대결 · 서운함 · 악몽 · 카탈로그 · 작은 선물. schema.js가 부른다. 설계: docs/design-바이오로이드-인연.md §3 ③, 숫자는 numbers.js의 folk
//
// - 공장 · 마을 사건(events.js)과 **따로 찬다**(사건 줄기 folk) — 사람 사건을 늘려도 저쪽이 안 준다. 줄기가 달라도 folk.gap일은 띄운다. ⏩로 건너뛴 날에는 안 온다.
// - 사람마다 한 벌씩 적지 않는다. 터질 때 효과로 "누구"를 뽑아(draw) 글 변수에 넣고, 글과 단추는 {ev_a:이/가}로 부른다. 식구가 몇이든 표는 여덟 줄이다.
//   고르는 사건은 ev_a · ev_b를 같이 쓴다(갈림길은 하나만 걸린다). 고를 것이 없는 사건은 one_who — 갈림길이 걸려 있는 동안에도 올 수 있어서 따로 둔다.
// - 사람마다의 모습은 인물/<이름>.js의 kin. 안 적은 사람은 아래 plain을 쓴다.
// - 밤사이 정해진 일(내기 결과 · 화해 · 못 지킨 약속)은 kin_news 한 줄로 이튿날 첫 글에만 실린다. 사건으로 만들지 않는다 — ⏩가 거기서 멈춘다.
//   약속만은 깨지기 **전에** ⏩를 세운다(NEED, rev 68) — 마지막 날 아침에 서고, 그날은 다녀오거나 손으로 하루를 닫을 때까지 안 걸린다. 모르고 건너뛰어 깨지는 일이 없게(유저 2027-01-02).
// - 가볍게. 무섭거나 어둡게 가지 않는다(유저 2026-12-27).
const T = require('./numbers'), { gone } = require('./voyage'), F = T.folk;
const Q = JSON.stringify, EVEN = '비김', KIND = 'folk', wa = (s) => s + ((s.charCodeAt(s.length - 1) - 0xac00) % 28 > 0 ? '과' : '와');
const CAUSES = ['욕실을 너무 오래 쓴 일로', '하나 남은 푸딩이 사라진 일로', '빨래가 섞인 일로', '밤늦게 튼 음악 때문에', '빌려 가서 안 돌려준 빗 때문에', '탱크를 닦을 차례를 두고'];
const WISH = [
  ['🎁 갖고 싶어 하던 것을 사 준다', '갖고 싶은 물건이 있다고 한다'],
  ['🍬 좋아하는 간식을 한 아름 안긴다', '좋아하는 간식을 질릴 때까지 먹어 보고 싶다고 한다'],
  ['🫂 오늘 하루 곁에 있어 준다', '오늘 하루 매니저를 독차지하고 싶다고 한다'],
];

/** @param h { people, iga, int, Q1, larder: { 재료: 변수 } } */
function buildFolk({ people, iga, int, Q1, larder }) {
  const plain = (p) => ({ envy: `${iga(p.name)} 묻는 말에 한 박자씩 늦게 답한다.`, tiff: `${iga(p.name)} 상대 쪽을 보지 않는다.`, alone: `${iga(p.name)} 혼자 창가에 앉아 있다.`, cook: `${iga(p.name)} 소매를 걷고 말없이 칼을 든다.`, gift: `${iga(p.name)} 관리 사무실 책상에 들꽃 한 송이를 놓아 두었다.`,
    talk: ['오늘은 {other} 이야기 하고 싶지 않아.', '같이 가기로 한 날, 아직 기다리고 있어.'], ...(p.kin || {}) });
  const by = (x, rows, other) => rows.reduceRight((rest, [name, e]) => `(${x} == ${Q(name)} ? ${e} : ${rest})`, String(other)), who = (x, f, other = '""') => by(x, people.map((p) => [p.name, f(p)]), other);
  const line = (x, k) => `{${who(x, (p) => Q(plain(p)[k]))}}`, pick = (list, x) => list.slice(0, -1).reduceRight((rest, v, i) => `(${x} == ${i + 1} ? ${Q(v)} : ${rest})`, Q(list.at(-1)));
  const text = (id, label) => ({ id, label, type: 'text', init: '', ...Q1 }), bool = (id, label) => ({ id, label, type: 'bool', init: false, ...Q1 });

  const well = (p) => `${p.id}_in and ${p.id}_down == 0 and not ${p.id}_tank`, close = (p) => `(${p.id}_bond > 0 or ${p.id}_int >= ${F.from})`, count = (can, pool = people) => pool.map((p) => `(${can(p)} ? 1 : 0)`).join(' + ');
  /** 조건에 맞는 사람이나 물건 가운데 하나를 뽑아 into에 — 아무도 없으면 빈 글 */
  const draw = (into, can, pool = people) => [
    { set: 'kin_roll', expr: `rand(1, max(1, ${count(can, pool)}))` }, { set: into, expr: '""' },
    ...pool.flatMap((p) => [{ set: 'kin_roll', expr: `kin_roll - (${can(p)} ? 1 : 0)` }, { set: into, expr: `${into} == "" and kin_roll == 0 and ${can(p)} ? ${Q(p.name)} : ${into}` }]),
  ];
  const two = (can) => [...draw('ev_a', can), ...draw('ev_b', (p) => `(${can(p)} and ev_a != ${Q(p.name)})`)];
  const is = (p, xs) => [].concat(xs).map((x) => `${x} == ${Q(p.name)}`).join(' or ');
  /** 이름이 든 변수의 그 사람(들)에게 — n은 숫자나 식 */
  const give = (xs, what, n, only = '') => people.map((p) => ({ set: `${p.id}_${what}`, expr: `${only ? `(${only}) and ` : ''}(${is(p, xs)}) ? clamp(${p.id}_${what} + ${typeof n === 'number' ? `(${n})` : n}, 0, 100) : ${p.id}_${what}` }));
  const pay = (n) => [{ set: 'credits', expr: `credits - ${n}` }, { set: 'wk_gift', expr: `wk_gift + ${n}` }], set = (id, expr) => ({ set: id, expr: String(expr) }), up = (id) => set(id, `${id} + 1`);
  const tone = (t) => set('kin_tone', Q(t));   // 그 사건을 전하는 답에만 가는 결 — 통지는 단추 위에도 보이는 글이라 거기 안 적는다
  const home = `day_id == "" and not cast_on and not away and date_day == "" and night_on == "" and bond_ask == "" and (visit_kind != 1 or visit_who == "")`;   // 명절 · 축제 · 방송 · 데이트 · 찾아오는 날과 안 겹치게
  const ev = (id, body) => ({ id, stream: KIND, weight: F[id].weight, cooldown: F[id].rest, ...body, when: `(${body.when}) and ${home}` }), ASK = { timeout: 3 };

  const vars = [
    ...['ev_a', 'ev_b'].map((id, i) => text(id, `사건의 사람 ${i + 1}`)), text('one_who', '오늘 일의 사람'), int('ev_no', '사건의 갈래', 1, 1, 6, Q1), int('kin_roll', '사람 뽑기', 0, -99, 100, Q1), { ...text('kin_news', '밤사이 식구 소식'), maxLength: 300 }, text('kin_tone', '사건의 결'),
    text('fav_who', '요즘 따로 만난 사람'), text('fav_at', '따로 만난 곳'), int('fav_day', '따로 만난 날', 0, 0, 99999, Q1),
    text('pledge', '나들이를 약속한 사람'), int('pledge_left', '약속이 남은 날', 0, 0, 99, Q1), int('pledge_no', '약속한 횟수', 0, 0, 9999, Q1), bool('pledge_day', '약속을 지킨 나들이'), int('pledges', '지킨 약속', 0, 0, 9999, Q1),
    bool('duel_on', '등급 내기 중'), ...['duel_a', 'duel_b'].map((id, i) => text(id, `내기하는 사람 ${i + 1}`)), ...['duel_as', 'duel_bs'].map((id, i) => int(id, `내기 점수 합 ${i + 1}`, 0, 0, 9999, Q1)), ...['duel_ad', 'duel_bd'].map((id, i) => int(id, `내기한 날 ${i + 1}`, 0, 0, 9, Q1)), text('duel_won', '내기에서 이긴 사람'), text('duel_ask', '부탁하는 사람'), int('duels', '끝까지 본 내기', 0, 0, 9999, Q1),
    ...['feud_a', 'feud_b'].map((id, i) => text(id, `다툰 사람 ${i + 1}`)), int('feud_left', '서먹한 밤', 0, 0, 9, Q1), int('feud_no', '다툰 횟수', 0, 0, 9999, Q1), int('peaces', '화해한 횟수', 0, 0, 9999, Q1), int('cookoffs', '심판한 요리 대결', 0, 0, 9999, Q1),
  ];
  const personVars = (p) => [int(`${p.id}_lone`, `${p.name} 이야기 못 한 날`, 0, 0, 99, Q1)];

  const works = (p) => `(${well(p)} and ${p.id}_work != "농장" and ${p.id}_work != "홍보")`, J = F.jealous, L = F.duel, U = F.feud, C = F.cookoff, N = F.lonely;
  const envious = (p) => `(${well(p)} and ${p.id}_bond >= ${J.from} and fav_who != ${Q(p.name)})`, pantry = (p) => larder[p.likes], cooks = (p) => `(${well(p)} and ${pantry(p)} >= ${2 * C.food})`, missing = (p) => `(${well(p)} and ${close(p)} and ${p.id}_lone >= ${N.days})`, blue = (p) => `(${p.id}_in and ${p.id}_mood < ${F.nightmare.under})`, wants = (p) => `(${p.id}_in and ${close(p)})`, fond = (p) => `(${well(p)} and ${close(p)})`;
  const table = [
    ev('jealous', { ...ASK, when: `fav_who != "" and elapsed - fav_day <= ${J.within} and pledge == "" and ${count(envious)} >= 1`,
      effects: [...draw('ev_a', envious), set('ev_b', 'fav_who'), ...give('ev_a', 'mood', -J.hurt), tone('가벼운 샘으로 그린다. 다툼이나 집착으로 키우지 않는다.')],
      notify: `{fav_at != "" ? "매니저와 " + fav_at + "에 다녀온 " + ev_b : "간밤에 매니저의 방에 다녀간 " + ev_b}의 표정이 온종일 밝다. ${line('ev_a', 'envy')}`,
      choices: [
        { label: `🤙 {ev_a:과/와} 둘이서 나들이를 약속한다 (두 주 안에 · {ev_a} 기분 +${J.vow.mood})`, effects: [set('pledge', 'ev_a'), set('pledge_left', J.vow.days), up('pledge_no'), ...give('ev_a', 'mood', J.vow.mood)],
          inject: '[약속] 매니저가 방금 이 자리에서 {ev_a}에게 둘만의 나들이를 약속했다 — 그 말을 들은 다음부터 쓴다. 언제 어디로 갈지는 아직 안 정했다.' },
        { label: `🫂 오늘은 {ev_a} 곁에 있는다 ({ev_a} 친밀도 +${J.stay.int} · 기분 +${J.stay.mood} / {ev_b} 기분 −${J.stay.other})`, effects: [...give('ev_a', 'int', J.stay.int), ...give('ev_a', 'mood', J.stay.mood), ...give('ev_b', 'mood', -J.stay.other)],
          inject: '[곁에] 매니저가 오늘 하루는 {ev_a} 곁에서 보내기로 했다 — {ev_b:은/는} 알면서도 모르는 척해 준다.' },
        { label: `😶 못 본 척한다 ({ev_a} 기분 −${J.cold})`, effects: give('ev_a', 'mood', -J.cold), inject: '[못 본 척] 매니저는 {ev_a}의 기색을 보고도 말하지 않았다.' },
      ] }),
    ev('duel', { ...ASK, when: `not duel_on and duel_won == "" and dow >= 1 and dow <= 3 and ${count(works)} >= 2`,
      effects: two(works), notify: '{ev_a:과/와} {ev_b:이/가} 누구 손이 더 좋은지를 두고 내기를 걸었다 — 이번 주 토요일까지 만든 것의 등급으로 겨루고, 이긴 쪽은 매니저에게 부탁 하나를 한다. 심판을 봐 달라고 한다.',
      choices: [
        { label: `⚖️ 심판을 맡는다 (둘이 토요일까지 겨룬다 — 일한 날 기분 +${L.mood} · 컨디션 −${L.cond})`, effects: [set('duel_on', 'true'), set('duel_a', 'ev_a'), set('duel_b', 'ev_b'), ...['duel_as', 'duel_bs', 'duel_ad', 'duel_bd'].map((id) => set(id, 0))],
          inject: '[내기] 매니저가 심판을 맡았다 — {ev_a:과/와} {ev_b:은/는} 서로를 의식하며 일을 시작한다.' },
        { label: `🙅 무리하지 말라고 말린다 (둘 다 컨디션 +${L.calm})`, effects: give(['ev_a', 'ev_b'], 'cond', L.calm), inject: '[내기] 매니저가 말렸다 — 내기는 없던 일이 됐다.' },
      ] }),
    ev('feud', { ...ASK, when: `feud_left == 0 and not duel_on and ${count((p) => `(${well(p)})`)} >= 2`,
      effects: [...two((p) => `(${well(p)})`), set('ev_no', `rand(1, ${CAUSES.length})`), up('feud_no'), ...give(['ev_a', 'ev_b'], 'mood', -U.hurt), tone('가벼운 토라짐으로 그린다. 크게 키우지 않는다.')],
      notify: `{ev_a:과/와} {ev_b:이/가} {${pick(CAUSES, 'ev_no')}} 말다툼을 했다. ${line('ev_a', 'tiff')} ${line('ev_b', 'tiff')}`,
      choices: [
        { label: `🕊️ 둘을 앉혀 놓고 이야기를 듣는다 (둘 다 기분 +${U.listen.mood} · 친밀도 +${U.listen.int})`, effects: [...give(['ev_a', 'ev_b'], 'mood', U.listen.mood), ...give(['ev_a', 'ev_b'], 'int', U.listen.int), up('peaces')],
          inject: '[화해] 매니저가 {ev_a:과/와} {ev_b:을/를} 나란히 앉혀 놓고 한 사람씩 이야기를 듣기로 했다 — 이야기가 끝나면 둘은 풀린다.' },
        { label: `🍮 푸딩 하나와 숟가락 두 개를 건넨다 (${U.pudding.cost}cr · 둘 다 기분 +${U.pudding.mood})`, when: `credits >= ${U.pudding.cost}`, effects: [...pay(U.pudding.cost), ...give(['ev_a', 'ev_b'], 'mood', U.pudding.mood), up('peaces')],
          inject: '[화해] 매니저가 {ev_a:과/와} {ev_b}에게 푸딩 하나와 숟가락 두 개를 건넸다 — 나눠 먹다 보면 풀린다.' },
        { label: `🤐 둘이 풀게 둔다 (며칠 서먹하다가, 풀리면 둘 다 기분 +${U.leave.after})`, effects: [set('feud_a', 'ev_a'), set('feud_b', 'ev_b'), set('feud_left', `rand(${U.leave.nights.join(', ')})`)], inject: '[다툼] 매니저는 끼어들지 않기로 했다 — 둘이 알아서 풀 시간을 준다.' },
      ] }),
    ev('cookoff', { ...ASK, when: `upg_kitchen >= 1 and ${count(cooks)} >= 2`,
      effects: [...two(cooks), ...people.map((p) => set(pantry(p), `max(0, ${pantry(p)} - (${is(p, ['ev_a', 'ev_b'])} ? ${C.food} : 0))`)), ...people.flatMap((p) => [set(`${p.id}_sat`, `${p.id}_in ? min(100, ${p.id}_sat + ${C.sat}) : ${p.id}_sat`), set(`${p.id}_mood`, `${p.id}_in ? min(100, ${p.id}_mood + ${C.mood}) : ${p.id}_mood`)]), up('cookoffs')],
      notify: `{ev_a:과/와} {ev_b:이/가} 부엌을 놓고 맞붙었다 — {ev_a:은/는} {${who('ev_a', (p) => Q(p.likes))}} 요리, {ev_b:은/는} {${who('ev_a', (p) => Q(p.likes))} == ${who('ev_b', (p) => Q(p.likes))} ? "똑같이 " : ""}{${who('ev_b', (p) => Q(p.likes))}} 요리다. ${line('ev_a', 'cook')} ${line('ev_b', 'cook')} 식구들이 두 접시를 가운데 놓고 매니저의 한 입을 기다린다.`,
      choices: [
        ...[['ev_a', 'ev_b'], ['ev_b', 'ev_a']].map(([a, b]) => ({ label: `🍽️ {${a}}의 접시를 고른다 ({${a}} 친밀도 +${C.win.int} · 기분 +${C.win.mood} / {${b}} 기분 −${C.lose})`, effects: [...give(a, 'int', C.win.int), ...give(a, 'mood', C.win.mood), ...give(b, 'mood', -C.lose)], inject: `[요리 대결] 매니저가 두 접시를 맛보고 {${a}}의 접시를 골랐다 — 그 말을 한 다음부터 쓴다.` })),
        { label: `🤝 비겼다고 한다 (둘 다 기분 +${C.even})`, effects: give(['ev_a', 'ev_b'], 'mood', C.even), inject: '[요리 대결] 매니저가 두 접시를 맛보고 비겼다고 했다 — 그 말을 한 다음부터 쓴다. 봐준 말인 것을 둘 다 눈치챈다.' },
      ] }),
    ev('lonely', { ...ASK, when: `${count(missing)} >= 1`, effects: draw('ev_a', missing), notify: `${line('ev_a', 'alone')} 매니저와 따로 이야기한 지 한참 됐다.`,
      choices: [
        { label: `🚪 지금 찾아간다 ({ev_a} 기분 +${N.visit.mood} · 친밀도 +${N.visit.int})`, effects: [...give('ev_a', 'mood', N.visit.mood), ...give('ev_a', 'int', N.visit.int), ...people.map((p) => set(`${p.id}_lone`, `ev_a == ${Q(p.name)} ? 0 : ${p.id}_lone`))], inject: '[찾아감] 매니저가 하던 일을 놓고 {ev_a:을/를} 찾아갔다 — 그 자리에서 장면을 시작한다.' },
        { label: `📱 톡으로 안부를 묻는다 ({ev_a} 기분 +${N.text})`, effects: [...give('ev_a', 'mood', N.text), ...people.map((p) => set(`${p.id}_lone`, `ev_a == ${Q(p.name)} ? ${N.again} : ${p.id}_lone`))], inject: '[안부] 매니저가 {ev_a}에게 짧은 톡을 보냈다 — 답은 금방 왔다.' },
        { label: `📋 나중으로 미룬다 ({ev_a} 기분 −${N.pass})`, effects: [...give('ev_a', 'mood', -N.pass), ...people.map((p) => set(`${p.id}_lone`, `ev_a == ${Q(p.name)} ? ${N.again} : ${p.id}_lone`))], inject: '[나중에] 매니저는 바빠서 {ev_a}에게 가 보지 못했다.' },
      ] }),
    ev('catalog', { ...ASK, when: `credits >= ${F.catalog.cost} and ${count(wants)} >= 1`, effects: draw('ev_a', wants), notify: '{ev_a:이/가} 통신판매 카탈로그의 한쪽을 몰래 접어 두었다 — 갖고 싶은 물건이 있는 모양이다.',
      choices: [
        { label: `🎁 사 준다 (${F.catalog.cost}cr · {ev_a} 기분 +${F.catalog.mood})`, when: `credits >= ${F.catalog.cost}`, effects: [...pay(F.catalog.cost), ...give('ev_a', 'mood', F.catalog.mood)], inject: '[카탈로그] {ev_a:이/가} 접어 둔 물건을 주문해 선물했다. 무엇인지는 {ev_a}에게 어울리는 소박한 것으로 정한다.' },
        { label: '📖 모른 척 다음으로 미룬다', effects: [], inject: '[카탈로그] 접힌 쪽을 보았지만 이번에는 넘어갔다 — {ev_a}에게 따로 말하지는 않았다.' },
      ] }),
    ev('nightmare', { when: `${count(blue)} >= 1`, effects: [...draw('one_who', blue), ...give('one_who', 'cond', -F.nightmare.cond), ...give('one_who', 'int', F.nightmare.int)], notify: '{one_who:이/가} 악몽에 잠을 설쳤다 — 눈가가 붉고, 매니저가 곁에 있는지 자꾸 돌아본다.' }),
    ev('gift', { when: `${count(fond)} >= 1`, effects: [...draw('one_who', fond), ...give('one_who', 'int', F.gift.int)], notify: line('one_who', 'gift') }),
  ];

  // 내기에서 이긴 사람의 부탁 — 토요일 밤에 승부가 나고 일요일 아침 첫 답 뒤에 온다
  const cost = pick(L.cost, 'ev_no');
  const events = [{
    id: 'duel_wish', ...ASK, when: `duel_won != "" and duel_won != ${Q(EVEN)}`, effects: [set('duel_ask', 'duel_won'), set('duel_won', '""'), set('ev_no', `rand(1, ${WISH.length})`)],
    notify: `{duel_ask:이/가} 내기에서 이긴 값으로 부탁 하나를 들고 왔다 — {${pick(WISH.map((w) => w[1]), 'ev_no')}}.`,
    choices: [
      { label: `{${pick(WISH.map((w) => w[0]), 'ev_no')}} ({${cost} > 0 ? ${cost} + "cr · " : ""}{duel_ask} 친밀도 +${L.win.int} · 기분 +${L.win.mood})`, when: `credits >= ${cost}`, effects: [...pay(cost), ...give('duel_ask', 'int', L.win.int), ...give('duel_ask', 'mood', L.win.mood)], inject: `[부탁] 매니저가 {duel_ask}의 부탁을 들어주기로 했다 — {${pick(WISH.map((w) => w[1]), 'ev_no')}}.` },
      { label: `😅 다음에 들어주겠다고 달랜다 ({duel_ask} 기분 −${L.later})`, effects: give('duel_ask', 'mood', -L.later), inject: '[부탁] 매니저가 {duel_ask:을/를} 달래며 부탁은 다음으로 미뤘다.' },
    ],
  }];

  // 둘이서 나갈 때(date.js의 데이트 · voyage.js의 여행) — 약속한 사람이면 지킨 것이다. 누구와 갔는지도 적어 둔다(질투가 읽는다). alone이 거짓이면 둘만의 일이 아니다(여럿이 간 여행)
  const met = (name, at, alone = 'true') => [['fav_who', name], ['fav_at', at], ['fav_day', 'elapsed']].map(([id, x]) => set(id, alone === 'true' ? x : `${alone} ? ${x} : ${id}`));
  const out = (who, at, alone = 'true') => [set('pledge_day', `pledge != "" and pledge == ${who}`), ...give(who, 'int', J.vow.int, 'pledge_day'), ...give(who, 'mood', J.vow.keep, 'pledge_day'), set('pledges', 'pledges + (pledge_day ? 1 : 0)'), set('pledge', 'pledge_day ? "" : pledge'), set('pledge_left', 'pledge == "" ? 0 : pledge_left'), ...met(who, at, alone)];
  const onNight = met('visit_who', '""');

  // 하루 마감 — 돌봄이 지워지기 전에. 내기 점수와 이야기 못 한 날
  // 점수는 일한 날의 평균이다 — 쉬는 날 수가 달라도 공평하게. 백 점 만점이라 그대로 읽힌다
  const point = (p) => Object.entries(L.point).reduceRight((rest, [g, n]) => `(${p.id}_res == ${Q(g)} ? ${n} : ${rest})`, '0'), made = (p) => `(${p.id}_res != "—" ? 1 : 0)`;
  const say = (k) => `duel_${k} + " " + (duel_${k}d > 0 ? duel_${k}n + "점" : "아직")`;
  const derived = [...[['a', 1], ['b', 2]].map(([k, n]) => ({ id: `duel_${k}n`, label: `내기 점수 ${n}`, expr: `duel_${k}d > 0 ? round(duel_${k}s / duel_${k}d) : 0`, format: '{v}점' })), { id: 'duel_say', label: '내기 점수판', expr: `duel_on ? ${say('a')} + " · " + ${say('b')} : ""` }];
  const DUSK = [
    ...people.map((p) => set(`${p.id}_lone`, `${p.id}_in and ${p.id}_care == 0 and date_day != ${Q(p.name)} and night_on != ${Q(p.name)} and not ${gone(p)} ? min(99, ${p.id}_lone + 1) : 0`)),
    ...['a', 'b'].flatMap((k) => [set(`duel_${k}s`, `duel_on ? duel_${k}s + ${who(`duel_${k}`, point, 0)} : duel_${k}s`), set(`duel_${k}d`, `duel_on ? duel_${k}d + ${who(`duel_${k}`, made, 0)} : duel_${k}d`)]),
    ...people.flatMap((p) => { const on = `duel_on and (${is(p, ['duel_a', 'duel_b'])}) and ${p.id}_res != "—"`; return [set(`${p.id}_mood`, `${on} ? min(100, ${p.id}_mood + ${L.mood}) : ${p.id}_mood`), set(`${p.id}_cond`, `${on} ? max(1, ${p.id}_cond - ${L.cond}) : ${p.id}_cond`)]; }),
  ];
  const SAT = 'weekday == "토"', news = (cond, say) => set('kin_news', `${cond} ? kin_news + ${say} : kin_news`), over = `duel_on and ${SAT}`, broke = 'pledge != "" and pledge_left == 0', tie = [`duel_won == ${Q(EVEN)}`, 'duel_an == duel_bn'];
  const NIGHT = [
    set('kin_news', '""'), set('duel_won', '""'), set('pledge_day', 'false'),
    // 토요일 밤 — 승부
    set('duel_won', `${over} ? (${tie[1]} ? ${Q(EVEN)} : (duel_an > duel_bn ? duel_a : duel_b)) : duel_won`), set('duels', `duels + (${over} ? 1 : 0)`), ...give(['duel_a', 'duel_b'], 'mood', L.even, `${over} and ${tie[0]}`),
    news(over, `"등급 내기가 끝났다(만든 것의 등급을 겨뤘다) — " + duel_a + " " + duel_an + "점, " + duel_b + " " + duel_bn + "점. " + (${tie[0]} ? "승부가 안 났다. " : "이긴 사람은 " + duel_won + ". ")`), set('duel_on', `duel_on and not (${SAT})`),
    // 서먹한 둘 — 밤마다 조금씩 상하다가, 마지막 밤에 풀린다
    ...give(['feud_a', 'feud_b'], 'mood', `(feud_left == 1 ? ${U.leave.after} : 0 - ${U.leave.night})`, 'feud_left > 0'), news('feud_left == 1', '"다퉜던 " + feud_a + " · " + feud_b + " — 밤사이 둘이서 풀었다. "'), set('peaces', 'peaces + (feud_left == 1 ? 1 : 0)'), set('feud_left', 'max(0, feud_left - 1)'),
    // 약속 — 날이 다 가면 깨진다
    set('pledge_left', 'max(0, pledge_left - 1)'), ...give('pledge', 'mood', -J.vow.broke.mood, broke), ...give('pledge', 'int', -J.vow.broke.int, broke), news(broke, '"매니저가 나들이 약속을 못 지켰다 — 기다리던 사람은 " + pledge + ". "'), set('pledge', `${broke} ? "" : pledge`),
  ];

  // 약속의 마지막 날 — 오늘 밤에 깨진다(위 NIGHT가 먼저 하루를 줄이고 본다). ⏩는 이 아침에 서고 이날은 안 걸린다. 글은 schema.js의 stopLabel이 「… (빨리 가기 풀림)」 앞에 붙인다
  const LAST = 'pledge != "" and pledge_left <= 1', NEED = [[LAST, { expr: who('pledge', (p) => Q(`${wa(p.name)} 약속한 나들이가 오늘까지다`), Q('약속한 나들이가 오늘까지다')) }]];

  const directives = [
    { id: 'kin_news', when: 'kin_news != ""', text: '[밤사이 식구 소식] {kin_news}이 아침의 이야기에 자연스럽게 드러난다.' },
    { id: 'kin_tone', when: 'kin_tone != ""', text: '[이번 일의 결] {kin_tone}' },
    { id: 'duel_on', when: 'duel_on', text: '[등급 내기] {duel_a:과/와} {duel_b:이/가} 토요일까지 만든 것의 등급으로 겨루는 중이다(백 점 만점의 평균). 지금까지 {duel_say}. 심판은 매니저다. 서로를 의식할 뿐 사이가 나빠진 것은 아니다. 승부는 시스템이 낸다.' },
    { id: 'feud_on', when: 'feud_left > 0', text: `[서먹한 둘] {feud_a:과/와} {feud_b:이/가} 다툰 뒤로 말을 안 섞는다. ${line('feud_a', 'tiff')} ${line('feud_b', 'tiff')} 가벼운 토라짐이니 크게 키우지 않는다. 언제 풀리는지는 시스템이 정한다.` },
    { id: 'pledge_on', when: `pledge != "" and pledge_left < ${J.vow.days} and date_on == ""`, text: '[약속] 매니저가 {pledge}에게 둘만의 나들이를 약속해 두었다. {pledge:은/는} 기다리는 중이다 — 답마다 꺼내지는 않는다.' },
    { id: 'pledge_kept', when: 'pledge_day and (date_new or vy_new)', text: '[지킨 약속] 이 나들이는 매니저가 약속했던 것이다. {(vy_new ? vy_with : date_on):은/는} 그것을 알고 있다.' },
  ];
  const todo = [
    { when: `pledge != "" and date_day == "" and not (${LAST})`, text: '🤙 {pledge:과/와} 약속한 나들이 — {pledge_left}일 남았다', tab: 'trip', tone: 'ok' },
    { when: `date_day == "" and ${LAST}`, text: '🤙 {pledge:과/와} 약속한 나들이 — 오늘까지다', tab: 'trip', tone: 'warn' },
    { when: 'duel_on', text: '⚖️ 등급 내기 — {duel_say}, 토요일까지', tab: 'crew', tone: 'ok' },
    { when: 'feud_left > 0', text: '🌧️ {feud_a:과/와} {feud_b:이/가} 서먹하다 — 며칠 두면 풀린다', tab: 'bonds', tone: 'warn' },
  ];
  // 톡 — 다툰 날 두 사람에게서, 약속한 날이 다가올 때 그 사람에게서
  const notices = people.flatMap((p) => { const other = `(feud_a == ${Q(p.name)} ? feud_b : feud_a)`, fill = (t) => t.replace(/\{other(\s*:[^{}]*)?\}/g, (_, j) => `{${other}${j || ''}}`), [a, b] = plain(p).talk; return [
    { id: `${p.id}_sulk`, room: p.id, when: `feud_left > 0 and (${is(p, ['feud_a', 'feud_b'])})`, key: 'feud_no', text: fill(a) },
    { id: `${p.id}_vow`, room: p.id, when: `pledge == ${Q(p.name)} and pledge_left > 0 and pledge_left <= ${J.vow.nag}`, key: 'pledge_no', go: 'trip', text: b },
  ]; });
  const paper = {
    id: 'duel', look: 'receipt', after: ['sleep'], when: 'was_duel_on and not duel_on', title: '등급 내기', sub: '{was_month}월 {was_dom}일 마감', bars: [['a', 'b', 'duel_an <= duel_bn'], ['b', 'a', 'duel_an > duel_bn']].flatMap(([x, y, when]) => [x, y].map((k) => ({ label: `{duel_${k}}`, have: `duel_${k}n`, show: `{duel_${k}n}점`, when }))),   // 아래 막대가 붉다 — 이긴 사람을 아래에
    total: { label: `{${tie[0]} ? "결과" : "이긴 사람"}`, value: '{duel_won}' }, stamp: [{ when: tie[0], text: '무승부', tone: 'blue' }, { text: '결판' }], note: '심판 — 매니저',
  };
  return { draw, give, well, stream: { id: KIND, label: '식구 사이의 일', ...F.stream, jitter: 0.5, ff: false }, gap: F.gap, vars, personVars, derived, table, events, out, onNight, DUSK, NIGHT, onTurn: [set('kin_news', '""'), set('kin_tone', '""')], directives, todo, notices, paper, plain, NEED, pledgeLast: LAST };
}

module.exports = { buildFolk, CAUSES, WISH, EVEN, KIND };
