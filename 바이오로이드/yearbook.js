'use strict';
// 📇 사람마다의 한 해 기록 — 밤마다 센다. schema.js가 부른다. 설계: docs/design-바이오로이드-물려받은-정제소.md §4
//
// - 읽는 곳은 송년회(yearend.js) 하나다 — 품목과 쓰러진 횟수는 상을 정하고, 나머지 여섯 칸은 시상 장면의 이야깃거리로 AI에게 간다(ye_book, rev 60). 나중에 세기 시작하면 앞부분이 비어서 먼저 센다(유저 2026-12-28). 단골 팬은 해가 바뀌어도 남아야 해서 따로 센다(live.js의 _air).
// - 화면에는 안 보이고, AI에게는 송년회의 첫 장면에만 간다. 새해 첫날 밤에 0부터 — 정제소의 한 해 장부(days.js의 yr_*)와 같은 때다. 날짜로 본다: 1월 1일이 누구의 생일이면 day_id가 새해가 아니다.
// - 방송(cast)은 나온 날 수다 — 홍보 담당으로 일한 날, 켜서 본 방송에 나온 날, 스스로 켠 날. 누가 나왔는지는 live.js가 켜는 순간에 적어 둔다(cast_in).
// - 품목마다 만든 양도 사람마다 센다(rev 49) — 송년회의 품목 상이 읽는다. 불량이 난 날은 0이다. 하던 판은 이 판을 넣은 날부터 쌓인다.
const T = require('./numbers');
const KEYS = [['work', '일한 날'], ['fine', '상급과 특급이 난 날'], ['talk', '이야기한 날'], ['pair', '같이 일한 날'], ['cast', '방송에 나온 날'], ['date', '데이트한 날'], ['down', '쓰러진 횟수']];
const Q = JSON.stringify, id = (p, k) => `${p.id}_y_${k}`, FRESH = '(month == 1 and dom == 1)';

/** @param h { people, int, Q1, jobs, goods: { 품목: { v } }, aired(사람) → 오늘 방송에 나왔나(식) } */
function buildYearbook({ people, int, Q1, jobs, goods, aired }) {
  const count = (p, k, when) => ({ set: id(p, k), expr: `${FRESH} ? 0 : ${id(p, k)} + (${p.id}_in and (${when}) ? 1 : 0)` });
  const MADE = Object.entries(goods);
  return {
    personVars: (p) => [...KEYS.map(([k, label]) => int(id(p, k), `${p.name} 올해 ${label}`, 0, 0, 9999, Q1)), ...MADE.map(([job, g]) => int(id(p, g.v), `${p.name} 올해 만든 ${job}`, 0, 0, 99999, Q1))],
    /** 하루 마감 — 한 일과 품질이 정해진 뒤, 오늘 돌봄과 데이트가 지워지기 전 */
    DUSK: people.flatMap((p) => [
      count(p, 'work', jobs.map((j) => `${p.id}_did == ${Q(j)}`).join(' or ')), count(p, 'fine', `${p.id}_res == "상급" or ${p.id}_res == "특급"`), count(p, 'talk', `${p.id}_care > 0`),
      count(p, 'pair', `pair_day == ${Q(p.name)}`), count(p, 'date', `date_day == ${Q(p.name)}`), count(p, 'cast', aired(p)),
      ...MADE.map(([job, g]) => ({ set: id(p, g.v), expr: `${FRESH} ? 0 : ${id(p, g.v)} + (${p.id}_in and ${p.id}_did == ${Q(job)} ? ${p.id}_got : 0)` })),
    ]),
    /** 지치고 쓰러지는 것까지 정해진 뒤 — 쓰러진 첫날만 꼬박 남아 있다 */
    NIGHT: people.map((p) => count(p, 'down', `${p.id}_down == ${T.body.faintDays}`)),
  };
}

module.exports = { buildYearbook, KEYS, id };
