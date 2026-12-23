const __P = (...p) => require('path').resolve(__dirname, ...p);
// v1.46.0 🎵 배경음악 — 조각 다루기(core/bgm.js) · 장면마다 고르기(vn.bgm). 진짜 크롬에서 트는 것은 test-bgm-ui.js
const fs = require('fs'), src = fs.readFileSync(__P('../simcore.plugin.js'), 'utf8');
(0, eval)(src.slice(src.indexOf('const SimCore = (() => {'), src.indexOf('(async () => {')) + '\n;globalThis.__SC = SimCore;');
const SC = globalThis.__SC, B = SC.require('bgm'), vn = SC.require('vn'), engine = SC.require('engine'), { validateSchema } = SC.require('validate');
const R = [], J = JSON.stringify, ck = (n, ok, x = '') => R.push([!!ok, n, x]), clone = (x) => JSON.parse(J(x));

// 진짜 모양의 조각 — 160k 44.1kHz 스테레오. 음량 값(global_gain)만 뜻이 있다. i번 조각은 첫 자료 칸에 i를 적어 둔다
const HEAD = [0xff, 0xfb, 0xa0, 0x00];
function frame(i, gain = 180, padded = i % 3 === 0) {
  const b = new Uint8Array(522 + (padded ? 1 : 0));
  b.set([HEAD[0], HEAD[1], HEAD[2] | (padded ? 2 : 0), HEAD[3]]);
  for (let k = 0; k < 4; k++) B.putBits(b, 4 * 8 + 20 + 59 * k + 21, gain);
  b[40] = i & 255; b[41] = i >> 8;
  return b;
}
const join = (l) => { const o = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; };
const N = 400, song = join(Array.from({ length: N }, (_, i) => frame(i))), info = B.parse(song);
const read = (bytes) => { const f = B.parse(bytes); return f.at.map((p, k) => ({ i: bytes[p + 40] | (bytes[p + 41] << 8), g: B.getBits(bytes, p * 8 + 32 + 20 + 21), len: f.len[k] })); };

ck('조각을 센다 — 수 · 한 조각의 길이', info.n === N && Math.abs(info.sec - 1152 / 44100) < 1e-9, J([info.n, info.sec]));
{ const id3 = join([new Uint8Array([73, 68, 51, 3, 0, 0, 0, 0, 0, 20]), new Uint8Array(20).fill(65), song]); const f = B.parse(id3); ck('앞에 붙은 이름표(ID3)는 건너뛴다', f.n === N && f.at[0] === 30, J([f.n, f.at[0]])); }
ck('mp3가 아니면 null', B.parse(new Uint8Array([1, 2, 3, 4, 5, 6])) === null && B.parse(new Uint8Array(0)) === null, '');
{ const cut = song.slice(0, song.length - 100), f = B.parse(cut); ck('끝이 잘린 파일은 온전한 조각까지만', f.n === N - 1, f.n); }

{ const s = B.song(song, info, { from: 390, least: 12, fadeIn: 1, fadeOut: 1 }), l = read(s);
  ck('곡 — 적은 자리부터 이어지고 끝에서 처음으로 돌아간다', l.slice(0, 14).map((x) => x.i).join() === '390,391,392,393,394,395,396,397,398,399,0,1,2,3', l.slice(0, 14).map((x) => x.i).join());
  ck('곡 — 짧으면 되풀이해 채우고 늘 곡의 끝에서 멈춘다', l.at(-1).i === N - 1 && l.length * info.sec >= 12 && (l.length - 10) % N === 0, J([l.length, l.at(-1)]));
  const mid = l[200]; ck('곡 — 가운데는 원래 음량', mid.g === 180, mid.g);
  ck('곡 — 서서히 커지고 서서히 작아진다', l[0].g < 150 && l[10].g > l[0].g && l[20].g >= l[10].g && l[45].g === 180 && l.at(-1).g < 150 && l.at(-20).g > l.at(-1).g, J([0, 10, 20, 45].map((k) => l[k].g)) + J([-20, -1].map((k) => l.at(k).g))); }
ck('음량 — 1.5dB씩. −6dB면 네 칸 아래', read(B.song(song, info, { least: 5, db: -6, fadeIn: 0, fadeOut: 0 }))[50].g === 176 && read(B.song(song, info, { least: 5, db: 4.5, fadeIn: 0, fadeOut: 0 }))[50].g === 183, '');
{ const quiet = join(Array.from({ length: 40 }, (_, i) => frame(i, i < 20 ? 0 : 3))), l = read(B.song(quiet, B.parse(quiet), { least: 0, db: -12, fadeIn: 0, fadeOut: 0 })); ck('원래 소리가 없던 조각은 그대로, 바닥 밑으로 안 내려간다', l[0].g === 0 && l[30].g === 1, J([l[0].g, l[30].g])); }
{ const t = read(B.tail(song, info, { at: 395, db: -6, sec: 1 })); ck('꼬리 — 듣던 자리부터 작아지며 끝난다', t[0].i === 395 && t[5].i === 0 && t[0].g <= 176 && t.at(-1).g < 140 && t.every((x, k) => !k || x.g <= t[k - 1].g) && Math.abs(t.length * info.sec - 1) < 0.05, J([t[0], t.at(-1), t.length])); }
ck('원본은 안 바뀐다', read(song).every((x) => x.g === 180), '');
{ const u = B.dataUrl(song.slice(0, 1000)); ck('주소로 — data:audio/mpeg', u.startsWith('data:audio/mpeg;base64,') && Buffer.from(u.split(',')[1], 'base64').equals(Buffer.from(song.slice(0, 1000))), u.slice(0, 40)); }
// 지금 듣는 자리 — 곡의 몇째 조각인가
{ const play = { from: 390, count: 410, n: N }; ck('듣는 자리 — 지난 시간으로 센다. 한 바퀴 돌면 적은 자리로', B.where(play, 0) === 390 && B.where(play, 15 * info.sec + 0.001, info.sec) === 5 && B.where(play, 411 * info.sec + 0.001, info.sec) === 391, J([B.where(play, 0), B.where(play, 15 * info.sec + 0.001, info.sec), B.where(play, 411 * info.sec + 0.001, info.sec)])); }

// ── 장면마다 고르기 ──
const BOT = {
  simcore: '0.1', meta: { name: '음악 시험' }, time: { start: '2030-04-01 08:00', expose: ['hour'] },
  vars: [{ id: 'place', type: 'enum', enum: ['집', '마을'], init: '집' }, { id: 'sky', type: 'enum', enum: ['맑음', '비'], init: '맑음' }, { id: 'air', type: 'bool', init: false }],
  assets: { by: 'main', packs: [{ id: 'face', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'emo', values: ['smile', 'sad'] }] }, { id: 'act', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: ['ann', 'bea'] }, { id: 'do', values: ['hug', 'milk'] }] }] },
  vn: { on: true, bg: { placeVar: 'place', places: { 집: 'home', 마을: 'town' }, weatherVar: 'sky' }, names: { ann: '앤', bea: '비' },
    bgm: [{ name: 'm_close', when: 'not air', packs: ['act'], skip: ['milk'] }, { name: 'm_live', when: 'air' }, { name: 'm_rain', when: 'sky == "비"' }, { name: 'm_town', when: 'place == "마을"' }, { name: 'm_day' }] },
};
const V = validateSchema(BOT); ck('검증을 넘는다', !V.errors.length, J(V.errors.slice(0, 3)));
const cfg = vn.vnConfig(BOT), scene = (vars) => { const st = engine.initState(BOT); Object.assign(st.vars, vars); return vn.stateScene(BOT, cfg, st, { makeLookup: engine.makeLookup, mapView: SC.require('map').mapView }); };
const names = ['m_close', 'm_live', 'm_rain', 'm_town', 'm_day'];
const draw = (text, { from = null, to = {}, wasHot = false, cues } = {}) => {
  const a = from && scene(from), b = scene(to);
  return vn.renderVnMessage(text, { cfg, packs: BOT.assets.packs, n: 1, assetSet: null, picks: new Map(), startWords: a && a.words, endWords: b.words, startPlace: a && a.place, endPlace: b.place, startTune: a && a.tune, endTune: b.tune, wasHot, cueScenes: cues, moveAnchor: null, prevChars: [], statusHtml: '', statusTop: false, buttons: [], fsOk: true, fs: null });
};
const tunes = (r) => [...r.html.split('<style>')[0].matchAll(/sim-vn-layer sim-vn-l-\d+([^"]*)"/g)].map((m) => names[/sim-vn-tu-(\d+)/.exec(m[1])?.[1]] ?? null);
const P = (...n) => n.map((x) => `<img="${x}">\n\n"말."`).join('\n\n');
ck('상태로 고른다 — 위에서부터 처음 맞는 곡', J([{}, { place: '마을' }, { place: '마을', sky: '비' }, { sky: '비', air: true }].map((x) => tunes(draw(P('ann.smile'), { to: x }))[0])) === J(['m_day', 'm_town', 'm_rain', 'm_live']), J([{}, { place: '마을' }].map((x) => tunes(draw(P('ann.smile'), { to: x })))));
ck('그림으로 고른다 — 그 그림부터 메시지 끝까지', J(tunes(draw(P('ann.smile', 'ann.hug', 'ann.smile', 'bea.sad')))) === J(['m_day', 'm_close', 'm_close', 'm_close']), J(tunes(draw(P('ann.smile', 'ann.hug', 'ann.smile', 'bea.sad')))));
ck('뺀 그림(skip)은 곡을 안 바꾼다', J(tunes(draw(P('ann.milk', 'ann.smile')))) === J(['m_day', 'm_day']), '');
ck('조건(when)이 안 맞으면 그림이 나와도 안 바뀐다 — 방송 중', J(tunes(draw(P('ann.hug'), { to: { air: true } }))) === J(['m_live']), '');
{ const a = draw(P('ann.hug')), b = draw(P('ann.smile', 'ann.hug'), { wasHot: a.hot }), c = draw(P('ann.smile', 'bea.sad'), { wasHot: b.hot });
  ck('앞 글에 이어지면 첫 그림부터 그 곡, 이어지지 않으면 처음부터 원래 곡', a.hot === true && J(tunes(b)) === J(['m_close', 'm_close']) && J(tunes(c)) === J(['m_day', 'm_day']) && c.hot === false, J([a.hot, tunes(b), tunes(c), c.hot])); }
{ const r = draw(`${P('ann.hug')}\n\n⟦무대: 마을⟧\n\n${P('ann.smile')}`, { cues: (l) => l.map(() => scene({ place: '마을' })) }), t = tunes(r); ck('자리를 옮기면 그 자리의 곡으로 돌아온다', t[0] === 'm_close' && t.at(-1) === 'm_town', J(t)); }
{ const off = clone(BOT); delete off.vn.bgm; const c = vn.vnConfig(off), h = vn.renderVnMessage(P('ann.smile'), { cfg: c, packs: BOT.assets.packs, n: 1, assetSet: null, picks: new Map(), startWords: null, endWords: { place: '', time: '', weather: '' }, moveAnchor: null, prevChars: [], buttons: [], fsOk: true, fs: null }).html; ck('안 적은 봇에는 흔적이 없다', !c.bgm && !/sim-vn-tu-|sim-vn-bgm|sim-vn-mu-/.test(h), ''); }
{ const bad = (f) => { const b = clone(BOT); f(b.vn); const v = validateSchema(b); return { e: v.errors.map((x) => x.path), w: v.warnings.map((x) => x.path) }; };
  ck('검증 — 이름 · 식 · 없는 팩 · 모양', bad((v) => { v.bgm[1].name = 'a{b}'; }).e.includes('$.vn.bgm[1].name') && bad((v) => { v.bgm[1].when = '없는것'; }).e.includes('$.vn.bgm[1].when') && bad((v) => { v.bgm[0].packs = ['x']; }).e.includes('$.vn.bgm[0].packs[0]') && bad((v) => { v.bgm = {}; }).e.includes('$.vn.bgm'), J(bad((v) => { v.bgm[0].packs = ['x']; })));
  ck('검증 — 조건 없는 곡 뒤의 곡은 안 나온다고 알린다', bad((v) => { v.bgm.push({ name: 'm_never' }); }).w.includes('$.vn.bgm[5]'), J(bad((v) => { v.bgm.push({ name: 'm_never' }); }).w)); }
ck('새 단추를 읽는다', J(SC.require('render').decodeHitClass('x-risu-sim-hit x-risu-sim-hitvn-bgm')) === J({ kind: 'vn', op: 'bgm' }), '');
{ const { varReferenceIndex } = SC.require('editor'), idx = varReferenceIndex(BOT); ck('편집기가 음악이 쓰는 변수를 안다', (idx.get('air') || []).some((x) => /VN|무대/.test(x.where) && /배경음악/.test(x.what)), J(idx.get('air'))); }

const n = R.filter((r) => r[0]).length;
for (const [ok, name, x] of R) console.log(`${ok ? '✓' : '✗'} ${name}${!ok && x !== '' ? ` → ${String(x).slice(0, 400)}` : ''}`);
console.log(`\ntest-bgm: ${n} passed, ${R.length - n} failed`);
process.exit(n === R.length ? 0 : 1);
