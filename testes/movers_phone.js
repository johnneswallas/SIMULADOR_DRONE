// Roda o mundo por alguns minutos (sem desenhar) e lista quem (pessoa, bicho, veículo) ficou dentro de alguma estrutura
// ou dentro de outro. uso: node movers.js [segundos]
const puppeteer = require('puppeteer-core');
(async () => {
  const secs = +(process.argv[2] || 240);
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.evaluate(() => { localStorage.setItem('simdrone.phone', '1'); }); await p.reload({ timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 }); // espera a tela de carregamento
  const res = await p.evaluate((secs) => {
    const w = __sim.world, env = __sim.env, d = __sim.drone;
    d.pos.y = 300; // longe: ninguém se assusta
    const dyn = w.dynamic, BLK = [], hits = {}, over = {};
    const ix = U.staticIndex;
    function inside(o) {
      let c, r;
      if (o.type === 'sphere') { c = { x: o.x, y: Math.max(0.5, o.y), z: o.z }; r = o.r * 0.7; }
      else if (o.type === 'frustum') { c = { x: o.x, y: Math.max(o.y0 + 0.4, Math.min(1, (o.y0 + o.y1) / 2)), z: o.z }; r = o.r0 * 0.6; } // gente sentada no alto: mede no corpo
      else if (o.type === 'box') { c = { x: (o.minX + o.maxX) / 2, y: Math.min(1, (o.minY + o.maxY) / 2), z: (o.minZ + o.maxZ) / 2 }; r = Math.min(o.maxX - o.minX, o.maxZ - o.minZ) * 0.35; }
      else return null;
      Sim.query(ix, c.x, c.z, r + 1, BLK);
      const L = BLK.filter((s) => !s.crop && s.type !== 'floor' && s.type !== 'water' && s.type !== 'pit' && !(s.type === 'box' && s.maxY < 0.25) && s.label !== 'argola');
      const h = Sim.collide(L, c, r);
      return h && h.depth > 0.08 ? (h.obj.label || h.obj.type) : null;
    }
    for (let t = 0; t < secs * 20; t++) {
      w.update(0.05, env, d, false);
      if (t % 20) continue;
      // bichos e pessoas um dentro do outro
      const A = dyn.filter((o) => o.type === 'sphere' || o.type === 'frustum');
      for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
        const a = A[i], b = A[j]; if (a.label !== b.label || (a.y || 0) < -10 || (b.y || 0) < -10) continue; // y -50 = guardado (pombo pousado)
        const ra = a.type === 'sphere' ? a.r : a.r0, rb = b.type === 'sphere' ? b.r : b.r0;
        if (Math.hypot(a.x - b.x, a.z - b.z) < (ra + rb) * 0.6 && Math.abs((a.y || 0) - (b.y || 0)) < 0.5) over[a.label] = (over[a.label] || 0) + 1;
      }
      for (const o of dyn) {
        if (o.minX == null && o.type === 'box') continue;
        const what = inside(o);
        if (what) {
          const k = (o.label || o.type) + ' → ' + what;
          const x = o.type !== 'box' ? o.x : (o.minX + o.maxX) / 2, z = o.type !== 'box' ? o.z : (o.minZ + o.maxZ) / 2;
          (hits[k] = hits[k] || { n: 0, at: [] }).n++;
          if (hits[k].at.length < 4) hits[k].at.push(Math.round(x) + ',' + Math.round(z));
        }
      }
    }
    return { total: dyn.length, hits, over };
  }, secs);
  console.log('obstáculos móveis:', res.total);
  console.log('um dentro do outro (amostras):', JSON.stringify(res.over));
  Object.entries(res.hits).sort((a, b) => b[1].n - a[1].n).forEach(([k, v]) => console.log(String(v.n).padStart(5), k, ' em', v.at.join(' | ')));
  await b.close();
})();
