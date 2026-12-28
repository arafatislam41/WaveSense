'use strict';
// Data contract: one 32-channel magnitude vector per 50 ms bin, no identifiers.
const Signals = (() => {
  const rate = 20,
    bins = 32,
    limit = 12000;
  const names = Array.from({ length: bins }, (_, i) => 'sc_' + (i + 1));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  function quantile(a, p) {
    const sorted = a.slice().sort((x, y) => x - y);
    return sorted[Math.floor(p * (sorted.length - 1))];
  }
  function check(ok, message) {
    if (!ok) throw Error(message);
  }
  function valid(frames) {
    check(
      frames.length >= rate * 2 && frames.length <= limit,
      'Choose a clip between 2 seconds and 10 minutes.',
    );
    check(
      frames.every(
        (f) =>
          Array.isArray(f) && f.length === bins && f.every((v) => Number.isFinite(v) && v >= 0 && v <= 10000),
      ),
      'Invalid channel amplitudes.',
    );
    return frames;
  }
  function packets(lines, headers) {
    const data = headers.indexOf('data'),
      ts = headers.indexOf('local_timestamp');
    check(
      ts >= 0 && data === headers.length - 1,
      'Expected local_timestamp in microseconds and a final data column.',
    );
    const groups = [];
    let start,
      last,
      count = 0;
    const source = headers.indexOf('mac'),
      channel = headers.indexOf('channel');
    let link = null;
    for (const line of lines) {
      const offset = line.indexOf('['),
        end = line.indexOf(']');
      check(offset > 0 && end > offset, 'Missing I/Q array at packet ' + (count + 1));
      const fields = line.slice(0, offset).split(',');
      check(fields.length === headers.length && fields[0] === 'CSI_DATA', 'Unexpected packet layout.');
      const key = [fields[source], fields[channel]].join('/');
      if (link === null) link = key;
      check(link === key, 'Select one link and WiFi channel per file.');
      const time = Number(fields[ts]);
      check(
        fields[ts].trim() !== '' &&
          Number.isSafeInteger(time) &&
          time >= 0 &&
          (last === undefined || time >= last),
        'Packet timestamps must increase.',
      );
      if (start === undefined) start = time;
      last = time;
      const index = Math.floor((time - start) / 50000);
      check(index < limit, 'Trim the capture to 10 minutes or less.');
      const iq = JSON.parse(line.slice(offset, end + 1));
      check(
        Array.isArray(iq) &&
          iq.length === 128 &&
          iq.every((x) => Number.isInteger(x) && x >= -128 && x <= 127),
        'Expected 64 signed I/Q pairs per packet.',
      );
      const bin = (groups[index] ??= { sum: Array(bins).fill(0), n: 0 });
      for (let i = 0; i < bins; i++) {
        // HomeHAR format, fixed FFT ordering with DC at index 32.
        const k = (i < 16 ? 8 + i : 17 + i) * 2;
        bin.sum[i] += Math.hypot(iq[k], iq[k + 1]);
      }
      bin.n++;
      count++;
    }
    const frames = [];
    let filled = 0;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g) frames.push(g.sum.map((v) => v / g.n));
      else {
        check(
          groups[i - 1] && groups[i + 1],
          'More than one consecutive 50 ms gap. Trim to a continuous recording.',
        );
        filled++;
        frames.push(frames.at(-1).map((v, j) => (v + groups[i + 1].sum[j] / groups[i + 1].n) / 2));
      }
    }
    check(filled <= frames.length * 0.05, 'Over 5% missing samples.');
    return { frames: valid(frames), count, filled, source: 'I/Q import' };
  }
  function parse(csv) {
    check(typeof csv === 'string' && csv.length <= 24 * 1024 * 1024, 'File exceeds 24 MB.');
    const lines = csv.trim().split(/\r?\n/);
    const headers = lines
      .shift()
      .toLowerCase()
      .split(',')
      .map((v) => v.trim());
    check(new Set(headers).size === headers.length, 'Duplicate column header.');
    if (headers[0] === 'type' && headers.includes('data')) return packets(lines, headers);
    check(lines.length <= limit, 'Trim the clip to 10 minutes or less.');
    const cols = names.map((k) => headers.indexOf(k)),
      ts = headers.indexOf('time_s');
    check(cols.every((x) => x >= 0) && ts >= 0, 'Choose WaveSense CSV or HomeHAR 128-value CSI_DATA CSV.');
    const source = headers.indexOf('source');
    let first, kind;
    const frames = lines.map((line, i) => {
      const row = line.split(',');
      check(row.length === headers.length, 'Wrong column count on line ' + (i + 2));
      if (i === 0) {
        first = Number(row[ts]);
        kind = row[source];
      }
      check(
        row[ts].trim() !== '' &&
          Number.isFinite(first) &&
          first >= 0 &&
          first < 1e9 &&
          Math.abs(+row[ts] - first - i / rate) < 0.001,
        'Expected 20 Hz samples. Check time_s on line ' + (i + 2),
      );
      check(row[source] === kind, 'Mixed sources. Select one recording.');
      return cols.map((k) => (row[k].trim() === '' ? NaN : Number(row[k])));
    });
    return { frames: valid(frames), source: kind === 'simulation' ? 'Simulation import' : 'CSV import' };
  }
  function normalize(frame) {
    const average = mean(frame);
    return frame.map((v) => (average > 1e-8 ? (v * 25) / average : 0));
  }
  function variance(frames) {
    const acc = new Array(bins).fill(0),
      power = acc.slice(),
      out = [];
    for (let i = 0; i < frames.length; i++) {
      const n = Math.min(12, i + 1);
      let sum = 0;
      for (let j = 0; j < bins; j++) {
        const x = frames[i][j],
          old = i >= 12 ? frames[i - 12][j] : 0;
        acc[j] += x - old;
        power[j] += x * x - old * old;
        sum += Math.max(0, power[j] / n - (acc[j] / n) ** 2);
      }
      out.push(Math.sqrt(sum / bins));
    }
    return out;
  }
  return { parse, valid, variance, normalize, mean, quantile, names, rate };
})();
if (typeof module !== 'undefined') module.exports = Signals;
