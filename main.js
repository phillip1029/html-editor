// Desktop shell: one window per document, native menus and dialogs, real file paths.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const FILTERS = [{ name: 'HTML document', extensions: ['html', 'htm'] }];
const isMac = process.platform === 'darwin';
const isHtml = (p) => /\.html?$/i.test(p);
const pending = new Map();   // webContents id -> file to open once the page is ready

const winOf = (e) => BrowserWindow.fromWebContents(e.sender);
const fileArg = (argv, cwd = process.cwd()) => {
  const arg = argv.slice(1).find((a) => isHtml(a) && fs.existsSync(path.resolve(cwd, a)));
  return arg && path.resolve(cwd, arg);
};

// `base` lets images and stylesheets with relative paths resolve while editing.
const describe = (p) => ({ path: p, name: path.basename(p), base: pathToFileURL(path.dirname(p) + path.sep).href });

async function load(p) {
  try {
    const text = await fs.promises.readFile(p, 'utf8');
    app.addRecentDocument(p);
    return { ...describe(p), text };
  } catch (err) {
    return { error: err.message };
  }
}

function createWindow(file) {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 720, minHeight: 480,
    title: 'HTML Editor', backgroundColor: '#eef0f3',
    // Linux takes the window icon from here; Windows and macOS use the icon built into the app.
    ...(process.platform === 'linux' ? { icon: path.join(__dirname, 'build', 'icon.png') } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  if (file) pending.set(win.webContents.id, file);
  win.loadFile(path.join(__dirname, 'index.html'));

  // The editor never navigates or opens app windows; web links go to the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.on('close', (e) => {
    if (win.forceClose || !win.docDirty) return;
    e.preventDefault();
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning', noLink: true,
      message: `Do you want to save changes to ${win.docName || 'this document'}?`,
      buttons: ['Save', "Don't Save", 'Cancel'], defaultId: 0, cancelId: 2,
    });
    if (choice === 0) win.webContents.send('action', 'saveAndClose');
    else if (choice === 1) { win.forceClose = true; win.close(); }
  });
  return win;
}

ipcMain.handle('ready', (e) => {
  const file = pending.get(e.sender.id);
  pending.delete(e.sender.id);
  return file ? load(file) : null;
});
ipcMain.handle('open', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e), { filters: FILTERS, properties: ['openFile'] });
  return r.canceled ? null : load(r.filePaths[0]);
});
ipcMain.handle('read', (_e, p) => (isHtml(p) ? load(p) : { error: 'Not an HTML file' }));
ipcMain.handle('saveAs', async (e, suggested) => {
  const r = await dialog.showSaveDialog(winOf(e), { defaultPath: suggested, filters: FILTERS });
  return r.canceled || !r.filePath ? null : describe(r.filePath);
});
ipcMain.handle('write', async (_e, p, text) => {   // returns an error message, or null on success
  if (!isHtml(p)) return 'The file name must end in .html or .htm';
  try {
    await fs.promises.writeFile(p, text, 'utf8');
    app.addRecentDocument(p);
    return null;
  } catch (err) {
    return err.message;
  }
});
ipcMain.handle('preview', async (_e, html) => {
  const file = path.join(os.tmpdir(), `html-editor-preview-${process.pid}.html`);
  await fs.promises.writeFile(file, html, 'utf8');
  return shell.openPath(file);
});
ipcMain.on('state', (e, state) => {
  const win = winOf(e);
  if (win) { win.docDirty = !!state.dirty; win.docName = state.name; }
});
ipcMain.on('close', (e) => {
  const win = winOf(e);
  if (win) { win.forceClose = true; win.close(); }
});

function buildMenu() {
  // Shortcuts marked registerAccelerator:false are shown in the menu but handled by the page itself.
  const act = (label, action, accelerator) => ({
    label, accelerator, registerAccelerator: false,
    click: (_item, win) => win && win.webContents.send('action', action),
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: '&File', submenu: [
      act('&New', 'new', 'CmdOrCtrl+N'),
      { label: 'New &Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow() },
      act('&Open…', 'open', 'CmdOrCtrl+O'),
      { type: 'separator' },
      act('&Save', 'save', 'CmdOrCtrl+S'),
      act('Save &As…', 'saveAs', 'CmdOrCtrl+Shift+S'),
      { type: 'separator' },
      act('&Preview in Browser', 'preview'),
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit', label: 'E&xit' },
    ] },
    { label: '&Edit', submenu: [
      act('&Undo', 'undo', 'CmdOrCtrl+Z'),
      act('&Redo', 'redo', isMac ? 'Shift+Cmd+Z' : 'Ctrl+Y'),
      { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      { role: 'pasteAndMatchStyle', label: 'Paste as Plain Text' },
      { role: 'selectAll' },
    ] },
    { label: '&View', submenu: [
      act('HTML &Source', 'source'),
      { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      { type: 'separator' },
      { role: 'togglefullscreen' }, { role: 'toggleDevTools' },
    ] },
    ...(isMac ? [{ role: 'windowMenu' }] : []),
  ]));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Launching the app again (e.g. "Open with" on another file) opens a new window here.
  app.on('second-instance', (_e, argv, cwd) => createWindow(fileArg(argv, cwd)));
  // macOS delivers files (Finder double-click, drop on the Dock icon) as events, not arguments,
  // and keeps the app running with no windows open.
  const early = [];
  app.on('open-file', (e, file) => {
    e.preventDefault();
    if (app.isReady()) createWindow(file); else early.push(file);
  });
  app.on('window-all-closed', () => { if (!isMac) app.quit(); });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  app.whenReady().then(() => {
    buildMenu();
    if (early.length) early.forEach((file) => createWindow(file));
    else createWindow(fileArg(process.argv));
  });
}
