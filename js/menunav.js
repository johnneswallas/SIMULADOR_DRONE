/* Menu com a manete: a alavanca ou as setas escolhem a opção, um botão confirma e outro volta.
   Para os lados muda os valores (deslizantes e listas). Embaixo aparece a legenda dos botões. */
(function () {
  'use strict';
  const st = { pick: null, el: null, prev: [], rep: { k: null, t: 0 }, capture: null, wasOpen: false };
  const GLYPHS = {
    ps: { ok: '<i class="gb ps-x">✕</i>', back: '<i class="gb ps-o">○</i>' },
    xbox: { ok: '<i class="gb xb-a">A</i>', back: '<i class="gb xb-b">B</i>' },
  };

  function visiblePanel(root) {
    for (const c of root.querySelectorAll('.card')) if (c.style.display !== 'none' && c.offsetParent !== null) return c;
    return null;
  }
  function focusables(panel) {
    if (!panel) return [];
    return Array.from(panel.querySelectorAll('button, select, input')).filter((e) => e.offsetParent !== null && !e.disabled && e.type !== 'hidden' && !e.closest('[data-nonav]'));
  }
  function center(e) { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; }
  function setFocus(e) {
    if (st.el === e) return;
    if (st.el) st.el.classList.remove('gpf');
    st.el = e;
    if (e) { e.classList.add('gpf'); try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (x) { e.scrollIntoView(false); } }
  }
  // escolhe o elemento mais perto na direção pedida (funciona em lista e em grade)
  function moveFocus(list, dx, dy) {
    if (!st.el) { setFocus(list[0]); return; }
    const f = center(st.el);
    let best = null, bestS = Infinity;
    for (const e of list) {
      if (e === st.el) continue;
      const c = center(e), ox = c.x - f.x, oy = c.y - f.y;
      const main = dx ? ox * dx : oy * dy, side = dx ? Math.abs(oy) : Math.abs(ox);
      if (main <= 4) continue;
      if (dx && side > Math.max(f.r.height, c.r.height) * 0.8) continue; // para os lados: mesma linha
      const s = main + side * 2.5;
      if (s < bestS) { bestS = s; best = e; }
    }
    if (best) setFocus(best);
  }
  function fire(e, type) { e.dispatchEvent(new Event(type, { bubbles: true })); }
  function changeValue(e, dir) {
    if (e.tagName === 'SELECT') {
      const i = Math.max(0, Math.min(e.options.length - 1, e.selectedIndex + dir));
      if (i !== e.selectedIndex) { e.selectedIndex = i; fire(e, 'input'); fire(e, 'change'); }
      return true;
    }
    if (e.type === 'range' || e.type === 'number') {
      const step = parseFloat(e.step) || 1, mn = e.min !== '' ? parseFloat(e.min) : -Infinity, mx = e.max !== '' ? parseFloat(e.max) : Infinity;
      const v = Math.max(mn, Math.min(mx, Math.round(((parseFloat(e.value) || 0) + dir * step) / step) * step));
      e.value = +v.toFixed(4); fire(e, 'input'); fire(e, 'change');
      return true;
    }
    return false;
  }
  // lista suspensa: o navegador não deixa abrir a nativa pelo código, então abre uma lista própria
  function pickOpen(sel) {
    const box = document.createElement('div');
    box.id = 'gpPick';
    const row = sel.closest('.row'), lab = row && row.querySelector('label');
    const title = lab ? (lab.childNodes[0] && lab.childNodes[0].textContent || '').trim() : '';
    box.innerHTML = '<div class="pk">' + (title ? '<h4></h4>' : '') + '<div class="pl"></div></div>';
    if (title) box.querySelector('h4').textContent = title;
    const pl = box.querySelector('.pl'), items = [];
    Array.from(sel.options).forEach((o, i) => {
      if (o.disabled || o.hidden) return;
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = o.textContent; b.dataset.i = i;
      if (i === sel.selectedIndex) b.classList.add('on');
      b.addEventListener('click', (ev) => { ev.stopPropagation(); pickApply(i); });
      pl.appendChild(b); items.push(b);
    });
    box.addEventListener('click', (ev) => { if (ev.target === box) pickClose(); });
    document.body.appendChild(box);
    st.pick = { sel, box, items, k: Math.max(0, items.findIndex((b) => +b.dataset.i === sel.selectedIndex)) };
    pickMark();
  }
  function pickMark() {
    const p = st.pick;
    p.items.forEach((b, j) => b.classList.toggle('gpf', j === p.k));
    const b = p.items[p.k]; if (b) try { b.scrollIntoView({ block: 'nearest' }); } catch (x) { /* antigo */ }
  }
  function pickApply(i) {
    const p = st.pick; if (!p) return;
    if (i !== p.sel.selectedIndex) { p.sel.selectedIndex = i; fire(p.sel, 'input'); fire(p.sel, 'change'); }
    pickClose();
  }
  function pickClose() { const p = st.pick; if (!p) return; st.pick = null; p.box.remove(); }

  function confirm(e) {
    if (e.type === 'checkbox') { e.checked = !e.checked; fire(e, 'change'); return; }
    if (e.tagName === 'SELECT') { pickOpen(e); return; }
    if (e.type === 'text') { e.focus(); return; }
    if (e.type === 'range' || e.type === 'number') return;
    e.click();
  }

  // direções: cruz (botões 12–15 no padrão), alavanca esquerda e o "hat" das manetes genéricas (eixo 9)
  function dirs(inp) {
    let x = 0, y = 0;
    const b = inp.raw ? inp.raw.buttons : [];
    if (b.length > 15) { if (b[12] > 0.5) y = -1; else if (b[13] > 0.5) y = 1; if (b[14] > 0.5) x = -1; else if (b[15] > 0.5) x = 1; }
    const ax = inp.raw ? inp.raw.axes : [];
    if (!x && !y && ax.length > 9 && Math.abs(ax[9]) <= 1.01) {
      const h = Math.round((ax[9] + 1) * 3.5); // 0 cima, 1 cima-dir, 2 dir, 3 baixo-dir, 4 baixo, 5 baixo-esq, 6 esq, 7 cima-esq
      y = [-1, -1, 0, 1, 1, 1, 0, -1][h] || 0; x = [0, 1, 1, 1, 0, -1, -1, -1][h] || 0;
    }
    if (!x && !y) {
      const lx = inp.phys.lx || 0, ly = inp.phys.ly || 0;
      if (Math.abs(ly) > 0.55 && Math.abs(ly) >= Math.abs(lx)) y = ly > 0 ? -1 : 1;
      else if (Math.abs(lx) > 0.55) x = lx > 0 ? 1 : -1;
    }
    return { x, y };
  }
  // repetição ao segurar
  function repeat(k, dt) {
    if (k !== st.rep.k) { st.rep.k = k; st.rep.t = 0; return !!k; }
    if (!k) return false;
    st.rep.t += dt;
    if (st.rep.t > 0.42) { st.rep.t -= 0.11; return true; }
    return false;
  }

  /* ctx: { root, settings, onBack(panelId), custom(panel, inp, dt, ev) -> true se a tela cuidou da manete } */
  function update(inp, dt, ctx) {
    const S = ctx.settings;
    const raw = inp.raw ? inp.raw.buttons : [];
    const edge = (i) => i != null && i >= 0 && raw[i] > 0.5 && !(st.prev[i] > 0.5);
    const okE = edge(S.menuOk), backE = edge(S.menuBack);
    // captura do botão de confirmar/voltar (configuração da manete)
    if (st.capture) {
      for (let i = 0; i < raw.length; i++) if (edge(i)) { const c = st.capture; st.capture = null; S[c.which] = i; c.done(i); break; }
      st.prev = raw.slice();
      return;
    }
    st.prev = raw.slice();
    if (st.pick) {
      if (!inp.connected || !document.body.contains(st.pick.sel) || st.pick.sel.offsetParent === null) { pickClose(); return; }
      const d = dirs(inp), k = d.y ? '0,' + d.y : null, go = repeat(k, dt);
      if (backE) { pickClose(); return; }
      if (okE) { const b = st.pick.items[st.pick.k]; if (b) pickApply(+b.dataset.i); else pickClose(); return; }
      if (go && d.y) { const n = st.pick.items.length; st.pick.k = (st.pick.k + d.y + n) % n; pickMark(); }
      return;
    }
    const panel = visiblePanel(ctx.root);
    if (!panel || !inp.connected) { setFocus(null); return; }
    const list = focusables(panel).concat(ctx.side ? focusables(ctx.side) : []); // barra lateral do menu também
    if (st.el && (!list.includes(st.el))) setFocus(null);
    const d = dirs(inp);
    const k = d.x || d.y ? d.x + ',' + d.y : null;
    const go = repeat(k, dt);
    if (ctx.custom && ctx.custom(panel, inp, dt, { ok: okE, back: backE, dir: go ? d : null })) return;
    if (backE) { ctx.onBack(panel.id); return; }
    if (!st.el) { if (go || okE) setFocus(list.find((e) => e.matches('button.primary')) || list.find((e) => e.closest('.grid')) || list[0]); return; }
    if (okE) { confirm(st.el); return; }
    if (go) {
      if (d.x && changeValue(st.el, d.x)) return;
      moveFocus(list, d.x, d.y);
    }
  }
  function legend(el, settings, connected) {
    const g = GLYPHS[settings.padGlyphs] || GLYPHS.ps;
    const html = g.ok + ' Confirmar <span class="sep"></span>' + g.back + ' Voltar <span class="sep"></span><i class="gb dp">✥</i> Escolher · para os lados muda o valor';
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
    el.style.display = connected ? 'flex' : 'none';
    document.body.classList.toggle('padnav', !!connected);
  }
  function capture(which, done) { st.capture = { which, done }; }
  function cancel() { st.capture = null; }
  function glyph(settings, which) { return (GLYPHS[settings.padGlyphs] || GLYPHS.ps)[which]; }

  window.MenuNav = { update, legend, capture, cancel, glyph, focus: setFocus, capturing: () => !!st.capture, picking: () => !!st.pick, closePick: pickClose, _st: st };
})();
