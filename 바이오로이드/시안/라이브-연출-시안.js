// 라이브 연출 시안 만들기 — 진짜 vn.js · streamview.js가 만든 방송 틀에 후원 연출만 얹는다. node 바이오로이드/시안/라이브-연출-시안.js → 라이브-연출-시안.html
// 봇에는 아직 안 들어간다. 인물과 배경은 이 PC의 nai/가이드 연습 그림(옷 입은 로제 · 비올라)을 상대 경로로 부르고, 없으면 자리 그림이 나온다.
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../..');
const vn = require(root + '/core/vn.js'), A = require(root + '/core/assets.js'), S = JSON.parse(fs.readFileSync(root + '/바이오로이드/바이오로이드-스키마.json', 'utf8')), { C } = require(root + '/바이오로이드/skin.js');
const NAMES = { rose: '로제', viola: '비올라' }, PIC = '../../../nai/가이드 연습 그림/';
S.assets = { by: 'main', packs: [{ id: 'p', sep: '.', format: '<img="{name}">', slots: [{ id: 'who', values: Object.keys(NAMES) }, { id: 'emo', values: ['default', 'smile'] }] }] };
S.vn.names = NAMES;
const say = (img, t) => `<img="${img}">\n\n“${t}”`;
const TEXT = [
  say('rose.default', '안녕하세요, 오늘도 와 주셨네요. 난로 앞이라 오늘은 좀 따뜻해요.'), '로제가 카메라 각도를 고쳐 잡고 소파에 앉았다.',
  say('viola.default', '오늘은 질문을 받을게요. 아무거나 물어봐 주세요.'), '비올라가 찻잔을 내려놓고 화면을 들여다봤다.',
  say('rose.default', '어, 밤샘농부 님. 고마워요. 님도 오늘 고생 많으셨어요.'), '로제가 작게 손을 흔들었다.',
  say('viola.default', '조합원3 님은 오븐 값을 보태 주셨네요. 이제 정말 얼마 안 남았어요.'), '둘은 화면 아래의 목표 막대를 나란히 내려다봤다.',
  say('rose.default', '…잠깐만요. 이거 진짜예요? 비올라, 이거 봐요!'), '로제가 소파에서 벌떡 일어났다.',
  say('rose.default', '오, 오백이요?! 저 지금 잘못 본 거 아니죠?'), '채팅창이 한꺼번에 터졌다.',
].join('\n\n');
const names = ['rose.default', 'rose.smile', 'viola.default', 'viola.smile', 'bg.lounge'];
const src = (n) => encodeURI(PIC + ({ 'bg.lounge': 'bg.home.webp', 'rose.default': 'rose.default.png', 'rose.smile': 'rose.smile.png' }[n] || `${n}.webp`));
const words = { place: 'lounge', time: 'night', weather: 'clear' };
function frame(full) {
  const r = vn.renderVnMessage(TEXT, {
    cfg: vn.vnConfig(S), n: 1, assetSet: A.assetNameSet(names), picks: new Map(), packs: S.assets.packs, startWords: words, startPlace: '휴게실', endWords: words, endPlace: '휴게실', prevChars: [], statusHtml: '', statusTop: false,
    buttons: [{ icon: '📟', label: '태블릿' }, { icon: '🌙', label: '하루 마감' }, { icon: '⏹', label: '방송 끝내기' }], fs: full ? { paged: true, center: false } : null, fsOk: true, at: { i: 0, age: 99999 },
    cast: { live: { title: '저녁 방송', host: '로제', with: '비올라', topic: '질문 받기', sub: '', viewers: 128, from: 1 }, chat: [], tools: true, post: true },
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
.sim-cast-ft{transition:opacity .3s}.sim-vn-live:has(.cfx-l,.cfx-cur,.cfx-end,.cfx-x) .sim-cast-ft{opacity:0}.sim-cast-chat,.sim-vn-menu{transition:opacity .15s}.sim-vn-live:has(.cfx-x) :is(.sim-cast-chat,.sim-vn-menu){opacity:0}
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
.cfx-x img.fc{position:absolute;left:var(--x);top:var(--y);width:var(--w);max-width:none;height:auto;transform:translate(calc(var(--fx)*-1),calc(var(--fy)*-1))}
.cfx-x .bk{position:absolute;inset:0;background:radial-gradient(circle at 38% 50%,#f03a5f,#a5123a 42%,#2b0411 88%);overflow:hidden}.cfx-x .bk::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,#19020a 32%,transparent 36%) 0 0/2.6cqh 2.6cqh;mask-image:linear-gradient(115deg,#000,transparent 34%,transparent 62%,#000);opacity:.55}
.cfx-x .bk::after,.cfx-c .ln{content:"";position:absolute;inset:-40%;background:repeating-conic-gradient(from 0deg at 45% 50%,rgba(255,255,255,.34) 0 .45deg,transparent .45deg 4.1deg,rgba(20,0,8,.6) 4.1deg 5.3deg,transparent 5.3deg 8.7deg,rgba(255,226,150,.4) 8.7deg 9deg,transparent 9deg 13deg);mask-image:radial-gradient(circle at 45% 50%,transparent 17%,#000 44%);animation:cfx-jit .21s steps(1) infinite}
.cfx-x .hf{position:absolute;inset:0;filter:drop-shadow(0 .8cqh 1.6cqh rgba(0,0,0,.75))}.cfx-x .hf>*{position:absolute;inset:0}.cfx-x .pp{background:linear-gradient(170deg,#fffdf6,#d9d2c4)}.cfx-x .hf .sim-vn-layer{z-index:auto}
.cfx-x .up{animation:cfx-tup var(--t) both}.cfx-x .dn{animation:cfx-tdn var(--t) both}.cfx-t{--t:4.5s;animation:cfx-fade .2s 4.3s both}
.cfx-t .fw{position:absolute;inset:0;filter:drop-shadow(.42cqh 0 0 #fff) drop-shadow(-.42cqh 0 0 #fff) drop-shadow(0 -.42cqh 0 #fff) drop-shadow(1.6cqh 1.2cqh 0 rgba(20,0,8,.75));animation:cfx-slam .34s cubic-bezier(.1,.9,.3,1) .42s both,cfx-push 3.6s linear .76s both}
.cfx-fl{position:absolute;inset:0;background:#fff;opacity:0;animation:cfx-flash .3s ease-out .24s}.soft .cfx-fl{display:none}
.cfx-t .cfx-tx{animation:cfx-br2 .22s cubic-bezier(.7,0,1,.6) 3.62s forwards;translate:0 -50%;transform:none;rotate:-5deg}.cfx-tx{position:absolute;right:5%;top:50%;max-width:54%;transform:translateY(-50%) rotate(-5deg);text-align:right;color:#fff}.cfx-tx>*{display:block;width:fit-content;margin-left:auto}
.cfx-tx b{padding:.5cqh 2.4cqh;background:#12060b;clip-path:polygon(3% 0,100% 0,97% 100%,0 100%);font-size:max(14px,min(4cqh,4cqw));animation:cfx-tag .25s ease-out .95s both}
.cfx-tx em{margin-top:-.6cqh;font:italic 400 min(25cqh,19cqw)/1.02 Impact,"Arial Black","Malgun Gothic",sans-serif;letter-spacing:-.01em;padding-right:.05em;color:#ffe27a;-webkit-text-stroke:1.5cqh #12060b;paint-order:stroke fill;filter:drop-shadow(.9cqh .9cqh 0 #d81e46);animation:cfx-stomp .3s cubic-bezier(.3,0,.2,1) 1.1s both}
.cfx-tx q{quotes:none;margin-top:1.2cqh;padding:.7cqh 2.4cqh;background:#fff;color:#12060b;font-weight:700;font-size:max(13px,min(3.3cqh,3.6cqw));clip-path:polygon(0 0,99% 0,100% 100%,2% 100%);animation:cfx-tag .25s ease-out 1.5s both}
.cfx-sh{position:absolute;left:45%;top:50%;width:var(--s);height:var(--s);background:var(--c);clip-path:polygon(50% 0,100% 82%,12% 100%);animation:cfx-shard .75s cubic-bezier(.1,.7,.3,1) var(--d) both}
@container (max-aspect-ratio:115/100){.cfx-t .cfx-tx{top:auto;bottom:7%;translate:none}.cfx-t img.fc{left:44%;top:43%}}
/* 컷인 */
.cfx-c .dk{position:absolute;inset:0;background:rgba(6,3,14,.8);animation:cfx-show .15s both}.cfx-c .ln{inset:-20% -40%;background:repeating-linear-gradient(174deg,transparent 0 2.2cqh,rgba(255,255,255,.2) 2.2cqh 2.5cqh,transparent 2.5cqh 6.3cqh,rgba(240,58,95,.35) 6.3cqh 7cqh,transparent 7cqh 11cqh);mask-image:none;animation:cfx-run .3s linear infinite}
.cfx-c .bd{position:absolute;left:-2%;right:-2%;top:var(--bt);height:var(--bh);background:#fff;clip-path:polygon(0 22%,100% 0,100% 78%,0 100%);animation:cfx-bl .26s cubic-bezier(.1,.8,.3,1) .12s both,cfx-br2 .24s cubic-bezier(.7,0,1,.6) 3.45s forwards}.cfx-c .bd.r{animation:cfx-br .26s cubic-bezier(.1,.8,.3,1) .3s both,cfx-bl2 .24s cubic-bezier(.7,0,1,.6) 3.45s forwards}
.cfx-c .bi{position:absolute;inset:1cqh 0;overflow:hidden;clip-path:polygon(0 22%,100% 0,100% 78%,0 100%);background:linear-gradient(100deg,#f03a5f,#8a0d2c 70%,#3a0515)}.cfx-c .r .bi{background:linear-gradient(260deg,#5c93ff,#1d3f9c 70%,#0b1939)}.cfx-c .bi::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(172deg,transparent 0 1.7cqh,rgba(255,255,255,.28) 1.7cqh 2cqh,transparent 2cqh 5.1cqh);animation:cfx-run .24s linear infinite}
.cfx-c .fw{position:absolute;inset:0;animation:cfx-pan 3.4s cubic-bezier(.05,.75,.3,1) .15s both}.cfx-c .r .fw{animation-name:cfx-pan2}
.cfx-c .cfx-tx{top:auto;bottom:5%;transform:rotate(-5deg);animation:cfx-fade .18s 3.4s both}.cfx-c{animation:cfx-fade .2s 3.6s both}.cfx-c .cfx-fl{animation-delay:.1s}
@keyframes cfx-jit{0%{transform:rotate(0)}33%{transform:rotate(2.3deg)}66%{transform:rotate(-1.9deg)}}@keyframes cfx-run{to{transform:translateX(9%)}}
@keyframes cfx-tup{0%,5%{transform:none;animation-timing-function:cubic-bezier(.1,.8,.3,1)}12%{transform:translate(-3%,-43%) rotate(-3.5deg)}16%{transform:translate(-2%,-39%) rotate(-2.6deg);animation-timing-function:linear}86%{transform:translate(-2.6%,-42%) rotate(-3deg);animation-timing-function:cubic-bezier(.7,0,1,.5)}92%,100%{transform:none}}
@keyframes cfx-tdn{0%,5%{transform:none;animation-timing-function:cubic-bezier(.1,.8,.3,1)}12%{transform:translate(3%,43%) rotate(-3deg)}16%{transform:translate(2%,39%) rotate(-2.2deg);animation-timing-function:linear}86%{transform:translate(2.6%,42%) rotate(-2.6deg);animation-timing-function:cubic-bezier(.7,0,1,.5)}92%,100%{transform:none}}
@keyframes cfx-slam{from{opacity:0;transform:translateX(26%) scale(1.5)}}@keyframes cfx-push{to{transform:scale(1.07)}}@keyframes cfx-flash{0%{opacity:.9}100%{opacity:0}}@keyframes cfx-tag{from{opacity:0;transform:translateX(40%)}}@keyframes cfx-stomp{0%{opacity:0;transform:scale(3.2)}70%{opacity:1;transform:scale(.94)}100%{transform:none}}@keyframes cfx-shard{from{transform:scale(.2)}to{transform:translate(var(--dx),var(--dy)) rotate(var(--r));opacity:0}}
@keyframes cfx-bl{from{transform:translateX(-110%)}}@keyframes cfx-br{from{transform:translateX(110%)}}@keyframes cfx-bl2{to{transform:translateX(-110%)}}@keyframes cfx-br2{to{transform:translateX(110%)}}@keyframes cfx-pan{from{transform:translateX(-22%)}to{transform:translateX(2%)}}@keyframes cfx-pan2{from{transform:translateX(22%)}to{transform:translateX(-2%)}}
.cfx-pin.k-x{background:linear-gradient(100deg,#12060b,#a5123a 60%,#f03a5f);box-shadow:inset 0 0 0 1.5px #ffe27a}.cfx-pin.k-x em{color:#ffe27a}.sim-cast-g.cfx-gx .sim-cast-tx{border-color:#ffe27a;background:linear-gradient(100deg,#12060b,#a5123a)}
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
.cfx-end{position:absolute;inset:0;z-index:4;display:grid;place-items:center;background:rgba(5,9,26,.78);animation:cfx-show .6s both}.cfx-end>div{width:min(88%,520px);padding:24px 30px;border-radius:16px;background:linear-gradient(180deg,#16305f,#0b1939);box-shadow:0 0 0 1px #7f97c4,0 18px 50px rgba(0,0,0,.6);animation:cfx-up .5s .15s both}.cfx-end h3{margin:0 0 14px;font-size:22px}.cfx-end dl{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:0 0 16px}.cfx-end dt{color:${C.dim};font-size:13px}.cfx-end dd{margin:0;font-size:25px;font-weight:800;font-variant-numeric:tabular-nums}.cfx-end ul{list-style:none;margin:0;padding:12px 0 0;border-top:1px solid #2c4988}.cfx-end li{display:flex;gap:12px;padding:3px 0}.cfx-end li em{margin-left:auto;font-style:normal;font-weight:800;color:#ffdf9e}.cfx-end small{color:${C.dim};font-size:14px}
@keyframes cfx-in{from{transform:translateX(-105%)}}@keyframes cfx-out{to{transform:translateX(-105%)}}@keyframes cfx-fade{to{opacity:0}}@keyframes cfx-show{from{opacity:0}}@keyframes cfx-open{from{clip-path:inset(50% 0);opacity:0}to{clip-path:inset(-4px 0)}}@keyframes cfx-up{from{opacity:0;transform:translateY(16px)}}@keyframes cfx-stamp{from{opacity:0;transform:scale(2.1)}}
@keyframes cfx-sheen{to{left:120%}}@keyframes cfx-flip{0%{transform:rotateY(0)}100%{transform:rotateY(360deg)}}@keyframes cfx-spin{to{transform:rotate(360deg)}}@keyframes cfx-fall{to{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}@keyframes cfx-burst{0%{transform:scale(.3)}100%{transform:translate(var(--dx),var(--dy)) scale(.9);opacity:0}}
@keyframes cfx-hop{0%,100%{transform:translateX(-50%)}25%{transform:translateX(-50%) scale(1.012,.975)}55%{transform:translateX(-50%) scale(.985,1.055)}80%{transform:translateX(-50%) scale(1.005,.99)}}
@keyframes cfx-mark{0%{opacity:0;transform:scale(.2) rotate(-20deg)}18%{opacity:1;transform:scale(1.15) rotate(8deg)}30%,75%{opacity:1;transform:scale(1) rotate(4deg)}100%{opacity:0;transform:translateY(-18px) rotate(4deg)}}
@keyframes cfx-rise{0%{opacity:0;transform:translate(0,20px) scale(.6)}15%{opacity:1}60%{opacity:.95}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.1)}}
@keyframes cfx-pin{from{opacity:0;transform:translateY(-14px) scale(.9)}}@keyframes cfx-drain{to{transform:scaleX(0)}}@keyframes cfx-bump{35%{background:rgba(60,120,200,.9)}}@keyframes cfx-doorl{to{transform:translateX(-101%)}}@keyframes cfx-doorr{to{transform:translateX(101%)}}
@keyframes cfx-quake{0%,100%{transform:none}20%{transform:translate(-6px,3px)}40%{transform:translate(5px,-3px)}60%{transform:translate(-4px,-2px)}80%{transform:translate(3px,2px)}}.cfx-quake .sim-vn-layers{animation:cfx-quake .45s linear}
body.pins.full .sim-cast-chat{top:104px!important}body.pins.msg .sim-cast-chat{top:92px!important}.sim-cast-list{transition:height .45s ease}body.pins .sim-cast-list{height:6.3em!important}body.pins.msg .sim-cast-list{height:5.4em!important}
body.msg .cfx-card{bottom:66px;font-size:15px;min-width:240px;max-width:74%}body.msg .cfx-m{min-width:290px}body.msg .cfx-m .cfx-hd em{font-size:22px}body.msg .cfx-m q{font-size:15.5px}body.msg .cfx-l{bottom:19%;padding:9px 14px 12px}body.msg .cfx-l b{font-size:16px}body.msg .cfx-l em{font-size:42px}body.msg .cfx-l q{font-size:16px}body.msg .cfx-goal{height:18px;font-size:11.5px}body.msg .cfx-pins{top:45px;left:9px;font-size:13px}body.msg .cfx-cur b{font-size:27px}body.msg .cfx-rise{font-size:24px}
@media (max-width:760px){.cfx-card{bottom:62px!important;max-width:92%!important}.cfx-l{bottom:20px!important;padding:6px 12px 9px!important}.cfx-l b{font-size:14.5px!important}.cfx-l em{font-size:31px!important}.cfx-l q{font-size:14.5px!important}.cfx-pins{max-width:calc(100% - 150px);font-size:12.5px!important}.cfx-pin{padding:3px 10px 6px}.cfx-end>div{padding:16px 18px}.cfx-end dd{font-size:20px}}
@media (prefers-reduced-motion:reduce){.cfx-bit,.cfx-spark,.cfx-rise{display:none}.cfx-rays,.sim-vn-ch.cfx-hop,.sim-vn-ch.cfx-hop2,.cfx-quake .sim-vn-layers{animation:none!important}}
`;

// 화면(iframe) 안에서 도는 것 — 시안 전용. 봇에 넣을 때는 이 일을 어댑터와 CSS가 나눠 맡는다
function inside() {
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; return e; };
  const stage = $('.sim-vn-stage'), list = $('.sim-cast-list'), fx = el('cfx'), pins = el('cfx-pins'), goal = el('cfx-goal', '<b>오늘의 목표</b>휴게실 새 오븐<i></i><span></span>'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  fx.append(el('cfx-dark'), goal, pins); stage.append(fx);
  const opt = { pin: true, act: true, rise: true, goal: true, sound: true, power: 1, big: 'tear' }, G = { have: 120, need: 300, view: 128 }, HUES = [0, 1, 2, 3, 4, 5];
  let T = [], F = [], ac = null, line = 0;
  const later = (ms, f, box = T) => box.push(setTimeout(f, ms)), rnd = (a, b) => a + Math.random() * (b - a), won = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  $$('.sim-vn-ch').forEach((e) => { e.dataset.src = e.getAttribute('src'); e.onerror = () => { e.onerror = null; e.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 832 1216"><path d="M296 1216V760c-34-70-50-190-36-300 10-70 70-104 156-104s146 34 156 104c14 110-2 230-36 300v456z" fill="' + (/rose/.test(e.dataset.src) ? '#6f7fb8' : '#a07fb8') + '"/><circle cx="416" cy="210" r="126" fill="' + (/rose/.test(e.dataset.src) ? '#6f7fb8' : '#a07fb8') + '"/></svg>'); }; if (e.complete && !e.naturalWidth) e.onerror(); });

  // ── 소리 (그 자리에서 만든다) ──
  const tone = (f, at, len, type = 'triangle', vol = 0.2) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.05); };
  const bell = (f, at, len, vol = 0.13) => { tone(f, at, len, 'sine', vol); tone(f * 2.01, at, len * 0.6, 'sine', vol * 0.4); tone(f * 3.02, at, len * 0.3, 'sine', vol * 0.18); };
  const SND = {
    s: () => { bell(988, 0, 0.35); bell(1319, 0.09, 0.7); },
    m: () => { [784, 988, 1175, 1568].forEach((f, i) => bell(f, i * 0.085, 0.9)); },
    l: () => { [523, 659, 784].forEach((f) => tone(f, 0, 0.3, 'sawtooth', 0.085)); [587, 740, 880].forEach((f) => tone(f, 0.22, 0.26, 'sawtooth', 0.085)); [659, 831, 988, 1319].forEach((f) => tone(f, 0.44, 1.5, 'sawtooth', 0.085)); for (let i = 0; i < 12; i++) bell(1319 * [1, 1.26, 1.5, 2][i % 4], 0.5 + i * 0.09, 0.8, 0.085); },
    x: () => {
      const t = ac.currentTime, buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const hiss = (at, len, from, to, vol) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(from, t + at); f.frequency.exponentialRampToValueAtTime(to, t + at + len); g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); s.connect(f).connect(g).connect(ac.destination); s.start(t + at); s.stop(t + at + len); };
      const thud = (at, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(170, t + at); o.frequency.exponentialRampToValueAtTime(42, t + at + 0.28); g.gain.setValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.4); o.connect(g).connect(ac.destination); o.start(t + at); o.stop(t + at + 0.45); };
      if (opt.big === 'tear') hiss(0.2, 0.34, 900, 5200, 0.4); else { hiss(0.1, 0.22, 4000, 700, 0.4); hiss(0.28, 0.22, 700, 4000, 0.35); }
      thud(0.42, 0.34); hiss(1.08, 0.18, 2600, 500, 0.35); thud(1.1, 0.4); [330, 494, 659, 988].forEach((f) => tone(f, 1.12, 1.1, 'sawtooth', 0.06)); for (let i = 0; i < 10; i++) bell(1319 * [1, 1.26, 1.5, 2][i % 4], 1.5 + i * 0.08, 0.8, 0.06);
    },
    goal: () => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => bell(f, i * 0.1, 1.2, 0.11)); },
    on: () => { bell(659, 0, 0.5, 0.1); bell(880, 0.16, 0.9, 0.1); }, off: () => { bell(880, 0, 0.5, 0.09); bell(659, 0.2, 1.1, 0.09); },
  };
  const play = (k) => { if (!opt.sound) return; try { ac ??= new AudioContext(); ac.resume(); SND[k](); } catch { /* 소리 없이 */ } };

  // ── 조각 ──
  const lit = () => $('.sim-vn-lon') || $('.sim-vn-layer');
  function page(i) { const at = $$('.sim-vn-pg')[i], k = /sim-vn-pl-(\d+)/.exec(at.className)[1]; $$('.sim-vn-layer').forEach((e) => e.classList.toggle('sim-vn-lon', e.classList.contains('sim-vn-l-' + k))); $$('.sim-vn-pg').forEach((e, k) => { e.classList.toggle('sim-vn-at', k === i); e.classList.toggle('sim-vn-done', k === i); }); const n = $('.sim-vn-pgno'); if (n) n.textContent = `${i + 1} / ${$$('.sim-vn-pg').length}`; const box = $('.sim-vn-box'); if (document.body.classList.contains('msg')) { box.scrollTo({ top: box.scrollTop + at.getBoundingClientRect().top - box.getBoundingClientRect().top - 12, behavior: 'smooth' }); } else box.scrollTop = box.scrollHeight; }
  function chat(w, b, paid, k) {
    const e = el(`sim-cast-ln sim-cast-${paid ? 'g cfx-g' + k : 'c' + HUES[line++ % 6]}`); e.style.setProperty('--simcast', 0); e.innerHTML = `<div class="sim-cast-in"><div class="sim-cast-tx">${paid ? `<em>${won(paid)}cr</em>` : ''}<b>${w}</b> <span>${b}</span></div></div>`; list.append(e);
    e.offsetHeight; e.style.setProperty('--simcast', 1); while (list.children.length > 14) list.firstChild.remove();
  }
  const FLOOD = { s: ['오 첫 후원', 'ㅋㅋ 훈훈하네'], m: ['오븐 간다', '조합원3 통 크네', '빵 냄새 나는 듯ㅋㅋ'], x: ['미친', 'ㅁㅊㅁㅊㅁㅊ', '오백????', '방송 찢었다', '새벽손님 정체가 뭐임', '로제 표정ㅋㅋㅋㅋ', '전설의 시작', '이걸 라이브로 보네'], l: ['??????', 'ㄷㄷㄷㄷ', '언덕너머 누구임', '와 미쳤다', '오븐 샀다 끝', '로제 놀란 거 봐ㅋㅋ', '박수 쳐라'] };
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
  function clearFx() { F.forEach(clearTimeout); F = []; $$('.cfx-x,.cfx-card,.cfx-l,.cfx-bit,.cfx-spark,.cfx-mark,.cfx-rise,.cfx-cur,.cfx-end', fx).forEach((e) => e.remove()); stage.classList.remove('cfx-hot', 'cfx-quake'); $$('.sim-vn-ch').forEach((c) => { if (c.dataset.src && !/^data:/.test(c.src)) c.src = c.dataset.src; c.classList.remove('cfx-hop', 'cfx-hop2'); }); }

  // ── 연출 ──
  const GIFT = { s: ['밤샘농부', 10, '오늘도 고생 많았어요'], m: ['조합원3', 50, '오븐 사는 데 보태세요!'], l: ['언덕너머', 200, '두 분 덕에 하루를 버텨요. 오븐 꼭 사세요'], x: ['새벽손님', 500, '오늘 방송 최고였어요!'] };
  const FACE = { 'rose.default': [50, 29.5], 'rose.smile': [50.5, 32.5], viola: [40, 31.5] };   // 그림에서 두 눈 사이의 자리(%) — 봇에 넣을 때는 사람마다 한 번 적는 값
  const face = (c, x, y, w) => { const src = c.dataset.src.replace('default', 'smile'), k = /rose/.test(src) ? 'rose.smile' : 'viola', [a, b] = FACE[k]; return `<span class="fw"><img class="fc" alt="" src="${src}" style="--x:${x};--y:${y};--w:${w};--fx:${a}%;--fy:${b}%"></span>`; };
  // 찢긴 금 — 왼쪽 아래에서 오른쪽 위로. 종이 가장자리(흰 면)는 그림보다 조금 더 나온다
  function jag() { const n = 26, line = [], edge = []; for (let i = 0; i <= n; i++) { const x = i / n * 100, y = 60 - x * 0.2 + rnd(-2.6, 2.6) * (i % 2 ? 1 : 0.5); line.push([x, y]); edge.push([x, rnd(0.9, 2.6)]); } const pt = (l) => l.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(','), up = (o) => `polygon(0 0,100% 0,${pt(line.map(([x, y], i) => [x, y + (o ? edge[i][1] : 0)]).reverse())})`, dn = (o) => `polygon(${pt(line.map(([x, y], i) => [x, y - (o ? edge[i][1] : 0)]))},100% 100%,0 100%)`; return { up, dn }; }
  const shards = (n, d) => Array.from({ length: Math.round(n * opt.power) }, (_, i) => { const a = rnd(0, 6.28), far = rnd(25, 75); return `<i class="cfx-sh" style="--s:${rnd(1.6, 6)}cqh;--c:${['#fff', '#ffe27a', '#f03a5f', '#12060b'][i % 4]};--dx:${(Math.cos(a) * far).toFixed(0)}cqw;--dy:${(Math.sin(a) * far).toFixed(0)}cqh;--r:${rnd(-400, 400).toFixed(0)}deg;--d:${d}s"></i>`; }).join('');
  function jackpot(w, a, b) {
    const chars = $$('.sim-vn-ch', lit()), text = `<div class="cfx-tx"><b>${w}</b><em>${won(a)}cr</em><q>${b}</q></div>`, tear = opt.big === 'tear', e = el(`cfx-x ${tear ? 'cfx-t' : 'cfx-c'}${opt.power < 1 ? ' soft' : ''}`);
    if (tear) {
      const j = jag(), layer = lit().className.replace('sim-vn-was', ''), scene = () => `<div class="${layer}">${$('.sim-vn-scene', lit()).outerHTML}</div>`;
      e.innerHTML = `<div class="q"><div class="bk"></div>${face(chars[0], '33%', '50%', 'max(118cqh,92cqw)')}${shards(18, 0.3)}<div class="hf up"><div class="pp" style="clip-path:${j.up(1)}"></div><div style="clip-path:${j.up(0)}">${scene()}</div></div><div class="hf dn"><div class="pp" style="clip-path:${j.dn(1)}"></div><div style="clip-path:${j.dn(0)}">${scene()}</div></div>${text}</div><div class="cfx-fl"></div>`;
    } else {
      const two = chars.length > 1, band = (c, cls, t, h, x) => `<div class="bd ${cls}" style="--bt:${t};--bh:${h}"><div class="bi">${face(c, x, '50%', two ? 'max(135cqh,105cqw)' : 'max(165cqh,125cqw)')}</div></div>`;
      e.innerHTML = `<div class="q"><div class="dk"></div><div class="ln"></div>${two ? band(chars[0], '', '5%', '39%', '40%') + band(chars[1], 'r', '37%', '39%', '56%') : band(chars[0], '', '17%', '48%', '45%')}${shards(18, 0.35)}${text}</div><div class="cfx-fl"></div>`;
    }
    fx.append(e); return tear ? 4500 : 3800;
  }
  function gift(k) {
    clearFx(); const [w, a, b] = GIFT[k], was = G.have < G.need;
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
  function reach() { clearFx(); if (!opt.goal) return; G.have = Math.max(G.have, G.need); paint(); play('goal'); const e = el('cfx-l cfx-goalup', '<b>오늘의 목표</b><em>달성!</em><q>휴게실 새 오븐</q>'); e.style.setProperty('--stay', '4.4s'); fx.append(e); confetti(36); later(200, () => react('m'), F); rise(12); later(5000, () => e.remove(), F); }
  function start() { clearFx(); const e = el('cfx-cur', '<div><b>저녁 방송</b><span>곧 시작합니다</span></div>'); fx.append(e); later(1700, () => { play('on'); e.classList.add('go'); const t = $('.sim-cast-top'); t.classList.remove('cfx-stamp'); t.offsetHeight; t.classList.add('cfx-stamp'); }, F); later(2500, () => e.remove(), F); }
  function end() { clearFx(); play('off'); fx.append(el('cfx-end', `<div><h3>오늘 방송은 여기까지</h3><dl><div><dt>최고 시청자</dt><dd>${won(G.view)}명</dd></div><div><dt>후원</dt><dd>760cr</dd></div><div><dt>목표</dt><dd>${G.have >= G.need ? '달성' : Math.round(G.have / G.need * 100) + '%'}</dd></div></dl><ul><li><small>고마운 분</small></li><li>새벽손님<em>500cr</em></li><li>언덕너머<em>200cr</em></li><li>조합원3<em>50cr</em></li></ul></div>`)); }
  function reset(keep) { T.forEach(clearTimeout); T = []; clearFx(); if (keep) return; $$('.cfx-pin', pins).forEach((e) => e.remove()); document.body.classList.remove('pins'); list.innerHTML = ''; line = 0; Object.assign(G, { have: 40, view: 128 }); paint(); page(0); }
  const rest = () => { reset(); page(3); ['오늘 무슨 방송임', '난로 앞이네 부럽다', '비올라 머리 묶었다', '질문 받는대'].forEach((t, i) => chat(['ㅇㅇ', '야간근무', '우유맛집', '배달3호'][i], t)); };
  function show() {
    reset(); start();
    const say = [[2900, 'ㅇㅇ', '왔다'], [3700, '야간근무', '난로 앞이네 부럽다'], [4900, '우유맛집', '오늘 둘이 같이 하는 거임?'], [7300, '배달3호', '질문: 저녁 뭐 먹음'], [8300, '심심', '비올라 머리 묶었다'], [15800, '익명7', '농부님 답 받았네ㅋㅋ'], [23800, '물레방아', '얼마 남음?'], [24900, 'ㅇㅇ', '10cr'], [39700, '우유맛집', '오늘 레전드네'], [40600, '배달3호', '첫 빵은 뭐 구움?']];
    for (const [t, w, b] of say) later(t, () => chat(w, b));
    [[5200, 1], [6700, 2], [8300, 3], [14000, 4], [16000, 5], [22600, 6], [24800, 7], [29000, 8], [31400, 9], [45500, 10], [50200, 11]].forEach(([t, k]) => later(t, () => page(k))); later(9600, () => gift('s')); later(17400, () => gift('m')); later(26200, () => gift('l')); later(34600, () => reach()); later(42000, () => gift('x')); later(54500, () => { end(); top.postMessage({ done: 1 }, '*'); });
  }
  const DO = { show, start: () => { reset(true); start(); }, s: () => { reset(true); gift('s'); }, m: () => { reset(true); gift('m'); }, l: () => { reset(true); gift('l'); }, cut: () => { opt.big = 'cut'; reset(true); gift('x'); }, tear: () => { opt.big = 'tear'; reset(true); gift('x'); }, goal: () => { reset(true); reach(); }, end: () => { reset(true); end(); }, rest };
  addEventListener('message', (e) => { const d = e.data || {}; if (d.opt) { Object.assign(opt, d.opt); if (!opt.pin) { $$('.cfx-pin', pins).forEach((x) => x.remove()); document.body.classList.remove('pins'); } paint(); } if (d.go && DO[d.go]) DO[d.go](); });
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
<button class="big" data-go="show">▶ 처음부터 이어 보기 (55초)</button>
<h2>하나씩 보기</h2><div class="col"><button data-go="s">작은 후원<small>10cr</small></button><button data-go="m">중간 후원<small>50cr</small></button><button data-go="l">큰 후원<small>200cr</small></button><button data-go="cut">대박 후원 ① 컷인<small>500cr</small></button><button data-go="tear">대박 후원 ② 화면 찢기<small>500cr</small></button><button data-go="goal">목표 달성</button><button data-go="start">방송 켜는 순간</button><button data-go="end">방송 끝</button></div>
<h2>넣고 빼기</h2><label><input type="checkbox" data-o="pin" checked>고정 슈퍼챗 (채팅 위에 남는 이름)</label><label><input type="checkbox" data-o="act" checked>인물 반응 (표정 · 톡 튀기 · 기호)</label><label><input type="checkbox" data-o="rise" checked>떠오르는 하트와 박수</label><label><input type="checkbox" data-o="goal" checked>목표 막대</label><label><input type="checkbox" data-o="sound" checked>소리</label>
<h2>세기</h2><div class="seg" data-seg="power"><button data-v="0.5">은은하게</button><button data-v="1" aria-pressed="true">보통</button><button data-v="1.7">화려하게</button></div>
<h2>화면</h2><div class="seg" data-seg="size"><button data-v="full" aria-pressed="true">전체화면</button><button data-v="msg">메시지 안</button><button data-v="slim">좁은 창</button></div>
<button class="big" id="wide" style="background:#ffffff10;border-color:${C.line};font-size:14.5px;font-weight:600">⛶ 창에 꽉 채워 보기</button></aside><button id="back">← 단추 다시 보기 (Esc)</button>
<script>
const DOC=${JSON.stringify({ full: doc(true), msg: doc(false) }).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')};
const SIZE={full:[1680,945],msg:[860,900],slim:[390,800]},f=document.querySelector('iframe'),hold=document.getElementById('hold'),opt={pin:true,act:true,rise:true,goal:true,sound:true,power:1,big:'tear'};let size='full';
const tell=(m)=>f.contentWindow.postMessage(m,'*');
function fit(){const m=document.querySelector('main'),st=getComputedStyle(m),W=m.clientWidth-2*parseFloat(st.paddingLeft),H=m.clientHeight-2*parseFloat(st.paddingTop);let [w,h]=SIZE[size];if(size==='full'&&document.body.classList.contains('wide')){w=Math.max(1200,innerWidth);h=w*innerHeight/innerWidth}const k=Math.min(W/w,H/h,size==='full'?9:1);f.style.width=w+'px';f.style.height=h+'px';f.style.transform='scale('+k+')';hold.style.width=w*k+'px';hold.style.height=h*k+'px'}
function load(){f.onload=()=>tell({opt});f.srcdoc=DOC[size==='full'?'full':'msg'];fit()}
document.addEventListener('click',(e)=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.go){if(/^(cut|tear)$/.test(b.dataset.go))opt.big=b.dataset.go;tell({opt,go:b.dataset.go})}const s=b.closest('[data-seg]');if(s){s.querySelectorAll('button').forEach((x)=>x.setAttribute('aria-pressed',x===b));if(s.dataset.seg==='power'){opt.power=Number(b.dataset.v);tell({opt})}else{size=b.dataset.v;load()}}});
document.addEventListener('change',(e)=>{const k=e.target.dataset.o;if(k){opt[k]=e.target.checked;tell({opt})}});
const wide=(x)=>{document.body.classList.toggle('wide',x);fit();if(x)f.contentWindow.focus()};document.getElementById('wide').onclick=()=>{wide(true);tell({opt,go:'show'})};document.getElementById('back').onclick=()=>wide(false);addEventListener('keydown',(e)=>{if(e.key==='Escape')wide(false)});addEventListener('message',(e)=>{if(e.data&&e.data.esc)wide(false)});addEventListener('resize',fit);load();
</script></body></html>`;
fs.writeFileSync(path.join(__dirname, '라이브-연출-시안.html'), PAGE);
console.log('라이브-연출-시안.html', Math.round(PAGE.length / 1024) + 'KB');
