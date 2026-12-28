const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const test = require('node:test'),
  assert = require('node:assert/strict');
const { Lab, routeAt } = require('../src/engine');
const Signals = require('../src/analysis');
const samples = require('../data/homehar.json');
// Execute the same browser scripts together with no DOM or network.
const { analyzeClip, clipCSV, challenge } = vm.runInNewContext(
  ['engine', 'analysis', 'experiment']
    .map((s) => fs.readFileSync(path.join(__dirname, '../src', s + '.js'), 'utf8'))
    .join('\n') + '\n;({analyzeClip,clipCSV,challenge})',
);
test('all 3 real excerpts contain 40 s of usable bins, with aligned labels', () => {
  assert.equal(Object.values(samples).length, 3);
  for (const c of Object.values(samples)) {
    assert.equal(Signals.valid(c.frames).length, 800);
    assert.ok(c.count > 7500);
    const a = analyzeClip(c, { reference: samples.empty.frames });
    assert.equal(a.flags.filter(Boolean).length, a.positive);
    assert.equal(
      a.spans.reduce((s, x) => s + x.to - x.from + 1, 0),
      a.positive,
    );
    assert.ok(a.scores.every((x) => x >= 0 && x <= 100));
  }
  assert.equal(samples.empty.filled, 1);
});
test('CSV round trips retain amplitudes, without trusting saved decisions', () => {
  const lab = new Lab();
  for (let i = 0; i < 100; i++) lab.step();
  const raw = Signals.parse(lab.csv());
  const replay = Signals.parse(clipCSV(raw, analyzeClip(raw)));
  assert.deepEqual(raw.frames, replay.frames);
  assert.equal(raw.source, 'Simulation import');
});
test('bad timestamps, duplicate columns, null, non-numeric, negative and excessive values fail closed', () => {
  const lab = new Lab();
  for (let i = 0; i < 40; i++) lab.step();
  const csv = lab.csv();
  for (const bad of [
    'wrong',
    csv.replace('sc_2,', 'sc_1,'),
    csv.replace('0.10,', '0.50,'),
    ...['NaN', '', -1, 'Infinity', 1e10].map((s) => csv.replace(/,[\d.]+\r\n/, ',' + s + '\r\n')),
  ]) {
    assert.throws(() => Signals.parse(bad));
  }
});
test('I/Q bins use magnitudes, aggregate and interpolate one missing slot', () => {
  const header = 'type,mac,channel,local_timestamp,data';
  const row = (i, x = 3) =>
    'CSI_DATA,test,6,' +
    i * 50000 +
    ',"' +
    JSON.stringify(Array.from({ length: 128 }, (_, j) => (j % 2 ? 4 : x))) +
    '"';
  const rows = Array.from({ length: 42 }, (_, i) => row(i));
  rows.splice(20, 1);
  rows.splice(1, 0, row(0.5, 0));
  const result = Signals.parse([header, ...rows].join('\n'));
  assert.equal(result.frames[0][0], 4.5);
  assert.equal(result.frames[20][0], 5);
  assert.equal(result.filled, 1);
  assert.throws(() => Signals.parse([header, ...rows].join('\n').replace('test,6', 'test,11')));
  assert.throws(() => Signals.parse([header, ...rows].join('\n').replace('[3,4', '[130,4')));
  rows.splice(21, 1);
  assert.throws(() => Signals.parse([header, ...rows].join('\n')));
});
test('gain normalization removes a pure change of scale', () => {
  const frames = Array.from({ length: 100 }, (_, i) => Array(32).fill(i % 2 ? 23 : 35));
  const ref = Array(60).fill(Array(32).fill(25));
  assert.equal(analyzeClip({ frames }, { reference: ref, denoise: false }).positive, 0);
  assert.ok(analyzeClip({ frames }, { reference: ref, normalized: false, denoise: false }).positive > 70);
});
test('filter improves aggregate F1 across 12 variations of the synthetic stress case', () => {
  let scores = [0, 0];
  for (let i = 0; i < 12; i++) {
    const c = challenge(501 + i);
    for (let f = 0; f < 2; f++) {
      const { tp, fp, fn, tn } = analyzeClip(c, { denoise: !!f }).counts;
      assert.equal(tp + fp + fn + tn, 1200);
      scores[f] += (2 * tp) / (2 * tp + fp + fn);
    }
  }
  console.log(
    'Mean simulated F1, filter off / on',
    scores.map((v) => (v / 12).toFixed(4)),
  );
  assert.ok(scores[1] > scores[0]);
});
test('ground truth is only used for counting errors', () => {
  const c = challenge();
  const a = analyzeClip(c),
    b = analyzeClip({ ...c, truth: c.truth.map((x) => !x) });
  assert.deepEqual(a.scores, b.scores);
  assert.deepEqual(a.flags, b.flags);
});
test('loop trajectory is continuous, bounded and stops when standing', () => {
  const l = new Lab();
  l.route = true;
  let prev = routeAt(0);
  for (let i = 0; i < 400; i++) {
    l.step();
    const p = routeAt(l.walkTime * 1.2);
    assert.ok(Math.abs(p.x) <= 1.401 && Math.abs(p.z) <= 0.721);
    assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) < 0.061);
    prev = p;
  }
  l.select('standing');
  l.step();
  assert.deepEqual(routeAt(l.walkTime * 1.2), prev);
});
