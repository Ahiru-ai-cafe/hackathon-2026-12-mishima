import test from 'node:test';
import assert from 'node:assert/strict';
import { walkAdvice, codeLabel, hourLabel } from '../js/weather.js';

const H = 3600000, now = 1800000000000 + H / 2; // 毎時30分
const hour = (n, o = {}) => ({ t: 1800000000000 + n * H, temp: 15, feels: 15, prob: 0, mm: 0, code: 1, ...o });
const base = (hours, o = {}) => ({ temp: 15, feels: 15, wind: 2, code: 1, rain: 0, sunsets: [], offset: 32400, hours, ...o });

test('穏やかな天気', () => {
  assert.deepEqual(walkAdvice(base([hour(0), hour(1)]), 20, now).tips, ['歩きやすい天気です。']);
});
test('散歩と重なる時間の雨だけを見る', () => {
  const hours = [hour(0, { prob: 90 }), hour(1), hour(2, { prob: 80 })];
  assert.equal(walkAdvice(base(hours), 20, now).prob, 0);
  const a = walkAdvice(base(hours), 60, now);
  assert.equal(a.prob, 80);
  assert.match(a.tips[0], /傘/);
});
test('暑さ・寒さ・日没・雷', () => {
  const t = (o) => walkAdvice(base([hour(1)], o), 20, now).tips.join('');
  assert.match(t({ feels: 33 }), /暑さ/);
  assert.match(t({ feels: 0 }), /寒い/);
  assert.match(t({ sunsets: [now + 600000] }), /日が沈み/);
  assert.match(t({ code: 95 }), /雷雨/);
});
test('表示用の文字', () => {
  assert.equal(codeLabel(61), '雨');
  assert.equal(hourLabel(Date.UTC(2026, 0, 1, 0), 32400), '9時');
});
