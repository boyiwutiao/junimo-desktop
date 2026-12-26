'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {defaultUnit, sizes, place, size, anchor, bodyHeight} = require('../src/placement.cjs');

test('Standing height uses the 15 body rows at every pet size', () => {
  const heights = [45,70,105,150,210];
  assert.deepEqual([...sizes.keys()].map(unit=>bodyHeight(size(unit))),heights);
  // On a non-exact aspect ratio, use the smaller source-grid scale, like the painter.
  assert.equal(bodyHeight({width:60,height:173}),45);
  assert.equal(bodyHeight({width:93,height:111}),45);
});

test('Default is two thirds of 140×259 and all sizes stay inside a monitor', () => {
  assert.deepEqual(size(defaultUnit),{width:93,height:173});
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

test('Resize keeps the window centered over the previous baseline', () => {
  const b = {x:900,y:400,...size(defaultUnit)};
  for (const unit of sizes.keys()) {
    const pos = anchor(b,unit);
    const dims = size(unit);
    assert.equal(pos.y+dims.height,b.y+b.height);
    assert(Math.abs(pos.x+dims.width/2-b.x-b.width/2) <= 0.5);
  }
});
