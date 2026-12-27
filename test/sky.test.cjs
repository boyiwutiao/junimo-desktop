'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {conditions,light,decorate}=require('../src/garden-sky.js');

test('daylight uses local hour boundaries and never overrides manual weather',()=>{
  for(const [h,period] of [[0,'night'],[4,'night'],[5,'dawn'],[7,'dawn'],[8,'day'],[16,'day'],
    [17,'dusk'],[19,'dusk'],[20,'night'],[23,'night']]){
    const when=new Date(2027,6,1,h,0);
    for(const weather of ['sunny','rain','snow']){
      assert.deepEqual(conditions({weather},when),{period,weather});
      assert.deepEqual(conditions({weather,daylight:false},when),{period:'day',weather});
    }
  }
});

test('offline weather persists per three-hour slot and auto snow is seasonal',()=>{
  const choices=new Set();
  for(let month=0;month<12;month++)for(let day=1;day<28;day++)for(let h=0;h<24;h+=3){
    const t=new Date(2027,month,day,h);
    const {weather}=conditions({weather:'auto'},t);
    assert.equal(conditions({},new Date(2027,month,day,h+2,59,59)).weather,weather);
    assert.equal(conditions({weather:'bogus'},t).weather,weather);
    if(month>=2&&month<11)assert.notEqual(weather,'snow');
    choices.add(weather);
  }
  assert.deepEqual(choices,new Set(['sunny','rain','snow']));
});

test('all four seasons and the classic background keep hard pixels with distinct light levels',()=>{
  const index=(x,y)=>(y*144+x)*4;
  for(const c of [0xc2e9f3,0x76d3f6,0xffdaa6,0x8dc6eb,0xa1e0f4]){
    const img=new Uint8ClampedArray(144*50*4);
    for(let i=0;i<img.length;i+=4)img.set([c>>16,(c>>8)&255,c&255,255],i);
    img.set([85,184,80,255],index(14,42));
    const unique=new Set();
    for(const p of ['dawn','day','dusk','night'])for(const w of ['sunny','rain','snow']){
      const result=img.slice();
      light(result,p,w);
      assert(result.every((v,i)=>i%4!==3||v===255));
      if(p==='day'&&w==='sunny')assert.deepEqual(result,img);
      else assert.notDeepEqual(result.slice(index(14,42),index(15,42)),img.slice(index(14,42),index(15,42)));
      if(p==='night')assert(result[2]>result[0] && result[0]<64);
      unique.add(result.slice(0,3).toString());
    }
    assert.equal(unique.size,12);
  }
});

test('snow, rain and star pixels are discrete and move, while clear days hold still',()=>{
  function timeline(p,w,i){
    const pixels=[];
    decorate({fillRect(...rect){assert(rect.every(Number.isInteger));pixels.push([this.fillStyle,...rect]);}},p,w,i);
    return pixels;
  }
  assert.equal(timeline('day','sunny',0).length,0);
  for(const [p,w] of [['day','rain'],['day','snow'],['night','sunny']]){
    const first=timeline(p,w,0);
    assert(first.length>15);
    assert.notDeepEqual(first,timeline(p,w,8));
    assert.deepEqual(first,timeline(p,w,0));
  }
  assert.notDeepEqual(timeline('dawn','sunny',0),timeline('dusk','sunny',0));
});
