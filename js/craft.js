/* Modelos 3D dos drones da etapa 5 (mesma interface do DJI dobrável do main.js:
   { group, props, discs, rear, glows }, frente = -z, centro no pé do drone + BODY_H).
   - duct: cinewhoop tipo Avata 2 (hélices dentro de dutos, câmera na frente)
   - matrice: drone industrial tipo Matrice 350 (braços longos, trem de pouso, câmera de inspeção embaixo)
   - agras: pulverizador tipo Agras T50 (4 braços com hélices coaxiais de 54", tanque, barra de bicos) */
(function () {
  'use strict';
  const L = (c) => new THREE.MeshLambertMaterial({ color: c });
  function led(group, x, y, z, front, rear, glows, glowTex, size) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size * 0.5, 6, 4), new THREE.MeshBasicMaterial({ color: front ? 0xff2020 : 0x20ff40 }));
    m.position.set(x, y, z); group.add(m);
    if (!front) rear.push(m);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: front ? 0xff3030 : 0x30ff50, sizeAttenuation: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    s.scale.set(0.022, 0.022, 1); s.position.copy(m.position); group.add(s); glows.push({ s, front });
  }
  function prop(group, x, y, z, r, blades, color, props, discs) {
    const p = new THREE.Group(); p.position.set(x, y, z);
    for (let k = 0; k < blades; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(r, r * 0.025, r * 0.16), L(color)); b.position.x = r / 2;
      const piv = new THREE.Group(); piv.rotation.y = k * Math.PI * 2 / blades; piv.add(b); p.add(piv);
    }
    group.add(p); props.push(p);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(x, y + 0.002, z); group.add(disc); discs.push(disc);
  }

  function duct(glowTex) {
    const group = new THREE.Group(), props = [], discs = [], rear = [], glows = [];
    const gray = L(0x3a3d42), light = L(0x8a8f96), black = L(0x15161a);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.15), gray); body.position.y = 0.035; group.add(body);
    const bat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.08), light); bat.position.set(0, 0.07, 0.03); group.add(bat);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.025), black); cam.position.set(0, 0.035, -0.085); group.add(cam);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 12), L(0x2a4a7a)); lens.rotation.x = Math.PI / 2; lens.position.set(0, 0.035, -0.1); group.add(lens);
    // dutos: anéis em volta das 4 hélices (o drone pode raspar sem quebrar a hélice)
    const R = 0.047;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], i) => {
      const x = sx * 0.067, z = sz * 0.062;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.006, R + 0.006, 0.03, 20, 1, true), gray); ring.material.side = THREE.DoubleSide; ring.position.set(x, 0.035, z); group.add(ring);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(R + 0.006, 0.004, 4, 20), light); lip.rotation.x = Math.PI / 2; lip.position.set(x, 0.05, z); group.add(lip);
      const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 10), black); mot.position.set(x, 0.03, z); group.add(mot);
      prop(group, x, 0.042, z, R - 0.002, 3, 0x202020, props, discs);
      led(group, x, 0.018, z + (sz < 0 ? -0.05 : 0.05), sz < 0, rear, glows, glowTex, 0.012);
    });
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.2), black); skid.position.y = 0.006; group.add(skid);
    return { group, props, discs, rear, glows, scale: 1 };
  }

  function matrice(glowTex) {
    const group = new THREE.Group(), props = [], discs = [], rear = [], glows = [];
    const dark = L(0x26292d), gray = L(0x55595e), white = L(0xdadcdf);
    const H = 0.42; // altura do corpo acima do chão (trem de pouso alto, para a câmera de baixo)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.42), dark); body.position.y = H; group.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.3), gray); top.position.y = H + 0.08; group.add(top);
    for (const sx of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.2), white); b.position.set(sx * 0.07, H + 0.17, 0.02); group.add(b); } // 2 baterias TB65
    const rtk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), white); rtk.position.set(0, H + 0.33, 0.1); group.add(rtk);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), gray); mast.position.set(0, H + 0.28, 0.1); group.add(mast);
    // braços: 895 mm de entre-eixos, hélices de 21"
    const arm = 0.4475, pr = 0.267;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const a = Math.atan2(sx, sz), x = Math.sin(a) * arm, z = Math.cos(a) * arm;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, arm, 10), dark); tube.rotation.x = Math.PI / 2; tube.rotation.y = 0;
      const ag = new THREE.Group(); ag.rotation.y = a; tube.position.z = arm / 2; ag.add(tube); ag.position.y = H + 0.03; group.add(ag);
      const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14), gray); mot.position.set(x, H + 0.07, z); group.add(mot);
      prop(group, x, H + 0.1, z, pr, 2, 0x18191b, props, discs);
      led(group, x, H + 0.01, z, sz < 0, rear, glows, glowTex, 0.02);
    });
    // trem de pouso e câmera de inspeção (zoom + térmica) num gimbal por baixo
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, H, 6), dark); leg.position.set(sx * 0.2, H / 2, -0.12); leg.rotation.z = sx * 0.25; group.add(leg);
      const leg2 = leg.clone(); leg2.position.z = 0.12; group.add(leg2);
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.45, 8), dark); skid.rotation.x = Math.PI / 2; skid.position.set(sx * 0.25, 0.012, 0); group.add(skid);
    }
    const gim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.12), L(0x34373b)); gim.position.set(0, H - 0.14, -0.14); group.add(gim);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 14), L(0x1d3550)); lens.rotation.x = Math.PI / 2; lens.position.set(0, H - 0.14, -0.205); group.add(lens);
    return { group, props, discs, rear, glows, scale: 1 };
  }

  function agras(glowTex) {
    const group = new THREE.Group(), props = [], discs = [], rear = [], glows = [];
    const dark = L(0x2b2e33), gray = L(0x6a6e74), orange = L(0xe0e2e4);
    const H = 0.85;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.25, 0.8), dark); frame.position.y = H + 0.35; group.add(frame);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.7), orange); shell.position.y = H + 0.56; group.add(shell);
    const bat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.22), gray); bat.position.set(0, H + 0.4, 0.42); group.add(bat);
    // tanque de 40 L (branco translúcido) com o nível de calda dentro
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.46), new THREE.MeshLambertMaterial({ color: 0xf2f2ee, transparent: true, opacity: 0.55 })); tank.position.y = H; group.add(tank);
    const liquid = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.47, 0.43), L(0x4f86c6)); liquid.position.y = H - 0.235; liquid.geometry.translate(0, 0.235, 0); group.add(liquid);
    // 4 braços dobráveis, cada um com 2 motores (coaxial) e hélices de 54"
    const arm = 1.1, pr = 0.68;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const a = Math.atan2(sx, sz), x = Math.sin(a) * arm, z = Math.cos(a) * arm;
      const ag = new THREE.Group(); ag.rotation.y = a; ag.position.y = H + 0.4;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, arm, 10), dark); tube.rotation.x = Math.PI / 2; tube.position.z = arm / 2; ag.add(tube); group.add(ag);
      const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 14), gray); mot.position.set(x, H + 0.4, z); group.add(mot);
      prop(group, x, H + 0.57, z, pr, 2, 0x111111, props, discs);
      prop(group, x, H + 0.23, z, pr, 2, 0x111111, props, discs);
      // bico centrífugo embaixo de cada braço de trás (o T50 tem 2 a 4)
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 10), gray); noz.position.set(x * 0.82, H + 0.12, z * 0.82); group.add(noz);
      led(group, x, H + 0.32, z, sz < 0, rear, glows, glowTex, 0.04);
    });
    // trem de pouso alto (passa por cima da lavoura)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, H + 0.2, 8), dark); leg.position.set(sx * 0.35, (H + 0.2) / 2, sz * 0.3); leg.rotation.z = sx * 0.18; group.add(leg); }
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), dark); skid.rotation.x = Math.PI / 2; skid.position.set(sx * 0.45, 0.03, 0); group.add(skid);
    }
    // radar de terreno na frente e atrás
    for (const sz of [-1, 1]) { const r = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), orange); r.scale.y = 0.6; r.position.set(0, H + 0.1, sz * 0.5); group.add(r); }
    return { group, props, discs, rear, glows, liquid, scale: 1 };
  }

  window.Craft = { duct, matrice, agras };
})();
