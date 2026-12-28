// 💌 손편지 (v1.73.0) — 모델이 글 속에 쓴 편지를 봉투와 편지지로 보여 주고, 다시 읽게 모아 둔다. 언제 쓰게 할지는 결과 종이(papers.js)의 look: 'letter'. 설계: docs/plans/2026-12-27-손편지.md
//
//   · 모델에게 시키는 꼴은 하나 — <letter from="이름">편지 글</letter>. 원문은 채팅에 그대로 남는다(모델이 무슨 편지를 썼는지 나중에도 안다). 바뀌는 것은 화면뿐.
//   · VN 전체화면에서 눌러 읽으면 한 통이 한 쪽 — 무대 위에 봉투가 열린다. 스크롤로 읽으면 글 속의 봉투가 거기까지 내렸을 때 제자리에서 열린다(v1.74.2). 전체화면이 아니면 글 속에 편지지가 놓인다.
//   · 여닫는 표식을 조금 틀리게 써도 읽는다(편지 · 작은따옴표 · 안 닫음). 못 읽은 것은 글 그대로 둔다.

const esc = (s) => String(s ?? '').replace(/[&<>"'{}]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/&#60;/g, '&lt;').replace(/&#62;/g, '&gt;').replace(/&#38;/g, '&amp;');
const filled = (x) => typeof x === 'string' && x.trim() !== '';
const CAPS = { TEXT: 800, KEEP: 24, WHO: 24 }, TINTS = 6;
const HEAD = '<\\s*(?:letter|편지)(?=[\\s>])';   // 한글 뒤에는 \b가 안 듣는다

/** 여는 표식의 속성에서 쓴 사람 — from="…" · from='…' · from=… · 보낸이="…" */
const whoOf = (attrs) => { const m = /(?:from|보낸\s?이|보낸\s?사람|이름)\s*=\s*(?:"([^"]*)"|'([^']*)'|“([^”]*)”|([^\s"'>]+))/i.exec(attrs || ''); return (m ? m[1] ?? m[2] ?? m[3] ?? m[4] : '').trim().slice(0, CAPS.WHO); };
/** 편지 글 — 그림 태그 · 강조 표시를 걷고 빈 줄을 정리한다 */
const tidy = (s) => String(s).replace(/<[^<>]*>/g, '').replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1').replace(/^[ \t>]+/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** 글 속의 편지들 → [{ at, end, who, text, open }]. open = 아직 안 닫힌(쓰는 중인) 것 — 다음 편지나 글 끝까지로 본다 */
function find(src) {
  const text = String(src ?? ''), out = [];
  if (!new RegExp(HEAD, 'i').test(text)) return out;
  const OPEN = new RegExp(`${HEAD}([^<>]*)>`, 'gi');
  for (let m; (m = OPEN.exec(text));) {
    const from = m.index + m[0].length, rest = text.slice(from), close = new RegExp(`<\\s*/\\s*(?:letter|편지)\\s*>`, 'i').exec(rest), next = new RegExp(`${HEAD}[^<>]*>`, 'i').exec(rest);
    const shut = close && (!next || close.index < next.index), mark = rest.search(/\s*⟦simcore:/), len = shut ? close.index : next ? next.index : mark >= 0 ? mark : rest.length;   // 안 닫았으면 상태창 표식 앞까지
    const body = tidy(rest.slice(0, len));
    if (body || !shut) out.push({ at: m.index, end: from + len + (shut ? close[0].length : 0), who: whoOf(m[1]), text: body.slice(0, CAPS.TEXT), open: !shut });
    OPEN.lastIndex = from + len + (shut ? close[0].length : 0);
  }
  return out;
}

const tintOf = (who) => { let h = 7; for (const ch of String(who)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % TINTS; };
const nameOf = (names, who) => (names && typeof names === 'object' ? names[who] || names[Object.keys(names).find((k) => k.toLowerCase() === who.toLowerCase())] : null) || who;
/** 편지지 한 장. 한 줄짜리 HTML — 빈 줄이 있으면 마크다운이 가른다 */
const sheet = (who, text, cls = '') => `<div class="ltr ltr-c${tintOf(who)}${cls}"><div class="ltr-p"><div class="ltr-b">${esc(text).split(/\n{2,}/).map((p) => `<div class="ltr-l">${p.replace(/\n/g, '<br>')}</div>`).join('')}</div>${who ? `<div class="ltr-s">${esc(who)}</div>` : ''}</div></div>`;

/** 글 속의 편지를 편지지로 — 앞뒤를 빈 줄로 띄워 한 덩이가 되게 */
function dress(src, names = null) {
  const text = String(src ?? ''), list = find(text);
  if (!list.length) return text;
  let out = '', at = 0;
  for (const l of list) { out += `${text.slice(at, l.at).trimEnd()}\n\n${sheet(nameOf(names, l.who), l.text)}\n\n`; at = l.end; }
  return (out + text.slice(at).replace(/^\s+/, '')).trim();
}
const SHEET_RE = /^<div class="ltr ltr-c(\d)">/;
/** 그 덩이가 편지면 무대에 띄울 봉투와 편지지. k = 쪽 번호 */
// 크기 (v1.74.1) — 편지지는 글만큼 길어지고, 화면에 다 안 들어갈 때만 글씨가 작아진다. 넘친 높이를 잴 길이 없어(SafeElement에 scrollHeight가 없다) 글자 폭을 어림해 푼다.
const wide = (c) => (c >= '\u1100' ? 1 : c === ' ' ? 0.4 : /[A-Z@%&]/.test(c) ? 0.8 : 0.56);   // 글씨 크기에 대한 폭. 글씨체는 받는 PC에 있는 것이라 넓은 쪽(바탕)으로 — 좁은 손글씨면 자리가 남을 뿐이다
/** 편지지 덩이 → { n 글자 수, paras 문단들, rows 줄마다 { w 폭, word 낱말 하나의 폭 } } */
const measure = (block) => {
  const plain = (h) => h.replace(/<[^<>]*>/g, '').replace(/&[#\w]+;/g, 'x'), paras = block.split('<div class="ltr-l">').slice(1).map((p) => p.split('</div>')[0]);
  const rows = paras.flatMap((p) => p.split('<br>')).map((l) => { const t = plain(l), w = [...t].reduce((a, c) => a + wide(c), 0); return { w, word: w / (t.split(' ').length || 1) }; });
  return { n: plain(block).length, paras, rows };
};
const RAYS = [0.25, 0.5, 1, 2, 4];   // 편지지 안쪽의 가로 ÷ 세로
/** 딱 들어가는 글씨 크기를 안쪽 가로(--pw)와 세로(--ph)의 식으로. line 줄 높이 · gap 문단 사이(em).
 *  크기는 가로세로를 같이 n배 하면 n배가 되고 위로 볼록하다 → 몇 군데에서 푼 값을 직선으로 이으면(min) 넘치지 않는 근사가 된다 */
const fit = ({ paras, rows }, line, gap) => {
  const tall = (cols) => rows.reduce((a, { w, word }) => { const x = w / (cols - (word > cols ? 1 : Math.min(word / 2, cols / 4))); return a + Math.max(1, x + 0.7 * Math.min(1, x)); }, 0) * line + (paras.length - 1) * gap + 0.7 + 1.12 * line;   // 낱말을 안 쪼개니 줄끝이 반 낱말쯤 비고(한 줄보다 긴 낱말은 쪼개져 꽉 찬다), 문단 끝 줄은 덜 찬다(0.7 — 길이가 같은 문단이 여럿이면 다 같이 한 줄 넘는다). 끝은 쓴 사람 줄
  const size = (r) => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const f = (lo + hi) / 2; if (f * tall(r / f) > 1) hi = f; else lo = f; } return lo; }, at = RAYS.map(size);
  return `min(${RAYS.slice(1).map((r, i) => { const a = (at[i + 1] - at[i]) / (r - RAYS[i]); return `calc(var(--pw)*${a.toFixed(5)} + var(--ph)*${(at[i] - a * RAYS[i]).toFixed(5)})`; }).join(',')})`;
};
/** 무대의 편지 한 통에 붙는 것 — 넓이(ltr-m · ltr-x)는 글자 수로, 줄 간격(ltr-t · 줄이 아주 많으면 ltr-d)은 줄 수까지 보고. --fw 넓은 화면의 글씨 · --fn 좁은 화면의 글씨 */
const sizeOf = (block) => {
  const m = measure(block), lines = m.rows.length + m.paras.length - 1, tight = m.n + 20 * lines > 420, dense = tight && lines > 15;   // lines = 빈 줄까지 센 줄
  return { cls: `${m.n > 420 ? ' ltr-x' : m.n > 230 ? ' ltr-m' : ''}${tight ? ' ltr-t' : ''}${dense ? ' ltr-d' : ''}`, css: `--fw:${dense ? fit(m, 1.5, 0.7) : tight ? fit(m, 1.7, 1.7) : fit(m, 1.9, 1.9)};--fn:${tight ? fit(m, 1.5, 0.7) : fit(m, 1.9, 1.9)}` };
};
const overlay = (block, k) => { if (!SHEET_RE.test(block)) return ''; const { cls, css } = sizeOf(block); return `<div class="ltr-o ltr-o-${k}${cls}" style="${css}"><div class="ltr-env ltr-c${SHEET_RE.exec(block)[1]}"><i class="ltr-back"></i><i class="ltr-front"></i><i class="ltr-flap"></i><i class="ltr-seal"></i></div>${block}</div>`; };

/** 글 속의 편지지에 봉투를 덮는다 (v1.74.2) — 스크롤로 읽는 전체화면에서만 보인다 */
const sealed = (block) => (SHEET_RE.test(block) ? block.replace(/<\/div>\s*$/, '<div class="ltr-sl ltr-env"><i class="ltr-back"></i><i class="ltr-front"></i><i class="ltr-flap"></i><i class="ltr-seal"></i></div></div>') : block);

// ── CSS ─────────────────────────────────────────────────────
const PAPER = [['#fff4f6', '#e58aa5'], ['#f2f8ff', '#7aa6dc'], ['#f3fbf4', '#76b78c'], ['#fffaf0', '#d8a45a'], ['#f8f4ff', '#a48bd8'], ['#fff6ef', '#e2936a']];
const HAND = '"Nanum Pen Script","나눔손글씨 펜","Gaegu","개구","휴먼편지체","HMFMPYUN","Gowun Batang","고운바탕","Batang","바탕",serif';
/** 편지지의 줄 — 왼쪽 빨간 줄의 자리(px)와 줄 높이(em) */
const ruled = (x, em) => `background-image:linear-gradient(90deg,transparent ${x}px,rgba(214,96,110,.35) ${x}px ${x + 1}px,transparent ${x + 1}px),repeating-linear-gradient(transparent 0 ${(em - 0.06).toFixed(2)}em,rgba(90,110,160,.2) ${(em - 0.06).toFixed(2)}em ${em}em)`;
const sheetRules = () => [
  '.ltr{display:block;margin:1em auto;max-width:560px;text-align:left;text-indent:0;color-scheme:only light}',
  `.ltr .ltr-p{position:relative;box-sizing:border-box;padding:26px 30px 24px 42px;border-radius:3px;background-color:#fffaf0;${ruled(29, 1.9)};background-position:0 0,0 26px;box-shadow:0 1px 0 #fff inset,0 10px 26px rgba(0,0,0,.35);color:#2b3050;font:400 max(16px,1.08em)/1.9 ${HAND};word-break:keep-all;overflow-wrap:anywhere}`,
  '.ltr .ltr-l{margin:0;padding:0;color:inherit}', '.ltr .ltr-l+.ltr-l{margin-top:1.9em}', '.ltr .ltr-s{margin-top:.6em;text-align:right;font-size:1.12em;color:#2b3050}', '.ltr .ltr-s::before{content:"— "}',
  ...PAPER.map(([bg, line], i) => `.ltr-c${i}{--lp:${bg};--ll:${line}}`), '.ltr .ltr-p{background-color:var(--lp,#fffaf0)}',
];
/** 무대 위 — 봉투가 내려오고(0.35초) 덮개가 열리고(0.35초) 편지지가 올라온다. 다 되면(sim-vn-done) 멈춘 그림 */
const overRules = () => {
  const F = '.sim-vn-frame.sim-vn-full.sim-vn-paged';
  return [
    '.ltr-fxs{position:absolute;inset:0;z-index:5;overflow:hidden;container-type:size;pointer-events:none}', '.ltr-fxs .ltr-o{display:none}',
    '.ltr-fxs .ltr-o{position:absolute;inset:0;background:radial-gradient(75% 80% at 50% 46%,rgba(8,10,26,.5),rgba(4,6,18,.82));animation:ltr-in .3s both}',
    '.ltr-fxs .ltr{position:absolute;left:50%;top:46%;margin:0;box-sizing:border-box;width:var(--w);max-width:none;translate:-50% -50%;animation:ltr-rise .7s cubic-bezier(.25,1.1,.4,1) .85s both}',
    '.ltr-fxs .ltr-o{--w:min(600px,90cqw);--pw:calc(var(--w) - 72px);--ph:calc(88cqh - 50px)}', '.ltr-fxs .ltr-m{--w:min(680px,92cqw)}', '.ltr-fxs .ltr-x{--w:min(780px,94cqw)}',   // 편지지의 안쪽 = 넓이와 높이에서 여백(padding)을 뺀 것. 여백을 고치면 같이
    '.ltr-fxs .ltr .ltr-p{font-size:min(clamp(16px,2.5cqh,23px),var(--fw))}',
    `.ltr-fxs .ltr-t .ltr .ltr-p{line-height:1.7;${ruled(29, 1.7)}}`, '.ltr-fxs .ltr-t .ltr-l+.ltr-l{margin-top:1.7em}', '.ltr-fxs .ltr-t .ltr{top:48%}',   // 어림이 빗나가 조금 길어도(96%까지) 위아래가 화면 안에
    '.ltr-fxs .ltr-d .ltr .ltr-p{line-height:1.5;background-image:none}', '.ltr-fxs .ltr-d .ltr-l+.ltr-l{margin-top:.7em}',
    '.ltr-fxs .ltr-env{position:absolute;left:50%;top:50%;width:min(420px,72cqw);aspect-ratio:1.6;translate:-50% -50%;animation:ltr-drop .4s cubic-bezier(.3,1.4,.5,1) both,ltr-away .5s ease-in 1.15s forwards}', '.ltr-fxs .ltr-env i{position:absolute;inset:0;display:block}',
    '.ltr-env .ltr-back{border-radius:6px;background:#efe3cf;box-shadow:0 18px 44px rgba(0,0,0,.5)}', '.ltr-env .ltr-front{border-radius:6px;background:linear-gradient(160deg,var(--lp),#fff);clip-path:polygon(0 0,50% 56%,100% 0,100% 100%,0 100%);box-shadow:inset 0 0 0 2px var(--ll)}',
    '.ltr-env .ltr-flap{background:linear-gradient(180deg,var(--ll),var(--lp));clip-path:polygon(0 0,100% 0,50% 62%);transform-origin:50% 0;animation:ltr-flap .4s ease-in .5s both}', '.ltr-fxs .ltr-env .ltr-seal{inset:auto;left:50%;top:50%;width:38px;height:38px;margin:-19px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ff9aa8,#c5173f 70%);box-shadow:0 2px 6px rgba(0,0,0,.4);animation:ltr-pop .25s ease-in .4s forwards}',
    '@keyframes ltr-in{from{opacity:0}}', '@keyframes ltr-drop{from{opacity:0;transform:translateY(-40cqh) rotate(-8deg)}}', '@keyframes ltr-flap{to{transform:rotateX(180deg);opacity:0}}', '@keyframes ltr-pop{to{opacity:0;transform:scale(1.7)}}', '@keyframes ltr-away{to{opacity:0;transform:translateY(16cqh) scale(.94)}}', '@keyframes ltr-rise{from{opacity:0;transform:translateY(22cqh) scale(.9)}}',
    `${F}:has(.sim-vn-lp.sim-vn-at) .sim-vn-box{opacity:0}`, `${F} .sim-vn-lp .ltr{display:none}`,   // 감춘 글이 대사창보다 길면 눌러도 안 넘어가고 스크롤부터 한다
    '@media (prefers-reduced-motion:reduce){.ltr-fxs .ltr,.ltr-fxs .ltr-o{animation:none}.ltr-fxs .ltr-env{display:none}}',
    `@media (max-width:640px){.ltr .ltr-p{padding:20px 18px 18px 30px;${ruled(19, 1.9)};background-position:0 0,0 20px}}`,
    `@media (max-width:640px),(max-height:520px){.ltr-fxs .ltr-o{--pw:calc(var(--w) - 48px);--ph:calc(88cqh - 38px)}.ltr-fxs .ltr .ltr-p{padding:20px 18px 18px 30px;${ruled(19, 1.9)};background-position:0 0,0 20px;font-size:min(clamp(16px,2.5cqh,23px),var(--fn))}.ltr-fxs .ltr-t .ltr .ltr-p{line-height:1.5;background-image:none}.ltr-fxs .ltr-t .ltr-l+.ltr-l{margin-top:.7em}}`,
  ];
};
/**
 * 스크롤로 읽을 때 (v1.74.2) — 편지의 윗부분이 대사창에 들어올 때까지 봉투(--shut:1)이다가, 들어오면 열린다. 스크롤은 때만 정하고 여는 것은 시간으로 돈다.
 * 편지지의 자리는 처음부터 비워 둬서 열려도 글이 안 밀린다. 바탕값이 "열림"이라 이 CSS를 모르는 브라우저 · 내릴 것이 없는 글 · 다시 그린 글에서는 편지지가 그대로 보인다.
 * 닫힐 때만 1초 뒤에 — 위아래로 조금 굴릴 때 깜빡이지 않게. transition-delay를 calc(var(--shut)…)로 적으면 크롬(159)이 닫는 전환을 통째로 건너뛴다 → 컨테이너 물음으로
 */
const scrollRules = () => {
  const B = '.sim-vn-frame.sim-vn-full:not(.sim-vn-paged) .sim-vn-box', E = `${B} .ltr-sl`, S = 'var(--shut)', go = (props, sec, wait) => `transition:${props.map((p) => `${p} ${sec}s ease ${wait}s`).join(',')}`;
  return ['.ltr-sl{display:none}', '@keyframes ltr-shut{from,to{--shut:1}}', '@media (prefers-reduced-motion:no-preference){@supports (animation-timeline:--x){' + [
    `${B} .ltr{--shut:0;position:relative;view-timeline:--ltrv block;animation:ltr-shut linear backwards;animation-timeline:--ltrv;animation-range:entry 0% entry min(220px,60%)}`,
    `${B} .ltr-p{opacity:calc(1 - ${S});transform:translateY(calc(${S}*46px)) scale(calc(1 - ${S}*.05));${go(['opacity', 'transform'], 0.45, 0.6)}}`,
    `${E}{display:block;position:absolute;left:0;right:0;top:12px;margin:0 auto;height:min(176px,calc(100% - 16px));aspect-ratio:1.6;max-width:86%;opacity:${S};transform:translateY(calc((1 - ${S})*40px)) scale(calc(1 - (1 - ${S})*.06));pointer-events:none;${go(['opacity', 'transform'], 0.4, 0.6)}}`,
    `${E} i{position:absolute;inset:0;display:block}`,
    `${E} .ltr-flap{animation:none;opacity:${S};transform:rotateX(calc((1 - ${S})*180deg));${go(['opacity', 'transform'], 0.4, 0.2)}}`,
    `${E} .ltr-seal{inset:auto;left:50%;top:50%;width:30px;height:30px;margin:-15px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ff9aa8,#c5173f 70%);box-shadow:0 2px 6px rgba(0,0,0,.4);opacity:${S};transform:scale(calc(1 + (1 - ${S})*.7));${go(['opacity', 'transform'], 0.25, 0.1)}}`,
    `@container style(--shut:1){${B} .ltr-p,${E},${E} .ltr-flap,${E} .ltr-seal{transition-delay:1s}}`,
  ].join('') + '}}'];
};
/** 쪽마다 켜는 규칙 — 그 쪽을 보고 있을 때만 그 편지 */
const pageRules = (ks) => ks.flatMap((k) => { const F = `.sim-vn-frame.sim-vn-full.sim-vn-paged:has(.sim-vn-pg-${k}.sim-vn-at)`; return [`${F} .ltr-fxs .ltr-o-${k}{display:block}`, `.sim-vn-frame:has(.sim-vn-pg-${k}.sim-vn-done) .ltr-o-${k},.sim-vn-frame:has(.sim-vn-pg-${k}.sim-vn-done) .ltr-o-${k} .ltr{animation:none}`, `.sim-vn-frame:has(.sim-vn-pg-${k}.sim-vn-done) .ltr-o-${k} .ltr-env{display:none}`]; });

// ── 받은 편지함 — 태블릿 앱 (party.tabs의 panel: 'letters') ──
const PANEL_CSS = [
  ...sheetRules().map((r) => r.replace(/(^|,)\.ltr/g, '$1#sc-game .ltr')),
  '#sc-game .ltr-box{display:flex;flex-direction:column;gap:9px;max-width:760px}', '#sc-game .ltr-none{padding:26px 10px;text-align:center;color:var(--sct-dim,#9fb0d4)}',
  '#sc-game .ltr-box details{border:1px solid var(--sct-line,#2d4a86);border-radius:11px;background:var(--sct-board,#060d20)}', '#sc-game .ltr-box summary{display:flex;align-items:center;gap:11px;padding:13px 16px;list-style:none;cursor:pointer;color:var(--sct-ink,#dfe8ff)}', '#sc-game .ltr-box summary::-webkit-details-marker{display:none}',
  '#sc-game .ltr-box summary b{font-size:16px;color:var(--sct-accent,#a9ccff)}', '#sc-game .ltr-box summary small{margin-left:auto;color:var(--sct-dim,#9fb0d4)}', '#sc-game .ltr-box details[open]>summary i{filter:grayscale(1);opacity:.6}', '#sc-game .ltr-box summary i{font-style:normal;font-size:20px}', '#sc-game .ltr-box details .ltr{margin:2px 16px 18px;max-width:none}',
].join('\n');
/** 편지함. box = [{ w 쓴 사람, t 글, d 날짜, y 까닭 }] — 새 것부터 */
const boxHtml = (box) => (box?.length ? `<div class="ltr-box">${[...box].reverse().map((l) => `<details><summary><i>💌</i><b>${esc(l.w || '누군가')}</b>${l.y ? `<span>${esc(l.y)}</span>` : ''}<small>${esc(l.d || '')}</small></summary>${sheet(l.w, l.t)}</details>`).join('')}</div>` : '<div class="ltr-none">아직 받은 편지가 없어요</div>');

/** 모델에게 가는 한 줄. from = 쓸 사람들, ask = 무엇을 쓸지 */
const askLine = (from, ask) => `[손편지] 이번 글에 손편지를 넣는다${filled(from) ? ` — 쓰는 사람: ${from.trim()}` : ''}. 한 사람에 한 통씩, 건네는 장면 바로 뒤에 줄을 띄우고 이 꼴 그대로 쓴다:\n<letter from="쓴 사람 이름">편지 글</letter>\n편지 안에는 그 사람이 손으로 쓴 글만 넣는다 — 그림 태그 · 서술 · 따옴표 없이. 읽고 난 뒤의 반응은 편지 밖에 쓴다.${filled(ask) ? ` ${ask.trim()}` : ''}`;

module.exports = { CAPS, find, dress, sheet, overlay, sheetRules, overRules, scrollRules, sealed, pageRules, boxHtml, askLine, PANEL_CSS, SHEET_RE, nameOf };
