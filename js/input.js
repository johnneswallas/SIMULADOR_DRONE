/* Manete (Gamepad API), teclado, mapeamento e modo das alavancas. */
(function () {
  'use strict';

  const Store = {
    get(k, def) { try { const v = localStorage.getItem('simdrone.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('simdrone.' + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
  };

  const AXES = [
    { id: 'lx', label: 'Alavanca esquerda: esquerda ↔ direita', ask: 'Empurre a alavanca ESQUERDA para a DIREITA' },
    { id: 'ly', label: 'Alavanca esquerda: baixo ↕ cima', ask: 'Empurre a alavanca ESQUERDA para CIMA' },
    { id: 'rx', label: 'Alavanca direita: esquerda ↔ direita', ask: 'Empurre a alavanca DIREITA para a DIREITA' },
    { id: 'ry', label: 'Alavanca direita: baixo ↕ cima', ask: 'Empurre a alavanca DIREITA para CIMA' },
  ];
  const ACTIONS = [
    { id: 'takeoff', label: 'Decolar / pousar (segurar)', key: 'T' },
    { id: 'rth', label: 'Voltar para casa (segurar)', key: 'H' },
    { id: 'stop', label: 'Parar / cancelar automático', key: 'Espaço' },
    { id: 'view', label: 'Trocar visão (câmera / piloto / atrás)', key: 'C' },
    { id: 'mode', label: 'Trocar modo (Cine / Normal / Sport)', key: 'M' },
    { id: 'atti', label: 'Forçar ATTI (treino sem GPS)', key: 'G' },
    { id: 'gimbalUp', label: 'Câmera para cima', key: 'R' },
    { id: 'gimbalDown', label: 'Câmera para baixo', key: 'F' },
    { id: 'reset', label: 'Recomeçar (segurar)', key: 'Backspace' },
    { id: 'menu', label: 'Menu / pausa', key: 'Esc' },
    { id: 'tod', label: 'Dia / entardecer / noite', key: 'N' },
    { id: 'clean', label: 'Tela limpa (informações)', key: 'V' },
    { id: 'photo', label: 'Tirar foto', key: 'P' },
    { id: 'focus', label: 'Foco: marcar / soltar o alvo', key: 'Q' },
    { id: 'focusMode', label: 'Foco: trocar o modo', key: 'E' },
    { id: 'zoomIn', label: 'Zoom: aproximar', key: 'X' },
    { id: 'zoomOut', label: 'Zoom: afastar', key: 'Z' },
  ];
  const KEYMAP = {
    takeoff: ['KeyT'], rth: ['KeyH'], stop: ['Space'], view: ['KeyC'], mode: ['KeyM'], atti: ['KeyG'],
    gimbalUp: ['KeyR', 'PageUp'], gimbalDown: ['KeyF', 'PageDown'], reset: ['Backspace'], menu: ['Escape'], tod: ['KeyN'], clean: ['KeyV'], photo: ['KeyP'],
    focus: ['KeyQ'], focusMode: ['KeyE'], zoomIn: ['KeyX', 'Equal', 'NumpadAdd'], zoomOut: ['KeyZ', 'Minus', 'NumpadSubtract'],
  };
  const DEFAULT_MAP = {
    axes: { lx: { i: 0, inv: false }, ly: { i: 1, inv: true }, rx: { i: 2, inv: false }, ry: { i: 3, inv: true } },
    buttons: {
      takeoff: { t: 'b', i: 0 }, stop: { t: 'b', i: 1 }, view: { t: 'b', i: 2 }, rth: { t: 'b', i: 3 },
      gimbalUp: { t: 'b', i: 4 }, mode: { t: 'b', i: 5 }, gimbalDown: { t: 'b', i: 6 }, atti: { t: 'b', i: 7 },
      reset: { t: 'b', i: 8 }, menu: { t: 'b', i: 9 }, tod: null, clean: { t: 'b', i: 11 }, photo: { t: 'b', i: 10 },
    },
  };
  // modo das alavancas: função -> eixo físico
  const STICK_MODES = {
    1: { thr: 'ry', yaw: 'lx', pitch: 'ly', roll: 'rx' },
    2: { thr: 'ly', yaw: 'lx', pitch: 'ry', roll: 'rx' },
    3: { thr: 'ry', yaw: 'rx', pitch: 'ly', roll: 'lx' },
  };

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'PageUp', 'PageDown'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  let pad = null, padIndex = -1, map = null, mapId = null;
  const HudBtn = window.HudBtn = {};
  const kb = { lx: 0, ly: 0, rx: 0, ry: 0 };
  const prev = {}, hold = {};
  let capture = null;

  function loadMap(id) {
    const all = Store.get('maps', {});
    map = all[id] ? JSON.parse(JSON.stringify(all[id])) : JSON.parse(JSON.stringify(DEFAULT_MAP));
    if (!('photo' in map.buttons)) { const used = Object.values(map.buttons).some((b) => b && b.t === 'b' && b.i === 10); map.buttons.photo = used ? null : { t: 'b', i: 10 }; }
    mapId = id;
  }
  function saveMap() {
    if (!mapId) return;
    const all = Store.get('maps', {});
    all[mapId] = map;
    Store.set('maps', all);
  }

  // manete lida pelo app Android (o app chama __np.motion / __np.btn)
  const NP = {
    id: 'Manete (Android)', index: 0, connected: false, mapping: 'standard',
    axes: [0, 0, 0, 0, 0, 0], buttons: Array.from({ length: 19 }, () => ({ pressed: false, value: 0 })),
    motion(x, y, z, rz, rx, ry, lt, rt, hx, hy) {
      this.connected = true;
      this.axes[0] = x; this.axes[1] = y; this.axes[2] = z; this.axes[3] = rz; this.axes[4] = rx; this.axes[5] = ry;
      this.buttons[6] = { pressed: lt > 0.5, value: lt }; this.buttons[7] = { pressed: rt > 0.5, value: rt };
      this.buttons[12] = { pressed: hy < -0.5, value: hy < -0.5 ? 1 : 0 }; this.buttons[13] = { pressed: hy > 0.5, value: hy > 0.5 ? 1 : 0 };
      this.buttons[14] = { pressed: hx < -0.5, value: hx < -0.5 ? 1 : 0 }; this.buttons[15] = { pressed: hx > 0.5, value: hx > 0.5 ? 1 : 0 };
    },
    btn(i, d) { this.connected = true; if (i >= 0 && i < this.buttons.length) this.buttons[i] = { pressed: !!d, value: d ? 1 : 0 }; },
  };
  window.__np = NP;
  function findPad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    let best = null;
    for (const g of list) {
      if (!g || !g.connected) continue;
      if (!best || (g.axes.length >= 4 && best.axes.length < 4)) best = g;
    }
    return best || (NP.connected ? NP : null);
  }

  function rawAxis(g, a) {
    if (!g || !a || a.i == null || a.i >= g.axes.length) return 0;
    const v = g.axes[a.i] - (a.c || 0);
    return a.inv ? -v : v;
  }
  function rawButton(g, b) {
    if (!g || !b) return false;
    if (b.t === 'b') return b.i < g.buttons.length && (g.buttons[b.i].pressed || g.buttons[b.i].value > 0.5);
    if (b.t === 'a') return b.i < g.axes.length && g.axes[b.i] * b.dir > 0.5;
    return false;
  }

  function shape(x, dz, expo) {
    const s = Math.sign(x);
    let a = Math.abs(x);
    if (a < dz) return 0;
    a = Math.min(1, (a - dz) / (1 - dz));
    a = (1 - expo) * a + expo * a * a * a;
    return s * a;
  }

  let KS = 1;
  function rampKey(cur, plus, minus, dt) {
    const target = ((keys.has(plus[0]) || keys.has(plus[1]) ? 1 : 0) - (keys.has(minus[0]) || keys.has(minus[1]) ? 1 : 0)) * KS;
    const rate = target === 0 ? 6 : 3;
    const d = target - cur;
    const step = rate * dt;
    return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
  }

  /* settings: { stickMode, deadzone, expo } */
  function poll(dt, settings) {
    const g = findPad();
    if (g) {
      if (g.index !== padIndex || !map || g.id !== mapId) { padIndex = g.index; loadMap(g.id); }
    } else { padIndex = -1; }
    pad = g;

    // captura para remapear
    if (capture) { doCapture(g); }

    // FPV no teclado: tecla = meia alavanca (alavanca toda com Shift), senão gira rápido demais para controlar
    const kfull = !(settings.model && window.Sim && (Sim.MODELS[settings.model] || {}).fpv) || keys.has('ShiftLeft') || keys.has('ShiftRight');
    KS = kfull ? 1 : 0.5;
    kb.lx = rampKey(kb.lx, ['KeyD'], ['KeyA'], dt);
    kb.ly = rampKey(kb.ly, ['KeyW'], ['KeyS'], dt);
    kb.rx = rampKey(kb.rx, ['ArrowRight', 'KeyL'], ['ArrowLeft', 'KeyJ'], dt);
    kb.ry = rampKey(kb.ry, ['ArrowUp', 'KeyI'], ['ArrowDown', 'KeyK'], dt);

    const dz = settings.deadzone, ex = settings.expo;
    const phys = {}, physRaw = {};
    for (const a of AXES) {
      const r = g && map ? Math.max(-1, Math.min(1, rawAxis(g, map.axes[a.id]))) : 0;
      let v = Math.abs(kb[a.id]) > Math.abs(r) ? kb[a.id] : r;
      const t = window.Touch && Touch.state.visible ? Touch.state.phys[a.id] : 0;
      if (Math.abs(t) > Math.abs(v)) v = t;
      physRaw[a.id] = v;
      phys[a.id] = shape(v, dz, 0);
    }
    const sm = STICK_MODES[settings.stickMode] || STICK_MODES[2];
    const ctl = {
      thr: shape(physRaw[sm.thr], dz, ex * 0.5),
      yaw: shape(physRaw[sm.yaw], dz, ex),
      pitch: shape(physRaw[sm.pitch], dz, ex),
      roll: shape(physRaw[sm.roll], dz, ex),
    };

    // botões
    const btn = {};
    for (const a of ACTIONS) {
      let down = !capture && g && map ? rawButton(g, map.buttons[a.id]) : false;
      if (!down && KEYMAP[a.id].some((k) => keys.has(k))) down = true;
      if (!down && window.Touch && Touch.state.visible && Touch.state.btn[a.id]) down = true;
      if (!down && HudBtn[a.id]) down = true; // botões da tela (decolar, voltar, foto) com o mouse ou o dedo
      const was = !!prev[a.id];
      hold[a.id] = down ? (hold[a.id] || 0) + dt : 0;
      btn[a.id] = { down, edge: down && !was, up: !down && was, hold: hold[a.id] };
      prev[a.id] = down;
    }

    // CSC: as duas alavancas para baixo e para dentro (ou para fora)
    const cscNow = phys.ly < -0.75 && phys.ry < -0.75 && Math.abs(phys.lx) > 0.6 && Math.abs(phys.rx) > 0.6 && Math.sign(phys.lx) !== Math.sign(phys.rx);
    const cscEdge = cscNow && !prev.__csc;
    prev.__csc = cscNow;

    return {
      connected: !!g, name: g ? g.id : '', standard: g ? g.mapping === 'standard' : false,
      phys, ctl, btn, cscEdge, cscNow,
      raw: g ? { axes: Array.from(g.axes), buttons: g.buttons.map((b) => b.value) } : null,
    };
  }

  /* ---- remapear ---- */
  function startCapture(kind, id, done) {
    const g = findPad();
    if (!g) { done && done(false); return; }
    capture = { kind, id, done, base: Array.from(g.axes), btnBase: g.buttons.map((b) => b.pressed || b.value > 0.5), t: 0 };
  }
  function cancelCapture() { if (capture) { const c = capture; capture = null; c.done && c.done(false); } }
  function doCapture(g) {
    if (!g) return;
    const c = capture;
    if (c.kind === 'axis') {
      let best = -1, bestD = 0.55;
      g.axes.forEach((v, i) => { const d = Math.abs(v - c.base[i]); if (d > bestD) { bestD = d; best = i; } });
      if (best >= 0) {
        const dir = g.axes[best] - c.base[best] > 0 ? 1 : -1;
        const center = Math.abs(c.base[best]) < 0.3 ? c.base[best] : 0;
        const moved = assignAxis(c.id, { i: best, inv: dir < 0, c: center });
        saveMap(); capture = null; c.done && c.done(true, moved);
      }
    } else {
      for (let i = 0; i < g.buttons.length; i++) {
        const p = g.buttons[i].pressed || g.buttons[i].value > 0.5;
        if (p && !c.btnBase[i]) { const moved = assignButton(c.id, { t: 'b', i }); saveMap(); capture = null; c.done && c.done(true, moved); prev[c.id] = true; return; }
        if (!p) c.btnBase[i] = false;
      }
      for (let i = 0; i < g.axes.length; i++) {
        const used = Object.values(map.axes).some((a) => a.i === i);
        if (used) continue;
        const d = g.axes[i] - c.base[i];
        if (Math.abs(d) > 0.6) { const moved = assignButton(c.id, { t: 'a', i, dir: d > 0 ? 1 : -1 }); saveMap(); capture = null; c.done && c.done(true, moved); prev[c.id] = true; return; }
      }
    }
  }
  // dá o botão à função escolhida e tira das outras que o usavam; devolve os nomes de onde saiu
  function sameButton(a, b) { return a && b && a.t === b.t && a.i === b.i && (a.t === 'b' || a.dir === b.dir); }
  function labelOf(id) { const a = ACTIONS.find((x) => x.id === id) || AXES.find((x) => x.id === id); return a ? a.label : id; }
  function assignButton(id, b) {
    const moved = [];
    for (const k of Object.keys(map.buttons)) if (k !== id && sameButton(map.buttons[k], b)) { map.buttons[k] = null; moved.push(labelOf(k)); }
    map.buttons[id] = b;
    return moved;
  }
  function assignAxis(id, a) {
    const moved = [];
    for (const k of Object.keys(map.axes)) if (k !== id && map.axes[k] && map.axes[k].i === a.i) { map.axes[k] = null; moved.push(labelOf(k)); }
    for (const k of Object.keys(map.buttons)) { const b = map.buttons[k]; if (b && b.t === 'a' && b.i === a.i) { map.buttons[k] = null; moved.push(labelOf(k)); } }
    map.axes[id] = a;
    return moved;
  }
  function clearBinding(kind, id) {
    if (!map) return;
    if (kind === 'axis') map.axes[id] = null; else map.buttons[id] = null;
    saveMap();
  }
  function resetMap() { map = JSON.parse(JSON.stringify(DEFAULT_MAP)); saveMap(); }
  function describe(kind, id) {
    if (!map) return '—';
    if (kind === 'axis') { const a = map.axes[id]; return a ? 'Eixo ' + a.i + (a.inv ? ' (invertido)' : '') : 'vazio'; }
    const b = map.buttons[id];
    if (!b) return 'vazio';
    const dup = Object.keys(map.buttons).some((k) => k !== id && sameButton(map.buttons[k], b));
    return (b.t === 'b' ? 'Botão ' + b.i : 'Eixo ' + b.i + (b.dir > 0 ? ' +' : ' −')) + (dup ? ' ⚠ repetido' : '');
  }

  window.Store = Store;
  window.Input = { AXES, ACTIONS, STICK_MODES, poll, startCapture, cancelCapture, resetMap, clearBinding, describe, isCapturing: () => !!capture };
})();
