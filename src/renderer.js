'use strict';

async function start() {
  const host = window.desktop;
  const canvas = document.querySelector('canvas');
  const { manifest, pictures, paused, passthrough, palettes, color } = await host.config();
  const images = new Map();
  await Promise.all(Object.entries(pictures).map(async ([file, url]) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    images.set(file, image);
  }));

  const painter = new PetPainter(canvas);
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
  const machine = new PetMachine({
    states: manifest.states,
    idleMs: manifest.idleMs,
    onChange(state) {
      const { file, animation, label } = manifest.states[state];
      painter.setSprite(state, images.get(file), animation);
      canvas.dataset.state = state;
      canvas.setAttribute('aria-label', '祝尼魔 · ' + label);
    }
  });

  let through = passthrough;
  let over = false, press = null, clickTimer, lastActivity = 0;
  const cancelClick = () => { clearTimeout(clickTimer); clickTimer = null; };
  function aim(hit) {
    if (over === hit) return;
    over = hit;
    canvas.classList.toggle('over', hit);
    host.over(hit);
    machine.dispatch(hit ? 'mouseenter' : 'mouseleave');
  }
  const target = e => !through && painter.hitTest(e.clientX, e.clientY);
  function finish() {
    if (!press) return;
    const { pointerId } = press;
    press = null;
    if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
    canvas.classList.remove('drag');
    host.drag('end');
  }

  canvas.addEventListener('pointerenter', e => aim(target(e)));
  // Windows may forward only mousemove when transparent pixels ignore input.
  canvas.addEventListener('mousemove', e => { if (!press && !over && target(e)) aim(true); });
  canvas.addEventListener('pointerleave', () => { if (!press) aim(false); });
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || press || !target(e)) return;
    aim(true);
    canvas.setPointerCapture(e.pointerId);
    press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    host.drag('start');
  });
  canvas.addEventListener('pointermove', e => {
    if (press) {
      if (!(e.buttons & 1)) return finish();
      if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 4) {
        press.moved = true;
        cancelClick();
        canvas.classList.add('drag');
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
  });
  canvas.addEventListener('pointerup', e => {
    if (!press || e.pointerId !== press.pointerId || e.button !== 0) return;
    const click = !press.moved && target(e);
    finish();
    if (!click || machine.busy || machine.state === 'ERROR') return;
    if (clickTimer !== null && clickTimer !== undefined) {
      cancelClick();
      machine.dispatch('dblclick');
    } else {
      clickTimer = setTimeout(() => { clickTimer = null; machine.dispatch('click'); }, 285);
    }
  });
  canvas.addEventListener('lostpointercapture', finish);
  canvas.addEventListener('pointercancel', finish);
  window.addEventListener('blur', finish);
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (target(e)) { cancelClick(); finish(); host.menu(); }
  });

  function dispatch(name, detail) {
    if (!['mouseenter','mouseleave'].includes(name)) cancelClick();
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
      case 'set': setState(message.state); break;
      case 'event': dispatch(message.name, message.detail); break;
      case 'pause':
        frozen = message.value;
        painter.setPaused(frozen);
        changeColor(selected);
        break;
      case 'color': changeColor(message.value); break;
      case 'through': through = message.value; finish(); aim(false); break;
      case 'leave': finish(); cancelClick(); aim(false); break;
    }
  });
  window.addEventListener('beforeunload', () => { clearInterval(colorTimer); machine.destroy(); painter.destroy(); });
  host.ready();
}
start().catch(err => window.desktop.failed(err.stack || String(err)));
