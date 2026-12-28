const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const S3 = require('../src/sensor.js'),
  signals = require('../src/analysis.js');
const frame = (seq, motion = false) => ({
  seq,
  ms: seq * 50,
  rssi: -52,
  n: 3,
  amps: Array.from({ length: 32 }, (_, i) => (motion ? 10 + ((seq + i) % 2) * 14 : 10)),
});
test('WS1 parsing rejects incomplete, oversized, invalid and zero data', () => {
  const f = frame(1),
    s = ['WS1', 'F', 1, 50, -52, 3, ...f.amps.map((a) => a * 100)].join(',');
  assert.deepEqual(S3.parse(s), f);
  for (const bad of [
    s + ',0',
    s.slice(0, -5),
    s.replace('-52', '999'),
    s.replace('WS1', 'WS2'),
    s.replaceAll('1000', '0'),
    s.replace('1000', 'NaN'),
    s.replace('1000', ''),
    s.repeat(3),
    'WS1,S,ESP32,1.1.0,ONLINE',
  ])
    assert.equal(S3.parse(bad), undefined);
});
test('UTF8 byte limits and USB command escaping', () => {
  assert.equal(S3.provision('A,B\n', '12345678'), 'WS1,WIFI,412c420a,3132333435363738\n');
  for (const ssid of ['', 'x'.repeat(33), '\u09ac'.repeat(11), '\0'])
    assert.throws(() => S3.provision(ssid, '12345678'));
  assert.throws(() => S3.provision('x', '1234567'));
});
test('calibration, normalized change, recovery and stream loss', () => {
  const m = new S3.Motion();
  m.calibrate(0);
  for (let i = 0; i <= 100; i++) m.add(frame(i));
  assert.ok(m.threshold > 0);
  assert.equal(m.on, false);
  for (let i = 101; i < 112; i++) m.add(frame(i, true));
  assert.equal(m.on, true);
  for (let i = 112; i < 170; i++) m.add(frame(i));
  assert.equal(m.on, false);
  m.reset();
  assert.equal(m.threshold, null);
});
test('live CSV roundtrips in Replay, dropouts split the buffer', () => {
  const arr = Array.from({ length: 100 }, (_, i) => frame(i, true));
  assert.deepEqual(
    signals.parse(S3.csv(arr)).frames,
    arr.map((f) => f.amps),
  );
  assert.ok(S3.continuous(arr[0], arr[1]));
  assert.ok(!S3.continuous(arr[0], arr[2]));
  assert.ok(!S3.continuous(arr[0], { ...arr[1], ms: 100 }));
});
test('ESP32-S3 images, device hash, partition map and embedded digests agree', () => {
  const m = require('../firmware/bin/manifest.json');
  const sha = (b, alg = 'sha256') => crypto.createHash(alg).update(b).digest();
  const page = fs.readFileSync(path.join(__dirname, '../WaveSense.html'), 'utf8');
  assert.deepEqual(
    m.parts.map((p) => p.address),
    [0, 0x8000, 0x10000],
  );
  for (const p of m.parts) {
    const b = fs.readFileSync(path.join(__dirname, '../firmware/bin', p.file));
    assert.equal(sha(b).toString('hex'), p.sha256);
    assert.equal(b.length, p.size);
    assert.ok(page.includes(b.toString('base64')));
    if (p.address === 0x8000) {
      assert.equal(b.readUInt32LE(4), 0x9000);
      assert.equal(b.readUInt32LE(68), 0x10000);
      assert.deepEqual(sha(b.subarray(0, 96), 'md5'), b.subarray(112, 128));
    } else {
      assert.equal(b[0], 0xe9);
      assert.equal(b.readUInt16LE(12), 9);
      assert.deepEqual(sha(b.subarray(0, -32)), b.subarray(-32));
      if (p.address) assert.ok(b.includes(Buffer.from('WS1,S,ESP32-S3,' + m.version + ',')));
    }
  }
});
