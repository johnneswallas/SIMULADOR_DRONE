// Janela do simulador no PC (Electron). F11 = tela cheia.
const { app, BrowserWindow, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
// som liga sem precisar clicar (a manete também conta)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function criar() {
  const win = new BrowserWindow({
    width: 1366, height: 800, backgroundColor: '#0f1418', autoHideMenuBar: true, show: false,
    title: 'Simulador de Drone', icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { contextIsolation: true, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  // fotos do drone vão direto para Imagens\Simulador de Drone
  session.defaultSession.on('will-download', (e, item) => {
    const dir = path.join(app.getPath('pictures'), 'Simulador de Drone');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (err) { /* ignora */ }
    item.setSavePath(path.join(dir, item.getFilename()));
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}
app.whenReady().then(criar);
app.on('window-all-closed', () => app.quit());
