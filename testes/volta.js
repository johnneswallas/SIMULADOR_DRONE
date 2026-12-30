// Voa a câmera pelo mapa inteiro no modo celular e lista os erros da página. uso: node volta.js <leve|medio|alto> [phone 1|0] [mapa city|park|war]
const puppeteer = require('puppeteer-core');
(async () => {
  const qual = process.argv[2] || 'leve', ph = process.argv[3] || '1', map = process.argv[4] || 'city';
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 895, height: 393 });
  const msgs = [];
  p.on('pageerror', e => msgs.push('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') msgs.push('ERRO: ' + m.text().slice(0, 200)); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.evaluate((q, ph, map) => { localStorage.setItem('simdrone.phone', ph); localStorage.setItem('simdrone.settings', JSON.stringify({ quality: q, map })); }, qual, ph, map);
  await p.reload({ timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 });
  await p.evaluate(() => __sim.start('free'));
  const pts = map === 'park' ? [[-600, -300], [-850, -250], [-1100, -350], [-400, -500], [-1300, -100], [-600, -300]] : map === 'war' ? [[292, -520], [525, -475], [430, -330], [640, -640], [700, -250], [350, -700], [292, -520]] : [[0, 0], [130, -145], [300, -300], [-200, -200], [-600, -300], [-1000, -400], [-400, 100], [0, 380], [300, 200], [525, -475], [700, 0], [130, -145], [-100, -500], [0, 0]];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 6; k++) {
    const f = k / 6, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
    await p.evaluate((x, z) => { __sim.drone.pos.x = x; __sim.drone.pos.z = z; __sim.drone.pos.y = 30; __sim.cam([x, 40, z + 60], [x, 4, z]); }, x, z);
    await new Promise(r => setTimeout(r, 350));
  }
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'volta_' + map + '.png') });
  const r = await p.evaluate(() => ({ home: __sim.world.home, spots: __sim.world.spots.map((s) => s.name), side: [...document.querySelectorAll('#side .shead span')].map((e) => e.textContent), err: document.getElementById('err').textContent, lotes: Batch.batches.size, membros: Batch.members.length, saiu: Batch.stats.out }));
  console.log(qual, 'celular=' + ph, 'mapa=' + map, JSON.stringify(r));
  console.log(msgs.slice(0, 15).join('\n') || 'sem erros');
  await b.close();
})();
