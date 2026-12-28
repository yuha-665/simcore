const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('url');
const { chromium } = require('C:/claude/autoqa/node_modules/playwright');
const dir = __dirname;

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 });
    await context.route(/^https?:/, route => route.abort());
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
    assert.equal(await page.locator('details').count(), 3);
    assert.equal(await page.locator('details[open]').count(), 0);
    await page.screenshot({ path: path.join(dir, 'guide-overview.png'), fullPage: true });
    await page.locator('summary').nth(0).click();
    assert.equal(await page.locator('details[open]').count(), 1);
    await page.locator('summary').nth(1).focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('details[open]').count(), 2);
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('details[open]').count(), 1);
    await page.evaluate(() => document.querySelectorAll('details').forEach(el => { el.open = true; }));
    await page.waitForFunction(() => [...document.images].every(img => img.complete && img.naturalWidth > 0));
    assert.equal(await page.locator('img').count(), 11);
    assert.equal(await page.locator('a[target="_blank"] > img').count(), 11);
    assert.ok(await page.locator('img').evaluateAll(images => images.every(img => img.src === img.parentElement.href)));
    const layouts = [];
    for (const width of [1000, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const size = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(size.scroll <= size.client + 1, JSON.stringify(size));
      layouts.push({ width, noHorizontalOverflow: true });
    }
    await page.setViewportSize({ width: 390, height: 960 });
    await page.evaluate(() => { document.activeElement.blur(); document.querySelectorAll('details').forEach((el, i) => { el.open = i === 0; }); window.scrollTo(0, 0); });
    await page.screenshot({ path: path.join(dir, 'guide-mobile.png'), fullPage: true });

    await page.goto(pathToFileURL(path.join(dir, '게시준비.html')).href);
    const names = fs.readFileSync(path.join(dir, '이미지-순서.txt'), 'utf8').trim().split('\n').map(line => line.split('\t')[1]);
    // Unsorted uploaded HTML must be mapped back to the intended file order.
    await page.locator('#uploaded').fill([...names].reverse().map(name => '<img src="https://example.com/' + name + '?a=1&amp;b=2">').join('\n'));
    await page.locator('#extract').click();
    assert.match(await page.locator('#message').innerText(), /파일명/);
    assert.equal(await page.locator('#img-0').inputValue(), 'https://example.com/' + names[0] + '?a=1&b=2');
    await page.locator('#generate').click();
    const folded = await page.locator('#result').inputValue();
    assert.equal((folded.match(/<details\b/g) || []).length, 3);
    assert.equal((folded.match(/<img\b/g) || []).length, 11);
    assert.ok(!folded.includes('__ARCA_IMAGE_'));
    assert.ok(folded.includes('?a=1&amp;b=2'));
    await page.locator('#fold').uncheck();
    assert.ok(await page.locator('#copy').isDisabled());
    await page.locator('#generate').click();
    const unfolded = await page.locator('#result').inputValue();
    assert.ok(!/<\/?(?:details|summary)\b/.test(unfolded));
    assert.equal((unfolded.match(/<img\b/g) || []).length, 11);
    await page.locator('#img-0').fill('javascript:alert(1)');
    await page.locator('#generate').click();
    assert.match(await page.locator('#result-message').innerText(), /HTTPS/);
    assert.ok(await page.locator('#copy').isDisabled());
    await page.locator('#uploaded').fill('https://example.com/one.png');
    await page.locator('#extract').click();
    assert.match(await page.locator('#message').innerText(), /정확히 11장/);
    assert.deepEqual(pageErrors, []);
    const evidence = { checkedAt: new Date().toISOString(), article: { sections: 3, images: 11, initiallyClosed: true, independentFolding: true, keyboardToggle: true, layouts }, publishingHelper: { nameMapping: true, escapedImageUrls: true, foldedExport: true, unfoldedExport: true, invalidInputRejected: true }, pageErrors, arcaServerSave: 'not tested' };
    fs.writeFileSync(path.join(dir, 'verification.json'), Buffer.from(JSON.stringify(evidence, null, 2) + '\n', 'utf8'));
    console.log(JSON.stringify(evidence));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
