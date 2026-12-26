'use strict';
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
async function until(fn,label){
  const end=Date.now()+8000;
  while(!await fn()){
    if(Date.now()>end)throw Error('Timed out: '+label);
    await wait(60);
  }
}
module.exports=async({option,cottage,capture})=>{
  let panel;
  const js=code=>panel.webContents.executeJavaScript(code);
  const click=id=>js("document.getElementById("+JSON.stringify(id)+").click()");
  const list=()=>js("window.cottage.request('meal-list')");
  async function open(){
    option('今天吃什么…').click();
    panel=cottage.panel;
    await until(()=>js("document.body?.dataset.ready==='true' && document.body.dataset.page==='food' && !document.getElementById('meal-spin').disabled"),'meal page');
    assert(await js("document.getElementById('error').hidden"));
  }
  const fits=()=>js(`(()=>{
    const g=document.getElementById('meal-game');
    const rect=document.getElementById('food-canvas').getBoundingClientRect();
    return g.scrollHeight<=g.clientHeight+1 && rect.width>=180 && Math.abs(rect.height-rect.width)<1 &&
      [...document.querySelectorAll('nav button')].every(b=>b.scrollWidth<=b.clientWidth+1);
  })()`);
  await open();
  const initial=await list();
  assert.equal(initial.length,8);
  await capture(panel,'meal.png');
  assert(await fits(),'normal layout');
  await click('meal-spin');
  assert(await js("document.getElementById('meal-edit').disabled && document.getElementById('meal-wheel').disabled"));
  await until(()=>js("!!document.getElementById('meal-result').textContent"),'winner');
  const [name,index]=await js("[document.getElementById('meal-result').textContent,Number(document.getElementById('meal-wheel').dataset.winner)]");
  assert.equal(initial[index],name);
  assert(await js(`(()=>{
    const c=document.getElementById('food-canvas');
    const [r,g,b]=c.getContext('2d').getImageData(Math.floor(c.width/2),Math.round(22*c.height/121),1,1).data;
    return r>230 && g>200 && b>=120;
  })()`),'pointer is on the highlighted sector');
  await capture(panel,'meal-result.png');
  console.log('Default menu, animated spin, highlight and winner match OK');
  await click('meal-edit');
  await capture(panel,'meal-menu.png');
  await js(`(()=>{const i=document.getElementById('meal-name');i.value='番茄牛腩';i.dispatchEvent(new Event('input'));document.getElementById('meal-add').click()})()`);
  await until(()=>js("document.querySelectorAll('#meal-items button').length===9"),'add');
  await js("document.querySelector('#meal-items button').click()");
  await until(()=>js("document.querySelectorAll('#meal-items button').length===8"),'remove');
  const custom=[...initial.slice(1),'番茄牛腩'];
  assert.deepEqual(await list(),custom);
  panel.destroy();
  await open();
  assert.deepEqual(await list(),custom);
  panel.setContentSize(370,490);
  await wait(200);
  await capture(panel,'meal-small.png');
  assert(await fits(),'compact layout');
  await click('meal-edit');
  for(let i=custom.length;i>0;i--){
    await js("document.querySelector('#meal-items button').click()");
    await until(()=>js("document.querySelectorAll('#meal-items button').length==="+(i-1)),'clear');
  }
  await click('meal-back');
  assert(await js("document.querySelector('#meal-wheel').hidden && !document.querySelector('#meal-empty').hidden"));
  await click('meal-spin');
  await click('meal-reset');
  assert.deepEqual(await list(),[]);
  await click('meal-reset');
  await until(()=>js("document.querySelectorAll('#meal-items button').length===8"),'reset');
  assert.deepEqual(await list(),initial);
  await click('meal-back');
  await click('chat-tab');
  assert(await js("document.body.dataset.page==='chat'"));
  await click('food-tab');
  assert(await js("document.body.dataset.page==='food' && document.getElementById('error').hidden"));
  console.log('Adding, deleting, reopening, empty list, restoring, sizing and tab navigation OK');
};
