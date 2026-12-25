'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { images } = require('../assets/junimo/manifest.json');
const { replyTo } = require('../src/replies.cjs');

test('local replies use just the existing bubble image and a playable action', () => {
  const examples = [
    ['你好呀', '04_smile.png', 'wave'],
    ['我特别喜欢你！', '01_heart.png', 'hop'],
    ['今天辛苦了', '01_heart.png', 'pet'],
    ['我好难过', '02_drop.png', 'pet'],
    ['这是什么？', '03_question.png', 'wave'],
    ['写字', '05_dots.png', 'work'],
    ['听音乐吧', '06_music.png', 'dance'],
    ['我有点困惑', '07_confused.png', 'wave'],
    ['加油！', '08_exclaim.png', 'run'],
    ['晚安', '09_sleep.png', 'nap'],
    ['今天真开心', '04_smile.png', 'dance']
  ];
  for (const [text, file, action] of examples) {
    assert.deepEqual(replyTo(text), {file, action}, text);
  }
  assert.deepEqual(new Set(examples.map(row => row[1])), new Set(images.map(image => image.file)));
});

test('explicit requests take priority over greetings and question marks', () => {
  const actions = {
    hop:'蹦跳', wave:'挥手', dance:'跳舞', nap:'趴下睡觉', apple:'抱苹果',
    treasure:'举起宝物', spin:'转圈圈', run:'奔跑', pet:'摸摸头', work:'写字'
  };
  for (const [action, name] of Object.entries(actions)) {
    assert.equal(replyTo('你好，可以' + name + '吗？').action, action, name);
  }
  assert.equal(replyTo('要不要抱个苹果？').action, 'apple');
});

test('negative moods and declined actions override positive substrings', () => {
  for (const text of ['你好，我不开心', '今天不太高兴', '心情不好', '开心不起来', '我睡不着', 'not happy 😄', '好烦😭']) {
    assert.deepEqual(replyTo(text), replyTo('难过'), text);
  }
  for (const text of ['不喜欢你', '别跳舞', '我不困', 'I don’t love you', 'do not sleep']) {
    assert.equal(replyTo(text).file, '07_confused.png', text);
  }
  assert.equal(replyTo('别跳舞，抱个苹果吧。').action, 'apple');
  assert.notEqual(replyTo('你好，不要挥手').action, 'wave');
  assert.notEqual(replyTo('今天很开心，但别跳舞').action, 'dance');
  assert.equal(replyTo('不要放弃').action, 'run');
});

test('English, emoji and full-width punctuation give the same cues', () => {
  for (const group of [
    ['你好', ' ＨＥＬＬＯ  ', '👋🏻'], ['喜欢你', 'I love you!', '❤️'],
    ['辛苦了', 'Thank you!', '🤗', '你累不累？'], ['苹果', 'apple', '🍏'],
    ['我很困', 'Good Night', '😴'], ['？', 'WHY?', '❓'],
    ['音乐', 'Music', '🎵'], ['加油', 'Keep going', '💪']
  ]) {
    for (const message of group.slice(1)) assert.deepEqual(replyTo(message), replyTo(group[0]), message);
  }
  assert.equal(replyTo('This is a question?').file, '03_question.png');
});

test('unknown messages get a fresh friendly reply without reflecting the input', () => {
  const first = replyTo('路边有棵树');
  first.action = 'changed';
  assert.deepEqual(replyTo('路边有棵树'), {file:'04_smile.png', action:'wave'});
  assert.deepEqual(replyTo('<script>alert(1)</script>'), replyTo('路边有棵树'));
});

test('invalid input gets a Chinese error, allowing up to 500 Unicode characters', () => {
  for (const text of [undefined, null, {}, [], 42, '', ' \n\t　']) {
    assert.throws(() => replyTo(text), /输入/);
  }
  for (const char of ['你', '🍎']) {
    assert.doesNotThrow(() => replyTo(char.repeat(500)));
    assert.throws(() => replyTo(char.repeat(501)), /500 个字符/);
  }
});
