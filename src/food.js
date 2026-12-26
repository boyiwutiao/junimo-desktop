'use strict';

function wireMeals(request,report,celebrate) {
  const el=id=>document.getElementById('meal-'+id);
  const wheel=el('wheel'), canvas=document.getElementById('food-canvas');
  const spin=el('spin'), editor=el('editor'), game=el('game'), list=el('items');
  const input=el('name'), reset=el('reset'), result=el('result');
  const circle=2*Math.PI;
  let items=null, busy=false, angle=0, winner=-1, confirming, loading;
  function draw(){
    if(items?.length && canvas.clientWidth>0)
      window.FoodWheel.draw(canvas,items,angle,winner);
  }
  function controls(){
    spin.disabled=busy || !items;
    wheel.disabled=busy || !items?.length;
    el('edit').disabled=busy || !items;
    reset.disabled=el('back').disabled=busy;
    el('add').disabled=busy || !input.value.trim() || items?.length>=24;
    list.inert=busy;
  }
  function cancelReset(){
    clearTimeout(confirming);
    confirming=null;
    reset.textContent='恢复默认';
  }
  function view(){
    const n=items.length;
    wheel.hidden=!n;
    el('empty').hidden=!!n;
    el('prefix').textContent=n ? (n>12?'指针指向的序号对应菜单里的菜':'共 '+n+' 道菜，转转看吧！') : '';
    result.textContent='';
    spin.querySelector('span').textContent=n?'转一转':'添加菜品';
    el('total').textContent=n+' / 24';
    wheel.title='点击转盘开始';
    wheel.dataset.winner='';
    wheel.setAttribute('aria-label','转动餐食转盘，共 '+n+' 道菜');
    input.disabled=n>=24;
    input.placeholder=n>=24?'已满 24 道，移除后可添加':'想吃什么就加进来';
    list.replaceChildren();
    if(!n)list.append(Object.assign(document.createElement('p'),{textContent:'还没有菜品，添加一道或恢复默认菜单。'}));
    items.forEach((name,index)=>{
      const row=document.createElement('div');
      row.setAttribute('role','listitem');
      const number=document.createElement('span'), text=document.createElement('span');
      number.textContent=String(index+1).padStart(2,'0');
      text.textContent=name;
      const remove=document.createElement('button');
      remove.textContent='×';
      remove.title='移除'+name;
      remove.setAttribute('aria-label',remove.title);
      remove.onclick=()=>change('remove',name);
      row.append(number,text,remove);
      list.append(row);
    });
    controls();
    draw();
  }
  async function change(type,name){
    if(busy)return;
    busy=true;
    cancelReset();
    controls();
    try {
      items=await request('meal-'+type,name);
      angle=0;
      winner=-1;
      if(type==='add' || type==='reset')input.value='';
      view();
      if(type==='add'){
        list.scrollTop=list.scrollHeight;
        input.focus();
      }
    }catch(e){report(e);}
    finally{busy=false;controls();}
  }
  function edit(on){
    if(busy)return;
    cancelReset();
    editor.hidden=!on;
    game.hidden=on;
    if(on)input.focus();
    else {draw();spin.focus();}
  }
  async function turn(){
    if(busy || !items)return;
    if(!items.length){edit(true);return;}
    busy=true;
    controls();
    winner=-1;
    wheel.dataset.winner='';
    result.textContent='';
    el('prefix').textContent='让窝来选一选…';
    spin.querySelector('span').textContent='挑选中…';
    try{
      const {index,name}=await request('meal-spin');
      if(items[index]!==name) {
        items=await request('meal-list');
        view();
        throw Error('菜单有变动，请重新转一次。');
      }
      const from=angle, target=-circle*index/items.length;
      const distance=5*circle+((target-from)%circle+circle)%circle;
      const start=performance.now();
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:3400;
      // Accelerate out of rest, coast down to the exact selected sector.
      while(performance.now()-start<duration){
        const t=Math.min(1,((await new Promise(requestAnimationFrame))-start)/duration);
        angle=from+distance*t*t*(6-8*t+3*t*t);
        draw();
      }
      angle=target;
      winner=index;
      wheel.dataset.winner=String(index);
      wheel.title='再转一次';
      el('prefix').textContent='今天就吃';
      result.textContent=name;
      spin.querySelector('span').textContent='再转一次';
      draw();
      if(document.body.dataset.page==='food'){
        celebrate();
        await request('meal-done');
      }
    }catch(e){view();report(e);}
    finally{busy=false;controls();}
  }
  el('edit').onclick=()=>edit(true);
  el('back').onclick=()=>edit(false);
  spin.onclick=wheel.onclick=turn;
  input.oninput=()=>{cancelReset();controls();};
  el('form').onsubmit=e=>{
    e.preventDefault();
    if(!el('add').disabled)change('add',input.value);
  };
  reset.onclick=()=>{
    if(confirming){change('reset');return;}
    reset.textContent='确认恢复';
    confirming=setTimeout(cancelReset,4000);
  };
  new ResizeObserver(draw).observe(canvas);
  controls();
  return async()=>{
    if(!items && !loading){
      loading=change('list');
      await loading;
      loading=null;
    } else draw();
  };
}
