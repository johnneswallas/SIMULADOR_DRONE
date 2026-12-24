/* Prédios e casas vazados: o drone entra por um vão e sai por outro (sem nada dentro, paredes escuras).
   block(): prédio em caixa com "vazios" (túnel no térreo, andar aberto, corredor em L, átrio, chaminé em S);
   a parte cheia vira caixas de colisão e só as faces à mostra são desenhadas (fachada com janelas por fora,
   concreto escuro por dentro). openHouse(): casa com porta e janelas abertas na frente e no fundo, vazia,
   piso de cima com um buraco nas de 2 andares. course(): portões do desafio "Por dentro dos prédios". */
(function () {
  'use strict';
  const { mat } = U;
  const IN_WALL = 0x4b4e53, IN_FLOOR = 0x5d5b57, IN_CEIL = 0x3c3f44;

  /* ---------- prédio com vazios ----------
     o: { x0, x1, z0, z1, h, voids: [[x0, x1, y0, y1, z0, z1]], outer (Merger com janelas), inner (Merger escuro),
          roof (Merger do telhado), tint, cw, ch, ou, ov, label } */
  function block(add, o) {
    const uniq = (a) => [...new Set(a.map((v) => Math.round(v * 1000) / 1000))].sort((p, q) => p - q);
    const clip = (v, a, b) => Math.max(a, Math.min(b, v));
    const xs = uniq([o.x0, o.x1, ...o.voids.flatMap((v) => [clip(v[0], o.x0, o.x1), clip(v[1], o.x0, o.x1)])]);
    const ys = uniq([0, o.h, ...o.voids.flatMap((v) => [clip(v[2], 0, o.h), clip(v[3], 0, o.h)])]);
    const zs = uniq([o.z0, o.z1, ...o.voids.flatMap((v) => [clip(v[4], o.z0, o.z1), clip(v[5], o.z0, o.z1)])]);
    const nx = xs.length - 1, ny = ys.length - 1, nz = zs.length - 1;
    const solid = (i, j, k) => {
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return false;
      const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2, cz = (zs[k] + zs[k + 1]) / 2;
      return !o.voids.some((v) => cx > v[0] && cx < v[1] && cy > v[2] && cy < v[3] && cz > v[4] && cz < v[5]);
    };
    const { cw, ch, ou, ov, tint } = o;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) {
      if (!solid(i, j, k)) { // vão no térreo: piso de concreto
        if (j === 0) o.inner.quad([xs[i], 0.03, zs[k + 1]], [xs[i + 1], 0.03, zs[k + 1]], [xs[i + 1], 0.03, zs[k]], [xs[i], 0.03, zs[k]], null, IN_FLOOR);
        continue;
      }
      const a0 = xs[i], a1 = xs[i + 1], b0 = ys[j], b1 = ys[j + 1], c0 = zs[k], c1 = zs[k + 1];
      // +z
      if (!solid(i, j, k + 1)) {
        if (k + 1 === nz) o.outer.quad([a0, b0, c1], [a1, b0, c1], [a1, b1, c1], [a0, b1, c1], [ou + (a0 - o.x0) / cw, ov + b0 / ch, ou + (a1 - o.x0) / cw, ov + b1 / ch], tint);
        else o.inner.quad([a0, b0, c1], [a1, b0, c1], [a1, b1, c1], [a0, b1, c1], null, IN_WALL);
      }
      if (!solid(i, j, k - 1)) {
        if (k === 0) o.outer.quad([a1, b0, c0], [a0, b0, c0], [a0, b1, c0], [a1, b1, c0], [ou + (o.x1 - a1) / cw, ov + b0 / ch, ou + (o.x1 - a0) / cw, ov + b1 / ch], tint);
        else o.inner.quad([a1, b0, c0], [a0, b0, c0], [a0, b1, c0], [a1, b1, c0], null, IN_WALL);
      }
      if (!solid(i + 1, j, k)) {
        if (i + 1 === nx) o.outer.quad([a1, b0, c1], [a1, b0, c0], [a1, b1, c0], [a1, b1, c1], [ou + (o.z1 - c1) / cw, ov + b0 / ch, ou + (o.z1 - c0) / cw, ov + b1 / ch], tint);
        else o.inner.quad([a1, b0, c1], [a1, b0, c0], [a1, b1, c0], [a1, b1, c1], null, IN_WALL);
      }
      if (!solid(i - 1, j, k)) {
        if (i === 0) o.outer.quad([a0, b0, c0], [a0, b0, c1], [a0, b1, c1], [a0, b1, c0], [ou + (c0 - o.z0) / cw, ov + b0 / ch, ou + (c1 - o.z0) / cw, ov + b1 / ch], tint);
        else o.inner.quad([a0, b0, c0], [a0, b0, c1], [a0, b1, c1], [a0, b1, c0], null, IN_WALL);
      }
      if (!solid(i, j + 1, k)) {
        if (j + 1 === ny) o.roof.quad([a0, b1, c1], [a1, b1, c1], [a1, b1, c0], [a0, b1, c0], null, 0x8a8d90);
        else o.inner.quad([a0, b1, c1], [a1, b1, c1], [a1, b1, c0], [a0, b1, c0], null, IN_FLOOR);
      }
      if (j > 0 && !solid(i, j - 1, k)) o.inner.quad([a0, b0, c0], [a1, b0, c0], [a1, b0, c1], [a0, b0, c1], null, IN_CEIL);
    }
    // colisão: colunas cheias juntadas na vertical, depois vizinhas iguais juntadas em x
    const cols = [];
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      let j = 0;
      while (j < ny) {
        if (!solid(i, j, k)) { j++; continue; }
        let e = j; while (e + 1 < ny && solid(i, e + 1, k)) e++;
        cols.push({ i, k, y0: ys[j], y1: ys[e + 1] }); j = e + 1;
      }
    }
    const used = new Set();
    cols.forEach((c, n) => {
      if (used.has(n)) return;
      let i1 = c.i;
      for (;;) { const m = cols.findIndex((q, qn) => !used.has(qn) && q.k === c.k && q.i === i1 + 1 && q.y0 === c.y0 && q.y1 === c.y1); if (m < 0) break; used.add(m); i1++; }
      add({ type: 'box', minX: xs[c.i], maxX: xs[i1 + 1], minY: c.y0, maxY: c.y1, minZ: zs[c.k], maxZ: zs[c.k + 1], label: o.label || 'prédio' });
    });
  }

  /* vazios de cada tipo, num prédio quadrado de centro (cx, cz), meio lado s e altura h; e os portões do desafio */
  function kind(type, cx, cz, s, h) {
    const x0 = cx - s, x1 = cx + s, z0 = cz - s, z1 = cz + s, E = Math.PI / 2, W = -Math.PI / 2, N = 0, S = Math.PI;
    if (type === 'tunelX') return { voids: [[x0, x1, 0, 4.5, cz - 3.5, cz + 3.5]], gates: [[x0, 2.25, cz, E, 7, 4.5, 'entrada do túnel'], [x1, 2.25, cz, E, 7, 4.5, 'saída do túnel']] };
    if (type === 'tunelZ') return { voids: [[cx - 3.5, cx + 3.5, 0, 4.5, z0, z1]], gates: [[cx, 2.25, z1, N, 7, 4.5, 'entrada do túnel'], [cx, 2.25, z0, N, 7, 4.5, 'saída do túnel']] };
    if (type === 'andar') {
      const y = Math.max(6.4, Math.round(h * 0.42 / 3.2) * 3.2), y1 = y + 4;
      return { voids: [[cx - s + 2, cx + s - 2, y, y1, z0, cz - 2], [cx - s + 2, cx + s - 2, y, y1, cz + 2, z1], [x0, cx - 2, y, y1, cz - s + 2, cz + s - 2], [cx + 2, x1, y, y1, cz - s + 2, cz + s - 2]],
        gates: [[x0, y + 2, cz - 4.5, E, 4.5, 4, 'andar aberto (entrada)'], [x1, y + 2, cz + 4.5, E, 4.5, 4, 'andar aberto (saída)']] };
    }
    if (type === 'L') return { voids: [[cx - 2.5, cx + 2.5, 0, 4.5, cz - 2.5, z1], [cx - 2.5, x1, 0, 4.5, cz - 2.5, cz + 2.5]], gates: [[cx, 2.25, z1, N, 5, 4.5, 'corredor em L (entrada)'], [x1, 2.25, cz, E, 5, 4.5, 'corredor em L (saída)']] };
    if (type === 'atrio') return { voids: [[cx - 4, cx + 4, 0, h + 1, cz - 4, cz + 4], [cx + 4, x1, 0, 4.5, cz - 3, cz + 3]], gates: [[x1, 2.25, cz, W, 6, 4.5, 'átrio (entrada)']], top: [cx, h + 3, cz, 'átrio (saia pelo teto)'] };
    if (type === 'S') return { voids: [[x0, cx - 1, 0, 4, cz - 3, cz + 3], [cx - 1, cx + 4, 0, 12, cz - 3, cz + 3], [cx + 4, x1, 8, 12, cz - 3, cz + 3]],
      gates: [[x0, 2, cz, E, 6, 4, 'chaminé (entrada embaixo)'], [x1, 10, cz, E, 6, 4, 'chaminé (saída em cima)']] };
    return { voids: [], gates: [] };
  }

  /* ---------- casa aberta ----------
     g = geometria de City.house (x0..x1, z0..z1, wallH, roofH, rx0, rx1, ez0, ez1, ey, wallColor, roofColor);
     front: -1 = frente para o norte; floors: 1 ou 2. Devolve os portões (porta da frente e saída no fundo). */
  function wall(m, add, ax, az, bx, bz, y0, y1, t, col, label, holes) {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, alongX = Math.abs(ux) > 0.5;
    const piece = (s0, s1, h0, h1) => {
      if (s1 - s0 < 0.02 || h1 - h0 < 0.02) return;
      const cx = ax + ux * (s0 + s1) / 2, cz = az + uz * (s0 + s1) / 2, sx = alongX ? s1 - s0 : t, sz = alongX ? t : s1 - s0;
      m.add(new THREE.BoxGeometry(sx, h1 - h0, sz), mat(cx, (h0 + h1) / 2, cz), col);
      add({ type: 'box', minX: cx - sx / 2, maxX: cx + sx / 2, minY: h0, maxY: h1, minZ: cz - sz / 2, maxZ: cz + sz / 2, label });
    };
    // a parede vira faixas verticais entre as bordas dos vãos; em cada faixa, o cheio fica entre os vãos dela
    const hs = holes || [];
    const cuts = [...new Set([0, L, ...hs.flatMap((h) => [Math.max(0, Math.min(L, h[0])), Math.max(0, Math.min(L, h[1]))])])].sort((p, q) => p - q);
    for (let c = 0; c + 1 < cuts.length; c++) {
      const s0 = cuts[c], s1 = cuts[c + 1], mid = (s0 + s1) / 2;
      const gaps = hs.filter((h) => h[0] < mid && h[1] > mid).map((h) => [h[2], h[3]]).sort((p, q) => p[0] - q[0]);
      let y = y0;
      gaps.forEach(([g0, g1]) => { piece(s0, s1, y, Math.max(y, g0)); y = Math.max(y, g1); });
      piece(s0, s1, y, y1);
    }
  }
  function openHouse(m, add, g, o) {
    const { x0, x1, z0, z1, wallH } = g, t = 0.2, wc = g.wallColor, cx = (x0 + x1) / 2, w = x1 - x0, d = z1 - z0, two = o.floors > 1;
    const DOOR = [w / 2 - 1.1, w / 2 + 1.1, 0, 2.4], label = 'casa';
    const winF = (k) => [w * k - 0.6, w * k + 0.6, 1.0, 2.15];
    const up = two ? [[w * 0.25 - 0.8, w * 0.25 + 0.8, 3.9, 5.3], [w * 0.75 - 0.8, w * 0.75 + 0.8, 3.9, 5.3]] : [];
    // frente e fundo: porta no meio (alinhadas: dá para atravessar reto), uma janela de cada lado
    const fb = [DOOR, winF(0.2), winF(0.8), ...up];
    wall(m, add, x0, z1 - t / 2, x1, z1 - t / 2, 0, wallH, t, wc, label, fb);
    wall(m, add, x0, z0 + t / 2, x1, z0 + t / 2, 0, wallH, t, wc, label, fb);
    const side = [[d / 2 - 0.6, d / 2 + 0.6, 1.0, 2.15], ...(two ? [[d / 2 - 0.6, d / 2 + 0.6, 3.9, 5.05]] : [])];
    wall(m, add, x0 + t / 2, z0 + t, x0 + t / 2, z1 - t, 0, wallH, t, wc, label, side);
    wall(m, add, x1 - t / 2, z0 + t, x1 - t / 2, z1 - t, 0, wallH, t, wc, label, side);
    // piso de madeira e forro (o forro fica no beiral do telhado, que é sólido para a colisão)
    const zf = o.front < 0 ? z0 : z1, zb = o.front < 0 ? z1 : z0;
    m.quad([x0 + t, 0.03, z1 - t], [x1 - t, 0.03, z1 - t], [x1 - t, 0.03, z0 + t], [x0 + t, 0.03, z0 + t], null, 0x9a7a5a);
    m.quad([x0, g.ey - 0.02, z0], [x1, g.ey - 0.02, z0], [x1, g.ey - 0.02, z1], [x0, g.ey - 0.02, z1], null, 0xe8e2d6);
    if (two) { // laje do 2º andar com um buraco perto do fundo para subir por dentro
      const Y0 = 2.8, Y1 = 3.0, hz0 = zb === z0 ? z0 + t : z1 - t - 2.6, hz1 = hz0 + 2.6, hx0 = cx - 1.3, hx1 = cx + 1.3;
      const slab = (a0, a1, b0, b1) => { if (a1 - a0 < 0.05 || b1 - b0 < 0.05) return; m.add(new THREE.BoxGeometry(a1 - a0, Y1 - Y0, b1 - b0), mat((a0 + a1) / 2, (Y0 + Y1) / 2, (b0 + b1) / 2), 0xb89a78); add({ type: 'box', minX: a0, maxX: a1, minY: Y0, maxY: Y1, minZ: b0, maxZ: b1, label: 'piso da casa' }); };
      slab(x0 + t, x1 - t, z0 + t, hz0); slab(x0 + t, x1 - t, hz1, z1 - t); slab(x0 + t, hx0, hz0, hz1); slab(hx1, x1 - t, hz0, hz1);
    }
    // porta aberta (folha girada 90°, cor forte para achar de longe)
    const hx = cx - 1.1, dz = zf === z1 ? -1 : 1;
    m.add(new THREE.BoxGeometry(0.06, 2.3, 1.05), mat(hx + 0.05, 1.15, zf + dz * 0.6), o.doorColor || 0xffb000);
    add({ type: 'box', minX: hx, maxX: hx + 0.1, minY: 0, maxY: 2.3, minZ: Math.min(zf, zf + dz * 1.15), maxZ: Math.max(zf, zf + dz * 1.15), label: 'porta' });
    // telhado: as duas águas e os oitões como na casa normal
    const { rx0, rx1, ez0, ez1, ey, roofH } = g, rc = g.roofColor;
    m.quad([rx0, ey, ez1], [rx1, ey, ez1], [rx1, wallH + roofH, (z0 + z1) / 2], [rx0, wallH + roofH, (z0 + z1) / 2], null, rc);
    m.quad([rx1, ey, ez0], [rx0, ey, ez0], [rx0, wallH + roofH, (z0 + z1) / 2], [rx1, wallH + roofH, (z0 + z1) / 2], null, rc);
    m.triangle([x1, wallH, z1], [x1, wallH, z0], [x1, wallH + roofH, (z0 + z1) / 2], wc);
    m.triangle([x0, wallH, z0], [x0, wallH, z1], [x0, wallH + roofH, (z0 + z1) / 2], wc);
    add({ type: 'roof', x0: rx0, x1: rx1, z0: ez0, z1: ez1, zc: (z0 + z1) / 2, y0: ey, y1: wallH + roofH, label: 'telhado' });
    if (g.chimney) add({ type: 'frustum', x: g.chimney.x, z: g.chimney.z, y0: g.chimney.y0, y1: g.chimney.y1, r0: 0.36, r1: 0.32, label: 'chaminé' });
    // portões: entra pela porta da frente; sai pela porta do fundo (térrea) ou pela janela de cima do fundo (2 andares)
    const inH = o.front < 0 ? Math.PI : 0; // andando da frente para o fundo
    const gates = [[cx, 1.2, zf, inH, 2.2, 2.4, 'porta da frente']];
    if (two) gates.push([x0 + w * 0.25, 4.6, zb, inH, 1.6, 1.4, 'janela de cima (fundo)']);
    else gates.push([cx, 1.2, zb, inH, 2.2, 2.4, 'porta do fundo']);
    return gates;
  }

  // portão do desafio no formato dos checkpoints do campo de treinamento
  const gate = ([x, y, z, heading, w, h, label], where) => ({ type: 'gate', x, y, z, heading, w, h, label: where + ': ' + label });
  const groups = [];
  function register(where, gates, top) {
    const cps = gates.map((g) => gate(g, where));
    if (top) cps.push({ type: 'sphere', x: top[0], y: top[1], z: top[2], r: 3.5, label: where + ': ' + top[3] });
    groups.push({ where, cps });
  }
  // percurso: do ponto de partida, sempre o prédio/casa aberto mais perto ainda não visitado
  function course(x, z) {
    const left = groups.slice(), out = [];
    while (left.length) {
      let bi = 0, bd = Infinity;
      left.forEach((g, i) => { const d = Math.hypot(g.cps[0].x - x, g.cps[0].z - z); if (d < bd) { bd = d; bi = i; } });
      const g = left.splice(bi, 1)[0];
      out.push(...g.cps);
      const last = g.cps[g.cps.length - 1]; x = last.x; z = last.z;
    }
    return out;
  }

  window.Hollow = { block, kind, wall, openHouse, register, course, groups };
})();
