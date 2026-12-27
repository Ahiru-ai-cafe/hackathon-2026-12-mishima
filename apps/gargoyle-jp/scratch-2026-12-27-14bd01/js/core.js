// 地図や画面に依存しない計算だけを置く(node --test でテストできる)

export const PACES = {
  slow: { label: 'ゆっくり', kmh: 4.0 },
  normal: { label: 'ふつう', kmh: 4.8 },
  brisk: { label: '早歩き', kmh: 5.6 },
};

// 歩行速度(km/h) → 運動強度 METs。間は直線で補う
const MET_TABLE = [[2, 2.0], [3.2, 2.8], [4.0, 3.0], [4.8, 3.5], [5.6, 4.3], [6.4, 5.0], [7.2, 7.0]];

export function metForSpeed(kmh) {
  if (kmh <= MET_TABLE[0][0]) return MET_TABLE[0][1];
  for (let i = 1; i < MET_TABLE.length; i++) {
    const [x1, y1] = MET_TABLE[i];
    if (kmh <= x1) {
      const [x0, y0] = MET_TABLE[i - 1];
      return y0 + ((y1 - y0) * (kmh - x0)) / (x1 - x0);
    }
  }
  return MET_TABLE.at(-1)[1];
}

// 消費カロリー = METs × 体重kg × 時間h × 1.05
export const kcalFor = (kmh, kg, minutes) => metForSpeed(kmh) * kg * (minutes / 60) * 1.05;
// 歩幅は身長の45%とみなす
const stride = (heightCm) => (heightCm / 100) * 0.45;
export const stepsFor = (meters, heightCm) => Math.round(meters / stride(heightCm));

// 目標(分 / kcal / km / 歩)を歩く距離(m)に直す
export function targetMeters(kind, value, kmh, { weight: kg, height }) {
  if (kind === 'steps') return value * stride(height);
  if (kind === 'km') return value * 1000;
  const minutes = kind === 'kcal' ? (value * 60) / (metForSpeed(kmh) * kg * 1.05) : value;
  return (kmh * 1000 * minutes) / 60;
}

export function estimate(meters, kmh, profile) {
  const minutes = (meters / 1000 / kmh) * 60;
  return { meters, minutes, kcal: kcalFor(kmh, profile.weight, minutes), steps: stepsFor(meters, profile.height) };
}

// ---- 地理計算 ----
const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function dist(a, b) {
  const s = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function offset(p, bearing, meters) {
  const d = meters / R, b = rad(bearing), la = rad(p.lat);
  const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lng = rad(p.lng) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
  return { lat: deg(lat), lng: deg(lng) };
}

export const pathLength = (path) => path.reduce((s, p, i) => (i ? s + dist(path[i - 1], p) : 0), 0);

// 行き止まりに入って同じ道を戻るだけの「枝」を取り除く
export function trimSpurs(path) {
  const same = (a, b) => dist(a, b) < 1;
  const out = [];
  for (const p of path) {
    if (out.length && same(out.at(-1), p)) continue;
    if (out.length > 1 && same(out.at(-2), p)) { out.pop(); continue; }
    out.push(p);
  }
  return out;
}

export function resample(path, step) {
  if (path.length < 2) return [...path];
  const out = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], len = dist(a, b);
    let at = step - carry;
    while (at <= len) {
      const t = at / len;
      out.push({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });
      at += step;
    }
    carry = len - (at - step);
  }
  return out;
}

// 同じ道をもう一度通る割合(0〜1)
export function overlapRatio(path) {
  const pts = resample(path, 20);
  const gap = 8; // 160m以上離れた区間どうしだけ比べる
  let hit = 0;
  pts.forEach((p, i) => {
    if (pts.some((q, j) => Math.abs(i - j) >= gap && dist(p, q) < 14)) hit++;
  });
  return pts.length ? hit / pts.length : 0;
}

// 出発点を通る円の上に経由地を3つ置く
export function loopWaypoints(start, bearing, radius) {
  const center = offset(start, bearing, radius);
  return [90, 180, 270].map((a) => offset(center, bearing + 180 + a, radius));
}

const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
export const dirName = (bearing) => DIRS[Math.round((((bearing % 360) + 360) % 360) / 45) % 8];

const DETOUR = 1.3; // 道のりは直線距離のおよそ1.3倍
const GOOD = 0.07;  // 目標との差がこの割合以下なら探索をやめる
const REPEAT = 0.2; // 同じ道を通る割合がこれ以下なら合格
const LIMIT = 0.35; // これ以上ずれるものは提案しない

// 1方向ぶんのコースを探す。route(points) は {path} を返す非同期関数
export async function findCourse({ start, bearing, target, shape, route, tries = 4 }) {
  let size = shape === 'loop' ? target / (2 * Math.PI * DETOUR) : target / 2 / DETOUR;
  let best = null, lastError = null;
  for (let i = 0; i < tries; i++) {
    let path;
    try {
      if (shape === 'loop') {
        path = trimSpurs((await route([start, ...loopWaypoints(start, bearing, size), start])).path);
      } else {
        const go = trimSpurs((await route([start, offset(start, bearing, size)])).path);
        path = [...go, ...go.slice(0, -1).reverse()];
      }
    } catch (e) {
      if (e.fatal) throw e;
      lastError = e;
      size *= 0.75; // 海や川の向こうを避けて小さくしてみる
      continue;
    }
    const meters = pathLength(path);
    if (path.length < 3 || meters < 50) { size *= 1.4; continue; }
    const error = Math.abs(meters - target) / target;
    const overlap = shape === 'loop' ? overlapRatio(path) : 0;
    const score = error + overlap * 0.6;
    if (!best || score < best.score) best = { path, meters, error, overlap, score, bearing, shape };
    if (error <= GOOD && overlap <= REPEAT) break;
    if (overlap > REPEAT) bearing = (bearing + 25) % 360; // 少し向きを変えて別の道を探す
    size *= Math.min(1.8, Math.max(0.5, target / meters));
  }
  if (!best && lastError) throw lastError;
  return best && best.error <= LIMIT ? best : null;
}

// 目的地まで歩くコース。side が 0 なら最短、1 なら右側、-1 なら左側へふくらませて target(m)に近づける
// skew はふくらむ場所を前後にずらす割合、ratio は直線距離に対する道のりの目安
export async function findWay({ start, dest, target, side = 0, skew = 0, ratio = DETOUR, route, tries = 4 }) {
  const d = dist(start, dest), axis = heading(start, dest);
  const rate = (path, overlap) => {
    const meters = pathLength(path), error = Math.abs(meters - target) / target;
    return { path, meters, error, overlap, score: error + overlap * 0.6, bearing: axis, shape: 'to', side };
  };
  if (!side) return rate(trimSpurs((await route([start, dest])).path), 0);
  const via = (h) => {
    const w = Math.max(0.6 * d, 0.8 * h) / 2, mid = d * (0.5 + skew);
    return [mid - w, mid + w].map((u) => offset(offset(start, axis, u), axis + 90 * side, h));
  };
  let want = target / Math.min(2, Math.max(1.1, ratio)), best = null, lastError = null;
  for (let i = 0; i < tries; i++) {
    let lo = 0, hi = Math.max(want, d); // 直線でつないだ長さが want になる、ふくらみの大きさを探す
    for (let k = 0; k < 25; k++) {
      const h = (lo + hi) / 2;
      if (pathLength([start, ...via(h), dest]) < want) lo = h; else hi = h;
    }
    let path;
    try { path = trimSpurs((await route([start, ...via(Math.max(lo, 60)), dest])).path); } catch (e) {
      if (e.fatal) throw e;
      lastError = e;
      want = d + (want - d) * 0.6; // 海や川の向こうを避けて、ふくらみを小さくする
      continue;
    }
    const c = rate(path, overlapRatio(path));
    if (!best || c.score < best.score) best = c;
    if (c.error <= GOOD) break;
    want *= Math.min(1.6, Math.max(0.6, target / c.meters));
  }
  if (!best && lastError) throw lastError;
  return best && best.error <= LIMIT ? best : null;
}

// Googleマップの経路リンク(スマホで使える経由地は3つまで)
export function googleMapsUrl(course) {
  const f = (p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const pts = resample(course.path, Math.max(5, course.meters / 100));
  const at = (t) => pts[Math.min(pts.length - 1, Math.round((pts.length - 1) * t))];
  const via = course.shape === 'to' && !course.side ? [] : course.shape !== 'back' ? [at(0.25), at(0.5), at(0.75)] : [at(0.5)];
  const q = new URLSearchParams({
    api: '1', origin: f(course.path[0]), destination: f(course.path.at(-1)), travelmode: 'walking',
  });
  if (via.length) q.set('waypoints', via.map(f).join('|'));
  return `https://www.google.com/maps/dir/?${q}`;
}

// 補正した現在地で距離を足すときの、ひと区切りの長さ
export const minMove = (accuracy) => Math.min(30, Math.max(10, accuracy * 1.5));
// GPSの誤差をはじいて軌跡に足す。戻り値は増えた距離(m)
// min: これより短い動きは、ふらつきとみて足さない(次の動きとまとめて数える)
export function addFix(track, fix, min = Math.max(6, fix.accuracy * 0.4)) {
  if (fix.accuracy > 40) return 0;
  const last = track.at(-1);
  const p = { lat: fix.lat, lng: fix.lng, t: fix.t };
  if (!last) { track.push(p); return 0; }
  const d = dist(last, p), sec = (p.t - last.t) / 1000;
  if (d < min) return 0;
  if (sec <= 0 || d / sec > 4) return 0;
  track.push(p);
  return d;
}

// 同じ場所で何度か測った値を1つにまとめる。誤差の大きい値と、離れすぎた値は使わない
export function bestFix(list) {
  const best = list.reduce((a, b) => (b.accuracy < a.accuracy ? b : a));
  const use = list.filter((f) => f.accuracy <= best.accuracy * 1.5 && dist(f, best) <= best.accuracy * 2);
  const sum = use.reduce((s, f) => { const w = 1 / f.accuracy ** 2; return { w: s.w + w, lat: s.lat + f.lat * w, lng: s.lng + f.lng * w }; }, { w: 0, lat: 0, lng: 0 });
  return { lat: sum.lat / sum.w, lng: sum.lng / sum.w, accuracy: best.accuracy };
}
// 出発地点を近くの道に合わせてよいか。遠い道には動かさない
export const nearRoad = (p, road) => dist(p, road) <= Math.min(40, Math.max(15, p.accuracy));

// GPSのふらつきをならす。歩く速さと向きは急に変わらないとみて、次の場所の予想と実測を混ぜる(カルマンフィルタ)
// s には前回の戻り値を渡す。あり得ない速さで飛んだときは、場所を変えずに jump を数える
export function steady(s, fix) {
  const acc = Math.max(4, fix.accuracy), dt = s ? (fix.t - s.t) / 1000 : 0;
  const fresh = () => ({ lat: fix.lat, lng: fix.lng, t: fix.t, vx: 0, vy: 0, a: acc * acc, b: 0, c: 1, jump: 0 });
  if (!s || dt > 20) return fresh();
  if (dt <= 0) return s;
  const m = rad(1) * R, k = m * Math.cos(rad(s.lat));
  const ex = (fix.lng - s.lng) * k - s.vx * dt, ey = (fix.lat - s.lat) * m - s.vy * dt;
  if (Math.hypot(ex, ey) > 3 * dt + 1.5 * acc + Math.sqrt(s.a)) return s.jump >= 4 ? fresh() : { ...s, jump: s.jump + 1 }; // 続くなら本当に動いたとみる
  const q = 0.15, a = s.a + 2 * dt * s.b + dt * dt * s.c + (q * dt ** 4) / 4, b = s.b + dt * s.c + (q * dt ** 3) / 2, c = s.c + q * dt * dt;
  const g = a / (a + acc * acc), h = b / (a + acc * acc);
  return {
    lat: s.lat + (s.vy * dt + g * ey) / m, lng: s.lng + (s.vx * dt + g * ex) / k, t: fix.t,
    vx: s.vx + h * ex, vy: s.vy + h * ey, a: (1 - g) * a, b: (1 - g) * b, c: c - h * b, jump: 0,
  };
}
// コースの近くを、道に沿って歩いているなら、道の上の場所を返す。外れていれば null
// at は progress() の結果。横切ったり離れたりしているときは合わせない
export function snap(at, s, accuracy) {
  if (at.off > Math.min(30, Math.max(12, accuracy * 1.2))) return null;
  if (at.off > 8 && Math.hypot(s.vx, s.vy) > 0.6) {
    const turn = Math.abs(((deg(Math.atan2(s.vx, s.vy)) - at.out) % 180 + 270) % 180 - 90);
    if (turn > 50) return null;
  }
  return at.p;
}

// a から b への向き(北を0度として時計回り)
export function heading(a, b) {
  const x = (b.lng - a.lng) * Math.cos(rad(a.lat));
  return (deg(Math.atan2(x, b.lat - a.lat)) + 360) % 360;
}

// コースのどこまで進んだか。done: 始点からの道のり(m)、off: コースからのずれ(m)、p: 道の上の場所、out: そこの道の向き
// 一周や往復では同じ場所を2度通るので、prev に近く、先へ進む側を優先する。
// prev にはこれまでで一番進んだ位置を渡す(折り返した後に、行きの道と取り違えないため)
export function progress(path, p, prev = 0) {
  const k = Math.cos(rad(p.lat)) * rad(1) * R, m = rad(1) * R;
  let along = 0, best = { done: prev, off: Infinity }, cost = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const ax = (a.lng - p.lng) * k, ay = (a.lat - p.lat) * m, dx = (b.lng - a.lng) * k, dy = (b.lat - a.lat) * m;
    const len = Math.hypot(dx, dy);
    if (!len) continue;
    const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len)));
    const off = Math.hypot(ax + dx * u, ay + dy * u), done = along + len * u;
    const c = off + (done >= prev ? done - prev : (prev - done) * 2) * 0.1;
    if (c < cost) { cost = c; best = { done, off, a, b, u }; }
    along += len;
  }
  const { a, b, u, ...at } = best;
  return a ? { ...at, p: { lat: a.lat + (b.lat - a.lat) * u, lng: a.lng + (b.lng - a.lng) * u }, out: heading(a, b) } : at;
}

// コースの形から曲がり角を拾う。at: 始点からの道のり(m)、p: 場所、out: 曲がった後の向き(度)
// 前後15mの向きの差が40度以上あるところを曲がり角とみなす
export function findTurns(path) {
  const step = 3, w = 5, pts = resample(path, step), found = [];
  const diff = (i) => {
    if (i < w || i >= pts.length - w) return 0;
    return ((heading(pts[i], pts[i + w]) - heading(pts[i - w], pts[i]) + 540) % 360) - 180;
  };
  const a = pts.map((_, i) => diff(i)), size = a.map(Math.abs);
  for (let i = w; i < pts.length - w; i++) {
    // 近くの同じ向きの角は、一番大きいものだけにする。逆向き(左、すぐ右など)は両方残す
    if (size[i] < 40 || a.slice(i - w, i + w + 1).some((v) => v * a[i] > 0 && Math.abs(v) > size[i] + 1)) continue;
    let j = i;
    while (size[j + 1] > size[i] - 1) j++; // 同じ角度が続くとき(折り返し)は真ん中をとる
    const m = Math.round((i + j) / 2);
    const back = size[m] > 150 && dist(pts[m - w], pts[m + w]) < 6;
    const kind = back ? 'back' : (size[m] < 60 ? 'slight-' : '') + (a[m] > 0 ? 'right' : 'left');
    i = j;
    const last = found.at(-1);
    if (last?.kind === kind && m * step - last.at <= w * step) continue;
    found.push({ at: m * step, p: pts[m], out: heading(pts[m], pts[m + w]), kind });
  }
  return found;
}

// done まで進んだときの次の曲がり角。すぐ後にもう一つあれば then に入れる
export function nextTurn(turns, done) {
  const i = turns.findIndex((t) => t.at > done - 8); // 通りすぎて8mまでは出しておく
  if (i < 0) return null;
  const then = turns[i + 1];
  return { ...turns[i], left: Math.max(0, turns[i].at - done), then: then && then.at - turns[i].at <= 40 ? then.kind : null };
}

// ---- 実績の集計 ----
export function dayKey(d) {
  const x = new Date(d), z = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${z(x.getMonth() + 1)}-${z(x.getDate())}`;
}

export function addDays(d, n) {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() + n);
  return x;
}

const zero = () => ({ minutes: 0, km: 0, kcal: 0, count: 0 });
const sumInto = (s, w) => {
  s.minutes += w.minutes; s.km += w.meters / 1000; s.kcal += w.kcal; s.count++;
  return s;
};

export function daily(walks, days, today = new Date()) {
  const by = new Map();
  for (const w of walks) {
    const k = dayKey(w.date);
    by.set(k, sumInto(by.get(k) ?? zero(), w));
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return { date, key: dayKey(date), ...(by.get(dayKey(date)) ?? zero()) };
  });
}

// 今週(月曜はじまり)の合計
export function weekTotal(walks, today = new Date()) {
  const from = dayKey(addDays(today, -((new Date(today).getDay() + 6) % 7)));
  const to = dayKey(today);
  return walks.filter((w) => dayKey(w.date) >= from && dayKey(w.date) <= to).reduce(sumInto, zero());
}

// 連続日数。今日まだ歩いていなくても昨日までの記録は途切れない
export function streak(walks, today = new Date()) {
  const days = new Set(walks.map((w) => dayKey(w.date)));
  let i = days.has(dayKey(today)) ? 0 : -1, n = 0;
  while (days.has(dayKey(addDays(today, i)))) { n++; i--; }
  return n;
}

// 読み込んだバックアップから正しい記録だけを取り出す
export function cleanWalks(list) {
  if (!Array.isArray(list)) return [];
  const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  return list
    .filter((w) => w && num(w.minutes) && num(w.meters) && num(w.kcal) && !Number.isNaN(new Date(w.date ?? NaN).getTime()))
    .map((w) => ({
      id: String(w.id ?? `${w.date}`), date: new Date(w.date).toISOString(),
      minutes: w.minutes, meters: w.meters, kcal: w.kcal,
      name: String(w.name ?? '散歩').slice(0, 60), memo: String(w.memo ?? '').slice(0, 200),
      no: Number.isInteger(w.no) && w.no > 0 ? w.no : 0, place: String(w.place ?? '').slice(0, 12),
      up: num(w.up) ? w.up : 0, days: num(w.days) ? w.days : 0,
      weather: w.weather && num(w.weather.code) && Number.isFinite(w.weather.temp) ? { code: w.weather.code, temp: w.weather.temp } : null,
      track: Array.isArray(w.track) ? w.track.filter((p) => Array.isArray(p) && num(Math.abs(p[0])) && num(Math.abs(p[1]))) : [],
    }));
}

// 「冒険の書」の話の番号。まだ無い記録に、日付の順で続きの番号を付ける
export function numberPages(walks) {
  let n = walks.reduce((m, w) => Math.max(m, w.no || 0), 0);
  walks.filter((w) => !w.no).sort((a, b) => a.date.localeCompare(b.date)).forEach((w) => { w.no = ++n; });
  return walks;
}

// ---- レベル(1kcal = 経験値1) ----
// レベルLに必要な累計経験値は 50×L×(L-1)。はじめは1回、だんだん多く歩くと上がる
const RANKS = [[35, '伝説の旅人'], [20, '地図の達人'], [10, 'さんぽ戦士'], [5, '旅人'], [1, '見習い']];
// 勲章。cur が need に届くと手に入る
export function medals(walks) {
  const km = walks.reduce((s, w) => s + w.meters, 0) / 1000, n = walks.length;
  const days = [...new Set(walks.map((w) => dayKey(w.date)))].sort();
  let run = 0, best = 0, prev = null;
  for (const d of days) {
    const t = new Date(`${d}T12:00`);
    run = prev && Math.round((t - prev) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  const wet = walks.filter((w) => w.weather?.code >= 51).length, far = Math.max(0, ...walks.map((w) => w.meters)) / 1000;
  return [
    ['歩', 'はじめの一歩', '冒険を1回終える', n, 1], ['続', '三日の誓い', '3日続けて歩く', best, 3], ['遠', '遠征の証', '1回で5km歩く', far, 5],
    ['里', '十キロの旅人', '合計10km歩く', km, 10], ['雨', '雨を恐れぬ者', '雨か雪の日に歩く', wet, 1], ['章', '第一章の終わり', '物語を6話まで進める', n, 6],
    ['週', '七日の炎', '7日続けて歩く', best, 7], ['都', '都への道', '合計42km歩く', km, 42], ['本', '三十の物語', '物語を30話まで進める', n, 30],
    ['月', 'ひと月の約束', '30日続けて歩く', best, 30], ['国', '国ざかい越え', '合計100km歩く', km, 100], ['星', '星への道のり', '合計500km歩く', km, 500],
  ].map(([mark, name, how, cur, need]) => ({ mark, name, how, cur, need, got: cur >= need }));
}
// 次の称号と、それに必要なレベル。最高の称号なら null
export function nextRank(level) {
  const next = RANKS.filter(([l]) => l > level).at(-1);
  return next ? { level: next[0], rank: next[1] } : null;
}
export function levelInfo(walks) {
  const exp = Math.floor(walks.reduce((s, w) => s + w.kcal, 0) + 1e-6);
  const need = (l) => 50 * l * (l - 1);
  let level = 1;
  while (exp >= need(level + 1)) level++;
  return {
    exp, level, rank: RANKS.find(([l]) => level >= l)[1],
    left: need(level + 1) - exp, ratio: (exp - need(level)) / (need(level + 1) - need(level)),
  };
}
