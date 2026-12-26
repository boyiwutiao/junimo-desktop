'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {parseScene,watchScene}=require('../src/scene.cjs');

test('scene messages preserve negative desktop coordinates and independent quiet reasons',()=>{
  for (let flags=0;flags<8;flags++) {
    assert.deepEqual(parseScene(flags+' 77 -1200 -875 800 510'),{
      window:{id:77,x:-1200,y:-875,width:800,height:510},cottage:null,codex:null,
      fullscreen:!!(flags&1),meeting:!!(flags&2),presenting:!!(flags&4),quiet:flags!==0
    });
  }
  assert.equal(parseScene('4 0 0 0 0 0').window,null);
  for(const line of [null,{},'','8 1 0 0 80 50','0 1 0 0 0 1','0 0 0 1 0 0',
    '1 1 0 0 -80 50','1 1 1 2 3 4 metadata','0 1 1 2 Infinity 2',
    '2 0 1.5 1 1 1','0 1 -1000001 0 5 5','1 2147483648 1 1 2 3']) {
    assert.equal(parseScene(line),null);
  }
});

const none='0 0 0 0 0';
const cottage='12 -1560 -800 870 1344';
const codex='24 100 150 2184 1524';
const frameLine=(active,house,editor,flags=0)=>[flags,active,house,editor].join(' ');

test('one sample reports both named windows in physical pixels, regardless of focus',()=>{
  const house={id:12,x:-1560,y:-800,width:870,height:1344};
  const editor={id:24,x:100,y:150,width:2184,height:1524};
  for (const [active,expected] of [[none,null],[cottage,house],[codex,editor]]) {
    assert.deepEqual(parseScene(frameLine(active,cottage,codex)),{
      window:expected,cottage:house,codex:editor,fullscreen:false,meeting:false,presenting:false,quiet:false
    });
  }
  const background=parseScene(frameLine('7 -90 200 800 600',none,codex,6));
  assert.equal(background.window.id,7);
  assert.equal(background.cottage,null);
  assert.deepEqual(background.codex,editor);
  assert(background.meeting && background.presenting && background.quiet);
  assert.deepEqual(parseScene(frameLine(none,none,none)),parseScene('0 '+none));
});

test('invalid or contradictory named frames reject the complete sample',()=>{
  for (const bad of ['1 -5 1 0 1','0 -5 0 0 0','9 8 7 6','1 8 1 4.5 0','1 4 9 1 -2',
    '0 0 0 0 1','2147483648 -5 2 3 4','1 -1000001 800 7 5','1 0 0 1 1000001',
    '21 0 0 80 120 title','1 2 3 4 5 6','5 0 0 55 99\n','1e2 0 0 45 40']) {
    assert.equal(parseScene(frameLine(codex,bad,codex)),null,bad);
    assert.equal(parseScene(frameLine(cottage,cottage,bad)),null,bad);
  }
  assert.equal(parseScene('0 '+none+' '+cottage),null);
  assert.equal(parseScene(frameLine(none,cottage,cottage)),null);
  assert.equal(parseScene(frameLine(codex,cottage,'24 101 150 2184 1524')),null);
  assert.equal(parseScene(frameLine(cottage,'12 0 200 870 1344',codex)),null);
});

function fixture(t,opts={}) {
  t.mock.timers.enable({apis:['setTimeout']});
  const starts=[],changes=[];
  const stop=watchScene(value=>changes.push(value),{platform:'win32',timeoutMs:10000,retryMs:200,
    launch(path,args,options) {
      const child=Object.assign(new EventEmitter(),{
        stdin:new PassThrough(),stdout:new PassThrough(),pid:5555,exitCode:null,signalCode:null,
        kill() { this.killed=true; },args,options
      });
      starts.push(child);
      return child;
    },...opts});
  return {stop,changes,starts,tick:ms=>t.mock.timers.tick(ms)};
}

test('disabled window and meeting detection launches no process',t=>{
  const f=fixture(t,{monitorWindows:false,monitorQuiet:false});
  assert.equal(f.starts.length,0);
  f.stop();
});

test('taskbar cover reports preserve the foreground and stop with the Windows watcher',t=>{
  let covered=0;
  const {starts,changes,stop}=fixture(t,{petHandle:12345,onTaskbarCover:()=>covered++});
  const child=starts[0];
  assert.equal(child.args[3],'12345');
  const sample=frameLine(codex,cottage,codex);
  child.stdout.write(sample+'\ntaskbar-covered\n'+sample+'\n');
  assert.equal(covered,1);
  assert.deepEqual(changes,[parseScene(sample)]);
  child.stdout.write('taskbar-covered extra\ntaskbar-covered\n');
  assert.equal(covered,2);
  stop();
  child.stdout.write('taskbar-covered\n');
  assert.equal(covered,2);
});

test('the window-only sensor receives explicit opt out of meeting checks, deduplicates and stops',t=>{
  const {starts,changes,stop,tick}=fixture(t,{monitorQuiet:false});
  const child=starts[0];
  assert.deepEqual(child.args,[String(process.pid),'1','0']);
  assert(child.options.windowsHide);
  child.stdout.write('0 1 400 4');
  child.stdout.write('00 560 340\r\n0 1 400 400 560 340\n');
  assert.equal(changes.length,1);
  child.stdout.write('0 2 400 400 560 340\n');
  assert.equal(changes[1].window.id,2);
  stop();
  stop();
  assert(child.stdin.writableEnded);
  child.stdout.write('1 0 0 0 0 0\n');
  tick(1600);
  assert(child.killed);
  assert.equal(changes.length,2);
  assert.equal(starts.length,1);
});

test('focus changes, movement and a helper restart cannot leave stale named targets',t=>{
  const {starts,changes,stop,tick}=fixture(t,{monitorQuiet:false});
  const child=starts[0];
  const first=frameLine(cottage,cottage,codex);
  child.stdout.write(first.slice(0,12));
  assert.equal(changes.length,0);
  child.stdout.write(first.slice(12)+'\r\n'+first+'\n');
  assert.equal(changes.length,1);
  const moved='24 200 152 2184 1524';
  child.stdout.write(frameLine(moved,cottage,codex)+'\n');
  assert.equal(changes.length,1);
  child.stdout.write(frameLine(moved,cottage,moved)+'\n');
  assert.equal(changes[1].window.id,changes[0].codex.id);
  assert.equal(changes[1].codex.y,152);
  assert.deepEqual(changes[1].cottage,changes[0].window);
  child.stdout.write(frameLine(none,none,moved)+'\n');
  assert.equal(changes[2].cottage,null);
  assert.equal(changes[2].codex.id,24);
  child.emit('close',0);
  assert.deepEqual(changes[3],parseScene('0 '+none));
  tick(200);
  starts[1].stdout.write('0 '+cottage+'\n');
  assert.equal(changes[4].window.id,12);
  assert.equal(changes[4].codex,null);
  stop();
});

test('helper errors clear a stale hidden state, retry once and stop without restarting',t=>{
  const {starts,changes,stop,tick}=fixture(t,{monitorWindows:false});
  const child=starts[0];
  assert.deepEqual(child.args,[String(process.pid),'0','1']);
  child.stdout.write('2 0 0 0 0 0\n');
  assert.equal(changes[0].meeting,true);
  child.emit('error',new Error('fixture'));
  child.emit('close',1);
  assert.equal(changes[1].quiet,false);
  tick(200);
  assert.equal(starts.length,2);
  starts[1].stdout.write('1 0 0 0 0 0\n');
  assert.equal(changes[2].fullscreen,true);
  starts[1].emit('close',1);
  stop();
  tick(16000);
  assert.equal(starts.length,2);
});

test('valid repeated samples reset the watchdog but malformed messages do not',t=>{
  const {starts,changes,stop,tick}=fixture(t);
  const child=starts[0];
  child.stdout.write('4 0 0 0 0 0\n');
  tick(7000);
  child.stdout.write('4 0 0 0 0 0\n');
  tick(5000);
  assert.equal(changes.length,1);
  child.stdout.write('malformed\n');
  tick(5100);
  assert(child.stdin.writableEnded);
  assert.equal(changes[1].quiet,false);
  tick(200);
  assert.equal(starts.length,2);
  stop();
});
