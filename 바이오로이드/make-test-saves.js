'use strict';
// 집에서 화면을 볼 때 쓰는 점검용 세이브 — 확인할 상황 바로 앞에서 시작한다. 점검표는 집-점검표.md.
//   node 바이오로이드/make-test-saves.js   → 점검세이브/*.json (봇 스키마를 고쳤으면 다시 만든다)
// 스키마는 안 넣는다 — 가져와도 카드에 설치된 봇이 바뀌지 않는다. 채팅의 숫자만 바뀐다.
const fs = require('fs'), path = require('path');
const __P = (...p) => path.resolve(__dirname, ...p);
const src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, engine = SC.require('engine'), { SimSession } = SC.require('session'), { EPOCH_KEY } = SC.require('time');
const { seededRng } = SC.require('rng'), { applyUpgrade } = SC.require('party'), assetsMod = SC.require('assets');
const T = require('./numbers'), S = JSON.parse(fs.readFileSync(__P('바이오로이드-스키마.json'), 'utf8'));
const OUT = __P('점검세이브');

const week = (days) => Object.fromEntries(days.flatMap(([w, t], i) => [[`fw_${i + 1}`, w], [`ft_${i + 1}`, t]]));
const TOWN = (n) => ({ town_nature: n, town_leisure: n, town_life: n, town_industry: n });
const NEWS = { market: '우유 +2 · 꿀 +4 · 술 −6 · 식수 −1', order_good: '우유', order_left: 45, order_weeks: 1 };
const STOCK = { milk: 60, milk_val: 500, honey: 10, honey_val: 160, liquor: 4, liquor_val: 96, water: 32, water_val: 96, fuel: 21, fuel_val: 105 };
const LIVING = { feed: 30, power: 100, bean: 8, beet: 6, veg: 4, egg: 6 };
const BILL = { owed: 161, due_water: 28, due_power: 49, due_heat: 84 };   // 혼자 봄 한 주
const sk = (id, o) => Object.fromEntries(Object.entries(o).map(([k, d]) => [`${id}_sk_${k}`, d * 2]));   // 숙련도 — 만든 날 수로

// 일요일에 모인 식구만 센다. 이후에 추가한 사람은 아직 배양 전이다.
function crewSunday(count, file) {
  const crew = S.schedule.crew.slice(0, count);
  if (crew.length < count) return [];
  const joined = Object.fromEntries(crew.map(({ id }) => [id + '_in', true]));
  return [{ file, day: 83, woke: true, vars: {
    ...LIVING, ...STOCK, ...NEWS, ...joined, feed: count * 10, credits: 5000, wk_start: 5000, fame: 120,
    upg_kitchen: 2, upg_field: 3, upg_ranch: 2, upg_store: 3, upg_quarters: 2, town_nature: 2, town_leisure: 1, bean: 30, beet: 26, veg: 26, egg: 22, meat: 16, menu_1: '콩 오믈렛', menu_2: '비움', menu_3: '사탕무 파이', menu_4: '비움', menu_5: '고기 구이', menu_6: '비움', a_int: 45, b_int: 35, c_int: 30, d_int: 25, e_int: 20, f_int: 20, g_int: 15, h_int: 15, weather: '맑음', temp: 25,
  }, want(go) {
    const M = SC.require('messenger'), n = go.night(go.night(go.state));
    const view = M.appView(S, engine.outputPhase(S, engine.sendPhase(S, go.state, { rng: seededRng('save', 6) }).state, {}, {}, { rng: seededRng('save', 7) }).state);
    const did = crew.map(({ id }) => n.vars[id + '_did']);
    const ok = go.look(go.state, 'heads') === count && view.rooms.length === count + 4 && crew.every((p) => view.rooms.some((r) => r.name === p.label))
      && n.vars.ate === '콩 오믈렛' && did.every((x) => x && x !== '—' && x !== '정산날') && !J2(n.meta.pendingNotifies).includes('눈을 떴다');
    return { ok, say: `사람 ${go.look(go.state, 'heads')} · 톡방 ${view.rooms.length}개 · 월요일 ${did.join(' ')} · ${n.vars.ate}` };
  } }];
}

/** day = 4월 2일 월요일부터 며칠 뒤 (6 = 첫 일요일) */
// 🔓 차례로 여는 판 — seen = 어젯밤에 이미 열려 있던 앱(오늘 🆕가 안 붙는다). 첫 주의 것은 WEEK1
const UN = require('./unlock'), WEEK1 = [...UN.APPS.filter((a) => a.at !== undefined).map((a) => a.id), 'skill'];
const OPENED = (ids) => ({ seq_on: true, ...Object.fromEntries(ids.map((id) => ['seen_' + id, true])) });
const HOME = new Set(S.party.tabs.filter((t) => !t.under).map((t) => t.id)), shown = (st) => SC.require('party').partyView(S, st, { actionStates: [] }).tabs.map((t) => t.id).filter((id) => HOME.has(id));
const CASES = [
  { file: '1-일요일-장터', day: 6, vars: { ...STOCK, ...NEWS, ...BILL, credits: 2600, wk_start: 2570, wk_etc: 30, feed: 4, power: 100, weather: '맑음', temp: 20, bean: 6, beet: 4, lw_sell: 410, lw_int: 195, lw_bill: 161, lw_feed: 24, ...sk('a', { milk: 10, water: 4 }) },
    want: (go) => {
      let s = go.state; const c0 = s.vars.credits, worth = go.look(s, 'milk_worth'), cost = go.look(s, 'dues');
      s = go.inst(s, 'sell_milk'); const c1 = s.vars.credits; s = go.inst(s, 'pay_interest'); const c2 = s.vars.credits;
      const up = applyUpgrade(S, s, 'upg_kitchen');
      return { ok: c1 - c0 === worth + 150 && c2 - c1 === -cost && up.ok, say: `우유 출하 ${c0} → ${c1} · 이자와 공과금 → ${c2} · 순수익 ${go.look(s, 'wk_net')} · 부엌 → ${up.changes?.credits}` };
    } },
  { file: '2-축제-고르기', day: 19, choice: 'fest_seed', vars: { ...LIVING, ...NEWS, order_weeks: 2, credits: 900, town_life: 1, weather: '맑음', temp: 21, a_cond: 55, a_mood: 55, a_rest: '1일' },
    want: (go) => { const a = go.pick(go.state, 0), b = go.pick(go.state, 1); return { ok: a.vars.a_did === '축제' && a.vars.a_got === 0 && b.vars.a_did === '우유', say: `축제 → 컨디션 ${a.vars.a_cond} · 기분 ${a.vars.a_mood} · 생산 0 / 일하면 컨디션 ${b.vars.a_cond} · 우유 ${b.vars.a_got}병` }; } },
  { file: '3-다-지은-마을', day: 195, vars: { ...LIVING, ...STOCK, ...NEWS, ...TOWN(5), credits: 8000, weather: '맑음', temp: 17, trip: '놀이공원', a_int: 60, upg_kitchen: 3, upg_field: 3, upg_ranch: 2, upg_refine: 2, upg_quarters: 2, upg_store: 2, bean: 20, beet: 20, veg: 20, egg: 16, meat: 12, fame: 230, ...sk('a', { milk: 70, honey: 52, liquor: 20, water: 9, fuel: 3 }), ...week([['맑음', 15], ['흐림', 14], ['맑음', 16], ['비', 11], ['맑음', 14], ['맑음', 15], ['흐림', 13]]) },
    want: (go) => ({ ok: go.look(go.state, 'town_stage') === 2 && go.look(go.state, 'town_income') === 565, say: `${go.look(go.state, 'town_name')} · 매주 ${go.look(go.state, 'town_income')}cr` }) },
  { file: '4-폭염-예보', day: 97, vars: { ...LIVING, ...STOCK, ...NEWS, credits: 900, weather: '맑음', temp: 34, town_nature: 1, ...week([['맑음', 34], ['맑음', 35], ['흐림', 33], ['비', 28], ['맑음', 33], ['맑음', 31], ['흐림', 29]]) },
    want: (go) => ({ ok: go.look(go.state, 'hot_days') === 4 && go.look(go.state, 'weekday') === '일', say: String(go.look(go.state, 'sky_week')).trim() }) },
  { file: '5-구제-대출', day: 13, vars: { ...NEWS, credits: 20, milk: 2, milk_val: 16, honey: 0, honey_val: 0, liquor: 0, liquor_val: 0, feed: 1, ...BILL, power: 45, a_cond: 35, weather: '흐림', temp: 19, interest_paid: false },
    want: (go) => { const s = go.inst(go.state, 'relief'), up = applyUpgrade(S, { ...s, vars: { ...s.vars, credits: 9999 } }, 'upg_kitchen'); return { ok: s.vars.relief_owed > 0 && s.vars.owed === 0 && !up.ok, say: `대출 뒤 사료 ${s.vars.feed} · 공과금 ${s.vars.owed} · 갚을 돈 ${s.vars.relief_owed}cr · 시설 잠김` }; } },
  // 두 사람 그림 — 카나타가 막 깨어난 셋째 주 월요일 아침(배양 두 주를 건너뜀). 첫 응답이 첫 만남 장면이고 두 사람 팩이 다 열려 있다
  ...(S.vars.some((v) => v.id === 'b_in') ? [{ file: '6-두-사람', day: 14, vars: { ...LIVING, ...NEWS, credits: 900, b_in: true, weather: '맑음', temp: 20 },
    want: (go) => {
      const lk = engine.makeLookup(S, go.state.vars), open = S.assets.packs.filter((p) => (assetsMod.packOpen ? assetsMod.packOpen(p, lk) : !p.when)).map((p) => p.id);
      return { ok: open.some((id) => id.startsWith('azki')) && open.some((id) => id.startsWith('kanata')) && go.look(go.state, 'heads') === 2, say: `사람 ${go.look(go.state, 'heads')} · 열린 팩 ${open.join(' ')}` };
    } }] : []),
  // 배양조 — 카나타를 바로 넣을 수 있는 일요일. 아즈키 재조정도 해 볼 수 있다
  { file: '9-배양조', day: 13, vars: { ...LIVING, ...NEWS, order_weeks: 2, credits: 2600, interest_paid: true, bean: 12, beet: 10, veg: 3, meat: 2, a_cond: 60, weather: '맑음', temp: 20 },
    want: (go) => {
      const has = S.actions.some((a) => a.id === 'grow_b'), pickOf = (who, mix) => ({ ...go.state, vars: { ...go.state.vars, tank_pick: who, mix_pick: mix } });
      const a = has ? go.inst(pickOf('카나타', '당분'), 'grow_b').vars : null, b = go.inst(pickOf('아즈키', '단백'), 'tune_a').vars;
      return { ok: (!has || (a.grow_left === 14 && a.credits === 950 && a.beet === 2)) && b.grow_left === 4 && b.bean === 6, say: `${a ? `카나타 배양 → ${a.credits}cr · 사탕무 ${a.beet} · ${a.grow_left}밤 / ` : ''}아즈키 재조정 → 콩 ${b.bean} · ${b.grow_left}밤` };
    } },
  // 메신저 — 두 사람이 있는 일요일. 첫 응답 뒤에 이자 · 꿀 주문 마지막 날 · 다음 달 시세 · 인사가 한꺼번에 온다
  ...(S.vars.some((v) => v.id === 'b_in') ? [{ file: '10-메신저', day: 27, vars: { ...LIVING, ...STOCK, ...NEWS, order_good: '꿀', order_left: 8, credits: 900, b_in: true, interest_paid: false, market_next: '술 +6 · 식수 +1 · 우유 −2 · 연료 −1', weather: '맑음', temp: 20 },
    want: (go) => {
      const M = SC.require('messenger'), s = engine.outputPhase(S, engine.sendPhase(S, go.state, { rng: seededRng('save', 2) }).state, {}, {}, { rng: seededRng('save', 3) }).state, v = M.appView(S, s), of = (n) => v.rooms.find((r) => r.name === n);
      return { ok: v.rooms.length === 6 && of('섹터 7 협동조합').msgs.some((m) => m.title === '납품 마지막 날') && of('섹터 7 협동조합').msgs.some((m) => m.title === '다음 달 시세표') && of('중앙신용청').msgs.some((m) => /^이번 주 이자/.test(m.title)) && of('카나타').unread === 1, say: `첫 응답 뒤 안 읽은 톡 ${v.unread}통 · 방 ${v.rooms.length}개` };
    } }] : []),
  // 라이브 방송 — 평일 오후, 봇에 있는 사람 모두 깨어 있다(새 인물을 더하고 다시 만들면 그 사람도). 📡 방송 앱에서 켜면 저녁 휴게실에서 나온다
  { file: '11-방송', day: 15, hour: 14, vars: { ...LIVING, ...STOCK, ...NEWS, credits: 900, fame: 120, ...Object.fromEntries(S.vars.filter((v) => /^[a-z]_in$/.test(v.id)).map((v) => [v.id, true])), cast_with: '다 같이', cast_show: '질문 받기', location: '생산실', weather: '맑음', temp: 20 },
    want: (go) => {
      const s = engine.outputPhase(S, engine.sendPhase(S, go.inst(go.state, 'cast_go'), { rng: seededRng('save', 4) }).state, {}, {}, { rng: seededRng('save', 5), stream: [{ who: 'ㅇㅇ', text: '켰다' }] }).state, L = s.stream.live;
      return { ok: !!L && L.topic === '질문 받기' && L.viewers === 50 && L.host === '아즈키' && /카나타/.test(L.with) && go.look(s, 'hour') === 19 && s.vars.location === '휴게실', say: `켜면 ${go.look(s, 'hour')}시 ${s.vars.location} · 진행 ${L?.host} · 함께 ${L?.with} · 시청자 ${L?.viewers}` };
    } },
  // 세 사람 — 아쿠아가 막 깨어난 다섯째 주 월요일 아침. 첫 응답이 첫 만남 장면이다
  ...(S.vars.some((v) => v.id === 'c_in') ? [{ file: '12-세-사람', day: 28, vars: { ...LIVING, ...STOCK, ...NEWS, credits: 900, b_in: true, c_in: true, weather: '맑음', temp: 20 },
    want: (go) => {
      const M = SC.require('messenger'), lk = engine.makeLookup(S, go.state.vars), open = S.assets.packs.filter((p) => (assetsMod.packOpen ? assetsMod.packOpen(p, lk) : !p.when)).map((p) => p.id);
      const s = engine.outputPhase(S, engine.sendPhase(S, go.state, { rng: seededRng('save', 6) }).state, {}, {}, { rng: seededRng('save', 7) }).state, v = M.appView(S, s);
      return { ok: open.some((id) => id.startsWith('aqua')) && go.look(go.state, 'heads') === 3 && v.rooms.length === 7 && v.rooms.find((r) => r.name === '아쿠아')?.unread === 1, say: `사람 ${go.look(go.state, 'heads')} · 톡방 ${v.rooms.length}개 · 열린 팩 ${open.join(' ')}` };
    } }] : []),
  // 여섯 사람 — 다 같이 지낸 지 좀 된 열셋째 주 월요일 아침. 첫 만남은 이미 지났다(woke). 새 사람 하나하나는 새 채팅의 첫 화면에서 골라 만난다
  ...(S.vars.some((v) => v.id === 'f_in') ? [{ file: '15-여섯-사람', day: 84, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, feed: 60, credits: 3000, wk_start: 3000, fame: 60, b_in: true, c_in: true, d_in: true, e_in: true, f_in: true, upg_kitchen: 1, upg_field: 2, upg_ranch: 1, upg_store: 2, upg_quarters: 1, town_nature: 1, town_leisure: 1, bean: 20, beet: 18, veg: 18, egg: 14, meat: 8, menu_1: '콩 오믈렛', menu_2: '비움', menu_3: '사탕무 파이', menu_4: '비움', menu_5: '고기 구이', menu_6: '비움', a_int: 45, b_int: 35, c_int: 30, d_int: 20, e_int: 15, f_int: 15, weather: '맑음', temp: 26 },
    want: (go) => {
      const M = SC.require('messenger'), n = go.night(go.state), v = M.appView(S, engine.outputPhase(S, engine.sendPhase(S, go.state, { rng: seededRng('save', 6) }).state, {}, {}, { rng: seededRng('save', 7) }).state), crew = S.schedule.crew.map((c) => c.id).filter((id) => go.state.vars[id + '_in']);   // 봇에는 있지만 아직 안 들인 사람은 뺀다
      return { ok: go.look(go.state, 'heads') === 6 && v.rooms.length === 10 && n.vars.ate === '콩 오믈렛' && crew.every((id) => n.vars[id + '_did'] !== '—') && !J2(n.meta.pendingNotifies).includes('눈을 떴다'), say: `사람 ${go.look(go.state, 'heads')} · 톡방 ${v.rooms.length}개 · 월요일 ${n.vars.ate}` };
    } }] : []),
  ...crewSunday(8, '16-여덟-사람'),
  ...crewSunday(13, '41-열세-사람'),
  ...crewSunday(15, '60-열다섯-사람'),   // 카에데 · 마린까지(rev 57)
  ...crewSunday(20, '67-스무-사람'),   // 쿄우카부터 헤스티아까지(rev 63)
  ...crewSunday(21, '75-소라와-스물한-사람'),   // 소라까지(rev 69)
  // 달력 — 9월 9일 일요일, 수확제 대목 주문의 마감. 시세는 내려가 있지만 대목이라 평소 값에 보너스가 두 배다. 나흘 뒤가 온달절 연휴, 이어서 수확제
  ...(S.vars.some((v) => v.id === 'c_in') ? [{ file: '17-달력-대목', day: 160, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, ...BILL, feed: 60, credits: 3200, wk_start: 3200, fame: 60, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', upg_store: 2, upg_field: 2, town_life: 1, weather: '맑음', temp: 24, market: '꿀 +4 · 술 +6 · 우유 −2 · 식수 −1', order_feast: 'harvest', order_next: '꿀' },
    want: (go) => {
      const C = SC.require('calendar'), v = C.calView(S, go.state, {}), k = go.look(go.state, 'lead_id'), y = C.yearView(S, go.state).months.flatMap((m) => m.items).filter((x) => x.type === 'holiday').reduce((a, x) => a + x.of, 0);
      const s = go.inst(go.state, 'deliver'), got = s.vars.credits - go.state.vars.credits;
      return { ok: k === 'harvest' && go.look(go.state, 'order_bonus') === 500 && y === 20 && v.strip.text.includes('온달절 4일 뒤') && s.vars.order_left === 0 && got === 45 * 500 / 60 + 500, say: `${v.strip.text} · ${v.strip.note} · 휴일 ${y}일 · 우유 45병 납품 +${got}cr(보너스 ${go.look(go.state, 'order_bonus')})` };
    } },
  // 명절 앞날 — 9월 12일 수요일 저녁. 하루 마감을 누르면 온달절 아침의 일력이 나오고, 두 밤 뒤가 수확제다
  { file: '18-명절-앞날', day: 163, hour: 18, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, feed: 60, credits: 3200, fame: 60, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', upg_store: 2, upg_field: 2, town_life: 1, weather: '맑음', temp: 22 },
    want: (go) => { const a = go.night(go.state), b = go.night(a), c = go.night(b); return { ok: go.look(a, 'day_id') === 'moon' && a.papers?.now?.[0]?.id === 'morning' && !b.papers?.now?.length && go.look(c, 'day_id') === 'harvest' && b.vars.a_did === '휴일', say: `이튿날 ${go.look(a, 'day_name')}(일력 ${a.papers?.now?.[0]?.title}) → ${go.look(b, 'day_name')} 둘째 날 → ${go.look(c, 'day_name')}` }; } }] : []),
  // 난이도 지옥 — 둘이서 버티는 일요일 아침. 시세가 예고 없이 바뀌어 있고, 이자는 식구가 둘이라 200cr다. 원금 단추 셋도 여기서 본다
  ...(S.vars.some((v) => v.id === 'b_in') ? [{ file: '19-지옥-일요일', day: 48, woke: true, vars: { ...LIVING, ...STOCK, ...BILL, difficulty: '지옥', feed: 40, credits: 7400, wk_start: 7400, fame: 40, b_in: true, b_job: '꿀', upg_store: 1, upg_field: 1, weather: '맑음', temp: 22, market: '술 +9 · 연료 +2 · 우유 −3 · 꿀 −6', order_good: '꿀', order_left: 22, order_weeks: 2 },
    want: (go) => {
      const prices = require('./schema').MARKETS_BY.지옥.map((m) => m.text), start = go.state, big = go.inst(start, 'pay_big');
      let sat = start;
      for (let i = 0; i < 6; i++) sat = go.night(sat);
      // 같은 시세가 다시 뽑힐 수도 있다. 토요일 시세만 다르게 놓고 같은 난수로 두 번 넘겨도 일요일 값이 같아야 한다.
      const other = JSON.parse(JSON.stringify(sat));
      other.vars.market = prices.find((x) => x !== sat.vars.market);
      const sun = go.night(sat), again = go.night(other);
      const rolled = go.look(sat, 'weekday') === '토' && go.look(sun, 'weekday') === '일' && sat.vars.market === start.vars.market
        && sun.vars.market === again.vars.market && prices.includes(sun.vars.market) && sun.vars.market_next === '—';
      return { ok: rolled && go.look(start, 'interest') === 200 && big.vars.debt === 95000 && go.look(start, 'grow_cost') === 5300,
        say: `이자 ${go.look(start, 'interest')} · 셋째 ${go.look(start, 'grow_cost')}cr · 다음 일요일 시세 ${sun.vars.market} · 5,000 갚으면 빚 ${big.vars.debt}` };
    } }] : []),
  // 지옥의 마지막 일요일 — 102주째. 빚 4,200cr가 남았고 돈은 있다. [남는 돈 모두 갚기] 한 번이면 증명서가 나오고 지옥 업적이 이어서 뜬다. 업적 앱에서는 난이도 묶음을 본다
  ...(S.vars.some((v) => v.id === 'e_in') ? [{ file: '20-지옥-마지막-빚', day: 713, woke: true, earned: true, vars: { ...LIVING, ...STOCK, ...NEWS, ...TOWN(3), difficulty: '지옥', debt: 4200, interest_paid: true, late: 0, feed: 90, credits: 9600, wk_start: 9600, fame: 260, b_in: true, c_in: true, d_in: true, e_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', a_bond: 3, a_int: 64, b_bond: 2, b_int: 82, c_bond: 2, c_int: 74, d_bond: 1, d_int: 66, e_bond: 2, e_int: 91,
      upg_kitchen: 3, upg_field: 3, upg_ranch: 2, upg_refine: 3, upg_quarters: 2, upg_store: 3, upg_tank: 2, weather: '맑음', temp: 9, calm_days: 61, fine_days: 40, rent_run: 97, trip_days: 60, up_best: 1640, hit_spoil: true, hit_pipe: true, hit_rumor: true, ...sk('a', { milk: 140, honey: 31 }), ...sk('b', { honey: 128 }), ...sk('c', { water: 96 }) },
    want: (go) => { const p = go.inst(go.state, 'pay_all'), w = engine.earn(S, p, 'panel').map((x) => x.id), V = SC.require('achieve').achView(S, go.state), g = V.items.filter((x) => x.group === '난이도'); return { ok: p.vars.debt === 0 && ['debt_free', 'hell_top', 'hell_years', 'own_feet'].every((x) => w.includes(x)) && w.length === 4 && V.total === 72 && !g.some((x) => x.state === 'got'), say: `${go.look(go.state, 'week')}주차 · 다 갚으면 ${w.join(' · ')} · 업적 ${V.got} / ${V.total}` }; } }] : []),
  // 인연 — 단계가 다른 네 사람. 아즈키는 첫 장면(낯섦 → 친숙), 카나타는 마지막 장면(연모 → 상애)을 바로 할 수 있다. 아쿠아 · 초텐쨩은 차는 중
  ...(S.vars.some((v) => v.id === 'd_in') ? [{ file: '21-인연', day: 43, woke: true, vars: { ...LIVING, ...NEWS, feed: 60, credits: 2400, wk_start: 2400, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', weather: '맑음', temp: 21, a_int: 100, b_int: 100, b_bond: 3, c_int: 45, c_bond: 2, d_int: 82, d_bond: 1, a_mood: 78, b_mood: 84, c_mood: 70, d_mood: 66, it_pudding: 2, it_cookie: 1 },
    want: (go) => { const B = SC.require('bond'), run = (id) => { const s = JSON.parse(JSON.stringify(go.state)), r = B.askBond(S, s, id); const m = engine.sendPhase(S, s, { rng: seededRng('save', 3) }).state, o = engine.outputPhase(S, m, {}, {}, { rng: seededRng('save', 4) }).state; return r.armed ? [go.look(o, 'bond_' + id), (o.papers.now || []).some((x) => x.look === 'bond')] : r.blocked; }, a = run('a'), b = run('b'), c = run('c'); return { ok: a[0] === '친숙' && a[1] && b[0] === '상애' && b[1] && typeof c === 'string', say: `아즈키 → ${a[0]} · 카나타 → ${b[0]} · 아쿠아 ${c}` }; } }] : []),
  // 데이트와 찾아오기 — 수요일 아침, 카나타(상애)와 아즈키(친애)가 쉬는 날이다. 카나타와 놀이공원에 다녀와 하루를 마치면 그날 밤 카나타가 방문을 두드리고, 다시 마치면 사진과 함께 같이 아침을 맞는다. 초텐쨩은 마음이 가득 차 머리 위에 아이콘이 뜬다
  ...(S.vars.some((v) => v.id === 'd_in') ? [{ file: '22-데이트와-찾아오기', day: 44, woke: true, vars: { ...LIVING, ...NEWS, ...TOWN(4), feed: 60, credits: 2400, wk_start: 2400, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', b_rest: '2일', weather: '맑음', temp: 22, a_bond: 2, a_int: 35, b_bond: 4, b_int: 40, c_bond: 1, c_int: 52, d_bond: 1, d_int: 100, a_mood: 72, b_mood: 80, c_mood: 66, d_mood: 70, date_who: '카나타', date_at: '놀이공원', visit_kind: 2, visit_who: '카나타', visit_no: 2, location: '관리 사무실' },
    want: (go) => { const step = (st, id) => { const s = JSON.parse(JSON.stringify(st)); if (id) s.meta.armed[id] = true; const m = engine.sendPhase(S, s, { rng: seededRng('save', 5) }); return { p: m.promptBlock, mid: m.state, st: engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 6) }).state }; }, a = step(go.state, 'date_go'), b = step(a.st, 'sleep'), c = step(b.st, 'sleep'), M = SC.require('bond').bondMarks(S, go.state); return { ok: a.st.vars.location === '놀이공원' && a.p.includes('[데이트 중]') && go.look(b.st, 'hour') === 22 && b.p.includes('[한밤의 방문]') && c.p.includes('[같이 맞은 아침]') && c.mid.papers.now.some((x) => x.look === 'photo') && M.people.filter((x) => x.on).map((x) => x.name).join() === '초텐쨩', say: `데이트 → ${a.st.vars.location} · 하루 마감 → ${go.look(b.st, 'clock')} 노크 · 다시 → 아침과 사진 · 아이콘 ${M.people.filter((x) => x.on).map((x) => x.name)}` }; } }] : []),
  // 식구 사이의 사건 넷 (v1.70.0, folk.js) — 고르는 자리 바로 앞. 네 사람이 있고, 고른 뒤 며칠 더 놀아 볼 수 있다
  ...(S.vars.some((v) => v.id === 'd_in') ? (() => {
    const FOUR = { ...LIVING, ...NEWS, ...TOWN(4), feed: 90, credits: 2400, wk_start: 2400, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', weather: '맑음', temp: 21, upg_kitchen: 1, bean: 12, beet: 12, veg: 12, egg: 10, meat: 6, a_bond: 2, a_int: 30, b_bond: 3, b_int: 40, c_bond: 1, c_int: 30, d_bond: 3, d_int: 20 };
    const step = (st, id) => { const s = JSON.parse(JSON.stringify(st)); if (id) { const r = engine.toggleAction(S, s, id); if (!r.armed) throw new Error(id + ' ' + r.blocked); Object.assign(s, r.state); } const m = engine.sendPhase(S, s, { rng: seededRng('save', 11) }); return { p: m.promptBlock, mid: m.state, st: engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 12) }).state }; };
    const picked = (go, i) => { const s = JSON.parse(JSON.stringify(go.state)); s.meta.pendingChoicePick = i; return step(s); };
    return [
      { file: '23-질투', day: 45, woke: true, choice: 'jealous', vars: { ...FOUR, ev_a: '카나타', ev_b: '초텐쨩', fav_who: '초텐쨩', fav_at: '놀이공원', fav_day: 44, kin_tone: '가벼운 샘으로 그린다. 다툼이나 집착으로 키우지 않는다.', b_mood: 56 },
        want: (go) => { const a = picked(go, 0), b = picked(go, 1); return { ok: go.state.meta.pendingNotifies.some((x) => x.includes('초텐쨩의 표정이 온종일 밝다. 카나타의')) && a.st.vars.pledge === '카나타' && a.p.includes('[약속]') && b.st.vars.b_int === 42, say: `약속 → ${a.st.vars.pledge} · ${a.st.vars.pledge_left}일 / 곁에 → 친밀도 ${b.st.vars.b_int}` }; } },
      { file: '24-등급-내기', day: 47, hour: 18, woke: true, vars: { ...FOUR, duel_on: true, duel_a: '아즈키', duel_b: '카나타', duel_as: 325, duel_ad: 5, duel_bs: 275, duel_bd: 5, a_rest: '0일', b_rest: '0일', a_cond: 80, b_cond: 80 },
        want: (go) => { const a = step(go.state, 'sleep'), paper = a.mid.papers.now.find((x) => x.id === 'duel'), ev = engine.pendingChoiceEvent(S, a.st); return { ok: go.look(go.state, 'weekday') === '토' && !!paper && a.p.includes('등급 내기가 끝났다') && (a.mid.vars.duel_won === '비김' || a.st.meta.pendingChoice?.id === 'duel_wish'), say: `마감하면 ${paper?.bars.map((x) => x[0] + ' ' + x[2]).join(' · ')} → ${paper?.total[1]} · ${ev ? ev.choices[0].label : ''}` }; } },
      { file: '25-다툼', day: 44, woke: true, choice: 'feud', vars: { ...FOUR, ev_a: '아즈키', ev_b: '아쿠아', ev_no: 2, feud_no: 1, kin_tone: '가벼운 토라짐으로 그린다. 크게 키우지 않는다.', a_mood: 52, c_mood: 50 },
        want: (go) => { const a = picked(go, 1), b = picked(go, 2), M = SC.require('messenger'), talk = M.appView(S, b.st).rooms.find((r) => r.name === '아쿠아').msgs.map((m) => m.body || m.text).join(); return { ok: a.st.vars.credits === 2385 && a.st.vars.peaces === 1 && b.st.vars.feud_left >= 2 && talk.includes('아즈키하고 말 안 해'), say: `푸딩 → ${a.st.vars.credits}cr · 화해 / 두면 ${b.st.vars.feud_left}밤 서먹 · 톡 "${talk.slice(-40)}"` }; } },
      { file: '26-요리-대결', day: 44, woke: true, choice: 'cookoff', vars: { ...FOUR, ev_a: '초텐쨩', ev_b: '카나타', cookoffs: 1 },
        want: (go) => { const a = picked(go, 0); return { ok: a.st.vars.d_int === 22 && a.p.includes('초텐쨩의 접시를 골랐다'), say: `초텐쨩을 고르면 친밀도 ${a.st.vars.d_int}` }; } },
    ];
  })() : []),
  // 날씨의 철 셋 (weather.js) — 장마 전날 · 가뭄 둘째 주 · 폭설 전날. 채비 단추를 눌러 보고 하루 마감을 누르면 그날이 온다
  ...(S.vars.some((v) => v.id === 'd_in') ? (() => {
    const HOUSE = { ...LIVING, ...NEWS, ...TOWN(3), feed: 60, credits: 1800, wk_start: 1800, interest_paid: true, order_weeks: 2, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', upg_field: 1, a_bond: 2, a_int: 30, b_bond: 3, b_int: 40, c_bond: 1, c_int: 30, d_bond: 1, d_int: 20 }, YEAR4 = 2187 * 4;
    const step = (st, id) => { const s = JSON.parse(JSON.stringify(st)); if (id) Object.assign(s, engine.toggleAction(S, s, id).state); const m = engine.sendPhase(S, s, { rng: seededRng('save', 21) }); return { p: m.promptBlock, st: engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 22) }).state }; }, told = (s, w) => s.meta.pendingNotifies.some((x) => x.includes(w));
    return [
      // 7월 1일 일요일 — 내일부터 세 주. 수요일에는 폭우
      { file: '27-장마-전날', day: 90, woke: true, vars: { ...HOUSE, weather: '흐림', temp: 27, wx_kind: '장마', wx_from: 92, wx_to: 112, wx_step: YEAR4 + 2, wx_storm: 3, ...week([['비', 23], ['흐림', 26], ['비', 22], ['비', 24], ['맑음', 29], ['비', 23], ['흐림', 26]]) },
        want: (go) => { const r = go.inst(go.inst(go.state, 'wx_prep'), 'storm_prep'), a = step(r, 'sleep'), b = step(a.st, 'sleep'), c = step(b.st, 'sleep'); return { ok: r.vars.credits === 1800 - 70 - 15 && told(a.st, '장마가 시작') && told(c.st, '폭우가 쏟아진다') && c.st.vars.storm_on && c.st.vars.power === 100 && go.look(go.state, 'wx_title').includes('내일부터 장마 — 3주쯤'), say: `${go.look(go.state, 'wx_title')} · 채비 둘 85cr → 월요일 장마 · 수요일 ${go.look(c.st, 'sky_name')}(전력 ${c.st.vars.power})` }; } },
      // 9월 4일 화요일 — 가뭄 둘째 주. 창고에 식수가 있어 물을 댈 수 있다
      { file: '28-가뭄', day: 155, woke: true, vars: { ...HOUSE, weather: '맑음', temp: 31, water: 40, water_val: 120, wx_kind: '가뭄', wx_from: 148, wx_to: 168, wx_told: 1, wx_step: YEAR4 + 3, wx_dry: 2187, ...week([['맑음', 30], ['맑음', 31], ['맑음', 32], ['흐림', 29], ['맑음', 31], ['맑음', 30], ['맑음', 29]]) },
        want: (go) => { const a = go.inst(go.state, 'wx_pour'), b = go.inst(go.state, 'wx_truck'); return { ok: go.look(go.state, 'plot_got') === 1 && go.look(a, 'plot_got') === 3 && a.vars.water === 32 && b.vars.credits === 1760 && go.look(go.state, 'water_adj') === 0 && go.look(go.state, 'wx_title').startsWith('☀️ 가뭄 2주째'), say: `${go.look(go.state, 'wx_title')} · 수확 구획마다 ${go.look(go.state, 'plot_got')} → 물 대면 ${go.look(a, 'plot_got')}개(식수 8병 · 급수차 40cr) · 식수 시세 −1이 0으로` }; } },
      // 12월 2일 일요일 — 내일부터 목요일까지 폭설. 사료가 모자라니 오늘 시켜야 내일 아침에 온다
      { file: '29-폭설-전날', day: 244, woke: true, vars: { ...HOUSE, feed: 5, weather: '흐림', temp: -3, snow_seen: 2, snow_w1: 246, snow_mon: 246, snow_kind: 2, wx_step: YEAR4 + 4, trip: '온천', ...week([['눈', -8], ['눈', -10], ['눈', -8], ['눈', -9], ['맑음', -4], ['흐림', -2], ['맑음', -1]]) },
        want: (go) => { const a = step(go.inst(go.state, 'buy_supply'), 'sleep'), dig = JSON.parse(JSON.stringify(a.st)); dig.meta.pendingChoicePick = 0; const b = step(dig, 'sleep'), c = step(a.st, 'sleep'); return { ok: a.st.vars.way_feed === 0 && a.st.vars.feed > 5 && a.st.meta.pendingChoice?.id === 'wx_snow_day' && go.look(a.st, 'sky_name') === '폭설' && !go.look(b.st, 'snow_shut') && !!go.look(c.st, 'snow_shut'), say: `${go.look(go.state, 'wx_day_title')} · 사료 5 → 월요일 아침 ${a.st.vars.feed} · 길을 내면 화요일에 열린다 / 두면 ${go.look(c.st, 'snow_wait')}일 뒤` }; } },
    ];
  })() : []),
  // 마을 (town.js) — 문 여는 날 · 고양이 · 장인과 세일 · 낚시 대회 · 옛 술통
  ...(S.vars.some((v) => v.id === 'd_in') ? (() => {
    const HOUSE = { ...LIVING, ...NEWS, order_weeks: 2, feed: 60, credits: 1800, wk_start: 1800, interest_paid: true, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', upg_field: 1, a_bond: 2, a_int: 30, b_bond: 3, b_int: 40, c_bond: 1, c_int: 30, d_bond: 1, d_int: 20, weather: '맑음', temp: 22, debt: 96000 };
    const zones = (n, l, f, i) => ({ town_nature: n, town_leisure: l, town_life: f, town_industry: i, town_nature_old: n, town_leisure_old: l, town_life_old: f, town_industry_old: i }), pick = (go, i) => { const s = JSON.parse(JSON.stringify(go.state)); s.meta.pendingChoicePick = i; const m = engine.sendPhase(S, s, { rng: seededRng('save', 31) }); return { p: m.promptBlock, v: m.state.vars, st: m.state }; };
    return [
      // 6월 3일 일요일 — 어느 구역이든 올리면 새 곳이 열린다. 자연을 올리면 숲속 산책로(나들이할 수 있다)
      { file: '30-문-여는-날', day: 62, woke: true, vars: { ...HOUSE, ...zones(1, 1, 2, 2), credits: 4200, wk_start: 4200, trip: '호수 공원', been_lake: true },
        want: (go) => { const up = applyUpgrade(S, go.state, 'town_nature'), s = JSON.parse(JSON.stringify(go.state)); Object.assign(s.vars, up.changes, { trip: '숲속 산책로' }); return { ok: up.ok && up.deed.includes('어귀에 세운 표지판') && go.look(s, 'town_new') === '숲속 산책로' && !!go.look(s, 'trip_fresh') && !go.look(go.state, 'town_new'), say: `자연을 올리면 — ${up.deed.slice(0, 70)}…` }; } },
      { file: '31-창고-고양이', day: 64, woke: true, choice: 'cat', vars: { ...HOUSE, ...zones(1, 1, 2, 1), mice_n: 1, location: '창고' },
        want: (go) => { const a = pick(go, 0), b = pick(go, 1); return { ok: a.v.cat && !b.v.cat && a.p.includes('이름은 아직 없다') && b.v.feed === 59, say: `들이면 일요일마다 사료 하나 · 이름은 이야기에서 / 보내면 사료 ${b.v.feed}` }; } },
      { file: '32-장인과-세일', day: 69, woke: true, vars: { ...HOUSE, ...zones(3, 2, 5, 2), credits: 3000, wk_start: 3000, craft_on: true, sale_left: 3 },
        want: (go) => { const a = applyUpgrade(S, go.state, 'upg_kitchen'), s = JSON.parse(JSON.stringify(go.state)); Object.assign(s.vars, a.changes); const b = applyUpgrade(S, s, 'upg_bath'), c = applyUpgrade(S, s, 'way_choco'); return { ok: a.changes.credits === 3000 - 225 && b.changes.credits === s.vars.credits - 200 && c.changes.credits === s.vars.credits - 14, say: `부엌 300 → ${3000 - a.changes.credits}cr, 다음 공사는 제값 · 초콜릿 20 → ${s.vars.credits - c.changes.credits}cr` }; } },
      // 6월 3일 일요일 — 밭 1단계 · 목장 1단계. 돈이 있어 바로 올려 볼 수 있다. 둘 다 올리면 5구획과 오리 우리가 열린다
      { file: '35-밭과-우리', day: 62, woke: true, vars: { ...HOUSE, ...zones(1, 1, 2, 1), credits: 4000, wk_start: 4000, interest_paid: true, upg_field: 1, upg_ranch: 1 },
        want: (go) => { const s = JSON.parse(JSON.stringify(go.state)), l = (k) => go.look(s, k), a = [l('plots_open'), l('ranch_egg'), l('ranch_meat')]; for (const id of ['upg_field', 'upg_ranch']) Object.assign(s.vars, applyUpgrade(S, s, id).changes); s.vars.pen_2 = '고기'; const b = [l('plots_open'), l('ranch_egg'), l('ranch_meat')]; return { ok: JSON.stringify([a, b]) === '[[4,4,2],[5,4,6]]' && s.vars.credits === 4000 - 600 - 600, say: `밭 ${a[0]}구획 · 계란 ${a[1]} · 고기 ${a[2]} → 둘 다 올리고 오리 우리에 고기를 고르면 ${b[0]}구획 · 계란 ${b[1]} · 고기 ${b[2]}` }; } },
      { file: '33-낚시-대회', day: 65, woke: true, choice: 'fishing', vars: { ...HOUSE, ...zones(1, 1, 2, 1), ev_no: 1 },
        want: (go) => { const a = pick(go, 0), b = pick(go, 1); return { ok: a.v.credits === 1880 && b.v.credits === 1800 && a.p.includes('상금을 탔다'), say: `나가면 상금까지 ${a.v.credits}cr · 구경만 하면 그대로` }; } },
      { file: '34-옛-술통', day: 66, woke: true, choice: 'barrel', vars: { ...HOUSE, ...zones(1, 1, 2, 1), ev_no: 1, barrel_year: 2187, location: '창고' },
        want: (go) => { const a = pick(go, 0), b = pick(go, 1); return { ok: a.v.liquor === 5 && a.v.liquor_val === 210 && b.v.credits === 1880, say: `따면 특급 술 ${a.v.liquor}병 · 팔면 ${b.v.credits}cr` }; } },
    ];
  })() : []),
  // 생일의 저녁 (birth.js) — 카나타의 100일 전날(상점에서 케이크를 시킬 수 있다)과 내 생일 아침
  ...(S.vars.some((v) => v.id === 'c_in') ? (() => {
    const THREE = { ...LIVING, ...NEWS, feed: 60, credits: 900, wk_start: 900, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', order_good: '식수', order_left: 40, order_weeks: 2, interest_paid: true, weather: '맑음', temp: 23, a_bond: 1, a_int: 40, b_bond: 2, b_int: 35, c_int: 60 };
    const step = (st, id) => { const s = JSON.parse(JSON.stringify(st)); if (id) Object.assign(s, engine.toggleAction(S, s, id).state); const m = engine.sendPhase(S, s, { rng: seededRng('save', 11) }); return { p: m.promptBlock, mid: m.state, st: engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 12) }).state }; };
    const picked = (st, i) => { const s = JSON.parse(JSON.stringify(st)); s.meta.pendingChoicePick = i; return step(s); }, day = (go, st) => go.look(st, 'month') + '/' + go.look(st, 'dom') + ' ' + go.look(st, 'clock');
    return [
      { file: '38-백일-전날', day: 112, woke: true, born: { b: '2187-4-15' }, vars: { ...THREE },
        want: (go) => { const s = JSON.parse(JSON.stringify(go.state)), buy = applyUpgrade(S, s, 'way_bcake'); Object.assign(s.vars, buy.changes || {}); const a = step(s, 'sleep').st, b = step(a, 'sleep').st, c = picked(b, 0); return { ok: buy.ok && go.look(a, 'party_star') === '카나타' && a.vars.it_bcake === 1 && day(go, b) === day(go, a).replace('07:00', '19:00') && b.meta.pendingChoice?.id === 'party' && c.st.vars.cakes === 1 && c.mid.papers.now.some((x) => x.id === 'party_photo'), say: `케이크 ${buy.changes?.credits}cr → ${day(go, a)} ${go.look(a, 'party_name')} → 마감하면 ${day(go, b)} ${b.vars.location} → 촛불을 켜면 카나타 친밀도 ${b.vars.b_int} → ${c.st.vars.b_int}` }; } },
      { file: '39-내-생일', day: 116, woke: true, vars: { ...THREE, my_birth: '07-27', a_birth: '2186-1-1' },
        want: (go) => { const a = step(go.state).st, b = step(a, 'sleep').st, c = picked(b, 0).st; return { ok: go.look(go.state, 'my_due') && a.meta.pendingNotifies.some((x) => x.includes('모르는 척')) && b.meta.pendingChoice?.id === 'my_day' && c.vars.it_cake === 1 && c.vars.location === '휴게실', say: `${day(go, go.state)} → 마감하면 ${day(go, b)} 휴게실 문 앞 → 열면 ${c.vars.party_why}` }; } },
    ];
  })() : []),
  // 가공실 (craft.js) — 넣어 보는 일요일, 내일 아침 다 되는 금요일
  ...(S.vars.some((v) => v.id === 'c_in') ? (() => {
    const THREE = { ...LIVING, ...NEWS, feed: 60, credits: 5000, wk_start: 5000, b_in: true, c_in: true, b_job: '꿀', c_job: '술', order_good: '식수', order_left: 40, order_weeks: 2, interest_paid: true, weather: '맑음', temp: 21, upg_craft: 1, upg_store: 1 };
    return [
      { file: '36-가공실', day: 62, woke: true, vars: { ...THREE, milk: 60, milk_val: 560, honey: 34, honey_val: 640, liquor: 22, liquor_val: 540, water: 20, water_val: 60, fuel: 10, fuel_val: 50 },
        want: (go) => { const s = JSON.parse(JSON.stringify(go.state)); Object.assign(s.vars, applyUpgrade(S, s, 'upg_craft').changes, { vat_1: '브랜디', vat_2: '버터' }); const r = go.inst(s, 'craft_go').vars; return { ok: go.look(go.state, 'weekday') === '일' && s.vars.credits === 3300 && r.vat_1_on === '브랜디' && r.vat_2_on === '버터' && r.liquor === 8 && r.milk === 10, say: `2단계로 올리고 넣으면 브랜디 ${r.vat_1_val}cr · 버터 ${r.vat_2_val}cr (술을 그냥 팔면 14병 ${go.look(s, 'made_brandy_now')}cr)` }; } },
      { file: '37-가공품이-나오는-날', day: 67, woke: true, vars: { ...THREE, upg_craft: 3, vat_1: '치즈', vat_1_on: '치즈', vat_1_left: 1, vat_1_val: 470, vat_2: '위스키', vat_2_on: '위스키', vat_2_left: 1, vat_2_val: 610, vat_3: '꿀빵', milk: 45, milk_val: 400, honey: 12, honey_val: 220 },
        want: (go) => { const a = go.night(go.state), b = go.night(a), c = go.inst(b, 'sell_craft').vars; return { ok: go.look(go.state, 'weekday') === '금' && a.vars.craft_out === '치즈 10덩이 · 위스키 6병' && (a.papers.now || []).some((x) => x.id === 'craft_out') && c.wk_craft === 1080, say: `토요일 아침 ${a.vars.craft_out} → 일요일에 팔면 +${c.wk_craft}cr` }; } },
    ];
  })() : []),
  // 주간 신문 (paper.js) — 두 호가 와 있는 일요일. 글은 작은 모델이 봇의 부탁대로 쓴 것(시험본문/신문-본보기.json). 그냥 오는 것은 다음 월요일이 마지막이다
  ...(S.gazette ? [{ file: '40-신문', day: 83, woke: true, paper: [{ back: 13, vars: { market: '우유 +3 · 연료 −1' } }, { back: 6, vars: { market: '우유 +3 · 연료 −1', town_life_old: 2, lw_order: 250, cast_lw: 2, cast_mem: '카나타의 노래 방송', paper_fest: '개척 기념일 · 정제소 식구도 다 같이 나왔다' } }],
    vars: { ...LIVING, ...NEWS, feed: 60, credits: 900, wk_start: 900, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', a_mood: 70, b_mood: 70, c_mood: 45, order_good: '식수', order_left: 40, order_weeks: 2, interest_paid: true, weather: '맑음', temp: 24, town_nature: 2, town_leisure: 1, town_life: 3, town_industry: 1, town_nature_old: 2, town_leisure_old: 1, town_life_old: 3, town_industry_old: 1, paper_free: 1, cast_wk: 1, cast_mem: '아즈키의 게임 방송', ...week([['맑음', 25], ['맑음', 27], ['비', 22], ['비', 21], ['흐림', 23], ['맑음', 28], ['맑음', 29]]) },
    want: (go) => { const G = SC.require('gazette'), v = G.gazetteView(S, go.state), n = go.night(go.state), i = n.gazette.issues.at(-1), sub = go.inst(n, 'paper_join'), z = v.issue; return { ok: go.look(go.state, 'weekday') === '일' && z.no === 12 && z.lead.t === '의료센터 문이 열렸다' && z.photo.i === 'bg.medical_center.day.clear' && v.prev === 11 && v.fresh && i.no === 13 && i.wait === 1 && !n.vars.paper_free && n.vars.paper_on && sub.vars.credits === n.vars.credits && !!G.auxSpec(S, n), say: `${z.date} ${z.no}호 「${z.lead.t}」 · 앞 호 ${v.prev} · 하루 마감 → ${i.no}호가 원고를 기다린다` }; } }] : []),
  ...(S.gazette ? [{ file: '61-신문의-큰일', day: 83, woke: true,
    vars: { ...LIVING, ...NEWS, feed: 60, credits: 900, wk_start: 900, b_in: true, b_job: '꿀', a_mood: 70, b_mood: 70, order_good: '식수', order_left: 40, order_weeks: 2, interest_paid: true, weather: '맑음', temp: 24, town_nature: 2, town_life: 1, town_nature_old: 2, town_life_old: 1, paper_sub: true, paper_free: 0, fame: T.fame.at[1] + 4, rank_seen: 0, debt_seen: 0, paper_vow_wk: '아즈키', a_bond: 4, a_int: 30, a_vow: true, a_vday: '2187-6-21' },
    want: (go) => { const G = SC.require('gazette'), n = go.night(go.state), spec = J2(G.auxSpec(S, n)); return { ok: go.look(go.state, 'weekday') === '일' && n.vars.paper_rank === T.fame.names[1] && n.vars.paper_vow === '아즈키' && n.vars.paper_vow_wk === '' && n.vars.rank_seen === 1 && !n.vars.paper_debt && spec.includes('불린다') && spec.includes('반지를 나눈 식구: 아즈키'), say: `하루 마감 → 월요일 신문의 기삿거리에 등급 「${n.vars.paper_rank}」 · 반지 ${n.vars.paper_vow}` }; } }] : []),
  // 물려받은 정제소(story.js) — 첫 답이 끝나면 막이 열리는 4월의 월요일 · 회사의 편지가 오는 8월의 화요일. story = { idx 지금 막, day 그 막이 열린 날 }
  { file: '42-서랍-속-열쇠', day: 14, story: { idx: 0, day: 0 }, vars: { ...LIVING, ...NEWS, credits: 900, order_weeks: 2, weather: '맑음', temp: 17 },
    want: (go) => { const n = go.reply(go.state); return { ok: go.look(go.state, 'scn_act') === 'heir' && go.look(n, 'scn_act') === 'key' && J2(n.meta.pendingNotifies).includes('다음 사람에게'), say: `첫 답 뒤에 「${go.look(n, 'scn_label')}」` }; } },
  // 이자가 밀리는 차례 (collect.js) — 안 내고 🌙를 누른다
  { file: '44-이자를-안-낸-일요일', day: 41, hour: 20, vars: { ...LIVING, ...STOCK, ...NEWS, credits: 150, wk_start: 150, order_weeks: 2, weather: '맑음', temp: 21 },
    want: (go) => { const a = go.night(go.state), b = go.reply(a); return { ok: a.vars.arrear === 200 && a.vars.late === 1 && a.vars.credits === 150 && [...(b.papers.now || []), ...(b.papers.wait || [])].some((x) => x.id === 'dun') | [...(a.papers.now || []), ...(a.papers.wait || [])].some((x) => x.id === 'dun'), say: `🌙 → 밀린 이자 ${a.vars.arrear} · 연체 ${a.vars.late} · 독촉장` }; } },
  { file: '45-독촉장의-일요일', day: 48, hour: 20, vars: { ...LIVING, ...STOCK, ...NEWS, credits: 300, wk_start: 300, late: 1, arrear: 200, order_weeks: 2, weather: '맑음', temp: 22 },
    want: (go) => { const a = go.night(go.state), sold = go.inst(go.state, 'sell_milk'), paid = go.inst(sold, 'pay_interest'); return { ok: a.vars.credits === -140 && a.vars.arrear === 0 && a.vars.seize_n === 1 && paid.vars.arrear === 0 && paid.vars.credits === sold.vars.credits - 400, say: `🌙 → 소지금 ${a.vars.credits} / 우유를 팔고 내면 ${sold.vars.credits} → ${paid.vars.credits}` }; } },
  // 구독자와 홍보 (live.js) — 덤이 바뀌기 직전의 홍보 날 · 스스로 켜는 날 · 덤을 받고 파는 일요일
  { file: '46-홍보를-맡긴-월요일', day: 56, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, feed: 60, credits: 2200, wk_start: 2200, order_weeks: 2, fame: 60, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '술', d_job: '홍보', d_mood: 74, d_cond: 80, d_air: 11, subs: 188, cast_top: 3, upg_kitchen: 1, upg_field: 1, bean: 24, beet: 20, veg: 12, egg: 14, weather: '맑음', temp: 20 },
    want: (go) => { const a = go.night(go.state), b = go.reply(a), told = JSON.stringify(b.msgr).includes('방송 구독자'); return { ok: a.vars.d_got === 26 && a.vars.subs === 214 && go.look(a, 'cast_up') === 6 && told && go.look(go.state, 'weekday') === '월', say: `🌙 → 구독자 188 → ${a.vars.subs} · 파는 값 +${go.look(a, 'cast_up')}%` }; } },
  { file: '47-스스로-켜는-방송', day: 57, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, feed: 60, credits: 2200, wk_start: 2200, order_weeks: 2, fame: 60, b_in: true, c_in: true, b_mood: 78, free_who: '카나타', free_no: 1, free_dow: 2, subs: 96, cast_top: 3, weather: '맑음', temp: 20 },
    want: (go) => { const s = go.inst(go.state, 'cast_free'), z = go.night(go.state), b = go.reply(go.state); return { ok: s.vars.cast_on && s.vars.cast_who === '카나타' && s.vars.cast_show === '게임' && go.look(go.reply(s), 'hour') === 19 && z.vars.subs === 98 && JSON.stringify(b.msgr).includes('게임 방송 켜요'), say: `카나타의 ${s.vars.cast_show} 방송 · 안 보고 넘기면 구독자 ${z.vars.subs}` }; } },
  { file: '48-방송-덤이-붙는-장터', day: 62, woke: true, vars: { ...LIVING, ...STOCK, ...NEWS, ...BILL, feed: 60, credits: 1500, wk_start: 1500, order_weeks: 2, fame: 120, b_in: true, c_in: true, d_in: true, d_job: '홍보', d_air: 32, subs: 820, cast_top: 14, weather: '맑음', temp: 21 },
    want: (go) => { const s = go.inst(go.state, 'sell_honey'), worth = go.look(go.state, 'honey_worth'), more = s.vars.wk_promo - go.state.vars.wk_promo; return { ok: more === Math.round(worth * 0.14) && s.vars.credits === 1500 + worth + more, say: `꿀 ${worth}cr + 방송 덤 ${more}cr` }; } },
  // 서약 (vow.js) — 반지를 맞추는 일요일 · 건네는 날 · 서약한 뒤. 셋 다 그동안 이룬 업적은 이룬 것으로 둔다(새것만 뜨게)
  //   49: 카나타가 상애를 가득 채운 7월 1일 일요일. [인연] → [서약]에서 반지를 맞추고 하루를 마치면 월요일 아침 택배로 온다
  //   50: 반지가 온 수요일, 카나타가 쉬는 날. 바로 건네도 되고, 놀이공원에 데이트를 가서 건네도 된다. 그날 밤 하루 마감을 누르면 카나타가 방문을 두드린다
  //   51: 아즈키와 서약한 지 99일째 금요일. 자고 나면 서약 100일이다. 카나타에게 줄 반지도 하나 있다(두 번째 반지)
  ...(S.vars.some((v) => v.id === 'c_in') ? (() => {
    const THREE = { ...LIVING, ...NEWS, feed: 60, order_weeks: 2, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', weather: '맑음', a_mood: 72, b_mood: 70, c_mood: 66 };
    const step = (st, id) => { const x = JSON.parse(JSON.stringify(st)); if (id) { const r = engine.toggleAction(S, x, id); if (!r.armed) throw new Error(id + ' ' + r.blocked); Object.assign(x, r.state); } const m = engine.sendPhase(S, x, { rng: seededRng('save', 21) }); return { p: String(m.promptBlock), mid: m.state, st: engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 22) }).state }; };
    const cert = (x) => (x.mid.papers.now || []).find((p) => p.id === 'vow_cert');
    return [
      { file: '49-반지를-맞추는-일요일', day: 90, woke: true, earned: true, vars: { ...THREE, ...STOCK, ...TOWN(3), credits: 4200, wk_start: 4200, fame: 120, interest_paid: true, temp: 27, a_bond: 4, a_int: 62, b_bond: 4, b_int: 100, c_bond: 2, c_int: 40 },
        want: (go) => { const up = applyUpgrade(S, go.state, 'way_ring'), x = JSON.parse(JSON.stringify(go.state)); Object.assign(x.vars, up.changes || {}); const n = go.night(x);
          return { ok: go.look(go.state, 'weekday') === '일' && go.look(go.state, 'vow_full') === '카나타' && up.ok && up.changes.credits === 4200 - T.vow.ring && n.vars.it_ring === 1 && n.vars.parcel.includes('서약 반지 1개') && go.look(n, 'vow_why') === '누구에게 건넬지 고른다', say: `마음이 가득 찬 사람 ${go.look(go.state, 'vow_full')} · 반지 ${T.vow.ring}cr → 소지금 ${up.changes?.credits} · 월요일 택배 ${n.vars.parcel.trim()}` }; } },
      { file: '50-반지를-건네는-날', day: 44, woke: true, earned: true, vars: { ...THREE, ...TOWN(4), credits: 2400, wk_start: 2400, b_rest: '2일', temp: 22, a_bond: 3, a_int: 35, b_bond: 4, b_int: 100, c_bond: 1, c_int: 52, it_ring: 1, vow_who: '카나타', date_who: '카나타', date_at: '놀이공원', location: '관리 사무실' },
        want: (go) => { const a = step(go.state, 'vow_go'), c = cert(a), b = step(a.st, 'sleep'), z = step(b.st, 'sleep'), far = cert(step(step(go.state, 'date_go').st, 'vow_go'));
          return { ok: a.st.vars.b_vow && a.st.vars.it_ring === 0 && c?.amount === '카나타' && c.photo.bg === 'bg.office.day.clear' && a.p.includes('[서약의 자리] 매니저가 카나타에게') && !!a.st.ach.got.vowed && go.look(b.st, 'hour') === 22 && b.p.includes('[한밤의 방문]') && z.p.includes('[같이 맞은 아침]') && z.p.includes('[서약] 매니저와 반지를 나눈') && far?.sub.includes('놀이공원') && far.photo.bg === 'bg.amusement_park.day.clear',
            say: `건네면 증서(${c?.sub}) · 업적 ${a.st.ach.got.vowed ? '반지의 약속' : '없음'} · 하루 마감 → ${go.look(b.st, 'clock')} 노크 · 다시 → 같이 맞는 아침 · 데이트 가서 건네면 ${far?.sub}` }; } },
      { file: '51-서약한-사이', day: 158, woke: true, earned: true, vars: { ...THREE, ...STOCK, ...TOWN(4), credits: 3000, wk_start: 3000, fame: 160, upg_quarters: 2, temp: 24, a_bond: 4, a_int: 48, a_vow: true, a_vday: '2187-5-31', a_mood: 60, b_bond: 4, b_int: 100, c_bond: 3, c_int: 55, it_ring: 1, vow_who: '카나타' },
        want: (go) => { const n = go.night(go.state), m = go.night(n), plain = go.night((() => { const x = JSON.parse(JSON.stringify(n)); x.vars.a_vow = false; return x; })()), two = step(go.state, 'vow_go');
          return { ok: go.look(go.state, 'a_tie') === '서약' && go.look(go.state, 'a_hi') - go.look(go.state, 'c_hi') >= 0 && String(go.look(n, 'day_name')).includes('아즈키 서약 100일') && m.vars.a_mood - plain.vars.a_mood === T.vow.day && two.st.vars.b_vow && !!two.st.ach.got.two_rings && !two.st.ach.got.vowed?.new && go.look(two.st, 'vow_n') === 2,
            say: `아즈키 사이 ${go.look(go.state, 'a_tie')} · 자고 나면 ${go.look(n, 'day_name')} · 그날 밤 기분 +${m.vars.a_mood - plain.vars.a_mood} · 카나타에게 건네면 서약 ${go.look(two.st, 'vow_n')}명 · 숨은 업적 ${two.st.ach.got.two_rings ? '두 번째 반지' : '없음'}` }; } },
      // 🎊 송년회 (rev 49) — 섣달그믐. 한 해 기록: 식수 319일 치(아쿠아 9,600L · 카나타 620L) · 우유 252일 치(아즈키 2,630병 · 카나타 400병) · 꿀 223일 치(카나타 1,100병 · 아즈키 240병), 아쿠아가 두 번 쓰러졌다
      // 며칠 치로 견줘도 개수로 견줘도 차례가 같게 골랐다 — 1등상 아쿠아(식수), 2등상 아즈키(우유), 3등상 카나타(꿀)
      ...(() => {
        const YEAR = { a_y_milk: 2630, a_y_honey: 240, b_y_milk: 400, b_y_honey: 1100, b_y_water: 620, c_y_water: 9600, c_y_fuel: 380, a_y_work: 221, b_y_work: 198, c_y_work: 176, a_y_fine: 96, b_y_fine: 61, c_y_fine: 40, a_y_talk: 180, b_y_talk: 120, c_y_talk: 90, a_y_pair: 14, c_y_pair: 5, a_y_cast: 22, b_y_cast: 40, a_y_date: 6, c_y_date: 2, b_y_down: 1, c_y_down: 2 };
        const EVE = { ...THREE, ...STOCK, ...TOWN(4), ...YEAR, credits: 5200, wk_start: 5200, fame: 210, upg_quarters: 2, upg_lounge: 2, weather: '흐림', temp: 1, a_bond: 3, a_int: 60, b_bond: 2, b_int: 44, c_bond: 1, c_int: 70, a_sat: 62, b_sat: 58, c_sat: 55 };
        const SAYS = '🥇 1등상 — 아쿠아(식수 9,600L) · 🥈 2등상 — 아즈키(우유 2,630병) · 🥉 3등상 — 카나타(꿀 1,100병) · 💫 꽈당상 — 아쿠아(올해 2번 쓰러졌다)';
        const NB = '\u00a0', CARD = ['🥇', '1등상', '—', '아쿠아(식수 9,600L) · 🥈', '2등상', '—', '아즈키(우유 2,630병) · 🥉', '3등상', '—', '카나타(꿀 1,100병) · 💫', '꽈당상', '—', '아쿠아(2번)'].join(NB), E = T.yearend, card = (x) => (x.st.papers.now || []).find((p) => p.id === 'yearend');
        return [
          { file: '52-송년회의-아침', day: 273, woke: true, earned: true, vars: EVE,
            want: (go) => { const a = step(go.state, 'sleep'), c = card(a), b = step(a.st), z = step(b.st, 'sleep'), up = (id) => a.st.vars[id + '_mood'] - go.state.vars[id + '_mood'];
              return { ok: go.look(go.state, 'month') === 12 && go.look(go.state, 'dom') === 31 && go.look(go.state, 'ye_says') === SAYS && go.look(a.st, 'clock') === '19:00' && a.st.vars.location === '휴게실' && a.p.includes('[송년회] 한 해의 마지막 저녁이다.') && a.p.includes(SAYS) && a.p.includes('한 해의 기록(날 수): 아즈키 — 일한 날 221 · 상급을 낸 날 96 · 매니저와 이야기한 날 180 · 매니저가 일을 거든 날 14 · 방송에 나온 날 22 · 데이트한 날 6 / 카나타') && up('c') === E.all.mood + E.prize.mood[0] + E.joke.mood && up('a') === E.all.mood + E.prize.mood[1] && up('b') === E.all.mood + E.prize.mood[2] && a.st.vars.b_sat - go.state.vars.b_sat === E.all.sat && c?.more === CARD && c.text === '가장 많이 만든 것 — 식수 · 우유 · 꿀' && c.amount === '아쿠아 · 아즈키 · 카나타' && c.photo.people.length === 3 && !!a.st.ach.got.yearend && b.p.includes('[송년회의 밤]') && go.look(z.st, 'month') === 1 && go.look(z.st, 'dom') === 1,
                say: `하루 마감 → ${go.look(a.st, 'clock')} ${a.st.vars.location}에서 송년회 · ${go.look(go.state, 'ye_says')} · 기분 아쿠아 +${up('c')} · 아즈키 +${up('a')} · 카나타 +${up('b')} · 시상 ${c?.title} · 업적 ${a.st.ach.got.yearend ? '한 해의 끝' : '없음'} · 다시 누르면 ${go.look(z.st, 'month')}월 ${go.look(z.st, 'dom')}일` }; } },
          { file: '53-송년회의-저녁', day: 273, hour: 18, woke: true, earned: true, vars: { ...EVE, location: '부엌' },
            want: (go) => { const a = step(go.state), b = step(a.st), c = card(b);
              return { ok: go.look(go.state, 'hour') === 18 && !a.p.includes('[송년회] 한 해') && a.p.includes('시상은 [송년회] 줄이 온 답에서만') && b.p.includes('휴게실의 송년회 자리에서') && a.st.vars.ye_seen === 2187 && a.st.vars.location === '휴게실' && !card(a) && b.p.includes('[송년회] 한 해의 마지막 저녁이다.') && b.p.includes('오늘은 송년회다') && c?.amount === '아쿠아 · 아즈키 · 카나타' && b.st.vars.ye_n === 1,
                say: `저녁 ${go.look(go.state, 'clock')} 부엌 — 첫 답 뒤에 저절로 열려 ${a.st.vars.location}로 · 다음 답이 시상 · 받는 사람 ${c?.amount}` }; } },
        ];
      })(),
      // 🪐 행성 시장 (rev 50) — 열리는 날 · 팔고 지점을 올리는 일요일
      ...(() => {
        const PAID = { ...THREE, ...STOCK, ...TOWN(5), debt: 0, debt0: T.start.debt, interest_paid: true, owed: 0, feed: 60, fame: 420, upg_quarters: 3, upg_kitchen: 2, upg_store: 3, upg_refine: 3, temp: 12, weather: '맑음', a_bond: 3, a_int: 60, b_bond: 2, b_int: 44, c_bond: 1, c_int: 70, story_sent: true, story_reply: '거절', order_good: '우유', order_left: 0, order_weeks: 2 };
        return [
          { file: '54-행성-시장이-열리는-날', day: 350, story: { idx: 4, day: 130 }, woke: true, earned: true, vars: { ...PAID, credits: 18000, wk_start: 18000, pl_wait: 14 },
            want: (go) => { const a = step(go.state), b = step(a.st), c = step(b.st);
              return { ok: !go.state.vars.pl_on && a.st.vars.pl_on === true && go.look(a.st, 'scn_act') === 'beyond' && b.p.includes('협동조합에서 두툼한 봉투가 왔다') && !c.p.includes('협동조합에서 두툼한 봉투가 왔다') && c.p.includes('[행성 시장]') && c.p.includes('벨드라 전역 0%(지점 없음)'),
                say: `첫 답 뒤에 열림 ${a.st.vars.pl_on} · 막 「${go.look(a.st, 'scn_label')}」 · 다음 답이 봉투 장면` }; } },
          { file: '55-행성-시장의-일요일', day: 447, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, credits: 42000, wk_start: 42000, milk: 90, milk_val: 760, honey: 40, honey_val: 700, liquor: 24, liquor_val: 620, water: 120, water_val: 380, fuel: 70, fuel_val: 360, pl_on: true, pl_wait: 99, pl_focus: '고리 정거장', pl_promo: '보통', sh_veldra: 57, br_veldra: 2, gn_veldra: 3, sh_ring: 36, br_ring: 1, gn_ring: -3, rv_at: '고리 정거장', temp: 24 },
            want: (go) => { let s = go.state; for (const id of ['sell_milk', 'sell_honey', 'sell_liquor', 'sell_water', 'sell_fuel']) s = go.inst(s, id); const pre = [go.look(s, 'gp_veldra'), go.look(s, 'gp_ring')], up = applyUpgrade(S, s, 'br_veldra'), shut = applyUpgrade(S, s, 'br_torva'), n = go.night(s);
              return { ok: go.look(s, 'weekday') === '일' && pre[1] === 4 && n.vars.sh_ring === 40 && n.vars.pl_hit === '고리 정거장' && n.vars.pl_ad === 1000 && n.vars.pl_got === 100 && up.ok && s.vars.credits - up.changes.credits === 18000 && !shut.ok && go.look(n, 'pl_torva'),
                say: `다 팔면 오늘 밤 벨드라 +${pre[0] / 2}%p · 정거장 +${pre[1] / 2}%p → 정거장 ${n.vars.sh_ring / 2}% · 판촉비 ${n.vars.pl_ad}cr · 보너스 ${n.vars.pl_got}cr · 토르바가 열림` }; } },
          // 🚀 행성 여행 (rev 51) — 떠나기 전의 월요일 아침 · 둘이 와 있는 리네아의 오후
          // 🏅 명성의 뒤 등급(rev 61) — 「항로의 명가」의 일요일. 지점 값이 10% 싸고, 집중 지역(벨드라)이 이름값만큼 더 오른다. 고리 정거장은 상한에 닿아 둘째 지점을 올릴 수 있다
          { file: '62-이름값의-일요일', day: 447, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, fame: 2600, credits: 42000, wk_start: 42000, milk: 90, milk_val: 760, honey: 40, honey_val: 700, liquor: 24, liquor_val: 620, water: 120, water_val: 380, fuel: 70, fuel_val: 360, pl_on: true, pl_wait: 99, pl_focus: '벨드라 전역', pl_promo: '없음', sh_veldra: 57, br_veldra: 2, sh_ring: 40, br_ring: 1, temp: 24 },
            want: (go) => { let s = go.state; for (const id of ['sell_milk', 'sell_honey', 'sell_liquor', 'sell_water', 'sell_fuel']) s = go.inst(s, id); const up = applyUpgrade(S, s, 'br_ring'), n = go.night(s), plain = go.look({ ...s, vars: { ...s.vars, fame: 420 } }, 'gp_veldra');
              return { ok: go.look(s, 'weekday') === '일' && go.look(s, 'rank_name') === T.fame.names[6] && go.look(s, 'fame_off') === 10 && go.look(s, 'order_base') === 2500 && go.look(s, 'gp_veldra') === plain + 2 && n.vars.sh_veldra === 57 + plain + 2 && up.ok && s.vars.credits - up.changes.credits === 14400 && go.look(s, 'pl_need') === '고리 정거장',
                say: `등급 ${go.look(s, 'rank_name')} · 주문 보너스 ${go.look(s, 'order_base')}cr · 고리 정거장 둘째 지점 ${s.vars.credits - up.changes.credits}cr(이름값 없이 16000) · 벨드라 일요일 밤 +${go.look(s, 'gp_veldra') / 2}%p(이름값 없이 +${plain / 2})` }; } },
          { file: '56-행성-여행의-아침', day: 448, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, credits: 42000, wk_start: 42000, pl_on: true, pl_wait: 99, sh_veldra: 80, br_veldra: 2, sh_ring: 60, br_ring: 2, sh_torva: 50, br_torva: 2, sh_linea: 42, br_linea: 2, sh_core: 6, br_core: 1, pl_focus: '코어 월드', vy_who: '아즈키', vy_to: '휴양 행성 리네아', temp: 24 },
            want: (go) => { const a = step(go.state, 'vy_go'), b = step(a.st, 'sleep'), c = step(b.st, 'sleep'), ph = (c.st.papers.now || []).find((p) => p.id === 'voyage_photo'), four = step({ ...go.state, vars: { ...go.state.vars, vy_who2: '카나타', vy_who3: '아쿠아' } }, 'vy_go');   // four 두 사람을 더 앉혀 넷이 간다
              return { ok: four.st.vars.credits === 42000 - 11200 && !!go.look(go.state, 'vy_port') && four.p.includes('아즈키 · 카나타 · 아쿠아와 넷이서') && go.look(go.state, 'weekday') === '월' && go.look(go.state, 'vy_why') === '' && a.st.vars.location === '리네아 산책로' && a.st.vars.credits === 42000 - 5600 && go.look(a.st, 'clock') === '13:00' && a.p.includes('[여행 중]') && a.p.includes('밀브룩의 소형 우주항에서') && go.look(b.st, 'clock') === '22:00' && b.st.vars.location === '리네아 산책로' && b.p.includes('[여행지의 밤]') && go.look(c.st, 'weekday') === '화' && c.st.vars.location === '숙소' && c.p.includes('[돌아온 아침]') && c.st.vars.a_did === '여행' && ph?.photo.bg === 'bg.linea.night.clear' && a.st.ach.got.voyage_first,
                say: `떠나기 → ${go.look(a.st, 'clock')} ${a.st.vars.location} · 뱃삯 ${42000 - a.st.vars.credits}cr → 하루 마감 → ${go.look(b.st, 'clock')} 그곳의 밤 → 다시 → ${go.look(c.st, 'weekday')} ${go.look(c.st, 'clock')} ${c.st.vars.location} · 사진 ${ph?.photo.bg} · 넷이 가면 ${42000 - four.st.vars.credits}cr` }; } },
          { file: '57-리네아의-오후', day: 448, hour: 16, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, credits: 36400, wk_start: 42000, wk_etc: -5600, pl_on: true, pl_wait: 99, sh_veldra: 80, br_veldra: 2, sh_ring: 60, br_ring: 2, sh_torva: 50, br_torva: 2, sh_linea: 42, br_linea: 2, sh_core: 6, br_core: 1, pl_focus: '코어 월드', vy_on: '휴양 행성 리네아', vy_day: '휴양 행성 리네아', vy_with: '아즈키', vy_week: true, vy_first: true, vs_linea: 1, vd_linea: '2188년 6월 24일 · 아즈키', vs_veldra: 1, vd_veldra: '2188년 6월 3일 · 다 같이', voyages: 2, location: '리네아 산책로', weather: '비', temp: 21 },
            want: (go) => { const vn = SC.require('vn'), sky = vn.stateScene(S, vn.vnConfig(S), go.state, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }).sky, h = step(go.state, 'vy_home'), map = SC.require('map').mapView(S, go.state, engine.makeLookup);
              return { ok: !sky && map.sheet === 'planets' && map.here?.name === '리네아 산책로' && h.st.vars.location === '진입로' && go.look(h.st, 'clock') === '19:00' && h.st.vars.vy_on === '' && h.st.vars.credits === 36400,
                say: `리네아 16시 · 밀브룩은 비지만 무대 날씨 ${sky || '없음'} · 지도는 행성 장 · 먼저 돌아오기 → ${go.look(h.st, 'clock')} ${h.st.vars.location}` }; } },
          // 🏮 행성 축제 (rev 54) — 등불 밀물의 첫날 · 네 축제를 보고 마지막 하나를 남긴 겨울
          { file: '58-등불-밀물의-월요일', day: 504, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, pl_on: true, pl_wait: 99, sh_veldra: 100, br_veldra: 3, sh_ring: 80, br_ring: 2, sh_torva: 70, br_torva: 2, sh_linea: 60, br_linea: 2, pl_focus: '코어 월드', credits: 62000, wk_start: 62000, sh_core: 20, br_core: 1, vy_who: '아즈키', vy_to: '휴양 행성 리네아', temp: 27, vs_veldra: 1, vd_veldra: '2188년 6월 3일 · 다 같이', vp_veldra: '2188년 6월 3일 · 다 같이', vq_veldra: 2188, voyages: 1 },
            want: (go) => { const buy = engine.runInstant(S, go.state, 'vf_buy'), a = step(buy.state, 'vy_go'), b = step(a.st, 'sleep'), c = step(b.st, 'sleep'), ph = (c.st.papers.now || []).find((p) => p.id === 'voyage_photo'), plain = step(go.state, 'vy_go');
              return { ok: go.look(go.state, 'weekday') === '월' && go.look(go.state, 'vf_now') === '휴양 행성 리네아' && buy.done && a.st.vars.credits === 62000 - 25000 - 5600 && go.look(a.st, 'clock') === '20:00' && a.p.includes('등불 밀물') && a.p.includes('정제소의 것이다') && plain.p.includes('리네아 식품의 것이다') && go.look(b.st, 'clock') === '22:00' && ph?.photo.bg === 'bg.linea_fest' && go.look(c.st, 'vf_stamps') === 2 && c.st.vars.vb_linea === 6,
                say: `간판 ${62000 - buy.state.vars.credits}cr → 떠나기 → ${go.look(a.st, 'clock')} 축제 → 하루 마감 → ${go.look(b.st, 'clock')} → 다시 → ${go.look(c.st, 'weekday')} ${go.look(c.st, 'clock')} · 사진 ${ph?.photo.bg} · 축제 도장 ${go.look(c.st, 'vf_stamps')}` }; } },
          { file: '59-마지막-축제', day: 686, story: { idx: 5, day: 352 }, woke: true, earned: true, vars: { ...PAID, pl_on: true, pl_wait: 99, sh_veldra: 100, br_veldra: 3, sh_ring: 80, br_ring: 2, sh_torva: 70, br_torva: 2, sh_linea: 60, br_linea: 2, pl_focus: '코어 월드', credits: 88000, wk_start: 88000, sh_core: 90, br_core: 3, vy_who: '다 같이', vy_to: '토르바 광산 위성', temp: -3, voyages: 6,
            ...Object.fromEntries([['veldra', '2188년 6월 3일 · 다 같이'], ['ring', '2188년 7월 7일 · 카나타'], ['linea', '2188년 8월 18일 · 아즈키'], ['core', '2188년 11월 24일 · 다 같이']].flatMap(([k, d]) => [['vs_' + k, 1], ['vd_' + k, d], ['vp_' + k, d], ['vq_' + k, 2188]])), vg_linea: 1 },
            want: (go) => { const a = step(go.state, 'vy_go'), b = step(a.st, 'sleep'), c = step(b.st, 'sleep'), ids = (x) => (x.st.papers.now || []).map((p) => p.id);
              return { ok: go.look(go.state, 'weekday') === '월' && go.look(go.state, 'vf_now') === '토르바 광산 위성' && go.look(a.st, 'clock') === '19:00' && a.p.includes('첫 쇳물 축제') && go.look(a.st, 'vf_stamps') === 5 && !ids(a).includes('voyage_tour') && ids(c).includes('voyage_tour') && ids(c).includes('voyage_photo') && !!c.st.ach.got.fest_five,
                say: `떠나기 → ${go.look(a.st, 'clock')} 토르바의 축제 → 하루 마감 두 번 → ${go.look(c.st, 'weekday')} ${go.look(c.st, 'clock')} · 나온 종이 ${ids(c).join(' · ')}` }; } },
        ];
      })(),
    ];
  })() : []),
  { file: '43-회사의-편지', day: 127, story: { idx: 4, day: 123 }, vars: { ...LIVING, ...STOCK, ...NEWS, feed: 60, credits: 2600, wk_start: 2600, order_weeks: 2, fame: 60, a_bond: 1, a_int: 60, weather: '맑음', temp: 27, upg_quarters: 1 },
    want: (go) => { const c = go.reply(go.state).meta.pendingChoice, ev = S.rules.events.find((e) => e.id === 'story_letter'); return { ok: c?.id === ev.id && ev.choices.length === 3, say: `첫 답 뒤에 편지 — 고를 것 ${ev.choices.length}가지` }; } },
  // 🔓 차례로 열리는 앱 (rev 62) — 새로 시작한 판(seq_on). 나머지 세이브는 하던 판이라 앱이 다 열려 있다
  { file: '63-차례로-첫-월요일', day: 0, vars: { ...LIVING, ...NEWS, ...OPENED([]), order_weeks: 2, credits: 800, weather: '맑음', temp: 14 },
    want: (go) => { const tabs = shown(go.state), n = go.night(go.state); return { ok: go.look(go.state, 'weekday') === '월' && tabs.length === 13 && go.look(go.state, 'apps_new') === '같이 일하기 · 인연 · 신문 · 업적' && !tabs.includes('works') && !tabs.includes('cast') && go.look(n, 'apps_new') === '나들이 · 지도',
      say: '홈의 앱 ' + tabs.length + '개 · 오늘 열린 것 ' + go.look(go.state, 'apps_new') + ' · 하루 마감 → ' + go.look(n, 'apps_new') }; } },
  { file: '64-차례로-첫-장터-날', day: 6, vars: { ...STOCK, ...NEWS, ...BILL, ...OPENED(['pair', 'bonds', 'paper', 'medals', 'trip', 'map', 'skill']), credits: 1400, wk_start: 1400, feed: 6, power: 100, weather: '맑음', temp: 16, bean: 6, beet: 4, ...sk('a', { milk: 10 }) },
    want: (go) => { const tabs = shown(go.state), up = applyUpgrade(S, go.state, 'upg_made'), town = shown({ ...go.state, vars: { ...go.state.vars, fame: 40 } }); return { ok: go.look(go.state, 'weekday') === '일' && tabs.length === 20 && go.look(go.state, 'apps_new') === '시설 · 배양조 · 일기예보 · 달력' && up.ok && !tabs.includes('town') && town.includes('town'),
      say: '홈의 앱 ' + tabs.length + '개 · 오늘 열린 것 ' + go.look(go.state, 'apps_new') + ' · 생산실 공사 ' + (up.ok ? '됨' : '안 됨') + ' · 밀브룩은 아직 닫힘' }; } },
  { file: '65-투자-제안이-오는-날', day: 33, vars: { ...LIVING, ...STOCK, ...NEWS, ...OPENED(WEEK1), milk: 50, milk_val: 420, order_left: 45, order_weeks: 1, fame: 28, credits: 1900, wk_start: 1900, weather: '맑음', temp: 19, ...sk('a', { milk: 24 }) },
    want: (go) => { const a = go.reply(go.state), b = go.inst(a, 'deliver'), c = go.reply(b), papers = [...(c.papers.now || []), ...(c.papers.wait || [])].map((x) => x.id), talk = c.msgr.rooms.find((r) => r.key === 'coop').msgs.map((m) => m.title);
      return { ok: !shown(go.state).includes('town') && go.look(b, 'rank') === 1 && shown(b).includes('town') && papers.includes('town_offer') && talk.includes('밀브룩의 투자 제안') && go.look(c, 'apps_new').includes('밀브룩'),
        say: '납품 전 명성 28 · 밀브룩 닫힘 → 납품 → ' + go.look(b, 'rank_name') + ' · 밀브룩 열림 · 제안서 ' + (papers.includes('town_offer') ? '한 장' : '없음') + ' · 톡 ' + (talk.includes('밀브룩의 투자 제안') ? '옴' : '안 옴') }; } },
  { file: '66-방송-세트를-사는-날', day: 15, vars: { ...LIVING, ...NEWS, ...OPENED(WEEK1), credits: 1200, wk_start: 1200, a_mood: 70, a_cond: 70, weather: '맑음', temp: 18, ...sk('a', { milk: 14 }) },
    want: (go) => { const up = applyUpgrade(S, go.state, 'way_kit'), s = { ...go.state, vars: { ...go.state.vars, ...up.changes } }, n = go.night(s);
      return { ok: up.ok && !shown(go.state).includes('cast') && s.vars.credits === 1200 - T.unlock.kit && n.vars.it_kit === 1 && shown(n).includes('cast') && go.look(n, 'apps_new') === '방송' && String(n.vars.parcel).includes('방송 세트'),
        say: '방송 앱 닫힘 · 방송 세트 ' + (1200 - s.vars.credits) + 'cr → 하루 마감 → 택배 ' + n.vars.parcel.trim() + ' · 방송 앱 열림' }; } },
  // 요일별 배정 (rev 66) — 콩 스튜와 계란찜을 번갈아 짜 둔 월요일. 목요일은 항해자의 날이다. 화 · 금을 꿀로 바꿔 요리에 맞춰 보고, ⏩로도 넘겨 본다
  { file: '68-요일별-배정', day: 7, vars: { ...LIVING, ...NEWS, credits: 900, wk_start: 900, feed: 40, bean: 12, egg: 12, a_job: '우유', a_rest: '0일', a_mood: 75, a_cond: 95, ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((k) => ['menu_' + k, k % 3 === 2 ? '계란찜' : '콩 스튜'])), weather: '맑음', temp: 18, ...sk('a', { milk: 9, honey: 1 }) },
    want: (go) => { const M = SC.require('schedule'), by = Object.fromEntries(S.vars.map((v) => [v.id, v])), put = (s, day, job) => ({ ...s, vars: { ...s.vars, ...M.applyCrewPick(M.scheduleConfig(S), by, s.vars, 'a', 'day', job, day).changes } });
      const s = put(put(go.state, '화', '꿀'), '금', '꿀'), top = engine.weekPanel(S, s).map((d) => d.text), a = go.night(s), b = go.night(a);
      return { ok: a.vars.a_did === '우유' && b.vars.a_did === '꿀' && top[1].includes('꿀') && top[3].includes('항해자의 날') && s.vars.a_week.join() === '화:꿀,금:꿀', say: '화 · 금을 꿀로 → 월 ' + a.vars.a_did + ' · 화 ' + b.vars.a_did + ' · 맨 위: ' + top.join(' | ') }; } },
  // 🕹️ 휴게실 놀이판 (rev 67) — 식구들이 벌써 놀이판을 꺼낸 일요일 아침. 태블릿 → 할 일의 🎲 줄(또는 [시설] → [휴게실])에서 바로 연다. 물건마다 하나씩, 끼는 방법이 서로 다르다
  ...(['b', 'c', 'h'].every((id) => S.vars.some((v) => v.id === id + '_in')) ? [
    ['69-휴게실-트럼프', '트럼프', '아즈키', '카멜리아', true, 'thief poker', 'ooo'], ['70-휴게실-체스와-오목', '체스·오목 세트', '아즈키', '', true, 'chess omok', 'oox'], ['71-휴게실-다트판', '다트판', '카나타', '아쿠아', false, 'darts', 'xxo'],
    ['72-휴게실-당구대', '당구대', '카멜리아', '아쿠아', true, 'pool', 'ooo'], ['73-휴게실-게임기', '2인용 게임기', '아즈키', '카나타', true, 'fleet race fight', 'o-o'],
  ].map(([file, item, a, b, invite, games, ways]) => ({ file, day: 20, woke: true, earned: true, vars: { ...LIVING, ...NEWS, credits: 1500, wk_start: 1500, feed: 40, b_in: true, c_in: true, h_in: true, a_mood: 70, b_mood: 70, c_mood: 70, h_mood: 70, upg_lounge: 3, ...Object.fromEntries(T.games.items.map((x) => ['it_' + x.v, 1])),
    game_day: 21, game_item: item, game_a: a, game_b: b, game_scene: 1, game_invite: invite, location: '휴게실', weather: '맑음', temp: 19 },
    want: (go) => { const A = SC.require('arcade'), v = A.arcadeView(S, go.state), g = v.games[0], mark = ['play', 'stand', 'watch'].map((k) => (g[k] ? (g[k].ok ? 'o' : 'x') : '-')).join(''), mode = g.play.ok ? (g.stand ? 'stand' : 'play') : 'watch', t = A.arcadeTable(S, go.state, { game: g.id, mode }, 'save');
      const told = JSON.parse(JSON.stringify(go.state)), out = A.record(S, told, { game: g.id, line: g.name + ': 시험 삼아 적은 줄.', win: 0, lose: 1, names: t.names }); Object.assign(told.vars, out.changes);
      const say1 = String(engine.sendPhase(S, go.state, { rng: seededRng('save', 4) }).promptBlock), say2 = String(engine.sendPhase(S, told, { rng: seededRng('save', 4) }).promptBlock);
      return { ok: v.open && v.item === item && v.games.map((x) => x.id).join(' ') === games && mark === ways && !t.blocked && t.names.includes('매니저') === (mode !== 'watch') && say1.includes('[휴게실 놀이]') && say2.includes('[휴게실 결과]') && say2.includes('시험 삼아 적은 줄') && go.reply(told).vars.game_result === '',
        say: item + ' — ' + v.players.join(' · ') + (invite ? ' · 손짓함' : ' · 둘이서') + ' · ' + games + ' · 같이/대타/구경 ' + mark + ' · ' + t.names.join(' 대 ') }; } })) : []),
  // ⏩와 나들이 약속 (rev 68) — 카나타와 한 약속이 내일(화요일)까지인 월요일 아침. ⏩를 걸고 보내면 일요일까지 안 가고 화요일 아침에 선다. 화요일은 카나타가 쉬는 날이라 바로 나들이를 갈 수 있다
  ...(S.vars.some((v) => v.id === 'd_in') ? [{ file: '74-약속과-빨리-가기', day: 42, woke: true, vars: { ...LIVING, ...NEWS, ...TOWN(4), feed: 90, credits: 2400, wk_start: 2400, b_in: true, c_in: true, d_in: true, b_job: '꿀', c_job: '식수', d_job: '연료', b_rest: '3일', weather: '맑음', temp: 21, a_bond: 2, a_int: 30, b_bond: 3, b_int: 40, c_bond: 1, c_int: 30, d_bond: 1, d_int: 20, a_mood: 72, b_mood: 80, c_mood: 66, d_mood: 70, pledge: '카나타', pledge_left: 2, pledge_no: 1, date_who: '카나타', date_at: '놀이공원' },
    want: (go) => { const on = engine.armFastForward(S, go.state, true), m = engine.sendPhase(S, on.state, { rng: seededRng('save', 7) }), st = engine.outputPhase(S, m.state, {}, {}, { rng: seededRng('save', 8) }).state, r = m.state.meta.ffRan || {}, again = engine.armFastForward(S, st, true), t = JSON.parse(JSON.stringify(st)); t.meta.armed.date_go = true; const kept = engine.sendPhase(S, t, { rng: seededRng('save', 5) }).state;
      return { ok: on.armed && r.days === 1 && r.stop === 'crisis' && r.to === '화' && st.vars.pledge === '카나타' && st.vars.b_int === 40 && String(m.promptBlock).includes('카나타와 약속한 나들이가 오늘까지다') && String(again.blocked).includes('카나타와 약속한 나들이가 오늘까지다') && go.look(st, 'todo_line') === '나들이 약속이 오늘까지' && go.look(st, 'date_why') === '' && kept.vars.pledge === '' && kept.vars.pledges === 1 && engine.armFastForward(S, kept, true).armed,
        say: `⏩ → ${r.to}요일 아침에 멈춤(${r.days}일) · 챙길 일 「${go.look(st, 'todo_line')}」 · 다시 걸면 「${again.blocked}」 · 나들이를 가면 지킨 약속 ${kept.vars.pledges} → 다시 걸린다` }; } }] : []),
  // 통신판매 — 택배가 온 화요일 아침. 물건이 갈래마다 있어 바로 건네 볼 수 있고, 돈이 있어 더 살 수 있다
  { file: '13-통신판매', day: 15, vars: { ...LIVING, ...NEWS, credits: 900, feed: 2, a_mood: 48, a_cond: 45, it_pudding: 2, it_choco: 1, it_cake: 1, it_gel: 1, it_magazine: 1, parcel: '푸딩 2개 초콜릿 1개 케이크 1개 마사지 젤 1개 성인잡지 1개', gift_what: '푸딩', ...(S.vars.some((v) => v.id === 'b_in') ? { b_in: true, b_mood: 55, b_cond: 60 } : {}), weather: '맑음', temp: 20 },
    want: (go) => { const s = go.inst(go.state, 'give'), up = applyUpgrade(S, s, 'way_cake'); return { ok: s.vars.a_mood === 55 && s.vars.it_pudding === 1 && up.ok && up.changes.credits === 860, say: `아즈키에게 푸딩 → 기분 ${s.vars.a_mood} · 케이크 주문 → ${up.changes?.credits}cr` }; } },
  // 숙련도와 별미 — 아즈키의 우유가 내일이면 S. 부엌 3단계에 재료가 넉넉한 일요일이라 식단을 짜 볼 수 있다
  ...(S.vars.some((v) => v.id === 'c_in') ? [{ file: '14-숙련도와-식단', day: 41, vars: { ...LIVING, ...STOCK, ...NEWS, ...BILL, credits: 3200, wk_start: 3200, b_in: true, c_in: true, b_job: '꿀', c_job: '식수', upg_kitchen: 3, upg_field: 2, upg_ranch: 2, upg_store: 1, bean: 18, beet: 14, veg: 18, egg: 16, meat: 10, menu_1: '별미 농장 비빔밥', menu_2: '콩 오믈렛', menu_3: '비움', menu_4: '농장 비빔밥', menu_5: '보양 전골', menu_6: '비움', a_apt: '단백', b_apt: '난황', c_apt: '수분', ...sk('a', { milk: 69, liquor: 9 }), ...sk('b', { honey: 36 }), ...sk('c', { water: 12, fuel: 3 }), weather: '맑음', temp: 20 },
    want: (go) => { const n = go.night(go.night(go.state)); return { ok: n.vars.ate === '별미 농장 비빔밥' && n.vars.b_got === 6 + 2 && n.vars.c_got === 32 + 10 && go.look(n, 'a_ranks')[0] === 'S', say: `월요일 ${n.vars.ate} → 우유 ${n.vars.a_got} · 꿀 ${n.vars.b_got} · 식수 ${n.vars.c_got} · 아즈키 ${go.look(n, 'a_ranks')}` }; } }] : []),
  // 무대의 날씨 — 밭(바깥)에서 시작한다. 숙소로 들어가면 그쳐야 한다
  ...[['7-비-오는-밭', '비', 17], ['8-눈-내리는-밭', '눈', -2]].map(([file, weather, temp]) => ({ file, day: 14, hour: 12, vars: { ...LIVING, ...NEWS, credits: 900, ...(S.vars.some((v) => v.id === 'b_in') ? { b_in: true } : {}), location: '밭', weather, temp },
    want: (go) => { const vn = SC.require('vn'), sky = vn.stateScene(S, vn.vnConfig(S), go.state, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }).sky; return { ok: sky === (weather === '비' ? 'rain' : 'snow') && go.look(go.state, 'hour') === 12, say: `밭 · 12시 · 무대 날씨 ${sky}` }; } })),
];

const J2 = (x) => JSON.stringify(x || []);
const known = new Set(S.vars.map((v) => v.id));
const PAPERS = JSON.parse(fs.readFileSync(path.join(__dirname, '시험본문', '신문-본보기.json'), 'utf8'));
function build({ day, hour = 7, vars, choice, woke, earned, born = {}, paper = [], story }) {
  const st = engine.initState(S);
  st.meta.setupDone = true;
  const lost = Object.keys(vars).filter((k) => !known.has(k));
  if (lost.length) throw new Error(`봇에 없는 변수: ${lost.join(', ')}`);
  // 첫 화면은 지났고 이자 유예도 없는 판 — 점검은 규칙이 다 도는 자리에서
  Object.assign(st.vars, { begun: true, debt0: st.vars.debt, a_apt: '없음', a_birth: '2187-4-1', location: '숙소', feed: 10 }, vars);
  // 뒷이야기 — 다른 것을 보는 세이브에 끼어들지 않게, 열쇠까지 나온 판으로 두고 다음 막은 두 주 뒤로 민다
  const tale = story || (day + 1 >= T.story.key ? { idx: 1, day: day + 1 } : null); if (tale) Object.assign(st.vars, { scn_idx: tale.idx, scn_turns: 5, story_day: tale.day });
  if (woke) {   // 벌써 같이 지내던 식구 — 태어난 날을 고르게 나눠 적는다(4월 15일부터)
    const more = S.schedule.crew.map((c) => c.id).filter((id) => id !== 'a' && st.vars[`${id}_in`]), T0 = SC.require('time'), zero = st.vars[EPOCH_KEY];
    more.forEach((id, i) => { const c = T0.calendarOf(zero + Math.round(14 + (day - 21) * i / more.length) * 1440); st.vars[`${id}_birth`] = born[id] || `${c.y}-${c.m}-${c.d}`; });
  }
  st.vars[EPOCH_KEY] += (day + 1) * 1440 + (hour - 8) * 60;   // 시작은 4월 1일 08:00
  if (woke) for (const e of S.rules.events) if (/_wake$/.test(e.id) || (/^(town|rank)_/.test(e.id) && SC.require('expr').evaluate(e.when, engine.makeLookup(S, st.vars), null))) st.meta.firedOnce[e.id] = true;   // 마을이 달라진 소식과 새 등급도 벌써 들은 것으로
  // 지난 신문 — 그 월요일로 돌아가 내고, 써 둔 글을 싣는다
  if (paper.length) st.gazette = { seen: 0, issues: [] };
  paper.forEach(({ back, vars: then = {} }, i) => { const G = SC.require('gazette'), p = JSON.parse(JSON.stringify(st)); Object.assign(p.vars, then); p.vars[EPOCH_KEY] -= back * 1440; if (!G.press(S, p) || !G.fill(S, p, PAPERS[i])) throw new Error(`신문을 못 실었다: ${back}일 전`); st.gazette = p.gazette; });
  if (paper.length) st.gazette.seen = st.gazette.issues.at(-2)?.no ?? 0;
  if (choice) {
    const ev = [...S.rules.events, ...S.rules.randomEvents.table].find((e) => e.id === choice);
    const seen = (ev.effects || []).find((e) => e.set === 'day_seen'); if (seen) st.vars.day_seen = String(SC.require('expr').evaluate(seen.expr, engine.makeLookup(S, st.vars), null));
    st.vars.ev_dow = engine.makeLookup(S, st.vars)('dow');
    st.meta.pendingChoice = { id: choice, turn: st.meta.turn };
    st.meta.pendingNotifies.push(engine.renderTemplate(ev.notify, engine.makeLookup(S, st.vars)));   // 사건 글의 {이름}은 터질 때의 값으로 채워져 간다
  }
  if (earned) { const r = engine.reconcileState(S, JSON.parse(JSON.stringify(st))); engine.earn(S, r, 'send'); st.ach = { ...r.ach, now: [], wait: [], tell: [] }; }   // 그동안 이룬 업적은 이룬 것으로 — 누르는 순간 새것만 뜨게
  return st;
}
class Mem { constructor() { this.m = new Map(); } async get(k) { return this.m.get(k) ?? null; } async set(k, v) { this.m.set(k, v); } async remove(k) { this.m.delete(k); } async keys() { return [...this.m.keys()]; } }

(async () => {
  let bad = 0;
  const files = [];
  for (const c of CASES) {
    const data = { simcoreSave: 1, schemaName: S.meta.name, chatId: null, lastOutIndex: -1, current: build(c), snapshots: {} };
    // 플러그인이 하는 그대로 다른 채팅에 가져와 보고, 거기서 단추를 눌러 본다
    const session = new SimSession(S, new Mem(), { chatId: 'check' });
    await session.init(-1);
    const res = await session.importData(JSON.parse(JSON.stringify(data)), 0);
    const state = session.current, same = Object.keys(c.vars).filter((k) => JSON.stringify(state.vars[k]) !== JSON.stringify(c.vars[k]));
    const go = {
      state, look: (s, k) => engine.makeLookup(S, s.vars)(k),
      inst: (s, id) => { const r = engine.runInstant(S, s, id); if (!r.done) throw new Error(`${id} 못 함: ${r.blocked}`); return r.state; },
      night: (s) => { const o = engine.sendPhase(S, engine.toggleAction(S, s, 'sleep').state, { rng: seededRng('save', 9) }).state; delete o.meta.firedThisSend; return o; },
      reply: (s) => engine.outputPhase(S, engine.sendPhase(S, s, { rng: seededRng('save', 2) }).state, {}, {}, { rng: seededRng('save', 3) }).state,
      pick: (s, i) => { const t = JSON.parse(JSON.stringify(s)); t.meta.pendingChoicePick = i; return engine.sendPhase(S, engine.toggleAction(S, t, 'sleep').state, { rng: seededRng('save', 1) }).state; },
    };
    let r; try { r = c.want(go); } catch (e) { r = { ok: false, say: e.message }; }
    const ok = res?.ok && !same.length && r.ok;
    if (!ok) bad++;
    console.log(`  ${ok ? '✓' : '❗'} ${c.file} — ${go.look(state, 'month')}월 ${go.look(state, 'dom')}일 ${go.look(state, 'weekday')} · ${r.say}${same.length ? ' · 값이 바뀜: ' + same : ''}`);
    files.push([c.file, data]);
  }
  if (bad) { console.log(`\n❗ ${bad}건 — 저장하지 않는다`); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  for (const [f, d] of files) fs.writeFileSync(path.join(OUT, f + '.json'), JSON.stringify(d, null, 1) + '\n');
  console.log(`\n저장: 점검세이브/ ${files.length}개`);
})();
