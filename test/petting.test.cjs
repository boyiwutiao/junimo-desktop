'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const HeadStrokes = require('../src/petting.js');

test('one pass and return works in either direction, including 9 DIP at mini scale', () => {
  for (const points of [[13, 6, 10], [20/3, 29/3, 20/3]]) {
    const head = new HeadStrokes();
    assert.deepEqual(points.map((x, i) => head.move(x, 24 + i, i*180)), [false, false, true]);
  }
});

test('a densely sampled stroke tolerates small changes of direction near the turn', () => {
  const head = new HeadStrokes();
  const xs = [7, 8, 8.4, 8.2, 9, 10, 11, 10.7, 11.2, 10, 9, 8.3, 8.2];
  const triggers = xs.map((x, i) => head.move(x, 25 + Math.sin(i), i*12));
  assert.equal(triggers.indexOf(true), xs.length - 1);
});

test('hover, jitter, vertical moves and a single sweep do not count', () => {
  const head = new HeadStrokes();
  for (let i = 0; i < 240; i++) {
    assert.equal(head.move(10 + Math.sin(i), 25, i*10), false);
  }
  for (const [i, y] of [22, 23, 25, 28, 24, 22].entries()) assert.equal(head.move(10, y, 2500 + i*30), false);
  head.reset();
  for (const [i, x] of [5, 7, 11, 10.9, 14, 12].entries()) assert.equal(head.move(x, 25, i*50), false);
});

test('crossing the bubble, feet or sides, or moving too far vertically breaks the stroke', () => {
  for (const [x, y] of [[11, 10], [11, 32], [17, 24], [3, 24], [11, 28]]) {
    const head = new HeadStrokes();
    assert.equal(head.move(7, 24, 0), false);
    assert.equal(head.move(12, 24, 100), false);
    assert.equal(head.move(x, y, 200), false);
    assert.equal(head.move(7, 24, 300), false);
  }
});

test('a pause or a long slow drift cannot complete a stale stroke', () => {
  const head = new HeadStrokes();
  head.move(6, 25, 0);
  head.move(12, 25, 100);
  assert.equal(head.move(6, 25, 700), false);
  for (const [i, x] of [7, 8, 10, 8, 7].entries()) assert.equal(head.move(x, 25, 1000 + i*350), false);
  assert.equal(head.move(12, 25, 2500), true);
});

test('reset cancels partial strokes and retains the cooldown without banking moves', () => {
  const head = new HeadStrokes();
  head.move(7, 25, 0);
  head.move(12, 25, 50);
  head.reset();
  assert.equal(head.move(7, 25, 100), false);
  assert.equal(head.move(12, 25, 200), false);
  assert.equal(head.move(7, 25, 300), true);
  head.reset();
  assert.equal(head.move(7, 25, 1600), false);
  assert.equal(head.move(12, 25, 1700), false);
  assert.equal(head.move(7, 25, 1800), false);
  assert.equal(head.move(12, 25, 1900), false);
  assert.equal(head.move(7, 25, 2000), false);
  assert.equal(head.move(12, 25, 2100), true);
});
