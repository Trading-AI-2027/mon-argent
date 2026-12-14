/* Intro immersive « Trading - AI ».
   Les chiffres affichés sont décoratifs : aucun gain ni rendement.
   Les prix BTC/ETH/SOL viennent de Bitvavo si disponibles, sinon « — ». */
window.__introMain = function () {
  var KEY = 'introVue';
  try { if (sessionStorage.getItem(KEY)) { window.__introEnd(); return; } } catch (e) {}
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { window.__introEnd(); return; }
  try { sessionStorage.setItem(KEY, '1'); } catch (e) {}

  var DUR = 6.2; // secondes
  var done = false, raf = 0, startT = 0;
  var prices = { BTC: null, ETH: null, SOL: null, XRP: null };
  var host = location.host || 'trading-ai-2027.github.io';
  var URLTXT = host + location.pathname;

  // ---------- calque ----------
  var css = document.createElement('style');
  css.textContent =
    '#intro{position:fixed;inset:0;z-index:4000;background:#000;overflow:hidden;transition:opacity .7s ease}' +
    '#intro canvas{position:absolute;inset:0;width:100%;height:100%;display:block}' +
    '#intro .skip{position:absolute;right:calc(16px + env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));z-index:2;min-height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.45);color:rgba(255,255,255,.8);font:500 14px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;cursor:pointer;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}' +
    '#intro .skip:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
    '#intro .veil{position:absolute;inset:0;background:#000;opacity:1;transition:opacity 1s ease;pointer-events:none;z-index:1}' +
    'body.intro-on{overflow:hidden}body.intro-on main,body.intro-on #nav,body.intro-on #menubtn{transform:scale(1.04);opacity:0}' +
    'body.intro-off main,body.intro-off #nav,body.intro-off #menubtn{transition:transform .8s cubic-bezier(.2,.7,.2,1),opacity .6s ease}';
  document.head.appendChild(css);
  var box = document.createElement('div'); box.id = 'intro';
  var veil = document.createElement('div'); veil.className = 'veil';
  var skip = document.createElement('button'); skip.className = 'skip'; skip.type = 'button'; skip.textContent = 'Passer l’intro';
    box.appendChild(veil);
  function mount() { document.body.appendChild(box); document.body.classList.add('intro-on'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  skip.addEventListener('click', finish);
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', k); finish(); } });

  function finish() {
    if (done) return; done = true;
    cancelAnimationFrame(raf);
    document.body.classList.add('intro-off');
    document.body.classList.remove('intro-on');
    box.style.opacity = '0';
    setTimeout(function () { box.remove(); document.body.classList.remove('intro-off'); if (window.__introGL) window.__introGL(); }, 750);
    setTimeout(window.__introEnd, 500);
  }

  // vrais prix si Bitvavo répond vite, sinon tirets
  try {
    fetch('https://api.bitvavo.com/v2/ticker/price').then(function (r) { return r.json(); }).then(function (a) {
      a.forEach(function (o) { var m = /^([A-Z]+)-EUR$/.exec(o.market); if (m && m[1] in prices) prices[m[1]] = +o.price; });
    }).catch(function () {});
  } catch (e) {}
  var fmt = function (v) { return v == null ? '—' : v.toLocaleString('fr-BE', { maximumFractionDigits: v < 10 ? 4 : 2 }) + ' €'; };

  // ---------- série décorative de bougies (marche aléatoire, sans valeurs) ----------
  function makeCandles(n, seed) {
    var s = seed, rnd = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    var out = [], p = 50;
    for (var i = 0; i < n; i++) {
      var o = p, c = p + (rnd() - 0.48) * 6, h = Math.max(o, c) + rnd() * 3, l = Math.min(o, c) - rnd() * 3;
      out.push([o, h, l, c]); p = c;
    }
    return out;
  }
  var CANDLES = makeCandles(48, 7), SIDE1 = makeCandles(40, 21), SIDE2 = makeCandles(40, 99);

  // ---------- dessin de l'écran de l'appli (partagé 3D et 2D) ----------
  function drawCandles(g, data, x, y, w, h, upto) {
    var mn = Infinity, mx = -Infinity;
    data.forEach(function (d) { mn = Math.min(mn, d[2]); mx = Math.max(mx, d[1]); });
    var sp = mx - mn || 1, cw = w / data.length;
    var Y = function (v) { return y + h - (v - mn) / sp * h; };
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
    for (var k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x, y + h * k / 4); g.lineTo(x + w, y + h * k / 4); g.stroke(); }
    var n = Math.min(data.length, Math.floor(upto));
    for (var i = 0; i < n; i++) {
      var d = data[i], up = d[3] >= d[0], cx = x + i * cw + cw / 2;
      g.strokeStyle = g.fillStyle = up ? '#22c55e' : '#ef4444';
      g.beginPath(); g.moveTo(cx, Y(d[1])); g.lineTo(cx, Y(d[2])); g.stroke();
      var t = Y(Math.max(d[0], d[3])), b = Y(Math.min(d[0], d[3]));
      g.fillRect(cx - cw * 0.32, t, cw * 0.64, Math.max(2, b - t));
    }
  }
  function drawLogo(g, x, y, s, prog) {
    // une ligne de cours se dessine puis forme le logo
    var pts = [[0, .7], [.12, .55], [.22, .62], [.36, .3], [.48, .45], [.62, .15], [.74, .32], [.88, .05], [1, .12]];
    g.lineWidth = s * 0.06; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#22c55e';
    g.shadowColor = '#22c55e'; g.shadowBlur = s * 0.25;
    g.beginPath();
    var tot = pts.length - 1, upto = prog * tot;
    for (var i = 0; i <= tot && i <= upto + 1; i++) {
      var p = pts[i], q = i > upto ? pts[i - 1] : null, f = i > upto ? upto - (i - 1) : 1;
      var px = q ? q[0] + (p[0] - q[0]) * f : p[0], py = q ? q[1] + (p[1] - q[1]) * f : p[1];
      if (i === 0) g.moveTo(x + px * s, y + py * s * 0.6); else g.lineTo(x + px * s, y + py * s * 0.6);
    }
    g.stroke(); g.shadowBlur = 0;
    var a = Math.max(0, Math.min(1, (prog - 0.7) / 0.3));
    g.globalAlpha = a; g.fillStyle = '#f4f4f5';
    g.font = '700 ' + Math.round(s * 0.26) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    g.fillText('Trading - AI', x + s * 1.12, y + s * 0.42);
    g.globalAlpha = 1;
  }
  function drawApp(g, W, H, t) {
    // t : secondes depuis le début
    g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, W, H);
    // barre de navigateur
    var bh = H * 0.07;
    g.fillStyle = '#1b1b1f'; g.fillRect(0, 0, W, bh);
    ['#ef4444', '#eab308', '#22c55e'].forEach(function (c, i) { g.fillStyle = c; g.beginPath(); g.arc(bh * 0.5 + i * bh * 0.45, bh / 2, bh * 0.13, 0, 7); g.fill(); });
    g.fillStyle = '#26262b'; var ux = bh * 1.9, uw = W - ux - bh * 0.6;
    g.beginPath(); if (g.roundRect) g.roundRect(ux, bh * 0.2, uw, bh * 0.6, bh * 0.3); else g.rect(ux, bh * 0.2, uw, bh * 0.6); g.fill();
    g.fillStyle = '#9a9ca5'; g.font = Math.round(bh * 0.34) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    var typed = URLTXT.slice(0, Math.floor(Math.min(1, t / 0.9) * URLTXT.length));
    g.fillText('🔒 ' + typed, ux + bh * 0.3, bh * 0.62);
    // logo
    drawLogo(g, W * 0.04, bh + H * 0.05, H * 0.12, Math.min(1, Math.max(0, (t - 0.5) / 1.4)));
    // indicateur IA
    var dots = '.'.repeat(1 + Math.floor(t * 3) % 3);
    g.fillStyle = '#22c55e'; g.beginPath(); g.arc(W * 0.66, bh + H * 0.11, H * 0.012, 0, 7); g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6); g.fill(); g.globalAlpha = 1;
    g.fillStyle = '#9a9ca5'; g.font = Math.round(H * 0.035) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    g.fillText('Analyse IA en cours' + dots, W * 0.68, bh + H * 0.122);
    // graphique en chandeliers
    var cy = bh + H * 0.22, chh = H * 0.56;
    g.fillStyle = '#121214'; g.fillRect(W * 0.03, cy, W * 0.6, chh);
    drawCandles(g, CANDLES, W * 0.05, cy + chh * 0.08, W * 0.56, chh * 0.84, Math.max(0, (t - 0.9) * 26));
    // liste des cryptos
    var lx = W * 0.66, lw = W * 0.31, rows = [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['XRP', 'XRP']];
    rows.forEach(function (r, i) {
      var ry = cy + i * chh * 0.25;
      if (t < 1 + i * 0.25) return;
      g.fillStyle = '#121214'; g.fillRect(lx, ry, lw, chh * 0.22);
      g.fillStyle = '#f4f4f5'; g.font = '600 ' + Math.round(H * 0.036) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
      g.fillText(r[0], lx + lw * 0.06, ry + chh * 0.09);
      g.fillStyle = '#9a9ca5'; g.font = Math.round(H * 0.028) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
      g.fillText(r[1], lx + lw * 0.06, ry + chh * 0.17);
      var flick = Math.floor(t * 4 + i) % 5 === 0;
      g.fillStyle = flick ? '#22c55e' : '#f4f4f5'; g.font = '600 ' + Math.round(H * 0.032) + 'px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
      var txt = fmt(prices[r[0]]); var tw = g.measureText(txt).width;
      g.fillText(txt, lx + lw * 0.94 - tw, ry + chh * 0.13);
    });
  }

  // version portrait (téléphone) : l'appli dans un écran de téléphone
  function drawAppPortrait(g, W, H, t) {
    var F = '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, W, H);
    var bh = H * 0.075;
    g.fillStyle = '#1b1b1f'; var ux = W * 0.08, uw = W * 0.84;
    g.beginPath(); if (g.roundRect) g.roundRect(ux, bh * 0.35, uw, bh * 0.55, bh * 0.27); else g.rect(ux, bh * 0.35, uw, bh * 0.55); g.fill();
    g.fillStyle = '#9a9ca5'; g.font = Math.round(bh * 0.28) + 'px ' + F;
    var typed = URLTXT.slice(0, Math.floor(Math.min(1, t / 0.9) * URLTXT.length));
    g.fillText('🔒 ' + typed, ux + bh * 0.3, bh * 0.72);
    drawLogo(g, W * 0.07, bh + H * 0.035, H * 0.075, Math.min(1, Math.max(0, (t - 0.5) / 1.4)));
    var dots = '.'.repeat(1 + Math.floor(t * 3) % 3);
    g.fillStyle = '#22c55e'; g.beginPath(); g.arc(W * 0.09, bh + H * 0.16, H * 0.007, 0, 7); g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6); g.fill(); g.globalAlpha = 1;
    g.fillStyle = '#9a9ca5'; g.font = Math.round(H * 0.024) + 'px ' + F;
    g.fillText('Analyse IA en cours' + dots, W * 0.12, bh + H * 0.168);
    var cy = bh + H * 0.2, chh = H * 0.33;
    g.fillStyle = '#121214'; g.fillRect(W * 0.05, cy, W * 0.9, chh);
    drawCandles(g, CANDLES, W * 0.08, cy + chh * 0.08, W * 0.84, chh * 0.84, Math.max(0, (t - 0.9) * 26));
    var rows = [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['XRP', 'XRP']], ly = cy + chh + H * 0.03, rh = H * 0.075;
    rows.forEach(function (r, i) {
      if (t < 1 + i * 0.25) return;
      var ry = ly + i * (rh + H * 0.012);
      g.fillStyle = '#121214'; g.fillRect(W * 0.05, ry, W * 0.9, rh);
      g.fillStyle = '#f4f4f5'; g.font = '600 ' + Math.round(H * 0.024) + 'px ' + F; g.fillText(r[0], W * 0.09, ry + rh * 0.45);
      g.fillStyle = '#9a9ca5'; g.font = Math.round(H * 0.018) + 'px ' + F; g.fillText(r[1], W * 0.09, ry + rh * 0.78);
      var flick = Math.floor(t * 4 + i) % 5 === 0;
      g.fillStyle = flick ? '#22c55e' : '#f4f4f5'; g.font = '600 ' + Math.round(H * 0.022) + 'px ' + F;
      var txt = fmt(prices[r[0]]); var tw = g.measureText(txt).width; g.fillText(txt, W * 0.91 - tw, ry + rh * 0.6);
    });
  }
  function drawSide(g, W, H, data, t, hue) {
    g.fillStyle = '#08090b'; g.fillRect(0, 0, W, H);
    g.strokeStyle = hue; g.lineWidth = 3; g.shadowColor = hue; g.shadowBlur = 12; g.beginPath();
    for (var i = 0; i < 60; i++) { var x = i / 59 * W, y = H * (0.55 + 0.25 * Math.sin(i * 0.35 + t * 1.5) * Math.cos(i * 0.11)); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.shadowBlur = 0;
    drawCandles(g, data, W * 0.05, H * 0.08, W * 0.9, H * 0.32, 40);
  }

  // ---------- choix de la version ----------
  var lite = (window.innerWidth < 820) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
    (navigator.deviceMemory && navigator.deviceMemory < 4) || !(function () { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  if (lite) { onReady(run2D); return; }
  var loaded = 0, failed = false;
  function load(src) {
    var s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = function () { if (++loaded === 2 && !failed && !done) onReady(safe3D); };
    s.onerror = function () { if (!failed) { failed = true; onReady(run2D); } };
    document.head.appendChild(s);
  }
  load('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
  load('https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js');
  setTimeout(function () { if (loaded < 2 && !failed) { failed = true; onReady(run2D); } }, 2500);

  function onReady(fn) { if (document.body && box.isConnected) fn(); else document.addEventListener('DOMContentLoaded', function () { setTimeout(fn, 0); }); }

  function safe3D() { try { run3D(); } catch (e) { var c = box.querySelector('canvas'); if (c) c.remove(); run2D(); } }
  setTimeout(finish, (DUR + 4) * 1000); // sécurité : l'intro ne bloque jamais l'appli
  // ---------- version 3D ----------
  function run3D() {
    if (done) return;
    var T = window.THREE;
    var cvs = document.createElement('canvas'); box.insertBefore(cvs, veil);
    var renderer = new T.WebGLRenderer({ canvas: cvs, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
    var scene = new T.Scene(); scene.background = new T.Color(0x020305); scene.fog = new T.FogExp2(0x020305, 0.12);
    var cam = new T.PerspectiveCamera(42, innerWidth / innerHeight, 0.01, 100);
    cam.position.set(0, 1.55, 5.2);
    var look = new T.Vector3(0, 1.3, 0);

    var office = new T.Group(); scene.add(office);
    scene.add(new T.AmbientLight(0x0a1020, 0.6));

    // bureau (surface brillante pour les reflets)
    var desk = new T.Mesh(new T.BoxGeometry(5.2, 0.08, 2.2), new T.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.22, metalness: 0.6 }));
    desk.position.set(0, 0.76, 0.5); office.add(desk);
    var floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ color: 0x050506, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; office.add(floor);
    var wall = new T.Mesh(new T.PlaneGeometry(30, 10), new T.MeshStandardMaterial({ color: 0x07080b, roughness: 1 }));
    wall.position.set(0, 3, -1.6); office.add(wall);

    // écrans
    function screenTex(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; var t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return { c: c, g: c.getContext('2d'), t: t }; }
    var main = screenTex(1280, 720), s1 = screenTex(640, 360), s2 = screenTex(640, 360);
    function monitor(w, h, tex, x, z, ry) {
      var g = new T.Group();
      var frame = new T.Mesh(new T.BoxGeometry(w + 0.06, h + 0.06, 0.05), new T.MeshStandardMaterial({ color: 0x111114, roughness: 0.5, metalness: 0.4 }));
      var scr = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex.t, toneMapped: false }));
      scr.position.z = 0.027; g.add(frame); g.add(scr);
      var stand = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.35), frame.material); stand.position.y = -h / 2 - 0.15; g.add(stand);
      var base = new T.Mesh(new T.BoxGeometry(0.4, 0.02, 0.22), frame.material); base.position.y = -h / 2 - 0.32; g.add(base);
      g.position.set(x, 0.8 + 0.34 + h / 2, z); g.rotation.y = ry; office.add(g);
      return scr;
    }
    var MW = 1.6, MH = 0.9;
    var mainScr = monitor(MW, MH, main, 0, 0, 0);
    monitor(1.05, 0.59, s1, -1.42, 0.38, 0.55);
    monitor(1.05, 0.59, s2, 1.42, 0.38, -0.55);

    // lumières des écrans (vert et bleu)
    var lg = new T.PointLight(0x22c55e, 2.2, 4, 2); lg.position.set(-0.4, 1.3, 0.6); office.add(lg);
    var lb = new T.PointLight(0x3b82f6, 2.0, 4, 2); lb.position.set(0.6, 1.4, 0.6); office.add(lb);
    var ls = new T.PointLight(0x22c55e, 1.2, 3, 2); ls.position.set(-1.3, 1.2, 0.9); office.add(ls);
    var ls2 = new T.PointLight(0x3b82f6, 1.2, 3, 2); ls2.position.set(1.3, 1.2, 0.9); office.add(ls2);

    // clavier rétroéclairé
    var kb = new T.Mesh(new T.BoxGeometry(0.9, 0.025, 0.3), new T.MeshStandardMaterial({ color: 0x0b0b0e, roughness: 0.6 }));
    kb.position.set(0, 0.815, 0.95); office.add(kb);
    var keyGeo = new T.BoxGeometry(0.045, 0.012, 0.045);
    var keyMat = new T.MeshStandardMaterial({ color: 0x0e0f12, emissive: 0x1d4ed8, emissiveIntensity: 0.55, roughness: 0.5 });
    var keys = new T.InstancedMesh(keyGeo, keyMat, 15 * 5), m4 = new T.Matrix4(), n = 0;
    for (var r = 0; r < 5; r++) for (var c = 0; c < 15; c++) { m4.makeTranslation(-0.38 + c * 0.054, 0.834, 0.83 + r * 0.055); keys.setMatrixAt(n++, m4); }
    office.add(keys);
    var mouse = new T.Mesh(T.CapsuleGeometry ? new T.CapsuleGeometry(0.03, 0.05, 4, 8) : new T.SphereGeometry(0.04, 12, 8), kb.material);
    mouse.rotation.x = Math.PI / 2; mouse.position.set(0.68, 0.82, 0.98); office.add(mouse);

    // tasse de café
    var cupMat = new T.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.35, metalness: 0.1 });
    var cup = new T.Mesh(new T.CylinderGeometry(0.075, 0.065, 0.16, 28, 1, true), cupMat); cup.position.set(-0.95, 0.88, 1.0); office.add(cup);
    var cupBase = new T.Mesh(new T.CircleGeometry(0.065, 24), cupMat); cupBase.rotation.x = -Math.PI / 2; cupBase.position.set(-0.95, 0.801, 1.0); office.add(cupBase);
    var coffee = new T.Mesh(new T.CircleGeometry(0.07, 24), new T.MeshStandardMaterial({ color: 0x1a0d05, roughness: 0.15 }));
    coffee.rotation.x = -Math.PI / 2; coffee.position.set(-0.95, 0.94, 1.0); office.add(coffee);
    var handle = new T.Mesh(new T.TorusGeometry(0.045, 0.012, 10, 20, Math.PI), cupMat); handle.position.set(-1.03, 0.88, 1.0); handle.rotation.z = Math.PI / 2; office.add(handle);

    // tunnel « flux de marché »
    var tunnel = new T.Group(); tunnel.visible = false; scene.add(tunnel);
    var gMat = new T.MeshBasicMaterial({ color: 0x22c55e, toneMapped: false }), rMat = new T.MeshBasicMaterial({ color: 0xef4444, toneMapped: false });
    var cGeo = new T.BoxGeometry(0.06, 1, 0.06);
    for (var i = 0; i < 260; i++) {
      var a = Math.random() * Math.PI * 2, rad = 0.9 + Math.random() * 1.4, z = -Math.random() * 40;
      var m = new T.Mesh(cGeo, Math.random() < 0.55 ? gMat : rMat);
      m.scale.y = 0.2 + Math.random() * 0.9; m.position.set(Math.cos(a) * rad, Math.sin(a) * rad, z); m.rotation.z = a + Math.PI / 2; tunnel.add(m);
    }
    // chiffres décoratifs (pas de gains, pas de rendements)
    function numSprite(txt, col) {
      var c = document.createElement('canvas'); c.width = 256; c.height = 64; var g = c.getContext('2d');
      g.font = '600 40px ui-monospace,Menlo,Consolas,monospace'; g.fillStyle = col; g.fillText(txt, 8, 46);
      var t = new T.CanvasTexture(c); var s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, opacity: 0.85, depthWrite: false }));
      s.scale.set(0.8, 0.2, 1); return s;
    }
    var labels = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', '1h', '4h', '1d', 'EUR', 'vol', 'O H L C', '15m'];
    for (var j = 0; j < 70; j++) {
      var sp = numSprite(labels[j % labels.length], j % 3 ? '#9ae6b4' : '#93c5fd');
      var a2 = Math.random() * Math.PI * 2, r2 = 0.6 + Math.random() * 1.6;
      sp.position.set(Math.cos(a2) * r2, Math.sin(a2) * r2, -Math.random() * 40); tunnel.add(sp);
    }

    function onResize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
    addEventListener('resize', onResize);
    window.__introGL = function () { removeEventListener('resize', onResize); renderer.dispose(); };

    // mouvements de caméra (GSAP)
    var st = { z: 5.2, y: 1.55, fov: 42 };
    var tl = gsap.timeline();
    tl.to(veil, { opacity: 0, duration: 0.9, ease: 'power1.out' }, 0)
      .to(st, { z: 2.4, y: 1.42, duration: 3.0, ease: 'sine.inOut' }, 0.2)
      .to(st, { z: 0.06, y: 1.37, fov: 70, duration: 0.9, ease: 'power3.in' }, 3.2)
      .add(function () { office.visible = false; tunnel.visible = true; scene.fog.density = 0.06; }, 4.1)
      .to(st, { z: -34, duration: 1.5, ease: 'power2.in' }, 4.1)
      .add(finish, DUR - 0.5);

    startT = performance.now();
    function frame() {
      if (done) return;
      var t = (performance.now() - startT) / 1000;
      drawApp(main.g, 1280, 720, t); main.t.needsUpdate = true;
      if ((t * 30 | 0) % 2 === 0) { drawSide(s1.g, 640, 360, SIDE1, t, '#22c55e'); drawSide(s2.g, 640, 360, SIDE2, t, '#3b82f6'); s1.t.needsUpdate = s2.t.needsUpdate = true; }
      lg.intensity = 2.0 + Math.sin(t * 3) * 0.3;
      cam.position.set(Math.sin(t * 0.4) * 0.05, st.y, st.z); cam.fov = st.fov; cam.updateProjectionMatrix();
      if (tunnel.visible) { cam.lookAt(0, 1.37, st.z - 5); tunnel.rotation.z = t * 0.6; } else cam.lookAt(look);
      renderer.render(scene, cam);
      raf = requestAnimationFrame(frame);
    }
    // le tunnel est centré sur l'axe de l'écran
    tunnel.position.set(0, 1.37, 0);
    frame();
  }

  // ---------- version légère 2D (mobile, petit appareil) ----------
  function run2D() {
    if (done) return;
    var cvs = document.createElement('canvas'); box.insertBefore(cvs, veil);
    var g = cvs.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), W, H;
    function size() { W = innerWidth; H = innerHeight; cvs.width = W * dpr; cvs.height = H * dpr; }
    size(); addEventListener('resize', size);
    var PORT = innerHeight > innerWidth, OW = PORT ? 540 : 960, OH = PORT ? 960 : 540;
    var off = document.createElement('canvas'); off.width = OW; off.height = OH; var og = off.getContext('2d');
    var streaks = []; for (var i = 0; i < 160; i++) streaks.push({ a: Math.random() * 6.283, r: Math.random(), z: Math.random(), up: Math.random() < 0.55, txt: Math.random() < 0.25 ? ['BTC', 'ETH', 'SOL', 'XRP', '1h', '4h'][i % 6] : null });
    veil.style.opacity = '0';
    startT = performance.now();
    function frame() {
      if (done) return;
      var t = (performance.now() - startT) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      if (t < 4.0) {
        if (PORT) drawAppPortrait(og, OW, OH, t); else drawApp(og, 960, 540, t);
        // travelling : lent puis plongée dans l'écran
        var k = t < 3.0 ? t / 3.0 * 0.06 : 0.06 + Math.pow((t - 3.0) / 1.0, 3) * 4;
        var sw, sh;
        if (PORT) { sh = Math.min(H * 0.74, W * 0.8 * 16 / 9); sw = sh * 9 / 16; sw *= (1 + k * 2.2); sh *= (1 + k * 2.2); }
        else { sw = Math.min(W * 0.92, H * 1.1) * (1 + (t < 3.0 ? t / 3.0 * 0.35 : 0.35 + Math.pow((t - 3.0) / 1.0, 3) * 4) * 2.2); sh = sw * 9 / 16; }
        var x = (W - sw) / 2, y = (H - sh) / 2 - H * 0.03 * (1 - Math.min(1, k));
        var grd = g.createRadialGradient(W / 2, H / 2, Math.min(sw, sh) * 0.1, W / 2, H / 2, Math.max(sw, sh) * 0.9);
        grd.addColorStop(0, 'rgba(34,197,94,.18)'); grd.addColorStop(0.5, 'rgba(59,130,246,.08)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.fillRect(0, 0, W, H);
        var rad = PORT ? sw * 0.11 : 6, bz = PORT ? sw * 0.035 : 6;
        if (!PORT) { g.fillStyle = '#0c0d10'; g.fillRect(0, y + sh + sh * 0.12, W, H);
          var deskTop = y + sh + sh * 0.12; g.save(); g.translate(x, deskTop); g.scale(1, -1); g.globalAlpha = 0.16; g.drawImage(off, 0, -sh, sw, sh); g.restore(); }
        g.globalAlpha = Math.min(1, t / 0.8);
        g.fillStyle = '#1a1b1f'; g.beginPath(); if (g.roundRect) g.roundRect(x - bz, y - bz, sw + bz * 2, sh + bz * 2, rad + bz); else g.rect(x - bz, y - bz, sw + bz * 2, sh + bz * 2); g.fill();
        g.save(); g.beginPath(); if (g.roundRect) g.roundRect(x, y, sw, sh, rad); else g.rect(x, y, sw, sh); g.clip();
        g.drawImage(off, x, y, sw, sh); g.restore();
        if (PORT) { g.fillStyle = '#000'; var nw = sw * 0.3, nh = sw * 0.075; g.beginPath(); if (g.roundRect) g.roundRect(x + (sw - nw) / 2, y + sw * 0.03, nw, nh, nh / 2); else g.rect(x + (sw - nw) / 2, y + sw * 0.03, nw, nh); g.fill(); }
        g.globalAlpha = 1;
      } else {
        // tunnel de marché
        var p = (t - 4.0) / 1.6, sp = 0.6 + p * 2.2, cx = W / 2, cy = H / 2;
        streaks.forEach(function (s) {
          s.z -= 0.016 * sp; if (s.z <= 0.02) { s.z = 1; s.a = Math.random() * 6.283; }
          var d = (0.25 + s.r) / s.z * Math.min(W, H) * 0.18, x2 = cx + Math.cos(s.a) * d, y2 = cy + Math.sin(s.a) * d;
          var d0 = (0.25 + s.r) / (s.z + 0.05) * Math.min(W, H) * 0.18, x1 = cx + Math.cos(s.a) * d0, y1 = cy + Math.sin(s.a) * d0;
          g.strokeStyle = s.up ? '#22c55e' : '#ef4444'; g.lineWidth = Math.max(1, 3 * (1 - s.z));
          if (s.txt) { g.fillStyle = s.up ? '#9ae6b4' : '#93c5fd'; g.font = Math.round(10 + 22 * (1 - s.z)) + 'px ui-monospace,Menlo,monospace'; g.fillText(s.txt, x2, y2); }
          else { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
        });
      }
      if (t >= DUR - 0.5) { finish(); return; }
      raf = requestAnimationFrame(frame);
    }
    window.__introGL = function () { removeEventListener('resize', size); };
    frame();
  }
};

/* Ordre au lancement : 1) code (si verrou)  2) intro  3) mise à jour (s'il y en a une vraie) */
window.__introEnd = function () { if (window.__introDone) return; window.__introDone = true; try { dispatchEvent(new Event('introdone')); } catch (e) {} };
(function () {
  var pend = false;
  try { var d = JSON.parse(localStorage.getItem('monargent_v1') || '{}'); pend = !!(d && d.lock && d.lock.hash) && !sessionStorage.getItem('unlocked'); } catch (e) {}
  if (pend) { window.__introGo = function () { window.__introGo = null; window.__introMain(); }; return; }
  window.__introMain();
})();
