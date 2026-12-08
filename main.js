const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, desktopCapturer, screen, shell, clipboard, ClipboardItem, dialog, Notification, nativeImage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { autoUpdater } = require('electron-updater');

/* ------------------------------ config ------------------------------ */
const FFMPEG = require('ffmpeg-static').replace('app.asar', 'app.asar.unpacked');
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const MEDIA_EXT = ['.mp4', '.mp3', '.png'];
const UPDATE_INTERVAL = 2 * 60 * 60 * 1000;
const DEFAULT_SHORTCUTS = {
  record: 'Alt+R',
  pause: 'Alt+T',
  cancel: 'Alt+X',
  shotRegion: 'Alt+S',
  shotFull: 'Alt+A',
  shotPin: 'Alt+G',
  open: 'Alt+O',
};
const DEFAULTS = {
  outputDir: path.join(app.getPath('videos'), 'ScreenRec'),
  systemAudio: true,
  mic: false,
  micId: 'default',
  mp3: false,
  countdown: true,
  autoStart: true,
  shotBorder: true,
  theme: 'dark',
  shortcuts: DEFAULT_SHORTCUTS,
  fps: 30,
};

let settings = { ...DEFAULTS };
let mainWin = null;
let barWin = null;
let tray = null;
let recording = false;
let quitting = false;

const page = (name) => path.join(__dirname, 'src', name);
const icon = (name) => nativeImage.createFromPath(page(name));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stamp = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
};

/* ------------------------------ settings ------------------------------ */
const loadSettings = () => {
  try {
    const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    settings = { ...DEFAULTS, ...saved, shortcuts: { ...DEFAULT_SHORTCUTS, ...saved.shortcuts } };
  } catch {
    settings = { ...DEFAULTS };
  }
};

const saveSettings = (patch) => {
  settings = { ...settings, ...patch };
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  return settings;
};

const outputPath = (prefix, ext) => {
  fs.mkdirSync(settings.outputDir, { recursive: true });
  return path.join(settings.outputDir, `${prefix}_${stamp()}.${ext}`);
};

/* ------------------------------ windows ------------------------------ */
const createMainWindow = () => {
  mainWin = new BrowserWindow({
    width: 460,
    height: 720,
    minWidth: 380,
    minHeight: 560,
    title: 'ScreenRec',
    icon: icon('icon64.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  mainWin.loadFile(page('index.html'));
  mainWin.once('ready-to-show', () => !process.argv.includes('--hidden') && mainWin.show());
  mainWin.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    mainWin.hide();
  });
};

const showMain = () => {
  mainWin.show();
  mainWin.focus();
};

const createBar = () => {
  const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  barWin = new BrowserWindow({
    width: 300,
    height: 56,
    x: Math.round(workArea.x + (workArea.width - 300) / 2),
    y: workArea.y + 16,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    focusable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  barWin.setAlwaysOnTop(true, 'screen-saver');
  barWin.setContentProtection(true);
  barWin.loadFile(page('bar.html'));
  barWin.on('closed', () => {
    barWin = null;
  });
};

const selectRegion = (background, mode = 'edit') =>
  new Promise((resolve) => {
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const win = new BrowserWindow({
      ...display.bounds,
      show: false,
      frame: false,
      transparent: !background,
      backgroundColor: background ? '#000000' : '#00000000',
      resizable: false,
      movable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      enableLargerThanScreen: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setContentProtection(true);
    win.loadFile(page('region.html'));
    win.webContents.once('did-finish-load', () => win.webContents.send('region:init', { background, border: settings.shotBorder, mode }));

    ipcMain.once('region:ready', () => {
      if (win.isDestroyed()) return;
      win.show();
      win.focus();
    });

    let result = null;
    ipcMain.once('region:done', (_e, data) => {
      result = data && { display, ...data };
      win.close();
    });
    win.on('closed', () => resolve(result));
  });

/* ------------------------------ capture sources ------------------------------ */
const screenSource = async (display, fullSize = false) => {
  const thumbnailSize = fullSize
    ? { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) }
    : { width: 0, height: 0 };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
  return sources.find((s) => s.display_id === String(display.id)) || sources[0];
};

ipcMain.handle('sources:list', async () => {
  const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
  return sources
    .filter((s) => s.name && !s.name.startsWith('ScreenRec'))
    .map((s) => ({ id: s.id, name: s.name, thumbnail: s.thumbnail.toDataURL(), appIcon: s.appIcon?.toDataURL() || '' }));
});

ipcMain.handle('displays:list', () =>
  screen.getAllDisplays().map((d, i) => ({ id: d.id, label: `Màn hình ${i + 1} (${d.size.width}×${d.size.height})`, primary: d.id === screen.getPrimaryDisplay().id })),
);

/* ------------------------------ recording ------------------------------ */
const physicalSize = (display) => ({
  width: Math.round(display.size.width * display.scaleFactor),
  height: Math.round(display.size.height * display.scaleFactor),
});

ipcMain.handle('record:prepare', async (_e, { mode, sourceId, displayId }) => {
  if (mainWin.isVisible()) {
    mainWin.hide();
    await wait(250);
  }

  if (mode === 'region') {
    const picked = await selectRegion();
    if (!picked) return null;
    const source = await screenSource(picked.display);
    return { sourceId: source.id, maxSize: physicalSize(picked.display), rect: picked.rect, size: picked.display.size };
  }

  if (mode === 'window' && sourceId) return { sourceId, maxSize: { width: 3840, height: 2160 } };

  const display = screen.getAllDisplays().find((d) => d.id === displayId) || screen.getPrimaryDisplay();
  const source = await screenSource(display);
  return { sourceId: source.id, maxSize: physicalSize(display) };
});

ipcMain.on('record:state', (_e, state) => {
  recording = state.status !== 'idle';
  tray.setImage(icon(recording ? 'tray-rec.png' : 'tray.png'));
  if (recording && !barWin) createBar();
  if (!recording && barWin) barWin.close();
  if (barWin) barWin.webContents.send('bar:state', state);
});

ipcMain.on('bar:ready', () => mainWin.webContents.send('command', 'sync'));
ipcMain.on('bar:command', (_e, command) => mainWin.webContents.send('command', command));
ipcMain.on('record:cancelled', () => showMain());

const ffmpeg = (args) =>
  new Promise((resolve, reject) => {
    execFile(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], (err, _out, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve()));
  });

ipcMain.handle('record:save', async (_e, { buffer, crop, hasAudio, mimeType }) => {
  showMain();
  const temp = path.join(app.getPath('temp'), `screenrec_${Date.now()}.rec`);
  fs.writeFileSync(temp, Buffer.from(buffer));

  const filters = [crop && `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y}`, 'scale=trunc(iw/2)*2:trunc(ih/2)*2'].filter(Boolean).join(',');
  const mp4 = outputPath('video', 'mp4');
  const files = [mp4];

  try {
    const copyVideo = !crop && /avc1|h264/.test(mimeType);
    const video = copyVideo
      ? ['-c:v', 'copy']
      : ['-vf', filters, '-r', String(settings.fps), '-c:v', 'libx264', '-preset', 'superfast', '-crf', '23', '-pix_fmt', 'yuv420p'];
    const audio = /mp4a/.test(mimeType) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k'];
    await ffmpeg(['-i', temp, ...video, ...audio, '-movflags', '+faststart', mp4]);
    if (settings.mp3 && hasAudio) {
      const mp3 = mp4.replace(/\.mp4$/, '.mp3');
      await ffmpeg(['-i', temp, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', mp3]);
      files.push(mp3);
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }

  new Notification({ title: 'Đã lưu video', body: path.basename(mp4), icon: icon('icon64.png') }).show();
  return files;
});

/* ------------------------------ screenshot ------------------------------ */
/* ------------------------------ pin ------------------------------ */
const pinImage = (image, display, rect) => {
  const win = new BrowserWindow({
    x: Math.round(display.bounds.x + rect.x),
    y: Math.round(display.bounds.y + rect.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'ScreenRec – Ảnh ghim',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.loadFile(page('pin.html'));
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('pin:init', image);
    win.show();
  });
};

ipcMain.on('pin:move', (e, { x, y }) => BrowserWindow.fromWebContents(e.sender)?.setPosition(Math.round(x), Math.round(y)));
ipcMain.on('pin:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());

/* ------------------------------ screenshot ------------------------------ */
const screenshot = async (mode) => {
  const wasVisible = mainWin.isVisible();
  if (wasVisible) {
    mainWin.hide();
    await wait(250);
  }

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  let image = (await screenSource(display, true)).thumbnail;

  if (mode === 'region' || mode === 'pin') {
    const { width, height } = image.getSize();
    const picked = await selectRegion({ bitmap: image.toBitmap(), width, height }, mode === 'pin' ? 'pin' : 'edit');
    if (!picked) {
      if (wasVisible) showMain();
      return null;
    }
    if (mode === 'pin') {
      pinImage(picked.image, display, picked.rect);
      return null;
    }
    image = nativeImage.createFromDataURL(picked.image);
  }

  const file = outputPath('anh', 'png');
  const png = image.toPNG();
  fs.writeFileSync(file, png);
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  new Notification({ title: 'Đã chụp ảnh', body: 'Ảnh đã được lưu và copy vào clipboard.', icon: icon('icon64.png') }).show();

  if (wasVisible) showMain();
  mainWin.webContents.send('history:changed');
  return file;
};

ipcMain.handle('shot:take', (_e, mode) => screenshot(mode));

/* ------------------------------ history & files ------------------------------ */
ipcMain.handle('history:list', () => {
  if (!fs.existsSync(settings.outputDir)) return [];
  return fs
    .readdirSync(settings.outputDir)
    .filter((name) => MEDIA_EXT.includes(path.extname(name).toLowerCase()))
    .map((name) => {
      const file = path.join(settings.outputDir, name);
      const { size, mtimeMs } = fs.statSync(file);
      return { name, file, size, mtime: mtimeMs, type: path.extname(name).slice(1).toLowerCase() };
    })
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 50);
});

ipcMain.handle('file:open', (_e, file) => shell.openPath(file));
ipcMain.handle('file:reveal', (_e, file) => shell.showItemInFolder(file));
ipcMain.handle('file:trash', (_e, file) => shell.trashItem(file));
ipcMain.handle('folder:open', () => {
  fs.mkdirSync(settings.outputDir, { recursive: true });
  return shell.openPath(settings.outputDir);
});

ipcMain.handle('folder:choose', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { defaultPath: settings.outputDir, properties: ['openDirectory', 'createDirectory'] });
  return canceled ? settings : saveSettings({ outputDir: filePaths[0] });
});

ipcMain.handle('settings:get', () => settings);
const applyAutoStart = () => {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.autoStart, args: ['--hidden'] });
};

ipcMain.handle('settings:set', (_e, patch) => {
  if (patch.theme) nativeTheme.themeSource = patch.theme;
  saveSettings(patch);
  if ('autoStart' in patch) applyAutoStart();
  return settings;
});

/* ------------------------------ tray & shortcuts ------------------------------ */
const SHORTCUT_ACTIONS = {
  record: () => mainWin.webContents.send('command', 'toggle'),
  pause: () => mainWin.webContents.send('command', 'pause'),
  cancel: () => mainWin.webContents.send('command', 'cancel'),
  shotRegion: () => screenshot('region'),
  shotFull: () => screenshot('full'),
  shotPin: () => screenshot('pin'),
  open: showMain,
};

const trayItem = (label, id) => ({ label, click: SHORTCUT_ACTIONS[id], accelerator: settings.shortcuts[id] || undefined, registerAccelerator: false });

const buildTrayMenu = () =>
  tray.setContextMenu(
    Menu.buildFromTemplate([
      trayItem('Mở ScreenRec', 'open'),
      trayItem('Quay / Dừng quay', 'record'),
      trayItem('Chụp vùng', 'shotRegion'),
      trayItem('Chụp toàn màn hình', 'shotFull'),
      trayItem('Ghim ảnh so sánh', 'shotPin'),
      { type: 'separator' },
      { label: 'Mở thư mục lưu', click: () => shell.openPath(settings.outputDir) },
      { label: 'Thoát', click: () => app.quit() },
    ]),
  );

const createTray = () => {
  tray = new Tray(icon('tray.png'));
  tray.setToolTip('ScreenRec');
  buildTrayMenu();
  tray.on('click', showMain);
};

let failedShortcuts = [];

const registerShortcuts = () => {
  globalShortcut.unregisterAll();
  failedShortcuts = Object.entries(settings.shortcuts)
    .filter(([id, key]) => {
      if (!key) return false;
      try {
        return !globalShortcut.register(key, SHORTCUT_ACTIONS[id]);
      } catch {
        return true;
      }
    })
    .map(([id]) => id);
  return failedShortcuts;
};

ipcMain.handle('shortcuts:set', (_e, shortcuts) => {
  saveSettings({ shortcuts: { ...DEFAULT_SHORTCUTS, ...shortcuts } });
  buildTrayMenu();
  return { settings, failed: registerShortcuts() };
});

ipcMain.handle('shortcuts:defaults', () => DEFAULT_SHORTCUTS);
ipcMain.on('shortcuts:suspend', () => globalShortcut.unregisterAll());
ipcMain.on('shortcuts:resume', () => registerShortcuts());
ipcMain.handle('shortcuts:failed', () => failedShortcuts);

/* ------------------------------ auto update ------------------------------ */
const isInstalled = () => fs.readdirSync(path.dirname(app.getPath('exe'))).some((name) => /^Uninstall /i.test(name));

const checkUpdates = () => {
  if (!app.isPackaged || !isInstalled()) return;
  autoUpdater.on('update-downloaded', async ({ version }) => {
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'ScreenRec',
      message: `Đã có phiên bản mới ${version}`,
      detail: 'Khởi động lại ScreenRec để cập nhật ngay? Nếu chọn "Để sau", bản mới sẽ được cài khi chị thoát app.',
      buttons: ['Cập nhật ngay', 'Để sau'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), UPDATE_INTERVAL);
};

/* ------------------------------ app ------------------------------ */
if (!app.requestSingleInstanceLock()) app.quit();

app.on('second-instance', () => mainWin && showMain());
app.on('before-quit', () => {
  quitting = true;
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault());

app.whenReady().then(() => {
  app.setAppUserModelId('com.hoatran.screenrec');
  loadSettings();
  nativeTheme.themeSource = settings.theme;
  applyAutoStart();

  createMainWindow();
  createTray();
  registerShortcuts();
  checkUpdates();
});
