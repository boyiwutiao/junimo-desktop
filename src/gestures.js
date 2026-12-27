'use strict';

// The renderer and the preview exporter share one set of poses. All distances
// here are in source pixel cells. The final translation is snapped by the painter.
const JunimoGestures = (() => {
  const poses = typeof window === 'undefined' ? require('./poses.js') : window.JunimoPoses;
  const farm = typeof window === 'undefined' ? require('./farm-poses.js') : window.JunimoFarmPoses;
  const motions = {auto:'随机小动作', hop:'蹦跳', wave:'挥手', dance:'跳舞',
    nap:'趴下睡觉', apple:'抱苹果', treasure:'举起宝物', spin:'转圈圈', run:'奔跑',
    yawn:'打哈欠', roll:'打滚', daze:'发呆', turnip:'拔萝卜', water:'提壶浇花', hay:'钻干草堆',
    chicks:'小鸡排队', flutter:'蝴蝶停芽', boot:'钓到旧靴子', geode:'敲开晶球', sprout:'整理小芽', still:'安静待机'};
  const ledge = {fish:'任务栏垂钓',vine:'滑藤蔓下窗'};
  const bubbles = {auto:'点击、摸头和任务时显示', interact:'互动和任务时显示', work:'仅任务时显示', off:'始终隐藏', always:'始终显示'};
  const work = new Set(['INPUT','THINKING','LOADING','SUCCESS_HEART','SUCCESS_SMILE','ERROR']);
  function bubbleFor(state, mode) {
    if (mode === 'work') return work.has(state);
    if (mode === 'off') return false;
    if (mode === 'auto' && state === 'HOVER') return false;
    return mode === 'always' || state !== 'SLEEP';
  }
  const durations = {hop:1440, wave:1800, dance:2880, ...poses.durations, ...farm.durations};
  const ground = Object.keys(motions).filter(key => durations[key]);
  // A ledge activity is sampled by the native route planner, never in midair.
  const choices = [...ground,...Object.keys(ledge)];
  const isFarm = name=>Object.hasOwn(farm.durations,name);
  const arc = t => 4*t*(1-t);

  function poseAt(name, ms) {
    const p = {dx:0, lift:0, left:'rest', right:'rest', sprout:0, feet:0, face:'open', squat:false};
    if (ms < 0 || ms >= durations[name]) return p;
    if (isFarm(name)) return farm.animate(p,name,ms);
    if (Object.hasOwn(poses.durations,name)) return poses.animate(p,name,ms);
    if (name === 'hop') {
      // Crouch, one long flight, then a shorter rebound and a soft landing.
      const first = ms < 840;
      const t = first ? (ms-180)/540 : (ms-900)/360;
      if (t < 0 || t >= 1) {
        p.squat = ms < 1380;
        p.left = p.right = 'low';
        if (ms >= 720 && ms < 840) p.face = 'closed';
        p.sprout = -1;
      } else {
        p.lift = (first ? 4.4 : 2.15)*arc(t);
        p.feet = t > 0.12 && t < 0.85 ? 2 : 0;
        p.left = p.right = t < 0.15 || t > 0.84 ? 'out' : 'high';
        p.sprout = t < 0.3 ? -1 : t > 0.7 ? 1 : 0;
        if (first && t > 0.15 && t < 0.84) p.face = 'happy';
      }
    } else if (name === 'wave') {
      // A raised elbow with a three-beat wave and a wink.
      const step = Math.floor(ms / 100);
      const swing = ['out','high','up','curl','up','high','out'];
      p.right = step < 2 || step > 15 ? 'low' : swing[(step-2)%7];
      p.left = step >= 2 && step <= 15 ? 'hip' : 'rest';
      p.sprout = step >= 2 && step <= 15 ? -1 : 0;
      p.dx = -0.45*Math.sin(Math.PI*ms/durations.wave);
      if (step === 5 || step === 6) p.face = 'wink';
    } else if (name === 'dance') {
      // Transfer weight to the planted foot, kick, then change sides on the beat.
      const step = Math.floor(ms/360), t = ms/360-step;
      const side = step%2 ? -1 : 1;
      const swing = Math.sin(t*Math.PI);
      const strong = step === 3 || step === 7;
      p.dx = side * swing * (strong ? 0.28 : 0.8);
      p.lift = strong ? 1.45*arc(t) : 0;
      p.squat = !strong && (t < 0.16 || t > 0.88);
      p.feet = swing > 0.52 ? (strong ? 2 : -side) : 0;
      p.sprout = swing > 0.46 ? -side : 0;
      const up = swing > 0.55 ? 'high' : 'out';
      p.left = strong || side === 1 ? up : 'low';
      p.right = strong || side === -1 ? up : 'low';
      if (strong || (step === 1 && swing > 0.5)) p.face = 'happy';
    }
    return p;
  }

  // Sampling on the existing draw clock avoids a second set of timers. A request,
  // a walk or pause may preempt the routine without leaving a stale callback.
  class Routine {
    constructor(mode, random = Math.random) {
      this.random = random;
      this.last = null;
      this.item = -1;
      this.reset(mode,0);
    }
    configure(weights,preferred) {
      this.weights=weights;
      this.preferred=preferred;
    }
    pick() {
      const pool=ground.map(name=>({name,weight:this.weights?.[name]??5})).filter(o=>o.weight>0);
      if (!pool.length) return null;
      const varied=pool.some(o=>o.weight!==pool[0].weight);
      let total=0;
      for (const o of pool) {
        if(!varied && pool.length>1 && o.name===this.last)o.weight=0;
        if(o.name===this.preferred && !varied)o.weight*=1.5;
        total+=o.weight;
      }
      let draw=this.random()*total;
      return pool.find(o=>(draw-=o.weight)<0)?.name || pool.at(-1).name;
    }
    reset(mode, now, rest = false) {
      this.mode = mode;
      this.current = null;
      this.start = now + (mode === 'auto' ? 2400 + this.random()*1800 : rest ? 1800 : 0);
    }
    sample(now) {
      if (this.mode === 'still' || now < this.start) return poseAt('rest',0);
      if (!this.current) {
        this.current = this.mode === 'auto' ? this.pick() : this.mode;
        if(!this.current) {this.start=now+3000;return poseAt('rest',0);}
        this.last = this.current;
        if (this.current === 'treasure') this.item = (this.item+1)%3;
      }
      const elapsed = now-this.start;
      if (elapsed < durations[this.current]) {
        const p = poseAt(this.current,elapsed);
        if (p.model === 'treasure') p.item = this.item;
        return p;
      }
      this.current = null;
      this.start = now + (this.mode === 'auto' ? 4600 + this.random()*4800 : 1800);
      return poseAt('rest',0);
    }
  }

  // Coordinates relative to the left shoulder. The right arm mirrors this set.
  const lowered = [[0,7],[-1,8],[-2,8],[-2,9]];
  const arms = {
    rest: lowered,
    hip:  [[0,7],[-1,8],[0,9]],
    low:  lowered,
    out:  [[0,6],[-1,6],[-2,5],[-2,4]],
    high: [[0,5],[-1,4],[-2,3],[-2,2],[-1,1]],
    up:   [[0,5],[-1,4],[-1,3],[-1,2],[-1,1]],
    curl: [[0,5],[-1,4],[-1,3],[0,2],[1,1]]
  };

  // Read the original 14x15 RGBA grid after recoloring. Preserve the torso and
  // draw the articulated parts on a 20x15 grid, with three free cells per side.
  function rasterPose(source,p) {
    const pixels = new Uint32Array(20*15);
    const ink = source[9*14+4], body = source[0*14+7], shade = source[11*14+7];
    const put = (x,y,color = ink) => { pixels[y*20+x+3] = color; };
    const drop = p.squat ? 1 : 0;
    for (let y=2; y<=13; y++) {
      if (p.squat && y===7) continue;
      for (let x=1; x<=12; x++) put(x, y<7 ? y+drop : y, source[y*14+x]);
    }
    put(7,1+drop);
    put(7+p.sprout,drop,body);
    for (const [x,y] of arms[p.left]) put(x,y+drop);
    for (const [x,y] of arms[p.right]) put(13-x,y+drop);
    for (const sign of [-1,1]) {
      const mirror = x => sign < 0 ? x : 13-x;
      if (p.feet === sign || p.feet === 2) {
        put(mirror(1),13);
        put(mirror(0),12);
      } else put(mirror(2),14);
    }
    if (p.face === 'happy') {
      for (const x of [4,9]) {
        put(x,9,body);
        put(x-1,9);
        put(x,8);
        put(x+1,9);
      }
      put(6,11,shade);
    } else if (p.face === 'wink' || p.face === 'closed') {
      for (const x of p.face === 'wink' ? [9] : [4,9]) put(x-1,9);
    }
    if(isFarm(p.model)) {
      const grid=farm.drawSpecial(source,p,pixels);
      if (p.model==='chicks' && p.facing===-1) {
        for(let row=0;row<grid.length;row+=20)grid.subarray(row,row+20).reverse();
      }
      return grid;
    }
    return p.model ? poses.drawSpecial(source,p,pixels) : pixels;
  }

  return {motions,ledge,ground,isFarm,bubbles,bubbleFor,durations,choices,poseAt,poseWidth:farm.poseWidth,rasterPose,Routine};
})();
if (typeof window !== 'undefined') window.JunimoGestures = JunimoGestures;
if (typeof module !== 'undefined' && module.exports) module.exports = JunimoGestures;
