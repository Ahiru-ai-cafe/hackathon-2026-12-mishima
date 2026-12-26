// ---- 1. オープニング制御（最優先で実行：外部ライブラリが落ちても絶対止まらない） ----
const opening = document.getElementById('opening');
const line = document.getElementById('opening-line');
const num = document.getElementById('opening-num');
const skip = document.getElementById('opening-skip');

let progress = 0;
let done = false;
let mapInstance = null;

function closeOpening() {
  if (done) return;
  done = true;
  if (opening) opening.classList.add('is-done');
  document.body.classList.remove('opening-active');

  try { initScrollReveal(); } catch (e) { console.warn('Reveal skipped:', e); }

  setTimeout(() => {
    try { if (mapInstance) mapInstance.resize(); } catch (e) {}
  }, 400);
  setTimeout(() => {
    if (opening) opening.style.display = 'none';
  }, 950);
}

const timer = setInterval(() => {
  if (done) {
    clearInterval(timer);
    return;
  }
  progress += 6 + Math.random() * 6;
  if (progress >= 100) {
    progress = 100;
    if (line) line.style.width = '100%';
    if (num) num.textContent = '100%';
    clearInterval(timer);
    setTimeout(closeOpening, 300);
  } else {
    if (line) line.style.width = `${progress}%`;
    if (num) num.textContent = `${String(Math.floor(progress)).padStart(2, '0')}%`;
  }
}, 50);

if (skip) {
  skip.addEventListener('click', closeOpening);
}

// ---- 2. 滑らかな慣性スクロール（Lenis） ----
try {
  if (typeof Lenis !== 'undefined') {
    const lenis = new Lenis({
      duration: 1.15,
      smoothWheel: true
    });
    function raf(time) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }
    requestAnimationFrame(raf);
  }
} catch (e) {
  console.warn('Lenis failed:', e);
}

// ---- 3. カード生成 & 地図連携（MapLibre GL） ----
const markerMap = {};
const spotListEl = document.getElementById('spot-list');

try {
  if (typeof maplibregl !== 'undefined') {
    mapInstance = new maplibregl.Map({
      container: 'map',
      center: [138.94, 34.82],
      zoom: 9.4,
      pitch: 38,
      bearing: -8,
      style: {
        version: 8,
        sources: {
          gsi: {
            type: 'raster',
            tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">地理院タイル</a>'
          }
        },
        layers: [
          { id: 'gsi-layer', type: 'raster', source: 'gsi' }
        ]
      }
    });
    mapInstance.addControl(new maplibregl.NavigationControl(), 'top-right');
  }
} catch (e) {
  console.warn('MapLibre failed:', e);
}

if (typeof SPOTS !== 'undefined' && spotListEl) {
  SPOTS.forEach(spot => {
    const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`;

    if (mapInstance && typeof maplibregl !== 'undefined') {
      const popup = new maplibregl.Popup({ offset: 22 }).setHTML(`
        <strong>${spot.name}</strong><br>
        <span style="font-size:0.76rem;opacity:0.7;">${spot.city}</span><br>
        <a class="popup-btn" href="${gmapUrl}" target="_blank" rel="noopener">Googleマップで開く ↗</a>
      `);

      const marker = new maplibregl.Marker({ color: '#7ce8ff' })
        .setLngLat([spot.lng, spot.lat])
        .setPopup(popup)
        .addTo(mapInstance);

      marker.getElement().addEventListener('click', () => {
        highlightCard(spot.id);
      });

      markerMap[spot.id] = { marker, popup };
    }

    const card = document.createElement('article');
    card.className = 'card reveal';
    card.dataset.area = spot.area;
    card.dataset.id = spot.id;
    card.innerHTML = `
      <div class="card-img-wrap">
        <img class="card-img" src="${spot.img}" alt="${spot.name}" loading="lazy">
      </div>
      <div class="card-body">
        <div>
          <div class="card-meta">
            <span class="badge">${spot.areaLabel}</span>
            <span class="city">${spot.city}</span>
          </div>
          <h2>${spot.name}</h2>
          <p>${spot.desc}</p>
        </div>
        <div class="card-footer">
          <span class="focus-hint">地図にフォーカス</span>
          <a class="gmap-link" href="${gmapUrl}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Googleマップ ↗</a>
        </div>
      </div>
    `;

    card.addEventListener('mousemove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });

    card.addEventListener('click', () => selectSpot(spot.id));
    spotListEl.appendChild(card);
  });
}

function selectSpot(id) {
  const spot = SPOTS.find(s => s.id === id);
  if (!spot) return;

  if (mapInstance) {
    mapInstance.flyTo({
      center: [spot.lng, spot.lat],
      zoom: 12.2,
      pitch: 50,
      bearing: 0,
      speed: 1.15,
      curve: 1.4
    });
    if (markerMap[id]) markerMap[id].marker.togglePopup();
  }
  highlightCard(id);
}

function highlightCard(id) {
  document.querySelectorAll('.card').forEach(c => {
    c.classList.toggle('selected', c.dataset.id === id);
  });
}

// フィルターボタン
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const area = btn.dataset.area;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    let bounds = null;
    if (mapInstance && typeof maplibregl !== 'undefined') {
      bounds = new maplibregl.LngLatBounds();
    }
    let count = 0;

    if (typeof SPOTS !== 'undefined') {
      SPOTS.forEach(spot => {
        const card = document.querySelector(`.card[data-id="${spot.id}"]`);
        const isVisible = area === 'all' || spot.area === area;
        if (card) card.style.display = isVisible ? 'flex' : 'none';

        if (mapInstance && markerMap[spot.id]) {
          if (isVisible) {
            markerMap[spot.id].marker.addTo(mapInstance);
            bounds.extend([spot.lng, spot.lat]);
            count++;
          } else {
            markerMap[spot.id].marker.remove();
          }
        }
      });
    }

    if (mapInstance && bounds && count > 0) {
      mapInstance.fitBounds(bounds, { padding: 70, maxZoom: 11.8, duration: 900 });
    }
  });
});

// ---- 4. GSAP スクロール連動アニメ ----
function initScrollReveal() {
  if (typeof gsap === 'undefined') return;
  if (typeof ScrollTrigger !== 'undefined') {
    gsap.registerPlugin(ScrollTrigger);
  }
  gsap.from('.hero > *', {
    y: 26,
    opacity: 0,
    duration: 0.9,
    stagger: 0.12,
    ease: 'power3.out'
  });

  if (typeof ScrollTrigger !== 'undefined') {
    gsap.utils.toArray('.reveal').forEach(el => {
      gsap.from(el, {
        y: 34,
        opacity: 0,
        duration: 0.8,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: el,
          start: 'top 88%',
          once: true
        }
      });
    });
  }
}

// ---- 5. 桜吹雪 & クリック波紋 ----
const sakuraCanvas = document.getElementById('sakura-canvas');
const rippleCanvas = document.getElementById('ripple-canvas');
if (sakuraCanvas && rippleCanvas) {
  const sCtx = sakuraCanvas.getContext('2d');
  const rCtx = rippleCanvas.getContext('2d');
  let W, H;

  function resize() {
    W = sakuraCanvas.width = rippleCanvas.width = window.innerWidth;
    H = sakuraCanvas.height = rippleCanvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  const petals = Array.from({ length: 28 }, () => createPetal(true));
  function createPetal(init = false) {
    return {
      x: Math.random() * W,
      y: init ? Math.random() * H : -16,
      size: 4 + Math.random() * 6,
      vy: 0.45 + Math.random() * 0.65,
      vx: -0.25 + Math.random() * 0.7,
      sway: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.02,
      tilt: Math.random() * Math.PI * 2,
      alpha: 0.25 + Math.random() * 0.35
    };
  }

  function animateSakura() {
    sCtx.clearRect(0, 0, W, H);
    petals.forEach((p, i) => {
      p.sway += 0.014;
      p.x += p.vx + Math.sin(p.sway) * 0.4;
      p.y += p.vy;
      p.angle += p.spin;
      p.tilt += 0.02;

      sCtx.save();
      sCtx.translate(p.x, p.y);
      sCtx.rotate(p.angle);
      sCtx.scale(1, Math.cos(p.tilt));
      sCtx.globalAlpha = p.alpha;
      sCtx.fillStyle = '#f5b8c8';
      sCtx.beginPath();
      sCtx.moveTo(0, 0);
      sCtx.bezierCurveTo(-p.size, -p.size * 0.5, -p.size * 0.6, p.size * 1.1, 0, p.size);
      sCtx.bezierCurveTo(p.size * 0.6, p.size * 1.1, p.size, -p.size * 0.5, 0, 0);
      sCtx.fill();
      sCtx.restore();

      if (p.y > H + 16 || p.x > W + 24 || p.x < -24) petals[i] = createPetal(false);
    });
    requestAnimationFrame(animateSakura);
  }
  animateSakura();

  // カスタムカーソル
  const ring = document.getElementById('cursor-ring');
  if (ring) {
    let mx = W / 2, my = H / 2, rx = mx, ry = my;
    window.addEventListener('pointermove', (e) => {
      mx = e.clientX;
      my = e.clientY;
      ring.classList.toggle('is-hover', !!e.target.closest('a, button, .card'));
    });
    function moveRing() {
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;
      ring.style.left = `${rx}px`;
      ring.style.top = `${ry}px`;
      requestAnimationFrame(moveRing);
    }
    moveRing();
  }

  // クリック波紋
  const ripples = [];
  window.addEventListener('click', (e) => {
    ripples.push({ x: e.clientX, y: e.clientY, r: 4, alpha: 0.65 });
  });
  function animateRipples() {
    rCtx.clearRect(0, 0, W, H);
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 3.8;
      rp.alpha -= 0.025;
      if (rp.alpha <= 0) {
        ripples.splice(i, 1);
        continue;
      }
      rCtx.save();
      rCtx.globalAlpha = rp.alpha;
      rCtx.strokeStyle = '#7ce8ff';
      rCtx.lineWidth = 1.25;
      rCtx.beginPath();
      rCtx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      rCtx.stroke();
      rCtx.restore();
    }
    requestAnimationFrame(animateRipples);
  }
  animateRipples();
}
