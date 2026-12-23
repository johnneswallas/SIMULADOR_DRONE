/* Parque de filmagem (oeste do campo de treino): lago com píer, jet ski e barco; árvores altas de copa grande
   com galhos (dá para voar por baixo da copa e entre os galhos); pista em volta do lago com gente correndo e
   caminhando; coreto, quiosque, bancos e postes; cachorros (correm atrás do drone baixo e latem), pombos no chão
   que voam quando o drone chega, pássaros voando e patos no lago. Tudo com colisão. */
(function () {
  'use strict';
  const { Merger, mat, top } = U;
  const AREA = { x0: -840, x1: -360, z0: -600, z1: -80 }; // 480 × 520 m
  const LAKE = { x: -520, z: -285, rx: 75, rz: 52 };
  const lakeR = (a) => 1 + 0.07 * Math.sin(3 * a + 1) + 0.04 * Math.sin(5 * a + 2); // margem irregular
  const GAZ = { x: -430, z: -185 };                 // coreto
  const LOOP_M = 14;                                // pista a 14 m da água
  const QL = U.quality === 'leve' ? 0.5 : U.quality === 'medio' ? 0.75 : 1;

  function lakePts(scale, add) {
    const pts = [];
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * Math.PI * 2, r = lakeR(a) * scale;
      pts.push([LAKE.x + Math.cos(a) * (LAKE.rx * r + (add || 0)), LAKE.z + Math.sin(a) * (LAKE.rz * r + (add || 0))]);
    }
    return pts;
  }
  // dentro do lago? (k < 1 = mais para dentro)
  function inLake(x, z, k) {
    const a = Math.atan2((z - LAKE.z) / LAKE.rz, (x - LAKE.x) / LAKE.rx);
    const r = lakeR(a) * (k || 1);
    return Math.pow((x - LAKE.x) / (LAKE.rx * r), 2) + Math.pow((z - LAKE.z) / (LAKE.rz * r), 2) < 1;
  }

  /* ---------- árvore grande: tronco, galhos e copa em tufos (modelo; cada árvore é uma cópia girada) ---------- */
  function limb(m, a, b, r0, r1, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    m.add(new THREE.CylinderGeometry(r1, r0, len, 7), new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)), col);
  }
  function treeTemplate(R) {
    const wood = new Merger(), leaf = new Merger(), segs = [], blobs = [];
    const H = 4.5 + R() * 3, tr = 0.34 + R() * 0.14, WC = 0x5e4630;
    limb(wood, [0, -0.2, 0], [0, H + 0.4, 0], tr, tr * 0.8, WC);
    segs.push({ a: [0, 0, 0], b: [0, H + 0.4, 0], r: tr });
    const ico = new THREE.IcosahedronGeometry(1, 1);
    const blob = (c, r) => { leaf.add(ico, mat(c[0], c[1], c[2], R() * 6, r, r * 0.78, r), R() < 0.5 ? 0xffffff : 0xe6eedd); blobs.push({ c, r: r * 0.86 }); };
    const nb = 4 + Math.floor(R() * 3);
    let topY = H;
    for (let b = 0; b < nb; b++) {
      const ang = b / nb * Math.PI * 2 + R() * 0.7, elev = (32 + R() * 26) * Math.PI / 180, len = 5.5 + R() * 4.5;
      const s = [0, H - R() * 1.4, 0];
      const e = [s[0] + Math.cos(ang) * Math.cos(elev) * len, s[1] + Math.sin(elev) * len, s[2] + Math.sin(ang) * Math.cos(elev) * len];
      limb(wood, s, e, tr * 0.55, 0.08, WC);
      segs.push({ a: s, b: e, r: tr * 0.45 });
      blob([e[0], e[1] + 0.9, e[2]], 2.6 + R() * 1.4);
      topY = Math.max(topY, e[1]);
      // galho secundário a partir do meio
      const m0 = [s[0] + (e[0] - s[0]) * 0.55, s[1] + (e[1] - s[1]) * 0.55, s[2] + (e[2] - s[2]) * 0.55];
      const a2 = ang + (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.5), l2 = 2.5 + R() * 2.5;
      const e2 = [m0[0] + Math.cos(a2) * l2, m0[1] + 1 + R() * 2, m0[2] + Math.sin(a2) * l2];
      limb(wood, m0, e2, 0.1, 0.05, WC);
      segs.push({ a: m0, b: e2, r: 0.1 });
      blob([e2[0], e2[1] + 0.6, e2[2]], 1.8 + R() * 1.0);
    }
    blob([0, topY + 2.2, 0], 3.2 + R() * 1.2); // topo da copa
    return { wood: wood.build(), leaf: leaf.build(), segs, blobs, top: topY + 5, canopyR: 8 };
  }

  function build(scene, add, mapItems) {
    const R = U.rng(424242);
    const dynamic = [], walkers = [], trees = [];
    const solid = new Merger();
    const V = new THREE.Vector3();

    /* ---------- gramado do parque (mais verde e aparado) ---------- */
    const lawn = new Merger();
    top(lawn, AREA.x0, AREA.x1, 0.012, AREA.z0, AREA.z1, 0x5f8f47);
    scene.add(lawn.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })));
    mapItems.areas.push({ minX: AREA.x0, maxX: AREA.x1, minZ: AREA.z0, maxZ: AREA.z1, color: 'rgba(120,180,90,.55)' });

    /* ---------- lago: margem de areia/pedra, água e a área de água para a física ---------- */
    const shore = lakePts(1, 2.5), water = lakePts(1, 0), deep = lakePts(0.7, 0);
    const shapeOf = (pts) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const flat = (pts, y, color) => { const g = new THREE.ShapeGeometry(shapeOf(pts), 24); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color })); };
    scene.add(flat(shore, 0.03, 0xb7a684));
    const wMesh = flat(water, 0.045, 0x3f7fa3); scene.add(wMesh);
    const dMesh = flat(deep, 0.05, 0x2f6a8c); scene.add(dMesh);
    U.TOD.on((m) => { wMesh.material.color.setHex(U.TOD.pick(0x3f7fa3, 0x5a6f88, 0x1a2a3a)); dMesh.material.color.setHex(U.TOD.pick(0x2f6a8c, 0x4a5f78, 0x14202e)); void m; });
    add({ type: 'water', pts: water, y: 0.05, label: 'lago' });
    mapItems.polys = mapItems.polys || []; mapItems.lines = mapItems.lines || [];
    mapItems.polys.push({ pts: water, color: 'rgba(60,120,170,.9)' });

    /* ---------- caminhos: pista em volta do lago e entradas ---------- */
    const pathM = new Merger();
    const ribbon = (pts, w, closed, color) => {
      const n = pts.length;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / L * w / 2, nz = (b[0] - a[0]) / L * w / 2;
        const ex = (b[0] - a[0]) / L * 0.4, ez = (b[1] - a[1]) / L * 0.4; // emenda
        pathM.quad([a[0] - nx - ex, 0.035, a[1] - nz - ez], [b[0] - nx + ex, 0.035, b[1] - nz + ez], [b[0] + nx + ex, 0.035, b[1] + nz + ez], [a[0] + nx - ex, 0.035, a[1] + nz - ez], null, color);
      }
      mapItems.lines.push({ pts, w, closed, color: 'rgba(214,200,170,.9)' });
    };
    const loop = lakePts(1, LOOP_M);
    // a pista no sentido horário visto de cima
    ribbon(loop, 3.2, true, 0xa8987a);
    const loopAt = (a) => [LAKE.x + Math.cos(a) * (LAKE.rx * lakeR(a) + LOOP_M), LAKE.z + Math.sin(a) * (LAKE.rz * lakeR(a) + LOOP_M)];
    const east = loopAt(0), south = loopAt(Math.PI / 2), nw = loopAt(-Math.PI * 0.75), ne = loopAt(-Math.PI * 0.3);
    const entries = [
      [[AREA.x1, east[1]], east],                               // entrada leste (do campo de treino)
      [[LAKE.x, AREA.z1], south],                               // entrada sul
      [[AREA.x0 + 8, AREA.z0 + 8], nw],                         // entrada noroeste
      [[GAZ.x, GAZ.z], [GAZ.x, south[1] + 20], [south[0] + 30, south[1] + 6]], // do coreto até a pista
      [ne, [AREA.x1 - 30, AREA.z0 + 20]],                        // para o quiosque
    ];
    entries.forEach((e) => ribbon(e, 2.6, false, 0xa08f70));
    scene.add(pathM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    /* ---------- píer (deque de madeira com guarda-corpo); dá para pousar nele ---------- */
    const pierRootZ = loopAt(-Math.PI / 2)[1] + 1.5, pierTipZ = LAKE.z - LAKE.rz * lakeR(-Math.PI / 2) + 11;
    const PX = LAKE.x, PW = 2.6, DY = 0.75;
    for (let z = pierRootZ; z < pierTipZ; z += 0.6) solid.add(new THREE.BoxGeometry(PW, 0.08, 0.5), mat(PX, DY - 0.04, z + 0.3), (Math.floor(z / 0.6) % 2) ? 0x8a6a48 : 0x7d5f40);
    for (let z = pierRootZ + 0.3; z <= pierTipZ; z += 3) for (const sx of [-1, 1]) {
      solid.add(new THREE.CylinderGeometry(0.11, 0.13, DY + 0.1, 8), mat(PX + sx * (PW / 2 - 0.1), (DY - 0.05) / 2, z), 0x5a4330);
      add({ type: 'frustum', x: PX + sx * (PW / 2 - 0.1), z, y0: 0, y1: DY - 0.08, r0: 0.13, r1: 0.11, label: 'píer' });
      solid.add(new THREE.BoxGeometry(0.08, 1.0, 0.08), mat(PX + sx * (PW / 2 - 0.05), DY + 0.5, z), 0x6b5038);
    }
    for (const sx of [-1, 1]) {
      solid.add(new THREE.BoxGeometry(0.07, 0.07, pierTipZ - pierRootZ), mat(PX + sx * (PW / 2 - 0.05), DY + 1.0, (pierRootZ + pierTipZ) / 2), 0x6b5038);
      add({ type: 'seg', ax: PX + sx * (PW / 2 - 0.05), ay: DY + 1.0, az: pierRootZ, bx: PX + sx * (PW / 2 - 0.05), by: DY + 1.0, bz: pierTipZ, r: 0.06, label: 'guarda-corpo do píer' });
    }
    add({ type: 'box', minX: PX - PW / 2, maxX: PX + PW / 2, minY: DY - 0.2, maxY: DY, minZ: pierRootZ, maxZ: pierTipZ, label: 'píer' });
    mapItems.boxes.push({ minX: PX - PW / 2, maxX: PX + PW / 2, minZ: pierRootZ, maxZ: pierTipZ });

    /* ---------- coreto: piso alto, 8 colunas, guarda-corpo e telhado (dá para voar debaixo) ---------- */
    const GR = 5.2, GY = 0.6, GH = 3.4;
    solid.add(new THREE.CylinderGeometry(GR + 0.3, GR + 0.5, GY, 8), mat(GAZ.x, GY / 2, GAZ.z, Math.PI / 8), 0xd8d0c0);
    add({ type: 'frustum', x: GAZ.x, z: GAZ.z, y0: 0, y1: GY, r0: GR + 0.5, r1: GR + 0.3, flat: true, label: 'coreto' });
    const colPos = [];
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2, x = GAZ.x + Math.cos(a) * GR, z = GAZ.z + Math.sin(a) * GR;
      colPos.push([x, z]);
      solid.add(new THREE.CylinderGeometry(0.14, 0.17, GH, 10), mat(x, GY + GH / 2, z), 0xf2efe8);
      add({ type: 'frustum', x, z, y0: GY, y1: GY + GH, r0: 0.17, r1: 0.14, label: 'coluna do coreto' });
    }
    for (let k = 0; k < 8; k++) {
      if (k === 2) continue; // entrada virada para o sul
      const a = colPos[k], b = colPos[(k + 1) % 8], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      solid.add(new THREE.BoxGeometry(L, 0.08, 0.08), mat((a[0] + b[0]) / 2, GY + 1.0, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0])), 0xf2efe8);
      add({ type: 'seg', ax: a[0], ay: GY + 1.0, az: a[1], bx: b[0], by: GY + 1.0, bz: b[1], r: 0.06, label: 'guarda-corpo do coreto' });
    }
    solid.add(new THREE.ConeGeometry(GR + 1.2, 2.4, 8), mat(GAZ.x, GY + GH + 1.2, GAZ.z, Math.PI / 8), 0x8c3b25);
    solid.add(new THREE.CylinderGeometry(GR + 1.2, GR + 1.2, 0.25, 8), mat(GAZ.x, GY + GH + 0.05, GAZ.z, Math.PI / 8), 0xf2efe8);
    add({ type: 'frustum', x: GAZ.x, z: GAZ.z, y0: GY + GH - 0.1, y1: GY + GH + 2.4, r0: GR + 1.2, r1: 0.2, label: 'telhado do coreto' });
    mapItems.circles.push({ x: GAZ.x, z: GAZ.z, r: GR + 1 });
    // praça do coreto
    const plaza = new Merger();
    plaza.add(new THREE.CircleGeometry(16, 40), mat(GAZ.x, 0.03, GAZ.z, 0, 1, 1, 1, -Math.PI / 2), 0xa89f8c);
    scene.add(plaza.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- quiosque ---------- */
    const KQ = { x: AREA.x1 - 30, z: AREA.z0 + 20 };
    solid.add(new THREE.BoxGeometry(4, 2.8, 3), mat(KQ.x, 1.4, KQ.z), 0xe9dcc0);
    solid.add(new THREE.BoxGeometry(5.2, 0.2, 4.2), mat(KQ.x, 2.95, KQ.z), 0xb0412a);
    solid.add(new THREE.BoxGeometry(3, 0.9, 0.05), mat(KQ.x, 1.7, KQ.z + 1.53), 0x3a2a1a);
    add({ type: 'box', minX: KQ.x - 2, maxX: KQ.x + 2, minY: 0, maxY: 2.8, minZ: KQ.z - 1.5, maxZ: KQ.z + 1.5, label: 'quiosque' });
    add({ type: 'box', minX: KQ.x - 2.6, maxX: KQ.x + 2.6, minY: 2.8, maxY: 3.05, minZ: KQ.z - 2.1, maxZ: KQ.z + 2.1, label: 'quiosque' });
    mapItems.boxes.push({ minX: KQ.x - 2.6, maxX: KQ.x + 2.6, minZ: KQ.z - 2.1, maxZ: KQ.z + 2.1 });

    /* ---------- bancos, lixeiras e postes ao longo da pista ---------- */
    const lampPos = [];
    const furn = new Merger();
    let acc = 0;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      acc += L;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      // fora da pista (lado de fora do lago) = normal que se afasta do centro
      let nx = -uz, nz = ux;
      if ((a[0] + nx - LAKE.x) * nx + (a[1] + nz - LAKE.z) * nz < 0) { nx = -nx; nz = -nz; }
      if (i % 3 === 0 && Math.abs(a[0] - PX) > 6) { // banco virado para o lago
        const bx = a[0] + nx * 2.8, bz = a[1] + nz * 2.8;
        City.bench(furn, add, bx, bz, Math.atan2(-nx, nz), true);
        if (i % 6 === 0) { furn.add(new THREE.CylinderGeometry(0.28, 0.25, 0.9, 12), mat(bx + ux * 1.6, 0.45, bz + uz * 1.6), 0x4a5a3a); add({ type: 'frustum', x: bx + ux * 1.6, z: bz + uz * 1.6, y0: 0, y1: 0.9, r0: 0.28, r1: 0.28, label: 'lixeira' }); }
      }
      if (i % 4 === 2) lampPos.push([a[0] + nx * 2.2, a[1] + nz * 2.2]);
    }
    void acc;
    for (let k = 0; k < 10; k++) { // bancos em volta do coreto
      const a = k / 10 * Math.PI * 2 + 0.3;
      if (Math.abs(Sim.angDiff(a, Math.PI / 2)) < 0.5) continue; // entrada
      City.bench(furn, add, GAZ.x + Math.cos(a) * 13, GAZ.z + Math.sin(a) * 13, a - Math.PI / 2, true);
    }
    const LH = 4.2;
    lampPos.forEach(([x, z]) => {
      furn.add(new THREE.CylinderGeometry(0.06, 0.09, LH, 8), mat(x, LH / 2, z), 0x2f3438);
      furn.add(new THREE.CylinderGeometry(0.22, 0.12, 0.45, 8), mat(x, LH + 0.15, z), 0x2f3438);
      add({ type: 'frustum', x, z, y0: 0, y1: LH + 0.4, r0: 0.1, r1: 0.2, label: 'poste do parque' });
    });
    scene.add(furn.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8 });
    const lampG = new Merger();
    lampPos.forEach(([x, z]) => lampG.add(new THREE.SphereGeometry(0.16, 10, 8), mat(x, LH + 0.02, z), 0xffffff));
    scene.add(lampG.mesh(lampMat));
    U.TOD.on(() => lampMat.color.setHex(U.TOD.pick(0xd8d4c8, 0xffe7a8, 0xfff2c8)));
    scene.add(solid.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- árvores grandes (copa larga e galhos) ---------- */
    const NT = Math.round(420 * QL);
    const TPL = [];
    for (let k = 0; k < 6; k++) TPL.push(treeTemplate(R));
    const nearPath = (x, z, pts, closed, d) => {
      for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / (L2 || 1)));
        if (Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t) < d) return true;
      }
      return false;
    };
    const LAWNS = [{ x: GAZ.x, z: GAZ.z, r: 34 }, { x: -612, z: -200, r: 30 }, { x: -440, z: -370, r: 22 }, { x: -760, z: -170, r: 38 }, { x: -720, z: -500, r: 34 }, { x: -470, z: -520, r: 30 }];
    // trilha externa do bosque (retângulo de cantos redondos a 24 m da borda)
    const trail = [];
    { const I = 24, Rr = 30, x0 = AREA.x0 + I, x1 = AREA.x1 - I, z0 = AREA.z0 + I, z1 = AREA.z1 - I;
      const cs = [[x1 - Rr, z0 + Rr, -Math.PI / 2], [x1 - Rr, z1 - Rr, 0], [x0 + Rr, z1 - Rr, Math.PI / 2], [x0 + Rr, z0 + Rr, Math.PI]];
      cs.forEach(([cx, cz, a0]) => { for (let k = 0; k <= 6; k++) { const a = a0 + k / 6 * Math.PI / 2; trail.push([cx + Math.cos(a) * Rr, cz + Math.sin(a) * Rr]); } }); }
    ribbon(trail, 2.8, true, 0xa08f70);
    const placed = [];
    let tries = 0;
    while (placed.length < NT && tries < 20000) {
      tries++;
      const x = AREA.x0 + 6 + R() * (AREA.x1 - AREA.x0 - 12), z = AREA.z0 + 6 + R() * (AREA.z1 - AREA.z0 - 12);
      if (inLake(x, z, 1.12) || nearPath(x, z, loop, true, 5.5) || nearPath(x, z, trail, true, 4.5)) continue;
      if (entries.some((e) => nearPath(x, z, e, false, 4.5))) continue;
      if (LAWNS.some((l) => Math.hypot(x - l.x, z - l.z) < l.r)) continue;
      if (Math.hypot(x - KQ.x, z - KQ.z) < 10 || (Math.abs(x - PX) < 8 && z < pierRootZ + 4 && z > pierRootZ - 12)) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < 9)) continue;
      // no bosque novo (fora do miolo antigo) as árvores são maiores
      const old = x > -660 && z > -420 && z < -120;
      placed.push({ x, z, k: old ? 0.85 + R() * 0.4 : 1.0 + R() * 0.55, ry: R() * 6.28, t: Math.floor(R() * TPL.length) });
    }
    const woodMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const C = new THREE.Color();
    TPL.forEach((tp, ti) => {
      const list = placed.filter((p) => p.t === ti);
      if (!list.length) return;
      const wm = new THREE.InstancedMesh(tp.wood, woodMat, list.length), lm = new THREE.InstancedMesh(tp.leaf, leafMat, list.length);
      wm.frustumCulled = lm.frustumCulled = false;
      list.forEach((p, i) => {
        const M = mat(p.x, 0, p.z, p.ry, p.k, p.k, p.k);
        wm.setMatrixAt(i, M); lm.setMatrixAt(i, M);
        lm.setColorAt(i, C.setHSL(0.26 + R() * 0.07, 0.42 + R() * 0.2, 0.24 + R() * 0.08));
        // colisão: tronco e galhos (segmentos) e tufos da copa (esferas), girados e escalados como o desenho
        tp.segs.forEach((sg, j) => {
          const A = V.set(sg.a[0], sg.a[1], sg.a[2]).applyMatrix4(M).toArray(), B = V.set(sg.b[0], sg.b[1], sg.b[2]).applyMatrix4(M).toArray();
          if (j === 0) add({ type: 'frustum', x: p.x, z: p.z, y0: 0, y1: B[1], r0: sg.r * p.k, r1: sg.r * p.k * 0.8, label: 'tronco' });
          else add({ type: 'seg', ax: A[0], ay: A[1], az: A[2], bx: B[0], by: B[1], bz: B[2], r: sg.r * p.k + 0.04, label: 'galho' });
        });
        tp.blobs.forEach((bl) => { const c = V.set(bl.c[0], bl.c[1], bl.c[2]).applyMatrix4(M); add({ type: 'sphere', x: c.x, y: c.y, z: c.z, r: bl.r * p.k, label: 'copa da árvore' }); });
        mapItems.trees.push({ x: p.x, z: p.z, r: tp.canopyR * p.k });
        trees.push({ x: p.x, z: p.z, y: tp.top * p.k * 0.7 });
      });
      lm.instanceColor.needsUpdate = true;
      scene.add(wm, lm);
    });
    // fileira de árvores menores em volta do parque (as normais do mapa)
    const border = [];
    for (let x = AREA.x0 + 4; x <= AREA.x1 - 4; x += 11) border.push([x, AREA.z0 + 3], [x, AREA.z1 - 3]);
    for (let z = AREA.z0 + 14; z <= AREA.z1 - 14; z += 11) border.push([AREA.x0 + 3, z], [AREA.x1 - 3, z]);
    const smallTrees = border.filter(([x, z]) => !entries.some((e) => nearPath(x, z, e, false, 5))).map(([x, z]) => ({ x, z, kind: R() < 0.3 ? 'pine' : 'round', trunkH: 2 + R(), top: 7 + R() * 4, rad: 1.8 + R() * 0.8 }));

    /* ---------- pessoas: corredores e caminhantes na pista, gente nas entradas e no gramado ---------- */
    const SH = [0xff3b30, 0xffcc00, 0x34c759, 0x007aff, 0xaf52de, 0xff9500, 0xffffff];
    for (let i = 0; i < Math.round(7 * QL + 1); i++) walkers.push({ kind: 'loop', pts: loop, speed: 2.9 + R() * 0.6, dir: 1, width: 1.8, shirt: SH[i % SH.length], jogger: i === 0, y: 0.04 });
    for (let i = 0; i < Math.round(10 * QL + 2); i++) walkers.push({ kind: 'loop', pts: loop, speed: 1.2 + R() * 0.3, width: 2.0, dog: i < 3, y: 0.04 });
    entries.slice(0, 3).forEach((e) => { for (let i = 0; i < 2; i++) walkers.push({ kind: 'line', a: e[0], b: e[e.length - 1], y: 0.04 }); });
    for (let i = 0; i < Math.round(5 * QL + 1); i++) walkers.push({ kind: 'area', area: { x0: LAWNS[1].x - 18, x1: LAWNS[1].x + 18, z0: LAWNS[1].z - 18, z1: LAWNS[1].z + 18 }, kid: R() < 0.4 });
    for (let i = 0; i < 4; i++) walkers.push({ kind: 'circle', x: GAZ.x, z: GAZ.z, r: 10.5, dir: R() < 0.5 ? -1 : 1, y: 0.04 });
    // trilha do bosque e os gramados novos
    for (let i = 0; i < Math.round(6 * QL + 1); i++) walkers.push({ kind: 'loop', pts: trail, speed: i % 2 ? 2.8 + R() * 0.5 : 1.2 + R() * 0.3, width: 1.6, y: 0.04 });
    LAWNS.slice(3).forEach((l) => { for (let i = 0; i < Math.round(4 * QL + 1); i++) walkers.push({ kind: 'area', area: { x0: l.x - l.r * 0.6, x1: l.x + l.r * 0.6, z0: l.z - l.r * 0.6, z1: l.z + l.r * 0.6 }, kid: R() < 0.4 }); });

    /* ---------- barcos: jet ski em oito e barco em volta ---------- */
    const boats = buildBoats(scene, dynamic);

    /* ---------- bichos: cachorros, pombos, pássaros voando e patos ---------- */
    const fauna = buildFauna(scene, dynamic, R, { LAWNS, loop, plaza: GAZ, kiosk: KQ, trees });

    /* ---------- lugares de decolagem ---------- */
    const spotList = [
      { id: 'parque', name: 'Parque (gramado do coreto)', x: GAZ.x + 22, z: GAZ.z + 6, heading: -Math.PI / 2 },
      { id: 'parque2', name: 'Parque (margem do lago)', x: east[0] + 6, z: east[1] + 8, heading: -Math.PI / 2 },
      { id: 'parque3', name: 'Parque (gramado oeste)', x: LAWNS[1].x, z: LAWNS[1].z + 10, heading: Math.PI / 2 },
    ];

    let people = [];
    function attach(life) { people = life.people || []; fauna.attach(people); }
    let time = 0;
    function update(dt, drone) {
      time += dt;
      boats.update(dt, time, drone);
      fauna.update(dt, time, drone);
    }
    // alvos para a filmagem
    const targets = {
      jogger: () => { const p = people.find((q) => q.w.jogger); return p ? { x: p.x, y: 1.2, z: p.z, label: 'Corredor (camiseta vermelha)' } : null; },
      jetski: () => ({ x: boats.jet.x, y: 1.0, z: boats.jet.z, label: 'Jet ski', v: boats.jet.v }),
      boat: () => ({ x: boats.boat.x, y: 1.2, z: boats.boat.z, label: 'Barco', v: boats.boat.v, h: boats.boat.h }),
      gazebo: () => ({ x: GAZ.x, y: 3.2, z: GAZ.z, label: 'Coreto' }),
    };
    return { dynamic, walkers, trees: smallTrees, update, attach, spots: spotList, inLake, targets, gazebo: GAZ, lake: LAKE, area: AREA };
  }

  /* ================= jet ski e barco ================= */
  function buildBoats(scene, dynamic) {
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    // jet ski: casco afinando na frente, banco, guidão e piloto
    const jetG = new THREE.Group(), jetBody = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 3.1, 6, 1), M(0xf2f2f2)); hull.rotation.x = Math.PI / 2; hull.scale.set(1, 1, 0.55); hull.position.y = 0.35;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.8, 6), M(0xf2f2f2)); nose.rotation.x = -Math.PI / 2; nose.scale.set(1, 1, 0.55); nose.position.set(0, 0.38, -1.9);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 2.6), M(0xd81b1b)); stripe.position.set(0, 0.5, 0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 1.1), M(0x1a1a1a)); seat.position.set(0, 0.7, 0.4);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.06), M(0x222222)); bar.position.set(0, 1.0, -0.45);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(0x1f4e9c)); torso.scale.set(0.2, 0.33, 0.14); torso.position.set(0, 1.2, 0.25); torso.rotation.x = -0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), M(0xffcc00)); head.position.set(0, 1.58, 0.05);
    jetBody.add(hull, nose, stripe, seat, bar, torso, head);
    jetG.add(jetBody); scene.add(jetG);
    // barco: casco, cabine com para-brisa, motor de popa e duas pessoas
    const boatG = new THREE.Group(), boatBody = new THREE.Group();
    const bh = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 5.4), M(0xfafafa)); bh.position.y = 0.4;
    const bn = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 3, 1), M(0xfafafa)); bn.position.set(0, 0.4, -3.1); bn.rotation.y = Math.PI / 6; bn.scale.set(1, 1, 0.9);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 5.0), M(0xc8b08a)); deck.position.y = 0.82;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 0.06), new THREE.MeshLambertMaterial({ color: 0x9cc8e8, transparent: true, opacity: 0.6 })); glass.position.set(0, 1.15, -1.1); glass.rotation.x = -0.4;
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.9, 0.45), M(0x222222)); motor.position.set(0, 0.85, 2.9);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.12, 5.44), M(0x1c5fa8)); band.position.y = 0.55;
    boatBody.add(bh, bn, deck, glass, motor, band);
    for (const [x, z, c] of [[-0.4, 0, 0xe25555], [0.45, 1.2, 0x2a9d5c]]) {
      const t = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(c)); t.scale.set(0.2, 0.32, 0.14); t.position.set(x, 1.2, z);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M(0xe0b090)); h.position.set(x, 1.62, z);
      boatBody.add(t, h);
    }
    boatG.add(boatBody); scene.add(boatG);

    const jet = { x: 0, z: 0, y: 0.6, v: 14, h: 0, t: 0, roll: 0, vol: 1, box: { type: 'box', label: 'jet ski' } };
    const boat = { x: 0, z: 0, y: 0.8, v: 6, h: 0, t: 0, box: { type: 'box', label: 'barco' } };
    dynamic.push(jet.box, boat.box);
    Sfx.source('jetski', jet); Sfx.source('boat', boat);
    const jetP = (t) => [LAKE.x + 45 * Math.sin(t), LAKE.z + 22 * Math.sin(2 * t)];
    const boatP = (t) => [LAKE.x + 58 * Math.cos(-t), LAKE.z + 38 * Math.sin(-t)];
    const aabb = (b, x, z, h, hw, hl, y0, y1) => {
      const c = Math.abs(Math.cos(h)), s = Math.abs(Math.sin(h));
      const ex = hw * c + hl * s, ez = hw * s + hl * c;
      Object.assign(b, { minX: x - ex, maxX: x + ex, minY: y0, maxY: y1, minZ: z - ez, maxZ: z + ez }); Sim.addBounds(b);
    };
    let jetTarget = 14, jetT = 0;
    function move(o, P, dt) {
      const a = P(o.t), b = P(o.t + 0.001), L = Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.001;
      o.t += o.v * dt / Math.max(0.1, L);
      const p = P(o.t), q = P(o.t + 0.01);
      const nh = Math.atan2(q[0] - p[0], -(q[1] - p[1]));
      const yawRate = Sim.angDiff(nh, o.h) / Math.max(1e-3, dt);
      o.h = nh; o.x = p[0]; o.z = p[1];
      return yawRate;
    }
    function update(dt, time, drone) {
      void drone;
      // jet ski: acelera e alivia (como quem está brincando), inclina na curva e levanta a frente
      jetT -= dt;
      if (jetT <= 0) { jetTarget = 9 + Math.random() * 11; jetT = 3 + Math.random() * 5; }
      jet.v += (jetTarget - jet.v) * Math.min(1, dt * 0.8);
      const yr = move(jet, jetP, dt);
      const lat = jet.v * yr;
      jet.roll += (Math.max(-0.6, Math.min(0.6, Math.atan(lat / 9.81))) - jet.roll) * Math.min(1, dt * 4);
      jetG.position.set(jet.x, 0.05 + Math.sin(time * 9) * 0.03, jet.z); jetG.rotation.set(0, -jet.h, 0);
      jetBody.rotation.set(-Math.min(0.12, jet.v * 0.007), 0, -jet.roll);
      aabb(jet.box, jet.x, jet.z, jet.h, 0.6, 1.8, 0, 1.7);
      const fx = Math.sin(jet.h), fz = -Math.cos(jet.h);
      if (window.Dust) {
        Dust.emit(jet.x - fx * 1.8, 0.25, jet.z - fz * 1.8, jet.v * 2.2 * dt * QL, { color: 0xf4f8fb, size: 0.5, grow: 2.2, spread: 0.6, up: 1.2 + jet.v * 0.08, out: 1, life: 1.4, alpha: 0.5, g: 4, drag: 1.5 });
        Dust.emit(jet.x + fx * 1.2, 0.2, jet.z + fz * 1.2, jet.v * 0.6 * dt * QL, { color: 0xffffff, size: 0.35, grow: 1.4, spread: 0.8, up: 0.8, out: 2, life: 0.8, alpha: 0.4, g: 5 });
      }
      // barco: devagar, balançando
      move(boat, boatP, dt);
      boatG.position.set(boat.x, 0.02 + Math.sin(time * 1.3) * 0.05, boat.z); boatG.rotation.set(0, -boat.h, 0);
      boatBody.rotation.set(Math.sin(time * 1.1) * 0.03 - 0.04, 0, Math.sin(time * 0.9) * 0.04);
      aabb(boat.box, boat.x, boat.z, boat.h, 1.15, 3.2, 0, 1.9);
      const bx = Math.sin(boat.h), bz = -Math.cos(boat.h);
      if (window.Dust) Dust.emit(boat.x - bx * 3, 0.2, boat.z - bz * 3, 10 * dt * QL, { color: 0xf4f8fb, size: 0.6, grow: 2.5, spread: 0.9, up: 0.4, out: 1.2, life: 2, alpha: 0.35, g: 1, drag: 1.5 });
    }
    return { update, jet, boat };
  }

  /* ================= cachorros, pombos, pássaros e patos ================= */
  function buildFauna(scene, dynamic, R, P) {
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const Eu = new THREE.Euler(), Q = new THREE.Quaternion(), Pv = new THREE.Vector3(), Sv = new THREE.Vector3(), B = new THREE.Matrix4(), L4 = new THREE.Matrix4(), M4 = new THREE.Matrix4();
    const headingOf = (dx, dz) => Math.atan2(dx, -dz);
    const angTo = (a, b, k) => a + Sim.angDiff(b, a) * k;
    const instParts = (parts, n, colors) => parts.map((p) => {
      const m = new THREE.InstancedMesh(p.geo, p.mat || M(0xffffff), Math.max(1, n)); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m);
      if (p.tint && colors) for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(colors[i % colors.length]));
      return Object.assign({ mesh: m }, p);
    });
    const place = (parts, i, x, y, z, h, k, pose) => {
      Eu.set(0, -h, 0, 'YXZ'); Q.setFromEuler(Eu); B.compose(Pv.set(x, y, z), Q, Sv.set(k, k, k));
      parts.forEach((p) => {
        const ps = pose ? pose(p) : null;
        Eu.set((p.rx || 0) + (ps ? ps.rx || 0 : 0), 0, (p.rz || 0) + (ps ? ps.rz || 0 : 0), 'YXZ'); Q.setFromEuler(Eu);
        L4.compose(Pv.set(p.x, p.y + (ps ? ps.dy || 0 : 0), p.z), Q, Sv.set(p.sx || 1, p.sy || p.sx || 1, p.sz || p.sx || 1));
        M4.multiplyMatrices(B, L4); p.mesh.setMatrixAt(i, M4);
      });
    };
    const flush = (parts) => parts.forEach((p) => { p.mesh.instanceMatrix.needsUpdate = true; });
    const SPH = new THREE.SphereGeometry(1, 10, 8);
    const legG = new THREE.CylinderGeometry(0.05, 0.04, 0.34, 6); legG.translate(0, -0.17, 0);
    const wingG = new THREE.PlaneGeometry(1, 0.5); wingG.translate(0.5, 0, 0); wingG.rotateX(-Math.PI / 2);
    const wingL = wingG.clone(); wingL.scale(-1, 1, 1);

    /* ---- cachorros: acompanham o dono; drone baixo perto = correm atrás latindo ---- */
    const ND = U.quality === 'leve' ? 4 : 6;
    const dogCols = [0xc89b5c, 0x3a2a1e, 0xf1e6d0, 0x8a5a2b, 0x222222, 0xd9b07a];
    const dogParts = instParts([
      { geo: SPH, x: 0, y: 0.5, z: 0, sx: 0.17, sy: 0.17, sz: 0.36, tint: true },
      { geo: SPH, x: 0, y: 0.68, z: -0.4, sx: 0.13, sy: 0.12, sz: 0.15, tint: true, head: true },
      { geo: SPH, x: 0, y: 0.64, z: -0.55, sx: 0.06, sy: 0.05, sz: 0.08, mat: M(0x1a1a1a), head: true },
      { geo: SPH, x: -0.08, y: 0.78, z: -0.36, sx: 0.04, sy: 0.07, sz: 0.03, tint: true, head: true },
      { geo: SPH, x: 0.08, y: 0.78, z: -0.36, sx: 0.04, sy: 0.07, sz: 0.03, tint: true, head: true },
      { geo: legG, x: -0.09, y: 0.4, z: -0.24, tint: true, leg: 1 }, { geo: legG, x: 0.09, y: 0.4, z: -0.24, tint: true, leg: -1 },
      { geo: legG, x: -0.09, y: 0.4, z: 0.24, tint: true, leg: -1 }, { geo: legG, x: 0.09, y: 0.4, z: 0.24, tint: true, leg: 1 },
      { geo: new THREE.CylinderGeometry(0.025, 0.015, 0.3, 5), x: 0, y: 0.62, z: 0.42, rx: -0.9, tint: true, tail: true },
    ], ND, dogCols);
    const dogs = [];
    for (let i = 0; i < ND; i++) {
      const l = P.LAWNS[i % P.LAWNS.length];
      dogs.push({ x: l.x + (R() - 0.5) * 20, z: l.z + (R() - 0.5) * 20, h: R() * 6, v: 0, phase: R() * 6, owner: null, side: R() < 0.5 ? -1 : 1, barkT: 0, free: i >= 3, tx: 0, tz: 0, wait: 0, k: 0.8 + R() * 0.5, big: R() < 0.4,
        obs: { type: 'sphere', x: 0, y: 0.5, z: 0, r: 0.35, label: 'cachorro' } });
    }
    dogs.forEach((d) => dynamic.push(d.obs));
    function attach(people) {
      const owners = people.filter((p) => p.w.dog);
      dogs.forEach((d, i) => { if (!d.free && owners[i]) d.owner = owners[i]; });
    }

    /* ---- pombos no chão (voam quando o drone chega) ---- */
    const NPG = Math.round(24 * QL + 6);
    const pigParts = instParts([
      { geo: SPH, x: 0, y: 0.16, z: 0, sx: 0.09, sy: 0.08, sz: 0.15, tint: true },
      { geo: SPH, x: 0, y: 0.26, z: -0.12, sx: 0.05, sy: 0.05, sz: 0.05, mat: M(0x5d6b7a) },
      { geo: wingG, x: 0.04, y: 0.2, z: 0, sx: 0.3, sz: 0.5, tint: true, wing: 1 },
      { geo: wingL, x: -0.04, y: 0.2, z: 0, sx: 0.3, sz: 0.5, tint: true, wing: -1 },
    ], NPG, [0x8a94a0, 0x9aa4ae, 0x6e7884, 0xb0b6bc]);
    const roosts = [{ x: P.plaza.x, z: P.plaza.z + 9, r: 6 }, { x: P.kiosk.x, z: P.kiosk.z + 6, r: 5 }, { x: P.LAWNS[1].x, z: P.LAWNS[1].z, r: 8 }];
    const pigeons = [];
    for (let i = 0; i < NPG; i++) {
      const r0 = roosts[i % roosts.length], a = R() * 6.28, rr = R() * r0.r;
      pigeons.push({ x: r0.x + Math.cos(a) * rr, y: 0, z: r0.z + Math.sin(a) * rr, h: R() * 6, st: 'ground', t: R() * 3, vx: 0, vy: 0, vz: 0, flap: R() * 6, roost: r0, peck: 0,
        obs: { type: 'sphere', x: 0, y: -50, z: 0, r: 0.22, label: 'pombo' } });
    }
    pigeons.forEach((p) => dynamic.push(p.obs));

    /* ---- pássaros voando em círculos sobre as árvores ---- */
    const NB = Math.round(8 * QL + 2);
    const birdParts = instParts([
      { geo: SPH, x: 0, y: 0, z: 0, sx: 0.12, sy: 0.1, sz: 0.3, tint: true },
      { geo: wingG, x: 0.06, y: 0.02, z: 0, sx: 0.65, sz: 0.55, tint: true, wing: 1 },
      { geo: wingL, x: -0.06, y: 0.02, z: 0, sx: 0.65, sz: 0.55, tint: true, wing: -1 },
    ], NB, [0xf4f4f4, 0x2a2a2a, 0xdedede]);
    const birds = [];
    for (let i = 0; i < NB; i++) {
      const t = P.trees[Math.floor(R() * P.trees.length)] || { x: LAKE.x, z: LAKE.z };
      birds.push({ cx: t.x + (R() - 0.5) * 60, cz: t.z + (R() - 0.5) * 60, R: 25 + R() * 50, y0: 30 + R() * 22, a: R() * 6.28, w: (R() < 0.5 ? -1 : 1) * (0.15 + R() * 0.12), flap: R() * 6, x: 0, y: 0, z: 0, h: 0, dodge: 0,
        obs: { type: 'sphere', x: 0, y: 0, z: 0, r: 0.3, label: 'pássaro' } });
    }
    birds.forEach((b) => dynamic.push(b.obs));

    /* ---- patos no lago ---- */
    const NK = Math.round(8 * QL + 2);
    const duckParts = instParts([
      { geo: SPH, x: 0, y: 0.12, z: 0, sx: 0.16, sy: 0.12, sz: 0.26, tint: true },
      { geo: SPH, x: 0, y: 0.32, z: -0.2, sx: 0.08, sy: 0.08, sz: 0.09, mat: M(0x1f6b3a) },
      { geo: SPH, x: 0, y: 0.3, z: -0.3, sx: 0.04, sy: 0.025, sz: 0.06, mat: M(0xf0a020) },
    ], NK, [0x8a6a48, 0xa07a50, 0xf5f5f5]);
    const ducks = [];
    for (let i = 0; i < NK; i++) ducks.push({ x: LAKE.x + (R() - 0.5) * 60, z: LAKE.z + (R() - 0.5) * 40, h: R() * 6, tx: 0, tz: 0, t: 0, obs: { type: 'sphere', x: 0, y: 0.15, z: 0, r: 0.25, label: 'pato' } });
    ducks.forEach((d) => { while (!inLake(d.x, d.z, 0.8)) { d.x = LAKE.x + (R() - 0.5) * 60; d.z = LAKE.z + (R() - 0.5) * 40; } d.tx = d.x; d.tz = d.z; dynamic.push(d.obs); });

    let chirpT = 1;
    function update(dt, time, drone) {
      const dr = drone && drone.state !== 'off' && drone.state !== 'crashed' && drone.rotor > 0.05 ? drone : null;
      const agl = dr ? dr.pos.y - (dr.groundY || 0) : 99;
      // ---- cachorros
      dogs.forEach((d, i) => {
        let tx = d.x, tz = d.z, sp = 0;
        const chase = dr && agl < 9 && Math.hypot(dr.pos.x - d.x, dr.pos.z - d.z) < 28;
        if (chase) {
          tx = dr.pos.x; tz = dr.pos.z; sp = Math.hypot(tx - d.x, tz - d.z) > 1.5 ? 6.5 : 0;
          d.barkT -= dt;
          if (d.barkT <= 0) { Sfx.bark(d.x, 0.6, d.z, d.big); d.barkT = 0.5 + Math.random() * 1.2; }
        } else if (d.owner) {
          const o = d.owner, oh = o.h;
          tx = o.x + Math.cos(oh) * 1.2 * d.side - Math.sin(oh) * 0.6; tz = o.z + Math.sin(oh) * 1.2 * d.side + Math.cos(oh) * 0.6;
          const dd = Math.hypot(tx - d.x, tz - d.z); sp = dd > 0.4 ? Math.min(4.5, dd * 1.8) : 0;
        } else {
          d.wait -= dt;
          if (d.wait <= 0 && Math.hypot(d.tx - d.x, d.tz - d.z) < 0.6) { const l = P.LAWNS[i % P.LAWNS.length]; d.tx = l.x + (Math.random() - 0.5) * l.r * 1.5; d.tz = l.z + (Math.random() - 0.5) * l.r * 1.5; d.wait = 2 + Math.random() * 6; if (Math.random() < 0.15) Sfx.bark(d.x, 0.6, d.z, d.big); }
          tx = d.tx; tz = d.tz; sp = d.wait > 0 ? 0 : Math.random() < 0.002 ? 0 : 2.8;
          if (d.wait > 0) sp = 0;
          if (Math.hypot(d.tx - d.x, d.tz - d.z) > 0.6 && d.wait <= 0) sp = 2.8;
        }
        if (sp > 0) {
          const want = headingOf(tx - d.x, tz - d.z);
          d.h = angTo(d.h, want, Math.min(1, dt * 6));
          const nx = d.x + Math.sin(d.h) * sp * dt, nz = d.z - Math.cos(d.h) * sp * dt;
          if (!inLake(nx, nz, 0.98) && !U.blocked(nx + Math.sin(d.h) * 0.4, nz - Math.cos(d.h) * 0.4, 0.45, 0.18)) { d.x = nx; d.z = nz; } else if (!d.owner || chase) d.tx = d.x, d.tz = d.z;
          if (d.owner && !chase && Math.hypot(tx - d.x, tz - d.z) > 12) { d.x = tx; d.z = tz; } // não fica para trás
        }
        d.v += (sp - d.v) * Math.min(1, dt * 5);
        d.phase += dt * (4 + d.v * 3);
        const sw = d.v > 0.3 ? Math.sin(d.phase) * 0.6 : 0, wag = Math.sin(time * 14 + i) * 0.5;
        place(dogParts, i, d.x, 0.02, d.z, d.h, d.k, (p) => (p.leg ? { rx: sw * p.leg } : p.tail ? { rz: wag } : p.head && chase ? { rx: -0.4 } : null));
        d.obs.x = d.x; d.obs.z = d.z; d.obs.y = 0.5 * d.k; Sim.addBounds(d.obs);
      });
      flush(dogParts);
      // ---- pombos
      pigeons.forEach((p, i) => {
        const near = dr && Math.hypot(dr.pos.x - p.x, dr.pos.z - p.z) < 14 && agl < 12;
        if (p.st === 'ground') {
          p.t -= dt;
          if (near) { // levantam voo para longe do drone
            p.st = 'fly'; p.t = 4 + Math.random() * 3;
            const a = Math.atan2(p.z - dr.pos.z, p.x - dr.pos.x) + (Math.random() - 0.5);
            p.vx = Math.cos(a) * 6; p.vz = Math.sin(a) * 6; p.vy = 4 + Math.random() * 2;
            if (i % 4 === 0) Sfx.chirp(p.x, 1, p.z, 1);
          } else if (p.t <= 0) { p.h += (Math.random() - 0.5) * 2; p.t = 0.5 + Math.random() * 2; p.peck = Math.random() < 0.6 ? 1 : 0; }
          else if (!p.peck) { const nx = p.x + Math.sin(p.h) * 0.25 * dt, nz = p.z - Math.cos(p.h) * 0.25 * dt; if (Math.hypot(nx - p.roost.x, nz - p.roost.z) < p.roost.r) { p.x = nx; p.z = nz; } else p.h += Math.PI; }
          p.y = 0;
          p.obs.y = -50;
        } else if (p.st === 'fly') {
          p.t -= dt;
          p.vy += (p.t > 2 ? 1.5 : -2.5) * dt; p.vy = Math.max(-3, Math.min(5, p.vy));
          p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); p.z += p.vz * dt;
          p.h = headingOf(p.vx, p.vz); p.flap += dt * 22;
          if (p.t <= 0 && !near) { // pousa em outro poleiro
            const r0 = roosts[Math.floor(Math.random() * roosts.length)];
            p.roost = r0; const a = Math.random() * 6.28, rr = Math.random() * r0.r;
            p.st = 'land'; p.lx = r0.x + Math.cos(a) * rr; p.lz = r0.z + Math.sin(a) * rr;
          }
          p.obs.x = p.x; p.obs.y = p.y + 0.15; p.obs.z = p.z;
        } else { // voltando para pousar
          const dx = p.lx - p.x, dz = p.lz - p.z, dd = Math.hypot(dx, dz);
          const sp = Math.min(6, dd * 0.8 + 0.6);
          p.vx = dx / (dd || 1) * sp; p.vz = dz / (dd || 1) * sp;
          p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0, p.y + (Math.min(dd * 0.25, 6) - p.y) * Math.min(1, dt * 1.5));
          p.h = headingOf(dx, dz); p.flap += dt * 18;
          if (dd < 0.4 && p.y < 0.3) { p.st = 'ground'; p.t = 1; p.y = 0; }
          if (near) { p.st = 'fly'; p.t = 3; p.vy = 4; }
          p.obs.x = p.x; p.obs.y = p.y + 0.15; p.obs.z = p.z;
        }
        Sim.addBounds(p.obs);
        const flying = p.st !== 'ground';
        const fl = flying ? Math.sin(p.flap) * 0.9 : 0;
        place(pigParts, i, p.x, p.y + 0.02, p.z, p.h, 1, (q) => (q.wing ? { rz: q.wing * (flying ? fl : -1.35) , dy: flying ? 0 : -0.02 } : null));
      });
      flush(pigParts);
      // ---- pássaros
      birds.forEach((b, i) => {
        b.a += b.w * dt * (40 / b.R);
        let x = b.cx + Math.cos(b.a) * b.R, z = b.cz + Math.sin(b.a) * b.R, y = b.y0 + Math.sin(b.a * 2) * 3;
        if (dr) { const d = Math.hypot(dr.pos.x - x, dr.pos.y - y, dr.pos.z - z); if (d < 10) b.dodge = Math.min(1, b.dodge + dt * 2); else b.dodge = Math.max(0, b.dodge - dt * 0.5); }
        y += b.dodge * 8;
        b.h = headingOf(x - b.x, z - b.z) || b.h; b.x = x; b.y = y; b.z = z; b.flap += dt * (b.dodge > 0.2 ? 20 : 8);
        const glide = Math.sin(b.flap * 0.13) > 0.4 && b.dodge < 0.2;
        place(birdParts, i, x, y, z, b.h, 1, (q) => (q.wing ? { rz: q.wing * (glide ? 0.05 : Math.sin(b.flap) * 0.8) } : null));
        b.obs.x = x; b.obs.y = y; b.obs.z = z; Sim.addBounds(b.obs);
      });
      flush(birdParts);
      // ---- patos: nadam devagar e fogem do jet ski e do drone
      ducks.forEach((d, i) => {
        d.t -= dt;
        if (d.t <= 0 || Math.hypot(d.tx - d.x, d.tz - d.z) < 0.5) { for (let k = 0; k < 8; k++) { const tx = d.x + (Math.random() - 0.5) * 20, tz = d.z + (Math.random() - 0.5) * 20; if (inLake(tx, tz, 0.85)) { d.tx = tx; d.tz = tz; break; } } d.t = 6 + Math.random() * 10; }
        let sp = 0.35;
        if (dr && agl < 6 && Math.hypot(dr.pos.x - d.x, dr.pos.z - d.z) < 8) { const a = Math.atan2(d.z - dr.pos.z, d.x - dr.pos.x); const tx = d.x + Math.cos(a) * 6, tz = d.z + Math.sin(a) * 6; if (inLake(tx, tz, 0.9)) { d.tx = tx; d.tz = tz; } sp = 1.4; }
        const dx = d.tx - d.x, dz = d.tz - d.z, dd = Math.hypot(dx, dz);
        if (dd > 0.1) { d.h = angTo(d.h, headingOf(dx, dz), Math.min(1, dt * 2)); d.x += Math.sin(d.h) * sp * dt; d.z -= Math.cos(d.h) * sp * dt; }
        place(duckParts, i, d.x, 0.03 + Math.sin(time * 2 + i) * 0.015, d.z, d.h, 1);
        d.obs.x = d.x; d.obs.z = d.z; Sim.addBounds(d.obs);
      });
      flush(duckParts);
      // ---- canto dos pássaros nas árvores perto de quem ouve
      chirpT -= dt;
      if (chirpT <= 0 && window.Sfx && Sfx.listener) {
        chirpT = 0.6 + Math.random() * 2.2;
        const L = Sfx.listener();
        if (L && L.x > AREA.x0 - 60 && L.x < AREA.x1 + 60 && L.z > AREA.z0 - 60 && L.z < AREA.z1 + 60 && P.trees.length) {
          let best = null;
          for (let k = 0; k < 6; k++) { const t = P.trees[Math.floor(Math.random() * P.trees.length)]; const d = Math.hypot(t.x - L.x, t.z - L.z); if (!best || d < best.d) best = { t, d }; }
          if (best && best.d < 90) Sfx.chirp(best.t.x, best.t.y, best.t.z, Math.random() < 0.5 ? 0 : 1);
        }
      }
    }
    return { update, attach };
  }

  window.Park = { build, AREA, LAKE, inLake };
})();
