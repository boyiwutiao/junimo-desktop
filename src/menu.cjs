'use strict';
const { Menu } = require('electron');
const path = require('node:path');
const palettes = require('../assets/palettes.json');
const { sizes, size } = require('./placement.cjs');
const { motions, bubbles } = require('./gestures.js');
module.exports = function buildMenu({visible, prefs, login, states, actions, link}) {
  const item = (label, click) => ({ label, click });
  const toggle = (label, checked, change) => ({
    label, type: 'checkbox', checked, click: entry => change(entry.checked)
  });
  const separator = {type:'separator'};
  const choices = (label, options, key) => ({
    label, submenu: Object.entries(options).map(([value, entry]) => ({
      label:entry, type:'radio', checked:prefs[key] === value, click:() => actions[key](value)
    }))
  });
  const taskStatus = { ready:link.busy ? '生成中' : '已连接', waiting:'等待 Codex', unavailable:'正在重连', off:'已关闭' };
  const inputStatus = { ready:'已连接', waiting:'等待聊天窗口', unavailable:'正在重连', off:'已关闭' };
  return Menu.buildFromTemplate([
    item(visible ? '隐藏桌宠' : '显示桌宠', actions.visibility),
    item('和祝尼魔说话…', actions.chat),
    item('备忘录…', actions.memos),
    separator,
    {
      label: 'Codex 联动',
      submenu: [
        toggle('启用联动', prefs.codex, actions.codex),
        { ...toggle('跟随聊天输入', prefs.typing, actions.typing), enabled:prefs.codex },
        separator,
        {label:'任务 · ' + taskStatus[link.turns],enabled:false},
        {label:'输入 · ' + inputStatus[link.input],enabled:false},
        { ...item('重新连接',actions.reconnect), enabled:prefs.codex }
      ]
    },
    choices('待机动作', motions, 'motion'),
    choices('气泡显示', bubbles, 'bubbles'),
    {
      label: '切换颜色',
      submenu: [
        ...Object.entries(palettes).map(([key, {label}]) => ({
          label, icon: path.join(__dirname, '../assets/colors', key + '.png'),
          type: 'radio', checked: prefs.color === key, click: () => actions.color(key)
        })),
        {label:'五彩碎片 · 自动轮换', type:'radio', checked: prefs.color === 'prism',
          click: () => actions.color('prism')}
      ]
    },
    {
      label: '更换状态',
      submenu: Object.entries(states).map(([key, state]) =>
        item(state.label + (['LOADING','THINKING'].includes(key) ? '（循环）' : ''), () => actions.state(key)))
    },
    separator,
    toggle('待机随机走动', prefs.wander, actions.wander),
    toggle('暂停动画', prefs.paused, actions.pause),
    toggle('窗口置顶', prefs.onTop, actions.top),
    toggle('点击穿透', prefs.through, actions.through),
    {
      label: '桌宠大小',
      submenu: [...sizes].map(([unit, label]) => ({
        label: label + '    ' + size(unit).height + ' px', type: 'radio',
        checked: prefs.unit === unit, click: () => actions.unit(unit)
      }))
    },
    item('移回主屏幕', actions.home),
    separator,
    toggle('开机启动', login, actions.login),
    item('退出祝尼魔', actions.exit)
  ]);
};
