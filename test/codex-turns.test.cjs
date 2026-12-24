'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { watchTurns } = require('../src/codex-turns.cjs');

async function until(check) {
  const timeout = Date.now() + 2000;
  while (!check()) {
    if (Date.now() > timeout) assert.fail('Expected transition was not observed');
    await wait(10);
  }
}

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'turns-'));
  const events = [], reports = [], databases = [], files = [];
  let stop, threads, turns;
  const open = file => {
    const filename = path.join(home, file);
    files.push(filename);
    const db = new DatabaseSync(filename);
    databases.push(db);
    return db;
  };
  t.after(() => {
    stop?.();
    for (const db of databases) db.close();
    for (const file of files) fs.unlinkSync(file);
    fs.rmdirSync(home);
  });
  function seed(version = 10) {
    threads = open('state_' + version + '.sqlite');
    turns = open('thread_history_' + version + '.sqlite');
    threads.exec("CREATE TABLE threads(id TEXT PRIMARY KEY,thread_source,originator,archived,updated_at);" +
      "INSERT INTO threads VALUES ('a','user','Codex Desktop',0,unixepoch())," +
      "('b','user','codex_work_desktop',0,unixepoch()), ('c','user','Codex Desktop',1,unixepoch())," +
      "('d','subagent','Codex Desktop',0,unixepoch()), ('e','user','cli',0,unixepoch())," +
      "('f','guardian_review','Codex Desktop',0,unixepoch())");
    turns.exec('CREATE TABLE thread_turns(thread_id,turn_id,status,started_at,completed_at,root_turn_id)');
  }
  function add(turn, thread = 'a', status = 'inProgress', age = 0, parent = turn) {
    const ts = Math.floor(Date.now() / 1000) - age;
    turns.prepare('INSERT INTO thread_turns VALUES(?,?,?,?,?,?)')
      .run(thread, turn, status, ts, status === 'inProgress' ? null : ts, parent);
  }
  function finish(turn, status = 'completed') {
    turns.prepare('UPDATE thread_turns SET status=?,completed_at=unixepoch() WHERE turn_id=?').run(status, turn);
  }
  function start() {
    stop = watchTurns((event, detail) => events.push({ event, detail }), s => reports.push(s),
      { home, intervalMs: 12 });
    return stop;
  }
  return { start, seed, add, finish, events, reports, sql: s => turns.exec(s), state: s => threads.exec(s) };
}

test('uses latest schema, skips old results and stale or non-user activity', async t => {
  const f = fixture(t);
  f.seed(9);
  f.add('wrong-version');
  f.seed();
  f.add('done', 'a', 'completed');
  f.add('old', 'a', 'inProgress', 86400);
  for (const ignored of ['c', 'd', 'e', 'f']) f.add('skip-' + ignored, ignored);
  f.add('child', 'a', 'inProgress', 0, 'parent');
  f.start();
  await wait(60);
  assert.deepEqual(f.reports, ['ready']);
  assert.deepEqual(f.events, []);
  f.add('current', 'a', 'inProgress', 0, null);
  await until(() => f.events.length === 1);
  f.add('sub', 'd', 'failed');
  f.add('review', 'f', 'completed');
  f.add('child2', 'b', 'completed', 0, 'current');
  await wait(70);
  assert.equal(f.events.length, 1);
  f.finish('current');
  await until(() => f.events.length === 2);
  assert.deepEqual(f.events.map(e => e.event), ['request-start', 'request-success']);
  const detail = f.events[0].detail;
  assert.deepEqual(Object.keys(detail).sort(), ['id', 'source']);
  assert.equal(detail.source, 'codex');
  assert.notEqual(detail.id, 'current');
  assert.deepEqual(f.events[1].detail, detail);
});

test('resumes live turns, prioritizes newer tasks, and cancels without error', async t => {
  const f = fixture(t);
  f.seed();
  f.add('one', 'a', 'inProgress', 10);
  const stop = f.start();
  assert.equal(f.events.length, 1);
  f.add('two', 'b');
  await until(() => f.events.length === 2);
  assert.notEqual(f.events[0].detail.id, f.events[1].detail.id);
  f.finish('two', 'interrupted');
  await until(() => f.events.length === 3);
  assert.deepEqual(f.events[2], f.events[0]);
  f.finish('one', 'interrupted');
  await until(() => f.events.length === 4);
  assert.equal(f.events[3].event, 'reset');
  assert.deepEqual(f.events[3].detail, f.events[0].detail);
  f.add('three');
  await until(() => f.events.length === 5);
  stop();
  stop();
  f.finish('three', 'failed');
  await wait(55);
  assert.equal(f.events.length, 6);
  assert.deepEqual(f.events[5], { event: 'reset', detail: f.events[4].detail });
});

test('missing databases recover, quick completions appear exactly once, and locks release', async t => {
  const f = fixture(t);
  f.start();
  assert.deepEqual(f.reports, ['waiting']);
  f.seed();
  await until(() => f.reports.includes('ready'));
  f.add('quick');
  f.finish('quick');
  await until(() => f.events.length === 2);
  f.sql('BEGIN EXCLUSIVE');
  try {
    await until(() => f.reports.includes('unavailable'));
    f.add('failed', 'b', 'failed');
  } finally {
    f.sql('COMMIT');
  }
  await until(() => f.events.length === 4);
  await wait(60);
  assert.deepEqual(f.reports, ['waiting', 'ready', 'unavailable', 'ready']);
  assert.deepEqual(f.events.map(e => e.event),
    ['request-start', 'request-success', 'request-start', 'request-error']);
  assert.deepEqual(f.events[2].detail, f.events[3].detail);
});

test('thread metadata may arrive late and an archived turn stops animating', async t => {
  const f = fixture(t);
  f.seed();
  f.start();
  f.add('new-turn', 'new-thread');
  await wait(60);
  assert.equal(f.events.length, 0);
  f.state("INSERT INTO threads VALUES ('new-thread','user','Codex Desktop',0,unixepoch())");
  await until(() => f.events.length === 1);
  f.state("UPDATE threads SET archived=1 WHERE id='new-thread'");
  await until(() => f.events.length === 2);
  assert.equal(f.events[1].event, 'reset');
});
