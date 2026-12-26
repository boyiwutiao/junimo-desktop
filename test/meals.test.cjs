'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {createMeals} = require('../src/meals.cjs');

const defaults = ['牛肉面','饺子','黄焖鸡','麻辣烫','寿司','炒饭','火锅','披萨'];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'junimo-meals-'));
  const dir = path.join(root,'转盘');
  const file = path.join(dir,'meals.json');
  const snapshot = path.join(dir,'meal-defaults.json');
  t.after(()=>{
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (fs.existsSync(snapshot)) fs.unlinkSync(snapshot);
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
    fs.rmdirSync(root);
  });
  const open = () => createMeals(dir);
  return {store:open(),open,dir,file,snapshot};
}

test('meal defaults, edits, removal and reset survive restarts and return independent arrays', t=>{
  const {store,open,dir} = fixture(t);
  assert.deepEqual(store.list(),defaults);
  store.list().reverse();
  assert.deepEqual(open().list(),defaults);
  assert.equal(fs.existsSync(dir),false);
  const added = store.add('  红烧肉　');
  assert.deepEqual(added,[...defaults,'红烧肉']);
  added.length=0;
  assert.deepEqual(open().list(),[...defaults,'红烧肉']);
  const removed = store.remove(' 饺子 ');
  assert.deepEqual(removed,[...defaults.filter(s=>s!=='饺子'),'红烧肉']);
  assert.deepEqual(open().list(),removed);
  const reset = store.reset();
  assert.deepEqual(reset,defaults);
  reset.pop();
  assert.deepEqual(open().list(),defaults);
  assert.deepEqual(fs.readdirSync(dir),['meals.json']);
});

test('renaming preset and added meals keeps their sectors and updates future draws', t=>{
  const {store,open,dir} = fixture(t);
  assert.deepEqual(store.rename(' 牛肉面','牛肉面　'),defaults);
  assert.equal(fs.existsSync(dir),false);
  const expected = [...defaults];
  expected[1] = '虾仁水饺';
  assert.deepEqual(store.rename(' 饺子',' 虾仁水饺　'),expected);
  store.add('红烧肉');
  expected.push('红烧排骨');
  assert.deepEqual(store.rename('红烧肉','红烧排骨'),expected);
  assert.deepEqual(open().list(),expected);
  t.mock.method(crypto,'randomInt',()=>1);
  assert.deepEqual(open().spin(),{index:1,name:'虾仁水饺'});
});

test('failed renames preserve the menu and a full wheel can still be edited', t=>{
  const {store,open} = fixture(t);
  for (const value of [undefined,' ','\u200b','菜\n汤','🍎'.repeat(13)]) {
    assert.throws(()=>store.rename('牛肉面',value),/餐食/);
  }
  assert.throws(()=>store.rename('牛肉面',' 饺子 '),/已经有/);
  assert.throws(()=>store.rename('不存在','不存在'),/不在/);
  assert.deepEqual(open().list(),defaults);
  for (let i=defaults.length;i<24;i++) store.add('选项'+i);
  const full = store.list();
  full[0] = '🍎'.repeat(12);
  assert.deepEqual(store.rename('牛肉面',full[0]),full);
  assert.deepEqual(open().list(),full);
});

test('personal defaults survive edits, clearing and restarts until explicitly replaced', t=>{
  const {store,open} = fixture(t);
  store.rename('披萨','拉面');
  const custom = store.remove('炒饭');
  const saved = store.saveDefault();
  assert.deepEqual(saved,custom);
  saved.pop();
  store.rename('拉面','米粉');
  assert.deepEqual(open().reset(),custom);
  for (const name of custom) store.remove(name);
  assert.throws(store.saveDefault,/先添加/);
  assert.deepEqual(open().list(),[]);
  assert.deepEqual(open().reset(),custom);
  const next = store.add('汤包');
  assert.deepEqual(store.saveDefault(),next);
  store.remove('汤包');
  assert.deepEqual(open().reset(),next);
});

test('a cleared wheel stays empty until the user adds an item or restores defaults', t=>{
  const {store,open} = fixture(t);
  for (const s of defaults) store.remove(s);
  const empty = open();
  assert.deepEqual(empty.list(),[]);
  assert.throws(empty.spin,/添加/);
  assert.deepEqual(empty.add('馄饨'),['馄饨']);
  assert.deepEqual(store.spin(),{index:0,name:'馄饨'});
  assert.deepEqual(empty.remove('馄饨'),[]);
  assert.deepEqual(open().reset(),defaults);
});

test('the random draw uses the full current list and maps every sector to its meal', t=>{
  const {store} = fixture(t);
  store.remove('炒饭');
  const items = store.add('叉烧饭');
  let selected = 0;
  t.mock.method(crypto,'randomInt',limit=>{
    assert.equal(limit,items.length);
    return selected;
  });
  for (; selected<items.length; selected++) {
    assert.deepEqual(store.spin(),{index:selected,name:items[selected]});
  }
  assert.deepEqual(store.list(),items);
});

test('meal edits reject blanks, duplicate entries, long names and more than 24 options', t=>{
  const {store,open} = fixture(t);
  for (const value of [null, undefined, 123, {}, [], '', '\u3000', ' \n\t', '\u200b', '菜\n汤']) {
    assert.throws(()=>store.add(value),/餐食/);
  }
  assert.throws(()=>store.remove('不存在'),/不在/);
  assert.throws(()=>store.add(' 披萨  '),/已经有/);
  assert.throws(()=>store.add('🍎'.repeat(13)),/12/);
  assert.deepEqual(store.list(),defaults);
  const exact = '🍎'.repeat(12);
  assert.equal(store.add(exact).at(-1),exact);
  for (let i=9;i<24;i++) store.add('选项'+i);
  const full = open().list();
  assert.equal(full.length,24);
  assert.throws(()=>store.add('酸菜鱼'),/24/);
  assert.deepEqual(open().list(),full);
  store.remove(exact);
  assert.equal(store.add('酸菜鱼').length,24);
});

test('invalid UTF-8, broken JSON and malformed lists cannot be overwritten, even by reset', t=>{
  const {store,file,snapshot} = fixture(t);
  store.saveDefault();
  const saved = fs.readFileSync(snapshot);
  store.add('土豆');
  const invalid = [Buffer.from([0xff]),Buffer.from('['),...[
    {},[null],[''],['  '],[' 饺子'],['鱼','鱼'],['汤'.repeat(13)],Array.from({length:25},(_,i)=>String(i))
  ].map(items=>Buffer.from(JSON.stringify(items)))];
  for (const bytes of invalid) {
    fs.writeFileSync(file,bytes);
    for (const run of [store.list,store.spin,store.reset,store.saveDefault,
      ()=>store.add('面'),()=>store.remove('土豆'),()=>store.rename('土豆','面')]) {
      assert.throws(run,/保留原文件/);
    }
    assert.deepEqual(fs.readFileSync(file),bytes);
    assert.deepEqual(fs.readFileSync(snapshot),saved);
  }
});

test('a damaged or empty snapshot cannot overwrite the menu or be silently replaced', t=>{
  const {store,file,snapshot} = fixture(t);
  const current = store.add('豆花');
  const before = fs.readFileSync(file);
  for (const bytes of [Buffer.from([0xff]),Buffer.from('['),Buffer.from('[]'),Buffer.from('["面","面"]')]) {
    fs.writeFileSync(snapshot,bytes);
    assert.throws(store.reset,/个人默认菜单损坏/);
    assert.throws(store.saveDefault,/个人默认菜单损坏/);
    assert.deepEqual(store.list(),current);
    assert.deepEqual(fs.readFileSync(file),before);
    assert.deepEqual(fs.readFileSync(snapshot),bytes);
  }
});

test('failed atomic meal replacement preserves previous data with no stray temporary file', t=>{
  const {store,file,dir,snapshot} = fixture(t);
  store.saveDefault();
  const saved = fs.readFileSync(snapshot);
  store.add('三明治');
  const before = fs.readFileSync(file);
  const rename = t.mock.method(fs,'renameSync',()=>{throw new Error('locked');});
  assert.throws(()=>store.remove('三明治'),/无法保存/);
  assert.throws(()=>store.add('西瓜'),/无法保存/);
  assert.throws(()=>store.rename('三明治','西瓜'),/无法保存/);
  assert.throws(store.saveDefault,/无法保存个人默认菜单/);
  assert.throws(store.reset,/无法保存/);
  rename.mock.restore();
  assert.deepEqual(fs.readFileSync(file),before);
  assert.deepEqual(fs.readFileSync(snapshot),saved);
  assert.deepEqual(fs.readdirSync(dir).sort(),['meal-defaults.json','meals.json']);
  assert.deepEqual(store.remove('三明治'),defaults);
});
