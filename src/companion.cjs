'use strict';

const {app,BrowserWindow,ipcMain,screen} = require('electron');
const path = require('node:path');
const {createMemos} = require('./memos.cjs');
const {createMeals} = require('./meals.cjs');
const {replyTo} = require('./replies.cjs');
const {bodyHeight} = require('./placement.cjs');
const palettes = require('../assets/palettes.json');
const manifest = require('../assets/junimo/manifest.json');

function createCompanion({pet,icon,runtime,secure,tint,respond,available,smoke,showPanel = !smoke,settings,changeSettings,changeGarden}) {
  const memos = createMemos(app.getPath('userData'));
  const meals = createMeals(app.getPath('userData'));
  let panel, notice, page = 'chat', timer, dismissTimer, closed = false, pending = [];
  let stretch=0, showingBreak=false;
  const active = win => win && !win.isDestroyed();
  const send = (win,type,data) => {
    if (active(win) && !win.webContents.isLoadingMainFrame()) win.webContents.send('desk:event',{type,data});
  };
  function position(width,height,clearance=0) {
    const r = pet.getBounds();
    const a = screen.getDisplayMatching(r).workArea;
    const left = r.x-width-16;
    return {
      x:Math.max(a.x,Math.min(left >= a.x ? left : r.x+r.width+16,a.x+a.width-width-12)),
      y:Math.max(a.y,Math.min(Math.max(a.y+clearance,r.y+r.height-height),a.y+a.height-height-12))
    };
  }
  function create(isNotice) {
    const width = isNotice ? 348 : 432;
    const petRect=pet.getBounds();
    const area=screen.getDisplayMatching(petRect).workArea;
    const clearance=isNotice?0:bodyHeight(petRect)+4;
    const height = isNotice ? 188 : Math.max(490,Math.min(636,area.height-64-clearance));
    const win = new BrowserWindow({
      width,height,...position(width,height+(isNotice ? 0 : 38),clearance),useContentSize:true,
      show:false, title:isNotice ? '祝尼魔提醒' : '祝尼魔小屋', backgroundColor:'#fffaf0',
      autoHideMenuBar:true, icon, resizable:!isNotice, frame:!isNotice,
      alwaysOnTop:isNotice || pet.isAlwaysOnTop(), skipTaskbar:isNotice,
      ...(isNotice ? {} : {minWidth:370,minHeight:490}),
      webPreferences:runtime('panel-preload.cjs')
    });
    win.removeMenu();
    secure(win);
    win.loadFile(path.join(__dirname,isNotice ? 'notice.html' : 'panel.html')).catch(err => {
      if (active(win)) { console.warn(err.message); win.destroy(); }
    });
    return win;
  }
  function present(win) {
    if (!showPanel || closed || !active(win) || win!==panel) return;
    if (win.isMinimized()) win.restore();
    // Windows may apply SW_HIDE to the first ShowWindow even though Electron
    // emits "show" and "focus". Check the actual visibility before focusing.
    win.show();
    if (!win.isVisible()) win.show();
    win.moveTop();
    win.focus();
    win.webContents.focus();
  }
  function open(next) {
    const existing = active(panel);
    // Preserve the active tab and drafts unless a shortcut or reminder requests a page.
    if (!existing || next !== undefined) {
      page = ['memos','preferences','food'].includes(next) ? next : 'chat';
      if (existing) send(panel,'page',page);
    }
    if (existing) {
      present(panel);
      return panel;
    }
    const win = panel = create(false);
    win.once('ready-to-show', () => present(win));
    win.once('closed', () => { if (panel===win) panel = null; });
    return win;
  }
  function dismiss() {
    clearTimeout(dismissTimer);
    if (active(notice)) notice.close();
    notice = null;
    pending = [];
    showingBreak=false;
  }
  function check() {
    clearTimeout(timer);
    if (closed || !available()) return;
    try {
      const remaining = memos.list().filter(m => !m.done && m.remindAt !== null && m.notifiedAt === null)
        .sort((a,b)=>a.remindAt-b.remindAt);
      const delay = remaining.length?remaining[0].remindAt-Date.now():Infinity;
      if (delay>0 && (!stretch || active(notice))) {
        if (remaining.length)timer = setTimeout(check,Math.min(60000,delay));
        return;
      }
      if (active(notice)) {
        if (pending.some(m=>m.id===remaining[0].id)) return;
        dismiss();
      }
      showingBreak=delay>0 && !!stretch;
      pending = showingBreak?[]:memos.due();
      if (!showingBreak && !pending.length) { timer=setTimeout(check,1000); return; }
      const win = notice = create(true);
      win.once('closed', () => {
        if (notice===win) {
          clearTimeout(dismissTimer);
          notice=null; pending=[];
          if (!closed) { clearTimeout(timer); timer=setTimeout(check,1000); }
        }
      });
    } catch (err) {
      console.warn(err.message);
      timer=setTimeout(check,60000);
    }
  }
  function refresh() {
    send(panel,'refresh');
    check();
  }
  function changed(id) {
    if (pending.some(item=>item.id===id)) dismiss();
    refresh();
  }

  ipcMain.handle('desk:request', (e, type, data) => {
    const isPanel = active(panel) && e.sender===panel.webContents;
    const isNotice = active(notice) && e.sender===notice.webContents;
    if (!isPanel && !isNotice) return;
    try {
      if (isNotice) {
        if (type==='notice') return {items:pending, tint:tint(),stretch:showingBreak?stretch:0};
        if (type==='shown' && available()) {
          if (!smoke) {
            // On Windows a focused, topmost cottage can cover a newly shown
            // inactive window. Raise the reminder without stealing input.
            notice.showInactive();
            notice.moveTop();
          }
          if(showingBreak)stretch=0;
          else memos.ack(pending.map(m=>m.id));
          send(panel,'refresh');
          respond({action:showingBreak?'yawn':'wave',file:manifest.states.NOTIFICATION.file});
          // Schedule the next reminder even when this one stays on screen.
          dismissTimer = setTimeout(() => { dismiss(); check(); },30000);
          check();
          return true;
        }
        if (type==='open') open(showingBreak?'preferences':'memos');
        if (['open','dismiss'].includes(type)) {
          if (showingBreak)stretch=0;
          dismiss();
          check();
        }
        return;
      }
      switch (type) {
        case 'init': return {tint:tint(), palettes, images:manifest.images,...settings()};
        case 'preferences': changeSettings(data); return true;
        case 'garden': return changeGarden(data);
        case 'ready':
          // A second shortcut can change the requested tab during image decoding.
          if (!panel.isVisible() && !panel.isMinimized()) present(panel);
          return page;
        case 'say': {
          const result = replyTo(data);
          respond(result);
          return result;
        }
        case 'list': return memos.list();
        case 'meal-list': return meals.list();
        case 'meal-add': return meals.add(data);
        case 'meal-rename': return meals.rename(data?.oldName,data?.newName);
        case 'meal-remove': return meals.remove(data);
        case 'meal-default': return meals.saveDefault();
        case 'meal-reset': return meals.reset();
        case 'meal-spin': return meals.spin();
        case 'meal-done':
          respond({action:'apple',file:manifest.states.HOVER.file,meal:true});
          return true;
        case 'save': {
          if (typeof data?.text==='string' && data.text.length>4000) throw new Error('备忘录最多 4000 个字符。');
          const saved=memos.save(data);
          changed(saved.id);
          return saved;
        }
        case 'remove': {
          const removed = memos.remove(data);
          changed(data);
          return removed;
        }
      }
    } catch (err) { return {error:err.message}; }
  });
  return {
    open,check,
    daily:data=>send(panel,'daily',data),
    garden:data=>send(panel,'garden',data),
    stretch(minutes){
      if (!minutes && !stretch && !showingBreak) return;
      stretch=minutes;
      if(!minutes && showingBreak)dismiss();
      check();
    },
    tint:key => send(panel,'tint',key),
    sleep() { clearTimeout(timer); dismiss(); },
    close() { closed=true; clearTimeout(timer); dismiss(); ipcMain.removeHandler('desk:request'); },
    get notice() {return notice;}, get panel(){return panel;}
  };
}
module.exports={createCompanion};
