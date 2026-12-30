/* Cenário: chão, árvores, rede elétrica, torre, argolas, alvos; junta cidade, fazenda e movimento. */
(function () {
  'use strict';
  const { mat, Merger, TOD } = U;

  const HOME = { x: 0, y: 0, z: 0, heading: 0 };
  const PILOT = { x: 0, y: 1.7, z: 7 };

  // percurso de argolas (a direção de cada argola é calculada pelo caminho)
  const RING_POINTS = [
    [0, 3, -25], [0, 6, -60], [-25, 7, -85], [-60, 5, -95], [-90, 9, -60], [-90, 4, -10],
    [-60, 5, 40], [-20, 9, 55], [25, 6, 40], [40, 14, 0], [55, 18, -45],
    [85, 8, -100], [85, 8, -150], [40, 16, -150], [10, 8, -80],
  ];
  const RING_R = 1.6, RING_TUBE = 0.12;

  const PADS = [
    { x: 0, y: 0, z: -45, label: '1' },
    { x: 38, y: 0, z: 32, label: '2' },
    { x: 70, y: 15, z: -100, label: '3' },   // telhado
    { x: -48, y: 0, z: -105, label: '4' },   // perto da rede elétrica
    { x: -100, y: 0, z: 20, label: '5' },
  ];
  const PAD_R = 2;

  /* constrói o mapa em etapas (yield entre elas): assim a tela de carregamento consegue mostrar o progresso */
  function* buildSteps(scene) {
    const R = U.rng(12345);
    const obstacles = [];
    const mapItems = { boxes: [], trees: [], poles: [], segs: [], roads: [], circles: [], areas: [], fences: [], dusty: [], open: [], lines: [], polys: [] };
    /* celular: 3 mapas separados. CITY = cidade, fazendas, indústria, campo de treino; PARK = parque; WAR = zona de guerra */
    const ALL = U.map === 'all', CITY = ALL || U.map === 'city', PARK = ALL || U.map === 'park', WAR = ALL || U.map === 'war';
    const FOCUS = U.map === 'war' ? War.AREA : U.map === 'park' ? Park.AREA : null; // mapa de uma área só: árvores e limite em volta dela
    const none = () => {}, NA = { x0: 0, x1: 0, z0: 0, z1: 0 };
    const add = (o) => { obstacles.push(Sim.addBounds(o)); return o; };
    Dust.init(scene);

    /* ---------- chão: grama com grade de 10 m (linha forte a cada 50 m) ---------- */
    const gtex = U.texture(U.canvas(1024, 1024, (g) => {
      g.fillStyle = '#6f9152'; g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 7000; i++) {
        g.fillStyle = 'hsla(' + (82 + R() * 22) + ',34%,' + (30 + R() * 16) + '%,.8)';
        g.beginPath(); g.arc(R() * 1024, R() * 1024, 1 + R() * 3.2, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(40,60,25,.45)';
      for (let k = 1; k < 5; k++) { const p = k * 1024 / 5; g.fillRect(p - 1, 0, 3, 1024); g.fillRect(0, p - 1, 1024, 3); }
      g.fillStyle = 'rgba(30,45,18,.7)';
      g.fillRect(0, 0, 5, 1024); g.fillRect(0, 0, 1024, 5);
    }), 80, 80);
    gtex.anisotropy = 16;
    // polygonOffset empurra a grama para trás: ruas e plantações por cima não piscam
    // dividido em pedaços de 50 m: um quadrado único de 4 km some quando a câmera do drone está rente ao chão (recorte perde precisão)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 80, 80), new THREE.MeshLambertMaterial({ map: gtex, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
    ground.rotation.x = -Math.PI / 2;
    if (WAR) { // tira o pedaço da zona de guerra (ela tem chão próprio, com as trincheiras escavadas)
      const g = ground.geometry, P = g.attributes.position, I = g.index.array, keep = [], H = War.HOLE;
      for (let k = 0; k < I.length; k += 3) {
        const x = (P.getX(I[k]) + P.getX(I[k + 1]) + P.getX(I[k + 2])) / 3, z = -(P.getY(I[k]) + P.getY(I[k + 1]) + P.getY(I[k + 2])) / 3;
        if (x > H.x0 && x < H.x1 && z > H.z0 && z < H.z1) continue;
        keep.push(I[k], I[k + 1], I[k + 2]);
      }
      g.setIndex(keep);
    }
    scene.add(ground);

    /* ---------- base (H) ---------- */
    if (CITY) scene.add(padMesh(HOME.x, 0.015, HOME.z, 1.4, 'H', '#f2f2f2', '#2d2d2d'));

    // partes que não existem no mapa aberto viram "vazias" (o resto do jogo continua igual)
    let city = { circles: [], areas: [], trees: [], routes: [], parked: [], walkers: [] }, farm = { trees: [], walkers: [] };
    let farm2 = { dusty: [], trees: [], walkers: [], magSources: [], update: none, area: NA, dynamic: [] };
    let town = { trees: [], routes: [], parked: [], walkers: [] }, industry = { walkers: [], truckRoutes: [], parkedTrucks: [], dynamic: [], update: none };
    let training = { start: { x: HOME.x, z: HOME.z, heading: 0 }, course: [] };
    let park = { trees: [], walkers: [], spots: [], update: none, attach: none, inLake: () => false, dynamic: [] };
    let war = { spots: [], update: none, dynamic: [], extraDynamic: () => [], impact: () => null, inSafe: () => false, safe: [] };
    if (CITY) {
      yield [0.08, 'Construindo a cidade'];
      /* ---------- cidade e fazenda ---------- */
      city = City.build(scene, add, mapItems);
      yield [0.25, 'Plantando as fazendas'];
      farm = Farm.build(scene, add, mapItems);
      farm2 = Farm2.build(scene, add, mapItems);
      yield [0.42, 'Montando a área industrial'];
      mapItems.dusty.push(...farm2.dusty);
      town = Town.build(scene, add, mapItems);
      industry = Industry.build(scene, add, mapItems);
      training = Training.build(scene, add, mapItems);
    }
    if (PARK) {
      yield [0.55, 'Abrindo o parque'];
      park = Park.build(scene, add, mapItems);
    }
    if (WAR) {
      yield [0.68, 'Preparando a zona de guerra'];
      war = War.build(scene, add, mapItems);
    }
    yield [0.8, 'Plantando as árvores'];
    mapItems.circles.push(...city.circles);
    mapItems.areas.push(...city.areas);

    /* ---------- rede elétrica ---------- */
    const tLightMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const tGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture('rgba(255,60,60,1)', 'rgba(255,0,0,.35)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    const T = { x: -140, z: -40, h: 55 };
    const poleX = -60, poleH = 11, wireY = 10.5, sag = 1.2;
    const poleZ = [120, 70, 20, -30, -80, -130, -180, -230];
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
    if (CITY) {
    const poles = new Merger();
    poleZ.forEach((z) => {
      add({ type: 'frustum', x: poleX, z, y0: 0, y1: poleH, r0: 0.16, r1: 0.12, label: 'poste' });
      add({ type: 'box', minX: poleX - 1.2, maxX: poleX + 1.2, minY: poleH - 0.7, maxY: poleH - 0.5, minZ: z - 0.06, maxZ: z + 0.06, label: 'poste' });
      mapItems.poles.push({ x: poleX, z });
      poles.add(new THREE.CylinderGeometry(0.12, 0.16, poleH, 12), mat(poleX, poleH / 2, z), 0x8a7f72);
      poles.add(new THREE.BoxGeometry(2.4, 0.2, 0.12), mat(poleX, poleH - 0.6, z), 0x7a6f62);
      for (const off of [-1, 0, 1]) poles.add(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 10), mat(poleX + off, poleH - 0.38, z), 0xd9d4c7);
    });
    scene.add(poles.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    for (let k = 0; k < poleZ.length - 1; k++) {
      for (const off of [-1, 0, 1]) {
        const x = poleX + off, za = poleZ[k], zb = poleZ[k + 1];
        const pts = [];
        const N = 10;
        for (let n = 0; n <= N; n++) {
          const t = n / N;
          pts.push(new THREE.Vector3(x, wireY - sag * 4 * t * (1 - t), za + (zb - za) * t));
        }
        for (let n = 0; n < N; n++) {
          add({ type: 'seg', ax: pts[n].x, ay: pts[n].y, az: pts[n].z, bx: pts[n + 1].x, by: pts[n + 1].y, bz: pts[n + 1].z, r: 0.02, label: 'fio elétrico' });
        }
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
      }
      mapItems.segs.push({ ax: poleX, az: poleZ[k], bx: poleX, bz: poleZ[k + 1] });
    }

    /* ---------- torre com estais e luz vermelha ---------- */
    add({ type: 'frustum', x: T.x, z: T.z, y0: 0, y1: T.h, r0: 2.2, r1: 0.5, label: 'torre' });
    mapItems.poles.push({ x: T.x, z: T.z, big: true });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 2.2, T.h, 4, 12, true), new THREE.MeshLambertMaterial({ color: 0xc0392b, wireframe: true }));
    tower.position.set(T.x, T.h / 2, T.z); scene.add(tower);
    const tLight = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), tLightMat);
    tLight.position.set(T.x, T.h + 0.3, T.z); scene.add(tLight);
    tGlow.scale.set(6, 6, 1); tGlow.position.copy(tLight.position); scene.add(tGlow);
    for (let a = 0; a < 3; a++) {
      const ang = a * 2 * Math.PI / 3 + 0.4;
      const ax = T.x + Math.cos(ang) * 30, az = T.z + Math.sin(ang) * 30;
      add({ type: 'seg', ax: T.x, ay: 42, az: T.z, bx: ax, by: 0, bz: az, r: 0.03, label: 'cabo da torre' });
      mapItems.segs.push({ ax: T.x, az: T.z, bx: ax, bz: az });
      scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(T.x, 42, T.z), new THREE.Vector3(ax, 0, az)]), wireMat));
    }
    } // fim: rede elétrica e torre (só na cidade)

    /* ---------- argolas ---------- */
    const rings = (CITY ? RING_POINTS : []).map((p, i) => {
      const prev = i === 0 ? [HOME.x, 0, HOME.z] : RING_POINTS[i - 1];
      const next = RING_POINTS[i + 1];
      let dx = p[0] - prev[0], dz = p[2] - prev[2];
      let l = Math.hypot(dx, dz); dx /= l; dz /= l;
      if (next) {
        let ex = next[0] - p[0], ez = next[2] - p[2];
        const le = Math.hypot(ex, ez); ex /= le; ez /= le;
        dx += ex; dz += ez; l = Math.hypot(dx, dz); dx /= l; dz /= l;
      }
      const heading = Math.atan2(dx, -dz);
      const o = { type: 'ring', x: p[0], y: p[1], z: p[2], nx: dx, nz: dz, R: RING_R, tube: RING_TUBE, heading, label: 'argola', index: i };
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(RING_R, RING_TUBE, 14, 48), new THREE.MeshLambertMaterial({ color: 0xff9f1c, emissive: 0x000000 }));
      mesh.position.set(p[0], p[1], p[2]);
      mesh.rotation.y = -heading;
      mesh.visible = false;
      scene.add(mesh);
      o.mesh = mesh;
      return Sim.addBounds(o);
    });

    /* ---------- alvos de pouso ---------- */
    const pads = (CITY ? PADS : []).map((p) => {
      const mesh = padMesh(p.x, p.y + 0.04, p.z, PAD_R, p.label, '#ffd23f', '#1d3557');
      mesh.visible = false;
      scene.add(mesh);
      return Object.assign({ r: PAD_R, mesh }, p);
    });

    /* ---------- árvores ---------- */
    const FA = Farm.AREA;
    const blocked = (x, z) => {
      if (Math.hypot(x - HOME.x, z - HOME.z) < 30) return true;
      if (Math.hypot(x - PILOT.x, z - PILOT.z) < 12) return true;
      if (x > 44 && x < 216 && z < -44 && z > -276) return true;   // centro
      if (x > 44 && x < 246 && z > 38 && z < 242) return true;     // bairro
      if (x > FA.x0 - 3 && x < FA.x1 + 3 && z > FA.z0 - 3 && z < FA.z1 + 3) return true; // fazenda
      const F2 = Farm2.AREA;
      if (x > F2.x0 - 5 && x < F2.x1 + 5 && z > F2.z0 - 5 && z < F2.z1 + 5) return true; // fazenda nova
      for (const r of Farm2.ROADS) {                                                      // estradas de terra dela
        const b = r.dir === 'ns' ? [r.c - r.half, r.c + r.half, r.a, r.b] : [r.a, r.b, r.c - r.half, r.c + r.half];
        if (x > b[0] - 5 && x < b[1] + 5 && z > b[2] - 5 && z < b[3] + 5) return true;
      }
      if (Math.abs(x - 55) < 9 && z > -246 && z < 242) return true; // avenida
      if (Math.abs(z - 50) < 6 && x > -145 && x < 60) return true;  // estrada de terra
      if (Math.abs(x - poleX) < 6 && z < 130 && z > -240) return true;
      const inA = (a, pad) => x > a.x0 - pad && x < a.x1 + pad && z > a.z0 - pad && z < a.z1 + pad;
      if (inA(Town.AREA, 6) || inA(Industry.AREA, 6) || inA(Training.AREA, 8) || (PARK && inA(Park.AREA, 4)) || (WAR && inA(War.HOLE, 4))) return true; // área que não existe neste mapa vira mata
      for (const s of war.spots) if (Math.hypot(x - s.x, z - s.z) < 10) return true;
      if (Math.abs(z + 287) < 12 && x > -40 && x < 290) return true;   // linha de alta tensão
      if (Math.hypot(x - T.x, z - T.z) < 8) return true;
      for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < 9) return true;
      let a = [HOME.x, 0, HOME.z];
      for (const b of RING_POINTS) {
        if (distSeg(x, z, a[0], a[2], b[0], b[2]) < 8) return true;
        a = b;
      }
      return false;
    };
    const trees = [];
    let tries = 0;
    const NTREES = U.quality === 'leve' ? 140 : U.quality === 'medio' ? 210 : 280;
    while (CITY && trees.length < NTREES && tries < 9000) {
      tries++;
      const x = (R() - 0.5) * 560, z = (R() - 0.5) * 560;
      if (blocked(x, z)) continue;
      const kind = R() < 0.45 ? 'pine' : 'round';
      const trunkH = 1.5 + R() * 2.5;
      const top = trunkH + 3 + R() * 9;
      const rad = kind === 'pine' ? 1.6 + R() * 1.6 : 1.8 + R() * 2.2;
      trees.push({ x, z, kind, trunkH, top, rad });
    }
    // árvores grandes no resto do mapa (até 24 m), só onde não tem nada: construção, estrada, caminho ou cerca
    {
      const pre = Sim.makeIndex(obstacles.slice()), Q = [];
      const lines = mapItems.lines.map((l) => l.pts);
      const nearLine = (x, z, d) => lines.some((pts) => { for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / L2)); if (Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t) < d) return true; } return false; });
      const NBIG = Math.round((U.quality === 'leve' ? 220 : U.quality === 'medio' ? 360 : 520) * (FOCUS ? 0.3 : 1));
      let nb = 0, tr = 0;
      while (nb < NBIG && tr < 20000) {
        tr++;
        const x = (R() - 0.5) * 1800, z = (R() - 0.5) * 1800;
        if (FOCUS && (x < FOCUS.x0 - 380 || x > FOCUS.x1 + 380 || z < FOCUS.z0 - 380 || z > FOCUS.z1 + 380)) continue; // mapa de uma área: só em volta dela
        if (!PARK && x > Park.AREA.x0 && x < Park.AREA.x1 && z > Park.AREA.z0 && z < Park.AREA.z1 && R() < 0.6) continue; // sem o parque: mata rala no lugar dele
        if (!WAR && x > War.HOLE.x0 - 4 && x < War.HOLE.x1 + 4 && z > War.HOLE.z0 - 4 && z < War.HOLE.z1 + 4 && R() < 0.6) continue; // sem a guerra: mata um pouco mais rala no lugar dela
        if (blocked(x, z) || (x > -40 && x < 300 && z > -300 && z < 260 && R() < 0.5)) continue;
        const rad = 3 + R() * 3;
        Sim.query(pre, x, z, rad + 4, Q);
        if (Q.length || nearLine(x, z, rad + 5) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.rad + rad)) continue;
        const kind = R() < 0.35 ? 'pine' : 'round', trunkH = 3 + R() * 3;
        trees.push({ x, z, kind, trunkH, top: trunkH + 8 + R() * 13, rad: kind === 'pine' ? rad * 0.75 : rad, thick: 1.4 + R() * 0.9 });
        nb++;
      }
    }
    trees.push(...city.trees, ...farm.trees, ...farm2.trees, ...town.trees, ...park.trees);
    buildTrees(scene, trees, add, mapItems, R);

    /* ---------- biruta ---------- */
    const sock = makeWindsock();
    sock.group.position.set(4, 0, 3);
    scene.add(sock.group);

    yield [0.9, 'Chamando as pessoas, os bichos e os carros'];
    /* ---------- movimento ---------- */
    const life = !CITY && PARK ? Life.build(scene, add, { routes: [], parked: [], walkers: park.walkers, truckRoutes: [], parkedTrucks: [], farm: {} }) // mapa do parque: só as pessoas
      : CITY ? Life.build(scene, add, {
      routes: city.routes.concat(town.routes), parked: city.parked.concat(town.parked),
      walkers: city.walkers.concat(farm.walkers, farm2.walkers, town.walkers, industry.walkers, park.walkers),
      truckRoutes: industry.truckRoutes, parkedTrucks: industry.parkedTrucks, farm,
    }) : { update: none, dynamic: [] };

    park.attach(life);

    /* ---------- o que atrapalha a bússola (metal e corrente elétrica) ---------- */
    const magSources = [];
    const ms = (o) => magSources.push(Object.assign({ ph: magSources.length * 1.7 }, o));
    if (CITY) {
    for (const x of [-20, 75, 170, 265]) ms({ x, y: 0, z: -287, bx: x, by: 30, bz: -287, rad: 2, r: 12, s: 1.0 }); // torres de alta tensão
    ms({ x: -20, y: 21, z: -287, bx: 265, by: 21, bz: -287, rad: 0, r: 12, s: 0.9 });                         // fios de alta tensão
    ms({ x: 108, y: 0, z: -432, bx: 108, by: 42, bz: -432, rad: 1, r: 12, s: 1.1 });                           // guindaste
    for (const [x, z] of [[182, -409], [182, -447], [242, -409], [242, -447]]) ms({ x, y: 0, z, bx: x, by: 12, bz: z, rad: 7.5, r: 10, s: 0.8 }); // tanques
    ms({ x: 212, y: 8.5, z: -452, rad: 6, r: 9, s: 0.8 });                                                       // tanque esférico
    for (const x of [176, 189]) ms({ x, y: 0, z: -369, bx: x, by: 20, bz: -369, rad: 4, r: 7, s: 0.6 });        // silos
    for (const z of [-398, -401.3, -418, -421.3, -445, -448.3]) ms({ x: 60, y: 2, z, bx: 152, by: 2, bz: z, rad: 1.2, r: 6, s: 0.5 }); // contêineres
    ms({ x: 212, y: 7.5, z: -357, bx: 212, by: 7.5, bz: -437, rad: 0.5, r: 6, s: 0.5 });                       // canos suspensos
    ms({ x: T.x, y: 0, z: T.z, bx: T.x, by: T.h, bz: T.z, rad: 1, r: 10, s: 0.9 });                             // torre vermelha
    ms({ x: poleX, y: wireY, z: poleZ[0], bx: poleX, by: wireY, bz: poleZ[poleZ.length - 1], rad: 0, r: 4, s: 0.5 }); // rede elétrica da fazenda
    ms({ x: 312, y: 0, z: -123, bx: 312, by: 28, bz: -123, rad: 3, r: 8, s: 0.6 });                             // caixa d'água de aço
    farm2.magSources.forEach(ms);                                                                                // pivô e galpões da fazenda nova
    }

    /* ---------- poeira: terra solta, plantações e estradas de terra ---------- */
    const dustR = mapItems.dusty.filter((d) => d.r == null), dustC = mapItems.dusty.filter((d) => d.r != null);
    function isDusty(x, z) {
      for (const d of dustR) if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ) return true;
      for (const c of dustC) if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) <= c.r * c.r) return true;
      return false;
    }
    const WASH_Q = U.quality === 'leve' ? 0.45 : U.quality === 'medio' ? 0.75 : 1;
    // vento das hélices levanta poeira perto do chão (até ~1,8 m)
    function propWash(dt, d) {
      if (!(d.rotor > 0.05) || d.state === 'off' || d.state === 'crashed') return;
      const gy = d.groundY || 0, agl = d.pos.y - gy;
      if (gy < 0.1 && agl < 2.5 && park.inLake(d.pos.x, d.pos.z)) { // sobre a água: névoa de respingos
        const kw = 1 - agl / 2.5;
        Dust.emit(d.pos.x, 0.1, d.pos.z, 160 * kw * kw * WASH_Q * dt, { size: 0.4, grow: 1.8, spread: 0.4 + agl * 0.3, up: 0.4, out: 2.6 + 2.5 * kw, life: 1.2, alpha: 0.3 + 0.3 * kw, color: 0xeef4f8, drag: 1.6 });
        return;
      }
      if (gy > 0.3 || agl > 1.8 || !isDusty(d.pos.x, d.pos.z)) return;
      const k = 1 - agl / 1.8, th = Math.min(1.6, Math.max(0.3, d.thrust / Sim.G));
      Dust.emit(d.pos.x, 0.08, d.pos.z, 220 * k * k * th * WASH_Q * dt, { size: 0.6, grow: 2.6, spread: 0.5 + agl * 0.4, up: 0.5, out: 2.4 + 2.8 * k, life: 2.2, alpha: 0.25 + 0.35 * k, color: 0xa88a62, drag: 1.3 });
    }

    /* ---------- lugares prontos para decolar (voo livre) ---------- */
    const asphalt = mapItems.roads.filter((r) => !r.dirt);
    const onAsphalt = (x, z) => asphalt.some((r) => x > r.minX - 1 && x < r.maxX + 1 && z > r.minZ - 1 && z < r.maxZ + 1);
    const freeAt = (x, y, z, r) => {
      if (Sim.collide(obstacles, { x, y: y + 1.2, z }, r)) return false;
      for (const hy of [3, 6, 10, 18, 30]) if (Sim.collide(obstacles, { x, y: y + hy, z }, 0.8)) return false;
      return true;
    };
    function findOpen(x0, z0, r) {
      for (let rad = 0; rad <= 40; rad += 2) {
        const n = rad === 0 ? 1 : Math.ceil(rad * 1.5);
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2, x = x0 + Math.cos(a) * rad, z = z0 + Math.sin(a) * rad;
          if (onAsphalt(x, z) || Sim.groundY(obstacles, x, z, 0.5) > 0.3) continue;
          if (freeAt(x, 0, z, r)) return { x, z };
        }
      }
      return null;
    }
    const spots = [];
    const spot = (id, name, x, z, heading) => { const p = findOpen(x, z, 2.5); if (p) spots.push({ id, name, x: +p.x.toFixed(1), z: +p.z.toFixed(1), heading }); };
    if (CITY) {
    spot('base', 'Base inicial (H)', HOME.x, HOME.z, 0);
    spot('treino', 'Campo de treinamento (largada)', training.start.x, training.start.z, training.start.heading);
    spot('fazenda', 'Fazenda (terreiro)', -112, 62, 0);
    spot('fazenda2', 'Fazenda nova (pátio dos galpões)', -8, 338, Math.PI);
    spot('fazenda2b', 'Fazenda nova (silos e barracão)', 40, 420, 0);
    spot('pivo', 'Fazenda nova (ao lado do pivô)', -64, 492, -Math.PI / 2);
    spot('industria', 'Área industrial', 100, -335, 0);
    spot('cidade', 'Cidade pequena (praça)', 400, -35, 0);
    }
    park.spots.forEach((p) => spot(p.id, p.name, p.x, p.z, p.heading));
    war.spots.forEach((p) => spot(p.id, p.name, p.x, p.z, p.heading));
    // laje do prédio mais alto do centro: o ponto da laje mais longe de antenas e aparelhos
    let tallest = null;
    if (CITY) for (const o of obstacles) if (o.type === 'box' && o.label === 'prédio' && (!tallest || o.maxY > tallest.maxY)) tallest = o;
    if (tallest) {
      let best = null;
      for (let x = tallest.minX + 2; x <= tallest.maxX - 2; x += 1) for (let z = tallest.minZ + 2; z <= tallest.maxZ - 2; z += 1) {
        const edge = Math.min(x - tallest.minX, tallest.maxX - x, z - tallest.minZ, tallest.maxZ - z);
        let r = 0;
        for (const rr of [3.5, 3, 2.5, 2, 1.5]) if (rr <= edge && !Sim.collide(obstacles, { x, y: tallest.maxY + 1.0, z }, rr)) { r = rr; break; }
        const score = r * 100 - Math.hypot(x - (tallest.minX + tallest.maxX) / 2, z - (tallest.minZ + tallest.maxZ) / 2);
        if (r > 0 && (!best || score > best.score)) best = { x, z, score };
      }
      if (best) spots.push({ id: 'predio', name: 'Laje do prédio mais alto', x: best.x, z: best.z, y: tallest.maxY, heading: 0, roof: true });
    }

    // luz da torre pisca; brilho à noite
    let blink = 0, slowPark = 1, slowWar = 1; // 1: atualiza já no primeiro quadro (posiciona barcos e veículos)
    const PARK_A = { x0: -1260, x1: -360, z0: -600, z1: -80 };
    TOD.on(() => { tGlow.visible = TOD.mode !== 'day'; });
    function update(dt, env, drone, paused) {
      const dr = paused ? null : drone;
      const T = World.prof, t0 = performance.now();
      life.update(dt, dr);
      const t1 = performance.now();
      const gw = env ? Sim.windAt(env.wind, { x: drone ? drone.pos.x : 0, y: 1.5, z: drone ? drone.pos.z : 0 }, 1) : null;
      let booted = World.booted; // a primeira atualização posiciona tudo
      if (!booted || !Lod.frozenArea(farm2.area)) farm2.update(dt, dr, gw); // além da neblina: tudo parado
      const t2 = performance.now();
      // parque e guerra longe do drone e da câmera: atualizam 5 vezes por segundo (ninguém vê o passo maior)
      const nearA = (A) => [Lod.cam, dr && dr.pos].some((p) => p && p.x > A.x0 - 150 && p.x < A.x1 + 150 && p.z > A.z0 - 150 && p.z < A.z1 + 150);
      // além da neblina (e longe do drone) param de vez
      if (booted && Lod.frozenArea(PARK_A)) slowPark = 0; else slowPark += dt;
      if (booted && Lod.frozenArea(War.AREA)) slowWar = 0; else slowWar += dt;
      World.booted = true;
      // (em passos de no máximo 0,1 s: passos maiores fazem skatistas e veículos saírem do trajeto)
      const steps = (f, acc) => { const n = Math.min(3, Math.ceil(acc / 0.1 - 1e-6)); for (let k = 0; k < n; k++) f(Math.min(0.1, acc / n)); };
      if (nearA(PARK_A) || slowPark >= 0.2) { steps((h) => park.update(h, dr), slowPark); slowPark = 0; }
      const t3 = performance.now();
      if (nearA(War.AREA) || slowWar >= 0.2) { steps((h) => war.update(h, dr), slowWar); slowWar = 0; }
      const t4 = performance.now();
      T.life += t1 - t0; T.farm2 += t2 - t1; T.park += t3 - t2; T.war += t4 - t3; T.n++;
      lastDrone = dr;
      if (dr) propWash(dt, dr);
      Dust.update(dt, gw);
      const w = env ? Sim.windAt(env.wind, { x: 220, y: 45, z: -340 }, 1) : null;
      industry.update(dt, w);
      blink += dt;
      const on = (blink % 1.5) < 0.75;
      tLightMat.color.setHex(on ? 0xff2020 : 0x550808); // (sem a torre no mapa da guerra: não faz nada)
      tGlow.material.opacity = on ? 1 : 0.1;
    }

    // índice espacial dos obstáculos fixos (a física e os animais só olham o que está perto)
    const index = Sim.makeIndex(obstacles);
    U.staticIndex = index;
    const gBuf = [];
    let lastDrone = null;
    // mapa da guerra: a "base" é o primeiro lugar pronto da guerra (fora da cerca); o H e a biruta vão para lá
    let home = HOME, pilot = PILOT;
    if (FOCUS && spots.length) {
      const s0 = spots[0];
      home = { x: s0.x, y: 0, z: s0.z, heading: s0.heading || 0 };
      pilot = { x: home.x - Math.sin(home.heading) * 7, y: 1.7, z: home.z + Math.cos(home.heading) * 7 };
      scene.add(padMesh(home.x, 0.015, home.z, 1.4, 'H', '#f2f2f2', '#2d2d2d'));
      sock.group.position.set(home.x + 4, 0, home.z + 3);
    }
    // limite de voo dos mapas de uma área só: 250 m além da cerca
    const LIM = 250, limit = FOCUS ? { x0: FOCUS.x0 - LIM, x1: FOCUS.x1 + LIM, z0: FOCUS.z0 - LIM, z1: FOCUS.z1 + LIM } : null;
    if (limit) mapItems.lines.push({ color: 'rgba(230,40,40,.9)', w: 4, closed: true, pts: [[limit.x0, limit.z0], [limit.x1, limit.z0], [limit.x1, limit.z1], [limit.x0, limit.z1]] }); // limite em vermelho nos mapas
    return {
      map: U.map, limit, war, extraDynamic: () => war.extraDynamic(lastDrone),
      obstacles, index, dynamic: life.dynamic.concat(industry.dynamic, farm2.dynamic, park.dynamic, war.dynamic), rings, park, pads, home, pilot, mapItems, windsock: sock, update, training, life, magSources,
      farm2, spots, isDusty, groundMesh: ground,
      groundY: (x, z, y) => Sim.groundY(Sim.query(index, x, z, 1, gBuf), x, z, y),
    };
  }

  /* ---------- árvores redondas (cachos de esferas) e pinheiros (cones em camadas) ---------- */
  function buildTrees(scene, trees, add, mapItems, R) {
    const pineG = new Merger();
    pineG.add(new THREE.ConeGeometry(1, 0.55, 18), mat(0, 0.275, 0), 0xd9e6d0);
    pineG.add(new THREE.ConeGeometry(0.78, 0.5, 18), mat(0, 0.55, 0), 0xeaf2e2);
    pineG.add(new THREE.ConeGeometry(0.52, 0.42, 18), mat(0, 0.79, 0), 0xffffff);
    const roundG = new Merger();
    const blobs = [[0, 0.12, 0, 0.74], [0.42, -0.12, 0.2, 0.56], [-0.42, -0.1, -0.2, 0.58], [0.05, -0.15, -0.46, 0.52], [0, 0.5, 0.04, 0.5]];
    blobs.forEach(([x, y, z, r], k) => roundG.add(new THREE.SphereGeometry(r, 10, 7), mat(x, y, z), k === 4 ? 0xffffff : 0xe2ecd8));
    // versões de longe (poucos triângulos): copa com 3 bolas de 20 faces, pinheiro de 6 lados, tronco de 4 lados
    const pineF = new Merger();
    pineF.add(new THREE.ConeGeometry(1, 0.55, 6, 1, true), mat(0, 0.275, 0), 0xd9e6d0);
    pineF.add(new THREE.ConeGeometry(0.78, 0.5, 6, 1, true), mat(0, 0.55, 0), 0xeaf2e2);
    pineF.add(new THREE.ConeGeometry(0.52, 0.42, 6, 1, true), mat(0, 0.79, 0), 0xffffff);
    const roundF = new Merger();
    [0, 1, 2, 4].forEach((k) => { const [x, y, z, r] = blobs[k]; roundF.add(new THREE.IcosahedronGeometry(r, 0), mat(x, y, z), k === 4 ? 0xffffff : 0xe2ecd8); });
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1, 10); trunkGeo.translate(0, 0.5, 0);
    const pines = trees.filter((t) => t.kind === 'pine'), rounds = trees.filter((t) => t.kind !== 'pine');
    const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const trunkL = Lod.make(scene, trunkGeo, Lod.trunk(4, 0.26, 0.18, 1), new THREE.MeshLambertMaterial({ color: 0x6b4a2f }), trees.length, { cap: 500 });
    const pineL = Lod.make(scene, pineG.build(), pineF.build(), leafMat, pines.length, { cap: 250 });
    const roundL = Lod.make(scene, roundG.build(), roundF.build(), leafMat, rounds.length, { cap: 350 });
    const C = new THREE.Color();
    let ip = 0, ir = 0;
    trees.forEach((t, k) => {
      const th = t.thick || 1; // tronco mais grosso nas árvores grandes
      add({ type: 'frustum', x: t.x, z: t.z, y0: 0, y1: t.trunkH, r0: 0.26 * th, r1: 0.18 * th, label: 'árvore' });
      trunkL.set(k, mat(t.x, 0, t.z, 0, th, t.trunkH, th));
      if (t.color) C.setHex(t.color).offsetHSL(0, 0, (R() - 0.5) * 0.06);
      else C.setHSL(0.27 + R() * 0.08, 0.45 + R() * 0.2, 0.22 + R() * 0.1);
      if (t.kind === 'pine') {
        const base = t.trunkH - 0.5;
        add({ type: 'frustum', x: t.x, z: t.z, y0: base, y1: t.top, r0: t.rad, r1: 0, label: 'árvore' });
        pineL.set(ip, mat(t.x, base, t.z, R() * 6.28, t.rad, t.top - base, t.rad), C); ip++;
      } else {
        // copa oval apoiada no tronco; colisão por esferas empilhadas
        const cp = U.canopy(t);
        const n = Math.max(1, Math.round(cp.ry / (t.rad * 0.75)));
        for (let k = 0; k < n; k++) {
          const yk = n === 1 ? cp.cy : cp.bottom + t.rad * 0.7 + (t.top - t.rad * 0.7 - cp.bottom - t.rad * 0.7) * k / (n - 1);
          add({ type: 'sphere', x: t.x, y: yk, z: t.z, r: Math.min(t.rad, cp.ry) * 0.95, label: 'árvore' });
        }
        roundL.set(ir, mat(t.x, cp.posY, t.z, R() * 6.28, t.rad, cp.sy, t.rad), C); ir++;
      }
      mapItems.trees.push({ x: t.x, z: t.z, r: t.rad });
    });
    trunkL.add(); if (pines.length) pineL.add(); if (rounds.length) roundL.add();
  }

  function distSeg(px, pz, ax, az, bx, bz) {
    const ux = bx - ax, uz = bz - az;
    const L2 = ux * ux + uz * uz;
    let t = ((px - ax) * ux + (pz - az) * uz) / (L2 || 1);
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + ux * t), pz - (az + uz * t));
  }

  function padMesh(x, y, z, r, text, fg, bg) {
    const c = U.canvas(256, 256, (g) => {
      g.fillStyle = bg; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
      g.strokeStyle = fg; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 60, 0, Math.PI * 2); g.stroke();
      g.fillStyle = fg; g.font = 'bold 120px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 128, 136);
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    return m;
  }

  function makeWindsock() {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 4, 10), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
    pole.position.y = 2; group.add(pole);
    const c = U.canvas(128, 16, (g) => {
      for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff5a1f'; g.fillRect(i * 128 / 5, 0, 128 / 5 + 1, 16); }
    });
    const geo = new THREE.CylinderGeometry(0.06, 0.18, 1.4, 16, 1, true);
    geo.rotateZ(Math.PI / 2); // eixo ao longo de X
    geo.translate(0.7, 0, 0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
    const sock = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), side: THREE.DoubleSide }));
    const pivot = new THREE.Group();
    pivot.position.y = 3.9;
    pivot.add(sock);
    group.add(pivot);
    return {
      group,
      update(w) {
        const sp = Math.hypot(w.x, w.z);
        const yaw = Math.atan2(-w.z, w.x); // aponta para onde o vento vai
        const droop = Math.max(0, 1 - sp / 8) * (Math.PI / 2 - 0.15);
        pivot.rotation.set(0, yaw, -droop, 'YXZ');
      },
    };
  }

  function build(scene) { const g = buildSteps(scene); let r; while (!(r = g.next()).done); return r.value; }
  // prog(fração, texto) a cada etapa; entre uma e outra deixa a tela se desenhar
  async function buildAsync(scene, prog) {
    const g = buildSteps(scene); let r;
    while (!(r = g.next()).done) { prog(r.value[0], r.value[1]); await U.frame(); }
    return r.value;
  }
  window.World = { build, buildAsync, HOME, PILOT, PAD_R, prof: { life: 0, farm2: 0, park: 0, war: 0, n: 0 } }; // prof: tempo gasto por parte (medição)
})();
