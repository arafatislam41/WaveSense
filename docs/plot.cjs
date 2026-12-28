// Generate the README chart from the same 20 Hz arrays used by Replay lab.
const fs = require('node:fs');
const samples = require('../data/homehar.json');
const { variance, normalize } = require('../src/analysis');
const parts = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 342" width="1080" height="342" role="img">
<title>WaveSense · WiFi channel variation in three HomeHAR recordings</title>
<desc>Each trace shows 40 seconds of normalized CSI variation on the same scale. The labels describe the source clips.</desc>
<rect width="1080" height="342" fill="#0c131d" rx="20"/>
<g font-family="Segoe UI,Arial,sans-serif" fill="#eef5fc">
<path stroke="#45ebd4" stroke-width="4" stroke-linecap="round" d="M34 47v7m7-14v20m7-28v36m8-27v18m8-22v24m7-15v10"/>
<text x="87" y="60" font-size="32" font-weight="700">WaveSense</text>
<text x="1044" y="53" text-anchor="end" font-size="17" fill="#adc2d6">WiFi CSI Lab   /   Md. Arafat Islam</text>
<path stroke="#263646" d="M32 87H1048"/>
<text x="34" y="118" font-size="16" fill="#adc2d6">Channel variation  ·  12-frame window  ·  Same scale across recordings</text>
<text x="1044" y="118" font-size="16" text-anchor="end" fill="#adc2d6">HomeHAR  /  20 Hz</text>`,
];
for (let i = 0; i <= 4; i++) {
  const x = 200 + i * 205;
  parts.push(
    `<path d="M${x} 137V294" stroke="#294053" stroke-dasharray="4 5"/><text x="${x}" y="322" text-anchor="middle" font-size="14" fill="#adc2d6">${i * 10} s</text>`,
  );
}
for (const [i, key] of ['empty', 'work', 'drink'].entries()) {
  const data = variance(samples[key].frames.map(normalize));
  const y = 182 + i * 55;
  const color = ['#48e5d1', '#a293ff', '#f6c272'][i];
  const points = data
    .map((v, j) => (200 + (820 * j) / (data.length - 1)).toFixed(1) + ',' + (y - 74 * v).toFixed(1))
    .join(' ');
  parts.push(
    `<text x="34" y="${y - 11}" font-size="18" font-weight="600" fill="${color}">${['Empty room', 'Desk work', 'Drinking'][i]}</text><path d="M200 ${y}h820" stroke="#263646"/><polygon points="200,${y} ${points} 1020,${y}" fill="${color}" opacity=".1"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`,
  );
}
parts.push('</g></svg>');
fs.writeFileSync(require('node:path').join(__dirname, 'signals.svg'), parts.join('\n') + '\n');
