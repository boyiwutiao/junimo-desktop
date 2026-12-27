'use strict';
// Garden pixels are drawn on the same three-logical-pixel grid as the meadow.
const JunimoGarden=(()=>{
  const crops={turnip:'萝卜',strawberry:'草莓',pumpkin:'南瓜'};
  const durations={turnip:15*60000,strawberry:30*60000,pumpkin:45*60000};
  const phases=['已播种','发芽','长叶','开花','可收获'];
  function stage(crop,elapsed){
    return crop ? Math.min(4,Math.floor(elapsed*4/durations[crop])) : -1;
  }
  const palette={c:'#683922',b:'#92512f',d:'#b76a38',m:'#db9252',s:'#ffca70',
    g:'#1e563c',l:'#409449',G:'#96cf42',K:'#deef75',w:'#fff9dd',v:'#e2ad91',
    R:'#bc2747',r:'#fb494a',p:'#ff9190',O:'#bb4a1b',o:'#ed7827',Y:'#ffb82f',y:'#ffde58'};
  const icons={
    turnip:['...g...Gl..','..lGl.gGg..','...gGglg...','....ggg....','..RRRRRR...','.RprrrrrR..','.RrwrrrrR..','.RppprrpR..','..vwwwwv...','...vwwv....','....vw.....','.....v.....'],
    strawberry:['....lg.....','..GGgg.Gg..','.RglGglgRR.','RrrggGgrrrR','RrwrgrrwyrR','RrrrryrrrrR','.RyrrrryrR.','.RrrywrrrR.','..RrrrrrR..','...RryrR...','....RrR....','.....R.....'],
    pumpkin:['......gg...','.....gG....','.....g.....','..OOOgOOO..','.OYYoYoYYO.','OYYoYYYooYO','OysosYYoYYO','OYYoYYYoYYO','OYYoYYYoYoO','OoyoYYooooO','.OoooyoOoO.','..OOOoOOO..']
  };
  function draw(canvas,crop,phase,bed=false){
    const ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const stamp=(x,y,rows)=>rows.forEach((row,j)=>{
      for(let i=0;i<row.length;i++){
        if(!palette[row[i]])continue;
        ctx.fillStyle=palette[row[i]];ctx.fillRect(x+i,y+j,1,1);
      }
    });
    if(!bed){stamp(1,0,icons[crop]);return;}
    stamp(0,12,['...ccccccccccccccccc...','..cssmmmmmmmmmmmssmmc..','.cbdmdddddbddmddddddbc.',
      'cbdmddbbbbbbbbbbbdmddbc','cmmmmmsmmmmmmmmmsmmmmmc','.cbbdbbbbbdbbbbbdbbbbc.','..ccccccccccccccccccc..']);
    if(phase===-1){
      stamp(4,5,['.ccccc.','csmmsmc','cmmgmmc','cmggGmc','csmmmsc','.ccccc.','...b...','...b...','...c...']);
      stamp(14,12,['.Gl.gG','..glg.','...g..']);
    }else if(!phase)stamp(8,12,['..ws...','.bdmb..','cdbbbbc']);
    else if(phase===4){
      stamp(6,3,icons[crop]);
      stamp(2,4,['.y.','ywy','.y.']);
      stamp(18,2,['.w.','wyw','.w.']);
    }else{
      const top=phase===1?10:7;
      stamp(7,top,['....g.GGl','GGg.gGlg.','.lGlgg...','..ggg....','....g....']);
      if(phase>1)stamp(6,11,['GGgl.g..lGG.','.llGgg.glgg.','...ggggg....','.....g......']);
      if(phase===3)stamp(9,4,['..w..','.wpw.','wpypw','.wpw.','..w..']);
    }
  }
  function wireGarden(initial,request,report,goGarden){
    const el=id=>document.getElementById(id);
    const meadow=document.querySelector('.meadow');
    const sky=window.JunimoSky.wire(meadow);
    const plot=document.createElement('button');
    plot.id='garden-plot';
    plot.innerHTML='<canvas width="23" height="19" aria-hidden="true"></canvas>';
    plot.onclick=goGarden;
    meadow.append(plot);
    const panel=el('garden');
    panel.innerHTML=`
      <div class="patch-title"><h2>窗前小菜地</h2><span id="garden-count"></span></div>
      <div id="garden-seeds"></div>
      <div class="growth">
        <div><strong id="growth-name"></strong><small id="growth-time"></small></div>
        <button id="garden-harvest" class="primary" hidden>收获</button>
        <progress id="garden-progress" value="0" max="100" hidden aria-label="作物生长进度"></progress>
      </div>
      <div class="setting"><label for="garden-weather">小屋天气<small id="garden-weather-now"></small></label>
        <select id="garden-weather"><option value="auto">自动</option><option value="sunny">晴天</option><option value="rain">下雨</option><option value="snow">下雪</option></select>
      </div>
      <label class="setting">昼夜变化<small id="garden-period"></small><input id="garden-daylight" type="checkbox"></label>
      <small id="garden-tip" role="status">桌宠显示时作物生长，关掉小屋也能继续。</small>`;
    const picker=el('garden-weather'), daylight=el('garden-daylight'), collect=el('garden-harvest');
    let state=initial.garden,pending=false;
    const seeds={};
    for(const [crop,name] of Object.entries(crops)){
      const b=seeds[crop]=document.createElement('button');
      b.id='garden-seed-'+crop;
      b.innerHTML='<canvas width="13" height="12" aria-hidden="true"></canvas><strong>'+name+'</strong><small>'+durations[crop]/60000+' 分钟</small>';
      draw(b.firstChild,crop);
      b.onclick=()=>edit({action:'plant',crop});
      el('garden-seeds').append(b);
    }
    picker.onchange=()=>edit({action:'weather',weather:picker.value});
    daylight.onchange=()=>edit({action:'daylight',daylight:daylight.checked});
    collect.onclick=()=>edit({action:'harvest'});
    async function edit(action){
      if(pending)return;
      pending=true;
      const name=crops[state.crop];
      try{
        state=await request('garden',action);
        if(action.action==='harvest'){
          el('garden-tip').textContent='收获了 1 个'+name+'，可以再播一粒种子啦！';
          plot.classList.remove('harvested');
          void plot.offsetWidth;
          plot.classList.add('harvested');
        }
        if(action.action==='plant')el('garden-tip').textContent='桌宠显示时作物生长，关掉小屋也能继续。';
      }catch(e){report(e);}
      finally{pending=false;update({garden:state});}
    }
    function update({garden}){
      if(!pending)state=garden;
      const {crop,elapsed,daylight:cycle,weather,harvests}=state;
      const phase=stage(crop,elapsed),ready=phase===4;
      const scene=sky(state);
      const period={dawn:'清晨',day:'白天',dusk:'黄昏',night:'星夜'}[scene.period];
      const current={sunny:'晴天',rain:'下雨',snow:'下雪'}[scene.weather];
      picker.value=weather;daylight.checked=cycle;
      el('garden-weather-now').textContent=weather==='auto'?current+' · 每 3 小时自动变化':'固定为'+current;
      el('garden-period').textContent=cycle?'现在是'+period+' · 跟随本机时间':'保持白天';
      plot.dataset.stage=phase;
      plot.title=crop?crops[crop]+' · '+phases[phase]+'，点击查看小菜地':'去小菜地播种';
      plot.setAttribute('aria-label',plot.title);
      draw(plot.firstChild,crop,phase,true);
      for(const [k,b] of Object.entries(seeds)){
        b.disabled=!!crop;
        b.setAttribute('aria-pressed',String(k===crop));
        b.title=crops[k]+' · 已收获 '+harvests[k]+' 个';
      }
      el('garden-count').textContent='累计收获 '+Object.values(harvests).reduce((a,b)=>a+b,0)+' 个';
      el('growth-name').textContent=crop?crops[crop]+' · '+phases[phase]:'选一粒种子，种进窗前的田里';
      el('growth-time').textContent=!crop?'每次种一株，成熟后可以收获。':ready?'成熟啦！':'还需陪伴约 '+Math.ceil((durations[crop]-elapsed)/60000)+' 分钟';
      const bar=el('garden-progress');
      bar.hidden=!crop;bar.value=crop?100*elapsed/durations[crop]:0;
      collect.hidden=!ready;
    }
    update(initial);
    return update;
  }
  return {crops,durations,stage,wireGarden};
})();
if(typeof window!=='undefined')window.wireGarden=JunimoGarden.wireGarden;
if(typeof module!=='undefined'&&module.exports)module.exports=JunimoGarden;
