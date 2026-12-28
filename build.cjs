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
const code = ['engine', 'room', 'analysis', 'experiment', 'studio', 'dashboard']
  .map((x) => read('src/' + x + '.js'))
  .join('\n')
  .replace('/*SAMPLES*/', () => read('data/homehar.json'));
const page = read('src/layout.html')
  .replace('<!--REPLAY-->', () => read('src/replay.html'))
  .replace('/*STYLE*/', () => fonts + read('src/style.css') + '\n' + read('src/replay.css'))
  .replace('/*SCRIPT*/', () => code);
if (
  /\/\*(?:STYLE|SAMPLES|SCRIPT)\*\/|<!--REPLAY-->/.test(page) ||
  !page.includes('id="studio"') ||
  !page.includes('createStudio({"empty"')
)
  throw Error('Incomplete offline build');
fs.writeFileSync(path.join(__dirname, 'WaveSense.html'), page);
console.log('Built standalone WaveSense.html');
