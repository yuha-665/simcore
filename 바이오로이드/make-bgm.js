// 바이오로이드 · 배경음악 변환 — 고른 곡(ogg)을 카드에 넣을 mp3로. 결과는 소리/배경음악/*.mp3, 출처 글은 소리/배경음악/출처.txt.
//   FFMPEG=<ffmpeg.exe> node 바이오로이드/make-bgm.js [곡 모음 폴더]
// 플러그인(core/bgm.js)이 mp3를 조각(프레임, 0.026초) 단위로 잘라 붙이고 조각마다 음량을 바꾼다. 그래서 보통 mp3와 다르게 만든다:
//   · 앞 조각에 기대는 저장소(bit reservoir)를 끈다 — 어디서 잘라도 그 자리부터 제대로 난다.
//   · 곡 길이를 조각의 배수로 맞춘다(많아야 0.02% 늘이거나 줄인다) — 끝 조각 뒤에 첫 조각을 붙이면 이음매가 없다.
//   · 앞뒤에 곡의 끝과 처음을 덧대어 압축한 뒤 가운데만 남긴다 — 이음매의 소리가 진짜로 이어진 소리로 압축된다.
const fs = require('fs'), path = require('path'), { execFileSync, spawnSync } = require('child_process');
const FF = process.env.FFMPEG, SRC = process.argv[2] || 'E:/무려 bgm/저작권 무료 BGM 모음집 2024.11.09', OUT = path.join(__dirname, '소리', '배경음악');
const HZ = 44100, FRAME = 1152, PAD = 20, DELAY = 1105, KBPS = 160, LUFS = -20;
const TRACKS = [   // 유저가 고른 것 (2026-12-24)
  ['bgm_day', 'Laid Back3', '낮의 일과', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 밝음, 일상적임/Laid_Back3_loop.ogg'],
  ['bgm_rain', 'Piano Melancholy3', '비 오는 날', '2 현대/스토리 - 이벤트 BGM/감성적임 - 그리움, 서글픔/Piano_Melancholy3_loop.ogg'],
  ['bgm_night', 'Memories6 (Piano)', '저녁과 밤', '2 현대/스토리 - 이벤트 BGM/차분함 - 감동적임, 따뜻함/Memories6_Piano_loop.ogg'],
  ['bgm_town', 'Bustling Village', '마을과 장터', '1 서양 판타지/플레이 - 필드 BGM/마을/Bustling_Village_loop.ogg'],
  ['bgm_live', 'Coffee Lounge', '저녁 방송', '1 서양 판타지/플레이 - 필드 BGM/시설 - 학교/Coffee_Lounge_loop.ogg'],
  ['bgm_close', 'Memories6', '둘만의 시간', '2 현대/스토리 - 이벤트 BGM/차분함 - 감동적임, 따뜻함/Memories6_loop.ogg'],
  ['bgm_winter', 'Powder Snow', '겨울', '1 서양 판타지/플레이 - 필드 BGM/마을 - 겨울/Powder_Snow_loop.ogg'],
  ['bgm_start', 'Daybreak', '인수하는 날', '2 현대/스토리 - 이벤트 BGM/차분함 - 밝음, 일상적임/Daybreak.ogg', [0.45, 95.6]],   // 되풀이용이 아니다 — 앞뒤의 빈 소리만 잘라 끝난 뒤 반 초 만에 다시 시작한다
  ['bgm_day2', 'Laid Back', '낮의 일과', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 밝음, 일상적임/Laid_Back_loop.ogg'],
  ['bgm_day3', 'Tea party', '낮의 일과', '1 서양 판타지/플레이 - 필드 BGM/시설 - 성, 저택/Tea_party_loop.ogg'],
  ['bgm_night2', 'Nocturnal Bloom', '저녁과 밤', '1 서양 판타지/플레이 - 필드 BGM/마을 - 시골/Nocturnal_Bloom_loop.ogg'],
  ['bgm_trip', 'Breeze4', '나들이', '1 서양 판타지/플레이 - 필드 BGM/자연 - 평야/Breeze4_loop.ogg'],
  ['bgm_hard', 'Entangle', '힘든 날', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 슬픔, 진지함/Entangle_loop.ogg'],
  // 행성과 축제 — 유저가 고른 것 (2026-12-29, 시안/배경음악-행성-고르기.html). 다섯 행성의 낮과 저녁, 들뜬 축제(벨드라 · 토르바 · 코어 월드), 고요한 축제(정거장 · 리네아)
  ['bgm_veldra', 'Harvest2', '벨드라의 낮', '1 서양 판타지/플레이 - 필드 BGM/마을 - 시골/Harvest2_loop.ogg'],
  ['bgm_ring', 'Whisper', '정거장의 낮', '1 서양 판타지/플레이 - 필드 BGM/공간 - 신비함/Whisper_loop.ogg'],
  ['bgm_torva', 'Alleyway', '토르바의 낮', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 진지함, 후련함/Alleyway_loop.ogg'],
  ['bgm_linea', 'Beach2', '리네아의 낮', '2 현대/플레이 - 필드 BGM/자연 - 바다/Beach2_loop.ogg'],
  ['bgm_core', 'Pop Motivation', '코어 월드의 낮', '2 현대/플레이 - 필드 BGM/도시 - 번화가/Pop_Motivation.ogg', [0.2, 167.9]],   // 되풀이용이 아니다 — Daybreak처럼 앞뒤의 빈 소리만 잘랐다(소리는 0.28초에 시작해 167.4초에 잦아든다)
  ['bgm_fest', 'Zephyr Fields', '들뜬 축제', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 밝음, 축제/Zephyr_Fields_loop.ogg'],
  ['bgm_fest_calm', 'Gentle Theme2 (MusicBox)', '고요한 축제', '1 서양 판타지/스토리 - 이벤트 BGM/감성적임 - 그리움, 따뜻함/Gentle Theme2_MusicBox_loop.ogg'],
];
if (!FF || !fs.existsSync(FF)) { console.log('FFMPEG에 ffmpeg.exe 경로를 적어 주세요'); process.exit(1); }
const run = (args, input) => execFileSync(FF, ['-v', 'error', ...args], { input, maxBuffer: 1 << 30 });
const tag = (id, text) => { const t = Buffer.from(`\0${text}`, 'latin1'), h = Buffer.alloc(10); h.write(id, 0, 'latin1'); h.writeUInt32BE(t.length, 4); return Buffer.concat([h, t]); };
fs.mkdirSync(OUT, { recursive: true });
for (const [name, title, , file, cut] of TRACKS) {   // cut = [처음, 끝] 초
  const src = path.join(SRC, file);
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(spawnSync(FF, ['-hide_banner', '-nostats', '-i', src, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr.split('Summary').pop())[1]);
  const raw = run([...(cut ? ['-ss', String(cut[0]), '-to', String(cut[1])] : []), '-i', src, '-ar', String(HZ), '-ac', '2', '-f', 'f32le', '-']), a = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), len = a.length / 2;
  const n = Math.round(len / FRAME), size = n * FRAME, gain = 10 ** ((LUFS - lufs) / 20), fit = new Float32Array(size * 2);
  for (let i = 0; i < size; i++) {   // 세 점이 아니라 네 점으로 잇는다(3차) — 끝에서는 처음으로 돌아간다
    const x = i * len / size, k = Math.floor(x), t = x - k;
    for (let c = 0; c < 2; c++) {
      const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((d) => a[((k + d + len) % len) * 2 + c]);
      fit[i * 2 + c] = gain * (p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))));
    }
  }
  const pad = PAD * FRAME * 2, ext = new Float32Array(fit.length + pad * 2);
  ext.set(fit.subarray(fit.length - pad)); ext.set(fit, pad); ext.set(fit.subarray(0, pad), pad + fit.length);
  const mp3 = run(['-f', 'f32le', '-ar', String(HZ), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', `${KBPS}k`, '-reservoir', '0', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], Buffer.from(ext.buffer));
  const at = [];
  for (let p = 0; p + 4 <= mp3.length && mp3[p] === 0xff;) { at.push(p); if (((mp3[p + 4] << 1) | (mp3[p + 5] >> 7)) !== 0) throw new Error(`${name}: 앞 조각에 기대는 조각이 있다`); p += Math.floor(144000 * KBPS / HZ) + ((mp3[p + 2] >> 1) & 1); }
  const first = PAD + Math.ceil(DELAY / FRAME), body = mp3.subarray(at[first], at[first + n]);
  const tags = Buffer.concat([tag('TIT2', title), tag('TPE1', 'PeriTune'), tag('TCOP', 'PeriTune, CC BY 4.0, https://peritune.com/ (loudness and format changed)')]), head = Buffer.from([73, 68, 51, 3, 0, 0, tags.length >> 21 & 127, tags.length >> 14 & 127, tags.length >> 7 & 127, tags.length & 127]);
  fs.writeFileSync(path.join(OUT, `${name}.mp3`), Buffer.concat([head, tags, body]));
  console.log(`${name}.mp3 ← ${title} · ${(size / HZ).toFixed(1)}초 · ${n}조각 · ${lufs} → ${LUFS} LUFS · 길이 ${((size / len - 1) * 100).toFixed(4)}% · ${Math.round(body.length / 1024)}KB`);
}
fs.writeFileSync(path.join(OUT, '출처.txt'), ['배경음악: PeriTune (https://peritune.com/) — CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)', '음량과 파일 형식을 바꾸었습니다.', '', ...TRACKS.map(([, title, where]) => `- ${title} (${where})`), ''].join('\r\n'));
