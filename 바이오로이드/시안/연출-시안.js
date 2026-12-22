// 연출 시안 만들기 — 진짜 vn.js가 만든 틀에 효과 CSS만 얹는다. node 바이오로이드/시안/연출-시안.js → 연출-시안.html
const fs=require('fs'),root=require('path').resolve(__dirname,'../..').replace(/\\/g,'/')+'/';const src=fs.readFileSync(root+'simcore.plugin.js','utf8');
(0,eval)(src.slice(src.indexOf('const SimCore = (() => {'),src.indexOf('(async () => {'))+'\n;globalThis.__SC=SimCore;');
const vn=__SC.require('vn'),A=__SC.require('assets'),S=require(root+'바이오로이드/바이오로이드-스키마.json'),N=require(root+'바이오로이드/에셋-이름.json');
const {C}=require(root+'바이오로이드/skin.js');
const line=(e,t)=>`<img="azki.nude.${e}">\n${t}`;
const text=[
 line('default','"일어나셨어요, 매니저님? 창밖을 보세요. 오늘은 하늘이 좋아요."'),
 '아침 햇살이 숙소 바닥에 길게 들어왔다. 복도 끝에서 보일러가 낮게 웅웅거렸다.',
 line('smile','"어제 거둔 콩으로 스튜를 끓였어요. 식기 전에 드세요."'),
 '접시를 내려놓던 손이 멈췄다. 창고 쪽에서 무언가 와르르 무너지는 소리가 났다.',
 line('surprised','"앗, 방금 그 소리 뭐예요?!"'),
 '창고 문을 열자 자루 귀퉁이마다 갉힌 자국이 있었다. 쥐 한 마리가 선반 뒤로 달아났다. 바닥에는 콩이 물결처럼 흩어져 있었고, 사료 포대 두 개는 옆구리가 터져 먼지를 뿜고 있었다. 벽 아래쪽에는 주먹만 한 구멍이 나 있었다. 지난주에 판자로 막아 둔 자리 바로 옆이었다. 아즈키가 빗자루를 고쳐 쥐고 한참 구멍을 노려보았다. 매니저는 흩어진 콩을 손으로 쓸어 모아 양동이에 담았다. 먹을 수 있는 것과 버릴 것을 가르는 데만 한참이 걸렸다. 창고 문틈으로 들어온 볕이 어느새 선반 끝까지 옮겨 가 있었다. 멀리서 마을 트럭이 지나가는 소리가 들렸다.',
 line('angry','"또 쥐예요! 이번 주만 두 번째라고요. 콩 자루가 다 뜯겼잖아요."'),
 '한참을 쓸고 닦은 뒤, 둘은 바람을 쐬러 언덕으로 올라갔다.',
 '난간 너머로 정제소 굴뚝과 밀밭이 한눈에 들어왔다.',
 line('embarrassed','"아까는 제가 너무 크게 소리쳤죠. …못 들은 걸로 해 주세요."'),
 '한동안 말이 없었다. 멀리서 마을 종소리가 들렸다.',
 line('sad','"이자 내는 날이 다가오면 자꾸 걱정이 돼요. 여기를 잃을까 봐."'),
 '매니저가 주머니에서 접힌 종이를 꺼내 보였다. 이번 주 이자 영수증이었다.',
 line('joyful','"벌써 내셨어요? 정말요? 그럼 오늘은 축제에 가도 되는 거죠!"'),
 '언덕 아래 광장에서 등불이 하나둘 켜지고 있었다.',
].join('\n\n');
const face=[...N.people.azki.face],names=[...face,'bg.quarters.day.clear','bg.overlook.day.clear'];
const r=vn.renderVnMessage(text,{cfg:vn.vnConfig(S),n:1,assetSet:A.assetNameSet(names),picks:new Map(),packs:S.assets.packs,startWords:{place:'quarters',time:'day',weather:'clear'},startPlace:'숙소',endWords:{place:'overlook',time:'day',weather:'clear'},endPlace:'언덕 전망대',moveAnchor:'난간 너머로 정제소 굴뚝과 밀밭이',prevChars:[],statusHtml:'',statusTop:false,buttons:[],fsOk:false,fs:null});
// ── 자리 그림 ──
const uri=(s)=>'data:image/svg+xml,'+encodeURIComponent(s).replace(/'/g,'%27').replace(/\(/g,'%28').replace(/\)/g,'%29');
const eye=(k)=>({default:'<ellipse cx="172" cy="150" rx="8" ry="12"/><ellipse cx="228" cy="150" rx="8" ry="12"/>',smile:'<path d="M160 152q12-16 24 0M216 152q12-16 24 0" fill="none" stroke="#17305f" stroke-width="6" stroke-linecap="round"/>',surprised:'<circle cx="172" cy="148" r="13"/><circle cx="228" cy="148" r="13"/>',angry:'<ellipse cx="172" cy="154" rx="8" ry="10"/><ellipse cx="228" cy="154" rx="8" ry="10"/><path d="M154 130l30 12M246 130l-30 12" stroke="#17305f" stroke-width="7" stroke-linecap="round"/>',embarrassed:'<path d="M160 154h24M216 154h24" stroke="#17305f" stroke-width="6" stroke-linecap="round"/><ellipse cx="156" cy="174" rx="15" ry="8" fill="#ff8fa3"/><ellipse cx="244" cy="174" rx="15" ry="8" fill="#ff8fa3"/>',sad:'<ellipse cx="172" cy="156" rx="8" ry="10"/><ellipse cx="228" cy="156" rx="8" ry="10"/><path d="M156 142l24-10M244 142l-24-10" stroke="#17305f" stroke-width="6" stroke-linecap="round"/>'}[k]);
const mouth={default:'M188 190h24',smile:'M184 186q16 16 32 0',surprised:'M193 192a7 9 0 1 0 14 0a7 9 0 1 0 -14 0',angry:'M184 196q16-14 32 0',embarrassed:'M186 192q7-7 14 0t14 0',sad:'M186 197q14-11 28 0',joyful:'M180 182q20 32 40 0z'};
const fig=(e)=>uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 760"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f93dd"/><stop offset="1" stop-color="#2b4c96"/></linearGradient></defs><path d="M106 760l22-330q-6-120 72-140q78 20 72 140l22 330z" fill="url(#g)"/><path d="M132 330q-52 60-46 214M268 330q52 60 46 214" fill="none" stroke="#5a7fce" stroke-width="32" stroke-linecap="round"/><rect x="182" y="222" width="36" height="60" fill="#f3dccb"/><path d="M96 270q-20-226 104-226t104 226q-104 40-208 0z" fill="#1f2f57"/><ellipse cx="200" cy="154" rx="70" ry="80" fill="#fbe8da"/><path d="M126 150q2-92 74-92t74 92q-30-46-74-48t-74 48z" fill="#2a3e70"/><g fill="#17305f">${eye(e==='joyful'?'smile':e)||eye('default')}</g><path d="${mouth[e]||mouth.default}" fill="${e==='joyful'||e==='surprised'?'#c8576b':'none'}" stroke="#a5485c" stroke-width="5" stroke-linecap="round"/></svg>`);
const room=uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="#c9b79c"/><rect y="640" width="1600" height="260" fill="#8d6f52"/><path d="M0 700h1600M0 780h1600" stroke="#7b5f45" stroke-width="5"/><rect x="180" y="130" width="420" height="330" fill="#eef7ff" stroke="#7a6249" stroke-width="20"/><path d="M190 380q140-90 400 0v72H190z" fill="#a9c98b"/><path d="M390 130v330M180 295h420" stroke="#7a6249" stroke-width="12"/><path d="M220 640l330 0 260 260H260z" fill="#fff3c4" opacity=".35"/><rect x="1080" y="430" width="440" height="250" rx="14" fill="#8a5f5a"/><rect x="1080" y="470" width="440" height="130" rx="14" fill="#dfe5ee"/><rect x="850" y="250" width="150" height="390" fill="#7a6249"/></svg>`);
const hill=uri(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb2ea"/><stop offset="1" stop-color="#f6e6c8"/></linearGradient></defs><rect width="1600" height="900" fill="url(#s)"/><ellipse cx="1240" cy="190" rx="110" ry="110" fill="#f3d3b0"/><ellipse cx="1240" cy="196" rx="210" ry="30" fill="none" stroke="#fff" stroke-width="9" opacity=".7" transform="rotate(-14 1240 196)"/><path d="M0 560q400-140 820-30t780-60v430H0z" fill="#9dbb72"/><path d="M0 650q520-90 1000 0t600-20v270H0z" fill="#d9bd62"/><path d="M330 560v-170h44v170M396 560v-120h110v120" fill="#7c8794"/><path d="M0 790h1600v110H0z" fill="#6f8b4c"/><path d="M0 730h1600M0 780h1600M120 700v150M480 700v150M840 700v150M1200 700v150M1540 700v150" stroke="#6b5138" stroke-width="16"/></svg>`);
const FX={surprised:'pop',joyful:'pop',eureka:'pop',angry:'shake',scared:'shake',flustered:'shake',embarrassed:'close',lovestruck:'close',sad:'gloom',depressed:'gloom',exhausted:'gloom'};
let i=0,prev=null;const seen=[];
let html=r.html.replace(/<div class="sim-vn-inline">[\s\S]*?<\/div>/g,'').replace(/<div class="sim-vn-layer sim-vn-l-(\d+)" style="background-image:url\(\{\{raw::([^}]+)\}\}\)">([\s\S]*?)<\/div>/g,(m,k,bg,inner)=>{
  const e=(inner.match(/azki\.nude\.([a-z_]+)/)||[])[1]||'default';const same=prev===e;prev=e;seen.push([k,bg,e]);
  return `<div class="sim-vn-layer sim-vn-l-${k} fx-${same?'same':FX[e]||'none'}"><div class="fx-bg" style="background-image:url(${bg.includes('overlook')?hill:room})"></div>${inner.replace(/\{\{raw::[^}]+\}\}/g,fig(e))}</div>`;});
html=html.replace(/(<span class="sim-vn-top"><\/span>)([\s\S]*?)(<\/div><\/div>\s*<div class="sim-vn-btns">)/,(m,a,b,c)=>a+b.split(/\n\n+/).map(x=>/^\s*<div/.test(x)?x:x.trim()?`<p>${x.trim().replace(/([.!?…]"?)\s+(?=\S)/g,'$1 <i class="fx-q"></i>').replace(/^/,'<i class="fx-q"></i>')}</p>`:'').join('\n')+c);
html=html.replace(/(class="sim-vn-who">[^<]*<\/div>\s*<p>)<i class="fx-q"><\/i>/g,'$1');   // 이름표 자리에서 멈춘다 — 바로 밑 대사에 또 멈출 자리를 두면 이름표가 잘린다
const n=seen.length;console.log(n,JSON.stringify(seen));
const page=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VN 연출 시안</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#1b1f2a;color:${C.ink};font:15px/1.7 "Malgun Gothic",system-ui,sans-serif}
.wrap{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:20px;max-width:1240px;margin:0 auto;padding:18px}
#view{transition:max-width .25s;width:100%;margin:0 auto}#view.phone{max-width:390px}
#view p{margin:.75em 0}
aside{background:${C.card};border:1px solid ${C.line};border-radius:12px;padding:14px 16px;align-self:start}
aside h1{font-size:17px;margin:0 0 2px}aside h2{font-size:13px;margin:16px 0 4px;color:${C.dim};font-weight:600}
aside p{margin:4px 0;font-size:13px;color:${C.dim}}
label{display:flex;gap:9px;align-items:flex-start;padding:5px 0;cursor:pointer}label b{font-weight:600}label small{display:block;color:${C.dim};font-size:12px;line-height:1.45}
input{accent-color:${C.blue};margin-top:6px}
.seg{display:flex;gap:6px;flex-wrap:wrap}button{font:inherit;font-size:13.5px;padding:5px 12px;border-radius:8px;border:1px solid ${C.line};background:${C.bar};color:${C.ink};cursor:pointer}
button[aria-pressed=true],button.main{background:${C.btn};color:${C.btnInk};border-color:#8ea6d2;font-weight:600}button:focus-visible,input:focus-visible{outline:2px solid ${C.ice};outline-offset:2px}
@media(max-width:860px){.wrap{grid-template-columns:1fr;padding:10px}}
.fx-bg{position:absolute;inset:0;background-size:cover;background-position:center}
</style><style id="fx"></style>
<div class="wrap"><main id="view">${html}</main>
<aside><h1>VN 연출 시안</h1><p>인물과 배경은 자리만 채운 그림이에요. 대사창을 내리면 효과가 나와요.</p>
<div class="seg" style="margin-top:10px"><button class="main" id="play">▶ 자동으로 내리기</button><button id="top">처음으로</button></div>
<h2>넘기는 방식</h2><div class="seg" id="turn"></div><p id="turnsay"></p><h2>컷 사이 간격</h2><div class="seg" id="gap"></div><h2>늘 움직이는 것</h2><div id="g1"></div><h2>표정에 따라</h2><div id="g2"></div>
<h2>세기</h2><div class="seg" id="power"></div><h2>날씨</h2><div class="seg" id="sky"></div><h2>화면</h2><div class="seg" id="size"></div>
<div class="seg" style="margin-top:14px"><button id="all">모두 켜기</button><button id="none">모두 끄기</button></div></aside></div>
<script>
const N=${n};
const FX=[['breathe','숨쉬기','인물이 천천히 오르내려요',1],['drift','배경 흐르기','배경이 아주 느리게 다가와요',1],['enter','등장','그림이 바뀔 때 옆에서 미끄러져 들어와요',1],
 ['pop','톡 튀기','놀람 · 기쁨',2],['shake','흔들기','화남',2],['close','다가오기','부끄러움. 얼굴 쪽으로 가까워져요',2],['gloom','가라앉기','슬픔. 화면이 어두워지고 고개를 숙여요',2]];
const on={breathe:1,drift:1,enter:1,pop:1,shake:1,close:1,gloom:1};let power=1,sky='clear',size='pc',turn='snap',gap=110;
const TURN={free:['지금처럼','간격 없이 이어지는 글이에요.'],gap:['간격만','컷과 컷 사이를 벌려요. 어디서든 멈출 수 있어요.'],snap:['간격 + 딱 멈춤','휠을 굴리면 문장 첫머리에서 멈추고, 그림이 바뀌는 자리는 건너뛰지 않아요.']};
const $=(s)=>document.querySelector(s);
function css(){
  const p=power,R=[];
  const chars=[],per={};                       // 인물 한 장에 걸리는 애니메이션을 한 줄로 모은다
  for(let i=0;i<N;i++){
    const A=[];                                // [이름과 길이, 타임라인, 구간]
    if(on.breathe)A.push(['fx-breathe 3.6s ease-in-out infinite alternate','auto','normal']);
    if(on.enter&&i)A.push(['fx-enter linear both','--simvn'+i,'cover 52% cover 72%']);
    R.push(anim('.sim-vn-l-'+i+' .sim-vn-ch',A));if(i&&on.enter)R.push(anim('.sim-vn-l-'+i+'.fx-same .sim-vn-ch',A.slice(0,-1)));
    const own=(k,extra)=>on[k]&&R.push(anim('.sim-vn-l-'+i+'.fx-'+k+' .sim-vn-ch',A.concat([extra])));
    own('pop',['fx-pop .55s cubic-bezier(.3,1.5,.5,1) .12s both','auto','normal']);
    own('shake',['fx-shake .5s linear .12s both','auto','normal']);
    own('close',['fx-close linear both','--simvn'+i,'cover 60% cover 105%']);
    own('gloom',['fx-sink linear both','--simvn'+i,'cover 60% cover 100%']);
    // 한 번만 터지는 효과 — 자리에 오기 전엔 display:none, 들어오는 순간 켜져서 시간 애니메이션이 처음부터 돈다
    if(i&&((on.pop)||(on.shake)))R.push('.sim-vn-l-'+i+':is('+[on.pop&&'.fx-pop',on.shake&&'.fx-shake'].filter(Boolean).join()+'){animation:simvn-in linear both,simvn-hold linear both,fx-wake linear both;animation-timeline:--simvn'+i+',--simvng,--simvn'+i+';animation-range:cover 55% cover 70%,0px 40px,cover 55% cover 70%}');
  }
  // 같은 표정이 배경만 바뀌어 이어질 때는 다시 등장하지 않는다
  if(on.drift)R.push('.fx-bg{animation:fx-drift 24s ease-in-out infinite alternate}');
  if(on.gloom)R.push('.fx-gloom::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(8,14,40,'+Math.min(.75,.5*p)+'),rgba(8,14,40,'+Math.min(.6,.3*p)+'))}');
  R.push('@keyframes fx-breathe{from{scale:1 1}to{scale:1 '+(1+.012*p)+'}}','@keyframes fx-drift{from{scale:1}to{scale:'+(1+.06*p)+'}}',
   '@keyframes fx-enter{from{translate:'+(70*p)+'px 0}to{translate:0 0}}',
   '@keyframes fx-pop{0%{transform:translateX(-50%) translateY(0)}35%{transform:translateX(-50%) translateY('+(-5*p)+'%) scale('+(1+.03*p)+')}100%{transform:translateX(-50%) translateY(0)}}',
   '@keyframes fx-shake{'+[0,-1,1,-.8,.8,-.4,.4,0].map((x,k)=>(k/7*100).toFixed(1)+'%{transform:translateX(calc(-50% + '+(x*13*p).toFixed(1)+'px))}').join('')+'}',
   '@keyframes fx-close{from{transform:translateX(-50%) scale(1)}to{transform:translateX(-50%) translateY('+(6*p)+'%) scale('+(1+.38*p)+')}}',
   '@keyframes fx-sink{from{transform:translateX(-50%)}to{transform:translateX(-50%) translateY('+(3.5*p)+'%) rotate('+(-1.2*p)+'deg)}}',
   '@keyframes fx-wake{from{display:none}1%{display:block}to{display:block}}');
  R.push('.sim-vn-ch{transform-origin:50% 18%}.fx-bg{transform-origin:50% 60%}');
  if(on.breathe)R.push('.sim-vn-l-0 .sim-vn-ch,.sim-vn-layer:not(.fx-close) .sim-vn-ch{transform-origin:50% 100%}');
  if(turn!=='free')R.push('.sim-vn-box .sim-vn-cut{margin-top:'+gap+'px}.sim-vn-box .sim-vn-top~.sim-vn-cut:nth-child(2),.sim-vn-box .sim-vn-cut+.sim-vn-cut{margin-top:0}');
  if(turn==='snap')R.push('.sim-vn-box{scroll-snap-type:y mandatory;scroll-padding-top:14px}.sim-vn-box .sim-vn-cut{scroll-snap-align:start;scroll-snap-stop:always}.fx-q{display:inline-block;width:1px;height:1em;vertical-align:top;scroll-snap-align:start}');
  const w={rain:'background-image:linear-gradient(100deg,transparent 48%,rgba(214,230,255,.55) 49.5%,transparent 51%),linear-gradient(100deg,transparent 48.5%,rgba(214,230,255,.32) 49.6%,transparent 50.6%);background-size:90px 150px,55px 95px;animation:fx-rain .55s linear infinite;background-color:rgba(20,34,70,.22)',
   snow:'background-image:radial-gradient(circle,#fff 2.6px,transparent 3.4px),radial-gradient(circle,rgba(255,255,255,.85) 1.8px,transparent 2.6px),radial-gradient(circle,rgba(255,255,255,.6) 1.2px,transparent 1.8px);background-size:170px 190px,110px 130px,70px 85px;animation:fx-snow 9s linear infinite',
   heat:'background:radial-gradient(120% 80% at 50% 0%,rgba(255,196,84,.42),rgba(255,140,60,.12) 60%,transparent);animation:fx-heat 3.2s ease-in-out infinite alternate'}[sky];
  if(w)R.push('.sim-vn-stage::before{content:"";position:absolute;inset:0;z-index:1;pointer-events:none;'+w+'}');
  R.push('@keyframes fx-rain{to{background-position:-26px 150px,-17px 95px}}','@keyframes fx-snow{to{background-position:60px 570px,-50px 390px,40px 170px}}','@keyframes fx-heat{from{opacity:.55}to{opacity:1}}');
  $('#fx').textContent=R.join('\\n');
}
const anim=(sel,A)=>sel+'{'+(A.length?'animation:'+A.map(x=>x[0]).join()+';animation-timeline:'+A.map(x=>x[1]).join()+';animation-range:'+A.map(x=>x[2]).join():'')+'}';
function ui(){
  for(const g of[1,2])$('#g'+g).innerHTML=FX.filter(f=>f[3]===g).map(f=>'<label><input type="checkbox" data-k="'+f[0]+'"'+(on[f[0]]?' checked':'')+'><span><b>'+f[1]+'</b><small>'+f[2]+'</small></span></label>').join('');
  const seg=(id,cur,list)=>$(id).innerHTML=list.map(([v,t])=>'<button data-v="'+v+'" aria-pressed="'+(String(cur)===String(v))+'">'+t+'</button>').join('');
  seg('#power',power,[[.5,'약하게'],[1,'보통'],[1.7,'세게']]);seg('#sky',sky,[['clear','맑음'],['rain','비'],['snow','눈'],['heat','폭염']]);seg('#turn',turn,Object.entries(TURN).map(([k,v])=>[k,v[0]]));$('#turnsay').textContent=TURN[turn][1];seg('#gap',gap,[[60,'좁게'],[110,'보통'],[150,'넓게']]);seg('#size',size,[['pc','PC'],['phone','폰']]);
  $('#view').className=size==='phone'?'phone':'';css();
}
document.addEventListener('change',e=>{const k=e.target.dataset.k;if(k){on[k]=e.target.checked?1:0;css();}});
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const v=b.dataset.v,p=b.parentElement.id;
  if(p==='power'){power=+v;ui();}else if(p==='sky'){sky=v;ui();}else if(p==='size'){size=v;ui();}else if(p==='turn'){stop();turn=v;ui();$('.sim-vn-box').scrollTop=0;}else if(p==='gap'){stop();gap=+v;ui();$('.sim-vn-box').scrollTop=0;}
  else if(b.id==='all'||b.id==='none'){for(const k in on)on[k]=b.id==='all'?1:0;ui();}
  else if(b.id==='top'){stop();$('.sim-vn-box').scrollTop=0;}else if(b.id==='play')timer?stop():play();});
let timer=null;const stop=()=>{cancelAnimationFrame(timer);clearInterval(timer);timer=null;$('#play').textContent='▶ 자동으로 내리기';};
function play(){const x=$('.sim-vn-box');if(x.scrollTop+x.clientHeight>=x.scrollHeight-4)x.scrollTop=0;let y=x.scrollTop,t0=performance.now();$('#play').textContent='⏸ 멈추기';
  if(turn==='snap'){let i=0;const go=()=>{const m=document.querySelectorAll('.sim-vn-box .sim-vn-cut');while(i<m.length&&m[i].getBoundingClientRect().top-x.getBoundingClientRect().top<30)i++;if(i>=m.length)return stop();x.scrollTo({top:x.scrollTop+m[i].getBoundingClientRect().top-x.getBoundingClientRect().top-15,behavior:'smooth'});};timer=setInterval(go,2600);go();return;}
  const f=(t)=>{y+=(t-t0)*.055;t0=t;x.scrollTop=y;if(x.scrollTop+x.clientHeight>=x.scrollHeight-2)return stop();timer=requestAnimationFrame(f);};timer=requestAnimationFrame(f);}
$('.sim-vn-box').addEventListener('wheel',()=>timer&&stop(),{passive:true});
ui();
</script></html>`;
fs.writeFileSync(root+'바이오로이드/시안/연출-시안.html',page);console.log((page.length/1024).toFixed(0)+'KB');
