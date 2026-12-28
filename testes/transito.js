// Roda o trânsito da zona de guerra por N minutos: batidas entre veículos, com obstáculos e veículos parados
const puppeteer = require('puppeteer-core');
(async () => {
  const mins = +(process.argv[2] || 10);
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage();
  p.on('pageerror', e => console.log('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 }); // espera a tela de carregamento
  const r = await p.evaluate((mins) => {
    const w = __sim.world, war = w.war, env = __sim.env, d = __sim.drone; d.pos.y = 300;
    const T = war.traffic, out = { vv: 0, hit: {}, maxWait: 0, dist: T.map(() => 0), edges: {} };
    const BLK = [];
    const t0 = performance.now();
    for (let t = 0; t < mins * 60 * 20; t++) {
      const prev = T.map((v) => [v.x, v.z]);
      w.update(0.05, env, d, false);
      T.forEach((v, k) => { out.dist[k] += Math.hypot(v.x - prev[k][0], v.z - prev[k][1]); out.maxWait = Math.max(out.maxWait, v.wait); out.edges[v.a + v.b] = 1; });
      if (t % 10) continue;
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (war.touching(T[i], T[j])) { out.vv++; if ((out.ex = out.ex || []).length < 12) out.ex.push([T[i].kind, T[i].a + T[i].b, T[i].speed.toFixed(1), T[j].kind, T[j].a + T[j].b, T[j].speed.toFixed(1), Math.round(T[i].x), Math.round(T[i].z)].join(' ')); }
      T.forEach((v) => {
        Sim.query(U.staticIndex, v.x, v.z, 5, BLK);
        for (const o of BLK) { if (o.type === 'pit' || o.type === 'floor' || o.type === 'water' || o.label === 'ponte' || (o.type === 'box' && o.maxY < 0.3)) continue;
          const h = Sim.collide([o], { x: v.x, y: 1, z: v.z }, v.hw * 0.9); if (h && h.depth > 0.1) { const k = v.kind + ' → ' + (o.label || o.type) + ' @' + Math.round(v.x) + ',' + Math.round(v.z); out.hit[k] = (out.hit[k] || 0) + 1; } }
      });
    }
    out.ms = Math.round((performance.now() - t0) / (mins * 60 * 20) * 100) / 100;
    out.dist = out.dist.map(Math.round); out.edges = Object.keys(out.edges).length;
    return out;
  }, mins);
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
