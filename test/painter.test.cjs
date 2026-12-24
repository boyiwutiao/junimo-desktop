'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { states } = require('../assets/junimo/manifest.json');
const code = readFileSync(require.resolve('../src/painter.js'), 'utf8');
const original = [0x4591c5, 0x325e85, 0x6edde9, 0x060c3c, 0xd691e1, 0xffffff];

// 记录 Canvas 2D 的绘制命令，使用可控时钟验证动画时序及所有缩放档的边界。
function rig(unit = 7, dpr = 1) {
  let now = 0, timer = null, resize;
  const calls = [];
  const bodyWrites = [];
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  class OffscreenCanvas {
    getContext() { return this; }
    createImageData = pixels;
    getImageData(x, y, w, h) {
      const patch = pixels(w, h);
      if (y === 18) {
        assert.deepEqual([x, y, w, h], [1, 18, 14, 15]);
        original.forEach((color, i) => {
          patch.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], 4 * i);
        });
      }
      return patch;
    }
    putImageData({ data }, x, y) {
      if (y !== 18) return;
      assert.equal(x, 1);
      bodyWrites.push(original.map((_, i) => {
        const start = 4 * i;
        assert.equal(data[start + 3], 255);
        return (data[start] << 16) | (data[start + 1] << 8) | data[start + 2];
      }));
    }
    drawImage() {}
  }
  const ctx = {
    clearRect() { calls.length = 0; },
    drawImage(image, ...rect) { calls.push(rect); },
    getImageData(x, y) { return { data: [0, 0, 0, x === 14 && y === 28 ? 255 : 0] }; }
  };
  const canvas = { clientWidth: unit * 20, clientHeight: unit * 37, getContext: () => ctx };
  const window = {
    devicePixelRatio: dpr,
    addEventListener: (_, fn) => { resize = fn; },
    removeEventListener: () => { resize = null; }
  };
  vm.runInNewContext(code, {
    window, OffscreenCanvas, performance: { now: () => now },
    setTimeout: fn => { timer = fn; }, clearTimeout: () => { timer = null; },
    Math: Object.assign(Object.create(Math), { random: () => 0.5 })
  });
  const painter = new window.PetPainter(canvas);
  return {
    painter, calls, canvas, ctx, bodyWrites,
    set(state) { painter.setSprite(state, states[state], states[state].animation); },
    tick(time) { now = time; timer?.(); },
    active: () => !!timer, listening: () => !!resize
  };
}

test('palette remaps only three colors and restores cached state without interrupting animation', () => {
  const r = rig();
  const blue = { body: '#4591c5', shadow: '#325e85', light: '#6edde9' };
  const alt = { body: '#87af41', shadow: '#406c2F', light: '#c5e742' };
  r.painter.setPalette(alt);
  r.set('HOVER');
  assert.deepEqual(r.bodyWrites.at(-1), [0x87af41, 0x406c2f, 0xc5e742, ...original.slice(3)]);
  r.tick(4000);
  r.painter.setPalette(blue);
  assert.equal(r.calls.length, 4);
  assert.deepEqual(r.bodyWrites.at(-1), original);
  r.tick(4150);
  r.set('SUCCESS_HEART');
  r.tick(4370);
  const peak = r.calls.slice();
  r.painter.setPalette(alt);
  assert.deepEqual(r.calls, peak);
  r.painter.setPaused(true);
  r.painter.setPalette({ body: '#123456', shadow: '#123456', light: '#123456' });
  assert.deepEqual(r.bodyWrites.at(-1).slice(0, 3), Array(3).fill(0x123456));
  r.set('HOVER');
  r.painter.setPalette(blue);
  r.set('SUCCESS_HEART');
  assert.deepEqual(r.bodyWrites.at(-1), original);
  assert.equal(r.active(), false);
  r.painter.destroy();
});

test('idle, blink, pause, hit testing and teardown at 2x pixel density', () => {
  const r = rig(7, 2);
  r.set('SLEEP');
  assert.deepEqual(r.calls[0], [0, 0, 16, 16, 28, 28, 224, 224]);
  assert.deepEqual(r.calls[1], [1, 18, 14, 15, 42, 280, 196, 210]);
  assert.equal(r.ctx.imageSmoothingEnabled, false);
  assert.equal(r.painter.hitTest(7, 14), true);
  assert.equal(r.painter.hitTest(7, 15), false);
  assert.equal(r.painter.hitTest(-1, 15), false);
  r.set('HOVER');
  r.tick(3999);
  assert.equal(r.calls.length, 2);
  r.tick(4000);
  assert.equal(r.calls.length, 4);
  r.tick(4150);
  assert.equal(r.calls.length, 2);
  r.painter.setPaused(true);
  r.set('ERROR');
  assert.equal(r.active(), false);
  assert.equal(r.calls[1][4], 42);
  r.painter.setPaused(false);
  assert.equal(r.active(), true);
  r.painter.destroy();
  assert.equal(r.active() || r.listening() || r.painter.hitTest(7, 14), false);
});

test('state transitions preserve pulse phase and only the heart bounces', () => {
  const r = rig();
  r.set('THINKING');
  r.tick(850);
  assert.equal(r.calls.length, 3); // 气泡、闪光、身体
  const phase = r.calls.slice();
  r.set('INPUT');
  assert.deepEqual(r.calls, phase);
  r.set('SUCCESS_HEART');
  const resting = r.calls[1];
  r.tick(1070);
  assert.ok(r.calls[1][6] > resting[6] && r.calls[1][5] < resting[5]);
  r.tick(1510);
  assert.equal(r.calls[1][6], resting[6]);
  r.set('ERROR');
  r.tick(1536);
  assert.notEqual(r.calls[1][4], 21);
  r.tick(1930);
  assert.equal(r.calls[1][4], 21);
});

test('all sprite drawing stays within the window on integer and fractional displays', () => {
  for (const unit of [3, 4, 14/3, 5, 6, 7, 8, 10, 12, 14]) {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2]) {
      const r = rig(unit, dpr);
      let time = 0;
      for (const state of Object.keys(states)) {
        r.set(state);
        for (let i = 0; i <= 1700; i += 23) {
          r.tick(time + i);
          for (const rect of r.calls) {
            const [x, y, w, h] = rect.slice(4);
            assert.ok(rect.every(Number.isInteger));
            assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0);
            assert.ok(x + w <= r.canvas.width && y + h <= r.canvas.height);
          }
        }
        time += 1700;
      }
      r.painter.destroy();
    }
  }
});
