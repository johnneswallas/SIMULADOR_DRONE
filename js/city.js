/* Cidade: centro com prédios (janelas), praças, ruas, calçadas, postes e o bairro de casas. */
(function () {
  'use strict';
  const { Merger, mat, walls, top, TOD } = U;

  /* ---------------- texturas ---------------- */
  function windowTextures(R) {
    const cells = 8, px = 64;
    const lit = [];
    for (let i = 0; i < cells * cells; i++) lit.push(R() < 0.38 ? 0.55 + R() * 0.45 : 0);
    const base = U.canvas(cells * px, cells * px, (g) => {
      g.fillStyle = '#ece9e3'; g.fillRect(0, 0, cells * px, cells * px);
      for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) {
        const x = c * px, y = r * px;
        g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, y + px - 6, px, 6); // faixa do andar
        const gr = g.createLinearGradient(x, y + 12, x + px, y + px - 12);
        gr.addColorStop(0, '#5d7487'); gr.addColorStop(0.5, '#3a4b5b'); gr.addColorStop(1, '#6b8396');
        g.fillStyle = '#c9c4ba'; g.fillRect(x + 9, y + 11, px - 18, px - 22); // moldura
        g.fillStyle = gr; g.fillRect(x + 12, y + 14, px - 24, px - 28);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + px / 2 - 1, y + 14, 2, px - 28);
      }
    });
    const emis = U.canvas(cells * px, cells * px, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, cells * px, cells * px);
      for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) {
        const k = lit[r * cells + c];
        if (!k) continue;
        const warm = R() < 0.8;
        g.fillStyle = warm ? 'rgba(255,214,140,' + k + ')' : 'rgba(170,200,255,' + k + ')';
        g.fillRect(c * px + 12, r * px + 14, px - 24, px - 28);
      }
    });
    return { map: U.texture(base), emissiveMap: U.texture(emis) };
  }
  function asphaltTexture(R) {
    return U.texture(U.canvas(256, 256, (g) => {
      g.fillStyle = '#4a4d50'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2500; i++) {
        const l = 22 + R() * 16;
        g.fillStyle = 'hsl(210,4%,' + l + '%)';
        g.beginPath(); g.arc(R() * 256, R() * 256, 0.6 + R() * 1.6, 0, Math.PI * 2); g.fill();
      }
    }));
  }

  /* ---------------- traçado ---------------- */
  const DT_X = [55, 85, 115, 145, 175, 205];                  // ruas norte-sul do centro
  const DT_Z = [-55, -85, -115, -145, -175, -205, -235];      // ruas leste-oeste do centro
  const NB_X = [55, 100, 145, 190, 235];                      // bairro
  const NB_Z = [50, 95, 140, 185, 230];

  const TW_X = [300, 340, 380, 420, 460];                    // cidade pequena (leste)
  const TW_Z = [-135, -95, -55, -15, 25];
  const IN_X = [160, 265];                                    // área industrial (norte)
  const IN_Z = [-300, -385, -470];
  function layoutRoads() {
    const roads = [];
    const ns = (x, z0, z1, half, side, kind, o) => roads.push(Object.assign({ dir: 'ns', c: x, a: z0, b: z1, half, side, kind: kind || 'asphalt', lamps: true }, o));
    const ew = (z, x0, x1, half, side, kind, o) => roads.push(Object.assign({ dir: 'ew', c: z, a: x0, b: x1, half, side, kind: kind || 'asphalt', lamps: true }, o));
    ns(55, -475, 236, 4.5, 1.5, 'avenue', { cw: true });       // avenida (vai até a área industrial)
    for (const x of DT_X.slice(1)) ns(x, -241, -49, 4, 2, null, { cw: true });
    for (const z of DT_Z) ew(z, 49, z === -55 ? 465 : 211, 4, 2, null, { cw: true }); // a rua -55 segue até a cidade pequena
    for (const x of NB_X.slice(1)) ns(x, 45, 235, 3.5, 1.5);
    for (const z of NB_Z) ew(z, 55, 240, 3.5, 1.5);
    ew(50, -140, 50, 3, 0, 'dirt');                            // estrada de terra até a fazenda
    for (const x of TW_X) ns(x, -140, 30, 3.5, 1.5, null, { cw: true, lamps: false, town: true });
    for (const z of TW_Z) if (z !== -55) ew(z, 295, 465, 3.5, 1.5, null, { cw: true, lamps: false, town: true });
    for (const z of IN_Z) ew(z, 50.5, 270, 5, 0.8, null, { industrial: true });
    for (const x of IN_X) ns(x, -475, -295, 5, 0.8, null, { industrial: true });
    return roads;
  }
  // cruzamentos (centro e meia largura de cada rua)
  function crossings(roads) {
    const out = [];
    for (const a of roads) if (a.dir === 'ns') for (const b of roads) if (b.dir === 'ew') {
      if (a.c >= b.a - 0.1 && a.c <= b.b + 0.1 && b.c >= a.a - 0.1 && b.c <= a.b + 0.1) out.push({ x: a.c, z: b.c, hx: a.half, hz: b.half, ns: a, ew: b });
    }
    return out;
  }
  // trechos de uma rua que não caem num cruzamento (com folga)
  function freeRanges(r, cross, pad) {
    const cuts = cross.filter((c) => (r.dir === 'ns' ? c.ns === r : c.ew === r))
      .map((c) => r.dir === 'ns' ? [c.z - c.hz - pad, c.z + c.hz + pad] : [c.x - c.hx - pad, c.x + c.hx + pad])
      .sort((p, q) => p[0] - q[0]);
    const out = [];
    let s = r.a;
    for (const [c0, c1] of cuts) { if (c0 > s) out.push([s, Math.min(c0, r.b)]); s = Math.max(s, c1); }
    if (s < r.b) out.push([s, r.b]);
    return out.filter((q) => q[1] - q[0] > 0.5);
  }

  /* ---------------- casa ---------------- */
  const WALLS = [0xf3e6c8, 0xd9e8f0, 0xf1cdb8, 0xf7f4ee, 0xf4e7a1, 0xd5e8cf, 0xe8d3e6, 0xcfd8dc];
  const ROOFS = [0xa0442c, 0x8c3b25, 0x6b4a3a, 0x5d6166, 0xb5562f];
  /*
    Casa com telhado de duas águas (cumeeira em x). front: -1 = frente para o norte, +1 = para o sul.
    m: { walls, roof, win, winLit, door } (Mergers)
  */
  function house(m, R, o) {
    const { x, z, w, d, floors, front } = o;
    const wallH = o.wallH || floors * 2.9, roofH = o.roofH || 2.2, ov = o.overhang == null ? 0.45 : o.overhang;
    const wc = o.wallColor != null ? o.wallColor : WALLS[Math.floor(R() * WALLS.length)];
    const rc = o.roofColor != null ? o.roofColor : ROOFS[Math.floor(R() * ROOFS.length)];
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    walls(m.walls, x0, x1, 0, wallH, z0, z1, 1, 1, wc);
    // oitões (triângulos nas laterais)
    m.walls.triangle([x1, wallH, z1], [x1, wallH, z0], [x1, wallH + roofH, z], wc);
    m.walls.triangle([x0, wallH, z0], [x0, wallH, z1], [x0, wallH + roofH, z], wc);
    // águas do telhado
    const rx0 = x0 - ov, rx1 = x1 + ov, ez0 = z0 - ov, ez1 = z1 + ov, ey = wallH - ov * roofH / (d / 2);
    m.roof.quad([rx0, ey, ez1], [rx1, ey, ez1], [rx1, wallH + roofH, z], [rx0, wallH + roofH, z], null, rc);
    m.roof.quad([rx1, ey, ez0], [rx0, ey, ez0], [rx0, wallH + roofH, z], [rx1, wallH + roofH, z], null, rc);
    // por baixo do beiral
    m.roof.quad([rx0, wallH + roofH - 0.02, z], [rx1, wallH + roofH - 0.02, z], [rx1, ey - 0.02, ez1], [rx0, ey - 0.02, ez1], null, 0x777777);
    m.roof.quad([rx1, wallH + roofH - 0.02, z], [rx0, wallH + roofH - 0.02, z], [rx0, ey - 0.02, ez0], [rx1, ey - 0.02, ez0], null, 0x777777);
    let chimney = null;
    if (o.chimney !== false && R() < 0.45) {
      const cx = x0 + w * (0.2 + R() * 0.6), cz = z + (R() < 0.5 ? -1 : 1) * d * 0.2;
      m.roof.add(new THREE.CylinderGeometry(0.32, 0.36, 1.8, 14), mat(cx, wallH + roofH * 0.75, cz), 0x8d6e63);
      chimney = { x: cx, z: cz, y0: wallH + roofH * 0.75 - 0.9, y1: wallH + roofH * 0.75 + 0.9 };
    }
    const geo = { wallH, roofH, x0, x1, z0, z1, wallColor: wc, roofColor: rc, rx0, rx1, ez0, ez1, ey, chimney };
    if (o.noWindows) return geo;
    // janelas e porta
    const winQ = (pts) => (R() < 0.35 ? m.winLit : m.win).quad(pts[0], pts[1], pts[2], pts[3], null, 0xffffff);
    const e = 0.03;
    for (let f = 0; f < floors; f++) {
      const y0 = f * 2.9 + 1.0, y1 = y0 + 1.15;
      // frente e fundo: duas janelas
      for (const side of [-1, 1]) {
        const zz = side < 0 ? z0 - e : z1 + e;
        for (const k of [0.22, 0.78]) {
          if (f === 0 && side === front && k === 0.22) continue; // lugar da porta
          const cx = x0 + w * k;
          if (side > 0) winQ([[cx - 0.6, y0, zz], [cx + 0.6, y0, zz], [cx + 0.6, y1, zz], [cx - 0.6, y1, zz]]);
          else winQ([[cx + 0.6, y0, zz], [cx - 0.6, y0, zz], [cx - 0.6, y1, zz], [cx + 0.6, y1, zz]]);
        }
      }
      // laterais: uma janela
      for (const side of [-1, 1]) {
        const xx = side < 0 ? x0 - e : x1 + e;
        if (side > 0) winQ([[xx, y0, z + 0.6], [xx, y0, z - 0.6], [xx, y1, z - 0.6], [xx, y1, z + 0.6]]);
        else winQ([[xx, y0, z - 0.6], [xx, y0, z + 0.6], [xx, y1, z + 0.6], [xx, y1, z - 0.6]]);
      }
    }
    const dx = x0 + w * 0.22, zz = front < 0 ? z0 - e : z1 + e;
    if (front > 0) m.door.quad([dx - 0.5, 0, zz], [dx + 0.5, 0, zz], [dx + 0.5, 2.1, zz], [dx - 0.5, 2.1, zz], null, 0x6d4c33);
    else m.door.quad([dx + 0.5, 0, zz], [dx - 0.5, 0, zz], [dx - 0.5, 2.1, zz], [dx + 0.5, 2.1, zz], null, 0x6d4c33);
    return geo;
  }
  // casa aberta no lugar de uma casa sorteada (g = o que house() devolveu); floors pode mudar para 2
  function openHouse(hm, add, g, floors, front, where, mapItems) {
    const dH = floors * 2.9 - g.wallH;
    const g2 = Object.assign({}, g, { wallH: g.wallH + dH, ey: g.ey + dH, chimney: g.chimney && Object.assign({}, g.chimney, { y0: g.chimney.y0 + dH, y1: g.chimney.y1 + dH }) });
    const gates = Hollow.openHouse(hm.walls, add, g2, { floors, front, doorColor: 0xffb000 });
    if (g2.chimney) hm.roof.add(new THREE.CylinderGeometry(0.32, 0.36, 1.8, 14), mat(g2.chimney.x, (g2.chimney.y0 + g2.chimney.y1) / 2, g2.chimney.z), 0x8d6e63);
    (mapItems.open = mapItems.open || []).push({ minX: g.x0, maxX: g.x1, minZ: g.z0, maxZ: g.z1 });
    Hollow.register(where + (floors > 1 ? ' (2 andares)' : ''), gates);
  }
  function houseObstacles(add, h, label) {
    add({ type: 'box', minX: h.x0, maxX: h.x1, minY: 0, maxY: h.wallH, minZ: h.z0, maxZ: h.z1, label });
    // telhado inclinado (dá para pousar em cima, na altura certa)
    add({ type: 'roof', x0: h.rx0, x1: h.rx1, z0: h.ez0, z1: h.ez1, zc: (h.z0 + h.z1) / 2, y0: h.ey, y1: h.wallH + h.roofH, label: 'telhado' });
    if (h.chimney) add({ type: 'frustum', x: h.chimney.x, z: h.chimney.z, y0: h.chimney.y0, y1: h.chimney.y1, r0: 0.36, r1: 0.32, label: 'chaminé' });
  }

  /* Banco de praça de madeira com pés de ferro, apoiado no chão, com colisão.
     ang = direção para onde a pessoa sentada olha (0 = norte); back = com encosto. */
  function bench(m, add, x, z, ang, back) {
    const dx = Math.cos(ang), dz = Math.sin(ang);      // ao longo do banco
    const fx = Math.sin(ang), fz = -Math.cos(ang);     // para a frente (de onde se senta)
    const ry = -ang;
    m.add(new THREE.BoxGeometry(1.8, 0.06, 0.45), mat(x, 0.45, z, ry), 0x8d6e63);                       // assento
    for (const s of [-0.75, 0.75]) {
      m.add(new THREE.BoxGeometry(0.06, 0.42, 0.42), mat(x + dx * s, 0.21, z + dz * s, ry), 0x3b3f42);   // pés
      if (back) m.add(new THREE.BoxGeometry(0.05, 0.5, 0.05), mat(x + dx * s - fx * 0.2, 0.7, z + dz * s - fz * 0.2, ry), 0x3b3f42);
    }
    if (back) m.add(new THREE.BoxGeometry(1.8, 0.32, 0.05), mat(x - fx * 0.22, 0.78, z - fz * 0.22, ry, 1, 1, 1, -0.12), 0x8d6e63);
    add({ type: 'seg', ax: x - dx * 0.9, ay: 0.3, az: z - dz * 0.9, bx: x + dx * 0.9, by: 0.3, bz: z + dz * 0.9, r: 0.24, label: 'banco' });
    if (back) add({ type: 'seg', ax: x - dx * 0.9 - fx * 0.2, ay: 0.75, az: z - dz * 0.9 - fz * 0.2, bx: x + dx * 0.9 - fx * 0.2, by: 0.75, bz: z + dz * 0.9 - fz * 0.2, r: 0.2, label: 'banco' });
  }

  function houseMaterials() {
    const lit = new THREE.MeshLambertMaterial({ color: 0x8fa3b3, emissive: 0xffd08a, emissiveIntensity: 0 });
    TOD.on((mde) => { lit.emissiveIntensity = TOD.pick(0, 0.5, 0.95); });
    return {
      walls: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      roof: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      win: new THREE.MeshLambertMaterial({ color: 0x6f8597 }),
      winLit: lit,
      door: new THREE.MeshLambertMaterial({ vertexColors: true }),
    };
  }
  function newHouseMergers() { return { walls: new Merger(), roof: new Merger(), win: new Merger(), winLit: new Merger(), door: new Merger() }; }
  function addHouseMeshes(scene, m, mats) {
    for (const k of Object.keys(m)) if (!m[k].empty) scene.add(m[k].mesh(mats[k]));
  }

  function buildRoads(scene, roads, cross, add, mapItems, R) {
    /* ---- asfalto, terra, faixas, calçadas ---- */
    const asphalt = new Merger(), dirt = new Merger(), paint = new Merger(), yellow = new Merger(), walk = new Merger();
    for (const r of roads) {
      const target = r.kind === 'dirt' ? dirt : asphalt;
      // ruas leste-oeste são cortadas nos cruzamentos para não sobrepor o asfalto
      if (r.dir === 'ns') top(target, r.c - r.half, r.c + r.half, 0.03, r.a, r.b, 0xffffff);
      else for (const [s0, s1] of freeRanges(r, cross, 0)) top(target, s0, s1, 0.03, r.c - r.half, r.c + r.half, 0xffffff);
      mapItems.roads.push(r.dir === 'ns' ? { minX: r.c - r.half, maxX: r.c + r.half, minZ: r.a, maxZ: r.b, dirt: r.kind === 'dirt' } : { minX: r.a, maxX: r.b, minZ: r.c - r.half, maxZ: r.c + r.half, dirt: r.kind === 'dirt' });
      if (r.kind === 'dirt') { if (mapItems.dusty) mapItems.dusty.push(mapItems.roads[mapItems.roads.length - 1]); continue; }
      // faixa central tracejada (amarela dupla na avenida)
      for (const [s0, s1] of freeRanges(r, cross, 0.5)) {
        for (let s = s0 + 1; s + 3 <= s1; s += 6) {
          if (r.kind === 'avenue') {
            for (const off of [-0.18, 0.18]) top(yellow, r.c + off - 0.06, r.c + off + 0.06, 0.07, s, s + 3, 0xffffff);
          } else if (r.dir === 'ns') top(paint, r.c - 0.07, r.c + 0.07, 0.07, s, s + 3, 0xffffff);
          else top(paint, s, s + 3, 0.07, r.c - 0.07, r.c + 0.07, 0xffffff);
        }
        // calçadas (caixas baixas dos dois lados)
        if (r.side > 0) for (const sd of [-1, 1]) {
          const i0 = r.c + sd * r.half, i1 = r.c + sd * (r.half + r.side);
          const lo = Math.min(i0, i1), hi = Math.max(i0, i1);
          if (r.dir === 'ns') { top(walk, lo, hi, 0.15, s0, s1, 0xb3afa6); walk.quad([sd > 0 ? lo : hi, 0, s1], [sd > 0 ? lo : hi, 0, s0], [sd > 0 ? lo : hi, 0.15, s0], [sd > 0 ? lo : hi, 0.15, s1], null, 0x9e9b94); add({ type: 'floor', minX: lo, maxX: hi, minZ: s0, maxZ: s1, y: 0.15 }); }
          else { top(walk, s0, s1, 0.15, lo, hi, 0xb3afa6); add({ type: 'floor', minX: s0, maxX: s1, minZ: lo, maxZ: hi, y: 0.15 }); }
        }
      }
    }
    // faixas de pedestre no centro
    for (const c of cross) {
      if (!c.ns.cw || !c.ew.cw) continue;
      for (let k = -c.hx + 0.4; k < c.hx - 0.3; k += 0.9) {
        top(paint, c.x + k, c.x + k + 0.5, 0.07, c.z - c.hz - 3.2, c.z - c.hz - 0.4, 0xffffff);
        top(paint, c.x + k, c.x + k + 0.5, 0.07, c.z + c.hz + 0.4, c.z + c.hz + 3.2, 0xffffff);
      }
      for (let k = -c.hz + 0.4; k < c.hz - 0.3; k += 0.9) {
        top(paint, c.x - c.hx - 3.2, c.x - c.hx - 0.4, 0.075, c.z + k, c.z + k + 0.5, 0xffffff);
        top(paint, c.x + c.hx + 0.4, c.x + c.hx + 3.2, 0.075, c.z + k, c.z + k + 0.5, 0xffffff);
      }
    }
    const asphaltTex = asphaltTexture(R);
    // uv das ruas em metros/8
    const fixUV = (g) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8); return g; };
    scene.add(new THREE.Mesh(fixUV(asphalt.build()), new THREE.MeshLambertMaterial({ map: asphaltTex })));
    scene.add(new THREE.Mesh(dirt.build(), new THREE.MeshLambertMaterial({ color: 0x9c7b52 })));
    const pm = paint.mesh(new THREE.MeshLambertMaterial({ color: 0xf2f2f2 })), ym = yellow.mesh(new THREE.MeshLambertMaterial({ color: 0xf2c230 }));
    pm.userData.paint = ym.userData.paint = true; // faixas: no celular somem aos poucos de longe
    scene.add(pm); scene.add(ym);
    scene.add(walk.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

  }

  /* ---------------- construção ---------------- */
  function build(scene, add, mapItems) {
    const R = U.rng(777);
    const out = { trees: [], parked: [], routes: [], walkers: [], circles: [], areas: [] };
    const roads = layoutRoads();
    const cross = crossings(roads);
    out.roads = roads;
    mapItems.allRoads = roads;

    buildRoads(scene, roads, cross, add, mapItems, R);

    /* ---- prédios do centro ---- */
    const wt = windowTextures(R);
    const bMat = new THREE.MeshLambertMaterial({ map: wt.map, emissiveMap: wt.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
    TOD.on(() => { bMat.emissiveIntensity = TOD.pick(0, 0.55, 1); });
    const bW = new Merger(), bRoof = new Merger();
    const TINTS = [0xf2ead8, 0xdfe3e6, 0xc9d3dc, 0xe9c9b4, 0xf5f0e6, 0xd8cfc0, 0xbfc8cf, 0xe6dccb];
    const ROUND = { '1,3': 1, '3,1': 1, '4,5': 1, '0,4': 1 };
    // prédios vazados (o drone entra): tipo de vão de cada um
    const HOL = { '1,0': ['tunelX', 'túnel'], '2,0': ['tunelZ', 'túnel'], '3,2': ['andar', 'andar aberto'], '2,4': ['L', 'corredor em L'], '4,1': ['atrio', 'átrio'], '0,5': ['S', 'chaminé'] };
    const bIn = new Merger();
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 6; j++) {
        const cx = 70 + 30 * i, cz = -70 - 30 * j, s = 9;
        if ((i === 2 && j === 2) || (i === 3 && j === 4)) continue; // praças
        let h = 8 + Math.floor(R() * 38);
        if (i === 0 && j === 1) h = 15; // prédio do heliponto
        const hol = HOL[i + ',' + j];
        if (hol) h = Math.max(h, 18);
        const tint = TINTS[Math.floor(R() * TINTS.length)];
        const ou = Math.floor(R() * 8) / 8, ov = Math.floor(R() * 8) / 8;
        if (ROUND[i + ',' + j]) {
          const r = 8.5, segs = 28;
          const g = new THREE.CylinderGeometry(r, r, h, segs, 1, true);
          const uv = g.attributes.uv;
          const circ = 2 * Math.PI * r;
          for (let k = 0; k < uv.count; k++) uv.setXY(k, ou + uv.getX(k) * Math.round(circ / 3) / 8, ov + uv.getY(k) * h / 3.2 / 8);
          bW.add(g, mat(cx, h / 2, cz), tint);
          bRoof.add(new THREE.CircleGeometry(r, segs), mat(cx, h, cz, 0, 1, 1, 1, -Math.PI / 2), 0x8a8d90);
          bRoof.add(new THREE.CylinderGeometry(r + 0.2, r + 0.2, 0.8, segs, 1, true), mat(cx, h + 0.4, cz), 0xb0b3b6);
          add({ type: 'frustum', x: cx, z: cz, y0: 0, y1: h, r0: r, r1: r, flat: true, label: 'prédio' });
          mapItems.circles.push({ x: cx, z: cz, r });
        } else if (hol) {
          const k = Hollow.kind(hol[0], cx, cz, s, h);
          Hollow.block(add, { x0: cx - s, x1: cx + s, z0: cz - s, z1: cz + s, h, voids: k.voids, outer: bW, inner: bIn, roof: bRoof, tint, cw: 24, ch: 25.6, ou, ov, label: 'prédio' });
          walls(bRoof, cx - s - 0.05, cx + s + 0.05, h, h + 0.7, cz - s - 0.05, cz + s + 0.05, 1, 1, 0xb0b3b6);
          mapItems.boxes.push({ minX: cx - s, maxX: cx + s, minZ: cz - s, maxZ: cz + s });
          (mapItems.open = mapItems.open || []).push({ minX: cx - s, maxX: cx + s, minZ: cz - s, maxZ: cz + s });
          Hollow.register('Prédio (' + hol[1] + ')', k.gates, k.top);
        } else {
          walls(bW, cx - s, cx + s, 0, h, cz - s, cz + s, 24, 25.6, tint, ou, ov); // célula 3 x 3,2 m, 8 células na textura
          top(bRoof, cx - s, cx + s, h, cz - s, cz + s, 0x8a8d90);
          // mureta
          walls(bRoof, cx - s - 0.05, cx + s + 0.05, h, h + 0.7, cz - s - 0.05, cz + s + 0.05, 1, 1, 0xb0b3b6);
          const o = add({ type: 'box', minX: cx - s, maxX: cx + s, minY: 0, maxY: h, minZ: cz - s, maxZ: cz + s, label: 'prédio' });
          mapItems.boxes.push(o);
        }
        // coisas no telhado (menos no prédio do heliponto)
        if (!(i === 0 && j === 1)) {
          if (hol) { if (R() < 0.7) { R(); R(); } if (R() < 0.6) { R(); R(); } if (h > 30 && R() < 0.6) { R(); R(); } continue; } // mesmo sorteio, sem nada no teto
          if (R() < 0.7) { // caixa d'água redonda
            const tx = cx + (R() - 0.5) * 8, tz = cz + (R() - 0.5) * 8;
            bRoof.add(new THREE.CylinderGeometry(1.4, 1.4, 2.4, 20), mat(tx, h + 1.2, tz), 0x9fb3c0);
            bRoof.add(new THREE.SphereGeometry(1.4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(tx, h + 2.4, tz, 0, 1, 0.35, 1), 0x9fb3c0);
            add({ type: 'frustum', x: tx, z: tz, y0: h, y1: h + 2.9, r0: 1.4, r1: 1.4, label: "caixa d'água" });
          }
          if (R() < 0.6) { // ar-condicionado
            const ax = cx + (R() - 0.5) * 10, az = cz + (R() - 0.5) * 10;
            bRoof.add(new THREE.BoxGeometry(1.6, 1, 1.2), mat(ax, h + 0.5, az), 0xd0d0d0);
            add({ type: 'box', minX: ax - 0.8, maxX: ax + 0.8, minY: h, maxY: h + 1, minZ: az - 0.6, maxZ: az + 0.6, label: 'ar-condicionado' });
          }
          if (h > 30 && R() < 0.6) { // antena
            const ax = cx + (R() - 0.5) * 6, az = cz + (R() - 0.5) * 6;
            bRoof.add(new THREE.CylinderGeometry(0.06, 0.1, 7, 8), mat(ax, h + 3.5, az), 0x555555);
            add({ type: 'frustum', x: ax, z: az, y0: h, y1: h + 7, r0: 0.1, r1: 0.06, label: 'antena' });
          }
        }
      }
    }
    scene.add(bW.mesh(bMat));
    scene.add(bIn.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(bRoof.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));

    /* ---- praças ---- */
    const park = new Merger();
    // praça do chafariz (130,-130)
    top(park, 121, 139, 0.05, -139, -121, 0x7fae5a);
    park.add(new THREE.RingGeometry(5.2, 6.4, 40), mat(130, 0.08, -130, 0, 1, 1, 1, -Math.PI / 2), 0xd8d2c4);
    park.add(new THREE.CylinderGeometry(4.2, 4.4, 0.7, 40), mat(130, 0.35, -130), 0xcfc8b8);
    park.add(new THREE.CircleGeometry(3.9, 40), mat(130, 0.66, -130, 0, 1, 1, 1, -Math.PI / 2), 0x5fa8d8);
    park.add(new THREE.CylinderGeometry(0.45, 0.6, 2.2, 20), mat(130, 1.1, -130), 0xcfc8b8);
    park.add(new THREE.SphereGeometry(0.9, 20, 12), mat(130, 2.4, -130, 0, 1, 0.5, 1), 0x8fc8ec);
    add({ type: 'frustum', x: 130, z: -130, y0: 0, y1: 0.7, r0: 4.4, r1: 4.2, flat: true, label: 'chafariz' });
    add({ type: 'frustum', x: 130, z: -130, y0: 0.7, y1: 2.8, r0: 0.9, r1: 0.9, label: 'chafariz' });
    for (const a of [0, 1, 2, 3]) { // bancos virados para o chafariz
      const ang = a * Math.PI / 2 + Math.PI / 4, bx = 130 + Math.cos(ang) * 7.4, bz = -130 + Math.sin(ang) * 7.4;
      bench(park, add, bx, bz, ang - Math.PI / 2, true);
      out.trees.push({ x: 130 + Math.cos(ang + 0.4) * 8.5, z: -130 + Math.sin(ang + 0.4) * 8.5, kind: 'round', trunkH: 2.2, top: 7, rad: 2.2 });
    }
    out.circles.push({ x: 130, z: -130, r: 5.8 });
    out.areas.push({ minX: 121, maxX: 139, minZ: -139, maxZ: -121, color: 'rgba(110,170,80,.6)' });
    // parque (160,-190)
    top(park, 151, 169, 0.05, -199, -181, 0x7fae5a);
    park.add(new THREE.RingGeometry(3.5, 4.6, 36), mat(160, 0.08, -190, 0, 1, 1, 1, -Math.PI / 2), 0xd8d2c4);
    for (const [tx, tz] of [[154, -184], [166, -184], [154, -196], [166, -196], [160, -183], [160, -197]]) out.trees.push({ x: tx, z: tz, kind: R() < 0.5 ? 'round' : 'pine', trunkH: 2, top: 7 + R() * 4, rad: 1.8 + R() });
    out.areas.push({ minX: 151, maxX: 169, minZ: -199, maxZ: -181, color: 'rgba(110,170,80,.6)' });
    out.circles.push({ x: 160, z: -190, r: 4 });
    scene.add(park.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---- postes de luz ---- */
    const poles = new Merger(), heads = new Merger(), pools = new Merger();
    const lamp = (px, pz, dirx, dirz) => { // poste na calçada com braço apontando para a rua
      const H = 7, L = 1.6;
      poles.add(new THREE.CylinderGeometry(0.07, 0.11, H, 10), mat(px, H / 2, pz), 0x5a5f63);
      const hx = px + dirx * L, hz = pz + dirz * L;
      poles.add(new THREE.CylinderGeometry(0.05, 0.05, L, 8), mat((px + hx) / 2, H - 0.1, (pz + hz) / 2, Math.atan2(dirx, dirz), 1, 1, 1, Math.PI / 2), 0x5a5f63);
      heads.add(new THREE.SphereGeometry(0.32, 16, 8), mat(hx, H - 0.25, hz, 0, 1, 0.38, 1), 0xffffff);
      pools.add(new THREE.CircleGeometry(6.5, 24), mat(hx, 0.09, hz, 0, 1, 1, 1, -Math.PI / 2), 0xffffff);
      add({ type: 'frustum', x: px, z: pz, y0: 0, y1: H, r0: 0.11, r1: 0.07, label: 'poste de luz' });
      add({ type: 'seg', ax: px, ay: H - 0.1, az: pz, bx: hx, by: H - 0.25, bz: hz, r: 0.15, label: 'poste de luz' });
    };
    for (const r of roads) {
      if (r.kind === 'dirt' || !r.lamps) continue;
      const step = r.industrial ? 36 : r.c > 0 && r.dir === 'ew' && r.c > 40 ? 40 : r.kind === 'avenue' ? 26 : 30;
      let k = 0;
      for (const [s0, s1] of freeRanges(r, cross, 5)) {
        for (let s = s0 + 4; s < s1 - 3; s += step) {
          const sd = r.kind === 'avenue' ? 1 : (k++ % 2 ? 1 : -1);
          const off = r.half + Math.max(0.5, r.side * 0.45);
          if (r.dir === 'ns') lamp(r.c + sd * off, s, -sd, 0);
          else lamp(s, r.c + sd * off, 0, -sd);
          if (r.kind === 'avenue') lamp(r.c - off, s + step / 2 < s1 ? s + step / 2 : s, 1, 0);
        }
      }
    }
    scene.add(poles.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const headMat = new THREE.MeshLambertMaterial({ color: 0xdedede, emissive: 0xfff1c4, emissiveIntensity: 0 });
    scene.add(heads.mesh(headMat));
    const poolMat = new THREE.MeshBasicMaterial({ map: U.glowTexture('rgba(255,225,160,.55)', 'rgba(255,210,140,.22)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const poolMesh = pools.mesh(poolMat);
    scene.add(poolMesh);
    TOD.on(() => { headMat.emissiveIntensity = TOD.pick(0, 0.8, 1.2); poolMesh.visible = TOD.mode !== 'day'; poolMat.opacity = TOD.pick(0, 0.5, 1); });

    /* ---- bairro de casas ---- */
    const hm = newHouseMergers(), drive = new Merger();
    // casas abertas (o drone entra pela porta da frente e sai no fundo): número da casa → andares
    const OPEN = { 2: 1, 13: 2, 22: 1, 37: 2, 50: 1 };
    let nHouse = 0;
    for (let k = 0; k < NB_X.length - 1; k++) {
      for (let l = 0; l < NB_Z.length - 1; l++) {
        const bx0 = NB_X[k] + (k === 0 ? 6 : 5), bx1 = NB_X[k + 1] - 5;
        const bz0 = NB_Z[l] + 5, bz1 = NB_Z[l + 1] - 5;
        const mx = (bx0 + bx1) / 2, mz = (bz0 + bz1) / 2;
        for (const [lx0, lx1] of [[bx0, mx], [mx, bx1]]) {
          for (const [lz0, lz1, front] of [[bz0, mz, -1], [mz, bz1, 1]]) {
            const w = 7.5 + R() * 2.5, d = 6.5 + R() * 2;
            const floors = R() < 0.3 ? 2 : 1;
            const cx = (lx0 + lx1) / 2 + (R() - 0.5) * 2;
            const cz = front < 0 ? lz0 + 3.5 + d / 2 : lz1 - 3.5 - d / 2;
            const op = OPEN[nHouse++];
            const h = house(op ? newHouseMergers() : hm, R, { x: cx, z: cz, w, d, floors, front }); // a aberta sorteia igual, mas é desenhada à parte
            if (op) openHouse(hm, add, h, op, front, 'Casa do bairro', mapItems);
            else houseObstacles(add, h, 'casa');
            mapItems.boxes.push({ minX: h.x0, maxX: h.x1, minZ: h.z0, maxZ: h.z1 });
            // garagem com carro ao lado
            const sideX = cx + (w / 2 + 1.8) * (R() < 0.5 ? -1 : 1);
            if (Math.abs(sideX - (lx0 + lx1) / 2) < (lx1 - lx0) / 2 - 1.5) {
              const za = front < 0 ? lz0 - 1.5 : cz, zb = front < 0 ? cz : lz1 + 1.5;
              top(drive, sideX - 1.4, sideX + 1.4, 0.04, Math.min(za, zb), Math.max(za, zb), 0xbdb8ae);
              if (R() < 0.6) out.parked.push({ x: sideX, z: front < 0 ? lz0 + 3 : lz1 - 3, heading: front < 0 ? 0 : Math.PI });
            }
            if (R() < 0.6) { const tr = { x: (lx0 + lx1) / 2 + (R() - 0.5) * 6, z: front < 0 ? lz1 - 2.5 : lz0 + 2.5, kind: R() < 0.7 ? 'round' : 'pine', trunkH: 1.6, top: 5 + R() * 3, rad: 1.4 + R() * 0.8 }; if (!op) out.trees.push(tr); } // casa aberta: quintal do fundo livre
          }
        }
      }
    }
    addHouseMeshes(scene, hm, houseMaterials());
    scene.add(drive.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---- carros estacionados no centro ---- */
    for (const zc of [-115, -175]) {
      const r = roads.find((q) => q.dir === 'ew' && q.c === zc);
      for (const [s0, s1] of freeRanges(r, cross, 2)) {
        for (let s = s0 + 3; s < s1 - 3; s += 6.5) {
          if (R() < 0.55) out.parked.push({ x: s, z: zc - 2.9, heading: Math.PI / 2 });
          if (R() < 0.55) out.parked.push({ x: s, z: zc + 2.9, heading: -Math.PI / 2 });
        }
      }
    }

    /* ---- rotas de carros (mão à direita) ---- */
    out.routes.push({ pts: [[85, -85], [205, -85], [205, -205], [85, -205]], loop: true, cars: 5, speed: 10, lane: 2 });
    out.routes.push({ pts: [[55, -145], [205, -145]], loop: false, cars: 3, speed: 9, lane: 2 });
    out.routes.push({ pts: [[55, -55], [205, -55]], loop: false, cars: 3, speed: 9, lane: 2 });
    out.routes.push({ pts: [[55, -235], [55, 230]], loop: false, cars: 7, speed: 12, lane: 2.3 });
    out.routes.push({ pts: [[100, 95], [190, 95], [190, 185], [100, 185]], loop: true, cars: 3, speed: 8, lane: 1.7 });
    out.routes.push({ pts: [[55, 140], [235, 140]], loop: false, cars: 2, speed: 8, lane: 1.7 });
    out.routes.push({ pts: [[55, 230], [235, 230]], loop: false, cars: 2, speed: 8, lane: 1.7 });

    /* ---- pedestres nas calçadas ---- */
    for (const r of roads) {
      if (r.kind === 'dirt' || r.side <= 0 || r.industrial || r.town) continue;
      const n = r.c < 0 || r.dir === 'ns' && r.a < 0 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const sd = R() < 0.5 ? -1 : 1, off = r.half + r.side / 2;
        const len = 30 + R() * 50, s0 = r.a + R() * Math.max(1, r.b - r.a - len);
        const s1 = Math.min(r.b, s0 + len);
        const pa = r.dir === 'ns' ? [r.c + sd * off, s0] : [s0, r.c + sd * off];
        const pb = r.dir === 'ns' ? [r.c + sd * off, s1] : [s1, r.c + sd * off];
        out.walkers.push({ kind: 'line', a: pa, b: pb, y: 0.15 });
      }
    }
    for (let i = 0; i < 5; i++) out.walkers.push({ kind: 'circle', x: 130, z: -130, r: 5.8, dir: R() < 0.5 ? -1 : 1, y: 0.08 });
    for (let i = 0; i < 3; i++) out.walkers.push({ kind: 'circle', x: 160, z: -190, r: 4, dir: R() < 0.5 ? -1 : 1, y: 0.08 });

    return out;
  }

  let winMat = null;
  function windowMaterial() { // material de prédio com janelas (acende à noite), compartilhado
    if (winMat) return winMat;
    const wt = windowTextures(U.rng(31));
    winMat = new THREE.MeshLambertMaterial({ map: wt.map, emissiveMap: wt.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
    TOD.on(() => { winMat.emissiveIntensity = TOD.pick(0, 0.55, 1); });
    return winMat;
  }
  window.City = { build, house, houseObstacles, openHouse, bench, houseMaterials, newHouseMergers, addHouseMeshes, windowMaterial, freeRanges, NB_X, NB_Z, TW_X, TW_Z, IN_X, IN_Z };
})();
