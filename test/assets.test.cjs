'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { inflateSync } = require('node:zlib');
const { canvas, grid, images, states } = require('../assets/junimo/manifest.json');

function paeth(a, b, c) {
  const x = Math.abs(b - c), y = Math.abs(a - c), z = Math.abs(a + b - 2 * c);
  return x <= y && x <= z ? a : y <= z ? b : c;
}

// 只解码本项目约定的 8 位、无交错、RGBA PNG，不依赖 Electron 或原始图片。
function decode(file) {
  const data = readFileSync(join(__dirname, '../assets/junimo', file));
  assert.equal(data.toString('hex', 0, 16), '89504e470d0a1a0a0000000d49484452');
  assert.equal(data.readUInt32BE(16), canvas.width);
  assert.equal(data.readUInt32BE(20), canvas.height);
  assert.deepEqual([...data.subarray(24, 29)], [8, 6, 0, 0, 0]);
  const chunks = [];
  for (let i = 8; i < data.length;) {
    const end = i + 8 + data.readUInt32BE(i);
    if (data.toString('ascii', i + 4, i + 8) === 'IDAT') chunks.push(data.subarray(i + 8, end));
    i = end + 4;
  }
  const stride = canvas.width * 4;
  const raw = inflateSync(Buffer.concat(chunks));
  assert.equal(raw.length, (stride + 1) * canvas.height);
  const pixels = Buffer.alloc(stride * canvas.height);
  let i = 0, j = 0;
  while (i < raw.length) {
    const filter = raw[i++];
    assert.ok(filter <= 4);
    for (let x = 0; x < stride; x++, j++) {
      const a = x < 4 ? 0 : pixels[j - 4];
      const b = pixels[j - stride] ?? 0;
      const c = x < 4 ? 0 : pixels[j - stride - 4] ?? 0;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b
        : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      pixels[j] = raw[i++] + pred;
    }
  }
  return pixels;
}

function checkGrid(file) {
  const pixels = decode(file);
  const tiles = [];
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const rgba = pixels.readUInt32BE(4 * (y * canvas.width + x));
      const alpha = rgba & 255;
      const u = Math.floor((x - grid.x) / grid.cell);
      const v = Math.floor((y - grid.y) / grid.cell);
      if (u < 0 || v < 0 || u >= grid.columns || v >= grid.rows) {
        if (alpha) assert.fail(`${file} 外部残留像素 ${x},${y}`);
        continue;
      }
      if (alpha !== 0 && alpha !== 255) assert.fail(`${file} 半透明边缘 ${x},${y}`);
      const index = v * grid.columns + u;
      tiles[index] ??= rgba;
      if (tiles[index] !== rgba) assert.fail(`${file} 格内杂色 ${x},${y}`);
    }
  }
  return tiles.map(p => p & 255 ? p >>> 8 : null);
}

test('抱苹果时先伸手，双手贴住果实再一起举起，松手后回到垂手姿势', () => {
  const {poseAt,rasterPose,durations} = require('../src/gestures.js');
  const pixels=decode('04_smile.png');
  const source=Uint32Array.from({length:14*15},(_,i)=>{
    const x=grid.x+grid.cell*(1+i%14), y=grid.y+grid.cell*(18+Math.floor(i/14));
    return pixels.readUInt32LE((y*canvas.width+x)*4);
  });
  const ink=source[130];
  const red=new Set([0xff5049f4,0xff4120aa]);
  const fruit=new Set([...red,0xffddf9ff]); // including the cream highlight
  const rest=rasterPose(source,poseAt('rest',0));
  const frame=ms=>rasterPose(source,poseAt('apple',ms));
  const end=durations.apple;
  assert.deepEqual(frame(0),rest);
  assert.deepEqual(frame(end-1),rest);
  const heights=new Set();
  for(let ms=0;ms<end;ms+=30){
    const pose=poseAt('apple',ms);
    const cells=frame(ms);
    assert.equal(pose.model,'apple'); // no raised balloon arms, even during entry and exit
    const edge=Math.min(ms,end-ms);
    if(edge<360){
      assert(!cells.some(c=>red.has(c)));
      continue;
    }
    const at=(x,y)=>cells[y*20+x];
    for(let y=0;y<15;y++){
      for(const x of [0,1,2,3,16,17,18,19])assert.equal(at(x,y),0,'stray arm at '+ms);
    }
    const ground=Math.floor(cells.findLastIndex(c=>red.has(c))/20);
    heights.add(ground);
    assert.equal(ground,edge<840?14:13);
    const grip=ground-2;
    for(const side of [x=>x,x=>19-x]){
      // Trace from the body outline across each forearm to the fruit.
      for(const x of [4,5,6])assert.equal(at(side(x),grip-1),ink);
      assert.equal(at(side(7),grip),ink);
      const tip=pose.face==='happy'?8:7;
      assert.equal(at(side(tip),grip),ink);
      assert(fruit.has(at(side(tip+1),grip)),'missing contact at '+ms);
    }
    assert.equal(cells.filter(c=>c===source[157]).length,4);
  }
  assert.deepEqual([...heights],[14,13]);
});

test('9 张 512×512 透明 PNG 具有一致的气泡、角色和无杂色的像素格', () => {
  assert.deepEqual(canvas, { width: 512, height: 512 });
  assert.deepEqual(grid, { x: 144, y: 24, cell: 14, columns: 16, rows: 33 });
  assert.equal(images.length, 9);
  const symbols = new Set();
  let reference;
  for (const image of images) {
    const { file } = image;
    for (const state of image.states) assert.equal(states[state].file, file);
    const tiles = checkGrid(file);
    const count = color => tiles.filter(c => c === color).length;
    assert.equal(tiles.filter(c => c !== null).length, 317, file);
    assert.ok(count(0xffffff) >= 66, file + ' 气泡白底');
    assert.equal(count(0x6edde9), 10, file + ' 青色高光');
    assert.equal(count(0xd691e1), 4, file + ' 粉色腮红');
    if (file === '01_heart.png') {
      assert.equal(count(0xf94842), 40);
      assert.equal(count(0xf7dd45), 2);
    }
    if (file === '02_drop.png') {
      assert.equal(count(0x2396f1), 15);
      assert.equal(count(0x1565c1), 8);
      assert.equal(tiles[7 * 16 + 8], 0xffffff);
    }
    // 符号只占气泡内部；保留所有外框、尾部、留白、角色和符号透明度作逐格比较。
    const frame = tiles.map((color, i) => {
      const u = i % 16, v = Math.floor(i / 16);
      const inside = (u >= 2 && u <= 12 && v >= 2 && v <= 9)
        || (v === 10 && u >= 7 && u <= 9) || (v === 11 && u === 8);
      return inside && color !== null ? 0xffffff : color;
    });
    reference ??= frame;
    assert.deepEqual(frame, reference, file);
    symbols.add(tiles.join(','));
  }
  assert.equal(symbols.size, 9);
});
