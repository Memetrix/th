// Room simulator (dev tool, not in the store package): the app runs unchanged in a hidden iframe; its finished picture is shown
// on a TV with a real bezel hanging in a living room at true scale, seen from a movable viewer. "Ideal portal" re-renders the
// scene for the room viewer (a true window) to compare with what a real flat panel shows.
import * as THREE from './vendor/three.module.min.js';
const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
['scene', 'size', 'bezel', 'mount', 'panel', 'lights'].forEach(k => { if (Q.get(k)) $(k).value = Q.get(k); });
if (Q.get('portal') === '1') $('portal').checked = true;
if (Q.get('shot')) document.body.classList.add('shot');
const ren = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true }); ren.setPixelRatio(Math.min(2, devicePixelRatio)); ren.outputColorSpace = THREE.SRGBColorSpace;
ren.toneMapping = THREE.NeutralToneMapping; ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 1, 5, 5000);
// ---- the room: 5 m wide wall, 2.7 m ceiling, oak floor, skirting, a door and a low sideboard for scale (cm)
const mat = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.9 : r });
const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
box(600, 270, 4, mat(0xd9d2c4), 0, 135, -2);                  // wall
box(600, 2, 600, mat(0x6e5236, 0.7), 0, -1, 300);            // floor
box(600, 270, 2, mat(0xd2cabb), -300, 135, 300).rotation.y = Math.PI / 2; // left wall
box(600, 2, 600, mat(0xefeae0), 0, 271, 300);                // ceiling
box(600, 10, 1.6, mat(0xf2efe8, 0.6), 0, 5, 0.8);            // skirting
const door = new THREE.Group(); scene.add(door);
{ const f = mat(0xf0ece4, 0.6); [[-46, 102.5, 6, 205], [46, 102.5, 6, 205], [0, 208, 98, 6]].forEach(r => { const m = new THREE.Mesh(new THREE.BoxGeometry(r[2], r[3], 2), f); m.position.set(r[0], r[1], 1); door.add(m); });
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(86, 202, 1), mat(0xe8e2d6, 0.7)); leaf.position.set(0, 101, 0.6); door.add(leaf);
  const h = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 2), mat(0x999999, 0.3)); h.position.set(32, 100, 2); door.add(h); door.position.set(220, 0, 0); }
const side = box(180, 48, 42, mat(0x3a2e24, 0.6), 0, 24, 22);   // sideboard 180 x 48 cm
// sofa edge behind the viewer is not visible; a plant pot on the sideboard for scale (30 cm)
box(14, 22, 14, mat(0x8a5a3c, 0.8), 70, 59, 22); { const p = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), mat(0x3d5a32, 0.95)); p.position.set(70, 80, 22); p.castShadow = true; scene.add(p); }
// ---- light
const hemi = new THREE.HemisphereLight(0xfff1dc, 0x3a2c20, 1), lamp = new THREE.PointLight(0xffc98a, 1, 0, 2); lamp.position.set(-220, 150, 120); lamp.castShadow = true; scene.add(hemi, lamp);
const spill = new THREE.PointLight(0xffffff, 0, 0, 2); scene.add(spill);
// ---- TV
const tv = new THREE.Group(); scene.add(tv);
const feedCv = document.createElement('canvas'); feedCv.width = 1920; feedCv.height = 1080; const feedTex = new THREE.CanvasTexture(feedCv); // fixed size: WebGL2 textures are immutable feedTex.colorSpace = THREE.SRGBColorSpace; feedTex.minFilter = THREE.LinearFilter;
const panelMat = new THREE.MeshBasicMaterial({ map: feedTex, toneMapped: false }), lcdMat = new THREE.MeshBasicMaterial({ color: 0x0c0c0e, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false });
let TVW = 0, TVH = 0, TVY = 0, avg = new THREE.Color(0, 0, 0);
function buildTV() {
  tv.clear(); const d = +$('size').value, W = d * 2.54 * 16 / Math.hypot(16, 9), H = d * 2.54 * 9 / Math.hypot(16, 9); TVW = W; TVH = H;
  const bz = { black: [1, 0x0b0b0c], thin: [0.5, 0x0b0b0c], thick: [2, 0x0b0b0c], silver: [1, 0xa6a8ac], white: [1, 0xe6e6e3] }[$('bezel').value];
  const b = bz[0], body = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * b, H + 2 * b, 3), mat(bz[1], 0.35)); body.castShadow = true; tv.add(body);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, H), panelMat); panel.position.z = 1.51; tv.add(panel);
  if ($('panel').value === 'lcd') { const g = new THREE.Mesh(new THREE.PlaneGeometry(W, H), lcdMat); g.position.z = 1.52; tv.add(g); }
  const stand = $('mount').value === 'stand';
  TVY = stand ? 48 + 8 + H / 2 + b : Math.max(48 + 15 + H / 2 + b, 110);   // centre: on the wall ~110 cm (seated eye), or on a stand on the sideboard
  if (stand) { const n = new THREE.Mesh(new THREE.BoxGeometry(8, 10, 4), mat(0x1a1a1a, 0.4)); n.position.set(0, -H / 2 - b - 4, -2); tv.add(n); const f = new THREE.Mesh(new THREE.BoxGeometry(Math.min(60, W * 0.4), 1.5, 22), mat(0x1a1a1a, 0.4)); f.position.set(0, -H / 2 - b - 8, 6); tv.add(f); }
  tv.position.set(0, TVY, stand ? 22 : 4);
  door.position.x = Math.max(220, W / 2 + 90);
}
// ---- viewer
const V = { x: 0, y: 110, z: 300 }, PRESET = { seat: [0, 110, 300], left30: [-150, 110, 260], stand: [0, 165, 300], close: [0, 110, 150] };
function preset(n) { const p = PRESET[n] || PRESET.seat; V.x = p[0]; V.y = p[1]; V.z = p[2] + (tv.position.z || 0); }
// ---- the app inside, via its own page (roomfeed composes its layers into one canvas)
const feed = $('feed'); let app = null;
function loadApp() { const sc = $('scene').value, sz = $('size').value; app = null;
  feed.src = 'index.html?size=' + sz + '&nostart&nowelcome&scene=' + sc + '&roomfeed=1&drift=0' + (Q.get('fire') ? '&fire=' + Q.get('fire') : '') + (Q.get('app') ? '&' + Q.get('app') : ''); }
feed.addEventListener('load', () => { const w = feed.contentWindow; const wait = () => { if (w.__th && w.__th.feed) { app = w; try { w.__th.ui.hide(); } catch (e) {} } else setTimeout(wait, 200); }; wait(); });
function lightsMode() { const m = $('lights').value; hemi.intensity = { on: 1.1, dim: 0.28, dark: 0.03 }[m]; lamp.intensity = { on: 26000, dim: 9000, dark: 0 }[m]; }
['scene', 'size'].forEach(k => $(k).addEventListener('change', () => { buildTV(); loadApp(); }));
['bezel', 'mount', 'panel'].forEach(k => $(k).addEventListener('change', buildTV)); $('lights').addEventListener('change', lightsMode);
document.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => preset(b.dataset.v)));
addEventListener('keydown', e => { const s = 8; if (e.key === 'ArrowLeft') V.x -= s; if (e.key === 'ArrowRight') V.x += s; if (e.key === 'w') V.z -= s; if (e.key === 's') V.z += s; if (e.key === 'q' || e.key === 'ArrowDown') V.y -= s; if (e.key === 'e' || e.key === 'ArrowUp') V.y += s; });
buildTV(); lightsMode(); preset(Q.get('view') || 'seat'); loadApp();
const small = document.createElement('canvas'); small.width = small.height = 8; const sx = small.getContext('2d', { willReadFrequently: true }); let fr = 0;
function resize() { ren.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); } addEventListener('resize', resize); resize();
function tick() {
  if (app) { const T = app.TH3D; if (T && T.setViewer) T.setViewer($('portal').checked ? { x: V.x - tv.position.x, y: V.y - (TVY - TVH / 2), d: V.z - tv.position.z - 1.5 } : null);
    const f = app.__th.feed; if (f && f.width) { const lc = feedCv; lc.getContext('2d').drawImage(f, 0, 0, 1920, 1080); feedTex.needsUpdate = true;
      if (fr++ % 10 === 0) { sx.drawImage(lc, 0, 0, 8, 8); const d = sx.getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; } avg.setRGB(r / 64 / 255, g / 64 / 255, b / 64 / 255); } } }
  // the panel lights the room a little: a soft light in front of the screen in the picture's average colour
  const lum = avg.r * 0.3 + avg.g * 0.59 + avg.b * 0.11; spill.color.copy(avg).multiplyScalar(1 / Math.max(0.05, Math.max(avg.r, avg.g, avg.b))); spill.intensity = 3 * TVW * TVH * lum * ($('panel').value === 'lcd' ? 1.1 : 1); spill.position.set(0, TVY, tv.position.z + 25);
  cam.position.set(V.x, V.y, V.z); cam.lookAt(0, TVY, 0); cam.fov = Q.get('fov') ? +Q.get('fov') : 50; cam.updateProjectionMatrix();
  const ang = Math.atan2(V.x, V.z - tv.position.z) * 180 / Math.PI; $('info').textContent = `viewer ${Math.round(Math.hypot(V.x, V.z - tv.position.z))} cm from the TV, ${Math.round(ang)}° off-axis, eye ${Math.round(V.y)} cm · TV ${$('size').value}″ ${Math.round(TVW)}×${Math.round(TVH)} cm`;
  ren.render(scene, cam); requestAnimationFrame(tick);
}
window.ROOM = { ready: () => !!app, V }; tick();
