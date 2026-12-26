'use strict';
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {screen}=require('electron');
async function until(fn,name,limit=6000){
  const end=Date.now()+limit;
  while(!await fn()){
    if(Date.now()>end)throw Error('Timed out '+name);
    await wait(40);
  }
}
module.exports=async({pet,daily,openPanel,option,js,capture,cottage,inspect,pointer})=>{
  const {dailyTick,updateScene,currentSettings,perch,applyDaily}=daily;
  const area=screen.getPrimaryDisplay().workArea;
  const {width,height}=pet.getBounds();
  const label=async name=>until(async()=>await js("document.querySelector('canvas').dataset.action")===name,name);
  const visit=name=>option('找个地方歇脚').submenu.items.find(i=>i.label===name);
  const motion=name=>option('待机动作').submenu.items.find(i=>i.label===name).click();
  pointer({x:-9999,y:-9999});
  pet.setPosition(area.x+90,area.y+40);
  pet.showInactive();
  await wait(200);
  for(const [name,key] of [['打哈欠','yawn'],['打滚','roll'],['发呆','daze']]){
    motion(name); await label(key); await wait(200);
    await capture(pet,key+'.png');
  }
  motion('安静待机');
  applyDaily({seasons:true,holidays:true,explore:true});
  const panel=openPanel('preferences');
  const ui=code=>panel.webContents.executeJavaScript(code);
  await until(()=>ui('document.body?.dataset.ready==="true"'),'settings page');
  assert(await ui("!document.querySelector('#preferences').hidden"));
  assert(await ui("document.querySelector('#error').hidden"));
  await capture(panel,'preferences.png');
  await ui("document.getElementById('weights-tab').click()");
  assert.equal(await ui("document.querySelectorAll('#sliders input').length"),11);
  await ui("(()=>{const x=document.getElementById('chance-roll');x.value=0;x.dispatchEvent(new Event('change'))})()");
  await until(()=>currentSettings().daily.weights.roll===0,'weight save');
  await capture(panel,'weights.png');
  await ui("document.getElementById('reset-weights').click()");
  await until(()=>currentSettings().daily.weights.roll===5,'weight reset');
  const stamp=Date.now();
  const date=new Date(stamp);
  const birthday=[date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
  applyDaily({birthday});
  assert.equal(currentSettings().calendar.key,'birthday');
  await wait(150);
  await capture(pet,'birthday.png');
  assert(await js("(()=>{const c=document.querySelector('canvas');return c.getContext('2d').getImageData(0,0,c.width,Math.floor(c.height/3)).data.some(x=>x!==0)})()"));
  console.log('Daily gestures, preferences, 11 weights, birthday and seasonal drawing OK');
  const win={id:1,x:area.x+120,y:area.y+height+100,width:width*3,height:240};
  assert(!visit('爬上窗口').enabled);
  updateScene({window:win});
  assert(visit('爬上窗口').enabled);
  visit('爬上窗口').click();
  await label('climb'); await capture(pet,'climbing.png');
  await label('stand');
  assert(Math.abs(pet.getBounds().y+height-win.y)<=1);
  updateScene({window:{...win,y:win.y+15}});
  await until(()=>Math.abs(pet.getBounds().y+height-win.y-15)<=1,'window following');
  updateScene({});
  await until(()=>!perch.active,'window closed');
  visit('坐在任务栏').click();
  await label('sit');
  const gap=pet.getBounds().y+height-area.y-area.height;
  assert(gap>=-1 && gap<=Math.round(height*3/37)+1);
  await capture(pet,'sit.png');
  visit('回到桌面').click();
  assert(!perch.active);
  assert(pet.getBounds().y+height<=area.y+area.height+1);
  console.log('Climbing, moving window, disappearing window and taskbar sitting OK');
  updateScene({quiet:true,fullscreen:true});
  assert(!inspect().visible);
  dailyTick(stamp,0);
  for(let i=1;i<=45;i++)dailyTick(stamp+i*60000,0);
  await wait(120);assert(!cottage.notice);
  updateScene({quiet:false});
  await until(()=>cottage.notice && !cottage.notice.webContents.isLoadingMainFrame() &&
    cottage.notice.webContents.executeJavaScript("document.body.dataset.ready==='true' && document.querySelector('#due')?.textContent.includes('45')"),'deferred reminder');
  assert(inspect().visible);
  await capture(cottage.notice,'stretch.png');
  await cottage.notice.webContents.executeJavaScript("document.getElementById('dismiss').click()");
  await until(()=>!cottage.notice,'dismiss');
  cottage.check();
  assert(!cottage.notice,'acknowledged reminder must stay dismissed');
  updateScene({quiet:true,meeting:true});
  await ui("window.cottage.request('save',{text:'提醒测试',remindAt:Date.now()+200})");
  await wait(350);
  assert(!cottage.notice);
  updateScene({});
  await until(()=>cottage.notice && !cottage.notice.webContents.isLoadingMainFrame() &&
    cottage.notice.webContents.executeJavaScript("document.body.dataset.ready==='true' && document.querySelector('#due')?.textContent==='提醒测试'"),'deferred memo');
  await cottage.notice.webContents.executeJavaScript("document.getElementById('dismiss').click()");
  await until(()=>!cottage.notice,'dismiss memo');
  pet.hide();updateScene({quiet:true,meeting:true});updateScene({});
  assert(!inspect().visible);
  console.log('Focus suppression, manual hidden state and deferred stretch reminder OK');
};
