/* Escolher de onde decolar no voo livre: mapa visto de cima, lugares prontos e a conferência do lugar
   (não deixa decolar dentro de construção, embaixo de cobertura, de árvore ou de fio, em telhado inclinado,
   na beira da laje ou no meio da rua com carros). Laje reta de prédio pode. */
(function () {
  'use strict';
  const LIMIT = { x0: -720, x1: 720, z0: -720, z1: 780 };

  function asphaltAt(world, x, z) {
    for (const r of world.mapItems.roads) if (!r.dirt && x >= r.minX - 0.5 && x <= r.maxX + 0.5 && z >= r.minZ - 0.5 && z <= r.maxZ + 0.5) return true;
    return false;
  }
  function slopedRoofAt(obs, x, z, y) {
    for (const o of obs) if (o.type === 'roof' && x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && Math.abs(Sim.roofH(o, z) - y) < 0.05) return true;
    return false;
  }
  const NAMES = { 'fio elétrico': 'um fio', 'árvore': 'uma árvore', poste: 'um poste' };
  const nm = (o) => (o && o.label ? (NAMES[o.label] || o.label) : 'uma construção');

  // confere um lugar: { ok, y, why, roof }
  function check(world, x, z) {
    const L = world.limit || LIMIT; // mapa da guerra (celular): só a área dela
    if (x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1) return { ok: false, why: 'Fora da área do mapa' };
    const obs = world.obstacles;
    const y = Sim.groundY(obs, x, z, 600);
    if (y < 0.1 && Sim.waterAt(obs, x, z)) return { ok: false, y, why: 'Na água: o drone afundaria' };
    if (slopedRoofAt(obs, x, z, y)) return { ok: false, y, why: 'Telhado inclinado: não dá para decolar' };
    // espaço reto em volta (beira de laje, muro)
    for (const [ox, oz] of [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const g = Sim.groundY(obs, x + ox, z + oz, y + 0.2);
      if (Math.abs(g - y) > 0.08) return { ok: false, y, why: y > 0.5 ? 'Muito perto da beira' : 'Chão irregular ou muro perto' };
    }
    const h = Sim.collide(obs, { x, y: y + 0.7, z }, 1.3);
    if (h) return { ok: false, y, why: 'Muito perto de ' + nm(h.obj) };
    for (const up of [2.2, 4, 6.5, 10, 15, 22, 32, 45]) {
      const o = Sim.collide(obs, { x, y: y + up, z }, 0.7);
      if (o) return { ok: false, y, why: 'Embaixo de ' + nm(o.obj) + ': precisa de céu aberto' };
    }
    if (y < 0.5 && asphaltAt(world, x, z)) return { ok: false, y, why: 'No meio da rua: os carros passam aqui' };
    return { ok: true, y, roof: y > 0.5, why: y > 0.5 ? 'Laje a ' + y.toFixed(0) + ' m de altura: pode decolar' : 'Pode decolar daqui' };
  }
  // onde o piloto fica (no mesmo nível, a uns passos) e para onde o drone aponta (de costas para o piloto)
  function placePilot(world, x, z, y) {
    const obs = world.obstacles;
    for (const dd of [6, 4.5, 3]) {
      for (let k = 0; k < 12; k++) {
        const a = Math.PI + Math.ceil(k / 2) * (Math.PI / 6) * (k % 2 ? 1 : -1); // atrás do drone primeiro
        const px = x + Math.sin(a) * dd, pz = z - Math.cos(a) * dd;
        const py = Sim.groundY(obs, px, pz, y + 0.3);
        if (Math.abs(py - y) > 0.25) continue;
        if (Sim.collide(obs, { x: px, y: py + 1, z: pz }, 0.45)) continue;
        if (py < 0.5 && asphaltAt(world, px, pz)) continue;
        return { x: px, y: py + 1.7, z: pz, heading: Math.atan2(x - px, -(z - pz)) };
      }
    }
    return { x, y: y + 1.7, z: z + 3, heading: 0 };
  }
  function resolve(world, x, z) {
    const c = check(world, x, z);
    if (!c.ok) return null;
    const p = placePilot(world, x, z, c.y);
    return { x, y: c.y, z, heading: p.heading, pilot: { x: p.x, y: p.y, z: p.z }, roof: c.roof };
  }

  /* ---------------- mapa ---------------- */
  let world = null, cv = null, g = null, view = { x: 0, z: 0, s: 1.2 }, target = null, info = null, presets = [], sel = -1;
  let res = null, drag = null, pts = new Map(), pinch = null, dirty = true;

  function init(w, canvas, infoEl, presetBox) {
    world = w; cv = canvas; g = cv.getContext('2d'); info = infoEl;
    presets = (w.spots || []).map((p) => Object.assign({}, p));
    presetBox.innerHTML = presets.map((p, i) => '<button class="small" data-spot="' + i + '">' + p.name + '</button>').join('');
    presetBox.querySelectorAll('[data-spot]').forEach((b) => b.addEventListener('click', () => pick(+b.dataset.spot)));
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); if (pts.size === 1) drag = { x: e.offsetX, y: e.offsetY, moved: 0 }; else { drag = null; pinch = dist2(); } });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId), k = cssK();
      if (pts.size === 2 && pinch) { p.x = e.offsetX; p.y = e.offsetY; const d = dist2(); zoom(d / pinch); pinch = d; return; }
      if (drag) { const dx = e.offsetX - p.x, dy = e.offsetY - p.y; drag.moved += Math.abs(dx) + Math.abs(dy); view.x -= dx * k / view.s; view.z -= dy * k / view.s; target = null; dirty = true; }
      p.x = e.offsetX; p.y = e.offsetY;
    });
    const up = (e) => {
      if (drag && drag.moved < 6 && pts.size === 1) { const k = cssK(); target = { x: view.x + (e.offsetX * k - cv.width / 2) / view.s, z: view.z + (e.offsetY * k - cv.height / 2) / view.s }; sel = -1; }
      pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); }, { passive: false });
  }
  function dist2() { const a = Array.from(pts.values()); return a.length < 2 ? 1 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; }
  function cssK() { return cv.width / Math.max(1, cv.clientWidth); }
  function zoom(f) { view.s = Math.max(0.25, Math.min(8, view.s * f)); dirty = true; }
  function pick(i) {
    const p = presets[i]; if (!p) return;
    sel = i; target = { x: p.x, z: p.z }; view.s = Math.max(view.s, 2.2);
  }
  function open(cur) {
    const L = world.limit;
    if (cur && (!L || (cur.x > L.x0 && cur.x < L.x1 && cur.z > L.z0 && cur.z < L.z1))) { view.x = cur.x; view.z = cur.z; } else { view.x = world.home.x; view.z = world.home.z; }
    view.s = 1.6; target = null; sel = -1; dirty = true;
    evaluate();
  }
  function evaluate() {
    const c = check(world, view.x, view.z);
    res = c.ok ? resolve(world, view.x, view.z) : null;
    if (sel >= 0 && res) res.name = presets[sel].name;
    if (info) { info.textContent = (sel >= 0 ? presets[sel].name + ' — ' : '') + c.why; info.className = 'spotinfo ' + (c.ok ? 'ok' : 'bad'); }
    dirty = true;
  }
  // a cada quadro com a tela aberta
  function frame(dt, padMove) {
    if (!cv || cv.offsetParent === null) return;
    const w = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1)), h = Math.round(cv.clientHeight * Math.min(2, window.devicePixelRatio || 1));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; dirty = true; }
    let moved = false;
    if (target) {
      const k = Math.min(1, dt * 8);
      view.x += (target.x - view.x) * k; view.z += (target.z - view.z) * k; moved = true;
      if (Math.hypot(target.x - view.x, target.z - view.z) < 0.05) { view.x = target.x; view.z = target.z; target = null; }
    }
    if (padMove && (padMove.x || padMove.z)) { view.x += padMove.x * dt * 160 / view.s; view.z += padMove.z * dt * 160 / view.s; target = null; sel = -1; moved = true; }
    if (padMove && padMove.zoom) zoom(Math.pow(1.9, padMove.zoom * dt));
    if (moved || dirty) { evaluate(); draw(); dirty = false; }
  }
  function draw() {
    const W = cv.width, H = cv.height, s = view.s, mi = world.mapItems;
    const X = (x) => W / 2 + (x - view.x) * s, Y = (z) => H / 2 + (z - view.z) * s;
    g.fillStyle = '#5d7d46'; g.fillRect(0, 0, W, H);
    for (const a of mi.areas) { g.fillStyle = a.color; g.fillRect(X(a.minX), Y(a.minZ), (a.maxX - a.minX) * s, (a.maxZ - a.minZ) * s); }
    for (const pg of mi.polys || []) { g.fillStyle = pg.color; g.beginPath(); pg.pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.closePath(); g.fill(); }
    for (const ln of mi.lines || []) { g.strokeStyle = ln.color; g.lineWidth = Math.max(1.2, ln.w * s); g.beginPath(); ln.pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); if (ln.closed) g.closePath(); g.stroke(); }
    for (const r of mi.roads) { g.fillStyle = r.dirt ? '#a3845a' : '#8d8f91'; g.fillRect(X(r.minX), Y(r.minZ), Math.max(1.5, (r.maxX - r.minX) * s), Math.max(1.5, (r.maxZ - r.minZ) * s)); }
    g.strokeStyle = 'rgba(225,195,140,.9)'; g.lineWidth = 1.5;
    for (const f of mi.fences) g.strokeRect(X(f.x0), Y(f.z0), (f.x1 - f.x0) * s, (f.z1 - f.z0) * s);
    g.fillStyle = '#e4ded0'; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
    for (const b of mi.boxes) { g.fillRect(X(b.minX), Y(b.minZ), (b.maxX - b.minX) * s, (b.maxZ - b.minZ) * s); if (s > 1) g.strokeRect(X(b.minX), Y(b.minZ), (b.maxX - b.minX) * s, (b.maxZ - b.minZ) * s); }
    for (const o of mi.circles) { g.beginPath(); g.arc(X(o.x), Y(o.z), Math.max(1.5, o.r * s), 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#2fd3ff'; g.lineWidth = 2.5; // prédios e casas abertos (dá para entrar)
    for (const b of mi.open || []) g.strokeRect(X(b.minX) - 1, Y(b.minZ) - 1, (b.maxX - b.minX) * s + 2, (b.maxZ - b.minZ) * s + 2);
    g.fillStyle = 'rgba(40,110,40,.85)';
    for (const t of mi.trees) { const x = X(t.x), y = Y(t.z); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; g.beginPath(); g.arc(x, y, Math.max(1.2, t.r * s), 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(255,205,80,.9)'; g.lineWidth = 1.5;
    for (const w of mi.segs) { g.beginPath(); g.moveTo(X(w.ax), Y(w.az)); g.lineTo(X(w.bx), Y(w.bz)); g.stroke(); }
    // lugares prontos
    g.font = 'bold ' + Math.round(12 * cssK()) + 'px Segoe UI, Arial'; g.textAlign = 'center';
    presets.forEach((p, i) => {
      const x = X(p.x), y = Y(p.z);
      g.fillStyle = i === sel ? '#3fa7ff' : '#ffffff'; g.beginPath(); g.arc(x, y, 5 * cssK(), 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,.6)'; const tw = g.measureText(p.name).width + 8 * cssK(); g.fillRect(x - tw / 2, y - 24 * cssK(), tw, 16 * cssK());
      g.fillStyle = '#fff'; g.fillText(p.name, x, y - 12 * cssK());
    });
    // mira no centro (verde = pode, vermelho = não pode)
    const ok = !!res, c = ok ? '#33d17a' : '#ff4d4d', k = cssK();
    g.strokeStyle = c; g.lineWidth = 3 * k;
    g.beginPath(); g.arc(W / 2, H / 2, 14 * k, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(W / 2 - 24 * k, H / 2); g.lineTo(W / 2 - 8 * k, H / 2); g.moveTo(W / 2 + 8 * k, H / 2); g.lineTo(W / 2 + 24 * k, H / 2);
    g.moveTo(W / 2, H / 2 - 24 * k); g.lineTo(W / 2, H / 2 - 8 * k); g.moveTo(W / 2, H / 2 + 8 * k); g.lineTo(W / 2, H / 2 + 24 * k); g.stroke();
    if (res) { // piloto
      g.fillStyle = '#3fa7ff'; g.beginPath(); g.arc(X(res.pilot.x), Y(res.pilot.z), 4 * k, 0, Math.PI * 2); g.fill();
    }
    // norte e escala
    g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(16 * k) + 'px Arial'; g.textAlign = 'left'; g.fillText('N ↑', 10 * k, 22 * k);
    const m = s > 3 ? 20 : s > 1.2 ? 50 : s > 0.5 ? 100 : 250;
    g.fillRect(10 * k, H - 16 * k, m * s, 3 * k); g.font = Math.round(12 * k) + 'px Arial'; g.fillText(m + ' m', 10 * k, H - 22 * k);
  }
  function current() { return res; }
  function cycle(dir) { if (!presets.length) return; pick(((sel < 0 ? (dir > 0 ? -1 : 0) : sel) + dir + presets.length) % presets.length); }

  window.Spots = { check, resolve, init, open, frame, current, cycle, zoom };
})();
