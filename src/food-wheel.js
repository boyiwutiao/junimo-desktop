'use strict';

// Small, opaque art cells for the wheel, native-resolution type for the names.
// Zero radians places the centre of the first field under the fixed pointer.
window.FoodWheel=(()=>{
  const side=121, cx=60, cy=61, tau=Math.PI*2;
  const surface=new OffscreenCanvas(side,side);
  const paint=surface.getContext('2d');
  const frame=paint.createImageData(side,side);
  const pixels=new Uint32Array(frame.data.buffer);
  // ImageData stores RGBA bytes. Electron on Windows uses little-endian words.
  const rgb=hex=>(0xff000000|((hex&255)<<16)|(hex&0xff00)|(hex>>>16))>>>0;
  const ink=rgb(0x532834), dark=rgb(0x843b29), shade=rgb(0xab4e28);
  const wood=rgb(0xd67134), light=rgb(0xf4a24a), gold=rgb(0xffd96b), ivory=rgb(0xfff1ad);
  const inks={
    '#':ink,'+':dark,'-':shade,'o':wood,'a':light,'g':gold,'*':ivory,'w':rgb(0xfffce1),
    'r':rgb(0xb62a3d),'R':rgb(0xed4741),'p':rgb(0xff8d57),
    'L':rgb(0xe2ee65),'l':rgb(0x92d545),'v':rgb(0x50a952),'V':rgb(0x237259)
  };
  function stamp(left,top,rows,flip=false){
    rows.forEach((row,y)=>{
      for(let x=0;x<row.length;x++){
        const color=inks[row[x]];
        if(color)pixels[(top+y)*side+left+(flip?row.length-1-x:x)]=color;
      }
    });
  }
  const sprig=[
    '.........###.......',
    '........#Ll#.......',
    '..####..#Ll#.......',
    '..#*Ll###lv#...###.',
    '..#Llvl##lv#..#Ll#.',
    '...#llvv#vV###Ll#..',
    '...#vvlv#vV#Lllv#..',
    '....##vV#V#llvv#...',
    '.#######V##vvV#....',
    '.#*LLllv##VV##.....',
    '..#lllvvV###.......',
    '...##vvV###........',
    '.....###...........'
  ];
  stamp(11,11,sprig);
  stamp(91,11,sprig,true);

  // The turned rim has a dark lower edge, eight panel joints and short
  // curved wood-grain marks. The centre is a recessed enamel star medallion.
  const face=[];
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const dx=x-cx, dy=y-cy, r=Math.hypot(dx,dy);
    const a=Math.atan2(dx,-dy)/tau+1;
    const seam=Math.abs((a*8)%1-0.5)*40;
    const bright=dx+dy < 0;
    let tone;
    if(r>55.7){
      const lower=Math.hypot(dx,dy-3);
      if(lower>55.7)continue;
      tone=lower>54.3?ink:seam<1?dark:bright?shade:dark;
    }else if(r>54.4)tone=ink;
    else if(r>53.2)tone=bright?ivory:light;
    else if(r>48.5){
      const grain=r+0.45*Math.sin(a*24*tau);
      tone=bright?light:wood;
      if(grain>50.6 && grain<51.6 && seam>5 && seam<14)tone=bright?wood:shade;
      if(grain>52.1 && seam>10 && seam<17)tone=bright?gold:light;
      if(r<49.6)tone=bright?wood:shade;
      if(seam<0.8)tone=dark;
    }else if(r>47.5)tone=dark;
    else if(r>46.4)tone=bright?gold:ivory;
    else if(r>45.3)tone=ink;
    else if(r>11.3){
      pixels[y*side+x]=0;
      face.push({at:y*side+x,r,a});
      continue;
    }else if(r>10)tone=ink;
    else if(r>8)tone=bright?(r>9?ivory:gold):(r>9?wood:light);
    else tone=r>7?dark:rgb(0x25614d);
    pixels[y*side+x]=tone;
  }
  const stud=['.###.','#w*g#','#*ga#','#ga+#','.###.'];
  for(let i=0;i<8;i++){
    const a=(i+0.5)*tau/8;
    stamp(cx-2+Math.round(51*Math.sin(a)),cy-2-Math.round(51*Math.cos(a)),stud);
  }
  stamp(cx-6,cy-6,[
    '......+......',
    '.....+*+.....',
    '.....+*+.....',
    '....+*wg+....',
    '++++*wwgg++++',
    '.+**wwgggga+.',
    '..+*ggggga+..',
    '...+gggga+...',
    '...+ggaaa+...',
    '...+ga+ga+...',
    '..+ga+.+aa+..',
    '..+++...+++..'
  ]);
  // A red-lacquered pointer pinned to a brass hinge.
  stamp(cx-8,1,[
    '.....#######.....',
    '...##*******##...',
    '..#**gggggggga#..',
    '.#*gg+#####oaga#.',
    '.#*g+#pRRrr#oaa#.',
    '#*g+#pR###Rr#oa+#',
    '#*g#pR#waa#r#oa+#',
    '#*g#pR#gg+#r#oa+#',
    '#ga#pR#gg+#r#oa+#',
    '.#a#pRR###rr#o+#.',
    '.#o#ppRRRRrr#o+#.',
    '..#a#pRRRRr#o+#..',
    '...##pRRRRr###...',
    '....#pRRRrr#.....',
    '.....#pRRr#......',
    '.....#pRRr#......',
    '......#pR#.......',
    '.......#r#.......',
    '........#........'
  ]);
  const dial=face.filter(p=>!pixels[p.at]);
  const base=pixels.slice();
  const colors=[
    [0x25634c,0x4bae68,0x80d580,0x9ee585,0xcafa91],
    [0xa44e2a,0xeb8734,0xffb757,0xffcd72,0xffe49a],
    [0x98703b,0xe3b449,0xffdc79,0xffe797,0xffefb3],
    [0xce7229,0xffc435,0xffec8c,0xfff4b4,0xfffce6],
    [0x9b7755,0xd4b999,0xedd9b8,0xf4e4c8,0xffefda]
  ].map(ramp=>ramp.map(rgb));
  const palette=(i,n,winner)=>!n?4:i===winner?3:n%2 && i===n-1 && n>1?2:i%2;
  const twinkle=['..a..','..g..','agwga','..g..','..a..'];
  function fields(n,angle,winner){
    pixels.set(base);
    const count=n||1;
    const offset=0.5-count*((angle%tau)/tau);
    for(const {at,r,a} of dial){
      const sector=a*count+offset+count;
      const index=Math.floor(sector)%count;
      const d=(sector%1-0.5)*tau*r/count;
      const edge=count===1?Infinity:Math.PI*r/count-Math.abs(d);
      const color=colors[palette(index,n,winner)];
      // Dark seam, a single cut edge and inset rings, all in whole cells.
      let tone=2;
      if(edge<0.55 || r>44.2)tone=0;
      else if(edge<1.6)tone=d<0?4:1;
      else if(r>42.8 || r<13)tone=1;
      else if(r>40.8 || r<14.3)tone=3;
      if(index===winner && (edge<1.6 || r>43))tone=4;
      pixels[at]=color[tone];
    }
    if(winner>=0 && winner<n){
      for(const [x,y] of [[3,32],[113,32],[12,101],[104,101]])stamp(x,y,twinkle);
    }
    paint.putImageData(frame,0,0);
  }

  const segmenter=new Intl.Segmenter('zh',{granularity:'grapheme'});
  function labels(g,items,angle,winner,scale){
    const n=items.length;
    const distance=n>12?33:n>=8?31:30;
    const available=2*(Math.min(43-distance,distance*Math.sin(Math.PI/Math.max(2,n)))-1);
    // The inscribed circle keeps each upright label in its own slice through
    // the entire spin. Truncate on grapheme boundaries, never inside an emoji.
    const units=n>12?Math.min(6.5,available/1.45):Math.min(6.3,available/3.2);
    const font=Math.max(1,Math.round(scale*units));
    g.font='700 '+font+'px "Microsoft YaHei UI","Microsoft YaHei",sans-serif';
    g.textAlign='center';
    g.textBaseline='middle';
    for(let i=0;i<n;i++){
      const text=n>12?String(i+1):String(items[i]);
      const limit=scale*available;
      let lines=[text];
      if(n<=12 && g.measureText(text).width>limit+1){
        const parts=Array.from(segmenter.segment(text),g=>g.segment);
        if(parts.length===4){
          lines=[parts.slice(0,2).join(''),parts.slice(2).join('')];
        }else{
          let prefix='';
          for(const segment of parts){
            if(g.measureText(prefix+segment+'…').width>limit)break;
            prefix+=segment;
          }
          lines=[prefix+'…'];
        }
      }
      const a=angle+i*tau/n;
      const x=Math.round((cx+0.5+distance*Math.sin(a))*scale);
      const y=Math.round((cy+0.5-distance*Math.cos(a))*scale);
      const green=palette(i,n,winner)===0;
      const spacing=Math.round(font*1.13);
      for(let line=0;line<lines.length;line++){
        const baseline=y+Math.round((line-(lines.length-1)/2)*spacing);
        g.fillStyle=green?'#c4f7a7':'#fff1ac';
        g.fillText(lines[line],x,baseline+Math.max(1,Math.round(font/13)),limit);
        g.fillStyle=green?'#153d2f':'#552820';
        g.fillText(lines[line],x,baseline,limit);
      }
    }
  }
  function draw(canvas,items,angle=0,winner=-1){
    const width=Math.round(canvas.clientWidth*(window.devicePixelRatio||1));
    if(!width)return;
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==width)canvas.height=width;
    const g=canvas.getContext('2d');
    g.imageSmoothingEnabled=false;
    fields(items.length,angle,winner);
    g.clearRect(0,0,width,width);
    g.drawImage(surface,0,0,width,width);
    labels(g,items,angle,winner,width/side);
  }
  return Object.freeze({draw});
})();
