// Automatic updates from the GitHub releases of this project.
// The new version downloads in the background and installs on the next restart (Windows: silently, into the
// same folder; macOS: the app is signed and notarized). Whatever goes wrong is tried again before the player is
// bothered: a failed download starts afresh, an install that did not take is tried once more. Only then does
// the player get a link straight to the right file. What happens is written to updater.log in the app's data
// folder, so a failed update can be looked into.
const fs = require('fs');
const path = require('path');
const { app, shell, Notification } = require('electron');

const REPO = 'https://github.com/dominikamann/cube-crashers';
const RELEASES_URL = `${REPO}/releases/latest`;
// look for a new version every three hours while the game is open
const CHECK_EVERY_MS = 3 * 60 * 60 * 1000;
// after a failure: look again this soon, this many times, before the player gets the download link
const RETRY_MS = 30 * 1000;
const RETRIES = 2;
// how long the game says it installs before it quits for it
const INSTALL_NOTICE_MS = 1500;
// an install that did not take is tried this many times in all
const INSTALL_TRIES = 2;
// the notice macOS shows while the new version is put in place (the game window is gone by then)
const NOTICE_TITLE = 'Cube Crashers is updating';
// the log is kept short: past this size it starts again
const LOG_MAX_BYTES = 200 * 1024;

const dataFile = name => path.join(app.getPath('userData'), name);

/** one line in updater.log, with the time and the version that is running */
function log(line) {
  try {
    const file = dataFile('updater.log');
    if (fs.existsSync(file) && fs.statSync(file).size > LOG_MAX_BYTES) fs.writeFileSync(file, '');
    fs.appendFileSync(file, `${new Date().toISOString()} [${app.getVersion()}] ${line}\n`);
  } catch {
    // (no log is no reason to stop the game)
  }
}

/** a.b.c against x.y.z: below 0, 0 or above 0 */
function compareVersions(a, b) {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0), pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

/** the file of release `version` for this computer, as the release names it (see artifactName in electron-builder.yml) */
function assetFor(version, platform, arch) {
  if (platform === 'win32') return `CubeCrashers-${version}-win-x64.exe`;
  if (platform === 'darwin') return `CubeCrashers-${version}-mac-${arch === 'arm64' ? 'arm64' : 'x64'}.dmg`;
  return null;
}

/** where to get release `version` by hand: the file itself, or the release page where there is none for this system */
function downloadUrl(version, platform, arch) {
  const file = version ? assetFor(version, platform, arch) : null;
  return file ? `${REPO}/releases/download/v${version}/${file}` : RELEASES_URL;
}

/** the update that was installed on the last restart, and how often that was tried (null: none) */
function readPending() {
  try {
    return JSON.parse(fs.readFileSync(dataFile('update-pending.json'), 'utf8'));
  } catch {
    return null;
  }
}
function writePending(p) {
  try {
    if (p) fs.writeFileSync(dataFile('update-pending.json'), JSON.stringify(p));
    else fs.rmSync(dataFile('update-pending.json'), { force: true });
  } catch {
    // (it only helps to notice an install that did not take)
  }
}

/** the folder the updater downloads into (see updaterCacheDirName in app-update.yml): emptied after a failure */
function clearDownloads() {
  try {
    const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    const name = /updaterCacheDirName:\s*(\S+)/.exec(yml)?.[1];
    if (!name) return;
    const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local') : process.platform === 'darwin' ? path.join(app.getPath('home'), 'Library', 'Caches') : app.getPath('cache');
    fs.rmSync(path.join(base, name, 'pending'), { recursive: true, force: true });
    log('cleared the downloads');
  } catch (err) {
    log(`could not clear the downloads: ${err.message}`);
  }
}

/**
 * `emit`: what the game window is told. `beforeInstall`: called right before the game quits to install, to let
 * go of everything that could keep it alive (the LAN, discovery, the voice chat).
 */
function startUpdater(emit, beforeInstall = () => {}) {
  if (!app.isPackaged) return { install() {}, openDownload() {} };
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: m => log(`info ${m}`), warn: m => log(`warn ${m}`), error: m => log(`error ${m}`), debug: () => {} };
  const current = app.getVersion();
  let available = null;
  // a version that is downloaded and waits for the restart: a later failed check does not take that back
  let ready = null;
  // the restart for the install has begun
  let installing = false;
  let failures = 0;
  let lastPct = -1;

  // the last restart was to install an update: did it take?
  const pending = readPending();
  let installTries = 0;
  if (pending && compareVersions(current, pending.version) >= 0) {
    log(`updated to ${current}`);
    writePending(null);
  } else if (pending) {
    installTries = pending.tries || 1;
    log(`the install of ${pending.version} did not take (tried ${installTries} time${installTries > 1 ? 's' : ''})`);
    clearDownloads();
  }
  // installed twice and still the old version: that version is not downloaded again (its progress would cover
  // the link to it); a newer one is
  const gaveUp = !!pending && installTries >= INSTALL_TRIES;
  if (gaveUp) autoUpdater.autoDownload = false;
  const manual = () => {
    const version = available || pending?.version;
    if (!version) return;
    log(`offering the download of ${version}`);
    emit({ type: 'manual', version, current });
  };

  autoUpdater.on('update-available', info => {
    available = info.version;
    log(`available ${info.version}`);
    // (installed twice and still the old version: no third try, the player installs it by hand)
    if (gaveUp && info.version === pending.version) {
      autoUpdater.autoInstallOnAppQuit = false;
      return manual();
    }
    // (a newer version than the one that would not install: fetched after all)
    if (!autoUpdater.autoDownload) {
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.downloadUpdate().catch(() => {});
    }
    emit({ type: 'available', version: info.version, current });
  });
  autoUpdater.on('update-not-available', () => {
    log('up to date');
    failures = 0;
  });
  autoUpdater.on('download-progress', p => {
    const pct = Math.round(p.percent);
    if (Math.floor(pct / 25) !== Math.floor(lastPct / 25)) log(`downloading ${pct}%`);
    lastPct = pct;
    emit({ type: 'progress', percent: pct, current });
  });
  // macOS: the download is handed to the system's installer, which unpacks and checks it before it can install
  // it (that can take a while on a busy computer); only then is the version ready, and the restart offered
  const native = process.platform === 'darwin' ? require('electron').autoUpdater : null;
  // (it always answers after electron-updater has said the download is done: so every download waits for its answer)
  let handedOver = null;
  native?.on('update-downloaded', () => {
    if (handedOver) readyFor(handedOver);
  });
  function readyFor(info) {
    handedOver = null;
    ready = info.version;
    failures = 0;
    log(`downloaded ${info.version}, installs on restart`);
    // (written now: also a restart without the button installs it, see autoInstallOnAppQuit; the tries count for
    // this version, a newer one than the one that did not take starts again at one)
    writePending({ version: info.version, tries: pending && info.version === pending.version ? installTries + 1 : 1 });
    emit({ type: 'ready', version: info.version, current });
  }
  autoUpdater.on('update-downloaded', info => {
    if (gaveUp && info.version === pending.version) return;
    if (native) {
      handedOver = info;
      log(`downloaded ${info.version}, macOS prepares it`);
      return;
    }
    readyFor(info);
  });
  // (on macOS one failure of the system's installer comes twice, at once: it counts once)
  let lastError = { text: '', at: 0 };
  autoUpdater.on('error', err => {
    const text = err && err.message ? err.message.split('\n')[0] : String(err);
    if (text === lastError.text && Date.now() - lastError.at < 2000) return;
    lastError = { text, at: Date.now() };
    log(`failed: ${text}`);
    // (the install itself failed while the game was about to quit: the restart is offered again)
    if (installing) {
      installing = false;
      emit({ type: 'ready', version: ready, current });
      return;
    }
    if (ready) return;
    failures++;
    // a broken or half download is thrown away and fetched again; only after a few tries does the player hear of it
    clearDownloads();
    if (failures <= RETRIES) {
      log(`trying again in ${RETRY_MS / 1000} s (${failures} of ${RETRIES})`);
      setTimeout(check, RETRY_MS);
      return;
    }
    manual();
  });

  function check() {
    autoUpdater.checkForUpdates().catch(() => {});
  }
  setTimeout(check, 3000);
  setInterval(() => {
    // (a version that waits for the restart is installed first; anything newer is found on the next start)
    if (ready) return;
    failures = 0;
    check();
  }, CHECK_EVERY_MS);

  return {
    install: () => {
      // (once: a second click while it quits does nothing)
      if (!ready || installing) return;
      installing = true;
      log(`restart to install ${ready}`);
      // macOS checks the new app and puts it in place only once the game is gone, which can take a minute on a
      // busy computer; a game started again meanwhile makes it give up. So: say so where it can still be read
      // once the window is gone, and let go of everything at once (quitAndInstall closes the windows itself)
      if (process.platform === 'darwin' && Notification.isSupported()) {
        try {
          new Notification({ title: NOTICE_TITLE, body: `Version ${ready} is being installed. The game starts again by itself in a moment, please do not open it meanwhile.`, silent: true }).show();
        } catch {
          // (no notice is no reason not to install)
        }
      }
      try {
        beforeInstall();
      } catch (err) {
        log(`before the install: ${err.message}`);
      }
      // (the game says so too, a moment before it goes)
      emit({ type: 'installing', version: ready, current });
      // Windows: the installer runs without asking (into the folder the game is in) and starts the game after
      setTimeout(() => autoUpdater.quitAndInstall(true, true), INSTALL_NOTICE_MS);
    },
    openDownload: () => {
      const url = downloadUrl(available || pending?.version, process.platform, process.arch);
      log(`opening ${url}`);
      shell.openExternal(url);
    },
  };
}

module.exports = { startUpdater, compareVersions, assetFor, downloadUrl };
