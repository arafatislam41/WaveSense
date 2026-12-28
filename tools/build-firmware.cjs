const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const project = path.resolve(__dirname, '../firmware'),
  d = path.resolve(process.argv[2] || path.join(require('node:os').tmpdir(), 'ws-s3'));
const hash = (data, alg = 'sha256') => crypto.createHash(alg).update(data).digest();
async function build() {
  fs.mkdirSync(d, { recursive: true });
  process.chdir(d);
  for (const [name, meta] of Object.entries(require('./sdk.json'))) {
    const z = name + '.zip';
    if (!fs.existsSync(z)) {
      const r = await fetch(meta.url);
      if (!r.ok) throw Error('Download failed ' + r.status);
      fs.writeFileSync(z, new Uint8Array(await r.arrayBuffer()));
    }
    if ('SHA-256:' + hash(fs.readFileSync(z)).toString('hex') !== meta.checksum)
      throw Error('Invalid archive ' + z);
    if (!fs.existsSync(name)) new (require('adm-zip'))(z).extractAllTo(name);
  }
  const root = path.join(d, 'esp-x32', 'xtensa-esp-elf'),
    lib = 'esp32s3-libs/esp32s3-libs',
    cc = path.join(root, 'bin', 'xtensa-esp-elf-gcc.exe'),
    tool = path.join(d, 'esptool_py/esptool-windows-amd64/esptool.exe');
  process.env.XTENSA_GNU_CONFIG = path.join(root, 'lib', 'xtensa_esp32s3.so');
  process.env.PATH = path.join(root, 'bin') + ';' + process.env.PATH;
  const run = (exe, args) => execFileSync(exe, args, { stdio: 'inherit', windowsHide: true });
  const flags = fs
    .readFileSync(lib + '/flags/ld_flags', 'utf8')
    .replace(/-u (_Z5setupv|_Z4loopv|__wrap__\S+)|-Wl,--wrap=(?!longjmp)\S+|-Wl,--cref/g, '');
  fs.writeFileSync('ldflags', flags);
  fs.copyFileSync(project + '/WaveSenseS3/main/main.c', 'sensor.c');
  run(cc, [
    '@' + lib + '/flags/c_flags',
    '@' + lib + '/flags/defines',
    '-iprefix',
    lib + '/include/',
    '@' + lib + '/flags/includes',
    '-I' + lib + '/dio_qspi/include',
    '-Os',
    '-Wall',
    '-c',
    'sensor.c',
    '-o',
    'sensor.o',
  ]);
  run(cc, [
    '-mdynconfig=xtensa_esp32s3.so',
    '-L' + lib + '/lib',
    '-L' + lib + '/ld',
    '-L' + lib + '/dio_qspi',
    '@ldflags',
    '@' + lib + '/flags/ld_scripts',
    '-Wl,--start-group',
    'sensor.o',
    '@' + lib + '/flags/ld_libs',
    '-Wl,--end-group',
    '-Wl,-EL',
    '-Wl,--Map=sensor.map',
    '-o',
    'sensor.elf',
  ]);
  for (const [name, input] of [
    ['bootloader', lib + '/bin/bootloader_dio_80m.elf'],
    ['sensor', 'sensor.elf'],
  ]) {
    run(tool, [
      '--chip',
      'esp32s3',
      'elf2image',
      '--flash-mode',
      'dio',
      '--flash-freq',
      '80m',
      '--flash-size',
      '4MB',
      ...(name === 'sensor' ? ['--elf-sha256-offset', '0xb0'] : []),
      '-o',
      name + '.bin',
      input,
    ]);
    run(tool, ['--chip', 'esp32s3', 'image-info', name + '.bin']);
  }
  const table = Buffer.alloc(3072, 255);
  function partition(i, type, sub, offset, size, name) {
    const p = table.subarray(32 * i, 32 * i + 32);
    p.fill(0);
    p.writeUInt16LE(0x50aa);
    p[2] = type;
    p[3] = sub;
    p.writeUInt32LE(offset, 4);
    p.writeUInt32LE(size, 8);
    p.write(name, 12);
  }
  partition(0, 1, 2, 0x9000, 0x6000, 'nvs');
  partition(1, 1, 1, 0xf000, 0x1000, 'phy_init');
  partition(2, 0, 0, 0x10000, 0x300000, 'factory');
  table.writeUInt16LE(0xebeb, 96);
  hash(table.subarray(0, 96), 'md5').copy(table, 112);
  fs.writeFileSync('partitions.bin', table);
  const manifest = {
    chip: 'ESP32-S3',
    version: fs.readFileSync('sensor.c', 'utf8').match(/#define VERSION "([^"]+)"/)[1],
    parts: [],
  };
  fs.mkdirSync(project + '/bin', { recursive: true });
  for (const [file, address, limit] of [
    ['bootloader.bin', 0, 0x8000],
    ['partitions.bin', 0x8000, 0x1000],
    ['sensor.bin', 0x10000, 0x300000],
  ]) {
    const data = fs.readFileSync(file);
    if (data.length > limit) throw Error('Image too large');
    fs.writeFileSync(project + '/bin/' + file, data);
    manifest.parts.push({ file, address, size: data.length, sha256: hash(data).toString('hex') });
  }
  fs.writeFileSync(project + '/bin/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
}
build().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
