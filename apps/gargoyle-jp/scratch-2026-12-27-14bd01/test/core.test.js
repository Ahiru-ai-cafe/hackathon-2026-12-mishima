import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/core.js';

const S = { lat: 35.68, lng: 139.76 };
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
// 碁盤の目の道を歩く、にせの経路サービス
const grid = async (pts) => {
  const path = [pts[0]];
  for (let i = 1; i < pts.length; i++) path.push({ lat: pts[i].lat, lng: pts[i - 1].lng }, pts[i]);
  return { path };
};

test('時間・カロリー・歩数から距離を出す', () => {
  const me = { weight: 60, height: 165 };
  near(c.targetMeters('min', 30, 4.8, me), 2400, 0.01);
  assert.equal(c.stepsFor(c.targetMeters('steps', 5000, 4.8, me), 165), 5000);
  assert.ok(c.targetMeters('steps', 5000, 4.8, { weight: 60, height: 180 }) > c.targetMeters('steps', 5000, 4.8, me));
  const m = c.targetMeters('kcal', 110, 4.8, me);
  near(c.estimate(m, 4.8, { weight: 60, height: 165 }).kcal, 110, 0.01);
});

test('offset と dist が一致する', () => {
  for (const b of [0, 77, 200]) near(c.dist(S, c.offset(S, b, 1000)), 1000, 0.5);
});

test('周回コースは出発点に戻り、目標距離に近い', async () => {
  for (const bearing of [0, 45, 120, 240]) {
    for (const target of [800, 2400, 8000]) {
      const r = await c.findCourse({ start: S, bearing, target, shape: 'loop', route: grid });
      assert.ok(r.error < 0.1, `${bearing}/${target}: ${r.error}`);
      assert.ok(c.dist(r.path[0], r.path.at(-1)) < 1);
    }
  }
});

test('往復コースは同じ道で戻る', async () => {
  const r = await c.findCourse({ start: S, bearing: 60, target: 3000, shape: 'back', route: grid });
  assert.ok(r.error < 0.1);
  assert.deepEqual(r.path[0], r.path.at(-1));
});

test('経路が無い方向はエラー、致命的エラーはすぐ止まる', async () => {
  let n = 0;
  const bad = (fatal) => async () => { n++; throw Object.assign(new Error('x'), { fatal }); };
  const o = { start: S, bearing: 0, target: 2000, shape: 'loop' };
  await assert.rejects(c.findCourse({ ...o, route: bad(false) }));
  assert.equal(n, 4);
  await assert.rejects(c.findCourse({ ...o, route: bad(true) }));
  assert.equal(n, 5);
});

test('行き止まりの往復を取り除く', () => {
  const p = [0, 100, 200, 300].map((m) => c.offset(S, 90, m));
  const spur = [50, 100].map((m) => c.offset(p[1], 0, m));
  assert.equal(c.trimSpurs([p[0], p[1], spur[0], spur[1], spur[0], p[1], p[2], p[3]]).length, 4);
});

test('重なりの割合', () => {
  const go = c.resample([S, c.offset(S, 90, 1000)], 50);
  assert.equal(c.overlapRatio(go), 0);
  assert.ok(c.overlapRatio([...go, ...go.slice(0, -1).reverse()]) > 0.8);
});

test('Googleマップのリンクは経由地3つ以内', async () => {
  const r = await c.findCourse({ start: S, bearing: 0, target: 2400, shape: 'loop', route: grid });
  const u = new URL(c.googleMapsUrl(r));
  assert.equal(u.searchParams.get('waypoints').split('|').length, 3);
  assert.equal(u.searchParams.get('travelmode'), 'walking');
});

test('GPSの誤差と飛びをはじく', () => {
  const tr = [];
  const fix = (m, t, accuracy = 8) => c.addFix(tr, { ...c.offset(S, 0, m), t: t * 1000, accuracy });
  fix(0, 0);
  assert.equal(fix(2, 2), 0);
  near(fix(15, 12), 15, 0.1);
  assert.equal(fix(500, 14), 0);
  assert.equal(fix(30, 24, 90), 0);
  near(fix(30, 26), 15, 0.1);
});

test('連続日数・週合計・日別', () => {
  const today = new Date(2026, 11, 27, 9); // 日曜
  const w = (n) => ({ date: c.addDays(today, n).toISOString(), minutes: 30, meters: 2000, kcal: 100 });
  assert.equal(c.streak([w(-1), w(-2), w(-4)], today), 2);
  assert.equal(c.streak([w(0), w(-1)], today), 2);
  assert.equal(c.streak([w(-2)], today), 0);
  assert.equal(c.weekTotal([w(0), w(-6), w(-7)], today).count, 2);
  const d = c.daily([w(0), w(0)], 14, today);
  assert.equal(d.length, 14);
  assert.equal(d.at(-1).minutes, 60);
});

test('壊れたバックアップを読み飛ばす', () => {
  assert.deepEqual(c.cleanWalks('x'), []);
  assert.equal(c.cleanWalks([null, { minutes: 'a' }, { date: 'zzz', minutes: 1, meters: 1, kcal: 1 },
    { date: '2026-12-01T00:00:00Z', minutes: 10, meters: 800, kcal: 30 }]).length, 1);
});

test('経験値とレベル', () => {
  const l = (kcal) => c.levelInfo([{ kcal }]);
  assert.equal(c.levelInfo([]).level, 1);
  assert.equal(l(99).level, 1);
  assert.equal(l(100).level, 2);
  assert.equal(l(100).left, 200);
  assert.equal(l(200).ratio, 0.5);
  assert.equal(l(4500).rank, 'さんぽ戦士');
});

test('次の称号', () => {
  assert.deepEqual(c.nextRank(1), { level: 5, rank: '旅人' });
  assert.deepEqual(c.nextRank(5), { level: 10, rank: 'さんぽ戦士' });
  assert.equal(c.nextRank(35), null);
});

test('進む向き', () => {
  const p = { lat: 35.64, lng: 139.65 };
  for (const b of [0, 90, 200, 315]) near(c.heading(p, c.offset(p, b, 50)), b === 0 ? 0 : b, 0.01);
});

test('コースの進みぐあいは、一周でも往復でも順に増える', () => {
  const s = { lat: 35.64, lng: 139.65 }, e = c.offset(s, 90, 500), n = c.offset(e, 0, 500), w = c.offset(s, 0, 500);
  for (const path of [[s, e, n, w, s], [s, e, n, e, s]]) {
    const total = c.pathLength(path);
    let top = 0, done = 0;
    for (const [i, p] of c.resample(path, 20).entries()) {
      const at = c.progress(path, c.offset(p, (i * 77) % 360, 6), top);
      assert.ok(at.off < 8);
      assert.ok(Math.abs(at.done - Math.min(total, i * 20)) < 40, `${i * 20}m のとき ${at.done}`);
      done = at.done;
      top = Math.max(top, done);
    }
    assert.ok(total - done < 30);
  }
  assert.ok(c.progress([s, e], c.offset(s, 180, 120), 0).off > 110);
});

test('曲がり角の場所と方向', () => {
  const s = { lat: 35.64, lng: 139.65 }, e = c.offset(s, 90, 300), n = c.offset(e, 0, 200), ne = c.offset(n, 50, 200), w = c.offset(ne, 320, 200);
  const loop = c.findTurns([s, e, n, ne, w]);
  assert.deepEqual(loop.map((t) => t.kind), ['left', 'slight-right', 'left']);
  [300, 500, 700].forEach((at, i) => near(loop[i].at, at, 5));
  near(loop[1].out, 50, 3);
  const back = c.findTurns([s, e, n, e, s]);
  assert.deepEqual(back.map((t) => t.kind), ['left', 'back', 'right']);
  near(back[1].at, 500, 5);
  // ゆるいカーブと、横断歩道のような小さなずれは案内しない
  const curve = Array.from({ length: 30 }, (_, i) => i).reduce((p, i) => [...p, c.offset(p.at(-1), i * 3, 15)], [s]);
  assert.equal(c.findTurns(curve).length, 0);
  const x = c.offset(s, 0, 100), y = c.offset(x, 270, 14);
  assert.deepEqual(c.findTurns([s, x, y, c.offset(y, 0, 100)]).map((t) => t.kind), ['left', 'right']); // すぐ続く左右
  const a = c.offset(s, 0, 100), b = c.offset(a, 90, 5);
  assert.equal(c.findTurns([s, a, b, c.offset(b, 0, 100)]).length, 0);
});

test('次の曲がり角', () => {
  const turns = [{ at: 100, kind: 'left' }, { at: 130, kind: 'right' }, { at: 400, kind: 'back' }];
  assert.deepEqual([c.nextTurn(turns, 40).left, c.nextTurn(turns, 40).then], [60, 'right']);
  assert.equal(c.nextTurn(turns, 105).at, 100);
  assert.deepEqual([c.nextTurn(turns, 115).at, c.nextTurn(turns, 115).then], [130, null]);
  assert.equal(c.nextTurn(turns, 420), null);
});

test('往復の折り返しで、GPSがぶれても帰り道に切り替わる', () => {
  const s = { lat: 35.64, lng: 139.65 }, e = c.offset(s, 90, 500), n = c.offset(e, 0, 300), path = [s, e, n, e, s];
  for (let seed = 0; seed < 40; seed++) {
    let top = 0;
    for (const [i, p] of c.resample(path, 8).entries()) {
      const at = c.progress(path, c.offset(p, (i * 77 + seed * 31) % 360, 3 + ((i * 5 + seed) % 7)), top);
      top = Math.max(top, at.done);
      if (Math.abs(i * 8 - 800) > 50) assert.ok(Math.abs(at.done - i * 8) < 20, `${seed}: ${i * 8}m のとき ${at.done}`);
    }
  }
});

test('目的地までのコース: 最短と、目標に合わせた遠回り', async () => {
  const start = { lat: 35.64, lng: 139.65 };
  const route = async (pts) => ({ path: c.resample(pts, 25).concat(pts.at(-1)) }); // どこでもまっすぐ歩ける町
  for (const d of [150, 1000, 2500]) {
    const dest = c.offset(start, 70, d), direct = await c.findWay({ start, dest, target: 3500, route });
    near(direct.meters, d, 5);
    for (const side of [1, -1]) for (const skew of [0, 0.2, -0.2]) {
      const w = await c.findWay({ start, dest, target: 3500, side, skew, route });
      near(w.meters, 3500, 3500 * 0.08);
      assert.ok(c.dist(w.path[0], start) < 1 && c.dist(w.path.at(-1), dest) < 1);
    }
  }
  const dest = c.offset(start, 70, 1000), direct = await c.findWay({ start, dest, target: 1000, route });
  const q = new URL(c.googleMapsUrl(direct)).searchParams;
  assert.equal(q.get('waypoints'), null);
  near(Number(q.get('destination').split(',')[0]), dest.lat, 1e-5);
  await assert.rejects(c.findWay({ start, dest, target: 3000, side: 1, route: async () => { throw Object.assign(new Error('x'), { fatal: true }); } }));
});

test('勲章: 連続日数、合計距離、雨の日', () => {
  const w = (day, meters, code = 0) => ({ date: new Date(2026, 1, day, 9).toISOString(), meters, weather: { code } });
  const got = (list) => c.medals(list).filter((m) => m.got).map((m) => m.name);
  assert.deepEqual(got([]), []);
  assert.deepEqual(got([w(1, 1000), w(2, 1000), w(4, 1000)]), ['はじめの一歩']);
  assert.deepEqual(got([w(3, 5000), w(1, 3000, 61), w(2, 3000), w(2, 100)]), ['はじめの一歩', '三日の誓い', '遠征の証', '十キロの旅人', '雨を恐れぬ者']);
  assert.ok(got([w(27, 100), { ...w(1, 100), date: new Date(2026, 2, 1, 9).toISOString() }, w(28, 100)]).includes('三日の誓い')); // 月をまたぐ
});

// ゆっくり流れるずれ、細かいふらつき、ときどきの飛びを混ぜて歩く
function noisyWalk(real, seed, course, fixed) {
  let x = seed * 9301 + 7, dx = 0, dy = 0, s = null, top = 0, meters = 0, sum = 0, worst = 0;
  const r = () => { x = (x * 16807) % 2147483647; return x / 2147483647; }, n = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  const track = [];
  real.forEach((p, i) => {
    dx = dx * 0.96 + n() * 2; dy = dy * 0.96 + n() * 2;
    const far = r() < 0.02 ? 90 : 0;
    let f = { ...c.offset(c.offset(p, 90, dx + n() * 2 + far), 0, dy + n() * 2), accuracy: 12, t: i * 1000 };
    if (fixed) {
      s = c.steady(s, f);
      if (s.jump) return;
      f = { ...f, lat: s.lat, lng: s.lng };
      const at = c.progress(course, f, top);
      if (at.off < 40) top = Math.max(top, at.done);
      Object.assign(f, c.snap(at, s, f.accuracy));
    }
    meters += c.addFix(track, f, fixed ? c.minMove(f.accuracy) : undefined);
    const e = c.dist(f, p);
    sum += e; worst = Math.max(worst, e);
  });
  return { mean: sum / real.length, worst, meters };
}
test('現在地の補正: コースの上では近づき、外れた道には引き寄せない', () => {
  const S = { lat: 35.64, lng: 139.65 }, box = [S];
  [[90, 300], [0, 200], [270, 300], [180, 200]].forEach(([b, m]) => box.push(c.offset(box.at(-1), b, m)));
  const real = c.resample(box, 1.3);
  const all = { raw: [0, 0, 0], fix: [0, 0, 0] };
  for (let seed = 1; seed <= 20; seed++) for (const k of ['raw', 'fix']) {
    const w = noisyWalk(real, seed, box, k === 'fix');
    [w.mean, w.worst, Math.abs(w.meters - 1000)].forEach((v, i) => { all[k][i] += v / 20; });
  }
  console.log('平均のずれ・最大のずれ・距離の誤差(m)', all.raw.map(Math.round), '→', all.fix.map(Math.round));
  assert.ok(all.fix[0] < all.raw[0] * 0.85 && all.fix[1] < all.raw[1] * 0.5 && all.fix[2] < 60);
  // 60m 離れた平行な道と、直角にそれる道では、道の上に合わせない
  const away = (from, dir) => {
    let s = null, hits = 0;
    for (let i = 0; i < 100; i++) {
      const f = { ...c.offset(from, dir, i * 1.3), accuracy: 12, t: i * 1000 };
      s = c.steady(s, f);
      const at = c.progress([S, box[1]], s, 0);
      if (c.snap(at, s, 12) && at.off > 16) hits++;
    }
    return hits;
  };
  assert.equal(away(c.offset(S, 180, 60), 90), 0);
  assert.equal(away(c.offset(S, 90, 150), 0), 0);
  // 本当に離れた場所へ動いたときは、少し待って追いつく
  let s = null;
  for (let i = 0; i < 12; i++) s = c.steady(s, { ...c.offset(S, 90, i < 5 ? 0 : 300), accuracy: 10, t: i * 1000 });
  near(c.dist(S, s), 300, 5);
});

test('出発地点: 何度か測った値をまとめ、遠い道には動かさない', () => {
  const S = { lat: 35.64, lng: 139.65 }, at = (dir, m, accuracy) => ({ ...c.offset(S, dir, m), accuracy });
  const b = c.bestFix([at(0, 70, 65), at(90, 8, 10), at(270, 8, 10), at(180, 90, 11)]);
  near(c.dist(b, S), 0, 1);
  assert.equal(b.accuracy, 10);
  near(c.dist(c.bestFix([at(90, 5, 30)]), S), 5, 0.1);
  assert.ok(c.nearRoad(at(0, 0, 10), c.offset(S, 0, 14)));
  assert.ok(!c.nearRoad(at(0, 0, 10), c.offset(S, 0, 20)));
  assert.ok(!c.nearRoad(at(0, 0, 90), c.offset(S, 0, 60)));
});
