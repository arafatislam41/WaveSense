// Optional smoke check. Provide playwright-core and installed Google Chrome.
const { chromium } = require('playwright-core');
const path = require('node:path'),
  url = require('node:url'),
  fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    p.setDefaultTimeout(6500);
    const errors = [],
      requests = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await p.goto(url.pathToFileURL(path.resolve(__dirname, '../WaveSense.html')).href);
    const click = (s) => p.locator(s).click();
    const check = (s) =>
      p.waitForFunction((wanted) => document.querySelector('#status').textContent === wanted, s);
    const txt = (s) => p.locator(s).textContent();
    assert.equal(await p.locator('meta[name=author]').getAttribute('content'), 'Md. Arafat Islam');
    assert.equal(await txt('#status'), 'Motion detected');
    await click('[data-scene=empty]');
    await check('No motion');
    await click('[data-scene=standing]');
    await p.waitForTimeout(800);
    assert.equal(await txt('#status'), 'No motion');
    await click('[data-scene=walking]');
    await check('Motion detected');
    await click('#pause');
    const timer = await txt('#clock');
    await p.waitForTimeout(1100);
    assert.equal(await txt('#clock'), timer);
    await click('#pause');
    await p.locator('#sensitivity').press('ArrowRight');
    assert.equal(await txt('#value'), '56%');
    await click('#calibrate');
    assert.equal(await txt('#status'), 'Calibrating');
    await check('Motion detected');
    for (const name of ['score', 'heat', 'signal']) {
      await click('[data-mode=' + name + ']');
      await p.selectOption('#span', name === 'heat' ? '60' : '15');
      await p.locator('#graph').hover({ position: { x: 960, y: 80 } });
      assert.ok(await p.isVisible('#tip'));
    }
    await click('#expand');
    await click('#in');
    await click('#out');
    await click('#home');
    await p.keyboard.press('Escape');
    assert.equal((await p.locator('#field').getAttribute('class')) || '', '');
    await click('#events');
    assert.match(await txt('#entries'), /Calibration complete/);
    const [download] = await Promise.all([p.waitForEvent('download'), click('#export')]);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    assert.match(csv, /simulation,calibration/);
    assert.ok(csv.split('\r\n').length > 300);
    await click('#reset');
    await click('#confirm [value=reset]');
    await p.locator('#display').waitFor({ state: 'visible' });
    assert.equal(await txt('#value'), '55%');
    assert.equal(await txt('#title'), 'Motion monitor');
    await click('#help');
    assert.ok(await p.locator('#guide').isVisible());
    assert.ok(/[\u0980-\u09ff]/.test(await txt('#guide')));
    await click('.close');
    for (const width of [320, 390, 768, 800, 1024, 1440]) {
      await p.setViewportSize({ width, height: 850 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'width ' + width);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(
      'PASS: scenes, pause, sensitivity, calibration, charts, camera controls, log, CSV, session reset, Bangla guide, six viewport widths, offline',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
