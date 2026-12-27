'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {defaultUnit, sizes, place, size, anchor, bodyHeight, restorePlacement} = require('../src/placement.cjs');

test('Standing height uses the 15 body rows at every pet size', () => {
  const heights = [45,70,105];
  assert.deepEqual([...sizes.keys()].map(unit=>bodyHeight(size(unit))),heights);
  // On a non-exact aspect ratio, use the smaller source-grid scale, like the painter.
  assert.equal(bodyHeight({width:60,height:173}),45);
  assert.equal(bodyHeight({width:93,height:111}),45);
});

test('Default keeps the 70-pixel sprite and all sizes stay inside a monitor', () => {
  assert.deepEqual(size(defaultUnit),{width:131,height:173});
  for (const area of [{x:-1600,y:-100,width:1600,height:840},{x:0,y:20,width:1920,height:1060}]) {
    for (const unit of sizes.keys()) {
      for (const position of [undefined, {x:-4000,y:-4000},{x:4000,y:4000}]) {
        const r = place(area, unit, position);
        assert(r.x >= area.x && r.y >= area.y);
        assert(r.x+r.width <= area.x+area.width && r.y+r.height <= area.y+area.height);
      }
    }
  }
});

test('Upgrade preserves the foot anchor for all five former sizes without repeated drift', () => {
  assert.deepEqual([...sizes.values()],['小号','标准（默认）','放大']);
  for (const unit of [3,defaultUnit,7,10,14]) {
    const old = {unit,x:-505,y:341};
    const saved = restorePlacement(old);
    assert.equal(saved.unit,Math.min(unit,7));
    const rect = size(saved.unit);
    assert.equal(saved.position.y+rect.height,341+Math.round(37*unit));
    assert(Math.abs(saved.position.x+rect.width/2+505-Math.round(20*unit)/2)<=0.5);
    assert.deepEqual(restorePlacement({unit:saved.unit,frameCols:28,...saved.position}),saved);
  }
  assert.deepEqual(restorePlacement({unit:265,x:3,y:Infinity}),{unit:defaultUnit});
});

test('Resize keeps the window centered over the previous baseline', () => {
  const b = {x:900,y:400,...size(defaultUnit)};
  for (const unit of sizes.keys()) {
    const pos = anchor(b,unit);
    const dims = size(unit);
    assert.equal(pos.y+dims.height,b.y+b.height);
    assert(Math.abs(pos.x+dims.width/2-b.x-b.width/2) <= 0.5);
  }
});
