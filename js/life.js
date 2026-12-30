/* Movimento: carros, pessoas, vacas, galinhas e o trator. Também viram obstáculos para o drone. */
(function () {
  'use strict';
  const { mat, Merger, TOD } = U;

  const base = new THREE.Matrix4(), local = new THREE.Matrix4(), M = new THREE.Matrix4();
  const Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  function setBase(x, y, z, heading, k) { E.set(0, -heading, 0, 'YXZ'); Q.setFromEuler(E); base.compose(P.set(x, y, z), Q, S.set(k || 1, k || 1, k || 1)); }
  function part(mesh, i, ox, oy, oz, rx, sx, sy, sz) {
    E.set(rx || 0, 0, 0, 'YXZ'); Q.setFromEuler(E);
    local.compose(P.set(ox, oy, oz), Q, S.set(sx || 1, sy || sx || 1, sz || sx || 1));
    M.multiplyMatrices(base, local);
    mesh.setMatrixAt(i, M);
  }
  const ZERO4 = new THREE.Matrix4().makeScale(0, 0, 0);
  function inst(geo, material, n, scene) {
    const m = new THREE.InstancedMesh(geo, material, Math.max(1, n));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    if (n === 0) m.count = 0; else Lod.dyn(m); // só desenha os que estão na tela e perto
    scene.add(m);
    return m;
  }
  const angTo = (a, b, k) => a + Sim.angDiff(b, a) * k;
  const headingOf = (dx, dz) => Math.atan2(dx, -dz);

  /* ---- caminho com faixa à direita (cantos em esquadro, retorno em U nas pontas) ---- */
  function lanePath(pts, loop, lane) {
    const P0 = loop ? pts.slice() : pts.concat(pts.slice(1, -1).reverse());
    const n = P0.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = P0[(i - 1 + n) % n], v = P0[i], b = P0[(i + 1) % n];
      let d0x = v[0] - a[0], d0z = v[1] - a[1]; const l0 = Math.hypot(d0x, d0z); d0x /= l0; d0z /= l0;
      let d1x = b[0] - v[0], d1z = b[1] - v[1]; const l1 = Math.hypot(d1x, d1z); d1x /= l1; d1z /= l1;
      const r0x = -d0z, r0z = d0x, r1x = -d1z, r1z = d1x;
      const dot = r0x * r1x + r0z * r1z;
      if (dot < -0.99) { // retorno
        for (let k = 0; k <= 6; k++) {
          const t = k / 6 * Math.PI;
          out.push([v[0] + lane * (Math.cos(t) * r0x + Math.sin(t) * d0x), v[1] + lane * (Math.cos(t) * r0z + Math.sin(t) * d0z)]);
        }
      } else {
        const f = lane / (1 + dot);
        out.push([v[0] + (r0x + r1x) * f, v[1] + (r0z + r1z) * f]);
      }
    }
    const segs = [];
    let total = 0;
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-3) continue;
      segs.push({ a, b, len, s: total, h: headingOf(b[0] - a[0], b[1] - a[1]) });
      total += len;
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

  /* ---- carro (formas arredondadas) ---- */
  function carGeometries() {
    const s = new THREE.Shape(); // perfil lateral, frente em +x
    s.moveTo(-2.05, 0.36); s.lineTo(1.95, 0.36);
    s.quadraticCurveTo(2.12, 0.37, 2.12, 0.56); s.lineTo(2.08, 0.72);
    s.quadraticCurveTo(2.0, 0.86, 1.7, 0.88); s.lineTo(-1.8, 0.92);
    s.quadraticCurveTo(-2.1, 0.92, -2.12, 0.7); s.lineTo(-2.12, 0.5);
    s.quadraticCurveTo(-2.12, 0.36, -2.05, 0.36);
    const body = new THREE.ExtrudeGeometry(s, { depth: 1.56, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3, curveSegments: 6 });
    body.translate(0, 0, -0.78); body.rotateY(Math.PI / 2);
    const c = new THREE.Shape();
    c.moveTo(-1.45, 0.88); c.lineTo(0.85, 0.88); c.quadraticCurveTo(0.55, 1.33, 0.3, 1.4); c.lineTo(-1.05, 1.4); c.quadraticCurveTo(-1.38, 1.36, -1.45, 0.88);
    const cabin = new THREE.ExtrudeGeometry(c, { depth: 1.34, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 3, curveSegments: 6 });
    cabin.translate(0, 0, -0.67); cabin.rotateY(Math.PI / 2);
    const roof = new THREE.BoxGeometry(1.42, 0.06, 1.3); roof.translate(0, 1.46, 0.36);
    const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18); wheel.rotateZ(Math.PI / 2);
    const lm = new Merger();
    for (const sx of [-0.6, 0.6]) lm.add(new THREE.SphereGeometry(0.13, 10, 6), mat(sx, 0.68, -2.14, 0, 1, 0.6, 0.4), 0xfff6d8);
    for (const sx of [-0.62, 0.62]) lm.add(new THREE.BoxGeometry(0.34, 0.12, 0.04), mat(sx, 0.74, 2.2), 0xd2161b);
    return { body, cabin, roof, wheel, lights: lm.build() };
  }
  function truckGeometries() {
    const s = new THREE.Shape(); // cabine, frente em +x
    s.moveTo(-1.15, 0.65); s.lineTo(1.05, 0.65); s.quadraticCurveTo(1.2, 0.65, 1.2, 0.85);
    s.lineTo(1.2, 2.5); s.quadraticCurveTo(1.15, 3.0, 0.7, 3.05); s.lineTo(-1.15, 3.05);
    const cab = new THREE.ExtrudeGeometry(s, { depth: 2.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3, curveSegments: 6 });
    cab.translate(0, 0, -1.1); cab.rotateY(Math.PI / 2); cab.translate(0, 0, -3.3);
    const glassS = new THREE.Shape();
    glassS.moveTo(0.55, 1.85); glassS.lineTo(1.31, 1.85); glassS.lineTo(1.31, 2.6); glassS.quadraticCurveTo(1.27, 2.97, 0.55, 3.0);
    const glass = new THREE.ExtrudeGeometry(glassS, { depth: 2.42, bevelEnabled: false, curveSegments: 6 });
    glass.translate(0, 0, -1.21); glass.rotateY(Math.PI / 2); glass.translate(0, 0, -3.3);
    const trailer = new THREE.BoxGeometry(2.45, 2.9, 6.8); trailer.translate(0, 2.3, 1.15);
    const chassis = new THREE.BoxGeometry(1.4, 0.35, 8.6); chassis.translate(0, 0.72, -0.2);
    const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.38, 18); wheel.rotateZ(Math.PI / 2);
    const lm = new Merger();
    for (const sx of [-0.85, 0.85]) lm.add(new THREE.SphereGeometry(0.16, 10, 6), mat(sx, 0.95, -4.55, 0, 1, 0.6, 0.4), 0xfff6d8);
    for (const sx of [-0.95, 0.95]) lm.add(new THREE.BoxGeometry(0.3, 0.16, 0.05), mat(sx, 0.95, 4.57), 0xd2161b);
    return { cab, glass, trailer, chassis, wheel, lights: lm.build() };
  }
  const TRUCK_COLORS = [0xf4f4f4, 0x1f4e9c, 0xb3201c, 0x2e7d4f, 0xf1c40f, 0x7f8c8d];
  const CAR_COLORS = [0xf2f2f2, 0xbfc4c9, 0x222428, 0xb3201c, 0x1f4e9c, 0x6c7378, 0xf1c40f, 0x2e7d4f, 0x8e2c3c, 0xe8e4da];

  /* ---- pessoa ---- */
  const SHIRTS = [0xd84a3a, 0x2f6fb5, 0x3c9a5f, 0xf2c14e, 0xf4f4f4, 0x6a4c93, 0xff8c42, 0x222222, 0x56b4d3, 0xe377c2];
  const PANTS = [0x2b3a55, 0x1d1d1d, 0x5b4a3a, 0x3f5a7a, 0x6b6b6b, 0xc2b280];
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xa8754e];

  function build(scene, add, data) {
    const R = U.rng(99);
    const dynamic = [];
    const C = new THREE.Color();

    /* ================= carros ================= */
    const g = carGeometries();
    const moving = [];
    for (const r of data.routes) {
      const path = lanePath(r.pts, r.loop, r.lane);
      const nCars = U.dens.cars ? Math.max(1, Math.round(r.cars * U.crowd * U.dens.cars)) : 0; // no celular, menos carros (e o ajuste de quantidade)
      for (let i = 0; i < nCars; i++) moving.push({ path, s: path.total * (i + R() * 0.3) / nCars, speed: r.speed * (0.92 + R() * 0.12), h: 0, init: false });
    }
    const parked = data.parked;
    const NC = moving.length + parked.length;
    const white = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    const carBody = inst(g.body, white(), NC, scene);
    const carCabin = inst(g.cabin, new THREE.MeshLambertMaterial({ color: 0x24313c }), NC, scene);
    const carRoof = inst(g.roof, white(), NC, scene);
    const carWheel = inst(g.wheel, new THREE.MeshLambertMaterial({ color: 0x1b1b1b }), NC * 4, scene);
    const carLights = inst(g.lights, new THREE.MeshBasicMaterial({ vertexColors: true }), NC, scene);
    const beamGeo = new THREE.ConeGeometry(1.7, 10, 18, 1, true); beamGeo.rotateX(Math.PI / 2); beamGeo.translate(0, 0.55, -2.2 - 5);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beams = inst(beamGeo, beamMat, moving.length, scene);
    TOD.on(() => { beams.visible = TOD.mode !== 'day'; beamMat.opacity = TOD.pick(0, 0.08, 0.14); });
    for (let i = 0; i < NC; i++) {
      C.setHex(CAR_COLORS[Math.floor(R() * CAR_COLORS.length)]);
      carBody.setColorAt(i, C); carRoof.setColorAt(i, C);
    }
    const placeCar = (i, x, z, h) => {
      setBase(x, 0, z, h);
      part(carBody, i, 0, 0, 0); part(carCabin, i, 0, 0, 0); part(carRoof, i, 0, 0, 0); part(carLights, i, 0, 0, 0);
      part(carWheel, i * 4, -0.8, 0.34, -1.32); part(carWheel, i * 4 + 1, 0.8, 0.34, -1.32);
      part(carWheel, i * 4 + 2, -0.8, 0.34, 1.3); part(carWheel, i * 4 + 3, 0.8, 0.34, 1.3);
    };
    const carBox = (o, x, z, h) => {
      const along = Math.abs(Math.sin(h)) > 0.7; // virado para leste/oeste
      const hx = along ? 2.15 : 0.9, hz = along ? 0.9 : 2.15;
      o.minX = x - hx; o.maxX = x + hx; o.minZ = z - hz; o.maxZ = z + hz; o.minY = 0; o.maxY = 1.48;
    };
    parked.forEach((p, k) => {
      const i = moving.length + k;
      placeCar(i, p.x, p.z, p.heading);
      const o = { type: 'box', label: 'carro estacionado' }; carBox(o, p.x, p.z, p.heading); add(o);
    });
    moving.forEach((c) => { c.box = { type: 'box', label: 'carro' }; dynamic.push(c.box); c.x = c.z = 0; c.v = c.speed; Sfx.source('car', c); });

    /* ================= caminhões ================= */
    const tg = truckGeometries();
    const tMoving = [];
    for (const r of data.truckRoutes || []) {
      const path = lanePath(r.pts, r.loop, r.lane);
      const nT = U.dens.cars ? Math.max(1, Math.round(r.cars * U.crowd * U.dens.cars)) : 0;
      for (let i = 0; i < nT; i++) tMoving.push({ path, s: path.total * (i + R() * 0.3) / nT, speed: r.speed * (0.92 + R() * 0.12), h: 0, init: false });
    }
    const tParked = data.parkedTrucks || [];
    const NT = tMoving.length + tParked.length;
    const tCab = inst(tg.cab, white(), NT, scene), tGlass = inst(tg.glass, new THREE.MeshLambertMaterial({ color: 0x24313c }), NT, scene);
    const tTrailer = inst(tg.trailer, white(), NT, scene), tChassis = inst(tg.chassis, new THREE.MeshLambertMaterial({ color: 0x2b2b2b }), NT, scene);
    const tWheel = inst(tg.wheel, new THREE.MeshLambertMaterial({ color: 0x1b1b1b }), NT * 6, scene);
    const tLights = inst(tg.lights, new THREE.MeshBasicMaterial({ vertexColors: true }), NT, scene);
    const tBeams = inst(beamGeo, beamMat, tMoving.length, scene);
    TOD.on(() => { tBeams.visible = TOD.mode !== 'day'; });
    for (let i = 0; i < NT; i++) {
      tCab.setColorAt(i, C.setHex(TRUCK_COLORS[Math.floor(R() * TRUCK_COLORS.length)]));
      tTrailer.setColorAt(i, C.setHex([0xf4f4f4, 0xe8e2d0, 0xc0392b, 0x2471a3, 0x839192][Math.floor(R() * 5)]));
    }
    const placeTruck = (i, x, z, h) => {
      setBase(x, 0, z, h);
      part(tCab, i, 0, 0, 0); part(tGlass, i, 0, 0, 0); part(tTrailer, i, 0, 0, 0); part(tChassis, i, 0, 0, 0); part(tLights, i, 0, 0, 0);
      const wz = [-3.6, 1.9, 3.3];
      for (let k = 0; k < 3; k++) { part(tWheel, i * 6 + k * 2, -1.05, 0.5, wz[k]); part(tWheel, i * 6 + k * 2 + 1, 1.05, 0.5, wz[k]); }
    };
    const truckBox = (o, x, z, h) => {
      const fx = Math.sin(h), fz = -Math.cos(h), cx = x + fx * 0.2, cz = z + fz * 0.2;
      const hx = Math.abs(fx) * 4.6 + Math.abs(fz) * 1.25, hz = Math.abs(fz) * 4.6 + Math.abs(fx) * 1.25;
      o.minX = cx - hx; o.maxX = cx + hx; o.minZ = cz - hz; o.maxZ = cz + hz; o.minY = 0; o.maxY = 3.7;
    };
    tParked.forEach((p, k) => {
      const i = tMoving.length + k;
      placeTruck(i, p.x, p.z, p.heading);
      const o = { type: 'box', label: 'caminhão estacionado' }; truckBox(o, p.x, p.z, p.heading); add(o);
    });
    tMoving.forEach((c) => { c.box = { type: 'box', label: 'caminhão' }; dynamic.push(c.box); c.x = c.z = 0; c.v = c.speed; c.y = 1.2; Sfx.source('truck', c); });

    /* ================= pessoas ================= */
    // no celular, menos gente; ficam sempre os de lugar fixo (balanço, gangorra...), quem leva cachorro e o corredor das missões
    // gente: o padrão do gráfico × o ajuste de quantidade. O corredor (alvo da filmagem) sempre existe,
    // mas em 0% só aparece durante uma missão
    const walkers = U.thin(data.walkers, U.crowd * U.dens.people, (w) => w.jogger);
    const NP = walkers.length;
    const torsoGeo = new THREE.SphereGeometry(1, 14, 10);
    const headGeo = new THREE.SphereGeometry(0.115, 14, 10);
    const hairGeo = new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const legGeo = new THREE.CylinderGeometry(0.075, 0.06, 0.82, 8); legGeo.translate(0, -0.41, 0);
    const armGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.62, 8); armGeo.translate(0, -0.31, 0);
    const pTorso = inst(torsoGeo, white(), NP, scene), pHead = inst(headGeo, white(), NP, scene), pHair = inst(hairGeo, white(), NP, scene);
    const pLeg = inst(legGeo, white(), NP * 2, scene), pArm = inst(armGeo, white(), NP * 2, scene);
    const people = walkers.map((w, i) => {
      const shirt = w.shirt || SHIRTS[Math.floor(R() * SHIRTS.length)], pants = PANTS[Math.floor(R() * PANTS.length)], skin = SKIN[Math.floor(R() * SKIN.length)];
      pTorso.setColorAt(i, C.setHex(shirt)); pArm.setColorAt(i * 2, C); pArm.setColorAt(i * 2 + 1, C);
      pLeg.setColorAt(i * 2, C.setHex(pants)); pLeg.setColorAt(i * 2 + 1, C);
      pHead.setColorAt(i, C.setHex(skin));
      pHair.setColorAt(i, C.setHex([0x2a1a10, 0x4a3020, 0x111111, 0x8a6a3a, 0xc9a66b][Math.floor(R() * 5)]));
      const p = { w, y: w.y || 0, k: w.kid ? 0.6 + R() * 0.12 : 0.9 + R() * 0.18, speed: 1.0 + R() * 0.5, phase: R() * 6, x: 0, z: 0, h: 0, pause: 0, dir: 1, s: 0, tx: 0, tz: 0, moving: true };
      if (w.kind === 'line') { p.len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); p.s = R() * p.len; p.dir = R() < 0.5 ? 1 : -1; }
      else if (w.kind === 'loop') { // circuito fechado (pista em volta do lago): corredores e quem caminha
        if (!w.cum) { w.cum = [0]; for (let k = 1; k <= w.pts.length; k++) { const a = w.pts[k - 1], b = w.pts[k % w.pts.length]; w.cum.push(w.cum[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } }
        p.len = w.cum[w.cum.length - 1]; p.s = w.s0 != null ? w.s0 : R() * p.len; p.dir = w.dir || (R() < 0.5 ? 1 : -1); if (w.speed) p.speed = w.speed * (w.pair ? 1 : 0.92 + R() * 0.16); p.off = w.off != null ? w.off : (R() - 0.5) * (w.width || 1.6);
      }
      else if (w.kind === 'circle') { p.s = R() * Math.PI * 2; p.speed *= 0.8; p.dir = w.dir; }
      else if (w.kind === 'fixed') { p.x = w.cur.x; p.z = w.cur.z; }
      else {
        for (let k = 0; k < 20; k++) { p.x = w.area.x0 + R() * (w.area.x1 - w.area.x0); p.z = w.area.z0 + R() * (w.area.z1 - w.area.z0); if (!U.blocked(p.x, p.z, 1, 0.35)) break; }
        p.tx = p.x; p.tz = p.z;
      }
      p.side = 0; p.sideT = 0; p.chk = R() * 0.3;
      if (w.kid) p.speed *= 1.4;
      p.obs = { type: 'frustum', x: 0, z: 0, y0: 0, y1: 1.75 * p.k, r0: 0.3, r1: 0.25, label: w.kid ? 'criança' : 'pessoa' };
      dynamic.push(p.obs);
      return p;
    });

    /* ================= vacas ================= */
    const cowTex = U.texture(U.canvas(256, 128, (gx) => {
      gx.fillStyle = '#ffffff'; gx.fillRect(0, 0, 256, 128);
      gx.fillStyle = '#1e1e1e';
      for (let i = 0; i < 14; i++) {
        gx.beginPath();
        const x = R() * 256, y = R() * 128, rx = 10 + R() * 26, ry = 8 + R() * 18;
        gx.ellipse(x, y, rx, ry, R() * 3, 0, Math.PI * 2); gx.fill();
      }
    }));
    const noFarm = !data.farm || !data.farm.pasture; // mapa do parque (celular): só as pessoas
    const pa = data.farm.pasture;
    const NCOW = noFarm || !U.dens.animals ? 0 : Math.max(1, Math.round((U.phone ? Math.max(4, Math.round(12 * U.crowd)) : 12) * U.dens.animals));
    const cowMat = new THREE.MeshLambertMaterial({ map: cowTex });
    const cBody = inst(new THREE.SphereGeometry(1, 18, 12), cowMat, NCOW, scene);
    const headG = new Merger();
    headG.add(new THREE.SphereGeometry(1, 14, 10), mat(0, 0, 0, 0, 0.2, 0.22, 0.32), 0xffffff);
    headG.add(new THREE.SphereGeometry(0.09, 10, 8), mat(0, -0.06, -0.3, 0, 1.2, 0.8, 0.8), 0xe7b7a8); // focinho
    for (const sx of [-0.2, 0.2]) {
      headG.add(new THREE.SphereGeometry(0.07, 8, 6), mat(sx, 0.12, 0.08, 0, 1.4, 0.6, 0.9), 0xffffff); // orelhas
      headG.add(new THREE.ConeGeometry(0.035, 0.16, 8), mat(sx * 0.6, 0.22, 0.05, 0, 1, 1, 1, 0, -sx * 3), 0xe8e0c8); // chifres
    }
    const cHead = inst(headG.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), NCOW, scene);
    const cowLeg = new THREE.CylinderGeometry(0.085, 0.07, 0.8, 8); cowLeg.translate(0, -0.4, 0);
    const cLeg = inst(cowLeg, white(), NCOW * 4, scene);
    const tailG = new Merger();
    tailG.add(new THREE.CylinderGeometry(0.035, 0.022, 0.72, 8), mat(0, -0.36, 0), 0xffffff);
    tailG.add(new THREE.SphereGeometry(0.06, 8, 6), mat(0, -0.74, 0, 0, 1, 1.6, 1), 0x333333); // tufo
    const cTail = inst(tailG.build(), new THREE.MeshLambertMaterial({ vertexColors: true }), NCOW, scene);
    const neckG = new THREE.CylinderGeometry(0.17, 0.22, 1, 10); neckG.rotateX(-Math.PI / 2); neckG.translate(0, 0, -0.5);
    const cNeck = inst(neckG, white(), NCOW, scene);
    const cows = [];
    for (let i = 0; i < NCOW; i++) {
      const brown = R() < 0.4;
      const coat = brown ? 0xa8693a : 0xffffff;
      cBody.setColorAt(i, C.setHex(coat)); cHead.setColorAt(i, C.setHex(brown ? 0x9a5f34 : 0xf4f4f4));
      for (let k = 0; k < 4; k++) cLeg.setColorAt(i * 4 + k, C.setHex(brown ? 0x8a552f : 0xeeeeee));
      cTail.setColorAt(i, C.setHex(brown ? 0x8a552f : 0xeeeeee));
      cNeck.setColorAt(i, C.setHex(brown ? 0x9a5f34 : 0xf2f2f2));
      const c = { x: pa.x0 + 4 + R() * (pa.x1 - pa.x0 - 8), z: pa.z0 + 4 + R() * (pa.z1 - pa.z0 - 8), h: R() * 6.28, state: 'graze', t: R() * 8, graze: 1, phase: R() * 6, tail: R() * 6, k: 0.9 + R() * 0.15 };
      c.o1 = { type: 'sphere', x: 0, y: 1.05, z: 0, r: 0.62, label: 'vaca' }; c.o2 = { type: 'sphere', x: 0, y: 1.05, z: 0, r: 0.62, label: 'vaca' };
      dynamic.push(c.o1, c.o2);
      cows.push(c);
    }

    /* ================= galinhas ================= */
    const co = data.farm.coop;
    const NH = noFarm || !U.dens.animals ? 0 : Math.max(1, Math.round((U.phone ? Math.max(6, Math.round(22 * U.crowd)) : 22) * U.dens.animals)), NH_IN = Math.round(NH * 16 / 22);
    const hBody = inst(new THREE.SphereGeometry(1, 12, 8), white(), NH, scene);
    const hHead = inst(new THREE.SphereGeometry(0.065, 10, 8), white(), NH, scene);
    const beakG = new THREE.ConeGeometry(0.025, 0.08, 6); beakG.rotateX(-Math.PI / 2);
    const hBeak = inst(beakG, new THREE.MeshLambertMaterial({ color: 0xf2a33a }), NH, scene);
    const hComb = inst(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshLambertMaterial({ color: 0xd8262a }), NH, scene);
    const tailH = new THREE.ConeGeometry(0.07, 0.18, 8); tailH.translate(0, 0.09, 0);
    const hTail = inst(tailH, white(), NH, scene);
    const hLegG = new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5); hLegG.translate(0, -0.1, 0);
    const hLeg = inst(hLegG, new THREE.MeshLambertMaterial({ color: 0xf2a33a }), NH * 2, scene);
    const HEN = [0xffffff, 0xa0522d, 0x3a3a3a, 0xd2a24c, 0xf5f0e6, 0x8b4513];
    const hens = [];
    for (let i = 0; i < NH; i++) {
      const col = HEN[Math.floor(R() * HEN.length)];
      hBody.setColorAt(i, C.setHex(col)); hHead.setColorAt(i, C); hTail.setColorAt(i, C);
      const free = i >= NH_IN; // algumas soltas perto do celeiro
      const area = free ? { x0: -104, x1: -88, z0: 86, z1: 104 } : { x0: co.x0 + 1, x1: co.x1 - 1, z0: co.z0 + 1, z1: co.z1 - 1 };
      hens.push({ area, x: area.x0 + R() * (area.x1 - area.x0), z: area.z0 + R() * (area.z1 - area.z0), h: R() * 6.28, t: R() * 2, run: 0, peck: 0, phase: R() * 6 });
    }

    /* ================= trator ================= */
    const pl = data.farm.plow;
    const tractor = new THREE.Group();
    const green = new THREE.MeshLambertMaterial({ color: 0x2f8a3a }), black = new THREE.MeshLambertMaterial({ color: 0x1b1b1b }), yellowM = new THREE.MeshLambertMaterial({ color: 0xf2c230 });
    const add3 = (geo, m, x, y, z, rx, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx || 0, 0, rz || 0); tractor.add(o); return o; };
    const hoodS = new THREE.Shape(); hoodS.moveTo(-1.3, 0); hoodS.lineTo(1.0, 0); hoodS.quadraticCurveTo(1.25, 0, 1.25, 0.3); hoodS.lineTo(1.25, 0.6); hoodS.quadraticCurveTo(1.25, 0.85, 1.0, 0.85); hoodS.lineTo(-1.3, 0.85);
    const hood = new THREE.ExtrudeGeometry(hoodS, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 }); hood.translate(0, 0, -0.45); hood.rotateY(Math.PI / 2);
    add3(hood, green, 0, 0.75, 0);
    add3(new THREE.BoxGeometry(1.2, 1.3, 1.1), new THREE.MeshLambertMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.55 }), 0, 2.15, 0.85);
    add3(new THREE.BoxGeometry(1.35, 0.08, 1.25), green, 0, 2.84, 0.85);
    for (const sx of [-0.85, 0.85]) {
      add3(new THREE.CylinderGeometry(0.78, 0.78, 0.45, 24), black, sx, 0.78, 0.9, 0, Math.PI / 2);
      add3(new THREE.CylinderGeometry(0.45, 0.45, 0.46, 16), yellowM, sx * 1.01, 0.78, 0.9, 0, Math.PI / 2);
      add3(new THREE.CylinderGeometry(0.43, 0.43, 0.3, 20), black, sx * 0.85, 0.43, -1.0, 0, Math.PI / 2);
    }
    add3(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 10), black, 0.3, 2.0, -0.6);
    add3(new THREE.BoxGeometry(2.4, 0.3, 0.6), new THREE.MeshLambertMaterial({ color: 0x777777 }), 0, 0.35, 2.3);
    if (!noFarm) scene.add(tractor);
    const tPts = noFarm ? [[-9000, -9000], [-8990, -9000]] : [];
    let flip = false;
    if (!noFarm) for (let z = pl.z0 + 4; z <= pl.z1 - 4; z += 6) { tPts.push(flip ? [pl.x1 - 6, z] : [pl.x0 + 6, z], flip ? [pl.x0 + 6, z] : [pl.x1 - 6, z]); flip = !flip; }
    const tPath = lanePath(tPts, false, 0.001);
    const tr = { s: 0, h: 0, init: false, box: { type: 'box', label: 'trator' }, x: 0, z: 0, y: 1.5, v: 2.6 };
    if (!noFarm) { Sfx.source('tractor', tr); dynamic.push(tr.box); }

    /* ================= atualização ================= */
    let time = 0;
    // drone perto e baixo assusta os bichos
    let dr = null;
    const scared = (x, z, r2) => dr && (x - dr.pos.x) * (x - dr.pos.x) + (z - dr.pos.z) * (z - dr.pos.z) < r2;
    /* Desvio das pessoas: olha 0,8 m à frente; se tiver poste, árvore, banco ou parede no caminho, anda de lado
       (até 2,4 m). Se não tiver saída (prédio), dá meia-volta ou escolhe outro destino. */
    const SIDES = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4];
    function avoid(p, dt) {
      const w = p.w;
      if (w.area) U.unstick(p, w.area, R, 1, 0.35);
      const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = p.nx == null ? -fz : p.nx, rz = p.nz == null ? fx : p.nz;
      p.chk -= dt;
      if (p.chk <= 0 && p.moving) {
        p.chk = 0.25;
        const free = (o) => !U.blocked(p.x + fx * 0.8 + rx * o, p.z + fz * 0.8 + rz * o, 1, 0.3) && !U.blocked(p.x + rx * o, p.z + rz * o, 1, 0.3);
        let pick = null;
        if (free(p.sideT)) pick = p.sideT;
        else for (const o of SIDES) if (free(o)) { pick = o; break; }
        if (pick == null) { // sem saída: volta
          if (w.kind === 'line' || w.kind === 'loop' || w.kind === 'circle') { p.dir *= -1; p.pause = 0.5 + R(); }
          else { const t = U.freeTarget(w.area, p.x, p.z, R, 1, 0.3); p.tx = t.x; p.tz = t.z; p.pause = 0.5 + R(); }
        } else if (w.area && pick !== 0) { // quem anda solto não desvia de lado: escolhe outro destino com caminho livre
          const t = U.freeTarget(w.area, p.x, p.z, R, 1, 0.3); p.tx = t.x; p.tz = t.z;
        } else p.sideT = pick;
      }
      if (w.area) return; // quem anda solto já desvia escolhendo outro destino
      p.side += Math.max(-dt * 1.2, Math.min(dt * 1.2, p.sideT - p.side));
      p.x += rx * p.side; p.z += rz * p.side;
    }

    let booted = false; // a primeira atualização posiciona todos
    const isFrozen = (x, z) => booted && Lod.frozen(x, z); // além da neblina: parado
    /* Quem anda em trajeto (carro na rua, pessoa na calçada/trilha) nunca para o "relógio": longe ele só
       avança no caminho (uma soma); a cada meio segundo vê se chegou perto e volta a ser calculado por inteiro.
       Assim cada um está sempre no ponto certo: sem fila na beira da neblina, sem sobrepor, sem faltar. */
    let recheck = 0, doCheck = true;
    const ONPATH = { line: 1, loop: 1, circle: 1 };
    function pathAdvance(p, dt) {
      const w = p.w;
      if (w.kind === 'line') {
        p.s += p.dir * p.speed * dt;
        if (p.s < 0 || p.s > p.len) { p.s = Math.max(0, Math.min(p.len, p.s)); p.dir *= -1; }
      } else if (w.kind === 'loop') p.s = ((p.s + p.dir * p.speed * dt) % p.len + p.len) % p.len;
      else p.s += p.dir * p.speed / w.r * dt;
    }
    function pathPlace(p) { // posição no trajeto a partir de s (sem o desvio de lado)
      const w = p.w;
      if (w.kind === 'line') { const t = p.s / p.len; p.x = w.a[0] + (w.b[0] - w.a[0]) * t; p.z = w.a[1] + (w.b[1] - w.a[1]) * t; }
      else if (w.kind === 'loop') {
        let k = 1; while (k < w.cum.length - 1 && w.cum[k] < p.s) k++;
        const a = w.pts[k - 1], b = w.pts[k % w.pts.length], L = w.cum[k] - w.cum[k - 1] || 1, t = (p.s - w.cum[k - 1]) / L;
        p.x = a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / L * p.off; p.z = a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / L * p.off;
      } else { p.x = w.x + Math.cos(p.s) * w.r; p.z = w.z + Math.sin(p.s) * w.r; }
      p.px = p.x; p.pz = p.z; p.side = p.sideT = 0;
    }
    // carro/caminhão: true = longe (só o relógio andou)
    function carFar(c, dt) {
      c.s += c.speed * dt;
      if (!booted) return false;
      if (doCheck) {
        if (c.fz) { const q = along(c.path, c.s); c.x = q.x; c.z = q.z; }
        const f = Lod.frozen(c.x, c.z);
        if (c.fz && !f) c.init = false; // volta já virado para o lado certo
        c.fz = f;
      }
      return c.fz;
    }
    function update(dt, drone) {
      time += dt;
      recheck -= dt; doCheck = recheck <= 0; if (doCheck) recheck = 0.5;
      dr = drone && drone.rotor > 0.05 && drone.state !== 'off' && drone.state !== 'crashed' && drone.pos.y - (drone.groundY || 0) < 5 ? drone : null;
      // carros
      moving.forEach((c, i) => {
        if (carFar(c, dt)) return;
        const p = along(c.path, c.s);
        c.h = c.init ? angTo(c.h, p.h, Math.min(1, dt * 7)) : p.h; c.init = true;
        placeCar(i, p.x, p.z, c.h); c.x = p.x; c.z = p.z;
        setBase(p.x, 0, p.z, c.h); part(beams, i, 0, 0, 0);
        carBox(c.box, p.x, p.z, c.h); Sim.addBounds(c.box);
      });
      carBody.instanceMatrix.needsUpdate = carCabin.instanceMatrix.needsUpdate = carRoof.instanceMatrix.needsUpdate = true;
      carWheel.instanceMatrix.needsUpdate = carLights.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
      tMoving.forEach((c, i) => {
        if (carFar(c, dt)) return;
        const p = along(c.path, c.s);
        c.h = c.init ? angTo(c.h, p.h, Math.min(1, dt * 4)) : p.h; c.init = true;
        placeTruck(i, p.x, p.z, c.h); c.x = p.x; c.z = p.z;
        setBase(p.x, 0, p.z, c.h); part(tBeams, i, 0, 0.3, -2.4, 0, 1.2, 1.2, 1.2);
        truckBox(c.box, p.x, p.z, c.h); Sim.addBounds(c.box);
      });
      tCab.instanceMatrix.needsUpdate = tGlass.instanceMatrix.needsUpdate = tTrailer.instanceMatrix.needsUpdate = tChassis.instanceMatrix.needsUpdate = true;
      tWheel.instanceMatrix.needsUpdate = tLights.instanceMatrix.needsUpdate = tBeams.instanceMatrix.needsUpdate = true;

      // pessoas
      people.forEach((p, i) => {
        const w = p.w;
        if (w.jogger && !U.see('people', true)) { // 0% de pessoas em voo livre: some (sem colisão)
          if (!p.hid) { p.hid = true; [[pTorso, i], [pHead, i], [pHair, i], [pLeg, i * 2], [pLeg, i * 2 + 1], [pArm, i * 2], [pArm, i * 2 + 1]].forEach(([m, j]) => m.setMatrixAt(j, ZERO4)); }
          p.obs.y0 = -60; p.obs.y1 = -59; Sim.addBounds(p.obs);
          if (ONPATH[w.kind]) pathAdvance(p, dt);
          return;
        }
        if (ONPATH[w.kind] && booted) {
          if (doCheck) { if (p.frozen) pathPlace(p); p.frozen = Lod.frozen(p.x, p.z); }
          if (p.frozen) { pathAdvance(p, dt); return; }
        } else {
          p.frozen = isFrozen(p.x, p.z);
          if (p.frozen) return;
        }
        p.moving = p.pause <= 0;
        if (p.pause > 0) p.pause -= dt;
        if (w.kind === 'line') {
          if (p.moving) {
            p.s += p.dir * p.speed * dt;
            if (p.s < 0 || p.s > p.len) { p.s = Math.max(0, Math.min(p.len, p.s)); p.dir *= -1; p.pause = 1 + R() * 4; }
          }
          const t = p.s / p.len;
          p.x = w.a[0] + (w.b[0] - w.a[0]) * t; p.z = w.a[1] + (w.b[1] - w.a[1]) * t;
          p.nx = -(w.b[1] - w.a[1]) / p.len; p.nz = (w.b[0] - w.a[0]) / p.len; // lado do trajeto (fixo, não vira com a pessoa)
          const hh = headingOf((w.b[0] - w.a[0]) * p.dir, (w.b[1] - w.a[1]) * p.dir);
          p.h = angTo(p.h, hh, Math.min(1, dt * 5));
        } else if (w.kind === 'loop') {
          if (p.moving) p.s = (p.s + p.dir * p.speed * dt + p.len) % p.len;
          let k = 1; while (k < w.cum.length - 1 && w.cum[k] < p.s) k++;
          const a = w.pts[k - 1], b = w.pts[k % w.pts.length], L = w.cum[k] - w.cum[k - 1] || 1, t = (p.s - w.cum[k - 1]) / L;
          const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
          p.x = a[0] + (b[0] - a[0]) * t - uz * p.off; p.z = a[1] + (b[1] - a[1]) * t + ux * p.off;
          p.nx = -uz; p.nz = ux;
          p.h = angTo(p.h, headingOf(ux * p.dir, uz * p.dir), Math.min(1, dt * 4));
          p.moving = true;
        } else if (w.kind === 'circle') {
          p.s += p.dir * p.speed / w.r * dt;
          p.x = w.x + Math.cos(p.s) * w.r; p.z = w.z + Math.sin(p.s) * w.r;
          p.nx = Math.cos(p.s); p.nz = Math.sin(p.s);
          p.h = headingOf(-Math.sin(p.s) * p.dir, Math.cos(p.s) * p.dir);
          p.moving = true;
        } else if (w.kind === 'fixed') { // sentado no piquenique, no balanço, na gangorra, no gira-gira (posição vem do parque)
          const c = w.cur; p.x = c.x; p.z = c.z; p.y = c.y || 0; p.h = c.h || 0; p.pose = c.pose; p.moving = !!c.walk; p.pause = 0;
          p.px = p.x; p.pz = p.z; return;
        } else {
          const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
          if (p.moving) {
            if (d < 0.3) { p.pause = 2 + R() * 7; const t = U.freeTarget(w.area, p.x, p.z, R, 1, 0.3); p.tx = t.x; p.tz = t.z; }
            else {
              const nx = p.x + dx / d * p.speed * dt, nz = p.z + dz / d * p.speed * dt;
              if (U.blocked(nx, nz, 1, 0.28) && !U.blocked(p.x, p.z, 1, 0.28)) { const t = U.freeTarget(w.area, p.x, p.z, R, 1, 0.3); p.tx = t.x; p.tz = t.z; p.pause = 0.3; }
              else { p.x = nx; p.z = nz; }
              p.h = angTo(p.h, headingOf(dx, dz), Math.min(1, dt * 5));
            }
          }
        }
        avoid(p, dt);
        p.px = p.x; p.pz = p.z;
      });
      // não entram um no outro: quem segue trajeto guarda o empurrão como desvio de lado
      U.separate(people, 0.32, 0, 1);
      people.forEach((p, i) => {
        if (p.frozen) { p.x = p.px; p.z = p.pz; return; } // não é empurrado enquanto parado
        if (p.w.kind === 'line' || p.w.kind === 'loop' || p.w.kind === 'circle') {
          const rx = p.nx, rz = p.nz;
          p.side = Math.max(-2.4, Math.min(2.4, p.side + (p.x - p.px) * rx + (p.z - p.pz) * rz));
        }
        if (p.moving) p.phase += p.speed * dt * 5.5;
        const sw = p.moving ? Math.sin(p.phase) * 0.55 : 0;
        if (p.w.kind === 'fixed') { p.x = p.w.cur.x; p.z = p.w.cur.z; } // não é empurrado
        if (Lod.far(p.x, p.z)) { // longe demais para ver: não calcula braços e pernas (só a colisão)
          if (!p.hid) { p.hid = true; [[pTorso, i], [pHead, i], [pHair, i], [pLeg, i * 2], [pLeg, i * 2 + 1], [pArm, i * 2], [pArm, i * 2 + 1]].forEach(([m, j]) => m.setMatrixAt(j, ZERO4)); }
          p.obs.x = p.x; p.obs.z = p.z; p.obs.y0 = Math.max(0, p.y); p.obs.y1 = p.obs.y0 + (p.pose === 'sit' ? 1.05 : 1.75) * p.k; Sim.addBounds(p.obs);
          return;
        }
        p.hid = false;
        if (p.pose === 'sit') { // sentado: quadril quase no chão (ou no assento), pernas para a frente
          setBase(p.x, p.y - 0.72 * p.k, p.z, p.h, p.k);
          part(pTorso, i, 0, 1.16, 0, 0, 0.2, 0.33, 0.13);
          part(pHead, i, 0, 1.62, 0); part(pHair, i, 0, 1.635, 0.005);
          part(pLeg, i * 2, -0.1, 0.84, 0, 1.45); part(pLeg, i * 2 + 1, 0.1, 0.84, 0, 1.45);
          part(pArm, i * 2, -0.25, 1.41, 0, 0.5); part(pArm, i * 2 + 1, 0.25, 1.41, 0, 0.5);
          p.obs.x = p.x; p.obs.z = p.z; p.obs.y0 = Math.max(0, p.y - 0.1); p.obs.y1 = p.obs.y0 + 1.05 * p.k; Sim.addBounds(p.obs); // sentado no alto (borda do bowl, balanço): colisão acompanha
          return;
        }
        setBase(p.x, p.y, p.z, p.h, p.k);
        part(pTorso, i, 0, 1.16, 0, 0, 0.2, 0.33, 0.13);
        part(pHead, i, 0, 1.62, 0); part(pHair, i, 0, 1.635, 0.005);
        part(pLeg, i * 2, -0.1, 0.84, 0, sw); part(pLeg, i * 2 + 1, 0.1, 0.84, 0, -sw);
        part(pArm, i * 2, -0.25, 1.41, 0, -sw * 0.8); part(pArm, i * 2 + 1, 0.25, 1.41, 0, sw * 0.8);
        p.obs.x = p.x; p.obs.z = p.z; p.obs.y0 = Math.max(0, p.y); p.obs.y1 = p.obs.y0 + 1.75 * p.k; Sim.addBounds(p.obs);
      });
      pTorso.instanceMatrix.needsUpdate = pHead.instanceMatrix.needsUpdate = pHair.instanceMatrix.needsUpdate = true;
      pLeg.instanceMatrix.needsUpdate = pArm.instanceMatrix.needsUpdate = true;

      // vacas
      cows.forEach((c, i) => {
        if (isFrozen(c.x, c.z)) return;
        U.unstick(c, { x0: pa.x0 + 3, x1: pa.x1 - 3, z0: pa.z0 + 3, z1: pa.z1 - 3 }, R, 0.9, 0.7);
        c.t -= dt;
        if (scared(c.x, c.z, 64)) { if (c.state !== 'flee') c.fh = headingOf(c.x - dr.pos.x, c.z - dr.pos.z) + (R() - 0.5) * 0.8; c.state = 'flee'; c.t = 2.5 + R() * 2; }
        if (c.t <= 0) {
          if (c.state === 'graze') { c.state = 'walk'; c.t = 3 + R() * 6; const t = U.freeTarget({ x0: pa.x0 + 3, x1: pa.x1 - 3, z0: pa.z0 + 3, z1: pa.z1 - 3 }, c.x, c.z, R, 0.9, 0.8); c.tx = t.x; c.tz = t.z; }
          else { c.state = 'graze'; c.t = 5 + R() * 12; }
        }
        let walking = false;
        if (c.state === 'flee') {
          c.h = angTo(c.h, c.fh, Math.min(1, dt * 5));
          let nx = c.x + Math.sin(c.h) * 3.2 * dt, nz = c.z - Math.cos(c.h) * 3.2 * dt;
          if (nx < pa.x0 + 1.5 || nx > pa.x1 - 1.5) { c.fh = headingOf(-Math.sin(c.h), -Math.cos(c.h)); c.h = c.fh; nx = c.x; }
          if (nz < pa.z0 + 1.5 || nz > pa.z1 - 1.5) { c.fh = headingOf(Math.sin(c.h), Math.cos(c.h)); c.h = c.fh; nz = c.z; }
          if (U.blocked(nx + Math.sin(c.h) * 1.2, nz - Math.cos(c.h) * 1.2, 0.9, 0.45) && !U.blocked(c.x, c.z, 0.9, 0.3)) { c.fh = c.h + Math.PI * (0.6 + R() * 0.8); c.h = angTo(c.h, c.fh, 0.5); nx = c.x; nz = c.z; }
          c.x = nx; c.z = nz; walking = true; c.phase += dt * 6;
        } else if (c.state === 'walk') {
          const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
          if (d > 0.5) {
            const want = headingOf(dx, dz);
            c.h = angTo(c.h, want, Math.min(1, dt * 1.2));
            if (Math.abs(Sim.angDiff(want, c.h)) < 0.6) {
              const nx = c.x + Math.sin(c.h) * 0.75 * dt, nz = c.z - Math.cos(c.h) * 0.75 * dt;
              if (U.blocked(nx + Math.sin(c.h) * 1.2, nz - Math.cos(c.h) * 1.2, 0.9, 0.45) && !U.blocked(c.x, c.z, 0.9, 0.3)) c.t = 0; // algo na frente: para e escolhe outro lugar
              else { c.x = nx; c.z = nz; walking = true; }
            }
          } else c.t = 0;
        }
        c.graze += ((c.state === 'graze' ? 1 : 0) - c.graze) * Math.min(1, dt * 1.5);
        if (walking) c.phase += dt * 4;
        c.tail += dt * 2.2;
        const sw = walking ? Math.sin(c.phase) * 0.4 : 0;
        setBase(c.x, 0, c.z, c.h, c.k);
        part(cBody, i, 0, 1.05, 0, 0, 0.48, 0.5, 1.0);
        const gz = c.graze;
        const hy = 1.3 - 0.72 * gz, hz = -1.12 - 0.08 * gz;
        part(cHead, i, 0, hy, hz, -0.25 - 0.85 * gz);
        const ndy = hy - 1.12, ndz = hz + 0.72; // pescoço do peito até a cabeça
        part(cNeck, i, 0, 1.12, -0.72, Math.atan2(ndy, -ndz), 1, 1, Math.hypot(ndy, ndz) + 0.08);
        part(cLeg, i * 4, -0.25, 0.85, -0.6, sw); part(cLeg, i * 4 + 1, 0.25, 0.85, -0.6, -sw);
        part(cLeg, i * 4 + 2, -0.25, 0.85, 0.6, -sw); part(cLeg, i * 4 + 3, 0.25, 0.85, 0.6, sw);
        E.set(-0.25 - Math.sin(c.tail) * 0.15, 0, Math.sin(c.tail * 1.3) * 0.35, 'YXZ'); Q.setFromEuler(E);
        local.compose(P.set(0, 1.2, 0.93), Q, S.set(1, 1, 1)); M.multiplyMatrices(base, local); cTail.setMatrixAt(i, M);
        const fx = Math.sin(c.h) * 0.5, fz = -Math.cos(c.h) * 0.5;
        c.o1.x = c.x + fx; c.o1.z = c.z + fz; c.o2.x = c.x - fx; c.o2.z = c.z - fz;
        Sim.addBounds(c.o1); Sim.addBounds(c.o2);
      });
      U.separate(cows, 0.5, 0.6, 0.9);
      cBody.instanceMatrix.needsUpdate = cHead.instanceMatrix.needsUpdate = cLeg.instanceMatrix.needsUpdate = cTail.instanceMatrix.needsUpdate = cNeck.instanceMatrix.needsUpdate = true;

      // galinhas
      hens.forEach((h, i) => {
        if (isFrozen(h.x, h.z)) return;
        h.t -= dt;
        if (h.scared > 0) h.scared -= dt;
        if (scared(h.x, h.z, 36) && !(h.scared > 0)) { h.scared = 1.5 + R(); h.run = h.scared; h.peck = 0; h.h = headingOf(h.x - dr.pos.x, h.z - dr.pos.z) + (R() - 0.5); h.t = h.run + 0.2; }
        if (h.t <= 0) {
          if (R() < 0.45) { h.run = 0.4 + R() * 1.4; h.h += (R() - 0.5) * 3; h.t = h.run + 0.2; }
          else { h.peck = 0.6 + R() * 2; h.t = h.peck; }
        }
        let moving = false;
        if (h.run > 0) {
          h.run -= dt;
          const sp = h.scared > 0 ? 2.3 : 0.9;
          let nx = h.x + Math.sin(h.h) * sp * dt, nz = h.z - Math.cos(h.h) * sp * dt;
          const a = h.area;
          if (nx < a.x0 || nx > a.x1 || nz < a.z0 || nz > a.z1 || (U.blocked(nx + Math.sin(h.h) * 0.2, nz - Math.cos(h.h) * 0.2, 0.3, 0.12) && !U.blocked(h.x, h.z, 0.3, 0.08))) { h.h += Math.PI * (0.6 + R() * 0.8); nx = h.x; nz = h.z; }
          h.x = nx; h.z = nz; moving = true; h.phase += dt * 18;
        }
        if (h.peck > 0) h.peck -= dt;
        const pk = h.peck > 0 ? Math.max(0, Math.sin(time * 9 + i)) : 0;
        const sw = moving ? Math.sin(h.phase) * 0.6 : 0;
        setBase(h.x, 0, h.z, h.h);
        part(hBody, i, 0, 0.3, 0, -0.15 - pk * 0.25, 0.13, 0.13, 0.18);
        const hy = 0.46 - pk * 0.22, hz = -0.14 - pk * 0.08;
        part(hHead, i, 0, hy, hz); part(hBeak, i, 0, hy - 0.01, hz - 0.08); part(hComb, i, 0, hy + 0.06, hz, 0, 0.5, 1, 1.3);
        part(hTail, i, 0, 0.36, 0.15, 0.7);
        part(hLeg, i * 2, -0.04, 0.2, 0, sw); part(hLeg, i * 2 + 1, 0.04, 0.2, 0, -sw);
      });
      U.separate(hens, 0.14, 0, 0.3);
      hBody.instanceMatrix.needsUpdate = hHead.instanceMatrix.needsUpdate = hBeak.instanceMatrix.needsUpdate = true;
      hComb.instanceMatrix.needsUpdate = hTail.instanceMatrix.needsUpdate = hLeg.instanceMatrix.needsUpdate = true;

      booted = true;
      // trator
      if (noFarm || isFrozen(tr.x, tr.z)) return;
      tr.s += 2.6 * dt;
      const p = along(tPath, tr.s);
      tr.h = tr.init ? angTo(tr.h, p.h, Math.min(1, dt * 2.5)) : p.h; tr.init = true;
      tractor.position.set(p.x, 0, p.z); tractor.rotation.y = -tr.h; tr.x = p.x; tr.z = p.z;
      if (window.Dust) Dust.emit(p.x - Math.sin(tr.h) * 2.6, 0.3, p.z + Math.cos(tr.h) * 2.6, 9 * dt, { size: 0.7, grow: 2.2, spread: 1.1, up: 0.6, life: 3, alpha: 0.3, color: 0x9a7a52 });
      Object.assign(tr.box, { minX: p.x - 1.6, maxX: p.x + 1.6, minY: 0, maxY: 2.9, minZ: p.z - 1.6, maxZ: p.z + 1.6 });
      Sim.addBounds(tr.box);
    }
    update(0);
    return { update, dynamic, cows, people, carCount: NC, peopleCount: NP, cowCount: NCOW, henCount: NH };
  }

  window.Life = { build };
})();
