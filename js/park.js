/* Parque de filmagem (oeste do campo de treino): lago com píer, jet ski e barco; árvores altas de copa grande
   com galhos (dá para voar por baixo da copa e entre os galhos); pista em volta do lago com gente correndo e
   caminhando; coreto, quiosque, bancos e postes; cachorros (correm atrás do drone baixo e latem), pombos no chão
   que voam quando o drone chega, pássaros voando e patos no lago. Tudo com colisão. */
(function () {
  'use strict';
  const { Merger, mat, top } = U;
  const AREA = { x0: -1260, x1: -360, z0: -600, z1: -80 }; // 900 × 520 m, com cerca em volta
  const OLDX0 = -840;                                       // borda oeste antiga: as trilhas do bosque saem dela
  const LAKE = { x: -520, z: -285, rx: 86, rz: 60, ph: 0 };  // lago velho: jet ski e barco
  const LAKE2 = { x: -1062, z: -398, rx: 105, rz: 70, ph: 1.7 }; // lago novo (maior): pedalinhos
  const lakeR = (a, L) => { const p = (L || LAKE).ph; return 1 + 0.07 * Math.sin(3 * a + 1 + p) + 0.04 * Math.sin(5 * a + 2 + 2 * p); }; // margem irregular
  const GAZ = { x: -430, z: -185 };                 // coreto
  const SK = { x: -1030, z: -205 };                 // pista de skate (ao sul do lago novo)
  const LOOP_M = 14;                                // pista a 14 m da água
  const QL = U.quality === 'leve' ? 0.5 : U.quality === 'medio' ? 0.75 : 1;
  // no celular a quantidade de gente e bichos vem de U.crowd (fração do PC no Alto): as pessoas são cortadas no Life
  const PQ = U.phone ? 1 : QL, AQ = (U.phone ? U.crowd : QL) * U.dens.animals; // bichos: × ajuste de quantidade

  function lakePts(scale, add, L) {
    L = L || LAKE;
    const pts = [];
    for (let i = 0; i < 72; i++) {
      const a = i / 72 * Math.PI * 2, r = lakeR(a, L) * scale;
      pts.push([L.x + Math.cos(a) * (L.rx * r + (add || 0)), L.z + Math.sin(a) * (L.rz * r + (add || 0))]);
    }
    return pts;
  }
  // dentro do lago? (k < 1 = mais para dentro)
  function inLakeOf(L, x, z, k) {
    const a = Math.atan2((z - L.z) / L.rz, (x - L.x) / L.rx);
    const r = lakeR(a, L) * (k || 1);
    return Math.pow((x - L.x) / (L.rx * r), 2) + Math.pow((z - L.z) / (L.rz * r), 2) < 1;
  }
  const inLake = (x, z, k) => inLakeOf(LAKE, x, z, k) || inLakeOf(LAKE2, x, z, k);

  /* ---------- árvore grande: tronco, galhos e copa em tufos (modelo; cada árvore é uma cópia girada) ---------- */
  function limb(m, a, b, r0, r1, col) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
    m.add(new THREE.CylinderGeometry(r1, r0, len, 7), new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)), col);
  }
  function treeTemplate(R) {
    const wood = new Merger(), leaf = new Merger(), segs = [], blobs = [];
    const woodF = new Merger(), leafF = new Merger(); // versão de longe: só o tronco e tufos de 20 faces
    const H = 4.5 + R() * 3, tr = 0.34 + R() * 0.14, WC = 0x5e4630;
    limb(wood, [0, -0.2, 0], [0, H + 0.4, 0], tr, tr * 0.8, WC);
    woodF.add(Lod.trunk(4, tr, tr * 0.8, H + 0.6), mat(0, -0.2, 0), WC);
    segs.push({ a: [0, 0, 0], b: [0, H + 0.4, 0], r: tr });
    const ico = new THREE.IcosahedronGeometry(1, 1), icoF = new THREE.IcosahedronGeometry(1, 0);
    const blob = (c, r) => {
      const m = mat(c[0], c[1], c[2], R() * 6, r, r * 0.78, r), col = R() < 0.5 ? 0xffffff : 0xe6eedd;
      leaf.add(ico, m, col); leafF.add(icoF, m, col); blobs.push({ c, r: r * 0.86 });
    };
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
    return { wood: wood.build(), leaf: leaf.build(), woodF: woodF.build(), leafF: leafF.build(), segs, blobs, top: topY + 5, canopyR: 8 };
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
    const shapeOf = (pts) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const flat = (pts, y, color) => { const g = new THREE.ShapeGeometry(shapeOf(pts), 24); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color })); };
    mapItems.polys = mapItems.polys || []; mapItems.lines = mapItems.lines || [];
    [LAKE, LAKE2].forEach((L) => {
      const shore = lakePts(1, 2.5, L), water = lakePts(1, 0, L), deep = lakePts(0.7, 0, L);
      const sMesh = flat(shore, 0.03, 0xb7a684); scene.add(sMesh);
      const wMesh = flat(water, 0.045, 0x3f7fa3); scene.add(wMesh);
      const dMesh = flat(deep, 0.065, 0x2f6a8c); scene.add(dMesh);
      [sMesh, wMesh, dMesh].forEach((mm, k) => Object.assign(mm.material, { polygonOffset: true, polygonOffsetFactor: -1 - k, polygonOffsetUnits: -1 - k })); // sem piscar de longe
      U.TOD.on(() => { wMesh.material.color.setHex(U.TOD.pick(0x3f7fa3, 0x5a6f88, 0x1a2a3a)); dMesh.material.color.setHex(U.TOD.pick(0x2f6a8c, 0x4a5f78, 0x14202e)); });
      add({ type: 'water', pts: water, y: 0.05, label: 'lago' });
      mapItems.polys.push({ pts: water, color: 'rgba(60,120,170,.9)' });
    });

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
    const loop = lakePts(1, LOOP_M), loop2 = lakePts(1, LOOP_M, LAKE2);
    // a pista no sentido horário visto de cima
    ribbon(loop, 3.2, true, 0xa8987a);
    ribbon(loop2, 3.2, true, 0xa8987a);
    const loopAt = (a, L) => { L = L || LAKE; return [L.x + Math.cos(a) * (L.rx * lakeR(a, L) + LOOP_M), L.z + Math.sin(a) * (L.rz * lakeR(a, L) + LOOP_M)]; };
    const east = loopAt(0), south = loopAt(Math.PI / 2), nw = loopAt(-Math.PI * 0.75), ne = loopAt(-Math.PI * 0.3);
    const east2 = loopAt(0, LAKE2), west2 = loopAt(Math.PI, LAKE2), south2 = loopAt(Math.PI / 2, LAKE2);
    const entries = [
      [[AREA.x1, east[1]], east],                               // entrada leste (do campo de treino)
      [[LAKE.x, AREA.z1], south],                               // entrada sul
      [[AREA.x0, west2[1]], west2],                             // entrada oeste (lago novo)
      [[GAZ.x, GAZ.z], [GAZ.x, south[1] + 20], [south[0] + 30, south[1] + 6]], // do coreto até a pista
      [ne, [-390, -400]],                                        // para o quiosque
      [[OLDX0 + 24, AREA.z0 + 24], nw],                          // do canto noroeste do bosque até o lago velho
      [[SK.x, AREA.z1], [SK.x, SK.z + 17]],                      // entrada sul da área nova (pista de skate)
      [[SK.x, SK.z - 17], south2],                               // da pista de skate ao lago novo
      [east2, [OLDX0 + 24, east2[1]]],                           // do cais dos pedalinhos ao bosque
      [[SK.x + 24, SK.z], [OLDX0 + 24, SK.z]],                   // da pista de skate ao bosque
    ];
    entries.forEach((e) => ribbon(e, 2.6, false, 0xa08f70));
    // portões na cerca: onde os caminhos chegam na borda
    const gates = entries.filter((e) => e[0][0] === AREA.x0 || e[0][0] === AREA.x1 || e[0][1] === AREA.z0 || e[0][1] === AREA.z1).map((e) => e[0]);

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
    const KQ = { x: -390, z: -400 };
    solid.add(new THREE.BoxGeometry(4, 2.8, 3), mat(KQ.x, 1.4, KQ.z), 0xe9dcc0);
    solid.add(new THREE.BoxGeometry(5.2, 0.2, 4.2), mat(KQ.x, 2.95, KQ.z), 0xb0412a);
    solid.add(new THREE.BoxGeometry(3, 0.9, 0.05), mat(KQ.x, 1.7, KQ.z + 1.53), 0x3a2a1a);
    add({ type: 'box', minX: KQ.x - 2, maxX: KQ.x + 2, minY: 0, maxY: 2.8, minZ: KQ.z - 1.5, maxZ: KQ.z + 1.5, label: 'quiosque' });
    add({ type: 'box', minX: KQ.x - 2.6, maxX: KQ.x + 2.6, minY: 2.8, maxY: 3.05, minZ: KQ.z - 2.1, maxZ: KQ.z + 2.1, label: 'quiosque' });
    mapItems.boxes.push({ minX: KQ.x - 2.6, maxX: KQ.x + 2.6, minZ: KQ.z - 2.1, maxZ: KQ.z + 2.1 });

    /* ---------- bancos, lixeiras e postes ao longo da pista ---------- */
    const lampPos = [];
    const furn = new Merger();
    const dock = buildDock();
    const loopFurniture = (lp, Lk, skip) => {
      for (let i = 0; i < lp.length; i++) {
        const a = lp[i], b = lp[(i + 1) % lp.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        // fora da pista (lado de fora do lago) = normal que se afasta do centro
        let nx = -uz, nz = ux;
        if ((a[0] + nx - Lk.x) * nx + (a[1] + nz - Lk.z) * nz < 0) { nx = -nx; nz = -nz; }
        if (i % 3 === 0 && !skip(a)) { // banco virado para o lago
          const bx = a[0] + nx * 2.8, bz = a[1] + nz * 2.8;
          City.bench(furn, add, bx, bz, Math.atan2(-nx, nz), true);
          if (i % 6 === 0) { furn.add(new THREE.CylinderGeometry(0.28, 0.25, 0.9, 12), mat(bx + ux * 1.6, 0.45, bz + uz * 1.6), 0x4a5a3a); add({ type: 'frustum', x: bx + ux * 1.6, z: bz + uz * 1.6, y0: 0, y1: 0.9, r0: 0.28, r1: 0.28, label: 'lixeira' }); }
        }
        if (i % 4 === 2 && !(Lk === LAKE2 && atMouth(a))) lampPos.push([a[0] + nx * 2.2, a[1] + nz * 2.2]);
      }
    };
    // nada na boca dos caminhos que chegam na pista
    const mouths = entries.map((e) => [e[0], e[e.length - 1]]).flat();
    const atMouth = (a) => mouths.some((m) => Math.hypot(a[0] - m[0], a[1] - m[1]) < 6);
    loopFurniture(loop, LAKE, (a) => Math.abs(a[0] - PX) <= 6);
    loopFurniture(loop2, LAKE2, (a) => atMouth(a) || (Math.abs(a[1] - LAKE2.z) < 8 && a[0] > LAKE2.x));

    /* ---------- cais dos pedalinhos no lago novo: passarela de madeira e um T onde eles encostam ---------- */
    function buildDock() {
      const L = LAKE2, Y = 0.6, W = 2.6;
      const rootX = east2[0] - 1.6, edge = L.x + L.rx * lakeR(0, L), tipX = edge - 13;
      const T = { x0: tipX - W, x1: tipX, z0: L.z - 9, z1: L.z + 9 };
      const deck = (x0, x1, z0, z1) => {
        const alongX = x1 - x0 > z1 - z0;
        if (alongX) for (let x = x0; x < x1 - 0.01; x += 0.6) solid.add(new THREE.BoxGeometry(Math.min(0.5, x1 - x), 0.08, z1 - z0), mat(x + Math.min(0.5, x1 - x) / 2, Y - 0.04, (z0 + z1) / 2), (Math.floor(x / 0.6) % 2) ? 0x8a6a48 : 0x7d5f40);
        else for (let z = z0; z < z1 - 0.01; z += 0.6) solid.add(new THREE.BoxGeometry(x1 - x0, 0.08, Math.min(0.5, z1 - z)), mat((x0 + x1) / 2, Y - 0.04, z + Math.min(0.5, z1 - z) / 2), (Math.floor(z / 0.6) % 2) ? 0x8a6a48 : 0x7d5f40);
        add({ type: 'box', minX: x0, maxX: x1, minY: Y - 0.2, maxY: Y, minZ: z0, maxZ: z1, label: 'cais dos pedalinhos' });
        mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      };
      const post = (x, z) => { solid.add(new THREE.CylinderGeometry(0.11, 0.13, Y + 0.1, 8), mat(x, (Y - 0.05) / 2, z), 0x5a4330); add({ type: 'frustum', x, z, y0: 0, y1: Y - 0.08, r0: 0.13, r1: 0.11, label: 'cais dos pedalinhos' }); };
      deck(tipX, rootX, L.z - W / 2, L.z + W / 2);
      deck(T.x0, T.x1, T.z0, T.z1);
      for (let x = tipX + 1; x < rootX; x += 3) for (const s of [-1, 1]) {
        post(x, L.z + s * (W / 2 - 0.1));
        solid.add(new THREE.BoxGeometry(0.08, 1.0, 0.08), mat(x, Y + 0.5, L.z + s * (W / 2 - 0.05)), 0x6b5038);
      }
      for (const s of [-1, 1]) { // guarda-corpo só na passarela (o T fica livre para os barcos)
        solid.add(new THREE.BoxGeometry(rootX - tipX - 1, 0.07, 0.07), mat((tipX + 1 + rootX) / 2, Y + 1.0, L.z + s * (W / 2 - 0.05)), 0x6b5038);
        add({ type: 'seg', ax: tipX + 1, ay: Y + 1.0, az: L.z + s * (W / 2 - 0.05), bx: rootX, by: Y + 1.0, bz: L.z + s * (W / 2 - 0.05), r: 0.06, label: 'guarda-corpo do cais' });
      }
      for (let z = T.z0 + 0.3; z <= T.z1; z += 3) for (const x of [T.x0 + 0.15, T.x1 - 0.15]) post(x, z);
      // quiosque do aluguel na raiz do cais
      const kx = rootX + 7, kz = L.z + 7;
      solid.add(new THREE.BoxGeometry(3.4, 2.6, 2.6), mat(kx, 1.3, kz), 0xf0e2c0);
      solid.add(new THREE.BoxGeometry(4.4, 0.2, 3.6), mat(kx, 2.75, kz), 0x2a7fd6);
      add({ type: 'box', minX: kx - 1.7, maxX: kx + 1.7, minY: 0, maxY: 2.6, minZ: kz - 1.3, maxZ: kz + 1.3, label: 'aluguel de pedalinhos' });
      add({ type: 'box', minX: kx - 2.2, maxX: kx + 2.2, minY: 2.6, maxY: 2.85, minZ: kz - 1.8, maxZ: kz + 1.8, label: 'aluguel de pedalinhos' });
      mapItems.boxes.push({ minX: kx - 2.2, maxX: kx + 2.2, minZ: kz - 1.8, maxZ: kz + 1.8 });
      // vagas dos barcos: encostados no lado oeste do T, de frente para ele
      const slots = [-6.5, -2.2, 2.2, 6.5].map((dz) => ({ x: T.x0 - 1.7, z: L.z + dz, h: Math.PI / 2 }));
      return { T, walk: { x0: tipX, x1: rootX, z0: L.z - W / 2, z1: L.z + W / 2 }, slots, kiosk: { x: kx, z: kz } };
    }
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
    const NT = Math.round(640 * QL);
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
    const LAWNS = [{ x: GAZ.x, z: GAZ.z, r: 34 }, { x: -612, z: -200, r: 30 }, { x: -440, z: -370, r: 22 }, { x: -760, z: -170, r: 38 }, { x: -720, z: -500, r: 34 }, { x: -470, z: -520, r: 30 },
      { x: -1170, z: -170, r: 30 }, { x: -880, z: -530, r: 28 }];  // os 2 últimos: gramados da área nova
    // trilha externa do bosque (retângulo de cantos redondos a 24 m da borda)
    const trail = [];
    { const I = 24, Rr = 30, x0 = AREA.x0 + I, x1 = AREA.x1 - I, z0 = AREA.z0 + I, z1 = AREA.z1 - I;
      const cs = [[x1 - Rr, z0 + Rr, -Math.PI / 2], [x1 - Rr, z1 - Rr, 0], [x0 + Rr, z1 - Rr, Math.PI / 2], [x0 + Rr, z0 + Rr, Math.PI]];
      cs.forEach(([cx, cz, a0]) => { for (let k = 0; k <= 6; k++) { const a = a0 + k / 6 * Math.PI / 2; trail.push([cx + Math.cos(a) * Rr, cz + Math.sin(a) * Rr]); } }); }
    ribbon(trail, 2.8, true, 0xa08f70);
    // caminho norte-sul onde ficava a borda oeste antiga (as trilhas do bosque chegam nele)
    const spine = [[OLDX0 + 24, AREA.z0 + 24], [OLDX0 + 24, AREA.z1 - 24]];
    ribbon(spine, 2.8, false, 0xa08f70);
    const fun = buildFun(scene, add, mapItems, R);
    fun.paths.push(spine);
    const skate = Skate.build(scene, add, dynamic, mapItems, SK);
    fun.excl.push(...skate.excl, { x: dock.kiosk.x, z: dock.kiosk.z, r: 6 });
    fun.paths.forEach((p) => ribbon(p, 2.2, false, 0xa08f70));
    scene.add(pathM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const placed = [];
    let tries = 0;
    while (placed.length < NT && tries < 20000) {
      tries++;
      const x = AREA.x0 + 6 + R() * (AREA.x1 - AREA.x0 - 12), z = AREA.z0 + 6 + R() * (AREA.z1 - AREA.z0 - 12);
      if (inLake(x, z, 1.12) || nearPath(x, z, loop, true, 5.5) || nearPath(x, z, loop2, true, 5.5) || nearPath(x, z, trail, true, 4.5)) continue;
      if (fun.excl.some((e) => Math.hypot(x - e.x, z - e.z) < e.r + 4) || fun.paths.some((pp) => nearPath(x, z, pp, false, 4.2))) continue;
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
      const wm = Lod.make(scene, tp.wood, tp.woodF, woodMat, list.length, { cap: 120 }), lm = Lod.make(scene, tp.leaf, tp.leafF, leafMat, list.length, { cap: 120 });
      list.forEach((p, i) => {
        const M = mat(p.x, 0, p.z, p.ry, p.k, p.k, p.k);
        wm.set(i, M); lm.set(i, M, C.setHSL(0.26 + R() * 0.07, 0.42 + R() * 0.2, 0.24 + R() * 0.08));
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
      wm.add(); lm.add();
    });
    // fileira de árvores menores em volta do parque (as normais do mapa)
    const border = [];
    for (let x = AREA.x0 + 4; x <= AREA.x1 - 4; x += 11) border.push([x, AREA.z0 + 3], [x, AREA.z1 - 3]);
    for (let z = AREA.z0 + 14; z <= AREA.z1 - 14; z += 11) border.push([AREA.x0 + 3, z], [AREA.x1 - 3, z]);
    const smallTrees = border.filter(([x, z]) => !entries.some((e) => nearPath(x, z, e, false, 5))).map(([x, z]) => ({ x, z, kind: R() < 0.3 ? 'pine' : 'round', trunkH: 2 + R(), top: 7 + R() * 4, rad: 1.8 + R() * 0.8 }));
    buildFence(scene, add, mapItems, gates);

    /* ---------- pessoas: corredores e caminhantes na pista, gente nas entradas e no gramado ---------- */
    const SH = [0xff3b30, 0xffcc00, 0x34c759, 0x007aff, 0xaf52de, 0xff9500, 0xffffff];
    for (let i = 0; i < Math.round(7 * PQ + 1); i++) walkers.push({ kind: 'loop', pts: loop, speed: 2.9 + R() * 0.6, dir: 1, width: 1.8, shirt: SH[i % SH.length], jogger: i === 0, y: 0.04 });
    for (let i = 0; i < Math.round(10 * PQ + 2); i++) walkers.push({ kind: 'loop', pts: loop, speed: 1.2 + R() * 0.3, width: 2.0, dog: i < 3, y: 0.04 });
    // pista do lago novo
    for (let i = 0; i < Math.round(3 * PQ + 1); i++) walkers.push({ kind: 'loop', pts: loop2, speed: 2.8 + R() * 0.6, dir: 1, width: 1.8, shirt: SH[(i + 3) % SH.length], y: 0.04 });
    for (let i = 0; i < Math.round(6 * PQ + 2); i++) walkers.push({ kind: 'loop', pts: loop2, speed: 1.1 + R() * 0.3, width: 2.0, dog: i < 1, y: 0.04 });
    entries.slice(6, 9).forEach((e) => walkers.push({ kind: 'line', a: e[0], b: e[e.length - 1], y: 0.04 }));
    for (let i = 0; i < 3; i++) walkers.push({ kind: 'wander', area: { x0: dock.kiosk.x - 4, x1: dock.kiosk.x + 4, z0: dock.kiosk.z + 2.5, z1: dock.kiosk.z + 6 } }); // fila do aluguel
    entries.slice(0, 3).forEach((e) => { for (let i = 0; i < 2; i++) walkers.push({ kind: 'line', a: e[0], b: e[e.length - 1], y: 0.04 }); });
    for (let i = 0; i < Math.round(5 * PQ + 1); i++) walkers.push({ kind: 'area', area: { x0: LAWNS[1].x - 18, x1: LAWNS[1].x + 18, z0: LAWNS[1].z - 18, z1: LAWNS[1].z + 18 }, kid: R() < 0.4 });
    for (let i = 0; i < 4; i++) walkers.push({ kind: 'circle', x: GAZ.x, z: GAZ.z, r: 10.5, dir: R() < 0.5 ? -1 : 1, y: 0.04 });
    // trilha do bosque e os gramados novos
    for (let i = 0; i < Math.round(6 * PQ + 1); i++) walkers.push({ kind: 'loop', pts: trail, speed: i % 2 ? 2.8 + R() * 0.5 : 1.2 + R() * 0.3, width: 1.6, y: 0.04 });
    walkers.push(...fun.walkers, ...skate.walkers);
    fun.paths.forEach((pp, k) => { const back = pp.concat(pp.slice(1, -1).reverse()); for (let i = 0; i < (k < 4 ? 2 : 1); i++) walkers.push({ kind: 'loop', pts: back, speed: 1.1 + R() * 0.4, width: 1.0, y: 0.04, kid: R() < 0.25 }); });
    LAWNS.slice(3).forEach((l) => { for (let i = 0; i < Math.round(4 * PQ + 1); i++) walkers.push({ kind: 'area', area: { x0: l.x - l.r * 0.6, x1: l.x + l.r * 0.6, z0: l.z - l.r * 0.6, z1: l.z + l.r * 0.6 }, kid: R() < 0.4 }); });

    // casal passeando com o cachorro (lado a lado, mesmo passo)
    walkers.push({ kind: 'loop', pts: loop, speed: 1.2, dir: 1, s0: 40, off: -0.4, pair: true, dog: true, shirt: 0x8e44ad, y: 0.04 },
      { kind: 'loop', pts: loop, speed: 1.2, dir: 1, s0: 40, off: 0.4, pair: true, shirt: 0x16a085, y: 0.04 });
    /* ---------- barcos: jet ski em oito e barco em volta ---------- */
    const boats = buildBoats(scene, dynamic);

    /* ---------- bichos: cachorros, pombos, pássaros voando e patos ---------- */
    const fauna = buildFauna(scene, dynamic, R, { LAWNS, loop, plaza: GAZ, kiosk: KQ, trees, dock: dock.kiosk });

    /* ---------- ciclistas, skatista, pedalinhos e placas ---------- */
    const extra = ParkExtra.build(scene, add, dynamic, { trail, LAKE, LAKE2, SK, GAZ, entries, AREA, CA: fun.CA, PG: fun.PG, dock, inLake2: (x, z, k) => inLakeOf(LAKE2, x, z, k) });

    /* ---------- lugares de decolagem ---------- */
    const spotList = [
      { id: 'parque', name: 'Parque (gramado do coreto)', x: GAZ.x + 22, z: GAZ.z + 6, heading: -Math.PI / 2 },
      { id: 'parque2', name: 'Parque (margem do lago)', x: east[0] + 6, z: east[1] + 8, heading: -Math.PI / 2 },
      { id: 'parque3', name: 'Parque (gramado oeste)', x: LAWNS[1].x, z: LAWNS[1].z + 10, heading: Math.PI / 2 },
      { id: 'parque4', name: 'Parque (parquinho)', x: fun.PG.x + 20, z: fun.PG.z + 2, heading: -Math.PI / 2 },
      { id: 'parque5', name: 'Parque (castelinho e casas do bosque)', x: fun.CA.x, z: fun.CA.z + 20, heading: 0 },
      { id: 'parque7', name: 'Parque (pista de skate)', x: SK.x + 12, z: SK.z, heading: -Math.PI / 2 },
      { id: 'parque6', name: 'Parque (lago dos pedalinhos)', x: east2[0] + 8, z: east2[1] - 12, heading: -Math.PI / 2 },
    ];

    let people = [];
    function attach(life) { people = life.people || []; fauna.attach(people); }
    let time = 0;
    function update(dt, drone) {
      time += dt;
      boats.update(dt, time, drone);
      fun.update(time);
      fauna.update(dt, time, drone);
      extra.update(dt);
      skate.update(dt);
    }
    // alvos para a filmagem
    const targets = {
      jogger: () => { const p = people.find((q) => q.w.jogger); return p ? { x: p.x, y: 1.2, z: p.z, label: 'Corredor (camiseta vermelha)' } : null; },
      jetski: () => ({ x: boats.jet.x, y: 1.0, z: boats.jet.z, label: 'Jet ski', v: boats.jet.v }),
      boat: () => ({ x: boats.boat.x, y: 1.2, z: boats.boat.z, label: 'Barco', v: boats.boat.v, h: boats.boat.h }),
      gazebo: () => ({ x: GAZ.x, y: 3.2, z: GAZ.z, label: 'Coreto' }),
      ...extra.targets,
      ...skate.targets,
    };
    return { dynamic, walkers, trees: smallTrees, update, attach, spots: spotList, inLake, targets, gazebo: GAZ, lake: LAKE, lake2: LAKE2, skate: SK, area: AREA, extra, skatePark: skate };
  }

  /* ================= jet ski e barco ================= */
  /* ================= parque: cabanas, casas temáticas abertas, parquinho e piqueniques =================
     Tudo sem porta nem janela (só os vãos): o drone entra. Devolve áreas a deixar sem árvore, trilhas,
     gente (fixa ou animada) e a animação dos brinquedos. */
  function buildFun(scene, add, mapItems, R) {
    const m = new Merger(), BOX = new THREE.BoxGeometry(1, 1, 1);
    const excl = [], walkers = [], anims = [];
    const box = (x0, x1, y0, y1, z0, z1, col, label) => { m.add(BOX, mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, x1 - x0, y1 - y0, z1 - z0), col); if (label) add({ type: 'box', minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1, label }); };
    // parede reta (ao longo de x ou z) com vãos [s0, s1, h0, h1] medidos a partir de a
    function wall(ax, az, bx, bz, y0, y1, t, col, label, holes) {
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, alongX = Math.abs(ux) > 0.5;
      const piece = (s0, s1, h0, h1) => {
        if (s1 - s0 < 0.02 || h1 - h0 < 0.02) return;
        const cx = ax + ux * (s0 + s1) / 2, cz = az + uz * (s0 + s1) / 2, sx = alongX ? s1 - s0 : t, sz = alongX ? t : s1 - s0;
        box(cx - sx / 2, cx + sx / 2, h0, h1, cz - sz / 2, cz + sz / 2, col, label);
      };
      let s = 0;
      (holes || []).slice().sort((p, q) => p[0] - q[0]).forEach(([s0, s1, h0, h1]) => { piece(s, s0, y0, y1); piece(s0, s1, y0, h0); piece(s0, s1, h1, y1); s = s1; });
      piece(s, L, y0, y1);
    }
    // casa retangular aberta: porta na frente (+z), janelas nos lados e atrás; telhado de duas águas (cumeeira em x)
    function house(x, z, w, d, H, y0, wallCol, roofCol, label, rh, noRoof) {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, t = 0.22, wy = y0 + 1.0, wy1 = y0 + 2.0;
      wall(x0, z1, x1, z1, y0, y0 + H, t, wallCol, label, [[w / 2 - 0.85, w / 2 + 0.85, y0, y0 + 2.3]]);              // frente: vão da porta
      wall(x0, z0, x1, z0, y0, y0 + H, t, wallCol, label, [[w / 2 - 0.7, w / 2 + 0.7, wy, wy1]]);                       // fundos: janela
      wall(x0, z0 + t / 2, x0, z1 - t / 2, y0, y0 + H, t, wallCol, label, [[d / 2 - 0.65, d / 2 + 0.65, wy, wy1]]);      // lados: janela
      wall(x1, z0 + t / 2, x1, z1 - t / 2, y0, y0 + H, t, wallCol, label, [[d / 2 - 0.65, d / 2 + 0.65, wy, wy1]]);
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      if (noRoof) return;
      rh = rh || d * 0.38;
      const ov = 0.5, half = d / 2 + ov, len = Math.hypot(half, rh), a = Math.atan2(rh, half), E = y0 + H;
      m.add(BOX, mat(x, E + rh / 2, z + half / 2, 0, w + 2 * ov, 0.14, len, a), roofCol);
      m.add(BOX, mat(x, E + rh / 2, z - half / 2, 0, w + 2 * ov, 0.14, len, -a), roofCol);
      for (const xe of [x0, x1]) m.triangle([xe, E, z1], [xe, E, z0], [xe, E + rh, z], wallCol), m.triangle([xe, E, z0], [xe, E, z1], [xe, E + rh, z], wallCol);
      add({ type: 'roof', x0: x0 - ov, x1: x1 + ov, z0: z - half, z1: z + half, zc: z, y0: E, y1: E + rh, label: 'telhado' });
    }

    /* ---- cabanas de madeira no bosque ---- */
    [[-790, -300], [-690, -470], [-420, -560]].forEach(([x, z], k) => {
      house(x, z, 6.5, 5, 2.8, 0, 0x7a5232, 0x4a3a2a, 'cabana');
      box(x + 1.8, x + 2.6, 3.0, 5.0, z - 1.6, z - 0.8, 0x6a6a66, 'chaminé');
      for (let y = 0.25; y < 2.8; y += 0.5) m.add(BOX, mat(x, y, z + 2.52, 0, 6.6, 0.06, 0.04), 0x5a3a22); // frisos das toras
      box(x - 2, x + 2, 0, 0.45, z + 4.2, z + 4.8, 0x6a4a2a, 'banco da cabana');
      excl.push({ x, z, r: 9 });
    });

    /* ---- casa da bruxa: torta, roxa, telhado em cone ---- */
    { const x = -745, z = -300;
      house(x, z, 6, 6, 3.2, 0, 0x4a3a5a, 0x2a1a3a, 'casa da bruxa', 0, true);
      // chapéu de bruxa: aba larga apoiada nas paredes e cone com a ponta torta
      m.add(new THREE.CylinderGeometry(5.0, 5.0, 0.25, 16), mat(x, 3.32, z), 0x2a1a3a);
      m.add(new THREE.ConeGeometry(4.2, 5.2, 12, 1, true), mat(x, 3.45 + 2.6, z), 0x2a1a3a);
      m.add(new THREE.ConeGeometry(1.0, 2.2, 8), mat(x + 0.5, 3.45 + 5.2 + 0.6, z, 0, 1, 1, 1, 0, -0.5), 0x2a1a3a);
      m.add(new THREE.CylinderGeometry(4.25, 4.25, 0.5, 16, 1, true), mat(x, 3.75, z), 0x9a6a20); // fita do chapéu
      add({ type: 'frustum', x, z, y0: 3.2, y1: 3.45, r0: 5.0, r1: 5.0, label: 'telhado da casa da bruxa' });
      add({ type: 'frustum', x, z, y0: 3.45, y1: 8.65, r0: 4.2, r1: 0, label: 'telhado da casa da bruxa' });
      m.add(new THREE.SphereGeometry(0.9, 12, 8), mat(x + 2.2, 0.55, z + 4.5, 0, 1, 0.6, 1), 0x222222); // caldeirão
      add({ type: 'sphere', x: x + 2.2, y: 0.55, z: z + 4.5, r: 0.9, label: 'caldeirão' });
      for (let k = 0; k < 6; k++) { const a = k * 1.05, r = 6.5; m.add(new THREE.SphereGeometry(0.35, 8, 6), mat(x + Math.cos(a) * r, 0.3, z + Math.sin(a) * r), 0xe07a20); } // abóboras
      excl.push({ x, z, r: 10 });
    }
    /* ---- casa de doces: rosa, glacê branco, bengalas e pirulitos ---- */
    { const x = -700, z = -400;
      house(x, z, 7, 6, 3.0, 0, 0xf2a2c4, 0x5a3020, 'casa de doces');
      for (const zz of [z - 3.1, z + 3.1]) m.add(BOX, mat(x, 3.05, zz, 0, 7.3, 0.25, 0.3), 0xffffff);
      for (const xx of [x - 1.6, x + 1.6]) {
        m.add(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), mat(xx, 1.1, z + 3.6), 0xffffff); m.add(new THREE.TorusGeometry(0.35, 0.12, 6, 10, Math.PI), mat(xx + 0.35, 2.2, z + 3.6), 0xe02020);
        add({ type: 'frustum', x: xx, z: z + 3.6, y0: 0, y1: 2.4, r0: 0.15, r1: 0.15, label: 'bengala de doce' });
      }
      [[x - 5, z + 5, 0xff4080], [x + 5, z + 5, 0x40c0ff], [x + 5.5, z - 2, 0xffd040]].forEach(([lx, lz, c]) => {
        m.add(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), mat(lx, 1.2, lz), 0xffffff); m.add(new THREE.CylinderGeometry(0.8, 0.8, 0.18, 16), mat(lx, 2.6, lz, 0, 1, 1, 1, Math.PI / 2), c);
        add({ type: 'frustum', x: lx, z: lz, y0: 0, y1: 3.4, r0: 0.3, r1: 0.3, label: 'pirulito' });
      });
      for (let k = 0; k < 10; k++) m.add(new THREE.SphereGeometry(0.22, 8, 6), mat(x - 3.4 + k * 0.75, 0.15, z + 3.3), [0xff4060, 0x40d060, 0xffd030, 0x4090ff][k % 4]);
      excl.push({ x, z, r: 10 });
    }
    /* ---- castelinho: muralha com portões, 4 torres e torre central aberta ---- */
    const CA = { x: -560, z: -540 };
    { const { x, z } = CA, S = 22, h = 4.5, t = 0.8, x0 = x - S / 2, x1 = x + S / 2, z0 = z - S / 2, z1 = z + S / 2, ST = 0xb8b0a0;
      const gate = [[S / 2 - 1.8, S / 2 + 1.8, 0, 3.6]];
      wall(x0, z1, x1, z1, 0, h, t, ST, 'muralha do castelo', gate); wall(x0, z0, x1, z0, 0, h, t, ST, 'muralha do castelo', gate);
      wall(x0, z0 + t / 2, x0, z1 - t / 2, 0, h, t, ST, 'muralha do castelo', [[S / 2 - 1, S / 2 + 1, 1.6, 3.0]]);
      wall(x1, z0 + t / 2, x1, z1 - t / 2, 0, h, t, ST, 'muralha do castelo', [[S / 2 - 1, S / 2 + 1, 1.6, 3.0]]);
      for (let s = 0.4; s < S; s += 1.6) for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) { // ameias
        const L = S, px = ax + (bx - ax) * s / L, pz = az + (bz - az) * s / L; m.add(BOX, mat(px, h + 0.4, pz, 0, 0.8, 0.8, 0.8), ST);
      }
      [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([tx, tz]) => {
        m.add(new THREE.CylinderGeometry(2.2, 2.4, 8, 14), mat(tx, 4, tz), 0xa8a090); add({ type: 'frustum', x: tx, z: tz, y0: 0, y1: 8, r0: 2.4, r1: 2.2, label: 'torre do castelo' });
        m.add(new THREE.ConeGeometry(2.8, 4, 14), mat(tx, 10, tz), 0xb03030); add({ type: 'frustum', x: tx, z: tz, y0: 8, y1: 12, r0: 2.8, r1: 0, label: 'torre do castelo' });
        m.add(new THREE.CylinderGeometry(0.05, 0.05, 2, 6), mat(tx, 13, tz), 0x333333); m.add(BOX, mat(tx + 0.5, 13.6, tz, 0, 1, 0.6, 0.04), [0x2060d0, 0xf0c020][(tx > x) ? 1 : 0]);
      });
      // torre central: oca por dentro, vãos de porta nos 4 lados e janelas altas; topo aberto com ameias
      const k0 = x - 3.5, k1 = x + 3.5, q0 = z - 3.5, q1 = z + 3.5, KH = 9, door = [[2.6, 4.4, 0, 2.8], [2.8, 4.2, 5.2, 6.6]];
      wall(k0, q1, k1, q1, 0, KH, 0.5, 0xc4bcac, 'torre central', door); wall(k0, q0, k1, q0, 0, KH, 0.5, 0xc4bcac, 'torre central', door);
      wall(k0, q0 + 0.25, k0, q1 - 0.25, 0, KH, 0.5, 0xc4bcac, 'torre central', door); wall(k1, q0 + 0.25, k1, q1 - 0.25, 0, KH, 0.5, 0xc4bcac, 'torre central', door);
      box(k0 + 0.25, k1 - 0.25, 4.3, 4.5, q0 + 0.25, z - 0.5, 0x7a5a3a, 'piso da torre'); // meio andar (dá para pousar)
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
      excl.push({ x, z, r: 20 });
    }
    /* ---- casa na árvore: tronco grosso, deque a 4,2 m com casinha aberta, escada ---- */
    { const x = -790, z = -440, FY = 4.2;
      m.add(new THREE.CylinderGeometry(0.6, 0.95, 10, 10), mat(x, 5, z), 0x5e4630); add({ type: 'frustum', x, z, y0: 0, y1: 10, r0: 0.95, r1: 0.6, label: 'tronco' });
      for (const [bx, by, bz, r] of [[0, 11.5, 0, 4.4], [3, 10, 1.5, 3], [-2.8, 10.3, -1.2, 3.2], [0.5, 10.2, -3, 3]]) { m.add(new THREE.IcosahedronGeometry(r, 1), mat(x + bx, by, z + bz), 0x3e6a2a); add({ type: 'sphere', x: x + bx, y: by, z: z + bz, r: r * 0.9, label: 'copa da árvore' }); }
      box(x - 3.5, x + 3.5, FY - 0.2, FY, z - 3.5, z + 3.5, 0x8a6a48, 'deque da casa na árvore');
      for (const [px, pz] of [[-3.2, -3.2], [3.2, -3.2], [-3.2, 3.2], [3.2, 3.2]]) { m.add(new THREE.CylinderGeometry(0.14, 0.14, FY, 6), mat(x + px, FY / 2, z + pz), 0x6a4a2a); add({ type: 'frustum', x: x + px, z: z + pz, y0: 0, y1: FY, r0: 0.15, r1: 0.15, label: 'pilar' }); }
      house(x, z - 0.5, 5, 4.4, 2.3, FY, 0xc89a5a, 0x2f6a3a, 'casa na árvore', 1.3);
      for (let y = 0.35; y < FY; y += 0.4) m.add(BOX, mat(x, y, z + 4.0, 0, 0.9, 0.06, 0.08), 0x6a4a2a); // escada
      for (const sx of [-0.45, 0.45]) m.add(BOX, mat(x + sx, FY / 2, z + 4.0, 0, 0.07, FY, 0.1), 0x6a4a2a);
      add({ type: 'box', minX: x - 0.5, maxX: x + 0.5, minY: 0, maxY: FY, minZ: z + 3.9, maxZ: z + 4.1, label: 'escada' });
      excl.push({ x, z, r: 9 });
    }

    /* ---- parquinho: balanço, escorregador, gangorra e gira-gira (com crianças) ---- */
    const PG = { x: -760, z: -170 };
    const dyn = new THREE.Group(); scene.add(dyn);
    const DM = (c) => new THREE.MeshLambertMaterial({ color: c });
    { // balanço: barra a 2,6 m ao longo de x, 3 assentos
      const x = PG.x - 8, z = PG.z - 6, H = 2.6;
      for (const sx of [-2.6, 2.6]) for (const sz of [-0.9, 0.9]) { const a = [x + sx, 0, z + sz], b = [x + sx, H, z]; add({ type: 'seg', ax: a[0], ay: 0, az: a[2], bx: b[0], by: H, bz: b[2], r: 0.08, label: 'balanço' }); m.add(new THREE.CylinderGeometry(0.07, 0.07, Math.hypot(H, 0.9), 8), mat(x + sx, H / 2, z + sz / 2, 0, 1, 1, 1, -Math.atan2(sz, H)), 0x2060c0); }
      m.add(new THREE.CylinderGeometry(0.08, 0.08, 5.4, 8), mat(x, H, z, 0, 1, 1, 1, 0, Math.PI / 2), 0x2060c0);
      add({ type: 'seg', ax: x - 2.7, ay: H, az: z, bx: x + 2.7, by: H, bz: z, r: 0.1, label: 'balanço' });
      [-1.6, 0, 1.6].forEach((sx, k) => {
        const piv = new THREE.Group(); piv.position.set(x + sx, H, z); dyn.add(piv);
        for (const rx of [-0.22, 0.22]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.1, 4), DM(0x888888)); rope.position.set(rx, -1.05, 0); piv.add(rope); }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.3), DM(0x222222)); seat.position.y = -2.1; piv.add(seat);
        const ph = k * 1.3, amp = k === 1 ? 0.15 : 0.55, w = 2.0 + k * 0.1;
        const kid = k !== 1 ? { kind: 'fixed', kid: true, cur: { x: x + sx, z, y: 0.5, h: 0, pose: 'sit' } } : null;
        if (kid) walkers.push(kid);
        anims.push((t) => { const a = amp * Math.sin(w * t + ph); piv.rotation.x = a; if (kid) { kid.cur.z = z - Math.sin(a) * 2.1 - 0.05; kid.cur.y = H - Math.cos(a) * 2.1 + 0.03; kid.cur.h = 0; } });
      });
      excl.push({ x, z, r: 5 });
    }
    { // escorregador: escada, plataforma a 2 m e rampa
      const x = PG.x + 7, z = PG.z - 8, P = 2.0;
      box(x - 0.7, x + 0.7, P - 0.1, P, z - 0.7, z + 0.7, 0xe0c020, 'escorregador');
      for (const [px, pz] of [[-0.65, -0.65], [0.65, -0.65], [-0.65, 0.65], [0.65, 0.65]]) { m.add(new THREE.CylinderGeometry(0.06, 0.06, P + 1, 6), mat(x + px, (P + 1) / 2, z + pz), 0xd03030); add({ type: 'frustum', x: x + px, z: z + pz, y0: 0, y1: P + 1, r0: 0.07, r1: 0.07, label: 'escorregador' }); }
      for (let y = 0.3; y < P; y += 0.35) m.add(BOX, mat(x, y, z - 0.95, 0, 0.8, 0.05, 0.08), 0x888888);
      const L = Math.hypot(P, 3.6), a = Math.atan2(P, 3.6);
      m.add(BOX, mat(x, P / 2, z + 0.7 + 1.8, 0, 0.8, 0.06, L, a), 0x30a0e0);
      add({ type: 'seg', ax: x, ay: P - 0.15, az: z + 0.7, bx: x, by: 0.15, bz: z + 4.3, r: 0.4, label: 'escorregador' });
      const kid = { kind: 'fixed', kid: true, cur: { x, z: z - 1.6, y: 0, h: 0, pose: 'stand' } }; walkers.push(kid);
      // ciclo: anda até a escada (3 s), sobe (2,5 s), desce o escorregador (1,2 s), volta pela lateral
      const pathPts = [[x, z + 4.8], [x + 1.6, z + 2], [x + 1.4, z - 1.6], [x, z - 1.4]];
      anims.push((t) => {
        const u = t % 7.5, c = kid.cur;
        if (u < 3) { const s = u / 3 * 3, i = Math.min(2, Math.floor(s)), f = s - i, A = pathPts[i], B = pathPts[i + 1]; c.x = A[0] + (B[0] - A[0]) * f; c.z = A[1] + (B[1] - A[1]) * f; c.y = 0; c.pose = 'stand'; c.walk = true; c.h = Math.atan2(B[0] - A[0], -(B[1] - A[1])); }
        else if (u < 5.5) { const f = (u - 3) / 2.5; c.x = x; c.z = z - 1.0 + f * 0.9; c.y = f * P; c.pose = 'stand'; c.walk = true; c.h = 0; }
        else if (u < 6.7) { const f = (u - 5.5) / 1.2; c.x = x; c.z = z + 0.7 + f * 3.6; c.y = P * (1 - f) + 0.05; c.pose = 'sit'; c.walk = false; c.h = Math.PI; }
        else { const f = (u - 6.7) / 0.8; c.x = x; c.z = z + 4.3 + f * 0.5; c.y = 0; c.pose = 'stand'; c.walk = true; c.h = Math.PI; }
      });
      excl.push({ x, z, r: 6 });
    }
    { // gangorra
      const x = PG.x - 6, z = PG.z + 9;
      m.add(BOX, mat(x, 0.3, z, 0, 0.3, 0.6, 0.4), 0x666666); add({ type: 'box', minX: x - 0.2, maxX: x + 0.2, minY: 0, maxY: 0.6, minZ: z - 0.25, maxZ: z + 0.25, label: 'gangorra' });
      const plank = new THREE.Mesh(new THREE.BoxGeometry(4, 0.08, 0.3), DM(0xe05030)); plank.position.set(x, 0.62, z); dyn.add(plank);
      const kA = { kind: 'fixed', kid: true, cur: { x: x - 1.8, z, y: 0.6, h: Math.PI / 2, pose: 'sit' } }, kB = { kind: 'fixed', kid: true, cur: { x: x + 1.8, z, y: 0.6, h: -Math.PI / 2, pose: 'sit' } };
      walkers.push(kA, kB);
      anims.push((t) => { const a = 0.26 * Math.sin(1.7 * t); plank.rotation.z = a; kA.cur.y = 0.62 - Math.sin(a) * 1.8; kB.cur.y = 0.62 + Math.sin(a) * 1.8; kA.cur.x = x - Math.cos(a) * 1.8; kB.cur.x = x + Math.cos(a) * 1.8; });
      excl.push({ x, z, r: 4 });
    }
    { // gira-gira
      const x = PG.x + 8, z = PG.z + 8;
      add({ type: 'frustum', x, z, y0: 0, y1: 0.45, r0: 1.7, r1: 1.7, flat: true, label: 'gira-gira' });
      const deck = new THREE.Group(); deck.position.set(x, 0, z); dyn.add(deck);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 0.12, 20), DM(0xf0b020)); disc.position.y = 0.4; deck.add(disc);
      for (let k = 0; k < 4; k++) { // alças: poste no meio e barra até a borda
        const a = k * Math.PI / 2, bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.06), DM(0x2050c0)); bar.position.set(Math.cos(a) * 0.75, 1.15, Math.sin(a) * 0.75); bar.rotation.y = -a; deck.add(bar);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 6), DM(0x2050c0)); post.position.set(Math.cos(a) * 1.45, 0.8, Math.sin(a) * 1.45); deck.add(post);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.8, 8), DM(0x2050c0)); hub.position.y = 0.8; deck.add(hub);
      const kids = [0, 2.1, 4.2].map((a0) => { const w = { kind: 'fixed', kid: true, a0, cur: { x, z, y: 0.46, h: 0, pose: 'stand' } }; walkers.push(w); return w; });
      anims.push((t) => { const a = t * 1.6; deck.rotation.y = -a; kids.forEach((k) => { const b = a + k.a0; k.cur.x = x + Math.cos(b) * 1.2; k.cur.z = z + Math.sin(b) * 1.2; k.cur.h = Math.atan2(-Math.sin(b), -Math.cos(b)) + Math.PI / 2 * 0; }); });
      excl.push({ x, z, r: 4 });
    }
    // bancos para os pais e crianças correndo em volta
    for (let k = 0; k < 4; k++) walkers.push({ kind: 'circle', x: PG.x, z: PG.z, r: 13 + k * 1.5, dir: k % 2 ? 1 : -1, kid: true, y: 0.04 });
    excl.push({ x: PG.x, z: PG.z, r: 18 });

    /* ---- piqueniques: toalha xadrez, cesta, família sentada, crianças correndo em volta ---- */
    const picnics = [[-728, -505], [-708, -488], [-716, -520], [-478, -528], [-460, -510], [-752, -160 + 22]];
    picnics.forEach(([x, z], k) => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) m.add(BOX, mat(x - 0.9 + i * 0.6, 0.03, z - 0.9 + j * 0.6, 0, 0.6, 0.01, 0.6), (i + j) % 2 ? 0xffffff : [0xd02828, 0x2858c8, 0x28a048][k % 3]);
      m.add(BOX, mat(x + 0.4, 0.18, z - 0.3, 0.4, 0.5, 0.3, 0.35), 0x9a6a3a); m.add(new THREE.TorusGeometry(0.2, 0.025, 4, 10, Math.PI), mat(x + 0.4, 0.33, z - 0.3, 0.4), 0x7a4a2a);
      add({ type: 'box', minX: x + 0.1, maxX: x + 0.7, minY: 0, maxY: 0.4, minZ: z - 0.55, maxZ: z - 0.05, label: 'cesta de piquenique' });
      m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 10), mat(x - 0.3, 0.06, z + 0.2), 0xffffff); m.add(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 10), mat(x - 0.1, 0.06, z - 0.4), 0xffffff);
      const n = 2 + (k % 2);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + k, px = x + Math.cos(a) * 1.5, pz = z + Math.sin(a) * 1.5; walkers.push({ kind: 'fixed', kid: i === 2, cur: { x: px, z: pz, y: 0.02, h: Math.atan2(x - px, -(z - pz)), pose: 'sit' } }); }
      walkers.push({ kind: 'circle', x, z, r: 4 + (k % 3), dir: k % 2 ? 1 : -1, kid: true, y: 0.04 });
      excl.push({ x, z, r: 6 });
    });

    /* ---- trilhas do bosque (ligam a trilha externa às casas, ao castelo e ao parquinho) ---- */
    const paths = [
      [[-816, -250], [-770, -270], [-745, -292], [-725, -350], [-700, -392], [-740, -428], [-790, -432], [-816, -450]],
      [[-790, -294], [-770, -290], [-748, -294]],
      [[-690, -576], [-690, -478], [-660, -500], [-600, -520], [-560, -528]],
      [[-560, -552], [-520, -560], [-478, -540], [-430, -556], [-384, -540]],
      [[-816, -170], [-780, -170]], [[-760, -150], [-760, -104]],
    ];

    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    return { excl, walkers, paths, update: (t) => anims.forEach((f) => f(t)), PG, CA };
  }

  /* ================= cerca em volta do parque: gradil verde com portões de tijolo nas entradas ================= */
  function buildFence(scene, add, mapItems, gates) {
    const H = 1.8, GW = 3.2, m = new Merger(), bars = new Merger();
    const barTex = new THREE.CanvasTexture(U.canvas(64, 64, (g) => {
      g.clearRect(0, 0, 64, 64); g.fillStyle = '#ffffff';
      for (let x = 2; x < 64; x += 8) g.fillRect(x, 0, 3, 64);   // 8 barras por painel de 2,4 m (~30 cm)
    }));
    barTex.wrapS = THREE.RepeatWrapping;
    const COL = 0x2f4a33, BRICK = 0x9a4a32;
    // cada lado: lista de vãos (portões) ao longo dele
    const sides = [
      { a: [AREA.x0, AREA.z0], b: [AREA.x1, AREA.z0] }, { a: [AREA.x0, AREA.z1], b: [AREA.x1, AREA.z1] },
      { a: [AREA.x0, AREA.z0], b: [AREA.x0, AREA.z1] }, { a: [AREA.x1, AREA.z0], b: [AREA.x1, AREA.z1] },
    ];
    sides.forEach(({ a, b }) => {
      const alongX = a[1] === b[1], L = alongX ? b[0] - a[0] : b[1] - a[1];
      const at = (s) => (alongX ? [a[0] + s, a[1]] : [a[0], a[1] + s]);
      const cuts = gates.filter((g) => (alongX ? g[1] === a[1] : g[0] === a[0])).map((g) => (alongX ? g[0] - a[0] : g[1] - a[1])).sort((p, q) => p - q);
      const runs = []; let s0 = 0;
      cuts.forEach((c) => { runs.push([s0, c - GW]); s0 = c + GW; });
      runs.push([s0, L]);
      cuts.forEach((c) => { // pilares do portão
        for (const s of [c - GW - 0.3, c + GW + 0.3]) {
          const [x, z] = at(s);
          m.add(new THREE.BoxGeometry(0.6, 2.4, 0.6), mat(x, 1.2, z), BRICK);
          m.add(new THREE.BoxGeometry(0.75, 0.12, 0.75), mat(x, 2.46, z), 0xd8d0c0);
          add({ type: 'box', minX: x - 0.3, maxX: x + 0.3, minY: 0, maxY: 2.5, minZ: z - 0.3, maxZ: z + 0.3, label: 'portão do parque' });
        }
      });
      runs.forEach(([r0, r1]) => {
        if (r1 - r0 < 0.5) return;
        const [x0, z0] = at(r0), [x1, z1] = at(r1), len = r1 - r0;
        // painel de barras (textura com transparência), corrimão em cima e embaixo
        const u = len / 2.4;
        if (alongX) bars.quad([x0, 0.08, z0], [x1, 0.08, z0], [x1, H, z0], [x0, H, z0], [0, 0, u, 1], 0xffffff);
        else bars.quad([x0, 0.08, z0], [x0, 0.08, z1], [x0, H, z1], [x0, H, z0], [0, 0, u, 1], 0xffffff);
        for (const y of [0.12, H - 0.05]) m.add(new THREE.BoxGeometry(alongX ? len : 0.06, 0.06, alongX ? 0.06 : len), mat((x0 + x1) / 2, y, (z0 + z1) / 2), COL);
        for (let s = r0; s <= r1 + 0.01; s += 2.4) { const [px, pz] = at(Math.min(s, r1)); m.add(new THREE.BoxGeometry(0.09, H + 0.12, 0.09), mat(px, (H + 0.12) / 2, pz), COL); }
        add({ type: 'box', minX: Math.min(x0, x1) - 0.06, maxX: Math.max(x0, x1) + 0.06, minY: 0, maxY: H, minZ: Math.min(z0, z1) - 0.06, maxZ: Math.max(z0, z1) + 0.06, label: 'cerca do parque' });
      });
    });
    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const bm = new THREE.MeshLambertMaterial({ color: COL, map: barTex, alphaTest: 0.5, side: THREE.DoubleSide });
    scene.add(bars.mesh(bm));
    mapItems.fences.push({ x0: AREA.x0, x1: AREA.x1, z0: AREA.z0, z1: AREA.z1 });
  }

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
    const jetP = (t) => [LAKE.x + 0.6 * LAKE.rx * Math.sin(t), LAKE.z + 0.42 * LAKE.rz * Math.sin(2 * t)];
    const boatP = (t) => [LAKE.x + 0.77 * LAKE.rx * Math.cos(-t), LAKE.z + 0.73 * LAKE.rz * Math.sin(-t)];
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
      const m = new THREE.InstancedMesh(p.geo, p.mat || M(0xffffff), Math.max(1, n)); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (n > 0) Lod.dyn(m); else m.count = 0; scene.add(m);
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
    // praças das cidades: chafariz e praça arborizada do centro, coreto da cidadezinha (anel livre em volta do meio)
    const SITES = [{ x: 130, z: -130, ri: 5.6, r: 9.5 }, { x: 160, z: -190, ri: 5, r: 8.5 }, { x: 400, z: -34.5, ri: 5.6, r: 11 }];
    // ponto da praça para o cachorro ir, com o caminho livre (poste, banco, árvore)
    const inSite = (st, fx, fz) => {
      let q = null;
      for (let k = 0; k < 10; k++) {
        const a = Math.random() * 6.28, rr = st.ri + Math.random() * (st.r - st.ri);
        q = [st.x + Math.cos(a) * rr, st.z + Math.sin(a) * rr];
        if (fx == null) break;
        let ok = !U.blocked(q[0], q[1], 0.4, 0.5);
        for (let t = 0.4; t < 0.99 && ok; t += 0.2) if (U.blocked(fx + (q[0] - fx) * t, fz + (q[1] - fz) * t, 0.4, 0.45)) ok = false;
        if (ok) break;
      }
      return q;
    };
    const NPD = U.quality === 'leve' ? 4 : 6, ND = Math.round((NPD + 5) * U.dens.animals); // × ajuste de bichos (0% = nenhum)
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
      const site = i >= NPD ? SITES[(i - NPD) % SITES.length] : null;
      const l = site ? { x: site.x, z: site.z } : P.LAWNS[i % P.LAWNS.length];
      const [sx, sz] = site ? inSite(site) : [l.x + (R() - 0.5) * 20, l.z + (R() - 0.5) * 20];
      dogs.push({ site, x: sx, z: sz, h: R() * 6, sayT: 5 + R() * 20, v: 0, phase: R() * 6, owner: null, side: R() < 0.5 ? -1 : 1, barkT: 0, free: i >= 3, tx: 0, tz: 0, wait: 0, k: 0.8 + R() * 0.5, big: R() < 0.4,
        obs: { type: 'sphere', x: 0, y: 0.5, z: 0, r: 0.35, label: 'cachorro' } });
    }
    dogs.forEach((d) => dynamic.push(d.obs));
    function attach(people) {
      const owners = people.filter((p) => p.w.dog);
      dogs.forEach((d, i) => { if (!d.free && owners[i]) d.owner = owners[i]; });
    }

    /* ---- pombos no chão (voam quando o drone chega) ---- */
    const A0 = U.dens.animals > 0 ? 1 : 0; // 0% de bichos: nenhum
    const NPP = Math.round(24 * AQ + 6 * A0), NPS = Math.round(8 * AQ + 2 * A0), NPG = NPP + NPS * SITES.length;
    const pigParts = instParts([
      { geo: SPH, x: 0, y: 0.16, z: 0, sx: 0.09, sy: 0.08, sz: 0.15, tint: true },
      { geo: SPH, x: 0, y: 0.26, z: -0.12, sx: 0.05, sy: 0.05, sz: 0.05, mat: M(0x5d6b7a) },
      { geo: wingG, x: 0.04, y: 0.2, z: 0, sx: 0.3, sz: 0.5, tint: true, wing: 1 },
      { geo: wingL, x: -0.04, y: 0.2, z: 0, sx: 0.3, sz: 0.5, tint: true, wing: -1 },
    ], NPG, [0x8a94a0, 0x9aa4ae, 0x6e7884, 0xb0b6bc]);
    const roosts = [{ x: P.plaza.x, z: P.plaza.z + 9, r: 6 }, { x: P.kiosk.x, z: P.kiosk.z + 6, r: 5 }, { x: P.LAWNS[1].x, z: P.LAWNS[1].z, r: 8 }, { x: P.dock.x + 6, z: P.dock.z, r: 4 }, ...SITES.map((st) => ({ x: st.x, z: st.z, r: st.r, ri: st.ri }))];
    const pigeons = [];
    for (let i = 0; i < NPG; i++) {
      const r0 = i < NPP ? roosts[i % 4] : roosts[4 + Math.floor((i - NPP) / NPS)], a = R() * 6.28, rr = (r0.ri || 0) + R() * (r0.r - (r0.ri || 0));
      pigeons.push({ x: r0.x + Math.cos(a) * rr, y: 0, z: r0.z + Math.sin(a) * rr, h: R() * 6, st: 'ground', t: R() * 3, vx: 0, vy: 0, vz: 0, flap: R() * 6, roost: r0, peck: 0,
        obs: { type: 'sphere', x: 0, y: -50, z: 0, r: 0.22, label: 'pombo' } });
    }
    pigeons.forEach((p) => dynamic.push(p.obs));

    /* ---- pássaros voando em círculos sobre as árvores ---- */
    // bandos pelo mapa todo (menos na zona de guerra): [x, z, altura mínima] — mais alto onde tem prédio/chaminé
    const FLOCKS = [[0, 0, 32], [-240, -245, 32], [-112, 62, 34], [-8, 338, 38], [40, 420, 38], [-64, 492, 32], [100, -335, 60], [400, -35, 72], [200, 200, 30], [-300, 150, 30], [150, -550, 30], [600, 150, 30], [-200, 650, 30], [-950, -300, 30], [900, -900, 30]];
    const NPARK = Math.round(8 * AQ + 2 * A0), PER = AQ < 0.7 ? 2 : 3;
    const NB = NPARK + FLOCKS.length * PER * A0; // bandos pelo mapa: também somem com 0% de bichos
    const birdParts = instParts([
      { geo: SPH, x: 0, y: 0, z: 0, sx: 0.12, sy: 0.1, sz: 0.3, tint: true },
      { geo: wingG, x: 0.06, y: 0.02, z: 0, sx: 0.65, sz: 0.55, tint: true, wing: 1 },
      { geo: wingL, x: -0.06, y: 0.02, z: 0, sx: 0.65, sz: 0.55, tint: true, wing: -1 },
    ], NB, [0xf4f4f4, 0x2a2a2a, 0xdedede]);
    const birds = [];
    for (let i = 0; i < NB; i++) {
      const f = i >= NPARK ? FLOCKS[Math.floor((i - NPARK) / PER)] : null;
      const t = f ? { x: f[0], z: f[1] } : P.trees[Math.floor(R() * P.trees.length)] || { x: LAKE.x, z: LAKE.z };
      birds.push({ cx: t.x + (R() - 0.5) * 60, cz: t.z + (R() - 0.5) * 60, R: 25 + R() * 50, y0: (f ? f[2] : 30) + R() * 22, a: R() * 6.28, w: (R() < 0.5 ? -1 : 1) * (0.15 + R() * 0.12), flap: R() * 6, x: 0, y: 0, z: 0, h: 0, dodge: 0,
        obs: { type: 'sphere', x: 0, y: 0, z: 0, r: 0.3, label: 'pássaro' } });
    }
    birds.forEach((b) => dynamic.push(b.obs));

    /* ---- patos no lago ---- */
    const NK = Math.round(8 * AQ + 2 * A0);
    const duckParts = instParts([
      { geo: SPH, x: 0, y: 0.12, z: 0, sx: 0.16, sy: 0.12, sz: 0.26, tint: true },
      { geo: SPH, x: 0, y: 0.32, z: -0.2, sx: 0.08, sy: 0.08, sz: 0.09, mat: M(0x1f6b3a) },
      { geo: SPH, x: 0, y: 0.3, z: -0.3, sx: 0.04, sy: 0.025, sz: 0.06, mat: M(0xf0a020) },
    ], NK, [0x8a6a48, 0xa07a50, 0xf5f5f5]);
    const ducks = [];
    for (let i = 0; i < NK; i++) ducks.push({ L: i % 2 ? LAKE2 : LAKE, x: 0, z: 0, h: R() * 6, tx: 0, tz: 0, t: 0, obs: { type: 'sphere', x: 0, y: 0.15, z: 0, r: 0.25, label: 'pato' } });
    ducks.forEach((d) => { do { d.x = d.L.x + (R() - 0.5) * d.L.rx * 1.4; d.z = d.L.z + (R() - 0.5) * d.L.rz * 1.4; } while (!inLakeOf(d.L, d.x, d.z, 0.8)); d.tx = d.x; d.tz = d.z; dynamic.push(d.obs); });

    let chirpT = 1;
    function update(dt, time, drone) {
      const dr = drone && drone.state !== 'off' && drone.state !== 'crashed' && drone.rotor > 0.05 ? drone : null;
      const agl = dr ? dr.pos.y - (dr.groundY || 0) : 99;
      // ---- cachorros
      dogs.forEach((d, i) => {
        let tx = d.x, tz = d.z, sp = 0;
        // corre atrás do drone baixo (o da praça não se afasta mais de 45 m dela)
        const chase = dr && agl < 9 && Math.hypot(dr.pos.x - d.x, dr.pos.z - d.z) < 28 && (!d.site || Math.hypot(dr.pos.x - d.site.x, dr.pos.z - d.site.z) < 45);
        d.sayT -= dt;
        if (!chase && d.sayT <= 0) { Sfx.bark(d.x, 0.6, d.z, d.big); d.sayT = 8 + Math.random() * 25; } // late sozinho de vez em quando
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
          if (d.wait <= 0 && Math.hypot(d.tx - d.x, d.tz - d.z) < 0.6) { if (d.site) { const q = inSite(d.site, d.x, d.z); d.tx = q[0]; d.tz = q[1]; } else { const l = P.LAWNS[i % P.LAWNS.length]; d.tx = l.x + (Math.random() - 0.5) * l.r * 1.5; d.tz = l.z + (Math.random() - 0.5) * l.r * 1.5; } d.wait = 2 + Math.random() * 6; if (Math.random() < 0.15) Sfx.bark(d.x, 0.6, d.z, d.big); }
          tx = d.tx; tz = d.tz; sp = d.wait > 0 ? 0 : Math.random() < 0.002 ? 0 : 2.8;
          if (d.wait > 0) sp = 0;
          if (Math.hypot(d.tx - d.x, d.tz - d.z) > 0.6 && d.wait <= 0) sp = 2.8;
        }
        if (sp > 0) {
          const want = headingOf(tx - d.x, tz - d.z);
          d.h = angTo(d.h, want, Math.min(1, dt * 6));
          const nx = d.x + Math.sin(d.h) * sp * dt, nz = d.z - Math.cos(d.h) * sp * dt;
          const inside = U.blocked(d.x, d.z, 0.45, 0.18); // nasceu dentro de um banco: deixa sair
          if (!inLake(nx, nz, 0.98) && (inside || !U.blocked(nx + Math.sin(d.h) * 0.4, nz - Math.cos(d.h) * 0.4, 0.45, 0.18))) { d.x = nx; d.z = nz; } else if (!d.owner || chase) d.tx = d.x, d.tz = d.z;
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
          else if (!p.peck) { const nx = p.x + Math.sin(p.h) * 0.25 * dt, nz = p.z - Math.cos(p.h) * 0.25 * dt, dd = Math.hypot(nx - p.roost.x, nz - p.roost.z); if (dd < p.roost.r && dd > (p.roost.ri || 0)) { p.x = nx; p.z = nz; } else p.h += Math.PI; }
          p.y = 0;
          p.obs.y = -50;
        } else if (p.st === 'fly') {
          p.t -= dt;
          p.vy += (p.t > 2 ? 1.5 : -2.5) * dt; p.vy = Math.max(-3, Math.min(5, p.vy));
          p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); p.z += p.vz * dt;
          p.h = headingOf(p.vx, p.vz); p.flap += dt * 22;
          if (p.t <= 0 && !near) { // pousa em outro poleiro
            const near2 = roosts.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 300); // pousa num poleiro da mesma região
            const r0 = near2.length ? near2[Math.floor(Math.random() * near2.length)] : p.roost;
            p.roost = r0; const a = Math.random() * 6.28, rr = (r0.ri || 0) + Math.random() * (r0.r - (r0.ri || 0));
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
        } else if (L) { // passarinhos nas árvores das praças
          const st = SITES.find((q) => Math.hypot(q.x - L.x, q.z - L.z) < 70);
          if (st) Sfx.chirp(st.x + (Math.random() - 0.5) * 18, 6, st.z + (Math.random() - 0.5) * 18, Math.random() < 0.5 ? 0 : 1);
        }
      }
    }
    return { update, attach };
  }

  window.Park = { build, AREA, LAKE, inLake };
})();
