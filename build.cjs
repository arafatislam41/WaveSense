const fs = require('node:fs'),
  path = require('node:path');
const read = (p, enc = 'utf8') => fs.readFileSync(path.join(__dirname, p), enc);
let fonts = '';
for (const file of fs.readdirSync(path.join(__dirname, 'assets')).sort()) {
  if (file.endsWith('.woff2')) {
    const name = file.startsWith('manrope') ? 'Manrope' : 'Plex';
    fonts +=
      '@font-face{font-family:' +
      name +
      ';font-weight:' +
      file.split('-').at(-2) +
      ';src:url(data:font/woff2;base64,' +
      read('assets/' + file, 'base64') +
      ') format("woff2")}\n';
  } else if (file.endsWith('.txt')) fonts += '/* ' + read('assets/' + file) + ' */\n';
}
const firmware = JSON.parse(read('firmware/bin/manifest.json'));
for (const part of firmware.parts) {
  const bytes = read('firmware/bin/' + part.file, null);
  if (
    require('node:crypto').createHash('sha256').update(bytes).digest('hex') !== part.sha256 ||
    bytes.length !== part.size
  )
    throw Error('Invalid firmware ' + part.file);
  part.base64 = bytes.toString('base64');
}
const notices = fs
  .readdirSync(path.join(__dirname, 'firmware/vendor'))
  .filter((f) => f.endsWith('.txt'))
  .map((f) => '/* ' + f + '\n' + read('firmware/vendor/' + f).replaceAll('*/', '* /') + ' */\n')
  .join('');
const code = ['engine', 'room', 'analysis', 'experiment', 'studio', 'dashboard', 'sensor', 'live']
  .map((x) => read('src/' + x + '.js'))
  .join('\n')
  .replace('__WAVESENSE_FIRMWARE__', () => JSON.stringify(firmware))
  .replace('/*SAMPLES*/', () => read('data/homehar.json'));
const page = read('src/layout.html')
  .replace('<!--HARDWARE-->', () => read('src/live.html'))
  .replace('<!--REPLAY-->', () => read('src/replay.html'))
  .replace(
    '/*STYLE*/',
    () => fonts + read('src/style.css') + '\n' + read('src/replay.css') + '\n' + read('src/live.css'),
  )
  .replace('/*SCRIPT*/', () => notices + read('firmware/vendor/flash.js') + '\n;\n' + code);
if (
  /\/\*(?:STYLE|SAMPLES|SCRIPT|FIRMWARE)\*\/|__WAVESENSE_FIRMWARE__|<!--(?:REPLAY|HARDWARE)-->/.test(page) ||
  !page.includes('id="studio"') ||
  !page.includes('createStudio({"empty"')
)
  throw Error('Incomplete offline build');
fs.writeFileSync(path.join(__dirname, 'WaveSense.html'), page);
console.log('Built standalone WaveSense.html');
