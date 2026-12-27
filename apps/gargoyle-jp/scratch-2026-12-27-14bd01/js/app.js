import * as C from './core.js';
import { createGoogle, createOsm } from './maps.js';
import { fetchWeather, walkAdvice, codeLabel, hourLabel } from './weather.js';
import { makePage, ARCS } from './story.js';
import { drawPage } from './art.js';
import { banner, drawGuide, drawHero, drawStage, growBar, speak } from './game.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch {
    notice('この端末に保存できませんでした。ブラウザの空き容量や保存の設定を確認してください。');
    return false;
  }
};

const cfg = {
  weight: 60, height: 165, daily: 30, start: null, startLabel: '',
  startAuto: false, kind: 'min', goal: {}, pace: 'normal', shape: 'loop', dest: null, destLabel: '', tap: 'dest', metric: 'minutes', steady: true,
  ...load('sanpo.cfg', {}),
};
cfg.goal = { min: 30, kcal: 100, km: 2.5, steps: 4000, ...cfg.goal };
let walks = C.numberPages(C.cleanWalks(load('sanpo.walks', [])));
let walk = load('sanpo.active', null); // 散歩中のデータ。再読み込みしても続きから
let courses = [], selected = 0, turn = 0, job = 0, picked = false, ready = false, map = null, pending = null;

const RANGE = {
  min: { min: 10, max: 180, step: 5, unit: '分' },
  kcal: { min: 30, max: 800, step: 10, unit: 'kcal' },
  km: { min: 0.5, max: 15, step: 0.5, unit: 'km' },
  steps: { min: 1000, max: 20000, step: 500, unit: '歩' },
};
const kmh = () => C.PACES[cfg.pace].kmh;
const fmtKm = (m) => (m / 1000).toFixed(m < 10000 ? 2 : 1);
const saveCfg = () => save('sanpo.cfg', cfg);

function notice(text) {
  $('notice').textContent = text ?? '';
  $('notice').hidden = !text;
}

// ---- レベル ----
function renderStatus() {
  const s = C.levelInfo(walks);
  $('lv').textContent = `Lv ${s.level}`;
  $('rank').textContent = s.rank;
  $('exp-bar').style.width = `${s.ratio * 100}%`;
  $('exp').textContent = `あと${s.left.toLocaleString()}`;
  const hour = new Date().getHours(), scene = `${hour}/${weather?.code ?? 0}`;
  if (sceneShown !== scene) drawStage($('stage'), hour, weather?.code);
  sceneShown = scene;
  talk();
  renderSide(s);
  return s;
}

// 案内人のセリフ。今やることを1つだけ伝える
let sceneShown = '';
['stage-hero', 'walk-hero', 'r-hero'].forEach((id) => drawHero($(id)));
drawGuide($('guide-face'));
function talk() {
  const left = Math.ceil(cfg.daily - C.daily(walks, 1).at(-1).minutes), n = C.streak(walks);
  speak($('say'), $('suggest').disabled ? '道を調べているよ。少しだけ待っていてね。'
    : courses.length ? `クエストが${courses.length}つ見つかったよ。気に入った依頼書を選んでね。`
      : left <= 0 ? `今日の目標は達成だね。おつかれさま!${n > 1 ? `${n}日続いているよ。` : ''}`
        : !cfg.start ? 'ようこそ、旅人さん。まずは「現在地から出発する」を押してね。'
          : cfg.shape === 'to' && !cfg.dest ? 'どこまで行く? 駅名を入れるか、地図をタップして教えてね。'
            : `${n > 1 ? `${n}日続いているね。` : ''}今日の目標まであと${left}分。クエストを探しに行こう!`);
}

// ---- PC画面の右下 ----
const wide = matchMedia('(min-width: 801px)');
wide.addEventListener('change', () => renderStatus());
let calShift = 0, artShown = null; // 今月から何か月ずらすか、描いてある挿絵の記録ID
function openStory(id) {
  openPage = id;
  show('book');
  $('panel').scrollTop = 0;
}
function renderSide(s) {
  if (!wide.matches) return;
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + calShift, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  $('cal-title').textContent = `${first.getFullYear()}年${first.getMonth() + 1}月`;
  $('cal-next').disabled = calShift >= 0;
  const blanks = '<i></i>'.repeat((first.getDay() + 6) % 7);
  $('cal').innerHTML = [...'月火水木金土日'].map((d) => `<b>${d}</b>`).join('') + blanks
    + C.daily(walks, last.getDate(), last).map((d) => {
      const n = d.date.getDate(), today = d.key === C.dayKey(now) ? ' today' : '';
      if (!d.count) return `<span class="day${today}">${n}</span>`;
      const met = d.minutes >= cfg.daily;
      return `<button class="day walked${met ? ' met' : ''}${today}" data-day="${d.key}" title="${Math.round(d.minutes)}分、${d.km.toFixed(1)}km" aria-label="${n}日 ${Math.round(d.minutes)}分${met ? ' 目標達成' : ''} 話を開く">${n}</button>`;
    }).join('');

  const w = walks.reduce((a, b) => (!a || b.no > a.no ? b : a), null);
  $('latest').hidden = !w;
  $('latest-empty').hidden = !!w;
  if (w && artShown !== w.id) {
    const p = makePage(w);
    drawPage($('latest-art'), w, p);
    $('latest-title').textContent = `第${p.no}話 ${p.title}`;
    $('latest').onclick = () => openStory(w.id);
  }
  artShown = w?.id ?? null;

  const meters = walks.reduce((a, b) => a + b.meters, 0), next = C.nextRank(s.level);
  $('f-km').innerHTML = `${(meters / 1000).toFixed(1)}<small>km</small>`;
  $('f-steps').innerHTML = `${C.stepsFor(meters, cfg.height).toLocaleString()}<small>歩</small>`;
  $('f-count').innerHTML = `${walks.length}<small>回</small>`;
  $('f-rank').textContent = next ? `レベル${next.level}で「${next.rank}」になれます。` : '最高の称号です。';
}
$('cal-prev').onclick = () => { calShift--; renderStatus(); };
$('cal-next').onclick = () => { calShift++; renderStatus(); };
$('cal').onclick = (e) => {
  const day = e.target.closest('button')?.dataset.day;
  if (day) openStory(walks.filter((w) => C.dayKey(w.date) === day).sort((a, b) => b.no - a.no)[0].id);
};

// ---- タブ ----
const TABS = ['plan', 'log', 'book', 'set'];
function show(tab) {
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === tab));
    $(t).hidden = t !== tab || (t === 'plan' && !!walk);
  }
  $('walk').hidden = tab !== 'plan' || !walk;
  $('status').hidden = tab === 'set' || tab === 'book' || (tab === 'plan' && !!walk);
  if (tab === 'log') renderLog();
  if (tab === 'book') renderBook();
  notice();
}
TABS.forEach((t) => { $(`tab-${t}`).onclick = () => { show(t); $('panel').scrollTop = 0; }; });

// ---- 出発地点と目標 ----
const HERE = $('here').textContent;
let hereAt = '', onRoad = false; // 現在地を測った時刻(開き直すと空に戻る)と、道の上に合わせたかどうか
// auto: 現在地から決めた出発地点。次に開いたとき、今いる場所に合わせ直す
function setStart(p, label, auto = false) {
  cfg.startAuto = auto;
  cfg.start = { lat: p.lat, lng: p.lng };
  cfg.startLabel = label;
  saveCfg();
  map?.setStart(p);
  clearCourses();
  renderStart();
  loadWeather();
}
function renderStart() {
  const now = cfg.start && cfg.startAuto && hereAt; // 今回開いてから測った現在地か
  if (!$('here').disabled) $('here').textContent = now ? '✓ 現在地から出発します' : HERE;
  $('here').classList.toggle('set', !!now);
  $('start-label').classList.toggle('set', !!cfg.start && (!cfg.startAuto || !!now));
  $('start-label').textContent = !cfg.start ? 'まだ決まっていません。上のボタンを押すか、地図をタップして決めます。'
    : now ? `${hereAt}に測りました。${cfg.startLabel.replace(/^現在地\(|\)$/g, '')}${onRoad ? '、近くの道に合わせました' : ''}。違うときは、地図の黒い丸を動かして直せます。`
      : cfg.startAuto ? '前に測った場所のままです。上のボタンを押すと、今いる場所に合わせます。'
        : `出発地点: ${cfg.startLabel}`;
  const to = cfg.shape === 'to';
  $('dest-win').hidden = !to;
  $('dest-label').classList.toggle('set', !!cfg.dest);
  $('dest-label').textContent = cfg.dest ? `目的地: ${cfg.destLabel}` : 'まだ決まっていません。';
  map?.setGoal(to ? cfg.dest : null);
  talk();
}
function setDest(p, label) {
  cfg.dest = { lat: p.lat, lng: p.lng };
  cfg.destLabel = label;
  saveCfg();
  clearCourses();
  renderStart();
  if (cfg.start) map?.fit([cfg.start, cfg.dest]);
  else map?.center(p);
}
function clearCourses() {
  job++;
  courses = [];
  $('suggest').disabled = false;
  $('suggest').textContent = 'クエストを探す';
  renderCourses();
}

const DENIED = '位置情報が許可されていません。スマホの設定で、このアプリ(またはブラウザ)の位置情報を許可してから、もう一度押してください。地図をタップしても決められます。';
function locate() {
  const get = (opt) => new Promise((ok, ng) => navigator.geolocation.getCurrentPosition(ok, ng, opt));
  if (!navigator.geolocation) return Promise.reject(new Error('このブラウザでは現在地を使えません。地図をタップするか、住所で探してください。'));
  const read = (g) => ({ lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy });
  // 測り始めは誤差が大きいので、最大6秒まで何度か測り、よい値どうしをまとめる
  const refine = (first) => (!cfg.steady ? first : new Promise((ok) => {
    const list = [first];
    const end = () => { clearTimeout(timer); navigator.geolocation.clearWatch(id); ok(C.bestFix(list)); };
    const timer = setTimeout(end, 6000);
    const id = navigator.geolocation.watchPosition((g) => {
      list.push(read(g));
      if (list.length >= 4 && Math.min(...list.map((f) => f.accuracy)) <= 12) end();
    }, () => {}, { enableHighAccuracy: true, maximumAge: 0 });
  }));
  // 近くに歩ける道があれば、その上に合わせる。調べるのに時間がかかるときは待たない
  const toRoad = async (p) => {
    if (!cfg.steady || !map || p.accuracy > 100) return p;
    const road = await Promise.race([map.nearest(p), new Promise((r) => setTimeout(r, 4000, null))]);
    return road && C.nearRoad(p, road) ? { ...p, ...road, road: true } : p;
  };
  return get({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 })
    // 屋内などでGPSが届かないときは、Wi-Fiなどのおおまかな位置で決める
    .catch((e) => { if (e.code === 1) throw e; return get({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }); })
    .then((g) => refine(read(g)), (e) => { throw new Error(e.code === 1 ? DENIED : '現在地を取得できませんでした。空の見える場所でもう一度押すか、地図をタップして決めてください。'); })
    .then(toRoad);
}
function startHere(p) {
  const m = Math.round(p.accuracy), d = new Date();
  if (m > 1000) { // 町の単位でしか分からないので、出発地点にはしない
    if (!cfg.start) map?.center(p);
    notice('おおまかな場所しか分からず、出発地点を決められませんでした。スマホの設定で、このアプリ(またはブラウザ)の「正確な位置情報」をオンにしてから、もう一度押してください。地図をタップしても決められます。');
    return;
  }
  hereAt = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  onRoad = !!p.road;
  setStart(p, `現在地(誤差 約${m}m)`, true);
  map?.follow(p, true);
  if (m > 50) notice(`現在地が約${m}mずれているかもしれません。違っていたら、地図の黒い丸を正しい場所へ動かしてください。`);
}

async function busy(btn, fn) {
  btn.disabled = true;
  notice();
  try { await fn(); } catch (e) { notice(e.message); } finally { btn.disabled = false; }
}
async function useHere() {
  const btn = $('here');
  btn.textContent = '現在地を調べています…';
  btn.classList.remove('set', 'flash');
  btn.classList.add('wait');
  try {
    const before = cfg.start, p = await locate();
    if (cfg.start !== before) return; // 測っている間に地図で決めたら、そちらを使う
    startHere(p);
    btn.classList.add('flash');
  } finally { btn.classList.remove('wait'); }
}
// 測り終えてボタンが押せる状態に戻ってから、文字と色を決め直す
const pressHere = async () => { await busy($('here'), useHere); renderStart(); };
$('here').onclick = pressHere;
function searchBox(form, input, found) {
  $(form).onsubmit = (e) => {
    e.preventDefault();
    const q = $(input).value.trim();
    if (!q || !map) return;
    busy($(form).querySelector('button'), async () => {
      const r = await map.geocode(q);
      if (!r) throw new Error(`「${q}」は見つかりませんでした。町名や駅名だけで試してください。`);
      found(r);
    });
  };
}
searchBox('search', 'q', (r) => { setStart(r, r.label); map.center(r); });
searchBox('dest-search', 'dest-q', (r) => setDest(r, r.label));

function segment(id, onChange) {
  const paint = () => $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === cfg[id])));
  $(id).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    cfg[id] = b.dataset.v;
    saveCfg();
    paint();
    onChange();
  };
  paint();
}
segment('kind', () => { setRange(); clearCourses(); });
segment('pace', () => { renderGoal(); clearCourses(); });
segment('shape', () => { clearCourses(); renderStart(); });
segment('tap', () => {});
segment('metric', renderLog);

function setRange() {
  const r = RANGE[cfg.kind];
  Object.assign($('goal'), { min: r.min, max: r.max, step: r.step });
  $('goal').value = cfg.goal[cfg.kind];
  renderGoal();
}
const target = () => C.targetMeters(cfg.kind, cfg.goal[cfg.kind], kmh(), cfg);
function renderGoal() {
  const { unit } = RANGE[cfg.kind];
  $('goal-num').innerHTML = `${cfg.goal[cfg.kind].toLocaleString()}<small>${unit}</small>`;
  const e = C.estimate(target(), kmh(), cfg);
  const parts = { km: `約${fmtKm(e.meters)}km`, min: `約${Math.round(e.minutes)}分`, kcal: `約${Math.round(e.kcal)}kcal`, steps: `約${e.steps.toLocaleString()}歩` };
  delete parts[cfg.kind];
  $('goal-sub').textContent = Object.values(parts).join('、');
  if (ready) renderWeather();
}
$('goal').oninput = (e) => {
  cfg.goal[cfg.kind] = Number(e.target.value);
  renderGoal();
  if (courses.length || $('suggest').disabled) clearCourses();
};
$('goal').onchange = saveCfg;

// ---- コース提案 ----
$('suggest').onclick = async () => {
  if (!map || $('here').disabled) return;
  if (cfg.shape === 'to' && !cfg.dest) return notice('先に目的地を決めてください。住所や駅名で探すか、地図をタップして選べます。');
  if (!cfg.start) await pressHere(); // 決めていなければ、現在地から始める
  if (!cfg.start) return;
  if (cfg.shape === 'to') {
    const d = C.dist(cfg.start, cfg.dest);
    if (d < 60) return notice('目的地が出発地点に近すぎます。もう少し離れた場所を選んでください。');
    if (d > 25000) return notice(`目的地まで直線で約${Math.round(d / 1000)}kmあります。25km以内の場所を選んでください。`);
  }
  notice();
  const id = ++job, btn = $('suggest'), t = target();
  courses = [];
  selected = 0;
  picked = false;
  renderCourses();
  btn.disabled = true;
  talk();
  const base = turn++ * 40 + new Date().getDate() * 47; // 日によって、押すたびに、向きを変える
  let error = null;
  const to = cfg.shape === 'to', skew = [0, 0.2, -0.2][turn % 3];
  let direct = null; // 目的地までの最短の道
  const search = (i) => {
    if (!to) return C.findCourse({ start: cfg.start, bearing: (base + i * 120) % 360, target: t, shape: cfg.shape, route: map.route });
    return C.findWay({ start: cfg.start, dest: cfg.dest, target: t, side: [0, 1, -1][i], skew, ratio: direct ? direct.meters / C.dist(cfg.start, cfg.dest) : undefined, route: map.route });
  };
  for (let i = 0; i < 3; i++) {
    if (to && i && direct && t < direct.meters * 1.12) break; // 最短でも目標に届くなら、遠回りはしない
    btn.textContent = `道を探しています(${i + 1}/3)`;
    try {
      const c = await search(i);
      if (id !== job) return;
      if (c) {
        const dir = C.dirName(c.bearing);
        if (to && !i) direct = c;
        c.name = c.shape === 'loop' ? `${dir}まわり` : c.shape === 'back' ? `${dir}へ往復`
          : c.side ? `${dir}への遠回り・${C.dirName(c.bearing + 90 * c.side)}側` : `${dir}への最短`;
        courses.push(c);
        renderCourses();
        if (courses.length === 1) map.fit(c.path);
      }
    } catch (e) {
      if (id !== job) return;
      error = e;
      if (e.fatal) break;
    }
  }
  // 目標に近く、同じ道を通らないものを上に
  const now = courses[selected];
  courses.sort((a, b) => a.score - b.score);
  selected = picked ? Math.max(0, courses.indexOf(now)) : 0; // 探している間に選んだものは変えない
  btn.disabled = false;
  btn.textContent = courses.length ? '別のクエストを探す' : 'クエストを探す';
  renderCourses();
  if (courses.length) map.fit(courses.flatMap((c) => c.path));
  if (courses.length && !picked && !$('plan').hidden) $('courses').scrollIntoView({ behavior: 'smooth' });
  if (error?.fatal) notice(error.message);
  else if (!courses.length) notice(to ? '目的地まで歩ける道が見つかりませんでした。近くの別の場所を選んでください。' : '目標に合うコースが見つかりませんでした。距離や出発地点を変えるか、もう一度お試しください。');
  else if (direct && t < direct.meters * 0.93) notice(`いちばん短い道でも約${Math.round(C.estimate(direct.meters, kmh(), cfg).minutes)}分かかり、今日の目標より長くなります。`);
};

function shapeSvg(path) {
  const k = Math.cos((path[0].lat * Math.PI) / 180);
  const pts = C.resample(path, Math.max(10, C.pathLength(path) / 90)).map((p) => [p.lng * k, -p.lat]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const s = 52 / Math.max(w, h, 1e-9);
  const f = ([x, y]) => [((x - x0) * s + (64 - w * s) / 2).toFixed(1), ((y - y0) * s + (64 - h * s) / 2).toFixed(1)];
  const [cx, cy] = f(pts[0]);
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M${pts.map((p) => f(p).join(' ')).join('L')}"/><circle cx="${cx}" cy="${cy}" r="5"/></svg>`;
}

function renderCourses() {
  $('courses').innerHTML = courses.map((c, i) => {
    const e = C.estimate(c.meters, kmh(), cfg);
    const note = c.shape !== 'back' && c.overlap > 0.25 ? `<span>${Math.round(c.overlap * 100)}%は同じ道を通ります</span>` : '';
    const stars = 1 + [20, 40, 70, 110].filter((m) => e.minutes > m).length; // 長いほど星が増える
    return `<button class="course" data-i="${i}" aria-pressed="${i === selected}">${shapeSvg(c.path)}<div><b>${c.name}</b>
      <span class="stars" role="img" aria-label="難しさ 5段階の${stars}">${'★'.repeat(stars)}<i>${'★'.repeat(5 - stars)}</i></span>
      <span class="time"><strong>${Math.round(e.minutes)}</strong>分 <strong>${fmtKm(c.meters)}</strong>km</span>
      <span>約${e.steps.toLocaleString()}歩、${Math.round(e.kcal)}kcal</span>${note}
      <span class="reward">報酬 経験値 約${Math.round(e.kcal)}</span></div></button>`;
  }).join('');
  $('course-actions').hidden = !courses.length;
  talk();
  if (courses.length) $('gmaps').href = C.googleMapsUrl(courses[selected]);
  map?.drawCourses(courses, selected);
}
$('courses').onclick = (e) => {
  const b = e.target.closest('.course');
  if (!b) return;
  selected = Number(b.dataset.i);
  picked = true;
  renderCourses();
  $('courses').children[selected].focus();
  map.fit(courses[selected].path);
};

// ---- 散歩中 ----
let watchId = null, ticker = null, wake = null, smooth = null; // smooth: ずれをならすための、直前までの動き
const elapsed = () => (walk.pausedAt ?? Date.now()) - walk.startedAt - walk.pausedMs;
let here = null, dir = null, following = true; // 今いる場所、進む向き、地図を追従させるか
const keepWalk = () => save('sanpo.active', walk);

// 冒険の書に書く地名と空模様。長い住所は書かない
const placeName = () => (cfg.startLabel.length > 12 || /選んだ場所$|^現在地/.test(cfg.startLabel) ? '' : cfg.startLabel);
const skyNow = () => (weather ? { code: weather.code, temp: weather.temp } : null);

$('go').onclick = () => {
  navigator.storage?.persist?.().catch(() => {}); // 記録が自動で消されにくくなるよう頼む
  const c = courses[selected];
  job++;
  walk = {
    startedAt: Date.now(), pausedMs: 0, pausedAt: null, meters: 0, track: [], gap: false,
    course: { name: c.name, path: c.path, meters: c.meters, shape: c.shape }, kmh: kmh(),
    place: placeName(), weather: skyNow(),
  };
  keepWalk();
  beginWalk();
  $('panel').scrollTop = 0;
  banner('冒険のはじまり!');
};

// 曲がり角の案内
const TURN = {
  right: ['右へ曲がる', 'M-7 11V-1Q-7-5-3-5H9M4-10L9-5L4 0'], left: ['左へ曲がる', 'M7 11V-1Q7-5 3-5H-9M-4-10L-9-5L-4 0'],
  'slight-right': ['ななめ右へ', 'M-5 11V3L7-9M-1-9H7V-1'], 'slight-left': ['ななめ左へ', 'M5 11V3L-7-9M1-9H-7V-1'],
  back: ['来た道を戻る', 'M7 11V-3Q7-9 1-9T-5-3V7M-10 2L-5 7L0 2'],
};
let turns = [], turnAt = null; // コースの曲がり角と、地図に目印を出している角
function renderTurn(off) {
  const t = walk && here && !off ? C.nextTurn(turns, walk.done ?? 0) : null;
  $('turn').hidden = !t;
  if ((t?.at ?? null) !== turnAt) {
    turnAt = t?.at ?? null;
    map?.setTurn(t?.p ?? null, t?.out);
  }
  if (!t) return;
  const [text, d] = TURN[t.kind];
  $('turn-icon').setAttribute('d', d);
  $('turn-dist').textContent = t.left < 15 ? 'ここで' : `約${Math.max(10, Math.round(t.left / 10) * 10)}m先`;
  $('turn-text').textContent = text;
  $('turn-then').textContent = t.then ? `続けて${TURN[t.then][0]}` : '';
  $('turn').classList.toggle('near', t.left < 15);
}

// 地図の上に出す、曲がり角、残り距離、追従ボタン
function renderGuide() {
  document.body.classList.toggle('walking', !!walk);
  $('guide').hidden = !walk;
  if (!walk) return renderTurn();
  $('follow').hidden = following || !here;
  const left = Math.max(0, walk.course.meters - (walk.done ?? 0)), off = here && walk.off > Math.max(40, here.accuracy);
  $('left').textContent = !here ? '現在地を探しています'
    : off ? `道から約${Math.round(walk.off / 10) * 10}m離れています`
      : left < 30 ? (walk.course.shape === 'to' ? '目的地に着きました' : '旅立ちの地に戻りました') : `のこり約${fmtKm(left)}km`;
  $('left').classList.toggle('off', !!off);
  renderTurn(off);
}
function onFix(fix, moving) {
  const near = !here;
  if (moving !== null) dir = moving;
  else if (!here) dir = null;
  else if (C.dist(here, fix) > Math.max(5, fix.accuracy * 0.3)) dir = C.heading(here, fix);
  else fix = { ...here, accuracy: fix.accuracy }; // 立ち止まっている間の細かいぶれは無視する
  here = fix;
  map?.setMe(here, dir);
  if (following) map?.follow(here, near);
}
$('follow').onclick = () => { following = true; map?.follow(here, true); renderGuide(); };

function beginWalk() {
  here = dir = turnAt = null;
  following = true;
  turns = C.findTurns(walk.course.path);
  show('plan');
  map?.drawCourses([walk.course], 0);
  map?.drawTrack(walk.track);
  map?.fit(walk.course.path, true);
  $('walk-name').textContent = `${walk.course.name}(${fmtKm(walk.course.meters)}km)`;
  $('pause').textContent = walk.pausedAt ? '再開' : '一時停止';
  $('gps').textContent = '現在地を探しています。';
  renderGuide();
  if (!walk.pausedAt) startGps();
  clearInterval(ticker);
  ticker = setInterval(renderWalk, 1000);
  renderWalk();
}

function startGps() {
  stopGps();
  smooth = null;
  navigator.wakeLock?.request('screen').then((w) => { if (walk && !walk.pausedAt) wake = w; else w.release(); }).catch(() => {});
  if (!navigator.geolocation) { $('gps').textContent = '現在地を使えないため、時間だけを計ります。'; return; }
  watchId = navigator.geolocation.watchPosition((g) => {
    if (!walk || walk.pausedAt) return;
    let fix = { lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy, t: g.timestamp || Date.now() };
    const { heading, speed } = g.coords; // 歩いている間だけ、端末の向きを信じる
    if (cfg.steady) {
      smooth = C.steady(smooth, fix);
      if (smooth.jump) return; // 急に飛んだ値は使わない
      fix = { ...fix, lat: smooth.lat, lng: smooth.lng };
    }
    const at = C.progress(walk.course.path, fix, walk.top), road = cfg.steady ? C.snap(at, smooth, fix.accuracy) : null;
    if (road) fix = { ...fix, ...road };
    onFix(fix, speed > 0.5 && Number.isFinite(heading) ? heading : null);
    if (fix.accuracy > 40) { renderGuide(); $('gps').textContent = `現在地の誤差が大きいため(約${Math.round(fix.accuracy)}m)、距離に入れていません。`; return; }
    $('gps').textContent = '現在地を記録しています。画面を消すと記録が止まることがあります。';
    if (walk.gap) { walk.track.push({ lat: fix.lat, lng: fix.lng, t: fix.t }); walk.gap = false; } // 停止中の移動は数えない
    else walk.meters += C.addFix(walk.track, fix, cfg.steady ? C.minMove(fix.accuracy) : undefined);
    map?.drawTrack(walk.track);
    walk.off = at.off;
    if (at.off <= Math.max(40, fix.accuracy)) { walk.done = at.done; walk.top = Math.max(walk.top ?? 0, at.done); }
    renderGuide();
    keepWalk();
  }, (e) => {
    $('gps').textContent = e.code === 1
      ? '現在地が許可されていないため、時間だけを計ります。距離は終わるときに入力できます。'
      : '現在地を取得できません。時間は計り続けています。';
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
function stopGps() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  wake?.release().catch(() => {});
  wake = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && walk && !walk.pausedAt) startGps();
});

const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), z = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}` : `${Math.floor(s / 60)}:${z(s % 60)}`;
};
const burned = (meters, minutes) => C.kcalFor(minutes > 0 ? meters / 1000 / (minutes / 60) : 0, cfg.weight, minutes);

function renderWalk() {
  if (!walk) return;
  const min = elapsed() / 60000, plan = (walk.course.meters / 1000 / walk.kmh) * 60, left = Math.ceil(plan - min);
  $('clock').textContent = clock(elapsed());
  const go = Math.min(100, (min / plan) * 100);
  $('walk-bar').style.width = `${go}%`;
  $('walk-hero').style.left = `${go * 0.84}%`;
  $('walk-hero').classList.toggle('rest', !!walk.pausedAt);
  $('walk-left').textContent = left > 0 ? `予定まであと${left}分` : '予定の時間になりました';
  $('w-km').innerHTML = `${fmtKm(walk.meters)}<small>km</small>`;
  $('w-kcal').innerHTML = `${Math.round(walk.meters ? burned(walk.meters, min) : 0)}<small>kcal</small>`;
  $('w-steps').innerHTML = `${C.stepsFor(walk.meters, cfg.height).toLocaleString()}<small>歩</small>`;
}

$('pause').onclick = () => {
  if (walk.pausedAt) {
    walk.pausedMs += Date.now() - walk.pausedAt;
    walk.pausedAt = null;
    walk.gap = walk.track.length > 0;
    startGps();
  } else {
    walk.pausedAt = Date.now();
    stopGps();
    $('gps').textContent = '止めています。';
  }
  $('pause').textContent = walk.pausedAt ? '再開' : '一時停止';
  keepWalk();
  renderWalk();
};

$('finish').onclick = () => {
  const min = Math.max(1, Math.round(elapsed() / 60000));
  const measured = walk.meters >= 50;
  // GPSが無いときは、歩いた時間と予定の速さから見積もる
  const meters = measured ? walk.meters : Math.max(10, Math.min(walk.course.meters, (walk.kmh * 1000 * elapsed()) / 3600000));
  openEditor({
    date: walk.startedAt, minutes: min, meters, finishing: true,
    note: measured ? '距離はGPSで測りました。違っていれば直せます。' : '距離は時間から計算した目安です。実際に合わせて直せます。',
  });
};

function endWalk() {
  stopGps();
  clearInterval(ticker);
  walk = null;
  localStorage.removeItem('sanpo.active');
  here = null;
  map?.setMe(null);
  renderGuide();
  map?.drawTrack([]);
  renderCourses();
}

// ---- 記録の入力 ----
const localInput = (d) => {
  const x = new Date(d);
  return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
function openEditor(p) {
  pending = p;
  const f = $('edit-form').elements;
  f.date.value = localInput(p.date);
  f.date.max = localInput(Date.now() + 60000);
  f.minutes.value = p.minutes;
  f.km.value = (p.meters / 1000).toFixed(2);
  f.memo.value = '';
  $('edit-note').textContent = p.note ?? '';
  $('edit-cancel').textContent = p.finishing ? '散歩に戻る' : 'やめる';
  $('editor').showModal();
}
$('edit-cancel').onclick = () => $('editor').close('');
$('add').onclick = () => openEditor({ date: Date.now(), minutes: cfg.daily, meters: (kmh() * 1000 * cfg.daily) / 60 });
$('edit-form').onsubmit = (e) => {
  e.preventDefault();
  const f = $('edit-form').elements, minutes = Number(f.minutes.value), meters = Number(f.km.value) * 1000;
  const fin = pending.finishing;
  const before = C.levelInfo(walks), had = C.medals(walks);
  const tr = fin ? walk.track : [], step = Math.max(1, Math.ceil(tr.length / 150));
  const date = new Date(f.date.value), recent = Math.abs(Date.now() - date) < 2 * 3600000;
  const entry = {
    id: crypto.randomUUID?.() ?? String(Date.now()), date: date.toISOString(), minutes, meters,
    kcal: burned(meters, minutes), name: fin ? walk.course.name : '散歩', memo: f.memo.value.trim(),
    track: tr.filter((_, i) => i % step === 0 || i === tr.length - 1).map((q) => [+q.lat.toFixed(5), +q.lng.toFixed(5)]),
    place: fin ? walk.place ?? '' : '', weather: fin ? skyNow() ?? walk.weather ?? null : recent ? skyNow() : null, up: 0, days: 0,
  };
  walks.push(entry);
  C.numberPages(walks);
  const now = C.levelInfo(walks);
  if (now.level > before.level) entry.up = now.level;
  if (C.dayKey(date) === C.dayKey(new Date())) entry.days = C.streak(walks);
  if (!save('sanpo.walks', walks)) { walks.pop(); $('editor').close(''); return; }
  $('editor').close('');
  if (fin) endWalk();
  renderStatus();
  openPage = entry.id;
  show('book');
  celebrate(entry, before, now, C.medals(walks).filter((m, i) => m.got && !had[i].got));
};
function celebrate(w, before, now, fresh) {
  $('r-stats').innerHTML = `<div><dt>時間</dt><dd>${Math.round(w.minutes)}<small>分</small></dd></div><div><dt>距離</dt><dd>${fmtKm(w.meters)}<small>km</small></dd></div><div><dt>消費</dt><dd>${Math.round(w.kcal)}<small>kcal</small></dd></div>`;
  $('r-exp').textContent = `経験値 +${(now.exp - before.exp).toLocaleString()}`;
  $('r-up').hidden = true;
  $('r-up').textContent = `レベルアップ! Lv ${now.level}${now.rank !== before.rank ? ` 称号「${now.rank}」` : ''}`;
  $('r-medals').innerHTML = fresh.map((m) => `<li class="medal got"><i>${m.mark}</i><b>${m.name}</b><span>勲章を手に入れた!</span></li>`).join('');
  $('result').showModal();
  growBar($('r-bar'), before, now, (level) => {
    $('r-lv').textContent = `Lv ${level}`;
    if (level === now.level && now.level > before.level) $('r-up').hidden = false;
  });
}

// ---- 実績 ----
const METRIC = {
  minutes: { unit: '分', f: (v) => Math.round(v) }, km: { unit: 'km', f: (v) => v.toFixed(1) }, kcal: { unit: 'kcal', f: (v) => Math.round(v) },
};
const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;

function renderLog() {
  const w = C.weekTotal(walks);
  $('week').innerHTML = `<div><dt>時間</dt><dd>${Math.round(w.minutes)}<small>分</small></dd></div>
    <div><dt>距離</dt><dd>${w.km.toFixed(1)}<small>km</small></dd></div>
    <div><dt>消費</dt><dd>${Math.round(w.kcal)}<small>kcal</small></dd></div>`;
  const n = C.streak(walks);
  const days = C.daily(walks, 14), left = Math.ceil(cfg.daily - days.at(-1).minutes);
  $('streak').textContent = [n ? `${n}日続いています。` : '', left > 0 ? `今日の目標まであと${left}分です。` : '今日の目標を達成しました。'].join('');

  const all = C.medals(walks);
  $('medal-count').textContent = `${all.length}個のうち${all.filter((x) => x.got).length}個を手に入れました。`;
  $('medals').innerHTML = all.map((x) => `<li class="medal${x.got ? ' got' : ''}"><i>${x.got ? x.mark : '?'}</i><b>${x.name}</b><span>${x.how}</span>${x.got ? '' : `<div class="bar"><i style="width:${(x.cur / x.need) * 100}%"></i></div>`}</li>`).join('');

  const m = METRIC[cfg.metric], isMin = cfg.metric === 'minutes';
  const top = Math.max(...days.map((d) => d[cfg.metric]), isMin ? cfg.daily : 0) * 1.1 || 1;
  $('chart').innerHTML = `<div class="plot">${days.map((d) => {
    const v = d[cfg.metric];
    return `<button class="col ${d.minutes >= cfg.daily ? 'met' : ''}" data-tip="${md(d.date)} ${m.f(v)}${m.unit}" aria-label="${md(d.date)} ${m.f(v)}${m.unit}"><i style="height:${(v / top) * 100}%"></i></button>`;
  }).join('')}${isMin ? `<div class="goal-line" style="bottom:${(cfg.daily / top) * 100}%"></div>` : ''}</div>
    <div class="days">${days.map((d, i) => `<span>${i % 2 ? md(d.date) : ''}</span>`).join('')}</div>
    <p class="sub">濃い緑の棒は1日の目標(${cfg.daily}分)を達成した日${isMin ? '、点線は目標' : ''}です。</p>`;
  $('chart-table').innerHTML = `<tr><th>日</th><th>分</th><th>km</th><th>kcal</th></tr>${[...days].reverse().map((d) =>
    `<tr><td>${md(d.date)}</td><td>${Math.round(d.minutes)}</td><td>${d.km.toFixed(1)}</td><td>${Math.round(d.kcal)}</td></tr>`).join('')}`;

  const list = [...walks].sort((a, b) => b.date.localeCompare(a.date));
  $('walks').innerHTML = list.map((x) => {
    const d = new Date(x.date);
    return `<li data-id="${esc(x.id)}"><div><b>${d.getFullYear()}/${md(d)} ${esc(x.name)}</b>
      <span>${Math.round(x.minutes)}分、${fmtKm(x.meters)}km、${Math.round(x.kcal)}kcal</span>${x.memo ? `<span>${esc(x.memo)}</span>` : ''}</div>
      ${x.track.length > 1 ? '<button class="see">地図</button>' : ''}<button class="del">削除</button></li>`;
  }).join('') || '<li><div class="sub">まだ記録がありません。クエストを選んで歩くと、ここに残ります。</div></li>';
}

// ---- 冒険の書 ----
let openPage = null; // 開いている話の記録ID。無ければ最新の話
function renderBook() {
  const book = [...walks].sort((a, b) => a.no - b.no);
  $('book-empty').hidden = book.length > 0;
  $('book-body').hidden = $('toc-win').hidden = !book.length;
  if (!book.length) return;
  let i = book.findIndex((w) => w.id === openPage);
  if (i < 0) i = book.length - 1;
  const w = book[i], p = makePage(w);
  $('page-date').textContent = p.date;
  $('page-sky').textContent = `天気 ${p.weather}`;
  $('page-title').textContent = `第${p.no}話 ${p.title}`;
  $('page-text').replaceChildren(...p.text.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
  drawPage($('page-art'), w, p);
  $('page-art').setAttribute('aria-label', `${p.title}の挿絵`);
  // 縦書きの文が横にはみ出さない高さにする
  const box = $('page-text');
  for (let h = 260; h <= 900; h += 32) { box.style.height = `${h}px`; if (box.scrollWidth <= box.clientWidth) break; }
  const page = $('page');
  page.classList.remove('turn');
  void page.offsetWidth;
  page.classList.add('turn');
  $('page-next').disabled = i === book.length - 1;
  $('page-prev').disabled = i === 0;
  $('page-next').onclick = () => { openPage = book[i + 1].id; renderBook(); };
  $('page-prev').onclick = () => { openPage = book[i - 1].id; renderBook(); };

  let chapter = 0;
  $('toc').innerHTML = book.map((x) => {
    const c = Math.floor((x.no - 1) / 6) + 1, arc = ARCS[(c - 1) % ARCS.length];
    const head = c === chapter ? '' : `<li class="chap">第${c}章 ${arc.name}</li>`;
    chapter = c;
    return `${head}<li><button data-id="${esc(x.id)}"${x === w ? ' aria-current="true"' : ''}>第${x.no}話 ${arc.pages[(x.no - 1) % 6][0]}</button></li>`;
  }).join('');
}
$('toc').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  openPage = b.dataset.id;
  renderBook();
  $('book').scrollIntoView();
  $('panel').scrollTop = 0;
};

function tip(e) {
  $('chart').querySelector('.tip')?.remove();
  const col = e.target.closest?.('.col');
  if (!col || e.type === 'mouseout' || e.type === 'focusout') return;
  const t = Object.assign(document.createElement('div'), { className: 'tip', textContent: col.dataset.tip });
  $('chart').append(t);
  const x = col.offsetLeft + col.offsetWidth / 2 - t.offsetWidth / 2;
  t.style.left = `${Math.max(0, Math.min(x, $('chart').offsetWidth - t.offsetWidth))}px`;
}
['mouseover', 'mouseout', 'focusin', 'focusout', 'click'].forEach((t) => $('chart').addEventListener(t, tip));

$('walks').onclick = (e) => {
  const x = walks.find((w) => w.id === e.target.closest('li')?.dataset.id);
  if (!x) return;
  if (e.target.matches('.see')) {
    const path = x.track.map(([lat, lng]) => ({ lat, lng }));
    if (!walk) { map?.drawTrack(path); map?.fit(path); }
  }
  if (e.target.matches('.del') && confirm(`${md(new Date(x.date))}の記録を削除します。経験値と冒険の書の話も消え、元に戻せません。`)) {
    walks = walks.filter((w) => w !== x);
    save('sanpo.walks', walks);
    if (!walk) map?.drawTrack([]);
    renderLog();
    renderStatus();
  }
};

// ---- 設定 ----
const prof = $('profile').elements;
for (const k of ['weight', 'height', 'daily']) prof[k].value = cfg[k];
prof.steady.checked = cfg.steady;
prof.key.value = load('sanpo.key', '');
$('profile').onsubmit = (e) => {
  e.preventDefault();
  for (const k of ['weight', 'height', 'daily']) cfg[k] = Number(prof[k].value);
  cfg.steady = prof.steady.checked;
  smooth = null;
  if (!saveCfg()) return;
  const key = prof.key.value.trim();
  if (key !== load('sanpo.key', '')) {
    if (save('sanpo.key', key)) location.reload(); // 地図を読み込み直す
    return;
  }
  renderStatus();
  renderGoal();
  clearCourses(); // 体重や身長が変わると、同じ目標でも距離が変わる
  if (walk) map?.drawCourses([walk.course], 0);
  notice('保存しました。');
};
$('export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'sanpo', walks }, null, 1)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `sanpo-${C.dayKey(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let list = [];
  try { list = C.cleanWalks(JSON.parse(await file.text()).walks); } catch { /* 下で知らせる */ }
  if (!list.length) return notice('このファイルには読み込める記録がありません。');
  const ids = new Set(walks.map((w) => w.id)), fresh = list.filter((w) => !ids.has(w.id));
  fresh.forEach((w) => { if (walks.length) w.no = 0; });
  walks.push(...fresh);
  C.numberPages(walks);
  if (!save('sanpo.walks', walks)) { walks = walks.slice(0, -fresh.length || undefined); return; }
  renderStatus();
  notice(`${fresh.length}件の記録を読み込みました。`);
};

// ---- 天気 ----
let weather = null, weatherAt = 0, weatherJob = 0;
async function loadWeather() {
  const id = ++weatherJob;
  weather = null;
  if (!cfg.start) return renderWeather();
  $('weather').hidden = false;
  $('weather').innerHTML = '<p class="sub">天気を調べています。</p>';
  try {
    const w = await fetchWeather(cfg.start);
    if (id !== weatherJob) return;
    weather = w;
    weatherAt = Date.now();
    renderWeather();
    renderStatus();
  } catch {
    if (id !== weatherJob) return;
    $('weather').innerHTML = '<p class="sub">天気を取得できませんでした。<button type="button" id="retry-weather">もう一度</button></p>';
    $('retry-weather').onclick = loadWeather;
  }
}
function renderWeather() {
  $('weather').hidden = !weather;
  if (!weather) return;
  const w = weather, min = Math.round(C.estimate(target(), kmh(), cfg).minutes), a = walkAdvice(w, min);
  const lo = Math.round(a.low), hi = Math.round(a.high);
  const next = w.hours.filter((h) => h.t > Date.now()).slice(0, 6);
  $('weather').innerHTML = `<p class="now">${codeLabel(w.code)} ${Math.round(w.temp)}℃<span>体感${Math.round(w.feels)}℃、風${Math.round(w.wind)}m/s</span></p>
    <p>今から${min}分: ${lo === hi ? lo : `${lo}〜${hi}`}℃、降水確率${a.prob}%<br>${a.tips.join('')}</p>
    <ol aria-label="これからの天気">${next.map((h) => `<li><span>${hourLabel(h.t, w.offset)}</span><b>${Math.round(h.temp)}℃</b><span>${h.prob}%</span></li>`).join('')}</ol>
    <a href="https://open-meteo.com/" target="_blank" rel="noopener">天気: Open-Meteo</a>`;
}
// 開きっぱなしでも古い天気を出さない
const freshWeather = () => {
  if (document.visibilityState === 'visible' && weather && Date.now() - weatherAt > 15 * 60000) loadWeather();
};
document.addEventListener('visibilitychange', freshWeather);
setInterval(freshWeather, 60000);

// ---- 起動 ----
setRange();
renderStart();
renderCourses();
show('plan');
renderStatus();
ready = true;
loadWeather();

const home = cfg.start ?? walk?.course.path[0] ?? { lat: 35.6812, lng: 139.7671 };
const key = load('sanpo.key', '');
const onAuth = () => { notice('Googleマップに接続できません。設定のAPIキーと、Maps JavaScript APIの有効化、課金設定を確認してください。'); };
try {
  map = key ? await createGoogle($('map'), home, key, onAuth) : await createOsm($('map'), home);
  if (cfg.start) map.setStart(cfg.start);
  renderStart();
  map.onTap((p) => { if (walk) return; if (cfg.shape === 'to' && cfg.tap === 'dest') setDest(p, '地図で選んだ場所'); else setStart(p, '地図で選んだ場所'); });
  map.onStartMove((p) => { if (walk) map.setStart(cfg.start); else setStart(p, '地図で選んだ場所'); });
  map.onDrag(() => { if (walk) { following = false; renderGuide(); } }); // 自分で地図を動かしたら追従を休む
  new ResizeObserver(() => { map.resized(); if (walk && here && following) map.follow(here); }).observe($('map'));
} catch (e) { notice(e.message); }
if (walk) beginWalk();
else if (cfg.startAuto || !cfg.start) {
  // すでに位置情報を許可してあるときだけ、開いてすぐ今いる場所に合わせる。勝手に許可を求めない
  const before = cfg.start;
  const state = await navigator.permissions?.query({ name: 'geolocation' }).then((s) => s.state, () => '');
  const p = state === 'granted' ? await locate().catch(() => null) : null;
  const idle = !walk && !courses.length && !$('suggest').disabled && !$('here').disabled && cfg.start === before;
  if (p && idle) startHere(p);
}
