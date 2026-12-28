'use strict';
const HZ = 20,
  CHANNELS = 32,
  LIMIT = HZ * 60 * 10;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function randomStream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
// Capsule-shaped route, in virtual metres. Walk speed follows arc length.
function routeAt(distance) {
  const radius = 0.72,
    half = 0.68,
    turn = Math.PI * radius,
    straight = 2 * half;
  let s = (distance + half) % (2 * (turn + straight));
  if (s < straight) return { x: s - half, z: -radius, angle: 0 };
  s -= straight;
  if (s < turn)
    return { x: half + radius * Math.sin(s / radius), z: -radius * Math.cos(s / radius), angle: s / radius };
  s -= turn;
  if (s < straight) return { x: half - s, z: radius, angle: Math.PI };
  const theta = (s - straight) / radius;
  return { x: -half - radius * Math.sin(theta), z: radius * Math.cos(theta), angle: Math.PI + theta };
}
function simulator(seed = 41) {
  const rand = randomStream(seed);
  const phases = Array.from({ length: CHANNELS }, () => rand() * 6.28);
  return (t, scene, phase = t, strength = 1, noiseGain = 1) =>
    phases.map((p, i) => {
      const noise = (rand() + rand() + rand() - 1.5) * 0.59;
      const base = 17 + i * 0.49 + Math.sin(i * 0.8) * 1.1 + 0.42 * Math.sin(t * 0.92 + p);
      const s = phase * 5.4 + Math.sin(t * 1.9) * 0.36;
      const wave =
        Math.sin(s + p) +
        0.55 * Math.cos(2 * s + p * 3) +
        0.32 * Math.sin(3 * s - p) +
        0.26 * Math.cos(t * 13.4 + p);
      const signal =
        scene === 'walking'
          ? strength * (3.9 + 0.8 * Math.sin(t * 2.3)) * wave
          : scene === 'standing'
            ? 0.65 * Math.sin(t * 1.7 + p) + 0.19 * wave
            : 0;
      return Math.max(0, base + signal + noise * noiseGain);
    });
}
// Only numerical amplitude frames enter the detector.
class Detector {
  constructor() {
    this.window = [];
    this.sensitivity = 55;
    this.floor = 0.28;
    this.score = 0;
    this.active = false;
    this.noise = null;
  }
  get threshold() {
    return 78 - this.sensitivity * 0.68;
  }
  calibrate() {
    this.noise = [];
    this.window = [];
    this.score = 0;
    this.active = false;
  }
  update(frame) {
    if (frame.length !== CHANNELS || !frame.every(Number.isFinite))
      throw new Error('Invalid amplitude frame');
    this.window.push(frame);
    if (this.window.length > 12) this.window.shift();
    const n = this.window.length;
    let sum = 0;
    for (let i = 0; i < CHANNELS; i++) {
      let a = 0,
        b = 0;
      for (const row of this.window) {
        a += row[i];
        b += row[i] * row[i];
      }
      sum += Math.max(0, b / n - (a / n) ** 2);
    }
    const rms = Math.sqrt(sum / CHANNELS);
    if (this.noise) {
      if (n >= 6) this.noise.push(rms);
      if (this.noise.length >= 3 * HZ - 5) {
        this.floor = this.noise.sort((a, b) => a - b)[Math.floor(this.noise.length * 0.9)];
        this.noise = null;
      }
      return;
    }
    const score = 100 * (1 - Math.exp(-Math.max(0, rms - this.floor) / 2.15));
    this.score += 0.29 * (score - this.score);
    this.active = this.score > this.threshold - (this.active ? 5 : 0);
  }
}
class Lab {
  constructor(seed = 41) {
    this.generate = simulator(seed);
    this.route = false;
    this.pace = 1;
    this.noiseGain = 1;
    this.walkTime = 0;
    this.sensor = new Detector();
    this.tick = 0;
    this.scene = 'walking';
    this.log = [];
    this.rows = [];
    this.remaining = 0;
    this.note('Simulation started');
  }
  note(label) {
    this.log.unshift({ time: this.tick / HZ, label, scene: this.scene, score: this.sensor.score });
    if (this.log.length > 500) this.log.pop();
  }
  select(scene) {
    if (this.remaining || scene === this.scene) return;
    this.scene = scene;
    this.note('Scene changed');
  }
  calibrate() {
    if (this.remaining) return;
    this.remaining = HZ * 3;
    this.sensor.calibrate();
    this.note('Calibrating empty room');
  }
  step() {
    const mode = this.remaining ? 'calibration' : this.scene;
    const t = ++this.tick / HZ;
    if (mode === 'walking') this.walkTime += this.pace / HZ;
    const loc = this.route ? routeAt(this.walkTime * 1.2) : null;
    const gain = loc ? 1 - (0.37 * Math.abs(loc.z)) / 0.72 : 1;
    const frame = this.generate(
      t,
      this.remaining ? 'empty' : this.scene,
      this.walkTime,
      gain,
      this.noiseGain,
    );
    const { sensor } = this,
      was = sensor.active;
    sensor.update(frame);
    if (this.remaining) {
      if (!--this.remaining) this.note('Calibration complete');
    } else if (was !== sensor.active) this.note(sensor.active ? 'Motion detected' : 'Motion ended');
    const row = { t, mode, frame, score: sensor.score, active: sensor.active, threshold: sensor.threshold };
    this.rows.push(row);
    if (this.rows.length > LIMIT) this.rows.shift();
    return row;
  }
  csv() {
    const header = [
      'time_s',
      'source',
      'scene',
      'motion_score',
      'threshold',
      'motion',
      ...Array.from({ length: CHANNELS }, (_, i) => 'sc_' + (i + 1)),
    ];
    return [
      header.join(','),
      ...this.rows.map((r) =>
        [
          r.t.toFixed(2),
          'simulation',
          r.mode,
          r.score.toFixed(2),
          r.threshold.toFixed(2),
          +r.active,
          ...r.frame.map((v) => v.toFixed(4)),
        ].join(','),
      ),
    ].join('\r\n');
  }
}
if (typeof module !== 'undefined')
  module.exports = { Lab, Detector, CHANNELS, HZ, LIMIT, routeAt, simulator, clamp };
