'use strict';
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {screen}=require('electron');
const {motions,choices}=require('./gestures.js');
const {durations}=require('./garden.js');
async function until(fn,label,limit=6500){
  const end=Date.now()+limit;
  while(!await fn()){
    if(Date.now()>end)throw Error('Timed out: '+label);
    await wait(35);
  }
}
module.exports=async({pet,daily,openPanel,option,js,capture,cottage,pointer,send})=>{
  const {applyDaily,updateScene,garden,currentSettings,perch}=daily;
  const area=screen.getPrimaryDisplay().workArea;
  pointer({x:-9999,y:-9999});
  pet.setPosition(area.x+150,area.y+90);
  pet.showInactive();
  const action=()=>js("document.querySelector('canvas').dataset.action");
  const pose=key=>until(async()=>await action()===key,key);
  const command=(group,label)=>{
    const item=option(group).submenu.items.find(i=>i.label===label);
    assert(item?.enabled,label);
    item.click();
  };
  const choose=key=>command('待机动作',motions[key]);
  const edge=name=>command('找个地方歇脚',name);
  const bubbleFree=()=>js(`(()=>{
    const c=document.querySelector('canvas'),ctx=c.getContext('2d');
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    let visible=0;
    for(let i=3;i<data.length;i+=4){
      if(data[i])visible++;
      if(i<4*c.width*c.height*7/37 && data[i])return false;
    }
    return visible>10;
  })()`);
  applyDaily({seasons:false,holidays:false});
  for(const [key,delay] of Object.entries({turnip:1700,water:2500,hay:1350,flutter:1600,
    boot:2850,geode:2050,sprout:1150,chicks:1050})){
    const start=pet.getPosition();
    choose(key);
    await pose(key);
    await wait(capture && process.env.JUNIMO_CAPTURE?delay:850);
    assert(await bubbleFree(),'No idle bubble for '+key);
    await capture(pet,'act-'+key+'.png');
    if(key==='chicks'){
      const [x,y]=pet.getPosition();
      assert.notEqual(x,start[0]);assert.equal(y,start[1]);
      send({type:'event',name:'request-start',detail:{id:'interrupt'}});
      await pose('work');
      const stop=pet.getPosition();
      await wait(300);assert.deepEqual(pet.getPosition(),stop);
      send({type:'event',name:'reset',detail:{}});
    }
  }
  choose('still');
  console.log('Eight manual actions, no idle bubbles, walking flock and task interruption OK');
  const weights=Object.fromEntries(choices.map(k=>[k,k==='water'?10:0]));
  applyDaily({weights});
  choose('auto');
  await pose('water');
  assert(await bubbleFree());
  choose('still');
  applyDaily({seasons:true,holidays:true,explore:true,weights:Object.fromEntries(choices.map(k=>[k,5]))});
  let panel=openPanel('preferences');
  const ui=code=>panel.webContents.executeJavaScript(code);
  const click=id=>ui("document.getElementById('"+id+"').click()");
  const ready=()=>until(()=>ui("document.body?.dataset.ready==='true'"),'panel ready');
  await ready();
  await click('weights-tab');
  assert.equal(await ui("document.querySelectorAll('#sliders input').length"),21);
  await ui("document.querySelector('#weights').scrollTop=500");
  await capture(panel,'farm-weights.png');
  for(const key of ['vine','fish','chicks']){
    await ui(`(()=>{const el=document.getElementById('chance-${key}');el.value=0;el.dispatchEvent(new Event('change'))})()`);
    await until(()=>currentSettings().daily.weights[key]===0,key+' excluded');
  }
  await click('reset-weights');
  await until(()=>choices.every(k=>currentSettings().daily.weights[k]===5),'reset');
  await click('garden-plot');
  assert(await ui("!document.querySelector('#garden').hidden"));
  await capture(panel,'garden.png');
  const changeWeather=async weather=>{
    await ui(`(()=>{const el=document.getElementById('garden-weather');el.value='${weather}';el.dispatchEvent(new Event('change'))})()`);
    await until(()=>ui("document.querySelector('.meadow').dataset.weather==='"+weather+"'"),weather);
  };
  await changeWeather('rain');
  await click('garden-daylight');
  await until(()=>ui("document.querySelector('.meadow').dataset.period==='day' && !document.querySelector('#garden-daylight').checked"),'permanent day');
  await click('garden-seed-strawberry');
  const checkStage=n=>until(()=>ui("document.querySelector('#garden-plot').dataset.stage==='"+n+"'"),'crop phase '+n);
  await checkStage(0);
  assert.equal(garden.read().crop,'strawberry');
  assert(await ui("document.querySelector('#garden-seed-pumpkin').disabled"));
  await capture(panel,'garden-rain.png');
  panel.destroy();
  panel=openPanel('preferences');await ready();await click('garden-tab');await checkStage(0);
  assert.equal(await ui("document.querySelector('#garden-weather').value"),'rain');
  await changeWeather('snow');
  await click('garden-daylight');
  await until(()=>garden.read().daylight,'daylight');
  let at=performance.now();
  garden.tick(true,at);
  for(let phase=1;phase<=4;phase++){
    for(let i=0;i<30;i++)garden.tick(true,at+=durations.strawberry/120);
    cottage.garden(garden.read());await checkStage(phase);
    if(phase===3)await capture(panel,'garden-bloom.png');
  }
  await capture(panel,'garden-harvest.png');
  await click('garden-harvest');await checkStage(-1);
  assert.equal(garden.read().harvests.strawberry,1);
  await click('garden-seed-pumpkin');await checkStage(0);
  panel.setContentSize(370,490);await wait(160);
  for(const name of ['garden','weights']){
    await click(name+'-tab');
    assert(await ui(`(()=>{const e=document.getElementById('${name}');return e.scrollWidth<=e.clientWidth+1})()`),'small width '+name);
    await capture(panel,name+'-small.png');
  }
  assert(await ui("document.getElementById('error').hidden"));
  panel.destroy();
  console.log('Random weighted farm action, 21 sliders, plant, all stages, reopen, harvest, weather, compact layouts OK');
  const rect=pet.getBounds();
  pet.setPosition(area.x+220,area.y+area.height-rect.height-10);
  edge('任务栏垂钓');
  await pose('fish');await wait(3210);
  assert(perch.seated);
  await capture(pet,'act-fish.png');
  await pose('sit');edge('回到桌面');
  const win={id:29,x:area.x+150,y:area.y+rect.height+35,width:350,height:240};
  pet.setPosition(win.x,win.y-rect.height+40);
  updateScene({window:win});
  edge('滑藤蔓下窗');
  await pose('stand');await pose('vine');
  const start=pet.getPosition()[1];await wait(900);
  assert(pet.getPosition()[1]>start);
  await capture(pet,'act-vine.png');
  await pose('settle');
  await until(()=>!perch.active,'end');
  console.log('Fish on taskbar, return to swing, vine descent with actual displacement and rebound OK');
};
