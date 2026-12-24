'use strict';
const { app, BrowserWindow, Tray, screen, ipcMain, nativeImage, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const manifest = require('../assets/junimo/manifest.json');
const palettes = require('../assets/palettes.json');
const { defaultUnit, size, sizes, place, anchor } = require('./placement.cjs');
const makeMenu = require('./menu.cjs');
const smoke = process.argv.includes('--smoke-test');
const name = '祝尼魔桌宠';
app.setName(name);
if (smoke) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'junimo-check-'));
  app.setPath('userData', tmp);
  process.env.LOCALAPPDATA = tmp;
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'BlueJunimoDesktop'));
}
const settings = path.join(app.getPath('userData'), 'pet.json');
const asset = filename => path.join(__dirname, '../assets/junimo', filename);
const icon = path.join(__dirname, '../assets/tray.png');
const startOptions = { path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] };
const prefs = { unit: defaultUnit, through: false, onTop: true, paused: false, color:'blue',
  codex: !smoke, typing: !smoke };
const codex = require('./codex.cjs').connectCodex(forward,
  smoke ? { home:app.getPath('userData'), intervalMs:100 } : {});
const colorIcon = key => path.join(__dirname, '../assets/colors', (key === 'prism' ? 'blue' : key) + '.png');
let pet, panel, tray, server, drag, saveTimer, demoId;
let currentTint = 'blue';
let over = false, ignoring, ready = false, quitting = false;
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(settings, 'utf8'));
    if (sizes.has(data.unit)) prefs.unit = data.unit;
    if (data.color === 'prism' || Object.hasOwn(palettes,data.color)) prefs.color = data.color;
    for (const k of ['onTop','through','paused','codex','typing']) if (typeof data[k] === 'boolean') prefs[k] = data[k];
    if (Number.isSafeInteger(data.x) && Number.isSafeInteger(data.y)
      && Math.abs(data.x) < 100000 && Math.abs(data.y) < 100000) return {x: data.x, y: data.y};
  } catch (err) { if (err.code !== 'ENOENT') console.warn(err.message); }
}
function save() {
  clearTimeout(saveTimer);
  if (smoke || !pet || pet.isDestroyed()) return;
  const [x, y] = pet.getPosition();
  try {
    fs.writeFileSync(settings + '.tmp', JSON.stringify({ ...prefs, x, y }, null, 2));
    fs.renameSync(settings + '.tmp', settings);
  } catch (err) { console.warn('位置保存失败', err.message); }
}
function send(message) {
  if (ready && !pet.isDestroyed()) pet.webContents.send('pet:action', message);
}
function forward(name, detail = {}) {
  send({type:'event', name, detail});
}
function syncMouse() {
  const ignore = prefs.through || (!over && !drag);
  const mode = prefs.through ? 'pass' : (ignore ? 'tracking' : 'active');
  if (mode === ignoring) return;
  // 只转发透明区域上的移动事件，让指针再次进入不透明像素时能恢复点击。
  pet.setIgnoreMouseEvents(ignore, { forward: ignore && !prefs.through });
  ignoring = mode;
}
function moveToCurrentDisplay() {
  const rect = pet.getBounds();
  const target = screen.getDisplayMatching(rect);
  pet.setBounds(place(target.workArea, prefs.unit, rect));
}
let testPointer;
const dragPoint = () => smoke && testPointer ? testPointer : screen.getCursorScreenPoint();
function dragWindow(phase) {
  if (phase === 'start' && !prefs.through) {
    drag = { point: dragPoint(), bounds: pet.getBounds() };
  } else if (drag && phase === 'move') {
    const point = dragPoint();
    pet.setPosition(drag.bounds.x + point.x - drag.point.x, drag.bounds.y + point.y - drag.point.y);
  } else if (drag && phase === 'end') {
    drag = null;
    moveToCurrentDisplay();
    save();
  }
  syncMouse();
}
function show() {
  if (!ready || pet.isDestroyed()) return;
  if (!pet.isVisible()) pet.showInactive();
}
function visibility() {
  if (!pet.isVisible()) return show();
  send({type:'leave'});
  over = false;
  drag = null;
  syncMouse();
  pet.hide();
}
function secure(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_web, _perm, respond) => respond(false));
}
function runtime(preload) {
  return {
    preload: path.join(__dirname, preload), nodeIntegration: false,
    contextIsolation: true, sandbox: true, spellcheck: false,
    backgroundThrottling: false, devTools: false
  };
}
function openDemo() {
  show();
  if (panel) { panel.show(); panel.focus(); return panel; }
  const rect = pet.getBounds();
  const work = screen.getDisplayMatching(rect).workArea;
  const w = 396, h = 458;
  const x = rect.x - w - 24 >= work.x ? rect.x - w - 24 : rect.x + rect.width + 24;
  panel = new BrowserWindow({
    width:w, height:h, useContentSize:true, show:false,
    x: Math.max(work.x, Math.min(x,work.x+work.width-w-16)),
    y: Math.max(work.y, Math.min(rect.y + rect.height - h,work.y+work.height-h-50)),
    resizable:false, maximizable:false, title:'祝尼魔 · 互动演示',
    icon, backgroundColor:'#f5f8fb', webPreferences:runtime('panel-preload.cjs')
  });
  panel.removeMenu();
  secure(panel);
  panel.once('ready-to-show', () => { if (panel && !smoke) panel.show(); });
  panel.on('closed', () => {
    if (demoId && !quitting) forward('reset', {id:demoId});
    demoId = null;
    panel = null;
  });
  panel.loadFile(path.join(__dirname, 'panel.html')).catch(fail);
  return panel;
}
function menu() {
  const login = !smoke && app.getLoginItemSettings(startOptions).openAtLogin;
  return makeMenu({visible: pet.isVisible(), prefs, login, link:codex.state, states: manifest.states, actions: {
    visibility, demo:openDemo,
    codex(value) { prefs.codex = value; codex.update(value,prefs.typing); save(); },
    typing(value) { prefs.typing = value; codex.update(prefs.codex,value); save(); },
    reconnect() { codex.close(); codex.update(prefs.codex,prefs.typing); },
    color(key) {
      prefs.color = key;
      send({type:'color', value:key});
      save();
    },
    state(state) { show(); send({ type:'set', state }); },
    pause(value) { prefs.paused = value; send({type:'pause',value}); save(); },
    top(value) { prefs.onTop = value; pet.setAlwaysOnTop(value,'floating'); save(); },
    through(value) {
      prefs.through = value;
      drag = null; over = false;
      send({type:'through', value});
      syncMouse(); save();
    },
    unit(unit) {
      const rect = pet.getBounds();
      prefs.unit = unit;
      pet.setBounds(place(screen.getDisplayMatching(rect).workArea, unit, anchor(rect, unit)));
      save();
    },
    home() { pet.setBounds(place(screen.getPrimaryDisplay().workArea, prefs.unit)); save(); show(); },
    login(value) {
      if (!smoke) app.setLoginItemSettings({ ...startOptions, openAtLogin:value, name:'BlueJunimoDesktop' });
    },
    exit() { app.quit(); }
  }});
}
function fail(err) {
  const msg = String(err?.stack || err);
  if (quitting) return;
  console.error(msg);
  if (!smoke) dialog.showErrorBox('祝尼魔启动失败', msg);
  app.exit(1);
}

function setup() {
  const position = load();
  const display = position ? screen.getDisplayMatching({...position, ...size(prefs.unit)}) : screen.getPrimaryDisplay();
  const initial = place(display.workArea, prefs.unit, position);
  pet = new BrowserWindow({
    ...initial, show:false, useContentSize:true, frame:false, transparent:true,
    backgroundColor:'#00000000', alwaysOnTop:prefs.onTop, hasShadow:false,
    skipTaskbar:true, focusable:false, resizable:false, maximizable:false,
    minimizable:false, fullscreenable:false, thickFrame:false, icon,
    webPreferences:runtime('preload.cjs')
  });
  secure(pet);
  pet.removeMenu();
  pet.on('move', () => {
    if (!drag) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); }
  });
  pet.on('closed', () => { if (!quitting) app.quit(); });
  pet.webContents.on('render-process-gone', (_, info) => fail(new Error('桌宠窗口意外退出 ' + info.reason)));
  screen.on('display-removed', moveToCurrentDisplay);
  screen.on('display-metrics-changed', moveToCurrentDisplay);
  const isPet = e => !pet.isDestroyed() && e.sender === pet.webContents;
  ipcMain.handle('pet:config', e => {
    if (!isPet(e)) return;
    const pictures = Object.fromEntries(manifest.images.map(({file}) =>
      [file, 'data:image/png;base64,' + fs.readFileSync(asset(file)).toString('base64')]));
    return { manifest, pictures, palettes, color:prefs.color, paused:prefs.paused, passthrough:prefs.through };
  });
  ipcMain.on('pet:failed', (e, message) => { if (isPet(e)) fail(message); });
  ipcMain.on('pet:tint', (e, key) => {
    if (!isPet(e) || typeof key !== 'string' || !Object.hasOwn(palettes,key)) return;
    currentTint = key;
    if (tray && !tray.isDestroyed()) tray.setImage(nativeImage.createFromPath(colorIcon(key)));
    if (panel && !panel.isDestroyed()) panel.webContents.send('demo:tint',key);
  });
  ipcMain.handle('demo:color', e => panel && e.sender === panel.webContents ? currentTint : 'blue');
  ipcMain.on('pet:over', (e, value) => { if (isPet(e)) { over = !!value; syncMouse(); } });
  ipcMain.on('pet:drag', (e, phase) => { if (isPet(e)) dragWindow(phase); });
  ipcMain.on('pet:menu', e => { if (isPet(e)) menu().popup({window:pet}); });
  ipcMain.on('demo:send', (e, event, detail = {}) => {
    if (!panel || e.sender !== panel.webContents) return;
    if (!['input','request-start','request-progress','request-success','request-error','reset'].includes(event)) return;
    if (event === 'request-start') demoId = detail.id;
    if (event === 'reset' && demoId) detail.id = demoId;
    if (['reset','request-success','request-error'].includes(event)) demoId = null;
    forward(event, detail);
  });
  ipcMain.once('pet:ready', e => {
    if (!isPet(e)) return;
    ready = true;
    syncMouse();
    const image = nativeImage.createFromPath(colorIcon(prefs.color));
    if (image.isEmpty()) return fail('无法读取托盘图标');
    tray = new Tray(image);
    tray.setToolTip('祝尼魔  ·  单击显示或隐藏，右键打开菜单');
    tray.on('click', visibility);
    tray.on('right-click', () => tray.popUpContextMenu(menu()));
    server = require('./signals.cjs').listen(forward, err => console.warn(err.message));
    codex.update(prefs.codex,prefs.typing);
    if (smoke) {
      require('./smoke.cjs')({pet, openDemo, menu, send, manifest, pointer: point => { testPointer = point; }})
        .then(() => app.quit()).catch(fail);
    } else show();
  });
  return pet.loadFile(path.join(__dirname, 'index.html'));
}

if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; save(); codex.close(); server?.close(); tray?.destroy(); });
  app.whenReady().then(setup).catch(fail);
  if (smoke) setTimeout(() => fail('启动自检超时'), 30000).unref();
}
