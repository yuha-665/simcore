// 표정 소리 들어 보기 — 진짜 vn.js가 만든 무대와 표정 동작에 봇에 들어간 소리(../소리)를 붙인다. 리수가 없는 PC에서 듣는 용도.
// node 바이오로이드/시안/소리-시안.js → 소리-시안.html (소리가 안에 들어 있어 파일 하나로 열린다). 표는 schema.js, 대사는 시험본문/소리-구경.txt
const fs=require('fs'),path=require('path'),root=path.resolve(__dirname,'../..').replace(/\\/g,'/')+'/';
const src=fs.readFileSync(root+'simcore.plugin.js','utf8');
(0,eval)(src.slice(src.indexOf('const SimCore = (() => {'),src.indexOf('(async () => {'))+'\n;globalThis.__SC=SimCore;');
const vn=__SC.require('vn'),A=__SC.require('assets'),S=require(root+'바이오로이드/바이오로이드-스키마.json'),N=require(root+'바이오로이드/에셋-이름.json'),{C}=require(root+'바이오로이드/skin.js');
const NAME={surprised:'놀람',joyful:'기쁨',eureka:'번뜩임',angry:'화남',scared:'겁먹음',flustered:'당황',embarrassed:'부끄러움',lovestruck:'반함',acting_coy:'새침',depressed:'우울',guilty:'죄책감',exhausted:'지침',sad:'슬픔',crying_with_eyes_open:'울음'};
const text=fs.readFileSync(path.join(__dirname,'../시험본문/소리-구경.txt'),'utf8').trim(),LINES=[...text.matchAll(/<img="azki\.nude\.(\w+)">/g)].map(m=>[m[1]]);
const SET=LINES.filter(([e])=>NAME[e]).map(([e])=>({e,t:NAME[e],f:Object.keys(S.vn.fx.sound).find(k=>S.vn.fx.sound[k].includes(e))}));
const mp3=Object.fromEntries(SET.map(x=>[x.f,fs.readFileSync(path.join(__dirname,'../소리',x.f+'.mp3')).toString('base64')]));
const at={place:'quarters',time:'day',weather:'clear'};
const r=vn.renderVnMessage(text,{cfg:vn.vnConfig(S),n:1,assetSet:A.assetNameSet([...N.people.azki.face,'bg.quarters.day.clear']),picks:new Map(),packs:S.assets.packs,startWords:at,startPlace:'숙소',endWords:at,endPlace:'숙소',prevChars:[],statusHtml:'',statusTop:false,buttons:[],fsOk:false,fs:null});
if(r.pages.length!==LINES.length)throw new Error('묶음 수가 다르다: '+r.pages.length);
// 자리 그림은 연출 시안 것을 같이 쓴다
const draw=fs.readFileSync(path.join(__dirname,'연출-시안.js'),'utf8'),{fig,room}=new Function(draw.slice(draw.indexOf('const uri='),draw.indexOf('const hill='))+'\nreturn{fig,room};')();
const LOOK={lovestruck:'embarrassed',flustered:'embarrassed',acting_coy:'embarrassed',eureka:'surprised',scared:'surprised',depressed:'sad',guilty:'sad',exhausted:'sad',crying_with_eyes_open:'sad'};
const html=r.html.replace(/<div class="sim-vn-inline">[\s\S]*?<\/div>/g,'').replace(/\{\{raw::azki\.nude\.([a-z_]+)[^}]*\}\}/g,(m,e)=>fig(LOOK[e]||e)).replace(/\{\{raw::bg[^}]*\}\}/g,room).replace(/^"(.+)"$/gm,'<p>"$1"</p>').replace('class="sim-vn-frame','class="sim-vn-full sim-vn-paged sim-vn-frame');
const page=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>표정 소리</title>
<style>
:root{color-scheme:only dark}*{box-sizing:border-box}body{margin:0;background:#1b1f2a;color:${C.ink};font:15px/1.6 "Malgun Gothic",system-ui,sans-serif}
.wrap{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:20px;max-width:1400px;margin:0 auto;padding:18px}
aside{background:${C.card};border:1px solid ${C.line};border-radius:12px;padding:16px;align-self:start}
h1{font-size:18px;margin:0}aside p{margin:2px 0 0;font-size:13px;color:${C.dim}}
.faces{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}button{font:inherit;font-size:14px;min-height:36px;padding:4px 14px;border-radius:8px;border:1px solid ${C.line};background:${C.bar};color:${C.ink};cursor:pointer}
button[aria-pressed=true],button.main{background:${C.btn};color:${C.btnInk};border-color:#8ea6d2;font-weight:600}button:focus-visible,input:focus-visible{outline:2px solid ${C.ice};outline-offset:2px}
.vol{display:flex;align-items:center;gap:12px;margin:14px 0;font-size:14px}.vol input{flex:1;accent-color:#5c93ff}
.wide{width:100%}
/* 눌러서 읽기는 전체화면에서만 돈다 — 전체화면 틀의 크기는 플러그인이 정하는 것이라 여기서는 이 칸에 맞춘다. 인물 가운데, 글은 아래 */
#view{position:relative;height:min(78vh,720px);min-height:420px;border-radius:12px;overflow:hidden}#view .sim-vn-frame{position:absolute;inset:0;margin:0;max-width:none}
#view :is(.sim-vn-pgbar,.sim-vn-btns,.sim-vn-fs,.sim-vn-swap,.sim-vn-read,.sim-vn-hide),#view .sim-vn-stage::after{display:none!important}
#view .sim-vn-ch.sim-vn-ch-c{left:50%}#view .sim-vn-box{left:12%;right:12%;width:auto;top:auto;bottom:18px;height:128px;border:1px solid ${C.line};border-radius:12px}
@media(max-width:860px){.wrap{grid-template-columns:1fr;padding:10px}#view{height:52vh;min-height:320px}#view .sim-vn-box{left:8px;right:8px;bottom:8px}}
</style>
<div class="wrap"><main id="view">${html}</main>
<aside><h1>표정 소리</h1><p>표정을 누르면 그림이 움직이면서 소리가 나요. 음량 100이 봇에서 나는 크기예요.</p>
<div class="faces">${SET.map((x,i)=>`<button data-i="${i}">${x.t}</button>`).join('')}</div>
<label class="vol">음량<input type="range" id="vol" min="0" max="100" value="100"></label>
<button class="main wide" id="play">▶ 처음부터 이어 보기</button></aside></div>
<script>
const SET=${JSON.stringify(SET)},LINES=${JSON.stringify(LINES.map(l=>l[0]))},PL=${JSON.stringify(r.pages.map(p=>p.layer))},MP3=${JSON.stringify(mp3)};
const $=s=>document.querySelector(s),frame=$('.sim-vn-frame'),pg=i=>$('.sim-vn-pg-'+i),layer=i=>$('.sim-vn-l-'+PL[i]);
let ctx,gain,bufs,cur=0,timers=[],wait=null,playing=false;
window.log=[];
async function audio(){
  if(!ctx){ctx=new AudioContext({latencyHint:'interactive'});gain=ctx.createGain();gain.connect(ctx.destination);
    bufs=Promise.all(Object.entries(MP3).map(async([k,b])=>[k,await ctx.decodeAudioData(Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer)])).then(Object.fromEntries);}
  gain.gain.value=$('#vol').value/100;await ctx.resume();return bufs;
}
function fire(why){if(!wait)return;const w=wait;wait=null;clearTimeout(w.t);log.push({name:w.name,why,ms:Math.round(performance.now()-w.at)});if(!w.buf)return;const s=ctx.createBufferSource();s.buffer=w.buf;s.connect(gain);s.start();}
// 소리는 그림이 실제로 움직이기 시작한 순간에 — 튀기 · 떨기는 0.25초 기다렸다 움직이고, 자세는 바로 움직인다
const mine=e=>wait&&layer(cur).contains(e.target)&&e.target.classList.contains('sim-vn-ch');
document.addEventListener('animationstart',e=>{if(mine(e)&&/^simvn-(pop|shake)$/.test(e.animationName))fire('움직임');});
document.addEventListener('transitionstart',e=>{if(mine(e)&&e.propertyName==='transform')fire('움직임');});
function show(i,b){
  if(i===cur)return;const a=cur;cur=i;pg(a).classList.remove('sim-vn-at');pg(i).classList.add('sim-vn-at');
  const m=SET.findIndex(x=>x.e===LINES[i]);if(wait)clearTimeout(wait.t);wait=null;
  if(m>=0){const name=SET[m].f;wait={name,buf:b[name],at:performance.now(),t:setTimeout(()=>fire('못 기다림'),600)};}
  layer(i).classList.remove('sim-vn-was');layer(i).classList.add('sim-vn-lon');layer(a).classList.remove('sim-vn-lon');
}
function stop(){timers.forEach(clearTimeout);timers=[];playing=false;$('#play').textContent='▶ 처음부터 이어 보기';}
const later=(f,ms)=>timers.push(setTimeout(f,ms));
async function one(m){stop();const b=await audio(),i=LINES.indexOf(SET[m].e);const ready=cur===i-1;show(i-1,b);later(()=>show(i,b),ready?60:560);}
async function story(){if(playing)return stop();stop();playing=true;$('#play').textContent='⏸ 멈추기';const b=await audio();if(!playing)return;show(0,b);LINES.forEach((_,i)=>i&&later(()=>show(i,b),i*2300));later(stop,LINES.length*2300);}
document.addEventListener('click',async e=>{const x=e.target.closest('button');if(!x)return;
  if(x.dataset.i)return one(+x.dataset.i);if(x.id==='play')return story();});
$('#vol').addEventListener('input',()=>{if(gain)gain.gain.value=$('#vol').value/100;});
</script></html>`;
fs.writeFileSync(path.join(__dirname,'소리-시안.html'),page);console.log('저장: 소리-시안.html',(page.length/1024).toFixed(0)+'KB · 묶음 '+r.pages.length);
