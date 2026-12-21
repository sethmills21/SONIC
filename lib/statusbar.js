import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP_DIR = join(homedir(), '.config', 'sonic');
const NOW_PLAYING_PATH = join(APP_DIR, 'now-playing.json');
const BAR_APP = join(APP_DIR, 'SonicBar.app');
const BAR_BIN = join(BAR_APP, 'Contents', 'MacOS', 'SonicBar');
const BAR_SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'macos', 'SonicBar.swift');

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function writeNowPlaying(state) {
  try {
    mkdirSync(APP_DIR, { recursive: true });
    writeFileSync(
      NOW_PLAYING_PATH,
      JSON.stringify({ ...state, pid: process.pid, updatedAt: new Date().toISOString() }, null, 2) + '\n',
      'utf8'
    );
  } catch {}
}

// Another running sonic may own the file; only remove our own.
export function clearNowPlaying() {
  try {
    const { pid } = JSON.parse(readFileSync(NOW_PLAYING_PATH, 'utf8'));
    if (pid === process.pid) unlinkSync(NOW_PLAYING_PATH);
  } catch {}
}

export function readNowPlaying() {
  if (!existsSync(NOW_PLAYING_PATH)) return null;
  try {
    const data = JSON.parse(readFileSync(NOW_PLAYING_PATH, 'utf8'));
    if (data.pid && !isPidAlive(data.pid)) return null;
    return data;
  } catch {
    return null;
  }
}

function buildStatusBarApp() {
  if (process.platform !== 'darwin') {
    throw new Error('Status bar badge is macOS only.');
  }
  const needsBuild =
    !existsSync(BAR_BIN) ||
    (existsSync(BAR_SRC) && statSync(BAR_SRC).mtimeMs > statSync(BAR_BIN).mtimeMs);
  if (!needsBuild) return;

  mkdirSync(join(BAR_APP, 'Contents', 'MacOS'), { recursive: true });
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>fyi.sonic.statusbar</string>
  <key>CFBundleName</key><string>SonicBar</string>
  <key>CFBundleExecutable</key><string>SonicBar</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
`;
  writeFileSync(join(BAR_APP, 'Contents', 'Info.plist'), plist, 'utf8');
  const res = spawnSync('swiftc', ['-O', BAR_SRC, '-o', BAR_BIN], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(res.stderr?.trim() || 'Could not compile SonicBar (install Xcode Command Line Tools).');
  }
}

export function isStatusBarRunning() {
  if (process.platform !== 'darwin') return false;
  return spawnSync('pgrep', ['-x', 'SonicBar'], { stdio: 'ignore' }).status === 0;
}

export function enableStatusBar() {
  buildStatusBarApp();
  if (!isStatusBarRunning()) {
    spawnSync('open', ['-g', BAR_APP], { stdio: 'ignore' });
  }
}

export function disableStatusBar() {
  if (process.platform !== 'darwin') return;
  spawnSync('pkill', ['-x', 'SonicBar'], { stdio: 'ignore' });
}

export function ensureStatusBarRunning(enabled) {
  if (!enabled || process.platform !== 'darwin') return;
  if (isStatusBarRunning()) return;
  try {
    enableStatusBar();
  } catch {}
}
