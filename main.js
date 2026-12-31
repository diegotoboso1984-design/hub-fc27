'use strict';
/* Hub FC 27 — proceso principal de la app de escritorio.
   La diferencia con la versión HTML: los gráficos viven en DISCO (carpeta de
   datos de la app), no en la memoria de una pestaña. En memoria solo está el
   índice (qué IDs existen, su rango y su extensión). Las vistas piden cada
   imagen por el protocolo hubgfx:// y Chromium la lee de su archivo solo
   cuando la pinta. */
const { app, BrowserWindow, Menu, ipcMain, dialog, protocol, net, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { UPDATE_OWNER, UPDATE_REPO } = require('./update-config');
/* electron-updater es opcional en tiempo de carga: si el módulo no estuviera
   (p. ej. ejecutando el código suelto sin empaquetar), la app sigue abriendo
   y solo se queda sin auto-actualización. */
let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (_) { autoUpdater = null; }

app.setName('Hub FC 27');
if (process.platform === 'win32') app.setAppUserModelId('com.diego.hubfc27');

protocol.registerSchemesAsPrivileged([
  { scheme: 'hubgfx', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

/* ---------- Caché de gráficos en disco ---------- */
const KIND_DIR = { face: 'faces', crest: 'crests', logo: 'logos', customFace: 'custom-faces', customCrest: 'custom-crests' };
const HOST_KIND = { face: 'face', crest: 'crest', logo: 'logo', customface: 'customFace', customcrest: 'customCrest' };
const cacheRoot = () => path.join(app.getPath('userData'), 'cache-graficos');
const indexPath = () => path.join(cacheRoot(), 'index.json');
const namesPath = () => path.join(app.getPath('userData'), 'ligas-nombres.json');
let gfxIndex = { face: {}, crest: {}, logo: {}, customFace: {}, customCrest: {} };
let leagueNames = {};

function ensureCacheDirs() {
  for (const dir of Object.values(KIND_DIR)) fs.mkdirSync(path.join(cacheRoot(), dir), { recursive: true });
}
function saveIndex() {
  try {
    ensureCacheDirs();
    const tmp = indexPath() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(gfxIndex));
    fs.renameSync(tmp, indexPath());
  } catch (_) { /* la caché sigue en memoria esta sesión */ }
}
function loadIndex() {
  try {
    const raw = JSON.parse(fs.readFileSync(indexPath(), 'utf8'));
    for (const k of Object.keys(gfxIndex)) if (raw && typeof raw[k] === 'object' && raw[k]) gfxIndex[k] = raw[k];
  } catch (_) { /* sin índice previo: se empieza vacío */ }
}
function loadNames() {
  try { leagueNames = JSON.parse(fs.readFileSync(namesPath(), 'utf8')) || {}; } catch (_) { leagueNames = {}; }
}
/* ---------- Ajustes de la app (interfaz, versiones de prueba, novedades) ---------- */
const settingsPath = () => path.join(app.getPath('userData'), 'ajustes.json');
let appSettings = {};
function loadSettingsFile() {
  try { const s = JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); appSettings = (s && typeof s === 'object') ? s : {}; } catch (_) { appSettings = {}; }
}
function saveSettingsFile() {
  try { fs.writeFileSync(settingsPath(), JSON.stringify(appSettings, null, 1)); } catch (_) {}
}
function applyPrereleaseSetting() {
  /* «Recibir versiones de prueba»: si Diego lo activa, el comprobador tiene
     en cuenta las pre-releases de GitHub; si no, solo las oficiales. */
  if (autoUpdater) { try { autoUpdater.allowPrerelease = !!appSettings.testVersions; } catch (_) {} }
}
function saveNames() {
  try { fs.writeFileSync(namesPath(), JSON.stringify(leagueNames, null, 1)); } catch (_) {}
}
function gfxFile(kind, id, ext) { return path.join(cacheRoot(), KIND_DIR[kind], String(id) + '.' + ext); }
function gfxUrl(kind, id) {
  const host = Object.keys(HOST_KIND).find(h => HOST_KIND[h] === kind);
  return 'hubgfx://' + host + '/' + id;
}
/* Misma regla de rangos que el Hub: 0 = versión normal, 1 = variante «dark»,
   2 = «light», 3 = otra variante. Una de rango mayor nunca pisa a una de rango
   menor; una variante SÍ se guarda cuando es lo único que hay de ese ID. */
function cachePut(kind, id, rank, bytes, ext) {
  id = String(id); rank = Math.max(0, Math.min(3, rank | 0)); ext = String(ext || 'png').toLowerCase();
  const cur = gfxIndex[kind][id];
  if (cur && rank > (cur.rank || 0)) return { applied: false, url: gfxUrl(kind, id) };
  ensureCacheDirs();
  if (cur && cur.ext !== ext) { try { fs.unlinkSync(gfxFile(kind, id, cur.ext)); } catch (_) {} }
  fs.writeFileSync(gfxFile(kind, id, ext), Buffer.from(bytes));
  gfxIndex[kind][id] = { rank, ext };
  saveIndex();
  return { applied: true, url: gfxUrl(kind, id) };
}
function cachePutCustom(kind, id, bytes, ext) {
  id = String(id); ext = String(ext || 'png').toLowerCase();
  const cur = gfxIndex[kind][id];
  ensureCacheDirs();
  if (cur && cur.ext !== ext) { try { fs.unlinkSync(gfxFile(kind, id, cur.ext)); } catch (_) {} }
  fs.writeFileSync(gfxFile(kind, id, ext), Buffer.from(bytes));
  gfxIndex[kind][id] = { ext };
  saveIndex();
  return { applied: true, url: gfxUrl(kind, id) };
}
function cacheClear() {
  for (const kind of Object.keys(KIND_DIR)) {
    const dir = path.join(cacheRoot(), KIND_DIR[kind]);
    try { for (const f of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, f)); } catch (_) {}
    gfxIndex[kind] = {};
  }
  saveIndex();
}

/* ---------- Seguridad de lectura: solo lo elegido en los diálogos ---------- */
const allowedRoots = new Set();
const allowedFiles = new Set();
function isAllowedRead(p) {
  const norm = path.resolve(p);
  if (allowedFiles.has(norm)) return true;
  for (const root of allowedRoots) { if (norm === root || norm.startsWith(root + path.sep)) return true; }
  return false;
}
function walk(dir, cap) {
  const out = [];
  const stack = [dir];
  while (stack.length && out.length < cap) {
    const cur = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) {
        out.push({ name: e.name, rel: path.relative(dir, full).split(path.sep).join('/'), full });
        if (out.length >= cap) break;
      }
    }
  }
  return out;
}

/* ---------- Auto-actualización (GitHub Releases) ----------
   Desde la v2.4 el repositorio es PÚBLICO y la actualización es completa
   dentro de la app: al arrancar (solo en la app empaquetada) se comprueba
   en segundo plano si hay una versión nueva en las Releases del repo de
   update-config.js; si la hay, el renderer muestra el aviso con las
   novedades de la Release, Diego acepta la descarga (con su progreso) y
   al terminar pulsa «Instalar y reiniciar» (quitAndInstall). Sin conexión,
   el error de la comprobación automática se traga en silencio: la app
   sigue como si nada. autoDownload queda en false a propósito: la
   descarga solo empieza cuando Diego la acepta en el aviso. */
let updWired = false;
function updSend(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('hub:update-event', payload);
}
/* Las novedades de la Release, tal como las trae el feed (releaseNotes:
   texto o lista de {version, note}); el renderer las pinta como texto. */
function updNotes(info) {
  if (!info) return null;
  const n = info.releaseNotes;
  if (typeof n === 'string' && n.trim()) return n;
  if (Array.isArray(n) && n.length) return n;
  return null;
}
function setupUpdater() {
  if (!autoUpdater || updWired) return;
  updWired = true;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  applyPrereleaseSetting();
  try { autoUpdater.setFeedURL({ provider: 'github', owner: UPDATE_OWNER, repo: UPDATE_REPO }); } catch (_) { /* sin feed válido: las comprobaciones darán error y se ignoran */ }
  autoUpdater.on('checking-for-update', () => updSend({ type: 'checking' }));
  autoUpdater.on('update-available', (info) => updSend({ type: 'available', version: info && info.version, notes: updNotes(info) }));
  autoUpdater.on('update-not-available', (info) => updSend({ type: 'not-available', version: info && info.version }));
  autoUpdater.on('download-progress', (p) => updSend({ type: 'progress', percent: p && p.percent, transferred: p && p.transferred, total: p && p.total }));
  autoUpdater.on('update-downloaded', (info) => updSend({ type: 'downloaded', version: info && info.version, notes: updNotes(info) }));
  autoUpdater.on('error', (err) => updSend({ type: 'error', message: err && err.message ? String(err.message) : 'Error al buscar actualizaciones' }));
}
function updCheck() {
  if (!autoUpdater) return Promise.resolve({ ok: false, reason: 'sin-actualizador' });
  if (!app.isPackaged) return Promise.resolve({ ok: false, reason: 'dev' });
  setupUpdater();
  return autoUpdater.checkForUpdates()
    .then(() => ({ ok: true }))
    .catch((err) => ({ ok: false, reason: err && err.message ? String(err.message) : 'error' }));
}
/* Vía de reserva: abrir la página de Releases en el navegador (por si la
   descarga dentro de la app fallara). El flujo normal es el de arriba. */
const RELEASES_URL = 'https://github.com/' + UPDATE_OWNER + '/' + UPDATE_REPO + '/releases';
function openReleasesPage() {
  return shell.openExternal(RELEASES_URL).then(() => ({ ok: true })).catch(() => ({ ok: false }));
}

/* ---------- IPC ---------- */
function registerIpc() {
  ipcMain.handle('hub:get-state', () => ({ index: gfxIndex, leagueNames }));

  ipcMain.handle('hub:update-info', () => ({ version: app.getVersion(), owner: UPDATE_OWNER, repo: UPDATE_REPO, packaged: app.isPackaged, hasUpdater: !!autoUpdater }));
  ipcMain.handle('hub:update-check', () => updCheck());
  ipcMain.handle('hub:update-download', async () => {
    if (!autoUpdater) return { ok: false, reason: 'sin-actualizador' };
    setupUpdater();
    try { await autoUpdater.downloadUpdate(); return { ok: true }; }
    catch (err) { return { ok: false, reason: err && err.message ? String(err.message) : 'error' }; }
  });
  ipcMain.handle('hub:update-install', () => {
    if (!autoUpdater) return { ok: false };
    setImmediate(() => { try { autoUpdater.quitAndInstall(); } catch (_) {} });
    return { ok: true };
  });
  ipcMain.handle('hub:update-open-releases', () => openReleasesPage());

  ipcMain.handle('hub:get-settings', () => appSettings);
  ipcMain.handle('hub:set-settings', (_e, s) => {
    if (s && typeof s === 'object') { appSettings = { ...appSettings, ...s }; saveSettingsFile(); applyPrereleaseSetting(); }
    return { ok: true, settings: appSettings };
  });

  /* Controles de la ventana sin marcos: la barra superior es de la propia
     app (diseño morado) y sus botones llegan hasta aquí. */
  ipcMain.handle('hub:win-minimize', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize(); return { ok: true }; });
  ipcMain.handle('hub:win-toggle-maximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, maximized: false };
    if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
    return { ok: true, maximized: mainWindow.isMaximized() };
  });
  ipcMain.handle('hub:win-close', () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close(); return { ok: true }; });
  ipcMain.handle('hub:win-toggle-fullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { ok: false, fullScreen: false };
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return { ok: true, fullScreen: mainWindow.isFullScreen() };
  });
  ipcMain.handle('hub:win-state', () => ({
    maximized: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()),
    fullScreen: !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen())
  }));

  ipcMain.handle('hub:pick-tables-folder', async () => {
    const r = await dialog.showOpenDialog({ title: 'Carpeta de exportación del Editor (tablas .txt)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return { canceled: true, files: [] };
    const root = r.filePaths[0]; allowedRoots.add(path.resolve(root));
    const files = [];
    for (const f of walk(root, 800)) {
      if (!/\.txt$/i.test(f.name)) continue;
      try { files.push({ name: f.name, rel: f.rel, text: fs.readFileSync(f.full, 'utf8') }); } catch (_) {}
    }
    return { canceled: false, files, root };
  });

  /* Database recordada (v2.3): la copia de trabajo de las tablas vive en
     database.json, en la carpeta de datos de la app. */
  const dbPath = () => path.join(app.getPath('userData'), 'database.json');
  ipcMain.handle('hub:db-save', (_e, json) => {
    try { fs.writeFileSync(dbPath(), String(json)); return { ok: true }; }
    catch (err) { return { ok: false, reason: err && err.message ? String(err.message) : 'error' }; }
  });
  ipcMain.handle('hub:db-load', () => {
    try { return { ok: true, json: fs.readFileSync(dbPath(), 'utf8') }; }
    catch (_) { return { ok: false }; }
  });
  ipcMain.handle('hub:db-clear', () => {
    try { fs.unlinkSync(dbPath()); } catch (_) {}
    return { ok: true };
  });

  ipcMain.handle('hub:pick-table-files', async () => {
    const r = await dialog.showOpenDialog({ title: 'Tablas .txt exportadas por FIFA Editor Tool', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Tablas del Editor', extensions: ['txt'] }] });
    if (r.canceled) return { canceled: true, files: [] };
    const files = [];
    for (const full of r.filePaths) {
      allowedFiles.add(path.resolve(full));
      try { files.push({ name: path.basename(full), rel: path.basename(full), text: fs.readFileSync(full, 'utf8') }); } catch (_) {}
    }
    return { canceled: false, files };
  });

  ipcMain.handle('hub:pick-gfx-folder', async () => {
    const r = await dialog.showOpenDialog({ title: 'Carpeta de gráficos exportada (imgAssets, con sus .big)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return { canceled: true, files: [] };
    const root = r.filePaths[0]; allowedRoots.add(path.resolve(root));
    return { canceled: false, files: walk(root, 200000) };
  });

  ipcMain.handle('hub:pick-gfx-files', async () => {
    const r = await dialog.showOpenDialog({ title: 'Texturas del juego (.dds, .big, .png, .jpg)', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Texturas', extensions: ['dds', 'big', 'png', 'jpg', 'jpeg'] }] });
    if (r.canceled) return { canceled: true, files: [] };
    const files = r.filePaths.map(full => { allowedFiles.add(path.resolve(full)); return { name: path.basename(full), rel: path.basename(full), full }; });
    return { canceled: false, files };
  });

  ipcMain.handle('hub:read-file', async (_e, full) => {
    if (!full || !isAllowedRead(full)) throw new Error('Ruta no autorizada');
    return fs.readFileSync(full);
  });

  ipcMain.handle('hub:pick-image', async () => {
    const r = await dialog.showOpenDialog({ title: 'Imagen (PNG o JPG)', properties: ['openFile'], filters: [{ name: 'Imagen', extensions: ['png', 'jpg', 'jpeg'] }] });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    const full = r.filePaths[0]; allowedFiles.add(path.resolve(full));
    return { canceled: false, name: path.basename(full), ext: (path.extname(full).slice(1) || 'png').toLowerCase(), bytes: fs.readFileSync(full) };
  });

  ipcMain.handle('hub:pick-mod', async () => {
    const r = await dialog.showOpenDialog({ title: 'Archivo .fifamod', properties: ['openFile'], filters: [{ name: 'Mod de FC 27', extensions: ['fifamod'] }] });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    const full = r.filePaths[0]; allowedFiles.add(path.resolve(full));
    const fd = fs.openSync(full, 'r');
    const head = Buffer.alloc(16);
    const read = fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    const hex = [...head.subarray(0, read)].map(b => b.toString(16).padStart(2, '0')).join(' ');
    return { canceled: false, name: path.basename(full), size: fs.statSync(full).size, headHex: hex };
  });

  ipcMain.handle('hub:cache-put', (_e, { type, id, rank, bytes, ext }) => {
    const kind = type === 'league' ? 'logo' : type; /* face | crest | league */
    return cachePut(kind, id, rank, bytes, ext);
  });
  ipcMain.handle('hub:cache-put-custom', (_e, { kind, id, bytes, ext }) => {
    return cachePutCustom(kind === 'face' ? 'customFace' : 'customCrest', id, bytes, ext);
  });
  ipcMain.handle('hub:cache-read-custom', (_e, { kind, id }) => {
    const k = kind === 'face' ? 'customFace' : 'customCrest';
    const cur = gfxIndex[k][String(id)];
    if (!cur) return null;
    try { return fs.readFileSync(gfxFile(k, id, cur.ext)); } catch (_) { return null; }
  });
  ipcMain.handle('hub:cache-clear', () => { cacheClear(); return { ok: true }; });

  ipcMain.handle('hub:set-league-name', (_e, { id, name }) => {
    if (name) leagueNames[String(id)] = name; else delete leagueNames[String(id)];
    saveNames();
    return { ok: true };
  });

  ipcMain.handle('hub:save-project', async (_e, { files }) => {
    const r = await dialog.showOpenDialog({ title: 'Elige dónde guardar el proyecto (se crea la carpeta hubfc27-proyecto)', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    let dest = path.join(r.filePaths[0], 'hubfc27-proyecto');
    for (let n = 2; fs.existsSync(dest); n++) dest = path.join(r.filePaths[0], 'hubfc27-proyecto-' + n);
    for (const f of files || []) {
      const target = path.join(dest, ...String(f.path).split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, f.text != null ? String(f.text) : Buffer.from(f.b64 || '', 'base64'));
    }
    return { ok: true, folder: dest };
  });
}

/* ---------- Ventana ---------- */
let mainWindow = null;
/* Estado de la ventana persistido (tamaño, posición, maximizada y pantalla
   completa): se guarda en la carpeta de datos y se restaura al abrir. */
const winStatePath = () => path.join(app.getPath('userData'), 'ventana.json');
function loadWinState() {
  try { const s = JSON.parse(fs.readFileSync(winStatePath(), 'utf8')); if (s && typeof s === 'object') return s; } catch (_) {}
  return {};
}
function saveWinState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const b = mainWindow.getBounds();
    fs.writeFileSync(winStatePath(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: mainWindow.isMaximized(), fullScreen: mainWindow.isFullScreen() }));
  } catch (_) { /* si no se puede guardar, la próxima vez abre con el tamaño por defecto */ }
}
function sendWinState() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('hub:win-state-changed', { maximized: mainWindow.isMaximized(), fullScreen: mainWindow.isFullScreen() });
}
function uniqueDownloadPath(dir, name) {
  const safe = path.basename(name || 'descarga');
  const ext = path.extname(safe), base = ext ? safe.slice(0, -ext.length) : safe;
  let c = path.join(dir, safe), n = 1;
  while (fs.existsSync(c)) { c = path.join(dir, `${base} (${n})${ext}`); n++; }
  return c;
}
function createWindow() {
  const st = loadWinState();
  const opts = {
    width: (st.width >= 900 ? st.width : 1440), height: (st.height >= 620 ? st.height : 920),
    minWidth: 900, minHeight: 620,
    show: !process.env.HUB_SMOKE, autoHideMenuBar: true,
    frame: false, /* sin marco de Windows: la barra superior es del Hub */
    backgroundColor: '#0d0618', title: 'Hub FC27db',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true
    }
  };
  if (Number.isFinite(st.x) && Number.isFinite(st.y)) { opts.x = st.x; opts.y = st.y; }
  mainWindow = new BrowserWindow(opts);
  if (st.maximized) mainWindow.maximize();
  if (st.fullScreen) mainWindow.setFullScreen(true);
  /* F11 alterna la pantalla completa y Esc sale de ella. */
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!mainWindow || mainWindow.isDestroyed() || input.type !== 'keyDown') return;
    if (input.key === 'F11') { event.preventDefault(); mainWindow.setFullScreen(!mainWindow.isFullScreen()); }
    else if (input.key === 'Escape' && mainWindow.isFullScreen()) { event.preventDefault(); mainWindow.setFullScreen(false); }
  });
  let saveTimer = null;
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveWinState, 400); };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('maximize', () => { sendWinState(); scheduleSave(); });
  mainWindow.on('unmaximize', () => { sendWinState(); scheduleSave(); });
  mainWindow.on('enter-full-screen', () => { sendWinState(); scheduleSave(); });
  mainWindow.on('leave-full-screen', () => { sendWinState(); scheduleSave(); });
  mainWindow.on('close', saveWinState);
  Menu.setApplicationMenu(null);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  mainWindow.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) e.preventDefault(); });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));
  /* Comprobación silenciosa de actualizaciones al arrancar: solo en la app
     empaquetada, unos segundos después de cargar, y sin bloquear nada. */
  if (app.isPackaged && autoUpdater) {
    mainWindow.webContents.once('did-finish-load', () => { setTimeout(() => { updCheck(); }, 4000); });
  }
  if (process.env.HUB_SMOKE) {
    const errors = [];
    mainWindow.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const state = await mainWindow.webContents.executeJavaScript(`(() => ({
            estado: (document.querySelector('#estado')||{}).textContent || '',
            hasDesk: !!window.hubDesk,
            persist: (document.querySelector('#gfxPersistInfo')||{}).textContent || ''
          }))()`);
          console.log('HUB_SMOKE_RESULT ' + JSON.stringify({ ...state, consoleErrors: errors }));
        } catch (err) { console.log('HUB_SMOKE_ERROR ' + err.message); }
        app.quit();
      }, 2000);
    });
  }
  return mainWindow;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
    else createWindow();
  });
  app.whenReady().then(() => {
    ensureCacheDirs(); loadIndex(); loadNames(); loadSettingsFile(); applyPrereleaseSetting();
    protocol.handle('hubgfx', (req) => {
      try {
        const u = new URL(req.url);
        const kind = HOST_KIND[u.hostname];
        const id = decodeURIComponent(u.pathname.replace(/^\//, ''));
        const entry = kind && gfxIndex[kind][id];
        if (!entry) return new Response('no encontrado', { status: 404 });
        const file = gfxFile(kind, id, entry.ext);
        if (!fs.existsSync(file)) return new Response('no encontrado', { status: 404 });
        return net.fetch(pathToFileURL(file).toString());
      } catch (_) { return new Response('error', { status: 500 }); }
    });
    registerIpc();
    const { session } = require('electron');
    session.defaultSession.on('will-download', (_e, item) => {
      item.setSavePath(uniqueDownloadPath(app.getPath('downloads'), item.getFilename()));
    });
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
