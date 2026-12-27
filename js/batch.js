/* Junta peças fixas em lotes (menos chamadas de desenho, que é o que mais pesa no processador do celular).
   - Alguns segundos depois de abrir, olha as peças do mapa que NÃO se mexeram, não mudaram de cor nem sumiram.
   - Peças com material equivalente, na mesma região de 200 × 200 m, viram uma malha só (o lote).
     A peça original fica no lugar, só não é desenhada (camada desligada).
   - A cada 0,25 s confere as peças: se uma se mexer, sumir ou mudar de cor (porta, explosão, luz que acende),
     ela sai do lote e volta a ser desenhada sozinha. */
(function () {
  const MAX_TRI = 4000, CELL = 200, T_SNAP = 1.5, T_BUILD = 4.5;
  let scene = null, roots = null, t = 0, t0 = 0, cands = null, built = false, nextCheck = 0;
  const members = [], batches = new Set(), stats = {};

  const hex = (c) => (c && c.getHex ? c.getHex() : -1);
  const bake = (m) => !m.map && (m.type === 'MeshLambertMaterial' || m.type === 'MeshBasicMaterial');
  function matKey(m) {
    return [m.type, bake(m) ? 'cor' : hex(m.color), hex(m.emissive), m.map ? m.map.uuid : '', m.vertexColors ? 1 : 0, m.side, m.opacity, m.alphaTest, m.fog ? 1 : 0,
      m.depthWrite ? 1 : 0, m.depthTest ? 1 : 0, m.polygonOffset ? m.polygonOffsetFactor + '/' + m.polygonOffsetUnits : '', m.flatShading ? 1 : 0, m.wireframe ? 1 : 0, m.toneMapped ? 1 : 0].join(',');
  }
  const matState = (m) => hex(m.color) + '|' + hex(m.emissive) + '|' + m.opacity + '|' + (m.map ? m.map.uuid : '') + '|' + m.visible;
  function sig(g, m) {
    if (bake(m)) return g.attributes.normal ? 'pn' : 'p';
    return ['position', 'normal', 'color', 'uv'].filter((n) => g.attributes[n]).map((n) => n + g.attributes[n].itemSize).join('+');
  }
  function shown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
  function eligible(o) {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.noBatch || o.userData.chunkPiece) return false;
    const m = o.material;
    if (!m || Array.isArray(m) || m.transparent || o.renderOrder || !/^Mesh(Lambert|Basic|Phong|Standard)Material$/.test(m.type)) return false;
    if (m.onBeforeCompile && m.onBeforeCompile.toString().length > 40) return false; // shader alterado
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position || !g.attributes.position.count || g.morphAttributes.position) return false; // grupos da geometria não importam com um material só
    if (Object.values(g.attributes).some((a) => a.isInterleavedBufferAttribute)) return false;
    return (g.index ? g.index.count : g.attributes.position.count) / 3 <= MAX_TRI;
  }

  /* roots: objetos do mapa (o drone, o piloto e o céu ficam de fora) */
  function init(sc, rootList) { scene = sc; roots = rootList; }

  function snapshot() {
    cands = [];
    roots.forEach((r) => r.traverse((o) => {
      if (!eligible(o) || !shown(o)) return;
      o.updateMatrixWorld();
      cands.push({ o, mw: Float32Array.from(o.matrixWorld.elements), ms: matState(o.material) });
    }));
  }
  const same = (a, e) => { for (let i = 0; i < 16; i++) if (Math.abs(a[i] - e[i]) > 1e-5) return false; return true; };
  const still = (c) => c.o.parent && shown(c.o) && same(c.mw, c.o.matrixWorld.elements) && matState(c.o.material) === c.ms;

  function build() {
    const groups = new Map(), box = new THREE.Box3(), cen = new THREE.Vector3();
    for (const c of cands) {
      if (!still(c)) continue;
      const g = c.o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      box.copy(g.boundingBox).applyMatrix4(c.o.matrixWorld).getCenter(cen);
      const key = matKey(c.o.material) + '#' + sig(g, c.o.material) + '#' + Math.floor(cen.x / CELL) + ',' + Math.floor(cen.z / CELL);
      let L = groups.get(key); if (!L) groups.set(key, L = []);
      L.push(c);
    }
    stats.cands = cands.length; stats.groups = groups.size; stats.singles = 0; stats.keys = [];
    groups.forEach((L, k) => { if (L.length < 2) { stats.singles++; if (stats.keys.length < 30) stats.keys.push(k.slice(0, 90)); } });
    groups.forEach((L) => {
      if (L.length < 2) return;
      const m0 = L[0].o.material, b = { list: L, mesh: null, mat: m0.clone(), bake: bake(m0) };
      if (b.bake) { b.mat.vertexColors = true; b.mat.color.setHex(0xffffff); }
      L.forEach((c) => { c.b = b; c.o.userData.batched = b; c.o.layers.mask = 0; members.push(c); });
      batches.add(b);
      rebuild(b);
    });
    cands = null; built = true;
  }

  const NM = new THREE.Matrix3(), V = new THREE.Vector3();
  function rebuild(b) {
    if (b.mesh) { scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh = null; }
    if (b.reg) { const i = Lod.chunks.indexOf(b.reg); if (i >= 0) Lod.chunks.splice(i, 1); b.reg = null; }
    if (!b.list.length) { batches.delete(b); return; }
    const parts = b.list.map((c) => (c.o.geometry.index ? c.o.geometry.toNonIndexed() : c.o.geometry));
    const names = b.bake ? (parts[0].attributes.normal ? ['position', 'normal', 'color'] : ['position', 'color'])
      : Object.keys(parts[0].attributes).filter((n) => ['position', 'normal', 'color', 'uv'].includes(n));
    const size = (n) => (n === 'uv' ? 2 : n === 'color' && b.bake ? 3 : parts[0].attributes[n].itemSize);
    let total = 0; parts.forEach((g) => { total += g.attributes.position.count; });
    const out = {}; names.forEach((n) => { out[n] = new Float32Array(total * size(n)); });
    let off = 0;
    parts.forEach((g, k) => {
      const mw = b.list[k].o.matrixWorld, cnt = g.attributes.position.count;
      NM.getNormalMatrix(mw);
      const mc = b.list[k].o.material.color, vc = b.list[k].o.material.vertexColors;
      names.forEach((n) => {
        const at = g.attributes[n], sz = size(n), dst = out[n];
        if (n === 'color' && b.bake) { // cor do material × cor do vértice (se o material usava)
          for (let i = 0; i < cnt; i++) {
            const has = vc && at, isz = has ? at.itemSize : 0, kk = has && at.normalized ? (at.array instanceof Uint8Array ? 1 / 255 : 1 / 65535) : 1;
            dst[(off + i) * 3] = mc.r * (has ? at.array[i * isz] * kk : 1);
            dst[(off + i) * 3 + 1] = mc.g * (has ? at.array[i * isz + 1] * kk : 1);
            dst[(off + i) * 3 + 2] = mc.b * (has ? at.array[i * isz + 2] * kk : 1);
          }
          return;
        }
        for (let i = 0; i < cnt; i++) {
          if (n === 'position') { V.fromBufferAttribute(at, i).applyMatrix4(mw); dst[(off + i) * 3] = V.x; dst[(off + i) * 3 + 1] = V.y; dst[(off + i) * 3 + 2] = V.z; }
          else if (n === 'normal') { V.fromBufferAttribute(at, i).applyMatrix3(NM).normalize(); dst[(off + i) * 3] = V.x; dst[(off + i) * 3 + 1] = V.y; dst[(off + i) * 3 + 2] = V.z; }
          else { const k = at.normalized ? (at.array instanceof Uint8Array ? 1 / 255 : at.array instanceof Uint16Array ? 1 / 65535 : 1) : 1; for (let j = 0; j < sz; j++) dst[(off + i) * sz + j] = at.array[i * sz + j] * k; }
        }
      });
      off += cnt;
    });
    const geo = new THREE.BufferGeometry();
    names.forEach((n) => geo.setAttribute(n, new THREE.BufferAttribute(out[n], size(n))));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.userData.noBatch = true; mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    b.mesh = mesh;
    b.reg = { m: mesh, c: geo.boundingSphere.center.clone(), r: geo.boundingSphere.radius };
    Lod.chunks.push(b.reg);
  }

  function check() {
    const dirty = new Set();
    for (let i = members.length - 1; i >= 0; i--) {
      const c = members[i];
      if (still(c)) continue;
      if (stats.out == null) stats.out = {};
      const why = !c.o.parent ? 'removida' : !shown(c.o) ? 'sumiu' : matState(c.o.material) !== c.ms ? 'cor' : 'mexeu';
      stats.out[why] = (stats.out[why] || 0) + 1;
      // mexeu, sumiu ou mudou de cor: sai do lote e volta a ser desenhada sozinha
      members.splice(i, 1);
      c.b.list.splice(c.b.list.indexOf(c), 1);
      c.o.userData.batched = null; c.o.layers.mask = 1;
      dirty.add(c.b);
    }
    dirty.forEach(rebuild);
  }

  function update(dt) {
    if (!scene) return;
    t = performance.now() / 1000 - (t0 || (t0 = performance.now() / 1000)); // tempo real (no celular lento o dt é cortado)
    if (!built) {
      if (!cands && t > T_SNAP) snapshot();
      else if (cands && t > T_BUILD) build();
      return;
    }
    if (t >= nextCheck) { nextCheck = t + 0.25; check(); }
  }

  window.Batch = { init, update, batches, members, stats };
})();
