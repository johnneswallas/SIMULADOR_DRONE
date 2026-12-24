/* Modos de foco como no DJI (FocusTrack): marcar um alvo que se mexe (pessoa, cachorro, carro, barco...)
   e deixar o drone ajudar:
   - ActiveTrack: o drone segue o alvo (atrás dele, na distância e altura de quando marcou);
     alavanca de frente/trás muda a distância, a de subir muda a altura, a de lado gira em volta.
   - Spotlight: você pilota; o nariz e a câmera ficam no alvo.
   - POI: órbita em volta do alvo; alavanca de lado muda velocidade e sentido, frente/trás muda o raio.
   O piloto automático só gera os comandos das alavancas: a física, o vento e os sensores de obstáculo
   continuam valendo. Se o alvo some atrás de algo por mais de 1,5 s, o foco cai. */
(function () {
  'use strict';
  const MODES = ['track', 'spot', 'poi'];
  const NAMES = { track: 'ActiveTrack', spot: 'Spotlight', poi: 'POI (órbita)' };
  const LABELS = /pessoa|criança|cachorro|carro|caminh|trator|barco|jet|vaca|boi|colheit|ônibus|soldado|blindad|corredor|ciclista|cavalo|ovelha|porco/i;
  let target = null, mode = 'track', lostT = 0, losT = 0, vis = 1;
  let D = 10, H = 5, side = 0, R0 = 15, orbitV = 3;
  const tv = { x: 0, z: 0 }, last = { x: 0, y: 0, z: 0, ok: false };
  const V = new THREE.Vector3();

  function center(o) {
    if (o.type === 'sphere') return { x: o.x, y: o.y, z: o.z };
    if (o.type === 'frustum') return { x: o.x, y: (o.y0 + o.y1) / 2, z: o.z };
    if (o.type === 'box') return { x: (o.minX + o.maxX) / 2, y: (o.minY + o.maxY) / 2, z: (o.minZ + o.maxZ) / 2 };
    if (o.type === 'seg') return { x: (o.ax + o.bx) / 2, y: (o.ay + o.by) / 2, z: (o.az + o.bz) / 2 };
    return null;
  }
  // escolhe o alvo mais perto do meio da tela (até 200 m)
  function pick(drone, camera, dynamic) {
    let best = null;
    for (const o of dynamic) {
      if (!o.label || !LABELS.test(o.label)) continue;
      const c = center(o); if (!c || c.y < -20) continue;
      const dist = Math.hypot(c.x - drone.pos.x, c.y - drone.pos.y, c.z - drone.pos.z);
      if (dist > 200 || dist < 1) continue;
      V.set(c.x, c.y, c.z).project(camera);
      if (V.z > 1 || Math.abs(V.x) > 0.4 || Math.abs(V.y) > 0.4) continue;
      const s = Math.hypot(V.x, V.y) + dist / 2000;
      if (!best || s < best.s) best = { o, s, c, dist };
    }
    if (!best) return null;
    target = best.o; lostT = 0; losT = 0; vis = 1; last.ok = false; tv.x = tv.z = 0;
    const c = best.c, hd = Math.hypot(c.x - drone.pos.x, c.z - drone.pos.z);
    D = Math.max(4, Math.min(40, hd)); H = Math.max(2, Math.min(60, drone.pos.y - c.y)); side = 0;
    R0 = Math.max(5, Math.min(80, hd)); orbitV = 3;
    return target.label;
  }
  function cancel() { target = null; }
  function nextMode() { mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]; return NAMES[mode]; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

  /* a cada quadro: devolve as alavancas a usar e a inclinação da câmera, ou null (sem foco)
     ctx: { drone, ctl, dt, vH (velocidade do modo), los(a, b) -> 0..1 } */
  function control(ctx) {
    if (!target) return null;
    const d = ctx.drone, dt = ctx.dt, c = center(target);
    if (!c || c.y < -20) { target = null; return { lost: 'O alvo sumiu' }; }
    // velocidade do alvo (suavizada)
    if (last.ok && dt > 0) { const k = Math.min(1, dt * 3); tv.x += ((c.x - last.x) / dt - tv.x) * k; tv.z += ((c.z - last.z) / dt - tv.z) * k; }
    last.x = c.x; last.y = c.y; last.z = c.z; last.ok = true;
    // visada: alvo escondido por muito tempo = perde o foco
    losT -= dt;
    if (losT <= 0 && ctx.los) { losT = 0.3; vis = ctx.los({ x: d.pos.x, y: d.pos.y + 0.1, z: d.pos.z }, { x: c.x, y: c.y + 0.3, z: c.z }); }
    lostT = vis < 0.35 ? lostT + dt : 0;
    const dx = c.x - d.pos.x, dz = c.z - d.pos.z, hd = Math.hypot(dx, dz), dy = c.y - d.pos.y;
    if (lostT > 1.5 || hd > 250) { target = null; return { lost: lostT > 1.5 ? 'Perdeu o alvo de vista: foco cancelado' : 'Alvo longe demais: foco cancelado' }; }
    const s = ctx.ctl, out = { thr: s.thr, yaw: s.yaw, pitch: s.pitch, roll: s.roll };
    const wantH = Math.atan2(dx, -dz);
    out.yaw = clamp(angDiff(wantH, d.heading) * 1.6, -1, 1);
    const gimbal = clamp(Math.atan2(dy, Math.max(0.5, hd)), -Math.PI / 2, 20 * Math.PI / 180);
    if (mode === 'spot') return { ctl: out, gimbal };
    const fx = Math.sin(d.heading), fz = -Math.cos(d.heading), rx = Math.cos(d.heading), rz = Math.sin(d.heading);
    let vx, vz, vy;
    if (mode === 'track') {
      D = clamp(D - s.pitch * 6 * dt, 3, 60); H = clamp(H + s.thr * 3 * dt, 1.5, 80); side += s.roll * 1.2 * dt;
      const sp = Math.hypot(tv.x, tv.z);
      let bx, bz; // de onde olhar: atrás do alvo andando, ou mantendo o lado de agora se ele estiver parado
      if (sp > 0.6) { bx = -tv.x / sp; bz = -tv.z / sp; } else { bx = -dx / (hd || 1); bz = -dz / (hd || 1); }
      const cs = Math.cos(side), sn = Math.sin(side), ox = bx * cs - bz * sn, oz = bx * sn + bz * cs;
      const px = c.x + ox * D, pz = c.z + oz * D;
      vx = (px - d.pos.x) * 0.9 + tv.x; vz = (pz - d.pos.z) * 0.9 + tv.z;
      vy = (c.y + H - d.pos.y) * 0.8;
    } else { // POI
      orbitV = clamp(orbitV + s.roll * 4 * dt, -12, 12); R0 = clamp(R0 - s.pitch * 6 * dt, 4, 120);
      const ux = -dx / (hd || 1), uz = -dz / (hd || 1);              // do alvo para o drone
      vx = -uz * orbitV + ux * (R0 - hd) * 0.8 + tv.x; vz = ux * orbitV + uz * (R0 - hd) * 0.8 + tv.z;
      vy = s.thr * 3;
    }
    const vH = Math.max(1, ctx.vH), vl = Math.hypot(vx, vz);
    if (vl > vH) { vx *= vH / vl; vz *= vH / vl; }
    out.pitch = clamp((vx * fx + vz * fz) / vH, -1, 1);
    out.roll = clamp((vx * rx + vz * rz) / vH, -1, 1);
    out.thr = clamp(vy / 3, -1, 1);
    return { ctl: out, gimbal };
  }
  function screenBox(camera, w, h) {
    if (!target) return null;
    const c = center(target); if (!c) return null;
    V.set(c.x, c.y, c.z).project(camera);
    if (V.z > 1) return null;
    return { x: (V.x + 1) / 2 * w, y: (1 - V.y) / 2 * h };
  }

  window.Focus = { pick, cancel, nextMode, control, screenBox, active: () => !!target, mode: () => mode, modeName: () => NAMES[mode], label: () => (target ? target.label : '') };
})();
