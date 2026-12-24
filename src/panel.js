'use strict';

const form = document.querySelector('form');
const message = document.querySelector('#message');
const options = document.querySelector('fieldset');
const submit = document.querySelector('[type="submit"]');
const reset = document.querySelector('#reset');
const statusLine = document.querySelector('#status');
const preview = document.querySelector('#preview');
let active = null;
let typingTimer;
window.demo.followColor(key => {
  document.querySelector('#body-color').src = '../assets/colors/' + key + '.png';
});

function show(text, sprite) {
  statusLine.textContent = text;
  preview.src = '../assets/junimo/' + sprite + '.png';
}

function lock(busy) {
  message.disabled = options.disabled = submit.disabled = busy;
  document.body.classList.toggle('busy', busy);
  submit.textContent = busy ? '演示中…' : '开始演示';
  reset.textContent = busy ? '停止演示' : '恢复休眠';
}

message.addEventListener('input', () => {
  if (active) return;
  clearTimeout(typingTimer);
  window.demo.send('input');
  show('正在输入，桌宠会显示省略号。', '05_dots');
  typingTimer = setTimeout(() => show('选好结果，就可以开始演示了。', '09_sleep'), 1600);
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (active) return;
  clearTimeout(typingTimer);
  const result = form.elements.result.value;
  const id = crypto.randomUUID();
  active = { id, timers: [] };
  lock(true);
  window.demo.send('request-start', { id });
  show('祝尼魔正在思考…', '02_drop');
  for (const delay of [850, 1700, 2550]) {
    active.timers.push(setTimeout(() => {
      if (active?.id !== id) return;
      window.demo.send('request-progress', { id });
      show('祝尼魔正在思考…', delay === 1700 ? '02_drop' : '05_dots');
    }, delay));
  }
  active.timers.push(setTimeout(() => {
    if (active?.id !== id) return;
    active = null;
    lock(false);
    if (result === 'error') {
      window.demo.send('request-error', { id });
      show('模拟失败，桌宠会抖一抖。', '08_exclaim');
    } else {
      const smile = result === 'smile';
      window.demo.send('request-success', { id, smile });
      show(smile ? '完成啦，送你一个微笑。' : '完成啦，送你一颗爱心。', smile ? '04_smile' : '01_heart');
    }
  }, 3000));
});

function stop() {
  clearTimeout(typingTimer);
  if (active) active.timers.forEach(clearTimeout);
  active = null;
  window.demo.send('reset');
  lock(false);
  show('已恢复休眠。', '09_sleep');
}

reset.addEventListener('click', stop);
window.addEventListener('pagehide', () => { if (active) stop(); });
