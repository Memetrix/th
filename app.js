// True Hearth — a life-size Christmas fireplace for Samsung Tizen TVs.
// The whole scene is laid out in real centimetres. Screen diagonal (16:9) gives pixels per cm, so an 80 cm firebox
// is drawn 80 cm wide on the glass. Fire is procedural WebGL; the room is baked into two 2D canvases (ambient and
// fire-lit) whose cross-fade makes the firelight flicker; twinkling lights, candle flames and snow live on a light
// FX canvas. Sound is synthesized (WebAudio); optional Christmas music by Kevin MacLeod (CC BY 4.0).
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var IN = 2.54;

// ------------------------------------------------------------------ settings
var LS = 'truehearth.v1';
var DEF = { welcomed: false, diag: 27, width: 32 * IN, units: 'in', mode: 'life', preset: 'cozy', bright: 1.0, crackle: 0.7,
  music: false, musicVol: 0.5, diagAuto: true, style: 'auto', scene: 'fireplace', sleep: 0, pan: 0,
  dGarland: true, dStockings: true, dCandles: true, dCones: true, frame: 'black', drift: true, dist: 'auto', fireSrc: 'gen', dWreath: true, dTree: true, dWindow: true };
var S = (function () { var o = {}, k, saved = {}; try { saved = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) {}
  for (k in DEF) o[k] = (k in saved) ? saved[k] : DEF[k]; return o; })();
function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
var QS = location.search || '';
if (/diag=(\d+)/.test(QS)) { S.diag = +RegExp.$1; S.welcomed = true; }
if (/mode=fit/.test(QS)) S.mode = 'fit';
if (/pan=(-?\d+)/.test(QS)) S.pan = +RegExp.$1;
if (/preset=(\w+)/.test(QS)) S.preset = RegExp.$1;
if (/scene=(\w+)/.test(QS)) S.scene = RegExp.$1;
if (/[?&]nofilmed=1/.test(QS)) window.TH_NOFILMED = true;   // preview of the release configuration (one fireplace, generated fire only)
if (/style=(\w+)/.test(QS)) S.style = RegExp.$1;
if (/frame=(\w+)/.test(QS)) S.frame = RegExp.$1;
if (/drift=0/.test(QS)) S.drift = false;
if (/dist=(\w+)/.test(QS)) S.dist = RegExp.$1;
if (/fire=(gen|film)/.test(QS)) S.fireSrc = RegExp.$1;
if (window.TH_NOFILMED) S.fireSrc = 'gen';
if (/deco=0/.test(QS)) { S.dGarland = S.dStockings = S.dCandles = S.dCones = false; }
if (!S.welcomed) S.mode = 'fit'; // the welcome card sits over the whole cozy room
var RENDER = /render=1/.test(QS); // layout render used as the structure reference for the painted hero image
if (RENDER) { S.mode = 'fit'; S.welcomed = true; S.dGarland = S.dStockings = S.dCandles = S.dWreath = S.dTree = false; S.dWindow = true; }

var PRESETS = {
  cozy:      { name: 'Cozy',      flameH: 34, speed: 1.0,  inten: 1.0,  embers: 0.8, sparks: 7,  crackRate: 1.0, light: 1.0 },
  crackling: { name: 'Crackling', flameH: 46, speed: 1.35, inten: 1.2,  embers: 0.9, sparks: 16, crackRate: 2.2, light: 1.15 },
  embers:    { name: 'Embers',    flameH: 12, speed: 0.7,  inten: 0.55, embers: 1.25, sparks: 3, crackRate: 0.35, light: 0.6 }
};
var P = PRESETS[S.preset] || PRESETS.cozy;
var cur = { flameH: P.flameH, speed: P.speed, inten: P.inten, embers: P.embers, sparks: P.sparks, light: P.light };

function toast(t, ms) { var el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(function () { el.classList.remove('on'); }, ms || 2200); }

// ------------------------------------------------------------------ Tizen platform glue
try { tizen.tvinputdevice.registerKeyBatch(['MediaPlayPause', 'MediaPlay', 'MediaPause']); } catch (e) {}
function screenSaver(on) {
  try { var ac = webapis.appcommon; ac.setScreenSaver(on ? ac.AppCommonScreenSaverState.SCREEN_SAVER_ON : ac.AppCommonScreenSaverState.SCREEN_SAVER_OFF); } catch (e) {}
}
screenSaver(false);
// screen size from the hardware: Tizen systeminfo (physical mm) or the Samsung model code (LS27C902PAU, QE55Q80, UN65TU7000)
function sizeFromModel(m) { var r = /^[A-Z]{1,3}(\d{2,3})[A-Z]/.exec(String(m || '').toUpperCase()); if (!r) return null; var d = +r[1]; return d >= 19 && d <= 120 ? d : null; }
function detectDiag(done) {
  var fin = false, end = function (d, src) { if (fin) return; fin = true; DET = d || null; DET_SRC = src || ''; done(); };
  var qs = /[?&]size=(\d+)/.exec(QS); if (qs) return end(+qs[1], 'url');
  var qm = /model=([A-Za-z0-9]+)/.exec(QS); if (qm) return end(sizeFromModel(qm[1]), 'model');
  var viaModel = function () { var d = null; try { d = sizeFromModel(webapis.productinfo.getRealModel()) || sizeFromModel(webapis.productinfo.getModel()); } catch (e) {} end(d, d ? 'model' : ''); };
  try {
    tizen.systeminfo.getPropertyValue('DISPLAY', function (p) {
      var w = p.physicalWidth, h = p.physicalHeight, d = w > 0 && h > 0 ? Math.round(Math.hypot(w, h) / 25.4) : 0;
      if (d >= 19 && d <= 120) end(d, 'display'); else viaModel();
    }, viaModel);
    setTimeout(viaModel, 1200);
  } catch (e) { viaModel(); }
}
var DET_SRC = '';
function exitApp() { try { tizen.application.getCurrentApplication().exit(); } catch (e) { try { window.close(); } catch (e2) {} } }

// ------------------------------------------------------------------ small math helpers
function hash(x, y) { var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, y, per) { // tileable value noise when per is given
  var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  function g(a, b) { if (per) { a = ((a % per) + per) % per; b = ((b % per) + per) % per; } return hash(a, b); }
  return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
}
function fbm2(x, y, per, oct) { var s = 0, a = 0.5, f = 1, n = 0; for (var i = 0; i < (oct || 4); i++) { s += a * vnoise(x * f, y * f, per ? per * f : 0); n += a; a *= 0.5; f *= 2; } return s / n; }
var rng = (function () { var s = 12345; return function (seed) { if (seed !== undefined) s = seed; s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function mk(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

// ------------------------------------------------------------------ textures: generated images with procedural fallbacks
// cm = physical size of one tile (or of the object) so everything is drawn at real scale
var TEX = {
  brick:   { src: 'img/firebox_brick.webp', cm: [48, 45] },
  stone:   { src: 'img/surround_stone.webp', cm: [90, 90] },
  wood:    { src: 'img/mantel_wood.webp', cm: [120, 80] },
  wall:    { src: 'img/wallpaper.webp', cm: [64, 64] },
  floor:   { src: 'img/floor_wood.webp', cm: [110, 110] },
  slab:    { src: 'img/hearth_slab.webp', cm: [70, 70] },
  log1:    { src: 'img/log1.webp' }, log2: { src: 'img/log2.webp' }, log3: { src: 'img/log3.webp' },
  embers:  { src: 'img/embers.webp' }, grate: { src: 'img/grate.webp' },
  stRed:   { src: 'img/stocking_red.webp' }, stGreen: { src: 'img/stocking_green.webp' }, stCream: { src: 'img/stocking_cream.webp' },
  wreath:  { src: 'img/wreath.webp' }, tree: { src: 'img/tree.webp' }, garland: { src: 'img/garland.webp' }, window: { src: 'img/window.webp' },
  room:    { src: 'img/room.webp' }, interior: { src: 'img/interior.webp' }, candles: { src: 'img/candles.webp' }
};
var META = window.TH_META || {};
function loadAll(done) {
  var keys = Object.keys(TEX), left = keys.length;
  var finish = function () { if (--left === 0) done(); };
  keys.forEach(function (k) {
    var im = new Image();
    im.onload = function () { TEX[k].img = im; finish(); };
    im.onerror = function () { TEX[k].img = null; finish(); };
    im.src = TEX[k].src;
  });
  setTimeout(function () { if (left > 0) { left = 1; finish(); } }, 6000); // never block launch
}

// procedural tiles (used when an image is missing)
var PROC = {};
function procTile(name) {
  if (PROC[name]) return PROC[name];
  var c, x, y, i, ctx, id, d;
  if (name === 'brick') { // 48 x 45 cm: 2 bricks per row, 6 courses
    c = mk(512, 480); ctx = c.getContext('2d'); id = ctx.createImageData(512, 480); d = id.data;
    for (y = 0; y < 480; y++) for (x = 0; x < 512; x++) {
      var row = Math.floor(y / 80), off = (row % 2) * 128, bx = (x + off) % 512, col = Math.floor(bx / 256), lx = bx % 256, ly = y % 80;
      var mortar = lx < 9 || ly < 9;
      var r0 = hash(row * 7 + col, 3.3), n = fbm2(x / 24, y / 24, 512 / 24, 4), sp = hash(x, y);
      var r, g, b;
      if (mortar) { r = 62 + n * 30; g = 58 + n * 26; b = 54 + n * 22; }
      else { var t = 0.65 + r0 * 0.45 + (n - 0.5) * 0.5 - (sp > 0.97 ? 0.25 : 0); r = 120 * t; g = 52 * t; b = 34 * t; }
      i = (y * 512 + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  } else if (name === 'stone') { // fieldstone, 90 cm tile, seamless
    c = mk(512, 512); ctx = c.getContext('2d'); ctx.fillStyle = '#3d3833'; ctx.fillRect(0, 0, 512, 512);
    rng(77); var rows = 7, rh = 512 / rows;
    for (var r = 0; r < rows; r++) {
      var xx = rng() * 60, wsum = 0;
      while (wsum < 512) {
        var w = 70 + rng() * 70, h = rh * (0.82 + rng() * 0.1), cx = xx + wsum + w / 2, cy = r * rh + rh / 2 + (rng() - 0.5) * 6;
        var base = 120 + rng() * 60, tint = rng();
        for (var ox = -512; ox <= 512; ox += 512) for (var oy = -512; oy <= 512; oy += 512) {
          var g2 = ctx.createRadialGradient(cx + ox - w * 0.2, cy + oy - h * 0.25, 4, cx + ox, cy + oy, w * 0.62);
          g2.addColorStop(0, 'rgb(' + (base + 30 + tint * 20 | 0) + ',' + (base + 22 | 0) + ',' + (base + 8 - tint * 18 | 0) + ')');
          g2.addColorStop(1, 'rgb(' + (base * 0.55 | 0) + ',' + (base * 0.5 | 0) + ',' + (base * 0.45 | 0) + ')');
          ctx.fillStyle = g2; ctx.beginPath();
          ctx.ellipse ? ctx.ellipse(cx + ox, cy + oy, w / 2 - 3, h / 2 - 2, (rng() - 0.5) * 0.08, 0, 6.2832) : ctx.arc(cx + ox, cy + oy, h / 2, 0, 6.2832);
          ctx.fill();
        }
        wsum += w;
      }
    }
    grain(ctx, 512, 512, 28);
  } else if (name === 'wood') {
    c = mk(512, 340); ctx = c.getContext('2d'); id = ctx.createImageData(512, 340); d = id.data;
    for (y = 0; y < 340; y++) for (x = 0; x < 512; x++) {
      var gr = fbm2(x / 90, y / 7, 0, 4), ring = 0.5 + 0.5 * Math.sin(y * 0.35 + gr * 9), t2 = 0.6 + 0.25 * ring + 0.3 * (gr - 0.5);
      i = (y * 512 + x) * 4; d[i] = 92 * t2; d[i + 1] = 56 * t2; d[i + 2] = 32 * t2; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  } else if (name === 'wall') { // dark green damask-ish
    c = mk(256, 256); ctx = c.getContext('2d'); ctx.fillStyle = '#1b2a22'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(190,160,90,.13)'; ctx.lineWidth = 3;
    for (var k2 = 0; k2 < 2; k2++) { var oxx = k2 * 128, oyy = k2 * 128;
      for (var a = -1; a <= 1; a++) for (var b2 = -1; b2 <= 1; b2++) {
        var px = oxx + a * 256 + 64, py = oyy + b2 * 256 + 64;
        ctx.beginPath(); ctx.moveTo(px, py - 50); ctx.bezierCurveTo(px + 40, py - 30, px + 30, py + 30, px, py + 50); ctx.bezierCurveTo(px - 30, py + 30, px - 40, py - 30, px, py - 50); ctx.stroke();
        ctx.beginPath(); ctx.arc(px, py, 9, 0, 6.3); ctx.stroke();
      } }
    grain(ctx, 256, 256, 14);
  } else if (name === 'floor') {
    c = mk(512, 512); ctx = c.getContext('2d'); id = ctx.createImageData(512, 512); d = id.data;
    for (y = 0; y < 512; y++) for (x = 0; x < 512; x++) {
      var pl = Math.floor(x / 73), lx2 = x % 73, seam = lx2 < 2 ? 0.45 : 1, tone = 0.75 + hash(pl, Math.floor((y + pl * 131) / 512 * 2)) * 0.4;
      var gg = fbm2(x / 6, y / 80, 0, 3), t3 = tone * (0.75 + 0.4 * gg) * seam;
      i = (y * 512 + x) * 4; d[i] = 88 * t3; d[i + 1] = 58 * t3; d[i + 2] = 38 * t3; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  } else if (name === 'slab') {
    c = mk(256, 256); ctx = c.getContext('2d'); id = ctx.createImageData(256, 256); d = id.data;
    for (y = 0; y < 256; y++) for (x = 0; x < 256; x++) {
      var n2 = fbm2(x / 20, y / 20, 256 / 20, 5), t4 = 0.7 + 0.5 * n2;
      i = (y * 256 + x) * 4; d[i] = 56 * t4; d[i + 1] = 56 * t4; d[i + 2] = 60 * t4; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  }
  PROC[name] = c; return c;
}
function grain(ctx, w, h, amt) { var id = ctx.getImageData(0, 0, w, h), d = id.data; for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; } ctx.putImageData(id, 0, 0); }
function texImg(name) { return (TEX[name] && TEX[name].img) || procTile(name); }

// ------------------------------------------------------------------ geometry in centimetres (x: 0 = firebox centre, y: 0 = floor, up)
var G = {};
// The painted room is designed around a 32-inch firebox; other firebox sizes scale the whole room (see layout()).
var W0 = 32 * IN;
function geometry() {
  var W = W0;
  G.W = W; G.H = Math.round(Math.min(W * 0.72, 100));
  G.depth = Math.round(clamp(G.H * 0.7, 30, 60));
  G.hearthF = 10;                 // front face height of the raised hearth
  G.ob = 22;                      // opening bottom (back edge of hearth top band)
  G.P = Math.round(clamp(W * 0.24, 18, 34));    // stone pilaster width beside the opening
  G.HD = Math.round(clamp(W * 0.5, 34, 52));    // stone header above the opening
  G.sx = W / 2 + G.P;                            // half width of the surround
  G.sTop = G.ob + G.H + G.HD;
  G.beamH = 16; G.beamX = G.sx + 16;             // mantel beam
  G.mTop = G.sTop + G.beamH;
  G.hx = G.sx + 18;                              // hearth half width
  G.winX = -(G.sx + 85); G.winW = 74; G.winH = 104; G.winY = 92;   // window centre x, size, sill height
  G.treeX = G.sx + 72; G.treeH = 135;
  G.wreathD = 52; G.wreathY = G.mTop + 32 + 26;
  G.stockL = Math.min(40, G.HD - 2);
  // composition bounds (for Fit and for pan limits)
  var left = -G.beamX - 10, right = G.beamX + 10, top = G.mTop + 34;
  left = Math.min(left, G.winX - G.winW / 2 - 18);
  right = Math.max(right, G.treeX + 52);
  top = Math.max(top, G.wreathY + G.wreathD / 2 + 14, G.winY + G.winH + 22);
  G.cL = left; G.cR = right; G.cT = top; G.cB = -12;
}

// screen layout: px per cm (k), screen x of world x=0 (cx), view bottom in cm (vb)
var L = {};
var DET = null; // diagonal detected from the hardware
function diag() { return S.diagAuto !== false && DET ? DET : S.diag; }
function screenCm() { var d = diag() * IN; return { w: d * 16 / Math.hypot(16, 9), h: d * 9 / Math.hypot(16, 9) }; }
function layout() {
  geometry();
  var Wp = window.innerWidth, Hp = window.innerHeight;
  L.Wp = Wp; L.Hp = Hp;
  if (S.mode === 'fit') {
    var cw = G.cR - G.cL, ch = G.cT - G.cB;
    L.k = Math.min(Wp / cw, Hp / ch) * 0.97;
    L.cx = Wp / 2 - (G.cL + G.cR) / 2 * L.k;
    L.vb = G.cB - (Hp / L.k - ch) / 2;
    L.cropped = false;
  } else {
    var sc = screenCm();
    L.k = Wp / sc.w * (S.width / W0); L.cx = Wp / 2;
    var vh = Hp / L.k;  // visible height in cm
    // pick the largest region that fits: whole fireplace > opening > fire
    var regions = [[G.cB, G.cT], [-6, G.mTop + 30], [G.ob - 8, G.ob + G.H + 8], [G.ob - 3, G.ob + G.H * 0.62]];
    var vb = null;
    for (var i = 0; i < regions.length; i++) { var r = regions[i]; if (r[1] - r[0] <= vh) { vb = (r[0] + r[1]) / 2 - vh / 2; break; } }
    if (vb === null) vb = G.ob + 2;    // small screens: the flames matter most, logs sit at the bottom edge
    L.vb0 = vb;
    var lo = Math.min(vb, G.cB), hi = Math.max(vb, G.cT - vh);
    L.vb = clamp(vb + S.pan, lo, hi);
    L.panLo = lo - vb; L.panHi = hi - vb;
    L.cropped = (G.sx * 2 > Wp / L.k) || (G.mTop - G.ob > vh);
  }
  L.y0 = Hp + L.vb * L.k; // screen y of world y=0
}
function X(x) { return L.cx + x * L.k; }
function Y(y) { return L.y0 - y * L.k; }

// ------------------------------------------------------------------ room painter (2D, baked on resize/settings)
var room = $('room'), roomLit = $('roomLit'), fxc = $('fx');
function fillTex(ctx, name, x0, y0, x1, y1, ox, oy, tint) { // world-cm rect, tile at real scale
  var t = texImg(name), cmw = TEX[name].cm[0], cmh = TEX[name].cm[1];
  var tw = Math.max(2, Math.round(cmw * L.k)), th = Math.max(2, Math.round(cmh * L.k));
  var key = name + tw + 'x' + th;
  if (!fillTex.cache[key]) { var c = mk(tw, th); c.getContext('2d').drawImage(t, 0, 0, tw, th); fillTex.cache[key] = c; }
  var pat = ctx.createPattern(fillTex.cache[key], 'repeat');
  ctx.save(); ctx.beginPath(); ctx.rect(X(x0), Y(y1), (x1 - x0) * L.k, (y1 - y0) * L.k); ctx.clip();
  ctx.translate(X((ox || 0)), Y(oy || 0)); ctx.fillStyle = pat;
  ctx.fillRect(X(x0) - X(ox || 0), Y(y1) - Y(oy || 0), (x1 - x0) * L.k, (y1 - y0) * L.k);
  ctx.restore();
  if (tint) { ctx.fillStyle = tint; ctx.fillRect(X(x0), Y(y1), (x1 - x0) * L.k, (y1 - y0) * L.k); }
}
fillTex.cache = {};
function rectCm(ctx, x0, y0, x1, y1) { ctx.fillRect(X(x0), Y(y1), (x1 - x0) * L.k, (y1 - y0) * L.k); }
function vgrad(ctx, y0, y1, stops) { var g = ctx.createLinearGradient(0, Y(y1), 0, Y(y0)); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
function hgrad(ctx, x0, x1, stops) { var g = ctx.createLinearGradient(X(x0), 0, X(x1), 0); stops.forEach(function (s) { g.addColorStop(s[0], s[1]); }); return g; }
// draw an image (or fallback painter) with its bottom-centre at (x, y), width in cm; returns drawn rect in cm
function drawObj(ctx, name, x, y, wcm, rot, fallback) {
  var im = TEX[name] && TEX[name].img;
  var asp = im ? im.naturalHeight / im.naturalWidth : (fallback && fallback.asp) || 1;
  var hcm = wcm * asp;
  ctx.save(); ctx.translate(X(x), Y(y)); if (rot) ctx.rotate(rot);
  if (im) ctx.drawImage(im, -wcm * L.k / 2, -hcm * L.k, wcm * L.k, hcm * L.k);
  else if (fallback) fallback.draw(ctx, wcm * L.k, hcm * L.k);
  ctx.restore();
  return { x0: x - wcm / 2, x1: x + wcm / 2, y0: y, y1: y + hcm, img: im };
}

var DECO = {}; // positions of lights/flames in cm for the FX layer
function paintRoom() {
  var Wp = L.Wp, Hp = L.Hp;
  var base = mk(Wp, Hp), c = base.getContext('2d');
  var hero = !RENDER && TEX.room.img && META.hero;
  if (hero) paintHero(c); else paintProcRoom(c);
  // decorations
  DECO = { bulbs: [], treeLights: [], flames: [], win: null };
  if (hero) DECO.win = { x0: G.winX - G.winW / 2 + 1, y0: G.winY + 2, x1: G.winX + G.winW / 2 - 1, y1: G.winY + G.winH - 2, mx: G.winX, my: G.winY + G.winH * 0.55 };
  else if (S.dWindow) paintWindow(c);
  if (S.dWreath) paintWreath(c);
  if (S.dStockings) paintStockings(c);
  if (S.dCandles) paintCandles(c);
  if (S.dGarland) paintGarland(c);
  if (S.dTree) paintTree(c);
  if (!S.dWindow) DECO.win = null;
  bake(base, hero);
}
function paintHero(c) {
  // the painted room: META.hero maps its pixels to centimetres (k px per cm, cx = x of the firebox centre, y0 = y of the floor)
  var h = META.hero, im = TEX.room.img, s = im.naturalWidth / h.w, hk = h.k * s;
  var wcm = im.naturalWidth / hk, hcm = im.naturalHeight / hk, x0 = -(h.cx * s) / hk, ytop = (h.y0 * s) / hk;
  // beyond the painting: continue its wall and floor darkness
  c.fillStyle = '#0d120e'; c.fillRect(0, 0, L.Wp, L.Hp);
  c.fillStyle = '#140d08'; c.fillRect(0, Y(0), L.Wp, L.Hp);
  c.drawImage(im, X(x0), Y(ytop), wcm * L.k, hcm * L.k);
  // soften the painting's edges into the surround fill
  var ex0 = X(x0), ex1 = X(x0 + wcm), ey0 = Y(ytop), ey1 = Y(ytop - hcm), f = 30 * L.k;
  if (ex0 > 0) { var g = c.createLinearGradient(ex0, 0, ex0 + f, 0); g.addColorStop(0, '#0d120e'); g.addColorStop(1, 'rgba(13,18,14,0)'); c.fillStyle = g; c.fillRect(ex0, 0, f, L.Hp); }
  if (ex1 < L.Wp) { var g2 = c.createLinearGradient(ex1 - f, 0, ex1, 0); g2.addColorStop(0, 'rgba(13,18,14,0)'); g2.addColorStop(1, '#0d120e'); c.fillStyle = g2; c.fillRect(ex1 - f, 0, f, L.Hp); }
  if (ey0 > 0) { var g3 = c.createLinearGradient(0, ey0, 0, ey0 + f); g3.addColorStop(0, '#0d120e'); g3.addColorStop(1, 'rgba(13,18,14,0)'); c.fillStyle = g3; c.fillRect(0, ey0, L.Wp, f); }
  c.fillStyle = '#000'; rectCm(c, -G.W / 2, G.ob, G.W / 2, G.ob + G.H);
}
function paintProcRoom(c) {
  var Wp = L.Wp, Hp = L.Hp;
  // wall
  fillTex(c, 'wall', -2000, 0, 2000, 2000, 0, 0);
  // floor (below y = 0) with perspective darkening
  fillTex(c, 'floor', -2000, -400, 2000, 0, 0, 0);
  c.fillStyle = vgrad(c, -400, 0, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.55)']]); rectCm(c, -2000, -400, 2000, 0);
  // baseboard
  c.fillStyle = vgrad(c, 0, 14, [[0, '#2a1d14'], [0.1, '#4a3424'], [0.85, '#3a281b'], [1, '#1a110b']]); rectCm(c, -2000, 0, 2000, 14);
  // soft contact shadow of the fireplace on the wall
  c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 40 * L.k; c.fillStyle = '#000'; rectCm(c, -G.sx, G.ob, G.sx, G.sTop); c.restore();


  // hearth: top band (seen slightly from above) and front face
  fillTex(c, 'slab', -G.hx, G.hearthF, G.hx, G.ob, 0, 0);
  c.fillStyle = vgrad(c, G.hearthF, G.ob, [[0, 'rgba(0,0,0,.35)'], [1, 'rgba(255,255,255,.05)']]); rectCm(c, -G.hx, G.hearthF, G.hx, G.ob);
  fillTex(c, 'slab', -G.hx, 0, G.hx, G.hearthF, 13, 0, 'rgba(0,0,0,.32)');
  c.fillStyle = 'rgba(255,240,220,.10)'; rectCm(c, -G.hx, G.hearthF - 0.6, G.hx, G.hearthF + 0.3);
  c.fillStyle = vgrad(c, -3, 0, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.6)']]); rectCm(c, -G.hx - 3, -3, G.hx + 3, 0);

  // stone surround
  fillTex(c, 'stone', -G.sx, G.ob, G.sx, G.sTop, 7, 3);
  // outer edge shading
  c.fillStyle = hgrad(c, -G.sx, -G.sx + 6, [[0, 'rgba(0,0,0,.45)'], [1, 'rgba(0,0,0,0)']]); rectCm(c, -G.sx, G.ob, -G.sx + 6, G.sTop);
  c.fillStyle = hgrad(c, G.sx - 6, G.sx, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.45)']]); rectCm(c, G.sx - 6, G.ob, G.sx, G.sTop);
  // soot plume above the opening
  var sg = c.createRadialGradient(X(0), Y(G.ob + G.H), 2, X(0), Y(G.ob + G.H + 6), G.W * 0.55 * L.k);
  sg.addColorStop(0, 'rgba(8,6,5,.75)'); sg.addColorStop(0.5, 'rgba(10,8,6,.3)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.beginPath(); c.rect(X(-G.sx), Y(G.sTop), 2 * G.sx * L.k, (G.sTop - G.ob - G.H) * L.k); c.clip(); c.fillStyle = sg; c.fillRect(0, 0, Wp, Hp); c.restore();
  // lintel: a single long dressed stone over the opening
  var lx = G.W / 2 + 7, ly0 = G.ob + G.H, ly1 = ly0 + 13;
  c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 3 * L.k; c.shadowOffsetY = 1.2 * L.k;
  fillTex(c, 'slab', -lx, ly0, lx, ly1, 31, 5); c.restore();
  fillTex(c, 'slab', -lx, ly0, lx, ly1, 31, 5, 'rgba(120,96,70,.28)');
  c.fillStyle = vgrad(c, ly0, ly1, [[0, 'rgba(255,240,220,.12)'], [0.12, 'rgba(0,0,0,0)'], [0.8, 'rgba(0,0,0,.1)'], [1, 'rgba(0,0,0,.45)']]); rectCm(c, -lx, ly0, lx, ly1);
  soot(c, -lx, ly0, lx, ly1);
  // opening (WebGL draws the interior on top) + inner reveal shadow
  c.fillStyle = '#000'; rectCm(c, -G.W / 2, G.ob, G.W / 2, G.ob + G.H);
  c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 1.2 * L.k; c.strokeRect(X(-G.W / 2) - 0.6 * L.k, Y(G.ob + G.H) - 0.6 * L.k, G.W * L.k + 1.2 * L.k, G.H * L.k + 0.6 * L.k);

  // mantel beam with drop shadow
  c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 7 * L.k; c.shadowOffsetY = 4 * L.k;
  c.fillStyle = '#2a170c'; rectCm(c, -G.beamX, G.sTop, G.beamX, G.mTop); c.restore();
  var wd = texImg('wood'), wcm = TEX.wood.cm; // wood: map a horizontal strip of the plank texture onto the beam
  c.save(); c.beginPath(); c.rect(X(-G.beamX), Y(G.mTop), 2 * G.beamX * L.k, G.beamH * L.k); c.clip();
  var stripH = wd.height * (G.beamH / wcm[1]), segW = wd.width, segCm = wcm[0];
  for (var sx = -G.beamX; sx < G.beamX; sx += segCm) c.drawImage(wd, 0, wd.height * 0.3, segW, stripH, X(sx), Y(G.mTop), segCm * L.k + 1, G.beamH * L.k);
  c.restore();
  c.fillStyle = vgrad(c, G.sTop, G.mTop, [[0, 'rgba(255,230,190,.22)'], [0.08, 'rgba(255,230,190,.05)'], [0.5, 'rgba(0,0,0,0)'], [0.92, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,.55)']]);
  rectCm(c, -G.beamX, G.sTop, G.beamX, G.mTop);
  c.fillStyle = hgrad(c, -G.beamX, G.beamX, [[0, 'rgba(0,0,0,.35)'], [0.03, 'rgba(0,0,0,0)'], [0.97, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.35)']]);
  rectCm(c, -G.beamX, G.sTop, G.beamX, G.mTop);
}
function bake(base, hero) {
  var Wp = L.Wp, Hp = L.Hp;
  var cx = X(0), cy = Y(G.ob + 16), R = Math.max(220 * L.k, 10);
  if (hero) {
    // painted room already carries warm firelight: the lit copy is the painting, the ambient copy pulls the fire glow down
    var d0 = room.getContext('2d'); room.width = Wp; room.height = Hp; d0.drawImage(base, 0, 0);
    d0.globalCompositeOperation = 'multiply';
    var gd = d0.createRadialGradient(cx, cy, 0, cx, cy, R * 1.3);
    gd.addColorStop(0, 'rgb(120,92,80)'); gd.addColorStop(0.35, 'rgb(150,128,118)'); gd.addColorStop(1, 'rgb(190,190,200)');
    d0.fillStyle = gd; d0.fillRect(0, 0, Wp, Hp); d0.globalCompositeOperation = 'source-over';
    addStaticGlows(d0, 0.7);
    var l0 = roomLit.getContext('2d'); roomLit.width = Wp; roomLit.height = Hp; l0.drawImage(base, 0, 0);
    l0.globalCompositeOperation = 'lighter';
    var gw = l0.createRadialGradient(cx, cy, 0, cx, cy, R * 0.7);
    gw.addColorStop(0, 'rgba(255,130,40,.16)'); gw.addColorStop(1, 'rgba(255,130,40,0)');
    l0.fillStyle = gw; l0.fillRect(0, 0, Wp, Hp); l0.globalCompositeOperation = 'source-over';
    addStaticGlows(l0, 0.7);
    return;
  }
  if (RENDER) { room.width = Wp; room.height = Hp; room.getContext('2d').drawImage(base, 0, 0); roomLit.style.display = 'none'; window.__layout = { k: L.k, cx: L.cx, y0: L.y0, Wp: Wp, Hp: Hp, G: G }; return; }
  var d = room.getContext('2d'); room.width = Wp; room.height = Hp;
  d.drawImage(base, 0, 0);
  d.globalCompositeOperation = 'multiply';
  var ga = d.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
  ga.addColorStop(0, 'rgb(150,96,62)'); ga.addColorStop(0.3, 'rgb(84,58,44)'); ga.addColorStop(1, 'rgb(30,28,34)');
  d.fillStyle = ga; d.fillRect(0, 0, Wp, Hp);
  d.globalCompositeOperation = 'source-over';
  addStaticGlows(d, 0.8);

  var l = roomLit.getContext('2d'); roomLit.width = Wp; roomLit.height = Hp;
  l.drawImage(base, 0, 0);
  l.globalCompositeOperation = 'multiply';
  var gl2 = l.createRadialGradient(cx, cy, 0, cx, cy, R);
  gl2.addColorStop(0, 'rgb(255,214,160)'); gl2.addColorStop(0.18, 'rgb(255,170,100)'); gl2.addColorStop(0.5, 'rgb(150,90,56)'); gl2.addColorStop(1, 'rgb(36,30,34)');
  l.fillStyle = gl2; l.fillRect(0, 0, Wp, Hp);
  l.globalCompositeOperation = 'lighter';
  var gh = l.createRadialGradient(cx, cy, 0, cx, cy, R * 0.55);
  gh.addColorStop(0, 'rgba(255,120,30,.20)'); gh.addColorStop(1, 'rgba(255,120,30,0)');
  l.fillStyle = gh; l.fillRect(0, 0, Wp, Hp);
  // firelight spill on the hearth right in front of the opening
  var hs = l.createRadialGradient(cx, Y(G.ob), 0, cx, Y(G.ob), G.W * 0.6 * L.k);
  hs.addColorStop(0, 'rgba(255,140,50,.35)'); hs.addColorStop(1, 'rgba(255,140,50,0)');
  l.save(); l.beginPath(); l.rect(X(-G.hx), Y(G.ob), 2 * G.hx * L.k, G.ob * L.k); l.clip(); l.fillStyle = hs; l.fillRect(0, 0, Wp, Hp); l.restore();
  l.globalCompositeOperation = 'source-over';
  addStaticGlows(l, 0.8);
  fillTex.cache = {};
}
function soot(c, x0, y0, x1, y1) { var g = c.createRadialGradient(X(0), Y(y0), 1, X(0), Y(y0), G.W * 0.45 * L.k); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.save(); c.beginPath(); c.rect(X(x0), Y(y1), (x1 - x0) * L.k, (y1 - y0) * L.k); c.clip(); c.fillStyle = g; c.fillRect(0, 0, L.Wp, L.Hp); c.restore(); }
function addStaticGlows(c, a) {
  c.globalCompositeOperation = 'lighter';
  DECO.flames.forEach(function (f) { glow(c, X(f.x), Y(f.y), 45 * L.k, 'rgba(255,170,80,' + (0.22 * a) + ')'); });
  if (DECO.tree) glow(c, X(DECO.tree.x), Y(DECO.tree.y), 95 * L.k, 'rgba(255,190,110,' + (0.16 * a) + ')');
  c.globalCompositeOperation = 'source-over';
}
function glow(c, x, y, r, col) { var g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }

function paintWindow(c) {
  var x0 = G.winX - G.winW / 2, x1 = G.winX + G.winW / 2, y0 = G.winY, y1 = G.winY + G.winH, fr = 7;
  // night view
  var im = TEX.window.img;
  c.save(); c.beginPath(); c.rect(X(x0), Y(y1), G.winW * L.k, G.winH * L.k); c.clip();
  if (im) { var asp = im.naturalWidth / im.naturalHeight, w = G.winH * asp; c.drawImage(im, X(G.winX - w / 2), Y(y1), w * L.k, G.winH * L.k); }
  else {
    c.fillStyle = vgrad(c, y0, y1, [[0, '#0a1530'], [0.6, '#1c3358'], [1, '#2c4a70']]); rectCm(c, x0, y0, x1, y1);
    rng(9); c.fillStyle = '#0b1424';
    for (var i = 0; i < 9; i++) { var tx = x0 + rng() * G.winW, th = 25 + rng() * 35, tb = y0 + 18 + rng() * 8; c.beginPath(); c.moveTo(X(tx), Y(tb + th)); c.lineTo(X(tx - th * 0.22), Y(tb)); c.lineTo(X(tx + th * 0.22), Y(tb)); c.fill(); }
    c.fillStyle = vgrad(c, y0, y0 + 24, [[0, '#c8d6ea'], [1, '#8fa6c6']]); c.beginPath(); c.moveTo(X(x0), Y(y0));
    for (var j = 0; j <= 12; j++) c.lineTo(X(x0 + j / 12 * G.winW), Y(y0 + 18 + 4 * Math.sin(j * 1.3))); c.lineTo(X(x1), Y(y0)); c.fill();
  }
  // glass reflection
  c.fillStyle = 'rgba(255,200,140,.05)'; rectCm(c, x0, y0, x1, y1);
  c.restore();
  DECO.win = { x0: x0, y0: y0, x1: x1, y1: y1 };
  // frame + mullions
  c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4 * L.k; c.shadowOffsetY = 1.5 * L.k;
  c.fillStyle = '#3b271a';
  rectCm(c, x0 - fr, y0 - 2, x0, y1 + fr); rectCm(c, x1, y0 - 2, x1 + fr, y1 + fr); rectCm(c, x0 - fr, y1, x1 + fr, y1 + fr);
  rectCm(c, G.winX - 2, y0, G.winX + 2, y1); rectCm(c, x0, y0 + G.winH * 0.55 - 2, x1, y0 + G.winH * 0.55 + 2);
  c.fillStyle = '#4a3222'; rectCm(c, x0 - fr - 4, y0 - 6, x1 + fr + 4, y0); // sill
  c.restore();
  c.fillStyle = 'rgba(255,230,200,.08)'; rectCm(c, x0 - fr - 4, y0 - 0.8, x1 + fr + 4, y0);
}

function paintWreath(c) {
  var y = G.wreathY - G.wreathD / 2;
  c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 5 * L.k; c.shadowOffsetY = 2.5 * L.k;
  drawObj(c, 'wreath', 0, y, G.wreathD, 0, { asp: 1, draw: function (cc, w, h) {
    rng(5); var r = w * 0.36;
    for (var i = 0; i < 140; i++) { var a = rng() * 6.283, rr = r + (rng() - 0.5) * w * 0.2; cc.fillStyle = 'hsl(' + (130 + rng() * 25) + ',45%,' + (14 + rng() * 14) + '%)'; cc.beginPath(); cc.ellipse(Math.cos(a) * rr, -h / 2 + Math.sin(a) * rr, w * 0.07, w * 0.03, a + 1.2, 0, 6.283); cc.fill(); }
    for (var j = 0; j < 14; j++) { var b = rng() * 6.283; cc.fillStyle = '#b3121f'; cc.beginPath(); cc.arc(Math.cos(b) * r, -h / 2 + Math.sin(b) * r, w * 0.018, 0, 6.283); cc.fill(); }
    cc.fillStyle = '#9d0f1c'; cc.beginPath(); cc.ellipse(-w * 0.09, -h * 0.17, w * 0.1, w * 0.06, -0.3, 0, 6.283); cc.ellipse(w * 0.09, -h * 0.17, w * 0.1, w * 0.06, 0.3, 0, 6.283); cc.fill();
  } });
  c.restore();
}
function stockingFallback(col) { return { asp: 1.6, draw: function (cc, w, h) {
  cc.fillStyle = col; cc.beginPath(); cc.moveTo(-w * 0.3, -h); cc.lineTo(w * 0.15, -h); cc.lineTo(w * 0.15, -h * 0.35); cc.quadraticCurveTo(w * 0.5, -h * 0.3, w * 0.48, -h * 0.12);
  cc.quadraticCurveTo(w * 0.42, 0, w * 0.05, 0); cc.quadraticCurveTo(-w * 0.32, 0, -w * 0.3, -h * 0.3); cc.closePath(); cc.fill();
  cc.fillStyle = '#efe9dc'; cc.fillRect(-w * 0.36, -h, w * 0.58, h * 0.2);
} }; }
function paintStockings(c) {
  var names = ['stRed', 'stGreen', 'stCream'], cols = ['#b51a26', '#1f6b3a', '#e8e0cf'];
  var n = G.W >= 70 ? 3 : 2, span = G.sx * 2 - 24, hookY = G.sTop - 1;
  for (var i = 0; i < n; i++) {
    var x = -span / 2 + span * (n === 1 ? 0.5 : i / (n - 1)); x *= 0.8;
    var im = TEX[names[i]].img, asp = im ? im.naturalHeight / im.naturalWidth : 1.6, wcm = G.stockL / asp;
    // brass hook
    c.fillStyle = '#b8902e'; rectCm(c, x - 1.2, hookY - 3, x + 1.2, G.sTop + 2);
    c.save(); c.shadowColor = 'rgba(0,0,0,.65)'; c.shadowBlur = 5 * L.k; c.shadowOffsetY = 3 * L.k; c.shadowOffsetX = 1.5 * L.k;
    drawObj(c, names[i], x, hookY - G.stockL, wcm, (i - (n - 1) / 2) * 0.03, stockingFallback(cols[i]));
    c.restore();
  }
}
function paintCandles(c) {
  var im = TEX.candles.img, w = META.candles && META.candles.wicks;
  if (im && w) {
    [[-G.beamX + 21, 30, false], [G.beamX - 19, 24, true]].forEach(function (g) {
      var wcm = g[1], hcm = wcm * im.naturalHeight / im.naturalWidth, x0 = g[0] - wcm / 2, y0 = G.mTop - 0.8;
      c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 3 * L.k; c.shadowOffsetY = 1 * L.k;
      c.translate(X(g[0]), 0); if (g[2]) c.scale(-1, 1);
      c.drawImage(im, -wcm / 2 * L.k, Y(y0 + hcm), wcm * L.k, hcm * L.k); c.restore();
      w.forEach(function (p) { var u = g[2] ? 1 - p.u : p.u; DECO.flames.push({ x: x0 + u * wcm, y: y0 + hcm * (1 - p.v) + 0.6, ph: rng() * 10 }); });
    });
    return;
  }
  // two clusters of ivory pillar candles on brass trays, one at each end of the mantel
  [[-G.beamX + 20, [[-6, 24], [0, 16], [6, 11]]], [G.beamX - 20, [[-5, 13], [1, 21]]]].forEach(function (grp) {
    var gx = grp[0];
    c.fillStyle = vgrad(c, G.mTop, G.mTop + 1.6, [[0, '#6b4d1c'], [1, '#d4ac54']]); rectCm(c, gx - 13, G.mTop, gx + 13, G.mTop + 1.6);
    grp[1].forEach(function (cd) {
      var x = gx + cd[0], h = cd[1], r = h > 18 ? 4 : 3.5, y0 = G.mTop + 1.6;
      c.save(); c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 3 * L.k;
      c.fillStyle = hgrad(c, x - r, x + r, [[0, '#a8957a'], [0.35, '#f4eadb'], [0.6, '#fff8ec'], [1, '#bba88c']]); rectCm(c, x - r, y0, x + r, y0 + h);
      c.restore();
      c.fillStyle = 'rgba(255,250,240,.6)'; c.beginPath(); c.ellipse(X(x), Y(y0 + h), r * L.k, 0.8 * L.k, 0, 0, 6.283); c.fill();
      c.fillStyle = '#2a1e14'; rectCm(c, x - 0.15, y0 + h, x + 0.15, y0 + h + 1.2);
      DECO.flames.push({ x: x, y: y0 + h + 1.1, ph: rng() * 10 });
    });
  });
}
function alphaPoints(im, n, x0, y0, wcm, hcm, minAlpha, yFrom, yTo, seed) {
  // random points (cm) inside the opaque part of an image, for placing bulbs on garland/tree
  var pts = [];
  if (!im) return pts;
  var sw = 96, sh = Math.max(8, Math.round(96 * im.naturalHeight / im.naturalWidth)), cc = mk(sw, sh), x = cc.getContext('2d');
  x.drawImage(im, 0, 0, sw, sh);
  var d; try { d = x.getImageData(0, 0, sw, sh).data; } catch (e) { return pts; }
  rng(seed || 3);
  for (var tries = 0; tries < n * 40 && pts.length < n; tries++) {
    var u = rng(), v = yFrom + rng() * (yTo - yFrom), px = Math.floor(u * sw), py = Math.floor(v * sh);
    if (d[(py * sw + px) * 4 + 3] > minAlpha) {
      var ok = true; for (var k = 0; k < pts.length; k++) { var dx = pts[k].u - u, dy = (pts[k].v - v) * hcm / wcm; if (dx * dx + dy * dy < 0.0016) { ok = false; break; } }
      if (ok) pts.push({ u: u, v: v, x: x0 + u * wcm, y: y0 + hcm - v * hcm });
    }
  }
  return pts;
}
function paintGarland(c) {
  var wcm = G.beamX * 2 + 8, im = TEX.garland.img, asp = im ? im.naturalHeight / im.naturalWidth : 0.22;
  var hcm = Math.min(wcm * asp, 26), y0 = G.mTop - hcm + 4;
  c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 4 * L.k; c.shadowOffsetY = 2 * L.k;
  if (im) c.drawImage(im, X(-wcm / 2), Y(y0 + hcm), wcm * L.k, hcm * L.k);
  else { rng(21); for (var i = 0; i < 260; i++) { var u = rng(), sag = Math.sin((u * 2 % 1) * Math.PI), x = -wcm / 2 + u * wcm, y = G.mTop + 2 - sag * 12 + (rng() - 0.5) * 7;
    c.fillStyle = 'hsl(' + (125 + rng() * 30) + ',40%,' + (12 + rng() * 14) + '%)'; c.beginPath(); c.ellipse(X(x), Y(y), 3.2 * L.k, 1.3 * L.k, rng() * 3, 0, 6.283); c.fill(); } }
  c.restore();
  var pts = im ? alphaPoints(im, 26, -wcm / 2, y0, wcm, hcm, 200, 0.15, 0.85, 11) : [];
  if (!pts.length) for (var j = 0; j < 24; j++) { var u2 = (j + 0.5) / 24, sag2 = Math.sin((u2 * 2 % 1) * Math.PI); pts.push({ x: -wcm / 2 + u2 * wcm, y: G.mTop + 1 - sag2 * 11 }); }
  var cols = ['#ffd27a', '#ff5a4a', '#ffd27a', '#5ad06a', '#ffd27a', '#5ab4ff'];
  pts.forEach(function (p, i) { DECO.bulbs.push({ x: p.x, y: p.y, c: cols[i % cols.length], ph: rng() * 6.28, w: 0.6 + rng() * 1.2 }); });
}
function paintTree(c) {
  var im = TEX.tree.img, wcm = G.treeH * (im ? im.naturalWidth / im.naturalHeight : 0.62);
  c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 10 * L.k; c.shadowOffsetX = -4 * L.k;
  drawObj(c, 'tree', G.treeX, 0, wcm, 0, { asp: 1 / 0.62, draw: function (cc, w, h) {
    cc.fillStyle = '#5a3a20'; cc.fillRect(-w * 0.06, -h * 0.12, w * 0.12, h * 0.12);
    cc.fillStyle = '#7a1e1e'; cc.fillRect(-w * 0.16, -h * 0.1, w * 0.32, h * 0.1);
    for (var i = 0; i < 4; i++) { var t = i / 4; cc.fillStyle = 'hsl(140,40%,' + (14 + i * 3) + '%)'; cc.beginPath(); cc.moveTo(0, -h * (0.42 + t * 0.55)); cc.lineTo(-w * 0.5 * (1 - t * 0.6), -h * (0.12 + t * 0.22)); cc.lineTo(w * 0.5 * (1 - t * 0.6), -h * (0.12 + t * 0.22)); cc.fill(); }
  } });
  c.restore();
  DECO.tree = { x: G.treeX, y: G.treeH * 0.5 };
  var pts = im ? alphaPoints(im, 46, G.treeX - wcm / 2, 0, wcm, G.treeH, 230, 0.1, 0.8, 7) : [];
  if (!pts.length) { rng(4); for (var j = 0; j < 40; j++) { var v = 0.12 + rng() * 0.75, hw = (v - 0.05) * 0.45 * wcm; pts.push({ x: G.treeX + (rng() - 0.5) * 2 * hw, y: G.treeH * (1 - v) }); } }
  pts.forEach(function (p) { DECO.treeLights.push({ x: p.x, y: p.y, ph: rng() * 6.28, w: 0.5 + rng() * 1.5 }); });
}

// ------------------------------------------------------------------ fire (WebGL)
var fcv = $('fire');
var gl = null;
try { gl = fcv.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' }) || fcv.getContext('experimental-webgl'); } catch (e) {}
var VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
var FS = [
'#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
'uniform vec2 uRes; uniform vec2 uOrigin; uniform float uPx; uniform vec3 uBox; uniform float uT;',
'uniform vec4 uFire; uniform float uFlick; uniform float uFade; uniform vec2 uTg[6]; uniform vec3 uSp[16]; uniform vec4 uPile; uniform vec2 uBrickCm;',
'uniform sampler2D uNoise; uniform sampler2D uBrick; uniform sampler2D uPileTex; uniform sampler2D uInt; uniform float uHasInt;',
'float noise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return texture2D(uNoise,(i+f+0.5)/256.0).r; }',
'float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p=p*2.03+vec2(17.3,9.1); a*=0.5; } return v*1.0667; }',
'vec3 fireCol(float x){ x=clamp(x,0.0,1.5);',
'  vec3 c=mix(vec3(0.0),vec3(0.45,0.03,0.0),smoothstep(0.0,0.18,x));',
'  c=mix(c,vec3(1.0,0.28,0.02),smoothstep(0.12,0.42,x));',
'  c=mix(c,vec3(1.0,0.62,0.12),smoothstep(0.38,0.72,x));',
'  c=mix(c,vec3(1.0,0.9,0.6),smoothstep(0.7,1.1,x)); return c*(1.0+0.6*smoothstep(0.9,1.5,x)); }',
// flame field: q in cm, x from centre, y up from the opening floor. Several tongues rise from the log pile,
// each with its own breathing height; turbulence displaces them more the higher they go.
'float flame(vec2 q, float t, float halfw){',
'  float base = 11.0; float sp = uFire.y; float yy0 = q.y-base;',
'  vec2 p = q/vec2(10.0,14.0);',
'  float w1 = fbm(p*0.8+vec2(0.0,-t*sp*1.2));',
'  float w2 = noise(p*1.6+vec2(5.2,-t*sp*1.9));',
'  float lift = clamp(yy0/18.0,0.0,1.6);',
'  vec2 qd = q + vec2((w1-0.5)*15.0+(w2-0.5)*5.0, (w2-0.5)*5.0)*lift;',
'  float m = 0.0;',
'  for (int i=0;i<6;i++){ float fi=float(i); float u=fi/5.0-0.5;',
'    vec2 tg = uTg[i]; float sx = tg.x; float hh = tg.y;',
'    float dy = max(qd.y-base,0.0)/hh;',
'    float dx = (qd.x-sx)/(5.5+hh*0.14);',
'    m = max(m, exp(-dx*dx*(1.0+dy*2.5))*(1.0-dy));',
'  }',
'  float n = fbm(vec2(qd.x/6.5, qd.y/9.0 - t*sp*2.4));',
'  float n3 = noise(vec2(qd.x/2.6, qd.y/3.4 - t*sp*4.5));',
'  float f = m*(0.35+n*1.15) - 0.12 - (n3-0.5)*0.22*lift*min(m*3.0,1.0);',
'  float bed = smoothstep(base+5.0, base-5.0, q.y)*smoothstep(halfw*1.15, halfw*0.55, abs(q.x));',
'  f = max(f, bed*(0.35+0.5*n));',
'  return f; }',
'vec3 interior(vec3 E, vec3 d, out float lit){',
'  float W=uBox.x; float H=uBox.y; float D=uBox.z; float Wb=W*0.72; float Hb=H*0.82; float dist=-E.z;',
'  float best = (D+dist)/dist; int surf = 0;',
'  float k=(W-Wb)/(2.0*D);',
'  if (d.x < 0.0) { float tl=(-W*0.5-k*dist)/(d.x-k*dist); if (tl>0.999 && tl<best){best=tl; surf=1;} }',
'  if (d.x > 0.0) { float tr=(W*0.5+k*dist)/(d.x+k*dist); if (tr>0.999 && tr<best){best=tr; surf=2;} }',
'  if (d.y < 0.0) { float tf=E.y/(-d.y); if (tf>0.999 && tf<best){best=tf; surf=3;} }',
'  float cc=(H-Hb)/D; float den=d.y+cc*dist; if (den>0.0){ float tc=(H-E.y+cc*dist)/den; if (tc>0.999 && tc<best){best=tc; surf=4;} }',
'  vec3 p=E+best*d; vec3 col; float shade=1.0;',
'  if (surf==0){ col=texture2D(uBrick, vec2(p.x,-p.y)/uBrickCm).rgb; }',
'  else if (surf==3){ float a=noise(p.xz*0.35)*0.6+noise(p.xz*1.7)*0.4; col=vec3(0.22,0.2,0.19)*(0.5+a*0.7); }',
'  else if (surf==4){ col=vec3(0.03,0.025,0.02); }',
'  else { col=texture2D(uBrick, vec2(p.z*(surf==1?1.0:-1.0)+7.0,-p.y)/uBrickCm).rgb; shade=0.72; }',
'  float soot = smoothstep(H*0.25, H*0.95, p.y)*0.8 + (noise(p.xy*0.08+p.z*0.05)-0.5)*0.3;',
'  col *= (1.0-clamp(soot,0.0,0.92))*shade;',
'  vec3 F=vec3(0.0, 14.0, D*0.45); float dd=length(p-F);',
'  lit = uFire.z*uFlick*(1.5/(1.0+dd*dd/(26.0*26.0)));',
'  return col; }',
'void main(){',
'  vec2 fc=vec2(gl_FragCoord.x, uRes.y-gl_FragCoord.y);',
'  vec2 cm=(fc-uOrigin)/uPx;',
'  float W=uBox.x; float H=uBox.y; float t=uT;',
'  vec2 q=vec2(cm.x-W*0.5, H-cm.y);',
'  vec3 E=vec3(0.0, H*0.85, -300.0); vec3 d=vec3(q.x, q.y-E.y, 300.0);',
'  float lit; vec3 back;',
'  if (uHasInt > 0.5) { vec2 iu = clamp(cm/vec2(W,H), 0.0, 1.0); back = texture2D(uInt, iu).rgb*1.6;',
'    vec2 fp = vec2(q.x*0.8, q.y-14.0); lit = uFire.z*uFlick*(1.5/(1.0+dot(fp,fp)/(30.0*30.0))) + 0.08*uFire.z; }',
'  else back=interior(E,d,lit);',
'  vec3 col = back*(0.04+lit*vec3(1.0,0.55,0.28));',
'  float halfw = uBox.x*0.25;',
'  float f = flame(q, t, halfw);',
'  vec3 fire = fireCol(f*1.2)*uFire.z*smoothstep(0.0,0.06,f);',
'  col += fire*1.25;',
// ember bed under the logs
'  vec2 pu = vec2((q.x-uPile.x)/uPile.z, (uPile.y+uPile.w-q.y)/uPile.w);',
'  if (pu.x>0.0 && pu.x<1.0 && pu.y>0.0 && pu.y<1.0){',
'    vec4 B = texture2D(uPileTex, pu);',
'    float pulse = 0.45+0.85*noise(q*0.5+vec2(t*0.5,-t*0.3));',
'    vec3 bc = B.rgb*(0.25+0.9*pulse*uFire.w)*(0.6+0.4*uFlick) + vec3(1.0,0.35,0.05)*B.r*pulse*0.35*uFire.w;',
'    col = mix(col, bc, B.a);',
'  }',
// sparks (positions computed in JS)
'  if (q.y > 8.0) for (int i=0;i<16;i++){ vec3 sp=uSp[i];',
'    vec2 dv=(q-sp.xy)*vec2(1.0,0.45); col += vec3(1.0,0.55,0.18)*smoothstep(0.55,0.0,length(dv))*sp.z; }',
'  col = vec3(1.0)-exp(-col*1.35);',
'  gl_FragColor=vec4(col*uFade,1.0);',
'}'].join('\n');

var prog, U = {}, texNoise, texBrick, texPile, fireOk = false;
function initGL() {
  if (!gl) return;
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
  try {
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.error(e); gl = null; return; }
  gl.useProgram(prog);
  var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var aP = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 0, 0);
  ['uRes', 'uOrigin', 'uPx', 'uBox', 'uT', 'uFire', 'uFlick', 'uFade', 'uTg', 'uSp', 'uPile', 'uBrickCm', 'uNoise', 'uBrick', 'uPileTex', 'uInt', 'uHasInt'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
  // noise texture 256x256
  var nd = new Uint8Array(256 * 256 * 4); for (var i = 0; i < nd.length; i++) nd[i] = (Math.random() * 256) | 0;
  texNoise = mkTex(0, function () { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, nd); }, true);
  // firebox brick (power of two for REPEAT)
  var bc = mk(512, 512); bc.getContext('2d').drawImage(texImg('brick'), 0, 0, 512, 512);
  texBrick = mkTex(1, function () { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bc); }, true);
  gl.uniform1i(U.uNoise, 0); gl.uniform1i(U.uBrick, 1); gl.uniform1i(U.uPileTex, 2); gl.uniform1i(U.uInt, 3);
  if (TEX.interior.img) { mkTex(3, function () { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, TEX.interior.img); }, false); gl.uniform1f(U.uHasInt, 1); }
  else gl.uniform1f(U.uHasInt, 0);
  fireOk = true;
}
function mkTex(unit, upload, repeat) {
  var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  upload();
  var wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
// log pile painted in cm and uploaded as one texture
var PILE = {};
function logFallback(seed) { return { asp: 0.24, draw: function (cc, w, h) {
  rng(seed); var g = cc.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, '#5a4430'); g.addColorStop(0.45, '#3a2a1c'); g.addColorStop(1, '#140c07');
  cc.fillStyle = g; cc.beginPath(); cc.moveTo(-w / 2 + h / 3, -h); cc.lineTo(w / 2 - h / 3, -h); cc.quadraticCurveTo(w / 2, -h / 2, w / 2 - h / 3, 0); cc.lineTo(-w / 2 + h / 3, 0); cc.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + h / 3, -h); cc.fill();
  cc.strokeStyle = 'rgba(0,0,0,.35)'; cc.lineWidth = Math.max(1, h * 0.04);
  for (var i = 0; i < 9; i++) { var yy = -h * (0.15 + rng() * 0.7); cc.beginPath(); cc.moveTo(-w / 2 + h * 0.4 + rng() * w * 0.2, yy); cc.lineTo(w / 2 - h * 0.4 - rng() * w * 0.2, yy + (rng() - 0.5) * h * 0.1); cc.stroke(); }
  cc.fillStyle = '#8a6a48'; cc.beginPath(); cc.ellipse(-w / 2 + h / 3, -h / 2, h * 0.22, h * 0.48, 0, 0, 6.283); cc.fill();
  cc.strokeStyle = '#5a4028'; cc.lineWidth = Math.max(1, h * 0.03); for (var r = 1; r < 4; r++) { cc.beginPath(); cc.ellipse(-w / 2 + h / 3, -h / 2, h * 0.055 * r, h * 0.12 * r, 0, 0, 6.283); cc.stroke(); }
} }; }
function paintPile() {
  var W = G.W;
  // 1) ember bed -> WebGL texture (soft and glowing, so low resolution is fine)
  if (gl) {
    var bw = W * 0.8, bimg = TEX.embers.img, bh = Math.min(bw * (bimg ? bimg.naturalHeight / bimg.naturalWidth : 0.22), 16), ppc = Math.min(6, 1024 / bw);
    var c = mk(bw * ppc, bh * ppc), x = c.getContext('2d');
    if (bimg) x.drawImage(bimg, 0, 0, c.width, c.height);
    else { rng(8); for (var i = 0; i < 160; i++) { var u = rng(), v = rng() * (1 - Math.abs(u - 0.5) * 1.6); x.fillStyle = 'hsl(' + (8 + rng() * 25) + ',100%,' + (22 + rng() * 38) + '%)'; x.beginPath(); x.arc(u * c.width, c.height * (1 - v * 0.9), c.height * (0.05 + rng() * 0.08), 0, 6.283); x.fill(); } }
    PILE = { x: -bw / 2, y: -1, w: bw, h: bh };
    if (texPile) gl.deleteTexture(texPile);
    texPile = mkTex(2, function () { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }, false);
  }
  // 2) grate + logs -> two full-resolution 2D canvases (shadowed and firelit), cross-faded by the flicker
  var ph = Math.min(G.H * 0.62, 40);
  var x0 = X(-W / 2), y0 = Y(G.ob + ph), x1 = X(W / 2), y1 = Y(G.ob);
  var vx0 = Math.max(0, Math.floor(x0)), vy0 = Math.max(0, Math.floor(y0)), vx1 = Math.min(L.Wp, Math.ceil(x1)), vy1 = Math.min(L.Hp, Math.ceil(y1));
  var w = Math.max(1, vx1 - vx0), h = Math.max(1, vy1 - vy0);
  [logsC, logsLitC].forEach(function (cv) { cv.width = w; cv.height = h; cv.style.left = vx0 + 'px'; cv.style.top = vy0 + 'px'; cv.style.width = w + 'px'; cv.style.height = h + 'px'; });
  var raw = mk(w, h), r = raw.getContext('2d');
  r.translate(-vx0, -vy0);
  var saveY0 = L.y0; L.y0 = L.y0 - G.ob * L.k; // y measured from the opening floor
  var lw = W * 0.62;
  if (TEX.grate.img) drawObj(r, 'grate', 0, 0, W * 0.66);
  else { r.fillStyle = '#121010'; [-1, 1].forEach(function (s) { rectCm(r, s * W * 0.3 - 1.2, 0, s * W * 0.3 + 1.2, 16); r.beginPath(); r.arc(X(s * W * 0.3), Y(17), 1.8 * L.k, 0, 6.283); r.fill(); }); rectCm(r, -W * 0.36, 4.5, W * 0.36, 6.5); }
  drawObj(r, 'log3', W * 0.02, 6.5, lw, -0.03, logFallback(1));
  drawObj(r, 'log2', -W * 0.13, 2.0, lw * 0.82, 0.09, logFallback(2));
  drawObj(r, 'log1', W * 0.15, 2.5, lw * 0.78, -0.11, logFallback(3));
  var gTop = Y(ph) - vy0, gBot = Y(0) - vy0;
  L.y0 = saveY0;
  // shadowed: logs are back-lit by the flames, fronts stay dark
  var d = logsC.getContext('2d'); d.drawImage(raw, 0, 0);
  d.globalCompositeOperation = 'source-atop';
  var gd = d.createLinearGradient(0, gTop, 0, gBot); gd.addColorStop(0, 'rgba(10,5,3,.9)'); gd.addColorStop(0.6, 'rgba(22,10,4,.84)'); gd.addColorStop(1, 'rgba(90,30,8,.6)');
  d.fillStyle = gd; d.fillRect(0, 0, w, h); d.globalCompositeOperation = 'source-over';
  // firelit: warm from below (embers), glowing cracks
  var l = logsLitC.getContext('2d'); l.drawImage(raw, 0, 0);
  l.globalCompositeOperation = 'source-atop';
  var gl3 = l.createLinearGradient(0, gTop, 0, gBot); gl3.addColorStop(0, 'rgba(30,12,5,.72)'); gl3.addColorStop(0.55, 'rgba(110,45,12,.5)'); gl3.addColorStop(1, 'rgba(255,120,30,.35)');
  l.fillStyle = gl3; l.fillRect(0, 0, w, h);
  try { // emission from ember-coloured pixels
    var id = r.getImageData(0, 0, w, h), px = id.data;
    for (var i2 = 0; i2 < px.length; i2 += 4) { var hot = (px[i2] - px[i2 + 2] * 1.5 - 60) / 90; if (hot > 0 && px[i2 + 3] > 0) { hot = Math.min(1, hot); px[i2] = 255 * hot; px[i2 + 1] = 110 * hot; px[i2 + 2] = 20 * hot; } else px[i2 + 3] = 0; }
    var em = mk(w, h); em.getContext('2d').putImageData(id, 0, 0);
    l.globalCompositeOperation = 'lighter'; l.drawImage(em, 0, 0); d.globalCompositeOperation = 'lighter'; d.globalAlpha = 0.5; d.drawImage(em, 0, 0); d.globalAlpha = 1; d.globalCompositeOperation = 'source-over';
  } catch (e) {}
  l.globalCompositeOperation = 'source-over';
}
var logsC = $('logs'), logsLitC = $('logsLit');

// fire canvas covers only the visible part of the opening, at reduced resolution
var FR = { scale: 0.4, minS: 0.22, maxS: 0.7 };
function placeFire() {
  var x0 = X(-G.W / 2), y0 = Y(G.ob + G.H), x1 = X(G.W / 2), y1 = Y(G.ob);
  var vx0 = Math.max(0, Math.floor(x0)), vy0 = Math.max(0, Math.floor(y0)), vx1 = Math.min(L.Wp, Math.ceil(x1)), vy1 = Math.min(L.Hp, Math.ceil(y1));
  var w = Math.max(1, vx1 - vx0), h = Math.max(1, vy1 - vy0);
  FR.css = { x: vx0, y: vy0, w: w, h: h, ox: x0 - vx0, oy: y0 - vy0 };
  fcv.style.left = vx0 + 'px'; fcv.style.top = vy0 + 'px'; fcv.style.width = w + 'px'; fcv.style.height = h + 'px';
  sizeFire();
}
function sizeFire() {
  if (!FR.css) return;
  fcv.width = Math.max(2, Math.round(FR.css.w * FR.scale)); fcv.height = Math.max(2, Math.round(FR.css.h * FR.scale));
  if (gl) gl.viewport(0, 0, fcv.width, fcv.height);
}

// ------------------------------------------------------------------ flicker, FX layer
var flick = 1, flickT = 0, fade = 1, fadeTarget = 1;
function updFlick(dt, t) {
  var target = 0.82 + 0.1 * Math.sin(t * 1.7) + 0.06 * Math.sin(t * 4.3 + 1.1) + 0.05 * Math.sin(t * 11.0) + (Math.random() - 0.5) * 0.12 * (cur.speed);
  flick += (target - flick) * Math.min(1, dt * 8);
}
var GLOW = {};
function glowSprite(col) {
  if (GLOW[col]) return GLOW[col];
  var c = mk(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.08, col); g.addColorStop(0.3, col.replace('rgb', 'rgba').replace(')', ',.35)')); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); GLOW[col] = c; return c;
}
function hexRgb(h) { return 'rgb(' + parseInt(h.substr(1, 2), 16) + ',' + parseInt(h.substr(3, 2), 16) + ',' + parseInt(h.substr(5, 2), 16) + ')'; }
var flakes = [];
var fx = fxc.getContext('2d');
function drawFx(t, dt) {
  fx.clearRect(0, 0, fxc.width, fxc.height);
  if (fade <= 0.01) return;
  fx.globalAlpha = 1;
  var k = L.k, Wp = L.Wp, Hp = L.Hp;
  function vis(x, y, r) { var sx = X(x), sy = Y(y); return sx > -r && sx < Wp + r && sy > -r && sy < Hp + r; }
  // snow in the window
  var w = DECO.win;
  if (w && vis((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, (w.x1 - w.x0) * k)) {
    fx.save(); fx.beginPath();
    if (w.mx !== undefined) { var m = 2.2; [[w.x0, w.my + m, w.mx - m, w.y1], [w.mx + m, w.my + m, w.x1, w.y1], [w.x0, w.y0, w.mx - m, w.my - m], [w.mx + m, w.y0, w.x1, w.my - m]].forEach(function (r) { fx.rect(X(r[0]), Y(r[3]), (r[2] - r[0]) * k, (r[3] - r[1]) * k); }); }
    else fx.rect(X(w.x0), Y(w.y1), (w.x1 - w.x0) * k, (w.y1 - w.y0) * k);
    fx.clip();
    while (flakes.length < 90) flakes.push({ x: Math.random(), y: Math.random(), s: 0.25 + Math.random() * 0.45, v: 0.03 + Math.random() * 0.05, p: Math.random() * 6 });
    fx.fillStyle = 'rgba(235,242,255,.85)';
    for (var i = 0; i < flakes.length; i++) { var f = flakes[i]; f.y += f.v * dt; f.p += dt * 1.3; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      fx.beginPath(); fx.arc(X(w.x0 + (f.x + Math.sin(f.p) * 0.015) * (w.x1 - w.x0)), Y(w.y1 - f.y * (w.y1 - w.y0)), Math.max(0.8, f.s * k), 0, 6.283); fx.fill(); }
    fx.restore();
  }
  fx.globalCompositeOperation = 'lighter';
  // garland bulbs
  DECO.bulbs.forEach(function (b) { if (!vis(b.x, b.y, 10 * k)) return;
    var a = 0.55 + 0.45 * Math.sin(t * b.w + b.ph); a = a * a; var r = (3.2 + a * 2.2) * k;
    fx.globalAlpha = (0.35 + 0.65 * a) * fade; fx.drawImage(glowSprite(hexRgb(b.c)), X(b.x) - r, Y(b.y) - r, r * 2, r * 2); });
  // tree lights
  DECO.treeLights.forEach(function (b) { if (!vis(b.x, b.y, 10 * k)) return;
    var a = 0.6 + 0.4 * Math.sin(t * b.w + b.ph); var r = (2.2 + a * 1.6) * k;
    fx.globalAlpha = (0.4 + 0.6 * a) * fade; fx.drawImage(glowSprite('rgb(255,200,120)'), X(b.x) - r, Y(b.y) - r, r * 2, r * 2); });
  // candle flames
  fx.globalCompositeOperation = 'source-over';
  DECO.flames.forEach(function (f) { if (!vis(f.x, f.y, 20 * k)) return;
    var s = 1 + 0.08 * Math.sin(t * 9 + f.ph) + 0.05 * Math.sin(t * 23 + f.ph * 2), sw = 0.04 * Math.sin(t * 3.1 + f.ph);
    var fh = 3.0 * s * k, fw = 0.75 * k, x = X(f.x), y = Y(f.y);
    fx.save(); fx.translate(x, y); fx.rotate(sw); fx.globalAlpha = fade;
    var g = fx.createRadialGradient(0, -fh * 0.3, 0, 0, -fh * 0.35, fh * 0.7);
    g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(0.35, 'rgba(255,214,120,.95)'); g.addColorStop(0.75, 'rgba(255,130,30,.6)'); g.addColorStop(1, 'rgba(255,90,10,0)');
    fx.fillStyle = g; fx.beginPath(); fx.moveTo(0, -fh); fx.bezierCurveTo(fw * 1.2, -fh * 0.45, fw, 0, 0, 0); fx.bezierCurveTo(-fw, 0, -fw * 1.2, -fh * 0.45, 0, -fh); fx.fill();
    fx.globalCompositeOperation = 'lighter'; fx.globalAlpha = 0.5 * fade * s;
    var r = 9 * k; fx.drawImage(glowSprite('rgb(255,160,60)'), -r, -fh * 0.4 - r, r * 2, r * 2);
    fx.restore(); fx.globalCompositeOperation = 'source-over'; });
  fx.globalAlpha = 1;
}

// per-frame flame tongue heights and spark positions (cheaper on the CPU than per pixel)
var TG = new Float32Array(12), SP = new Float32Array(48);
function setTongues(t) {
  var halfw = G.W * 0.25, sp = cur.speed;
  for (var i = 0; i < 6; i++) { var u = i / 5 - 0.5;
    TG[i * 2] = u * 2 * halfw * 0.86 + Math.sin(t * 0.37 * sp + i * 2.1) * 2.5;
    TG[i * 2 + 1] = cur.flameH * (0.45 + 0.75 * vnoise(i * 7.3, t * 0.9 * sp)) * (1 - 0.55 * Math.abs(u) * 2) + 4; }
  gl.uniform2fv(U.uTg, TG);
}
function setSparks(t) {
  var halfw = G.W * 0.25, n = 0; // no drawn sparks: the filmed fire has its own
  for (var i = 0; i < 16; i++) {
    if (i >= n) { SP[i * 3 + 2] = 0; continue; }
    var r1 = hash(i, 1), r2 = hash(i, 2), r3 = hash(i, 3), life = (t * (0.22 + r2 * 0.25) * cur.speed + r1) % 1;
    SP[i * 3] = (r3 - 0.5) * halfw * 1.4 + Math.sin(t * 2.3 + i * 1.7) * 3 * life;
    SP[i * 3 + 1] = 14 + life * (cur.flameH * 1.4 + 18);
    SP[i * 3 + 2] = (1 - life) * (1 - life) * 2.4 * (0.6 + 0.4 * Math.sin(t * 30 + i));
  }
  gl.uniform3fv(U.uSp, SP);
}

// ------------------------------------------------------------------ 3D mode: painted blockout + real lights, real fire video behind the opening
// real firewood: the logs in each fire clip were measured (fraction of the video frame), and each fireplace gets a real log length
// generated fire loops: per screen class, painted from our own real-size blockout and animated (first frame = last frame)
var GENFIRE = [{ diag: 27, tol: 5, style: 'stone', file: 'video/fire_gen27.mp4', bright: 'TH_FIRE_GEN27', logLen: 21, logDiam: 4, bed: 999 },
  { diag: 43, tol: 5, style: 'stone', file: 'video/fire_gen43.mp4', bright: 'TH_FIRE_GEN43', logLen: 40, logDiam: 7.5, bed: 999 },
  { diag: 55, tol: 5, style: 'stone', file: 'video/fire_gen55.mp4', bright: 'TH_FIRE_GEN55', logLen: 40, logDiam: 7.5, bed: 99 },
  { diag: 65, tol: 5, style: 'stone', file: 'video/fire_gen65.mp4', bright: 'TH_FIRE_GEN65', logLen: 47, logDiam: 9, bed: 999 },
  { diag: 75, tol: 4, style: 'stone', file: 'video/fire_gen85.mp4', bright: 'TH_FIRE_GEN85', logLen: 37.9, logDiam: 7.1, bed: 999 },   // the 85" loop shown on a 75" firebox: logs 43 x 166/188 = 37.9 cm, the table's own 75" log length
  { diag: 85, tol: 5, style: 'stone', file: 'video/fire_gen85.mp4', bright: 'TH_FIRE_GEN85', logLen: 43, logDiam: 8, bed: 999 }];
var FIREWOOD = { clips: { big: { logFrac: 0.72, diamFrac: 0.225, aspect: 1280 / 754 }, small: { logFrac: 0.45, diamFrac: 0.125, aspect: 1280 / 720 },
    // wide log beds for big fireboxes: 2 or 3 stacks of the same footage (mirrored, time-shifted), pre-composited into ONE video (one decoder on Tizen)
    wide2: { logFrac: 0.72 / 1.8, diamFrac: 0.225, aspect: 1920 / 628 }, wide3: { logFrac: 0.72 / 2.6, diamFrac: 0.225, aspect: 2560 / 580 } },
  // real log length per style (cm), growing a little with the firebox; ranges = [log length, log diameter] a real fire of that kind uses
  // big clip: a proper log fire (36-50 cm logs). Small clip: short split logs, for the Victorian grate and for fireboxes too small for big logs
  target: function (clip, st, W) { return clip === 'small' ? Math.max(15, Math.min(25, W * 0.36)) : Math.max(38, Math.min(st === 'stone' ? 50 : 45, W * 0.42)); },
  ranges: { gen75: [[36, 50], [6.5, 10]], gen43: [[36, 50], [6.5, 10]], gen65: [[36, 50], [6.5, 10]], gen27: [[15, 25], [2.8, 5]], gen55: [[36, 50], [6.5, 10]], gen85: [[36, 50], [6.5, 10]], big: [[36, 50], [6.5, 10]], wide2: [[36, 50], [6.5, 10]], wide3: [[36, 50], [6.5, 10]], small: [[15, 25], [2.8, 5]] } };
var R3 = 1, M3 = null, VID = $('vfire'), VSRC = window.TH_FIRE || null, CLIP = '', vidOk = false, V = {};
var RATE = { cozy: 1, crackling: 1.3, embers: 0.7 };
function layout3d() {
  var Wp = window.innerWidth, Hp = window.innerHeight; L.Wp = Wp; L.Hp = Hp;
  M3.resize(Wp, Hp, R3 * Math.min(window.devicePixelRatio || 1, 3840 / Wp)); // full device pixels, capped at a 4K frame
  if (M3.D.kind === 'niche') return layoutNiche();
  if (M3.D.kind === 'window') return layoutWindow();
  if (M3.D.kind === 'fire') return layoutFire();
  var D = M3.D, O = D.open, z = D.sDepth, fy = M3.frameXY(0, 0, z), fx100 = M3.frameXY(100, 0, z);
  var frameWcm = 100 / (fx100[0] - fy[0]);        // width of the full painted frame at the fireplace front, in cm
  L.autoFit = false; L.fireW = Math.round((O[2] - O[0]) / IN);
  var sc = screenCm(), f = sc.w / frameWcm;
  if (S.mode === 'fit' || f >= 1) { M3.view(1, 0.5, 0.5); L.view = 1; if (S.mode !== 'fit') L.autoFit = true; }
  else {
    // true size: opening, hearth and surround sides in view; the mantel may run off the top, like a TV built into the fireplace
    var top = O[3] + 4, span = top, cy;
    if (sc.h >= span) { var extra = sc.h - span, bottom = -Math.min(extra * 0.3, 12); cy = bottom + sc.h / 2; }
    else cy = top - sc.h / 2;
    var c = M3.frameXY(0, cy, z); M3.view(f, 0.5, c[1]); L.view = f;
  }
  // fire video sits exactly behind the opening hole
  // the fire footage is sized by its logs, not by the opening (FIREWOOD table): what's left of the opening shows the painted firebox
  var clip = FIREWOOD.clips[(CLIP || '').indexOf('small') >= 0 ? 'small' : 'big'], want = FIREWOOD.target[M3.D.id] || 40;
  var ow = O[2] - O[0], oh = O[3] - O[1], vw = Math.min(ow, want / clip.logFrac), vh = vw / clip.aspect; if (vh > oh) { vh = oh; vw = vh * clip.aspect; }
  var cx = (O[0] + O[2]) / 2, a = M3.screen(cx - vw / 2, O[1] + vh, z), b = M3.screen(cx + vw / 2, O[1], z);
  V = { x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] };
  L.logs = { clip: (CLIP || '').indexOf('small') >= 0 ? 'small' : 'big', videoW: +vw.toFixed(1), videoH: +vh.toFixed(1), logLen: +(vw * clip.logFrac).toFixed(1), logDiam: +(vh * clip.diamFrac).toFixed(1), opening: [+ow.toFixed(1), +oh.toFixed(1)] };
  [VID].forEach(function (el) { el.style.left = V.x + 'px'; el.style.top = V.y + 'px'; el.style.width = V.w + 'px'; el.style.height = V.h + 'px'; el.classList.toggle('inset', vw < ow - 1); });
  if (M3.setFireRect) M3.setFireRect(cx - vw / 2, O[1], cx + vw / 2, O[1] + vh);
  L.k = M3.pxPerCm(z);
  // FX positions in screen px
  var G3 = M3.G;
  DECO = { bulbs: [], treeLights: [], flames: [], win: null, px: true };
  if (S.dCandles) (D.flames || []).forEach(function (f) { var p = M3.frameToScreen(f[0], f[1]); DECO.flames.push({ sx: p[0], sy: p[1], ph: Math.random() * 10 }); });
  if (S.dWindow && G3.snow) { var w = G3.snow, m = 3.5, rects = [[w.x0 + 3, w.my + m, w.mx - m, w.y1 - 6], [w.mx + m, w.my + m, w.x1 - 3, w.y1 - 6], [w.x0 + 3, w.y0 + 2, w.mx - m, w.my - m], [w.mx + m, w.y0 + 2, w.x1 - 3, w.my - m]];
    DECO.win = { rects: rects.map(function (r) { var p0 = M3.screen(r[0], r[3], w.z), p1 = M3.screen(r[2], r[1], w.z); return [p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]]; }) };
    var q0 = M3.screen(w.x0, w.y1, w.z), q1 = M3.screen(w.x1, w.y0, w.z); DECO.win.box = [q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1]]; }
  M3.setDeco(S);
  if (!vidOk && fireOk) { FR.css = { x: V.x, y: V.y, w: V.w, h: V.h, ox: 0, oy: 0 }; fcv.style.left = V.x + 'px'; fcv.style.top = V.y + 'px'; fcv.style.width = V.w + 'px'; fcv.style.height = V.h + 'px'; sizeFire(); }
}
function layoutFire() {
  // the screen is the firebox opening at true size; the fire footage stands on the floor, sized by its real firewood
  var sc = screenCm(); M3.setScreen(sc.w, sc.h); L.autoFit = false; L.view = 1; L.fireW = Math.round(sc.w / IN);
  // the widest log bed whose real-size logs (36 cm+) fit the firebox: one stack, then two, then three as the screen grows
  var st = M3.D.style, box = M3.fireBox(), ck = 'small';
  if (st !== 'victorian') ['wide3', 'wide2', 'big'].some(function (c) { var C = FIREWOOD.clips[c]; if (Math.min(box.w, box.h * C.aspect) * C.logFrac >= FIREWOOD.ranges[c][0][0]) { ck = c; return true; } });
  // generated fire (the whole firebox filmed from the viewer's eye at true size) where one exists for this screen; else the filmed clip
  var gen = S.fireSrc !== 'film' && GENFIRE.filter(function (g) { return g.style === st && Math.abs(diag() - g.diag) <= g.tol; })[0];
  if (!gen && window.TH_NOFILMED) gen = GENFIRE.slice().sort(function (a, b) { return Math.abs(diag() - a.diag) - Math.abs(diag() - b.diag); })[0];   // store build without filmed clips: the nearest generated loop
  if (gen) { M3.setGenFire(true, gen.bed); setClip(gen.file); VSRC = window[gen.bright] || window.TH_FIRE || null; L.logs = { clip: 'gen' + gen.diag, logLen: gen.logLen, logDiam: gen.logDiam, opening: [+sc.w.toFixed(1), +sc.h.toFixed(1)] };
    placeVideo(true); L.k = M3.pxPerCm(-10); M3.setDeco(S); DECO = { bulbs: [], treeLights: [], flames: [], win: null, px: true, globe: null, mug: null }; M3.wicks.forEach(function (w) { DECO.flames.push({ p: w, ph: Math.random() * 10 }); }); V = { x: 0, y: 0, w: 0, h: 0 }; return; }
  if (M3.setGenFire) M3.setGenFire(false);
  var clip = FIREWOOD.clips[ck]; setClip(ck);
  var want = FIREWOOD.target(ck, st, sc.w), vw = want / clip.logFrac, vh = vw / clip.aspect;
  if (vw > box.w) { vw = box.w; vh = vw / clip.aspect; }
  if (vh > box.h) { vh = box.h; vw = vh * clip.aspect; }
  var logLen = vw * clip.logFrac;
  M3.setFireRect(-vw / 2, 0, vw / 2, vh, logLen, { small: 1, big: 1, wide2: 2, wide3: 3 }[ck]);
  L.logs = { clip: ck, videoW: +vw.toFixed(1), videoH: +vh.toFixed(1), logLen: +logLen.toFixed(1), logDiam: +(vh * clip.diamFrac).toFixed(1), opening: [+sc.w.toFixed(1), +sc.h.toFixed(1)], box: [+box.w.toFixed(1), +box.h.toFixed(1)], depth: +box.depth.toFixed(1) };
  placeVideo(true);
  if (!vidOk && fireOk) { FR.css = { x: V.x, y: V.y, w: V.w, h: V.h, ox: 0, oy: 0 }; fcv.style.left = V.x + 'px'; fcv.style.top = V.y + 'px'; fcv.style.width = V.w + 'px'; fcv.style.height = V.h + 'px'; sizeFire(); }
  L.k = M3.pxPerCm(-10);
  M3.setDeco(S);
  DECO = { bulbs: [], treeLights: [], flames: [], win: null, px: true, globe: null, mug: null };
  M3.wicks.forEach(function (w) { DECO.flames.push({ p: w, ph: Math.random() * 10 }); });
  V = { x: 0, y: 0, w: 0, h: 0 };
}
var vidRect = [0, 0, 0, 0];
function placeVideo(force) { // keep the DOM video glued to the feathered hole (the viewpoint drifts slowly)
  var r = M3.fireRectPx && M3.fireRectPx(); if (!r) return;
  if (!force && Math.abs(r[0] - vidRect[0]) < 0.3 && Math.abs(r[1] - vidRect[1]) < 0.3 && Math.abs(r[2] - vidRect[2]) < 0.3) return;
  vidRect = r; VID.style.left = r[0] + 'px'; VID.style.top = r[1] + 'px'; VID.style.width = r[2] + 'px'; VID.style.height = r[3] + 'px';
  V = { x: r[0], y: r[1], w: r[2], h: r[3] };
}
function layoutNiche() {
  // the screen is the niche opening at true size
  var sc = screenCm(); M3.setScreen(sc.w, sc.h); L.autoFit = false; L.view = 1;
  L.k = M3.pxPerCm(-10); L.fireW = 0;
  DECO = { bulbs: [], treeLights: [], flames: [], win: null, px: true };
  M3.wicks.forEach(function (w) { DECO.flames.push({ p: w, ph: Math.random() * 10 }); });
  DECO.globe = M3.globe || null; DECO.mug = null;
  V = { x: 0, y: 0, w: 0, h: 0 };
}
function layoutWindow() {
  // the screen is the window: its opening is exactly the screen at true size
  var sc = screenCm(); M3.setScreen(sc.w, sc.h); L.autoFit = false; L.view = 1;
  L.k = M3.pxPerCm(-10); L.fireW = 0;
  DECO = { bulbs: [], treeLights: [], flames: [], win: null, px: true };
  M3.wicks.forEach(function (w) { DECO.flames.push({ p: w, ph: Math.random() * 10 }); });
  DECO.globe = null; DECO.mug = M3.mugTop || null;
  V = { x: 0, y: 0, w: 0, h: 0 };
}
var steam = [];
var globe = { parts: [], shakeAt: 0 };
function drawFxNiche(t, dt) {
  fx.clearRect(0, 0, fxc.width, fxc.height);
  if (fade <= 0.01) return;
  var k = L.k;
  // candle flames, re-projected every frame (the viewpoint drifts)
  DECO.flames.forEach(function (f) { var sp = M3.screen(f.p.x, f.p.y, f.p.z); drawFlame(sp[0], sp[1], k, t, f.ph); });
  // steam over the cocoa
  if (DECO.mug) {
    var mp = M3.screen(DECO.mug.x, DECO.mug.y, DECO.mug.z);
    if (steam.length < 14 && Math.random() < dt * 3) steam.push({ x: (Math.random() - 0.5) * 3, y: 0, life: 1, ph: Math.random() * 6 });
    fx.save(); fx.globalCompositeOperation = 'lighter';
    steam = steam.filter(function (s) { s.life -= dt * 0.22; s.y += dt * 2.2; s.x += Math.sin(t * 1.3 + s.ph + s.y * 0.4) * dt * 0.6; return s.life > 0; });
    steam.forEach(function (s) { var r = (1.2 + (1 - s.life) * 3.5) * k; fx.globalAlpha = 0.07 * s.life * (1 - s.life) * 4 * fade; fx.drawImage(glowSprite('rgb(230,230,240)'), mp[0] + s.x * k - r, mp[1] - s.y * k - r, r * 2, r * 2); });
    fx.restore(); fx.globalAlpha = 1;
  }
  // snow globe: settles slowly, shaken every minute or two
  var G = DECO.globe; if (!G) return;
  var c = M3.screen(G.x, G.y, G.z), R = G.r * k;
  if (!globe.parts.length) for (var i = 0; i < 60; i++) globe.parts.push({ x: (Math.random() - 0.5) * 1.4, y: 0.35 + Math.random() * 0.25, vx: 0, vy: 0, s: 0.3 + Math.random() * 0.5, rest: 0.42 + Math.random() * 0.2 });
  if (!globe.shakeAt) globe.shakeAt = t + 8;
  if (t > globe.shakeAt) { globe.shakeAt = t + 60 + Math.random() * 70; globe.parts.forEach(function (p) { p.vx = (Math.random() - 0.5) * 2.4; p.vy = -(0.8 + Math.random() * 1.6); }); }
  // the glass catches the nearest flames: two small soft highlights that breathe with the flicker
  fx.save(); fx.globalCompositeOperation = 'lighter'; var hl = 0.28 + 0.06 * Math.sin(t * 7.7) + 0.04 * Math.sin(t * 13.3);
  fx.globalAlpha = hl * fade; var hr = R * 0.22; fx.drawImage(glowSprite('rgb(255,236,200)'), c[0] - R * 0.5 - hr, c[1] - R * 0.45 - hr, hr * 2, hr * 2);
  fx.globalAlpha = hl * 0.5 * fade; hr = R * 0.1; fx.drawImage(glowSprite('rgb(255,255,255)'), c[0] + R * 0.35 - hr, c[1] - R * 0.55 - hr, hr * 2, hr * 2); fx.restore();
  fx.save(); fx.beginPath(); fx.arc(c[0], c[1], R, 0, 6.283); fx.clip(); fx.fillStyle = 'rgba(255,255,255,.9)';
  globe.parts.forEach(function (p) {
    p.vx *= Math.pow(0.35, dt); p.vy = p.vy * Math.pow(0.35, dt) + 0.05 * dt; p.vx += Math.sin(t * 0.7 + p.s * 9) * 0.02 * dt;
    p.x += p.vx * dt; p.y += (p.vy + 0.06) * dt;
    var rr = Math.hypot(p.x, p.y); if (rr > 0.92) { p.x *= 0.92 / rr; p.y *= 0.92 / rr; p.vx *= -0.3; p.vy *= -0.3; }
    if (p.y > p.rest - Math.abs(p.x) * 0.15) { p.y = p.rest - Math.abs(p.x) * 0.15; p.vy = 0; p.vx *= 0.5; }
    fx.globalAlpha = (p.vy === 0 ? 0.35 : 0.85) * fade; fx.beginPath(); fx.arc(c[0] + p.x * R, c[1] + p.y * R, Math.max(0.7, p.s * 0.12 * k), 0, 6.283); fx.fill(); });
  fx.restore(); fx.globalAlpha = 1;
}
// a real-looking candle flame (about 2.5 cm tall at true size): dark wick, a translucent blue base, a bright near-white core,
// a soft yellow-orange body that fades out at the tip, a faint halo; height, lean and width flicker with layered noise
var FLAMEC = null;
function flameSprite() { if (FLAMEC) return FLAMEC; var c = document.createElement('canvas'); c.width = 64; c.height = 160; var x = c.getContext('2d');
  x.filter = 'blur(1.6px)';
  var body = x.createRadialGradient(32, 112, 2, 32, 90, 64); body.addColorStop(0, 'rgba(255,250,235,1)'); body.addColorStop(0.28, 'rgba(255,226,150,.95)'); body.addColorStop(0.6, 'rgba(255,160,60,.7)'); body.addColorStop(1, 'rgba(255,110,30,0)');
  x.fillStyle = body; x.beginPath(); x.moveTo(32, 8); x.bezierCurveTo(48, 60, 50, 118, 32, 138); x.bezierCurveTo(14, 118, 16, 60, 32, 8); x.fill();
  var core = x.createRadialGradient(32, 118, 1, 32, 112, 22); core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(1, 'rgba(255,255,240,0)'); x.fillStyle = core; x.beginPath(); x.ellipse(32, 112, 9, 22, 0, 0, 6.283); x.fill();
  var blue = x.createRadialGradient(32, 136, 1, 32, 134, 12); blue.addColorStop(0, 'rgba(90,130,255,.75)'); blue.addColorStop(1, 'rgba(90,130,255,0)'); x.fillStyle = blue; x.beginPath(); x.ellipse(32, 134, 9, 8, 0, 0, 6.283); x.fill();
  x.filter = 'none'; x.strokeStyle = 'rgba(30,20,15,.9)'; x.lineWidth = 2; x.beginPath(); x.moveTo(32, 150); x.quadraticCurveTo(33, 140, 31, 128); x.stroke();
  return (FLAMEC = c); }
function drawFlame(x, y, k, t, ph) {
  var n = Math.sin(t * 7.3 + ph) * 0.5 + Math.sin(t * 13.1 + ph * 1.7) * 0.3 + Math.sin(t * 2.1 + ph * 0.6) * 0.2, h = 2.6 * k * (1 + 0.07 * n), w = h * 0.42 * (1 - 0.04 * n), lean = 0.06 * Math.sin(t * 0.9 + ph) + 0.03 * n;
  fx.save(); fx.globalAlpha = fade; fx.globalCompositeOperation = 'lighter';
  var r = 5 * k; fx.globalAlpha = 0.16 * fade * (1 + 0.1 * n); fx.drawImage(glowSprite('rgb(255,170,80)'), x - r, y - h * 0.6 - r, r * 2, r * 2);   // halo
  fx.globalCompositeOperation = 'source-over'; fx.globalAlpha = fade; fx.translate(x, y + h * 0.16); fx.rotate(lean);
  fx.drawImage(flameSprite(), -w / 2, -h, w, h * 160 / 138); fx.restore(); fx.globalAlpha = 1;
}
function videoFlick() {
  if (!VSRC || !vidOk) return null;
  var i = Math.floor((VID.currentTime % VSRC.dur) * VSRC.fps) % VSRC.b.length, j = (i + 1) % VSRC.b.length, fr = (VID.currentTime * VSRC.fps) % 1;
  var b = VSRC.b[i] * (1 - fr) + VSRC.b[j] * fr;
  return 0.78 + (b - VSRC.mean) * 0.09;
}
function drawFx3D(t, dt) {
  fx.clearRect(0, 0, fxc.width, fxc.height);
  if (fade <= 0.01) return;
  var w = DECO.win, k = L.k;
  if (w) {
    fx.save(); fx.beginPath(); w.rects.forEach(function (r) { fx.rect(r[0], r[1], r[2], r[3]); }); fx.clip();
    while (flakes.length < 90) flakes.push({ x: Math.random(), y: Math.random(), s: 0.25 + Math.random() * 0.45, v: 0.03 + Math.random() * 0.05, p: Math.random() * 6 });
    fx.fillStyle = 'rgba(235,242,255,.85)';
    flakes.forEach(function (f) { f.y += f.v * dt; f.p += dt * 1.3; if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      fx.beginPath(); fx.arc(w.box[0] + (f.x + Math.sin(f.p) * 0.015) * w.box[2], w.box[1] + f.y * w.box[3], Math.max(0.8, f.s * k), 0, 6.283); fx.fill(); });
    fx.restore();
  }
  // dim the video for the Embers preset
  if (S.preset === 'embers') { fx.fillStyle = 'rgba(0,0,0,.42)'; fx.fillRect(V.x, V.y, V.w, V.h * 0.72); }
  // candle flames
  DECO.flames.forEach(function (f) { drawFlame(f.sx, f.sy + 1.2 * k, k, t, f.ph); });
  fx.globalAlpha = 1;
}

// ------------------------------------------------------------------ main loop
// room simulator feed: the finished picture (video + 3D + flames), composed each frame into one canvas the room page shows on its TV
var FEED = /roomfeed=1/.test(QS) ? document.createElement('canvas') : null;
function composeFeed() {
  var W = window.innerWidth, H = window.innerHeight; if (FEED.width !== W) { FEED.width = W; FEED.height = H; } var x = FEED.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (VID.style.display !== 'none' && vidOk) try { x.globalAlpha = +(VID.style.opacity || 1); x.drawImage(VID, parseFloat(VID.style.left) || 0, parseFloat(VID.style.top) || 0, parseFloat(VID.style.width) || W, parseFloat(VID.style.height) || H); x.globalAlpha = 1; } catch (e) {}
  if (M3 && M3.ren) x.drawImage(M3.ren.domElement, 0, 0, W, H);
  x.drawImage(fxc, 0, 0, W, H);
  if (window.__th) window.__th.feed = FEED;
}
var t0 = performance.now(), last = t0, perf = { acc: 0, n: 0, lowFor: 0, okFor: 0 }, fpsOn = /fps/.test(QS);
if (fpsOn) $('fps').hidden = false;
var fxSkip = 0, running = true;
function frame(now) {
  if (!running) return;
  var dt = Math.min(0.1, (now - last) / 1000); last = now;
  var t = (now - t0) / 1000;
  // ease preset params
  var e = Math.min(1, dt * 1.5);
  cur.flameH += (P.flameH - cur.flameH) * e; cur.speed += (P.speed - cur.speed) * e; cur.inten += (P.inten - cur.inten) * e;
  cur.embers += (P.embers - cur.embers) * e; cur.light += (P.light - cur.light) * e; cur.sparks = P.sparks;
  fade += (fadeTarget - fade) * Math.min(1, dt * 0.08 * (fadeTarget < fade ? 1 : 25));
  if (fadeTarget === 1 && fade > 0.999) fade = 1;
  updFlick(dt, t);
  var vf = videoFlick(); if (vf !== null) flick = flick * 0.5 + vf * 0.5;
  var inten = cur.inten * S.bright;
  if (M3 && M3.D.kind === 'fire') {
    if (vidOk) { var rt2 = RATE[S.preset] || 1; if (VID.playbackRate !== rt2) VID.playbackRate = rt2; VID.style.opacity = fade.toFixed(3); }
    VID.style.filter = S.preset === 'embers' ? 'brightness(.55)' : '';
    M3.frame(t, flick, fade, inten * cur.light * (S.preset === 'embers' ? 0.6 : 1), dt);
    placeVideo(false);
    if (!vidOk && fireOk && FR.css) drawGLFire(t, inten);
    $('scene').style.opacity = (0.15 + 0.85 * fade).toFixed(3);
    drawFxNiche(t, dt);
    perfTick(now, dt); if (FEED) composeFeed();
    requestAnimationFrame(frame); return;
  }
  if (M3 && M3.D.kind) {
    M3.frame(t, flick, fade, 1, dt);
    $('scene').style.opacity = (0.15 + 0.85 * fade).toFixed(3);
    drawFxNiche(t, dt);
    perfTick(now, dt); if (FEED) composeFeed();
    requestAnimationFrame(frame); return;
  }
  if (M3) {
    if (vidOk) { var rt = RATE[S.preset] || 1; if (VID.playbackRate !== rt) VID.playbackRate = rt; VID.style.opacity = fade.toFixed(3); }
    M3.frame(t, flick, fade, inten * cur.light);
    if (!vidOk && fireOk) drawGLFire(t, inten);
    $('scene').style.opacity = (0.15 + 0.85 * fade).toFixed(3);
    if ((fxSkip ^= 1) || dt > 0.03) drawFx3D(t, dt * 2);
    perfTick(now, dt); if (FEED) composeFeed();
    requestAnimationFrame(frame); return;
  }
  if (fireOk && FR.css) drawGLFire(t, inten);
  var lo = clamp((flick - 0.6) / 0.45, 0, 1) * fade;
  logsLitC.style.opacity = (lo * clamp(cur.inten, 0.3, 1.1)).toFixed(3); logsC.style.opacity = fade.toFixed(3);
  roomLit.style.opacity = clamp((0.25 + 0.75 * (flick - 0.62) / 0.42) * cur.light * S.bright * fade, 0, 1).toFixed(3);
  $('scene').style.opacity = (0.15 + 0.85 * fade).toFixed(3);
  if ((fxSkip ^= 1) || dt > 0.03) drawFx(t, dt * 2);
  perfTick(now, dt);
  requestAnimationFrame(frame);
}
function drawGLFire(t, inten) {
  {
    var sc = fcv.width / FR.css.w;
    gl.uniform2f(U.uRes, fcv.width, fcv.height);
    gl.uniform2f(U.uOrigin, FR.css.ox * sc, FR.css.oy * sc);
    gl.uniform1f(U.uPx, L.k * sc);
    gl.uniform3f(U.uBox, G.W, G.H, G.depth);
    gl.uniform1f(U.uT, t % 1000);
    gl.uniform4f(U.uFire, cur.flameH, cur.speed, inten, cur.embers);
    gl.uniform1f(U.uFlick, flick); gl.uniform1f(U.uFade, fade); setTongues(t); setSparks(t);
    gl.uniform4f(U.uPile, PILE.x, PILE.y, PILE.w, PILE.h);
    gl.uniform2f(U.uBrickCm, TEX.brick.cm[0], TEX.brick.cm[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
function perfTick(now, dt) {
  perf.acc += dt; perf.n++;
  if (perf.acc > 2) {
    var avg = perf.acc / perf.n * 1000; perf.acc = 0; perf.n = 0;
    if (fpsOn) $('fps').textContent = (1000 / avg).toFixed(0) + ' fps' + (M3 ? ' · 3D' + (vidOk ? ' + video' : '') : ' · fire ' + fcv.width + '×' + fcv.height);
    if (M3) { if (now - t0 > 5000 && avg > 34 && R3 > 0.7) { R3 = Math.max(0.7, R3 * 0.9);   /* resolution steps down only below ~30 fps, and never under 70%: the photo must stay sharp */ M3.resize(L.Wp, L.Hp, R3 * Math.min(window.devicePixelRatio || 1, 3840 / L.Wp)); } return; }
    if (now - t0 < 4000) {} // ignore start-up hitches
    else if (avg > 17.5 && FR.scale > FR.minS) { FR.scale = Math.max(FR.minS, FR.scale * 0.85); FR.maxS = FR.scale; sizeFire(); perf.okFor = 0; }
    else if (avg < 17.4) { if (++perf.okFor >= 3 && FR.scale < FR.maxS) { FR.scale = Math.min(FR.maxS, FR.scale * 1.1); sizeFire(); perf.okFor = 0; } }
    else perf.okFor = 0;
  }
}

// ------------------------------------------------------------------ sound: synthesized crackle + rumble, optional music
var AC = null, master = null, rumbleG = null, crackT = 0;
function audio() {
  if (AC) { if (AC.state === 'suspended') try { AC.resume(); } catch (e) {} return AC; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  master = AC.createGain(); master.gain.value = S.crackle; master.connect(AC.destination);
  var len = AC.sampleRate * 6, nb = AC.createBuffer(2, len, AC.sampleRate);
  for (var ch = 0; ch < 2; ch++) { var d = nb.getChannelData(ch), b0 = 0, b1 = 0, b2 = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2) * 0.4; }
    for (var j = 0; j < 4000; j++) { var a = j / 4000; d[j] = d[j] * a + d[len - 4000 + j] * (1 - a); } } // loop seam
  var src = AC.createBufferSource(); src.buffer = nb; src.loop = true;
  var lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
  rumbleG = AC.createGain(); rumbleG.gain.value = 0.3; src.connect(lp); lp.connect(rumbleG); rumbleG.connect(master); src.start();
  // slow "breathing" of the roar
  var lfo = AC.createOscillator(), lfoG = AC.createGain(); lfo.frequency.value = 0.13; lfoG.gain.value = 0.08; lfo.connect(lfoG); lfoG.connect(rumbleG.gain); lfo.start();
  crack();
  return AC;
}
function crack() {
  if (!AC) return;
  if (AC.state === 'running' && S.crackle > 0 && fade > 0.05) {
    var big = Math.random() < 0.08 * PRESETS[S.preset].crackRate;
    var n = 1 + (Math.random() < 0.35 ? Math.floor(Math.random() * (big ? 7 : 3)) : 0);
    for (var i = 0; i < n; i++) {
      var t = AC.currentTime + 0.01 + i * (0.012 + Math.random() * 0.06);
      var len = Math.floor(AC.sampleRate * (0.002 + Math.random() * (big ? 0.03 : 0.012))), b = AC.createBuffer(1, len, AC.sampleRate), d = b.getChannelData(0);
      for (var j = 0; j < len; j++) d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / len, 4);
      var s = AC.createBufferSource(); s.buffer = b;
      var f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = (big ? 900 : 1800) + Math.random() * 4500; f.Q.value = 0.7 + Math.random();
      var g = AC.createGain(); g.gain.value = (0.15 + Math.random() * 0.55) * (big ? 1.6 : 1);
      var pan = AC.createStereoPanner ? AC.createStereoPanner() : null;
      s.connect(f); f.connect(g);
      if (pan) { pan.pan.value = (Math.random() - 0.5) * 0.6; g.connect(pan); pan.connect(master); } else g.connect(master);
      s.start(t);
    }
  }
  var rate = PRESETS[S.preset].crackRate;
  crackT = setTimeout(crack, (40 + Math.random() * Math.random() * 1400) / rate);
}
function applyVolume() {
  if (master) master.gain.setTargetAtTime((calmScene() ? 0 : S.crackle) * fade, AC.currentTime, 0.3);
  if (rumbleG) rumbleG.gain.value = 0.18 + 0.18 * PRESETS[S.preset].inten;
  var m = $('music'); if (m) m.volume = clamp(S.musicVol * fade, 0, 1);
}
// music: Kevin MacLeod (incompetech.com), CC BY 4.0 — list is filled from music/tracks.js when present
var TRACKS = window.TH_TRACKS || [];
var mi = 0;
function music() {
  var m = $('music');
  if (!S.music || !TRACKS.length) { if (m) m.pause(); return; }
  if (!m) { m = document.createElement('audio'); m.id = 'music'; m.preload = 'auto'; document.body.appendChild(m);
    m.addEventListener('ended', function () { mi = (mi + 1) % TRACKS.length; m.src = TRACKS[mi].file; m.play().catch(function () {}); });
    mi = Math.floor(Math.random() * TRACKS.length); m.src = TRACKS[mi].file; }
  m.volume = clamp(S.musicVol * fade, 0, 1);
  var p = m.play(); if (p && p.catch) p.catch(function () {});
}

// ------------------------------------------------------------------ sleep timer
var sleepAt = 0, asleep = false;
function setSleep() { sleepAt = S.sleep ? Date.now() + S.sleep * 60000 : 0; }
setInterval(function () {
  if (sleepAt && !asleep && Date.now() > sleepAt - 90000) {
    if (fadeTarget !== 0) { fadeTarget = 0; toast('Sleep timer: the fire is going out…', 4000); }
    applyVolume();
    if (fade < 0.02 && Date.now() > sleepAt) goSleep();
  }
}, 1000);
function goSleep() {
  asleep = true; running = false; $('black').classList.add('on');
  var m = $('music'); if (m) m.pause(); if (AC) try { AC.suspend(); } catch (e) {}
  screenSaver(true);
}
function wake() {
  if (!asleep && fadeTarget === 1) return false;
  asleep = false; fadeTarget = 1; S.sleep = 0; save(); setSleep(); $('black').classList.remove('on'); screenSaver(false);
  if (AC) try { AC.resume(); } catch (e) {}
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  music(); applyVolume(); toast('Welcome back'); return true;
}

// ------------------------------------------------------------------ consumer UI: a dock of big tiles, sheets of picture cards
var ICON = {
  scene: '<svg viewBox="0 0 48 48"><rect x="5" y="9" width="38" height="26" rx="3" stroke="currentColor" stroke-width="4" fill="none"/><path d="M17 42h14M24 35v7" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
  style: '<svg viewBox="0 0 48 48"><path d="M6 42V12h36v30M2 12h44M12 42V22h24v20" stroke="currentColor" stroke-width="4" fill="none" stroke-linejoin="round"/><path d="M24 26c1 3 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 3-6 0 2 1 3 2 3-1-3 0-5 0-7z" fill="currentColor"/></svg>',
  fire: '<svg viewBox="0 0 48 48"><path d="M24 4c2 7 10 11 10 22a10 10 0 0 1-20 0c0-5 3-8 5-11 0 4 2 6 4 6-2-6 0-12 1-17z" fill="currentColor"/></svg>',
  deco: '<svg viewBox="0 0 48 48"><path d="M24 3l3.2 7.4 8 .7-6 5.3 1.8 7.8L24 20l-7 4.2 1.8-7.8-6-5.3 8-.7z" fill="currentColor"/><path d="M24 22l10 17H14z" fill="currentColor" opacity=".55"/><rect x="21" y="39" width="6" height="6" rx="1" fill="currentColor"/></svg>',
  music: '<svg viewBox="0 0 48 48"><path d="M18 34V10l20-5v24" stroke="currentColor" stroke-width="4" fill="none" stroke-linejoin="round"/><circle cx="13" cy="35" r="6" fill="currentColor"/><circle cx="33" cy="30" r="6" fill="currentColor"/></svg>',
  sleep: '<svg viewBox="0 0 48 48"><path d="M30 6a17 17 0 1 0 12 26A15 15 0 0 1 30 6z" fill="currentColor"/></svg>',
  size: '<svg viewBox="0 0 48 48"><rect x="4" y="8" width="40" height="26" rx="3" stroke="currentColor" stroke-width="4" fill="none"/><path d="M16 42h16M24 34v8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>',
  more: '<svg viewBox="0 0 48 48"><circle cx="10" cy="24" r="4.5" fill="currentColor"/><circle cx="24" cy="24" r="4.5" fill="currentColor"/><circle cx="38" cy="24" r="4.5" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function flameArt(h, glow) { // little fire illustration for the Fire cards
  return '<div class="flameart" style="--h:' + h + ';--g:' + glow + '"><i class="f1"></i><i class="f2"></i><i class="f3"></i><b></b></div>';
}
function tvArt(d) { var w = Math.round(46 + (d - 27) * 1.55), h = Math.round(w * 9 / 16); return '<div class="tvart"><i style="width:' + w + 'px;height:' + h + 'px"></i><em></em></div>'; }
function windowArt() { // crop of the painted window from the room picture
  var sc = 120 / 826; return '<div class="winart" style="width:' + Math.round(576 * sc) + 'px;height:120px;background-size:' + Math.round(3840 * sc) + 'px auto;background-position:' + Math.round(-474 * sc) + 'px ' + Math.round(-394 * sc) + 'px"></div>';
}
var SIZES = [27, 32, 43, 50, 55, 65, 75, 85];
var DECOS = [
  { k: 'dGarland', name: 'Garland', img: 'img/f2_garland.webp' }, { k: 'dStockings', name: 'Stockings', img: 'img/f2_stocking1.webp', note: 'On 50″ and larger' },
  { k: 'dCandles', name: 'Candles & lantern', img: 'img/niche_candles.webp' }, { k: 'dCones', name: 'Pine cones', img: 'img/f2_cones.webp' }
];
// with the generated fire the firebox is the film itself: only what hangs above it (garland, stockings) is on offer
function decos() { return L.logs && /^gen/.test(L.logs.clip || '') ? DECOS.filter(function (d) { return d.k === 'dGarland' || d.k === 'dStockings'; }) : DECOS; }
function decoCount() { var n = 0; decos().forEach(function (d) { if (S[d.k]) n++; }); return n; }
function sleepLabel(v) { return v ? (v % 60 ? (v / 60).toFixed(1).replace('.0', '') + ' hours' : (v === 60 ? '1 hour' : v / 60 + ' hours')).replace('0.5 hours', '30 minutes') : 'Off'; }
function trackName() { return TRACKS.length ? TRACKS[mi].title : ''; }

var ALL_TILES = [
  { id: 'scene', name: 'Scene', value: function () { return S.scene === 'shelf' ? 'Christmas shelf' : S.scene === 'window' ? 'Frosty window' : 'Fireplace'; } },
  { id: 'fire', name: 'Fire', fireOnly: true, value: function () { return PRESETS[S.preset].name; } },
  { id: 'style', name: 'Fireplace', fireOnly: true, value: function () { return M3 && M3.D.kind === 'fire' ? M3.D.name : ''; } },
  { id: 'deco', name: 'Decorations', fireOnly: true, value: function () { var n = decoCount(), N = decos().length; return n === N ? 'All on' : n ? n + ' of ' + N : 'Off'; } },
  { id: 'music', name: 'Music', value: function () { return S.music && TRACKS.length ? 'Playing' : 'Off'; } },
  { id: 'sleep', name: 'Sleep timer', value: function () { return S.sleep ? sleepLeft() : 'Off'; } },
  { id: 'size', name: 'TV size', value: function () { return diag() + '″'; } },
  { id: 'more', name: 'More', value: function () { return ''; } }
];
function tiles() { return ALL_TILES.filter(function (t) { return !(t.fireOnly && calmScene()) && !(t.id === 'style' && window.TH_NOFILMED); }); }   // one fireplace in the release: no single-choice style tile
function sleepLeft() { var m = Math.max(1, Math.round((sleepAt - Date.now()) / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60 ? m % 60 + ' min' : '') : m + ' min left'; }
function set(k, v) { S[k] = v; save(); applySetting(k); }
function applySetting(id) {
  if (id === 'preset') { P = PRESETS[S.preset]; applyVolume(); }
  else if (id === 'crackle' || id === 'musicVol') applyVolume();
  else if (id === 'music') { if (S.music) audio(); music(); }
  else if (id === 'sleep') setSleep();
  else if (id === 'bright') {}
  else if (id === 'frame' || id === 'drift' || id === 'dist' || id === 'fireSrc') { applyLook(); rebuild(); }
  else if (id === 'style' || id === 'diag' || id === 'diagAuto' || id === 'scene') { swapModel(); applyVolume(); }
  else { if (id === 'mode' || id === 'width') S.pan = 0; rebuild(); }
}
function nextTrack() { var m = $('music'); if (!m || !TRACKS.length) return; mi = (mi + 1) % TRACKS.length; m.src = TRACKS[mi].file; m.play().catch(function () {}); }

// sheets: rows of cards. card = { label, sub, art, sel(), act(), cls }
function SHEET(id) {
  if (id === 'fire') return { title: 'Choose your fire', rows: [[
    { label: 'Cozy', sub: 'Steady, gentle flames', art: flameArt(0.75, 0.6), sel: function () { return S.preset === 'cozy'; }, act: function () { set('preset', 'cozy'); } },
    { label: 'Crackling', sub: 'Tall, lively flames', art: flameArt(1, 0.85), sel: function () { return S.preset === 'crackling'; }, act: function () { set('preset', 'crackling'); } },
    { label: 'Embers', sub: 'Low glow for late evenings', art: flameArt(0.35, 1), sel: function () { return S.preset === 'embers'; }, act: function () { set('preset', 'embers'); } }]] };
  if (id === 'deco') return { title: 'Decorations', sub: 'Press OK to switch each one on or off', rows: [decos().map(function (d) {
    return { label: d.name, sub: d.note || '', art: d.win ? windowArt() : '<img src="' + d.img + '" alt="">', toggle: true, sel: function () { return S[d.k]; }, act: function () { set(d.k, !S[d.k]); } }; })] };
  if (id === 'music') {
    if (!TRACKS.length) return { title: 'Music', sub: 'No music is included in this version', rows: [[{ label: 'OK', act: function () { ui.back(); } }]] };
    return { title: 'Christmas music', sub: S.music ? 'Now playing: “' + trackName() + '” — Kevin MacLeod' : 'Calm holiday classics by Kevin MacLeod', rows: [[
      { label: 'Off', sub: 'Just the fire', art: '<div class="bigglyph">' + ICON.fire + '</div>', sel: function () { return !S.music; }, act: function () { set('music', false); } },
      { label: 'Christmas music', sub: '6 calm carols', art: '<div class="bigglyph">' + ICON.music + '</div>', sel: function () { return S.music; }, act: function () { set('music', true); } },
      { label: 'Next song', sub: S.music ? 'Skip to the next carol' : 'Turn music on first', art: '<div class="bigglyph skip">›</div>', act: function () { if (!S.music) set('music', true); else nextTrack(); setTimeout(function () { ui.render(); }, 50); } }]] };
  }
  if (id === 'sleep') return { title: 'Sleep timer', sub: 'The fire and sound fade out gently, then the screen goes dark', rows: [[0, 30, 60, 90, 120].map(function (v) {
    return { label: v ? (v < 60 ? '30' : v / 60 + '') : 'Off', sub: v ? (v < 60 ? 'minutes' : v === 60 ? 'hour' : 'hours') : 'Burn all night', cls: 'chip', sel: function () { return S.sleep === v; }, act: function () { set('sleep', v); if (v) toast('The fire will fade out in ' + sleepLabel(v)); } }; })] };
  if (id === 'size') {
    var sc0 = screenCm(), sub = 'Your screen becomes a real ' + Math.round(sc0.w) + ' × ' + Math.round(sc0.h) + ' cm opening. Set your TV size so everything is drawn at its true size.';
    var autoCard = { label: DET ? 'Auto' : 'Auto', sub: DET ? DET + '″ detected' : 'Not detected', art: tvArt(DET || 55), cls: 'tv', sel: function () { return S.diagAuto !== false && !!DET; }, act: function () { if (DET) { S.mode = 'life'; set('diagAuto', true); } } };
    return { title: 'Size', sub: sub, rows: [
      [autoCard].concat(SIZES.map(function (d) { return { label: d + '″', art: tvArt(d), cls: 'tv', sel: function () { return (S.diagAuto === false || !DET) && S.diag === d; }, act: function () { S.diagAuto = false; S.mode = 'life'; set('diag', d); } }; }))] };
  }
  if (id === 'scene') {
    var fp = { thumb: 'img/thumb_f2_' + fireStyle() + '.jpg' }, np = window.TH_PAINT.niche || {};
    return { title: 'Scenes', sub: 'Each scene is drawn at its real size, so your TV looks like a window into it', rows: [[
      { label: 'Fireplace', sub: 'Crackling fire, garland, stockings', art: '<img class="thumb" src="' + fp.thumb + '" alt="">', cls: 'style', sel: function () { return S.scene !== 'shelf' && S.scene !== 'window'; }, act: function () { set('scene', 'fireplace'); } },
      { label: 'Christmas shelf', sub: 'Candlelit shelves, real size', art: '<img class="thumb" src="' + np.thumb + '" alt="">', cls: 'style', sel: function () { return S.scene === 'shelf'; }, act: function () { set('scene', 'shelf'); } },
      { label: 'Frosty window', sub: 'Snowfall, lantern, village lights', art: '<img class="thumb" src="' + (window.TH_PAINT.window || {}).thumb + '" alt="">', cls: 'style', sel: function () { return S.scene === 'window'; }, act: function () { set('scene', 'window'); } }]] };
  }
  if (id === 'style') {
    var rec = recommended(), F = window.TH3D ? window.TH3D.FIRE2 : {};
    return { title: 'Fireplace', sub: 'Your ' + diag() + '″ screen is the opening of a real fireplace. Pick what it is built from.', rows: [(window.TH_NOFILMED ? ['stone'] : ['brick', 'stone', 'victorian']).map(function (m) {   /* store build without the filmed clips: only the generated-fire fireplace */
      var f = F[m] || {};
      return { label: f.name || m, sub: (m === rec ? 'Best for your TV · ' : '') + (f.sub || ''), art: '<img class="thumb" src="img/thumb_f2_' + m + '.jpg" alt="">', cls: 'style' + (m === rec ? ' rec' : ''), sel: function () { return fireStyle() === m; }, act: function () { set('style', m === rec ? 'auto' : m); } }; })] };
  }
  if (id === 'more') return { title: 'More', rows: [
    [['black', 'Black'], ['grey', 'Dark grey'], ['silver', 'Silver'], ['white', 'White']].map(function (f) { return { label: f[1], sub: 'TV frame colour', cls: 'chip', sel: function () { return (S.frame || 'black') === f[0]; }, act: function () { set('frame', f[0]); } }; }),
    [['auto', 'Auto'], ['close', '1.5 m'], ['sofa', '3 m'], ['far', '4 m']].map(function (f) { return { label: f[1], sub: 'How far do you sit?', cls: 'chip', sel: function () { return (S.dist || 'auto') === f[0]; }, act: function () { set('dist', f[0]); } }; }),
    (window.TH_NOFILMED ? [] : [['gen', 'Generated'], ['film', 'Filmed']]).map(function (f) { return { label: f[1], sub: 'Fire footage (test)', cls: 'chip', sel: function () { return (S.fireSrc || 'gen') === f[0]; }, act: function () { set('fireSrc', f[0]); } }; }),
    [true, false].map(function (v) { return { label: v ? 'On' : 'Off', sub: 'Gentle movement', cls: 'chip', sel: function () { return S.drift !== false === v; }, act: function () { set('drift', v); } }; }),
    [0.7, 1.0, 1.25].map(function (v, i) { return { label: ['Soft', 'Normal', 'Bright'][i], sub: 'Brightness', cls: 'chip', sel: function () { return Math.abs(S.bright - v) < 0.05; }, act: function () { set('bright', v); } }; }),
    [0, 0.35, 0.7, 1].map(function (v, i) { return { label: ['Off', 'Quiet', 'Normal', 'Loud'][i], sub: 'Fire sound', cls: 'chip', sel: function () { return Math.abs(S.crackle - v) < 0.05; }, act: function () { set('crackle', v); } }; }),
    [{ label: 'About & credits', sub: 'Music licences and help', cls: 'chip wide', act: function () { showCredits(); } }]] };
}

var ui = {
  level: 'hidden', tile: 0, r: 0, c: 0, sheet: null, timer: 0,
  show: function () { if (this.level === 'hidden') { this.level = 'dock'; this.render(); $('toast').classList.remove('on'); } this.poke(); },
  hide: function () { this.level = 'hidden'; this.sheet = null; this.render(); },
  poke: function () { var self = this; clearTimeout(this.timer); this.timer = setTimeout(function () { if (!ovKind) self.hide(); }, 9000); },
  open: function () { var t = tiles()[this.tile]; this.sheet = SHEET(t.id); this.sheet.rows = this.sheet.rows.filter(function (r) { return r && r.length; });   /* no empty rows (options a build leaves out) */ this.level = 'sheet'; this.r = this.sheet.rows.length > 1 && t.id === 'size' ? 1 : 0; this.c = 0;
    var row = this.sheet.rows[this.r]; for (var i = 0; i < row.length; i++) if (row[i].sel && row[i].sel()) { this.c = i; break; } this.render(); },
  back: function () { if (this.level === 'sheet') { this.level = 'dock'; this.sheet = null; this.render(); } else this.hide(); },
  render: function () {
    var root = $('ui'); root.className = 'lv-' + this.level; this.tile = Math.min(this.tile, tiles().length - 1);
    var dock = $('dock'), h = '';
    tiles().forEach(function (t, i) {
      h += '<button class="tile' + (i === ui.tile ? ' cur' : '') + (i === ui.tile && ui.level === 'dock' ? ' foc' : '') + '" data-t="' + i + '"><span class="ic">' + ICON[t.id] + '</span><span class="nm">' + t.name + '</span><span class="vl">' + t.value() + '</span></button>';
    });
    dock.innerHTML = h;
    [].forEach.call(dock.querySelectorAll('.tile'), function (b) {
      var i = +b.getAttribute('data-t');
      b.onclick = function (e) { e.stopPropagation(); ui.tile = i; if (ui.level === 'sheet' && ui.sheet && tiles()[i].id === ui.sheetId) ui.back(); else { ui.open(); ui.sheetId = tiles()[i].id; } ui.poke(); };
      b.onmouseenter = function () { if (ui.level !== 'dock') return; ui.tile = i; [].forEach.call(dock.querySelectorAll('.tile'), function (x, j) { x.classList.toggle('foc', j === i); x.classList.toggle('cur', j === i); }); };
    });
    var sh = $('sheet');
    if (this.level !== 'sheet' || !this.sheet) { sh.innerHTML = ''; return; }
    this.sheetId = tiles()[this.tile].id;
    sh.innerHTML = gridHTML(this.sheet, this.r, this.c);
    bindGrid(sh, this.sheet, function (r, c) { ui.r = r; ui.c = c; }, function () { ui.render(); ui.poke(); });
  }
};
function gridHTML(sheet, fr, fc) {
  var h = '<div class="sh-title">' + sheet.title + '</div>' + (sheet.sub ? '<div class="sh-sub">' + sheet.sub + '</div>' : '');
  sheet.rows.forEach(function (row, r) {
    h += '<div class="cards">';
    row.forEach(function (cd, c) {
      var sel = cd.sel && cd.sel();
      h += '<button class="card ' + (cd.cls || '') + (sel ? ' sel' : '') + (r === fr && c === fc ? ' foc' : '') + (cd.toggle ? ' tg' : '') + '" data-r="' + r + '" data-c="' + c + '">' +
        (cd.art ? '<span class="art">' + cd.art + '</span>' : '') + '<span class="lb">' + cd.label + '</span>' + (cd.sub ? '<span class="sb">' + cd.sub + '</span>' : '') +
        (cd.toggle ? '<span class="sw">' + (sel ? 'On' : 'Off') + '</span>' : sel ? '<span class="ck">' + ICON.check + '</span>' : '') + '</button>';
    });
    h += '</div>';
  });
  return h;
}
function bindGrid(root, sheet, setFocus, after) {
  [].forEach.call(root.querySelectorAll('.card'), function (b) {
    var r = +b.getAttribute('data-r'), c = +b.getAttribute('data-c');
    b.onclick = function (e) { e.stopPropagation(); setFocus(r, c); sheet.rows[r][c].act(); after(); };
    b.onmouseenter = function () { if (!document.body.classList.contains('mouse')) return; [].forEach.call(root.querySelectorAll('.card.foc'), function (x) { x.classList.remove('foc'); }); b.classList.add('foc'); setFocus(r, c); };
  });
}
function gridMove(sheet, st, dx, dy) { // st = {r, c}; returns false when moving off the bottom/top
  if (dy) { var nr = st.r + dy; if (nr < 0 || nr >= sheet.rows.length) return false;
    var frac = sheet.rows[st.r].length > 1 ? st.c / (sheet.rows[st.r].length - 1) : 0; st.r = nr; st.c = Math.round(frac * (sheet.rows[nr].length - 1)); return true; }
  st.c = clamp(st.c + dx, 0, sheet.rows[st.r].length - 1); return true;
}
// clock in the top bar
function tick() { var d = new Date(), h = d.getHours(), m = d.getMinutes(); $('clock').textContent = ((h + 11) % 12 + 1) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM'); }
setInterval(tick, 15000); tick();

// ------------------------------------------------------------------ overlays: welcome, exit, credits
var ovKind = null, ov = { r: 0, c: 0, sheet: null };
function overlay(kind, sheet, extra) {
  ovKind = kind; ov.sheet = sheet; ov.r = sheet.focusR || 0; ov.c = sheet.focusC || 0;
  var el = $('overlay'); el.hidden = false; el.className = 'overlay ov-' + kind;
  var draw = function () { el.innerHTML = '<div class="ovp">' + (extra || '') + gridHTML(sheet, ov.r, ov.c) + '</div>'; bindGrid(el, sheet, function (r, c) { ov.r = r; ov.c = c; }, function () { if (ovKind === kind) draw(); }); };
  ov.draw = draw; draw();
}
function closeOverlay() { $('overlay').hidden = true; ovKind = null; try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {} ui.poke(); }
function askExit() {
  overlay('exit', { title: 'Leave True Hearth?', sub: 'Your fire will be waiting next time.', rows: [[
    { label: 'Stay by the fire', cls: 'btn', act: function () { closeOverlay(); } },
    { label: 'Exit', cls: 'btn', act: function () { exitApp(); } }]] });
}
function showWelcome() {
  var sh = { title: 'How big is your TV?', sub: 'True Hearth draws the fireplace at its real size. Pick your screen, measured corner to corner.', focusR: 0, focusC: Math.max(0, SIZES.indexOf(S.diag)), rows: [
    SIZES.map(function (d) { return { label: d + '″', art: tvArt(d), cls: 'tv', sel: function () { return S.diag === d; }, act: function () { S.diag = d; S.diagAuto = false; S.mode = 'life'; finishWelcome(); } }; }),
    [{ label: 'Not sure? Use 55″', cls: 'btn wide', act: function () { S.diag = 55; S.diagAuto = false; S.mode = 'life'; finishWelcome(); } }]] };
  overlay('welcome', sh, '<div class="hello"><span class="mark big"></span><h1>Welcome to True Hearth</h1></div>');
}
var IS_TIZEN = typeof tizen !== 'undefined';
function showWebStart() {
  // browsers need a click/OK before fullscreen and sound: one big Start, with the scene choice
  var pick = function (sc) { return function () { S.scene = sc; S.welcomed = true; save(); try { var d = document.documentElement; (d.requestFullscreen || d.webkitRequestFullscreen || function () {}).call(d); } catch (e) {} audio(); closeOverlay(); swapModel(); applyVolume(); music(); }; };
  var th = window.TH_PAINT || {};
  overlay('webstart', { title: 'Choose a scene', sub: 'Shown at the true size of a ' + diag() + '″ screen. Press OK to start full screen.', focusR: 0, focusC: 0, rows: [[
    { label: 'Christmas shelf', sub: 'Candlelit niche', art: '<img class="thumb" src="' + (th.niche || {}).thumb + '" alt="">', cls: 'style', act: pick('shelf') },
    { label: 'Frosty window', sub: 'Snowfall and village lights', art: '<img class="thumb" src="' + (th.window || {}).thumb + '" alt="">', cls: 'style', act: pick('window') },
    { label: 'Fireplace', sub: 'Crackling fire', art: '<img class="thumb" src="' + 'img/thumb_f2_' + fireStyle() + '.jpg' + '" alt="">', cls: 'style', act: pick('fireplace') }]] }, '<div class="hello"><span class="mark big"></span><h1>True Hearth</h1></div><div class="buildtag">' + buildLabel() + '</div>');
}
function buildLabel() { var b = window.TH_BUILD || ''; return b ? 'Build ' + b + ' · ' + b.slice(0, 4) + '-' + b.slice(4, 6) + '-' + b.slice(6, 8) + ' ' + b.slice(8, 10) + ':' + b.slice(10, 12) : 'Build: local'; }
function finishWelcome() { S.welcomed = true; S.pan = 0; save(); closeOverlay(); rebuild(); setTimeout(function () { toast('Press OK any time for fire, music and decorations', 4500); }, 700); }
function showCredits() {
  var h = '<div class="credits"><h2>True Hearth</h2><p>Christmas scenes drawn at their true size on your TV. The fire is a generated film of a real-size wood fire; the crackle and the candle light are generated live.</p>' +
    '<p class="hint">Remote: OK opens the menu · BACK to leave.</p>';
  if (TRACKS.length) { h += '<h3>Music</h3>'; TRACKS.forEach(function (t) { h += '<div class="trk"><b>“' + t.title + '”</b> — Kevin MacLeod (incompetech.com)<br>Licensed under Creative Commons: By Attribution 4.0</div>'; });
    h += '<p class="hint">creativecommons.org/licenses/by/4.0/ · re-encoded for TV playback</p>'; }
  if (!window.TH_NOFILMED) h += '<h3>Filmed fire (Brick and Victorian fireplaces)</h3><div class="trk"><b>“A fire is burning in a fireplace with a black background”</b> — IslandHopper X, Pexels<br>pexels.com/video/26583810 · Pexels License</div><div class="trk"><b>“A Burning Firewood on Black Background”</b> — Monsieur Sylvain, Pexels<br>pexels.com/video/5659687 · Pexels License</div>';
  h += '<p class="hint build">' + buildLabel() + '</p></div>';
  overlay('credits', { title: '', rows: [[{ label: 'Close', cls: 'btn', act: function () { closeOverlay(); } }]] }, h);
}

// ------------------------------------------------------------------ input
var lastMouse = 0;
document.addEventListener('mousemove', function () { if (!document.body.classList.contains('mouse')) document.body.classList.add('mouse'); if (Date.now() - lastMouse > 400) { lastMouse = Date.now(); if (!ovKind) ui.show(); } });
document.addEventListener('click', function (e) {
  if (e.detail === 0) return; // synthetic click from OK on a focused button
  audio();
  if (wake()) return;
  if (ovKind) return;
  if (ui.level === 'hidden') ui.show(); else if (!$('ui').contains(e.target) || e.target === $('ui') || e.target === $('shade')) ui.hide();
});
document.addEventListener('wheel', function (e) { if (S.mode === 'life' && !ovKind && ui.level !== 'sheet') pan(e.deltaY < 0 ? 1 : -1); });
document.addEventListener('keydown', function (e) {
  var k = e.keyCode;
  audio();
  document.body.classList.remove('mouse');
  if (wake()) { e.preventDefault(); return; }
  // TV remotes: Tizen/webOS codes, Android TV browsers (D-pad 19-22 / 23 / 66, Menu 82, Back 4) and old WebViews that set only keyCode
  var K = e.key || '', AND = !IS_TIZEN;
  var back = k === 10009 || k === 27 || k === 8 || k === 461 || k === 4 || k === 166 || K === 'BrowserBack' || K === 'GoBack' || K === 'Escape' || K === 'Backspace',
    ok = k === 13 || k === 23 || k === 66 || k === 32 || K === 'Enter' || K === 'Select' || K === ' ',
    left = k === 37 || (AND && k === 21) || K === 'ArrowLeft', right = k === 39 || (AND && k === 22) || K === 'ArrowRight',
    up = k === 38 || (AND && k === 19) || K === 'ArrowUp', down = k === 40 || (AND && k === 20) || K === 'ArrowDown', menu = k === 82 || K === 'ContextMenu';
  if (menu) { e.preventDefault(); if (ovKind) return; if (ui.level === 'hidden') ui.show(); else ui.hide(); return; }
  if (k === 415 || (IS_TIZEN && k === 19) || k === 10252) { if (TRACKS.length) { set('music', !S.music); toast(S.music ? 'Christmas music on' : 'Christmas music off'); ui.render(); } return; }
  if (left || right || up || down || ok || back) e.preventDefault();
  if (ovKind) {
    if (back) { if (ovKind === 'welcome') { S.mode = S.mode || 'life'; finishWelcome(); } else closeOverlay(); return; }
    if (left || right || up || down) { gridMove(ov.sheet, ov, left ? -1 : right ? 1 : 0, up ? -1 : down ? 1 : 0); ov.draw(); }
    else if (ok) { var cd = ov.sheet.rows[ov.r][ov.c]; cd.act(); if (ovKind) ov.draw(); }
    return;
  }
  if (ui.level === 'hidden') {
    if (back) askExit();
    else if (left || right) nextScene(right ? 1 : -1);   // shortcut: Left/Right flips through the scenes
    else ui.show();
    return;
  }
  ui.poke();
  if (ui.level === 'dock') {
    if (back || down) ui.hide();
    else if (left || right) { ui.tile = clamp(ui.tile + (right ? 1 : -1), 0, tiles().length - 1); ui.render(); }
    else if (ok || up) ui.open();
    return;
  }
  // sheet
  if (back) { ui.back(); return; }
  if (left || right || up || down) {
    if (!gridMove(ui.sheet, ui, left ? -1 : right ? 1 : 0, up ? -1 : down ? 1 : 0)) { if (down) ui.back(); return; }
    ui.render();
  } else if (ok) { var c2 = ui.sheet.rows[ui.r][ui.c]; c2.act(); if (ui.level === 'sheet') { var keep = { r: ui.r, c: ui.c }; ui.sheet = SHEET(tiles()[ui.tile].id); ui.r = Math.min(keep.r, ui.sheet.rows.length - 1); ui.c = Math.min(keep.c, ui.sheet.rows[ui.r].length - 1); ui.render(); } }
});
var SCENES = [['fireplace', 'Fireplace'], ['window', 'Frosty window'], ['shelf', 'Christmas shelf']];
function nextScene(dir) {
  var i = 0; SCENES.forEach(function (x, j) { if (x[0] === (S.scene || 'fireplace')) i = j; });
  var n = SCENES[(i + dir + SCENES.length) % SCENES.length]; toast(n[1]); set('scene', n[0]);
}
function pan(dir) {
  var step = Math.max(8, (L.Hp / L.k) * 0.3);
  var np = clamp(S.pan + dir * step, L.panLo, L.panHi);
  if (Math.abs(np - S.pan) < 0.5) return;
  S.pan = np; save(); rebuild();
}
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { if (AC) try { AC.suspend(); } catch (e) {} var m = $('music'); if (m) m.pause(); }
  else { screenSaver(false); if (AC && !asleep) try { AC.resume(); } catch (e) {} if (!asleep) music(); last = performance.now(); }
});

// ------------------------------------------------------------------ boot
function rebuild() {
  if (M3) { fxc.width = window.innerWidth; fxc.height = window.innerHeight; layout3d(); if (ui.level !== 'hidden') ui.render(); return; }
  layout();
  fxc.width = L.Wp; fxc.height = L.Hp;
  paintRoom();
  paintPile();
  placeFire();
  if (ui.level !== 'hidden') ui.render();
}
function uiScale() { var z = Math.min(window.innerWidth / 1920, window.innerHeight / 1080); ['ui', 'overlay', 'toast'].forEach(function (id) { $(id).style.zoom = z; }); }
window.addEventListener('resize', function () { uiScale(); rebuild(); });
uiScale();
// fire footage per fireplace: small fire for the small fireplaces
function applyLook() { var T = window.TH3D; if (T && T.setFrame) { T.setFrame(S.frame || 'black'); T.setDrift(S.drift !== false); if (T.setDistance) T.setDistance(S.dist || 'auto'); } }
// store build: the fire clips are HEVC (*.hevc.mp4, half the size); a TV that cannot play HEVC keeps the H.264 name
var HEVC = !!window.TH_HEVC && (function () { try { var v = document.createElement('video'); return !!(v.canPlayType('video/mp4; codecs="hvc1"') || v.canPlayType('video/mp4; codecs="hev1"')); } catch (e) { return false; } })();
function vsrc(u) { return HEVC && /\.mp4$/.test(u) ? u.replace(/\.mp4$/, '.hevc.mp4') : u; }
function vq(u) { u = vsrc(u); return window.TH_BUILD ? u + (u.indexOf('?') < 0 ? '?' : '&') + 'v=' + window.TH_BUILD : u; } // build id on every asset URL: a new build never mixes with cached old files
function setClip(id) {
  id = String(id).replace(/^fire:/, '');
  var FILE = { small: 'video/fire_small.mp4', big: 'video/fire.mp4', wide2: 'video/fire_wide2.mp4', wide3: 'video/fire_wide3.mp4' };
  var small = id === 'victorian' || id === 'small', src = /\.mp4$/.test(id) ? id : FILE[id] || (small ? FILE.small : FILE.big);
  VSRC = (small ? window.TH_FIRE_SMALL : window.TH_FIRE) || null;
  if (CLIP === src) return; CLIP = src; VID.src = vq(src); var pp = VID.play(); if (pp && pp.catch) pp.catch(function () {});
}
function sceneId() { return S.scene === 'shelf' ? 'niche' : S.scene === 'window' ? 'window' : 'fire:' + fireStyle(); }
function fireStyle() { if (window.TH_NOFILMED) return 'stone'; var T = window.TH3D; if (!T || !T.FIRE_STYLES) return 'brick'; return T.FIRE_STYLES.indexOf(S.style) >= 0 ? S.style : T.fireStyleFor(diag()); }
function calmScene() { return S.scene === 'shelf' || S.scene === 'window'; }
function modelId() { return S.style && S.style !== 'auto' ? S.style : (window.TH3D ? window.TH3D.modelFor(diag()) : 'stone'); }
function recommended() { return window.TH3D ? window.TH3D.fireStyleFor(diag()) : 'brick'; }
function swapModel() { // rebuild the 3D room for another fireplace model
  if (!M3 || !window.TH3D || M3.D.id === sceneId()) return rebuild();
  var old = M3, want = sceneId(), tries = swapModel.tries = (swapModel.want === want ? (swapModel.tries || 0) : 0); swapModel.want = want; loadingBar(true);
  window.TH3D.start($('scene'), want).then(function (api) { loadingBar(false); swapModel.tries = 0; if (sceneId() !== want) { api.dispose(); return swapModel(); } old.dispose(); M3 = api; $('scene').insertBefore(api.ren.domElement, fxc); if (!api.D.kind || api.D.kind === 'fire') { VID.style.display = ''; setClip(api.D.id); } else { VID.pause(); VID.style.display = 'none'; fcv.style.display = 'none'; CLIP = ''; } applyVolume(); rebuild(); }).catch(function (e) { console.error(e); loadingBar(false);
    if (tries < 3) { swapModel.tries = tries + 1; toast('Slow connection, trying again…', 2500); setTimeout(swapModel, 2500); } else toast('Could not load this scene. Check the connection and try again.', 5000); });
}
function loadingBar(on) { // thin progress line at the bottom while a scene's pictures arrive
  var el = $('loadbar'), P = window.TH3D && window.TH3D.LOADP; if (!el || !P) return; clearInterval(loadingBar.h);
  if (!on) { el.classList.remove('on'); return; }
  var w0 = P.want, g0 = P.got; el.classList.add('on'); el.firstChild.style.width = '4%';
  loadingBar.h = setInterval(function () { var w = P.want - w0, g = P.got - g0; el.firstChild.style.width = (w ? Math.max(4, 100 * g / w) : 4).toFixed(0) + '%'; }, 200);
}
function start3d(done) {
  if (/no3d/.test(QS) || !window.TH_PAINT) return done();
  var waited = 0, go = function () {
    if (!window.TH3D) { if ((waited += 100) < 3000) return setTimeout(go, 100); return done(); }
    applyLook(); window.TH3D.start($('scene'), sceneId()).then(function (api) {
      M3 = api;
      ['room', 'roomLit', 'logs', 'logsLit'].forEach(function (id) { $(id).style.display = 'none'; });
      $('scene').insertBefore(api.ren.domElement, fxc);
      fcv.style.display = 'none';
      VID.addEventListener('playing', function () { vidOk = true; VID.retries = 0; fcv.style.display = 'none'; VID.style.display = ''; });
      VID.addEventListener('error', function () { vidOk = false; var n = (VID.retries = (VID.retries || 0) + 1); if (n <= 4 && CLIP) { setTimeout(function () { VID.src = vq(CLIP) + '&r=' + n; var pp = VID.play(); if (pp && pp.catch) pp.catch(function () {}); }, 1500 * n); return; } VID.style.display = 'none'; if (fireOk) { fcv.style.display = ''; rebuild(); } });
      if (!api.D.kind || api.D.kind === 'fire') setClip(api.D.id); else VID.style.display = 'none';
      setTimeout(function () { if (!vidOk && fireOk && M3 && (!M3.D.kind || M3.D.kind === 'fire')) { fcv.style.display = ''; rebuild(); } }, 4000);
      done();
    }).catch(function (e) { console.error('3D failed', e); done(); });
  };
  go();
}
detectDiag(function () { loadingBar(true); start3d(function () { loadingBar(false); if (M3) boot(); else startFailed(); }); });
function startFailed() { // never fall back silently to old pictures: say so and offer a retry
  overlay('fail', { title: 'The scene could not start', sub: 'Check the connection, then try again.', rows: [[{ label: 'Try again', cls: 'btn', act: function () { location.reload(); } }]] }); }
function boot() {
  if (RENDER) { ['fire', 'logs', 'logsLit', 'fx', 'ui'].forEach(function (id) { $(id).style.display = 'none'; }); layout(); paintRoom(); return; }
  initGL();
  rebuild();
  setSleep(); applyVolume();
  requestAnimationFrame(frame);
  if (!IS_TIZEN && /web=1|size=/.test(QS) && !/nostart/.test(QS)) showWebStart();
  else if (!S.welcomed && !DET && !/nowelcome/.test(QS)) showWelcome();
  else if (!S.welcomed) { S.welcomed = true; S.mode = 'life'; save(); rebuild(); }
  else setTimeout(function () { toast('Press OK for fire, music and decorations', 3500); }, 1500);
  try { audio(); } catch (e) {}
  music();
  if (/ui=(\w+)/.test(QS)) { var w = RegExp.$1, ti = -1; tiles().forEach(function (t, i) { if (t.id === w) ti = i; }); ui.show(); if (ti >= 0) { ui.tile = ti; ui.open(); } }
  window.__th = { FIREWOOD: FIREWOOD, S: S, L: L, G: G, FR: FR, rebuild: rebuild, ui: ui, M3: function () { return M3; },
    // capture the synthesized fire sound (used to put real audio on the backup videos)
    recordAudio: function (ms) { audio(); return new Promise(function (res) { var dst = AC.createMediaStreamDestination(); master.connect(dst); var rec = new MediaRecorder(dst.stream), chunks = [];
      rec.ondataavailable = function (e) { chunks.push(e.data); }; rec.onstop = function () { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(new Blob(chunks, { type: 'audio/webm' })); };
      rec.start(); setTimeout(function () { rec.stop(); }, ms); }); } };
}
})();
