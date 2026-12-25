'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMemos } = require('../src/memos.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'junimo-memos-'));
  const dir = path.join(root, '备忘录');
  const file = path.join(dir, 'memos.json');
  t.after(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
    fs.rmdirSync(root);
  });
  let time = 1000;
  const open = () => createMemos(dir, { now: () => time });
  return { dir, file, open, store: open(), setTime(value) { time = value; } };
}

test('creates, edits and removes local memos across restarts without exposing mutable state', t => {
  const { dir, open, store, setTime } = fixture(t);
  assert.deepEqual(store.list(), []);
  assert.deepEqual(store.due(), []);
  assert.equal(fs.existsSync(dir), false);
  const first = store.save({ text: '  浇花\n记得施肥  ' });
  assert.ok(first.id);
  assert.deepEqual(first, { id: first.id, text: '浇花\n记得施肥', done: false,
    remindAt: null, notifiedAt: null, updatedAt: 1000 });
  const second = store.save({ text: '取包裹', remindAt: 1500 });
  assert.notEqual(first.id, second.id);
  assert.deepEqual(open().list(), [second, first]);
  store.list()[0].text = '不应改变原数据';
  setTime(1200);
  const edit = store.save({ id: first.id, text: '浇花 🌱' });
  assert.deepEqual(edit, { ...first, text: '浇花 🌱', updatedAt: 1200 });
  assert.deepEqual(open().list(), [edit, second]);
  assert.equal(store.remove(second.id), true);
  assert.equal(store.remove(second.id), false);
  assert.deepEqual(open().list(), [edit]);
  assert.deepEqual(fs.readdirSync(dir), ['memos.json']);
});

test('due reminders survive restart and acknowledge only selected eligible items', t => {
  const { open, store, setTime } = fixture(t);
  const now = store.save({ text: '立即提醒', remindAt: 1000 });
  const past = store.save({ text: '已到期', remindAt: 0 });
  const future = store.save({ text: '稍后', remindAt: 1001 });
  const done = store.save({ text: '已完成', done: true, remindAt: 900 });
  const none = store.save({ text: '无提醒' });
  assert.deepEqual(store.due(), [past, now]);
  assert.deepEqual(open().due(), [past, now]);
  assert.equal(store.ack([now.id, now.id, done.id, future.id, none.id, 'missing']), 1);
  assert.equal(store.ack([now.id]), 0);
  assert.deepEqual(open().due(), [past]);
  setTime(1001);
  assert.deepEqual(store.due(), [past, future]);
  assert.equal(store.ack([past.id, future.id]), 2);
  assert.deepEqual(open().due(), []);
  const saved = open().list().find(item => item.id === past.id);
  assert.equal(saved.notifiedAt, 1001);
  assert.equal(saved.updatedAt, 1000);
});

test('a done-only patch suppresses pending reminders and reopening preserves acknowledgement', t => {
  const { store, setTime } = fixture(t);
  const memo = store.save({ text: '还书', remindAt: 1100 });
  const { id } = memo;
  assert.deepEqual(store.save({ id, done: true }), { ...memo, done: true });
  setTime(1200);
  assert.deepEqual(store.due(), []);
  const reopened = store.save({ id, done: false });
  assert.deepEqual(store.due(), [reopened]);
  store.ack([id]);
  store.save({ id, text: '还两本书' });
  store.save({ id, done: true });
  store.save({ id, done: false, remindAt: 1100 });
  assert.deepEqual(store.due(), []);
  assert.equal(store.list()[0].notifiedAt, 1200);
});

test('rescheduling rearms reminders and clearing them cancels pending notifications', t => {
  const { store, setTime } = fixture(t);
  const { id } = store.save({ text: '散步', remindAt: 500 });
  store.ack([id]);
  const moved = store.save({ id, remindAt: 1500 });
  assert.equal(moved.notifiedAt, null);
  assert.equal(store.ack([id]), 0);
  setTime(2000);
  assert.deepEqual(store.due(), [moved]);
  store.ack([id]);
  assert.equal(store.save({ id, remindAt: null }).notifiedAt, null);
  assert.deepEqual(store.due(), []);
  const readded = store.save({ id, remindAt: 1500 });
  assert.deepEqual(store.due(), [readded]);
  store.save({ id, remindAt: null });
  assert.deepEqual(store.due(), []);
});

test('invalid input never alters the stored list', t => {
  const { store, setTime } = fixture(t);
  const memo = store.save({ text: '备份', remindAt: 1500 });
  for (const remindAt of [NaN, Infinity, -1, 1.5, 8640000000000001, false, '123', {}, []]) {
    assert.throws(() => store.save({ text: '新增', remindAt }), /提醒时间/);
    assert.throws(() => store.save({ id: memo.id, remindAt }), /提醒时间/);
  }
  for (const bad of [null, {}, { text: '   ' }, { id: memo.id, text: null },
    { id: 'missing', text: '另存' }, { id: memo.id, done: 1 }]) {
    assert.throws(() => store.save(bad), /备忘录/);
  }
  assert.throws(() => store.ack(memo.id), /编号/);
  assert.throws(() => store.remove(null), /编号/);
  setTime(NaN);
  assert.throws(() => store.save({ id: memo.id, text: '修改' }), /时钟/);
  assert.deepEqual(store.list(), [memo]);
});

test('corrupt bytes, malformed entries and duplicate IDs block writes until repaired', t => {
  const { store, file } = fixture(t);
  const good = store.save({ text: '原内容', remindAt: 900 });
  const corrupt = [Buffer.from('['), Buffer.from('{}'), Buffer.from(JSON.stringify([good, good])),
    Buffer.from(JSON.stringify([good, { ...good, id: 'b', remindAt: 'bad' }]))];
  const invalidUtf8 = fs.readFileSync(file);
  invalidUtf8[invalidUtf8.indexOf('原')] = 0xff;
  corrupt.push(invalidUtf8);
  for (const bytes of corrupt) {
    fs.writeFileSync(file, bytes);
    for (const run of [store.list, store.due, () => store.save({ text: '新增' }),
      () => store.remove(good.id), () => store.ack([good.id])]) {
      assert.throws(run, /保留原文件/);
    }
    assert.deepEqual(fs.readFileSync(file), bytes);
  }
  fs.writeFileSync(file, JSON.stringify([good]));
  assert.deepEqual(store.due(), [good]);
});

test('failed atomic replacement retains previous data and permits a reminder retry', t => {
  const { store, dir, file } = fixture(t);
  const memo = store.save({ text: '喝水', remindAt: 900 });
  const before = fs.readFileSync(file);
  const rename = t.mock.method(fs, 'renameSync', () => { throw new Error('locked'); });
  assert.throws(() => store.ack([memo.id]), /无法保存/);
  assert.throws(() => store.save({ id: memo.id, text: '修改' }), /无法保存/);
  assert.throws(() => store.remove(memo.id), /无法保存/);
  rename.mock.restore();
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(fs.readdirSync(dir), ['memos.json']);
  assert.deepEqual(store.due(), [memo]);
  assert.equal(store.ack([memo.id]), 1);
  assert.deepEqual(store.due(), []);
});
