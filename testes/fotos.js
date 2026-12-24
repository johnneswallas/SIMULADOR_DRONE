// Várias fotos de conferência numa só abertura da página.
// uso: node fotos.js <pasta de saída> <espera inicial ms> <arquivo .json com [{ nome, js, ms }]>
//   js roda na página antes de cada foto (ex.: "__sim.cam([x,y,z],[x,y,z])"); ms = espera depois dele.
const puppeteer = require('puppeteer-core');
const fs = require('fs'), path = require('path');
(async () => {
  const [dir, wait, list] = process.argv.slice(2);
  const shots = JSON.parse(fs.readFileSync(list, 'utf8'));
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--window-size=960,540', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
  const msgs = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) msgs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', (e) => msgs.push('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(path.join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await new Promise((r) => setTimeout(r, +wait || 6000));
  await p.evaluate("__sim.start('free')");
  for (const s of shots) {
    const r = await p.evaluate(s.js);
    if (r !== undefined) console.log(s.nome + ':', typeof r === 'string' ? r : JSON.stringify(r));
    await new Promise((res) => setTimeout(res, s.ms || 4000));
    await p.screenshot({ path: path.join(dir, s.nome + '.png') });
  }
  console.log(msgs.slice(0, 30).join('\n') || 'sem mensagens');
  await b.close();
})();
