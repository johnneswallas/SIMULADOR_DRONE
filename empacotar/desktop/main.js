// Janela do simulador no PC (Electron). F11 = tela cheia.
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

function criar() {
  const win = new BrowserWindow({
    width: 1366, height: 800, backgroundColor: '#0f1418', autoHideMenuBar: true, show: false,
    title: 'Simulador de Drone', icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { contextIsolation: true, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}
app.whenReady().then(criar);
app.on('window-all-closed', () => app.quit());
