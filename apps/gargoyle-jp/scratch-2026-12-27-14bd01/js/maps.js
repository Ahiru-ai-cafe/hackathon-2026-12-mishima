// 地図・経路検索・住所検索。GoogleマップとOpenStreetMapを同じ形で使えるようにする
//   route(points) → {path}   geocode(text) → {lat,lng,label} | null
//   setStart / setMe / drawCourses / drawTrack / fit / follow / onTap / onDrag
//   setStart(p) の印は指で動かせる。動かし終わると onStartMove(fn) に場所を渡す。p.accuracy があれば誤差の円も出す
//   nearest(p) は一番近い歩ける道の上の場所。分からなければ null
//   setGoal(p) は目的地の旗。p が null なら消す
//   setTurn(p, dir) は次の曲がり角の目印。p が null なら消す
//   setMe(p, dir) の p.accuracy は誤差の円、dir は進む向き(度)。分からなければ null

const INK = { on: '#0b6bcb', off: '#6b7785', track: '#e0523f' };
const turnSvg = (dir) => `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="-18 -18 36 36"><circle r="15.5" fill="#ffd24a" stroke="#1d2b55" stroke-width="3"/><path transform="rotate(${dir})" d="M0 9V-7M-6-2L0-8L6-2" fill="none" stroke="#1d2b55" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const FLAG = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="40" viewBox="0 0 36 40"><path d="M8 38V4" stroke="#1d2b55" stroke-width="4" stroke-linecap="round"/><path d="M9 4H32L26 12L32 20H9Z" fill="#e0523f" stroke="#1d2b55" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
const fatal = (msg) => Object.assign(new Error(msg), { fatal: true });

function loadScript(src, attrs = {}) {
  return new Promise((ok, ng) => {
    const s = Object.assign(document.createElement('script'), { src, async: true, ...attrs });
    s.onload = ok;
    s.onerror = () => ng(new Error('地図を読み込めませんでした。通信状態を確認してください。'));
    document.head.append(s);
  });
}

// ---------------- Googleマップ ----------------
export async function createGoogle(el, center, apiKey, onAuthError) {
  window.gm_authFailure = onAuthError;
  await new Promise((ok, ng) => {
    window.__sanpoMapsReady = ok;
    const q = new URLSearchParams({
      key: apiKey, v: 'weekly', loading: 'async', language: 'ja', region: 'JP', callback: '__sanpoMapsReady',
    });
    loadScript(`https://maps.googleapis.com/maps/api/js?${q}`).catch(ng);
  });
  const G = google.maps;
  const { Map: GMap, Polyline, Circle } = await G.importLibrary('maps');
  const { Marker } = await G.importLibrary('marker');
  const { Route } = await G.importLibrary('routes');
  const { Geocoder } = await G.importLibrary('geocoding');
  const { LatLngBounds, SymbolPath, Point } = await G.importLibrary('core');

  const map = new GMap(el, {
    center, zoom: 15, streetViewControl: false, mapTypeControl: false, fullscreenControl: false,
    clickableIcons: false, gestureHandling: 'greedy',
  });
  const geocoder = new Geocoder();
  // LatLng(メソッド)と LatLngAltitude(プロパティ)のどちらでも受け取る
  const val = (p) => (typeof p.lat === 'function' ? { lat: p.lat(), lng: p.lng() } : { lat: p.lat, lng: p.lng });
  const dot = (color, scale) => ({
    path: SymbolPath.CIRCLE, scale, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3,
  });
  let start, startHalo, moved = () => {}, goal, me, halo, turn, lines = [], track;

  const api = {
    name: 'Googleマップ',
    async nearest(p) { // すぐ北までの経路の、始まりの場所を使う
      try { return (await api.route([p, { lat: p.lat + 0.0015, lng: p.lng }])).path[0]; } catch { return null; }
    },
    async route(points) {
      const wp = (p) => ({ lat: p.lat, lng: p.lng });
      let res;
      try {
        res = await Route.computeRoutes({
          origin: wp(points[0]),
          destination: wp(points.at(-1)),
          intermediates: points.slice(1, -1).map((p) => ({ location: wp(p), via: true })),
          travelMode: 'WALKING',
          polylineQuality: 'HIGH_QUALITY',
          fields: ['path'],
        });
      } catch (e) {
        const m = String(e?.message ?? e);
        if (/PERMISSION|DENIED|not (been used|enabled|authorized)|blocked|API key|billing|quota|RESOURCE_EXHAUSTED/i.test(m)) {
          throw fatal(`Googleの経路検索が使えません。Routes APIの有効化、課金設定、APIキーの制限、利用上限を確認してください。(${m.slice(0, 160)})`);
        }
        throw e;
      }
      if (!res.routes?.[0]?.path?.length) throw new Error('歩ける道が見つかりませんでした。');
      return { path: res.routes[0].path.map(val) };
    },
    async geocode(text) {
      try {
        const { results } = await geocoder.geocode({ address: text, region: 'jp' });
        const r = results[0];
        return r ? { ...val(r.geometry.location), label: r.formatted_address } : null;
      } catch (e) {
        if (e.code === 'ZERO_RESULTS') return null;
        throw new Error('Googleの住所検索が使えません。Geocoding APIが有効か確認してください。');
      }
    },
    onTap(fn) { map.addListener('click', (e) => fn(val(e.latLng))); },
    setStart(p) {
      if (!start) {
        start = new Marker({ map, icon: dot('#14211b', 10), zIndex: 5, title: '出発地点(動かせます)', draggable: true });
        start.addListener('dragstart', () => startHalo.setMap(null));
        start.addListener('dragend', (e) => moved(val(e.latLng)));
        startHalo = new Circle({ clickable: false, fillColor: INK.on, fillOpacity: 0.12, strokeColor: INK.on, strokeOpacity: 0.5, strokeWeight: 1 });
      }
      start.setPosition(p);
      startHalo.setMap(p.accuracy ? map : null);
      if (p.accuracy) { startHalo.setCenter(p); startHalo.setRadius(p.accuracy); }
    },
    onStartMove(fn) { moved = fn; },
    onDrag(fn) { map.addListener('dragstart', fn); },
    setGoal(p) {
      goal ??= new Marker({ zIndex: 6, clickable: false, title: '目的地', icon: { url: `data:image/svg+xml,${encodeURIComponent(FLAG)}`, anchor: new Point(8, 38) } });
      goal.setMap(p ? map : null);
      if (p) goal.setPosition(p);
    },
    setTurn(p, dir) {
      turn ??= new Marker({ zIndex: 8, clickable: false, title: '次の曲がり角' });
      turn.setMap(p ? map : null);
      if (!p) return;
      turn.setIcon({ url: `data:image/svg+xml,${encodeURIComponent(turnSvg(dir))}`, anchor: new Point(18, 18) });
      turn.setPosition(p);
    },
    setMe(p, dir = null) {
      me ??= new Marker({ zIndex: 9, title: '現在地' });
      halo ??= new Circle({ clickable: false, fillColor: INK.track, fillOpacity: 0.12, strokeColor: INK.track, strokeOpacity: 0.4, strokeWeight: 1 });
      me.setMap(p ? map : null);
      halo.setMap(p ? map : null);
      if (!p) return;
      me.setIcon(dir === null ? dot(INK.track, 9) : { ...dot(INK.track, 7), path: SymbolPath.FORWARD_CLOSED_ARROW, rotation: dir, strokeWeight: 2 });
      me.setPosition(p);
      halo.setCenter(p);
      halo.setRadius(p.accuracy ?? 0);
    },
    follow(p, near) {
      if (near && map.getZoom() < 17) map.setZoom(17);
      map.panTo(p);
    },
    drawCourses(courses, selected) {
      lines.forEach((l) => l.setMap(null));
      lines = courses.map((c, i) => new Polyline({
        map, path: c.path, clickable: false, zIndex: i === selected ? 3 : 1,
        strokeColor: i === selected ? INK.on : INK.off, strokeWeight: i === selected ? 6 : 3,
        strokeOpacity: i === selected ? 0.9 : 0.45,
      }));
    },
    drawTrack(path) {
      track ??= new Polyline({ map, strokeColor: INK.track, strokeWeight: 5, zIndex: 4, clickable: false });
      track.setPath(path);
    },
    fit(path) {
      const b = new LatLngBounds();
      path.forEach((p) => b.extend(p));
      map.fitBounds(b, 36);
    },
    center(p) { map.panTo(p); },
    resized() {},
  };
  return api;
}

// ---------------- OpenStreetMap(キー不要) ----------------
export async function createOsm(el, center) {
  const base = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
  document.head.append(Object.assign(document.createElement('link'), {
    rel: 'stylesheet', href: `${base}.css`, crossOrigin: '',
    integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=',
  }));
  await loadScript(`${base}.js`, { crossOrigin: '', integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' });
  const L = window.L;
  const map = L.map(el).setView(center, 15);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  let start, startHalo, moved = () => {}, goal, me, halo, turn, lines = [], track, lastCall = 0;

  // 公開サーバーに負担をかけないよう、1秒に1回までにする
  async function polite(url) {
    const wait = lastCall + 1000 - Date.now();
    lastCall = Math.max(Date.now(), lastCall + 1000);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    let res;
    try { res = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch {
      throw fatal('経路や住所の検索サーバーにつながりません。少し待ってからもう一度お試しください。');
    }
    if (res.status === 429 || res.status >= 500) throw fatal('検索サーバーが混み合っています。少し待ってからもう一度お試しください。');
    return res.json();
  }

  return {
    name: 'OpenStreetMap',
    async route(points) {
      const s = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
      const j = await polite(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${s}?overview=full&geometries=geojson`);
      if (j.code !== 'Ok' || !j.routes?.length) throw new Error('歩ける道が見つかりませんでした。');
      return { path: j.routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng })) };
    },
    async nearest(p) {
      try {
        const j = await polite(`https://routing.openstreetmap.de/routed-foot/nearest/v1/foot/${p.lng.toFixed(6)},${p.lat.toFixed(6)}?number=1`);
        const [lng, lat] = j.waypoints[0].location;
        return { lat, lng };
      } catch { return null; }
    },
    async geocode(text) {
      const q = new URLSearchParams({ q: text, format: 'jsonv2', limit: '1', countrycodes: 'jp', 'accept-language': 'ja' });
      const [r] = await polite(`https://nominatim.openstreetmap.org/search?${q}`);
      return r ? { lat: +r.lat, lng: +r.lon, label: r.name || r.display_name } : null;
    },
    onTap(fn) { map.on('click', (e) => fn({ lat: e.latlng.lat, lng: e.latlng.lng })); },
    setStart(p) {
      if (!start) {
        start = L.marker(p, { draggable: true, autoPan: true, keyboard: false, title: '出発地点(動かせます)', icon: L.divIcon({ className: 'start-dot', iconSize: [44, 44], html: `<svg viewBox="-22 -22 44 44" width="44" height="44"><circle r="11" fill="#14211b" stroke="#fff" stroke-width="3"/><circle r="4" fill="#ffd24a"/></svg>` }) }).addTo(map);
        start.on('dragstart', () => startHalo?.remove()).on('dragend', () => { const q = start.getLatLng(); moved({ lat: q.lat, lng: q.lng }); });
      }
      start.setLatLng(p);
      startHalo?.remove();
      startHalo = p.accuracy ? L.circle(p, { radius: p.accuracy, color: INK.on, weight: 1, opacity: 0.5, fillOpacity: 0.12, interactive: false }).addTo(map) : null;
    },
    onStartMove(fn) { moved = fn; },
    onDrag(fn) { map.on('dragstart', fn); },
    setGoal(p) {
      goal?.remove();
      goal = p ? L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'goal-flag', iconSize: [36, 40], iconAnchor: [8, 38], html: FLAG }) }).addTo(map) : null;
    },
    setTurn(p, dir) {
      turn?.remove();
      turn = p ? L.marker(p, {
        interactive: false, keyboard: false, zIndexOffset: 500,
        icon: L.divIcon({ className: 'turn-mark', iconSize: [36, 36], html: turnSvg(dir) }),
      }).addTo(map) : null;
    },
    setMe(p, dir = null) {
      if (!p) { me?.remove(); halo?.remove(); me = halo = null; return; }
      halo ??= L.circle(p, { radius: 0, color: INK.track, weight: 1, opacity: 0.4, fillOpacity: 0.12, interactive: false }).addTo(map);
      me ??= L.marker(p, {
        interactive: false, keyboard: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'me', iconSize: [36, 36], html: `<svg viewBox="-18 -18 36 36" fill="${INK.track}" stroke="#fff" stroke-width="3" stroke-linejoin="round"><path d="M0-15L11 12L0 6L-11 12Z"/><circle r="9"/></svg>` }),
      }).addTo(map);
      halo.setLatLng(p).setRadius(p.accuracy ?? 0);
      me.setLatLng(p);
      const svg = me.getElement().firstChild;
      svg.style.transform = `rotate(${dir ?? 0}deg)`;
      svg.classList.toggle('going', dir !== null);
    },
    follow(p, near) {
      if (near && map.getZoom() < 17) map.setView(p, 17, { animate: false });
      else map.panTo(p);
    },
    drawCourses(courses, selected) {
      lines.forEach((l) => l.remove());
      lines = courses.map((c, i) => L.polyline(c.path, {
        color: i === selected ? INK.on : INK.off, weight: i === selected ? 6 : 3,
        opacity: i === selected ? 0.9 : 0.45, interactive: false,
      }).addTo(map));
      lines[selected]?.bringToFront();
    },
    drawTrack(path) {
      track ??= L.polyline([], { color: INK.track, weight: 5, interactive: false }).addTo(map);
      track.setLatLngs(path);
    },
    // still: 動きをつけない。直後に現在地へ拡大しても打ち消されない
    fit(path, still) { map.fitBounds(L.latLngBounds(path), { padding: [36, 36], animate: !still }); },
    center(p) { map.panTo(p); },
    resized() { map.invalidateSize(); },
  };
}
