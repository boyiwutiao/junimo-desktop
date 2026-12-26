'use strict';

// In calendar-year order, beginning with 小寒. Each pattern uses the shared
// calendar palette, with a transparent dot for empty cells.
const JunimoTermArt = (() => {
  const terms = [
    ['小寒','snow',[
      '...pp....','.ppPPp.p.','pPPWRppPp','pPRYRPpp.','.pRPPpD..',
      '..pppDDgG','Gg..DDggL','LgDDD....','.DD......'
    ]],
    ['大寒','ice',[
      '.bbbbbbb.','bWWWCWWCb','bCCCCCCBb','.bCBbBCb.','.bWB.bCb.',
      '.bCB.bB..','..Bb..b..','..Bb.....','..b......'
    ]],
    ['立春','sunlit',[
      '.....LLL.','....LGGGL','.LL.LGggL','LGGLggLL.','LggGgL...',
      '.LLLg....','...ogoo..','..oYOOoo.','.DDDDDDD.'
    ]],
    ['雨水','rain',[
      '...bbb...','..bWWCb..','.bWWWWBb.','bWWWWCWCB','bCCCBBBBb','.bbbbbbb.','..B...B..'
    ]],
    ['惊蛰','thunder',[
      '...###...','..#CCB#..','.#BBBb##.','#BCBbbBb#','#bbbvvvb#','.#######.','...vvv...'
    ]],
    ['春分','swallow',[
      '##.......','.##.....#','.#b#..###','..#b##b#.','..#Wb##..',
      '.#rWW#...','O###bb#..','....#.##.','.....#..#'
    ]],
    ['清明','kite',[
      '....o....','...oYo...','..oRYBo..','.oRRYBBo.',
      'oYYYWWYYo','.oBBYRRo.','..oBYRo..','...oYo...','....o....'
    ]],
    ['谷雨','tea',[
      '....L....','...LGL...','...LWGLL.','LL.gGgGGL','LGGLggWgL',
      'LgWggGgL.','.LgggLL..','..LLg....','....L....'
    ]],
    ['立夏','sway',[
      '....Dggg.','...D.DgGG','..D...DLL','..D..rrr.','.rrr.rPRr',
      'rPPRrrRRr','rRRRr.rr.','rRRrr....','.rrr.....'
    ]],
    ['小满','breeze',[
      '....L....','...gGg...','.g.gYg.g.','.gGgGgGg.','..gYgYg..',
      'G.gGgGg.G','gG.ggL.Gg','.gG.g.Gg.','..gGgGg..','....L....'
    ]],
    ['芒种','harvest',[
      '.......Y.','....Y.YOo','..Y.OoYOo','..OoYOoo.','Y.YOoYYYo',
      'OoYOooOO.','.Oo.YYo..','..oOOo...','.o.......','o........'
    ]],
    ['夏至','sun',[
      '....O....','.O..Y..O.','...ooo...','..oYWYo..','OYoWYYoYO',
      '..oYYOo..','...ooo...','.O..Y..O.','....O....'
    ]],
    ['小暑','fan',[
      '...rrr...','.rrYPYrr.','rRYWOWYRr','rRYOWOYRr',
      '.rYOWOYr.','..rYOYr..','...rOr...','....D....','....r....'
    ]],
    ['大暑','glint',[
      '....r....','...rRr...','..rP#Rr..','.rRRRRRr.',
      'rR#RRR#Rr','LWRRRRRWL','LgWWWWWgL','.LgGgGgL.','..LLLLL..'
    ]],
    ['立秋','sway',[
      '....D....','..gGDgg..','.oLgGgLo.','oYWOOOORo','oWOOOOORo',
      'oOOOOORRo','.oOORRRo.','..ooooo..'
    ]],
    ['处暑','pond',[
      '....p....','.p.pWp.p.','.PpWPWpP.','..pPPPp..',
      'pPPpYpPPp','.pppYppp.','LGgggggGL','.LLL.LLL.'
    ]],
    ['白露','dew',[
      '....b....','...bCb...','..bCWCB..','..bWWCB..','..bCCBB..',
      'LL.bbb.LL','LgGG.GGgL','.LgGgGgL.','..LLgLL..'
    ]],
    ['秋分','leaf',[
      '....r....','.r.rOr.r.','.OrOYOro.','rOOROOROr','.rORYRRr.',
      '..rRYRr..','.rRrDroR.','....D....','...D.....'
    ]],
    ['寒露','glint',[
      '..o.o.o..','..YOYOY..','oYOYWOYYo','.OYoooYO.','oYWoOoWYo',
      '.OYoooYO.','oYOYYYOYo','.gYOYOYg.','..ggLgg..'
    ]],
    ['霜降','ice',[
      '....CWWC.','...WPRRB.','..WRROYB.','.WRROYYr.',
      '.CRRYOr..','.rRYRRr..','..rRrr...','.D.......','D........'
    ]],
    ['立冬','glint',[
      '....D....','...DoD...','..DYooD..','.DoYoooD.','DoWoooooD',
      'DooooooDD','DYOYOYOOD','.DOYOYOD.','..DDDDD..'
    ]],
    ['小雪','snow',[
      '..rrr...','.rPRRr..','.rRRRrr.','.rRWRrPr','.rWWWRRr',
      '.rRWRRr.','.rrRRr..','.bWWCb..','.bbbbb..'
    ]],
    ['大雪','snow',[
      '....Rrr..','...RRRrW.','..bWWWCb.','..b#W#Cb.','..bOOCCb.',
      '.rRRRRRr.','bWW#WCrrb','bWWWWCCrb','.bC#CCCb.','..bbbbb..'
    ]],
    ['冬至','steam',[
      '..bbb....','.bWCWbb..','bWWWWWbbb','bCCCbbWCb',
      '.bbbWWWWb','oYYYbCCbO','oOOoobbOo','.ooooooo.'
    ]]
  ];
  const names=terms.map(([name])=>name);
  const folded=['.........','....#...#','...#b####','...#bb##.','..#Wb##..',
    '.#rWW#...','O###bb#..','...#b#.#.','...#....#'];

  function draw(index,frame,stamp,put){
    if(!Number.isInteger(index) || !terms[index])return false;
    const [,motion,rows]=terms[index];
    const f=frame%32;
    const wave=Math.sin(f*Math.PI/16);
    const sway=Math.round(wave);
    const bob=Math.round(Math.cos(f*Math.PI/8));
    const beat=f%8;
    let x=10, y=7+bob;
    if(motion==='swallow'){
      stamp(beat===2 || beat===3 ? folded : rows,10+Math.round(3*wave),y);
      return true;
    }
    if(motion==='kite'){
      x+=Math.round(2*wave);
      y=6+bob;
      stamp(rows,x,y);
      put(x-sway,y+5,'R');
      put(x-2*sway,y+6,'Y');
      return true;
    }
    if(motion==='rain' || motion==='thunder'){
      const rain=motion==='rain';
      stamp(rows,x+sway,5);
      if(!rain && beat>=2 && beat<7){
        stamp(['..YO.','.YO..','OYYYO','..YO.','.YO..'],x+sway,9);
      }
      for(const dx of rain ? [-3,0,3] : [-4,4]){
        const drop=(f+dx+8)%8;
        if(drop<5){
          put(x+dx+sway,8+drop,'C');
          put(x+dx+sway,9+drop,'b');
        }
      }
      return true;
    }
    if(motion==='sun'){
      stamp(rows,x,7);
      for(const side of [-1,1]){
        put(x+side*(5+sway),7,'Y');
        put(x,7+side*(5-sway),'Y');
      }
      return true;
    }
    if(motion==='steam'){
      stamp(rows,x,9);
      for(const side of [-1,1]){
        const dx=side*sway;
        put(x+side*2,4,'b');
        put(x+side*2+dx,3,'C');
        put(x+side*2+dx,2,'W');
      }
      return true;
    }
    if(motion==='pond'){
      stamp(rows,x+sway,6+bob);
      const spread=f%4;
      for(const side of [-1,1]){
        put(x+side*(4+spread),12,'B');
        put(x+side*(3+spread),12,'C');
      }
      return true;
    }
    if(motion==='sway' || motion==='leaf') x+=sway;
    if(motion==='breeze' || motion==='harvest' || motion==='tea' || motion==='fan'){
      // Bend stems and the top of the fan, keeping the lowest point fixed.
      const shift=motion==='fan'?bob:sway;
      rows.forEach((row,j)=>{
        const lean=Math.round(shift*(1-j/(rows.length-1)));
        stamp([row],10+lean,3+j);
      });
      if(motion!=='tea')return true;
    }else stamp(rows,x,y);
    if(motion==='snow' || motion==='leaf' || motion==='tea'){
      for(const side of [-1,1]){
        const fall=(Math.floor(f/2)+(side<0?0:8))%16;
        if(fall>10)continue;
        const px=10+side*6+sway;
        const py=2+fall;
        const tone=motion==='leaf'?'O':motion==='snow'?'W':'C';
        put(px,py,tone);
        put(px+(motion==='tea'?0:side),py+1,motion==='leaf'?'r':'B');
      }
    }else if(motion!=='sway'){
      const cold=motion==='ice' || motion==='dew';
      const px=f<16?3:16, py=f<16?4:9;
      if(beat<4)put(px,py,cold?'C':'Y');
      if(beat===1 || beat===2)stamp(cold?['.C.','BWB','.C.']:['.Y.','OWO','.Y.'],px,py);
    }
    return true;
  }
  return {names,draw};
})();
if (typeof window!=='undefined') window.JunimoTermArt=JunimoTermArt;
if (typeof module!=='undefined' && module.exports) module.exports=JunimoTermArt;
