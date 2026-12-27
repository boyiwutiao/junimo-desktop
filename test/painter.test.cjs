'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { states } = require('../assets/junimo/manifest.json');
const code = readFileSync(require.resolve('../src/painter.js'), 'utf8');
const original = [0x4591c5, 0x325e85, 0x6edde9, 0x060c3c, 0xd691e1, 0xffffff];

// 记录 Canvas 2D 的绘制命令，使用可控时钟验证动画时序及所有缩放档的边界。
function rig(unit = 7, dpr = 1, config = {motion:'still', bubbles:'always'}) {
  let now = 0, timer = null, resize;
  const calls = [];
  const bodyWrites = [];
  const pixels = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  class OffscreenCanvas {
    constructor(width,height) { this.width=width; this.height=height; }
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
  const canvas = {
    clientWidth: unit * 20, clientHeight: unit * 37, getContext: () => ctx,
    addEventListener(name, fn) { this[name] = fn; },
    removeEventListener(name) { delete this[name]; }
  };
  const poses = [];
  const gestures = require('../src/gestures.js');
  const window = {
    JunimoGestures: {...gestures, rasterPose(source,pose) {
      poses.push(pose);
      return gestures.rasterPose(source,pose);
    }},
    devicePixelRatio: dpr,
    addEventListener: (_, fn) => { resize = fn; },
    removeEventListener: () => { resize = null; }
  };
  vm.runInNewContext(code, {
    window, OffscreenCanvas, performance: { now: () => now },
    setTimeout: fn => { timer = fn; }, clearTimeout: () => { timer = null; },
    Math: Object.assign(Object.create(Math), { random: () => 0.5 })
  });
  const painter = new window.PetPainter(canvas, null, config);
  return {
    painter, calls, canvas, ctx, bodyWrites, poses,
    set(state) { painter.setSprite(state, states[state], states[state].animation); },
    tick(time) { now = time; timer?.(); },
    active: () => !!timer, listening: () => !!resize
  };
}

test('mini pet fits a 150px Codex gap at 200%, including a whole smaller balloon',()=>{
  const r=rig(3,2,{motion:'still',bubbles:'auto'});
  r.set('SLEEP');
  r.painter.perch('stand',36);
  assert.equal(r.painter.perchOffset,-30);
  assert.deepEqual(r.calls[0].slice(5),[60,108,90]);
  r.set('THINKING');
  r.tick(330);
  const balloon=r.calls.find(c=>c[2]===16);
  assert.equal(balloon[6],48);
  assert.ok(balloon[5]>=0 && balloon[5]+balloon[7]<60);
  assert.equal(r.poses.at(-1).model,'work');
  assert.deepEqual(r.calls.find(c=>c[2]===18).slice(5),[60,108,90]);
  r.painter.perch('stand',66);
  assert(!r.calls.some(c=>c[2]===16));
  assert.deepEqual(r.calls.find(c=>c[2]===18).slice(5),[0,108,90]);
  r.painter.perch(null);
  assert.equal(r.painter.perchOffset,0);
  assert(r.calls.some(c=>c[2]===16 && c[6]>=96));
  r.painter.destroy();
});

test('the 15-row body stays fully visible at the minimum perch height in all sizes and DPIs',()=>{
  const {sizes,size,bodyHeight}=require('../src/placement.cjs');
  for(const unit of sizes.keys())for(const dpr of [1,1.25,1.5,1.75,2]){
    const r=rig(unit,dpr);
    const rect=size(unit);
    r.canvas.clientWidth=rect.width;
    r.canvas.clientHeight=rect.height;
    r.set('SLEEP');
    for(const pose of ['climb','approach','stand']){
      r.painter.perch(pose,rect.height-bodyHeight(rect));
      r.tick(120);
      const sprite=r.calls.find(c=>c[2]===18);
      assert(sprite && sprite[5]>=0 && sprite[5]<=1);
      assert(Math.abs(sprite[5]+sprite[7]-bodyHeight(rect)*dpr)<=1.1);
      assert(!r.calls.some(c=>c[2]===16));
    }
    r.painter.destroy();
  }
});

test('zero-size display transitions retry and hidden windows suspend until shown', () => {
  const r=rig();
  r.set('SLEEP');
  const w=r.canvas.clientWidth;
  r.canvas.clientWidth=0;
  r.tick(30);
  assert(r.active());
  r.canvas.clientWidth=w;
  r.tick(350);
  assert(r.active() && r.calls.length);
  r.painter.setHidden(true);
  assert(!r.active());
  r.set('THINKING');
  assert(!r.active());
  r.painter.setHidden(false);
  assert(r.active() && r.calls.length);
  r.painter.destroy();
});

test('a local expression can briefly overlay a busy pet and expires even if paused', () => {
  const r=rig(3,2,{bubbles:'auto'});
  r.set('THINKING');
  r.painter.reply('dance',states.NOTIFICATION);
  r.set('INPUT');
  r.tick(350);
  assert(r.calls.some(c=>c[2]===18));
  r.set('SLEEP');
  r.painter.setPaused(true);
  r.painter.reply('wave',states.HOVER);
  assert(r.calls.some(c=>c[2]===16));
  r.tick(2400);
  assert(!r.active());
  assert(!r.calls.some(c=>c[2]===16));
});

test('standing and walking use lowered arms unless an overhead balloon is visible', () => {
  const r=rig(3,2,{motion:'still',bubbles:'auto'});
  r.set('SLEEP');
  assert.deepEqual(r.calls[0].slice(0,4),[1,0,18,15]);
  r.painter.setWalking(1);
  assert.deepEqual(r.calls[0].slice(0,4),[1,0,18,14]);
  r.painter.setPaused(true);
  assert.deepEqual(r.calls[0].slice(0,4),[1,0,18,15]);
  r.painter.setPaused(false);
  r.painter.reply('hop',states.SUCCESS_HEART,true);
  assert.equal(r.poses.at(-1).left,'up');
  assert.equal(r.poses.at(-1).right,'up');
  r.painter.setBubbles('off');
  r.tick(460);
  assert.equal(r.poses.at(-1).left,'low');
  assert.equal(r.poses.at(-1).right,'low');
});

test('a chat run faces its desktop destination across task phase changes', () => {
  const r=rig();
  r.set('THINKING');
  r.painter.reply('run',states.HOVER,false,-1);
  assert.equal(r.poses.at(-1).model,'run');
  assert.equal(r.poses.at(-1).facing,-1);
  r.set('INPUT');
  r.tick(250);
  assert.equal(r.poses.at(-1).facing,-1);
  r.painter.reply('run',states.HOVER,false,1);
  assert.equal(r.poses.at(-1).facing,1);
});

test('a paused transparent canvas repaints after restore without restarting animation', () => {
  const r = rig();
  r.set('SLEEP');
  r.painter.setPaused(true);
  const expected = r.calls.slice();
  for (const refresh of [r.painter.repaint, r.canvas.contextrestored]) {
    r.calls.length = 0;
    refresh();
    assert.deepEqual(r.calls, expected);
    assert.equal(r.active(), false);
  }
  r.painter.destroy();
  assert.equal(r.canvas.contextrestored, undefined);
});

test('window outline preserves holes and rounds outwards at fractional screen scales', () => {
  const {outline} = require('../src/painter.js');
  const width = 43, height = 35;
  const data = new Uint8ClampedArray(width*height*4);
  for (let y=3; y<32; y++) {
    for (let x=4; x<39; x++) {
      if (x>10 && x<33 && y>10 && y<23) continue;
      data[(y*width+x)*4+3] = 255;
    }
  }
  for (const scale of [1,1.25,1.5,1.75,2,2.5,3]) {
    const rects = outline({data,width,height},scale);
    assert.equal(rects.length,4);
    const contains = (x,y) => rects.some(r => r.x*scale<=x && r.y*scale<=y &&
      (r.x+r.width)*scale>=x+1 && (r.y+r.height)*scale>=y+1);
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
      const solid = !!data[(y*width+x)*4+3];
      if (solid || scale === 1) assert.equal(contains(x,y),solid);
    }
    assert(!contains(0,0) && !contains(21,17) && !contains(width-1,height-1));
  }
  data.fill(0);
  assert.deepEqual(outline({data,width,height},2),[]);
});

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

test('walking alternates the planted foot every 250 ms and mirrors for leftward travel', () => {
  for (const direction of [-1, 1]) {
    const r = rig();
    r.set('SLEEP');
    r.painter.setWalking(direction);
    const start = r.calls.slice();
    assert.deepEqual(start[1], [1, 18, 14, 14, 21, 140, 98, 98]);
    assert.deepEqual(start[2], [3, 32, 1, 1, 35, 238, 7, 7]);
    assert.deepEqual(start[3], [12, 32, 1, 1, 98, 238, 7, 7]);
    for (const t of [125, 375, 625, 875]) {
      r.tick(t);
      const leftUp = (t % 500 < 250) === (direction === 1);
      const air = r.calls[leftUp ? 2 : 3], ground = r.calls[leftUp ? 3 : 2];
      assert.equal(ground[5] + ground[7], 245);
      assert.ok(air[5] + air[7] < 245);
      assert.ok(r.calls[1][5] < start[1][5]);
      assert.ok(r.calls[2][4] > start[2][4] && r.calls[3][4] < start[3][4]);
      const pose = r.calls.slice();
      r.painter.setWalking(direction);
      r.painter.setPalette({ body: '#87af41', shadow: '#406c2f', light: '#c5e742' });
      assert.deepEqual(r.calls, pose);
    }
    r.tick(1000);
    assert.deepEqual(r.calls, start);
    r.painter.destroy();
  }
});

test('stopping, pausing and leaving idle immediately restore both original feet', () => {
  const r = rig();
  r.set('SLEEP');
  const normal = () => {
    assert.equal(r.calls.length, 2);
    assert.deepEqual(r.calls[1].slice(0, 4), [1, 18, 14, 15]);
  };
  r.painter.setWalking(1);
  r.tick(125);
  r.painter.setWalking(0);
  normal();
  r.painter.setWalking(-1);
  r.tick(250);
  r.painter.setPaused(true);
  normal();
  r.painter.setWalking(1);
  assert.equal(r.active(), false);
  r.painter.setPaused(false);
  normal();
  r.painter.setWalking(1);
  r.tick(375);
  r.set('HOVER');
  r.painter.setWalking(-1);
  normal();
  r.set('SLEEP');
  normal();
  r.painter.destroy();
});

test('idle actions are preempted by work, walking and pause without leaving a stale bubble', () => {
  const r = rig(3,2,{motion:'hop',bubbles:'auto'});
  const hasBubble = () => r.calls.some(rect => rect[2]===16 && rect[3]===16);
  r.set('SLEEP');
  r.tick(450);
  assert(!hasBubble());
  assert(r.calls[0][5] < 105);
  r.set('THINKING');
  assert(hasBubble());
  r.painter.setMotion('dance');
  assert(hasBubble());
  r.painter.setBubbles('off');
  assert(!hasBubble());
  r.set('SUCCESS_HEART');
  r.tick(670);
  assert(!hasBubble());
  assert.equal(r.calls.length,1);
  r.painter.setBubbles('work');
  assert(hasBubble());
  r.set('SLEEP');
  r.painter.setWalking(1);
  r.tick(820);
  assert(!hasBubble());
  assert.equal(r.calls[0][3],14);
  r.painter.setPaused(true);
  assert(!hasBubble() && !r.active());
  r.painter.setBubbles('always');
  assert(hasBubble() && !r.active());
  r.painter.destroy();
});

test('the wider hay pose keeps a fixed baseline, transparent side margins and a centered exit',()=>{
  for(const unit of [3,14/3,7])for(const dpr of [1,1.25,1.5,1.75,2]){
    const r=rig(unit,dpr,{motion:'hay',bubbles:'auto'});
    r.canvas.clientWidth=Math.round(unit*28);
    r.canvas.clientHeight=Math.round(unit*37);
    r.set('SLEEP');
    const rest=r.calls[0];
    const {width,height}=r.canvas;
    for(let ms=120;ms<=3600;ms+=120){
      r.tick(ms);
      assert.equal(r.calls.length,1);
      const [sx,sy,cols,rows,x,y,w,h]=r.calls[0];
      assert.deepEqual([sx,sy,cols,rows],[1,0,26,25]);
      assert.equal(w,Math.round(26*height/37));
      assert(x>0 && x+w<width && y>0 && y+h<height);
      assert(Math.abs(x*2+w-width)<=1);
      assert.equal(y+h,rest[5]+rest[7]);
    }
    r.tick(3720);
    assert.deepEqual(r.calls[0],rest);
    r.painter.destroy();
  }
});

test('head strokes only borrow the heart image, work supersedes reactions, hidden mode stays quiet', () => {
  const r = rig(3,2,{});
  const bubble = () => r.calls.some(rect => rect[2]===16 && rect[3]===16);
  r.set('HOVER');
  assert(!bubble());
  r.painter.react('pet',states.SUCCESS_HEART);
  assert(bubble());
  r.tick(250);
  r.painter.setBubbles('off');
  assert(!bubble());
  r.painter.setBubbles('auto');
  r.set('INPUT');
  assert(bubble());
  r.painter.react('pet',states.SUCCESS_HEART);
  assert.equal(r.calls.length,2);
  r.set('SLEEP');
  assert(!bubble());
  r.set('HOVER');
  r.painter.react('pet',states.SUCCESS_HEART);
  r.tick(1900);
  assert(!bubble());
  r.painter.destroy();
});

test('new actions, lifted items, carrying and falling fit all sizes at fractional DPI', () => {
  for (const unit of [3,14/3,7,10,14]) for (const scale of [1,1.25,1.5,1.75,2]) {
    let runs=0;
    const r = rig(unit,scale,{onRun:() => runs++});
    r.set('SLEEP');
    let now = 0;
    for (const mode of ['nap','apple','treasure','spin','run','carry','land']) {
      if (mode==='carry' || mode==='land') r.painter.react(mode);
      else r.painter.setMotion(mode);
      const duration=require('../src/gestures.js').durations[mode];
      for (let offset=0; offset<duration; offset+=40) {
        r.tick(now+offset);
        for (const rect of r.calls) {
          const [x,y,w,h]=rect.slice(4);
          assert(rect.every(Number.isInteger),mode);
          assert(x>=0 && y>=0 && x+w<=r.canvas.width && y+h<=r.canvas.height,mode);
        }
      }
      now += duration;
      r.tick(now);
    }
    assert.equal(runs,1);
    r.painter.destroy();
  }
});

test('all sprite drawing stays within the window on integer and fractional displays', () => {
  for (const unit of [3, 4, 14/3, 5, 6, 7, 8, 10, 12, 14]) {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2]) {
      const r = rig(unit, dpr);
      let time = 0;
      for (const state of [...Object.keys(states), 'walk-left', 'walk-right']) {
        const walk = state.startsWith('walk-');
        r.set(walk ? 'SLEEP' : state);
        if (walk) r.painter.setWalking(state === 'walk-left' ? -1 : 1);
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
