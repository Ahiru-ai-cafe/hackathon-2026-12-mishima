// このPCの中だけで動く、ファイルを配るだけの小さなサーバー
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// node server.js dist とすると、公開用のファイルを試せる
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), process.argv[2] ?? '.');
const port = Number(process.env.PORT) || 8123;
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = path.join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    const type = types[path.extname(file)];
    if (!file.startsWith(root + path.sep) || !type) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
