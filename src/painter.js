'use strict';

const ORIGINAL_COLORS = [0x4591c5, 0x325e85, 0x6edde9];

// 仅在首次读取时按原始 RGB 记录三种色块的位置。即使新配色某两色相同，
// 下次换色也可逐格无损还原。范围限制在身体，气泡与眨眼都使用原有图层。
function prepareBody(g) {
  const body = g.getImageData(1, 18, 14, 15);
  const { data } = body;
  const cells = [];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const slot = ORIGINAL_COLORS.indexOf((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    if (slot !== -1) cells.push([i, slot]);
  }
  let current = ORIGINAL_COLORS;
  return colors => {
    if (current.every((value, i) => value === colors[i])) return;
    current = colors;
    for (const [i, slot] of cells) {
      data[i] = colors[slot] >>> 16;
      data[i + 1] = (colors[slot] >>> 8) & 255;
      data[i + 2] = colors[slot] & 255;
    }
    g.putImageData(body, 1, 18);
  };
}

// 原图有 16 × 33 个逻辑像素。只在首次读取时缩成这个网格，之后整格取样。
function prepareSprite(image, hasHeart) {
  const sheet = new OffscreenCanvas(16, 33);
  const g = sheet.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(image, 144, 24, 224, 462, 0, 0, 16, 33);

  const recolor = prepareBody(g);
  if (!hasHeart) return { sheet, recolor };

  // 9 × 9 的爱心矩形也包含气泡边角。只拆出红、橙、黄色格，保留灰色阴影。
  const heart = new OffscreenCanvas(9, 9);
  const h = heart.getContext('2d');
  const patch = g.getImageData(4, 3, 9, 9);
  const layer = h.createImageData(9, 9);
  for (let i = 0; i < patch.data.length; i += 4) {
    if (patch.data[i] - patch.data[i + 2] > 60) {
      layer.data.set(patch.data.subarray(i, i + 4), i);
      patch.data.fill(255, i, i + 4);
    }
  }
  g.putImageData(patch, 4, 3);
  h.putImageData(layer, 0, 0);
  return { sheet, heart, recolor };
}

class PetPainter {
  #canvas;
  #ctx;
  #cache = new WeakMap();
  #colors = ORIGINAL_COLORS;
  #sprite;
  #state;
  #animation;
  #paused = false;
  #destroyed = false;
  #started = 0;
  #blinkAt = Infinity;
  #lastFrame;
  #timer;

  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d', { willReadFrequently: true });
    window.addEventListener('resize', this.#draw);
  }

  setSprite(state, image, animation) {
    if (this.#destroyed) return;
    if (!this.#cache.has(image)) {
      this.#cache.set(image, prepareSprite(image, state === 'SUCCESS_HEART'));
    }
    const now = performance.now();
    if (!this.#state || this.#state === 'SLEEP') this.#scheduleBlink(now);
    this.#state = state;
    this.#sprite = this.#cache.get(image);
    this.#sprite.recolor(this.#colors);
    this.#animation = animation;
    this.#started = now;
    this.#lastFrame = null;
    this.#draw();
  }

  setPalette(palette) {
    if (this.#destroyed) return;
    const hex = [palette?.body, palette?.shadow, palette?.light];
    if (!hex.every(value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))) return;
    this.#colors = hex.map(value => Number.parseInt(value.slice(1), 16));
    if (!this.#sprite) return;
    this.#sprite.recolor(this.#colors);
    this.#lastFrame = null;
    this.#draw();
  }

  setPaused(value) {
    if (this.#destroyed || this.#paused === Boolean(value)) return;
    this.#paused = Boolean(value);
    if (!this.#paused) this.#scheduleBlink(performance.now());
    this.#draw();
  }

  // 使用渲染后的实际像素，跟随浮动、抖动和窗口缩放。透明角、手臂间隙均可穿透。
  hitTest(x, y) {
    const { width, height, clientWidth: w, clientHeight: h } = this.#canvas;
    if (this.#destroyed || !this.#sprite || !(x >= 0 && y >= 0 && x < w && y < h)) return false;
    return this.#ctx.getImageData(Math.floor(x * width / w), Math.floor(y * height / h), 1, 1).data[3] !== 0;
  }

  destroy() {
    this.#destroyed = true;
    clearTimeout(this.#timer);
    window.removeEventListener('resize', this.#draw);
    this.#sprite = null;
    this.#cache = new WeakMap();
  }

  #scheduleBlink(now) {
    this.#blinkAt = now + 3000 + Math.random() * 2000;
  }

  #draw = () => {
    clearTimeout(this.#timer);
    if (this.#destroyed || !this.#sprite) return;
    const canvas = this.#canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      this.#lastFrame = null;
    }

    const now = performance.now();
    const elapsed = now - this.#started;
    const unit = Math.min(w / 20, h / 37);
    const moving = !this.#paused;
    // 呼吸和气泡脉动使用共同的时间轴，切换省略号和水滴时不会跳帧。
    const dy = moving ? Math.round(2 * dpr * Math.sin(2 * Math.PI * now / 3000)) : 0;
    let dx = 0, grow = 0, hop = 0, beat = 0, glint = 0, fast = false;
    if (moving) {
      switch (this.#animation) {
        case 'bubble_pulse': {
          const phase = now % 1700;
          grow = Math.round(0.24 * unit * (1 - Math.cos(2 * Math.PI * phase / 1700)));
          if (phase >= 680 && phase < 1000) glint = phase < 840 ? 1 : 2;
          break;
        }
        case 'pop':
          if (elapsed < 480) {
            fast = true;
            const t = Math.sin(Math.PI * elapsed / 480);
            grow = Math.round(0.75 * unit * t);
            hop = Math.round(0.40 * unit * t);
          }
          break;
        case 'heart_bounce':
          if (elapsed < 660) {
            fast = true;
            beat = elapsed < 440 ? Math.sin(Math.PI * elapsed / 440)
              : 0.3 * Math.sin(Math.PI * (elapsed - 440) / 220);
          }
          break;
        case 'shake':
          if (elapsed < 420) {
            fast = true;
            const t = elapsed / 420;
            dx = Math.round(Math.min(3 * dpr, 0.75 * unit) * Math.sin(8 * Math.PI * t) * (1 - t));
          }
          break;
      }
    }

    const awake = moving && this.#state !== 'SLEEP';
    if (awake && now >= this.#blinkAt + 150) this.#scheduleBlink(now);
    const blink = awake && now >= this.#blinkAt;
    if (moving) {
      let delay = fast ? 24 : 80;
      if (awake) delay = Math.min(delay, this.#blinkAt + (blink ? 150 : 0) - now);
      this.#timer = setTimeout(this.#draw, Math.max(1, delay));
    }

    const rise = Math.round(beat * unit * 0.90);
    const swell = Math.round(beat * unit * 0.68);
    // 大多数待机帧的整数坐标完全一致，无需重复清屏和绘制。
    const frame = [w, h, dx, dy, grow, hop, rise, swell, glint, blink].join('/');
    if (this.#lastFrame === frame) return;
    this.#lastFrame = frame;
    const g = this.#ctx;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, w, h);

    const { sheet, heart } = this.#sprite;
    const size = Math.round(16 * unit) + grow;
    const bx = Math.round((w - size) / 2) + dx;
    const by = Math.round(h / 2 - 16.5 * unit - grow / 2) + dy - hop;
    g.drawImage(sheet, 0, 0, 16, 16, bx, by, size, size);
    if (glint) {
      // 气泡右上内缘的两格灰色依次闪白，符号本身和外轮廓保持原色。
      const col = glint === 1 ? 11 : 14, row = glint === 1 ? 1 : 3;
      const x = Math.ceil(col * size / 16), y = Math.ceil(row * size / 16);
      const width = Math.floor((col + 1) * size / 16) - x;
      const height = Math.floor((row + 1) * size / 16) - y;
      g.drawImage(sheet, 7, 1, 1, 1, bx + x, by + y, width, height);
    }
    if (heart) {
      // 右侧紧贴灰色阴影，右边界保持不动，向左上方放大。
      const left = Math.round(size * 4 / 16);
      const top = Math.round(size * 3 / 16);
      const width = Math.round(size * 13 / 16) - left;
      const height = Math.round(size * 12 / 16) - top;
      g.drawImage(heart, 0, 0, 9, 9, bx + left - swell, by + top - rise, width + swell, height + swell);
    }

    const bodyW = Math.round(14 * unit), bodyH = Math.round(15 * unit);
    const x = Math.round((w - bodyW) / 2) + dx;
    const y = Math.round(h / 2 + 1.5 * unit) + dy;
    g.drawImage(sheet, 1, 18, 14, 15, x, y, bodyW, bodyH);
    if (blink) {
      // 原图没有闭眼帧。用换色后的相邻脸部像素遮住眼睛上部，保留下缘作闭眼线。
      const eyelid = Math.round(10 * bodyH / 15) - Math.max(1, Math.round(unit / 4));
      const top = Math.floor(9 * bodyH / 15);
      for (const col of [4, 9]) {
        const left = Math.floor(col * bodyW / 14);
        const right = Math.ceil((col + 1) * bodyW / 14);
        g.drawImage(sheet, 4, 27, 1, 1, x + left, y + top, right - left, eyelid - top);
      }
    }
  };
}

if (typeof window !== 'undefined') window.PetPainter = PetPainter;
if (typeof module !== 'undefined' && module.exports) module.exports = PetPainter;
