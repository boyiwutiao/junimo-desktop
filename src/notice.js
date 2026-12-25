'use strict';
async function start() {
  const {request}=window.cottage;
  const {items,tint}=await request('notice');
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
  await request('shown');
}
start().catch(()=>window.close());
