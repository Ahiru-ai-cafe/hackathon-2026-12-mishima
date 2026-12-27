import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { drawPage } from '../js/art.js';
import { ARCS, kanji, makePage } from '../js/story.js';
import { SCENES } from '../js/scenes.js';
import { cleanWalks, numberPages } from '../js/core.js';

const walk = (o = {}) => ({ id: 'a', no: 1, date: '2026-12-27T00:00:00Z', minutes: 29, meters: 2330, kcal: 107, name: '北西まわり', memo: '', track: [], weather: { code: 0, temp: 5 }, ...o });

test('漢数字', () => {
  assert.deepEqual([0, 10, 29, 107, 1000, 2.3, 10.5].map(kanji), ['〇', '十', '二十九', '百七', '千', '二・三', '十・五']);
});
test('実際の距離・時間・方角・メモが話に入る', () => {
  const t = makePage(walk({ memo: '梅が咲いた', place: '上野駅', up: 6, days: 4 })).text.join('');
  for (const s of ['上野駅から、北西まわりの道を二・三キロ、二十九分', '梅が咲いた', 'レベル六', '四日続けて']) assert.ok(t.includes(s), s);
});
test('同じ記録からは同じ話', () => assert.deepEqual(makePage(walk()), makePage(walk())));
test('天気が無ければ作り話をしない', () => {
  const p = makePage(walk({ weather: null }));
  assert.equal(p.weather, '記録なし');
  assert.doesNotMatch(p.text[0], /晴|雨|雪|霧|雷|空/);
});
test('話は順に進み、最後まで行くと最初の章に戻る', () => {
  assert.ok(ARCS.every((a) => a.pages.length === 6));
  assert.equal(makePage(walk({ no: 7 })).arc, ARCS[1].name);
  assert.equal(makePage(walk({ no: 31 })).arc, ARCS[0].name);
});
test('番号は日付順に続きから付き、保存しても残る', () => {
  const w = numberPages([walk({ no: 0, id: 'b', date: '2026-12-26T00:00:00.000Z' }), walk({ no: 0, id: 'c', date: '2026-12-25T00:00:00.000Z' }), walk({ no: 4 })]);
  assert.deepEqual(w.map((x) => x.no), [6, 5, 4]);
  assert.deepEqual(cleanWalks(JSON.parse(JSON.stringify(w))).map((x) => [x.no, x.weather.temp]), [[6, 5], [5, 5], [4, 5]]);
});

// 保存済みの記録の話が、アプリの更新で変わらないようにする。文章をわざと直したときだけ、この値を更新する
test('60話分の文章が変わっていない', () => {
  const h = createHash('sha256');
  for (let no = 1; no <= 60; no++) h.update(JSON.stringify(makePage({ id: `t${no}`, no, date: '2026-12-27T03:00:00', minutes: 30, meters: 2400, name: '北西まわり', memo: 'め', place: '', up: no % 3, days: no % 5, track: [], weather: { code: [0, 3, 61, 73][no % 4], temp: no } }).text));
  assert.equal(h.digest('hex'), '5ef6001911cba2796827cd9707b03ae8790040de9df69a595e113c3913b280f5');
});
test('30話すべてに違う場面が、どの天気でも描かれる', () => {
  assert.deepEqual(SCENES.map((a) => a.length), ARCS.map((a) => a.pages.length));
  let log;
  globalThis.Path2D = class { constructor(d) { assert.doesNotMatch(d, /NaN|undefined|Infinity/); log.push(d); } };
  const grad = { addColorStop: (_, c) => assert.match(c, /^#[0-9a-f]{3,8}$/i) };
  const ctx = () => new Proxy({}, {
    get: (o, k) => o[k] ?? (/Gradient$/.test(k) ? () => grad : (...a) => { assert.ok(a.every((v) => typeof v !== 'number' || Number.isFinite(v)), k); }),
    set: (o, k, v) => { assert.notEqual(v, undefined, k); o[k] = v; return true; },
  });
  const canvas = { getContext: ctx, ownerDocument: { createElement: () => ({ getContext: ctx }) } };
  for (const code of [0, 2, 3, 45, 61, 73, 95]) {
    const seen = new Set();
    for (let no = 1; no <= 30; no++) {
      log = [];
      const w = walk({ no, weather: { code, temp: 10 } });
      drawPage(canvas, w, makePage(w));
      seen.add(log.join());
    }
    assert.equal(seen.size, 30);
  }
});

test('目的地まで歩いた日の書き出し', () => {
  assert.match(makePage(walk({ name: '東への遠回り・北側' })).text[0], /東へ向かう道を/);
  assert.match(makePage(walk({ name: '南西への最短' })).text[0], /南西へ向かう道を/);
});
