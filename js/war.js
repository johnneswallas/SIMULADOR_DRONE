/* Zona de guerra (leste da indústria), cercada.
   - Trincheiras de verdade, abaixo do nível do chão (grade de células de 1,5 m): fundo, paredes de madeira, abrigos
     cobertos (dá para entrar com o drone) e um bunker de comando com corredor e salas.
   - Casamatas de concreto com seteiras e porta, tanques em posições de terra, blindados, caminhões, antiaéreas
     de cano duplo, ninhos de metralhadora, torres de vigia e uma mini cidade destruída com carros destruídos.
   - Soldados dentro e fora. Com a hostilidade ligada, depois que o drone cruza a cerca eles atiram: cada bala é
     simulada (velocidade, queda, dispersão, erro de mira e de avanço), então a chance de acertar sai da distância,
     da velocidade do drone e de ele estar parado, e não de um sorteio fixo.
   - War.impact(): ataque de drone FPV (etapa 4). Tanque só é destruído nos pontos certos (motor, anel da torre,
     escotilha); a mensagem diz o que aconteceu. Drone DJI não destrói nada. */
(function () {
  'use strict';
  const { Merger, mat, TOD } = U;
  const AREA = { x0: 310, x1: 740, z0: -740, z1: -210 };   // cerca
  const HOLE = { x0: 300, x1: 750, z0: -750, z1: -200 };   // chão próprio (alinhado à malha de 50 m do chão do mapa)
  const C = 1.5, NX = Math.round((HOLE.x1 - HOLE.x0) / C), NZ = Math.ceil((HOLE.z1 - HOLE.z0) / C);
  const QL = U.quality === 'leve' ? 0.55 : U.quality === 'medio' ? 0.8 : 1;
  const TD = 1.8, DUG = 2.4, CMD = 2.6;                     // profundidades: trincheira, abrigo, bunker de comando
  const CITY = { x0: 590, x1: 730, z0: -730, z1: -598 };
  const CITY2 = { x0: 398, x1: 548, z0: -274, z1: -220 };  // segunda cidade destruída (sudoeste)
  const SAFE = [{ x: 325, z: -610, name: 'Zona de guerra: bunker seguro (noroeste)' }, { x: 325, z: -300, name: 'Zona de guerra: bunker seguro (sudoeste)' }];
  const inCity = (x, z, m) => [CITY, CITY2].some((c) => x > c.x0 - m && x < c.x1 + m && z > c.z0 - m && z < c.z1 + m);
  // rede de estradas de terra: os veículos rodam ao acaso por ela (pontes de madeira sobre as trincheiras)
  const NODES = { a: [610, -250], b: [712, -250], c: [712, -565], d: [610, -565], e: [610, -350], f: [610, -455], g: [712, -420], h: [540, -350], i: [540, -455] };
  const EDGES = [['a', 'b'], ['b', 'g'], ['g', 'c'], ['c', 'd'], ['d', 'f'], ['f', 'e'], ['e', 'a'], ['e', 'h'], ['h', 'i'], ['i', 'f'], ['f', 'g']];
  const BRIDGES = [[560, -350, 'x'], [560, -455, 'x'], [540, -419, 'z']]; // centro e direção da estrada
  const LANE = 1.9, LOOK = 8;
  function roadDist(x, z) { // distância até a estrada mais perto
    let best = 1e9;
    for (const [p, q] of EDGES) {
      const A = NODES[p], B = NODES[q], dx = B[0] - A[0], dz = B[1] - A[1], L2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (z - A[1]) * dz) / L2));
      best = Math.min(best, Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t));
    }
    return best;
  }

  const inArea = (x, z) => x > AREA.x0 && x < AREA.x1 && z > AREA.z0 && z < AREA.z1;
  const ci = (x) => Math.floor((x - HOLE.x0) / C), cj = (z) => Math.floor((z - HOLE.z0) / C);
  const cx = (i) => HOLE.x0 + (i + 0.5) * C, cz = (j) => HOLE.z0 + (j + 0.5) * C;

  function build(scene, add, mapItems) {
    const R = U.rng(7331);
    const dynamic = [];
    const depth = new Float32Array(NX * NZ), roofed = new Uint8Array(NX * NZ);
    const D = (i, j) => (i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : depth[i + j * NX]);
    const dig = (i, j, d, roof) => { if (i < 0 || j < 0 || i >= NX || j >= NZ) return; const k = i + j * NX; if (d > depth[k]) depth[k] = d; if (roof) roofed[k] = 1; };
    const digRect = (x0, x1, z0, z1, d, roof) => { for (let i = ci(x0); i <= ci(x1 - 0.01); i++) for (let j = cj(z0); j <= cj(z1 - 0.01); j++) dig(i, j, d, roof); };
    const digSeg = (xa, za, xb, zb, d) => {
      if (Math.abs(xa - xb) < 0.01) { for (let j = cj(Math.min(za, zb)); j <= cj(Math.max(za, zb)); j++) dig(ci(xa), j, d); }
      else for (let i = ci(Math.min(xa, xb)); i <= ci(Math.max(xa, xb)); i++) dig(i, cj(za), d);
    };
    const trenchLines = [];
    const bays = [];   // posições de tiro (centro dos lances)
    // trincheira em zigue-zague (lances de 10,5 m, desvio de 4,5 m), ao longo de z (dir 'z') ou de x
    function zig(dir, c, a, b, amp) {
      let t = a, side = 0; const pts = [];
      const P = (u, v) => (dir === 'z' ? [u, v] : [v, u]);
      while (t < b - 0.1) {
        const te = Math.min(t + 10.5, b), off = c + side * amp;
        const [xa, za] = P(off, t), [xb, zb] = P(off, te);
        digSeg(xa, za, xb, zb, TD); pts.push([xa, za], [xb, zb]);
        bays.push({ x: (xa + xb) / 2, z: (za + zb) / 2, dir, side });
        if (te < b) { const [xc, zc] = P(c + (1 - side) * amp, te); digSeg(xb, zb, xc, zc, TD); }
        side = 1 - side; t = te;
      }
      trenchLines.push(pts);
    }
    zig('z', 380, -700, -250, 4.5);   // linha A
    zig('z', 560, -545, -265, 4.5);   // linha B
    zig('x', -420, 380, 468, 4.5);    // trincheira de comunicação até o bunker de comando
    zig('x', -287, 378, 567, 4.5);    // ligação entre as linhas A e B (norte)
    zig('x', -542, 378, 567, 4.5);    // ligação entre as linhas A e B (sul)

    /* ---------- abrigos cobertos (atrás dos lances do lado 0) e bunker de comando ---------- */
    const rooms = [];
    function room(x0, x1, z0, z1, d, kind) { digRect(x0, x1, z0, z1, d, true); rooms.push({ x0, x1, z0, z1, d, kind }); }
    bays.filter((b, k) => b.side === 0 && b.dir === 'z' && k % 4 === 0).forEach((b) => {
      const i = ci(b.x), j = cj(b.z);
      dig(i + 1, j, DUG, true);                                     // passagem
      const x0 = HOLE.x0 + (i + 2) * C, z0 = HOLE.z0 + (j - 1) * C;
      room(x0, x0 + 3 * C, z0, z0 + 3 * C, DUG, 'abrigo');
    });
    // bunker de comando: corredor e 4 salas
    const CB = { x0: 468, z: -420 };
    const cbI = ci(CB.x0), cbJ = cj(CB.z);
    for (let i = cbI; i <= cbI + 20; i++) for (const dj of [0, 1]) dig(i, cbJ + dj - 0, CMD, true); // corredor (2 células)
    const cbRooms = [[cbI + 2, cbI + 7, cbJ - 6, cbJ - 2, 'rádio'], [cbI + 9, cbI + 14, cbJ - 6, cbJ - 2, 'comando'], [cbI + 2, cbI + 7, cbJ + 3, cbJ + 7, 'alojamento'], [cbI + 9, cbI + 19, cbJ + 3, cbJ + 7, 'munição']];
    cbRooms.forEach(([i0, i1, j0, j1, kind]) => {
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) dig(i, j, CMD, true);
      const di = Math.floor((i0 + i1) / 2), dj = j0 < cbJ ? j1 + 1 : j0 - 1; dig(di, dj, CMD, true); // porta
      rooms.push({ x0: HOLE.x0 + i0 * C, x1: HOLE.x0 + (i1 + 1) * C, z0: HOLE.z0 + j0 * C, z1: HOLE.z0 + (j1 + 1) * C, d: CMD, kind });
    });
    rooms.push({ x0: HOLE.x0 + cbI * C, x1: HOLE.x0 + (cbI + 21) * C, z0: HOLE.z0 + cbJ * C, z1: HOLE.z0 + (cbJ + 2) * C, d: CMD, kind: 'corredor' });
    // a trincheira de comunicação desce até o corredor
    for (let i = ci(462); i < cbI; i++) dig(i, cbJ, TD);
    // segunda entrada do bunker: trincheira larga (2 células) do fim do corredor até a linha B
    for (let i = cbI + 21; i <= ci(567); i++) for (const dj of [0, 1]) dig(i, cbJ + dj, TD);
    trenchLines.push([[HOLE.x0 + (cbI + 21) * C, CB.z + 1.5], [567, CB.z + 1.5]]);

    /* ---------- física do chão escavado: fundos (pit) e terra em volta (caixas) ---------- */
    let nPit = 0, nWall = 0;
    (function physics() {
      // fundos: faixas por linha, unidas entre linhas iguais
      const open = new Map();
      const flush = (key) => { const o = open.get(key); add({ type: 'pit', minX: HOLE.x0 + o.i0 * C, maxX: HOLE.x0 + (o.i1 + 1) * C, minZ: HOLE.z0 + o.j0 * C, maxZ: HOLE.z0 + (o.j1 + 1) * C, y: -o.d }); nPit++; open.delete(key); };
      const wopen = new Map();
      const wflush = (key) => { const o = wopen.get(key); add({ type: 'box', minX: HOLE.x0 + o.i0 * C, maxX: HOLE.x0 + (o.i1 + 1) * C, minZ: HOLE.z0 + o.j0 * C, maxZ: HOLE.z0 + (o.j1 + 1) * C, minY: -o.lo, maxY: -o.d, label: o.d > 0 ? 'degrau' : 'parede da trincheira' }); nWall++; wopen.delete(key); };
      for (let j = 0; j < NZ; j++) {
        const seen = new Set(), wseen = new Set();
        let i = 0;
        while (i < NX) {
          const d = D(i, j);
          if (d > 0) { let e = i; while (e + 1 < NX && D(e + 1, j) === d) e++; const key = i + ':' + e + ':' + d; seen.add(key); const o = open.get(key); if (o && o.j1 === j - 1) o.j1 = j; else { if (o) flush(key); open.set(key, { i0: i, i1: e, j0: j, j1: j, d }); } i = e + 1; continue; }
          i++;
        }
        // terra: célula mais rasa que algum vizinho (8 em volta) vira coluna até o fundo do vizinho
        i = 0;
        while (i < NX) {
          const lo = (ii) => { let m = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) m = Math.max(m, D(ii + a, j + b)); return m; };
          const d = D(i, j), l = lo(i);
          if (l > d + 0.01) { let e = i; while (e + 1 < NX && D(e + 1, j) === d && Math.abs(lo(e + 1) - l) < 0.01) e++; const key = i + ':' + e + ':' + d + ':' + l; wseen.add(key); const o = wopen.get(key); if (o && o.j1 === j - 1) o.j1 = j; else { if (o) wflush(key); wopen.set(key, { i0: i, i1: e, j0: j, j1: j, d, lo: l }); } i = e + 1; continue; }
          i++;
        }
        for (const k of [...open.keys()]) if (!seen.has(k)) flush(k);
        for (const k of [...wopen.keys()]) if (!wseen.has(k)) wflush(k);
      }
      for (const k of [...open.keys()]) flush(k);
      for (const k of [...wopen.keys()]) wflush(k);
    })();

    /* ---------- desenho do chão: lama/capim, buracos das trincheiras, paredes de madeira ---------- */
    const mudTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
      g.fillStyle = '#6b6440'; g.fillRect(0, 0, 256, 256);
      for (let k = 0; k < 2600; k++) { const v = Math.random(); g.fillStyle = v < 0.5 ? 'rgba(80,70,45,.35)' : v < 0.8 ? 'rgba(110,112,70,.3)' : 'rgba(60,52,38,.35)'; g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 6, 2 + Math.random() * 6); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
    })();
    const groundM = new Merger(), wallM = new Merger(), innerM = new Merger();
    const UVS = 12; // a textura repete a cada 12 m
    const gq = (x0, x1, z0, z1, y, col) => groundM.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0 / UVS, -z1 / UVS, x1 / UVS, -z0 / UVS], col);
    const TILE = 20; // células por bloco
    for (let ti = 0; ti < NX; ti += TILE) for (let tj = 0; tj < NZ; tj += TILE) {
      const i1 = Math.min(NX, ti + TILE), j1 = Math.min(NZ, tj + TILE);
      let any = false;
      for (let i = ti; i < i1 && !any; i++) for (let j = tj; j < j1; j++) if (D(i, j) > 0) { any = true; break; }
      const X0 = HOLE.x0 + ti * C, X1 = Math.min(HOLE.x1, HOLE.x0 + i1 * C), Z0 = HOLE.z0 + tj * C, Z1 = Math.min(HOLE.z1, HOLE.z0 + j1 * C);
      if (!any) { gq(X0, X1, Z0, Z1, 0.01, 0xffffff); continue; }
      for (let j = tj; j < j1; j++) {
        let i = ti;
        while (i < i1) { if (D(i, j) > 0) { i++; continue; } let e = i; while (e + 1 < i1 && D(e + 1, j) === 0) e++; gq(HOLE.x0 + i * C, HOLE.x0 + (e + 1) * C, HOLE.z0 + j * C, Math.min(HOLE.z1, HOLE.z0 + (j + 1) * C), 0.01, 0xffffff); i = e + 1; }
      }
    }
    // fundo e paredes de cada célula escavada
    const PL = [0x6e5638, 0x7a5f3c, 0x664f33];
    for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) {
      const d = D(i, j); if (!d) continue;
      const k = i + j * NX, x0 = HOLE.x0 + i * C, x1 = x0 + C, z0 = HOLE.z0 + j * C, z1 = z0 + C, y = -d;
      const inside = roofed[k], M = inside ? innerM : wallM;
      const floorCol = inside ? 0x3a352c : (i + j) % 2 ? 0x5a4a35 : 0x524430;
      M.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], null, floorCol);
      const top = (dn) => -dn;
      const col = inside ? 0x4a4640 : PL[(i * 7 + j * 3) % 3];
      const n = [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]];
      n.forEach(([a, b], s) => {
        const dn = D(a, b); if (dn >= d - 0.01) return;
        const yt = top(dn);
        if (s === 0) M.quad([x0, y, z1], [x0, y, z0], [x0, yt, z0], [x0, yt, z1], null, col);        // parede em x0 (olha +x)
        else if (s === 1) M.quad([x1, y, z0], [x1, y, z1], [x1, yt, z1], [x1, yt, z0], null, col);   // em x1 (olha -x)
        else if (s === 2) M.quad([x0, y, z0], [x1, y, z0], [x1, yt, z0], [x0, yt, z0], null, col);   // em z0 (olha +z)
        else M.quad([x1, y, z1], [x0, y, z1], [x0, yt, z1], [x1, yt, z1], null, col);                // em z1 (olha -z)
      });
      if (inside) innerM.quad([x0, -0.06, z0], [x1, -0.06, z0], [x1, -0.06, z1], [x0, -0.06, z1], null, 0x2e2b26); // teto
    }
    const gMat = new THREE.MeshLambertMaterial({ map: mudTex, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    scene.add(groundM.mesh(gMat));
    scene.add(wallM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    const innerMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    scene.add(innerM.mesh(innerMat));
    TOD.on(() => innerMat.color.setHex(TOD.pick(0xffffff, 0xcfcfcf, 0x8a8a8a)));

    /* ---------- tetos de terra dos abrigos (laje + monte), luminárias e móveis lá dentro ---------- */
    const sm = new Merger(), lampM = new Merger(), deco = new Merger();
    const box = (m, x0, x1, y0, y1, z0, z1, col, label, collide) => {
      m.add(BOXG, mat((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, x1 - x0, y1 - y0, z1 - z0), col);
      if (collide !== false) add({ type: 'box', minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1, label });
    };
    const BOXG = new THREE.BoxGeometry(1, 1, 1), CYLG = new THREE.CylinderGeometry(1, 1, 1, 10);
    // laje por cima de cada área coberta (+1 célula de beirada); "cover" = conta como teto para o GPS
    const covered = [];
    rooms.forEach((r) => covered.push([r.x0 - C, r.x1 + C, r.z0 - C, r.z1 + C]));
    covered.forEach(([x0, x1, z0, z1]) => {
      add({ type: 'box', minX: x0, maxX: x1, minY: -0.05, maxY: 0.7, minZ: z0, maxZ: z1, label: 'teto do abrigo', cover: true });
      sm.add(BOXG, mat((x0 + x1) / 2, 0.33, (z0 + z1) / 2, 0, x1 - x0, 0.75, z1 - z0), 0x5e5a3c);
      // monte de terra em volta (só aparência)
      const e = 1.6;
      sm.quad([x0 - e, 0.02, z1 + e], [x1 + e, 0.02, z1 + e], [x1, 0.7, z1], [x0, 0.7, z1], null, 0x6a6342);
      sm.quad([x1 + e, 0.02, z0 - e], [x0 - e, 0.02, z0 - e], [x0, 0.7, z0], [x1, 0.7, z0], null, 0x6a6342);
      sm.quad([x0 - e, 0.02, z0 - e], [x0 - e, 0.02, z1 + e], [x0, 0.7, z1], [x0, 0.7, z0], null, 0x645d3e);
      sm.quad([x1 + e, 0.02, z1 + e], [x1 + e, 0.02, z0 - e], [x1, 0.7, z0], [x1, 0.7, z1], null, 0x645d3e);
      for (let k = 0; k < 6; k++) sm.add(BOXG, mat(x0 + R() * (x1 - x0), 0.78, z0 + R() * (z1 - z0), R() * 3, 0.6, 0.16, 0.35), 0x8a8060); // sacos de areia soltos
    });
    const roomSoldiers = [];
    rooms.forEach((r) => {
      const y = -r.d, mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2;
      lampM.add(BOXG, mat(mx, -0.2, mz, 0, 0.3, 0.12, 0.3), 0xffffff);
      if (r.kind === 'corredor') { for (let x = r.x0 + 6; x < r.x1; x += 8) lampM.add(BOXG, mat(x, -0.2, mz, 0, 0.3, 0.12, 0.3), 0xffffff); return; }
      const w = r.x1 - r.x0, dd = r.z1 - r.z0;
      if (r.kind === 'abrigo' || r.kind === 'alojamento') {
        // beliches encostados numa parede
        const bx = r.x1 - 0.5;
        for (const lvl of [0.45, 1.35]) box(innerM, bx - 0.45, bx + 0.45, y + lvl, y + lvl + 0.12, r.z0 + 0.3, r.z0 + 2.3, 0x4d4a3a, 'beliche');
        for (const lz of [r.z0 + 0.35, r.z0 + 2.25]) box(innerM, bx - 0.45, bx + 0.45, y, y + 1.5, lz - 0.05, lz + 0.05, 0x3a3a30, 'beliche', false);
        box(innerM, mx - 0.6, mx + 0.4, y, y + 0.75, mz - 0.4, mz + 0.4, 0x6b4f33, 'mesa');
        box(innerM, r.x0 + 0.2, r.x0 + 0.9, y, y + 0.5, r.z1 - 1.2, r.z1 - 0.3, 0x4a5a2a, 'caixa de munição');
        roomSoldiers.push({ x: mx - 0.1, z: mz + 0.8, y, pose: 'sit', h: Math.PI }, { x: bx, z: r.z0 + 1.3, y: y + 0.6, pose: 'lie', h: 0 });
        if (r.kind === 'alojamento') roomSoldiers.push({ x: mx - 1, z: mz - 0.6, y, pose: 'stand', h: 0.4 });
      } else if (r.kind === 'rádio') {
        box(innerM, r.x0 + 0.2, r.x1 - 0.2, y, y + 0.8, r.z0 + 0.2, r.z0 + 1.0, 0x55584a, 'bancada de rádio');
        for (let k = 0; k < 4; k++) box(innerM, r.x0 + 0.8 + k * 1.7, r.x0 + 1.6 + k * 1.7, y + 0.8, y + 1.25, r.z0 + 0.3, r.z0 + 0.8, 0x2f3a2a, 'rádio', false);
        roomSoldiers.push({ x: r.x0 + 1.6, z: r.z0 + 1.6, y, pose: 'sit', h: 0 }, { x: r.x0 + 4.8, z: r.z0 + 1.6, y, pose: 'sit', h: 0 });
      } else if (r.kind === 'comando') {
        box(innerM, mx - 1.5, mx + 1.5, y, y + 0.8, mz - 0.9, mz + 0.9, 0x5a4630, 'mesa de mapas');
        innerM.add(BOXG, mat(mx, y + 0.81, mz, 0, 2.8, 0.01, 1.6), 0xc8c0a0); // mapa
        roomSoldiers.push({ x: mx - 1.2, z: mz - 1.5, y, pose: 'stand', h: 0 }, { x: mx + 1.3, z: mz + 1.5, y, pose: 'stand', h: Math.PI }, { x: mx + 2.3, z: mz, y, pose: 'stand', h: -Math.PI / 2 });
      } else if (r.kind === 'munição') {
        for (let k = 0; k < 7; k++) for (let l = 0; l < 2; l++) box(innerM, r.x0 + 0.4 + k * 2, r.x0 + 1.6 + k * 2, y, y + 0.55 + l * 0.5, r.z1 - 1.2 - l * 0.9, r.z1 - 0.4 - l * 0.9, 0x4a5a2a, 'caixas de munição');
        roomSoldiers.push({ x: mx, z: r.z0 + 1.4, y, pose: 'stand', h: Math.PI / 2 });
      }
    });
    // gerador do bunker (som)
    const gen = { x: HOLE.x0 + (cbI + 18) * C, y: -2, z: HOLE.z0 + cbJ * C + 1.5, v: 0, rpm: 1500 };
    Sfx.source('generator', gen);
    box(innerM, gen.x - 0.6, gen.x + 0.6, -CMD, -CMD + 0.9, gen.z - 0.4, gen.z + 0.4, 0x3d5a3a, 'gerador');

    /* ---------- casamatas de concreto (porta atrás, 2 seteiras na frente virada para oeste) ---------- */
    const conc = new Merger();
    const pillboxes = [[395, -640], [396, -330], [578, -480], [578, -300], [600, -560], [440, -700]];
    pillboxes.forEach(([px, pz]) => {
      const W = 6, L = 5, H = 2.5, T = 0.45, x0 = px - L / 2, x1 = px + L / 2, z0 = pz - W / 2, z1 = pz + W / 2;
      const CC = 0x8d8a80;
      // frente (x0) com seteiras de 1,6 × 0,35 m em 1,3 m de altura
      const sl = [[pz - 1.6, pz - 0.0], [pz + 0.4, pz + 2.0]];
      box(conc, x0, x0 + T, 0, 1.3, z0, z1, CC, 'casamata'); box(conc, x0, x0 + T, 1.65, H, z0, z1, CC, 'casamata');
      box(conc, x0, x0 + T, 1.3, 1.65, z0, sl[0][0], CC, 'casamata'); box(conc, x0, x0 + T, 1.3, 1.65, sl[0][1], sl[1][0], CC, 'casamata'); box(conc, x0, x0 + T, 1.3, 1.65, sl[1][1], z1, CC, 'casamata');
      // fundo (x1) com porta de 1,2 × 2 m
      box(conc, x1 - T, x1, 0, H, z0, pz - 0.6, CC, 'casamata'); box(conc, x1 - T, x1, 0, H, pz + 0.6, z1, CC, 'casamata'); box(conc, x1 - T, x1, 2.0, H, pz - 0.6, pz + 0.6, CC, 'casamata');
      box(conc, x0, x1, 0, H, z0, z0 + T, CC, 'casamata'); box(conc, x0, x1, 0, H, z1 - T, z1, CC, 'casamata');
      add({ type: 'box', minX: x0, maxX: x1, minY: H, maxY: H + 0.5, minZ: z0, maxZ: z1, label: 'teto da casamata', cover: true });
      conc.add(BOXG, mat(px, H + 0.25, pz, 0, L + 0.3, 0.5, W + 0.3), 0x7f7c72);
      // dentro: escuro, mesa e caixas; um soldado em cada seteira
      const ix0 = x0 + T, ix1 = x1 - T, iz0 = z0 + T, iz1 = z1 - T;
      innerM.quad([ix0, 0.02, iz1], [ix1, 0.02, iz1], [ix1, 0.02, iz0], [ix0, 0.02, iz0], null, 0x3d3a34);
      innerM.quad([ix0, H - 0.01, iz0], [ix1, H - 0.01, iz0], [ix1, H - 0.01, iz1], [ix0, H - 0.01, iz1], null, 0x34322e);
      box(innerM, ix1 - 1.4, ix1 - 0.2, 0, 0.6, iz0 + 0.2, iz0 + 1.0, 0x4a5a2a, 'caixas', true);
      lampM.add(BOXG, mat(px, H - 0.1, pz, 0, 0.25, 0.1, 0.25), 0xffffff);
      roomSoldiers.push({ x: x0 + T + 0.5, z: pz - 0.8, y: 0, pose: 'aim', h: -Math.PI / 2, slit: true, wx: x0, wz: pz - 0.8 }, { x: x0 + T + 0.5, z: pz + 1.2, y: 0, pose: 'aim', h: -Math.PI / 2, slit: true, wx: x0, wz: pz + 1.2 });
      mapItems.boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1 });
    });
    scene.add(conc.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- sacos de areia nos lances de tiro e ninhos de metralhadora ---------- */
    const bagM = new Merger();
    const sandbags = (x0, x1, z0, z1, h, label) => {
      if (BRIDGES.some(([bx, bz]) => Math.abs((x0 + x1) / 2 - bx) < 10 && Math.abs((z0 + z1) / 2 - bz) < 5)) return; // não fica embaixo da ponte
      const lx = x1 - x0, lz = z1 - z0, along = lx > lz;
      for (let y = 0; y < h - 0.01; y += 0.22) for (let t = 0; t < (along ? lx : lz) - 0.01; t += 0.6) {
        const o = (Math.round(y / 0.22) % 2) * 0.3;
        const tt = Math.min(t + o, (along ? lx : lz) - 0.3);
        bagM.add(BOXG, mat(along ? x0 + tt + 0.3 : (x0 + x1) / 2, y + 0.11, along ? (z0 + z1) / 2 : z0 + tt + 0.3, (R() - 0.5) * 0.1, along ? 0.58 : Math.max(0.4, lx), 0.21, along ? Math.max(0.4, lz) : 0.58), [0x8a7f5a, 0x7d7352, 0x948962][Math.floor(R() * 3)]);
      }
      add({ type: 'box', minX: x0, maxX: x1, minY: 0, maxY: h, minZ: z0, maxZ: z1, label: label || 'sacos de areia' });
    };
    // posições de tiro (soldado em cima do caixote); não no lance que tem a entrada de um abrigo (o teto passa por cima)
    const fireBays = bays.filter((b, k) => b.dir === 'z' && k % 3 === 1 && !(b.side === 0 && k % 4 === 0));
    fireBays.forEach((b) => { const fx = HOLE.x0 + ci(b.x) * C; sandbags(fx - 0.6, fx, b.z - 2, b.z + 2, 0.66); });
    // bunkers seguros (sem teto): paredes de sacos de areia, entrada pelo oeste, heliponto no meio.
    // Lá dentro ninguém atira no drone; pousar com os motores desligados recarrega a carga.
    const padM = new Merger();
    SAFE.forEach((s) => {
      const x0 = s.x - 8, x1 = s.x + 8, z0 = s.z - 8, z1 = s.z + 8, H = 2.2;
      sandbags(x1 - 0.7, x1, z0, z1, H + 0.4, 'bunker seguro');                 // frente (leste, para o inimigo): mais alta
      sandbags(x0, x1 - 0.7, z0, z0 + 0.7, H, 'bunker seguro'); sandbags(x0, x1 - 0.7, z1 - 0.7, z1, H, 'bunker seguro');
      sandbags(x0, x0 + 0.7, z0 + 0.7, s.z - 2.5, H, 'bunker seguro'); sandbags(x0, x0 + 0.7, s.z + 2.5, z1 - 0.7, H, 'bunker seguro'); // entrada no oeste
      padM.add(new THREE.CircleGeometry(3, 28), mat(s.x, 0.03, s.z, 0, 1, 1, 1, -Math.PI / 2), 0x5a5a50);
      padM.add(new THREE.RingGeometry(2.6, 2.85, 28), mat(s.x, 0.035, s.z, 0, 1, 1, 1, -Math.PI / 2), 0xe8e0c0);
      padM.add(BOXG, mat(s.x - 0.75, 0.04, s.z, 0, 0.3, 0.01, 2.2), 0xe8e0c0); padM.add(BOXG, mat(s.x + 0.75, 0.04, s.z, 0, 0.3, 0.01, 2.2), 0xe8e0c0); padM.add(BOXG, mat(s.x, 0.04, s.z, 0, 1.5, 0.01, 0.3), 0xe8e0c0);
      // caixas de munição e bancada de recarga encostadas na parede
      padM.add(BOXG, mat(s.x - 4, 0.45, z0 + 1.4, 0, 2.4, 0.9, 1), 0x4a5a2a); add({ type: 'box', minX: s.x - 5.2, maxX: s.x - 2.8, minY: 0, maxY: 0.9, minZ: z0 + 0.9, maxZ: z0 + 1.9, label: 'bancada de recarga' });
      padM.add(BOXG, mat(s.x + 4, 0.3, z1 - 1.3, 0.2, 1.2, 0.6, 0.8), 0x5a6a32); add({ type: 'box', minX: s.x + 3.3, maxX: s.x + 4.7, minY: 0, maxY: 0.6, minZ: z1 - 1.8, maxZ: z1 - 0.8, label: 'caixa de munição' });
      mapItems.areas.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, color: 'rgba(60,170,90,.55)' });
    });
    scene.add(padM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
    const mgNests = [[392, -480], [392, -600], [566, -400], [568, -330]];
    mgNests.forEach(([x, z]) => { sandbags(x - 2.4, x - 1.8, z - 2.4, z + 2.4, 1.1, 'ninho de metralhadora'); sandbags(x - 1.8, x + 1.8, z - 2.4, z - 1.8, 1.1, 'ninho de metralhadora'); sandbags(x - 1.8, x + 1.8, z + 1.8, z + 2.4, 1.1, 'ninho de metralhadora'); });

    /* ---------- obstáculos antitanque, crateras e arame farpado ---------- */
    const trap = new Merger();
    for (let z = -690; z <= -270; z += 3.2) { // dentes de dragão na frente da linha A
      if (R() < 0.12) continue;
      trap.add(new THREE.CylinderGeometry(0.12, 0.65, 1.1, 4), mat(352, 0.55, z, Math.PI / 4), 0x9a978e);
      add({ type: 'frustum', x: 352, z, y0: 0, y1: 1.1, r0: 0.6, r1: 0.12, label: 'dente de dragão' });
    }
    for (let k = 0; k < 40; k++) { // ouriços de aço
      const x = 335 + R() * 35, z = -700 + R() * 440;
      if (SAFE.some((s) => Math.abs(z - s.z) < 14 && x < 350)) continue; // na frente dos bunkers seguros
      for (let a = 0; a < 3; a++) trap.add(BOXG, mat(x, 0.6, z, a * Math.PI / 3, 0.12, 0.12, 1.9, 0.6, 0), 0x3b3a36);
      add({ type: 'sphere', x, y: 0.6, z, r: 0.8, label: 'ouriço antitanque' });
    }
    // arame farpado em espiral (visual) com colisão fina
    const wireG = new THREE.TorusGeometry(0.45, 0.012, 3, 10);
    for (const zz of [[-705, -245]]) for (let z = zz[0]; z < zz[1]; z += 0.35) trap.add(wireG, mat(362, 0.45, z, Math.PI / 2 + (R() - 0.5) * 0.3), 0x5a5a5a);
    add({ type: 'seg', ax: 362, ay: 0.45, az: -705, bx: 362, by: 0.45, bz: -245, r: 0.45, label: 'arame farpado' });
    scene.add(trap.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    // crateras (anel escuro, sem colisão)
    const crater = new Merger();
    for (let k = 0; k < Math.round(110 * QL); k++) {
      const x = AREA.x0 + 10 + R() * (AREA.x1 - AREA.x0 - 20), z = AREA.z0 + 10 + R() * (AREA.z1 - AREA.z0 - 20);
      const r = 1.5 + R() * 3.5;
      // a cratera inteira fora de trincheira, abrigo, bunker e estrada (senão o anel cobre o buraco)
      let bad = roadDist(x, z) < r + 3 || inCity(x, z, r + 2) || SAFE.some((s) => Math.hypot(x - s.x, z - s.z) < r + 14);
      for (let i = ci(x - r - 2); i <= ci(x + r + 2) && !bad; i++) for (let j = cj(z - r - 2); j <= cj(z + r + 2); j++) if (D(i, j) > 0) { bad = true; break; }
      if (bad) continue;
      crater.add(new THREE.RingGeometry(r * 0.5, r, 16), mat(x, 0.02 + k * 0.0001, z, 0, 1, 1, 1, -Math.PI / 2), 0x4a4030);
      crater.add(new THREE.CircleGeometry(r * 0.5, 14), mat(x, 0.021 + k * 0.0001, z, 0, 1, 1, 1, -Math.PI / 2), 0x3a3224);
    }
    scene.add(crater.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));

    /* ---------- faixas de árvores (quebradas e queimadas pela artilharia) ---------- */
    const wood = new Merger(), beltTrees = [];
    const belts = [[400, 545, -600], [400, 545, -360], [585, 705, -585]];
    belts.forEach(([x0, x1, z]) => {
      for (let x = x0; x <= x1; x += 2.2 + R() * 2.5) {
        const zz = z + (R() - 0.5) * 5;
        if (D(ci(x), cj(zz)) > 0 || D(ci(x) + 1, cj(zz)) > 0 || D(ci(x) - 1, cj(zz)) > 0 || roadDist(x, zz) < 6) continue;
        const broken = R() < 0.55, h = broken ? 2 + R() * 4 : 7 + R() * 5, r = 0.14 + R() * 0.12, lean = (R() - 0.5) * (broken ? 0.4 : 0.12);
        wood.add(new THREE.CylinderGeometry(r * (broken ? 0.9 : 0.5), r, h, 7), mat(x, h / 2, zz, R() * 6, 1, 1, 1, lean, 0), broken ? 0x2e2a26 : 0x4a3c2e);
        add({ type: 'frustum', x, z: zz, y0: 0, y1: h, r0: r, r1: r * 0.6, label: broken ? 'tronco quebrado' : 'árvore' });
        beltTrees.push([x, zz]);
        if (!broken && R() < 0.6) { const cr = 1.6 + R() * 1.4; wood.add(new THREE.IcosahedronGeometry(cr, 0), mat(x, h + cr * 0.3, zz, R() * 6, 1, 0.8, 1), R() < 0.5 ? 0x4f5a2e : 0x5d5a36); add({ type: 'sphere', x, y: h + cr * 0.3, z: zz, r: cr * 0.85, label: 'árvore' }); }
        else if (!broken) for (let k = 0; k < 3; k++) { const a = R() * 6.28, L = 1.5 + R() * 2; const bx = x + Math.cos(a) * L, bz = zz + Math.sin(a) * L, by = h - 1 - R() * 2; wood.add(new THREE.CylinderGeometry(0.04, 0.07, L * 1.2, 5), new THREE.Matrix4().compose(new THREE.Vector3((x + bx) / 2, by + 0.4, (zz + bz) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - x, 0.8, bz - zz).normalize()), new THREE.Vector3(1, 1, 1)), 0x3a3029); add({ type: 'seg', ax: x, ay: by, az: zz, bx, by: by + 0.8, bz, r: 0.07, label: 'galho' }); }
      }
      mapItems.lines.push({ pts: [[x0, z], [x1, z]], w: 4, closed: false, color: 'rgba(70,80,45,.8)' });
    });
    scene.add(wood.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- estrada de terra da patrulha ---------- */
    const roadM = new Merger();
    EDGES.forEach(([p, q]) => {
      const A = NODES[p], B = NODES[q], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, W = 3.5;
      const ax = A[0] - ux * W, az = A[1] - uz * W, bx = B[0] + ux * W, bz = B[1] + uz * W, rx = -uz * W, rz = ux * W;
      roadM.quad([ax - rx, 0.025, az - rz], [ax + rx, 0.025, az + rz], [bx + rx, 0.025, bz + rz], [bx - rx, 0.025, bz - rz], null, 0x7a6a4a);
      mapItems.lines.push({ pts: [A, B], w: 7, closed: false, color: 'rgba(150,130,90,.9)' });
    });
    scene.add(roadM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
    // pontes de madeira sobre as trincheiras (o drone pousa nelas e passa por baixo)
    BRIDGES.forEach(([x, z, dir]) => {
      const along = dir === 'x', L = 16, W = 4.2;
      const x0 = along ? x - L / 2 : x - W / 2, x1 = along ? x + L / 2 : x + W / 2, z0 = along ? z - W / 2 : z - L / 2, z1 = along ? z + W / 2 : z + L / 2;
      add({ type: 'box', minX: x0, maxX: x1, minY: -0.05, maxY: 0.18, minZ: z0, maxZ: z1, label: 'ponte' });
      for (let t = 0; t < L; t += 0.55) sm.add(BOXG, along ? mat(x0 + t + 0.25, 0.08, z, 0, 0.48, 0.2, W) : mat(x, 0.08, z0 + t + 0.25, 0, W, 0.2, 0.48), R() < 0.5 ? 0x6e5a3e : 0x5e4c34);
      for (const s of [-1, 1]) sm.add(BOXG, along ? mat(x, 0.3, z + s * (W / 2 - 0.1), 0, L, 0.25, 0.18) : mat(x + s * (W / 2 - 0.1), 0.3, z, 0, 0.18, 0.25, L), 0x4e3e2a);
    });

    /* ---------- cerca com arame no alto e torres de vigia ---------- */
    buildFence(scene, add);
    const towers = [[AREA.x0 + 8, AREA.z0 + 8], [AREA.x1 - 8, AREA.z0 + 8], [AREA.x0 + 8, AREA.z1 - 8], [AREA.x1 - 8, AREA.z1 - 8], [AREA.x0 + 8, -480]];
    towers.forEach(([x, z]) => {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { sm.add(BOXG, mat(x + a * 1.2, 3, z + b * 1.2, 0, 0.2, 6, 0.2), 0x5a4a35); add({ type: 'box', minX: x + a * 1.2 - 0.1, maxX: x + a * 1.2 + 0.1, minY: 0, maxY: 6, minZ: z + b * 1.2 - 0.1, maxZ: z + b * 1.2 + 0.1, label: 'torre de vigia' }); }
      box(sm, x - 1.6, x + 1.6, 6, 6.2, z - 1.6, z + 1.6, 0x6a5a40, 'torre de vigia');
      for (const [a0, a1, b0, b1] of [[-1.6, 1.6, -1.6, -1.5], [-1.6, 1.6, 1.5, 1.6], [-1.6, -1.5, -1.6, 1.6], [1.5, 1.6, -1.6, 1.6]]) box(sm, x + a0, x + a1, 6.2, 7.2, z + b0, z + b1, 0x6a5a40, 'torre de vigia');
      box(sm, x - 1.9, x + 1.9, 8.6, 8.8, z - 1.9, z + 1.9, 0x4a4a3a, 'telhado da torre');
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) sm.add(BOXG, mat(x + a * 1.5, 7.9, z + b * 1.5, 0, 0.1, 1.4, 0.1), 0x5a4a35);
      roomSoldiers.push({ x, z, y: 6.2, pose: 'stand', h: Math.atan2(560 - x, -(-480 - z)), tower: true });
      mapItems.boxes.push({ minX: x - 1.9, maxX: x + 1.9, minZ: z - 1.9, maxZ: z + 1.9 });
    });

    /* ---------- veículos militares ---------- */
    const vehicles = [];
    const tankAt = [[430, -560, -Math.PI / 2, 0], [445, -330, -Math.PI / 2, 1], [510, -470, -Math.PI / 2, 0], [660, -330, -Math.PI / 2, 1], [660, -470, -Math.PI / 2, 0], [520, -640, -Math.PI / 2, 1], [700, -640, 0.4, 0]];
    tankAt.forEach(([x, z, h, cage], k) => {
      const wreck = k === 6;
      if (!wreck) { // posição de terra em U (aberta atrás)
        const fx = Math.sin(h), fz = -Math.cos(h); void fz;
        sandbags(x - 5.2, x - 4.2, z - 3.2, z + 3.2, 1.3, 'barranco da posição');
        sandbags(x - 4.2, x + 4, z - 3.4, z - 2.6, 1.0, 'barranco da posição'); sandbags(x - 4.2, x + 4, z + 2.6, z + 3.4, 1.0, 'barranco da posição');
        void fx;
      }
      vehicles.push(makeVehicle(scene, add, 'tank', x, z, h, { cage: !!cage, wreck, static: true }));
    });
    const apcAt = [[500, -300, -Math.PI / 2], [530, -380, 0], [470, -500, Math.PI / 2], [640, -700, 1.2, true], [612, -640, 2.6, true]];
    apcAt.forEach(([x, z, h, wreck]) => vehicles.push(makeVehicle(scene, add, 'apc', x, z, h, { wreck: !!wreck, static: true })));
    const truckAt = [[520, -330, 0], [480, -460, Math.PI / 2], [660, -622, 0.1, true]];
    truckAt.forEach(([x, z, h, wreck]) => vehicles.push(makeVehicle(scene, add, 'truck', x, z, h, { wreck: !!wreck, static: true })));
    // tráfego: blindados e caminhões rodando ao acaso pela rede de estradas (mão direita, distância e cruzamentos)
    const adj = {}; EDGES.forEach(([p, q]) => { (adj[p] = adj[p] || []).push(q); (adj[q] = adj[q] || []).push(p); });
    const VMAX = { tank: 5.5, apc: 8, truck: 9 };
    const traffic = [['tank', 'a', 'b', { cage: true }], ['tank', 'c', 'd', {}], ['apc', 'e', 'h', {}], ['apc', 'g', 'c', {}], ['truck', 'b', 'g', {}], ['truck', 'd', 'f', {}], ['truck', 'h', 'i', {}]].map(([kind, p, q, o], k) => {
      const A = NODES[p], B = NODES[q], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, s = L * 0.4;
      const x = A[0] + ux * s - uz * LANE, z = A[1] + uz * s + ux * LANE, h = Math.atan2(ux, -uz);
      const v = makeVehicle(scene, add, kind, x, z, h, o);
      Object.assign(v, { id: k, a: p, b: q, nx: pickNext(p, q), speed: 0, wait: 0, init: true });
      dynamic.push(v.box); vehicles.push(v);
      v.snd = { x, y: 1, z, v: 0 }; Sfx.source(kind, v.snd); // os parados estão com o motor desligado
      return v;
    });
    function pickNext(from, at) { const o = adj[at].filter((n) => n !== from); return o.length ? o[Math.floor(Math.random() * o.length)] : from; }
    const owner = {}; // quem está passando em cada cruzamento

    /* ---------- antiaéreas de cano duplo ---------- */
    const aaAt = [[470, -520], [630, -400], [430, -665], [690, -700]];
    const aas = aaAt.map(([x, z]) => {
      sandbags(x - 4.5, x + 4.5, z - 4.5, z - 3.9, 1.0, 'posição da antiaérea'); sandbags(x - 4.5, x + 4.5, z + 3.9, z + 4.5, 1.0, 'posição da antiaérea');
      sandbags(x - 4.5, x - 3.9, z - 3.9, z + 3.9, 1.0, 'posição da antiaérea'); sandbags(x + 3.9, x + 4.5, z - 3.9, z + 1, 1.0, 'posição da antiaérea');
      return makeAA(scene, add, x, z);
    });

    /* ---------- o que já ocupa o chão (para entulho e floresta não caírem em cima) ---------- */
    const OC = 6, occ = new Map();
    const occAdd = (x, z, r) => { for (let i = Math.floor((x - r) / OC); i <= Math.floor((x + r) / OC); i++) for (let j = Math.floor((z - r) / OC); j <= Math.floor((z + r) / OC); j++) { const k = i + ',' + j; if (!occ.has(k)) occ.set(k, []); occ.get(k).push([x, z, r]); } };
    const occHit = (x, z, r) => { const L = occ.get(Math.floor(x / OC) + ',' + Math.floor(z / OC)); if (L) for (const [a, b, rr] of L) if (Math.hypot(x - a, z - b) < r + rr) return true; return false; };
    const trenchNear = (x, z, m) => { const n = Math.ceil(m / C); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) if (D(ci(x) + a, cj(z) + b) > 0) return true; return false; };
    vehicles.forEach((v) => occAdd(v.x, v.z, v.static === false ? 0 : 7));
    tankAt.forEach(([x, z]) => occAdd(x, z, 9));
    aaAt.forEach(([x, z]) => occAdd(x, z, 8));
    pillboxes.forEach(([x, z]) => occAdd(x, z, 7));
    mgNests.forEach(([x, z]) => occAdd(x, z, 4));
    towers.forEach(([x, z]) => occAdd(x, z, 4));
    beltTrees.forEach(([x, z]) => occAdd(x, z, 2));
    rooms.forEach((r) => occAdd((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, Math.hypot(r.x1 - r.x0, r.z1 - r.z0) / 2 + 3));
    BRIDGES.forEach(([x, z]) => occAdd(x, z, 10));
    SAFE.forEach((s) => occAdd(s.x, s.z, 14));
    const freeAt = (x, z, r) => x > AREA.x0 + 4 && x < AREA.x1 - 4 && z > AREA.z0 + 4 && z < AREA.z1 - 4 && x > 388 &&
      !inCity(x, z, 6) && roadDist(x, z) > 5.5 + r && !trenchNear(x, z, r + 1.5) && !occHit(x, z, r);

    /* ---------- entulho: terra jogada da trincheira, tábuas, sacos rasgados, tambores, caixas, pneus, concreto ---------- */
    const junk = new Merger();
    const ICO = new THREE.IcosahedronGeometry(1, 1), BAR = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10), TIRE = new THREE.TorusGeometry(0.42, 0.16, 6, 12), LOG = new THREE.CylinderGeometry(0.16, 0.2, 1, 7);
    const EARTH = [0x5e5638, 0x675e3e, 0x544c33], WOODC = [0x6e5a3e, 0x5a4a34, 0x7a6644], CONC = [0x8d8a80, 0x7a776e, 0x96928a];
    const pickC = (a) => a[Math.floor(R() * a.length)];
    function piece(x, z) { // uma peça de entulho com colisão
      const t = R();
      if (t < 0.3) { // monte de terra
        const r = 0.8 + R() * 1.6, sy = 0.25 + R() * 0.2;
        junk.add(ICO, mat(x, 0, z, R() * 6, r, r * sy * 1.6, r * (0.7 + R() * 0.5)), pickC(EARTH));
        add({ type: 'sphere', x, y: -r * 0.55, z, r: r * 0.95, label: 'monte de terra' });
      } else if (t < 0.48) { // tábuas e vigas caídas
        const L = 1.5 + R() * 2.5, a = R() * Math.PI, w = 0.25 + R() * 0.15;
        junk.add(BOXG, mat(x, 0.05 + R() * 0.15, z, a, w, 0.06, L, (R() - 0.5) * 0.25, (R() - 0.5) * 0.2), pickC(WOODC));
        if (R() < 0.5) junk.add(BOXG, mat(x + (R() - 0.5), 0.12, z + (R() - 0.5), a + (R() - 0.5), w, 0.06, L * 0.8, 0, 0.15), pickC(WOODC));
      } else if (t < 0.6) { // tambor (de pé ou deitado)
        const lying = R() < 0.5, col = R() < 0.5 ? 0x3f4a2e : 0x6a3a26;
        if (lying) { const a = R() * Math.PI; junk.add(BAR, mat(x, 0.3, z, a, 1, 1, 1, Math.PI / 2), col); add({ type: 'box', minX: x - 0.45, maxX: x + 0.45, minY: 0, maxY: 0.6, minZ: z - 0.45, maxZ: z + 0.45, label: 'tambor' }); }
        else { junk.add(BAR, mat(x, 0.45, z, 0), col); add({ type: 'frustum', x, z, y0: 0, y1: 0.9, r0: 0.3, r1: 0.3, label: 'tambor' }); }
      } else if (t < 0.72) { // caixas de munição vazias
        const n = 1 + Math.floor(R() * 3);
        for (let k = 0; k < n; k++) { const s = 0.5 + R() * 0.4, ox = (R() - 0.5) * 1.2, oz = (R() - 0.5) * 1.2; junk.add(BOXG, mat(x + ox, s * 0.3, z + oz, R() * 3, s, s * 0.6, s * 1.4), R() < 0.5 ? 0x4a5a2a : 0x56502f); }
        add({ type: 'box', minX: x - 0.9, maxX: x + 0.9, minY: 0, maxY: 0.45, minZ: z - 0.9, maxZ: z + 0.9, label: 'caixas' });
      } else if (t < 0.8) { // pneus
        for (let k = 0; k < 1 + Math.floor(R() * 3); k++) junk.add(TIRE, mat(x + (R() - 0.5), 0.16 + k * 0.3, z + (R() - 0.5), 0, 1, 1, 1, Math.PI / 2 + (R() - 0.5) * 0.3), 0x1e1e1e);
        add({ type: 'box', minX: x - 0.8, maxX: x + 0.8, minY: 0, maxY: 0.5, minZ: z - 0.8, maxZ: z + 0.8, label: 'pneus' });
      } else if (t < 0.92) { // pedaços de concreto
        for (let k = 0; k < 3 + Math.floor(R() * 4); k++) { const s = 0.3 + R() * 0.9, ox = (R() - 0.5) * 2.2, oz = (R() - 0.5) * 2.2; junk.add(BOXG, mat(x + ox, s * 0.3, z + oz, R() * 3, s, s * 0.7, s * (0.6 + R() * 0.8), (R() - 0.5) * 0.6, (R() - 0.5) * 0.6), pickC(CONC)); }
        add({ type: 'sphere', x, y: -0.6, z, r: 1.4, label: 'entulho' });
      } else { // toras empilhadas
        const a = R() * Math.PI, L = 3 + R() * 2;
        for (let k = 0; k < 5; k++) { const lv = k < 3 ? 0 : 1, off = (k < 3 ? k - 1 : k - 3.5) * 0.38; junk.add(LOG, mat(x + Math.cos(a) * off, 0.18 + lv * 0.32, z + Math.sin(a) * off, a, 1, L, 1, Math.PI / 2), 0x5a4532); }
        add({ type: 'sphere', x, y: -L * 0.32, z, r: L * 0.5, label: 'toras' });
      }
      occAdd(x, z, 1.5);
    }
    // ao longo das trincheiras (terra e restos jogados para fora)
    trenchLines.forEach((pts) => {
      for (let k = 0; k + 1 < pts.length; k += 2) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let t = R() * 3; t < L; t += 3 + R() * 4) {
          if (R() > 0.7 * QL + 0.2) continue;
          const side = R() < 0.6 ? 1 : -1, off = 2.6 + R() * 2.5;
          const x = ax + (bx - ax) * t / L + nx * off * side, z = az + (bz - az) * t / L + nz * off * side;
          if (freeAt(x, z, 1)) piece(x, z);
        }
      }
    });
    // espalhado pelo campo (perto das crateras, restos de combate)
    for (let k = 0; k < Math.round(420 * QL); k++) {
      const x = 390 + R() * (AREA.x1 - 395), z = AREA.z0 + 5 + R() * (AREA.z1 - AREA.z0 - 10);
      if (freeAt(x, z, 1.5)) piece(x, z);
    }
    scene.add(junk.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- floresta densa (preenche os vazios; esconde o drone, mas os galhos também batem) ---------- */
    const forest = new Merger();
    const TRUNK = new THREE.CylinderGeometry(0.6, 1, 1, 7), BLOB = new THREE.IcosahedronGeometry(1, 0), CONE = new THREE.ConeGeometry(1, 1, 8);
    const GREENS = [0x3e5a2a, 0x4a6230, 0x355024, 0x56683a, 0x2f4a26];
    // [x0, x1, z0, z1, falhas]: mata fechada nas bordas; bosques ralos entre as linhas A e B
    const zones = [[568, 604, -560, -256, 0.12], [616, 706, -559, -256, 0.15], [716, 736, -735, -214, 0.12], [610, 735, -596, -571, 0.12],
      [395, 588, -736, -606, 0.12], [398, 552, -412, -296, 0.6], [398, 552, -534, -428, 0.6]];
    let nTrees = 0;
    zones.forEach(([x0, x1, z0, z1, gap]) => {
      const step = 5.2 / Math.sqrt(QL);
      for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
        const tx = x + (R() - 0.5) * step * 0.9, tz = z + (R() - 0.5) * step * 0.9;
        if (R() < gap || !freeAt(tx, tz, 1.6)) continue;
        const burnt = R() < 0.14, pine = !burnt && R() < 0.35;
        const h = burnt ? 4 + R() * 6 : 10 + R() * 9, r = 0.18 + R() * 0.16;
        forest.add(TRUNK, mat(tx, (pine ? h * 0.5 : h * 0.62) / 2, tz, R() * 6, r, pine ? h * 0.5 : h * 0.62, r), burnt ? 0x2b2724 : 0x4a3a2a);
        add({ type: 'frustum', x: tx, z: tz, y0: 0, y1: pine ? h * 0.5 : h * 0.62, r0: r, r1: r * 0.6, label: burnt ? 'tronco queimado' : 'árvore' });
        if (pine) { // pinheiro: cone comprido
          const cr = 1.6 + R() * 1.2;
          forest.add(CONE, mat(tx, h * 0.62, tz, R() * 6, cr, h * 0.75, cr), pickC(GREENS));
          add({ type: 'frustum', x: tx, z: tz, y0: h * 0.25, y1: h, r0: cr * 0.9, r1: 0, label: 'árvore' });
        } else if (!burnt) { // copa larga de 2 a 3 bolos
          const n = 2 + Math.floor(R() * 2), cr = 2.2 + R() * 1.8;
          for (let k = 0; k < n; k++) {
            const a = R() * 6.28, o = k ? cr * 0.6 : 0, bx = tx + Math.cos(a) * o, bz = tz + Math.sin(a) * o, by = h * 0.72 + (k ? -R() * 1.5 : 0.6), rr = cr * (k ? 0.8 : 1);
            forest.add(BLOB, mat(bx, by, bz, R() * 6, rr, rr * 0.8, rr), pickC(GREENS));
            add({ type: 'sphere', x: bx, y: by, z: bz, r: rr * 0.85, label: 'árvore' });
          }
        }
        occAdd(tx, tz, 1.6); nTrees++;
      }
      if (gap < 0.5) mapItems.areas.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, color: 'rgba(50,80,35,.45)' });
    });
    scene.add(forest.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- cartazes nas paredes do bunker e dos abrigos (prêmio para quem consegue entrar) ---------- */
    const POSTERS = {
      'comando': ['SALA DE COMANDO', 'Parabéns, piloto!', 'Você chegou ao coração', 'do bunker.', 'Desafio: pouse na', 'mesa de mapas sem bater.'],
      'rádio': ['SALA DE RÁDIO', 'O bloqueador (REB) fica aqui:', 'perto dele o vídeo', 'analógico some.', 'Dica: fibra óptica', 'não é bloqueada.'],
      'alojamento': ['ALOJAMENTO', 'SILÊNCIO', 'tropa descansando', '', 'Escala da guarda:', 'torres 1 a 5 de 4 em 4 h'],
      'munição': ['PAIOL DE MUNIÇÃO', 'PROIBIDO FUMAR', '', 'Perigo: explosivos', 'Saída de emergência:', 'trincheira leste → linha B'],
    };
    const TIPS = [['ABRIGO', 'Cabeça baixa:', 'drones na área!'], ['ABRIGO', 'Voar na trincheira:', 'fique abaixo de 1,5 m'], ['ABRIGO', 'Barulho de hélice?', 'Todos para dentro!'], ['ABRIGO', 'Linha A ↔ linha B', 'pelas ligações', 'norte e sul'], ['ABRIGO', 'Bunker de comando:', 'entrada pela trincheira', 'de comunicação ou', 'pela linha B']];
    function posterTex(lines) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 400; const g = c.getContext('2d');
      g.fillStyle = '#d9cfae'; g.fillRect(0, 0, 512, 400);
      g.strokeStyle = '#5a4a2a'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 384);
      g.textAlign = 'center';
      lines.forEach((t, k) => { g.font = k === 0 ? 'bold 50px Arial' : 'bold 42px Arial'; g.fillStyle = k === 0 ? '#7a1a12' : '#2a2418'; g.fillText(t, 256, k === 0 ? 66 : 82 + k * 54, 480); });
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
    }
    let tipN = 0;
    rooms.forEach((r) => {
      if (r.kind === 'corredor') return;
      const lines = POSTERS[r.kind] || TIPS[tipN++ % TIPS.length];
      const small = r.kind === 'abrigo', W = small ? 1.5 : 2.4, H = W * 0.78, y = -r.d + (small ? 1.25 : 1.45);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: posterTex(lines), color: 0xbab3a0 }));
      if (small) { mesh.position.set(r.x1 - 0.04, y, (r.z0 + r.z1) / 2 + 1.0); mesh.rotation.y = -Math.PI / 2; }
      else if ((r.z0 + r.z1) / 2 < CB.z) { mesh.position.set((r.x0 + r.x1) / 2, y, r.z0 + 0.04); } // salas ao norte: porta no sul, cartaz no fundo
      else { mesh.position.set((r.x0 + r.x1) / 2, y, r.z1 - 0.04); mesh.rotation.y = Math.PI; }
      scene.add(mesh);
    });

    /* ---------- mini cidade destruída ---------- */
    const city = buildRuins(scene, add, mapItems, R, roomSoldiers, {
      streets: [[CITY.x0, CITY.x1, -704, -696], [CITY.x0, CITY.x1, -644, -636], [656, 664, CITY.z0, CITY.z1]],
      lotsX: [[594, 620], [626, 652], [668, 694], [700, 726]], lotsZ: [[-726, -708], [-690, -648], [-632, -602]],
      cars: [[600, -700, 0.1], [618, -699, Math.PI + 0.2], [640, -641, 1.3], [662, -680, 1.57], [705, -638, 3.0], [722, -700, -0.4], [660, -660, 0.2], [690, -642, 0.15], [629, -700, 2.8]] });
    const city2 = buildRuins(scene, add, mapItems, R, roomSoldiers, {
      streets: [[CITY2.x0, CITY2.x1, -248, -241], [438, 445, CITY2.z0, CITY2.z1], [498, 505, CITY2.z0, CITY2.z1]],
      lotsX: [[401, 418], [421, 435], [448, 471], [474, 495], [508, 526], [529, 546]], lotsZ: [[-272, -251], [-238, -222]],
      cars: [[410, -244, 0.15], [455, -245, Math.PI - 0.1], [441, -260, 1.5], [480, -243, 0.4], [502, -230, 1.7], [530, -245, 2.9], [425, -246, Math.PI + 0.3]] });
    city.blocks.push(...city2.blocks);

    scene.add(sm.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    scene.add(bagM.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0 });
    scene.add(lampM.mesh(lampMat));

    /* ---------- soldados ---------- */
    const soldiers = [];
    const SK = (o) => soldiers.push(Object.assign({ shooter: o.weapon === 'mg' || R() < 0.45, st: 'idle', aimP: 0, aimH: o.h || 0, t: R() * 3, react: 0.6 + R() * 0.8, lead: 0.4 + R() * 0.6, skill: 0.7 + R() * 0.6, burst: 0, cool: 0, los: false, losT: R(), alive: true, weapon: 'rifle', y: 0 }, o));
    fireBays.forEach((b, k) => { if (k % 2 && R() > QL) return; const fx = HOLE.x0 + ci(b.x) * C + C / 2; SK({ x: fx, z: b.z + (R() - 0.5) * 2, y: -TD + 0.75, pose: 'stand', h: -Math.PI / 2, crate: true }); });
    bays.filter((b, k) => k % 5 === 2).forEach((b) => SK({ x: b.dir === 'z' ? HOLE.x0 + ci(b.x) * C + C / 2 : b.x, z: b.dir === 'z' ? b.z : HOLE.z0 + cj(b.z) * C + C / 2, y: -TD, pose: 'stand', h: b.dir === 'z' ? 0 : Math.PI / 2, patrol: b.dir === 'z' ? { ax: 0, az: -4, bx: 0, bz: 4 } : { ax: -4, az: 0, bx: 4, bz: 0 } }));
    mgNests.forEach(([x, z]) => SK({ x, z, y: 0, pose: 'aim', h: -Math.PI / 2, weapon: 'mg' }));
    // ~1 em cada 4 soldados de fuzil leva espingarda calibre 12 (antidrone de perto)
    roomSoldiers.forEach((s) => SK(Object.assign({ inside: !s.tower && !s.slit && !s.city }, s)));
    pillboxes.forEach(([px, pz]) => SK({ x: px + 3.4, z: pz + (R() - 0.5) * 3, pose: 'stand', h: Math.PI / 2 }));
    aas.forEach((a) => { SK({ x: a.x + 0.9, z: a.z + 0.4, y: 0.45, pose: 'sit', h: a.yaw, crew: a }); SK({ x: a.x - 0.9, z: a.z + 0.4, y: 0.45, pose: 'sit', h: a.yaw, crew: a }); });
    tankAt.slice(0, 5).forEach(([x, z]) => SK({ x: x + 5, z: z + 1.5, pose: 'stand', h: Math.PI / 2 + R() }));
    for (let k = 0; k < Math.round(10 * QL); k++) { const x = 420 + R() * 120, z = -680 + R() * 400; if (D(ci(x), cj(z)) > 0 || roofed[ci(x) + cj(z) * NX]) continue; SK({ x, z, pose: 'stand', h: R() * 6, patrol: { ax: -8 * R(), az: -8, bx: 8 * R(), bz: 8 } }); }
    soldiers.forEach((s) => { s.hx = s.x; s.hz = s.z; s.home = { x: s.x, z: s.z }; });
    const army = buildSoldierMeshes(scene, soldiers.length, R);
    // caixotes de apoio dos atiradores da trincheira
    soldiers.filter((s) => s.crate).forEach((s) => { deco.add(BOXG, mat(s.x, -TD + 0.37, s.z, 0, 0.6, 0.74, 0.5), 0x4a5a2a); add({ type: 'box', minX: s.x - 0.3, maxX: s.x + 0.3, minY: -TD, maxY: -TD + 0.74, minZ: s.z - 0.25, maxZ: s.z + 0.25, label: 'caixote' }); });
    scene.add(deco.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));

    /* ---------- mapa ---------- */
    mapItems.areas.push({ minX: AREA.x0, maxX: AREA.x1, minZ: AREA.z0, maxZ: AREA.z1, color: 'rgba(120,105,70,.55)' });
    trenchLines.forEach((pts) => mapItems.lines.push({ pts, w: 1.5, closed: false, color: 'rgba(70,50,30,.95)' }));
    mapItems.lines.push({ pts: [[AREA.x0, AREA.z0], [AREA.x1, AREA.z0], [AREA.x1, AREA.z1], [AREA.x0, AREA.z1]], w: 0.6, closed: true, color: 'rgba(200,40,40,.9)' });
    rooms.forEach((r) => mapItems.boxes.push({ minX: r.x0, maxX: r.x1, minZ: r.z0, maxZ: r.z1 }));

    const spots = [
      { id: 'guerra', name: 'Zona de guerra (fora da cerca, oeste)', x: 292, z: -520, heading: Math.PI / 2 },
      { id: 'guerra2', name: 'Zona de guerra (fora da cerca, sul)', x: 600, z: -190, heading: 0 },
      ...SAFE.map((s, k) => ({ id: 'guerraSeg' + (k + 1), name: s.name, x: s.x - 2, z: s.z, heading: Math.PI / 2 })),
    ];
    // onde um soldado pode pisar: no mesmo nível (chão ou fundo da trincheira) e sem nada no caminho
    const walkable = (x, z, y) => {
      const i = ci(x), j = cj(z), d = D(i, j), k = i + j * NX, roof = i >= 0 && j >= 0 && i < NX && j < NZ && roofed[k];
      if (y > -0.2) { if (d > 0 || roof) return false; }          // na superfície: não anda sobre buraco nem telhado do bunker
      else if (Math.abs(d + y) > 0.3) return false;               // no fundo: só onde a profundidade é a mesma
      return !U.blocked(x, z, y + 1.0, 0.3);
    };
    // ~1 em cada 4 soldados de fuzil leva espingarda calibre 12 (antidrone de perto)
    let nr = 0; soldiers.forEach((s) => { if (s.weapon === 'rifle' && (nr++ % 4) === 1) s.weapon = 'shotgun'; });
    const combat = makeCombat(scene, { soldiers, aas, vehicles, army, walkable });
    const inSafe = (x, z, y) => SAFE.some((s) => Math.abs(x - s.x) < 9 && Math.abs(z - s.z) < 9 && (y == null || y < 6));
    // bloqueadores de sinal (REB): no bunker de comando, num mastro e nos tanques com grade. Só com hostilidade.
    const jammers = [{ x: HOLE.x0 + (cbI + 10) * C, z: CB.z, r: 250, rc: 130 }, { x: 600, z: -470, r: 230, rc: 110 }];
    vehicles.filter((v) => v.cage).forEach((v) => jammers.push({ v, r: 160, rc: 70 }));
    function jam(p) {
      if (War.hostile === false) return { v: 0, c: 0 };
      let jv = 0, jc = 0;
      for (const j of jammers) {
        if (j.v && j.v.dead) continue;
        const x = j.v ? j.v.x : j.x, z = j.v ? j.v.z : j.z, d = Math.hypot(p.x - x, p.z - z, p.y);
        // cresce rápido perto do bloqueador: longe só uns riscos, perto a imagem some
        jv = Math.max(jv, Math.pow(Math.max(0, 1 - d / j.r), 1.5) * 1.6); jc = Math.max(jc, Math.pow(Math.max(0, 1 - d / j.rc), 1.5) * 1.5);
      }
      return { v: Math.min(1, jv), c: Math.min(1, jc) };
    }
    let tAcc = 0;
    function update(dt, drone) {
      tAcc += dt;
      traffic.forEach((v) => drive(v, dt));
      vehicles.forEach((v) => { if (v.smokeT > 0) { v.smokeT -= dt; if (window.Dust) Dust.emit(v.x, 2.2, v.z, 6 * QL * dt, { size: 1.2, grow: 4, spread: 0.6, up: 2.5, life: 6, alpha: 0.35, color: 0x2a2a2a, drag: 0.4 }); } });
      combat.update(dt, drone, tAcc);
    }
    /* Motorista: segue a faixa da direita olhando 8 m à frente (curva suave, tanque gira no lugar), freia atrás
       de outro veículo, espera o cruzamento ficar livre e, se ficar parado muito tempo (estrada bloqueada por um
       veículo destruído), dá meia-volta. */
    function drive(v, dt) {
      if (v.dead || v.stuck) { v.speed = 0; if (v.snd) v.snd.v = 0; release(v); return; }
      let A = NODES[v.a], B = NODES[v.b];
      let L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L;
      let s = (v.x - A[0]) * ux + (v.z - A[1]) * uz;
      if (s > L - 2.5) { // chegou: próxima estrada
        v.a = v.b; v.b = v.nx; v.nx = pickNext(v.a, v.b);
        A = NODES[v.a]; B = NODES[v.b]; L = Math.hypot(B[0] - A[0], B[1] - A[1]); ux = (B[0] - A[0]) / L; uz = (B[1] - A[1]) / L;
        s = (v.x - A[0]) * ux + (v.z - A[1]) * uz;
      }
      const rem = L - s;
      // ponto alvo na faixa da direita
      let tx, tz;
      if (rem > LOOK) { tx = A[0] + ux * (s + LOOK) - uz * LANE; tz = A[1] + uz * (s + LOOK) + ux * LANE; }
      else {
        const N = NODES[v.nx], L2 = Math.hypot(N[0] - B[0], N[1] - B[1]) || 1, wx = (N[0] - B[0]) / L2, wz = (N[1] - B[1]) / L2, k = LOOK - rem;
        tx = B[0] + wx * k - wz * LANE; tz = B[1] + wz * k + wx * LANE;
      }
      const want = Math.atan2(tx - v.x, -(tz - v.z)), dh = Sim.angDiff(want, v.h);
      let vmax = VMAX[v.kind];
      if (Math.abs(dh) > 1.0) vmax = 0;                           // curva fechada: gira quase parado
      else if (Math.abs(dh) > 0.35) vmax = Math.min(vmax, 3);
      // outro veículo na frente (na mesma faixa)
      const fx = Math.sin(v.h), fz = -Math.cos(v.h);
      // olha na direção do caminho (inclusive na curva), não só para onde o nariz aponta
      const tl = Math.hypot(tx - v.x, tz - v.z) || 1, px = (tx - v.x) / tl, pz = (tz - v.z) / tl;
      let headOn = null;
      for (const o of vehicles) {
        if (o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z;
        if (dx > 30 || dx < -30 || dz > 30 || dz < -30) continue;
        for (const [ax, az] of [[px, pz], [fx, fz]]) {
          const al = dx * ax + dz * az, lat = dx * -az + dz * ax;
          const rel = Math.abs(Math.sin(o.h - Math.atan2(ax, -az))), wide = v.hw + o.hw * (1 - rel) + o.hl * rel + 0.5;
          if (al > 0 && al < 24 && Math.abs(lat) < wide) {
            vmax = Math.min(vmax, Math.max(0, (al - (v.hl + o.hl + 2.5)) * 0.6));
            if (al < 14 && !o.dead && !o.stuck && Math.cos(o.h - v.h) < -0.5) headOn = o; // frente a frente
          }
        }
      }
      // cruzamento: só um por vez
      const own = owner[v.b];
      if (rem < 16) {
        if (own && own !== v && Math.hypot(own.x - B[0], own.z - B[1]) < 15 && !own.dead && !own.stuck) { if (rem > 12) vmax = Math.min(vmax, Math.max(0, (rem - 13) * 0.8)); }
        else owner[v.b] = v;
      }
      if (owner[v.a] === v && s > 12) owner[v.a] = null;
      // parado muito tempo: estrada bloqueada → meia-volta
      v.wait = vmax < 0.3 && Math.abs(dh) < 1.0 ? v.wait + dt : 0;
      // frente a frente: o de número menor cede logo; estrada bloqueada: meia-volta depois de um tempo
      if ((headOn && v.id < headOn.id && v.wait > 1.5) || v.wait > 7 + v.id) { release(v); const t = v.a; v.a = v.b; v.b = t; v.nx = pickNext(v.a, v.b); v.wait = 0; }
      // move
      v.speed += Math.max(-4 * dt, Math.min(1.2 * dt, vmax - v.speed));
      const turn = (v.kind === 'truck' ? 0.25 : 0.4) + v.speed / 9;
      const nh = v.h + Math.max(-turn * dt, Math.min(turn * dt, dh));
      const nx = v.x + Math.sin(nh) * v.speed * dt, nz = v.z - Math.cos(nh) * v.speed * dt;
      // garantia: nunca entra em outro veículo (caixas giradas); se o passo encostar, não anda
      if (!overlapsAny(v, nx, nz, nh)) { v.x = nx; v.z = nz; v.h = nh; }
      else if (!overlapsAny(v, v.x, v.z, nh)) { v.h = nh; v.speed = 0; }
      else v.speed = 0;
      v.mesh.position.set(v.x, 0, v.z); v.mesh.rotation.y = -v.h;
      aabb(v.box, v.x, v.z, v.h, v.hw, v.hl, 0, v.hh);
      if (v.snd) { v.snd.x = v.x; v.snd.z = v.z; v.snd.v = v.speed + (Math.abs(dh) > 1 ? 2 : 0); }
      if (window.Dust && v.speed > 0.5) Dust.emit(v.x - fx * v.hl, 0.4, v.z - fz * v.hl, 8 * QL * dt * Math.min(1, v.speed / 5), { size: 1, grow: 2.5, spread: 1, up: 0.6, life: 3, alpha: 0.28, color: 0x8a7a5a });
    }
    // retângulos girados se tocam? (teste dos eixos separadores, com 0,3 m de folga)
    function corners(x, z, h, hw, hl) { const c = Math.cos(h), s = Math.sin(h); return [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]); }
    function obb(ax, az, ah, ahw, ahl, b) {
      const A = corners(ax, az, ah, ahw + 0.3, ahl + 0.3), B = corners(b.x, b.z, b.h, b.hw, b.hl);
      for (const h of [ah, ah + Math.PI / 2, b.h, b.h + Math.PI / 2]) {
        const ux = Math.cos(h), uz = Math.sin(h);
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
        for (const [x, z] of A) { const p = x * ux + z * uz; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
        for (const [x, z] of B) { const p = x * ux + z * uz; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
        if (a1 < b0 || b1 < a0) return false;
      }
      return true;
    }
    function overlapsAny(v, x, z, h) {
      for (const o of vehicles) {
        if (o === v || Math.abs(o.x - x) > 12 || Math.abs(o.z - z) > 12) continue;
        if (!obb(x, z, h, v.hw, v.hl, o)) continue;
        // já encostado: só deixa o passo que afasta
        if (!obb(v.x, v.z, v.h, v.hw, v.hl, o) || Math.hypot(x - o.x, z - o.z) <= Math.hypot(v.x - o.x, v.z - o.z)) return true;
      }
      return false;
    }
    function release(v) { for (const k in owner) if (owner[k] === v) owner[k] = null; }

    // soldados perto do drone entram na colisão
    const near = [];
    function extraDynamic(drone) {
      near.length = 0;
      if (!drone) return near;
      for (const s of soldiers) {
        if (Math.abs(s.x - drone.pos.x) > 30 || Math.abs(s.z - drone.pos.z) > 30) continue;
        if (!s.obs) s.obs = { type: 'box', label: 'soldado' };
        const lying = s.pose === 'lie' || !s.alive, sit = s.pose === 'sit';
        Object.assign(s.obs, { minX: s.x - (lying ? 0.9 : 0.3), maxX: s.x + (lying ? 0.9 : 0.3), minZ: s.z - (lying ? 0.9 : 0.3), maxZ: s.z + (lying ? 0.9 : 0.3), minY: s.y, maxY: s.y + (lying ? 0.35 : sit ? 1.3 : 1.8) });
        Sim.addBounds(s.obs); near.push(s.obs);
      }
      return near;
    }
    const touching = (a, b) => obb(a.x, a.z, a.h, a.hw - 0.3, a.hl - 0.3, b); // para os testes
    return { mgNests, safe: SAFE, inSafe, jam, jammers, traffic, nTrees, touching, dynamic, update, extraDynamic, spots, area: AREA, hole: HOLE, combat, vehicles, soldiers, aas, rooms, city, nPit, nWall, impact: (p, v, k) => combat.impact(p, v, k) };
  }

  /* ================= cerca ================= */
  function buildFence(scene, add) {
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.strokeStyle = 'rgba(150,150,150,1)'; g.lineWidth = 2;
      for (let k = -64; k < 128; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); g.beginPath(); g.moveTo(k + 64, 0); g.lineTo(k, 64); g.stroke(); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    const H = 2.6, m = new Merger(), posts = new Merger();
    const sides = [[AREA.x0, AREA.z0, AREA.x1, AREA.z0], [AREA.x1, AREA.z0, AREA.x1, AREA.z1], [AREA.x1, AREA.z1, AREA.x0, AREA.z1], [AREA.x0, AREA.z1, AREA.x0, AREA.z0]];
    const wires = [];
    sides.forEach(([ax, az, bx, bz]) => {
      const L = Math.hypot(bx - ax, bz - az);
      m.quad([ax, 0, az], [bx, 0, bz], [bx, H, bz], [ax, H, az], [0, 0, L / 1.2, H / 1.2], 0xffffff);
      for (let t = 0; t <= L; t += 3) { const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L; posts.add(new THREE.CylinderGeometry(0.04, 0.04, H + 0.5, 6), mat(x, (H + 0.5) / 2, z), 0x6a6a6a); }
      add({ type: 'box', minX: Math.min(ax, bx) - 0.05, maxX: Math.max(ax, bx) + 0.05, minY: 0, maxY: H + 0.5, minZ: Math.min(az, bz) - 0.05, maxZ: Math.max(az, bz) + 0.05, label: 'cerca' });
      for (const y of [H + 0.15, H + 0.3, H + 0.45]) wires.push(ax, y, az, bx, y, bz);
    });
    const fm = m.mesh(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: 0xaaaaaa }));
    scene.add(fm, posts.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x444444 })));
  }

  /* ================= veículos: tanque, blindado, caminhão ================= */
  const BOXG = new THREE.BoxGeometry(1, 1, 1), CYLG = new THREE.CylinderGeometry(1, 1, 1, 12), SPHG = new THREE.SphereGeometry(1, 14, 10);
  function put(m, geo, col, x, y, z, sx, sy, sz, rx, ry, rz) { m.add(geo, mat(x, y, z, ry || 0, sx, sy, sz, rx || 0, rz || 0), col); }
  function tankGeo(m, o) {
    const G = o.wreck ? 0x2c2925 : 0x4b5320, G2 = o.wreck ? 0x221f1c : 0x3f4719, TR = 0x1e1e1c;
    for (const sx of [-1, 1]) {
      put(m, BOXG, TR, sx * 1.45, 0.5, 0, 0.62, 0.9, 6.9);                         // lagarta
      for (let k = 0; k < 6; k++) put(m, CYLG, 0x2e2e2a, sx * 1.45, 0.42, -2.6 + k * 1.04, 0.36, 0.64, 0.36, 0, 0, Math.PI / 2);
    }
    put(m, BOXG, G, 0, 1.0, 0.1, 3.3, 0.75, 6.4);                                  // casco
    put(m, BOXG, G, 0, 0.82, -3.25, 3.2, 0.5, 0.8, -0.6);                          // glacis
    put(m, BOXG, G2, 0, 1.4, 2.4, 2.6, 0.06, 1.6);                                 // grade do motor
    put(m, SPHG, G, 0, 1.55, 0.2, 1.35, 0.5, 1.55);                                // torre
    put(m, CYLG, G2, 0.45, 2.02, 0.45, 0.38, 0.12, 0.38);                          // escotilha
    put(m, CYLG, G, 0, 1.72, -3.2, 0.09, 5.0, 0.09, Math.PI / 2 + (o.wreck ? 0.25 : -0.03)); // canhão
    if (o.cage) { // grade anti-drone sobre a torre
      for (const [a, b] of [[-1.2, -1.3], [1.2, -1.3], [-1.2, 1.6], [1.2, 1.6]]) put(m, BOXG, 0x333333, a, 2.25, b, 0.06, 1.3, 0.06);
      for (let k = -1.3; k <= 1.61; k += 0.48) put(m, BOXG, 0x333333, 0, 2.9, k, 2.5, 0.04, 0.04);
      for (let k = -1.2; k <= 1.21; k += 0.6) put(m, BOXG, 0x333333, k, 2.92, 0.15, 0.04, 0.04, 2.95);
    }
  }
  function apcGeo(m, o) {
    const G = o.wreck ? 0x2c2925 : 0x55603a, TR = 0x1e1e1c;
    for (const sx of [-1, 1]) { put(m, BOXG, TR, sx * 1.35, 0.45, 0, 0.5, 0.8, 6.4); for (let k = 0; k < 6; k++) put(m, CYLG, 0x2e2e2a, sx * 1.35, 0.4, -2.5 + k, 0.33, 0.55, 0.33, 0, 0, Math.PI / 2); }
    put(m, BOXG, G, 0, 1.3, 0.2, 3.0, 1.2, 5.8);
    put(m, BOXG, G, 0, 1.0, -2.95, 2.9, 0.6, 0.6, -0.9);
    put(m, CYLG, G, 0.2, 2.05, -0.4, 0.7, 0.35, 0.7);
    put(m, CYLG, 0x2a2a2a, 0.2, 2.1, -2.0, 0.05, 2.6, 0.05, Math.PI / 2);
    for (const sx of [-0.5, 0.5]) put(m, BOXG, 0x2a2a2a, sx, 1.4, 3.12, 0.7, 1.0, 0.05); // portas de trás
  }
  function truckGeo(m, o) {
    const G = o.wreck ? 0x2a2622 : 0x4f5a34, T = 0x1b1b1b;
    put(m, BOXG, G, 0, 1.55, -2.9, 2.3, 1.6, 1.9);
    put(m, BOXG, o.wreck ? 0x111111 : 0x8fb0c0, 0, 1.9, -3.86, 2.0, 0.7, 0.04);
    put(m, BOXG, 0x2b2b2b, 0, 0.8, 0.2, 1.1, 0.3, 7.4);
    if (!o.wreck) put(m, BOXG, 0x5a6440, 0, 2.0, 1.4, 2.4, 1.9, 4.6); else put(m, BOXG, 0x3a332c, 0, 1.2, 1.4, 2.4, 0.3, 4.6);
    for (const sx of [-1, 1]) for (const z of [-2.8, 1.0, 2.5]) put(m, CYLG, T, sx * 1.05, 0.55, z, 0.55, 0.4, 0.55, 0, 0, Math.PI / 2);
  }
  function makeVehicle(scene, add, kind, x, z, h, o) {
    const m = new Merger();
    (kind === 'tank' ? tankGeo : kind === 'apc' ? apcGeo : truckGeo)(m, o);
    const matl = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = m.mesh(matl); mesh.position.set(x, 0, z); mesh.rotation.y = -h;
    if (o.wreck) { mesh.rotation.z = (Math.random() - 0.5) * 0.12; }
    scene.add(mesh);
    const dims = kind === 'tank' ? { hw: 1.75, hl: 3.6, hh: 2.1 } : kind === 'apc' ? { hw: 1.6, hl: 3.3, hh: 2.3 } : { hw: 1.25, hl: 3.9, hh: 3.0 };
    const v = Object.assign({ kind, x, z, h, mesh, mat: matl, wreck: !!o.wreck, cage: !!o.cage, dead: !!o.wreck, stuck: false, smokeT: o.wreck ? 1e9 : 0 }, dims);
    if (o.static) {
      // caixa do casco + torre/cabine, alinhadas ao ângulo mais próximo (os parados estão em 0/90°)
      v.box = { type: 'box', label: kind === 'tank' ? 'tanque' : kind === 'apc' ? 'blindado' : 'caminhão militar' };
      aabb(v.box, x, z, h, dims.hw, dims.hl, 0, kind === 'tank' ? 1.45 : dims.hh);
      add(v.box);
      if (kind === 'tank') {
        add({ type: 'sphere', x: x + Math.sin(h) * -0.2, y: 1.55, z: z - Math.cos(h) * -0.2, r: 1.3, label: 'torre do tanque' });
        const bx = x + Math.sin(h) * 5.7, bz = z - Math.cos(h) * 5.7;
        add({ type: 'seg', ax: x, ay: 1.72, az: z, bx, by: o.wreck ? 2.9 : 1.6, bz, r: 0.12, label: 'canhão do tanque' });
      }
    } else { v.box = { type: 'box', label: kind === 'tank' ? 'tanque' : kind === 'apc' ? 'blindado' : 'caminhão militar' }; aabb(v.box, x, z, h, dims.hw, dims.hl, 0, dims.hh); }
    return v;
  }
  // caixa alinhada aos eixos que cobre um retângulo girado
  function aabb(b, x, z, h, hw, hl, y0, y1) {
    const c = Math.abs(Math.cos(h)), s = Math.abs(Math.sin(h));
    const ex = hw * c + hl * s, ez = hw * s + hl * c;
    Object.assign(b, { minX: x - ex, maxX: x + ex, minY: y0, maxY: y1, minZ: z - ez, maxZ: z + ez });
    Sim.addBounds(b);
  }
  function pathOf(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum[cum.length - 1];
    return { total, at(s) { s = ((s % total) + total) % total; let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return { x: pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, z: pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t }; } };
  }

  /* ================= antiaérea de cano duplo ================= */
  function makeAA(scene, add, x, z) {
    const base = new THREE.Group(), mount = new THREE.Group(), guns = new THREE.Group();
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const G = 0x55603a;
    const plat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 2.2), M(G)); plat.position.y = 0.35; base.add(plat);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(a ? 3.6 : 0.2, 0.12, b ? 3.6 : 0.2), M(0x3a3f2a)); leg.position.set(a * 1.4, 0.15, b * 1.4); base.add(leg); }
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.6, 10), M(G)); ped.position.y = 0.8; mount.add(ped);
    for (const sx of [-0.75, 0.75]) { const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.4), M(0x2a2a2a)); seat.position.set(sx * 1.2, 1.0, 0.4); mount.add(seat); }
    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 0.05), M(G)); shield.position.set(0, 1.5, -0.5); mount.add(shield);
    for (const sx of [-0.28, 0.28]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 1.4), M(0x3a3f2a)); body.position.set(sx, 0, 0); guns.add(body);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.6, 8), M(0x222222)); bar.rotation.x = Math.PI / 2; bar.position.set(sx, 0.02, -2.0); guns.add(bar);
      const fh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.25, 8), M(0x222222)); fh.rotation.x = Math.PI / 2; fh.position.set(sx, 0.02, -3.3); guns.add(fh);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.4, 0.5), M(0x4a4a3a)); mag.position.set(sx * 1.9, 0.1, 0.1); guns.add(mag);
    }
    guns.position.y = 1.35; mount.add(guns); base.add(mount);
    base.position.set(x, 0, z); scene.add(base);
    add({ type: 'box', minX: x - 1.8, maxX: x + 1.8, minY: 0, maxY: 1.1, minZ: z - 1.8, maxZ: z + 1.8, label: 'antiaérea' });
    return { x, z, base, mount, guns, yaw: 0, pitch: 0.2, burst: 0, cool: 1, alive: true, rate: 1 / 30, shotT: 0, est: null, seen: 0, obs: { type: 'sphere', x, y: 1.4, z, r: 1.2, label: 'antiaérea' } };
  }

  /* ================= mini cidade destruída ================= */
  function buildRuins(scene, add, mapItems, R, roomSoldiers, L) {
    const m = new Merger(), floor = new Merger();
    const PLASTER = [0xb8ad98, 0xa59c8a, 0x9a9282, 0xc2b8a4], BURN = 0x3a3632;
    // ruas (asfalto) e calçadas
    const streets = L.streets;
    streets.forEach(([x0, x1, z0, z1]) => floor.quad([x0, 0.03, z1], [x1, 0.03, z1], [x1, 0.03, z0], [x0, 0.03, z0], null, 0x45443f));
    scene.add(floor.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
    const blocks = [];
    const lotsX = L.lotsX, lotsZ = L.lotsZ;
    lotsX.forEach(([x0, x1]) => lotsZ.forEach(([z0, z1]) => {
      // 1 ou 2 prédios por quadra
      const n = z1 - z0 > 30 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const zz0 = z0 + (z1 - z0) * k / n + 1.5, zz1 = z0 + (z1 - z0) * (k + 1) / n - 1.5;
        blocks.push({ x0: x0 + 1.5, x1: x1 - 1.5, z0: zz0, z1: zz1, floors: 1 + Math.floor(R() * 3) });
      }
    }));
    const T = 0.3, FH = 3;
    const wall = (ax, az, bx, bz, maxH, col) => { // parede em painéis de 2 m com alturas quebradas e buracos
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2)), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let k = 0; k < n; k++) {
        if (R() < 0.13) continue;                                              // pedaço que caiu
        let h = maxH * (0.35 + R() * 0.65); if (R() < 0.4) h = maxH;
        const t0 = k * L / n, t1 = (k + 1) * L / n, x0 = ax + ux * t0, z0 = az + uz * t0, x1 = ax + ux * t1, z1 = az + uz * t1;
        const minX = Math.min(x0, x1) - (uz ? T / 2 : 0), maxX = Math.max(x0, x1) + (uz ? T / 2 : 0), minZ = Math.min(z0, z1) - (ux ? T / 2 : 0), maxZ = Math.max(z0, z1) + (ux ? T / 2 : 0);
        const winY = 1.0, winH = 1.3, win = h > 2.4 && k % 2 === 1 && R() < 0.8;
        if (win) { // janela: parte de baixo e de cima
          m.add(BOXG, mat((minX + maxX) / 2, winY / 2, (minZ + maxZ) / 2, 0, maxX - minX, winY, maxZ - minZ), col);
          add({ type: 'box', minX, maxX, minY: 0, maxY: winY, minZ, maxZ, label: 'parede destruída' });
          m.add(BOXG, mat((minX + maxX) / 2, (winY + winH + h) / 2, (minZ + maxZ) / 2, 0, maxX - minX, h - winY - winH, maxZ - minZ), R() < 0.3 ? BURN : col);
          add({ type: 'box', minX, maxX, minY: winY + winH, maxY: h, minZ, maxZ, label: 'parede destruída' });
        } else {
          m.add(BOXG, mat((minX + maxX) / 2, h / 2, (minZ + maxZ) / 2, 0, maxX - minX, h, maxZ - minZ), R() < 0.25 ? BURN : col);
          add({ type: 'box', minX, maxX, minY: 0, maxY: h, minZ, maxZ, label: 'parede destruída' });
        }
      }
    };
    blocks.forEach((b) => {
      const H = b.floors * FH, col = PLASTER[Math.floor(R() * PLASTER.length)];
      wall(b.x0, b.z0, b.x1, b.z0, H, col); wall(b.x1, b.z0, b.x1, b.z1, H, col); wall(b.x1, b.z1, b.x0, b.z1, H, col); wall(b.x0, b.z1, b.x0, b.z0, H, col);
      // lajes que sobraram (dá para pousar)
      for (let f = 1; f < b.floors; f++) {
        if (R() < 0.3) continue;
        const fx1 = b.x0 + (b.x1 - b.x0) * (0.4 + R() * 0.6), fz1 = b.z0 + (b.z1 - b.z0) * (0.4 + R() * 0.6);
        m.add(BOXG, mat((b.x0 + fx1) / 2, f * FH, (b.z0 + fz1) / 2, 0, fx1 - b.x0, 0.22, fz1 - b.z0), 0x8f8a80);
        add({ type: 'box', minX: b.x0, maxX: fx1, minY: f * FH - 0.11, maxY: f * FH + 0.11, minZ: b.z0, maxZ: fz1, label: 'laje' });
      }
      // entulho
      for (let k = 0; k < 2 + Math.floor(R() * 3); k++) {
        const rx = b.x0 + 1.5 + R() * (b.x1 - b.x0 - 3), rz = b.z0 + 1.5 + R() * (b.z1 - b.z0 - 3), r = 1.2 + R() * 2, h = 0.6 + R() * 1.2;
        m.add(new THREE.ConeGeometry(r, h, 7), mat(rx, h / 2, rz, R() * 3), 0x857d6e);
        add({ type: 'frustum', x: rx, z: rz, y0: 0, y1: h, r0: r * 0.85, r1: 0.15, label: 'entulho' });
      }
      mapItems.boxes.push({ minX: b.x0, maxX: b.x1, minZ: b.z0, maxZ: b.z1 });
      if (R() < 0.5) roomSoldiers.push({ x: b.x0 + 2 + R() * (b.x1 - b.x0 - 4), z: b.z0 + 2 + R() * (b.z1 - b.z0 - 4), y: 0, pose: 'stand', h: R() * 6, city: true });
    });
    // carros civis destruídos nas ruas (queimados, sem rodas, tortos)
    const cars = new Merger();
    const carSpots = L.cars;
    carSpots.forEach(([x, z, h], k) => {
      const bus = k === 2, L = bus ? 11 : 4.3, W = bus ? 2.5 : 1.8, Hc = bus ? 2.8 : 1.4, col = [0x3a2e26, 0x4a3a2c, 0x2b2622, 0x5a4636][k % 4];
      cars.add(BOXG, mat(x, Hc * 0.35 + 0.15, z, h, W, Hc * 0.55, L, (R() - 0.5) * 0.08, (R() - 0.5) * 0.12), col);
      cars.add(BOXG, mat(x, Hc * 0.8 + 0.1, z + 0.2, h, W * 0.9, Hc * 0.4, L * (bus ? 0.95 : 0.5), 0, 0), 0x2a2420);
      aabbAdd(add, x, z, h, W / 2, L / 2, 0, Hc, bus ? 'ônibus destruído' : 'carro destruído');
    });
    scene.add(cars.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    scene.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
    return { blocks };
  }
  function aabbAdd(add, x, z, h, hw, hl, y0, y1, label) { const b = { type: 'box', label }; aabb(b, x, z, h, hw, hl, y0, y1); add(b); }

  /* ================= soldados (malhas instanciadas por parte) ================= */
  function buildSoldierMeshes(scene, n, R) {
    const BOX = new THREE.BoxGeometry(1, 1, 1), SPH = new THREE.SphereGeometry(1, 10, 8);
    const legG = BOX.clone(); legG.translate(0, -0.5, 0);
    const armG = BOX.clone(); armG.translate(0, -0.5, 0);
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const UNI = [0x5b6342, 0x4f5a3a, 0x666a48, 0x58553e];
    const parts = [
      { geo: legG, piv: [-0.1, 0.92, 0], s: [0.16, 0.9, 0.18], tint: 1, leg: 1 },
      { geo: legG, piv: [0.1, 0.92, 0], s: [0.16, 0.9, 0.18], tint: 1, leg: -1 },
      { geo: BOX, piv: [0, 1.22, 0], s: [0.42, 0.62, 0.26], mat: M(0x3d4a2a) },
      { geo: SPH, piv: [0, 1.64, 0], s: [0.11, 0.12, 0.11], mat: M(0xc89f7f) },
      { geo: SPH, piv: [0, 1.7, 0], s: [0.14, 0.1, 0.15], mat: M(0x4b5320) },
      { geo: armG, piv: [-0.25, 1.5, 0], s: [0.1, 0.6, 0.12], tint: 1, arm: 1 },
      { geo: armG, piv: [0.25, 1.5, 0], s: [0.1, 0.6, 0.12], tint: 1, arm: -1 },
      { geo: BOX, piv: [0.08, 1.45, 0], off: [0, 0, -0.42], s: [0.06, 0.1, 0.95], mat: M(0x1a1a1a), gun: 1 },
    ];
    parts.forEach((p) => {
      p.mesh = new THREE.InstancedMesh(p.geo, p.mat || M(0xffffff), Math.max(1, n));
      p.mesh.frustumCulled = false; p.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (n > 0) Lod.dyn(p.mesh);
      if (p.tint) for (let i = 0; i < n; i++) p.mesh.setColorAt(i, new THREE.Color(UNI[Math.floor(R() * UNI.length)]));
      scene.add(p.mesh);
    });
    const B = new THREE.Matrix4(), L = new THREE.Matrix4(), O = new THREE.Matrix4(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
    // s: soldado { x, y, z, h (direção do corpo), pose, aimP, alive, walk }
    function draw(i, s) {
      const lie = s.pose === 'lie' || !s.alive, sit = s.pose === 'sit';
      E.set(lie ? -Math.PI / 2 : 0, -s.h, 0, 'YXZ'); Q.setFromEuler(E);
      B.compose(P.set(s.x, s.y + (lie ? 0.15 : sit ? -0.45 : 0), s.z), Q, S.set(1, 1, 1));
      const aiming = s.alive && (s.pose === 'aim' || s.st === 'aim' || s.st === 'fire');
      const sw = s.walk ? Math.sin(s.walk) * 0.5 : 0;
      parts.forEach((p) => {
        let rx = 0;
        if (p.leg) rx = sit ? Math.PI / 2 : sw * p.leg;
        if (p.arm) rx = aiming ? Math.PI / 2 + s.aimP : sw * -p.arm * 0.6 + (s.alive ? 0.15 : 0);
        if (p.gun) rx = aiming ? s.aimP : 1.1;
        E.set(rx, 0, 0, 'YXZ'); Q.setFromEuler(E);
        L.compose(P.set(p.piv[0], p.piv[1], p.piv[2]), Q, S.set(1, 1, 1));
        O.compose(P.set(p.off ? p.off[0] : 0, p.off ? p.off[1] : 0, p.off ? p.off[2] : 0), Q.set(0, 0, 0, 1), S.set(p.s[0], p.s[1], p.s[2]));
        if (p.gun && !aiming) O.compose(P.set(0.18, -0.3, -0.1), Q.set(0, 0, 0, 1), S.set(p.s[0], p.s[1], p.s[2]));
        M4.multiplyMatrices(B, L).multiply(O);
        p.mesh.setMatrixAt(i, M4);
      });
    }
    function flush() { parts.forEach((p) => { p.mesh.instanceMatrix.needsUpdate = true; }); }
    return { draw, flush };
  }

  /* ================= combate: detecção, mira, balas, antiaérea, ataques de FPV ================= */
  function makeCombat(scene, W) {
    const { soldiers, aas, vehicles, army, walkable } = W;
    const MAXB = 400;
    /* Armas (alcance e precisão realistas contra um drone pequeno):
       - fuzil: alcança longe (atira até ~350 m), mas a chance cai muito com a distância (o drone vira um ponto);
       - metralhadora: rajadas, atira até ~600 m, dispersão maior;
       - calibre 12: só de perto (~45 m), mas solta 9 chumbos num leque: perto, acerta muito mais;
         os chumbos perdem velocidade rápido e somem;
       - antiaérea (abaixo): até ~1500 m, com a dispersão crescendo com a distância.
       see: até onde avista e avisa os outros; fire: até onde vale atirar; base: dispersão da arma (rad);
       far: quanto a pontaria piora por metro (difícil ver e acompanhar o drone longe). */
    const WPN = {
      rifle: { see: 450, fire: 350, vel: 800, base: 0.010, far: 0.00011, burst: [2, 5], cool: [0.12, 0.42], flash: 0.5 },
      mg: { see: 700, fire: 600, vel: 830, base: 0.012, far: 0.00009, burst: [8, 16], cool: [0.092, 0.092], flash: 0.7 },
      shotgun: { see: 200, fire: 45, vel: 400, base: 0.008, far: 0.0002, burst: [1, 3], cool: [0.55, 0.9], flash: 0.6, pellets: 9, spread: 0.012, drag: 3.2, life: 0.55 },
    };
    const bullets = [];
    // traçantes
    const trG = new THREE.BoxGeometry(1, 1, 1);
    const trMesh = new THREE.InstancedMesh(trG, new THREE.MeshBasicMaterial({ color: 0xffb347 }), 160);
    trMesh.frustumCulled = false; trMesh.count = 0; scene.add(trMesh);
    // clarões de boca
    const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,180,60,.8)'); gr.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const flashes = [];
    for (let k = 0; k < 24; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; scene.add(s); flashes.push({ s, t: 0 }); }
    let fi = 0;
    const flash = (x, y, z, size) => { const f = flashes[fi++ % flashes.length]; f.s.position.set(x, y, z); f.s.scale.set(size, size, size); f.s.visible = true; f.t = 0.05; };
    const g = 9.81;
    const qbuf = [];
    // visada livre entre dois pontos (ignora cerca, arame e o próprio drone)
    function los(ax, ay, az, bx, by, bz) {
      const ix = U.staticIndex; if (!ix) return true;
      const L = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(L / 2.5);
      for (let k = 1; k < n; k++) {
        const t = k / n; if (t * L < 1.2 || (1 - t) * L < 1.2) continue;
        const p = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t };
        if (p.y < -3) return false;
        if (p.y > 11) continue; // nada na zona passa de 9 m (torres, ruínas)
        Sim.query(ix, p.x, p.z, 1, qbuf);
        for (let q = qbuf.length - 1; q >= 0; q--) { const o = qbuf[q]; if (o.type === 'pit' || o.type === 'water' || o.label === 'cerca' || o.label === 'arame farpado') qbuf.splice(q, 1); }
        if (p.y < 0) { if (Sim.groundY(qbuf, p.x, p.z, p.y) > p.y + 0.05) return false; }
        if (Sim.collide(qbuf, p, 0.05)) return false;
      }
      return true;
    }
    function fire(sx, sy, sz, tx, ty, tz, vel, sigma, tracer, kind) {
      if (bullets.length >= MAXB) return;
      let dx = tx - sx, dy = ty - sy, dz = tz - sz; const L = Math.hypot(dx, dy, dz) || 1;
      dx /= L; dy /= L; dz /= L;
      // dispersão: dois ângulos normais
      const n1 = gauss() * sigma, n2 = gauss() * sigma;
      const ux = -dz, uz = dx, ul = Math.hypot(ux, uz) || 1; // lado
      const px = ux / ul, pz = uz / ul;
      const vx = dx + px * n1 - dx * dy * n2, vy = dy + (1 - dy * dy) * n2, vz = dz + pz * n1 - dz * dy * n2;
      const vl = Math.hypot(vx, vy, vz);
      bullets.push({ x: sx, y: sy, z: sz, vx: vx / vl * vel, vy: vy / vl * vel, vz: vz / vl * vel, t: 0, tracer, kind, cracked: false });
      return bullets[bullets.length - 1];
    }
    function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

    let inside = false, warnT = 0, wasHostile = null, hadDrone = false;
    const HIT_R = 0.16; // área que derruba quando atingida (corpo, motores, bateria; hélice fina passa muitas vezes)
    const est = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ok: false };
    const Mx = new THREE.Matrix4(), Qx = new THREE.Quaternion(), Vx = new THREE.Vector3(), Sx = new THREE.Vector3(), Ux = new THREE.Vector3(0, 0, 1);
    function hitDrone(d, kind) {
      d.hits = (d.hits || 0) + 1;
      if (kind === 'aa') { d.kill = 'Derrubado pela antiaérea'; return; }
      if (kind === 'pellet') { // chumbo de calibre 12: cada um faz pouco estrago, mas vêm vários
        if (Math.random() < 0.22) { d.kill = 'Derrubado: chumbo de calibre 12 na hélice/motor'; return; }
        d.dmg = Math.min(1, (d.dmg || 0) + 0.18);
        if (d.dmg >= 0.85) d.kill = 'Derrubado: drone crivado de chumbo';
        else if (!d.pelletT || performance.now() - d.pelletT > 1500) { d.pelletT = performance.now(); HUD.toast('Chumbo de espingarda na carcaça: perdeu força', 2); }
        return;
      }
      const r = Math.random();
      if (r < 0.45) d.kill = 'Derrubado: tiro na hélice/motor';
      else if (r < 0.6) d.kill = 'Derrubado: tiro na bateria';
      else {
        d.dmg = Math.min(1, (d.dmg || 0) + 0.45);
        if (d.dmg >= 0.85) d.kill = 'Derrubado: drone crivado de balas';
        else HUD.toast('Drone atingido na carcaça: perdeu força e está tremendo', 3);
      }
    }
    function update(dt, drone, time) {
      const hostile = War.hostile !== false;
      const dr = drone && drone.state !== 'off' && drone.state !== 'crashed' ? drone : null;
      if (dr && !hadDrone) reset(); // voo novo: ninguém continua mirando e as balas no ar somem
      hadDrone = !!dr;
      const nowIn = !!(dr && inArea(dr.pos.x, dr.pos.z));
      if (nowIn !== inside || (nowIn && wasHostile !== hostile)) {
        if (nowIn) HUD.toast(hostile ? 'Você cruzou a cerca da zona de guerra: vão atirar no drone' : 'Zona de guerra com hostilidade desligada: ninguém atira', 4);
        else if (inside && dr) HUD.toast('Saiu da zona de guerra', 2);
        inside = nowIn; wasHostile = hostile;
      }
      warnT -= dt;
      const L = Sfx.listener ? Sfx.listener() : null;
      // estimativa do alvo que os atiradores têm (com atraso de reação)
      if (dr) {
        const k = Math.min(1, dt * 3);
        if (!est.ok) { est.x = dr.pos.x; est.y = dr.pos.y; est.z = dr.pos.z; est.vx = est.vy = est.vz = 0; est.ok = true; }
        est.vx += (dr.vel.x - est.vx) * k; est.vy += (dr.vel.y - est.vy) * k; est.vz += (dr.vel.z - est.vz) * k;
        est.x = dr.pos.x; est.y = dr.pos.y; est.z = dr.pos.z;
      } else est.ok = false;
      const engage = hostile && nowIn && dr && !SAFE.some((s) => Math.abs(dr.pos.x - s.x) < 9 && Math.abs(dr.pos.z - s.z) < 9 && dr.pos.y < 6);
      const night = TOD.mode === 'night' ? 0.3 : TOD.mode === 'dusk' ? 0.65 : 1;
      let budget = 6; // checagens de visada por quadro (rodízio entre os atiradores)
      const T = dr ? { x: dr.pos.x, y: dr.pos.y + 0.1, z: dr.pos.z } : null;
      // ---- soldados
      for (let i = 0; i < soldiers.length; i++) {
        const s = soldiers[i];
        if (!s.alive) { army.draw(i, s); continue; }
        s.walk = 0;
        if (s.heard > 0) s.heard -= dt;
        let dist = 1e9;
        if (T) dist = Math.hypot(T.x - s.x, T.y - (s.y + 1.5), T.z - s.z);
        const W = WPN[s.weapon] || WPN.rifle;
        const range = W.see, fireRange = W.fire;
        if (engage && dist < range && (!s.inside || dist < 14)) {
          s.losT -= dt;
          if (s.losT <= 0 && budget > 0) { budget--; s.los = los(s.x, s.y + 1.5, s.z, T.x, T.y, T.z); s.losT = 0.35 + Math.random() * 0.3; }
          // avistar um drone pequeno demora: ~2 s a 30 m, ~10 s a 100 m, ~30 s a 200 m; à noite bem mais;
          // quem já avistou grita e os vizinhos acham mais rápido
          if (s.st === 'idle') {
            const rate = 1 / (1 + Math.pow(dist / 30, 2.5)) * (s.los ? 1 : 0.15) * night * (s.heard > 0 ? 2 : 1);
            if (Math.random() < rate * dt) { s.st = 'aim'; s.t = s.react; s.track = 0; for (const o of soldiers) if (o !== s && o.alive && Math.abs(o.x - s.x) < 60 && Math.abs(o.z - s.z) < 60) o.heard = 8; }
          }
        } else if (s.st !== 'idle') { s.st = 'idle'; s.t = 1 + Math.random() * 2; }
        if (s.st !== 'idle' && T) {
          const hx = T.x - s.x, hz = T.z - s.z, hd = Math.hypot(hx, hz);
          const wantH = Math.atan2(hx, -hz), wantP = Math.atan2(T.y - (s.y + 1.45), hd);
          s.h += Sim.angDiff(wantH, s.h) * Math.min(1, dt * 5); s.aimP += (wantP - s.aimP) * Math.min(1, dt * 5);
          s.track += dt;
          if (s.los) {
            s.t -= dt;
            if (s.st === 'aim' && s.t <= 0 && s.shooter && dist < fireRange) { s.st = 'fire'; s.burst = W.burst[0] + Math.floor(Math.random() * (W.burst[1] - W.burst[0] + 1)); s.cool = 0; }
            if (s.st === 'fire') {
              s.cool -= dt;
              if (s.cool <= 0 && s.burst > 0) {
                s.burst--; s.cool = W.cool[0] + Math.random() * (W.cool[1] - W.cool[0]);
                // mira: posição estimada + avanço (com erro); dispersão cai conforme acompanha
                const tof = dist / W.vel, lead = s.lead * s.skill;
                const ax = est.x + est.vx * tof * lead, ay = est.y + est.vy * tof * lead, az = est.z + est.vz * tof * lead;
                // fuzil para cima, sob estresse: ~10 mrad; metralhadora em rajada ~12 mrad; melhora acompanhando
                const sig = W.base / s.skill + 0.025 / (1 + s.track * 0.3) + dist * W.far; // longe: mal dá para ver o drone
                const mx = s.x + Math.sin(s.h) * 0.6, my = s.y + 1.45, mz = s.z - Math.cos(s.h) * 0.6;
                if (W.pellets) { // calibre 12: erro de mira no centro do leque + espalhamento de cada chumbo
                  const e = dist * sig, cx = ax + gauss() * e, cy = ay + gauss() * e, cz = az + gauss() * e;
                  for (let q = 0; q < W.pellets; q++) { const b = fire(mx, my, mz, cx, cy, cz, W.vel, W.spread, false, 'pellet'); if (b) { b.drag = W.drag; b.life = W.life; } }
                } else fire(mx, my, mz, ax, ay, az, W.vel, sig, s.weapon === 'mg' && s.burst % 4 === 0, 'rifle');
                flash(mx + Math.sin(s.h) * 0.4, my + Math.sin(s.aimP) * 0.4, mz - Math.cos(s.h) * 0.4, W.flash);
                Sfx.rifle(mx, my, mz);
              }
              if (s.burst <= 0 && s.cool <= 0) { s.st = 'aim'; s.t = 1.5 + Math.random() * 2.5; }
            }
          } else if (s.st === 'fire') s.st = 'aim';
        } else if (s.patrol && s.alive) { // patrulha: vai e volta
          s.pt = (s.pt || Math.random() * 10) + dt * 0.12;
          const u = (Math.sin(s.pt) + 1) / 2;
          const nx = s.home.x + s.patrol.ax + (s.patrol.bx - s.patrol.ax) * u, nz = s.home.z + s.patrol.az + (s.patrol.bz - s.patrol.az) * u;
          const mv = Math.hypot(nx - s.x, nz - s.z);
          if (mv > 1e-4) { s.h = Math.atan2(nx - s.x, -(nz - s.z)); s.walk = (s.walkP = (s.walkP || 0) + mv * 5); }
          if (walkable(nx, nz, s.y)) { s.x = nx; s.z = nz; } else { s.pt = Math.PI - s.pt; s.walk = 0; } // bloqueado: dá meia-volta
          s.aimP *= 0.9;
        } else s.aimP *= 0.9;
        army.draw(i, s);
      }
      army.flush();
      // ---- antiaéreas
      for (const a of aas) {
        if (!a.alive) continue;
        let can = false, dist = 1e9;
        if (engage && T) {
          dist = Math.hypot(T.x - a.x, T.y - 1.4, T.z - a.z);
          const agl = dr.pos.y - (dr.groundY || 0);
          if (dist < 1500 && agl > 4) {
            a.losT = (a.losT || 0) - dt;
            if (a.losT <= 0 && budget > 0) { budget--; a.los = los(a.x, 1.6, a.z, T.x, T.y, T.z); a.losT = 0.4; }
            can = a.los;
          }
        }
        // a guarnição também precisa avistar o drone (mesma conta dos soldados, um pouco melhor: está olhando para o céu)
        if (can && !a.spotted && Math.random() < 1.2 / (1 + Math.pow(dist / 30, 2.5)) * night * dt) a.spotted = true;
        if (!can) a.spotted = a.seen > 0 && a.spotted;
        if (can && a.spotted) a.seen += dt; else a.seen = Math.max(0, a.seen - dt);
        if (a.seen <= 0) a.spotted = false;
        // aponta com avanço; giro limitado (manual, ~50°/s)
        if (T && a.seen > 0) {
          const tof = dist / 970, ax = est.x + est.vx * tof * 0.85, ay = est.y + est.vy * tof * 0.85 + 0.5 * g * tof * tof, az = est.z + est.vz * tof * 0.85;
          const wantY = Math.atan2(ax - a.x, -(az - a.z)), wantP = Math.atan2(ay - 1.4, Math.hypot(ax - a.x, az - a.z));
          const rate = 0.9 * dt;
          a.yaw += Math.max(-rate, Math.min(rate, Sim.angDiff(wantY, a.yaw))); a.pitch += Math.max(-rate, Math.min(rate, wantP - a.pitch));
          a.err = Math.abs(Sim.angDiff(wantY, a.yaw)) + Math.abs(wantP - a.pitch);
          a.aim = { x: ax, y: ay, z: az };
        }
        a.mount.rotation.y = -a.yaw; a.guns.rotation.x = a.pitch;
        a.cool -= dt;
        if (can && a.seen > 1.5 && a.err < 0.05 && a.cool <= 0 && a.burst <= 0) { a.burst = 0.3 + Math.random() * 0.4; }
        if (a.burst > 0) {
          a.burst -= dt; a.shotT -= dt;
          while (a.shotT <= 0) {
            a.shotT += a.rate;
            const fx = Math.sin(a.yaw) * Math.cos(a.pitch), fy = Math.sin(a.pitch), fz = -Math.cos(a.yaw) * Math.cos(a.pitch);
            const side = (a.side = -(a.side || 1)) * 0.28;
            const mx = a.x + fx * 3.4 + Math.cos(a.yaw) * side, my = 1.4 + fy * 3.4, mz = a.z + fz * 3.4 + Math.sin(a.yaw) * side;
            const ax = a.aim.x + fx * 0, ay = a.aim.y, az = a.aim.z;
            // dispersão da arma ~4 mrad + erro de rastreio manual (cai de ~14 para ~6 mrad acompanhando)
            fire(mx, my, mz, ax, ay, az, 970, 0.004 + 0.006 + 0.008 / (1 + a.seen * 0.3) + a.err * 0.3 + dist * 0.000012, true, 'aa'); // longe: pior
            flash(mx, my, mz, 1.3);
            if (side > 0) Sfx.cannon(mx, my, mz);
          }
          if (a.burst <= 0) a.cool = 0.8 + Math.random() * 1.5;
        }
      }
      // ---- balas
      let tr = 0;
      for (let k = bullets.length - 1; k >= 0; k--) {
        const b = bullets[k];
        const ox = b.x, oy = b.y, oz = b.z;
        if (b.drag) { const kd = Math.exp(-b.drag * dt); b.vx *= kd; b.vy *= kd; b.vz *= kd; } // chumbo perde velocidade rápido
        b.vy -= g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.t += dt;
        // passou perto do drone? (aproximação mais curta no trecho deste quadro)
        if (dr && dr.state !== 'crashed') {
          const c = closest(ox, oy, oz, b.x, b.y, b.z, dr.pos.x, dr.pos.y + 0.05, dr.pos.z);
          if (c.d < HIT_R) { hitDrone(dr, b.kind); Sfx.clang(dr.pos.x, dr.pos.y, dr.pos.z); bullets.splice(k, 1); continue; }
        }
        if (L && !b.cracked) { const c = closest(ox, oy, oz, b.x, b.y, b.z, L.x, L.y, L.z); if (c.d < 6) { b.cracked = true; Sfx.crack(c.x, c.y, c.z); } }
        if (b.y < -0.2 || b.t > (b.life || 4)) {
          if (b.y < 0.5 && L && Math.hypot(b.x - L.x, b.z - L.z) < 150 && window.Dust) Dust.emit(b.x, 0.1, b.z, 3, { size: 0.3, grow: 1.5, spread: 0.2, up: 1.5, life: 0.8, alpha: 0.4, color: 0x7a6a4a });
          bullets.splice(k, 1); continue;
        }
        if (b.tracer && tr < 160) {
          const v = Math.hypot(b.vx, b.vy, b.vz);
          Vx.set(b.vx / v, b.vy / v, b.vz / v); Qx.setFromUnitVectors(Ux, Vx);
          const len = b.kind === 'aa' ? 7 : 4;
          Mx.compose(Sx.set(b.x - Vx.x * len / 2, b.y - Vx.y * len / 2, b.z - Vx.z * len / 2), Qx, new THREE.Vector3(b.kind === 'aa' ? 0.09 : 0.05, b.kind === 'aa' ? 0.09 : 0.05, len));
          trMesh.setMatrixAt(tr++, Mx);
        }
      }
      trMesh.count = tr; trMesh.instanceMatrix.needsUpdate = true;
      flashes.forEach((f) => { if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.s.visible = false; } });
      void time;
    }
    function closest(ax, ay, az, bx, by, bz, px, py, pz) {
      const ux = bx - ax, uy = by - ay, uz = bz - az, L2 = ux * ux + uy * uy + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / L2));
      const x = ax + ux * t, y = ay + uy * t, z = az + uz * t;
      return { d: Math.hypot(px - x, py - y, pz - z), x, y, z };
    }

    /* ---- ataque de drone FPV no ponto p (com velocidade v): devolve a mensagem ---- */
    function impact(p, v, opts) {
      opts = opts || {};
      const R = opts.radius || 3.5; // raio letal dos estilhaços (carga de RPG ~ 2 a 5 m)
      const msgs = [];
      // pessoas
      let killed = 0;
      soldiers.forEach((s) => { if (s.alive && Math.hypot(s.x - p.x, s.y + 1 - p.y, s.z - p.z) < R && losStrict(p, s)) { s.alive = false; s.st = 'idle'; killed++; } });
      // antiaérea
      aas.forEach((a) => { if (a.alive && Math.hypot(a.x - p.x, 1.2 - p.y, a.z - p.z) < (opts.small ? 1.6 : 2.6)) { a.alive = false; a.guns.rotation.x = -0.15; a.mount.rotation.z = 0.2; msgs.push('Antiaérea destruída'); soldiers.forEach((s) => { if (s.crew === a) s.alive = false; }); } });
      // veículos: o ponto de impacto no sistema do veículo
      for (const vh of vehicles) {
        const dx = p.x - vh.x, dz = p.z - vh.z;
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
        const c = Math.cos(vh.h), s = Math.sin(vh.h);
        const lx = dx * c + dz * s, lz = -dx * s + dz * c; // lz < 0 = frente
        if (Math.abs(lx) > vh.hw + 0.4 || Math.abs(lz) > vh.hl + 0.4 || p.y > 3.4) continue;
        if (vh.dead) { msgs.push((vh.kind === 'tank' ? 'Tanque' : 'Veículo') + ' já estava destruído'); break; }
        msgs.push(vehicleHit(vh, lx, p.y, lz, v, opts.small));
        break;
      }
      if (killed) msgs.push(killed === 1 ? '1 soldado atingido' : killed + ' soldados atingidos');
      if (!msgs.length) msgs.push(opts.room ? 'Impacto dentro do abrigo' : 'Impacto sem alvo');
      return msgs.join(' · ');
    }
    function losStrict(p, s) { return los(p.x, p.y + 0.2, p.z, s.x, s.y + 1, s.z) || Math.hypot(s.x - p.x, s.z - p.z) < 1.5; }
    function kill(vh, why) {
      vh.dead = true; vh.speed = 0; vh.smokeT = 90;
      vh.mat.color.setHex(0x5a4a40);
      if (vh.snd) Sfx.remove(vh.snd);
      return why;
    }
    function vehicleHit(vh, lx, y, lz, v, small) {
      const down = v ? -v.y / (Math.hypot(v.x, v.y, v.z) || 1) : 0.5; // vindo de cima?
      const top = y > 1.3, turretD = Math.hypot(lx, lz - 0.2);
      if (small) { // granada ou carga pequena (drone DJI): só fura o que não tem blindagem ou entra por uma abertura
        if (vh.kind === 'truck') return kill(vh, 'Caminhão destruído (sem blindagem)');
        if (vh.kind === 'apc') return y > 1.9 && Math.abs(lx) < 0.7 && Math.abs(lz) < 1 ? kill(vh, 'Entrou pela escotilha: BLINDADO DESTRUÍDO') : 'Blindado: só estilhaços na blindagem, sem efeito';
        if (vh.cage && y > 2.0 && turretD < 2.0 && lz < 1.7) return 'A grade anti-drone segurou a carga';
        if (Math.hypot(lx - 0.45, lz - 0.45) < 0.5 && y > 1.85) return kill(vh, 'Entrou pela escotilha aberta: TANQUE DESTRUÍDO');
        if (lz > 1.6 && top) { vh.stuck = true; return 'Grade do motor danificada: tanque imobilizado (não destruído)'; }
        return 'Carga pequena demais para a blindagem do tanque: sem efeito';
      }
      if (vh.kind !== 'tank') return kill(vh, (vh.kind === 'apc' ? 'Blindado' : 'Caminhão') + ' destruído (blindagem fina)');
      if (vh.cage && y > 2.0 && turretD < 2.0 && lz < 1.7) return 'A grade anti-drone segurou o impacto: tanque intacto';
      if (lz > 1.6 && (top || lz > 3.1)) return kill(vh, 'Acertou o compartimento do motor: TANQUE DESTRUÍDO');
      if (turretD > 1.1 && turretD < 1.75 && y > 1.3 && y < 1.85) return kill(vh, 'Acertou o anel da torre: TANQUE DESTRUÍDO');
      if (Math.hypot(lx - 0.45, lz - 0.45) < 0.5 && y > 1.85) return kill(vh, 'Entrou pela escotilha: TANQUE DESTRUÍDO');
      if (Math.abs(lx) > 1.1 && y < 1.0) { vh.stuck = true; return 'Acertou a lagarta: tanque imobilizado, mas não destruído'; }
      if (top && turretD < 1.3 && down > 0.6) return 'Teto da torre: tripulação abalada, tanque não destruído';
      return lz < -1 ? 'Impacto sem efeito: blindagem frontal' : 'Impacto sem efeito: blindagem lateral';
    }
    // missão nova: os veículos (menos as carcaças) voltam inteiros e com o motor ligado
    function revive() {
      for (const vh of vehicles) {
        if (vh.wreck || !vh.dead && !vh.stuck) continue;
        vh.dead = false; vh.stuck = false; vh.smokeT = 0; vh.mat.color.setHex(0xffffff);
        if (vh.snd) Sfx.source(vh.kind, vh.snd);
      }
    }
    function reset() {
      bullets.length = 0;
      soldiers.forEach((s) => { if (s.alive) { s.st = 'idle'; s.heard = 0; s.burst = 0; } });
      aas.forEach((a) => { a.seen = 0; a.spotted = false; a.burst = 0; a.cool = 1; });
      est.ok = false;
    }
    return { update, impact, los, reset, revive, bullets: () => bullets.length };
  }

  window.War = { build, AREA, HOLE, hostile: true, inArea };
})();
