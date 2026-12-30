'use strict';
// 세 층 타이쿤 수치 모의실험 — 설계 docs/design-바이오로이드-세층-타이쿤.md §9.
// 숫자표(numbers.js)를 맞추는 도구다. 봇 생성기(tycoon-vars.js)도 같은 표를 읽는다 — 숫자를 고치면 둘 다 다시 돌린다.
// 실행: node 바이오로이드/balance-sim.js   (기준을 하나라도 못 넘으면 종료 코드 1)

const T = require('./numbers');   // 숫자표 — 봇 생성기와 같이 읽는다
const GOODS = Object.keys(T.goods), ZONES = Object.keys(T.town);
// 📅 한 해의 날(days.js) — 봇과 같은 표를 같은 엔진으로 센다. 0일 = 4월 2일(월). CAL.get(날) = { kind, id, big }, LEAD.get(주) = 그 주 일요일이 대목 주문의 마감인 축제
const CAL = new Map(), LEAD = new Map();
{
  const { YEAR } = require('./days'), { timeConfig } = require('../core/time'), C = require('../core/calendar'), cfg = timeConfig({ time: { start: '2187-04-02 08:00' } }), zero = Math.floor(cfg.startEpoch / 1440);
  const marks = YEAR.map((d) => ({ ...d, ...(d.kind === 'holiday' ? { skip: '일' } : {}), lead: d.lead ? { weekday: '일', count: 1 } : undefined }));
  for (const ev of C.daysIn(cfg, marks, {}, zero, zero + 365 * 6)) {
    const d = YEAR[ev.i]; ev.days.forEach((x) => { if (!CAL.has(x - zero)) CAL.set(x - zero, d); });
    if (ev.lead) LEAD.set(Math.floor((ev.lead[0] - zero) / 7), d);
  }
}
const REST = { 0: [], 1: [3], 2: [2, 5], 3: [1, 3, 5] };

function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const monthAt = (day) => { let d = (day + 92 - 1) % 365, m = 0; while (d >= DIM[m]) d -= DIM[m++]; return m; };   // 0일 = 4월 2일
const bandOf = (t) => T.sky.bands.find((b) => t >= b.lo);
const domAt = (day) => { let d = (day + 92 - 1) % 365, m = 0; while (d >= DIM[m]) d -= DIM[m++]; return d + 1; };
/** 한 주(월~일) 날씨 — 봇의 토요일 밤 굴림과 같은 규칙. wx = 그 주의 철('장마' · '가뭄' · 'snow1'~'snow3'), was = 지난주의 철 */
function skyWeek(R, w, fixed = null, wx = null, was = null) {
  const K = T.sky, W = T.wx, roll = (n) => Math.floor(R() * (2 * n + 1)) - n, P = wx === '장마' ? W.rain : wx === '가뭄' ? W.dry : null, { wet, cloudy } = P ? P.sky : K;
  if (w === 0 && fixed == null) return K.first.map(([sky, t]) => ({ sky, t, b: bandOf(t) }));
  const off = roll(K.week), m = monthAt(w * 7 - 2), mean = fixed ?? K.mean[m], snow = /^snow/.test(wx || '') ? Number(wx.slice(4)) : 0; let storm = false;
  return Array.from({ length: 7 }, (_, d) => {
    let t = mean + off + roll(K.day) + (P ? P.temp : 0); const x = R() * 100;
    let sky = x < wet ? (t <= K.snowAt ? '눈' : '비') : x < wet + cloudy ? '흐림' : '맑음';
    if (d === 0 && was !== wx && (P || was === '장마' || was === '가뭄')) sky = wx === '장마' || (!P && was === '가뭄') ? '비' : '맑음';   // 철이 들고 나는 월요일은 정해 둔다
    if (sky === '비') t += K.rainCool;
    const shut = snow > 0 && d >= (snow === 3 ? 1 : 0) && d <= (snow === 1 ? 2 : 3); if (shut) { sky = '눈'; t = Math.min(t, W.snow.temp); }
    const pour = fixed == null && !storm && d >= 1 && d <= 4 && sky === '비' && m >= 3 && m <= 9 && R() * 100 < W.storm.p[wx === '장마' ? 1 : 0]; if (pour) storm = true;
    return { sky, t, b: bandOf(t), shut, storm: pour };
  });
}
/** 주마다의 철 — 봇(weather.js의 NIGHT)과 같은 때에 같은 확률로 뽑는다. w = 그 주(월요일부터) */
function seasons(R, weeks) {
  const W = T.wx, at = {}, pick = (a, b) => a + Math.floor(R() * (b - a + 1)), put = (k, from, n) => { for (let i = 0; i < n; i++) at[from + i] = k; }; let step = '', dried = -1;
  for (let w = 0; w < weeks; w++) {
    const sat = w * 7 + 5, m = monthAt(sat) + 1, d = domAt(sat), y = Math.floor((sat + 91) / 365), due = (x, k) => m === x.month && d >= x.dom && step !== y + k, busy = at[w] === '장마' || at[w] === '가뭄';
    const go = (k, late) => put(k, w + 2 + pick(0, late), pick(...(k === '장마' ? W.rain : W.dry).weeks));
    if (!busy && due(W.dry.spring, 'a')) { step = y + 'a'; if (sat + 1 >= 60 && R() * 100 < W.dry.spring.p) { go('가뭄', W.dry.late); dried = y; } }
    else if (!busy && due(W.rain, 'b')) { step = y + 'b'; go('장마', W.rain.late); }
    else if (!busy && due(W.dry.fall, 'c')) { step = y + 'c'; if (dried !== y && R() * 100 < (sat + 1 < 200 ? W.dry.fall.first : W.dry.fall.p)) { go('가뭄', W.dry.late); dried = y; } }
    else if (m === W.snow.month && step !== y + 'd') { step = y + 'd'; const a = w + 1 + pick(0, W.snow.late); at[a] = 'snow' + pick(1, 3); if (R() * 100 < W.snow.again) at[a + pick(...W.snow.gap)] = 'snow' + pick(1, 3); }
  }
  return at;
}
const cl = (x) => Math.max(0, Math.min(100, x));
const at = (table, v) => table.find((r) => v >= r[0]);

const DISHES = Object.entries(T.dishes).map(([name, d]) => ({ ...d, name, needs: Object.entries(d.need), cost: Object.values(d.need).reduce((a, n) => a + n, 0) }));
const FEED = { name: '사료', needs: [], up: {}, need: {}, mood: 0, fill: T.fill.사료, cost: 0, feed: true };
const CROP_FOR = Object.fromEntries(Object.entries(T.pair).map(([c, g]) => [g, c])), FIELD = Object.keys(T.field.start).filter((c) => !['계란', '고기'].includes(c));
const LAST = T.skill.at.length - 1, TOP = T.skill.at[LAST];
/** 쌓인 날 → 등급 번호 */
const skillOf = (days) => { let k = LAST; while (T.skill.at[k] > days) k--; return k; };

/**
 * 한 판. opt: weeks, care, rest(0~3 | 'adapt'), pick('flex' | 품목 | 'grow' 하나씩 S까지), buy('none' | 'cheap' | 'people' | 'town'), people(시작 인원), farmer(이 인원부터 제일 지친 한 명을 밭에),
 *   town(모두 Lv5로 시작), lv(시작 시설), plain(시세·주문 없이), trip(false면 나들이 없음), who([{ likes }]), plots(고정 작물 — 구획이 더 많으면 되풀이한다), pens(우리에서 기르는 것 — '반반' · '계란' · '고기', 안 적으면 맡은 일을 보고 고른다), feedOnly(사료만), menuFor · plotFor({ 품목: 요리 · 작물 } 봇 시험과 똑같이 먹이고 심을 때), noBig(별미 없이),
 *   hard(난이도 이름이나 H의 칸을 덮는 값들), pay({ k, n } 빚부터 갚는 쪽 — 값이 k주 벌이를 넘거나 n명이 넘으면 안 사고 빚을 갚는다. 셋째까지는 늘 들인다),
 *   then({ at, ...값 } 그 주부터 운영을 바꾼다 — 막 하던 판을 되살릴 수 있나),
 *   saveFor(다음 사람 값이 몇 주 벌이 안이면 다른 것을 안 사고 모으나 — 5),
 *   chase(주문은 안 보고 시세로만 품목을 고른다), cal(false = 달력 없이 · 'plan' = 휴일이 든 주는 덜 쉬고, 축제에 지쳤으면 가고, 대목 품목은 주문이 오기 전부터 남긴다), over(휴일마다 특근),
 *   promo(홍보 담당 — 'four' 네 주에 한 주 · 'two' 격주 · 'always' 한 사람이 늘 · 'pair' 두 사람이 늘. promoFrom명부터), watch(한 주에 방송을 직접 본 날 — 반응 2점),
 *   tune({ at, mix } 첫 사람을 그 주에 재조정), apt(처음부터 이 배합의 소질), sky(false = 날씨 없이 · 'summer' · 'winter' 고정), blind(예보를 안 보고 쉬는 날을 정한다), wx(false = 철 없이 · 'idle' = 장마 · 가뭄 · 폭우에 손을 놓는다. sky를 정해 주면 철은 없다), gift({ snack, goods, like, smart } 날마다 간식 · 주마다 용품. smart = 기분 등급이 올라가는 날에만 간식)
 */
function play(seed, opt) {
  const R = rng(seed);
  const o = { weeks: 40, care: true, rest: 'adapt', pick: 'flex', buy: 'people', people: 1, farmer: 99, ...opt };
  // 난이도 — 보통이면 모두 1. q 기본 생산량, cost 시설과 마을 값, grow 배양비, order 주문 보너스, xp 숙련도에 드는 날, tired 컨디션, food 포만도, fame 명성, town 마을 수입, heat 하루 연료비 +,
  //   interest 주 이자(배열이면 식구 하나 · 둘부터), swing 품목마다 시세 폭, up · down 오르고 내리는 품목 수, weekly 시세가 일요일마다 바뀐다, grade · defect 품질 표, bad 한 주에 나쁜 사건이 올 확률
  const H = { ...T.level(typeof o.hard === 'string' ? o.hard : '보통'), ...(typeof o.hard === 'object' ? o.hard : {}) }, price = (k, i) => T.priced(T.cost[k][i], k === '사람' ? H.grow : H.cost), ill = rng(seed ^ 0x2545f491), wide = (g) => H.swing?.[g] ?? T.goods[g].swing, rate = () => (Array.isArray(H.interest) ? H.interest[Math.min(ps.length, H.interest.length) - 1] : H.interest);
  let owe = 0, relief = 0;   // 구제 대출 — 난이도를 줄 때만 센다
  let arrear = 0, seized = 0;   // 밀린 이자 · 강제 징수(collect.js)
  const ps = [];
  const join = () => ps.push({ c: T.start.condition, m: T.start.mood, s: T.full.start, down: 0, apt: o.apt || null, rest: Object.fromEntries(GOODS.map((g) => [g, 0])), sk: Object.fromEntries(GOODS.map((g) => [g, 0])), ...((o.who || [])[ps.length] || {}) });
  for (let i = 0; i < o.people; i++) join();
  const larder = { ...T.field.start };   // 재료 — 다음 주로 넘어간다
  const put = (k, n) => { larder[k] = Math.min(T.field.max, larder[k] + n); };
  let plots = [], sown = T.field.plots;   // sown = 심기로 한 차례, plots = 열린 구획에 심긴 것
  const lv = Object.fromEntries(Object.keys(T.cost).map((k) => [k, 0]));
  lv.사람 = o.people - 1;
  Object.assign(lv, o.lv || {});
  let cash = T.start.credits, debt = T.start.debt, late = 0, sold = 0, townSum = 0, faints = 0, wasted = 0, orders = 0, orderDone = 0, fame = 0, days = 0, full = 0, low = 100, ateFeed = 0, big = 0;
  const rank = () => T.fame.at.filter((x) => fame >= x).length - 1;
  let swing = Object.fromEntries(GOODS.map((g) => [g, 0])), order = null, growing = [], earn = 0, jar = 0;   // jar = 다음 사람 몫으로 아껴 둔 재료
  const fit = (p, job) => !!p.apt && T.pair[T.tank.mix[p.apt]] === job, bonus = () => Math.round((T.fame.bonus[rank()] + T.office[lv.사무실]) * H.order);
  const been = new Set(), Y = T.year, plan = o.cal === 'plan', dayAt = (w, d) => (o.cal === false ? null : CAL.get(w * 7 + d) || null), leadAt = (w) => (o.cal === false ? null : LEAD.get(w) || null), timesOf = (d) => (d ? Y.feast : 1);
  let subs = 0, promoSum = 0; const C = T.cast, upOf = () => at(C.up, subs)[1] / 100;   // 구독자 · 파는 값 덤
  // 🔓 차례로 열리는 것(unlock.js) — 방송 세트를 들여야 홍보와 방송이 돌고, 등급이 올라 제안이 와야 밀브룩에 투자한다. o.open이면 하던 판처럼 처음부터 다 열려 있다
  const KIT = T.priced(T.unlock.kit, H.cost), townOpen = () => !!o.open || rank() >= T.unlock.town; let kit = !!o.open;
  let vats = [], craftSum = 0, craftN = 0;   // 가공통 — 다음 일요일에 나올 값
  let span = 0, wait = 0;   // 이번 주문이 받은 주 수 · 남은 주 수
  let hold = {}, paidAll = 0, feasts = 0, feastDone = 0;   // hold = 대목 주문을 기다리는 재고
  const tripMood = (x) => T.trip.mood[x] + (x === '놀이공원' && lv.휴양 >= 5 ? T.trip.night : 0);
  const openTrips = () => Object.keys(T.trip.mood).filter((x) => ['자연', '휴양'].some((z) => T.places[z].slice(0, lv[z] + 1).some((l) => l.includes(x))));
  const fullness = (s) => at(T.full.at, s)[1];
  const log = [];
  const WX = o.wx === false || o.sky != null ? {} : seasons(rng(seed ^ 0x1b873593), o.weeks), idle = o.wx === 'idle', W = T.wx, seen = { 장마: 0, 가뭄: 0, 폭설: 0, 폭우: 0 };   // 철
  const S = rng(seed ^ 0x5bd1e995);   // 날씨는 따로 굴린다 — 날씨를 껐을 때 나머지 굴림이 그대로이게
  for (let w = 0; w < o.weeks; w++) {
    const sky = o.sky === false ? Array.from({ length: 7 }, () => ({ sky: '흐림', t: 20, b: bandOf(20) })) : skyWeek(S, w, o.sky === 'summer' ? T.sky.mean[6] : o.sky === 'winter' ? T.sky.mean[0] : null, WX[w], WX[w - 1]);
    const wx = /^snow/.test(WX[w] || '') ? '폭설' : WX[w] || null, extra = { 식수: wx === '가뭄' ? W.dry.price : 0, 연료: wx === '폭설' ? W.snow.price : 0 }, ready = !idle || !H.wx; if (wx) seen[wx]++;   // ready = 채비를 한다(평화에는 할 것이 없다)
    if (o.wx === false || o.sky != null) sky.forEach((x) => { x.storm = false; });
    if (o.then && w === o.then.at) Object.assign(o, o.then);
    growing = growing.filter((due) => (due <= w ? (join(), false) : true));
    if (o.plain) order = null; else if (H.weekly || w % 4 === 0) {   // 달이 바뀌면 둘 오르고 둘 내린다
      const mix = [...GOODS]; for (let k = mix.length - 1; k > 0; k--) { const x = Math.floor(R() * (k + 1)); [mix[k], mix[x]] = [mix[x], mix[k]]; }
      swing = Object.fromEntries(GOODS.map((g) => [g, mix.indexOf(g) < H.up ? wide(g) : mix.indexOf(g) < H.up + H.down ? -wide(g) : 0]));
    }
    if (!o.plain && wait <= 0) {   // 두세 주 안에 대목이 있으면 그 몫으로 — 봇의 NEWS와 같다
      const any = GOODS[Math.floor(R() * GOODS.length)], mine = w ? null : GOODS.includes(o.pick) ? o.pick : o.apt && T.pair[T.tank.mix[o.apt]], k = w ? [1, 2, 3].find((x) => leadAt(w + x - 1)) : null, feast = k ? leadAt(w + k - 1) : null;
      const g = mine || (feast?.lead.length === 1 ? feast.lead[0] : any); order = { g, left: T.goods[g].order, feast }; orders++; if (feast) feasts++; span = wait = k || T.order.every;
    }
    // 일요일 배정 — 사람마다 숙련도와 시세로 하루 벌이를 어림해 비싼 것부터 나눠 맡고, 주문 품목은 한 명이 맡는다
    const priceNow = (p, g) => { const G = T.goods[g], [, h0, mid] = at(H.grade, p.m), k = skillOf(p.sk[g]), hi = Math.min(1, h0 + T.skill.hi[k] + T.made[lv.생산실]), m = Math.min(1 - hi, mid), sp = k === LAST ? T.skill.best / 100 : 0; return hi * (sp * G.best + (1 - sp) * G.price[0]) + m * G.price[1] + (1 - hi - m) * G.price[2] + (H.weekly ? 0 : swing[g]) + (extra[g] || 0); };
    const value = (p, g) => T.goods[g].q * priceNow(p, g);
    let jobs;
    if (o.pick === 'flex') {
      const done = new Map();
      const cells = ps.flatMap((p, i) => GOODS.map((g) => ({ i, g, v: value(p, g) + (!o.chase && order && order.g === g && order.left > 0 ? bonus() * timesOf(order.feast) / span / 5 : 0) }))).sort((a, b) => b.v - a.v);
      // 다섯 품목에 한 명씩, 여섯째부터는 다시 한 바퀴 — 남는 사람을 다 우유에 붙이면 창고가 넘쳐 식구가 늘수록 손해로 보인다
      while (done.size < ps.length) { const left = new Set(GOODS); for (const c of cells) if (!done.has(c.i) && left.has(c.g)) { done.set(c.i, c.g); left.delete(c.g); } }
      jobs = ps.map((_, i) => done.get(i));
    } else if (o.pick === 'grow') {
      jobs = ps.map((p) => { const g = GOODS.find((x) => p.sk[x] < TOP) || GOODS[0]; if (o.retune && !fit(p, g)) { p.apt = Object.keys(T.tank.mix).find((m) => T.pair[T.tank.mix[m]] === g); p.tank = 3; } return g; });
    } else jobs = ps.map((_, i) => (Array.isArray(o.pick) ? o.pick[i % o.pick.length] : o.pick));
    const far = ps.length >= o.farmer ? ps.reduce((a, p, i) => (p.c < ps[a].c ? i : a), 0) : -1;
    if (far >= 0) jobs[far] = '밭일';
    // 홍보 — 늘 맡기면 끝에 들어온 사람이 전담, 가끔이면 제일 덜 버는 사람이. 방송 세트는 처음 쓸 주에 들인다
    if ((o.watch || (o.promo && ps.length >= (o.promoFrom || 1))) && !kit && cash >= KIT) { cash -= KIT; kit = true; }
    if (kit && o.promo && ps.length >= (o.promoFrom || 1) && (o.promo === 'always' || o.promo === 'pair' || w % (o.promo === 'four' ? 4 : 2) === 1)) {
      const free = ps.map((_, i) => i).filter((i) => i !== far), worth1 = (i) => (T.goods[jobs[i]] ? value(ps[i], jobs[i]) : 0);
      const list = ['always', 'pair'].includes(o.promo) ? free.reverse() : free.sort((a, b) => worth1(a) - worth1(b)); list.slice(0, o.promo === 'pair' ? 2 : 1).forEach((i) => { jobs[i] = '홍보'; });
    }
    let grown = 0, bill = 0, bags = 0, gifts = 0;
    // 예보를 보고 — 힘든 날이 많은 주엔 그만큼 지친 셈 치고 쉬는 날을 정한다
    const hard = o.blind ? 0 : sky.slice(0, 6).reduce((a, x) => a + Math.min(0, x.b.work + (x.b.work < 0 ? lv.숙소 * T.sky.shield : 0)), 0);
    const rests = ps.map((p) => (o.rest === 'adapt' ? (p.c + lv.숙소 * 7 + hard >= 80 ? 1 : p.c + hard >= 45 ? 2 : 3) : o.rest)).map((n) => (plan ? Math.max(0, n - [0, 1, 2, 3, 4, 5].filter((d) => dayAt(w, d)?.kind === 'holiday').length) : n));
    // 다음 주 재료 — 지금 맡은 일에 맞춰 사람 차례로 심는다. 목장 재료를 쓰는 일이면 든든한 콩
    const want = jobs.map((g) => CROP_FOR[g]).filter(Boolean).map((c) => (FIELD.includes(c) ? c : '콩'));
    if (o.plotFor) sown = [o.plotFor[jobs[0]]]; else if (o.plots) sown = o.plots; else if (want.length) sown = want;
    plots = Array.from({ length: T.field.open[lv.밭] }, (_, i) => sown[i % sown.length]);
    // 우리 — 꿀을 만들면 계란, 연료를 만들면 고기, 둘 다거나 둘 다 아니면 반반
    const bird = ['꿀', '연료'].map((g) => jobs.includes(g)), pen = o.pens || (bird[0] === bird[1] ? '반반' : bird[0] ? '계란' : '고기');
    const stock = Object.fromEntries(GOODS.map((g) => [g, hold[g] || { n: 0, v: 0 }])); hold = {};
    let paid = 0;
    // 이번 주 나들이 — 일요일에 한 곳을 정해 둔다. 안 가 본 곳의 덤까지 쳐서 제일 나은 곳
    const worth = (x) => tripMood(x) + (been.has(x) ? 0 : T.trip.first);
    const trip = o.trip === false ? null : openTrips().sort((a, b) => worth(b) - worth(a))[0];
    for (let d = 0; d < 7; d++) {
      const today = dayAt(w, d), off = today?.kind === 'holiday' && !o.over, over = today?.kind === 'holiday' && !!o.over;
      const fest = plan && today?.kind === 'festival' && ps.reduce((a, p) => a + p.c + p.m, 0) / ps.length < 150;
      if (off) paid += ps.length * Y.holiday.pay[rank()];
      const works = ps.map((p, i) => d < 6 && !off && !fest && p.down <= 0 && !(p.tank > 0) && (jobs[i] === '밭일' || !REST[rests[i]].includes(d)));
      // 오늘 끼니 — 요리마다 (담당 보너스 + 배를 채워 지키는 양 + 기분 − 재료값 어림)을 재서 사료보다 나은 것. 일요일은 늘 사료
      const mean = ps.reduce((a, p) => a + p.m, 0) / ps.length, weigh = mean < 80 ? 3 : 0.5, sack = T.dock[lv.하역장];
      const score = (x) => {
        let v = x.feed ? -sack * ps.length : -x.cost * ps.length * (o.thrift ?? 4);
        ps.forEach((p, i) => {
          const s1 = cl(p.s + x.fill);
          if (works[i] && T.goods[jobs[i]]) { const pr = priceNow(p, jobs[i]); v += T.goods[jobs[i]].q * pr * fullness(s1) + (x.up[jobs[i]] || 0) * pr; }
          v += (s1 - p.s) * (p.s < 78 ? 0.7 : 0.15) + (x.mood + (p.likes && x.need[p.likes] ? T.likes : 0)) * weigh;
        });
        return v;
      };
      let dish = FEED, best = score(FEED);
      if (o.menuFor) { const x = DISHES.find((k) => k.name === o.menuFor[jobs[0]]); dish = d < 6 && works[0] && x.needs.every(([g, n]) => larder[g] >= n * ps.length) ? x : FEED; }
      else if (d < 6 && !o.feedOnly) for (const x of DISHES) {
        if (x.lv > lv.부엌 || (o.noBig && x.big) || x.needs.some(([g, n]) => larder[g] < n * ps.length)) continue;
        const v = score(x);
        if (v > best) { best = v; dish = x; }
      }
      for (const [g, n] of dish.needs) larder[g] -= n * ps.length;
      if (dish.feed) { bags += ps.length; ateFeed++; }
      if (dish.big) big++;
      bags += growing.length;
      const X = sky[d], K = T.sky, bear = (n) => (n < 0 ? Math.min(0, n + lv.숙소 * K.shield) : n);
      bill += (X.sky === '비' ? 0 : (1 + X.b.water) * (wx === '가뭄' ? 1 + W.dry.water * H.wx : 1)) * (ps.length + growing.length) * T.bill.water + (X.shut ? W.snow.heat * H.wx : 0) + T.bill.power + Math.max(0, T.bill.heat[lv.보일러] + H.heat) + X.b.heat;
      const fair = (x) => { let v = tripMood(x); if (X.sky === '비' && !K.trip.warmAt.includes(x)) v = Math.floor(v * K.trip.rain); if (X.sky === '맑음') v += K.trip.sun; if (X.t >= 28 && K.trip.coolAt.includes(x)) v += K.trip.cool; if ((X.sky === '눈' || X.t < 5) && K.trip.warmAt.includes(x)) v += K.trip.warm; return v; };
      const outing = trip && !X.shut && !(X.storm && !K.trip.warmAt.includes(trip)) ? (o.sky === false ? tripMood(trip) : fair(trip)) + (been.has(trip) ? 0 : T.trip.first) + T.garage[lv.차고] : 0;   // 그날 쉬는 사람은 같이 간다 — '처음' 덤도 다 같이
      if (X.storm) { seen.폭우++; if (H.wx) { if (idle) bags += W.storm.feed * H.wx; else bill += W.storm.prep; } }
      if (wx === '장마' && WX[w - 1] !== '장마' && d === 0 && ready && H.wx) bill += W.rain.prep.base + W.rain.prep.each * ps.length;
      let went = false;
      ps.forEach((p, i) => {
        if (o.gift) {
          const a = T.shop.간식[o.gift.snack], b = T.shop.용품[o.gift.goods], like = o.gift.like;
          const more = a ? a.mood + (like ? T.shop.like.간식.mood : 0) : 0, after = (n) => { const x = cl(p.m + n + (o.care ? T.heart.care : 0) + dish.mood); return at(T.grade, x + at(T.calm, x)[1])[1]; };
          if (a && works[i] && (!o.gift.smart || after(more) > after(0))) { gifts += a.cost; p.m = cl(p.m + a.mood + (like ? T.shop.like.간식.mood : 0)); p.s = cl(p.s + a.fill); }
          if (b && d === 2) { gifts += b.cost; p.c = cl(p.c + (b.cond || 0) + (like ? T.shop.like.용품.cond : 0)); p.m = cl(p.m + (b.mood || 0)); }
        }
        p.s = cl(p.s + dish.fill);
        const hungry = () => { low = Math.min(low, p.s); if (p.s <= 0) { p.c = cl(p.c + T.full.hungry.cond); p.m = cl(p.m + T.full.hungry.mood); } };
        if (o.care) p.m = cl(p.m + T.heart.care + T.lounge[lv.휴게실]);
        p.m = cl(p.m + dish.mood + (p.likes && dish.need[p.likes] ? T.likes : 0));
        p.m = cl(p.m + at(T.calm, p.m)[1] + (wx === '장마' && X.sky === '비' && !ready ? -W.rain.damp * H.wx : 0) + (X.shut ? W.snow.cozy : 0));
        const bad = at(H.defect, p.c)[1];   // 판정은 그날의 컨디션으로 — 밤 회복은 아래에서
        p.c = cl(p.c + T.bed[lv.숙소]);
        const idle = () => { p.s = cl(p.s - T.full.rest); hungry(); };
        if (d === 6) { p.c = cl(p.c + T.body.sunday + bear(X.b.rest)); idle(); return; }
        if (p.down > 0) { p.down--; p.c = cl(p.c + T.body.faintRest + bear(X.b.rest)); idle(); return; }
        if (p.tank > 0) { p.tank--; p.c = cl(p.c + T.body.rest + bear(X.b.rest)); p.m = cl(p.m + T.heart.rest); if (!p.tank && o.tune) p.apt = o.tune.mix; idle(); return; }   // 재조정 — 쉬는 날과 같지만 나들이는 못 간다
        if (off) { p.c = cl(p.c + Y.holiday.cond + bear(X.b.rest)); p.m = cl(p.m + Y.holiday.mood + outing + (today.big ? Y.big : 0)); went = !X.shut; idle(); return; }
        if (fest) { p.c = cl(p.c + Y.fest.cond + bear(X.b.rest) + (today.id === 'water' ? Y.water : today.id === 'snow' ? Y.snow : 0)); p.m = cl(p.m + Y.fest.mood + (today.id === 'harvest' ? Y.harvest : 0)); idle(); return; }
        if (!works[i]) { p.c = cl(p.c + T.body.rest + bear(X.b.rest)); p.m = cl(p.m + T.heart.rest + outing); if (outing) went = true; idle(); return; }
        if (jobs[i] === '밭일') { plots.forEach((k, at) => { const n = plots.length; if ((((at - (d + 1) * T.farm.walk) % n) + n) % n < T.farm.walk) put(k, T.farm.food); }); put('계란', T.farm.egg); if (lv.목장) put('고기', T.farm.meat); grown += T.farm.feed + (X.sky === '맑음' && o.sky !== false ? K.sunFeed : 0); p.c = cl(p.c + T.farm.body + bear(X.b.work + X.b.farm)); p.m = cl(p.m + T.farm.heart + T.bath[lv.욕실]); p.s = cl(p.s - T.full.farm); hungry(); return; }
        if (jobs[i] === '홍보') { subs += at(C.gain, p.m)[1] + at(C.fans, p.air || 0)[1]; p.air = (p.air || 0) + 1; if (p.m >= C.fine) fame += H.fame; p.c = cl(p.c - Math.round(C.tired * H.tired) + bear(X.b.work)); p.m = cl(p.m + T.heart.work + T.bath[lv.욕실] + (today?.kind === 'festival' ? Y.fest.stay : 0)); p.s = cl(p.s - Math.round(C.food * H.food)); hungry(); if (p.c <= 0) { p.down = T.body.faintDays; p.m = cl(p.m + T.heart.faint); faints++; } return; }
        const job = jobs[i], g = T.goods[job], s = stock[job], part = fullness(p.s);
        days++; full += part;
        if (R() < bad) p.m = cl(p.m + T.heart.defect);
        else {
          const k0 = skillOf(p.sk[job]), [, hi0, mid] = at(H.grade, p.m), hi = Math.min(1, hi0 + T.skill.hi[k0] + T.made[lv.생산실]), x = R(), k = x < hi ? 0 : x < hi + mid ? 1 : 2;
          if (k === 0) fame += T.fame.fine * H.fame;
          const price = k === 0 && k0 === LAST && R() * 100 < T.skill.best ? g.best : g.price[k];
          if (H.q !== 1) p.rest[job] += (g.q * H.q + g.refine[lv.정제실] + (dish.up[job] || 0)) * part;   // 줄어든 몫의 우수리는 다음 날로 — 술처럼 하루 네 병인 품목만 덜 깎이거나 더 깎이지 않게
          const all = H.q !== 1 ? Math.floor(p.rest[job]) : Math.max(0, Math.floor((g.q + g.refine[lv.정제실] + (dish.up[job] || 0)) * part + 0.5)), kept = Math.max(0, Math.min(all, g.store[lv.창고] - s.n));
          p.rest[job] -= H.q !== 1 ? all : 0; s.n += kept; s.v += kept * (price + (H.weekly ? 0 : swing[job]) + (extra[job] || 0)); wasted += all - kept;
          p.sk[job] = Math.min(TOP, p.sk[job] + (fit(p, job) ? T.skill.fast : 1) / H.xp);
        }
        p.c = cl(p.c - Math.round(g.tired * H.tired) + bear(X.b.work)); p.m = cl(p.m + T.heart.work + T.bath[lv.욕실] + (over ? (today.id === 'charter' ? Y.over.charter : Y.over.mood) : today?.kind === 'festival' ? Y.fest.stay : 0)); p.s = cl(p.s - Math.round(g.food * H.food)); hungry();
        if (p.c <= 0) { p.down = T.body.faintDays; p.m = cl(p.m + T.heart.faint); faints++; }
      });
      if (went && trip) been.add(trip);
    }
    // 토요일 밤 거두기 — 다음 주 식단의 재료다 (마감일 뒤에 넣어도 일요일엔 요리를 안 해 같다)
    // 장마는 낮은 앞 구획만 조금 덜, 가뭄은 모두 절반 — 물을 대면 그대로(창고의 식수가 있으면 그것으로, 없으면 급수차)
    let grew = T.field.grow[lv.밭]; const wet = wx === '장마' ? Math.max(1, grew - W.rain.soak * H.wx) : null;
    if (wx === '가뭄' && H.wx) { const dry = Math.max(1, Math.floor(grew * Math.max(0, 1 - (1 - W.dry.keep) * H.wx))), lost = (grew - dry) * plots.length, s = stock.식수; if (idle) grew = dry; else if (s.n >= lost * W.dry.pour) { s.v -= s.v * lost * W.dry.pour / Math.max(1, s.n); s.n -= lost * W.dry.pour; } else bill += lost * W.dry.truck; }
    plots.forEach((k, at) => put(k, wet != null && at < T.field.low ? wet : grew));
    put('계란', T.ranch.hen + lv.목장 * T.ranch.each * (pen === '계란' ? 1 : pen === '고기' ? 0 : 0.5)); put('고기', lv.목장 * T.ranch.each * (pen === '고기' ? 1 : pen === '계란' ? 0 : 0.5));
    // 일요일 정산 — 판매 · 주문 · 마을 → 이자 → 살림(사료 · 공과금) → 투자
    // 대목 — 미리 보는 쪽은 주문이 오기 전부터 그 품목을 주문량만큼 안 팔고 남긴다. 셋이 넘으면 안 남겨도 다 채운다
    const soon = plan && ps.length < 3 && !order?.feast ? [1, 2, 3, 4].map((k) => leadAt(w + k)).find(Boolean) : null;
    if (soon?.lead.length === 1) for (const g of soon.lead) { const s = stock[g], n = Math.min(s.n, T.goods[g].order); if (n > 0 && !(order && order.g === g && order.left > 0)) { const v = s.v * n / s.n; hold[g] = { n, v }; s.n -= n; s.v -= v; } }
    // 가공실 — 지난 일요일에 넣은 것이 나왔다. 주문 몫을 남기고, 지금 파는 것보다 많이 남는 것부터 채운다(같은 것은 한 통만)
    const crafted = vats.reduce((a, x) => a + x, 0); craftSum += crafted; craftN += vats.length; vats = [];
    if (o.craft !== false && lv.가공실 && cash > 200) for (const used = new Set(); vats.length < T.craft.vats[lv.가공실];) {
      let best = null;
      for (const [name, x] of Object.entries(T.craft.goods)) {
        const s = stock[x.from], spare = s.n - (order && order.g === x.from ? Math.max(0, order.left) : 0); if (x.lv > lv.가공실 || used.has(name) || spare < x.need) continue;
        const each = s.v / s.n, off = swing[x.from] || 0, plain = (H.weekly ? each : each - off - (extra[x.from] || 0)) * x.need, now = (H.weekly ? each + off : each) * x.need, gain = plain * x.up - now;
        if (gain > 0 && (!best || gain > best.gain)) best = { name, x, s, gain, take: each * x.need, val: plain * x.up };
      }
      if (!best) break;
      used.add(best.name); best.s.n -= best.x.need; best.s.v -= best.take; vats.push(best.val);
    }
    // 일요일 시세(지옥) — 그날 아침에야 안다. 내렸으면 창고가 6할 차기 전에는 안 팔고 둔다
    if (H.weekly) for (const g of GOODS) { const s = stock[g], keepIt = swing[g] < 0 && s.n > 0 && s.n < T.goods[g].store[lv.창고] * 0.6 && !(order && order.g === g && order.left > 0) && cash > 300; if (keepIt) { hold[g] = { n: s.n, v: s.v }; s.n = 0; s.v = 0; } else s.v += s.n * swing[g]; }
    const mix = Object.fromEntries(GOODS.map((g) => [g, Math.max(0, stock[g].v)]));   // 품목마다 판 값 — 행성 시장이 견준다
    let inc = GOODS.reduce((a, g) => a + stock[g].v, 0) + crafted;
    if (kit && (o.promo || o.watch)) { const more = Math.max(0, inc) * upOf(); inc += more; promoSum += more; subs += (o.watch || 0) * 2 * C.fun; subs -= Math.round(subs * C.fade); }
    if (order && order.left > 0) { if (order.feast) inc += Math.min(order.left, stock[order.g].n) * Math.max(0, -swing[order.g]); order.left -= stock[order.g].n; if (order.left <= 0) { inc += bonus() * timesOf(order.feast); fame += T.fame.order * H.fame; orderDone++; if (order.feast) feastDone++; } }
    wait--;
    const town = Math.round(ZONES.reduce((a, z) => a + T.town[z][o.town ? 5 : lv[z]], 0) * H.town);
    // 나쁜 사건 — 재고 하나의 3할 · 수리비 · 모두 컨디션 · 모두 기분
    if (H.bad && ill() < H.bad) { const x = ill(); if (x < 0.3) inc -= Math.max(0, stock[GOODS[Math.floor(ill() * GOODS.length)]].v * 0.3); else if (x < 0.55) bill += 20 + 15 * ps.length; else if (x < 0.8) ps.forEach((p) => { p.c = cl(p.c - 12); }); else ps.forEach((p) => { p.m = cl(p.m - 10); }); }
    const live = Math.max(0, bags + T.ranch.feed[lv.목장] - grown) * T.dock[lv.하역장] + bill;   // 농장에서 거둔 사료는 먹는 만큼만 값을 한다
    const due = w < T.start.free ? 0 : Math.round(debt * rate());   // 첫 달은 이자가 없다
    sold += inc; townSum += town; cash += inc + town + paid; paidAll += paid;
    if (cash >= due + arrear) { cash -= due + arrear; arrear = 0; }
    else if (arrear) { const all = due + arrear; cash -= all + Math.round(all * T.collect.fee); arrear = 0; late++; seized++; }   // 두 주째 — 수수료를 얹어 거둬 간다. 모자라면 마이너스
    else { arrear = due; late++; }
    if (o.hard && cash < live) { relief++; owe += Math.round((live - Math.max(cash, 0)) * 1.5); }   // 살림을 못 사는 주 — 외상으로 받고 얹어 갚는다. 갚기 전에는 투자를 못 한다
    cash = Math.min(cash, Math.max(0, cash - live - gifts));   // 살림은 있는 돈까지만 — 마이너스는 팔아서 메울 때까지 남는다
    if (owe > 0 && cash > 0) { const x = Math.min(owe, cash); owe -= x; cash -= x; }
    const next = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length && (townOpen() || !ZONES.includes(k))).map((k) => [k, price(k, lv[k])]);
    const keep = live + due, bought = [];
    const net = inc + town + paid - due - live - gifts;
    // 다음 사람 몫의 재료 — 두 주 안에 살 수 있겠으면 제일 많은 재료를 먼저 떼어 둔다(요리에 덜 쓴다)
    const need = T.tank.need.grow[lv.배양조];
    if (o.buy === 'people' || o.buy === 'cheap') { const c = lv.사람 < T.cost.사람.length && price('사람', lv.사람); if (c && cash + 2 * Math.max(net, 0) >= c) for (const k of Object.keys(larder).sort((a, b) => larder[b] - larder[a])) { const n = Math.max(0, Math.min(larder[k], need - jar)); larder[k] -= n; jar += n; } }
    const cheapest = next.length ? Math.min(...next.map((x) => x[1])) : 0;
    let saving = false;
    if (o.buy !== 'none' && owe <= 0) {
      for (;;) {
        let c = Object.keys(T.cost).filter((k) => lv[k] < T.cost[k].length).map((k) => [k, price(k, lv[k])]).filter((x) => !o.pay || (x[0] === '사람' ? lv.사람 + 1 < o.pay.n && (lv.사람 < 2 || x[1] <= o.pay.k * Math.max(net, 60)) : x[1] <= o.pay.k * Math.max(net, 60))).sort((a, b) => a[1] - b[1]);
        saving = c.length > 0;
        const ready = jar >= need && !growing.length;   // 재료가 모이고 탱크가 비어야 사람을 들인다
        if (o.buy === 'town') c = c.filter((x) => ZONES.includes(x[0]));
        if (!townOpen()) c = c.filter((x) => !ZONES.includes(x[0]));   // 투자 제안이 오기 전
        // 사람 먼저 — 다음 사람 값이 네 주 벌이 안이면 모은다
        if (o.buy === 'people') { const p = c.find((x) => x[0] === '사람'); if (p && p[1] <= Math.max(price('사람', 0), (o.saveFor ?? 5) * net)) { c = [p]; if (!ready) break; } }   // 돈이 닿으면 재료가 모일 때까지 기다린다
        if (!ready) c = c.filter((x) => x[0] !== '사람');
        const pick = c.find((x) => cash - x[1] >= keep * 0.5);
        if (!pick) break;
        cash -= pick[1]; lv[pick[0]]++; bought.push(pick[0]);
        if (pick[0] === '사람') { growing.push(w + 1 + T.tank.grow / 7); jar = 0; }
      }
      if ((!next.length || (o.pay && (!saving || cash - keep >= debt))) && debt > 0 && cash > keep) { const x = Math.min(debt, cash - keep); debt -= x; cash -= x; }
    }
    earn += net;
    if (o.tune && o.tune.at === w) { ps[0].tank = 3; const k = T.tank.mix[o.tune.mix]; larder[k] = Math.max(0, larder[k] - T.tank.need.tune[lv.배양조]); }   // 월 · 화 · 수
    log.push({ mix, wx, w: w + 1, inc, relief, late, town, net, live, cheapest, bought, n: ps.length, debt, cash, fame, rank: rank(), orders, orderDone, s: ps[0].s, sk: Object.values(ps[0].sk).map(skillOf) });
    if (o.stop && debt <= 0) break;
  }
  return { subs, promoSum, seen, craftSum, craftN, relief, seized, paid: paidAll, feasts, feastDone, earn, cash, debt, late, sold, townSum, faints, wasted, orders, orderDone, log, lv, c: ps[0].c, m: ps[0].m, part: full / Math.max(1, days), low, feedDays: ateFeed / o.weeks, big: big / o.weeks };
}

/**
 * 🪐 완납한 뒤의 행성 시장(planet.js) — play가 남긴 주마다의 판매와 소지금에 지점 · 판촉 · 보너스를 얹는다. c = 완납한 주의 자리, n = 식구 수.
 * style: promo(판촉), travel(축제마다 다 같이 · 틈틈이 둘이서), sign(축제 간판까지). 뱃삯과 간판 값은 numbers.js의 voyage 그대로다. 지점은 앞의 지역부터, 상한에 닿으면 올린다.
 */
const NEXT = { fare: Object.values(T.voyage.fare), sign: Object.keys(T.voyage.fare).map((k) => T.voyage.fest.sign[k]), up: T.voyage.fest.up, fest: [[9, 0], [14, 1], [20, 3], [34, 4], [46, 2]] };   // fest [3월 말부터 센 주, 지역]
function planet(log, c, n, style, seed) {
  const P = T.planet, L = require('./planet').REGIONS, R = rng(seed), sh = L.map(() => 0), lv = L.map(() => 0), seals = L.map(() => 0), spent = { branch: 0, promo: 0, trip: 0, sign: 0 }, seen = new Set(), at = {}, r = { first: 999, done: 999, tour: 999 };
  let cash = log[c].cash, low = Infinity; const pay = (k, x) => { cash -= x; spent[k] += x; }, open = (i) => i === 0 || sh[i - 1] >= P.open, goal = (i) => Math.floor(sh[i] / P.step);
  const FAR = T.fame.far, farOf = (w) => (style.plain ? 0 : Math.max(0, T.fame.at.filter((x) => log[w].fame >= x).length - FAR.from)), cut = (x, w) => Math.round(x * (100 - (farOf(w) ? FAR.off[farOf(w) - 1] : 0)) / 100);   // plain — 이름값 없이(견줄 때)
  for (let k = P.wait / 7; log[c + k]; k++) {
    cash += log[c + k].cash - log[c + k - 1].cash;
    for (let i = 0; i < 5; i++) if (open(i) && lv[i] < 3 && sh[i] >= lv[i] * P.step && cash - cut(L[i].cost[lv[i]], c + k) >= 3000) { pay('branch', cut(L[i].cost[lv[i]], c + k)); lv[i]++; }
    const mix = log[c + k].mix, all = GOODS.reduce((a, g) => a + mix[g], 0), room = (i) => lv[i] * P.step - sh[i], f = L.findIndex((_, i) => open(i) && room(i) > 0), [fee, more] = P.promo[style.promo || '없음'];
    L.forEach((x, i) => { const mine = x.goods.reduce((a, g) => a + mix[g], 0); if (!open(i) || room(i) <= 0 || mine <= 0) return; const part = mine / all; let up = part > P.gain[0][0] ? P.gain[0][1] : part >= P.gain[1][0] ? P.gain[1][1] : P.gain[2][1]; if (i === f) { up *= P.focus; if (fee && cash > fee + 1000) { pay('promo', fee); up += more; } if (farOf(c + k)) up += FAR.pull[farOf(c + k) - 1]; } sh[i] = Math.min(lv[i] * P.step, sh[i] + up); });
    const prey = L.map((_, i) => i).filter((i) => sh[i] > goal(i) * P.step); if (prey.length && R() < 1 / P.rival.every) { const i = prey[Math.floor(R() * prey.length)]; sh[i] = Math.max(goal(i) * P.step, sh[i] - P.rival.down); }
    L.forEach((x, i) => { if (goal(i)) cash += x.pay[goal(i) - 1]; });
    const fest = NEXT.fest.find(([w]) => w === k % 52);
    if (style.travel && fest) { const i = fest[1], cost = NEXT.fare[i] * (n + 1), sign = cut(Math.round(NEXT.sign[i] * NEXT.up ** seals[i]), c + k); if (sh[i] >= P.open && cash > cost + 2000) { pay('trip', cost); seen.add(i); if (style.sign && cash > sign + 5000) { pay('sign', sign); seals[i]++; sh[i] = Math.min(lv[i] * P.step, sh[i] + T.voyage.fest.share); } } }
    else if (style.travel && k % 52 % style.travel === 3) { const i = [4, 3, 2, 1, 0].find((x) => sh[x] >= P.open && cash > NEXT.fare[x] * 2 + 2000); if (i != null) pay('trip', NEXT.fare[i] * 2); }
    if (r.first > k && sh[0] >= P.open) r.first = k; if (r.done > k && sh.every((x) => x >= P.step * 3)) r.done = k; if (r.tour > k && seen.size === 5) r.tour = k;
    low = Math.min(low, cash); if (k % 52 === 0) at[k / 52] = { cash, ...spent };
  }
  return { ...r, low, at };
}

module.exports = { play, planet, skillOf, seasons, skyWeek, rng };
if (require.main === module) report();

/** 구역마다 따로 띄워 나란히 돌린다(6개씩) — 출력은 차례대로. SIM_PART = 이 프로세스가 맡은 구역 */
function report() {
  const N = 400, r0 = (x) => Math.round(x);
  const kept = new Map();   // 같은 조건은 한 번만 굴린다
  const runs = (opt) => { const k = JSON.stringify(opt); if (!kept.has(k)) kept.set(k, Array.from({ length: N }, (_, i) => play(i * 7919 + 13, opt))); return kept.get(k); };
  const avg = (opt, f) => runs(opt).reduce((a, r) => a + f(r), 0) / N;
  const med = (opt, f) => { const a = runs(opt).map(f); a.sort((x, y) => x - y); return { lo: a[Math.floor(N * 0.1)], mid: a[N >> 1], hi: a[Math.floor(N * 0.9)] }; };
  let bad = 0;
  const check = (name, ok, got) => { if (!ok) bad++; console.log(`  ${ok ? '✓' : '❗'} ${name} → ${got}`); };
  const first = (r, f) => (r.log.find(f) || { w: 999 }).w, all = (k) => T.cost[k].reduce((a, x) => a + x, 0);
  const sold = (r) => r.sold, earn = (r) => r.earn;

  const PARTS = [
    ['1. 돌봄 대 혹사 (한 명 · 10주 판매 수입 · 투자 없음)', () => {
      const run = (rest, care) => { const o = { weeks: 10, rest, care, buy: 'none' }; return { sold: avg(o, sold), one: avg({ ...o, weeks: 1 }, sold), f: avg(o, (r) => r.faints) }; };
      const res = {};
      for (const care of [true, false]) for (const rest of [0, 1, 2, 3]) { const x = res[rest + '' + care] = run(rest, care); console.log(`    휴식 ${rest}일 · 돌봄 ${care ? '○' : '×'}  첫 주 ${r0(x.one)} · 10주 ${r0(x.sold)} · 쓰러짐 ${x.f.toFixed(1)}`); }
      const best = res['2true'].sold, abuse = Math.max(res['0true'].sold, res['0false'].sold), lazy = res['2false'].sold;
      check('이틀 쉬고 돌보면 안 쉬는 것보다 10주 수입이 3할 넘게 많다', best > abuse * 1.3, r0(best) + ' 대 ' + r0(abuse));
      check('돌봄(대화)이 소소하게 낫다 — 5~15% (사용자: "소소한 어드벤티지")', best > lazy * 1.05 && best < lazy * 1.15, r0(best) + ' 대 ' + r0(lazy));
      check('첫 주만은 무리하는 쪽이 앞선다', res['0true'].one > res['2true'].one, r0(res['0true'].one) + ' 대 ' + r0(res['2true'].one));
    }],
    ['2. 살림 (한 명 · 투자 없음 · 10주)', () => {
      const o = { weeks: 10, buy: 'none' }, c = med(o, (r) => r.cash), l = avg(o, (r) => r.late);
      check('이자와 공과금을 내고도 돈이 는다', c.lo > T.start.credits, T.start.credits + ' → 중앙 ' + r0(c.mid) + ' (하위 10% ' + r0(c.lo) + ') · 연체 ' + l.toFixed(2));
      const h = { ...o, rest: 0, care: false }, x = med(h, (r) => r.cash), xl = avg(h, (r) => r.late);
      // 이자 없는 첫 달은 누구나 모은다 — 이자를 내기 시작한 뒤 여섯 주로 견준다
      const later = (r) => r.cash - r.log[T.start.free - 1].cash, cc = med(o, later).mid, xx = med(h, later).mid;
      check('첫 달이 지나면, 혹사하는 쪽은 돌보는 쪽의 5분의 1도 못 모은다', xx < cc * 0.2 || xl >= 1, '여섯 주에 ' + r0(xx) + ' 대 ' + r0(cc) + ' · 연체 ' + xl.toFixed(1));
    }],
    ['2-1. 포만도', () => {
      const one = { weeks: 10, buy: 'none', rest: 2 };
      check('혼자면 밭과 암탉만으로 양을 지킨다 (10주)', GOODS.every((pick) => avg({ ...one, pick }, (r) => r.part) > 0.93), GOODS.map((pick) => pick + ' ' + r0(100 * avg({ ...one, pick }, (r) => r.part)) + '%').join(' · '));
      const a = avg(one, earn), b = avg({ ...one, feedOnly: true }, earn), q = avg({ ...one, feedOnly: true }, (r) => r.part);
      check('사료만 먹이면 뚜렷하게 덜 번다', b < a * 0.6, r0(b) + ' 대 ' + r0(a) + ' (양 ' + r0(q * 100) + '%)');
      const two = { weeks: 16, people: 2, buy: 'none' }, p0 = avg(two, (r) => r.part), p1 = avg({ ...two, lv: { 밭: 1 } }, (r) => r.part);
      check('둘이면 밭을 한 단계 올려야 양을 지킨다', p1 > 0.93 && p1 > p0, '밭 그대로 ' + r0(p0 * 100) + '% → Lv1 ' + r0(p1 * 100) + '%');
      const three = { weeks: 16, people: 3, buy: 'none', lv: { 밭: 2, 목장: 1, 부엌: 1 } }, t = avg(three, (r) => r.part);
      check('셋이면 밭 Lv2와 닭으로 지킨다', t > 0.93, r0(t * 100) + '% · 한 주에 사료 먹는 날 ' + avg(three, (r) => r.feedDays).toFixed(1));
    }],
    ['3. 합류 (사람 먼저 모으는 운영)', () => {
      const [a, b, c] = [2, 3, 4].map((n) => med({ weeks: 60 }, (r) => first(r, (l) => l.n >= n)));
      check('두 번째 5~8주', a.mid >= 5 && a.mid <= 8 && a.hi <= 10, a.lo + '~' + a.hi + '주 (중앙 ' + a.mid + ')');
      check('세 번째 · 네 번째도 닿는다 (네 번째 24주 안)', c.hi <= 24, '세 번째 ' + b.lo + '~' + b.hi + ' (중앙 ' + b.mid + ') · 네 번째 ' + c.lo + '~' + c.hi + ' (중앙 ' + c.mid + ')');
      const town = ZONES.reduce((x, z) => x + T.town[z][5], 0), end = avg({ weeks: 60 }, (r) => r.log.slice(-10).reduce((x, l) => x + l.inc, 0) / 10);
      const need = r0(T.start.debt * T.interest) + 7 * (4 * (T.living.feed + T.bill.water) + T.bill.power);
      check('마을 끝까지 = 이자 + 네 명 생활비의 0.9~1.3배', town >= need * 0.9 && town <= need * 1.3, '주 ' + town + ' 대 고정비 ' + need);
      check('그래도 정제소 후반 수입의 3분의 1 아래', town < end / 3, '주 ' + town + ' 대 정제소 ' + r0(end));
    }],
    ...['cheap', 'people'].map((buy) => ['5. 허들 — ' + (buy === 'cheap' ? '싼 것부터' : '사람부터') + ' (가장 싼 다음 투자까지 몇 주 벌이인가)', () => {
      const worst = (from, to) => med({ weeks: 100, buy }, (r) => { let m = 0, run = 0; for (const l of r.log.slice(from, to)) { if (!l.cheapest) break; run = l.bought.length ? 0 : run + 1; m = Math.max(m, run); } return m; });
      const a = worst(0, 12), b = worst(12, 60), done = med({ weeks: 100, buy }, (r) => first(r, (l) => !l.cheapest)), clear = med({ weeks: 100, buy }, (r) => first(r, (l) => l.debt <= 0)), lim = buy === 'cheap' ? 3 : 7;   // 사람 먼저 운영은 일부러 모으는 주가 있다
      check('아무것도 못 산 연속 주 ' + lim + ' 이하', a.hi <= lim && b.hi <= 3, '첫 12주 ' + a.mid + '(나쁘면 ' + a.hi + ') · 그 뒤 ' + b.mid + '(나쁘면 ' + b.hi + ')');
      check('다 짓기 30~65주, 완납 35~70주', done.mid >= 30 && done.mid <= 65 && clear.mid >= 35 && clear.mid <= 70, '다 짓기 ' + done.mid + '주 · 완납 ' + clear.mid + '주');
    }]),
    ['6. 품목 · 주문', () => {
      const line = (s) => Object.entries(s).map(([k, v]) => (k === 'flex' ? '바꿔 가며' : k) + ' ' + r0(v)).join(' · ');
      const base = { weeks: 12, buy: 'none' }, best = (g, more = {}) => Math.max(...[1, 2, 'adapt'].map((rest) => avg({ ...base, rest, pick: g, ...more }, sold)));
      const one = Object.fromEntries([...GOODS, 'flex'].map((g) => [g, best(g)])), solo = GOODS.map((g) => one[g]);
      check('한 명 — 다섯 품목의 벌이 차이가 1할 안', Math.max(...solo) < Math.min(...solo) * 1.1, line(one));
      check('한 명 — 시세 · 주문 따라 바꾸는 쪽이 한 품목만보다 낫다', one.flex > Math.max(...solo) * 1.03, line(one));
      const three = Object.fromEntries([...GOODS, 'flex'].map((g) => [g, avg({ ...base, people: 3, pick: g, lv: { 밭: 2, 목장: 1 } }, sold)]));
      check('세 명 — 나눠 맡는 쪽이 낫다', three.flex > Math.max(...GOODS.map((g) => three[g])) * 1.1, line(three));
      const lv = { 창고: 3, 정제실: 3, 부엌: 3, 숙소: 3, 밭: 3, 목장: 3 }, big = Object.fromEntries([...GOODS, 'flex'].map((g) => [g, avg({ ...base, people: 3, pick: g, lv }, sold)]));
      check('시설을 다 올린 세 명 — 그래도 한 품목 몰기가 정답이 아니다', big.flex > Math.max(...GOODS.map((g) => big[g])), line(big));
      const d = avg({ ...base, people: 2, lv: { 밭: 1 } }, (r) => r.orderDone / r.orders);
      check('두 명이면 주문을 셋에 하나 넘게 채운다', d > 0.35 && d < 0.98, r0(d * 100) + '%');
    }],
    ['6-0. 명성과 등급 (사람 먼저 모으는 운영)', () => {
      const last = T.fame.far.from - 1, LONG = 200, when = (k, opt = {}) => med({ weeks: 60, ...opt }, (r) => first(r, (l) => l.rank >= k));
      const at = T.fame.at.slice(1, last + 1).map((_, i) => when(i + 1)), slow = when(1, { care: false });
      check('둘째 등급은 10주 안, 1부의 끝 등급은 30~45주', at[0].mid <= 10 && slow.mid <= 13 && at[last - 1].mid >= 30 && at[last - 1].mid <= 45, at.map((x, i) => T.fame.names[i + 1] + ' ' + x.mid + '주').join(' · ') + ' (대화 없이 첫 승급 ' + slow.mid + '주)');
      // 뒤의 세 등급(rev 61) — 갈수록 멀다. 첫째는 완납 앞뒤, 마지막은 2부의 한가운데
      const far = T.fame.at.slice(last + 1).map((_, i) => med({ weeks: LONG }, (r) => first(r, (l) => l.rank >= last + 1 + i))), gap = [far[0].mid - at[last - 1].mid, far[1].mid - far[0].mid, far[2].mid - far[1].mid];
      check('뒤의 세 등급은 갈수록 멀다 — 40~55주 · 60~90주 · 95~150주', far[0].mid >= 40 && far[0].mid <= 55 && far[1].mid >= 60 && far[1].mid <= 90 && far[2].mid >= 95 && far[2].mid <= 150 && gap[0] < gap[1] && gap[1] < gap[2], far.map((x, i) => T.fame.names[last + 1 + i] + ' ' + x.mid + '주').join(' · '));
      // 등급마다 그 등급에 머문 주의 판매 수입 대비 — 보너스는 두 주에 한 번이라 반으로 센다
      const share = T.fame.bonus.map((b, k) => { let inc = 0, n = 0; for (const r of runs({ weeks: LONG })) for (const l of r.log) if (l.rank === k) { inc += l.inc; n++; } return b / T.order.every / (inc / n); });
      check('주문 보너스가 어느 등급에서나 주 벌이의 8~18% — 갈수록 묻히지 않는다', share.every((x) => x > 0.08 && x < 0.18), share.map((x) => r0(x * 100) + '%').join(' · '));
    }],
    ['6-1. 숙련도', () => {
      const S = T.skill.at.length - 1, o = { weeks: 110, buy: 'none', lv: { 밭: 1, 목장: 1, 숙소: 2 } };
      const one = med({ ...o, pick: '우유' }, (r) => first(r, (l) => l.sk[0] >= S)), all5 = med({ ...o, pick: 'grow' }, (r) => first(r, (l) => l.sk.every((x) => x >= S))), fast = med({ ...o, pick: 'grow', retune: true }, (r) => first(r, (l) => l.sk.every((x) => x >= S)));
      check('한 품목 S까지 14~20주', one.mid >= 14 && one.mid <= 20, one.lo + '~' + one.hi + '주');
      check('SSSSS까지 50~95주 — 재조정으로 소질을 바꿔 가며 키우면 훨씬 빠르다', fast.mid >= 50 && all5.mid <= 95 && fast.mid < all5.mid * 0.85, '재조정 ' + fast.mid + '주 · 그냥 ' + all5.mid + '주');
      const last = (r) => r.log.slice(-6).reduce((a, l) => a + l.inc, 0), late = avg({ weeks: 30, buy: 'none', pick: '우유', plain: true }, last), early = avg({ weeks: 12, buy: 'none', pick: '우유', plain: true }, (r) => r.log.slice(0, 6).reduce((a, l) => a + l.inc, 0));
      check('S가 되면 처음보다 한 주 벌이가 15~35% 는다', late > early * 1.15 && late < early * 1.35, r0(early / 6) + ' → ' + r0(late / 6));
      const gain = (weeks) => avg({ weeks, buy: 'none', pick: '우유', tune: { at: 0, mix: '단백' } }, earn) - avg({ weeks, buy: 'none', pick: '우유' }, earn), g = [4, 24].map(gain);
      check('재조정(사흘 쉬고 소질) — 처음엔 손해, 24주면 본전 언저리를 넘는다', g[0] < 0 && g[1] > g[0], g.map(r0).join(' → '));
    }],
    ['6-2. 밭일 담당 (벌이 − 생활비 − 이자, 16주)', () => {
      for (const [people, lv, say, ok] of [
        [1, {}, '밭에만 보내면 손해', (k) => k < 0.8], [2, {}, '품목에 붙이는 쪽이 낫거나 비슷하다', (k) => k > 0.55 && k < 1.15],
        [3, { 밭: 1 }, '밭이 작을 땐 지친 한 명씩 돌아가며 보내는 쪽이 비슷하다', (k) => k > 0.9], [3, { 밭: 3, 목장: 2 }, '밭과 목장을 키우면 안 보내도 된다', (k) => k < 1]]) {
        const no = avg({ weeks: 16, people, buy: 'none', lv }, earn), yes = avg({ weeks: 16, people, buy: 'none', farmer: 1, lv }, earn), k = yes / no;
        check(people + '명 — ' + say, ok(k), '안 보냄 ' + r0(no) + ' · 보냄 ' + r0(yes));
      }
    }],
    ['6-3. 시설마다 값을 하나 (세 명 · 20주, 비용 ÷ 늘어난 주 벌이)', () => {
      const base = { 부엌: 1, 밭: 1, 창고: 1 }, wk = (lv, care = false, people = 3) => avg({ weeks: 20, people, buy: 'none', care, lv }, earn) / 20, b0 = wk(base), b1 = wk(base, true);   // 어느 정도 갖춘 공장에서 하나만 더 올려 본다
      for (const k of ['정제실', '밭', '목장', '보일러']) { const cost = T.cost[k].slice(base[k] || 0).reduce((a, x) => a + x, 0), up = wk({ ...base, [k]: T.cost[k].length }) - b0; check(k + ' 끝까지 40주 안에 본전', up > 0 && cost / up <= 40, '주 +' + r0(up) + 'cr · ' + r0(cost / up) + '주'); }
      // 휴게실은 대화한 날에만 붙으니 대화하는 판으로 잰다. 배양조는 벌이가 아니라 시간을 아끼는 시설이라 안 잰다
      const back = (k) => all(k) / (wk({ ...base, [k]: 3 }, true) - b1), fresh = ['욕실', '휴게실', '생산실', '사무실', '차고', '하역장'].map((k) => [k, back(k)]);
      check('욕실 · 휴게실 · 생산실 · 사무실 · 차고 · 하역장 (대화하며) — 저마다 45주 안에 본전', fresh.every(([, x]) => x > 0 && x <= 45), fresh.map(([k, x]) => k + ' ' + r0(x) + '주').join(' · '));
      const bed = [true, false].map((care) => all('숙소') / (wk({ ...base, 숙소: 3 }, care) - wk(base, care)));
      check('숙소 끝까지 — 대화하면 20주 안, 빨리 가기만 해도 45주 안에 본전', bed[0] > 0 && bed[0] <= 20 && bed[1] > 0 && bed[1] <= 45, '대화 ' + r0(bed[0]) + '주 · 빨리 가기 ' + r0(bed[1]) + '주');
    }],
    ['6-3-1. 부엌과 요리 (세 명 · 20주)', () => {
      const lv = { 밭: 2, 목장: 2, 창고: 1 }, o = (k, more = {}) => ({ weeks: 20, people: 3, buy: 'none', lv: { ...lv, 부엌: k }, ...more });
      const e = [0, 1, 2, 3].map((k) => avg(o(k), earn) / 20), back = all('부엌') / (e[3] - e[0]);
      // 둘째 단계는 요리 고르기가 아직 서툴러 한 주 6cr쯤 덜 번다(판을 네 배로 늘려도 −6.1) — 허용을 거기 딱 맞춰 두면 굴림에 따라 넘나든다
      check('부엌 — 단계를 올려 손해 보는 일이 없고(한 주 1% 안) 40주 안에 본전', e.every((x, i) => !i || x > e[i - 1] * 0.99) && back > 0 && back <= 40, e.map(r0).join(' → ') + ' · ' + r0(back) + '주');
      const share = avg(o(3), (r) => r.big);
      check('별미가 늘 정답은 아니다 — 한 주 엿새 가운데 하루 넘게, 닷새 못 되게', share > 0.7 && share < 5, '한 주에 별미 ' + share.toFixed(1) + '일 · 사료 ' + avg(o(3), (r) => r.feedDays).toFixed(1) + '일');
      const rich = { 밭: 3, 목장: 3, 창고: 2, 부엌: 3 }, g3 = ['우유', '꿀', '술'];
      const yes = avg({ weeks: 16, people: 3, buy: 'none', lv: rich, pick: g3 }, earn), no = avg({ weeks: 16, people: 3, buy: 'none', lv: rich, pick: g3, noBig: true }, earn);
      check('셋이 저마다 다른 일이고 재료가 넉넉하면 별미가 이득', yes > no * 1.01, r0(yes) + ' 대 별미 없이 ' + r0(no));
    }],
    ['6-3-2. 창고 (네 명 · 정제실 Lv3)', () => {
      const st = [0, 1, 2, 3].map((n) => avg({ weeks: 20, people: 4, buy: 'none', lv: { 부엌: 1, 밭: 3, 목장: 2, 창고: n, 정제실: 3, 숙소: 3 }, pick: ['우유', '꿀', '우유', '꿀'] }, earn) / 20);
      check('둘씩 몰면 창고 단계마다 는다', st[1] > st[0] + 10 && st[2] > st[1], st.map(r0).join(' → '));
      const full = { 부엌: 1, 밭: 2, 창고: 1, 목장: 3 }, wk = (care) => avg({ weeks: 20, people: 3, buy: 'none', care, lv: full }, earn) / 20, c1 = wk(true), c0 = wk(false);
      check('목장이 있어도 대화하며 보내는 하루가 낫다', c1 > c0 * 1.04, r0(c1) + ' 대 빨리 가기 ' + r0(c0));
    }],
    ['6-3-3. 가공실 (20주 · 통마다 가장 남는 것)', () => {
      const team = { 혼자: { people: 1 }, 셋: { people: 3, lv: { 부엌: 1, 밭: 1, 창고: 1 } }, 다섯: { people: 5, lv: { 부엌: 2, 밭: 2, 창고: 2, 정제실: 2, 숙소: 2, 목장: 2 } } };
      const e = Object.fromEntries(Object.entries(team).map(([n, o]) => [n, [0, 1, 2, 3].map((k) => avg({ weeks: 20, buy: 'none', ...o, lv: { ...o.lv, 가공실: k } }, earn) / 20)]));
      check('단계를 올려 손해 보는 일이 없고, 식구가 늘수록 값을 한다 — 셋이면 45주, 다섯이면 15주 안에 본전', Object.values(e).every((l) => l.every((x, i) => !i || x >= l[i - 1] - 1)) && all('가공실') / (e.셋[3] - e.셋[0]) <= 45 && all('가공실') / (e.다섯[3] - e.다섯[0]) <= 15, Object.entries(e).map(([n, l]) => n + ' ' + l.map(r0).join('→') + ' (' + r0(all('가공실') / (l[3] - l[0])) + '주)').join(' · '));
      check('그래도 벌이의 4분의 1은 안 넘는다', Object.values(e).every((l) => l[3] < l[0] * 1.25), Object.entries(e).map(([n, l]) => n + ' +' + r0((l[3] / l[0] - 1) * 100) + '%').join(' · '));
      const clear = ['보통', '지옥'].map((hard) => [hard, ...[false, true].map((craft) => med({ weeks: 120, buy: 'people', hard, craft, pay: { k: 12, n: 8 }, stop: true }, (r) => first(r, (l) => l.debt <= 0)).mid)]);
      check('빚을 다 갚는 때를 네 주 넘게 당기지 않는다 (업적의 기한이 그대로 어렵게)', clear.every(([, a, b]) => b <= a && b >= a - 4), clear.map(([h, a, b]) => h + ' ' + a + '주 → ' + b + '주').join(' · '));
    }],
    ['6-4. 날씨 (두 명 · 12주 내내 그 철)', () => {
      // 달력 없이(cal: false) 날씨만 본다 — 명절에 쉬면 더위가 덜 드러난다
      const run = (sky, more = {}) => { const o = { weeks: 12, people: 2, buy: 'none', sky, lv: { 밭: 1 }, cal: false, ...more }; return { e: avg(o, earn) / 12, f: avg(o, (r) => r.faints) }; };
      const calm = run(false), hot = run('summer'), cold = run('winter'), blind = run('summer', { blind: true }), same = run('summer', { rest: 2 });
      check('한여름은 벌이가 5~17% 줄고, 한겨울은 더위보다 덜하다', hot.e > calm.e * 0.83 && hot.e < calm.e * 0.95 && cold.e > hot.e && cold.e < calm.e, '날씨 없이 ' + r0(calm.e) + ' · 여름 ' + r0(hot.e) + ' · 겨울 ' + r0(cold.e));
      check('예보를 보고 쉬는 날을 바꾸면 아무도 안 쓰러지고 1할 넘게 낫다 — 늘 이틀만 쉬게 하면 쓰러진다', hot.f < 0.05 && hot.e > blind.e * 1.1 && same.f > 0.5, '예보 봄 ' + r0(hot.e) + ' · 안 봄 ' + r0(blind.e) + ' · 늘 이틀 ' + r0(same.e) + '(쓰러짐 ' + same.f.toFixed(1) + ')');
      const bed = (n, sky) => run(sky, { lv: { 숙소: n, 밭: 1 } }).e, loss = [0, 3].map((n) => 1 - bed(n, 'summer') / bed(n, false));
      check('숙소를 다 올리면 더위를 거의 안 탄다', loss[1] < loss[0] / 2, '여름에 줄어드는 벌이 ' + r0(loss[0] * 100) + '% → ' + r0(loss[1] * 100) + '%');
    }],
    ['6-5. 통신판매 (한 명 · 12주)', () => {
      const o = { weeks: 12, buy: 'none', pick: '우유' }, base = avg(o, earn), g = (gift, more = {}) => avg({ ...o, gift, ...more }, earn) - base;
      const snack = Object.keys(T.shop.간식).filter((k) => !T.shop.간식[k].all), any = snack.map((k) => g({ snack: k })), smart = snack.map((k) => g({ snack: k, smart: true })), fav = snack.map((k) => g({ snack: k, smart: true, like: true }));
      check('간식 — 날마다 사 주는 건 사치지만 벌이의 3할은 안 넘는다', any.every((x) => x > -base * 0.3 && x < base * 0.12), snack.map((k, i) => k + ' ' + r0(any[i])).join(' · '));
      check('처진 날에만 주면 거의 본전이다', smart.every((x) => x > -base * 0.05 && x < base * 0.12), snack.map((k, i) => k + ' ' + r0(smart[i])).join(' · '));
      check('처진 날 좋아하는 간식이면 더 낫다', fav.every((x, i) => x >= smart[i] - 5), snack.map((k, i) => k + ' ' + r0(fav[i])).join(' · '));
      const goods = Object.keys(T.shop.용품), w = goods.map((k) => g({ goods: k }));
      check('용품 — 한 주 하나씩 써도 벌이의 1할 안팎', w.every((x) => x > -base * 0.25 && x < base * 0.12), goods.map((k, i) => k + ' ' + r0(w[i])).join(' · '));
      const best = Math.max(...goods.map((k) => avg({ ...o, rest: 0, gift: { snack: '초콜릿', goods: k, like: true } }, earn)));
      check('물건을 한도까지 써도 안 쉬는 쪽이 쉬는 쪽보다 못 번다', best < base * 0.9, r0(best) + ' 대 ' + r0(base));
    }],
    ['7. 마을만 올리는 길', () => {
      const t = avg({ weeks: 30, buy: 'town' }, (r) => r.log[29].net), p = avg({ weeks: 30 }, (r) => r.log[29].net);
      check('30주째 벌이는 사람 · 시설을 키운 쪽이 많다', p > t * 1.3, r0(p) + ' 대 마을만 ' + r0(t));
    }],
    ['8. 구역마다 값을 하나 · 나들이 (수익 + 나들이로 는 판매)', () => {
      const names = Object.values(T.places).flat(2), trips = Object.keys(T.trip.mood), step = (z) => T.town[z].slice(1).map((x, i) => T.cost[z][i] / (x - T.town[z][i]));
      check('숫자표 — 구역마다 여섯 줄, 장소 이름이 안 겹치고, 나들이 장소는 자연 · 휴양에 있다', ZONES.every((z) => T.places[z].length === T.town[z].length && T.cost[z].length === T.town[z].length - 1) && new Set(names).size === names.length && trips.every((x) => [...T.places.자연, ...T.places.휴양].flat().includes(x)), '장소 ' + names.length + '곳 · 나들이 ' + trips.length + '곳');
      check('생활 · 산업은 수익만으로 30주 안에 본전, 위 단계일수록 천천히', ['생활', '산업교통'].every((z) => step(z).every((x, i, l) => x <= 30 && (!i || x >= l[i - 1]))), ['생활', '산업교통'].map((z) => z + ' ' + step(z).map(r0).join('·') + '주').join(' / '));
      for (const care of [true, false]) {
        const wk = (lv, more = {}) => avg({ weeks: 20, people: 3, buy: 'none', care, lv: { 밭: 2, 목장: 1, ...lv }, ...more }, sold) / 20, none = wk({}, { trip: false }), start = wk({}), full = wk({ 자연: 5, 휴양: 5 });
        const b = ['자연', '휴양'].map((z) => all(z) / (T.town[z][5] + wk({ [z]: 5 }) - start));
        check('나들이 (세 명 · ' + (care ? '대화' : '빨리 가기') + ') — 다 열면 판매가 3~15% 늘고, 자연 · 휴양도 32주 안에 본전', full > none * 1.03 && full < none * 1.15 && b.every((x) => x <= 32), '없이 ' + r0(none) + ' · 전망대만 ' + r0(start) + ' · 다 열면 ' + r0(full) + ' · 본전 자연 ' + r0(b[0]) + ' · 휴양 ' + r0(b[1]) + '주');
      }
    }],
    ['9. 달력 (한 해) — 휴일 스무 날과 대목 주문', () => {
      const three = { weeks: 52, buy: 'none', people: 3, lv: { 정제실: 2, 창고: 2, 숙소: 2, 부엌: 1, 밭: 2, 목장: 1 } }, p1 = (a, b) => (a / b - 1) * 100, say = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`;
      const list = [['한 명 넉 달', { weeks: 16, buy: 'none' }], ['세 명 한 해', three], ['사람 먼저 키우는 한 해', { weeks: 52 }]].map(([n, o]) => { const no = avg({ ...o, cal: false }, earn); return [n, p1(avg(o, earn), no), p1(avg(o, earn), avg({ ...o, chase: true }, earn)), p1(avg({ ...o, over: true }, earn), no), avg(o, (r) => r.feastDone) / avg(o, (r) => r.feasts)]; });
      check('쉬는 날이 스무 날이어도 손해가 아니다 — 달력 없는 판에 견줘 0~+7%', list.every((x) => x[1] >= 0 && x[1] <= 7), list.map((x) => `${x[0]} ${say(x[1])}`).join(' · '));
      check('시세만 쫓기 대 주문까지 챙기기 — 챙기면 조금 낫지만 정답은 아니다(+1~9%)', list.every((x) => x[2] >= 1 && x[2] <= 9), list.map((x) => `${x[0]} ${say(x[2])}`).join(' · '));
      check('휴일마다 특근하는 것이 정답이 아니다', list.every((x) => x[3] < x[1] + 1), list.map((x) => `${x[0]} ${say(x[3])}`).join(' · '));
      check('대목 주문 — 혼자면 반쯤, 식구가 있으면 거의 다 채운다', list[0][4] > 0.35 && list[0][4] < 0.75 && list[1][4] > 0.9 && list[2][4] > 0.85, list.map((x) => `${x[0]} ${Math.round(x[4] * 100)}%`).join(' · '));
    }],
    ['10. 날씨의 철 (한 해) — 장마 · 가뭄 · 폭우 · 폭설', () => {
      const team = { 혼자: { people: 1 }, 둘: { people: 2, lv: { 밭: 1, 부엌: 1 } }, 넷: { people: 4, farmer: 4, lv: { 밭: 2, 부엌: 2, 숙소: 1, 창고: 1 } } }, pc = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`;
      const year = (hard, t) => { const o = { weeks: 52, buy: 'none', hard, ...team[t] }, no = avg({ ...o, wx: false }, earn); return [`${hard} ${t}`, (avg(o, earn) / no - 1) * 100, (avg({ ...o, wx: 'idle' }, earn) / no - 1) * 100]; };
      const mid = ['보통', '하드코어'].flatMap((h) => Object.keys(team).map((t) => year(h, t))), calm = ['혼자', '둘'].map((t) => year('평화', t)), hell = ['혼자', '둘'].map((t) => year('지옥', t)), say = (l) => l.map((x) => `${x[0]} ${pc(x[1])} / ${pc(x[2])}`).join(' · ');
      check('보통 · 하드코어 — 준비하면 한 해 벌이가 그대로(±1.5%), 손 놓으면 조금 덜 번다(−3% 안)', mid.every((x) => Math.abs(x[1]) <= 1.5 && x[2] < x[1] && x[2] >= -3), '준비 / 손 놓음 — ' + say(mid));
      check('평화는 손해가 없고, 지옥은 손 놓으면 아프다(−2~−6%)', calm.every((x) => x[1] > -0.5 && x[2] === x[1]) && hell.every((x) => x[1] >= -1.5 && x[2] <= -2 && x[2] >= -6), say([...calm, ...hell]));
      const n = runs({ weeks: 52, buy: 'none', hard: '보통', ...team.둘 }), per = (k) => n.reduce((a, r) => a + r.seen[k], 0) / N;
      check('한 해에 장마 두세 주 · 가뭄 두 해에 한 번꼴 · 폭설 한두 번 · 폭우 서너댓 번', per('장마') > 2.2 && per('장마') < 2.8 && per('가뭄') > 0.7 && per('가뭄') < 1.6 && per('폭설') > 1.3 && per('폭설') < 1.7 && per('폭우') > 3 && per('폭우') < 5.5, ['장마', '가뭄', '폭설', '폭우'].map((k) => `${k} ${per(k).toFixed(1)}`).join(' · '));
      const week = (k) => { const a = runs({ weeks: 52, buy: 'none', hard: '보통', ...team.둘, wx: false }); let x = 0, y = 0; n.forEach((r, i) => r.log.forEach((l, j) => { if (l.wx === k) { x += l.net; y += a[i].log[j].net; } })); return (x / y - 1) * 100; };
      check('그 주만 보면 — 가뭄은 줄고(−15% 안) 장마와 폭설은 비슷하거나 낫다', week('가뭄') < -2 && week('가뭄') > -15 && week('장마') > -3 && week('폭설') > -3, ['장마', '가뭄', '폭설'].map((k) => k + ' ' + pc(week(k))).join(' · '));
    }],
    ['11. 홍보와 구독자 (40주, 홍보 없는 판에 견줘) — 맡기면 자동, 직접 보면 덤', () => {
      const full = { 부엌: 2, 밭: 3, 창고: 2, 정제실: 2, 숙소: 2, 목장: 2 }, base = (n) => ({ weeks: 40, people: n, buy: 'none', ...(n > 1 ? { lv: full } : {}) }), pc = (n, more) => (avg({ ...base(n), ...more }, earn) / avg(base(n), earn) - 1) * 100, say = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`;
      const t = Object.fromEntries([1, 2, 3, 4, 6, 8, 13].map((n) => [n, Object.fromEntries(['four', 'two', 'always', 'pair'].map((k) => [k, pc(n, { promo: k })]))])), best = (n) => Object.entries(t[n]).sort((x, y) => y[1] - x[1])[0];
      check('혼자면 어떻게 맡겨도 큰 손해, 둘이면 남는 것이 없다', Object.values(t[1]).every((x) => x < -15) && best(2)[1] < 1, `한 명 넷에 하나 ${say(t[1].four)} · 두 명 넷에 하나 ${say(t[2].four)}`);
      check('셋 · 넷은 네 주에 한 주, 여섯은 네 주에 한 주나 격주, 열셋은 한 사람이 늘 — 두 사람이 늘 맡는 것이 정답인 판은 없다', best(3)[0] === 'four' && best(4)[0] === 'four' && ['four', 'two'].includes(best(6)[0]) && best(13)[0] === 'always' && Object.values(t).every((x) => x.pair < Math.max(x.four, x.two, x.always)), Object.keys(t).slice(2).map((n) => `${n}명 넷에 하나 ${say(t[n].four)} · 격주 ${say(t[n].two)} · 늘 ${say(t[n].always)}`).join(' / '));
      check('가장 잘 맡겨도 벌이가 1할 남짓 느는 데서 멈춘다', Object.keys(t).every((n) => best(n)[1] < 12), Object.keys(t).map((n) => `${n}명 ${say(best(n)[1])}`).join(' · '));
      const see = [1, 4, 13].map((n) => [n, pc(n, { watch: 1 }), pc(n, { watch: 4 })]);
      check('홍보 없이 방송만 봐도 손해는 없고, 한 주에 한 번이면 +3% 안, 네 번이면 +9% 안', see.every(([, a, b]) => a >= 0 && a < 3 && b > a && b < 9), see.map(([n, a, b]) => `${n}명 ${say(a)} · ${say(b)}`).join(' / '));
      const clear = ['보통', '지옥'].map((hard) => [hard, ...[{}, { promo: 'four', promoFrom: 3 }, { promo: 'four', promoFrom: 3, watch: 2 }].map((more) => med({ weeks: 120, buy: 'people', hard, pay: { k: 12, n: 8 }, stop: true, ...more }, (r) => first(r, (l) => l.debt <= 0)).mid)]);
      check('빚을 다 갚는 때를 다섯 주 넘게 당기지 않는다 (업적의 기한이 그대로 어렵게)', clear.every(([, a, b, c]) => b <= a && c <= b && c >= a - 5), clear.map(([h, a, b, c]) => `${h} ${a}주 → 홍보 ${b}주 → 보기까지 ${c}주`).join(' · '));
    }],
    ['12. 행성 시장 (완납한 뒤 세 해, 보통) — 다섯 곳을 다 채우는 때와 남는 돈', () => {
      const STYLES = { 시장만: {}, '시장 + 판촉': { promo: '보통' }, '여행까지': { promo: '보통', travel: 8 }, '간판까지': { promo: '크게', travel: 6, sign: true } }, M = 60, mid = (l) => l.slice().sort((x, y) => x - y)[l.length >> 1], k1 = (x) => Math.round(x / 1000);
      const t = [5, 8, 13].map((n) => {
        const logs = Array.from({ length: M }, (_, i) => play(i * 7919 + 13, { weeks: 225, hard: '보통', buy: 'people', ...(n === 13 ? {} : { pay: { k: 5, n } }) }).log).map((l) => [l, l.findIndex((x) => x.debt <= 0)]).filter(([l, c]) => c >= 0 && l[c + 156]);
        const none = [1, 2, 3].map((y) => k1(mid(logs.map(([l, c]) => l[c + 52 * y].cash))));
        return { n, none, by: Object.fromEntries(Object.entries(STYLES).map(([name, s]) => { const g = logs.map(([l, c], i) => planet(l, c, n, s, i + 7)), m = (f) => mid(g.map(f)); return [name, { first: m((x) => x.first), done: m((x) => x.done), tour: m((x) => x.tour), low: m((x) => x.low), left: [1, 2, 3].map((y) => k1(m((x) => x.at[y].cash))), branch: k1(m((x) => x.at[3].branch)) }]; })) };
      });
      for (const x of t) { console.log(`    ${x.n}명 · 2부가 없으면 남는 돈 ${x.none.join(' / ')}천cr`); for (const [k, v] of Object.entries(x.by)) console.log(`      ${k.padEnd(7)} 첫 목표 ${v.first}주 · 다 채움 ${v.done}주 · 일주 ${v.tour === 999 ? '—' : v.tour + '주'} · 남는 돈 ${v.left.join(' / ')}천cr`); }
      const every = t.flatMap((x) => Object.values(x.by));
      check('첫 목표는 석 달 안(여는 데 드는 두 주까지), 다섯 곳을 다 채우는 데는 한 해에서 두 해', every.every((v) => v.first <= 11 && v.done >= 45 && v.done <= 110), t.map((x) => x.n + '명 ' + Object.values(x.by).map((v) => v.done).join(' · ')).join(' / '));
      // rev 61 — 명성의 뒤 등급이 주문 보너스를 올려(1,300 → 2,000 ~ 3,000cr) 완납 뒤에 남는 돈이 두 해에 7%쯤 늘었고, 이름값이 지점 값도 깎는다. 3분의 2였던 문턱을 4분의 3으로 — 여덟이면 72%(전에는 66%)
      check('지점만으로도 첫 두 해의 남는 돈이 뚜렷하게 준다(2부가 없을 때의 4분의 3 아래)', t.every((x) => x.by.시장만.left[1] < x.none[1] * 0.75 || x.n === 13), t.map((x) => `${x.n}명 ${x.by.시장만.left[1]} 대 ${x.none[1]}`).join(' · '));
      check('크게 쓰면 첫해에 번 돈을 거의 다 쓴다(다섯 · 여덟이면 1할 아래). 그래도 바닥나지 않는다', t.slice(0, 2).every((x) => x.by.간판까지.left[0] < x.none[0] * 0.1) && every.every((v) => v.low > 0), t.map((x) => `${x.n}명 ${x.by.간판까지.left[0]} 대 ${x.none[0]}`).join(' · '));
    }],
  ];

  if (process.env.SIM_PART != null) {
    const [title, run] = PARTS[Number(process.env.SIM_PART)];
    console.log('━━ ' + title + ' ━━'); run(); process.exit(bad ? 1 : 0);
  }
  if (process.argv[2] === '--weeks') {
    for (const l of play(13, { weeks: 40 }).log) console.log(String(l.w).padStart(2) + '주 ' + l.n + '명 판매 ' + r0(l.inc) + ' 마을 ' + l.town + ' 순 ' + r0(l.net) + ' 소지 ' + r0(l.cash) + ' ' + l.bought.join(','));
    return;
  }
  const out = Array(PARTS.length).fill(null); let next = 0, fails = 0;
  const go = () => { if (next >= PARTS.length) return null; const k = next++;
    return new Promise((done) => require('child_process').execFile(process.execPath, [__filename], { env: { ...process.env, SIM_PART: String(k) } }, (e, text, errText) => { out[k] = text || '❗ ' + PARTS[k][0] + ' — 죽음: ' + errText; if (e) fails++; done(); })).then(go); };
  Promise.all(Array.from({ length: 6 }, go)).then(() => { console.log(out.join('').trimEnd()); const n = (out.join('').match(/❗/g) || []).length; console.log(n || fails ? '\n❗ ' + Math.max(n, fails) + '건' : '\n모두 통과'); process.exit(n || fails ? 1 : 0); });
}
