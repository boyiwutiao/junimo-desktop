'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const defaults = ['牛肉面','饺子','黄焖鸡','麻辣烫','寿司','炒饭','火锅','披萨'];
const maxItems = 24;

function mealName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || !/[^\s\u200b-\u200d]/u.test(name)) throw new Error('请输入餐食名称。');
  if (/[\r\n]/u.test(name)) throw new Error('每次添加一种餐食。');
  if (Array.from(name).length > 12) throw new Error('餐食名称最多 12 个字符。');
  return name;
}

function createMeals(directory) {
  const file = path.join(directory,'meals.json');
  const snapshot = path.join(directory,'meal-defaults.json');

  // Only a missing file falls back to the original eight options. An empty
  // current menu is valid, but an empty snapshot would erase options on reset.
  function read(source) {
    const label = source === snapshot ? '个人默认菜单' : '餐食清单';
    let bytes;
    try {
      bytes = fs.readFileSync(source);
    } catch (cause) {
      if (cause.code === 'ENOENT') return [...defaults];
      throw new Error('无法读取'+label+'，请检查文件权限。', {cause});
    }
    try {
      const items = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      if (!Array.isArray(items) || items.length > maxItems || (source===snapshot && !items.length) ||
          items.some(name => mealName(name) !== name) || new Set(items).size !== items.length) {
        throw new Error('餐食清单格式无效。');
      }
      return items;
    } catch (cause) {
      throw new Error(label+'损坏，已保留原文件。', {cause});
    }
  }

  function list() { return read(file); }

  function write(items,target=file) {
    const temp = target+'.'+crypto.randomUUID()+'.tmp';
    try {
      fs.mkdirSync(directory,{recursive:true});
      fs.writeFileSync(temp, JSON.stringify(items,null,2)+'\n', {flag:'wx', mode:0o600, flush:true});
      fs.renameSync(temp,target);
    } catch (cause) {
      if (cause.code !== 'EEXIST') {
        try { fs.unlinkSync(temp); } catch { /* Creation may have failed. */ }
      }
      const label = target === snapshot ? '个人默认菜单' : '餐食清单';
      throw new Error('无法保存'+label+'，请检查磁盘空间和文件权限。', {cause});
    }
    return [...items];
  }

  function add(value) {
    const name = mealName(value);
    const items = list();
    if (items.includes(name)) throw new Error('清单里已经有这道菜了。');
    if (items.length >= maxItems) throw new Error('最多添加 24 种餐食。');
    return write([...items,name]);
  }
  function remove(value) {
    const name = mealName(value);
    const items = list();
    if (!items.includes(name)) throw new Error('这道菜已不在清单里。');
    return write(items.filter(item => item !== name));
  }
  function rename(oldName,newName) {
    const old = mealName(oldName);
    const name = mealName(newName);
    const items = list();
    const index = items.indexOf(old);
    if (index < 0) throw new Error('这道菜已不在清单里。');
    if (old === name) return items;
    if (items.includes(name)) throw new Error('清单里已经有这道菜了。');
    items[index] = name;
    return write(items);
  }
  function saveDefault() {
    const items = list();
    if (!items.length) throw new Error('请先添加餐食，再设为默认菜单。');
    read(snapshot); // Never silently replace a damaged personal menu.
    return write(items,snapshot);
  }
  function reset() {
    list(); // Verify integrity before replacing an existing file, even on reset.
    return write(read(snapshot));
  }
  function spin() {
    const items = list();
    if (!items.length) throw new Error('先添加一种餐食吧。');
    const index = crypto.randomInt(items.length);
    return {index,name:items[index]};
  }

  return {list,add,remove,rename,saveDefault,reset,spin};
}

module.exports = {createMeals};
