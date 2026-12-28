const S3 = (() => {
  const states = [
    'NEED_WIFI',
    'CONNECTING',
    'RETRY',
    'ONLINE',
    'NO_CSI',
    'CSI_ERROR',
    'NVS_ERROR',
    'WIFI_ERROR',
    'SAVE_ERROR',
    'BAD_WIFI',
  ];
  function parse(line) {
    if (line.length > 255) return;
    const a = line.split(',');
    if (a[0] !== 'WS1') return;
    if (
      a[1] === 'S' &&
      a.length === 5 &&
      a[2] === 'ESP32-S3' &&
      /^\d+\.\d+\.\d+[-.\w]*$/.test(a[3]) &&
      states.includes(a[4])
    )
      return { state: a[4], version: a[3] };
    if (a[1] !== 'F' || a.length !== 38 || !a.slice(2).every((v) => /^-?\d{1,10}$/.test(v))) return;
    const [seq, ms, rssi, n, ...values] = a.slice(2).map(Number);
    if (
      seq < 0 ||
      ms < 0 ||
      seq > 0xffffffff ||
      ms > 0xffffffff ||
      rssi > 0 ||
      rssi < -128 ||
      n < 1 ||
      n > 24 ||
      values.some((v) => v < 0 || v > 18102) ||
      !values.some(Boolean)
    )
      return;
    return { seq, ms, rssi, n, amps: values.map((v) => v / 100) };
  }
  function provision(ssid, key) {
    function hex(s, min, max) {
      const bytes = new TextEncoder().encode(s);
      if (bytes.length < min || bytes.length > max || bytes.includes(0))
        throw Error('Use 1–32 UTF-8 bytes for SSID and 8–63 for password.');
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return 'WS1,WIFI,' + hex(ssid, 1, 32) + ',' + hex(key, 8, 63) + '\n';
  }
  class Motion {
    constructor() {
      this.reset();
    }
    reset() {
      this.previous = null;
      this.average = 0;
      this.samples = [];
      this.base = null;
      this.start = null;
      this.on = false;
      this.high = 0;
      this.history = [];
    }
    calibrate(ms) {
      this.reset();
      this.start = ms;
    }
    get threshold() {
      return this.base === null ? null : Math.max(1, this.base * 2 ** ((50 - this.sense) / 40));
    }
    sense = 50;
    add({ amps, ms }) {
      const avg = amps.reduce((a, b) => a + b) / 32;
      const v = amps.map((x) => x / avg);
      if (this.previous) {
        // RMS change of the normalized spectral shape, smoothed across adjacent frames.
        const delta = 100 * Math.sqrt(v.reduce((sum, x, i) => sum + (x - this.previous[i]) ** 2, 0) / 32);
        this.average = this.average * 0.72 + Math.min(100, delta) * 0.28;
        if (this.start !== null) {
          this.samples.push(this.average);
          if ((ms - this.start) >>> 0 >= 5000 && this.samples.length >= 60) {
            const sorted = this.samples.slice().sort((a, b) => a - b);
            this.base = Math.max(2, sorted[Math.floor(sorted.length * 0.95)] * 1.45 + 0.5);
            this.start = null;
          }
        }
        if (this.threshold !== null) {
          this.high = this.average > this.threshold ? this.high + 1 : 0;
          if (this.high >= 3) this.on = true;
          if (this.average < this.threshold * 0.78) this.on = false;
        }
        this.history.push(this.average);
        if (this.history.length > 200) this.history.shift();
      }
      this.previous = v;
    }
  }
  function continuous(a, b) {
    return a && (a.seq + 1) >>> 0 === b.seq && (b.ms - a.ms) >>> 0 >= 25 && (b.ms - a.ms) >>> 0 <= 75;
  }
  function csv(frames) {
    return [
      'time_s,source,seq,device_ms,rssi,packets,' +
        Array.from({ length: 32 }, (_, i) => 'sc_' + (i + 1)).join(','),
      ...frames.map((f, i) =>
        [(i / 20).toFixed(2), 'wavesense-s3', f.seq, f.ms, f.rssi, f.n, ...f.amps].join(','),
      ),
    ].join('\n');
  }
  return { parse, provision, Motion, continuous, csv };
})();
if (typeof module !== 'undefined') module.exports = S3;
