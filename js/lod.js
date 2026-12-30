/* Nível de detalhe (LOD) para objetos repetidos: árvores, postes, bancos...
   Cada grupo tem duas versões do mesmo objeto:
   - "longe": modelo simplificado (poucos triângulos), desenhado para todos os objetos do grupo;
   - "perto": o modelo detalhado de sempre, só para os que estão a menos de `dist` metros da câmera.
   Quem está perto some da versão "longe" (escala zero) e aparece na "perto". A lista de quem está perto
   é refeita quando a câmera anda alguns metros. Só o desenho muda: a colisão de cada objeto continua a mesma. */
(function () {
  const groups = [];
  const BASE = { alto: 160, medio: 110, leve: 70 }[U.quality] || 110;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), M = new THREE.Matrix4();
  let lastX = 1e9, lastZ = 1e9, lastK = 0, stamp = 0;

  /* scene, geometria de perto, geometria de longe, material, quantidade, { dist: fator da distância, cap: máximo perto, nearMat } */
  function make(scene, nearGeo, farGeo, material, n, opt) {
    opt = opt || {};
    n = Math.max(1, n);
    const cap = Math.min(n, opt.cap || 400);
    const far = new THREE.InstancedMesh(farGeo, material, n), near = new THREE.InstancedMesh(nearGeo, opt.nearMat || material, cap);
    far.frustumCulled = near.frustumCulled = false; // instâncias espalhadas: o recorte padrão usaria só a origem
    near.count = 0;
    const g = { far, near, n, cap, f: opt.dist || 1, mats: new Float32Array(n * 16), pos: new Float32Array(n * 3), cols: null, inNear: new Uint8Array(n), used: 0 };
    g.set = (i, m, c) => {
      m.toArray(g.mats, i * 16);
      g.pos[i * 3] = m.elements[12]; g.pos[i * 3 + 1] = m.elements[13]; g.pos[i * 3 + 2] = m.elements[14];
      far.setMatrixAt(i, m);
      if (c) {
        if (!g.cols) { g.cols = new Float32Array(n * 3); near.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); } // cria a cor por instância antes do 1º desenho
        c.toArray(g.cols, i * 3); far.setColorAt(i, c);
      }
      g.used = Math.max(g.used, i + 1);
    };
    g.add = () => { far.count = g.used; scene.add(far); scene.add(near); groups.push(g); lastX = 1e9; return g; };
    return g;
  }

  function refresh(g, x, y, z, k) {
    const d = g.f * BASE * k, d2 = d * d, P = g.pos;
    let j = 0, changed = false;
    for (let i = 0; i < g.used; i++) {
      const dx = P[i * 3] - x, dz = P[i * 3 + 2] - z, dy = (P[i * 3 + 1] - y) * 0.5; // a altura conta menos (de cima a copa ainda aparece inteira)
      const want = j < g.cap && dx * dx + dz * dz + dy * dy < d2 ? 1 : 0;
      if (want) {
        M.fromArray(g.mats, i * 16); g.near.setMatrixAt(j, M);
        if (g.cols) { g.near.instanceColor.array.set(g.cols.subarray(i * 3, i * 3 + 3), j * 3); }
        j++;
      }
      if (want !== g.inNear[i]) {
        g.inNear[i] = want; changed = true;
        g.far.setMatrixAt(i, want ? ZERO : M.fromArray(g.mats, i * 16));
      }
    }
    g.near.count = j; g.near.layers.mask = j ? 1 : 0;
    g.near.instanceMatrix.needsUpdate = true;
    if (g.near.instanceColor) g.near.instanceColor.needsUpdate = true;
    if (changed) g.far.instanceMatrix.needsUpdate = true;
  }

  /* Malhas fixas grandes (muitas peças juntas numa malha só, espalhadas por centenas de metros) viram
     pedaços de CELL × CELL metros. Cada pedaço é desenhado só se estiver na tela e dentro da neblina.
     Os pedaços ficam como filhos da malha original (que fica vazia): esconder a original esconde todos. */
  const CELL = 200, chunks = [];
  function splitStatic(scene, skip) {
    let n = 0;
    scene.children.slice().forEach((o) => {
      if (o.isInstancedMesh && o.userData.chunk) { n += splitInstanced(o) ? 1 : 0; return; }
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || (skip && skip.includes(o)) || o.userData.noSplit) return;
      const g = o.geometry;
      if (!g || !g.attributes || !g.attributes.position || g.morphAttributes.position || Array.isArray(o.material) || g.groups.length > 1) return;
      const tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (tri < 2000) return;
      g.computeBoundingBox();
      const bb = g.boundingBox;
      if (Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) < CELL * 1.2 || bb.max.y - bb.min.y > 1500) return; // pequena demais, ou o céu
      o.updateMatrixWorld();
      const src = g.index ? g.toNonIndexed() : g, names = Object.keys(src.attributes), P = src.attributes.position.array;
      const cells = new Map(), V = new THREE.Vector3();
      for (let t = 0; t < src.attributes.position.count / 3; t++) {
        V.set((P[t * 9] + P[t * 9 + 3] + P[t * 9 + 6]) / 3, 0, (P[t * 9 + 2] + P[t * 9 + 5] + P[t * 9 + 8]) / 3).applyMatrix4(o.matrixWorld);
        const key = Math.floor(V.x / CELL) + ',' + Math.floor(V.z / CELL);
        let c = cells.get(key); if (!c) cells.set(key, c = []);
        c.push(t);
      }
      if (cells.size < 2) return;
      cells.forEach((list) => {
        const ng = new THREE.BufferGeometry();
        names.forEach((nm) => {
          const at = src.attributes[nm], sz = at.itemSize, arr = new at.array.constructor(list.length * 3 * sz);
          list.forEach((t, i) => arr.set(at.array.subarray(t * 3 * sz, (t + 1) * 3 * sz), i * 3 * sz));
          ng.setAttribute(nm, new THREE.BufferAttribute(arr, sz, at.normalized));
        });
        ng.computeBoundingSphere();
        const m = new THREE.Mesh(ng, o.material);
        m.userData.chunkPiece = true;
        m.renderOrder = o.renderOrder; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow;
        m.matrixAutoUpdate = false; m.updateMatrix();
        o.add(m);
        chunks.push({ m, c: ng.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), r: ng.boundingSphere.radius });
      });
      o.geometry = new THREE.BufferGeometry(); // a original fica vazia (só serve de "pasta")
      n++;
    });
    return n;
  }
  /* instâncias fixas (postes, fardos, contêineres...) marcadas com userData.chunk: uma malha por pedaço */
  function splitInstanced(o) {
    const n = o.count, g = o.geometry, A = o.instanceMatrix.array, C = o.instanceColor ? o.instanceColor.array : null;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const gr = g.boundingSphere.radius, cells = new Map(), M = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const key = Math.floor(A[i * 16 + 12] / CELL) + ',' + Math.floor(A[i * 16 + 14] / CELL);
      let c = cells.get(key); if (!c) cells.set(key, c = []);
      c.push(i);
    }
    if (cells.size < 2) { o.frustumCulled = false; return false; }
    cells.forEach((list) => {
      const sg = new THREE.BufferGeometry(); // mesma geometria (os dados vão uma vez só para a placa), esfera própria
      Object.keys(g.attributes).forEach((nm) => sg.setAttribute(nm, g.attributes[nm]));
      if (g.index) sg.setIndex(g.index);
      const m = new THREE.InstancedMesh(sg, o.material, list.length);
      const c = new THREE.Vector3();
      list.forEach((i, j) => { M.fromArray(A, i * 16); m.setMatrixAt(j, M); c.x += A[i * 16 + 12]; c.y += A[i * 16 + 13]; c.z += A[i * 16 + 14]; });
      c.divideScalar(list.length);
      let r = 0, sc = 1;
      list.forEach((i) => { r = Math.max(r, Math.hypot(A[i * 16 + 12] - c.x, A[i * 16 + 13] - c.y, A[i * 16 + 14] - c.z)); sc = Math.max(sc, Math.hypot(A[i * 16], A[i * 16 + 1], A[i * 16 + 2]), Math.hypot(A[i * 16 + 4], A[i * 16 + 5], A[i * 16 + 6])); });
      if (C) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); list.forEach((i, j) => m.instanceColor.array.set(C.subarray(i * 3, i * 3 + 3), j * 3)); }
      sg.boundingSphere = new THREE.Sphere(c.clone(), r + gr * sc + 0.5);
      m.renderOrder = o.renderOrder;
      o.add(m);
      chunks.push({ m, c, r: r + gr * sc, maxD: o.userData.maxD });
    });
    o.count = 0; o.frustumCulled = false;
    return true;
  }
  /* Fios (linhas) soltos e parados no mapa: cada um era uma chamada de desenho. Junta os de mesma cor
     em lotes de 200 m (segmentos de linha), que somem além da neblina como os outros pedaços. */
  function mergeLines(scene) {
    const groups = new Map();
    for (const o of scene.children.slice()) {
      if (!o.isLine || o.isLineSegments || o.userData.noBatch || !o.visible) continue;
      const pos = o.geometry.attributes.position;
      if (!pos || o.geometry.index || pos.count < 2) continue;
      o.updateMatrixWorld();
      const pts = []; const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).clone());
      const c = pts[0], key = o.material.color.getHexString() + '|' + Math.floor(c.x / 200) + '|' + Math.floor(c.z / 200);
      let g = groups.get(key);
      if (!g) groups.set(key, g = { mat: o.material, arr: [] });
      for (let i = 1; i < pts.length; i++) g.arr.push(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, pts[i].x, pts[i].y, pts[i].z);
      scene.remove(o); o.geometry.dispose();
    }
    let n = 0;
    groups.forEach((g) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.arr, 3));
      geo.computeBoundingSphere();
      const m = new THREE.LineSegments(geo, g.mat); m.userData.wires = true; scene.add(m); n++;
      const bs = geo.boundingSphere; chunks.push({ m, c: bs.center, r: bs.radius });
    });
    return n;
  }
  /* Objetos parados do mapa (casas, postes, placas...): o Three recalcula a matriz de cada objeto a cada quadro,
     mesmo sem ele mudar. Depois de alguns segundos, os que não mudaram deixam de ser recalculados. A cada 0,25 s
     confere todos: se algum mudou de posição, giro ou tamanho, volta a ser recalculado sempre. (Só no celular.) */
  const fm = { list: [], st: null, t: 0, on: false };
  function freezeMatrices(roots) {
    const L = [];
    roots.forEach((r) => r.traverse((o) => { if (o.matrixAutoUpdate && !o.isCamera && !o.isLight) L.push(o); }));
    const st = new Float64Array(L.length * 10);
    L.forEach((o, i) => {
      o.updateMatrix(); o.matrixAutoUpdate = false;
      const k = i * 10, p = o.position, q = o.quaternion, sc = o.scale;
      st[k] = p.x; st[k + 1] = p.y; st[k + 2] = p.z; st[k + 3] = q.x; st[k + 4] = q.y; st[k + 5] = q.z; st[k + 6] = q.w; st[k + 7] = sc.x; st[k + 8] = sc.y; st[k + 9] = sc.z;
    });
    fm.list = L; fm.st = st; fm.on = true;
    return L.length;
  }
  function checkMatrices(dt) {
    if (!fm.on || (fm.t += dt) < 0.25) return;
    fm.t = 0;
    const L = fm.list, st = fm.st;
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const o = L[i], k = i * 10, p = o.position, q = o.quaternion, sc = o.scale;
      if (p.x !== st[k] || p.y !== st[k + 1] || p.z !== st[k + 2] || q.x !== st[k + 3] || q.y !== st[k + 4] || q.z !== st[k + 5] || q.w !== st[k + 6] || sc.x !== st[k + 7] || sc.y !== st[k + 8] || sc.z !== st[k + 9]) {
        o.matrixAutoUpdate = true; o.updateMatrix(); o.matrixWorldNeedsUpdate = true; continue; // mexeu: volta ao normal (e sai da lista)
      }
      if (w !== i) { L[w] = o; st.copyWithin(w * 10, k, k + 10); }
      w++;
    }
    L.length = w;
  }
  /* Materiais repetidos (mesmo tipo, cor, textura...) viram um só: menos troca de estado entre um desenho e outro.
     O material comum é uma cópia nova (o jogo nunca mexe nela). Se o jogo mudar um material original depois
     (cor, brilho, transparência: janela que acende, porta...), as peças dele voltam a usar o original. (Só no celular.) */
  const md = { origs: [], t: 0 };
  const hx = (c) => (c && c.getHex ? c.getHex() : -1);
  const mState = (m) => hx(m.color) + '|' + hx(m.emissive) + '|' + m.emissiveIntensity + '|' + m.opacity + '|' + m.transparent + '|' + (m.map ? m.map.uuid : '') + '|' + m.visible + '|' + m.side + '|' + m.depthWrite + '|' + m.wireframe;
  function dedupeMaterials(roots) {
    const canon = new Map(), byOrig = new Map();
    roots.forEach((r) => r.traverse((o) => {
      // objetos em grupo (árvores, plantação, gente...) ficam de fora: alguns têm cor por cópia, e um material
      // dividido entre um com cor por cópia e um sem quebra o desenho (árvore branca + erro)
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.noBatch) return;
      const m = o.material;
      if (!/^Mesh(Lambert|Basic|Phong|Standard)Material$/.test(m.type)) return;
      if (m.onBeforeCompile && m.onBeforeCompile.toString().length > 40) return;
      const key = m.type + '|' + mState(m) + '|' + m.vertexColors + '|' + m.alphaTest + '|' + m.fog + '|' + m.depthTest + '|' + m.blending + '|' + m.flatShading + '|' +
        (m.polygonOffset ? m.polygonOffsetFactor + '/' + m.polygonOffsetUnits : '') + '|' + (m.emissiveMap ? m.emissiveMap.uuid : '') + '|' + (m.alphaMap ? m.alphaMap.uuid : '') + '|' + m.toneMapped + '|' + m.colorWrite;
      let c = canon.get(key); if (!c) canon.set(key, c = { mat: null, users: [] });
      c.users.push(o);
      let e = byOrig.get(m); if (!e) byOrig.set(m, e = { m, st: mState(m), meshes: [] });
      e.meshes.push(o);
    }));
    let saved = 0;
    canon.forEach((c) => {
      const mats = new Set(c.users.map((o) => o.material));
      if (mats.size < 2) return; // já é um só
      c.mat = c.users[0].material.clone();
      c.users.forEach((o) => { o.material = c.mat; });
      saved += mats.size - 1;
    });
    md.origs = Array.from(byOrig.values()).filter((e) => e.meshes[0].material !== e.m);
    return saved;
  }
  function checkMaterials(dt) {
    if (!md.origs.length || (md.t += dt) < 0.5) return;
    md.t = 0;
    md.origs = md.origs.filter((e) => {
      if (mState(e.m) === e.st) return true;
      e.meshes.forEach((o) => { o.material = e.m; }); // o jogo mudou este material: as peças dele voltam a usá-lo
      return false;
    });
  }
  /* Some aos poucos com a distância (d0 → d1 metros): fios e faixas finas viram "escadinha" e piscam de longe
     em tela de resolução baixa. Perto ficam iguais. */
  function fadeFar(m, d0, d1) {
    m.transparent = true;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying float vFadeD;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vFadeD = -mvPosition.z;');
      sh.fragmentShader = 'varying float vFadeD;\n' + sh.fragmentShader.replace('#include <fog_fragment>',
        'gl_FragColor.a *= 1.0 - smoothstep(' + d0.toFixed(1) + ', ' + d1.toFixed(1) + ', vFadeD);\n#include <fog_fragment>');
    };
    m.customProgramCacheKey = () => 'fade' + d0 + '_' + d1;
    m.needsUpdate = true;
  }
  /* registra uma malha já separada (ex.: um talhão) para sumir longe; maxD: some antes da neblina */
  function register(m, c, r, maxD) { chunks.push({ m, c, r, maxD }); }
  function cullChunks(pos, maxD) {
    for (const ch of chunks) ch.m.visible = Math.hypot(ch.c.x - pos.x, ch.c.z - pos.z) - ch.r < (ch.maxD ? Math.min(maxD, ch.maxD) : maxD);
  }

  /* pos: posição da câmera; zoom: com zoom alto o "perto" vai mais longe; maxD: até onde se enxerga (neblina) */
  /* Instâncias que se mexem (gente, bichos, veículos): o jogo escreve todas numa cópia; a cada quadro
     só as que estão na tela e a menos de MOVER_D vão para o desenho (count menor = menos trabalho da placa). */
  const dyns = [], SPH = new THREE.Sphere(), FR = new THREE.Frustum(), PM = new THREE.Matrix4();
  function dyn(m, r) {
    const n = m.instanceMatrix.count, d = { m, n, src: new Float32Array(m.instanceMatrix.array), col: null, r: r || 6 };
    if (m.instanceColor) d.col = new Float32Array(m.instanceColor.array);
    m.setMatrixAt = (i, M4) => { M4.toArray(d.src, i * 16); };
    m.setColorAt = (i, c) => {
      if (!d.col) { d.col = new Float32Array(n * 3); if (!m.instanceColor) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); }
      c.toArray(d.col, i * 3);
    };
    m.getMatrixAt = (i, M4) => M4.fromArray(d.src, i * 16);
    dyns.push(d);
    return m;
  }
  function compact(camera, x, z) {
    const D = MOVER_D * cam.k, D2 = D * D;
    if (camera) { PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); FR.setFromProjectionMatrix(PM); }
    for (const d of dyns) {
      if (!d.m.visible) continue;
      const s = d.src, a = d.m.instanceMatrix.array, ca = d.col && d.m.instanceColor ? d.m.instanceColor.array : null;
      let j = 0;
      for (let i = 0; i < d.n; i++) {
        const o = i * 16;
        if (s[o] === 0 && s[o + 1] === 0 && s[o + 2] === 0) continue; // escondido pelo próprio jogo (escala zero)
        const dx = s[o + 12] - x, dz = s[o + 14] - z;
        if (dx * dx + dz * dz > D2) continue;
        if (camera) { SPH.center.set(s[o + 12], s[o + 13], s[o + 14]); SPH.radius = d.r; if (!FR.intersectsSphere(SPH)) continue; }
        a.set(s.subarray(o, o + 16), j * 16); // sempre copia: a cópia do jogo (src) é separada do que vai para o desenho
        if (ca) ca.set(d.col.subarray(i * 3, i * 3 + 3), j * 3);
        j++;
      }
      d.m.count = j; d.m.layers.mask = j ? 1 : 0; // nenhum na tela: nem pede o desenho
      d.m.instanceMatrix.needsUpdate = true;
      if (ca) d.m.instanceColor.needsUpdate = true;
    }
  }

  /* Objetos soltos (veículos, barcos, bancos, placas...): somem quando ficam pequenos demais na tela
     (distância > raio × SIZE_K). Usa as "camadas" do Three (não mexe no visible que o jogo controla). */
  const SIZE_K = { alto: 700, medio: 380, leve: 170 }[U.quality] || 380, sized = [];
  function sizeCull(scene, skip) {
    const box = new THREE.Box3(), c = new THREE.Vector3(), s = new THREE.Vector3();
    scene.children.forEach((o) => {
      if ((skip && skip.includes(o)) || o.isInstancedMesh || o.isLight || o.isCamera) return;
      const meshes = [];
      o.traverse((m) => { if ((m.isMesh && !m.isInstancedMesh) || m.isSprite || m.isLine || m.isPoints) meshes.push(m); });
      if (!meshes.length || meshes.some((m) => Lod.chunks.some((ch) => ch.m === m))) return;
      box.setFromObject(o);
      if (box.isEmpty()) return;
      box.getCenter(c); box.getSize(s);
      const r = s.length() / 2;
      if (r > 60) return; // grande: fica com o recorte normal
      o.updateMatrixWorld();
      sized.push({ o, meshes, off: c.clone().sub(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)), r, on: true });
    });
    return sized.length;
  }
  const W = new THREE.Vector3();
  function cullSized(x, z) {
    for (const e of sized) {
      W.setFromMatrixPosition(e.o.matrixWorld);
      const d = Math.hypot(W.x + e.off.x - x, W.z + e.off.z - z) - e.r, on = d < e.r * SIZE_K * cam.k;
      if (on !== e.on) { e.on = on; for (const m of e.meshes) if (!m.userData.batched) m.layers.mask = on ? 1 : 0; }
    }
  }

  const cam = { x: 0, y: 0, z: 0, k: 1, fog: 1e9 };
  const MOVER_D = { alto: 700, medio: 420, leve: 260 }[U.quality] || 420;
  /* gente, bicho e veículo longe da câmera: escala zero (não desenha); a posição e a colisão continuam */
  function far(x, z) { const dx = x - cam.x, dz = z - cam.z, d = MOVER_D * cam.k; return dx * dx + dz * dz > d * d; }
  /* Além da neblina ninguém vê: gente, bicho e veículo param de se mexer (não gastam nada) e retomam de onde
     pararam quando voltam a ficar à vista. Perto do drone sempre se mexem (colisão e câmera do drone na tela
     do controle, quando a vista é a do piloto). */
  const dr = { x: 0, z: 0, r: 120, on: false };
  function setDrone(pos, r) { if (!pos) { dr.on = false; return; } dr.on = true; dr.x = pos.x; dr.z = pos.z; dr.r = r || 120; }
  function frozen(x, z) {
    const dx = x - cam.x, dz = z - cam.z, F = cam.fog + 30;
    if (dx * dx + dz * dz < F * F) return false;
    if (dr.on) { const ex = x - dr.x, ez = z - dr.z; if (ex * ex + ez * ez < dr.r * dr.r) return false; }
    return true;
  }
  /* uma área inteira (retângulo) está além da neblina? */
  function frozenArea(A) {
    const near = (px, pz, r) => { const dx = Math.max(A.x0 - px, 0, px - A.x1), dz = Math.max(A.z0 - pz, 0, pz - A.z1); return dx * dx + dz * dz < r * r; };
    return !near(cam.x, cam.z, cam.fog + 30) && !(dr.on && near(dr.x, dr.z, dr.r));
  }
  /* camera: a câmera do desenho; frustum=false quando outra câmera também desenha (tela do controle) */
  function update(camera, zoom, maxD, frustum) {
    const pos = camera.position;
    cam.x = pos.x; cam.y = pos.y; cam.z = pos.z; cam.k = Math.min(4, Math.max(1, Math.sqrt(zoom || 1)));
    if (maxD) { cullChunks(pos, maxD); cam.fog = maxD; }
    camera.updateMatrixWorld();
    compact(frustum === false ? null : camera, pos.x, pos.z);
    cullSized(pos.x, pos.z);
    const k = Math.min(4, Math.max(1, Math.sqrt(zoom || 1)));
    const moved = Math.hypot(pos.x - lastX, pos.z - lastZ);
    const now = performance.now();
    if (moved < 5 && Math.abs(k - lastK) < 0.1 && now - stamp < 1000) return;
    lastX = pos.x; lastZ = pos.z; lastK = k; stamp = now;
    for (const g of groups) refresh(g, pos.x, pos.y, pos.z, k);
  }

  /* geometria de longe pronta: tronco de N lados (sem tampa) */
  function trunk(sides, r0, r1, h) {
    const g = new THREE.CylinderGeometry(r1, r0, h, sides, 1, true); g.translate(0, h / 2, 0); return g;
  }

  window.Lod = { fadeFar, dedupeMaterials, checkMaterials, freezeMatrices, checkMatrices, frozenMatrices: () => fm.list.length, mergeLines, frozen, frozenArea, setDrone, sizeCull, sized, dyn, far, cam, make, update, trunk, groups, BASE, splitStatic, chunks, register, FAR_SMALL: { alto: 1e9, medio: 650, leve: 380 }[U.quality] || 650 };
})();
