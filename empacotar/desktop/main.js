// Janela do simulador no PC (Electron). F11 = tela cheia.
// Atualização pelo GitHub: o jogo (js/update.js) baixa os arquivos novos e grava em <dados do app>/www/<versão>;
// a janela passa a abrir de lá. Se a versão baixada não terminar de abrir duas vezes seguidas, volta para a do app.
const { app, BrowserWindow, Menu, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
// som liga sem precisar clicar (a manete também conta)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const SHELL = 2; // versão desta parte nativa (o jogo baixado pode exigir uma mínima)
const BUILTIN = path.join(__dirname, 'app');
const root = () => path.join(app.getPath('userData'), 'www');
const rd = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return ''; } };
const wr = (f, t) => { try { fs.writeFileSync(f, t); return true; } catch (e) { return false; } };
const rm = (f) => { try { fs.rmSync(f, { recursive: true, force: true }); } catch (e) { /* ignora */ } };
let active = null;
function pickActive() {
  const v = rd(path.join(root(), 'ativo.txt'));
  const d = v ? path.join(root(), v) : null;
  active = d && fs.existsSync(path.join(d, 'index.html')) ? d : null;
}
function bootGuard() {
  fs.mkdirSync(root(), { recursive: true });
  pickActive();
  if (!active) return;
  const bc = path.join(root(), 'boot.txt'), n = parseInt(rd(bc), 10) || 0;
  if (n >= 2) { rm(path.join(root(), 'ativo.txt')); rm(bc); active = null; wr(path.join(root(), 'voltou.txt'), '1'); return; }
  wr(bc, String(n + 1));
}
const safe = (p) => typeof p === 'string' && /^[A-Za-z0-9_./-]+$/.test(p) && !p.includes('..') && !p.startsWith('/');
const api = {
  shell: () => SHELL,
  active: () => (active ? path.basename(active) : ''),
  rolledBack: () => { const f = path.join(root(), 'voltou.txt'), b = fs.existsSync(f); rm(f); return b; },
  begin: () => { const t = path.join(root(), 'tmp'); rm(t); fs.mkdirSync(t, { recursive: true }); return true; },
  put: (p, text) => { if (!safe(p)) return false; const f = path.join(root(), 'tmp', p); fs.mkdirSync(path.dirname(f), { recursive: true }); return wr(f, text); },
  finish: (ver) => {
    if (!/^v[0-9]+$/.test(ver)) return false;
    const t = path.join(root(), 'tmp'), d = path.join(root(), ver);
    if (!fs.existsSync(path.join(t, 'index.html'))) return false;
    try { fs.copyFileSync(path.join(BUILTIN, 'icon.png'), path.join(t, 'icon.png')); } catch (e) { /* ignora */ }
    rm(d); fs.renameSync(t, d);
    for (const c of fs.readdirSync(root())) { const f = path.join(root(), c); if (c !== ver && fs.statSync(f).isDirectory()) rm(f); }
    wr(path.join(root(), 'boot.txt'), '0');
    const ok = wr(path.join(root(), 'ativo.txt'), ver);
    pickActive();
    return ok;
  },
  ok: () => { rm(path.join(root(), 'boot.txt')); return true; },
  reset: () => { rm(path.join(root(), 'ativo.txt')); rm(path.join(root(), 'boot.txt')); pickActive(); return true; },
};
ipcMain.on('upd', (e, fn, ...args) => { try { e.returnValue = api[fn] ? api[fn](...args) : null; } catch (err) { e.returnValue = false; } });
let win = null;
ipcMain.on('upd-reload', () => { if (win) win.loadFile(path.join(active || BUILTIN, 'index.html')); });

function criar() {
  bootGuard();
  win = new BrowserWindow({
    width: 1366, height: 800, backgroundColor: '#0f1418', autoHideMenuBar: true, show: false,
    title: 'Simulador de Drone', icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { contextIsolation: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') },
  });
  Menu.setApplicationMenu(null);
  // fotos do drone vão direto para Imagens\Simulador de Drone
  session.defaultSession.on('will-download', (e, item) => {
    const dir = path.join(app.getPath('pictures'), 'Simulador de Drone');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (err) { /* ignora */ }
    item.setSavePath(path.join(dir, item.getFilename()));
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(active || BUILTIN, 'index.html'));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}
app.whenReady().then(criar);
app.on('window-all-closed', () => app.quit());
