'use strict';
const assert = require('node:assert/strict');
const {setTimeout:wait} = require('node:timers/promises');
const {powerMonitor} = require('electron');

async function until(fn,label,timeout=4500) {
  const start=Date.now();
  while (!await fn()) {
    if (Date.now()-start>timeout) throw Error('Timed out: '+label);
    await wait(50);
  }
}

module.exports=async ({openPanel,cottage,capture,action}) => {
  let panel;
  const js=code=>panel.webContents.executeJavaScript(code);
  const click=selector=>js('document.querySelector('+JSON.stringify(selector)+').click()');
  const load=async page=>{
    panel=openPanel(page);
    await until(()=>js('document.body?.dataset.ready==="true"'),'cottage ready');
    const sizes=await js('[innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight]');
    assert.equal(sizes[0],sizes[2]);
    assert.equal(sizes[1],sizes[3]);
  };
  await load('chat');
  await capture(panel,'welcome.png');
  for (const [text,pose] of [['你好','wave'],['抱苹果','apple'],['跳舞吧','dance'],['我喜欢你','hop']]) {
    await js(`document.querySelector('#message').value=${JSON.stringify(text)};
      document.querySelector('#message').dispatchEvent(new Event('input'));
      document.querySelector('#composer').requestSubmit()`);
    await until(async()=>await action()===pose && await js('document.querySelector("canvas").dataset.action')===pose,pose);
  }
  assert.equal(await js('document.querySelectorAll(".sticker").length'),4);
  assert(await js('(()=>{const h=document.querySelector("#history");return h.scrollTop+h.clientHeight>=h.scrollHeight-2})()'));
  await capture(panel,'chat.png');
  await click('#memos-tab');
  await click('#add');
  await js('document.querySelector("#note").value="给小番茄浇水"');
  await click('#tomorrow');
  await capture(panel,'edit.png');
  await click('#save');
  await until(()=>js('!!document.querySelector(".note-row time")'),'save');
  await click('#add');
  await js('document.querySelector("#note").value="看看窗外，休息一下"');
  await click('#save');
  await until(()=>js('document.querySelectorAll(".note-row").length===2'),'second note');
  await until(()=>js('document.querySelector("#editor").hidden'),'list visible');
  await capture(panel,'memos.png');
  panel.destroy();
  await load('memos');
  assert.equal(await js('document.querySelectorAll(".out").length'),0);
  assert.equal(await js('document.querySelectorAll(".note-row").length'),2);
  await click('.note-row button');
  await js('document.querySelector("#note").value="给窗边的薄荷浇水"');
  await click('#save');
  await until(()=>js('document.querySelector(".note-row span")?.textContent==="给窗边的薄荷浇水"'),'edit');
  await click('.note-row input');
  await until(()=>js('document.querySelectorAll(".note-row").length===1'),'check');
  await click('#done');
  await until(()=>js('!!document.querySelector(".note-row input:checked")'),'completed list');
  await click('.note-row button');
  await click('#delete');
  await click('#delete');
  await until(()=>js('document.querySelectorAll(".note-row").length===0'),'delete');
  await click('#todo');
  const schedule = async text=>js('window.cottage.request("save",{text:'+JSON.stringify(text)+',remindAt:Date.now()+350})');
  async function notice(text) {
    await until(()=>cottage.notice && !cottage.notice.webContents.isLoadingMainFrame() &&
      cottage.notice.webContents.executeJavaScript('document.querySelector("#due")?.textContent==='+JSON.stringify(text)),text);
    await until(()=>js('window.cottage.request("list").then(a=>a.some(m=>m.text==='+JSON.stringify(text)+' && m.notifiedAt))'),'ack');
    await capture(cottage.notice,'notice.png');
    await cottage.notice.webContents.executeJavaScript('document.querySelector("#dismiss").click()');
    await until(()=>!cottage.notice,'dismiss');
  }
  await schedule('记得喝水');
  await notice('记得喝水');
  powerMonitor.emit('suspend');
  await schedule('给薄荷浇水');
  await wait(550);
  assert(!cottage.notice);
  powerMonitor.emit('resume');
  await notice('给薄荷浇水');
  await wait(450);
  assert(!cottage.notice);
  panel.destroy();
  console.log('Offline chat, CRUD, persistence, deadline, suspend and overdue reminders OK');
};
