const fs=require('fs');
const path=require('path');
const {core,repo,accepted,validateAll}=require('./fixtures.cjs');
const chapters=[...require('./book-01-04.cjs'),...require('./book-05-08.cjs')];
const dir=__dirname, out=path.join(dir,'가이드북');
// This folder contains only this builder's generated output.
if(fs.existsSync(out)){
 const target=fs.realpathSync(out), expected=path.join(fs.realpathSync(dir),'가이드북');
 if(target!==expected||!fs.existsSync(path.join(target,'기능-수록표.json')))throw new Error('Refusing to replace an unknown output directory');
 fs.rmSync(target,{recursive:true});
}
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const write=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.from(text,'utf8'));};
const style={outer:"max-width:860px;margin:0 auto;padding:25px 18px;background:#f6f4ee;color:#283b32;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Malgun Gothic',sans-serif;font-size:15px;line-height:1.85;word-break:keep-all;overflow-wrap:break-word;",fold:'background:#fffefa;border:1px solid #ced9ca;border-radius:6px;margin-bottom:14px;',summary:'padding:17px 18px;cursor:pointer;color:#28553b;font-size:19px;line-height:1.6;',small:'color:#637367;font-size:12px;',box:'padding:12px 14px;background:#edf1e8;border-left:3px solid #4a7855;margin:15px 0;'};
const p=(text,css='margin:10px 0 15px;')=>`<p style="${css}">${esc(text)}</p>`;
const notice=(title,text)=>`<div style="${style.box}"><p style="margin:0;font-size:14px;"><strong>${esc(title)}</strong><br>${esc(text)}</p></div>`;
const im=(name,caption)=>`<a href="../images/${name}.png" target="_blank" rel="noopener noreferrer" title="이미지 원본 보기"><img src="../images/${name}.png" alt="${esc(caption||name)}" loading="lazy" style="display:block;width:100%;height:auto;border-radius:4px;"></a>${p(caption||'실제 심코어 소스에 예제 데이터를 넣어 렌더링한 화면.',style.small+'margin:7px 0 23px;')}`;
const oldArticle=fs.readFileSync(path.join(accepted,'article.html'),'utf8');
const oldSections=[...oldArticle.matchAll(/<details\b[\s\S]*?<\/details>/g)].map(m=>m[0]);
if(oldSections.length!==3)throw new Error('Accepted sample sections missing');
const reuse={status:oldSections[0],shop:oldSections[1],map:oldSections[2]};
function section(s){
 if(s.reuse)return reuse[s.reuse].replace('<details ',`<details id="${s.id}" `).replace(/<img src="images\/([^"]+)"([^>]+)>/g,(_,name,attrs)=>`<a href="../images/${name}" target="_blank" rel="noopener noreferrer" title="이미지 원본 보기"><img src="../images/${name}" loading="lazy"${attrs}></a>`);
 const head=`<details id="${s.id}" style="${style.fold}"><summary style="${style.summary}"><strong>${esc(s.title)}</strong><span style="display:block;margin-top:3px;font-size:13px;color:#637367;font-weight:400;">${esc(s.summary)}</span></summary><div style="padding:2px 18px 23px;">`;
 return head+p('찾아가는 곳 · '+s.path,'margin:10px 0;color:#526658;font-size:13px;')+notice('먼저 준비할 것',s.prep)+(s.request?notice('AI에게 이렇게 요청해도 됨',s.request):'')+s.steps.map((st,i)=>p(`${i+1}. ${st.title}`,'margin:22px 0 8px;font-size:19px;font-weight:700;')+p(st.text)+(st.code?`<pre style="padding:11px 13px;background:#edf1e8;color:#283b32;font-size:13px;line-height:1.7;white-space:pre-wrap;word-break:break-all;">${esc(st.code)}</pre>`:'')+(st.image?im(st.image,st.caption):'')).join('\n')+notice('막히면 여기부터',s.tip)+'</div></details>';
}
const localScript=`<script>function reveal(){const id=decodeURIComponent(location.hash.slice(1));const el=document.getElementById(id);if(el&&el.tagName==='DETAILS'){el.open=true;el.scrollIntoView();}}addEventListener('hashchange',reveal);reveal();document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>document.querySelectorAll('details').forEach(d=>d.open=b.dataset.open==='1')));</script>`;
const wrap=(title,body,root=false)=>`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · 심코어 그림 가이드북</title></head><body style="margin:0;background:#f6f4ee">${body}${root?'':localScript}</body></html>`;
const nav=(prefix='..')=>`<div style="max-width:860px;margin:0 auto;padding:16px 18px 0;font:14px/1.7 system-ui;display:flex;gap:10px;flex-wrap:wrap;"><a href="${prefix}/index.html" style="color:#28553b">전체 목차</a><a href="${prefix}/게시준비.html" style="color:#28553b">게시 준비</a><button type="button" data-open="1">모두 펼치기</button><button type="button" data-open="0">모두 접기</button></div>`;
const postData=[];
const allIds=new Set();
const allCovers=new Set();
const needed=new Set();
for(const c of chapters){
 for(const s of c.sections){if(allIds.has(s.id))throw new Error('Duplicate section '+s.id);allIds.add(s.id);s.covers.forEach(x=>allCovers.add(x));}
 let fragment=`<div style="${style.outer}">${p('SIMCORE · 그림으로 보는 사용가이드',style.small+'margin:0 0 8px;letter-spacing:.1em;')}${p(`${c.id}. ${c.title}`,'margin:0 0 12px;font-size:28px;font-weight:700;line-height:1.4;')}${p(c.intro)}${p('각 항목의 제목을 누르면 설정과 결과가 펼쳐짐. 이미지는 누르면 원본 크기로 볼 수 있음.')}<div style="padding:13px 16px;background:#e8ede3;border-radius:5px;margin-bottom:24px;">${p('v1.26.5 실제 소스에 예제 데이터를 넣어 만든 화면임. 리수 앱 자체의 촬영본은 아니며, 설명에 필요한 부분을 발췌했음. AI 글·문자·선택지는 고정 예시를 사용함.','margin:0;font-size:13px;color:#526658;')}</div>${c.sections.map(section).join('\n')}${p('SimCore v1.26.5 · 2026-11-24 · 전체 가이드북 중 '+c.id+'편',style.small+'border-top:1px solid #ced9ca;margin-top:24px;padding-top:12px;')}</div>`;
 const names=[...fragment.matchAll(/<img src="\.\.\/images\/([^"]+)"/g)].map(m=>m[1]);
 if(names.length>20)throw new Error('Over Arca image budget '+c.id);
 if(new Set(names).size!==names.length)throw new Error('Duplicate image in chapter '+c.id);
 names.forEach(n=>needed.add(n));
 let post=fragment;names.forEach((name,i)=>post=post.replaceAll('../images/'+name,'__ARCA_IMAGE_'+String(i+1).padStart(2,'0')+'__'));
 validateFragment(post);
 write(path.join(out,'posts',c.id+'.html'),wrap(c.title,nav()+fragment));
 write(path.join(out,'아카라이브',c.id+'-'+c.title+'.html'),post);
 const uploadNames=names.map((name,i)=>String(i+1).padStart(2,'0')+'-'+name);
 write(path.join(out,'게시이미지',c.id,'이미지-순서.txt'),uploadNames.map((name,i)=>String(i+1).padStart(2,'0')+'\t'+name).join('\n')+'\n');
 postData.push({id:c.id,title:c.title,names:uploadNames,sourceNames:names,post,sections:c.sections.map(s=>({id:s.id,title:s.title,summary:s.summary}))});
 c.fragment=fragment;
}
for(const name of needed){
 const local=path.join(dir,'images',name), original=path.join(accepted,'images',name);
 const source=fs.existsSync(local)?local:original;
 if(!fs.existsSync(source))throw new Error('Missing '+name);
 fs.mkdirSync(path.join(out,'images'),{recursive:true});fs.copyFileSync(source,path.join(out,'images',name));
 for(const c of postData.filter(c=>c.sourceNames.includes(name))){fs.mkdirSync(path.join(out,'게시이미지',c.id),{recursive:true});fs.copyFileSync(source,path.join(out,'게시이미지',c.id,c.names[c.sourceNames.indexOf(name)]));}
}
const features=core('editor').FEATURE_MAP.map(f=>f.id);
const missing=features.filter(id=>!allCovers.has(id));if(missing.length)throw new Error('Missing feature coverage '+missing);
const tabSections={'변수':['variables','derived','lists','pool'],'명령':['commands'],'상태창':['status','design'],'편성표':['party','upgrade'],'달력':['calendar'],'보드':['board'],'메신저':['messenger'],'상점':['shop','shop-advanced'],'의뢰판':['quest'],'지도':['map','map-sheets'],'규칙·이벤트':['onturn','directives','events','gauge','choices','livechoices'],'시나리오':['scenario','checkpoint'],'비밀':['secrets'],'무대 뒤':['fronts'],'액션':['actions'],'판정':['checks','fight'],'시간':['time'],'새 시작':['setup'],'AI 설정':['ai-state','suggest']};
const editorSrc=fs.readFileSync(path.join(repo,'core/editor.js'),'utf8');
const tabs=[...editorSrc.slice(editorSrc.indexOf('  const TABS = ['),editorSrc.indexOf('  function emit()',editorSrc.indexOf('  const TABS = ['))).matchAll(/\['[^']+', '([^']+)'\]/g)].map(x=>x[1]);
if(tabs.length!==19||tabs.some(t=>!tabSections[t]))throw new Error('Uncovered editor tab');
const idxStyle=`<style>*{box-sizing:border-box}body{color:#283b32;font:15px/1.8 system-ui,'Malgun Gothic',sans-serif}main{max-width:1040px;margin:auto;padding:42px 22px}h1{font-size:38px;line-height:1.3;margin:10px 0 18px}h2{font-size:20px;line-height:1.5;margin:0 0 8px}p{margin:8px 0 14px}a{color:#28553b}input{width:100%;font:inherit;padding:13px;border:1px solid #91a28f;border-radius:5px;background:#fffefa}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-top:28px}article{border:1px solid #c8d5c4;background:#fffefa;padding:22px;border-radius:7px}.item{display:block;text-decoration:none;border-top:1px solid #e3e8df;padding:10px 0}.item strong{display:block}.item small{color:#637367}.eyebrow{font-size:12px;letter-spacing:.12em;color:#607563}.note{padding:15px 18px;background:#e8ede3;border-left:3px solid #4a7855}.tools{display:flex;gap:16px;flex-wrap:wrap}.count{color:#627564;font-size:13px}[hidden]{display:none!important}footer{margin-top:30px;font-size:13px;color:#637367}@media(max-width:650px){main{padding:25px 16px}h1{font-size:29px}section{grid-template-columns:1fr}article{padding:18px}}</style>`;
const index=String.raw`${idxStyle}<main><p class="eyebrow">SIMCORE · VISUAL GUIDEBOOK</p><h1>필요한 기능부터,<br>펼쳐보는 심코어 가이드북</h1><p>상태창에서 시작해 상점·지도·이야기 관리까지. 설정하는 자리와 작동한 결과를 함께 보면서 따라가는 가이드.</p><p class="count">8편 · 48개 항목 · 실제 소스 기반 이미지 ${needed.size}장 · v1.26.5</p><div class="note"><strong>처음이라면</strong> 1편의 템플릿 → 캐릭터 적용 → 2편의 변수·AI 설정·상태창 순서로 시작하면 됨. 이미 쓰고 있다면 아래에서 원하는 기능만 찾으면 됨.</div><p class="tools"><a href="전체보기.html">한 페이지로 읽기</a><a href="게시준비.html">아카라이브 게시 준비</a><a href="사용안내.txt">파일 사용안내</a></p><label for="search"><strong>기능 찾기</strong></label><input id="search" type="search" placeholder="예: 돈, 회귀, 이미지, AI, 환전, 지도"><p id="search-status" class="count" role="status" aria-live="polite">48개 항목</p><section id="chapters">${chapters.map(c=>`<article><p class="eyebrow">${c.id} / ${String(c.sections.length).padStart(2,'0')} TOPICS</p><h2><a href="posts/${c.id}.html">${esc(c.title)}</a></h2>${c.sections.map(s=>`<a class="item" href="posts/${c.id}.html#${s.id}" data-search="${esc([s.title,s.summary,s.path,...s.covers,...(s.steps||[]).map(x=>x.text)].join(' '))}"><strong>${esc(s.title)}</strong><small>${esc(s.summary)}</small></a>`).join('')}</article>`).join('')}</section><p id="empty" hidden>맞는 항목이 없음. 다른 이름으로 찾아보세요.</p><footer>화면은 실제 편집기·렌더러에 예제 데이터를 넣어 생성했음. AI를 실제 호출한 결과나 리수 앱 촬영본과 구분해서 설명함.<br>아카라이브 게시본은 편당 ${Math.min(...postData.map(p=>p.names.length))}~${Math.max(...postData.map(p=>p.names.length))}장. 접기 태그의 저장 후 유지 여부는 아카라이브에서 별도 확인이 필요함.</footer></main><script>const q=document.getElementById('search');q.addEventListener('input',()=>{const words=q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);let count=0;document.querySelectorAll('.item').forEach(a=>{a.hidden=!words.every(w=>a.dataset.search.toLowerCase().includes(w));if(!a.hidden)count++;});document.querySelectorAll('article').forEach(a=>a.hidden=![...a.querySelectorAll('.item')].some(x=>!x.hidden));document.getElementById('search-status').textContent=count+'개 항목';document.getElementById('empty').hidden=count!==0;});</script>`;
write(path.join(out,'index.html'),wrap('전체 목차',index,true));
write(path.join(out,'전체보기.html'),wrap('전체보기',nav('.')+chapters.map(c=>c.fragment.replaceAll('../images/','images/')).join('')));
const payload=JSON.stringify(postData).replaceAll('<','\\u003c');
write(path.join(out,'게시준비.html'),fs.readFileSync(path.join(dir,'publisher.template.html'),'utf8').replace('__POST_DATA__',payload));
write(path.join(out,'접기-확인용.html'),'<details><summary>눌러서 펼쳐보기</summary><p>이 문장은 펼쳤을 때만 보이면 됩니다.</p></details>\n');
write(path.join(out,'기능-수록표.json'),JSON.stringify({sourceVersion:'1.26.5',sourceCommit:'5349da7',builtForDate:'2026-11-24',chapters:postData.map(c=>({id:c.id,title:c.title,images:c.names.length,sections:c.sections})),featureMap:features.map(id=>({id,covered:allCovers.has(id)})),tabs:tabSections,imageCount:needed.size},null,2)+'\n');
for(const file of ['capture-evidence.json','scenario-evidence.json'])fs.copyFileSync(path.join(dir,file),path.join(out,file));
fs.mkdirSync(path.join(out,'examples'),{recursive:true});
for(const file of fs.readdirSync(path.join(dir,'examples')))fs.copyFileSync(path.join(dir,'examples',file),path.join(out,'examples',file));
write(path.join(out,'사용안내.txt'),`심코어 그림 가이드북 · 2026-11-24\n\n1. index.html을 브라우저로 열면 전체 목차와 기능 검색을 쓸 수 있습니다.\n2. 8편, 48개 접기 항목, ${needed.size}장 이미지로 구성했습니다. 항목을 누르면 펼쳐지고 이미지를 누르면 원본이 열립니다.\n3. 전체보기.html은 모든 편을 한 파일에서 읽는 문서입니다. 모두 펼치기/접기를 지원합니다.\n\n아카라이브에 올리기\n1. 게시준비.html에서 올릴 편을 고릅니다.\n2. 게시이미지/01~08 중 해당 폴더의 PNG를 순서대로 올립니다. 각 폴더의 이미지-순서.txt가 기준입니다.\n3. 아카라이브 코드보기에서 업로드된 이미지 HTML을 복사해 게시준비에 넣습니다. 본문 만들기 → 복사 또는 다운로드 후 코드보기에 붙여 넣습니다.\n4. 접기는 details/summary입니다. 브라우저에서는 확인했으나 아카라이브 저장 후 유지 여부는 아직 확인하지 못했습니다. 접기-확인용.html로 먼저 확인할 수 있고, 게시준비에서 접기 없는 형식도 만들 수 있습니다.\n5. 8편의 게시글 주소를 모으면 게시준비의 목차 만들기에서 목차 HTML을 만들 수 있습니다.\n6. 아카라이브 폴더의 HTML에는 __ARCA_IMAGE_01__ 같은 주소 자리가 있습니다. 그대로 게시하지 말고 게시준비에서 바꿔 주세요.\n\n예제와 검증 범위\n- examples/*.json은 전체 스키마입니다. 기존 봇을 덮어쓰지 말고 새 시험용 캐릭터에서 확인하세요.\n- 소스: feat/map-sheets, 5349da7, v1.26.5. 엔진과 플러그인 코드는 변경하지 않았습니다.\n- 캡처는 실제 소스의 편집기·패널·상태창을 모의 환경에서 렌더링했습니다. 리수 앱 자체를 촬영한 것은 아닙니다.\n- 실제 엔진으로 계산·판정·수락·편성·회귀 등을 실행했습니다. 게시글·문자·AI 선택지는 고정 예시이며 외부 AI·CLI 호출을 하지 않았습니다.\n- 비밀·무대 뒤 전달문은 실제 반환문을 해설용으로 조판한 이미지입니다.\n- 기능-수록표.json은 19개 편집 탭과 FEATURE_MAP 18항목의 문서 수록 위치입니다.\n- capture-evidence.json, scenario-evidence.json, verification.json은 제작·검증 근거입니다.\n- 글 게시, 플러그인 배포, 커밋·푸시는 하지 않았습니다.\n`);
const validation=validateAll();if(Object.values(validation).some(v=>!v.ok||v.warnings.length))throw new Error('Fixture validation requires review');
console.log(JSON.stringify({out,chapters:chapters.length,sections:allIds.size,images:needed.size,perPost:postData.map(c=>[c.id,c.names.length]),featureMapCovered:features.length,tabsCovered:tabs.length}));

function validateFragment(html){
 const allowed=new Set(['div','p','strong','b','br','pre','img','span','details','summary','a','blockquote']);const stack=[];
 for(const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi)){const t=m[2].toLowerCase();if(!allowed.has(t))throw new Error('Bad tag '+t);if(['br','img'].includes(t)||m[3])continue;if(m[1]){if(stack.pop()!==t)throw new Error('Unbalanced '+t);}else stack.push(t);}
 if(stack.length||/[\u200b-\u200f\u2060\ufeff\ufffd]/u.test(html)||/\s(?:class|on[a-z]+)\s*=/i.test(html))throw new Error('Invalid fragment');
}
