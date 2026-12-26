'use strict';

function wireMeals(request,report,celebrate) {
  const el=id=>document.getElementById('meal-'+id);
  const wheel=el('wheel'), canvas=document.getElementById('food-canvas');
  const spin=el('spin'), editor=el('editor'), game=el('game'), list=el('items');
  const input=el('name'), status=el('status'), result=el('result');
  const hint=status.textContent;
  const menus={
    default:['确认设置','将当前菜单存为个人默认，覆盖上次设置？','已将当前菜单设为默认'],
    reset:['确认恢复','用默认菜单替换当前菜单？','已恢复默认菜单']
  };
  const circle=2*Math.PI;
  let items=null, busy=false, angle=0, winner=-1, confirming, timer, loading, editing;
  function draw(){
    if(items?.length && canvas.clientWidth>0)
      window.FoodWheel.draw(canvas,items,angle,winner);
  }
  function controls(){
    spin.disabled=busy || !items;
    wheel.disabled=busy || !items?.length;
    el('edit').disabled=busy || !items;
    const locked=busy || !!editing;
    el('back').disabled=el('reset').disabled=locked;
    el('default').disabled=locked || !items?.length;
    input.disabled=locked || items?.length>=24;
    el('add').disabled=input.disabled || !input.value.trim();
    list.inert=busy;
    for(const row of list.children)row.inert=!!editing && row!==editing;
  }
  function clearStatus(){
    clearTimeout(timer);
    if(confirming)confirming.button.textContent=confirming.label;
    confirming=null;
    status.textContent=hint;
  }
  function rename(row,name,index){
    if(busy || editing)return;
    clearStatus();
    editing=row;
    status.textContent='回车保存 · Esc 取消 · 最多 12 个字符';
    const field=document.createElement('input');
    field.id='meal-rename-field';
    field.setAttribute('aria-label','修改第 '+(index+1)+' 道菜的菜名');
    field.maxLength=input.maxLength;
    field.spellcheck=false;
    field.value=name;
    const save=document.createElement('button'), cancel=document.createElement('button');
    save.textContent='保存';
    save.className='primary';
    cancel.textContent='取消';
    save.onclick=()=>change('rename',{oldName:name,newName:field.value});
    cancel.onclick=()=>{
      if(busy)return;
      editing=null;
      clearStatus();
      document.getElementById('error').hidden=true;
      renderList();
      list.children[index].querySelector('.meal-rename').focus();
    };
    field.onkeydown=e=>{
      if(e.isComposing || e.keyCode===229)return;
      if(e.key==='Enter' || e.key==='Escape'){
        e.preventDefault();
        (e.key==='Enter'?save:cancel).click();
      }
    };
    row.classList.add('meal-row-edit');
    row.replaceChildren(row.firstChild,field,save,cancel);
    controls();
    field.focus();
    field.select();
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
    input.placeholder=n>=24?'已满 24 道，移除后可添加':'想吃什么就加进来';
    renderList();
    draw();
  }
  function renderList(){
    const top=list.scrollTop;
    list.replaceChildren();
    if(!items.length)list.append(Object.assign(document.createElement('p'),{textContent:'还没有菜品，添加一道或恢复默认菜单。'}));
    items.forEach((name,index)=>{
      const row=document.createElement('div');
      row.setAttribute('role','listitem');
      const number=document.createElement('span'), text=document.createElement('span');
      number.textContent=String(index+1).padStart(2,'0');
      text.textContent=name;
      const editName=document.createElement('button'), label=document.createElement('span');
      editName.className='meal-rename';
      label.textContent='修改';
      editName.append(text,label);
      editName.setAttribute('aria-label','修改'+name);
      editName.onclick=()=>rename(row,name,index);
      const remove=document.createElement('button');
      remove.className='meal-remove';
      remove.textContent='×';
      remove.title='移除'+name;
      remove.setAttribute('aria-label',remove.title);
      remove.onclick=()=>change('remove',name);
      row.append(number,editName,remove);
      list.append(row);
    });
    list.scrollTop=top;
    controls();
  }
  async function change(type,data){
    if(busy)return;
    const index=type==='rename'?items.indexOf(data.oldName):-1;
    busy=true;
    clearStatus();
    controls();
    try {
      items=await request('meal-'+type,data);
      editing=null;
      document.getElementById('error').hidden=true;
      angle=0;
      winner=-1;
      if(type==='add' || type==='reset')input.value='';
      view();
      if(menus[type] || type==='rename'){
        status.textContent=menus[type]?.[2] || '菜名已保存';
        timer=setTimeout(clearStatus,3000);
      }
      if(type==='add')list.scrollTop=list.scrollHeight;
    }catch(e){
      report(e);
      if(editing)status.textContent='请修改后再保存，或按 Esc 取消';
    }finally{
      busy=false;
      controls();
      if(type==='add')input.focus();
      if(editing)el('rename-field').focus();
      else if(index>=0)list.children[index]?.querySelector('.meal-rename').focus({preventScroll:true});
    }
  }
  function edit(on){
    if(busy || editing)return;
    clearStatus();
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
  input.oninput=()=>{clearStatus();controls();};
  el('form').onsubmit=e=>{
    e.preventDefault();
    if(!el('add').disabled)change('add',input.value);
  };
  for(const [type,[confirm,prompt]] of Object.entries(menus)){
    const button=el(type);
    button.onclick=()=>{
      if(confirming?.button===button){change(type);return;}
      clearStatus();
      confirming={button,label:button.textContent};
      button.textContent=confirm;
      status.textContent=prompt;
      timer=setTimeout(clearStatus,5000);
    };
  }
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
