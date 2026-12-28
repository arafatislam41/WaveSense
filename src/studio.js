function createStudio(samples) {
  const titles = { empty: 'Empty room', work: 'Desk work', drink: 'Drinking' };
  const known = Object.entries(samples).map(([key, data]) => ({
    ...data,
    id: key,
    title: titles[key],
    source: 'HomeHAR',
  }));
  const quietGenerator = simulator(77);
  const simRef = Array.from({ length: 60 }, (_, i) => quietGenerator(i / 20, 'empty'));
  const defaultRef = (c) =>
    c.source === 'HomeHAR' ? 'room' : c.source.startsWith('Simulat') ? 'sim' : 'first';
  const test = { ...challenge(), id: 'test' };
  const own = [];
  let clip = known[2],
    report,
    index = 0,
    playing = false,
    loop = false,
    origin,
    active = false;
  let capture = null,
    serial = 0,
    wasPaused,
    removeClip,
    waitSave = false;
  const time = (i) => (i / HZ).toFixed(2) + ' s',
    duration = (f) => clock(f.length / HZ).slice(3);
  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + '%' : '—');
  const node = (tag, klass, text) => {
    const e = document.createElement(tag);
    e.className = klass;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const db = new Promise((resolve) => {
    try {
      const req = indexedDB.open('WaveSense-Recordings', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('clips', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  async function storage(action, arg) {
    const conn = await db;
    if (!conn) throw Error('Browser storage unavailable');
    return new Promise((resolve, reject) => {
      const tx = conn.transaction('clips', action === 'getAll' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('clips');
      const req = action === 'getAll' ? store.getAll() : store[action](arg);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(Error('Storage error'));
    });
  }
  function message(text = '') {
    $('notice').hidden = !text;
    $('notice').textContent = text;
  }
  function choices() {
    for (const [id, items] of [
      ['samples', known],
      ['synthetic', [test]],
      ['personal', own],
    ]) {
      const box = $(id);
      box.replaceChildren();
      for (const c of items) {
        const row = node('div', 'trackOption'),
          button = node('button', 'pick');
        button.setAttribute('aria-pressed', c === clip);
        button.title = c.title;
        button.dataset.clip = c.id;
        const spark = node('canvas', 'spark');
        spark.width = 90;
        spark.height = 60;
        const ctx = spark.getContext('2d');
        ctx.fillStyle = c === clip ? '#4ae9d3' : '#7890ac';
        const signal = (c.spark ??= Signals.variance(c.frames));
        const peak = Math.max(0.01, ...signal);
        for (let j = 0; j < 14; j++) {
          const amp = Math.max(
            ...signal.slice(Math.floor((j * signal.length) / 14), Math.ceil(((j + 1) * signal.length) / 14)),
          );
          let h = 5 + (51 * amp) / peak;
          ctx.fillRect(6 * j + 3, 30 - h / 2, 4, h);
        }
        const text = node('span', '', c.title);
        text.append(node('small', '', duration(c.frames) + (c.temporary ? ' · temporary' : '')));
        button.append(spark, text);
        button.onclick = () => loadClip(c);
        row.append(button);
        if (id === 'personal') {
          const del = node('button', 'square');
          del.setAttribute('aria-label', 'Delete ' + c.title);
          del.innerHTML = icon('x');
          del.onclick = () => {
            removeClip = c;
            $('removeText').textContent = c.title + ' will be removed from this browser.';
            $('remove').returnValue = '';
            $('remove').showModal();
          };
          row.append(del);
        }
        box.append(row);
      }
    }
    $('storeCount').textContent = own.length + '/10';
  }
  $('remove').onclose = async () => {
    if ($('remove').returnValue !== 'delete') return;
    const c = removeClip;
    try {
      if (!c.temporary) await storage('delete', c.id);
    } catch {
      message('Could not delete this clip.');
      return;
    }
    own.splice(own.indexOf(c), 1);
    if (c === clip) loadClip(known[2]);
    else choices();
  };
  const ready = storage('getAll')
    .then((list) => {
      for (const c of list.reverse().slice(0, 10)) {
        try {
          Signals.valid(c.frames);
          own.push(c);
        } catch {}
      }
      choices();
    })
    .catch(() => {
      choices();
      message('Local storage is unavailable. Export clips before closing this tab.');
    });
  async function save(data) {
    await ready;
    if (own.length >= 10) throw Error('Clip library full. Delete a clip before adding another.');
    const c = { ...data, id: 'c' + Date.now() + '-' + serial++ };
    own.unshift(c);
    try {
      await storage('put', c);
    } catch {
      c.temporary = true;
    }
    loadClip(c);
    if (c.temporary) message('Temporary clip. Export CSV before closing this tab.');
  }
  function settings(c) {
    const ref = $('reference').value;
    return {
      denoise: $('filter').checked,
      normalized: $('processing').value === 'norm',
      sensitivity: +$('tune').value,
      reference: ref === 'room' ? known[0].frames : ref === 'sim' ? simRef : null,
    };
  }
  function loadClip(c) {
    message();
    stop();
    clip = c;
    index = 0;
    $('seek').max = c.frames.length - 1;
    $('clipTitle').textContent = c.title;
    $('source').textContent = c.source;
    const info = c.count
      ? c.count.toLocaleString('en-US') +
        ' packets · ' +
        c.filled +
        ' interpolated bins' +
        (c.discarded ? ' · ' + c.discarded + ' discarded packet' : '')
      : c.frames.length + ' samples';
    $('detail').textContent =
      info +
      ' · ' +
      (c === test
        ? 'Walking at 8–17, 29–39 and 47–51 s. Gain changes at 17–29 s, extra noise from 39 s.'
        : c.source === 'HomeHAR'
          ? 'Recorded with ESP32-C6 · Session 1 · First 40 seconds'
          : 'Offline clip · Recomputed from amplitudes');
    $('end').textContent = duration(c.frames);
    $('mid').textContent = clock(c.frames.length / 40).slice(3);
    $('reference').value = defaultRef(c);
    choices();
    recompute();
  }
  function metric(label, val) {
    const el = node('div', 'stat');
    el.append(node('span', '', label), node('b', '', val));
    $('stats').append(el);
  }
  function compare() {
    const box = $('compare');
    box.replaceChildren();
    const bar = (name, n, total, color) => {
      const row = node('div', 'rowMetric'),
        track = node('div', ''),
        fill = node('i', '');
      fill.style.width = total ? (100 * n) / total + '%' : '0%';
      fill.style.background = color;
      track.append(fill);
      row.append(node('span', '', name), track, node('b', '', pct(n, total)));
      box.append(row);
    };
    if (clip.truth) {
      const { tp, fp, fn, tn } = report.counts;
      $('comparisonHint').textContent =
        'Synthetic benchmark only · ' +
        tp +
        ' true positives, ' +
        fp +
        ' false positives, ' +
        fn +
        ' misses and ' +
        tn +
        ' true negatives. Counts include transitions.';
      bar('Precision', tp, tp + fp, '#40e4ce');
      bar('Recall', tp, tp + fn, '#9486f9');
      bar('F1 score', 2 * tp, 2 * tp + fp + fn, '#edba65');
      const other = analyzeClip(clip, { ...settings(clip), denoise: !report.denoise }).counts;
      bar(
        report.denoise ? 'F1 unfiltered' : 'F1 filtered',
        2 * other.tp,
        2 * other.tp + other.fp + other.fn,
        '#92a9bd',
      );
    } else {
      $('comparisonHint').textContent =
        'Share of time flagged by each setting. Activity labels describe entire recordings. These percentages do not measure accuracy.';
      for (const [name, norm] of [
        ['Normalized', true],
        ['Raw signal', false],
      ]) {
        const a = settings(clip);
        const result = norm === a.normalized ? report : analyzeClip(clip, { ...a, normalized: norm });
        bar(name, result.positive, clip.frames.length, norm ? '#40e4ce' : '#9b8afa');
      }
    }
  }
  function recompute() {
    const opts = settings(clip);
    report = analyzeClip(clip, opts);
    $('tuneVal').textContent = opts.sensitivity + '%';
    $('tune').style.setProperty('--fill', opts.sensitivity + '%');
    $('explain').textContent =
      'Threshold ' +
      report.threshold.toFixed(1) +
      ' · Median reference variation ' +
      report.baseline.toFixed(3) +
      '. ' +
      ($('reference').value === 'sim'
        ? 'Reference uses a separate simulated empty room.'
        : opts.reference
          ? 'Reference uses the bundled empty-room sample. Different devices may need their own baseline.'
          : 'Use a quiet start. Motion during the first three seconds can mask later activity.') +
      ' Replay scores use relative variation and may differ from Monitor.';
    $('stats').replaceChildren();
    metric('Time flagged', pct(report.positive, clip.frames.length));
    metric('Active duration', (report.positive / HZ).toFixed(1) + ' s');
    metric('Intervals', report.spans.length);
    metric('Peak score', Math.max(...report.scores).toFixed(1));
    $('spanCount').textContent = report.spans.length + ' intervals';
    $('spans').replaceChildren();
    for (const s of report.spans) {
      const btn = node('button', 'eventLink');
      btn.innerHTML = icon('play');
      btn.append(
        node('b', '', time(s.from) + ' – ' + time(s.to + 1)),
        node('span', '', time(s.to - s.from + 1)),
        node('span', '', 'Peak ' + s.peak.toFixed(0)),
      );
      btn.onclick = () => {
        seek(s.from);
        $('playback').scrollIntoView({ block: 'center' });
        play();
      };
      $('spans').append(btn);
    }
    if (!report.spans.length) $('spans').append(node('p', 'hint', 'No intervals at this sensitivity.'));
    $('colorRange').textContent = '±' + report.range.toFixed(2);
    compare();
    draw();
    seek(index);
  }
  function draw() {
    if (!active || !report) return;
    const canvas = $('timeline'),
      ctx = canvas.getContext('2d'),
      [w, h] = sizeCanvas(canvas, ctx);
    if (!w) return;
    const n = clip.frames.length,
      top = 9,
      bottom = Math.round(h * 0.48),
      start = bottom + 15;
    const y = (v) => bottom - ((bottom - top) * v) / 100;
    ctx.fillStyle = '#0a121b';
    ctx.fillRect(0, 0, w, h);
    const x = (i) => (i * w) / (n - 1);
    ctx.fillStyle = '#112e31';
    for (const event of report.spans)
      ctx.fillRect(x(event.from), 0, Math.max(1, x(event.to + 1) - x(event.from)), bottom);
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const xx = (w * i) / 8;
      ctx.moveTo(xx, 0);
      ctx.lineTo(xx, bottom);
    }
    for (let i = 0; i < 3; i++) {
      ctx.moveTo(0, y(i * 50));
      ctx.lineTo(w, y(i * 50));
    }
    ctx.strokeStyle = '#233342';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, y(report.threshold));
    ctx.lineTo(w, y(report.threshold));
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#efc075';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    report.scores.forEach((s, i) => (i ? ctx.lineTo(x(i), y(s)) : ctx.moveTo(0, y(s))));
    ctx.strokeStyle = '#48efda';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#8769f0';
    if (clip.truth)
      clip.truth.forEach((t, i) => {
        if (t) ctx.fillRect(x(i), bottom + 3, w / n + 1, 6);
      });
    const raster = document.createElement('canvas');
    raster.width = n;
    raster.height = 32;
    const rc = raster.getContext('2d'),
      image = rc.createImageData(n, 32);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 32; j++) {
        const k = ((31 - j) * n + i) * 4,
          v = clamp(report.delta[i][j] / report.range, -1, 1),
          a = Math.abs(v);
        image.data[k] = 21 + a * (v > 0 ? 52 : 130);
        image.data[k + 1] = 35 + a * (v > 0 ? 199 : 93);
        image.data[k + 2] = 57 + a * (v > 0 ? 154 : 197);
        image.data[k + 3] = 255;
      }
    rc.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(raster, 0, start, w, h - start);
  }
  function seek(i) {
    index = clamp(Math.round(i), 0, clip.frames.length - 1);
    const percent = (100 * index) / (clip.frames.length - 1) + '%';
    $('needle').style.left = percent;
    $('seek').value = index;
    $('seek').style.setProperty('--fill', percent);
    $('position').textContent = time(index);
    $('scoreRead').textContent =
      (report.flags[index] ? 'Active' : 'Quiet') + ' · ' + report.scores[index].toFixed(1) + ' / 100';
    origin = performance.now() - (index * 50) / +$('speed').value;
  }
  function stop() {
    playing = false;
    $('play').innerHTML = icon('play');
    $('play').setAttribute('aria-label', 'Play recording');
  }
  function play() {
    if (index >= clip.frames.length - 1) seek(0);
    playing = true;
    $('play').innerHTML = icon('pause');
    $('play').setAttribute('aria-label', 'Pause recording');
    seek(index);
  }
  function tick(now) {
    if (!active || !playing) return;
    const i = Math.max(0, Math.floor(((now - origin) * +$('speed').value) / 50));
    if (i === index) return;
    const saved = origin;
    if (i >= clip.frames.length) {
      if (loop) seek(0);
      else {
        seek(clip.frames.length - 1);
        stop();
      }
    } else {
      seek(i);
      origin = saved;
    }
  }

  function show(enabled) {
    if (enabled === active) return;
    active = enabled;
    if (enabled) {
      wasPaused = paused;
      pause(true);
    } else {
      stop();
      pause(wasPaused);
    }
    document.body.classList.toggle('studioOpen', active);
    $('studio').hidden = !active;
    $('mainHead').hidden = active;
    $('display').hidden = active || viewLog;
    $('log').hidden = active || !viewLog;
    $('replay').setAttribute('aria-pressed', active);
    $('monitor').setAttribute('aria-pressed', !active && !viewLog);
    $('events').setAttribute('aria-pressed', !active && viewLog);
    $('modeName').textContent = active ? 'Offline replay' : 'Simulation mode';
    if (active) {
      draw();
      seek(index);
    }
  }
  function recordUI() {
    $('record').classList.toggle('on', !!capture);
    $('record').textContent = capture ? 'Stop ' + duration(capture.frames) : 'Record';
    $('reset').disabled = !!capture || waitSave;
    $('replay').disabled = waitSave;
    $('record').disabled = waitSave || (!capture && paused);
  }
  async function finish() {
    if (!capture || waitSave) return;
    const data = capture;
    if (data.frames.length < 40) {
      $('recNotice').textContent = 'Record at least 2 seconds. Resume the simulation if paused.';
      $('recNotice').hidden = false;
      return;
    }
    capture = null;
    waitSave = true;
    recordUI();
    $('recNotice').hidden = true;
    lab.note('Recording stopped');
    try {
      await save(data);
      show(true);
    } catch (e) {
      $('recNotice').textContent = e.message;
      $('recNotice').hidden = false;
    } finally {
      waitSave = false;
      recordUI();
    }
  }
  function onSample(row) {
    if (!capture) return;
    capture.frames.push(row.frame);
    if (capture.frames.length % 20 === 0) recordUI();
    if (capture.frames.length === LIMIT) finish();
  }
  $('record').onclick = async () => {
    if (capture) {
      finish();
      return;
    }
    await ready;
    if (own.length >= 10) {
      show(true);
      message('Delete a saved clip before starting another recording.');
      return;
    }
    if (paused || active || waitSave) return;
    $('recNotice').hidden = true;
    capture = {
      title: 'Session ' + new Date().toLocaleTimeString('en-GB', { hour12: false }),
      source: 'Simulation',
      frames: [],
    };
    lab.note('Recording started');
    recordUI();
  };
  $('replay').onclick = () => {
    if (capture) {
      if (viewLog) setView(false);
      finish();
    } else show(true);
  };
  $('monitor').onclick = () => {
    show(false);
    setView(false);
  };
  $('events').onclick = () => {
    show(false);
    setView(true);
  };
  $('format').onclick = () => $('formats').showModal();
  $('upload').onclick = () => $('picker').click();
  $('picker').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 24 * 1024 * 1024) throw Error('Choose a file up to 24 MB.');
      const data = Signals.parse(await file.text());
      data.title = file.name.replace(/\.csv$/i, '').slice(0, 80) || 'Imported CSV';
      await save(data);
    } catch (err) {
      message(err instanceof SyntaxError ? 'Malformed packet array. Check the CSV format.' : err.message);
    }
  };
  $('play').onclick = () => (playing ? stop() : play());
  $('seek').oninput = (e) => seek(+e.target.value);
  $('speed').onchange = () => seek(index);
  $('repeat').onclick = () => {
    loop = !loop;
    $('repeat').setAttribute('aria-pressed', loop);
  };
  const reposition = (e) => {
    const rect = $('track').getBoundingClientRect();
    seek(((e.clientX - rect.left) / rect.width) * (clip.frames.length - 1));
  };
  $('track').onpointerdown = (e) => {
    $('track').setPointerCapture(e.pointerId);
    reposition(e);
  };
  $('track').onpointermove = (e) => {
    if ($('track').hasPointerCapture(e.pointerId)) reposition(e);
  };
  for (const id of ['processing', 'reference', 'tune', 'filter']) $(id).onchange = recompute;
  $('tune').oninput = () => {
    $('tuneVal').textContent = $('tune').value + '%';
    $('tune').style.setProperty('--fill', $('tune').value + '%');
  };
  $('defaults').onclick = () => {
    $('tune').value = 55;
    $('filter').checked = true;
    $('processing').value = 'norm';
    $('reference').value = defaultRef(clip);
    recompute();
  };
  $('clipExport').onclick = () => {
    const link = node('a', ''),
      url = URL.createObjectURL(new Blob([clipCSV(clip, report)], { type: 'text/csv;charset=utf-8' }));
    link.href = url;
    link.download =
      'WaveSense-' +
      (clip.source === 'HomeHAR' ? 'HomeHAR-' + clip.id : 'analysis') +
      '-' +
      Date.now() +
      '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  $('report').onclick = () => {
    stop();
    window.print();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) stop();
  });
  window.addEventListener('resize', draw);
  new ResizeObserver(draw).observe($('track'));
  loadClip(clip);
  recordUI();
  return {
    tick,
    onSample,
    recordUI,
    get active() {
      return active;
    },
  };
}
