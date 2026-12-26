'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const empty = '0 0 0 0 0 0';
const frame = /^\d{1,10} -?\d{1,7} -?\d{1,7} \d{1,7} \d{1,7}$/;

// Validate the whole message before passing anything to placement or hiding.
// Coordinates are physical desktop pixels and can be negative on other monitors.
function parseScene(line) {
  if (typeof line!=='string' || line.length>150 || !/^[0-7] /.test(line)) return null;
  const fields=line.split(' ');
  // Legacy helpers provide only the foreground. New helpers send each of
  // foreground, cottage and Codex in one snapshot so focus changes are atomic.
  if (fields.length!==6 && fields.length!==16) return null;
  const flags=Number(fields[0]);
  const targets={window:null,cottage:null,codex:null};
  for (const [i,key] of ['window','cottage','codex'].entries()) {
    const group=fields.slice(1+i*5,6+i*5);
    if (!group.length) break;
    if (!frame.test(group.join(' '))) return null;
    const [id,x,y,width,height]=group.map(Number);
    if (id>2147483647 || Math.abs(x)>1000000 || Math.abs(y)>1000000 ||
        width>1000000 || height>1000000 || (id ? !width || !height : x || y || width || height)) return null;
    if (!id) continue;
    if (targets.window?.id===id) {
      const front=targets.window;
      if (front.x!==x || front.y!==y || front.width!==width || front.height!==height) return null;
    }
    targets[key]={id,x,y,width,height};
  }
  if (targets.cottage && targets.cottage.id===targets.codex?.id) return null;
  return {...targets, fullscreen:!!(flags&1), meeting:!!(flags&2),
    presenting:!!(flags&4), quiet:flags!==0};
}

function watchScene(callback, {
  monitorWindows=true, monitorQuiet=true, platform=process.platform,
  petHandle, onTaskbarCover,
  launch=spawn, retryMs=5000, timeoutMs=12500
}={}) {
  if (platform!=='win32' || (!monitorWindows && !monitorQuiet)) return ()=>{};
  let stopped=false, shutdown, retry, last;
  function publish(line,state=parseScene(line)) {
    if (stopped || last===line) return;
    if (!state) return;
    last=line;
    callback(state);
  }
  function restart() {
    if (stopped) return;
    publish(empty);
    if (!stopped) retry=setTimeout(start,retryMs).unref();
  }
  function start() {
    if (stopped) return;
    let child;
    try {
      const args=[String(process.pid),monitorWindows?'1':'0',monitorQuiet?'1':'0'];
      if(petHandle)args.push(String(petHandle));
      child=launch(path.join(__dirname,'native','DesktopScene.exe'),args,
        {windowsHide:true, stdio:['pipe','pipe','ignore']});
    } catch { return restart(); }
    const input=createInterface({input:child.stdout, crlfDelay:Infinity});
    let deadline, closed=false;
    function disconnect() {
      if (closed) return;
      closed=true;
      clearTimeout(deadline);
      input.close();
      shutdown=null;
      // Closing stdin normally ends the helper; only kill this child if stuck.
      child.stdin.end();
      if (child.pid && child.exitCode===null && child.signalCode===null) {
        const grace=setTimeout(()=>{
          if (child.exitCode===null && child.signalCode===null) child.kill();
        },1500).unref();
        child.once('exit',()=>clearTimeout(grace));
      }
      restart();
    }
    shutdown=disconnect;
    child.once('error',disconnect);
    child.once('close',disconnect);
    child.stdin.on('error',disconnect);
    input.on('error',disconnect);
    input.on('close',disconnect);
    // The child sends a heartbeat even when the foreground has not changed.
    deadline=setTimeout(disconnect,timeoutMs).unref();
    input.on('line',line=>{
      if (stopped || closed) return;
      if(line==='taskbar-covered' && petHandle){onTaskbarCover?.();return;}
      const state=parseScene(line);
      if (!state) return;
      clearTimeout(deadline);
      deadline=setTimeout(disconnect,timeoutMs).unref();
      publish(line,state);
    });
  }
  start();
  return ()=>{
    if (stopped) return;
    stopped=true;
    clearTimeout(retry);
    shutdown?.();
  };
}

module.exports = { watchScene, parseScene };
