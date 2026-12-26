'use strict';

const JunimoCalendar = (() => {
  // Local calendar dates, independent of the machine's UTC offset.
  const seasons = ['winter','spring','summer','autumn'];
  const fixed = {'01-01':'newYear','02-14':'valentine','10-31':'halloween','12-25':'christmas'};
  const lunar = {'1-1':'springFestival','1-15':'lantern','5-5':'dragonBoat','8-15':'midAutumn'};
  const themes = {
    spring:['春日花瓣','hop'], summer:['夏日蝴蝶','dance'],
    autumn:['秋日红叶','apple'], winter:['冬日雪花','nap'],
    newYear:['元旦烟花','spin'], springFestival:['春节红灯笼','dance'],
    lantern:['元宵汤圆','hop'], dragonBoat:['端午粽子','wave'],
    midAutumn:['中秋明月','daze'], valentine:['情人节爱心','hop'],
    halloween:['万圣节南瓜','spin'], christmas:['圣诞树','dance'],
    birthday:['生日蛋糕','dance']
  };

  function validBirthday(value) {
    if (value==='') return true;
    if (typeof value!=='string' || !/^\d{2}-\d{2}$/.test(value)) return false;
    const [month,day] = value.split('-').map(Number);
    return day>0 && day<=[0,31,29,31,30,31,30,31,31,30,31,30,31][month];
  }

  // Some ICU versions shift the first lunar month by one day in these years.
  // Hong Kong Observatory Gregorian-Lunar Calendar Conversion Tables:
  // https://www.hko.gov.hk/en/gts/time/calendar/pdf/files/2027e.pdf
  // https://www.hko.gov.hk/en/gts/time/calendar/pdf/files/2030e.pdf
  const firstMonths = {2027:6,2030:3};
  let formatter;
  function lunarHoliday(year,month,day) {
    const first = firstMonths[year];
    if (first && month<=2) {
      if (month===2 && day===first) return 'springFestival';
      if (month===2 && day===first+14) return 'lantern';
      return null;
    }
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
    const holiday=!holidays ? null : birthday===stamp ? 'birthday'
      : lunarHoliday(date.getFullYear(),month,day) || fixed[stamp] || null;
    const key=holiday || season;
    const [label,action]=themes[key] || ['',null];
    return {season,holiday,key,label,action};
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
    const key=info?.key;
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
    if (key==='newYear') {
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
  return {describe,validBirthday,draw};
})();
if (typeof window!=='undefined') window.JunimoCalendar=JunimoCalendar;
if (typeof module!=='undefined' && module.exports) module.exports=JunimoCalendar;
