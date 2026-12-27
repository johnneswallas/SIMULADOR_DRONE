/* Área industrial (norte): galpões de telhado redondo, fábrica com chaminés e fumaça, silos, tanques,
   esteira de canos suspensos, pátio de contêineres com guindaste girando, linha de alta tensão e torres de luz. */
(function () {
  'use strict';
  const { Merger, mat, walls, top, TOD } = U;

  function build(scene, add, mapItems) {
    const R = U.rng(5150);
    const out = { parkedTrucks: [], truckRoutes: [], walkers: [], update: null };
    const m = new Merger();          // estruturas com cor por vértice
    const wire = new Merger();       // treliças finas (linhas)
    const dark = new Merger();       // portas e vidros
    const box = (x0, x1, y0, y1, z0, z1, color, label, noTop) => {
      walls(m, x0, x1, y0, y1, z0, z1, 1, 1, color);
      if (!noTop) top(m, x0, x1, y1, z0, z1, color);
      return add({ type: 'box', minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1, label });
    };
    const cyl = (x, z, r, y0, y1, color, label, segs) => {
      m.add(new THREE.CylinderGeometry(r, r, y1 - y0, segs || 24), mat(x, (y0 + y1) / 2, z), color);
      return add({ type: 'frustum', x, z, y0, y1, r0: r, r1: r, label });
    };

    /* ---- galpões com telhado em arco ---- */
    function warehouse(cx, cz, w, d, h, color) {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const o = box(x0, x1, 0, h, z0, z1, color, 'galpão', true);
      const arc = new THREE.CylinderGeometry(d / 2, d / 2, w, 28, 1, false, 0, Math.PI);
      m.add(arc, mat(cx, h, cz, 0, 0.32, 1, 1, 0, Math.PI / 2), 0x9aa3a8); // arco ao longo de x, achatado
      add({ type: 'roof', x0, x1, z0, z1, zc: cz, y0: h, y1: h + d / 2 * 0.32 * 0.85, label: 'telhado do galpão' });
      for (let x = x0 + 4; x < x1 - 4; x += 8) dark.quad([x, 0, z1 + 0.03], [x + 4.5, 0, z1 + 0.03], [x + 4.5, 4.5, z1 + 0.03], [x, 4.5, z1 + 0.03], null, 0x3a4048);
      mapItems.boxes.push(o);
      return { x0, x1, z1 };
    }
    const w1 = warehouse(100, -325, 40, 22, 9, 0xc9ccd0);
    warehouse(100, -360, 50, 20, 8, 0xbfc5c2);
    for (let x = w1.x0 + 6.25; x < w1.x1 - 4; x += 16) out.parkedTrucks.push({ x, z: w1.z1 + 5.2, heading: 0 });

    /* ---- fábrica com telhado em dente de serra ---- */
    {
      const x0 = 180, x1 = 230, z0 = -355, z1 = -325, h = 12;
      const o = box(x0, x1, 0, h, z0, z1, 0xd8cfc0, 'fábrica', true);
      mapItems.boxes.push(o);
      const teeth = 5, tw = (x1 - x0) / teeth;
      for (let k = 0; k < teeth; k++) {
        const a = x0 + k * tw, b = a + tw;
        dark.quad([a, h, z0], [a, h, z1], [a, h + 3.5, z1], [a, h + 3.5, z0], null, 0x7fa7c2); // vidro vertical
        m.quad([a, h + 3.5, z1], [b, h, z1], [b, h, z0], [a, h + 3.5, z0], null, 0x8d969c);    // água inclinada
        m.triangle([a, h, z1], [b, h, z1], [a, h + 3.5, z1], 0xd8cfc0);
        m.triangle([b, h, z0], [a, h, z0], [a, h + 3.5, z0], 0xd8cfc0);
      }
      add({ type: 'box', minX: x0, maxX: x1, minY: h, maxY: h + 2, minZ: z0, maxZ: z1, label: 'telhado da fábrica' });
      for (let x = x0 + 5; x < x1 - 5; x += 10) dark.quad([x, 0, z1 + 0.03], [x + 5, 0, z1 + 0.03], [x + 5, 5.5, z1 + 0.03], [x, 5.5, z1 + 0.03], null, 0x3a4048);
    }
    // chaminés listradas (com fumaça)
    const chimneys = [[242, -318, 46], [249, -337, 40], [242, -356, 44]];
    for (const [x, z, H] of chimneys) {
      const n = 9;
      for (let k = 0; k < n; k++) m.add(new THREE.CylinderGeometry(1.25, 1.6 - 0.25 * k / n, H / n, 24, 1, true), mat(x, H / n * (k + 0.5), z), k % 2 ? 0xffffff : 0xc0392b);
      m.add(new THREE.TorusGeometry(1.3, 0.12, 6, 24), mat(x, H, z, 0, 1, 1, 1, Math.PI / 2), 0x555555);
      add({ type: 'frustum', x, z, y0: 0, y1: H, r0: 1.6, r1: 1.3, label: 'chaminé' });
      mapItems.circles.push({ x, z, r: 1.6 });
    }
    // silos e esteira
    for (const [x, z] of [[176, -369], [189, -369]]) {
      cyl(x, z, 4, 0, 18, 0xd9dde0, 'silo', 28);
      m.add(new THREE.ConeGeometry(4.1, 2.5, 28), mat(x, 19.25, z), 0xaab2b8);
      add({ type: 'frustum', x, z, y0: 18, y1: 20.5, r0: 4.1, r1: 0.2, label: 'silo' });
      mapItems.circles.push({ x, z, r: 4 });
    }
    {
      const ax = 196, ay = 12.5, az = -354, bx = 189, by = 20.3, bz = -369;
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const g = new THREE.BoxGeometry(1.4, 0.8, len);
      const dir = new THREE.Vector3(bx - ax, by - ay, bz - az).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      m.add(g, new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)), 0x6d7378);
      add({ type: 'seg', ax, ay, az, bx, by, bz, r: 0.8, label: 'esteira' });
    }

    /* ---- canos suspensos cruzando a rua ---- */
    {
      const x = 212, za = -357, zb = -437, y = 7;
      for (let z = za; z <= zb + 0.1 || z >= zb; z -= 8) {
        if (z < zb) break;
        if (Math.abs(z + 385) < 6.5) continue; // não fica no meio da rua
        for (const dx of [-1.4, 1.4]) cyl(x + dx, z, 0.18, 0, y, 0x6b7378, 'suporte dos canos', 10);
        m.add(new THREE.BoxGeometry(3.2, 0.3, 0.3), mat(x, y, z), 0x6b7378);
      }
      [[-0.8, 0x2e86c1, 0.35], [0, 0xe8e8e8, 0.3], [0.8, 0xf1c40f, 0.25]].forEach(([dx, col, r]) => {
        m.add(new THREE.CylinderGeometry(r, r, za - zb, 16), mat(x + dx, y + 0.2 + r, (za + zb) / 2, 0, 1, 1, 1, Math.PI / 2), col);
        add({ type: 'seg', ax: x + dx, ay: y + 0.2 + r, az: za, bx: x + dx, by: y + 0.2 + r, bz: zb, r, label: 'cano' });
      });
      mapItems.segs.push({ ax: x, az: za, bx: x, bz: zb });
    }

    /* ---- tanques ---- */
    for (const [x, z] of [[182, -409], [182, -447], [242, -409], [242, -447]]) {
      cyl(x, z, 7.5, 0, 11, 0xeef0f2, 'tanque', 36);
      m.add(new THREE.SphereGeometry(7.5, 36, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(x, 11, z, 0, 1, 0.22, 1), 0xd5d9dc);
      for (const y of [3.5, 7.5]) m.add(new THREE.TorusGeometry(7.55, 0.08, 6, 36), mat(x, y, z, 0, 1, 1, 1, Math.PI / 2), 0xb0b5b9);
      add({ type: 'frustum', x, z, y0: 11, y1: 12.6, r0: 7.5, r1: 3, label: 'tanque' });
      mapItems.circles.push({ x, z, r: 7.5 });
    }
    { // tanque esférico sobre pernas
      const x = 212, z = -452, y = 8.5, r = 6;
      m.add(new THREE.SphereGeometry(r, 36, 24), mat(x, y, z), 0xf4f6f7);
      add({ type: 'sphere', x, y, z, r, label: 'tanque' });
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3;
        cyl(x + Math.cos(a) * r * 0.8, z + Math.sin(a) * r * 0.8, 0.3, 0, y, 0x8e9499, 'tanque', 10);
      }
      mapItems.circles.push({ x, z, r });
    }

    /* ---- pátio de contêineres ---- */
    const COLS = [0xc0392b, 0x2471a3, 0x27ae60, 0xf39c12, 0x7d3c98, 0x839192, 0xd35400, 0x1abc9c];
    const contGeo = new THREE.BoxGeometry(12.2, 2.6, 2.44);
    const ribbed = U.texture(U.canvas(64, 16, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 16); for (let i = 0; i < 64; i += 4) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(i, 0, 2, 16); } }));
    const conts = [];
    for (const zr of [-398, -401.3, -418, -421.3, -445, -448.3]) {
      for (let x = 66; x < 146; x += 13.4) {
        const n = 1 + Math.floor(R() * 4);
        for (let k = 0; k < n; k++) conts.push([x, k * 2.6 + 1.3, zr, COLS[Math.floor(R() * COLS.length)]]);
        const o = add({ type: 'box', minX: x - 6.1, maxX: x + 6.1, minY: 0, maxY: n * 2.6, minZ: zr - 1.22, maxZ: zr + 1.22, label: 'contêiner' });
        mapItems.boxes.push(o);
      }
    }
    const contMesh = new THREE.InstancedMesh(contGeo, new THREE.MeshLambertMaterial({ map: ribbed }), conts.length); contMesh.frustumCulled = false; // instâncias espalhadas: o recorte padrão usaria só a origem
    const C = new THREE.Color();
    conts.forEach(([x, y, z, c], i) => { contMesh.setMatrixAt(i, mat(x, y, z)); contMesh.setColorAt(i, C.setHex(c)); });
    contMesh.userData = { chunk: true }; scene.add(contMesh);

    /* ---- guindaste de torre (gira devagar) ---- */
    const crane = { x: 108, z: -432, H: 42, ang: 0.6 };
    const yellow = new THREE.MeshLambertMaterial({ color: 0xf2c230, wireframe: true });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, crane.H, 4, 16, true), yellow);
    mast.position.set(crane.x, crane.H / 2, crane.z); mast.rotation.y = Math.PI / 4; scene.add(mast);
    add({ type: 'frustum', x: crane.x, z: crane.z, y0: 0, y1: crane.H, r0: 1.1, r1: 1.1, label: 'guindaste' });
    const head = new THREE.Group(); head.position.set(crane.x, crane.H, crane.z); scene.add(head);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 50, 1, 1, 18), yellow); jib.position.set(0, 1, -25); head.add(jib);
    const cjib = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1, 14, 1, 1, 5), yellow); cjib.position.set(0, 1, 7); head.add(cjib);
    const cw = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 3), new THREE.MeshLambertMaterial({ color: 0x8e8e8e })); cw.position.set(0, 0.3, 12); head.add(cw);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({ color: 0xf2c230 })); cab.position.set(1.6, -0.6, -1); head.add(cab);
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.9, 6, 4, 1, true), yellow); apex.position.set(0, 4.5, 0); head.add(apex);
    const cableGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.4, -32), new THREE.Vector3(0, -19, -32)]);
    head.add(new THREE.Line(cableGeo, new THREE.LineBasicMaterial({ color: 0x222222 })));
    const hook = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, 1.2), new THREE.MeshLambertMaterial({ color: 0xe67e22 })); hook.position.set(0, -19.8, -32); head.add(hook);
    const lampC = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 })); lampC.position.set(0, 7.6, 0); head.add(lampC);
    const dJib = { type: 'seg', r: 0.9, label: 'braço do guindaste' }, dCj = { type: 'seg', r: 1.2, label: 'braço do guindaste' };
    const dCable = { type: 'seg', r: 0.08, label: 'cabo do guindaste' }, dHook = { type: 'sphere', r: 1.0, label: 'gancho do guindaste' };
    mapItems.circles.push({ x: crane.x, z: crane.z, r: 1.5 });

    /* ---- linha de alta tensão (atravessa a avenida) ---- */
    const LZ = -287, pyl = [-20, 75, 170, 265];
    const lattice = new THREE.MeshLambertMaterial({ color: 0x9aa1a6, wireframe: true });
    const wires = [];
    pyl.forEach((x) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 3.4, 30, 4, 10, true), lattice);
      t.position.set(x, 15, LZ); t.rotation.y = Math.PI / 4; scene.add(t);
      add({ type: 'frustum', x, z: LZ, y0: 0, y1: 30, r0: 3.4, r1: 0.9, label: 'torre de alta tensão' });
      wire.add(new THREE.BoxGeometry(0.5, 0.5, 13), mat(x, 22, LZ), 0x9aa1a6);
      wire.add(new THREE.BoxGeometry(0.5, 0.5, 10), mat(x, 27, LZ), 0x9aa1a6);
      add({ type: 'box', minX: x - 0.3, maxX: x + 0.3, minY: 21.7, maxY: 22.3, minZ: LZ - 6.5, maxZ: LZ + 6.5, label: 'torre de alta tensão' });
      add({ type: 'box', minX: x - 0.3, maxX: x + 0.3, minY: 26.7, maxY: 27.3, minZ: LZ - 5, maxZ: LZ + 5, label: 'torre de alta tensão' });
      mapItems.poles.push({ x, z: LZ, big: true });
    });
    const markers = [];
    for (let k = 0; k < pyl.length - 1; k++) {
      for (const [dz, y, gw] of [[-6, 21.2, 0], [6, 21.2, 0], [-4.5, 26.2, 0], [4.5, 26.2, 0], [0, 30.6, 1]]) {
        const xa = pyl[k], xb = pyl[k + 1], N = 10, sag = 3;
        const pts = [];
        for (let n = 0; n <= N; n++) { const t = n / N; pts.push(new THREE.Vector3(xa + (xb - xa) * t, y - sag * 4 * t * (1 - t), LZ + dz)); }
        for (let n = 0; n < N; n++) add({ type: 'seg', ax: pts[n].x, ay: pts[n].y, az: pts[n].z, bx: pts[n + 1].x, by: pts[n + 1].y, bz: pts[n + 1].z, r: 0.04, label: 'fio de alta tensão' });
        wires.push(pts);
        if (gw) for (const t of [0.25, 0.5, 0.75]) markers.push([xa + (xb - xa) * t, y - sag * 4 * t * (1 - t) - 0.3, LZ]);
      }
      mapItems.segs.push({ ax: pyl[k], az: LZ, bx: pyl[k + 1], bz: LZ });
    }
    const wMat = new THREE.LineBasicMaterial({ color: 0x222222 });
    wires.forEach((pts) => scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wMat)));
    markers.forEach(([x, y, z]) => { m.add(new THREE.SphereGeometry(0.45, 14, 10), mat(x, y, z), 0xff7f27); add({ type: 'sphere', x, y, z, r: 0.45, label: 'bola de sinalização' }); });

    /* ---- torres de iluminação ---- */
    const lampHeads = new Merger(), pools = new Merger();
    for (const [x, z] of [[63, -303], [262, -303], [63, -467], [262, -467], [168, -393]]) {
      cyl(x, z, 0.25, 0, 20, 0x7b8085, 'torre de luz', 12);
      lampHeads.add(new THREE.BoxGeometry(3, 1.2, 0.6), mat(x, 20.4, z), 0xffffff);
      pools.add(new THREE.CircleGeometry(16, 32), mat(x, 0.11, z, 0, 1, 1, 1, -Math.PI / 2), 0xffffff);
      add({ type: 'box', minX: x - 1.5, maxX: x + 1.5, minY: 19.8, maxY: 21, minZ: z - 0.3, maxZ: z + 0.3, label: 'torre de luz' });
    }
    const lhMat = new THREE.MeshLambertMaterial({ color: 0xdedede, emissive: 0xfff6dd, emissiveIntensity: 0 });
    scene.add(lampHeads.mesh(lhMat));
    const poolMat = new THREE.MeshBasicMaterial({ map: U.glowTexture('rgba(255,240,200,.5)', 'rgba(255,230,180,.2)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const poolMesh = pools.mesh(poolMat); scene.add(poolMesh);
    TOD.on(() => { lhMat.emissiveIntensity = TOD.pick(0, 0.9, 1.3); poolMesh.visible = TOD.mode !== 'day'; });

    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(wire.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const dMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffe0a0, emissiveIntensity: 0, side: THREE.DoubleSide });
    TOD.on(() => { dMat.emissiveIntensity = TOD.pick(0, 0.25, 0.55); });
    scene.add(dark.mesh(dMat));
    mapItems.areas.push({ minX: 60, maxX: 270, minZ: -475, maxZ: -295, color: 'rgba(120,120,110,.35)' });

    /* ---- fumaça das chaminés (mostra o vento) ---- */
    const smokeTex = U.glowTexture('rgba(235,235,235,.85)', 'rgba(210,210,210,.35)');
    const puffs = [];
    chimneys.forEach(([x, z, H], ci) => {
      const NP = U.quality === 'leve' ? 6 : 14;
      for (let k = 0; k < NP; k++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.6 }));
        scene.add(s);
        puffs.push({ s, x, z, H, age: k * 12 / NP + ci * 0.3, life: 12, ox: 0, oz: 0 });
      }
    });

    /* ---- caminhões e pessoas ---- */
    out.truckRoutes.push({ pts: [[55, -300], [265, -300], [265, -470], [55, -470]], loop: true, cars: 4, speed: 7, lane: 2.5 });
    out.truckRoutes.push({ pts: [[55, -385], [265, -385]], loop: false, cars: 2, speed: 6, lane: 2.5 });
    out.truckRoutes.push({ pts: [[160, -300], [160, -470]], loop: false, cars: 2, speed: 6, lane: 2.5 });
    const vest = [0xff8c00, 0xf4d03f];
    for (const a of [{ x0: 70, x1: 150, z0: -312, z1: -308 }, { x0: 170, x1: 232, z0: -322, z1: -310 }, { x0: 64, x1: 150, z0: -412, z1: -406 }, { x0: 64, x1: 150, z0: -438, z1: -428 }, { x0: 170, x1: 255, z0: -428, z1: -422 }, { x0: 196, x1: 228, z0: -366, z1: -358 }]) {
      out.walkers.push({ kind: 'wander', area: a, shirt: vest[Math.floor(R() * 2)] });
    }

    out.update = function (dt, wind) {
      // guindaste
      crane.ang += dt * 0.05;
      head.rotation.y = crane.ang;
      const fx = -Math.sin(crane.ang), fz = -Math.cos(crane.ang); // frente do braço (−z local girado)
      const H = crane.H + 1;
      Object.assign(dJib, { ax: crane.x, ay: H, az: crane.z, bx: crane.x + fx * 50, by: H, bz: crane.z + fz * 50 });
      Object.assign(dCj, { ax: crane.x, ay: H, az: crane.z, bx: crane.x - fx * 14, by: H - 0.5, bz: crane.z - fz * 14 });
      const hx = crane.x + fx * 32, hz = crane.z + fz * 32;
      Object.assign(dCable, { ax: hx, ay: crane.H + 0.4, az: hz, bx: hx, by: crane.H - 19, bz: hz });
      Object.assign(dHook, { x: hx, y: crane.H - 19.8, z: hz });
      Sim.addBounds(dJib); Sim.addBounds(dCj); Sim.addBounds(dCable); Sim.addBounds(dHook);
      // fumaça
      for (const p of puffs) {
        p.age += dt;
        if (p.age > p.life) { p.age -= p.life; p.ox = (R() - 0.5) * 0.8; p.oz = (R() - 0.5) * 0.8; }
        const a = p.age, w = wind || { x: 0, z: 0 };
        p.s.position.set(p.x + p.ox + w.x * a * 0.85, p.H + 1 + a * 1.6, p.z + p.oz + w.z * a * 0.85);
        const sc = 2.2 + a * 1.3;
        p.s.scale.set(sc, sc, 1);
        p.s.material.opacity = Math.max(0, 0.55 * (1 - a / p.life)) * TOD.pick(1, 0.8, 0.45);
      }
    };
    out.dynamic = [dJib, dCj, dCable, dHook];
    out.update(0, { x: 0, z: 0 });
    return out;
  }

  window.Industry = { build, AREA: { x0: 55, x1: 275, z0: -480, z1: -280 } };
})();
