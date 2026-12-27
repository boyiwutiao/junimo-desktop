'use strict';
// Exercise actual Chromium canvases & native menus in a temporary profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { signal } = require('./signals.cjs');
const colors = require('../assets/palettes.json');
module.exports = async ({pet, menu, send, openPanel, cottage, manifest, pointer, inspect, rest,daily}) => {
  const js = code => pet.webContents.executeJavaScript(code);
  const state = () => js('junimo.state');
  const expected = async (key, timeout=1500) => {
    const end = Date.now() + timeout;
    while (Date.now() < end && await state() !== key) await wait(25);
    assert.equal(await state(), key);
  };
  const out = process.env.JUNIMO_CAPTURE;
  const capture = async (win, file) => {
    if (!out) return;
    await win.webContents.capturePage();
    await wait(300);
    fs.writeFileSync(path.join(out,file), (await win.webContents.capturePage()).toPNG());
  };
  assert.equal(await state(), 'SLEEP');
  assert(pet.isAlwaysOnTop());
  const option = label => menu().items.find(m => m.label === label);
  const autoWalk = () => option('待机随机走动').click();
  assert(option('待机随机走动').checked);
  autoWalk();
  if(process.argv.includes('--check-farm')) {
    return require('./check-farm.cjs')({pet,daily,openPanel,option,js,capture,cottage,pointer,send});
  }
  if(process.argv.includes('--check-food')) {
    daily.applyDaily({seasons:true,breakMinutes:0});
    daily.dailyTick(new Date(2026,6,10,12).getTime(),0);
    return require('./check-food.cjs')({option,cottage,capture});
  }
  if(process.argv.includes('--check-perch')) {
    return require('./check-perch.cjs')({pet,daily,option,js,capture,cottage,inspect,pointer});
  }
  if(process.argv.includes('--check-daily')) {
    return require('./check-daily.cjs')({pet,daily,openPanel,option,js,capture,cottage,inspect,pointer});
  }
  if (!require('electron').app.isPackaged && process.argv.includes('--check-alpha')) {
    return require('../tools/alpha-check.cjs')({pet, option, send});
  }
  if (process.argv.includes('--cottage-only')) {
    daily.applyDaily({seasons:true,breakMinutes:0});
    daily.dailyTick(new Date(2026,3,10,12).getTime(),0);
    return require('./check-panel.cjs')({openPanel,cottage,capture,action:()=>js('document.querySelector("canvas").dataset.action')});
  }
  // Synthetic drag input must not overlap real mouse traffic on the desktop.
  const {screen} = require('electron');
  const [width,height] = pet.getSize();
  function moveAwayFromCursor() {
    const cursor = screen.getCursorScreenPoint();
    const area = screen.getPrimaryDisplay().workArea;
    pet.setPosition(area.x + (cursor.x > area.x+area.width/2 ? 24 : area.width-width-24),
      area.y + (cursor.y > area.y+area.height/2 ? 24 : area.height-height-24));
  }
  moveAwayFromCursor();
  pet.showInactive();
  await wait(150);
  if (process.argv.includes('--check-shortcuts')) {
    // Exercise the actual renderer/IPC route. Direct openPanel() calls would
    // miss a dropped modifier, a hidden native window or a misplaced focus.
    const until = async (condition, label) => {
      const end = Date.now()+5000;
      while (!await condition()) {
        if (Date.now()>end) throw Error('Timed out: '+label);
        await wait(40);
      }
    };
    const tab = async id => {
      await until(()=>cottage.panel?.isVisible() && !cottage.panel.isMinimized() &&
        !cottage.panel.webContents.isLoadingMainFrame() &&
        cottage.panel.webContents.executeJavaScript(`document.body?.dataset.ready==='true' &&
          !document.getElementById('${id}').hidden`),id+' visible');
      assert(!inspect().drag);
    };
    const tap = async (key,late=false) => {
      const {x,y,width,height}=pet.getBounds();
      const point={x:Math.floor(width/2),y:Math.floor(height*0.74)};
      pointer({x:x+point.x,y:y+point.y});
      for(const type of ['mouseMove','mouseDown','mouseUp']) {
        const modifiers=late && type!=='mouseUp' ? [] : [key];
        if (type==='mouseDown') modifiers.push('leftButtonDown');
        pet.webContents.sendInputEvent({type,...point,button:'left',clickCount:1,modifiers});
        await wait(45);
      }
    };
    option('窗口置顶').click();
    option('桌宠大小').submenu.items[0].click();
    send({type:'event',name:'request-start'});
    await wait(220);
    await tap('shift');
    await tab('chat');
    const panel=cottage.panel;
    const inside=code=>panel.webContents.executeJavaScript(code);
    await until(()=>inside("document.hasFocus() && document.activeElement.id==='message'"),'chat focus');
    await panel.webContents.insertText('抱苹果');
    for (const type of ['keyDown','keyUp']) panel.webContents.sendInputEvent({type,keyCode:'Enter'});
    await until(()=>inside("document.querySelectorAll('.sticker').length===1"),'sticker reply');
    assert(await js('junimo.busy'));
    panel.minimize();
    await until(()=>panel.isMinimized(),'minimized');
    await tap('control');
    await tab('memos');
    panel.minimize();
    await until(()=>panel.isMinimized(),'minimized memos');
    option('祝尼魔小屋').click();
    await tab('memos');
    assert.equal(cottage.panel,panel);
    await tap('shift',true);
    await tab('chat');
    assert.equal(cottage.panel,panel);
    assert.equal(await inside("document.querySelectorAll('.sticker').length"),1);
    assert(await inside("document.querySelector('.speech').offsetWidth > document.querySelector('.speech').offsetHeight"));
    pointer({x:-5000,y:-5000});
    const start=pet.getPosition();
    await inside("window.cottage.request('say','跑起来')");
    await until(()=>inspect().walking,'chat dash');
    await wait(700);
    assert.notDeepEqual(pet.getPosition(),start);
    await until(()=>!inspect().walking,'end of short run');
    const end=pet.getPosition();
    const distance=Math.hypot(end[0]-start[0],end[1]-start[1]);
    assert(distance>=87 && distance<=93,'Mini dash '+distance);
    console.log('Chat dash moved',distance.toFixed(1),'DIP with automatic wandering off');
    panel.destroy();
    for (const label of ['和祝尼魔说话…','备忘录…','今天吃什么…','设置…']) assert(!option(label));
    option('祝尼魔小屋').click();
    await tab('chat');
    const other = cottage.panel;
    assert(pet.isFocusable());
    // Hand focus to another window without selecting a menu command.
    await js("window.desktop.menu()");
    await until(()=>inspect().menuOpen,'pet menu opened');
    await wait(160);
    other.focus();
    await until(()=>!inspect().menuOpen,'menu dismissed by focus loss');
    assert(!inspect().drag);
    const [sx,sy]=pet.getPosition();
    const dx=sx>180 ? -120 : 120;
    pointer({x:sx+42,y:sy+82});
    const mouse=(type,x,pressed)=>pet.webContents.sendInputEvent({type,x,y:82,
      button:'left',clickCount:1,modifiers:pressed?['leftButtonDown']:[]});
    mouse('mouseDown',42,true);
    await until(()=>inspect().drag,'drag after dismiss');
    pointer({x:sx+42+dx,y:sy+82});
    mouse('mouseMove',42+dx,true);
    await wait(90);
    mouse('mouseUp',42,false);
    await until(()=>!inspect().drag,'released drag');
    assert(Math.abs(pet.getPosition()[0]-sx-dx)<=1,'drag across the mini window boundary');
    console.log('Menu focus loss and cross-boundary mini drag OK');
    console.log('Shift click, input, reply, minimized Ctrl click, late Shift, menu and Codex work OK');
    return;
  }
  const dims = await js('[innerWidth,innerHeight]');
  console.log('BrowserWindow size', dims);
  assert(Math.abs(dims[0] - 131) <= 1 && Math.abs(dims[1] - 173) <= 1);
  const choices = menu().items.find(e => e.label==='切换颜色').submenu.items;
  assert.equal(choices.length,13);
  send({type:'pause',value:true});
  const sample = () => js(`(() => {
    const c=document.querySelector('canvas');
    const g=c.getContext('2d');
    const sample=(x,y)=>[...g.getImageData(Math.floor(c.width/2+(x-10)*c.height/37),Math.floor(y*c.height/37),1,1).data];
    return {corner:sample(0,0), body:sample(9.5,27.5), fill:sample(5.5,6.5), cheek:sample(6.5,31.5)};
  })()`);
  const choose = (section,label) => option(section).submenu.items.find(item => item.label === label).click();
  const action = () => js('document.querySelector("canvas").dataset.action');
  const balloon = async expectedAlpha => {
    await wait(60);
    assert.equal((await sample()).fill[3],expectedAlpha);
  };
  await balloon(0);
  choose('气泡显示','始终显示');
  await balloon(255);
  choose('气泡显示','仅任务时显示');
  send({type:'set',state:'HOVER'});
  await balloon(0);
  send({type:'set',state:'THINKING'});
  await balloon(255);
  choose('气泡显示','始终隐藏');
  await balloon(0);
  choose('气泡显示','互动和任务时显示');
  send({type:'set',state:'HOVER'});
  await balloon(255);
  for (const [i,palette] of Object.values(colors).entries()) {
    choices[i].click();
    await wait(25);
    const pixels = await sample();
    assert.equal(pixels.corner[3], 0);
    assert.deepEqual(pixels.body, [...Buffer.from(palette.body.slice(1),'hex'),255]);
    assert.deepEqual(pixels.fill,[255,255,255,255]);
    assert.deepEqual(pixels.cheek,[214,145,225,255]);
  }
  console.log('12 colors, white bubble, cheek and transparent margin OK');
  choose('气泡显示','点击、摸头和任务时显示');
  await balloon(0);
  for (const key of Object.keys(manifest.states)) {
    assert(await js('junimo.setState(' + JSON.stringify(key) + ')'));
    assert.equal(await state(),key);
  }
  choices[1].click();
  send({type:'set',state:'SUCCESS_HEART'});
  await expected('SUCCESS_HEART');
  await capture(pet,'electron-pet.png');
  send({type:'pause',value:false});
  send({type:'set',state:'SLEEP'});
  await expected('SLEEP');
  const highestPixel = () => js(`(() => {
    const c = document.querySelector('canvas');
    const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    for (let i=3;i<pixels.length;i+=4) if (pixels[i]) return Math.floor(i/(c.width*4))*37/c.height;
  })()`);
  for (const label of ['蹦跳','挥手','跳舞','安静待机']) {
    choose('待机动作',label);
    await wait(390);
    assert.equal(await state(),'SLEEP');
    assert(option('待机动作').submenu.items.some(entry => entry.label===label && entry.checked));
    const top = await highestPixel();
    assert(label === '蹦跳' ? top>14 && top<18 : top>18 && top<22,label+' '+top);
  }
  console.log('Bubble visibility, idle actions and jump height OK');
  const anchored = pet.getPosition();
  for (const [label,key] of [['趴下睡觉','nap'],['抱苹果','apple'],['举起宝物','treasure'],
    ['转圈圈','spin'],['奔跑','run']]) {
    choose('待机动作',label);
    await wait(660);
    assert.equal(await state(),'SLEEP');
    assert.equal(await action(),key);
    if (key==='run') assert.notDeepEqual(pet.getPosition(),anchored,'A requested run should cover some ground');
    else assert.deepEqual(pet.getPosition(),anchored,'Disabled walking must preserve the anchor');
    const top = await highestPixel();
    assert(key === 'treasure' ? top > 9 && top < 14 : key === 'nap' ? top >= 23 : top > 17,label+' '+top);
  }
  console.log('All five new daily actions, including a moving run OK');
  choose('待机动作','跳舞');
  await wait(185);
  pet.setPosition(...anchored);
  choices.at(-1).click();
  assert(await signal('request-start',{id:'sample'}));
  await expected('THINKING');
  choose('待机动作','随机小动作');
  await balloon(255);
  assert(await js('junimo.busy'));
  assert.equal(await action(),'work');
  await js("junimo.dispatch('mouseenter');junimo.dispatch('mouseleave')");
  assert(await signal('request-progress',{id:'sample'}));
  await expected('INPUT');
  assert.equal(await action(),'work');
  await expected('THINKING');
  assert.equal(await js('document.querySelector("canvas").dataset.color'),'purple');
  assert(await signal('request-success',{id:'sample',smile:true}));
  await expected('SUCCESS_SMILE');
  assert(await signal('reset'));
  await expected('SLEEP');
  choices[0].click();
  console.log('11 states, loop, color cycle and named pipe OK');
  moveAwayFromCursor();
  const offset = Math.round((width-93)/2);
  const point = (type, x=45, y=125, pressed=false) =>
    pet.webContents.sendInputEvent({type, x:x+offset, y, button:'left', clickCount:1,
      modifiers: pressed ? ['leftButtonDown'] : []});
  const tap = async () => {
    point('mouseDown', 45, 125, true);
    await wait(40);
    point('mouseUp');
    await wait(50);
  };
  const [px,py] = pet.getPosition();
  pointer({x:px+45+offset,y:py+125});
  point('mouseMove');
  await expected('HOVER');
  await balloon(0);
  for (const x of [34,46,58,46,34]) {
    point('mouseMove',x,120);
    await wait(45);
  }
  assert.equal(await action(),'pet');
  await balloon(255);
  assert.equal(await js('junimo.busy'),false);
  await wait(1450);
  await balloon(0);
  console.log('Quiet hover and deliberate head strokes OK');
  await tap();
  await expected('QUESTION');
  await tap();
  await tap();
  await expected('NOTIFICATION');
  // A lock without pointerup or pointerleave used to leave both processes
  // permanently holding a drag. Exercise the same callbacks without locking Windows.
  const {powerMonitor} = require('electron');
  await js("junimo.setState('HOVER')");
  point('mouseDown',45,125,true);
  await wait(90);
  assert(inspect().drag);
  powerMonitor.emit('lock-screen');
  powerMonitor.emit('suspend');
  await wait(90);
  assert(!inspect().drag && !inspect().over && inspect().locked && inspect().suspended);
  powerMonitor.emit('resume');
  powerMonitor.emit('unlock-screen');
  await wait(150);
  assert(!inspect().drag && !inspect().over && !inspect().locked && !inspect().suspended);
  point('mouseUp');
  point('mouseMove');
  await expected('HOVER');
  await tap();
  await expected('QUESTION');
  await tap();
  await tap();
  await expected('NOTIFICATION');
  console.log('Missing button-up, lock, suspend, resume, unlock and click recovery OK');
  await js("junimo.setState('HOVER')");
  await js(`window.trace=[];for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture']) {
    document.addEventListener(type, e=>trace.push([type,e.clientX,e.clientY,e.screenX,e.screenY,e.buttons]));
  }`);
  const [left, top] = pet.getPosition();
  pointer({x:left+45+offset,y:top+125});
  point('mouseDown', 45, 125, true);
  await wait(75);
  pointer({x:left+57+offset,y:top+132});
  point('mouseMove', 57, 132, true);
  await wait(80);
  assert(await js("document.querySelector('canvas').classList.contains('drag')"), JSON.stringify(await js('window.trace')));
  assert.equal(await action(),'carry');
  point('mouseUp', 57,132);
  await wait(350);
  assert.equal(await action(),'land');
  await wait(530);
  assert.equal(await action(),'land','finishing the landing with a seated leg swing');
  await wait(1800);
  assert.notEqual(await action(),'land');
  const [x,y] = pet.getPosition();
  assert(Math.abs(x-left-12)<=1 && Math.abs(y-top-7)<=1, 'Window must follow the drag');
  console.log('Window moved by', x-left, y-top);
  const through = () => menu().items.find(m => m.label==='点击穿透').click();
  through();
  await wait(100);
  pointer({x:left+45+offset,y:top+125});
  point('mouseDown',45,125,true);
  await wait(75);
  pointer({x:left+57+offset,y:top+132});
  point('mouseMove',57,132,true);
  await wait(80);
  point('mouseUp',57,132);
  await wait(100);
  assert.deepEqual(pet.getPosition(), [x,y]);
  through();
  await wait(75);
  point('mouseMove');
  await expected('HOVER');
  point('mouseMove',1,1);
  await expected('SLEEP');
  console.log('Pointer enter, single/double click, drag threshold and leave OK');
  await require('./check-panel.cjs')({openPanel,cottage,capture,action});
  assert(await signal('request-start',{id:'failure'}));
  await expected('THINKING');
  assert(await signal('request-error',{id:'failure'}));
  await expected('ERROR');
  await expected('SLEEP',2400);

  // Only the smoke profile is writable. Never seed, modify or test against
  // real Codex databases.
  const {app} = require('electron');
  const tmp = app.getPath('userData');
  assert(path.basename(tmp).startsWith('junimo-check-'));
  const {DatabaseSync} = require('node:sqlite');
  const history = new DatabaseSync(path.join(tmp,'thread_history_1.sqlite'));
  const threads = new DatabaseSync(path.join(tmp,'state_1.sqlite'));
  history.exec('CREATE TABLE thread_turns(thread_id,turn_id,root_turn_id,status,started_at,completed_at)');
  threads.exec("CREATE TABLE threads(id,thread_source,originator,archived);" +
    "INSERT INTO threads VALUES('fixture','user','Codex Desktop',0), ('helper','subagent','Codex Desktop',0)");
  const submenu = () => menu().items.find(m => m.label==='Codex 联动').submenu.items;
  const start = turn => history.prepare("INSERT INTO thread_turns VALUES('fixture', ?, ?, 'inProgress',unixepoch(),NULL)").run(turn,turn);
  const end = status => history.prepare("UPDATE thread_turns SET status=?,completed_at=unixepoch() WHERE status='inProgress'").run(status);
  try {
    const toggle = () => submenu().find(m => m.label==='启用联动').click();
    start('first');
    toggle();
    await expected('THINKING');
    assert(submenu().some(m => m.label==='任务 · 生成中'));
    send({type:'event',name:'input',detail:{source:'codex'}});
    await expected('INPUT');
    history.exec("INSERT INTO thread_turns VALUES('helper','child','child','failed',unixepoch(),unixepoch())");
    await wait(240);
    assert.equal(await state(),'INPUT');
    end('completed');
    await expected('SUCCESS_HEART');
    start('second');
    await expected('THINKING');
    end('failed');
    await expected('ERROR');
    start('third');
    await expected('THINKING');
    end('interrupted');
    await expected('SLEEP');
    start('last');
    await expected('THINKING');
    toggle();
    await expected('SLEEP');
    console.log('Codex status adapter -> rendering, interruption and opt-out OK');
  } finally { history.close(); threads.close(); }

  const walking = () => js("document.querySelector('canvas').dataset.walking === 'true'");
  async function expectWalking(value, timeout = 1600) {
    const end = Date.now() + timeout;
    while (Date.now() < end && await walking() !== value) await wait(35);
    assert.equal(await walking(), value, JSON.stringify({
      ...inspect(), state:await state(), trace:await js('window.trace.slice(-6)')
    }));
  }
  async function assertStill(ms) {
    const position = pet.getPosition();
    await wait(ms);
    assert.deepEqual(pet.getPosition(),position);
    assert.equal(await walking(),false);
  }
  moveAwayFromCursor();
  point('mouseMove',-1500,-1500);
  const far = {x:-100000,y:-100000};
  pointer(far);
  await assertStill(650);
  // Exercise a real idle deadline with random animation enabled. The pet must
  // still accept input after sleeping and must start a walk without a leave.
  if (process.argv.includes('--long-idle')) {
    const [ix,iy] = pet.getPosition();
    pointer({x:ix+45+offset,y:iy+125});
    point('mouseMove');
    await expected('HOVER');
    await expected('SLEEP',25000);
    assert(!inspect().over);
    pointer(far);
    rest(4500); // Allow a random action to actually start before the first walk.
    autoWalk();
    const deadline=Date.now()+4300;
    while (await action()==='rest' && Date.now()<deadline) await wait(40);
    assert.notEqual(await action(),'rest');
    console.log('Idle action before walking',await action());
    await expectWalking(true,2700);
    rest(550);
    await wait(420);
    assert.notDeepEqual(pet.getPosition(),[ix,iy]);
    autoWalk();
    await expectWalking(false);
    choose('待机动作','趴下睡觉');
    await wait(850);
    assert.equal(await action(),'nap');
    point('mouseMove',45,145);
    await expected('HOVER');
    await tap();
    await expected('QUESTION');
    await tap();
    await tap();
    await expected('NOTIFICATION');
    point('mouseMove',-1500,-1500);
    await js("junimo.setState('SLEEP')");
    choose('待机动作','随机小动作');
    await wait(180);
    console.log('22-second idle timeout, coexistence, nap, single and double click OK');
  }
  autoWalk();
  const fromDash = pet.getPosition();
  choose('待机动作','奔跑');
  await expectWalking(true);
  await wait(400);
  assert.equal(await action(),'run');
  assert.notDeepEqual(pet.getPosition(),fromDash);
  assert(await signal('request-start',{id:'dash'}));
  await expected('THINKING');
  await expectWalking(false);
  assert.equal(await action(),'work');
  autoWalk();
  choose('待机动作','随机小动作');
  assert(await signal('reset'));
  await expected('SLEEP');
  moveAwayFromCursor();
  await assertStill(250);
  console.log('Desktop dash and interruption by work OK');
  const before = pet.getPosition();
  autoWalk();
  await expectWalking(true);
  await wait(420);
  const after = pet.getPosition();
  assert.notDeepEqual(after,before);
  assert.equal(await state(),'SLEEP',JSON.stringify(await js('window.trace.slice(-5)')));
  console.log('Idle walk moved window from',before,'to',after);
  pointer({x:after[0]-10,y:after[1]+70});
  await expectWalking(false);
  await assertStill(700);
  pointer(far);
  await expectWalking(true);
  const walkFrom = pet.getPosition();
  await expectWalking(false,5200);
  const walkTo = pet.getPosition();
  assert.notDeepEqual(walkTo,walkFrom);
  const edge = screen.getDisplayMatching(pet.getBounds()).workArea;
  assert(walkTo[0]>=edge.x && walkTo[1]>=edge.y &&
    walkTo[0]+width<=edge.x+edge.width && walkTo[1]+height<=edge.y+edge.height);
  await assertStill(220);
  await expectWalking(true);
  console.log('Completed a walk, rested and started again',walkFrom,walkTo);
  assert(await signal('input'));
  await expected('INPUT');
  await expectWalking(false);
  await assertStill(650);
  assert(await signal('reset'));
  await expected('SLEEP');
  await expectWalking(true);
  assert(await signal('request-start',{id:'walk-test'}));
  await expected('THINKING');
  await expectWalking(false);
  await assertStill(1000);
  assert(await signal('reset'));
  await expected('SLEEP');
  await expectWalking(true);
  option('暂停动画').click();
  await expectWalking(false);
  await assertStill(700);
  option('暂停动画').click();
  await expectWalking(true);
  autoWalk();
  await expectWalking(false);
  await assertStill(650);
  console.log('Approach, input, request, pause and idle walk toggle OK');
};
