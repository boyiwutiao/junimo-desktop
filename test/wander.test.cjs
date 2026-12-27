'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createWander, planWalk } = require('../src/wander.cjs');
const { defaultUnit, size, sizes } = require('../src/placement.cjs');

const area = { x:-1600, y:-120, width:1600, height:860 };
const distant = { x:800, y:500 };

function inside(rect, screen) {
  assert.ok(Number.isInteger(rect.x) && Number.isInteger(rect.y));
  assert.ok(rect.x >= screen.x && rect.x+rect.width <= screen.x+screen.width);
  assert.ok(rect.y >= screen.y && rect.y+rect.height <= screen.y+screen.height);
}

// Enforce the single active timer invariant while advancing virtual time.
function setup(sample = 0.5) {
  let now = 0, timer;
  const r = {
    enabled:true, cursor:distant, poses:[], moves:[],
    rect:{ x:-800, y:150, ...size(defaultUnit) },
    tick(ms, suspended = false) {
      const end = now + ms;
      while (timer && timer.due <= end) {
        const { due, callback } = timer;
        timer = undefined;
        now = suspended ? end : due;
        callback();
      }
      now = end;
    },
    get pending() { return !!timer; }
  };
  r.walker = createWander({
    allowed:()=>r.enabled, canRun:source=>r.canRun?.(source) ?? r.enabled,
    bounds:()=>r.rect, workArea:()=>area,
    cursor:()=>r.cursor, random:()=>sample, now:()=>now,
    schedule(callback, ms) {
      assert.ok(!timer && ms > 0);
      timer = { callback, due:now+ms };
      return timer;
    },
    cancel(token) { if (timer === token) timer = undefined; },
    pose:dir=>r.poses.push(dir),
    move(x,y) {
      r.rect = {...r.rect,x,y};
      inside(r.rect,area);
      r.moves.push([x,y]);
    }
  });
  r.walker.refresh();
  return r;
}

test('chick procession walks, waits, continues and hands control back to normal wandering',()=>{
  for(const draw of [0.1,0.9]){
    const r=setup(draw), {x,y}=r.rect;
    assert(r.walker.chicks());
    r.tick(460);
    assert.equal(r.rect.x,x);
    r.tick(2000);
    const pause=r.rect.x;
    assert.notEqual(pause,x);
    r.tick(800);assert.equal(r.rect.x,pause);
    r.tick(1600);
    assert.equal(r.rect.y,y);
    assert(Math.abs(r.rect.x-x)>Math.abs(pause-x));
    assert.deepEqual(r.poses,[draw<0.5?-3:3,0]);
    r.tick(10000+Math.floor(draw*10001));
    assert.equal(Math.abs(r.poses.at(-1)),1);
  }
});

test('idle walks start after 10–20 seconds and stop at the destination before resting again', () => {
  for (const [sample, delay] of [[0,10000],[0.5,15000],[0.999999,20000]]) {
    const r = setup(sample);
    r.tick(delay-1);
    assert.equal(r.walker.walking,false);
    assert.equal(r.moves.length,0);
    r.tick(1);
    const {x,y} = r.rect;
    const plan = planWalk(r.rect,area,()=>sample);
    assert.deepEqual(r.poses,[plan.direction]);
    r.tick(plan.duration-1);
    assert.ok(r.walker.walking && r.moves.length > 5);
    r.tick(40);
    assert.equal(r.walker.walking,false);
    assert.deepEqual(r.poses,[plan.direction,0]);
    assert.deepEqual(r.moves.at(-1),[x+plan.dx,y+plan.dy]);
    const count = r.moves.length;
    r.tick(delay-41);
    assert.equal(r.moves.length,count);
    assert.equal(r.walker.walking,false);
    r.tick(42);
    assert.ok(r.walker.walking);
    r.walker.stop();
    assert.equal(r.pending,false);
  }
});

test('all pet sizes turn inward at corners on positive and negative monitor coordinates', () => {
  for (const screen of [area,{x:0,y:45,width:1920,height:1035}]) {
    for (const unit of sizes.keys()) {
      const {width,height} = size(unit);
      for (const x of [screen.x,screen.x+screen.width-width]) {
        for (const y of [screen.y,screen.y+screen.height-height]) {
          for (const sample of [0,0.25,0.5,0.999999]) {
            const plan = planWalk({x,y,width,height},screen,()=>sample);
            assert.ok(plan && plan.direction === Math.sign(plan.dx));
            inside({x:x+plan.dx,y:y+plan.dy,width,height},screen);
          }
        }
      }
    }
  }
  const tiny = {x:0,y:0,width:100,height:175};
  assert.equal(planWalk({x:0,y:0,...size(defaultUnit)},tiny,()=>0),null);
  assert.equal(planWalk({...tiny,x:-1},tiny),null);
});

test('a nearby pointer prevents departure and interrupts walking before the next step', () => {
  const r = setup();
  r.cursor = {x:r.rect.x-10,y:r.rect.y};
  r.tick(15000);
  assert.deepEqual(r.poses,[]);
  r.cursor = distant;
  r.tick(15400);
  assert.ok(r.walker.walking && r.moves.length);
  const at = r.rect;
  r.cursor = {x:at.x+at.width+10,y:at.y};
  r.tick(35000);
  assert.equal(r.walker.walking,false);
  assert.deepEqual(r.poses,[1,0]);
  assert.deepEqual(r.rect,at);
  r.cursor = distant;
  r.tick(15000);
  assert.equal(r.poses[2],1);
  assert.notDeepEqual(r.rect,at);
});

test('disabling during rest or motion clears timers without restarting an interrupted walk', () => {
  for (const duration of [1000,15500]) {
    const r = setup();
    r.tick(duration);
    const at = r.rect;
    r.enabled = false;
    r.walker.refresh();
    assert.equal(r.pending,false);
    r.tick(60000);
    assert.deepEqual(r.rect,at);
    assert.equal(r.walker.walking,false);
    r.enabled = true;
    r.walker.refresh();
    r.walker.refresh();
    r.tick(15050);
    assert.ok(r.walker.walking);
    r.enabled = false;
    r.tick(100);
    assert.equal(r.pending,false);
    assert.equal(r.poses.at(-1),0);
    r.walker.stop();
    r.walker.stop();
    assert.equal(r.pending,false);
  }
});

test('a suspended frame stops at the prior location rather than jumping to the destination', () => {
  const r = setup();
  r.tick(15700);
  assert.ok(r.walker.walking && r.moves.length);
  const at = r.rect;
  r.tick(60000,true);
  assert.deepEqual(r.rect,at);
  assert.equal(r.walker.walking,false);
  assert.deepEqual(r.poses,[1,0]);
  r.tick(14999);
  assert.deepEqual(r.rect,at);
  r.tick(1);
  assert.ok(r.walker.walking);
});

test('a requested run lasts 1800 ms, resets rest and cannot interrupt another trip', () => {
  const r = setup();
  r.tick(14900);
  const from = r.rect;
  assert.equal(r.walker.run(),true);
  assert.ok(r.walker.walking);
  assert.deepEqual(r.poses,[2]);
  r.tick(900);
  assert.ok(r.rect.x > from.x + 50);
  assert.equal(r.walker.run(),false);
  r.tick(899);
  assert.ok(r.walker.walking);
  r.tick(1);
  assert.equal(r.walker.walking,false);
  assert.deepEqual(r.poses,[2,0]);
  const at = r.rect;
  r.tick(14999);
  assert.equal(r.walker.walking,false);
  assert.deepEqual(r.rect,at);
  r.tick(1);
  const plan = planWalk(at,area,()=>0.5);
  r.tick(500);
  assert.equal(r.walker.run(),false);
  r.tick(plan.duration);
  assert.deepEqual(r.poses,[2,0,1,0]);
  assert.deepEqual(r.moves.at(-1),[at.x+plan.dx,at.y+plan.dy]);
});

test('runs scale with pet size and turn inward at screen edges', () => {
  for (const [unit,expected] of [[3,90],[defaultUnit,126],[7,178],[10,180],[14,180]]) {
    const {width,height} = size(unit);
    for (const side of [-1,1]) {
      const r = setup(side < 0 ? 0.999999 : 0);
      const x = side < 0 ? area.x + area.width - width : area.x;
      const y = side < 0 ? area.y + area.height - height : area.y;
      r.rect = {x,y,width,height};
      assert.equal(r.walker.run(),true);
      r.tick(1800);
      assert.deepEqual(r.poses,[side*2,0]);
      const distance = Math.hypot(r.rect.x-x,r.rect.y-y);
      assert.ok(Math.abs(distance - expected) < 1);
      assert.ok(Math.abs(r.rect.y-y) <= 0.25 * Math.abs(r.rect.x-x) + 1);
    }
  }
});

test('manual and chat runs move a short distance even with idle wandering off', () => {
  for (const source of ['run','chat']) {
    const r = setup(0.1);
    r.enabled = false;
    r.walker.refresh();
    r.canRun = trigger => trigger === source;
    const start = r.rect;
    assert.equal(r.walker.run('auto'),false);
    assert.equal(r.walker.run(source),true);
    assert.equal(r.walker.direction,-1);
    r.tick(1800);
    const distance = Math.hypot(r.rect.x-start.x, r.rect.y-start.y);
    assert.ok(distance>90 && distance<180);
    assert.deepEqual(r.poses,[-2,0]);
    assert.equal(r.walker.direction,0);
    assert.equal(r.pending,false);
  }
});

test('drag, menu or pause can revoke a chat run independently of automatic walking', () => {
  const r = setup();
  r.canRun = trigger=>trigger==='chat';
  assert.ok(r.walker.run('chat'));
  r.tick(300);
  const at = r.rect;
  r.canRun = ()=>false;
  r.tick(500);
  assert.equal(r.walker.walking,false);
  assert.deepEqual(r.rect,at);
});

test('denied runs leave the original walk deadline in place', () => {
  const r = setup();
  r.tick(14999);
  r.enabled = false;
  assert.equal(r.walker.run(),false);
  r.enabled = true;
  r.cursor = {x:r.rect.x-10,y:r.rect.y};
  assert.equal(r.walker.run(),false);
  r.cursor = distant;
  const at = r.rect;
  r.rect = {...at,x:area.x-1};
  assert.equal(r.walker.run(),false);
  r.rect = at;
  assert.deepEqual(r.poses,[]);
  r.tick(1);
  assert.deepEqual(r.poses,[1]);
});

test('a run stops safely on pointer approach, suspension, disable or explicit stop', () => {
  for (const reason of ['pointer','suspension','disable','stop']) {
    const r = setup();
    assert.equal(r.walker.run(),true);
    r.tick(640);
    assert.ok(r.moves.length);
    const at = r.rect;
    if (reason === 'pointer') r.cursor = {x:at.x+at.width+30,y:at.y};
    if (reason === 'disable') r.enabled = false;
    if (reason === 'stop') r.walker.stop();
    r.tick(2000,reason === 'suspension');
    assert.deepEqual(r.rect,at);
    assert.equal(r.walker.walking,false);
    assert.deepEqual(r.poses,[2,0]);
    assert.equal(r.pending,reason === 'pointer' || reason === 'suspension');
  }
});
