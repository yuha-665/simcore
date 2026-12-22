// 💡 전광판 글자 (v1.34.0) — 우리 iframe 화면(태블릿 · 지도)의 글자를 도트로 켠다. 메시지 안 상태창에는 못 쓴다(리수가 캔버스를 지운다).
//
// 제작자는 글자에 클래스만 붙인다: <b class="sct-led">꿀 +4</b>
//   · sct-led-s 작게 · sct-led-l 크게 · sct-led-run 옆으로 흐르기 · sct-led-w 넓은 화면에서만(폰에선 보통 글자). 색은 그 글자의 CSS color 그대로, 이모지는 제 색으로.
// 도트 글꼴로 12px 칸에 찍어 읽고, 켜진 점마다 동그라미를 하나씩 그린다. 글꼴이나 캔버스를 못 쓰면 보통 글자로 남는다.

const LED_ROWS = 14;                               // 한 줄의 점 수 (글꼴 12 + 위아래 틈)
const LED_PITCH = { s: 2.2, m: 3, l: 4 };          // 점 사이(px)
const LED_KEEP = 200;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const FACE = 'SimCoreLed';

const LED_CSS = `
#sc-game .sct-led{display:inline-block;max-width:100%;vertical-align:middle;line-height:1.25}
#sc-game .sct-led canvas{display:block;max-width:100%;height:auto}
#sc-game .sct-led-run{display:block;overflow:hidden;white-space:nowrap}
#sc-game .sct-led-run canvas{display:inline-block;max-width:none;margin-right:90px;vertical-align:top}
#sc-game .sct-led-belt{display:inline-block;animation:sct-led-run var(--sct-led-sec,24s) linear infinite}
@keyframes sct-led-run{to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){#sc-game .sct-led-belt{animation:none}}
`.trim();

/** 글을 글자 단위로 — 이모지(깃발 · 붙은 이모지)는 한 덩이로 */
function ledCells(text) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('ko').segment(s)].map((x) => x.segment) : [...s];
  return parts.map((ch) => ({ ch, emoji: EMOJI_RE.test(ch) }));
}
/** 글자 하나가 차지하는 점 수. 라틴 글자 · 숫자는 붙어 보여서 한 칸 띄운다 */
const cellWidth = (c, measured) => (c.emoji ? LED_ROWS : Math.ceil(measured) + (/[0-9A-Za-z]/.test(c.ch) ? 1 : 0));
/** 클래스 → 점 사이. 좁은 화면이면 줄인다 */
function ledPitch(cls, narrow) {
  const p = /(?:^|\s)sct-led-l(?:\s|$)/.test(cls) ? LED_PITCH.l : /(?:^|\s)sct-led-s(?:\s|$)/.test(cls) ? LED_PITCH.s : LED_PITCH.m;
  return narrow ? Math.max(1.5, p * 0.65) : p;
}

let ready = null;
/** 글꼴 한 번만 싣기 → 됐나(boolean). 파일 주소가 아니라 바이트로 넣는다 — iframe의 CSP에 안 걸리게 */
function loadLedFont(win) {
  if (ready) return ready;
  // 이름을 붙여 부른다 — 테스트와 봇 생성기가 번들을 첫 즉시 실행 async 함수 앞에서 자른다
  const load = async () => {
    try {
      if (!win.FontFace || !win.document?.fonts) return false;
      const raw = win.atob(require('./led-font').FONT_B64), buf = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
      const face = new win.FontFace(FACE, buf.buffer);
      await face.load();
      win.document.fonts.add(face);
      return true;
    } catch (e) { console.log('[simcore] 전광판 글꼴을 못 실었다 — 보통 글자로 보인다:', e.message); return false; }
  };
  ready = load();
  return ready;
}

const kept = new Map();
/** 글 → 도트가 찍힌 캔버스. 같은 글 · 크기 · 색은 한 번만 그리고 베낀다 */
function ledCanvas(win, text, pitch, color) {
  const doc = win.document, dpr = Math.min(3, win.devicePixelRatio || 1), key = [text, pitch, color, dpr].join('|');
  let src = kept.get(key);
  if (!src) {
    const cells = ledCells(text), a = doc.createElement('canvas'), x = a.getContext('2d', { willReadFrequently: true });
    const base = `12px ${FACE},"Malgun Gothic",sans-serif`;
    let w = 0;
    x.font = base;
    for (const c of cells) { c.at = w; w += cellWidth(c, x.measureText(c.ch).width); }
    a.width = Math.max(1, w); a.height = LED_ROWS;
    x.fillStyle = color;
    for (const c of cells) { x.font = c.emoji ? '11px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif' : base; x.fillText(c.ch, c.at, 11); }
    const d = x.getImageData(0, 0, a.width, LED_ROWS).data;
    src = doc.createElement('canvas');
    src.width = Math.ceil(a.width * pitch * dpr); src.height = Math.ceil(LED_ROWS * pitch * dpr);
    const g = src.getContext('2d');
    g.scale(dpr, dpr);
    const dot = (i, j, r) => { g.beginPath(); g.arc((i + 0.5) * pitch, (j + 0.5) * pitch, r, 0, 7); g.fill(); };
    for (let j = 0; j < LED_ROWS; j++) for (let i = 0; i < a.width; i++) {
      const k = (j * a.width + i) * 4;
      if (d[k + 3] <= 110) { g.fillStyle = 'rgba(130,165,255,.09)'; dot(i, j, pitch * 0.3); continue; }
      const rgb = `${d[k]},${d[k + 1]},${d[k + 2]}`;
      g.fillStyle = `rgba(${rgb},.2)`; dot(i, j, pitch * 0.85);   // 번지는 빛 — 그림자(shadowBlur)는 점이 많으면 느리다
      g.fillStyle = `rgb(${rgb})`; dot(i, j, pitch * (pitch < 2.6 ? 0.52 : 0.44));   // 점이 작으면 꽉 채운다 — 틈이 있으면 흐려 보인다
    }
    src.style.width = `${a.width * pitch}px`;
    if (kept.size >= LED_KEEP) kept.delete(kept.keys().next().value);
    kept.set(key, src);
  }
  const out = doc.createElement('canvas');
  out.width = src.width; out.height = src.height; out.style.width = src.style.width;
  out.getContext('2d').drawImage(src, 0, 0);
  return out;
}

/** root 안의 .sct-led를 전부 켠다. 글꼴이 늦게 오면 온 다음에 — 그사이 화면이 바뀌었으면 그 자리는 건너뛴다 */
async function lightLeds(root, win) {
  const narrow = win.innerWidth <= 640;
  const els = [...root.querySelectorAll('.sct-led')].filter((el) => el.textContent.trim() && !(narrow && el.classList.contains('sct-led-w')));
  if (!els.length || !(await loadLedFont(win))) return 0;
  let n = 0;
  for (const el of els) {
    if (!el.isConnected || el.querySelector('canvas')) continue;
    try {
      const text = el.textContent.replace(/\s+/g, ' ').trim(), run = el.classList.contains('sct-led-run');
      const pitch = ledPitch(el.className, narrow), color = win.getComputedStyle(el).color;
      const one = ledCanvas(win, text, pitch, color);
      one.setAttribute('role', 'img'); one.setAttribute('aria-label', text);
      if (run) {
        const belt = win.document.createElement('span'), two = ledCanvas(win, text, pitch, color);
        belt.className = 'sct-led-belt';
        two.setAttribute('aria-hidden', 'true');
        belt.style.setProperty('--sct-led-sec', `${Math.max(12, Math.round((parseFloat(one.style.width) + 90) / 55))}s`);
        belt.append(one, two);
        el.replaceChildren(belt);
      } else el.replaceChildren(one);
      n++;
    } catch (e) { console.log('[simcore] 전광판 글자를 못 그렸다:', e.message); }
  }
  return n;
}

module.exports = { LED_CSS, LED_ROWS, LED_PITCH, ledCells, cellWidth, ledPitch, loadLedFont, ledCanvas, lightLeds };
