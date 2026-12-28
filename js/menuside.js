/* Menu em barra lateral: seções que abrem os submenus (uma de cada vez). Ao escolher uma tela, a barra
   se recolhe e fica só com os ícones; tocar num ícone abre por cima. Os botões de verdade continuam
   nas telas (escondidos na tela inicial): a barra só chama o clique deles. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const EX = { // missões do menu antigo, por seção
    treino: ['rings', 'landing', 'course', 'timed'],
    trab: ['spray', 'inspect', 'film', 'inside'],
    guerra: ['recon', 'strike', 'armor', 'infil'],
  };
  let side, api, open = null, setSec = null;

  function exItem(ex) {
    const b = document.querySelector('#pMain [data-ex="' + ex + '"]');
    if (!b) return null;
    const t = b.querySelector('b').textContent.replace(/^Guerra: /, '');
    return { t: t.charAt(0).toUpperCase() + t.slice(1), s: b.querySelector('span').textContent, run: () => b.click() };
  }
  function sections() {
    // ajustes: cada título da tela de ajustes vira um submenu (a tela mostra só aquela parte)
    const fpv = () => document.body.classList.contains('model-fpv') || document.body.classList.contains('craft-fpv');
    const sets = Array.from(document.querySelectorAll('#pSet .setsec')).map((d) => ({ t: d.dataset.name, run: () => showSet(d), when: d.dataset.fpv ? fpv : null }));
    sets.push({ t: 'Desempenho', s: 'Medir quadros por segundo', run: () => api.showPanel('pBench') });
    const help = Array.from(document.querySelectorAll('#pHelp .helptabs [data-help]')).map((b) => ({ t: b.textContent, run: () => { api.showPanel('pHelp'); b.click(); } }));
    // celular: dois mapas (cidade e campo / zona de guerra); cada um mostra só o que existe nele
    const M = U.map, CITY = M !== 'war', WAR = M !== 'city';
    const voar = [
      { t: 'Continuar voo', s: 'Voltar para onde parou', run: () => $('bResume').click(), when: () => api.started() },
      { t: 'Voo livre', s: M === 'war' ? 'Na zona de guerra: escolha de onde decolar' : 'Escolha de onde decolar', run: () => $('bFree').click() },
    ];
    if (WAR) voar.push({ t: 'Drone FPV de ataque', s: 'Acro, ogiva, sem GPS', run: () => $('bFpv').click() });
    if (M === 'city') voar.push({ t: 'Ir para a Zona de guerra', s: 'Abre o mapa da guerra (missões e voo livre)', run: () => api.switchMap('war') });
    if (M === 'war') voar.push({ t: 'Ir para Cidade e campo', s: 'Abre o mapa da cidade, fazendas e parque', run: () => api.switchMap('city') });
    const list = [{ id: 'voar', ico: '✈', name: M === 'war' ? 'Voar (guerra)' : 'Voar', items: voar }];
    if (CITY) list.push({ id: 'treino', ico: '◎', name: 'Treinos', items: EX.treino.map(exItem).filter(Boolean) },
      { id: 'trab', ico: '⚒', name: 'Trabalhos', items: EX.trab.map(exItem).filter(Boolean) });
    if (WAR) list.push({ id: 'guerra', ico: '⚔', name: M === 'war' ? 'Missões de guerra' : 'Zona de guerra', items: EX.guerra.map(exItem).filter(Boolean) });
    else list.push({ id: 'guerra', ico: '⚔', name: 'Zona de guerra', run: () => api.switchMap('war') });
    return list.concat([
      { id: 'ajustes', ico: '⚙', name: 'Ajustes', items: sets },
      { id: 'manete', ico: '◉', name: 'Manete', run: () => api.showPanel('pPad') },
      { id: 'pilotos', ico: '☺', name: 'Pilotos', run: () => api.showPanel('pUser') },
      { id: 'ajuda', ico: '?', name: 'Ajuda', items: help },
    ]);
  }

  // separa a tela de ajustes em partes (cada título e o que vem embaixo dele)
  function splitSettings() {
    const card = $('pSet');
    const kids = Array.from(card.children);
    let cur = null;
    kids.forEach((k) => {
      const h = k.matches('h3.sec') ? k : (k.matches('.fpvset') && k.querySelector('h3.sec'));
      if (h) {
        cur = document.createElement('div'); cur.className = 'setsec';
        cur.dataset.name = h.childNodes[0].textContent.trim();
        if (h !== k) cur.dataset.fpv = '1'; // ajustes do FPV: só aparecem com o drone FPV escolhido
        card.insertBefore(cur, k);
      }
      if (cur && !k.classList.contains('back')) cur.appendChild(k);
    });
  }
  function showSet(d) {
    setSec = d;
    document.querySelectorAll('#pSet .setsec').forEach((x) => x.classList.toggle('on', x === d));
    api.showPanel('pSet');
    $('pSet').scrollTop = 0;
  }

  function render() {
    const list = sections();
    side.innerHTML = '';
    list.forEach((sec) => {
      const head = document.createElement('button');
      head.className = 'shead' + (open === sec.id ? ' open' : '');
      head.innerHTML = '<i>' + sec.ico + '</i><span>' + sec.name + '</span>' + (sec.items ? '<em>' + (open === sec.id ? '▾' : '▸') + '</em>' : '');
      head.title = sec.name;
      head.addEventListener('click', () => {
        if (!sec.items) { sec.run(); collapse(); return; }
        if (side.classList.contains('mini') && !side.classList.contains('peek')) { side.classList.add('peek'); open = sec.id; render(); if (window.MenuNav && MenuNav._st.el) MenuNav.focus(side.querySelector('[data-sec="' + sec.id + '"]')); return; }
        open = open === sec.id ? null : sec.id; render();
        if (window.MenuNav && MenuNav._st.el) MenuNav.focus(side.querySelector('[data-sec="' + sec.id + '"]'));
      });
      head.dataset.sec = sec.id;
      side.appendChild(head);
      if (sec.items && open === sec.id) {
        const box = document.createElement('div'); box.className = 'sitems';
        sec.items.filter((it) => !it.when || it.when()).forEach((it) => {
          const b = document.createElement('button');
          b.className = 'sitem';
          b.innerHTML = '<b>' + it.t + '</b>' + (it.s ? '<small>' + it.s + '</small>' : '');
          if (sec.id === 'ajustes' && setSec && setSec.dataset.name === it.t && $('pSet').style.display !== 'none') b.classList.add('cur');
          b.addEventListener('click', () => { it.run(); collapse(); });
          box.appendChild(b);
        });
        side.appendChild(box);
      }
    });
  }
  // escolheu uma tela: a barra fica só com os ícones
  function collapse() { side.classList.remove('peek'); render(); }

  function init(o) {
    api = o;
    splitSettings();
    const first = document.querySelector('#pSet .setsec');
    if (first) { first.classList.add('on'); setSec = first; }
    side = document.createElement('nav'); side.id = 'side';
    $('menu').insertBefore(side, $('menu').firstChild);
    document.body.classList.add('withside');
    // tocar fora da barra aberta por cima: recolhe
    $('menu').addEventListener('pointerdown', (e) => { if (side.classList.contains('peek') && !side.contains(e.target)) collapse(); });
    render();
  }
  // a tela mostrada mudou: na inicial a barra fica aberta; nas outras, só os ícones
  function panel(id) {
    if (!side) return;
    side.classList.toggle('mini', id !== 'pMain');
    document.body.classList.toggle('sidemini', id !== 'pMain');
    if (id === 'pMain') side.classList.remove('peek');
    render();
  }
  window.MenuSide = { init, panel, el: () => side };
})();
