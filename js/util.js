/* Utilidades de desenho: sorteio fixo, junção de geometrias, texturas e hora do dia. */
(function () {
  'use strict';

  function rng(seed) { // mulberry32
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvas(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    return c;
  }
  function texture(c, rx, ry) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (rx) t.repeat.set(rx, ry || rx);
    t.anisotropy = 8;
    return t;
  }
  function glowTexture(inner, outer) {
    return new THREE.CanvasTexture(canvas(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, inner); gr.addColorStop(0.35, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }));
  }

  const V = new THREE.Vector3(), N = new THREE.Vector3(), C = new THREE.Color();
  const Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
  function mat(x, y, z, ry, sx, sy, sz, rx, rz) {
    E.set(rx || 0, ry || 0, rz || 0, 'YXZ');
    Q.setFromEuler(E);
    return new THREE.Matrix4().compose(P.set(x, y, z), Q, S.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz));
  }

  /* Junta muitas geometrias numa só (uma chamada de desenho), com cor por vértice. */
  class Merger {
    constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
    add(geo, matrix, color) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      const nm = new THREE.Matrix3().getNormalMatrix(matrix);
      C.set(color == null ? 0xffffff : color);
      for (let i = 0; i < p.count; i++) {
        V.fromBufferAttribute(p, i).applyMatrix4(matrix);
        this.pos.push(V.x, V.y, V.z);
        if (n) { N.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nor.push(N.x, N.y, N.z); } else this.nor.push(0, 1, 0);
        if (u) this.uv.push(u.getX(i), u.getY(i)); else this.uv.push(0, 0);
        this.col.push(C.r, C.g, C.b);
      }
      if (g !== geo) g.dispose();
      return this;
    }
    // quadrilátero p0..p3 em sentido anti-horário visto de fora; uv = [u0,v0,u1,v1] (canto 0 e canto 2)
    quad(p0, p1, p2, p3, uv, color) {
      C.set(color == null ? 0xffffff : color);
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      N.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
      if (N.lengthSq() < 1e-12) { // dois cantos iguais (quadrilátero que virou triângulo): usa os outros
        const cx = p3[0] - p0[0], cy = p3[1] - p0[1], cz = p3[2] - p0[2];
        N.set(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx);
      }
      N.normalize();
      const u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0, u1 = uv ? uv[2] : 1, v1 = uv ? uv[3] : 1;
      const pts = [[p0, u0, v0], [p1, u1, v0], [p2, u1, v1], [p0, u0, v0], [p2, u1, v1], [p3, u0, v1]];
      for (const [p, u, v] of pts) {
        this.pos.push(p[0], p[1], p[2]); this.nor.push(N.x, N.y, N.z); this.uv.push(u, v); this.col.push(C.r, C.g, C.b);
      }
      return this;
    }
    triangle(p0, p1, p2, color) {
      C.set(color == null ? 0xffffff : color);
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      N.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize();
      for (const p of [p0, p1, p2]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(N.x, N.y, N.z); this.uv.push(0, 0); this.col.push(C.r, C.g, C.b); }
      return this;
    }
    get empty() { return this.pos.length === 0; }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.computeBoundingSphere();
      return g;
    }
    mesh(material) { return new THREE.Mesh(this.build(), material); }
  }

  // caixa com paredes texturizadas (u e v em metros / tamanho da célula); sem topo nem fundo
  function walls(m, x0, x1, y0, y1, z0, z1, cw, ch, color, ou, ov) {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    ou = ou || 0; ov = ov || 0;
    const uvx = [ou, ov + y0 / ch, ou + w / cw, ov + y1 / ch];
    const uvz = [ou, ov + y0 / ch, ou + d / cw, ov + y1 / ch];
    void h;
    m.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uvx, color); // sul (+z)
    m.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uvx, color); // norte
    m.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uvz, color); // leste
    m.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uvz, color); // oeste
  }
  // superfície horizontal; as grandes viram pedaços de até 40 m (câmera rente ao chão não as faz sumir)
  function top(m, x0, x1, y, z0, z1, color) {
    const nx = Math.max(1, Math.ceil((x1 - x0) / 40)), nz = Math.max(1, Math.ceil((z1 - z0) / 40));
    for (let i = 0; i < nx; i++) {
      const a0 = x0 + (x1 - x0) * i / nx, a1 = x0 + (x1 - x0) * (i + 1) / nx;
      for (let j = 0; j < nz; j++) {
        const b0 = z0 + (z1 - z0) * j / nz, b1 = z0 + (z1 - z0) * (j + 1) / nz;
        m.quad([a0, y, b1], [a1, y, b1], [a1, y, b0], [a0, y, b0], null, color);
      }
    }
  }

  /* Hora do dia: cada parte do cenário registra como muda. */
  const TOD = {
    mode: 'day',
    fns: [],
    on(fn) { this.fns.push(fn); fn(this.mode); },
    apply(mode) { this.mode = mode; this.fns.forEach((f) => f(mode)); },
    pick(day, dusk, night) { return this.mode === 'night' ? night : this.mode === 'dusk' ? dusk : day; },
  };

  // copa redonda: a geometria (cacho de esferas) vai de y = -0.68 a 1.0; a base fica dentro do tronco
  const CAN_MIN = -0.68, CAN_MAX = 1.0;
  function canopy(t) {
    const bottom = t.trunkH - 0.45;
    const sy = (t.top - bottom) / (CAN_MAX - CAN_MIN);
    const posY = t.top - CAN_MAX * sy;
    return { posY, sy, cy: posY + (CAN_MAX + CAN_MIN) / 2 * sy, ry: (CAN_MAX - CAN_MIN) / 2 * sy, bottom };
  }

  // qualidade gráfica (lida antes de montar o cenário)
  let QUAL = 'alto';
  try { const st = JSON.parse(localStorage.getItem('simdrone.settings') || '{}'); if (st.quality) QUAL = st.quality; else if (('ontouchstart' in window) || navigator.maxTouchPoints > 0) QUAL = 'leve'; } catch (e) { /* sem armazenamento */ }

  // celular (app do Android ou navegador do telefone): menos gente e veículos, conforme o gráfico
  let PHONE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  try { const f = localStorage.getItem('simdrone.phone'); if (f) PHONE = f === '1'; } catch (e) { /* sem armazenamento */ } // para testar no PC
  /* mapa: no PC tudo junto ('all'); no celular são 3 mapas separados: 'city' (cidade e campo), 'park' (parque), 'war' (zona de guerra) */
  let MAP = 'all';
  if (PHONE) { MAP = 'city'; try { const st = JSON.parse(localStorage.getItem('simdrone.settings') || '{}'); if (st.map === 'war' || st.map === 'park') MAP = st.map; } catch (e) { /* sem armazenamento */ } }
  /* quantidade de cada coisa no mapa (Ajustes › Quantidade no mapa): % do padrão do gráfico escolhido (100 = padrão) */
  const DENS = { people: 1, cars: 1, animals: 1 };
  try { const st = JSON.parse(localStorage.getItem('simdrone.settings') || '{}'), d = st.dens || {}; for (const k in DENS) if (d[k] != null && isFinite(d[k])) DENS[k] = Math.max(0, Math.min(2, d[k] / 100)); } catch (e) { /* sem armazenamento */ }
  const CROWD = PHONE ? ({ alto: 0.5, medio: 0.4, leve: 0.3 }[QUAL] || 0.4) : 1;
  /* Fica com uma fração f de uma lista, espalhada (um sim, dois não...), sem esvaziar nenhum grupo.
     keep(x): os que nunca saem (missões, quem leva cachorro...). */
  function thin(list, f, keep) {
    if (f >= 1) return list;
    let acc = 0.5;
    return list.filter((x) => { if (keep && keep(x)) return true; acc += f; if (acc >= 1) { acc -= 1; return true; } return false; });
  }

  /* Algo do mapa ocupa este ponto? Para bichos e pessoas não atravessarem paredes, galpões, cercas e cochos.
     Ignora o que é rente ao chão (meio-fio, piso) e plantação. U.staticIndex é montado pelo World. */
  const BLK = [], BLK2 = [], BP = { x: 0, y: 0, z: 0 };
  function blocked(x, z, y, r) {
    const ix = window.U.staticIndex;
    if (!ix) return false;
    Sim.query(ix, x, z, r + 1, BLK);
    BLK2.length = 0;
    for (const o of BLK) {
      if (o.crop || o.type === 'floor' || o.label === 'argola') continue;
      if (o.type === 'box' && o.maxY < 0.25) continue;
      BLK2.push(o);
    }
    BP.x = x; BP.y = y; BP.z = z;
    return !!Sim.collide(BLK2, BP, r);
  }

  /* Afasta quem está perto demais (bichos e pessoas não entram um no outro). list: objetos com x, z, h (rumo).
     r = raio do corpo; len = meio comprimento (bichos compridos viram 3 círculos ao longo do corpo).
     Não empurra ninguém para dentro de parede/cerca. */
  const OFF = [0, 0, 0];
  function separate(list, r, len, y) {
    const n = list.length, reach = 2 * (r + (len || 0)), offs = len ? [-len, 0, len] : [0];
    // ordena por x e só compara vizinhos (antes era todo mundo com todo mundo)
    const ord = list.slice().sort((p, q) => p.x - q.x);
    for (let ii = 0; ii < n; ii++) {
      const a = ord[ii], i = ii;
      for (let jj = ii + 1; jj < n; jj++) {
        const b = ord[jj], j = jj;
        const dx0 = b.x - a.x, dz0 = b.z - a.z;
        if (dx0 > reach + 0.5) break; // em ordem de x: daqui em diante todos estão longe
        if (dx0 < -reach || dz0 > reach || dz0 < -reach) continue;
        let best = 1e9, bx = 0, bz = 0;
        const fax = Math.sin(a.h || 0), faz = -Math.cos(a.h || 0), fbx = Math.sin(b.h || 0), fbz = -Math.cos(b.h || 0);
        for (const oa of offs) for (const ob of offs) {
          const dx = dx0 + fbx * ob - fax * oa, dz = dz0 + fbz * ob - faz * oa, d = dx * dx + dz * dz;
          if (d < best) { best = d; bx = dx; bz = dz; }
        }
        const d = Math.sqrt(best);
        if (d >= 2 * r) continue;
        let ux, uz;
        if (d > 1e-4) { ux = bx / d; uz = bz / d; } else { const t = (i * 7 + j) * 1.3; ux = Math.cos(t); uz = Math.sin(t); }
        const push = (2 * r - d) * 0.5;
        moveFree(a, -ux * push, -uz * push, r, y); moveFree(b, ux * push, uz * push, r, y);
      }
    }
  }
  function moveFree(o, dx, dz, r, y) {
    const nx = o.x + dx, nz = o.z + dz;
    if (blocked(nx, nz, y == null ? 0.6 : y, r * 0.8) && !blocked(o.x, o.z, y == null ? 0.6 : y, r * 0.8)) return;
    o.x = nx; o.z = nz;
  }
  // caminho reto livre de (x0,z0) até (x1,z1)? (amostra a cada ~1,2 m)
  function clearPath(x0, z0, x1, z1, y, r) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 1.2));
    for (let k = 1; k <= n; k++) { const t = k / n; if (blocked(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, y, r)) return false; }
    return true;
  }
  // destino aleatório livre dentro da área e com caminho livre até ele (senão fica onde está)
  function freeTarget(area, x, z, R, y, r) {
    for (let k = 0; k < 12; k++) {
      const tx = area.x0 + R() * (area.x1 - area.x0), tz = area.z0 + R() * (area.z1 - area.z0);
      if (!blocked(tx, tz, y, r) && clearPath(x, z, tx, tz, y, r)) return { x: tx, z: tz };
    }
    return { x, z };
  }

  // nasceu dentro de algo (o índice de obstáculos só fica pronto depois de tudo construído)? leva para um ponto livre da área
  function unstick(o, area, R, y, r) {
    if (o.unstuck || !window.U.staticIndex) return;
    o.unstuck = true;
    if (!blocked(o.x, o.z, y, r)) return;
    for (let k = 0; k < 40; k++) {
      const x = area.x0 + R() * (area.x1 - area.x0), z = area.z0 + R() * (area.z1 - area.z0);
      if (!blocked(x, z, y, r)) { o.x = x; o.z = z; if (o.tx != null) { o.tx = x; o.tz = z; } return; }
    }
  }

  // espera a tela se desenhar uma vez (com a janela escondida não há quadro: segue depois de 60 ms)
  const frame = () => new Promise((r) => { let ok = false; const go = () => { if (!ok) { ok = true; setTimeout(r, 0); } }; requestAnimationFrame(go); setTimeout(go, 60); });
  /* os mapas e as missões de cada um (menu "Mapas"); 'free' = voo livre, 'fpv' = drone FPV de ataque */
  const MAPS = [
    { id: 'city', name: 'Cidade e campo', s: 'Cidade, fazendas, indústria e campo de treino', ex: ['free', 'rings', 'landing', 'course', 'timed', 'spray', 'inspect', 'inside'] },
    { id: 'park', name: 'Parque', s: 'Lagos, skate, gente e barcos', ex: ['free', 'film'] },
    { id: 'war', name: 'Zona de guerra', s: 'Trincheiras, tanques e antiaéreas', ex: ['free', 'fpv', 'recon', 'strike', 'armor', 'infil'] },
  ];
  const mapOf = (t) => { const m = MAPS.find((x) => t !== 'free' && x.ex.indexOf(t) >= 0); return m ? m.id : null; };
  /* aparece? kind: 'people' | 'cars' | 'animals'; target: é alvo de missão (só aparece em 0% se uma missão estiver rodando) */
  const see = (kind, target) => DENS[kind] > 0 || (!!target && U.missionOn);
  // mostra/esconde peça por peça (a junção de peças do celular só percebe a peça sumindo, não o grupo); só quando muda
  const showAll = (g, on) => { if (g.userData.shown === on) return; g.userData.shown = on; g.traverse((o) => { if (o !== g) o.visible = on; }); };
  window.U = { dens: DENS, see, showAll, missionOn: false, MAPS, mapOf, frame, rng, canvas, texture, glowTexture, mat, Merger, walls, top, TOD, canopy, blocked, separate, unstick, clearPath, freeTarget, quality: QUAL, phone: PHONE, map: MAP, crowd: CROWD, thin, staticIndex: null };
})();
