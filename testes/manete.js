// Lista suspensa pela manete: confirmar abre a lista, para baixo escolhe, confirmar aplica, voltar fecha. uso: node testes/manete.js
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage(); await p.setViewport({ width: 895, height: 393 });
  const msgs = [];
  p.on('pageerror', e => msgs.push('PAGEERROR: ' + e.message));
  await p.evaluateOnNewDocument(() => {
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad];
    window.__press = (i, on) => { pad.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 }; pad.timestamp++; };
  });
  await p.goto(require('url').pathToFileURL(require('path').join(__dirname, '..', 'index.html')).href, { timeout: 120000 });
  await p.evaluate(() => { localStorage.setItem('simdrone.phone', '1'); localStorage.setItem('simdrone.settings', JSON.stringify({ quality: 'leve', map: 'city' })); });
  await p.reload({ timeout: 120000 });
  await p.waitForFunction(() => window.__sim && !document.getElementById('load'), { timeout: 300000 });
  await p.evaluate(() => window.dispatchEvent(new Event('gamepadconnected')));
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await p.evaluate(() => { window.__f = 0; const op = Input.poll; Input.poll = function () { __f++; return op.apply(this, arguments); }; });
  const frames = async (n) => { const f0 = await p.evaluate(() => __f); await p.waitForFunction((f) => __f >= f, { timeout: 120000, polling: 100 }, f0 + n); };
  const tap = async (i) => { await p.evaluate((i) => __press(i, true), i); await frames(2);  await p.evaluate((i) => __press(i, false), i); await frames(2); };
  // abre os Ajustes e põe o foco na lista do drone
  await p.evaluate(() => __sim.showPanel('pSet'));
  await frames(2);
  await p.evaluate(() => { window.__sel = document.getElementById('sModel'); document.querySelectorAll('#pSet .setsec').forEach((x) => x.classList.toggle('on', x.contains(__sel))); MenuNav.focus(__sel); });
  const before = await p.evaluate(() => __sel.value + ' foco=' + (MenuNav._st.el && MenuNav._st.el.id) + ' leg=' + document.getElementById('padLegend').style.display);
  await tap(0);
  const aberto = await p.evaluate(() => ({ aberto: !!document.getElementById('gpPick'), itens: document.querySelectorAll('#gpPick button').length, titulo: (document.querySelector('#gpPick h4') || {}).textContent }));
  await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'manete.png') });
  await tap(13); await tap(13); await tap(0);
  const depois = await p.evaluate(() => ({ valor: __sel.value, aberto: !!document.getElementById('gpPick') }));
  await tap(0); await tap(1);
  const fechou = await p.evaluate(() => ({ valor: __sel.value, aberto: !!document.getElementById('gpPick'), menu: getComputedStyle(document.getElementById('menu')).display }));
  console.log('antes', before, JSON.stringify(aberto), 'escolheu', JSON.stringify(depois), 'voltar', JSON.stringify(fechou));
  console.log(msgs.join('\n') || 'sem erros');
  await b.close();
})();
