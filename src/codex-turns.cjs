'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');

const rootRows = 'SELECT rowid AS seq, thread_id, status, started_at, completed_at ' +
  "FROM thread_turns WHERE (root_turn_id IS NULL OR root_turn_id = '' OR root_turn_id = turn_id) ";
const maxAge = 12 * 3600;

function filesAt(home) {
  const files = fs.readdirSync(home);
  const latest = prefix => files.filter(name => new RegExp('^' + prefix + '_[0-9]+\\.sqlite$').test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  const names = [latest('thread_history'), latest('state')];
  if (!names.every(Boolean)) return null;
  const filesFound = names.map(name => path.join(home, name));
  return { files: filesFound, key: filesFound.map(file => file + ':' + fs.statSync(file).ino).join('|') };
}

function connect(files) {
  const { DatabaseSync } = require('node:sqlite');
  const connections = [];
  const close = () => { for (const db of connections) db.close(); };
  try {
    const [turns, threads] = files.map(file => {
      const db = new DatabaseSync(file, { readOnly: true });
      connections.push(db);
      db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 10');
      return db;
    });
    return {
      close,
      last: turns.prepare('SELECT COALESCE(MAX(rowid),0) AS seq FROM thread_turns'),
      initial: turns.prepare(rootRows + "AND status='inProgress' AND rowid <= ? AND started_at >= ?"),
      fresh: turns.prepare(rootRows + 'AND rowid > ? AND rowid <= ?'),
      one: turns.prepare(rootRows + 'AND rowid = ?'),
      user: threads.prepare("SELECT (thread_source='user' AND archived=0 AND " +
        "originator IN ('Codex Desktop','codex_work_desktop')) AS allowed FROM threads WHERE id=?")
    };
  } catch (err) {
    close();
    throw err;
  }
}

function watchTurns(emit, report = () => {}, {
  home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), intervalMs = 700
} = {}) {
  let db, key, cursor, visible, lastStatus, failedAt;
  let pending = new Map();
  let polls = 0;
  function reportOnce(status) {
    if (lastStatus !== status) {
      lastStatus = status;
      report(status);
    }
  }
  function reset() {
    if (visible) emit('reset', visible);
    visible = undefined;
    cursor = undefined;
    pending.clear();
  }
  function close() {
    db?.close();
    db = undefined;
  }

  function scan() {
    // One indexed query while idle. Revisit only live turns and newly inserted rows.
    const now = Math.floor(Date.now() / 1000);
    const last = db.last.get().seq;
    const first = cursor === undefined || last < cursor;
    if (!first && !pending.size && cursor === last) return;
    const rows = first ? db.initial.all(last, now - maxAge) : db.fresh.all(cursor, last);
    if (!first) {
      for (const seq of pending.keys()) {
        const row = db.one.get(seq);
        if (row) rows.push(row);
      }
    }
    rows.sort((a, b) => a.started_at - b.started_at || a.seq - b.seq);
    const next = new Map();
    let running, finished;
    for (const row of rows) {
      if (row.started_at < now - maxAge) continue;
      const thread = db.user.get(row.thread_id);
      const prior = pending.get(row.seq);
      if (!thread) {
        // The other database may commit a new thread a few polls later.
        if (now - row.started_at <= 10) next.set(row.seq, prior);
        continue;
      }
      if (!thread.allowed) continue;
      const detail = prior || { source: 'codex', id: 'codex-' + randomUUID() };
      if (row.status === 'inProgress') {
        next.set(row.seq, detail);
        running = detail;
      } else if (row.status === 'completed' || row.status === 'failed') {
        if (prior || (row.completed_at ?? row.started_at) >= now - 30) {
          finished = { detail, event: row.status === 'failed' ? 'request-error' : 'request-success' };
        }
      }
    }
    // Commit only after both databases were readable. A short lock loses no rows.
    cursor = last;
    pending = next;
    const current = running || finished?.detail;
    if (current && current !== visible) emit('request-start', current);
    if (!running) {
      if (finished) emit(finished.event, finished.detail);
      else if (visible) emit('reset', visible);
    }
    visible = running;
  }

  function poll() {
    try {
      if (!db || ++polls % 6 === 0) {
        const pair = filesAt(home);
        if (!pair) {
          close();
          reset();
          reportOnce('waiting');
          return;
        }
        if (key !== pair.key) {
          close();
          reset();
          key = pair.key;
        }
        if (!db) db = connect(pair.files);
      }
      scan();
      failedAt = undefined;
      reportOnce('ready');
    } catch (err) {
      close();
      failedAt ??= Date.now();
      if (Date.now() - failedAt > 3000) reset();
      reportOnce(err.code === 'ENOENT' ? 'waiting' : 'unavailable');
    }
  }
  poll();
  const timer = setInterval(poll, intervalMs);
  timer.unref();
  return () => {
    clearInterval(timer);
    close();
    reset();
  };
}

module.exports = { watchTurns };
