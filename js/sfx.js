/* Sons do mundo, feitos na hora (sem arquivos): motores de carro, caminhão, trator, colheitadeira, barco, jet ski e
   tanque; tiros, canhão antiaéreo, pássaros e cachorros.
   Motor: a frequência das explosões = rpm / 60 × cilindros / 2 (4 tempos); a rotação sai da velocidade e da marcha.
   Som no ar: cai com a distância, perde os agudos de longe, Doppler e atraso (343 m/s) nos tiros.
   Só as fontes mais perto ganham "voz" (sintetizador), para não pesar.
   Fonte: Sfx.source(kind, obj) — obj tem x, y, z e v (m/s); muda sozinho conforme o objeto anda. */
(function () {
  'use strict';
  const C_AIR = 343;
  // tipos de motor. cyl: cilindros; idle/max: rpm; gears: velocidade (m/s) em que troca de marcha; diesel: mais áspero
  const KINDS = {
    car:       { cyl: 4, idle: 800, max: 3200, gears: [4.5, 9, 14, 20, 28], diesel: false, gain: 0.5, tire: 0.6, lp: 1400, ref: 6 },
    truck:     { cyl: 6, idle: 600, max: 1900, gears: [2.5, 5, 8, 11, 14, 18, 23], diesel: true, gain: 0.9, tire: 0.9, lp: 800, ref: 9, turbo: true },
    tractor:   { cyl: 4, idle: 850, max: 2100, fixed: 1900, diesel: true, gain: 0.75, tire: 0.2, lp: 900, ref: 7 },
    harvester: { cyl: 6, idle: 800, max: 2200, fixed: 2100, diesel: true, gain: 0.9, tire: 0.2, lp: 900, ref: 9, mech: true },
    pickup:    { cyl: 4, idle: 750, max: 3400, gears: [4, 8, 12, 17, 24], diesel: true, gain: 0.6, tire: 0.9, lp: 1100, ref: 6, gravel: true },
    jetski:    { cyl: 3, idle: 1700, max: 7800, gears: [30], diesel: false, gain: 0.8, tire: 0, lp: 3200, ref: 7, water: 1 },
    boat:      { cyl: 4, idle: 900, max: 5500, gears: [18], diesel: false, gain: 0.7, tire: 0, lp: 2200, ref: 7, water: 0.7 },
    tank:      { cyl: 12, idle: 700, max: 2000, gears: [2, 4, 7, 10, 14, 18], diesel: true, gain: 1.2, tire: 0, lp: 600, ref: 12, tracks: true, turbo: true },
    apc:       { cyl: 8, idle: 700, max: 2300, gears: [3, 6, 10, 15, 22], diesel: true, gain: 1.0, tire: 0.7, lp: 750, ref: 10, turbo: true },
    generator: { cyl: 2, idle: 3000, max: 3000, fixed: 3000, diesel: true, gain: 0.35, tire: 0, lp: 900, ref: 5 },
  };
  const sources = [];
  let ac = null, out = null, noiseBuf = null, waves = {}, voices = [], ready = false;
  // cada voz são ~5 osciladores e 3 ruídos: no celular, poucas (o som falha e estala com o processador cheio)
  let MAXV = U.phone ? (U.quality === 'alto' ? 3 : 2) : U.quality === 'leve' ? 4 : U.quality === 'medio' ? 6 : 8;
  let assignT = 0, lastL = { x: 0, y: 0, z: 0 };

  function source(kind, obj) {
    const k = KINDS[kind] || KINDS.car;
    const s = { kind, k, obj, rpm: k.idle, voice: null, d: 1e9, seed: Math.random() * 1000, on: true };
    sources.push(s);
    return s;
  }
  function remove(s) { const i = sources.indexOf(s); if (i >= 0) { if (s.voice) free(s.voice); sources.splice(i, 1); } }

  function setup() {
    if (ready) return true;
    const ctx = window.Sound && Sound.ctx && Sound.ctx();
    if (!ctx) return false;
    ac = ctx.ac; out = ctx.world;
    const len = ac.sampleRate * 2;
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; ch[i] = w * 0.6 + b * 3; } // ruído com mais grave (rosado)
    // forma de onda do motor: muitas harmônicas, mais fortes embaixo, irregulares (cada pistão é um pouco diferente)
    for (const [name, rough] of [['gas', 0.25], ['diesel', 0.6]]) {
      const N = 40, re = new Float32Array(N), im = new Float32Array(N);
      for (let n = 1; n < N; n++) { const a = Math.pow(n, -(rough > 0.4 ? 0.7 : 0.95)) * (1 + rough * (Math.sin(n * 7.13) * 0.8)); im[n] = a; re[n] = a * rough * Math.cos(n * 3.7); }
      waves[name] = ac.createPeriodicWave(re, im);
    }
    for (let i = 0; i < MAXV; i++) voices.push(makeVoice());
    ready = true;
    return true;
  }
  function noiseSrc() { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 1.9); return s; }
  function makeVoice() {
    const v = { src: null };
    v.gain = ac.createGain(); v.gain.gain.value = 0;
    v.lp = ac.createBiquadFilter(); v.lp.type = 'lowpass'; v.lp.frequency.value = 1500;
    v.pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    v.lp.connect(v.gain);
    if (v.pan) v.gain.connect(v.pan);
    v.tail = v.pan || v.gain; v.linked = false; v.offT = 0; // só fica ligada à saída enquanto toca (desligada, não gasta)
    // motor: explosões (onda rica) + meia ordem (irregularidade do virabrequim)
    v.eng = ac.createOscillator(); v.eng.setPeriodicWave(waves.gas);
    v.half = ac.createOscillator(); v.half.type = 'triangle';
    v.engG = ac.createGain(); v.halfG = ac.createGain(); v.halfG.gain.value = 0.15;
    v.engLp = ac.createBiquadFilter(); v.engLp.type = 'lowpass'; v.engLp.Q.value = 2.5;
    v.eng.connect(v.engG); v.half.connect(v.halfG); v.halfG.connect(v.engG); v.engG.connect(v.engLp); v.engLp.connect(v.lp);
    // trepidação: variação lenta da rotação
    v.wob = ac.createOscillator(); v.wob.frequency.value = 5 + Math.random() * 3; v.wobG = ac.createGain(); v.wobG.gain.value = 0;
    v.wob.connect(v.wobG); v.wobG.connect(v.eng.frequency);
    // escape e admissão (chiado que sobe com a carga)
    v.n1 = noiseSrc(); v.n1f = ac.createBiquadFilter(); v.n1f.type = 'bandpass'; v.n1f.Q.value = 1.2; v.n1g = ac.createGain(); v.n1g.gain.value = 0;
    v.n1.connect(v.n1f); v.n1f.connect(v.n1g); v.n1g.connect(v.lp);
    // pneu / água / esteira
    v.n2 = noiseSrc(); v.n2f = ac.createBiquadFilter(); v.n2f.type = 'bandpass'; v.n2f.Q.value = 0.7; v.n2g = ac.createGain(); v.n2g.gain.value = 0;
    v.n2.connect(v.n2f); v.n2f.connect(v.n2g); v.n2g.connect(v.lp);
    // turbo (assobio) / mecanismo
    v.tb = ac.createOscillator(); v.tb.type = 'sine'; v.tbG = ac.createGain(); v.tbG.gain.value = 0;
    v.tb.connect(v.tbG); v.tbG.connect(v.lp);
    // esteira do tanque: estalos periódicos (pulso) modulando um ruído metálico
    v.trk = ac.createOscillator(); v.trk.type = 'square'; v.trkG = ac.createGain(); v.trkG.gain.value = 0;
    v.trkN = noiseSrc(); v.trkF = ac.createBiquadFilter(); v.trkF.type = 'bandpass'; v.trkF.frequency.value = 2200; v.trkF.Q.value = 3;
    v.trkAm = ac.createGain(); v.trkAm.gain.value = 0;
    v.trkN.connect(v.trkF); v.trkF.connect(v.trkAm); v.trk.connect(v.trkG); v.trkG.connect(v.trkAm.gain); v.trkAm.connect(v.lp);
    [v.eng, v.half, v.wob, v.tb, v.trk].forEach((o) => o.start());
    return v;
  }
  function free(v) { if (v.src) v.src.voice = null; v.src = null; v.gain.gain.setTargetAtTime(0, ac.currentTime, 0.15); v.offT = 1; }
  function link(v) { if (!v.linked) { v.tail.connect(out); v.linked = true; } }
  function unlinkIdle(dt) { for (const v of voices) if (!v.src && v.linked && (v.offT -= dt) <= 0) { try { v.tail.disconnect(); } catch (e) { /* já */ } v.linked = false; } }
  const set = (p, val, tau) => { if (isFinite(val)) p.setTargetAtTime(val, ac.currentTime, tau || 0.06); }; // valor inválido: ignora

  // rpm de quem anda: sobe na marcha, cai ao trocar
  function rpmOf(s, dt) {
    const k = s.k, v = Math.abs(s.obj.v || 0);
    let want;
    if (k.fixed) want = v > 0.05 || s.obj.working ? k.fixed : k.idle;
    else if (v < 0.4) want = k.idle;
    else {
      const g = k.gears;
      let i = 0; while (i < g.length - 1 && v > g[i]) i++;
      const lo = i === 0 ? 0 : g[i - 1], hi = g[i];
      const t = Math.min(1.15, (v - lo) / Math.max(0.1, hi - lo));
      want = k.idle * 1.3 + (k.max - k.idle * 1.3) * (0.35 + 0.65 * t);
    }
    if (s.obj.rpm) want = s.obj.rpm;
    s.rpm += (want - s.rpm) * Math.min(1, dt / 0.35);
    return s.rpm;
  }

  /* s: { listener, camera, settings, paused, dt, drone } */
  let bad = 0;
  function update(s) { try { update0(s); } catch (e) { bad++; } } // erro num som do mundo nunca para o jogo
  function update0(s) {
    if (!setup()) return;
    const S = s.settings, on = S.sound !== 'off' && !s.paused;
    if (!on) { voices.forEach((v) => { if (v.src) free(v); }); unlinkIdle(s.dt || 0.016); return; }
    unlinkIdle(s.dt || 0.016);
    const L = S.sound === 'near' && s.drone ? s.drone.pos : s.listener;
    lastL = L;
    const dt = s.dt;
    for (const so of sources) { const o = so.obj; so.d = o.hidden ? 1e9 : Math.hypot(o.x - L.x, (o.y || 0.8) - L.y, o.z - L.z); }
    // reparte as vozes a cada 0,25 s entre as fontes mais perto (até ~600 m)
    assignT -= dt;
    if (assignT <= 0) {
      assignT = 0.25;
      const want = sources.filter((x) => x.on && x.d < 600 * (x.k.gain + 0.3)).sort((a, b) => a.d / a.k.gain - b.d / b.k.gain).slice(0, MAXV);
      for (const v of voices) if (v.src && want.indexOf(v.src) < 0) free(v);
      for (const so of want) {
        if (so.voice) continue;
        const v = voices.find((x) => !x.src);
        if (!v) break;
        v.src = so; so.voice = v; link(v);
        v.eng.setPeriodicWave(so.k.diesel ? waves.diesel : waves.gas);
      }
    }
    const e = s.camera && s.camera.matrixWorld.elements;
    for (const so of sources) {
      const k = so.k, o = so.obj;
      const rpm = rpmOf(so, dt);
      const v = so.voice;
      if (!v) continue;
      const dx = o.x - L.x, dy = (o.y || 0.8) - L.y, dz = o.z - L.z, d = Math.max(1, so.d);
      // Doppler: velocidade de aproximação (pela variação da distância)
      const vr = so.pd != null ? (d - so.pd) / Math.max(1e-3, dt) : 0; so.pd = d;
      const dop = C_AIR / (C_AIR + Math.max(-80, Math.min(80, vr)));
      const fire = rpm / 60 * k.cyl / 2 * dop;
      const load = Math.min(1, Math.max(0.15, (rpm - k.idle) / (k.max - k.idle)));
      set(v.eng.frequency, fire, 0.05); set(v.half.frequency, fire / 2, 0.05);
      set(v.wobG.gain, fire * (k.diesel ? 0.015 : 0.008), 0.2);
      set(v.engLp.frequency, k.lp * (0.7 + 0.8 * load), 0.08);
      set(v.engG.gain, 0.35 * (0.55 + 0.45 * load), 0.08);
      set(v.halfG.gain, k.diesel ? 0.3 : 0.12, 0.2);
      set(v.n1f.frequency, (k.diesel ? 300 : 500) + fire * 3, 0.1);
      set(v.n1g.gain, (k.diesel ? 0.2 : 0.1) * load, 0.1);
      const sp = Math.abs(o.v || 0);
      if (k.water) { set(v.n2f.frequency, 900 + sp * 25, 0.1); set(v.n2g.gain, k.water * Math.min(0.8, 0.12 + sp * 0.04), 0.1); }
      else if (k.gravel) { set(v.n2f.frequency, 1800, 0.2); set(v.n2g.gain, k.tire * Math.min(0.6, sp * sp * 0.006), 0.1); }
      else { set(v.n2f.frequency, 600 + sp * 20, 0.2); set(v.n2g.gain, k.tire * Math.min(0.7, sp * sp * 0.0015), 0.1); }
      if (k.turbo) { set(v.tb.frequency, 1500 + 2500 * load, 0.2); set(v.tbG.gain, 0.025 * load, 0.2); }
      else if (k.mech) { set(v.tb.frequency, 420 + Math.sin(so.seed + performance.now() / 700) * 30, 0.1); set(v.tbG.gain, 0.05, 0.2); }
      else set(v.tbG.gain, 0, 0.1);
      if (k.tracks) { set(v.trk.frequency, Math.max(0.5, sp / 0.15), 0.1); set(v.trkG.gain, sp > 0.2 ? 0.35 : 0, 0.1); set(v.trkAm.gain, sp > 0.2 ? 0.15 : 0, 0.1); }
      else set(v.trkAm.gain, 0, 0.1);
      // volume pela distância (cai 6 dB a cada vez que dobra) e agudos que somem no ar
      const vol = Math.min(1.5, k.gain * k.ref / d) * (o.vol == null ? 1 : o.vol);
      set(v.gain.gain, vol, 0.1);
      set(v.lp.frequency, Math.max(300, 12000 / (1 + d / 60)), 0.15);
      if (v.pan && e) set(v.pan.pan, Math.max(-0.85, Math.min(0.85, (e[0] * dx + e[1] * dy + e[2] * dz) / d)), 0.1);
    }
  }

  /* ---- sons de uma vez só (tiros, latidos, pássaros), com o atraso do som no ar ---- */
  function oneShot(x, y, z, build, power) {
    if (!ready || !lastL) return;
    const S = window.Sound && Sound.lastSettings && Sound.lastSettings();
    if (S && S.sound === 'off') return;
    const L = lastL, d = Math.max(1, Math.hypot(x - L.x, y - L.y, z - L.z));
    if (d > 3000) return;
    const t0 = ac.currentTime + d / C_AIR;
    const g = ac.createGain(); g.gain.value = Math.min(2, (power || 1) * 8 / d);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(400, 16000 / (1 + d / 50));
    lp.connect(g); g.connect(out);
    build(lp, t0, d);
    setTimeout(() => { try { g.disconnect(); } catch (e) { /* já foi */ } }, (d / C_AIR + 3) * 1000);
  }
  function burst(dst, t, dur, f, q, amp, decay) {
    const n = ac.createBufferSource(); n.buffer = noiseBuf;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    n.connect(bp); bp.connect(g); g.connect(dst); n.start(t, Math.random() * 1.5); n.stop(t + dur);
  }
  function thump(dst, t, f0, f1, amp, decay) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay);
    g.gain.setValueAtTime(amp, t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + decay + 0.05);
  }
  // tiro de fuzil: estampido (muito agudo e curto) + boca + eco do terreno
  function rifle(x, y, z) {
    oneShot(x, y, z, (dst, t, d) => {
      burst(dst, t, 0.15, 2200, 0.6, 1.0, 0.09);
      thump(dst, t, 160, 50, 0.7, 0.12);
      const echo = 0.25 + Math.random() * 0.4;
      burst(dst, t + echo, 0.5, 900, 0.5, 0.12, 0.45);
    }, 3);
  }
  // metralhadora / canhão antiaéreo: mais grave e mais forte
  function cannon(x, y, z) {
    oneShot(x, y, z, (dst, t) => {
      burst(dst, t, 0.3, 900, 0.5, 1.0, 0.22);
      thump(dst, t, 120, 35, 1.0, 0.3);
      burst(dst, t + 0.4 + Math.random() * 0.4, 0.9, 500, 0.5, 0.18, 0.8);
    }, 7);
  }
  // estalo da bala passando perto (supersônica)
  function crack(x, y, z) { oneShot(x, y, z, (dst, t) => burst(dst, t, 0.03, 4500, 0.8, 0.6, 0.02), 1); }
  // batida metálica (drone acertando blindagem)
  function clang(x, y, z) {
    oneShot(x, y, z, (dst, t) => {
      for (const f of [523, 1187, 1873]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * (0.95 + Math.random() * 0.1); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8); o.connect(g); g.connect(dst); o.start(t); o.stop(t + 0.85); }
      burst(dst, t, 0.05, 3000, 1, 0.5, 0.04);
    }, 2);
  }
  // latido: "au" = tom rouco que sobe e cai (duas formantes de boca) + sopro; cachorro late alto (~100 dB a 1 m)
  function bark(x, y, z, big) {
    oneShot(x, y, z, (dst, t) => {
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const tt = t + i * (0.24 + Math.random() * 0.12), f0 = (big ? 230 : 380) * (0.92 + Math.random() * 0.16), dur = big ? 0.2 : 0.15;
        const o = ac.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(f0 * 0.75, tt); o.frequency.linearRampToValueAtTime(f0 * 1.3, tt + 0.035); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, tt + dur);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.9, tt + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, tt + dur + 0.03);
        o.connect(g);
        for (const [f, q, a] of [[big ? 650 : 900, 3, 1], [big ? 1500 : 2100, 4, 0.6]]) { const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; const ga = ac.createGain(); ga.gain.value = a; g.connect(bp); bp.connect(ga); ga.connect(dst); }
        o.start(tt); o.stop(tt + dur + 0.05);
        burst(dst, tt, dur, big ? 1100 : 1600, 1.2, 0.35, dur * 0.8);
      }
    }, 3);
  }
  // canto de pássaro: assobios curtos com subida e descida
  function chirp(x, y, z, kind) {
    oneShot(x, y, z, (dst, t) => {
      const n = 2 + Math.floor(Math.random() * 5), base = kind === 1 ? 2200 : 3400;
      for (let i = 0; i < n; i++) {
        const tt = t + i * (0.09 + Math.random() * 0.08), f = base * (0.8 + Math.random() * 0.5);
        const o = ac.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * (kind === 1 ? 0.7 : 1.5), tt + 0.07);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(0.15, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.08);
        o.connect(g); g.connect(dst); o.start(tt); o.stop(tt + 0.1);
      }
    }, 0.25);
  }

  window.Sfx = { source, remove, update, listener: () => lastL, rifle, cannon, crack, clang, bark, chirp, KINDS, get count() { return sources.length; } };
})();
