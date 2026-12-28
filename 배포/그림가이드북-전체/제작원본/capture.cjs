const fs=require('fs');
const path=require('path');
const {start}=require('./runtime.cjs');
const {fixtures,core,clone,repo,validateAll,bible}=require('./fixtures.cjs');
const {run,fresh}=require('./scenarios.cjs');
const dir=__dirname, imageDir=path.join(dir,'images');
fs.mkdirSync(imageDir,{recursive:true});
const scenarios=run();
const only=process.argv.slice(2);
const matches=id=>only.length?only.some(v=>id.includes(v)):!fs.existsSync(path.join(imageDir,id+'.png'));
const records=[];
const old=path.join(dir,'capture-evidence.json');
if(fs.existsSync(old))records.push(...JSON.parse(fs.readFileSync(old,'utf8')).images);
function record(id,source){const item={id,file:id+'.png',source};const n=records.findIndex(x=>x.id===id);if(n>=0)records[n]=item;else records.push(item);}

(async()=>{const r=await start();const p=r.page;try{
  async function shot(id,loc,source,maxHeight=1000){await r.shot(loc,path.join(imageDir,id+'.png'),maxHeight);record(id,source);}
  const specs=[
    ['01-install','base','@work',null,'.sc-card',0],
    ['01-templates','base','@work',null,'.sc-card',2],
    ['01-apply','base','@work',null,'.sc-card',0],
    ['01-create','base',null,'top','#editor',0],
    ['01-chat','base',null,'top','#editor',0,async()=>{await p.locator('.sce-tab').filter({hasText:'대화'}).click();const t=p.locator('textarea').filter({visible:true}).last();await t.fill('체력과 소지금이 있고, 물약을 살 수 있는 작은 모험 봇을 만들고 싶어. 먼저 필요한 기능을 정리해 줘.');}],
    ['01-bible','base',null,'bible','.sce-bible-sec-items',0,async()=>{await p.locator('.sce-bible-card').first().evaluate(el=>el.open=true);}],
    ['01-bible-export','base',null,'bible','.sce-bible-sec-sheet',0,async()=>{await p.locator('.sce-bible-sec-sheet').evaluate(el=>el.open=true);}],
    ['02-variables','variables','변수',null,'.sce-variable-card',0],
    ['02-derived','variables','변수',null,'.sce-variable-card',6],
    ['02-lists','variables','변수',null,'.sce-variable-card',3],
    ['02-pool','pool','변수',null,'.sce-pools',0,async()=>{await p.locator('.sce-pools').evaluate(el=>el.open=true);}],
    ['02-design','base',null,'top','#editor',0,async()=>{await p.locator('.sce-tab').filter({hasText:'결과'}).click();}],
    ['02-ai-summary','ai','AI 설정',null,'.sce-ai-settings-section',0],
    ['02-ai-allow','ai','AI 설정',null,'.sce-ai-settings-section',4],
    ['02-ai-suggest','ai','AI 설정',null,'.sce-ai-settings-section',3],
    ['03-actions','actions','액션',null,'.sce-action-card',0],
    ['03-commands','commands','명령',null,'.sce-command-card',0],
    ['03-checks','checks','판정',null,'.sce-check-card',0],
    ['03-fight','fight','판정',null,'.sce-check-fight',0],
    ['03-choices','choices','규칙·이벤트',null,'.sce-rules-section',2],
    ['03-live','live','규칙·이벤트',null,'.sce-rules-section',4],
    ['04-time','daily','시간',null,'.sce-time-section',0],
    ['04-time-report','daily','시간',null,'#editor',0,async()=>{const x=p.getByText('시각 보고',{exact:false}).first();if(await x.count())await x.scrollIntoViewIfNeeded();}],
    ['04-calendar','calendar','달력',null,'.sce-calendar-section',1],
    ['04-onturn','rules','규칙·이벤트',null,'.sce-rules-section',0],
    ['04-directives','rules','규칙·이벤트',null,'.sce-rules-section',1],
    ['04-events','rules','규칙·이벤트',null,'.sce-rules-section',2],
    ['04-gauge','gauge','규칙·이벤트',null,'.sce-rules-section',3],
    ['04-setup','rpg','새 시작',null,'.sce-setup-card',1],
    ['04-setup-ai','rpg','새 시작',null,'.sce-setup-ai-config',0],
    ['05-shop-more','exchange','상점',null,'.sce-shop-section',3],
    ['05-shop-sell','exchange','상점',null,'.sce-shop-section',2],
    ['05-board','board','보드',null,'.sce-board-section',1],
    ['05-board-control','board','보드',null,'.sce-board-section',2],
    ['05-messenger','messenger','메신저',null,'.sce-board-section',0],
    ['05-messenger-control','messenger','메신저',null,'.sce-board-section',1],
    ['05-quest','quest','의뢰판',null,'.sce-board-section',0],
    ['05-quest-reward','quest','의뢰판',null,'.sce-board-section',1],
    ['06-sheets','sheets','지도',null,'.sce-board-section',2,async()=>{await p.locator('select[data-map="sheet"]').selectOption('under');}],
    ['06-party','rpg','편성표',null,'.sce-party-formation-editor',0],
    ['06-upgrade','rpg','편성표',null,'.sce-party-optional',0,async()=>{await p.locator('.sce-party-formation-tab').filter({hasText:'수련'}).click();await p.locator('.sce-party-optional').filter({hasText:'업그레이드 설정'}).evaluate(el=>el.open=true);}],
    ['06-scenario','rpg','시나리오',null,'.sce-scenario-act',1],
    ['07-secrets','rpg','비밀',null,'.sce-board-section',0],
    ['07-front','front','무대 뒤',null,'.sce-board-section',0],
    ['07-checkpoint','checkpoint','시나리오',null,'.sce-scenario-checkpoint',0],
    ['07-assets','assets',null,'assets','.sce-asset-pack',0],
    ['07-assets-slots','assets',null,'assets','.sce-asset-slot',1],
    ['08-profiles','base','@work',null,'#sc-profile-card',0],
    ['08-save','base','@save',null,'.sc-save-grid',0],
    ['08-save-options','base','@save',null,'.sc-option-card',0],
    ['08-bundle','base','@save',null,'.sc-option-card',1],
    ['08-json','base',null,'json','.sce-json-workspace',0],
    ['08-protect','protected','변수',null,'.sce-variable-card',0],
    ['08-module','assets',null,'assets','.sce-assets-modpacks',0],
    ['08-diagnose','base',null,'top','#editor',0,async()=>{await p.locator('.sce-tab').filter({hasText:'진단'}).click();}],
    ['08-trial','actions','액션',null,'.sce-actions-trial',0,async()=>{await p.locator('.sce-trial select').nth(1).selectOption('rest');await p.getByRole('button',{name:'▶ 시험 실행',exact:true}).click();}],
    ['08-lua','base','@work',null,'.sc-card',3],
    ['08-connection','base','@play',null,'.sc-card',6],
    ['08-cli','base',null,'top','.sce-ai-model-row',0,async()=>{const selects=await p.locator('select').all();for(const s of selects){if(await s.locator('option[value="cli"]').count()){await s.selectOption('cli');break;}}}],
  ];
  for(const [id,fixture,tab,floor,selector,n,prepare] of specs){
    if(!matches(id))continue;
    if(tab?.startsWith('@'))await r.host(fixture,tab.slice(1));else await r.editor(fixture,tab,floor||'deep');
    if(prepare)await prepare();
    const scope=tab?.startsWith('@')?'#sc-page-'+tab.slice(1)+' ':'';
    const target=id==='06-upgrade'?p.locator('.sce-party-optional').filter({hasText:'업그레이드 설정'}):p.locator(scope+selector).nth(n);
    await shot(id,target,'core/editor.js 또는 adapter/risu-plugin.js 실제 '+(tab||floor)+' 화면');
  }
  async function statusResult(id,data,visible){
    if(!matches(id))return;
    const sch=clone(fixtures[data.fixture]);
    if(visible)sch.statusUI={mode:'auto',changeLog:'open',groups:[{label:'예제 상태',items:visible.map(v=>({var:v}))}]};
    await p.evaluate(({sch,data})=>{
      document.getElementById('editor').style.display='none';document.getElementById('sc-root')?.style.setProperty('display','none');document.getElementById('sc-game')?.style.setProperty('display','none');document.getElementById('guide-result')?.remove();
      document.getElementById('guide-result-css')?.remove();
      const render=window.__SC.require('render');const css=document.createElement('style');css.id='guide-result-css';css.textContent=render.buildStatusCss(sch);document.head.append(css);
      const el=document.createElement('div');el.id='guide-result';el.style.cssText='width:640px;margin:20px auto;padding:22px;background:#111723;color:#dce7f6;font:16px/1.6 system-ui';
      el.innerHTML='<p style="margin:0 0 15px;color:#adbfda">적용 전</p>'+render.renderStatusHtml(sch,data.before,null,null,{uid:'before'})+'<p style="margin:26px 0 15px;color:#ffd477">'+data.check+'</p>'+render.renderStatusHtml(sch,data.after,data.changeLog||null,null,{uid:'after'});
      document.body.append(el);
    },{sch,data});
    await shot(id,p.locator('#guide-result'),'core/engine.js 실제 실행 결과 + core/render.js (표시할 항목만 예제에 맞춰 선택)',1600);
  }
  const statusSpecs=[['02-variables-result','variables',['hp','gold','location']],['02-derived-result','derived',['hp','hp_ratio']],['02-lists-result','lists',['bag']],['02-pool-result','pool',['residents']],['03-actions-result','actions',['hp']],['03-commands-result','commands',['gold']],['03-checks-result','checks',['hp','gold']],['03-fight-result','fight',['hp','foe']],['03-choices-result','choices',['gold','military','mood']],['03-live-result','live',['location','hp']],['04-time-result','time',null],['04-onturn-result','rules',['gold','gifted']],['04-setup-result','setup',['level','gold','weapon','armor','inventory']],['06-scenario-result','scenario',['level','inventory']],['07-checkpoint-result','checkpoint',['hp','loop','date','clock']]];
  for(const [id,key,visible] of statusSpecs)await statusResult(id,scenarios[key],visible);
  for(const [id,key,kind] of [['04-calendar-result','calendar','calendar'],['05-board-result','board','board'],['05-messenger-result','messenger','msgr'],['05-quest-result','quest','quest'],['06-party-result','party','party'],['06-upgrade-result','upgrade','party']]){
    if(!matches(id))continue;
    await r.game(scenarios[key].fixture,kind,scenarios[key].after);
    if(key==='upgrade'){const btn=p.getByRole('button',{name:'수련',exact:true});if(await btn.count())await btn.click();}
    if(key==='quest')await p.getByRole('button',{name:/수주 중/}).click();
    if(key==='messenger')await p.locator('#sc-game .scb-row').filter({hasText:'김민수'}).click();
    if(key==='calendar'){await p.locator('.scc-day').filter({has:p.locator('.scc-num').getByText('20',{exact:true})}).click();await p.getByText('숲 입구 조사',{exact:true}).waitFor();}
    await shot(id,p.locator('#sc-game .scg-card').first(),'실제 '+kind+' 패널 + 검증된 예제 상태',1400);
  }
  if(matches('06-sheets-result')){await r.game('sheets','map');await p.locator('[data-scm-go="under"]').first().click();await p.locator('[data-scm-sheet="under"].scm-on').waitFor();const state=await p.evaluate(()=>window.__guide.getState());if(state.vars.location!=='어소')throw new Error('Browsing a map changed location');await shot('06-sheets-result',p.locator('#sc-game .scg-card').first(),'core/map.js + renderMapPanel: 지하 수로를 구경하는 화면 (현재 위치 어소 유지 검증)',1300);}
  for(const [id,key] of [['07-secrets-result','secrets'],['07-front-result','front'],['04-gauge-result','gauge']]){
    if(!matches(id))continue;const d=scenarios[key];
    await p.evaluate(({d})=>{
      document.getElementById('editor').style.display='none';document.getElementById('sc-root')?.style.setProperty('display','none');document.getElementById('sc-game')?.style.setProperty('display','none');document.getElementById('guide-result')?.remove();
      const root=document.createElement('div');root.id='guide-result';root.style.cssText='width:640px;margin:20px auto;padding:26px;background:#111723;color:#dce7f6;font:16px/1.9 system-ui';
      const title=document.createElement('p');title.textContent='엔진이 만든 전달문 · 해설용 발췌';title.style.color='#92b9e5';root.append(title);
      for(const [title,text] of [['적용 전',d.beforeText||'아직 전달할 징후가 없음'],[d.check,d.afterText||d.prompt]]){const label=document.createElement('p');label.textContent=title;label.style.color='#ffd477';const pre=document.createElement('pre');pre.style.cssText='white-space:pre-wrap;font:inherit;padding:18px;border:1px solid #445268;border-radius:7px;margin:0 0 22px';pre.textContent=text||'(전달문 없음)';root.append(label,pre);}
      document.body.append(root);
    },{d});
    await shot(id,p.locator('#guide-result'),'core/secret.js / front.js / engine.sendPhase 실제 반환문을 해설용으로 조판',1500);
  }
  const resultDir=path.join(dir,'examples');fs.mkdirSync(resultDir,{recursive:true});
  for(const [id,schema] of Object.entries(fixtures))fs.writeFileSync(path.join(resultDir,id+'.json'),Buffer.from(JSON.stringify(schema,null,2)+'\n','utf8'));
  fs.writeFileSync(path.join(dir,'scenario-evidence.json'),Buffer.from(JSON.stringify(scenarios,null,2)+'\n','utf8'));
}finally{
  fs.writeFileSync(old,Buffer.from(JSON.stringify({sourceVersion:'1.26.5',sourceCommit:'5349da7',fixtures:validateAll(),images:records,errors:r.errors},null,2)+'\n','utf8'));
  await r.browser.close();
}})().catch(e=>{console.error(e);process.exitCode=1;});
