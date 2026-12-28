// Optional reproducible preprocessing of the public HomeHAR excerpts. See data/NOTICE.md.
const fs = require('node:fs'),
  path = require('node:path'),
  s = require('./src/analysis');
const revision = 'a3de82d9ba251c7113c8c48d308c043d399ecaf6';
(async () => {
  const clips = {};
  for (const name of ['empty', 'work', 'drink']) {
    let csv;
    if (process.argv[2]) csv = fs.readFileSync(path.join(process.argv[2], name + '.csv'), 'utf8');
    else {
      const url =
        'https://huggingface.co/datasets/gadgadgad/HomeHAR/resolve/' + revision + '/data1/' + name + '.csv';
      const response = await fetch(url, { headers: { Range: 'bytes=0-3999999' } });
      if (response.status !== 206) throw Error('Expected a partial download');
      csv = await response.text();
    }
    const rows = csv.split(/\r?\n/);
    const t = +rows[1].split(',')[9];
    const lines = [rows[0]];
    let discarded = 0;
    for (const line of rows.slice(1)) {
      if (+line.split(',')[9] - t >= 40000000) break;
      if (line.includes('watchdog') && !line.includes(']')) {
        discarded++;
        continue;
      }
      lines.push(line);
    }
    const clip = s.parse(lines.join('\n'));
    if (clip.frames.length !== 800) throw Error('Unexpected capture duration');
    clips[name] = {
      count: clip.count,
      filled: clip.filled,
      discarded,
      frames: clip.frames.map((f) => f.map((v) => +v.toFixed(3))),
    };
    console.log(name, clip.count, 'packets', discarded, 'rejected', clip.filled, 'interpolated bins');
  }
  fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'data/homehar.json'), JSON.stringify(clips));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
