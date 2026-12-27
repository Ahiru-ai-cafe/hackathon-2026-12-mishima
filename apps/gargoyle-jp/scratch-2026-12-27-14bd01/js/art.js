// 「冒険の書」の挿絵。空 → 地面と場面(時間帯の色をかける) → 光と天気、の順に重ねる
import { CREATURES, ell, hero, pen } from './cast.js';
import { SCENES } from './scenes.js';
import { rng } from './story.js';

const W = 960, H = 600;

export function drawPage(canvas, walk, page) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d'), sky = pen(g), r = rng(`${walk.id}絵`);
  const layer = () => { const c = canvas.ownerDocument.createElement('canvas'); c.width = W; c.height = H; return c; };
  const code = walk.weather?.code ?? 0, hr = page.hour;
  const rain = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const gray = code >= 3, night = hr < 5 || hr >= 18, dusk = !night && hr >= 16;
  const blob = (p, x, y, rx, ry, ...cs) => { p.g.save(); p.g.translate(x, y); p.g.scale(rx, ry); p.g.fillStyle = p.rad(0, 0, 1, ...cs); p.g.fillRect(-1, -1, 2, 2); p.g.restore(); };

  // ---- 空 ----
  const tones = night ? ['#0c1240', '#26347c', '#6a74b8'] : gray ? ['#74849e', '#a8b4c6', '#dde2e6'] : dusk ? ['#4c4a98', '#e87a68', '#ffd998'] : ['#2f7fd8', '#8accf4', '#fdf3d8'];
  g.fillStyle = sky.lin(0, 380, ...tones);
  g.fillRect(0, 0, W, H);
  if (night && !gray) {
    for (let i = 0; i < 130; i++) blob(sky, r() * W, r() * 320, 1.5 + r() * 3, 1.5 + r() * 3, '#fff', '#ffffff88', '#ffffff00');
    blob(sky, 770, 110, 190, 190, '#fff4c066', '#fff4c022', '#fff4c000');
    sky.s('M790,60A52,52 0 1,0 822,146A62,62 0 0,1 790,60Z', sky.lin(60, 160, '#fffbe0', '#f4dc90'), { lw: 0 });
  } else if (!gray) {
    const [x, y] = dusk ? [780, 285] : [770, 105];
    blob(sky, x, y, 330, 330, dusk ? '#ffe8a0cc' : '#ffffffcc', dusk ? '#ffb06055' : '#fff4c044', '#fff0');
    sky.s(ell(x, y, 42), '#fffdf0', { lw: 0 });
  }
  const lit = night ? ['#8490d0', '#5a68b0'] : gray ? ['#f0f2f6', '#8e9ab0'] : dusk ? ['#ffe0b8', '#d0708a'] : ['#ffffff', '#a8c4ec'];
  const cloud = (x, y, s) => {
    for (const [c, dy] of [[lit[1], 12], [lit[0], 0]]) {
      for (let i = 0; i < 11; i++) { const u = i / 10 - 0.5, q = (0.5 - Math.abs(u)) * 1.5 + 0.35 + ((i * 7) % 4) * 0.07; blob(sky, x + u * 260 * s, y + dy * s - q * 26 * s, 58 * q * s, 50 * q * s, c, `${c}e8`, `${c}00`); }
    }
  };
  if (gray) for (let i = 0; i < 9; i++) cloud(r() * W, 30 + r() * 170, 1 + r() * 0.8);
  else { cloud(120 + r() * 160, 250, 1.5); cloud(480 + r() * 120, 285, 1.1); if (code >= 1) cloud(330 + r() * 200, 90 + r() * 40, 0.8); if (code >= 2) { cloud(860, 200, 1.2); cloud(90, 80, 1); } }

  // ---- 地面と場面 ----
  const land = layer(), t = pen(land.getContext('2d')), glows = [];
  Object.assign(t, { night, snow, glow: (x, y, rad, c) => glows.push([x, y, rad, c]), creature: (k) => (k === 'hero' ? hero(t) : CREATURES[k](t)) });
  const ridge = (base, amp, step, ...cs) => {
    let d = `M0,${H}L0,${base}`; const a = r() * 9, b = r() * 9;
    for (let x = 0; x <= W; x += step) d += `L${x},${(base - amp * (0.5 + 0.5 * Math.sin(x / 95 + a)) - amp * 0.45 * Math.abs(Math.sin(x / 38 + b))).toFixed(1)}`;
    t.s(`${d}L${W},${H}Z`, t.lin(base - amp * 1.4, base + 40, ...cs), { lw: 0 });
  };
  ridge(345, 120, 6, '#8aa4d8', '#c4d8ec'); ridge(352, 62, 6, '#5f8ab8', '#a8d0d0');
  t.at(70 + r() * 90, 352, 0.62, () => { // 遠くの城
    const wall = t.lin(-190, 0, '#e4e4f8', '#a8b4d8'), roof = t.lin(-240, -110, '#6a80c8', '#4a5aa0'), o = { lw: 2, line: '#6a78a8' };
    [[-64, 34, 110], [44, 34, 124], [-22, 46, 176]].forEach(([x, w, h]) => { t.s(`M${x},0v${-h}h${w}v${h}Z`, wall, { ...o, sh: `M${x + w * 0.6},0v${-h}h${w}v${h}Z` }); t.s(`M${x - 7},${-h}L${x + w / 2},${-h - 62}L${x + w + 7},${-h}Z`, roof, o); });
    t.s('M-90,0V-60H100V0Z', wall, o); t.s('M-10,0V-30Q2,-46 14,-30V0Z', '#7a86b8', o); t.l('M1,-238v-26', '#6a78a8', 3); t.s('M1,-264l26,9l-26,9Z', '#e8605a', o);
  });
  const far = snow ? ['#f4f9ff', '#ccdcf0'] : ['#b4dc88', '#6cb468'], near = snow ? ['#ffffff', '#c0d2ea'] : ['#98d070', '#3f8a54'];
  t.s('M0,360C160,318 300,340 450,352C620,366 780,322 960,350V600H0Z', t.lin(330, 450, ...far), { lw: 0 });
  t.s('M0,410C200,372 420,400 600,396C760,392 860,376 960,392V600H0Z', t.lin(380, 600, ...near), { lw: 0 });
  for (let i = 0; i < 8; i++) blob(t, r() * W, 430 + r() * 140, 130 + r() * 120, 16 + r() * 16, snow ? '#ffffff88' : '#e8f49a55', '#ffffff00');

  // 道。GPSの軌跡があれば、その形を野原に寝かせて描く
  let road;
  if (walk.track?.length > 3) {
    const k = Math.cos((walk.track[0][0] * Math.PI) / 180), q = walk.track.map(([la, ln]) => [ln * k, -la]);
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
    const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = Math.min(700 / Math.max(w, 1e-9), 330 / Math.max(h, 1e-9));
    road = q.map(([x, y]) => [480 + (x - x0 - w / 2) * s, 485 + (y - y0 - h / 2) * s * 0.42]);
  } else {
    const a = r() * 6;
    road = Array.from({ length: 40 }, (_, i) => [-20 + i * 26, 480 + Math.sin(i / 6 + a) * 62]);
  }
  const way = `M${road.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}`;
  for (const [c, w] of snow ? [['#9ab0cc', 40], ['#c4d2e4', 30], ['#dce6f2', 14]] : [['#a88a50', 40], ['#e4c888', 32], ['#f6e4b0', 14]]) t.l(way, c, w);
  const tree = (x, y, s) => t.at(x, y, s, () => {
    t.shadow(0, 0, 50); t.s('M-9,0Q-4,-40 -8,-70H8Q4,-40 10,0Z', '#7a5038', { lw: 2.5 });
    const c = snow ? ['#b4c8e0', '#e4eefa', '#ffffff'] : ['#2f7450', '#4fa058', '#a4d870'];
    [[c[0], 0, 1], [c[1], -7, 0.86], [c[2], -18, 0.45]].forEach(([f, d, k]) => t.s([[0, -112, 40], [-32, -84, 32], [32, -84, 32], [0, -76, 34]].map(([a, b, q]) => ell(a * k + d, b + d, q * k)).join(''), f, { lw: 0 }));
  });
  [[30, 420, 0.8], [90, 440, 1], [20, 500, 1.35]].forEach(([x, y, s]) => tree(x + r() * 24, y, s));
  for (let i = 0; i < 260; i++) { // 草と花
    const x = r() * W, y = 400 + r() * 200, h = (y - 380) / 14 + 3;
    if (snow) continue;
    if (i % 9) t.l(`M${x},${y}q${h * 0.2},${-h * 0.7} ${h * 0.6},${-h}`, i % 2 ? '#3f8a5077' : '#c8e88899', 1.8);
    else blob(t, x, y, h * 0.35, h * 0.3, ['#fff', '#ffd0e0', '#fff0a0'][i % 3], '#ffffffcc', '#ffffff00');
  }

  const n = walk.no - 1;
  t.g.save();
  SCENES[Math.floor(n / 6) % SCENES.length][n % 6](t);
  t.g.restore();
  t.at(235, 582, 0.98, () => hero(t));
  t.at(64, page.kind === 'bat' ? 560 : 588, 0.95, () => t.creature(page.kind)); // 道中の相手は左の手前に

  // 時間帯の色を、描いた部分にだけかける
  const tint = night ? '#7f8ede' : gray ? '#c0cad8' : dusk ? '#ffc8a0' : null;
  if (tint) {
    const c = layer(), q = c.getContext('2d');
    q.drawImage(land, 0, 0);
    q.globalCompositeOperation = 'multiply'; q.fillStyle = tint; q.fillRect(0, 0, W, H);
    q.globalCompositeOperation = 'destination-in'; q.drawImage(land, 0, 0);
    g.drawImage(c, 0, 0);
  } else g.drawImage(land, 0, 0);

  // ---- 光と天気 ----
  g.globalCompositeOperation = 'screen';
  glows.forEach(([x, y, rad, c]) => { g.globalAlpha = night ? 0.85 : 0.45; blob(sky, x, y, rad, rad, c, `${c}66`, `${c}00`); });
  g.globalAlpha = 1;
  if (!gray) {
    if (!night) { g.fillStyle = sky.rad(dusk ? 780 : 770, dusk ? 285 : 0, 720, dusk ? '#ff9a5055' : '#fff0c044', '#0000'); g.fillRect(0, 0, W, H); }
    for (let i = 0; i < 22; i++) { const s = 3 + r() * 7; blob(sky, r() * W, 300 + r() * 280, s, s, night ? '#d8ff90' : '#fffbd0', night ? '#a0e06066' : '#fff4b044', '#0000'); }
  }
  g.globalCompositeOperation = 'source-over';
  if (code === 45 || code === 48) for (let i = 0; i < 12; i++) blob(sky, r() * W, 300 + r() * 220, 330, 60, '#f0f4f8bb', '#f0f4f866', '#f0f4f800');
  if (rain) {
    for (let i = 0; i < 230; i++) { const x = r() * 1040, y = r() * H, l = 18 + r() * 34; sky.l(`M${x},${y}l${-l * 0.22},${l}`, i % 3 ? '#e4f0ff77' : '#ffffffaa', 1 + r() * 1.6); }
    for (let i = 0; i < 26; i++) sky.l(ell(r() * W, 440 + r() * 150, 7 + r() * 10, 2 + r() * 3), '#ffffff88', 1.6);
  }
  if (snow) for (let i = 0; i < 190; i++) { const s = 2 + r() * r() * 10; blob(sky, r() * W, r() * H, s, s, '#fff', '#ffffffcc', '#ffffff00'); }
  if (code >= 95) {
    blob(sky, 460, 130, 260, 200, '#fffff088', '#fff8c033', '#fff0');
    sky.l('M480,0L440,90L478,96L420,200L452,206L410,300', '#fff4a088', 16); sky.l('M480,0L440,90L478,96L420,200L452,206L410,300M420,200L370,250', '#fffef0', 5);
  }
  g.fillStyle = (() => { const q = g.createRadialGradient(480, 290, 330, 480, 300, 640); q.addColorStop(0, '#2a1a3000'); q.addColorStop(1, '#2a1a3055'); return q; })();
  g.fillRect(0, 0, W, H);
}
