/* Zëri i Qytetarëve — Offline Civic Module (100% external & strict-CSP compliant). */
(function () {
  'use strict';

  var MUNICIPALITIES = [
    'Prishtinë', 'Prizren', 'Pejë', 'Gjakovë', 'Mitrovicë e Jugut', 'Gjilan', 'Ferizaj', 'Vushtrri',
    'Podujevë', 'Suharekë', 'Rahovec', 'Drenas', 'Lipjan', 'Malishevë', 'Kamenicë', 'Viti',
    'Deçan', 'Istog', 'Klinë', 'Skenderaj', 'Dragash', 'Fushë Kosovë', 'Kaçanik', 'Shtime',
    'Obiliq', 'Leposaviq', 'Graçanicë', 'Hani i Elezit', 'Zveçan', 'Shtërpcë', 'Novobërdë', 'Zubin Potok',
    'Junik', 'Mamushë', 'Ranillug', 'Kllokot', 'Partesh', 'Mitrovicë e Veriut'
  ];

  // ── 1. Live Connectivity Monitor ───────────────────────────────────────────
  var netIndicator = document.getElementById('net-indicator');
  var netText = document.getElementById('net-text');
  var retryLink = document.getElementById('retry-link');

  function checkNetworkReachability() {
    if (!navigator.onLine) {
      if (netIndicator) netIndicator.classList.remove('online');
      if (netText) netText.textContent = 'Pa lidhje interneti — po monitorohet rikthimi i rrjetit...';
      return;
    }
    fetch('/version.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (res) {
        if (res.ok) {
          if (netIndicator) netIndicator.classList.add('online');
          if (netText) netText.textContent = 'Lidhja u rikthye me sukses — mund të hyni në platformë.';
          if (retryLink) retryLink.textContent = 'Hape Platformën Tani';
        }
      })
      .catch(function () {
        if (netIndicator) netIndicator.classList.remove('online');
      });
  }

  window.addEventListener('online', checkNetworkReachability);
  window.addEventListener('offline', checkNetworkReachability);
  setInterval(checkNetworkReachability, 6000);

  // ── 2. Tab Navigation ──────────────────────────────────────────────────────
  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
  var panels = {
    patrol: document.getElementById('panel-patrol'),
    quiz: document.getElementById('panel-quiz'),
    draft: document.getElementById('panel-draft')
  };

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-tab') || 'patrol';
      tabBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      Object.keys(panels).forEach(function (key) {
        if (panels[key]) panels[key].classList.toggle('active', key === target);
      });
    });
  });

  // ── 3. Patrulla e 38 Komunave (60fps Retina Canvas Civic Simulation) ──────
  var canvas = document.getElementById('civic-canvas');
  var stageWrap = document.getElementById('stage-wrap');
  var overlay = document.getElementById('stage-overlay');
  var ovKicker = document.getElementById('ov-kicker');
  var ovTitle = document.getElementById('ov-title');
  var ovSub = document.getElementById('ov-sub');
  var startBtn = document.getElementById('start-game-btn');

  var hudMuni = document.getElementById('hud-muni');
  var hudCombo = document.getElementById('hud-combo');
  var hudShield = document.getElementById('hud-shield');
  var hudScore = document.getElementById('hud-score');
  var hudBest = document.getElementById('hud-best');
  var hudSpeed = document.getElementById('hud-speed');

  var BEST_KEY = 'zeri_offline_patrol_best_v2';
  var bestScore = Number(localStorage.getItem(BEST_KEY) || '0') || 0;
  if (hudBest) hudBest.textContent = String(bestScore);

  if (canvas && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var W = 760;
    var H = 340;
    var GROUND_Y = 278;

    function fitCanvas() {
      var rect = stageWrap.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(320, Math.round(rect.width));
      H = Math.max(220, Math.round(rect.height));
      GROUND_Y = Math.round(H * 0.81);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    fitCanvas();
    window.addEventListener('resize', fitCanvas);

    var state = {
      running: false,
      score: 0,
      verifiedCount: 0,
      combo: 1,
      speed: 310,
      distance: 0,
      shield: false,
      spawnTimer: 0.9,
      tokenTimer: 1.3,
      lastTs: 0,
      player: { x: 84, y: 0, vy: 0, w: 46, h: 24, jumps: 0 },
      obstacles: [],
      tokens: [],
      particles: [],
      stars: Array.from({ length: 28 }, function (_, i) {
        return { x: (i * 97) % 760, y: 18 + ((i * 53) % 120), r: (i % 3 === 0) ? 1.6 : 1.0 };
      })
    };

    function currentMuniIndex() {
      return Math.min(MUNICIPALITIES.length - 1, Math.floor(state.score / 55));
    }

    function updateHud() {
      var idx = currentMuniIndex();
      var pts = Math.floor(state.score);
      if (hudMuni) hudMuni.textContent = 'Komuna ' + (idx + 1) + '/38 · ' + MUNICIPALITIES[idx];
      if (hudCombo) hudCombo.textContent = 'Seria x' + state.combo;
      if (hudShield) hudShield.hidden = !state.shield;
      if (hudScore) hudScore.textContent = String(pts);
      if (hudSpeed) hudSpeed.textContent = 'Shpejtësia ' + (state.speed / 310).toFixed(1) + 'x';
      if (pts > bestScore) {
        bestScore = pts;
        try { localStorage.setItem(BEST_KEY, String(bestScore)); } catch (e) { /* ignore */ }
        if (hudBest) hudBest.textContent = String(bestScore);
      }
    }

    function emitSparks(x, y, color, count) {
      for (var i = 0; i < count; i++) {
        state.particles.push({
          x: x,
          y: y,
          vx: (Math.random() - 0.5) * 180,
          vy: -40 - Math.random() * 140,
          life: 0.45 + Math.random() * 0.25,
          color: color
        });
      }
    }

    function startGame() {
      fitCanvas();
      state.running = true;
      state.score = 0;
      state.verifiedCount = 0;
      state.combo = 1;
      state.speed = 310;
      state.distance = 0;
      state.shield = false;
      state.spawnTimer = 0.85;
      state.tokenTimer = 1.1;
      state.player.y = GROUND_Y - state.player.h;
      state.player.vy = 0;
      state.player.jumps = 0;
      state.obstacles = [];
      state.tokens = [];
      state.particles = [];
      state.lastTs = performance.now();
      if (overlay) overlay.classList.add('hidden');
      updateHud();
      requestAnimationFrame(loop);
    }

    function endGame() {
      state.running = false;
      var pts = Math.floor(state.score);
      var idx = currentMuniIndex();
      var muniName = MUNICIPALITIES[idx];
      if (ovKicker) ovKicker.textContent = 'Raporti i Itinerarit · ' + (idx + 1) + ' nga 38 Komuna të Kaluara';
      if (ovTitle) ovTitle.textContent = 'Itinerari Përfundoi — ' + pts + ' Pikë';
      if (ovSub) {
        ovSub.textContent =
          'Njësia arriti deri në Komunën e ' + muniName + ' me ' + state.verifiedCount +
          ' pika infrastrukture të verifikuara. Rekordi juaj personal në këtë pajisje: ' + bestScore + ' pikë.';
      }
      if (startBtn) startBtn.textContent = 'Nis Itinerar të Ri';
      if (overlay) overlay.classList.remove('hidden');
    }

    function jump() {
      if (!state.running) return;
      if (state.player.jumps < 2) {
        state.player.vy = state.player.jumps === 0 ? -520 : -455;
        state.player.jumps += 1;
        emitSparks(state.player.x + 12, state.player.y + state.player.h, '#60a5fa', 6);
      }
    }

    function fastDrop() {
      if (!state.running) return;
      if (state.player.y < GROUND_Y - state.player.h) {
        state.player.vy = Math.max(state.player.vy, 620);
      }
    }

    function drawBackdrop() {
      var grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#061022');
      grad.addColorStop(0.68, '#0d1f3c');
      grad.addColorStop(1, '#091426');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      for (var i = 0; i < state.stars.length; i++) {
        var st = state.stars[i];
        var sx = ((st.x - state.distance * 0.04) % W + W) % W;
        ctx.beginPath();
        ctx.arc(sx, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(15, 34, 64, 0.85)';
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      var ridgeOffset = (state.distance * 0.12) % 240;
      for (var rx = -240; rx <= W + 240; rx += 120) {
        var px = rx - ridgeOffset;
        ctx.lineTo(px, GROUND_Y - 68);
        ctx.lineTo(px + 60, GROUND_Y - 104);
      }
      ctx.lineTo(W, GROUND_Y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(10, 22, 42, 0.92)';
      var cityOffset = (state.distance * 0.28) % 180;
      var heights = [34, 54, 42, 68, 38, 58];
      for (var cx = -180; cx < W + 180; cx += 180) {
        for (var b = 0; b < heights.length; b++) {
          var bx = cx - cityOffset + b * 30;
          var bh = heights[b];
          ctx.fillRect(bx, GROUND_Y - bh, 24, bh);
        }
      }

      ctx.fillStyle = '#0b1629';
      ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.lineTo(W, GROUND_Y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
      var dashOffset = state.distance % 48;
      for (var dx = -48; dx < W + 48; dx += 48) {
        ctx.fillRect(dx - dashOffset, GROUND_Y + 18, 24, 3);
      }
    }

    function drawPlayer() {
      var p = state.player;
      var beam = ctx.createLinearGradient(p.x + p.w, p.y + 12, p.x + p.w + 95, p.y + 20);
      beam.addColorStop(0, 'rgba(96, 165, 250, 0.30)');
      beam.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(p.x + p.w, p.y + 8);
      ctx.lineTo(p.x + p.w + 95, p.y - 4);
      ctx.lineTo(p.x + p.w + 95, p.y + p.h + 10);
      ctx.lineTo(p.x + p.w, p.y + p.h - 2);
      ctx.closePath();
      ctx.fill();

      if (state.shield) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x - 5, p.y - 5, p.w + 10, p.h + 10, 10);
        ctx.stroke();
      }

      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.roundRect(p.x, p.y + 5, p.w, p.h - 5, 6);
      ctx.fill();

      ctx.fillStyle = '#93c5fd';
      ctx.beginPath();
      ctx.roundRect(p.x + 12, p.y, 22, 10, 4);
      ctx.fill();

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(p.x + 4, p.y + 13, p.w - 10, 3);
      ctx.fillRect(p.x + 20, p.y - 3, 7, 3);

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(p.x + 11, p.y + p.h, 5, 0, Math.PI * 2);
      ctx.arc(p.x + p.w - 11, p.y + p.h, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(p.x + 11, p.y + p.h, 2, 0, Math.PI * 2);
      ctx.arc(p.x + p.w - 11, p.y + p.h, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    function renderFrame() {
      drawBackdrop();

      for (var t = 0; t < state.tokens.length; t++) {
        var tk = state.tokens[t];
        ctx.fillStyle = tk.kind === 'shield' ? '#38bdf8' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(tk.x, tk.y, tk.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      for (var i = 0; i < state.obstacles.length; i++) {
        var ob = state.obstacles[i];
        ctx.fillStyle = ob.kind === 'aerial' ? '#e11d48' : '#f97316';
        ctx.beginPath();
        ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 5);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(ob.x + 4, ob.y + 5, ob.w - 8, 4);
      }

      drawPlayer();

      for (var k = 0; k < state.particles.length; k++) {
        var pt = state.particles[k];
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
        ctx.fillRect(pt.x, pt.y, 3, 3);
      }
      ctx.globalAlpha = 1;
    }

    function overlaps(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function loop(ts) {
      if (!state.running) return;
      var dt = Math.min(0.05, Math.max(0.001, (ts - state.lastTs) / 1000));
      state.lastTs = ts;

      state.speed = Math.min(640, 310 + state.score * 0.42);
      state.distance += state.speed * dt;
      state.score += dt * 14 * (1 + (state.combo - 1) * 0.15);

      var p = state.player;
      p.vy += 1380 * dt;
      p.y += p.vy * dt;
      if (p.y >= GROUND_Y - p.h) {
        p.y = GROUND_Y - p.h;
        p.vy = 0;
        p.jumps = 0;
      }

      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        var isAerial = state.score > 70 && Math.random() < 0.32;
        var ow = isAerial ? 34 : (22 + Math.round(Math.random() * 16));
        var oh = isAerial ? 20 : (24 + Math.round(Math.random() * 18));
        var oy = isAerial ? (GROUND_Y - p.h - 34) : (GROUND_Y - oh);
        state.obstacles.push({ x: W + 20, y: oy, w: ow, h: oh, kind: isAerial ? 'aerial' : 'ground' });
        state.spawnTimer = Math.max(0.62, 1.38 - (state.speed - 310) / 700) + Math.random() * 0.45;
      }

      state.tokenTimer -= dt;
      if (state.tokenTimer <= 0) {
        var giveShield = !state.shield && state.score > 90 && Math.random() < 0.14;
        state.tokens.push({
          x: W + 30,
          y: GROUND_Y - 46 - Math.round(Math.random() * 58),
          r: 8,
          kind: giveShield ? 'shield' : 'point'
        });
        state.tokenTimer = 1.0 + Math.random() * 0.9;
      }

      var pBox = { x: p.x + 3, y: p.y + 2, w: p.w - 6, h: p.h - 3 };
      for (var t = state.tokens.length - 1; t >= 0; t--) {
        var tk = state.tokens[t];
        tk.x -= state.speed * dt;
        var tBox = { x: tk.x - tk.r, y: tk.y - tk.r, w: tk.r * 2, h: tk.r * 2 };
        if (overlaps(pBox, tBox)) {
          if (tk.kind === 'shield') {
            state.shield = true;
            emitSparks(tk.x, tk.y, '#38bdf8', 12);
          } else {
            state.verifiedCount += 1;
            state.combo = Math.min(4, state.combo + 1);
            state.score += 12 * state.combo;
            emitSparks(tk.x, tk.y, '#fbbf24', 10);
          }
          state.tokens.splice(t, 1);
          continue;
        }
        if (tk.x < -30) {
          state.combo = 1;
          state.tokens.splice(t, 1);
        }
      }

      for (var i = state.obstacles.length - 1; i >= 0; i--) {
        var ob = state.obstacles[i];
        ob.x -= state.speed * dt;
        if (overlaps(pBox, ob)) {
          if (state.shield) {
            state.shield = false;
            state.obstacles.splice(i, 1);
            emitSparks(ob.x, ob.y, '#fbbf24', 16);
            continue;
          }
          emitSparks(p.x + p.w / 2, p.y + p.h / 2, '#f43f5e', 18);
          updateHud();
          renderFrame();
          endGame();
          return;
        }
        if (ob.x + ob.w < -20) {
          state.obstacles.splice(i, 1);
        }
      }

      for (var k = state.particles.length - 1; k >= 0; k--) {
        var pt = state.particles[k];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) state.particles.splice(k, 1);
      }

      updateHud();
      renderFrame();
      requestAnimationFrame(loop);
    }

    state.player.y = GROUND_Y - state.player.h;
    renderFrame();

    if (startBtn) startBtn.addEventListener('click', startGame);
    if (stageWrap) {
      stageWrap.addEventListener('pointerdown', function (e) {
        if (e.target === startBtn) return;
        if (!state.running) return;
        jump();
      });
    }
    window.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (state.running) {
          e.preventDefault();
          jump();
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        if (state.running) {
          e.preventDefault();
          fastDrop();
        }
      }
    });
  }

  // ── 4. Kuizi Qytetar & Kushtetues i Kosovës (12 Verified Civic Questions) ──
  var QUIZ_BANK = [
    {
      cat: 'Organizimi Komunal',
      q: 'Sa komuna ka gjithsej Republika e Kosovës të mbuluara në platformën Zëri i Qytetarëve?',
      opts: ['30 komuna', '34 komuna', '38 komuna', '42 komuna'],
      ans: 2,
      exp: 'Kosova përbëhet nga 38 komuna zyrtare, secila me faqen, statistikat dhe drejtoritë përkatëse të raportimit në platformë.'
    },
    {
      cat: 'Mbrojtja e të Dhënave',
      q: 'Cili ligj në Republikën e Kosovës garanton mbrojtjen e të dhënave personale të qytetarëve gjatë raportimit?',
      opts: ['Ligji Nr. 06/L-082', 'Ligji Nr. 02/L-10', 'Ligji Nr. 01/L-04', 'Rregullorja e Trafikut'],
      ans: 0,
      exp: 'Ligji Nr. 06/L-082 për Mbrojtjen e të Dhënave Personale mbron privatësinë e raportuesve dhe ndalon publikimin e të dhënave të ndjeshme.'
    },
    {
      cat: 'Siguria & Emergjencat',
      q: 'Cili është numri unik evropian dhe kombëtar i emergjencave që funksionon pa pagesë edhe pa internet?',
      opts: ['118', '112', '100', '911'],
      ans: 1,
      exp: 'Numri 112 koordinon menjëherë Policinë (192), Zjarrfikësit (193) dhe Urgjencën Mjekësore (194) në gjithë territorin e Kosovës.'
    },
    {
      cat: 'Transparenca Publike',
      q: 'Çfarë përfaqëson kodi me prefiksin "ZQ-" që merr qytetari pas dërgimit të një raportimi?',
      opts: ['Kodin postar të komunës', 'Track ID unik për ndjekjen publike të lëndës', 'Numrin e faturës komunale', 'Fjalëkalimin e llogarisë'],
      ans: 1,
      exp: 'Track ID (ZQ-YYYYMMDD-...) lejon ndjekjen hap pas hapi të statusit të raportimit nga pranimi deri te zgjidhja në terren.'
    },
    {
      cat: 'Trashëgimia & Gjeografia',
      q: 'Cili vargmal madhor shtrihet në perëndim të Kosovës përgjatë Pejës, Deçanit dhe Istogut?',
      opts: ['Bjeshkët e Nemuna', 'Malet e Karadakut', 'Kopaoniku', 'Malet e Rodopeve'],
      ans: 0,
      exp: 'Parku Kombëtar "Bjeshkët e Nemuna" përfshin Grykën e Rugovës dhe majat më të larta alpine në perëndim të Kosovës.'
    },
    {
      cat: 'Trashëgimia Arkeologjike',
      q: 'Afër cilit qytet ndodhet parku arkeologjik antik dardan-romak "Ulpiana"?',
      opts: ['Afër Prizrenit', 'Afër Prishtinës / Graçanicës', 'Afër Gjakovës', 'Afër Mitrovicës'],
      ans: 1,
      exp: 'Ulpiana (Justiniana Secunda) shtrihet pak kilometra në juglindje të Prishtinës dhe është një nga qendrat më të rëndësishme arkeologjike.'
    },
    {
      cat: 'Shërbimet Publike',
      q: 'Cila drejtori komunale trajton zakonisht dëmtimet e asfaltit, trotuareve dhe sinjalistikës lokale?',
      opts: ['Drejtoria për Kulturë', 'Drejtoria e Infrastrukturës / Shërbimeve Publike', 'Drejtoria e Financave', 'Zyra e Gjendjes Civile'],
      ans: 1,
      exp: 'Drejtoria e Infrastrukturës dhe Shërbimeve Publike mirëmban rrugët lokale, ndriçimin publik dhe hapësirat urbane.'
    },
    {
      cat: 'Historia & Kultura',
      q: 'Në cilin qytet historik u mbajt Kuvendi Themelues i Lidhjes Shqiptare më 10 Qershor 1878?',
      opts: ['Në Pejë', 'Në Prizren', 'Në Vushtrri', 'Në Gjilan'],
      ans: 1,
      exp: 'Kompleksi Monumental i Lidhjes Shqiptare të Prizrenit (1878) është monument i trashëgimisë kombëtare në zemër të Prizrenit.'
    },
    {
      cat: 'Mjedisi & Ujërat',
      q: 'Cili lumë buron në Bjeshkët e Radavcit afër Pejës dhe përshkon Rrafshin e Dukagjinit?',
      opts: ['Drini i Bardhë', 'Morava e Binçës', 'Sitnica', 'Lumi Llap'],
      ans: 0,
      exp: 'Drini i Bardhë buron te Ujëvara e Drinit në Radavc të Pejës dhe është lumi më i gjatë në Republikën e Kosovës.'
    },
    {
      cat: 'Kujdesi Shëndetësor',
      q: 'Si quhen qendrat e kujdesit parësor shëndetësor që veprojnë në çdo komunë të Kosovës?',
      opts: ['QKMF (Qendra Kryesore e Mjekësisë Familjare)', 'ATK', 'KEDS', 'ARBK'],
      ans: 0,
      exp: 'QKMF dhe njësitë e saj ofrojnë shërbime parësore mjekësore për qytetarët në të 38 komunat.'
    },
    {
      cat: 'Pjesëmarrja Qytetare',
      q: 'Çfarë ndodh me një raportim anonim në Zëri i Qytetarëve lidhur me identitetin e raportuesit?',
      opts: ['Emri publikohet në hartë', 'Identiteti nuk shfaqet kurrë publikisht në regjistër apo hartë', 'Fshihet pas 1 ore', 'Dërgohet në rrjete sociale'],
      ans: 1,
      exp: 'Raportimet anonime mbrojnë plotësisht sinjalizuesin: publikisht shfaqen vetëm problemi, komuna dhe ecuria institucionale.'
    },
    {
      cat: 'Arkitektura Kombëtare',
      q: 'Cili institucion kulturor në qendër të Prishtinës njihet ndërkombëtarisht për kupolat e tij karakteristike metalike?',
      opts: ['Biblioteka Kombëtare e Kosovës "Pjetër Bogdani"', 'Stacioni i Autobusëve', 'Pallati i Rinisë', 'Muzeu Etnologjik'],
      ans: 0,
      exp: 'Biblioteka Kombëtare "Pjetër Bogdani", e përuruar më 1982 me 99 kupola të bardha, është simbol arkitekturor i kryeqytetit.'
    }
  ];

  var QUIZ_BEST_KEY = 'zeri_offline_quiz_best_v2';
  var quizBest = Number(localStorage.getItem(QUIZ_BEST_KEY) || '0') || 0;
  var quizIdx = 0;
  var quizScore = 0;

  var qCat = document.getElementById('quiz-cat');
  var qProg = document.getElementById('quiz-progress');
  var qScoreEl = document.getElementById('quiz-score');
  var qBestEl = document.getElementById('quiz-best');
  var qTitle = document.getElementById('quiz-q');
  var qOpts = document.getElementById('quiz-opts');
  var qExp = document.getElementById('quiz-explain');
  var qNext = document.getElementById('quiz-next-btn');

  if (qBestEl) qBestEl.textContent = quizBest + '/' + QUIZ_BANK.length;

  function renderQuizQuestion() {
    var item = QUIZ_BANK[quizIdx];
    if (!item || !qOpts || !qTitle) return;
    if (qCat) qCat.textContent = item.cat;
    if (qProg) qProg.textContent = 'Pyetja ' + (quizIdx + 1) + ' / ' + QUIZ_BANK.length;
    if (qScoreEl) qScoreEl.textContent = String(quizScore);
    qTitle.textContent = item.q;
    qOpts.innerHTML = '';
    if (qExp) {
      qExp.classList.remove('visible');
      qExp.textContent = '';
    }
    if (qNext) qNext.hidden = true;

    item.opts.forEach(function (optText, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-opt';
      btn.textContent = optText;
      btn.addEventListener('click', function () {
        var all = Array.prototype.slice.call(qOpts.querySelectorAll('.quiz-opt'));
        all.forEach(function (b, bIdx) {
          b.disabled = true;
          if (bIdx === item.ans) b.classList.add('correct');
        });
        if (idx === item.ans) {
          quizScore += 1;
          if (qScoreEl) qScoreEl.textContent = String(quizScore);
          if (quizScore > quizBest) {
            quizBest = quizScore;
            try { localStorage.setItem(QUIZ_BEST_KEY, String(quizBest)); } catch (e) { /* ignore */ }
            if (qBestEl) qBestEl.textContent = quizBest + '/' + QUIZ_BANK.length;
          }
        } else {
          btn.classList.add('wrong');
        }
        if (qExp) {
          qExp.textContent = item.exp;
          qExp.classList.add('visible');
        }
        if (qNext) {
          qNext.textContent = quizIdx + 1 < QUIZ_BANK.length ? 'Pyetja Tjetër' : 'Rinis Kuizin';
          qNext.hidden = false;
        }
      });
      qOpts.appendChild(btn);
    });
  }

  if (qNext) {
    qNext.addEventListener('click', function () {
      if (quizIdx + 1 < QUIZ_BANK.length) {
        quizIdx += 1;
      } else {
        quizIdx = 0;
        quizScore = 0;
      }
      renderQuizQuestion();
    });
  }
  renderQuizQuestion();

  // ── 5. Offline Field Draft Pad (Local Device Memo) ─────────────────────────
  var DRAFT_KEY = 'zeri_offline_report_memo_v1';
  var muniSelect = document.getElementById('draft-muni');
  var titleInput = document.getElementById('draft-title');
  var bodyInput = document.getElementById('draft-body');
  var saveDraftBtn = document.getElementById('draft-save-btn');
  var copyDraftBtn = document.getElementById('draft-copy-btn');
  var draftStatus = document.getElementById('draft-status');

  if (muniSelect) {
    MUNICIPALITIES.forEach(function (m) {
      var opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      muniSelect.appendChild(opt);
    });
  }

  try {
    var savedRaw = localStorage.getItem(DRAFT_KEY);
    if (savedRaw) {
      var parsed = JSON.parse(savedRaw);
      if (muniSelect && parsed.muni) muniSelect.value = parsed.muni;
      if (titleInput && parsed.title) titleInput.value = parsed.title;
      if (bodyInput && parsed.body) bodyInput.value = parsed.body;
      if (draftStatus && parsed.savedAt) {
        draftStatus.textContent = 'Shënimi i fundit i ruajtur në pajisje: ' + parsed.savedAt;
      }
    }
  } catch (e) { /* ignore */ }

  if (saveDraftBtn) {
    saveDraftBtn.addEventListener('click', function () {
      var payload = {
        muni: muniSelect ? muniSelect.value : 'Prishtinë',
        title: titleInput ? titleInput.value.trim() : '',
        body: bodyInput ? bodyInput.value.trim() : '',
        savedAt: new Date().toLocaleTimeString('sq-AL', { hour: '2-digit', minute: '2-digit' })
      };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
        if (draftStatus) draftStatus.textContent = 'U ruajt me sukses në pajisje (' + payload.savedAt + ').';
      } catch (e) {
        if (draftStatus) draftStatus.textContent = 'Memoria lokale nuk lejoi ruajtjen.';
      }
    });
  }

  if (copyDraftBtn) {
    copyDraftBtn.addEventListener('click', function () {
      var text =
        'Komuna: ' + (muniSelect ? muniSelect.value : '') + '\n' +
        'Vendndodhja/Titulli: ' + (titleInput ? titleInput.value.trim() : '') + '\n' +
        'Përshkrimi: ' + (bodyInput ? bodyInput.value.trim() : '');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          if (draftStatus) draftStatus.textContent = 'Teksti i raportimit u kopjua — gati për ngjitje te /raporto.';
        });
      }
    });
  }
})();
