'use strict';
const $ = selector => document.querySelector(selector);
const node = (tag,text,cls) => {
  const el=document.createElement(tag);
  if (text) el.textContent=text;
  if (cls) el.className=cls;
  return el;
};
let config, painter, editing, sending=false, completed=false, revision=0, errorTimer;
const images=new Map();
async function request(type,data) {
  const result = await window.cottage.request(type,data);
  if (result?.error) throw new Error(result.error);
  return result;
}
function report(err) {
  clearTimeout(errorTimer);
  $('#error').textContent=err.message;
  $('#error').hidden=false;
  errorTimer=setTimeout(()=>{ $('#error').hidden=true; },3300);
}
function tint(key) {
  if (!config?.palettes[key]) return;
  painter.setPalette(config.palettes[key]);
}
function animate(result) {
  painter.reply(result.action,images.get(result.file),result.file==='01_heart.png');
}
function applySeason({daily,calendar}) {
  // The landscape follows the season even when a holiday takes priority above the pet.
  $('.meadow').dataset.season=calendar.season || 'classic';
  painter.daily(daily,calendar);
}
// Only the symbol is reused from the 16 × 16 source bubble. Its original
// downward tail and outline stay on the desktop, outside the chat thread.
const symbols={
  '01_heart.png':[4,3,9,9], '02_drop.png':[5,3,5,7], '03_question.png':[5,2,6,8],
  '04_smile.png':[3,3,9,6], '05_dots.png':[2,5,11,3], '06_music.png':[5,2,7,8],
  '07_confused.png':[3,3,10,7], '08_exclaim.png':[6,2,3,8], '09_sleep.png':[4,2,8,8]
};
function sticker(result) {
  const el=node('button',null,'sticker');
  el.title='再看一次';
  const label=config.images.find(img=>img.file===result.file).label;
  el.setAttribute('aria-label','祝尼魔 · '+label+'，点击重播');
  const pet=node('canvas',null,'face');
  painter.drawAvatar(pet);
  const bubble=node('span',null,'speech');
  const icon=node('canvas',null,'emotion');
  const [x,y,w,h]=symbols[result.file];
  icon.width=w*3;
  icon.height=h*3;
  const ctx=icon.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  const image=images.get(result.file);
  if (result.file==='01_heart.png') {
    // The lower corners of the heart crop overlap the original bubble.
    // Reuse the isolated heart layer used by the desktop bounce animation.
    ctx.drawImage(prepareSprite(image,true).heart,0,0,icon.width,icon.height);
  } else {
    ctx.drawImage(image,144+x*14,24+y*14,w*14,h*14,0,0,icon.width,icon.height);
  }
  bubble.append(icon);
  el.append(pet,bubble);
  el.onclick=()=>animate(result);
  return el;
}
const input=$('#message');
function inputState() { $('#send').disabled=sending || !input.value.trim(); }
async function say(text) {
  if (sending || !text.trim()) return;
  sending=true;
  inputState();
  try {
    const result=await request('say',text);
    const history=$('#history');
    $('#empty').hidden=true;
    history.hidden=$('#clear').hidden=false;
    history.append(node('div',text.trim(),'out'),sticker(result));
    while (history.childElementCount>160) history.firstElementChild.remove();
    history.scrollTop=history.scrollHeight;
    animate(result);
    input.value='';
    input.focus();
  } catch (err) { report(err); }
  finally { sending=false; inputState(); }
}
function wireChat() {
  input.oninput=inputState;
  input.onkeydown=e=>{
    if (e.key==='Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229) {
      e.preventDefault();
      say(input.value);
    }
  };
  $('#composer').onsubmit=e=>{ e.preventDefault(); say(input.value); };
  document.querySelectorAll('.prompts button').forEach(btn=>{ btn.onclick=()=>say(btn.textContent); });
  $('#clear').onclick=()=>{
    $('#history').replaceChildren();
    $('#history').hidden=$('#clear').hidden=true;
    $('#empty').hidden=false;
    input.focus();
  };
}

function localTime(time) {
  if (time==null) return '';
  const d=new Date(time);
  return new Date(time-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function showList() {
  editing=null;
  $('#editor').hidden=true;
  $('#browse').hidden=false;
  refresh();
}
function edit(item=null) {
  editing=item;
  $('#browse').hidden=true;
  $('#editor').hidden=false;
  $('#editing').textContent=item?'编辑备忘录':'新建备忘录';
  $('#delete').hidden=!item;
  $('#delete').textContent='删除';
  $('#note').value=item?.text||'';
  $('#when').value=localTime(item?.remindAt);
  $('#note').focus();
}
function memoRow(item) {
  const row=node('div',null,'note-row');
  const box=node('input');
  box.type='checkbox';
  box.checked=item.done;
  box.setAttribute('aria-label',item.done?'恢复待办':'标为完成');
  box.onchange=async()=>{
    box.disabled=true;
    try { await request('save',{id:item.id,done:box.checked}); await refresh(); }
    catch(err) { box.checked=item.done; box.disabled=false; report(err); }
  };
  const button=node('button');
  button.title='编辑备忘录';
  button.append(node('span',item.text));
  if (item.remindAt!=null) {
    const prefix=item.done?'已完成':item.notifiedAt?'已提醒':'提醒';
    button.append(node('time',prefix+' · '+localTime(item.remindAt).replace('T',' '),item.notifiedAt?'sent':''));
  }
  button.onclick=()=>edit(item);
  row.append(box,button);
  return row;
}
async function refresh() {
  const run=++revision;
  try {
    const all=await request('list');
    if (run!==revision) return;
    const total=all.filter(m=>!m.done).length;
    $('#count').textContent=String(total);
    $('#count').hidden=!total;
    $('#todo').setAttribute('aria-pressed',String(!completed));
    $('#done').setAttribute('aria-pressed',String(completed));
    const items=all.filter(m=>m.done===completed);
    if (!completed) items.sort((a,b)=>(a.remindAt??Infinity)-(b.remindAt??Infinity));
    const list=$('#items');
    list.replaceChildren(...items.map(memoRow));
    if (!items.length) {
      const empty=node('div',null,'no-notes');
      const image=node('canvas');
      painter.drawAvatar(image);
      empty.append(image,node('h2',completed?'还没有完成的事项':'还没有待办'),
        node('p',completed?'勾选完成后，备忘录会移到这里。':'点「新建」记一件事，也可以定个提醒。'));
      list.append(empty);
    }
  } catch (err) {report(err);}
}
function wireMemos() {
  $('#todo').onclick=()=>{ completed=false; refresh(); };
  $('#done').onclick=()=>{ completed=true; refresh(); };
  $('#add').onclick=()=>edit();
  $('#cancel').onclick=showList;
  $('#soon').onclick=()=>{ $('#when').value=localTime(Math.ceil(Date.now()/60000)*60000+600000); };
  $('#tomorrow').onclick=()=>{
    const d=new Date();
    d.setDate(d.getDate()+1);
    d.setHours(9,0,0,0);
    $('#when').value=localTime(d);
  };
  $('#unset').onclick=()=>{ $('#when').value=''; };
  $('#editor').onsubmit=async e=>{
    e.preventDefault();
    if ($('#save').disabled) return;
    $('#save').disabled=true;
    try {
      const time=$('#when').value;
      const changed=time!==localTime(editing?.remindAt);
      const remindAt=time ? new Date(time).getTime() : null;
      if (changed && time && (!Number.isFinite(remindAt) || remindAt<=Date.now() || localTime(remindAt)!==time)) {
        throw new Error('请选一个将来的提醒时间。');
      }
      const patch={id:editing?.id,text:$('#note').value};
      if (changed) patch.remindAt=remindAt;
      if (changed && time) patch.done=false;
      const saved=await request('save',patch);
      completed=saved.done;
      showList();
    } catch(err) {report(err);}
    finally {$('#save').disabled=false;}
  };
  $('#delete').onclick=async()=>{
    if (!editing) return;
    if ($('#delete').textContent==='删除') { $('#delete').textContent='确认删除'; return; }
    try {await request('remove',editing.id); showList();}
    catch(err) {report(err);}
  };
}
let openMeals,prefs;
function page(name) {
  if(name==='preferences' && !$('#calendar-book').hidden) prefs.select('daily');
  document.body.dataset.page=name;
  for(const k of ['chat','memos','food','preferences']){
    $('#'+k).hidden=name!==k;
    $('#'+k+'-tab').setAttribute('aria-pressed',String(name===k));
  }
  if (name==='chat') input.focus();
  if (name==='memos') refresh();
  if (name==='food') openMeals();
}
async function start() {
  config=await request('init');
  await Promise.all(config.images.map(async ({file})=>{
    const img=new Image();
    img.src='../assets/junimo/'+file;
    await img.decode();
    images.set(file,img);
  }));
  painter=new PetPainter($('canvas'),null,{motion:'auto',bubbles:'auto'});
  tint(config.tint);
  painter.setSprite('SLEEP',images.get('09_sleep.png'),'float');
  prefs=wirePreferences(config,request,report);
  applySeason(config);
  const updateGarden=window.wireGarden(config,request,report,()=>{
    page('preferences');
    prefs.select('garden');
  });
  openMeals=wireMeals(request,report,()=>animate({action:'apple',file:'04_smile.png'}));
  window.cottage.listen(({type,data})=>{
    if(type==='daily'){Object.assign(config,data);prefs.update(data);applySeason(data);updateGarden(config);}
    if(type==='garden'){config.garden=data;updateGarden(config);}
    if (type==='tint') tint(data);
    if (type==='page') {
      if (data==='memos' && $('#editor').hidden) completed=false;
      page(data);
    }
    if (type==='refresh') refresh();
  });
  $('#chat-tab').onclick=()=>page('chat');
  $('#memos-tab').onclick=()=>page('memos');
  $('#food-tab').onclick=()=>page('food');
  $('#preferences-tab').onclick=()=>page('preferences');
  wireChat();
  wireMemos();
  page(await request('ready'));
  await refresh();
  document.body.dataset.ready='true';
}
start().catch(report);
