'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {durations}=require('./garden.js');
const weathers=['auto','sunny','rain','snow'];
const seeds=Object.keys(durations);
const validCount=n=>Number.isSafeInteger(n) && n>=0;
function createGarden(directory,now=()=>performance.now()){
  const file=path.join(directory,'garden.json');
  let state={crop:null,elapsed:0,harvests:Object.fromEntries(seeds.map(k=>[k,0])),weather:'auto',daylight:true};
  let invalid=false,active=false,previous=now(),saved=0;
  try{
    const data=JSON.parse(fs.readFileSync(file,'utf8'));
    if(!(data.crop===null || seeds.includes(data.crop)) || !validCount(data.elapsed) ||
       !seeds.every(k=>validCount(data.harvests?.[k])) || !weathers.includes(data.weather) ||
       typeof data.daylight!=='boolean')throw Error('花园数据格式异常');
    state={crop:data.crop,elapsed:Math.min(data.elapsed,durations[data.crop]||0),
      harvests:Object.fromEntries(seeds.map(k=>[k,data.harvests[k]])),daylight:data.daylight,weather:data.weather};
    saved=state.elapsed;
  }catch(e){if(e.code!=='ENOENT')invalid=true;}
  const read=()=>({...state,harvests:{...state.harvests}});
  function write(next){
    if(invalid)throw Error('小菜地存档无法读取，已保留原文件。');
    try{
      fs.mkdirSync(directory,{recursive:true});
      fs.writeFileSync(file+'.tmp',JSON.stringify(next,null,2),{flush:true});
      fs.renameSync(file+'.tmp',file);
    }catch{throw Error('小菜地保存失败，请检查磁盘空间。');}
    saved=next.elapsed;
    state=next;
  }
  function tick(visible,at=now()){
    const delta=at-previous;
    previous=at;
    // Only live, visible companion time counts. No credit for a lost timer or sleep.
    const duration=durations[state.crop];
    if(active && duration && delta>0 && delta<=45000){
      state.elapsed=Math.min(duration,state.elapsed+Math.round(delta));
    }
    active=visible;
    if(saved!==state.elapsed && (!visible || state.elapsed===duration || state.elapsed-saved>=60000)){
      try{write(state);}catch(err){console.warn(err.message);}
    }
  }
  function change(edit){
    const next=read();
    switch(edit?.action){
      case 'plant':
        if(!seeds.includes(edit.crop))throw Error('请选择一种种子。');
        if(next.crop)throw Error('请先收获这株作物。');
        next.crop=edit.crop;next.elapsed=0;break;
      case 'harvest':
        if(!next.crop || next.elapsed<durations[next.crop])throw Error('作物还没有成熟。');
        next.harvests[next.crop]++;
        next.crop=null;next.elapsed=0;break;
      case 'weather':
        if(!weathers.includes(edit.weather))throw Error('请选择天气。');
        next.weather=edit.weather;break;
      case 'daylight':
        if(typeof edit.daylight!=='boolean')throw Error('无效的昼夜设置。');
        next.daylight=edit.daylight;break;
      default:throw Error('不支持这项小菜地操作。');
    }
    write(next);
    return read();
  }
  return {read,tick,change};
}
module.exports={createGarden};
