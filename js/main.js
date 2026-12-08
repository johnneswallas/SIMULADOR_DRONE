/* Laço principal: física, câmeras, comandos e menus. */
(function () {
  'use strict';
  const DEG = Sim.DEG;
  const $ = (id) => document.getElementById(id);

  /* ---------------- ajustes ---------------- */
  const DEFAULTS = {
    stickMode: 2, wind: 4, windDir: 'rand', gust: 30, turb: true, collisions: 'crash', sensors: false,
    deadzone: 0.06, expo: 0.2, rthAlt: 30, maxAlt: 120, view: 'fpv', markDrone: true, showSticks: true, tod: 'day',
    quality: U.quality, touch: 'auto',
    model: 'mini', speedsBy: {}, hud: 'full', gpsReal: 'real', linkReal: 'real',
    sound: 'real', volume: 70, beeps: true, batt: 'off', battMin: 0, battLow: 30, battRth: true,
    magReal: 'real', range: 1500, vidLag: 'real', maxDist: 0,
    show: { state: true, mode: true, gps: true, sig: true, batt: true, wind: true, radar: true, alt: true, dist: true, hs: true, vs: true, gimbal: true },
  };
  const stored = Store.get('settings', {});
  const settings = Object.assign({}, DEFAULTS, stored);
  settings.show = Object.assign({}, DEFAULTS.show, stored.show || {});
  if (stored.gpsReal === 'perfect' && stored.magReal == null) settings.magReal = 'perfect'; // antes era um ajuste só
  // versão anterior guardava as velocidades sem o modelo (era o Mini)
  if (settings.speeds && Object.keys(settings.speeds).length && !Object.keys(settings.speedsBy).length) settings.speedsBy = { mini: settings.speeds };
  delete settings.speeds;
  if (!Sim.MODELS[settings.model]) settings.model = 'mini';
  const saveSettings = () => Store.set('settings', settings);
  const speedsOf = () => (settings.speedsBy[settings.model] = settings.speedsBy[settings.model] || {});

  /* ---------------- cena ---------------- */
  const canvas = $('view');
  const QUAL = U.quality;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUAL === 'alto' });
  renderer.setPixelRatio(QUAL === 'alto' ? Math.min(2, window.devicePixelRatio || 1) : QUAL === 'medio' ? 1 : 0.8);
  const FAR = QUAL === 'alto' ? 4000 : QUAL === 'medio' ? 2500 : 1500, FOGK = QUAL === 'alto' ? 1 : QUAL === 'medio' ? 0.8 : 0.55;
  const SKY_R = Math.min(2600, FAR * 0.85), SK = SKY_R / 2600;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa9cbe6);
  scene.fog = new THREE.Fog(0xa9cbe6, 250, 1400);
  const hemi = new THREE.HemisphereLight(0xeaf4ff, 0x4d5a3a, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.65);
  sun.position.set(200, 400, 150);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, FAR);

  /* ---- céu (degradê), estrelas e lua; mudam com a hora do dia ---- */
  const skyGeo = new THREE.SphereGeometry(SKY_R, 32, 16);
  const skyCol = new Float32Array(skyGeo.attributes.position.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCol, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  const starPos = [];
  for (let i = 0; i < 1500; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    if (u < 0.06) continue;
    starPos.push(Math.cos(a) * r * 2400 * SK, u * 2400 * SK, Math.sin(a) * r * 2400 * SK);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }));
  scene.add(stars);
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: U.glowTexture('rgba(255,255,245,1)', 'rgba(220,230,255,.25)'), fog: false, depthWrite: false, transparent: true }));
  moon.scale.set(260 * SK, 260 * SK, 1);
  scene.add(moon);
  const TODS = {
    day:   { hor: 0xd3e6f3, zen: 0x6aa3d8, fog: [250, 1400], hemi: [0xeaf4ff, 0x4d5a3a, 0.85], sun: [0xffffff, 0.65, 200, 400, 150], stars: 0 },
    dusk:  { hor: 0xf3a66b, zen: 0x37476f, fog: [200, 1200], hemi: [0xffd7b8, 0x3d3a40, 0.55], sun: [0xffa060, 0.8, -400, 70, 120], stars: 0.35 },
    night: { hor: 0x1b2440, zen: 0x03050b, fog: [130, 950], hemi: [0x5a6a95, 0x14181e, 0.34], sun: [0xaec6ff, 0.22, -200, 300, -300], stars: 1 },
  };
  const H = new THREE.Color(), Z = new THREE.Color(), K = new THREE.Color();
  U.TOD.on((mode) => {
    const t = TODS[mode];
    H.setHex(t.hor); Z.setHex(t.zen);
    const p = skyGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / SKY_R;
      K.copy(H).lerp(Z, Math.pow(Math.max(0, y), 0.6));
      skyCol[i * 3] = K.r; skyCol[i * 3 + 1] = K.g; skyCol[i * 3 + 2] = K.b;
    }
    skyGeo.attributes.color.needsUpdate = true;
    scene.background.setHex(t.hor);
    scene.fog.color.setHex(t.hor); scene.fog.near = t.fog[0] * FOGK; scene.fog.far = Math.min(t.fog[1] * FOGK, FAR * 0.95);
    hemi.color.setHex(t.hemi[0]); hemi.groundColor.setHex(t.hemi[1]); hemi.intensity = t.hemi[2];
    sun.color.setHex(t.sun[0]); sun.intensity = t.sun[1]; sun.position.set(t.sun[2], t.sun[3], t.sun[4]);
    stars.visible = t.stars > 0; stars.material.opacity = t.stars;
    moon.visible = mode === 'night';
  });
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const world = World.build(scene);
  Exercises.init(scene, world);
  const vis = makeDrone();
  scene.add(vis.group);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  /* ---------------- estado ---------------- */
  const drone = Sim.createDrone(world.home);
  const nav = NavEnv.create(world);
  drone.mode = Store.get('mode', 'normal');
  let randomDir = Math.floor(Math.random() * 8) * 45;
  const env = {
    wind: Sim.createWind({ speed: settings.wind, dirFrom: 0, gust: settings.gust / 100 }),
    obstacles: world.obstacles, collisions: settings.collisions, maxAlt: settings.maxAlt, rthAlt: settings.rthAlt, turbulence: settings.turb,
    nav: nav.st,
  };
  function applySettings() {
    env.wind.speed = settings.wind;
    env.wind.gust = settings.gust / 100;
    env.wind.dirFrom = settings.windDir === 'rand' ? randomDir : +settings.windDir;
    env.collisions = settings.collisions;
    env.maxAlt = settings.maxAlt;
    env.rthAlt = settings.rthAlt;
    env.turbulence = settings.turb;
    Sim.setModel(settings.model);
    Sim.setSpeeds(speedsOf());
    if (U.TOD.mode !== settings.tod) U.TOD.apply(settings.tod);
    document.body.classList.toggle('hud-min', settings.hud === 'min');
    document.body.classList.toggle('hud-none', settings.hud === 'none');
    for (const k of Object.keys(DEFAULTS.show)) document.body.classList.toggle('hide-' + k, !settings.show[k]);
    document.body.classList.toggle('batt-off', settings.batt !== 'on');
    document.body.classList.toggle('link-off', settings.linkReal !== 'real');
    env.battery = settings.batt === 'on' ? { capS: battMinutes() * 60, low: settings.battLow, smartRth: settings.battRth } : null;
    env.maxDist = settings.maxDist;
  }
  function battMinutes() { return settings.battMin > 0 ? settings.battMin : Sim.MODELS[settings.model].flightMin; }
  applySettings();

  let view = settings.view;
  let gimbal = -10 * DEG, camYaw = drone.heading;
  let paused = true, started = false, crashWhy = '';
  const fired = {};
  const pending = { takeoff: false, rth: false, stop: false, csc: false };
  let windShown = { x: 0, z: 0 };
  let nearest = null;
  let wizard = null;
  // poses recentes do drone: a câmera do drone mostra a imagem com atraso (transmissão)
  const poses = [];
  let frameNow = 0, lastRender = 0;
  function delayedPose(t) {
    for (let i = poses.length - 1; i >= 0; i--) {
      const a = poses[i];
      if (a.t <= t) {
        const b = poses[i + 1];
        if (!b) return a;
        const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, h: a.h + Sim.angDiff(b.h, a.h) * k, g: a.g + (b.g - a.g) * k };
      }
    }
    return poses[0] || { x: drone.pos.x, y: drone.pos.y, z: drone.pos.z, h: drone.heading, g: gimbal };
  }

  function resetFlight() {
    Exercises.start(Exercises.type(), world);
    const home = Exercises.startPos() || world.home;
    Sim.resetDrone(drone, home);
    world.pilot = { x: home.x - Math.sin(home.heading) * 7, y: (home.y || 0) + 1.7, z: home.z + Math.cos(home.heading) * 7 };
    drone.mode = Store.get('mode', drone.mode);
    if (settings.windDir === 'rand') randomDir = Math.floor(Math.random() * 8) * 45;
    applySettings();
    env.wind.g.x = env.wind.g.y = env.wind.g.z = 0;
    NavEnv.reset(nav); env.nav = nav.st; poses.length = 0;
    gimbal = -10 * DEG; camYaw = drone.heading; crashWhy = '';
    snapCamera();
  }
  function startExercise(t) {
    Exercises.start(t, world);
    view = settings.view;
    resetFlight();
    started = true;
    closeMenu();
    HUD.toast(Exercises.name() + ' — ligue os motores (CSC) ou segure Decolar', 4);
    if (Touch.state.visible) { // tela cheia e deitado no celular
      try { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen).call(el); } catch (e) { /* ignora */ }
      try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignora */ }
    }
  }

  /* ---------------- drone 3D ---------------- */
  function makeDrone() {
    const group = new THREE.Group();
    const gray = new THREE.MeshLambertMaterial({ color: 0xcfd3d6 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x2b2f33 });
    const main = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), gray); main.scale.set(0.052, 0.032, 0.112); group.add(main);
    const top = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), gray); top.scale.set(0.04, 0.02, 0.075); top.position.set(0, 0.025, 0.015); group.add(top);
    const cam = new THREE.Mesh(new THREE.SphereGeometry(0.019, 16, 12), dark); cam.position.set(0, -0.015, -0.105); group.add(cam);
    const arms = [[-0.11, 0.02, -0.09, true], [0.11, 0.02, -0.09, true], [-0.115, 0.0, 0.095, false], [0.115, 0.0, 0.095, false]];
    const props = [], discs = [], rear = [], glows = [];
    const glowTex = U.glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,.3)');
    arms.forEach(([x, y, z, front]) => {
      const len = Math.hypot(x, z);
      const armG = new THREE.CylinderGeometry(0.008, 0.009, len, 10); armG.rotateX(Math.PI / 2);
      const arm = new THREE.Mesh(armG, gray);
      arm.position.set(x / 2, y, z / 2); arm.rotation.y = Math.atan2(x, z); group.add(arm);
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 10), dark); motor.position.set(x, y + 0.012, z); group.add(motor);
      const propG = new THREE.SphereGeometry(1, 12, 6); propG.scale(0.075, 0.003, 0.009);
      const prop = new THREE.Mesh(propG, dark); prop.position.set(x, y + 0.025, z); group.add(prop); props.push(prop);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.002, 24), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false }));
      disc.position.copy(prop.position); group.add(disc); discs.push(disc);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), new THREE.MeshBasicMaterial({ color: front ? 0xff2020 : 0x20ff40 }));
      led.position.set(x, y - 0.012, z + (front ? -0.012 : 0.012)); group.add(led);
      if (!front) rear.push(led);
      // brilho das luzes (aparece de longe no entardecer e à noite)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: front ? 0xff3030 : 0x30ff50, sizeAttenuation: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
      glow.scale.set(0.022, 0.022, 1); glow.position.copy(led.position);
      group.add(glow); glows.push({ s: glow, front });
    });
    return { group, props, discs, rear, glows };
  }

  const UP = new THREE.Vector3(0, 1, 0), TV = new THREE.Vector3(), qT = new THREE.Quaternion(), qY = new THREE.Quaternion(), qC = new THREE.Quaternion(), EU = new THREE.Euler();
  let propAng = 0, blink = 0;
  function updateVisuals(dt) {
    const g = vis.group;
    g.position.set(drone.pos.x, drone.pos.y + 0.035, drone.pos.z);
    qT.setFromUnitVectors(UP, TV.set(drone.up.x, drone.up.y, drone.up.z).normalize());
    qY.setFromAxisAngle(UP, -drone.heading);
    g.quaternion.copy(qT).multiply(qY);
    if (drone.state === 'crashed') { qC.setFromEuler(EU.set(drone.crashRot.x, 0, drone.crashRot.z)); g.quaternion.multiply(qC); }
    propAng += drone.rotor * 90 * dt;
    vis.props.forEach((p, i) => { p.rotation.y = (i === 0 || i === 3 ? 1 : -1) * propAng + i; });
    vis.discs.forEach((d) => { d.material.opacity = drone.rotor > 0 ? 0.22 : 0; });
    blink += dt;
    const on = (blink % 1) < 0.5;
    vis.rear.forEach((l) => { l.visible = drone.state === 'off' ? true : on; l.material.color.setHex(drone.nav !== 'atti' ? 0x20ff40 : 0xffd020); });
    const dark = U.TOD.mode !== 'day';
    vis.glows.forEach((gl) => {
      gl.s.visible = dark && (gl.front || drone.state === 'off' || on);
      if (!gl.front) gl.s.material.color.setHex(drone.nav !== 'atti' ? 0x30ff50 : 0xffd030);
    });
    g.visible = view !== 'fpv';
    const agl = Math.max(0, drone.pos.y - drone.groundY);
    shadow.position.set(drone.pos.x, drone.groundY + 0.03, drone.pos.z);
    shadow.visible = view !== 'fpv'; // a câmera do drone não vê a própria sombra de tão perto
    shadow.material.opacity = 0.4 * Math.max(0.1, 1 - agl / 25);
    const sc = 1 + agl * 0.03; shadow.scale.set(sc, sc, sc);
    world.windsock.update(Sim.windAt(env.wind, { x: 4, y: 4, z: 3 }, 1));
  }

  /* ---------------- câmeras ---------------- */
  const camTarget = new THREE.Vector3();
  const FOV = { fpv: 55, pilot: 50, chase: 60 };
  function snapCamera() { placeCamera(1, true); }
  function placeCamera(dt, snap) {
    const p = drone.pos;
    const near = view === 'fpv' ? 0.03 : 0.1;
    if (camera.fov !== FOV[view] || camera.near !== near) { camera.fov = FOV[view]; camera.near = near; camera.updateProjectionMatrix(); }
    if (view === 'fpv') {
      const lag = !snap ? nav.st.latency * 1000 : 0;
      const P = lag > 0 && poses.length ? delayedPose(frameNow - lag) : { x: p.x, y: p.y, z: p.z, h: drone.heading, g: gimbal };
      camYaw = snap ? P.h : Sim.angDiff(camYaw + Sim.angDiff(P.h, camYaw) * Math.min(1, dt * 9), 0);
      const fx = Math.sin(P.h), fz = -Math.cos(P.h);
      camera.position.set(P.x + fx * 0.1, P.y + 0.045, P.z + fz * 0.1);
      camera.rotation.set(P.g, -camYaw, 0, 'YXZ');
    } else if (view === 'chase') {
      const fx = Math.sin(drone.heading), fz = -Math.cos(drone.heading);
      TV.set(p.x - fx * 4.5, p.y + 1.6, p.z - fz * 4.5);
      if (TV.y < drone.groundY + 0.4) TV.y = drone.groundY + 0.4;
      if (snap) camera.position.copy(TV); else camera.position.lerp(TV, 1 - Math.exp(-dt * 4));
      // se tiver parede/árvore entre o drone e a câmera, chega a câmera mais perto
      const ox = p.x, oy = p.y + 0.3, oz = p.z;
      const cxp = camera.position.x, cyp = camera.position.y, czp = camera.position.z;
      let free = 0.06;
      for (let k = 1; k <= 14; k++) {
        const t = k / 14, q = { x: ox + (cxp - ox) * t, y: oy + (cyp - oy) * t, z: oz + (czp - oz) * t };
        if (q.y < Sim.groundY(env.obstacles, q.x, q.z, q.y) + 0.15 || Sim.collide(env.obstacles, q, 0.3)) break;
        free = t;
      }
      if (free < 1) camera.position.set(ox + (cxp - ox) * free, oy + (cyp - oy) * free, oz + (czp - oz) * free);
      camTarget.set(p.x, p.y + 0.3, p.z);
      camera.lookAt(camTarget);
    } else {
      const pl = world.pilot;
      camera.position.set(pl.x, pl.y, pl.z);
      TV.set(p.x, p.y + 0.05, p.z);
      if (snap) camTarget.copy(TV); else camTarget.lerp(TV, 1 - Math.exp(-dt * 10));
      camera.lookAt(camTarget);
    }
    camera.updateMatrixWorld();
  }

  /* ---------------- comandos ---------------- */
  const VIEWS = ['fpv', 'pilot', 'chase'];
  function holdAction(inp, id, secs) {
    const b = inp.btn[id];
    if (!b.down) { fired[id] = false; return { fire: false, p: 0 }; }
    if (fired[id]) return { fire: false, p: 0 };
    if (b.hold >= secs) { fired[id] = true; return { fire: true, p: 1 }; }
    return { fire: false, p: b.hold / secs };
  }
  function handleActions(inp, dt) {
    const b = inp.btn;
    let hold = null;
    if (b.view.edge) { view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]; snapCamera(); }
    if (b.mode.edge) {
      const i = Sim.MODE_ORDER.indexOf(drone.mode);
      drone.mode = Sim.MODE_ORDER[(i + 1) % Sim.MODE_ORDER.length];
      Store.set('mode', drone.mode);
      HUD.toast('Modo ' + Sim.MODES[drone.mode].name);
    }
    if (b.atti.edge) {
      drone.gps = !drone.gps; drone.hold = null;
      HUD.toast(drone.gps ? 'ATTI forçado desligado: o drone volta a segurar a posição' : 'ATTI forçado (treino): o drone vai com o vento', 3);
    }
    if (b.clean.edge) {
      settings.hud = { full: 'min', min: 'none', none: 'full' }[settings.hud] || 'full';
      saveSettings(); applySettings(); $('sHud').value = settings.hud;
      HUD.toast({ full: 'Informações completas', min: 'Tela mínima', none: 'Só a imagem' }[settings.hud], 1.5);
    }
    const linkOk = !nav.st.lost;
    if (b.gimbalUp.down && linkOk) gimbal += 40 * DEG * dt;
    if (b.gimbalDown.down && linkOk) gimbal -= 40 * DEG * dt;
    gimbal = Sim.clamp(gimbal, -90 * DEG, 20 * DEG);
    if (b.stop.edge) pending.stop = true;
    if (b.tod.edge) {
      settings.tod = { day: 'dusk', dusk: 'night', night: 'day' }[settings.tod] || 'day';
      saveSettings(); applySettings(); $('sTod').value = settings.tod;
      HUD.toast({ day: 'Dia', dusk: 'Entardecer', night: 'Noite' }[settings.tod]);
    }
    if (inp.cscEdge) pending.csc = true;

    const ground = drone.state === 'off' || drone.state === 'idle';
    const tk = holdAction(inp, 'takeoff', 1);
    if (tk.fire) pending.takeoff = true;
    else if (tk.p > 0 && drone.state !== 'crashed') hold = { text: ground ? 'Segure para decolar' : drone.state === 'landing' ? 'Segure para cancelar o pouso' : 'Segure para pousar', p: tk.p };
    const rh = holdAction(inp, 'rth', 1);
    if (rh.fire && !ground) pending.rth = true;
    else if (rh.p > 0 && !ground && drone.state !== 'crashed') hold = { text: 'Segure para voltar para casa', p: rh.p };
    if ((drone.state === 'crashed' || drone.state === 'off') && b.reset.edge) { resetFlight(); fired.reset = true; }
    else {
      const rs = holdAction(inp, 'reset', 1);
      if (rs.fire) resetFlight();
      else if (rs.p > 0) hold = { text: 'Segure para recomeçar', p: rs.p };
    }
    return hold;
  }

  function flushEvents() {
    for (const e of drone.events) {
      if (e.type === 'crash') { crashWhy = e.msg; Sound.crash(settings); }
      else if (e.msg && e.type !== 'landed') HUD.toast(e.msg, e.type === 'collision' ? 1.5 : 2.5);
      const r = Exercises.onEvent(e, drone);
      if (r) HUD.toast(r.msg, r.big ? 6 : 3);
    }
    drone.events.length = 0;
  }

  /* ---------------- laço ---------------- */
  const STEP = 1 / 200;
  let acc = 0, last = performance.now();
  let lastInput = null;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const wantTouch = !paused && (settings.touch === 'on' || (settings.touch === 'auto' && Touch.isTouchDevice() && !(lastInput && lastInput.connected)));
    Touch.show(wantTouch);
    const inp = Input.poll(dt, settings);
    lastInput = inp;

    if (inp.btn.menu.edge && !Input.isCapturing()) {
      if (paused) { if (started) closeMenu(); } else openMenu();
    }

    let hold = null;
    if (!paused) {
      hold = handleActions(inp, dt);
      env.obstacles = world.obstacles.concat(world.dynamic, Exercises.obstacles());
      // no contra o relógio o sinal não cai (o desafio é a velocidade)
      NavEnv.update(nav, drone, { dt, tod: settings.tod, pilot: world.pilot, gps: settings.gpsReal, mag: settings.magReal,
        link: Exercises.type() === 'timed' ? 'perfect' : settings.linkReal, range: settings.range, lag: settings.vidLag });
      env.nav = nav.st;
      acc += dt;
      while (acc >= STEP) {
        const prev = { x: drone.pos.x, y: drone.pos.y, z: drone.pos.z };
        Sim.windStep(env.wind, STEP);
        Sim.step(drone, STEP, {
          thr: inp.ctl.thr, yaw: inp.ctl.yaw, pitch: inp.ctl.pitch, roll: inp.ctl.roll,
          csc: pending.csc, takeoff: pending.takeoff, rth: pending.rth, stop: pending.stop, linkLost: nav.st.lost,
        }, env);
        pending.csc = pending.takeoff = pending.rth = pending.stop = false;
        const r = Exercises.step(STEP, drone, prev);
        if (r) HUD.toast(r.msg, r.big ? 6 : 2.5);
        flushEvents();
        acc -= STEP;
      }
      // sensores de obstáculo (opcional)
      nearest = null;
      if (settings.sensors && drone.state !== 'crashed') {
        const Q = 2.7;
        const h = Sim.collide(env.obstacles, { x: drone.pos.x, y: drone.pos.y + Sim.BODY_H, z: drone.pos.z }, Q);
        if (h) nearest = Math.max(0, Q - h.depth - Sim.RADIUS);
      }
    }

    world.update(dt, env);
    Exercises.animate(now / 1000);
    frameNow = now;
    poses.push({ t: now, x: drone.pos.x, y: drone.pos.y, z: drone.pos.z, h: drone.heading, g: gimbal });
    while (poses.length > 2 && now - poses[0].t > 1000) poses.shift();
    updateVisuals(dt);
    placeCamera(dt, false);
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    moon.position.set(camera.position.x - 900 * SK, camera.position.y + 1100 * SK, camera.position.z - 1300 * SK);
    // sinal fraco: a imagem da câmera do drone trava; sem sinal fica parada
    let gap = 0;
    if (view === 'fpv' && settings.linkReal === 'real' && Exercises.type() !== 'timed' && started && drone.state !== 'off') {
      if (nav.st.lost) gap = Infinity;
      else if (nav.st.bars <= 1) gap = 180 + Math.random() * 300;
      else if (nav.st.bars === 2) gap = 90;
    }
    if (now - lastRender >= gap) { renderer.render(scene, camera); lastRender = now; }

    // vento mostrado (suavizado)
    const wh = drone.windHere || Sim.windAt(env.wind, drone.pos, 1);
    const kw = Math.min(1, dt / 1.2);
    windShown.x += (wh.x - windShown.x) * kw; windShown.z += (wh.z - windShown.z) * kw;
    const base = Sim.windBase(env.wind);
    const shear = Sim.clamp(Math.pow(Math.max(drone.pos.y, 0.3) / 10, 0.15), 0.45, 1.6);
    const capacity = Sim.capacity(drone.mode), capSport = Sim.capacity('sport');
    // vento contra na volta para casa: velocidade que o drone consegue em Sport
    const hx = drone.home.x - drone.pos.x, hz = drone.home.z - drone.pos.z, homeDist = Math.hypot(hx, hz);
    const along = homeDist > 1 ? (base.x * shear * hx + base.z * shear * hz) / homeDist : 0;
    const homeSpd = Math.min(Sim.MODES.sport.vH, capSport + along);

    // som do drone e bipes
    const airNow = drone.state === 'flying' || drone.state === 'takeoff' || drone.state === 'landing' || drone.state === 'rth';
    let alarm = null;
    if (airNow && !paused) {
      if (env.battery && drone.batt <= 10) alarm = 'crit';
      else if (nav.st.lost) alarm = 'lost';
      else if ((env.battery && drone.batt <= settings.battLow) || (drone.gps && drone.nav === 'atti') || drone.t.sat > 1.5 || drone.distLimited) alarm = 'warn';
    }
    Sound.update({ drone, listener: view === 'chase' ? camera.position : world.pilot, camera, settings, paused, model: Sim.MODELS[settings.model], alarm, dt });

    HUD.update({
      battOn: !!env.battery, battLeft: env.battery ? drone.batt / 100 * env.battery.capS : 0,
      drone, view, wind: windShown, windMean: Math.hypot(base.x, base.z) * shear, capacity, capSport, homeDist, homeSpd, nav: nav.st,
      input: inp, settings, world, camera, target: Exercises.target(), gimbal, dt, hold, crashWhy, nearest,
    });

    if (!paused) return;
    updateMenuLive(inp);
  }

  /* ---------------- menus ---------------- */
  const menu = $('menu');
  const panels = ['pMain', 'pSet', 'pPad', 'pHelp'];
  function showPanel(id) {
    panels.forEach((p) => { $(p).style.display = p === id ? 'block' : 'none'; });
    if (id === 'pPad') buildPadTables();
    if (id !== 'pPad') { Input.cancelCapture(); wizard = null; $('capMsg').textContent = ''; }
  }
  function openMenu() {
    paused = true;
    menu.classList.remove('hidden');
    $('bResume').style.display = started ? 'block' : 'none';
    showPanel('pMain');
  }
  function closeMenu() {
    Input.cancelCapture(); wizard = null;
    paused = false;
    menu.classList.add('hidden');
    last = performance.now(); acc = 0;
  }
  document.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => showPanel(b.dataset.panel)));
  document.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => startExercise(b.dataset.ex)));
  $('bResume').addEventListener('click', closeMenu);

  // ajustes
  const SM_DESC = {
    1: 'Esquerda: frente/trás e girar · Direita: subir/descer e lados',
    2: 'Esquerda: subir/descer e girar · Direita: frente/trás e lados',
    3: 'Esquerda: frente/trás e lados · Direita: subir/descer e girar',
  };
  const refreshers = [];
  function bind(id, key, fmt, parse) {
    const elx = $(id), out = $('o' + id.slice(1));
    const isCheck = elx.type === 'checkbox';
    const show = () => { if (out && fmt) out.textContent = fmt(settings[key]); if (id === 'sStick') $('smDesc').textContent = SM_DESC[settings.stickMode]; };
    const load = () => { if (isCheck) elx.checked = !!settings[key]; else elx.value = settings[key]; show(); };
    load(); refreshers.push(load);
    elx.addEventListener(isCheck ? 'change' : 'input', () => {
      settings[key] = isCheck ? elx.checked : (parse ? parse(elx.value) : elx.value);
      show(); saveSettings(); applySettings(); syncPreset();
    });
  }
  // escolha rápida do realismo
  const PRESETS = {
    real: { sound: 'real', beeps: true, batt: 'on', gpsReal: 'real', magReal: 'real', linkReal: 'real', vidLag: 'real', collisions: 'crash' },
    basic: { sound: 'near', beeps: false, batt: 'off', gpsReal: 'perfect', magReal: 'perfect', linkReal: 'perfect', vidLag: 'off' },
  };
  function presetOf() { for (const k in PRESETS) if (Object.keys(PRESETS[k]).every((a) => settings[a] === PRESETS[k][a])) return k; return 'custom'; }
  function syncPreset() { const e = $('sPreset'); if (e) e.value = presetOf(); }
  function refreshAll() { refreshers.forEach((f) => f()); syncPreset(); }
  const n1 = (v) => (+v).toFixed(1).replace('.', ',');
  bind('sStick', 'stickMode', null, (v) => +v);
  bind('sWind', 'wind', (v) => n1(v) + ' m/s', parseFloat);
  bind('sWindDir', 'windDir', null, (v) => v);
  bind('sGust', 'gust', (v) => v + '%', parseFloat);
  bind('sTurb', 'turb');
  bind('sColl', 'collisions', null, (v) => v);
  bind('sSensors', 'sensors');
  bind('sDead', 'deadzone', (v) => (+v).toFixed(2).replace('.', ','), parseFloat);
  bind('sExpo', 'expo', (v) => (+v).toFixed(2).replace('.', ','), parseFloat);
  bind('sRth', 'rthAlt', (v) => v + ' m', parseFloat);
  bind('sMaxAlt', 'maxAlt', (v) => v + ' m', parseFloat);
  bind('sView', 'view', null, (v) => v);
  bind('sTod', 'tod', null, (v) => v);
  bind('sTouch', 'touch', null, (v) => v);
  bind('sHud', 'hud', null, (v) => v);
  bind('sGpsReal', 'gpsReal', null, (v) => v);
  bind('sLinkReal', 'linkReal', null, (v) => v);
  bind('sModel', 'model', null, (v) => v);
  $('sModel').addEventListener('input', () => { buildSpeedTable(); refreshAll(); });
  bind('sMagReal', 'magReal', null, (v) => v);
  bind('sRange', 'range', (v) => (v >= 1000 ? n1(v / 1000) + ' km' : v + ' m'), parseFloat);
  bind('sLag', 'vidLag', null, (v) => v);
  bind('sSound', 'sound', null, (v) => v);
  bind('sVol', 'volume', (v) => v + '%', parseFloat);
  bind('sBeeps', 'beeps');
  bind('sBatt', 'batt', null, (v) => v);
  bind('sBattMin', 'battMin', (v) => (v > 0 ? v + ' min' : 'do modelo (' + Sim.MODELS[settings.model].flightMin + ' min)'), parseFloat);
  bind('sBattLow', 'battLow', (v) => v + '%', parseFloat);
  bind('sBattRth', 'battRth');
  bind('sMaxDist', 'maxDist', (v) => (v > 0 ? v + ' m' : 'sem limite'), parseFloat);
  $('sPreset').addEventListener('change', () => {
    const p = PRESETS[$('sPreset').value];
    if (p) { Object.assign(settings, p); saveSettings(); applySettings(); }
    refreshAll();
  });
  // o que aparece na tela
  const SHOW_LABELS = { state: 'Estado', mode: 'Modo e visão', gps: 'GPS', sig: 'Sinal', batt: 'Bateria', wind: 'Vento', radar: 'Mapa', alt: 'Altura', dist: 'Distância', hs: 'Vel. horizontal', vs: 'Vel. vertical', gimbal: 'Ângulo da câmera' };
  $('showChecks').innerHTML = Object.keys(SHOW_LABELS).map((k) => '<label><input type="checkbox" data-show="' + k + '"' + (settings.show[k] ? ' checked' : '') + '>' + SHOW_LABELS[k] + '</label>').join('');
  $('showChecks').querySelectorAll('[data-show]').forEach((c) => c.addEventListener('change', () => { settings.show[c.dataset.show] = c.checked; saveSettings(); applySettings(); }));
  syncPreset();
  // qualidade: precisa recarregar para montar o cenário de novo
  $('sQuality').value = settings.quality;
  $('sQuality').addEventListener('change', () => { settings.quality = $('sQuality').value; saveSettings(); location.reload(); });
  // velocidades de cada modo
  const SPEED_KEYS = [['vH', 'Horizontal', 1, 20, 0.5], ['vUp', 'Subida', 0.5, 8, 0.5], ['vDown', 'Descida', 0.5, 6, 0.5], ['yawDeg', 'Giro (°/s)', 10, 250, 5]];
  function speedVal(mode, key) {
    const s2 = speedsOf()[mode] || {};
    if (s2[key] > 0) return s2[key];
    const d = Sim.MODE_DEFAULTS[mode];
    return key === 'yawDeg' ? Math.round(d.yaw / DEG) : d[key];
  }
  function buildSpeedTable() {
    $('speedTitle').textContent = 'Velocidade de cada modo — ' + Sim.MODELS[settings.model].name;
    const tb = $('speedTable').querySelector('tbody');
    tb.innerHTML = Sim.MODE_ORDER.map((md) => '<tr><td><b>' + Sim.MODE_DEFAULTS[md].name + '</b></td>' + SPEED_KEYS.map(([k, , mn, mx, st]) =>
      '<td><input type="number" data-md="' + md + '" data-k="' + k + '" min="' + mn + '" max="' + mx + '" step="' + st + '" value="' + speedVal(md, k) + '"></td>').join('') + '</tr>').join('');
    tb.querySelectorAll('input').forEach((el) => el.addEventListener('change', () => {
      const md = el.dataset.md, k = el.dataset.k, sk = SPEED_KEYS.find((q) => q[0] === k);
      let v = parseFloat(el.value);
      if (!(v > 0)) v = speedVal(md, k);
      v = Math.max(sk[2], Math.min(sk[3], v));
      el.value = v;
      speedsOf()[md] = Object.assign({}, speedsOf()[md], { [k]: v });
      saveSettings(); applySettings();
    }));
  }
  buildSpeedTable();
  $('bSpeedReset').addEventListener('click', () => { settings.speedsBy[settings.model] = {}; saveSettings(); applySettings(); buildSpeedTable(); });
  bind('sMark', 'markDrone');
  bind('sShowSticks', 'showSticks');

  // manete
  function buildPadTables() {
    const ta = $('tAxes').querySelector('tbody'), tb = $('tBtns').querySelector('tbody');
    ta.innerHTML = Input.AXES.map((a) => '<tr><td>' + a.label + '</td><td>' + Input.describe('axis', a.id) + '</td><td><button class="small" data-ax="' + a.id + '">Configurar</button></td></tr>').join('');
    tb.innerHTML = Input.ACTIONS.map((a) => '<tr><td>' + a.label + '</td><td>' + Input.describe('button', a.id) + '</td><td><span class="kbd">' + a.key + '</span></td><td><button class="small" data-bt="' + a.id + '">Mudar</button> <button class="small" data-clr="' + a.id + '">Limpar</button></td></tr>').join('');
    tb.querySelectorAll('[data-clr]').forEach((b) => b.addEventListener('click', () => { Input.clearBinding('button', b.dataset.clr); $('capMsg').textContent = ''; buildPadTables(); }));
    ta.querySelectorAll('[data-ax]').forEach((b) => b.addEventListener('click', () => {
      const a = Input.AXES.find((x) => x.id === b.dataset.ax);
      $('capMsg').textContent = a.ask + '…';
      Input.startCapture('axis', a.id, (ok, moved) => { $('capMsg').textContent = ok ? movedMsg(moved) : 'Manete não encontrada'; buildPadTables(); });
    }));
    tb.querySelectorAll('[data-bt]').forEach((b) => b.addEventListener('click', () => {
      const a = Input.ACTIONS.find((x) => x.id === b.dataset.bt);
      $('capMsg').textContent = 'Aperte o botão para: ' + a.label + '…';
      Input.startCapture('button', a.id, (ok, moved) => { $('capMsg').textContent = ok ? movedMsg(moved) : 'Manete não encontrada'; buildPadTables(); });
    }));
  }
  const movedMsg = (moved) => (moved && moved.length ? 'Tirado de: ' + moved.join(', ') + ' (ficou vazio)' : '');
  $('bResetMap').addEventListener('click', () => { Input.resetMap(); buildPadTables(); });
  $('bWizard').addEventListener('click', () => {
    if (!lastInput || !lastInput.raw) { $('capMsg').textContent = 'Conecte a manete e aperte um botão dela'; return; }
    wizard = { i: 0, rest: lastInput.raw.axes.slice(), waiting: false };
    wizardNext();
  });
  function wizardNext() {
    if (!wizard) return;
    if (wizard.i >= Input.AXES.length) { $('capMsg').textContent = 'Alavancas configuradas! Confira mexendo nelas.'; wizard = null; buildPadTables(); return; }
    const a = Input.AXES[wizard.i];
    $('capMsg').textContent = (wizard.i + 1) + '/4 — ' + a.ask + ' (até o fim) e solte';
    Input.startCapture('axis', a.id, (ok) => {
      if (!ok || !wizard) { wizard = null; return; }
      wizard.i++; wizard.waiting = true;
      $('capMsg').textContent = 'Solte a alavanca…';
      buildPadTables();
    });
  }

  function updateMenuLive(inp) {
    const st = inp.connected
      ? 'Manete conectada: <b>' + escapeHtml(inp.name) + '</b>' + (inp.standard ? ' — botões no padrão Xbox' : ' — modo genérico: confira as alavancas em <b>Manete</b>')
      : 'Nenhuma manete encontrada. Conecte e <b>aperte qualquer botão dela</b>. O teclado também funciona.';
    const cls = 'status ' + (inp.connected ? 'ok' : 'no');
    for (const id of ['padStatus', 'padStatus2']) { const e = $(id); if (e.innerHTML !== st) { e.innerHTML = st; e.className = cls; } }
    if ($('pPad').style.display !== 'none') {
      const ax = $('rawAxes'), bt = $('rawButtons');
      if (inp.raw) {
        if (ax.childElementCount !== inp.raw.axes.length * 3) {
          ax.innerHTML = inp.raw.axes.map((v, i) => '<span>Eixo ' + i + '</span><div class="bar"><i></i></div><span></span>').join('');
        }
        inp.raw.axes.forEach((v, i) => {
          const bar = ax.children[i * 3 + 1].firstChild, lab = ax.children[i * 3 + 2];
          const x = Math.max(-1, Math.min(1, v));
          bar.style.left = (x < 0 ? 50 + x * 50 : 50) + '%';
          bar.style.width = Math.abs(x) * 50 + '%';
          lab.textContent = x.toFixed(2);
        });
        if (bt.childElementCount !== inp.raw.buttons.length) bt.innerHTML = inp.raw.buttons.map((v, i) => '<span>' + i + '</span>').join('');
        inp.raw.buttons.forEach((v, i) => { bt.children[i].className = v > 0.5 ? 'on' : ''; });
        if (wizard && wizard.waiting) {
          const rested = inp.raw.axes.every((v, i) => Math.abs(v - (wizard.rest[i] || 0)) < 0.25);
          if (rested) { wizard.waiting = false; wizardNext(); }
        }
      } else { ax.innerHTML = ''; bt.innerHTML = ''; }
    }
  }
  function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // início
  Touch.init();
  Touch.labels(settings.stickMode);
  $('sStick').addEventListener('change', () => Touch.labels(settings.stickMode));
  Exercises.start('free', world);
  snapCamera();
  openMenu();
  requestAnimationFrame(frame);
  window.__sim = { drone, env, settings, world, renderer, nav, applySettings }; // para testes
})();
