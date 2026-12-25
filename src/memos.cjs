'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const validTime = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const isDue = (memo, time) => !memo.done && memo.remindAt !== null &&
  memo.remindAt <= time && memo.notifiedAt === null;

function validMemo(memo) {
  return memo && nonempty(memo.id) && nonempty(memo.text) && typeof memo.done === 'boolean' &&
    validTime(memo.updatedAt) && (memo.remindAt === null || validTime(memo.remindAt)) &&
    (memo.notifiedAt === null || (memo.remindAt !== null && validTime(memo.notifiedAt)));
}

function createMemos(directory, { now = Date.now } = {}) {
  const file = path.join(directory, 'memos.json');

  // The main process is the sole writer. Read before every change so an unreadable
  // or damaged file can never be mistaken for an empty list and overwritten.
  function list() {
    let bytes;
    try {
      bytes = fs.readFileSync(file);
    } catch (cause) {
      if (cause.code === 'ENOENT') return [];
      throw new Error('无法读取备忘录，请检查文件权限。', { cause });
    }
    let items;
    try {
      items = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (cause) {
      throw new Error('备忘录文件损坏，已保留原文件。', { cause });
    }
    if (!Array.isArray(items) || !items.every(validMemo) ||
        new Set(items.map(item => item.id)).size !== items.length) {
      throw new Error('备忘录数据格式异常，已保留原文件。');
    }
    return items;
  }

  function write(items) {
    const temp = file + '.' + randomUUID() + '.tmp';
    try {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(temp, JSON.stringify(items, null, 2) + '\n', {
        flag: 'wx', mode: 0o600, flush: true
      });
      fs.renameSync(temp, file);
    } catch (cause) {
      if (cause.code !== 'EEXIST') {
        try { fs.unlinkSync(temp); } catch { /* The temporary file may not exist. */ }
      }
      throw new Error('无法保存备忘录，请检查磁盘空间和文件权限。', { cause });
    }
  }

  function clock() {
    const time = now();
    if (!validTime(time)) throw new Error('当前时间无效，请检查系统时钟。');
    return time;
  }

  function save(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('备忘录内容无效。');
    }
    const items = list();
    const index = patch.id == null ? -1 : items.findIndex(item => item.id === patch.id);
    if (patch.id != null && index < 0) throw new Error('找不到这条备忘录，请刷新后重试。');
    const old = items[index];
    const { text = old?.text, done = old?.done ?? false, remindAt = old?.remindAt ?? null } = patch;
    if (!nonempty(text)) throw new Error('请输入备忘录内容。');
    if (typeof done !== 'boolean') throw new Error('备忘录完成状态无效。');
    if (remindAt !== null && !validTime(remindAt)) throw new Error('提醒时间无效。');
    const memo = {
      id: old?.id ?? randomUUID(), text: text.trim(), done, remindAt,
      notifiedAt: old?.remindAt === remindAt ? old.notifiedAt : null,
      updatedAt: clock()
    };
    if (old) items.splice(index, 1);
    items.unshift(memo);
    write(items);
    return memo;
  }

  function remove(id) {
    if (!nonempty(id)) throw new Error('备忘录编号无效。');
    const items = list();
    const index = items.findIndex(item => item.id === id);
    if (index < 0) return false;
    items.splice(index, 1);
    write(items);
    return true;
  }

  function due() {
    const time = clock();
    return list().filter(item => isDue(item, time)).sort((a, b) => a.remindAt - b.remindAt);
  }

  function ack(ids) {
    if (!Array.isArray(ids) || !ids.every(nonempty)) throw new Error('提醒编号无效。');
    const selected = new Set(ids);
    const items = list();
    const time = clock();
    let count = 0;
    for (const item of items) {
      if (selected.has(item.id) && isDue(item, time)) {
        item.notifiedAt = time;
        count++;
      }
    }
    if (count) write(items);
    return count;
  }

  return { list, save, remove, due, ack };
}

module.exports = { createMemos };
