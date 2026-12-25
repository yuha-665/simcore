#!/usr/bin/env node
// 고치고 나면 돌리는 것 전부 (2026-12-25) — 빌드 → 번들 자리에 복사 → 코어 시험 → 전체 시험. 실패한 것과 건너뛴 것만 말한다.
//
//   node tools/check.js               전부
//   node tools/check.js vn tablet     이름에 vn · tablet이 든 시험만 (빌드와 코어 시험은 그대로)
//   node tools/check.js --no-build    지금 번들 그대로 시험만
//   node tools/check.js --jobs 4      한꺼번에 돌릴 개수 (안 적으면 CPU에 맞춘다)
//
// 왜 도구인가: 크롬으로 눌러 보는 시험은 플레이라이트를 못 찾으면 그 부분을 건너뛰고도 "0 failed"로 끝난다.
// 손으로 조립한 한 줄짜리 스위프는 그것을 통과로 셌다 (2026-12-25). 여기서는 건너뛴 것을 따로 세어 말한다.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..'), at = (...p) => path.join(ROOT, ...p);
const FILE = 'simcore.plugin.js';
const argv = process.argv.slice(2), has = (k) => argv.includes(k);
const jobsAt = argv.indexOf('--jobs');
const JOBS = jobsAt >= 0 ? Math.max(1, Number(argv[jobsAt + 1]) || 1) : Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)));
const names = argv.filter((a, i) => !a.startsWith('--') && !(jobsAt >= 0 && i === jobsAt + 1));
const die = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
const same = (a, b) => !!a && !!b && a.equals(b);

// ── 플레이라이트 ── 자리가 PC마다 다르다. 찾으면 시험들에게 일러 준다
function findPlaywright() {
  const spots = [process.env.SIMCORE_PLAYWRIGHT, at('node_modules', 'playwright'), at('..', 'autoqa', 'node_modules', 'playwright'), path.join(os.homedir(), 'autoqa', 'node_modules', 'playwright')];
  return spots.find((p) => p && fs.existsSync(path.join(p, 'package.json'))) || null;
}
const PW = findPlaywright(), env = PW ? { ...process.env, SIMCORE_PLAYWRIGHT: PW } : process.env;

// ── 빌드 ──
function build() {
  const bundle = read(at(FILE)), before = read(at('dist', FILE));
  const r = spawnSync(process.execPath, ['build.js'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) die(`빌드 실패\n${r.stderr || r.stdout}`);
  const now = read(at('dist', FILE));
  if (same(now, bundle)) return '빌드 — 번들과 바이트까지 같다';
  // 번들을 손으로 고친 판이면 덮어쓰지 않는다 — 소스로 되돌리는 길(unbundle)이 따로 있다
  const head = spawnSync('git', ['show', `HEAD:${FILE}`], { cwd: ROOT, maxBuffer: 1 << 28 }).stdout;
  if (bundle && !same(bundle, before) && !same(bundle, head)) die(`${FILE}이 마지막 빌드와도 커밋과도 다르다 — 번들을 직접 고쳤으면 먼저 node tools/unbundle.js ${FILE}`);
  fs.copyFileSync(at('dist', FILE), at(FILE));
  return '빌드 — 번들을 새로 넣었다 (리수에는 다시 임포트해야 한다)';
}

// ── 시험 ── 집계 줄이 둘이다: "N passed, 0 failed" · "[test-x] N/N 통과"
const passed = (line) => / 0 failed/.test(line) || /(\d+)\/\1 통과/.test(line);
function runTest(file) {
  return new Promise((done) => {
    const t0 = Date.now(), p = spawn(process.execPath, [path.join('테스트', file)], { cwd: ROOT, env });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      const line = out.split('\n').filter((l) => /\d+ failed|\d+\/\d+ 통과/.test(l)).pop() || '(집계 줄 없음)';
      done({ file, ok: code === 0 && passed(line), line: line.trim(), skip: /(?:플레이라이트가|크롬이) 없어[^\n]*건너|건너뜀 — 플레이라이트/.test(out), sec: (Date.now() - t0) / 1000, why: out.split('\n').filter((l) => /^\s*(FAIL|✗|❗)/.test(l)).slice(0, 4) });
    });
  });
}

(async () => {
  const t0 = Date.now();
  if (!has('--no-build')) console.log(build());
  const core = spawnSync(process.execPath, [path.join('test', 'run-tests.js')], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  const coreLine = (core.stdout || '').trim().split('\n').pop(), coreOk = core.status === 0 && /실패 0\b/.test(coreLine);
  console.log(`${coreOk ? '✓' : '✗'} 코어 시험 — ${coreLine}`);

  const files = fs.readdirSync(at('테스트')).filter((f) => /^test-.*\.js$/.test(f) && (!names.length || names.some((n) => f.includes(n))));
  if (!files.length) die(`맞는 시험이 없다: ${names.join(' ')}`);
  // 큰 것부터 — 끝에 긴 것 하나만 남아 기다리는 일이 없게
  const queue = files.map((f) => [f, fs.statSync(at('테스트', f)).size + (/playwright/.test(fs.readFileSync(at('테스트', f), 'utf8')) ? 1e6 : 0)]).sort((a, b) => b[1] - a[1]).map(([f]) => f);
  const res = [];
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) res.push(await runTest(queue.shift())); }));

  // 소리 · 애니메이션 시험은 여럿이 같이 돌아 바쁠 때 흔들린다 — 떨어진 것만 혼자 한 번 더. 붙으면 그렇게 말하고, 또 떨어지면 진짜다
  const shaky = [];
  for (const [i, r] of res.entries()) { if (r.ok) continue; const again = await runTest(r.file); if (again.ok) { shaky.push(r); res[i] = again; } else res[i] = again; }

  const bad = res.filter((r) => !r.ok), skip = res.filter((r) => r.ok && r.skip);
  for (const r of bad) { console.log(`✗ ${r.file} — ${r.line}`); for (const w of r.why) console.log(`    ${w.trim().slice(0, 200)}`); }
  for (const r of shaky) console.log(`△ ${r.file} — 같이 돌릴 때 한 번 떨어졌다가 혼자서는 붙었다: ${(r.why[0] || r.line).trim().slice(0, 160)}`);
  if (skip.length) console.log(`⚠ 크롬으로 보는 부분을 건너뛴 시험 ${skip.length}개: ${skip.map((r) => r.file.slice(5, -3)).join(' ')}\n  플레이라이트를 못 찾았다 — SIMCORE_PLAYWRIGHT에 node_modules/playwright 자리를 적고 다시 돌릴 것`);
  const slow = [...res].sort((a, b) => b.sec - a.sec).slice(0, 3).map((r) => `${r.file.slice(5, -3)} ${r.sec.toFixed(0)}초`).join(' · ');
  console.log(`${bad.length || !coreOk ? '✗' : skip.length ? '⚠' : '✓'} 시험 ${res.length}개 중 통과 ${res.length - bad.length}${bad.length ? ` · 실패 ${bad.length}` : ''}${skip.length ? ` · 일부 건너뜀 ${skip.length}` : ''} — ${((Date.now() - t0) / 1000).toFixed(0)}초 (${JOBS}개씩, 오래 걸린 것 ${slow})`);
  process.exit(bad.length || !coreOk ? 1 : skip.length ? 2 : 0);
})();
