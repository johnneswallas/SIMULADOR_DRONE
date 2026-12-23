/* Campo de treinamento (noroeste): percurso com portões, slalom, túnel, argolas que diminuem, janela na parede,
   barra baixa, cubo para pairar, órbita em volta do mastro, portão alto, mergulho e pouso na plataforma. */
(function () {
  'use strict';
  const { Merger, mat, walls, top, TOD } = U;
  const F = { x0: -320, x1: -160, z0: -330, z1: -160 };

  function build(scene, add, mapItems) {
    const m = new Merger();
    const course = [];
    const DEG = Math.PI / 180;

    // gramado sintético com faixas
    const turf = U.texture(U.canvas(256, 256, (g) => {
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#4f9a3e' : '#57a645'; g.fillRect(0, i * 32, 256, 32); }
    }), (F.x1 - F.x0) / 20, (F.z1 - F.z0) / 20);
    const tg = new THREE.PlaneGeometry(F.x1 - F.x0, F.z1 - F.z0, Math.ceil((F.x1 - F.x0) / 40), Math.ceil((F.z1 - F.z0) / 40));
    const tm = new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ map: turf }));
    tm.rotation.x = -Math.PI / 2; tm.position.set((F.x0 + F.x1) / 2, 0.02, (F.z0 + F.z1) / 2);
    scene.add(tm);
    const line = (x0, x1, z0, z1) => top(m, x0, x1, 0.04, z0, z1, 0xffffff);
    line(F.x0, F.x1, F.z0, F.z0 + 0.3); line(F.x0, F.x1, F.z1 - 0.3, F.z1); line(F.x0, F.x0 + 0.3, F.z0, F.z1); line(F.x1 - 0.3, F.x1, F.z0, F.z1);
    mapItems.areas.push({ minX: F.x0, maxX: F.x1, minZ: F.z0, maxZ: F.z1, color: 'rgba(80,160,70,.6)' });

    // poste listrado laranja/branco
    const striped = (x, z, y0, y1, r) => {
      const n = Math.max(2, Math.round((y1 - y0) / 0.8));
      for (let k = 0; k < n; k++) m.add(new THREE.CylinderGeometry(r, r, (y1 - y0) / n, 12), mat(x, y0 + (y1 - y0) / n * (k + 0.5), z), k % 2 ? 0xffffff : 0xff6a13);
      add({ type: 'frustum', x, z, y0, y1, r0: r, r1: r, label: 'poste do percurso' });
    };
    const bar = (ax, ay, az, bx, by, bz, r) => {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const g = new THREE.CylinderGeometry(r, r, len, 12);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, by - ay, bz - az).normalize());
      m.add(g, new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new THREE.Vector3(1, 1, 1)), 0xff6a13);
      add({ type: 'seg', ax, ay, az, bx, by, bz, r, label: 'barra do percurso' });
    };
    // portão: abertura w x h centrada em (x, y, z), atravessado na direção heading
    function gate(x, y, z, hd, w, h, label, opts) {
      const rx = Math.cos(hd), rz = Math.sin(hd), o = w / 2 + 0.12;
      const ytop = y + h / 2 + 0.1, ybot = y - h / 2 - 0.1;
      striped(x - rx * o, z - rz * o, 0, ytop, 0.12); striped(x + rx * o, z + rz * o, 0, ytop, 0.12);
      if (!(opts && opts.noTop)) bar(x - rx * o, ytop, z - rz * o, x + rx * o, ytop, z + rz * o, 0.1);
      if (ybot > 0.3) bar(x - rx * o, ybot, z - rz * o, x + rx * o, ybot, z + rz * o, 0.1);
      if (opts && opts.flags) for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.03, 0.6, 0.9), mat(x + s * rx * o, ytop + 0.1, z + s * rz * o, hd + Math.PI / 2), 0xffd23f);
      course.push({ type: 'gate', x, y, z, heading: hd, w, h, label });
    }

    /* ---- largada ---- */
    const start = { x: -170, y: 0, z: -170, heading: 270 * DEG };
    scene.add(pad(start.x, 0.05, start.z, 2.2, 'LARGADA', '#ffffff', '#c0392b'));

    /* ---- 1: portão de entrada ---- */
    gate(-185, 2.2, -170, 270 * DEG, 3.5, 3, 'Portão de entrada');

    /* ---- 2..6: slalom ---- */
    [-200, -212, -224, -236, -248].forEach((x, k) => gate(x, 3, -170 + (k % 2 ? 5 : -5), 270 * DEG, 3.5, 6, 'Slalom ' + (k + 1), { noTop: true, flags: true }));

    /* ---- 7: túnel ---- */
    {
      const xa = -272, xb = -258, zc = -170;
      const tw = (z0, z1, y0, y1) => { walls(m, xa, xb, y0, y1, z0, z1, 1, 1, 0x2e5e8c); top(m, xa, xb, y1, z0, z1, 0x2e5e8c); add({ type: 'box', minX: xa, maxX: xb, minY: y0, maxY: y1, minZ: z0, maxZ: z1, label: 'túnel' }); };
      tw(zc - 1.75, zc - 1.5, 0, 3.2); tw(zc + 1.5, zc + 1.75, 0, 3.2); tw(zc - 1.75, zc + 1.75, 3, 3.25);
      mapItems.boxes.push({ minX: xa, maxX: xb, minZ: zc - 1.75, maxZ: zc + 1.75 });
      course.push({ type: 'gate', x: xa - 0.3, y: 1.5, z: zc, heading: 270 * DEG, w: 3, h: 3, label: 'Saída do túnel' });
    }

    /* ---- 8..10: argolas cada vez menores ---- */
    [[-190, 4, 1.6], [-210, 6, 1.3], [-230, 8, 1.0]].forEach(([z, y, r], k) => {
      const x = -290;
      const g = new THREE.TorusGeometry(r, 0.11, 12, 44);
      m.add(g, mat(x, y, z), 0xff6a13);
      add(Sim.addBounds({ type: 'ring', x, y, z, nx: 0, nz: -1, R: r, tube: 0.11, label: 'argola' }));
      striped(x, z, 0, y - r - 0.05, 0.08);
      course.push({ type: 'ring', x, y, z, heading: 0, R: r, label: 'Argola ' + (k + 1) + ' (' + (r * 2).toFixed(1).replace('.', ',') + ' m)' });
    });

    /* ---- 11: janela na parede ---- */
    {
      const z = -250, x0 = -298, x1 = -282, H = 12, cx = -290, cy = 7, s = 1.2, t = 0.2;
      const part = (a, b, y0, y1) => { walls(m, a, b, y0, y1, z - t, z + t, 1, 1, 0xb8bcc0); top(m, a, b, y1, z - t, z + t, 0xb8bcc0); add({ type: 'box', minX: a, maxX: b, minY: y0, maxY: y1, minZ: z - t, maxZ: z + t, label: 'parede' }); };
      part(x0, cx - s, 0, H); part(cx + s, x1, 0, H); part(cx - s, cx + s, 0, cy - s); part(cx - s, cx + s, cy + s, H);
      for (const zz of [z - t - 0.02, z + t + 0.02]) { // moldura laranja
        m.add(new THREE.RingGeometry(0, 0.01, 4), mat(cx, cy, zz), 0xff6a13);
        m.add(new THREE.BoxGeometry(2 * s + 0.4, 0.2, 0.02), mat(cx, cy + s + 0.1, zz), 0xff6a13);
        m.add(new THREE.BoxGeometry(2 * s + 0.4, 0.2, 0.02), mat(cx, cy - s - 0.1, zz), 0xff6a13);
        m.add(new THREE.BoxGeometry(0.2, 2 * s, 0.02), mat(cx - s - 0.1, cy, zz), 0xff6a13);
        m.add(new THREE.BoxGeometry(0.2, 2 * s, 0.02), mat(cx + s + 0.1, cy, zz), 0xff6a13);
      }
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z - t, maxZ: z + t });
      course.push({ type: 'gate', x: cx, y: cy, z, heading: 0, w: 2 * s, h: 2 * s, label: 'Janela na parede' });
    }

    /* ---- 12: passar por baixo da barra ---- */
    {
      const z = -270, cx = -290;
      striped(cx - 3.1, z, 0, 7.2, 0.12); striped(cx + 3.1, z, 0, 7.2, 0.12);
      bar(cx - 3.1, 2.2, z, cx + 3.1, 2.2, z, 0.08);
      walls(m, cx - 3, cx + 3, 2.5, 7, z - 0.08, z + 0.08, 1, 1, 0xffd23f);
      add({ type: 'box', minX: cx - 3, maxX: cx + 3, minY: 2.5, maxY: 7, minZ: z - 0.08, maxZ: z + 0.08, label: 'faixa' });
      course.push({ type: 'gate', x: cx, y: 1.1, z, heading: 0, w: 6, h: 2.1, label: 'Passe por baixo' });
    }

    /* ---- 13: pairar dentro do cubo ---- */
    {
      const c = { x: -272, y: 5, z: -295, s: 1.5 };
      const eg = new THREE.EdgesGeometry(new THREE.BoxGeometry(c.s * 2, c.s * 2, c.s * 2));
      const edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0xffd23f }));
      edges.position.set(c.x, c.y, c.z); scene.add(edges);
      striped(c.x - c.s, c.z - c.s, 0, c.y - c.s, 0.06); striped(c.x + c.s, c.z + c.s, 0, c.y - c.s, 0.06);
      course.push({ type: 'hover', x: c.x, y: c.y, z: c.z, s: c.s, secs: 3, label: 'Fique parado no cubo' });
    }

    /* ---- 14..17: órbita em volta do mastro ---- */
    {
      const px = -240, pz = -295, r = 9;
      const n = 22;
      for (let k = 0; k < n; k++) m.add(new THREE.CylinderGeometry(0.5, 0.5, 18 / n, 16), mat(px, 18 / n * (k + 0.5), pz), k % 2 ? 0xffffff : 0xc0392b);
      add({ type: 'frustum', x: px, z: pz, y0: 0, y1: 18, r0: 0.5, r1: 0.5, label: 'mastro' });
      mapItems.poles.push({ x: px, z: pz, big: true });
      [['oeste', -r, 0], ['norte', 0, -r], ['leste', r, 0], ['sul', 0, r]].forEach(([nm, dx, dz]) => course.push({ type: 'sphere', x: px + dx, y: 6, z: pz + dz, r: 2.2, label: 'Órbita: ' + nm }));
    }

    /* ---- 18: portão alto ---- */
    gate(-205, 14, -295, 90 * DEG, 4, 3, 'Portão alto');
    /* ---- 19: mergulho ---- */
    gate(-182, 2.5, -265, 180 * DEG, 4, 3, 'Mergulho');

    /* ---- 20: pouso na plataforma ---- */
    {
      const x = -182, z = -232, h = 1.5, s = 2;
      walls(m, x - s, x + s, 0, h, z - s, z + s, 1, 1, 0x34495e);
      add({ type: 'box', minX: x - s, maxX: x + s, minY: 0, maxY: h, minZ: z - s, maxZ: z + s, label: 'plataforma' });
      scene.add(pad(x, h + 0.02, z, s * 0.98, 'CHEGADA', '#1d3557', '#ffd23f', true));
      mapItems.boxes.push({ minX: x - s, maxX: x + s, minZ: z - s, maxZ: z + s });
      course.push({ type: 'land', x, y: h, z, r: 1.6, label: 'Pouse na plataforma' });
    }

    /* ---- arquibancada, contêiner do escritório, bandeiras e luzes ---- */
    for (let k = 0; k < 4; k++) {
      const x0 = -158 + k * 1.2, y = 0.5 + k * 0.5;
      walls(m, x0, x0 + 1.2, 0, y, -255, -205, 1, 1, 0x95a5a6); top(m, x0, x0 + 1.2, y, -255, -205, 0xbdc3c7);
      add({ type: 'box', minX: x0, maxX: x0 + 1.2, minY: 0, maxY: y, minZ: -255, maxZ: -205, label: 'arquibancada' });
    }
    mapItems.boxes.push({ minX: -158, maxX: -153.2, minZ: -255, maxZ: -205 });
    walls(m, -170, -164, 0, 2.6, -326, -323.5, 1, 1, 0xecf0f1); top(m, -170, -164, 2.6, -326, -323.5, 0xbdc3c7);
    add({ type: 'box', minX: -170, maxX: -164, minY: 0, maxY: 2.6, minZ: -326, maxZ: -323.5, label: 'contêiner' });
    const glow = new Merger();
    for (const [x, z] of [[F.x0 + 1, F.z0 + 1], [F.x1 - 1, F.z0 + 1], [F.x0 + 1, F.z1 - 1], [F.x1 - 1, F.z1 - 1]]) {
      m.add(new THREE.CylinderGeometry(0.15, 0.2, 15, 10), mat(x, 7.5, z), 0x7b8085);
      add({ type: 'frustum', x, z, y0: 0, y1: 15, r0: 0.2, r1: 0.15, label: 'torre de luz' });
      glow.add(new THREE.BoxGeometry(2.2, 0.9, 0.5), mat(x, 15.3, z, Math.atan2((F.x0 + F.x1) / 2 - x, (F.z0 + F.z1) / 2 - z)), 0xffffff);
      add({ type: 'sphere', x, y: 15.3, z, r: 1.15, label: 'refletor' });
      add({ type: 'box', minX: x - 0.05, maxX: x + 0.05, minY: 13.2, maxY: 14, minZ: z, maxZ: z + 1.2, label: 'bandeira' });
      m.add(new THREE.BoxGeometry(0.04, 0.8, 1.2), mat(x, 13.6, z + 0.6), 0x2e86c1); // bandeira
    }
    const gMat = new THREE.MeshLambertMaterial({ color: 0xdedede, emissive: 0xfff6dd, emissiveIntensity: 0 });
    scene.add(glow.mesh(gMat));
    // luz geral do campo à noite (para dar para treinar)
    const fieldLight = new THREE.Mesh(new THREE.PlaneGeometry(F.x1 - F.x0, F.z1 - F.z0), new THREE.MeshBasicMaterial({ map: U.glowTexture('rgba(255,250,230,.35)', 'rgba(255,250,230,.25)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    fieldLight.rotation.x = -Math.PI / 2; fieldLight.position.set((F.x0 + F.x1) / 2, 0.06, (F.z0 + F.z1) / 2);
    scene.add(fieldLight);
    TOD.on(() => { gMat.emissiveIntensity = TOD.pick(0, 0.9, 1.3); fieldLight.visible = TOD.mode !== 'day'; });

    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    return { course, start, field: F };
  }

  function pad(x, y, z, r, text, fg, bg, square) {
    const c = U.canvas(256, 256, (g) => {
      g.fillStyle = bg;
      if (square) g.fillRect(0, 0, 256, 256); else { g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = fg; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke();
      g.fillStyle = fg; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 130);
    });
    const geo = square ? new THREE.PlaneGeometry(r * 2, r * 2) : new THREE.CircleGeometry(r, 48);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z);
    return m;
  }

  window.Training = { build, AREA: F };
})();
