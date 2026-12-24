'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { watchTurns } = require('./codex-turns.cjs');

function watchComposer(emit, status) {
  let proc, retry, stopped = false;
  function start() {
    if (stopped) return;
    status('waiting');
    const child = spawn(path.join(__dirname,'native','CodexInput.exe'), [], {
      windowsHide:true, stdio:['pipe','pipe','ignore']
    });
    proc = child;
    child.on('error', () => { if (!stopped) status('unavailable'); });
    child.stdin.on('error', () => {});
    const lines = createInterface({input:child.stdout});
    lines.on('line', line => {
      if (stopped || proc !== child) return;
      if (line === 'input') emit('input', {source:'codex'});
      if (line === 'ready' || line === 'waiting') status(line);
    });
    child.once('close', () => {
      lines.close();
      proc = undefined;
      if (stopped) return;
      status('unavailable');
      retry = setTimeout(start, 12000);
      retry.unref();
    });
  }
  start();
  return () => {
    stopped = true;
    clearTimeout(retry);
    if (proc) {
      const child = proc;
      child.stdin.end();
      // A blocked Windows accessibility provider must not leave an orphan.
      setTimeout(() => { if (proc === child) child.kill(); },2000).unref();
    }
  };
}

function connectCodex(emit, {home, intervalMs, composer = watchComposer} = {}) {
  const state = {turns:'off', input:'off', busy:false};
  let stopTurns, stopInput;
  function update(enabled, typing) {
    if (enabled && !stopTurns) {
      state.turns = 'waiting';
      stopTurns = watchTurns((event, detail) => {
        state.busy = event === 'request-start';
        emit(event,detail);
      }, value => { state.turns = value; }, {home, intervalMs});
    } else if (!enabled && stopTurns) {
      stopTurns();
      stopTurns = undefined;
      state.turns = 'off';
      state.busy = false;
    }
    if (enabled && typing && !stopInput) {
      stopInput = composer(emit, value => { state.input = value; });
    } else if (!(enabled && typing) && stopInput) {
      stopInput();
      stopInput = undefined;
      state.input = 'off';
    }
  }
  return {state,update,close:()=>update(false,false)};
}
module.exports = {connectCodex};
