'use strict';
// 짤 녹화 — 크롬 화면을 프레임째 받아 webp(리포에 싣는다)와 mp4(더 선명한 것 — 안 싣는다)로. make-clips · make-start가 같이 쓴다
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const FF = process.env.FFMPEG || 'E:/comfyUi/ComfyUI/comfyui_hooking_server/.tools/ffmpeg-8.1.2-essentials_build/bin/ffmpeg.exe';
const CURSOR_CSS = `.dm-cur{position:fixed;z-index:2147483600;left:0;top:0;width:26px;height:26px;pointer-events:none;transition:transform .45s cubic-bezier(.3,.7,.3,1);filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
.dm-cur.dm-tap::after{content:"";position:absolute;left:-14px;top:-14px;width:34px;height:34px;border-radius:50%;border:3px solid #ffce6b;animation:dmtap .4s ease-out both}@keyframes dmtap{from{transform:scale(.3);opacity:1}to{transform:scale(1.3);opacity:0}}
.dm-cap{position:fixed;z-index:2147483500;left:24px;bottom:22px;padding:9px 18px;border-radius:10px;background:rgba(10,12,18,.82);color:#fff;font:700 21px/1.4 "Malgun Gothic",sans-serif;transition:opacity .3s}`;

/** fn(u)를 돌리며 찍는다. u.go()부터 담긴다. 끝나면 페이지를 닫는다 */
async function record(p, name, O, fn, { errs = [], webp = 760, q = 50, start = [900, 640] } = {}) {
  await p.evaluate(([x, y]) => { const c = document.createElement('div'); c.className = 'dm-cur'; c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 12h-7l4 7-3 1.6-4-7L4 20z" fill="#fff" stroke="#111" stroke-width="1.3"/></svg>'; c.style.transform = `translate(${x}px,${y}px)`; document.body.appendChild(c); }, start);
  fs.mkdirSync(path.join(O, 'mp4'), { recursive: true });
  const dir = path.join(O, `_${name}`), frames = []; fs.mkdirSync(dir, { recursive: true });
  const cdp = await p.context().newCDPSession(p); let on = false;
  cdp.on('Page.screencastFrame', (f) => { if (on) { const n = path.join(dir, `${String(frames.length).padStart(5, '0')}.jpg`); fs.writeFileSync(n, Buffer.from(f.data, 'base64')); frames.push([n, f.metadata.timestamp]); } cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  const u = {
    p, wait: (ms) => p.waitForTimeout(ms), go: () => { on = true; },
    cap: (t) => p.evaluate((x) => { let e = document.querySelector('.dm-cap'); if (!e) { e = document.createElement('div'); e.className = 'dm-cap'; document.body.appendChild(e); } e.style.opacity = x ? 1 : 0; if (x) e.textContent = x; }, t),
    at: (sel, k = -1) => p.evaluate(([q2, n]) => { const l = [...document.querySelectorAll(q2)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }), e = l.at(n); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [sel, k]),
    async tap(sel, how, k) { const c = Array.isArray(sel) ? sel : await u.at(sel, k); if (!c) throw new Error(`${name}: 안 보임 ${sel}`);
      await p.evaluate(([x, y]) => { document.querySelector('.dm-cur').style.transform = `translate(${x - 4}px,${y - 3}px)`; }, c); await p.waitForTimeout(500);
      await p.evaluate(() => { const e = document.querySelector('.dm-cur'); e.classList.remove('dm-tap'); void e.offsetWidth; e.classList.add('dm-tap'); }); await p.waitForTimeout(120);
      if (how === 'vn') await p.evaluate(async ([x, y]) => { if ((await T.click(x, y)) == null) await vnTurn(1); }, c);   // 단추가 아닌 곳을 누르면 다음 글
      else if (how) await how(c); else await p.mouse.click(c[0], c[1]); },
  };
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, everyNthFrame: 1 });
  try { await fn(u); } finally { await p.evaluate(() => { document.querySelector('.dm-cur').style.opacity = document.querySelector('.dm-cur').style.opacity === '0.99' ? 1 : 0.99; }); await p.waitForTimeout(120); on = false; await cdp.send('Page.stopScreencast').catch(() => {}); await p.close(); }
  const list = path.join(dir, 'list.txt'); fs.writeFileSync(list, frames.map(([f, t], i) => `file '${path.basename(f)}'\nduration ${Math.max(0.01, Math.min(3, (frames[i + 1]?.[1] ?? t + 0.6) - t)).toFixed(3)}`).join('\n') + `\nfile '${path.basename(frames.at(-1)[0])}'\n`);
  const run = (...a) => new Promise((ok, no) => { const c = spawn(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...a]); let e = ''; c.stderr.on('data', (d) => { e += d; }); c.on('error', no); c.on('close', (k) => (k ? no(new Error(`${name}: ${e.slice(0, 300)}`)) : ok())); });
  await Promise.all([run('-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '21', '-preset', 'medium', '-movflags', '+faststart', path.join(O, 'mp4', `${name}.mp4`)),
    run('-vf', `fps=12,scale=${webp}:-2:flags=lanczos`, '-c:v', 'libwebp_anim', '-loop', '0', '-q:v', String(q), '-compression_level', '4', path.join(O, `${name}.webp`))]);
  for (const [f] of frames) fs.unlinkSync(f); fs.unlinkSync(list); fs.rmdirSync(dir);   // 방금 만든 조각만
  const kb = (x) => `${(fs.statSync(path.join(O, x === 'mp4' ? 'mp4' : '', `${name}.${x}`)).size / 1048576).toFixed(1)}MB`;
  console.log(`${name}: ${(frames.at(-1)[1] - frames[0][1]).toFixed(1)}초 · 장면 ${frames.length} · mp4 ${kb('mp4')} · webp ${kb('webp')}${errs.length ? ' · 오류 ' + errs.slice(0, 2).join(' / ') : ''}`);
}
module.exports = { record, CURSOR_CSS, FF };
