'use strict';
// Exercise the real Windows helper, but only control this temporary pet and
// its own cottage. The optional Codex target is read-only.
const assert=require('node:assert/strict');
const {screen}=require('electron');
const {setTimeout:wait}=require('node:timers/promises');
const {bodyHeight}=require('./placement.cjs');

async function until(condition,label,limit=8500){
  const end=Date.now()+limit;
  while(!await condition()){
    if(Date.now()>end)throw Error('Timed out: '+label);
    await wait(60);
  }
}
module.exports=async({pet,daily,option,js,capture,cottage,pointer})=>{
  const {perch,forward,surroundings,dragWindow}=daily;
  const action=()=>js("document.querySelector('canvas').dataset.action");
  const visit=name=>option('找个地方歇脚').submenu.items.find(i=>i.label===name);
  const pixels=()=>js(`(()=>{
    const c=document.querySelector('canvas');
    const {width:w,height:h}=c;
    const data=c.getContext('2d').getImageData(0,0,w,h).data;
    let first=h, last=-1;
    for(let p=3; p<data.length;p+=4)if(data[p]){
      const y=Math.floor(p/(4*w));
      first=Math.min(first,y);
      last=Math.max(last,y);
    }
    return {first,last:last+1,dpr:devicePixelRatio};
  })()`);
  const settled=async(target,label)=>{
    await until(async()=>perch.active && await action()==='stand',label);
    await wait(180);
    const {pet:rect,area,win}=surroundings(target);
    assert(win,label+' window not found');
    const {first,last,dpr}=await pixels();
    assert(rect.y>=area.y);
    assert(Math.abs((win.y-rect.y)*dpr-last)<=1,label+' feet not at edge');
    assert(Math.abs((last-first)-bodyHeight(rect)*dpr)<=1.1,label+' clipped sprout or feet');
    console.log(label,'verified: gap',Math.round((win.y-area.y)*dpr),'physical px, visible sprite',last-first,'px, lift',perch.lift,'DIP');
  };
  pointer({x:-9999,y:-9999});
  option('桌宠大小').submenu.items.find(i=>i.label.startsWith('小号')).click();
  option('窗口置顶').click();
  const area=screen.getPrimaryDisplay().workArea;
  const rect=pet.getBounds();
  assert.equal(rect.height,111);
  pet.setPosition(area.x+90,area.y+110);
  pet.showInactive();
  await wait(550);
  if(process.argv.includes('--with-codex')){
    await until(()=>visit('爬上 Codex').enabled,'available Codex desktop window');
    visit('爬上 Codex').click();
    await settled('codex','Codex');
    await capture(pet,'codex-standing.png');
    forward('request-start',{id:'perch-test'});
    await until(()=>js("junimo.busy"),'Codex work');
    await wait(220);
    const {last,dpr}=await pixels(), at=surroundings('codex');
    assert(perch.active);
    assert(Math.abs((at.win.y-at.pet.y)*dpr-last)<=1);
    await capture(pet,'codex-working.png');
    forward('request-success',{id:'perch-test'});
    await wait(250);
    assert(perch.active);
    visit('回到桌面').click();
    assert(!pet.isAlwaysOnTop());
    forward('reset');
    await wait(1200);
    console.log('Codex work did not interrupt manual climb; original topmost flag restored');
  }
  const launch=visit('打开并爬上祝尼魔小屋');
  assert(launch?.enabled);
  launch.click();
  await until(()=>cottage.panel?.isVisible(),'visible test cottage');
  await settled('cottage','New cottage');
  const panel=cottage.panel;
  assert(visit('爬上祝尼魔小屋').enabled);
  panel.focus();
  await until(()=>visit('爬上窗口').enabled,'foreground window after cottage focus');
  const edge=surroundings('cottage').win;
  const [x,y]=panel.getPosition();
  panel.setPosition(x,y+area.y+bodyHeight(rect)-edge.y);
  await until(()=>perch.lift>=65,'near monitor top');
  await settled('cottage','Body-height gap');
  await capture(pet,'cottage-standing.png');
  const top=pet.getBounds().y;
  const lift=perch.lift;
  const offsetY=rect.height-lift-20;
  dragWindow('start',{x:42,y:offsetY});
  dragWindow('end');
  assert(perch.active,'press and release should keep the perch');
  const targetY=top+offsetY+145;
  pointer({x:pet.getBounds().x+42,y:targetY});
  dragWindow('start',{x:42,y:offsetY});
  dragWindow('move');
  assert(!perch.active);
  assert(Math.abs(pet.getBounds().y+rect.height-6-20-targetY)<=1,'loss of pointer anchor');
  dragWindow('end');
  assert(!pet.isAlwaysOnTop());
  pointer({x:-9999,y:-9999});
  panel.setPosition(x,panel.getPosition()[1]-4);
  await until(()=>!visit('爬上祝尼魔小屋').enabled,'insufficient room');
  panel.setPosition(x,y);
  await until(()=>visit('爬上祝尼魔小屋').enabled,'restored clearance');
  visit('爬上祝尼魔小屋').click();
  await settled('cottage','Existing cottage');
  panel.minimize();
  await until(()=>!perch.active,'minimized cottage');
  console.log('Native cottage selection, following, minimum gap, dragging and minimizing OK');
  visit('坐在任务栏').click();
  assert(pet.isAlwaysOnTop(),'temporary topmost during approach');
  await until(async()=>await action()==='settle','bounce before seating');
  assert(!perch.seated);
  assert(Math.abs(pet.getBounds().y+rect.height-area.y-area.height)<=1);
  await until(async()=>await action()==='sit','taskbar seat');
  panel.restore();
  panel.show();
  panel.focus();
  await until(()=>panel.isVisible() && !panel.isMinimized(),'ordinary window restored');
  // Sample a complete leg swing across foreground and minimize transitions.
  for(let i=0;i<13;i++){
    if(i===5)panel.minimize();
    if(i===9){panel.restore();panel.focus();}
    await wait(150);
    const {area,pet:rect}=surroundings();
    const {last,dpr}=await pixels();
    const overhang=last-(area.y+area.height-rect.y)*dpr;
    const legs=Math.min(area.bottomBar,Math.round(rect.height*3/37))*dpr;
    assert.equal(await action(),'sit');
    assert(pet.isAlwaysOnTop());
    assert(Math.abs(overhang-legs)<=1,'feet must hang below the ledge');
  }
  visit('回到桌面').click();
  assert(!pet.isAlwaysOnTop(),'release restores original topmost preference');
  console.log('Sitting, swinging feet, window focus changes and topmost restoration OK');
};
