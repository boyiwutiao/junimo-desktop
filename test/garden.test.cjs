'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createGarden}=require('../src/garden-store.cjs');
const {durations,stage}=require('../src/garden.js');
const {pickVisit}=require('../src/daily.cjs');
const {replyTo}=require('../src/replies.cjs');
function fixture(t){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'junimo-bed-'));
  t.after(()=>fs.rmSync(folder,{force:true,recursive:true}));
  let time=0;
  const open=()=>createGarden(folder,()=>time);
  const garden=open();
  const tick=(seconds,active=true)=>garden.tick(active,time+=seconds*1000);
  return {open,folder,garden,tick};
}
test('three crop cycles, stages, no replacement or repeat collection, persisted harvest',t=>{
  const {open,tick,garden}=fixture(t);
  assert.equal(stage(null,0),-1);
  assert.deepEqual(Object.values(durations),[900000,1800000,2700000]);
  tick(0);
  for(const crop of Object.keys(durations)){
    garden.change({action:'plant',crop});
    assert.throws(()=>garden.change({action:'plant',crop:'turnip'}));
    for(let i=0;i<4;i++){
      assert.equal(stage(crop,garden.read().elapsed),i);
      assert.throws(()=>garden.change({action:'harvest'}));
      for(let n=0;n<durations[crop]/60000;n++)tick(15);
    }
    assert.equal(stage(crop,open().read().elapsed),4);
    const old=garden.read();
    tick(30);
    assert.deepEqual(garden.read(),old);
    garden.change({action:'harvest'});
    assert.throws(()=>garden.change({action:'harvest'}));
    assert.equal(open().read().harvests[crop],1);
  }
});
test('hidden and suspended time do not advance crops; restarting restores progress and weather',t=>{
  const {garden,tick,open}=fixture(t);
  tick(0);garden.change({action:'plant',crop:'pumpkin'});
  tick(15);tick(3600);tick(8,false);tick(30,false);tick(10);
  assert.equal(open().read().elapsed,23000);
  tick(7);
  garden.change({action:'daylight',daylight:false});
  garden.change({action:'weather',weather:'rain'});
  assert.deepEqual(open().read(),garden.read());
  for(const bad of [undefined,{action:'plant',crop:'toString'},{action:'weather',weather:'flood'},{action:'daylight',daylight:'no'}])
    assert.throws(()=>garden.change(bad));
  assert.equal(open().read().elapsed,30000);
});
test('a malformed garden is left intact',t=>{
  const {folder,open}=fixture(t);
  const file=path.join(folder,'garden.json');
  fs.writeFileSync(file,'invalid');
  const g=open();
  assert.throws(()=>g.change({action:'plant',crop:'turnip'}),/保留/);
  assert.equal(fs.readFileSync(file,'utf8'),'invalid');
});
test('automatic ledge variants respect independent sliders and do not replace ordinary walks',()=>{
  for(const avail of [false,true])for(const value of [0,3,5,10]){
    let hits=0;
    for(let i=0;i<10;i++){
      const draws=avail?[0.1,0.3,(i+0.5)/10]:[0.1,(i+0.5)/10];
      const trip=pickVisit(avail,{fish:avail?0:value,vine:avail?value:0},()=>draws.shift());
      assert.equal(trip.kind,avail?'climb':'sit');
      if(trip.extra){assert.equal(trip.extra,avail?'vine':'fish');hits++;}
    }
    assert.equal(hits,value);
    assert.equal(pickVisit(avail,{fish:value,vine:value},()=>0.4),null);
  }
});
test('all eight named farm movements are available by direct chat',()=>{
  for(const [text,key] of Object.entries({'拔萝卜':'turnip','提壶浇花':'water','钻干草堆':'hay','小鸡排队':'chicks','蝴蝶停芽':'flutter','钓到旧靴子':'boot','敲开晶球':'geode','整理小芽':'sprout'})){
    assert.equal(replyTo(text).action,key);
    assert.notEqual(replyTo('不要'+text).action,key);
  }
});
