// 画面をゲームらしく見せる部品。舞台の背景、主人公と案内人の絵、セリフ、達成の演出
import { ell, hero, pen, person } from './cast.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const GUIDE = { hair: ['#f0a060', '#b0503a'], coat: ['#4cb088', '#1f6a5c'], hat: '#2f7f6e', trim: '#ffe08a', eyes: '#2f7a5a', noShadow: true };

function sheet(canvas, w, h) {
  canvas.width = w;
  canvas.height = h;
  return pen(canvas.getContext('2d'));
}
export function drawHero(canvas) {
  const p = sheet(canvas, 270, 312);
  p.at(156, 302, 1, () => hero(p));
}
export function drawGuide(canvas) {
  const p = sheet(canvas, 176, 176);
  p.g.fillStyle = p.lin(0, 176, '#bfe9ff', '#e9f8d8');
  p.g.fillRect(0, 0, 176, 176);
  p.at(86, 300, 1.12, () => person(p, GUIDE));
}

// 舞台の背景。今の時刻と天気で空の色が変わる
export function drawStage(canvas, hour, code = 0) {
  const W = 900, H = 340, p = sheet(canvas, W, H), g = p.g;
  const night = hour < 5 || hour >= 18, dusk = !night && hour >= 16, gray = code >= 3;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86, rain = code >= 51 && !snow;
  g.fillStyle = p.lin(0, 250, ...(night ? ['#1b2a6b', '#4a5fb0', '#a7a5dc'] : gray ? ['#8fa9c4', '#c3d3e0', '#eef3f5'] : dusk ? ['#6a6cc0', '#f59a7c', '#ffe2a0'] : ['#3f9be8', '#93d6fb', '#f3fbe6']));
  g.fillRect(0, 0, W, H);
  if (night && !gray) {
    for (let i = 0; i < 60; i++) p.s(ell((i * 137) % W, (i * 61) % 170, 1 + (i % 3) * 0.8), '#fffbe0', { lw: 0 });
    p.s('M640,34A40,40 0 1,0 672,98A48,48 0 0,1 640,34Z', '#fff2b8', { lw: 0 });
  } else if (!gray) { p.s(ell(650, dusk ? 150 : 66, 62), '#fff6c855', { lw: 0 }); p.s(ell(650, dusk ? 150 : 66, 38), '#fffbe0', { lw: 0 }); }
  const cloud = (x, y, s) => p.s([[0, 0, 44, 20], [-34, 8, 34, 16], [36, 8, 38, 17], [8, -16, 28, 20]].map(([a, b, c, d]) => ell(x + a * s, y + b * s, c * s, d * s)).join(''), night ? '#8f9ade' : '#ffffffe0', { lw: 0 });
  cloud(430, 80, 1); cloud(830, 120, 1.15); cloud(90, 60, 0.8); if (gray) { cloud(250, 50, 1.5); cloud(620, 60, 1.7); }
  p.s('M0,230L90,150L160,205L260,120L370,215L470,160L560,220L690,130L790,205L900,150V340H0Z', p.lin(120, 260, '#8fb4e0', '#c9e4ec'), { lw: 0 });
  p.at(700, 232, 0.62, () => { // めざす城
    const wall = p.lin(-190, 0, '#fff', '#c3cdea'), roof = p.lin(-240, -110, '#f0705c', '#b83a4a'), o = { lw: 3, line: '#4d5a90' };
    [[-64, 34, 110], [44, 34, 124], [-22, 46, 176]].forEach(([x, w, h]) => { p.s(`M${x},0v${-h}h${w}v${h}Z`, wall, { ...o, sh: `M${x + w * 0.6},0v${-h}h${w}v${h}Z` }); p.s(`M${x - 7},${-h}L${x + w / 2},${-h - 62}L${x + w + 7},${-h}Z`, roof, o); });
    p.s('M-90,0V-60H100V0Z', wall, o); p.s('M-10,0V-30Q2,-46 14,-30V0Z', '#5a6aa8', o); p.l('M1,-238v-28', '#4d5a90', 3); p.s('M1,-266l30,10l-30,10Z', '#ffd24a', o);
  });
  const grass = snow ? ['#ffffff', '#cfe0f2'] : ['#a6e07a', '#4fae62'];
  p.s('M0,232C180,204 330,236 500,228C660,220 780,232 900,218V340H0Z', p.lin(210, 300, ...grass), { lw: 0 });
  p.l('M-20,322C150,300 330,322 470,288S640,262 690,238', '#b08a4a', 34); p.l('M-20,322C150,300 330,322 470,288S640,262 690,238', '#f3dba0', 26);
  p.s('M0,300C200,282 360,330 560,312C700,300 800,318 900,300V340H0Z', p.lin(290, 340, ...(snow ? ['#fff', '#dbe8f6'] : ['#7fcc62', '#3c9654'])), { lw: 0 });
  const tree = (x, y, s) => p.at(x, y, s, () => {
    p.s('M-8,0V-40H8V0Z', '#8a5a3a', { lw: 3 });
    p.s('M-44,-30Q-58,-70 -26,-82Q-20,-116 8,-112Q40,-112 38,-80Q62,-62 42,-30Q0,-16 -44,-30Z', p.lin(-116, -26, ...(snow ? ['#fff', '#bcd2ea'] : ['#93dc66', '#2f8a56'])), { sh: 'M-50,-44Q0,-26 56,-56L50,-10H-50Z' });
  });
  tree(560, 262, 0.62); tree(822, 286, 1.05); tree(500, 246, 0.4);
  if (night || rain) { g.fillStyle = night ? '#2a2f8a40' : '#6a80a030'; g.fillRect(0, 0, W, H); }
  if (rain) for (let i = 0; i < 90; i++) p.l(`M${(i * 97) % 960},${(i * 53) % H}l-6,24`, '#ffffffbb', 2.4);
  if (snow) for (let i = 0; i < 90; i++) p.s(ell((i * 97) % W, (i * 53) % H, 2 + (i % 4)), '#fff', { lw: 0 });
}

// 案内人のセリフを1文字ずつ出す。行の高さが動かないよう、まだ出していない分も場所だけ取る
let typing = 0;
export function speak(el, text) {
  if (el.dataset.text === text) return;
  el.dataset.text = text;
  clearInterval(typing);
  const [full, on, off] = el.children;
  full.textContent = text;
  let n = still.matches ? text.length : 0;
  const paint = () => { on.textContent = text.slice(0, n); off.textContent = text.slice(n); };
  paint();
  typing = setInterval(() => { n++; paint(); if (n >= text.length) clearInterval(typing); }, 38);
}

// 画面を横切る見出し
export function banner(text) {
  document.querySelector('.banner')?.remove();
  const b = Object.assign(document.createElement('div'), { className: 'banner', textContent: text });
  b.setAttribute('role', 'status');
  document.body.append(b);
  setTimeout(() => b.remove(), 2000);
}

// 経験値バーを、前の値から新しい値まで伸ばす。レベルが上がる分だけ満タンを繰り返す
export async function growBar(bar, before, after, onLevel) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const set = (v, move) => { bar.style.transition = move ? 'width .7s ease-out' : 'none'; bar.style.width = `${v * 100}%`; void bar.offsetWidth; };
  if (still.matches) { set(after.ratio); onLevel(after.level); return; }
  set(before.ratio);
  onLevel(before.level);
  await wait(500);
  const laps = Math.min(3, after.level - before.level);
  for (let i = 0; i < laps; i++) {
    set(1, true);
    await wait(750);
    onLevel(after.level - laps + i + 1);
    set(0);
    await wait(60);
  }
  set(after.ratio, true);
}
