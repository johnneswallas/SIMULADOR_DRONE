/* Missões dos drones de trabalho:
   - Pulverização (Agras): cobrir o talhão de soja com o produto. Conta só o que cai no talhão com o drone
     de 1,5 a 6 m acima da planta e a menos de 8 m/s (mais alto deriva, mais rápido não molha direito).
     Fora do talhão é desperdício. O tanque acaba antes: pouse na base e desligue os motores para encher.
   - Inspeção (Matrice 350): fotografar de perto os pontos marcados na linha de alta tensão (isoladores e
     topo das torres), de 4 a 12 m, com o ponto no meio da foto, sem encostar em nada. */
(function () {
  'use strict';
  const FIELD = { x0: 50, x1: 136, z0: 432, z1: 530, crop: 0.42 };     // talhão de soja da fazenda nova
  const CELL = 4, NXC = Math.round((FIELD.x1 - FIELD.x0) / CELL), NZC = Math.round((FIELD.z1 - FIELD.z0) / CELL);
  const SWATH = 4.5;                                                       // meia largura da faixa (9 m)
  const SPRAY_BASE = { x: 45, z: 428, heading: Math.PI };                  // corredor entre o milho e a soja
  const INSP_BASE = { x: 122, z: -268, heading: Math.PI };
  const POINTS = [
    [75, 21.6, -293.6, 'Isolador oeste da torre 2'], [75, 21.6, -280.4, 'Isolador leste da torre 2'], [75, 31.2, -287, 'Topo da torre 2'],
    [170, 26.6, -292.1, 'Isolador de cima da torre 3'], [170, 26.6, -281.9, 'Isolador de cima (outro lado) da torre 3'], [170, 31.2, -287, 'Topo da torre 3'],
  ].map(([x, y, z, label]) => ({ x, y, z, label }));
  const FOV = 55 * Math.PI / 180;

  let type = null, world = null, scene = null;
  let cov = null, nCov = 0, waste = 0, used = 0, time = 0, running = false, done = false, hits = 0;
  let pIdx = 0, shots = [], msgQ = null;
  let tex = null, plane = null, marker = null, base = null;

  function init(sc, w) {
    scene = sc; world = w;
    // camada de cobertura sobre o talhão (cada célula fica azul quando recebe produto)
    const data = new Uint8Array(NXC * NZC * 4);
    tex = new THREE.DataTexture(data, NXC, NZC, THREE.RGBAFormat); tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
    plane = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2; plane.position.set((FIELD.x0 + FIELD.x1) / 2, FIELD.crop + 0.08, (FIELD.z0 + FIELD.z1) / 2);
    plane.visible = false; scene.add(plane);
    // borda do talhão
    const pts = [[FIELD.x0, FIELD.z0], [FIELD.x1, FIELD.z0], [FIELD.x1, FIELD.z1], [FIELD.x0, FIELD.z1], [FIELD.x0, FIELD.z0]].map(([x, z]) => new THREE.Vector3(x, FIELD.crop + 0.3, z));
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2ee86b }));
    plane.userData.edge = edge; edge.visible = false; scene.add(edge);
    // ponto de inspeção (esfera laranja que pisca) e base (círculo)
    marker = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.85, depthWrite: false }));
    marker.visible = false; scene.add(marker);
    base = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 40), new THREE.MeshBasicMaterial({ color: 0x4df0ff, side: THREE.DoubleSide }));
    base.rotation.x = -Math.PI / 2; base.visible = false; scene.add(base);
  }

  function start(t) {
    type = t; time = 0; running = false; done = false; hits = 0; msgQ = null;
    if (!plane) return;
    plane.visible = plane.userData.edge.visible = type === 'spray';
    marker.visible = type === 'inspect';
    base.visible = type === 'spray';
    if (type === 'spray') {
      cov = new Uint8Array(NXC * NZC); nCov = 0; waste = 0; used = 0;
      tex.image.data.fill(0); tex.needsUpdate = true;
      base.position.set(SPRAY_BASE.x, 0.05, SPRAY_BASE.z);
      msgQ = { msg: 'Pulverize o talhão de soja (borda verde) de 1,5 a 6 m acima da planta e abaixo de 8 m/s. Botão FOTO liga o spray. Tanque vazio: pouse no círculo azul e desligue os motores.', big: true };
    } else if (type === 'inspect') {
      pIdx = 0; shots = [];
      placeMarker();
      msgQ = { msg: 'Fotografe de perto (4 a 12 m) cada ponto laranja da linha de alta tensão, com ele no meio da foto (botão FOTO). Não encoste nos fios.', big: true };
    }
  }
  function placeMarker() { const p = POINTS[pIdx]; if (p) { marker.position.set(p.x, p.y, p.z); marker.visible = true; } else marker.visible = false; }
  function startPos() { const b = type === 'spray' ? SPRAY_BASE : INSP_BASE; return { x: b.x, y: 0, z: b.z, heading: b.heading }; }

  /* ---- pulverização: marca as células debaixo da faixa ---- */
  function sprayStep(dt, d) {
    if (!d.spray || !(d.load > 0) || d.state === 'crashed' || d.state === 'off') return;
    const flow = (Sim.MODELS.agras.flow || 16) / 60 * dt;            // litros neste passo
    used += flow;
    const agl = d.pos.y - FIELD.crop, spd = Math.hypot(d.vel.x, d.vel.z);
    const inField = d.pos.x > FIELD.x0 - SWATH && d.pos.x < FIELD.x1 + SWATH && d.pos.z > FIELD.z0 - SWATH && d.pos.z < FIELD.z1 + SWATH;
    if (!inField || agl > 6 || agl < 1.0) { waste += flow; return; }   // fora, alto (deriva) ou rente (encharca)
    if (spd > 8) { waste += flow * 0.6; return; }
    let inside = 0, total = 0;
    const i0 = Math.floor((d.pos.x - SWATH - FIELD.x0) / CELL), i1 = Math.floor((d.pos.x + SWATH - FIELD.x0) / CELL);
    const j0 = Math.floor((d.pos.z - SWATH - FIELD.z0) / CELL), j1 = Math.floor((d.pos.z + SWATH - FIELD.z0) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cx = FIELD.x0 + (i + 0.5) * CELL, cz = FIELD.z0 + (j + 0.5) * CELL;
      if (Math.hypot(cx - d.pos.x, cz - d.pos.z) > SWATH) continue;
      total++;
      if (i < 0 || j < 0 || i >= NXC || j >= NZC) continue;
      inside++;
      const k = i + j * NXC;
      if (cov[k] < 255) {
        if (cov[k] === 0) { nCov++; }
        cov[k] = Math.min(255, cov[k] + 40);
        const D = tex.image.data, q = ((NZC - 1 - j) * NXC + i) * 4, c = cov[k];
        D[q] = c > 160 ? 40 : 60; D[q + 1] = c > 160 ? 90 : 150; D[q + 2] = 230; D[q + 3] = 110;
        tex.needsUpdate = true;
      }
    }
    if (total) waste += flow * (1 - inside / total);
  }
  const coverage = () => (cov ? nCov / (NXC * NZC) : 0);

  function step(dt, d) {
    if (done) return null;
    if (msgQ) { const m = msgQ; msgQ = null; return m; }
    if (!running && d.airborne) running = true;
    if (running && d.state !== 'crashed') time += dt;
    if (type === 'spray') {
      sprayStep(dt, d);
      if (coverage() >= 0.95) {
        done = true;
        const nota = grade(100 * coverage() - waste * 4 - hits * 5 - Math.max(0, time - 300) / 10);
        return { msg: 'Talhão pulverizado! Cobertura ' + Math.round(coverage() * 100) + '% · desperdício ' + n1(waste) + ' L · ' + fmt(time) + ' · nota ' + nota, big: true };
      }
    }
    if (type === 'inspect') marker.material.opacity = 0.5 + 0.4 * Math.sin(time * 5);
    return null;
  }
  function onEvent(e) {
    if (done) return null;
    if (e.type === 'collision' || e.type === 'crash') { hits++; if (type === 'inspect' && /fio|torre/.test(e.msg || '')) return { msg: 'Encostou na linha! Na vida real isso derruba o drone e pode cortar a energia.', warn: true }; }
    return null;
  }

  /* ---- inspeção: avalia a foto ---- */
  function project(d, gimbal, aspect, T, zoom) {
    const h = d.heading, p = gimbal;
    const cx = d.pos.x + Math.sin(h) * 0.2, cy = d.pos.y + 0.28, cz = d.pos.z - Math.cos(h) * 0.2;
    const fx = Math.sin(h) * Math.cos(p), fy = Math.sin(p), fz = -Math.cos(h) * Math.cos(p);
    const rx = Math.cos(h), rz = Math.sin(h);
    const ux = -fy * rz, uy = rz * fx - rx * fz, uz = fy * rx;
    const qx = T.x - cx, qy = T.y - cy, qz = T.z - cz;
    const z = qx * fx + qy * fy + qz * fz, x = qx * rx + qz * rz, y = qx * ux + qy * uy + qz * uz;
    const t = Math.tan(FOV / 2) / (zoom || 1);
    return { z, nx: z > 0.1 ? x / (z * t * aspect) : 9, ny: z > 0.1 ? y / (z * t) : 9, dist: Math.hypot(qx, qy, qz) };
  }
  function photo(ctx) {
    if (type !== 'inspect' || done) return null;
    const p = POINTS[pIdx];
    if (!p) return null;
    const zm = ctx.zoom || 1, pr = project(ctx.drone, ctx.gimbal, ctx.aspect, p, zm), eff = pr.dist / zm; // com zoom, vale a distância "aparente"
    if (pr.z <= 0.1 || Math.abs(pr.nx) > 1 || Math.abs(pr.ny) > 1) return { msg: 'O ponto não aparece na foto: aponte a câmera para a esfera laranja', warn: true };
    if (eff > 12) return { msg: 'Longe demais (' + n1(pr.dist) + ' m' + (zm > 1.05 ? ' com zoom ' + n1(zm) + 'x' : '') + '): chegue mais perto ou use mais zoom', warn: true };
    if (pr.dist < 4) return { msg: 'Perto demais (' + n1(pr.dist) + ' m): o campo elétrico e o vento perto dos fios são perigosos. Fique a 4 m ou mais', warn: true };
    const off = Math.max(Math.abs(pr.nx), Math.abs(pr.ny));
    if (off > 0.45) return { msg: 'Ponto fora do centro da foto: centralize e fotografe de novo', warn: true };
    const q = Math.round(100 - off * 60 - Math.abs(Math.max(eff, 4) - 6) * 3);
    shots.push(q); pIdx++; placeMarker();
    if (pIdx >= POINTS.length) {
      done = true;
      const avg = shots.reduce((a, b) => a + b, 0) / shots.length;
      return { msg: 'Inspeção completa! ' + POINTS.length + ' fotos, qualidade média ' + Math.round(avg) + ' · ' + fmt(time) + (hits ? ' · ' + hits + ' batida(s)' : '') + ' · nota ' + grade(avg - hits * 8), big: true };
    }
    return { msg: '✓ ' + p.label + ' (qualidade ' + q + ') → próximo: ' + POINTS[pIdx].label };
  }

  function target() {
    if (done) return null;
    if (type === 'inspect') { const p = POINTS[pIdx]; return p ? { x: p.x, y: p.y, z: p.z, label: p.label } : null; }
    if (type === 'spray') return { x: (FIELD.x0 + FIELD.x1) / 2, y: 3, z: (FIELD.z0 + FIELD.z1) / 2, label: 'Talhão de soja' };
    return null;
  }
  function panel(d) {
    if (type === 'spray') {
      const tank = d && d.load != null ? Math.round(d.load) + ' L' : '';
      return 'Cobertura <b>' + Math.round(coverage() * 100) + '%</b> (meta 95%) · Desperdício <b>' + n1(waste) + ' L</b> · Tanque <b>' + tank + '</b> · Tempo <b>' + fmt(time) + '</b>' + (done ? ' · <b>FIM</b>' : '');
    }
    if (type === 'inspect') return 'Pontos <b>' + Math.min(pIdx, POINTS.length) + '/' + POINTS.length + '</b> · Tempo <b>' + fmt(time) + '</b> · Batidas <b>' + hits + '</b>' + (done ? ' · <b>COMPLETO</b>' : '');
    return '';
  }
  function stop() { if (plane) { plane.visible = plane.userData.edge.visible = false; marker.visible = false; base.visible = false; } type = null; }

  const n1 = (v) => v.toFixed(1).replace('.', ',');
  const fmt = (t) => { const m = Math.floor(t / 60), s = Math.floor(t - m * 60); return m + ':' + (s < 10 ? '0' : '') + s; };
  const grade = (v) => (v >= 90 ? 'A' : v >= 75 ? 'B' : v >= 60 ? 'C' : 'D');

  window.Missions = { init, start, stop, startPos, step, onEvent, photo, target, panel, coverage, FIELD, POINTS, MODEL: { spray: 'agras', inspect: 'm350' } };
})();
