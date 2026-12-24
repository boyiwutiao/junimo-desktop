'use strict';

const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');

const dir = path.join(process.env.LOCALAPPDATA || os.homedir(), 'BlueJunimoDesktop');
const channel = path.join(dir, 'channel-v1');
const events = new Set(['input', 'request-start', 'request-progress', 'request-success',
  'request-error', 'notification', 'special', 'reset']);
const limit = 512;
const deadline = 800;

// Never accept a host, path or port from the discovery file.
function address(id) {
  return process.platform === 'win32'
    ? '\\\\.\\pipe\\blue-junimo-' + id
    : path.join(dir, id + '.sock');
}

// Copy only primitive status fields. No text, prompts, responses or exceptions.
function status(event, detail) {
  if (!events.has(event) || !detail || typeof detail !== 'object' || Array.isArray(detail)) return;
  const safe = {};
  for (const [key, value] of Object.entries(detail)) {
    if (key === 'id') {
      if (!Number.isSafeInteger(value) &&
          !(typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,64}$/.test(value))) return;
    } else if (!['loading', 'smile'].includes(key) || typeof value !== 'boolean') return;
    safe[key] = value;
  }
  return safe;
}

function listen(receive, onError = () => {}) {
  const id = randomUUID();
  const token = randomUUID();
  const record = id + '\n' + token;
  const server = net.createServer(socket => {
    const timeout = setTimeout(() => socket.destroy(), deadline);
    socket.once('close', () => clearTimeout(timeout));
    socket.on('error', () => socket.destroy());
    let buffer = '';
    socket.on('data', function read(chunk) {
      if (Buffer.byteLength(buffer) + chunk.length > limit) return socket.destroy();
      buffer += chunk.toString('utf8');
      if (!buffer.includes('\n')) return;
      socket.off('data', read);
      let frame;
      try { frame = JSON.parse(buffer); } catch { return socket.destroy(); }
      if (frame?.token !== token || Object.keys(frame).length !== 3) return socket.destroy();
      const safe = status(frame.event, frame.detail);
      if (!safe) return socket.destroy();
      try {
        receive(frame.event, safe);
        socket.end('OK');
      } catch (err) {
        socket.destroy();
        onError(err);
      }
    });
  });
  server.maxConnections = 16;
  server.on('error', onError);
  server.once('close', () => {
    try {
      if (fs.readFileSync(channel, 'utf8') === record) fs.unlinkSync(channel);
    } catch (err) {
      if (err.code !== 'ENOENT') onError(err);
    }
  });
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    server.listen(address(id), () => {
      try {
        fs.writeFileSync(channel, record, { mode: 0o600 });
      } catch (err) {
        server.close();
        onError(err);
      }
    });
  } catch (err) {
    onError(err);
  }
  return server;
}

async function signal(event, detail = {}) {
  const safe = status(event, detail);
  if (!safe) throw new TypeError('不支持该事件或参数，请仅提供事件名和状态标记。');
  let record;
  try { record = fs.readFileSync(channel, 'utf8'); } catch { return false; }
  if (!/^[0-9a-f-]{36}\n[0-9a-f-]{36}$/.test(record)) return false;
  const [id, token] = record.split('\n');
  const message = JSON.stringify({ token, event, detail: safe }) + '\n';
  return new Promise(resolve => {
    const socket = new net.Socket();
    const timeout = setTimeout(() => socket.destroy(), deadline);
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
      clearTimeout(timeout);
      resolve(false);
    });
    socket.once('data', data => {
      resolve(data.toString() === 'OK');
      socket.destroy();
    });
    socket.connect(address(id), () => socket.write(message));
  });
}

module.exports = { listen, signal };
