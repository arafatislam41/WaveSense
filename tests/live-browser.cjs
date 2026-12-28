const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  url = require('node:url'),
  path = require('node:path');
const manifest = require('../firmware/bin/manifest.json');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1366, height: 900 } }),
      errors = [];
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on('dialog', (d) => d.accept());
    await p.addInitScript(() => {
      window.writes = [];
      window.flashLog = [];
      const port = {
        getInfo() {
          return { usbVendorId: 0x303a, usbProductId: 0x1001 };
        },
        async open(options) {
          if (options.baudRate !== 115200) throw Error('baud rate');
          this.readable = new ReadableStream({
            start(c) {
              window.feed = (s) => c.enqueue(new TextEncoder().encode(s));
              window.unplug = () => c.close();
            },
          });
          this.writable = new WritableStream({
            write(data) {
              writes.push(new TextDecoder().decode(data));
            },
          });
        },
        async close() {},
        async setSignals() {},
      };
      Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port } });
    });
    await p.goto(url.pathToFileURL(path.resolve(__dirname, '../WaveSense.html')).href);
    const click = (s) => p.click('#' + s),
      txt = (s) => p.textContent('#' + s),
      wait = (id, text) =>
        p.waitForFunction(([i, t]) => document.getElementById(i).textContent.includes(t), [id, text]);
    await click('device');
    assert.ok(await p.evaluate(() => paused));
    for (const width of [320, 390, 768, 1366]) {
      await p.setViewportSize({ width, height: 900 });
      assert.ok(
        await p.evaluate(() => hardware.scrollWidth <= hardware.clientWidth + 1),
        'dialog overflow at ' + width,
      );
    }
    assert.ok(
      await p.evaluate(async () => {
        const stub = await WaveFlash.getStubJsonByChipName('ESP32-S3', 0);
        return !!stub?.text && !!stub.data && typeof WaveFlash.ESPLoader.prototype.detectChip === 'function';
      }),
      'offline ESP32-S3 stub',
    );
    await p.exposeFunction('verifyFlash', (address, blocks) => {
      const part = manifest.parts.find((x) => x.address === address);
      const got = require('zlib').inflateSync(Buffer.concat(blocks.map((a) => Buffer.from(a))));
      assert.deepEqual(got, fs.readFileSync(path.join(__dirname, '../firmware/bin', part.file)));
      return require('crypto').createHash('md5').update(got).digest('hex');
    });
    await p.evaluate(() => {
      window.chip = 'ESP32';
      const proto = WaveFlash.ESPLoader.prototype;
      proto.detectChip = async function () {
        this.chip = { CHIP_NAME: window.chip };
      };
      proto.getSecurityInfo = async () => ({
        chipId: 9,
        parsedFlags: { SECURE_BOOT_EN: window.protectedBoard },
        flashCryptCnt: 0,
      });
      proto.runStub = async function () {
        this.IS_STUB = true;
        this.FLASH_WRITE_SIZE = 0x4000;
      };
      proto.detectFlashSize = async () => window.size;
      proto.eraseFlash = async () => {
        throw Error('unexpected full erase');
      };
      proto.flashDeflBegin = async function (size, packed, address) {
        this.blocks = [];
        flashLog.push([address, size]);
        return Math.ceil(packed / this.FLASH_WRITE_SIZE);
      };
      proto.flashDeflBlock = async function (bytes, seq) {
        this.blocks[seq] = Array.from(bytes);
      };
      proto.flashDeflFinish = async () => {};
      proto.flashMd5sum = async function (address) {
        return window.verifyFlash(address, this.blocks);
      };
      proto.flashBegin = async () => {};
      proto.flashFinish = async () => {};
      proto.after = async (mode) => flashLog.push(mode);
      WaveFlash.Transport.prototype.disconnect = async () => {};
    });
    await click('usbFlash');
    await wait('usbHint', 'unlocked');
    await p.evaluate(() => {
      window.chip = 'ESP32-S3';
      window.protectedBoard = true;
    });
    await click('usbFlash');
    await wait('usbHint', 'protected');
    await p.evaluate(() => {
      window.protectedBoard = false;
      window.size = '2MB';
    });
    await click('usbFlash');
    await wait('usbHint', '4 MB');
    assert.deepEqual(await p.evaluate(() => flashLog), []);
    await p.evaluate(() => (window.size = '16MB'));
    await click('usbFlash');
    await wait('usbState', 'Identifying').catch(async (e) => {
      console.error(await txt('usbHint'));
      throw e;
    });
    assert.deepEqual(await p.evaluate(() => flashLog), [
      ...manifest.parts.map((x) => [x.address, x.size]),
      'hard_reset',
    ]);
    const status = async (s) =>
      p.evaluate(
        (s) => {
          feed('boot\r\nWS');
          feed('1,S,ESP32-S3,' + s + '\r\n');
        },
        manifest.version + ',' + s,
      );
    assert.ok(await p.isDisabled('#usbJoin'));
    await status('NEED_WIFI');
    await wait('usbState', 'NEED WIFI');
    await p.fill('#usbName', 'Lab');
    await p.fill('#usbKey', '12345678');
    await click('usbJoin');
    await p.waitForFunction(() => writes.length === 1);
    assert.equal(await p.inputValue('#usbKey'), '');
    assert.deepEqual(await p.evaluate(() => writes), ['WS1,WIFI,4c6162,3132333435363738\n']);
    await status('ONLINE');
    const frames = (start, n, change = false) =>
      p.evaluate(
        ([start, n, change]) => {
          for (let i = start; i < start + n; i++)
            feed(
              [
                'WS1',
                'F',
                i,
                i * 50,
                -54,
                2,
                ...Array.from({ length: 32 }, (_, j) => (change && (i + j) % 2 ? 2500 : 1000)),
              ].join(',') + '\n',
            );
        },
        [start, n, change],
      );
    await frames(1, 1);
    await wait('usbMotion', 'Ready');
    await click('usbCal');
    await frames(2, 102);
    await wait('usbMotion', 'No motion');
    await frames(104, 10, true);
    await wait('usbMotion', 'Motion detected');
    const [dl] = await Promise.all([p.waitForEvent('download'), click('usbSave')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    assert.equal(require('../src/analysis.js').parse(csv).frames.length, 113);
    assert.ok(!csv.includes('12345678'));
    await wait('usbMotion', 'No data');
    await status('NEED_WIFI');
    await click('usbForget');
    await p.waitForFunction(() => writes.length === 2);
    assert.equal(await p.evaluate(() => writes.at(-1)), 'WS1,FORGET\n');
    await p.evaluate(() => unplug());
    await wait('usbState', 'Disconnected');
    assert.ok(await p.isDisabled('#usbJoin'));
    await click('usbConnect');
    await wait('usbState', 'Identifying');
    await click('usbExit');
    await p.waitForFunction(() => !paused && !hardware.open);
    assert.deepEqual(errors, []);
    console.log(
      'PASS: offline flasher bundle, simulated chip/flash guards, USB stream, credentials, motion, CSV, timeout, reconnect, small screens',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
