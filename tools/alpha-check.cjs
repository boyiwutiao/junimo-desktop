'use strict';
// Compare the native Windows region against every pixel of a hidden, paused pet.
const { app } = require('electron');
const { execFileSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = async ({pet, option, send}) => {
  const probe = path.join(app.getPath('userData'), 'AlphaProbe.exe');
  const csc = path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execFileSync(csc, ['/nologo','/optimize+','/target:exe','/out:' + probe,
    path.join(__dirname, 'AlphaProbe.cs')], {windowsHide:true, stdio:'inherit'});

  const hwnd = String(pet.getNativeWindowHandle().readUInt32LE());
  const compare = (width,height,alpha) => {
    const result = execFileSync(probe, [hwnd,String(width),String(height)],
      {windowsHide:true,encoding:'utf8',input:Buffer.from(alpha)});
    const [solid,clipped,excess] = result.split(' ').map(Number);
    return {solid,clipped,excess};
  };
  option('暂停动画').click();
  const check = async (label,expected = 'SLEEP') => {
    assert.equal(pet.isVisible(),false);
    await wait(140);
    const {width,height,alpha,state} = await pet.webContents.executeJavaScript(`(() => {
      const c = document.querySelector('canvas');
      const {width,height} = c;
      const rgba = c.getContext('2d').getImageData(0,0,width,height).data;
      const alpha = new Uint8Array(width*height);
      for (let i=0; i<alpha.length; i++) alpha[i] = rgba[i*4+3];
      return {width,height,alpha,state:c.dataset.state};
    })()`);
    assert.equal(state,expected,label);
    const {solid,clipped,excess} = compare(width,height,alpha);
    // The paused body begins below the midpoint. Check the upper rows separately
    // so the DPI rounding tolerance cannot hide a stale native bubble region.
    const rows = Math.floor(height / 2);
    const above = compare(width,rows,alpha.subarray(0,width*rows));
    console.log(label,state,width,height,{solid,clipped,excess,above});
    const area = Math.min(width,height*20/37)*height; // exclude the extra transparent margins
    const body = solid - above.solid;
    assert(body > area*0.10 && body < area*0.20,'Pet body should cover about 15% of the canvas');
    if (state === 'SLEEP') {
      assert.equal(above.solid,0,'Idle canvas must be clear above the pet');
      assert.equal(above.excess,0,'Idle window must exclude the entire bubble area');
    } else {
      assert(above.solid > area*0.20,'Task bubble must be visible above the pet');
    }
    assert.equal(clipped,0,'All opaque pixels must be drawable');
    assert(excess < area*0.075,'Transparent margins must stay outside the window');
  };
  for (const size of option('桌宠大小').submenu.items) {
    size.click();
    await check(size.label);
    send({type:'set',state:'THINKING'});
    await check(size.label,'THINKING');
    send({type:'set',state:'SLEEP'});
    await check(size.label + ' idle again');
  }
  option('桌宠大小').submenu.items[0].click();
  option('点击穿透').click();
  await check('through');
  option('点击穿透').click();
  send({type:'set',state:'SUCCESS_HEART'});
  await check('restored','SUCCESS_HEART');
};
