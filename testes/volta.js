// Voa a câmera pelo mapa inteiro no modo celular e lista os erros da página. uso: node volta.js <leve|medio|alto> [phone 1|0]
const puppeteer = require('puppeteer-core');
(async () => {
  const qual = process.argv[2] || 'leve', ph = process.argv[3] || '1';
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 895, height: 393 });
  const msgs = [];
  p.on('pageerror', e => msgs.push('PAGEERROR: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') msgs.push('ERRO: ' + m.text().slice(0, 200)); });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.evaluate((q, ph) => { localStorage.setItem('simdrone.phone', ph); localStorage.setItem('simdrone.settings', JSON.stringify({ quality: q })); }, qual, ph);
  await p.reload({ timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 });
  await p.evaluate(() => __sim.start('free'));
  const pts = [[0, 0], [130, -145], [300, -300], [-200, -200], [-600, -300], [-1000, -400], [-400, 100], [0, 380], [300, 200], [525, -475], [700, 0], [130, -145], [-100, -500], [0, 0]];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 6; k++) {
    const f = k / 6, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
    await p.evaluate((x, z) => { __sim.drone.pos.x = x; __sim.drone.pos.z = z; __sim.drone.pos.y = 30; __sim.cam([x, 40, z + 60], [x, 4, z]); }, x, z);
    await new Promise(r => setTimeout(r, 350));
  }
  const r = await p.evaluate(() => ({ err: document.getElementById('err').textContent, lotes: Batch.batches.size, membros: Batch.members.length, saiu: Batch.stats.out }));
  console.log(qual, 'celular=' + ph, JSON.stringify(r));
  console.log(msgs.slice(0, 15).join('\n') || 'sem erros');
  await b.close();
})();
