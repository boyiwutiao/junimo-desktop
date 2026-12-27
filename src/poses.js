'use strict';

// Distances use the original pixel grid. Timelines contain discrete drawing
// keys and continuous offsets so a translation never creates a new bitmap.
const JunimoPoses = (() => {
  const durations = {
    nap:4800, apple:3480, treasure:3120, spin:1920, run:1800,
    pet:1450, carry:1200, land:2530, work:1700,
    yawn:2760, roll:2160, daze:3960, settle:480, sit:1800, climb:960,
    fish:5400, vine:1800
  };
  const arc = t => 4*t*(1-t);
  function vineDrop(ms,distance=27) {
    const t=Math.min(1,Math.max(0,(ms-360)/1260));
    return distance*t*t*(3-2*t);
  }
  function animate(p,name,ms) {
    const left = durations[name]-ms;
    const edge = Math.min(ms,left);
    const beat = Math.floor(ms/150);
    switch (name) {
      case 'yawn':
        if (edge < 150) break;
        p.model = 'yawn';
        p.frame = edge < 390 ? 0 : edge < 570 ? 1 : edge < 780 ? 2 : 3;
        p.sprout = p.frame < 2 ? -1 : beat%4 < 2 ? 0 : 1;
        p.face = 'closed';
        p.squat = p.frame === 0;
        if (p.frame >= 2) p.right = 'hip';
        break;
      case 'daze':
        if (edge < 150) break;
        p.model = 'daze';
        // Slow, unfocused glances with a long blink between them.
        p.frame = ms < 330 ? 0 : ms < 1440 ? 1 : ms < 1710 ? 0 :
          ms < 3090 ? 2 : ms < 3270 ? 0 : 3;
        p.face = p.frame ? 'gaze' : 'closed';
        p.sprout = p.frame === 1 ? -1 : p.frame === 2 ? 1 : 0;
        p.squat = !p.frame;
        break;
      case 'roll':
        if (edge < 120) break;
        if (edge < 300) {
          p.squat = true;
          p.face = 'closed';
          p.dx = (ms<left ? -1 : 1)*(edge-120)/180;
          break;
        }
        p.model = 'roll';
        p.frame = Math.round(8*(ms-300)/1560)%8;
        p.face = 'closed';
        p.dx = (ms-300)/780-1;
        p.lift = 0.45*arc(((ms-300)%390)/390);
        break;
      case 'settle':
        p.left = p.right = 'hip';
        if (edge < 90) {
          p.squat = true;
          p.face = 'closed';
          p.sprout = ms<left ? -1 : 0;
        } else {
          p.lift = 1.2*arc((ms-90)/(durations.settle-180));
          p.face = 'happy';
          p.sprout = ms<left ? 1 : -1;
        }
        break;
      case 'sit':
        p.model = 'sit';
        p.frame = Math.floor(ms/150);
        p.sprout = Math.round(Math.sin(ms*Math.PI*2/durations.sit));
        p.face = p.frame === 9 ? 'closed' : 'seated';
        break;
      case 'fish':
        // Keep swinging through the cast, the bite and the catch.
        animate(p,'sit',(ms+900)%durations.sit);
        if(edge<180)break;
        p.model='fish';
        p.item=Math.floor(ms/90);
        if(ms>=2880 && ms<3330)p.face='surprise';
        if(ms>=3510 && ms<4680)p.face='happy';
        break;
      case 'vine':
        p.model='vine';
        p.frame=Math.floor(ms/60);
        p.item=Math.round(vineDrop(ms));
        p.face=ms<300?'closed':ms>720 && ms<1440?'happy':'grip';
        p.sprout=ms>=360 && ms<1560?(beat%2?-1:1):0;
        break;
      case 'climb':
        p.model = 'climb';
        p.frame = Math.floor(ms/120);
        p.face = 'back';
        p.dx = -0.42*Math.sin(ms*Math.PI*2/durations.climb);
        p.sprout = Math.round(-2*p.dx);
        break;
      case 'nap':
        p.face = 'closed';
        p.squat = true;
        p.sprout = -1;
        if (edge >= 200) {
          p.model = 'nap';
          p.frame = edge < 440 ? 2 : Math.floor((ms-440)/830)%2;
        }
        break;
      case 'apple':
        // Keep the whole gesture in one model, including the approach and
        // release, so an overhead reply never swaps in the balloon arms.
        p.model = 'apple';
        p.frame = Math.min(7,Math.floor(edge/120));
        p.squat = p.frame>0 && p.frame<6;
        p.face = ms>=1080 && ms<2280 ? 'happy' : 'hug';
        p.sprout = p.squat || p.face==='happy' ? -1 : 0;
        if (p.frame===7) p.dx = 0.32*Math.sin((ms-840)*Math.PI/900);
        break;
      case 'treasure':
        if (edge < 240) { p.squat = true; p.left = p.right = 'low'; break; }
        p.model = 'treasure';
        p.frame = edge < 360 ? 2 : edge < 480 ? 1 : 0;
        p.shine = beat%6;
        p.left = p.right = 'up';
        p.face = ms > 520 && ms < 1820 ? 'happy' : 'open';
        p.lift = Math.max(0,1-Math.abs(ms-690)/300)*0.65;
        break;
      case 'spin': {
        const step = Math.floor((ms+60)/120);
        p.model = 'spin';
        p.frame = step%8;
        p.face = 'turn';
        p.sprout = step%4 < 2 ? -1 : 1;
        p.lift = 1.1*arc((ms%480)/480);
        p.left = p.right = 'out';
        break;
      }
      case 'run':
        p.model = 'run';
        p.frame = Math.floor(ms/45)%8;
        p.facing = 1;
        p.face = 'side';
        p.lift = 0.92*arc((ms%180)/180);
        break;
      case 'pet':
        p.face = 'happy';
        p.sprout = beat%2 ? -1 : 1;
        p.squat = ms < 180 || (ms>740 && ms<900);
        p.left = p.right = p.squat ? 'hip' : (beat%3 ? 'high' : 'out');
        p.lift = ms > 180 && ms < 740 ? arc((ms-180)/560) : 0;
        break;
      case 'carry': {
        const t = ms*Math.PI/600;
        p.model = 'carry';
        p.frame = Math.floor(ms/150)%8;
        p.sprout = Math.round(Math.sin(t));
        p.dx = 0.7*Math.sin(t);
        // The raster has two extra rows below the body for the dangling legs.
        p.lift = 2.5 - Math.abs(p.dx)*0.4;
        p.face = 'surprise';
        break;
      }
      case 'land':
        if (ms < 300) {
          p.lift = 4.5*(1-(ms/300)**2);
          p.left = p.right = 'high';
          p.face = 'surprise';
        } else if (ms < 380 || (ms >= 650 && ms < 730)) {
          p.squat = true;
          p.face = 'closed';
          p.left = p.right = 'low';
        } else if (ms < 650) {
          p.lift = 1.45*arc((ms-380)/270);
          p.left = p.right = 'out';
          p.face = 'happy';
        } else {
          return animate(p,'sit',ms-730);
        }
        break;
      case 'work':
        p.model = 'work';
        p.frame = Math.floor(ms/170);
        p.sprout = p.frame%3 ? 1 : 0;
        p.face = 'focus';
        p.left = 'hip';
        break;
    }
    return p;
  }

  // Small original props, using the pet's navy outline. Colors are RGBA in the
  // same memory order as ImageData. B,S,T,P and # come from the current pet.
  const color = rgb => (0xff000000 | ((rgb&255)<<16) | (rgb&0xff00) | (rgb>>>16))>>>0;
  const props = Object.fromEntries(Object.entries({
    W:0xfff9dd, Y:0xffdf55, O:0xf49030, D:0xb64b25, R:0xf44950, r:0xaa2041,
    G:0x80d249, g:0x37804b, V:0xaf76ff, v:0x6e3dc8, L:0xe6c7ff,
    C:0xa05831, c:0x673425, U:0x457999, H:0xf5a892,
    a:0x98edff, b:0x3087bd, m:0x225237, n:0xd0f466
  }).map(([k,v]) => [k,color(v)]));
  // Both hands close below the body before the fruit peeks out. Lift the
  // fruit and the grips as a single unit as the pet straightens up.
  const apple = ['..cGG.','.RrRR.','RWRRRR','RRRRRr','rRRRrr','.rrrr.'];
  const cradle = [[5,10],[6,10],[7,11]];
  const pickup = cradle.map(([x,y])=>[x,y+1]);
  const scoop = [
    null,
    {arm:[[3,8],[2,9],[2,10],[3,11]]},
    {arm:[[3,9],[3,10],[4,11],[5,11],[6,11],[7,12]]},
    {arm:pickup, y:11, fruit:['..cGG.','.RRRr.','.RRrr.','..rr..']},
    {arm:pickup, y:10, fruit:['..cGG.','.RrRR.','RWRRRr','rRRRrr','.rrrr.']},
    {arm:pickup, y:9, fruit:apple},
    {arm:pickup, y:9, fruit:apple},
    {arm:cradle, y:8, fruit:apple}
  ];
  const treasures = [
    ['...gGGg..','....g....','...#Y#...','###YWY###','#YWWYYYO#','.#YYYOO#.','.#OOYOO#.','.#O#.#O#.'],
    ['.........','..#####..','.#LWLLV#.','#LWLVVVv#','#VVVVvvv#','.#VvVvv#.','..#vvv#..','...###...'],
    ['..G.gGG..','..gGGg...','...g#g...','..#YOOD#.','..#OOOD#.','..#YOOD#.','...#OD#..','....#D#..','.....#...']
  ];
  const book = ['.##YY##.','#CWWWWC#','#CWWWWC#','#CWWWWC#','#CWWWWC#','.######.'];
  // A tucked diagonal keyframe. Keeping this on the source grid avoids
  // erasing one-pixel facial features when passing through 45 degrees.
  const diagonal = [
    '.....###......','..###STT##.B..','..#BSTBBT##...','.#BBBBBS####..',
    '#BBBBBBS##T##.','#BBBBBBBSSBT#.','#B##BBBBBBBT#.','#PT#BBBBBBBT##',
    '#PPBBBBBBBTS##','#BBBBB#BBBSS#.','.#BSSB##BBB#..','..#BBPTBBB##..',
    '...#BPPBB#....','...######.....'
  ];
  const grips = [
    [[3,5],[2,4],[2,3],[2,2],[3,2]], [[3,6],[2,5],[1,4],[2,3],[3,3]],
    [[3,6],[2,6],[1,5],[2,4],[3,4]], [[3,7],[2,7],[1,6],[2,5],[3,5]],
    [[3,7],[2,8],[1,7],[1,6],[2,6]], [[3,7],[2,8],[1,8],[1,7]],
    [[3,6],[2,7],[1,6],[1,5]], [[3,6],[2,5],[1,4],[1,3],[2,3]]
  ];
  const footholds = [
    [[5,13],[5,14],[4,14]], [[5,13],[4,13],[3,12]],
    [[4,12],[3,12],[2,11]], [[4,12],[3,13],[2,12]]
  ];

  // Pole and line pivot around the same fixed grip. Coordinates are relative
  // to the standing sprout; negative rows use the space above the pet.
  function cast(p,put,points,stamp) {
    const t=p.item;
    const catchUp=Math.max(0,Math.min(1,(t-32)/7,(55-t)/5));
    const drawBack=Math.max(0,1-Math.abs(t-6)/4);
    const bend=t>=28 && t<33?(t%2?2:1):0;
    const rise=Math.round(3*Math.max(catchUp,drawBack));
    const grip=8-rise;
    const length=Math.min(10,t*2,(60-t)*2);
    const tipY=grip-length-2+bend;
    const tipX=18-Math.round(7*Math.max(catchUp,drawBack));
    // Flexible amber bamboo shaft with a knotted tip.
    for(let i=0;i<=grip-tipY;i++) {
      const u=i/(grip-tipY);
      const x=Math.round(16+(tipX-16)*u*u*u+0.7*Math.sin(u*Math.PI));
      put(x,grip-i,i===0?'c':i%4===0?'D':'O');
    }
    put(tipX,tipY,'Y');
    const bob=13-Number(t%8<4)+Number(bend>0);
    const lineEnd=t<12?Math.round(tipY+(bob-tipY)*t/12):
      t<33?bob:Math.round(bob+(-5-bob)*catchUp);
    const lineX=t>=33?Math.min(18,tipX+1):tipX;
    for(let y=tipY+1;y<=lineEnd;y++)put(lineX,y,'U');
    if(t<33) {
      put(lineX,lineEnd-1,'R');
      put(lineX,lineEnd,'W');
      if(t>=11 && t<15 || bend>0) {
        put(17,12,'a');
        put(16,13,'b');
      }
    } else if(t<55) {
      // A bright little river fish flicks its forked tail while being lifted.
      const x=Math.min(12,lineX-1);
      const y=Math.min(10,lineEnd);
      for(let i=x+1;i<lineX;i++)put(i,y,'U');
      stamp(x,y,['..D....','.DYYD.D','D#WOOOD','.DWWD.D','..DD...']);
      if(t%4<2)put(x+5,y+2,'Y');
      else points([[x+6,y],[x+5,y+1]],'O');
      if(t>=40 && t<49) {
        put(8,-4,'Y');
        if(t%6<3)points([[7,-4],[9,-4],[8,-3],[8,-5]],'W');
      }
    }
    // Left arm braces against the ledge. Right hand encloses the pole.
    points([[16,8],[17,8]]);
    for(let y=grip;y<8;y++)put(17,y);
    put(16,grip);
    put(16,grip+1,'c');
    put(16,grip+2,'O');
    if(p.face==='surprise')points([[9,8],[10,8]]);
  }

  function slide(p,put,points) {
    const f=p.frame;
    const top=7-p.item;
    const end=Math.min(14,7+f*2);
    // The leaf pattern travels with the ledge, not with the sliding hands.
    // Rewind the tail as the pet lets go and prepares to land.
    const tail=f<27?end:end-Math.round((f-26)*(end-top+1)/3);
    for(let y=top;y<=tail;y++){
      const n=y-top;
      put(17,y,n%3===0?'m':'g');
      if(n%6===0) {
        const x=n%12?18:16;
        put(x,y,'G');
        if(y<tail)put(x,y+1,'g');
      }
    }
    if(top<=tail){
      put(17,top,'n');
      put(18,top,'g');
    }
    if(f>=27){
      points([[3,7],[2,8],[1,9],[16,7],[17,8],[18,9],[5,14],[14,14]]);
      return;
    }
    points([[16,7],[17,7],[17,8]]);
    if(f<6) {
      points([[3,7],[2,8],[2,9],[5,14],[14,14]]);
    } else {
      const swing=Math.round(Math.sin(f*Math.PI/5));
      points([[3,7],[2,6],[1,6],[1,5+swing],
        [6,14],[6+swing,14],[13,14],[13+swing,14]]);
    }
  }

  function drawSpecial(source,p,base) {
    const raised = p.model === 'treasure';
    const rows = p.model==='vine'?37:raised || p.model==='carry' || p.model==='fish'?25:15;
    const data = new Uint32Array(20*rows);
    const offset = (rows-15)*20;
    const colors = {...props, '#':source[130], B:source[7], S:source[161], T:source[144], P:source[157]};
    const put = (x,y,c='#') => { data[offset+y*20+x]=colors[c]; };
    const stamp = (x,y,pattern) => pattern.forEach((row,dy) => {
      for (let dx=0; dx<row.length; dx++) if (row[dx]!=='.') put(x+dx,y+dy,row[dx]);
    });
    const points = (coords,c) => { for (const [x,y] of coords) put(x,y,c); };
    const flip = () => {
      for (let i=0; i<data.length; i+=20) data.subarray(i,i+20).reverse();
    };
    const f = p.frame;
    if (p.model==='apple') {
      if (!f) return base;
      // Copy the torso and feet only. Stamping a second pair of arms on the
      // standing pose leaves detached pixels at the outer edges of the hug.
      for (let row=0;row<15;row++) {
        const start=row*20+4;
        data.set(base.subarray(start,start+12),start);
      }
      const {arm,fruit,y}=scoop[f];
      if (f>=2) {
        const eyes=f<7 ? 8 : 7;
        // Clear just the old eyes and blush, then round the lower edge
        // outward in the crouch to leave room for the lowered forearms.
        stamp(5,8,['BBBBBBBBBB','BBBBBBBBBB','BBBBBBBBBB','BBBBBBBBBB']);
        if (f<7) stamp(4,12,['#BBBBBBBBBB#','.##########.']);
        else stamp(6,12,['BBBBBBBB']);
        for (const x of [7,12]) {
          put(x,eyes);
          if (p.face==='happy') {put(x-1,eyes+1);put(x+1,eyes+1);}
          else put(x,eyes+1,'T');
          put(x<10?6:13,eyes+2,'P');
          put(x<10?5:14,eyes+2,'P');
        }
        if (fruit) stamp(7,y,fruit);
      }
      for (const [x,y] of arm) {put(x,y);put(19-x,y);}
      // Relax the grip again before putting the apple down.
      if (p.face==='happy') points([[8,11],[11,11]]);
      return data;
    }
    if (['sit','climb','vine','fish'].includes(p.model)) {
      // Copy only the torso. Resting arms and feet would leave ghost pixels.
      const sitting = p.model === 'sit' || p.model === 'fish';
      for (let row=0;row<14;row++) {
        if (sitting && (row===7 || row===8)) continue;
        const start = row*20+4;
        data.set(base.subarray(start,start+12),offset+start-(sitting && row>8 ? 40 : 0));
      }
      if (sitting) {
        // The seat stays on row 11, while the feet swing below the edge.
        points([[3,8],[2,9],[2,10],[1,11]]);
        if(p.model==='fish')cast(p,put,points,stamp);
        else points([[16,8],[17,9],[17,10],[18,11]]);
        const swing = [0,1,2,2,1,0,0,-1,-2,-2,-1,0][f];
        for (const side of [-1,1]) {
          const hip = side===-1 ? 6 : 13;
          const kick = swing*side;
          const ankle = hip+Math.sign(swing);
          points([[hip,12],[ankle,13],[hip+swing,kick===2 ? 13 : 14]]);
        }
      } else if(p.model==='vine'){
        slide(p,put,points);
      } else {
        // Back view. Each pull raises the opposite knee.
        stamp(5,9,['BBBBBBBBBB','BBBBBBBBBB','SBBBBBBBBS']);
        for (const side of [0,1]) {
          const phase = (f+side*4)%8;
          const leg = footholds[phase < 4 ? 0 : phase-4];
          for (const [x,y] of [...grips[phase],...leg]) put(side ? 19-x : x,y);
        }
      }
      return data;
    }
    if (p.model === 'roll') {
      if (f%2) stamp(3,1,diagonal);
      else {
        // Fold the limbs in, keeping the original face, highlights and cheeks.
        for (let y=0;y<14;y++) data.set(base.subarray(y*20+4,y*20+16),(y+1)*20+4);
        points([[3,7],[3,8],[16,7],[16,8],[5,14],[14,14]]);
      }
      // Rotate by whole quarter turns, preserving the exact palette and alpha.
      for (let turn=0;turn<Math.floor(f/2);turn++) {
        const prev = data.slice();
        for (let y=0;y<14;y++) for (let x=0;x<14;x++) {
          data[(y+1)*20+3+x]=prev[(14-x)*20+3+y];
        }
      }
      return data;
    }
    if (p.model === 'nap') {
      // The lower half stays planted while the back rises and falls.
      const y = f===2 ? 2 : 4+f;
      stamp(2,y,[
        '....BB..........','......#.........','....########....',
        '..##TTTB#TTT##..','.#TBBSSSSSBBBT#.','#TBBBBBBBBBBBBT#'
      ]);
      for (let row=y+6; row<11; row++) stamp(2,row,['#SBBBBBBBBBBBBS#']);
      stamp(2,11,['#SBBBBBBBBBBBBS#','#SB###BBBB###BS#',
        '.#BPPBBSBBBPPB#.','..############..']);
      points([[1,13],[2,13],[2,14],[3,14],[4,13],[18,13],[17,13],[17,14],[16,14],[15,13]]);
      return data;
    }
    // The same profile is used for the side views of a turn and a sprint.
    if (p.model === 'spin' || p.model === 'run') {
      const running = p.model === 'run';
      const view = running ? 2 : Math.min(f,8-f);
      if (!view) return base;
      const side = view===2;
      const back = view>=3;
      const lean = running ? 1 : 0;
      stamp(4+lean,0,[
        '....B.......','.....#......','...######...',
        '..#TTB#TT#..','.#TBS##SBT#.','#STBSSSSBTS#',
        '#SBBBBBBBBS#','#BBBBBBBBBB#','#BBBBBBBBBB#','#BBBBBBBBBB#',
        '#BBBBBBBBBB#','#SBBBBBBBBS#','.#SBBBBBBS#.','..########..'
      ]);
      if (side) {
        stamp(12+lean,9,['.#.','.T.','PP.']);
        put(12+lean,11,'P');
        points([[8+lean,7],[7+lean,8],[7+lean,9],[8+lean,10]]);
      } else if (!back) {
        stamp(9,9,['#....#','T....T','P.S.PP']);
        points([[4,6],[3,5],[2,5],[1,4],[15,6],[16,5]]);
      } else {
        stamp(6,5,['TBBSSSBT','TBBBBBBT']);
        stamp(7,11,['SSBBBSS','.SSSSS.']);
        points([[4,6],[3,5],[2,5],[1,4]]);
        if (view===4) points([[15,6],[16,5],[17,5],[18,4]]);
      }
      if (running) {
        const step = f%4;
        const legs = [
          [[7,14],[13,14]], [[6,13],[5,13],[14,14],[15,13]],
          [[6,13],[5,12],[4,12],[14,13],[15,13],[16,12]],
          [[7,14],[6,13],[14,14]]
        ];
        points(legs[step]);
        if (f<4) points([[7,9],[6,9],[5,8],[4,8]]);
        else points([[8,10],[9,11],[10,11],[11,10]]);
        points([[16,8],[17,7],[18,7]]);
        if (step===1 || step===2) points([[1,6],[2,6],[3,6],[2,10],[3,10]],'S');
        if (p.facing < 0) flip();
      } else {
        points(side ? [[8,14],[11,14]] : [[6,14],[13,14]]);
        if (f>4) flip();
      }
      return data;
    }

    data.set(base,offset - (p.model==='carry' ? 40 : 0));
    if (p.model === 'yawn') {
      if (f) points([[9,10],[10,10]]);
      if (f>=2) {
        points([[9,9],[10,9],[9,11],[10,11]]);
        put(11,9,'B');
        points([[6,8],[13,8],[13,9]]);
      }
      if (f===3) {
        points([[8,10],[11,10]]);
        points([[9,11],[10,11]],'P');
      }
    } else if (p.model === 'daze') {
      if (f) {
        const glance = f===1 ? -1 : f===2 ? 1 : 0;
        for (const x of [7,12]) {
          put(x,9,'B');
          put(x,10,'B');
          put(x+glance,8);
          put(x+glance,9,'T');
        }
        put(9,11,'S');
      }
    } else if (p.model === 'carry') {
      data.fill(0,offset+12*20);
      const swing = [0,1,2,1,0,-1,-2,-1][f];
      points([[6,12],[6+Math.sign(swing),13],[6+swing,14],
        [13,12],[13+Math.sign(swing),13],[13+swing,14]]);
      // Both arms are already in the raised base. Add just the surprised
      // mouth here so the leg swing cannot extend the hands below the body.
      points([[9,9],[10,9]]);
    } else if (raised) {
      const y=-9+2*f;
      for (let j=y+6; j<=1; j++) points([[2,j],[17,j]]);
      points([[3,y+5],[4,y+5],[5,y+5],[14,y+5],[15,y+5],[16,y+5]]);
      stamp(6,y,treasures[p.item || 0]);
      if (!f && p.shine!==5) {
        const x=p.shine<3 ? 3 : 16;
        put(x,-7,'Y');
        if (p.shine===1 || p.shine===4) points([[x,-8],[x,-6],[x-1,-7],[x+1,-7]],'W');
      }
    } else if (p.model === 'work') {
      // Clipboard, check marks and a moving pencil. Keep the animation clock
      // continuous when the status switches between typing and thinking.
      for (const x of [7,12]) {
        put(x,7);
        put(x,8,'T');
        put(x,9,'B');
        put(x<10 ? 6 : 13,9,'P');
        put(x<10 ? 6 : 13,11,'B');
      }
      stamp(7,9,book);
      points([[5,11],[6,12],[7,12]]);
      const row = f<5 ? 10 : 12;
      const col = 9+Math.min(f%5,3);
      for (let x=9;x<=col;x++) put(x,row,'U');
      if (row===12) stamp(9,10,['UUUU']);
      put(col,row);
      for (let i=1;i<=4;i++) put(col+i,row-i,i===4 ? 'R' : 'O');
      put(col+2,row-3,'Y');
      points([[16,10],[16,11],[15,11],[col+2,row-2]]);
    }
    return data;
  }
  return { durations, animate, drawSpecial, vineDrop };
})();
if (typeof window !== 'undefined') window.JunimoPoses = JunimoPoses;
if (typeof module !== 'undefined' && module.exports) module.exports = JunimoPoses;
