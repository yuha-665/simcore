// 🎵 배경음악 (v1.46.0, vn.bgm) — 장면마다 곡 고르기와 mp3 조각 다루기. 트는 것은 어댑터 몫이고 전체화면에서만 난다.
//
// 스키마: vn.bgm: [{ name(카드 추가 에셋의 mp3 이름), when?(식), packs?([에셋 팩 id]), skip?([팩의 칸 값]) }]
//   위에서부터 처음 맞는 곡. packs를 적은 줄은 그 팩의 그림이 나온 때부터 그 메시지 끝까지(자리를 옮기면 풀린다). skip의 값이 든 그림은 안 친다.
//
// 플러그인은 리수의 소리 요소에 음량을 못 준다(자동 재생 · 되풀이만 된다). 그래서 mp3 안의 음량 값(global_gain, 한 칸 1.5dB)을 조각마다 고쳐
// 서서히 커지고 작아지는 것과 음량 단계를 만든다. 다시 압축하지 않아 빠르고 음질이 안 변한다. 곡은 앞 조각에 기대지 않게(bit reservoir 없이) 만들어야
// 아무 데서나 잘라도 깨끗하다 — 본보기: 바이오로이드/make-bgm.js.

const { evaluate, truthy } = require('./expr');

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const words = (l) => (Array.isArray(l) ? l.filter(filled).map((x) => x.trim()) : []);
const nameOk = (n) => filled(n) && !/[{}()<>"'\\|:\r\n]/.test(n);

// ── 고르기 ───────────────────────────────────────────────────

/** 설정 → [{ name, when, packs, skip }]. 이름이 틀린 줄은 뺀다 */
const tuneList = (x) => (Array.isArray(x) ? x.filter((r) => isObj(r) && nameOk(r.name)).map((r) => ({ name: r.name.trim(), when: filled(r.when) ? r.when : '', packs: words(r.packs), skip: words(r.skip) })) : []);
/** 이 상태의 곡 — base = 그림과 무관한 곡, hot = 그림이 나오면 바뀔 곡(base보다 위에 적은 것만). 번호, 없으면 -1 */
function tuneOf(list, lookup) {
  const ok = (r) => { if (!r.when) return true; try { return truthy(evaluate(r.when, lookup)); } catch { return false; } };
  const base = list.findIndex((r) => !r.packs.length && ok(r)), hot = list.findIndex((r) => r.packs.length && ok(r));
  return { base, hot: hot >= 0 && (base < 0 || hot < base) ? hot : -1 };
}
/** 이 그림이 곡을 바꾸는 그림인가. vals = 그림 이름에서 읽은 칸 값들 */
const isHot = (list, packId, vals) => list.some((r) => r.packs.includes(packId) && !r.skip.some((s) => vals.includes(s)));

function validateTunes(x, P, { exprIds, packIds, err, warn, checkExpr }) {
  if (!Array.isArray(x)) { err(P, '배경음악(bgm)은 [{ name, when, packs, skip }] 배열이에요'); return; }
  let open = -1;
  x.forEach((r, i) => {
    const p = `${P}[${i}]`;
    if (!isObj(r)) { err(p, '객체여야 해요'); return; }
    if (!nameOk(r.name)) err(`${p}.name`, '곡 이름은 카드 추가 에셋에 넣은 mp3 이름 그대로예요 — 괄호 · 따옴표 · 콜론은 못 써요');
    if (r.when != null) checkExpr(r.when, `${p}.when`, exprIds, err, { allowRand: false });
    for (const k of ['packs', 'skip']) if (r[k] != null && (!Array.isArray(r[k]) || r[k].some((v) => !filled(v)))) err(`${p}.${k}`, `${k}는 글 배열이에요`);
    if (packIds) words(r.packs).forEach((id, k) => { if (!packIds.has(id)) err(`${p}.packs[${k}]`, `에셋 팩 '${id}'이(가) 없어요`); });
    if (open >= 0) warn(p, `${open + 1}번째 곡에 조건이 없어 이 곡은 나올 일이 없어요 — 조건 없는 곡은 맨 뒤에 두세요`);
    else if (!filled(r.when) && !words(r.packs).length) open = i;
  });
}

// ── mp3 조각 ─────────────────────────────────────────────────

const RATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0], HZ = [44100, 48000, 32000, 0];
const STEP = 1.5;   // 음량 값 한 칸(dB)
/** 비트 자리 at부터 여덟 비트를 읽고 쓴다 */
const getBits = (b, at) => { const i = at >> 3; return (((b[i] << 8) | (b[i + 1] || 0)) >> (8 - (at & 7))) & 255; };
const putBits = (b, at, v) => { const i = at >> 3, s = 8 - (at & 7), w = (((b[i] << 8) | (b[i + 1] || 0)) & ~(255 << s)) | (v << s); b[i] = (w >> 8) & 255; b[i + 1] = w & 255; };

/** 조각의 자리 — { at: [자리], len: [길이], n, sec(한 조각의 초), mono }. MPEG1 레이어3이 아니면 null. 이름표(ID3) · 정보 조각은 뺀다 */
function parse(b) {
  let p = b[0] === 73 && b[1] === 68 && b[2] === 51 ? 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) : 0;
  const at = [], len = [];
  let hz = 0, mono = false;
  while (p + 4 <= b.length && b[p] === 0xff && (b[p + 1] & 0xfe) === 0xfa) {
    const kbps = RATE[b[p + 2] >> 4], rate = HZ[(b[p + 2] >> 2) & 3], n = kbps && rate ? Math.floor(144000 * kbps / rate) + ((b[p + 2] >> 1) & 1) : 0;
    if (!n || p + n > b.length) break;
    mono = b[p + 3] >> 6 === 3;
    const q = p + 4 + (mono ? 17 : 32), info = String.fromCharCode(b[q], b[q + 1], b[q + 2], b[q + 3]);
    if (at.length || (info !== 'Xing' && info !== 'Info')) { at.push(p); len.push(n); hz = rate; }
    p += n;
  }
  return at.length ? { at, len, n: at.length, sec: 1152 / hz, mono } : null;
}

/** 조각 from부터 count개(끝에서 처음으로 돌아간다)를 이어 붙인다. db(k) = k번째 조각의 음량 변화 */
function build(b, info, from, count, db) {
  let size = 0;
  for (let k = 0; k < count; k++) size += info.len[(from + k) % info.n];
  const out = new Uint8Array(size);
  for (let k = 0, p = 0; k < count; k++) {
    const i = (from + k) % info.n, by = Math.round(db(k) / STEP);
    out.set(b.subarray(info.at[i], info.at[i] + info.len[i]), p);
    if (by) for (let c = 0; c < (info.mono ? 2 : 4); c++) { const a = (p + 4) * 8 + (info.mono ? 18 : 20) + 59 * c + 21, v = getBits(out, a); if (v) putBits(out, a, Math.max(1, Math.min(255, v + by))); }
    p += info.len[i];
  }
  return out;
}
/** 0~1 → dB. 귀에는 이 모양이 고르게 들린다 */
const ramp = (x) => (x >= 1 ? 0 : 40 * Math.log10(Math.max(x, 0.03)));

/** 한 번에 틀 길이(조각 수) — from부터 곡의 끝까지, 짧으면 한 바퀴씩 더 */
function span(info, from, least) {
  let n = info.n - from;
  while (n * info.sec < least) n += info.n;
  return n;
}
/** 틀 곡 — 서서히 커지며 시작해 곡의 끝에서 서서히 작아진다. 소리 요소의 되풀이(loop)는 그 조용한 자리에서 돌아간다 */
function song(b, info, { from = 0, least = 150, db = 0, fadeIn = 1.6, fadeOut = 3.5 } = {}) {
  const n = span(info, from, least), a = fadeIn / info.sec, z = fadeOut / info.sec;
  return build(b, info, from, n, (k) => db + (a ? ramp((k + 1) / a) : 0) + (z ? ramp((n - k) / z) : 0));
}
/** 앞 곡을 재우는 꼬리 — 듣던 자리부터 sec초 동안 작아진다 */
function tail(b, info, { at = 0, db = 0, sec = 1.8 } = {}) {
  const n = Math.max(1, Math.round(sec / info.sec));
  return build(b, info, at % info.n, n, (k) => db + ramp(1 - k / n));
}
/** 틀기 시작한 지 t초 뒤에 듣는 조각. play = { from, count(한 번에 틀 조각 수), n(곡 조각 수) } */
const where = (play, t, sec = 1152 / 44100) => (play.from + (Math.max(0, Math.floor(t / sec)) % (play.count || Infinity))) % play.n;

function dataUrl(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return `data:audio/mpeg;base64,${btoa(s)}`;
}

module.exports = { tuneList, tuneOf, isHot, validateTunes, parse, getBits, putBits, span, song, tail, where, dataUrl };
