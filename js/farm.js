/* Fazenda: plantações, celeiro, silos, casa, galinheiro, pasto com cerca, pomar e fardos de feno. */
(function () {
  'use strict';
  const { Merger, mat, top } = U;

  const AREA = { x0: -258, x1: -72, z0: 54, z1: 258 };
  const PASTURE = { x0: -205, x1: -150, z0: 60, z1: 130 };
  const COOP = { x0: -130, x1: -108, z0: 92, z1: 110 };
  const CORN = { x0: -250, x1: -150, z0: 140, z1: 200 };
  const ROWS = { x0: -140, x1: -80, z0: 120, z1: 200 };
  const PLOW = { x0: -250, x1: -150, z0: 208, z1: 250 };
  const ORCHARD = { x0: -140, x1: -80, z0: 208, z1: 250 };
  const YARD = { x0: -145, x1: -86, z0: 58, z1: 112 };

  function soilTexture(R, rows) {
    return U.texture(U.canvas(256, 256, (g) => {
      g.fillStyle = '#7a5838'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1800; i++) {
        g.fillStyle = 'hsl(28,' + (30 + R() * 15) + '%,' + (22 + R() * 14) + '%)';
        g.beginPath(); g.arc(R() * 256, R() * 256, 0.8 + R() * 2, 0, Math.PI * 2); g.fill();
      }
      if (rows) for (let y = 0; y < 256; y += 16) { g.fillStyle = 'rgba(40,25,10,.45)'; g.fillRect(0, y, 256, 5); g.fillStyle = 'rgba(160,120,80,.25)'; g.fillRect(0, y + 8, 256, 3); }
    }));
  }

  function build(scene, add, mapItems) {
    const R = U.rng(4242);
    const out = { trees: [], walkers: [], pasture: PASTURE, coop: COOP, plow: PLOW, yard: YARD };
    const fixUV = (g, k) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / k, p.getZ(i) / k); return g; };

    /* ---- chão das áreas ---- */
    const grass = new Merger();
    top(grass, PASTURE.x0, PASTURE.x1, 0.02, PASTURE.z0, PASTURE.z1, 0x76a24f);
    top(grass, ORCHARD.x0, ORCHARD.x1, 0.02, ORCHARD.z0, ORCHARD.z1, 0x6e9a4c);
    top(grass, YARD.x0, YARD.x1, 0.015, YARD.z0, YARD.z1, 0x9a9264);
    scene.add(grass.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const soil = new Merger();
    top(soil, CORN.x0, CORN.x1, 0.025, CORN.z0, CORN.z1, 0xffffff);
    top(soil, ROWS.x0, ROWS.x1, 0.025, ROWS.z0, ROWS.z1, 0xffffff);
    scene.add(new THREE.Mesh(fixUV(soil.build(), 6), new THREE.MeshLambertMaterial({ map: soilTexture(R, false) })));
    const plow = new Merger();
    top(plow, PLOW.x0, PLOW.x1, 0.025, PLOW.z0, PLOW.z1, 0xffffff);
    const plowTex = soilTexture(R, true);
    scene.add(new THREE.Mesh(fixUV(plow.build(), 8), new THREE.MeshLambertMaterial({ map: plowTex })));
    mapItems.areas.push(
      { minX: PASTURE.x0, maxX: PASTURE.x1, minZ: PASTURE.z0, maxZ: PASTURE.z1, color: 'rgba(150,200,100,.55)' },
      { minX: CORN.x0, maxX: CORN.x1, minZ: CORN.z0, maxZ: CORN.z1, color: 'rgba(200,190,90,.55)' },
      { minX: ROWS.x0, maxX: ROWS.x1, minZ: ROWS.z0, maxZ: ROWS.z1, color: 'rgba(90,170,80,.55)' },
      { minX: PLOW.x0, maxX: PLOW.x1, minZ: PLOW.z0, maxZ: PLOW.z1, color: 'rgba(140,100,60,.6)' },
      { minX: ORCHARD.x0, maxX: ORCHARD.x1, minZ: ORCHARD.z0, maxZ: ORCHARD.z1, color: 'rgba(110,160,80,.5)' },
    );

    // terra solta: o vento das hélices levanta poeira
    if (mapItems.dusty) for (const r of [CORN, ROWS, PLOW, YARD, COOP]) mapItems.dusty.push({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1 });

    /* ---- milharal (instanciado) ---- */
    const plant = new Merger();
    plant.add(new THREE.CylinderGeometry(0.025, 0.035, 2.1, 6, 1, true), mat(0, 1.05, 0), 0x7f9c3a);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.4, y = 0.6 + k * 0.32;
      plant.add(new THREE.ConeGeometry(0.07, 0.95, 5), mat(Math.sin(a) * 0.3, y, Math.cos(a) * 0.3, a, 1, 1, 0.35, 1.0), k % 2 ? 0x6f9a2e : 0x86ad3a);
    }
    plant.add(new THREE.ConeGeometry(0.06, 0.35, 5), mat(0, 2.25, 0), 0xd9c46a);
    plant.add(new THREE.CylinderGeometry(0.05, 0.04, 0.25, 6), mat(0.06, 1.25, 0, 0, 1, 1, 1, 0.3), 0xe5d27a);
    const pts = [];
    for (let z = CORN.z0 + 1; z < CORN.z1 - 0.5; z += 1.3) for (let x = CORN.x0 + 0.6; x < CORN.x1 - 0.5; x += 0.9) pts.push([x + (R() - 0.5) * 0.25, z + (R() - 0.5) * 0.25]);
    // pés leves (planos cruzados com desenho), iguais aos da fazenda nova
    const corn = window.Farm2 && Farm2.crossGeo ? new THREE.InstancedMesh(Farm2.crossGeo(1.3, 2.5), Farm2.cornMat(), pts.length) : new THREE.InstancedMesh(plant.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), pts.length);
    pts.forEach(([x, z], i) => { const s = 0.8 + R() * 0.35; corn.setMatrixAt(i, mat(x, 0, z, R() * 6.28, s, s, s)); });
    add({ type: 'box', minX: CORN.x0 + 0.3, maxX: CORN.x1 - 0.3, minY: 0, maxY: 2.1, minZ: CORN.z0 + 0.6, maxZ: CORN.z1 - 0.3, label: 'milharal', crop: true });
    corn.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3((CORN.x0 + CORN.x1) / 2, 1.2, (CORN.z0 + CORN.z1) / 2), Math.hypot(CORN.x1 - CORN.x0, CORN.z1 - CORN.z0) / 2 + 3); // recorte de tela pelo talhão
    scene.add(corn); Lod.register(corn, corn.geometry.boundingSphere.center, corn.geometry.boundingSphere.radius, Lod.FAR_SMALL);

    /* ---- canteiros em fileiras (verdura) ---- */
    const rows = new Merger();
    const L = ROWS.z1 - ROWS.z0 - 2;
    for (let x = ROWS.x0 + 1; x < ROWS.x1 - 0.5; x += 1.1) {
      rows.add(new THREE.CylinderGeometry(0.38, 0.38, L, 10, 1, true, Math.PI / 2, Math.PI), mat(x, 0.03, (ROWS.z0 + ROWS.z1) / 2, 0, 1, 1, 1, Math.PI / 2), R() < 0.5 ? 0x4f9a3a : 0x5fae44);
    }
    scene.add(rows.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    add({ type: 'box', minX: ROWS.x0 + 0.6, maxX: ROWS.x1 - 0.5, minY: 0, maxY: 0.4, minZ: ROWS.z0 + 1, maxZ: ROWS.z1 - 1, label: 'canteiro', crop: true });

    /* ---- pomar ---- */
    const fruits = [];
    for (let x = ORCHARD.x0 + 4; x < ORCHARD.x1 - 2; x += 6.5) {
      for (let z = ORCHARD.z0 + 4; z < ORCHARD.z1 - 2; z += 6.5) {
        const rad = 1.6 + R() * 0.5, topY = 4 + R() * 1.2;
        out.trees.push({ x, z, kind: 'round', trunkH: 1.4, top: topY, rad, color: 0x4f8f35 });
        const cp = U.canopy({ trunkH: 1.4, top: topY, rad });
        for (let k = 0; k < 9; k++) {
          const a = R() * Math.PI * 2, el = (R() - 0.3) * 1.2;
          fruits.push([x + Math.cos(a) * Math.cos(el) * rad * 0.9, cp.cy + Math.sin(el) * cp.ry * 0.85, z + Math.sin(a) * Math.cos(el) * rad * 0.9]);
        }
      }
    }
    const fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshLambertMaterial({ color: 0xff8a1e }), fruits.length); fruit.frustumCulled = false; // instâncias espalhadas: o recorte padrão usaria só a origem
    fruits.forEach((p, i) => fruit.setMatrixAt(i, mat(p[0], p[1], p[2])));
    fruit.userData = { chunk: true, maxD: Lod.FAR_SMALL }; scene.add(fruit);

    /* ---- construções ---- */
    const hm = City.newHouseMergers();
    const farmhouse = City.house(hm, R, { x: -132, z: 70, w: 11, d: 8, floors: 1, front: -1, wallColor: 0xf6f0e2, roofColor: 0xa0442c });
    City.houseObstacles(add, farmhouse, 'casa da fazenda');
    const barn = City.house(hm, R, { x: -106, z: 78, w: 16, d: 12, floors: 2, front: -1, wallColor: 0xa8322a, roofColor: 0x4a4f55, roofH: 4.2, chimney: false });
    City.houseObstacles(add, barn, 'celeiro');
    const coop = City.house(hm, R, { x: -124, z: 99, w: 4.5, d: 3, floors: 1, front: -1, wallH: 1.9, roofH: 1.1, overhang: 0.25, wallColor: 0xb08a5a, roofColor: 0x6b4a3a, chimney: false, noWindows: true });
    City.houseObstacles(add, coop, 'galinheiro');
    City.addHouseMeshes(scene, hm, City.houseMaterials());
    mapItems.boxes.push(
      { minX: farmhouse.x0, maxX: farmhouse.x1, minZ: farmhouse.z0, maxZ: farmhouse.z1 },
      { minX: barn.x0, maxX: barn.x1, minZ: barn.z0, maxZ: barn.z1 },
      { minX: coop.x0, maxX: coop.x1, minZ: coop.z0, maxZ: coop.z1 },
    );

    const fm = new Merger();
    // portão grande do celeiro com X branco
    const bz = barn.z0 - 0.04;
    fm.quad([-104, 0, bz], [-108, 0, bz], [-108, 4.6, bz], [-104, 4.6, bz], null, 0x7d241e);
    const bar = (x0, y0, x1, y1) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      fm.add(new THREE.BoxGeometry(len, 0.22, 0.05), mat((x0 + x1) / 2, (y0 + y1) / 2, bz - 0.03, 0, 1, 1, 1, 0, Math.atan2(y1 - y0, x1 - x0)), 0xf4f1ea);
    };
    bar(-108, 0.1, -104, 4.5); bar(-108, 4.5, -104, 0.1); bar(-108, 4.55, -104, 4.55); bar(-108, 0.1, -108, 4.55); bar(-104, 0.1, -104, 4.55);
    // cantos brancos do celeiro
    for (const [x, z] of [[barn.x0, barn.z0], [barn.x1, barn.z0], [barn.x0, barn.z1], [barn.x1, barn.z1]]) fm.add(new THREE.BoxGeometry(0.25, barn.wallH, 0.25), mat(x, barn.wallH / 2, z), 0xf4f1ea);
    // silos redondos com cúpula
    for (const [sx, sz, r, h] of [[-90, 66, 3, 13], [-90, 79, 2.5, 11]]) {
      fm.add(new THREE.CylinderGeometry(r, r, h, 32, 1, true), mat(sx, h / 2, sz), 0xc9cfd3);
      for (let y = 2; y < h; y += 2.2) fm.add(new THREE.TorusGeometry(r + 0.03, 0.06, 6, 32), mat(sx, y, sz, 0, 1, 1, 1, Math.PI / 2), 0x9aa1a6);
      fm.add(new THREE.SphereGeometry(r, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(sx, h, sz), 0xaab2b8);
      add({ type: 'frustum', x: sx, z: sz, y0: 0, y1: h + r * 0.7, r0: r, r1: r, label: 'silo' });
      mapItems.circles.push({ x: sx, z: sz, r });
    }
    // bebedouro
    fm.add(new THREE.BoxGeometry(3, 0.6, 0.9), mat(-160, 0.3, 100), 0x8e9499);
    fm.add(new THREE.BoxGeometry(2.8, 0.05, 0.7), mat(-160, 0.58, 100), 0x4f8fc9);
    add({ type: 'box', minX: -161.5, maxX: -158.5, minY: 0, maxY: 0.6, minZ: 99.55, maxZ: 100.45, label: 'bebedouro' });
    // espantalho no milharal
    const sx = -200, sz = 170;
    fm.add(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8), mat(sx, 1.3, sz), 0x7a5a3a);
    fm.add(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 8), mat(sx, 2.0, sz, 0, 1, 1, 1, 0, Math.PI / 2), 0x7a5a3a);
    fm.add(new THREE.CylinderGeometry(0.25, 0.32, 0.8, 12), mat(sx, 1.85, sz), 0x3d6ea8);
    fm.add(new THREE.SphereGeometry(0.2, 14, 10), mat(sx, 2.45, sz), 0xe8d29a);
    fm.add(new THREE.ConeGeometry(0.42, 0.35, 16), mat(sx, 2.7, sz), 0xc9a456);
    add({ type: 'frustum', x: sx, z: sz, y0: 0, y1: 2.9, r0: 0.4, r1: 0.4, label: 'espantalho' });
    scene.add(fm.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    /* ---- cercas ---- */
    const posts = [], rails = new Merger();
    const fence = (x0, z0, x1, z1, gap) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.5));
      const ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= n; i++) posts.push([x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
      const segs = gap ? [[0, 0.42], [0.58, 1]] : [[0, 1]];
      for (const [a, b] of segs) {
        const ax = x0 + (x1 - x0) * a, az = z0 + (z1 - z0) * a, bx2 = x0 + (x1 - x0) * b, bz2 = z0 + (z1 - z0) * b;
        const l = len * (b - a), cx = (ax + bx2) / 2, cz = (az + bz2) / 2;
        for (const y of [0.55, 1.05]) rails.add(new THREE.BoxGeometry(0.06, 0.1, l), mat(cx, y, cz, ang), 0xb79b74);
        add({ type: 'seg', ax, ay: 1.05, az, bx: bx2, by: 1.05, bz: bz2, r: 0.06, label: 'cerca' });
        add({ type: 'seg', ax, ay: 0.55, az, bx: bx2, by: 0.55, bz: bz2, r: 0.06, label: 'cerca' });
      }
    };
    const rect = (b, gapSide) => {
      fence(b.x0, b.z0, b.x1, b.z0, gapSide === 'n'); fence(b.x1, b.z0, b.x1, b.z1, gapSide === 'e');
      fence(b.x1, b.z1, b.x0, b.z1, gapSide === 's'); fence(b.x0, b.z1, b.x0, b.z0, gapSide === 'w');
    };
    rect(PASTURE, 'e');
    rect(COOP, 'e');
    const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.08, 1.3, 8), new THREE.MeshLambertMaterial({ color: 0x8a6d4a }), posts.length); postMesh.frustumCulled = false; // instâncias espalhadas: o recorte padrão usaria só a origem
    posts.forEach(([x, z], i) => postMesh.setMatrixAt(i, mat(x, 0.65, z)));
    postMesh.userData = { chunk: true, maxD: Lod.FAR_SMALL }; scene.add(postMesh);
    scene.add(rails.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    mapItems.fences.push(PASTURE, COOP);

    /* ---- fardos de feno redondos ---- */
    const bales = [[-99, 96], [-96.5, 96.6], [-94, 96], [-97.8, 99], [-95.2, 99.4], [-165, 66], [-190, 120], [-182, 72], [-238, 228], [-215, 245], [-170, 215]];
    const strawTex = U.texture(U.canvas(64, 64, (g) => {
      g.fillStyle = '#d8bd6a'; g.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 300; i++) { g.fillStyle = R() < 0.5 ? '#c4a552' : '#ead48a'; g.fillRect(R() * 64, R() * 64, 1 + R() * 3, 1); }
    }));
    const baleMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.75, 0.75, 1.2, 22), new THREE.MeshLambertMaterial({ map: strawTex }), bales.length); baleMesh.frustumCulled = false; // instâncias espalhadas: o recorte padrão usaria só a origem
    bales.forEach(([x, z], i) => {
      baleMesh.setMatrixAt(i, mat(x, 0.75, z, R() * 6.28, 1, 1, 1, 0, Math.PI / 2));
      add({ type: 'sphere', x, y: 0.75, z, r: 0.8, label: 'fardo de feno' });
    });
    baleMesh.userData = { chunk: true, maxD: Lod.FAR_SMALL }; scene.add(baleMesh);

    /* ---- pessoas da fazenda ---- */
    out.walkers.push({ kind: 'wander', area: { x0: -140, x1: -92, z0: 60, z1: 90 } });
    out.walkers.push({ kind: 'wander', area: { x0: -140, x1: -92, z0: 60, z1: 90 } });
    out.walkers.push({ kind: 'wander', area: { x0: ORCHARD.x0 + 2, x1: ORCHARD.x1 - 2, z0: ORCHARD.z0 + 2, z1: ORCHARD.z1 - 2 } });
    out.walkers.push({ kind: 'wander', area: { x0: COOP.x0 + 1, x1: COOP.x1 - 1, z0: COOP.z0 + 4, z1: COOP.z1 - 1 } });
    out.walkers.push({ kind: 'line', a: [ROWS.x0 + 0.45, ROWS.z0 + 2], b: [ROWS.x0 + 0.45, ROWS.z1 - 2] });
    return out;
  }

  window.Farm = { build, AREA };
})();
