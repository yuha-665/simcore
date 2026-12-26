'use strict';
// 눈 속의 난로 — 검사기 · 규칙 시험 · 60일 굴려 보기. snow-vars.js가 저장하기 전에 부른다(혼자 돌리려면 node 설원/test-snow.js).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, E = SC.require('engine'), { validateSchema } = SC.require('validate'), { renderStatusHtml } = SC.require('render');
const mul = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** 진짜 엔진으로 한 판 — now(단추 바로 처리) · turn(전송 + 응답 하나) */
function game(S, seed, hard) {
  const rng = mul(seed); let st = E.initState(S); st.meta.setupDone = true;
  const g = {
    get st() { return st; }, v: (id) => E.makeLookup(S, st.vars)(id), ok: (id) => E.actionAvailability(S, st, S.actions.find((a) => a.id === id)).ok,
    now: (id) => { const r = E.runInstant(S, st, id); if (!r.done) throw Error(`${id}: ${r.blocked}`); st = r.state; },
    turn: (act, aux = {}, o = {}) => {
      if (act) { const r = E.toggleAction(S, st, act); if (r.blocked) throw Error(`${act}: ${r.blocked}`); st = r.state; }
      const a = E.sendPhase(S, st, { rng, userText: o.user || '' }), b = E.outputPhase(S, a.state, aux, {}, { rng, seenText: o.seen || '', dayPassed: !!o.day, clock: o.clock || null });
      st = b.state; return { prompt: a.promptBlock, sent: a.state.vars, out: b };
    },
  };
  if (hard) g.now({ 평화: 'pick_peace', 보통: 'pick_normal', 위험: 'pick_danger' }[hard]);
  return g;
}

/** 놀이 방식 — care(밤 불을 채우고 눈보라엔 쉰다) · 0이면 되는대로. 하루에 전송이 몇 번인지도 센다 */
function live(S, seed, hard, care, days = 60) {
  const g = game(S, seed, hard), v = g.v, log = { down: 0, turns: 0, fixed: null, low: 100, cold: 0, minHp: 100, hist: [] };
  const goes = { 숲길: 'go_forest', 주택가: 'go_town', 상가: 'go_mall', 기차역: 'go_station', 관측소: 'go_obs', 호수: 'go_lake' }, stockFood = () => v('cans') + v('fish') * 0.85;
  const turn = (act) => { const was = v('down_day'); g.turn(act); log.turns++; if (was < 0 && v('down_day') >= 0) log.down++; log.minHp = Math.min(log.minHp, v('hp')); };
  const meal = () => { const lim = care ? 55 : 30; while (v('water') < lim + 10 && g.ok('drink')) g.now('drink'); while (v('food') < lim && (g.ok('eat_fish') || g.ok('eat'))) g.now(g.ok('eat_fish') ? 'eat_fish' : 'eat'); while (v('az_food') < lim + 5 && (g.ok('feed_fish') || g.ok('feed'))) g.now(g.ok('feed_fish') ? 'feed_fish' : 'feed'); if (v('hp') < 50 && g.ok('use_med')) g.now('use_med'); };
  const stoke = (to) => { while (v('fire') < to && g.ok('add_wood')) g.now('add_wood'); };
  const water = () => { while (v('bottles') < (care ? 4 : 2) && g.ok('melt')) g.now('melt'); };
  turn(null);
  let guard = 0;
  while (v('elapsed') < days && guard++ < 4000) {
    if (v('down_day') >= 0) { turn(null); continue; }
    if (v('loc') === '대피소') {
      if (care && v('close') && v('fire') > 0 && v('warmth') > 80 && v('weather') !== '눈보라') { if (g.ok('apart')) g.now('apart'); }
      meal(); stoke(care ? 4 : 1); water(); meal();
      const h = v('hour'), late = h >= 19 || h < 5;
      if (late) { if (care) { stoke(Math.min(12, v('sleep_h'))); if (!v('close')) g.now('near'); } else stoke(4); turn('sleep'); log.hist.push([v('elapsed'), Math.round(v('warmth')), v('cans'), v('fish'), v('wood'), v('parts'), log.down]); continue; }
      const storm = v('weather') === '눈보라', need = v('need_parts'), H = 18 - h - v('minute') / 60;
      if (care && (storm && stockFood() > 1 || v('warmth') < 60 || H < 3)) { turn('rest'); continue; }
      let to = null;
      if (v('radio') === '고장' && v('parts') >= need && H >= 8 && stockFood() >= 3) to = '관측소';
      else if (v('wood') < (care ? 10 : 4)) to = '숲길';
      else if (stockFood() < (care ? 7 : 4)) to = v('left_lake') >= 4 ? '호수' : (v('left_mall') >= 4 && H >= 6 ? '상가' : '주택가');
      else if (v('radio') === '고장' && v('parts') < need && H >= 8) to = '기차역';
      else to = v('left_forest') >= 4 ? '숲길' : '호수';
      if (!v('close')) g.now('near');
      turn(goes[to]);
    } else {
      meal();
      if (v('loc') === '관측소') { if (g.ok('fix_radio')) { turn('fix_radio'); continue; } if (g.ok('send_signal')) { turn('send_signal'); log.fixed ??= v('elapsed'); continue; } turn('go_home'); continue; }
      const back = v('here_min') * v('slow') / 60, cold = Math.max(0, v('loss_out')), H = 18 - v('hour') - v('minute') / 60;
      const safe = v('warmth') - cold * (back + (v('roofed') ? 0.5 * 0 : 2)) > (care ? 20 : 0) && (care ? H - 2 > back - 1 : true);
      const s = v('loc') === '호수' ? 'fish_up' : 'search'; if (g.ok(s) && safe && !v('night')) turn(s); else turn('go_home');
    }
    log.low = Math.min(log.low, v('warmth'));
  }
  return { ...log, end: g };
}

function run(S, { quiet = false } = {}) {
  let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; if (!c || !quiet) console.log(`  ${c ? '✓' : '❗'} ${n}${x !== '' ? ' → ' + x : ''}`); };
  console.log('━━ 검사기 ━━');
  const r = validateSchema(S); ok('오류 0 · 경고 0', !r.errors.length && !r.warnings.length, [...r.errors, ...r.warnings].map((e) => `${e.path} ${e.msg}`).join('\n      ') || `변수 ${S.vars.length} · 액션 ${S.actions.length}`);
  if (r.errors.length) return false;

  console.log('━━ 규칙 ━━');
  const near = (a, b, d = 0.6) => Math.abs(a - b) <= d;
  { const g = game(S, 1); g.turn(null); const f0 = g.v('food'); g.turn(null, {}, {}); ok('시간이 안 흐르면 아무것도 안 준다', g.v('food') === f0 && g.v('fire') === 3); }
  { const a = game(S, 1), b = game(S, 1); a.turn(null); b.turn(null); a.turn(null, {}, { clock: '12:00' }); for (const c of ['09:00', '10:00', '11:00', '12:00']) b.turn(null, {}, { clock: c });
    ok('네 시간을 한 번에 보내나 나눠 보내나 같다', near(a.v('food'), b.v('food'), 0.1) && near(a.v('water'), b.v('water'), 0.1) && near(a.v('warmth'), b.v('warmth'), 1.5), `${a.v('warmth').toFixed(1)} / ${b.v('warmth').toFixed(1)}`); }
  { const g = game(S, 1); g.turn(null); g.turn('go_forest', { loc: '숲길', out_min: 30, skip_min: 30 }, { clock: '09:10' }); ok('단추로 걸은 시간을 보조가 또 세지 못한다', g.v('clock') === '08:30' && g.v('loc') === '숲길', g.v('clock')); }
  { const g = game(S, 5); g.turn(null); g.turn('go_forest'); const w0 = g.v('wood'), t = g.turn('search'); const m = /지난 수색\(숲길\)에서 나온 것: 장작 (\d+)개/.exec(t.prompt); ok('뒤지기 단추 — 찾은 것을 그 장면의 AI가 안다', m && t.sent.wood === w0 + +m[1] && g.v('wood') === w0 + +m[1], m?.[0]);
    const t2 = g.turn(null, {}, { clock: '10:40' }); ok('다음 전송에선 그 말이 안 나온다', !t2.prompt.includes('지난 수색')); }
  { const g = game(S, 5); g.turn(null); const w0 = g.v('wood'); g.turn(null, { loc: '숲길', search_at: '숲길', search_h: 3 }, { clock: '11:30', user: '세 시간 동안 숲을 뒤진다' }); const got = g.v('got_wood'); ok('말로 한 수색도 같은 굴림 — 물자가 늘고 남은 것이 준다', got > 0 && g.v('wood') === w0 + got && g.v('left_forest') === 6, `장작 ${got}`);
    const t = g.turn(null, {}, { clock: '11:40' }); ok('말로 한 수색은 다음 장면에서 결과를 전한다', t.prompt.includes(`장작 ${got}개`)); }
  { const g = game(S, 3); g.turn(null); g.now('eat'); const c = g.v('cans'), f = g.v('food'); g.turn(null, { cans: -1, food: 45 }); ok('수첩으로 먹은 것을 보조가 또 못 뺀다', g.v('cans') === c && near(g.v('food'), f), `통조림 ${g.v('cans')}`); }
  { const g = game(S, 3); g.turn(null); g.turn(null, { food: -30, warmth: -50, wood: 9, parts: 5 }); ok('보조가 배고픔 · 체온 · 물자를 지어내지 못한다', near(g.v('food'), 70) && near(g.v('warmth'), 80) && g.v('wood') === 6 && g.v('parts') === 0); }
  { const g = game(S, 4); g.turn(null, {}, { clock: '21:00' }); const e = g.v('elapsed'); g.turn('sleep', {}, { day: true }); ok('잠자기 — 다음 날 일곱 시, 보조가 하루를 또 넘기지 못한다', g.v('elapsed') === e + 1 && g.v('clock') === '07:00', `${g.v('date')} ${g.v('clock')}`); }
  { const g = game(S, 4); g.turn(null, {}, { clock: '15:00' }); g.turn(null, {}, { day: true, user: '한숨 자고 다음 날 아침' }); ok('채팅으로 넘긴 하루도 같은 정산', g.v('elapsed') === 1 && g.v('clock') === '07:00' && g.v('bond') === 31, `${g.v('clock')} 친밀도 ${g.v('bond')}`); }
  { const g = game(S, 6); g.turn(null); Object.assign(g.st.vars, { warmth: 3, hp: 5, weather: '눈보라', loc: '기차역', cans: 6, wood: 10, parts: 4 }); g.turn('go_home');
    ok('쓰러지면 대피소에서 하루 뒤 — 부품은 안 잃고 물자는 조금 남는다', g.v('loc') === '대피소' && g.v('hp') === 40 && g.v('parts') === 4 && g.v('wood') === 6 && g.v('cans') === 4);
    const e = g.v('elapsed'), t = g.turn(null, {}, { user: '눈을 뜬다' }); ok('다음 전송에서 하루가 가고 다시 움직일 수 있다', g.v('elapsed') === e + 1 && g.v('down_day') === -1 && g.ok('rest') && t.prompt.includes('collapsed'), `체온 ${Math.round(g.v('warmth'))}`); }
  { const g = game(S, 7); g.turn(null); Object.assign(g.st.vars, { loc: '관측소', parts: 10 }); g.turn('fix_radio'); g.turn('send_signal'); ok('무전기 — 고치고 신호를 보내도 이야기가 이어진다', g.v('radio') === '신호 보냄' && g.v('parts') === 0 && g.ok('go_home')); }
  { const g = game(S, 8); ok('난이도는 시작 전에만', g.ok('pick_danger')); g.turn(null); ok('시작하면 닫힌다', !g.ok('pick_danger')); }
  { const g = game(S, 9); const h = renderStatusHtml(S, g.st, null, null, { uid: 'x', includeStyle: true }); ok('상태창에 안 채워진 자리가 없다', !/\{[a-z_]+\}|undefined|NaN/.test(h.replace(/<style>[\s\S]*?<\/style>/g, ''))); }
  { const V = SC.require('vn'), { mapView } = SC.require('map'), cfg = V.vnConfig(S), g = game(S, 10), green = [], flakes = [];   // 맑은 날 숲길에 한여름 그림이 걸리던 것 (유저 실기 12-24)
    for (const loc of S.vars.find((x) => x.id === 'loc').enum) for (const weather of S.vars.find((x) => x.id === 'weather').enum) for (const h of [3, 8, 12, 17, 22]) {
      const st = { ...g.st, vars: { ...g.st.vars, loc, weather, time_epoch: Math.floor(g.st.vars.time_epoch / 1440) * 1440 + h * 60 } }, sc = V.stateScene(S, cfg, st, { makeLookup: E.makeLookup, mapView });
      const name = V.bgCandidates(cfg.bg.pattern, sc.words, cfg.bg.fallback)[0]; if (loc !== '대피소' && !/\.(day|evening|night)\.snow$/.test(name)) green.push(`${loc} ${weather} ${h}시 ${name}`);
      if (!!sc.sky !== (/눈/.test(weather) && !cfg.fx.indoor.includes(loc))) flakes.push(`${loc} ${weather} ${sc.sky}`);
    }
    ok('바깥 배경은 날씨가 뭐든 눈 쌓인 그림', !green.length, green.slice(0, 4).join(' · ')); ok('눈발은 눈 오는 날 바깥에만', !flakes.length, flakes.slice(0, 4).join(' · ')); }
  { const ids = new Set(S.vars.map((x) => x.id)), miss = S.updater.allow.filter((a) => !ids.has(a.id)); ok('보조에게 연 칸이 다 있다', !miss.length); }

  console.log('━━ 60일 ━━');
  const SEEDS = 12, stat = {};
  for (const hard of ['평화', '보통', '위험']) for (const care of [1, 0]) {
    const rs = Array.from({ length: SEEDS }, (_, i) => live(S, 100 + i, hard, care)), avg = (f) => rs.reduce((a, x) => a + f(x), 0) / SEEDS, fx = rs.filter((x) => x.fixed != null);
    stat[hard + care] = { down: avg((x) => x.down), fix: fx.length, day: fx.length ? fx.reduce((a, x) => a + x.fixed, 0) / fx.length : null, turns: avg((x) => x.turns) / 60 };
    const s = stat[hard + care]; console.log(`  ${hard} · ${care ? '챙기며' : '되는대로'}: 쓰러짐 ${s.down.toFixed(1)}번 · 무전기 ${s.fix}/${SEEDS}판${s.day ? ` (${s.day.toFixed(0)}일째)` : ''} · 하루 ${s.turns.toFixed(1)}번 전송 · 끝의 먹을 것 ${avg((x) => x.end.v('cans') + x.end.v('fish')).toFixed(0)} 장작 ${avg((x) => x.end.v('wood')).toFixed(0)}`);
  }
  ok('평화 — 챙기면 안 쓰러진다', stat.평화1.down <= 0.3); ok('보통 — 챙기면 거의 안 쓰러지고, 되는대로 하면 쓰러진다', stat.보통1.down <= 1.5 && stat.보통0.down >= 2);
  ok('위험 — 챙겨도 몇 번은 쓰러진다', stat.위험1.down >= 0.5 && stat.위험1.down <= 8); ok('챙기면 어느 난이도든 무전기를 고칠 수 있다', stat.평화1.fix === SEEDS && stat.보통1.fix >= SEEDS - 1 && stat.위험1.fix >= SEEDS / 2);
  return bad === 0;
}
module.exports = run; Object.assign(module.exports, { game, live, E, SC });
if (require.main === module) process.exit(run(require('./snow-vars').schema) ? 0 : 1);
