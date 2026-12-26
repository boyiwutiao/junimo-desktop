'use strict';

function wirePreferences(initial, request, report) {
  const el=id=>document.getElementById(id);
  const toggles=['seasons','holidays','explore','quiet'];
  const {choices,motions}=window.JunimoGestures;
  let value=initial.daily;
  function patch(edit) {
    value={...value,...edit};
    request('preferences',edit).catch(report);
  }
  for(const k of toggles)el(k).onchange=()=>patch({[k]:el(k).checked});
  el('breakMinutes').onchange=e=>patch({breakMinutes:Number(e.target.value)});
  for(const name of ['daily','weights']) el(name+'-tab').onclick=()=>{
    for(const k of ['daily','weights']){
      el(k).hidden=name!==k;
      el(k+'-tab').setAttribute('aria-pressed',String(name===k));
    }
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
    const label=document.createElement('label');
    const input=sliders[name]=document.createElement('input');
    const output=document.createElement('output');
    input.type='range';input.min=0;input.max=10;input.id='chance-'+name;
    label.append(motions[name],input,output);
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
    el('season-label').textContent=data.calendar.label?'今日装饰 · '+data.calendar.label:'按本机日期更换像素装饰';
    for(const name of choices) {
      const input=sliders[name];
      if(document.activeElement!==input)input.value=value.weights[name];
      input.nextElementSibling.textContent=input.value;
    }
    updateTotals();
  }
  update(initial);
  return update;
}
