'use strict';

// Draw in the same whole cells and palette as the seasonal decorations.
const JunimoFestivalArt = (() => {
  const themes = {
    eve:['除夕红包','treasure'],
    laba:['腊八节腊八粥','apple'],
    littleNorth:['北方小年糖瓜','hop'],
    littleSouth:['南方小年窗花','spin'],
    longtaitou:['龙抬头青龙','hop'],
    shangsi:['上巳节桃花','wave'],
    qixi:['七夕鹊桥','daze'],
    zhongyuan:['中元节荷灯','daze'],
    chongyang:['重阳节金菊','wave'],
    hanyi:['寒衣节棉衣','daze'],
    xiayuan:['下元节月舟','daze'],
    hanshi:['寒食节柳枝','daze'],
    qingming:['清明节青团','daze'],
    dongzhi:['冬至节饺子','apple']
  };
  const icons = {
    eve:[
      '.rrrrr.','rRRRRRr','roRRRor','rroYorr','rROYORr',
      'rRRYRRr','rRRRRRr','rYRRRYr','.rrrrr.'
    ],
    laba:[
      '..bbbbb..','.bPpYpPb.','bpORVOrPb','bWWWWWWWb',
      'bCBCBCBCb','.bCCWCCb.','..bbbbb..','..bCCCb..'
    ],
    littleNorth:[
      '...ooo...','.ooYYYoo.','.oYWYWYo.','oWYWWYWYo',
      'oWYWWYWYo','oWYYYWOYo','.oYOYYOo.','..ooooo..'
    ],
    littleSouth:[
      '....r....','.rr.R.rr.','.rRRRRRr.','..R.W.R..','rRRWYWRRr',
      '..R.W.R..','.rRRRRRr.','.rr.R.rr.','....r....'
    ],
    longtaitou:[
      '.O.....O.','.YY...YY.','..OgggO..','OgGGYGGgO',
      'gWWGGGWWg','gW#YYY#Wg','.gOoOoOg.','..LWRWL..','...LLL...'
    ],
    shangsi:[
      '...ppp...','..pPWPp..','pppPWPppp','pPWPYPWPp',
      'pPPYWYPPp','.pPPYPPp.','.pPWpWPp.','..pp.pp..'
    ],
    qixi:[
      '.vv...vv.','vVPv.vPVv','.vVPVPVv.','..vVPVv..','...vVv...',
      '....v....','..bbbbb..','.bCCBCCb.','bB.....Bb'
    ],
    zhongyuan:[
      '....O....','...OYO...','...YWY...','p..pYp..p',
      'pPpPWPpPp','.pPPWPPp.','..pPPPp..','...ppp...'
    ],
    chongyang:[
      '...o.o...','.oOYOYOo.','.OYWWWYO.','oYWOOOWYo','.OYOWOYO.',
      'oYWOOOWYo','.OYYWYYO.','.oOYgGOo.','....gGGg.'
    ],
    hanyi:[
      '...bbb...','..bWCWb..','.bBCWBBb.','bBBCYBBBb','bBbCBYbBb',
      'bWbCBBbWb','..bCBYb..','..bCBBb..','..bWWWb..'
    ],
    xiayuan:[
      '..o......','.oY...o..','.oOYYYo..','..ooooD..',
      '.....bD..','....bCD..','...bCCD..','D.....D.D','.DDoooDD.'
    ],
    hanshi:[
      '.......D.','....DDDg.','..DD.g.G.','.Dg..G.Gg',
      'D.G.gG..g','..G.g....','.gG.G....','.g..g....'
    ],
    qingming:[
      '..ggg....','.gWGGggg.','gWGGgWGGg','gGGgWGGGg',
      'LgGgGGGgg','gLgggggLg','.gLLgLLg.','...LLL...'
    ],
    dongzhi:[
      '...ooo...','..oWYWo..','.oWYWYWo.','oWWWWWWWo',
      'oWYYWYYWo','.oWWWWWo.','..ooooo..'
    ]
  };

  function draw(key,frame,stamp,put) {
    if (!Object.hasOwn(icons,key)) return false;
    const phase=frame*Math.PI/16;
    const drift=Math.round(Math.sin(phase));
    const bob=Math.round(Math.cos(phase*2));
    const water=key==='zhongyuan' || key==='xiayuan' || key==='shangsi';
    const warm=key==='laba' || key==='dongzhi';
    const x=10+(water || key==='hanshi'?drift:0);
    const y=7+(warm?1:water?Math.round(Math.cos(phase)):bob);
    stamp(icons[key],x,y);
    if (warm) {
      for (const side of [-1,1]) {
        const lift=Math.floor((frame+(side<0?0:8))%16/4);
        const sx=x+side*2+(lift===2?side:0);
        put(sx,4-lift,'B');
        if (lift<3) put(sx+side,3-lift,'C');
      }
    } else if (water) {
      for (const side of [-1,1]) {
        const sx=x+side*(5+bob);
        put(sx,12,'B');
        put(sx+side,12,'C');
      }
      if (key==='zhongyuan') put(x+drift,y-4,'Y');
      if (key==='xiayuan') put(x-drift,y+5,'C');
      if (key==='shangsi') put(4+Math.floor(frame/4),13,'P');
    } else if (key==='longtaitou') {
      for (const side of [-1,1]) {
        put(x+side*4,y+3,'O');
        put(x+side*5,y+3+drift,'Y');
      }
    } else if (key==='hanshi' || key==='chongyang' || key==='qingming' || key==='hanyi') {
      const leaf=key==='hanyi'?'C':key==='chongyang'?'Y':'G';
      const sx=frame<16?4:16;
      const sy=3+Math.floor((frame%16)/2);
      put(sx+drift,sy,leaf);
      put(sx+drift+(frame%8<4?1:-1),sy+1,leaf==='C'?'B':leaf==='Y'?'O':'g');
    } else {
      const sx=frame<16?3:16, sy=frame<16?5:8;
      const tone=key==='qixi'?'C':'Y';
      if(frame%8===1 || frame%8===2) stamp(['.'+tone+'.',tone+'W'+tone,'.'+tone+'.'],sx,sy);
      else if(frame%8<5) put(sx,sy,tone);
      if(key==='eve' && frame%8<2) put(x,y,'W');
    }
    return true;
  }
  return {themes,draw};
})();
if (typeof window!=='undefined') window.JunimoFestivalArt=JunimoFestivalArt;
if (typeof module!=='undefined' && module.exports) module.exports=JunimoFestivalArt;
