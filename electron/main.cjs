const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

let httpServer = null;
let mainWindow = null;

async function createWindow() {
  const dataDir = path.join(app.getPath('userData'), 'data');
  const clientDist = path.join(__dirname, '..', 'client', 'dist');

  process.env.HV_EMBEDDED = '1';
  process.env.HV_APP_VERSION = app.getVersion();
  process.env.HV_DATA_DIR = dataDir;
  process.env.HV_CLIENT_DIST = clientDist;

  const { startServer } = require(path.join(__dirname, '..', 'server', 'dist', 'index.js'));
  let started;
  try {
    started = await startServer(3001, '0.0.0.0');
  } catch {
    started = await startServer(0, '0.0.0.0');
  }
  httpServer = started.server;
  const activePort = started.port;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Hausverwaltung',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(`http://localhost:${activePort}`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://localhost:${activePort}`) || url.startsWith(`http://127.0.0.1:${activePort}`)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1000,
          height: 750,
          autoHideMenuBar: true,
          title: 'Dokumentvorschau – Hausverwaltung',
        },
      };
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('Startfehler', `Die Hausverwaltung konnte nicht gestartet werden:\n${err?.message || err}`);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
  app.quit();
});
