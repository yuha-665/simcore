// ✍ 칸에 적은 글 읽기 (v1.59.0) — 편집기의 수 · 범위 · 표 칸이 같이 쓴다. 순수 함수뿐이다.
// 자릿수 쉼표(1,000)와 뒤에 붙은 단위(100G · 7일)는 받아 준다. 못 읽은 조각이 있으면 Unread를 던진다 — 부르는 칸은 아무것도 바꾸지 않고
// 그 밑에 무엇을 못 읽었는지 말한다(editor bindInput). 전엔 1,000이 0이 되고, 조각 하나 때문에 표가 말없이 지워졌다.

class Unread extends Error {}
/** piece = 못 읽은 조각 (null이면 읽기는 했는데 넣을 수 없는 값), how = 어떻게 적으면 되는지 */
const unread = (piece, how) => { throw new Unread(`${piece === null ? '' : `‘${String(piece).trim().slice(0, 40)}’ — 이 부분을 못 읽었어요. `}전 값을 그대로 두었어요. ${how}`); };

const NUM = '(\\d+(?:\\.\\d+)?)', UNIT = '\\s*([\\p{L}%₩$€¥°]{0,6})', TO = '[~～〜∼\\-–—]';
const SCALE = /[천만억조]|^[kKmM]$/;   // 만 · 억을 단위로 알고 떼면 1만이 1이 된다 — 풀어 적어 달라고 한다
const SCALE_HOW = '만 · 억은 10000처럼 숫자로 풀어 적어 주세요.';
/** 1,000 → 1000. 쉼표로 나눈 목록('60, 400')은 안 건드린다 */
const ungroup = (s) => String(s).replace(/(\d)[,，](?=\d{3}(?!\d))/g, '$1');

/** 수 하나 — 비었으면 null */
function readNum(x) {
  const t = String(x ?? '').trim(); if (!t) return null;
  const plain = Number(t); if (Number.isFinite(plain)) return plain;
  const m = new RegExp(`^([-−+]?)\\s*${NUM}${UNIT}$`, 'u').exec(ungroup(t));
  if (!m) unread(t, '숫자로 적어 주세요. 예: 1000');
  if (SCALE.test(m[3])) unread(t, SCALE_HOW);
  return m[1] === '-' || m[1] === '−' ? -Number(m[2]) : Number(m[2]);
}

/** 0~1로 적는 비율 — 30%라고 적으면 0.3. 비었으면 null */
function readRate(x) {
  const m = /^(.*\d)\s*%$/.exec(String(x ?? '').trim());
  return m ? Math.round(readNum(m[1]) * 1e4) / 1e6 : readNum(x);
}

/** 수이거나 식인 칸 — 수면 수로, 아니면 적은 그대로(식은 검사가 본다). 비었으면 null */
function readCalc(x) {
  const t = String(x ?? '').trim(); if (!t) return null;
  if (/[%]$/.test(t)) return t;   // 비율 칸인지 아닌지 여기서는 모른다
  try { return readNum(t); } catch { return t; }
}

/** '100, 500, 1,000' → [100, 500, 1000]. 쉼표 뒤를 띄어 적었으면 붙은 쉼표는 자릿수다. 다 붙여 적었으면 뒤가 0으로 시작할 때만(1,000) 자릿수로 본다. 비었으면 null */
function readNums(x) {
  const t = /[,，]\s/.test(x) ? ungroup(x) : String(x ?? '').replace(/(\d)[,，](?=0\d\d(?!\d))/g, '$1');
  const out = t.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean).map(readNum);
  return out.length ? out : null;
}

/** '2~14' → [2, 14] · '7일' → [7, 7]. 비었으면 null */
function readRange(x, ex = '3~10') {
  const t = String(x ?? '').trim(); if (!t) return null;
  const m = new RegExp(`^${NUM}${UNIT}(?:\\s*${TO}\\s*${NUM}${UNIT})?$`, 'u').exec(ungroup(t));
  if (!m) unread(t, `예: ${ex}`);
  if (SCALE.test(m[2]) || SCALE.test(m[4] ?? '')) unread(t, SCALE_HOW);
  const a = Number(m[1]), b = m[3] === undefined ? a : Number(m[3]);
  return [Math.min(a, b), Math.max(a, b)];
}

/** '일반 1~60, 레어 60~3,000' → { 일반: [1, 60], 레어: [60, 3000] }. 비었으면 null */
function readBands(x) {
  const out = {}, re = new RegExp(`^(.+?)\\s*[:：]?\\s+${NUM}${UNIT}\\s*${TO}\\s*${NUM}${UNIT}$`, 'u');
  for (const seg of ungroup(x ?? '').split(/[,，\n]/).map((s) => s.trim()).filter(Boolean)) {
    const m = re.exec(seg);
    if (!m) unread(seg, '예: 일반 1~60, 레어 60~400');
    if (SCALE.test(m[3]) || SCALE.test(m[5])) unread(seg, SCALE_HOW);
    out[m[1]] = [Number(m[2]), Number(m[4])];
  }
  return Object.keys(out).length ? out : null;
}

/** '골드=10,000, 코퍼=1' → [{ label, ratio }]. 비었으면 null */
function readUnits(x) {
  const out = ungroup(x ?? '').split(/[,，\n]/).map((s) => s.trim()).filter(Boolean).map((seg) => {
    const m = /^(.+?)\s*=\s*(\d+)$/.exec(seg);
    if (!m) unread(seg, '예: 골드=10000, 실버=100, 코퍼=1');
    return { label: m[1], ratio: Number(m[2]) };
  });
  return out.length ? out : null;
}

/** 'renown = renown + 1; gold = gold - 5' → [{ set, expr }]. 비었으면 null */
function readSets(x) {
  const out = String(x ?? '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((seg) => {
    const m = /^([A-Za-z_]\w*)\s*=(?!=)\s*(.+)$/.exec(seg);
    if (!m) unread(seg, '예: renown = renown + 1; stamina = stamina - 5');
    return { set: m[1], expr: m[2].trim() };
  });
  return out.length ? out : null;
}

module.exports = { Unread, unread, ungroup, readNum, readNums, readRate, readCalc, readRange, readBands, readUnits, readSets };
