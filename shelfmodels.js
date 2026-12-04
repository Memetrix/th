// Detailed 3D models of the 55" shelf objects, in real centimetres, placed at their spots on the two shelves (y0 = floor, y1 = upper board top).
// Every object is real geometry with depth (lathe, extrude, tubes, tiers), so the candle light shades it and its shadows are honest.
// Each returns a THREE.Group named after the object; flame points, glow and globe data are returned alongside.
export function buildShelf55(THREE, y0, y1) {
  const M = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.7 : r, metalness: 0 });
  const out = [];
  const mk = (name) => { const g = new THREE.Group(); g.name = name; out.push({ name, group: g, wicks: [] }); return out[out.length - 1]; };
  const put = (o, geo, mat, x, y, z, rx, ry, rz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz; m.castShadow = m.receiveShadow = true; o.group.add(m); return m; };
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg || 40);
  const cyl = (r, h, n) => new THREE.CylinderGeometry(r, r, h, n || 32), sph = (r, a, b) => new THREE.SphereGeometry(r, a || 32, b || 20), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---- nutcracker, 26 cm: base, legs + boots, red coat with belt, arms, white beard, face, tall black hat with gold plume
  { const o = mk('nutcracker'), x = -52, z = -22, y = y0, red = M(0xa8232a, 0.5), blk = M(0x141414, 0.35), wht = M(0xece6dc, 0.8), skin = M(0xe7c6a2, 0.6), gold = M(0xc9a24a, 0.35);
    put(o, cyl(4.6, 1.4, 40), M(0x1f4a2a, 0.5), x, y + 0.7, z);
    [-1.4, 1.4].forEach(dx => { put(o, cyl(1.15, 6, 20), blk, x + dx, y + 4.4, z); put(o, cyl(1.0, 2.6, 20), wht, x + dx, y + 8.6, z); });
    put(o, lathe([[0, 0], [3.1, 0], [3.0, 2.2], [2.7, 5.5], [2.5, 7.2], [0, 7.4]]), red, x, y + 9.6, z);
    put(o, cyl(3.05, 0.9, 32), blk, x, y + 11.2, z); put(o, box(1.2, 0.8, 0.3), gold, x, y + 11.2, z + 3.1);
    [-1, 1].forEach(s => { put(o, cyl(0.9, 6, 16), red, x + s * 3.4, y + 13.4, z + 0.4, 0, 0, s * 0.12); put(o, sph(0.9), skin, x + s * 3.7, y + 10.3, z + 0.6); put(o, cyl(1.05, 0.9, 16), gold, x + s * 3.25, y + 16.3, z + 0.3); });
    put(o, sph(2.7), skin, x, y + 19.2, z); put(o, lathe([[0, 0], [1.9, 0.2], [2.1, 1.6], [1.2, 3.6], [0, 4]]), wht, x, y + 15.8, z + 1.4, 0.15);
    put(o, sph(0.35), blk, x - 0.9, y + 19.8, z + 2.5); put(o, sph(0.35), blk, x + 0.9, y + 19.8, z + 2.5);
    put(o, lathe([[0, 0], [2.85, 0], [2.95, 5.6], [2.6, 6.3], [0, 6.4]]), blk, x, y + 21.2, z); put(o, sph(0.6), gold, x, y + 25.4, z + 2.6); }
  // ---- three pillar candles (15 / 12 / 9 cm, 7.5 cm wide), slightly melted tops
  { const o = mk('candles'), wax = M(0xf2ead6, 0.85);
    [[-34, -9, 15], [-26.5, -13, 12], [-29.5, -4.5, 9]].forEach(c => { put(o, lathe([[0, 0], [3.75, 0], [3.75, c[2] - 0.4], [3.4, c[2]], [0.6, c[2] - 0.5], [0, c[2] - 0.4]], 40), wax, c[0], y0, c[1]); put(o, cyl(0.12, 1.1, 8), M(0x222222), c[0], y0 + c[2] + 0.1, c[1]); o.wicks.push(new THREE.Vector3(c[0], y0 + c[2] + 0.5, c[1])); }); }
  // ---- gingerbread house: walls with door and windows, gabled roof with icing, chimney
  { const o = mk('gingerbread'), x = -10, z = -19, y = y0, gb = M(0x9a5a2e, 0.8), ice = M(0xf6f2ea, 0.6);
    put(o, box(17, 10, 12), gb, x, y + 5, z); const sh = new THREE.Shape(); sh.moveTo(-9.5, 0); sh.lineTo(9.5, 0); sh.lineTo(0, 7); sh.lineTo(-9.5, 0);
    [-1, 1].forEach(s => { put(o, box(10.6, 0.9, 13.5), ice, x + s * 4.6, y + 13.4, z, 0, 0, -s * 0.636); });
    const gable = new THREE.ExtrudeGeometry(sh, { depth: 12, bevelEnabled: false }); gable.translate(0, 0, -6); put(o, gable, gb, x, y + 10, z);
    put(o, box(2.6, 5, 2.6), M(0xa0522d, 0.8), x + 4.5, y + 15.5, z - 2); put(o, box(3, 0.8, 3), ice, x + 4.5, y + 18.2, z - 2);
    put(o, box(3.4, 5.2, 0.4), M(0x6b3a1c), x, y + 2.6, z + 6.1); [-5, 5].forEach(dx => put(o, box(3, 3, 0.3), ice, x + dx, y + 6, z + 6.1)); }
  // ---- snow globe: wooden base, glass sphere (opaque for the painter), little village inside
  { const o = mk('snowglobe'), x = 10, z = -9, y = y0;
    put(o, lathe([[0, 0], [5.4, 0], [5.6, 0.6], [5.0, 3.4], [4.2, 4.2], [0, 4.2]]), M(0x4a2e1e, 0.5), x, y, z); put(o, sph(5.5, 40, 28), M(0xcfe0ee, 0.1), x, y + 9.2, z);
    o.globe = { x, y: y + 9.2, r: 5.5, z: z + 0.5 }; }
  // ---- black metal lantern: base, posts, glass box, pyramid roof, ring; candle inside
  { const o = mk('lantern'), x = 28, z = -15, y = y0, iron = M(0x1b1b1b, 0.45);
    put(o, box(10.5, 1.2, 10.5), iron, x, y + 0.6, z); [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]].forEach(p => put(o, box(0.8, 12.6, 0.8), iron, x + p[0], y + 7.5, z + p[1]));
    put(o, box(10.2, 1, 10.2), iron, x, y + 14.3, z); put(o, new THREE.ConeGeometry(7.4, 4.2, 4), iron, x, y + 16.9, z, 0, Math.PI / 4); put(o, new THREE.TorusGeometry(2.6, 0.45, 10, 28), iron, x, y + 21.1, z);
    put(o, cyl(2.9, 6, 32), M(0xf2ead6, 0.85), x, y + 4.2, z).userData.glow = true; o.wicks.push(new THREE.Vector3(x, y + 7.7, z)); }
  // ---- bottle-brush tree in a red pot: five tiers
  { const o = mk('minitree'), x = 50, z = -22, y = y0, nd = M(0x2c5a34, 0.9);
    put(o, lathe([[0, 0], [3.4, 0], [4.2, 5], [0, 5]]), M(0xa52020, 0.6), x, y, z); put(o, cyl(0.5, 2, 10), M(0x6b4a2e), x, y + 5.5, z);
    [[6.8, 4.5, 6], [5.8, 4.2, 8.8], [4.7, 3.9, 11.4], [3.5, 3.6, 13.8], [2.2, 3.2, 16]].forEach(t => put(o, new THREE.ConeGeometry(t[0], t[1], 28), nd, x, y + t[2], z)); }
  // ---- pine swag lying on the front of the lower shelf
  { const o = mk('sprigs'), nd = M(0x3e6b38, 0.95); for (let i = 0; i < 9; i++) { const m = put(o, new THREE.ConeGeometry(1.2, 6, 10), nd, -12 + i * 2.6, y0 + 1.2, -4.5 + Math.sin(i) * 0.8, 0, 0, Math.PI / 2 + Math.sin(i * 1.7) * 0.4); m.scale.set(1, 1, 0.5); }
    put(o, sph(1.2), M(0x6b4423), -4, y0 + 1.6, -3.5); put(o, sph(1.0), M(0x6b4423), 4, y0 + 1.4, -4); }
  // ---- three glass baubles with caps
  { const o = mk('baubles'); [[38, -5, 0xb3242a], [43.5, -3.5, 0xc9a24a], [47, -7, 0x2c6b4a]].forEach(b => { put(o, sph(3, 32, 24), M(b[2], 0.25), b[0], y0 + 3, b[1]); put(o, cyl(0.7, 0.8, 12), M(0xc0b090, 0.3), b[0], y0 + 6.2, b[1]); }); }
  // ---- upper shelf: gift stack with ribbons
  { const o = mk('gifts'), x = -50, z = -18, y = y1, tw = M(0xeee0c8, 0.9);
    [[14, 7, 12, 0, 0xb9935f], [12, 6, 10, 7, 0xa8212a], [9, 5, 8, 13, 0xc4a26b]].forEach(b => { put(o, box(b[0], b[1], b[2]), M(b[4], 0.85), x, y + b[3] + b[1] / 2, z); put(o, box(b[0] + 0.1, b[1] + 0.1, 0.5), tw, x, y + b[3] + b[1] / 2, z); put(o, box(0.5, b[1] + 0.1, b[2] + 0.1), tw, x, y + b[3] + b[1] / 2, z); });
    put(o, new THREE.TorusGeometry(1.2, 0.35, 8, 16), tw, x - 0.9, y + 18.6, z, 0, 0, 0.6); put(o, new THREE.TorusGeometry(1.2, 0.35, 8, 16), tw, x + 0.9, y + 18.6, z, 0, 0, -0.6); }
  // ---- sled: two curved runners resting on the board, struts, slatted seat, small present tied on
  { const o = mk('sled'), x = -27, z = -11, y = y1, red = M(0xa61e22, 0.5), wood = M(0xc9a06a, 0.7);
    [-4, 4].forEach(dz => { const c = new THREE.CatmullRomCurve3([new THREE.Vector3(11, 0.6, 0), new THREE.Vector3(-8, 0.6, 0), new THREE.Vector3(-12, 1.8, 0), new THREE.Vector3(-13, 4.2, 0), new THREE.Vector3(-11.2, 5.4, 0)]);
      put(o, new THREE.TubeGeometry(c, 48, 0.55, 10, false), red, x, y, z + dz); [-6, 0, 6].forEach(dx => put(o, cyl(0.45, 3.4, 10), red, x + dx, y + 2.6, z + dz)); });
    for (let i = 0; i < 5; i++) put(o, box(19, 0.7, 1.6), wood, x, y + 4.6, z - 4 + i * 2); put(o, box(8, 6.5, 7), M(0xc29a62, 0.85), x + 1, y + 8.3, z); put(o, box(8.1, 6.6, 0.4), M(0x8a1a1a, 0.8), x + 1, y + 8.3, z); }
  // ---- plate with three gingerbread men
  { const o = mk('cookies'), x = -6, z = -6, y = y1; put(o, lathe([[0, 0], [8.5, 0], [9.2, 0.9], [8.8, 1.0], [0, 0.4]], 48), M(0xf2efe8, 0.35), x, y, z);
    [-3.5, 0, 3.5].forEach((dx, i) => { const g = M(0x9b5a2a, 0.85); put(o, cyl(1.3, 0.6, 20), g, x + dx, y + 5.6, z + 0.2, Math.PI / 2 - 0.35); put(o, box(2.6, 3.4, 0.6), g, x + dx, y + 3.2, z, -0.35); [-1, 1].forEach(s => put(o, box(0.8, 2.6, 0.6), g, x + dx + s * 1.5, y + 3.6, z, -0.35, 0, s * 0.9)); }); }
  // ---- ceramic church: nave with gable roof, tower with spire
  { const o = mk('church'), x = 12, z = -22, y = y1, w = M(0xeeeae2, 0.6), roof = M(0x8e9aa8, 0.6);
    put(o, box(9, 9, 10), w, x, y + 4.5, z); const sh = new THREE.Shape(); sh.moveTo(-5.2, 0); sh.lineTo(5.2, 0); sh.lineTo(0, 4.6); sh.lineTo(-5.2, 0); const ge = new THREE.ExtrudeGeometry(sh, { depth: 10.6, bevelEnabled: false }); ge.translate(0, 0, -5.3); put(o, ge, roof, x, y + 9, z);
    put(o, box(3.6, 9, 3.6), w, x, y + 13.5, z + 4); put(o, new THREE.ConeGeometry(2.7, 5, 4), roof, x, y + 20.5, z + 4, 0, Math.PI / 4); put(o, box(1.6, 2.6, 0.3), M(0xd8b070, 0.5), x, y + 1.3, z + 5.05); }
  // ---- paper star lamp: square base, thin stem, 3D star (8 points out, folded)
  { const o = mk('startlight'), x = 33, z = -18, y = y1, wood = M(0xb58a5a, 0.7), paper = M(0xfff1d6, 0.9);
    put(o, box(9, 2, 6), wood, x, y + 1, z); put(o, cyl(0.6, 9, 10), wood, x, y + 6.5, z); put(o, sph(3.2, 16, 12), paper, x, y + 19, z).scale.z = 0.5;   /* flattened so the lamp light (z+2) is in front of it */
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = new THREE.ConeGeometry(2.2, 6.5, 4); c.translate(0, 3.25 + 2.2, 0); const m = put(o, c, paper, x, y + 19, z); m.rotation.z = a; m.scale.z = 0.55; } o.glow = new THREE.Vector3(x, y + 19, z + 2); }
  // ---- carved wooden angel: conical gown, head, golden wings, star in hands
  { const o = mk('angel'), x = 52, z = -12, y = y1, wood = M(0xe9dcc2, 0.8), gold = M(0xc9a24a, 0.4);
    put(o, lathe([[0, 0], [4.6, 0], [3.4, 6], [1.8, 11.5], [0, 12]]), wood, x, y, z); put(o, sph(2.2), M(0xe8d2b4, 0.7), x, y + 13.6, z);
    [-1, 1].forEach(s => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(s * 5, 2, s * 4.5, 8); sh.quadraticCurveTo(s * 2, 6, 0, 3); const ge = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }); put(o, ge, gold, x + s * 0.8, y + 5.5, z - 1.8, 0, s * 0.35); });
    put(o, new THREE.OctahedronGeometry(1.1), gold, x, y + 8.4, z + 3.2); }
  return out;
}

// Other screen sizes reuse the same real-size models, placed by layout: [name, x centre, z centre, shelf index] (cm, niche coordinates).
// Objects keep their true size; only where they stand changes. Back faces never go behind the back wall (depth Dp).
export const LAYOUTS = {
  '27': [['candles', -18.5, -9, 0], ['gingerbread', 1.5, -10, 0], ['snowglobe', 18, -9, 0], ['sprigs', -4, -3.2, 0]],
  '85': [['nutcracker', -80, -17, 0], ['candles', -58, -11, 0], ['gingerbread', -31, -16, 0], ['snowglobe', -6, -10, 0], ['lantern', 17, -15, 0], ['minitree', 44, -18, 0], ['baubles', 70, -6, 0], ['sprigs', -44, -4, 0],
    ['gifts', -72, -16, 1], ['sled', -38, -12, 1], ['cookies', -8, -8, 1], ['startlight', 24, -18, 1], ['angel', 62, -12, 1],
    ['church', -50, -18, 2], ['candles', -10, -10, 2], ['baubles', 35, -6, 2], ['sprigs', 58, -4, 2]],
  '65': [['nutcracker', -61.5, -22, 0], ['candles', -35.5, -9, 0], ['gingerbread', -11.8, -19, 0], ['snowglobe', 11.8, -9, 0], ['lantern', 33.1, -15, 0], ['minitree', 59.1, -22, 0], ['sprigs', -2.4, -4.5, 0], ['baubles', 50.8, -5, 0], ['gifts', -59.1, -18, 1], ['sled', -31.9, -11, 1], ['cookies', -7.1, -6, 1], ['church', 14.2, -22, 1], ['startlight', 39.0, -18, 1], ['angel', 61.5, -12, 1]],
  '75': [['nutcracker', -70.9, -22, 0], ['candles', -40.9, -9, 0], ['gingerbread', -13.6, -19, 0], ['snowglobe', 13.6, -9, 0], ['lantern', 38.2, -15, 0], ['minitree', 68.2, -22, 0], ['sprigs', -2.7, -4.5, 0], ['baubles', 58.6, -5, 0], ['gifts', -68.2, -18, 1], ['sled', -36.8, -11, 1], ['cookies', -8.2, -6, 1], ['church', 16.4, -22, 1], ['startlight', 45.0, -18, 1], ['angel', 70.9, -12, 1]],
  '43': [['nutcracker', -37.5, -17, 0], ['startlight', 2, -24, 0], ['candles', -24.5, -11, 0], ['gingerbread', -6, -16, 0], ['snowglobe', 11, -10, 0], ['lantern', 25, -16, 0], ['minitree', 39.5, -18, 0], ['sprigs', -13, -4, 0], ['baubles', 32, -5, 0]],
};
export function layoutKey(W) { return W < 70 ? '27' : Math.abs(W - 95.19) < 3 ? '43' : Math.abs(W - 121.76) < 3 ? '55' : Math.abs(W - 143.9) < 3 ? '65' : Math.abs(W - 166.0) < 3 ? '75' : Math.abs(W - 188.2) < 3 ? '85' : null; }
export function buildShelfLayout(THREE, key, levels, Dp, pre) {   // pre(o): called while each object still stands at its 55" spot (e.g. to take UVs from the 55" photo)
  const L = LAYOUTS[key]; if (!L) return null;
  const all = buildShelf55(THREE, 0, 34), bb = new THREE.Box3(), c = new THREE.Vector3(), out = [];
  const sets = [all], used = new Set();
  L.forEach(([name, x, z, row]) => { let o = null; for (const s of sets) { o = s.find(a => a.name === name && !used.has(a)); if (o) break; }   // a second copy of an object comes from a fresh set
    if (!o) { const s = buildShelf55(THREE, 0, 34); sets.push(s); o = s.find(a => a.name === name); } if (!o) return; used.add(o); o.group.updateMatrixWorld(true); if (pre) pre(o); bb.setFromObject(o.group); bb.getCenter(c);
    let dz = z - c.z; if (bb.min.z + dz < -Dp + 1) dz = -Dp + 1 - bb.min.z; const d = new THREE.Vector3(x - c.x, (levels[row] || 0) - bb.min.y, dz);
    o.group.children.forEach(m => m.position.add(d)); o.wicks.forEach(w => w.add(d)); if (o.glow) o.glow.add(d); if (o.globe) { o.globe.x += d.x; o.globe.y += d.y; o.globe.z += d.z; } out.push(o); });
  return out;
}
