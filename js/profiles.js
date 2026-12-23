/* Pilotos (usuários): nome, tempo jogado, tempo de voo, voos, quedas, distância e recordes. Fica salvo no aparelho. */
(function () {
  'use strict';
  const S = window.Store;
  let list = S.get('profiles', []);
  let curId = S.get('profileId', null);
  if (!list.some((p) => p.id === curId)) curId = list[0] ? list[0].id : null;
  let dirty = false, saveT = 0;

  function cur() { return list.find((p) => p.id === curId) || null; }
  function save() { S.set('profiles', list); S.set('profileId', curId); dirty = false; saveT = 0; }
  function create(name) {
    const p = {
      id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      name: (name || '').trim().slice(0, 24) || ('Piloto ' + (list.length + 1)),
      created: Date.now(), last: Date.now(),
      playS: 0, flightS: 0, flights: 0, crashes: 0, distM: 0, maxAltM: 0, maxDistM: 0, photos: 0,
    };
    // o primeiro piloto herda os recordes de antes (sem usuário)
    if (!list.length) for (const k of ['best.course', 'best.rings', 'best.timed']) { const v = S.get(k, null); if (v != null) S.set('u.' + p.id + '.' + k, v); }
    list.push(p); curId = p.id; save();
    return p;
  }
  function select(id) { if (list.some((p) => p.id === id)) { curId = id; const p = cur(); p.last = Date.now(); save(); } }
  function rename(id, name) { const p = list.find((q) => q.id === id); if (p && name.trim()) { p.name = name.trim().slice(0, 24); save(); } }
  function remove(id) {
    for (const k of ['best.course', 'best.rings', 'best.timed']) { try { localStorage.removeItem('simdrone.u.' + id + '.' + k); } catch (e) { /* ignora */ } }
    list = list.filter((p) => p.id !== id);
    if (curId === id) curId = list[0] ? list[0].id : null;
    save();
  }
  // chave do recorde do piloto atual
  function key(k) { return curId ? 'u.' + curId + '.' + k : k; }
  function add(k, v) { const p = cur(); if (p && v) { p[k] = (p[k] || 0) + v; dirty = true; } }
  function max(k, v) { const p = cur(); if (p && v > (p[k] || 0)) { p[k] = v; dirty = true; } }
  // grava de tempos em tempos (e ao abrir o menu / fechar o app)
  function tick(dt) { if (!dirty) return; saveT += dt; if (saveT > 5) save(); }
  function flush() { if (dirty) save(); }
  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  function dur(s) {
    s = Math.floor(s || 0);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    if (h > 0) return h + ' h ' + (m < 10 ? '0' : '') + m + ' min';
    if (m > 0) return m + ' min';
    return s + ' s';
  }
  function best(id, k) { return S.get('u.' + id + '.best.' + k, null); }

  window.Profiles = { list: () => list, cur, create, select, rename, remove, key, add, max, tick, flush, dur, best };
})();
