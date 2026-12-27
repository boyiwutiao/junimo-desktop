'use strict';

// One canvas cell per source pixel, including the weather. The foreground
// character and vegetable patch keep their own palettes and hit regions.
const JunimoSky=(()=>{
  const W=144,H=50;
  function conditions(settings={},date=new Date()){
    const h=date.getHours(), m=date.getMonth();
    const period=settings.daylight===false?'day':h<5||h>=20?'night':h<8?'dawn':h<17?'day':'dusk';
    let weather=settings.weather;
    if(!['sunny','rain','snow'].includes(weather)){
      // The same local three-hour slot survives a restart, without a network
      // forecast. Snow is still selectable by hand during any season.
      const slot=((date.getFullYear()*12+m)*31+date.getDate())*8+Math.floor(h/3);
      let x=Math.imul(slot^(slot>>>16),0x45d9f3b);
      x=Math.imul(x^(x>>>16),0x45d9f3b);
      const roll=((x^(x>>>16))>>>0)%100;
      weather=m===11||m<2 ? (roll<40?'snow':roll<48?'rain':'sunny')
        : roll<(m>=2&&m<=5?32:20)?'rain':'sunny';
    }
    return {period,weather};
  }

  // Colors shared by the five local meadow drawings. Sky, cloud and distant
  // haze get discrete palette entries. Tree canopies, fences and crops keep
  // their seasonal hue, shifted towards twilight or moonlight.
  const skyColors=new Set([0xc2e9f3,0x76d3f6,0xffdaa6,0x8dc6eb,0xa1e0f4]);
  const suns=new Set([0xfff7cb,0xfff278,0xffe67e]);
  const clouds=new Set([0xfff9d9,0xfff2c9,0xfefcf2,0xfff7f4,0xf6ffff,0xfcffff,0xf7fbff,0xe5f6ff,0xfffbed,0xe8f9f2]);
  const rims=new Set([0xffdfb7,0xfce4e1,0xd7f2ee,0xc0e2f6]);
  const haze=new Set([0xe5f6f6,0xfffbe1,0xa6eaf0,0xdcfcea,0xffdf9d,0xffedb6,0xaeddf2,0xc6e7f6,0xc0eef2,0xdcf5e1]);
  const palettes={
    dawn:[0x9d9cd6,0xeaafc8,0xffc9ad,0xffebbe,0xfff2d1,0xf7c0c2],
    dusk:[0x8b689f,0xdb7696,0xfa9966,0xffcb73,0xffd7a0,0xdd7a74],
    night:[0x171e4c,0x263566,0x374e87,0x586ca6,0x465683,0x303b67],
    rain:[0x738ea9,0x88a5b8,0x98b8ca,0xb5d2d9,0xc0d4da,0x99b4c7],
    snow:[0x8caacc,0xa2bcd8,0xb7d2e5,0xd6e7ef,0xe1eef8,0xc7dce9]
  };
  function light(data,period,weather){
    if(period==='day'&&weather==='sunny')return;
    const sky=palettes[period]||palettes[weather];
    for(let i=0;i<data.length;i+=4){
      const r=data[i],g=data[i+1],b=data[i+2],rgb=(r<<16)|(g<<8)|b;
      const y=Math.floor(i/(4*W)),x=i/4%W;
      const horizon=y+(x%33<12?1:0);
      const band=horizon<10?0:horizon<19?1:horizon<26?2:3;
      let color;
      if(skyColors.has(rgb)||(x>=89&&x<=100&&y<16&&suns.has(rgb)))color=sky[band];
      else if(y<20&&clouds.has(rgb))color=sky[4];
      else if(y<20&&rims.has(rgb))color=sky[5];
      else if(y>=24&&y<38&&haze.has(rgb))color=sky[3];
      let R=r,G=g,B=b;
      if(color){R=color>>16;G=color>>8&255;B=color&255;}
      else if(period==='dawn'){R=r*.96+13;G=g*.84+9;B=b*.78+30;}
      else if(period==='dusk'){R=r*.94+11;G=g*.64+7;B=b*.56+33;}
      else if(period==='night'){
        R=r*.30+g*.09+6; G=g*.41+b*.05+9; B=b*.39+g*.12+42;
      }
      if(weather!=='sunny'&&(!color||period!=='day')){
        const mix=weather==='rain' ? .34 : .22;
        const gray=(R+G*2+B)/4;
        R+=(gray*.66-R)*mix; G+=(gray*.85-G)*mix; B+=(gray+24-B)*mix;
      }
      data[i]=R;data[i+1]=G;data[i+2]=B;
    }
  }

  const moon=['...yyw...','..yww....','.yww.....','ywww.....','ywww.....',
    'ywww....w','.ywwwwwwy','..yyyyyy.','...ooo...'];
  const sun=['...yyy...','.yywwwyy.','.ywwwwwy.','ywwwwwwwy','ywwwwwwwy',
    'ywwwwwwwy','.yyyyyyy.','.oyyyyyo.','...ooo...'];
  function disk(ctx,x,y,rows){
    const colors={w:'#fffbd6',y:'#ffe288',o:'#fda667'};
    rows.forEach((row,j)=>{
      for(let k=0;k<row.length;k++)if(row[k]!=='.'){
        ctx.fillStyle=colors[row[k]];
        ctx.fillRect(x+k,y+j,1,1);
      }
    });
  }
  const stars=[[21,3],[33,4],[38,12],[46,7],[50,10],[56,18],[60,3],[78,7],[80,19],
    [84,12],[89,5],[100,3],[101,19],[110,6],[127,12],[92,23],[51,22]];
  function decorate(ctx,period,weather,t){
    if(period==='night'){
      if(weather==='sunny'){
        for(const [i,[x,y]] of stars.entries()){
          const phase=(t+7*i)%24;
          ctx.fillStyle=phase<7?'#fff6c1':'#99b8df';
          ctx.fillRect(x,y,1,1);
          if(phase<3&&i%3===0){
            ctx.fillRect(x-1,y,3,1);ctx.fillRect(x,y-1,1,3);
          }
        }
      }
      disk(ctx,88,13,moon);
    } else if(weather==='sunny'&&period!=='day'){
      const x=period==='dawn'?48:86;
      disk(ctx,x,18,sun);
      ctx.fillStyle='#ffedbf';
      ctx.fillRect(x-3,24,6,1);ctx.fillRect(x+6,22,7,1);
    }
    if(weather==='rain'){
      for(let i=0;i<37;i++){
        const age=(i*29+t*(i%2+3))%53;
        const x=(17+47*i-Math.floor(age/4))%W;
        ctx.fillStyle=i%3?'#95c8e6':'#daeff6';
        if(age<47){
          ctx.fillRect(x,age,1,2);
          if(i%3===0)ctx.fillRect(x+1,age-1,1,1);
        } else if(i%2===0){
          ctx.fillRect(x-1,45-i%5,1,1);ctx.fillRect(x+1,45-i%5,1,1);
        }
      }
    } else if(weather==='snow'){
      for(let i=0;i<32;i++){
        const y=(23*i+Math.floor(t*(2+i%3)/4))%H;
        const x=(5+i*41+Math.round(2*Math.sin((t+i*13)/8)))%W;
        ctx.fillStyle=i%4?'#fffefa':'#d1efff';
        ctx.fillRect(x,y,1,1);
        if(i%7===0){ctx.fillRect(x-1,y,3,1);ctx.fillRect(x,y-1,1,3);}
      }
    }
  }

  function wire(meadow){
    const canvas=document.createElement('canvas');
    canvas.width=W;canvas.height=H;canvas.className='sky-canvas';
    canvas.setAttribute('aria-hidden','true');
    meadow.append(canvas);
    const ctx=canvas.getContext('2d');
    const ground=new OffscreenCanvas(W,H);
    const source=ground.getContext('2d',{willReadFrequently:true});
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let active,signature='',timer,frame=0;
    function play(){
      clearTimeout(timer);
      if(!active)return;
      const {period,weather}=active;
      ctx.drawImage(ground,0,0);
      const still=reduced.matches||document.hidden;
      decorate(ctx,period,weather,still?0:frame++);
      if(still)return;
      if(weather!=='sunny'||period==='night'){
        timer=setTimeout(play,weather==='rain'?95:weather==='snow'?140:260);
      }
    }
    document.addEventListener('visibilitychange',play);
    reduced.addEventListener('change',play);
    return (settings,date=new Date())=>{
      const next=conditions(settings,date);
      Object.assign(meadow.dataset,next);
      const bg=getComputedStyle(meadow).backgroundImage;
      const id=[bg,next.period,next.weather].join('|');
      if(id===signature)return next;
      signature=id;active=null;clearTimeout(timer);
      ctx.clearRect(0,0,W,H);
      // Clear days use the existing SVG directly. The CSS backdrop is also
      // the fallback while the seasonal asset decodes or if it is unavailable.
      if(next.period==='day'&&next.weather==='sunny')return next;
      const url=bg.match(/^url\(["']?(.+?)["']?\)$/);
      if(!url)return next;
      const image=new Image();
      image.onload=()=>{
        if(id!==signature)return;
        source.imageSmoothingEnabled=false;
        source.drawImage(image,0,0,W,H);
        const raster=source.getImageData(0,0,W,H);
        light(raster.data,next.period,next.weather);
        source.putImageData(raster,0,0);
        active=next;play();
      };
      image.src=url[1];
      return next;
    };
  }
  return {conditions,light,decorate,wire};
})();
if(typeof window!=='undefined')window.JunimoSky=JunimoSky;
if(typeof module!=='undefined'&&module.exports)module.exports=JunimoSky;
