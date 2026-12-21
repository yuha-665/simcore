//@name simcore-vn-stage-test
//@api 3.0
//@version 0.10.0
//@display-name VN 무대 시험 0.10 (SimCore 실험 — 확인 끝나면 지울 것)
//@arg switch string 그림 바꾸는 길 — css=권한 없이 CSS 스크롤 애니메이션으로(기본, 0.9) / js=메인 화면을 읽어 플러그인이 바꾼다(0.8까지)
//@arg top_hold string 맨 위 예외(px, 0.10) — 대사창이 맨 위면 첫 그림만 보이고, 이만큼 내리는 동안 다음 그림으로 넘어간다. 비우면 40, 0이면 끔(0.9처럼), 0~200
//@arg strip string on=입력창 위에 가짜 조작줄을 띄운다(기본, 0.10 — 전체화면 아래 끝이 그 위에서 멈추는지 보기) / off=안 띄운다
//@arg debug string on=초록 진단 줄과 장면 번호를 보인다(기본, 시험용) / off=숨긴다(실제 플레이처럼)
//@arg layout string frame=무대 위 + 대사창 아래(기본) / overlay=무대가 패널 전체, 아래쪽에 반투명 대사창 — 메시지 안 패널의 배치
//@arg stage_pct string 메시지 안 패널의 무대 높이 비율(%) — 비우면 60, 25~85. 대사창이 나머지
//@arg full_layout string 전체화면 배치 — right=왼쪽 무대 · 오른쪽 대화창(기본, UI 1) / center=가운데 대화창 · 양옆에 인물(UI 2) / left=대화창이 왼쪽 / bottom=0.4처럼 아래 가운데 대화창
//@arg side_w string right·left·center일 때 대화창 폭(칸 폭의 %) — 비우면 28, 18~50
//@arg side_gap string right·left일 때 대화창과 칸 끝 사이 여백(px) — 비우면 0, 0~600. 리스바드 오른쪽 단추 줄을 피할 때
//@arg box_w string bottom일 때 대화창 폭(px) — 비우면 960, 480~2000
//@arg box_h string bottom일 때 대화창 높이(칸 높이의 %) — 비우면 34, 15~70
//@arg fig_pct string 전체화면 인물 높이(칸 높이의 %) — 비우면 100, 60~150. 100을 넘기면 아래가 잘리며 더 크게
//@arg status_pct string 전체화면 세로 대화창(right·center·left) 위 상태창 칸 높이(칸 높이의 %) — 비우면 34, 0이면 없음, 0~50
//@arg buttons_pct string 전체화면 세로 대화창 아래 패널 단추 칸 높이(칸 높이의 %) — 비우면 15, 0이면 없음, 0~30

// 무엇을 보나 (docs/design-VN-무대.md · VN무대시험/README.md "0.4"):
//   기본     — 메시지 안 VN 패널(무대 + 대사창, 대사창만 스크롤). 무대엔 인물 최대 2명(한 명이면 가운데, 둘이면 왼쪽·오른쪽).
//   전체화면 — 무대 왼쪽 위 [⛶ 전체화면]을 누르면 마지막 VN 메시지의 패널을 채팅 칸(왼쪽 패널 오른쪽 ~ 입력창 위)에 고정한다.
//              미연시 배치: 배경이 칸 전체, 인물은 칸 높이만큼. 대화창은 0.5부터 기본이 오른쪽 세로 칸(무대와 영역 분리 — 인물을 안 가린다, 유저 그림),
//              0.4의 아래 가운데 상자는 full_layout=bottom. 대화창 가장자리의 손잡이(0.6)로 대화창을 빼면 인물이 칸 가운데로 옮겨 간다 —
//              손잡이는 대화창에 붙어 같이 움직이고, 빼도 칸 끝에 남는다. [▭ 최소화]를 누르면 원래 자리.
//              0.7: full_layout=center(UI 2, 유저 그림) — 가운데 세로 대화창, 인물1은 왼쪽 칸·인물2는 오른쪽 칸. 손잡이는 대화창 위에 붙은 탭,
//              누르면 대화창이 아래로 내려가고 탭은 칸 아래 끝에 남는다.
//              0.8: 세로 대화창 위에 상태창 칸, 아래에 패널 단추 칸(유저 그림) — 대화창이 짧아져 읽는 자리와 그림이 맞는다.
//              셋이 한 기둥이라 숨기면 같이 빠진다. 시험판은 가짜 내용(자리·생김새만), 본 기능에선 심코어 상태창·게임 패널 단추.
//   0.9 — 그림 바꾸기를 CSS로(switch=css, 기본): 마커마다 view-timeline, 층마다 그 타임라인을 따르는 애니메이션(timeline-scope로 틀에 올림).
//         메인 화면 권한(mainDom) 없이 된다 → 메시지 안 패널이 권한 단계의 기본층이 될 수 있는지 리스바드·포켓리스에서 본다.
//         못 쓰는 브라우저는 @supports가 거짓이라 첫 장면에 머문다. 이 모드에선 플러그인이 층 투명도를 안 만진다(진단 줄의 장면 번호는 비교용).
//   0.10 — 맨 위 예외(top_hold, 유저 요청): 대사창이 맨 위면 둘째 마커가 이미 판정 구간에 있어도 첫 그림만. 둘째 그림부터는 대사창을 내리기 시작해야(40px) 나온다.
//          층마다 애니메이션 하나 더 — 대사창 scroll-timeline을 따라 filter:opacity 0→1(투명도와 곱해진다). JS 판정(js 모드·진단 줄)도 같은 예외.
//          전체화면 칸은 입력창 위 플러그인 패널(심코어 조작줄 자리, setChatPanel)도 비켜 준다 — 시험용 가짜 조작줄(strip)로 본다.
//              리수가 메시지를 다시 그려도(스트리밍) 풀리지 않게 display 훅 출력에도 고정 스타일·클래스를 싣는다.
// 지시문: [vn:장면 이름|배경 에셋|인물1 에셋|인물2 에셋] — 뒤 칸은 비우거나 빼도 된다. 에셋 이름은 리수가 {{raw::}}로 실제 그림으로 바꾼다.
// 이 파일은 버린다. 본 기능은 SimCore 안에 다시 짓는다(설계 ①).

(async () => {
  const TAG = '[vn-test]';
  const MARK_SEL = '.x-risu-vnt-m, .vnt-m';
  const STAGE_SEL = '.x-risu-vnt-stage, .vnt-stage';
  const LAYER_SEL = '.x-risu-vnt-layer, .vnt-layer';
  const DEBUG_SEL = '.x-risu-vnt-debug, .vnt-debug';
  const BOX_SEL = '.x-risu-vnt-box, .vnt-box';
  const END_SEL = '.x-risu-vnt-end, .vnt-end';
  const TOP_SEL = '.x-risu-vnt-top, .vnt-top';
  const FRAME_SEL = '.x-risu-vnt-frame, .vnt-frame';
  const FS_SEL = '.x-risu-vnt-fs, .vnt-fs';
  const BOXBTN_SEL = '.x-risu-vnt-boxbtn, .vnt-boxbtn';
  const LAYOUT_NAME = { frame: '대사창', overlay: '겹친 대사창' };
  const FS_LABEL = { off: '⛶ 전체화면', on: '▭ 최소화' };

  const readArg = async (k) => { try { return String((await Risuai.getArgument(k)) ?? '').trim().toLowerCase(); } catch { return ''; } };
  const readInt = async (k, lo, hi, dflt) => { const n = Number.parseInt(await readArg(k), 10); return Number.isFinite(n) && n >= lo && n <= hi ? n : dflt; };
  const argLayout = await readArg('layout');
  const LAYOUT = LAYOUT_NAME[argLayout] ? argLayout : 'frame';
  const STAGE_PCT = await readInt('stage_pct', 25, 85, 60);
  const argFull = await readArg('full_layout');
  const FULL_LAYOUT = ['right', 'center', 'left', 'bottom'].includes(argFull) ? argFull : 'right';
  const SIDE_W = await readInt('side_w', 18, 50, 28);
  const SIDE_GAP = await readInt('side_gap', 0, 600, 0);
  const BOX_W = await readInt('box_w', 480, 2000, 960);
  const BOX_H = await readInt('box_h', 15, 70, 34);
  const FIG_PCT = await readInt('fig_pct', 60, 150, 100);
  const DEBUG = (await readArg('debug')) !== 'off';
  // 0.10: 맨 위 예외 — 이 px만큼 내리는 동안 첫 그림에서 그 자리 그림으로 넘어간다(0이면 0.9처럼 예외 없음)
  const TOP_HOLD = await readInt('top_hold', 0, 200, 40);
  const STRIP = (await readArg('strip')) !== 'off';
  // 0.9: 그림 바꾸는 길. css면 플러그인은 층을 안 만지고 CSS(@supports로 감쌈)가 바꾼다. 플러그인 쪽 CSS.supports는 진단 줄에 알리기만
  const SWITCH = (await readArg('switch')) === 'js' ? 'js' : 'css';
  const CSS_HERE = (() => { try { return typeof CSS === 'undefined' ? '모름' : (CSS.supports('animation-timeline', '--x') && CSS.supports('timeline-scope', '--x') ? '됨' : '안 됨'); } catch { return '모름'; } })();
  // 0.8: 세로 대화창 기둥(right·center·left)에만 상태창 칸 · 패널 단추 칸. bottom 배치엔 없다
  const COLUMN = FULL_LAYOUT !== 'bottom';
  const STATUS_PCT = COLUMN ? await readInt('status_pct', 0, 50, 34) : 0;
  const BUTTONS_PCT = COLUMN ? await readInt('buttons_pct', 0, 30, 15) : 0;
  // 대화창 손잡이 글 — 옆 칸이면 세로쓰기라 짧게
  const BOX_LABEL = {
    right: { shown: '▶ 숨기기', hidden: '◀ 대화창' },
    left: { shown: '◀ 숨기기', hidden: '▶ 대화창' },
    center: { shown: '▼ 숨기기', hidden: '▲ 대화창' },
    bottom: { shown: '▼ 숨기기', hidden: '▲ 대화창' },
  }[FULL_LAYOUT];

  // 전체화면 상태 — 플러그인 메모리에만 둔다(새로고침하면 꺼진다).
  //   target: 고정할 칸(채팅 상자에서 입력창을 뺀 곳) · comp: 고정이 어느 조상(스킨의 transform·filter 등)에 갇혔을 때 메우는 보정
  //   repins: 다시 고정한 횟수 — 스트리밍 중에 계속 오르면 리수가 다시 그릴 때마다 고정이 풀린다는 뜻
  //   boxHidden: 전체화면에서 대화창을 내렸는지 (최소화하면 다시 보이기로)
  const fs = { on: false, target: null, comp: { x: 0, y: 0 }, repins: 0, inputFound: false, stripFound: false, newestFirst: true, boxHidden: false };
  const px = (n) => `${Math.round(n)}px`;
  const pinCss = (t) => `position:fixed;left:${px(t.left - fs.comp.x)};top:${px(t.top - fs.comp.y)};width:${px(t.width)};height:${px(t.height)};z-index:40;margin:0;border-radius:0`;
  const sameRect = (r, t) => Math.abs(r.left - t.left) <= 1 && Math.abs(r.top - t.top) <= 1
    && Math.abs(r.width - t.width) <= 1 && Math.abs(r.height - t.height) <= 1;

  // ── 1. display 훅: 지시문이 든 글에만 VN 패널을 얹고, 지시문은 크기 없는 마커로 ──────────
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const assetName = (s) => String(s || '').replace(/[{}()<>"'\\|\n]/g, '').trim(); // {{raw::}} 안에 들어간다
  const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

  // 한 줄 CSS, 중첩 없음, 자리표시자 없음 — 리수의 엄격한 CSS 해석기(css-tools)가 하나라도 못 읽으면 블록째 버린다
  const CSS_COMMON = [
    '.vnt-stage{overflow:hidden;background:#101318}',
    '.vnt-layer{position:absolute;top:0;left:0;right:0;bottom:0;opacity:0;transition:opacity .45s ease;background-size:cover;background-position:center}',
    '.vnt-layer.vnt-on{opacity:1}',
    '.vnt-ch{position:absolute;bottom:0;height:92%;width:auto;max-width:none;margin:0;transform:translateX(-50%)}',
    '.vnt-ch-c{left:50%}',
    '.vnt-ch-l{left:30%}',
    '.vnt-ch-r{left:70%}',
    '.vnt-chbox{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);padding:18px 28px;border-radius:42% 42% 8px 8px;background:rgba(255,255,255,.2);color:#fff;font-weight:700;white-space:nowrap}',
    '.vnt-name{position:absolute;left:10px;top:8px;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.5);color:#fff;font-size:12px}',
    '.vnt-fs{position:absolute;left:10px;top:36px;z-index:3;padding:4px 12px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff;font-size:12px;cursor:pointer;user-select:none}',
    '.vnt-boxbtn{position:absolute;left:10px;top:64px;z-index:3;display:none;padding:4px 12px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff;font-size:12px;cursor:pointer;user-select:none}',
    '.vnt-debug{position:absolute;right:8px;top:8px;z-index:2;max-width:68%;padding:2px 8px;border-radius:4px;background:rgba(0,0,0,.62);color:#9fe6a0;font:11px/1.45 ui-monospace,Consolas,monospace}',
    '.vnt-m{display:inline-block;width:0;height:1em;vertical-align:top}',
    '.vnt-end{display:inline-block;width:0;height:1em;vertical-align:bottom}',
    '.vnt-top{position:absolute;top:0;left:0;width:0;height:0}',
  ].join('');
  const CSS_LAYOUT = {
    frame: [
      '.vnt-frame{display:flex;flex-direction:column;height:min(76vh,860px);margin:0 0 6px;border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
      `.vnt-frame .vnt-stage{position:relative;flex:0 0 ${STAGE_PCT}%}`,
      '.vnt-box{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 12px;background:#15181e;border-top:1px solid rgba(255,255,255,.08)}',
    ].join(''),
    overlay: [
      '.vnt-frame{position:relative;height:min(76vh,860px);margin:0 0 6px;border-radius:8px;overflow:hidden;background:#101318;box-shadow:0 6px 16px rgba(0,0,0,.45)}',
      '.vnt-frame .vnt-stage{position:absolute;top:0;left:0;right:0;bottom:0}',
      `.vnt-box{position:absolute;left:12px;right:12px;bottom:12px;height:${100 - STAGE_PCT}%;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px 10px;background:rgba(12,14,20,.84);border:1px solid rgba(255,255,255,.14);border-radius:10px}`,
    ].join(''),
  };
  // 전체화면(미연시 배치) — 틀에 vnt-full이 붙으면 무대(배경)가 칸 전체, 인물은 칸 높이만큼.
  // 메시지 안 배치(frame·overlay)와 상관없이 같다. 인물이 칸보다 크면(100% 초과) 머리가 잘리지 않게 위에 붙이고 아래를 자른다
  function fullCss() {
    const fig = FIG_PCT > 100 ? `height:${FIG_PCT}%;top:2%;bottom:auto` : `height:${FIG_PCT}%`;
    const out = [
      '.vnt-frame.vnt-full .vnt-stage{position:absolute;top:0;left:0;right:0;bottom:0;flex:none}',
      `.vnt-frame.vnt-full .vnt-ch{${fig};transition:left .35s ease}`,
    ];
    // 대화창 손잡이(0.6, 유저 요청 "대화창 쪽에 붙어있는 쪽이 UI적으로 더 편할 것") — 대화창 가장자리 바깥에 붙어 같이 움직이고,
    // 대화창을 빼면 칸 끝에 남는다. 대화창 상자는 스크롤 상자라 그 안에 두면 바깥으로 못 나오므로 무대 쪽에 두고 자리를 맞춘다
    const tab = 'display:flex;align-items:center;justify-content:center;background:rgba(10,12,18,.84);border:1px solid rgba(255,255,255,.16);font-size:12px;line-height:1.25;cursor:pointer;user-select:none';
    // 0.8 (유저 그림): 세로 대화창 위 상태창 칸 · 아래 패널 단추 칸 — 대화창과 한 기둥(같은 폭·같은 가로 자리), 숨기면 같이 빠진다.
    // 무대 안에 둔다(대화창 상자는 스크롤 상자라 그 안에 넣으면 같이 스크롤된다). 칸 높이 % = 칸(틀) 높이 기준
    const glass = 'box-sizing:border-box;margin:0;background:rgba(14,16,24,.86);backdrop-filter:blur(3px);transition:transform .35s ease,opacity .35s ease';
    const hud = (col, statusTop, hide, padTop) => {
      const r = [];
      if (STATUS_PCT) {
        r.push(`.vnt-frame.vnt-full .vnt-hud-top{display:block;position:absolute;z-index:1;${statusTop};bottom:auto;height:${STATUS_PCT}%;${col};overflow:hidden;`
          + `padding:${padTop}px 18px 10px;border:1px solid rgba(255,255,255,.14);border-bottom-color:rgba(255,255,255,.08);color:#e6e6ee;font-size:13px;line-height:1.6;${glass}}`,
        `.vnt-frame.vnt-full.vnt-hidebox .vnt-hud-top{transform:${hide};opacity:0;pointer-events:none}`);
      }
      if (BUTTONS_PCT) {
        r.push(`.vnt-frame.vnt-full .vnt-hud-bot{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;position:absolute;z-index:1;top:auto;bottom:0;height:${BUTTONS_PCT}%;${col};`
          + `padding:10px 14px;border:1px solid rgba(255,255,255,.14);border-top-color:rgba(255,255,255,.08);${glass}}`,
        `.vnt-frame.vnt-full.vnt-hidebox .vnt-hud-bot{transform:${hide};opacity:0;pointer-events:none}`);
      }
      return r;
    };
    if (FULL_LAYOUT === 'bottom') { // 0.4: 아래 가운데 반투명 상자
      out.push(
        `.vnt-frame.vnt-full .vnt-box{position:absolute;left:0;right:0;bottom:18px;margin:0 auto;width:min(${BOX_W}px,94%);height:${BOX_H}%;flex:none;padding:10px 22px 14px;background:rgba(10,12,18,.74);border:1px solid rgba(255,255,255,.14);border-radius:12px;backdrop-filter:blur(3px);transition:transform .35s ease,opacity .35s ease}`,
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-box{transform:translateY(calc(100% + 30px));opacity:0;pointer-events:none}',
        `.vnt-frame.vnt-full .vnt-boxbtn{${tab};top:auto;left:50%;right:auto;bottom:calc(${BOX_H}% + 18px);transform:translateX(-50%);padding:5px 18px;border-bottom:0;border-radius:10px 10px 0 0;transition:bottom .35s ease}`,
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-boxbtn{bottom:0}',
      );
      return out.join('');
    }
    if (FULL_LAYOUT === 'center') { // 0.7 (UI 2, 유저 그림): 왼쪽 칸 인물1 · 가운데 대화창 · 오른쪽 칸 인물2, 배경은 칸 전체
      const side = (100 - SIDE_W) / 2; // 양옆 칸 폭(%)
      const pct = (n) => `${Math.round(n * 100) / 100}%`;
      const TAB_H = 28; // 대화창 위에 붙은 손잡이 탭 높이(px) — 그만큼 대화창을 내려 둔다
      const line = 'rgba(255,255,255,.14)';
      const col = `left:${pct(side)};right:auto;width:${SIDE_W}%`;
      const boxTop = STATUS_PCT ? `calc(${TAB_H}px + ${STATUS_PCT}%)` : `${TAB_H}px`;
      const boxBot = BUTTONS_PCT ? `${BUTTONS_PCT}%` : '0';
      // 숨기면 기둥(상태창 칸 · 대화창 · 단추 칸)이 같은 거리를 같이 내려간다 — 맨 위 상태창 칸은 제 높이만큼으론 칸 밖으로 안 빠지므로 화면 높이만큼
      const drop = 'translateY(110vh)';
      out.push(
        // 혼자면 인물1 자리(왼쪽 칸). 대화창을 내리면 인물이 가운데 쪽으로 모인다(혼자면 칸 가운데) — 다른 배치와 같은 자리
        `.vnt-frame.vnt-full .vnt-ch-c{left:${pct(side / 2)}}`,
        `.vnt-frame.vnt-full .vnt-ch-l{left:${pct(side / 2)}}`,
        `.vnt-frame.vnt-full .vnt-ch-r{left:${pct(100 - side / 2)}}`,
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-c{left:50%}',
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-l{left:28%}',
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-r{left:72%}',
        `.vnt-frame.vnt-full .vnt-box{position:absolute;top:${boxTop};bottom:${boxBot};${col};height:auto;margin:0;flex:none;box-sizing:border-box;`
          + `padding:14px 22px 16px;background:rgba(10,12,18,.78);border:0;border-left:1px solid ${line};border-right:1px solid ${line};border-top:1px solid ${line};border-radius:0;backdrop-filter:blur(3px);transition:transform .35s ease,opacity .35s ease}`,
        `.vnt-frame.vnt-full.vnt-hidebox .vnt-box{transform:${drop};opacity:0;pointer-events:none}`,
        ...hud(col, `top:${TAB_H}px`, drop, 12),
        // 손잡이: 대화창 위 가장자리 가운데에 붙은 탭. 누르면 대화창과 같이 내려가 칸 아래 끝에 남는다(bottom 배치의 숨긴 탭과 같은 모양)
        `.vnt-frame.vnt-full .vnt-boxbtn{${tab};top:0;bottom:auto;left:50%;right:auto;height:${TAB_H}px;box-sizing:border-box;transform:translateX(-50%);`
          + 'padding:0 18px;border-bottom:0;border-radius:10px 10px 0 0;transition:top .35s ease,transform .35s ease}',
        '.vnt-frame.vnt-full.vnt-hidebox .vnt-boxbtn{top:100%;transform:translate(-50%,-100%)}',
      );
      // 진단 줄은 왼쪽 칸 아래 구석 — 대화창 글을 안 가리게
      if (DEBUG) out.push(`.vnt-frame.vnt-full .vnt-debug{top:auto;bottom:8px;left:8px;right:auto;max-width:calc(${pct(side)} - 16px)}`);
      return out.join('');
    }
    // 0.5: 영역 분리 — 대화창은 세로 칸(위아래 꽉), 인물은 남은 무대 칸 안에서 가운데(둘이면 28%·72% 자리).
    // 배경은 칸 전체에 깔고 대화창은 반투명이라 이어져 보인다. 대화창을 빼면 인물이 칸 전체의 가운데로 옮겨 간다
    const right = FULL_LAYOUT === 'right';
    const room = `(100% - ${SIDE_W}% - ${SIDE_GAP}px)`; // 무대 칸 폭
    const from = right ? '0px' : `(${SIDE_W}% + ${SIDE_GAP}px)`; // 무대 칸 왼쪽 끝
    const at = (f) => `calc(${from} + ${room} * ${f})`;
    const col = `${right ? `right:${SIDE_GAP}px;left:auto` : `left:${SIDE_GAP}px;right:auto`};width:${SIDE_W}%`;
    const slide = right ? `translateX(calc(100% + ${SIDE_GAP}px + 24px))` : `translateX(calc(-100% - ${SIDE_GAP}px - 24px))`;
    const mid = (STATUS_PCT + 100 - BUTTONS_PCT) / 2; // 손잡이는 대화창(상태창 칸과 단추 칸 사이) 높이의 가운데
    out.push(
      `.vnt-frame.vnt-full .vnt-ch-c{left:${at(0.5)}}`,
      `.vnt-frame.vnt-full .vnt-ch-l{left:${at(0.28)}}`,
      `.vnt-frame.vnt-full .vnt-ch-r{left:${at(0.72)}}`,
      '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-c{left:50%}',
      '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-l{left:28%}',
      '.vnt-frame.vnt-full.vnt-hidebox .vnt-ch-r{left:72%}',
      `.vnt-frame.vnt-full .vnt-box{position:absolute;top:${STATUS_PCT ? `${STATUS_PCT}%` : '0'};bottom:${BUTTONS_PCT ? `${BUTTONS_PCT}%` : '0'};${col};height:auto;margin:0;flex:none;`
        + `padding:${STATUS_PCT ? '14px' : (right ? '44px' : '100px')} 22px 16px;background:rgba(10,12,18,.78);border:0;${right ? 'border-left' : 'border-right'}:1px solid rgba(255,255,255,.14);border-radius:0;backdrop-filter:blur(3px);transition:transform .35s ease,opacity .35s ease}`,
      `.vnt-frame.vnt-full.vnt-hidebox .vnt-box{transform:${slide};opacity:0;pointer-events:none}`,
      ...hud(col, 'top:0', slide, right ? 12 : 70), // left 배치는 왼쪽 위 장면 이름·[▭ 최소화]를 피해 상태창 글을 내려 둔다
      // 손잡이: 대화창의 안쪽 가장자리 바깥, 대화창 높이의 가운데. 세로쓰기
      `.vnt-frame.vnt-full .vnt-boxbtn{${tab};top:${mid}%;${right ? `left:auto;right:calc(${SIDE_W}% + ${SIDE_GAP}px)` : `right:auto;left:calc(${SIDE_W}% + ${SIDE_GAP}px)`};`
        + `transform:translateY(-50%);writing-mode:vertical-rl;padding:16px 7px;${right ? 'border-right:0;border-radius:10px 0 0 10px' : 'border-left:0;border-radius:0 10px 10px 0'};transition:${right ? 'right' : 'left'} .35s ease}`,
      `.vnt-frame.vnt-full.vnt-hidebox .vnt-boxbtn{${right ? 'right' : 'left'}:${SIDE_GAP}px}`,
    );
    // 진단 줄은 전체화면에서 무대 칸 아래 구석으로 — 대화창 글을 안 가리게
    if (DEBUG) {
      out.push(`.vnt-frame.vnt-full .vnt-debug{top:auto;bottom:8px;${right ? 'left:8px;right:auto' : 'right:8px;left:auto'};max-width:calc(100% - ${SIDE_W}% - ${SIDE_GAP}px - 60px)}`);
    }
    return out.join('');
  }
  const CSS_FULL = fullCss();

  // 0.8: 상태창 칸 · 패널 단추 칸의 내용 — 시험판은 가짜(자리와 생김새만 본다). 본 기능에선 심코어 상태창과 게임 패널 단추가 들어온다.
  // 칸을 끈 배치(bottom · 0%)면 안 그린다. 메시지 안 패널에선 CSS로 숨긴다(전체화면에서만 보인다). 단추는 눌러도 아무 일 없다
  const bar = (v) => `<span class="vnt-st-bar"><span style="width:${v}%"></span></span>`;
  const HUD_TOP_HTML = STATUS_PCT ? '<div class="vnt-hud-top">'
    + '<div class="vnt-st-h"><b>3주차 · 수요일</b><span>새벽 05:40 · 맑음</span></div>'
    + '<div class="vnt-st-r"><span class="vnt-st-k">💰 소지금</span><b>1,240 cr</b><span class="vnt-st-k">💳 이자</span><b>320 cr · 일요일</b></div>'
    + `<div class="vnt-st-r"><span class="vnt-st-k">🧪 아즈키</span>컨디션${bar(82)}82 · 포만${bar(64)}64</div>`
    + `<div class="vnt-st-r"><span class="vnt-st-k">🏭 생산</span>우유(메인) · 목표${bar(74)}74%</div>`
    + '<div class="vnt-st-r"><span class="vnt-st-k">📦 창고</span>우유 12 · 꿀 4 · 식수 30 · 연료 8</div>'
    + '<div class="vnt-st-r"><span class="vnt-st-k">⚡ 설비</span>전력 61% · 탱크 18°C</div>'
    + '<div class="vnt-st-r"><span class="vnt-st-k">📋 오늘</span>사료 입고 · 밭일</div>'
    + (DEBUG ? '<div class="vnt-st-cap">시험용 가짜 상태창 — 본 기능에선 심코어 상태창이 이 자리에</div>' : '')
    + '</div>' : '';
  const HUD_BOT_HTML = BUTTONS_PCT
    ? `<div class="vnt-hud-bot">${['📅 일정', '📒 장부', '📦 창고', '🏪 통신판매', '🍳 식단', '⏩ 빨리 가기'].map((b) => `<span class="vnt-pb">${b}</span>`).join('')}</div>`
    : '';
  const CSS_HUD = [
    ...(STATUS_PCT ? [
      '.vnt-hud-top{display:none}',
      '.vnt-st-h{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 6px;padding:0 0 6px;border-bottom:1px solid rgba(255,255,255,.12);font-size:14px}',
      '.vnt-st-h span{color:#a9a9c8;font-size:12px}',
      '.vnt-st-r{margin:3px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vnt-st-k{display:inline-block;min-width:78px;color:#a9a9c8;font-size:12px}',
      '.vnt-st-r b{margin-right:16px;color:#fff;font-weight:600}',
      '.vnt-st-bar{display:inline-block;width:56px;height:6px;margin:0 6px;vertical-align:middle;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden}',
      '.vnt-st-bar span{display:block;height:100%;background:#8fd18f}',
      ...(DEBUG ? ['.vnt-st-cap{margin-top:8px;color:#8a8aa6;font-size:11px}'] : []),
    ] : []),
    ...(BUTTONS_PCT ? [
      '.vnt-hud-bot{display:none}',
      '.vnt-pb{display:flex;align-items:center;justify-content:center;border-radius:8px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);color:#e8e8f0;font-size:13px;user-select:none}',
    ] : []),
  ].join('');

  function stageHtml(scenes) {
    const layers = scenes.map((s, i) => {
      const h = hue(s.name);
      const bg = s.bg
        ? `background-image:url({{raw::${s.bg}}})`
        : `background-image:linear-gradient(160deg,hsl(${h},45%,34%),hsl(${(h + 50) % 360},40%,13%))`;
      let figures = `<span class="vnt-chbox">${esc(s.name)}</span>`;
      if (s.chs.length) {
        const pos = s.chs.length === 1 ? ['c'] : ['l', 'r']; // 한 명이면 가운데, 둘이면 적은 순서대로 왼쪽·오른쪽
        figures = s.chs.map((c, k) => `<img class="vnt-ch vnt-ch-${pos[k]}" src="{{raw::${c}}}" alt="">`).join('');
      }
      return `<div class="vnt-layer vnt-l-${i}${i === 0 ? ' vnt-on' : ''}" style="${bg}">${figures}<span class="vnt-name">${DEBUG ? `${i + 1}. ` : ''}${esc(s.name)}</span></div>`;
    }).join('');
    return `<div class="vnt-stage">${layers}${HUD_TOP_HTML}${HUD_BOT_HTML}<span class="vnt-fs">${fs.on ? FS_LABEL.on : FS_LABEL.off}</span>`
      + `<span class="vnt-boxbtn">${fs.boxHidden ? BOX_LABEL.hidden : BOX_LABEL.shown}</span>`
      + (DEBUG ? '<span class="vnt-debug">VN 무대 시험 0.10 · 플러그인 응답 대기 — 권한(메인 화면 접근)을 허락했는지 확인</span>' : '')
      + '</div>';
  }

  // 0.9: 권한 없이 그림 바꾸기 — 마커 i가 대화창 위쪽 1/3쯤을 지나면 층 i가 나타난다(크롬 스크롤 구동 애니메이션, 크롬 159 실측 JS 판정과 24/24 같음).
  // 마커의 view-timeline을 timeline-scope로 틀까지 올려 무대의 층이 따른다. 뒤 층이 앞 층을 덮으므로 앞 층은 끌 필요가 없다.
  // 끝 장면도 판정선까지 올라오게 대화창 끝에 높이 2/3 빈칸. 못 쓰는 브라우저는 @supports가 거짓이라 첫 장면에 머문다
  // ⚠ 리수는 메시지 CSS를 화면 전체에 건다(.chattext) — 메시지마다 다른 값을 같은 선택자에 주면 나중 것이 앞 메시지를 덮는다.
  // 그래서 timeline-scope 목록은 늘 같은 길이(SWITCH_MAX)로 내고, 번호별 규칙은 어느 메시지가 내도 글자가 같다. 그 넘는 장면은 CSS로 안 바뀐다
  const SWITCH_MAX = 60;
  // 0.10: --vntg = 대사창 자체의 스크롤 타임라인(맨 위 예외). 목록 글자는 top_hold와 상관없이 늘 같다
  const SCOPE_RULE = `.vnt-frame{timeline-scope:--vntg,${Array.from({ length: SWITCH_MAX }, (_, i) => `--vnt${i}`).join(',')}}`;
  function switchCss(n) {
    if (SWITCH !== 'css' || n < 2) return '';
    const m = Math.min(n, SWITCH_MAX);
    const r = [SCOPE_RULE];
    for (let i = 0; i < m; i++) r.push(`.vnt-s-${i}{view-timeline-name:--vnt${i}}`);
    // 맨 위 예외: 층마다 둘째 애니메이션이 대사창 스크롤 0→TOP_HOLD px 동안 filter:opacity 0→1 — 투명도(마커 쪽)와 곱해져
    // 맨 위에선 어느 마커가 판정 구간에 있든 층 1부터 안 보인다(= 첫 그림). 내리면 원래 규칙대로
    for (let i = 1; i < m; i++) r.push(TOP_HOLD > 0
      ? `.vnt-l-${i}{animation:vnt-in linear both,vnt-hold linear both;animation-timeline:--vnt${i},--vntg;animation-range:cover 55% cover 70%,0px ${TOP_HOLD}px}`
      : `.vnt-l-${i}{animation:vnt-in linear both;animation-timeline:--vnt${i};animation-range:cover 55% cover 70%}`);
    r.push(`.vnt-box{container-type:size${TOP_HOLD > 0 ? ';scroll-timeline-name:--vntg' : ''}}`, '.vnt-box::after{content:"";display:block;height:66cqh}');
    const hold = TOP_HOLD > 0 ? '@keyframes vnt-hold{from{filter:opacity(0)}to{filter:opacity(1)}}' : '';
    return `@supports (animation-timeline: --x) {${r.join('')}}@keyframes vnt-in{from{opacity:0}to{opacity:1}}${hold}`;
  }

  function transform(content) {
    const scenes = [];
    // 지시문 하나 = 장면(층) 하나. 0.8까지는 같은 지시문을 한 층으로 묶었는데, CSS 전환은 마커마다 타임라인 이름이 하나여야 하고
    // 뒤 층이 앞 층을 덮는 방식이라 같은 장면으로 돌아가는 것도 새 층이어야 한다
    const mark = (spec) => {
      const [name, bg, ...rest] = spec.split('|');
      const i = scenes.length;
      scenes.push({ name: (name || '').trim() || '장면', bg: assetName(bg), chs: rest.map(assetName).filter(Boolean).slice(0, 2) });
      return `<span class="vnt-m vnt-s-${i}"></span>`;
    };
    // 지시문만 있는 줄은 다음 줄 앞에 붙인다 — 혼자 두면 빈 문단(<p>) 여백이 생긴다. 다음 줄이 태그면 그대로 둔다
    let body = content.replace(/^[ \t]*\[vn:([^\]\n]{1,160})\][ \t]*\n+(?=[^<\s])/gm, (_, spec) => mark(spec));
    body = body.replace(/\[vn:([^\]\n]{1,160})\]/g, (_, spec) => mark(spec)).replace(/^\s+/, '').replace(/\s+$/, '');
    if (!scenes.length) return content;
    const style = `<style>${CSS_COMMON}${CSS_HUD}${CSS_LAYOUT[LAYOUT]}${CSS_FULL}${switchCss(scenes.length)}</style>`;
    // 전체화면이 켜져 있으면 다시 그려진 패널도 처음부터 고정된 채(미연시 배치·대화창 숨김 그대로)로 나오게 한다(스트리밍 중 깜빡임 방지).
    // 지난 VN 메시지도 고정돼 나오지만 다음 순찰이 마지막 것만 남기고 숨긴다
    const pin = fs.on && fs.target ? ` style="${pinCss(fs.target)}"` : '';
    const fullCls = fs.on ? ` vnt-full${fs.boxHidden ? ' vnt-hidebox' : ''}` : '';
    // 무대와 대사창 상자를 한 틀에. 여는 줄·닫는 줄을 빈 줄로 떼어 두면 그 사이 글은 마크다운으로 읽히고
    // 브라우저는 <p>들을 상자 안에 넣는다(CommonMark: HTML 블록은 빈 줄에서 끝난다). 끝 표식은 마지막 문단 안에 —
    // 대사창을 끝까지 내렸는지 재는 자(플러그인은 scrollTop을 못 읽는다)
    return `<div class="vnt-frame vnt-${LAYOUT === 'overlay' ? 'overlay' : 'stacked'}${fullCls}"${pin}>${stageHtml(scenes)}${style}<div class="vnt-box"><span class="vnt-top"></span>\n\n`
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

  // ── 2. 장면 추적: 대사창 스크롤을 보고 판정선을 지난 마지막 마커의 장면으로 ──────────────────
  let doc = null;
  let mode = '준비 중';
  let clickOk = false;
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

  // 판정선 위로 지나간 마지막 마커의 장면 — 아직 첫 지시문 전이면 첫 장면
  function pickScene(mCls, mRects, line) {
    let scene = mCls.length ? sceneOf(mCls[0]) : 0;
    for (let i = 0; i < mCls.length; i++) if (mRects[i].top <= line) scene = sceneOf(mCls[i]);
    return scene;
  }
  // 판정선: 대사창의 위쪽 1/3. 단 칸 밑에 숨은 글이 그보다 짧으면 남은 만큼 내려온다 —
  // 안 그러면 끝 장면 지시문이 판정선까지 못 올라와 마지막 장면이 영영 안 뜬다(흉내 화면 1280×900 실측).
  const judgeLine = (topEdge, bottomEdge, contentBottom) =>
    Math.max(topEdge + (bottomEdge - topEdge) / 3, bottomEdge - Math.max(0, contentBottom - bottomEdge));

  function fsText() {
    if (!fs.on) return '';
    const t = fs.target;
    let s = ` · 전체화면 ${t ? `${Math.round(t.width)}×${Math.round(t.height)}` : '칸 못 잼'} · 다시 고정 ${fs.repins}`;
    if (fs.comp.x || fs.comp.y) s += ` · 갇힘 보정 ${Math.round(fs.comp.x)},${Math.round(fs.comp.y)}`;
    if (!fs.inputFound) s += ' · 입력창 못 찾음';
    if (fs.stripFound) s += ' · 조작줄 비킴';
    return s;
  }

  async function updateStage(stage, chatFound) {
    const frame = await stage.getParent();
    if (!frame) return;
    const area = await frame.querySelector(BOX_SEL); // 마커가 사는 곳 = 대사창
    if (!area) return;
    const [ar, marks, layers, dbg, end, topRuler] = await Promise.all([
      area.getBoundingClientRect(),
      area.querySelectorAll(MARK_SEL).then(list),
      stage.querySelectorAll(LAYER_SEL).then(list),
      stage.querySelector(DEBUG_SEL),
      area.querySelector(END_SEL),
      area.querySelector(TOP_SEL),
    ]);
    const [mRects, mCls, lCls, er, tr] = await Promise.all([
      Promise.all(marks.map((m) => m.getBoundingClientRect())),
      Promise.all(marks.map((m) => m.getClassName())),
      Promise.all(layers.map((l) => l.getClassName())),
      end ? end.getBoundingClientRect() : null,
      topRuler ? topRuler.getBoundingClientRect() : null,
    ]);
    const contentBottom = er ? er.bottom : ar.bottom;
    const line = judgeLine(ar.top, ar.bottom, contentBottom);
    const tail = `대사창 ${contentBottom > ar.bottom + 2 ? '↓ 더 있음' : '끝'}`;
    // 맨 위 예외(0.10): 내린 거리 = 대사창 위 − 맨 위 자(플러그인은 scrollTop을 못 읽는다). CSS가 0→TOP_HOLD에 걸쳐 넘기니 JS는 그 가운데서 넘긴다
    const scrolled = tr ? Math.max(0, Math.round(ar.top - tr.top)) : Infinity;
    const judged = pickScene(mCls, mRects, line);
    const first = mCls.length ? sceneOf(mCls[0]) : 0;
    const held = TOP_HOLD > 0 && scrolled < TOP_HOLD / 2 && judged !== first;
    const scene = held ? first : judged;
    // css 모드면 층은 CSS가 바꾼다 — 여기서 투명도를 건드리면 CSS 실기가 안 된다(진단 줄의 장면 번호는 판정선 비교용으로만)
    if (SWITCH === 'js') await Promise.all(layers.map((l, i) => l.setStyle('opacity', layerOf(lCls[i]) === scene ? '1' : '0')));
    if (dbg) {
      const sw = SWITCH === 'css' ? `전환 CSS(플러그인 쪽 지원 ${CSS_HERE}) · 판정선 장면` : '전환 JS · 장면';
      await dbg.setTextContent(`${mode} · ${LAYOUT_NAME[LAYOUT]} · 마커 ${marks.length} · ${sw} ${scene + 1}/${layers.length}${held ? ` (맨 위 예외 — 판정선은 ${judged + 1})` : ''} · ${tail}`
        + fsText() + (clickOk ? '' : ' · 클릭 못 받음') + (chatFound ? '' : ' · 채팅 상자 못 찾음'));
    }
  }

  // ── 3. 전체화면: 마지막 VN 메시지의 패널을 채팅 칸(입력창 위)에 고정 ──────────────────────
  // 리스바드 1.1.4: 입력창은 채팅 상자(.default-chat-screen, flex-col-reverse 스크롤 상자) 안에 있다 —
  // "입력창 고정"이면 sticky bottom-0. 그래서 채팅 상자에서 입력창 칸을 뺀 곳이 고정할 칸이다.
  let inputBox = null; // 채팅 상자의 바로 아래 자식 중 입력창을 품은 것 (한 번 찾아 두고, 사라지면 다시 찾는다)
  async function findInputBox(chatEl) {
    const ta = await chatEl.querySelector('.text-input-area');
    if (!ta) return null;
    let node = ta;
    for (let i = 0; i < 12; i++) {
      const p = await node.getParent();
      if (!p) return null;
      const cls = await p.getClassName();
      if (/(?:^|\s)default-chat-screen(?:\s|$)/.test(String(cls || ''))) return node;
      node = p;
    }
    return null;
  }
  async function measureTarget(chatEl) {
    if (!chatEl) return null;
    const c = await chatEl.getBoundingClientRect();
    if (!(c.width > 0 && c.height > 0)) return null;
    let bottom = c.bottom;
    if (!inputBox) inputBox = await findInputBox(chatEl);
    fs.inputFound = !!inputBox;
    if (inputBox) {
      let ir = null;
      try { ir = await inputBox.getBoundingClientRect(); } catch { inputBox = null; }
      if (ir && ir.height > 0 && ir.top > c.top + 80 && ir.top < c.bottom) bottom = ir.top;
      else if (ir && ir.height === 0) inputBox = null; // 다시 그려졌으면 다음 순찰에 다시 찾는다
    }
    // 0.10: 입력창 위 플러그인 패널(setChatPanel — 심코어 조작줄이 여기 산다: 다음 행동 칩 · 준비된 행동 · 갈림길)도 비켜 준다.
    // 리스바드 1.1.4: 채팅 상자의 자식이 입력창 칸 → 패널 묶음(sticky 아님) → 메시지 순서라 패널은 입력창 바로 위에 있다(채팅이 맨 아래일 때)
    fs.stripFound = false;
    let panels = [];
    try { panels = await chatEl.querySelectorAll('[data-plugin-chat-panel]').then(list); } catch { panels = []; }
    const prs = await Promise.all(panels.map(async (p) => { try { return await p.getBoundingClientRect(); } catch { return null; } }));
    for (const r of prs) if (r && r.height > 0 && r.top > c.top + 80 && r.top < bottom) { bottom = r.top; fs.stripFound = true; }
    return { left: c.left, top: c.top, width: c.width, height: Math.max(120, bottom - c.top) };
  }

  // 클래스는 리수가 붙이는 x-risu- 접두 꼴과 맨 꼴을 같이 — 어느 쪽 CSS가 살아 있든 맞게
  async function setCls(el, c, on) {
    for (const k of [`x-risu-${c}`, c]) {
      try { await (on ? el.addClass(k) : el.removeClass(k)); } catch { /* addClass가 없는 리수 */ }
    }
  }

  async function syncFull(chatEl) {
    const t = await measureTarget(chatEl);
    fs.target = t;
    if (!t) return;
    const frames = await doc.querySelectorAll(FRAME_SEL).then(list);
    if (!frames.length) return;
    const rects = await Promise.all(frames.map((f) => f.getBoundingClientRect()));
    // 리스바드는 최신 메시지를 문서 앞쪽에 둔다(flex-col-reverse) — 꺼져 있을 때 잰 순서를 쓴다
    const li = fs.newestFirst ? 0 : frames.length - 1;
    await Promise.all(frames.map(async (f, i) => {
      if (i !== li) {
        if (rects[i].height > 0) await f.setStyleAttribute('display:none'); // 지난 VN 메시지는 전체화면 동안 숨긴다
        return;
      }
      if (sameRect(rects[i], t)) return;
      await f.setStyleAttribute(pinCss(t));
      await setCls(f, 'vnt-full', true);
      if (fs.boxHidden) await setCls(f, 'vnt-hidebox', true);
      fs.repins++;
      // 고정이 화면이 아니라 어느 조상에 갇혔으면(그 조상 기준으로 놓인다) 어긋난 만큼 메워 한 번 더
      const r2 = await f.getBoundingClientRect();
      const dx = r2.left - t.left;
      const dy = r2.top - t.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
        fs.comp = { x: fs.comp.x + dx, y: fs.comp.y + dy };
        await f.setStyleAttribute(pinCss(t));
      }
    }));
  }

  async function toggleFull() {
    fs.on = !fs.on;
    fs.repins = 0;
    fs.comp = { x: 0, y: 0 };
    fs.boxHidden = false;
    const [frames, btns, boxBtns] = await Promise.all([
      doc.querySelectorAll(FRAME_SEL).then(list),
      doc.querySelectorAll(FS_SEL).then(list),
      doc.querySelectorAll(BOXBTN_SEL).then(list),
    ]);
    await Promise.all(frames.map(async (f) => {
      await setCls(f, 'vnt-full', fs.on); // 미연시 배치로 / 원래 배치로
      await setCls(f, 'vnt-hidebox', false);
      if (!fs.on) await f.setStyleAttribute(''); // 숨긴 것까지 전부 원래 자리로
    }));
    if (!fs.on) fs.target = null;
    await Promise.all([
      ...btns.map((b) => b.setTextContent(fs.on ? FS_LABEL.on : FS_LABEL.off)),
      ...boxBtns.map((b) => b.setTextContent(BOX_LABEL.shown)),
    ]);
    await update();
  }

  // 전체화면에서만: 대화창을 내려 배경·인물을 본다 / 다시 올린다
  async function toggleBox() {
    if (!fs.on) return;
    fs.boxHidden = !fs.boxHidden;
    const [frames, boxBtns] = await Promise.all([
      doc.querySelectorAll(FRAME_SEL).then(list),
      doc.querySelectorAll(BOXBTN_SEL).then(list),
    ]);
    await Promise.all([
      ...frames.map((f) => setCls(f, 'vnt-hidebox', fs.boxHidden)),
      ...boxBtns.map((b) => b.setTextContent(fs.boxHidden ? BOX_LABEL.hidden : BOX_LABEL.shown)),
    ]);
  }

  // 메인 화면 클릭은 target 없이 좌표만 온다 — 단추 자리와 대 본다(SimCore 클릭 조작과 같은 길)
  async function onClick(ev) {
    const x = Number(ev && ev.clientX);
    const y = Number(ev && ev.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const [fsBtns, boxBtns] = await Promise.all([
      doc.querySelectorAll(FS_SEL).then(list),
      doc.querySelectorAll(BOXBTN_SEL).then(list),
    ]);
    if (!fsBtns.length && !boxBtns.length) return;
    const [fsRects, boxRects] = await Promise.all([
      Promise.all(fsBtns.map((b) => b.getBoundingClientRect())),
      Promise.all(boxBtns.map((b) => b.getBoundingClientRect())), // 전체화면이 아니면 display:none이라 크기 0
    ]);
    const inside = (r) => r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    if (fsRects.some(inside)) await toggleFull();
    else if (boxRects.some(inside)) await toggleBox();
  }

  async function update() {
    if (busy) { dirty = true; return; }
    busy = true;
    try {
      if (!doc) return;
      const chatEl = await doc.querySelector('.default-chat-screen');
      if (fs.on) await syncFull(chatEl);
      const stages = await doc.querySelectorAll(STAGE_SEL).then(list);
      if (!stages.length) return;
      const chat = chatEl ? await chatEl.getBoundingClientRect() : { top: 0, bottom: await doc.clientHeight() };
      const rects = await Promise.all(stages.map((s) => s.getBoundingClientRect()));
      // 최신 메시지가 문서 앞에 오는지 — 전체화면이 꺼져 있고 보이는 무대가 둘 이상일 때만 잰다
      if (!fs.on && stages.length >= 2 && rects[0].height > 0 && rects[rects.length - 1].height > 0) {
        fs.newestFirst = rects[0].top >= rects[rects.length - 1].top;
      }
      const live = stages.filter((s, i) => rects[i].height > 0 && rects[i].bottom > chat.top && rects[i].top < chat.bottom);
      await Promise.all(live.map((s) => updateStage(s, !!chatEl)));
    } catch (e) {
      console.log(TAG, '갱신 오류', e && e.message);
    } finally {
      busy = false;
      if (dirty) { dirty = false; setTimeout(update, 0); }
    }
  }
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = null; update(); }, 80); };

  // ── 4. 시작: 메인 화면 권한 → 스크롤 이벤트(되면) 아니면 폴링 · 클릭 ─────────────────────
  try { doc = await Risuai.getRootDocument(); } catch { doc = null; }
  if (!doc) {
    console.log(TAG, '메인 화면 권한이 없다 — 리수 설정 → 플러그인 → 이 플러그인 줄의 방패 아이콘으로 권한을 초기화한 뒤 다시');
    return;
  }
  // 0.10: 가짜 조작줄 — 심코어 조작줄(setChatPanel)과 같은 자리(입력창 바로 위)에 뜬다. 전체화면 아래 끝이 이 줄 위에서 멈추는지 본다
  if (STRIP) {
    try {
      await Risuai.setChatPanel('<div style="font-size:12px;opacity:.85">🧪 VN 시험 0.10 · 가짜 조작줄 — 전체화면 아래 끝이 이 줄 위에서 멈춰야 한다 (플러그인 설정 strip=off로 끈다)</div>', { id: 'vnt-strip' });
      try { await Risuai.onUnload(() => Risuai.setChatPanel(null, { id: 'vnt-strip' })); } catch { /* onUnload가 없는 리수 */ }
    } catch (e) { console.log(TAG, '가짜 조작줄을 못 띄움', e && e.message); }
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
  let clickChain = Promise.resolve();
  try {
    // 클릭은 하나씩 차례로 — 앞 클릭의 토글이 끝나기 전에 다음 클릭이 상태를 읽으면 두 번 뒤집힌다
    await doc.addEventListener('click', (ev) => {
      clickChain = clickChain.then(() => onClick(ev)).catch((e) => console.log(TAG, '클릭 오류', e && e.message));
      return clickChain;
    }, true);
    clickOk = true;
  } catch (e) {
    console.log(TAG, '클릭을 못 받는다', e && e.message);
  }
  setInterval(() => { if (fs.on) schedule(); }, 200); // 전체화면 동안: 새 메시지·다시 그리기·창 크기 변화를 따라간다
  console.log(TAG, '시작 —', mode, '·', LAYOUT, '· 무대', `${STAGE_PCT}%`, '· 전체화면', FULL_LAYOUT);
  update();
})();
