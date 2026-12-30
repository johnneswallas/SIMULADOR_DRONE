/* Pista de skate do parque: piso de concreto com bowl (piscina sobre um deque elevado), par de quarter pipes,
   funbox com rampas, corrimão baixo e escadinha com corrimão. Colisão em tudo (o drone voa dentro do bowl e
   rente às rampas; as curvas viram degraus finos de caixa). 4 skatistas: 2 se revezam no bowl com aéreos,
   1 vai e volta nos quarter pipes e 1 anda na funbox e desliza no corrimão. Gente olhando sentada na borda. */
(function () {
  'use strict';
  const { Merger, mat } = U;
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const CONC = 0xa19f99, BOWL = 0x90a3ab, METAL = 0x8a9096, DARK = 0x6d6a64;

  // perfil de transição (quarto de círculo de raio R): altura a s metros do pé da rampa e o inverso
  const prof = (R, s) => R - Math.sqrt(Math.max(0, R * R - s * s));
  const profS = (R, y) => Math.sqrt(Math.max(0, R * R - (R - y) * (R - y)));

  function build(scene, add, dynamic, mapItems, SK) {
    const m = new Merger(), bowlM = new Merger();
    const X = (lx) => SK.x + lx, Z = (lz) => SK.z + lz;
    const box = (x0, x1, y0, y1, z0, z1, label) => add({ type: 'box', minX: X(x0), maxX: X(x1), minY: y0, maxY: y1, minZ: Z(z0), maxZ: Z(z1), label });
    const PW = 25, PD = 17; // meio piso

    /* ---------- piso ---------- */
    m.quad([X(-PW), 0.04, Z(PD)], [X(PW), 0.04, Z(PD)], [X(PW), 0.04, Z(-PD)], [X(-PW), 0.04, Z(-PD)], null, CONC);
    for (let k = -PW + 5; k < PW; k += 5) m.add(BOX, mat(X(k), 0.045, SK.z, 0, 0.04, 0.005, PD * 2), 0xa8a6a0); // juntas
    mapItems.areas.push({ minX: X(-PW), maxX: X(PW), minZ: Z(-PD), maxZ: Z(PD), color: 'rgba(190,190,185,.9)' });

    /* ---------- bowl: piscina de cantos redondos dentro de um deque de 2,6 m ---------- */
    const B = { x: -12, z: 0, hw: 4, hd: 2.5, R: 2.6 };  // fundo plano 8 × 5 m; transição de raio 2,6 m até a vertical
    const DK = 2;                                       // largura do deque em volta
    const CX0 = B.x - B.hw - B.R, CX1 = B.x + B.hw + B.R, CZ0 = B.z - B.hd - B.R, CZ1 = B.z + B.hd + B.R; // contorno da borda (coping)
    const OX0 = CX0 - DK, OX1 = CX1 + DK, OZ0 = CZ0 - DK, OZ1 = CZ1 + DK;
    // contorno do bowl a s metros do fundo (retângulo de cantos redondos): mesmos pontos para todo s
    const NC = 7;
    const ring = (s) => {
      const pts = [], C = [[B.hw, B.hd, 0], [-B.hw, B.hd, Math.PI / 2], [-B.hw, -B.hd, Math.PI], [B.hw, -B.hd, Math.PI * 1.5]];
      C.forEach(([cx, cz, a0]) => { for (let k = 0; k <= NC; k++) { const a = a0 + k / NC * Math.PI / 2; pts.push([B.x + cx + Math.cos(a) * s, B.z + cz + Math.sin(a) * s]); } });
      return pts;
    };
    const NS = 12, rings = [];
    for (let k = 0; k <= NS; k++) { const s = B.R * Math.sin(k / NS * Math.PI / 2); rings.push({ s, y: prof(B.R, s), pts: ring(s) }); }
    for (let k = 0; k < NS; k++) {
      const a = rings[k], b = rings[k + 1], n = a.pts.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        bowlM.quad([X(a.pts[i][0]), a.y + 0.05, Z(a.pts[i][1])], [X(a.pts[j][0]), a.y + 0.05, Z(a.pts[j][1])], [X(b.pts[j][0]), b.y + 0.05, Z(b.pts[j][1])], [X(b.pts[i][0]), b.y + 0.05, Z(b.pts[i][1])], null, BOWL);
      }
    }
    bowlM.quad([X(B.x - B.hw), 0.06, Z(B.z + B.hd)], [X(B.x + B.hw), 0.06, Z(B.z + B.hd)], [X(B.x + B.hw), 0.06, Z(B.z - B.hd)], [X(B.x - B.hw), 0.06, Z(B.z - B.hd)], null, BOWL);
    bowlM.add(new THREE.CircleGeometry(0.25, 12), mat(X(B.x), 0.07, Z(B.z), 0, 1, 1, 1, -Math.PI / 2), 0x555555); // ralo
    // borda de metal (coping) e topo do deque
    const top = rings[NS].pts, H = B.R + 0.05;
    for (let i = 0; i < top.length; i++) {
      const a = top[i], b = top[(i + 1) % top.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-3) continue;
      m.add(new THREE.CylinderGeometry(0.06, 0.06, L + 0.02, 6), mat(X((a[0] + b[0]) / 2), H, Z((a[1] + b[1]) / 2), -Math.atan2(b[1] - a[1], b[0] - a[0]), 1, 1, 1, 0, Math.PI / 2), METAL);
    }
    const deckTop = (x0, x1, z0, z1) => m.quad([X(x0), H, Z(z1)], [X(x1), H, Z(z1)], [X(x1), H, Z(z0)], [X(x0), H, Z(z0)], null, CONC);
    deckTop(OX0, OX1, OZ0, CZ0); deckTop(OX0, OX1, CZ1, OZ1); deckTop(OX0, CX0, CZ0, CZ1); deckTop(CX1, OX1, CZ0, CZ1);
    // cantos do deque: entre o arco do coping e o canto quadrado
    [[CX1, CZ1, 0], [CX0, CZ1, 1], [CX0, CZ0, 2], [CX1, CZ0, 3]].forEach(([qx, qz, c]) => {
      for (let k = 0; k < NC; k++) {
        const a = top[c * (NC + 1) + k], b = top[c * (NC + 1) + k + 1];
        m.triangle([X(qx), H, Z(qz)], [X(b[0]), H, Z(b[1])], [X(a[0]), H, Z(a[1])], CONC);
      }
    });
    // paredes de fora do deque
    m.quad([X(OX0), 0, Z(OZ1)], [X(OX1), 0, Z(OZ1)], [X(OX1), H, Z(OZ1)], [X(OX0), H, Z(OZ1)], null, DARK);
    m.quad([X(OX1), 0, Z(OZ0)], [X(OX0), 0, Z(OZ0)], [X(OX0), H, Z(OZ0)], [X(OX1), H, Z(OZ0)], null, DARK);
    m.quad([X(OX1), 0, Z(OZ1)], [X(OX1), 0, Z(OZ0)], [X(OX1), H, Z(OZ0)], [X(OX1), H, Z(OZ1)], null, DARK);
    m.quad([X(OX0), 0, Z(OZ0)], [X(OX0), 0, Z(OZ1)], [X(OX0), H, Z(OZ1)], [X(OX0), H, Z(OZ0)], null, DARK);
    // colisão: deque em 4 caixas; transição em degraus finos (lados retos = uma caixa por degrau; cantos = grade)
    box(OX0, OX1, 0, H, OZ0, CZ0, 'bowl'); box(OX0, OX1, 0, H, CZ1, OZ1, 'bowl');
    box(OX0, CX0, 0, H, CZ0, CZ1, 'bowl'); box(CX1, OX1, 0, H, CZ0, CZ1, 'bowl');
    const NY = 12;
    for (let j = 1; j <= NY; j++) {
      const ya = (j - 1) / NY * B.R, yb = j / NY * B.R, sa = profS(B.R, ya), sb = profS(B.R, yb), y = (ya + yb) / 2;
      box(B.x + B.hw + sa, B.x + B.hw + sb, 0, y, B.z - B.hd, B.z + B.hd, 'bowl');
      box(B.x - B.hw - sb, B.x - B.hw - sa, 0, y, B.z - B.hd, B.z + B.hd, 'bowl');
      box(B.x - B.hw, B.x + B.hw, 0, y, B.z + B.hd + sa, B.z + B.hd + sb, 'bowl');
      box(B.x - B.hw, B.x + B.hw, 0, y, B.z - B.hd - sb, B.z - B.hd - sa, 'bowl');
    }
    const CELL = 0.35;
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      for (let i = 0; i < Math.ceil(B.R / CELL); i++) for (let k = 0; k < Math.ceil(B.R / CELL); k++) {
        const s = Math.hypot((i + 0.5) * CELL, (k + 0.5) * CELL), y = s >= B.R ? B.R : prof(B.R, s);
        if (y < 0.06) continue;
        const ax = B.x + sx * (B.hw + i * CELL), bx = B.x + sx * (B.hw + Math.min(B.R, (i + 1) * CELL)), az = B.z + sz * (B.hd + k * CELL), bz = B.z + sz * (B.hd + Math.min(B.R, (k + 1) * CELL));
        box(Math.min(ax, bx), Math.max(ax, bx), 0, s >= B.R ? H : y, Math.min(az, bz), Math.max(az, bz), 'bowl');
      }
    }
    // escada até o deque (lado leste) com corrimão
    const stepN = 6, stepD = 0.5;
    for (let k = 0; k < stepN; k++) {
      const x0 = OX1 + (stepN - 1 - k) * stepD, y = (k + 1) * H / stepN;
      m.add(BOX, mat(X(x0 + stepD / 2), y / 2, Z(OZ1 - 2), 0, stepD, y, 2.4), CONC);
      box(x0, x0 + stepD, 0, y, OZ1 - 3.2, OZ1 - 0.8, 'escada do bowl');
    }
    for (const dz of [-3.25, -0.75]) {
      m.add(new THREE.CylinderGeometry(0.04, 0.04, Math.hypot(stepN * stepD, H), 6), mat(X(OX1 + stepN * stepD / 2), H / 2 + 0.9, Z(OZ1 + dz), 0, 1, 1, 1, 0, Math.atan2(stepN * stepD, H)), METAL);
      add({ type: 'seg', ax: X(OX1), ay: H + 0.9, az: Z(OZ1 + dz), bx: X(OX1 + stepN * stepD), by: 0.9, bz: Z(OZ1 + dz), r: 0.05, label: 'corrimão' });
    }
    mapItems.boxes.push({ minX: X(OX0), maxX: X(OX1), minZ: Z(OZ0), maxZ: Z(OZ1) });

    /* ---------- par de quarter pipes frente a frente (ao longo de x, no lado norte) ---------- */
    const Q = { z0: -15.5, z1: -9.5, R: 2.2, H: 1.8, deck: 1.3, a: 3, b: 19 }; // a/b = pé das rampas (vão plano entre elas)
    const QS = profS(Q.R, Q.H);
    function quarter(foot, dir) { // dir = +1: rampa sobe para +x
      const pts = [];
      for (let k = 0; k <= 10; k++) { const s = QS * k / 10; pts.push([foot + dir * s, prof(Q.R, s)]); }
      const back = foot + dir * (QS + Q.deck);
      for (let k = 0; k < 10; k++) {
        const [xa, ya] = pts[k], [xb, yb] = pts[k + 1];
        const q = [[X(xa), ya + 0.04, Z(Q.z1)], [X(xb), yb + 0.04, Z(Q.z1)], [X(xb), yb + 0.04, Z(Q.z0)], [X(xa), ya + 0.04, Z(Q.z0)]];
        if (dir > 0) bowlM.quad(q[0], q[1], q[2], q[3], null, BOWL); else bowlM.quad(q[3], q[2], q[1], q[0], null, BOWL);
        for (const zz of [Q.z0, Q.z1]) { m.triangle([X(xa), 0, Z(zz)], [X(xb), 0, Z(zz)], [X(xb), yb, Z(zz)], DARK); m.triangle([X(xa), 0, Z(zz)], [X(xb), yb, Z(zz)], [X(xa), ya, Z(zz)], DARK); }
      }
      const xc = foot + dir * QS, x0 = Math.min(xc, back), x1 = Math.max(xc, back);
      m.add(BOX, mat(X((x0 + x1) / 2), Q.H / 2, Z((Q.z0 + Q.z1) / 2), 0, x1 - x0, Q.H, Q.z1 - Q.z0), CONC);
      m.add(new THREE.CylinderGeometry(0.06, 0.06, Q.z1 - Q.z0, 6), mat(X(xc), Q.H + 0.02, Z((Q.z0 + Q.z1) / 2), 0, 1, 1, 1, Math.PI / 2), METAL);
      box(x0, x1, 0, Q.H, Q.z0, Q.z1, 'quarter pipe');
      for (let j = 1; j <= 9; j++) {
        const ya = (j - 1) / 9 * Q.H, yb = j / 9 * Q.H, sa = profS(Q.R, ya), sb = profS(Q.R, yb);
        const p0 = foot + dir * sa, p1 = foot + dir * sb;
        box(Math.min(p0, p1), Math.max(p0, p1), 0, (ya + yb) / 2, Q.z0, Q.z1, 'quarter pipe');
      }
      mapItems.boxes.push({ minX: X(Math.min(foot, back)), maxX: X(Math.max(foot, back)), minZ: Z(Q.z0), maxZ: Z(Q.z1) });
    }
    quarter(Q.a, -1); quarter(Q.b, 1);

    /* ---------- funbox (rampa, mesa, rampa) e corrimão baixo (lado sul) ---------- */
    const FB = { z0: 5.5, z1: 9.5, x: [6, 9, 13, 16], h: 0.9 }; // pé, topo, topo, pé
    const fbY = (x) => (x <= FB.x[0] || x >= FB.x[3] ? 0 : x < FB.x[1] ? FB.h * (x - FB.x[0]) / (FB.x[1] - FB.x[0]) : x <= FB.x[2] ? FB.h : FB.h * (FB.x[3] - x) / (FB.x[3] - FB.x[2]));
    { const xs = FB.x;
      const sl = (xa, xb, ya, yb) => { m.quad([X(xa), ya + 0.03, Z(FB.z1)], [X(xb), yb + 0.03, Z(FB.z1)], [X(xb), yb + 0.03, Z(FB.z0)], [X(xa), ya + 0.03, Z(FB.z0)], null, BOWL);
        for (const zz of [FB.z0, FB.z1]) m.quad([X(xa), 0, Z(zz)], [X(xb), 0, Z(zz)], [X(xb), yb, Z(zz)], [X(xa), ya, Z(zz)], null, DARK); };
      sl(xs[0], xs[1], 0, FB.h); sl(xs[1], xs[2], FB.h, FB.h); sl(xs[2], xs[3], FB.h, 0);
      m.quad([X(xs[1]), FB.h, Z(FB.z1)], [X(xs[1]), FB.h, Z(FB.z0)], [X(xs[1]), 0, Z(FB.z0)], [X(xs[1]), 0, Z(FB.z1)], null, DARK);
      box(xs[1], xs[2], 0, FB.h, FB.z0, FB.z1, 'funbox');
      for (let j = 0; j < 5; j++) { // rampas em degraus finos
        const f0 = j / 5, f1 = (j + 1) / 5, y = FB.h * (j + 0.5) / 5;
        box(xs[0] + (xs[1] - xs[0]) * f0, xs[0] + (xs[1] - xs[0]) * f1, 0, y, FB.z0, FB.z1, 'funbox');
        box(xs[3] - (xs[3] - xs[2]) * f1, xs[3] - (xs[3] - xs[2]) * f0, 0, y, FB.z0, FB.z1, 'funbox');
      }
      mapItems.boxes.push({ minX: X(xs[0]), maxX: X(xs[3]), minZ: Z(FB.z0), maxZ: Z(FB.z1) });
    }
    const RL = { z: 13, x0: 4.5, x1: 15, y: 0.5 };
    m.add(new THREE.CylinderGeometry(0.04, 0.04, RL.x1 - RL.x0, 8), mat(X((RL.x0 + RL.x1) / 2), RL.y, Z(RL.z), 0, 1, 1, 1, 0, Math.PI / 2), METAL);
    for (const x of [RL.x0 + 0.4, (RL.x0 + RL.x1) / 2, RL.x1 - 0.4]) { m.add(BOX, mat(X(x), RL.y / 2, Z(RL.z), 0, 0.06, RL.y, 0.06), METAL); }
    add({ type: 'seg', ax: X(RL.x0), ay: RL.y, az: Z(RL.z), bx: X(RL.x1), by: RL.y, bz: Z(RL.z), r: 0.05, label: 'corrimão' });
    for (const x of [RL.x0 + 0.4, (RL.x0 + RL.x1) / 2, RL.x1 - 0.4]) add({ type: 'seg', ax: X(x), ay: 0, az: Z(RL.z), bx: X(x), by: RL.y, bz: Z(RL.z), r: 0.04, label: 'corrimão' });
    // escadinha de 3 degraus com corrimão no meio (canto sudeste)
    { const x0 = 19, z0 = -6, z1 = 1, sd = 0.9, sh = 0.3;
      for (let k = 0; k < 3; k++) { const y = (k + 1) * sh, xa = x0 + k * sd; m.add(BOX, mat(X(xa + (3 - k) * sd / 2), y / 2, Z((z0 + z1) / 2), 0, (3 - k) * sd, y, z1 - z0), CONC); box(xa, x0 + 3 * sd, 0, y, z0, z1, 'escadinha'); }
      m.add(BOX, mat(X(x0 + 3 * sd + 1.2), 0.45, Z((z0 + z1) / 2), 0, 2.4, 0.9, z1 - z0), CONC); box(x0 + 3 * sd, x0 + 3 * sd + 2.4, 0, 0.9, z0, z1, 'escadinha');
      const L = Math.hypot(3 * sd, 0.9);
      m.add(new THREE.CylinderGeometry(0.035, 0.035, L, 6), mat(X(x0 + 1.5 * sd), 0.45 + 0.85, Z((z0 + z1) / 2), 0, 1, 1, 1, 0, -Math.atan2(3 * sd, 0.9)), METAL);
      add({ type: 'seg', ax: X(x0), ay: 0.85, az: Z((z0 + z1) / 2), bx: X(x0 + 3 * sd), by: 1.75, bz: Z((z0 + z1) / 2), r: 0.05, label: 'corrimão' });
      mapItems.boxes.push({ minX: X(x0), maxX: X(x0 + 3 * sd + 2.4), minZ: Z(z0), maxZ: Z(z1) }); }

    /* ---------- bancos e gente olhando ---------- */
    const walkers = [];
    for (const lx of [-20, -14, -8, 8, 14]) City.bench(m, add, X(lx), Z(PD - 1.2), 0, true);   // lado sul, olhando para o norte
    // sentados na borda do bowl (pernas para dentro) e em pé perto dos quarter pipes e da funbox
    [[-14.5, CZ0 - 0.55, Math.PI], [-9.5, CZ0 - 0.55, Math.PI], [-12, CZ1 + 0.55, 0]].forEach(([lx, lz, h]) => walkers.push({ kind: 'fixed', cur: { x: X(lx), z: Z(lz), y: H, h, pose: 'sit' } }));
    [[11, -7.4, 0], [13, -7.6, 0], [2, 3, Math.PI / 2], [-20, PD - 2.6, 0], [8, PD - 2.6, 0.3]].forEach(([lx, lz, h], k) => walkers.push({ kind: 'fixed', kid: k === 2, cur: { x: X(lx), z: Z(lz), y: 0.04, h, pose: 'stand' } }));
    walkers.push({ kind: 'wander', area: { x0: X(-2), x1: X(5), z0: Z(-6), z1: Z(2) } }, { kind: 'wander', area: { x0: X(-2), x1: X(5), z0: Z(-6), z1: Z(2) }, kid: true });

    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(bowlM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    /* ---------- skatistas ---------- */
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
    function skater(shirt, pants, deckCol) {
      const g = new THREE.Group(), tilt = new THREE.Group(), spin = new THREE.Group();
      g.add(tilt); tilt.add(spin);
      const board = new THREE.Mesh(BOX, lam(deckCol)); board.scale.set(0.8, 0.03, 0.22); board.position.y = 0.1; spin.add(board);
      for (const x of [-0.28, 0.28]) { const w = new THREE.Mesh(BOX, lam(0xeeeeee)); w.scale.set(0.06, 0.06, 0.24); w.position.set(x, 0.04, 0); spin.add(w); }
      const r = ParkExtra.rider(shirt, pants); r.position.y = 0.12; spin.add(r);           // de lado na prancha (olha para +z)
      r.userData.arms.forEach((a, k) => { a.rotation.z = (k ? -1 : 1) * 0.9; });
      r.userData.legs.forEach((l, k) => { l.rotation.z = (k ? 1 : -1) * 0.12; });
      scene.add(g);
      const col = { type: 'sphere', x: 0, y: -50, z: 0, r: 0.6, label: 'skatista' };
      dynamic.push(col);
      return { g, tilt, spin, r, col, x: 0, y: 0, z: 0 };
    }
    // pista 1D ao longo de x: plano de meia largura F, transição de raio R até o ângulo fMax, depois aéreo reto para cima
    function track(F, R, fMax, cx) {
      const arc = R * fMax, top = F + arc;
      return { top, at(sg) {
        const a = Math.abs(sg), sn = sg < 0 ? -1 : 1;
        if (a <= F) return { x: cx + sg, y: 0, ang: 0 };
        if (a <= top) { const f = (a - F) / R; return { x: cx + sn * (F + R * Math.sin(f)), y: R * (1 - Math.cos(f)), ang: sn * f }; }
        const ex = F + R * Math.sin(fMax), ey = R * (1 - Math.cos(fMax)), up = a - top;
        return { x: cx + sn * (ex - 0.15 * Math.min(1, up)), y: ey + up, ang: sn * fMax, air: up };
      } };
    }
    const place = (s, x, y, z, yaw, ang, spinA, crouch) => {
      s.g.position.set(X(x), y + 0.05, Z(z)); s.g.rotation.set(0, yaw, 0); s.tilt.rotation.z = ang; s.spin.rotation.y = spinA;
      const legs = s.r.userData.legs; legs.forEach((l) => { l.rotation.x = -crouch; }); s.r.position.y = 0.12 - crouch * 0.18;
      s.x = X(x); s.y = y; s.z = Z(z);
      const up = [-Math.sin(ang), Math.cos(ang)]; // centro do corpo, ~1 m acima da prancha
      Object.assign(s.col, { x: X(x) + up[0] * 0.9 * Math.cos(yaw), y: y + 0.1 + up[1] * 0.9, z: Z(z) - up[0] * 0.9 * Math.sin(yaw) }); Sim.addBounds(s.col);
    };
    // dois no bowl, revezando: um anda 4 aéreos e para no deque do seu lado; o outro desce
    const bowlT = track(B.hw, B.R, Math.PI / 2, B.x), AIR = 1.3, AMP = bowlT.top + AIR, W = 0.6;
    const bowlers = [skater(0xff5a36, 0x2b2b2b, 0x1e88e5), skater(0x00b4d8, 0x2a3a5a, 0x7a3cff)];
    bowlers.forEach((s, i) => { s.side = i ? -1 : 1; s.ride = i === 0; s.ph = 0; s.airs = 0; s.spinBase = 0; s.lastAir = false; });
    let bowlWait = 0;
    // quarter pipes
    const qpT = track((Q.b - Q.a) / 2, Q.R, Math.acos((Q.R - Q.H) / Q.R), (Q.a + Q.b) / 2), qp = skater(0xffd60a, 0x3b3b3b, 0xe53935);
    qp.ph = 0; qp.spinBase = 0; qp.lastAir = false;
    const QAMP = qpT.top + 1.1, QW = 5.2 / QAMP;
    // funbox e corrimão: volta em estádio (ida pela funbox em z = 7,5, volta deslizando no corrimão em z = 13)
    const st = skater(0x34c759, 0x1c1c1c, 0xffb300);
    const SR = (RL.z - 7.5) / 2, SX0 = 2, SX1 = 19, SLEN = 2 * (SX1 - SX0) + 2 * Math.PI * SR;
    let stS = 0;
    function streetAt(s) {
      s = ((s % SLEN) + SLEN) % SLEN;
      const Lr = SX1 - SX0;
      if (s < Lr) { const x = SX0 + s; return { x, z: 7.5, y: fbY(x), yaw: 0, ang: x > FB.x[0] && x < FB.x[1] ? Math.atan2(FB.h, FB.x[1] - FB.x[0]) : x > FB.x[2] && x < FB.x[3] ? -Math.atan2(FB.h, FB.x[3] - FB.x[2]) : 0 }; }
      s -= Lr;
      if (s < Math.PI * SR) { const a = s / SR; return { x: SX1 + Math.sin(a) * SR, z: 7.5 + SR - Math.cos(a) * SR, y: 0, yaw: -a, ang: 0 }; }
      s -= Math.PI * SR;
      if (s < Lr) {
        const x = SX1 - s; let y = 0, grind = false;
        if (x <= RL.x1 + 1.6 && x > RL.x1) { const f = (RL.x1 + 1.6 - x) / 1.6; y = Math.sin(f * Math.PI / 2) * (RL.y + 0.25) + f * f * 0; } // ollie para o corrimão
        else if (x <= RL.x1 && x >= RL.x0) { y = RL.y + 0.02; grind = true; }
        else if (x < RL.x0 && x > RL.x0 - 1.4) { const f = (RL.x0 - x) / 1.4; y = (RL.y + 0.02) * (1 - f) + Math.sin(f * Math.PI) * 0.3; }
        return { x, z: RL.z, y, yaw: Math.PI, ang: 0, grind, pop: x <= RL.x1 + 1.6 && x > RL.x1 };
      }
      s -= Lr;
      const a = s / SR; return { x: SX0 - Math.sin(a) * SR, z: RL.z - SR + Math.cos(a) * SR, y: 0, yaw: Math.PI - a, ang: 0 };
    }

    let time = 0;
    function update(dt) {
      time += dt;
      // ---- bowl
      bowlers.forEach((s) => {
        if (!s.ride) { // em pé no deque do seu lado, esperando a vez
          place(s, B.x + s.side * (B.hw + B.R + 0.9), H, B.z + 0.6 * s.side, s.side > 0 ? Math.PI : 0, 0, Math.PI / 2, 0.05);
          return;
        }
        s.ph += W * dt;
        const sg = AMP * Math.sin(s.ph), p = bowlT.at(sg), inAir = p.air != null;
        if (inAir && !s.lastAir) s.airStart = s.ph;
        if (!inAir && s.lastAir) { s.airs++; s.spinBase += Math.PI; }
        s.lastAir = inAir;
        let spinA = s.spinBase;
        if (inAir) { const half = Math.asin(bowlT.top / AMP), u = Math.min(1, (s.ph - s.airStart) / Math.max(0.1, (Math.PI - 2 * half) / 1)); spinA += Math.PI * Math.min(1, u * 1.15); }
        place(s, p.x, p.y, B.z, 0, p.ang, spinA, inAir ? 0.6 : Math.abs(p.ang) > 0.2 ? 0.45 : 0.25);
        // depois de 4 aéreos, para no deque do lado dele quando chega no alto daquele lado
        if (s.airs >= 4 && Math.sign(sg) === s.side && Math.abs(sg) > AMP - 0.05) {
          s.ride = false; s.airs = 0; bowlWait = 2.5;
        }
      });
      if (!bowlers.some((s) => s.ride)) {
        bowlWait -= dt;
        if (bowlWait <= 0) { // o outro desce do lado dele (começa no alto, indo para dentro)
          const nx = bowlers.find((s) => s.side !== (bowlers.lastSide || 1)) || bowlers[0];
          bowlers.lastSide = nx.side; nx.ride = true; nx.airs = 0; nx.lastAir = false;
          nx.ph = nx.side > 0 ? Math.PI - Math.asin(bowlT.top / AMP) : -Math.asin(bowlT.top / AMP); // na borda, indo para dentro
        }
      }
      // ---- quarter pipes
      qp.ph += QW * dt;
      { const sg = QAMP * Math.sin(qp.ph), p = qpT.at(sg), inAir = p.air != null;
        if (inAir && !qp.lastAir) qp.airStart = qp.ph;
        if (!inAir && qp.lastAir) qp.spinBase += Math.PI;
        qp.lastAir = inAir;
        let spinA = qp.spinBase;
        if (inAir) { const half = Math.asin(qpT.top / QAMP); spinA += Math.PI * Math.min(1, (qp.ph - qp.airStart) / Math.max(0.1, Math.PI - 2 * half) * 1.15); }
        place(qp, p.x, p.y, (Q.z0 + Q.z1) / 2, 0, p.ang, spinA, inAir ? 0.6 : 0.3); }
      // ---- funbox e corrimão (4 m/s; impulso com o pé de vez em quando no plano)
      stS += 4 * dt;
      { const p = streetAt(stS);
        place(st, p.x, p.y, p.z, p.yaw, p.ang, p.grind ? 0.25 : 0, p.pop ? 0.55 : p.grind ? 0.4 : 0.2);
        if (p.y < 0.01 && !p.ang && (time % 3) < 0.6) st.r.userData.legs[0].rotation.x = Math.sin(time * 9) * 0.6; }
      // ajuste de pessoas em 0%: somem (os do bowl são alvo da filmagem: aparecem durante a missão)
      const showT = U.see('people', true), showO = U.see('people');
      bowlers.forEach((s) => { U.showAll(s.g, showT); if (!showT) { s.col.y = -50; Sim.addBounds(s.col); } });
      for (const s of [qp, st]) { U.showAll(s.g, showO); if (!showO) { s.col.y = -50; Sim.addBounds(s.col); } }
    }
    const targets = { skater: () => { const s = bowlers.find((q) => q.ride) || bowlers[0]; return { x: s.x, y: s.y + 1, z: s.z, label: 'Skatista no bowl' }; } };
    const excl = [{ x: SK.x, z: SK.z, r: 30 }];
    return { update, targets, walkers, excl, deckY: H, bowl: { x: X(B.x), z: Z(B.z) }, riders: { bowlers, qp, st } };
  }

  window.Skate = { build };
})();
