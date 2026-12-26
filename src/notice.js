'use strict';
async function start() {
  const {request}=window.cottage;
  const {items,tint,stretch}=await request('notice');
  if(stretch){
    document.querySelector('h2').textContent='起来活动一下吧';
    document.querySelector('#due').textContent='已经忙了 '+stretch+' 分钟啦。陪窝伸伸懒腰，歇一小会儿吧！';
    document.querySelector('#open').textContent='调整提醒';
  }
  const img=document.querySelector('#icon');
  img.src='../assets/colors/'+tint+'.png';
  for (const item of items) {
    const line=document.createElement('div');
    line.textContent=item.text;
    document.querySelector('#due').append(line);
  }
  document.querySelector('#close').onclick=document.querySelector('#dismiss').onclick=()=>request('dismiss');
  document.querySelector('#open').onclick=()=>request('open');
  await img.decode().catch(()=>{});
  if(await request('shown'))document.body.dataset.ready='true';
}
start().catch(()=>window.close());
