// Electron main process. Owns the app window, the menu, and file paths.
// This file must stay thin — it should never contain chemistry logic.
//
// The page (src/) cannot reach the disk itself. Saving the notebook, logging
// combinations the lab has no rule for (CLAUDE.md §6.3) and exporting the
// notebook and saving a student's "This looks wrong" report all go through the
// five-function bridge in preload.cjs, answered by
// main/ipc.js. main/validate.js checks everything the page sends, and
// main/storage.js does the actual writing.

import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { registerBridge } from './main/ipc.js';
import { installMenu } from './main/menu.js';
import { ABOUT } from './main/about.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(__dirname, 'src', 'index.html');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    icon: path.join(__dirname, 'src', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // The strongest lock Electron offers: the page runs in an OS-level
      // sandbox. This is why the preload is CommonJS (preload.cjs) - a
      // sandboxed preload cannot use ES-module imports.
      sandbox: true,
    },
  });

  // The app is one page that never leaves itself. Anything that tries to
  // navigate away or open a new window - a stray link, a bug - is refused,
  // so the bridge is only ever reachable from ChemLab's own page.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadFile(indexPath);
}

/**
 * Every chemical id and reaction id, for checking what the page sends
 * (main/validate.js). Read once the window is already opening (stage
 * 2.8.2): a megabyte of JSON parsed before the window was created used to
 * hold up the whole start. Synchronous, so the ids are ready before the
 * page can send its first message.
 */
function readKnownIds(file) {
  const records = JSON.parse(readFileSync(path.join(__dirname, 'src', 'data', file), 'utf8'));
  return new Set(records.map((record) => record.id));
}

app.whenReady().then(() => {
  // The window first, so its page starts loading at once.
  createWindow();

  registerBridge({
    ipcMain,
    dialog,
    getDataFolder: () => app.getPath('userData'),
    getDocumentsFolder: () => app.getPath('documents'),
    getWindow: () => mainWindow,
    indexUrl: pathToFileURL(indexPath).href,
    knownChemicalIds: readKnownIds('chemicals.json'),
    knownReactionIds: readKnownIds('reactions.json'),
    getAppVersion: () => app.getVersion(),
  });
  // What Help > About shows (main/about.js; the version is the installer's).
  app.setAboutPanelOptions({
    applicationName: ABOUT.name,
    applicationVersion: app.getVersion(),
    copyright: ABOUT.copyright,
    credits: ABOUT.credits,
  });
  installMenu({ getDataFolder: () => app.getPath('userData') });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
