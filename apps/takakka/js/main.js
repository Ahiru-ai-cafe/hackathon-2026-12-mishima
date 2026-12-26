(() => {
  'use strict';

  // ---- 1. オープニング制御（最優先で実行） ----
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

    try { initScrollReveal(); } catch (e) {}

    // 開いた瞬間の祝砲3連発
    setTimeout(() => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      spawnBurst(w * 0.25, h * 0.35, 24);
      spawnBurst(w * 0.5, h * 0.42, 34);
      spawnBurst(w * 0.75, h * 0.35, 24);
      triggerShake();
      playChime(3);
    }, 260);

    setTimeout(() => {
      try { if (mapInstance) mapInstance.resize(); } catch (e) {}
    }, 450);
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
      setTimeout(closeOpening, 260);
    } else {
      if (line) line.style.width = `${progress}%`;
      if (num) num.textContent = `${String(Math.floor(progress)).padStart(2, '0')}%`;
    }
  }, 48);

  if (skip) {
    skip.addEventListener('click', (e) => {
      e.stopPropagation();
      closeOpening();
    });
  }

  // ---- 2. Web Audio API キラキラ効果音（外部ファイル不要） ----
  let audioCtx = null;
  let soundEnabled = true;
  const soundBtn = document.getElementById('sound-btn');
  if (soundBtn) {
    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      soundEnabled = !soundEnabled;
      soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
    });
  }

  function playChime(comboLevel = 1) {
    if (!soundEnabled) return;
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const now = audioCtx.currentTime;
      const baseFreq = 523.25 * Math.pow(1.06, Math.min(comboLevel, 12));
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch (e) {}
  }

  // ---- 3. スコア＆コンボ＆シェイク ----
  let score = 0;
  let combo = 0;
  let comboTimer = null;
  const hud = document.getElementById('hud');
  const hudScore = document.getElementById('hud-score');
  const hudCombo = document.getElementById('hud-combo');

  function triggerShake() {
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
  }

  function addScore(points, x, y, label) {
    combo++;
    score += points * Math.min(combo, 10);
    if (hudScore) hudScore.textContent = `SPARKLE ${score.toLocaleString()}`;
    if (hudCombo) hudCombo.textContent = combo >= 2 ? `🔥 ${combo} COMBO!` : '✨ NICE!';
    if (hud) {
      hud.classList.remove('bump');
      void hud.offsetWidth;
      hud.classList.add('bump');
    }
    playChime(combo);
    if (combo >= 3) triggerShake();

    clearTimeout(comboTimer);
    comboTimer = setTimeout(() => {
      combo = 0;
      if (hudCombo) hudCombo.textContent = 'CLICK & HOVER!';
    }, 2200);

    if (x !== undefined && y !== undefined) {
      const el = document.createElement('div');
      el.className = 'floating-text';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.textContent = label || `+${points}`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 860);
    }
  }

  // ---- 4. 滑らかな慣性スクロール（Lenis） ----
  try {
    if (typeof Lenis !== 'undefined') {
      const lenis = new Lenis({ duration: 1.15, smoothWheel: true });
      function raf(time) {
        lenis.raf(time);
        requestAnimationFrame(raf);
      }
      requestAnimationFrame(raf);
    }
  } catch (e) {}

  // ---- 5. カード生成 & MapLibre GL 地図連携 ----
  const spots = Array.isArray(window.SPOTS) ? window.SPOTS : [];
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
          layers: [{ id: 'gsi-layer', type: 'raster', source: 'gsi' }]
        }
      });
      mapInstance.addControl(new maplibregl.NavigationControl(), 'top-right');
    }
  } catch (e) {}

  if (spotListEl) {
    spots.forEach(spot => {
      const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`;

      if (mapInstance && typeof maplibregl !== 'undefined') {
        const popup = new maplibregl.Popup({ offset: 22 }).setHTML(`
          <strong>${spot.name}</strong><br>
          <span style="font-size:0.76rem;opacity:0.7;">${spot.city}</span><br>
          <a class="popup-btn" href="${gmapUrl}" target="_blank" rel="noopener">Googleマップで開く ↗</a>
        `);

        const marker = new maplibregl.Marker({ color: '#00f5ff' })
          .setLngLat([spot.lng, spot.lat])
          .setPopup(popup)
          .addTo(mapInstance);

        marker.getElement().addEventListener('click', (e) => {
          highlightCard(spot.id);
          spawnBurst(e.clientX, e.clientY, 22);
          addScore(150, e.clientX, e.clientY, '📍 +150!');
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

      // 3Dチルト＆ホログラム光沢
      card.addEventListener('mousemove', (e) => {
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const rx = ((y / r.height) - 0.5) * -10;
        const ry = ((x / r.width) - 0.5) * 10;
        card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateY(-4px)`;
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
      });
      card.addEventListener('mouseleave', () => {
        card.style.transform = '';
      });

      card.addEventListener('click', (e) => {
        selectSpot(spot.id);
        spawnBurst(e.clientX, e.clientY, 20);
        addScore(100, e.clientX, e.clientY, '✨ +100!');
      });
      spotListEl.appendChild(card);
    });
  }

  function selectSpot(id) {
    const spot = spots.find(s => s.id === id);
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

  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const area = btn.dataset.area;
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      addScore(50, e.clientX, e.clientY, '⚡ FILTER!');

      let bounds = null;
      if (mapInstance && typeof maplibregl !== 'undefined') {
        bounds = new maplibregl.LngLatBounds();
      }
      let count = 0;

      spots.forEach(spot => {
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

      if (mapInstance && bounds && count > 0) {
        mapInstance.fitBounds(bounds, { padding: 70, maxZoom: 11.8, duration: 900 });
      }
    });
  });

  // ---- 6. GSAP スクロール連動アニメ ----
  function initScrollReveal() {
    if (typeof gsap === 'undefined') return;
    if (typeof ScrollTrigger !== 'undefined') gsap.registerPlugin(ScrollTrigger);

    gsap.from('.hero > *', {
      y: 26,
      opacity: 0,
      duration: 0.85,
      stagger: 0.1,
      ease: 'power3.out'
    });

    if (typeof ScrollTrigger !== 'undefined') {
      gsap.utils.toArray('.reveal').forEach(el => {
        gsap.from(el, {
          y: 34,
          opacity: 0,
          duration: 0.75,
          ease: 'power3.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true }
        });
      });
    }
  }

  // ---- 7. 桜吹雪 & キラキラ爆発＆波紋FX ----
  const sakuraCanvas = document.getElementById('sakura-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  let canvasW = window.innerWidth;
  let canvasH = window.innerHeight;

  const particles = [];
  const rings = [];
  const fxColors = ['#00f5ff', '#ff79c6', '#ffe600', '#50fa7b', '#ffffff'];

  function spawnBurst(x, y, count = 18) {
    rings.push({ x, y, r: 5, alpha: 0.85, color: fxColors[Math.floor(Math.random() * fxColors.length)] });
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.25;
      const speed = 2.4 + Math.random() * 5.2;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 4 + Math.random() * 7,
        alpha: 1,
        decay: 0.022 + Math.random() * 0.015,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.25,
        color: fxColors[Math.floor(Math.random() * fxColors.length)]
      });
    }
  }

  if (sakuraCanvas && fxCanvas) {
    const sCtx = sakuraCanvas.getContext('2d');
    const fCtx = fxCanvas.getContext('2d');

    function resize() {
      canvasW = sakuraCanvas.width = fxCanvas.width = window.innerWidth;
      canvasH = sakuraCanvas.height = fxCanvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    const petals = Array.from({ length: 34 }, () => createPetal(true));
    function createPetal(init = false) {
      return {
        x: Math.random() * canvasW,
        y: init ? Math.random() * canvasH : -16,
        size: 5 + Math.random() * 7,
        vy: 0.5 + Math.random() * 0.8,
        vx: -0.3 + Math.random() * 0.9,
        sway: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.025,
        tilt: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.45
      };
    }

    function animateSakura() {
      sCtx.clearRect(0, 0, canvasW, canvasH);
      petals.forEach((p, i) => {
        p.sway += 0.016;
        p.x += p.vx + Math.sin(p.sway) * 0.55;
        p.y += p.vy;
        p.angle += p.spin;
        p.tilt += 0.022;

        sCtx.save();
        sCtx.translate(p.x, p.y);
        sCtx.rotate(p.angle);
        sCtx.scale(1, Math.cos(p.tilt));
        sCtx.globalAlpha = p.alpha;
        sCtx.fillStyle = '#ff99cc';
        sCtx.beginPath();
        sCtx.moveTo(0, 0);
        sCtx.bezierCurveTo(-p.size, -p.size * 0.5, -p.size * 0.6, p.size * 1.1, 0, p.size);
        sCtx.bezierCurveTo(p.size * 0.6, p.size * 1.1, p.size, -p.size * 0.5, 0, 0);
        sCtx.fill();
        sCtx.restore();

        if (p.y > canvasH + 16 || p.x > canvasW + 24 || p.x < -24) petals[i] = createPetal(false);
      });
      requestAnimationFrame(animateSakura);
    }
    animateSakura();

    function drawStar(ctx, x, y, r, color, alpha, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        ctx.lineTo(0, -r);
        ctx.lineTo(r * 0.28, -r * 0.28);
        ctx.rotate(Math.PI / 2);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function spawnSparkle(x, y) {
      particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: (Math.random() - 0.5) * 1.6,
        vy: -0.6 - Math.random() * 1.4,
        r: 3 + Math.random() * 5,
        alpha: 0.95,
        decay: 0.032 + Math.random() * 0.02,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.16,
        color: fxColors[Math.floor(Math.random() * fxColors.length)]
      });
    }

    const ring = document.getElementById('cursor-ring');
    let mx = canvasW / 2, my = canvasH / 2, rx = mx, ry = my;
    window.addEventListener('pointermove', (e) => {
      mx = e.clientX;
      my = e.clientY;
      if (ring) ring.classList.toggle('is-hover', !!e.target.closest('a, button, .card'));
      spawnSparkle(mx, my);
    });
    function moveRing() {
      if (ring) {
        rx += (mx - rx) * 0.18;
        ry += (my - ry) * 0.18;
        ring.style.left = `${rx}px`;
        ring.style.top = `${ry}px`;
      }
      requestAnimationFrame(moveRing);
    }
    moveRing();

    window.addEventListener('click', (e) => {
      if (!e.target.closest('.card') && !e.target.closest('.filter-btn') && !e.target.closest('#sound-btn') && !e.target.closest('#opening-skip')) {
        spawnBurst(e.clientX, e.clientY, 18);
        addScore(20, e.clientX, e.clientY, '💥 +20');
      }
    });

    function animateFx() {
      fCtx.clearRect(0, 0, canvasW, canvasH);
      for (let i = rings.length - 1; i >= 0; i--) {
        const rp = rings[i];
        rp.r += 4.6;
        rp.alpha -= 0.035;
        if (rp.alpha <= 0) {
          rings.splice(i, 1);
          continue;
        }
        fCtx.save();
        fCtx.globalAlpha = rp.alpha;
        fCtx.strokeStyle = rp.color;
        fCtx.lineWidth = 2;
        fCtx.shadowColor = rp.color;
        fCtx.shadowBlur = 12;
        fCtx.beginPath();
        fCtx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        fCtx.stroke();
        fCtx.restore();
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.05;
        p.rot += p.vrot;
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        drawStar(fCtx, p.x, p.y, p.r, p.color, p.alpha, p.rot);
      }
      requestAnimationFrame(animateFx);
    }
    animateFx();
  }
})();
