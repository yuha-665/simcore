//@name simcore-vn-stage-test
//@api 3.0
//@version 0.2.0
//@display-name VN 무대 시험 0.2 (SimCore 실험 — 확인 끝나면 지울 것)
//@arg layout string frame=무대 위 + 대사창 아래, 대사창만 스크롤(기본) / overlay=무대 전체 + 아래쪽에 반투명 대사창 / sticky=0.1 방식(채팅이 스크롤, 무대만 위에 붙음)
//@arg b_test string off=B안 시험 안 함(기본) / on=화면 위쪽에 고정 띠(B안)도 같이 띄워 본다

// 무엇을 보나 (docs/design-VN-무대.md "확인용 플러그인"):
//   frame·overlay — 메시지 안에 고정 높이 VN 화면(무대 + 대사창)을 만들고, 글은 대사창 안에서만 스크롤한다.
//                   대사창 위쪽 1/3 판정선을 지난 마지막 지시문의 장면으로 무대를 바꾼다. (0.1 실기 뒤 유저 제안, 2026-12-15)
//   sticky        — 0.1 방식. 무대를 position:sticky로 붙이고 채팅 전체가 스크롤한다.
//   B안(선택)     — b_test=on이면 메인 DOM에 고정 띠를 하나 띄운다(z-index 40, 클릭 통과).
// 지시문: [vn:장면 이름] 또는 [vn:장면 이름|배경 에셋 이름|인물 에셋 이름] — 에셋을 주면 리수가 {{raw::}}로 실제 그림을 넣는다.
// 이 파일은 버린다. 본 기능은 SimCore 안에 다시 짓는다.

(async () => {
  const TAG = '[vn-test]';
  const MARK_SEL = '.x-risu-vnt-m, .vnt-m';
  const STAGE_SEL = '.x-risu-vnt-stage, .vnt-stage';
  const LAYER_SEL = '.x-risu-vnt-layer, .vnt-layer';
  const DEBUG_SEL = '.x-risu-vnt-debug, .vnt-debug';
  const BOX_SEL = '.x-risu-vnt-box, .vnt-box';
  const END_SEL = '.x-risu-vnt-end, .vnt-end';
  const LAYOUT_NAME = { frame: '대사창', overlay: '겹친 대사창', sticky: 'sticky' };

  const readArg = async (k) => { try { return String((await Risuai.getArgument(k)) ?? '').trim().toLowerCase(); } catch { return ''; } };
  const argLayout = await readArg('layout');
  const LAYOUT = LAYOUT_NAME[argLayout] ? argLayout : 'frame';

  // ── 1. display 훅: 지시문이 든 글에만 무대를 얹고, 지시문은 크기 없는 마커로 ──────────
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const assetName = (s) => String(s || '').replace(/[{}()<>"'\\|\n]/g, '').trim(); // {{raw::}} 안에 들어간다
  const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

  // 한 줄 CSS, 중첩 없음, 자리표시자 없음 — 리수의 엄격한 CSS 해석기(css-tools)가 하나라도 못 읽으면 블록째 버린다
  const CSS_COMMON = [
    '.vnt-stage{overflow:hidden;background:#101318}',
    '.vnt-layer{position:absolute;top:0;left:0;right:0;bottom:0;opacity:0;transition:opacity .45s ease;background-size:cover;background-position:center}',
    '.vnt-layer.vnt-on{opacity:1}',
    '.vnt-ch{position:absolute;left:50%;bottom:0;transform:translateX(-50%);height:92%;width:auto;max-width:none;margin:0}',
    '.vnt-chbox{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);padding:18px 28px;border-radius:42% 42% 8px 8px;background:rgba(255,255,255,.2);color:#fff;font-weight:700;white-space:nowrap}',
    '.vnt-name{position:absolute;left:10px;top:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.5);color:#fff;font-size:12px}',
    '.vnt-debug{position:absolute;right:8px;top:8px;z-index:2;max-width:68%;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.62);color:#9fe6a0;font:11px/1.45 ui-monospace,Consolas,monospace}',
    '.vnt-m{display:inline-block;width:0;height:1em;vertical-align:top}',
    '.vnt-end{display:inline-block;width:0;height:1em;vertical-align:bottom}',
  ].join('');
  const CSS_LAYOUT = {
    sticky: '.vnt-stage{position:sticky;top:0;z-index:4;height:min(38vh,320px);margin:0 0 14px;border-radius:8px;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
    frame: [
      '.vnt-frame{display:flex;flex-direction:column;height:min(76vh,860px);margin:0 0 6px;border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
      '.vnt-frame .vnt-stage{position:relative;flex:0 0 46%}',
      '.vnt-box{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 12px;background:#15181e;border-top:1px solid rgba(255,255,255,.08)}',
    ].join(''),
    overlay: [
      '.vnt-frame{position:relative;height:min(76vh,860px);margin:0 0 6px;border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
      '.vnt-frame .vnt-stage{position:absolute;top:0;left:0;right:0;bottom:0}',
      '.vnt-box{position:absolute;left:12px;right:12px;bottom:12px;height:42%;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 10px;background:rgba(12,14,20,.84);border:1px solid rgba(255,255,255,.14);border-radius:10px}',
    ].join(''),
  };

  function stageHtml(scenes) {
    const layers = scenes.map((s, i) => {
      const h = hue(s.name);
      const bg = s.bg
        ? `background-image:url({{raw::${s.bg}}})`
        : `background-image:linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`;
      const ch = s.ch ? `<img class="vnt-ch" src="{{raw::${s.ch}}}" alt="">` : `<span class="vnt-chbox">${esc(s.name)}</span>`;
      return `<div class="vnt-layer vnt-l-${i}${i === 0 ? ' vnt-on' : ''}" style="${bg}">${ch}<span class="vnt-name">${i + 1}. ${esc(s.name)}</span></div>`;
    }).join('');
    return `<div class="vnt-stage">${layers}<span class="vnt-debug">VN 무대 시험 · 플러그인 응답 대기 — 권한(메인 화면 접근)을 허락했는지 확인</span></div>`;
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
    body = body.replace(/\[vn:([^\]\n]{1,80})\]/g, (_, spec) => mark(spec)).replace(/^\s+/, '').replace(/\s+$/, '');
    if (!scenes.length) return content;
    const style = `<style>${CSS_COMMON}${CSS_LAYOUT[LAYOUT]}</style>`;
    if (LAYOUT === 'sticky') return stageHtml(scenes) + style + '\n\n' + body;
    // 무대와 대사창 상자를 한 틀에. 여는 줄·닫는 줄을 빈 줄로 떼어 두면 그 사이 글은 마크다운으로 읽히고
    // 브라우저는 <p>들을 상자 안에 넣는다(CommonMark: HTML 블록은 빈 줄에서 끝난다). 끝 표식은 마지막 문단 안에 —
    // 대사창을 끝까지 내렸는지 재는 자(플러그인은 scrollTop을 못 읽는다)
    return `<div class="vnt-frame vnt-${LAYOUT === 'overlay' ? 'overlay' : 'stacked'}">${stageHtml(scenes)}${style}<div class="vnt-box">\n\n`
      + body + '<span class="vnt-end"></span>\n\n</div></div>';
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
  const isFrame = (c) => /(?:^|\s)(?:x-risu-)?vnt-frame(?=\s|$)/.test(c || '');
  // 프록시 목록 → 배열. 한 번 묻는 것마다 왕복이라 한꺼번에 (risu-facts "RPC 프록시")
  async function list(arr) {
    if (!arr) return [];
    const n = await arr.length();
    return Promise.all(Array.from({ length: n }, (_, i) => arr.at(i)));
  }

  // 판정선 위로 지나간 마지막 마커의 장면 — 아직 첫 지시문 전이면 첫 장면
  function pickScene(mCls, mRects, line) {
    let scene = mCls.length ? sceneOf(mCls[0]) : 0;
    for (let i = 0; i < mCls.length; i++) if (mRects[i].top <= line) scene = sceneOf(mCls[i]);
    return scene;
  }
  // 판정선: 읽는 칸의 위쪽 1/3. 단 칸 밑에 숨은 글이 그보다 짧으면 남은 만큼 내려온다 —
  // 안 그러면 끝 장면 지시문이 판정선까지 못 올라와 마지막 장면이 영영 안 뜬다(흉내 화면 1280×900 실측).
  // 글 끝이 칸 안에 들어오면 판정선 = 칸 바닥 → 보이는 지시문은 다 읽은 것으로 친다.
  const judgeLine = (topEdge, bottomEdge, contentBottom) =>
    Math.max(topEdge + (bottomEdge - topEdge) / 3, bottomEdge - Math.max(0, contentBottom - bottomEdge));

  async function updateStage(stage, sr, chat, chatFound) {
    const parent = await stage.getParent();
    if (!parent) return;
    const pCls = await parent.getClassName();
    const framed = isFrame(pCls);
    const area = framed ? await parent.querySelector(BOX_SEL) : parent; // 마커가 사는 곳
    if (!area) return;
    const [ar, marks, layers, dbg, end] = await Promise.all([
      area.getBoundingClientRect(),
      area.querySelectorAll(MARK_SEL).then(list),
      stage.querySelectorAll(LAYER_SEL).then(list),
      stage.querySelector(DEBUG_SEL),
      framed ? area.querySelector(END_SEL) : null,
    ]);
    const [mRects, mCls, lCls, er] = await Promise.all([
      Promise.all(marks.map((m) => m.getBoundingClientRect())),
      Promise.all(marks.map((m) => m.getClassName())),
      Promise.all(layers.map((l) => l.getClassName())),
      end ? end.getBoundingClientRect() : null,
    ]);
    let line;
    let tail;
    if (framed) {
      // 읽는 칸 = 대사창 상자
      const contentBottom = er ? er.bottom : ar.bottom;
      line = judgeLine(ar.top, ar.bottom, contentBottom);
      tail = `대사창 ${contentBottom > ar.bottom + 2 ? '↓ 더 있음' : '끝'}`;
    } else {
      // 읽는 칸 = 무대 아래의 채팅 화면
      line = judgeLine(sr.bottom, chat.bottom, ar.bottom);
      let sticky = '—';
      if (ar.top < chat.top - 8) sticky = Math.abs(sr.top - chat.top) <= 3 ? '✓' : `✗(${Math.round(sr.top - chat.top)}px)`;
      tail = `sticky ${sticky}`;
    }
    const scene = pickScene(mCls, mRects, line);
    await Promise.all(layers.map((l, i) => l.setStyle('opacity', layerOf(lCls[i]) === scene ? '1' : '0')));
    if (dbg) {
      await dbg.setTextContent(`${mode} · ${LAYOUT_NAME[framed ? LAYOUT : 'sticky']} · 마커 ${marks.length} · 장면 ${scene + 1}/${layers.length} · ${tail}`
        + (chatFound ? '' : ' · 채팅 상자 못 찾음(화면 전체 기준)'));
    }
  }

  async function update() {
    if (busy) { dirty = true; return; }
    busy = true;
    try {
      if (!doc) return;
      const stages = await doc.querySelectorAll(STAGE_SEL).then(list);
      if (!stages.length) return;
      const chatEl = await doc.querySelector('.default-chat-screen');
      const chat = chatEl ? await chatEl.getBoundingClientRect() : { top: 0, bottom: await doc.clientHeight() };
      const rects = await Promise.all(stages.map((s) => s.getBoundingClientRect()));
      const live = stages.map((s, i) => [s, rects[i]]).filter(([, r]) => r.height > 0 && r.bottom > chat.top && r.top < chat.bottom);
      await Promise.all(live.map(([s, r]) => updateStage(s, r, chat, !!chatEl)));
      if (bBand) await placeBand(chat);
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
    if ((await readArg('b_test')) !== 'on') return;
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
    // 캡처로 문서에 건다 — scroll은 버블하지 않지만 캡처 단계는 문서를 지난다. 채팅이든 대사창 상자든 받는다
    await doc.addEventListener('scroll', () => schedule(), true);
    mode = 'scroll 이벤트';
    setInterval(update, 1000); // 새 메시지·스트리밍·리수의 다시 그리기 대비 느린 순찰
  } catch (e) {
    mode = '폴링(이 리수는 scroll을 못 받음)';
    setInterval(update, 250);
  }
  await startBandTest();
  console.log(TAG, '시작 —', mode, '·', LAYOUT);
  update();
})();
