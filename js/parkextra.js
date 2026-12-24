/* Mais coisas para filmar no parque: ciclistas na trilha externa, um skatista na praça do coreto,
   pedalinhos no lago e placas com o mapa nas entradas. */
(function () {
  'use strict';
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });

  // pessoa simples (para a bicicleta e o skate): tronco, cabeça, braços e pernas
  function rider(shirt, pants, helmet) {
    const g = new THREE.Group();
    const skin = lam(0xe0b48a), sh = lam(shirt), pa = lam(pants);
    const torso = new THREE.Mesh(BOX, sh); torso.scale.set(0.38, 0.55, 0.22); torso.position.y = 1.2; g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin); head.position.y = 1.6; g.add(head);
    if (helmet) { const hm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam(helmet)); hm.position.y = 0.02; head.add(hm); }
    const legs = [], arms = [];
    for (const s of [-1, 1]) {
      const lp = new THREE.Group(); lp.position.set(s * 0.1, 0.93, 0); g.add(lp);
      const l = new THREE.Mesh(BOX, pa); l.scale.set(0.14, 0.85, 0.14); l.position.y = -0.42; lp.add(l); legs.push(lp);
      const ap = new THREE.Group(); ap.position.set(s * 0.25, 1.44, 0); g.add(ap);
      const a = new THREE.Mesh(BOX, sh); a.scale.set(0.1, 0.55, 0.1); a.position.y = -0.27; ap.add(a); arms.push(ap);
    }
    g.userData = { torso, head, legs, arms };
    return g;
  }
  function bike(color) {
    const g = new THREE.Group(), fr = lam(color), tire = lam(0x1a1a1a);
    for (const z of [-0.52, 0.52]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 18), tire); w.rotation.y = Math.PI / 2; w.position.set(0, 0.35, z); g.add(w); }
    const bar = (x0, y0, z0, x1, y1, z1, r) => {
      const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0), m = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.025, r || 0.025, L, 6), fr);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize()); g.add(m);
    };
    bar(0, 0.35, 0.52, 0, 0.9, 0.38); bar(0, 0.85, 0.4, 0, 0.82, -0.12); bar(0, 0.4, 0, 0, 0.82, -0.12); bar(0, 0.4, 0, 0, 0.85, 0.4);
    bar(0, 0.35, -0.52, 0, 0.4, 0); bar(0, 0.35, -0.52, 0, 0.82, -0.12);
    bar(-0.25, 0.92, 0.38, 0.25, 0.92, 0.38, 0.02);
    const seat = new THREE.Mesh(BOX, lam(0x111111)); seat.scale.set(0.12, 0.05, 0.25); seat.position.set(0, 0.88, -0.14); g.add(seat);
    return g;
  }
  // ponto ao longo de uma polilinha fechada
  function along(pts, cum, s) {
    const L = cum[cum.length - 1]; s = ((s % L) + L) % L;
    let k = 1; while (k < cum.length - 1 && cum[k] < s) k++;
    const a = pts[k - 1], b = pts[k % pts.length], t = (s - cum[k - 1]) / ((cum[k] - cum[k - 1]) || 1);
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, h: Math.atan2(b[0] - a[0], -(b[1] - a[1])) };
  }

  /* pedalinho: cisne branco ou barquinho colorido com cobertura; 2 pessoas pedalando (frente = +z) */
  function pedalBoat(kind, color, shirt) {
    const g = new THREE.Group(), white = lam(0xf4f4f0), body = kind === 'swan' ? white : lam(color);
    const hull = new THREE.Mesh(BOX, body); hull.scale.set(1.4, 0.55, 2.2); hull.position.y = 0.3; g.add(hull);
    const seat = new THREE.Mesh(BOX, lam(kind === 'swan' ? 0x2a7fd6 : 0xf4f4f0)); seat.scale.set(1.2, 0.35, 0.6); seat.position.set(0, 0.7, -0.2); g.add(seat);
    if (kind === 'swan') {
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.2, 8), white); neck.position.set(0, 1.05, 0.95); neck.rotation.x = -0.25; g.add(neck);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), white); head.position.set(0, 1.62, 1.08); g.add(head);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 6), lam(0xff8c1a)); beak.rotation.x = Math.PI / 2; beak.position.set(0, 1.6, 1.3); g.add(beak);
    } else {
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.55, 12, 1, false, 0, Math.PI), body); nose.position.set(0, 0.3, 1.1); nose.rotation.y = -Math.PI / 2; g.add(nose);
      const roof = new THREE.Mesh(BOX, lam(0xffffff)); roof.scale.set(1.5, 0.08, 1.6); roof.position.set(0, 1.95, -0.1); g.add(roof);
      for (const [x, z] of [[-0.62, 0.6], [0.62, 0.6], [-0.62, -0.8], [0.62, -0.8]]) { const p = new THREE.Mesh(BOX, lam(0xdddddd)); p.scale.set(0.05, 1.3, 0.05); p.position.set(x, 1.3, z); g.add(p); }
    }
    const legs = [];
    for (const s of [-0.3, 0.3]) { const p = rider(shirt, 0x34495e); p.scale.setScalar(0.85); p.position.set(s, 0.1, -0.2); p.userData.legs.forEach((l) => { l.rotation.x = -1.3; legs.push(l); }); g.add(p); }
    return { g, legs };
  }
  function buildPedalos(scene, dynamic, o) {
    const L = o.LAKE2, inL = o.inLake2, T = o.dock.T, Wk = o.dock.walk, slots = o.dock.slots;
    const nearDock = (x, z, m) => (x > T.x0 - m && x < T.x1 + m && z > T.z0 - m && z < T.z1 + m) || (x > Wk.x0 - m && x < Wk.x1 + m && z > Wk.z0 - m && z < Wk.z1 + m);
    const clearPath = (ax, az, bx, bz) => { for (let k = 1; k <= 14; k++) { const t = k / 14, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!inL(x, z, 0.88) || nearDock(x, z, 3.5)) return false; } return true; };
    const KINDS = [['swan', 0, 0xe74c3c], ['boat', 0xffcc00, 0x3498db], ['swan', 0, 0xffcc00], ['boat', 0xe74c3c, 0xffffff], ['swan', 0, 0x8e44ad], ['boat', 0x2a9df4, 0xff9500], ['boat', 0x34c759, 0xe74c3c], ['swan', 0, 0x16a085]];
    const approach = (s) => ({ x: s.x - 7, z: s.z });
    let boats = [];
    function pickTarget(b) {
      for (let k = 0; k < 30; k++) {
        const x = L.x + (Math.random() - 0.5) * 1.7 * L.rx, z = L.z + (Math.random() - 0.5) * 1.7 * L.rz;
        if (!inL(x, z, 0.78) || nearDock(x, z, 7) || !clearPath(b.x, b.z, x, z)) continue;
        if (boats.some((q) => q !== b && Math.hypot(q.tx - x, q.tz - z) < 9)) continue;
        b.tx = x; b.tz = z; b.stuck = 0; return;
      }
      b.tx = b.x; b.tz = b.z;
    }
    boats = KINDS.map(([kind, col, shirt], i) => {
      const m = pedalBoat(kind, col, shirt); scene.add(m.g);
      const b = Object.assign(m, { i, x: 0, z: 0, h: Math.PI / 2, v: 0, st: 'wander', tx: 0, tz: 0, t: 0, trip: 40 + Math.random() * 80, slot: null, stuck: 0, ph: Math.random() * 6,
        col: { type: 'box', label: 'pedalinho', minX: 0, maxX: 0, minY: 0, maxY: 1.9, minZ: 0, maxZ: 0 } });
      dynamic.push(b.col);
      return b;
    });
    // 3 começam nas vagas, os outros espalhados pelo lago
    boats.forEach((b, i) => {
      if (i < 3) { b.slot = slots[i]; b.st = 'dock'; b.x = b.slot.x; b.z = b.slot.z; b.t = 10 + i * 15; slots[i].busy = b; return; }
      for (let k = 0; k < 60; k++) {
        const x = L.x + (Math.random() - 0.5) * 1.6 * L.rx, z = L.z + (Math.random() - 0.5) * 1.6 * L.rz;
        if (inL(x, z, 0.75) && !nearDock(x, z, 6) && !boats.some((q) => q !== b && q.x && Math.hypot(q.x - x, q.z - z) < 10)) { b.x = x; b.z = z; break; }
      }
      b.h = Math.random() * 6.28; pickTarget(b);
    });
    const ease = (u) => u * u * (3 - 2 * u);
    function update(dt, time) {
      for (const b of boats) {
        let vWant = 0;
        if (b.st === 'dock') {
          b.t -= dt;
          if (b.t <= 0) { b.st = 'leave'; b.t = 0; b.from = { x: b.x, z: b.z }; }
        } else if (b.st === 'leave' || b.st === 'in') { // sai de ré da vaga / entra na vaga
          b.t += dt / 6;
          const u = ease(Math.min(1, b.t)), a = b.st === 'leave' ? b.from : b.from, c = b.st === 'leave' ? approach(b.slot) : b.slot;
          b.x = a.x + (c.x - a.x) * u; b.z = a.z + (c.z - a.z) * u;
          if (b.st === 'in') b.h = b.h0 + Sim.angDiff(Math.PI / 2, b.h0) * u;
          b.v = 0.6;
          if (b.t >= 1) {
            if (b.st === 'leave') { b.slot.busy = null; b.slot = null; b.st = 'wander'; b.trip = 50 + Math.random() * 90; pickTarget(b); }
            else { b.st = 'dock'; b.t = 20 + Math.random() * 40; b.h = Math.PI / 2; }
          }
        } else { // passeando ('wander') ou voltando para a vaga ('home')
          b.trip -= dt;
          if (b.st === 'wander' && b.trip <= 0) {
            const free = slots.filter((s) => !s.busy);
            if (free.length) { b.slot = free[Math.floor(Math.random() * free.length)]; b.slot.busy = b; b.st = 'home'; const ap = approach(b.slot); b.tx = ap.x; b.tz = ap.z; b.stuck = 0; }
            else b.trip = 20;
          }
          const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz);
          if (d < (b.st === 'home' ? 1.2 : 2.5)) {
            if (b.st === 'home') { b.st = 'in'; b.t = 0; b.from = { x: b.x, z: b.z }; b.h0 = b.h; continue; }
            pickTarget(b);
          }
          let hd = Math.atan2(dx, -dz);
          vWant = 1.1 * Math.max(0.25, Math.cos(Sim.angDiff(hd, b.h)));
          if (b.st === 'home' && d < 6) vWant *= 0.6;
          const fx = Math.sin(b.h), fz = -Math.cos(b.h);
          for (const q of boats) { // desvia de quem está na frente; o de número maior espera
            if (q === b) continue;
            const ex = q.x - b.x, ez = q.z - b.z, dd = Math.hypot(ex, ez);
            if (dd > 10 || dd < 1e-3) continue;
            const ahead = (ex * fx + ez * fz) / dd;
            if (ahead < 0.2) continue;
            const side = ex * fz - ez * fx > 0 ? 1 : -1; // > 0: o outro está à esquerda
            hd += side * (10 - dd) / 10 * 1.3;
            if (dd < 5 && ahead > 0.5 && (q.st !== 'wander' && q.st !== 'home' || b.i > q.i)) vWant = Math.min(vWant, 0.1);
          }
          b.h += Math.max(-0.45 * dt, Math.min(0.45 * dt, Sim.angDiff(hd, b.h)));
          b.v += (vWant - b.v) * Math.min(1, dt * 0.8);
          const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z - Math.cos(b.h) * b.v * dt;
          const crowd = boats.some((q) => q !== b && Math.hypot(q.x - nx, q.z - nz) < 3.2 && Math.hypot(q.x - nx, q.z - nz) < Math.hypot(q.x - b.x, q.z - b.z));
          if (inL(nx, nz, 0.92) && !nearDock(nx, nz, 1.8) && !crowd) { b.x = nx; b.z = nz; if (b.v > 0.15) b.stuck = 0; else b.stuck += dt; }
          else { b.v *= 0.5; b.stuck += dt; }
          if (b.stuck > 8) { b.stuck = 0; if (b.st === 'home') { b.slot.busy = null; b.slot = null; b.st = 'wander'; b.trip = 30; } pickTarget(b); }
        }
        b.ph += dt * (b.st === 'dock' ? 0 : 3.5);
        b.legs.forEach((l, k) => { l.rotation.x = -1.3 + Math.sin(b.ph + (k % 2) * Math.PI) * 0.35; });
        b.g.position.set(b.x, 0.02 + Math.sin(time * 1.4 + b.i) * 0.04, b.z); b.g.rotation.y = -b.h + Math.PI;
        const c = Math.abs(Math.cos(b.h)), s = Math.abs(Math.sin(b.h)), ex = 0.75 * c + 1.25 * s, ez = 0.75 * s + 1.25 * c;
        Object.assign(b.col, { minX: b.x - ex, maxX: b.x + ex, minZ: b.z - ez, maxZ: b.z + ez }); Sim.addBounds(b.col);
      }
    }
    return { update, boats };
  }

  function build(scene, add, dynamic, o) {
    const { trail, LAKE, LAKE2, GAZ, entries, AREA, CA, PG } = o;
    const cum = [0]; for (let k = 1; k <= trail.length; k++) { const a = trail[k - 1], b = trail[k % trail.length]; cum.push(cum[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const LEN = cum[cum.length - 1];

    /* ciclistas: o de camisa amarela é o alvo do ActiveTrack */
    const CY = [[0xffd60a, 0x222222, 0xffffff, 0x1e6bd6, 5.6, 1], [0x2ecc71, 0x333344, 0x222222, 0xd62e2e, 4.8, 1], [0xff6b9a, 0x2b2b2b, 0xff6b9a, 0xeeeeee, 4.2, -1]];
    const cyclists = CY.map(([sh, pa, hm, bc, v, dir], i) => {
      const g = new THREE.Group(), b = bike(bc), r = rider(sh, pa, hm);
      r.position.set(0, -0.05, -0.05); r.userData.torso.rotation.x = 0.45; r.userData.torso.position.z = 0.12; r.userData.head.position.set(0, 1.5, 0.3);
      r.userData.arms.forEach((a) => { a.rotation.x = -0.9; a.position.z = 0.12; });
      g.add(b, r); scene.add(g);
      const c = { g, r, s: i * LEN / 3, v, dir, x: 0, z: 0, h: 0, col: { type: 'sphere', x: 0, y: 1, z: 0, r: 0.75, label: 'ciclista' } };
      dynamic.push(c.col);
      return c;
    });

    /* skatista: dá voltas na praça do coreto, com um empurrão de vez em quando */
    const sk = { g: new THREE.Group(), a: 0, r: 15, x: 0, z: 0, h: 0, col: { type: 'sphere', x: 0, y: 1, z: 0, r: 0.6, label: 'skatista' } };
    { const board = new THREE.Mesh(BOX, lam(0x7a3cff)); board.scale.set(0.22, 0.03, 0.8); board.position.y = 0.1; sk.g.add(board);
      for (const z of [-0.28, 0.28]) { const w = new THREE.Mesh(BOX, lam(0xeeeeee)); w.scale.set(0.24, 0.06, 0.06); w.position.set(0, 0.04, z); sk.g.add(w); }
      sk.r3 = rider(0x00b4d8, 0x2a3a5a, 0x222222); sk.r3.position.y = 0.12; sk.r3.rotation.y = Math.PI / 2; sk.g.add(sk.r3);
      sk.r3.userData.arms.forEach((a, k) => { a.rotation.z = (k ? -1 : 1) * 0.9; }); }
    scene.add(sk.g); dynamic.push(sk.col);

    /* pedalinhos no lago novo: passeiam devagar, desviam uns dos outros e do cais, e voltam para as vagas */
    const pedal = buildPedalos(scene, dynamic, o);

    /* placas com o mapa do parque nas 3 entradas */
    const mapTex = new THREE.CanvasTexture(U.canvas(512, 384, (g, W, H) => {
      g.fillStyle = '#1f4d2b'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText('PARQUE MUNICIPAL', W / 2, 38);
      const mx = (x) => 30 + (x - AREA.x0) / (AREA.x1 - AREA.x0) * (W - 60), mz = (z) => 60 + (z - AREA.z0) / (AREA.z1 - AREA.z0) * (H - 80);
      g.fillStyle = '#6fbf5f'; g.fillRect(mx(AREA.x0), mz(AREA.z0), mx(AREA.x1) - mx(AREA.x0), mz(AREA.z1) - mz(AREA.z0));
      g.strokeStyle = '#c9a66b'; g.lineWidth = 5; g.beginPath(); trail.forEach(([x, z], k) => (k ? g.lineTo(mx(x), mz(z)) : g.moveTo(mx(x), mz(z)))); g.closePath(); g.stroke();
      g.fillStyle = '#3a8fd6';
      for (const L of [LAKE, LAKE2]) { g.beginPath(); g.ellipse(mx(L.x), mz(L.z), L.rx / (AREA.x1 - AREA.x0) * (W - 60), L.rz / (AREA.z1 - AREA.z0) * (H - 80), 0, 0, Math.PI * 2); g.fill(); }
      const pin = (x, z, t, c) => { g.fillStyle = c; g.beginPath(); g.arc(mx(x), mz(z), 7, 0, Math.PI * 2); g.fill(); g.fillStyle = '#102010'; g.font = 'bold 15px sans-serif'; g.fillText(t, mx(x), mz(z) - 11); };
      pin(GAZ.x, GAZ.z, 'Coreto', '#ffcc00'); pin(CA.x, CA.z, 'Castelo', '#b06030'); pin(PG.x, PG.z, 'Parquinho', '#ff6b9a'); pin(LAKE.x, LAKE.z, 'Lago', '#ffffff'); pin(LAKE2.x, LAKE2.z, 'Pedalinhos', '#ffffff'); pin(o.SK.x, o.SK.z, 'Skate', '#ff9500');
      g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText('Ciclovia na trilha externa · Pedalinhos no lago novo · Drones: voe longe das pessoas', W / 2, H - 6);
    }));
    const signMat = new THREE.MeshLambertMaterial({ map: mapTex }), post = lam(0x5a4030), back = lam(0x3a2a1c);
    entries.slice(0, 3).forEach((e) => {
      const [a, b] = [e[0], e[1]], h = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
      const x = a[0] + fx * 6 + rx * 3.2, z = a[1] + fz * 6 + rz * 3.2; // ao lado do caminho, já dentro do parque
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -h + Math.PI;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), signMat); board.position.set(0, 1.9, -0.04); board.rotation.y = Math.PI; g.add(board);
      const bk = new THREE.Mesh(BOX, back); bk.scale.set(2.5, 1.9, 0.06); bk.position.y = 1.9; g.add(bk);
      for (const s of [-1.1, 1.1]) { const p = new THREE.Mesh(BOX, post); p.scale.set(0.12, 2.9, 0.12); p.position.set(s, 1.45, 0); g.add(p); }
      scene.add(g);
      add({ type: 'box', minX: x - 1.3, maxX: x + 1.3, minY: 0, maxY: 2.9, minZ: z - 1.3, maxZ: z + 1.3, label: 'placa do parque' });
    });

    let t = 0;
    function update(dt) {
      t += dt;
      for (const c of cyclists) {
        c.s += c.dir * c.v * dt;
        const p = along(trail, cum, c.s), q = along(trail, cum, c.s + c.dir * 2);
        c.x = p.x + Math.cos(p.h) * 0.6 * c.dir; c.z = p.z + Math.sin(p.h) * 0.6 * c.dir; // mão direita da trilha
        c.h = Math.atan2(q.x - p.x, -(q.z - p.z));
        c.g.position.set(c.x, 0.04, c.z); c.g.rotation.y = -c.h + Math.PI;
        const ph = c.s * 2.2;
        c.r.userData.legs.forEach((l, k) => { l.rotation.x = -0.9 + Math.sin(ph + k * Math.PI) * 0.45; });
        c.col.x = c.x; c.col.z = c.z;
      }
      sk.a += dt * 3.6 / sk.r; // 3,6 m/s
      const push = (t % 4) < 0.7;
      sk.x = GAZ.x + Math.cos(sk.a) * sk.r; sk.z = GAZ.z + Math.sin(sk.a) * sk.r; sk.h = Math.atan2(-Math.sin(sk.a), Math.cos(sk.a));
      sk.g.position.set(sk.x, 0.04, sk.z); sk.g.rotation.y = -sk.h + Math.PI;
      sk.r3.userData.legs[0].rotation.x = push ? Math.sin(t * 9) * 0.6 : 0;
      sk.col.x = sk.x; sk.col.z = sk.z;
      pedal.update(dt, t);
    }
    const targets = {
      cyclist: () => ({ x: cyclists[0].x, y: 1.2, z: cyclists[0].z, label: 'Ciclista (camisa amarela)' }),
      skater: () => ({ x: sk.x, y: 1.0, z: sk.z, label: 'Skatista' }),
      castle: () => ({ x: CA.x, y: 6, z: CA.z, label: 'Castelinho' }),
      playground: () => ({ x: PG.x, y: 1, z: PG.z, label: 'Parquinho' }),
    };
    return { update, targets, pedal };
  }
  window.ParkExtra = { build };
})();
