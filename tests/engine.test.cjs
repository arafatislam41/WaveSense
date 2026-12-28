const test = require('node:test');
const assert = require('node:assert/strict');
const { Lab, Detector, CHANNELS, HZ, LIMIT } = require('../src/engine');
function advance(lab, seconds) {
  for (let i = 0; i < seconds * HZ; i++) lab.step();
}
test('walking, standing and empty settle correctly across 20 simulated seeds', () => {
  for (let seed = 0; seed < 20; seed++) {
    const lab = new Lab(seed);
    for (const mode of ['walking', 'standing', 'walking', 'empty']) {
      lab.select(mode);
      advance(lab, 4);
      assert.ok(lab.rows.slice(-3 * HZ).every((r) => r.active === (mode === 'walking')));
    }
  }
});
test('ignores scene name when supplied constant samples', () => {
  const lab = new Lab();
  lab.generate = () => new Array(CHANNELS).fill(12);
  advance(lab, 4);
  assert.equal(lab.sensor.score, 0);
  assert.equal(lab.sensor.active, false);
});
test('invalid frames are rejected before buffering', () => {
  const d = new Detector();
  for (const bad of [[], new Array(CHANNELS).fill(NaN), new Array(CHANNELS).fill(Infinity)])
    assert.throws(() => d.update(bad));
  assert.equal(d.window.length, 0);
});
test('sensitivity affects the decision independently of amplitude score', () => {
  const a = new Lab(),
    b = new Lab();
  a.sensor.sensitivity = 0;
  b.sensor.sensitivity = 100;
  advance(a, 2);
  advance(b, 2);
  assert.equal(a.sensor.score, b.sensor.score);
  assert.ok(a.rows.some((r, i) => r.active !== b.rows[i].active));
});
test('calibrates on 60 frames, then restores prior scene', () => {
  const l = new Lab();
  advance(l, 1);
  l.calibrate();
  l.select('empty');
  advance(l, 2);
  assert.equal(l.remaining, 20);
  advance(l, 1);
  assert.equal(l.remaining, 0);
  assert.ok(l.sensor.floor > 0 && l.sensor.floor < 1);
  assert.ok(l.rows.slice(-60).every((r) => !r.active && r.mode === 'calibration'));
  advance(l, 1);
  assert.equal(l.scene, 'walking');
  assert.ok(l.sensor.active);
});
test('10-minute buffer exports labelled and correctly timed data', () => {
  const lab = new Lab();
  advance(lab, 601);
  assert.equal(lab.rows.length, LIMIT);
  assert.equal(lab.rows[0].t, 1.05);
  const rows = lab.csv().split('\r\n');
  assert.equal(rows.length, LIMIT + 1);
  assert.ok(rows.every((r) => r.split(',').length === CHANNELS + 6));
  assert.match(rows.at(-1), /^601.00,simulation,walking,/);
});
test('the event log tracks real transitions, capped at 500', () => {
  const l = new Lab();
  advance(l, 3);
  l.select('empty');
  advance(l, 2);
  assert.deepEqual(
    l.log.map((e) => e.label),
    ['Motion ended', 'Scene changed', 'Motion detected', 'Simulation started'],
  );
  for (let i = 0; i < 510; i++) l.note('event ' + i);
  assert.equal(l.log.length, 500);
  assert.equal(l.log[0].label, 'event 509');
});
