'use strict';
function challenge(seed = 2701) {
  const simulate = simulator(seed),
    rand = randomStream(seed + 45),
    frames = [],
    truth = [];
  for (let i = 0; i < 1200; i++) {
    const t = i / HZ;
    const walking = (t >= 8 && t < 17) || (t >= 29 && t < 39) || (t >= 47 && t < 51);
    const gain = t >= 17 && t < 29 ? 1 + 0.19 * Math.sin(t * 8) : 1;
    const strength = t >= 29 && t < 39 ? 0.25 : 1;
    const f = simulate(t, walking ? 'walking' : 'empty');
    const quiet = simulate(t, 'empty');
    frames.push(
      f.map((v, j) =>
        Math.max(0, (v * strength + (1 - strength) * quiet[j]) * gain + (t >= 39 ? (rand() - 0.5) * 1.6 : 0)),
      ),
    );
    truth.push(walking);
  }
  return { title: 'Interference test', source: 'Synthetic test', frames, truth };
}
// Estimate uncorrelated noise power from consecutive packet-bin differences.
// A 12-frame window has 11 pairs. Account for population variance bias.
function variation(frames, denoise) {
  const rms = Signals.variance(frames);
  if (!denoise) return rms;
  const differences = frames.map((frame, i) =>
    i === 0 ? 0 : 0.5 * Signals.mean(frame.map((v, j) => (v - frames[i - 1][j]) ** 2)),
  );
  return rms.map((x, i) => {
    if (i < 11) return 0;
    const randomPower = (Signals.mean(differences.slice(i - 10, i + 1)) * 11) / 12;
    return Math.sqrt(Math.max(0, x * x - randomPower));
  });
}
function analyzeClip(clip, { normalized = true, denoise = true, sensitivity = 55, reference = null } = {}) {
  const transform = (frames) => (normalized ? frames.map(Signals.normalize) : frames);
  const values = transform(clip.frames);
  const raw = variation(values, denoise);
  const noise = reference ? variation(transform(reference), denoise) : raw.slice(0, 3 * HZ);
  const baseline = Math.max(0.01, Signals.quantile(noise.slice(11), 0.5));
  // Relative variation above median noise. Scores are not probabilities.
  const scale = Math.max(0.16, baseline * 0.88);
  const threshold = 78 - sensitivity * 0.68;
  let score = 0,
    active = false,
    positive = 0,
    tp = 0,
    fp = 0,
    fn = 0,
    tn = 0;
  const spans = [],
    scores = [],
    flags = [];
  for (let i = 0; i < raw.length; i++) {
    const target = i < 11 ? 0 : 100 * (1 - Math.exp(-Math.max(0, raw[i] - baseline) / scale));
    score += 0.29 * (target - score);
    const state = score > (active ? threshold - 5 : threshold);
    if (state) {
      if (!active) spans.push({ from: i, to: i, peak: score });
      const span = spans.at(-1);
      span.to = i;
      span.peak = Math.max(span.peak, score);
      positive++;
    }
    if (clip.truth) {
      if (clip.truth[i]) {
        if (state) tp++;
        else fn++;
      } else if (state) fp++;
      else tn++;
    }
    active = state;
    scores.push(score);
    flags.push(active);
  }
  const centers = Array.from({ length: CHANNELS }, (_, i) =>
    Signals.quantile(
      values.map((f) => f[i]),
      0.5,
    ),
  );
  const delta = values.map((f) => f.map((x, i) => x - centers[i]));
  const range = Math.max(0.05, Signals.quantile(delta.flat().map(Math.abs), 0.98));
  return {
    scores,
    flags,
    normalized,
    denoise,
    threshold,
    baseline,
    raw,
    spans,
    positive,
    delta,
    range,
    counts: { tp, fp, fn, tn },
  };
}
function clipCSV(clip, analysis) {
  const head = [
    'time_s',
    'source',
    'score',
    'threshold',
    'motion',
    'reference_motion',
    'variation',
    'normalized',
    'noise_filter',
    'baseline',
    ...Signals.names,
  ];
  const source = clip.truth
    ? 'simulation'
    : clip.source === 'HomeHAR'
      ? 'HomeHAR'
      : clip.source.startsWith('Simulat')
        ? 'simulation'
        : 'imported';
  return [
    head.join(','),
    ...clip.frames.map((frame, i) =>
      [
        (i / HZ).toFixed(2),
        source,
        analysis.scores[i].toFixed(3),
        analysis.threshold.toFixed(2),
        +analysis.flags[i],
        clip.truth ? +clip.truth[i] : '',
        analysis.raw[i].toFixed(4),
        +analysis.normalized,
        +analysis.denoise,
        analysis.baseline.toFixed(5),
        ...frame.map((x) => x.toFixed(5)),
      ].join(','),
    ),
  ].join('\r\n');
}
