const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('url');
const {chromium}=require('C:/claude/autoqa/node_modules/playwright');
const dir=path.join(__dirname,'가이드북');
const coverage=JSON.parse(fs.readFileSync(path.join(dir,'기능-수록표.json'),'utf8'));
const open=p=>pathToFileURL(path.join(dir,p)).href;
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});try{
 const context=await browser.newContext({viewport:{width:1040,height:900},deviceScaleFactor:1});await context.route(/^https?:/,r=>r.abort());
 const page=await context.newPage();page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(open('index.html'));assert.equal(await page.locator('.item').count(),48);
 await page.screenshot({path:path.join(__dirname,'book-overview.png'),fullPage:true});
 await page.locator('#search').fill('회귀');assert.ok(await page.locator('.item:visible').count()>0);assert.ok(await page.locator('.item:visible').count()<48);
 await page.locator('#search').fill('체력 비율');assert.ok(await page.locator('a[href="posts/02.html#derived"]').isVisible());
 await page.locator('#search').fill('없는기능qzx');assert.ok(await page.locator('#empty').isVisible());await page.locator('#search').fill('');
 await page.locator('a[href="posts/07.html#checkpoint"]').click();assert.ok(await page.locator('#checkpoint').evaluate(el=>el.open));
 const results=[];
 for(const c of coverage.chapters){
  await page.goto(open('posts/'+c.id+'.html'));assert.equal(await page.locator('details[open]').count(),0);
  assert.equal(await page.locator('details').count(),c.sections.length);
  await page.locator('summary').first().click();assert.equal(await page.locator('details[open]').count(),1);
  await page.locator('summary').nth(1).focus();await page.keyboard.press('Enter');assert.equal(await page.locator('details[open]').count(),2);
  await page.locator('[data-open="1"]').click();assert.equal(await page.locator('details[open]').count(),c.sections.length);
  await page.evaluate(()=>document.querySelectorAll('img').forEach(img=>img.loading='eager'));
  await page.waitForFunction(()=>[...document.images].every(img=>img.complete&&img.naturalWidth>0));assert.equal(await page.locator('img').count(),c.images);
  assert.ok(await page.locator('img').evaluateAll(imgs=>imgs.every(img=>img.parentElement.tagName==='A'&&img.src===img.parentElement.href)));
  const widths=[];for(const width of [1040,390,320]){await page.setViewportSize({width,height:900});const d=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));assert.ok(d.s<=d.w+1,c.id+' overflow '+JSON.stringify(d));widths.push(width);}
  if(c.id==='03'){await page.setViewportSize({width:390,height:950});await page.locator('[data-open="0"]').click();await page.locator('#actions summary').click();await page.evaluate(()=>{document.activeElement.blur();window.scrollTo(0,0);});await page.screenshot({path:path.join(__dirname,'book-mobile.png'),fullPage:true});}
  results.push({chapter:c.id,sections:c.sections.length,images:c.images,widths,loaded:true});
 }
 await page.setViewportSize({width:1000,height:900});await page.goto(open('게시준비.html'));
 for(const c of coverage.chapters){
  await page.locator('#chapter').selectOption(c.id);
  const names=fs.readFileSync(path.join(dir,'게시이미지',c.id,'이미지-순서.txt'),'utf8').trim().split('\n').map(line=>line.split('\t')[1]);
  assert.deepEqual([...names].sort(),names,'Upload order '+c.id);
  assert.equal(fs.readdirSync(path.join(dir,'게시이미지',c.id)).filter(n=>n.endsWith('.png')).length,c.images);
  await page.locator('#uploaded').fill([...names].reverse().map(n=>'<img src="https://example.com/'+n+'?x=1&amp;y=2">').join('\n'));
  await page.locator('#extract').click();assert.match(await page.locator('#message').innerText(),/파일명/);
  await page.locator('#fold').check();await page.locator('#generate').click();const html=await page.locator('#result').inputValue();
  assert.equal((html.match(/<details\b/g)||[]).length,c.sections.length);assert.equal((html.match(/<img\b/g)||[]).length,c.images);
  assert.ok(!html.includes('__ARCA_IMAGE_'));assert.ok(!html.includes('../images/'));assert.ok(!/<script|<style|\sclass=|\son[a-z]+=/.test(html));assert.ok(html.includes('?x=1&amp;y=2'));
  await page.locator('#fold').uncheck();assert.ok(await page.locator('#copy').isDisabled());await page.locator('#generate').click();
  assert.ok(!/<\/?(?:details|summary)\b/.test(await page.locator('#result').inputValue()));
 }
 await page.locator('#img-0').fill('javascript:alert(1)');await page.locator('#generate').click();assert.match(await page.locator('#result-message').innerText(),/HTTPS/);assert.ok(await page.locator('#copy').isDisabled());
 await page.locator('#uploaded').fill('https://example.com/one.png');await page.locator('#extract').click();assert.match(await page.locator('#message').innerText(),/정확히/);
 await page.locator('details summary').click();for(const c of coverage.chapters)await page.locator('#link-'+c.id).fill('https://arca.live/b/example/'+Number(c.id));await page.locator('#make-index').click();assert.equal(((await page.locator('#index-result').inputValue()).match(/<a /g)||[]).length,8);
 await page.goto(open('전체보기.html'));assert.equal(await page.locator('details').count(),48);assert.equal(await page.locator('img').count(),93);await page.locator('[data-open="1"]').click();assert.equal(await page.locator('details[open]').count(),48);
 assert.deepEqual(errors,[]);
 const evidence={checkedAt:new Date().toISOString(),source:'v1.26.5 / 5349da7',chapters:results,featureSearch:true,deepLinksOpenSection:true,publishingHelper:{allEightChapters:true,uploadOrder:true,filenameMapping:true,foldedAndUnfolded:true,invalidUrlsRejected:true,indexGeneration:true},errors,arcaServerSave:'not tested',liveRisuAndAICalls:'not tested; source-rendered fixture environment'};
 fs.writeFileSync(path.join(dir,'verification.json'),Buffer.from(JSON.stringify(evidence,null,2)+'\n','utf8'));
 console.log(JSON.stringify({chapters:results.length,sections:48,images:93,errors}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
