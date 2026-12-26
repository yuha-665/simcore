// 바이오로이드 · 표정 소리 음량 맞추기 — 소리/원본/*.mp3의 크기만 낮춰 소리/에 쓴다. 카드 추가 에셋에 넣는 것은 소리/의 mp3다.
// 플러그인이 끼우는 <audio>에는 음량이 없어 늘 100%로 난다 → 파일에서 맞춘다. 리수 배경음악의 기본(50%)과 같게 −6dB.
// 다시 압축하지 않고 프레임마다 적힌 음량 값(global_gain, 한 칸 1.5dB)만 고친다 — 음질이 안 변한다.
//   node 바이오로이드/make-sounds.js [dB]   (안 적으면 -6. 1.5의 배수로 맞춘다)
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '소리'), step = Math.round(Number(process.argv[2] ?? -6) / 1.5);
if (!Number.isFinite(step)) throw new Error('dB는 숫자로 적어 주세요');
const RATE = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], HZ = [44100, 48000, 32000];
/** 비트 자리 at의 8비트를 읽고 쓴다 */
const get = (b, at) => ((b.readUInt16BE(at >> 3) >> (8 - (at & 7))) & 255);
const put = (b, at, v) => { const i = at >> 3, s = 8 - (at & 7); b.writeUInt16BE((b.readUInt16BE(i) & ~(255 << s)) | (v << s), i); };
function gain(src, by) {
  const b = Buffer.from(src);
  let p = b.toString('latin1', 0, 3) === 'ID3' ? 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]) : 0, n = 0;
  while (p + 4 <= b.length && b[p] === 0xff && (b[p + 1] & 0xfe) === 0xfa) {   // MPEG1 레이어 3
    if (!(b[p + 1] & 1)) throw new Error('검사 값(CRC)이 붙은 mp3는 못 고친다');
    const len = Math.floor(144000 * RATE[b[p + 2] >> 4] / HZ[(b[p + 2] >> 2) & 3]) + ((b[p + 2] >> 1) & 1), mono = b[p + 3] >> 6 === 3, side = mono ? 17 : 32;
    if (!len || p + len > b.length) break;
    if (!/^(Xing|Info)/.test(b.toString('latin1', p + 4 + side, p + 8 + side))) {   // 첫머리의 정보 프레임은 소리가 아니다
      for (let k = 0; k < (mono ? 2 : 4); k++) { const at = (p + 4) * 8 + (mono ? 18 : 20) + 59 * k + 21, v = get(b, at); if (v) put(b, at, Math.max(1, Math.min(255, v + by))); }
      n++;
    }
    p += len;
  }
  if (!n) throw new Error('mp3 프레임을 못 찾았다');
  return b;
}
for (const f of fs.readdirSync(path.join(DIR, '원본')).filter((x) => /\.mp3$/.test(x)).sort()) {
  fs.writeFileSync(path.join(DIR, f), gain(fs.readFileSync(path.join(DIR, '원본', f)), step));
  console.log(`${f} ${step * 1.5}dB`);
}
