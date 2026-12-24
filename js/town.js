/* Cidade pequena (leste): casas de vários tamanhos, comércio, prédios baixos, igreja, praça com coreto,
   caixa d'água, campo de futebol, postes de madeira com fios e iluminação. */
(function () {
  'use strict';
  const { Merger, mat, walls, top, TOD } = U;

  const SHOP = [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0xf4a261, 0x8ab17d, 0xb5838d, 0x6d597a];

  function build(scene, add, mapItems) {
    const R = U.rng(2024);
    const X = City.TW_X, Z = City.TW_Z;
    const out = { trees: [], parked: [], routes: [], walkers: [] };
    const hw = (z) => (z === -55 ? 6 : 5); // meia largura da rua com calçada
    const hm = City.newHouseMergers();
    const solid = new Merger();          // paredes coloridas, toldos, placas, coreto...
    const glass = new Merger();          // vitrines e janelas de loja
    const bW = new Merger(), bRoof = new Merger(), bIn = new Merger();

    /* ---- casas de tamanhos diferentes num quarteirão ---- */
    const OPEN = { 3: 1, 9: 2, 16: 1 }; // casas abertas: número → andares
    let nHouse = 0, nApt = 0;
    function houses(bx0, bx1, bz0, bz1) {
      const mz = (bz0 + bz1) / 2;
      for (const [lz0, lz1, front] of [[bz0, mz, -1], [mz, bz1, 1]]) {
        let x = bx0 + 0.5;
        while (x < bx1 - 6) {
          const kind = R();
          const size = kind < 0.35 ? { w: 6, d: 6, f: 1 } : kind < 0.75 ? { w: 8, d: 7.5, f: 1 } : { w: 10, d: 9, f: 2 };
          const lotW = Math.min(size.w + 2 + R() * 3, bx1 - x);
          if (lotW < size.w + 1) break;
          const cx = x + lotW / 2, setback = 2 + R() * 2.5;
          const cz = front < 0 ? lz0 + setback + size.d / 2 : lz1 - setback - size.d / 2;
          if (Math.abs(cz - mz) < size.d / 2 - 0.5 && (front < 0 ? cz + size.d / 2 > mz : cz - size.d / 2 < mz)) { x += lotW; continue; }
          const op = OPEN[nHouse++];
          const h = City.house(op ? City.newHouseMergers() : hm, R, { x: cx, z: cz, w: size.w, d: size.d, floors: size.f, front, roofH: size.w > 9 ? 2.6 : 2 });
          if (op) City.openHouse(hm, add, h, op, front, 'Casa da cidadezinha', mapItems);
          else City.houseObstacles(add, h, 'casa');
          mapItems.boxes.push({ minX: h.x0, maxX: h.x1, minZ: h.z0, maxZ: h.z1 });
          // muro baixo na frente com portão
          const zf = front < 0 ? lz0 + 0.3 : lz1 - 0.3, mc = R() < 0.5 ? 0xe8e2d6 : h.wallColor;
          solid.add(new THREE.BoxGeometry(lotW * 0.4, 1, 0.2), mat(x + lotW * 0.2, 0.5, zf), mc);
          solid.add(new THREE.BoxGeometry(lotW * 0.4, 1, 0.2), mat(x + lotW * 0.8, 0.5, zf), mc);
          for (const mx of [x + lotW * 0.2, x + lotW * 0.8]) add({ type: 'box', minX: mx - lotW * 0.2, maxX: mx + lotW * 0.2, minY: 0, maxY: 1, minZ: zf - 0.1, maxZ: zf + 0.1, label: 'muro' });
          if (R() < 0.55) { const tr = { x: cx + (R() - 0.5) * (lotW - 3), z: front < 0 ? lz1 - 2.2 : lz0 + 2.2, kind: R() < 0.75 ? 'round' : 'pine', trunkH: 1.5, top: 4.5 + R() * 3, rad: 1.3 + R() * 0.9 }; if (!op) out.trees.push(tr); } // casa aberta: quintal do fundo livre
          if (R() < 0.35) out.parked.push({ x: x + lotW * 0.5 + (R() < 0.5 ? -1 : 1) * (size.w / 2 + 0.8 > lotW / 2 - 1 ? 0 : size.w / 2 + 0.8), z: zf + (front < 0 ? 2.6 : -2.6), heading: front < 0 ? 0 : Math.PI, skip: size.w / 2 + 2.2 > lotW / 2 });
          x += lotW;
        }
      }
    }

    /* ---- prédio baixo com janelas ---- */
    function apartment(cx, cz, w, d, floors) {
      const h = floors * 3.2, tint = [0xf2ead8, 0xdfe3e6, 0xe9c9b4, 0xd8cfc0, 0xf5e6c8][Math.floor(R() * 5)];
      const ou = Math.floor(R() * 8) / 8, ov = Math.floor(R() * 8) / 8, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const hol = nApt++;
      if (hol < 2) { // os 2 primeiros são vazados: túnel no térreo (norte-sul) e um andar aberto de lado a lado (leste-oeste)
        const v = hol === 0 ? [[cx - 3, cx + 3, 0, 4.5, z0, z1]] : [[x0, x1, 3.2, 7.2, cz - 3, cz + 3]];
        Hollow.block(add, { x0, x1, z0, z1, h, voids: v, outer: bW, inner: bIn, roof: bRoof, tint, cw: 24, ch: 25.6, ou, ov, label: 'prédio' });
        (mapItems.open = mapItems.open || []).push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
        if (hol === 0) Hollow.register('Prédio da cidadezinha (túnel)', [[cx, 2.25, z1, 0, 6, 4.5, 'entrada do túnel'], [cx, 2.25, z0, 0, 6, 4.5, 'saída do túnel']]);
        else Hollow.register('Prédio da cidadezinha (andar aberto)', [[x0, 5.2, cz, Math.PI / 2, 6, 4, 'andar aberto (entrada)'], [x1, 5.2, cz, Math.PI / 2, 6, 4, 'andar aberto (saída)']]);
      } else walls(bW, x0, x1, 0, h, z0, z1, 24, 25.6, tint, ou, ov);
      if (hol >= 2) top(bRoof, cx - w / 2, cx + w / 2, h, cz - d / 2, cz + d / 2, 0x8a8d90);
      walls(bRoof, cx - w / 2 - 0.05, cx + w / 2 + 0.05, h, h + 0.6, cz - d / 2 - 0.05, cz + d / 2 + 0.05, 1, 1, 0xb0b3b6);
      bRoof.add(new THREE.CylinderGeometry(1.1, 1.1, 1.8, 18), mat(cx + w * 0.25, h + 0.9, cz), 0x9fb3c0);
      const o = { type: 'box', minX: cx - w / 2, maxX: cx + w / 2, minY: 0, maxY: h, minZ: cz - d / 2, maxZ: cz + d / 2, label: 'prédio' };
      if (hol >= 2) add(o);
      add({ type: 'frustum', x: cx + w * 0.25, z: cz, y0: h, y1: h + 1.8, r0: 1.1, r1: 1.1, label: "caixa d'água" });
      mapItems.boxes.push(o);
    }

    /* ---- loja de dois andares com toldo redondo ---- */
    function shop(cx, cz, w, d, front) {
      const h = 6.6, c = [0xf3e6c8, 0xf7f4ee, 0xf1cdb8, 0xd9e8f0][Math.floor(R() * 4)];
      walls(solid, cx - w / 2, cx + w / 2, 0, h, cz - d / 2, cz + d / 2, 1, 1, c);
      top(solid, cx - w / 2, cx + w / 2, h, cz - d / 2, cz + d / 2, 0x8a8d90);
      walls(solid, cx - w / 2 - 0.05, cx + w / 2 + 0.05, h, h + 0.5, cz - d / 2 - 0.05, cz + d / 2 + 0.05, 1, 1, 0xc9c4ba);
      const zf = front < 0 ? cz - d / 2 - 0.03 : cz + d / 2 + 0.03, s = front < 0 ? -1 : 1;
      const q = (xa, xb, ya, yb, m, col) => (s > 0 ? m.quad([xa, ya, zf], [xb, ya, zf], [xb, yb, zf], [xa, yb, zf], null, col) : m.quad([xb, ya, zf], [xa, ya, zf], [xa, yb, zf], [xb, yb, zf], null, col));
      q(cx - w / 2 + 0.6, cx + w / 2 - 0.6, 0.4, 2.7, glass, 0x6f8597);       // vitrine
      for (const k of [0.25, 0.75]) q(cx - w / 2 + w * k - 0.7, cx - w / 2 + w * k + 0.7, 4, 5.4, glass, 0x6f8597);
      const col = SHOP[Math.floor(R() * SHOP.length)];
      solid.add(new THREE.CylinderGeometry(0.9, 0.9, w - 0.4, 20, 1, false, 0, Math.PI), mat(cx, 3.1, zf + s * 0.15, 0, 1, 1, 1, 0, Math.PI / 2), col); // toldo
      solid.add(new THREE.BoxGeometry(w * 0.6, 0.8, 0.12), mat(cx, 3.5 + 0.5, zf + s * 0.06), col); // placa
      const o = add({ type: 'box', minX: cx - w / 2, maxX: cx + w / 2, minY: 0, maxY: h, minZ: cz - d / 2, maxZ: cz + d / 2, label: 'loja' });
      mapItems.boxes.push(o);
    }

    /* ---- igreja com torre (frente para o sul) ---- */
    function church(cx, cz) {
      const w = 12, d = 22, h = 9, rh = 4.5, c = 0xf5f1e6;
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      walls(solid, x0, x1, 0, h, z0, z1, 1, 1, c);
      solid.triangle([x0, h, z1], [x1, h, z1], [cx, h + rh, z1], c);
      solid.triangle([x1, h, z0], [x0, h, z0], [cx, h + rh, z0], c);
      solid.quad([x1 + 0.4, h - 0.3, z1 + 0.3], [x1 + 0.4, h - 0.3, z0 - 0.3], [cx, h + rh, z0 - 0.3], [cx, h + rh, z1 + 0.3], null, 0x8c3b25);
      solid.quad([x0 - 0.4, h - 0.3, z0 - 0.3], [x0 - 0.4, h - 0.3, z1 + 0.3], [cx, h + rh, z1 + 0.3], [cx, h + rh, z0 - 0.3], null, 0x8c3b25);
      // torre na frente
      const tz = z1 + 2.5, th = 20;
      walls(solid, cx - 2.5, cx + 2.5, 0, th, tz - 2.5, tz + 2.5, 1, 1, c);
      solid.add(new THREE.ConeGeometry(3.6, 6, 4), mat(cx, th + 3, tz, Math.PI / 4), 0x8c3b25);
      solid.add(new THREE.BoxGeometry(0.25, 2.2, 0.25), mat(cx, th + 7, tz), 0xd4af37);
      solid.add(new THREE.BoxGeometry(1.2, 0.25, 0.25), mat(cx, th + 7.4, tz), 0xd4af37);
      solid.add(new THREE.CircleGeometry(1.6, 28), mat(cx, th - 4, tz + 2.53), 0x2f3e4f); // sino/relógio
      solid.add(new THREE.CircleGeometry(1.2, 28), mat(cx, 6.5, z1 + 0.03), 0x7aa6c2);   // rosácea
      glass.quad([cx - 1.1, 0, tz + 2.53], [cx + 1.1, 0, tz + 2.53], [cx + 1.1, 3.4, tz + 2.53], [cx - 1.1, 3.4, tz + 2.53], null, 0x4e342e);
      add({ type: 'box', minX: x0, maxX: x1, minY: 0, maxY: h, minZ: z0, maxZ: z1, label: 'igreja' });
      add({ type: 'box', minX: x0 + 2.5, maxX: x1 - 2.5, minY: h, maxY: h + rh * 0.7, minZ: z0, maxZ: z1, label: 'igreja' });
      add({ type: 'box', minX: cx - 2.5, maxX: cx + 2.5, minY: 0, maxY: th, minZ: tz - 2.5, maxZ: tz + 2.5, label: 'torre da igreja' });
      add({ type: 'frustum', x: cx, z: tz, y0: th, y1: th + 6, r0: 3.4, r1: 0, label: 'torre da igreja' });
      add({ type: 'seg', ax: cx, ay: th + 6, az: tz, bx: cx, by: th + 8.2, bz: tz, r: 0.15, label: 'cruz' });
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 }, { minX: cx - 2.5, maxX: cx + 2.5, minZ: tz - 2.5, maxZ: tz + 2.5 });
    }

    /* ---- praça com coreto redondo ---- */
    function plaza(bx0, bx1, bz0, bz1) {
      const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
      top(solid, bx0, bx1, 0.05, bz0, bz1, 0x7fae5a);
      solid.add(new THREE.RingGeometry(6.2, 7.6, 48), mat(cx, 0.08, cz, 0, 1, 1, 1, -Math.PI / 2), 0xd8d2c4);
      for (const a of [0, Math.PI / 2]) solid.add(new THREE.BoxGeometry(bx1 - bx0, 0.02, 1.6), mat(cx, 0.07, cz, a), 0xd8d2c4);
      solid.add(new THREE.CylinderGeometry(4, 4.2, 0.7, 8), mat(cx, 0.35, cz), 0xe0d8c8);
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        solid.add(new THREE.CylinderGeometry(0.12, 0.12, 2.8, 10), mat(cx + Math.cos(a) * 3.6, 2.1, cz + Math.sin(a) * 3.6), 0xffffff);
        add({ type: 'frustum', x: cx + Math.cos(a) * 3.6, z: cz + Math.sin(a) * 3.6, y0: 0.7, y1: 3.5, r0: 0.12, r1: 0.12, label: 'coreto' });
      }
      solid.add(new THREE.ConeGeometry(4.8, 2.4, 8), mat(cx, 4.7, cz), 0x2e7d4f);
      solid.add(new THREE.SphereGeometry(0.3, 12, 8), mat(cx, 6.0, cz), 0xd4af37);
      add({ type: 'frustum', x: cx, z: cz, y0: 0, y1: 0.7, r0: 4.2, r1: 4, flat: true, label: 'coreto' });
      add({ type: 'frustum', x: cx, z: cz, y0: 3.5, y1: 5.9, r0: 4.8, r1: 0, label: 'coreto' });
      mapItems.circles.push({ x: cx, z: cz, r: 4.5 });
      mapItems.areas.push({ minX: bx0, maxX: bx1, minZ: bz0, maxZ: bz1, color: 'rgba(110,170,80,.6)' });
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + Math.PI / 8;
        out.trees.push({ x: cx + Math.cos(a) * 11, z: cz + Math.sin(a) * 11, kind: 'round', trunkH: 2, top: 6.5 + R() * 2, rad: 2 + R() * 0.6 });
        City.bench(solid, add, cx + Math.cos(a) * 8.6, cz + Math.sin(a) * 8.6, a - Math.PI / 2, true);
      }
      for (let i = 0; i < 6; i++) out.walkers.push({ kind: 'circle', x: cx, z: cz, r: 6.9, dir: R() < 0.5 ? -1 : 1, y: 0.08 });
    }

    /* ---- caixa d'água alta sobre pernas ---- */
    function waterTower(cx, cz) {
      const H = 20;
      for (const [dx, dz] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) {
        solid.add(new THREE.CylinderGeometry(0.3, 0.38, H, 12), mat(cx + dx, H / 2, cz + dz), 0x8e9499);
        add({ type: 'frustum', x: cx + dx, z: cz + dz, y0: 0, y1: H, r0: 0.38, r1: 0.3, label: "caixa d'água" });
      }
      for (const y of [6, 13]) for (const [a, b] of [[[-3, -3], [3, -3]], [[3, -3], [3, 3]], [[3, 3], [-3, 3]], [[-3, 3], [-3, -3]]]) {
        const ax = cx + a[0], az = cz + a[1], bx = cx + b[0], bz = cz + b[1];
        solid.add(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), mat((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 1, 1, 1, Math.PI / 2), 0x8e9499);
        add({ type: 'seg', ax, ay: y, az, bx, by: y, bz, r: 0.1, label: "caixa d'água" });
      }
      solid.add(new THREE.CylinderGeometry(4.5, 4.5, 6, 32), mat(cx, H + 3, cz), 0x5fa8d8);
      solid.add(new THREE.ConeGeometry(4.8, 2, 32), mat(cx, H + 7, cz), 0x4b8ab5);
      add({ type: 'frustum', x: cx, z: cz, y0: H, y1: H + 6, r0: 4.5, r1: 4.5, label: "caixa d'água" });
      add({ type: 'frustum', x: cx, z: cz, y0: H + 6, y1: H + 8, r0: 4.8, r1: 0, label: "caixa d'água" });
      mapItems.circles.push({ x: cx, z: cz, r: 4.5 });
    }

    /* ---- campo de futebol ---- */
    function soccer(bx0, bx1, bz0, bz1) {
      const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, L = bx1 - bx0 - 2, W = bz1 - bz0 - 4;
      top(solid, cx - L / 2, cx + L / 2, 0.04, cz - W / 2, cz + W / 2, 0x5fa040);
      const line = (x0, x1, z0, z1) => top(solid, x0, x1, 0.06, z0, z1, 0xffffff);
      line(cx - L / 2, cx + L / 2, cz - W / 2, cz - W / 2 + 0.12); line(cx - L / 2, cx + L / 2, cz + W / 2 - 0.12, cz + W / 2);
      line(cx - L / 2, cx - L / 2 + 0.12, cz - W / 2, cz + W / 2); line(cx + L / 2 - 0.12, cx + L / 2, cz - W / 2, cz + W / 2);
      line(cx - 0.06, cx + 0.06, cz - W / 2, cz + W / 2);
      solid.add(new THREE.RingGeometry(3.6, 3.75, 40), mat(cx, 0.06, cz, 0, 1, 1, 1, -Math.PI / 2), 0xffffff);
      for (const s of [-1, 1]) {
        const gx = cx + s * (L / 2 - 0.2);
        for (const dz of [-2.5, 2.5]) {
          solid.add(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10), mat(gx, 1.1, cz + dz), 0xffffff);
          add({ type: 'frustum', x: gx, z: cz + dz, y0: 0, y1: 2.2, r0: 0.06, r1: 0.06, label: 'trave' });
        }
        solid.add(new THREE.CylinderGeometry(0.06, 0.06, 5, 10), mat(gx, 2.2, cz, 0, 1, 1, 1, Math.PI / 2), 0xffffff);
        add({ type: 'seg', ax: gx, ay: 2.2, az: cz - 2.5, bx: gx, by: 2.2, bz: cz + 2.5, r: 0.06, label: 'trave' });
      }
      mapItems.areas.push({ minX: cx - L / 2, maxX: cx + L / 2, minZ: cz - W / 2, maxZ: cz + W / 2, color: 'rgba(90,160,60,.7)' });
      for (let i = 0; i < 8; i++) out.walkers.push({ kind: 'wander', area: { x0: cx - L / 2 + 2, x1: cx + L / 2 - 2, z0: cz - W / 2 + 2, z1: cz + W / 2 - 2 }, kid: true });
    }

    /* ---- quarteirões ---- */
    for (let i = 0; i < X.length - 1; i++) {
      for (let j = 0; j < Z.length - 1; j++) {
        const bx0 = X[i] + 5, bx1 = X[i + 1] - 5, bz0 = Z[j] + hw(Z[j]), bz1 = Z[j + 1] - hw(Z[j + 1]);
        const key = i + ',' + j, cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
        if (key === '2,2') plaza(bx0, bx1, bz0, bz1);
        else if (key === '2,1') { church(cx, cz - 2); out.walkers.push({ kind: 'wander', area: { x0: cx - 6, x1: cx + 6, z0: bz1 - 2.5, z1: bz1 - 0.5 } }); }
        else if (key === '0,3') soccer(bx0, bx1, bz0, bz1);
        else if (key === '0,0') { waterTower(bx0 + 7, bz0 + 7); houses(bx0 + 15, bx1, bz0, bz1); }
        else if (j === 1 || j === 2) { // ao longo da rua principal: lojas na frente, prédio atrás
          const front = j === 1 ? 1 : -1; // loja virada para a rua -55
          const zs = j === 1 ? bz1 - 5 : bz0 + 5;
          shop(bx0 + 6.5, zs, 12, 9, front); shop(bx1 - 6.5, zs, 12, 9, front);
          apartment(cx, j === 1 ? bz0 + 7 : bz1 - 7, 16, 11, 3 + Math.floor(R() * 4));
        } else houses(bx0, bx1, bz0, bz1);
      }
    }

    /* ---- postes de madeira com fios e luz ---- */
    const poleM = new Merger(), heads = new Merger(), pools = new Merger();
    const cross = [];
    const roads = mapItems.allRoads.filter((r) => r.town || (r.dir === 'ew' && r.c === -55 && r.b > 300));
    for (const a of roads) if (a.dir === 'ns') for (const b of roads) if (b.dir === 'ew' && a.c >= b.a && a.c <= b.b && b.c >= a.a && b.c <= a.b) cross.push({ x: a.c, z: b.c, hx: a.half, hz: b.half, ns: a, ew: b });
    for (const r of roads) {
      const a0 = r.dir === 'ew' ? Math.max(r.a, 296) : r.a;
      const rr = Object.assign({}, r, { a: a0 });
      const off = r.half + r.side * 0.55; // na calçada (lado sul / leste)
      let prev = null;
      for (const [s0, s1] of City.freeRanges(rr, cross, 2)) {
        for (let s = s0 + 2; s < s1 - 1; s += 32) {
          const px = r.dir === 'ns' ? r.c + off : s, pz = r.dir === 'ns' ? s : r.c + off;
          const H = 9;
          poleM.add(new THREE.CylinderGeometry(0.11, 0.16, H, 10), mat(px, H / 2, pz), 0x7a5a3a);
          poleM.add(new THREE.BoxGeometry(r.dir === 'ns' ? 0.12 : 1.8, 0.14, r.dir === 'ns' ? 1.8 : 0.12), mat(px, H - 0.5, pz), 0x6b4f33);
          add({ type: 'frustum', x: px, z: pz, y0: 0, y1: H, r0: 0.16, r1: 0.11, label: 'poste' });
          // braço da luz para a rua
          const dx = r.dir === 'ns' ? -1 : 0, dz = r.dir === 'ns' ? 0 : -1;
          const hx = px + dx * 1.4, hz = pz + dz * 1.4;
          poleM.add(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), mat((px + hx) / 2, 6.6, (pz + hz) / 2, Math.atan2(dx, dz), 1, 1, 1, Math.PI / 2), 0x5a5f63);
          heads.add(new THREE.SphereGeometry(0.28, 14, 8), mat(hx, 6.45, hz, 0, 1, 0.4, 1), 0xffffff);
          add({ type: 'seg', ax: px, ay: 6.6, az: pz, bx: hx, by: 6.45, bz: hz, r: 0.15, label: 'poste de luz' });
          pools.add(new THREE.CircleGeometry(6, 24), mat(hx, 0.1, hz, 0, 1, 1, 1, -Math.PI / 2), 0xffffff);
          // fios até o poste anterior (atravessam os cruzamentos)
          if (prev) {
            for (const k of [-0.7, 0.7]) {
              const ox = r.dir === 'ns' ? 0 : 0, oz = 0;
              const ax = prev.x + (r.dir === 'ns' ? k : 0), az = prev.z + (r.dir === 'ns' ? 0 : k);
              const bx = px + (r.dir === 'ns' ? k : 0), bz = pz + (r.dir === 'ns' ? 0 : k);
              void ox; void oz;
              const N = 6, y0 = H - 0.4, sag = 0.7;
              const pts = [];
              for (let n = 0; n <= N; n++) { const t = n / N; pts.push(new THREE.Vector3(ax + (bx - ax) * t, y0 - sag * 4 * t * (1 - t), az + (bz - az) * t)); }
              for (let n = 0; n < N; n++) add({ type: 'seg', ax: pts[n].x, ay: pts[n].y, az: pts[n].z, bx: pts[n + 1].x, by: pts[n + 1].y, bz: pts[n + 1].z, r: 0.02, label: 'fio' });
              wires.push(pts);
            }
          }
          prev = { x: px, z: pz };
        }
      }
    }
    scene.add(poleM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const headMat = new THREE.MeshLambertMaterial({ color: 0xdedede, emissive: 0xfff1c4, emissiveIntensity: 0 });
    scene.add(heads.mesh(headMat));
    const poolMat = new THREE.MeshBasicMaterial({ map: U.glowTexture('rgba(255,225,160,.55)', 'rgba(255,210,140,.22)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const poolMesh = pools.mesh(poolMat);
    scene.add(poolMesh);
    TOD.on(() => { headMat.emissiveIntensity = TOD.pick(0, 0.8, 1.2); poolMesh.visible = TOD.mode !== 'day'; });
    // árvores nas calçadas do lado norte / oeste
    for (const r of roads) {
      const off = -(r.half + r.side * 0.5);
      const rr = Object.assign({}, r, { a: r.dir === 'ew' ? Math.max(r.a, 296) : r.a });
      for (const [s0, s1] of City.freeRanges(rr, cross, 3)) {
        for (let s = s0 + 5; s < s1 - 3; s += 14) {
          if (R() < 0.35) continue;
          out.trees.push({ x: r.dir === 'ns' ? r.c + off : s, z: r.dir === 'ns' ? s : r.c + off, kind: 'round', trunkH: 2.2, top: 5.5 + R() * 1.5, rad: 1.4 + R() * 0.5 });
        }
      }
    }

    // janelas dos prédios e paredes
    scene.add(bW.mesh(City.windowMaterial()));
    scene.add(bIn.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(bRoof.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(solid.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const gMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffd08a, emissiveIntensity: 0 });
    TOD.on(() => { gMat.emissiveIntensity = TOD.pick(0, 0.35, 0.7); });
    scene.add(glass.mesh(gMat));
    City.addHouseMeshes(scene, hm, City.houseMaterials());

    /* ---- carros e pessoas ---- */
    out.parked = out.parked.filter((p) => !p.skip);
    for (const zc of [-15, -95]) {
      for (let x = 304; x < 458; x += 6.5) {
        if (X.some((xs) => Math.abs(x - xs) < 7)) continue;
        if (R() < 0.45) out.parked.push({ x, z: zc - 2.5, heading: Math.PI / 2 });
        if (R() < 0.45) out.parked.push({ x, z: zc + 2.5, heading: -Math.PI / 2 });
      }
    }
    out.routes.push({ pts: [[300, -135], [460, -135], [460, 25], [300, 25]], loop: true, cars: 4, speed: 8, lane: 1.7 });
    out.routes.push({ pts: [[211, -55], [460, -55]], loop: false, cars: 4, speed: 9, lane: 2 });
    out.routes.push({ pts: [[380, -135], [380, 25]], loop: false, cars: 2, speed: 7, lane: 1.7 });
    for (const r of roads) {
      const n = r.dir === 'ew' && r.c === -55 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const sd = R() < 0.5 ? -1 : 1, off = r.half + r.side / 2;
        const a = Math.max(r.a, 298), len = 20 + R() * 40, s0 = a + R() * Math.max(1, r.b - a - len), s1 = Math.min(r.b, s0 + len);
        out.walkers.push({ kind: 'line', a: r.dir === 'ns' ? [r.c + sd * off, s0] : [s0, r.c + sd * off], b: r.dir === 'ns' ? [r.c + sd * off, s1] : [s1, r.c + sd * off], y: 0.15 });
      }
    }
    return out;
  }
  const wires = [];
  function wireLines(scene) { // desenha os fios (linhas finas)
    const mat2 = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
    for (const pts of wires) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat2));
  }

  window.Town = {
    build(scene, add, mapItems) { const o = build(scene, add, mapItems); wireLines(scene); return o; },
    AREA: { x0: 290, x1: 470, z0: -145, z1: 35 },
  };
})();
