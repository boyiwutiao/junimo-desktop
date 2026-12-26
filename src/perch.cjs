'use strict';
const {bodyHeight}=require('./placement.cjs');
const {durations}=require('./poses.js');
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

// All positions here are screen DIP. Only clear space above a window can be used.
function destination(kind,pet,area,win) {
  const {width:w,height:h}=pet;
  const right=area.x+area.width-w, bottom=area.y+area.height-h;
  if (right<area.x || bottom<area.y) return null;
  const x=clamp(pet.x,area.x,right);
  if(kind==='sit'){
    // The seat ends above the three rows of swinging legs.
    return {x,y:bottom+Math.min(area.bottomBar||0,Math.round(h*3/37))};
  }
  const scale=area.scaleFactor||1;
  if(kind!=='climb'||!win || Math.round((win.y-area.y)*scale)<bodyHeight(pet,scale) ||
      win.y>area.y+area.height-10) return null;
  const l=Math.max(win.x,area.x), r=Math.min(win.x+win.width,area.x+area.width);
  if(r-l<w)return null;
  const leftSide=Math.abs(x-l)<Math.abs(x+w-r);
  const side=leftSide?l:r;
  const edgeX=clamp(Math.round(side-w/2),area.x,right);
  const at=leftSide?l:r-w;
  // Keep the real transparent window on this monitor. Move the body up inside
  // the canvas by exactly the part of the unused headroom that doesn't fit.
  const lift=Math.max(0,area.y+h-win.y);
  return {x:at,y:win.y-h+lift,lift,edgeX,id:win.id,leftSide};
}
function route(kind,pet,area,win) {
  const end=destination(kind,pet,area,win);
  if (!end)return null;
  const legs=[];
  let from=pet;
  const add=(x,y,pose,minimum=0)=>{
    const distance=Math.hypot(x-from.x,y-from.y);
    if(distance<1 && !minimum)return;
    const ms=clamp(Math.round(1000*distance/270),minimum,1850);
    legs.push({x,y,pose,ms:Math.max(120,ms),from:{x:from.x,y:from.y}});
    from={x,y};
  };
  if(kind==='sit') {
    // Touch down at the work-area edge. Only the seated pose can let its
    // legs hang below it, after the taskbar layer has been raised.
    const floor=area.y+area.height-pet.height;
    from={x:pet.x,y:Math.min(pet.y,floor)};
    add(end.x,floor,'approach');
    add(end.x,floor,'settle',durations.settle);
  } else {
    // Interpolate the feet in desktop coordinates, even as the canvas reaches
    // the work area's top and the rest of the movement becomes an inner lift.
    const top=end.y-end.lift;
    const base=Math.min(area.y+area.height-pet.height,
      top+Math.max(55,Math.min(win.height,Math.round(pet.height*1.1))));
    add(end.edgeX,base,'approach');
    add(end.edgeX,top,'climb',720);
    add(end.x,top,'approach');
  }
  return {legs,end};
}

function createPerch({read,move,pose,finish,now=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout}) {
  let active=null, timer;
  function stop() {
    if (!active)return;
    cancel(timer);
    active=null;
    pose(null);
    finish();
  }
  function start(kind,manual=false,target='window') {
    const {pet,area,win}=read(target);
    const path=route(kind,pet,area,win);
    if(!path)return false;
    if(active)stop();
    active={kind,manual,target,...path,index:0,since:now(),last:now(),pose:null,lift:0};
    step();
    return true;
  }
  function step() {
    const at=now(), s=active;
    if(!s)return;
    const {pet,area,win,held}=read(s.target);
    const dest=destination(s.kind,pet,area,win);
    if(at-s.last>1800 || !dest || dest.id!==s.end.id)return stop();
    if(held) {
      s.since+=at-s.last;
      s.last=at;
      timer=schedule(step,50);
      return;
    }
    s.last=at;
    let leg=s.legs[s.index];
    if(leg && s.kind==='sit' && s.legs.at(-1).y!==area.y+area.height-pet.height)return stop();
    if(leg?.pose==='settle'){
      // The renderer animates one bounce in place. Neither travel time nor
      // this landing counts against the subsequent 10/18-second rest.
      if(s.pose!=='settle')s.since=at;
      if(at-s.since>=leg.ms){
        s.since=at;
        leg=s.legs[++s.index];
      }
    }
    const elapsed=at-s.since;
    const action=leg?leg.pose:s.kind==='sit'?'sit':'stand';
    const render=(x,y,lift=0)=>{
      if(s.pose!==action || s.lift!==lift){
        s.pose=action;
        s.lift=lift;
        pose(action,lift);
      }
      // A DWM edge may map to a fractional DIP on a scaled screen. Snap
      // stationary follow frames as well as the animated approach.
      x=Math.round(x);
      y=Math.round(y);
      if(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))return stop();
      if(pet.x!==x || pet.y!==y)move(x,y);
    };
    if(leg) {
      const u=Math.min(1,elapsed/leg.ms);
      const f=u*u*(3-2*u);
      const x=Math.round(leg.from.x+(leg.x-leg.from.x)*f);
      const y=Math.round(leg.from.y+(leg.y-leg.from.y)*f);
      render(x,Math.max(area.y,y),Math.max(0,area.y-y));
      if(u>=1){s.since=at;s.index++;}
    } else {
      if(elapsed>=(s.manual?18000:10000))return stop();
      if(s.kind==='climb') {
        const x=s.end.leftSide?Math.max(area.x,win.x):
          Math.min(area.x+area.width,win.x+win.width)-pet.width;
        render(x,dest.y,dest.lift);
      } else render(dest.x,dest.y);
    }
    if(s===active)timer=schedule(step,leg?32:200);
  }
  return {start,stop,get active(){return !!active;},get seated(){return active?.pose==='sit';},get kind(){return active?.kind;},
    get manual(){return !!active?.manual;},get lift(){return active?.lift||0;}};
}
module.exports={destination,route,createPerch};
