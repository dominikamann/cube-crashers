// Electron main process: the game window, run logs, and the built-in LAN server.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const EXTERNAL_LINKS = [
  'https://www.amannlabs.eu',
  'mailto:hello@amannlabs.eu',
  'https://github.com/sponsors/dominikamann',
  // the legal pages and the security policy in the credits (LEGAL_LINKS in src/ui/screens.ts)
  'https://cubecrashers.amannlabs.eu/',
  'https://cubecrashers.amannlabs.eu/privacy-game.html',
  'https://amannlabs.eu/impressum.html',
  'https://github.com/dominikamann/cube-crashers/blob/main/SECURITY.md',
];
const lan = require('./lan.cjs');
const { startUpdater } = require('./updater.cjs');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#9fd8ef',
    title: 'Cube Crashers',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // a LAN host keeps the game running for everyone even when its window is minimised
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);

  // minimised or hidden: the game goes on (a LAN host keeps hosting) but stays silent
  for (const event of ['minimize', 'hide']) win.on(event, () => win.webContents.setAudioMuted(true));
  for (const event of ['restore', 'show']) win.on(event, () => win.webContents.setAudioMuted(false));

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  // the window only ever shows the game: no navigation, no pop-ups (e.g. a file dropped on the window);
  // the credits links open in the system browser (or the mail program)
  win.webContents.on('will-navigate', e => e.preventDefault());
  // the microphone (voice chat) only for the game's own page and only as audio: no camera, no other page. Other
  // requests (the pointer capture of first person, full screen) are granted as before
  const ownPage = url => typeof url === 'string' && (url.startsWith('file://') || (!!devUrl && url.startsWith(devUrl)));
  win.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (permission !== 'media') return callback(true);
    const types = details?.mediaTypes ?? [];
    callback(ownPage(details?.requestingUrl ?? contents.getURL()) && types.length > 0 && types.every(t => t === 'audio'));
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (EXTERNAL_LINKS.includes(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => {
    stopLan();
    win = null;
  });
}

/** IPC only from our own game window */
function fromGame(event) {
  return win && event.sender === win.webContents;
}

// run logs stay on this machine, in the app's user data folder
const RUN_LOGS_KEPT = 100;
ipcMain.handle('save-run-log', (event, json) => {
  if (!fromGame(event) || typeof json !== 'string' || json.length > 1_000_000) return;
  JSON.parse(json);
  const dir = path.join(app.getPath('userData'), 'runs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `run-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), json);
  // only the newest ones are kept: the folder never grows past a few hundred kilobytes
  const runs = fs.readdirSync(dir).filter(f => /^run-.*\.json$/.test(f)).sort();
  for (const old of runs.slice(0, Math.max(0, runs.length - RUN_LOGS_KEPT))) fs.rmSync(path.join(dir, old), { force: true });
});

// ---------- LAN ----------

let hosting = null;
let beacon = null;
let client = null;
let discovery = null;
let info = { players: 1, open: true };

const emit = event => win?.webContents.send('lan:event', event);

function stopLan() {
  beacon?.stop();
  hosting?.stop();
  client?.close();
  beacon = hosting = client = null;
}

ipcMain.handle('lan:host', async (event, name) => {
  if (!fromGame(event)) return;
  stopLan();
  info = { players: 1, open: true };
  // callbacks of an older server must not reach a newer session
  let self = null;
  self = await lan.startHost({
    port: lan.GAME_PORT,
    onMessage: (from, data) => hosting === self && emit({ type: 'message', from, data }),
    onPeer: (peer, joined) => hosting === self && emit({ type: 'peer', peer, joined }),
  });
  hosting = self;
  const shown = String(name || 'Cube Crashers').slice(0, 16);
  beacon = lan.startBeacon({ info: () => ({ name: shown, players: info.players, open: info.open, gamePort: self.port }) });
});

/** host or host:port (name, IPv4 or [IPv6]), as long as the online list allows */
const ADDRESS = /^[A-Za-z0-9.:[\]-]{1,260}$/;

ipcMain.handle('lan:join', async (event, address) => {
  if (!fromGame(event) || typeof address !== 'string' || !ADDRESS.test(address)) throw new Error('bad address');
  stopLan();
  let self = null;
  self = await lan.connect(address, {
    onMessage: (from, data) => client === self && emit({ type: 'message', from, data }),
    onClose: () => {
      if (client !== self) return;
      client = null;
      emit({ type: 'closed' });
    },
  });
  client = self;
});

ipcMain.on('lan:send', (event, to, data) => {
  if (!fromGame(event) || typeof data !== 'string') return;
  if (hosting) hosting.send(to, data);
  else client?.send(data);
});

ipcMain.on('lan:kick', (event, peer) => {
  if (fromGame(event) && Number.isInteger(peer)) hosting?.kick(peer);
});

ipcMain.on('lan:info', (event, next) => {
  if (!fromGame(event) || typeof next !== 'object' || next === null) return;
  info = { players: Math.min(10, Math.max(1, Number(next.players) || 1)), open: next.open !== false };
});

ipcMain.handle('lan:discover', event => {
  if (!fromGame(event)) return;
  discovery?.stop();
  discovery = lan.startDiscovery({ onGames: games => emit({ type: 'games', games }) });
});

// ---------- online server list ----------

// the shared list lives on GitHub, so a new server needs no new release of the game
// (asked for with the time in the address: GitHub hands out a copy up to five minutes old otherwise)
const SERVER_LIST_URL = 'https://raw.githubusercontent.com/dominikamann/cube-crashers/main/servers.json';

ipcMain.handle('lan:serverList', async event => {
  if (!fromGame(event)) return null;
  try {
    const res = await fetch(`${SERVER_LIST_URL}?t=${Date.now()}`, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length < 200_000 ? JSON.parse(text) : null;
  } catch {
    return null;
  }
});

ipcMain.handle('lan:probe', (event, address) => {
  if (!fromGame(event) || typeof address !== 'string' || !ADDRESS.test(address)) return null;
  return lan.probe(address);
});

ipcMain.handle('lan:stopDiscovery', event => {
  if (!fromGame(event)) return;
  discovery?.stop();
  discovery = null;
});

ipcMain.handle('lan:close', event => {
  if (fromGame(event)) stopLan();
});

// ---------- updates ----------

let updater = null;
let lastUpdate = null;
ipcMain.handle('update:state', event => (fromGame(event) ? lastUpdate : null));
ipcMain.on('update:install', event => fromGame(event) && updater?.install());
ipcMain.on('update:download', event => fromGame(event) && updater?.openDownload());

/**
 * macOS: an app started from the disk image or the Downloads folder runs from a read-only copy and can never
 * update itself. Offered once at the start: move it into Applications (it starts again from there).
 */
function offerApplicationsFolder() {
  if (!app.isPackaged || process.platform !== 'darwin' || app.isInApplicationsFolder()) return false;
  const choice = dialog.showMessageBoxSync({
    type: 'question',
    buttons: ['Move to Applications', 'Not now'],
    defaultId: 0,
    cancelId: 1,
    message: 'Move Cube Crashers to the Applications folder?',
    detail: 'From where it is now, the game cannot update itself. In the Applications folder it keeps itself up to date.',
  });
  if (choice !== 0) return false;
  try {
    return app.moveToApplicationsFolder();
  } catch (err) {
    dialog.showMessageBoxSync({ type: 'warning', message: 'The game could not be moved.', detail: `Drag Cube Crashers into the Applications folder yourself. (${err.message})` });
    return false;
  }
}

app.whenReady().then(() => {
  // (moved: the game starts again from Applications)
  if (offerApplicationsFolder()) return;
  createWindow();
  updater = startUpdater(
    e => {
      lastUpdate = e;
      win?.webContents.send('update:event', e);
    },
    // (quitting to install: nothing may keep the game alive, see updater.cjs)
    () => {
      stopLan();
      discovery?.stop();
      discovery = null;
    },
  );
});
app.on('window-all-closed', () => {
  stopLan();
  discovery?.stop();
  app.quit();
});
