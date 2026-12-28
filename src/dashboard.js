const $ = (id) => document.getElementById(id),
  all = (q) => [...document.querySelectorAll(q)];
let studio;
const paths = {
  layers: 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  repeat: 'M17 2l4 4-4 4M21 6H7q-4 0-4 4M7 22l-4-4 4-4M3 18h14q4 0 4-4',
  sliders: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z',
  monitor: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01',
  wifi: 'M2 8Q12 0 22 8M5 12q7-6 14 0M8 16q4-4 8 0M12 19h.01',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4v16l13-8z',
  cube: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  rotate: 'M6 9 3 12l3 3M3 12c0-6 18-6 18 0 0 4-8 5-12 4M12 3v2m0 14v2',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  shrink: 'M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5',
  pulse: 'M1 12h6l3-9 4 18 3-9h6',
  empty: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 12h8',
  stand: 'M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 14V9q5-3 10 0v5M10 11v10m4-10v10',
  walk: 'M16 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M5 12l2-3 5-1 4 4h3M12 8l-2 6 5 3 1 5M10 14l-2 5-4 2',
  target:
    'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4m0 12v4M2 12h4m12 0h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  chart: 'M3 4v16h18M6 15l5-6 4 3 6-7',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  x: 'M6 6l12 12M6 18 18 6',
};
const icon = (key) =>
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path ' +
  (key === 'pause' ? 'stroke-width="3.6" ' : '') +
  'd="' +
  paths[key] +
  '"/></svg>';
all('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));
function sizeCanvas(canvas, ctx) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  ctx.setTransform(d, 0, 0, d, 0, 0);
  return [w, h];
}
const clock = (s) =>
  [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');
const carriers = [3, 15, 27],
  colors = ['#3ee9d2', '#8b94ff', '#f5b862'];
let lab,
  paused = false,
  mode = 'signal',
  hover = null,
  logTop,
  lastStep,
  viewLog = false;
const room = makeRoom($('room'));
const graph = $('graph'),
  ctx = graph.getContext('2d');
const palette = Array.from({ length: 101 }, (_, i) => {
  const stops = [
    [19, 30, 59],
    [63, 61, 148],
    [24, 156, 197],
    [64, 239, 205],
    [252, 222, 120],
  ];
  const j = Math.min(3, Math.floor(i / 25)),
    t = i / 25 - j;
  return 'rgb(' + stops[j].map((v, k) => Math.round(v * (1 - t) + stops[j + 1][k] * t)).join(',') + ')';
});
const heatCanvas = document.createElement('canvas'),
  heatCtx = heatCanvas.getContext('2d');
const rgb = palette.map((c) => c.match(/\d+/g).map(Number));
function plot() {
  const [w, h] = sizeCanvas(graph, ctx);
  if (!w) return;
  const length = Number($('span').value),
    count = length * HZ;
  const l = 32,
    r = w - 14,
    top = 10,
    b = h - 24,
    rows = lab.rows.slice(-count);
  const x = (i) => r - ((rows.length - 1 - i) * (r - l)) / (count - 1);
  const max = mode === 'signal' ? 45 : mode === 'score' ? 100 : 32;
  const y = (n) => b - (n / max) * (b - top);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '500 11px Plex,monospace';
  ctx.lineWidth = 1;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#90a2b7';
  ctx.strokeStyle = '#253240';
  ctx.beginPath();
  const step = mode === 'signal' ? 3 : 4;
  ctx.textAlign = 'right';
  for (let i = 0; i <= step; i++) {
    let val = (max * i) / step,
      yy = y(val);
    ctx.fillText(mode === 'heat' && val === 0 ? 1 : val, l - 10, yy);
    ctx.moveTo(l, yy);
    ctx.lineTo(r, yy);
  }
  const ticks = w < 580 ? 3 : 6;
  for (let i = 0; i <= ticks; i++) {
    const xx = l + (r - l) * (i / ticks);
    ctx.moveTo(xx, top);
    ctx.lineTo(xx, b);
    ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center';
    ctx.fillText(i === ticks ? 'Now' : '−' + (length * (ticks - i)) / ticks + 's', xx, b + 16);
  }
  ctx.setLineDash([3, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (mode === 'heat') {
    if (heatCanvas.width !== count) {
      heatCanvas.width = count;
      heatCanvas.height = CHANNELS;
    }
    const image = heatCtx.createImageData(count, CHANNELS);
    for (let i = 0; i < rows.length; i++) {
      for (let j = 0; j < CHANNELS; j++) {
        const offset = 4 * ((CHANNELS - j) * count - rows.length + i);
        const color = rgb[clamp(Math.round(((rows[i].frame[j] - 10) / 30) * 100), 0, 100)];
        image.data[offset] = color[0];
        image.data[offset + 1] = color[1];
        image.data[offset + 2] = color[2];
        image.data[offset + 3] = 255;
      }
    }
    heatCtx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(heatCanvas, l, top, r - l, b - top);
  } else {
    function trace(get, color, dash) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.65;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash || []);
      rows.forEach((row, i) => {
        const xx = x(i),
          yy = y(get(row));
        i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(r, y(get(rows.at(-1))), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mode === 'signal') carriers.forEach((n, i) => trace((d) => d.frame[n], colors[i]));
    else {
      trace((d) => d.score, colors[0]);
      trace((d) => d.threshold, colors[2], [5, 4]);
    }
  }
  const tip = $('tip');
  tip.hidden = true;
  if (hover && hover.x >= x(0) && hover.x <= r && hover.y >= top && hover.y <= b) {
    const index = clamp(
      Math.round(rows.length - 1 - ((r - hover.x) * (count - 1)) / (r - l)),
      0,
      rows.length - 1,
    );
    const d = rows[index],
      xx = x(index),
      j = clamp(Math.floor(((b - hover.y) / (b - top)) * 32), 0, 31);
    ctx.beginPath();
    ctx.strokeStyle = '#ffffff99';
    ctx.moveTo(xx, top);
    ctx.lineTo(xx, b);
    ctx.lineWidth = 1;
    ctx.stroke();
    const values =
      mode === 'score'
        ? ['Score ' + d.score.toFixed(1), 'Threshold ' + d.threshold.toFixed(1)]
        : (mode === 'heat' ? [j] : carriers).map((n) => 'SC ' + (n + 1) + '  ' + d.frame[n].toFixed(2));
    tip.textContent = [d.t.toFixed(2) + ' s', ...values].join('\n');
    tip.hidden = false;
    tip.style.left = clamp(xx + (xx > w / 2 ? -tip.offsetWidth - 10 : 10), 0, w - tip.offsetWidth) + 'px';
  }
}
function setChart(name) {
  mode = name;
  hover = null;
  all('[data-mode]').forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.mode === mode));
  const labels =
    mode === 'signal'
      ? carriers.map((n) => 'SC ' + (n + 1))
      : mode === 'score'
        ? ['Score', 'Threshold']
        : ['Low amplitude', 'High amplitude'];
  const paint =
    mode === 'signal' ? colors : mode === 'score' ? [colors[0], colors[2]] : [palette[15], palette[100]];
  $('legend').innerHTML = labels
    .map((s, i) => '<span><i style="background:' + paint[i] + '"></i>' + s + '</span>')
    .join('');
  graph.setAttribute(
    'aria-label',
    'Simulated ' +
      { signal: 'amplitudes', heat: 'heatmap of all 32 subcarriers', score: 'motion score and threshold' }[
        name
      ] +
      ' over time',
  );
  plot();
}
graph.onpointermove = (e) => {
  hover = { x: e.offsetX, y: e.offsetY };
  plot();
};
graph.onpointerleave = () => {
  hover = null;
  plot();
};
$('span').onchange = plot;
all('[data-mode]').forEach((btn) => (btn.onclick = () => setChart(btn.dataset.mode)));

function render() {
  $('clock').textContent = clock(lab.tick / HZ);
  if (viewLog) {
    if (logTop !== lab.log[0]) {
      $('entries').innerHTML = lab.log
        .map(
          (e) =>
            '<tr><td>' +
            clock(e.time) +
            '</td><td>' +
            e.label +
            '</td><td>' +
            e.scene +
            '</td><td>' +
            Math.round(e.score) +
            '</td></tr>',
        )
        .join('');
      logTop = lab.log[0];
    }
    return;
  }
  const s = lab.sensor,
    busy = !!lab.remaining;
  const label = busy ? 'Calibrating' : s.active ? 'Motion detected' : 'No motion';
  if ($('status').textContent !== label) $('status').textContent = label;
  $('status').classList.toggle('still', !s.active);
  $('score').textContent = Math.round(s.score);
  $('level').style.width = s.score + '%';
  $('marker').style.left = s.threshold + '%';
  $('threshold').textContent = 'Threshold ' + s.threshold.toFixed(1);
  $('value').textContent = s.sensitivity + '%';
  $('sensitivity').style.setProperty('--fill', s.sensitivity + '%');
  $('calibrate').disabled = paused || busy;
  $('setup').disabled = busy;
  $('calLabel').textContent = busy
    ? 'Calibrating · ' + (lab.remaining / HZ).toFixed(1) + ' s'
    : 'Calibrate empty room';
  for (const btn of all('[data-scene]')) {
    btn.setAttribute('aria-pressed', btn.dataset.scene === (busy ? 'empty' : lab.scene));
    btn.disabled = busy || paused;
  }
  $('sensitivity').disabled = busy || paused;
  plot();
}
function pause(value) {
  paused = value;
  studio?.recordUI();
  lastStep = performance.now();
  $('pause').innerHTML = value ? icon('play') + 'Resume' : icon('pause') + 'Pause';
  $('liveLabel').textContent = value ? 'PAUSED' : 'RUNNING';
  $('live').classList.toggle('paused', value);
  render();
}
function setView(log) {
  viewLog = log;
  $('display').hidden = log;
  $('log').hidden = !log;
  $('monitor').setAttribute('aria-pressed', !log);
  $('events').setAttribute('aria-pressed', log);
  $('title').textContent = log ? 'Event log' : 'Motion monitor';
  render();
}
function start() {
  lab = new Lab();
  for (let i = 0; i < 15 * HZ; i++) lab.step();
  $('sensitivity').value = lab.sensor.sensitivity;
  $('span').value = '15';
  room.reset();
  setView(false);
  pause(false);
  setChart('signal');
}
$('events').onclick = () => setView(true);
$('monitor').onclick = () => setView(false);
$('pause').onclick = () => {
  lab.note(paused ? 'Resumed' : 'Paused');
  pause(!paused);
};
$('reset').onclick = () => {
  $('confirm').returnValue = '';
  $('confirm').showModal();
};
$('confirm').onclose = () => {
  if ($('confirm').returnValue === 'reset') start();
};
$('setup').onclick = () => {
  $('route').value = lab.route ? 'loop' : 'center';
  $('pace').value = lab.pace;
  $('noise').value = lab.noiseGain;
  $('setupDialog').returnValue = '';
  $('setupDialog').showModal();
};
$('setupDialog').onclose = () => {
  if ($('setupDialog').returnValue !== 'apply') return;
  lab.route = $('route').value === 'loop';
  lab.pace = +$('pace').value;
  lab.noiseGain = +$('noise').value;
  lab.note((lab.route ? 'Room loop' : 'Center') + ' / pace ' + lab.pace + 'x / noise ' + lab.noiseGain + 'x');
};
$('help').onclick = () => $('guide').showModal();
$('sensitivity').oninput = (e) => {
  lab.sensor.sensitivity = Number(e.target.value);
  render();
};
$('sensitivity').onchange = () => lab.note('Sensitivity ' + lab.sensor.sensitivity + '%');
all('[data-scene]').forEach(
  (btn) =>
    (btn.onclick = () => {
      lab.select(btn.dataset.scene);
      render();
    }),
);
$('calibrate').onclick = () => {
  lab.calibrate();
  render();
};
$('export').onclick = () => {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([lab.csv()], { type: 'text/csv;charset=utf-8' }));
  a.href = url;
  a.download = 'WaveSense-simulation-' + Date.now() + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  lab.note('CSV exported');
  render();
};
$('in').onclick = () => room.scale(1.15);
$('out').onclick = () => room.scale(1 / 1.15);
$('home').onclick = room.reset;
$('expand').onclick = () => {
  const open = $('field').classList.toggle('expanded');
  const label = open ? 'Exit expanded view' : 'Expand view';
  $('expand').innerHTML = icon(open ? 'shrink' : 'expand');
  $('expand').title = label;
  $('expand').setAttribute('aria-label', label);
  document.body.style.overflow = open ? 'hidden' : '';
  for (const el of [
    document.querySelector('header'),
    document.querySelector('.heading'),
    $('detector'),
    document.querySelector('.history'),
  ])
    el.inert = open;
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('field').classList.contains('expanded')) $('expand').click();
});
let lastDraw = -100;
function loop(now) {
  studio.tick(now);
  if (!paused) {
    if (now - lastStep > 1000) lastStep = now - 50;
    let update = false;
    while (now - lastStep >= 1000 / HZ) {
      const frame = lab.step();
      studio.onSample(frame);
      lastStep += 1000 / HZ;
      update = true;
    }
    if (update) render();
  }
  if (!studio.active && !viewLog && now - lastDraw >= 1000 / 32) {
    const fraction = paused ? 0 : clamp(((now - lastStep) * HZ) / 1000, 0, 1);
    const walking = lab.scene === 'walking' && !lab.remaining;
    room.draw(
      (lab.tick + fraction) / HZ,
      lab.remaining ? 'empty' : lab.scene,
      lab.walkTime + (walking ? (fraction * lab.pace) / HZ : 0),
      lab.route,
    );
    lastDraw = now;
  }
  requestAnimationFrame(loop);
}
window.addEventListener('resize', render);
document.addEventListener('visibilitychange', () => (lastStep = performance.now()));
document.fonts.ready.then(() => {
  render();
  lastDraw = -100;
});
start();
studio = createStudio(/*SAMPLES*/);
requestAnimationFrame(loop);
