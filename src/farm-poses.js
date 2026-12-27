'use strict';

// All poses use the standing pet's cell coordinates. The haystack adds four
// columns on each side, keeping the same center and the floor at y=14.
const JunimoFarmPoses=(()=>{
  const tick=120;
  const lengths={turnip:30,water:36,hay:32,chicks:40,flutter:38,boot:40,geode:32,sprout:28};
  const durations=Object.fromEntries(Object.entries(lengths).map(([k,n])=>[k,n*tick]));
  const poseWidth=p=>p.model==='hay' && p.frame>0 && p.frame<lengths.hay-1 ? 28 : 20;
  function animate(p,name,ms){
    p.model=name;
    p.frame=Math.floor(ms/tick);
    // Eyes travel with the head. Keep the painter's stationary eyelids off.
    p.face='farm';
    return p;
  }

  const rgba=n=>(0xff000000|((n&255)<<16)|(n&0xff00)|(n>>>16))>>>0;
  const props=Object.fromEntries(Object.entries({
    c:0x663623,C:0xac5c2d,d:0x91432c,D:0xd18843,O:0xf49a2f,Y:0xffdf56,
    W:0xfffbde,H:0xffc2a8,r:0xb52749,R:0xf84b57,p:0xfe8fab,
    g:0x27734a,G:0x89cd3a,u:0x315384,U:0x509bc2,A:0x70e0f2,
    V:0xb567ea,v:0x633289,L:0xebc1ff,a:0xa2ced1,b:0x687b95
  }).map(([k,n])=>[k,rgba(n)]));

  // Copy the current recolored torso once. Hands are jointed paths drawn
  // from each shoulder directly to the moving handle, tool or vegetable.
  function stage(source,base,width){
    const inset=(width-20)/2;
    const data=new Uint32Array(width*25);
    const palette={...props,'#':source[130],B:source[7],S:source[161],T:source[144],P:source[157]};
    function dot(x,y,c='#'){
      if(x>=1-inset && x<=18+inset && y>=-10 && y<=14)data[(y+10)*width+x+inset]=palette[c];
    }
    function tile(x,y,rows){
      rows.forEach((row,j)=>{
        for(let i=0;i<row.length;i++)if(row[i]!=='.')dot(x+i,y+j,row[i]);
      });
    }
    function line(x,y,X,Y,c){
      const n=Math.max(Math.abs(X-x),Math.abs(Y-y));
      dot(x,y,c);
      for(let i=1;i<=n;i++)dot(x+Math.round((X-x)*i/n),y+Math.round((Y-y)*i/n),c);
    }
    function path(pts,c){
      for(let i=1;i<pts.length;i++)line(...pts[i-1],...pts[i],c);
    }
    function star(x,y,big){
      if(big){line(x-1,y,x+1,y,'Y');line(x,y-1,x,y+1,'Y');}
      dot(x,y,big?'W':'Y');
    }
    function body({x=0,up=0,squat=0,look=0,eyes='open',step=0,tip=0,seat=false,side=false}={}){
      // Compress the empty forehead rows on a crouch. Never interpolate or
      // scale the outline, the two original highlights or the cheeks.
      const y=-up, head=y+squat, face=y-(seat?2:0);
      dot(x+10+tip,head,'B');dot(x+10,head+1);
      for(let j=2;j<=13;j++){
        if(j>=7-squat && j<7+(seat?2:0))continue;
        const to=(10+j+(j<7?head:face))*width+4+x+inset;
        data.set(base.subarray(j*20+4,j*20+16),to);
      }
      if(seat){
        tile(x+4,12+y,['##........##','.#........#.']);
      }else{
        if(step<0)line(x+4,13+y,x+5,13+y);else dot(x+5,14+y);
        if(step>0)line(x+14,13+y,x+15,13+y);else dot(x+14,14+y);
      }
      if(side || look || eyes!=='open'){
        tile(x+5,9+face,['BBBBBBBBBB','BBBBBBBBBB','SBBBBBBBBS']);
        const eyesX=side?[look<0?6:13]:[7+look,12+look];
        const row=face+(eyes==='up'?8:9);
        for(const eye of eyesX){
          const sign=eye>9?1:-1, u=x+eye;
          if(eyes==='smile')tile(u-1,row-1,['.#.','#.#']);
          else if(eyes==='shut')line(u-1,row,u,row);
          else{dot(u,row);dot(u,row+1,'T');}
          const cheek=side?-sign:sign;
          dot(u,row+2,'P');dot(u+cheek,row+2,'P');
        }
        if(eyes==='round')dot(x+9+look,10+face);
        else if(!side)dot(x+10,11+face,'S');
      }
      // Tuck the far arm forward when the left shoulder reaches the frame edge.
      if(x===-3)path([[1,7],[2,8],[2,9],[3,10]]);
    }
    return {data,dot,line,path,tile,star,body};
  }

  function turnip(s,f){
    const {body,tile,dot,line,path}=s;
    const pull=f>=5&&f<=13, pop=f>=14&&f<=17, sat=f>=18&&f<26;
    const jump=pop?[1,3,2,1][f-14]:0;
    const strain=pull&&f%3!==0;
    body({up:jump,seat:sat,squat:strain||f===4||f===26?1:0,
      tip:strain?-1:0,eyes:strain?'shut':pop?'round':sat?'smile':'open'});
    const soil=f<14||f>=27;
    if(soil)tile(6,14,['cCCDDCCc']);
    // The green crown stays between the hands as the bulb breaks free.
    const leaf=f<4?13-f:pull||f===4?10+(strain?1:0):
      pop?7-jump:sat?8:f===26?9:10+(f-27);
    tile(7,leaf,['gG.gG.','.GGGgG','..gg..']);
    if(f>=14)tile(7,leaf+3,['.rRRr.','rRWRRr','.pHHp.','..WW..','...W..']);
    if(f<=2||f>=28){
      tile(1,7,['..#','##.','#..']);tile(16,7,['#..','.##','..#']);
    }else{
      for(const side of [-1,1]){
        const pt=(dx,y)=>[side===-1?9-dx:10+dx,y];
        path([pt(5,7-jump),pt(6,9-jump),pt(4,leaf+1),pt(2,leaf+1)]);
      }
    }
    if(f>=14 && f<17){
      const t=f-14;
      for(const x of [5-t,14+t]){dot(x,12-t,'C');dot(x,14-t,'D');}
    }
  }

  function water(s,f){
    const {body,tile,line,path,dot}=s;
    const edge=Math.min(f,35-f);
    const x=-Math.min(3,edge),pour=f>=9&&f<=22;
    body({x,look:1,tip:pour?1:0,step:edge<3?-1:0,eyes:f>=25&&f<=30?'smile':'open'});
    line(3+x,7,2+x,9);
    if(edge<3){path([[15+x,7],[16+x,8],[17+x,9]]);return;}
    const y=edge===3?11:edge===4?9:pour?6:8;
    // A tilted spout ends exactly where the droplets begin.
    if(pour)tile(9,y,['.uu....','u.Ac...','uUAUu..','.UAUUuA','..uuu.U']);
    else tile(9,y,['.uu....','u..u..U','UAUUuU.','UAUUu..','uuuuu..']);
    path([[6,8],[7,9],[8,y+1],[9,y+1]]);
    if(f>=9 && f<25){
      const d=(f-9)%3;
      if(f<23)dot(15,11+d,'A');
      if(f>=10)dot(16,12+(d+1)%3,'U');
    }
    tile(14,14,['cCDDc']);
    if(f>=13){
      const top=13-Math.min(4,Math.floor((f-13)/2));
      line(16,top,16,13,'g');
      tile(14,12,['Gg.gG','.ggg.']);
      if(f>=21)tile(14,top-1,f>=24?['.pRp.','pRYRp','.pRp.']:['..R..','.pRp.']);
      if(f===25||f===27)s.star(17,6,f===27);
    }
  }

  const straw=[
    '..........DCDDDC..........',
    '........DDYYYYOOC.........',
    '.......CYWYOYYOYODC.......',
    '....O.DYWYOYYYYOYODC......',
    '.....DYYOOYYOYYOOYODC.....',
    '....DYYOOYYOOOYYOOYODC....',
    '...DYWOYYOODYYOYOODYODC...',
    '...CYOOYOODYYOOYYOODODC...',
    '..DYOODOODYYOYYOYYDDOCDC..',
    '.DYOODYOYYOODYOOOYODOODCD.',
    '.COODYOYYOODYOOYYOYODOODC.',
    'DYOYYOOYOODYOODYOOYYOODODC',
    'CYYYOODOODYYODYOOOYYDOOCDC',
    'CYYOODYYOYOOOYYODYOODOODDc',
    'COODYYOODOODOYOODOOYODDCCc',
    'CDDDOODOOCDDOODDCDDDDDCCCc',
    '.ccCCCCCCccCCCCCCccCCCCcc.'
  ];
  function hay(s,f){
    const {tile,dot,body}=s;
    const edge=Math.min(f,31-f);
    // Reveal the stack from below the feet. As the pet lands, the loose
    // straw settles a cell, then springs back around the wiggling sprout.
    const y=[15,14,12,10,8,6,4,2,0,-1,-2,-1][edge] ?? -2;
    const up=[0,0,0,0,1,4,7,8,7,6,5][edge];
    if(edge<=10){
      body({up,squat:edge===3?1:0,eyes:edge>=9?'shut':up?'smile':'open'});
      tile(1,7-up,['..#','##.','#..']);tile(16,7-up,['#..','.##','..#']);
      if(f>=21&&f<=28)tile(10,1-up,['.DO','O..']);
      if(f===29||f===30)dot(14+(f-29)*2,4+(f-29)*4,'O');
    }else{
      const d=[0,-1,-1,0,1,1,0,-1,0,0][f-11];
      tile(8,y-1,['.BBB.','BSBSB']);dot(10,y-2);dot(10+d,y-3,'B');
    }
    tile(-3,y,straw);
    // Wait for each stalk's base to clear the floor before drawing its tip.
    if(y+3<=14)dot(17,y+2,'O');
    if(y+9<=14){dot(-3,y+8,'O');dot(22,y+8,'O');}
    if((f>=9&&f<=12)||(f>=20&&f<=23)){
      const phase=f<15?f-9:f-20;
      for(const x of [4-phase,15+phase]){
        const h=[0,-2,-3,-1][phase];
        dot(x,h,'Y');dot(x,h+1,'O');
      }
    }
  }

  function chicks(s,f){
    const {body,dot,tile,path}=s;
    const edge=Math.min(f,39-f), offset=Math.min(3,edge);
    const pause=f>=20&&f<=27;
    // The second bird falls a pace behind, then hops forward as the pet
    // turns to check on it. The renderer may mirror the whole procession.
    const step=pause?0:[-1,0,1,0][f%4];
    const up=step?1:0;
    body({x:offset,step,up,side:edge>=3,look:pause?-1:1,
      tip:pause?-1:step===1?0:-1,eyes:f===23||f===24?'shut':'open'});
    const shoulder=offset+9;
    path([[shoulder,7-up],[shoulder-step,9-up],[shoulder+1-step,10-up]]);
    const bird=(x,y,phase)=>{
      tile(x,y,['.OO.','YW#O','OYY.']);
      dot(x+(phase?1:2),y+3,'D');
    };
    if(edge>=3){
      const lag=f>=15&&f<=23;
      bird(lag?6:5,11-(f%4===1&&!pause?1:0),f%4<2);
      const hop=f>=24&&f<=26?[1,2,1][f-24]:0;
      bird(1,11-hop-(f%4===3&&!pause?1:0),f%4>=2);
    }else{
      bird(1,11-(f%2),f%2);
    }
  }

  const butterfly=[
    ['V...V','LV#VL','vV#Vv','.v.v.'],
    ['.V.V.','.L#L.','.v#v.','..v..'],
    ['..V..','..L..','..#..','..v..']
  ];
  function flutter(s,f){
    const {body,tile,path}=s;
    const perch=f>=11&&f<27;
    const x=f<11?[3,4,6,7,8,10,12,13,12,11,10][f]:perch?10:
      [11,13,14,15,16,15,14,15,16,16][f-27];
    const y=f<11?[1,-1,-3,-5,-6,-7,-6,-5,-5,-4,-4][f]:
      perch?-4:[-5,-6,-7,-8,-7,-6,-5,-6,-7,-9][f-27];
    const look=x<9?-1:x>11?1:0;
    body({look,eyes:f===19||f===20?'shut':perch||y<0?'up':'open'});
    path([[4,7],[3,8],[2,8],[1,9]]);path([[15,7],[16,8],[17,8],[18,9]]);
    const wing=perch?f%6===2?1:0:[0,1,2,1][f%4];
    tile(x-2,y,butterfly[wing]);
  }

  function boot(s,f){
    const {body,path,tile,line,dot}=s;
    const edge=Math.min(f,39-f), x=-Math.min(3,edge);
    const tug=f>=17&&f<=21;
    body({x,look:1,squat:tug?1:0,eyes:tug?'shut':f>=24&&f<=32?'round':'open'});
    if(edge<3){
      path([[3+x,7],[2+x,8],[1+x,9]]);path([[15+x,7],[16+x,8],[17+x,9]]);
      return;
    }
    const pull=f>=22&&f<=34;
    const tip=f<7?[[7,1],[10,-1],[13,0],[16,1]][f-3]:
      tug?[17,4+(f%2)]:pull?[14,-2]:[17,2];
    const handle=[9,tug?11:10];
    path([[6,8],[7,10],handle]);
    line(8,12,...handle,'c');line(...handle,...tip,'C');
    dot(9,11,'Y');dot(...handle);dot(...tip,'c');
    // Cast, wait, dunk and reel. The boot is tethered to the taut line.
    tile(12,14,['UAAAUAU']);
    if(f<7){line(...tip,tip[0]+1,tip[1]+(f-2)*2,'a');return;}
    if(pull){
      const h=f<26?[12,9,6,4][f-22]:f<33?3:5+(f-33)*4;
      const cx=f<25?15:14+(f%4===1?1:0);
      line(...tip,cx,h,'a');
      tile(cx-2,h,['cccc..','cDDc..','cDCc..','cCCCc.','cDDDDc','cccccc']);
      if(f===23||f===24){dot(12,12,'A');dot(17,11,'U');}
    }else{
      line(...tip,16,13,'a');
      tile(16,tug?13:11+(f%4===2?1:0),['R','W','R']);
      if(tug)tile(13,13,['AU..A']);
    }
  }

  function geode(s,f){
    const {body,path,line,tile,dot,star}=s;
    const edge=Math.min(f,31-f), x=-Math.min(3,edge);
    const hit=f===8||f===15;
    const open=f>=16;
    body({x,squat:hit?1:0,eyes:hit?'shut':f>=20&&f<26?'smile':'open',look:1});
    if(edge<3){path([[3+x,7],[2+x,8],[1+x,9]]);path([[15+x,7],[16+x,8],[17+x,9]]);return;}
    if(open){
      tile(11,12,['.b....b.','uab..bau','buu..uub']);
      const top=f<19?11-(f-16)*2:6;
      tile(13,top,['..v..','.vLv.','vLWVv','vLVVv','vVVvv','.vvv.']);
      if(f===18||f===19){dot(12,8,'a');dot(18,7,'b');}
      if(f>=20&&f<=26)star(f%4<2?13:17,4+(f%3),f%2===0);
      path([[6,8],[7,10],[8,10],[9,9]]);
    }else{
      tile(12,10,['..bb..','.baab.','baaabu','babubu','.uuuu.']);
      if(f>=8)path([[15,10],[14,11],[15,12],[14,13]],'v');
      const phase=(f-1)%7;
      const tip=[[15,9],[14,7],[13,5],[11,3],[11,2],[12,3],[14,6]][phase];
      const grip=[9,hit?11:9];
      path([[6,8],[7,grip[1]],grip]);
      line(...grip,...tip,'C');
      dot(...grip);tile(tip[0]-2,tip[1]-1,['.uuu.','uaabu','.bbb.']);
      if(hit){star(18,8,false);dot(13,9,'W');}
    }
  }

  function sprout(s,f){
    const {body,line,path,dot,tile}=s;
    const straight=f>=11&&f<=17;
    const bend=f<5?-Math.min(2,f):f<=10?-2:f<=17?0:f===18?2:f===19?-2:f<25?-1:0;
    const reach=f>=6&&f<=15;
    const raised=f>=4&&f<=17;
    body({eyes:f===18||f===19?'shut':f>=21?'round':straight?'smile':'up',tip:Math.sign(bend)});
    if(f<26){
      line(10,1,10+Math.sign(bend),0);
      dot(10+bend,-1,'B');dot(9+bend,-1,'T');
    }
    // A single elbow swings up beside the left edge and reaches inward
    // over the crown, leaving the other arm hanging at the hip.
    if(reach){
      path([[4,7],[3,6],[3,2],[5,0],[7,-1],[8+bend,-1]]);
    }else if(raised){
      path([[4,7],[3,6],[2,4],[3,2],[4,1]]);
    }else path([[4,7],[3,8],[1,8],[1,9]]);
    tile(16,7,['#..','.##','..#']);
  }

  const painters={turnip,water,hay,chicks,flutter,boot,geode,sprout};
  function drawSpecial(source,p,base){
    if(!p.frame||p.frame===lengths[p.model]-1)return base;
    const s=stage(source,base,poseWidth(p));
    painters[p.model](s,p.frame);
    return s.data;
  }
  return {durations,animate,drawSpecial,poseWidth};
})();
if(typeof window!=='undefined')window.JunimoFarmPoses=JunimoFarmPoses;
if(typeof module!=='undefined'&&module.exports)module.exports=JunimoFarmPoses;
