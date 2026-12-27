'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPerch}=require('../src/perch.cjs');
const {poseAt,rasterPose,durations}=require('../src/gestures.js');

// Keep native coordinates and sprite offsets separate on a secondary screen.
function rig(top=240) {
  let time=0,timer;
  const env={pet:{x:-960,y:200,width:60,height:111},
    area:{x:-1200,y:0,width:1200,height:740,scaleFactor:2,bottomBar:40},
    win:{id:7,x:-890,y:top,width:500,height:300},drop:0,done:0,history:[]};
  const perch=env.perch=createPerch({
    now:()=>time,read:()=>env,
    schedule(fn,ms){assert(!timer);return timer={fn,ms};},
    cancel(){timer=null;},
    move(x,y){
      assert(Number.isInteger(x)&&Number.isInteger(y));
      assert(x>=-1200 && x+60<=0 && y>=0 && y+111<=740+(perch.seated?9:0));
      Object.assign(env.pet,{x,y});
    },
    pose(key,lift,drop){env.history.push(key);env.drop=drop;},
    finish(){env.done++;}
  });
  env.step=(delay=timer?.ms)=>{
    assert(timer,'expected a scheduled step');
    const {fn}=timer;
    timer=null;
    time+=delay;
    fn();
  };
  env.until=key=>{
    const from=time;
    while(perch.pose!==key && time-from<30000)env.step();
    assert.equal(perch.pose,key);
    return time-from;
  };
  env.feet=()=>env.pet.y+env.pet.height-perch.lift;
  return env;
}

test('automatic fishing only follows touchdown and preserves leg clearance',()=>{
  const f=rig(),p=f.perch;
  assert(p.start('sit',false,'window','fish'));
  f.until('sit');
  assert(f.history.includes('settle'));
  assert(f.until('fish')>=900);
  assert(!p.fish()&&!p.descend());
  do {
    assert(p.seated);
    assert.equal(f.feet(),749);
    f.step();
  } while(p.pose==='fish');
  assert.equal(p.pose,'sit');
  f.until(null);
  assert.equal(f.done,1);
  assert.equal(f.history.filter(name=>name==='fish').length,1);
});

test('a manual cast while already seated runs once even at the end of the rest',()=>{
  const f=rig(),p=f.perch;
  assert(p.start('sit',true));
  f.until('sit');
  for(let i=0;i<88;i++)f.step(200);
  assert(p.fish());
  assert.equal(p.pose,'fish');
  assert(f.until('sit')>=durations.fish);
  f.until(null);
  assert.equal(f.done,1);
});

for(const top of [45,214.5,724])test('vine stays attached on descent at screen y='+top,()=>{
  const f=rig(top),p=f.perch;
  assert(p.start('climb',false,'cottage','vine'));
  f.until('stand');
  assert(f.until('vine')>=10000);
  let previous=0;
  f.win.x+=19;
  do {
    assert(!p.seated);
    const actual=f.feet()-top;
    assert(actual>=previous-1 && actual<=82);
    assert(Math.abs(actual-3*f.drop)<=2);
    previous=actual;
    f.step();
  } while(p.pose==='vine');
  assert.equal(f.pet.x,f.win.x);
  assert.equal(p.pose,'settle');
  assert(Math.abs(f.feet()-Math.min(740,top+81))<=1);
  assert(f.until(null)>=durations.settle-32);
  assert.equal(f.done,1);
});

test('a requested vine uses a short wait or an existing ledge and aborts on window loss',()=>{
  const f=rig(),p=f.perch;
  assert(!p.descend());
  assert(p.start('climb',true,'window','vineNow'));
  f.until('stand');
  assert(f.until('vine')<=1200);
  assert(!p.descend());
  f.win.id++;
  f.step();
  assert(!p.active);
  assert(p.start('climb',true));
  f.until('stand');
  assert(p.descend());
  assert.equal(p.pose,'vine');
  f.step(2000);
  assert(!p.active);
  assert.equal(f.done,2);
});

test('fishing leaves the seated hips and swinging feet in their original rows',()=>{
  const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const at=(name,t)=>rasterPose(source,poseAt(name,t)).slice(-300);
  for(let t=0;t<durations.fish;t+=30){
    const fish=at('fish',t),sit=at('sit',(t+900)%durations.sit);
    // The catch crosses the right hip. Preserve the seat centre and every
    // occupied leg pixel, allowing the prop to pass through the gaps.
    assert.deepEqual(fish.slice(11*20+6,11*20+12),sit.slice(11*20+6,11*20+12));
    for(let i=12*20;i<300;i++)if(sit[i])assert.equal(fish[i],sit[i]);
  }
});
