/* Som do drone (feito na hora, sem arquivos): zumbido das 4 hélices que sobe com a aceleração,
   chiado do ar, efeito Doppler, distância até quem ouve e bipes de aviso como os do controle da DJI. */
(function () {
  'use strict';
  let ac = null, master, world, bus, lp, pan, noiseG, noiseF, whineG, motors = [], ready = false;
  let out, spkIn, loopSrc = null, loopG = null, oscBus = null, variant = '', finalOut = null;
  const LOOP_F = 200; // rotação de referência do laço gravado (Hz)
  /* laço de 1 s com os 4 motores (199, 200, 201 e 202 Hz: o leve "batimento" entre eles fecha certinho em 1 s).
     Cada motor: dente de serra (harmônicos até ~6 kHz), 2º e 3º harmônicos reforçados e o chiado do 4º (ESC). */
  function motorLoop(sr) {
    const n = sr, buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }), d = buf.getChannelData(0);
    const parts = [];
    for (let m = 0; m < 4; m++) {
      const f = LOOP_F - 1 + m;
      /* Alto-falante de celular não toca o zumbido de 200 Hz: o "som de drone" que se ouve nele são os
         harmônicos de 400 a ~2000 Hz. Nada acima de 3,2 kHz no laço: tocado mais rápido (rotação alta)
         não passa de ~5 kHz e não fica áspero nem "serrilhado". */
      for (let k = 1; k * f < 3200; k++) {
        const hf = k * f;
        let a = k === 1 ? 0.03 : 0.07 / Math.pow(k, 0.8);   // fundamental baixa: o alto-falante só distorceria
        if (k === 2) a += 0.05; if (k === 3) a += 0.04; if (k === 4) a += 0.03;
        if (hf > 2000) a *= Math.pow(1 - (hf - 2000) / 1200, 2); // some suave até 3,2 kHz
        parts.push([2 * Math.PI * k * f / sr, a, m * 1.7 + k * 0.9]);
      }
    }
    for (const [w, a, ph] of parts) {
      // recorrência do seno (rápida): s[i+1] = 2cos(w)s[i] - s[i-1]
      const c2 = 2 * Math.cos(w); let s0 = Math.sin(ph - w), s1 = Math.sin(ph);
      for (let i = 0; i < n; i++) { d[i] += a * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
    }
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = 0.5 / pk; for (let i = 0; i < n; i++) d[i] *= k;
    return buf;
  }
  /* Som "Hélice" (laço de 2 s): como soa um drone de verdade de perto. Além dos tons de cada motor (que oscilam
     de leve, cada harmônico no seu ritmo, como o ar mexendo), o chiado do ar cortado pelas pás, pulsando na
     frequência de passagem delas: é esse "zumbido soprado" que faz o som de drone e não de buzina. O chiado fica
     entre ~500 Hz e 4 kHz, a faixa que o alto-falante do celular toca bem. Tudo fecha certinho em 2 s. */
  function heliceLoop(sr) {
    const T = 2, n = sr * T, buf = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }), d = buf.getChannelData(0);
    const tone = new Float32Array(n), noise = new Float32Array(n), env = new Float32Array(n);
    const am = []; // tabelas de oscilação lenta (0,5 a 6 Hz: múltiplos de 1/T para fechar o laço)
    for (let m = 0; m < 12; m++) { const r = (1 + m) / T, t = new Float32Array(n), ph = m * 2.1; for (let i = 0; i < n; i++) t[i] = Math.sin(2 * Math.PI * r * i / sr + ph); am.push(t); }
    let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let mo = 0; mo < 4; mo++) {
      const f = LOOP_F - 1 + mo;
      for (let k = 1; k * f < 4000; k++) {
        const hf = k * f;
        let a = k === 1 ? 0.025 : 0.06 / Math.pow(k, 0.55);
        if (k >= 2 && k <= 5) a *= 1.4;
        if (hf > 2500) a *= Math.pow(1 - (hf - 2500) / 1500, 2);
        const tab = am[Math.floor(rnd() * 12)], dep = 0.25 + 0.3 * rnd(), w = 2 * Math.PI * hf / sr, c2 = 2 * Math.cos(w);
        const ph0 = rnd() * 2 * Math.PI; let s0 = Math.sin(ph0 - w), s1 = Math.sin(ph0);
        for (let i = 0; i < n; i++) { tone[i] += a * (1 + dep * tab[i]) * s1; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2; }
      }
      // pulso da passagem das pás deste motor (2 pás: o tom 1 já é a passagem): mais forte e estreito = mais "zumbido"
      const ph = mo * 1.3;
      for (let i = 0; i < n; i++) { const c = 0.5 + 0.5 * Math.sin(2 * Math.PI * f * i / sr + ph); env[i] += c * c * c; }
    }
    // chiado: ruído branco filtrado de forma circular (passa duas vezes para emendar o fim com o começo)
    for (let i = 0; i < n; i++) noise[i] = rnd() * 2 - 1;
    const pole = (fc) => Math.exp(-2 * Math.PI * fc / sr);
    const lpK = pole(3800), hpK = pole(550);
    let y = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { y = noise[i] * (1 - lpK) + y * lpK; if (pass) noise[i] = y; }
    let lo = 0; for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { lo = noise[i] * (1 - hpK) + lo * hpK; if (pass) noise[i] = noise[i] - lo; }
    let tr = 0, nr = 0;
    for (let i = 0; i < n; i++) { noise[i] *= 0.35 + 0.65 * env[i] / 4 * 2.2; tr += tone[i] * tone[i]; nr += noise[i] * noise[i]; }
    const nk = Math.sqrt(tr / nr) * 0.8; // chiado um pouco abaixo dos tons
    let pk = 0; for (let i = 0; i < n; i++) { d[i] = tone[i] + noise[i] * nk; pk = Math.max(pk, Math.abs(d[i])); }
    const k = 0.5 / pk; for (let i = 0; i < n; i++) d[i] *= k;
    return buf;
  }
  // escolhe o som do motor: 'helice' (laço novo), 'tom' (celular: laço antigo; PC: osciladores ao vivo)
  function setVariant(v) {
    if (v === variant) return;
    variant = v;
    if (loopSrc) { try { loopSrc.stop(); loopSrc.disconnect(); } catch (e) { /* já parou */ } loopSrc = null; }
    const useLoop = v === 'helice' || U.phone;
    if (oscBus) oscBus.gain.value = useLoop ? 0 : 1;
    if (useLoop) {
      loopSrc = ac.createBufferSource(); loopSrc.buffer = v === 'helice' ? heliceLoop(ac.sampleRate) : motorLoop(ac.sampleRate); loopSrc.loop = true;
      loopSrc.connect(loopG); loopSrc.start();
    }
  } // saída do zumbido; entrada da correção para alto-falante de celular
  const st = { rpm: [0, 0, 0, 0], prevUp: null, prevYaw: 0, dop: 1, beepT: 0, vol: 0, spin: 0, was: false };

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    // celular: área de som maior ("playback"): com o processador ocupado o som não falha nem estala
    try { ac = U.phone ? new C({ latencyHint: 'playback' }) : new C(); } catch (e) { try { ac = new C(); } catch (e2) { return; } }
    /* Saída do celular (como jogos de celular): TODO som passa por um corte de grave (o alto-falante pequeno
       não toca abaixo de ~200 Hz e estoura tentando: explosão, batida, motor) e por um limitador suave
       (curva arredondada, sem o "bombeado" do compressor). No PC vai direto, como sempre. */
    let dest = ac.destination; finalOut = null;
    if (U.phone) {
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 200; hp.Q.value = 0.6;
      const pre = ac.createGain(); pre.gain.value = 0.9;
      const sh = ac.createWaveShaper(), N = 2048, cv = new Float32Array(N);
      for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1; cv[i] = Math.tanh(1.6 * x) / Math.tanh(1.6); }
      sh.curve = cv; sh.oversample = 'none'; // sem sobreamostragem: menos trabalho para o celular
      hp.connect(pre); pre.connect(sh); sh.connect(ac.destination); finalOut = sh;
      dest = hp;
    }
    master = ac.createGain(); master.gain.value = 0; master.connect(dest);
    world = ac.createGain(); world.gain.value = 0; world.connect(dest); // sons do mundo (js/sfx.js)
    pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000; lp.Q.value = 0.5;
    if (pan) { lp.connect(pan); pan.connect(master); } else lp.connect(master);
    out = pan || lp;
    /* Alto-falante de celular quase não toca abaixo de ~300–400 Hz (o zumbido do motor fica entre 100 e 240 Hz):
       corta o grave que só distorce, comprime e aumenta. Só entra no caminho quando ligado (no PC o som não muda). */
    spkIn = ac.createBiquadFilter(); spkIn.type = 'highpass'; spkIn.frequency.value = 320; spkIn.Q.value = 0.7;
    // sem compressor (no celular ele "bombeava" e distorcia): só o corte de grave e um pouco de ganho
    const makeup = ac.createGain(); makeup.gain.value = 0.7;
    spkIn.connect(makeup); makeup.connect(master);
    bus = ac.createGain(); bus.gain.value = 0; bus.connect(lp);
    /* Celular: em vez de 16 osciladores ao vivo (pesado para o celular: o som falha e chia), o zumbido dos
       4 motores é gerado uma vez num laço de 1 s e tocado em repetição; a rotação muda a velocidade do laço. */
    loopG = ac.createGain(); loopG.gain.value = 1; loopG.connect(bus);
    if (!U.phone) { oscBus = ac.createGain(); oscBus.gain.value = 1; oscBus.connect(bus); }
    // 4 motores: dente de serra (zumbido) + seno no dobro (brilho); cada um gira um pouco diferente
    for (let i = 0; i < (U.phone ? 0 : 4); i++) {
      const o1 = ac.createOscillator(); o1.type = 'sawtooth';
      const o2 = ac.createOscillator(); o2.type = 'sine';
      const g1 = ac.createGain(); g1.gain.value = 0.07;
      const g2 = ac.createGain(); g2.gain.value = 0.05;
      const g4 = ac.createGain(); g4.gain.value = 0; // 3º harmônico: só no alto-falante do celular
      const o4 = ac.createOscillator(); o4.type = 'sine'; o4.connect(g4); g4.connect(oscBus);
      o1.connect(g1); g1.connect(oscBus); o2.connect(g2); g2.connect(oscBus);
      o1.frequency.value = 100; o2.frequency.value = 200;
      // chiado agudo do controlador do motor (ESC) e da passagem das pás: é o que mais se ouve do drone parado ligado
      const o3 = ac.createOscillator(); o3.type = 'triangle';
      const g3 = ac.createGain(); g3.gain.value = 0.022;
      o3.connect(g3); g3.connect(oscBus);
      o1.frequency.value = 100; o2.frequency.value = 200; o3.frequency.value = 600;
      o4.frequency.value = 300;
      o1.start(); o2.start(); o3.start(); o4.start();
      motors.push({ o1, o2, o3, o4, g2, g3, g4, det: 1 + (i - 1.5) * 0.006 });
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
  // celular: ao voltar do segundo plano (ou depois de uma ligação) o som fica parado até ser retomado
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') ac.resume().catch(() => {}); });

  // valor inválido (NaN/infinito) é ignorado: antes quebrava o som inteiro ("setTargetAtTime" no celular)
  const set = (param, v, tau) => { if (!isFinite(v)) { st.bad = (st.bad || 0) + 1; return; } param.setTargetAtTime(v, ac.currentTime, tau || 0.05); };

  /*
    s: { drone, listener {x,y,z}, camera (THREE), settings, paused, model (Sim.MODELS[...]), alarm: 'crit'|'lost'|'warn'|null, dt }
    settings.sound: 'real' (ouvido de quem está no lugar: some com a distância) | 'near' (sempre perto) | 'off'
  */
  function update(s) {
    if (!ready) return;
    try { update0(s); } catch (e) { st.bad = (st.bad || 0) + 1; } // erro no som nunca para o jogo
  }
  function update0(s) {
    const S = s.settings, d = s.drone, dt = s.dt;
    st.lastS = S;
    const on = S.sound !== 'off' && !s.paused;
    setVariant(S.motorSnd === 'helice' || S.motorSnd === 'tom' ? S.motorSnd : (U.phone ? 'helice' : 'tom'));
    set(master.gain, on ? (S.volume / 100) : 0, 0.08);
    set(world.gain, on ? (S.volume / 100) * 0.8 : 0, 0.08);
    if (!on) return;
    // alto-falante do celular: automático no celular; dá para ligar/desligar em Ajustes (ex.: fone no celular)
    const spk = S.spk === 'on' || (S.spk !== 'off' && U.phone);
    if (spk !== st.spk) {
      st.spk = spk;
      out.disconnect(); out.connect(spk ? spkIn : master);
      motors.forEach((m) => { set(m.g2.gain, spk ? 0.1 : 0.05, 0.05); set(m.g3.gain, spk ? 0.075 : 0.022, 0.05); set(m.g4.gain, spk ? 0.07 : 0, 0.05); });
    }

    // rotação de cada motor: raiz do empuxo; diferenças ao inclinar e girar
    const motorsOn = d.state !== 'off' && d.state !== 'crashed';
    // ligar: as hélices partem com uns estalos e aceleram até a rotação de espera; desligar: perdem a rotação aos poucos
    if (motorsOn && !st.was) startClicks();
    st.was = motorsOn;
    if (motorsOn) st.spin = Math.min(1, st.spin + dt / 0.9);
    else st.spin = Math.max(0, st.spin - dt / (d.state === 'crashed' ? 0.35 : 2.2));
    const ease = st.spin * st.spin * (3 - 2 * st.spin);
    // ligado no chão (sem empuxo) as hélices giram em marcha lenta: ~60% da rotação de pairar
    const base = st.spin > 0 ? Math.max(0.6, Math.sqrt(Math.max(0, motorsOn ? d.thrust : 0) / Sim.G)) * ease : 0;
    let dp = 0, dr = 0, dy = 0;
    if (st.prevUp && dt > 0) {
      const ux = (d.up.x - st.prevUp.x) / dt, uz = (d.up.z - st.prevUp.z) / dt;
      const fx = Math.sin(d.heading), fz = -Math.cos(d.heading);
      dp = ux * fx + uz * fz; dr = ux * fz * -1 + uz * fx; // inclinando para frente / para o lado
      dy = (d.yawRate - st.prevYaw) / dt;
    }
    if (!isFinite(dp)) dp = 0; if (!isFinite(dr)) dr = 0; if (!isFinite(dy)) dy = 0;
    st.prevUp = d.up && isFinite(d.up.x) ? { x: d.up.x, z: d.up.z } : null; st.prevYaw = isFinite(d.yawRate) ? d.yawRate : 0;
    const k = (v) => Math.max(-0.18, Math.min(0.18, v));
    // FE, FD, TE, TD
    const sp = [[-1, 1, 1], [-1, -1, -1], [1, 1, -1], [1, -1, 1]];
    for (let i = 0; i < 4; i++) {
      const want = base * (1 + k(0.35 * dp * sp[i][0]) + k(0.35 * dr * sp[i][1]) + k(0.12 * dy * sp[i][2]));
      const tau = want > st.rpm[i] ? 0.12 : (motorsOn ? 0.35 : 0.1); // gira rápido, desacelera mais devagar
      st.rpm[i] += (want - st.rpm[i]) * Math.min(1, dt / tau);
      if (!isFinite(st.rpm[i])) st.rpm[i] = 0; // nunca fica preso num valor inválido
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
    if (!isFinite(st.dop)) st.dop = 1;
    const f0 = (s.model && s.model.hz) || 220;
    if (loopSrc) set(loopSrc.playbackRate, Math.max(0.1, f0 * avg * st.dop / LOOP_F), 0.03);
    for (let i = 0; i < motors.length; i++) {
      const f = Math.max(20, f0 * st.rpm[i] * motors[i].det * st.dop);
      set(motors[i].o1.frequency, f, 0.03); set(motors[i].o2.frequency, f * 2, 0.03); set(motors[i].o3.frequency, f * 4.1, 0.03); set(motors[i].o4.frequency, f * 3, 0.03);
    }
    let near = real ? Math.min(1, 2.5 / dist) : 1;          // som cai com a distância
    if (st.spk && real) near = Math.max(near, Math.min(0.15, 4 / dist)); // celular: o drone longe ainda se ouve baixinho
    // mais empuxo = mais alto; parado ligado ainda é bem audível (o drone real é barulhento já na marcha lenta)
    const loud = Math.min(1.3, Math.max(avg * avg, motorsOn ? 0.42 * ease : 0));
    set(bus.gain, avg > 0.05 ? loud * near : 0, 0.05);
    set(noiseG.gain, avg > 0.05 ? Math.max(0.22 * avg * avg * avg, motorsOn ? 0.05 * ease : 0) * near * (st.spk ? 0.9 : 1) : 0, 0.05);
    set(noiseF.frequency, (st.spk ? 900 : 500) + 900 * avg, 0.05);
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
      else if (s.alarm === 'rth') { beep(2300, 0.1, 0); st.beepT = 1.6; } // o controle bipa durante toda a volta para casa
      else if (s.alarm === 'obs') { beep(3000, 0.05, 0); st.beepT = Math.max(0.12, Math.min(0.7, (s.obsDist || 3) * 0.2)); } // mais perto, mais rápido
      else { beep(2600, 0.08, 0); beep(2600, 0.08, 0.14); st.beepT = 4; }
    }
    if (!s.alarm) st.beepT = Math.min(st.beepT, 0);
  }

  // estalos curtos do motor ao partir
  function startClicks() {
    if (!ready || !st.lastS || st.lastS.sound === 'off') return;
    for (let i = 0; i < 4; i++) {
      const t = ac.currentTime + i * 0.07;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(90 + i * 25, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + 0.06);
    }
  }
  // som de ligar o drone (bipes subindo, como ao ligar a bateria)
  function powerOn(settings) {
    if (!ready || !settings || settings.sound === 'off') return;
    [1320, 1760, 2350].forEach((f, i) => {
      const t = ac.currentTime + 0.05 + i * 0.13;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.setValueAtTime(0.05, t + 0.09); g.gain.linearRampToValueAtTime(0, t + 0.11);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.15);
    });
  }

  function beep(f, len, delay) {
    if (!ready) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.setValueAtTime(0.06, t + len - 0.02); g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.05);
  }

  // obturador da câmera
  function shutter(settings) {
    if (!ready || !settings || settings.sound === 'off') return;
    const t = ac.currentTime;
    const len = Math.floor(ac.sampleRate * 0.08), buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2) * (i < len * 0.3 || i > len * 0.55 ? 1 : 0.2);
    const src = ac.createBufferSource(); src.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
    const g = ac.createGain(); g.gain.value = 0.35;
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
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

  window.Sound = { init, update, beep, crash, powerOn, shutter, get ready() { return ready; },
    ctx: () => (ready ? { ac, world } : null), lastSettings: () => st.lastS,
    _test: () => (ready ? { ac, master, final: finalOut || master } : null),
    debug: () => (ready ? { variant, f: loopSrc ? loopSrc.playbackRate.value * LOOP_F : motors[0].o1.frequency.value, g: bus.gain.value, m: master.gain.value, lp: lp.frequency.value, state: ac.state, bad: st.bad || 0 } : null) };
})();
