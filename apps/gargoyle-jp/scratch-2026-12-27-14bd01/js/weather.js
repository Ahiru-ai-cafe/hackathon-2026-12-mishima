// 出発地点の天気(Open-Meteo、キー不要)。座標は約1km単位に丸めて送る
const HOUR = 3600000;

export function codeLabel(c) {
  if (c === 0) return '快晴';
  if (c === 1) return '晴れ';
  if (c === 2) return '晴れ時々くもり';
  if (c === 3) return 'くもり';
  if (c <= 48) return '霧';
  if (c <= 57) return '霧雨';
  if (c <= 67) return c === 65 ? '強い雨' : '雨';
  if (c <= 77) return '雪';
  if (c <= 82) return c === 82 ? '激しいにわか雨' : 'にわか雨';
  if (c <= 86) return 'にわか雪';
  return '雷雨';
}

export function parseWeather(j) {
  const h = j.hourly;
  return {
    temp: j.current.temperature_2m, feels: j.current.apparent_temperature,
    wind: j.current.wind_speed_10m, code: j.current.weather_code, rain: j.current.precipitation,
    sunsets: j.daily.sunset.map((t) => t * 1000),
    offset: j.utc_offset_seconds,
    hours: h.time.map((t, i) => ({
      t: t * 1000, temp: h.temperature_2m[i], feels: h.apparent_temperature[i],
      prob: h.precipitation_probability[i] ?? 0, mm: h.precipitation[i] ?? 0, code: h.weather_code[i],
    })),
  };
}

export async function fetchWeather(p) {
  const q = new URLSearchParams({
    latitude: p.lat.toFixed(2), longitude: p.lng.toFixed(2), timezone: 'auto', timeformat: 'unixtime',
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code',
    daily: 'sunset', forecast_hours: '12', forecast_days: '2', wind_speed_unit: 'ms',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`weather ${res.status}`);
  return parseWeather(await res.json());
}

// 今から minutes 分歩くときの見込みと注意
export function walkAdvice(w, minutes, now = Date.now()) {
  const end = now + minutes * 60000;
  // 降水の値は「その時刻までの1時間」のものなので、散歩と重なる時間を選ぶ
  const span = w.hours.filter((h) => h.t > now && h.t - HOUR < end);
  const prob = Math.max(0, ...span.map((h) => h.prob));
  const mm = Math.max(w.rain, ...span.map((h) => h.mm));
  const temps = [w.temp, ...span.map((h) => h.temp)];
  const feels = [w.feels, ...span.map((h) => h.feels)];
  const tips = [];
  if (w.code >= 95 || span.some((h) => h.code >= 95)) tips.push('雷雨のおそれがあります。時間をずらしましょう。');
  else if (w.rain > 0) tips.push('今、雨か雪が降っています。');
  else if (prob >= 50 || mm >= 0.5) tips.push('途中で降りそうです。傘があると安心です。');
  else if (prob >= 30) tips.push('降るかもしれません。折りたたみ傘があると安心です。');
  if (Math.max(...feels) >= 31) tips.push('暑さに注意し、水分を持って出ましょう。');
  if (Math.min(...feels) <= 3) tips.push('体感がかなり寒いので、暖かくして出ましょう。');
  if (w.wind >= 10) tips.push('風が強めです。');
  if (w.sunsets.some((s) => s > now && s < end)) tips.push('途中で日が沈みます。ライトがあると安心です。');
  if (!tips.length) tips.push('歩きやすい天気です。');
  return { prob, low: Math.min(...temps), high: Math.max(...temps), tips };
}

// 出発地点の時刻で「15時」のように表す
export const hourLabel = (t, offset) => `${new Date(t + offset * 1000).getUTCHours()}時`;
