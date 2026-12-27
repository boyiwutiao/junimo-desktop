'use strict';

async function start() {
  const host = window.desktop;
  const canvas = document.querySelector('canvas');
  const { manifest, pictures, paused, passthrough, palettes, color, nativeAlpha, motion, bubbles, daily, calendar } = await host.config();
  const images = new Map();
  await Promise.all(Object.entries(pictures).map(async ([file, url]) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    images.set(file, image);
  }));

  const painter = new PetPainter(canvas, nativeAlpha ? host.shape : null, {motion, bubbles, onRun:host.run});
  painter.daily(daily,calendar);
  const strokes = new HeadStrokes();
  let through = passthrough;
  let over = false, press = null, clickTimer, lastActivity = 0;
  let thankWithHeart = true;
  painter.setPaused(paused);
  const cycle = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'lime', 'green', 'mint'];
  let colorTimer, colorIndex = 0, frozen = paused, selected = color;
  function applyColor(key) {
    if (canvas.dataset.color === key) return;
    canvas.dataset.color = key;
    painter.setPalette(palettes[key]);
    host.tint(key);
  }
  function changeColor(value) {
    clearInterval(colorTimer);
    selected = value;
    if (value !== 'prism') return applyColor(value);
    applyColor(cycle[colorIndex]);
    if (!frozen) colorTimer = setInterval(() => {
      colorIndex = (colorIndex + 1) % cycle.length;
      applyColor(cycle[colorIndex]);
    }, 1600);
  }
  changeColor(color);
  // Walking changes the idle pose only. It never creates a competing task timer.
  function display(state, direction = 0) {
    const walking = state === 'SLEEP' && !frozen && direction !== 0;
    const { file, animation, label } = manifest.states[walking ? 'HOVER' : state];
    painter.setSprite(state, images.get(file), animation, walking ? direction : 0);
    canvas.dataset.state = state;
    canvas.dataset.walking = String(walking);
    const movement = Math.abs(direction)===3?'小鸡排队':Math.abs(direction) === 2 ? '奔跑' : '散步';
    canvas.setAttribute('aria-label', '祝尼魔 · ' + (walking ? movement : state === 'SLEEP' ? '待机' : label));
  }
  const machine = new PetMachine({
    states: manifest.states,
    idleMs: manifest.idleMs,
    onChange(state) {
      strokes.reset();
      if (state === 'SLEEP' && !press && over) {
        over = false;
        canvas.classList.remove('over');
        host.over(false);
      }
      host.idle(state === 'SLEEP');
      display(state);
    }
  });

  const cancelClick = () => { clearTimeout(clickTimer); clickTimer = null; };
  function aim(hit) {
    if (over === hit) return;
    over = hit;
    canvas.classList.toggle('over', hit);
    host.over(hit);
    machine.dispatch(hit ? 'mouseenter' : 'mouseleave');
  }
  const target = e => !through && painter.hitTest(e.clientX, e.clientY);
  function shortcut(e) {
    if (!e.shiftKey && !e.ctrlKey) return false;
    cancelClick();
    host.panel(e.ctrlKey ? 'memos' : 'chat');
    return true;
  }
  function finish(cancel = false) {
    if (!press) return;
    const { pointerId, moved } = press;
    press = null;
    try {
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    } catch { /* Windows can end capture while the display is suspended. */ }
    canvas.classList.remove('drag');
    host.drag('end');
    if (moved) painter.react(cancel ? null : 'land');
  }
  function releaseInput() {
    cancelClick();
    finish(true);
    strokes.reset();
    aim(false);
    lastActivity = 0;
  }
  function reply(action,file,direction=0) {
    painter.reply(action,images.get(file),file === manifest.states.SUCCESS_HEART.file,direction);
  }
  function respondToClick(double) {
    if (machine.state === 'ERROR') return;
    if (machine.busy) {
      const state = double ? 'NOTIFICATION' : 'QUESTION';
      return reply(double ? 'dance' : 'wave',manifest.states[state].file);
    }
    machine.dispatch(double ? 'dblclick' : 'click');
  }

  canvas.addEventListener('pointerenter', e => aim(target(e)));
  // Windows may forward only mousemove when transparent pixels ignore input.
  canvas.addEventListener('mousemove', e => { if (!press && !over && target(e)) aim(true); });
  canvas.addEventListener('pointerleave', () => { strokes.reset(); if (!press) aim(false); });
  canvas.addEventListener('pointerdown', e => {
    strokes.reset();
    if (e.button !== 0 || !e.isPrimary || through) return;
    // A fresh primary press supersedes a button-up lost during a lock/suspend.
    if (press) finish(true);
    // Windows has already hit-tested the shaped window. The sprite can move
    // by one pixel before the renderer gets the press, even without a hover.
    const nativeHit = nativeAlpha && e.isTrusted;
    const hit = target(e);
    if ((hit || nativeHit) && shortcut(e)) return;
    if (!hit && !nativeHit) return;
    aim(true);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* Accept local events even if capture is unavailable. */ }
    press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    host.drag('start',{x:e.clientX,y:e.clientY});
  });
  canvas.addEventListener('pointermove', e => {
    if (press) {
      if (e.pointerId !== press.pointerId) return;
      if (!(e.buttons & 1)) { finish(); aim(target(e)); return; }
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 4) {
        press.moved = true;
        cancelClick();
        canvas.classList.add('drag');
        painter.react('carry');
      }
      if (press.moved) host.drag('move');
      return;
    }
    aim(target(e));
    const now = performance.now();
    if (over && (machine.state === 'SLEEP' || now - lastActivity > 400)) {
      lastActivity = now;
      machine.dispatch('mouseenter');
    }
    if (over && !frozen && !e.buttons && machine.state === 'HOVER' &&
        !['land','carry'].includes(canvas.dataset.action)) {
      const unit = Math.min(canvas.clientWidth/20,canvas.clientHeight/37);
      const headX = 10 + (e.clientX - canvas.clientWidth/2)/unit;
      if (strokes.move(headX,(e.clientY-painter.perchOffset)/unit,now)) {
        cancelClick();
        painter.react('pet',thankWithHeart ? images.get(manifest.states.SUCCESS_HEART.file) : null);
        thankWithHeart = !thankWithHeart;
      }
    } else strokes.reset();
  });
  canvas.addEventListener('pointerup', e => {
    if (!press || e.pointerId !== press.pointerId || e.button !== 0) return;
    // Only the down position has to hit the sprite. A blink, jump or new
    // bubble can move that pixel before the same pointer comes back up.
    const displaced = Math.hypot(e.clientX-press.x,e.clientY-press.y)>=4;
    const click = !through && !press.moved && !displaced;
    // A fast flick can be coalesced to just down/up on a small window.
    if (!through && displaced) host.drag('move');
    finish();
    // Also accept a modifier pressed between mouse-down and mouse-up.
    if (!click || shortcut(e) || machine.state === 'ERROR') return;
    if (clickTimer !== null && clickTimer !== undefined) {
      cancelClick();
      respondToClick(true);
    } else {
      clickTimer = setTimeout(() => { clickTimer = null; respondToClick(false); }, 380);
    }
  });
  for (const type of ['lostpointercapture','pointercancel']) {
    canvas.addEventListener(type, e => {
      if (press?.pointerId === e.pointerId && (type === 'pointercancel' || !canvas.hasPointerCapture(e.pointerId))) releaseInput();
    });
  }
  window.addEventListener('blur', releaseInput);
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!through && (target(e) || (nativeAlpha && e.isTrusted))) {
      releaseInput();
      host.menu();
    }
  });

  function dispatch(name, detail) {
    if (!['mouseenter','mouseleave','request-progress'].includes(name)) cancelClick();
    return machine.dispatch(name, detail);
  }
  function setState(state) { cancelClick(); return machine.setState(state); }
  // 可复用的渲染器接口。外部进程由 client.cjs 发送白名单事件。
  window.junimo = Object.freeze({
    setState, dispatch, get state() { return machine.state; }, get busy() { return machine.busy; }
  });
  for (const name of ['input','request-start','request-progress','request-success',
    'request-error','idle-timeout','notification','special']) {
    window.addEventListener(name, e => dispatch(name, e instanceof CustomEvent ? e.detail : {}));
  }
  host.action(message => {
    switch (message.type) {
      case 'daily': painter.daily(message.daily,message.calendar); break;
      case 'perch': painter.perch(message.pose,message.lift,message.drop); break;
      case 'set': setState(message.state); break;
      case 'reply': reply(message.action,message.file,message.direction); break;
      case 'hidden': painter.setHidden(message.value); break;
      case 'repaint': painter.repaint(); break;
      case 'event': dispatch(message.name, message.detail); break;
      case 'walk':
        if (machine.state === 'SLEEP') display('SLEEP', message.direction);
        break;
      case 'pause':
        strokes.reset();
        frozen = message.value;
        painter.setPaused(frozen);
        if (frozen && canvas.dataset.walking === 'true') display(machine.state);
        changeColor(selected);
        break;
      case 'color': changeColor(message.value); break;
      case 'bubbles': painter.setBubbles(message.value); break;
      case 'motion':
        if (machine.state === 'HOVER') setState('SLEEP');
        painter.setMotion(message.value);
        break;
      case 'through': through = message.value; releaseInput(); break;
      case 'leave': releaseInput(); break;
    }
  });
  window.addEventListener('beforeunload', () => { clearInterval(colorTimer); machine.destroy(); painter.destroy(); });
  // Let Chromium submit the first transparent frame before showing the window.
  requestAnimationFrame(() => requestAnimationFrame(() => host.ready()));
}
start().catch(err => window.desktop.failed(err.stack || String(err)));
