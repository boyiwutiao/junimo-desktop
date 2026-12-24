'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

// Load the channel against an isolated profile. Never address the user's pet.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'junimo-'));
const prev = process.env.LOCALAPPDATA;
process.env.LOCALAPPDATA = temp;
const { listen } = require('../src/signals.cjs');
const { signal, track } = require('../client.cjs');
if (prev === undefined) delete process.env.LOCALAPPDATA;
else process.env.LOCALAPPDATA = prev;
const dir = path.join(temp, 'BlueJunimoDesktop');
const channel = path.join(dir, 'channel-v1');
after(() => {
  if (fs.existsSync(dir)) fs.rmdirSync(dir);
  fs.rmdirSync(temp);
});

async function capture(t) {
  const messages = [];
  const server = listen((event, detail) => messages.push([event, detail]), assert.fail);
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  return { server, messages };
}

test('a missing pet does not change the task result or failure', async () => {
  assert.equal(await signal('input'), false);
  assert.equal(await track(async progress => {
    assert.equal(await progress(), false);
    return 23;
  }), 23);
  const error = new Error('task failure');
  await assert.rejects(track(() => { throw error; }), e => e === error);
});

test('API and separate CLI process deliver only valid status frames', async t => {
  const { messages } = await capture(t);
  for (const [event, detail] of [['input', { text: 'private' }], ['launch', {}],
    ['request-error', { id: 'a'.repeat(65) }], ['request-start', { id: '../file' }],
    ['request-success', { smile: 1 }], ['input', []], ['input', null]]) {
    await assert.rejects(signal(event, detail), TypeError);
  }
  for (const name of ['input', 'special', 'notification', 'reset']) {
    assert.equal(await signal(name), true);
  }
  await promisify(execFile)(process.execPath,
    [require.resolve('../client.cjs'), 'request-start', 'abc', '--loading'],
    { env: { ...process.env, LOCALAPPDATA: temp } });
  assert.deepEqual(messages, [['input', {}], ['special', {}], ['notification', {}],
    ['reset', {}], ['request-start', { id: 'abc', loading: true }]]);
});

test('track preserves results and exceptions without sending task content', async t => {
  const { messages } = await capture(t);
  const result = { private: 'result' };
  let late;
  assert.equal(await track(async progress => {
    late = progress;
    for (let i = 0; i < 100; i++) progress('sensitive text');
    return result;
  }, { smile: true, loading: true }), result);
  assert.equal(await late(), false);
  const error = new Error('private');
  await assert.rejects(track(async () => { throw error; }), e => e === error);
  const id = messages[0][1].id;
  const other = messages[3][1].id;
  assert.notEqual(id, other);
  assert.deepEqual(messages, [
    ['request-start', { id, loading: true }], ['request-progress', { id }],
    ['request-success', { id, smile: true }], ['request-start', { id: other, loading: false }],
    ['request-error', { id: other }]
  ]);
});

test('server rejects fake, malformed, private, oversized and incomplete frames', async t => {
  const { server, messages } = await capture(t);
  const token = fs.readFileSync(channel, 'utf8').split('\n')[1];
  const frame = { token, event: 'input', detail: {} };
  async function raw(data) {
    await new Promise(resolve => {
      let connected = false;
      const socket = net.createConnection(server.address(), () => {
        connected = true;
        socket.write(data);
      });
      socket.on('error', () => socket.destroy());
      socket.on('close', () => {
        assert.equal(connected, true);
        resolve();
      });
      socket.resume();
    });
  }
  await raw('bad json\n');
  await raw(JSON.stringify({ ...frame, token: 'guess' }) + '\n');
  await raw(JSON.stringify({ ...frame, event: 'quit' }) + '\n');
  await raw(JSON.stringify({ ...frame, detail: { prompt: 'secret' } }) + '\n');
  await raw(' '.repeat(600) + JSON.stringify(frame) + '\n');
  await raw('{');
  assert.deepEqual(messages, []);
  assert.equal(await signal('input'), true);
});
