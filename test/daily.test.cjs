'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { options, breakClock } = require('../src/daily.cjs');
const { choices, Routine, poseAt, durations } = require('../src/gestures.js');
const { destination, route, createPerch } = require('../src/perch.cjs');
const { size, sizes, bodyHeight } = require('../src/placement.cjs');

const uniform = n => Object.fromEntries(choices.map(key => [key,n]));

test('old or malformed profiles get defaults without retaining unknown actions', () => {
  const defaults = {quiet:true, explore:true, seasons:true, holidays:true,
    birthday:'', breakMinutes:45, weights:uniform(5)};
  assert.deepEqual(options(null),defaults);
  assert.deepEqual(options({quiet:1, explore:'off', seasons:null, holidays:0, birthday:'02-30',
    breakMinutes:'30', weights:{hop:11, nap:-1, daze:1.5, roll:'4', climb:8}}), defaults);
  const prefs = options({quiet:false, explore:false, seasons:false, holidays:false,
    birthday:'02-29', breakMinutes:0, weights:{hop:0, roll:10}});
  assert.deepEqual(prefs,{quiet:false, explore:false, seasons:false, holidays:false,
    birthday:'02-29', breakMinutes:0, weights:{...uniform(5),hop:0,roll:10}});
  for (const n of [30,45,60,90]) assert.equal(options({breakMinutes:n}).breakMinutes,n);
});

const minute = 60000;
test('stretch reminders wait for recent activity and do not accumulate duplicates', () => {
  const clock = breakClock();
  for (let t=0; t<30; t++) assert.equal(clock.tick(t*minute,0,30),false);
  assert.equal(clock.tick(30*minute,61,30),false);
  assert.equal(clock.tick(31*minute,0,30),true);
  for (let t=31; t<61; t++) assert.equal(clock.tick(t*minute,0,30),false);
  assert.equal(clock.tick(61*minute,0,30),true);
});

test('five minutes away, disable, lock, suspension and backward clock changes reset the session', () => {
  for (const interrupt of ['away','disable','lock','suspend','rewind']) {
    const clock = breakClock();
    for (let t=0; t<30; t++) assert.equal(clock.tick(t*minute,0,30),false);
    if (interrupt==='away') assert.equal(clock.tick(30*minute,300,30),false);
    if (interrupt==='disable') assert.equal(clock.tick(30*minute,0,0),false);
    if (interrupt==='lock') clock.reset();
    const start = interrupt==='rewind' ? 20 : interrupt==='suspend' ? 35 : 31;
    for (let t=start; t<start+30; t++) assert.equal(clock.tick(t*minute,0,30),false,interrupt);
    assert.equal(clock.tick((start+30)*minute,0,30),true,interrupt);
  }
});

test('unequal weights follow their exact ratios, even with a seasonal favorite and recent pick', () => {
  let draw = 0;
  const routine = new Routine('auto',()=>draw);
  routine.configure({...uniform(0),yawn:1,roll:3,daze:6},'yawn');
  routine.last = 'roll';
  const picks = Array.from({length:10},(_,i)=>{
    draw = (i+0.5)/10;
    return routine.pick();
  });
  assert.deepEqual(picks,['yawn','roll','roll','roll',...Array(6).fill('daze')]);
});

test('seasonal preference respects equal-weight repeat avoidance, exclusions and manual play', () => {
  const routine = new Routine('auto',()=>0.45);
  const weights = {...uniform(0),hop:5,daze:5};
  routine.configure(weights,'daze');
  assert.equal(routine.pick(),'daze');
  routine.last = 'daze';
  assert.equal(routine.pick(),'hop');
  routine.configure({...uniform(0),daze:10},'hop');
  assert.equal(routine.pick(),'daze');
  routine.configure(uniform(0),'daze');
  assert.equal(routine.pick(),null);
  assert.deepEqual(routine.sample(routine.start),poseAt('rest',0));
  assert.equal(routine.current,null);
  routine.reset('roll',0);
  assert.deepEqual(routine.sample(800),poseAt('roll',800));
  assert.equal(routine.current,'roll');
});

// The second monitor sits left of, and slightly above, the primary.
const area = {x:-1280,y:-100,width:1280,height:960,bottomBar:40};
const pet = {x:-1200,y:500,width:93,height:173};
const win = {id:3,x:-1000,y:200,width:800,height:550};
test('the seat stays at the taskbar edge with three rows of swinging legs below it', () => {
  const beyond = {...pet,x:100};
  const bottom = area.y + area.height - pet.height;
  assert.deepEqual(destination('sit',beyond,area),{x:-93,y:bottom+14});
  assert.deepEqual(destination('sit',pet,{...area,bottomBar:3}),{x:pet.x,y:bottom+3});
  assert.deepEqual(destination('sit',pet,{...area,bottomBar:0}),{x:pet.x,y:bottom});
  for(const unit of sizes.keys())for(const scaleFactor of [1,1.25,1.5,1.75,2]){
    const b={...pet,...size(unit)};
    const {legs,end}=route('sit',b,{...area,scaleFactor,bottomBar:48});
    assert.equal(legs.at(-1).pose,'settle');
    assert.equal(legs.at(-1).ms,durations.settle);
    assert(legs.every(leg=>leg.y+b.height===area.y+area.height));
    const feet=(end.y+b.height-area.y-area.height)*scaleFactor;
    assert(Math.abs(feet-bodyHeight(b,scaleFactor)/5)<=1);
    assert.equal(end.x,b.x);
  }
  assert.equal(route('sit',pet,{...area,height:172}),null);
});

test('climbing needs enough horizontal and vertical space on this monitor', () => {
  const minimum=area.y+bodyHeight(pet);
  for (const invalid of [null,{...win,y:minimum-1},{...win,width:92},{...win,x:-92},{...win,y:860}]) {
    assert.equal(route('climb',pet,area,invalid),null);
  }
  const {legs,end} = route('climb',pet,area,{...win,y:minimum});
  assert.deepEqual(legs.map(l=>l.pose),['approach','climb','approach']);
  assert.equal(legs[1].from.x,legs[1].x);
  assert.ok(legs[1].from.y>legs[1].y);
  assert.equal(end.x,win.x);
  assert.equal(end.y,area.y);
  assert.equal(end.lift,pet.height-bodyHeight(pet));
  assert.equal(end.y+pet.height-end.lift,minimum);
  const right = destination('climb',{...pet,x:-200},area,win);
  assert.equal(right.leftSide,false);
  assert.equal(right.x+pet.width,win.x+win.width);
});

test('wider hay canvas does not disqualify previously usable narrow ledges', () => {
  for (const unit of sizes.keys()) {
    const b={...pet,...size(unit)};
    const width=Math.round(20*unit);
    for(const x of [area.x,win.x,-width]){
      const ledge={...win,x,width};
      const end=destination('climb',b,area,ledge);
      assert(end && end.x>=area.x && end.x+b.width<=area.x+area.width);
      if(x===win.x)assert(Math.abs(end.x+b.width/2-x-width/2)<=0.5);
      assert.equal(destination('climb',b,area,{...ledge,width:width-1}),null);
    }
  }
});

function fixture() {
  const env = {area,pet:{...pet},win:{...win},poses:[],targets:[],lift:0,finishes:0};
  let pending = null, time = 0;
  env.perch = createPerch({
    read(target) { env.targets.push(target); return env; }, now:()=>time,
    move(x,y) {
      assert.ok(Number.isInteger(x) && Number.isInteger(y));
      Object.assign(env.pet,{x,y});
    },
    pose(p,lift=0) { env.poses.push(p); env.lift=lift; }, finish:()=>env.finishes++,
    schedule(fn,ms) {
      assert.equal(pending,null);
      pending={fn,ms};
      return pending;
    },
    cancel:()=>{pending=null;}
  });
  env.step = delay=>{
    assert.ok(pending,'expected a pending frame');
    const frame = pending;
    pending = null;
    time += delay ?? frame.ms;
    frame.fn();
  };
  env.until = pose=>{
    for(let i=0; i<250 && env.poses.at(-1)!==pose; i++) env.step();
    assert.equal(env.poses.at(-1),pose);
  };
  return env;
}

test('at exact body clearance only the sprite rises, with the full window on this monitor', () => {
  for (const unit of sizes.keys()) {
    const f=fixture();
    const dims=size(unit);
    Object.assign(f.pet,dims,{y:area.y+area.height-dims.height-40});
    f.win.y=area.y+bodyHeight(dims)-1;
    assert.equal(f.perch.start('climb'),false);
    f.win.y++;
    assert.ok(f.perch.start('climb'));
    for(let i=0; i<250 && f.poses.at(-1)!=='stand'; i++) {
      f.step();
      assert(f.pet.x>=area.x && f.pet.x+dims.width<=area.x+area.width);
      assert(f.pet.y>=area.y && f.pet.y+dims.height<=area.y+area.height);
      assert.equal(f.lift,f.perch.lift);
      assert(f.lift>=0 && f.lift<=dims.height-bodyHeight(dims));
    }
    assert.equal(f.poses.at(-1),'stand');
    assert.equal(f.pet.y,area.y);
    assert.equal(f.pet.y+dims.height-f.lift,f.win.y);
    f.win.y--;
    f.step();
    assert.equal(f.perch.active,false);
    assert.equal(f.lift,0);
    assert.equal(f.perch.lift,0);
  }
});

test('a 150 physical pixel gap at 200% fits the mini pet and stays aligned during follow', () => {
  const f=fixture();
  Object.assign(f.pet,size(3));
  f.win.y=area.y+150/2;
  assert.ok(f.perch.start('climb',true,'codex'));
  f.until('stand');
  assert.equal(f.lift,36);
  for (const gap of [75,45,110,111,112,200,75]) {
    f.win.y=area.y+gap;
    f.step();
    assert.equal(f.pet.y,area.y+Math.max(0,gap-111));
    assert.equal(f.lift,Math.max(0,111-gap));
    assert.equal(f.pet.y+111-f.lift,f.win.y);
    assert.equal(f.poses.at(-1),'stand');
  }
  assert.deepEqual([...new Set(f.targets)],['codex']);
});

test('clearance rounds once on the physical pixel grid at fractional DPI',()=>{
  const work={...area,scaleFactor:1.25};
  assert.equal(bodyHeight(pet,1.25),87);
  assert(destination('climb',pet,work,{...win,y:area.y+87/1.25}));
  assert.equal(destination('climb',pet,work,{...win,y:area.y+86/1.25}),null);
});

test('half-DIP cottage borders at 200% never reach setPosition as fractions',()=>{
  const f=fixture();
  Object.assign(f.pet,size(3));
  Object.assign(f.win,{x:area.x+171.5,y:area.y+49,width:435.5,height:667});
  assert(f.perch.start('climb',true,'cottage'));
  f.until('stand');
  assert.equal(f.pet.x,Math.round(f.win.x));
  assert.equal(f.lift,62);
  f.win.x+=1;
  f.win.y-=4;
  f.step();
  assert.equal(f.pet.x,Math.round(f.win.x));
  assert.equal(f.lift,66);
  f.win.y+=92.5;
  f.step();
  assert.equal(f.pet.y,Math.round(f.win.y-111));
  assert.equal(f.lift,0);
});

test('holding a pet pauses its route and rest timer without losing the named cottage target', () => {
  const f=fixture();
  assert.ok(f.perch.start('climb',true,'cottage'));
  assert.equal(f.perch.manual,true);
  f.until('climb');
  const before={...f.pet};
  f.held=true;
  for(let n=0;n<5;n++) f.step(1000);
  assert.deepEqual(f.pet,before);
  f.held=false;
  f.step();
  assert(f.pet.y>f.win.y-f.pet.height,'resume the climb without skipping to its end');
  f.until('stand');
  const standing={...f.pet};
  f.held=true;
  f.win.x+=80;
  for(let n=0;n<20;n++) f.step(1000);
  assert.deepEqual(f.pet,standing);
  assert(f.perch.active);
  f.held=false;
  f.step();
  assert.equal(f.pet.x,f.win.x);
  assert.deepEqual([...new Set(f.targets)],['cottage']);
  f.perch.stop();
  assert.equal(f.perch.manual,false);
  assert.equal(f.finishes,1);
});

test('a perch follows its window, then releases once when there is no room left', () => {
  const f = fixture();
  assert.ok(f.perch.start('climb'));
  f.until('stand');
  assert.deepEqual(f.poses,['approach','climb','approach','stand']);
  f.win.x += 50;
  f.win.y += 75;
  f.step();
  assert.equal(f.pet.x,f.win.x);
  assert.equal(f.pet.y+pet.height,f.win.y);
  f.win.y = area.y;
  f.step();
  assert.equal(f.perch.active,false);
  f.perch.stop();
  assert.equal(f.finishes,1);
  assert.equal(f.poses.at(-1),null);
});

test('a lost target, reduced clearance or suspension immediately interrupts travel', () => {
  for (const reason of ['closed','changed','suspended','narrow','tooHigh']) {
    const f = fixture();
    f.perch.start('climb');
    f.until(reason==='tooHigh'?'approach':'climb');
    if(reason==='closed') f.win = null;
    if(reason==='changed') f.win.id++;
    if(reason==='narrow') f.win.width = pet.width-1;
    if(reason==='tooHigh') f.win.y = area.y;
    const before = {...f.pet};
    f.step(reason==='suspended'?2000:undefined);
    assert.deepEqual(f.pet,before);
    assert.equal(f.perch.active,false);
    assert.equal(f.finishes,1);
  }
});

test('the taskbar approach and one landing stay above the ledge until the legs unfold',()=>{
  for(const bottomBar of [0,3,48])for(const manual of [false,true]){
    const f=fixture();
    f.area={...area,bottomBar};
    const edge=area.y+area.height;
    const end=destination('sit',f.pet,f.area);
    assert(f.perch.start('sit',manual));
    while(f.poses.at(-1)==='approach'){
      assert(!f.perch.seated);
      assert(f.pet.y+pet.height<=edge);
      f.step();
    }
    assert.deepEqual(f.poses,['approach','settle']);
    assert.equal(f.pet.y+pet.height,edge);
    f.step(durations.settle-1);
    assert(!f.perch.seated);
    assert.equal(f.pet.y+pet.height,edge);
    f.step(1);
    assert(f.perch.seated);
    assert.equal(f.pet.y,end.y);
    f.step(1000);
    assert.deepEqual(f.poses,['approach','settle','sit']);
  }
});

test('holding the landing delays seating, interruption never leaves a pending seat',()=>{
  for(const reason of ['drag','pause','display','suspend','release']){
    const f=fixture();
    f.perch.start('sit');
    f.until('settle');
    f.step(100);
    f.held=true;
    for(let i=0;i<3;i++)f.step(1000);
    assert(f.perch.active && !f.perch.seated);
    if(reason==='drag'||reason==='pause') f.perch.stop();
    else {
      f.held=false;
      if(reason==='display') f.area={...area,height:area.height-40};
      f.step(reason==='suspend'?2000:durations.settle-101);
    }
    if(reason==='release'){
      assert(!f.perch.seated);
      f.step(1);
      assert(f.perch.seated);
      assert.deepEqual(f.poses,['approach','settle','sit']);
    } else {
      assert(!f.perch.active && !f.perch.seated);
      assert.deepEqual(f.poses,['approach','settle',null]);
      assert.equal(f.finishes,1);
      assert(f.perch.start('sit')); // fixture rejects a second pending timer
    }
  }
});

test('manual perches last longer than spontaneous rests and release their pose', () => {
  for (const manual of [false,true]) {
    const f = fixture();
    f.pet.y=area.y+area.height-pet.height;
    f.perch.start('sit',manual);
    assert(!f.perch.seated);
    assert.deepEqual(f.poses,['settle']);
    f.step(durations.settle);
    assert(f.perch.seated);
    assert.deepEqual(f.poses,['settle','sit']);
    for (let n=1; n<(manual?18:10); n++) f.step(1000);
    f.step(999);
    assert(f.perch.seated);
    f.step(1);
    assert.equal(f.perch.active,false);
    assert.deepEqual(f.poses,['settle','sit',null]);
    assert(!f.perch.seated);
    assert.equal(f.finishes,1);
  }
});
