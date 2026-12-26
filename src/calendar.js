'use strict';

const JunimoCalendar = (() => {
  const node=typeof window==='undefined';
  const dates=node?require('./calendar-data.js'):window.JunimoDates || {};
  const festivals=node?require('./festival-art.js'):window.JunimoFestivalArt;
  const terms=node?require('./term-art.js'):window.JunimoTermArt;
  const festivalNames={
    laba:'腊八节',littleNorth:'北方小年',littleSouth:'南方小年',eve:'除夕',springFestival:'春节',
    lantern:'元宵节',longtaitou:'龙抬头',shangsi:'上巳节',hanshi:'寒食节',qingming:'清明节',
    dragonBoat:'端午节',qixi:'七夕节',zhongyuan:'中元节',midAutumn:'中秋节',
    chongyang:'重阳节',hanyi:'寒衣节',xiayuan:'下元节',dongzhi:'冬至节'
  };
  const termActions=[
    'daze','nap','hop','daze','hop','wave','daze','wave',
    'apple','wave','dance','spin','wave','apple','apple','daze',
    'daze','spin','wave','daze','apple','nap','roll','apple'
  ];
  // Local calendar dates, independent of the machine's UTC offset.
  const seasons = ['winter','spring','summer','autumn'];
  const fixed = {'01-01':'newYear','02-14':'valentine','10-31':'halloween','12-25':'christmas'};
  const lunar = {'1-1':'springFestival','1-15':'lantern','5-5':'dragonBoat','8-15':'midAutumn'};
  const themes = {
    ...festivals?.themes,
    spring:['春日花瓣','hop'], summer:['夏日蝴蝶','dance'],
    autumn:['秋日红叶','apple'], winter:['冬日雪花','nap'],
    newYear:['元旦烟花','spin'], springFestival:['春节红灯笼','dance'],
    lantern:['元宵汤圆','hop'], dragonBoat:['端午粽子','wave'],
    midAutumn:['中秋明月','daze'], valentine:['情人节爱心','hop'],
    halloween:['万圣节南瓜','spin'], christmas:['圣诞树','dance'],
    birthday:['生日蛋糕','dance']
  };
  const termKeys=(terms?.names || []).map((name,i)=>{
    const key='term'+i;
    themes[key]=[name,termActions[i]];
    return key;
  });
  function entries(year,group){
    const data=dates[year];
    if(!data)return [];
    const [days,events]=data;
    function entry(key,name,month,day){
      const [label,action]=themes[key];
      return {key,name,label,action,month,day};
    }
    if(group==='terms')return days.map((day,i)=>entry(termKeys[i],terms.names[i],1+Math.floor(i/2),day));
    if(group!=='festivals')return [];
    return Object.entries(events).flatMap(([stamp,keys])=>{
      const [month,day]=stamp.split('-').map(Number);
      return keys.map(key=>entry(key,festivalNames[key],month,day));
    });
  }

  function validBirthday(value) {
    if (value==='') return true;
    if (typeof value!=='string' || !/^\d{2}-\d{2}$/.test(value)) return false;
    const [month,day] = value.split('-').map(Number);
    return day>0 && day<=[0,31,29,31,30,31,30,31,31,30,31,30,31][month];
  }

  // Keep the original four lunar holidays outside the offline table's range.
  let formatter;
  function lunarHoliday(year,month,day) {
    // In reduced ICU builds, keep the Gregorian decorations available.
    if (formatter===undefined) {
      try {
        formatter = new Intl.DateTimeFormat('en-u-ca-chinese',{
          month:'numeric',day:'numeric',timeZone:'UTC'
        });
        if (formatter.resolvedOptions().calendar!=='chinese') formatter=null;
      } catch { formatter=null; }
    }
    if (!formatter) return null;
    const parts = formatter.formatToParts(Date.UTC(year,month-1,day,12));
    // Match exact strings. A leap month ("5bis") must not repeat a festival.
    const m = parts.find(p=>p.type==='month')?.value;
    const d = parts.find(p=>p.type==='day')?.value;
    return lunar[m+'-'+d] || null;
  }

  function describe(date=new Date(), {seasons:enabled=true,holidays=true,birthday=''}={}) {
    const month=date.getMonth()+1, day=date.getDate();
    const stamp=String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
    const season=enabled ? seasons[Math.floor(month%12/3)] : null;
    const year=date.getFullYear();
    const [days,events]=dates[year] || [];
    const index=holidays && days ? days.findIndex((d,i)=>d===day && Math.floor(i/2)===month-1) : -1;
    const term=terms?.names[index] || null;
    const keys=[];
    if (holidays) {
      if(birthday===stamp)keys.push('birthday');
      if(events)keys.push(...(events[stamp] || []));
      else {
        const fallback=lunarHoliday(year,month,day);
        if(fallback)keys.push(fallback);
      }
      if(fixed[stamp])keys.push(fixed[stamp]);
    }
    const holiday=keys[0] || null;
    if(term)keys.push(termKeys[index]);
    const key=keys[0] || season;
    const [primary,action]=themes[key] || ['',null];
    // Qingming and Dongzhi have both a festival and a solar-term motif.
    // Show both drawings without listing the same name twice.
    const labels=keys.map(k=>themes[k][0]);
    if(term && labels.some(label=>label.startsWith(term+'节')))labels.pop();
    const label=labels.join(' · ') || primary;
    return {season,holiday,term,key,label,action,keys:holiday==='birthday'?['birthday']:keys};
  }

  // Original tiny motifs on the same logical grid as the pet. Each cell is
  // fully opaque and its edges snap independently to avoid seams at 125% DPI.
  const palette = {
    '#':'#151940', W:'#fffbe1', P:'#ffb2c3', p:'#d64b75', R:'#ee3948', r:'#a72641',
    Y:'#ffdc51', O:'#f5912f', o:'#a64d25', G:'#97d654', g:'#34875a', L:'#21553e',
    C:'#a4faff', B:'#4aabc9', b:'#3776ae', V:'#bc93ff', v:'#704b9a', D:'#885130'
  };
  const motifs = {
    spring:['..ppp..','..pWp..','ppPWPpp','pPWYWPp','ppPWPpp','.pP.Pp.','.pp.pp.'],
    summer:['##...##','#Y#.#Y#','#O###O#','.YV#VY.','.#v#v#.','..#.#..'],
    wing:['.#.#.','#Y#Y#','#O#O#','.V#V.','.v#v.','..#..'],
    autumn:['....o..','..ooYo.','.oYOoOo','.oOoRo.','.oOoo..','.Do....','D......'],
    winter:['.b.b.b.','bC.B.Cb','..BCB..','bBCWCBb','..BCB..','bC.B.Cb','.b.b.b.'],
    newYear:['...Y...','.P...C.','..R.B..','Y..W..Y','..B.R..','.C...P.','...Y...'],
    springFestival:['...D...','..YYY..','.rRRRr.','rPORORr','rROYORr','rRORORr','.rRRRr.','..YYY..','...R...'],
    lantern:['..bbb....','.bWWWbbb.','bWPWWbWWb','bWWWbWPWb','bCCWWWCCb','.bBCWCBb.','..bbCbb..','...bbb...'],
    dragonBoat:['...L...','..LGL..','.LWWGL.','.LgWWL.','LgYggGL','LGgYggL','.LLYLL.'],
    midAutumn:['..ooo..','.oYYYo.','oYWYYYo','oYYYWYo','oYYYOYo','.oYYOo.','..ooo..'],
    valentine:['.rr.rr.','rPPrRRr','rRPRRRr','rRRRRRr','.rRRRr.','..rRr..','...r...'],
    halloween:['....gG...','....L....','.ooooooo.','oOYOOOOOo','oY##O##Oo','oOOOOOOOo','oO#O#O#Oo','.oO###Oo.','..ooooo..'],
    christmas:['....Y....','...YGY...','...LgL...','..LGRgL..','.LRYGgLL.','..LgGgL..','.LgGYGRL.','LLgggggLL','...DDD...'],
    birthday:['....O....','....Y....','....p....','..ppppp..','.pWPWWPp.','.oPWWWPo.','.oYOOOYo.','.oPPWPPo.','bbbbbbbbb']
  };

  function draw(ctx,info,elapsedMs=0,width=ctx.canvas.width,height=ctx.canvas.height,progress=null) {
    const keys=info?.keys;
    const key=keys?.length>1 ? keys[Math.floor(elapsedMs/4800)%keys.length] : info?.key;
    if (!Object.hasOwn(themes,key) || !(width>=20 && height>=37)) return false;
    const frame=Math.floor(elapsedMs/150)%32;
    const phase=frame*Math.PI/16;
    const sway=Math.round(Math.sin(phase)*2);
    const bob=Math.round(Math.cos(phase*2));
    const unit=Math.min(width/20,height/37);
    const left=(width-20*unit)/2;
    const previous=ctx.fillStyle;
    const put=(x,y,tone)=>{
      const x0=Math.round(left+x*unit), y0=Math.round(y*unit);
      ctx.fillStyle=palette[tone];
      ctx.fillRect(x0,y0,Math.round(left+(x+1)*unit)-x0,Math.round((y+1)*unit)-y0);
    };
    const stamp=(rows,cx,cy)=>{
      const x=cx-Math.floor(rows[0].length/2), y=cy-Math.floor(rows.length/2);
      rows.forEach((row,j)=>{
        for (let i=0;i<row.length;i++) if (row[i]!=='.') put(x+i,y+j,row[i]);
      });
    };
    const termIndex=termKeys.indexOf(key);
    if (termIndex>=0) {
      terms.draw(termIndex,frame,stamp,put);
    } else if (festivals && Object.hasOwn(festivals.themes,key)) {
      festivals.draw(key,frame,stamp,put);
    } else if (key==='newYear') {
      const burst=frame%8, cx=frame%16<8 ? 7 : 12;
      if (burst<2) {
        put(cx,9-burst*3,'W');
        put(cx,10-burst*3,'O');
      } else if (burst===2) stamp(['.Y.','YWY','.Y.'],cx,6);
      else stamp(motifs.newYear,cx,6+Math.floor((burst-3)/2));
    } else if (seasons.includes(key)) {
      // The companion's own animation clock drives the seasonal response.
      // All offsets settle back to zero before the ordinary idle pose resumes.
      const t=progress===null?0:Math.max(0,Math.min(1,progress));
      const amplitude=Math.sin(Math.PI*t);
      const shift=key==='summer'?Math.sin(8*Math.PI*t)*4:
        key==='autumn'?Math.sin(3*Math.PI*t)*4:0;
      const cx=10+Math.round(sway*2*(1-amplitude)+amplitude*shift);
      const fall=key==='spring'?-3:key==='summer'?-2:1;
      const cy=8+bob+Math.round(fall*amplitude);
      const icon=key==='summer' && frame%4===2 ? motifs.wing : motifs[key];
      stamp(icon,cx,cy);
      const tone={spring:'P', summer:'Y', autumn:'O', winter:'B'}[key];
      if(amplitude>0.25) {
        for(const x of [3,16]) {
          const y=key==='winter'?Math.floor(2+(t*24+x)%11):12-Math.round(amplitude*5);
          put(x,y,tone);
          put(x+(x===3?1:-1),y+1,key==='winter'?'C':'W');
        }
      }
      for (const [x,step] of [[2,0],[17,6]]) {
        const y=2+(Math.floor(frame/2)+step)%16;
        if (y<13) put(x,y,tone);
      }
    } else {
      const x=10+(key==='springFestival' ? sway : 0), y=7+bob;
      stamp(motifs[key],x,y);
      if (key==='birthday' && frame%4===0) put(x+1,y-4,'Y');
      if (key==='springFestival') put(x+Math.sign(sway),y+5,'Y');
      if (key==='lantern' && frame%4<2) put(x-1,y-4,'C');
      if (key==='midAutumn') stamp(['..C..','.CWC.','BWWWB'],x+2-sway,y+2);
      const sx=frame%16<8 ? 2 : 17, sy=frame%16<8 ? 5 : 10;
      if (frame%8<3) put(sx,sy,'Y');
      if (frame%8===1) stamp(['.Y.','YWY','.Y.'],sx,sy);
    }
    ctx.fillStyle=previous;
    return true;
  }
  return {describe,validBirthday,draw,entries};
})();
if (typeof window!=='undefined') window.JunimoCalendar=JunimoCalendar;
if (typeof module!=='undefined' && module.exports) module.exports=JunimoCalendar;
