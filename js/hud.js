/* Telas de voo: telemetria, radar, alavancas, avisos e marcadores. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = {
    state: $('hState'), mode: $('hMode'), view: $('hView'), wind: $('hWind'), warn: $('warn'), toast: $('toast'),
    alt: $('tAlt'), dist: $('tDist'), hs: $('tHs'), vs: $('tVs'), exercise: $('exercise'), nopad: $('nopad'),
    hold: $('holdbar'), holdText: $('holdText'), holdFill: $('holdFill'),
    mT: $('mTarget'), aT: $('aTarget'), mD: $('mDrone'), crash: $('crash'), crashWhy: $('crashWhy'),
    radar: $('radar'), sticks: $('sticks'), gimbal: $('gimbal'),
    gps: $('hGps'), sig: $('hSig'), vid: $('vidmsg'), batt: $('hBatt'),
  };
  const sigBars = el.sig.querySelectorAll('.bars b');
  const rg = el.radar.getContext('2d'), sg = el.sticks.getContext('2d'), gg = el.gimbal.getContext('2d');
  const num = (v, n) => v.toFixed(n).replace('.', ',');
  const DIRS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];

  let toastTimer = 0;
  function toast(msg, secs) {
    el.toast.textContent = msg;
    el.toast.style.opacity = 1;
    toastTimer = secs || 2.5;
  }

  const STATE_TXT = { off: 'No solo · motores desligados', idle: 'No solo · motores ligados', flying: 'Voando', takeoff: 'Decolando', landing: 'Pousando', rth: 'Voltando para casa', crashed: 'CAIU' };
  const VIEW_TXT = { fpv: 'Câmera do drone', pilot: 'Visão do piloto', chase: 'Atrás do drone' };
  const STICK_LABELS = {
    1: ['Frente/trás · Girar', 'Subir/descer · Lados'],
    2: ['Subir/descer · Girar', 'Frente/trás · Lados'],
    3: ['Frente/trás · Lados', 'Subir/descer · Girar'],
  };

  let radarRange = 60;
  const V = new THREE.Vector3();

  /*
    s: { drone, view, wind (vetor no drone), windMean, capacity, input, settings, world, camera, target, gimbal, dt, hold }
  */
  function update(s) {
    const d = s.drone;
    // topo
    el.state.textContent = STATE_TXT[d.state] || d.state;
    el.state.className = 'chip' + (d.state === 'crashed' ? ' bad' : '');
    const NAVT = { gps: 'GPS', vision: 'VISÃO', atti: 'ATTI' };
    el.mode.textContent = NAVT[d.nav] + ' · ' + Sim.MODES[d.mode].name;
    el.mode.className = 'chip ' + (d.nav || 'gps');
    // satélites e sinal do controle (como no topo do app da DJI)
    const nv = s.nav;
    el.gps.textContent = 'GPS ' + nv.sats;
    el.gps.className = 'chip ' + (nv.sats >= 12 ? 'ok' : nv.sats >= 7 ? 'warn' : 'badt');
    el.sig.className = 'chip ' + (nv.lost ? 'badt' : nv.bars >= 3 ? 'ok' : nv.bars === 2 ? 'warn' : 'badt');
    sigBars.forEach((b, i) => { b.className = i < nv.bars ? 'on' : ''; });
    if (s.battOn) {
      const left = Math.max(0, s.battLeft), mm = Math.floor(left / 60), ss = Math.floor(left % 60);
      el.batt.textContent = 'Bateria ' + Math.round(d.batt) + '% · ' + mm + ':' + (ss < 10 ? '0' : '') + ss;
      el.batt.className = 'chip ' + (d.batt > s.settings.battLow ? 'ok' : d.batt > 10 ? 'warn' : 'badt');
    }
    el.view.textContent = VIEW_TXT[s.view];
    const wsp = Math.hypot(s.wind.x, s.wind.z);
    const from = Math.atan2(-s.wind.x, s.wind.z); // de onde vem (rad, 0 = norte)
    const fromIdx = Math.round(((from / Sim.DEG + 360) % 360) / 45) % 8;
    const rel = Math.atan2(s.wind.x, -s.wind.z) - d.heading; // para onde sopra, relativo ao nariz
    el.wind.innerHTML = 'Vento ' + num(wsp, 1) + ' m/s de ' + DIRS[fromIdx] + ' <span style="display:inline-block;transform:rotate(' + (rel / Sim.DEG).toFixed(0) + 'deg)">↑</span>';

    // telemetria
    const agl = d.pos.y - d.home.y;
    el.alt.textContent = num(agl, 1) + ' m';
    el.dist.textContent = Math.hypot(d.pos.x - d.home.x, d.pos.z - d.home.z).toFixed(0) + ' m';
    el.hs.textContent = num(Math.hypot(d.vel.x, d.vel.z), 1) + ' m/s';
    el.vs.textContent = num(d.vel.y, 1) + ' m/s';

    // avisos
    const w = [];
    const air = d.state !== 'off' && d.state !== 'crashed';
    if (air) {
      // sinal do controle
      if (nv.lost) w.push(['SEM SINAL DO CONTROLE' + (d.failsafe ? '' : ' — o drone volta sozinho em instantes'), 'red']);
      else if (nv.bars <= 1) w.push(['Sinal muito fraco — suba ou volte para perto', 'red']);
      else if (nv.bars === 2) w.push(['Sinal fraco: a imagem pode travar', '']);
      // posicionamento
      if (!d.gps) w.push(['ATTI forçado (treino): o drone vai com o vento', '']);
      else if (d.nav === 'atti') w.push([nv.magBad ? 'Erro de bússola (ATTI): afaste-se do metal' : 'Sem GPS (ATTI): o drone vai com o vento', 'red']);
      else if (d.nav === 'vision') w.push(['Sem GPS: segurando pela câmera de baixo — não suba muito', '']);
      else if (nv.sats < 10) w.push(['GPS fraco (' + nv.sats + ' satélites): o drone pode oscilar', '']);
      if (s.battOn && d.batt <= 10) w.push(['BATERIA CRÍTICA: pousando — desvie dos obstáculos', 'red']);
      else if (s.battOn && d.batt <= s.settings.battLow) w.push(['Bateria baixa (' + Math.round(d.batt) + '%): volte para casa', '']);
      if (d.distLimited) w.push(['Limite de distância atingido (' + s.settings.maxDist + ' m)', '']);
      if (nv.magWarn && !nv.magBad) w.push([nv.roof ? 'Interferência na bússola (laje do prédio): suba antes de avançar' : 'Interferência magnética — voe com cuidado', '']);
      // vento (avisos parecidos com os do app da DJI)
      const sportHint = d.mode !== 'sport' && s.capSport > s.windMean * 1.05 ? ' — troque para Sport' : ' — desça, embaixo venta menos';
      if (d.t.sat > 1.5) w.push(['VENTO MUITO FORTE: o drone não segura a posição' + sportHint, 'red']);
      else if (s.windMean > s.capacity * 0.85) w.push(['Vento muito forte para este modo' + sportHint, 'red']);
      else if (s.windMean > s.capacity * 0.6) w.push(['Vento forte — voe com cuidado', '']);
      if (s.homeDist > 40 && s.homeSpd < 2) w.push(['Vento contra a volta: pode não conseguir voltar — desça e volte já', 'red']);
      else if (s.homeDist > 40 && s.homeSpd < 5) w.push(['Vento contra a volta para casa (≈' + num(Math.max(0, s.homeSpd), 1) + ' m/s em Sport)', '']);
    }
    if (d.altLimited) w.push(['Limite de altura atingido', '']);
    if (s.nearest != null && s.nearest < 2.5 && d.state !== 'crashed') w.push(['Obstáculo a ' + num(s.nearest, 1) + ' m', s.nearest < 1.2 ? 'red' : '']);
    w.sort((a, b) => (b[1] === 'red') - (a[1] === 'red'));
    el.warn.innerHTML = w.slice(0, 3).map((x) => '<div class="' + x[1] + '">' + x[0] + '</div>').join('');

    // imagem sem sinal (câmera do drone)
    const showVid = s.view === 'fpv' && nv.lost && d.state !== 'off';
    el.vid.style.display = showVid ? 'block' : 'none';
    if (showVid) {
      const t = 'SEM SINAL<small>' + (d.failsafe ? (d.state === 'rth' ? 'imagem parada · o drone está voltando para casa' : 'imagem parada · o drone está pousando sozinho') : 'imagem parada · o drone para e, em 3 s, ' + (d.nav === 'gps' ? 'volta sozinho' : 'pousa sozinho')) + '</small>';
      if (el.vid.innerHTML !== t) el.vid.innerHTML = t;
    }

    // exercício
    const ptxt = Exercises.panel();
    el.exercise.style.display = ptxt ? 'block' : 'none';
    if (ptxt) el.exercise.innerHTML = ptxt;
    el.nopad.style.display = s.input.connected ? 'none' : 'block';

    // segurar botão
    if (s.hold) {
      el.hold.style.display = 'block';
      el.holdText.textContent = s.hold.text;
      el.holdFill.style.width = Math.min(100, s.hold.p * 100) + '%';
    } else el.hold.style.display = 'none';

    // queda
    if (d.state === 'crashed') { el.crash.style.display = 'block'; el.crashWhy.textContent = s.crashWhy || ''; }
    else el.crash.style.display = 'none';

    // toast
    if (toastTimer > 0) { toastTimer -= s.dt; if (toastTimer <= 0) el.toast.style.opacity = 0; }

    markers(s);
    drawRadar(s);
    el.sticks.style.display = s.settings.showSticks ? 'block' : 'none';
    if (s.settings.showSticks) drawSticks(s);
    el.gimbal.style.display = s.view === 'fpv' ? 'block' : 'none';
    if (s.view === 'fpv') drawGimbal(s.gimbal);
  }

  function project(p, cam) {
    V.set(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = V.z > 0;
    V.applyMatrix4(cam.projectionMatrix);
    return { x: V.x, y: V.y, behind };
  }

  function markers(s) {
    const W = window.innerWidth, H = window.innerHeight;
    const cam = s.camera;
    // alvo do exercício
    const t = s.target;
    if (t) {
      const q = project(t, cam);
      const dist = Math.hypot(t.x - s.drone.pos.x, t.y - s.drone.pos.y, t.z - s.drone.pos.z);
      const label = t.label + ' · ' + dist.toFixed(0) + ' m';
      if (!q.behind && Math.abs(q.x) <= 0.95 && Math.abs(q.y) <= 0.95) {
        el.mT.style.display = 'block'; el.aT.style.display = 'none';
        el.mT.style.left = ((q.x + 1) / 2 * W) + 'px'; el.mT.style.top = ((1 - q.y) / 2 * H) + 'px';
        el.mT.lastChild.textContent = label;
      } else {
        el.mT.style.display = 'none'; el.aT.style.display = 'block';
        let x = q.x, y = q.y;
        if (q.behind) { x = -x; y = -y; if (Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3) y = -1; }
        const k = 0.85 / Math.max(Math.abs(x), Math.abs(y), 1e-6);
        x *= k; y *= k;
        const ang = Math.atan2(x * W, y * H);
        el.aT.style.left = ((x + 1) / 2 * W - 12) + 'px'; el.aT.style.top = ((1 - y) / 2 * H - 11) + 'px';
        el.aT.style.transform = 'rotate(' + ang + 'rad)';
        el.aT.title = label;
      }
    } else { el.mT.style.display = 'none'; el.aT.style.display = 'none'; }

    // drone na visão do piloto
    if (s.view === 'pilot' && s.settings.markDrone) {
      const p = s.drone.pos;
      const q = project({ x: p.x, y: p.y + 0.05, z: p.z }, cam);
      const dist = Math.hypot(p.x - s.world.pilot.x, p.y - s.world.pilot.y, p.z - s.world.pilot.z);
      if (!q.behind && dist > 12) {
        el.mD.style.display = 'block';
        el.mD.style.left = ((q.x + 1) / 2 * W) + 'px'; el.mD.style.top = ((1 - q.y) / 2 * H + 8) + 'px';
        el.mD.lastChild.textContent = dist.toFixed(0) + ' m';
      } else el.mD.style.display = 'none';
    } else el.mD.style.display = 'none';
  }

  function drawRadar(s) {
    const g = rg, S = 380, c = S / 2, R = c - 6;
    const d = s.drone, mi = s.world.mapItems;
    const want = Math.max(60, Math.min(500, Math.hypot(d.pos.x - d.home.x, d.pos.z - d.home.z) * 1.25));
    radarRange += (want - radarRange) * Math.min(1, s.dt * 1.5);
    const k = R / radarRange;
    const X = (x) => c + (x - d.pos.x) * k, Y = (z) => c + (z - d.pos.z) * k;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(c, c, R, 0, Math.PI * 2); g.fillStyle = 'rgba(10,14,18,.62)'; g.fill();
    g.clip();
    // áreas (plantações, praças), ruas e cercas
    for (const a of mi.areas) { g.fillStyle = a.color; g.fillRect(X(a.minX), Y(a.minZ), (a.maxX - a.minX) * k, (a.maxZ - a.minZ) * k); }
    for (const r of mi.roads) { g.fillStyle = r.dirt ? 'rgba(170,130,80,.55)' : 'rgba(150,150,150,.5)'; g.fillRect(X(r.minX), Y(r.minZ), Math.max(1.5, (r.maxX - r.minX) * k), Math.max(1.5, (r.maxZ - r.minZ) * k)); }
    g.strokeStyle = 'rgba(210,180,130,.8)'; g.lineWidth = 1.5;
    for (const f of mi.fences) g.strokeRect(X(f.x0), Y(f.z0), (f.x1 - f.x0) * k, (f.z1 - f.z0) * k);
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2;
    g.beginPath(); g.arc(c, c, R / 2, 0, Math.PI * 2); g.stroke();
    // prédios e casas
    g.fillStyle = 'rgba(225,220,205,.75)';
    for (const b of mi.boxes) g.fillRect(X(b.minX), Y(b.minZ), (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
    for (const o of mi.circles) { g.beginPath(); g.arc(X(o.x), Y(o.z), o.r * k, 0, Math.PI * 2); g.fill(); }
    // árvores
    if (radarRange < 220) {
      g.fillStyle = 'rgba(80,170,80,.7)';
      for (const t of mi.trees) {
        const x = X(t.x), y = Y(t.z);
        if (x < -10 || y < -10 || x > S + 10 || y > S + 10) continue;
        g.beginPath(); g.arc(x, y, Math.max(1.5, t.r * k), 0, Math.PI * 2); g.fill();
      }
    }
    // fios
    g.strokeStyle = 'rgba(255,200,80,.8)'; g.lineWidth = 2;
    for (const w of mi.segs) { g.beginPath(); g.moveTo(X(w.ax), Y(w.az)); g.lineTo(X(w.bx), Y(w.bz)); g.stroke(); }
    g.fillStyle = '#ffd050';
    for (const p of mi.poles) { g.beginPath(); g.arc(X(p.x), Y(p.z), p.big ? 5 : 3, 0, Math.PI * 2); g.fill(); }
    // alvo
    if (s.target) {
      g.fillStyle = '#4df0ff';
      g.beginPath(); g.arc(X(s.target.x), Y(s.target.z), 6, 0, Math.PI * 2); g.fill();
    }
    // casa e piloto
    g.fillStyle = '#ffffff'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('H', X(d.home.x), Y(d.home.z));
    g.fillStyle = '#3fa7ff';
    g.beginPath(); g.arc(X(s.world.pilot.x), Y(s.world.pilot.z), 5, 0, Math.PI * 2); g.fill();
    g.restore();
    // drone (centro)
    g.save();
    g.translate(c, c); g.rotate(d.heading);
    g.fillStyle = d.state === 'crashed' ? '#ff4d4d' : '#ffb020';
    g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill();
    g.restore();
    // norte e escala
    g.fillStyle = '#fff'; g.font = 'bold 20px Arial'; g.textAlign = 'center';
    g.fillText('N', c, 22);
    g.font = '18px Arial'; g.fillStyle = '#9aa7b2';
    g.fillText((radarRange / 2).toFixed(0) + ' m', c, c - R / 2 + 16);
  }

  function drawSticks(s) {
    const g = sg, W = 460, H = 240, ph = s.input.phys;
    g.clearRect(0, 0, W, H);
    const labels = STICK_LABELS[s.settings.stickMode] || STICK_LABELS[2];
    [[ph.lx, ph.ly, 20, labels[0]], [ph.rx, ph.ry, 245, labels[1]]].forEach(([x, y, ox, lab]) => {
      const sz = 190, oy = 6;
      g.fillStyle = 'rgba(10,14,18,.55)'; g.fillRect(ox, oy, sz, sz);
      g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 2; g.strokeRect(ox, oy, sz, sz);
      g.beginPath(); g.moveTo(ox + sz / 2, oy); g.lineTo(ox + sz / 2, oy + sz); g.moveTo(ox, oy + sz / 2); g.lineTo(ox + sz, oy + sz / 2); g.stroke();
      g.fillStyle = '#3fa7ff';
      g.beginPath(); g.arc(ox + sz / 2 + x * (sz / 2 - 12), oy + sz / 2 - y * (sz / 2 - 12), 12, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c9d4dc'; g.font = '19px Segoe UI, Arial'; g.textAlign = 'center';
      g.fillText(lab, ox + sz / 2, oy + sz + 26);
    });
  }

  function drawGimbal(angle) {
    const g = gg, W = 68, H = 360;
    g.clearRect(0, 0, W, H);
    const top = 20, bot = H - 20;
    const yOf = (deg) => top + (20 - deg) / 110 * (bot - top); // +20 .. -90
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(W / 2, top); g.lineTo(W / 2, bot); g.stroke();
    g.beginPath(); g.moveTo(W / 2 - 10, yOf(0)); g.lineTo(W / 2 + 10, yOf(0)); g.stroke();
    const y = yOf(angle / Sim.DEG);
    g.fillStyle = '#ffb020';
    g.beginPath(); g.arc(W / 2, y, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.textAlign = 'center';
    g.fillText(Math.round(angle / Sim.DEG) + '°', W / 2, y < 60 ? y + 32 : y - 16);
  }

  window.HUD = { update, toast };
})();
