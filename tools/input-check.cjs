'use strict';
// Runs in its own Electron profile. The helper tested here only accepts this
// process's window, never an actual Codex form or another desktop application.
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { createInterface } = require('node:readline');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'junimo-input-'));
app.setPath('userData',temp);
let monitor;
async function run(){
  const file = path.join(temp,'ControlCheck.exe');
  require('./build-input.cjs')(file,true);
  const fixture = new BrowserWindow({width:360,height:200,title:'祝尼魔输入识别自检',
    webPreferences:{contextIsolation:true,sandbox:true}});
  fixture.removeMenu();
  await fixture.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(
    '<h4>祝尼魔 · 本地输入识别自检</h4><div role="textbox" contenteditable="true" class="ProseMirror" style="border: 1px solid #68a; min-height:24px"></div><input><output></output>'));
  const ui = code => fixture.webContents.executeJavaScript(code);
  fixture.show();
  fixture.focus();
  await ui("document.querySelector('div').focus()");
  monitor = spawn(file,[],{windowsHide:true,env:{...process.env,JUNIMO_FIXTURE_PID:String(process.pid)}});
  let ready=false, inputs=0;
  createInterface({input:monitor.stdout}).on('line',message=>{
    if(message==='ready') ready=true;
    if(message==='input') inputs++;
  });
  for(let n=0;n<44&&!ready;n++) await delay(200);
  assert(ready, 'no test editor detected, window focused=' + fixture.isFocused());
  await delay(220);
  const baseline = inputs;
  await ui("document.querySelector('output').textContent='本地测试 1'");
  await delay(360);
  assert.equal(inputs,baseline,'Unrelated output should not trigger typing');
  await ui("document.execCommand('insertText',false,'蓝')");
  await delay(500);
  assert(inputs>baseline,'No input event received');
  const typed = inputs;
  await ui("document.querySelector('input').focus();document.execCommand('insertText',false,'x')");
  await delay(400);
  assert.equal(inputs,typed,'Wrong input field');
  await ui("document.querySelector('div').focus();document.execCommand('insertText',false,'色')");
  await delay(450);
  assert(inputs>typed,'Second edit failed');
  console.log('OK: UIA input, unrelated output and different text field');
}
app.whenReady().then(run).then(()=>app.quit()).catch(err=>{ console.error(err); app.exit(1); });
app.on('before-quit',()=>monitor?.stdin.end());
