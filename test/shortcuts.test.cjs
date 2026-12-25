'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const shortcuts = require('../src/shortcuts.cjs');

function fixture(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  const pet = new EventEmitter(), log = [];
  pet.hookWindowMessage = (type,handler) => pet.on(type,handler);
  pet.enabled = true;
  const {open} = shortcuts({pet,windows:true,enabled:()=>pet.enabled,
    cancelGesture:()=>log.push('cancel'),openPanel:page=>log.push(page)});
  const down = (bits,type=0x201) => pet.emit(type,Buffer.from([bits,0,0,0,0,0,0,0]));
  return {pet,log,open,down,tick:()=>t.mock.timers.tick(100)};
}

test('Windows Shift and Ctrl clicks still work without renderer events', t=>{
  const {log,down,tick} = fixture(t);
  down(0x05); tick();
  down(0x09,0x203); tick();
  assert.deepEqual(log,['cancel','chat','cancel','memos']);
});

test('native and renderer notifications of a shortcut open just once', t=>{
  const {log,down,tick,open} = fixture(t);
  down(0x05); open('chat'); tick();
  down(0x0d); open('memos'); tick();
  assert.deepEqual(log,['chat','memos']);
});

test('ordinary, disabled and interrupted presses never trigger a panel', t=>{
  const {pet,log,down,tick,open} = fixture(t);
  down(0x01); tick();
  down(0x05); pet.emit('hide'); tick();
  down(0x05); pet.enabled=false; tick();
  down(0x09); open('chat'); tick();
  pet.enabled=true; open('other');
  down(0x05); pet.emit('closed'); tick();
  assert.deepEqual(log,[]);
});
