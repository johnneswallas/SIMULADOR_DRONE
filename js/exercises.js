/* Exercícios: voo livre, argolas, pouso de precisão, campo de treinamento (checkpoints) e contra o relógio. */
(function () {
  'use strict';
  const bk = (k) => (window.Profiles ? Profiles.key(k) : k); // recorde de cada piloto

  const C_NOW = 0x2ee86b, C_NEXT = 0xff9f1c;
  const NAMES = { free: 'Voo livre', rings: 'Percurso de argolas', landing: 'Pouso de precisão', course: 'Campo de treinamento', timed: 'Contra o relógio', film: 'Filmagem no parque', inside: 'Por dentro dos prédios', spray: 'Pulverização (Agras)', inspect: 'Inspeção da linha (Matrice 350)',
    recon: 'Reconhecimento (Mavic 3)', strike: 'Ataque aos caminhões (granadas)', armor: 'FPV contra tanques', infil: 'Infiltração no bunker (Avata)' };
  const isMission = () => !!(window.Missions && Missions.MODEL[type]);
  let lastD = null;
  // pontos espalhados pelo mapa para o contra o relógio
  const BEACONS = [
    [0, 10, -30, 'Campo da base'], [130, 14, -130, 'Praça do chafariz'], [85, 9, -175, 'Rua do centro'], [70, 21, -100, 'Heliponto'],
    [145, 12, 117, 'Bairro'], [190, 9, 160, 'Rua do bairro'], [400, 33, -64, 'Torre da igreja'], [400, 9, -34.5, 'Coreto'],
    [312, 32, -123, "Caixa d'água"], [320, 5, 5, 'Campo de futebol'], [380, 6, -115, 'Rua da cidadezinha'], [215, 30, -340, 'Chaminés'],
    [108, 6, -410, 'Entre os contêineres'], [212, 20, -430, 'Tanques'], [40, 12, -287, 'Por baixo da alta tensão'],
    [-106, 16, 78, 'Celeiro'], [-178, 6, 95, 'Pasto'], [-200, 8, 170, 'Milharal'], [-240, 10, -240, 'Campo de treino'],
    [-122, 28, -40, 'Torre'], [-60, 4.5, -55, 'Por baixo da rede elétrica'],
  ].map(([x, y, z, label]) => ({ type: 'sphere', x, y, z, r: 4, label }));

  let type = 'free', world = null;
  let idx = 0, time = 0, running = false, done = false, hits = 0, results = [], penalty = 0, hoverT = 0;
  let bank = 0, score = 0, cur = null;
  let hlNow = null, hlNext = null, beacon = null;

  const fmtTime = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1).replace('.', ','); };
  const n1 = (v) => v.toFixed(1).replace('.', ',');

  /* ---------- realce do próximo objetivo ---------- */
  function makeHighlight(scene, color, op) {
    const line = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false });
    const fill = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op * 0.2, depthWrite: false, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const gate = new THREE.Group();
    for (let k = 0; k < 4; k++) gate.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), line));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 8, 48), line);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), fill);
    const sphereW = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 48), line); sphereW.rotation.x = Math.PI / 2;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), fill);
    const pad = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), line); pad.rotation.x = -Math.PI / 2;
    [gate, ring, sphere, sphereW, cube, pad].forEach((o) => { o.visible = false; g.add(o); });
    g.visible = false;
    scene.add(g);
    return { g, gate, ring, sphere, sphereW, cube, pad, fill };
  }
  function showHighlight(h, cp) {
    if (!cp) { h.g.visible = false; return; }
    h.g.visible = true;
    [h.gate, h.ring, h.sphere, h.sphereW, h.cube, h.pad].forEach((o) => { o.visible = false; });
    h.g.position.set(cp.x, cp.y, cp.z);
    h.g.rotation.set(0, -(cp.heading || 0), 0);
    if (cp.type === 'gate') {
      const t = 0.09, w = cp.w + 0.1, hh = cp.h + 0.1;
      const c = h.gate.children;
      c[0].scale.set(w, t, t); c[0].position.set(0, hh / 2, 0);
      c[1].scale.set(w, t, t); c[1].position.set(0, -hh / 2, 0);
      c[2].scale.set(t, hh, t); c[2].position.set(-w / 2, 0, 0);
      c[3].scale.set(t, hh, t); c[3].position.set(w / 2, 0, 0);
      h.gate.visible = true;
    } else if (cp.type === 'ring') { h.ring.scale.setScalar(cp.R - 0.05); h.ring.visible = true; }
    else if (cp.type === 'sphere') { h.sphere.scale.setScalar(cp.r); h.sphereW.scale.setScalar(cp.r); h.sphere.visible = h.sphereW.visible = true; }
    else if (cp.type === 'hover') { h.cube.scale.setScalar(cp.s * 2); h.cube.visible = true; }
    else if (cp.type === 'land') { h.pad.scale.setScalar(cp.r); h.g.position.y = cp.y + 0.05; h.pad.visible = true; }
  }

  function init(scene, w) {
    world = w;
    hlNow = makeHighlight(scene, C_NOW, 0.95);
    hlNext = makeHighlight(scene, C_NEXT, 0.5);
    beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 120, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x4df0ff, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beacon.visible = false;
    scene.add(beacon);
    if (window.Missions) Missions.init(scene, w);
  }

  let insideCourse = null;
  function start(t) {
    type = t;
    if (t === 'inside' && !insideCourse) insideCourse = Hollow.course(world.home.x, world.home.z);
    idx = 0; time = 0; running = false; done = false; hits = 0; results = []; penalty = 0; hoverT = 0;
    world.rings.forEach((r) => { r.mesh.visible = false; });
    world.pads.forEach((p) => { p.mesh.visible = false; });
    if (type === 'timed') {
      bank = 45; score = 0;
      const near = BEACONS.filter((b) => { const d = Math.hypot(b.x, b.z); return d > 50 && d < 230; });
      cur = near[Math.floor(Math.random() * near.length)];
    } else cur = null;
    if (type === 'film') Filming.start(world);
    if (window.Missions) { if (isMission()) Missions.start(type); else Missions.stop(); }
    paint();
  }
  function startPos() {
    if (type === 'inside' && insideCourse) { const c = insideCourse[0], h = world.home; return { x: h.x, y: h.y, z: h.z, heading: Math.atan2(c.x - h.x, -(c.z - h.z)) }; } // na base, virado para o 1º
    return type === 'course' ? world.training.start : type === 'film' ? Filming.startPos(world) : isMission() ? Missions.startPos() : null;
  }
  const course = () => (type === 'inside' ? insideCourse : world.training.course);
  const isCourse = () => type === 'course' || type === 'inside';
  const bestKey = () => (type === 'inside' ? 'best.inside' : 'best.course');

  function paint() {
    if (type === 'rings') {
      world.rings.forEach((r, i) => {
        r.mesh.visible = i >= idx;
        r.mesh.material.color.setHex(i === idx ? C_NOW : C_NEXT);
        r.mesh.material.emissive.setHex(i === idx ? 0x1f9c48 : 0x5a3300); // brilham também à noite
      });
    } else if (type === 'landing') {
      world.pads.forEach((p, i) => { p.mesh.visible = i === idx; });
    }
    const now = isCourse() ? course()[idx] : type === 'timed' ? cur : null;
    const next = isCourse() ? course()[idx + 1] : null;
    if (hlNow) { showHighlight(hlNow, done ? null : now); showHighlight(hlNext, done ? null : next); }
    if (beacon) {
      beacon.visible = type === 'timed' && !done && !!cur;
      if (cur) beacon.position.set(cur.x, cur.y + 60, cur.z);
    }
  }

  function obstacles() { return type === 'rings' ? world.rings.filter((r, i) => i >= idx) : []; }

  // atravessou o plano do portão/argola no sentido certo e dentro da abertura?
  function crossed(cp, prev, pos) {
    const nx = Math.sin(cp.heading), nz = -Math.cos(cp.heading);
    const s0 = (prev.x - cp.x) * nx + (prev.z - cp.z) * nz;
    const s1 = (pos.x - cp.x) * nx + (pos.z - cp.z) * nz;
    if (!(s0 < 0 && s1 >= 0)) return false;
    const k = s0 / (s0 - s1);
    const px = prev.x + (pos.x - prev.x) * k, py = prev.y + (pos.y - prev.y) * k + Sim.BODY_H, pz = prev.z + (pos.z - prev.z) * k;
    const lat = (px - cp.x) * Math.cos(cp.heading) + (pz - cp.z) * Math.sin(cp.heading);
    if (cp.type === 'ring') return Math.hypot(lat, py - cp.y) < cp.R - 0.05;
    return Math.abs(lat) <= cp.w / 2 && Math.abs(py - cp.y) <= cp.h / 2;
  }
  function passCourse() {
    const cp = course()[idx];
    idx++;
    paint();
    if (idx >= course().length) {
      done = true;
      const total = time + penalty;
      const best = Store.get(bk(bestKey()), null);
      const rec = best == null || total < best;
      if (rec) Store.set(bk(bestKey()), total);
      paint();
      return { msg: 'Percurso completo! ' + fmtTime(total) + (penalty ? ' (com ' + penalty + ' s de batidas)' : '') + (rec ? ' · RECORDE!' : ''), big: true };
    }
    return { msg: '✓ ' + cp.label + ' (' + idx + '/' + course().length + ')' };
  }

  // a cada passo da física
  function step(dt, d, prev) {
    lastD = d;
    if (isMission()) return Missions.step(dt, d);
    if (type === 'free' || done) return null;
    if (!running && d.airborne) running = true;
    if (running && d.state !== 'crashed') time += dt;
    const c = { x: d.pos.x, y: d.pos.y + Sim.BODY_H, z: d.pos.z };
    if (type === 'rings') {
      const r = world.rings[idx];
      if (r && crossed({ x: r.x, y: r.y, z: r.z, heading: r.heading, R: r.R, type: 'ring' }, prev, d.pos)) {
        idx++; paint();
        if (idx >= world.rings.length) {
          done = true;
          const best = Store.get(bk('best.rings'), null), rec = best == null || time < best;
          if (rec) Store.set(bk('best.rings'), time);
          return { msg: 'Percurso completo em ' + fmtTime(time) + (hits ? ' · ' + hits + ' batida(s)' : '') + (rec ? ' · RECORDE!' : ''), big: true };
        }
        return { msg: 'Argola ' + idx + ' de ' + world.rings.length };
      }
    } else if (isCourse()) {
      const cp = course()[idx];
      if (!cp || d.state === 'crashed') return null;
      if ((cp.type === 'gate' || cp.type === 'ring') && crossed(cp, prev, d.pos)) return passCourse();
      if (cp.type === 'sphere' && Math.hypot(c.x - cp.x, c.y - cp.y, c.z - cp.z) < cp.r) return passCourse();
      if (cp.type === 'hover') {
        const inside = Math.abs(c.x - cp.x) < cp.s && Math.abs(c.y - cp.y) < cp.s && Math.abs(c.z - cp.z) < cp.s;
        hoverT = inside ? hoverT + dt : 0;
        if (hoverT >= cp.secs) { hoverT = 0; return passCourse(); }
      }
    } else if (type === 'timed') {
      if (running && d.state !== 'crashed') {
        bank -= dt;
        if (bank <= 0) {
          bank = 0; done = true; paint();
          const best = Store.get(bk('best.timed'), 0), rec = score > best;
          if (rec) Store.set(bk('best.timed'), score);
          return { msg: 'Tempo esgotado! ' + score + ' checkpoint(s)' + (rec ? ' · RECORDE!' : ''), big: true };
        }
      }
      if (cur && Math.hypot(c.x - cur.x, c.y - cur.y, c.z - cur.z) < cur.r) {
        score++;
        const from = cur;
        let cand = BEACONS.filter((b) => b !== from && (() => { const dd = Math.hypot(b.x - from.x, b.z - from.z); return dd > 90 && dd < 330; })());
        if (!cand.length) cand = BEACONS.filter((b) => b !== from);
        cur = cand[Math.floor(Math.random() * cand.length)];
        const bonus = Math.round(Math.hypot(cur.x - from.x, cur.y - from.y, cur.z - from.z) / 8 + 4);
        bank += bonus;
        paint();
        return { msg: '✓ ' + from.label + ' · +' + bonus + ' s → ' + cur.label };
      }
    }
    return null;
  }

  // eventos da física (pousos, batidas)
  function onEvent(e, d) {
    if (isMission()) return Missions.onEvent(e, d);
    if (type === 'free' || done) return null;
    if (e.type === 'collision' || e.type === 'crash') { hits++; if (isCourse()) penalty += 3; }
    if (type === 'landing' && e.type === 'landed' && d.state !== 'crashed') {
      const p = world.pads[idx];
      const dist = Math.hypot(d.pos.x - p.x, d.pos.z - p.z);
      if (dist <= p.r && Math.abs(d.pos.y - p.y) < 0.4) {
        results.push(dist);
        idx++;
        paint();
        const txt = 'Alvo ' + p.label + ': ' + dist.toFixed(2).replace('.', ',') + ' m do centro';
        if (idx >= world.pads.length) {
          done = true;
          const avg = results.reduce((a, b) => a + b, 0) / results.length;
          return { msg: 'Fim! Média ' + avg.toFixed(2).replace('.', ',') + ' m do centro em ' + fmtTime(time), big: true };
        }
        return { msg: txt + ' — decole para o próximo' };
      }
      return { msg: 'Pousou fora do alvo ' + p.label, warn: true };
    }
    if (isCourse() && e.type === 'landed' && d.state !== 'crashed') {
      const cp = course()[idx];
      if (cp && cp.type === 'land' && Math.hypot(d.pos.x - cp.x, d.pos.z - cp.z) <= cp.r && Math.abs(d.pos.y - cp.y) < 0.4) return passCourse();
    }
    return null;
  }

  function target() {
    if (type === 'film') return Filming.target();
    if (isMission()) return Missions.target();
    if (done) return null;
    if (type === 'rings') { const r = world.rings[idx]; return r ? { x: r.x, y: r.y, z: r.z, label: 'Argola ' + (idx + 1) } : null; }
    if (type === 'landing') { const p = world.pads[idx]; return p ? { x: p.x, y: p.y + 0.2, z: p.z, label: 'Alvo ' + p.label } : null; }
    if (isCourse()) { const cp = course()[idx]; return cp ? { x: cp.x, y: cp.y, z: cp.z, label: (idx + 1) + '. ' + cp.label } : null; }
    if (type === 'timed') return cur ? { x: cur.x, y: cur.y, z: cur.z, label: cur.label } : null;
    return null;
  }

  function panel() {
    if (type === 'film') return Filming.panel();
    if (isMission()) return Missions.panel(lastD);
    if (type === 'rings') {
      const best = Store.get(bk('best.rings'), null);
      return 'Argolas <b>' + Math.min(idx, world.rings.length) + '/' + world.rings.length + '</b> · Tempo <b>' + fmtTime(time) + '</b>' +
        ' · Batidas <b>' + hits + '</b>' + (best != null ? ' · Recorde ' + fmtTime(best) : '') + (done ? ' · <b>COMPLETO</b>' : '');
    }
    if (type === 'landing') {
      const last = results.length ? ' · Último ' + results[results.length - 1].toFixed(2).replace('.', ',') + ' m' : '';
      return 'Alvos <b>' + Math.min(idx, world.pads.length) + '/' + world.pads.length + '</b> · Tempo <b>' + fmtTime(time) + '</b>' + last + (done ? ' · <b>FIM</b>' : '');
    }
    if (isCourse()) {
      const best = Store.get(bk(bestKey()), null), cp = course()[idx];
      const hov = cp && cp.type === 'hover' && hoverT > 0 ? ' · Parado <b>' + n1(hoverT) + '/' + cp.secs + ' s</b>' : '';
      return 'Checkpoint <b>' + Math.min(idx, course().length) + '/' + course().length + '</b> · Tempo <b>' + fmtTime(time + penalty) + '</b>' +
        (penalty ? ' (+' + penalty + ' s)' : '') + hov + (best != null ? ' · Recorde ' + fmtTime(best) : '') + (done ? ' · <b>COMPLETO</b>' : '');
    }
    if (type === 'timed') {
      const best = Store.get(bk('best.timed'), 0);
      return 'Tempo <b style="color:' + (bank < 10 ? '#ff6b6b' : '#fff') + '">' + n1(bank) + ' s</b> · Checkpoints <b>' + score + '</b>' + (best ? ' · Recorde ' + best : '') + (done ? ' · <b>FIM</b>' : '');
    }
    return '';
  }

  // brilho pulsando
  function animate(t) {
    if (!hlNow) return;
    hlNow.fill.opacity = 0.12 + 0.08 * Math.sin(t * 4);
  }

  window.Exercises = { init, start, startPos, step, onEvent, target, panel, obstacles, animate, type: () => type, name: () => NAMES[type] };
})();
