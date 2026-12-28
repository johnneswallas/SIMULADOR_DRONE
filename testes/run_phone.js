// uso: node run.js <saida.png> <ms de espera> <js para rodar na página antes da foto> [js depois]
const puppeteer = require('puppeteer-core');
(async () => {
  const [out, wait, js, js2] = process.argv.slice(2);
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new',
    args: ['--window-size=895,393', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 895, height: 393 });
  const msgs = [];
  p.on('console', m => { if (['error', 'warning', 'log'].includes(m.type())) msgs.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => msgs.push('PAGEERROR: ' + e.message));
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 }); // espera a tela de carregamento
  if (js) { const r = await p.evaluate(js); if (r !== undefined) console.log('R1:', typeof r === 'string' ? r : JSON.stringify(r)); }
  await new Promise(r => setTimeout(r, +wait || 3000));
  if (js2) { const r = await p.evaluate(js2); if (r !== undefined) console.log('R2:', typeof r === 'string' ? r : JSON.stringify(r)); }
  await p.screenshot({ path: out });
  console.log(msgs.slice(0, 30).join('\n') || 'sem mensagens');
  await b.close();
})();
