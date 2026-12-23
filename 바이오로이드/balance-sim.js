'use strict';
// 세 층 타이쿤 수치 모의실험 — 설계 docs/design-바이오로이드-세층-타이쿤.md §9.
// 숫자표(numbers.js)를 맞추는 도구다. 봇 생성기(tycoon-vars.js)도 같은 표를 읽는다 — 숫자를 고치면 둘 다 다시 돌린다.
// 실행: node 바이오로이드/balance-sim.js   (기준을 하나라도 못 넘으면 종료 코드 1)

const T = require('./numbers');   // 숫자표 — 봇 생성기와 같이 읽는다
const UTIL = Object.keys(T.utility);   // 식수 · 연료 — 등급 없이 값이 하나
const GOODS = Object.keys(T.goods), ZONES = Object.keys(T.town);
const REST = { 0: [], 1: [3], 2: [2, 5], 3: [1, 3, 5] };

function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const monthAt = (day) => { let d = (day + 92 - 1) % 365, m = 0; while (d >= DIM[m]) d -= DIM[m++]; return m; };   // 0일 = 4월 2일
const bandOf = (t) => T.sky.bands.find((b) => t >= b.lo);
/** 한 주(월~일) 날씨 — 봇의 토요일 밤 굴림과 같은 규칙 */
function skyWeek(R, w, fixed = null) {
  const K = T.sky, roll = (n) => Math.floor(R() * (2 * n + 1)) - n;
  if (w === 0 && fixed == null) return K.first.map(([sky, t]) => ({ sky, t, b: bandOf(t) }));
  const off = roll(K.week), mean = fixed ?? K.mean[monthAt(w * 7 - 2)];
  return Array.from({ length: 7 }, () => { let t = mean + off + roll(K.day); const x = R() * 100, sky = x < K.wet ? (t <= K.snowAt ? '눈' : '비') : x < K.wet + K.cloudy ? '흐림' : '맑음'; if (sky === '비') t += K.rainCool; return { sky, t, b: bandOf(t) }; });
}
const cl = (x) => Math.max(0, Math.min(100, x));
const at = (table, v) => table.find((r) => v >= r[0]);

/**
 * 한 판. opt: weeks, care, rest(0~3 | 'adapt'), pick('flex' | 품목), buy('none' | 'cheap' | 'people' | 'town'), people(시작 인원), farmer(이 인원부터 제일 지친 한 명을 밭에), town(모두 Lv5로 시작), lv(시작 시설), plain(시세·주문 없이), who([{good, weak, likes}] — 없으면 특기 없는 사람), plots(늘 이대로 심기), trip(false면 나들이 없이), sky(false면 날씨 없이 | 'summer' | 'winter' 그 철만), blind(예보를 안 보고 배정), tune({ at 주, mix } — 그 주 일요일에 첫 사람을 재조정), newApt(깨어나는 사람의 소질, 기본 '당분')
 */
const DISHES = Object.entries(T.dishes).map(([name, d]) => ({ ...d, name, needs: Object.entries(d.need), cost: Object.values(d.need).reduce((a, n) => a + n, 0) })), PLAIN = { needs: [], up: {} };
const CROP_FOR = { 우유: '콩', 꿀: '사탕무', 술: '사탕무', 식수: '채소', 연료: '채소' };
const baseUp = (g) => Math.max(0, ...DISHES.filter((d) => d.lv === 0).map((d) => d.up[g] || 0));
function play(seed, opt) {
  const R = rng(seed);
  const o = { weeks: 40, care: true, rest: 'adapt', pick: 'flex', buy: 'people', people: 1, farmer: 99, ...opt };
  const ps = [];
  const join = () => ps.push({ c: T.start.condition, m: T.start.mood, down: 0, ...((o.who || [])[ps.length] || {}) });
  for (let i = 0; i < o.people; i++) join();
  const larder = { ...T.field.start };   // 재료 — 다음 주로 넘어간다
  const put = (k, n) => { larder[k] = Math.min(T.field.max, larder[k] + n); };
  let plots = [...T.field.plots];
  const lv = Object.fromEntries(Object.keys(T.cost).map((k) => [k, 0]));
  lv.사람 = o.people - 1;
  Object.assign(lv, o.lv || {});
  let cash = T.start.credits, debt = T.start.debt, late = 0, sold = 0, townSum = 0, faints = 0, wasted = 0, orders = 0, orderDone = 0, fame = 0;
  const rank = () => T.fame.at.filter((x) => fame >= x).length - 1;
  let swing = {}, order = null, growing = [], earn = 0, jar = 0;   // jar = 다음 사람 몫으로 아껴 둔 재료
  const fit = (p, job) => !!p.apt && T.tank.mix[p.apt].jobs.includes(job), bonus = () => T.fame.bonus[rank()] + T.office[lv.사무실];
  const been = new Set();
  const tripMood = (x) => T.trip.mood[x] + (x === '놀이공원' && lv.휴양 >= 5 ? T.trip.night : 0);
  const openTrips = () => Object.keys(T.trip.mood).filter((x) => ['자연', '휴양'].some((z) => T.places[z].slice(0, lv[z] + 1).some((l) => l.includes(x))));
  const log = [];
  const S = rng(seed ^ 0x5bd1e995);   // 날씨는 따로 굴린다 — 날씨를 껐을 때 나머지 굴림이 그대로이게
  for (let w = 0; w < o.weeks; w++) {
    const sky = o.sky === false ? Array.from({ length: 7 }, () => ({ sky: '흐림', t: 20, b: bandOf(20) })) : skyWeek(S, w, o.sky === 'summer' ? T.sky.mean[6] : o.sky === 'winter' ? T.sky.mean[0] : null);
    let wx = 0;   // 이번 주 날씨로 더 드는 살림값
    growing = growing.filter((due) => (due <= w ? (join(), ps[ps.length - 1].apt = o.newApt || '당분', false) : true));
    if (o.plain) { swing = Object.fromEntries(GOODS.map((g) => [g, 0])); order = null; } else if (w % 4 === 0) {   // 달이 바뀌면 하나 오르고 하나 내린다
      const up = Math.floor(R() * 3), dn = (up + 1 + Math.floor(R() * 2)) % 3;
      swing = Object.fromEntries(GOODS.map((g, i) => [g, i === up ? T.goods[g].swing : i === dn ? -T.goods[g].swing : 0]));
    }
    if (!o.plain && w % T.order.every === 0) { const g = GOODS[Math.floor(R() * 3)]; order = { g, left: T.goods[g].order }; orders++; }
    // 일요일 배정 — 이번 달 비싼 품목부터 나눠 맡고, 주문 품목은 한 명이 꼭 맡는다
    const value = (g) => (T.goods[g].q + baseUp(g)) * (T.goods[g].price[1] + swing[g]);
    let jobs;
    if (o.pick === 'flex') {
      const by = [...GOODS].sort((a, b) => value(b) - value(a));
      if (order && order.left > 0 && value(order.g) * 4 + bonus() / T.order.every > value(by[0]) * 4) by.sort((a, b) => (b === order.g) - (a === order.g));
      jobs = ps.map((_, i) => by[i % 3]);
    } else jobs = ps.map(() => o.pick);
    let util = 0;
    const far = ps.length >= o.farmer ? ps.reduce((a, p, i) => (p.c < ps[a].c ? i : a), 0) : -1;
    if (far >= 0) { const g = jobs[far]; jobs[far] = '밭일'; if (ps.length > 1 && far < ps.length - 1 && ps.length <= 3) jobs[ps.length - 1] = g; }
    let grown = 0;
    // 예보를 보고 — 힘든 날이 많은 주엔 그만큼 지친 셈 치고 쉬는 날을 정한다
    const hard = o.blind ? 0 : sky.slice(0, 6).reduce((a, x) => a + Math.min(0, x.b.work + (x.b.work < 0 ? lv.숙소 * T.sky.shield : 0)), 0);
    const rests = ps.map((p) => (o.rest === 'adapt' ? (p.c + lv.숙소 * 7 + hard >= 80 ? 1 : p.c + hard >= 45 ? 2 : 3) : o.rest));
    // 다음 주 재료 — 지금 맡은 일에 맞춰 사람 차례로 심는다
    const want = jobs.map((j) => CROP_FOR[j]).filter(Boolean);
    if (o.plots) plots = o.plots; else if (want.length) plots = plots.map((_, i) => want[i % want.length]);
    const priceOf = (j) => (T.goods[j] ? T.goods[j].price[1] + swing[j] : T.utility[j]?.price || 0);
    const stock = Object.fromEntries(GOODS.map((g) => [g, { n: 0, v: 0 }]));
    // 이번 주 나들이 — 일요일에 한 곳을 정해 둔다. 안 가 본 곳의 덤까지 쳐서 제일 나은 곳
    const worth = (x) => tripMood(x) + (been.has(x) ? 0 : T.trip.first);
    const trip = o.trip === false ? null : openTrips().sort((a, b) => worth(b) - worth(a))[0];
    for (let d = 0; d < 7; d++) {
      const works = ps.map((p, i) => d < 6 && p.down <= 0 && !(p.tank > 0) && (jobs[i] === '밭일' || !REST[rests[i]].includes(d)));
      // 오늘 요리 — 재료가 되는 것 가운데 (담당 보너스 값 + 기분 − 재료값 어림)이 제일 큰 것. 기분은 처졌을 때 더 친다
      const mean = ps.reduce((a, p) => a + p.m, 0) / ps.length;
      const moodOf = (x) => (x.mood || 0) + (x.bird ? T.ranch.mood[lv.목장] : 0);
      let dish = PLAIN, best = 0;
      if (d < 6) for (const x of DISHES) {
        if (x.lv > lv.부엌 || x.needs.some(([g, n]) => larder[g] < n * ps.length)) continue;
        const heart = moodOf(x), weigh = mean < 80 ? 3 : 0.5;
        let score = -x.cost * ps.length * 3;
        for (let i = 0; i < ps.length; i++) score += (works[i] && x.up[jobs[i]] ? x.up[jobs[i]] * priceOf(jobs[i]) : 0) + (heart + (ps[i].likes === x.name ? T.likes : 0)) * weigh;
        if (score > best) { best = score; dish = x; }
      }
      for (const [g, n] of dish.needs) larder[g] -= n * ps.length;
      const X = sky[d], K = T.sky, bear = (n) => (n < 0 ? Math.min(0, n + lv.숙소 * K.shield) : n);
      wx += (X.sky === '비' ? -1 : X.b.water) * ps.length * T.living.water + X.b.fuel * T.utility.연료.price;
      const fair = (x) => { let v = tripMood(x); if (X.sky === '비' && !K.trip.warmAt.includes(x)) v = Math.floor(v * K.trip.rain); if (X.sky === '맑음') v += K.trip.sun; if (X.t >= 28 && K.trip.coolAt.includes(x)) v += K.trip.cool; if ((X.sky === '눈' || X.t < 5) && K.trip.warmAt.includes(x)) v += K.trip.warm; return v; };
      const outing = trip ? (o.sky === false ? tripMood(trip) : fair(trip)) + (been.has(trip) ? 0 : T.trip.first) + T.garage[lv.차고] : 0;   // 그날 쉬는 사람은 같이 간다 — '처음' 덤도 다 같이
      let went = false;
      ps.forEach((p, i) => {
        if (o.care) p.m = cl(p.m + T.heart.care + T.lounge[lv.휴게실]);
        p.m = cl(p.m + moodOf(dish) + (p.likes && p.likes === dish.name ? T.likes : 0));
        p.m = cl(p.m + at(T.calm, p.m)[1]);
        const bad = Math.max(0, at(T.defect, p.c)[1] + (p.weak === jobs[i] ? T.trait : 0) - (fit(p, jobs[i]) ? T.trait : 0));   // 판정은 그날의 컨디션으로 — 밤 회복은 아래에서
        p.c = cl(p.c + T.bed[lv.숙소]);
        if (d === 6) { p.c = cl(p.c + T.body.sunday + bear(X.b.rest)); return; }
        if (p.down > 0) { p.down--; p.c = cl(p.c + T.body.faintRest + bear(X.b.rest)); return; }
        if (p.tank > 0) { p.tank--; p.c = cl(p.c + T.body.rest + bear(X.b.rest)); p.m = cl(p.m + T.heart.rest); if (!p.tank) p.apt = o.tune.mix; return; }   // 재조정 — 쉬는 날과 같지만 나들이는 못 간다
        if (!works[i]) { p.c = cl(p.c + T.body.rest + bear(X.b.rest)); p.m = cl(p.m + T.heart.rest + outing); went = true; return; }
        if (jobs[i] === '밭일') { for (const k of plots) put(k, T.farm.food); if (lv.목장) put('고기', T.farm.meat); grown += T.farm.feed + (X.sky === '맑음' && o.sky !== false ? K.sunFeed * T.living.feed : 0); p.c = cl(p.c + T.farm.body + bear(X.b.work + X.b.farm)); p.m = cl(p.m + T.farm.heart + T.bath[lv.욕실]); return; }
        if (UTIL.includes(jobs[i])) {
          const u = T.utility[jobs[i]];
          if (R() < bad) p.m = cl(p.m + T.heart.defect); else util += (u.q + (dish.up[jobs[i]] || 0)) * u.price;
          p.c = cl(p.c - u.tired + bear(X.b.work)); p.m = cl(p.m + T.heart.work + T.bath[lv.욕실]);
          if (p.c <= 0) { p.down = T.body.faintDays; p.m = cl(p.m + T.heart.faint); faints++; }
          return;
        }
        const g = T.goods[jobs[i]], s = stock[jobs[i]];
        if (R() < bad) p.m = cl(p.m + T.heart.defect);
        else {
          const [, hi0, mid] = at(T.grade, p.m), hi = hi0 + (p.good === jobs[i] ? T.trait : 0) + (fit(p, jobs[i]) ? T.trait : 0), x = R(), k = x < hi ? 0 : x < hi + mid + T.made[lv.생산실] ? 1 : 2;
          if (k === 0) fame += T.fame.fine;
          const all = g.q + (dish.up[jobs[i]] || 0) + g.refine[lv.정제실], kept = Math.max(0, Math.min(all, g.store[lv.창고] - s.n));
          s.n += kept; s.v += kept * (g.price[k] + swing[jobs[i]]); wasted += all - kept;
        }
        p.c = cl(p.c - g.tired + bear(X.b.work)); p.m = cl(p.m + T.heart.work + T.bath[lv.욕실]);
        if (p.c <= 0) { p.down = T.body.faintDays; p.m = cl(p.m + T.heart.faint); faints++; }
      });
      if (went && trip) been.add(trip);
    }
    // 토요일 밤 거두기 — 다음 주 식단의 재료다 (마감일 뒤에 넣어도 일요일엔 요리를 안 해 같다)
    for (const k of plots) put(k, T.field.grow[lv.밭]);
    put('고기', T.ranch.meat[lv.목장]);
    // 일요일 정산 — 판매 · 주문 · 마을 → 이자 → 생활비 → 투자
    let inc = GOODS.reduce((a, g) => a + stock[g].v, 0) + util;
    if (order && order.left > 0) { order.left -= stock[order.g].n; if (order.left <= 0) { inc += bonus(); fame += T.fame.order; orderDone++; } }
    const town = ZONES.reduce((a, z) => a + T.town[z][o.town ? 5 : lv[z]], 0);
    const heads = ps.length + growing.length;
    const sack = T.dock[lv.하역장];
    const live = 7 * (heads * (sack + T.living.water) + T.living.fuel[lv.보일러]) + T.ranch.feed[lv.목장] * sack - Math.min(grown, 7 * heads * T.living.feed) / T.living.feed * sack + wx;   // 밭 사료는 먹는 만큼만 값을 한다
    const due = Math.round(debt * T.interest);
    sold += inc; townSum += town; cash += inc + town;
    if (cash >= due) cash -= due; else { late++; debt += due; }
    cash = Math.max(0, cash - live);
    const next = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length).map((k) => [k, T.cost[k][lv[k]]]);
    const keep = live + due, bought = [];
    const net = inc + town - due - live;
    // 다음 사람 몫의 재료 — 두 주 안에 살 수 있겠으면 제일 많은 재료를 먼저 떼어 둔다(요리에 덜 쓴다)
    const need = T.tank.need.grow[lv.배양조];
    if (o.buy === 'people' || o.buy === 'cheap') { const c = T.cost.사람[lv.사람]; if (c && cash + 2 * Math.max(net, 0) >= c) for (const k of Object.keys(larder).sort((a, b) => larder[b] - larder[a])) { const n = Math.max(0, Math.min(larder[k], need - jar)); larder[k] -= n; jar += n; } }
    const cheapest = next.length ? Math.min(...next.map((x) => x[1])) : 0;
    if (o.buy !== 'none') {
      for (;;) {
        let c = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length).map((k) => [k, T.cost[k][lv[k]]]).sort((a, b) => a[1] - b[1]);
        const ready = jar >= need && !growing.length;   // 재료가 모이고 탱크가 비어야 사람을 들인다
        if (o.buy === 'town') c = c.filter((x) => ZONES.includes(x[0]));
        // 사람 먼저 — 다음 사람 값이 네 주 벌이 안이면 모은다
        if (o.buy === 'people') { const p = c.find((x) => x[0] === '사람'); if (p && p[1] <= Math.max(T.cost.사람[0], 5 * net)) { c = [p]; if (!ready) break; } }   // 돈이 닿으면 재료가 모일 때까지 기다린다
        if (!ready) c = c.filter((x) => x[0] !== '사람');
        const pick = c.find((x) => cash - x[1] >= keep * 0.5);
        if (!pick) break;
        cash -= pick[1]; lv[pick[0]]++; bought.push(pick[0]);
        if (pick[0] === '사람') { growing.push(w + 1 + T.tank.grow / 7); jar = 0; }
      }
      if (!next.length && debt > 0 && cash > keep) { const x = Math.min(debt, cash - keep); debt -= x; cash -= x; }
    }
    earn += net;
    if (o.tune && o.tune.at === w) { ps[0].tank = 3; const k = T.tank.mix[o.tune.mix].crop; larder[k] = Math.max(0, larder[k] - T.tank.need.tune[lv.배양조]); }   // 월 · 화 · 수
    log.push({ w: w + 1, inc, town, net, cheapest, bought, n: ps.length, debt, cash, fame, rank: rank(), orders, orderDone });
  }
  return { earn, cash, debt, late, sold, townSum, faints, wasted, orders, orderDone, log, lv, c: ps[0].c, m: ps[0].m };
}

module.exports = { play };
if (require.main === module) report();

function report() {
const N = 600;
const kept = new Map();   // 같은 조건은 한 번만 굴린다
const runs = (opt) => { const k = JSON.stringify(opt); if (!kept.has(k)) kept.set(k, Array.from({ length: N }, (_, i) => play(i * 7919 + 13, opt))); return kept.get(k); };
const avg = (opt, f) => runs(opt).reduce((a, r) => a + f(r), 0) / N;
const med = (opt, f) => { const a = runs(opt).map(f); a.sort((x, y) => x - y); return { lo: a[Math.floor(N * 0.1)], mid: a[N >> 1], hi: a[Math.floor(N * 0.9)] }; };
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
  {
    const s = Object.fromEntries([...UTIL, 'flex'].map((g) => [g, Math.max(...[1, 2].map((rest) => avg({ weeks: 12, pick: g, rest, buy: 'none' }, (r) => r.sold)))]));
    const lazy = Object.fromEntries(UTIL.map((g) => [g, avg({ weeks: 12, pick: g, rest: 1, care: false, buy: 'none' }, (r) => r.sold)]));
    check('식수 · 연료 담당 — 덜 지치지만 벌이는 품목 생산의 6~9할 (대화를 안 해도 안 떨어진다)', UTIL.every((g) => s[g] > s.flex * 0.6 && s[g] < s.flex * 0.9 && lazy[g] > s[g] * 0.97),
      UTIL.map((g) => `${g} ${r0(s[g])} (대화 없이 ${r0(lazy[g])})`).join(' · ') + ` · 품목 ${r0(s.flex)}`);
  }
  const d = avg({ weeks: 12, people: 2, buy: 'none' }, (r) => r.orderDone / r.orders);
  check('두 명이면 주문을 절반 넘게 채운다', d > 0.5 && d < 0.98, `${r0(d * 100)}%`);
}
console.log('━━ 6-0. 명성과 등급 (사람 먼저 모으는 운영) ━━');
{
  const last = T.fame.at.length - 1, first = (k, opt = {}) => med({ weeks: 60, ...opt }, (r) => (r.log.find((l) => l.rank >= k) || { w: 99 }).w);
  const at = T.fame.at.slice(1).map((_, i) => first(i + 1)), slow = first(1, { care: false });
  check('둘째 등급은 10주 안, 끝 등급은 30~45주', at[0].mid <= 10 && slow.mid <= 13 && at[last - 1].mid >= 30 && at[last - 1].mid <= 45, at.map((x, i) => `${T.fame.names[i + 1]} ${x.mid}주`).join(' · ') + ` (대화 없이 첫 승급 ${slow.mid}주)`);
  // 등급마다 그 등급에 머문 주의 판매 수입 대비 — 보너스는 두 주에 한 번이라 반으로 센다
  const share = T.fame.bonus.map((b, k) => { let inc = 0, n = 0; for (const r of runs({ weeks: 60 })) for (const l of r.log) if (l.rank === k) { inc += l.inc; n++; } return b / T.order.every / (inc / n); });
  check('주문 보너스가 어느 등급에서나 주 벌이의 8~18% — 갈수록 묻히지 않는다', share.every((x) => x > 0.08 && x < 0.18), share.map((x) => r0(x * 100) + '%').join(' · '));
}
console.log('━━ 6-1. 밭일 담당 (벌이 − 생활비 − 이자, 16주) ━━');
{
  for (const [people, want] of [[1, -1], [2, 0], [3, 1], [4, 1]]) {
    const no = avg({ weeks: 16, people, buy: 'none' }, (r) => r.earn), yes = avg({ weeks: 16, people, buy: 'none', farmer: 1 }, (r) => r.earn), k = yes / no;
    check(`${people}명 — ${want < 0 ? '밭에만 보내면 손해' : want ? '한 명씩 돌아가며 밭에 보내는 쪽이 비슷하거나 낫다' : '손해다 — 한두 명일 땐 품목에 붙이는 게 낫다'}`,
      want < 0 ? k < 0.8 : want ? k > 0.97 && k < 1.25 : k > 0.65 && k < 1.15, `안 보냄 ${r0(no)} · 보냄 ${r0(yes)}`);
  }
}
console.log('━━ 6-2. 시설마다 값을 하나 (세 명 · 대화 없이 · 20주, 비용 ÷ 늘어난 주 벌이) ━━');
{
  const base = { 부엌: 1, 밭: 1, 창고: 1 };   // 어느 정도 갖춘 공장에서 하나만 더 올려 본다
  const earn = (lv, care = false, people = 3) => avg({ weeks: 20, people, buy: 'none', care, lv }, (r) => r.earn) / 20;
  const b0 = earn(base);
  for (const k of ['정제실', '밭', '목장', '보일러']) {
    const from = base[k] || 0, top = T.cost[k].length, all = T.cost[k].slice(from).reduce((a, x) => a + x, 0), up = earn({ ...base, [k]: top }) - b0;
    check(`${k} 끝까지`, up > 0 && all / up <= (k === '밭' ? 45 : 40), `주 +${up.toFixed(0)}cr · ${up > 0 ? r0(all / up) : '∞'}주면 본전`);
  }
  // 새 시설 — 휴게실은 대화한 날에만 붙으니 대화하는 판으로 잰다. 배양조는 벌이가 아니라 시간을 아끼는 시설이라 안 잰다
  const all = (k) => T.cost[k].reduce((a, x) => a + x, 0), b1 = earn(base, true), back = (k) => all(k) / (earn({ ...base, [k]: 3 }, true) - b1);
  const fresh = ['욕실', '휴게실', '생산실', '사무실', '차고', '하역장'].map((k) => [k, back(k)]);
  check('욕실 · 휴게실 · 생산실 · 사무실 · 차고 · 하역장 (대화하며) — 저마다 40주 안에 본전', fresh.every(([, x]) => x > 0 && x <= 40), fresh.map(([k, x]) => `${k} ${r0(x)}주`).join(' · '));
  // 숙소는 하루 더 일할 몸을 준다 — 그만큼 기분이 더 닳아서, 대화하며 보내는 쪽이 훨씬 빨리 본전을 뽑는다
  const bed = [true, false].map((care) => T.cost.숙소.reduce((a, x) => a + x, 0) / (earn({ ...base, 숙소: 3 }, care) - earn(base, care)));
  check('숙소 끝까지 — 대화하면 20주 안, 빨리 가기만 해도 45주 안에 본전', bed[0] > 0 && bed[0] <= 20 && bed[1] > 0 && bed[1] <= 45, `대화 ${r0(bed[0])}주 · 빨리 가기 ${r0(bed[1])}주`);
  // 부엌은 심는 것과 맞물린다 — 구획 셋에 심는 열 가지를 다 해 보고 제일 나은 것끼리 견준다
  const C = ['콩', '사탕무', '채소'], ways = C.flatMap((a, i) => C.slice(i).flatMap((b, j) => C.slice(i + j).map((c) => [a, b, c])));
  const top = (lv) => Math.max(...ways.map((plots) => { let a = 0; for (let i = 0; i < 100; i++) a += play(i * 7919 + 13, { weeks: 20, people: 3, buy: 'none', care: false, lv, plots }).earn; return a / 2000; }));
  for (const field of [1, 3]) {
    const e = [0, 1, 2, 3].map((k) => top({ ...base, 부엌: k, 밭: field })), back = T.cost.부엌.reduce((a, x) => a + x, 0) / (e[3] - e[0]);
    check(`부엌 끝까지 (밭 Lv${field}) — 단계를 올려 손해 보는 일이 없다`, e.every((x, i) => !i || x > e[i - 1] - 6) && back <= (field === 1 ? 45 : 25), `${e.map(r0).join(' → ')} · ${r0(back)}주면 본전`);
  }
  // 창고는 생산이 용량을 넘기 시작해야 값을 한다 — 네 명, 정제실·숙소 끝까지
  const big = { ...base, 창고: 0, 정제실: 3, 숙소: 3 }, st = [0, 1, 2, 3].map((n) => earn({ ...big, 창고: n }, true, 4));
  check('창고 (네 명 · 정제실 Lv3) — 단계마다 는다', st[1] > st[0] + 10 && st[2] > st[1] && (250 + 550) / (st[2] - st[0]) < 40, st.map(r0).join(' → '));
  const full = { ...base, 목장: 3 }, c1 = earn(full, true), c0 = earn(full);
  check('목장이 있어도 대화하며 보내는 하루가 낫다', c1 > c0 * 1.04, `${r0(c1)} 대 빨리 가기 ${r0(c0)}`);
}
console.log('━━ 6-2-1. 배양조 — 재조정 (사흘을 쉬고 소질을 얻는다) ━━');
{
  const gain = (people, weeks, mix, pick) => avg({ weeks, people, buy: 'none', pick, tune: { at: 0, mix } }, (r) => r.earn) - avg({ weeks, people, buy: 'none', pick }, (r) => r.earn);
  const g = [['단백', '우유'], ['당분', '꿀']].map(([mix, pick]) => [4, 12, 24].map((w) => gain(1, w, mix, pick)));
  check('한 명 — 처음엔 손해, 12주면 본전을 넘고, 24주면 벌이의 1할 안팎이다', g.every(([a, b, c]) => a < 0 && b > 0 && c > b && c < 0.12 * avg({ weeks: 24, buy: 'none' }, (r) => r.earn)), g.map((x) => x.map(r0).join(' → ')).join(' / '));
}
console.log('━━ 6-3. 날씨 (두 명 · 12주 내내 그 철) ━━');
{
  const run = (sky, more = {}) => { const o = { weeks: 12, people: 2, buy: 'none', sky, ...more }; return { e: avg(o, (r) => r.earn) / 12, f: avg(o, (r) => r.faints) }; };
  const calm = run(false), hot = run('summer'), cold = run('winter'), blind = run('summer', { blind: true }), same = run('summer', { rest: 2 });
  check('한여름은 벌이가 5~15% 줄고, 한겨울은 더위보다 덜하다', hot.e > calm.e * 0.85 && hot.e < calm.e * 0.95 && cold.e > hot.e && cold.e < calm.e, `날씨 없이 ${r0(calm.e)} · 여름 ${r0(hot.e)} · 겨울 ${r0(cold.e)}`);
  check('예보를 보고 쉬는 날을 바꾸면 아무도 안 쓰러지고 1할 넘게 낫다 — 늘 이틀만 쉬게 하면 쓰러진다', hot.f < 0.05 && hot.e > blind.e * 1.1 && same.f > 0.5, `예보 봄 ${r0(hot.e)} · 안 봄 ${r0(blind.e)} · 늘 이틀 ${r0(same.e)}(쓰러짐 ${same.f.toFixed(1)})`);
  const bed = (n, sky) => run(sky, { lv: { 숙소: n } }).e, loss = [0, 3].map((n) => 1 - bed(n, 'summer') / bed(n, false));
  check('숙소를 다 올리면 더위를 거의 안 탄다', loss[1] < loss[0] / 2, `여름에 줄어드는 벌이 ${r0(loss[0] * 100)}% → ${r0(loss[1] * 100)}%`);
}
console.log('━━ 7. 마을만 올리는 길 ━━');
{
  const t = avg({ weeks: 30, buy: 'town' }, (r) => r.log[29].net), p = avg({ weeks: 30 }, (r) => r.log[29].net);
  check('30주째 벌이는 사람·시설을 키운 쪽이 많다', p > t * 1.3, `${r0(p)} 대 마을만 ${r0(t)}`);
}
console.log('━━ 8. 구역마다 값을 하나 · 나들이 (수익 + 나들이로 는 판매) ━━');
{
  const names = Object.values(T.places).flat(2), trips = Object.keys(T.trip.mood), step = (z) => T.town[z].slice(1).map((x, i) => T.cost[z][i] / (x - T.town[z][i]));
  check('숫자표 — 구역마다 여섯 줄, 장소 이름이 안 겹치고, 나들이 장소는 자연 · 휴양에 있다', ZONES.every((z) => T.places[z].length === T.town[z].length && T.cost[z].length === T.town[z].length - 1) && new Set(names).size === names.length && trips.every((x) => [...T.places.자연, ...T.places.휴양].flat().includes(x)), `장소 ${names.length}곳 · 나들이 ${trips.length}곳`);
  check('생활 · 산업은 수익만으로 30주 안에 본전, 위 단계일수록 천천히', ['생활', '산업교통'].every((z) => step(z).every((x, i, l) => x <= 30 && (!i || x >= l[i - 1]))), ['생활', '산업교통'].map((z) => `${z} ${step(z).map(r0).join('·')}주`).join(' / '));
  for (const care of [true, false]) {
    const sold = (lv, more = {}) => avg({ weeks: 20, people: 3, buy: 'none', care, lv, ...more }, (r) => r.sold) / 20, none = sold({}, { trip: false }), start = sold({}), full = sold({ 자연: 5, 휴양: 5 });
    const back = (z) => T.cost[z].reduce((a, x) => a + x, 0) / (T.town[z][5] + sold({ [z]: 5 }) - start), b = ['자연', '휴양'].map(back);
    check(`나들이 (세 명 · ${care ? '대화' : '빨리 가기'}) — 다 열면 판매가 3~15% 늘고, 자연 · 휴양도 32주 안에 본전`, full > none * 1.03 && full < none * 1.15 && b.every((x) => x <= 32), `없이 ${r0(none)} · 전망대만 ${r0(start)} · 다 열면 ${r0(full)} · 본전 자연 ${r0(b[0])} · 휴양 ${r0(b[1])}주`);
  }
}
if (process.argv[2] === '--weeks') {
  const r = play(13, { weeks: 40 });
  for (const l of r.log) console.log(`${String(l.w).padStart(2)}주 ${l.n}명 판매 ${r0(l.inc)} 마을 ${l.town} 순 ${r0(l.net)} 소지 ${r0(l.cash)} ${l.bought.join(',')}`);
}
console.log(bad ? `\n❗ ${bad}건` : '\n모두 통과');
process.exit(bad ? 1 : 0);
}
