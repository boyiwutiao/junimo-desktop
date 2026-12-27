'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Routine,choices,ground,poseAt,poseWidth,rasterPose,durations}=require('../src/gestures.js');
const {options}=require('../src/daily.cjs');

const names=['turnip','water','hay','chicks','flutter','boot','geode','sprout'];
const source=Uint32Array.from({length:210},(_,i)=>0xff000001+i);
const render=(name,ms)=>rasterPose(source,poseAt(name,ms));
const rest=render('rest',0);

test('a saved profile gains ten weights without losing its old values',()=>{
  const {weights}=options({weights:{hop:0,wave:8}});
  assert.equal(weights.hop,0);
  assert.equal(weights.wave,8);
  for(const key of [...names,'fish','vine'])assert.equal(weights[key],5,key);
  assert.equal(Object.keys(weights).length,21);
});

test('each farm action can be the only idle choice or be played manually at weight zero',()=>{
  const idle=new Routine('auto',()=>0.5);
  const disabled=Object.fromEntries(choices.map(name=>[name,0]));
  for(const key of names){
    assert(ground.includes(key));
    idle.configure({...disabled,[key]:10});
    assert.equal(idle.pick(),key);
    idle.configure(disabled);
    idle.reset(key,0);
    assert.equal(idle.sample(480).model,key);
    idle.sample(durations[key]);
    assert.equal(idle.current,null);
  }
  idle.configure({...disabled,fish:10,vine:10});
  assert.equal(idle.pick(),null,'no floating pole or rope on open desktop');
});

for(const name of names)test(name+' has opaque pixel art, visible motion and clean start/end frames',()=>{
  const frames=new Set();
  for(let ms=0;ms<durations[name];ms+=60){
    const grid=render(name,ms);
    const width=poseWidth(poseAt(name,ms));
    assert(width===20 || (name==='hay' && width===28));
    assert(grid.length===300 || grid.length===width*25);
    for(let i=0;i<grid.length;i+=width){
      assert.equal(grid[i],0);
      assert.equal(grid[i+width-1],0);
    }
    assert(grid.every(c=>!c || c>>>24===255));
    assert(grid.filter(Boolean).length>80,'sprite disappeared at '+ms);
    assert(grid.includes(source[7]),'lost the tinted sprout or body at '+ms);
    frames.add(Buffer.from(grid.buffer).toString('base64'));
  }
  assert(frames.size>=8);
  assert.deepEqual(render(name,0),rest);
  assert.deepEqual(render(name,durations[name]-1),rest);
  assert.deepEqual(render(name,durations[name]),rest);
});

test('the haystack grows from the feet to 26 by 17 cells without rescaling the pet',()=>{
  const {outline}=require('../src/painter.js');
  const entering=render('hay',120);
  for(let j=2;j<=13;j++){
    const start=(j+10)*28+8;
    assert.deepEqual(entering.slice(start,start+12),rest.slice(j*20+4,j*20+16));
  }
  const isStraw=c=>c && !source.includes(c);
  assert.equal(Math.floor(entering.findIndex(isStraw)/28),24,'starts at the feet');
  const full=render('hay',1800);
  assert.equal(full.length,28*25);
  const rows=[],cols=[];
  full.forEach((c,i)=>{
    if(isStraw(c)){rows.push(Math.floor(i/28));cols.push(i%28);}
  });
  assert.deepEqual([Math.min(...cols),Math.max(...cols)],[1,26]);
  assert.deepEqual([Math.min(...rows),Math.max(...rows)],[8,24]);
  const rects=outline({data:new Uint8ClampedArray(full.buffer),width:28,height:25},1);
  const hit=(x,y)=>rects.some(r=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height);
  for(let i=0;i<full.length;i++)assert.equal(hit(i%28,Math.floor(i/28)),!!full[i]);
});

test('turning around mirrors the entire flock, including the two chicks',()=>{
  for(let ms=480;ms<4320;ms+=120){
    const p=poseAt('chicks',ms);
    const right=rasterPose(source,p);
    const left=rasterPose(source,{...p,facing:-1});
    for(let i=0;i<left.length;i+=20)assert.deepEqual(left.slice(i,i+20),right.slice(i,i+20).reverse());
  }
});
