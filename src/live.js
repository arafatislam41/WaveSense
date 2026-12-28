(() => {
  const image = __WAVESENSE_FIRMWARE__;
  const id = (name) => $('usb' + name);
  const ui = $('hardware'),
    motion = new S3.Motion();
  const hint = (msg) => (id('Hint').textContent = msg);
  const help = {
    NEED_WIFI: 'Enter your 2.4 GHz WiFi details below.',
    CONNECTING: 'Joining WiFi and waiting for a network address…',
    ONLINE: 'Receiving from your router. Keep the room still for calibration.',
    RETRY: 'Retrying WiFi. Check SSID, password, 2.4 GHz and DHCP.',
    NO_CSI: 'WiFi connected. Waiting for CSI. Check whether your router replies to local pings.',
    CSI_ERROR: 'CSI setup failed. Reset the board and retry.',
    NVS_ERROR: 'Board storage unavailable. Use a clean development board.',
    WIFI_ERROR: 'WiFi setup failed. Check the network settings and retry.',
    BAD_WIFI: 'Invalid network name or passphrase.',
    SAVE_ERROR: 'Could not update device storage. Check the board before unplugging.',
  };
  let port,
    reader,
    busy = false,
    wasPaused,
    timer,
    verified = false,
    seen = 0,
    lastRx = 0,
    previous,
    clip = [],
    complete = [],
    count = 0,
    rate = [],
    closing = false;
  const supported = !!(isSecureContext && navigator.serial && crypto.subtle);
  const ready = 'Connect a flashed board or install WaveSense ' + image.version + '.';
  const set = (key, v) => {
    if (id(key).textContent !== v) id(key).textContent = v;
  };
  function fragment() {
    if (clip.length >= 40) complete = clip;
    clip = [];
    previous = null;
  }
  function clear() {
    fragment();
    rate = [];
    motion.reset();
    lastRx = 0;
    for (const name of ['Bars', 'Trace']) {
      const el = id(name);
      el.getContext('2d').clearRect(0, 0, el.width, el.height);
    }
    for (const key of ['Rate', 'Rssi', 'Level', 'Time']) set(key, '—');
  }
  function update() {
    id('Exit').disabled = busy;
    id('Flash').disabled = !supported || busy || !!port;
    id('Connect').disabled = !supported || busy;
    set('Connect', port ? 'Disconnect' : 'Connect USB');
    for (const key of ['Name', 'Key', 'Join', 'Forget']) id(key).disabled = busy || !verified;
    id('Cal').disabled = !previous || motion.start !== null || busy;
    const size = clip.length >= 40 ? clip.length : complete.length;
    id('Save').disabled = !size || busy;
    set(
      'Clip',
      size
        ? 'Export available · ' + (size / 20).toFixed(1) + ' s' + (clip.length < 40 ? ' · previous clip' : '')
        : 'Waiting for 2 s of continuous data',
    );
    set('Count', String(count));
    let label = 'No data';
    if (previous) {
      label =
        motion.start !== null
          ? 'Calibrating… ' + Math.min(99, Math.floor(((previous.ms - motion.start) >>> 0) / 50)) + '%'
          : motion.base === null
            ? 'Ready to calibrate'
            : motion.on
              ? 'Motion detected'
              : 'No motion';
    }
    set('Motion', label);
    id('Motion').classList.toggle('detect', !!previous && motion.on);
  }
  function draw(f) {
    const bars = id('Bars').getContext('2d'),
      trace = id('Trace').getContext('2d');
    bars.clearRect(0, 0, 800, 164);
    bars.fillStyle = '#45ebd4';
    const top = Math.max(1, ...f.amps);
    f.amps.forEach((a, i) => bars.fillRect(4 + i * 25, 164, 17, (-150 * a) / top));
    trace.clearRect(0, 0, 800, 148);
    const scale = 134 / Math.max(5, ...motion.history, motion.threshold || 0);
    if (motion.threshold !== null) {
      trace.fillStyle = '#ffc271';
      trace.fillRect(0, 144 - motion.threshold * scale, 800, 2);
    }
    trace.strokeStyle = '#45ebd4';
    trace.lineWidth = 3;
    trace.beginPath();
    motion.history.forEach((v, i) =>
      trace.lineTo(796 - 4 * (motion.history.length - 1 - i), 144 - v * scale),
    );
    trace.stroke();
    set(
      'Level',
      motion.average.toFixed(1) +
        (motion.threshold === null ? '' : ' / ' + motion.threshold.toFixed(1) + ' threshold'),
    );
    set('Rate', rate.length + ' Hz');
    set('Rssi', f.rssi + ' dBm');
    set('Time', (f.ms / 1000).toFixed(1) + ' s');
  }
  function line(raw) {
    const f = S3.parse(raw);
    if (!f) return;
    const now = performance.now();
    if (f.state) {
      if (f.version !== image.version) {
        verified = false;
        clear();
        set('State', 'Version mismatch');
        hint('Flash the bundled firmware to continue.');
        update();
        return;
      }
      seen = now;
      verified = f.state !== 'NVS_ERROR';
      set('State', f.state.replaceAll('_', ' '));
      hint(help[f.state]);
      if (!['ONLINE', 'NO_CSI', 'SAVE_ERROR', 'BAD_WIFI'].includes(f.state)) clear();
      update();
      return;
    }
    if (!verified || now - seen > 3500) return;
    if (previous && !S3.continuous(previous, f)) {
      if ((f.ms - previous.ms) >>> 0 > 350 || f.seq <= previous.seq) clear();
      else fragment();
    }
    previous = f;
    lastRx = now;
    rate = rate.filter((t) => now - t < 1000);
    rate.push(now);
    count += f.n;
    clip.push(f);
    if (clip.length > 12000) clip.shift();
    motion.add(f);
    draw(f);
    update();
  }
  async function release() {
    const p = port;
    port = null;
    verified = false;
    id('Form').reset();
    clear();
    set('State', 'Disconnected');
    update();
    if (p) await p.close().catch(() => {});
  }
  async function read(r) {
    const decoder = new TextDecoder();
    let buf = '',
      discard = false;
    try {
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        for (const c of decoder.decode(value, { stream: true })) {
          if (c === '\n') {
            if (!discard) line(buf);
            buf = '';
            discard = false;
          } else if (c !== '\r') {
            if (buf.length >= 255) discard = true;
            else buf += c;
          }
        }
      }
    } catch {
    } finally {
      r.releaseLock();
      if (reader === r) {
        reader = null;
        if (!closing) {
          await release();
          hint('USB disconnected. Reconnect the board to resume.');
        }
      }
    }
  }
  async function close() {
    closing = true;
    try {
      if (reader) await reader.cancel().catch(() => {});
      await release();
    } finally {
      closing = false;
    }
  }
  async function connect(p) {
    await p.open({ baudRate: 115200, bufferSize: 16384 });
    port = p;
    try {
      await p.setSignals?.({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
      reader = p.readable.getReader();
      count = 0;
      seen = performance.now();
      verified = false;
      set('State', 'Identifying');
      hint('Waiting for WaveSense firmware…');
      void read(reader);
    } catch (e) {
      await release();
      throw e;
    }
  }
  async function send(cmd) {
    if (!port || !verified) throw Error('Reconnect the board.');
    const w = port.writable.getWriter();
    try {
      await w.write(new TextEncoder().encode(cmd));
      clear();
      hint('Waiting for the board…');
    } finally {
      w.releaseLock();
    }
  }
  async function action(fn) {
    if (busy) return;
    busy = true;
    update();
    try {
      await fn();
    } catch (e) {
      hint(
        e.name === 'NotFoundError'
          ? 'No port selected.'
          : e.message || 'USB operation failed. Check the cable and port.',
      );
    } finally {
      busy = false;
      update();
    }
  }
  async function binaries() {
    const parts = [];
    for (const p of image.parts) {
      const data = Uint8Array.from(atob(p.base64), (c) => c.charCodeAt(0));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
      if (digest !== p.sha256 || data.length !== p.size)
        throw Error('Firmware integrity check failed. Get a clean copy.');
      parts.push({ address: p.address, data });
    }
    return parts;
  }
  async function flash() {
    if (
      !window.confirm(
        'Install WaveSense on your own ESP32-S3 with quad flash? This replaces the bootloader, partition table and existing application. Back up any data first. Keep USB connected until complete.',
      )
    )
      return;
    const p = await navigator.serial.requestPort();
    const parts = await binaries();
    const transport = new WaveFlash.Transport(p, false);
    const loader = new WaveFlash.ESPLoader({
      transport,
      baudrate: 115200,
      romBaudrate: 115200,
      terminal: { clean() {}, write() {}, writeLine() {} },
    });
    const bar = id('Progress');
    bar.hidden = false;
    bar.value = 0;
    hint('Checking chip and flash. Keep USB connected…');
    try {
      await loader.detectChip();
      if (loader.chip.CHIP_NAME !== image.chip || loader.secureDownloadMode)
        throw Error('Requires an unlocked ESP32-S3 development board.');
      const info = await loader.getSecurityInfo();
      if (
        info.chipId !== 9 ||
        info.parsedFlags.SECURE_BOOT_EN ||
        info.parsedFlags.SECURE_DOWNLOAD_ENABLE ||
        info.flashCryptCnt !== 0
      )
        throw Error('Unsupported or protected board. Flash cancelled.');
      await loader.chip.postConnect?.(loader);
      await loader.runStub();
      const size = await loader.detectFlashSize();
      if (!size || loader.flashSizeBytes(size) < 4194304)
        throw Error('At least 4 MB of detected flash required.');
      const bytes = parts.reduce((sum, p) => sum + p.data.length, 0);
      await loader.writeFlash({
        fileArray: parts,
        flashSize: 'keep',
        flashFreq: 'keep',
        flashMode: 'keep',
        eraseAll: false,
        compress: true,
        reportProgress(i, w, total) {
          const done = parts.slice(0, i).reduce((sum, p) => sum + p.data.length, 0);
          bar.value = Math.min(99, Math.floor((100 * (done + (parts[i].data.length * w) / total)) / bytes));
          hint('Writing and verifying ' + image.parts[i].file + ' · ' + bar.value + '% · Keep USB connected');
        },
      });
      bar.value = 100;
      hint('Firmware verified. Restarting board…');
      await loader.after('hard_reset').catch(() => {});
    } finally {
      await transport.disconnect().catch(() => {});
      bar.hidden = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      await connect(p);
    } catch {
      hint('Flashed and verified. Tap RESET, then select Connect USB.');
    }
  }
  $('device').onclick = () => {
    if ($('record').classList.contains('on')) {
      alert('Stop the simulation recording first.');
      return;
    }
    wasPaused = paused;
    pause(true);
    hint(
      supported
        ? ready
        : 'Use desktop Chrome or Edge with Web Serial enabled. Open the extracted HTML directly.',
    );
    update();
    ui.showModal();
    timer = setInterval(() => {
      const now = performance.now();
      if (previous && now - lastRx > 1000) {
        clear();
        set('State', 'No CSI');
        hint(help.NO_CSI);
        update();
      }
      if (port && now - seen > 3500) {
        if (previous) clear();
        verified = false;
        set('State', 'No handshake');
        hint('No WaveSense response. Tap RESET or check the port and firmware.');
        update();
      }
    }, 250);
  };
  ui.oncancel = (e) => {
    e.preventDefault();
    id('Exit').click();
  };
  id('Exit').onclick = () =>
    action(async () => {
      clearInterval(timer);
      await close();
      complete = [];
      count = 0;
      ui.close();
      pause(wasPaused);
    });
  id('Connect').onclick = () =>
    action(async () => {
      if (port) {
        await close();
        hint(ready);
      } else await connect(await navigator.serial.requestPort());
    });
  id('Flash').onclick = () => action(flash);
  id('Form').onsubmit = (e) => {
    e.preventDefault();
    action(async () => {
      const cmd = S3.provision(id('Name').value, id('Key').value);
      id('Key').value = '';
      await send(cmd);
    });
  };
  id('Forget').onclick = () =>
    action(async () => {
      if (window.confirm('Remove saved WiFi credentials from this board?')) {
        id('Form').reset();
        await send('WS1,FORGET\n');
      }
    });
  id('Cal').onclick = () => {
    if (previous) {
      motion.calibrate(previous.ms);
      update();
    }
  };
  id('Sense').oninput = (e) => {
    motion.sense = Number(e.target.value);
    e.target.style.setProperty('--fill', motion.sense + '%');
  };
  id('Save').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([S3.csv(clip.length >= 40 ? clip : complete)], { type: 'text/csv' }),
    );
    a.download = 'WaveSense-S3-' + Date.now() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  window.addEventListener('beforeunload', (e) => {
    if (busy) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
})();
