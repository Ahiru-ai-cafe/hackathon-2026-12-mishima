import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

const { values: { out } } = parseArgs({ options: { out: { type: 'string' } } });
const works = JSON.parse(execFileSync('python3', [join(import.meta.dirname, 'hozon.py'), '--list']));
const queue = Object.entries(works).slice(0, 30);
const taken = [];
const mime = {
  html:'text/html', css:'text/css', js:'text/javascript', mjs:'text/javascript',
  json:'application/json', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg',
  svg:'image/svg+xml', gif:'image/gif', webp:'image/webp', ico:'image/x-icon',
  mp3:'audio/mpeg', wav:'audio/wav', mp4:'video/mp4', webm:'video/webm',
  woff:'font/woff', woff2:'font/woff2', wasm:'application/wasm', txt:'text/plain',
};
let origin;
const server = createServer((req, res) => {
  const reject = () => { res.writeHead(404); res.end(); };
  try {
    if ('http://' + req.headers.host !== origin || !req.url.startsWith('/')) return reject();
    let name = decodeURIComponent(req.url.split('?')[0].slice(1));
    if (name.endsWith('/') || !name) name += 'index.html';
    if (name.split('/').some(part => !part || part.startsWith('.'))) return reject();
    const path = join(process.cwd(), name);
    if (realpathSync(path) !== path || !statSync(path).isFile()) return reject();
    res.setHeader('Content-Type', mime[extname(path).slice(1).toLowerCase()] || 'application/octet-stream');
    createReadStream(path).on('error', reject).pipe(res);
  } catch { reject(); }
});

let chrome, ws, id = 0;
const replies = new Map(), loads = new Map();
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    ws.send(JSON.stringify({ id: ++id, method, params, sessionId }));
    replies.set(id, msg => msg.error ? reject(Error(method)) : resolve(msg.result));
  });
}

async function start(profile) {
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  chrome = spawn(process.env.CHROME || (existsSync(mac) ? mac : 'google-chrome'),
    ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
     '--no-first-run', '--disable-background-networking', 'about:blank'], { stdio:'ignore' });
  await once(chrome, 'spawn');
  const port = join(profile, 'DevToolsActivePort');
  for (let i = 0; !existsSync(port); i++) {
    if (i >= 150 || chrome.exitCode !== null) throw Error();
    await sleep(100);
  }
  const [number, path] = readFileSync(port, 'utf8').split('\n');
  ws = new WebSocket('ws://127.0.0.1:' + number + path);
  await once(ws, 'open', { signal:AbortSignal.timeout(10000) });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    const sid = msg.sessionId;
    replies.get(msg.id)?.(msg);
    replies.delete(msg.id);
    if (msg.method === 'Page.loadEventFired') loads.get(sid)?.();
    if (msg.method === 'Page.javascriptDialogOpening')
      send('Page.handleJavaScriptDialog', { accept:false }, sid).catch(() => {});
  };
}

async function shoot([name, file]) {
  let browserContextId, sid, timer;
  async function capture() {
    ({ browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach:true }));
    await send('Browser.setDownloadBehavior', { behavior:'deny', browserContextId });
    const { targetId } = await send('Target.createTarget', { url:'about:blank', browserContextId });
    ({ sessionId:sid } = await send('Target.attachToTarget', { targetId, flatten:true }));
    const page = (method, params) => send(method, params, sid);
    await page('Page.enable');
    await page('Emulation.setDeviceMetricsOverride', { width:800, height:1067, deviceScaleFactor:1, mobile:false });
    const loaded = new Promise(resolve => loads.set(sid, resolve));
    const url = origin + '/' + file.split('/').map(encodeURIComponent).join('/');
    const nav = await page('Page.navigate', { url });
    if (nav.errorText) throw Error();
    await loaded;
    await sleep(5000);
    const { data } = await page('Page.captureScreenshot', {
      format:'jpeg', quality:80, clip:{ x:0, y:0, width:800, height:1067, scale:0.75 },
    });
    return Buffer.from(data, 'base64');
  }
  try {
    const timeout = new Promise((_, reject) => { timer = setTimeout(reject, 20000); });
    const jpg = await Promise.race([capture(), timeout]);
    writeFileSync(join(out, name), jpg, { flag:'wx' });
    taken.push(name);
  } catch {
    console.log('::warning::撮影できませんでした。' + encodeURIComponent(file));
  } finally {
    clearTimeout(timer);
    loads.delete(sid);
    if (browserContextId) send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  }
}

async function run() {
  mkdirSync(out, { recursive:true });
  const profile = mkdtempSync(join(tmpdir(), 'satsuei-'));
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    await start(profile);
    await Promise.all(Array.from({ length:3 }, async () => {
      while (queue.length) await shoot(queue.shift());
    }));
  } catch {
    console.log('::error::Chromeを起動できませんでした。');
    process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
    ws?.close();
    if (chrome?.pid && chrome.exitCode === null && !chrome.signalCode) {
      const closed = once(chrome, 'exit');
      chrome.kill();
      const kill = setTimeout(() => chrome.kill('SIGKILL'), 2000);
      await closed;
      clearTimeout(kill);
    }
    rmSync(profile, { recursive:true, force:true, maxRetries:3 });
  }
}

if (queue.length) await run();
const report = [`襖の写真を${taken.length}枚撮りました。`, ...taken.map(name =>
  '- ' + name.replace(/[^\p{L}\p{N}.-]/gu, c => '&#' + c.codePointAt(0) + ';')),
  '', '人の顔や個人情報が写っていないか、一度見てください。', ''].join('\n');
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
