/* Fazenda nova (sul): milho, soja, trigo e cana; pivô central que gira e molha; dois galpões com máquinas
   (dá para entrar voando); colheitadeira, trator, pulverizador e caminhonete trabalhando; bois, porcos e
   galinhas em áreas cobertas; estradas de terra. Poeira e água pelo Dust. */
(function () {
  'use strict';
  const { Merger, mat, top, TOD } = U;

  const AREA = { x0: -262, x1: 142, z0: 296, z1: 642 };
  const DENS = U.quality === 'leve' ? 0.4 : U.quality === 'medio' ? 0.7 : 1;
  // estradas de terra: da ponta da avenida até a fazenda e os carreadores
  const ROADS = [
    { dir: 'ns', c: 55, a: 236, b: 325, half: 3 },
    { dir: 'ew', c: 322, a: -255, b: 138, half: 3 },
    { dir: 'ns', c: -60, a: 319, b: 637, half: 2.5 },
    { dir: 'ew', c: 428, a: -62, b: 138, half: 2.5 },
    { dir: 'ew', c: 535, a: -62, b: 138, half: 2.5 },
    { dir: 'ns', c: 45, a: 426, b: 637, half: 2.5 },
  ];
  const YARD = { x0: -56, x1: 61, z0: 326, z1: 424 };
  const SHEDS = [{ cx: -25, cz: 364, w: 30, d: 20 }, { cx: 20, cz: 364, w: 26, d: 20 }, { cx: -30, cz: 402, w: 34, d: 20 }];
  const WALL_H = 7, RIDGE = 2.6, DOOR_N = [12, 6.2], DOOR_S = [10, 5.6];
  const PIG = { x0: 64, x1: 96, z0: 332, z1: 368, roof: { x0: 66, x1: 92, z0: 334, z1: 346, y0: 2.5, y1: 3.3 }, rail: 0.85 };
  const HEN = { x0: 102, x1: 134, z0: 332, z1: 368, roof: { x0: 104, x1: 130, z0: 334, z1: 344, y0: 2.3, y1: 3.0 }, rail: 1.5 };
  const COW = { x0: 64, x1: 134, z0: 376, z1: 422, roof: { x0: 92, x1: 130, z0: 378, z1: 396, y0: 3.8, y1: 5.0 }, rail: 1.1 };
  const CORN = { x0: -52, x1: 40, z0: 432, z1: 530 };
  const SOY = { x0: 50, x1: 136, z0: 432, z1: 530 };
  const WHEAT = { x0: -52, x1: 40, z0: 540, z1: 632 };
  const CANE = { x0: 50, x1: 136, z0: 540, z1: 634 };
  const PLOW = { x0: -252, x1: -68, z0: 330, z1: 398 };
  const STUB = { x0: -252, x1: -68, z0: 586, z1: 634 };
  const PIV = { x: -160, z: 492, r: 86, len: 90, towers: [21.5, 43, 64.5, 86] };

  const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 12), CYL6 = new THREE.CylinderGeometry(1, 1, 1, 6);
  const SPH = new THREE.SphereGeometry(1, 12, 8), CONE = new THREE.ConeGeometry(1, 1, 8);
  const TMP = new THREE.Matrix4();
  const put = (m, base, geo, color, x, y, z, sx, sy, sz, ry, rx, rz) => {
    const l = mat(x, y, z, ry || 0, sx, sy, sz, rx || 0, rz || 0);
    m.add(geo, base ? TMP.multiplyMatrices(base, l) : l, color);
  };
  const wheel = (m, base, x, y, z, r, w, tire, rim) => {
    put(m, base, CYL, tire, x, y, z, r, w, r, 0, 0, Math.PI / 2);
    if (rim != null) put(m, base, CYL, rim, x * 1.01, y, z, r * 0.55, w * 1.04, r * 0.55, 0, 0, Math.PI / 2);
  };
  const headingOf = (dx, dz) => Math.atan2(dx, -dz);
  const angTo = (a, b, k) => a + Sim.angDiff(b, a) * k;

  /* ---- caminho de ida e volta (cópia simples do usado em life.js) ---- */
  function lanePath(pts, lane) {
    const P0 = pts.concat(pts.slice(1, -1).reverse());
    const n = P0.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = P0[(i - 1 + n) % n], v = P0[i], b = P0[(i + 1) % n];
      let d0x = v[0] - a[0], d0z = v[1] - a[1]; const l0 = Math.hypot(d0x, d0z); d0x /= l0; d0z /= l0;
      let d1x = b[0] - v[0], d1z = b[1] - v[1]; const l1 = Math.hypot(d1x, d1z); d1x /= l1; d1z /= l1;
      const r0x = -d0z, r0z = d0x, r1x = -d1z, r1z = d1x, dot = r0x * r1x + r0z * r1z;
      if (dot < -0.99) { for (let k = 0; k <= 6; k++) { const t = k / 6 * Math.PI; out.push([v[0] + lane * (Math.cos(t) * r0x + Math.sin(t) * d0x), v[1] + lane * (Math.cos(t) * r0z + Math.sin(t) * d0z)]); } }
      else { const f = lane / (1 + dot); out.push([v[0] + (r0x + r1x) * f, v[1] + (r0z + r1z) * f]); }
    }
    const segs = []; let total = 0;
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-3) continue;
      segs.push({ a, b, len, s: total, h: headingOf(b[0] - a[0], b[1] - a[1]) }); total += len;
    }
    return { segs, total };
  }
  function along(path, s) {
    s = ((s % path.total) + path.total) % path.total;
    let lo = 0, hi = path.segs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (path.segs[mid].s <= s) lo = mid; else hi = mid - 1; }
    const g = path.segs[lo], t = (s - g.s) / g.len;
    return { x: g.a[0] + (g.b[0] - g.a[0]) * t, z: g.a[1] + (g.b[1] - g.a[1]) * t, h: g.h };
  }
  // caixa alinhada aos eixos que cobre um retângulo girado (máquinas andando)
  function aabb(o, x, z, h, hl, hw, y0, y1, off) {
    const fx = Math.sin(h), fz = -Math.cos(h), cx = x + fx * (off || 0), cz = z + fz * (off || 0);
    const hx = Math.abs(fx) * hl + Math.abs(fz) * hw, hz = Math.abs(fz) * hl + Math.abs(fx) * hw;
    o.minX = cx - hx; o.maxX = cx + hx; o.minZ = cz - hz; o.maxZ = cz + hz; o.minY = y0; o.maxY = y1;
    return Sim.addBounds(o);
  }

  /* ---- texturas ---- */
  function groundTex(R, base, dot, rows, light) {
    return U.texture(U.canvas(256, 256, (g) => {
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) { g.fillStyle = dot(R()); g.beginPath(); g.arc(R() * 256, R() * 256, 0.8 + R() * 2, 0, Math.PI * 2); g.fill(); }
      if (rows) for (let y = 0; y < 256; y += 16) { g.fillStyle = rows; g.fillRect(0, y, 256, 5); if (light) { g.fillStyle = light; g.fillRect(0, y + 8, 256, 3); } }
    }));
  }
  const fixUV = (g, k) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / k, p.getZ(i) / k); return g; };
  function plotMesh(scene, rects, y, tex, k) {
    const m = new Merger();
    for (const r of rects) top(m, r.x0, r.x1, y, r.z0, r.z1, 0xffffff);
    const mesh = new THREE.Mesh(fixUV(m.build(), k), new THREE.MeshLambertMaterial({ map: tex }));
    scene.add(mesh);
    return mesh;
  }

  /* ---- plantas (instanciadas; uma geometria por talhão para o recorte de tela funcionar) ---- */
  // plantas leves: dois planos cruzados com desenho (4 triângulos por pé, em vez de ~100)
  function crossGeo(w, h) {
    const g = new THREE.BufferGeometry(), hw = w / 2;
    const P = [-hw, 0, 0, hw, 0, 0, hw, h, 0, -hw, h, 0, 0, 0, -hw, 0, 0, hw, 0, h, hw, 0, h, -hw];
    const N = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0];
    const UV = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    return g;
  }
  function plantMat(draw, w, h) {
    const t = new THREE.CanvasTexture(U.canvas(w, h, draw));
    return new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide });
  }
  const leaf = (g, x0, y0, x1, y1, cx, cy, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); };
  function cornMat() {
    return plantMat((g, W, H) => {
      leaf(g, 64, H, 64, 26, 66, 140, 7, '#7f9c3a');
      for (let k = 0; k < 7; k++) { const y = H - 40 - k * 28, d = k % 2 ? 1 : -1; leaf(g, 64, y, 64 + d * (46 - k * 3), y + 30 - k * 2, 64 + d * 40, y - 22, 6, k % 2 ? '#6f9a2e' : '#86ad3a'); }
      g.fillStyle = '#d9c46a'; for (let k = -2; k <= 2; k++) { g.save(); g.translate(64, 30); g.rotate(k * 0.25); g.fillRect(-2, -26, 4, 26); g.restore(); }
      g.fillStyle = '#e7d58a'; g.beginPath(); g.ellipse(74, 130, 7, 18, 0.3, 0, Math.PI * 2); g.fill();
    }, 128, 256);
  }
  function caneMat() {
    return plantMat((g, W, H) => {
      for (const x of [44, 62, 82]) { leaf(g, x, H, x + 4, 40, x + 2, 150, 6, '#9bb04a'); g.strokeStyle = 'rgba(80,90,40,.6)'; g.lineWidth = 6; for (let y = H - 30; y > 50; y -= 34) { g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x + 3, y); g.stroke(); } }
      for (let k = 0; k < 9; k++) { const x = 40 + (k % 3) * 22, d = k % 2 ? 1 : -1; leaf(g, x, 46 + (k % 3) * 8, x + d * 52, 110 + (k % 4) * 12, x + d * 38, 10, 5, k % 2 ? '#5f9a35' : '#6fae3e'); }
    }, 128, 256);
  }
  function wheatMat() {
    return plantMat((g, W, H) => {
      for (let k = 0; k < 14; k++) {
        const x = 12 + k * 7.5 + (k % 3) * 2, top = 18 + (k % 4) * 6, lean = (k % 5 - 2) * 4;
        leaf(g, x, H, x + lean, top + 18, x + lean * 0.3, H / 2, 2.4, '#c4a24c');
        g.fillStyle = k % 2 ? '#dfbd5e' : '#e9cc72'; g.beginPath(); g.ellipse(x + lean, top + 8, 4, 12, lean * 0.02, 0, Math.PI * 2); g.fill();
      }
    }, 128, 128);
  }
  function bushMat() {
    return plantMat((g, W, H) => {
      for (let k = 0; k < 26; k++) { const a = k * 2.4, r = 6 + (k % 7) * 3.2; g.fillStyle = k % 3 ? '#4e8e30' : '#62a43c'; g.beginPath(); g.ellipse(32 + Math.cos(a) * r * 0.9, 40 - Math.abs(Math.sin(a)) * r * 0.9, 8, 5, a, 0, Math.PI * 2); g.fill(); }
    }, 64, 64);
  }
  function field(scene, geo, material, pts, plot, h, R) {
    const g = geo.clone();
    const mesh = new THREE.InstancedMesh(g, material, Math.max(1, pts.length));
    pts.forEach(([x, z], i) => { const s = 0.82 + R() * 0.3; mesh.setMatrixAt(i, mat(x, 0, z, R() * 6.28, s, s * (0.9 + R() * 0.2), s)); });
    const cx = (plot.x0 + plot.x1) / 2, cz = (plot.z0 + plot.z1) / 2;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, h / 2, cz), Math.hypot(plot.x1 - plot.x0, plot.z1 - plot.z0) / 2 + h + 2);
    scene.add(mesh); Lod.register(mesh, g.boundingSphere.center, g.boundingSphere.radius, Lod.FAR_SMALL);
    return mesh;
  }
  function grid(plot, sx, sz, R, jit) {
    const pts = [];
    for (let z = plot.z0 + sz / 2; z < plot.z1; z += sz) for (let x = plot.x0 + sx / 2; x < plot.x1; x += sx) pts.push([x + (R() - 0.5) * jit, z + (R() - 0.5) * jit]);
    return pts;
  }

  /* ---- máquinas (geometria local: frente para -z) ---- */
  const GLASS = 0x9fc3d6, TIRE = 0x1b1b1b, DARK = 0x2b2b2b;
  function tractorGeo(m, base, col, plow) {
    put(m, base, BOX, DARK, 0, 0.9, -0.2, 1.1, 0.5, 3.6);
    put(m, base, BOX, col, 0, 1.45, -1.1, 1.0, 0.8, 1.8);
    put(m, base, BOX, GLASS, 0, 2.2, 0.75, 1.3, 1.4, 1.3);
    put(m, base, BOX, col, 0, 2.95, 0.75, 1.45, 0.1, 1.45);
    put(m, base, CYL6, TIRE, 0.35, 2.4, -1.5, 0.05, 1, 0.05);
    for (const sx of [-1, 1]) {
      wheel(m, base, sx * 0.95, 0.85, 0.8, 0.85, 0.5, TIRE, 0xf2c230);
      wheel(m, base, sx * 0.8, 0.5, -1.4, 0.5, 0.35, TIRE, 0xf2c230);
      put(m, base, BOX, col, sx * 0.95, 1.75, 0.8, 0.55, 0.1, 1.3);
    }
    if (plow) {
      put(m, base, BOX, 0x777777, 0, 0.55, 2.3, 0.25, 0.2, 1.4);
      put(m, base, BOX, 0x8a1f1a, 0, 0.5, 3.1, 2.6, 0.25, 0.35);
      for (let k = 0; k < 4; k++) put(m, base, CYL, 0x9a9a9a, -0.9 + k * 0.6, 0.35, 3.3 + (k % 2) * 0.2, 0.3, 0.05, 0.3, 0, 0, Math.PI / 2 + 0.3);
    }
  }
  function combineGeo(m, base, header) {
    const G1 = 0x3c8d3a, G2 = 0x347c33, Y = 0xe8c32e;
    put(m, base, BOX, G1, 0, 2.4, 0.6, 3.0, 2.6, 7.0);
    put(m, base, BOX, G2, 0, 4.2, 1.2, 2.6, 1.0, 3.0);
    put(m, base, BOX, Y, 0, 4.72, 1.2, 2.62, 0.06, 3.02);
    put(m, base, BOX, GLASS, 0, 3.9, -2.2, 1.8, 1.6, 1.6);
    put(m, base, BOX, 0xf2f2f2, 0, 4.76, -2.2, 2.0, 0.12, 1.8);
    put(m, base, BOX, G1, 0, 1.3, -3.4, 1.4, 1.0, 2.0);
    put(m, base, CYL, Y, 1.75, 4.4, 1.6, 0.18, 5, 0.18, 0, Math.PI / 2);
    put(m, base, BOX, DARK, 0, 1.5, 4.2, 2.2, 0.6, 0.5);
    for (const sx of [-1, 1]) { wheel(m, base, sx * 1.75, 0.95, -1.4, 0.95, 0.7, TIRE, Y); wheel(m, base, sx * 1.4, 0.6, 3.0, 0.6, 0.45, TIRE, Y); }
    if (header) {
      put(m, base, BOX, Y, 0, 0.7, -4.9, 7.6, 0.7, 1.8);
      put(m, base, BOX, Y, 0, 1.2, -4.05, 7.6, 1.0, 0.15);
      for (const sx of [-1, 1]) put(m, base, CONE, Y, sx * 3.75, 0.7, -5.9, 0.25, 0.9, 0.25, 0, -Math.PI / 2);
      for (const sx of [-1, 1]) put(m, base, BOX, DARK, sx * 3.6, 1.45, -5.0, 0.08, 0.9, 0.08);
    }
  }
  function reelGeo() {
    const m = new Merger();
    m.add(CYL6, mat(0, 0, 0, 0, 0.06, 7.4, 0.06, 0, Math.PI / 2), DARK);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; m.add(CYL6, mat(0, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0, 0.03, 7.3, 0.03, 0, Math.PI / 2), 0xd8b22a); }
    for (const sx of [-3.4, 0, 3.4]) for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; m.add(CYL6, mat(sx, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0, 0.02, 0.55, 0.02, a), DARK); }
    return m.build();
  }
  function sprayerGeo(m, base, folded) {
    const W = 0xe9eef0;
    for (const sx of [-1, 1]) for (const z of [-1.6, 1.8]) { wheel(m, base, sx * 1.6, 0.9, z, 0.9, 0.25, TIRE, 0x777777); put(m, base, BOX, W, sx * 1.6, 1.7, z, 0.15, 1.0, 0.15); }
    put(m, base, BOX, W, 0, 2.1, 0.1, 2.6, 0.4, 5.0);
    put(m, base, CYL, W, 0, 3.0, 0.9, 0.85, 2.6, 0.85, 0, Math.PI / 2);
    put(m, base, BOX, GLASS, 0, 3.1, -1.9, 1.6, 1.5, 1.5);
    put(m, base, BOX, 0x1f5fa8, 0, 3.9, -1.9, 1.75, 0.1, 1.7);
    if (folded) { for (const sx of [-1, 1]) put(m, base, BOX, 0x8c9399, sx * 1.55, 2.7, 1.9, 0.2, 0.2, 9); }
    else {
      put(m, base, BOX, 0x8c9399, 0, 1.4, 2.9, 24, 0.16, 0.2);
      put(m, base, BOX, 0x8c9399, 0, 1.75, 2.9, 10, 0.08, 0.12);
      for (const sx of [-1, 1]) put(m, base, BOX, 0x8c9399, sx * 1.2, 1.9, 2.9, 0.2, 1.0, 0.2);
      for (let k = -11; k <= 11; k++) put(m, base, BOX, DARK, k, 1.25, 2.9, 0.08, 0.15, 0.08);
    }
  }
  function pickupGeo(m, base, col) {
    put(m, base, BOX, col, 0, 0.75, 0, 1.9, 0.7, 5.2);
    put(m, base, BOX, GLASS, 0, 1.45, -0.6, 1.8, 0.75, 2.0);
    put(m, base, BOX, col, 0, 1.84, -0.6, 1.82, 0.06, 1.9);
    put(m, base, BOX, col, 0, 1.3, 2.55, 1.9, 0.4, 0.08);
    for (const sx of [-1, 1]) { put(m, base, BOX, col, sx * 0.91, 1.3, 1.5, 0.08, 0.4, 2.0); wheel(m, base, sx * 0.85, 0.4, -1.6, 0.4, 0.3, TIRE, 0xbbbbbb); wheel(m, base, sx * 0.85, 0.4, 1.6, 0.4, 0.3, TIRE, 0xbbbbbb); }
    for (const sx of [-0.65, 0.65]) put(m, base, BOX, 0xfff6d8, sx, 0.85, -2.6, 0.3, 0.14, 0.04);
  }
  function grainTruckGeo(m, base) {
    put(m, base, BOX, 0xb3201c, 0, 1.9, -3.4, 2.3, 2.2, 2.0);
    put(m, base, BOX, GLASS, 0, 2.4, -4.42, 2.0, 0.9, 0.05);
    put(m, base, BOX, DARK, 0, 0.75, -0.2, 1.2, 0.35, 8.6);
    put(m, base, BOX, 0x2e7d4f, 0, 2.0, 0.9, 2.5, 1.6, 6.0);
    put(m, base, BOX, 0xd9b45a, 0, 2.82, 0.9, 2.3, 0.08, 5.8);
    for (const sx of [-1, 1]) for (const z of [-3.6, 1.9, 3.3]) wheel(m, base, sx * 1.05, 0.5, z, 0.5, 0.38, TIRE, 0xbbbbbb);
  }
  /* ---------- pátio sul: máquinas do 3º galpão, barracão aberto, silos e elevador de grãos ---------- */
  function buildMachineYard(scene, add, mapItems, magSources) {
    const m = new Merger();
    const at = (x, z, h) => mat(x, 0, z, -h);
    const sbox = (x0, x1, y0, y1, z0, z1, label) => add({ type: 'box', minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1, label });
    // 3º galpão (fechado, x -47..-13, z 392..412): colheitadeira sem plataforma, plataforma na carreta, trator, adubo e bancada
    combineGeo(m, at(-39, 402, 0), false);
    sbox(-40.9, -37.1, 0, 4.9, 397.5, 406.5, 'colheitadeira');
    const hb = at(-21, 397.5, 0);
    put(m, hb, BOX, 0x555b60, 0, 0.75, 0, 8.4, 0.25, 2.0);                      // carreta
    for (const sx of [-3.2, 3.2]) for (const sz of [-0.9, 0.9]) wheel(m, hb, sx, 0.4, sz, 0.4, 0.25, TIRE, 0xbbbbbb);
    put(m, hb, BOX, 0xe8c32e, 0, 1.25, 0.2, 7.6, 0.7, 1.5);                     // plataforma de corte
    put(m, hb, BOX, 0xe8c32e, 0, 1.75, 0.8, 7.6, 1.0, 0.15);
    for (const sx of [-1, 1]) put(m, hb, CONE, 0xe8c32e, sx * 3.75, 1.25, -0.6, 0.25, 0.9, 0.25, 0, -Math.PI / 2);
    sbox(-25.4, -16.6, 0, 2.3, 396.3, 398.7, 'plataforma de corte');
    tractorGeo(m, at(-24, 407, Math.PI), 0x2f6fb0, false);
    sbox(-25.3, -22.7, 0, 3.0, 404.6, 409.4, 'trator');
    for (const [x, z] of [[-16, 409], [-17.4, 409], [-16, 410.4], [-17.4, 410.4]]) m.add(BOX, mat(x, 0.55, z, 0, 1.2, 1.1, 1.2), 0xf3f0e6); // big bags de adubo
    sbox(-18.1, -15.3, 0, 1.1, 408.3, 411.1, 'adubo');
    m.add(BOX, mat(-14.2, 0.45, 400, 0, 0.9, 0.9, 5), 0x6a4b33); m.add(BOX, mat(-14.2, 1.6, 400, 0, 0.3, 1.4, 5), 0x8a8f94); // bancada e painel
    sbox(-14.7, -13.7, 0, 2.3, 397.5, 402.5, 'bancada');

    // barracão aberto (x -2..30, z 392..412): só colunas e telhado
    const B = { x0: -2, x1: 30, z0: 392, z1: 412, eave: 5.2, ridge: 6.6 }, zc = (B.z0 + B.z1) / 2, ov = 0.7;
    const roofM = new Merger();
    const ey = B.eave - ov * (B.ridge - B.eave) / ((B.z1 - B.z0) / 2);
    roofM.quad([B.x0 - ov, ey, B.z1 + ov], [B.x1 + ov, ey, B.z1 + ov], [B.x1 + ov, B.ridge, zc], [B.x0 - ov, B.ridge, zc], null, 0x9aa3a8);
    roofM.quad([B.x1 + ov, ey, B.z0 - ov], [B.x0 - ov, ey, B.z0 - ov], [B.x0 - ov, B.ridge, zc], [B.x1 + ov, B.ridge, zc], null, 0x9aa3a8);
    scene.add(roofM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    add({ type: 'roof', x0: B.x0 - ov, x1: B.x1 + ov, z0: B.z0 - ov, z1: B.z1 + ov, zc, y0: ey, y1: B.ridge, label: 'telhado do barracão' });
    for (let x = B.x0; x <= B.x1 + 0.01; x += 8) for (const z of [B.z0, B.z1]) {
      m.add(BOX, mat(x, B.eave / 2, z, 0, 0.3, B.eave, 0.3), 0x3f4a52);
      sbox(x - 0.15, x + 0.15, 0, B.eave, z - 0.15, z + 0.15, 'coluna do barracão');
    }
    for (let x = B.x0; x <= B.x1 + 0.01; x += 8) { // tesouras
      m.add(BOX, mat(x, B.eave + 0.05, zc, 0, 0.12, 0.15, B.z1 - B.z0), 0x4f5a62);
      add({ type: 'seg', ax: x, ay: B.eave, az: B.z0, bx: x, by: B.eave, bz: B.z1, r: 0.1, label: 'tesoura do barracão' });
    }
    top(m, B.x0, B.x1, 0.035, B.z0, B.z1, 0x9a9a96);
    mapItems.boxes.push({ minX: B.x0, maxX: B.x1, minZ: B.z0, maxZ: B.z1 });
    grainTruckGeo(m, at(4, 402, 0));
    sbox(2.75, 5.25, 0, 2.9, 397.5, 406.1, 'caminhão graneleiro');
    tractorGeo(m, at(14, 399.5, 0), 0x2f8a3a, false);
    sbox(12.7, 15.3, 0, 3.0, 397.1, 401.9, 'trator');
    const pb = at(14, 404.5, 0);                                                    // plantadeira engatada
    put(m, pb, BOX, 0x2f6fb0, 0, 0.9, 0, 6.2, 0.2, 0.3);
    put(m, pb, BOX, 0x777777, 0, 0.8, -1.4, 0.2, 0.2, 2.4);
    for (let k = -2; k <= 2; k++) { put(m, pb, BOX, 0x2f6fb0, k * 1.25, 1.35, 0.3, 0.5, 0.7, 0.6); put(m, pb, CYL, 0x9a9a9a, k * 1.25, 0.35, 0.4, 0.33, 0.05, 0.33, 0, 0, Math.PI / 2); }
    sbox(10.8, 17.2, 0, 1.75, 403.3, 405.4, 'plantadeira');
    pickupGeo(m, at(24, 397.5, 0), 0x3d4b5c);
    sbox(23, 25, 0, 1.9, 394.9, 400.1, 'caminhonete');
    m.add(CYL, mat(24, 1.9, 407, 0, 1.0, 4.2, 1.0, 0, 0, Math.PI / 2), 0xb3201c);   // tanque de diesel no cavalete
    for (const sx of [-1.5, 1.5]) m.add(BOX, mat(24 + sx, 0.45, 407, 0, 0.2, 0.9, 1.6), 0x3a3a3a);
    sbox(21.9, 26.1, 0, 2.9, 406, 408, 'tanque de diesel');
    magSources.push({ x: B.x0, y: 1.5, z: zc, bx: B.x1, by: 1.5, bz: zc, rad: 3, r: 4, s: 0.35 });

    /* silo A: meio cheio de grão (soja a 9 m); dá para entrar pela porta de inspeção (oeste, 10 a 13,5 m)
       ou pela escotilha do telhado */
    const SA = { x: 45, z: 404, r: 7, H: 18, top: 21.5, hatch: 2.6, grain: 9, door: { a: Math.PI, hw: 1.6, y0: 10, y1: 13.5 } };
    // por fora chapa clara; por dentro escuro (a luz só entra pela porta e pela escotilha)
    const wallOut = new THREE.MeshLambertMaterial({ color: 0xc9cdd0 }), wallIn = new THREE.MeshBasicMaterial({ color: 0x3a3d40, side: THREE.BackSide });
    const both = (g) => { scene.add(new THREE.Mesh(g, wallOut), new THREE.Mesh(g, wallIn)); };
    const ring = (y0, y1, th0, thl) => { const g = new THREE.CylinderGeometry(SA.r, SA.r, y1 - y0, 48, 1, true, th0, thl); g.translate(SA.x, (y0 + y1) / 2, SA.z); both(g); };
    const gap = SA.door.hw / SA.r;
    ring(0, SA.door.y0, 0, Math.PI * 2); ring(SA.door.y0, SA.door.y1, Math.PI * 1.5 + gap, Math.PI * 2 - 2 * gap); ring(SA.door.y1, SA.H, 0, Math.PI * 2);
    const coneG = new THREE.CylinderGeometry(SA.hatch, SA.r + 0.3, SA.top - SA.H, 48, 1, true); coneG.translate(SA.x, (SA.H + SA.top) / 2, SA.z);
    scene.add(new THREE.Mesh(coneG, new THREE.MeshLambertMaterial({ color: 0xaeb3b6 })), new THREE.Mesh(coneG, wallIn));

    for (let y = 1.2; y < SA.H; y += 1.2) m.add(new THREE.TorusGeometry(SA.r + 0.09, 0.05, 4, 48), mat(SA.x, y, SA.z, 0, 1, 1, 1, Math.PI / 2), 0x8f9599); // anéis (aparência de chapa)
    // grão: superfície nivelada (dá para pousar)
    const grainM = new Merger();
    grainM.add(new THREE.CircleGeometry(SA.r - 0.1, 40), mat(SA.x, SA.grain, SA.z, 0, 1, 1, 1, -Math.PI / 2), 0xffffff);
    const grainTex = (() => { // grãos de soja (pontinhos)
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = '#6e5a34'; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1400; i++) { const v = 90 + Math.random() * 60 | 0; g.fillStyle = 'rgb(' + v + ',' + (v * 0.8 | 0) + ',' + (v * 0.45 | 0) + ')'; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 1.3 + Math.random(), 0, 7); g.fill(); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
    })();
    const grainMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: grainTex });
    scene.add(grainM.mesh(grainMat));
    TOD.on(() => { grainMat.color.setHex(TOD.pick(0xffffff, 0xb0a898, 0x2a2a2a)); wallIn.color.setHex(TOD.pick(0x3a3d40, 0x2e3033, 0x111213)); });
    add({ type: 'tube', x: SA.x, z: SA.z, r0: SA.r, r1: SA.r, y0: 0, y1: SA.H, t: 0.12, holes: [SA.door], label: 'parede do silo' });
    add({ type: 'tube', x: SA.x, z: SA.z, r0: SA.r + 0.3, r1: SA.hatch, y0: SA.H, y1: SA.top, t: 0.12, label: 'telhado do silo' });
    add({ type: 'frustum', x: SA.x, z: SA.z, y0: 0, y1: SA.grain, r0: SA.r - 0.12, r1: SA.r - 0.12, flat: true, label: 'grão no silo' });
    // escotilha aberta, guarda-corpo do telhado, escada e plataforma da porta
    m.add(BOX, mat(SA.x + SA.hatch + 0.9, SA.top + 0.7, SA.z, 0, 1.6, 0.06, 2.6, 0, -1.1), 0x8f9599);
    add({ type: 'box', minX: SA.x + SA.hatch + 0.3, maxX: SA.x + SA.hatch + 1.2, minY: SA.top, maxY: SA.top + 1.5, minZ: SA.z - 1.3, maxZ: SA.z + 1.3, label: 'tampa da escotilha' });
    const lx = SA.x - SA.r - 0.5;
    for (const dz of [-0.4, 0.4]) { m.add(BOX, mat(lx, SA.door.y0 / 2, SA.z + dz, 0, 0.06, SA.door.y0, 0.06), 0x6c7378); add({ type: 'seg', ax: lx, ay: 0, az: SA.z + dz, bx: lx, by: SA.door.y0, bz: SA.z + dz, r: 0.05, label: 'escada do silo' }); }
    for (let y = 0.4; y < SA.door.y0; y += 0.4) m.add(BOX, mat(lx, y, SA.z, 0, 0.04, 0.04, 0.8), 0x6c7378);
    m.add(BOX, mat(SA.x - SA.r - 0.9, SA.door.y0 - 0.08, SA.z, 0, 1.8, 0.12, 3.6), 0x6c7378);
    sbox(SA.x - SA.r - 1.8, SA.x - SA.r + 0.1, SA.door.y0 - 0.15, SA.door.y0, SA.z - 1.8, SA.z + 1.8, 'plataforma do silo');
    m.add(BOX, mat(SA.x - SA.r - 1.75, SA.door.y0 + 1.0, SA.z, 0, 0.05, 0.05, 3.6), 0x6c7378);
    add({ type: 'seg', ax: SA.x - SA.r - 1.75, ay: SA.door.y0 + 1, az: SA.z - 1.8, bx: SA.x - SA.r - 1.75, by: SA.door.y0 + 1, bz: SA.z + 1.8, r: 0.05, label: 'guarda-corpo' });
    for (const a of [0.6, 2.2, 3.8, 5.4]) { const fx = SA.x + Math.cos(a) * (SA.r + 0.6), fz = SA.z + Math.sin(a) * (SA.r + 0.6); m.add(CYL, mat(fx, 0.7, fz, -a, 0.6, 0.8, 0.6, 0, Math.PI / 2), 0x5b6168); sbox(fx - 0.6, fx + 0.6, 0, 1.4, fz - 0.6, fz + 0.6, 'aerador'); } // aeradores
    mapItems.circles.push({ x: SA.x, z: SA.z, r: SA.r });

    // silo B (fechado) e elevador de grãos com as bicas
    const SB = { x: 54, z: 388, r: 4.5, H: 14, top: 16.5 };
    m.add(new THREE.CylinderGeometry(SB.r, SB.r, SB.H, 40), mat(SB.x, SB.H / 2, SB.z), 0xc9cdd0);
    m.add(new THREE.ConeGeometry(SB.r + 0.25, SB.top - SB.H, 40), mat(SB.x, (SB.H + SB.top) / 2, SB.z), 0xaeb3b6);
    add({ type: 'frustum', x: SB.x, z: SB.z, y0: 0, y1: SB.H, r0: SB.r, r1: SB.r, label: 'silo' });
    add({ type: 'frustum', x: SB.x, z: SB.z, y0: SB.H, y1: SB.top, r0: SB.r + 0.25, r1: 0.25, label: 'telhado do silo' });
    mapItems.circles.push({ x: SB.x, z: SB.z, r: SB.r });
    const EL = { x: 36, z: 392, h: 26 };
    m.add(BOX, mat(EL.x, EL.h / 2, EL.z, 0, 1.2, EL.h, 1.2), 0xd9d4c4);
    m.add(BOX, mat(EL.x, EL.h + 0.6, EL.z, 0, 2, 1.2, 2), 0x9aa3a8);
    sbox(EL.x - 1, EL.x + 1, 0, EL.h + 1.2, EL.z - 1, EL.z + 1, 'elevador de grãos');
    const spout = (bx, by, bz) => {
      const a = new THREE.Vector3(EL.x, EL.h - 1, EL.z), b = new THREE.Vector3(bx, by, bz), L = a.distanceTo(b);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.add(new THREE.CylinderGeometry(0.18, 0.18, L, 8), new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), 0x8f9599);
      add({ type: 'seg', ax: a.x, ay: a.y, az: a.z, bx, by, bz, r: 0.2, label: 'bica do elevador' });
    };
    const dA = Math.hypot(EL.x - SA.x, EL.z - SA.z), kA = (SA.hatch + 0.3) / dA;
    spout(SA.x + (EL.x - SA.x) * kA, SA.top + 0.3, SA.z + (EL.z - SA.z) * kA);
    spout(SB.x, SB.top + 0.2, SB.z);
    for (const [cx, cz] of [[EL.x + 6, EL.z - 6], [EL.x - 6, EL.z + 6]]) add({ type: 'seg', ax: EL.x, ay: EL.h - 2, az: EL.z, bx: cx, by: 0, bz: cz, r: 0.03, label: 'cabo de aço' }); // estais
    const cab = new Merger();
    for (const [cx, cz] of [[EL.x + 6, EL.z - 6], [EL.x - 6, EL.z + 6]]) { const a = new THREE.Vector3(EL.x, EL.h - 2, EL.z), b = new THREE.Vector3(cx, 0, cz), L = a.distanceTo(b); cab.add(new THREE.CylinderGeometry(0.025, 0.025, L, 4), new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)), 0x333333); }
    scene.add(cab.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    magSources.push({ x: SA.x, y: 9, z: SA.z, rad: SA.r, r: 4, s: 0.5 }, { x: SB.x, y: 7, z: SB.z, rad: SB.r, r: 3, s: 0.4 });
    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  function machineMesh(scene, build) {
    const m = new Merger(); build(m);
    const mesh = new THREE.Mesh(m.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    scene.add(mesh);
    return mesh;
  }

  /* ---- animais (partes instanciadas; correm do drone) ---- */
  const B = new THREE.Matrix4(), L4 = new THREE.Matrix4(), M4 = new THREE.Matrix4();
  const Qt = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3(), Eu = new THREE.Euler();
  function herd(scene, spec, n, pen, R, dynamic) {
    const C = new THREE.Color();
    const parts = spec.parts.map((p) => {
      const mesh = new THREE.InstancedMesh(p.geo, p.mat, Math.max(1, n));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; if (n > 0) Lod.dyn(mesh); else mesh.count = 0;
      scene.add(mesh);
      return Object.assign({ mesh }, p);
    });
    const area = { x0: pen.x0 + 1, x1: pen.x1 - 1, z0: pen.z0 + 1, z1: pen.z1 - 1 }, rf = pen.roof;
    const pick = (a) => { const r = R() < 0.5 && rf ? { x0: Math.max(area.x0, rf.x0 + 1), x1: Math.min(area.x1, rf.x1 - 1), z0: Math.max(area.z0, rf.z0 + 1), z1: Math.min(area.z1, rf.z1 - 1) } : area; a.tx = r.x0 + R() * (r.x1 - r.x0); a.tz = r.z0 + R() * (r.z1 - r.z0); };
    const list = [];
    for (let i = 0; i < n; i++) {
      const col = spec.colors[Math.floor(R() * spec.colors.length)];
      parts.forEach((p) => { if (p.tint) p.mesh.setColorAt(i, C.setHex(p.tint === true ? col : p.tint(col))); });
      const a = { x: area.x0 + R() * (area.x1 - area.x0), z: area.z0 + R() * (area.z1 - area.z0), h: R() * 6.28, state: 'idle', t: R() * 6, phase: R() * 6, graze: R(), k: spec.k[0] + R() * (spec.k[1] - spec.k[0]), tx: 0, tz: 0, fh: 0 };
      a.obs = spec.obstacle ? spec.obstacle.map((o) => Object.assign({ type: 'sphere', x: 0, y: o.y, z: 0, r: o.r, label: spec.label }, {})) : [];
      a.obs.forEach((o) => dynamic.push(o));
      list.push(a);
    }
    parts.forEach((p) => { if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; });

    function update(dt, drone, time) {
      const near = drone && drone.rotor > 0.05 && drone.state !== 'off' && drone.state !== 'crashed' && drone.pos.y - (drone.groundY || 0) < 5;
      list.forEach((a, i) => {
        U.unstick(a, area, R, spec.bodyY || 0.6, (spec.body || 0.5) * 0.7);
        a.t -= dt;
        if (near) {
          const dx = a.x - drone.pos.x, dz = a.z - drone.pos.z, d = Math.hypot(dx, dz);
          if (d < spec.scare) { if (a.state !== 'flee') a.fh = headingOf(dx, dz) + (R() - 0.5) * 0.8; a.state = 'flee'; a.t = 2.5 + R() * 2; }
        }
        let sp = 0;
        if (a.state === 'flee') {
          if (a.t <= 0) { a.state = 'idle'; a.t = 2 + R() * 4; }
          else { a.h = angTo(a.h, a.fh, Math.min(1, dt * 6)); sp = spec.run; }
        } else if (a.state === 'walk') {
          const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
          if (d < 0.4 || a.t <= 0) { a.state = 'idle'; a.t = spec.idle[0] + R() * spec.idle[1]; }
          else { const want = headingOf(dx, dz); a.h = angTo(a.h, want, Math.min(1, dt * spec.turn)); if (Math.abs(Sim.angDiff(want, a.h)) < 0.7) sp = spec.walk; }
        } else if (a.t <= 0) { a.state = 'walk'; a.t = 12; pick(a); }
        if (sp > 0) {
          let nx = a.x + Math.sin(a.h) * sp * dt, nz = a.z - Math.cos(a.h) * sp * dt;
          if (nx < area.x0 || nx > area.x1) { a.fh = headingOf(-Math.sin(a.h), -Math.cos(a.h)); a.h = a.fh; nx = a.x; }
          if (nz < area.z0 || nz > area.z1) { a.fh = headingOf(Math.sin(a.h), Math.cos(a.h)); a.h = a.fh; nz = a.z; }
          // não atravessa coluna, cocho, parede nem cerca: vira para outro lado e escolhe outro destino
          const fr = spec.body || 0.5, lx = nx + Math.sin(a.h) * fr, lz = nz - Math.cos(a.h) * fr;
          const by = spec.bodyY || 0.6;
          if ((U.blocked(lx, lz, by, fr * 0.6) || U.blocked(nx, nz, by, fr * 0.55)) && !U.blocked(a.x, a.z, by, fr * 0.5)) {
            nx = a.x; nz = a.z;
            a.fh = a.h + Math.PI * (0.6 + R() * 0.8); a.h = angTo(a.h, a.fh, 0.5);
            if (a.state === 'walk') pick(a);
          }
          a.x = nx; a.z = nz; a.phase += dt * sp * spec.stride;
          if (a.state === 'flee' && spec.dust && Math.random() < dt * spec.dust) Dust.emit(a.x, 0.1, a.z, 1, { size: 0.35, grow: 1.5, spread: 0.3, up: 0.3, life: 1.2, alpha: 0.3, color: 0xa8916a });
        }
        const grazeWant = a.state === 'idle' ? 1 : 0;
        a.graze += (grazeWant - a.graze) * Math.min(1, dt * 1.5);
        const sw = sp > 0 ? Math.sin(a.phase) * spec.swing : 0;
        const peck = spec.peck && a.state === 'idle' ? Math.max(0, Math.sin(time * 9 + i)) : 0;
        Eu.set(0, -a.h, 0, 'YXZ'); Qt.setFromEuler(Eu); B.compose(Pv.set(a.x, 0, a.z), Qt, Sv.set(a.k, a.k, a.k));
        const g = spec.peck ? peck : a.graze;
        parts.forEach((p) => {
          const rx = (p.rx || 0) + (p.swing ? sw * p.swing : 0) + (p.grx ? g * p.grx : 0);
          Eu.set(rx, 0, 0, 'YXZ'); Qt.setFromEuler(Eu);
          L4.compose(Pv.set(p.x, p.y + (p.gy ? g * p.gy : 0), p.z + (p.gz ? g * p.gz : 0)), Qt, Sv.set(p.sx || 1, p.sy || p.sx || 1, p.sz || p.sx || 1));
          M4.multiplyMatrices(B, L4); p.mesh.setMatrixAt(i, M4);
        });
        if (a.obs.length) {
          const fx = Math.sin(a.h), fz = -Math.cos(a.h);
          a.obs.forEach((o, k) => { const off = spec.obstacle[k].off * a.k; o.x = a.x + fx * off; o.z = a.z + fz * off; Sim.addBounds(o); });
        }
      });
      U.separate(list, (spec.body || 0.5) * 0.6, (spec.body || 0.5) * 0.7, spec.bodyY || 0.6);
      parts.forEach((p) => { p.mesh.instanceMatrix.needsUpdate = true; });
    }
    update(0, null, 0);
    return { update, list };
  }
  function animalSpecs(R) {
    const white = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true });
    const cowTex = U.texture(U.canvas(256, 128, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#1e1e1e';
      for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(R() * 256, R() * 128, 10 + R() * 26, 8 + R() * 18, R() * 3, 0, Math.PI * 2); g.fill(); }
    }));
    const legG = (r0, r1, h) => { const gg = new THREE.CylinderGeometry(r0, r1, h, 6); gg.translate(0, -h / 2, 0); return gg; };
    // boi/vaca
    const cowHead = new Merger();
    cowHead.add(SPH, mat(0, 0, 0, 0, 0.2, 0.22, 0.32), 0xffffff);
    cowHead.add(SPH, mat(0, -0.06, -0.3, 0, 0.11, 0.07, 0.07), 0xe7b7a8);
    for (const sx of [-0.2, 0.2]) { cowHead.add(SPH, mat(sx, 0.12, 0.08, 0, 0.1, 0.04, 0.06), 0xffffff); cowHead.add(CONE, mat(sx * 0.6, 0.22, 0.05, 0, 0.035, 0.16, 0.035, 0, -sx * 3), 0xe8e0c8); }
    const neck = new THREE.CylinderGeometry(0.17, 0.22, 0.7, 8); neck.rotateX(-Math.PI / 2 + 0.5);
    const cow = {
      label: 'boi', body: 1.2, bodyY: 0.9, scare: 8, walk: 0.8, run: 3.2, turn: 1.4, stride: 5, swing: 0.45, idle: [6, 12], k: [0.9, 1.08], dust: 8,
      colors: [0xffffff, 0xa8693a, 0x3a3a3a, 0xf2e6d0, 0xa8693a],
      obstacle: [{ y: 1.05, r: 0.62, off: 0.5 }, { y: 1.05, r: 0.62, off: -0.5 }],
      parts: [
        { geo: SPH, mat: new THREE.MeshLambertMaterial({ map: cowTex }), x: 0, y: 1.05, z: 0, sx: 0.48, sy: 0.5, sz: 1.0, tint: true },
        { geo: neck, mat: white(), x: 0, y: 1.25, z: -0.95, tint: true, gy: -0.3, grx: -0.6 },
        { geo: cowHead.build(), mat: vc(), x: 0, y: 1.32, z: -1.18, rx: -0.25, gy: -0.72, gz: -0.1, grx: -0.85, tint: (c) => (c === 0xffffff ? 0xffffff : c) },
        { geo: legG(0.085, 0.07, 0.8), mat: white(), x: -0.25, y: 0.85, z: -0.6, swing: 1, tint: true },
        { geo: legG(0.085, 0.07, 0.8), mat: white(), x: 0.25, y: 0.85, z: -0.6, swing: -1, tint: true },
        { geo: legG(0.085, 0.07, 0.8), mat: white(), x: -0.25, y: 0.85, z: 0.6, swing: -1, tint: true },
        { geo: legG(0.085, 0.07, 0.8), mat: white(), x: 0.25, y: 0.85, z: 0.6, swing: 1, tint: true },
        { geo: legG(0.03, 0.02, 0.72), mat: white(), x: 0, y: 1.2, z: 0.95, rx: -0.2, tint: true },
      ],
    };
    // porco
    const pigHead = new Merger();
    pigHead.add(SPH, mat(0, 0, 0, 0, 0.21, 0.2, 0.23), 0xffffff);
    pigHead.add(CYL, mat(0, -0.03, -0.24, 0, 0.085, 0.09, 0.075, Math.PI / 2), 0xe58e86);
    for (const sx of [-0.1, 0.1]) pigHead.add(CONE, mat(sx, 0.17, 0.02, 0, 0.06, 0.13, 0.03, -0.4, sx * 4), 0xffffff);
    const pig = {
      label: 'porco', body: 0.6, bodyY: 0.45, scare: 7, walk: 0.6, run: 2.6, turn: 2, stride: 9, swing: 0.6, idle: [4, 9], k: [0.85, 1.1], dust: 6,
      colors: [0xf3b0a8, 0xf0a59c, 0xf7c4bc, 0xe9a092, 0x5a4a44],
      obstacle: [{ y: 0.5, r: 0.42, off: 0 }],
      parts: [
        { geo: SPH, mat: white(), x: 0, y: 0.55, z: 0, sx: 0.34, sy: 0.31, sz: 0.6, tint: true },
        { geo: pigHead.build(), mat: vc(), x: 0, y: 0.6, z: -0.66, gy: -0.25, grx: -0.5, tint: true },
        { geo: legG(0.06, 0.05, 0.4), mat: white(), x: -0.16, y: 0.4, z: -0.32, swing: 1, tint: true },
        { geo: legG(0.06, 0.05, 0.4), mat: white(), x: 0.16, y: 0.4, z: -0.32, swing: -1, tint: true },
        { geo: legG(0.06, 0.05, 0.4), mat: white(), x: -0.16, y: 0.4, z: 0.32, swing: -1, tint: true },
        { geo: legG(0.06, 0.05, 0.4), mat: white(), x: 0.16, y: 0.4, z: 0.32, swing: 1, tint: true },
        { geo: legG(0.02, 0.015, 0.18), mat: white(), x: 0, y: 0.68, z: 0.6, rx: -0.9, tint: true },
      ],
    };
    // galinha
    const henHead = new Merger();
    henHead.add(SPH, mat(0, 0, 0, 0, 0.065, 0.065, 0.065), 0xffffff);
    henHead.add(CONE, mat(0, -0.01, -0.08, 0, 0.025, 0.08, 0.025, -Math.PI / 2), 0xf2a33a);
    henHead.add(SPH, mat(0, 0.06, 0, 0, 0.018, 0.035, 0.045), 0xd8262a);
    const hen = {
      label: 'galinha', body: 0.2, bodyY: 0.3, scare: 6, walk: 0.5, run: 2.2, turn: 4, stride: 26, swing: 0.6, idle: [1, 3], k: [0.9, 1.1], peck: true, dust: 3,
      colors: [0xffffff, 0xa0522d, 0x3a3a3a, 0xd2a24c, 0xf5f0e6, 0x8b4513],
      parts: [
        { geo: SPH, mat: white(), x: 0, y: 0.3, z: 0, sx: 0.13, sy: 0.13, sz: 0.18, rx: -0.15, tint: true },
        { geo: henHead.build(), mat: vc(), x: 0, y: 0.46, z: -0.14, gy: -0.22, gz: -0.08, tint: true },
        { geo: CONE, mat: white(), x: 0, y: 0.38, z: 0.16, sx: 0.07, sy: 0.18, sz: 0.07, rx: 0.7, tint: true },
        { geo: legG(0.012, 0.012, 0.2), mat: new THREE.MeshLambertMaterial({ color: 0xf2a33a }), x: -0.04, y: 0.2, z: 0, swing: 1 },
        { geo: legG(0.012, 0.012, 0.2), mat: new THREE.MeshLambertMaterial({ color: 0xf2a33a }), x: 0.04, y: 0.2, z: 0, swing: -1 },
      ],
    };
    return { cow, pig, hen };
  }

  /* ================= montagem ================= */
  function build(scene, add, mapItems) {
    const R = U.rng(7777);
    const dynamic = [], magSources = [], dusty = [], walkers = [];
    const rect = (r) => ({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1 });

    /* ---- chão: pátio, talhões, palhada, terra arada ---- */
    const yardTex = groundTex(R, '#a8916a', (r) => 'hsl(32,' + (22 + r * 12) + '%,' + (44 + r * 14) + '%)');
    const plowTex = groundTex(R, '#7a5838', (r) => 'hsl(28,' + (30 + r * 15) + '%,' + (22 + r * 14) + '%)', 'rgba(40,25,10,.45)', 'rgba(160,120,80,.25)');
    const soilTex = groundTex(R, '#6f5236', (r) => 'hsl(30,' + (28 + r * 15) + '%,' + (20 + r * 12) + '%)', 'rgba(35,22,10,.35)');
    const stubTex = groundTex(R, '#c2a862', (r) => (r < 0.5 ? 'rgba(150,120,60,.6)' : 'rgba(230,210,140,.6)'), 'rgba(140,110,50,.35)');
    const mudTex = groundTex(R, '#5e4630', (r) => 'hsl(28,' + (25 + r * 10) + '%,' + (16 + r * 12) + '%)');
    plotMesh(scene, [YARD, { x0: COW.x0, x1: COW.x1, z0: COW.z0, z1: COW.z1 }, { x0: HEN.x0, x1: HEN.x1, z0: HEN.z0, z1: HEN.z1 }], 0.018, yardTex, 7);
    plotMesh(scene, [PIG], 0.02, mudTex, 5);
    plotMesh(scene, [PLOW], 0.025, plowTex, 8);
    plotMesh(scene, [CORN, SOY, CANE], 0.025, soilTex, 6);
    plotMesh(scene, [WHEAT, STUB], 0.025, stubTex, 6);
    mapItems.areas.push(
      Object.assign(rect(YARD), { color: 'rgba(170,150,110,.35)' }),
      Object.assign(rect(CORN), { color: 'rgba(200,190,90,.55)' }),
      Object.assign(rect(SOY), { color: 'rgba(90,170,80,.55)' }),
      Object.assign(rect(WHEAT), { color: 'rgba(225,200,110,.6)' }),
      Object.assign(rect(CANE), { color: 'rgba(120,185,90,.55)' }),
      Object.assign(rect(PLOW), { color: 'rgba(140,100,60,.6)' }),
      Object.assign(rect(STUB), { color: 'rgba(190,170,110,.45)' }),
      Object.assign(rect(PIG), { color: 'rgba(110,80,55,.5)' }),
    );
    // pivô no mapa: faixas que formam o círculo
    for (let i = 0; i < 14; i++) {
      const z0 = PIV.z - PIV.r + i * PIV.r * 2 / 14, z1 = z0 + PIV.r * 2 / 14, zc = (z0 + z1) / 2 - PIV.z;
      const hw = Math.sqrt(Math.max(0, PIV.r * PIV.r - zc * zc));
      mapItems.areas.push({ minX: PIV.x - hw, maxX: PIV.x + hw, minZ: z0, maxZ: z1, color: 'rgba(95,175,85,.55)' });
    }
    [YARD, PLOW, SOY, WHEAT, STUB, CORN, CANE, PIG, COW, HEN].forEach((r) => dusty.push(rect(r)));
    dusty.push({ x: PIV.x, z: PIV.z, r: PIV.r });

    /* ---- estradas de terra ---- */
    const rm = new Merger();
    for (const r of ROADS) {
      const b = r.dir === 'ns' ? { minX: r.c - r.half, maxX: r.c + r.half, minZ: r.a, maxZ: r.b } : { minX: r.a, maxX: r.b, minZ: r.c - r.half, maxZ: r.c + r.half };
      top(rm, b.minX, b.maxX, 0.03, b.minZ, b.maxZ, 0x9c7b52);
      mapItems.roads.push(Object.assign({ dirt: true }, b));
      dusty.push(b);
    }
    scene.add(rm.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---- plantações ---- */
    const cs = 1 / Math.sqrt(DENS);
    field(scene, crossGeo(1.3, 2.5), cornMat(), grid(CORN, 1.0 * cs, 1.4 * cs, R, 0.3), CORN, 2.5, R);
    field(scene, crossGeo(1.4, 3.3), caneMat(), grid(CANE, 1.3 * cs, 1.3 * cs, R, 0.4), CANE, 3.4, R);
    // crops altos viram obstáculo (hélice bate nas folhas); crop: true = não é telhado
    add({ type: 'box', minX: CORN.x0, maxX: CORN.x1, minY: 0, maxY: 2.0, minZ: CORN.z0, maxZ: CORN.z1, label: 'milharal', crop: true });
    add({ type: 'box', minX: CANE.x0, maxX: CANE.x1, minY: 0, maxY: 2.7, minZ: CANE.z0, maxZ: CANE.z1, label: 'canavial', crop: true });
    // soja em fileiras
    const soy = new Merger();
    for (let x = SOY.x0 + 0.6; x < SOY.x1 - 0.4; x += 0.9) soy.add(new THREE.CylinderGeometry(0.34, 0.34, SOY.z1 - SOY.z0 - 1.5, 8, 1, true, Math.PI / 2, Math.PI), mat(x, 0.03, (SOY.z0 + SOY.z1) / 2, 0, 1, 1.25, 1, Math.PI / 2), R() < 0.5 ? 0x4a8a2c : 0x55982f);
    scene.add(soy.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    add({ type: 'box', minX: SOY.x0 + 0.2, maxX: SOY.x1 - 0.1, minY: 0, maxY: 0.42, minZ: SOY.z0 + 0.7, maxZ: SOY.z1 - 0.7, label: 'soja', crop: true });
    // trigo: a colheitadeira corta (some) o que passa debaixo da plataforma
    const wsp = 1.0 * cs, wCols = Math.floor((WHEAT.x1 - WHEAT.x0) / wsp), wRows = Math.floor((WHEAT.z1 - WHEAT.z0) / wsp);
    const wpts = [];
    for (let r = 0; r < wRows; r++) for (let c = 0; c < wCols; c++) wpts.push([WHEAT.x0 + (c + 0.5) * wsp + (R() - 0.5) * 0.3, WHEAT.z0 + (r + 0.5) * wsp + (R() - 0.5) * 0.3]);
    const wheat = field(scene, crossGeo(1.1, 1.05), wheatMat(), wpts, WHEAT, 1.1, R);
    wheat.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const wMat = wpts.map((p, i) => { const m4 = new THREE.Matrix4(); wheat.getMatrixAt(i, m4); return m4; });
    const wCut = new Uint8Array(wpts.length), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    let wDirty = false, wFlush = 0;
    const regrow = () => { for (let i = 0; i < wpts.length; i++) if (wCut[i]) { wCut[i] = 0; wheat.setMatrixAt(i, wMat[i]); } wDirty = true; };
    const cutRect = (hx, hz, fx, fz, hl, hw) => {
      const ext = hl + hw;
      const c0 = Math.max(0, Math.floor((hx - ext - WHEAT.x0) / wsp)), c1 = Math.min(wCols - 1, Math.floor((hx + ext - WHEAT.x0) / wsp));
      const r0 = Math.max(0, Math.floor((hz - ext - WHEAT.z0) / wsp)), r1 = Math.min(wRows - 1, Math.floor((hz + ext - WHEAT.z0) / wsp));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * wCols + c; if (wCut[i]) continue;
        const dx = wpts[i][0] - hx, dz = wpts[i][1] - hz;
        if (Math.abs(dx * fx + dz * fz) <= hl && Math.abs(-dx * fz + dz * fx) <= hw) { wCut[i] = 1; wheat.setMatrixAt(i, ZERO); wDirty = true; }
      }
    };
    // palhada com fardos redondos
    const baleTex = U.texture(U.canvas(64, 64, (g) => { g.fillStyle = '#d8bd6a'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 300; i++) { g.fillStyle = R() < 0.5 ? '#c4a552' : '#ead48a'; g.fillRect(R() * 64, R() * 64, 1 + R() * 3, 1); } }));
    const bales = [];
    for (let i = 0; i < 18; i++) bales.push([STUB.x0 + 8 + R() * (STUB.x1 - STUB.x0 - 16), STUB.z0 + 6 + R() * (STUB.z1 - STUB.z0 - 12)]);
    const baleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 18), new THREE.MeshLambertMaterial({ map: baleTex }), bales.length); baleMesh.frustumCulled = false;
    bales.forEach(([x, z], i) => { baleMesh.setMatrixAt(i, mat(x, 0.75, z, R() * 6.28, 1, 1, 1, 0, Math.PI / 2)); add({ type: 'sphere', x, y: 0.75, z, r: 0.8, label: 'fardo de feno' }); });
    baleMesh.userData = { chunk: true, maxD: Lod.FAR_SMALL }; scene.add(baleMesh);

    /* ---- pivô central ---- */
    const rings = U.canvas(512, 512, (g) => {
      g.fillStyle = '#5e9a3c'; g.fillRect(0, 0, 512, 512);
      for (let r = 4; r < 256; r += 3) { g.strokeStyle = r % 2 ? 'rgba(40,80,25,.35)' : 'rgba(140,190,90,.25)'; g.lineWidth = 1.4; g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke(); }
      for (let i = 0; i < 2500; i++) { g.fillStyle = 'rgba(30,70,20,' + (0.15 + R() * 0.2) + ')'; g.fillRect(R() * 512, R() * 512, 2, 2); }
      for (let r = 40; r < 256; r += 42) { g.strokeStyle = 'rgba(110,85,55,.6)'; g.lineWidth = 2.5; g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke(); } // trilhas das rodas
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(PIV.r, 72), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(rings) }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(PIV.x, 0.028, PIV.z); scene.add(disc);
    if (DENS > 0.5) { // pés de feijão/soja baixos no círculo
      const pts = []; const N = Math.round(2600 * DENS);
      while (pts.length < N) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * (PIV.r - 2); pts.push([PIV.x + Math.cos(a) * r, PIV.z + Math.sin(a) * r]); }
      field(scene, crossGeo(0.7, 0.6), bushMat(), pts, { x0: PIV.x - PIV.r, x1: PIV.x + PIV.r, z0: PIV.z - PIV.r, z1: PIV.z + PIV.r }, 0.6, R);
    }
    const GALV = 0xb8bec2;
    const rod = (m, a, b, r, col) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
      m.add(CYL6, new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(r, len, r)), col);
    };
    // centro (fixo)
    const pc = new Merger();
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) rod(pc, [PIV.x + sx * 1.6, 0, PIV.z + sz * 1.6], [PIV.x, 5.2, PIV.z], 0.07, GALV);
    pc.add(CYL, mat(PIV.x, 2.8, PIV.z, 0, 0.25, 5.6, 0.25), GALV);
    pc.add(BOX, mat(PIV.x + 0.5, 1.3, PIV.z, 0, 0.5, 0.9, 0.35), 0x7d8b99);
    pc.add(new THREE.CylinderGeometry(1.8, 1.8, 0.25, 16), mat(PIV.x, 0.12, PIV.z), 0xb0aca4);
    scene.add(pc.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    add({ type: 'frustum', x: PIV.x, z: PIV.z, y0: 0, y1: 5.7, r0: 1.7, r1: 0.4, label: 'pivô central' });
    mapItems.circles.push({ x: PIV.x, z: PIV.z, r: 1.8 });
    magSources.push({ x: PIV.x, y: 0, z: PIV.z, bx: PIV.x, by: 5.5, bz: PIV.z, rad: 1.5, r: 8, s: 0.6 });
    // braço (gira em volta do centro): local +x é o braço
    const am = new Merger(), Y0 = 4.3, T = PIV.towers;
    rod(am, [0, Y0, 0], [PIV.len, Y0, 0], 0.09, GALV);
    let a0 = 0;
    for (const b0 of T) {
      const N = 6, pts = [];
      for (let k = 0; k <= N; k++) { const t = k / N, x = a0 + (b0 - a0) * t; pts.push([x, Y0 - 1.25 * Math.sin(Math.PI * t), 0]); }
      for (let k = 0; k < N; k++) for (const sz of [-0.45, 0.45]) {
        rod(am, [pts[k][0], pts[k][1], sz], [pts[k + 1][0], pts[k + 1][1], sz], 0.025, GALV);
        rod(am, [pts[k][0], Y0, 0], [pts[k + 1][0], pts[k + 1][1], sz], 0.02, GALV);
      }
      // torre em A com duas rodas
      for (const sz of [-1.6, 1.6]) rod(am, [b0, Y0, 0], [b0, 0.7, sz], 0.06, GALV);
      rod(am, [b0, 0.7, -1.8], [b0, 0.7, 1.8], 0.07, GALV);
      for (const sz of [-1.8, 1.8]) wheel(am, null, b0, 0.62, sz, 0.62, 0.4, TIRE, 0x8a8a8a);
      am.add(BOX, mat(b0, 0.95, 0, 0, 0.35, 0.3, 0.5), 0x5a6570);
      a0 = b0;
    }
    rod(am, [T[T.length - 1], Y0, 0], [PIV.len, Y0 - 0.3, 0], 0.05, GALV);
    for (let x = 4; x <= PIV.len - 1; x += 3) { rod(am, [x, Y0, 0], [x, 1.75, 0], 0.012, 0x333333); am.add(CONE, mat(x, 1.68, 0, 0, 0.09, 0.12, 0.09), 0x2b5d8a); }
    am.add(CONE, mat(PIV.len + 0.3, Y0 + 0.15, 0, 0, 0.12, 0.6, 0.12, 0, -1.1), 0x2b5d8a);
    const arm = new THREE.Mesh(am.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    arm.position.set(PIV.x, 0, PIV.z); scene.add(arm);
    const pivDyn = { truss: { type: 'seg', ax: PIV.x, ay: 3.75, az: PIV.z, bx: 0, by: 3.75, bz: 0, r: 0.75, label: 'braço do pivô' }, towers: T.map(() => ({ type: 'frustum', x: 0, z: 0, y0: 0, y1: Y0, r0: 1.9, r1: 0.35, label: 'torre do pivô' })) };
    dynamic.push(pivDyn.truss, ...pivDyn.towers);
    const water = Dust.system(scene, U.quality === 'leve' ? 450 : U.quality === 'medio' ? 1000 : 1700);
    const SECTIONS = 6;
    const sec = Array.from({ length: SECTIONS }, () => ({ on: R() < 0.5, t: 3 + R() * 15 }));
    let pivAng = R() * Math.PI * 2;
    const PIV_W = 2 * Math.PI / 420; // uma volta a cada 7 minutos

    /* ---- galpões ---- */
    const corrug = U.texture(U.canvas(64, 64, (g) => {
      for (let x = 0; x < 64; x++) { const k = 0.5 + 0.5 * Math.sin(x / 64 * Math.PI * 2 * 4); g.fillStyle = 'rgb(' + Math.round(168 + k * 40) + ',' + Math.round(174 + k * 40) + ',' + Math.round(178 + k * 40) + ')'; g.fillRect(x, 0, 1, 64); }
    }));
    const wallsM = new Merger(), roofM = new Merger(), inner = new Merger(), lampM = new Merger();
    const face = (m, ax, az, bx, bz, y0, y1) => m.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [0, y0 / 2, Math.hypot(bx - ax, bz - az) / 2, y1 / 2], 0xffffff);
    const lampPos = [];
    SHEDS.forEach((s, si) => {
      const x0 = s.cx - s.w / 2, x1 = s.cx + s.w / 2, z0 = s.cz - s.d / 2, z1 = s.cz + s.d / 2, t = 0.3;
      const [dn, hn] = DOOR_N, [ds, hs] = DOOR_S;
      // paredes visuais (com os portões abertos)
      face(wallsM, x0, z0, s.cx - dn / 2, z0, 0, WALL_H); face(wallsM, s.cx + dn / 2, z0, x1, z0, 0, WALL_H); face(wallsM, s.cx - dn / 2, z0, s.cx + dn / 2, z0, hn, WALL_H);
      face(wallsM, x1, z1, s.cx + ds / 2, z1, 0, WALL_H); face(wallsM, s.cx - ds / 2, z1, x0, z1, 0, WALL_H); face(wallsM, s.cx + ds / 2, z1, s.cx - ds / 2, z1, hs, WALL_H);
      face(wallsM, x0, z1, x0, z0, 0, WALL_H); face(wallsM, x1, z0, x1, z1, 0, WALL_H);
      wallsM.triangle([x1, WALL_H, z0], [x1, WALL_H, z1], [x1, WALL_H + RIDGE, s.cz], 0xc4c9cc);
      wallsM.triangle([x0, WALL_H, z1], [x0, WALL_H, z0], [x0, WALL_H + RIDGE, s.cz], 0xc4c9cc);
      // telhado de duas águas (cumeeira em x)
      const ov = 0.6, ey = WALL_H - ov * RIDGE / (s.d / 2), RC = si ? 0x8a3b2a : 0x6f7a82;
      roofM.quad([x0 - ov, ey, z1 + ov], [x1 + ov, ey, z1 + ov], [x1 + ov, WALL_H + RIDGE, s.cz], [x0 - ov, WALL_H + RIDGE, s.cz], null, RC);
      roofM.quad([x1 + ov, ey, z0 - ov], [x0 - ov, ey, z0 - ov], [x0 - ov, WALL_H + RIDGE, s.cz], [x1 + ov, WALL_H + RIDGE, s.cz], null, RC);
      // forro, piso de concreto, colunas, portões enrolados
      inner.quad([x0, 6.8, z0], [x1, 6.8, z0], [x1, 6.8, z1], [x0, 6.8, z1], null, 0xe4e2dc);
      top(inner, x0, x1, 0.035, z0, z1, 0x9a9a96);
      for (const [px, pz] of [[s.cx - dn / 2, z0], [s.cx + dn / 2, z0], [s.cx - ds / 2, z1], [s.cx + ds / 2, z1]]) inner.add(BOX, mat(px, WALL_H / 2, pz, 0, 0.3, WALL_H, 0.35), 0x3f4a52);
      inner.add(CYL, mat(s.cx, hn + 0.3, z0 - 0.2, 0, 0.3, dn, 0.3, 0, Math.PI / 2), 0x8c9399);
      inner.add(CYL, mat(s.cx, hs + 0.3, z1 + 0.2, 0, 0.3, ds, 0.3, 0, Math.PI / 2), 0x8c9399);
      for (let x = x0 + 5; x < x1 - 2; x += 5) inner.add(BOX, mat(x, 6.7, s.cz, 0, 0.15, 0.2, s.d), 0x4f5a62); // tesouras
      // colisão: paredes com os vãos dos portões, forro (tira o GPS) e telhado
      const box = (ax, bx, ay, by, az, bz, label) => add({ type: 'box', minX: ax, maxX: bx, minY: ay, maxY: by, minZ: az, maxZ: bz, label: label || 'parede do galpão' });
      box(x0, x0 + t, 0, WALL_H, z0, z1); box(x1 - t, x1, 0, WALL_H, z0, z1);
      box(x0, s.cx - dn / 2, 0, WALL_H, z0, z0 + t); box(s.cx + dn / 2, x1, 0, WALL_H, z0, z0 + t); box(s.cx - dn / 2, s.cx + dn / 2, hn, WALL_H, z0, z0 + t, 'portão do galpão');
      box(x0, s.cx - ds / 2, 0, WALL_H, z1 - t, z1); box(s.cx + ds / 2, x1, 0, WALL_H, z1 - t, z1); box(s.cx - ds / 2, s.cx + ds / 2, hs, WALL_H, z1 - t, z1, 'portão do galpão');
      box(x0, x1, 6.75, WALL_H, z0, z1, 'forro do galpão');
      add({ type: 'roof', x0: x0 - ov, x1: x1 + ov, z0: z0 - ov, z1: z1 + ov, zc: s.cz, y0: ey, y1: WALL_H + RIDGE, label: 'telhado do galpão' });
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      magSources.push({ x: x0, y: 3.5, z: s.cz, bx: x1, by: 3.5, bz: s.cz, rad: s.d / 2, r: 5, s: 0.45 });
      // luminárias
      for (let k = 0; k < 3; k++) { const lx = x0 + s.w * (k + 1) / 4; lampM.add(BOX, mat(lx, 6.72, s.cz, 0, 1.2, 0.1, 0.4), 0xffffff); lampPos.push([lx, s.cz]); }
      lampM.add(BOX, mat(s.cx, hn + 0.7, z0 - 0.15, 0, 0.6, 0.15, 0.25), 0xffffff); lampPos.push([s.cx, z0 - 4]);
    });
    scene.add(new THREE.Mesh(wallsM.build(), new THREE.MeshLambertMaterial({ map: corrug, vertexColors: true, side: THREE.DoubleSide })));
    scene.add(roofM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(inner.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x888888 });
    scene.add(lampM.mesh(lampMat));
    const poolMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const pools = new Merger();
    lampPos.forEach(([x, z]) => pools.add(new THREE.CircleGeometry(4, 20), mat(x, 0.05, z, 0, 1, 1, 1, -Math.PI / 2), 0xffffff));
    const poolMesh = pools.mesh(poolMat); scene.add(poolMesh);
    TOD.on(() => { const n = TOD.mode !== 'day'; lampMat.color.setHex(n ? 0xfff4d6 : 0x8a8a8a); poolMat.opacity = TOD.pick(0, 0.14, 0.24); poolMesh.visible = n; });

    // máquinas paradas dentro dos galpões
    const parked = new Merger();
    const at = (x, z, h) => mat(x, 0, z, -h);
    combineGeo(parked, at(-31, 367, 0), true);
    tractorGeo(parked, at(-17, 368, 0), 0x2f8a3a, false);
    sprayerGeo(parked, at(13.5, 367, 0), true);
    tractorGeo(parked, at(26.5, 368, Math.PI), 0xc0392b, false);
    for (const [x, z] of [[29, 357.5], [31, 357.5], [29, 359.2]]) parked.add(BOX, mat(x, 0.6, z, 0, 1.6, 1.2, 1.4), 0xe8dcc0); // sacarias
    scene.add(parked.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const sbox = (o) => add(Object.assign({ type: 'box', label: 'máquina' }, o));
    sbox({ minX: -33.2, maxX: -28.8, minY: 0, maxY: 4.9, minZ: 362.6, maxZ: 371.6, label: 'colheitadeira' });
    sbox({ minX: -34.8, maxX: -27.2, minY: 0, maxY: 1.7, minZ: 361.2, maxZ: 363.4, label: 'plataforma da colheitadeira' });
    sbox({ minX: -18.3, maxX: -15.7, minY: 0, maxY: 3.0, minZ: 365.8, maxZ: 370.4, label: 'trator' });
    sbox({ minX: 11.6, maxX: 15.4, minY: 0, maxY: 4.0, minZ: 364.3, maxZ: 373.5, label: 'pulverizador' });
    sbox({ minX: 25.2, maxX: 27.8, minY: 0, maxY: 3.0, minZ: 365.8, maxZ: 370.4, label: 'trator' });
    sbox({ minX: 28.2, maxX: 31.8, minY: 0, maxY: 1.2, minZ: 356.9, maxZ: 359.9, label: 'sacaria' });
    buildMachineYard(scene, add, mapItems, magSources);

    /* ---- áreas cobertas dos animais, cercas e cochos ---- */
    const shelterM = new Merger(), posts = [], railM = new Merger();
    const shelter = (p, color) => {
      const r = p.roof, zc = (r.z0 + r.z1) / 2;
      shelterM.quad([r.x0, r.y0, r.z1], [r.x1, r.y0, r.z1], [r.x1, r.y1, zc], [r.x0, r.y1, zc], null, color);
      shelterM.quad([r.x1, r.y0, r.z0], [r.x0, r.y0, r.z0], [r.x0, r.y1, zc], [r.x1, r.y1, zc], null, color);
      add({ type: 'roof', x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, zc, y0: r.y0 - 0.1, y1: r.y1, label: 'cobertura' });
      const n = Math.max(2, Math.round((r.x1 - r.x0) / 5));
      for (let i = 0; i <= n; i++) for (const z of [r.z0 + 0.3, r.z1 - 0.3]) {
        const x = r.x0 + 0.3 + (r.x1 - r.x0 - 0.6) * i / n;
        posts.push([x, z, r.y0]);
        add({ type: 'frustum', x, z, y0: 0, y1: r.y0, r0: 0.12, r1: 0.1, label: 'poste da cobertura' });
      }
      top(shelterM, r.x0 + 0.5, r.x1 - 0.5, 0.04, r.z0 + 0.5, r.z1 - 0.5, 0xc8b06a); // palha no chão
      mapItems.boxes.push({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1 });
    };
    shelter(PIG, 0x9a3a28); shelter(HEN, 0x6b4a3a); shelter(COW, 0x5d6166);
    // cochos e bebedouros
    for (const [x, z, w, d, col] of [[111, 394, 34, 0.9, 0x8e9499], [79, 345, 20, 0.7, 0x777e83], [117, 342, 18, 0.5, 0x9a7a52]]) {
      shelterM.add(BOX, mat(x, 0.3, z, 0, w, 0.6, d), col);
      add({ type: 'box', minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: 0.6, minZ: z - d / 2, maxZ: z + d / 2, label: 'cocho' });
    }
    for (let k = 0; k < 8; k++) shelterM.add(BOX, mat(105.5 + k * 3, 0.9, 334.9, 0, 2.6, 0.9, 0.9), 0xb08a5a); // ninhos
    for (let k = 0; k <= 8; k++) shelterM.add(BOX, mat(104.2 + k * 3, 0.225, 334.9, 0, 0.12, 0.45, 0.8), 0x7a5c3a); // pés dos ninhos
    add({ type: 'box', minX: 104, maxX: 128.5, minY: 0, maxY: 1.35, minZ: 334.4, maxZ: 335.4, label: 'ninhos' });
    scene.add(shelterM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const fence = (x0, z0, x1, z1, h, gap) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.5)), ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) posts.push([x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, h + 0.15]);
      const segs = gap ? [[0, 0.44], [0.56, 1]] : [[0, 1]];
      for (const [a, b] of segs) {
        const ax = x0 + (x1 - x0) * a, az = z0 + (z1 - z0) * a, bx = x0 + (x1 - x0) * b, bz = z0 + (z1 - z0) * b;
        for (const y of h > 1.2 ? [0.4, 0.9, 1.4] : [0.45, h]) railM.add(BOX, mat((ax + bx) / 2, y, (az + bz) / 2, ang, 0.06, 0.08, len * (b - a)), 0xb79b74);
        add({ type: 'seg', ax, ay: h, az, bx, by: h, bz, r: 0.06, label: 'cerca' });
        for (const y of h > 1.2 ? [0.4, 0.9] : [0.45]) add({ type: 'seg', ax, ay: y, az, bx, by: y, bz, r: 0.06, label: 'cerca' });
      }
    };
    const pen = (p, gap) => {
      fence(p.x0, p.z0, p.x1, p.z0, p.rail, gap === 'n'); fence(p.x1, p.z0, p.x1, p.z1, p.rail, gap === 'e');
      fence(p.x1, p.z1, p.x0, p.z1, p.rail, gap === 's'); fence(p.x0, p.z1, p.x0, p.z0, p.rail, gap === 'w');
      mapItems.fences.push({ x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 });
    };
    pen(PIG, 'w'); pen(HEN, 's'); pen(COW, 'w');
    const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.08, 1, 6), new THREE.MeshLambertMaterial({ color: 0x8a6d4a }), posts.length); postMesh.frustumCulled = false;
    posts.forEach(([x, z, h], i) => postMesh.setMatrixAt(i, mat(x, h / 2, z, 0, 1, h, 1)));
    postMesh.userData = { chunk: true, maxD: Lod.FAR_SMALL }; scene.add(postMesh);
    scene.add(railM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---- animais ---- */
    const specs = animalSpecs(R), L = DENS < 0.5;
    const HN = (pc, leve) => { const a = U.dens.animals; if (!a) return 0; return Math.max(1, Math.round((U.phone ? Math.max(3, Math.round(pc * U.crowd)) : L ? leve : pc) * a)); }; // no celular: fração do PC no Alto; × ajuste de quantidade
    const herds = [herd(scene, specs.cow, HN(10, 6), COW, R, dynamic), herd(scene, specs.pig, HN(12, 7), PIG, R, dynamic), herd(scene, specs.hen, HN(28, 14), HEN, R, dynamic)];

    /* ---- máquinas trabalhando ---- */
    const combine = new THREE.Group();
    combine.add(machineMesh(scene, (m) => combineGeo(m, null, true)));
    const reel = new THREE.Mesh(reelGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    reel.position.set(0, 1.55, -5.5); combine.add(reel); scene.add(combine);
    const cPts = [], LANE_W = 7.2, nL = Math.floor((WHEAT.z1 - WHEAT.z0) / LANE_W);
    for (let i = 0; i < nL; i++) { const z = WHEAT.z0 + LANE_W * (i + 0.5); cPts.push(i % 2 ? [WHEAT.x1 + 6, z] : [WHEAT.x0 - 6, z], i % 2 ? [WHEAT.x0 - 6, z] : [WHEAT.x1 + 6, z]); }
    const cPath = lanePath(cPts, 0.001);
    const START_LANE = Math.floor(nL * 0.45);
    let cS = 0; for (let i = 0; i < START_LANE * 2; i++) cS += Math.hypot(cPts[i + 1][0] - cPts[i][0], cPts[i + 1][1] - cPts[i][1]);
    for (let i = 0; i < wpts.length; i++) if (wpts[i][1] < WHEAT.z0 + START_LANE * LANE_W) { wCut[i] = 1; wheat.setMatrixAt(i, ZERO); }
    wheat.instanceMatrix.needsUpdate = true;
    let cHalf = cS < cPath.total / 2;
    const cm = { h: 0, init: false, body: { type: 'box', label: 'colheitadeira' }, head: { type: 'box', label: 'plataforma da colheitadeira' }, x: 0, z: 0, y: 2.5, v: 1.5, working: true };
    Sfx.source('harvester', cm);
    dynamic.push(cm.body, cm.head);

    const tractor = machineMesh(scene, (m) => tractorGeo(m, null, 0xc0392b, true));
    const tPts = []; let flip = false;
    for (let z = PLOW.z0 + 4; z <= PLOW.z1 - 3; z += 6) { tPts.push(flip ? [PLOW.x1 - 5, z] : [PLOW.x0 + 5, z], flip ? [PLOW.x0 + 5, z] : [PLOW.x1 - 5, z]); flip = !flip; }
    const tPath = lanePath(tPts, 0.001);
    const tm = { s: R() * tPath.total, h: 0, init: false, box: { type: 'box', label: 'trator' }, x: 0, z: 0, y: 1.5, v: 2.4 };
    Sfx.source('tractor', tm);
    dynamic.push(tm.box);

    const sprayer = machineMesh(scene, (m) => sprayerGeo(m, null, false));
    const sPts = [];
    for (let i = 0, x = SOY.x0 + 12; x <= SOY.x1 - 2; x += 24, i++) sPts.push(i % 2 ? [x, SOY.z1 - 4] : [x, SOY.z0 + 4], i % 2 ? [x, SOY.z0 + 4] : [x, SOY.z1 - 4]);
    const sPath = lanePath(sPts, 0.001);
    const sm = { s: R() * sPath.total, h: 0, init: false, body: { type: 'box', label: 'pulverizador' }, boom: { type: 'box', label: 'barra do pulverizador' }, x: 0, z: 0, y: 1.8, v: 3.2 };
    Sfx.source('tractor', sm);
    dynamic.push(sm.body, sm.boom);

    const pickup = machineMesh(scene, (m) => pickupGeo(m, null, 0xe8e4da));
    const pPath = lanePath([[55, 238], [55, 322], [-60, 322], [-60, 632]], 1.6);
    const pm = { s: R() * pPath.total, h: 0, init: false, box: { type: 'box', label: 'caminhonete' }, x: 0, z: 0, y: 0.8, v: 7 };
    Sfx.source('pickup', pm);
    dynamic.push(pm.box);

    // caminhão esperando os grãos
    const truck = new Merger(); grainTruckGeo(truck, at(58, 586, 0)); // fora da volta da colheitadeira (ela vira em x = 46 com a plataforma de 9 m)
    scene.add(truck.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    add({ type: 'box', minX: 56.6, maxX: 59.4, minY: 0, maxY: 3.2, minZ: 581.5, maxZ: 591, label: 'caminhão' });

    walkers.push({ kind: 'wander', area: { x0: -50, x1: 50, z0: 328, z1: 350 } });
    walkers.push({ kind: 'wander', area: { x0: -38, x1: 30, z0: 330, z1: 348 } });
    walkers.push({ kind: 'line', a: [61.5, 378], b: [61.5, 420] });

    /* ================= movimento ================= */
    const QF = DENS;
    let time = 0;
    function update(dt, drone, wind) {
      time += dt;
      // pivô
      pivAng += PIV_W * dt;
      arm.rotation.y = pivAng;
      const ca = Math.cos(pivAng), sa = -Math.sin(pivAng);
      pivDyn.truss.bx = PIV.x + ca * PIV.len; pivDyn.truss.bz = PIV.z + sa * PIV.len; Sim.addBounds(pivDyn.truss);
      pivDyn.towers.forEach((o, k) => { o.x = PIV.x + ca * T[k]; o.z = PIV.z + sa * T[k]; Sim.addBounds(o); });
      const seg = (PIV.len - 6) / SECTIONS;
      sec.forEach((s, k) => {
        s.t -= dt;
        if (s.t <= 0) { s.on = !s.on; s.t = s.on ? 6 + R() * 22 : 4 + R() * 18; }
        if (!s.on) return;
        const n = 150 * QF * dt;
        for (let j = 0; j < 3; j++) {
          const r = 6 + seg * (k + R());
          water.emit(PIV.x + ca * r, 1.6, PIV.z + sa * r, n / 3, { color: 0xdcecff, size: 0.16, grow: 0.8, spread: 0.25, up: 0.9, out: 2.6, g: 9.8, drag: 0.3, life: 0.85, alpha: 0.55 });
        }
        if (k === SECTIONS - 1) water.emit(PIV.x + ca * (PIV.len + 0.5), 4.5, PIV.z + sa * (PIV.len + 0.5), 45 * QF * dt, { color: 0xe6f2ff, size: 0.28, grow: 1.4, spread: 0.1, up: 4, out: 0.6, vx: ca * 7, vz: sa * 7, g: 9.8, drag: 0.15, life: 1.5, alpha: 0.45 });
      });
      water.update(dt, wind);

      // colheitadeira (corta o trigo; o campo volta a crescer quando termina)
      cS += 1.8 * dt;
      const half = (((cS % cPath.total) + cPath.total) % cPath.total) < cPath.total / 2;
      if (half !== cHalf) { cHalf = half; regrow(); }
      const cp = along(cPath, cS);
      cm.h = cm.init ? angTo(cm.h, cp.h, Math.min(1, dt * 1.6)) : cp.h; cm.init = true;
      combine.position.set(cp.x, 0, cp.z); combine.rotation.y = -cm.h; cm.x = cp.x; cm.z = cp.z;
      reel.rotation.x -= dt * 2.2;
      const fx = Math.sin(cm.h), fz = -Math.cos(cm.h);
      const inField = cp.x > WHEAT.x0 - 1 && cp.x < WHEAT.x1 + 1;
      cutRect(cp.x + fx * 5.0, cp.z + fz * 5.0, fx, fz, 1.1, 3.9);
      if (wDirty) { wFlush -= dt; if (wFlush <= 0) { wheat.instanceMatrix.needsUpdate = true; wDirty = false; wFlush = 0.15; } }
      aabb(cm.body, cp.x, cp.z, cm.h, 4.0, 1.8, 0, 4.9, -0.5); aabb(cm.head, cp.x, cp.z, cm.h, 1.1, 3.9, 0, 1.7, 5.0);
      if (inField) {
        Dust.emit(cp.x - fx * 4.6, 1.4, cp.z - fz * 4.6, 14 * QF * dt, { color: 0xd9c27a, size: 0.5, grow: 2.2, spread: 1.0, up: 0.6, out: 1.4, life: 2.6, alpha: 0.4 });
        Dust.emit(cp.x + fx * 5.2, 0.6, cp.z + fz * 5.2, 8 * QF * dt, { color: 0xb8a070, size: 0.6, grow: 2, spread: 3, up: 0.8, life: 2.2, alpha: 0.28 });
      }

      // trator arando
      tm.s += 2.4 * dt;
      const tp = along(tPath, tm.s);
      tm.h = tm.init ? angTo(tm.h, tp.h, Math.min(1, dt * 2.2)) : tp.h; tm.init = true;
      tractor.position.set(tp.x, 0, tp.z); tractor.rotation.y = -tm.h; tm.x = tp.x; tm.z = tp.z;
      aabb(tm.box, tp.x, tp.z, tm.h, 2.6, 1.4, 0, 3.0, -0.6);
      Dust.emit(tp.x - Math.sin(tm.h) * 3.3, 0.3, tp.z + Math.cos(tm.h) * 3.3, 12 * QF * dt, { size: 0.7, grow: 2.2, spread: 1.2, up: 0.6, life: 3, alpha: 0.32, color: 0x9a7a52 });

      // pulverizador (névoa clara na barra)
      sm.s += 3.2 * dt;
      const sp = along(sPath, sm.s);
      sm.h = sm.init ? angTo(sm.h, sp.h, Math.min(1, dt * 1.8)) : sp.h; sm.init = true;
      sprayer.position.set(sp.x, 0, sp.z); sprayer.rotation.y = -sm.h; sm.x = sp.x; sm.z = sp.z;
      aabb(sm.body, sp.x, sp.z, sm.h, 2.9, 1.8, 0, 4.0, 0); aabb(sm.boom, sp.x, sp.z, sm.h, 0.2, 12, 1.0, 1.9, -2.9);
      const sfx = Math.sin(sm.h), sfz = -Math.cos(sm.h);
      if (sp.z > SOY.z0 + 2 && sp.z < SOY.z1 - 2) for (let j = 0; j < 2; j++) {
        const u = (R() - 0.5) * 23;
        Dust.emit(sp.x - sfx * 2.9 - sfz * u, 0.9, sp.z - sfz * 2.9 + sfx * u, 10 * QF * dt, { color: 0xf0f4f6, size: 0.35, grow: 2, spread: 0.3, up: -0.2, life: 1.4, alpha: 0.22, drag: 2 });
      }

      // caminhonete na estrada de terra
      pm.s += 7 * dt;
      const pp = along(pPath, pm.s);
      pm.h = pm.init ? angTo(pm.h, pp.h, Math.min(1, dt * 5)) : pp.h; pm.init = true;
      pickup.position.set(pp.x, 0, pp.z); pickup.rotation.y = -pm.h; pm.x = pp.x; pm.z = pp.z;
      aabb(pm.box, pp.x, pp.z, pm.h, 2.7, 1.0, 0, 1.9, 0);
      Dust.emit(pp.x - Math.sin(pm.h) * 2.8, 0.4, pp.z + Math.cos(pm.h) * 2.8, 22 * QF * dt, { size: 0.9, grow: 2.4, spread: 0.8, up: 0.7, life: 3.5, alpha: 0.33, color: 0xb39a74 });

      // animais
      herds.forEach((hd) => hd.update(dt, drone, time));
    }
    update(0, null, null);

    return { trees: [], walkers, dynamic, magSources, dusty, update, area: AREA, yard: YARD, sheds: SHEDS, pivot: PIV, roads: ROADS };
  }
  window.Farm2 = { build, AREA, ROADS, crossGeo, cornMat };
})();
