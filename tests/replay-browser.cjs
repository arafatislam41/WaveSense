const { chromium } = require('playwright-core');
const path = require('node:path'),
  url = require('node:url'),
  fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    p.setDefaultTimeout(8000);
    const errors = [],
      requests = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await p.goto(url.pathToFileURL(path.resolve(__dirname, '../WaveSense.html')).href);
    const click = (s) => p.locator(s).click(),
      txt = (s) => p.locator(s).textContent();
    await click('#setup');
    await p.selectOption('#route', 'loop');
    await p.selectOption('#pace', '1.5');
    await p.selectOption('#noise', '3');
    await click('#setupDialog [value=apply]');
    await click('#setup');
    assert.equal(await p.inputValue('#route'), 'loop');
    await p.selectOption('#route', 'center');
    await p.selectOption('#pace', '1');
    await p.selectOption('#noise', '1');
    await click('#setupDialog [value=apply]');
    await click('#replay');
    for (const id of ['empty', 'work', 'drink', 'test']) {
      await click('[data-clip=' + id + ']');
      console.log(await txt('#clipTitle'), await txt('#stats'), await txt('#compare'));
    }
    assert.match(await txt('#comparisonHint'), /Synthetic benchmark/);
    const initial = await txt('#compare');
    await click('#filter');
    assert.notEqual(await txt('#compare'), initial);
    await click('#defaults');
    assert.equal(await txt('#compare'), initial);
    await p.selectOption('#speed', '4');
    await click('#play');
    await p.waitForTimeout(550);
    await click('#play');
    assert.ok(parseFloat(await txt('#position')) > 1);
    await click('#repeat');
    await p.locator('#seek').press('End');
    await click('#play');
    await p.waitForTimeout(200);
    await click('#play');
    assert.ok(parseFloat(await txt('#position')) < 5);
    await p.selectOption('#processing', 'raw');
    await p.locator('#tune').press('ArrowRight');
    assert.equal(await txt('#tuneVal'), '56%');
    await click('#defaults');
    await p.locator('.eventLink').first().click();
    await click('#play');
    assert.ok(parseFloat(await txt('#position')) >= 8);
    const [download] = await Promise.all([p.waitForEvent('download'), click('#clipExport')]);
    const buffer = fs.readFileSync(await download.path());
    assert.equal(buffer.toString().split('\n').length, 1201);
    await p.setInputFiles('#picker', {
      name: 'bad.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('wrong data'),
    });
    await p.locator('#notice').waitFor({ state: 'visible' });
    await p.setInputFiles('#picker', { name: '<img onerror=x>.csv', mimeType: 'text/csv', buffer });
    await p.locator('#personal .pick').waitFor();
    assert.equal(await txt('#clipTitle'), '<img onerror=x>');
    assert.equal(await p.locator('img').count(), 0);
    await click('#monitor');
    await click('#record');
    await p.waitForFunction(() => document.getElementById('record').textContent.includes('00:03'));
    await click('#record');
    await p.locator('#personal .pick').nth(1).waitFor();
    assert.equal(await txt('#source'), 'Simulation');
    assert.ok(parseFloat(await txt('#stats .stat:first-child b')) > 30);
    await p.reload();
    await click('#replay');
    await p.locator('#personal .pick').nth(1).waitFor();
    assert.equal(await txt('#storeCount'), '2/10');
    await p.locator('#personal .square').first().click();
    await click('#remove [value=delete]');
    await p.waitForFunction(() => document.getElementById('storeCount').textContent === '1/10');
    for (const width of [320, 390, 768, 820, 930, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'width ' + width);
    }
    await p.emulateMedia({ media: 'print' });
    assert.ok((await p.pdf({ format: 'A4', printBackground: true })).length > 10000);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(
      'PASS: recordings, analysis, controls, print, clip persistence, safe CSV, no external requests',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
