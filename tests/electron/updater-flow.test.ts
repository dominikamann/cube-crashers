import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

/** the system's installer is done with it (macOS only; elsewhere the download is ready at once) */
const prepared = () => process.platform === 'darwin' && native.emit('update-downloaded');

/** a fake autoUpdater: events by hand, calls recorded */
class FakeUpdater extends EventEmitter {
  autoDownload = true;
  autoInstallOnAppQuit = true;
  logger: unknown = null;
  checkForUpdates = vi.fn(() => Promise.resolve());
  downloadUpdate = vi.fn(() => Promise.resolve());
  quitAndInstall = vi.fn();
}

let dir: string;
let updater: FakeUpdater;
let notices: { title: string; body: string }[];
let native: EventEmitter;

function load(version: string) {
  updater = new FakeUpdater();
  native = new EventEmitter();
  notices = [];
  class Notification {
    static isSupported = () => true;
    constructor(private o: { title: string; body: string }) {}
    show() {
      notices.push(this.o);
    }
  }
  const electron = { app: { isPackaged: true, getVersion: () => version, getPath: () => dir }, shell: { openExternal: vi.fn() }, Notification, autoUpdater: native };
  // (the modules the updater requires, put where Node looks first)
  for (const [name, exports] of [['electron', electron], ['electron-updater', { autoUpdater: updater }]] as const) {
    const id = require.resolve(name);
    require.cache[id] = { id, filename: id, loaded: true, exports } as never;
  }
  delete require.cache[require.resolve('../../electron/updater.cjs')];
  return require('../../electron/updater.cjs') as { startUpdater: (emit: (e: unknown) => void, before?: () => void) => { install(): void } };
}

beforeEach(() => {
  vi.useFakeTimers();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-updater-'));
  Object.defineProperty(process, 'resourcesPath', { value: dir, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('the updater, step by step', () => {
  it('downloads, offers the restart, and before installing says so and lets go of the network', () => {
    const { startUpdater } = load('1.6.36');
    const events: { type: string }[] = [];
    const before = vi.fn();
    const u = startUpdater(e => events.push(e as { type: string }), before);
    updater.emit('update-available', { version: '1.6.37' });
    updater.emit('download-progress', { percent: 100 });
    updater.emit('update-downloaded', { version: '1.6.37' });
    // (on macOS the restart is offered only once the system has the update ready)
    if (process.platform === 'darwin') {
      expect(events.map(e => e.type)).toEqual(['available', 'progress']);
      u.install();
      expect(before).not.toHaveBeenCalled();
    }
    prepared();
    expect(events.map(e => e.type)).toEqual(['available', 'progress', 'ready']);
    u.install();
    u.install();
    expect(before).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({ type: 'installing', version: '1.6.37' });
    if (process.platform === 'darwin') expect(notices[0].body).toContain('1.6.37');
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    vi.runOnlyPendingTimers();
    expect(updater.quitAndInstall).toHaveBeenCalledOnce();
    expect(updater.quitAndInstall).toHaveBeenCalledWith(true, true);
  });

  it('after two installs that did not take: no more download of that version, the link stays on screen', () => {
    fs.writeFileSync(path.join(dir, 'update-pending.json'), JSON.stringify({ version: '1.6.36', tries: 2 }));
    const { startUpdater } = load('1.6.34');
    const events: { type: string }[] = [];
    startUpdater(e => events.push(e as { type: string }));
    expect(updater.autoDownload).toBe(false);
    updater.emit('update-available', { version: '1.6.36' });
    expect(events.map(e => e.type)).toEqual(['manual']);
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
    expect(updater.autoInstallOnAppQuit).toBe(false);
  });

  it('a newer version than the one that would not install is fetched after all', () => {
    fs.writeFileSync(path.join(dir, 'update-pending.json'), JSON.stringify({ version: '1.6.36', tries: 2 }));
    const { startUpdater } = load('1.6.34');
    const events: { type: string }[] = [];
    startUpdater(e => events.push(e as { type: string }));
    updater.emit('update-available', { version: '1.6.37' });
    expect(updater.downloadUpdate).toHaveBeenCalledOnce();
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(events.map(e => e.type)).toEqual(['available']);
    // (and gets its own two tries: the count of the one that did not take is not carried over)
    updater.emit('update-downloaded', { version: '1.6.37' });
    prepared();
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'update-pending.json'), 'utf8'))).toEqual({ version: '1.6.37', tries: 1 });
  });

  it('one install that did not take is tried once more', () => {
    fs.writeFileSync(path.join(dir, 'update-pending.json'), JSON.stringify({ version: '1.6.36', tries: 1 }));
    const { startUpdater } = load('1.6.34');
    const events: { type: string }[] = [];
    startUpdater(e => events.push(e as { type: string }));
    expect(updater.autoDownload).toBe(true);
    updater.emit('update-available', { version: '1.6.36' });
    updater.emit('update-downloaded', { version: '1.6.36' });
    prepared();
    expect(events.map(e => e.type)).toEqual(['available', 'ready']);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'update-pending.json'), 'utf8')).tries).toBe(2);
  });

  it('one failure that is reported twice at once counts once: two more tries before the link', () => {
    const { startUpdater } = load('1.6.36');
    const events: { type: string }[] = [];
    startUpdater(e => events.push(e as { type: string }));
    updater.emit('update-available', { version: '1.6.37' });
    const fail = () => {
      updater.emit('error', new Error('Squirrel could not unpack it'));
      updater.emit('error', new Error('Squirrel could not unpack it'));
      vi.advanceTimersByTime(5000);
    };
    fail();
    fail();
    expect(events.map(e => e.type)).not.toContain('manual');
    fail();
    expect(events.map(e => e.type)).toContain('manual');
  });

  it('an install that fails while the game is about to quit offers the restart again', () => {
    const { startUpdater } = load('1.6.36');
    const events: { type: string }[] = [];
    const u = startUpdater(e => events.push(e as { type: string }));
    updater.emit('update-available', { version: '1.6.37' });
    updater.emit('update-downloaded', { version: '1.6.37' });
    prepared();
    u.install();
    updater.emit('error', new Error('could not install'));
    expect(events.at(-1)).toMatchObject({ type: 'ready', version: '1.6.37' });
    // (and the button works again)
    vi.runOnlyPendingTimers();
    u.install();
    vi.runOnlyPendingTimers();
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(2);
  });

  it('with a version waiting for the restart it does not look for another one', () => {
    const { startUpdater } = load('1.6.36');
    startUpdater(() => {});
    vi.advanceTimersByTime(3000);
    const checks = updater.checkForUpdates.mock.calls.length;
    updater.emit('update-available', { version: '1.6.37' });
    updater.emit('update-downloaded', { version: '1.6.37' });
    prepared();
    vi.advanceTimersByTime(4 * 60 * 60 * 1000);
    expect(updater.checkForUpdates.mock.calls.length).toBe(checks);
  });
});
