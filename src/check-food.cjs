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
  const count=n=>until(()=>js("document.querySelectorAll('.meal-remove').length==="+n+
    " && !document.getElementById('meal-back').disabled"),'menu size '+n);
  const editRow=i=>js("document.querySelectorAll('.meal-rename')["+i+"].click()");
  const typeName=value=>js("document.getElementById('meal-rename-field').value="+JSON.stringify(value));
  const key=(key,isComposing=false)=>js("document.getElementById('meal-rename-field').dispatchEvent(new KeyboardEvent('keydown',"+
    JSON.stringify({key,isComposing,bubbles:true,cancelable:true})+"))");
  const confirmMenu=async(id,expected)=>{
    const before=await list();
    await click(id);
    assert.deepEqual(await list(),before);
    await click(id);
    await count(expected.length);
    assert.deepEqual(await list(),expected);
    assert(await js("document.getElementById('error').hidden"));
  };
  const editorFits=()=>js(`(()=>{
    const editor=document.getElementById('meal-editor'), list=document.getElementById('meal-items');
    const buttons=editor.querySelectorAll('.meal-foot button');
    if(buttons.length!==2)return false;
    const [save,reset]=Array.from(buttons,b=>b.getBoundingClientRect());
    return editor.scrollWidth<=editor.clientWidth && editor.scrollHeight<=editor.clientHeight+1 &&
      list.scrollWidth<=list.clientWidth && list.clientHeight>90 &&
      save.top===reset.top && save.right<reset.left && Math.abs(save.width-reset.width)<1 &&
      [...editor.querySelectorAll('button')].every(b=>b.scrollWidth<=b.clientWidth+1);
  })()`);
  async function open(){
    option('祝尼魔小屋').click();
    panel=cottage.panel;
    await until(()=>js("document.body?.dataset.ready==='true'"),'cottage ready');
    assert.equal(await js("document.body.dataset.page"),'chat');
    await click('food-tab');
    await until(()=>js("document.body?.dataset.ready==='true' && document.body.dataset.page==='food' && !document.getElementById('meal-spin').disabled"),'meal page');
    assert(await js("getComputedStyle(document.querySelector('.meadow')).backgroundImage.includes('meadow-summer.svg')"));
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
  if(process.env.JUNIMO_CAPTURE) await wait(720); // show the settled apple hug in the preview
  await capture(panel,'meal-menu.png');
  assert(await editorFits(),'menu layout');
  await editRow(0);
  assert(await js("document.activeElement.id==='meal-rename-field' && document.activeElement.value==='牛肉面' && document.activeElement.selectionEnd===3"));
  await typeName('番茄鸡蛋面');
  option('祝尼魔小屋').click();
  assert.equal(cottage.panel,panel);
  assert(await js("document.body.dataset.page==='food' && document.getElementById('meal-rename-field').value==='番茄鸡蛋面'"),'cottage shortcut preserves the draft');
  await key('Enter',true);
  assert.deepEqual(await list(),initial,'Chinese input composition must not submit');
  await capture(panel,'meal-rename.png');
  await key('Escape');
  await count(8);
  assert.deepEqual(await list(),initial);
  await js("document.querySelector('.meal-remove').click()");
  await count(7);
  await confirmMenu('meal-reset',initial);
  await editRow(0);
  await typeName(initial[1]);
  await key('Enter');
  await until(()=>js("!document.getElementById('error').hidden && document.activeElement.id==='meal-rename-field'"),'duplicate feedback');
  assert.deepEqual(await list(),initial);
  await typeName(' 番茄鸡蛋面 ');
  await key('Enter');
  await count(8);
  const personal=['番茄鸡蛋面',...initial.slice(1)];
  assert.deepEqual(await list(),personal);
  await confirmMenu('meal-default',personal);
  console.log('Rename, composition, cancel, duplicate protection, saving personal defaults OK');
  await js(`(()=>{const i=document.getElementById('meal-name');i.value='番茄牛腩';i.dispatchEvent(new Event('input'));document.getElementById('meal-add').click()})()`);
  await count(9);
  await editRow(8);
  await typeName('土豆牛腩');
  await js("document.querySelector('.meal-row-edit .primary').click()");
  await count(9);
  await js("document.querySelectorAll('.meal-remove')[1].click()");
  await count(8);
  const custom=[personal[0],...personal.slice(2),'土豆牛腩'];
  assert.deepEqual(await list(),custom);
  panel.destroy();
  await open();
  assert.deepEqual(await list(),custom);
  panel.setContentSize(370,490);
  await wait(200);
  await capture(panel,'meal-small.png');
  assert(await fits(),'compact layout');
  await click('meal-edit');
  await editRow(7);
  assert(await editorFits(),'compact rename layout');
  await js("document.querySelector('.meal-row-edit button:last-child').click()");
  for(let i=custom.length;i>0;i--){
    await js("document.querySelector('.meal-remove').click()");
    await count(i-1);
  }
  assert(await js("document.getElementById('meal-default').disabled"));
  await click('meal-back');
  assert(await js("document.querySelector('#meal-wheel').hidden && !document.querySelector('#meal-empty').hidden"));
  await click('meal-spin');
  await confirmMenu('meal-reset',personal);
  for(let i=personal.length;i>1;i--){
    await js("document.querySelectorAll('.meal-remove')[1].click()");
    await count(i-1);
  }
  await click('meal-back');
  await click('meal-spin');
  await until(()=>js("document.getElementById('meal-result').textContent==='番茄鸡蛋面'"),'renamed winner');
  await until(()=>js("!document.getElementById('meal-edit').disabled"),'spin finished');
  await click('meal-edit');
  await confirmMenu('meal-reset',personal);
  console.log('Built-in fallback, personal defaults after reopening and renamed winner OK');
  await click('meal-back');
  await click('chat-tab');
  assert(await js("document.body.dataset.page==='chat'"));
  await click('food-tab');
  assert(await js("document.body.dataset.page==='food' && document.getElementById('error').hidden"));
  console.log('Adding, deleting, reopening, empty list, restoring, sizing and tab navigation OK');
};
