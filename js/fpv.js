/* Drone FPV de 7" de ataque (o tipo mais usado na guerra da Ucrânia): quadricóptero em modo ACRO.
   - Sem GPS, sem segurar posição: as alavancas mandam velocidade de giro (taxas "Actual" do Betaflight:
     centro, máximo, expo), o acelerador manda empuxo direto. Dá para virar de cabeça para baixo.
   - Corpo rígido em 3D (quaternion), controle de taxa por eixo com aceleração angular limitada.
   - Empuxo: 4 motores 2806.5 de 1300 KV com hélice 7" tripá, ~1,9 kgf cada em 25,2 V; cai com o quadrado
     da tensão e com a velocidade do ar pela hélice. Arrasto de corpo e da carga (ogiva).
   - Bateria 6S (Li-ion 6S2P 8000 mAh ou LiPo 3300 mAh): corrente pela teoria do momento, queda de tensão
     pela resistência interna (sag), limite de corrente do pack, mAh gastos.
   - Vídeo analógico 5,8 GHz: chuvisco com a distância, obstáculos e interferência (REB) na zona de guerra;
     ou fibra óptica (imune, até 10 km). Controle ELRS 900 MHz: sem sinal por 1 s = failsafe (desarma e cai).
   - Com ogiva: o impacto detona (War.impact diz o que foi destruído). */
(function () {
  'use strict';
  const G = 9.81, RHO = 1.225, DEG = Math.PI / 180;
  const BATTS = {
    liion: { name: 'Li-ion 6S2P 8000 mAh', kg: 0.95, mah: 8000, rint: 0.045, imax: 90, vmin: 2.8,
      ocv: [[0, 2.8], [0.05, 3.05], [0.2, 3.4], [0.5, 3.65], [0.8, 3.95], [1, 4.2]] },
    lipo: { name: 'LiPo 6S 3300 mAh', kg: 0.52, mah: 3300, rint: 0.016, imax: 200, vmin: 3.3,
      ocv: [[0, 3.3], [0.05, 3.5], [0.2, 3.68], [0.5, 3.8], [0.8, 3.98], [1, 4.2]] },
  };
  const PAYLOADS = { none: { name: 'Sem carga', kg: 0, cda: 0 }, light: { name: 'Carga leve 0,5 kg', kg: 0.5, cda: 0.004 }, warhead: { name: 'Ogiva de RPG 1,2 kg', kg: 1.2, cda: 0.009, boom: true } };
  const FRAME_KG = 0.68, MOTOR_KGF = 1.9, VREF = 25.2, PROP_A = Math.PI * 0.089 * 0.089, RADIUS = 0.22;
  const cfg = { rcCenter: 140, rcMax: 520, rcExpo: 0.45, yawCenter: 110, yawMax: 360, yawExpo: 0.3, uptilt: 30, fov: 100, payload: 'warhead', batt: 'liion', link: 'radio', thrMode: 'center', mode: 'acro', vtxRange: 4000 };
  function configure(s) {
    cfg.rcCenter = s.fpvCenter; cfg.rcMax = s.fpvRate; cfg.rcExpo = s.fpvExpo; cfg.uptilt = s.fpvTilt; cfg.fov = s.fpvFov;
    cfg.payload = s.fpvLoad; cfg.batt = s.fpvBatt; cfg.link = s.fpvLink; cfg.thrMode = s.fpvThr; cfg.mode = s.fpvMode || cfg.mode;
    // modo treino (só no voo livre): bateria e sinal infinitos, batidas sem efeito (só avisa)
    const free = !window.Exercises || Exercises.type() === 'free';
    cfg.infBatt = free && !!s.fpvInfBatt; cfg.infLink = free && !!s.fpvInfLink; cfg.noCrash = free && !!s.fpvNoCrash;
  }
  const training = () => cfg.infBatt || cfg.infLink || cfg.noCrash;
  function bump(d, what) { // modo treino: bateu, mas nada acontece com o drone
    if ((d.bumpT || 0) > 0) return;
    d.bumpT = 0.8; emit(d, 'collision', 'Você bateu em ' + what);
  }
  const mass = () => FRAME_KG + BATTS[cfg.batt].kg + PAYLOADS[cfg.payload].kg;
  const cda = () => 0.022 + PAYLOADS[cfg.payload].cda;
  // taxa "Actual" do Betaflight (graus/s) para a alavanca x em -1..1
  function rate(x, center, max, expo) {
    const a = Math.abs(x), ex = a * (Math.pow(x, 5) * expo + x * (1 - expo));
    return x * center + Math.max(0, max - center) * ex;
  }
  function ocv(b, soc) {
    const t = b.ocv;
    for (let i = 1; i < t.length; i++) if (soc <= t[i][0]) { const k = (soc - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k; }
    return t[t.length - 1][1];
  }

  // prepara o drone (chamado a cada voo novo)
  function reset(d) {
    d.fpv = true;
    d.q = new THREE.Quaternion(); d.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -d.heading);
    d.w = { x: 0, y: 0, z: 0 };                       // giro no corpo (rad/s)
    d.armed = false; d.thrCmd = 0; d.motor = 0; d.soc = 1; d.mah = 0; d.vbat = 25.2; d.amps = 0; d.flightT = 0;
    d.vq = 1; d.cq = 1; d.fsT = 0; d.failsafe = false; d.state = 'off'; d.airborne = false; d.rotor = 0; d.thrust = 0;
    d.minV = 25.2; d.maxSpd = 0; d.cable = 0;
  }
  const Q = new THREE.Quaternion(), V = new THREE.Vector3(), W = new THREE.Vector3(), Qd = new THREE.Quaternion(), E = new THREE.Euler();
  function upOf(d) { return V.set(0, 1, 0).applyQuaternion(d.q).clone(); }
  function fwdOf(d) { return V.set(0, 0, -1).applyQuaternion(d.q).clone(); }

  function step(d, dt, input, env) {
    if (!d.q) reset(d);
    const obstacles = Sim.localObstacles(env, d.pos, 12);
    d.groundY = Sim.groundY(obstacles, d.pos.x, d.pos.z, d.pos.y + 0.05);
    const wind = Sim.windAt(env.wind, d.pos, env.turbulence === false ? 1 : Sim.turbulenceAt(obstacles, d.pos));
    d.windHere = wind;
    if (d.state === 'crashed') { passive(d, dt, obstacles); return; }
    d.bumpT = Math.max(0, (d.bumpT || 0) - dt);
    if (d.kill) { const why = d.kill; d.kill = null; if (cfg.noCrash) bump(d, 'tiro / explosão (' + why + ')'); else { crash(d, why); return; } } // derrubado a tiro
    const m = mass(), B = BATTS[cfg.batt];
    // ---- enlace: controle (ELRS) e vídeo
    link(d, env, dt);
    // ---- armar / desarmar (botão de decolar ou ligar motores)
    const thrStick = input.thr;
    let thr01 = cfg.thrMode === 'direct' ? (thrStick + 1) / 2 : hoverThr(d) + thrStick * (thrStick > 0 ? 1 - hoverThr(d) : hoverThr(d));
    thr01 = Math.max(0, Math.min(1, thr01));
    if (input.csc || input.takeoff) {
      if (d.armed) { d.armed = false; emit(d, 'motors', 'DESARMADO'); }
      else if (cfg.thrMode === 'direct' && thr01 > 0.08) emit(d, 'warn', 'Para armar, abaixe o acelerador');
      else if (d.failsafe) emit(d, 'warn', 'Sem sinal do rádio: não arma');
      else { d.armed = true; d.armHold = true; d.state = 'flying'; emit(d, 'motors', 'ARMADO — cuidado, sem estabilização (ACRO)'); }
    }
    if (d.failsafe && d.armed) { d.armed = false; emit(d, 'warn', 'FAILSAFE: perdeu o rádio, motores cortados'); }
    if (!d.armed) { thr01 = 0; if (!d.airborne) d.state = 'off'; }
    if (cfg.thrMode === 'center' && d.armed && !d.airborne && thrStick <= 0.05) thr01 = 0.05; // no chão, alavanca no meio: só a marcha lenta
    d.thrCmd = thr01;

    // ---- taxas alvo (corpo): pitch = giro em x, yaw em y, roll em z (frente = -z)
    let tx, ty, tz;
    ty = -rate(input.yaw, cfg.yawCenter, cfg.yawMax, cfg.yawExpo) * DEG;
    if (cfg.mode === 'angle') { // auto-nivelado: a alavanca manda inclinação (até 55°)
      E.setFromQuaternion(d.q, 'YXZ');
      const wantP = -input.pitch * 55 * DEG, wantR = -input.roll * 55 * DEG;
      tx = (wantP - E.x) * 7; tz = (wantR - E.z) * 7;
    } else {
      tx = -rate(input.pitch, cfg.rcCenter, cfg.rcMax, cfg.rcExpo) * DEG;
      tz = -rate(input.roll, cfg.rcCenter, cfg.rcMax, cfg.rcExpo) * DEG;
    }
    if (!d.armed) { tx = ty = tz = 0; }
    // acabou de armar (ex.: com as alavancas nos cantos do CSC) ou parado no chão em marcha lenta: não gira.
    // Só obedece as alavancas de giro depois que elas voltam para perto do meio.
    if (d.armHold && Math.abs(input.yaw) < 0.15 && Math.abs(input.pitch) < 0.15 && Math.abs(input.roll) < 0.15) d.armHold = false;
    if (d.armHold || (!d.airborne && thr01 <= 0.12)) { tx = ty = tz = 0; d.w.x *= 0.5; d.w.y *= 0.5; d.w.z *= 0.5; }
    // aceleração angular limitada (mais pesado = mais lento para girar); "airmode" mantém o controle sem acelerador
    const aMax = (d.armed ? 110 : 0) * (2.0 / m), aYaw = (d.armed ? 30 : 0) * (2.0 / m), tau = 0.03 + 0.012 * m;
    const acc = (cur, tgt, amax) => { const a = Math.max(-amax, Math.min(amax, (tgt - cur) / tau)); return cur + a * dt; };
    if (d.armed) { d.w.x = acc(d.w.x, tx, aMax); d.w.y = acc(d.w.y, ty, aYaw); d.w.z = acc(d.w.z, tz, aMax); }
    else if (!d.airborne) { d.w.x *= 0.8; d.w.y *= 0.8; d.w.z *= 0.8; }
    // integra a atitude: q = q · exp(w dt / 2)
    const wl = Math.hypot(d.w.x, d.w.y, d.w.z);
    if (wl > 1e-6) { Qd.setFromAxisAngle(W.set(d.w.x / wl, d.w.y / wl, d.w.z / wl), wl * dt); d.q.multiply(Qd).normalize(); }

    // ---- motores e bateria
    const motorTau = 0.04 + 0.01 * m;
    d.motor += ((d.armed ? 0.05 + 0.95 * thr01 : 0) - d.motor) * Math.min(1, dt / motorTau);
    const up = upOf(d);
    const vax = d.vel.x - wind.x, vay = d.vel.y - wind.y, vaz = d.vel.z - wind.z, va = Math.hypot(vax, vay, vaz);
    const axial = vax * up.x + vay * up.y + vaz * up.z;                 // andando na direção do empuxo (subindo): mais ar entra pela hélice → empuxo cai
    // a hélice para de empurrar quando o ar já entra na velocidade do passo dela (7x3.5: ~60 m/s no máximo da rotação)
    const v0 = 15 + 45 * d.motor;
    const inflow = Math.max(0, Math.min(1.12, 1 - axial / v0));
    let Tmax = 4 * MOTOR_KGF * G * Math.pow(d.vbat / VREF, 2);
    let T = Tmax * d.motor * d.motor * inflow * (1 - 0.4 * (d.dmg || 0));
    // potência elétrica pela teoria do momento (figura de mérito 0,6, motor e ESC 0,8)
    // potência = empuxo × (velocidade induzida + ar entrando pela hélice), com perdas
    const Ti = Math.max(0, T / 4), vi = Math.sqrt(Ti / (2 * RHO * PROP_A));
    const P = 4 * Ti * (vi + Math.max(0, axial) * 0.85) / 0.48 + (d.armed ? 6 : 0.8);
    let I = P / Math.max(10, d.vbat);
    if (I > B.imax) { const k = B.imax / I; T *= Math.pow(k, 0.67); I = B.imax; } // o pack não entrega mais que isso
    const vo = 6 * ocv(B, d.soc);
    d.vbat += ((vo - I * B.rint) - d.vbat) * Math.min(1, dt / 0.15);
    if (d.vbat < 6 * B.vmin) { T *= Math.max(0, (d.vbat - 6 * 2.5) / (6 * (B.vmin - 2.5))); } // abaixo do corte: o ESC perde força
    d.amps = I; d.mah += I * dt / 3.6; if (cfg.infBatt) d.mah = 0; d.soc = Math.max(0, 1 - d.mah / B.mah);
    d.minV = Math.min(d.minV, d.vbat);
    d.thrust = T / m; d.rotor = d.armed ? 0.3 + 1.3 * d.motor : 0;
    d.up = { x: up.x, y: up.y, z: up.z };
    const fw = fwdOf(d); d.heading = Math.atan2(fw.x, -fw.z); d.yawRate = -d.w.y;

    // ---- forças: empuxo, peso, arrasto quadrático (corpo + carga) e linear (hélices de lado)
    const kq = 0.5 * RHO * cda() / m, kl = 0.22 / m;
    const ax = T / m * up.x - kq * va * vax - kl * vax;
    const ay = T / m * up.y - G - kq * va * vay - kl * vay;
    const az = T / m * up.z - kq * va * vaz - kl * vaz;
    const pvx = d.vel.x, pvy = d.vel.y, pvz = d.vel.z;
    d.vel.x += ax * dt; d.vel.y += ay * dt; d.vel.z += az * dt;
    d.pos.x += d.vel.x * dt; d.pos.y += d.vel.y * dt; d.pos.z += d.vel.z * dt;
    d.accel = Math.hypot(d.vel.x - pvx, d.vel.y - pvy + G * dt, d.vel.z - pvz) / dt / G; // força g sentida
    const spd = Math.hypot(d.vel.x, d.vel.y, d.vel.z); d.maxSpd = Math.max(d.maxSpd, spd);
    if (d.armed) d.flightT += dt;

    // ---- contato: obstáculos, água e chão
    const c = { x: d.pos.x, y: d.pos.y + 0.05, z: d.pos.z };
    const h = Sim.collide(obstacles, c, RADIUS);
    if (h) {
      const vn = d.vel.x * h.nx + d.vel.y * h.ny + d.vel.z * h.nz;
      if (impact(d, -vn, h.obj, env)) return;
      d.pos.x += h.nx * h.depth; d.pos.y += h.ny * h.depth; d.pos.z += h.nz * h.depth;
      if (vn < 0) { d.vel.x -= 1.35 * vn * h.nx; d.vel.y -= 1.35 * vn * h.ny; d.vel.z -= 1.35 * vn * h.nz; }
      if (-vn > 2) { d.w.x += (Math.random() - 0.5) * -vn * 3; d.w.z += (Math.random() - 0.5) * -vn * 3; emit(d, 'collision', 'Bateu: ' + (h.obj.label || 'obstáculo')); }
    }
    const wat = Sim.waterAt(obstacles, d.pos.x, d.pos.z);
    if (wat && d.pos.y <= wat.y + 0.05 && cfg.noCrash) { bump(d, 'água'); d.pos.y = wat.y + 0.06; if (d.vel.y < 0) d.vel.y = -d.vel.y * 0.3; }
    else if (wat && d.pos.y <= wat.y + 0.05) { crash(d, PAYLOADS[cfg.payload].boom ? 'Caiu na água (a ogiva não detonou)' : 'Caiu na água'); return; }
    d.groundY = Sim.groundY(obstacles, d.pos.x, d.pos.z, d.pos.y + 0.05);
    if (d.pos.y <= d.groundY) {
      const vimp = -d.vel.y, hs = Math.hypot(d.vel.x, d.vel.z);
      if (impact(d, Math.max(vimp, hs * 0.5), { label: 'chão' }, env)) return;
      d.pos.y = d.groundY;
      if (d.vel.y < 0) d.vel.y = 0;
      const f = Math.exp(-8 * dt); d.vel.x *= f; d.vel.z *= f;
      // no chão: tomba para a posição em pé se estiver devagar (as pernas/braços apoiam)
      if (d.thrust * up.y < G * 1.02) {
        E.setFromQuaternion(d.q, 'YXZ'); E.x *= 0.85; E.z *= 0.85; d.q.setFromEuler(E);
        d.w.x *= 0.7; d.w.z *= 0.7; d.w.y *= 0.8;
        if (up.y < 0.2 && !d.armed) d.upsideDown = true;
      }
      d.airborne = false;
      if (d.armed) d.state = 'flying';
    } else if (d.pos.y > d.groundY + 0.08) { if (!d.airborne && d.armed) emit(d, 'info', ''); d.airborne = true; d.state = d.armed ? 'flying' : 'flying'; }
    if (!d.armed && !d.airborne) d.state = 'off';
  }

  // bateu: com ogiva detona; sem ogiva, rápido demais quebra
  function impact(d, v, obj, env) {
    const P = PAYLOADS[cfg.payload];
    if (cfg.noCrash) { if (v > 2) bump(d, obj.label || 'obstáculo'); return false; }
    if (P.boom && d.armed && v > 3) {
      let msg = 'sem alvo';
      if (env.war) msg = env.war.impact({ x: d.pos.x, y: d.pos.y + 0.1, z: d.pos.z }, { x: d.vel.x, y: d.vel.y, z: d.vel.z }) || msg;
      d.boom = msg;
      crash(d, 'DETONOU: ' + msg);
      return true;
    }
    if (v > 9) { crash(d, 'Quebrou na batida (' + Math.round(v * 3.6) + ' km/h) em ' + (obj.label || 'obstáculo')); return true; }
    return false;
  }
  function crash(d, why) {
    d.state = 'crashed'; d.armed = false; d.rotor = 0; d.thrust = 0;
    d.crashRot = d.crashRot || { x: 0, z: 0 }; d.crashSpin = d.crashSpin || { x: 0, z: 0 };
    emit(d, 'crash', why);
  }
  function passive(d, dt, obstacles) {
    d.rotor = 0; d.thrust = 0;
    if (d.boom) { d.vel.x = d.vel.y = d.vel.z = 0; return; } // detonou: acabou
    d.vel.y -= G * dt; const f = Math.exp(-0.3 * dt); d.vel.x *= f; d.vel.z *= f;
    d.pos.x += d.vel.x * dt; d.pos.y += d.vel.y * dt; d.pos.z += d.vel.z * dt;
    const wl = Math.hypot(d.w.x, d.w.y, d.w.z);
    if (wl > 1e-6) { Qd.setFromAxisAngle(W.set(d.w.x / wl, d.w.y / wl, d.w.z / wl), wl * dt); d.q.multiply(Qd).normalize(); }
    const h = Sim.collide(obstacles, { x: d.pos.x, y: d.pos.y + 0.05, z: d.pos.z }, RADIUS);
    if (h) { d.pos.x += h.nx * h.depth; d.pos.y += h.ny * h.depth; d.pos.z += h.nz * h.depth; const vn = d.vel.x * h.nx + d.vel.y * h.ny + d.vel.z * h.nz; if (vn < 0) { d.vel.x -= 1.3 * vn * h.nx; d.vel.y -= 1.3 * vn * h.ny; d.vel.z -= 1.3 * vn * h.nz; } }
    d.groundY = Sim.groundY(obstacles, d.pos.x, d.pos.z, d.pos.y + 0.05);
    if (d.pos.y <= d.groundY) { d.pos.y = d.groundY; d.vel.y = 0; d.vel.x *= Math.exp(-6 * dt); d.vel.z *= Math.exp(-6 * dt); d.w.x *= 0.9; d.w.y *= 0.9; d.w.z *= 0.9; }
    const up = upOf(d); d.up = { x: up.x, y: up.y, z: up.z };
  }
  function emit(d, type, msg) { d.events.push({ type, msg }); }
  function hoverThr(d) { // acelerador que equilibra o peso agora (com a tensão de agora)
    const Tmax = 4 * MOTOR_KGF * G * Math.pow((d.vbat || VREF) / VREF, 2);
    return Math.min(0.95, Math.max(0.15, (Math.sqrt(mass() * G / Tmax) - 0.05) / 0.95));
  }

  /* ---- enlace: vídeo analógico 5,8 GHz / fibra, e controle ELRS 900 MHz ---- */
  let linkT = 0;
  function link(d, env, dt) {
    linkT -= dt;
    if (cfg.infLink) { d.vq = 1; d.cq = 1; d.fsT = 0; d.failsafe = false; return; }
    if (linkT > 0) { if (d.cq < 0.08) d.fsT += dt; else d.fsT = 0; d.failsafe = d.fsT > 1; return; }
    linkT = 0.1;
    const pl = env.pilot || { x: 0, y: 1.7, z: 0 };
    const dist = Math.hypot(d.pos.x - pl.x, d.pos.y - pl.y, d.pos.z - pl.z);
    const los = env.navCtx ? NavEnv.lineOfSight(env.navCtx, pl, { x: d.pos.x, y: d.pos.y + 0.1, z: d.pos.z }) : 1;
    const jam = env.war && env.war.jam ? env.war.jam(d.pos) : { v: 0, c: 0 };
    if (cfg.link === 'fiber') {
      d.cable = Math.max(d.cable, Math.hypot(d.pos.x - pl.x, d.pos.z - pl.z) * 1.15);
      const cut = d.cable > 10000;
      d.vq = cut ? 0 : 1; d.cq = cut ? 0 : 1;
    } else {
      // 5,8 GHz: alcance ~4 km com visada; parede e terra cortam muito
      const r = Math.max(0, 1 - Math.pow(dist / cfg.vtxRange, 2));
      d.vq = Math.max(0, Math.min(1, r * Math.pow(los, 1.6) - jam.v));
      // 900 MHz: alcance longo e passa melhor por obstáculo
      const rc = Math.max(0, 1 - Math.pow(dist / 20000, 2));
      d.cq = Math.max(0, Math.min(1, rc * Math.pow(los, 0.6) - jam.c));
    }
    if (d.cq < 0.08) d.fsT += 0.1; else d.fsT = 0;
    d.failsafe = d.fsT > 1;
  }

  /* ---- modelo 3D: X de carbono, motores, hélices 7", bateria em cima, câmera e ogiva por baixo ---- */
  function buildVisual() {
    const g = new THREE.Group();
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const carbon = M(0x1c1c1e);
    const arms = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
    const props = [], discs = [];
    arms.forEach(([sx, sz], i) => {
      const ax = sx * 0.105, az = sz * 0.105;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.006, 0.17), carbon); arm.position.set(ax / 2, 0, az / 2); arm.rotation.y = Math.atan2(sx, sz); g.add(arm);
      const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.022, 12), M(0x5a5a62)); mot.position.set(ax, 0.014, az); g.add(mot);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.006, 12), M(i % 2 ? 0xc0392b : 0x2266cc)); bell.position.set(ax, 0.027, az); g.add(bell);
      const pr = new THREE.Group(); pr.position.set(ax, 0.033, az);
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.002, 0.014), M(0x202020)); b.position.x = 0.042; const piv = new THREE.Group(); piv.rotation.y = k * 2.094; piv.add(b); pr.add(piv); }
      g.add(pr); props.push(pr);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.089, 24), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false })); disc.rotation.x = -Math.PI / 2; disc.position.set(ax, 0.034, az); g.add(disc); discs.push(disc);
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.13), carbon); plate.position.y = 0.01; g.add(plate);
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.04), M(0x2d6a3e)); stack.position.set(0, 0.024, 0.01); g.add(stack);
    const battery = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.045, 0.15), M(0x2c3e70)); battery.position.set(0, 0.06, 0.005); g.add(battery);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.047, 0.012), M(0xb22222)); strap.position.set(0, 0.06, 0.02); g.add(strap);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.02), M(0x111111)); cam.position.set(0, 0.022, -0.072); cam.rotation.x = 0.5; g.add(cam);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.01, 10), M(0x335577)); lens.rotation.x = Math.PI / 2 + 0.5; lens.position.set(0, 0.025, -0.084); g.add(lens);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.09, 6), M(0x111111)); ant.position.set(0, 0.05, 0.1); ant.rotation.x = -0.6; g.add(ant);
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), M(0x111111)); antTip.position.set(0, 0.087, 0.127); g.add(antTip);
    const rx = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.08, 4), M(0xdddddd)); rx.position.set(0.04, 0.0, 0.08); rx.rotation.z = 1.2; g.add(rx);
    // ogiva (tubo de RPG sem o motor) presa por baixo, apontando para a frente, com abraçadeiras
    const wh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 14), M(0x4d5a3a)); body.rotation.x = Math.PI / 2; wh.add(body);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.16, 14), M(0x4d5a3a)); cone.rotation.x = -Math.PI / 2; cone.position.z = -0.19; wh.add(cone);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.04, 8), M(0x999999)); fuse.rotation.x = Math.PI / 2; fuse.position.z = -0.285; wh.add(fuse);
    for (const z of [-0.05, 0.06]) { const tie = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.004, 4, 16), M(0x111111)); tie.position.z = z; wh.add(tie); }
    wh.position.set(0, -0.045, -0.02); g.add(wh);
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.035), M(0x333333)); light.position.set(0, -0.045, 0.06); g.add(light);
    g.visible = false;
    return { group: g, props, discs, warhead: wh, light, battery };
  }

  /* ---- OSD (tela do óculos, estilo Betaflight) ---- */
  const pad = (n, w) => String(n).padStart(w, ' ');
  function osd(d, homeDist, homeBear) {
    if (!d.q || d.vbat == null) reset(d); // drone ainda não preparado como FPV
    const B = BATTS[cfg.batt], cell = d.vbat / 6, low = cell < (cfg.batt === 'liion' ? 3.1 : 3.5);
    const t = Math.floor(d.flightT), mm = String(Math.floor(t / 60)).padStart(2, '0'), ss = String(t % 60).padStart(2, '0');
    const spd = Math.round(Math.hypot(d.vel.x, d.vel.y, d.vel.z) * 3.6), alt = Math.round(d.pos.y - (d.home ? d.home.y : 0));
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const rel = ((homeBear - d.heading) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    const arrow = arrows[((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8];
    let warn = '';
    if (d.failsafe) warn = '!FAILSAFE!';
    else if (training() && d.armed && (d.flightT % 6) < 1.5) warn = 'MODO TREINO';
    else if (!d.armed && d.state !== 'crashed') warn = 'DESARMADO';
    else if (low) warn = 'BATERIA BAIXA';
    else if (d.vq < 0.35 && cfg.link !== 'fiber') warn = 'VIDEO FRACO';
    else if (d.amps > B.imax * 0.98) warn = 'LIMITE DE CORRENTE';
    return {
      tl: (cfg.link === 'fiber' ? 'FIBRA ' + (d.cable / 1000).toFixed(1) + 'km' : 'LQ ' + pad(Math.round(d.cq * 100), 3)) + '\n' + (cfg.mode === 'angle' ? 'ANGLE' : 'ACRO') + '  ' + PAYLOADS[cfg.payload].name.split(' ')[0].toUpperCase(),
      tr: d.vbat.toFixed(1) + 'V\n' + cell.toFixed(2) + 'V/c',
      bl: pad(Math.round(d.mah), 5) + 'mAh\n' + pad(Math.round(d.amps), 3) + 'A  THR ' + pad(Math.round(d.thrCmd * 100), 3) + '%',
      br: mm + ':' + ss + '\n' + pad(spd, 3) + 'km/h  ' + pad(alt, 4) + 'm\n' + arrow + ' ' + Math.round(homeDist) + 'm',
      warn, low,
    };
  }

  const MODES = ['acro', 'angle'];
  window.Fpv = { step, reset, configure, cfg, buildVisual, osd, rate, mass, hoverThr, BATTS, PAYLOADS, MODES, RADIUS };
})();
