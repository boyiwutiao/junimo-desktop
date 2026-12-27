'use strict';

function wireCalendarBook(el) {
  const calendar=window.JunimoCalendar;
  const book=el('calendar-book'), grid=el('calendar-grid');
  const year=el('calendar-year'), prev=el('calendar-prev'), next=el('calendar-next');
  const tabs={festivals:el('festival-list-tab'),terms:el('term-list-tab')};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let group='festivals', timer;
  const previews=new Map(), visible=new Set();
  function paint(canvas,ms) {
    const {ctx,key}=previews.get(canvas);
    ctx.clearRect(0,0,60,42);
    // Only the upper 14 rows of the 20×37 desktop canvas contain ornaments.
    calendar.draw(ctx,{key},ms,60,111);
  }
  function animate(){
    clearTimeout(timer);
    if(!visible.size || book.hidden || el('preferences').hidden || document.hidden)return;
    const ms=reduced.matches?0:performance.now();
    for(const canvas of visible)paint(canvas,ms);
    if(!reduced.matches)timer=setTimeout(animate,150);
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting && previews.has(target))visible.add(target);
      else visible.delete(target);
    }
    animate();
  });
  document.addEventListener('visibilitychange',animate);
  reduced.addEventListener('change',animate);
  function show(y){
    const today=new Date();
    year.value=String(y);
    prev.disabled=y===1901;
    next.disabled=y===2100;
    for(const [key,tab] of Object.entries(tabs))tab.setAttribute('aria-pressed',String(key===group));
    observer.disconnect();
    visible.clear();
    previews.clear();
    clearTimeout(timer);
    grid.replaceChildren();
    grid.setAttribute('aria-label',y+' 年'+tabs[group].textContent+'公历日期');
    for(const {key,name,label,month,day} of calendar.entries(y,group)){
      const item=document.createElement('li'), canvas=document.createElement('canvas');
      const title=document.createElement('strong'), date=document.createElement('time');
      item.className='calendar-entry';
      item.title=label;
      if(y===today.getFullYear() && month===today.getMonth()+1 && day===today.getDate()){
        item.setAttribute('aria-current','date');
      }
      canvas.width=60;
      canvas.height=42;
      canvas.setAttribute('aria-hidden','true');
      title.textContent=name;
      date.dateTime=[y,month,day].map(n=>String(n).padStart(2,'0')).join('-');
      date.textContent=month+' 月 '+day+' 日';
      item.append(canvas,title,date);
      grid.append(item);
      previews.set(canvas,{ctx:canvas.getContext('2d'),key});
      paint(canvas,0);
      observer.observe(canvas);
    }
    grid.scrollTop=0;
  }
  for(const [key,tab] of Object.entries(tabs))tab.onclick=()=>{
    if(group===key)return;
    group=key;
    show(Number(year.value));
  };
  prev.onclick=()=>show(Number(year.value)-1);
  next.onclick=()=>show(Number(year.value)+1);
  year.onchange=()=>show(Number(year.value));
  return ()=>{
    if(!year.options.length){
      for(let y=1901;y<=2100;y++)year.add(new Option(y+' 年',String(y)));
      year.value=String(Math.max(1901,Math.min(2100,new Date().getFullYear())));
    }
    show(Number(year.value));
  };
}

function wirePreferences(initial, request, report) {
  const el=id=>document.getElementById(id);
  const toggles=['seasons','holidays','explore','quiet'];
  const scenes={spring:'春日樱花',summer:'夏日葵园',autumn:'秋日枫林',winter:'冬日雪景'};
  const {choices,motions,ledge}=window.JunimoGestures;
  let value=initial.daily;
  function patch(edit) {
    value={...value,...edit};
    request('preferences',edit).catch(report);
  }
  for(const k of toggles)el(k).onchange=()=>patch({[k]:el(k).checked});
  el('breakMinutes').onchange=e=>patch({breakMinutes:Number(e.target.value)});
  const openBook=wireCalendarBook(el);
  const pages={daily:el('daily'),weights:el('weights'),garden:el('garden')};
  function select(name){
    const book=name==='calendar';
    document.querySelector('.pref-pages').hidden=book;
    el('calendar-book').hidden=!book;
    for(const [k,section] of Object.entries(pages)){
      section.hidden=name!==k;
      el(k+'-tab').setAttribute('aria-pressed',String(name===k));
    }
    if(book)openBook();
  }
  for(const name of Object.keys(pages))el(name+'-tab').onclick=()=>select(name);
  el('calendar-open').onclick=()=>{
    select('calendar');
    el('calendar-back').focus();
  };
  el('calendar-back').onclick=()=>{
    select('daily');
    el('calendar-open').focus();
  };
  const month=el('birth-month'), day=el('birth-day');
  const padded=n=>String(n).padStart(2,'0');
  for(let m=1;m<=12;m++)month.add(new Option(m+' 月',padded(m)));
  function days(selected){
    day.hidden=!month.value;
    day.replaceChildren();
    if(day.hidden)return;
    const last=new Date(2000,Number(month.value),0).getDate();
    for(let d=1;d<=last;d++)day.add(new Option(d+' 日',padded(d)));
    day.value=padded(Math.min(last,Number(selected)||1));
  }
  function birthday(){patch({birthday:month.value?month.value+'-'+day.value:''});}
  month.onchange=()=>{days(day.value);birthday();};
  day.onchange=birthday;
  const sliders={};
  function updateTotals() {
    const count=choices.filter(k=>Number(sliders[k].value)).length;
    el('weights-note').textContent=count?'已选 '+count+' 种 · 仅影响随机小动作':'已全部停用，仍可手动选择动作';
  }
  for(const name of choices){
    if(['hop','turnip','fish'].includes(name)){
      const heading=document.createElement('h3');
      heading.textContent={hop:'日常动作',turnip:'农场奇遇',fish:'窗口与任务栏'}[name];
      el('sliders').append(heading);
    }
    const label=document.createElement('label');
    const input=sliders[name]=document.createElement('input');
    const output=document.createElement('output');
    input.type='range';input.min=0;input.max=10;input.id='chance-'+name;
    label.append(motions[name]||ledge[name],input,output);
    el('sliders').append(label);
    input.oninput=()=>{output.textContent=input.value;updateTotals();};
    input.onchange=()=>patch({weights:{[name]:Number(input.value)}});
  }
  el('reset-weights').onclick=()=>patch({weights:Object.fromEntries(choices.map(k=>[k,5]))});
  function update(data) {
    value=data.daily;
    for(const k of toggles)el(k).checked=value[k];
    el('breakMinutes').value=String(value.breakMinutes);
    el('birthday-row').hidden=!value.holidays;
    const [m,d]=value.birthday.split('-');
    month.value=m;days(d);
    el('season-label').textContent=data.calendar.season
      ? '小屋背景 · '+scenes[data.calendar.season] : '随季节更换小屋背景和像素装饰';
    for(const name of choices) {
      const input=sliders[name];
      input.value=value.weights[name];
      input.nextElementSibling.textContent=input.value;
    }
    updateTotals();
  }
  update(initial);
  return {update,select};
}
