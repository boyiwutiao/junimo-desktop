'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {describe,draw,validBirthday} = require('../src/calendar.js');
const calendarSource = readFileSync(require.resolve('../src/calendar.js'),'utf8');

const date = iso=>new Date(iso+'T12:00:00');
const cases = [
  ['2026-03-14','spring'],['2026-07-01','summer'],['2026-11-11','autumn'],['2026-12-26','winter'],
  ['2026-01-01','newYear'],['2026-02-14','valentine'],['2026-02-17','springFestival'],
  ['2026-03-03','lantern'],['2026-06-19','dragonBoat'],['2026-09-25','midAutumn'],
  ['2026-10-31','halloween'],['2026-12-25','christmas'],['2026-12-25','birthday',{birthday:'12-25'}]
];

test('season boundaries use local months, including the December wraparound',()=>{
  const seasons=['winter','winter','spring','spring','spring','summer',
    'summer','summer','autumn','autumn','autumn','winter'];
  for (const [index,season] of seasons.entries()) {
    for (const d of [new Date(2026,index,1),new Date(2026,index+1,0,23,59,59)]) {
      const info=describe(d,{holidays:false});
      assert.equal(info.key,season);
      assert.equal(info.season,season);
      assert.equal(info.holiday,null);
    }
  }
});

test('birthday, holidays and seasonal decorations respect priority and separate switches',()=>{
  const christmas=date('2026-12-25');
  assert.equal(describe(christmas,{birthday:'12-25'}).key,'birthday');
  assert.equal(describe(christmas,{seasons:false}).key,'christmas');
  assert.equal(describe(christmas,{birthday:'12-25',holidays:false}).key,'winter');
  const off=describe(christmas,{seasons:false,holidays:false,birthday:'12-25'});
  assert.equal(off.key,null);
  assert.equal(off.action,null);
  assert.equal(draw({},off,0,60,111),false);
  assert.equal(describe(date('2026-12-26'),{seasons:false}).key,null);
  for (const key of ['','01-01','02-29','06-30','12-31']) assert(validBirthday(key));
  for (const key of [null,1,'00-11','04-31','11-00','13-02','02-30','2-9',' 02-11','2010-05-13']) {
    assert(!validBirthday(key));
  }
  assert.equal(describe(date('2028-02-29'),{birthday:'02-29'}).key,'birthday');
  assert.notEqual(describe(date('2027-02-28'),{birthday:'02-29'}).key,'birthday');
});

test('Chinese festivals move with the lunar calendar and never repeat in a leap month',()=>{
  for (const day of ['2024-02-10','2025-01-29','2026-02-17','2027-02-06','2028-01-26','2030-02-03']) {
    const d=date(day);
    assert.equal(describe(d).holiday,'springFestival',day);
    d.setDate(d.getDate()+1);
    assert.notEqual(describe(d).holiday,'springFestival',day);
    d.setDate(d.getDate()+13);
    assert.equal(describe(d).holiday,'lantern',day);
  }
  assert.equal(describe(date('2028-05-28')).holiday,'dragonBoat');
  assert.notEqual(describe(date('2028-06-27')).holiday,'dragonBoat');
});

test('browser export works offline even when the runtime omits the Chinese calendar',()=>{
  const window={};
  runInNewContext(calendarSource,{window,Intl:{}});
  assert.equal(window.JunimoCalendar.describe(date('2026-12-25')).key,'christmas');
  assert.equal(window.JunimoCalendar.describe(date('2026-04-02')).key,'spring');
});

test('seasonal responses follow the selected motion and return to the idle drawing',()=>{
  for (const [iso] of cases.slice(0,4)){
    const info=describe(date(iso));
    function render(progress){
      const cells=[];
      draw({fillRect:(x,y,w,h)=>{
        assert(x>0 && x+w<20 && y>0 && y+h<=14);
        cells.push([x,y]);
      }},info,1350,20,37,progress);
      return cells;
    }
    const initial=render(null);
    assert.deepEqual(render(0),initial);
    assert.notDeepEqual(render(0.5),initial);
    assert.deepEqual(render(1),initial);
    for(let i=0;i<=100;i++)render(i/100);
  }
});

test('each motif animates in hard integer cells above the pet, at every display scale',()=>{
  const signatures=new Set();
  for (const [iso,key,options] of cases) {
    const info=describe(date(iso),options);
    assert.equal(info.key,key);
    assert(info.label && info.action);
    const frames=new Set();
    for (const [width,height] of [[20,37],[60,111],[116,216],[140,259],[560,1036]]) {
      const cells=[];
      const ctx={canvas:{width,height},fillStyle:'#abcdef',fillRect(x,y,w,h) {
        assert([x,y,w,h].every(Number.isInteger),key);
        assert(x>0 && y>0 && w>0 && h>0 && x+w<width,key);
        assert(y+h<=Math.ceil(height*14/37),key);
        assert.match(this.fillStyle,/^#[0-9a-f]{6}$/i);
        cells.push([x,y,w,h,this.fillStyle]);
      }};
      for (let frame=0;frame<=32;frame++) {
        cells.length=0;
        assert(draw(ctx,info,frame*150));
        assert.equal(ctx.fillStyle,'#abcdef');
        assert(cells.length>0);
        if (width!==20) continue;
        const signature=JSON.stringify(cells);
        if (!frame) signatures.add(signature);
        if (frame===32) assert.equal(signature,frames.values().next().value,key);
        frames.add(signature);
      }
    }
    assert(frames.size>=3,key);
  }
  assert.equal(signatures.size,cases.length);
});
