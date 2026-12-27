'use strict';
const { app, BrowserWindow, Tray, screen, ipcMain, nativeImage, dialog, powerMonitor } = require('electron');
const { createWander } = require('./wander.cjs');
const { createPerch, destination } = require('./perch.cjs');
const { options, breakClock, pickVisit } = require('./daily.cjs');
const calendar = require('./calendar.js');
const { motions, bubbles } = require('./gestures.js');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const manifest = require('../assets/junimo/manifest.json');
const palettes = require('../assets/palettes.json');
const { defaultUnit, size, sizes, bodyHeight, place, anchor } = require('./placement.cjs');
const makeMenu = require('./menu.cjs');
const smoke = process.argv.includes('--smoke-test');
const checkShortcuts = smoke && process.argv.includes('--check-shortcuts');
const checkPerch = smoke && process.argv.includes('--check-perch');
// Keep transparent frames off the Windows GPU compositing path. The pet's
// small 2D canvas and hard pixel edges don't need hardware acceleration.
const nativeAlpha = process.platform === 'win32';
if (nativeAlpha) app.disableHardwareAcceleration();
const name = '祝尼魔桌宠';
app.setName(name);
if (smoke) {
  process.on('uncaughtException',fail);
  process.on('unhandledRejection',fail);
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
  codex: !smoke, typing: !smoke, wander: true, motion:'auto', bubbles:'auto',
  daily: options(smoke ? {seasons:false,holidays:false,explore:false}: {}) };
const codex = require('./codex.cjs').connectCodex(forward,
  smoke ? { home:app.getPath('userData'), intervalMs:100 } : {});
const colorIcon = key => path.join(__dirname, '../assets/colors', (key === 'prism' ? 'blue' : key) + '.png');
let pet, cottage, tray, server, drag, saveTimer, hoverTimer;
let currentTint = 'blue';
let over = false, ignoring = 'active', ready = false, quitting = false;
let idle = false, menuOpen = false, locked = false, suspended = false;
let scene={}, stopWatch, dailyTimer, quiet=false, autoHidden=false, bypass=false, nextVisit=0;
let initialSceneTimer;
const clock=breakClock();
const garden=require('./garden-store.cjs').createGarden(app.getPath('userData'));
let today=calendar.describe(new Date(),prefs.daily);
function load() {
  try {
    const data = JSON.parse(fs.readFileSync(settings, 'utf8'));
    prefs.daily=options(data.daily);
    if (sizes.has(data.unit)) prefs.unit = data.unit;
    if (Object.hasOwn(motions, data.motion)) prefs.motion = data.motion;
    if (Object.hasOwn(bubbles, data.bubbles)) prefs.bubbles = data.bubbles;
    if (data.color === 'prism' || Object.hasOwn(palettes,data.color)) prefs.color = data.color;
    for (const k of ['onTop','through','paused','codex','typing','wander']) if (typeof data[k] === 'boolean') prefs[k] = data[k];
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
  // A deliberate climb remains usable while typing into Codex. Automatic
  // excursions still yield to work as soon as a request begins.
  if (name!=='request-progress' && !quitting && !(perch.manual && perch.kind==='climb')) perch.stop();
  if (idle && !quitting && name !== 'request-progress') stroll.refresh();
  send({type:'event', name, detail});
}
function syncMouse(force = false) {
  // On Windows the native window region handles the transparent pixels.
  // Changing layered window styles on every hover can disturb composition.
  const ignore = prefs.through || (!nativeAlpha && !over && !drag);
  const mode = prefs.through ? 'pass' : (ignore ? 'tracking' : 'active');
  if (!force && mode === ignoring) return;
  pet.setIgnoreMouseEvents(ignore, { forward: ignore && !prefs.through });
  ignoring = mode;
}
function repaint() { send({type:'repaint'}); }
function moveToCurrentDisplay() {
  if (!ready || pet.isDestroyed()) return;
  perch.stop();
  stroll.refresh();
  const rect = pet.getBounds();
  const target = screen.getDisplayMatching(rect);
  pet.setBounds(place(target.workArea, prefs.unit, rect));
  repaint();
}
let testPointer, testRest = 550;
const dragPoint = () => smoke && testPointer ? testPointer : screen.getCursorScreenPoint();
function surroundings(target='window'){
  const rect=pet.getBounds();
  const display=screen.getDisplayMatching(rect);
  const area={...display.workArea,scaleFactor:display.scaleFactor};
  area.bottomBar=Math.max(0,display.bounds.y+display.bounds.height-area.y-area.height);
  const win=scene[target];
  const base={pet:rect,area,held:!!drag};
  if(!win || (smoke && !checkPerch))return {...base,win};
  const start=screen.screenToDipPoint({x:win.x,y:win.y});
  const end=screen.screenToDipPoint({x:win.x+win.width-1,y:win.y+win.height-1});
  const lastPixel=1/display.scaleFactor;
  return {...base,win:{...start,width:end.x-start.x+lastPixel,height:end.y-start.y+lastPixel,id:win.id}};
}
function canClimb(target='window'){
  const {pet:rect,area,win}=surroundings(target);
  return !!destination('climb',rect,area,win);
}
const perch=createPerch({
  read:surroundings,move:(x,y)=>pet.setPosition(x,y),
  pose:(pose,lift=0,drop)=>{
    if(quitting || pet.isDestroyed())return;
    if(pose==='sit'){
      pet.setAlwaysOnTop(true,surroundings().area.bottomBar>0?'pop-up-menu':'floating');
      pet.moveTop();
    }
    if(!pose)pet.setAlwaysOnTop(prefs.onTop,'floating');
    send({type:'perch',pose,lift,drop});
  },
  finish(){
    if(quitting || pet.isDestroyed())return;
    if(!drag){
      const b=pet.getBounds(), area=screen.getDisplayMatching(b).workArea;
      if(b.y+b.height>area.y+area.height)pet.setPosition(b.x,area.y+area.height-b.height);
      save();
    }
    stroll.refresh();
  }
});
let pendingCottage;
function visit(kind,manual=true,target='window',extra=null){
  pendingCottage=null;
  if(quitting || !ready || quiet || locked || suspended || prefs.paused || drag ||
     (kind==='climb' && !canClimb(target)))return false;
  if(manual)show();
  if(!pet.isVisible())return false;
  if(kind==='climb' && target==='window'){
    const id=scene.window.id;
    if(id===scene.cottage?.id)target='cottage';
    else if(id===scene.codex?.id)target='codex';
  }
  perch.stop();
  stroll.stop();
  if(!perch.start(kind,manual,target,extra)){stroll.refresh();return false;}
  // Keep the approach above ordinary windows, then use the seat's own level.
  if(!perch.seated)pet.setAlwaysOnTop(true,'floating');
  pet.moveTop();
  nextVisit=Date.now()+60000;
  return true;
}
function climbCottage(){
  if(canClimb('cottage'))return visit('climb',true,'cottage');
  const panel=openPanel('chat');
  // Wait for Windows to report the visible frame, including the actual
  // title bar and excluding the invisible resize border.
  pendingCottage={panel,until:Date.now()+4000};
}
const freeToMove = () => ready && !prefs.paused && !quitting && !drag && !locked &&
  !suspended && !menuOpen && !perch.active && !quiet && !pet.isDestroyed() && pet.isVisible();
const stroll = createWander({
  beforeWalk(){
    if(!prefs.daily.explore || prefs.motion!=='auto' || Date.now()<nextVisit)return false;
    const trip=pickVisit(canClimb(),prefs.daily.weights);
    return !!trip && visit(trip.kind,false,'window',trip.extra);
  },
  allowed: () => freeToMove() && idle && prefs.wander && !codex.state.busy,
  canRun: source => freeToMove() && (source==='chat' ||
    (idle && !codex.state.busy && (source==='run' || source==='chicks' || prefs.wander))),
  bounds: () => pet.getBounds(),
  workArea: rect => screen.getDisplayMatching(rect).workArea,
  cursor: dragPoint,
  move: (x, y) => pet.setPosition(x, y),
  pose(direction) {
    send({type:'walk', direction});
    if (!direction && !quitting && !drag) save();
  },
  // Shorten only the resting interval in the isolated test profile.
  rest: smoke ? () => testRest : undefined
});
function dragWindow(phase, offset) {
  if (phase === 'start' && !prefs.through && !locked && !suspended && !menuOpen) {
    const {width,height} = pet.getBounds();
    if (!Number.isFinite(offset?.x) || !Number.isFinite(offset?.y) ||
        offset.x<0 || offset.x>=width || offset.y<0 || offset.y>=height) return;
    // The cursor can already be outside a tiny sprite when this IPC arrives.
    // Anchor to the original grab pixel, not a later screen cursor sample.
    pendingCottage=null;
    const dy=perch.active ? 2*Math.min(width/20,height/37)-perch.lift : 0;
    drag = { x:Math.round(offset.x), y:Math.round(offset.y-dy) };
    stroll.stop();
  } else if (drag && phase === 'move') {
    perch.stop();
    const point = dragPoint();
    pet.setPosition(Math.round(point.x-drag.x),Math.round(point.y-drag.y));
  } else if (drag && phase === 'end') {
    drag = null;
    if(!perch.active){moveToCurrentDisplay();save();}
  }
  syncMouse();
}
function show() {
  if (!ready || pet.isDestroyed() || quiet || initialSceneTimer) return;
  if (!pet.isVisible()) pet.showInactive();
}
function visibility() {
  if (quiet) { bypass=true; unmute(); }
  else if(pet.isVisible()){ autoHidden=false; pet.hide(); return; }
  if (!pet.isVisible()) return show();
}
function unmute(){
  quiet=false;
  if (autoHidden && !locked && !suspended) {autoHidden=false;show();}
  cottage.check();
}
function updateScene(value) {
  if(quitting || !ready || pet.isDestroyed())return;
  const starting=!!initialSceneTimer;
  clearTimeout(initialSceneTimer);
  initialSceneTimer=undefined;
  scene=value;
  const blocked=prefs.daily.quiet && !!value.quiet;
  if (!blocked)bypass=false;
  if(blocked && !bypass && !quiet){
    quiet=true;
    autoHidden=starting || autoHidden || pet.isVisible();
    cottage.sleep();
    if(pet.isVisible())pet.hide();
  } else if(!blocked && quiet)unmute();
  else if(starting){show();cottage.check();}
  if(pendingCottage){
    const {panel,until}=pendingCottage;
    if(quiet || locked || suspended || panel.isDestroyed() || Date.now()>until)pendingCottage=null;
    else if(panel.isVisible() && canClimb('cottage'))visit('climb',true,'cottage');
  }
}
function watchScene(){
  if(stopWatch){
    if(perch.kind==='climb')perch.stop();
    scene={};
  }
  stopWatch?.();
  if ((smoke && !checkPerch) || !nativeAlpha)return;
  // Wait for the first desktop sample before showing a pet or overdue memo
  // over a presentation. A slow or missing helper must not block startup.
  if(!stopWatch && prefs.daily.quiet)initialSceneTimer=setTimeout(()=>updateScene({}),1500);
  stopWatch=require('./scene.cjs').watchScene(updateScene,{
    monitorQuiet:prefs.daily.quiet,
    petHandle:pet.getNativeWindowHandle().readUInt32LE(),
    onTaskbarCover(){
      // Do not take focus away from the app the user has just opened.
      if(!quitting && perch.seated && !menuOpen && !drag && !quiet &&
          !pet.isDestroyed() && pet.isVisible())pet.moveTop();
    }
  });
}
function currentSettings(){return {daily:prefs.daily,calendar:today,garden:garden.read()};}
function grow(){
  const visible=!!pet && !pet.isDestroyed() && pet.isVisible();
  garden.tick(visible && !locked && !suspended && !quitting);
  if(cottage?.panel && !cottage.panel.isDestroyed())cottage.garden(garden.read());
}
function applyDaily(change={}) {
  const prev=prefs.daily;
  prefs.daily=options({...prev,...change,weights:{...prev.weights,...change.weights}});
  if(prev.breakMinutes!==prefs.daily.breakMinutes){clock.reset();cottage.stretch(0);}
  if(prev.quiet!==prefs.daily.quiet){updateScene(scene);watchScene();}
  if(prev.explore && !prefs.daily.explore)perch.stop();
  today=calendar.describe(new Date(),prefs.daily);
  send({type:'daily',...currentSettings()});
  cottage.daily(currentSettings());
  save();
}
function dailyTick(now=Date.now(),away=powerMonitor.getSystemIdleTime()) {
  if (locked || suspended || quitting)return;
  const info=calendar.describe(new Date(now),prefs.daily);
  if(info.key!==today.key || info.label!==today.label || info.season!==today.season) {
    today=info;
    send({type:'daily',...currentSettings()});
    cottage.daily(currentSettings());
  }
  if(clock.tick(now,away,prefs.daily.breakMinutes))cottage.stretch(prefs.daily.breakMinutes);
  if(away>=300)cottage.stretch(0);
}
// Renderer pointer events can end without an up/leave on lock, a display
// transition or a native menu. Always release both sides of a stale gesture.
function releaseInput(force = false) {
  clearInterval(hoverTimer);
  over = false;
  drag = null;
  send({type:'leave'});
  syncMouse(force);
}
function syncActivity() {
  grow();
  const hidden = locked || suspended || !pet.isVisible();
  if (hidden)perch.stop();
  releaseInput(!hidden);
  send({type:'hidden', value:hidden});
  if (!hidden) repaint();
  stroll.refresh();
  if (locked || suspended || quiet) {
    if(locked || suspended){clock.reset();cottage.stretch(0);}
    cottage.sleep();
  } else {
    if(autoHidden){autoHidden=false;show();}
    cottage.check();
  }
}
function watchHover(value) {
  if (over === value) return;
  clearInterval(hoverTimer);
  over = value;
  syncMouse();
  // A delayed leave from opening the chat must not cut a requested run short.
  if (over || !stroll.walking) stroll.refresh();
  if (over) hoverTimer = setInterval(() => {
    if (drag || quitting || pet.isDestroyed()) return;
    const {x,y,width,height} = pet.getBounds();
    const pt = dragPoint();
    if (pt.x<x || pt.x>=x+width || pt.y<y || pt.y>=y+height) {
      releaseInput();
      if (!stroll.walking) stroll.refresh();
    }
  },900);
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
function openPanel(page) {
  show();
  stroll.refresh();
  return cottage.open(page);
}
function menu() {
  const login = !smoke && app.getLoginItemSettings(startOptions).openAtLogin;
  const rect=pet.getBounds();
  const clearance=bodyHeight(rect,screen.getDisplayMatching(rect).scaleFactor);
  const panel=cottage.panel;
  const closed=!panel || panel.isDestroyed() || panel.isMinimized();
  return makeMenu({visible: pet.isVisible(), prefs, login, link:codex.state, states: manifest.states,
    climb:canClimb(), cottageClimb:canClimb('cottage'), codexClimb:canClimb('codex'),
    closed, clearance, seated:perch.active,standing:perch.standing,quiet,theme:today.label, actions: {
    fish:()=>perch.fish() || visit('sit',true,'window','fish'),
    vine:()=>perch.descend() || visit('climb',true,canClimb()?'window':canClimb('cottage')?'cottage':'codex','vineNow'),
    preferences:()=>openPanel('preferences'),
    visit, climbCottage, leave:()=>perch.stop(),daily:applyDaily,
    visibility, chat:()=>openPanel('chat'), memos:()=>openPanel('memos'), food:()=>openPanel('food'),
    codex(value) { prefs.codex = value; codex.update(value,prefs.typing); save(); },
    typing(value) { prefs.typing = value; codex.update(prefs.codex,value); save(); },
    reconnect() { codex.close(); codex.update(prefs.codex,prefs.typing); },
    color(key) {
      prefs.color = key;
      send({type:'color', value:key});
      save();
    },
    state(state) { show(); perch.stop(); stroll.refresh(); send({ type:'set', state }); },
    motion(value) {
      perch.stop();
      prefs.motion = value;
      show();
      stroll.refresh();
      send({type:'motion', value});
      save();
    },
    bubbles(value) { prefs.bubbles = value; send({type:'bubbles',value}); save(); },
    wander(value) { prefs.wander = value; if(!value)perch.stop(); stroll.refresh(); save(); },
    pause(value) { prefs.paused = value; if(value)perch.stop(); stroll.refresh(); send({type:'pause',value}); save(); },
    top(value) { prefs.onTop = value; if(!perch.seated)pet.setAlwaysOnTop(value,'floating'); save(); },
    through(value) {
      prefs.through = value;
      drag = null; over = false;
      send({type:'through', value});
      syncMouse(); repaint(); stroll.refresh(); save();
    },
    unit(unit) {
      perch.stop();
      stroll.refresh();
      const rect = pet.getBounds();
      prefs.unit = unit;
      pet.setBounds(place(screen.getDisplayMatching(rect).workArea, unit, anchor(rect, unit)));
      save();
    },
    home() { perch.stop(); stroll.refresh(); pet.setBounds(place(screen.getPrimaryDisplay().workArea, prefs.unit)); save(); show(); },
    login(value) {
      if (!smoke) app.setLoginItemSettings({ ...startOptions, openAtLogin:value, name:'BlueJunimoDesktop' });
    },
    exit() { app.quit(); }
  }});
}
function openMenu(fromTray) {
  if (menuOpen || quitting) return;
  menuOpen = true;
  stroll.stop();
  releaseInput();
  const popup = menu();
  let done = false;
  function dismiss() {
    if (!done && !pet.isDestroyed()) popup.closePopup(pet);
  }
  function closed() {
    if (done) return;
    done = true;
    pet.removeListener('blur', dismiss);
    menuOpen = false;
    if (!quitting && !pet.isDestroyed()) {
      releaseInput();
      stroll.refresh();
    }
  }
  popup.once('menu-will-close',closed);
  if (fromTray) tray.popUpContextMenu(popup);
  else {
    // Windows dismisses an owned menu on outside clicks only when its owner
    // can receive focus. This does not change the user's always-on-top choice.
    pet.focus();
    pet.once('blur',dismiss);
    popup.popup({window:pet,callback:closed});
  }
}
function fail(err) {
  const msg = String(err?.stack || err);
  if (quitting) return;
  console.error(msg);
  quitting=true;
  if(ready)perch.stop();
  if (!smoke) dialog.showErrorBox('祝尼魔启动失败', msg);
  app.exit(1);
}

function setup() {
  const position = load();
  today=calendar.describe(new Date(),prefs.daily);
  nextVisit=Date.now()+30000;
  const display = position ? screen.getDisplayMatching({...position, ...size(prefs.unit)}) : screen.getPrimaryDisplay();
  const initial = place(display.workArea, prefs.unit, position);
  pet = new BrowserWindow({
    ...initial, show:false, useContentSize:true, frame:false, transparent:true,
    backgroundColor:'#00000000', alwaysOnTop:prefs.onTop, hasShadow:false,
    skipTaskbar:true, focusable:true, resizable:false, maximizable:false,
    minimizable:false, fullscreenable:false, thickFrame:false, icon,
    webPreferences:runtime('preload.cjs')
  });
  secure(pet);
  pet.removeMenu();
  cottage = require('./companion.cjs').createCompanion({
    pet, icon, runtime, secure, smoke, showPanel:!smoke || checkShortcuts || checkPerch, tint:()=>currentTint,
    settings:currentSettings,changeSettings:applyDaily,
    changeGarden(edit){
      grow();
      return garden.change(edit);
    },
    available:()=>ready && !locked && !suspended && !quitting && !quiet && !initialSceneTimer,
    respond(result) {
      if(result.meal && (!idle || drag || perch.active || quiet || codex.state.busy))return;
      perch.stop();
      stroll.refresh();
      const moved=result.action==='run'?stroll.run('chat'):result.action==='chicks' && stroll.chicks('chat');
      const direction = moved ? stroll.direction : 0;
      send({type:'reply', ...result, direction});
    }
  });
  pet.on('show',syncActivity);
  pet.on('hide',syncActivity);
  powerMonitor.on('lock-screen', () => { locked=true; menuOpen=false; syncActivity(); });
  powerMonitor.on('unlock-screen', () => { locked=false; suspended=false; syncActivity(); });
  powerMonitor.on('suspend', () => { suspended=true; menuOpen=false; syncActivity(); });
  powerMonitor.on('resume', () => {
    suspended=false;
    if (locked && ['active','idle'].includes(powerMonitor.getSystemIdleState(1))) locked=false;
    syncActivity();
  });
  pet.on('move', () => {
    if (!drag && !stroll.walking && !perch.active) { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); }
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
    return { manifest, pictures, palettes, nativeAlpha, ...currentSettings(),color:prefs.color, paused:prefs.paused,
      passthrough:prefs.through, motion:prefs.motion, bubbles:prefs.bubbles };
  });
  ipcMain.on('pet:shape', (e, rects) => {
    if (!isPet(e) || !nativeAlpha || !Array.isArray(rects) || !rects.length || rects.length > 256) return;
    if (!rects.every(r => r && [r.x,r.y,r.width,r.height].every(Number.isSafeInteger) &&
      r.x >= 0 && r.y >= 0 && r.width > 0 && r.height > 0 && r.x+r.width <= 1024 && r.y+r.height <= 1024)) return;
    pet.setShape(rects);
  });
  ipcMain.on('pet:failed', (e, message) => { if (isPet(e)) fail(message); });
  ipcMain.on('pet:tint', (e, key) => {
    if (!isPet(e) || typeof key !== 'string' || !Object.hasOwn(palettes,key)) return;
    currentTint = key;
    if (tray && !tray.isDestroyed()) tray.setImage(nativeImage.createFromPath(colorIcon(key)));
    cottage.tint(key);
  });
  ipcMain.on('pet:idle', (e, value) => { if (isPet(e) && idle !== !!value) { idle = !!value; stroll.refresh(); } });
  ipcMain.on('pet:run', (e,key) => {
    if (!isPet(e) || !['run','chicks'].includes(key) || !['auto',key].includes(prefs.motion))return;
    if(key==='chicks')stroll.chicks(prefs.motion);
    else stroll.run(prefs.motion);
  });
  ipcMain.on('pet:over', (e, value) => { if (isPet(e)) watchHover(!!value); });
  ipcMain.on('pet:drag', (e, phase, offset) => { if (isPet(e)) dragWindow(phase,offset); });
  ipcMain.on('pet:menu', e => { if (isPet(e)) openMenu(false); });
  const shortcuts = require('./shortcuts.cjs')({
    pet, windows:nativeAlpha,
    enabled:()=>ready && !quitting && !locked && !suspended && !prefs.through && pet.isVisible(),
    cancelGesture:()=>{ releaseInput(); stroll.refresh(); },
    openPanel
  });
  ipcMain.on('pet:panel', (e, page) => { if (isPet(e)) shortcuts.open(page); });
  ipcMain.once('pet:ready', e => {
    if (!isPet(e)) return;
    ready = true;
    syncMouse();
    const image = nativeImage.createFromPath(colorIcon(prefs.color));
    if (image.isEmpty()) return fail('无法读取托盘图标');
    tray = new Tray(image);
    tray.setToolTip('祝尼魔  ·  单击显示或隐藏，右键打开菜单');
    tray.on('click', visibility);
    tray.on('right-click', () => openMenu(true));
    server = require('./signals.cjs').listen(forward, err => console.warn(err.message));
    codex.update(prefs.codex,prefs.typing);
    watchScene();
    if(!smoke){dailyTick();dailyTimer=setInterval(()=>{dailyTick();grow();},15000);}
    cottage.check();
    if (smoke) {
      require('./smoke.cjs')({pet, openPanel, cottage, menu, send, manifest,
        daily:{updateScene,dailyTick,perch,visit,applyDaily,currentSettings,surroundings,forward,dragWindow,garden},
        inspect: () => ({idle, over, ready, drag:!!drag, locked, suspended, menuOpen, panel:!!cottage.panel,
          codexBusy:codex.state.busy, visible:pet.isVisible(), paused:prefs.paused,
          wander:prefs.wander, walking:stroll.walking, bounds:pet.getBounds()}),
        pointer: point => { testPointer = point; }, rest: ms => { testRest = ms; }})
        .then(() => app.quit()).catch(fail);
    } else show();
  });
  return pet.loadFile(path.join(__dirname, 'index.html'));
}

if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; garden.tick(false); clearInterval(hoverTimer); clearInterval(dailyTimer); clearTimeout(initialSceneTimer); stopWatch?.(); perch.stop(); cottage?.close(); stroll.stop(); save(); codex.close(); server?.close(); tray?.destroy(); });
  app.whenReady().then(setup).catch(fail);
  if (smoke) setTimeout(() => fail('启动自检超时'), 90000).unref();
}
