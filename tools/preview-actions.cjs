'use strict';

const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { inflateSync } = require('node:zlib');
const { body, grid, canvas } = require('../assets/junimo/manifest.json');
const { blue, mint } = require('../assets/palettes.json');
const { poseAt, poseWidth, rasterPose, durations } = require('../src/gestures.js');

const actions = ['hop', 'wave', 'dance'];
const adventures = [
  'nap', 'apple', 'treasure',
  'spin', 'run', 'pet',
  'carry', 'land', 'work'
];
const unit = 8;
const step = 60;

function adventurePose(name, ms, cycle) {
  const duration = durations[name];
  if (!(duration > 0)) throw new Error(`缺少动作时长：${name}`);
  // 连续动作在整张 GIF 中循环整数次，避免末帧跳回起点时中断动作。
  if (name === 'run' || name === 'carry' || name === 'work') {
    const loops = Math.max(1, Math.round(cycle / duration));
    return poseAt(name, (ms * loops % cycle) * duration / cycle);
  }
  const pause = name === 'land' ? 1000 : 240;
  const loops = Math.max(1, Math.floor(cycle / (duration + pause)));
  const elapsed = ms % (cycle / loops);
  return elapsed < duration ? poseAt(name, elapsed) : poseAt('rest', 0);
}

function paeth(a, b, c) {
  const x = Math.abs(b - c), y = Math.abs(a - c), z = Math.abs(a + b - 2 * c);
  return x <= y && x <= z ? a : y <= z ? b : c;
}

// 只读取本项目的无交错 RGBA8 素材。按清单截取身体，保留透明格和原有五官。
function readBody() {
  const png = readFileSync(join(__dirname, '../assets/junimo/04_smile.png'));
  if (png.readUInt32BE(16) !== canvas.width || png.readUInt32BE(20) !== canvas.height ||
      png.toString('hex', 24, 29) !== '0806000000') throw new Error('素材尺寸或 PNG 格式不符');
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const end = offset + 8 + png.readUInt32BE(offset);
    if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') chunks.push(png.subarray(offset + 8, end));
    offset = end + 4;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = canvas.width * 4;
  const pixels = Buffer.alloc(stride * canvas.height);
  let i = 0, j = 0;
  while (i < raw.length) {
    const filter = raw[i++];
    if (filter > 4) throw new Error('未知 PNG 滤波器');
    for (let x = 0; x < stride; x++, j++) {
      const a = x < 4 ? 0 : pixels[j - 4];
      const b = pixels[j - stride] ?? 0;
      const c = x < 4 ? 0 : pixels[j - stride - 4] ?? 0;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b
        : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      pixels[j] = raw[i++] + pred;
    }
  }

  const rgba = hex => Buffer.from(hex.slice(1) + 'ff', 'hex').readUInt32LE();
  const colors = new Map(['body', 'shadow', 'light'].map(key => [rgba(blue[key]), rgba(mint[key])]));
  const source = new Uint32Array(14 * 15);
  for (let k = 0; k < source.length; k++) {
    const x = body.x + k % 14 * grid.cell;
    const y = body.y + Math.floor(k / 14) * grid.cell;
    const color = pixels.readUInt32LE((y * canvas.width + x) * 4);
    if (color >>> 24) source[k] = colors.get(color) ?? color;
  }
  return source;
}

function render(sprites, rowHeight, height, palette,columns,slot) {
  const width=slot*columns;
  const frame = Buffer.alloc(width * height);
  sprites.forEach(({ sprite, cols, dx, rise }, index) => {
    const left = index % columns * slot + (slot-cols*unit)/2 + dx;
    const top = (Math.floor(index / columns) + 1) * rowHeight - rise;
    for (let k = 0; k < sprite.length; k++) {
      const color = sprite[k];
      if (!(color >>> 24)) continue;
      if (!palette.has(color)) palette.set(color, palette.size);
      const x = left + k % cols * unit;
      const y = top + Math.floor(k / cols) * unit;
      const id = palette.get(color);
      for (let row = y; row < y + unit; row++) {
        const offset = row * width + x;
        frame.fill(id, offset, offset + unit);
      }
    }
  });
  return frame;
}

// GIF LZW 以低位在前的顺序写入。解码端的字典比编码端晚一个码增长。
function compress(frame) {
  const clear = 256, end = 257;
  const codes = new Map(), bytes = [];
  let size = 9, next = 258, bits = 0, count = 0;
  function emit(code) {
    bits |= code << count;
    count += size;
    while (count >= 8) {
      bytes.push(bits & 255);
      bits >>>= 8;
      count -= 8;
    }
    if (next === (1 << size) && size < 12) size++;
  }
  emit(clear);
  let prefix = frame[0];
  for (let i = 1; i < frame.length; i++) {
    const key = (prefix << 8) | frame[i];
    if (codes.has(key)) {
      prefix = codes.get(key);
      continue;
    }
    emit(prefix);
    if (next < 4096) codes.set(key, next++);
    else {
      emit(clear);
      codes.clear();
      next = 258;
      size = 9;
    }
    prefix = frame[i];
  }
  emit(prefix);
  emit(end);
  if (count) bytes.push(bits);
  return Buffer.from(bytes);
}

function makeGif(source, names, cycle, sample, minRows, bottom, columns=3) {
  // 各动作以脚底为基准居中，按最宽的道具和最高的不透明格预留空间。
  let slot = 0;
  let rowHeight = minRows * unit;
  const frames = [];
  for (let ms = 0; ms < cycle; ms += step) {
    frames.push(names.map(name => {
      const pose = sample(name, ms, cycle);
      const sprite = rasterPose(source, pose);
      const cols = poseWidth(pose);
      slot = Math.max(slot, (cols + 4) * unit);
      const rise = (sprite.length / cols + bottom) * unit + Math.round(pose.lift * unit);
      const first = sprite.findIndex(color => color >>> 24);
      if (first >= 0) rowHeight = Math.max(rowHeight, rise - Math.floor(first / cols) * unit + unit);
      return { sprite, cols, dx: Math.round(pose.dx * unit), rise };
    }));
  }
  const width=slot*columns;
  const height = rowHeight * Math.ceil(names.length / columns);
  const palette = new Map([[0, 0]]);
  const table = Buffer.alloc(256 * 3);
  const dimensions = [width & 255, width >> 8, height & 255, height >> 8];
  const parts = [
    Buffer.from('GIF89a'), Buffer.from([...dimensions, 0xf7, 0, 0]), table,
    Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0'), Buffer.from([3, 1, 0, 0, 0])
  ];
  for (const sprites of frames) {
    const data = compress(render(sprites, rowHeight, height, palette,columns,slot));
    // 透明索引 0，播完每帧清空整个画布，防止跳跃和挥手留下残影。
    parts.push(Buffer.from([0x21, 0xf9, 4, 0x09, step / 10, 0, 0, 0,
      0x2c, 0, 0, 0, 0, ...dimensions, 0, 8]));
    for (let i = 0; i < data.length; i += 255) {
      const block = data.subarray(i, i + 255);
      parts.push(Buffer.from([block.length]), block);
    }
    parts.push(Buffer.from([0]));
  }
  if (palette.size > 256) throw new Error('动画颜色超过 GIF 上限');
  for (const [color, index] of palette) table.writeUIntLE(color & 0xffffff, index * 3, 3);
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

const preview = join(__dirname, '../preview');
const source = readBody();
const actionCycle = Math.max(...actions.map(name => durations[name])) + 720;
mkdirSync(preview, { recursive: true });
writeFileSync(join(preview, 'actions.gif'), makeGif(source, actions, actionCycle, poseAt, 24, 2));
writeFileSync(join(preview, 'adventures.gif'), makeGif(source, adventures, 4200, adventurePose, 26, 1));
writeFileSync(join(preview, 'daily.gif'), makeGif(source, ['yawn','roll','daze'], 4200, adventurePose, 20, 2));

const field=['turnip','water','hay','chicks','flutter','boot','geode','sprout'];
writeFileSync(join(preview,'farm.gif'),makeGif(source,field,5340,adventurePose,25,1,4));
