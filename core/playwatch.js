'use strict';
// 🎮 놀이판의 게임기 (v1.79.0) — 둘이 게임하는 것을 옆에서 본다. 세 종목: 우주 함대전 · 도로 경주 · 격투. 화면은 playwatchview.js, 판을 여는 규칙은 arcade.js
//
//   규칙(sim)  : 씨앗 하나로 1/60초씩 도는 계산. 화면을 모른다. playOut()이 화면 없이 끝까지 돌려 승패와 「이야기로 넘길 줄」을 먼저 낸다.
//   화면(view) : 같은 씨앗으로 규칙을 다시 돌리며 캔버스에 그린다 → 본 것과 결과가 늘 같다. 불꽃 · 흔들림 같은 꾸밈은 따로 난수를 쓴다.
//   규칙 안에서는 sin · cos · random을 안 쓴다(기기마다 끝자리가 달라 다시 볼 때 갈라진다). 방향은 단위 벡터로 돌린다.
(function (root) {
const W = 960, H = 540, DT = 1 / 60;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
function makeRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? a : b); };
const iga = (w) => josa(w, '이', '가'), eul = (w) => josa(w, '을', '를'), eun = (w) => josa(w, '은', '는');

// ════════════════ 1. 우주 함대전 — 규칙 ════════════════
// 배를 어떻게 꾸몄나(fit)가 수치를 바꾼다. 다음 봇에서는 이 표 자리에 플레이어의 배 상태가 들어간다
const FITS = {
  '균형': { sh: 1.08, hp: 1.04 }, '주포': { beam: 1.4, beamCd: 0.85, sh: 0.92 }, '실드': { sh: 1.38, regen: 1.3, beam: 0.8, misDmg: 0.92 }, '편대': { figs: 2, sh: 0.95 }, '미사일': { mis: 2, misDmg: 1.05, sh: 0.9 },
};
const KIND = {
  cap: { hp: 560, sh: 260, r: 36, spd: 15, turn: 0.14 }, des: { hp: 150, sh: 70, r: 18, spd: 36, turn: 0.55 }, fig: { hp: 26, sh: 9, r: 8, spd: 118, turn: 2.7 },
};
function fleetSim(seed, sides) {
  const rnd = makeRng(seed), ships = [], shots = [], flip = [], R = (a, b) => a + rnd() * (b - a);
  const w = { t: 0, ships, shots, beams: [], emit: [], done: false, win: -1, over: 0, stat: { lead: 0, turns: 0, beam: [0, 0], lost: [0, 0], low: [1, 1], by: '' } };
  const fit = sides.map((s) => ({ beam: 1, beamCd: 1, sh: 1, regen: 1, figs: 0, figDmg: 1, hp: 1, mis: 0, misDmg: 1, ...FITS[s.fit || '균형'] }));
  const add = (side, kind, x, y) => { const k = KIND[kind], f = fit[side], hp = k.hp * f.hp, sh = k.sh * f.sh;
    ships.push({ id: ships.length, side, kind, x, y, hx: side ? -1 : 1, hy: 0, vx: 0, vy: 0, r: k.r, hp, sh, mhp: hp, msh: sh, gun: R(0, 0.6), mis: R(1.5, 3.5), beam: R(5, 7.5) * f.beamCd, pd: 0, charge: 0, fire: 0, hurt: 9, dodge: 0, dx: 0, dy: 0, sway: R(0, 6), alive: true, tgt: null, think: 0, orb: rnd() < 0.5 ? 1 : -1 }); };
  for (const s of [0, 1]) { const at = (x) => (s ? W - x : x);
    add(s, 'cap', at(110), H / 2 + R(-20, 20)); add(s, 'des', at(205), 150 + R(-20, 20)); add(s, 'des', at(205), 390 + R(-20, 20));
    for (let i = 0, n = 5 + fit[s].figs; i < n; i++) add(s, 'fig', at(250 + (i % 2) * 24), 90 + (i * 360) / (n - 1)); }
  const cap = (s) => ships.find((x) => x.side === s && x.kind === 'cap');
  const near = (me, ok) => { let b = null, d = 1e9; for (const o of ships) if (o.alive && o.side !== me.side && ok(o)) { const q = (o.x - me.x) ** 2 + (o.y - me.y) ** 2; if (q < d) { d = q; b = o; } } return b; };
  const turn = (s, dx, dy, rate) => { const l = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / l, uy = dy / l, c = s.hx * uy - s.hy * ux, d = s.hx * ux + s.hy * uy, m = rate * DT, a = d < 0 ? (c < 0 ? -m : m) : clamp(c, -m, m);
    const nx = s.hx - s.hy * a, ny = s.hy + s.hx * a, n = Math.sqrt(nx * nx + ny * ny); s.hx = nx / n; s.hy = ny / n; };
  const shoot = (s, t, kind, spd, dmg, spread) => { const d = Math.sqrt((t.x - s.x) ** 2 + (t.y - s.y) ** 2), lead = d / spd; let dx = t.x + t.vx * lead - s.x, dy = t.y + t.vy * lead - s.y; const l = Math.sqrt(dx * dx + dy * dy) || 1, k = R(-spread, spread); dx /= l; dy /= l;
    const vx = dx - dy * k, vy = dy + dx * k; dmg *= 0.72 + sides[s.side].skill * 0.36; shots.push({ x: s.x + dx * s.r * 0.8, y: s.y + dy * s.r * 0.8, hx: vx, hy: vy, spd, side: s.side, from: s.kind, kind, dmg, life: kind === 'mis' ? 4.5 : 1.5, t }); w.emit.push({ k: 'shot', kind, from: s.kind, x: s.x, y: s.y }); };
  const hurt = (o, dmg, x, y, by) => { if (!o.alive || w.win >= 0) return; dmg *= 1 + Math.max(0, w.t - 36) * 0.05; o.hurt = 0;
    if (o.sh > 0) { o.sh -= dmg; w.emit.push({ k: 'shield', o, x, y, dmg }); if (o.sh <= 0) { o.hp += o.sh; o.sh = 0; w.emit.push({ k: 'break', o, x: o.x, y: o.y }); } } else { o.hp -= dmg; w.emit.push({ k: 'hit', o, x, y, dmg }); }
    if (o.kind === 'cap') w.stat.low[o.side] = Math.max(0, Math.min(w.stat.low[o.side], o.hp / o.mhp));
    if (o.hp <= 0) { o.alive = false; w.emit.push({ k: 'boom', o, x: o.x, y: o.y, kind: o.kind }); w.stat.lost[o.side]++; if (o.kind === 'cap') { w.win = 1 - o.side; w.stat.by = by; } } };
  w.step = () => {
    w.t += DT; w.emit.length = 0; w.beams.length = 0;
    if (!flip.length) flip.push(...ships.slice().reverse());
    for (const s of (Math.round(w.t * 60) % 2 ? ships : flip)) { if (!s.alive) continue;
      const k = KIND[s.kind], me = sides[s.side], f = fit[s.side], skill = me.skill, rest = w.win >= 0;
      s.hurt += DT; if (s.hurt > 2.6 && s.sh < s.msh && s.kind !== 'fig' && (s.sh > 0 || s.hurt > 7)) s.sh = Math.min(s.msh, s.sh + s.msh * 0.035 * f.regen * DT);
      if ((s.think -= DT) <= 0 || !s.tgt?.alive) { s.think = R(0.6, 1.4);
        s.tgt = s.kind === 'cap' ? cap(1 - s.side) : s.kind === 'des' ? (rnd() < 0.45 + me.nerve * 0.2 ? cap(1 - s.side) : near(s, (o) => o.kind !== 'fig')) : near(s, (o) => o.kind === 'fig') ?? near(s, () => true);
        if (s.kind === 'fig' && rnd() < 0.2 + me.nerve * 0.1) s.tgt = near(s, (o) => o.kind !== 'fig') ?? s.tgt; if (!s.tgt?.alive) s.tgt = near(s, () => true); }
      const t = s.tgt; if (!t) { s.x += s.vx * DT; s.y += s.vy * DT; continue; }
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.sqrt(dx * dx + dy * dy) || 1, aim = (1 - skill) * 0.11 + 0.025;
      if (s.kind === 'fig') {
        if (s.dodge > 0) { s.dodge -= DT; turn(s, s.dx, s.dy, k.turn * 1.15); } else { turn(s, dx + t.vx * 0.3, dy + t.vy * 0.3, k.turn * (0.9 + skill * 0.25)); if (d < (t.kind === 'fig' ? 36 : t.r + 46)) { s.dodge = R(0.5, 1); const z = rnd() < 0.5 ? 1 : -1; s.dx = -dy * z + dx * 0.25; s.dy = dx * z + dy * 0.25; } }
        if (s.x < 40 || s.x > W - 40 || s.y < 40 || s.y > H - 40) { s.dodge = 0.3; s.dx = W / 2 - s.x; s.dy = H / 2 - s.y; }
        s.vx = s.hx * k.spd; s.vy = s.hy * k.spd; s.gun -= DT;
        if (!rest && s.gun <= 0 && d < 165 && (s.hx * dx + s.hy * dy) / d > 0.93) { s.gun = R(0.24, 0.34); shoot(s, t, 'pulse', 520, 3.2 * f.figDmg * (t.kind === 'cap' ? 0.55 : 1), aim); }
      } else if (s.kind === 'des') {
        const want = 240 - me.nerve * 25, side = s.orb, ax = d > want ? dx : -dx * 0.4 - dy * side, ay = d > want ? dy : -dy * 0.4 + dx * side; turn(s, ax + (W / 2 - s.x) * 0.2, ay + (H / 2 - s.y) * 0.5, k.turn);
        s.vx = lerp(s.vx, s.hx * k.spd, DT); s.vy = lerp(s.vy, s.hy * k.spd, DT); s.gun -= DT; s.mis -= DT;
        if (!rest && s.gun <= 0) { const q = near(s, () => true); s.gun = 0.62; if (q && (q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 230 * 230) shoot(s, q, 'pulse', 470, 5, aim * 1.3); }
        if (!rest && s.mis <= 0 && d < 470) { s.mis = R(4, 5.4); for (let i = 0, n = 4 + f.mis; i < n; i++) { shoot(s, t, 'mis', R(150, 190), 13 * f.misDmg, 0); const m = shots[shots.length - 1], z = (i - (n - 1) / 2) * 0.55; const hx = m.hx - m.hy * z, hy = m.hy + m.hx * z, l = Math.sqrt(hx * hx + hy * hy); m.hx = hx / l; m.hy = hy / l; } }
      } else {
        const stand = 480 - me.nerve * 60; s.sway += DT * 0.4; const wave = (s.sway % 8 < 4 ? 1 : -1) * 60; turn(s, dx, dy, k.turn);
        const go = d > stand ? 1 : d < stand - 60 ? -0.7 : 0; s.vx = lerp(s.vx, (dx / d) * k.spd * go, DT * 0.6); s.vy = lerp(s.vy, (dy / d) * k.spd * go + clamp(H / 2 + wave - s.y, -1, 1) * 9, DT * 0.6);
        s.gun -= DT; s.pd -= DT; if (!rest && s.gun <= 0) { s.gun = 0.42; const q = rnd() < 0.55 ? near(s, (o) => o.kind !== 'cap') ?? t : t; if ((q.x - s.x) ** 2 + (q.y - s.y) ** 2 < 430 * 430) shoot(s, q, 'shell', 430, 9, aim * 1.1); }
        if (s.pd <= 0) { const m = shots.find((b) => b.kind === 'mis' && b.side !== s.side && (b.x - s.x) ** 2 + (b.y - s.y) ** 2 < 115 * 115); if (m) { s.pd = lerp(0.62, 0.34, skill); m.life = 0; w.emit.push({ k: 'pd', x: s.x, y: s.y, x2: m.x, y2: m.y, side: s.side }); } }
        if (s.fire > 0) { s.fire -= DT; const len = 1100, ox = s.x + s.hx * s.r, oy = s.y + s.hy * s.r; w.beams.push({ x: ox, y: oy, hx: s.bx, hy: s.by, side: s.side, p: s.fire / 0.75 });
          for (const o of ships) if (o.alive && o.side !== s.side) { const rx = o.x - ox, ry = o.y - oy, al = rx * s.bx + ry * s.by, off = Math.abs(rx * s.by - ry * s.bx); if (al > 0 && al < len && off < o.r * 0.9 + 7) { const was = o.hp; hurt(o, 128 * f.beam * DT * (o.kind === 'fig' ? 3 : 1), o.x - s.bx * o.r, o.y - s.by * o.r, 'beam'); w.stat.beam[s.side] += Math.max(0, was - o.hp); } } }
        else if (s.charge > 0) { s.charge -= DT; if (s.charge <= 0 && !rest) { s.fire = 0.75; const z = R(-1, 1) * (1 - skill) * 0.14, l = Math.sqrt((dx - dy * z) ** 2 + (dy + dx * z) ** 2); s.bx = (dx - dy * z) / l; s.by = (dy + dx * z) / l; w.emit.push({ k: 'beam', s }); } }
        else if (!rest && (s.beam -= DT) <= 0) { s.beam = R(7, 9) * f.beamCd; s.charge = 1.3; w.emit.push({ k: 'charge', s }); }
      }
      s.x = clamp(s.x + s.vx * DT, 20, W - 20); s.y = clamp(s.y + s.vy * DT, 20, H - 20);
    }
    for (const b of shots) { if (b.kind === 'mis') { const t = b.t.alive ? b.t : (b.t = near(b, (o) => o.kind !== 'fig') ?? b.t); if (b.life < 4.1 && t.alive) turn(b, t.x - b.x, t.y - b.y, 3.1); b.spd = Math.min(300, b.spd + 90 * DT); }
      b.x += b.hx * b.spd * DT; b.y += b.hy * b.spd * DT; b.life -= DT; if (b.life <= 0) continue;
      for (const o of ships) if (o.alive && o.side !== b.side && (o.x - b.x) ** 2 + (o.y - b.y) ** 2 < (o.r + 3) ** 2) { b.life = 0; hurt(o, b.dmg * R(0.85, 1.15), b.x, b.y, b.kind === 'mis' ? 'mis' : 'gun'); if (b.kind === 'mis') w.emit.push({ k: 'pop', x: b.x, y: b.y }); break; } }
    for (let i = shots.length - 1; i >= 0; i--) if (shots[i].life <= 0) shots.splice(i, 1);
    const pw = (s) => ships.reduce((n, o) => n + (o.alive && o.side === s ? (o.hp + o.sh) * (o.kind === 'cap' ? 1.4 : 1) : 0), 0), a = pw(0), b = pw(1); w.score = [a, b]; const L = a > b * 1.06 ? 1 : b > a * 1.06 ? -1 : 0; if (L && L !== w.stat.lead) { if (w.stat.lead) w.stat.turns++; w.stat.lead = L; }
    if (w.win < 0 && w.t > 90) { w.win = a >= b ? 0 : 1; w.stat.by = 'time'; } if (w.win >= 0 && (w.over += DT) > 3) w.done = true;
  };
  w.line = () => { const A = sides[w.win].name, B = sides[1 - w.win].name, left = w.stat.low[w.win]; const how = { beam: '주포 한 방이 결정타였다', mis: '미사일 세례가 결정타였다', gun: '끈질긴 포격으로 끝냈다', time: '시간이 다 되어 판정으로 갈렸다' }[w.stat.by];
    return `우주 함대전: ${iga(A)} ${eul(B)} 이겼다. ${how}. ${A}의 기함 체력은 ${Math.max(1, Math.round(left * 100))}% 남았다${left < 0.25 ? '(아슬아슬했다)' : left > 0.7 ? '(여유로웠다)' : ''}.${w.stat.turns >= 2 ? ` 우세가 ${w.stat.turns}번 뒤집혔다.` : ''}`; };
  return w;
}

// ════════════════ 2. 도로 경주 — 규칙 ════════════════
const LAPS = 3;
function raceSim(seed, sides) {
  const rnd = makeRng(seed), R = (a, b) => a + rnd() * (b - a), road = [], road1 = (n, c, h) => { for (let i = 0; i < n; i++) { const e = i < n / 3 ? ease((i * 3) / n) : i > (n * 2) / 3 ? ease(((n - i) * 3) / n) : 1, p = i / n; road.push({ c: c * e, y: 0, dh: h * 4 * p * (1 - p) * (p < 0.5 ? 1 : 1) * (p < 0.5 ? 1 : -1) }); } };
  road1(70, 0, 0); for (let i = 0; i < 9; i++) { road1(Math.floor(R(55, 95)), (i % 2 ? -1 : 1) * R(1.6, 5.2), R(-1, 1) * 26); if (rnd() < 0.55) road1(Math.floor(R(20, 45)), 0, R(-1, 1) * 30); } road1(50, 0, 0);
  let y = 0; for (const s of road) { y += s.dh; s.y = y; } const drift = y / road.length; road.forEach((s, i) => { s.y -= drift * i; });
  const N = road.length, end = N * LAPS, cars = [];
  const add = (who, z, x, skill, nerve) => cars.push({ who, z, x, v: 0, skill, nerve, tx: x, think: 0, boost: 30, on: 0, spin: 0, place: 0, fin: 0, lean: 0, luck: R(-0.004, 0.004) });
  const left = rnd() < 0.5 ? 0 : 1; for (const i of [left, 1 - left]) add(i, 8, i === left ? -0.35 : 0.35, sides[i].skill, sides[i].nerve); for (let i = 0; i < 5; i++) add(-1, 14 + i * 5, i % 2 ? 0.55 : -0.55, R(0.25, 0.55), R(0.2, 0.6));
  const pl = (i) => cars.find((c) => c.who === i), w = { t: -3, road, N, end, cars, pl, emit: [], done: false, win: -1, over: 0, stat: { lead: -1, turns: 0, spin: [0, 0], gap: 0, place: [0, 0], boost: [0, 0] } };
  w.step = () => {
    w.emit.length = 0; const was = w.t; w.t += DT; if (was < 0) { for (const k of [-3, -2, -1, 0]) if (was < k + DT && w.t >= k + DT) w.emit.push({ k: 'count', n: -k }); if (w.t < 0) return; }
    const P = [pl(0), pl(1)];
    for (const c of cars) { const s = road[Math.floor(c.z) % N], next = road[Math.floor(c.z + 14) % N], curve = Math.abs(next.c) / 5.2, human = c.who >= 0;
      let max = (human ? 62 : 54.5) * (1 + c.luck); max *= 1 - curve * lerp(0.24, 0.13, c.skill); if (human) { const gap = P[1 - c.who].z - c.z; max *= 1 + clamp(gap / 60, -1, 1) * 0.035; }
      if (c.spin > 0) { c.spin -= DT; max *= 0.35; } if (Math.abs(c.x) > 1.02) max *= 0.72;
      if ((c.think -= DT) <= 0) { c.think = R(0.35, 0.8); let best = clamp(-s.c * 0.11 + R(-0.25, 0.25), -0.8, 0.8); const ahead = cars.find((o) => o !== c && o.z > c.z && o.z - c.z < 9 && Math.abs(o.x - c.x) < 0.42); if (ahead) best = ahead.x > 0 ? ahead.x - 0.62 : ahead.x + 0.62; c.tx = clamp(best, -0.86, 0.86);
        if (human && !c.fin && c.spin <= 0 && curve > 0.5 && rnd() < (1 - c.skill) * 0.05 + c.nerve * 0.016) { c.spin = R(0.7, 1); w.stat.spin[c.who]++; w.emit.push({ k: 'spin', c }); }
        if (human && !c.fin && c.boost >= 100 && curve < 0.45 && rnd() < 0.35 + c.nerve * 0.5) { c.on = 1.7; c.boost = 0; w.stat.boost[c.who]++; w.emit.push({ k: 'boost', c }); } }
      if (c.on > 0) { c.on -= DT; max *= 1.22; } if (human) c.boost = Math.min(100, c.boost + (5 + curve * 15) * DT);
      const tow = cars.some((o) => o !== c && o.z - c.z > 2 && o.z - c.z < 10 && Math.abs(o.x - c.x) < 0.25); if (tow) max *= 1.03;
      if (c.fin) max = 30; c.v += (max - c.v) * (c.v < max ? 0.75 : 2.2) * DT; const ox = c.x; c.x = clamp(c.x + clamp(c.tx - c.x, -1, 1) * 1.7 * DT * (0.5 + c.v / 90) + s.c * 0.035 * DT * (c.v / 60), -1.15, 1.15); c.lean = lerp(c.lean, clamp((c.x - ox) * 60 + s.c * 0.12, -1, 1), 0.12); c.z += c.v * DT;
      for (const o of cars) if (o !== c && o.z > c.z && o.z - c.z < 1.7 && Math.abs(o.x - c.x) < 0.3 && c.v > o.v) { const dv = c.v - o.v; c.v = o.v * 0.94; o.v += dv * 0.3; c.tx = c.x > o.x ? c.x + 0.4 : c.x - 0.4; if (dv > 3 && c.who >= 0) w.emit.push({ k: 'bump', c }); }
      if (!c.fin && c.z >= end) { c.fin = w.t - (c.z - end) / c.v; if (human) { w.stat.place[c.who] = cars.filter((o) => o.fin && o.fin <= c.fin).length; w.emit.push({ k: 'finish', c }); if (w.win < 0) w.win = c.who; } } }
    cars.slice().sort((a, b) => b.z - a.z).forEach((c, i) => { c.place = i + 1; }); const L = P[0].z > P[1].z + 0.6 ? 0 : P[1].z > P[0].z + 0.6 ? 1 : w.stat.lead; if (L !== w.stat.lead && w.win < 0) { if (w.stat.lead >= 0) { w.stat.turns++; w.emit.push({ k: 'pass', who: L }); } w.stat.lead = L; }
    w.score = [P[0].z, P[1].z]; if (P[0].fin && P[1].fin) { w.win = P[0].fin <= P[1].fin ? 0 : 1; w.stat.gap = Math.abs(P[0].fin - P[1].fin); if ((w.over += DT) > 2.4) w.done = true; }
  };
  w.line = () => { const A = sides[w.win].name, B = sides[1 - w.win].name, sp = w.stat.spin[1 - w.win]; return `도로 경주(${LAPS}바퀴): ${iga(A)} ${eul(B)} ${w.stat.gap.toFixed(1)}초 차이로 앞질러 들어왔다${w.stat.gap < 0.5 ? '(거의 동시였다)' : ''}. ${w.stat.turns ? `둘의 순위가 ${w.stat.turns}번 바뀌었다.` : '한 번도 앞자리를 안 내줬다.'}${sp ? ` ${eun(B)} ${sp}번 미끄러졌다.` : ''}`; };
  return w;
}

// ════════════════ 3. 격투 — 규칙 ════════════════
const MOVES = {
  jab: { st: 0.08, act: 0.07, rec: 0.15, rng: 66, dmg: 4.5, stun: 0.24, push: 90 }, kick: { st: 0.16, act: 0.09, rec: 0.22, rng: 86, dmg: 7.5, stun: 0.3, push: 170 }, upper: { st: 0.25, act: 0.1, rec: 0.38, rng: 70, dmg: 12, stun: 0.55, push: 120, up: 330 },
  wave: { st: 0.55, act: 0.12, rec: 0.5, rng: 0, dmg: 21, stun: 0.6, push: 300, up: 240 },
};
function fightSim(seed, sides) {
  const rnd = makeRng(seed), R = (a, b) => a + rnd() * (b - a);
  const mk = (i) => ({ i, x: i ? 620 : 340, y: 0, vx: 0, vy: 0, face: i ? -1 : 1, hp: 100, gauge: 20, st: 'idle', t: 0, mv: null, hit: false, think: R(0.1, 0.4), combo: 0, won: 0, guard: 0 });
  const w = { t: 0, rt: 0, round: 1, phase: 'ready', f: [mk(0), mk(1)], balls: [], emit: [], done: false, win: -1, over: 0, stat: { maxCombo: [0, 0], low: [100, 100], by: '', waves: [0, 0], turns: 0, lead: 0 } };
  const set = (f, st, mv = null) => { f.st = st; f.t = 0; f.mv = mv; f.hit = false; };
  const land = (a, d, m, mul = 1) => { const block = d.st === 'guard' || (d.st === 'idle' || d.st === 'walk') && rnd() < sides[d.i].skill * 0.3 * (1 - sides[d.i].nerve * 0.3);
    if (block) { d.hp = Math.max(1, d.hp - m.dmg * 0.14); set(d, 'guard'); d.guard = 0.3; d.vx = a.face * m.push * 0.8; d.gauge = Math.min(100, d.gauge + 7); w.emit.push({ k: 'block', x: d.x - a.face * 22, y: -78 }); return; }
    a.combo++; if (a.combo > w.stat.maxCombo[a.i]) w.stat.maxCombo[a.i] = a.combo; const dm = m.dmg * mul * Math.max(0.45, 1 - (a.combo - 1) * 0.12) * R(1.15, 1.45); d.hp -= dm; a.gauge = Math.min(100, a.gauge + dm * 2.1); d.gauge = Math.min(100, d.gauge + dm * 1.5); d.combo = 0; d.vx = a.face * m.push; if (m.up) { d.vy = m.up; }
    w.stat.low[d.i] = Math.max(0, Math.min(w.stat.low[d.i], d.hp)); set(d, m.up || d.y > 0 ? 'air' : 'hurt'); d.stun = m.stun; w.emit.push({ k: 'hit', x: d.x - a.face * 14, y: -d.y - (m === MOVES.kick ? 62 : 86), dmg: dm, big: dm > 9, a, d, n: a.combo });
    if (d.hp <= 0) { d.hp = 0; d.vy = 380; d.vx = a.face * 240; set(d, 'air'); w.phase = 'ko'; w.rt = 0; a.won++; w.stat.by = m === MOVES.wave ? 'wave' : a.combo >= 3 ? 'combo' : 'hit'; w.emit.push({ k: 'ko', a, d, x: d.x }); } };
  w.step = () => {
    w.t += DT; w.rt += DT; w.emit.length = 0; const [A, B] = w.f;
    if (w.phase === 'ready') { if (w.rt - DT <= 0) w.emit.push({ k: 'round', n: w.round }); if (w.rt > 1.5) { w.phase = 'fight'; w.rt = 0; w.emit.push({ k: 'go' }); } }
    for (const f of (Math.round(w.t * 60) % 2 ? w.f : [B, A])) { const o = w.f[1 - f.i], me = sides[f.i]; f.t += DT; const d = Math.abs(o.x - f.x), free = f.st === 'idle' || f.st === 'walk';
      if (free && f.y <= 0) f.face = o.x > f.x ? 1 : -1;
      if (f.y > 0 || f.vy > 0) { f.vy -= 1150 * DT; f.y += f.vy * DT; if (f.y <= 0) { f.y = 0; f.vy = 0; if (f.st === 'air') set(f, 'down'); else if (f.st === 'jump') set(f, 'idle'); } }
      if (f.st === 'hurt' && f.t > f.stun) set(f, 'idle'); if (f.st === 'down' && f.hp > 0 && f.t > 0.6) { set(f, 'idle'); f.safe = 0.5; } if (f.st === 'guard' && f.t > f.guard) set(f, 'idle'); f.safe = Math.max(0, (f.safe || 0) - DT);
      if (f.mv) { const m = MOVES[f.mv]; if (f.mv === 'wave') { if (!f.hit && f.t > m.st) { f.hit = true; w.balls.push({ x: f.x + f.face * 46, y: 74, v: f.face * 430, i: f.i, life: 2 }); w.emit.push({ k: 'wave', x: f.x, f }); } } else { if (f.t < m.st) f.vx = f.face * 60; if (!f.hit && f.t > m.st && f.t < m.st + m.act && d < m.rng && Math.abs(o.y - f.y) < 80 && !o.safe && o.st !== 'down' && w.phase === 'fight') { f.hit = true; land(f, o, m); } }
        if (f.mv && f.t > m.st + m.act + m.rec * (f.hit && f.mv !== 'wave' ? 0.3 : 1)) { const chain = f.hit && f.mv !== 'wave' && (o.st === 'hurt' || o.st === 'air') && d < 110 && rnd() < 0.3 + me.skill * 0.5; if (!chain) f.combo = 0; set(f, 'idle'); f.think = chain ? 0 : R(0.05, 0.25); } }
      if (w.phase === 'fight' && free && f.y <= 0 && (f.think -= DT) <= 0) { f.think = R(0.1, 0.34) * (1.25 - me.skill * 0.5); const r = rnd(), atk = 0.58 + me.nerve * 0.14;
        if (o.mv && d < 110 && o.t < 0.2 && rnd() < me.skill * 0.55) { set(f, 'guard'); f.guard = R(0.25, 0.45); } else if (w.balls.some((b) => b.i !== f.i && Math.abs(b.x - f.x) < 190) && rnd() < 0.3 + me.skill * 0.5) { if (rnd() < 0.6) { set(f, 'jump'); f.vy = 520; f.vx = f.face * 190; } else { set(f, 'guard'); f.guard = 0.5; } }
        else if (f.gauge >= 100 && d > 120 && rnd() < 0.5) { f.gauge = 0; set(f, 'act', 'wave'); w.stat.waves[f.i]++; w.emit.push({ k: 'charge', f }); } else if (d < 88 && r < atk) { const q = rnd(); set(f, 'act', f.combo >= 2 && q < 0.5 ? 'upper' : q < 0.5 ? 'jab' : q < 0.82 ? 'kick' : 'upper'); } else if (d < 60 && r > 0.9) { set(f, 'walk'); f.go = -1; } else if (r > 0.93 && d < 260) { set(f, 'jump'); f.vy = 470; f.vx = f.face * 210; } else if (d > 76) { set(f, 'walk'); f.go = d < 150 && rnd() > 0.6 + me.nerve * 0.2 ? -0.6 : 1; } else set(f, 'idle'); }
      if (f.st === 'walk') { f.vx = f.face * f.go * 175; if (d < 62 && f.go > 0) set(f, 'idle'); } else if (f.y <= 0 && f.st !== 'jump') f.vx *= f.st === 'down' ? 0.92 : 0.86; f.x = clamp(f.x + f.vx * DT, 60, W - 60); }
    const gap = B.x - A.x; if (Math.abs(gap) < 44 && A.y < 50 && B.y < 50 && A.st !== 'down' && B.st !== 'down') { const p = (44 - Math.abs(gap)) / 2 * (gap < 0 ? -1 : 1); A.x = clamp(A.x - p, 60, W - 60); B.x = clamp(B.x + p, 60, W - 60); }
    for (const b of w.balls) { b.x += b.v * DT; b.life -= DT; const o = w.f[1 - b.i]; if (b.life > 0 && w.phase === 'fight' && Math.abs(o.x - b.x) < 32 && o.y < 78 && o.st !== 'down' && !o.safe) { b.life = 0; w.emit.push({ k: 'burst', x: b.x, y: -b.y }); const a = w.f[b.i]; land({ i: a.i, face: Math.sign(b.v), combo: a.combo, get gauge() { return a.gauge; }, set gauge(v) { a.gauge = v; }, get won() { return a.won; }, set won(v) { a.won = v; } }, o, MOVES.wave); } if (b.x < 0 || b.x > W) b.life = 0; } w.balls = w.balls.filter((b) => b.life > 0);
    const L = A.hp > B.hp + 6 ? 1 : B.hp > A.hp + 6 ? -1 : 0; if (L && L !== w.stat.lead) { if (w.stat.lead) w.stat.turns++; w.stat.lead = L; } w.score = [A.won * 200 + A.hp, B.won * 200 + B.hp];
    if (w.phase === 'fight' && w.rt > 30) { const a = A.hp >= B.hp ? A : B; a.won++; w.stat.by = 'time'; w.phase = 'ko'; w.rt = 0; w.emit.push({ k: 'time', a }); }
    if (w.phase === 'ko') { const a = A.won >= 2 ? A : B.won >= 2 ? B : null; if (a && w.win < 0) w.win = a.i; if (w.rt > 1.1) for (const f of w.f) if (f.hp > 0 && f.y <= 0 && f.st !== 'pose') set(f, 'pose'); if (w.rt > (a ? 3.2 : 2.4)) { if (a) w.done = true; else { w.round++; w.phase = 'ready'; w.rt = 0; w.balls = []; for (const f of w.f) { const k = mk(f.i); k.won = f.won; k.gauge = f.gauge; Object.assign(f, k, { combo: 0, safe: 0 }); } } } }
  };
  w.line = () => { const a = w.f[w.win], b = w.f[1 - w.win], A = sides[w.win].name, B = sides[1 - w.win].name; const how = { wave: '장풍으로 끝냈다', combo: '연속기로 끝냈다', hit: '빈틈을 놓치지 않고 끝냈다', time: '시간이 다 되어 체력 차이로 이겼다' }[w.stat.by];
    return `격투 게임: ${iga(A)} ${eul(B)} ${a.won}대 ${b.won}으로 이겼다. 마지막 판은 ${how}(남은 체력 ${Math.max(1, Math.round(a.hp))}%).${Math.max(...w.stat.maxCombo) >= 3 ? ` 가장 긴 연속기는 ${w.stat.maxCombo[0] >= w.stat.maxCombo[1] ? sides[0].name : sides[1].name}의 ${Math.max(...w.stat.maxCombo)}연타.` : ''}`; };
  return w;
}

const SIMS = { fleet: fleetSim, race: raceSim, fight: fightSim };
/** 화면 없이 끝까지 — { win, secs, line } */
function playOut(game, seed, sides) { const w = SIMS[game](seed, sides); let n = 0; while (!w.done && n++ < 60 * 240) w.step(); return { win: w.win, secs: n / 60, line: w.line(), stat: w.stat, done: w.done }; }

const api = { W, H, DT, LAPS, FITS, KIND, MOVES, SIMS, playOut, makeRng, clamp, lerp, ease, iga, eul, eun };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WatchPlay = api;
})(typeof window !== 'undefined' ? window : globalThis);
