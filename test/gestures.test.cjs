'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Routine, bubbleFor, poseAt, rasterPose, durations } = require('../src/gestures.js');
const { states } = require('../assets/junimo/manifest.json');

test('idle stays quiet, tasks and interactions follow the selected bubble policy', () => {
  for (const key of Object.keys(states)) {
    assert.equal(bubbleFor(key,'auto'), !['SLEEP','HOVER'].includes(key));
    assert.equal(bubbleFor(key,'interact'),key !== 'SLEEP');
    assert.equal(bubbleFor(key,'always'),true);
    assert.equal(bubbleFor(key,'off'),false);
    assert.equal(bubbleFor(key,'work'),/^(INPUT|THINKING|LOADING|SUCCESS_HEART|SUCCESS_SMILE|ERROR)$/.test(key));
  }
});

test('random routines rest between actions, never repeat immediately and reset cleanly', () => {
  const routine = new Routine('auto',() => 0);
  const rest = poseAt('rest',0);
  assert.deepEqual(routine.sample(2100),rest);
  assert.deepEqual(routine.sample(2850),poseAt('hop',450));
  assert.deepEqual(routine.sample(3840),rest);
  assert.deepEqual(routine.sample(7600),rest);
  assert.deepEqual(routine.sample(9040),poseAt('wave',600));
  routine.reset('still',9100);
  assert.deepEqual(routine.sample(9400),rest);
  assert.deepEqual(routine.sample(76000),rest);
  routine.reset('dance',80000);
  assert.deepEqual(routine.sample(80450),poseAt('dance',450));
  assert.deepEqual(routine.sample(82900),rest);
  assert.deepEqual(routine.sample(85200),poseAt('dance',500));
});

test('takeoff, two different jump heights, wink, alternating kicks and a stable landing', () => {
  assert(poseAt('hop',120).squat);
  assert.equal(poseAt('hop',450).lift,4.4);
  assert.equal(poseAt('hop',1080).lift,2.15);
  assert.equal(poseAt('wave',530).face,'wink');
  assert.deepEqual([180,540,900,1260].map(t => poseAt('dance',t).feet),[-1,1,-1,2]);
  for (const [name,duration] of Object.entries(durations)) {
    assert.deepEqual(poseAt(name,duration),poseAt('rest',0));
  }
});

test('the three original front-facing gestures retain the torso, cheeks and palette', () => {
  const source = Uint32Array.from({length:210},(_,i) => 0xff000000 + i);
  const allowed = new Set([0,...source]);
  for (const name of ['hop','wave','dance']) {
    const duration = durations[name];
    for (let t=0;t<=duration;t+=15) {
      const pose = poseAt(name,t);
      const grid = rasterPose(source,pose);
      assert.equal(grid.length,300);
      assert(grid.every(c=>allowed.has(c)));
      assert(Math.abs(pose.dx)<1 && pose.lift>=0 && pose.lift<=4.5);
      for (let row=0;row<15;row++) {
        assert.equal(grid[row*20],0);
        assert.equal(grid[row*20+19],0);
      }
      for (const x of [3,4,9,10]) assert.equal(grid[11*20+3+x],source[11*14+x]);
      assert.equal(grid[10*20+3+6],source[10*14+6]);
    }
  }
});

test('all eight carry frames keep the original arms and swing only the legs', () => {
  const source = Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const feet = new Set();
  for (let ms=0; ms<durations.carry; ms+=150) {
    const pose = poseAt('carry',ms);
    const lifted = rasterPose(source,pose);
    const base = rasterPose(source,{...pose,model:null});
    const top = 8*20; // extra rows above the original 14 by 15 sprite
    for (let y=0;y<14;y++) for(let x=0;x<20;x++) {
      const mouth = y===11 && (x===9 || x===10);
      assert.equal(lifted[top+y*20+x],mouth ? source[130] : base[y*20+x],
        'carry frame '+pose.frame+' at '+x+','+y);
    }
    feet.add(lifted.slice(top+14*20).join(','));
  }
  assert.equal(feet.size,5);
});

test('only daily actions are random, while treasure alternates crops and a gem', () => {
  const {ground:choices} = require('../src/gestures.js');
  assert.deepEqual(choices,['hop','wave','dance','nap','apple','treasure','spin','run','yawn','roll','daze',
    'turnip','water','hay','chicks','flutter','boot','geode','sprout']);
  for (let i=0;i<choices.length;i++) {
    const routine = new Routine('auto',() => (i+0.5)/choices.length);
    routine.sample(routine.start);
    assert.equal(routine.current,choices[i]);
  }
  const routine = new Routine('treasure');
  for (let i=0;i<4;i++) {
    const now=routine.start;
    assert.equal(routine.sample(now+900).item,i%3);
    routine.sample(now+durations.treasure);
  }
});

test('all special actions use discrete frames, binary alpha, safe margins and the pet palette', () => {
  const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const {durations:extra} = require('../src/poses.js');
  // The antenna and abdomen share the main color. A lifted item can obscure the tip.
  source[8*14+6]=source[7];
  for (const [key,ms] of Object.entries(extra)) {
    const frames = new Set();
    for (let t=0; t<ms; t+=30) {
      const p=poseAt(key,t);
      const cells=rasterPose(source,p);
      assert([300,500].includes(cells.length) || key==='vine' && cells.length===740);
      assert(cells.includes(source[7]),key+' retains the current color');
      assert(cells.every(c=>!c || c>>>24===255),key);
      assert(Math.abs(p.dx)<=1 && p.lift>=0 && p.lift<=4.5);
      for (let row=0;row<cells.length;row+=20) {
        assert.equal(cells[row],0,key);
        assert.equal(cells[row+19],0,key);
      }
      frames.add(Buffer.from(cells.buffer).toString('base64'));
    }
    assert(frames.size>=3,key+' needs several distinct poses');
  }
});

test('yawn, roll and daydream begin and end at rest and keep the original palette', () => {
  const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const palette=new Set([0,...source]);
  for (const key of ['yawn','roll','daze']) {
    for (const time of [0,durations[key]-1]) assert.deepEqual(poseAt(key,time),poseAt('rest',0));
    for (let time=0;time<durations[key];time+=30) {
      assert(rasterPose(source,poseAt(key,time)).every(color=>palette.has(color)));
    }
  }
  const roll=Array.from({length:8},(_,i)=>rasterPose(source,poseAt('roll',300+i*195)));
  assert.equal(new Set(roll.map(c=>c.join(','))).size,8);
  for (let i=0;i<4;i++) {
    for(let x=3;x<=16;x++) for(let y=1;y<=14;y++) {
      assert.equal(roll[i][y*20+x],roll[i+4][(15-y)*20+19-x]);
    }
  }
});

test('taskbar touchdown crouches, rebounds 1.2 cells once and lands before the swing',()=>{
  assert.equal(durations.settle,480);
  assert(!require('../src/gestures.js').choices.includes('settle'));
  const apex=durations.settle/2;
  let previous=0;
  for(let ms=0;ms<durations.settle;ms+=10){
    const p=poseAt('settle',ms);
    assert.equal(p.squat,ms<90 || ms>390);
    assert.equal(p.feet,0);
    assert(ms<=apex?p.lift>=previous:p.lift<=previous);
    if(p.squat)assert.equal(p.lift,0);
    previous=p.lift;
  }
  assert.equal(poseAt('settle',apex).lift,1.2);
  assert.equal(poseAt('sit',0).frame,0);
});

test('seated hips remain on the ledge while the legs swing, and climbing alternates grips', () => {
  const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const legs=new Set(), grips=[];
  for(let t=0;t<durations.sit;t+=150){
    const cells=rasterPose(source,poseAt('sit',t));
    assert.deepEqual(cells.slice(11*20+6,11*20+14),source.slice(13*14+3,13*14+11));
    assert(cells.slice(14*20).some(Boolean));
    legs.add(cells.slice(12*20).join(','));
  }
  assert.equal(legs.size,5);
  for(let t=0;t<durations.climb;t+=120) {
    const cells=rasterPose(source,poseAt('climb',t));
    assert(cells.slice(14*20).some(Boolean));
    assert(!cells.includes(source[11*14+3]));
    grips.push([1,2,3].map(x=>cells[2*20+x]));
  }
  assert(grips[0].some(Boolean));
  assert(!grips[4].some(Boolean));
});

test('the sprint is mirrored and release conserves the original resting baseline', () => {
  const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
  const p=poseAt('run',180);
  const right=rasterPose(source,p);
  const left=rasterPose(source,{...p,facing:-1});
  for (let y=0;y<15;y++) for (let x=0;x<20;x++) {
    assert.equal(left[20*y+x],right[20*y+19-x]);
  }
  const at=t=>poseAt('land',t).lift;
  assert.equal(at(0),4.5);
  assert(at(100)-at(200) > at(0)-at(100));
  assert.equal(at(300),0);
  assert(at(500)>1 && at(500)<at(0));
  assert.equal(at(800),0);
});

test('releasing a dragged pet bounces once, then seats it for a complete leg swing',()=>{
  assert(poseAt('land',515).lift>1);
  assert(poseAt('land',700).squat);
  for(let t=0;t<durations.sit;t+=60){
    assert.deepEqual(poseAt('land',730+t),poseAt('sit',t));
  }
  assert.deepEqual(poseAt('land',730+durations.sit),poseAt('rest',0));
});
