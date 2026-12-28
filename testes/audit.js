// Auditoria: peças visíveis sem colisão e peças flutuando. uso: node audit.js [saida.json]
const puppeteer = require('puppeteer-core');
const fs = require('fs');
(async () => {
  const out = process.argv[2];
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--window-size=640,360', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.evaluateOnNewDocument(() => {
    window.__pieces = [];
    let realU;
    Object.defineProperty(window, 'U', { configurable: true, get() { return realU; }, set(v) {
      realU = v;
      const orig = v.Merger.prototype.add;
      v.Merger.prototype.add = function (geo, matrix, color) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox.clone().applyMatrix4(matrix);
        const st = (new Error().stack || '').split('\n').slice(2).map(l => (l.match(/js\/(\w+\.js):(\d+)/) || [])).find(m => m[1] && m[1] !== 'util.js');
        window.__pieces.push({ a: [bb.min.x, bb.min.y, bb.min.z], b: [bb.max.x, bb.max.y, bb.max.z], src: st ? st[1] + ':' + st[2] : '?', geo: geo.type });
        return orig.call(this, geo, matrix, color);
      };
    } });
  });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href);
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 }); // espera a tela de carregamento
  const res = await p.evaluate(() => {
    const obs = __sim.world.obstacles;
    // grade espacial das peças (para achar apoio embaixo)
    const P = __pieces, G = {}, key = (i, j) => i + ',' + j;
    P.forEach((q, k) => { for (let i = Math.floor(q.a[0] / 4); i <= Math.floor(q.b[0] / 4); i++) for (let j = Math.floor(q.a[2] / 4); j <= Math.floor(q.b[2] / 4); j++) (G[key(i, j)] = G[key(i, j)] || []).push(k); });
    const noColl = {}, floating = {};
    const addTo = (m, q) => { const e = m[q.src] = m[q.src] || { n: 0, ex: [] }; e.n++; if (e.ex.length < 3) e.ex.push([+((q.a[0] + q.b[0]) / 2).toFixed(1), +q.a[1].toFixed(2), +((q.a[2] + q.b[2]) / 2).toFixed(1), +(q.b[1] - q.a[1]).toFixed(2)]); };
    P.forEach((q, k) => {
      const h = q.b[1] - q.a[1], w = q.b[0] - q.a[0], d = q.b[2] - q.a[2];
      if (q.b[1] < 0.3) return;                          // rente ao chão: decalque/calçada
      if (Math.max(w, d) > 300) return;                   // chão grande
      const cx = (q.a[0] + q.b[0]) / 2, cy = (q.a[1] + q.b[1]) / 2, cz = (q.a[2] + q.b[2]) / 2;
      const pts = [[cx, cy, cz], [cx, q.b[1] - 0.02, cz], [q.a[0] + w * 0.25, cy, q.a[2] + d * 0.25], [q.b[0] - w * 0.25, cy, q.b[2] - d * 0.25]];
      const r = Math.max(0.12, Math.min(w, h, d) * 0.5);
      const hit = pts.some(([x, y, z]) => Sim.collide(obs, { x, y, z }, r) || Sim.groundY(obs, x, z, y + 0.05) >= y - 0.05);
      if (!hit && Math.max(w, d, h) > 0.25) addTo(noColl, q);
      // flutuando: base acima do chão e nada embaixo encostando
      if (q.a[1] > 0.12) {
        let sup = false;
        const ci = Math.floor(cx / 4), cj = Math.floor(cz / 4);
        for (let i = ci - 1; i <= ci + 1 && !sup; i++) for (let j = cj - 1; j <= cj + 1 && !sup; j++) for (const k2 of (G[key(i, j)] || [])) {
          if (k2 === k) continue; const o = P[k2];
          if (o.a[0] <= q.b[0] && o.b[0] >= q.a[0] && o.a[2] <= q.b[2] && o.b[2] >= q.a[2] && o.b[1] >= q.a[1] - 0.06 && o.a[1] < q.a[1] + h * 0.9) { sup = true; break; }
        }
        if (!sup) addTo(floating, q);
      }
    });
    const sort = (m) => Object.entries(m).sort((a, b) => b[1].n - a[1].n);
    return { total: P.length, noColl: sort(noColl), floating: sort(floating) };
  });
  console.log('peças:', res.total);
  console.log('\n== SEM COLISÃO (arquivo:linha  qtd  exemplos [x,yBase,z,altura])');
  res.noColl.forEach(([s, e]) => console.log(s.padEnd(16), String(e.n).padStart(5), JSON.stringify(e.ex)));
  console.log('\n== FLUTUANDO');
  res.floating.forEach(([s, e]) => console.log(s.padEnd(16), String(e.n).padStart(5), JSON.stringify(e.ex)));
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
  await b.close();
})();
