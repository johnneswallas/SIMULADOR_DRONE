/* Som do drone (feito na hora, sem arquivos): zumbido das 4 hélices que sobe com a aceleração,
   chiado do ar, efeito Doppler, distância até quem ouve e bipes de aviso como os do controle da DJI. */
(function () {
  'use strict';
  let ac = null, master, bus, lp, pan, noiseG, noiseF, motors = [], ready = false;
  const st = { rpm: [0, 0, 0, 0], prevUp: null, prevYaw: 0, dop: 1, beepT: 0, vol: 0 };

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    try { ac = new C(); } catch (e) { return; }
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000; lp.Q.value = 0.5;
    if (pan) { lp.connect(pan); pan.connect(master); } else lp.connect(master);
    bus = ac.createGain(); bus.gain.value = 0; bus.connect(lp);
    // 4 motores: dente de serra (zumbido) + seno no dobro (brilho); cada um gira um pouco diferente
    for (let i = 0; i < 4; i++) {
      const o1 = ac.createOscillator(); o1.type = 'sawtooth';
      const o2 = ac.createOscillator(); o2.type = 'sine';
      const g1 = ac.createGain(); g1.gain.value = 0.07;
      const g2 = ac.createGain(); g2.gain.value = 0.05;
      o1.connect(g1); g1.connect(bus); o2.connect(g2); g2.connect(bus);
      o1.frequency.value = 100; o2.frequency.value = 200;
      o1.start(); o2.start();
      motors.push({ o1, o2, det: 1 + (i - 1.5) * 0.006 });
    }
    // chiado do ar das hélices
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    noiseF = ac.createBiquadFilter(); noiseF.type = 'bandpass'; noiseF.frequency.value = 900; noiseF.Q.value = 0.7;
    noiseG = ac.createGain(); noiseG.gain.value = 0;
    src.connect(noiseF); noiseF.connect(noiseG); noiseG.connect(lp); src.start();
    ready = true;
  }
  // o navegador só deixa tocar som depois de um toque/clique/tecla
  ['pointerdown', 'keydown', 'touchstart', 'click'].forEach((ev) => window.addEventListener(ev, init, { passive: true }));

  const set = (param, v, tau) => { param.setTargetAtTime(v, ac.currentTime, tau || 0.05); };

  /*
    s: { drone, listener {x,y,z}, camera (THREE), settings, paused, model (Sim.MODELS[...]), alarm: 'crit'|'lost'|'warn'|null, dt }
    settings.sound: 'real' (ouvido de quem está no lugar: some com a distância) | 'near' (sempre perto) | 'off'
  */
  function update(s) {
    if (!ready) return;
    const S = s.settings, d = s.drone, dt = s.dt;
    const on = S.sound !== 'off' && !s.paused;
    set(master.gain, on ? (S.volume / 100) : 0, 0.08);
    if (!on) return;

    // rotação de cada motor: raiz do empuxo; diferenças ao inclinar e girar
    const motorsOn = d.state !== 'off' && d.state !== 'crashed';
    const base = motorsOn ? Math.max(0.5, Math.sqrt(Math.max(0, d.thrust) / Sim.G)) : 0;
    let dp = 0, dr = 0, dy = 0;
    if (st.prevUp && dt > 0) {
      const ux = (d.up.x - st.prevUp.x) / dt, uz = (d.up.z - st.prevUp.z) / dt;
      const fx = Math.sin(d.heading), fz = -Math.cos(d.heading);
      dp = ux * fx + uz * fz; dr = ux * fz * -1 + uz * fx; // inclinando para frente / para o lado
      dy = (d.yawRate - st.prevYaw) / dt;
    }
    st.prevUp = { x: d.up.x, z: d.up.z }; st.prevYaw = d.yawRate;
    const k = (v) => Math.max(-0.18, Math.min(0.18, v));
    // FE, FD, TE, TD
    const sp = [[-1, 1, 1], [-1, -1, -1], [1, 1, -1], [1, -1, 1]];
    for (let i = 0; i < 4; i++) {
      const want = base * (1 + k(0.35 * dp * sp[i][0]) + k(0.35 * dr * sp[i][1]) + k(0.12 * dy * sp[i][2]));
      const tau = want > st.rpm[i] ? 0.12 : 0.35; // gira rápido, desacelera mais devagar
      st.rpm[i] += (want - st.rpm[i]) * Math.min(1, dt / tau);
    }
    const avg = (st.rpm[0] + st.rpm[1] + st.rpm[2] + st.rpm[3]) / 4;

    // distância, abafamento, Doppler e lado (esquerda/direita)
    const real = S.sound === 'real';
    const L = s.listener;
    const dx = d.pos.x - L.x, dy2 = d.pos.y + 0.05 - L.y, dz = d.pos.z - L.z;
    const dist = real ? Math.max(0.5, Math.hypot(dx, dy2, dz)) : 2.5;
    let dop = 1;
    if (real && dist > 1) {
      const vr = (d.vel.x * dx + d.vel.y * dy2 + d.vel.z * dz) / dist; // > 0 = se afastando
      dop = 343 / (343 + Math.max(-60, Math.min(60, vr)));
    }
    st.dop += (dop - st.dop) * Math.min(1, dt / 0.1);
    const f0 = (s.model && s.model.hz) || 220;
    for (let i = 0; i < 4; i++) {
      const f = Math.max(20, f0 * st.rpm[i] * motors[i].det * st.dop);
      set(motors[i].o1.frequency, f, 0.03); set(motors[i].o2.frequency, f * 2, 0.03);
    }
    const near = real ? Math.min(1, 2.5 / dist) : 1;          // som cai com a distância
    const loud = Math.min(1.3, avg * avg);                     // mais empuxo = mais alto
    set(bus.gain, avg > 0.05 ? loud * near : 0, 0.05);
    set(noiseG.gain, avg > 0.05 ? 0.22 * avg * avg * avg * near : 0, 0.05);
    set(noiseF.frequency, 500 + 900 * avg, 0.05);
    set(lp.frequency, real ? Math.max(500, 9000 / (1 + dist / 25)) : 7000, 0.1); // de longe só chega o grave
    if (pan) {
      let pv = 0;
      if (real && s.camera && dist > 1) {
        const e = s.camera.matrixWorld.elements; // eixo X da câmera = direita
        pv = Math.max(-0.8, Math.min(0.8, (e[0] * dx + e[1] * dy2 + e[2] * dz) / dist));
      }
      set(pan.pan, pv, 0.1);
    }

    // bipes de aviso (como o controle da DJI)
    st.beepT -= dt;
    if (S.beeps && s.alarm && st.beepT <= 0) {
      if (s.alarm === 'crit') { beep(2900, 0.09, 0); beep(2900, 0.09, 0.15); st.beepT = 0.6; }
      else if (s.alarm === 'lost') { beep(2600, 0.25, 0); st.beepT = 1.2; }
      else { beep(2600, 0.08, 0); beep(2600, 0.08, 0.14); st.beepT = 4; }
    }
    if (!s.alarm) st.beepT = Math.min(st.beepT, 0);
  }

  function beep(f, len, delay) {
    if (!ready) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.setValueAtTime(0.06, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.05);
  }

  // batida: estalo de plástico e baque
  function crash(settings) {
    if (!ready || settings.sound === 'off') return;
    const t = ac.currentTime;
    const len = Math.floor(ac.sampleRate * 0.4), buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500;
    const g = ac.createGain(); g.gain.value = 0.5;
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
    const o = ac.createOscillator(), og = ac.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    og.gain.setValueAtTime(0.4, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.35);
  }

  window.Sound = { init, update, beep, crash, get ready() { return ready; },
    debug: () => (ready ? { f: motors[0].o1.frequency.value, g: bus.gain.value, m: master.gain.value, lp: lp.frequency.value, state: ac.state } : null) };
})();
