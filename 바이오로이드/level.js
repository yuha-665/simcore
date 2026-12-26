'use strict';
// 난이도 — 숫자표(numbers.js)의 levels를 봇의 식과 글로 바꾸는 도구. 난이도를 더하거나 칸을 고치려면 numbers.js만 고친다.
//   byHard((h) => h.cost)              → (difficulty == "평화" ? 0.8 : (difficulty == "하드코어" ? 1.5 : …))   같은 값끼리 묶고, 다 같으면 값 하나만
//   sayHard((h) => `하루 ${…}cr`)      → 글 속의 {…} 자리 하나. 다 같으면 그냥 글
//   onlyIf((h) => h.weekly)            → 그런 난이도인가(조건식)
const T = require('./numbers');
const NAMES = Object.keys(T.levels), NORMAL = '보통', ALL = Object.fromEntries(NAMES.map((n) => [n, T.level(n)])), Q = JSON.stringify;
const OLD = { 위험: '하드코어' };   // v1.65까지의 이름 → 지금 이름. 하던 판은 첫 턴에 바뀐다(schema.js의 old_hard)
const is = (names) => names.map((n) => `difficulty == ${Q(n)}`).join(' or ');
const byHard = (f) => {
  const base = String(f(ALL[NORMAL], NORMAL)), groups = new Map();
  for (const n of NAMES) { const e = String(f(ALL[n], n)); if (e !== base) groups.set(e, [...(groups.get(e) || []), n]); }
  return [...groups].reduceRight((rest, [e, names]) => `(${is(names)} ? ${e} : ${rest})`, base);
};
const sayHard = (f) => { const l = NAMES.map((n) => String(f(ALL[n], n))); return l.every((x) => x === l[0]) ? l[0] : `{${byHard((h, n) => Q(String(f(h, n))))}}`; };
const onlyIf = (f) => is(NAMES.filter((n) => f(ALL[n], n))) || 'false';
/** 이자가 없는 난이도면 b, 있으면 a — 글 속에 쓴다 */
const rentSay = (a, b = '') => `{rent_full == 0 ? ${Q(b)} : ${Q(a)}}`;
module.exports = { NAMES, NORMAL, ALL, OLD, byHard, sayHard, onlyIf, rentSay };
