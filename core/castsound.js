// 🔔 연출 소리 (v1.62.0 라이브 · v1.63.0 업적) — 카드에 소리를 안 넣어도 나게 그 자리에서 만든다. render(열쇠) → WAV 바이트, dataUrl(열쇠) → <audio>에 끼울 주소.
// 봇이 제 소리를 쓰려면 stream.fx.sounds에 카드의 mp3 이름을 적는다. 순수 모듈 — 아무것도 require하지 않는다.

const RATE = 22050;

/** 한 음 — 0.012초에 서고 len초에 걸쳐 꺼진다. 톱니파 · 세모파는 배음을 더해 만든다(그냥 그으면 높은 음이 갈라진다) */
function tone(out, f, at, len, type = 'triangle', vol = 0.2) {
  const parts = type === 'sine' ? [[1, 1]] : type === 'triangle' ? [[1, 0.81], [3, -0.09], [5, 0.032]] : type === 'square' ? [[1, 1.2], [3, 0.4], [5, 0.24]] : Array.from({ length: 12 }, (_, k) => [k + 1, 0.64 / (k + 1)]);
  const s0 = Math.round(at * RATE), n = Math.min(out.length - s0, Math.round(len * RATE)), up = Math.round(0.012 * RATE), fall = (0.0001 / vol) ** (1 / Math.max(1, n - up));
  for (const [h, amp] of parts) {
    const w = 2 * Math.PI * f * h / RATE;
    if (w > Math.PI * 0.9) continue;
    const c = 2 * Math.cos(w);   // 사인을 점화식으로 — 한 소리에 음이 수십 개라 Math.sin을 매번 부르면 느리다
    let a = 0, b = Math.sin(w), env = vol;
    for (let i = 0; i < n; i++) {
      out[s0 + i] += a * amp * (i < up ? vol * i / up : (env *= fall));
      const t = c * b - a; a = b; b = t;
    }
  }
}
const bell = (out, f, at, len, vol = 0.13) => { tone(out, f, at, len, 'sine', vol); tone(out, f * 2.01, at, len * 0.6, 'sine', vol * 0.4); tone(out, f * 3.02, at, len * 0.3, 'sine', vol * 0.18); };
/** 쿵 — 높이가 뚝 떨어지는 음 */
function thud(out, at, vol, from = 170, to = 42, drop = 0.28, len = 0.4) {
  const s0 = Math.round(at * RATE), n = Math.min(out.length - s0, Math.round(len * RATE)), fall = (0.0001 / vol) ** (1 / n);
  let ph = 0, env = vol;
  for (let i = 0; i < n; i++) { const t = i / RATE, f = from * (to / from) ** Math.min(1, t / drop); ph += 2 * Math.PI * f / RATE; out[s0 + i] += Math.sin(ph) * (env *= fall); }
}
/** 쉬익 — 잡음을 좁은 띠로 걸러 높이를 옮긴다 */
function hiss(out, noise, at, len, from, to, vol, q = 0.9) {
  const s0 = Math.round(at * RATE), n = Math.min(out.length - s0, Math.round(len * RATE)), fall = (0.0001 / vol) ** (1 / n);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, env = vol, b0 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) { const f = Math.min(RATE * 0.45, from * (to / from) ** (i / n)), w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), a0 = 1 + al; b0 = al / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0; }
    const x = noise(), y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[s0 + i] += y * (env *= fall);
  }
}
const seeded = (s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 1073741824 - 1; };
const TWINKLE = [1, 1.26, 1.5, 2];

const SONGS = {
  s: [0.9, (o) => { bell(o, 988, 0, 0.35); bell(o, 1319, 0.09, 0.7); }],
  m: [1.3, (o) => { [784, 988, 1175, 1568].forEach((f, i) => bell(o, f, i * 0.085, 0.9)); }],
  l: [2.4, (o) => {
    [523, 659, 784].forEach((f) => tone(o, f, 0, 0.3, 'saw', 0.085)); [587, 740, 880].forEach((f) => tone(o, f, 0.22, 0.26, 'saw', 0.085)); [659, 831, 988, 1319].forEach((f) => tone(o, f, 0.44, 1.5, 'saw', 0.085));
    for (let i = 0; i < 12; i++) bell(o, 1319 * TWINKLE[i % 4], 0.5 + i * 0.09, 0.8, 0.085);
  }],
  cut: [3.1, (o, n) => jackpot(o, () => { hiss(o, n, 0.1, 0.22, 4000, 700, 0.6); hiss(o, n, 0.28, 0.22, 700, 4000, 0.5); }, n)],
  tear: [3.1, (o, n) => jackpot(o, () => hiss(o, n, 0.2, 0.34, 900, 5200, 0.8), n)],
  goal: [1.8, (o) => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(o, f, i * 0.1, 1.2, 0.11)); }],
  open: [2.9, (o) => { bell(o, 659, 1.7, 0.5, 0.1); bell(o, 880, 1.86, 0.9, 0.1); }],
  bill: [4.6, (o, n) => {   // 영수증이 뽑히고 — 도장이 찍히고 — 종
    for (let i = 0; i < 15; i++) { hiss(o, n, 0.5 + i * 0.14, 0.1, 2300 + (i % 3) * 350, 2300 + (i % 3) * 350, 0.7, 2.5); tone(o, 150, 0.5 + i * 0.14, 0.05, 'square', 0.018); }
    thud(o, 3.02, 0.42, 160, 48, 0.22, 0.38); [784, 988, 1319].forEach((f, i) => bell(o, f, 3.2 + i * 0.1, 1.2, 0.1));
  }],
  film: [12.8, (o) => {   // 엔딩 — 피아노. 넉 박에 화음 하나, 여덟 마디
    const B = 0.365, N = (m) => 440 * 2 ** ((m - 69) / 12), key = (f, at, len, v) => { tone(o, f, at, len, 'triangle', v); tone(o, f * 2, at, len * 0.55, 'sine', v * 0.35); tone(o, f * 3, at, len * 0.25, 'sine', v * 0.12); };
    [[53, 60, 64, 69], [55, 59, 62, 67], [52, 59, 62, 67], [57, 60, 64, 69], [53, 60, 65, 69], [55, 62, 65, 71], [48, 55, 64, 67], [48, 60, 64, 72]].forEach((c, i) => c.forEach((m, k) => { key(N(m), (i * 4 + k) * B + 0.5, i === 7 ? 3.2 : 1.7, 0.085); if (!k) key(N(m - 12), i * 4 * B + 0.5, 1.9, 0.1); }));
    let at = 0.5;
    for (const [m, l] of [[76, 1.5], [77, 0.5], [79, 1], [81, 1], [79, 2], [74, 1], [76, 1], [71, 1], [74, 1], [79, 2], [76, 3], [72, 1], [81, 1.5], [79, 0.5], [77, 1], [76, 1], [74, 1], [76, 1], [79, 1], [83, 1], [84, 4], [88, 1], [91, 1], [96, 2]]) { key(N(m), at, Math.max(0.9, l * B * 1.6), 0.15); at += l * B; }
    [0.75, 1.15, 1.7, 2.3].forEach((t, i) => bell(o, [1720, 1980, 1610, 2050][i], t, 0.7, 0.035));
  }],
};
/** 쇠가 부딪는 소리 */
function clank(o, n, at, vol) { [523, 1187, 1871, 2960].forEach((f, i) => tone(o, f, at, 0.5 - i * 0.09, 'triangle', vol * 0.16 / (1 + i * 0.4))); hiss(o, n, at, 0.08, 2600, 2600, vol * 0.6, 0.8); thud(o, at, vol * 0.3, 150, 60, 0.12, 0.16); }
/** 나사 — 드르륵 */
function ratchet(o, n, at, vol = 0.55) { for (let i = 0; i < 6; i++) hiss(o, n, at + i * 0.045, 0.03, 3400 + i * 180, 3400 + i * 180, vol, 5); }
function jackpot(o, rip, n) {
  rip(); thud(o, 0.42, 0.34); hiss(o, n, 1.08, 0.18, 2600, 500, 0.7); thud(o, 1.1, 0.4);
  [330, 494, 659, 988].forEach((f) => tone(o, f, 1.12, 1.1, 'saw', 0.06));
  for (let i = 0; i < 10; i++) bell(o, 1319 * TWINKLE[i % 4], 1.5 + i * 0.08, 0.8, 0.06);
}

// 업적 (v1.63.0) — 때는 achview.js의 움직임과 맞춘다
Object.assign(SONGS, {
  plate: [2.2, (o, n) => { clank(o, n, 0.26, 0.8); ratchet(o, n, 0.42); ratchet(o, n, 0.6); [784, 988].forEach((f, i) => bell(o, f, 0.95 + i * 0.09, 0.95, 0.12)); }],
  led: [1.9, (o) => { [1320, 1320, 1760].forEach((f, i) => tone(o, f, 1.12 + i * 0.11, 0.1, 'square', 0.12)); bell(o, 1760, 1.36, 0.45, 0.12); }],
  slip: [1.8, (o, n) => { hiss(o, n, 0, 0.26, 1500, 2300, 0.35, 0.6); thud(o, 0.94, 0.42, 160, 48, 0.2, 0.36); hiss(o, n, 0.94, 0.09, 1200, 700, 0.5); bell(o, 988, 1.1, 0.6, 0.08); }],
  press: [6, (o, n) => {   // 굴러오고 — 내리찍고 — 식고 — 나사 — 종
    hiss(o, n, 0.1, 0.5, 260, 420, 0.6, 0.9); thud(o, 0.9, 0.4, 118, 33, 0.5, 0.75); clank(o, n, 0.905, 0.62); hiss(o, n, 0.92, 0.36, 520, 300, 0.24, 0.6); hiss(o, n, 1.5, 1.7, 5200, 1700, 0.34, 0.7);
    ratchet(o, n, 3.35); ratchet(o, n, 3.5); [659, 880, 1109, 1319].forEach((f, i) => bell(o, f, 3.85 + i * 0.09, 1.3, 0.11)); hiss(o, n, 5.25, 0.4, 900, 3600, 0.28, 0.8);
  }],
  wall: [4.8, (o, n) => { hiss(o, n, 0.35, 1.2, 260, 900, 0.42, 0.7); thud(o, 2.22, 0.4, 118, 36, 0.4, 0.65); clank(o, n, 2.225, 0.62); ratchet(o, n, 2.5); [659, 880, 1109, 1319].forEach((f, i) => bell(o, f, 2.9 + i * 0.09, 1.3, 0.11)); }],
});

/** 피아노 비슷한 한 음 — 둥근 바탕에 옥타브와 짧은 두드림 */
const piano = (out, f, at, len, vol = 0.14) => { tone(out, f, at, len, 'triangle', vol); tone(out, f * 2, at, len * 0.55, 'sine', vol * 0.3); tone(out, f * 4, at, 0.12, 'sine', vol * 0.14); };

// 결과 종이 (v1.64.0) — 때는 paperview.js의 움직임과 맞춘다
const printing = (o, n) => { for (let i = 0; i < 14; i++) hiss(o, n, 0.35 + i * 0.136, 0.09, 2300 + (i % 3) * 350, 2300 + (i % 3) * 350, 0.62, 2.5); hiss(o, n, 2.3, 0.18, 3200, 1200, 0.4, 0.8); };
const stamp = (o, n, at, vol = 0.42) => { thud(o, at, vol, 165, 46, 0.22, 0.38); hiss(o, n, at, 0.08, 1200, 700, 0.45); };
const crate = (o, n, up) => {
  hiss(o, n, 0, 0.55, 260, 180, 0.5, 0.8); hiss(o, n, 0.7, 0.3, 1500, 3600, 0.5, 0.7); thud(o, 1.36, 0.22, 200, 70, 0.12, 0.2); stamp(o, n, 2.84); [659, 880].forEach((f, i) => bell(o, f, 3.05 + i * 0.09, 0.9, 0.1));
  if (up) [784, 988, 1175, 1568].forEach((f, i) => bell(o, f, 3.4 + i * 0.09, 1.1, 0.1));
  hiss(o, n, up ? 5.7 : 4.6, 0.5, 240, 420, 0.45, 0.8);
};
Object.assign(SONGS, {
  paper: [4.4, (o, n) => { printing(o, n); stamp(o, n, 2.82); [784, 988, 1319].forEach((f, i) => bell(o, f, 3.02 + i * 0.1, 1.1, 0.1)); }],
  paperlow: [3.4, (o, n) => { printing(o, n); stamp(o, n, 2.82, 0.36); }],
  crate: [5.2, (o, n) => crate(o, n, false)],
  crateup: [6.3, (o, n) => crate(o, n, true)],
  // 일력 (v1.65.0) — 뜯기고, 이름이 찍히고, 방울. 등불이 걸린 날은 한 가락
  page: [2.9, (o, n) => { hiss(o, n, 0.74, 0.5, 1500, 3600, 0.5, 0.7); hiss(o, n, 1.05, 0.35, 900, 300, 0.22, 0.8); thud(o, 1.52, 0.4, 150, 60, 0.12, 0.2); [784, 1175].forEach((f, i) => bell(o, f, 1.6 + i * 0.13, 1.1, 0.1)); }],
  pagefest: [3.8, (o, n) => { hiss(o, n, 0.74, 0.5, 1500, 3600, 0.5, 0.7); hiss(o, n, 1.05, 0.35, 900, 300, 0.22, 0.8); thud(o, 1.52, 0.4, 150, 60, 0.12, 0.2); [659, 784, 988, 1319, 1175, 1568].forEach((f, i) => bell(o, f, 1.6 + i * 0.15, i === 5 ? 1.3 : 0.8, 0.1)); }],
  // 관계 단계 (v1.67.0) — 얼굴이 뜰 때 네 음, 새 단계가 켜질 때(1.5초) 화음. 마지막 단계는 가락이 한 번 더 오른다
  // 사진 (v1.68.0) — 셔터가 두 번 찰칵, 종이가 나와 떨어지고, 그림이 떠오르는 동안 피아노 한 줄
  snap: [4.8, (o, n) => { hiss(o, n, 0.1, 0.03, 4200, 4200, 0.7, 2); thud(o, 0.1, 0.16, 900, 300, 0.04, 0.05); hiss(o, n, 0.19, 0.04, 2600, 2600, 0.6, 2); for (let i = 0; i < 5; i++) hiss(o, n, 0.32 + i * 0.07, 0.05, 1500 + i * 120, 1500 + i * 120, 0.24, 3); thud(o, 0.86, 0.2, 180, 80, 0.1, 0.16); [[523, 1.2], [659, 1.5], [784, 1.8], [1047, 2.1], [988, 2.5], [1319, 2.9]].forEach(([f, t]) => piano(o, f, t, 1.5, 0.12)); piano(o, 262, 1.2, 3, 0.1); piano(o, 392, 2.1, 2.4, 0.09); }],
  bond: [5, (o) => { [[440, 0.2], [587, 0.5], [740, 0.8], [659, 1.12]].forEach(([f, t]) => piano(o, f, t, 1.5, 0.15)); [147, 294, 587, 740, 880].forEach((f, i) => piano(o, f, 1.5 + i * 0.035, 3.2, 0.13)); piano(o, 1175, 2.2, 2.4, 0.09); }],
  bondtop: [6.6, (o) => { [[440, 0.2], [587, 0.5], [740, 0.8], [659, 1.12]].forEach(([f, t]) => piano(o, f, t, 1.5, 0.15)); [147, 294, 587, 740, 880].forEach((f, i) => piano(o, f, 1.5 + i * 0.035, 2.6, 0.13)); [[880, 2.3], [988, 2.6], [1109, 2.9], [1175, 3.2]].forEach(([f, t]) => piano(o, f, t, 1.8, 0.12)); [147, 220, 440, 740, 1175, 1480].forEach((f, i) => piano(o, f, 3.55 + i * 0.05, 2.9, 0.11)); }],
  note: [0.5, (o, n) => { hiss(o, n, 0, 0.2, 2400, 1400, 0.45, 0.8); }],
  deed: [7.4, (o, n) => {   // 차용증이 떨어지고 — 도장 — 찢기고 — 서명 — 봉랍 — 사진
    hiss(o, n, 0, 0.3, 900, 400, 0.45, 0.6); stamp(o, n, 1.55, 0.44); hiss(o, n, 2.5, 0.5, 1500, 5200, 0.62, 0.7); [523, 659, 784, 1047].forEach((f, i) => bell(o, f, 2.85 + i * 0.1, 1.4, 0.1));
    for (let i = 0; i < 5; i++) hiss(o, n, 3.5 + i * 0.18, 0.14, 4200, 3400, 0.16, 3); stamp(o, n, 4.8, 0.3); [784, 988, 1175, 1568].forEach((f, i) => bell(o, f, 5 + i * 0.09, 1.3, 0.1)); hiss(o, n, 5.05, 0.12, 1800, 1300, 0.3, 0.8);
  }],
});

/** 열쇠 → 16비트 모노 WAV. 모르는 열쇠면 null */
function render(key) {
  const s = Object.prototype.hasOwnProperty.call(SONGS, key) ? SONGS[key] : null;
  if (!s) return null;
  const out = new Float32Array(Math.round(s[0] * RATE));
  s[1](out, seeded(9));
  const buf = new Uint8Array(44 + out.length * 2), v = new DataView(buf.buffer), text = (at, t) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + out.length * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, out.length * 2, true);
  for (let i = 0; i < out.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, out[i])) * 32767), true);
  return buf;
}
const made = new Map();   // 한 번 만든 것은 들고 있다
function dataUrl(key) {
  if (!made.has(key)) {
    const b = render(key);
    let t = '';
    for (let i = 0; b && i < b.length; i += 8190) t += btoa(String.fromCharCode(...b.subarray(i, i + 8190)));   // 3의 배수로 끊어 이어 붙인다
    made.set(key, b ? `data:audio/wav;base64,${t}` : null);
  }
  return made.get(key);
}

module.exports = { RATE, KEYS: Object.keys(SONGS), render, dataUrl };
