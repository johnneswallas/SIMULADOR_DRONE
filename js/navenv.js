/* Ambiente de navegação: satélites do GPS (prédios tapam o céu), câmera de baixo (posicionamento visual),
   interferência na bússola (metal e alta tensão) e sinal do controle (distância e obstáculos entre piloto e drone).
   Não depende do Three.js (dá para testar no Node). */
(function (root) {
  'use strict';
  const Sim = root.Sim || (typeof require !== 'undefined' ? require('./sim.js') : null);
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const SECT = 72; // setores do céu (azimute, 5° cada)

  /* world: { obstacles, magSources } */
  function create(world) {
    const tall = [], over = [], blk = [];
    for (const o of world.obstacles) {
      if (o.type === 'box') {
        const h = o.maxY - o.minY, w = Math.min(o.maxX - o.minX, o.maxZ - o.minZ);
        if (o.maxY >= 10 && h >= 6 && w >= 3) tall.push({ x0: o.minX, x1: o.maxX, z0: o.minZ, z1: o.maxZ, y1: o.maxY });
        if (o.minY > 1.5 && w >= 1.5) over.push({ k: 'box', o, solid: 1 });
        if (h >= 2.5 && w >= 2.5) blk.push({ x0: o.minX, x1: o.maxX, y0: o.minY, y1: o.maxY, z0: o.minZ, z1: o.maxZ,
          a: (o.label === 'contêiner') ? 0.75 : (w >= 12 && h >= 8) ? 0.5 : 0.75 });
      } else if (o.type === 'frustum') {
        const r = Math.max(o.r0, o.r1);
        if (r >= 1.2 && o.y1 - o.y0 >= 4 && !/torre|guindaste/.test(o.label || '')) {
          if (o.y1 >= 10) tall.push({ x0: o.x - r, x1: o.x + r, z0: o.z - r, z1: o.z + r, y1: o.y1 });
          blk.push({ x0: o.x - r * 0.8, x1: o.x + r * 0.8, y0: o.y0, y1: o.y1, z0: o.z - r * 0.8, z1: o.z + r * 0.8, a: r > 5 ? 0.55 : 0.75 });
        }
      } else if (o.type === 'sphere') {
        const tree = o.label === 'árvore';
        if (o.r >= 1) over.push({ k: 'sph', o, solid: tree ? 0 : 1 });
        if (tree) blk.push({ sph: true, x: o.x, y: o.y, z: o.z, r: o.r, a: 0.92 });
        else if (o.r >= 3) blk.push({ sph: true, x: o.x, y: o.y, z: o.z, r: o.r, a: 0.6 });
      } else if (o.type === 'seg' && o.r >= 0.25) {
        over.push({ k: 'seg', o, solid: 1 });
      } else if (o.type === 'roof') {
        over.push({ k: 'roof', o, solid: 1 });
      } else if (o.type === 'tube' && Math.max(o.r0, o.r1) >= 3) { // silo, caixa d'água: chapa de metal
        const r = Math.max(o.r0, o.r1), y0 = Math.min(o.y0, o.y1), y1 = Math.max(o.y0, o.y1);
        if (Math.abs(o.r0 - o.r1) < 0.5) { // parede
          if (y1 >= 10) tall.push({ x0: o.x - r, x1: o.x + r, z0: o.z - r, z1: o.z + r, y1 });
          blk.push({ x0: o.x - r * 0.85, x1: o.x + r * 0.85, y0, y1, z0: o.z - r * 0.85, z1: o.z + r * 0.85, a: 0.3 });
        } else over.push({ k: 'tube', o, solid: 1 }); // telhado cônico
      }
    }
    const ctx = { tall, over, blk, mag: world.magSources || [], t: { gps: 1e9, link: 1e9 }, st: null };
    reset(ctx);
    return ctx;
  }

  function reset(ctx) {
    ctx.base = 18 + Math.floor(Math.random() * 4);   // satélites com céu aberto neste voo
    ctx.t.gps = ctx.t.link = 1e9;                     // calcula já no primeiro quadro
    ctx.st = {
      sats: ctx.base, satsF: ctx.base, gpsOk: true, okT: 0, vision: false, sigma: 0.45, sigmaV: 0.2,
      mag: 0, magErr: 0, magBad: false, magWarn: false, roof: false,
      q: 1, qRaw: 1, bars: 5, lost: false, lostT: 0, latency: 0.13, sky: 0, overhead: 0,
    };
  }

  // fração do céu tapada (acima de ~20°) e coisas em cima do drone
  function sky(ctx, p) {
    const sec = new Float32Array(SECT);
    for (const b of ctx.tall) {
      if (p.y >= b.y1) continue;
      const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1), dz = Math.max(b.z0 - p.z, 0, p.z - b.z1);
      const dh = Math.hypot(dx, dz);
      if (dh > 90 || dh < 0.3) continue;
      const el = Math.atan2(b.y1 - p.y, dh);
      if (el < 20 * DEG) continue;
      const w = clamp((el - 20 * DEG) / (30 * DEG), 0, 1);
      // faixa de azimute ocupada pelos cantos
      const angs = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].map(([x, z]) => Math.atan2(x - p.x, -(z - p.z)));
      const ref = angs[0];
      let lo = 0, hi = 0;
      for (const a of angs) { let d = a - ref; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; lo = Math.min(lo, d); hi = Math.max(hi, d); }
      // setores cujo centro fica dentro da faixa
      const s0 = Math.ceil((ref + lo) / (2 * Math.PI) * SECT - 0.5), s1 = Math.floor((ref + hi) / (2 * Math.PI) * SECT - 0.5);
      for (let s = s0; s <= s1; s++) { const i = ((s % SECT) + SECT) % SECT; if (w > sec[i]) sec[i] = w; }
    }
    let b = 0; for (let i = 0; i < SECT; i++) b += sec[i];
    b /= SECT;
    // em cima do drone: laje, cano, braço do guindaste, copa de árvore
    let solid = 0, leaves = 0, big = 0;
    for (const it of ctx.over) {
      const o = it.o;
      if (o.bx0 !== undefined && (p.x < o.bx0 || p.x > o.bx1 || p.z < o.bz0 || p.z > o.bz1)) continue;
      let above = false;
      if (it.k === 'box') above = o.minY > p.y && o.minY - p.y < 40;
      else if (it.k === 'sph') above = o.y - o.r * 0.5 > p.y && Math.hypot(p.x - o.x, p.z - o.z) < o.r * 0.9;
      else if (it.k === 'roof') above = o.y0 > p.y;
      else if (it.k === 'tube') above = Math.min(o.y0, o.y1) > p.y && Math.hypot(p.x - o.x, p.z - o.z) < Math.max(o.r0, o.r1);
      else if (it.k === 'seg') {
        const ux = o.bx - o.ax, uz = o.bz - o.az, L2 = ux * ux + uz * uz || 1;
        const t = clamp(((p.x - o.ax) * ux + (p.z - o.az) * uz) / L2, 0, 1);
        above = Math.hypot(p.x - (o.ax + ux * t), p.z - (o.az + uz * t)) < o.r + 0.6 && o.ay + (o.by - o.ay) * t > p.y;
      }
      if (above) {
        if (it.solid) solid = 1; else leaves = 1;
        // teto grande em cima (dentro de galpão, embaixo de laje): quase nenhum satélite
        if (it.k === 'box' && (o.maxX - o.minX) * (o.maxZ - o.minZ) >= 60) big = 1;
        else if (it.k === 'roof' && (o.x1 - o.x0) * (o.z1 - o.z0) >= 60) big = 1;
        else if (it.k === 'tube') big = 1;
      }
    }
    return { b, solid, leaves, big };
  }

  // interferência magnética: soma das fontes perto (0 = nada, > 0,75 = erro de bússola)
  function magnetic(ctx, p) {
    let m = 0, e = 0;
    for (const s of ctx.mag) {
      // s: ponto {x,y,z} ou segmento {x,y,z,bx,by,bz}; rad = raio do objeto; r = alcance além da superfície; s = força
      let cx = s.x, cy = s.y, cz = s.z;
      if (s.bx !== undefined) {
        const ux = s.bx - s.x, uy = s.by - s.y, uz = s.bz - s.z, L2 = ux * ux + uy * uy + uz * uz || 1;
        const t = clamp(((p.x - s.x) * ux + (p.y - s.y) * uy + (p.z - s.z) * uz) / L2, 0, 1);
        cx = s.x + ux * t; cy = s.y + uy * t; cz = s.z + uz * t;
      }
      const d = Math.max(0, Math.hypot(p.x - cx, p.y - cy, p.z - cz) - (s.rad || 0));
      if (d >= s.r) continue;
      const k = s.s * (1 - d / s.r) * (1 - d / s.r);
      m += k;
      // o erro muda de lado conforme a posição
      e += k * Math.sin(2 * Math.atan2(p.x - cx, p.z - cz) + 0.08 * (p.x + p.z) + (s.ph || 0));
    }
    return { m, e };
  }

  // quanto o sinal passa entre o piloto e o drone (1 = livre)
  function lineOfSight(ctx, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    let att = 1;
    for (const o of ctx.blk) {
      if (o.sph) {
        const L2 = dx * dx + dy * dy + dz * dz || 1;
        const t = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy + (o.z - a.z) * dz) / L2, 0, 1);
        if (t <= 0.001 || t >= 0.999) continue;
        if (Math.hypot(a.x + dx * t - o.x, a.y + dy * t - o.y, a.z + dz * t - o.z) < o.r) att *= o.a;
        continue;
      }
      // segmento × caixa (slabs)
      let t0 = 0, t1 = 1, hit = true;
      const ax = [[a.x, dx, o.x0, o.x1], [a.y, dy, o.y0, o.y1], [a.z, dz, o.z0, o.z1]];
      for (const [p0, dd, lo, hi] of ax) {
        if (Math.abs(dd) < 1e-9) { if (p0 < lo || p0 > hi) { hit = false; break; } continue; }
        let ta = (lo - p0) / dd, tb = (hi - p0) / dd;
        if (ta > tb) { const q = ta; ta = tb; tb = q; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) { hit = false; break; }
      }
      if (hit && t1 - t0 > 1e-4 && t0 < 0.999) att *= o.a;
      if (att < 0.005) break;
    }
    return att;
  }

  /* o: { dt, tod, pilot {x,y,z}, gps, mag, link: 'real'|'perfect', range (m), lag: 'off'|'real'|'high' } */
  function update(ctx, drone, o) {
    const st = ctx.st, p = drone.pos, dt = o.dt || 0;
    const agl = p.y - drone.groundY;
    // ---- GPS e câmera de baixo
    ctx.t.gps += dt;
    if (o.gps === 'perfect') {
      Object.assign(st, { sats: ctx.base, gpsOk: true, vision: false, sigma: 0, sigmaV: 0, sky: 0, overhead: 0 });
    } else {
      if (ctx.t.gps >= 0.25) {
        ctx.t.gps = 0;
        const s = sky(ctx, { x: p.x, y: p.y + 0.1, z: p.z });
        st.sky = s.b; st.overhead = s.solid ? 2 : s.leaves ? 1 : 0;
        const target = ctx.base * Math.pow(1 - s.b, 1.3) - (s.big ? 16 : s.solid ? 9 : 0) - (s.leaves ? 4 : 0);
        st.satsF += (target - st.satsF) * 0.35; // muda aos poucos
        st.sats = Math.max(0, Math.round(st.satsF));
      }
      // perde abaixo de 7 satélites; volta com 9 ou mais por 2 s
      if (st.gpsOk && st.sats < 7) { st.gpsOk = false; st.okT = 0; }
      else if (!st.gpsOk) { st.okT = st.sats >= 9 ? st.okT + dt : 0; if (st.okT > 2) st.gpsOk = true; }
      st.sigma = 0.15 + 0.07 * Math.max(0, 16 - st.sats) + 0.35 * st.sky * st.sky; // DJI: ±0,5 m com GNSS bom; perto de prédio o sinal rebate
      st.sigmaV = 0.2;
      // posicionamento visual: perto do chão e com luz
      st.vision = agl > 0.3 && agl < 30 && o.tod !== 'night'; // DJI: posicionamento visual funciona de 0,5 a 30 m, com luz
    }
    // ---- bússola
    if ((o.mag || o.gps) === 'perfect') { st.mag = 0; st.magErr = 0; st.magBad = false; st.magWarn = false; st.roof = false; }
    else {
      const mg = magnetic(ctx, p);
      // laje de concreto armado: atrapalha a bússola perto do teto do prédio (decolar de cima de prédio)
      st.roof = drone.groundY > 2 && agl < 2.5;
      const m = mg.m + (st.roof ? 0.35 : 0);
      st.mag = m;
      st.magErr = clamp(mg.e, -1, 1) * 45 * DEG;
      if (!st.magBad && m > 0.75) st.magBad = true;
      else if (st.magBad && m < 0.5) st.magBad = false;
      st.magWarn = m > 0.3;
    }
    // ---- sinal do controle
    ctx.t.link += dt;
    const lag0 = o.lag === 'off' ? 0 : o.lag === 'high' ? 0.3 : 0.13; // atraso da imagem
    if (o.link === 'perfect') { Object.assign(st, { q: 1, qRaw: 1, bars: 5, lost: false, lostT: 0, latency: lag0 }); }
    else {
      if (ctx.t.link >= 0.2) {
        ctx.t.link = 0;
        const pl = o.pilot || { x: 0, y: 1.7, z: 0 };
        const dist = Math.hypot(p.x - pl.x, p.y - pl.y, p.z - pl.z);
        const R = o.range || 1500;
        const df = clamp(1 - Math.pow(dist / R, 2), 0, 1);
        // o sinal também chega rebatendo nas paredes: perto do piloto nunca some de vez
        st.qRaw = Math.max(df * lineOfSight(ctx, pl, { x: p.x, y: p.y + 0.1, z: p.z }), 0.12 * clamp(1 - dist / (R * 0.4), 0, 1));
      }
      st.q += (st.qRaw - st.q) * Math.min(1, dt / (st.qRaw < st.q ? 0.6 : 0.3));
      const q = st.q;
      st.bars = q >= 0.6 ? 5 : q >= 0.4 ? 4 : q >= 0.25 ? 3 : q >= 0.12 ? 2 : q >= 0.05 ? 1 : 0;
      // perde com sinal muito baixo por 1 s; volta quando melhora um pouco
      if (!st.lost) { st.lostT = q < 0.05 ? st.lostT + dt : 0; if (st.lostT > 1) st.lost = true; }
      else if (q > 0.08) { st.lost = false; st.lostT = 0; }
      st.latency = o.lag === 'off' ? 0 : lag0 + 0.3 * (1 - clamp(q / 0.4, 0, 1));
    }
    return st;
  }

  const NavEnv = { create, reset, update, sky, magnetic, lineOfSight };
  if (typeof module !== 'undefined' && module.exports) module.exports = NavEnv;
  else root.NavEnv = NavEnv;
})(typeof window !== 'undefined' ? window : globalThis);
