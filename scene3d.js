// True Hearth 3D: a low-poly blockout of the room in real centimetres, seen by one fixed TV camera.
// The pipeline: the blockout is rendered (layout passes), gpt-image paints the passes, and the paint is projected back
// onto the geometry from the same camera, so real-time lights (fire, candles, window) can light it with real normals and shadows.
// Units: 1 = 1 cm. Wall plane z = 0, room towards +z, x = 0 is the firebox centre, y = 0 the floor.
import * as THREE from './vendor/three.module.min.js';

const QS = location.search;
const RENDER = (QS.match(/render3d=(\w+)/) || [])[1] || null;   // 'bare' | 'dressed' layout passes for the painter
const PAINTS = window.TH_PAINT || null;                           // per model, filled by img/paint.js

// ---------------------------------------------------------------- fireplace models (cm). One is picked per TV so it is shown at true size.
// stone: the original model; its decorations were measured off its painting. The others are generated from their dimensions.
const MODELS = {
  victorian: { name: 'Victorian', W: 35, H: 27, hearthH: 4, hearthD: 14, hearthX: 33, P: 15, HD: 45, sDepth: 12, beamH: 6, beamD: 18, over: 7, lintel: false,
    stock: [2, 27], candle: [14, 9], wreathR: 14, tree: [95, 30], win: false, frameW: 240,
    // measured off the dressed painting
    fit: { socks: [[-18, 23.6, 12.4], [1.1, 23.6, 12.4], [20.5, 23.6, 12.4]], sockTop: 78.8, wreath: { x: 1.7, y: 112.5, R: 13, t: 5.6 }, tree: { x: 79, h: 90, r: 24 } } },
  brick: { name: 'Classic brick', W: 55, H: 42, hearthH: 6, hearthD: 40, hearthX: 54, P: 18, HD: 34, sDepth: 22, beamH: 10, beamD: 24, over: 10, lintel: true,
    stock: [2, 38], candle: [18, 11], wreathR: 20, tree: [120, 38], win: true, frameW: 320,
    fit: { socks: [[-22.9, 40.6, 16.5], [4.1, 40.6, 16.5], [29.6, 40.6, 16.5]], sockTop: 86.7, wreath: { x: -0.3, y: 127.2, R: 19.5, t: 7.5 }, tree: { x: 107, h: 133, r: 33 } } },
  stone: { name: 'Stone cottage', stone: true },
  lodge: { name: 'Grand lodge', W: 100, H: 75, hearthH: 15, hearthD: 70, hearthX: 102, P: 32, HD: 56, sDepth: 40, beamH: 22, beamD: 46, over: 16, lintel: true,
    stock: [4, 52], candle: [24, 15], wreathR: 30, tree: [185, 56], win: true, frameW: 560,
    fit: { socks: [[-61.8, 64.4, 27.9], [-24.1, 64.4, 27.9], [13.3, 64.4, 27.9], [54.2, 64.4, 27.9]], sockTop: 150.8, wreath: { x: 2.4, y: 219.2, R: 34.5, t: 12 }, tree: { x: 166, h: 197, r: 55 } } },
};
let D, CAM;
export function useModel(id) {
  const M = MODELS[id] || MODELS.stone;
  if (M.stone) {
    D = { id: 'stone', name: M.name, W: 81.28, H: 59.3, hearthH: 10, hearthD: 46, hearthX: 78.6, sx: 60.6, sTop: 110, sDepth: 30, beamX: 76.6, beamH: 16, beamD: 36, lintel: true,
      win: { x: -145.6, w: 74, h: 104, y: 92 }, tree: { x: 139, z: 22, h: 147, cones: [[48, 55, 41], [39, 48, 65], [29, 40, 92], [18, 36, 118]], basket: [22, 17, 16] },
      wreath: { x: -5, y: 191.5, R: 23.5, t: 8 },
      socks: [[-47, 47, 21], [-5, 47, 21], [37, 47, 21]],
      garland: { x0: -90, x1: 84, y: 120, sag: 4, r: 7 },
      candles: [[-66, 14, [[-72.9, 18.6, 4.3], [-64.1, 11.4, 4.3]]], [55.5, 12.5, [[51.2, 10.3, 3.8], [59.7, 18.6, 4.4]]]] };
    CAM = { y: 105, z: 380, fov: 37.6, aspect: 16 / 9 };
  } else {
    const W = M.W, sx = W / 2 + M.P, ob = M.hearthH, ot = ob + M.H, sTop = ot + M.HD, beamX = sx + M.over, mTop = sTop + M.beamH;
    const n = M.stock[0], L = M.stock[1], span = (sx - 6) * 2, socks = [];
    for (let i = 0; i < n; i++) socks.push([-span / 2 + span * (n === 1 ? 0.5 : (i + 0.5) / n) - L * 0.12, L, L * 0.45]);
    const ct = M.candle[0], cs = M.candle[1], cr = Math.max(2.6, ct * 0.22), ex = beamX - cr * 3.2;
    D = { id, name: M.name, W, H: M.H, hearthH: M.hearthH, hearthD: M.hearthD, hearthX: M.hearthX, sx, sTop, sDepth: M.sDepth, beamX, beamH: M.beamH, beamD: M.beamD, lintel: M.lintel,
      win: M.win ? (function () { const fh = M.frameW * 9 / 16, top = fh * 0.45 + fh / 2 - 14, w = M.W > 90 ? 100 : 74, h = M.W > 90 ? 150 : 104; return { x: -(sx + 30 + w / 2), w, h, y: Math.min(92, top - h - 7) }; })() : null,
      tree: { x: sx + 22 + M.tree[1], z: 24, h: M.tree[0], cones: [[M.tree[1], M.tree[0] * 0.38, M.tree[0] * 0.27], [M.tree[1] * 0.8, M.tree[0] * 0.33, M.tree[0] * 0.44], [M.tree[1] * 0.6, M.tree[0] * 0.28, M.tree[0] * 0.62], [M.tree[1] * 0.36, M.tree[0] * 0.26, M.tree[0] * 0.8]], basket: [M.tree[1] * 0.42, M.tree[1] * 0.34, M.tree[0] * 0.11] },
      wreath: { x: 0, y: mTop + M.wreathR + 16, R: M.wreathR, t: M.wreathR * 0.32 },
      socks, garland: { x0: -beamX - 4, x1: beamX + 4, y: mTop - M.beamH * 0.3, sag: M.beamH * 0.3, r: Math.max(3.5, M.beamH * 0.45) },
      candles: [[-ex, cr * 3, [[-ex - cr * 1.2, ct, cr], [-ex + cr * 1.2, cs, cr]]], [ex, cr * 3, [[ex - cr * 1.2, cs, cr], [ex + cr * 1.2, ct, cr]]]] };
    const F = M.fit || {};
    if (F.socks) D.socks = F.socks;
    if (F.sockTop) D.sockTop = F.sockTop;
    if (F.wreath) D.wreath = F.wreath;
    if (F.tree) { const h = F.tree.h, r = F.tree.r; D.tree = { x: F.tree.x, z: 24, h, cones: [[r, h * 0.36, h * 0.25], [r * 0.8, h * 0.31, h * 0.42], [r * 0.6, h * 0.27, h * 0.58], [r * 0.36, h * 0.24, h * 0.74]], basket: [r * 0.42, r * 0.34, h * 0.1] }; }
    const d = (M.frameW / 2) / (Math.tan(37.6 / 2 * Math.PI / 180) * 16 / 9), fh = M.frameW * 9 / 16;
    CAM = { y: fh * 0.45, z: 30 + d, fov: 37.6, aspect: 16 / 9 };
  }
  D.ob = D.hearthH; D.ot = D.ob + D.H; D.mTop = D.sTop + D.beamH;
  return D;
}
export const MODEL_IDS = ['victorian', 'brick', 'stone', 'lodge'];
export function modelFor(diag) { return diag < 36 ? 'victorian' : diag < 54 ? 'brick' : diag < 80 ? 'stone' : 'lodge'; }
useModel('stone');

const C = { // layout colours for the painter's reference render
  wall: 0x2f4a38, floor: 0x5a3a24, base: 0x4a3222, stone: 0xb8a68c, lintel: 0x8e8578, hearth: 0x4b4b50, beam: 0x6b4426,
  frame: 0x4a3020, pane: 0x1d3360, stockR: 0xb3202a, stockG: 0x23683c, stockC: 0xe6dccb, cuff: 0xf2eee6, garland: 0x2f5a30,
  wreath: 0x2d5a33, bow: 0x9c1520, candle: 0xf1e7d4, tray: 0xb48a3c, tree: 0x2b5e34, trunk: 0x5a3a20, basket: 0x9a7448, hole: 0x000000,
};

export function build(opts) {
  opts = opts || {};
  const scene = new THREE.Scene();
  const G = { all: [], deco: {}, bulbs: [], flames: [], snow: null, opening: null };
  const mat = (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {}));
  const add = (geo, col, pos, group, name) => {
    const m = new THREE.Mesh(geo, mat(col)); if (pos) m.position.set(pos[0], pos[1], pos[2]);
    m.castShadow = true; m.receiveShadow = true; m.userData.deco = group || null; m.name = name || '';
    (group ? G.deco[group] || (G.deco[group] = new THREE.Group()) : scene).add(m); G.all.push(m); return m;
  };
  const box = (x0, x1, y0, y1, z0, z1, col, group, name) => add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), col, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], group, name);

  // room shell
  const wall = add(new THREE.PlaneGeometry(900, 420, 1, 1), C.wall, [0, 210, 0], null, 'wall');
  const floor = add(new THREE.PlaneGeometry(900, 600, 30, 20), C.floor, [0, 0, 300], null, 'floor'); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = false;
  box(-450, 450, 0, 13, 0, 2, C.base, null, 'baseboard');
  // window: inset pane, frame, mullions, sill
  if (D.win) {
    const Wn = D.win, wx0 = Wn.x - Wn.w / 2, wx1 = Wn.x + Wn.w / 2, wy0 = Wn.y, wy1 = Wn.y + Wn.h, fr = 7;
    const pane = add(new THREE.PlaneGeometry(Wn.w, Wn.h), C.pane, [Wn.x, (wy0 + wy1) / 2, 0.4], null, 'pane'); pane.castShadow = false;
    box(wx0 - fr, wx0, wy0 - 2, wy1 + fr, 0, 5, C.frame); box(wx1, wx1 + fr, wy0 - 2, wy1 + fr, 0, 5, C.frame); box(wx0 - fr, wx1 + fr, wy1, wy1 + fr, 0, 5, C.frame);
    box(Wn.x - 2, Wn.x + 2, wy0, wy1, 0, 3, C.frame); box(wx0, wx1, wy0 + Wn.h * 0.55 - 2, wy0 + Wn.h * 0.55 + 2, 0, 3, C.frame);
    box(wx0 - fr - 4, wx1 + fr + 4, wy0 - 6, wy0, 0, 9, C.frame, null, 'sill');
    G.snow = { x0: wx0, x1: wx1, y0: wy0, y1: wy1, mx: Wn.x, my: wy0 + Wn.h * 0.55, z: 0.5 };
  }
  // hearth, surround (two pilasters + header), lintel, mantel beam
  box(-D.hearthX, D.hearthX, 0, D.hearthH, 0, D.hearthD, C.hearth, null, 'hearth');
  // surround built around the opening as painted (cm), so no side faces of the blockout peek into the opening
  const O = D.open || [-D.W / 2, D.ob, D.W / 2, D.ot];
  box(-D.sx, O[0], D.ob, D.sTop, 0, D.sDepth, C.stone, null, 'pilL');
  box(O[2], D.sx, D.ob, D.sTop, 0, D.sDepth, C.stone, null, 'pilR');
  box(O[0], O[2], O[3], D.sTop, 0, D.sDepth, C.stone, null, 'header');
  if (O[1] > D.ob + 0.5) box(O[0], O[2], D.ob, O[1], 0, D.sDepth, C.stone, null, 'sill');
  if (D.lintel) box(O[0] - 7, O[2] + 7, O[3], O[3] + Math.min(13, (O[3] - O[1]) * 0.22), D.sDepth - 1, D.sDepth + 0.01, C.lintel, null, 'lintel');
  box(-D.beamX, D.beamX, D.sTop, D.mTop, 0, D.beamD, C.beam, null, 'beam');
  // firebox: back and sides only matter for light; the opening itself is a hole that shows the fire video behind the canvas
  box(O[0], O[2], O[1], O[3], D.sDepth - 44, D.sDepth - 42, 0x1a1410, null, 'fbBack');
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(O[2] - O[0], O[3] - O[1]), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, blending: THREE.NoBlending, depthWrite: true }));
  hole.position.set((O[0] + O[2]) / 2, (O[1] + O[3]) / 2, D.sDepth + 0.05); hole.renderOrder = 10; hole.name = 'hole'; scene.add(hole); G.opening = hole;
  if (opts.blackHole) { hole.material = new THREE.MeshBasicMaterial({ color: 0 }); }

  // ---- decorations (each a group that can be switched off)
  // stockings: extruded sock shapes hanging from the beam front
  // (sizes and places below are measured off the dressed painting, so shapes and shadows line up with the paint)
  D.socks.forEach((s, i) => {
    const L = s[1], w = s[2], sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, -L * 0.66); sh.quadraticCurveTo(w / 2 + w * 0.62, -L * 0.72, w / 2 + w * 0.52, -L * 0.92);
    sh.quadraticCurveTo(w / 2 + w * 0.33, -L, w / 2 - w * 0.33, -L); sh.quadraticCurveTo(-w / 2, -L * 0.98, -w / 2, -L * 0.72); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2, curveSegments: 10 });
    const col = [C.stockR, C.stockG, C.stockC][i % 3];
    const st = D.sockTop || D.sTop + 2, m = add(geo, col, [s[0], st, D.beamD - 5], 'dStockings'); m.rotation.z = (i % 2 ? 0.02 : -0.02);
    box(s[0] - w * 0.57, s[0] + w * 0.57, st - L * 0.19, st, D.beamD - 6, D.beamD - 0.5, C.cuff, 'dStockings');
  });
  // garland: a fluffy tube draped along the beam front
  const Gd = D.garland, gp = []; for (let i = 0; i <= 24; i++) { const u = i / 24, x = Gd.x0 + u * (Gd.x1 - Gd.x0), sag = Math.sin((u * 2 % 1) * Math.PI); gp.push(new THREE.Vector3(x, Gd.y - sag * Gd.sag, D.beamD + 2)); }
  const gcurve = new THREE.CatmullRomCurve3(gp);
  add(new THREE.TubeGeometry(gcurve, 80, Gd.r, 8, false), C.garland, null, 'dGarland');
  const nb = Math.round((Gd.x1 - Gd.x0) / 6.5);
  for (let i = 0; i < nb; i++) { const p = gcurve.getPoint((i + 0.5) / nb); G.bulbs.push({ p: new THREE.Vector3(p.x, p.y - Gd.r * 0.3 + (i % 2) * Gd.r * 0.4, p.z + Gd.r * 0.7), c: [0xffd27a, 0xff5a4a, 0xffd27a, 0x5ad06a, 0xffd27a, 0x5ab4ff][i % 6], g: 'dGarland' }); }
  // candles on brass trays at the ends of the mantel top
  D.candles.forEach(gr => {
    add(new THREE.CylinderGeometry(gr[1], gr[1], 1.6, 28), C.tray, [gr[0], D.mTop + 0.8, D.beamD * 0.55], 'dCandles');
    gr[2].forEach(cd => { add(new THREE.CylinderGeometry(cd[2], cd[2], cd[1], 20), C.candle, [cd[0], D.mTop + 1.6 + cd[1] / 2, D.beamD * 0.55], 'dCandles');
      G.flames.push({ p: new THREE.Vector3(cd[0], D.mTop + 1.6 + cd[1] + 1.4, D.beamD * 0.55), g: 'dCandles' }); });
  });
  // wreath on the wall above the mantel
  const Wr = D.wreath;
  add(new THREE.TorusGeometry(Wr.R, Wr.t, 12, 48), C.wreath, [Wr.x, Wr.y, Wr.t], 'dWreath');
  add(new THREE.SphereGeometry(Wr.t * 0.75, 12, 8), C.bow, [Wr.x, Wr.y - Wr.R, Wr.t * 1.9], 'dWreath');
  // tree: stacked cones in a basket
  const T = D.tree;
  add(new THREE.CylinderGeometry(T.basket[0], T.basket[1], T.basket[2], 24), C.basket, [T.x, T.basket[2] / 2, T.z], 'dTree');
  T.cones.forEach(c => add(new THREE.ConeGeometry(c[0], c[1], 22), C.tree, [T.x, c[2], T.z], 'dTree'));
  const r0 = T.cones[0][0];
  for (let i = 0; i < 40; i++) { const v = (i + 0.5) / 40, y = T.basket[2] * 1.9 + v * (T.h * 0.74), r = (1 - v) * r0 * 0.92 + 3, a = i * 2.39996; G.bulbs.push({ p: new THREE.Vector3(T.x + Math.cos(a) * r * 0.85, y, T.z + Math.abs(Math.sin(a)) * r * 0.85 + 2), c: 0xffc878, g: 'dTree' }); }
  Object.keys(G.deco).forEach(k => scene.add(G.deco[k]));
  G.scene = scene; G.wall = wall;
  return G;
}

export function camera(aspect) {
  const cam = new THREE.PerspectiveCamera(CAM.fov, aspect || CAM.aspect, 5, 3000);
  cam.position.set(0, CAM.y, CAM.z); cam.lookAt(0, CAM.y, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return cam;
}

// ---------------------------------------------------------------- layout passes for the painter (?render3d=bare|dressed)
function renderPass(kind) {
  const mid = (QS.match(/[?&]m=(\w+)/) || [])[1] || 'stone';
  if (mid === 'niche') return renderNichePass();
  if (mid === 'window') return renderWindowPass();
  useModel(mid);
  const W = 3840, H = 2160;
  const ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  ren.setSize(W, H, false); ren.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(ren.domElement);
  ren.domElement.style.cssText = 'width:100vw;height:100vh';
  const G = build({ blackHole: true });
  if (kind === 'bare') Object.keys(G.deco).forEach(k => { G.deco[k].visible = false; });
  // even, soft daylight so the painter sees form, not mood
  G.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 2.2));
  const key = new THREE.DirectionalLight(0xffffff, 1.0); key.position.set(-120, 260, 420); G.scene.add(key);
  G.scene.background = new THREE.Color(0x000000);
  const cam = camera(W / H);
  ren.render(G.scene, cam);
  window.PASS = ren.domElement.toDataURL('image/png');
}

// ---------------------------------------------------------------- the live app
export async function start(host, modelId) {
  useModel(modelId);
  const PAINT = PAINTS && PAINTS[D.id];
  if (!PAINT) throw new Error('no paint for ' + D.id);
  D.open = PAINT.open; D.flames = PAINT.flames || [];
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d';
  host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 0);
  ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.25; MAXANI = ren.capabilities.getMaxAnisotropy();
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.shadowMap.autoUpdate = false;
  const G = build();
  const pcam = camera(CAM.aspect);  // paint camera = layout camera, full frame
  const M3proj = (O, z) => { const a = new THREE.Vector3(O[0], O[3], z).project(pcam), b = new THREE.Vector3(O[2], O[1], z).project(pcam); return [(a.x + 1) / 2, (1 - a.y) / 2, (b.x + 1) / 2, (1 - b.y) / 2]; };
  // skin: the dressed painting; where a decoration is switched off, its region comes from the bare painting (soft edges)
  const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const [bare, dressed] = await Promise.all([img(PAINT.bare), img(PAINT.dressed)]);
  const SW = 3840, SH = 2160, skin = document.createElement('canvas'); skin.width = SW; skin.height = SH;
  const sctx = skin.getContext('2d'), tmp = document.createElement('canvas'); tmp.width = SW; tmp.height = SH; const tctx = tmp.getContext('2d');
  const tex = new THREE.CanvasTexture(skin); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = MAXANI;
  const v = new THREE.Vector3();
  G.scene.updateMatrixWorld(true);
  G.all.forEach(m => {
    if (m.userData.deco) { // decorations are painted in the skin; their meshes only cast shadows
      m.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.receiveShadow = false; return;
    }
    const pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(pcam); uv[i * 2] = (v.x + 1) / 2; uv[i * 2 + 1] = (1 - v.y) / 2; }
    m.geometry = m.geometry.clone(); m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    m.material = new THREE.MeshLambertMaterial({ map: tex });
  });
  // regions of the dressed painting per decoration (frame 0..1), from the decoration geometry's projected bounds
  const regionOf = (obj, pad) => { const bb = new THREE.Box3().setFromObject(obj), c = [], r = [1, 1, 0, 0];
    [bb.min.x, bb.max.x].forEach(x => [bb.min.y, bb.max.y].forEach(y => [bb.min.z, bb.max.z].forEach(z => { v.set(x, y, z).project(pcam); const u = (v.x + 1) / 2, w = (1 - v.y) / 2; r[0] = Math.min(r[0], u); r[1] = Math.min(r[1], w); r[2] = Math.max(r[2], u); r[3] = Math.max(r[3], w); })));
    return [r[0] - pad, r[1] - pad * 1.6, r[2] + pad, r[3] + pad * 1.6]; };
  const REG = {}; Object.keys(G.deco).forEach(k => { REG[k] = regionOf(G.deco[k], k === 'dTree' ? 0.02 : 0.012); });
  const paintSkin = (S) => {
    sctx.globalCompositeOperation = 'source-over'; sctx.drawImage(dressed, 0, 0, SW, SH);
    Object.keys(REG).forEach(k => {
      if (S[k]) return; const r = REG[k], x = r[0] * SW, y = r[1] * SH, w = (r[2] - r[0]) * SW, h = (r[3] - r[1]) * SH, f = Math.min(w, h) * 0.12;
      tctx.globalCompositeOperation = 'source-over'; tctx.clearRect(0, 0, SW, SH); tctx.drawImage(bare, 0, 0, SW, SH);
      // feathered rectangle mask
      const mk = document.createElement('canvas'); mk.width = Math.ceil(w); mk.height = Math.ceil(h); const mc = mk.getContext('2d');
      const gx = mc.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(f / w, '#000'); gx.addColorStop(1 - f / w, '#000'); gx.addColorStop(1, 'rgba(0,0,0,0)');
      mc.fillStyle = gx; mc.fillRect(0, 0, w, h); mc.globalCompositeOperation = 'destination-in';
      const gy = mc.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(f / h, '#000'); gy.addColorStop(1 - f / h, '#000'); gy.addColorStop(1, 'rgba(0,0,0,0)');
      mc.fillStyle = gy; mc.fillRect(0, 0, w, h);
      tctx.globalCompositeOperation = 'destination-in'; tctx.drawImage(mk, x, y);
      tctx.globalCompositeOperation = 'source-over'; sctx.drawImage(tmp, 0, 0);
    });
    tex.needsUpdate = true;
  };
  // ---- lights: fire just in front of the opening (one baked soft shadow), fire inside, warm room bounce, candles, tree, cool window fill
  const OW = D.open ? D.open[2] - D.open[0] : D.W, OB = D.open ? D.open[1] : D.ob, KS = OW / 81.28, LS = Math.pow(KS, 1.15);
  const fire = new THREE.PointLight(0xff9548, 1, 0, 1.15); fire.position.set(0, OB + 22 * KS, D.sDepth + 14 * KS);
  fire.castShadow = true; fire.shadow.mapSize.set(1024, 1024); fire.shadow.radius = 8; fire.shadow.bias = -0.004; fire.shadow.normalBias = 0.6; fire.shadow.camera.near = 2; fire.shadow.camera.far = 1200;
  const fire2 = new THREE.PointLight(0xff7a2a, 1, 0, 1.3); fire2.position.set(0, OB + 14 * KS, D.sDepth - 6 * KS);
  const bounce = new THREE.PointLight(0xff9a5a, 1, 0, 0.9); bounce.position.set(0, 70 * KS, 200 * KS);
  const candleL = new THREE.PointLight(0xffb060, 1, 0, 1.5), candleR = new THREE.PointLight(0xffb060, 1, 0, 1.5);
  candleL.position.set(D.candles[0][0], D.mTop + 30, 30); candleR.position.set(D.candles[1][0], D.mTop + 28, 30);
  const treeL = new THREE.PointLight(0xffc070, 1, 0, 1.4); treeL.position.set(D.tree.x, D.tree.h * 0.55, D.tree.z + 50);
  const winL = new THREE.DirectionalLight(0x9ab4ff, 0.3); winL.position.set(-300, 180, 300); // moonlight winL.target.position.set(0, 60, 0);
  const amb = new THREE.HemisphereLight(0x9a9cb8, 0x40281a, 1.8);
  G.scene.add(fire, fire2, bounce, candleL, candleR, treeL, winL, winL.target, amb);
  // ---- firebox interior in 3D: back wall, splayed sides, floor, sloped smoke shelf, skinned with the painted firebox and lit by the fire
  const O = D.open || [-D.W / 2, D.ob, D.W / 2, D.ot], ow = O[2] - O[0], oh = O[3] - O[1], zf = D.sDepth, dep = Math.max(28, oh * 0.62), bw = ow * 0.74, bh = oh * 0.86, zb = zf - dep;
  const interiorTex = await new Promise(res => new THREE.TextureLoader().load('img/interior.webp', t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANI; res(t); }, undefined, () => res(null)));
  const fb = new THREE.Group(), q = (pts) => { const g = new THREE.BufferGeometry(), p = new Float32Array([...pts[0], ...pts[1], ...pts[2], ...pts[0], ...pts[2], ...pts[3]]); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
  const xl = O[0], xr = O[2], yb = Math.max(O[1], D.ob), yt = O[3], bl = -bw / 2, br = bw / 2;
  const faces = [
    [[bl, yb, zb], [br, yb, zb], [br, yb + bh, zb], [bl, yb + bh, zb]],            // back wall
    [[xl, yb, zf], [bl, yb, zb], [bl, yb + bh, zb], [xl, yt, zf]],                 // left side
    [[br, yb, zb], [xr, yb, zf], [xr, yt, zf], [br, yb + bh, zb]],                 // right side
    [[xl, yb, zf], [xr, yb, zf], [br, yb, zb], [bl, yb, zb]],                       // floor
    [[bl, yb + bh, zb], [br, yb + bh, zb], [xr, yt, zf], [xl, yt, zf]],            // smoke shelf
  ];
  const fa = M3proj(O, zf);
  faces.forEach((f, i) => { const g = q(f), pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let k = 0; k < pos.count; k++) { v.fromBufferAttribute(pos, k).project(pcam); const u = (v.x + 1) / 2, w = (1 - v.y) / 2; uv[k * 2] = (u - fa[0]) / (fa[2] - fa[0]); uv[k * 2 + 1] = 1 - (w - fa[1]) / (fa[3] - fa[1]); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // drawn after the room, without depth test: the firebox lies behind the wall plane but is only ever seen through the opening
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: interiorTex, color: i === 4 ? 0x2a2420 : 0xb0a8a0, side: THREE.DoubleSide, depthTest: false, depthWrite: false })); m.renderOrder = 5 + (i === 0 ? 0 : 1); fb.add(m); });
  // ember glow on the firebox floor and the hearth in front (additive), sized to the fire
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,140,40,1)'); gr.addColorStop(0.45, 'rgba(255,90,20,.45)'); gr.addColorStop(1, 'rgba(255,60,10,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const ember = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  ember.rotation.x = -Math.PI / 2; ember.position.set(0, yb + 0.3, zf - dep * 0.45); ember.material.depthTest = false; ember.renderOrder = 8; fb.add(ember);
  const hearthGlow = new THREE.Mesh(new THREE.PlaneGeometry(ow * 1.3, D.hearthD * 1.1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.35 }));
  hearthGlow.rotation.x = -Math.PI / 2; hearthGlow.position.set(0, D.hearthH + 0.2, zf + D.hearthD * 0.45); fb.add(hearthGlow);
  G.scene.add(fb);
  // two low fire lights inside the box, slightly out of phase, so reflections move on the side walls and floor
  const inL = new THREE.PointLight(0xff8a36, 1, 0, 1.7), inR = new THREE.PointLight(0xff7a2a, 1, 0, 1.7);
  inL.position.set(-ow * 0.16, yb + oh * 0.22, zf - dep * 0.35); inR.position.set(ow * 0.16, yb + oh * 0.2, zf - dep * 0.4); G.scene.add(inL, inR);
  // soft hole: the fire video shows through a feathered window, so its rectangle melts into the lit interior
  const maskTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
    const id = x.getImageData(0, 0, 256, 256), d = id.data; for (let yy = 0; yy < 256; yy++) for (let xx = 0; xx < 256; xx++) { const dx = Math.abs(xx - 128) / 128, dy = (yy < 150 ? (150 - yy) / 150 : (yy - 150) / 106), r = Math.max(dx * 1.0, dy * 1.05), a = Math.min(1, Math.max(0, (r - 0.62) / 0.36)); d[(yy * 256 + xx) * 4 + 3] = Math.round(a * 255); }
    x.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; })();
  const hole = G.opening; hole.material = new THREE.MeshBasicMaterial({ map: maskTex, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor });
  hole.renderOrder = 20;
  // twinkling bulbs: one instanced mesh, emissive (unlit)
  const bulbGeo = new THREE.SphereGeometry(1.1, 8, 6), bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, G.bulbs.length); const mtx = new THREE.Matrix4(), col = new THREE.Color();
  G.bulbs.forEach((b, i) => { mtx.makeTranslation(b.p.x, b.p.y, b.p.z); bulbs.setMatrixAt(i, mtx); bulbs.setColorAt(i, col.setHex(b.c)); b.ph = Math.random() * 6.28; b.w = 0.6 + Math.random() * 1.4; });
  G.scene.add(bulbs);
  const cam = camera(CAM.aspect);
  let fullW = 1920, fullH = 1080, deco = {};
  const api = {
    THREE, G, cam, ren, D, dispose() { ren.dispose(); canvas.remove(); },
    setFireRect(x0, y0, x1, y1) { const h = G.opening; h.geometry.dispose(); h.geometry = new THREE.PlaneGeometry(x1 - x0, y1 - y0); h.position.set((x0 + x1) / 2, (y0 + y1) / 2, D.sDepth + 0.05);
      ember.scale.set((x1 - x0) * 1.25, dep * 0.75, 1); ren.shadowMap.needsUpdate = true; },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    // view window: fraction f of the full frame (1 = whole room), centred on (cx, cy) of the frame in 0..1
    view(f, cx, cy) {
      // stay inside the part of the frame the painting really covers
      const V = PAINT.valid || [0, 0, 1, 1], fmax = Math.min(V[2] - V[0], V[3] - V[1]);
      f = Math.min(fmax, f); const w = fullW * f, h = fullH * f;
      const x = Math.max(V[0] * fullW, Math.min(V[2] * fullW - w, cx * fullW - w / 2)), y = Math.max(V[1] * fullH, Math.min(V[3] * fullH - h, cy * fullH - h / 2));
      if (f >= 0.999 && x < 1 && y < 1) cam.clearViewOffset(); else cam.setViewOffset(fullW, fullH, x, y, w, h);
      cam.updateProjectionMatrix(); ren.shadowMap.needsUpdate = true;
    },
    // frame position (0..1) of a world point in the full paint frame
    frameXY(x, y, z) { v.set(x, y, z).project(pcam); return [(v.x + 1) / 2, (1 - v.y) / 2]; },
    // screen px of a world point through the current view
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    // screen px of a point given in full-frame coordinates (0..1), e.g. painted candle wicks
    frameToScreen(u, w) { const vo = cam.view; if (!vo || !vo.enabled) return [u * fullW, w * fullH]; return [(u * fullW - vo.offsetX) / vo.width * fullW, (w * fullH - vo.offsetY) / vo.height * fullH]; },
    // cm per screen px at a depth plane (for sizing sprites)
    pxPerCm(z) { const a = api.screen(0, 100, z), b = api.screen(10, 100, z); return (b[0] - a[0]) / 10; },
    setDeco(S) { deco = S; paintSkin(S); Object.keys(G.deco).forEach(k => { G.deco[k].visible = !!S[k]; }); candleL.visible = candleR.visible = !!S.dCandles; treeL.visible = !!S.dTree; ren.shadowMap.needsUpdate = true; },
    frame(t, fl, fade, inten) {
      const f = fl * inten * fade;
      inL.intensity = 300 * LS * f * (1 + 0.18 * Math.sin(t * 6.3)); inR.intensity = 300 * LS * f * (1 + 0.18 * Math.sin(t * 6.3 + 2.1));
      ember.material.opacity = Math.min(1, 0.55 * f + 0.1); hearthGlow.material.opacity = 0.28 * f;
      fire.intensity = 520 * LS * f; fire2.intensity = 260 * LS * (0.7 + 0.3 * Math.sin(t * 3.1)) * f; bounce.intensity = 230 * LS * (0.6 + 0.4 * f) * fade;
      const cf = (0.9 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23)) * fade;
      candleL.intensity = 70 * cf; candleR.intensity = 70 * (0.9 + 0.06 * Math.sin(t * 8.3 + 1) + 0.04 * Math.sin(t * 19)) * fade;
      treeL.intensity = 90 * (0.92 + 0.08 * Math.sin(t * 1.3)) * fade;
      winL.intensity = 0.3 * fade; amb.intensity = 1.8 * fade + 0.05;
      G.bulbs.forEach((b, i) => { if (!deco[b.g]) { bulbs.setColorAt(i, col.setRGB(0, 0, 0)); return; } let a = 0.55 + 0.45 * Math.sin(t * b.w + b.ph); a = a * a; col.setHex(b.c).multiplyScalar((0.4 + 1.6 * a) * fade); bulbs.setColorAt(i, col); });
      bulbs.instanceColor.needsUpdate = true;
      ren.render(G.scene, cam);
    }
  };
  return api;
}

let MAXANI = 8; // raised to the GPU's maximum once a renderer exists
// textures for the true-size scenes: retried on a flaky connection; a texture that never arrives becomes a neutral 1x1 stand-in,
// so a slow host can never leave the scene half-built. Progress is shared with the app (loading bar).
export const LOADP = { want: 0, got: 0, failed: 0 };
const TL = new THREE.TextureLoader();
function loadTex(src, flip) {
  LOADP.want++;
  return new Promise(res => { let tries = 0;
    const url = window.TH_BUILD ? src + (src.indexOf('?') < 0 ? '?' : '&') + 'v=' + window.TH_BUILD : src;
    const go = () => TL.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAXANI; if (flip === false) t.flipY = false; LOADP.got++; res(t); }, undefined,
      () => { if (++tries < 4) return setTimeout(go, 800 * tries * tries); LOADP.got++; LOADP.failed++;
        const d = new THREE.DataTexture(new Uint8Array(/\.jpg$/.test(src) ? [90, 80, 72, 255] : [0, 0, 0, 0]), 1, 1); d.needsUpdate = true; d.userData.missing = true; res(d); });
    go(); });
}
// ---------------------------------------------------------------- the scale table: every object's real size in cm (see previews/scale_audit.md)
// h = height, len = length for low, long things. Cut-outs are trimmed to their alpha, so the drawn card is exactly this size.
export const FLAME_CLEAR = 16; // cm of free air required above any open flame (shelf, ceiling, swag)
export const SCALE = {
  nutcracker: { h: 26, ref: 'classic wooden nutcracker 25-30 cm' }, gingerbread: { h: 15, ref: 'gingerbread house kit 15-20 cm' }, snowglobe: { h: 13, ref: 'snow globe on base 10-15 cm' },
  candles: { h: 15, ref: 'pillar candles 7.5 cm wide, 7.5-15 cm tall' }, reindeer: { h: 12, ref: 'carved wooden reindeer 10-15 cm' }, sprigs: { len: 22, ref: 'pine swag 20-30 cm' },
  baubles: { h: 6, ref: 'glass bauble 6 cm' }, minitree: { h: 18, ref: 'bottle-brush tree 15-30 cm' }, whitetree: { h: 18, ref: 'bottle-brush tree 15-30 cm' },
  tapers: { h: 33, ref: '25 cm taper in a 10 cm candlestick' }, lantern: { h: 22, ref: 'small candle lantern 20-25 cm' }, rosemary: { h: 24, ref: 'potted rosemary tree 20-30 cm' },
  cookies: { h: 10, ref: 'gingerbread man 10-12 cm on a plate' }, pyramid: { h: 28, ref: 'small Christmas pyramid 25-30 cm' }, silverbaubles: { h: 6, ref: 'glass bauble 6 cm' },
  icicles: { h: 5, ref: 'icicle ornaments lying down' }, cedar: { len: 24, ref: 'cedar swag 20-30 cm' }, eucalyptus: { len: 26, ref: 'eucalyptus swag 20-30 cm' },
  candle: { h: 16, ref: 'hurricane glass 15-18 cm with a 7.5 cm pillar' }, mug: { h: 10, ref: 'mug 9 cm + cream' }, sprig: { len: 13, ref: 'pine sprig 10-15 cm' },
  sashRail: { w: 5, ref: 'sash stile/rail 5-6 cm (windows 70 cm+)' }, muntin: { w: 2.4, ref: 'muntin 2-3 cm (windows 70 cm+)' },
  garland: { len: 80, ref: 'pine swag 70-90 cm, ~20 cm thick' }, stocking: { h: 45, ref: 'Christmas stocking 40-50 cm' }, cones: { len: 20, ref: 'four pine cones 6-11 cm + fir sprig' },
  angel: { h: 15, ref: 'carved angel figurine 12-18 cm' }, church: { h: 18, ref: 'ceramic village church 15-20 cm' }, gifts: { h: 14, ref: 'stack of three small gift boxes' },
  sled: { len: 22, ref: 'decorative mini sled 20-25 cm' }, startlight: { h: 26, ref: 'paper star lamp on a stand 25-30 cm' },
  bird: { h: 9, ref: 'European robin 12-14 cm long, ~9 cm tall perched' }, steelMuntin: { w: 1.6, ref: 'steel window glazing bar 1.5-2 cm' }, steelMuntinL: { w: 2.0, ref: 'steel glazing bar on big windows' },
  trim: { w: 3, ref: 'steel/cast-iron fireplace trim face 2.5-4 cm' }, trimSmall: { w: 2.2, ref: 'trim face under 40" screens' },
  sashRailSmall: { w: 3, ref: 'slim cottage casement rail ~3 cm (under 70 cm)' }, muntinSmall: { w: 1.5, ref: 'slim muntin ~1.5 cm (under 70 cm)' }, casing: { w: 2.5, ref: 'black casing lip' },
};
const sz = (name, asp) => { const e = SCALE[name] || { h: 10 }; return e.len ? { w: e.len, h: e.len / asp } : { w: e.h * asp, h: e.h }; };
// cut-out textures: soft anti-aliased alpha, premultiplied, mipmapped (no hard alpha threshold, so edges stay clean)
function soft(t) { t.anisotropy = MAXANI; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
// ---------------------------------------------------------------- the TV's bezel is part of every scene
// The first thing inside the screen is a matte lip of the same colour as the bezel (1.5-2.5 cm, by screen size) with a real profile:
// a 45° chamfer on the inner edge that catches the scene's light, and a return into depth. Bezel + lip read as one thicker frame,
// and nothing light ever touches the screen edge. Inner black parts (muntins, brackets, trim) use the same finish.
export const FRAME = { black: 0x0b0b0b, grey: 0x3a3b3d, silver: 0x9ea1a5, white: 0xe4e4e1 };
let FRAMEC = FRAME.black;
// room simulator: an outside viewer position (cm, relative to the screen's bottom centre) turns the scene into a true portal
let VIEWOV = null; export function setViewer(v) { VIEWOV = v || null; }
let DRIFT = 1; // the viewpoint drifts by under 1 cm; can be switched off
export function setDrift(on) { DRIFT = on ? 1 : 0; }
export function setFrame(name) { FRAMEC = FRAME[name] || FRAME.black; }
export function lipWidth(W) { return W < 80 ? 1.5 : W < 140 ? 2 : 2.5; }
function frameMat(rough) { return new THREE.MeshStandardMaterial({ color: FRAMEC, roughness: rough || 0.55, metalness: 0.15 }); }
function addLip(g, W, H, w, mat, opt) {
  opt = opt || {}; const ret = opt.ret || 3, ch = Math.min(0.6, w * 0.3), sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(w - ch, 0); sh.lineTo(w, ch); sh.lineTo(w, ret); sh.lineTo(0, ret); sh.lineTo(0, 0);
  const M = (a, t) => new THREE.Matrix4().set(a[0], a[1], a[2], t[0], a[3], a[4], a[5], t[1], a[6], a[7], a[8], t[2], 0, 0, 0, 1);
  // (u = inwards from the screen edge, v = depth, e = along the edge) -> world; all with a positive determinant
  const sides = [['left', M([1, 0, 0, 0, 0, 1, 0, -1, 0], [-W / 2, 0, 0]), H], ['right', M([-1, 0, 0, 0, 0, -1, 0, -1, 0], [W / 2, H, 0]), H],
    ['top', M([0, 0, 1, -1, 0, 0, 0, -1, 0], [-W / 2, H, 0]), W], ['bottom', M([0, 0, -1, 1, 0, 0, 0, -1, 0], [W / 2, 0, 0]), W]];
  const out = [];
  sides.forEach(sd => { if (opt.skip && opt.skip.indexOf(sd[0]) >= 0) return;
    const geo = new THREE.ExtrudeGeometry(sh, { depth: sd[2], bevelEnabled: false }); geo.applyMatrix4(sd[1]);
    const m = new THREE.Mesh(geo, mat); m.renderOrder = opt.order || 0; m.receiveShadow = true; m.userData.lip = sd[0]; g.add(m); out.push(m); });
  return out;
}
// ---------------------------------------------------------------- scene 2: a Christmas shelf niche in a dark wall
// Real centimetres: niche 56 x 31.5 cm, 30 cm deep, with a 4 cm oak lip. Objects are painted cut-outs on cards at their real depth,
// so the candle light throws real shadows onto the back wall and a very slow camera drift gives true parallax between rows.
export const NICHE = { W: 56, H: 31.5, D: 30, lip: 4 };
const NCAM = { y: NICHE.H / 2, z: 250, fov: 14, aspect: 16 / 9 };
// [image, centre x, depth z (negative = into the niche), height cm]
const NOBJ = [
  ['minitree', -19.5, -24, 17], ['nutcracker', 9, -22, 24],
  ['gingerbread', -5, -15, 12], ['snowglobe', 19.5, -14, 12],
  ['candles', -15, -6, 13], ['reindeer', 9, -6, 9],
  ['sprigs', -2, -1.2, 4, 21], ['baubles', 21.5, -2.5, 5],
];
function nicheCam(aspect) { const c = new THREE.PerspectiveCamera(NCAM.fov, aspect || 16 / 9, 5, 3000); c.position.set(0, NCAM.y, NCAM.z); c.lookAt(0, NCAM.y, 0); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; }
function buildNiche() {
  const scene = new THREE.Scene(), all = [], N = NICHE;
  const add = (geo, col, pos, name) => { const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: col })); m.position.set(pos[0], pos[1], pos[2]); m.castShadow = m.receiveShadow = true; m.name = name; scene.add(m); all.push(m); return m; };
  const box = (x0, x1, y0, y1, z0, z1, col, name) => add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), col, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], name);
  box(-N.W / 2, N.W / 2, -0.5, 0, -N.D, 0, 0x8a6a48, 'floor');                 // shelf floor (oak)
  box(-N.W / 2 - 1, N.W / 2 + 1, -3, 0, 0, N.lip, 0x7a5a3a, 'lip');            // front lip
  box(-N.W / 2, N.W / 2, 0, N.H, -N.D - 1, -N.D, 0xd8cfc0, 'back');          // back wall (plaster)
  box(-N.W / 2 - 1, -N.W / 2, 0, N.H, -N.D, 0, 0xcfc5b5, 'sideL'); box(N.W / 2, N.W / 2 + 1, 0, N.H, -N.D, 0, 0xcfc5b5, 'sideR');
  box(-N.W / 2, N.W / 2, N.H, N.H + 1, -N.D, 0, 0xc9bfae, 'top');
  // the dark wall around it (stays pure black: an OLED panel's edge disappears)
  const blk = new THREE.MeshBasicMaterial({ color: 0x000000 });
  [[-400, -N.W / 2 - 1, -200, 300], [N.W / 2 + 1, 400, -200, 300], [-N.W / 2 - 1, N.W / 2 + 1, N.H + 1, 300], [-N.W / 2 - 1, N.W / 2 + 1, -200, -3]].forEach(r => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r[1] - r[0], r[3] - r[2]), blk); m.position.set((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, 0.2); m.name = 'black'; scene.add(m); });
  return { scene, all };
}
function renderNichePass() {
  const W = 3840, H = 2160, ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  ren.setSize(W, H, false); ren.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(ren.domElement);
  const B = buildNiche(); B.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 2.2)); const k = new THREE.DirectionalLight(0xffffff, 0.8); k.position.set(-40, 80, 200); B.scene.add(k);
  ren.render(B.scene, nicheCam(W / H)); window.PASS = ren.domElement.toDataURL('image/png');
}
async function startNiche(host) {
  const PAINT = PAINTS && PAINTS.niche; if (!PAINT) throw new Error('no niche paint');
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d'; host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 1); ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.1; MAXANI = ren.capabilities.getMaxAnisotropy();
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
  const B = buildNiche(), pcam = nicheCam(16 / 9), cam = nicheCam(16 / 9), v = new THREE.Vector3();
  const tl = new THREE.TextureLoader(), load = (src, flip) => new Promise((res, rej) => tl.load(src, t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = flip !== false; t.anisotropy = MAXANI; res(t); }, undefined, rej));
  const skin = await load(PAINT.skin, false);
  B.scene.updateMatrixWorld(true);
  B.all.forEach(m => { const pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(pcam); uv[i * 2] = (v.x + 1) / 2; uv[i * 2 + 1] = (1 - v.y) / 2; }
    m.geometry = m.geometry.clone(); m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.material = new THREE.MeshLambertMaterial({ map: skin }); });
  // object cards
  const cards = [], wicks = []; let globeInfo = null; const O = PAINT.objects || {};
  await Promise.all(NOBJ.map(async o => {
    const meta = O[o[0]]; if (!meta) return;
    const tex = await load('img/niche_' + o[0] + '.webp'), h = o[3], w = o[4] || h * meta.asp, hh = o[4] ? o[4] / meta.asp : h;
    const mat = new THREE.MeshLambertMaterial({ map: soft(tex), transparent: true, premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), mat); m.position.set(o[1], hh / 2, o[2]); m.castShadow = true; m.receiveShadow = true;
    m.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: tex, alphaTest: 0.5 }); m.customDepthMaterial = new THREE.MeshDepthMaterial({ map: tex, alphaTest: 0.5 });
    B.scene.add(m); cards.push(m);
    if (o[0] === 'candles' && meta.wicks) meta.wicks.forEach(p => wicks.push(new THREE.Vector3(o[1] - w / 2 + p[0] * w, hh * (1 - p[1]) + 0.3, o[2] + 0.3)));
    if (o[0] === 'snowglobe' && meta.globe) globeInfo = { x: o[1] - w / 2 + meta.globe[0] * w, y: hh * (1 - meta.globe[1]), r: meta.globe[2] * w, z: o[2] + 0.5 };
  }));
  // lights: three candle flames (the middle one casts soft shadows by depth), a faint warm room fill
  const lights = wicks.map((p, i) => { const l = new THREE.PointLight(0xffa24a, 1, 0, 1.6); l.position.copy(p).add(new THREE.Vector3(0, 1.2, 1.5)); if (i === 1) { l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.radius = 5; l.shadow.bias = -0.003; l.shadow.camera.near = 0.5; l.shadow.camera.far = 200; } B.scene.add(l); return l; });
  if (!lights.length) { const l = new THREE.PointLight(0xffa24a, 1, 0, 1.6); l.position.set(-15, 14, -3); l.castShadow = true; B.scene.add(l); lights.push(l); }
  const fill = new THREE.HemisphereLight(0x7e7a90, 0x2a1a10, 0.55); B.scene.add(fill);
  const key = new THREE.PointLight(0xffd2a0, 1, 0, 1.2); key.position.set(10, 60, 120); B.scene.add(key);
  let fullW = 1920, fullH = 1080, base = { x: 0, y: 0, w: 1, h: 1, on: false };
  const api = {
    THREE, ren, cam, globe: globeInfo, D: { id: 'niche', kind: 'niche', name: 'Christmas shelf', open: null, sDepth: 0, flames: [] }, G: { flames: [], snow: null }, wicks,
    dispose() { ren.dispose(); canvas.remove(); },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    view(f, cx, cy) { f = Math.min(1, f); const w = fullW * f, h = fullH * f, x = Math.max(0, Math.min(fullW - w, cx * fullW - w / 2)), y = Math.max(0, Math.min(fullH - h, cy * fullH - h / 2));
      base = { x, y, w, h, on: f < 0.999 }; if (base.on) cam.setViewOffset(fullW, fullH, x, y, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); },
    frameXY(x, y, z) { v.set(x, y, z).project(pcam); return [(v.x + 1) / 2, (1 - v.y) / 2]; },
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    pxPerCm(z) { const a = api.screen(0, 10, z), b = api.screen(10, 10, z); return (b[0] - a[0]) / 10; },
    frameToScreen(u, w) { return [u * fullW, w * fullH]; },
    setDeco() {},
    frame(t, fl, fade) {
      // very slow drift of the viewpoint: about a centimetre over a minute, so the rows slide past each other like real depth
      cam.position.set(Math.sin(t * 0.021) * 1.1 + Math.sin(t * 0.0071) * 0.6, NCAM.y + Math.sin(t * 0.016 + 1) * 0.5, NCAM.z); cam.lookAt(cam.position.x * 0.2, NCAM.y, 0);
      if (base.on) cam.setViewOffset(fullW, fullH, base.x, base.y, base.w, base.h); cam.updateProjectionMatrix();
      lights.forEach((l, i) => { const f = 0.86 + 0.08 * Math.sin(t * 8.3 + i * 2.1) + 0.05 * Math.sin(t * 19.7 + i) + (Math.random() - 0.5) * 0.04; l.intensity = 95 * f * fade;
        const p = wicks[i]; if (p) l.position.set(p.x + Math.sin(t * 2.3 + i) * 0.25, p.y + 1.2, p.z + 1.5); });
      key.intensity = 120 * fade; fill.intensity = 0.55 * fade + 0.02;
      ren.render(B.scene, cam);
    }
  };
  return api;
}

// ---------------------------------------------------------------- scene 3: a frosty window at night
// Real centimetres: glass 64 x 96 cm in a 25 cm deep reveal, an 18 cm deep oak sill (y = 0 is the sill top, z = 0 the room-side wall face).
// Outside is built at real distances: spruces 12-20 m away, houses 40-80 m, hills and sky 300 m; snow falls in three depth layers.
export const WIN = { W: 64, H: 96, R: 25, sill: 18, frame: 6 };
const WCAM = { y: 50, z: 380, fov: 20 };
// outside cards: [image, x, z, height (cm), ground y]
const WOUT = [
  ['house2', 330, -6200, 800, -150], ['church', -60, -8000, 1500, -150], ['house1', -290, -4700, 650, -150],
  ['pine2', -240, -2600, 420, -150], ['pine1', 330, -3600, 750, -150],
];
function winCam(aspect) { const c = new THREE.PerspectiveCamera(WCAM.fov, aspect || 16 / 9, 5, 60000); c.position.set(0, WCAM.y, WCAM.z); c.lookAt(0, WCAM.y, 0); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c; }
function buildWindow() {
  const scene = new THREE.Scene(), all = [], N = WIN, F = N.frame, x0 = -N.W / 2 - F, x1 = N.W / 2 + F, y1 = N.H + F;
  const add = (geo, col, pos, name) => { const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: col })); m.position.set(pos[0], pos[1], pos[2]); m.castShadow = m.receiveShadow = true; m.name = name; scene.add(m); all.push(m); return m; };
  const box = (a, b, c, d, e, f, col, name) => add(new THREE.BoxGeometry(b - a, d - c, f - e), col, [(a + b) / 2, (c + d) / 2, (e + f) / 2], name);
  // wall around the reveal
  box(-400, x0, -160, 300, -2, 0, 0x2b3b30, 'wallL'); box(x1, 400, -160, 300, -2, 0, 0x2b3b30, 'wallR');
  box(x0, x1, y1, 300, -2, 0, 0x2b3b30, 'wallT'); box(x0, x1, -160, -6, -2, 0, 0x2b3b30, 'wallB');
  // reveal (inner sides of the opening), deep sill with a front nosing
  box(x0 - 1, x0, -6, y1, -N.R, 0, 0xe6e0d4, 'revL'); box(x1, x1 + 1, -6, y1, -N.R, 0, 0xe6e0d4, 'revR'); box(x0, x1, y1, y1 + 1, -N.R, 0, 0xe6e0d4, 'revT');
  box(x0 - 6, x1 + 6, -4, 0, -N.R, N.sill, 0x8a6440, 'sill'); box(x0 - 6, x1 + 6, -7, -4, N.sill - 3, N.sill, 0x7a5636, 'nosing');
  box(x0 - 6, x1 + 6, -16, -7, -1, 1, 0xe6e0d4, 'apron');
  // sash: outer frame, meeting rail, mullions (glass sits at z = -21)
  const zf0 = -23, zf1 = -18, c = 0xf2eee6;
  box(x0, -N.W / 2, 0, y1, zf0, zf1, c, 'fL'); box(N.W / 2, x1, 0, y1, zf0, zf1, c, 'fR'); box(-N.W / 2, N.W / 2, N.H, y1, zf0, zf1, c, 'fT'); box(-N.W / 2, N.W / 2, 0, 4, zf0, zf1 + 1, c, 'fB');
  box(-N.W / 2, N.W / 2, N.H / 2 - 2.5, N.H / 2 + 2.5, zf0 - 1, zf1 + 1.5, c, 'rail');
  box(-1.2, 1.2, 4, N.H, zf0, zf1 - 1, c, 'mullV');
  [N.H * 0.25, N.H * 0.75].forEach((y, i) => box(-N.W / 2, N.W / 2, y - 1.2, y + 1.2, zf0, zf1 - 1, c, 'mullH' + i));
  return { scene, all, panes: { x0: -N.W / 2, x1: N.W / 2, y0: 4, y1: N.H, z: -21 } };
}
function renderWindowPass() {
  const W = 3840, H = 2160, ren = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  ren.setSize(W, H, false); ren.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(ren.domElement);
  const B = buildWindow(); B.scene.background = new THREE.Color(0x000000);
  B.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 2.2)); const k = new THREE.DirectionalLight(0xffffff, 0.8); k.position.set(-60, 120, 260); B.scene.add(k);
  ren.render(B.scene, winCam(W / H)); window.PASS = ren.domElement.toDataURL('image/png');
}
async function startWindow(host) {
  const PAINT = PAINTS && PAINTS.window; if (!PAINT) throw new Error('no window paint');
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d'; host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 1); ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.1; MAXANI = ren.capabilities.getMaxAnisotropy();
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
  const B = buildWindow(), pcam = winCam(16 / 9), cam = winCam(16 / 9), v = new THREE.Vector3();
  const tl = new THREE.TextureLoader(), load = (src, flip) => new Promise((res, rej) => tl.load(src, t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = flip !== false; t.anisotropy = MAXANI; res(t); }, undefined, rej));
  const skin = await load(PAINT.skin, false);
  B.scene.updateMatrixWorld(true);
  B.all.forEach(m => { const pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(pcam); uv[i * 2] = (v.x + 1) / 2; uv[i * 2 + 1] = (1 - v.y) / 2; }
    m.geometry = m.geometry.clone(); m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.material = new THREE.MeshLambertMaterial({ map: skin }); });
  const O = PAINT.objects || {};
  // outside: sky and hills far away, houses and spruces at real distances (unlit: they carry their own moonlight)
  const back = await load('img/win_backdrop.webp');
  { const d = 30000 + WCAM.z, hh = d * Math.tan(WCAM.fov / 2 * Math.PI / 180) * 1.5, ww = hh * 16 / 9; const m = new THREE.Mesh(new THREE.PlaneGeometry(ww * 2, hh * 2), new THREE.MeshBasicMaterial({ map: back, toneMapped: false, depthWrite: false })); m.position.set(0, WCAM.y + hh * 0.42, -30000); m.renderOrder = -2; B.scene.add(m); }
  const lit = [];
  await Promise.all(WOUT.map(async o => {
    const meta = O[o[0]]; if (!meta) return;
    const tex = await load('img/win_' + o[0] + '.webp'), h = o[3], w = h * meta.asp;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: soft(tex), transparent: true, premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, toneMapped: false, color: 0xb8c4dc })); m.position.set(o[1], o[4] + h / 2, o[2]); B.scene.add(m);
    if (meta.dark) { const t2 = await load('img/win_' + o[0] + '_dark.webp'); const d = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: soft(t2), premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, toneMapped: false, color: 0xb8c4dc, transparent: true, opacity: 1 })); d.position.set(o[1], o[4] + h / 2, o[2] + 1); B.scene.add(d); lit.push({ mesh: d, on: 6 + Math.random() * 70 }); }
  }));
  // falling snow outside, in three depth layers
  const snowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const layers = [[-40, -400, 1.6, 260], [-400, -2500, 7, 600], [-2500, -9000, 22, 900]].map(L => {
    const n = L[3], pos = new Float32Array(n * 3), sp = new Float32Array(n);
    for (let i = 0; i < n; i++) { const z = L[0] + Math.random() * (L[1] - L[0]), d = WCAM.z - z, hw = d * 0.1763 * 1.8, hh = d * 0.1763; pos[i * 3] = (Math.random() - 0.5) * 2 * hw; pos[i * 3 + 1] = WCAM.y + (Math.random() - 0.5) * 2 * hh; pos[i * 3 + 2] = z; sp[i] = 0.6 + Math.random() * 0.8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size: L[2], map: snowTex, transparent: true, depthWrite: false, color: 0xdfe8ff, opacity: 0.85, toneMapped: false })); B.scene.add(p); return { p, sp, L };
  });
  // frost on the inner glass
  const frost = await load('img/win_frost.webp');
  const fz = new THREE.Mesh(new THREE.PlaneGeometry(WIN.W, WIN.H), new THREE.MeshBasicMaterial({ map: frost, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55, toneMapped: false })); fz.position.set(0, WIN.H / 2, -20.6); fz.renderOrder = -1; B.scene.add(fz);
  // on the sill: candle, cocoa, a pine sprig
  const wicks = []; let mugTop = null;
  const SILL = [['candle', -17, 7, 17], ['mug', 12, 8, 10], ['sprig', -1, 13, 4.5]];
  await Promise.all(SILL.map(async o => {
    const meta = O[o[0]]; if (!meta) return; const tex = await load('img/win_' + o[0] + '.webp'), h = o[3], w = h * meta.asp;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: soft(tex), transparent: true, premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, side: THREE.DoubleSide })); m.position.set(o[1], h / 2, o[2]); m.castShadow = true; m.receiveShadow = true; m.renderOrder = 10;
    m.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: tex, alphaTest: 0.5 }); m.customDepthMaterial = new THREE.MeshDepthMaterial({ map: tex, alphaTest: 0.5 }); B.scene.add(m);
    if (o[0] === 'candle' && meta.wick) wicks.push(new THREE.Vector3(o[1] - w / 2 + meta.wick[0] * w, h * (1 - meta.wick[1]) + 0.3, o[2] + 0.3));
    if (o[0] === 'mug') mugTop = new THREE.Vector3(o[1], h * 0.95, o[2]);
  }));
  // lights: the candle (soft shadows), cool moonlight through the panes (mullion shadows on the sill), a dim room fill
  const cl = new THREE.PointLight(0xffa24a, 1, 0, 1.6); cl.castShadow = true; cl.shadow.mapSize.set(512, 512); cl.shadow.radius = 5; cl.shadow.bias = -0.003; cl.shadow.camera.near = 0.5; cl.shadow.camera.far = 400;
  if (wicks[0]) cl.position.copy(wicks[0]).add(new THREE.Vector3(0, 1.5, 2)); else cl.position.set(-17, 20, 9); B.scene.add(cl);
  const moon = new THREE.DirectionalLight(0x9db6ff, 1.1); moon.position.set(-160, 260, -420); moon.target.position.set(0, 0, 10); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -120, right: 120, top: 160, bottom: -60, near: 10, far: 1200 }); moon.shadow.radius = 3; moon.shadow.bias = -0.0015; B.scene.add(moon, moon.target);
  const fill = new THREE.HemisphereLight(0x8a90b0, 0x3a2a1c, 1.1); B.scene.add(fill);
  const room = new THREE.DirectionalLight(0x9aa4c0, 0.35); room.position.set(80, 120, 400); room.target.position.set(0, 40, 0); B.scene.add(room, room.target);
  let fullW = 1920, fullH = 1080, base = { on: false };
  const api = {
    THREE, ren, cam, D: { id: 'window', kind: 'window', name: 'Frosty window', open: null, sDepth: 0, flames: [] }, G: { flames: [], snow: null }, wicks, mugTop, panes: B.panes,
    dispose() { ren.dispose(); canvas.remove(); },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    view(f, cx, cy) { f = Math.min(1, f); const w = fullW * f, h = fullH * f, x = Math.max(0, Math.min(fullW - w, cx * fullW - w / 2)), y = Math.max(0, Math.min(fullH - h, cy * fullH - h / 2));
      base = { x, y, w, h, on: f < 0.999 }; if (base.on) cam.setViewOffset(fullW, fullH, x, y, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); },
    frameXY(x, y, z) { v.set(x, y, z).project(pcam); return [(v.x + 1) / 2, (1 - v.y) / 2]; },
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    pxPerCm(z) { const a = api.screen(0, 10, z), b = api.screen(10, 10, z); return (b[0] - a[0]) / 10; },
    frameToScreen(u, w) { return [u * fullW, w * fullH]; },
    setDeco() {},
    frame(t, fl, fade, inten, dt) {
      cam.position.set(Math.sin(t * 0.019) * 1.4 + Math.sin(t * 0.0067) * 0.7, WCAM.y + Math.sin(t * 0.014 + 1) * 0.6, WCAM.z); cam.lookAt(cam.position.x * 0.2, WCAM.y, 0);
      if (base.on) cam.setViewOffset(fullW, fullH, base.x, base.y, base.w, base.h); cam.updateProjectionMatrix();
      dt = Math.min(0.1, dt || 0.016);
      layers.forEach((Ly, li) => { const a = Ly.p.geometry.attributes.position, arr = a.array, fall = [9, 30, 80][li];
        for (let i = 0; i < Ly.sp.length; i++) { const z = arr[i * 3 + 2], hh = (WCAM.z - z) * 0.1763; arr[i * 3 + 1] -= fall * Ly.sp[i] * dt; arr[i * 3] += Math.sin(t * 0.6 + i) * fall * 0.15 * dt; if (arr[i * 3 + 1] < WCAM.y - hh * 1.1) arr[i * 3 + 1] = WCAM.y + hh * 1.1; }
        a.needsUpdate = true; });
      // houses light up one by one through the evening
      const hr = new Date().getHours() + new Date().getMinutes() / 60, late = hr >= 23.5 || hr < 6;
      lit.forEach((L, i) => { const want = (t > L.on && !(late && i % 2)) ? 1 : 0; L.mesh.material.opacity += (want - L.mesh.material.opacity) * Math.min(1, dt * 0.8); });
      const f = 0.86 + 0.08 * Math.sin(t * 8.3) + 0.05 * Math.sin(t * 19.7) + (Math.random() - 0.5) * 0.04; cl.intensity = 140 * f * fade;
      if (wicks[0]) cl.position.set(wicks[0].x + Math.sin(t * 2.3) * 0.25, wicks[0].y + 1.5, wicks[0].z + 2);
      moon.intensity = 1.1 * fade; fill.intensity = 1.1 * fade + 0.02; fz.material.opacity = (0.3 + 0.08 * Math.min(1, t / 600) + 0.02 * Math.sin(t * 0.05)) * fade;
      ren.render(B.scene, cam);
    }
  };
  return api;
}

// ---------------------------------------------------------------- frosty window v2: the TV itself is the window opening
// The screen edges are the edges of the opening (true size). A 24 cm plaster reveal runs back to the sash, the bottom of the reveal
// is the sill with a candle and cocoa at real size. The eye sits in front of the screen at the viewing distance and the projection is
// off-axis so the opening maps exactly onto the screen; a slow head drift gives real window parallax.
function worldUV(m, tile) { // planar UVs in real cm, picked by face normal
  m.updateMatrixWorld(true); const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), v = new THREE.Vector3(), nn = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); nn.fromBufferAttribute(n, i).applyMatrix3(nm);
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z); let a, b;
    if (az >= ax && az >= ay) { a = v.x; b = v.y; } else if (ay >= ax) { a = v.x; b = v.z; } else { a = v.z; b = v.y; }
    uv[i * 2] = a / tile[0]; uv[i * 2 + 1] = b / tile[1]; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
async function startWindow2(host) {
  const PAINT = (PAINTS && PAINTS.window) || {}, O = PAINT.objects || {};
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d'; host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 1); ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.1; MAXANI = ren.capabilities.getMaxAnisotropy();
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
  const load = loadTex;
  const rep = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [tWood, tPlaster, tOak, back, frost] = await Promise.all([load('img/tex_paintwood.jpg'), load('img/tex_plaster.jpg'), load('img/tex_oak.jpg'), load('img/win_village.webp'), load('img/win_frost2.webp')]).then(a => a.map((t, i) => i < 3 ? rep(t) : t));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, 2, 60000);
  const lightsTex = await Promise.all([0, 1, 2, 3].map(k => load('img/win_lights' + k + '.webp').catch(() => null)));
  const NO = ((PAINTS && PAINTS.niche) || {}).objects || {}, tSnow = rep(await load('img/tex_snow.jpg')), WPAINTS = {};
  const WLOAD = {}, wlayKey = (W) => W < 70 ? '27' : Math.abs(W - 95.19) < 3 ? '43' : Math.abs(W - 121.76) < 3 ? '55' : Math.abs(W - 143.9) < 3 ? '65' : Math.abs(W - 166.0) < 3 ? '75' : Math.abs(W - 188.2) < 3 ? '85' : null;   // the painted view is loaded only for the size shown
  const tex = {}; await Promise.all([['sprig', 'img/win_sprig.webp'], ['bird', 'img/win_bird.webp'], ['lantern', 'img/niche_lantern.webp'], ['cedar', 'img/niche_cedar.webp']].map(async p => { tex[p[0]] = await load(p[1]); }));
  let built = null, Wc = 60, Hc = 34, Dv = 110, ey = 15, fullW = 1920, fullH = 1080;
  const v = new THREE.Vector3(), snowM = new THREE.Matrix4();
  const cl = new THREE.PointLight(0xffa24a, 1, 0, 1.6); cl.castShadow = true; cl.shadow.mapSize.set(512, 512); cl.shadow.radius = 5; cl.shadow.bias = -0.003; cl.shadow.camera.near = 0.5; cl.shadow.camera.far = 600;
  const moon = new THREE.DirectionalLight(0x9db6ff, 1.2); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.radius = 3; moon.shadow.bias = -0.0015;
  const fill = new THREE.HemisphereLight(0x8a90b0, 0x3a2a1c, 1.0);
  scene.add(cl, moon, moon.target, fill);
  function build() {
    { const k = wlayKey(Wc); if (k && !/winpass=1/.test(QS) && PAINT['paint' + k] && !WPAINTS[k] && WLOAD[k] !== 'none') { if (!WLOAD[k]) WLOAD[k] = load(PAINT['paint' + k]).then(t => { if (t.image && t.image.width > 1) WPAINTS[k] = { tex: t }; else WLOAD[k] = 'none'; if (wlayKey(Wc) === k) { build(); project(0, ey); } }); return; } }
    if (built) { scene.remove(built.group); built.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    // The TV bezel IS the steel window frame: a matte lip at the screen edge, the glass right behind it, slim steel bars across it.
    // No room-side sill (it could not be inside the frame); outside the glass a snowy ledge with a lantern, greenery and a robin.
    const g = new THREE.Group(), W = Wc, H = Hc, lw = lipWidth(W), MU = W < 100 ? SCALE.steelMuntin.w : SCALE.steelMuntinL.w, fm = frameMat(0.4);
    addLip(g, W, H, lw, fm, { ret: 4 });
    const zg = -2.2, cols = Math.max(2, Math.round((W - 2 * lw) / 32)), rws = H < 45 ? 1 : H < 80 ? 2 : 3;
    const bar = (a, b, c, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, d - c, 3), fm); m.position.set((a + b) / 2, (c + d) / 2, -2); m.castShadow = true; m.receiveShadow = true; g.add(m); };
    const x0 = -W / 2 + lw, x1 = W / 2 - lw, y0 = lw, y1 = H - lw, pw = (x1 - x0) / cols, ph = (y1 - y0) / rws;
    for (let i = 1; i < cols; i++) { const x = x0 + pw * i; bar(x - MU / 2, x + MU / 2, y0, y1); }
    for (let j = 1; j < rws; j++) { const y = y0 + ph * j; bar(x0, x1, y - MU / 2, y + MU / 2); }
    const panes = { x0, x1, y0, y1, z: zg };
    // frost on the glass: one sheet per pane, the photo at its real size (about 36 x 24 cm of glass), anchored in a bottom corner
    const fz = new THREE.Group(); const fmats = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rws; j++) {
      const t = frost.clone(); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; const rx = pw / 36, ry = ph / 24, flip = (i + j) % 2 === 0;
      t.repeat.set(flip ? -rx : rx, -ry); t.offset.set(flip ? 1 : 1 - rx, ry); t.needsUpdate = true; // ferns grow from the TOP corners: the bottom of the glass meets snow, where frost cannot form
      const mm = new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4, toneMapped: false }); fmats.push(mm);
      if (j === 0) { // bottom panes: the snow on the ledge outside lies against the glass up to ~6 cm, and no frost forms there; it fades in only above the snow
        const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 256, 0, 0), a0 = Math.min(0.9, 5.5 / ph), a1 = Math.min(0.97, 9 / ph);
        gr.addColorStop(0, '#000'); gr.addColorStop(a0, '#000'); gr.addColorStop(a1, '#fff'); gr.addColorStop(1, '#fff'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); mm.alphaMap = new THREE.CanvasTexture(c); mm.needsUpdate = true; }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mm); m.position.set(x0 + pw * (i + 0.5), y0 + ph * (j + 0.5), zg); m.renderOrder = 40; fz.add(m); } // the frost is ON the glass: drawn over everything outside
    g.add(fz); fz.setOpacity = (o) => fmats.forEach(m => { m.opacity = o; });
    // the glass itself: a faint cool reflection of the room (brighter towards the top left) and a slight contrast loss over the outside
    { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 64, 64); gr.addColorStop(0, 'rgba(190,200,220,.10)'); gr.addColorStop(0.5, 'rgba(160,170,190,.04)'); gr.addColorStop(1, 'rgba(140,150,170,.02)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); gl.position.set(0, (y0 + y1) / 2, zg + 0.05); gl.renderOrder = 41; g.add(gl); }
    // outside at real distances, spread across what this window shows
    const half = (W / 2) / Dv, bk = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: back, toneMapped: false, depthWrite: false }));
    // a real night photograph (85 mm, eye level); its snow-field horizon (30% up the photo) sits at the viewer's eye height
    { const zd = 30000, hw = zd * half * 1.25, hh = hw * 1024 / 1536; bk.scale.set(hw * 2, hh * 2, 1); bk.position.set(0, ey + hh * 0.4, -zd); bk.renderOrder = -2; g.add(bk); }
    const lit = [];
    for (let k = 0; k < 4; k++) { const lt = lightsTex[k]; if (!lt) continue; const m = new THREE.Mesh(bk.geometry, new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false, toneMapped: false, opacity: 0 })); m.scale.copy(bk.scale); m.position.copy(bk.position); m.position.z += 5; m.renderOrder = -1; g.add(m); lit.push({ mesh: m, on: 4 + k * 12 + Math.random() * 10 }); }
    // snow in three depth layers within the view cone (all outside the glass)
    // falling snow in three depths: soft flakes drawn as short motion-blurred streaks (1/30 s at about 1 m/s), never round dots
    const streak = (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 64; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,.9)'); gr.addColorStop(0.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.beginPath(); x.ellipse(8, 32, 6, 30, 0, 0, 6.283); x.fill(); return new THREE.CanvasTexture(c); })();
    const layers = [[-4, -60, 0.4, 1.5, 60, 0.75], [-60, -350, 0.45, 1.8, 220, 0.7], [-350, -1500, 1.1, 4, 600, 0.45], [-1500, -5000, 2.6, 9, 900, 0.25]].map(L => {
      const cnt = L[4], geo = new THREE.PlaneGeometry(L[2], L[3]), mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: streak, transparent: true, depthWrite: false, color: 0xe4ecff, opacity: L[5], toneMapped: false }), cnt);
      const P = new Float32Array(cnt * 3), sp = new Float32Array(cnt);
      for (let i = 0; i < cnt; i++) { const z = L[0] + Math.random() * (L[1] - L[0]), d = Dv - z; P[i * 3] = (Math.random() - 0.5) * 2.2 * d * half; P[i * 3 + 1] = ey + (Math.random() - 0.5) * 2.2 * d * half * H / W; P[i * 3 + 2] = z; sp[i] = 0.6 + Math.random() * 0.8; }
      mesh.frustumCulled = false; mesh.renderOrder = -1; g.add(mesh); return { p: mesh, P, sp };
    });
    // the outside sill: a real snow drift, piled up against the glass (higher at the pane, settling towards the back), uneven top line
    const zl0 = -2.3, zl1 = -42, ly = 0, NX = 160, NZ = 24, hAt = (x, z) => { const fz = Math.exp(-Math.pow(z - zl0 + 1.6, 2) / 30), n = Math.sin(x * 0.11) * 0.5 + Math.sin(x * 0.047 + 1.3) * 0.7 + Math.sin(x * 0.29 + 2) * 0.2;
      return 3.2 + 2.4 * fz + n * (0.5 + 0.6 * fz) + Math.sin(z * 0.4 + x * 0.05) * 0.15; };
    { const geo = new THREE.PlaneGeometry(W + 40, zl0 - zl1, NX, NZ); geo.rotateX(-Math.PI / 2); const P = geo.attributes.position;
      // the front row is pulled down to the sill at the glass: the drift is a closed bank pressed against the pane, not a floating skin
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i) + (zl0 + zl1) / 2; P.setZ(i, z); P.setY(i, z > zl0 - 0.01 ? ly : ly + hAt(x, z)); }
      geo.computeVertexNormals(); const sn = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tSnow, color: 0xdfe6f2, roughness: 0.78, emissive: 0x2c3446, emissiveMap: tSnow })); worldUV(sn, [60, 60]); sn.receiveShadow = true; sn.userData.bank = true; g.add(sn); } // emissive: faint room light on the bank pressed against the pane
    // a little snow stuck to the lowest centimetre of the glass, with a soft uneven top edge (no crystals there)
    { const c = document.createElement('canvas'); c.width = 512; c.height = 32; const x = c.getContext('2d'); for (let i = 0; i < 512; i++) { const h = 10 + 8 * Math.abs(Math.sin(i * 0.05) * Math.sin(i * 0.013 + 1)) + Math.random() * 3; const gr = x.createLinearGradient(0, 32, 0, 32 - h); gr.addColorStop(0, 'rgba(235,240,250,.85)'); gr.addColorStop(1, 'rgba(235,240,250,0)'); x.fillStyle = gr; x.fillRect(i, 32 - h, 1, h); }
      const st = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 2.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false, color: 0x9aa4b8 })); st.position.set(0, lw + 1.1, zg - 0.1); st.renderOrder = 39; g.add(st); }
    const base = ly + 3.6, wicks = [], X = Math.min(W, 130); let glowM = null;
    const WLAY = W < 70 ? '27' : Math.abs(W - 95.19) < 3 ? '43' : Math.abs(W - 121.76) < 3 ? '55' : Math.abs(W - 143.9) < 3 ? '65' : Math.abs(W - 166.0) < 3 ? '75' : Math.abs(W - 188.2) < 3 ? '85' : null, WPAINT = WLAY && WPAINTS[WLAY], WPASS = /winpass=1/.test(QS);
    if (WPASS || WPAINT) { // 55": the ledge objects as rough proxies (structure for the painter), or as masked cut-outs of the painted photo
      const C = (c) => new THREE.MeshLambertMaterial({ color: c }), add = (geo, col, x, y, z, name, ry) => { const m = new THREE.Mesh(geo, C(col)); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.userData.obj = name; m.castShadow = true; g.add(m); return m; };
      const lx = (WLAY === '65' || WLAY === '75') ? x0 + pw * (Math.round((-0.27 * X - x0) / pw - 0.5) + 0.5) : -0.27 * X, lz = -15,   /* 65": the lantern stands in the middle of a pane, not behind a bar */ ly0 = ly + hAt(lx, lz) - 1, bx = 0.24 * X, bz = -19, by0 = ly + hAt(bx, bz) - 1, sx = -0.08 * X, sz0 = -10, sy0 = ly + hAt(sx, sz0) - 1;
      add(new THREE.BoxGeometry(10, 14, 10), 0x1c1c1c, lx, ly0 + 7, lz, 'lantern'); add(new THREE.ConeGeometry(7, 4, 4), 0x1c1c1c, lx, ly0 + 16, lz, 'lantern', Math.PI / 4); add(new THREE.TorusGeometry(2.8, 0.4, 8, 20), 0x1c1c1c, lx, ly0 + 20.5, lz, 'lantern'); add(new THREE.CylinderGeometry(2.9, 2.9, 6, 20), 0xf1ead8, lx, ly0 + 4, lz, 'lantern');
      { const b = add(new THREE.SphereGeometry(3.6, 20, 14), 0x8a6a4a, bx, by0 + 5, bz, 'bird'); b.scale.set(1.5, 1, 1); add(new THREE.SphereGeometry(2.3, 16, 12), 0xc4552a, bx - 3.6, by0 + 7.4, bz, 'bird'); }
      { const sp = add(new THREE.SphereGeometry(1, 16, 10), 0x3e6b38, sx, sy0 + 1.5, sz0, 'sprig'); sp.scale.set(8, 1.6, 3); }
      // icicles hanging from the outside of the frame head, just behind the glass (they cross the top edge of the view)
      [-0.38, -0.12, 0.15, 0.33].forEach((f, i) => add(new THREE.ConeGeometry(0.8, 9 + i % 2 * 5, 10), 0xdfe9f2, f * W, H - lw - (4.5 + i % 2 * 2.5), -4, 'icicles').rotation.x = Math.PI);
      wicks.push(new THREE.Vector3(lx, ly0 + 7.4, lz));
      if (WPASS) { fz.visible = false; g.children.forEach(m => { if (m.material === fm || (m.material && m.material.map && m.material.map.isCanvasTexture && m.renderOrder >= 39)) m.visible = false; }); layers.forEach(L => { L.p.visible = false; }); }
      else { // the painted photo (village, snow bank, lantern, sprig, robin, icicles) as the whole view behind the glass, exactly filling
        // the screen from the viewer's eye; the 3D bank and proxies give way to it, frost, bars and snowfall stay live in front
        const zd = 30000, f = (Dv + zd) / Dv; bk.material.map = WPAINT.tex; bk.material.needsUpdate = true;
        bk.scale.set(W * f, H * f, 1); bk.position.set(0, ey + (H / 2 - ey) * f, -zd);
        g.children.forEach(m => { if (m.userData.obj || m.userData.bank) m.visible = false; }); lit.forEach(L => { L.mesh.visible = false; L.on = 1e9; }); wicks.length = 0;
        // the lantern candle in the photo is a live light: a warm glow around its flame that flickers and sways on the snow and the glass
        const FL = { '27': [0.2515, 0.6594], '43': [0.2362, 0.7643], '55': [0.2416, 0.7951], '65': [0.1547, 0.7824], '75': [0.3074, 0.7758], '85': [0.314, 0.7773] }[WLAY];
        if (FL) { const zf = -6, s = (Dv - zf) / Dv, px = -W / 2 + FL[0] * W, py = H * (1 - FL[1]), P = new THREE.Vector3(px * s, ey + (py - ey) * s, zf);
          const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
          gr.addColorStop(0, 'rgba(255,190,110,1)'); gr.addColorStop(0.25, 'rgba(255,150,70,.45)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
          const gt = new THREE.CanvasTexture(c); glowM = []; [[34, 0.5], [90, 0.22]].forEach(([d, o]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(d, d * 0.8), new THREE.MeshBasicMaterial({ map: gt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: o }));
            m.position.copy(P); m.renderOrder = 38; m.userData.o = o; g.add(m); glowM.push(m); }); } }
    }
    if (!(WPASS || WPAINT)) {
    const place = [['lantern', 'niche', -0.27 * X, -15], ['bird', 'win', 0.24 * X, -19], ['sprig', 'win', -0.08 * X, -10]];
    if (W > 110) place.push(['cedar', 'niche', 0.4 * X, -11]);
    place.forEach(o => { const t = tex[o[0]], meta = o[1] === 'niche' ? (NO[o[0]] || {}) : (O[o[0]] || F2W[o[0]] || {}); if (!t || !meta.asp) return;
      const S0 = sz(o[0], meta.asp), h = S0.h, w = S0.w; if (base + h + 3 > H - lw) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: soft(t), transparent: true, premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, side: THREE.DoubleSide }));
      const by = ly + hAt(o[2], o[3]) - 1.0; m.position.set(o[2], by + h / 2, o[3]); /* sunk about 1 cm into the snow */ m.castShadow = true; m.receiveShadow = true; m.renderOrder = 10; m.userData.scale = { name: o[0], w, h };
      m.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: t, alphaTest: 0.5 }); m.customDepthMaterial = new THREE.MeshDepthMaterial({ map: t, alphaTest: 0.5 }); g.add(m);
      if (meta.wicks) meta.wicks.forEach(p => wicks.push(new THREE.Vector3(o[2] - w / 2 + p[0] * w, by + h * (1 - p[1]) + 0.3, o[3] + 0.3))); });
    }
    if (wicks[0]) cl.position.copy(wicks[0]).add(new THREE.Vector3(0, 2, 3));
    moon.position.set(-W * 1.5, H * 3 + 200, -600); moon.target.position.set(0, 0, -15);
    Object.assign(moon.shadow.camera, { left: -W, right: W, top: H * 2, bottom: -H, near: 10, far: 2000 }); moon.shadow.camera.updateProjectionMatrix();
    scene.add(g); built = { group: g, layers, lit, wicks, glow: glowM, mugTop: null, fz, panes }; api.frameProfile = { W, rail: lw, muntin: MU, panes: cols, rows: rws };
    api.wicks = wicks; api.mugTop = null;
  }
  function project(ex, eyy) { const PD = VIEWOV ? VIEWOV.d : Dv; if (VIEWOV) { ex = VIEWOV.x; eyy = VIEWOV.y; } // off-axis frustum: the opening (z = 0) maps exactly onto the screen
    cam.position.set(ex, eyy, PD); cam.lookAt(ex, eyy, 0); cam.updateMatrixWorld();
    const n = 2, k = n / PD; cam.projectionMatrix.makePerspective((-Wc / 2 - ex) * k, (Wc / 2 - ex) * k, (Hc - eyy) * k, (0 - eyy) * k, n, 60000); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const api = {
    THREE, ren, cam, D: { id: 'window', kind: 'window', name: 'Frosty window', open: null, sDepth: 0, flames: [] }, G: { flames: [], snow: null }, wicks: [], mugTop: null,
    dispose() { ren.dispose(); canvas.remove(); },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    setScreen(wcm, hcm) { Wc = wcm; Hc = hcm; Dv = viewCm(wcm); ey = hcm * EYE; build(); project(0, ey);
      if (/winpass=1/.test(QS) && !window.PASS) { moon.intensity = 0.6; fill.intensity = 1.6; cl.intensity = 0; ren.shadowMap.enabled = false; ren.setPixelRatio(1); ren.setSize(3840, 2160, false); ren.render(scene, cam); window.PASS = canvas.toDataURL('image/png'); } },
    view() {}, frameXY() { return [0.5, 0.5]; },
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    pxPerCm(z) { const a = api.screen(0, 10, z), b = api.screen(10, 10, z); return (b[0] - a[0]) / 10; },
    frameToScreen(u, w) { return [u * fullW, w * fullH]; }, setDeco() {},
    // scale self-check: each object's rendered height in px, turned back into cm with the screen's own px-per-cm at its depth
    scaleReport() { const out = { cam: { dist: Dv, eye: +(ey / Hc).toFixed(3), fovH: +(2 * Math.atan(1 / cam.projectionMatrix.elements[0]) * 180 / Math.PI).toFixed(2) }, frame: api.frameProfile || null, opening: { cm: Wc, px: api.screen(Wc / 2, 1, 0)[0] - api.screen(-Wc / 2, 1, 0)[0], expectPx: fullW }, objects: [] };
      scene.traverse(o => { const sc = o.userData && o.userData.scale; if (!sc) return; const p = o.getWorldPosition(new THREE.Vector3()), a = api.screen(p.x, p.y - sc.h / 2, p.z), b = api.screen(p.x, p.y + sc.h / 2, p.z), k = api.pxPerCm(p.z);
        out.objects.push({ name: sc.name, tableCm: +(SCALE[sc.name].h || SCALE[sc.name].len).toFixed(1), drawnCm: +(sc.h).toFixed(1), renderedCm: +((a[1] - b[1]) / k).toFixed(2), px: Math.round(a[1] - b[1]) }); });
      return out; },
    frame(t, fl, fade, inten, dt) {
      if (!built) return; dt = Math.min(0.1, dt || 0.016);
      project(DRIFT * (Math.sin(t * 0.019) * 0.5 + Math.sin(t * 0.0067) * 0.3), ey + DRIFT * Math.sin(t * 0.014 + 1) * 0.3);
      built.layers.forEach((Ly, li) => { const arr = Ly.P, fall = [80, 90, 110, 130][li], M = snowM;
        for (let i = 0; i < Ly.sp.length; i++) { const hh = (Dv - arr[i * 3 + 2]) * (Wc / 2) / Dv * Hc / Wc; arr[i * 3 + 1] -= fall * Ly.sp[i] * dt; arr[i * 3] += Math.sin(t * 0.6 + i) * fall * 0.06 * dt; if (arr[i * 3 + 1] < ey - hh * 1.2) arr[i * 3 + 1] = ey + hh * 1.2;
          M.makeTranslation(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]); Ly.p.setMatrixAt(i, M); }
        Ly.p.instanceMatrix.needsUpdate = true; });
      const hr = new Date().getHours() + new Date().getMinutes() / 60, late = hr >= 23.5 || hr < 6;
      built.lit.forEach((L, i) => { const want = (t > L.on && !(late && i % 2)) ? 1 : 0; L.mesh.material.opacity += (want - L.mesh.material.opacity) * Math.min(1, dt * 0.8); });
      const f = 0.86 + 0.08 * Math.sin(t * 8.3) + 0.05 * Math.sin(t * 19.7) + (Math.random() - 0.5) * 0.04; cl.intensity = 150 * f * fade;
      const w0 = built.wicks[0]; if (w0) cl.position.set(w0.x + Math.sin(t * 2.3) * 0.25, w0.y + 1.5, w0.z + 2);
      if (built.glow) built.glow.forEach((m, i) => { const g2 = 0.8 + 0.12 * Math.sin(t * 8.3 + i) + 0.07 * Math.sin(t * 19.7) + (Math.random() - 0.5) * 0.08 - 0.25 * Math.pow(Math.max(0, Math.sin(t * 0.37)), 14); m.material.opacity = m.userData.o * g2 * fade; m.scale.setScalar(1 + 0.04 * Math.sin(t * 5.1 + i)); });
      moon.intensity = 1.2 * fade; fill.intensity = 1.0 * fade + 0.02; built.fz.setOpacity((0.36 + 0.1 * Math.min(1, t / 600) + 0.02 * Math.sin(t * 0.05)) * fade);
      ren.render(scene, cam);
    }
  };
  return api;
}

// ---------------------------------------------------------------- fireplace v2: the TV itself is the firebox opening (true size)
// The screen edges are the edges of the opening. A black steel (or cast-iron) trim runs round the screen, so the panel's own bezel
// reads as the fireplace frame; behind it a splayed firebox goes into depth, lit only by the fire. The fire footage sits on the
// firebox floor, sized by its real firewood, and shows through a feathered hole so the clip's rectangle never reads.
export const FIRE2 = {
  brick: { name: 'Brick', sub: 'Sooty firebrick, log fire', wall: 'firebrick', tile: [105, 105], tint: 0xc9b9ac },
  stone: { name: 'Fieldstone', sub: 'Rough stone, big log fire', wall: 'fbstone', tile: [120, 120], tint: 0xc4b8ac },
  victorian: { name: 'Victorian', sub: 'Cast-iron insert, small fire', wall: 'castiron', tile: [46, 46], tint: 0xa8a29c, metal: true },
};
export const FIRE_STYLES = ['brick', 'stone', 'victorian'];
export function fireStyleFor(diag) { return 'stone'; }   // the fieldstone fireplace has the generated real-size fire on every screen class (27-85"), so it is the default; brick and victorian (filmed fire) stay selectable
const F2W = { bird: { asp: 1.3351 } };
const F2OBJ = { garland: { asp: 2.2756 }, stocking1: { asp: 0.46 }, stocking2: { asp: 0.4023 }, cones: { asp: 1.6678 } };
async function startFire2(host, style) {
  if (!FIRE2[style]) style = 'brick';
  const ST = FIRE2[style], NO = ((PAINTS && PAINTS.niche) || {}).objects || {};
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d'; host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 0); ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.1; MAXANI = ren.capabilities.getMaxAnisotropy();
  const load = loadTex;
  const rep = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [tWall, tFloor] = await Promise.all([load('img/tex_' + ST.wall + '.jpg'), load('img/tex_ashfloor.jpg')]).then(a => a.map(rep));
  const tex = {}; await Promise.all([['garland', 'img/f2_garland.webp'], ['stocking1', 'img/f2_stocking1.webp'], ['stocking2', 'img/f2_stocking2.webp'], ['cones', 'img/f2_cones.webp'],
    ['lantern', 'img/niche_lantern.webp'], ['candles', 'img/niche_candles.webp']].map(async p => { tex[p[0]] = await load(p[1]).catch(() => null); }));
  const asp = (n) => (F2OBJ[n] || NO[n] || {}).asp || 1;
  const FGARL = PAINTS && PAINTS.fire55garland ? await load(PAINTS.fire55garland).then(t => t.image && t.image.width > 1 ? t : null) : null;
  const FDECO = await load('img/f2_paint55.webp').then(t => t.image && t.image.width > 1 ? t.image : null);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), v = new THREE.Vector3();
  let built = null, Wc = 60, Hc = 34, Dv = 110, ey = 17, fullW = 1920, fullH = 1080, deco = {}, fire = null;
  // light: two fire lights a little out of phase (moving reflections on the walls and trim), one for the candles, a trace of room fill
  const inL = new THREE.PointLight(0xff8a3a, 1, 0, 2), inR = new THREE.PointLight(0xff7428, 1, 0, 2), inC = new THREE.PointLight(0xffa050, 1, 0, 2);
  const cl = new THREE.PointLight(0xffb060, 0, 0, 1.7), amb = new THREE.HemisphereLight(0x3a2c22, 0x120a06, 0.25);
  scene.add(inL, inR, inC, cl, amb);
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,140,40,1)'); gr.addColorStop(0.45, 'rgba(255,90,20,.45)'); gr.addColorStop(1, 'rgba(255,60,10,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  // feathered hole for the fire footage: sides and bottom fade short (the whole log stack stays visible), the top fades long (flame tips)
  const maskTex = (() => { const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data, ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) { const dx = Math.abs(xx + 0.5 - N / 2) / (N / 2), top = 1 - (yy + 0.5) / N; // flipY off: row 0 is the bottom
      const a = Math.max(ss(0.74, 0.985, dx), 1 - ss(0.0, 0.42, top), ss(0.955, 1.0, 1 - top)); const k = (yy * N + xx) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(a * 255); }
    x.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; return t; })();
  const q = (pts) => { const g = new THREE.BufferGeometry(), p = new Float32Array([...pts[0], ...pts[1], ...pts[2], ...pts[0], ...pts[2], ...pts[3]]); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
  function card(name, w, h, x, y, z) { // painted cut-out at real size, lit by the fire's bounce from the room (emissive) and by the fire itself
    const t = tex[name]; if (!t) return null; soft(t);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, emissive: 0xffb27a, emissiveMap: t, emissiveIntensity: 0.1 }));
    m.position.set(x, y, z); m.renderOrder = 30; m.userData.scale = { name: name.replace(/\d$/, ''), key: name, w, h }; return m;
  }
  function build() {
    if (built) { scene.remove(built.group); built.group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const g = new THREE.Group(), W = Wc, H = Hc, dep = Math.max(30, Math.min(58, H * 0.62)), bw = W * 0.68, bh = H * 0.74, zb = -dep, tw = lipWidth(W);
    const halfW = (z) => W / 2 - (W / 2 - bw / 2) * (-z / dep), topY = (z) => H - (H - bh) * (-z / dep);
    const wallMat = ST.metal ? new THREE.MeshStandardMaterial({ map: tWall, color: ST.tint, metalness: 0.45, roughness: 0.5, side: THREE.DoubleSide, vertexColors: true }) : new THREE.MeshLambertMaterial({ map: tWall, color: ST.tint, side: THREE.DoubleSide, vertexColors: true });
    const shelfMat = wallMat.clone(); shelfMat.color.setHex(0x2c2622);
    const floorMat = new THREE.MeshLambertMaterial({ map: tFloor, color: 0x9a9088, side: THREE.DoubleSide, vertexColors: true });
    const face = (pts, mat, tile) => { const geo = q(pts), _i = 1, p = geo.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i), back = -z / dep, low = y < 0.5 ? 1 : 0, high = y > bh - 0.5 ? 1 : 0; const c = 1 - 0.38 * back * (low || high ? 1 : 0.55); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = c; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.Mesh(geo, mat); m.userData.interior = true; g.add(m); worldUV(m, tile); return m; };
    const xl = -W / 2, xr = W / 2, bl = -bw / 2, br = bw / 2;
    face([[bl, 0, zb], [br, 0, zb], [br, bh, zb], [bl, bh, zb]], wallMat, ST.tile);          // back
    face([[xl, 0, 0], [bl, 0, zb], [bl, bh, zb], [xl, H, 0]], wallMat, ST.tile);             // left splay
    face([[br, 0, zb], [xr, 0, 0], [xr, H, 0], [br, bh, zb]], wallMat, ST.tile);             // right splay
    face([[xl, 0, 0], [xr, 0, 0], [br, 0, zb], [bl, 0, zb]], floorMat, [80, 80]);            // floor
    face([[bl, bh, zb], [br, bh, zb], [xr, H, 0], [xl, H, 0]], shelfMat, ST.tile);           // smoke shelf
    // trim: black steel angle at the screen edges; its face is the screen border, its return catches the fire
    // steel frame of the built-in firebox = the TV bezel continued inwards
    addLip(g, W, H, tw, frameMat(0.45), { ret: 4, order: 25 });
    // fire: the footage stands on the floor half way back; ember glow under it
    const zF = -dep * 0.48;
    const ember = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    ember.rotation.x = -Math.PI / 2; ember.position.set(0, 0.2, zF + 2); ember.renderOrder = 8; ember.userData.interior = true; g.add(ember);
    const sootTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const soot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false })); soot.position.set(0, 0, zb + 0.15); soot.renderOrder = 6; soot.userData.interior = true; g.add(soot);
    const sootF = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false, opacity: 0.7 })); sootF.rotation.x = -Math.PI / 2; sootF.position.set(0, 0.1, zF - 2); sootF.renderOrder = 6; sootF.userData.interior = true; g.add(sootF);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: maskTex, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor }));
    hole.renderOrder = 20; hole.visible = false; g.add(hole);
    // decorations at real size
    const D = {}, zFl = -Math.min(10, dep * 0.25);
    { const s = SCALE.garland.len, h = s / asp('garland'), dip = Math.min(H * 0.3, h * 0.5); D.garland = card('garland', s, h, 0, H + h / 2 - dip, -2); } // hung just behind the frame lip, so the lip stays in front at the edge
    if (H >= 55 && W >= 100) { const h = SCALE.stocking.h, off = Math.max(16, W * 0.13);
      D.stocking1 = card('stocking1', h * asp('stocking1'), h, -W / 2 + off, H + 5 - h / 2, -2.5); D.stocking2 = card('stocking2', h * asp('stocking2'), h, W / 2 - off, H + 5 - h / 2, -2.5); }
    { const h = SCALE.candles.h, w = h * asp('candles'); D.candles = card('candles', w, h, halfW(zFl) - 2.5 - w / 2, h / 2, zFl); }
    { const h = SCALE.lantern.h, w = h * asp('lantern'); D.lantern = card('lantern', w, h, -halfW(zFl) + 2.5 + w / 2, h / 2, zFl); }
    { const w = SCALE.cones.len, h = w / asp('cones'); const lx = D.lantern ? D.lantern.position.x + D.lantern.userData.scale.w / 2 : -halfW(zFl) + 2; D.cones = card('cones', w, h, lx + w / 2 + 1, h / 2, zFl + 3.5); }
    Object.keys(D).forEach(k => { if (D[k]) g.add(D[k]); else delete D[k]; });
    scene.add(g); built = { group: g, W, H, dep, bw, bh, tw, zF, zb, halfW, topY, ember, hole, soot, sootF, D };
    api.frameProfile = { W, H, trim: tw, depth: +dep.toFixed(1), style };
    placeDeco();
  }
  function placeDeco() { // which decorations show: switched on, clear of the log stack, and 16 cm of air above any flame
    if (!built) return; const B = built, D = B.D, H = B.H, wicks = [];
    const logHalf = fire ? fire.logLen / 2 + 3 : 0;
    const on = { garland: !!deco.dGarland, stocking1: !!deco.dStockings, stocking2: !!deco.dStockings, candles: !!deco.dCandles, lantern: !!deco.dCandles, cones: !!deco.dCones };
    Object.keys(D).forEach(k => { const m = D[k], sc = m.userData.scale; let ok = on[k];
      if (ok && (k === 'candles' || k === 'lantern' || k === 'cones')) {
        // clear of the logs as seen on screen: compare at the fire's depth
        const inner = Math.abs(m.position.x) - sc.w / 2, f = fire ? (Dv - fire.z) / (Dv - m.position.z) : 1; if (fire && inner * f < logHalf) ok = false;
        if (k !== 'cones' && sc.h + FLAME_CLEAR > H - B.tw) ok = false; }
      m.visible = ok;
      if (ok && (k === 'candles' || k === 'lantern')) (NO[k].wicks || []).forEach(w => wicks.push(new THREE.Vector3(m.position.x - sc.w / 2 + w[0] * sc.w, sc.h * (1 - w[1]) + 0.2, m.position.z + 0.3))); });
    api.wicks = wicks; cl.visible = wicks.length > 0; if (wicks[0]) { const c = wicks.reduce((a, w) => a.add(w), new THREE.Vector3()).multiplyScalar(1 / wicks.length); cl.position.set(c.x, c.y + 3, c.z - 1); }
  }
  function project(ex, eyy) { const PD = VIEWOV ? VIEWOV.d : Dv; if (VIEWOV) { ex = VIEWOV.x; eyy = VIEWOV.y; } // off-axis frustum: the opening (z = 0) maps exactly onto the screen
    cam.position.set(ex, eyy, PD); cam.lookAt(ex, eyy, 0); cam.updateMatrixWorld();
    const n = 2, k = n / PD; cam.projectionMatrix.makePerspective((-Wc / 2 - ex) * k, (Wc / 2 - ex) * k, (Hc - eyy) * k, (0 - eyy) * k, n, 5000); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  const api = {
    THREE, ren, cam, D: { id: 'fire:' + style, kind: 'fire', style, name: ST.name, flames: [] }, G: {}, wicks: [],
    dispose() { ren.dispose(); canvas.remove(); },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    setScreen(wcm, hcm) { Wc = wcm; Hc = hcm; Dv = viewCm(wcm); ey = hcm * EYE; build(); project(0, ey); },
    // room for the fire at its depth: width between the splayed sides, height under the smoke shelf
    fireBox() { const B = built; return { z: B.zF, w: 2 * (B.halfW(B.zF) - 2), h: B.topY(B.zF) - B.tw - 1, opening: [B.W, B.H], depth: B.dep }; },
    // generated fire: the clip is the whole firebox (walls, logs, fire) filmed from the viewer's eye; it fills the opening and the
    // 3D keeps only the frame lip, the decorations and the light they get from the fire
    setGenFire(on, bed) { const B = built; if (!B) return; B.gen = !!on;
      // 55": the hanging decorations re-painted inside the firelit scene; each card keeps its silhouette, its pixels come from the painting
      const R55 = { stocking1: [[192.6, -146.2], [840.0, 1261.3]], stocking2: [[3040.6, -146.2], [3606.8, 1261.3]] }, is55 = Math.abs(B.W - 121.76) < 3;   // where the 55" painting holds each stocking: the same real-size cards reuse it on every screen
      if (on && FDECO && style === 'stone' && !B.repainted) { B.repainted = true; const v3 = new THREE.Vector3();
        const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), k = 2 / Dv; pc.position.set(0, ey, Dv); pc.lookAt(0, ey, 0); pc.updateMatrixWorld(); pc.projectionMatrix.makePerspective((-B.W / 2) * k, (B.W / 2) * k, (B.H - ey) * k, (0 - ey) * k, 2, 5000);
        Object.keys(B.D).forEach(key => { const m = B.D[key], img = m.material.map && m.material.map.image; if (!img || !/stocking|garland/.test(key)) return; if (key === 'garland' && !FGARL && !/decorects=1/.test(QS)) return; m.updateMatrixWorld(); const sc = m.userData.scale;
          const corner = (x, y) => { v3.set(x, y, 0).applyMatrix4(m.matrixWorld).project(pc); return [(v3.x + 1) / 2 * FDECO.width, (1 - v3.y) / 2 * FDECO.height]; };
          const tl = is55 || !R55[key] ? corner(-sc.w / 2, sc.h / 2) : R55[key][0], br = is55 || !R55[key] ? corner(sc.w / 2, -sc.h / 2) : R55[key][1]; (api.decoRects = api.decoRects || {})[key] = [tl, br, img.width, img.height]; if (key === 'garland' && FGARL) { const t = FGARL; t.colorSpace = THREE.SRGBColorSpace; m.material.map = soft(t); m.material.emissiveMap = t; m.material.needsUpdate = true; m.userData.repainted = true; m.userData.em = 1.0; return; } const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d');
          x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.drawImage(FDECO, tl[0], tl[1], br[0] - tl[0], br[1] - tl[1], 0, 0, c.width, c.height);
          const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; m.material.map = soft(t); m.material.emissiveMap = t; m.material.emissiveIntensity = 0.55; m.material.needsUpdate = true; m.userData.repainted = true; }); } B.group.children.forEach(m => { if (m.userData.interior) m.visible = !on; });
      B.hole.material.map = on ? null : maskTex; B.hole.material.opacity = on ? 0 : 1; B.hole.material.needsUpdate = true;
      if (on) { B.hole.geometry.dispose(); B.hole.geometry = new THREE.PlaneGeometry(B.W, B.H); B.hole.position.set(0, B.H / 2, -0.05); B.hole.visible = true;
        fire = { x0: -B.W / 2, y0: 0, x1: B.W / 2, y1: B.H, z: -0.05, logLen: bed || 40 }; placeDeco(); } },
    setFireRect(x0, y0, x1, y1, logLen, stacks) { const B = built, h = B.hole;
      if (/blockout=1/.test(QS)) { // layout render for the painter: real-size log stacks on andirons, no video hole, no decorations
        if (B.logs) B.group.remove(B.logs); const L = logLen || 40, Dm = L * 0.19, n = stacks || 1, lg = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: 0x6b4a32 }), iron = frameMat(0.5);
        const span = n === 1 ? 0 : (x1 - x0) - L * 1.05;
        for (let k = 0; k < n; k++) { const cx = n === 1 ? (x0 + x1) / 2 : x0 + L * 0.525 + span * k / (n - 1);
          const log = (x, y, z, ry) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(Dm / 2, Dm / 2, L, 14), wood); m.rotation.z = Math.PI / 2; m.rotation.y = ry || 0; m.position.set(x, y, z); lg.add(m); };
          log(cx, Dm * 0.5 + 3, B.zF + Dm * 0.55, 0.04); log(cx + 1.5, Dm * 0.5 + 3, B.zF - Dm * 0.55, -0.05); log(cx - 1, Dm * 1.35 + 3, B.zF, 0.08);
          [-L * 0.38, L * 0.38].forEach(dx => { const a = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3, Dm * 3), iron); a.position.set(cx + dx, 1.5, B.zF); lg.add(a); }); }
        B.group.add(lg); B.logs = lg; Object.values(B.D).forEach(m => { m.visible = false; }); placeDeco = () => {}; B.ember.visible = false; fire = null; return; } h.geometry.dispose(); h.geometry = new THREE.PlaneGeometry(x1 - x0, y1 - y0); h.position.set((x0 + x1) / 2, (y0 + y1) / 2, B.zF); h.visible = true;
      B.ember.scale.set((x1 - x0) * 0.95, B.dep * 0.55, 1); { const k = (Dv - B.zb) / (Dv - B.zF); B.soot.scale.set((x1 - x0) * 1.45 * k, (y1 - y0) * 1.7 * k, 1); B.soot.position.y = (y1 - y0) * 0.55 * k; B.sootF.scale.set((x1 - x0) * 1.3, B.dep * 0.8, 1); } fire = { x0, y0, x1, y1, z: B.zF, logLen: logLen || (x1 - x0) * 0.6 };
      inL.position.set(-(x1 - x0) * 0.16, y0 + (y1 - y0) * 0.28, B.zF + 3); inR.position.set((x1 - x0) * 0.16, y0 + (y1 - y0) * 0.24, B.zF + 2); inC.position.set(0, y0 + (y1 - y0) * 0.45, B.zF + 1);
      placeDeco(); },
    fireRectPx() { if (!fire) return null; const a = api.screen(fire.x0, fire.y1, fire.z), b = api.screen(fire.x1, fire.y0, fire.z); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; },
    view() {}, frameXY() { return [0.5, 0.5]; },
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    pxPerCm(z) { const a = api.screen(0, 10, z), b = api.screen(10, 10, z); return (b[0] - a[0]) / 10; },
    frameToScreen(u, w) { return [u * fullW, w * fullH]; },
    setDeco(S) { deco = S || {}; placeDeco(); },
    scaleReport() { const out = { cam: { dist: Dv, eye: +(ey / Hc).toFixed(3), fovH: +(2 * Math.atan(1 / cam.projectionMatrix.elements[0]) * 180 / Math.PI).toFixed(2) }, frame: api.frameProfile || null, opening: { cm: Wc, px: api.screen(Wc / 2, 1, 0)[0] - api.screen(-Wc / 2, 1, 0)[0], expectPx: fullW }, fire: fire ? { rect: api.fireRectPx(), logLen: +fire.logLen.toFixed(1) } : null, objects: [] };
      scene.traverse(o => { const sc = o.userData && o.userData.scale; if (!sc || !o.visible) return; const p = o.getWorldPosition(new THREE.Vector3()), a = api.screen(p.x, p.y - sc.h / 2, p.z), b = api.screen(p.x, p.y + sc.h / 2, p.z), k = api.pxPerCm(p.z), e = SCALE[sc.name];
        out.objects.push({ name: sc.key, tableCm: +(e.len ? e.len / asp(sc.key) : e.h).toFixed(1), drawnCm: +(sc.h).toFixed(1), renderedCm: +((a[1] - b[1]) / k).toFixed(2), px: Math.round(a[1] - b[1]) }); });
      return out; },
    frame(t, fl, fade, inten, dt) {
      if (!built) return;
      project(DRIFT * (Math.sin(t * 0.019) * 0.5 + Math.sin(t * 0.0067) * 0.3), ey + DRIFT * Math.sin(t * 0.014 + 1) * 0.3);
      const f = Math.max(0, fl) * inten * fade, P = 950 * Math.pow(built.dep / 30, 2);
      inL.intensity = P * f * (1 + 0.16 * Math.sin(t * 6.3)); inR.intensity = P * f * (1 + 0.16 * Math.sin(t * 6.3 + 2.1)); inC.intensity = P * 0.6 * f * (1 + 0.1 * Math.sin(t * 4.7 + 1));
      cl.intensity = 6 * (0.9 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23)) * fade;
      built.ember.material.opacity = Math.min(1, 0.5 * f + 0.08); amb.intensity = 0.25 * fade;
      const em = (0.07 + 0.12 * f) * fade; Object.values(built.D).forEach(m => { m.material.emissiveIntensity = m.userData.repainted ? (m.userData.em || (0.45 + 0.15 * f)) * fade : em; });
      ren.render(scene, cam);
    }
  };
  return api;
}

// ---------------------------------------------------------------- shelf v3: the TV is the opening of a lit wall niche (true size)
// Bezel + matte lip = the niche's black metal edge; the inner walls start right at the lip. Size classes: a small shadow box (one row),
// one deep shelf, or an alcove with 2-3 oak shelves on black brackets. Every object is unique and sized from SCALE.
// The eye sits 2.7 m in front of the screen at its centre height (off-axis frustum through the screen), as a viewer on a sofa does.
// Only the candles (and glowing ornaments) light the niche, with a faint cool room ambient; cards get a rounded relief normal map
// from their own silhouette, a soft contact shadow, and real shadows from the candles.
export const VIEW_CM = 300;
// the camera is the viewer: an eye at the real viewing distance in front of the screen, a little above the lower half,
// so the field of view equals the angle the screen covers (55" at 3 m = 23 deg, a 90 mm lens on full frame)
const DIST = { close: 150, sofa: 300, far: 400 }; let DISTSET = 'auto';
export function setDistance(name) { DISTSET = DIST[name] ? name : 'auto'; }
export function viewCm(Wcm) { return DIST[DISTSET] || (Wcm < 75 ? 150 : 300); }   // up to 32" a desk/bedroom distance, bigger screens a sofa
export const EYE = 0.43;                                                             // eye (horizon) at 43% of the screen height
function reliefNormal(img) { // rounded relief from the alpha silhouette -> tangent-space normal map
  const N = 192, c = document.createElement('canvas'); c.width = N; c.height = Math.max(8, Math.round(N * img.height / img.width)); const x = c.getContext('2d');
  x.filter = 'blur(' + Math.round(N / 18) + 'px)'; x.drawImage(img, 0, 0, c.width, c.height); x.filter = 'none';
  const W = c.width, H = c.height, d = x.getImageData(0, 0, W, H), a = d.data, h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = Math.sqrt(a[i * 4 + 3] / 255);
  const o = x.createImageData(W, H), b = o.data, k = 4;
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const i = yy * W + xx, l = h[yy * W + Math.max(0, xx - 1)], r = h[yy * W + Math.min(W - 1, xx + 1)], u = h[Math.max(0, yy - 1) * W + xx], dn = h[Math.min(H - 1, yy + 1) * W + xx];
    let nx = (l - r) * k, ny = (dn - u) * k, nz = 1; const n = Math.hypot(nx, ny, nz); nx /= n; ny /= n; nz /= n;
    b[i * 4] = (nx * 0.5 + 0.5) * 255; b[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; b[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; b[i * 4 + 3] = 255; }
  x.putImageData(o, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
async function startNiche2(host) {
  const PAINT = (PAINTS && PAINTS.niche) || {}, O = PAINT.objects || {};
  const canvas = document.createElement('canvas'); canvas.id = 'gl3d'; host.appendChild(canvas);
  const ren = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  ren.setClearColor(0x000000, 1); ren.outputColorSpace = THREE.SRGBColorSpace; ren.toneMapping = THREE.NeutralToneMapping; ren.toneMappingExposure = 1.0; MAXANI = ren.capabilities.getMaxAnisotropy();
  ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
  const load = loadTex, rep = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const [tPlaster, tOak] = (await Promise.all([load('img/tex_plaster.jpg'), load('img/tex_oak.jpg')])).map(rep);
  const SHELFPASS = /shelfpass=1/.test(QS), PAINTL = {}, CLEANL = {}, MASKL = {};
  // v2 (55"): detailed real-size models, painted as one picture from the viewer camera on a transparent background; the niche painted on its own
  const SHFLAT = /shelfflat=1/.test(QS), NOV2 = /[?&]v2=0/.test(QS) || SHFLAT;   /* A/B/C comparison: shelfflat=1 = one static painted picture, v2=0 = the previous build */
  const V2NP = /v2niche=1/.test(QS), V2PASS = /v2pass=1/.test(QS) || V2NP, V2ID = /v2id=1/.test(QS), V2FORCE = /v2force=1/.test(QS), V2MODS = (V2PASS || V2ID || V2FORCE || ((PAINT.v2obj55 || PAINT.v2beauty55) && !NOV2)) ? await import('./shelfmodels.js') : null;
  // method E paints per screen size: the lit 3D frame re-photographed ("move nothing"), plus the same photo with the objects removed for the walls
  // method E paints per screen size (the lit 3D frame re-photographed, plus the same photo with the objects removed for the walls): loaded only for the size shown
  const BEAUT = {}, BEAUTW = {}, BLOAD = {}, BMODE = !NOV2 && !V2PASS && !V2ID && !V2FORCE && !/beauty=0/.test(QS);
  const V2DEV = (V2FORCE || /beauty=0/.test(QS)) && !NOV2 && !V2PASS && !V2ID;   // the 55" object photo dresses the models only for new method-E layout renders and the C comparison
  const V2OBJ = PAINT.v2obj55 && V2DEV ? await load(PAINT.v2obj55) : null, V2NICHE = PAINT.v2niche55 && V2DEV ? await load(PAINT.v2niche55) : null;
  if (NOV2 || SHELFPASS) await Promise.all(['27', '43', '55', '85'].map(async k => { PAINTL[k] = SHELFPASS ? true : (PAINT['paint' + k] ? await load(PAINT['paint' + k]) : null);
    if (!SHELFPASS && PAINT['clean' + k]) { CLEANL[k] = await load(PAINT['clean' + k]); const mt = await load(PAINT['mask' + k]); if (mt.image && mt.image.width > 1) { const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d'); x.drawImage(mt.image, 0, 0, 960, 540); MASKL[k] = x.getImageData(0, 0, 960, 540).data; } } }));
  const tex = {}, nrm = {}; let CARDS = false, CLOAD = null; const loadCards = () => Promise.all(Object.keys(O).map(async n => { tex[n] = await load('img/niche_' + n + '.webp'); if (tex[n].image && tex[n].image.width > 1) try { nrm[n] = reliefNormal(tex[n].image); } catch (e) {} }));   // ends loadCards
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), v = new THREE.Vector3();
  const amb = new THREE.HemisphereLight(0x6a7088, 0x1a120c, 0.22); scene.add(amb);
  // the candles' light that a round object catches on its face (cards are flat): a soft warm fill from the room side, no shadows
  const bounce = new THREE.PointLight(0xffc48a, 1, 0, 2); scene.add(bounce);
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(0.6, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  // priority order: what a real shelf would get first
  const POOL = ['candles', 'minitree', 'gingerbread', 'nutcracker', 'snowglobe', 'reindeer', 'lantern', 'baubles', 'sprigs', 'church', 'angel', 'tapers', 'whitetree', 'gifts', 'cookies', 'rosemary', 'sled', 'pyramid', 'startlight', 'silverbaubles', 'cedar', 'eucalyptus', 'icicles'];
  let built = null, Wc = 60, Hc = 34, Dv = VIEW_CM, ey = 17, fullW = 1920, fullH = 1080;
  function build() {
    const vk0 = V2MODS ? V2MODS.layoutKey(Wc) : null, again = () => { if (Wc) { build(); project(0, ey); } };
    if (BMODE && vk0 && PAINT['v2beauty' + vk0] && !BEAUT[vk0]) { if (!BLOAD[vk0]) BLOAD[vk0] = Promise.all([load(PAINT['v2beauty' + vk0]), PAINT['v2beauty' + vk0 + 'wall'] ? load(PAINT['v2beauty' + vk0 + 'wall']) : null]).then(([a, b]) => { BEAUT[vk0] = a; if (b) BEAUTW[vk0] = b; if (V2MODS.layoutKey(Wc) === vk0) again(); }); return; }
    const cardsNeeded = !(vk0 && (BEAUT[vk0] || V2PASS || V2ID || V2FORCE || (vk0 === '55' && V2OBJ)));
    if (cardsNeeded && !CARDS) { if (!CLOAD) CLOAD = loadCards().then(() => { CARDS = true; again(); }); return; }
    if (built) { scene.remove(built.group); built.lights.forEach(l => { scene.remove(l); if (l.shadow && l.shadow.map) l.shadow.map.dispose(); }); }
    const g = new THREE.Group(), W = Wc, H = Hc, lw = lipWidth(W), fm = frameMat(0.5);
    const shelves = H < 60 ? 1 : H < 100 ? 2 : 3, Dp = H < 45 ? 20 : 30, kind = H < 45 ? 'shadow box' : shelves === 1 ? 'deep shelf' : 'alcove';
    const box = (a, b, c, d, e, f, t, tile, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, d - c, f - e), new THREE.MeshLambertMaterial({ map: t, color: col || 0xffffff })); m.position.set((a + b) / 2, (c + d) / 2, (e + f) / 2); g.add(m); worldUV(m, tile); m.castShadow = m.receiveShadow = true; return m; };
    addLip(g, W, H, lw, fm, { ret: 2 });
    // walls start right behind the lip; floor is the bottom of the niche (oak), the ceiling a little darker
    box(-W / 2, W / 2, -3, 0, -Dp - 1, -2, tOak, [90, 60], 0xc8b8a8);
    box(-W / 2 - 3, W / 2 + 3, -3, H + 3, -Dp - 2, -Dp, tPlaster, [70, 70], 0xb8b0a6);
    box(-W / 2 - 3, -W / 2, 0, H, -Dp, -2, tPlaster, [70, 70], 0x9a928a); box(W / 2, W / 2 + 3, 0, H, -Dp, -2, tPlaster, [70, 70], 0x9a928a);
    box(-W / 2 - 3, W / 2 + 3, H, H + 3, -Dp, -2, tPlaster, [70, 70], 0x7a746c);
    // shelf heights: evenly split; each oak board 2.5 cm on black steel brackets near its ends
    let levels = [0]; for (let i = 1; i < shelves; i++) levels.push(Math.round(H * i / shelves));
    const VK = V2MODS ? V2MODS.layoutKey(W) : null, V2BEAUTY = VK && BEAUT[VK], V2BEAUTYW = VK && BEAUTW[VK];
    const V2 = !!VK && (V2PASS || V2ID || V2FORCE || !!V2BEAUTY || (VK === '55' && !!V2OBJ));
    const LAY = V2 ? null : W < 70 ? '27' : Math.abs(W - 121.76) < 3 ? '55' : Math.abs(W - 95.19) < 3 ? '43' : Math.abs(W - 188.2) < 3 ? '85' : null, PAINTX = LAY && PAINTL[LAY], PROXY = !!PAINTX;
    const LIT = PROXY && !SHELFPASS && !!(CLEANL[LAY] && MASKL[LAY]);
    // the painted 55" shelf has two floating oak boards (measured on the painting): the lower one 9 cm above the niche floor
    if (PROXY && LAY === '55' && !/idpass=1/.test(QS)) { levels = [9.1, 36.2]; box(-W / 2, W / 2, 6.6, 9.1, -Dp, -1, tOak, [90, 60], 0xc8b8a8); }
    levels.slice(PROXY ? 1 : 1).forEach(y => { box(-W / 2, W / 2, y - 2.5, y, -Dp, -3, tOak, [90, 60], 0xc8b8a8);
      [-W * 0.36, W * 0.36].forEach(x => { const br = new THREE.Mesh(new THREE.BoxGeometry(0.6, 6, Dp * 0.6), fm); br.position.set(x, y - 2.5 - 3, -Dp + Dp * 0.3); br.castShadow = true; br.visible = !PROXY; g.add(br);
        const ar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, Dp * 0.8), fm); ar.position.set(x, y - 3.1, -Dp + Dp * 0.4); ar.visible = !PROXY; g.add(ar); /* the painting has its own brackets */ }); });
    const used = new Set(), items = [], wicks = []; let globe = null;
    if (V2) { const objs = VK === '55' ? V2MODS.buildShelf55(THREE, levels[0], levels[1]) : V2MODS.buildShelfLayout(THREE, VK, levels, Dp, V2OBJ && !V2ID ? o => {   // dress the models with the 55" object photo: UVs from the 55" camera while they stand at their 55" spots, then they move here
        const W5 = 121.76, H5 = W5 * 9 / 16, D5 = viewCm(W5), e5 = H5 * EYE, k5 = 2 / D5, p5 = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), q = new THREE.Vector3(); p5.position.set(0, e5, D5); p5.lookAt(0, e5, 0); p5.updateMatrixWorld();
        p5.projectionMatrix.makePerspective((-W5 / 2) * k5, (W5 / 2) * k5, (H5 - e5) * k5, (0 - e5) * k5, 2, 5000); const glowy = o.name === 'startlight' || o.name === 'candles';
        o.group.traverse(m => { if (!m.isMesh) return; m.updateMatrixWorld(true); const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), P = geo.attributes.position, uv = new Float32Array(P.count * 2);
          for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).project(p5); uv[i * 2] = (q.x + 1) / 2; uv[i * 2 + 1] = (q.y + 1) / 2; }
          geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeVertexNormals(); m.geometry = geo;
          m.material = new THREE.MeshStandardMaterial({ map: V2OBJ, roughness: o.name === 'snowglobe' || o.name === 'baubles' ? 0.15 : 0.75, metalness: 0, emissive: 0xffe2c4, emissiveMap: V2OBJ, emissiveIntensity: glowy || m.userData.glow ? 0.45 : 0.08 });
          m.castShadow = o.name !== 'candles' && !m.userData.glow; m.receiveShadow = o.name !== 'candles' && !m.userData.glow; }); } : null); g.updateMatrixWorld(true);
      const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
      pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); const v3 = new THREE.Vector3();
      objs.forEach((o, i) => { g.add(o.group); o.wicks.forEach(w => wicks.push(w)); if (o.glow) wicks.push(Object.assign(o.glow.clone(), { glow: true })); if (o.globe) globe = o.globe;
        o.group.traverse(m => { if (!m.isMesh) return; m.userData.v2 = o.name;
          if (V2ID) { m.material = new THREE.MeshBasicMaterial({ toneMapped: false, color: new THREE.Color().setHSL(i / Math.max(14, objs.length), 1, 0.5) }); return; }
          if (V2OBJ && VK === '55') { // the painted objects projected from the viewer camera onto the real meshes; the paint carries the colour, the lights the form
            m.updateMatrixWorld(true); const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), P = geo.attributes.position, uv = new Float32Array(P.count * 2);
            for (let q = 0; q < P.count; q++) { v3.fromBufferAttribute(P, q).applyMatrix4(m.matrixWorld).project(pc); uv[q * 2] = (v3.x + 1) / 2; uv[q * 2 + 1] = (v3.y + 1) / 2; }
            geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeVertexNormals(); m.geometry = geo;
            const glowy = o.name === 'startlight' || o.name === 'candles';
            m.material = new THREE.MeshStandardMaterial({ map: V2OBJ, roughness: o.name === 'snowglobe' || o.name === 'baubles' ? 0.15 : 0.75, metalness: 0, emissive: 0xffe2c4, emissiveMap: V2OBJ, emissiveIntensity: glowy || m.userData.glow ? 0.45 : 0.08 });
            m.castShadow = o.name !== 'candles' && !m.userData.glow; m.receiveShadow = o.name !== 'candles' && !m.userData.glow; } }); });
      api.v2Names = objs.map(o => o.name);
      if (V2NP) objs.forEach(o => { o.group.visible = false; });   // the niche alone (walls, shelves), for its own painting
      else if (V2PASS || V2ID) g.children.forEach(m => { if (m.isMesh && !m.userData.v2) m.visible = false; });   // objects only: no walls, shelves or lip
      if (V2NICHE && VK === '55') g.children.forEach(m => { if (!m.isMesh || m.userData.lip || m.userData.v2) return; const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), P = geo.attributes.position, uv = new Float32Array(P.count * 2);
        m.updateMatrixWorld(true); for (let q = 0; q < P.count; q++) { v3.fromBufferAttribute(P, q).applyMatrix4(m.matrixWorld).project(pc); uv[q * 2] = (v3.x + 1) / 2; uv[q * 2 + 1] = (v3.y + 1) / 2; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeVertexNormals(); m.geometry = geo; m.material = new THREE.MeshLambertMaterial({ map: V2NICHE, emissive: 0xffe2c4, emissiveMap: V2NICHE, emissiveIntensity: 0.06 }); m.receiveShadow = true; });
    }
    // ---- painted shelf (55" layout): every object is a 3D proxy at real size, standing on the boards with real contact; the whole
    // dressed niche is painted as ONE photograph from this exact camera and projected back onto the proxies, which then catch the
    // candle light, cast real shadows and carry the live flames/glow/globe snow
    if (PROXY) {
      const C = (c) => new THREE.MeshLambertMaterial({ color: c }), add = (geo, col, x, y, z, name, rx, ry, rz) => { const m = new THREE.Mesh(geo, C(col)); m.position.set(x, y, z); if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz; m.castShadow = m.receiveShadow = true; m.userData.obj = name; g.add(m); return m; };
      const prism = (w, h, d) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.lineTo(-w / 2, 0); const ge = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); ge.translate(0, 0, -d / 2); return ge; };
      const cyl = (r, h, n) => new THREE.CylinderGeometry(r, r, h, n || 24), Bx = (w, h, d) => new THREE.BoxGeometry(w, h, d), sph = (r) => new THREE.SphereGeometry(r, 24, 16);
      const y0 = levels[0], y1 = levels[1];
      // generic proxies (real cm) for the layouts painted from a placement list: [name, x, z, shelf index]
      const R = {
        nutcracker: (x, y, z) => { add(cyl(4.5, 1.5), 0x1d3d24, x, y + 0.75, z, 'nutcracker'); add(cyl(3.1, 15), 0xb0262a, x, y + 9, z, 'nutcracker'); add(sph(3), 0xe8c8a8, x, y + 19.5, z, 'nutcracker'); add(cyl(2.8, 6), 0x151515, x, y + 24.5, z, 'nutcracker'); },
        candles: (x, y, z) => [[0, 0, 15], [7.5, -4, 12], [4.5, 4.5, 9]].forEach(c => { add(cyl(3.75, c[2]), 0xf1ead8, x + c[0], y + c[2] / 2, z + c[1], 'candles'); wicks.push(new THREE.Vector3(x + c[0], y + c[2] + 0.4, z + c[1])); }),
        house: (x, y, z) => { add(Bx(18, 11, 13), 0x9a5a2e, x, y + 5.5, z, 'gingerbread'); add(prism(14.5, 7, 20), 0xf3efe6, x, y + 11, z, 'gingerbread', 0, Math.PI / 2); },
        globe: (x, y, z) => { add(cyl(5.2, 4), 0x4a2e1e, x, y + 2, z, 'snowglobe'); add(sph(5.5), 0xcfe0ee, x, y + 9.2, z, 'snowglobe'); },
        lantern: (x, y, z) => { add(Bx(10, 14, 10), 0x1c1c1c, x, y + 7, z, 'lantern'); add(new THREE.ConeGeometry(7, 4, 4), 0x1c1c1c, x, y + 16, z, 'lantern', 0, Math.PI / 4); add(new THREE.TorusGeometry(2.8, 0.4, 8, 20), 0x1c1c1c, x, y + 20.5, z, 'lantern'); add(cyl(2.9, 6), 0xf1ead8, x, y + 4, z, 'lantern'); wicks.push(new THREE.Vector3(x, y + 7.4, z)); },
        minitree: (x, y, z) => { add(cyl(4, 5), 0xa02020, x, y + 2.5, z, 'minitree'); add(new THREE.ConeGeometry(7, 14, 20), 0x2f5a32, x, y + 12, z, 'minitree'); },
        whitetree: (x, y, z) => { add(cyl(3.5, 3), 0xd8d0c4, x, y + 1.5, z, 'whitetree'); add(new THREE.ConeGeometry(6, 15, 20), 0xeef0ee, x, y + 10.5, z, 'whitetree'); },
        baubles: (x, y, z) => [[0, 0], [5.5, 1.5], [9, -2]].forEach((b, i) => add(sph(3), [0xb3242a, 0xc9a24a, 0x2c6b4a][i], x + b[0], y + 3, z + b[1], 'baubles')),
        sprigs: (x, y, z) => { const m = add(sph(1), 0x3e6b38, x, y + 1.6, z, 'sprigs'); m.scale.set(12, 1.6, 3.2); },
        gifts: (x, y, z) => { add(Bx(14, 7, 12), 0xb9935f, x, y + 3.5, z, 'gifts'); add(Bx(12, 6, 10), 0xa8212a, x, y + 10, z, 'gifts'); add(Bx(9, 5, 8), 0xc4a26b, x, y + 15.5, z, 'gifts'); },
        sled: (x, y, z) => { [-4, 4].forEach(dz => { add(Bx(24, 1.2, 1), 0xa61e22, x, y + 0.6, z + dz, 'sled'); [-7, 7].forEach(dx => add(Bx(1, 3, 1), 0xa61e22, x + dx, y + 2.5, z + dz, 'sled')); }); add(Bx(20, 1.4, 10), 0xc9a06a, x, y + 4.7, z, 'sled'); add(Bx(8, 7, 7), 0xc29a62, x + 1, y + 8.9, z, 'sled'); },
        cookies: (x, y, z) => { add(cyl(9, 1), 0xf2efe8, x, y + 0.5, z, 'cookies'); [-3, 0, 3].forEach(dx => add(Bx(4, 6, 0.9), 0x9b5a2a, x + dx, y + 3.8, z, 'cookies', -0.35)); },
        church: (x, y, z) => { add(Bx(10, 10, 9), 0xeeeae2, x, y + 5, z, 'church'); add(prism(11, 5, 10.5), 0xdfe6ee, x, y + 10, z, 'church'); add(Bx(3.2, 7, 3.2), 0xeeeae2, x, y + 17, z + 3.5, 'church'); add(new THREE.ConeGeometry(2.6, 4, 4), 0x8e9aa8, x, y + 22.5, z + 3.5, 'church', 0, Math.PI / 4); },
        star: (x, y, z) => { add(Bx(9, 2, 6), 0xb58a5a, x, y + 1, z, 'startlight'); add(cyl(0.6, 9, 8), 0xb58a5a, x, y + 6.5, z, 'startlight'); const st = add(new THREE.IcosahedronGeometry(8.5, 0), 0xfff1d6, x, y + 19, z, 'startlight'); st.scale.z = 0.45; wicks.push(Object.assign(new THREE.Vector3(x, y + 19, z + 2), { glow: true })); },
        angel: (x, y, z) => { add(new THREE.ConeGeometry(4.5, 12, 24), 0xeee3cc, x, y + 6, z, 'angel'); add(sph(2.2), 0xe8d2b4, x, y + 13.6, z, 'angel'); [-1, 1].forEach(sg => add(Bx(5, 8, 0.6), 0xc9a24a, x + sg * 3.2, y + 9, z - 1.5, 'angel', 0, sg * 0.5)); },
        pyramid: (x, y, z) => { add(cyl(7, 1.5, 6), 0xd9b98a, x, y + 0.75, z, 'pyramid'); add(cyl(5, 1, 6), 0xd9b98a, x, y + 10, z, 'pyramid'); add(cyl(0.5, 22, 8), 0xb58a5a, x, y + 12, z, 'pyramid'); [0, 1, 2, 3].forEach(i => add(cyl(0.4, 9, 6), 0xb58a5a, x + 6 * Math.cos(i * 1.57), y + 5.5, z + 6 * Math.sin(i * 1.57), 'pyramid')); const r = add(Bx(18, 0.4, 3), 0xd9b98a, x, y + 23.5, z, 'pyramid'); r.rotation.y = 0.5; },
        reindeer: (x, y, z) => { const b = add(Bx(9, 4, 3), 0x9a6a3a, x, y + 7, z, 'reindeer'); [-3.5, 3.5].forEach(dx => add(Bx(1, 5, 1), 0x9a6a3a, x + dx, y + 2.5, z, 'reindeer')); add(Bx(2, 5, 2), 0x9a6a3a, x + 4.5, y + 10, z, 'reindeer'); },
        wreath: (x, y, z) => { add(new THREE.TorusGeometry(17, 4.5, 12, 40), 0x3a5e36, x, y, z, 'wreath'); add(Bx(9, 6, 2), 0xb0262a, x, y - 16, z + 3, 'wreath'); },
        rosemary: (x, y, z) => { add(cyl(4.5, 7), 0xc8b8a0, x, y + 3.5, z, 'rosemary'); add(new THREE.ConeGeometry(5, 17, 16), 0x4d6b48, x, y + 15.5, z, 'rosemary'); }
      };
      const LIST = {
        '43': [['nutcracker', -38, -22, 0], ['candles', -22, -9, 0], ['house', -2, -19, 0], ['sprigs', -3, -4, 0], ['globe', 14, -8, 0], ['lantern', 27, -16, 0], ['minitree', 41, -22, 0], ['baubles', 33, -4, 0], ['wreath', 4, -27, 'w']],
        '85': [['gifts', -78, -18, 2], ['sled', -52, -11, 2], ['cookies', -26, -6, 2], ['church', -5, -22, 2], ['star', 20, -18, 2], ['whitetree', 42, -22, 2], ['angel', 62, -12, 2], ['reindeer', 80, -10, 2],
          ['pyramid', -72, -18, 1], ['rosemary', -46, -22, 1], ['globe', -26, -8, 1], ['house', -2, -19, 1], ['sprigs', 20, -4, 1], ['minitree', 40, -22, 1], ['baubles', 56, -5, 1], ['lantern', 78, -15, 1],
          ['nutcracker', -80, -22, 0], ['candles', -58, -9, 0], ['sprigs', -30, -4, 0], ['gifts', -10, -20, 0], ['lantern', 14, -15, 0], ['church', 36, -22, 0], ['candles', 60, -9, 0], ['minitree', 80, -22, 0]]
      }[LAY];
      if (LIST) { LIST.forEach((o, li) => { const c0 = g.children.length; if (o[3] === 'w') R[o[0]](o[1], H * 0.66, o[2]); else if (o[3] < levels.length) R[o[0]](o[1], levels[o[3]], o[2]); for (let q = c0; q < g.children.length; q++) if (g.children[q].userData.obj) g.children[q].userData.obj += '#' + li; }); api.proxyNames = LIST.map(o => o[0]); 
      // live effects sit exactly on the painted objects: wick tips, globe and star centre measured on the registered painting (px of the 3840 frame)
      if (!SHELFPASS) { const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
        pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); pc.projectionMatrixInverse.copy(pc.projectionMatrix).invert();
        const at = (sx, sy, z) => { const p = new THREE.Vector3(sx / 1920 - 1, 1 - sy / 1080, 0.5).unproject(pc), d = p.sub(pc.position), t = (z - pc.position.z) / d.z; return pc.position.clone().add(d.multiplyScalar(t)); };
        const M = PAINT['paint' + LAY + 'fx'] || {}; wicks.length = 0; (M.wicks || []).forEach(w => wicks.push(at(w[0], w[1], w[2])));
        (M.glow || []).forEach(w => wicks.push(Object.assign(at(w[0], w[1], w[2]), { glow: true })));
        if (M.globe) { const c = at(M.globe[0], M.globe[1], M.globe[3]), e = at(M.globe[0] + M.globe[2], M.globe[1], M.globe[3]); globe = { x: c.x, y: c.y, r: e.x - c.x, z: c.z + 0.5 }; } }
      }
      else if (LAY === '27') {
        // 27" shadow box, 20 cm deep, one row: nutcracker at the back left, two pillar candles well clear of everything, gingerbread house,
        // snow globe in front of a small bottle-brush tree, baubles and a little swag in front
        add(cyl(4, 1.4), 0x1d3d24, -21, y0 + 0.7, -14, 'nutcracker'); add(cyl(2.9, 14), 0xb0262a, -21, y0 + 8.4, -14, 'nutcracker'); add(sph(2.7), 0xe8c8a8, -21, y0 + 17.9, -14, 'nutcracker'); add(cyl(2.5, 5.5), 0x151515, -21, y0 + 22.4, -14, 'nutcracker');
        [[-8, -7, 12], [-1.5, -4, 8]].forEach(c => { add(cyl(3.75, c[2]), 0xf1ead8, c[0], y0 + c[2] / 2, c[1], 'candles'); wicks.push(new THREE.Vector3(c[0], y0 + c[2] + 0.4, c[1])); });
        add(Bx(13, 8, 10), 0x9a5a2e, 11, y0 + 4, -13, 'gingerbread'); add(prism(10.5, 5, 14.5), 0xf3efe6, 11, y0 + 8, -13, 'gingerbread', 0, Math.PI / 2);
        add(cyl(4, 6), 0xa02020, 23, y0 + 3, -16, 'minitree'); add(new THREE.ConeGeometry(5.5, 12, 20), 0x2f5a32, 23, y0 + 12, -16, 'minitree');
        add(cyl(4.4, 3.2), 0x4a2e1e, 21, y0 + 1.6, -6, 'snowglobe'); add(sph(4.6), 0xcfe0ee, 21, y0 + 7.6, -6, 'snowglobe'); globe = { x: 21, y: y0 + 7.6, r: 4.3, z: -1.4 };
        [[4, -3], [8, -2.2]].forEach((b, i) => add(sph(2.6), [0xb3242a, 0xc9a24a][i], b[0], y0 + 2.6, b[1], 'baubles'));
        api.proxyNames = ['nutcracker', 'candles', 'gingerbread', 'minitree', 'snowglobe', 'baubles'];
      // live effects sit exactly on the painted objects: wick tips, globe and star centre measured on the registered painting (px of the 3840 frame)
      if (!SHELFPASS) { const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
        pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); pc.projectionMatrixInverse.copy(pc.projectionMatrix).invert();
        const at = (sx, sy, z) => { const p = new THREE.Vector3(sx / 1920 - 1, 1 - sy / 1080, 0.5).unproject(pc), d = p.sub(pc.position), t = (z - pc.position.z) / d.z; return pc.position.clone().add(d.multiplyScalar(t)); };
        const M = PAINT.paint27fx || {}; wicks.length = 0; (M.wicks || []).forEach(w => wicks.push(at(w[0], w[1], w[2])));
        (M.glow || []).forEach(w => wicks.push(Object.assign(at(w[0], w[1], w[2]), { glow: true })));
        if (M.globe) { const c = at(M.globe[0], M.globe[1], M.globe[3]), e = at(M.globe[0] + M.globe[2], M.globe[1], M.globe[3]); globe = { x: c.x, y: c.y, r: e.x - c.x, z: c.z + 0.5 }; } }
      } else {
      // bottom shelf
      add(cyl(4.5, 1.5), 0x1d3d24, -52, y0 + 0.75, -22, 'nutcracker'); add(cyl(3.1, 15), 0xb0262a, -52, y0 + 9, -22, 'nutcracker'); add(sph(3), 0xe8c8a8, -52, y0 + 19.5, -22, 'nutcracker'); add(cyl(2.8, 6), 0x151515, -52, y0 + 24.5, -22, 'nutcracker');
      [[-34, -9, 15], [-26.5, -13, 12], [-29.5, -4.5, 9]].forEach(c => { add(cyl(3.75, c[2]), 0xf1ead8, c[0], y0 + c[2] / 2, c[1], 'candles'); wicks.push(new THREE.Vector3(c[0], y0 + c[2] + 0.4, c[1])); });
      add(Bx(18, 11, 13), 0x9a5a2e, -10, y0 + 5.5, -19, 'gingerbread'); add(prism(14.5, 7, 20), 0xf3efe6, -10, y0 + 11, -19, 'gingerbread', 0, Math.PI / 2);
      add(cyl(5.2, 4), 0x4a2e1e, 10, y0 + 2, -9, 'snowglobe'); add(sph(5.5), 0xcfe0ee, 10, y0 + 9.2, -9, 'snowglobe'); globe = { x: 10, y: y0 + 9.2, r: 5.2, z: -9 + 5.5 };
      add(Bx(10, 14, 10), 0x1c1c1c, 28, y0 + 7, -15, 'lantern'); add(new THREE.ConeGeometry(7, 4, 4), 0x1c1c1c, 28, y0 + 16, -15, 'lantern', 0, Math.PI / 4); add(new THREE.TorusGeometry(2.8, 0.4, 8, 20), 0x1c1c1c, 28, y0 + 20.5, -15, 'lantern');
      add(cyl(2.9, 6), 0xf1ead8, 28, y0 + 4, -15, 'lantern'); wicks.push(new THREE.Vector3(28, y0 + 7.4, -15));
      add(cyl(4, 5), 0xa02020, 50, y0 + 2.5, -22, 'minitree'); add(new THREE.ConeGeometry(7, 14, 20), 0x2f5a32, 50, y0 + 12, -22, 'minitree');
      { const s = add(sph(1), 0x3e6b38, -2, y0 + 1.6, -4.5, 'sprigs'); s.scale.set(12, 1.6, 3.2); }
      [[38, -5], [43.5, -3.5], [47, -7]].forEach((b, i) => add(sph(3), [0xb3242a, 0xc9a24a, 0x2c6b4a][i], b[0], y0 + 3, b[1], 'baubles'));
      // top shelf
      add(Bx(14, 7, 12), 0xb9935f, -50, y1 + 3.5, -18, 'gifts'); add(Bx(12, 6, 10), 0xa8212a, -50, y1 + 10, -18, 'gifts'); add(Bx(9, 5, 8), 0xc4a26b, -50, y1 + 15.5, -18, 'gifts');
      // sled: two runners resting on the board, slats on short legs, a small present tied on top
      [-4, 4].forEach(dz => { add(Bx(24, 1.2, 1), 0xa61e22, -27, y1 + 0.6, -11 + dz, 'sled'); add(new THREE.TorusGeometry(2.4, 0.5, 8, 16, Math.PI), 0xa61e22, -27 - 12, y1 + 2.6, -11 + dz, 'sled', 0, 0, Math.PI / 2);
        [-7, 7].forEach(dx => add(Bx(1, 3, 1), 0xa61e22, -27 + dx, y1 + 2.5, -11 + dz, 'sled')); });
      add(Bx(20, 1.4, 10), 0xc9a06a, -27, y1 + 4.7, -11, 'sled'); add(Bx(8, 7, 7), 0xc29a62, -26, y1 + 8.9, -11, 'sled');
      add(cyl(9, 1), 0xf2efe8, -6, y1 + 0.5, -6, 'cookies'); [[-9, -6.5, 0.2], [-6, -5.5, -0.1], [-3, -6.8, 0.15]].forEach(c => add(Bx(4, 6, 0.9), 0x9b5a2a, c[0], y1 + 3.8, c[1], 'cookies', -0.35, c[2]));
      add(Bx(10, 10, 9), 0xeeeae2, 12, y1 + 5, -22, 'church'); add(prism(11, 5, 10.5), 0xdfe6ee, 12, y1 + 10, -22, 'church'); add(Bx(3.2, 7, 3.2), 0xeeeae2, 12, y1 + 17, -18.5, 'church'); add(new THREE.ConeGeometry(2.6, 4, 4), 0x8e9aa8, 12, y1 + 22.5, -18.5, 'church', 0, Math.PI / 4);
      add(Bx(9, 2, 6), 0xb58a5a, 33, y1 + 1, -18, 'startlight'); add(cyl(0.6, 9, 8), 0xb58a5a, 33, y1 + 6.5, -18, 'startlight'); { const st = add(new THREE.IcosahedronGeometry(8.5, 0), 0xfff1d6, 33, y1 + 19, -18, 'startlight'); st.scale.z = 0.45; } wicks.push(Object.assign(new THREE.Vector3(33, y1 + 19, -16), { glow: true }));
      add(new THREE.ConeGeometry(4.5, 12, 24), 0xeee3cc, 52, y1 + 6, -12, 'angel'); add(sph(2.2), 0xe8d2b4, 52, y1 + 13.6, -12, 'angel'); [-1, 1].forEach(s => add(Bx(5, 8, 0.6), 0xc9a24a, 52 + s * 3.2, y1 + 9, -13.5, 'angel', 0, s * 0.5));
      // live effects sit exactly on the painted objects: wick tips, globe and star centre measured on the registered painting (px of the 3840 frame)
      if (!SHELFPASS) { const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
        pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); pc.projectionMatrixInverse.copy(pc.projectionMatrix).invert();
        const at = (sx, sy, z) => { const p = new THREE.Vector3(sx / 1920 - 1, 1 - sy / 1080, 0.5).unproject(pc), d = p.sub(pc.position), t = (z - pc.position.z) / d.z; return pc.position.clone().add(d.multiplyScalar(t)); };
        const M = PAINT.paint55fx || {}; wicks.length = 0; (M.wicks || []).forEach(w => wicks.push(at(w[0], w[1], w[2])));
        (M.glow || []).forEach(w => wicks.push(Object.assign(at(w[0], w[1], w[2]), { glow: true })));
        if (M.globe) { const c = at(M.globe[0], M.globe[1], M.globe[3]), e = at(M.globe[0] + M.globe[2], M.globe[1], M.globe[3]); globe = { x: c.x, y: c.y, r: e.x - c.x, z: c.z + 0.5 }; } }
      api.proxyNames = ['nutcracker', 'candles', 'gingerbread', 'snowglobe', 'lantern', 'minitree', 'sprigs', 'baubles', 'gifts', 'sled', 'cookies', 'church', 'startlight', 'angel'];
      }
    }
    // pack the rows: unique objects, tall ones at the back, short ones in front, overlapping in depth like a real shelf
    const want = W - 2 * lw - 4, rowsIn = levels.map((y, li) => ({ y, clear: (li + 1 < levels.length ? levels[li + 1] - 2.5 : H - lw) - y, list: [], width: 0 }));
    // deal the objects out round-robin, so every shelf gets its share (the bottom one first), each object at most once
    let ri = 0;
    if (!PROXY && !V2) for (const n of POOL) { if (used.has(n) || !O[n] || !tex[n] || tex[n].userData.missing) continue; const S0 = sz(n, O[n].asp), open = O[n].wicks && n !== 'lantern';
      for (let k = 0; k < rowsIn.length; k++) { const r = rowsIn[(ri + k) % rowsIn.length]; if (S0.h + (open ? FLAME_CLEAR : 3) > r.clear || r.width + S0.w * 0.8 > want) continue;
        r.list.push({ n, w: S0.w, h: S0.h }); r.width += S0.w * 0.8; used.add(n); ri = (ri + k + 1) % rowsIn.length; break; } }
    if (!PROXY && !V2) rowsIn.forEach(r => { const y = r.y, row = r.list; if (!row.length) return;
      // open flames and the snow globe stand in front (their live overlays must never sit on top of another object); the rest alternate
      const pinned = o => (O[o.n].wicks && o.n !== 'lantern') || o.n === 'snowglobe'; let alt = 0;
      const front = row.filter(o => pinned(o) || (!pinned(o) && (alt++ % 2 === 1))), back = row.filter(o => front.indexOf(o) < 0).sort((a, b) => b.h - a.h);
      const lay = (list, z0, z1) => { const tot = list.reduce((s, o) => s + o.w, 0), gap = list.length > 1 ? Math.max(z0 > -Dp * 0.5 ? 1.5 : -0.25 * tot / list.length, (want - tot) / (list.length)) : 0; let x = -want / 2 + gap / 2;
        // alternate tall/short so the silhouette steps like a styled shelf
        list.forEach((o, i) => { o.x = x + o.w / 2; x += o.w + gap; o.z = z0 + (z1 - z0) * ((i * 37) % 10) / 10; }); };
      lay(back, -Dp * 0.78, -Dp * 0.62); lay(front, -Dp * 0.38, -Dp * 0.18);
      // keep front objects from fully hiding back ones: shift the front row by half a slot
      back.concat(front).forEach(o => items.push(Object.assign(o, { y }))); });
    // flame safety: around every open flame a volume 16 cm up, 6 cm to each side and 6 cm in depth must stay empty, and nothing may
    // stand in front of a flame on screen; offending objects are taken off the shelf (candles stay)
    const flameVol = (o) => { const meta = O[o.n]; if (!meta || !meta.wicks || o.n === 'lantern') return []; return meta.wicks.map(p => { const wx = o.x - o.w / 2 + p[0] * o.w, wy = o.y + o.h * (1 - p[1]); return { x0: wx - 6, x1: wx + 6, y0: wy, y1: wy + 16, z0: o.z - 6, z1: o.z + 6, wx, wy, z: o.z, owner: o }; }); };
    const hits = (o, v) => o !== v.owner && o.x + o.w / 2 > v.x0 && o.x - o.w / 2 < v.x1 && o.y + o.h > v.y0 - 4 && o.y < v.y1 && ((o.z > v.z0 && o.z < v.z1) || (o.z > v.z && o.y + o.h > v.wy - 4));
    for (let pass = 0; pass < 3; pass++) { const vols = [].concat(...items.map(flameVol)); for (let i = items.length - 1; i >= 0; i--) { const o = items[i]; if (flameVol(o).length) continue; if (vols.some(v => hits(o, v))) items.splice(i, 1); } }
    api.flameCheck = () => { const vols = [].concat(...items.map(flameVol)); const bad = []; items.forEach(o => vols.forEach(v => { if (hits(o, v)) bad.push(o.n + ' in the flame volume of ' + v.owner.n); })); return bad; };
    items.forEach(o => { const meta = O[o.n], t = tex[o.n];
      const mat = new THREE.MeshLambertMaterial({ map: soft(t), normalMap: nrm[o.n] || null, transparent: true, premultipliedAlpha: true, alphaTest: 0.01, depthWrite: false, side: THREE.DoubleSide });
      if (meta.glow) { mat.emissive = new THREE.Color(0xffd9a0); mat.emissiveMap = t; mat.emissiveIntensity = 0.35; }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), mat); m.userData.scale = { name: o.n, w: o.w, h: o.h };
      m.position.set(o.x, o.y + o.h / 2, o.z); m.castShadow = !meta.wicks; m.receiveShadow = true; m.renderOrder = 10 + Math.round(-o.z); // a candle never shadows its neighbours with its own wax card
      m.customDistanceMaterial = new THREE.MeshDistanceMaterial({ map: t, alphaTest: 0.5 }); m.customDepthMaterial = new THREE.MeshDepthMaterial({ map: t, alphaTest: 0.5 }); g.add(m);
      // soft contact shadow where it stands
      const cs = new THREE.Mesh(new THREE.PlaneGeometry(o.w * 0.95, Math.min(8, o.w * 0.35)), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 })); cs.rotation.x = -Math.PI / 2; cs.position.set(o.x, o.y + 0.05, o.z); cs.renderOrder = 2; g.add(cs);
      if (meta.wicks) meta.wicks.forEach(p => wicks.push(new THREE.Vector3(o.x - o.w / 2 + p[0] * o.w, o.y + o.h * (1 - p[1]) + 0.3, o.z + 0.3)));
      if (meta.glow) wicks.push(Object.assign(new THREE.Vector3(o.x, o.y + o.h * 0.55, o.z + 2), { glow: true }));
      if (o.n === 'snowglobe' && meta.globe && !globe) globe = { x: o.x - o.w / 2 + meta.globe[0] * o.w, y: o.y + o.h * (1 - meta.globe[1]), r: meta.globe[2] * o.w, z: o.z + 0.5 }; });
    // candle light: warm, decay 2 (falls off fast), shadows from up to three of them
    let sh = 0; const lights = wicks.map(p => { const l = new THREE.PointLight(p.glow ? 0xffc080 : 0xffb066, 1, 0, 2); l.position.copy(p).add(new THREE.Vector3(0, p.glow ? 0 : 1.2, 1.2)); l.userData.glow = !!p.glow;
      if (!p.glow && sh < (LIT ? 4 : 3)) { sh++; l.castShadow = true; l.shadow.mapSize.set(LIT ? 1024 : 512, LIT ? 1024 : 512); l.shadow.radius = LIT ? 9 : 6; l.shadow.bias = -0.003; l.shadow.normalBias = LIT ? 1.2 : 0; l.shadow.camera.near = 0.5; l.shadow.camera.far = 300; } scene.add(l); return l; });
    bounce.position.set(0, H * 0.45, 140);
    if (PROXY) { const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
      pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); g.updateMatrixWorld(true); const v3 = new THREE.Vector3();
      // each object's screen rectangle (960x540 px) and depth, from its proxy: used to cut the object layer out of the painting
      { const rects = {}; g.children.forEach(m => { const n = m.userData.obj; if (!n) return; const bb = new THREE.Box3().setFromObject(m); const r = rects[n] || (rects[n] = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, z0: 1e9, z1: -1e9 });
          [bb.min.x, bb.max.x].forEach(x => [bb.min.y, bb.max.y].forEach(y => [bb.min.z, bb.max.z].forEach(z => { v3.set(x, y, z).project(pc); const px = (v3.x + 1) / 2 * 960, py = (1 - v3.y) / 2 * 540; r.x0 = Math.min(r.x0, px); r.x1 = Math.max(r.x1, px); r.y0 = Math.min(r.y0, py); r.y1 = Math.max(r.y1, py); r.z0 = Math.min(r.z0, z); r.z1 = Math.max(r.z1, z); }))); });
        api.proxyRects = rects; }
      const IDP = /idpass=1/.test(QS), IDN = api.proxyNames || [];
      g.children.forEach(m => { if (!m.isMesh) return; if (SHELFPASS && IDP) { const i = m.userData.obj ? IDN.indexOf(m.userData.obj.split('#')[0]) : -1; m.material = new THREE.MeshBasicMaterial({ toneMapped: false, color: i < 0 ? 0x000000 : new THREE.Color().setHSL(i / 14, 1, 0.5) }); return; }
        if (m.userData.lip) return; if (SHELFPASS && /empty=1/.test(QS) && m.userData.obj) { m.visible = false; return; } if (SHELFPASS) { if (!m.userData.obj && m.material.map) { m.material = new THREE.MeshLambertMaterial({ map: m.material.map, color: m.material.color }); } return; }
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), P = geo.attributes.position, uv = new Float32Array(P.count * 2);
        for (let i = 0; i < P.count; i++) { v3.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).project(pc); uv[i * 2] = (v3.x + 1) / 2; uv[i * 2 + 1] = (v3.y + 1) / 2; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeVertexNormals(); m.geometry = geo;
        // proxies whose painted silhouette differs from the primitive would show their edges under the candle light: they stay invisible
        // (layout, contact and measurements only); the painting lives on the niche surfaces, lit by the candles
        if (m.userData.obj) { m.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); m.castShadow = m.receiveShadow = false; return; }
        const plate = CLEANL[LAY] && MASKL[LAY] ? CLEANL[LAY] : PAINTX; m.castShadow = false; m.receiveShadow = true;
        m.material = new THREE.MeshLambertMaterial({ map: plate, emissive: 0xffe2c4, emissiveMap: plate, emissiveIntensity: LIT ? 0.12 : 0.42 }); });
      // ---- the objects as relief meshes: each object's pixels (painting minus clean plate), owned by the nearest proxy whose screen
      // rectangle contains them, lifted towards the viewer by a rounded inflation so candle light shades them and they cast real shadows
      if (LIT && api.proxyRects) { const MK = MASKL[LAY], rects = api.proxyRects, names = Object.keys(rects).sort((a, b) => rects[b].z1 - rects[a].z1); // nearest first
        pc.projectionMatrixInverse.copy(pc.projectionMatrix).invert();
        const owner = new Int16Array(960 * 540).fill(-1);
        names.forEach((n, i) => { const r = rects[n]; for (let y = Math.max(0, r.y0 - 4 | 0); y < Math.min(540, r.y1 + 4); y++) for (let x = Math.max(0, r.x0 - 4 | 0); x < Math.min(960, r.x1 + 4); x++) { const k2 = y * 960 + x; if (owner[k2] < 0 && MK[k2 * 4] > 127) owner[k2] = i; } });
        const unproj = (px, py, z) => { const p = new THREE.Vector3(px / 480 - 1, 1 - py / 270, 0.5).unproject(pc), d = p.sub(pc.position), t = (z - pc.position.z) / d.z; return pc.position.clone().add(d.multiplyScalar(t)); };
        names.forEach((n, i) => { const r = rects[n], x0 = Math.max(0, Math.floor(r.x0 - 4)), x1 = Math.min(959, Math.ceil(r.x1 + 4)), y0 = Math.max(0, Math.floor(r.y0 - 4)), y1 = Math.min(539, Math.ceil(r.y1 + 4)), st = 3;
          const nx = Math.max(2, Math.ceil((x1 - x0) / st) + 1), ny = Math.max(2, Math.ceil((y1 - y0) / st) + 1), zc = (r.z0 + r.z1) / 2, thick = /^candles/.test(n) ? 0.6 : Math.min(4, (r.z1 - r.z0) * 0.35 + 1); // wax pillars stay almost flat: no false light edge
          const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), idx = [];
          for (let j = 0; j < ny; j++) for (let k3 = 0; k3 < nx; k3++) { const px = Math.min(x1, x0 + k3 * st), py = Math.min(y1, y0 + j * st), q = (py | 0) * 960 + (px | 0), inf = owner[q] === i ? MK[q * 4 + 1] / 255 : 0;
            const P3 = unproj(px, py, zc + inf * thick), o = (j * nx + k3); pos[o * 3] = P3.x; pos[o * 3 + 1] = P3.y; pos[o * 3 + 2] = P3.z; uv[o * 2] = px / 960; uv[o * 2 + 1] = 1 - py / 540; }
          for (let j = 0; j < ny - 1; j++) for (let k3 = 0; k3 < nx - 1; k3++) { const a = j * nx + k3, b = a + 1, c2 = a + nx, d2 = c2 + 1; idx.push(a, c2, b, b, c2, d2); }
          const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
          const am = document.createElement('canvas'); am.width = 960; am.height = 540; const ax = am.getContext('2d'), id = ax.createImageData(960, 540);
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = y * 960 + x; if (owner[q] === i) { id.data[q * 4] = id.data[q * 4 + 1] = id.data[q * 4 + 2] = 255; } id.data[q * 4 + 3] = 255; }
          ax.putImageData(id, 0, 0); const at = new THREE.CanvasTexture(am);
          const mm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: PAINTX, alphaMap: at, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffe2c4, emissiveMap: PAINTX, emissiveIntensity: /^startlight/.test(n) ? 0.55 : /^candles/.test(n) ? 0.38 : /^lantern/.test(n) ? 0.45 : 0.16 })); // wax glows from its own flame
          mm.castShadow = !/^(candles|lantern)/.test(n); mm.receiveShadow = !/^(candles|lantern)/.test(n); /* a flame never shadows its own candle */ mm.customDistanceMaterial = new THREE.MeshDistanceMaterial({ alphaMap: at, alphaTest: 0.5 }); mm.userData.relief = n; g.add(mm); }); } // the photo itself carries a dim base exposure; the candles add their warm, flickering glow on top
      if (SHELFPASS) { lights.forEach(l => { l.intensity = 0; l.castShadow = false; }); bounce.intensity = 0; } }
    let BEAUTYM = null; const RELIGHT = !/relight=0/.test(QS), RLU = { live: { value: null }, stat: { value: null }, res: { value: new THREE.Vector2(1, 1) } };
    // relit photo: colour = photo x L(t) / L0, where L0 is our 3D lighting in the state the photo was painted from and L(t) the live lighting (each flame flickering and moving, real shadow maps); both rendered as plain irradiance each frame
    const relightMat = mat => { mat.onBeforeCompile = s => { Object.assign(s.uniforms, { uLive: RLU.live, uStat: RLU.stat, uRes: RLU.res });
      s.fragmentShader = 'uniform sampler2D uLive; uniform sampler2D uStat; uniform vec2 uRes;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 su = gl_FragCoord.xy / uRes; vec3 la = texture2D(uLive, su).rgb, lb = texture2D(uStat, su).rgb; diffuseColor.rgb *= clamp((la + 0.003) / (lb + 0.003), 0.35, 2.5); }'); }; mat.needsUpdate = true; };
    if (V2 && V2BEAUTY) { // ultra-real pass: the lit 3D frame re-photographed by the image model, registered back to it, projected from the viewer camera onto every surface (light and shadow baked in)
      const pc = new THREE.PerspectiveCamera(30, 16 / 9, 2, 5000), Dp0 = viewCm(W), e0 = H * EYE, k = 2 / Dp0; pc.position.set(0, e0, Dp0); pc.lookAt(0, e0, 0); pc.updateMatrixWorld();
      pc.projectionMatrix.makePerspective((-W / 2) * k, (W / 2) * k, (H - e0) * k, (0 - e0) * k, 2, 5000); const v3 = new THREE.Vector3(); g.updateMatrixWorld(true);
      BEAUTYM = new THREE.MeshBasicMaterial({ map: V2BEAUTY, toneMapped: false }); const BW = V2BEAUTYW ? new THREE.MeshBasicMaterial({ map: V2BEAUTYW, toneMapped: false }) : BEAUTYM; BW.color = BEAUTYM.color; const BEAUTYC = BEAUTYM.clone(); BEAUTYC.color = BEAUTYM.color;   /* candle wax glows from inside: not relit (the light sits on its own top) */   // walls and boards: the same photo with the objects removed, so nothing doubles when seen from the side
      g.traverse(m => { if (!m.isMesh || m.userData.lip || !m.visible) return; const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), P = geo.attributes.position, uv = new Float32Array(P.count * 2);
        for (let q = 0; q < P.count; q++) { v3.fromBufferAttribute(P, q).applyMatrix4(m.matrixWorld).project(pc); uv[q * 2] = (v3.x + 1) / 2; uv[q * 2 + 1] = (v3.y + 1) / 2; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); m.geometry = geo; m.material = m.userData.v2 ? (RELIGHT && (m.userData.v2 === 'candles' || m.userData.glow) ? BEAUTYC : BEAUTYM) : BW; if (!RELIGHT) { m.castShadow = false; m.receiveShadow = false; } else if (!m.userData.v2) m.receiveShadow = true; });
      if (RELIGHT) { relightMat(BEAUTYM); if (BW !== BEAUTYM) relightMat(BW); } else lights.forEach(L => { L.castShadow = false; }); }
    if (SHFLAT && PAINTX && PAINTX !== true) { g.children.forEach(m => { if (!m.userData.lip) m.visible = false; }); lights.forEach(L => { L.visible = false; });   // one flat picture on the glass
      const fp = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: PAINTX, toneMapped: false })); fp.position.set(0, H / 2, 0.01); g.add(fp); wicks.length = 0; globe = null; }
    scene.add(g); built = { group: g, lights, wicks: wicks.filter(w => !w.glow), painted: PROXY && !SHELFPASS, lit: LIT || (V2 && !!V2OBJ), levels, beauty: BEAUTYM, relight: RELIGHT && BEAUTYM ? RLU : null }; api.wicks = built.wicks; api.globe = globe;
    api.frameProfile = { W, lip: lw, kind, shelves, depth: Dp };
    api.layout = { H, shelf: levels[1] || null, levels, items: items.map(o => ({ name: o.n, y0: o.y, y1: o.y + o.h, x0: o.x - o.w / 2, x1: o.x + o.w / 2, open: !!O[o.n].wicks && o.n !== 'lantern' })) };
  }
  function project(ex, eyy) { const PD = VIEWOV ? VIEWOV.d : Dv; if (VIEWOV) { ex = VIEWOV.x; eyy = VIEWOV.y; } cam.position.set(ex, eyy, PD); cam.lookAt(ex, eyy, 0); cam.updateMatrixWorld(); const n = 2, k = n / PD;
    cam.projectionMatrix.makePerspective((-Wc / 2 - ex) * k, (Wc / 2 - ex) * k, (Hc - eyy) * k, (0 - eyy) * k, n, 5000); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
  const api = {
    THREE, ren, cam, D: { id: 'niche', kind: 'niche', name: 'Christmas shelf', open: null, sDepth: 0, flames: [] }, G: { flames: [], snow: null }, wicks: [], globe: null,
    dispose() { ren.dispose(); canvas.remove(); },
    resize(w, h, scale) { ren.setPixelRatio(scale || 1); ren.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; fullW = w; fullH = h; },
    setScreen(wcm, hcm) { Wc = wcm; Hc = hcm; Dv = viewCm(wcm); ey = hcm * EYE; build(); project(0, ey);
      if ((V2PASS || V2ID) && !window.PASS) { ren.setClearColor(V2ID || V2NP ? 0x000000 : 0xff00ff, 1); amb.intensity = 1.5; bounce.intensity = 0; built.lights.forEach(l => { l.intensity = 0; l.castShadow = false; }); const d = new THREE.DirectionalLight(0xffffff, 1.3); d.position.set(10, ey + 50, Dv); scene.add(d, d.target); d.target.position.set(0, ey, 0);
        ren.shadowMap.enabled = false; ren.setPixelRatio(1); ren.setSize(3840, 2160, false); ren.render(scene, cam); window.PASS = canvas.toDataURL('image/png'); }
      if (SHELFPASS && !window.PASS) { // structure render for the painter: viewer camera, 4K, flat neutral light, no shadows
        amb.intensity = 1.6; bounce.intensity = 0; const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(0, ey + 40, Dv); scene.add(d, d.target); d.target.position.set(0, ey, 0);
        ren.shadowMap.enabled = false; ren.setPixelRatio(1); ren.setSize(3840, 2160, false); ren.render(scene, cam); window.PASS = canvas.toDataURL('image/png'); } },
    view() {}, frameXY() { return [0.5, 0.5]; },
    screen(x, y, z) { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * fullW, (1 - v.y) / 2 * fullH, v.z]; },
    pxPerCm(z) { const a = api.screen(0, 10, z), b = api.screen(10, 10, z); return (b[0] - a[0]) / 10; },
    frameToScreen(u, w) { return [u * fullW, w * fullH]; }, setDeco() {},
    scaleReport() { const out = { cam: { dist: Dv, eye: +(ey / Hc).toFixed(3), fovH: +(2 * Math.atan(1 / cam.projectionMatrix.elements[0]) * 180 / Math.PI).toFixed(2) }, frame: api.frameProfile || null, opening: { cm: Wc, px: api.screen(Wc / 2, 1, 0)[0] - api.screen(-Wc / 2, 1, 0)[0], expectPx: fullW }, objects: [] };
      scene.traverse(o => { const sc = o.userData && o.userData.scale; if (!sc) return; const p = o.getWorldPosition(new THREE.Vector3()), a = api.screen(p.x, p.y - sc.h / 2, p.z), b = api.screen(p.x, p.y + sc.h / 2, p.z), k = api.pxPerCm(p.z), e = SCALE[sc.name];
        out.objects.push({ name: sc.name, tableCm: +(e.h || e.len / O[sc.name].asp).toFixed(1), drawnCm: +(sc.h).toFixed(1), renderedCm: +((a[1] - b[1]) / k).toFixed(2), px: Math.round(a[1] - b[1]) }); });
      return out; },
    frame(t, fl, fade) {
      if (!built) return;
      // drift under 1 cm: just enough to feel alive, never swimming
      project(DRIFT * (Math.sin(t * 0.021) * 0.5 + Math.sin(t * 0.0071) * 0.3), ey + DRIFT * Math.sin(t * 0.016 + 1) * 0.3);
      built.lights.forEach((l, i) => { if (l.userData.glow) { l.intensity = (built.lit ? 700 : 260) * fade; return; }
        const f = 0.86 + 0.08 * Math.sin(t * 8.3 + i * 2.1) + 0.05 * Math.sin(t * 19.7 + i) + (Math.random() - 0.5) * 0.04; l.intensity = (built.lit ? 900 : built.painted ? 260 : 700) * f * fade;
        const p = built.wicks[i]; if (p) { if (built.painted && !built.lit) { const lv = built.levels.filter(y => y <= p.y).pop() || 0; l.position.set(p.x + Math.sin(t * 2.3 + i) * 0.2, lv - 0.4, p.z - 8); } else l.position.set(p.x + Math.sin(t * 2.3 + i) * 0.2, p.y + 1.2, p.z + 1.2); } }); // painted: the light sits just under the board top, so it glows up the wall behind and never makes a hot spot on the painted board
      if (built.relight) { relightFrame(t, fade); return; }
      if (built.beauty) built.beauty.color.setScalar(fade * (0.985 + 0.008 * Math.sin(t * 8.3) + 0.005 * Math.sin(t * 19.7) + (Math.random() - 0.5) * 0.004));   // baked light: only a faint candle breathing
      const pm = built.lit ? 0.35 : built.painted ? 1.9 : 1; amb.intensity = 0.22 * pm * fade + 0.01; bounce.intensity = 9000 * pm * fade * (0.95 + 0.03 * Math.sin(t * 7.1));
      ren.render(scene, cam);
    }
  };
  // ---- relit photo (variant E): two small irradiance renders per frame, then the photo multiplied by their ratio
  let RT = null; const irr = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 }), bsz = new THREE.Vector2(), FLK = +(QS.match(/flick=([\d.]+)/) || [0, 1])[1];
  function setLights(t, fade, live) { const pm = 0.35;
    built.lights.forEach((l, i) => { if (l.userData.glow) { l.intensity = 700 * (live ? fade : 1); return; } const p = built.wicks[i]; if (!p) return;
      let f = 0.86, dx = 0, dy = 0;
      if (live) { const gust = Math.pow(Math.max(0, Math.sin(t * 0.37 + i * 1.7)), 14), A = FLK;   // each flame on its own: flicker, sway, now and then a draught bends it low
        f = 0.86 + A * (0.07 * Math.sin(t * 8.3 + i * 2.1) + 0.05 * Math.sin(t * 19.7 + i * 0.7) + 0.03 * Math.sin(t * 31 + i * 3.3) + (Math.random() - 0.5) * 0.04 - 0.3 * gust);
        dx = A * (0.35 * Math.sin(t * 2.3 + i) + 0.6 * gust * Math.sin(t * 5 + i)); dy = A * (0.15 * Math.sin(t * 3.1 + i * 2) - 0.4 * gust); f *= fade; }
      l.intensity = 900 * Math.max(0.05, f); l.position.set(p.x + dx, p.y + 1.2 + dy, p.z + 1.2); });
    amb.intensity = (0.22 * pm + 0.01) * (live ? fade : 1); bounce.intensity = 9000 * pm * 0.95 * (live ? fade : 1); }
  let rlLast = 0, rlEma = 16, rlSlow = 0, rlStart = 0;
  function relightFrame(t, fade) {
    const now = performance.now(); if (!rlStart) rlStart = now; if (rlLast) rlEma += ((now - rlLast) - rlEma) * 0.05; rlLast = now;
    // automatic fallback: if the TV can't keep ~25 fps with live light for 3 s, keep the photo with its painted light (ratio 1)
    if (now - rlStart > 2500) { rlSlow = rlEma > 40 ? rlSlow + 1 : 0; if (rlSlow > 75 && !built.relightOff) { built.relightOff = true; api.relightOff = true; console.warn('relight off: ' + rlEma.toFixed(1) + ' ms/frame'); } }
    if (built.relightOff) { const U = built.relight; U.live.value = U.stat.value; ren.setRenderTarget(null); built.beauty.color.setScalar(fade); ren.render(scene, cam); return; }
    ren.getDrawingBufferSize(bsz); const w = Math.max(64, bsz.x >> 1), h = Math.max(36, bsz.y >> 1);
    if (!RT || RT[0].width !== w || RT[0].height !== h) { if (RT) RT.forEach(r => r.dispose()); RT = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: true })); }
    const U = built.relight; U.res.value.copy(bsz); ren.shadowMap.autoUpdate = false; scene.overrideMaterial = irr;
    [[RT[0], false], [RT[1], true]].forEach(([rt, live]) => { setLights(t, fade, live); ren.shadowMap.needsUpdate = true; ren.setRenderTarget(rt); ren.render(scene, cam); });
    scene.overrideMaterial = null; ren.setRenderTarget(null); U.stat.value = RT[0].texture; U.live.value = RT[1].texture; built.beauty.color.setScalar(1); ren.render(scene, cam); }
  return api;
}

if (RENDER) renderPass(RENDER);
else window.TH3D = { LOADP, start: (host, id) => id === 'niche' ? startNiche2(host) : id === 'window' ? startWindow2(host) : /^fire:/.test(id) ? startFire2(host, id.slice(5)) : start(host, id), modelFor, MODEL_IDS, MODELS, NICHE, WIN, FIRE2, FIRE_STYLES, fireStyleFor, setFrame, FRAME, setDrift, setDistance, viewCm, setViewer };
