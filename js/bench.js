/* Medição de desempenho (para preparar a versão de celular).
   - "Medir desempenho": a câmera dá uma volta a 40 m de altura em 5 lugares do mapa, 10 s em cada
     (2 s para assentar + 8 s medindo), e mostra quadros por segundo, triângulos, chamadas de desenho
     e quanto tempo o processador gasta em cada parte. Os resultados ficam guardados por nível de gráficos.
   - "Contador na tela": mostra os números ao vivo durante o voo. */
(function () {
  const ALL = [
    { name: 'Base', x: 0, z: 0 },
    { name: 'Cidade (centro)', x: 130, z: -145 },
    { name: 'Parque', x: -600, z: -300 },
    { name: 'Fazenda nova', x: 0, z: 380 },
    { name: 'Zona de guerra', x: 525, z: -475 },
  ];
  // celular: cada mapa mede os seus lugares
  const PLACES = U.map === 'war' ? [
    { name: 'Guerra (centro)', x: 525, z: -475 },
    { name: 'Guerra (trincheiras norte)', x: 430, z: -330 },
    { name: 'Guerra (sul)', x: 640, z: -640 },
  ] : U.map === 'park' ? [
    { name: 'Parque (centro)', x: -600, z: -300 },
    { name: 'Parque (lago e skate)', x: -850, z: -250 },
    { name: 'Parque (oeste)', x: -1100, z: -350 },
  ] : U.map === 'city' ? ALL.filter((p) => p.name !== 'Parque' && p.name !== 'Zona de guerra') : ALL;
  const WARM = 2, SECS = 8, KEY = 'simdrone.bench', KEY_OV = 'simdrone.fpsOverlay';
  const t = { world: 0, phys: 0, draw: 0 }; // ms gastos no quadro atual (main.js preenche)
  let api = null, run = null, last = 0, ovEl = null, ovOn = false, ov = null;
  try { ovOn = localStorage.getItem(KEY_OV) === '1'; } catch (e) { /* sem armazenamento */ }

  function gpuName(renderer) {
    try {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch (e) { return '?'; }
  }
  function device(renderer) {
    const c = renderer.domElement;
    return { gpu: gpuName(renderer), tela: screen.width + '×' + screen.height + ' @' + (window.devicePixelRatio || 1),
      desenho: c.width + '×' + c.height, qual: U.quality, ua: navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 120) };
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }

  function begin(a) {
    api = a;
    run = { i: 0, t: 0, ft: [], world: 0, phys: 0, draw: 0, tri: 0, calls: 0, n: 0, res: [], p0: null };
    api.start('free');
    last = performance.now();
  }
  function stats(r) {
    const ft = r.ft.slice().sort((a, b) => a - b), mean = ft.reduce((s, v) => s + v, 0) / ft.length;
    const p95 = ft[Math.min(ft.length - 1, Math.floor(ft.length * 0.95))];
    return { fps: 1000 / mean, low: 1000 / p95, world: r.world / r.n, phys: r.phys / r.n, draw: r.draw / r.n, tri: r.tri, calls: r.calls };
  }
  // chamado a cada quadro, logo depois do desenho
  function frame(renderer) {
    const now = performance.now(), ms = now - last; last = now;
    const inf = renderer.info.render;
    if (ovOn) overlay(ms, inf);
    if (!run) return;
    const P = PLACES[run.i];
    run.t += ms / 1000;
    if (run.t > WARM) {
      if (!run.p0) run.p0 = Object.assign({}, World.prof);
      run.ft.push(ms); run.n++;
      run.world += t.world; run.phys += t.phys; run.draw += t.draw;
      run.tri = Math.max(run.tri, inf.triangles); run.calls = Math.max(run.calls, inf.calls);
    }
    if (run.t > WARM + SECS) {
      const pr = World.prof, p0 = run.p0 || pr, parts = {};
      ['life', 'farm2', 'park', 'war'].forEach((k) => { parts[k] = (pr[k] - p0[k]) / Math.max(1, pr.n - p0.n); });
      run.res.push(Object.assign({ name: P.name, parts }, stats(run)));
      Object.assign(run, { t: 0, ft: [], world: 0, phys: 0, draw: 0, tri: 0, calls: 0, n: 0, p0: null });
      if (++run.i >= PLACES.length) return finish(renderer);
    }
    const Q = PLACES[run.i], a = run.t * 0.3; // uma volta devagar em torno do lugar
    api.cam([Q.x + Math.cos(a) * 70, 40, Q.z + Math.sin(a) * 70], [Q.x, 4, Q.z]);
  }
  function finish(renderer) {
    const all = load();
    all[U.quality + (U.map === 'war' ? ' (mapa da guerra)' : U.map === 'park' ? ' (mapa do parque)' : '')] = { quando: new Date().toLocaleString('pt-BR'), dev: device(renderer), res: run.res };
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* sem armazenamento */ }
    run = null;
    api.cam(null);
    api.done();
  }

  const f1 = (v) => v.toFixed(1).replace('.', ','), q = (v) => v < 10 ? f1(v) : String(Math.round(v)), k = (v) => v >= 1e6 ? f1(v / 1e6) + ' mi' : Math.round(v / 1000) + ' mil';
  function text() {
    const all = load(), out = [];
    Object.keys(all).forEach((ql) => {
      const r = all[ql];
      out.push('Gráficos ' + ql + ' · ' + r.quando, 'GPU: ' + r.dev.gpu + ' · tela ' + r.dev.tela + ' · desenho ' + r.dev.desenho);
      r.res.forEach((s) => out.push('  ' + s.name + ': ' + q(s.fps) + ' qps (pior ' + q(s.low) + ') · ' + k(s.tri) + ' triângulos · ' + s.calls +
        ' desenhos · mundo ' + f1(s.world) + ' ms, física ' + f1(s.phys) + ' ms, envio ' + f1(s.draw) + ' ms' + (s.parts ? ' [gente/carros ' + f1(s.parts.life) + ', fazenda ' + f1(s.parts.farm2) + ', parque ' + f1(s.parts.park) + ', guerra ' + f1(s.parts.war) + ']' : '')));
    });
    return out.join('\n');
  }
  function render(el) {
    const all = load(), qs = Object.keys(all);
    if (!qs.length) { el.innerHTML = '<p class="sub">Ainda não mediu. Aperte "Medir agora" (leva uns 50 segundos; não mexa no celular).</p>'; return; }
    const c = (v, good, ok) => '<b style="color:' + (v >= good ? '#6ee7a0' : v >= ok ? '#ffd166' : '#ff8a8a') + '">' + q(v) + '</b>';
    el.innerHTML = qs.map((ql) => {
      const r = all[ql];
      return '<h3 class="sec">Gráficos ' + ql + ' <small>(' + r.quando + ')</small></h3><p class="sub">GPU: ' + r.dev.gpu + '<br>Tela ' + r.dev.tela + ' · desenhando em ' + r.dev.desenho + '</p>' +
        '<table class="speeds"><thead><tr><th>Lugar</th><th>Quadros/s</th><th>Pior</th><th>Triângulos</th><th>Desenhos</th><th>Mundo ms</th><th>Física ms</th><th>Envio ms</th></tr></thead><tbody>' +
        r.res.map((s) => '<tr><td>' + s.name + '</td><td>' + c(s.fps, 50, 30) + '</td><td>' + c(s.low, 40, 25) + '</td><td>' + k(s.tri) + '</td><td>' + s.calls + '</td><td>' + f1(s.world) + '</td><td>' + f1(s.phys) + '</td><td>' + f1(s.draw) + '</td></tr>').join('') +
        '</tbody></table>';
    }).join('') + '<p class="sub">Para comparar, troque "Gráficos" nos Ajustes e meça de novo: cada nível fica guardado. Mundo = pessoas, bichos e carros; física = drone; envio = preparar o desenho (o tempo da placa de vídeo aparece só nos quadros por segundo).</p>';
  }

  function overlay(ms, inf) {
    if (!ovEl) {
      ovEl = document.createElement('div');
      ovEl.style.cssText = 'position:fixed;left:50%;top:46px;transform:translateX(-50%);z-index:60;background:rgba(0,0,0,.6);color:#fff;font:12px monospace;padding:3px 8px;border-radius:6px;pointer-events:none;white-space:pre';
      document.body.appendChild(ovEl);
      ov = { n: 0, ms: 0, worst: 0, w: 0, p: 0, d: 0, at: performance.now() };
    }
    ov.n++; ov.ms += ms; ov.worst = Math.max(ov.worst, ms); ov.w += t.world; ov.p += t.phys; ov.d += t.draw;
    const now = performance.now();
    if (now - ov.at < 500) return; // texto 2 vezes por segundo (mexer no DOM a cada quadro também pesa)
    ovEl.textContent = Math.round(1000 * ov.n / ov.ms) + ' qps (pior ' + Math.round(1000 / ov.worst) + ') · ' + k(inf.triangles) + ' tri · ' + inf.calls +
      ' des · mundo ' + f1(ov.w / ov.n) + ' física ' + f1(ov.p / ov.n) + ' envio ' + f1(ov.d / ov.n) + ' ms';
    ov = { n: 0, ms: 0, worst: 0, w: 0, p: 0, d: 0, at: now };
  }
  function toggleOverlay() {
    ovOn = !ovOn;
    try { localStorage.setItem(KEY_OV, ovOn ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
    if (!ovOn && ovEl) { ovEl.remove(); ovEl = null; }
    return ovOn;
  }

  window.Bench = { begin, frame, t, running: () => !!run, render, text, toggleOverlay, overlayOn: () => ovOn, PLACES };
})();
