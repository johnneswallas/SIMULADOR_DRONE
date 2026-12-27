/* O piloto: boneco em pé segurando o controle (vira para acompanhar o drone) e, na visão do piloto,
   as mãos com o controle e o celular na parte de baixo da tela (a tela do celular mostra a câmera do drone). */
(function () {
  'use strict';
  const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);

  // cilindro entre dois pontos
  function limb(a, b, r0, r1, mat) {
    V1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = V1.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 8), mat);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(UPV, V1.normalize());
    return m;
  }

  function controller(scale) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.085), M(0x2a2d31));
    g.add(body);
    for (const sx of [-0.06, 0.06]) { // empunhaduras
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 10), M(0x24272a));
      h.rotation.x = Math.PI / 2; h.position.set(sx * 1.3, -0.012, 0.02); g.add(h);
    }
    const sticks = [];
    for (const sx of [-0.045, 0.045]) {
      const s = new THREE.Group(); s.position.set(sx, 0.018, 0.006);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 6), M(0x111111)); rod.position.y = 0.01; s.add(rod);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.005, 10), M(0x3b3f44)); cap.position.y = 0.021; s.add(cap);
      g.add(s); sticks.push(s);
    }
    // suporte e celular em cima
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.012), M(0x2a2d31)); arm.position.set(0, 0.035, -0.04); g.add(arm);
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.008), M(0x0d0f12));
    phone.position.set(0, 0.075, -0.045); phone.rotation.x = -0.25; g.add(phone);
    g.scale.setScalar(scale || 1);
    return { g, sticks, phone };
  }

  /* junta as malhas dentro de grp (menos o filho skip) numa só, com as cores nos vértices */
  function collapse(grp, skip) {
    grp.updateMatrixWorld(true);
    const inv = grp.matrixWorld.clone().invert(), m = new U.Merger(), rel = new THREE.Matrix4(), gone = [];
    grp.children.forEach((c) => {
      if (c === skip) return;
      c.traverse((o) => { if (o.isMesh) m.add(o.geometry, rel.multiplyMatrices(inv, o.matrixWorld), o.material.color.getHex()); });
      gone.push(c);
    });
    gone.forEach((c) => grp.remove(c));
    grp.add(m.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  function figure() {
    const g = new THREE.Group();
    const skin = M(0xd9a982), shirt = M(0x2f6fb0), jeans = M(0x2b3a55), shoe = M(0x1e1e1e), capM = M(0xc73a2a);
    for (const sx of [-0.1, 0.1]) {
      g.add(limb([sx, 0.06, 0], [sx, 0.88, 0], 0.06, 0.07, jeans));
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.25), shoe); sh.position.set(sx, 0.035, -0.04); g.add(sh);
    }
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.2), jeans); hips.position.y = 0.92; g.add(hips);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.52, 0.23), shirt); torso.position.y = 1.24; g.add(torso);
    // braços segurando o controle na frente do peito
    for (const sx of [-1, 1]) {
      g.add(limb([sx * 0.22, 1.46, 0], [sx * 0.21, 1.2, -0.07], 0.045, 0.05, shirt));
      g.add(limb([sx * 0.21, 1.2, -0.07], [sx * 0.1, 1.19, -0.3], 0.04, 0.045, skin));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skin); hand.position.set(sx * 0.1, 1.19, -0.31); g.add(hand);
    }
    const rc = controller(1.1); rc.g.position.set(0, 1.21, -0.33); rc.g.rotation.x = 0.55; g.add(rc.g);
    // cabeça (olha para o drone)
    const head = new THREE.Group(); head.position.y = 1.53; g.add(head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 8), skin); neck.position.y = 0.02; head.add(neck);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skin); face.position.y = 0.15; face.scale.set(1, 1.12, 1.02); head.add(face);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), capM); cap.position.y = 0.17; head.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.11), capM); brim.position.set(0, 0.175, -0.13); head.add(brim);
    // o boneco tinha ~23 peças (uma chamada de desenho cada): vira 2 malhas (corpo com o controle, e cabeça que gira)
    collapse(head, null); collapse(g, head);
    return { g, head };
  }

  function build(scene, quality) {
    const f = figure();
    scene.add(f.g);
    let yaw = 0, pitch = 0;
    // mãos e controle presos na câmera (só na visão do piloto)
    const hands = new THREE.Group();
    const rc = controller(1);
    rc.g.position.set(0, -0.175, -0.46); rc.g.rotation.x = 0.75; rc.g.scale.setScalar(0.9); hands.add(rc.g);
    const skin = M(0xd9a982);
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), skin); h.scale.set(0.032, 0.026, 0.05);
      h.position.set(sx * 0.088, -0.19, -0.445); hands.add(h);
      const th = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), skin); th.scale.set(0.012, 0.01, 0.026);
      th.position.set(sx * 0.054, -0.166, -0.452); th.rotation.y = sx * 0.6; hands.add(th);
    }
    hands.visible = false;
    // tela do celular com a imagem da câmera do drone
    let rt = null, screen = null;
    if (quality !== 'leve') {
      rt = new THREE.WebGLRenderTarget(320, 150);
      screen = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.068), new THREE.MeshBasicMaterial({ map: rt.texture, fog: false }));
      screen.position.set(0, 0, 0.0045); rc.phone.add(screen);
    }
    let frameN = 0;
    return {
      hands,
      // pos = olhos do piloto; alvo = drone
      update(dt, pos, target, show) {
        f.g.visible = show;
        f.g.position.set(pos.x, pos.y - 1.7, pos.z);
        const dx = target.x - pos.x, dz = target.z - pos.z, dy = target.y - pos.y;
        const want = Math.atan2(dx, -dz), k = Math.min(1, dt * 3);
        yaw += Sim.angDiff(want, yaw) * k;
        f.g.rotation.y = -yaw;
        const el = Math.atan2(dy, Math.hypot(dx, dz) + 0.01);
        pitch += (Math.max(-0.5, Math.min(1.0, el)) - pitch) * k;
        f.head.rotation.x = pitch;
      },
      sticks(phys, stickMode) { // alavancas do controle na mão acompanham as de verdade
        const set = (s, x, y) => { s.rotation.set(-y * 0.45, 0, -x * 0.45); };
        set(rc.sticks[0], phys.lx || 0, phys.ly || 0); set(rc.sticks[1], phys.rx || 0, phys.ry || 0);
      },
      // desenha a câmera do drone na tela do celular (a cada 2 quadros)
      screen(renderer, scene, fpvCam) {
        if (!rt || !hands.visible) return;
        if ((frameN++ & 1) === 1) return;
        const vis = hands.visible; hands.visible = false;
        renderer.setRenderTarget(rt); renderer.render(scene, fpvCam); renderer.setRenderTarget(null);
        hands.visible = vis;
      },
    };
  }

  window.PilotFig = { build };
})();
