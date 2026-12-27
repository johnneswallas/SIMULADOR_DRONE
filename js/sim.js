/* Física do drone, vento e colisões. Não depende do Three.js (dá para testar no Node). */
(function (root) {
  'use strict';

  const G = 9.81;
  const DEG = Math.PI / 180;
  let K2 = 0.022;        // arrasto quadrático (1/m) — depende do modelo
  let K1 = 0.05;         // arrasto linear (1/s)
  let TMAX0 = 2.2 * G;   // empuxo máximo real (m/s²), com o drone vazio; muda com o modelo
  let TMAX = TMAX0;      // sobe sozinho se o piloto pedir velocidades acima das reais (ajustes sem limite)
  let RADIUS = 0.2;      // raio de colisão (pontas das hélices); muda com o modelo
  let LK = 1;            // limite de velocidade por excesso de peso (1 = normal)
  let MR = 1;            // massa agora / massa vazio (drone agrícola com o tanque cheio pesa 1,77×)
  const BODY_H = 0.06;   // altura do centro acima dos pés

  // comportamento de cada modo; acc/brk = aceleração e freada máximas (m/s²), vAcc = vertical
  const BASE = {
    cine:   { name: 'Cine',   yawTau: 0.35, tilt: 22 * DEG, kv: 1.6, tauA: 0.3,  acc: 2,   brk: 2.5, vAcc: 1.5 },
    normal: { name: 'Normal', yawTau: 0.15, tilt: 30 * DEG, kv: 2.4, tauA: 0.18, acc: 4,   brk: 6,   vAcc: 3 },
    sport:  { name: 'Sport',  yawTau: 0.10, tilt: 35 * DEG, kv: 3.0, tauA: 0.10, acc: 6,   brk: 4.5, vAcc: 4 },
  };
  // modelos reais. Da DJI: velocidade máxima no Sport, subida e descida, inclinação máxima, vento de 12 m/s,
  // tempo de voo e freada de até 30 m no Sport. Normal e Cine a DJI não publica (valores típicos do DJI Fly).
  // modes: [velocidade horizontal, subida, descida, giro °/s]; mais pesado = o vento empurra menos
  const MODELS = {
    mini:  { name: 'DJI Mini 5 Pro (249 g)', short: 'Mini 5 Pro', kg: 0.249, K2: 0.01765, K1: 0.05, agil: 1.0, flightMin: 36, rangeKm: 20, hz: 240, tiltS: 38, brkS: 5.6, rthV: 12,
      modes: { cine: [5, 3, 3, 30], normal: [12, 6, 6, 75], sport: [18, 10, 6, 130] } },
    air:   { name: 'DJI Air 3S (724 g)', short: 'Air 3S', kg: 0.724, K2: 0.01223, K1: 0.035, agil: 1.12, flightMin: 45, rangeKm: 20, hz: 190, tiltS: 36, brkS: 7.6, rthV: 14,
      modes: { cine: [5, 3, 3, 30], normal: [15, 6, 6, 75], sport: [21, 10, 10, 150] } },
    mavic: { name: 'DJI Mavic 4 Pro (1063 g)', short: 'Mavic 4 Pro', kg: 1.063, K2: 0.00823, K1: 0.03, agil: 1.25, flightMin: 51, rangeKm: 30, hz: 165, tiltS: 35, brkS: 10.5, rthV: 15,
      modes: { cine: [5, 6, 6, 30], normal: [18, 6, 6, 80], sport: [25, 10, 10, 150] } },
    // FPV de ataque: a física dele é a do fpv.js (acro); estes números só servem às partes comuns da tela
    fpv7:  { name: 'FPV 7" de ataque (~2,8 kg com ogiva)', short: 'FPV 7"', fpv: true, K2: 0.006, K1: 0.03, agil: 1, flightMin: 14, rangeKm: 4, hz: 300, tiltS: 45, brkS: 8, rthV: 20,
      modes: { cine: [5, 3, 3, 30], normal: [15, 6, 6, 75], sport: [30, 10, 10, 150] } },
    // cinewhoop com dutos nas hélices: pequeno, ágil, para voar perto e por dentro das coisas
    avata: { name: 'DJI Avata 2 (377 g, hélices com dutos)', short: 'Avata 2', kg: 0.377, K2: 0.0235, K1: 0.06, agil: 0.8, flightMin: 23, rangeKm: 13, hz: 420, tiltS: 35, brkS: 6, rthV: 10, rad: 0.12, kind: 'duct', cam: [0.1, 0.035],
      modes: { cine: [3, 2, 2, 40], normal: [8, 6, 6, 90], sport: [16, 9, 6, 180] } },
    // drone industrial de inspeção: grande, pesado, aguenta vento de 12 m/s e voa 55 min
    m350:  { name: 'DJI Matrice 350 RTK (6,5 kg)', short: 'Matrice 350', kg: 6.47, K2: 0.0098, K1: 0.02, agil: 1.6, flightMin: 55, rangeKm: 20, hz: 95, tiltS: 30, brkS: 12, rthV: 16, rad: 0.7, tmax: 2.0, kind: 'matrice', cam: [0.22, 0.28],
      hull: [[0, 0.5, 0, 0.35], [-0.32, 0.52, -0.32, 0.28], [0.32, 0.52, -0.32, 0.28], [-0.32, 0.52, 0.32, 0.28], [0.32, 0.52, 0.32, 0.28]],
      modes: { cine: [5, 3, 3, 30], normal: [15, 6, 5, 60], sport: [23, 6, 5, 100] } },
    // pulverizador agrícola: 52 kg vazio + 40 kg de calda. O tanque esvazia pulverizando e o drone fica mais leve
    agras: { name: 'DJI Agras T50 (52 kg + tanque de 40 L)', short: 'Agras T50', K2: 0.043, K1: 0.03, agil: 2.2, flightMin: 18, rangeKm: 2, hz: 48, tiltS: 25, brkS: 5, rthV: 8, rad: 1.75, tmax: 2.9, m0: 52, tank: 40, flow: 16, kind: 'agras', cam: [0.6, 1.0],
      hull: [[0, 1.0, 0, 0.55], [-0.78, 1.25, -0.78, 0.72], [0.78, 1.25, -0.78, 0.72], [-0.78, 1.25, 0.78, 0.72], [0.78, 1.25, 0.78, 0.72]],
      modes: { cine: [3, 2, 2, 30], normal: [7, 4, 3, 60], sport: [10, 6, 3, 90] } },
  };
  const MODE_ORDER = ['cine', 'normal', 'sport'];
  const MODES = {}, MODE_DEFAULTS = {};
  let model = 'mini', lastSpeeds = {};
  function setModel(name) {
    model = MODELS[name] ? name : 'mini';
    const md = MODELS[model];
    K2 = md.K2; K1 = md.K1; RADIUS = md.rad || 0.2; TMAX0 = (md.tmax || 2.2) * G;
    for (const k of MODE_ORDER) {
      const b = BASE[k], s = md.modes[k];
      MODE_DEFAULTS[k] = Object.assign({}, b, { vH: s[0], vUp: s[1], vDown: s[2], yaw: s[3] * DEG, tauA: b.tauA * md.agil, yawTau: b.yawTau * md.agil });
      if (k === 'sport') { MODE_DEFAULTS[k].tilt = md.tiltS * DEG; MODE_DEFAULTS[k].brk = md.brkS; }
      MODES[k] = Object.assign(MODES[k] || {}, MODE_DEFAULTS[k]);
    }
    setSpeeds(lastSpeeds);
  }
  // speeds: { cine: { vH, vUp, vDown, yawDeg }, ... } (faltando = padrão)
  function setSpeeds(speeds) {
    lastSpeeds = speeds || {};
    for (const k of MODE_ORDER) {
      const d = MODE_DEFAULTS[k], m = MODES[k], s = (speeds && speeds[k]) || {};
      m.vH = s.vH > 0 ? s.vH : d.vH;
      m.vUp = s.vUp > 0 ? s.vUp : d.vUp;
      m.vDown = s.vDown > 0 ? s.vDown : d.vDown;
      m.yaw = s.yawDeg > 0 ? s.yawDeg * DEG : d.yaw;
      // inclinação suficiente para chegar na velocidade (com folga). Até 50° é o real; acima da velocidade
      // real (ajuste sem limite) deixa inclinar até 80° para a velocidade pedida ser alcançável de verdade
      const need = Math.atan((K2 * m.vH * m.vH + K1 * m.vH) / G) + 4 * DEG;
      m.tilt = Math.min(need > 50 * DEG ? 80 * DEG : 50 * DEG, Math.max(d.tilt, need));
    }
    // empuxo: o real (2,2 g) ou o que for preciso para segurar a altura inclinado e subir na velocidade pedida
    let t = TMAX0;
    for (const k of MODE_ORDER) {
      const m = MODES[k];
      t = Math.max(t, G / Math.cos(m.tilt) * 1.15, (G + K2 * m.vUp * m.vUp + K1 * m.vUp) * 1.3);
    }
    TMAX = t;
  }
  // o valor passou do que o drone real faz? (para avisar nos ajustes)
  function realMax(mode, key) {
    const d = MODELS[model].modes[mode];
    return { vH: d[0], vUp: d[1], vDown: d[2], yawDeg: d[3] }[key];
  }
  // maior velocidade no ar que o modo aguenta (= vento que ele consegue vencer)
  function capacity(mode) {
    const a = G * Math.tan(MODES[mode || 'normal'].tilt);
    return (-K1 + Math.sqrt(K1 * K1 + 4 * K2 * a)) / (2 * K2);
  }
  setModel('mini');

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len2 = (x, z) => Math.sqrt(x * x + z * z);
  const len3 = (v) => Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  function angDiff(a, b) { // menor diferença a-b em (-pi, pi]
    let d = (a - b) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d <= -Math.PI) d += 2 * Math.PI;
    return d;
  }
  function gauss() {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* ---------------- Vento ---------------- */
  function createWind(opts) {
    return {
      speed: opts.speed || 0,       // m/s a 10 m de altura
      dirFrom: opts.dirFrom || 0,   // graus, de onde vem (0 = norte)
      gust: opts.gust == null ? 0.3 : opts.gust, // 0..1
      g: { x: 0, y: 0, z: 0 },      // rajada atual
      hf: { x: 0, y: 0, z: 0 },     // turbulência rápida
    };
  }
  function windStep(w, dt) {
    const sig = w.gust * (0.35 * w.speed + 0.4);
    const ou = (val, tau, s) => val + (-val / tau) * dt + s * Math.sqrt(2 * dt / tau) * gauss();
    w.g.x = ou(w.g.x, 4, sig);
    w.g.z = ou(w.g.z, 4, sig);
    w.g.y = ou(w.g.y, 2, sig * 0.25);
    w.hf.x = ou(w.hf.x, 0.4, sig * 0.5);
    w.hf.z = ou(w.hf.z, 0.4, sig * 0.5);
    w.hf.y = ou(w.hf.y, 0.4, sig * 0.3);
  }
  function windBase(w) {
    const d = w.dirFrom * DEG; // vento vindo do norte sopra para o sul (+z)
    return { x: -Math.sin(d) * w.speed, z: Math.cos(d) * w.speed };
  }
  // turb: fator de turbulência local (prédios, árvores), 1 = normal
  function windAt(w, pos, turb) {
    const h = Math.max(pos.y, 0.3);
    const shear = clamp(Math.pow(h / 10, 0.15), 0.45, 1.6);
    const b = windBase(w);
    const t = turb || 1;
    const hfk = (t - 1) * 2.2 + 0.3;
    return {
      x: b.x * shear + w.g.x * shear * t + w.hf.x * hfk,
      y: w.g.y * t + w.hf.y * hfk,
      z: b.z * shear + w.g.z * shear * t + w.hf.z * hfk,
    };
  }

  /* ---------------- Colisões ---------------- */
  // Formas: box {minX,maxX,minY,maxY,minZ,maxZ}, frustum {x,z,y0,y1,r0,r1},
  // sphere {x,y,z,r}, seg {ax,ay,az,bx,by,bz,r}, ring {x,y,z,nx,nz,R,tube}
  function hitBox(o, p, rad) {
    const cx = clamp(p.x, o.minX, o.maxX), cy = clamp(p.y, o.minY, o.maxY), cz = clamp(p.z, o.minZ, o.maxZ);
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > rad * rad) return null;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2);
      return { nx: dx / d, ny: dy / d, nz: dz / d, depth: rad - d };
    }
    // centro dentro da caixa: empurra pela face mais próxima
    const faces = [
      [p.x - o.minX, -1, 0, 0], [o.maxX - p.x, 1, 0, 0],
      [p.y - o.minY, 0, -1, 0], [o.maxY - p.y, 0, 1, 0],
      [p.z - o.minZ, 0, 0, -1], [o.maxZ - p.z, 0, 0, 1],
    ];
    faces.sort((a, b) => a[0] - b[0]);
    const f = faces[0];
    return { nx: f[1], ny: f[2], nz: f[3], depth: f[0] + rad };
  }
  function hitFrustum(o, p, rad) {
    if (p.y < o.y0 - rad || p.y > o.y1 + rad) return null;
    const dx = p.x - o.x, dz = p.z - o.z;
    const dh = len2(dx, dz);
    if (p.y > o.y1) { // acima do topo
      if (dh <= o.r1) { const d = p.y - o.y1; return d < rad ? { nx: 0, ny: 1, nz: 0, depth: rad - d } : null; }
      const ex = dh - o.r1, ey = p.y - o.y1, d = Math.sqrt(ex * ex + ey * ey);
      if (d >= rad) return null;
      return { nx: dx / dh * ex / d, ny: ey / d, nz: dz / dh * ex / d, depth: rad - d };
    }
    const t = clamp((p.y - o.y0) / (o.y1 - o.y0), 0, 1);
    const ry = o.r0 + (o.r1 - o.r0) * t;
    if (dh >= ry + rad) return null;
    if (dh < 1e-6) return { nx: 1, ny: 0, nz: 0, depth: ry + rad };
    return { nx: dx / dh, ny: 0, nz: dz / dh, depth: ry + rad - dh };
  }
  function hitSphere(o, p, rad) {
    const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= o.r + rad) return null;
    if (d < 1e-6) return { nx: 0, ny: 1, nz: 0, depth: o.r + rad };
    return { nx: dx / d, ny: dy / d, nz: dz / d, depth: o.r + rad - d };
  }
  function hitSeg(o, p, rad) {
    const ux = o.bx - o.ax, uy = o.by - o.ay, uz = o.bz - o.az;
    const L2 = ux * ux + uy * uy + uz * uz;
    let t = ((p.x - o.ax) * ux + (p.y - o.ay) * uy + (p.z - o.az) * uz) / (L2 || 1);
    t = clamp(t, 0, 1);
    const cx = o.ax + ux * t, cy = o.ay + uy * t, cz = o.az + uz * t;
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const R = o.r + rad;
    if (d >= R) return null;
    if (d < 1e-6) return { nx: 0, ny: 1, nz: 0, depth: R };
    return { nx: dx / d, ny: dy / d, nz: dz / d, depth: R - d };
  }
  function hitRing(o, p, rad) {
    const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z;
    const a = dx * o.nx + dz * o.nz; // ao longo do eixo
    if (Math.abs(a) > o.tube + rad) return null;
    const qx = dx - a * o.nx, qy = dy, qz = dz - a * o.nz;
    const rho = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (rho < 1e-6) return null;
    const cx = o.x + qx / rho * o.R, cy = o.y + qy / rho * o.R, cz = o.z + qz / rho * o.R;
    const ex = p.x - cx, ey = p.y - cy, ez = p.z - cz;
    const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const R = o.tube + rad;
    if (d >= R || d < 1e-6) return null;
    return { nx: ex / d, ny: ey / d, nz: ez / d, depth: R - d };
  }
  // telhado de duas águas (prisma): cumeeira ao longo de x, em z = zc; y0 = beiral, y1 = cumeeira
  function roofH(o, z) {
    const half = (o.z1 - o.z0) / 2;
    return o.y1 - (o.y1 - o.y0) * Math.min(1, Math.abs(z - o.zc) / half);
  }
  function hitRoof(o, p, rad) {
    if (p.x < o.x0 - rad || p.x > o.x1 + rad || p.z < o.z0 - rad || p.z > o.z1 + rad) return null;
    if (p.y < o.y0 - rad || p.y > o.y1 + rad) return null;
    const inX = p.x >= o.x0 && p.x <= o.x1, inZ = p.z >= o.z0 && p.z <= o.z1;
    if (inX && inZ) {
      const half = (o.z1 - o.z0) / 2, rise = o.y1 - o.y0, L = Math.hypot(rise, half);
      const sg = p.z >= o.zc ? 1 : -1;
      const ny = half / L, nz = sg * rise / L;
      const dPlane = ny * (p.y - o.y1) + nz * (p.z - o.zc); // > 0 = acima da água
      if (dPlane >= rad) return null;
      const c = [
        { nx: 0, ny, nz, depth: rad - dPlane },
        { nx: -1, ny: 0, nz: 0, depth: p.x - o.x0 + rad }, { nx: 1, ny: 0, nz: 0, depth: o.x1 - p.x + rad },
        { nx: 0, ny: 0, nz: -1, depth: p.z - o.z0 + rad }, { nx: 0, ny: 0, nz: 1, depth: o.z1 - p.z + rad },
      ];
      if (p.y < o.y0 + rad) c.push({ nx: 0, ny: -1, nz: 0, depth: rad - (o.y0 - p.y) });
      c.sort((a, b) => a.depth - b.depth);
      return c[0].depth > 0 ? c[0] : null;
    }
    const cx = clamp(p.x, o.x0, o.x1), cz = clamp(p.z, o.z0, o.z1), cy = clamp(p.y, o.y0, roofH(o, cz));
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= rad || d < 1e-6) return null;
    return { nx: dx / d, ny: dy / d, nz: dz / d, depth: rad - d };
  }
  /* casca de revolução (parede de silo, de caixa d'água, telhado cônico; dá para entrar):
     perfil = segmento de (r0, y0) a (r1, y1) girado em volta de (x, z), com meia espessura t.
     holes: aberturas [{ a: ângulo do centro (atan2(dz, dx)), hw: meia largura em m, y0, y1 }] (portas, janelas) */
  function hitTube(o, p, rad) {
    if (p.y < Math.min(o.y0, o.y1) - o.t - rad || p.y > Math.max(o.y0, o.y1) + o.t + rad) return null;
    const dx = p.x - o.x, dz = p.z - o.z, dh = len2(dx, dz);
    const ex = o.r1 - o.r0, ey = o.y1 - o.y0, L = ex * ex + ey * ey;
    const u = clamp(((dh - o.r0) * ex + (p.y - o.y0) * ey) / L, 0, 1);
    const qx = o.r0 + ex * u, qy = o.y0 + ey * u;
    let mx = dh - qx, my = p.y - qy;
    const d = Math.sqrt(mx * mx + my * my), lim = o.t + rad;
    if (d >= lim) return null;
    if (o.holes) {
      const a = Math.atan2(dz, dx);
      for (const h of o.holes) if (Math.abs(angDiff(a, h.a)) * qx < h.hw - rad * 0.5 && p.y > h.y0 + rad * 0.5 && p.y < h.y1 - rad * 0.5) return null;
    }
    if (d < 1e-6) { mx = -ey; my = ex; } // em cima da linha: empurra para o lado de fora
    const dl = Math.sqrt(mx * mx + my * my) || 1, hx = dh > 1e-6 ? dx / dh : 1, hz = dh > 1e-6 ? dz / dh : 0;
    return { nx: hx * mx / dl, ny: my / dl, nz: hz * mx / dl, depth: lim - d };
  }
  const HIT = { box: hitBox, frustum: hitFrustum, sphere: hitSphere, seg: hitSeg, ring: hitRing, roof: hitRoof, tube: hitTube };

  // devolve a colisão mais funda; boxes cujo topo serve de chão são ignorados por cima
  function collide(obstacles, p, rad) {
    let best = null;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.bx0 !== undefined && (p.x < o.bx0 - rad || p.x > o.bx1 + rad || p.z < o.bz0 - rad || p.z > o.bz1 + rad || p.y > o.by1 + rad)) continue;
      if (o.type === 'floor' || o.type === 'water' || o.type === 'pit') continue; // calçadas: só chão; água: tratada no contato com o chão
      if (o.type === 'box' && o.minX === undefined) continue; // ainda sem posição (objeto que se mexe, antes da 1ª atualização)
      if (o.type === 'box' && p.y > o.maxY && p.x >= o.minX && p.x <= o.maxX && p.z >= o.minZ && p.z <= o.maxZ) continue; // em cima do telhado = chão
      if (o.type === 'roof' && p.x >= o.x0 && p.x <= o.x1 && p.z >= o.z0 && p.z <= o.z1 && p.y > roofH(o, p.z)) continue; // em cima do telhado = chão
      if (o.flat && p.y > o.y1 && len2(p.x - o.x, p.z - o.z) <= o.r1) continue; // topo redondo plano = chão
      const h = HIT[o.type](o, p, rad);
      if (h && (!best || h.depth > best.depth)) { best = h; best.obj = o; }
    }
    return best;
  }
  /* Índice espacial: grade de células de CELL metros. Em vez de testar o mapa inteiro a cada passo,
     testa só o que está nas células perto do ponto. */
  const CELL = 16;
  function makeIndex(list) {
    const ix = { cells: new Map(), always: [], stamp: 1, marks: new WeakMap() };
    for (const o of list) indexAdd(ix, o);
    return ix;
  }
  function indexAdd(ix, o) {
    if (o.bx0 === undefined) addBounds(o);
    if (o.bx0 === undefined || o.bx1 - o.bx0 > 4000) { ix.always.push(o); return; }
    for (let i = Math.floor(o.bx0 / CELL); i <= Math.floor(o.bx1 / CELL); i++) {
      for (let j = Math.floor(o.bz0 / CELL); j <= Math.floor(o.bz1 / CELL); j++) {
        const k = i * 65536 + j;
        let c = ix.cells.get(k);
        if (!c) { c = []; ix.cells.set(k, c); }
        c.push(o);
      }
    }
  }
  // o que está a até r metros de (x, z), sem repetir; out é reaproveitado
  let QSTAMP = 1;
  function query(ix, x, z, r, out) {
    out = out || [];
    out.length = 0;
    const s = ++QSTAMP; // carimbo único entre todos os índices (o objeto guarda o último que o viu)
    for (const o of ix.always) out.push(o);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const c = ix.cells.get(i * 65536 + j);
        if (!c) continue;
        for (let n = 0; n < c.length; n++) {
          const o = c[n];
          if (o.__qs === s) continue;
          o.__qs = s;
          out.push(o);
        }
      }
    }
    return out;
  }
  // obstáculos perto do drone: os fixos (pelo índice) mais os que se mexem
  const localBuf = [];
  function localObstacles(env, p, r) {
    if (!env.index) return env.obstacles || [];
    query(env.index, p.x, p.z, r, localBuf);
    const dyn = env.dynamic;
    if (dyn) for (let n = 0; n < dyn.length; n++) localBuf.push(dyn[n]);
    return localBuf;
  }

  // caixa envolvente para descarte rápido
  function addBounds(o) {
    switch (o.type) {
      case 'box': o.bx0 = o.minX; o.bx1 = o.maxX; o.bz0 = o.minZ; o.bz1 = o.maxZ; o.by1 = o.maxY; break;
      case 'tube': { const r = Math.max(o.r0, o.r1) + o.t; o.bx0 = o.x - r; o.bx1 = o.x + r; o.bz0 = o.z - r; o.bz1 = o.z + r; o.by1 = Math.max(o.y0, o.y1) + o.t; break; }
      case 'frustum': { const r = Math.max(o.r0, o.r1); o.bx0 = o.x - r; o.bx1 = o.x + r; o.bz0 = o.z - r; o.bz1 = o.z + r; o.by1 = o.y1; break; }
      case 'sphere': o.bx0 = o.x - o.r; o.bx1 = o.x + o.r; o.bz0 = o.z - o.r; o.bz1 = o.z + o.r; o.by1 = o.y + o.r; break;
      case 'seg': o.bx0 = Math.min(o.ax, o.bx) - o.r; o.bx1 = Math.max(o.ax, o.bx) + o.r; o.bz0 = Math.min(o.az, o.bz) - o.r; o.bz1 = Math.max(o.az, o.bz) + o.r; o.by1 = Math.max(o.ay, o.by) + o.r; break;
      case 'ring': { const r = o.R + o.tube; o.bx0 = o.x - r; o.bx1 = o.x + r; o.bz0 = o.z - r; o.bz1 = o.z + r; o.by1 = o.y + r; break; }
      case 'roof': o.bx0 = o.x0; o.bx1 = o.x1; o.bz0 = o.z0; o.bz1 = o.z1; o.by1 = o.y1; break;
      case 'pit': o.bx0 = o.minX; o.bx1 = o.maxX; o.bz0 = o.minZ; o.bz1 = o.maxZ; o.by1 = 0; break;
      case 'floor': o.bx0 = o.minX; o.bx1 = o.maxX; o.bz0 = o.minZ; o.bz1 = o.maxZ; o.by1 = o.y; break;
      case 'water': { o.bx0 = 1e9; o.bx1 = -1e9; o.bz0 = 1e9; o.bz1 = -1e9; for (const [x, z] of o.pts) { o.bx0 = Math.min(o.bx0, x); o.bx1 = Math.max(o.bx1, x); o.bz0 = Math.min(o.bz0, z); o.bz1 = Math.max(o.bz1, z); } o.by1 = o.y || 0; break; }
    }
    return o;
  }
  // altura do chão sob o ponto (terreno plano + telhados)
  function groundY(obstacles, x, z, y) {
    let g = 0;
    // fundo de trincheira / buraco: o chão ali fica abaixo de zero
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type === 'pit' && x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ && o.y < g) g = o.y;
    }
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.bx0 !== undefined && (x < o.bx0 || x > o.bx1 || z < o.bz0 || z > o.bz1)) continue;
      if (o.type === 'box') { if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ && y >= o.maxY - 0.3 && o.maxY > g) g = o.maxY; }
      else if (o.type === 'floor') { if (y >= o.y - 0.3 && o.y > g) g = o.y; }
      else if (o.type === 'roof') { const h = roofH(o, z); if (y >= h - 0.3 && h > g) g = h; }
      else if (o.flat && y >= o.y1 - 0.3 && o.y1 > g && len2(x - o.x, z - o.z) <= o.r1) g = o.y1;
    }
    return g;
  }
  // dentro do polígono (água: lago, rio)
  function inPoly(pts, x, z) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
    }
    return ins;
  }
  function waterAt(obstacles, x, z) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type !== 'water' || x < o.bx0 || x > o.bx1 || z < o.bz0 || z > o.bz1) continue;
      if (inPoly(o.pts, x, z)) return o;
    }
    return null;
  }
  // turbulência mecânica perto de prédios e da torre
  function turbulenceAt(obstacles, p) {
    let t = 0;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (o.type !== 'box' || o.maxY < 6 || p.y > o.maxY + 6) continue; // só construções altas
      const dx = Math.max(o.minX - p.x, 0, p.x - o.maxX);
      const dz = Math.max(o.minZ - p.z, 0, p.z - o.maxZ);
      const d = len2(dx, dz);
      if (d < 15) t = Math.max(t, (1 - d / 15) * Math.min(1, o.maxY / 20));
    }
    return 1 + 0.9 * t;
  }

  /* ---------------- Drone ---------------- */
  function createDrone(home) {
    const d = {
      home: { x: home.x, y: home.y, z: home.z },
      pos: { x: home.x, y: home.y, z: home.z },
      vel: { x: 0, y: 0, z: 0 },
      dmg: 0, kill: null, hits: 0, load: null, spray: false, pay: 0, bombs: 0, // tiros levados (zona de guerra)
      heading: home.heading || 0, yawRate: 0,
      up: { x: 0, y: 1, z: 0 }, thrust: 0, rotor: 0,
      state: 'off', rthPhase: null,
      mode: 'normal', gps: true, // gps = false: ATTI forçado pelo piloto (treino)
      nav: 'gps',                // posicionamento em uso: 'gps', 'vision' (câmera de baixo) ou 'atti'
      ge: { x: 0, y: 0, z: 0 },  // erro do GPS/barômetro (o drone "passeia" parado)
      vc: { x: 0, z: 0 }, vcOn: false, vzc: 0, aff: { x: 0, z: 0 }, // velocidade pedida, com aceleração/freada limitadas
      failsafe: false,
      batt: 100, forcedLand: false, smartDone: false, lowWarned: false, distLimited: false,
      ih: { x: 0, z: 0 }, af: { x: 0, z: 0 }, iz: 0, hold: null, holdAlt: null,
      onGround: true, groundY: home.y,
      crashRot: { x: 0, z: 0 }, crashSpin: { x: 0, z: 0 },
      t: { idle: 0, thrDown: 0, landed: 0, sat: 0, touch: 0, lost: 0 },
      saturated: false, altLimited: false, airborne: false,
      events: [],
    };
    return d;
  }
  const NAV_OK = { gpsOk: true, vision: false, sigma: 0, sigmaV: 0, magErr: 0, magBad: false };
  const NO_INPUT = { thr: 0, yaw: 0, pitch: 0, roll: 0, csc: false, takeoff: false, rth: false, stop: false };
  function ou(v, tau, s, dt) { return v + (-v / tau) * dt + s * Math.sqrt(2 * dt / tau) * gauss(); }
  const NAV_MSG = {
    gps: ['info', 'GPS de volta: o drone segura a posição de novo'],
    vision: ['warn', 'GPS fraco: segurando a posição pela câmera de baixo'],
    atti: ['warn', 'Sem GPS: drone em ATTI — corrija o vento na mão'],
    mag: ['warn', 'Erro de bússola: drone em ATTI — afaste-se das estruturas de metal'],
  };
  function resetDrone(d, home) {
    const n = createDrone(home || d.home);
    n.mode = d.mode; n.gps = d.gps;
    for (const k of Object.keys(d)) if (!(k in n)) delete d[k]; // limpa sobras do voo anterior (detonou, dano, atitude do FPV...)
    Object.assign(d, n);
  }
  function emit(d, type, msg) { d.events.push({ type, msg }); }
  function startRth(d, env, msg, type) {
    const dist = len2(d.pos.x - d.home.x, d.pos.z - d.home.z);
    d.hold = null; d.smartCount = 0;
    if (dist < 5) { d.state = 'landing'; d.rthPhase = null; emit(d, type || 'info', 'Perto da casa: pousando'); return; }
    d.state = 'rth';
    const target = d.home.y + (env.rthAlt || 100);
    if (dist > 50 && d.pos.y < target - 0.3) d.rthPhase = 'climb';
    else { d.rthPhase = 'turn'; d.holdAlt = Math.max(d.pos.y, d.groundY + 2); }
    emit(d, type || 'info', msg);
  }

  function tiltAngle(d) { return Math.acos(clamp(d.up.y, -1, 1)); }
  function resetControllers(d) {
    d.ih.x = d.ih.z = 0; d.af.x = d.af.z = 0; d.iz = 0;
    d.hold = null; d.holdAlt = null;
  }

  /*
    input: { thr, yaw, pitch, roll (-1..1, já com expo), csc (bool, borda), takeoff, rth, stop (bordas de comando), linkLost }
    env: { wind, obstacles, collisions: 'crash'|'bounce'|'off', maxAlt, rthAlt,
           nav: { gpsOk, vision, sigma, sigmaV (m), magErr (rad), magBad } (faltando = GPS perfeito) }
  */
  function step(d, dt, input, env) {
    const m = MODES[d.mode];
    const md = MODELS[model];
    if (d.load == null) d.load = md.tank || 0;
    // massa: tanque de calda (agrícola) e carga presa embaixo (granadas, zona de guerra)
    const m0 = md.m0 || md.kg || 1;
    MR = (m0 + (md.tank ? d.load : 0) + (d.pay || 0)) / m0;
    // carregado perto do limite: sobra pouco empuxo para controlar, então a controladora limita velocidade e subida
    const spare = 1 - MR * G / TMAX0;
    LK = MR > 1.01 ? clamp(spare / 0.45, 0.12, 1) : 1;
    if (d.spray) { // pulverizando: a vazão sai do tanque (só no ar)
      if (d.load <= 0 || !md.tank) { d.spray = false; d.load = Math.max(0, d.load); if (md.tank) emit(d, 'warn', 'Tanque vazio: volte para reabastecer'); }
      else if (d.state === 'flying' || d.state === 'rth') d.load = Math.max(0, d.load - md.flow / 60 * dt);
    }
    const firm = env.grip === 'firm';
    const tiltE = firm ? Math.max(m.tilt, Math.min(55 * DEG, m.tilt + 12 * DEG)) : m.tilt; // inclinação usada
    const obstacles = localObstacles(env, d.pos, 24); // 24 m: cobre a turbulência (15 m) e a velocidade do passo
    const turb = env.turbulence === false ? 1 : turbulenceAt(obstacles, d.pos);
    const wind = windAt(env.wind, d.pos, turb);
    d.windHere = wind;

    if (d.state === 'crashed') { passive(d, dt, wind, obstacles); return; }
    if (d.kill) { const why = d.kill; d.kill = null; crash(d, why); passive(d, dt, wind, obstacles); return; } // derrubado (tiro, explosão)

    // ---- posicionamento: GPS, câmera de baixo (visão) ou nenhum (ATTI)
    const nav = env.nav || NAV_OK;
    const navMode = !d.gps ? 'atti' : nav.magBad ? 'atti' : nav.gpsOk ? 'gps' : nav.vision ? 'vision' : 'atti';
    if (navMode !== d.nav) {
      if (d.gps && d.state !== 'off') { const k = navMode === 'atti' && nav.magBad ? 'mag' : navMode; emit(d, NAV_MSG[k][0], NAV_MSG[k][1]); }
      d.nav = navMode; d.hold = null;
    }
    const posOk = navMode !== 'atti';
    const aglNow = d.pos.y - d.groundY;
    let sg = nav.sigma || 0;
    if (navMode === 'vision' || (nav.vision && navMode === 'gps')) sg = Math.min(sg, navMode === 'vision' ? 0.06 : 0.1);
    const sgv = Math.min(nav.sigmaV || 0, aglNow < 10 ? 0.03 : 99);
    d.ge.x = ou(d.ge.x, 6, sg, dt); d.ge.z = ou(d.ge.z, 6, sg, dt); d.ge.y = ou(d.ge.y, 8, sgv, dt);
    const pm = { x: d.pos.x + d.ge.x, y: d.pos.y + d.ge.y, z: d.pos.z + d.ge.z }; // posição que o drone acha que está
    const magE = posOk ? (nav.magErr || 0) : 0; // erro da bússola: o drone acha que o nariz aponta para outro lado

    // ---- sinal do controle: sem sinal, os comandos não chegam; depois de 3 s volta sozinho
    if (input.linkLost) {
      input = NO_INPUT;
      if (d.state !== 'off' && d.state !== 'idle') {
        if (d.t.lost === 0) emit(d, 'warn', 'Sinal do controle perdido');
        d.t.lost += dt;
        if (!d.failsafe && d.t.lost > 6) { // DJI: depois de 6 s sem sinal
          d.failsafe = true;
          if (navMode === 'gps' && d.state !== 'rth' && d.state !== 'landing') startRth(d, env, 'Sem sinal: voltando para casa sozinho', 'warn');
          else if (navMode !== 'gps' && (d.state === 'flying' || d.state === 'takeoff')) { d.state = 'landing'; d.hold = null; emit(d, 'warn', 'Sem sinal e sem GPS: pousando onde está'); }
        }
      }
    } else if (d.t.lost > 0 || d.failsafe) {
      if (d.failsafe && d.state !== 'off') emit(d, 'info', 'Sinal de volta: o controle é seu de novo');
      d.t.lost = 0; d.failsafe = false;
    }

    // ---- comandos de estado
    const sticks = Math.abs(input.pitch) > 0.05 || Math.abs(input.roll) > 0.05;
    const anyInput = sticks || Math.abs(input.thr) > 0.05 || Math.abs(input.yaw) > 0.05;

    const noTakeoff = env.battery && d.batt <= 12; // bateria fraca demais para decolar
    if (noTakeoff && (input.takeoff || (d.state === 'idle' && input.thr > 0.15 && !d.t.noTk))) { emit(d, 'warn', 'Bateria fraca demais para decolar — recomece para trocar a bateria'); d.t.noTk = 1; }
    if (input.thr <= 0.15) d.t.noTk = 0;
    if (d.state === 'off') {
      d.thrust = 0;
      if (input.csc) { d.state = 'idle'; d.t.idle = 0; d.t.thrDown = 0; emit(d, 'motors', 'Motores ligados'); }
      else if (input.takeoff && !noTakeoff) { d.state = 'takeoff'; resetControllers(d); emit(d, 'info', 'Decolando'); }
    } else if (d.state === 'idle') {
      d.t.idle += dt;
      if (input.thr > 0.15 && !noTakeoff) { d.state = 'flying'; resetControllers(d); }
      else if (input.takeoff && !noTakeoff) { d.state = 'takeoff'; resetControllers(d); emit(d, 'info', 'Decolando'); }
      else if (input.csc && d.t.idle > 0.5) { d.state = 'off'; emit(d, 'motors', 'Motores desligados'); }
      if (input.thr < -0.8) d.t.thrDown += dt; else d.t.thrDown = 0;
      if (d.t.thrDown > 1.5 && d.t.idle > 0.5) { d.state = 'off'; emit(d, 'motors', 'Motores desligados'); }
      if (!anyInput && d.t.idle > 15) { d.state = 'off'; emit(d, 'motors', 'Motores desligados (sem decolar)'); }
    } else {
      // em voo (flying, takeoff, landing, rth)
      if (input.stop && d.state !== 'flying') { d.state = 'flying'; d.rthPhase = null; d.hold = null; d.holdAlt = null; emit(d, 'info', 'Automático cancelado'); }
      if (input.takeoff) {
        if (d.state === 'landing') { if (!d.forcedLand) { d.state = 'flying'; emit(d, 'info', 'Pouso cancelado'); } }
        else { d.state = 'landing'; d.hold = null; emit(d, 'info', 'Pousando'); }
      }
      if (d.forcedLand && d.state !== 'landing') { d.state = 'landing'; d.rthPhase = null; d.hold = null; }
      if (input.rth && !d.forcedLand) {
        if (navMode !== 'gps') emit(d, 'warn', 'Voltar para casa indisponível sem GPS');
        else if (d.state !== 'rth') startRth(d, env, 'Voltando para casa');
      }
      if (d.state === 'rth' && navMode !== 'gps') {
        d.rthPhase = null; d.hold = null;
        if (d.failsafe) { d.state = 'landing'; emit(d, 'warn', 'Perdeu o GPS na volta: pousando onde está'); }
        else { d.state = 'flying'; emit(d, 'warn', 'Voltar para casa interrompido: sem GPS'); }
      }
      if (d.state === 'takeoff' && (sticks || Math.abs(input.thr) > 0.3)) d.state = 'flying';
      if (d.state === 'landing' && input.thr > 0.5 && !d.forcedLand) { d.state = 'flying'; emit(d, 'info', 'Pouso cancelado'); }
      // DJI: na volta para casa, puxar a alavanca de frente toda para trás freia e sai; para frente acelera
      if (d.state === 'rth' && input.pitch < -0.85) { d.state = 'flying'; d.rthPhase = null; d.hold = null; emit(d, 'info', 'Voltar para casa cancelado'); }
    }

    const motorsOn = d.state !== 'off';
    envRef = env;
    if (input.stop && d.smartCount > 0) { d.smartCount = 0; d.smartDone = true; emit(d, 'info', 'Volta automática cancelada'); }
    battery(d, dt, env.battery, navMode, m);
    if (d.state === 'crashed') return;
    const inFlight = d.state === 'flying' || d.state === 'takeoff' || d.state === 'landing' || d.state === 'rth';

    // ---- controle
    // direção do nariz que o drone acha que tem (com erro de bússola, os comandos saem tortos)
    const hb = d.heading + magE;
    const fx = Math.sin(hb), fz = -Math.cos(hb);
    const rx = Math.cos(hb), rz = Math.sin(hb);
    const agl = d.pos.y - d.groundY;
    let yawTarget = 0;
    let vzT = 0;
    let vtx = 0, vtz = 0, useVel = posOk;
    let atti = { p: 0, r: 0 };

    if (inFlight) {
      // vertical
      const st = d.state;
      if (st === 'takeoff') {
        vzT = agl < 1.2 ? 1.2 : 0;
        if (agl >= 1.2) { d.state = 'flying'; d.holdAlt = d.pos.y; }
      } else if (st === 'landing' || (st === 'rth' && d.rthPhase === 'descend')) {
        vzT = -clamp(0.4 + 0.3 * agl, 0.4, 3);
        if (d.forcedLand && Math.abs(input.thr) > 0.1) vzT = input.thr > 0 ? Math.min(-0.3, vzT * (1 - input.thr)) : Math.max(-m.vDown, vzT * (1 - input.thr * 1.5));
      } else if (st === 'rth' && d.rthPhase === 'climb') {
        const target = (env.rthAlt || 100) + d.home.y;
        if (pm.y < target - 0.4) vzT = Math.min(m.vUp, MODES.normal.vUp, (target - pm.y) * 0.9 + 0.3); else { vzT = 0; d.rthPhase = 'turn'; d.holdAlt = target; }
      } else if (st === 'rth') {
        vzT = d.holdAlt != null ? clamp((d.holdAlt - pm.y) * 1.2, -1, 1) : 0;
      } else {
        if (Math.abs(input.thr) > 0.03) {
          vzT = input.thr > 0 ? input.thr * m.vUp * LK : input.thr * m.vDown;
          // proteção de pouso (sensor de baixo): desce mais devagar perto do chão
          vzT = Math.max(vzT, -clamp(0.6 + 0.45 * agl, 0.6, m.vDown));
          d.holdAlt = null;
        }
        else {
          if (d.holdAlt == null && Math.abs(d.vel.y) < 0.25) d.holdAlt = pm.y;
          vzT = d.holdAlt != null ? clamp((d.holdAlt - pm.y) * 1.2, -1, 1) : 0;
        }
      }
      d.altLimited = false;
      if (env.maxAlt && pm.y - d.home.y >= env.maxAlt && vzT > 0) { vzT = 0; d.altLimited = true; d.holdAlt = d.home.y + env.maxAlt; }
      // subida/descida começa e para suave (sem degrau)
      const vl = Math.max(m.vAcc, 0.5 * Math.max(m.vUp, m.vDown)) * dt;
      d.vzc += clamp(vzT - d.vzc, -vl, vl);
      if (st === 'takeoff' || (d.onGround && vzT <= 0)) d.vzc = vzT;
      vzT = d.vzc;

      // guinada
      if (st === 'rth' && (d.rthPhase === 'turn' || d.rthPhase === 'fly')) {
        const hx = d.home.x - pm.x, hz = d.home.z - pm.z;
        const want = Math.atan2(hx, -hz);
        const diff = angDiff(want, hb);
        yawTarget = len2(hx, hz) > 3 ? clamp(diff * 2, -m.yaw, m.yaw) : 0;
        if (d.rthPhase === 'turn' && (Math.abs(diff) < 5 * DEG || len2(hx, hz) <= 3)) d.rthPhase = 'fly';
      } else {
        yawTarget = input.yaw * m.yaw;
      }

      // horizontal
      if (st === 'rth' && d.rthPhase === 'fly') {
        const hx = d.home.x - pm.x, hz = d.home.z - pm.z;
        const dist = len2(hx, hz);
        const base = MODELS[model].rthV || 12;
        const sp = Math.min(base + Math.max(0, input.pitch) * Math.max(0, MODES.sport.vH - base), dist * 0.5);
        if (dist > 0.01) { vtx = hx / dist * sp; vtz = hz / dist * sp; }
        if (dist < 0.8 && len2(d.vel.x, d.vel.z) < 0.5) { d.rthPhase = 'descend'; d.hold = { x: d.home.x, z: d.home.z }; }
      } else if (posOk) {
        const allowSticks = st === 'flying' || st === 'landing' || (st === 'rth' && d.rthPhase === 'descend');
        if (allowSticks && sticks) {
          const k = st === 'flying' ? m.vH * Math.max(0.3, LK) : 2;
          vtx = (fx * input.pitch + rx * input.roll) * k;
          vtz = (fz * input.pitch + rz * input.roll) * k;
          d.hold = null;
        } else {
          if (!d.hold && len2(d.vel.x, d.vel.z) < 0.3) d.hold = { x: pm.x, z: pm.z };
          if (d.hold) {
            vtx = (d.hold.x - pm.x) * 0.8; vtz = (d.hold.z - pm.z) * 0.8;
            const l = len2(vtx, vtz); if (l > 2) { vtx *= 2 / l; vtz *= 2 / l; }
          }
        }
        // limite de distância: perto da borda só deixa ir mais devagar; passou, puxa de volta
        d.distLimited = false;
        if (env.maxDist > 0) {
          const ox = pm.x - d.home.x, oz = pm.z - d.home.z, r = len2(ox, oz);
          if (r > env.maxDist - 12 && r > 1) {
            const ux = ox / r, uz = oz / r, out = vtx * ux + vtz * uz, allow = (env.maxDist - r) * 0.8;
            if (out > allow) { vtx -= (out - allow) * ux; vtz -= (out - allow) * uz; d.hold = null; }
            if (r > env.maxDist - 3) d.distLimited = true;
          }
        }
        // sensores de obstáculo (Normal e Cine; no Sport ficam desligados, como no DJI): freia antes de bater
        d.avoiding = false;
        const av = env.avoid;
        if (av && av.on && d.mode !== 'sport' && av.dirs && st !== 'landing' && !(st === 'rth' && d.rthPhase === 'descend')) {
          const aB = 3.2, margin = av.margin || 2.2, n = av.dirs.length;
          for (let k = 0; k < n; k++) {
            const D = av.dirs[k];
            if (!(D < 40)) continue;
            const ang = k * 2 * Math.PI / n, ux = Math.sin(ang), uz = -Math.cos(ang);
            const toward = vtx * ux + vtz * uz;
            const allow = Math.sqrt(2 * aB * Math.max(0, D - margin));
            if (toward > allow) {
              vtx -= (toward - allow) * ux; vtz -= (toward - allow) * uz;
              if (toward - allow > 0.4) d.avoiding = true;
              d.hold = null;
            }
          }
        }
      } else {
        useVel = false;
        if (st === 'flying' || st === 'landing') { atti.p = input.pitch; atti.r = input.roll; }
      }
      // sensores de cima e de baixo
      const av2 = env.avoid;
      if (av2 && av2.on && d.mode !== 'sport' && posOk) {
        if (av2.up < 40 && vzT > 0) { const allow = Math.sqrt(2 * 2.5 * Math.max(0, av2.up - 1.2)); if (vzT > allow) { vzT = allow; d.avoiding = true; } }
      }
      if (d.avoiding && !d.t.avoidMsg) { emit(d, 'warn', 'Obstáculo detectado: o drone freou'); d.t.avoidMsg = 3; }
      if (d.t.avoidMsg) d.t.avoidMsg = Math.max(0, d.t.avoidMsg - dt);
      // aceleração e freada limitadas por modo (Cine bem suave; Sport arranca forte e freia longo)
      if (useVel) {
        if (!d.vcOn) { d.vc.x = d.vel.x; d.vc.z = d.vel.z; d.vcOn = true; d.aff.x = d.aff.z = 0; }
        const ex = vtx - d.vc.x, ez = vtz - d.vc.z, el = len2(ex, ez), sp = len2(d.vc.x, d.vc.z);
        const gA = firm ? 1.6 : 1, gB = firm ? 2 : 1;
        let lim = m.acc * gA;
        if (sp > 0.3 && (ex * d.vc.x + ez * d.vc.z) < 0) lim = ((vtx * d.vc.x + vtz * d.vc.z) < 0 ? m.brk * 1.5 : m.brk) * gB; // alavanca para trás freia mais
        const tg = m.tauA + 0.25;
        if (sp > 0.3) {
          // curva: a parte de lado (mudar a direção) usa toda a inclinação do modo, como o drone real se inclina na curva
          const ux = d.vc.x / sp, uz = d.vc.z / sp, ep = ex * ux + ez * uz, qx = ex - ep * ux, qz = ez - ep * uz, eq = len2(qx, qz);
          const lat = G * Math.tan(tiltE) * 0.9;
          const s1 = Math.min(lim, Math.abs(ep) / tg + 0.15) * dt, s2 = Math.min(lat, eq / tg + 0.15) * dt;
          const np = Math.abs(ep) > s1 ? Math.sign(ep) * s1 : ep, f = eq > s2 ? s2 / eq : 1;
          vtx = d.vc.x + np * ux + qx * f; vtz = d.vc.z + np * uz + qz * f;
        } else {
          const s = Math.min(lim, el / tg + 0.15) * dt; // chega no alvo sem passar
          if (el > s) { vtx = d.vc.x + ex / el * s; vtz = d.vc.z + ez / el * s; }
        }
        d.aff.x = (vtx - d.vc.x) / dt; d.aff.z = (vtz - d.vc.z) / dt; // aceleração pedida (vai direto, sem atraso)
        d.vc.x = vtx; d.vc.z = vtz;
      } else d.vcOn = false;
    } else { d.vcOn = false; d.vzc = 0; }

    // vertical (força específica)
    let az = 0;
    if (inFlight) {
      const ez = vzT - d.vel.y;
      az = ez * 3.0 + d.iz;
      d.iz = clamp(d.iz + ez * 1.0 * dt, -4, 4);
      if (d.onGround && vzT <= 0) d.iz = Math.min(d.iz, 0) * 0.9;
    }
    const sp3 = len3(d.vel);
    const Fy = G + az + (K2 * sp3 + K1) / MR * d.vel.y;

    // horizontal (força específica)
    let ahx = 0, ahz = 0;
    d.saturated = false;
    const maxH = Math.max(Fy, 0) * Math.tan(tiltE);
    if (inFlight && useVel) {
      const ex = vtx - d.vel.x, ez2 = vtz - d.vel.z;
      const sph = len2(d.vel.x, d.vel.z);
      let cx = ex * m.kv + d.ih.x + (K2 * sph + K1) / MR * d.vel.x + d.aff.x;
      let cz = ez2 * m.kv + d.ih.z + (K2 * sph + K1) / MR * d.vel.z + d.aff.z;
      const l = len2(cx, cz);
      if (l > maxH) { cx *= maxH / l; cz *= maxH / l; d.saturated = true; }
      if (!d.saturated && !d.onGround && Math.abs(d.aff.x) + Math.abs(d.aff.z) < 0.05) { // integra só com o pedido parado (vento)
        d.ih.x += ex * 0.8 * dt; d.ih.z += ez2 * 0.8 * dt;
        const li = len2(d.ih.x, d.ih.z), lim = G * Math.tan(35 * DEG);
        if (li > lim) { d.ih.x *= lim / li; d.ih.z *= lim / li; }
      }
      if (d.onGround) { d.ih.x *= 0.9; d.ih.z *= 0.9; }
      const k = Math.min(1, dt / m.tauA);
      d.af.x += (cx - d.af.x) * k; d.af.z += (cz - d.af.z) * k;
      ahx = d.af.x; ahz = d.af.z;
      if (magE) { // inclina para o lado errado: o pairado vira um redemoinho
        const c = Math.cos(-magE), s = Math.sin(-magE);
        ahx = d.af.x * c - d.af.z * s; ahz = d.af.x * s + d.af.z * c;
      }
    } else if (inFlight) {
      const tp = Math.tan(atti.p * m.tilt), tr = Math.tan(atti.r * m.tilt);
      let cx = (fx * tp + rx * tr) * Fy, cz = (fz * tp + rz * tr) * Fy;
      const l = len2(cx, cz);
      if (l > maxH) { cx *= maxH / l; cz *= maxH / l; }
      const k = Math.min(1, dt / 0.12);
      d.af.x += (cx - d.af.x) * k; d.af.z += (cz - d.af.z) * k;
      ahx = d.af.x; ahz = d.af.z;
    }
    // sem mexer nas alavancas e ainda no limite de inclinação = vento mais forte que o drone
    if (d.saturated && !sticks && !d.onGround) d.t.sat += dt; else d.t.sat = Math.max(0, d.t.sat - dt * 2);

    // atitude e empuxo
    let tx = 0, ty = 1, tz = 0, Tdes = 0;
    if (inFlight) {
      const L = Math.sqrt(ahx * ahx + Fy * Fy + ahz * ahz);
      if (L > 1e-6 && Fy > 0) { tx = ahx / L; ty = Fy / L; tz = ahz / L; }
      Tdes = clamp(Fy > 0 ? L : 0, 0, TMAX / MR * (1 - 0.4 * (d.dmg || 0)));
      if (d.dmg) { // hélice/motor atingido: perde empuxo e treme
        const w = d.dmg * 0.18;
        tx += (Math.random() - 0.5) * w; tz += (Math.random() - 0.5) * w;
      }
    }
    const ka = Math.min(1, dt / 0.07);
    d.up.x += (tx - d.up.x) * ka; d.up.y += (ty - d.up.y) * ka; d.up.z += (tz - d.up.z) * ka;
    const ul = len3(d.up); d.up.x /= ul; d.up.y /= ul; d.up.z /= ul;
    d.thrust += (Tdes - d.thrust) * Math.min(1, dt / 0.04);
    if (!inFlight) d.thrust = 0;
    d.rotor = motorsOn ? Math.max(0.25, d.thrust / G) : 0;

    // guinada
    if (inFlight) {
      d.yawRate += (yawTarget - d.yawRate) * Math.min(1, dt / m.yawTau);
      if (d.onGround && d.thrust * d.up.y < G) d.yawRate *= 0.5;
    } else d.yawRate = 0;
    d.heading = angDiff(d.heading + d.yawRate * dt, 0);

    // ---- dinâmica
    const vax = d.vel.x - wind.x, vay = d.vel.y - wind.y, vaz = d.vel.z - wind.z;
    const va = Math.sqrt(vax * vax + vay * vay + vaz * vaz);
    const dk = (K2 * va + K1) / MR;
    let accx = d.thrust * d.up.x - dk * vax;
    let accy = d.thrust * d.up.y - G - dk * vay;
    let accz = d.thrust * d.up.z - dk * vaz;
    // efeito solo leve
    if (inFlight && agl < 0.4) accy += d.thrust * 0.08 * (1 - agl / 0.4);
    const vyBefore = d.vel.y;
    d.vel.x += accx * dt; d.vel.y += accy * dt; d.vel.z += accz * dt;
    d.pos.x += d.vel.x * dt; d.pos.y += d.vel.y * dt; d.pos.z += d.vel.z * dt;

    groundContact(d, dt, obstacles, env, vyBefore, input);
    if (d.state !== 'crashed') obstacleContact(d, dt, obstacles, env);
  }

  function groundContact(d, dt, obstacles, env, vyBefore, input) {
    d.groundY = groundY(obstacles, d.pos.x, d.pos.z, d.pos.y);
    d.overWater = d.groundY < 0.1 && !!waterAt(obstacles, d.pos.x, d.pos.z);
    if (d.pos.y <= d.groundY && d.overWater && env.collisions !== 'off') {
      // água: o drone não boia nem pousa nela
      if (env.collisions === 'crash') { d.pos.y = d.groundY; crash(d, 'Caiu na água'); d.vel.x *= 0.3; d.vel.z *= 0.3; d.vel.y = 0; return; }
      d.pos.y = d.groundY + 0.02; if (d.vel.y < 0) d.vel.y = -d.vel.y * 0.3;
      if (d.t.touch <= 0) { emit(d, 'collision', 'Encostou na água'); d.t.touch = 0.8; }
      d.onGround = false; return;
    }
    if (d.pos.y <= d.groundY) {
      const impact = -Math.min(vyBefore, d.vel.y);
      const hsp = len2(d.vel.x, d.vel.z);
      if (d.airborne) {
        const hard = impact > 3.5 || hsp > 4 || tiltAngle(d) > 40 * DEG;
        if (hard && env.collisions === 'crash') { crash(d, 'Pouso forte / batida no chão'); }
        else if (hard) emit(d, 'collision', 'Pouso forte');
      }
      d.pos.y = d.groundY;
      if (d.vel.y < 0) d.vel.y = 0;
      const lifting = d.thrust * d.up.y > G;
      if (!lifting) {
        const f = Math.exp(-12 * dt);
        d.vel.x *= f; d.vel.z *= f;
        if (d.state !== 'crashed') { d.up.x *= 0.8; d.up.z *= 0.8; d.up.y = Math.sqrt(Math.max(0, 1 - d.up.x * d.up.x - d.up.z * d.up.z)); }
      }
      if (d.airborne && d.state !== 'crashed') { d.airborne = false; emit(d, 'landed', ''); }
      d.onGround = true;
      if (d.state === 'off' || d.state === 'idle') { d.vel.x = d.vel.z = 0; resetControllers(d); }
      // pousou
      if (d.state === 'landing' || (d.state === 'rth' && d.rthPhase === 'descend')) {
        d.state = 'idle'; d.t.idle = 0; d.t.landed = 0.001; d.rthPhase = null; emit(d, 'info', 'Pousou');
      } else if (d.state === 'flying' && input.thr < -0.3) {
        d.state = 'idle'; d.t.idle = 0; d.t.landed = 0;
      }
      if (d.state === 'idle' && d.t.landed > 0) {
        d.t.landed += dt;
        if (d.t.landed > 1.2) { d.state = 'off'; d.t.landed = 0; emit(d, 'motors', 'Motores desligados'); }
      }
    } else {
      d.onGround = false;
      if (d.pos.y - d.groundY > 0.15) d.airborne = true;
    }
  }

  function obstacleContact(d, dt, obstacles, env) {
    if (env.collisions === 'off') return;
    d.t.touch = Math.max(0, d.t.touch - dt);
    const h = hullHit(d, obstacles);
    if (!h) return;
    const vn = d.vel.x * h.nx + d.vel.y * h.ny + d.vel.z * h.nz; // < 0 = indo contra
    d.pos.x += h.nx * h.depth; d.pos.y += h.ny * h.depth; d.pos.z += h.nz * h.depth;
    if (vn < 0) { d.vel.x -= 1.3 * vn * h.nx; d.vel.y -= 1.3 * vn * h.ny; d.vel.z -= 1.3 * vn * h.nz; }
    const what = h.obj.label || 'obstáculo';
    if (env.collisions === 'crash' && -vn > 0.8) { crash(d, 'Bateu em ' + what); return; }
    if (d.t.touch <= 0) { emit(d, 'collision', (-vn > 0.8 ? 'Você bateu em ' : 'Encostou em ') + what); d.t.touch = 0.8; }
  }

  // drones grandes: várias esferas (corpo e cada hélice), giradas com o rumo; devolve a batida mais funda
  function hullHit(d, obstacles) {
    const hull = MODELS[model].hull;
    if (!hull) return collide(obstacles, { x: d.pos.x, y: d.pos.y + BODY_H, z: d.pos.z }, RADIUS);
    const cs = Math.cos(d.heading), sn = Math.sin(d.heading);
    let best = null;
    for (const s of hull) {
      const c = { x: d.pos.x + s[0] * cs - s[2] * sn, y: d.pos.y + s[1], z: d.pos.z + s[0] * sn + s[2] * cs };
      const h = collide(obstacles, c, s[3]);
      if (h && (!best || h.depth > best.depth)) best = h;
    }
    return best;
  }

  /* bat: { capS (s de voo pairado com carga cheia), low (%), smartRth (bool) } ou null (bateria infinita) */
  let envRef = {};
  function battery(d, dt, bat, navMode, m) {
    if (!bat) { d.batt = 100; return; }
    if (d.state === 'off' || d.state === 'crashed') return;
    // potência ∝ (força de empuxo)^1,5: com o tanque cheio gasta mais
    const eff = d.state === 'idle' ? 0.2 : Math.pow(Math.max(0.4, d.thrust / G) * MR, 1.5);
    d.batt = Math.max(0, d.batt - 100 / bat.capS * eff * dt);
    const air = d.state === 'flying' || d.state === 'takeoff' || d.state === 'rth' || d.state === 'landing';
    if (!air) return;
    if (d.batt <= 0) { crash(d, 'A bateria acabou'); return; }
    if (d.batt <= 10 && !d.forcedLand) {
      d.forcedLand = true; d.state = 'landing'; d.rthPhase = null; d.hold = null;
      emit(d, 'warn', 'Bateria crítica: pousando agora (dá para desviar com a alavanca)');
      return;
    }
    if (!d.lowWarned && d.batt <= bat.low) { d.lowWarned = true; emit(d, 'warn', 'Bateria baixa (' + Math.round(d.batt) + '%): volte para casa'); }
    // volta automática: a bateria que sobra só dá para voltar
    if (bat.smartRth && !d.smartDone && navMode === 'gps' && d.state === 'flying') {
      const dist = len2(d.pos.x - d.home.x, d.pos.z - d.home.z), alt = Math.max(0, d.pos.y - d.home.y);
      const t = dist / 10 + alt / 3 + 25; // ida a 10 m/s, descida e pouso
      const need = 10 + t / bat.capS * 100 * 1.25;
      if (dist > 20 && d.batt <= need && !d.smartCount) {
        d.smartCount = 10;
        emit(d, 'warn', 'A bateria só dá para voltar: voltando para casa em 10 s (Parar cancela)');
      }
    }
    if (d.smartCount > 0) {
      d.smartCount -= dt;
      if (d.smartCount <= 0) { d.smartCount = 0; d.smartDone = true; if (d.state === 'flying' && navMode === 'gps') startRth(d, envRef, 'Bateria baixa: voltando para casa', 'warn'); }
    }
  }

  function crash(d, why) {
    d.state = 'crashed'; d.thrust = 0; d.rthPhase = null;
    d.crashSpin.x = (Math.random() - 0.5) * 12; d.crashSpin.z = (Math.random() - 0.5) * 12;
    emit(d, 'crash', why);
  }

  function passive(d, dt, wind, obstacles) {
    d.thrust = 0; d.rotor = 0;
    const vax = d.vel.x - wind.x, vay = d.vel.y - wind.y, vaz = d.vel.z - wind.z;
    const dk = K2 * Math.sqrt(vax * vax + vay * vay + vaz * vaz) + K1;
    d.vel.x -= dk * vax * dt; d.vel.y += (-G - dk * vay) * dt; d.vel.z -= dk * vaz * dt;
    d.pos.x += d.vel.x * dt; d.pos.y += d.vel.y * dt; d.pos.z += d.vel.z * dt;
    const h = hullHit(d, obstacles);
    if (h) {
      d.pos.x += h.nx * h.depth; d.pos.y += h.ny * h.depth; d.pos.z += h.nz * h.depth;
      const vn = d.vel.x * h.nx + d.vel.y * h.ny + d.vel.z * h.nz;
      if (vn < 0) { d.vel.x -= 1.3 * vn * h.nx; d.vel.y -= 1.3 * vn * h.ny; d.vel.z -= 1.3 * vn * h.nz; }
    }
    d.groundY = groundY(obstacles, d.pos.x, d.pos.z, d.pos.y);
    if (d.pos.y <= d.groundY) {
      d.pos.y = d.groundY; d.vel.y = 0;
      const f = Math.exp(-6 * dt); d.vel.x *= f; d.vel.z *= f;
      d.crashSpin.x *= f; d.crashSpin.z *= f;
      d.onGround = true;
    } else d.onGround = false;
    d.crashRot.x += d.crashSpin.x * dt; d.crashRot.z += d.crashSpin.z * dt;
  }

  const Sim = {
    G, DEG, MODES, MODE_ORDER, MODE_DEFAULTS, MODELS, setSpeeds, setModel, capacity, realMax, get RADIUS() { return RADIUS; }, get MR() { return MR; }, BODY_H, roofH, startRth,
    get K1() { return K1; }, get K2() { return K2; }, get model() { return model; }, get TMAX() { return TMAX; },
    clamp, angDiff,
    createWind, windStep, windAt, windBase,
    createDrone, resetDrone, step, tiltAngle,
    collide, addBounds, groundY, turbulenceAt, inPoly, waterAt, makeIndex, indexAdd, query, localObstacles,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
