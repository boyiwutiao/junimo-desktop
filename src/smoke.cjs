'use strict';
// Exercise actual Chromium canvases & native menus in a temporary profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { signal } = require('./signals.cjs');
const colors = require('../assets/palettes.json');
module.exports = async ({pet, menu, send, openDemo, manifest, pointer}) => {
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
    await wait(120);
    fs.writeFileSync(path.join(out,file), (await win.webContents.capturePage()).toPNG());
  };
  assert.equal(await state(), 'SLEEP');
  assert(pet.isAlwaysOnTop());
  pet.showInactive();
  await wait(150);
  const dims = await js('[innerWidth,innerHeight]');
  console.log('BrowserWindow size', dims);
  assert(Math.abs(dims[0] - 93) <= 1 && Math.abs(dims[1] - 173) <= 1);
  const choices = menu().items.find(e => e.label==='切换颜色').submenu.items;
  assert.equal(choices.length,13);
  send({type:'pause',value:true});
  const sample = () => js(`(() => {
    const c=document.querySelector('canvas');
    const g=c.getContext('2d');
    const sample=(x,y)=>[...g.getImageData(Math.floor(x*c.width/20),Math.floor(y*c.height/37),1,1).data];
    return {corner:sample(0,0), body:sample(9.5,27.5), fill:sample(5.5,6.5), cheek:sample(6.5,31.5)};
  })()`);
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
  choices.at(-1).click();
  assert(await signal('request-start',{id:'sample'}));
  await expected('THINKING');
  await js("junimo.dispatch('mouseenter');junimo.dispatch('mouseleave')");
  assert(await signal('request-progress',{id:'sample'}));
  await expected('INPUT');
  await expected('THINKING');
  assert.equal(await js('document.querySelector("canvas").dataset.color'),'purple');
  assert(await signal('request-success',{id:'sample',smile:true}));
  await expected('SUCCESS_SMILE');
  assert(await signal('reset'));
  await expected('SLEEP');
  choices[0].click();
  console.log('11 states, loop, color cycle and named pipe OK');
  const point = (type, x=45, y=125, pressed=false) =>
    pet.webContents.sendInputEvent({type, x, y, button:'left', clickCount:1,
      modifiers: pressed ? ['leftButtonDown'] : []});
  const tap = async () => {
    point('mouseDown', 45, 125, true);
    await wait(40);
    point('mouseUp');
    await wait(50);
  };
  point('mouseMove');
  await expected('HOVER');
  await tap();
  await expected('QUESTION');
  await tap();
  await tap();
  await expected('NOTIFICATION');
  await js("junimo.setState('HOVER')");
  await js(`window.trace=[];for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture']) {
    document.addEventListener(type, e=>trace.push([type,e.clientX,e.clientY,e.screenX,e.screenY,e.buttons]));
  }`);
  const [left, top] = pet.getPosition();
  pointer({x:left+45,y:top+125});
  point('mouseDown', 45, 125, true);
  await wait(75);
  pointer({x:left+57,y:top+132});
  point('mouseMove', 57, 132, true);
  await wait(80);
  assert(await js("document.querySelector('canvas').classList.contains('drag')"), JSON.stringify(await js('window.trace')));
  point('mouseUp', 57,132);
  await wait(350);
  const [x,y] = pet.getPosition();
  assert(Math.abs(x-left-12)<=1 && Math.abs(y-top-7)<=1, 'Window must follow the drag');
  console.log('Window moved by', x-left, y-top);
  const through = () => menu().items.find(m => m.label==='点击穿透').click();
  through();
  await wait(100);
  pointer({x:left+45,y:top+125});
  point('mouseDown',45,125,true);
  await wait(75);
  pointer({x:left+57,y:top+132});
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
  const panel = openDemo();
  await once(panel.webContents,'did-finish-load');
  const demo = code => panel.webContents.executeJavaScript(code);
  await capture(panel,'electron-panel.png');
  const sizes = await demo('[innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight]');
  console.log('Demo layout',sizes);
  assert.equal(sizes[0],sizes[2]);
  assert.equal(sizes[1],sizes[3]);
  await demo(`document.querySelector('#message').dispatchEvent(new Event('input'))`);
  await expected('INPUT');
  await demo(`document.querySelector('input[value="error"]').click();document.querySelector('form').requestSubmit()`);
  await expected('THINKING');
  await expected('ERROR',4000);
  await expected('SLEEP',2400);
  panel.close();
  console.log('Demo input, error and timeout OK');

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
};
