'use strict';

const ORIGINAL_COLORS = [0x4591c5, 0x325e85, 0x6edde9];
const gestures = typeof window === 'undefined' ? require('./gestures.js') : window.JunimoGestures;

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
  #hidden = false;
  #destroyed = false;
  #started = 0;
  #walking = 0;
  #walkStart = 0;
  #blinkAt = Infinity;
  #lastFrame;
  #onShape;
  #lastShape;
  #routine;
  #bubbles;
  #reaction;
  #onRun;
  #calendar;
  #perch;
  #perchLift=0;
  #perchDrop;
  #perchStart=0;
  #poseCache = new Map();
  #timer;

  constructor(canvas, onShape = null, {motion = 'auto', bubbles = 'auto', onRun} = {}) {
    this.#canvas = canvas;
    this.#onRun = onRun;
    this.#routine = new gestures.Routine(motion);
    this.#bubbles = bubbles;
    this.#ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
    this.#onShape = onShape;
    canvas.addEventListener('contextrestored', this.repaint);
    window.addEventListener('resize', this.#draw);
  }

  // Merge equal horizontal runs vertically. Electron consumes logical pixels.
  // Round outwards so fractional display scaling never trims an opaque pixel.
  static outline({data, width, height}, dpr) {
    const rects = [];
    const runs = new Map();
    for (let y = 0; y < height; y++) {
      const row = y * width * 4 + 3;
      let x = 0;
      while (x < width) {
        while (x < width && !data[row + x*4]) x++;
        if (x === width) break;
        const start = x;
        while (x < width && data[row + x*4]) x++;
        const left = Math.floor(start / dpr), right = Math.ceil(x / dpr);
        const top = Math.floor(y / dpr), bottom = Math.ceil((y+1) / dpr);
        const key = left * (width+1) + right;
        let r = runs.get(key);
        if (!r || r.y + r.height < top) {
          r = {x:left, y:top, width:right-left, height:0};
          rects.push(r);
          runs.set(key, r);
        }
        r.height = bottom - r.y;
      }
    }
    return rects;
  }

  repaint = () => {
    this.#lastFrame = this.#lastShape = null;
    this.#draw();
  };

  daily(options,calendar) {
    this.#calendar=calendar;
    this.#routine.configure(options?.weights,calendar?.action);
    this.repaint();
  }

  perch(name,lift=0,drop) {
    if(this.#perch!==name) {
      if(name && !this.#perch)this.#reaction=null;
      this.#perch=name;
      this.#perchStart=performance.now();
      if(!name)this.#routine.reset(this.#routine.mode,this.#perchStart,true);
    }
    // A window moving vertically changes the available headroom, not the
    // starting time of the current climbing/stepping animation.
    this.#perchLift=name?lift:0;
    this.#perchDrop=drop;
    this.#lastFrame=null;
    this.#draw();
  }

  get perchOffset() {
    if(!this.#perch)return 0;
    return 2*Math.min(this.#canvas.clientWidth/20,this.#canvas.clientHeight/37)-this.#perchLift;
  }

  setMotion(mode) {
    if (this.#destroyed || !Object.hasOwn(gestures.motions,mode)) return;
    this.#reaction = null;
    this.#routine.reset(mode,performance.now());
    this.#draw();
  }

  setBubbles(mode) {
    if (this.#destroyed || !Object.hasOwn(gestures.bubbles,mode)) return;
    this.#bubbles = mode;
    this.#draw();
  }

  setHidden(value) {
    this.#hidden = value;
    if (value) clearTimeout(this.#timer);
    else this.repaint();
  }

  // A local expression is temporary. The underlying request, if any, keeps its own clock.
  reply(action, image, heart = false, direction = 0) {
    if (this.#destroyed || !image || !Object.hasOwn(gestures.durations,action) ||
        this.#reaction?.type === 'carry') return;
    if (!this.#cache.has(image)) this.#cache.set(image,prepareSprite(image,heart));
    this.#reaction = {type:action, start:performance.now(), sticker:this.#cache.get(image), heartBeat:heart,
      direction:Math.sign(direction)};
    this.#lastFrame = null;
    this.#draw();
  }

  // A short reaction overlays the base pose. It never starts or ends a task.
  react(type, heartImage) {
    if (this.#destroyed || this.#paused) return;
    if (type === 'pet' && !['SLEEP','HOVER'].includes(this.#state)) return;
    if (type === 'land' && this.#reaction?.type !== 'carry') return;
    if (heartImage && !this.#cache.has(heartImage)) this.#cache.set(heartImage,prepareSprite(heartImage,true));
    this.#reaction = type ? {type,start:performance.now(), heart:heartImage && this.#cache.get(heartImage)} : null;
    this.#lastFrame = null;
    this.#draw();
  }

  setSprite(state, image, animation, direction = 0) {
    if (this.#destroyed) return;
    if (!this.#cache.has(image)) {
      this.#cache.set(image, prepareSprite(image, state === 'SUCCESS_HEART'));
    }
    const now = performance.now();
    if (!this.#state || this.#state === 'SLEEP') this.#scheduleBlink(now);
    this.#state = state;
    // A task phase change must not release the held pet mid-drag.
    const continuing = this.#reaction?.sticker && ['INPUT','THINKING','LOADING'].includes(state);
    if (!continuing && !['SLEEP','HOVER'].includes(state) && this.#reaction?.type !== 'carry') this.#reaction = null;
    if (state === 'SLEEP') this.#routine.reset(this.#routine.mode,now,!!this.#walking);
    this.#walking = state === 'SLEEP' && !this.#paused ? direction : 0;
    if (this.#walking) this.#walkStart = now;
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
    this.#poseCache.clear();
    if (!this.#sprite) return;
    this.#sprite.recolor(this.#colors);
    this.#lastFrame = null;
    this.#draw();
  }

  setPaused(value) {
    if (this.#destroyed || this.#paused === Boolean(value)) return;
    this.#paused = Boolean(value);
    if (this.#paused) { this.#walking = 0; this.#reaction = null; }
    else {
      this.#scheduleBlink(performance.now());
      this.#routine.reset(this.#routine.mode,performance.now());
    }
    this.#draw();
  }

  setWalking(direction) {
    if (this.#destroyed || this.#paused || this.#state !== 'SLEEP') return;
    const next = direction === 1 || direction === -1 ? direction : 0;
    if (this.#walking === next) return;
    if (!this.#walking) this.#walkStart = performance.now();
    this.#walking = next;
    if (!next) this.#routine.reset(this.#routine.mode,performance.now());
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
    this.#canvas.removeEventListener('contextrestored', this.repaint);
    window.removeEventListener('resize', this.#draw);
    this.#sprite = null;
    this.#cache = new WeakMap();
    this.#poseCache.clear();
  }

  #scheduleBlink(now) {
    this.#blinkAt = now + 3000 + Math.random() * 2000;
  }

  #pose(now,elapsed,bubble) {
    if (this.#paused) return null;
    if (this.#reaction) {
      const {type,start,direction} = this.#reaction;
      const age = now-start;
      const pose = gestures.poseAt(type,type === 'carry' ? age%gestures.durations.carry : age);
      // During a reply the sticker overrides the idle walking layer. Keep the
      // runner facing the destination even if an underlying task changes state.
      if ((type==='run'||type==='chicks') && direction) pose.facing = direction;
      if (type==='run' && !this.#onRun && age>=gestures.durations.run/2) pose.facing=-1;
      return pose;
    }
    if(this.#perch) {
      if(this.#perch==='stand') {
        if(['INPUT','THINKING','LOADING'].includes(this.#state))
          return gestures.poseAt('work',now%gestures.durations.work);
        return gestures.poseAt('rest',0);
      }
      if(this.#perch==='approach'){
        const p=gestures.poseAt('rest',0);
        const t=(now-this.#perchStart)%390;
        p.feet=t<195?-1:1;
        p.lift=Math.abs(Math.sin(t*Math.PI/195))*0.7;
        return p;
      }
      const elapsed=now-this.#perchStart, duration=gestures.durations[this.#perch];
      // Holding the mouse can pause the route. Wait on the final crouch
      // instead of bouncing repeatedly until the main process sends 'sit'.
      const p=gestures.poseAt(this.#perch,['settle','fish','vine'].includes(this.#perch)
        ? Math.min(elapsed,duration-1) : elapsed%duration);
      if(this.#perch==='vine' && this.#perchDrop!=null)p.item=this.#perchDrop;
      return p;
    }
    if (Math.abs(this.#walking)===3) {
      const p=gestures.poseAt('chicks',Math.min(now-this.#walkStart,gestures.durations.chicks-1));
      p.facing=Math.sign(this.#walking);
      return p;
    }
    if (Math.abs(this.#walking) === 2) {
      const p = gestures.poseAt('run',(now-this.#walkStart)%gestures.durations.run);
      p.facing = Math.sign(this.#walking);
      return p;
    }
    if (this.#walking) return null;
    if (this.#state === 'SLEEP') {
      if (this.#routine.mode === 'still') return null;
      const prev = this.#routine.current;
      const p = this.#routine.sample(now);
      if (!prev && ['run','chicks'].includes(this.#routine.current)) this.#onRun?.(this.#routine.current);
      return bubble && !this.#routine.current ? null : p;
    }
    if (this.#state === 'HOVER' && this.#routine.mode !== 'still' && elapsed < gestures.durations.wave) {
      const wave = gestures.poseAt('wave',elapsed);
      wave.dx = 0;
      return wave;
    }
    if (this.#state === 'NOTIFICATION') return gestures.poseAt('dance',elapsed);
    if (['INPUT','THINKING','LOADING'].includes(this.#state)) {
      return gestures.poseAt('work',now%gestures.durations.work);
    }
    if (bubble) return null;
    // When all bubbles are hidden, keep feedback readable through body language.
    switch (this.#state) {
      case 'SUCCESS_HEART':
      case 'SUCCESS_SMILE': return gestures.poseAt('hop',elapsed);
      case 'QUESTION':
      case 'SPECIAL': return {...gestures.poseAt('rest',0), sprout:elapsed<540 ? 1 : -1, left:'hip',right:'curl'};
      default: return null;
    }
  }

  #restSheet() {
    return this.#poseSheet('rest', gestures.poseAt('rest',0));
  }

  // A horizontal chat balloon belongs beside the avatar, never over its head.
  drawAvatar(canvas) {
    canvas.width=18;
    canvas.height=15;
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(this.#restSheet(),1,0,18,15,0,0,18,15);
  }

  #poseSheet(key,pose) {
    if (!this.#poseCache.has(key)) {
      // All nine cleaned images share one body. Reuse each discrete limb pose
      // until the palette changes, even while its screen position is changing.
      const source = this.#sprite.sheet.getContext('2d').getImageData(1,18,14,15);
      const grid = gestures.rasterPose(new Uint32Array(source.data.buffer),pose);
      const width = gestures.poseWidth(pose);
      const sheet = new OffscreenCanvas(width,grid.length/width);
      const ctx = sheet.getContext('2d');
      const frame = ctx.createImageData(width,sheet.height);
      frame.data.set(new Uint8ClampedArray(grid.buffer));
      ctx.putImageData(frame,0,0);
      this.#poseCache.set(key,sheet);
    }
    return this.#poseCache.get(key);
  }

  #draw = () => {
    clearTimeout(this.#timer);
    if (this.#destroyed || this.#hidden || !this.#sprite) return;
    const canvas = this.#canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) {
      this.#timer = setTimeout(this.#draw,300);
      return;
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      this.#lastFrame = null;
    }

    const now = performance.now();
    const reaction = this.#reaction;
    if (reaction && reaction.type !== 'carry' && now-reaction.start >= gestures.durations[reaction.type]) {
      this.#reaction = null;
      this.#lastFrame = null;
      this.#routine.reset(this.#routine.mode,now,true);
    }
    const sticker = !['work','off'].includes(this.#bubbles) && (this.#reaction?.sticker || this.#reaction?.heart);
    const petHeart = sticker && (this.#reaction.heart || this.#reaction.heartBeat);
    const elapsed = now - (sticker ? this.#reaction.start : this.#started);
    const unit = Math.min(w / 20, h / 37);
    const moving = !this.#paused;
    const bodyW = Math.round(14 * unit), bodyH = Math.round(15 * unit);
    const perchTop=Math.max(0,h-bodyH-Math.round(this.#perchLift*dpr));
    const gap=Math.max(1,Math.round(unit));
    const bubble = (!!sticker || gestures.bubbleFor(this.#state,this.#bubbles)) &&
      (!this.#perch || perchTop>=16+gap);
    const pose = this.#pose(now,elapsed,bubble);
    // Reserve the two-hands-up pose for overhead balloons. Keep intentional
    // one-handed gestures and poses that are holding an object.
    if (!bubble && pose && !pose.model && pose.left===pose.right &&
        ['high','up','out'].includes(pose.left)) pose.left=pose.right='low';
    if (bubble && pose && !pose.model && pose.left===pose.right &&
        ['rest','low'].includes(pose.left)) pose.left=pose.right='up';
    const poseKey = pose && [pose.left,pose.right,pose.sprout,pose.feet,pose.face,+pose.squat,
      pose.model,pose.frame,pose.item,pose.shine,pose.facing].join(',');
    if (canvas.dataset) canvas.dataset.action = this.#reaction?.type || this.#perch ||
      (Math.abs(this.#walking)===3?'chicks':Math.abs(this.#walking)===2 ? 'run' : this.#walking ? 'walk' :
        this.#state === 'SLEEP' ? this.#routine.current || 'rest' : pose?.model || this.#state);
    const shift = pose ? Math.round(pose.dx*unit) : 0;
    const lift = pose ? Math.round(Math.min(pose.lift,bubble && !['land','carry'].includes(this.#reaction?.type) ? 1.35 : 5)*unit) : 0;
    // 呼吸和气泡脉动使用共同的时间轴，切换省略号和水滴时不会跳帧。
    let dy = moving ? Math.round(2 * dpr * Math.sin(2 * Math.PI * now / 3000)) : 0;
    let stride = 0, liftLeft = 0, liftRight = 0;
    if (gestures.isFarm(pose?.model) || pose?.model === 'nap' || pose?.model === 'run' || this.#reaction?.type === 'land' || this.#perch) dy = 0;
    if (Math.abs(this.#walking)===1) {
      // 每 250 ms 换一次支撑脚。着地脚匀速后移，摆动脚向前抬起。
      // 步幅从零开始，换向时交换两脚的作用，不重新计时。
      const phase = ((now - this.#walkStart) % 500) / 250;
      const arc = Math.sin(Math.PI * (phase % 1));
      stride = Math.round(1.5 * unit * (1 - Math.abs(1 - phase)));
      const lift = Math.round(0.62 * unit * arc);
      if ((phase < 1) === (this.#walking === 1)) liftLeft = lift;
      else liftRight = lift;
      dy = -Math.round(0.22 * unit * arc);
    }
    let dx = 0, grow = 0, hop = 0, beat = 0, glint = 0, fast = false;
    if (moving) {
      switch (petHeart ? 'heart_bounce' : sticker ? 'float' : this.#animation) {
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

    const awake = moving && (this.#state !== 'SLEEP' || !bubble);
    if (awake && now >= this.#blinkAt + 150) this.#scheduleBlink(now);
    const blinking = awake && now >= this.#blinkAt;
    const blink = blinking && (!pose || pose.face === 'open');
    if (moving) {
      const active = pose && (this.#reaction || this.#perch || this.#state !== 'SLEEP' || this.#routine.current);
      let delay = fast ? 24 : this.#walking || active ? 30 : 80;
      if (awake) delay = Math.min(delay, this.#blinkAt + (blinking ? 150 : 0) - now);
      this.#timer = setTimeout(this.#draw, Math.max(1, delay));
    } else if (this.#reaction?.sticker) {
      this.#timer = setTimeout(this.#draw, Math.max(1,gestures.durations[this.#reaction.type] - (now-this.#reaction.start)));
    }

    const rise = Math.round(beat * unit * 0.90);
    const swell = Math.round(beat * unit * 0.68);
    // 大多数待机帧的整数坐标完全一致，无需重复清屏和绘制。
    const ornament = this.#calendar?.key && !bubble && !this.#perch && !this.#reaction &&
      !this.#walking && this.#state==='SLEEP' && pose?.model!=='treasure' && !gestures.isFarm(pose?.model);
    const moment=moving?now:0;
    const frame = [w, h, dx, dy, grow, hop, rise, swell, glint, blink,
      ornament?Math.floor(moment/150):0,
      this.#walking, stride, liftLeft, liftRight, bubble, poseKey, shift, lift].join('/');
    if (this.#lastFrame === frame) return;
    this.#lastFrame = frame;
    const g = this.#ctx;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, w, h);
    if (ornament) {
      const current=this.#routine.current;
      const progress=moving && current && current===this.#calendar.action
        ? (now-this.#routine.start)/gestures.durations[current] : null;
      window.JunimoCalendar.draw(g,this.#calendar,moment,w,h,progress);
    }

    const { sheet, heart } = sticker || this.#sprite;
    const compact = pose?.model === 'treasure' || gestures.isFarm(pose?.model) ? 8 :
      ['land','carry'].includes(this.#reaction?.type) ? 12 : 16;
    const y = this.#perch ? Math.max(0,perchTop-lift) : Math.round(h / 2 + 1.5 * unit) + dy - lift;
    // Keep every visible body pixel on screen. A 16-cell balloon can shrink
    // by whole pixels per cell when the pet is close to the monitor top.
    const regularSize = Math.round(compact * unit) + grow;
    const size = this.#perch ? Math.min(regularSize,16*Math.max(1,Math.floor((y-gap)/16))) : regularSize;
    const bx = Math.round((w - size) / 2) + dx;
    const by = this.#perch ? Math.max(0,y-gap-size-hop) : Math.round(h / 2 - 16.5 * unit - grow / 2) + dy - hop;
    if (bubble) g.drawImage(sheet, 0, 0, 16, 16, bx, by, size, size);
    if (bubble && glint) {
      // 气泡右上内缘的两格灰色依次闪白，符号本身和外轮廓保持原色。
      const col = glint === 1 ? 11 : 14, row = glint === 1 ? 1 : 3;
      const x = Math.ceil(col * size / 16), y = Math.ceil(row * size / 16);
      const width = Math.floor((col + 1) * size / 16) - x;
      const height = Math.floor((row + 1) * size / 16) - y;
      g.drawImage(sheet, 7, 1, 1, 1, bx + x, by + y, width, height);
    }
    if (bubble && heart) {
      // 右侧紧贴灰色阴影，右边界保持不动，向左上方放大。
      const left = Math.round(size * 4 / 16);
      const top = Math.round(size * 3 / 16);
      const width = Math.round(size * 13 / 16) - left;
      const height = Math.round(size * 12 / 16) - top;
      g.drawImage(heart, 0, 0, 9, 9, bx + left - swell, by + top - rise, width + swell, height + swell);
    }

    const x = Math.round((w - bodyW) / 2) + dx + shift;
    const poseW = Math.round(18*unit);
    const poseX = Math.round((w-poseW)/2)+dx+shift;
    if (pose) {
      const grid = this.#poseSheet(poseKey,pose);
      // Each sheet has a one-cell transparent gutter on both sides. Keep
      // the wider haystack centered on the same baseline as the other poses.
      const cols = grid.width-2, rows = grid.height;
      const scale = Math.min(unit,w/cols);
      const width = Math.round(cols*scale);
      const left = Math.round((w-width)/2)+dx+shift;
      const height = Math.round(15*scale)+Math.round((rows-15)*scale);
      g.drawImage(grid, 1,0,cols,rows,left,y+bodyH-height,width,height);
    } else if (this.#walking) {
      // 最后一行只有 (3,32) 和 (12,32) 两个脚像素，单独绘制以免留下重影。
      const torso = Math.round(bodyH * 14 / 15);
      if (bubble) g.drawImage(sheet, 1, 18, 14, 14, x, y, bodyW, torso);
      else g.drawImage(this.#restSheet(),1,0,18,14,poseX,y,poseW,torso);
      const inset = Math.round(2 * bodyW / 14);
      const footW = Math.round(3 * bodyW / 14) - inset;
      const footH = bodyH - torso;
      const ground = y + torso - dy;
      // 支撑脚跟着身体上沿伸展，落地点保持在同一基线。
      const foot = (col, left, lift) => {
        const top = Math.min(y + torso, ground - lift);
        g.drawImage(sheet, col, 32, 1, 1, left, top, footW, ground + footH - lift - top);
      };
      foot(3, x + inset + stride, liftLeft);
      foot(12, x + bodyW - inset - footW - stride, liftRight);
    } else if (!bubble) {
      g.drawImage(this.#restSheet(),1,0,18,15,poseX,y,poseW,bodyH);
    } else {
      g.drawImage(sheet, 1, 18, 14, 15, x, y, bodyW, bodyH);
    }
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
    if (this.#onShape) {
      const rects = PetPainter.outline(g.getImageData(0,0,w,h), dpr);
      const signature = JSON.stringify(rects);
      if (rects.length && signature !== this.#lastShape) {
        this.#lastShape = signature;
        this.#onShape(rects);
      }
    }
  };
}

if (typeof window !== 'undefined') window.PetPainter = PetPainter;
if (typeof module !== 'undefined' && module.exports) module.exports = PetPainter;
