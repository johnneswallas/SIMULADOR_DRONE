/* Laço principal: física, câmeras, comandos e menus. (async: o mapa é montado em etapas, com a tela de carregamento) */
(async function () {
  'use strict';
  const DEG = Sim.DEG;
  const $ = (id) => document.getElementById(id);

  /* ---------------- ajustes ---------------- */
  const DEFAULTS = {
    stickMode: 2, wind: 4, windDir: 'rand', gust: 30, turb: true, collisions: 'crash', sensors: false,
    deadzone: 0.06, expo: 0.2, rthAlt: 100, maxAlt: 120, view: 'fpv', markDrone: true, showSticks: true, tod: 'day',
    quality: U.quality, touch: 'auto', sight: 'auto', sharp: 'normal', menuOut: true, autoRes: true,
    model: 'mini', speedsBy: {}, hud: 'full', gpsReal: 'real', linkReal: 'real',
    sound: 'real', spk: 'auto', motorSnd: 'helice', volume: 70, beeps: true, batt: 'off', battMin: 0, battLow: 30, battRth: true,
    magReal: 'real', range: 1500, vidLag: 'real', maxDist: 0,
    grip: 'real', avoid: 'brake', hostile: true, djiLoad: 'none',
    fpvMode: 'acro', fpvThr: 'center', fpvRate: 520, fpvCenter: 140, fpvExpo: 0.45, fpvTilt: 30, fpvFov: 100, fpvLoad: 'warhead', fpvBatt: 'liion', fpvLink: 'radio', fpvInfBatt: false, fpvInfLink: false, fpvNoCrash: false, hands: true, menuOk: 0, menuBack: 1, padGlyphs: 'ps', spot: null,
    show: { state: true, mode: true, gps: true, sig: true, batt: true, obs: true, wind: true, radar: true, alt: true, dist: true, hs: true, vs: true, gimbal: true, cam: true, btns: true },
  };
  const stored = Store.get('settings', {});
  const settings = Object.assign({}, DEFAULTS, stored);
  settings.show = Object.assign({}, DEFAULTS.show, stored.show || {});
  if (stored.gpsReal === 'perfect' && stored.magReal == null) settings.magReal = 'perfect'; // antes era um ajuste só
  // versão anterior guardava as velocidades sem o modelo (era o Mini)
  if (settings.speeds && Object.keys(settings.speeds).length && !Object.keys(settings.speedsBy).length) settings.speedsBy = { mini: settings.speeds };
  delete settings.speeds;
  if (!Sim.MODELS[settings.model]) settings.model = 'mini';
  // versão 6: altura de volta padrão da DJI (100 m); os modelos mudaram, as velocidades salvas voltam ao padrão
  if (!stored.v6) { if (stored.rthAlt === 30 || stored.rthAlt == null) settings.rthAlt = 100; settings.speedsBy = {}; settings.v6 = true; }
  const saveSettings = () => Store.set('settings', settings);
  const speedsOf = () => (settings.speedsBy[settings.model] = settings.speedsBy[settings.model] || {});

  /* ---------------- cena ---------------- */
  const canvas = $('view');
  const QUAL = U.quality;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUAL === 'alto' });
  // nitidez "alta": desenha com mais pontos (fica menos serrilhado, custa mais para a placa de vídeo)
  // celular no Alto: 1,5× (2× desenhava ~1800×800 e pesava muito na placa de vídeo); Nitidez Alta volta a 2×
  // resScale: resolução automática (só celular): baixa um pouco quando os quadros caem
  let resScale = 1;
  const pixelRatio = () => resScale * (settings.sharp === 'alta' ? (QUAL === 'alto' ? Math.min(U.phone ? 2 : 2.5, window.devicePixelRatio || 1) : QUAL === 'medio' ? 1.5 : 1.25)
    : QUAL === 'alto' ? Math.min(U.phone ? 1.5 : 2, window.devicePixelRatio || 1) : QUAL === 'medio' ? 1 : 0.8);
  renderer.setPixelRatio(pixelRatio());
  const FAR = QUAL === 'alto' ? 4000 : QUAL === 'medio' ? 2500 : 1500, FOGK = QUAL === 'alto' ? 1 : QUAL === 'medio' ? 0.8 : 0.38;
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
  /* alcance da visão (neblina): o que fica além dela não é desenhado nem se mexe — mais perto = mais rápido.
     auto: Normal no Leve, Máximo no Médio e no Alto. Os metros são do dia; entardecer e noite fecham proporcionalmente. */
  const SIGHT = { curto: 220, normal: 300, longe: 500 };
  function setFog(t) {
    const max = Math.min(t.fog[1] * FOGK, FAR * 0.95);
    const pick = settings.sight === 'auto' ? (QUAL === 'leve' ? 'normal' : 'max') : settings.sight;
    const far = SIGHT[pick] ? Math.min(max, SIGHT[pick] * t.fog[1] / 1400) : max;
    scene.fog.far = far; scene.fog.near = Math.min(t.fog[0] * FOGK, far * t.fog[0] / t.fog[1]);
  }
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
    scene.fog.color.setHex(t.hor); setFog(t);
    hemi.color.setHex(t.hemi[0]); hemi.groundColor.setHex(t.hemi[1]); hemi.intensity = t.hemi[2];
    sun.color.setHex(t.sun[0]); sun.intensity = t.sun[1]; sun.position.set(t.sun[2], t.sun[3], t.sun[4]);
    stars.visible = t.stars > 0; stars.material.opacity = t.stars;
    moon.visible = mode === 'night';
  });
  /* resolução automática (celular): mede os quadros por segundo em janelas de 2 s durante o voo.
     Abaixo de 40: baixa 10% (até 70%). Acima de 56 por 10 s seguidos: sobe 10% de volta. */
  const ar = { t0: 0, n: 0, good: 0 };
  function autoRes() {
    const now = performance.now();
    if (!U.phone || !settings.autoRes || paused || Bench.running()) { ar.t0 = 0; if (resScale !== 1 && (!settings.autoRes || !U.phone || Bench.running())) { resScale = 1; renderer.setPixelRatio(pixelRatio()); resize(); } return; }
    if (!ar.t0) { ar.t0 = now; ar.n = 0; return; }
    ar.n++;
    if (now - ar.t0 < 2000) return;
    const fps = ar.n * 1000 / (now - ar.t0); ar.t0 = now; ar.n = 0;
    let ns = resScale;
    if (fps < 40) { ar.good = 0; ns = Math.max(0.7, resScale - 0.1); }
    else if (fps > 56) { if (++ar.good >= 5) { ar.good = 0; ns = Math.min(1, resScale + 0.1); } }
    else ar.good = 0;
    if (Math.abs(ns - resScale) > 1e-3) { resScale = ns; renderer.setPixelRatio(pixelRatio()); resize(); }
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const preWorld = new Set(scene.children);
  const LD = window.Loader || { set() {}, done() {}, done_: false };
  const world = await World.buildAsync(scene, (f, t) => LD.set(0.3 + 0.5 * f, t));
  LD.set(0.82, 'Juntando as peças do mapa'); await U.frame();
  const worldRoots = scene.children.filter((o) => !preWorld.has(o));
  Batch.init(scene, worldRoots); // peças fixas do mapa viram lotes (menos chamadas de desenho)
  Lod.mergeLines(scene); // fios soltos viram poucos lotes
  if (U.phone) { // celular: fios e faixas das ruas somem aos poucos de longe (de longe viram "escadinha")
    const faded = new Set();
    scene.children.forEach((o) => {
      if ((o.userData.wires || o.userData.paint) && !faded.has(o.material)) { faded.add(o.material); Lod.fadeFar(o.material, o.userData.wires ? 60 : 45, o.userData.wires ? 140 : 110); }
    });
  }
  await U.frame();
  Lod.splitStatic(scene, [sky, world.groundMesh]); // malhas fixas grandes em pedaços de 200 m (só desenha o que está na tela e perto)
  Lod.sizeCull(scene, [sky, world.groundMesh]); // objetos pequenos somem quando ficam minúsculos na tela
  Exercises.init(scene, world);
  scene.add(camera);
  const pilotFig = PilotFig.build(scene, QUAL);
  camera.add(pilotFig.hands);
  const fpvCam = new THREE.PerspectiveCamera(55, 320 / 150, 0.05, FAR * 0.6); // imagem da tela do celular
  // base de pouso portátil (onde você escolheu decolar)
  const homePad = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshBasicMaterial({ transparent: true, map: new THREE.CanvasTexture(U.canvas(128, 128, (g) => {
    g.fillStyle = '#f07a1a'; g.beginPath(); g.arc(64, 64, 63, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 64px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 64, 68);
  })) }));
  homePad.rotation.x = -Math.PI / 2; homePad.visible = false; scene.add(homePad);
  let chosenSpot = null;
  // um modelo 3D por tipo de drone; o certo aparece conforme o modelo escolhido
  const visuals = { fold: makeDrone() };
  const glowTex5 = U.glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,.3)');
  for (const k of ['duct', 'matrice', 'agras']) visuals[k] = Craft[k](glowTex5);
  Object.values(visuals).forEach((v) => { v.group.visible = false; scene.add(v.group); });
  let vis = visuals.fold;
  function pickVisual() {
    const md = Sim.MODELS[settings.model] || {};
    const nv = visuals[md.kind] || visuals.fold;
    if (nv !== vis) { vis.group.visible = false; vis = nv; }
  }
  // pulverização (drone agrícola): gotas saindo dos bicos, com o vento e o ar das hélices
  function spray(dt) {
    if (!drone.spray || !window.Dust || drone.state === 'crashed') return;
    const agl = Math.max(0, drone.pos.y - drone.groundY);
    const cs = Math.cos(drone.heading), sn = Math.sin(drone.heading);
    for (const [bx, bz] of [[-0.9, 0.9], [0.9, 0.9], [-0.9, -0.9], [0.9, -0.9]]) {
      const x = drone.pos.x + bx * cs - bz * sn, z = drone.pos.z + bx * sn + bz * cs;
      Dust.emit(x, drone.pos.y + 0.9, z, 40 * dt, { color: 0xe8f0f4, size: 0.25, grow: 1.6, spread: 0.6, up: -Math.min(6, 2 + agl), out: 1.2, life: Math.min(2.5, 0.4 + agl * 0.25), alpha: 0.35, g: 3, drag: 0.8, vx: drone.vel.x * 0.7, vz: drone.vel.z * 0.7 });
    }
  }
  const fvis = Fpv.buildVisual();
  scene.add(fvis.group);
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
    obstacles: world.obstacles, index: world.index, dynamic: world.dynamic, collisions: settings.collisions, maxAlt: settings.maxAlt, rthAlt: settings.rthAlt, turbulence: settings.turb,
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
    env.grip = settings.grip;
    Fpv.configure(settings);
    // trocou de drone: começa um voo novo com o drone certo (física, bateria e tela são outras)
    if (lastModel && lastModel !== settings.model) { lastModel = settings.model; lastLoad = settings.djiLoad; resetFlight(); HUD.toast('Drone trocado: ' + Sim.MODELS[settings.model].short + ' (voo novo)', 2); }
    else if (lastLoad != null && lastLoad !== settings.djiLoad) { lastLoad = settings.djiLoad; resetFlight(); }
    lastModel = settings.model; lastLoad = settings.djiLoad;
    pickVisual();
    const tk = (Sim.MODELS[settings.model] || {}).tank;
    $('tankInfo').style.display = tk ? '' : 'none';
    document.body.classList.toggle('craft-fpv', isFpv());
    document.body.classList.toggle('model-fpv', isFpv());
  }
  function startHint() { return isFpv() ? 'FPV: aperte Decolar (T / botão A) para ARMAR; ACRO sem estabilização. Botão de modo (M) troca para ANGLE' : 'Ligue os motores (CSC) ou segure Decolar'; }
  let lastModel = null, lastLoad = null;
  /* ---- carga do drone DJI (zona de guerra): granadas para soltar ou carga kamikaze ---- */
  const BOMBS = { mini: 1, avata: 1, air: 2, mavic: 3, m350: 6 }, GREN_KG = 0.25, BOOM_KG = 0.4;
  function loadPayload() {
    drone.pay = 0; drone.bombs = 0;
    if (isFpv() || djiLoad() === 'none') return;
    const md = Sim.MODELS[settings.model];
    if (djiLoad() === 'drop') { drone.bombs = BOMBS[settings.model] || 0; drone.pay = drone.bombs * GREN_KG; }
    else if (md.kg) drone.pay = BOOM_KG;
    if (!drone.pay) { HUD.toast(md.short + ' não leva carga', 2.5); return; }
    const m0 = md.kg || 1, r = (m0 + drone.pay) / m0;
    const txt = djiLoad() === 'drop' ? drone.bombs + (drone.bombs > 1 ? ' granadas' : ' granada') + ' (' + fmtKg(drone.pay) + ')' : 'carga kamikaze de ' + fmtKg(drone.pay);
    HUD.toast(md.short + ' com ' + txt + (r > 1.9 ? ': pesado demais, quase não sobe' : r > 1.35 ? ': bem mais lento e gasta mais bateria' : '') + '. Só funciona na zona de guerra.', 4);
  }
  // reabastecer: pousado com os motores desligados perto do ponto de decolagem (ou num bunker seguro da zona de guerra)
  let refT = 0, refMsgT = 0;
  function refill(dt) {
    if (isFpv() || drone.state !== 'off' || !started) { refT = 0; return; }
    const md = Sim.MODELS[settings.model] || {};
    const near = Math.hypot(drone.pos.x - drone.home.x, drone.pos.z - drone.home.z) < 8 || (world.war && world.war.inSafe && world.war.inSafe(drone.pos.x, drone.pos.z));
    if (!near) return;
    refMsgT -= dt;
    if (md.tank && drone.load != null && drone.load < md.tank - 0.01) { // bomba de abastecimento: ~4 L/s
      drone.load = Math.min(md.tank, drone.load + 4 * dt);
      if (refMsgT <= 0) { HUD.toast('Abastecendo o tanque: ' + Math.round(drone.load) + ' de ' + md.tank + ' L', 1.2); refMsgT = 1; }
      return;
    }
    const maxB = djiLoad() === 'drop' ? BOMBS[settings.model] || 0 : 0;
    if (maxB && drone.bombs < maxB) { // uma granada a cada 3 s
      refT += dt;
      if (refT >= 3) { refT = 0; drone.bombs++; drone.pay = drone.bombs * GREN_KG; HUD.toast('Recarregou: ' + drone.bombs + ' de ' + maxB + (maxB > 1 ? ' granadas' : ' granada'), 1.5); }
      else if (refMsgT <= 0) { HUD.toast('Prendendo granada…', 1.2); refMsgT = 1; }
      return;
    }
    if (djiLoad() === 'boom' && !(drone.pay > 0) && md.kg) { refT += dt; if (refT >= 5) { refT = 0; drone.pay = BOOM_KG; HUD.toast('Nova carga kamikaze presa', 1.5); } }
  }
  const fmtKg = (k) => (k < 1 ? Math.round(k * 1000) + ' g' : k.toFixed(1).replace('.', ',') + ' kg');
  const bombs = [], bombGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.1, 8), bombMat = new THREE.MeshLambertMaterial({ color: 0x4d5a3a });
  function dropBomb() {
    if (!War.inArea(drone.pos.x, drone.pos.z)) { HUD.toast('Carga travada: só solta dentro da zona de guerra', 2); return; }
    drone.bombs--; drone.pay = Math.max(0, drone.pay - GREN_KG);
    const m = new THREE.Mesh(bombGeo, bombMat); m.position.set(drone.pos.x, drone.pos.y - 0.05, drone.pos.z); scene.add(m);
    bombs.push({ x: drone.pos.x, y: drone.pos.y - 0.05, z: drone.pos.z, vx: drone.vel.x, vy: drone.vel.y, vz: drone.vel.z, m });
    HUD.toast('Granada solta' + (drone.bombs ? ' (restam ' + drone.bombs + ')' : ' (acabaram)'), 1.5);
  }
  function updateBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      let hit = false;
      for (let k = 0; k < 4 && !hit; k++) { // passos curtos: a granada cai rápido
        const h = dt / 4, sp = Math.hypot(b.vx, b.vy, b.vz), kd = 0.012 * sp; // arrasto pequeno (corpo com aletas)
        b.vx -= kd * b.vx * h; b.vz -= kd * b.vz * h; b.vy -= (Sim.G + kd * b.vy) * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        const obs = Sim.localObstacles(env, b, 4);
        if (Sim.collide(obs, b, 0.05) || b.y <= Sim.groundY(obs, b.x, b.z, b.y + 0.05)) hit = true;
        const w = Sim.waterAt(obs, b.x, b.z); if (w && b.y <= w.y) { hit = true; b.water = true; }
      }
      b.m.position.set(b.x, b.y, b.z); b.m.rotation.x += dt * 2;
      if (!hit && b.y > -50) continue;
      scene.remove(b.m); bombs.splice(i, 1);
      const msg = b.water ? 'caiu na água' : world.war.impact({ x: b.x, y: b.y + 0.1, z: b.z }, { x: b.vx, y: b.vy, z: b.vz }, { radius: 4, small: true });
      HUD.toast('Granada: ' + msg, 4);
      if (window.Dust) Dust.emit(b.x, b.y + 0.2, b.z, 30, { size: 0.8, grow: 3, spread: 0.6, up: 3, out: 3, life: 2.5, alpha: 0.5, color: 0x4a4030 });
      Sfx.cannon(b.x, b.y, b.z);
    }
  }
  // kamikaze: bateu rápido dentro da zona de guerra = detona
  let preSpd = 0;
  function kamikaze(e) {
    if (isFpv() || djiLoad() !== 'boom' || !(drone.pay > 0) || preSpd < 3 || !War.inArea(drone.pos.x, drone.pos.z)) return null;
    drone.pay = 0;
    const msg = world.war.impact({ x: drone.pos.x, y: drone.pos.y + 0.1, z: drone.pos.z }, { x: drone.vel.x, y: drone.vel.y, z: drone.vel.z }, { radius: 3, small: true });
    Sfx.cannon(drone.pos.x, drone.pos.y, drone.pos.z);
    if (window.Dust) Dust.emit(drone.pos.x, drone.pos.y + 0.2, drone.pos.z, 30, { size: 0.8, grow: 3, spread: 0.6, up: 3, out: 3, life: 2.5, alpha: 0.5, color: 0x3a3428 });
    if (e.type !== 'crash') drone.kill = 'DETONOU: ' + msg; // na próxima volta da física o drone cai com essa mensagem
    return 'DETONOU: ' + msg;
  }
  // carga desenhada embaixo do drone
  const payG = new THREE.Group(); scene.add(payG);
  for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(bombGeo, bombMat); m.rotation.x = Math.PI / 2; m.position.set((k % 2 ? 0.03 : -0.03), 0, (Math.floor(k / 2) - 1) * 0.05); payG.add(m); }
  const boomBox = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.1), new THREE.MeshLambertMaterial({ color: 0x5a5030 })); payG.add(boomBox);
  const PAY_Y = { fold: -0.025, duct: -0.005, matrice: 0.27 };
  function updatePayVisual() {
    const on = !isFpv() && drone.pay > 0 && vis.group.visible;
    payG.visible = on; if (!on) return;
    payG.position.copy(vis.group.position); payG.quaternion.copy(vis.group.quaternion);
    payG.children.forEach((c, k) => { c.visible = c === boomBox ? djiLoad() === 'boom' : djiLoad() === 'drop' && k < drone.bombs; c.position.y = PAY_Y[(Sim.MODELS[settings.model] || {}).kind || 'fold'] || -0.025; });
  }
  const djiLoad = () => (window.Missions && Missions.LOAD[Exercises.type()]) || settings.djiLoad; // a missão pode exigir a carga
  function isFpv() { return !!(Sim.MODELS[settings.model] && Sim.MODELS[settings.model].fpv); }
  function battMinutes() { return settings.battMin > 0 ? settings.battMin : Sim.MODELS[settings.model].flightMin; }
  applySettings();

  let view = settings.view;
  let gimbal = 0, camYaw = drone.heading; // o DJI liga com a câmera no horizonte
  // zoom da câmera de cada drone: max = até onde vai, opt = até onde é ótico (acima disso é digital e perde qualidade)
  const ZOOM = { mini: { max: 4, opt: 1 }, air: { max: 9, opt: 3 }, mavic: { max: 28, opt: 7 }, avata: { max: 2, opt: 1 }, m350: { max: 56, opt: 23 }, agras: { max: 2, opt: 1 } };
  let zoom = 1;
  const zoomOf = () => ZOOM[settings.model] || { max: 1, opt: 1 };
  function setZoom(z) { const Z = zoomOf(); zoom = Math.max(1, Math.min(Z.max, z)); }
  $('view') && $('view').addEventListener('wheel', (e) => { if (!paused && !isFpv()) { setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); e.preventDefault(); } }, { passive: false });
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
    let home = Exercises.startPos() || world.home, pil = null;
    if (Exercises.type() === 'free' && chosenSpot) { home = chosenSpot; pil = chosenSpot.pilot; }
    Sim.resetDrone(drone, home);
    applySettings();
    if (isFpv()) Fpv.reset(drone);
    bombs.forEach((b) => scene.remove(b.m)); bombs.length = 0;
    loadPayload();
    world.pilot = pil ? { x: pil.x, y: pil.y, z: pil.z } : { x: home.x - Math.sin(home.heading) * 7, y: (home.y || 0) + 1.7, z: home.z + Math.cos(home.heading) * 7 };
    homePad.visible = Math.hypot(home.x - world.home.x, home.z - world.home.z) > 2.5 || Math.abs((home.y || 0) - world.home.y) > 0.5;
    homePad.position.set(home.x, (home.y || 0) + 0.02, home.z);
    wasAir = false;
    drone.mode = Store.get('mode', drone.mode);
    if (settings.windDir === 'rand') randomDir = Math.floor(Math.random() * 8) * 45;
    applySettings();
    env.wind.g.x = env.wind.g.y = env.wind.g.z = 0;
    NavEnv.reset(nav); env.nav = nav.st; poses.length = 0;
    gimbal = 0; camYaw = drone.heading; crashWhy = ''; zoom = 1; if (window.Focus) Focus.cancel();
    snapCamera();
  }
  /* limite de voo dos mapas de uma área só (Parque e Zona de guerra no celular): como a cerca virtual da DJI,
     o drone não passa da borda (para nela), mas volta normalmente */
  let fenceWarnT = 0;
  function fence(d) {
    const L = world.limit, p = d.pos, v = d.vel; let hit = false;
    if (p.x < L.x0) { p.x = L.x0; if (v.x < 0) v.x = 0; hit = true; } else if (p.x > L.x1) { p.x = L.x1; if (v.x > 0) v.x = 0; hit = true; }
    if (p.z < L.z0) { p.z = L.z0; if (v.z < 0) v.z = 0; hit = true; } else if (p.z > L.z1) { p.z = L.z1; if (v.z > 0) v.z = 0; hit = true; }
    if (hit) { d.fenced = 0.5; if (d.hold) d.hold = null; }
  }
  function fenceWarn(dt) {
    const L = world.limit, d = drone;
    if (!L) return;
    fenceWarnT -= dt;
    if (d.fenced > 0) d.fenced -= dt;
    if (d.state === 'off' || d.state === 'crashed' || fenceWarnT > 0) return;
    const name = U.map === 'park' ? 'do parque' : U.map === 'war' ? 'da zona de guerra' : 'do mapa';
    const edge = Math.min(d.pos.x - L.x0, L.x1 - d.pos.x, d.pos.z - L.z0, L.z1 - d.pos.z);
    if (d.fenced > 0) { HUD.toast('Limite ' + name + ': o drone não passa daqui (250 m além da cerca). Volte', 3); fenceWarnT = 4; }
    else if (edge < 30) { HUD.toast('Chegando no limite ' + name + ' (' + Math.max(0, Math.round(edge)) + ' m)', 2.5); fenceWarnT = 5; }
  }

  function startExercise(t) {
    // celular com mapas separados: missão que é do outro mapa abre o outro mapa (e começa sozinha lá)
    const mo = U.mapOf(t);
    if (U.map !== 'all' && mo && mo !== U.map) { switchMap(mo, t); return; }
    // missões dos drones de trabalho: já troca para o drone certo
    const need = window.Missions && Missions.MODEL[t];
    if (window.Missions) Missions.fresh();
    if (need && settings.model !== need) { settings.model = need; lastModel = need; saveSettings(); const sel = $('sModel'); if (sel) sel.value = need; HUD.toast('Drone trocado para ' + Sim.MODELS[need].short + ' para esta missão', 3); }
    Exercises.start(t, world);
    U.missionOn = t !== 'free'; // em 0%, o que é alvo de missão só aparece durante a missão
    view = settings.view;
    resetFlight();
    started = true;
    closeMenu();
    Sound.init(); Sound.powerOn(settings);
    HUD.toast(Exercises.name() + ' — ' + startHint(), 4);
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
    if (isFpv()) { updateFpvVisual(dt); return; }
    fvis.group.visible = false;
    const g = vis.group;
    g.position.set(drone.pos.x, drone.pos.y + (vis === visuals.fold ? 0.035 : 0), drone.pos.z);
    qT.setFromUnitVectors(UP, TV.set(drone.up.x, drone.up.y, drone.up.z).normalize());
    qY.setFromAxisAngle(UP, -drone.heading);
    g.quaternion.copy(qT).multiply(qY);
    if (drone.state === 'crashed') { qC.setFromEuler(EU.set(drone.crashRot.x, 0, drone.crashRot.z)); g.quaternion.multiply(qC); }
    const mdl = Sim.MODELS[settings.model] || {};
    propAng += drone.rotor * 90 * dt * Math.min(1.5, (mdl.hz || 240) / 240);
    vis.props.forEach((p, i) => { p.rotation.y = (i % 4 === 0 || i % 4 === 3 ? 1 : -1) * propAng + i; });
    if (vis.liquid) vis.liquid.scale.y = Math.max(0.001, (drone.load || 0) / (mdl.tank || 1));
    spray(dt);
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
    const sc = (1 + agl * 0.03) * (Sim.RADIUS / 0.2); shadow.scale.set(sc, sc, sc);
    world.windsock.update(Sim.windAt(env.wind, { x: 4, y: 4, z: 3 }, 1));
  }

  function updateFpvVisual(dt) {
    vis.group.visible = false;
    shadow.scale.set(1, 1, 1);
    const g = fvis.group;
    g.visible = view !== 'fpv' && !drone.boom;
    g.position.set(drone.pos.x, drone.pos.y + 0.05, drone.pos.z);
    if (drone.q) g.quaternion.copy(drone.q);
    propAng += drone.rotor * 160 * dt;
    fvis.props.forEach((p, i) => { p.rotation.y = (i % 2 ? 1 : -1) * propAng; });
    fvis.discs.forEach((d) => { d.material.opacity = drone.rotor > 0 ? 0.25 : 0; });
    fvis.warhead.visible = settings.fpvLoad !== 'none';
    const agl = Math.max(0, drone.pos.y - drone.groundY);
    shadow.position.set(drone.pos.x, drone.groundY + 0.03, drone.pos.z);
    shadow.visible = view !== 'fpv' && !drone.boom;
    shadow.material.opacity = 0.4 * Math.max(0.1, 1 - agl / 25);
    world.windsock.update(Sim.windAt(env.wind, { x: 4, y: 4, z: 3 }, 1));
  }
  // chuvisco do vídeo analógico: linhas e neve conforme a qualidade do sinal
  const vnoise = $('vnoise'), vctx = vnoise.getContext('2d'), vimg = vctx.createImageData(320, 240);
  function drawNoise(q, crashed) {
    const n = crashed ? 1 : Math.max(0, 1 - q);
    const D = vimg.data;
    if (n < 0.03) { vctx.clearRect(0, 0, 320, 240); return; }
    const snow = Math.max(0, (n - 0.55) / 0.45), lines = Math.min(1, n * 1.6);
    for (let y = 0; y < 240; y++) {
      const band = Math.random() < lines * 0.12, roll = band ? 0.35 + Math.random() * 0.5 : 0;
      for (let x = 0; x < 320; x++) {
        const i = (y * 320 + x) * 4, v = Math.random() * 255;
        const a = Math.max(snow, roll * Math.random()) * 255;
        D[i] = D[i + 1] = D[i + 2] = v; D[i + 3] = a;
      }
    }
    vctx.putImageData(vimg, 0, 0);
  }
  const OSD = { tl: document.querySelector('#osd .tl'), tr: document.querySelector('#osd .tr'), bl: document.querySelector('#osd .bl'), br: document.querySelector('#osd .br'), warn: document.querySelector('#osd .warn') };
  let osdT = 0;
  function updateOsd(dt) {
    osdT -= dt; if (osdT > 0) return; osdT = 0.1;
    const hx = drone.home.x - drone.pos.x, hz = drone.home.z - drone.pos.z;
    const o = Fpv.osd(drone, Math.hypot(hx, hz), Math.atan2(hx, -hz));
    OSD.tl.textContent = o.tl; OSD.tr.textContent = o.tr; OSD.bl.textContent = o.bl; OSD.br.textContent = o.br;
    OSD.warn.textContent = drone.state === 'crashed' ? '' : o.warn; OSD.warn.classList.toggle('blink', !!o.warn && o.warn !== 'DESARMADO');
    OSD.tr.style.color = o.low ? '#ff4040' : '';
  }

  /* ---------------- câmeras ---------------- */
  const camTarget = new THREE.Vector3();
  const qTilt = new THREE.Quaternion(), XAX = new THREE.Vector3(1, 0, 0);
  const FOV = { fpv: 55, pilot: 50, chase: 60 };
  function snapCamera() { placeCamera(1, true); }
  let camOverride = null; // testes: câmera livre { p: [x,y,z], t: [x,y,z] }
  function placeCamera(dt, snap) {
    const p = drone.pos;
    if (camOverride) {
      camera.near = 0.1; camera.fov = 60; camera.updateProjectionMatrix();
      camera.position.set(camOverride.p[0], camOverride.p[1], camOverride.p[2]); camera.lookAt(camOverride.t[0], camOverride.t[1], camOverride.t[2]); camera.updateMatrixWorld(); return;
    }
    const near = view === 'fpv' ? 0.03 : 0.1;
    const fov = view === 'fpv' && isFpv() ? settings.fpvFov : view === 'fpv' && zoom > 1.001 ? 2 * Math.atan(Math.tan(FOV.fpv / 2 * DEG) / zoom) / DEG : FOV[view];
    if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
    if (view === 'fpv' && isFpv() && drone.q) { // câmera presa no corpo, inclinada para cima
      TV.set(0, 0.03, -0.09).applyQuaternion(drone.q);
      camera.position.set(p.x + TV.x, p.y + 0.05 + TV.y, p.z + TV.z);
      camera.quaternion.copy(drone.q).multiply(qTilt.setFromAxisAngle(XAX, settings.fpvTilt * DEG));
      camera.updateMatrixWorld();
      return;
    }
    if (view === 'fpv') {
      const lag = !snap ? nav.st.latency * 1000 : 0;
      const P = lag > 0 && poses.length ? delayedPose(frameNow - lag) : { x: p.x, y: p.y, z: p.z, h: drone.heading, g: gimbal };
      camYaw = snap ? P.h : Sim.angDiff(camYaw + Sim.angDiff(P.h, camYaw) * Math.min(1, dt * 9), 0);
      const fx = Math.sin(P.h), fz = -Math.cos(P.h);
      const co = (Sim.MODELS[settings.model] || {}).cam || [0.1, 0.06];
      camera.position.set(P.x + fx * co[0], P.y + co[1], P.z + fz * co[0]);
      camera.rotation.set(P.g, -camYaw, 0, 'YXZ');
    } else if (view === 'chase') {
      const fx = Math.sin(drone.heading), fz = -Math.cos(drone.heading);
      const cs = Math.max(1, Math.sqrt(Sim.RADIUS / 0.2));
      TV.set(p.x - fx * 4.5 * cs, p.y + 1.6 * cs, p.z - fz * 4.5 * cs);
      if (TV.y < drone.groundY + 0.4) TV.y = drone.groundY + 0.4;
      if (snap) camera.position.copy(TV); else camera.position.lerp(TV, 1 - Math.exp(-dt * 4));
      // se tiver parede/árvore entre o drone e a câmera, chega a câmera mais perto
      const ox = p.x, oy = p.y + 0.3, oz = p.z;
      const cxp = camera.position.x, cyp = camera.position.y, czp = camera.position.z;
      let free = 0.06;
      const near = Sim.localObstacles(env, p, 8);
      for (let k = 1; k <= 14; k++) {
        const t = k / 14, q = { x: ox + (cxp - ox) * t, y: oy + (cyp - oy) * t, z: oz + (czp - oz) * t };
        if (q.y < Sim.groundY(near, q.x, q.z, q.y) + 0.15 || Sim.collide(near, q, 0.3)) break;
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
    if (b.mode.edge && isFpv()) {
      settings.fpvMode = settings.fpvMode === 'acro' ? 'angle' : 'acro'; saveSettings(); applySettings(); $('sFpvMode').value = settings.fpvMode;
      HUD.toast(settings.fpvMode === 'acro' ? 'ACRO: sem estabilização' : 'ANGLE: nivela sozinho');
    } else if (b.mode.edge) {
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
    if (b.stop.edge) { pending.stop = true; if (Focus.active()) { Focus.cancel(); HUD.toast('Foco cancelado', 1.5); } }
    // zoom e foco (só nos DJI)
    if (!isFpv()) {
      if (b.zoomIn.down) setZoom(zoom * Math.exp(1.3 * dt));
      if (b.zoomOut.down) setZoom(zoom * Math.exp(-1.3 * dt));
      if ((b.zoomIn.edge || b.zoomOut.edge) && zoomOf().max <= 1.01) HUD.toast(Sim.MODELS[settings.model].short + ' não tem zoom', 1.5);
      if (b.focusMode.edge) HUD.toast('Modo de foco: ' + Focus.nextMode(), 1.5);
      if (b.focus.edge) {
        if (Focus.active()) { Focus.cancel(); HUD.toast('Foco cancelado', 1.5); }
        else if (!drone.airborne) HUD.toast('Decole antes de marcar o alvo', 2);
        else { const l = Focus.pick(drone, camera, env.dynamic || world.dynamic); HUD.toast(l ? Focus.modeName() + ': ' + l + ' (Q solta, E troca o modo)' : 'Nenhum alvo no meio da tela: ponha a pessoa, carro ou barco na mira e aperte de novo', 2.5); }
      }
    }
    if (b.tod.edge) {
      settings.tod = { day: 'dusk', dusk: 'night', night: 'day' }[settings.tod] || 'day';
      saveSettings(); applySettings(); $('sTod').value = settings.tod;
      HUD.toast({ day: 'Dia', dusk: 'Entardecer', night: 'Noite' }[settings.tod]);
    }
    if (inp.cscEdge) pending.csc = true;
    const tankM = (Sim.MODELS[settings.model] || {}).tank;
    if (b.photo.edge && tankM) { // drone agrícola: o botão da foto liga/desliga a pulverização
      if (!drone.spray && !(drone.load > 0)) HUD.toast('Tanque vazio: pouse no ponto de decolagem e desligue os motores para reabastecer', 2.5);
      else { drone.spray = !drone.spray; HUD.toast(drone.spray ? 'Pulverizando (16 L/min)' : 'Pulverização desligada', 1.5); }
    } else if (b.photo.edge && !isFpv() && djiLoad() === 'drop') {
      if (drone.bombs > 0) dropBomb(); else HUD.toast(drone.pay === 0 && !(drone.bombs > 0) && (BOMBS[settings.model] || 0) ? 'Sem granadas: recomece o voo para recarregar' : (Sim.MODELS[settings.model].short + ' não leva granadas'), 2);
    } else if (b.photo.edge && Missions.photoMission(Exercises.type())) { // inspeção e reconhecimento: a foto é avaliada (não vai para o disco)
      const r = Missions.photo({ drone, gimbal, aspect: camera.aspect, zoom });
      const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = 0.75; void fl.offsetWidth; fl.style.transition = 'opacity .35s'; fl.style.opacity = 0;
      Sound.shutter(settings);
      if (r) HUD.toast(r.msg, r.big ? 7 : 3.5);
    } else if (b.photo.edge) photoReq = true;

    if (isFpv()) { // FPV: um toque arma/desarma; não tem GPS (sem voltar para casa nem frear)
      if (inp.btn.takeoff.edge) pending.takeoff = true;
      if (inp.btn.rth.edge || b.stop.edge) HUD.toast('FPV não tem GPS: sem voltar para casa e sem freio automático', 2);
      pending.stop = false;
      if ((drone.state === 'crashed' || drone.state === 'off') && b.reset.edge) { resetFlight(); fired.reset = true; }
      else { const rs = holdAction(inp, 'reset', 1); if (rs.fire) resetFlight(); else if (rs.p > 0) hold = { text: 'Segure para recomeçar', p: rs.p }; }
      return hold;
    }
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
      if ((e.type === 'crash' || e.type === 'collision') && !/^DETONOU/.test(e.msg || '')) { const k = kamikaze(e); if (k && e.type === 'crash') e.msg = k; else if (k) continue; }
      if (e.type === 'crash') {
        crashWhy = e.msg;
        const boom = /^DETONOU/.test(e.msg || '');
        $('crash').querySelector('h2').textContent = boom ? (/destru|atingid|imobilizad/i.test(e.msg) ? 'ALVO ATINGIDO' : 'DETONOU') : 'O DRONE CAIU';
        if (!boom) { Sound.crash(settings); Profiles.add('crashes', 1); }
      }
      else if (e.msg && e.type !== 'landed') HUD.toast(e.msg, e.type === 'collision' ? 1.5 : 2.5);
      const r = Exercises.onEvent(e, drone);
      if (r) HUD.toast(r.msg, r.big ? 6 : 3);
    }
    drone.events.length = 0;
  }

  /* ---------------- sensores de obstáculo (como os do DJI) ---------------- */
  const AV_N = QUAL === 'leve' ? 8 : 16;
  const avoid = { mode: 'brake', on: false, braking: false, dirs: new Array(AV_N).fill(99), up: 99, margin: 2.2, close: null, night: false, why: '' };
  let senseT = 0, nearList = [];
  function senseObstacles(dt) {
    const S = settings.avoid, night = settings.tod === 'night';
    const eligible = S !== 'off' && drone.mode !== 'sport' && drone.nav !== 'atti' && drone.state !== 'off' && drone.state !== 'crashed';
    avoid.mode = S; avoid.night = night;
    avoid.why = S === 'off' ? 'desl.' : drone.mode === 'sport' ? 'Sport' : drone.nav === 'atti' ? 'ATTI' : '';
    avoid.on = eligible && S === 'brake';
    avoid.braking = avoid.on && !!drone.avoiding;
    env.avoid = avoid;
    if (!eligible) { avoid.dirs.fill(99); avoid.up = 99; avoid.close = null; return; }
    const p = drone.pos, R = Sim.model === 'mavic' ? 24 : 18; // alcance do sensor da frente
    senseT -= dt;
    if (senseT <= 0) { // o que está a até ~26 m (refaz 5 vezes por segundo)
      senseT = 0.2; nearList = [];
      const L = R + 3;
      for (const o of Sim.localObstacles(env, p, L)) {
        if (o.bx0 !== undefined && (p.x < o.bx0 - L || p.x > o.bx1 + L || p.z < o.bz0 - L || p.z > o.bz1 + L || p.y > o.by1 + 14)) continue;
        if (o.type === 'floor' || o.label === 'argola') continue;
        nearList.push(o);
      }
    }
    const cy = p.y + Sim.BODY_H, step = QUAL === 'leve' ? 0.8 : 0.6;
    let close = 99;
    for (let k = 0; k < AV_N; k++) {
      const ang = k * 2 * Math.PI / AV_N;
      if (night && Math.abs(Sim.angDiff(ang, drone.heading)) > 0.6) { avoid.dirs[k] = 99; continue; } // à noite só o da frente (LiDAR)
      const ux = Math.sin(ang), uz = -Math.cos(ang);
      let D = 99;
      for (let s2 = 0.5; s2 <= R; s2 += step) if (Sim.collide(nearList, { x: p.x + ux * s2, y: cy, z: p.z + uz * s2 }, 0.22)) { D = s2; break; }
      avoid.dirs[k] = D; if (D < close) close = D;
    }
    avoid.up = 99;
    if (!night) for (let s2 = 0.4; s2 <= 12; s2 += 0.5) if (Sim.collide(nearList, { x: p.x, y: cy + s2, z: p.z }, 0.25)) { avoid.up = s2; break; }
    avoid.close = close < 99 ? close : null;
  }

  /* ---------------- foto (câmera do drone) ---------------- */
  let photoReq = false, photoN = Store.get('photoN', 0);
  const savedCam = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 60, near: 0.1 };
  function takePhoto() {
    savedCam.p.copy(camera.position); savedCam.q.copy(camera.quaternion); savedCam.fov = camera.fov; savedCam.near = camera.near;
    const keep = view; view = 'fpv'; placeCamera(0, true);
    const vg = vis.group.visible, sh = shadow.visible, hv = pilotFig.hands.visible;
    vis.group.visible = false; shadow.visible = false; pilotFig.hands.visible = false;
    renderer.render(scene, camera);
    let url = null;
    try { url = renderer.domElement.toDataURL('image/jpeg', 0.92); } catch (e) { url = null; }
    vis.group.visible = vg; shadow.visible = sh; pilotFig.hands.visible = hv;
    view = keep; camera.position.copy(savedCam.p); camera.quaternion.copy(savedCam.q);
    camera.fov = savedCam.fov; camera.near = savedCam.near; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (keep === 'fpv') camYaw = drone.heading;
    if (!url) { HUD.toast('Não deu para salvar a foto', 2); return; }
    photoN++; Store.set('photoN', photoN);
    const name = 'DJI_' + String(photoN).padStart(4, '0') + '.jpg';
    let where = '';
    if (window.SimApp && SimApp.savePhoto) where = SimApp.savePhoto(url.split(',')[1], name);
    else { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); where = navigator.userAgent.indexOf('Electron') >= 0 ? 'Imagens › Simulador de Drone' : 'Downloads'; }
    const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = 0.75; void fl.offsetWidth; fl.style.transition = 'opacity .35s'; fl.style.opacity = 0;
    Sound.shutter(settings);
    Profiles.add('photos', 1);
    HUD.toast(where ? 'Foto ' + name + ' salva (' + where + ')' : 'Não deu para salvar a foto', 2.5);
  }

  /* ---------------- laço ---------------- */
  /* física: 200 passos por segundo. Só no celular com gráfico Leve, 100 (o voo fica igual nos testes);
     acima de 12 m/s volta a 200, para não atravessar fio e poste fino entre um passo e outro. */
  const STEP_FINE = 1 / 200, STEP_LITE = U.phone && QUAL === 'leve' ? 1 / 100 : 1 / 200;
  let acc = 0, last = performance.now();
  let lastInput = null;
  let wasAir = false, statT = 0, spotPad = null;
  const prevRaw = [];
  const dynBuf = [];
  let matFrozen = false, matDeduped = false; const bootT = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const wantTouch = !paused && (settings.touch === 'on' || (settings.touch === 'auto' && Touch.isTouchDevice() && !(lastInput && lastInput.connected)));
    Touch.show(wantTouch);
    const inp = Input.poll(dt, settings);
    lastInput = inp;

    if (inp.connected && inp.raw && inp.raw.buttons.some((v) => v > 0.5)) Sound.init(); // a manete também liga o som
    if (inp.btn.menu.edge && !Input.isCapturing() && !MenuNav.capturing()) {
      if (paused) { if (started) closeMenu(); } else openMenu();
    }

    let hold = null;
    if (!paused) {
      hold = handleActions(inp, dt);
      // lista reaproveitada (criar uma nova a cada quadro gera lixo de memória e engasgos no celular)
      dynBuf.length = 0;
      for (const o of world.dynamic) dynBuf.push(o);
      for (const o of Exercises.obstacles()) dynBuf.push(o);
      if (world.extraDynamic) for (const o of world.extraDynamic()) dynBuf.push(o);
      env.dynamic = dynBuf;
      // no contra o relógio o sinal não cai (o desafio é a velocidade)
      NavEnv.update(nav, drone, { dt, tod: settings.tod, pilot: world.pilot, gps: settings.gpsReal, mag: settings.magReal,
        link: Exercises.type() === 'timed' ? 'perfect' : settings.linkReal, range: settings.range, lag: settings.vidLag });
      env.nav = nav.st; env.pilot = world.pilot; env.navCtx = nav; env.war = world.war;
      // foco: o piloto automático gera as alavancas (a física e os sensores seguem valendo)
      let ctl = inp.ctl;
      if (Focus.active()) {
        if (isFpv() || drone.state !== 'flying' || !drone.airborne) { if (isFpv() || drone.state === 'crashed' || drone.state === 'off') Focus.cancel(); }
        else {
          const fr = Focus.control({ drone, ctl: inp.ctl, dt, vH: (Sim.MODES[drone.mode] || Sim.MODES.normal).vH, los: (a, c) => NavEnv.lineOfSight(nav, a, c) });
          if (fr && fr.lost) HUD.toast(fr.lost, 2.5);
          if (fr && fr.ctl) { ctl = fr.ctl; gimbal = fr.gimbal; }
        }
      }
      acc += dt;
      const tPhys = performance.now();
      let STEP = Math.hypot(drone.vel.x, drone.vel.y, drone.vel.z) > 12 ? STEP_FINE : STEP_LITE;
      while (acc >= STEP) {
        const prev = { x: drone.pos.x, y: drone.pos.y, z: drone.pos.z };
        preSpd = Math.hypot(drone.vel.x, drone.vel.y, drone.vel.z);
        Sim.windStep(env.wind, STEP);
        (isFpv() ? Fpv.step : Sim.step)(drone, STEP, {
          thr: ctl.thr, yaw: ctl.yaw, pitch: ctl.pitch, roll: ctl.roll,
          csc: pending.csc, takeoff: pending.takeoff, rth: pending.rth, stop: pending.stop, linkLost: nav.st.lost,
        }, env);
        pending.csc = pending.takeoff = pending.rth = pending.stop = false;
        if (world.limit) fence(drone);
        const r = Exercises.step(STEP, drone, prev);
        if (r) HUD.toast(r.msg, r.big ? 6 : 2.5);
        flushEvents();
        acc -= STEP;
        if (STEP !== STEP_FINE && Math.hypot(drone.vel.x, drone.vel.y, drone.vel.z) > 12) STEP = STEP_FINE;
      }
      Bench.t.phys = performance.now() - tPhys;
      if (Exercises.type() === 'film') { const fm = Filming.frame(dt, { drone, gimbal, aspect: camera.aspect, zoom }); if (fm) HUD.toast(fm.msg, fm.big ? 7 : 3); }
      // sensores de obstáculo
      senseObstacles(dt);
      nearest = settings.avoid !== 'off' && avoid.close != null ? Math.max(0, avoid.close - Sim.RADIUS) : null;
      // tempo do piloto: jogo, voo, voos, distância, altura e distância máximas
      if (started) {
        Profiles.add('playS', dt);
        if (drone.airborne && drone.state !== 'crashed') {
          Profiles.add('flightS', dt); Profiles.add('distM', Math.hypot(drone.vel.x, drone.vel.z) * dt);
          Profiles.max('maxAltM', drone.pos.y - drone.home.y); Profiles.max('maxDistM', Math.hypot(drone.pos.x - drone.home.x, drone.pos.z - drone.home.z));
        }
        if (drone.airborne && !wasAir) Profiles.add('flights', 1);
        wasAir = drone.airborne;
        Profiles.tick(dt);
      }
    }

    War.hostile = settings.hostile !== false || Missions.isWar(Exercises.type()); // nas missões de guerra sempre
    const tWorld = performance.now();
    world.update(dt, env, drone, paused);
    Bench.t.world = performance.now() - tWorld;
    Exercises.animate(now / 1000);
    frameNow = now;
    poses.push({ t: now, x: drone.pos.x, y: drone.pos.y, z: drone.pos.z, h: drone.heading, g: gimbal });
    while (poses.length > 2 && now - poses[0].t > 1000) poses.shift();
    updateVisuals(dt);
    placeCamera(dt, false);
    Lod.setDrone(drone.pos, view === 'pilot' ? scene.fog.far + 80 : 120); // na vista do piloto a tela do controle mostra o que o drone vê
    Lod.update(camera, view === 'fpv' ? zoom : 1, scene.fog.far + 50, view !== 'pilot');
    Batch.update(dt); // perto detalhado, longe simplificado
    // celular: objetos parados deixam de ter a matriz recalculada a cada quadro (3 s depois de abrir)
    if (U.phone && !matFrozen && performance.now() - bootT > 3000) { matFrozen = true; Lod.freezeMatrices(worldRoots); }
    Lod.checkMatrices(dt);
    if (U.phone && !matDeduped && Batch.built() && performance.now() - bootT > 3500) { matDeduped = true; Lod.dedupeMaterials(worldRoots); }
    autoRes();
    if (!LD.done_) { // tela de carregamento: some quando os lotes estão prontos (e, no celular, os materiais juntados)
      LD.set(0.88 + 0.12 * Math.min(1, (performance.now() - bootT) / 5500), 'Preparando os gráficos');
      if (Batch.built() && (!U.phone || matDeduped)) {
        LD.done(); updBoot();
        // trocou de mapa pelo menu: começa o que foi escolhido
        const ps = settings.pendingStart; if (ps) { settings.pendingStart = null; saveSettings(); setTimeout(() => play(U.map, ps), 300); }
      }
    }
    Lod.checkMaterials(dt);
    // o piloto (boneco) e, na visão do piloto, as mãos com o controle
    pilotFig.update(dt, world.pilot, drone.pos, view !== 'pilot');
    pilotFig.hands.visible = view === 'pilot' && settings.hands && started && !paused;
    if (pilotFig.hands.visible) {
      pilotFig.sticks(inp.phys);
      const fx = Math.sin(drone.heading), fz = -Math.cos(drone.heading);
      fpvCam.position.set(drone.pos.x + fx * 0.1, drone.pos.y + 0.06, drone.pos.z + fz * 0.1);
      fpvCam.rotation.set(gimbal, -drone.heading, 0, 'YXZ'); fpvCam.updateMatrixWorld();
      const vg = vis.group.visible; vis.group.visible = false;
      pilotFig.screen(renderer, scene, fpvCam);
      vis.group.visible = vg;
    }
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    moon.position.set(camera.position.x - 900 * SK, camera.position.y + 1100 * SK, camera.position.z - 1300 * SK);
    // sinal fraco: a imagem da câmera do drone trava; sem sinal fica parada
    let gap = 0;
    if (!isFpv() && view === 'fpv' && settings.linkReal === 'real' && Exercises.type() !== 'timed' && started && drone.state !== 'off') {
      if (nav.st.lost) gap = Infinity;
      else if (nav.st.bars <= 1) gap = 180 + Math.random() * 300;
      else if (nav.st.bars === 2) gap = 90;
    }
    if (now - lastRender >= gap) { const tDraw = performance.now(); renderer.render(scene, camera); lastRender = now; Bench.t.draw = performance.now() - tDraw; }
    Bench.frame(renderer);
    document.body.classList.toggle('vfpv', view === 'fpv');
    if (!paused) { updateBombs(dt); refill(dt); }
    updatePayVisual();
    if (!isFpv() && djiLoad() !== 'none' && !(Sim.MODELS[settings.model] || {}).tank) {
      const inZ = War.inArea(drone.pos.x, drone.pos.z);
      $('tankInfo').style.display = drone.pay > 0 || drone.bombs > 0 ? '' : 'none';
      $('tankInfo').textContent = (djiLoad() === 'drop' ? 'Granadas: ' + drone.bombs + ' (botão FOTO solta)' : 'Carga kamikaze ' + fmtKg(BOOM_KG)) + ' · ' + (inZ ? 'ARMADA' : 'travada fora da zona de guerra');
    }
    if ((Sim.MODELS[settings.model] || {}).tank) {
      const tk = Sim.MODELS[settings.model].tank, l = drone.load == null ? tk : drone.load;
      $('tankInfo').textContent = 'Tanque ' + Math.round(l) + ' L de ' + tk + ' · ' + Math.round(Sim.MODELS[settings.model].m0 + l) + ' kg' + (drone.spray ? ' · PULVERIZANDO' : '');
    }
    if (isFpv()) {
      updateOsd(dt);
      if (view === 'fpv') drawNoise(settings.fpvLink === 'fiber' ? (drone.vq == null ? 1 : drone.vq) : Math.min(drone.vq == null ? 1 : drone.vq, 1), drone.state === 'crashed');
    }
    // qualquer drone que cai: a imagem da câmera vira chuvisco (sem sinal), com o aviso vermelho por cima
    const lostCam = !isFpv() && view === 'fpv' && drone.state === 'crashed';
    document.body.classList.toggle('camlost', lostCam);
    if (lostCam) drawNoise(0, true);
    if (photoReq) { photoReq = false; if (!paused) takePhoto(); }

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

    fenceWarn(dt);
    // som do drone e bipes
    const airNow = drone.state === 'flying' || drone.state === 'takeoff' || drone.state === 'landing' || drone.state === 'rth';
    let alarm = null;
    if (airNow && !paused && !isFpv()) {
      if (env.battery && drone.batt <= 10) alarm = 'crit';
      else if (nav.st.lost) alarm = 'lost';
      else if (drone.state === 'rth' || drone.smartCount > 0) alarm = 'rth';
      else if (settings.avoid !== 'off' && avoid.close != null && avoid.close < 3.5 && drone.state !== 'landing') alarm = 'obs';
      else if ((env.battery && drone.batt <= settings.battLow) || (drone.gps && drone.nav === 'atti') || drone.t.sat > 1.5 || drone.distLimited || drone.fenced > 0) alarm = 'warn';
    }
    Sound.update({ drone, listener: view === 'chase' ? camera.position : world.pilot, camera, settings, paused, model: Sim.MODELS[settings.model], alarm, obsDist: avoid.close, dt });
    Sfx.update({ drone, listener: view === 'chase' ? camera.position : world.pilot, camera, settings, paused, dt });
    // bateria que precisa para voltar (barra de bateria no alto)
    let rthNeed = 10;
    if (env.battery) {
      const hd = Math.hypot(drone.pos.x - drone.home.x, drone.pos.z - drone.home.z), alt = Math.max(0, drone.pos.y - drone.home.y);
      rthNeed = 10 + (hd / (Sim.MODELS[settings.model].rthV || 12) + alt / 3 + 25) / env.battery.capS * 100 * 1.25;
    }

    // caixa do alvo do foco e indicador de zoom (zoom digital alto = imagem borrada)
    const fb = $('focusBox'), sb = started && !paused ? Focus.screenBox(camera, innerWidth, innerHeight) : null;
    fb.style.display = sb ? 'block' : 'none';
    if (sb) { fb.style.left = sb.x + 'px'; fb.style.top = sb.y + 'px'; fb.firstChild.textContent = Focus.modeName() + ' · ' + Focus.label(); }
    const zi = $('zoomInfo'), zon = view === 'fpv' && zoom > 1.01 && !isFpv(), dig = zoom / zoomOf().opt;
    zi.style.display = zon ? 'block' : 'none';
    if (zon) zi.textContent = zoom.toFixed(zoom < 10 ? 1 : 0).replace('.', ',') + 'x' + (dig > 1.01 ? ' digital' : '');
    renderer.domElement.style.filter = zon && dig > 1.5 ? 'blur(' + Math.min(2.5, (dig - 1.5) * 0.35).toFixed(2) + 'px)' : '';
    HUD.update({
      battOn: !!env.battery, battLeft: env.battery ? drone.batt / 100 * env.battery.capS : 0,
      drone, view, wind: windShown, windMean: Math.hypot(base.x, base.z) * shear, capacity, capSport, homeDist, homeSpd, nav: nav.st,
      input: inp, settings, world, camera, target: Exercises.target(), gimbal, dt, hold, crashWhy, nearest, rthNeed, avoid,
    });

    if (!paused) { MenuNav.closePick(); $('padLegend').style.display = 'none'; document.body.classList.remove('padnav'); return; }
    updateMenuLive(inp);
    // menu com a manete (e o mapa de escolher o lugar)
    spotPad = null;
    if (!Input.isCapturing()) MenuNav.update(inp, dt, { root: menu, side: MenuSide.el(), settings, onBack: menuBack, custom: menuCustom });
    MenuNav.legend($('padLegend'), settings, inp.connected);
    Spots.frame(dt, spotPad);
    if (inp.raw) { prevRaw.length = 0; inp.raw.buttons.forEach((v) => prevRaw.push(v)); }
  }

  /* ---------------- menus ---------------- */
  const menu = $('menu');
  const panels = ['pMain', 'pSet', 'pPad', 'pHelp', 'pSpot', 'pUser', 'pBench'];
  // Ajuda: tópicos; "Ajustes" é montado a partir das próprias linhas dos ajustes (nome + explicação)
  function helpTopic(id, anchor) {
    document.querySelectorAll('.helpsec').forEach((e) => e.classList.toggle('on', e.id === id));
    document.querySelectorAll('[data-help]').forEach((b) => b.classList.toggle('on', b.dataset.help === id));
    if (anchor) { const t = document.getElementById(anchor); if (t) t.scrollIntoView({ block: 'start' }); }
  }
  (function buildSetHelp() {
    const out = $('hSet'); let html = '', n = 0;
    for (const el of $('pSet').children) {
      if (el.matches('h3.sec')) {
        const name = el.childNodes[0].textContent.trim(); n++;
        html += '<h4 id="hs' + n + '">' + name + '</h4>';
        const q = document.createElement('button'); q.className = 'q'; q.textContent = '?'; q.title = 'Explicação'; const k = n;
        q.addEventListener('click', () => { showPanel('pHelp'); helpTopic('hSet', 'hs' + k); }); el.appendChild(q);
      } else if (el.matches('.row')) {
        const lab = el.querySelector('label'); if (!lab) continue;
        const sm = lab.querySelector('small'), name = lab.childNodes[0].textContent.trim();
        if (sm) html += '<p><b>' + name + ':</b> ' + sm.innerHTML + '</p>';
      } else if (el.matches('p.note')) html += '<p>' + el.innerHTML + '</p>';
    }
    out.innerHTML = html;
  })();
  document.querySelectorAll('[data-help]').forEach((b) => b.addEventListener('click', () => helpTopic(b.dataset.help)));
  helpTopic('hCmd');
  function showPanel(id) {
    panels.forEach((p) => { $(p).style.display = p === id ? 'block' : 'none'; });
    if (id === 'pPad') { buildPadTables(); refreshMenuBtns(); }
    if (id !== 'pPad') { Input.cancelCapture(); MenuNav.cancel(); wizard = null; $('capMsg').textContent = ''; }
    if (id === 'pSpot') Spots.open(settings.spot);
    if (id === 'pUser') renderUsers();
    if (id === 'pBench') { Bench.render($('benchOut')); $('bFps').textContent = 'Contador na tela: ' + (Bench.overlayOn() ? 'ligado' : 'desligado'); }
    if (id === 'pMain') renderPilot();
    MenuNav.focus(null);
    MenuSide.panel(id);
  }
  function menuBack(id) {
    if (id === 'pMain') { if (started) closeMenu(); return; }
    showPanel('pMain');
  }
  // tela do mapa: a alavanca move o mapa, LT/RT aproximam, LB/RB trocam o lugar pronto, confirmar decola
  function menuCustom(panel, inp, dt, ev) {
    if (panel.id !== 'pSpot') return false;
    const raw = inp.raw ? inp.raw.buttons : [];
    const edge = (i) => raw[i] > 0.5 && !(prevRaw[i] > 0.5);
    const lx = inp.phys.lx || 0, ly = inp.phys.ly || 0;
    spotPad = { x: Math.abs(lx) > 0.12 ? lx : 0, z: Math.abs(ly) > 0.12 ? -ly : 0, zoom: ((raw[7] || 0) - (raw[6] || 0)) + (Math.abs(inp.phys.ry || 0) > 0.2 ? inp.phys.ry : 0) };
    if (edge(4)) Spots.cycle(-1);
    if (edge(5)) Spots.cycle(1);
    if (ev.dir && ev.dir.x && raw.length > 15 && (raw[14] > 0.5 || raw[15] > 0.5)) Spots.cycle(ev.dir.x);
    if (ev.ok) goSpot();
    if (ev.back) showPanel('pMain');
    return true;
  }
  function goSpot() {
    const r = Spots.current();
    if (!r) { HUD.toast('Escolha um lugar verde no mapa', 2); return; }
    chosenSpot = r;
    settings.spot = { x: r.x, z: r.z }; saveSettings();
    startExercise('free');
    HUD.toast((r.name ? r.name + ': ' : '') + (r.roof ? 'decolando da laje. ' : '') + startHint(), 4);
  }
  function openMenu() {
    paused = true;
    Profiles.flush();
    menu.classList.remove('hidden'); document.body.classList.add('menu-open');
    $('bResume').style.display = started ? 'block' : 'none';
    showPanel('pMain');
  }
  function closeMenu() {
    Input.cancelCapture(); wizard = null;
    paused = false;
    menu.classList.add('hidden'); document.body.classList.remove('menu-open');
    last = performance.now(); acc = 0;
  }
  /* tocar fora do menu (no fundo escuro): durante o voo fecha tudo e volta a voar; antes de voar, volta à
     tela inicial. Se a barra lateral estava aberta por cima, o toque só a recolhe. */
  let downPeek = false;
  menu.addEventListener('pointerdown', () => { const sd = MenuSide.el(); downPeek = !!(sd && sd.classList.contains('peek')); }, true);
  menu.addEventListener('click', (e) => {
    if (!settings.menuOut || downPeek || e.target.closest('.card, #side, button, input, select')) return;
    if (started) closeMenu(); else if ($('pMain').style.display === 'none') showPanel('pMain');
  });
  document.querySelectorAll('[data-panel]').forEach((b) => b.addEventListener('click', () => showPanel(b.dataset.panel)));
  document.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => startExercise(b.dataset.ex)));
  $('bFree').addEventListener('click', () => showPanel('pSpot'));
  $('bFpv').addEventListener('click', () => {
    settings.model = 'fpv7';
    if (!settings.spot) { const g = world.spots.find((s) => s.id === 'guerra'); if (g) settings.spot = { x: g.x, z: g.z }; }
    saveSettings(); applySettings(); $('sModel').value = 'fpv7'; buildSpeedTable(); refreshAll();
    showPanel('pSpot');
  });
  $('bSpotGo').addEventListener('click', goSpot);
  Spots.init(world, $('spotMap'), $('spotInfo'), $('spotPresets'));
  // lugar salvo do último voo livre
  if (settings.spot) chosenSpot = Spots.resolve(world, settings.spot.x, settings.spot.z);

  /* ---------------- pilotos ---------------- */
  if (!Profiles.cur()) Profiles.create('Piloto 1');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mmss = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  function renderPilot() {
    const p = Profiles.cur();
    $('pilotLine').innerHTML = 'Piloto: <b>' + esc(p.name) + '</b> · ' + Profiles.dur(p.playS) + ' jogando · ' + Profiles.dur(p.flightS) + ' de voo <button class="small" id="bPilot">Trocar</button>';
    $('bPilot').addEventListener('click', () => showPanel('pUser'));
  }
  function renderUsers() {
    Profiles.flush();
    const cur = Profiles.cur();
    $('userList').innerHTML = Profiles.list().map((p) => {
      const br = Profiles.best(p.id, 'rings'), bc = Profiles.best(p.id, 'course'), bt = Profiles.best(p.id, 'timed'), bf = Profiles.best(p.id, 'film'), bi = Profiles.best(p.id, 'inside');
      const rec = [br != null ? 'argolas ' + mmss(br) : '', bc != null ? 'campo ' + mmss(bc) : '', bt ? 'relógio ' + bt + ' checkpoints' : '', bf ? 'filmagem ' + bf + ' pontos' : '', bi != null ? 'prédios ' + mmss(bi) : ''].filter(Boolean).join(' · ');
      return '<div class="user' + (cur && p.id === cur.id ? ' cur' : '') + '"><div class="info"><b>' + esc(p.name) + (cur && p.id === cur.id ? ' (atual)' : '') + '</b>' +
        '<small>Jogou ' + Profiles.dur(p.playS) + ' · voou ' + Profiles.dur(p.flightS) + ' · ' + p.flights + ' decolagens · ' + p.crashes + ' quedas · ' + (p.distM / 1000).toFixed(1).replace('.', ',') + ' km voados · ' + (p.photos || 0) + ' fotos</small>' +
        '<small>Altura máx. ' + Math.round(p.maxAltM) + ' m · distância máx. ' + Math.round(p.maxDistM) + ' m' + (rec ? ' · Recordes: ' + rec : '') + '</small></div>' +
        (cur && p.id === cur.id ? '<button class="small" data-ren="' + p.id + '">Renomear</button>' : '<button class="small primary" data-use="' + p.id + '">Usar</button>') +
        (Profiles.list().length > 1 ? ' <button class="small" data-del="' + p.id + '">Apagar</button>' : '') + '</div>';
    }).join('');
    $('userList').querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => { Profiles.select(b.dataset.use); renderUsers(); }));
    $('userList').querySelectorAll('[data-ren]').forEach((b) => b.addEventListener('click', () => {
      const v = $('newUser').value.trim();
      if (!v) { $('newUser').focus(); HUD.toast('Escreva o nome novo no campo abaixo e toque em Renomear', 3); return; }
      Profiles.rename(b.dataset.ren, v); $('newUser').value = ''; renderUsers();
    }));
    $('userList').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Apagar mesmo?'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Apagar'; } }, 3000); return; }
      Profiles.remove(b.dataset.del); renderUsers();
    }));
  }
  $('bNewUser').addEventListener('click', () => { Profiles.create($('newUser').value); $('newUser').value = ''; renderUsers(); });
  $('newUser').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bNewUser').click(); });
  $('bResume').addEventListener('click', closeMenu);

  // ajustes
  const SM_DESC = {
    1: 'Esquerda: frente/trás e girar · Direita: subir/descer e lados',
    2: 'Esquerda: subir/descer e girar · Direita: frente/trás e lados',
    3: 'Esquerda: frente/trás e lados · Direita: subir/descer e girar',
  };
  const refreshers = [];
  /* Limites dos números. Nenhum tem teto: passar do real só mostra um aviso com o máximo real.
     min/hard: o mínimo (e o máximo) que ainda faz sentido para o comando funcionar. */
  const mdl = () => Sim.MODELS[settings.model];
  const NUM = {
    deadzone: { unit: '', min: 0, hard: 0.95, dec: 2 },
    expo: { unit: '', min: 0, hard: 0.95, dec: 2 },
    wind: { unit: 'm/s', min: 0, dec: 1, real: () => 12, why: () => 'os drones DJI aguentam vento de até 12 m/s' },
    gust: { unit: '%', min: 0, real: () => 100 },
    volume: { unit: '%', min: 0, real: () => 100, why: () => 'acima de 100% o som pode distorcer' },
    battMin: { unit: 'min', min: 0, real: () => mdl().flightMin, why: () => 'a bateria do ' + mdl().short + ' dura até ' + mdl().flightMin + ' min' },
    battLow: { unit: '%', min: 0, hard: 99 },
    range: { unit: 'm', min: 50, real: () => mdl().rangeKm * 1000, why: () => 'o alcance do ' + mdl().short + ' é de até ' + mdl().rangeKm + ' km sem obstáculos' },
    rthAlt: { unit: 'm', min: 2, real: () => 500, why: () => 'no DJI Fly a altura de volta vai até 500 m' },
    maxAlt: { unit: 'm', min: 2, real: () => 500, why: () => 'no DJI Fly o limite de altura vai até 500 m' },
    maxDist: { unit: 'm', min: 0, real: () => 8000, why: () => 'no DJI Fly o limite de distância vai até 8000 m' },
    fpvRate: { unit: '°/s', min: 50, real: () => 1000, why: () => 'num 7" pesado com ogiva quase ninguém passa de 1000°/s (o Betaflight vai até 1998)' },
    fpvCenter: { unit: '°/s', min: 10, real: () => 400 },
    fpvExpo: { unit: '', min: 0, hard: 1, dec: 2 },
    fpvTilt: { unit: '°', min: 0, real: () => 60, why: () => 'câmeras de FPV vão até uns 60° de inclinação' },
    fpvFov: { unit: '°', min: 40, real: () => 150, why: () => 'lentes de FPV chegam a ~150° (na diagonal)' },
  };
  const same = (a, b) => (typeof a === 'number' || typeof b === 'number' ? Math.abs(+a - +b) < 1e-9 : a === b);
  const fmtN = (v, dec) => (dec ? (+v).toFixed(dec) : String(Math.round(+v * 100) / 100)).replace('.', ',');
  function bind(id, key, fmt, parse) {
    const elx = $(id), out = $('o' + id.slice(1));
    const isCheck = elx.type === 'checkbox', isRange = elx.type === 'range', lim = NUM[key];
    const row = elx.closest('.row');
    // caixa para digitar qualquer valor (ao lado do deslizante)
    let box = null, warn = null;
    if (isRange && lim) {
      box = document.createElement('input');
      box.type = 'number'; box.className = 'num'; box.step = elx.step; box.min = lim.min;
      if (lim.hard != null) box.max = lim.hard;
      const unit = document.createElement('span'); unit.className = 'unit'; unit.textContent = lim.unit;
      elx.after(box, unit);
      if (out) out.classList.add('fmt');
      warn = document.createElement('div'); warn.className = 'warnline';
      row.after(warn);
      box.addEventListener('change', () => {
        let v = parseFloat(String(box.value).replace(',', '.'));
        if (!isFinite(v)) v = settings[key];
        v = Math.max(lim.min, lim.hard != null ? Math.min(lim.hard, v) : v);
        settings[key] = v; load(); saveSettings(); applySettings(); syncPreset();
      });
    }
    // voltar este item ao padrão de fábrica
    const rst = document.createElement('button');
    rst.className = 'rst'; rst.type = 'button'; rst.textContent = '↺'; rst.title = 'Voltar ao padrão de fábrica';
    row.appendChild(rst);
    rst.addEventListener('click', () => { settings[key] = DEFAULTS[key]; load(); saveSettings(); applySettings(); syncPreset(); if (key === 'model') { buildSpeedTable(); refreshAll(); } });
    const show = () => {
      if (out && fmt) out.textContent = fmt(settings[key]);
      if (id === 'sStick') $('smDesc').textContent = SM_DESC[settings.stickMode];
      rst.classList.toggle('mod', !same(settings[key], DEFAULTS[key]));
      if (box && document.activeElement !== box) box.value = +(+settings[key]).toFixed(lim.dec || 2);
      if (warn) {
        const r = lim.real ? lim.real() : null, v = +settings[key];
        const over = r != null && v > r;
        warn.textContent = over ? '⚠ Não é realista: ' + (lim.why ? lim.why() : 'o máximo real é ' + fmtN(r) + ' ' + lim.unit) + '.' : '';
        warn.style.display = over ? 'block' : 'none';
      }
    };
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
  bind('sHostile', 'hostile'); bind('sDjiLoad', 'djiLoad');
  bind('sFpvMode', 'fpvMode'); bind('sFpvThr', 'fpvThr');
  bind('sFpvInfBatt', 'fpvInfBatt'); bind('sFpvInfLink', 'fpvInfLink'); bind('sFpvNoCrash', 'fpvNoCrash');
  bind('sFpvRate', 'fpvRate', null, parseFloat); bind('sFpvCenter', 'fpvCenter', null, parseFloat); bind('sFpvExpo', 'fpvExpo', null, parseFloat);
  bind('sFpvTilt', 'fpvTilt', null, parseFloat); bind('sFpvFov', 'fpvFov', null, parseFloat);
  bind('sFpvLoad', 'fpvLoad'); bind('sFpvBatt', 'fpvBatt'); bind('sFpvLink', 'fpvLink');
  bind('sColl', 'collisions', null, (v) => v);
  bind('sAvoid', 'avoid', null, (v) => v);
  bind('sGrip', 'grip', null, (v) => v);
  bind('sHands', 'hands');
  bind('sMenuOut', 'menuOut');
  bind('sAutoRes', 'autoRes');
  bind('sGlyphs', 'padGlyphs', null, (v) => v);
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
  bind('sSpk', 'spk', null, (v) => v);
  bind('sMotorSnd', 'motorSnd', null, (v) => v);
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
  const SHOW_LABELS = { state: 'Estado', mode: 'Modo e visão', gps: 'GNSS', sig: 'Sinal', batt: 'Bateria', obs: 'Sensores', wind: 'Vento', radar: 'Mapa', alt: 'Altura (H)', dist: 'Distância (D)', hs: 'Vel. horizontal', vs: 'Vel. vertical', gimbal: 'Ângulo da câmera', cam: 'Dados da câmera', btns: 'Botões dos lados' };
  $('showChecks').innerHTML = Object.keys(SHOW_LABELS).map((k) => '<label><input type="checkbox" data-show="' + k + '"' + (settings.show[k] ? ' checked' : '') + '>' + SHOW_LABELS[k] + '</label>').join('');
  $('showChecks').querySelectorAll('[data-show]').forEach((c) => c.addEventListener('change', () => { settings.show[c.dataset.show] = c.checked; saveSettings(); applySettings(); }));
  syncPreset();
  // qualidade: precisa recarregar para montar o cenário de novo
  $('sQuality').value = settings.quality;
  // ---- atualização pelo GitHub (js/update.js)
  function updShow() {
    const i = Upd.info();
    $('updInfo').textContent = 'Rodando a ' + i.local.nome + ' (nº ' + i.local.n + ')' + (i.baixada ? ' · baixada do GitHub' : i.app ? ' · a que veio no app' : '') + (i.app ? '' : ' · no navegador: use o git para atualizar');
    $('updOrigRow').style.display = i.baixada ? '' : 'none';
  }
  async function updCheck(quiet) {
    if (!quiet) { $('bUpdCheck').disabled = true; $('bUpdCheck').textContent = 'Procurando…'; }
    try {
      const r = await Upd.check();
      if (r.nova) {
        $('updRow').style.display = '';
        $('updMsg').textContent = 'Nova versão ' + r.remote.nome + ' (nº ' + r.remote.n + ')';
        $('updNotes').textContent = (r.precisaApp ? 'Esta precisa do APK/.exe novo. ' : '') + (r.remote.notas || '');
        $('bUpdGo').disabled = !Upd.can() || r.precisaApp;
        if (quiet) HUD.toast('Nova versão ' + r.remote.nome + ' disponível: Menu › Ajustes › Atualizar', 5);
      } else if (!quiet) { $('updRow').style.display = 'none'; HUD.toast('Você já está na versão mais nova (' + r.local.nome + ')', 3); }
    } catch (e) { if (!quiet) HUD.toast('Não deu para procurar: ' + e.message, 5); }
    if (!quiet) { $('bUpdCheck').disabled = false; $('bUpdCheck').textContent = 'Procurar atualização'; }
  }
  function updBoot() {
    Upd.ok();
    const i = Upd.info();
    updShow();
    if (i.voltou) HUD.toast('A versão baixada não abriu: voltei para a versão do app', 6);
    if (i.app) setTimeout(() => updCheck(true), 4000); // procura sozinho ao abrir (sem incomodar se falhar)
  }
  updShow();
  $('bUpdCheck').addEventListener('click', () => updCheck(false));
  $('bUpdGo').addEventListener('click', async () => {
    const b = $('bUpdGo'); b.disabled = true;
    try {
      Profiles && Profiles.flush && Profiles.flush();
      await Upd.install((f, name) => { b.textContent = 'Baixando ' + Math.round(f * 100) + '%'; $('updNotes').textContent = name; });
      b.textContent = 'Reabrindo…';
    } catch (e) { b.disabled = false; b.textContent = 'Atualizar'; HUD.toast('Atualização falhou: ' + e.message, 6); }
  });
  $('bUpdOrig').addEventListener('click', () => { if (confirm('Voltar para a versão que veio no app?')) Upd.original(); });
  // medição de desempenho (versão de celular)
  $('bBench').addEventListener('click', () => Bench.begin({ start: (t) => { chosenSpot = null; startExercise(t); }, /* mede sempre decolando da base */ cam: (p, t) => { camOverride = p ? { p, t } : null; }, done: () => { openMenu(); showPanel('pBench'); } }));
  $('bFps').addEventListener('click', () => { $('bFps').textContent = 'Contador na tela: ' + (Bench.toggleOverlay() ? 'ligado' : 'desligado'); });
  $('bBenchCopy').addEventListener('click', () => {
    const txt = Bench.text();
    const ok = () => HUD.toast('Resultado copiado: cole na conversa', 3);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, () => window.prompt('Copie o texto:', txt));
    else window.prompt('Copie o texto:', txt);
  });
  // quantidade no mapa (pessoas, carros, bichos): vale ao recarregar
  const DENS_IDS = { people: 'dPeople', cars: 'dCars', animals: 'dAnimals' };
  const densNow = () => Object.assign({ people: 100, cars: 100, animals: 100 }, settings.dens || {});
  function densShow(d) {
    for (const k in DENS_IDS) { $(DENS_IDS[k]).value = d[k]; $('o' + DENS_IDS[k]).textContent = d[k] + '%'; }
    const changed = Object.keys(DENS_IDS).some((k) => +$(DENS_IDS[k]).value !== densNow()[k]);
    $('densInfo').textContent = changed ? 'Toque em Aplicar para recarregar com a quantidade nova' : (Object.keys(d).every((k) => +d[k] === 100) ? 'Padrão: 100% de tudo' : 'Em uso agora (Voltar ao padrão = 100%)');
  }
  densShow(densNow());
  for (const k in DENS_IDS) $(DENS_IDS[k]).addEventListener('input', () => { const d = {}; for (const j in DENS_IDS) d[j] = +$(DENS_IDS[j]).value; densShow(d); });
  $('bDensReset').addEventListener('click', () => densShow({ people: 100, cars: 100, animals: 100 }));
  $('bDensGo').addEventListener('click', () => { const d = {}; for (const j in DENS_IDS) d[j] = +$(DENS_IDS[j]).value; settings.dens = d; Profiles.flush(); saveSettings(); location.reload(); });
  $('sQuality').addEventListener('change', () => { settings.quality = $('sQuality').value; saveSettings(); location.reload(); });
  $('sSharp').value = settings.sharp;
  $('sSharp').addEventListener('change', () => { settings.sharp = $('sSharp').value; saveSettings(); renderer.setPixelRatio(pixelRatio()); resize(); });
  $('sSight').value = settings.sight;
  $('sSight').addEventListener('change', () => { settings.sight = $('sSight').value; saveSettings(); setFog(TODS[U.TOD.mode]); });
  // velocidades de cada modo: sem teto; acima do real fica laranja e aparece o aviso com o máximo real
  const SPEED_KEYS = [['vH', 'Horizontal', 0.5, 'm/s', 'velocidade horizontal'], ['vUp', 'Subida', 0.2, 'm/s', 'subida'], ['vDown', 'Descida', 0.2, 'm/s', 'descida'], ['yawDeg', 'Giro (°/s)', 5, '°/s', 'giro']];
  function speedVal(mode, key) {
    const s2 = speedsOf()[mode] || {};
    if (s2[key] > 0) return s2[key];
    const d = Sim.MODE_DEFAULTS[mode];
    return key === 'yawDeg' ? Math.round(d.yaw / DEG) : d[key];
  }
  const speedDefault = (mode, key) => { const d = Sim.MODE_DEFAULTS[mode]; return key === 'yawDeg' ? Math.round(d.yaw / DEG) : d[key]; };
  function buildSpeedTable() {
    $('speedTitle').textContent = 'Velocidade de cada modo — ' + Sim.MODELS[settings.model].name;
    const tb = $('speedTable').querySelector('tbody');
    tb.innerHTML = Sim.MODE_ORDER.map((md) => '<tr><td><b>' + Sim.MODE_DEFAULTS[md].name + '</b></td>' + SPEED_KEYS.map(([k, , mn]) =>
      '<td><span class="spd"><input type="number" data-md="' + md + '" data-k="' + k + '" min="' + mn + '" step="0.5" value="' + speedVal(md, k) + '">' +
      '<button type="button" class="rst" data-rmd="' + md + '" data-rk="' + k + '" title="Voltar ao padrão de fábrica">↺</button></span></td>').join('') + '</tr>').join('');
    tb.querySelectorAll('input').forEach((el) => el.addEventListener('change', () => {
      const md = el.dataset.md, k = el.dataset.k, sk = SPEED_KEYS.find((q) => q[0] === k);
      let v = parseFloat(String(el.value).replace(',', '.'));
      if (!(v > 0)) v = speedVal(md, k);
      v = Math.max(sk[2], v);
      speedsOf()[md] = Object.assign({}, speedsOf()[md], { [k]: v });
      saveSettings(); applySettings(); buildSpeedTable();
    }));
    tb.querySelectorAll('[data-rmd]').forEach((b) => b.addEventListener('click', () => {
      const o = Object.assign({}, speedsOf()[b.dataset.rmd]); delete o[b.dataset.rk];
      speedsOf()[b.dataset.rmd] = o; saveSettings(); applySettings(); buildSpeedTable();
    }));
    // destaque e avisos
    const warns = [];
    tb.querySelectorAll('input').forEach((el) => {
      const md = el.dataset.md, k = el.dataset.k, v = speedVal(md, k), r = Sim.realMax(md, k), sk = SPEED_KEYS.find((q) => q[0] === k);
      const btn = el.nextSibling;
      btn.classList.toggle('mod', !same(v, speedDefault(md, k)));
      el.classList.toggle('over', v > r);
      if (v > r) warns.push(Sim.MODE_DEFAULTS[md].name + ', ' + sk[4] + ' ' + fmtN(v) + ' ' + sk[3] + ': o máximo real é ' + fmtN(r) + ' ' + sk[3]);
    });
    $('speedWarn').innerHTML = warns.length ? '⚠ Não é realista (o ' + Sim.MODELS[settings.model].short + ' de verdade não chega nisso):<br>' + warns.join('<br>') : '';
    $('speedWarn').style.display = warns.length ? 'block' : 'none';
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
  function refreshMenuBtns() {
    $('okDesc').innerHTML = 'Botão ' + settings.menuOk + ' — aparece como ' + MenuNav.glyph(settings, 'ok');
    $('backDesc').innerHTML = 'Botão ' + settings.menuBack + ' — aparece como ' + MenuNav.glyph(settings, 'back');
  }
  $('sGlyphs').addEventListener('change', refreshMenuBtns);
  $('bMenuOk').addEventListener('click', () => { $('okDesc').textContent = 'Aperte na manete o botão de confirmar…'; MenuNav.capture('menuOk', () => { saveSettings(); refreshMenuBtns(); }); });
  $('bMenuBack').addEventListener('click', () => { $('backDesc').textContent = 'Aperte na manete o botão de voltar…'; MenuNav.capture('menuBack', () => { saveSettings(); refreshMenuBtns(); }); });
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
  renderPilot();
  requestAnimationFrame(frame);
  $('bCrashReset').addEventListener('click', () => resetFlight()); // botão no aviso "O drone caiu"
  // celular: troca de mapa (cidade e campo / zona de guerra): guarda e recarrega com a tela de carregamento
  { const m = U.MAPS.find((x) => x.id === U.map); if (m) $('sideHint').innerHTML = '<b>Mapa aberto: ' + m.name + '.</b> Em “Mapas”, no menu ao lado, ficam os 3 mapas e as missões de cada um.'; }
  // troca de mapa (celular): recarrega; 'then' = o que começar sozinho ao abrir ('free', 'fpv' ou uma missão)
  function switchMap(m, then) { Profiles.flush(); settings.map = m; settings.spot = null; settings.pendingStart = then || null; saveSettings(); location.reload(); }
  // voo livre num mapa: no celular abre o mapa; no PC escolhe um lugar daquela área para decolar
  const MAP_SPOT = { city: () => 'base', park: () => world.park.spots[0] && world.park.spots[0].id, war: () => world.war.spots[0] && world.war.spots[0].id };
  function play(m, t) {
    if (U.map !== 'all' && m !== U.map) { switchMap(m, t); return; }
    if (t === 'free' || t === 'fpv') {
      if (U.map === 'all') { const id = MAP_SPOT[m](), sp = world.spots.find((x) => x.id === id); if (sp) { settings.spot = { x: sp.x, z: sp.z }; chosenSpot = Spots.resolve(world, sp.x, sp.z); saveSettings(); } }
      $(t === 'free' ? 'bFree' : 'bFpv').click();
      return;
    }
    startExercise(t);
  }
  MenuSide.init({ showPanel, started: () => started, switchMap, play }); // menu em barra lateral (depois de montar a ajuda dos ajustes)
  window.__sim = { scene, drone, env, settings, world, renderer, nav, applySettings, avoid, pilotFig, showPanel, goSpot, takePhoto: () => { photoReq = true; }, drop: () => dropBomb(), // para testes
    setView: (v) => { view = v; snapCamera(); }, cam: (p, t) => { camOverride = p ? { p, t } : null; }, start: startExercise, get gimbal() { return gimbal; }, set gimbal(v) { gimbal = v; } };
})();
