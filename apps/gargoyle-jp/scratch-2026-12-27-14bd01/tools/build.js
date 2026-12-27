// 公開に必要なファイルだけを dist/ に集める。使い方: npm run build
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

// ---- アイコン(32×32のドット絵を拡大したPNG) ----
// 主人公の左半分。右は左右対称にする
const HERO = ['....hh', '...hhh', '...hss', '...sks', '....ss', '..rrbb', '.rrbbb', '.rsbbb', '..rbyy', '...bbb', '...n.n', '...n..'];
const PAL = { h: '#7a3f1d', s: '#ffd9b0', k: '#1b1b2a', r: '#d8443a', b: '#2f6fd0', y: '#ffd84a', n: '#5b3a22' };
function iconPixels() {
  const px = Array.from({ length: 32 }, (_, y) => Array.from({ length: 32 }, (_, x) =>
    y < 21 ? (y < 8 ? '#0c1138' : y < 15 ? '#1c2660' : '#2d3a80') : (Math.floor(x / 3) + Math.floor(y / 2)) % 4 ? '#58a848' : '#6cbf58'));
  [[5, 5], [9, 11], [25, 4], [21, 2], [28, 11]].forEach(([x, y]) => { px[y][x] = '#ffffff'; });
  HERO.forEach((row, y) => [...row, ...[...row].reverse()].forEach((c, x) => {
    if (!PAL[c]) return;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px[4 + y * 2 + dy][4 + x * 2 + dx] = PAL[c];
  }));
  return px;
}
function png(px, size) {
  const rgb = (h) => (h.length === 4 ? [...h.slice(1)].map((c) => parseInt(c + c, 16)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = px[Math.floor((y * 32) / size)][Math.floor((x * 32) / size)];
      raw.set(rgb(c), y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const px = iconPixels(), out = new Map();
for (const s of [180, 192, 512]) out.set(`icons/icon-${s}.png`, png(px, s));
for (const f of ['style.css', 'manifest.webmanifest', 'icon.svg']) out.set(f, await readFile(path.join(root, f)));
for (const f of (await readdir(path.join(root, 'js'))).filter((n) => n.endsWith('.js'))) out.set(`js/${f}`, await readFile(path.join(root, 'js', f)));

const html = (await readFile(path.join(root, 'index.html'), 'utf8')).replace('</head>', `<link rel="apple-touch-icon" href="icons/icon-180.png">
<meta name="apple-mobile-web-app-title" content="さんぽ">
<meta name="robots" content="noindex">
<script>navigator.serviceWorker?.register('sw.js').catch(() => {});</script>
</head>`);
out.set('index.html', html);

const manifest = JSON.parse(out.get('manifest.webmanifest'));
manifest.icons = [192, 512].map((s) => ({ src: `icons/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any maskable' }));
out.set('manifest.webmanifest', JSON.stringify(manifest, null, 2));

// 中身が変わると版の番号も変わり、スマホ側が新しいものに入れ替わる
const sw = await readFile(path.join(root, 'tools', 'sw.js'), 'utf8');
const hash = createHash('sha256').update(sw);
for (const [name, body] of [...out].sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(name).update(body);
const files = ['./', ...[...out.keys()].filter((f) => f !== 'index.html')];
out.set('sw.js', sw.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace("['__FILES__']", JSON.stringify(files)));

out.set('_headers', `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(self), screen-wake-lock=(self), camera=(), microphone=()
  Cache-Control: no-cache
`);

await rm(dist, { recursive: true, force: true });
for (const [name, body] of out) {
  const to = path.join(dist, name);
  await mkdir(path.dirname(to), { recursive: true });
  await writeFile(to, body);
}
console.log(`dist に ${out.size} 個のファイルを作りました`);
