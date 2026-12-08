/* Controles na tela (celular): duas alavancas e botões. */
(function () {
  'use strict';
  const state = { visible: false, phys: { lx: 0, ly: 0, rx: 0, ry: 0 }, btn: {} };
  const $ = (id) => document.getElementById(id);

  function stick(el, kx, ky) {
    const knob = el.querySelector('.knob');
    let id = null, cx = 0, cy = 0, R = 1;
    const move = (e) => {
      let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
      dx = Math.max(-1, Math.min(1, dx)); dy = Math.max(-1, Math.min(1, dy)); // quadrado, como o controle de verdade
      state.phys[kx] = dx; state.phys[ky] = -dy;
      knob.style.transform = 'translate(calc(-50% + ' + (dx * R) + 'px), calc(-50% + ' + (dy * R) + 'px))';
    };
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch (err) { /* ignora */ }
      const r = el.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2; R = r.width / 2 - 18;
      move(e); e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { move(e); e.preventDefault(); } });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; state.phys[kx] = 0; state.phys[ky] = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }

  function init() {
    const ui = $('touchUI');
    if (!ui) return;
    stick($('stickL'), 'lx', 'ly');
    stick($('stickR'), 'rx', 'ry');
    ui.querySelectorAll('[data-act]').forEach((b) => {
      const act = b.dataset.act;
      const on = (e) => { state.btn[act] = true; b.classList.add('on'); e.preventDefault(); };
      const off = () => { state.btn[act] = false; b.classList.remove('on'); };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    });
    // nada de rolar/zoom com os dedos
    ['touchstart', 'touchmove'].forEach((ev) => ui.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  }

  function isTouchDevice() {
    return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && !(window.matchMedia && matchMedia('(pointer: fine)').matches));
  }

  // mostra/esconde; ao esconder, solta tudo
  function show(v) {
    if (state.visible === v) return;
    state.visible = v;
    document.body.classList.toggle('touch', v);
    if (!v) { state.phys.lx = state.phys.ly = state.phys.rx = state.phys.ry = 0; state.btn = {}; }
  }
  function labels(mode) {
    const L = { 1: ['Frente/trás · Girar', 'Subir/descer · Lados'], 2: ['Subir/descer · Girar', 'Frente/trás · Lados'], 3: ['Frente/trás · Lados', 'Subir/descer · Girar'] }[mode] || [];
    if ($('lblL')) { $('lblL').textContent = L[0] || ''; $('lblR').textContent = L[1] || ''; }
  }

  window.Touch = { state, init, show, labels, isTouchDevice };
})();
