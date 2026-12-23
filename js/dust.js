/* Poeira e respingos: partículas macias que crescem, vão com o vento e somem.
   Dust.emit(x, y, z, n, o)  o: { color, size, grow, spread, up, out, vx, vz, life, alpha, g, drag }
   Dust.system(scene, n) cria outro conjunto (a água do pivô usa o seu, para não gastar a poeira). */
(function () {
  'use strict';

  const VS = [
    'attribute float aSize; attribute float aAlpha; attribute vec3 aColor;',
    'uniform float uScale; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float d = max(0.5, -mv.z);',
    '  gl_PointSize = clamp(aSize * uScale / d, 0.0, 256.0);',
    '  vA = aAlpha * clamp(1.0 - (d - 250.0) / 200.0, 0.0, 1.0); vC = aColor;',
    '}',
  ].join('\n');
  const FS = [
    'uniform float uBright; varying float vA; varying vec3 vC;',
    'void main() {',
    '  vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0;',
    '  if (r > 1.0) discard;',
    '  gl_FragColor = vec4(vC * uBright, vA * (1.0 - r) * (1.0 - r));',
    '}',
  ].join('\n');
  const SZ = new THREE.Vector2(), C = new THREE.Color();

  function system(scene, n) {
    const pos = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), col = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3), age = new Float32Array(n), life = new Float32Array(n), s0 = new Float32Array(n), grow = new Float32Array(n);
    const a0 = new Float32Array(n), g = new Float32Array(n), drag = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    const aPos = new THREE.BufferAttribute(pos, 3), aSize = new THREE.BufferAttribute(size, 1), aAlpha = new THREE.BufferAttribute(alpha, 1), aCol = new THREE.BufferAttribute(col, 3);
    [aPos, aSize, aAlpha, aCol].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('position', aPos); geo.setAttribute('aSize', aSize); geo.setAttribute('aAlpha', aAlpha); geo.setAttribute('aColor', aCol);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const material = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 500 }, uBright: { value: 1 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false; points.visible = false; points.renderOrder = 2;
    // tamanho na tela: depende da altura da imagem e do campo de visão da câmera
    points.onBeforeRender = (renderer, sc, camera) => { renderer.getDrawingBufferSize(SZ); material.uniforms.uScale.value = SZ.y * camera.projectionMatrix.elements[5] * 0.5; };
    scene.add(points);
    U.TOD.on(() => { material.uniforms.uBright.value = U.TOD.pick(1, 0.7, 0.32); });
    let next = 0, alive = 0;

    function emit(x, y, z, count, o) {
      o = o || {};
      C.setHex(o.color == null ? 0xa88a62 : o.color);
      const spread = o.spread == null ? 0.5 : o.spread, up = o.up == null ? 0.6 : o.up, out = o.out || 0;
      const L = o.life || 2, S = o.size || 0.6, Gr = o.grow == null ? 1.2 : o.grow, A = o.alpha == null ? 0.5 : o.alpha;
      let k = Math.floor(count); if (Math.random() < count - k) k++;
      for (let j = 0; j < k; j++) {
        const i = next; next = (next + 1) % n;
        if (age[i] >= life[i]) alive++;
        const a = Math.random() * Math.PI * 2, r = Math.random() * spread;
        pos[i * 3] = x + Math.cos(a) * r; pos[i * 3 + 1] = y + (Math.random() - 0.3) * spread * 0.3; pos[i * 3 + 2] = z + Math.sin(a) * r;
        vel[i * 3] = Math.cos(a) * out * (0.6 + Math.random() * 0.6) + (o.vx || 0) + (Math.random() - 0.5) * 0.4;
        vel[i * 3 + 1] = up * (0.5 + Math.random() * 0.8);
        vel[i * 3 + 2] = Math.sin(a) * out * (0.6 + Math.random() * 0.6) + (o.vz || 0) + (Math.random() - 0.5) * 0.4;
        age[i] = 0; life[i] = L * (0.7 + Math.random() * 0.6); s0[i] = S * (0.7 + Math.random() * 0.6); grow[i] = Gr;
        a0[i] = A; g[i] = o.g || 0; drag[i] = o.drag == null ? 1.6 : o.drag;
        const sh = 0.9 + Math.random() * 0.2;
        col[i * 3] = C.r * sh; col[i * 3 + 1] = C.g * sh; col[i * 3 + 2] = C.b * sh;
      }
      if (k) points.visible = true;
    }

    function update(dt, wind) {
      if (!alive) { if (points.visible) points.visible = false; return; }
      const wx = wind ? wind.x : 0, wz = wind ? wind.z : 0;
      let live = 0;
      for (let i = 0; i < n; i++) {
        if (age[i] >= life[i]) { if (alpha[i] !== 0) alpha[i] = 0; continue; }
        age[i] += dt;
        const t = age[i] / life[i];
        if (t >= 1) { alpha[i] = 0; continue; }
        live++;
        const kd = Math.min(1, drag[i] * dt);
        vel[i * 3] += (wx - vel[i * 3]) * kd * 0.6; vel[i * 3 + 2] += (wz - vel[i * 3 + 2]) * kd * 0.6;
        vel[i * 3 + 1] += (-g[i] - vel[i * 3 + 1] * drag[i] * 0.5) * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.02) { pos[i * 3 + 1] = 0.02; if (g[i] > 0) age[i] = life[i]; else vel[i * 3 + 1] = Math.abs(vel[i * 3 + 1]) * 0.2; }
        size[i] = s0[i] * (1 + grow[i] * t * 2);
        alpha[i] = a0[i] * Math.min(1, t * 8) * (1 - t);
      }
      alive = live;
      aPos.needsUpdate = aSize.needsUpdate = aAlpha.needsUpdate = aCol.needsUpdate = true;
    }

    return { emit, update, points, get alive() { return alive; } };
  }

  let main = null;
  const POOL = { alto: 1400, medio: 800, leve: 380 };
  window.Dust = {
    init(scene) { main = system(scene, POOL[U.quality] || 800); },
    emit(x, y, z, n, o) { if (main) main.emit(x, y, z, n, o); },
    update(dt, wind) { if (main) main.update(dt, wind); },
    system,
    get alive() { return main ? main.alive : 0; },
  };
})();
