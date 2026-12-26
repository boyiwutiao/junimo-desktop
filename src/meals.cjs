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

  // Only a missing file means "first run". A saved empty list stays empty.
  function list() {
    let bytes;
    try {
      bytes = fs.readFileSync(file);
    } catch (cause) {
      if (cause.code === 'ENOENT') return [...defaults];
      throw new Error('无法读取餐食清单，请检查文件权限。', {cause});
    }
    try {
      const items = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
      if (!Array.isArray(items) || items.length > maxItems ||
          items.some(name => mealName(name) !== name) || new Set(items).size !== items.length) {
        throw new Error('餐食清单格式无效。');
      }
      return items;
    } catch (cause) {
      throw new Error('餐食清单损坏，已保留原文件。', {cause});
    }
  }

  function write(items) {
    const temp = file+'.'+crypto.randomUUID()+'.tmp';
    try {
      fs.mkdirSync(directory,{recursive:true});
      fs.writeFileSync(temp, JSON.stringify(items,null,2)+'\n', {flag:'wx', mode:0o600, flush:true});
      fs.renameSync(temp,file);
    } catch (cause) {
      if (cause.code !== 'EEXIST') {
        try { fs.unlinkSync(temp); } catch { /* Creation may have failed. */ }
      }
      throw new Error('无法保存餐食清单，请检查磁盘空间和文件权限。', {cause});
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
  function reset() {
    list(); // Verify integrity before replacing an existing file, even on reset.
    return write(defaults);
  }
  function spin() {
    const items = list();
    if (!items.length) throw new Error('先添加一种餐食吧。');
    const index = crypto.randomInt(items.length);
    return {index,name:items[index]};
  }

  return {list,add,remove,reset,spin};
}

module.exports = {createMeals};
