'use strict';

const { randomUUID } = require('node:crypto');
const { signal } = require('./src/signals.cjs');

// The pet is optional. Never pass the task's arguments, output or error to it.
async function track(run, { loading = false, smile = false } = {}) {
  const id = randomUUID();
  const send = (event, flags) => signal(event, { id, ...flags }).catch(() => false);
  let active = await send('request-start', { loading });
  let pending;
  // Fast streams share one outstanding progress notification.
  function progress() {
    if (!active) return Promise.resolve(false);
    pending ??= send('request-progress').finally(() => { pending = undefined; });
    return pending;
  }
  async function finish(event, flags) {
    if (!active) return;
    active = false;
    if (pending) await pending;
    await send(event, flags);
  }
  try {
    const result = await run(progress);
    await finish('request-success', { smile });
    return result;
  } catch (err) {
    await finish('request-error');
    throw err;
  }
}

module.exports = { signal, track };

if (require.main === module) {
  const [event, ...args] = process.argv.slice(2);
  const detail = {};
  for (const arg of args) {
    if (arg === '--smile') detail.smile = true;
    else if (arg === '--loading') detail.loading = true;
    else if (!arg.startsWith('--') && detail.id === undefined) detail.id = arg;
    else {
      console.error('用法为 node client.cjs <事件名> [请求编号] [--loading] [--smile]');
      process.exitCode = 2;
      break;
    }
  }
  if (!process.exitCode) {
    signal(event, detail).then(sent => {
      if (!sent) {
        console.error('桌宠未运行或没有接收事件。');
        process.exitCode = 1;
      }
    }).catch(err => {
      console.error(err.message);
      process.exitCode = 2;
    });
  }
}
