/* Filmagem profissional no parque: 8 planos com nota.
   Mede pela câmera do drone (posição, nariz e ângulo do gimbal), quadro a quadro:
   - enquadramento: o alvo dentro do quadro e na área nobre (2/3 do centro, onde ficam os terços);
   - suavidade: trancos de giro, de gimbal e de aceleração (filmagem boa não dá solavanco);
   - distância / órbita / paralelo: o que cada plano pede. */
(function () {
  'use strict';
  const SHOTS = [
    { id: 'follow', name: 'Seguir o corredor', target: 'jogger', secs: 40, dist: [5, 25],
      tip: 'Siga o corredor de camiseta vermelha pela pista, com ele no quadro, de 5 a 25 m, sem trancos' },
    { id: 'orbit', name: 'Órbita no coreto', target: 'gazebo', orbit: true, maxSecs: 150, dist: [12, 45],
      tip: 'Dê uma volta completa em volta do coreto, com raio e altura constantes e a câmera nele' },
    { id: 'parallax', name: 'Parallax no coreto', target: 'gazebo', secs: 25, parallel: true, dist: [15, 80],
      tip: 'Voe de lado com o coreto no meio do quadro (as árvores da frente passam rápido, o fundo devagar). Dica: zoom (Z/X) aumenta o efeito' },
    { id: 'track', name: 'ActiveTrack do ciclista', target: 'cyclist', secs: 30, dist: [6, 30],
      tip: 'Siga o ciclista de camisa amarela na trilha externa. Ponha ele no meio da tela e aperte Q (foco ActiveTrack) ou pilote você mesmo' },
    { id: 'jet', name: 'Acompanhar o jet ski', target: 'jetski', secs: 30, dist: [8, 70],
      tip: 'Mantenha o jet ski no quadro por 30 s, sem chegar a menos de 8 m' },
    { id: 'parallel', name: 'Travelling paralelo do barco', target: 'boat', secs: 30, parallel: true, dist: [10, 60],
      tip: 'Voe de lado, paralelo ao barco, com ele no quadro (câmera de lado para o movimento)' },
    { id: 'reveal', name: 'Revelação do castelinho', target: 'castle', reveal: true, maxSecs: 60, dist: [8, 120],
      tip: 'Comece perto do castelinho (menos de 30 m) e afaste devagar, de ré e subindo, com ele no quadro até passar de 70 m' },
    { id: 'top', name: 'Plano zenital do parquinho', target: 'playground', secs: 15, top: true, dist: [25, 120],
      tip: 'Fique a mais de 30 m de altura em cima do parquinho com a câmera apontada para baixo (gimbal quase -90°)' },
  ];
  const FOV = 55 * Math.PI / 180;
  let park = null, idx = 0, m = null, results = [], done = false, msgQ = null;

  function fresh() { return { d0: null, dMax: 0, topN: 0, t: 0, frames: 0, inF: 0, good: 0, jerk: 0, dOk: 0, ang: 0, lastA: null, rs: [], ys: [], par: 0, parN: 0, prev: null, live: { inFrame: false, nx: 0, ny: 0, d: 0 } }; }
  function start(world) { park = world.park; idx = 0; results = []; done = false; m = fresh(); msgQ = { msg: 'Plano 1: ' + SHOTS[0].name + ' — ' + SHOTS[0].tip, big: true }; }
  const cur = () => SHOTS[idx];
  function targetPos() { const s = cur(); return s && park ? park.targets[s.target]() : null; }

  // projeta o alvo na câmera do drone: { z (profundidade), nx, ny (-1..1 no quadro) }
  function project(d, gimbal, aspect, T, zoom) {
    const h = d.heading, p = gimbal;
    const cx = d.pos.x + Math.sin(h) * 0.1, cy = d.pos.y + 0.06, cz = d.pos.z - Math.cos(h) * 0.1;
    const fx = Math.sin(h) * Math.cos(p), fy = Math.sin(p), fz = -Math.cos(h) * Math.cos(p);
    const rx = Math.cos(h), rz = Math.sin(h);
    const ux = -fy * rz, uy = rz * fx - rx * fz, uz = fy * rx; // up = direita × frente
    const qx = T.x - cx, qy = T.y - cy, qz = T.z - cz;
    const z = qx * fx + qy * fy + qz * fz, x = qx * rx + qz * rz, y = qx * ux + qy * uy + qz * uz;
    const t = Math.tan(FOV / 2) / (zoom || 1);
    return { z, nx: z > 0.1 ? x / (z * t * aspect) : 9, ny: z > 0.1 ? y / (z * t) : 9, dist: Math.hypot(qx, qy, qz) };
  }

  // a cada quadro (main.js): devolve mensagem para mostrar, se houver
  function frame(dt, ctx) {
    if (msgQ) { const q = msgQ; msgQ = null; return q; }
    if (done || !park || !(dt > 0)) return null;
    const d = ctx.drone, s = cur(), T = targetPos();
    if (!T) return null;
    if (d.state === 'crashed') { if (m.t > 0) { m = fresh(); return { msg: 'Plano perdido: o drone caiu. Recomece (R) e tente de novo', big: true }; } return null; }
    if (!d.airborne) { m.prev = null; return null; }
    const pr = project(d, ctx.gimbal, ctx.aspect, T, ctx.zoom);
    // revelação: só começa a contar perto do alvo
    if (s.reveal && m.d0 == null) { if (pr.dist > 30) { m.live = { inFrame: false, d: pr.dist, wait: true }; return null; } m.d0 = pr.dist; }
    const inFrame = pr.z > 0 && Math.abs(pr.nx) < 1 && Math.abs(pr.ny) < 1;
    const good = inFrame && Math.abs(pr.nx) < 0.67 && Math.abs(pr.ny) < 0.67;
    m.live = { inFrame, good, nx: pr.nx, ny: pr.ny, d: pr.dist };
    m.t += dt; m.frames++;
    if (inFrame) m.inF++;
    if (good) m.good++;
    // trancos: aceleração do giro, do gimbal e da velocidade
    const now = { yr: d.yawRate, g: ctx.gimbal, vx: d.vel.x, vy: d.vel.y, vz: d.vel.z };
    if (m.prev) {
      const gr = (now.g - m.prev.g) / dt, ya = Math.abs(now.yr - m.prev.yr) / dt, ga = Math.abs(gr - (m.prev.gr || 0)) / dt;
      const la = Math.hypot(now.vx - m.prev.vx, now.vy - m.prev.vy, now.vz - m.prev.vz) / dt;
      now.gr = gr;
      if (ya > 2.2 || ga > 3 || la > 5.5) m.jerk++;
    }
    m.prev = now;
    if (pr.dist >= s.dist[0] && pr.dist <= s.dist[1]) m.dOk++;
    // órbita: ângulo em volta do alvo, raio e altura
    if (s.orbit) {
      const a = Math.atan2(d.pos.z - T.z, d.pos.x - T.x), hr = Math.hypot(d.pos.x - T.x, d.pos.z - T.z);
      if (m.lastA != null && hr >= s.dist[0] && hr <= s.dist[1]) m.ang += Sim.angDiff(a, m.lastA);
      m.lastA = a; m.rs.push(hr); m.ys.push(d.pos.y);
    }
    // paralelo: voando de lado para a linha de visada (cos < 0,45) e andando
    if (s.parallel) {
      const sp = Math.hypot(d.vel.x, d.vel.z);
      if (sp > 1.5) { m.parN++; const lx = T.x - d.pos.x, lz = T.z - d.pos.z, ll = Math.hypot(lx, lz) || 1; if (Math.abs((d.vel.x * lx + d.vel.z * lz) / (sp * ll)) < 0.45) m.par++; }
    }
    if (s.reveal && pr.z > 0) m.dMax = Math.max(m.dMax, inFrame ? pr.dist : 0);
    if (s.top && d.pos.y - T.y >= 30 && ctx.gimbal < -75 * Math.PI / 180 && inFrame) m.topN++;
    // terminou o plano?
    const fin = s.reveal ? m.dMax >= 70 || m.t >= s.maxSecs : s.orbit ? Math.abs(m.ang) >= Math.PI * 2 || m.t >= s.maxSecs : m.t >= s.secs;
    if (fin) return finish();
    return null;
  }

  function stats() {
    const s = cur(), f = Math.max(1, m.frames);
    const framing = m.inF / f * 0.4 + m.good / f * 0.6;
    const smooth = Math.max(0, 1 - m.jerk / f * 4);
    let third = m.dOk / f, thirdName = 'Distância';
    if (s.orbit) {
      const mean = m.rs.reduce((a, b) => a + b, 0) / Math.max(1, m.rs.length);
      const sd = Math.sqrt(m.rs.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, m.rs.length));
      const ym = m.ys.reduce((a, b) => a + b, 0) / Math.max(1, m.ys.length);
      const ysd = Math.sqrt(m.ys.reduce((a, b) => a + (b - ym) * (b - ym), 0) / Math.max(1, m.ys.length));
      const full = Math.min(1, Math.abs(m.ang) / (Math.PI * 2));
      third = full * (0.5 * Math.max(0, 1 - sd / mean / 0.15) + 0.5 * Math.max(0, 1 - ysd / 2.5));
      thirdName = 'Órbita';
    } else if (s.reveal) { third = Math.max(0, Math.min(1, (m.dMax - (m.d0 || 0)) / 50)); thirdName = 'Revelação';
    } else if (s.top) { third = m.topN / f; thirdName = 'Zenital';
    } else if (s.parallel) { third = 0.4 * (m.dOk / f) + 0.6 * (m.parN ? m.par / m.parN : 0); thirdName = 'Paralelo'; }
    return { framing, smooth, third, thirdName, score: Math.round(100 * (0.45 * framing + 0.25 * smooth + 0.3 * third)) };
  }
  const stars = (sc) => (sc >= 90 ? '★★★' : sc >= 70 ? '★★☆' : sc >= 45 ? '★☆☆' : '☆☆☆');
  const pc = (v) => Math.round(v * 100) + '%';
  function finish() {
    const st = stats(), s = cur();
    results.push({ name: s.name, score: st.score });
    let txt = s.name + ': ' + st.score + ' pontos ' + stars(st.score) + ' (enquadramento ' + pc(st.framing) + ', suavidade ' + pc(st.smooth) + ', ' + st.thirdName.toLowerCase() + ' ' + pc(st.third) + ')';
    idx++; m = fresh();
    if (idx >= SHOTS.length) {
      done = true;
      const avg = Math.round(results.reduce((a, b) => a + b.score, 0) / results.length);
      const key = window.Profiles ? Profiles.key('best.film') : 'best.film';
      const best = Store.get(key, 0), rec = avg > best;
      if (rec) Store.set(key, avg);
      txt += ' · FIM: nota final ' + avg + (rec ? ' · RECORDE!' : '');
    } else msgQ = { msg: 'Plano ' + (idx + 1) + ': ' + cur().name + ' — ' + cur().tip, big: true };
    return { msg: txt, big: true };
  }

  function target() { if (done) return null; const T = targetPos(); return T ? { x: T.x, y: T.y, z: T.z, label: T.label } : null; }
  function panel() {
    if (done) {
      const avg = Math.round(results.reduce((a, b) => a + b.score, 0) / Math.max(1, results.length));
      return 'Filmagem <b>concluída</b> · Nota <b>' + avg + '</b> · ' + results.map((r) => r.name + ' ' + r.score).join(' · ');
    }
    const s = cur(), st = stats(), L = m.live;
    if (L.wait) return 'Plano <b>' + (idx + 1) + '/' + SHOTS.length + '</b> · ' + s.name + ' · chegue a menos de 30 m (' + Math.round(L.d) + ' m)';
    const prog = s.orbit ? Math.round(Math.min(1, Math.abs(m.ang) / (Math.PI * 2)) * 360) + '°/360°' : s.reveal ? Math.round(m.dMax) + '/70 m' : Math.floor(m.t) + '/' + s.secs + ' s';
    const fr = !m.frames ? '<span style="color:#aaa">decole</span>' : L.good ? '<span style="color:#4cd964">● no quadro</span>' : L.inFrame ? '<span style="color:#ffcc00">● na borda</span>' : '<span style="color:#ff5a5a">● fora do quadro</span>';
    return 'Plano <b>' + (idx + 1) + '/' + SHOTS.length + '</b> · ' + s.name + ' · <b>' + prog + '</b> · ' + fr + (m.frames ? ' · ' + Math.round(L.d) + ' m · nota parcial <b>' + st.score + '</b>' : '');
  }
  function startPos(world) {
    const sp = world.park.spots[0];
    return { x: sp.x, y: 0, z: sp.z, heading: sp.heading };
  }
  window.Filming = { start, frame, target, panel, startPos, SHOTS };
})();
