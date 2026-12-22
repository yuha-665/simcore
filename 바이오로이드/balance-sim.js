'use strict';
// 세 층 타이쿤 수치 모의실험 — 설계 docs/design-바이오로이드-세층-타이쿤.md §9.
// 봇을 만들기 전에 숫자표(T)를 맞추는 도구다. 봇 생성기와 이어져 있지 않다.
// 실행: node 바이오로이드/balance-sim.js   (기준을 하나라도 못 넘으면 종료 코드 1)

// ═══ 숫자표 — 여기만 고친다 ═══
const T = {
  start: { credits: 600, debt: 30000, condition: 70, mood: 60 },
  interest: 0.0065,                       // 주 이자(보통 난이도)
  // 품목 — q 기준량, price [상, 보통, 하], tired 하루 컨디션, dish 요리 보너스[부엌 0~1, 2~3], refine 정제실 Lv0~3, swing 월 시세 폭, order 주문 수량, store 창고 Lv0~3
  goods: {
    우유: { q: 12, price: [11, 8, 5], tired: 10, dish: [2, 3], refine: [0, 1, 2, 3], swing: 2, order: 45, store: [80, 110, 150, 200] },
    꿀: { q: 6, price: [21, 16, 11], tired: 10, dish: [1, 2], refine: [0, 1, 1, 2], swing: 4, order: 22, store: [40, 55, 75, 100] },
    술: { q: 4, price: [32, 24, 16], tired: 12, dish: [1, 1], refine: [0, 0, 1, 1], swing: 6, order: 15, store: [26, 36, 50, 66] },
  },
  defect: [[60, 0], [40, 0.10], [20, 0.35], [0, 0.70]],
  grade: [[80, 0.60, 0.35], [60, 0.40, 0.50], [40, 0.20, 0.55], [0, 0.05, 0.45]],   // 기분 하한, 상급, 보통
  body: { rest: 20, sunday: 10, faintDays: 3, faintRest: 15 },
  heart: { work: -4, rest: 6, care: 3, defect: -5, faint: -15 },
  // 기분은 밤마다 보통으로 조금 돌아간다 — 없으면 작은 보너스 하나로도 끝내 100이나 바닥에 붙는다
  calm: [[80, -3], [65, -2], [40, 0], [0, 2]],
  living: { feed: 8, water: 3, fuel: [15, 10, 5] },   // 한 사람 하루 사료 · 식수, 공장 하루 연료(보일러 Lv0~2, 값 cr)
  food: { field: 6, farmUp: 5 },             // 매주 재료 — 매니저가 돌보는 작은 밭, 밭 개량 한 단계마다
  // 목장 Lv1 닭 · Lv2 오리 · Lv3 칠면조 — 매주 고기(달걀), 고기 요리는 우유 보너스 + 모두 기분, 새 먹이(주, cr)
  ranch: { meat: [0, 3, 6, 9], mood: [0, 2, 3, 4], feed: [0, 5, 10, 15] },
  farm: { body: 5, heart: 1, food: 3, meat: 1, feed: 32 },   // 밭일 담당 하루 — 볕 쬐는 가벼운 일이라 컨디션이 오른다. 재료, 사료(값, cr)
  bed: [0, 1, 2, 3],
  cost: {
    사람: [1800, 2800, 4000],
    숙소: [400, 800, 1400], 부엌: [300, 700, 1200], 정제실: [500, 1000, 1700], 창고: [250, 550, 1000], 밭: [300, 600, 1000], 목장: [300, 600, 1000], 보일러: [400, 800],
    자연: [250, 400, 600, 850, 1150], 휴양: [300, 450, 650, 900, 1200],
    생활: [300, 450, 650, 900, 1200], 산업교통: [350, 550, 800, 1100, 1450],
  },
  town: { 자연: [0, 10, 25, 45, 70, 100], 휴양: [0, 15, 35, 60, 90, 125], 생활: [0, 20, 45, 75, 110, 150], 산업교통: [0, 25, 55, 95, 140, 190] },
  outing: 1,                                 // 쉬는 날 기분 + (자연 + 휴양 레벨) × 이 값
  order: { every: 2, bonus: 150 },
  grow: 2,                                   // 배양 주문에서 합류까지 몇 주 (그동안 생활비는 이미 한 사람 몫)
};
const GOODS = Object.keys(T.goods), ZONES = Object.keys(T.town);
const REST = { 0: [], 1: [3], 2: [2, 5], 3: [1, 3, 5] };

function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cl = (x) => Math.max(0, Math.min(100, x));
const at = (table, v) => table.find((r) => v >= r[0]);

/**
 * 한 판. opt: weeks, care, rest(0~3 | 'adapt'), pick('flex' | 품목), buy('none' | 'cheap' | 'people' | 'town'), people(시작 인원), farmer(이 인원부터 제일 지친 한 명을 밭에), town(모두 Lv5로 시작), lv(시작 시설)
 */
function play(seed, opt) {
  const R = rng(seed);
  const o = { weeks: 40, care: true, rest: 'adapt', pick: 'flex', buy: 'people', people: 1, farmer: 99, ...opt };
  const mk = () => ({ c: T.start.condition, m: T.start.mood, down: 0 });
  const ps = Array.from({ length: o.people }, mk);
  const lv = Object.fromEntries(Object.keys(T.cost).map((k) => [k, 0]));
  lv.사람 = o.people - 1;
  Object.assign(lv, o.lv || {});
  let cash = T.start.credits, debt = T.start.debt, late = 0, sold = 0, townSum = 0, faints = 0, wasted = 0, orders = 0, orderDone = 0;
  let swing = {}, order = null, growing = [], earn = 0;
  const log = [];
  for (let w = 0; w < o.weeks; w++) {
    growing = growing.filter((due) => (due <= w ? (ps.push(mk()), false) : true));
    if (w % 4 === 0) {   // 달이 바뀌면 하나 오르고 하나 내린다
      const up = Math.floor(R() * 3), dn = (up + 1 + Math.floor(R() * 2)) % 3;
      swing = Object.fromEntries(GOODS.map((g, i) => [g, i === up ? T.goods[g].swing : i === dn ? -T.goods[g].swing : 0]));
    }
    if (w % T.order.every === 0) { const g = GOODS[Math.floor(R() * 3)]; order = { g, left: T.goods[g].order }; orders++; }
    // 일요일 배정 — 이번 달 비싼 품목부터 나눠 맡고, 주문 품목은 한 명이 꼭 맡는다
    const value = (g) => (T.goods[g].q + T.goods[g].dish[0]) * (T.goods[g].price[1] + swing[g]);
    let jobs;
    if (o.pick === 'flex') {
      const by = [...GOODS].sort((a, b) => value(b) - value(a));
      if (order && order.left > 0 && value(order.g) * 4 + T.order.bonus / T.order.every > value(by[0]) * 4) by.sort((a, b) => (b === order.g) - (a === order.g));
      jobs = ps.map((_, i) => by[i % 3]);
    } else jobs = ps.map(() => o.pick);
    const far = ps.length >= o.farmer ? ps.reduce((a, p, i) => (p.c < ps[a].c ? i : a), 0) : -1;
    if (far >= 0) { const g = jobs[far]; jobs[far] = '밭일'; if (ps.length > 1 && far < ps.length - 1 && ps.length <= 3) jobs[ps.length - 1] = g; }
    let grown = 0;
    const rests = ps.map((p) => (o.rest === 'adapt' ? (p.c + lv.숙소 * 7 >= 80 ? 1 : p.c >= 45 ? 2 : 3) : o.rest));
    // 식단 — 재료는 한 사람당 하나. 그날 일하는 사람 몫이 큰 품목의 요리를 고른다
    let food = T.food.field + T.food.farmUp * lv.밭, meat = T.ranch.meat[lv.목장];
    const stock = Object.fromEntries(GOODS.map((g) => [g, { n: 0, v: 0 }]));
    for (let d = 0; d < 7; d++) {
      const works = ps.map((p, i) => d < 6 && p.down <= 0 && (jobs[i] === '밭일' || !REST[rests[i]].includes(d)));
      let dishes = [], meal = 0;
      // 고기 요리 — 재료가 모자라거나 기분이 처진 날에 낸다 (하루 한 요리)
      if (d < 6 && meat >= ps.length && (food < ps.length || ps.reduce((a, p) => a + p.m, 0) / ps.length < 80)) { meat -= ps.length; dishes = ['우유']; meal = T.ranch.mood[lv.목장]; }
      else if (d < 6 && food >= ps.length) {
        const gain = (g) => ps.reduce((a, _, i) => a + (works[i] && jobs[i] === g ? T.goods[g].dish[lv.부엌 >= 2 ? 1 : 0] * T.goods[g].price[1] : 0), 0);
        const best = [...GOODS].sort((a, b) => gain(b) - gain(a));
        if (gain(best[0]) > 0) { dishes = best.slice(0, lv.부엌 >= 3 ? 2 : 1); food -= ps.length; }
      }
      ps.forEach((p, i) => {
        if (o.care) p.m = cl(p.m + T.heart.care);
        if (dishes.length && lv.부엌 >= 1) p.m = cl(p.m + 1);
        p.m = cl(p.m + meal + at(T.calm, p.m)[1]);
        p.c = cl(p.c + T.bed[lv.숙소]);
        if (d === 6) { p.c = cl(p.c + T.body.sunday); return; }
        if (p.down > 0) { p.down--; p.c = cl(p.c + T.body.faintRest); return; }
        if (!works[i]) { p.c = cl(p.c + T.body.rest); p.m = cl(p.m + T.heart.rest + T.outing * (lv.자연 + lv.휴양)); return; }
        if (jobs[i] === '밭일') { food += T.farm.food; if (lv.목장) meat += T.farm.meat; grown += T.farm.feed; p.c = cl(p.c + T.farm.body); p.m = cl(p.m + T.farm.heart); return; }
        const g = T.goods[jobs[i]], s = stock[jobs[i]];
        if (R() < at(T.defect, p.c)[1]) p.m = cl(p.m + T.heart.defect);
        else {
          const [, hi, mid] = at(T.grade, p.m), x = R(), k = x < hi ? 0 : x < hi + mid ? 1 : 2;
          const n = g.q + (dishes.includes(jobs[i]) ? g.dish[lv.부엌 >= 2 ? 1 : 0] : 0) + g.refine[lv.정제실];
          const fit = Math.max(0, Math.min(n, g.store[lv.창고] - s.n));
          s.n += fit; s.v += fit * (g.price[k] + swing[jobs[i]]); wasted += n - fit;
        }
        p.c = cl(p.c - g.tired); p.m = cl(p.m + T.heart.work);
        if (p.c <= 0) { p.down = T.body.faintDays; p.m = cl(p.m + T.heart.faint); faints++; }
      });
    }
    // 일요일 정산 — 판매 · 주문 · 마을 → 이자 → 생활비 → 투자
    let inc = GOODS.reduce((a, g) => a + stock[g].v, 0);
    if (order && order.left > 0) { order.left -= stock[order.g].n; if (order.left <= 0) { inc += T.order.bonus; orderDone++; } }
    const town = ZONES.reduce((a, z) => a + T.town[z][o.town ? 5 : lv[z]], 0);
    const heads = ps.length + growing.length;
    const live = 7 * (heads * (T.living.feed + T.living.water) + T.living.fuel[lv.보일러]) + T.ranch.feed[lv.목장] - Math.min(grown, 7 * heads * T.living.feed);   // 밭 사료는 먹는 만큼만 값을 한다
    const due = Math.round(debt * T.interest);
    sold += inc; townSum += town; cash += inc + town;
    if (cash >= due) cash -= due; else { late++; debt += due; }
    cash = Math.max(0, cash - live);
    const next = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length).map((k) => [k, T.cost[k][lv[k]]]);
    const keep = live + due, bought = [];
    const net = inc + town - due - live;
    const cheapest = next.length ? Math.min(...next.map((x) => x[1])) : 0;
    if (o.buy !== 'none') {
      for (;;) {
        let c = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length).map((k) => [k, T.cost[k][lv[k]]]).sort((a, b) => a[1] - b[1]);
        if (o.buy === 'town') c = c.filter((x) => ZONES.includes(x[0]));
        // 사람 먼저 — 다음 사람 값이 네 주 벌이 안이면 모은다
        if (o.buy === 'people') { const p = c.find((x) => x[0] === '사람'); if (p && p[1] <= Math.max(T.cost.사람[0], 5 * net)) c = [p]; }
        const pick = c.find((x) => cash - x[1] >= keep * 0.5);
        if (!pick) break;
        cash -= pick[1]; lv[pick[0]]++; bought.push(pick[0]);
        if (pick[0] === '사람') growing.push(w + 1 + T.grow);
      }
      if (!next.length && debt > 0 && cash > keep) { const x = Math.min(debt, cash - keep); debt -= x; cash -= x; }
    }
    earn += net;
    log.push({ w: w + 1, inc, town, net, cheapest, bought, n: ps.length, debt, cash });
  }
  return { earn, cash, debt, late, sold, townSum, faints, wasted, orders, orderDone, log, lv, c: ps[0].c, m: ps[0].m };
}

const N = 600;
const avg = (opt, f) => { let a = 0; for (let i = 0; i < N; i++) a += f(play(i * 7919 + 13, opt)); return a / N; };
const med = (opt, f) => { const a = []; for (let i = 0; i < N; i++) a.push(f(play(i * 7919 + 13, opt))); a.sort((x, y) => x - y); return { lo: a[Math.floor(N * 0.1)], mid: a[N >> 1], hi: a[Math.floor(N * 0.9)] }; };
const r0 = (x) => Math.round(x);
let bad = 0;
const check = (name, ok, got) => { if (!ok) bad++; console.log(`  ${ok ? '✓' : '❗'} ${name} → ${got}`); };

console.log('━━ 1. 돌봄 대 혹사 (한 명 · 10주 판매 수입 · 투자 없음) ━━');
{
  const run = (rest, care) => ({ sold: avg({ weeks: 10, rest, care, buy: 'none' }, (r) => r.sold), one: avg({ weeks: 1, rest, care, buy: 'none' }, (r) => r.sold), f: avg({ weeks: 10, rest, care, buy: 'none' }, (r) => r.faints) });
  const res = {};
  for (const care of [true, false]) for (const rest of [0, 1, 2, 3]) { const x = res[`${rest}${care}`] = run(rest, care); console.log(`    휴식 ${rest}일 · 돌봄 ${care ? '○' : '×'}  첫 주 ${r0(x.one)} · 10주 ${r0(x.sold)} · 쓰러짐 ${x.f.toFixed(1)}`); }
  const best = res['2true'].sold, abuse = Math.max(res['0true'].sold, res['0false'].sold);
  check('이틀 쉬고 돌보면 안 쉬는 것보다 10주 수입이 3할 넘게 많다', best > abuse * 1.3, `${r0(best)} 대 ${r0(abuse)}`);
  check('돌봄(대화)이 소소하게 낫다 — 5~15% (사용자: "소소한 어드벤티지")', best > res['2false'].sold * 1.05 && best < res['2false'].sold * 1.15, `${r0(best)} 대 ${r0(res['2false'].sold)}`);
  check('첫 주만은 무리하는 쪽이 앞선다', res['0true'].one > res['2true'].one, `${r0(res['0true'].one)} 대 ${r0(res['2true'].one)}`);
}
console.log('━━ 2. 살림 (한 명 · 투자 없음 · 10주) ━━');
{
  const c = med({ weeks: 10, buy: 'none' }, (r) => r.cash), l = avg({ weeks: 10, buy: 'none' }, (r) => r.late);
  check('이자를 내고도 돈이 는다', c.lo > T.start.credits, `600 → 중앙 ${r0(c.mid)} (하위 10% ${r0(c.lo)}) · 연체 ${l.toFixed(2)}`);
  const x = med({ weeks: 10, buy: 'none', rest: 0, care: false }, (r) => r.cash), xl = avg({ weeks: 10, buy: 'none', rest: 0, care: false }, (r) => r.late);
  check('혹사하면 살림이 줄거나 연체가 생긴다', x.mid < T.start.credits || xl >= 1, `중앙 ${r0(x.mid)} · 연체 ${xl.toFixed(1)}`);
}
console.log('━━ 3. 합류 (사람 먼저 모으는 운영) ━━');
{
  const when = (n) => med({ weeks: 60 }, (r) => (r.log.find((l) => l.n >= n) || { w: 99 }).w);
  const [a, b, c] = [2, 3, 4].map(when);
  check('두 번째 5~8주', a.mid >= 5 && a.mid <= 8 && a.hi <= 10, `${a.lo}~${a.hi}주 (중앙 ${a.mid})`);
  check('세 번째 · 네 번째도 닿는다 (네 번째 24주 안)', c.hi <= 24, `세 번째 ${b.lo}~${b.hi} (중앙 ${b.mid}) · 네 번째 ${c.lo}~${c.hi} (중앙 ${c.mid})`);
}
console.log('━━ 4. 마을 수익의 크기 ━━');
{
  const town = ZONES.reduce((a, z) => a + T.town[z][5], 0);
  const end = avg({ weeks: 60 }, (r) => r.log.slice(-10).reduce((a, l) => a + l.inc, 0) / 10);
  const need = r0(T.start.debt * T.interest) + 7 * (4 * (T.living.feed + T.living.water) + T.living.fuel[2]);
  check('마을 끝까지 = 이자 + 네 명 생활비의 0.9~1.3배', town >= need * 0.9 && town <= need * 1.3, `주 ${town} 대 고정비 ${need}`);
  check('그래도 정제소 후반 수입의 3분의 1 아래', town < end / 3, `주 ${town} 대 정제소 ${r0(end)}`);
}
console.log('━━ 5. 허들 (가장 싼 다음 투자까지 몇 주 벌이인가) ━━');
{
  for (const buy of ['cheap', 'people']) {
    const worst = (from, to) => med({ weeks: 60, buy }, (r) => { let m = 0, run = 0; for (const l of r.log.slice(from, to)) { if (!l.cheapest) break; run = l.bought.length ? 0 : run + 1; m = Math.max(m, run); } return m; });
    const a = worst(0, 12), b = worst(12, 60);
    const all = med({ weeks: 120, buy }, (r) => (r.log.find((l) => !l.cheapest) || { w: 999 }).w), clear = med({ weeks: 120, buy }, (r) => (r.log.find((l) => l.debt <= 0) || { w: 999 }).w);
    const lim = buy === 'cheap' ? 3 : 7;   // 사람 먼저 운영은 일부러 모으는 주가 있다
    check(`${buy === 'cheap' ? '싼 것부터' : '사람부터'} — 아무것도 못 산 연속 주 ${lim} 이하`, a.hi <= lim && b.hi <= 3, `첫 12주 ${a.mid}(나쁘면 ${a.hi}) · 그 뒤 ${b.mid}(나쁘면 ${b.hi}) · 다 짓기 ${all.mid}주 · 완납 ${clear.mid}주`);
  }
}
console.log('━━ 6. 품목 · 주문 ━━');
{
  for (const people of [1, 3]) {
    const s = Object.fromEntries([...GOODS, 'flex'].map((g) => [g, avg({ weeks: 12, people, pick: g, buy: 'none' }, (r) => r.sold)]));
    const one = GOODS.map((g) => s[g]);
    const line = Object.entries(s).map(([k, v]) => `${k === 'flex' ? '바꿔 가며' : k + '만'} ${r0(v)}`).join(' · ');
    check(`${people}명 — 시세·주문 따라 바꾸는 쪽이 한 품목만보다 낫다`, s.flex > Math.max(...one) * 1.03, line);
    if (people === 1) check('한 품목만 할 때 차이 1할 안', Math.max(...one) < Math.min(...one) * 1.1, line);
  }
  {
    const s = Object.fromEntries([...GOODS, 'flex'].map((g) => [g, avg({ weeks: 12, people: 3, pick: g, buy: 'none', lv: { 창고: 3, 정제실: 3, 부엌: 3, 숙소: 3 } }, (r) => r.sold)]));
    check('시설을 다 올린 3명 — 그래도 한 품목 몰기가 정답이 아니다', s.flex > Math.max(...GOODS.map((g) => s[g])), Object.entries(s).map(([k, v]) => `${k === 'flex' ? '나눠서' : k + '만'} ${r0(v)}`).join(' · '));
  }
  const d = avg({ weeks: 12, people: 2, buy: 'none' }, (r) => r.orderDone / r.orders);
  check('두 명이면 주문을 절반 넘게 채운다', d > 0.5 && d < 0.98, `${r0(d * 100)}%`);
}
console.log('━━ 6-1. 밭일 담당 (벌이 − 생활비 − 이자, 16주) ━━');
{
  for (const [people, want] of [[1, -1], [2, 0], [3, 1], [4, 1]]) {
    const no = avg({ weeks: 16, people, buy: 'none' }, (r) => r.earn), yes = avg({ weeks: 16, people, buy: 'none', farmer: 1 }, (r) => r.earn), k = yes / no;
    check(`${people}명 — ${want < 0 ? '밭에만 보내면 손해' : want ? '한 명씩 돌아가며 밭에 보내는 쪽이 비슷하거나 낫다' : '어느 쪽도 압도하지 않는다'}`,
      want < 0 ? k < 0.8 : want ? k > 0.97 && k < 1.25 : k > 0.7 && k < 1.15, `안 보냄 ${r0(no)} · 보냄 ${r0(yes)}`);
  }
}
console.log('━━ 6-2. 시설마다 값을 하나 (세 명 · 대화 없이 · 20주, 비용 ÷ 늘어난 주 벌이) ━━');
{
  const base = { 부엌: 1, 밭: 1, 창고: 1 };   // 어느 정도 갖춘 공장에서 하나만 더 올려 본다
  const earn = (lv, care = false, people = 3) => avg({ weeks: 20, people, buy: 'none', care, lv }, (r) => r.earn) / 20;
  const b0 = earn(base);
  for (const k of ['숙소', '부엌', '정제실', '밭', '목장', '보일러']) {
    const from = base[k] || 0, top = T.cost[k].length, all = T.cost[k].slice(from).reduce((a, x) => a + x, 0), up = earn({ ...base, [k]: top }) - b0;
    check(`${k} 끝까지`, up > 0 && all / up <= 40, `주 +${up.toFixed(0)}cr · ${up > 0 ? r0(all / up) : '∞'}주면 본전`);
  }
  // 창고는 생산이 용량을 넘기 시작해야 값을 한다 — 네 명, 정제실·숙소 끝까지
  const big = { ...base, 창고: 0, 정제실: 3, 숙소: 3 }, st = [0, 1, 2, 3].map((n) => earn({ ...big, 창고: n }, true, 4));
  check('창고 (네 명 · 정제실 Lv3) — 단계마다 는다', st[1] > st[0] + 10 && st[2] > st[1] && (250 + 550) / (st[2] - st[0]) < 40, st.map(r0).join(' → '));
  const full = { ...base, 목장: 3 }, c1 = earn(full, true), c0 = earn(full);
  check('목장이 있어도 대화하며 보내는 하루가 낫다', c1 > c0 * 1.04, `${r0(c1)} 대 빨리 가기 ${r0(c0)}`);
}
console.log('━━ 7. 마을만 올리는 길 ━━');
{
  const t = avg({ weeks: 30, buy: 'town' }, (r) => r.log[29].net), p = avg({ weeks: 30 }, (r) => r.log[29].net);
  check('30주째 벌이는 사람·시설을 키운 쪽이 많다', p > t * 1.3, `${r0(p)} 대 마을만 ${r0(t)}`);
}
if (process.argv[2] === '--weeks') {
  const r = play(13, { weeks: 40 });
  for (const l of r.log) console.log(`${String(l.w).padStart(2)}주 ${l.n}명 판매 ${r0(l.inc)} 마을 ${l.town} 순 ${r0(l.net)} 소지 ${r0(l.cash)} ${l.bought.join(',')}`);
}
console.log(bad ? `\n❗ ${bad}건` : '\n모두 통과');
process.exit(bad ? 1 : 0);
