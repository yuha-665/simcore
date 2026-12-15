//@name simcore-vn-stage-test
//@api 3.0
//@version 0.1.0
//@display-name VN 무대 시험 0.1 (SimCore 실험 — 확인 끝나면 지울 것)
//@arg b_test string off=B안 시험 안 함(기본) / on=화면 위쪽에 고정 띠(B안)도 같이 띄워 본다

// 무엇을 보나 (docs/design-VN-무대.md "확인용 플러그인"):
//   A안 — 메시지 맨 위에 무대를 두고 position:sticky로 붙인다. 글을 읽어 내려가면(위로 스크롤하면)
//         판정선(무대 아래 남은 글 영역의 위쪽 1/3)을 지난 마지막 지시문의 장면으로 무대 그림을 바꾼다.
//   확인할 것 — ① 무대가 리수 채팅에서 sticky로 붙는가 ② 마커 클래스가 살아남아 플러그인이 찾는가
//              ③ 스크롤을 이벤트로 받는가, 폴링으로 대신해야 하는가 ④ 장면 전환이 늦거나 깜빡이지 않는가
//   B안(선택) — b_test=on이면 메인 DOM에 고정 띠를 하나 띄운다(z-index 40, 클릭 통과). 리수 팝업·권한창보다 아래인지 본다.
// 지시문: [vn:장면 이름] 또는 [vn:장면 이름|배경 에셋 이름|인물 에셋 이름] — 에셋을 주면 리수가 {{raw::}}로 실제 그림을 넣는다.
// 이 파일은 버린다. 본 기능은 SimCore 안에 다시 짓는다.

(async () => {
  const TAG = '[vn-test]';
  const MARK_SEL = '.x-risu-vnt-m, .vnt-m';
  const STAGE_SEL = '.x-risu-vnt-stage, .vnt-stage';
  const LAYER_SEL = '.x-risu-vnt-layer, .vnt-layer';
  const DEBUG_SEL = '.x-risu-vnt-debug, .vnt-debug';

  // ── 1. display 훅: 지시문이 든 글에만 무대를 얹고, 지시문은 크기 없는 마커로 ──────────
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const assetName = (s) => String(s || '').replace(/[{}()<>"'\\|\n]/g, '').trim(); // {{raw::}} 안에 들어간다
  const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

  // 한 줄 CSS, 중첩 없음, 자리표시자 없음 — 리수의 엄격한 CSS 해석기(css-tools)가 하나라도 못 읽으면 블록째 버린다
  const CSS = [
    '.vnt-stage{position:sticky;top:0;z-index:4;height:min(38vh,320px);margin:0 0 14px;border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
    '.vnt-layer{position:absolute;top:0;left:0;right:0;bottom:0;opacity:0;transition:opacity .45s ease;background-size:cover;background-position:center}',
    '.vnt-layer.vnt-on{opacity:1}',
    '.vnt-ch{position:absolute;left:50%;bottom:0;transform:translateX(-50%);height:92%;width:auto;max-width:none;margin:0}',
    '.vnt-chbox{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);padding:18px 28px;border-radius:42% 42% 8px 8px;background:rgba(255,255,255,.2);color:#fff;font-weight:700;white-space:nowrap}',
    '.vnt-name{position:absolute;left:10px;top:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.5);color:#fff;font-size:12px}',
    '.vnt-debug{position:absolute;left:0;right:0;bottom:0;z-index:2;padding:3px 8px;background:rgba(0,0,0,.62);color:#9fe6a0;font:11px/1.45 ui-monospace,Consolas,monospace}',
    '.vnt-m{display:inline-block;width:0;height:1em;vertical-align:top}',
  ].join('');

  function buildStage(scenes) {
    const layers = scenes.map((s, i) => {
      const h = hue(s.name);
      const bg = s.bg
        ? `background-image:url({{raw::${s.bg}}})`
        : `background-image:linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`;
      const ch = s.ch ? `<img class="vnt-ch" src="{{raw::${s.ch}}}" alt="">` : `<span class="vnt-chbox">${esc(s.name)}</span>`;
      return `<div class="vnt-layer vnt-l-${i}${i === 0 ? ' vnt-on' : ''}" style="${bg}">${ch}<span class="vnt-name">${i + 1}. ${esc(s.name)}</span></div>`;
    }).join('');
    // 한 줄, 블록 태그로 시작, 빈 줄 없음 — 리수 마크다운이 통째로 HTML 블록으로 읽게 (risu-facts "메시지 HTML은 마크다운을…")
    return `<div class="vnt-stage">${layers}<span class="vnt-debug">VN 무대 시험 · 플러그인 응답 대기 — 권한(메인 화면 접근)을 허락했는지 확인</span></div><style>${CSS}</style>`;
  }

  function transform(content) {
    const scenes = [];
    const idxOf = new Map();
    const mark = (spec) => {
      const [name, bg, ch] = spec.split('|');
      const key = spec.trim();
      if (!idxOf.has(key)) {
        idxOf.set(key, scenes.length);
        scenes.push({ name: (name || '').trim() || '장면', bg: assetName(bg), ch: assetName(ch) });
      }
      return `<span class="vnt-m vnt-s-${idxOf.get(key)}"></span>`;
    };
    // 지시문만 있는 줄은 다음 줄 앞에 붙인다 — 혼자 두면 빈 문단(<p>) 여백이 생긴다. 다음 줄이 태그면 그대로 둔다
    let body = content.replace(/^[ \t]*\[vn:([^\]\n]{1,80})\][ \t]*\n+(?=[^<\s])/gm, (_, spec) => mark(spec));
    body = body.replace(/\[vn:([^\]\n]{1,80})\]/g, (_, spec) => mark(spec));
    if (!scenes.length) return content;
    return buildStage(scenes) + '\n\n' + body.replace(/^\s+/, '');
  }

  await Risuai.addRisuScriptHandler('display', async (content) => {
    try {
      if (typeof content !== 'string' || !content.includes('[vn:')) return content;
      return transform(content);
    } catch (e) {
      console.log(TAG, 'display 오류', e && e.message);
      return content;
    }
  });

  // ── 2. 장면 추적: 스크롤을 보고 판정선을 지난 마지막 마커의 장면으로 ──────────────────
  let doc = null;
  let mode = '준비 중';
  let busy = false;
  let dirty = false;
  let timer = null;
  const sceneOf = (c) => { const m = /(?:^|\s)(?:x-risu-)?vnt-s-(\d+)(?=\s|$)/.exec(c || ''); return m ? Number(m[1]) : -1; };
  const layerOf = (c) => { const m = /(?:^|\s)(?:x-risu-)?vnt-l-(\d+)(?=\s|$)/.exec(c || ''); return m ? Number(m[1]) : -1; };
  // 프록시 목록 → 배열. 한 번 묻는 것마다 왕복이라 한꺼번에 (risu-facts "RPC 프록시")
  async function list(arr) {
    if (!arr) return [];
    const n = await arr.length();
    return Promise.all(Array.from({ length: n }, (_, i) => arr.at(i)));
  }

  async function updateStage(stage, sr, box, boxFound) {
    const msg = await stage.getParent();
    if (!msg) return;
    const [mr, marks, layers, dbg] = await Promise.all([
      msg.getBoundingClientRect(),
      msg.querySelectorAll(MARK_SEL).then(list),
      stage.querySelectorAll(LAYER_SEL).then(list),
      stage.querySelector(DEBUG_SEL),
    ]);
    const [mRects, mCls, lCls] = await Promise.all([
      Promise.all(marks.map((m) => m.getBoundingClientRect())),
      Promise.all(marks.map((m) => m.getClassName())),
      Promise.all(layers.map((l) => l.getClassName())),
    ]);
    // 판정선: 무대 아래 글 영역의 위쪽 1/3. 단 이 글의 남은(화면 밑) 부분이 그보다 짧으면 남은 만큼 내려온다 —
    // 안 그러면 넓은 화면에서 끝 장면 지시문이 판정선까지 못 올라와 마지막 장면이 영영 안 뜬다(흉내 화면 1280×900 실측).
    // 글 끝이 화면에 들어오면 판정선 = 화면 바닥 → 보이는 지시문은 다 읽은 것으로 친다.
    const base = sr.bottom + (box.bottom - sr.bottom) / 3;
    const line = Math.max(base, box.bottom - Math.max(0, mr.bottom - box.bottom));
    let scene = mCls.length ? sceneOf(mCls[0]) : 0;          // 아직 첫 지시문 전이면 첫 장면
    for (let i = 0; i < marks.length; i++) if (mRects[i].top <= line) scene = sceneOf(mCls[i]);
    await Promise.all(layers.map((l, i) => l.setStyle('opacity', layerOf(lCls[i]) === scene ? '1' : '0')));
    let sticky = '—';
    if (mr.top < box.top - 8) sticky = Math.abs(sr.top - box.top) <= 3 ? '✓' : `✗(${Math.round(sr.top - box.top)}px)`;
    if (dbg) {
      await dbg.setTextContent(`${mode} · 마커 ${marks.length} · 장면 ${scene + 1}/${layers.length} · sticky ${sticky}`
        + (boxFound ? '' : ' · 채팅 상자 못 찾음(화면 전체 기준)'));
    }
  }

  async function update() {
    if (busy) { dirty = true; return; }
    busy = true;
    try {
      if (!doc) return;
      const stages = await doc.querySelectorAll(STAGE_SEL).then(list);
      if (!stages.length) return;
      const boxEl = await doc.querySelector('.default-chat-screen');
      const box = boxEl ? await boxEl.getBoundingClientRect() : { top: 0, bottom: await doc.clientHeight() };
      const rects = await Promise.all(stages.map((s) => s.getBoundingClientRect()));
      const live = stages.map((s, i) => [s, rects[i]]).filter(([, r]) => r.height > 0 && r.bottom > box.top && r.top < box.bottom);
      await Promise.all(live.map(([s, r]) => updateStage(s, r, box, !!boxEl)));
      if (bBand) await placeBand(box);
    } catch (e) {
      console.log(TAG, '갱신 오류', e && e.message);
    } finally {
      busy = false;
      if (dirty) { dirty = false; setTimeout(update, 0); }
    }
  }
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; update(); }, 80); };

  // ── 3. B안(선택): 메인 DOM에 고정 띠 ─────────────────────────────────────────
  let bBand = null;
  async function placeBand(box) {
    const left = box.left ?? 0;
    const width = box.width ?? (box.right != null ? box.right - left : null);
    await bBand.setStyle('top', `${Math.round(box.top || 0)}px`);
    if (width) { await bBand.setStyle('left', `${Math.round(left)}px`); await bBand.setStyle('width', `${Math.round(width)}px`); }
  }
  async function startBandTest() {
    let arg = '';
    try { arg = String((await Risuai.getArgument('b_test')) ?? '').trim().toLowerCase(); } catch { arg = ''; }
    if (arg !== 'on') return;
    try {
      const body = await doc.querySelector('body');
      const el = await doc.createElement('div');
      await el.setStyleAttribute('position:fixed;left:0;right:0;top:0;height:26vh;z-index:40;pointer-events:none;'
        + 'background:linear-gradient(160deg,#355c7d,#2c3e50);color:#fff;display:flex;align-items:flex-end;justify-content:center;'
        + 'padding:8px;font:600 13px system-ui,sans-serif;opacity:.9');
      await el.setTextContent('B안 시험 띠 — 화면 고정 · z-index 40 · 클릭은 통과 (리수 메뉴·권한창이 이 위로 뜨는지 보세요)');
      await body.appendChild(el);
      bBand = el;
      console.log(TAG, 'B안 띠를 띄웠다');
    } catch (e) {
      console.log(TAG, 'B안 띠 실패', e && e.message);
    }
  }

  // ── 4. 시작: 메인 화면 권한 → 스크롤 이벤트(되면) 아니면 폴링 ─────────────────────
  try { doc = await Risuai.getRootDocument(); } catch { doc = null; }
  if (!doc) {
    console.log(TAG, '메인 화면 권한이 없다 — 리수 설정 → 플러그인 → 이 플러그인 줄의 방패 아이콘으로 권한을 초기화한 뒤 다시');
    return;
  }
  try {
    // 캡처로 문서에 건다 — scroll은 버블하지 않지만 캡처 단계는 문서를 지난다. 어느 상자가 스크롤해도 받는다
    await doc.addEventListener('scroll', () => schedule(), true);
    mode = 'scroll 이벤트';
    setInterval(update, 1000); // 새 메시지·스트리밍·리수의 다시 그리기 대비 느린 순찰
  } catch (e) {
    mode = '폴링(이 리수는 scroll을 못 받음)';
    setInterval(update, 250);
  }
  await startBandTest();
  console.log(TAG, '시작 —', mode);
  update();
})();
