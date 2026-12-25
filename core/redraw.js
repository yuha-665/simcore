// 🖐 편집기를 다시 그릴 때 (v1.59.0)
//
// 편집기는 칸을 고칠 때마다 통째로 다시 그린다. 그런데 다른 단추를 누르는 순간 고치던 칸의 change가 먼저 나서, 누르던 단추가 화면에서
// 사라졌다 — 첫 클릭 · Tab으로 옮긴 초점 · 열어 둔 접이가 칸을 고칠 때마다 같이 사라졌다.
//   ① 누르고 있는 동안 · 한글을 조합하는 동안 · 고르기 목록을 펼친 동안 · 아직 안 굳힌 글이 있는 동안은 그리기를 미룬다.
//   ② 손을 떼면 먼저 새로 그리고, 눌렀던 것을 새 화면에서 찾아 대신 누른다. 옛 화면의 단추는 고치기 전의 번호와 목록을 물고 있어서,
//      그대로 누르면 엉뚱한 줄이 지워지거나 방금 고친 값이 되돌아간다. 같은 것이라고 확신할 수 없으면 누르지 않는다.
//   ③ 초점과 커서 · 손으로 펼친 접이 · 칸 밑의 안내(data-unread)를 새 화면으로 옮긴다.
// 순수 화면 모듈 — 스키마를 모른다. 가짜 DOM(시험)에서는 아무것도 안 미루고 바로 그린다.

const HOT = 'button, summary, a[href], label, input, select, textarea, .sce-map-preview';   // 누를 수 있는 것
const FIELD = 'input, select, textarea';
const WRITE = 'textarea, input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]):not([type=range])';
const ROW_MAX = 150;    // 칸이 이보다 많이 든 묶음은 '한 줄'이 아니다
const STUCK = 5000;     // 뗐다는 소식이 끝내 안 오면 이만큼 뒤에 뗀 것으로 본다

/** 보이는 글 — 고르기 칸의 목록은 빼고 (늦게 채워서 볼 때마다 다르다) */
function words(el) {
  if (!el.querySelector('select')) return (el.textContent || '').replace(/\s+/g, ' ').trim();
  const w = document.createTreeWalker(el, 5, (n) => (n.nodeName === 'SELECT' ? 2 : n.nodeType === 3 ? 1 : 3)); let s = '';
  while (w.nextNode()) s += w.currentNode.data;
  return s.replace(/\s+/g, ' ').trim();
}
const valueOf = (el) => (el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : el.value);
/** 생김새 — 켜짐 · 접힘 같은 상태 표시는 뺀다 */
const kindOf = (el) => `${el.tagName}|${el.type || ''}|${el.placeholder || ''}|${[...el.classList].filter((c) => !/^(?:on|is-.*|sce-danger)$/.test(c)).join('.')}`;

/**
 * root = 편집기의 뿌리, draw(bare) = 비우고 다시 그리는 일(bare면 스크롤은 여기서 본다), keepScroll() = 지금 스크롤을 적어 두고 되돌리는 함수를 준다, carry = { take(el), put(el, x) } 칸 밑의 안내를 떼고 붙이는 법.
 * 돌려주는 것: render(그려 달라 — 미룰 수 있다) · now(당장 그린다) · stop(듣기를 그만둔다)
 */
function makeRedraw({ root, draw, keepScroll, carry }) {
  const doc = typeof document === 'undefined' ? null : document, win = typeof window === 'undefined' ? null : window;
  const real = !!(doc && typeof root.querySelectorAll === 'function' && root.isConnected !== undefined && typeof MouseEvent !== 'undefined');
  let pressed = false, press = 0, seen = 0, away = 0;   // 누르는 중 · 몇 번째 누름 · 마지막 손짓 · 편집기 칸(iframe) 밖으로 나간 때
  let composing = false, touched = null;     // 한글 조합 중 · 손으로 누른 고르기 칸
  let typed = null, edited = null;           // 아직 안 굳힌 글 칸 · 방금 굳힌 칸
  let late = false, timer = null, queued = [];   // queued = 그리기를 미룬 사이에 굳은 칸 — 옛 화면의 처리기에 맡기지 않고 새 칸에 넣는다

  const inside = (el) => !!el && el !== root && root.contains(el);
  const listOpen = () => { const el = doc.activeElement; if (!inside(el) || el.tagName !== 'SELECT') return false; try { return el.matches(':open'); } catch { return el === touched; } };   // :open을 모르는 옛 브라우저는 손으로 누른 칸을 펼친 것으로 본다
  const waiting = () => root.isConnected && (pressed || composing || (!!typed && inside(typed)) || listOpen());

  // ── 새 화면에서 같은 것 찾기 ──
  const pathOf = (el, top) => { const p = []; for (let n = el; n && n !== top; n = n.parentElement) p.unshift([...n.parentElement.children].indexOf(n)); return p; };
  const walk = (p, top) => p.reduce((n, i) => n?.children[i], top);
  const up = (el, n) => { let x = el; while (x && n-- > 0) x = x.parentElement; return x; };
  /** n칸 위 묶음이 말하는 것 — 칸 값들(v)과 글(t). w = 그 가운데 방금 고친 칸 (새 화면에서는 값이 다듬어져 있을 수 있다) */
  function rowAt(el, n) {
    const box = up(el, n); if (!box || box === root || !root.contains(box)) return null;
    const f = [...box.querySelectorAll(FIELD)].filter((x) => x !== el); return f.length > ROW_MAX ? null : { v: f.map(valueOf), t: words(box), w: f.indexOf(edited) };
  }
  const sameV = (a, b) => a.v.length === b.v.length && a.v.every((x, i) => x === b.v[i]), near = (me, b) => me.v.length === b.v.length && me.v.every((x, i) => i === me.w || x === b.v[i]);
  const kin = (m) => [...root.querySelectorAll(m.tag)].filter((x) => kindOf(x) === m.kind), like = (m) => (m.field ? kin(m) : kin(m).filter((x) => words(x) === m.text));
  /** 무엇이었나 — 똑같이 생긴 것들(✕ · 접기) 사이에서 하나로 가려질 때까지 위 묶음으로 올라간다. 끝내 안 가려지면 row가 없다 */
  function mark(el) {
    const m = { tag: el.tagName, kind: kindOf(el), field: el.matches(FIELD), path: pathOf(el, root) }; m.text = m.field ? '' : words(el);
    const all = like(m); m.count = all.length; m.nth = all.indexOf(el); m.kin = kin(m).length;
    for (let n = 1, rest = all.filter((x) => x !== el); rest.length; n++) {
      const me = rowAt(el, n); if (!me) break;
      rest = rest.filter((x) => { const o = rowAt(x, n); return o && o.t === me.t && sameV(me, o); });
      if (!rest.length) m.row = { n, me, others: all.filter((x) => x !== el).map((x) => rowAt(x, n)).filter(Boolean) };
    }
    return m;
  }
  /** 새 화면의 같은 것 — 확신할 수 없으면 null */
  function find(m) {
    const all = like(m), here = walk(m.path, root);
    if (!m.row) return all.length === m.count ? all[m.nth] : null;   // 화면에 하나뿐이거나, 줄까지 똑같은 것들 — 수가 그대로면 같은 차례의 것
    const { n, me, others } = m.row, ids = all.map((x) => rowAt(x, n)), was = (f) => others.some(f);
    const pick = (f) => { const hit = all.filter((x, i) => ids[i] && f(ids[i])); return hit.length === 1 ? hit[0] : hit.includes(here) ? here : null; };
    const hit = pick((x) => x.t === me.t && sameV(me, x)) || (me.v.length > 0 && !was((o) => sameV(me, o)) && pick((x) => sameV(me, x)))
      || pick((x) => near(me, x) && !was((o) => sameV(o, x))) || (!was((o) => o.t === me.t) && pick((x) => x.t === me.t)); if (hit) return hit;   // 고친 값이 다듬어졌으면 딴 줄들을 빼고 남은 것
    // 고친 것 때문에 그 줄의 다른 값이나 글까지 달라졌다(선택지를 고치면 시작값도 바뀐다) — 자리와 수가 그대로이고, 딴 줄이 그 자리에 온 게 아니면 같은 것
    const now = here && kindOf(here) === m.kind ? rowAt(here, n) : null;
    return now && kin(m).length === m.kin && !was((o) => (now.v.length ? sameV(o, now) : o.t === now.t)) ? here : null;
  }

  // ── 옮기기 ──
  const folds = () => [...root.querySelectorAll('details')];
  /** 초점과 커서 */
  function keepFocus() {
    const el = doc.activeElement; if (!inside(el)) return () => {};
    const at = mark(el), fold = el.hasAttribute('aria-expanded'); let caret = null;
    if (el.matches(WRITE)) { try { caret = [el.selectionStart, el.selectionEnd, el.selectionDirection, el.scrollTop]; } catch { /* 숫자 칸에는 커서 자리가 없다 */ } }
    return () => {
      if (inside(doc.activeElement)) return;
      const here = fold ? walk(at.path, root) : null, to = find(at) || (here && here.tagName === at.tag && here.hasAttribute('aria-expanded') ? here : null); if (!to) return;   // 접는 단추는 누르면 글이 바뀐다
      to.focus({ preventScroll: true });
      if (caret && caret[0] != null) { try { to.setSelectionRange(caret[0], caret[1], caret[2] || 'none'); to.scrollTop = caret[3]; } catch { /* 숫자 칸 */ } }
    };
  }
  /** 손으로 펴고 접은 것과 칸 밑의 안내 */
  function remember() {
    const list = folds(), titleOf = (d) => words(d.querySelector('summary') || d);
    const moved = list.filter((d) => d.open !== !!d.sceDrawn).map((d) => ({ path: pathOf(d, root), kind: kindOf(d), sum: titleOf(d), was: !!d.sceDrawn, open: d.open }));
    const notes = carry ? [...root.querySelectorAll('[data-unread]')].map((x) => [mark(x), carry.take(x)]) : [];
    return () => {
      const next = folds(); for (const d of next) d.sceDrawn = d.open;
      for (const f of moved) {
        const same = (x) => kindOf(x) === f.kind && titleOf(x) === f.sum, at = walk(f.path, root), here = at && at.tagName === 'DETAILS' && kindOf(at) === f.kind ? at : null;
        const d = here && same(here) ? here : next.find(same) || (next.length === list.length ? here : null);   // 제목에 든 이름을 고쳤으면 제목이 다르다 — 접이 수가 그대로면 같은 자리의 것
        if (d && d.sceDrawn === f.was) d.open = f.open;   // 그리는 쪽이 마음을 바꾼 접이(처음 모양이 달라짐)는 그대로 둔다
      }
      for (const [m, x] of notes) { const to = find(m); if (to) carry.put(to, x); }
    };
  }
  /** 한 손짓에 두 번 그려도(고친 것 · 누른 것) 초점과 스크롤은 맨 끝에 한 번만 되돌린다 — 되돌릴 때마다 온 화면의 자리를 다시 재서, 큰 탭에서는 한 번에 0.3초다 */
  let holding = false;
  function steady(fn) {
    if (holding || !real || !root.isConnected) return fn();
    const scroll = keepScroll ? keepScroll() : null, focus = keepFocus(); holding = true;
    try { fn(); } finally { holding = false; focus(); if (scroll) scroll(); }   // 스크롤은 접이를 다시 편 뒤라야 끝까지 내려가 있던 자리로 돌아간다
  }
  function now() {
    late = false; queued = []; pressed = composing = false; typed = touched = null; if (timer) { clearInterval(timer); timer = null; }
    steady(() => { const back = holding ? remember() : null; draw(holding && !!keepScroll); if (back) back(); });
    edited = null;
  }
  /** 밀린 것을 차례대로 — 새로 그리고, 그사이 굳은 칸의 값을 새 칸에 넣는다 */
  const settle = () => steady(() => {
    const list = queued; now();
    for (const { m, v } of list) {
      const to = find(m); if (!to) continue; to.sceFill?.();
      if (to.type === 'checkbox' || to.type === 'radio') to.checked = v === 'true'; else to.value = v;
      to.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  /** 미룬 그리기는 꼭 한 번 돈다 — 뗐다는 소식이 안 와도(칸 밖에서 뗌 · 목록을 Esc로 닫음) 여기서 알아챈다 */
  function watch() {
    if (timer) return;
    timer = setInterval(() => { const t = Date.now(); if (pressed && ((away && t - away > 250) || t - seen > STUCK)) pressed = false; if (!waiting()) settle(); }, 120);
  }
  function render() { if (real && waiting()) { late = true; watch(); } else now(); }
  const catchUp = () => { if (late && !waiting()) settle(); }, release = () => { pressed = false; catchUp(); };

  if (!real) return { render, now, stop() {} };
  const gone = new AbortController(), on = (el, types, fn) => { for (const t of types.split(' ')) el.addEventListener(t, fn, { capture: true, signal: gone.signal }); };
  const later = () => setTimeout(catchUp, 0), soon = () => { const n = press; setTimeout(() => (n === press ? release() : catchUp()), 0); };   // click이 mouseup 바로 뒤에 온다 — 그다음에. 바쁘면 타이머가 밀려 다음 누름 뒤에 온다: 그 누름은 풀지 않는다
  const hold = () => { pressed = true; press++; seen = Date.now(); away = 0; };

  on(root, 'pointerdown mousedown', (e) => {
    hold(); touched = e.target.tagName === 'SELECT' ? e.target : null;
    if (typed && e.target.closest?.('[class*="drag-handle"]')) typed.dispatchEvent(new Event('change', { bubbles: true }));   // 끌기 손잡이는 초점을 안 옮겨서 쓰던 글이 안 굳는다
  });
  on(doc, 'pointerup mouseup pointercancel dragend contextmenu', soon);
  on(doc, 'pointermove', (e) => { if (!pressed) return; if (!e.buttons) release(); else { seen = Date.now(); away = 0; } });
  on(doc.documentElement, 'pointerleave', (e) => { if (pressed && e.target === doc.documentElement) away = Date.now(); });
  if (win) on(win, 'blur', (e) => { if (e.target === win) soon(); });   // 칸마다의 blur도 여기를 지나간다
  on(root, 'keydown', (e) => { if (e.key === 'Tab') { hold(); soon(); } });
  on(root, 'compositionstart', () => { composing = true; });
  on(root, 'compositionend', () => { composing = false; later(); });
  on(root, 'input', (e) => { if (e.target.matches(WRITE) && !e.target.oninput) typed = e.target; });   // oninput이 있는 칸은 치는 대로 간직한다
  on(root, 'focusout', (e) => { composing = false; if (typed === e.target) typed = null; if (touched === e.target) touched = null; later(); });
  on(root, 'change', (e) => {
    const el = e.target; if (typed === el) typed = null; if (touched === el) touched = null;
    const m = late ? mark(el) : null; edited = el; if (!m) return;
    e.stopImmediatePropagation(); queued.push({ m, v: valueOf(el) }); catchUp();
  });
  on(root, 'click', (e) => {
    pressed = false; if (!late || waiting()) return;
    const hot = e.target.closest(HOT), m = hot && mark(hot), inner = hot ? pathOf(e.target, hot) : null;
    e.preventDefault(); e.stopImmediatePropagation();
    steady(() => {
      settle();
      const to = m && find(m); if (!to || to.matches(WRITE) || to.tagName === 'SELECT') return;   // 글 칸은 초점만 옮기면 된다
      (walk(inner, to) || to).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: win, detail: 1, clientX: e.clientX, clientY: e.clientY }));
    });
  });
  return { render, now, stop() { gone.abort(); if (timer) clearInterval(timer); timer = null; late = false; queued = []; } };
}

module.exports = { makeRedraw };
