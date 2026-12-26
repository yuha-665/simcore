// 라이브 연출 시안 만들기 — 진짜 vn.js · streamview.js가 만든 방송 틀에 후원 연출만 얹는다. node 바이오로이드/시안/라이브-연출-시안.js → 라이브-연출-시안.html
// 봇에는 아직 안 들어간다. 인물과 배경은 이 PC의 nai/가이드 연습 그림(옷 입은 로제 · 비올라)을 상대 경로로 부르고, 없으면 자리 그림이 나온다.
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../..');
const vn = require(root + '/core/vn.js'), A = require(root + '/core/assets.js'), S = JSON.parse(fs.readFileSync(root + '/바이오로이드/바이오로이드-스키마.json', 'utf8')), { C } = require(root + '/바이오로이드/skin.js');
const NAMES = { rose: '로제', viola: '비올라', lily: '릴리' }, PIC = '../../../nai/가이드 연습 그림/';
S.assets = { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: Object.keys(NAMES) }, { id: 'emo', values: ['default', 'smile'] }] }] };
S.vn.names = NAMES;
const say = (img, t) => `<img="${img}">\n\n“${t}”`;
const TEXT = [
  say('rose.default', '안녕하세요, 오늘도 와 주셨네요. 난로 앞이라 오늘은 좀 따뜻해요.'), '로제가 카메라 각도를 고쳐 잡고 소파에 앉았다.',
  say('viola.default', '오늘은 질문을 받을게요. 아무거나 물어봐 주세요.'), '비올라가 찻잔을 내려놓고 화면을 들여다봤다.',
  say('rose.default', '어, 밤샘농부 님. 고마워요. 님도 오늘 고생 많으셨어요.'), '로제가 작게 손을 흔들었다.',
  say('viola.default', '조합원3 님은 오븐 값을 보태 주셨네요. 조금씩 차고 있어요.'), '둘은 화면 아래의 목표 막대를 나란히 내려다봤다.',
  say('rose.default', '…잠깐만요. 이거 진짜예요? 비올라, 이거 봐요!'), '로제가 소파에서 벌떡 일어났다.',
  say('lily.default', '무슨 일이에요? …어, 저도 나와요?'), '셋이 소파에 나란히 앉았다.',
  say('rose.default', '오, 오백이요?! 저 지금 잘못 본 거 아니죠?'), '채팅창이 한꺼번에 터졌다.',
  say('rose.default', '우리 진짜 오븐 사요! 첫 빵은 여러분 몫이에요.'), '셋은 카메라를 향해 나란히 손을 흔들었다.',
].join('\n\n');
const names = ['rose.default', 'rose.smile', 'viola.default', 'viola.smile', 'lily.default', 'lily.smile', 'bg.lounge'];   // 릴리 = 셋째 자리. 옷 입은 그림이 둘뿐이라 로제 그림의 색만 돌려 쓴다
const src = (n) => /^lily/.test(n) ? `${src(n.replace('lily', 'rose'))}#lily` : encodeURI(PIC + ({ 'bg.lounge': 'bg.home.webp', 'rose.default': 'rose.default.png', 'rose.smile': 'rose.smile.png' }[n] || `${n}.webp`));
const words = { place: 'lounge', time: 'night', weather: 'clear' };
function frame(full) {
  const r = vn.renderVnMessage(TEXT, {
    cfg: vn.vnConfig(S), n: 1, assetSet: A.assetNameSet(names), picks: new Map(), packs: S.assets.packs, startWords: words, startPlace: '휴게실', endWords: words, endPlace: '휴게실', prevChars: [], statusHtml: '', statusTop: false,
    buttons: [{ icon: '📟', label: '태블릿' }, { icon: '🌙', label: '하루 마감' }, { icon: '⏹', label: '방송 끝내기' }], fs: full ? { paged: true, center: false } : null, fsOk: true, at: { i: 0, age: 99999 },
    cast: { live: { title: '저녁 방송', host: '로제', with: '비올라 · 릴리', topic: '질문 받기', sub: '', viewers: 128, from: 1 }, chat: [], tools: true, post: true },
  });
  const [head, tail] = [r.html.slice(0, r.html.indexOf('<span class="sim-vn-top"></span>')), r.html.slice(r.html.indexOf('<span class="sim-vn-top"></span>'))];
  return head.replace(/(<div class="sim-vn-bg"[^>]*><\/div>)/g, '$1<div class="cfx-rays"></div>')
    + tail.replace(/<div class="sim-vn-inline">[\s\S]*?<\/div>/g, '').split(/\n\n+/).map((x) => (/^\s*<\/?(div|span)/.test(x) ? x : `<p${/^\s*“/.test(x) ? ' class="cfx-say"' : ''}>${x.trim()}</p>`)).join('\n');
}
const fill = (h) => h.replace(/\{\{raw::([^}]+)\}\}/g, (_, n) => src(n));

const CSS = `
html,body{margin:0;height:100%;background:#1b1f2a;color:${C.ink};font:16px/1.7 "Malgun Gothic",system-ui,sans-serif}body.msg{padding:14px;box-sizing:border-box}p{margin:.8em 0;color:${C.tell}}.cfx-say{color:${C.say}!important}
.sim-vn-live .sim-vn-layer{--simvn-on:0!important;--simvn-see:hidden!important}.sim-vn-live .sim-vn-layer.sim-vn-lon{--simvn-on:1!important;--simvn-see:visible!important}
.sim-vn-frame.sim-vn-full{position:fixed!important;top:0;left:0;width:100vw;height:100vh}
.sim-vn-live .sim-cast-low{bottom:29px!important}body.msg .sim-cast-ft{margin-top:-9px}
.sim-cast-chat{transition:top .45s ease}
.cfx{--p:1;position:absolute;inset:7px;z-index:3;overflow:hidden;border-radius:8px;pointer-events:none;color-scheme:only dark;color:#fff;line-height:1.4}
.cfx *{box-sizing:border-box}
/* 후원 카드 — 작은 · 중간. 이름표 바로 위, 왼쪽에서 들어온다 */
.cfx-card{position:absolute;left:0;bottom:84px;min-width:300px;max-width:min(52%,560px);padding:12px 26px 12px 18px;border-radius:0 14px 14px 0;font-size:17px;animation:cfx-in .5s cubic-bezier(.2,1.2,.4,1) both,cfx-out .4s ease-in var(--stay,4s) both;text-shadow:0 1px 3px rgba(0,0,0,.6)}
.cfx-card b{font-weight:700}.cfx-card em{font-style:normal;font-weight:800;font-variant-numeric:tabular-nums}.cfx-card q{display:block;quotes:none;overflow-wrap:anywhere}
.cfx-s{background:linear-gradient(100deg,rgba(20,58,140,.96),rgba(13,34,84,.92));box-shadow:inset 4px 0 0 #7fb0ff,0 6px 22px rgba(0,0,0,.4)}.cfx-s em{margin-left:10px;color:#bcd6ff}
.cfx-m{padding:0;overflow:hidden;min-width:380px;background:rgba(46,28,6,.95);box-shadow:inset 0 0 0 1px #d9ab4c,0 8px 30px rgba(0,0,0,.5)}
.cfx-m .cfx-hd{position:relative;display:flex;align-items:center;gap:12px;padding:10px 22px 10px 16px;background:linear-gradient(100deg,#8a5a10,#d49a2c 70%,#f0c05a);overflow:hidden}.cfx-m .cfx-hd em{margin-left:auto;font-size:27px;line-height:1.2}.cfx-m q{padding:10px 22px 13px 18px;font-size:18px}
.cfx-hd::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:34%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.6),transparent);animation:cfx-sheen 1.1s ease-in-out .45s 2 both}
.cfx-coin{flex:none;width:30px;height:30px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3c4,#ffcf5a 45%,#b9780f);box-shadow:inset 0 0 0 3px rgba(150,90,5,.55);animation:cfx-flip .7s ease-out 2 both}
/* 큰 후원 — 가슴께를 가로지르는 띠. 얼굴은 안 가린다 */
.cfx-l{position:absolute;left:0;right:0;bottom:15%;padding:16px 24px 20px;text-align:center;background:linear-gradient(90deg,rgba(90,8,30,0),rgba(122,14,42,.94) 18%,rgba(160,22,52,.96) 50%,rgba(122,14,42,.94) 82%,rgba(90,8,30,0));animation:cfx-open .5s cubic-bezier(.2,.9,.3,1) both,cfx-fade .5s ease-in var(--stay,6s) both}
.cfx-l::before,.cfx-l::after{content:"";position:absolute;left:0;right:0;height:3px;background:linear-gradient(90deg,transparent,#ffd98a 25%,#fff3cf 50%,#ffd98a 75%,transparent)}.cfx-l::before{top:0}.cfx-l::after{bottom:0}
.cfx-l>*{animation:cfx-up .45s ease-out .25s both}.cfx-l b{display:block;font-size:20px}.cfx-l em{display:block;font-style:normal;font-weight:900;font-size:62px;line-height:1.1;font-variant-numeric:tabular-nums;color:#ffe7a8;text-shadow:0 2px 0 #7a4a00,0 0 26px rgba(255,200,90,.7);animation:cfx-stamp .5s cubic-bezier(.2,1.6,.4,1) .3s both}.cfx-l q{display:block;quotes:none;font-size:21px;animation-delay:.7s}
.sim-cast-ft{transition:opacity .3s}.sim-vn-live:has(.cfx-l,.cfx-cur,.cfx-end,.cfx-x,.cfx-ed) .sim-cast-ft{opacity:0}.sim-cast-chat,.sim-vn-menu{transition:opacity .15s}.sim-vn-live:has(.cfx-x,.cfx-ed) :is(.sim-cast-chat,.sim-vn-menu){opacity:0}
.cfx-goalup{background:linear-gradient(90deg,transparent,rgba(12,74,84,.95) 20%,rgba(20,112,118,.97) 50%,rgba(12,74,84,.95) 80%,transparent)}.cfx-goalup em{font-size:46px}
/* 빛살 · 색종이 · 동전 · 테두리 */
.cfx-rays{position:absolute;inset:-30%;opacity:0;pointer-events:none;background:repeating-conic-gradient(from 0deg at 50% 52%,rgba(255,214,120,.5) 0 7deg,transparent 7deg 18deg);mask-image:radial-gradient(closest-side,#000 20%,transparent 92%);transition:opacity .6s ease}.cfx-hot .cfx-rays{opacity:calc(.75*var(--p,1));animation:cfx-spin 26s linear infinite}
.cfx-dark{position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,transparent 30%,rgba(4,6,20,.62));opacity:0;transition:opacity .5s}.cfx-hot .cfx-dark{opacity:1}
.sim-vn-stage{transition:box-shadow .5s ease}.sim-vn-stage.cfx-hot{box-shadow:0 0 0 2px #ffd98a,0 0 46px 6px rgba(255,186,70,.6)}
.cfx-l,.cfx-card,.cfx-pins{z-index:2}.cfx-bit{position:absolute;top:-4%;width:11px;height:17px;animation:cfx-fall linear both}.cfx-spark{position:absolute;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3c4,#ffcf5a 45%,#b9780f);animation:cfx-burst .95s cubic-bezier(.15,.7,.5,1) both}
/* 인물 반응 — 그림은 표정을 바꾸고 톡 튄다. 머리 옆에 기호 하나 */
.sim-vn-ch.cfx-hop{animation:cfx-hop .62s ease-in-out both}.sim-vn-ch.cfx-hop2{animation:cfx-hop .5s ease-in-out 3 both}
.cfx-mark{position:absolute;font-weight:900;font-size:clamp(34px,4.6vw,76px);line-height:1;color:#ffe9b0;-webkit-text-stroke:2px #5a3300;paint-order:stroke fill;text-shadow:0 0 18px rgba(255,205,90,.8);animation:cfx-mark 2.6s cubic-bezier(.2,1.4,.4,1) both}.cfx-mark.cfx-pink{color:#ff9cc0;-webkit-text-stroke-color:#6a1136;text-shadow:0 0 18px rgba(255,110,160,.8)}
/* 떠오르는 반응 */
.cfx-rise{position:absolute;bottom:34px;right:0;font-size:30px;font-weight:800;line-height:1;color:#ffdf9e;text-shadow:0 2px 6px rgba(0,0,0,.6);animation:cfx-rise 3s ease-out both}
/* 대박 후원 — 컷인(눈매 띠) · 화면 찢기. 크기는 방송 화면을 기준으로(cq) */
.cfx{container-type:size}.cfx-x{position:absolute;inset:0;z-index:5;overflow:hidden}.cfx-x .q{position:absolute;inset:0}.cfx-x:not(.soft) .q{animation:cfx-quake .4s linear .27s 2}
:is(.cfx-x,.cfx-ed) img.fc{position:absolute;left:var(--x);top:var(--y);width:var(--w);max-width:none;height:auto;transform:translate(calc(var(--fx)*-1),calc(var(--fy)*-1))}
.cfx-x .bk{position:absolute;inset:0;background:radial-gradient(circle at var(--cx,38%) 50%,#f03a5f,#a5123a 42%,#2b0411 88%);overflow:hidden}.cfx-x .bk::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,#19020a 32%,transparent 36%) 0 0/2.6cqh 2.6cqh;mask-image:linear-gradient(115deg,#000,transparent 34%,transparent 62%,#000);opacity:.55}
.cfx-x .bk::after,.cfx-c .ln{content:"";position:absolute;inset:-40%;background:repeating-conic-gradient(from 0deg at 45% 50%,rgba(255,255,255,.34) 0 .45deg,transparent .45deg 4.1deg,rgba(20,0,8,.6) 4.1deg 5.3deg,transparent 5.3deg 8.7deg,rgba(255,226,150,.4) 8.7deg 9deg,transparent 9deg 13deg);mask-image:radial-gradient(circle at 45% 50%,transparent 17%,#000 44%);animation:cfx-jit .21s steps(1) infinite}
.cfx-x .hf{position:absolute;inset:0;filter:drop-shadow(0 .8cqh 1.6cqh rgba(0,0,0,.75))}.cfx-x .hf>*{position:absolute;inset:0}.cfx-x .pp{background:linear-gradient(170deg,#fffdf6,#d9d2c4)}.cfx-x .hf .sim-vn-layer{z-index:auto}
.cfx-x .up{animation:cfx-tup var(--t) both}.cfx-x .dn{animation:cfx-tdn var(--t) both}.cfx-t{--t:4.5s;animation:cfx-fade .2s 4.3s both}
.cfx-t .gp,.cfx-t .cl{position:absolute;inset:0}.cfx-t .gp{background:#fff}.cfx-x .c1 .bk{background:radial-gradient(circle at var(--cx) 50%,#5c93ff,#1d3f9c 42%,#070d26 88%)}.cfx-x .c2 .bk{background:radial-gradient(circle at var(--cx) 50%,#ffd35c,#c0701a 42%,#2b1203 88%)}.cfx-t .c1 .fw{--fr:-30%}.cfx-t .c2 .fw{--fr:30%}
.cfx-t .fw{position:absolute;inset:0;filter:drop-shadow(.42cqh 0 0 #fff) drop-shadow(-.42cqh 0 0 #fff) drop-shadow(0 -.42cqh 0 #fff) drop-shadow(1.6cqh 1.2cqh 0 rgba(20,0,8,.75));animation:cfx-slam .34s cubic-bezier(.1,.9,.3,1) var(--in,.42s) both,cfx-push 3.6s linear .76s both}
.cfx-fl{position:absolute;inset:0;background:#fff;opacity:0;animation:cfx-flash .3s ease-out .24s}.soft .cfx-fl{display:none}
.cfx-t .cfx-tx{animation:cfx-br2 .22s cubic-bezier(.7,0,1,.6) 3.62s forwards;translate:0 -50%;transform:none;rotate:-5deg}.cfx-tx{position:absolute;right:5%;top:50%;max-width:54%;transform:translateY(-50%) rotate(-5deg);text-align:right;color:#fff}.cfx-tx>*{display:block;width:fit-content;margin-left:auto}
.cfx-tx b{padding:.5cqh 2.4cqh;background:#12060b;clip-path:polygon(3% 0,100% 0,97% 100%,0 100%);font-size:max(14px,min(4cqh,4cqw));animation:cfx-tag .25s ease-out .95s both}
.cfx-tx em{margin-top:-.6cqh;font:italic 400 min(25cqh,19cqw)/1.02 Impact,"Arial Black","Malgun Gothic",sans-serif;letter-spacing:-.01em;padding-right:.05em;color:#ffe27a;-webkit-text-stroke:1.5cqh #12060b;paint-order:stroke fill;filter:drop-shadow(.9cqh .9cqh 0 #d81e46);animation:cfx-stomp .3s cubic-bezier(.3,0,.2,1) 1.1s both}
.cfx-tx q{quotes:none;margin-top:1.2cqh;padding:.7cqh 2.4cqh;background:#fff;color:#12060b;font-weight:700;font-size:max(13px,min(3.3cqh,3.6cqw));clip-path:polygon(0 0,99% 0,100% 100%,2% 100%);animation:cfx-tag .25s ease-out 1.5s both}
.cfx-sh{position:absolute;left:45%;top:50%;width:var(--s);height:var(--s);background:var(--c);clip-path:polygon(50% 0,100% 82%,12% 100%);animation:cfx-shard .75s cubic-bezier(.1,.7,.3,1) var(--d) both}
@container (max-aspect-ratio:115/100){.cfx-t .cfx-tx{top:auto;bottom:7%;translate:none}.cfx-t.k1 img.fc{left:44%;top:43%}}
.cfx-t:is(.k2,.k3) .cfx-tx{top:auto;bottom:4%;translate:none}.cfx-t:is(.k2,.k3) .cfx-tx em,.cfx-c.k3 .cfx-tx em{font-size:min(20cqh,17cqw)}
img[src*="#lily"]{filter:hue-rotate(22deg) saturate(1.1)}
/* 컷인 */
.cfx-c .dk{position:absolute;inset:0;background:rgba(6,3,14,.8);animation:cfx-show .15s both}.cfx-c .ln{inset:-20% -40%;background:repeating-linear-gradient(174deg,transparent 0 2.2cqh,rgba(255,255,255,.2) 2.2cqh 2.5cqh,transparent 2.5cqh 6.3cqh,rgba(240,58,95,.35) 6.3cqh 7cqh,transparent 7cqh 11cqh);mask-image:none;animation:cfx-run .3s linear infinite}
.cfx-c .bd{position:absolute;left:-2%;right:-2%;top:var(--bt);height:var(--bh);background:#fff;clip-path:polygon(0 22%,100% 0,100% 78%,0 100%);animation:cfx-bl .26s cubic-bezier(.1,.8,.3,1) var(--in) both,cfx-br2 .24s cubic-bezier(.7,0,1,.6) 3.45s forwards}.cfx-c .bd.r{animation:cfx-br .26s cubic-bezier(.1,.8,.3,1) var(--in) both,cfx-bl2 .24s cubic-bezier(.7,0,1,.6) 3.45s forwards}
.cfx-c .bi{position:absolute;inset:1cqh 0;overflow:hidden;clip-path:polygon(0 22%,100% 0,100% 78%,0 100%);background:linear-gradient(100deg,#f03a5f,#8a0d2c 70%,#3a0515)}.cfx-c .c2 .bi{background:linear-gradient(100deg,#ffd35c,#c0701a 70%,#3a1a05)}.cfx-c .r .bi{background:linear-gradient(260deg,#5c93ff,#1d3f9c 70%,#0b1939)}.cfx-c .bi::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(172deg,transparent 0 1.7cqh,rgba(255,255,255,.28) 1.7cqh 2cqh,transparent 2cqh 5.1cqh);animation:cfx-run .24s linear infinite}
.cfx-c .fw{position:absolute;inset:0;animation:cfx-pan 3.4s cubic-bezier(.05,.75,.3,1) .15s both}.cfx-c .r .fw{animation-name:cfx-pan2}
.cfx-c .cfx-tx{top:auto;bottom:5%;transform:rotate(-5deg);animation:cfx-fade .18s 3.4s both}.cfx-c{animation:cfx-fade .2s 3.6s both}.cfx-c .cfx-fl{animation-delay:.1s}
@keyframes cfx-jit{0%{transform:rotate(0)}33%{transform:rotate(2.3deg)}66%{transform:rotate(-1.9deg)}}@keyframes cfx-run{to{transform:translateX(9%)}}
@keyframes cfx-tup{0%,5%{transform:none;animation-timing-function:cubic-bezier(.1,.8,.3,1)}12%{transform:translate(-3%,-43%) rotate(-3.5deg)}16%{transform:translate(-2%,-39%) rotate(-2.6deg);animation-timing-function:linear}86%{transform:translate(-2.6%,-42%) rotate(-3deg);animation-timing-function:cubic-bezier(.7,0,1,.5)}92%,100%{transform:none}}
@keyframes cfx-tdn{0%,5%{transform:none;animation-timing-function:cubic-bezier(.1,.8,.3,1)}12%{transform:translate(3%,43%) rotate(-3deg)}16%{transform:translate(2%,39%) rotate(-2.2deg);animation-timing-function:linear}86%{transform:translate(2.6%,42%) rotate(-2.6deg);animation-timing-function:cubic-bezier(.7,0,1,.5)}92%,100%{transform:none}}
@keyframes cfx-slam{from{opacity:0;transform:translateX(var(--fr,26%)) scale(1.5)}}@keyframes cfx-push{to{transform:scale(1.07)}}@keyframes cfx-flash{0%{opacity:.9}100%{opacity:0}}@keyframes cfx-tag{from{opacity:0;transform:translateX(40%)}}@keyframes cfx-stomp{0%{opacity:0;transform:scale(3.2)}70%{opacity:1;transform:scale(.94)}100%{transform:none}}@keyframes cfx-shard{from{transform:scale(.2)}to{transform:translate(var(--dx),var(--dy)) rotate(var(--r));opacity:0}}
@keyframes cfx-bl{from{transform:translateX(-110%)}}@keyframes cfx-br{from{transform:translateX(110%)}}@keyframes cfx-bl2{to{transform:translateX(-110%)}}@keyframes cfx-br2{to{transform:translateX(110%)}}@keyframes cfx-pan{from{transform:translateX(-22%)}to{transform:translateX(2%)}}@keyframes cfx-pan2{from{transform:translateX(22%)}to{transform:translateX(-2%)}}
.cfx-pin.k-x{background:linear-gradient(100deg,#12060b,#a5123a 60%,#f03a5f);box-shadow:inset 0 0 0 1.5px #ffe27a}.cfx-pin.k-x em{color:#ffe27a}.sim-cast-g.cfx-gx .sim-cast-tx{border-color:#ffe27a;background:linear-gradient(100deg,#12060b,#a5123a)}
/* 목표 달성 — 엔딩 컷신 */
.cfx-ed{position:absolute;inset:0;z-index:6;overflow:hidden;color:#fff;animation:cfx-fade .45s ease-in 11.75s both}.cfx-ed i{font-style:normal}
.cfx-ed .sky{position:absolute;inset:0;background:#0a0f26;animation:cfx-show .7s ease-out .35s both}.cfx-ed .eb{position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(1.1cqh) brightness(.6) saturate(1.3);animation:cfx-dolly 12s linear both}.cfx-ed .wm{position:absolute;inset:0;background:radial-gradient(90% 70% at 50% 108%,rgba(255,176,84,.75),transparent 72%),linear-gradient(rgba(14,18,62,.74),rgba(70,26,70,.42) 60%,rgba(120,50,40,.2))}
.cfx-ed .ba{position:absolute;left:0;right:0;height:9.5cqh;background:#04050c}.cfx-ed .ba.t{top:0;animation:cfx-bat .6s cubic-bezier(.2,.8,.2,1) .4s both}.cfx-ed .ba.b{bottom:0;animation:cfx-bab .6s cubic-bezier(.2,.8,.2,1) .4s both}
.cfx-ed .cm{position:absolute;left:50%;bottom:-3%;width:1.6cqh;height:22cqh;margin-left:-.8cqh;border-radius:9cqh;background:linear-gradient(#fff,#ffd36b 25%,transparent);box-shadow:0 -1cqh 4cqh .6cqh rgba(255,214,120,.8);animation:cfx-comet .78s cubic-bezier(.3,0,.5,1) both}
.cfx-ed .wt{position:absolute;inset:0;background:radial-gradient(circle at 50% 34%,#fff,rgba(255,226,160,.75) 40%,rgba(255,210,120,0) 78%);opacity:0;animation:cfx-boom .8s ease-out .72s}
.cfx-ed .ry{position:absolute;left:50%;top:50%;width:190cqmax;height:190cqmax;margin:-95cqmax 0 0 -95cqmax;background:repeating-conic-gradient(rgba(255,222,140,.42) 0 5deg,transparent 5deg 15deg);mask-image:radial-gradient(closest-side,transparent 5%,#000 17%,rgba(0,0,0,.5) 34%,transparent 62%);animation:cfx-spin 40s linear infinite,cfx-show .8s .85s both,cfx-fade .6s 3.6s forwards}.cfx-ed .ry.b{animation:cfx-spin 40s linear infinite,cfx-show .9s 9.3s both}
.cfx-ed .fk::before{content:"";position:absolute;inset:4%;background:repeating-conic-gradient(from 4deg,currentColor 0 1.5deg,transparent 1.5deg 15deg);mask-image:radial-gradient(closest-side,transparent 30%,rgba(0,0,0,.85) 82%,transparent 97%);animation:cfx-fade .9s ease-in calc(var(--d) + .5s) both}
.cfx-ed .fin.k3 img{height:74%}.cfx-ed .fin img[src*="#lily"]{filter:hue-rotate(22deg) saturate(1.1) drop-shadow(0 0 1.6cqh rgba(255,206,120,.75))}
.cfx-ed .fk{position:absolute;width:var(--s);height:var(--s);margin:calc(var(--s)/-2) 0 0 calc(var(--s)/-2);filter:drop-shadow(0 0 1cqh rgba(255,220,150,.7));animation:cfx-fk 1.9s cubic-bezier(.08,.75,.25,1) var(--d) both}
.cfx-ed .pt{position:absolute;top:-6%;width:var(--s);height:calc(var(--s)*.72);border-radius:100% 0 100% 0;background:var(--c);opacity:.85;animation:cfx-petal var(--t) linear var(--d) both}
.cfx-ed .tt{position:absolute;left:0;right:0;top:50%;text-align:center;translate:0 -50%;animation:cfx-fade .6s ease-in 3.6s both}.cfx-ed .tt span{display:block;font-size:max(13px,min(3.4cqh,3.8cqw));letter-spacing:.34em;text-indent:.34em;color:#ffe9b8;animation:cfx-show .8s 1.1s both}.cfx-ed .tt span:last-child{letter-spacing:.12em;text-indent:.12em;animation-delay:2.2s}
.cfx-ed h4{margin:1.4cqh 0;font:700 min(13.5cqh,11.4cqw)/1.15 "Noto Serif KR","Nanum Myeongjo",Batang,serif;filter:drop-shadow(0 0 2.6cqh rgba(255,196,90,.75)) drop-shadow(0 .5cqh .3cqh rgba(0,0,0,.6))}.cfx-ed h4 i{display:inline-block;background:linear-gradient(#fffbe9,#ffe08a 48%,#e09a2c 52%,#fff0bd);-webkit-background-clip:text;background-clip:text;color:transparent;animation:cfx-letter .7s cubic-bezier(.2,1,.3,1) calc(1.15s + var(--i)*.09s) both}
.cfx-ed hr{width:min(56%,70cqh);height:2px;margin:1.8cqh auto;border:0;background:linear-gradient(90deg,transparent,#ffe08a,transparent);animation:cfx-hr .9s cubic-bezier(.2,.8,.2,1) 1.7s both}
.cfx-ed .cr{position:absolute;right:5%;width:39%;top:9.5cqh;bottom:9.5cqh;overflow:hidden;mask-image:linear-gradient(transparent,#000 14%,#000 84%,transparent);font-size:max(13px,min(3.5cqh,3.5cqw))}.cfx-ed .cr>div{position:absolute;left:0;right:0;top:100%;animation:cfx-roll 5.6s linear 3.9s both}.cfx-ed .cr p{display:flex;gap:1.2em;margin:0 0 1.5cqh;color:#fff}.cfx-ed .cr p span{flex:1;text-align:right;color:#d9cfe6}.cfx-ed .cr p b{flex:1}.cfx-ed .cr p.all{justify-content:center;font-weight:700}.cfx-ed h5{margin:4.4cqh 0 1.8cqh;text-align:center;font-size:.92em;font-weight:600;letter-spacing:.1em;color:#ffe08a}
.cfx-ed .ph{position:absolute;margin:0;left:var(--l);top:var(--tp);width:38cqh;padding:1.7cqh 1.7cqh 0;background:linear-gradient(170deg,#fffdf6,#ece4d4);box-shadow:0 1.6cqh 3.6cqh rgba(0,0,0,.6);animation:cfx-toss .6s cubic-bezier(.15,.9,.3,1) var(--d) both,cfx-lift .6s cubic-bezier(.6,0,.9,.5) var(--o) forwards}.cfx-ed .ph .in{position:relative;display:block;height:39cqh;overflow:hidden;background:#333}.cfx-ed .ph .pb{position:absolute;inset:0;background-size:cover;background-position:50% 40%;filter:brightness(.92) saturate(.9)}.cfx-ed .ph .in::after{content:"";position:absolute;inset:0;background:linear-gradient(200deg,rgba(255,226,170,.34),transparent 45%,rgba(60,20,60,.2))}.cfx-ed .fw{position:absolute;inset:0}.cfx-ed figcaption{padding:1cqh 0 1.3cqh;text-align:center;font-size:max(11px,3cqh);font-weight:700;color:#4a3a34;line-height:1.35}
.cfx-ed .fin{position:absolute;inset:0 0 9.5cqh;animation:cfx-show .8s ease-out 9.2s both}.cfx-ed .fin img{position:absolute;bottom:0;height:84%;width:auto;max-width:none;translate:-50% 0;filter:drop-shadow(0 0 1.6cqh rgba(255,206,120,.75));animation:cfx-stand 2.8s cubic-bezier(.1,.7,.3,1) 9.2s both}.cfx-ed .fin strong{position:absolute;left:0;right:0;bottom:7%;text-align:center;font:700 min(12cqh,11cqw)/1.2 "Noto Serif KR","Nanum Myeongjo",Batang,serif;color:#fffaf0;text-shadow:0 0 2.4cqh rgba(255,170,60,.95),0 .5cqh .8cqh rgba(0,0,0,.75);animation:cfx-letter .8s cubic-bezier(.2,1,.3,1) 9.8s both}
@container (max-aspect-ratio:115/100){.cfx-ed .cr{--ch:36cqh;right:4%;width:92%;top:56cqh}.cfx-ed .ph{width:34cqh}.cfx-ed .ph .in{height:30cqh}.cfx-ed .ph:nth-of-type(1){--l:4%!important;--tp:12%!important}.cfx-ed .ph:nth-of-type(2){--l:50%!important;--tp:14%!important}.cfx-ed .ph:nth-of-type(3){--l:28%!important;--tp:16%!important}.cfx-ed .ph:nth-of-type(4){--l:26%!important;--tp:14%!important}.cfx-ed .fin img{height:70%}.cfx-ed .fin.k3 img{height:58%}}
@keyframes cfx-dolly{from{transform:scale(1.12) translateX(-1.6%)}to{transform:scale(1.02) translateX(1.6%)}}@keyframes cfx-bat{from{transform:translateY(-101%)}}@keyframes cfx-bab{from{transform:translateY(101%)}}@keyframes cfx-comet{0%{transform:none;opacity:0}15%{opacity:1}92%{opacity:1}100%{transform:translateY(-66cqh) scaleY(.4);opacity:0}}@keyframes cfx-boom{0%{opacity:1}100%{opacity:0}}
@keyframes cfx-fk{0%{opacity:0;transform:scale(.05)}8%{opacity:1}55%{opacity:1}100%{opacity:0;transform:scale(1) translateY(5cqh)}}@keyframes cfx-petal{from{transform:rotate(0)}to{transform:translate(var(--dx),118cqh) rotate(540deg)}}@keyframes cfx-letter{from{opacity:0;transform:translateY(5cqh) scale(1.35)}}@keyframes cfx-hr{from{transform:scaleX(0)}}@keyframes cfx-roll{to{transform:translateY(calc(-100% - var(--ch,82cqh)))}}
@keyframes cfx-toss{from{opacity:0;transform:translate(-18cqw,-40cqh) rotate(-38deg) scale(1.5)}to{transform:rotate(var(--r))}}@keyframes cfx-lift{from{transform:rotate(var(--r))}to{opacity:0;transform:translateY(-34cqh) rotate(calc(var(--r)*2.4))}}@keyframes cfx-stand{from{transform:translateY(7%) scale(1.06)}}
/* 고정 슈퍼챗 — 머리글 바로 밑, 채팅 위 */
.cfx-pins{position:absolute;top:50px;left:9px;display:flex;gap:8px;max-width:62%;font-size:15px}.cfx-pin{position:relative;display:flex;gap:10px;align-items:center;padding:4px 14px 7px;border-radius:9px;overflow:hidden;white-space:nowrap;animation:cfx-pin .45s cubic-bezier(.2,1.3,.4,1) both}.cfx-pin em{font-style:normal;font-weight:800}.cfx-pin::after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,.85);transform-origin:0 50%;animation:cfx-drain var(--keep,30s) linear both}
.cfx-pin.k-m{background:linear-gradient(100deg,#8a5a10,#c98f28)}.cfx-pin.k-l{background:linear-gradient(100deg,#7a0e2a,#c02a4c);box-shadow:inset 0 0 0 1px #ffd98a}
.sim-cast-g.cfx-gs .sim-cast-tx{border-color:#7fb0ff;background:linear-gradient(100deg,rgba(20,58,140,.96),rgba(36,88,204,.92))}.sim-cast-g.cfx-gs b{color:#cfe0ff}.sim-cast-g.cfx-gl .sim-cast-tx{background:linear-gradient(100deg,rgba(122,14,42,.97),rgba(192,42,76,.95))}
/* 목표 막대 — 방송 화면 맨 아랫단 */
.cfx-goal{position:absolute;left:0;right:0;bottom:0;height:21px;display:flex;align-items:center;gap:10px;padding:0 12px;background:rgba(6,12,30,.9);font-size:12.5px;white-space:nowrap}.cfx-goal i{position:relative;flex:1;height:8px;border-radius:5px;background:#24355f;overflow:hidden}.cfx-goal i::after{content:"";position:absolute;inset:0;border-radius:5px;background:linear-gradient(90deg,#4f86f7,#8fdcd2);transform-origin:0 50%;transform:scaleX(var(--g,.4));transition:transform 1s cubic-bezier(.2,.8,.3,1)}.cfx-goal span{font-variant-numeric:tabular-nums}.cfx-goal.done i::after{background:linear-gradient(90deg,#ffcf5a,#fff0b8)}.cfx-goal.bump{animation:cfx-bump .6s ease-out}
.cfx-up .sim-cast-eye{color:#8fdcd2}.sim-cast-eye{transition:color .4s}
/* 켤 때 · 끝낼 때 */
.cfx-cur{position:absolute;inset:0;z-index:4;display:grid;place-items:center;text-align:center}.cfx-cur::before,.cfx-cur::after{content:"";position:absolute;top:0;bottom:0;width:50.2%;background:linear-gradient(180deg,#10234f,#081026)}.cfx-cur::before{left:0;box-shadow:inset -1px 0 0 #7f97c4}.cfx-cur::after{right:0;box-shadow:inset 1px 0 0 #7f97c4}.cfx-cur>div{position:relative;z-index:1}.cfx-cur b{display:block;font-size:38px}.cfx-cur span{color:${C.dim};font-size:18px}
.cfx-cur.go::before{animation:cfx-doorl .7s cubic-bezier(.6,0,.2,1) both}.cfx-cur.go::after{animation:cfx-doorr .7s cubic-bezier(.6,0,.2,1) both}.cfx-cur.go>div{animation:cfx-fade .25s both}
.cfx-stamp .sim-cast-badge{animation:cfx-stamp .5s cubic-bezier(.2,1.6,.4,1) both}
.cfx-end{position:absolute;inset:0;z-index:6;overflow:hidden;background:#070b1c;animation:cfx-show .5s both}.cfx-end .eb{position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(1cqh) brightness(.5)}.cfx-end .lt{position:absolute;inset:0;background:radial-gradient(60% 80% at 34% 60%,rgba(255,196,110,.38),transparent 70%),linear-gradient(90deg,transparent 40%,rgba(4,7,22,.62))}
.cfx-end .pp3{position:absolute;inset:0 38% 0 0;animation:cfx-up .6s .1s both}.cfx-end .pp3 img{position:absolute;bottom:0;height:88%;width:auto;max-width:none;translate:-50% 0;filter:drop-shadow(0 0 1.4cqh rgba(255,206,120,.5))}.cfx-end .pp3.k3 img{height:66%}.cfx-end .pp3.k2 img{height:78%}.cfx-end .pp3 img[src*="#lily"]{filter:hue-rotate(22deg) saturate(1.1) drop-shadow(0 0 1.4cqh rgba(255,206,120,.5))}
.cfx-end .q{position:absolute;inset:0}.cfx-end:not(.calm) .q{animation:cfx-quake .32s linear 3.02s}
.cfx-end .sl{position:absolute;z-index:3;right:6%;top:0;width:calc(var(--rw) + 6cqh);height:4.6cqh;border-radius:0 0 1.4cqh 1.4cqh;background:linear-gradient(#39435c,#171d30 70%,#0a0e1c);box-shadow:0 1cqh 2cqh rgba(0,0,0,.6),inset 0 -.5cqh 0 #04060e}.cfx-end{--rw:min(52cqh,62cqw)}.cfx-end .sl::after{content:"";position:absolute;right:2cqh;top:1.3cqh;width:1.3cqh;height:1.3cqh;border-radius:50%;background:#7dffb0;box-shadow:0 0 1.2cqh #7dffb0}
.cfx-end .rw{position:absolute;z-index:2;right:calc(6% + 3cqh);top:4cqh;bottom:0;width:var(--rw);overflow:hidden;padding:0 3cqh;margin-right:-3cqh;box-sizing:content-box}.cfx-end .rc{position:relative;padding:3.4cqh 3.6cqh 5cqh;background:linear-gradient(92deg,#e9e3d5,#fffdf6 12%,#fbf7ec 88%,#e4dccb);color:#2a2430;font-size:max(10.5px,2.55cqh);line-height:1.5;font-variant-numeric:tabular-nums;clip-path:polygon(0 0,100% 0,100% calc(100% - 1.4cqh),95% 100%,90% calc(100% - 1.4cqh),85% 100%,80% calc(100% - 1.4cqh),75% 100%,70% calc(100% - 1.4cqh),65% 100%,60% calc(100% - 1.4cqh),55% 100%,50% calc(100% - 1.4cqh),45% 100%,40% calc(100% - 1.4cqh),35% 100%,30% calc(100% - 1.4cqh),25% 100%,20% calc(100% - 1.4cqh),15% 100%,10% calc(100% - 1.4cqh),5% 100%,0 calc(100% - 1.4cqh))}
.cfx-end .rr{transform-origin:50% 0;animation:cfx-print 2.1s steps(15) .5s both,cfx-ripoff .4s cubic-bezier(.3,1.5,.5,1) 2.65s forwards;filter:drop-shadow(0 1.2cqh 1.6cqh rgba(0,0,0,.5))}
.cfx-end h3{margin:0;text-align:center;font-size:1.7em;line-height:1.35;letter-spacing:.04em}.cfx-end .c{margin:0;text-align:center;color:#6d6470}.cfx-end .rc hr{height:0;margin:1.2cqh 0;border:0;border-top:.3cqh dashed #a79f96}.cfx-end .rc p{margin:0;color:inherit}.cfx-end .li{display:flex;align-items:baseline;gap:.5em}.cfx-end .li::before{content:"";order:1;flex:1;border-bottom:.25cqh dotted #b6ada2}.cfx-end .li b{order:2}.cfx-end .to{display:flex;align-items:baseline;justify-content:space-between;font-size:1.25em;font-weight:700}.cfx-end .to em{font:italic 400 1.95em/1.1 Impact,"Arial Black","Malgun Gothic",sans-serif;color:#2a2430}
.cfx-end svg{display:block;width:100%;height:9.5cqh;overflow:visible}.cfx-end svg path{fill:none;stroke:#2a2430;stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round}.cfx-end svg path.f{fill:rgba(179,22,60,.14);stroke:none}.cfx-end.calm svg path.f{fill:rgba(36,70,143,.14)}
.cfx-end .bar{height:4.4cqh;margin:2.2cqh 0 .8cqh;width:44%;background:repeating-linear-gradient(90deg,#2a2430 0 .32cqh,transparent .32cqh .6cqh,#2a2430 .6cqh .72cqh,transparent .72cqh 1.3cqh,#2a2430 1.3cqh 1.8cqh,transparent 1.8cqh 2.1cqh)}
.cfx-end .rc .by{text-align:left}.cfx-end .st{position:absolute;right:5%;bottom:4.6cqh;display:grid;place-items:center;min-width:5.2em;padding:.34em .5em;border:.13em solid #c5173f;border-radius:.34em;outline:.05em solid #c5173f;outline-offset:-.24em;color:#c5173f;font:900 min(6.6cqh,7.6cqw)/1.2 "Malgun Gothic",sans-serif;letter-spacing:.04em;white-space:nowrap;rotate:-13deg;mix-blend-mode:multiply;animation:cfx-seal .26s cubic-bezier(.5,0,.8,.4) 2.8s both}.cfx-end.calm .st{border-color:#2b57b0;outline-color:#2b57b0;color:#2b57b0;font-size:min(5.2cqh,6cqw);rotate:-7deg}
@container (max-aspect-ratio:115/100){.cfx-end .pp3 img{left:20%!important;height:80%!important}.cfx-end .pp3 img~img{display:none}.cfx-end .sl{right:0}.cfx-end .rw{right:3cqh}}
@keyframes cfx-print{from{transform:translateY(-101%)}}@keyframes cfx-ripoff{to{transform:translateY(1.6cqh) rotate(-1.6deg)}}@keyframes cfx-seal{from{opacity:0;transform:scale(2.8)}60%{opacity:1}}
@keyframes cfx-in{from{transform:translateX(-105%)}}@keyframes cfx-out{to{transform:translateX(-105%)}}@keyframes cfx-fade{to{opacity:0}}@keyframes cfx-show{from{opacity:0}}@keyframes cfx-open{from{clip-path:inset(50% 0);opacity:0}to{clip-path:inset(-4px 0)}}@keyframes cfx-up{from{opacity:0;transform:translateY(16px)}}@keyframes cfx-stamp{from{opacity:0;transform:scale(2.1)}}
@keyframes cfx-sheen{to{left:120%}}@keyframes cfx-flip{0%{transform:rotateY(0)}100%{transform:rotateY(360deg)}}@keyframes cfx-spin{to{transform:rotate(360deg)}}@keyframes cfx-fall{to{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}@keyframes cfx-burst{0%{transform:scale(.3)}100%{transform:translate(var(--dx),var(--dy)) scale(.9);opacity:0}}
@keyframes cfx-hop{0%,100%{transform:translateX(-50%)}25%{transform:translateX(-50%) scale(1.012,.975)}55%{transform:translateX(-50%) scale(.985,1.055)}80%{transform:translateX(-50%) scale(1.005,.99)}}
@keyframes cfx-mark{0%{opacity:0;transform:scale(.2) rotate(-20deg)}18%{opacity:1;transform:scale(1.15) rotate(8deg)}30%,75%{opacity:1;transform:scale(1) rotate(4deg)}100%{opacity:0;transform:translateY(-18px) rotate(4deg)}}
@keyframes cfx-rise{0%{opacity:0;transform:translate(0,20px) scale(.6)}15%{opacity:1}60%{opacity:.95}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.1)}}
@keyframes cfx-pin{from{opacity:0;transform:translateY(-14px) scale(.9)}}@keyframes cfx-drain{to{transform:scaleX(0)}}@keyframes cfx-bump{35%{background:rgba(60,120,200,.9)}}@keyframes cfx-doorl{to{transform:translateX(-101%)}}@keyframes cfx-doorr{to{transform:translateX(101%)}}
@keyframes cfx-quake{0%,100%{transform:none}20%{transform:translate(-6px,3px)}40%{transform:translate(5px,-3px)}60%{transform:translate(-4px,-2px)}80%{transform:translate(3px,2px)}}.cfx-quake .sim-vn-layers{animation:cfx-quake .45s linear}
body.pins.full .sim-cast-chat{top:104px!important}body.pins.msg .sim-cast-chat{top:92px!important}.sim-cast-list{transition:height .45s ease}body.pins .sim-cast-list{height:6.3em!important}body.pins.msg .sim-cast-list{height:5.4em!important}
body.msg .cfx-card{bottom:66px;font-size:15px;min-width:240px;max-width:74%}body.msg .cfx-m{min-width:290px}body.msg .cfx-m .cfx-hd em{font-size:22px}body.msg .cfx-m q{font-size:15.5px}body.msg .cfx-l{bottom:19%;padding:9px 14px 12px}body.msg .cfx-l b{font-size:16px}body.msg .cfx-l em{font-size:42px}body.msg .cfx-l q{font-size:16px}body.msg .cfx-goal{height:18px;font-size:11.5px}body.msg .cfx-pins{top:45px;left:9px;font-size:13px}body.msg .cfx-cur b{font-size:27px}body.msg .cfx-rise{font-size:24px}
@media (max-width:760px){.cfx-card{bottom:62px!important;max-width:92%!important}.cfx-l{bottom:20px!important;padding:6px 12px 9px!important}.cfx-l b{font-size:14.5px!important}.cfx-l em{font-size:31px!important}.cfx-l q{font-size:14.5px!important}.cfx-pins{max-width:calc(100% - 150px);font-size:12.5px!important}.cfx-pin{padding:3px 10px 6px}}
@media (prefers-reduced-motion:reduce){.cfx-bit,.cfx-spark,.cfx-rise{display:none}.cfx-rays,.sim-vn-ch.cfx-hop,.sim-vn-ch.cfx-hop2,.cfx-quake .sim-vn-layers{animation:none!important}.cfx-end :is(.rr,.st,.q,.pp3){animation:none!important}}
`;

// 화면(iframe) 안에서 도는 것 — 시안 전용. 봇에 넣을 때는 이 일을 어댑터와 CSS가 나눠 맡는다
function inside() {
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
  const stage = $('.sim-vn-stage'), list = $('.sim-cast-list'), fx = el('cfx'), pins = el('cfx-pins'), goal = el('cfx-goal', '<b>오늘의 목표</b>휴게실 새 오븐<i></i><span></span>'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  fx.append(el('cfx-dark'), goal, pins); stage.append(fx);
  const opt = { pin: true, act: true, rise: true, goal: true, sound: true, power: 1, big: 'tear', end: 'film', n: 3 }, SEAT = { 1: 0, 2: 3, 3: 11 }, WHO = (c) => (/#lily/.test(c.dataset.src) ? '릴리' : /rose/.test(c.dataset.src) ? '로제' : '비올라'), G = { have: 40, need: 800, view: 128, given: [] }, HUES = [0, 1, 2, 3, 4, 5];
  let T = [], F = [], ac = null, out = null, line = 0;
  const later = (ms, f, box = T) => box.push(setTimeout(f, ms)), rnd = (a, b) => a + Math.random() * (b - a), won = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  $$('.sim-vn-ch').forEach((e) => { e.dataset.src = e.getAttribute('src'); e.onerror = () => { e.onerror = null; e.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 832 1216"><path d="M296 1216V760c-34-70-50-190-36-300 10-70 70-104 156-104s146 34 156 104c14 110-2 230-36 300v456z" fill="' + (/rose/.test(e.dataset.src) ? '#6f7fb8' : '#a07fb8') + '"/><circle cx="416" cy="210" r="126" fill="' + (/rose/.test(e.dataset.src) ? '#6f7fb8' : '#a07fb8') + '"/></svg>'); }; if (e.complete && !e.naturalWidth) e.onerror(); });

  // ── 소리 (그 자리에서 만든다) ──
  const tone = (f, at, len, type = 'triangle', vol = 0.2) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05); };
  const bell = (f, at, len, vol = 0.13) => { tone(f, at, len, 'sine', vol); tone(f * 2.01, at, len * 0.6, 'sine', vol * 0.4); tone(f * 3.02, at, len * 0.3, 'sine', vol * 0.18); };
  const SND = {
    s: () => { bell(988, 0, 0.35); bell(1319, 0.09, 0.7); },
    m: () => { [784, 988, 1175, 1568].forEach((f, i) => bell(f, i * 0.085, 0.9)); },
    l: () => { [523, 659, 784].forEach((f) => tone(f, 0, 0.3, 'sawtooth', 0.085)); [587, 740, 880].forEach((f) => tone(f, 0.22, 0.26, 'sawtooth', 0.085)); [659, 831, 988, 1319].forEach((f) => tone(f, 0.44, 1.5, 'sawtooth', 0.085)); for (let i = 0; i < 12; i++) bell(1319 * [1, 1.26, 1.5, 2][i % 4], 0.5 + i * 0.09, 0.8, 0.085); },
    x: () => {
      const t = ac.currentTime, buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const hiss = (at, len, from, to, vol) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(from, t + at); f.frequency.exponentialRampToValueAtTime(to, t + at + len); g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); s.connect(f).connect(g).connect(out); s.start(t + at); s.stop(t + at + len); };
      const thud = (at, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(170, t + at); o.frequency.exponentialRampToValueAtTime(42, t + at + 0.28); g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.4); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + 0.45); };
      if (opt.big === 'tear') hiss(0.2, 0.34, 900, 5200, 0.4); else { hiss(0.1, 0.22, 4000, 700, 0.4); hiss(0.28, 0.22, 700, 4000, 0.35); }
      thud(0.42, 0.34); hiss(1.08, 0.18, 2600, 500, 0.35); thud(1.1, 0.4); [330, 494, 659, 988].forEach((f) => tone(f, 1.12, 1.1, 'sawtooth', 0.06)); for (let i = 0; i < 10; i++) bell(1319 * [1, 1.26, 1.5, 2][i % 4], 1.5 + i * 0.08, 0.8, 0.06);
    },
    goal: () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(f, i * 0.1, 1.2, 0.11)); },
    bill: () => { const t = ac.currentTime, b = ac.createBuffer(1, ac.sampleRate * 0.1, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      for (let i = 0; i < 15; i++) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = 2300 + (i % 3) * 350; f.Q.value = 2.5; g.gain.value = 0.32; s.connect(f).connect(g).connect(out); s.start(t + 0.5 + i * 0.14); tone(150, 0.5 + i * 0.14, 0.05, 'square', 0.018); }
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(160, t + 3.02); o.frequency.exponentialRampToValueAtTime(48, t + 3.24); g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(0.42, t + 3.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4); o.connect(g).connect(out); o.start(t + 3); o.stop(t + 3.5); [784, 988, 1319].forEach((f, i) => bell(f, 3.2 + i * 0.1, 1.2, 0.1)); },
    calm: () => { SND.bill(); },
    ending: () => {   // 피아노 — 넉 박에 화음 하나, 여덟 마디
      const B = 0.365, key = (f, at, len, v) => { tone(f, at, len, 'triangle', v); tone(f * 2, at, len * 0.55, 'sine', v * 0.35); tone(f * 3, at, len * 0.25, 'sine', v * 0.12); }, N = (m) => 440 * 2 ** ((m - 69) / 12);
      [[53, 60, 64, 69], [55, 59, 62, 67], [52, 59, 62, 67], [57, 60, 64, 69], [53, 60, 65, 69], [55, 62, 65, 71], [48, 55, 64, 67], [48, 60, 64, 72]].forEach((c, i) => c.forEach((m, k) => { key(N(m), (i * 4 + k) * B + 0.5, i === 7 ? 3.2 : 1.7, 0.085); if (!k) key(N(m - 12), i * 4 * B + 0.5, 1.9, 0.1); }));
      let at = 0.5; [[76, 1.5], [77, 0.5], [79, 1], [81, 1], [79, 2], [74, 1], [76, 1], [71, 1], [74, 1], [79, 2], [76, 3], [72, 1], [81, 1.5], [79, 0.5], [77, 1], [76, 1], [74, 1], [76, 1], [79, 1], [83, 1], [84, 4], [88, 1], [91, 1], [96, 2]].forEach(([m, l]) => { key(N(m), at, Math.max(0.9, l * B * 1.6), 0.15); at += l * B; });
      [0.75, 1.15, 1.7, 2.3].forEach((t) => bell(1568 + Math.random() * 500, t, 0.7, 0.035));
    },
    on: () => { bell(659, 0, 0.5, 0.1); bell(880, 0.16, 0.9, 0.1); }, off: () => { bell(880, 0, 0.5, 0.09); bell(659, 0.2, 1.1, 0.09); },
  };
  const hush = () => { if (!out) return; const g = out; out = null; try { g.gain.setTargetAtTime(0, ac.currentTime, 0.12); setTimeout(() => g.disconnect(), 900); } catch { /* 이미 끊김 */ } };
  const play = (k) => { if (!opt.sound) return; try { ac ??= new AudioContext(); ac.resume(); out = ac.createGain(); out.connect(ac.destination); SND[k](); } catch { /* 소리 없이 */ } };

  // ── 조각 ──
  const cast = () => $$('.sim-vn-ch', lit()).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);   // 왼쪽부터
  const lit = () => $('.sim-vn-lon') || $('.sim-vn-layer');
  function page(i) { const at = $$('.sim-vn-pg')[i], k = /sim-vn-pl-(\d+)/.exec(at.className)[1]; $$('.sim-vn-layer').forEach((e) => e.classList.toggle('sim-vn-lon', e.classList.contains('sim-vn-l-' + k))); $$('.sim-vn-pg').forEach((e, k) => { e.classList.toggle('sim-vn-at', k === i); e.classList.toggle('sim-vn-done', k === i); }); const co = $('.sim-cast-co'), more = $$('.sim-vn-ch', lit()).map(WHO).filter((x) => x !== '로제'); co.textContent = more.join(' · '); co.style.display = more.length ? '' : 'none'; const n = $('.sim-vn-pgno'); if (n) n.textContent = `${i + 1} / ${$$('.sim-vn-pg').length}`; const box = $('.sim-vn-box'); if (document.body.classList.contains('msg')) { box.scrollTo({ top: box.scrollTop + at.getBoundingClientRect().top - box.getBoundingClientRect().top - 12, behavior: 'smooth' }); } else box.scrollTop = box.scrollHeight; }
  function chat(w, b, paid, k) {
    const e = el(`sim-cast-ln sim-cast-${paid ? 'g cfx-g' + k : 'c' + HUES[line++ % 6]}`); e.style.setProperty('--simcast', 0); e.innerHTML = `<div class="sim-cast-in"><div class="sim-cast-tx">${paid ? `<em>${won(paid)}cr</em>` : ''}<b>${w}</b> <span>${b}</span></div></div>`; list.append(e);
    e.offsetHeight; e.style.setProperty('--simcast', 1); while (list.children.length > 14) list.firstChild.remove();
  }
  const FLOOD = { s: ['오 첫 후원', 'ㅋㅋ 훈훈하네'], m: ['오븐 간다', '조합원3 통 크네', '빵 냄새 나는 듯ㅋㅋ'], x: ['미친', 'ㅁㅊㅁㅊㅁㅊ', '오백????', '방송 찢었다', '새벽손님 정체가 뭐임', '로제 표정ㅋㅋㅋㅋ', '오븐 값 나왔다', '이걸 라이브로 보네'], l: ['??????', 'ㄷㄷㄷㄷ', '언덕너머 누구임', '와 미쳤다', '오븐 보인다', '로제 놀란 거 봐ㅋㅋ', '박수 쳐라'] };
  const flood = (k) => FLOOD[k].forEach((t, i) => later(700 + i * (k === 'x' ? 330 : k === 'l' ? 420 : 900), () => chat(['ㅇㅇ', '야간근무', '배달3호', '우유맛집', '익명7', '물레방아', '심심'][i % 7], t), F));
  function rise(n) { if (!opt.rise) return; for (let i = 0; i < Math.round(n * opt.power); i++) later(i * 130, () => { const e = el('cfx-rise', ['❤️', '👏', '✨', '❤️', 'ㅋㅋ', '🎉'][Math.floor(rnd(0, 6))]); e.style.cssText = `right:${rnd(2, 14)}%;--dx:${rnd(-36, 36)}px;--dy:${-fx.clientHeight * 0.55}px;animation-duration:${rnd(2.4, 3.6)}s`; fx.append(e); later(3700, () => e.remove(), F); }, F); }
  function react(k) {
    if (!opt.act) return;
    const chars = $$('.sim-vn-ch', lit()), who = k === 's' ? chars.slice(0, 1) : chars, box = fx.getBoundingClientRect();
    who.forEach((c, i) => {
      if (/default/.test(c.dataset.src)) c.src = c.dataset.src.replace('default', 'smile'); c.classList.remove('cfx-hop', 'cfx-hop2'); c.offsetHeight; if (!still) c.classList.add(k === 'l' ? 'cfx-hop2' : 'cfx-hop');
      const r = c.getBoundingClientRect(), m = el(`cfx-mark${k === 'm' ? ' cfx-pink' : ''}`, { s: '♪', m: '♥', l: '!' }[k]); m.style.left = `${r.left - box.left + r.width * (i ? 0.78 : 0.76)}px`; m.style.top = `${Math.max(46, r.top - box.top + r.height * 0.06)}px`; m.style.animationDelay = `${i * 0.12}s`; fx.append(m); later(2900, () => m.remove(), F);
      later(k === 'l' ? 7000 : 4600, () => { c.src = c.dataset.src; c.classList.remove('cfx-hop', 'cfx-hop2'); }, F);
    });
  }
  const count = (node, to, ms) => { const t0 = performance.now(), f = (t) => { const k = Math.min(1, (t - t0) / ms); node.textContent = `${won(Math.round(to * (1 - (1 - k) ** 3)))}cr`; if (k < 1 && node.isConnected) requestAnimationFrame(f); }; still ? (node.textContent = `${won(to)}cr`) : requestAnimationFrame(f); };
  function confetti(n) { const h = fx.clientHeight; for (let i = 0; i < Math.round(n * opt.power * Math.min(1, fx.clientWidth / 850)); i++) { const e = el('cfx-bit'); e.style.cssText = `left:${rnd(0, 100)}%;background:${['#ffd98a', '#ff7a95', '#8fdcd2', '#9cc2ff', '#fff0c8'][i % 5]};border-radius:${i % 3 ? 2 : 9}px;--dx:${rnd(-90, 90)}px;--dy:${h * 1.15}px;--r:${rnd(300, 1100)}deg;animation-duration:${rnd(2.6, 5)}s;animation-delay:${rnd(0, 1.8)}s`; fx.append(e); later(7000, () => e.remove(), F); } }
  function coins(card, n) { const r = card.getBoundingClientRect(), b = fx.getBoundingClientRect(); for (let i = 0; i < Math.round(n * opt.power); i++) { const e = el('cfx-spark'), a = rnd(-Math.PI, 0); e.style.cssText = `left:${Math.max(30, r.left - b.left) + card.offsetWidth * 0.5}px;top:${r.top - b.top}px;--dx:${Math.cos(a) * rnd(90, 260)}px;--dy:${Math.sin(a) * rnd(60, 190)}px;animation-delay:${rnd(0.35, 0.6)}s`; fx.append(e); later(1800, () => e.remove(), F); } }
  function pin(w, a, k) { if (!opt.pin) return; const e = el(`cfx-pin k-${k}`, `<b>${w}</b><em>${won(a)}cr</em>`); e.style.setProperty('--keep', k === 'm' ? '25s' : '45s'); pins.prepend(e); document.body.classList.add('pins'); e.addEventListener('animationend', (v) => { if (v.animationName === 'cfx-drain') unpin(e); }); while (pins.children.length > 3) pins.lastChild.remove(); }
  const unpin = (e) => { e.remove(); document.body.classList.toggle('pins', !!pins.children.length); };
  function paint() { goal.style.display = opt.goal ? '' : 'none'; goal.style.setProperty('--g', Math.min(1, G.have / G.need)); goal.classList.toggle('done', G.have >= G.need); $('span', goal).textContent = `${won(G.have)} / ${won(G.need)}cr`; $('.sim-cast-eye').textContent = `👁 ${won(G.view)}`; }
  function view(add) { G.view += add; paint(); const t = $('.sim-cast-top'); t.classList.add('cfx-up'); later(900, () => t.classList.remove('cfx-up'), F); }
  function clearFx() { F.forEach(clearTimeout); F = []; hush(); $$('.cfx-x,.cfx-ed,.cfx-card,.cfx-l,.cfx-bit,.cfx-spark,.cfx-mark,.cfx-rise,.cfx-cur,.cfx-end', fx).forEach((e) => e.remove()); stage.classList.remove('cfx-hot', 'cfx-quake'); $$('.sim-vn-ch').forEach((c) => { if (c.dataset.src && !/^data:/.test(c.src)) c.src = c.dataset.src; c.classList.remove('cfx-hop', 'cfx-hop2'); }); }

  // ── 연출 ──
  const GIFT = { s: ['밤샘농부', 10, '오늘도 고생 많았어요'], m: ['조합원3', 50, '오븐 사는 데 보태세요!'], l: ['언덕너머', 200, '두 분 덕에 하루를 버텨요. 오븐 꼭 사세요'], x: ['새벽손님', 500, '오늘 방송 최고였어요!'] };
  const FACE = { 'rose.default': [50, 29.5], 'rose.smile': [50.5, 32.5], viola: [40, 31.5] };   // 그림에서 두 눈 사이의 자리(%) — 봇에 넣을 때는 사람마다 한 번 적는 값
  const face = (c, x, y, w) => { const src = c.dataset.src.replace('default', 'smile'), k = /rose/.test(src) ? 'rose.smile' : 'viola', [a, b] = FACE[k]; return `<span class="fw"><img class="fc" alt="" src="${src}" style="--x:${x};--y:${y};--w:${w};--fx:${a}%;--fy:${b}%"></span>`; };
  // 찢긴 금 — 왼쪽 아래에서 오른쪽 위로. 종이 가장자리(흰 면)는 그림보다 조금 더 나온다
  function jag() { const n = 26, line = [], edge = []; for (let i = 0; i <= n; i++) { const x = i / n * 100, y = 60 - x * 0.2 + rnd(-2.6, 2.6) * (i % 2 ? 1 : 0.5); line.push([x, y]); edge.push([x, rnd(0.9, 2.6)]); } const pt = (l) => l.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(','), up = (o) => `polygon(0 0,100% 0,${pt(line.map(([x, y], i) => [x, y + (o ? edge[i][1] : 0)]).reverse())})`, dn = (o) => `polygon(${pt(line.map(([x, y], i) => [x, y - (o ? edge[i][1] : 0)]))},100% 100%,0 100%)`; return { up, dn }; }
  const shards = (n, d) => Array.from({ length: Math.round(n * opt.power) }, (_, i) => { const a = rnd(0, 6.28), far = rnd(25, 75); return `<i class="cfx-sh" style="--s:${rnd(1.6, 6)}cqh;--c:${['#fff', '#ffe27a', '#f03a5f', '#12060b'][i % 4]};--dx:${(Math.cos(a) * far).toFixed(0)}cqw;--dy:${(Math.sin(a) * far).toFixed(0)}cqh;--r:${rnd(-400, 400).toFixed(0)}deg;--d:${d}s"></i>`; }).join('');
  function jackpot(w, a, b) {
    const chars = cast(), n = chars.length, text = `<div class="cfx-tx"><b>${w}</b><em>${won(a)}cr</em><q>${b}</q></div>`, tear = opt.big === 'tear', e = el(`cfx-x k${n} ${tear ? 'cfx-t' : 'cfx-c'}${opt.power < 1 ? ' soft' : ''}`);
    if (tear) {
      // 찢긴 틈을 사람 수만큼 비스듬히 나눈다 — 칸 사이의 흰 줄은 바탕이 비친 것
      const j = jag(), layer = lit().className.replace('sim-vn-was', ''), scene = () => `<div class="${layer}">${$('.sim-vn-scene', lit()).outerHTML}</div>`, at = [['33%'], ['26%', '75%'], ['17.5%', '50%', '82.5%']][n - 1], wide = ['max(118cqh,92cqw)', 'max(104cqh,66cqw)', 'max(92cqh,56cqw)'][n - 1];
      const cell = (k) => { const [l, r] = [k / n * 100, (k + 1) / n * 100], s = 4.5, L = k ? [l + s + 0.6, l - s + 0.6] : [0, 0], R = k < n - 1 ? [r + s - 0.6, r - s - 0.6] : [100, 100]; return `polygon(${L[0]}% 0,${R[0]}% 0,${R[1]}% 100%,${L[1]}% 100%)`; };
      e.innerHTML = `<div class="q"><div class="gp">${chars.map((c, k) => `<div class="cl c${k}" style="clip-path:${cell(k)};--in:${(0.42 + k * 0.13).toFixed(2)}s"><div class="bk" style="--cx:${at[k]}"></div>${face(c, at[k], n > 1 ? '46%' : '50%', wide)}</div>`).join('')}</div>${shards(18, 0.3)}<div class="hf up"><div class="pp" style="clip-path:${j.up(1)}"></div><div style="clip-path:${j.up(0)}">${scene()}</div></div><div class="hf dn"><div class="pp" style="clip-path:${j.dn(1)}"></div><div style="clip-path:${j.dn(0)}">${scene()}</div></div>${text}</div><div class="cfx-fl"></div>`;
    } else {
      const LAY = [[['17%', '48%', '45%']], [['5%', '39%', '40%'], ['37%', '39%', '56%']], [['2%', '31%', '37%'], ['26.5%', '31%', '60%'], ['51%', '31%', '35%']]][n - 1], wide = ['max(165cqh,125cqw)', 'max(135cqh,105cqw)', 'max(112cqh,88cqw)'][n - 1];
      e.innerHTML = `<div class="q"><div class="dk"></div><div class="ln"></div>${chars.map((c, k) => `<div class="bd c${k}${k % 2 ? ' r' : ''}" style="--bt:${LAY[k][0]};--bh:${LAY[k][1]};--in:${(0.12 + k * 0.17).toFixed(2)}s"><div class="bi">${face(c, LAY[k][2], '50%', wide)}</div></div>`).join('')}${shards(18, 0.35)}${text}</div><div class="cfx-fl"></div>`;
    }
    fx.append(e); return tear ? 4500 : 3800;
  }
  function gift(k) {
    clearFx(); const [w, a, b] = GIFT[k], was = G.have < G.need; G.given.push([w, a]);
    if (k === 'x' && !still) {
      play('x'); const ms = jackpot(w, a, b), e = $('.cfx-x', fx);
      flood('x'); later(600, () => chat(w, b, a, 'x'), F); later(ms - 350, () => { stage.style.setProperty('--p', opt.power < 1 ? 0.4 : 1); stage.classList.add('cfx-hot'); react('l'); confetti(80); rise(26); }, F); later(ms, () => e.remove(), F);
      later(ms + 300, () => { G.have += a; paint(); goal.classList.remove('bump'); goal.offsetHeight; goal.classList.add('bump'); view(88); }, F); later(ms + 900, () => pin(w, a, 'x'), F); later(ms + 4200, () => stage.classList.remove('cfx-hot'), F);
      return was;
    }
    if (k === 'x') k = 'l';
    play(k);
    if (k === 'l') { stage.classList.add('cfx-hot'); if (opt.power > 1) { stage.classList.add('cfx-quake'); } if (opt.power < 1) stage.style.setProperty('--p', 0.4); else stage.style.setProperty('--p', 1); const e = el('cfx-l', `<b>${w} 님의 후원</b><em></em><q>${b}</q>`); fx.append(e); count($('em', e), a, 1100); confetti(70); later(6100, () => stage.classList.remove('cfx-hot', 'cfx-quake'), F); later(6700, () => e.remove(), F); }
    else { const e = el(`cfx-card cfx-${k}`, k === 's' ? `<b>${w}</b><em>${a}cr</em><q>${b}</q>` : `<div class="cfx-hd"><span class="cfx-coin"></span><b>${w}</b><em></em></div><q>${b}</q>`); e.style.setProperty('--stay', k === 's' ? '4s' : '5s'); fx.append(e); if (k === 'm') { count($('em', e), a, 700); if (!still) coins(e, 14); } later(k === 's' ? 4600 : 5600, () => e.remove(), F); }
    later(250, () => react(k), F); later(500, () => chat(w, b, a, k), F); flood(k); later(400, () => rise({ s: 3, m: 10, l: 26 }[k]), F);
    later(k === 'l' ? 1500 : 700, () => { G.have += a; paint(); goal.classList.remove('bump'); goal.offsetHeight; goal.classList.add('bump'); view({ s: 2, m: 9, l: 41 }[k]); }, F);
    if (k !== 's') later(k === 'l' ? 5600 : 4700, () => pin(w, a, k), F);
    return was;
  }
  // 엔딩 컷신 — 막대에서 솟은 빛 → 불꽃 · 제목 → 오늘의 사진과 이름들 → 나란히 인사. 12초
  function ending() {
    const chars = cast(), n = chars.length, nm = chars.map(WHO), bg = $('.sim-vn-bg', lit()).getAttribute('style'), e = el('cfx-ed');
    const burst = (x, y, z, c, d) => { const dots = []; for (const [n, far, r] of [[18, 46, 1.5], [12, 29, 1.2], [7, 14, 0.9]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283 + far; dots.push(`radial-gradient(circle at ${(50 + Math.cos(a) * far).toFixed(1)}% ${(50 + Math.sin(a) * far).toFixed(1)}%,${i % 3 ? c : '#fff6dc'} ${r * 0.55}%,transparent ${r}%)`); } return `<i class="fk" style="left:${x}%;top:${y}%;--s:${z}cqh;--d:${d}s;color:${c};background:${dots.join(',')}"></i>`; };
    const FK = [[50, 34, 74, '#ffd36b', 0.75], [22, 26, 46, '#ff8fb0', 1.15], [79, 24, 50, '#8fd0ff', 1.45], [34, 44, 36, '#9df0d8', 2.1], [68, 42, 40, '#ffd36b', 2.5], [50, 20, 56, '#ff9e6b', 3.05], [12, 52, 34, '#ffd36b', 1.8], [88, 50, 38, '#ff8fb0', 2.3], [26, 16, 40, '#8fd0ff', 2.9], [16, 30, 42, '#ffd36b', 9.2], [84, 28, 46, '#ff8fb0', 9.5], [50, 18, 60, '#8fd0ff', 9.9], [30, 20, 38, '#9df0d8', 10.5], [70, 18, 40, '#ffd36b', 10.8]];
    const petals = Array.from({ length: Math.round(26 * Math.max(0.6, opt.power)) }, (_, i) => `<i class="pt" style="left:${rnd(-6, 100).toFixed(1)}%;--s:${rnd(1.3, 2.7).toFixed(1)}cqh;--c:${['#ffd9e4', '#ffe9b8', '#ffc3d4'][i % 3]};--dx:${rnd(4, 26).toFixed(0)}cqw;--t:${rnd(5, 8.5).toFixed(1)}s;--d:${rnd(-1, 6.5).toFixed(1)}s"></i>`).join('');
    const photo = (inner, at, name) => `<figure class="ph" style="${at}"><span class="in"><span class="pb" style="${bg}"></span>${inner}</span><figcaption>${name}</figcaption></figure>`;
    const together = ['오늘', '둘이서', '셋이서'][n - 1], group = [[['50%', '42cqh']], [['29%', '40cqh'], ['69%', '40cqh']], [['19%', '31cqh'], ['50%', '31cqh'], ['81%', '31cqh']]][n - 1];
    const LAY = [[[6, 14, -7], [27, 30, 5], [13, 33, -3]], [[6, 14, -7], [27, 30, 5], [13, 33, -3]], [[4, 12, -7], [30, 13, 6], [5, 44, 4], [23, 37, -3]]][n - 1], shots = [...chars.map((c, i) => [face(c, '50%', '46%', '66cqh'), nm[i]]), ...(n === 1 ? [[face(chars[0], '44%', '58%', '120cqh'), '가까이']] : []), [chars.map((c, i) => face(c, group[i][0], '46%', group[i][1])).join(''), together]];
    const pics = shots.map(([inner, name], k) => photo(inner, `--l:${LAY[k][0]}%;--tp:${LAY[k][1]}%;--r:${LAY[k][2]}deg;--d:${(4 + k * (n === 3 ? 0.95 : 1.2)).toFixed(2)}s;--o:${(8.75 + k * 0.08).toFixed(2)}s`, name));
    const row = (a, b) => `<p><span>${a}</span><b>${b}</b></p>`, title = [...'휴게실 새 오븐'].map((c, i) => `<i style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</i>`).join('');
    e.innerHTML = `<div class="sky"><div class="eb" style="${bg}"></div><div class="wm"></div></div><div class="ry"></div>${FK.map((x) => burst(...x)).join('')}<i class="cm"></i>${petals}
      <div class="tt"><span>오늘의 목표</span><h4>${title}</h4><hr><span>드디어, 이루어졌습니다</span></div>
      <div class="cr"><div>${row('방송', '저녁 방송')}${row('진행', '로제')}${n > 1 ? row('함께', nm.filter((x) => x !== '로제').join(' · ')) : ''}<h5>마음을 보태 준 분들</h5>${donors().map(([w, a]) => row(w, `${won(a)}cr`)).join('')}<h5>그리고</h5><p class="all">끝까지 지켜봐 준 ${won(G.view)}명</p></div></div>
      ${pics.join('')}<div class="ry b"></div><div class="fin k${n}">${chars.map((c, i) => `<img alt="" src="${c.dataset.src.replace('default', 'smile')}" style="left:${[[50], [31, 69], [20, 50, 80]][n - 1][i]}%">`).join('')}<strong>고마워요!</strong></div><div class="ba t"></div><div class="ba b"></div><div class="wt"></div>`;
    fx.append(e); return 12200;
  }
  function reach() {
    clearFx(); if (!opt.goal) return; G.have = Math.max(G.have, G.need); paint();
    if (opt.end !== 'film' || still) return ribbon();
    play('ending'); const ms = ending(), e = $('.cfx-ed', fx); later(ms - 500, () => { react('m'); rise(14); }, F); later(ms, () => e.remove(), F);
  }
  function ribbon() { play('goal'); const e = el('cfx-l cfx-goalup', '<b>오늘의 목표</b><em>달성!</em><q>휴게실 새 오븐</q>'); e.style.setProperty('--stay', '4.4s'); fx.append(e); confetti(36); later(200, () => react('m'), F); rise(12); later(5000, () => e.remove(), F); }
  function start() { clearFx(); const e = el('cfx-cur', '<div><b>저녁 방송</b><span>곧 시작합니다</span></div>'); fx.append(e); later(1700, () => { play('on'); e.classList.add('go'); const t = $('.sim-cast-top'); t.classList.remove('cfx-stamp'); t.offsetHeight; t.classList.add('cfx-stamp'); }, F); later(2500, () => e.remove(), F); }
  const donors = () => (G.given.length ? [...G.given.reduce((m, [w, a]) => m.set(w, (m.get(w) || 0) + a), new Map())] : [['새벽손님', 500], ['언덕너머', 200], ['조합원3', 50]]).sort((x, y) => y[1] - x[1]);
  function end(calm) {   // 결과 영수증 — 뽑혀 나오고 도장. 잘된 날과 조용한 날이 도장 · 색 · 소리로 갈린다
    clearFx(); if (calm) Object.assign(G, { given: [['밤샘농부', 10]], have: 50, view: 41 }); else if (!G.given.length) { G.view = Math.max(G.view, 268); G.have = G.need; }
    const chars = cast(), n = chars.length, list = donors(), sum = list.reduce((t, x) => t + x[1], 0), hit = G.have >= G.need, big = !calm && (hit || sum >= 300);
    const pts = (calm ? [0.45, 0.6, 0.52, 0.7, 0.62, 0.78, 1, 0.92] : [0.3, 0.42, 0.46, 0.52, 0.5, 0.68, 0.66, 0.93, 1, 0.97]).map((v, i, a) => [i / (a.length - 1) * 100, 38 - v * 34]), path = 'M' + pts.map((x) => x.map((v) => v.toFixed(1)).join(' ')).join('L');
    const at = [[46], [27, 69], [15, 45, 75]][n - 1], row = (a, b) => `<p class="li"><span>${a}</span><b>${b}</b></p>`;
    play(calm ? 'calm' : 'bill');
    const e = el(`cfx-end${calm ? ' calm' : ''}`, `<div class="eb" style="${$('.sim-vn-bg', lit()).getAttribute('style')}"></div><div class="lt"></div><div class="q"><div class="pp3 k${n}">${chars.map((c, i) => `<img alt="" src="${calm ? c.dataset.src : c.dataset.src.replace('default', 'smile')}" style="left:${at[i]}%">`).join('')}</div>
      <div class="rw"><div class="rr"><div class="rc"><h3>저녁 방송</h3><p class="c">휴게실 · 저녁 7시<br>${chars.map(WHO).join(' · ')}</p><hr>
      <p class="li"><span>시청자</span><b>최고 ${won(G.view)}명</b></p><svg viewBox="0 0 100 40" preserveAspectRatio="none"><path class="f" d="${path}L100 40L0 40Z"/><path d="${path}"/></svg><hr>
      ${list.slice(0, 4).map(([w, a]) => row(w, `${won(a)}`)).join('')}${list.length > 4 ? row('그 밖에', `${list.length - 4}명`) : ''}<hr>
      <p class="to"><span>합계</span><em></em></p>${row('목표 · 휴게실 새 오븐', hit ? '달성' : `${Math.round(G.have / G.need * 100)}%`)}<div class="bar"></div><p class="c by">${calm ? '고마워요' : '또 만나요'}</p><div class="st">${calm ? '오붓한 밤' : big ? '대성황!' : '성황!'}</div></div></div></div><div class="sl"></div></div>`);
    fx.append(e); const em = $('.to em', e); em.textContent = still ? `${won(sum)}cr` : '0cr'; if (!still) later(1500, () => count(em, sum, 1000), F); if (big && !still) later(3000, () => confetti(46), F);
  }
  function reset(keep) { T.forEach(clearTimeout); T = []; clearFx(); if (keep) return; $$('.cfx-pin', pins).forEach((e) => e.remove()); document.body.classList.remove('pins'); list.innerHTML = ''; line = 0; Object.assign(G, { have: 40, view: 128, given: [] }); paint(); page(0); }
  const rest = () => { reset(); page(SEAT[opt.n]); ['오늘 무슨 방송임', '난로 앞이네 부럽다', '비올라 머리 묶었다', '질문 받는대'].forEach((t, i) => chat(['ㅇㅇ', '야간근무', '우유맛집', '배달3호'][i], t)); };
  function show() {   // 대박은 볼 때마다 컷인과 찢기가 번갈아 나온다
    reset(); opt.end = 'film'; start();
    const say = [[2900, 'ㅇㅇ', '왔다'], [3700, '야간근무', '난로 앞이네 부럽다'], [4900, '우유맛집', '오늘 둘이 같이 하는 거임?'], [7300, '배달3호', '질문: 저녁 뭐 먹음'], [8300, '심심', '비올라 머리 묶었다'], [15800, '익명7', '농부님 답 받았네ㅋㅋ'], [23800, '물레방아', '얼마 남음?'], [24900, 'ㅇㅇ', '10cr'], [60300, '우유맛집', '오늘 레전드네'], [61400, '배달3호', '첫 빵은 뭐 구움?'], [62600, 'ㅇㅇ', '눈물 닦는 중']];
    for (const [t, w, b] of say) later(t, () => chat(w, b));
    [[5200, 1], [6700, 2], [8300, 3], [14000, 4], [16000, 5], [22600, 6], [24800, 7], [29000, 8], [31600, 9], [33600, 10], [36200, 11], [41700, 12], [44800, 13], [58300, 14], [61800, 15]].forEach(([t, k]) => later(t, () => page(k))); later(9600, () => gift('s')); later(17400, () => gift('m')); later(26200, () => gift('l')); later(38200, () => { gift('x'); opt.big = opt.big === 'tear' ? 'cut' : 'tear'; }); later(47500, () => reach()); later(65500, () => { end(); top.postMessage({ done: 1 }, '*'); });
  }
  const solo = () => { reset(true); Object.assign(G, { given: [], have: 40, view: 128 }); paint(); page(SEAT[opt.n]); }, one = (f, set) => () => { Object.assign(opt, set); solo(); f(); };
  const DO = { show, rest, start: one(start), end: one(() => end()), quiet: one(() => end(true)), s: one(() => gift('s')), m: one(() => gift('m')), l: one(() => gift('l')), cut: one(() => gift('x'), { big: 'cut' }), tear: one(() => gift('x'), { big: 'tear' }), goal: one(reach, { end: 'film' }), goal1: one(reach, { end: 'band' }) };
  addEventListener('message', (e) => { const d = e.data || {}; if (d.opt) { const was = opt.n; const big = opt.big; Object.assign(opt, d.opt); opt.big = big; if (was !== opt.n && !d.go) solo(); if (!opt.pin) { $$('.cfx-pin', pins).forEach((x) => x.remove()); document.body.classList.remove('pins'); } paint(); } if (d.go && DO[d.go]) DO[d.go](); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') top.postMessage({ esc: 1 }, '*'); });
  rest(); window.CFX = { DO, opt, G, play, setAc: (x) => { ac = x; } };
}
const doc = (full) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="${full ? 'full' : 'msg'}">${fill(frame(full))}<style>${CSS}</style><script>(${inside})()<\/script></body></html>`;

const PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>라이브 연출 시안</title><style>
:root{color-scheme:only dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#14161c;color:${C.ink};font:15px/1.6 "Malgun Gothic",system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,1fr) 316px}
main{position:relative;display:grid;place-items:center;height:100vh;overflow:hidden;padding:14px}#hold{position:relative}iframe{position:absolute;top:0;left:0;border:0;transform-origin:0 0;border-radius:10px;background:#1b1f2a}
aside{height:100vh;overflow:auto;padding:18px 18px 26px;background:${C.bar};border-left:1px solid ${C.line}}h1{font-size:18px;margin:0 0 2px}h2{font-size:13px;font-weight:600;color:${C.dim};margin:20px 0 7px}aside p{margin:4px 0;font-size:13px;color:${C.dim}}
button{font:inherit;color:inherit;cursor:pointer;border:1px solid ${C.line};border-radius:9px;background:#ffffff10;padding:7px 11px;text-align:left}button:hover{background:#ffffff1f}button:focus-visible,input:focus-visible{outline:2px solid ${C.ice};outline-offset:2px}.big{display:block;width:100%;margin-top:12px;padding:11px;text-align:center;font-weight:700;font-size:16px;background:${C.blue};border-color:#7fa8ff}.big:hover{background:linear-gradient(#74a4ff,#2f66de)}
.col{display:grid;gap:6px}.col button{display:flex;gap:10px;align-items:baseline}.col small{margin-left:auto;color:${C.dim};font-size:12.5px}.seg{display:flex;gap:6px}.seg button{flex:1;text-align:center;padding:6px 4px;font-size:13.5px}.seg button[aria-pressed=true]{background:#2b2413;border-color:${C.warn};color:${C.warn};font-weight:700}
label{display:flex;gap:9px;align-items:center;padding:4px 0;cursor:pointer}input{width:17px;height:17px;accent-color:#4f86f7}
body.wide{grid-template-columns:1fr}body.wide aside{display:none}body.wide main{padding:0}#back{display:none;position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9;background:#0a1531e6}body.wide #back{display:block;opacity:.35}body.wide #back:hover{opacity:1}
@media (max-width:900px){body{grid-template-columns:1fr}main{height:62vh}aside{height:auto;border:0}}
</style></head><body><main><div id="hold"><iframe title="방송 화면"></iframe></div></main><aside><h1>라이브 연출 시안</h1><p>방송 틀은 지금 봇의 것 그대로고, 후원 연출만 새로 얹었어요. 글과 채팅은 예시예요.</p>
<button class="big" data-go="show">▶ 처음부터 이어 보기 (1분 남짓)</button>
<h2>하나씩 보기</h2><div class="col"><button data-go="s">작은 후원<small>10cr</small></button><button data-go="m">중간 후원<small>50cr</small></button><button data-go="l">큰 후원<small>200cr</small></button><button data-go="cut">대박 후원 ① 컷인<small>500cr</small></button><button data-go="tear">대박 후원 ② 화면 찢기<small>500cr</small></button><button data-go="goal1">목표 달성 ① 띠<small>5초</small></button><button data-go="goal">목표 달성 ② 엔딩 컷신<small>12초</small></button><button data-go="start">방송 켜는 순간</button><button data-go="end">방송 끝 ① 잘된 날</button><button data-go="quiet">방송 끝 ② 조용한 날</button></div>
<h2>넣고 빼기</h2><label><input type="checkbox" data-o="pin" checked>고정 슈퍼챗 (채팅 위에 남는 이름)</label><label><input type="checkbox" data-o="act" checked>인물 반응 (표정 · 톡 튀기 · 기호)</label><label><input type="checkbox" data-o="rise" checked>떠오르는 하트와 박수</label><label><input type="checkbox" data-o="goal" checked>목표 막대</label><label><input type="checkbox" data-o="sound" checked>소리</label>
<h2>나온 사람</h2><div class="seg" data-seg="n"><button data-v="1">1명</button><button data-v="2">2명</button><button data-v="3" aria-pressed="true">3명</button></div>
<h2>세기</h2><div class="seg" data-seg="power"><button data-v="0.5">은은하게</button><button data-v="1" aria-pressed="true">보통</button><button data-v="1.7">화려하게</button></div>
<h2>화면</h2><div class="seg" data-seg="size"><button data-v="full" aria-pressed="true">전체화면</button><button data-v="msg">메시지 안</button><button data-v="slim">좁은 창</button></div>
<button class="big" id="wide" style="background:#ffffff10;border-color:${C.line};font-size:14.5px;font-weight:600">⛶ 창에 꽉 채워 보기</button></aside><button id="back">← 단추 다시 보기 (Esc)</button>
<script>
const DOC=${JSON.stringify({ full: doc(true), msg: doc(false) }).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')};
const SIZE={full:[1680,945],msg:[860,900],slim:[390,800]},f=document.querySelector('iframe'),hold=document.getElementById('hold'),opt={pin:true,act:true,rise:true,goal:true,sound:true,power:1,big:'tear',end:'film',n:3};let size='full';
const tell=(m)=>f.contentWindow.postMessage(m,'*');
function fit(){const m=document.querySelector('main'),st=getComputedStyle(m),W=m.clientWidth-2*parseFloat(st.paddingLeft),H=m.clientHeight-2*parseFloat(st.paddingTop);let [w,h]=SIZE[size];if(size==='full'&&document.body.classList.contains('wide')){w=Math.max(1200,innerWidth);h=w*innerHeight/innerWidth}const k=Math.min(W/w,H/h,size==='full'?9:1);f.style.width=w+'px';f.style.height=h+'px';f.style.transform='scale('+k+')';hold.style.width=w*k+'px';hold.style.height=h*k+'px'}
function load(){f.onload=()=>tell({opt});f.srcdoc=DOC[size==='full'?'full':'msg'];fit()}
document.addEventListener('click',(e)=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.go){if(/^(cut|tear)$/.test(b.dataset.go))opt.big=b.dataset.go;if(/^goal/.test(b.dataset.go))opt.end=b.dataset.go==='goal'?'film':'band';tell({opt,go:b.dataset.go})}const s=b.closest('[data-seg]');if(s){s.querySelectorAll('button').forEach((x)=>x.setAttribute('aria-pressed',x===b));if(s.dataset.seg!=='size'){opt[s.dataset.seg]=Number(b.dataset.v);tell({opt})}else{size=b.dataset.v;load()}}});
document.addEventListener('change',(e)=>{const k=e.target.dataset.o;if(k){opt[k]=e.target.checked;tell({opt})}});
const wide=(x)=>{document.body.classList.toggle('wide',x);fit();if(x)f.contentWindow.focus()};document.getElementById('wide').onclick=()=>{wide(true);tell({opt,go:'show'})};document.getElementById('back').onclick=()=>wide(false);addEventListener('keydown',(e)=>{if(e.key==='Escape')wide(false)});addEventListener('message',(e)=>{if(e.data&&e.data.esc)wide(false)});addEventListener('resize',fit);load();
</script></body></html>`;
fs.writeFileSync(path.join(__dirname, '라이브-연출-시안.html'), PAGE);
console.log('라이브-연출-시안.html', Math.round(PAGE.length / 1024) + 'KB');
