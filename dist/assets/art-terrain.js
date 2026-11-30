'use strict';

const terrainArt = (() => {
  const {rng,bucket,getSprite,drawSprite,makePattern,polygon,ellipse,gradient} = atlasArt;
  const palette = {
    water:['#377d9d','#4a94b1','#398bb0'],
    marsh:['#63896d','#78956f','#548780'],
    fields:['#91aa58','#acb765','#b8ba64'],
    broadleaf:['#597f49','#68904f','#527748'],
    pine:['#45694a','#52754d','#608151'],
    grass:['#889b56','#9aa864','#7e9553'],
    dry:['#ada16c','#b9aa76','#a29b64'],
    sand:['#c4ab75','#d1b880','#b99c69'],
    rock:['#a9a089','#b3a990','#9b957e'],
    snow:['#c4c5b4','#d6d7c8','#cdd0c4'],
    town:['#8b957a','#9aa083','#858d77'],
    unknown:['#626d63'],
  };
  const textures = {
    water:'water',marsh:'water',fields:'fields',broadleaf:'canopy',pine:'canopy',
    grass:'grain',dry:'grain',sand:'sand',rock:'grain',snow:'grain',town:'grain',
  };
  const paths = new Map();
  const mountainNeighbors=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
  // Schematic axes in atlas projection units, following the terrain labels and range fronts.
  const mountainAxes=[
    [113,253,294,224], // 天山
    [157,328,373,372], // 昆仑山
    [136,443,357,502], // 喜马拉雅山
    [428,397,448,528]  // 横断山
  ];
  let current;
  let overview;

  function classify(cell,x,y) {
    const [,,height,samples,forest,crops,built,water,coverSamples,mask]=cell;
    if (coverSamples && (mask&8) && water>=49) return 'water';
    if (coverSamples && (mask&8) && water>=20 && (height??0)<350) return 'marsh';
    if (samples && height>=4000) return 'snow';
    if (coverSamples && (mask&4) && built>=28) return 'town';
    if (coverSamples && (mask&1) && forest>=38) return (height??0)>1500 || y<220 ? 'pine' : 'broadleaf';
    if (coverSamples && (mask&2) && crops>=24) return 'fields';
    if (samples && height>=2400) return 'rock';
    if (!coverSamples) return 'unknown';
    // The western interior is rendered drier only where the observed cover is sparse.
    if (x<567 && y<418 && (forest??0)<12 && (crops??0)<12) return 'sand';
    if ((forest??0)<18 && (crops??0)<14 && (height??0)>700) return 'dry';
    return 'grass';
  }

  function paintTexture(g,kind,size) {
    const rand=rng(29,43,kind.length);
    if (kind==='fields') {
      const columns=[0,32,76,124,160,192];
      const rows=[0,30,69,107,152,192];
      const colors=['#e0ca7299','#6f984f9e','#a5bd648f','#ceb266a8','#7aa44eaa','#b18c508a','#cfce80a8'];
      for (let j=0;j<rows.length-1;j++) {
        for (let i=0;i<columns.length-1;i++) {
          const x=columns[i],y=rows[j],w=columns[i+1]-x,h=rows[j+1]-y;
          g.fillStyle=colors[Math.floor(rand()*colors.length)];
          g.fillRect(x+.6,y+.6,w-1.2,h-1.2);
          const horizontal=rand()<.5;
          g.fillStyle='#364a2729';
          for (let k=3;k<(horizontal?h:w)-1;k+=3) {
            if (horizontal) g.fillRect(x+1,y+k,w-2,.7);
            else g.fillRect(x+k,y+1,.7,h-2);
          }
          g.fillStyle=rand()<.27?'#496942bc':'#ecd88e87';
          g.fillRect(x+.75,y+.6,w-1.5,1.05);
        }
      }
      return;
    }
    const count=kind==='water'?78:360;
    for (let i=0;i<count;i++) {
      const x=rand()*size, y=rand()*size;
      const light=rand()>.5;
      if (kind==='canopy' || kind==='grain') {
        const radius=kind==='canopy'?1+rand()*3:.35+rand()*1.2;
        const color=light?'#f9edb431':'#233a2729';
        for (const dx of (x<radius?[0,size]:x>size-radius?[0,-size]:[0])) {
          for (const dy of (y<radius?[0,size]:y>size-radius?[0,-size]:[0])) {
            ellipse(g,color,x+dx,y+dy,radius,radius*.58);
          }
        }
      } else {
        const length=(kind==='water'?4:1.8)+rand()*(kind==='water'?8:4);
        g.strokeStyle=kind==='water'?'#b7e9f052':light?'#f4dda94d':'#8e704b25';
        g.lineWidth=kind==='water'?.7:.85;
        for (const dx of (x>size-length?[0,-size]:[0])) {
          g.beginPath();
          g.moveTo(x+dx,y);
          g.quadraticCurveTo(x+dx+length*.56,y-1.5,x+dx+length,y-.15);
          g.stroke();
        }
      }
    }
  }

  function tree(g,x,y,s,pine=false) {
    ellipse(g,'#24322445',x+s*.18,y+s*.03,s*.46,s*.13);
    g.fillStyle='#5b4630';
    g.fillRect(x-s*.065,y-s*.34,s*.13,s*.36);
    if (pine) {
      for (let i=0;i<3;i++) {
        const tip=y-s*(.69+i*.23), w=s*(.32-i*.055);
        polygon(g,'#244f40',[x,tip],[x+w,tip+s*.53],[x,tip+s*.57],[x-w,tip+s*.5]);
        polygon(g,'#628b53',[x,tip],[x,tip+s*.56],[x-w,tip+s*.5]);
      }
    } else {
      const leaf=gradient(g,y-s*.94,y-s*.18,'#a5b969','#668b46','#365737');
      ellipse(g,'#345939',x,y-s*.53,s*.45,s*.34);
      ellipse(g,leaf,x-s*.09,y-s*.65,s*.32,s*.28);
      ellipse(g,leaf,x+s*.14,y-s*.53,s*.29,s*.25);
      ellipse(g,'#c2cc7d65',x-s*.17,y-s*.75,s*.15,s*.075);
    }
  }

  function mountain(g,rand,snow,kind) {
    const tones=kind==='sand'||kind==='dry'
      ? ['#c4a478','#a48258','#735e49','#e0c494']
      : ['#9c9a87','#797c70','#535b59','#c3bc9d'];
    ellipse(g,'#30332643',.10,.28,.71,.22);
    for (const [x,y,w,h] of [[-.39,.24,.36,.54],[.33,.28,.42,.70],[-.09,.32,.55,.99],[.43,.40,.30,.43]]) {
      const peak=x-w*.19+rand()*.10, crest=y-h;
      polygon(g,tones[1],[x-w,y],[peak,crest],[x+w,y-.02],[x+w*.56,y+.13],[x-w*.57,y+.1]);
      polygon(g,tones[0],[x-w,y],[peak,crest],[x-w*.05,y-h*.26],[x-w*.47,y+.04]);
      polygon(g,tones[2],[peak,crest],[x+w*.15,y-h*.48],[x+w,y-.02],[x+w*.56,y+.13],[x-w*.05,y-h*.26]);
      polygon(g,tones[3],[peak,crest],[x-w*.05,y-h*.26],[x-w*.24,y-h*.35]);
      if (snow>0) {
        const edge=y-h*(snow===2?.52:.72);
        polygon(g,'#eee9d7',[peak,crest],[peak-w*.30,edge],[peak+w*.03,edge-.04],[peak+w*.19,edge+.04]);
        polygon(g,'#b3c6cb',[peak,crest],[peak+w*.42,edge-.03],[peak+w*.19,edge+.04]);
      }
    }
  }

  function hill(g,kind) {
    const dry=kind==='sand'||kind==='dry'||kind==='rock';
    const shade=gradient(g,-.45,.39,dry?'#dccc9b':'#b1bc71',dry?'#b19c70':'#82954e',dry?'#857453':'#617544');
    for (const [x,y,w,h] of [[.09,.18,.64,.58],[-.34,.27,.39,.44],[.45,.35,.35,.38]]) {
      g.beginPath();
      g.moveTo(x-w,y);
      g.bezierCurveTo(x-w*.57,y-h*.08,x-w*.53,y-h,x-w*.08,y-h);
      g.bezierCurveTo(x+w*.32,y-h,x+w*.4,y-h*.19,x+w,y);
      g.quadraticCurveTo(x,y+h*.46,x-w,y);
      g.fillStyle=shade;
      g.fill();
    }
  }

  function farm(g,rand) {
    ellipse(g,'#35402650',.10,.19,.70,.17);
    polygon(g,'#d2b990',[-.66,.18],[-.49,.27],[.53,.24],[.73,.10],[.51,-.12],[-.35,-.13]);
    g.fillStyle='#a95337';
    g.fillRect(-.31,-.29,.51,.48);
    polygon(g,'#733e30',[.20,-.29],[.49,-.16],[.49,.17],[.20,.19]);
    polygon(g,'#463f37',[-.39,-.27],[-.12,-.55],[.15,-.52],[.53,-.17],[.19,-.24]);
    polygon(g,'#c87850',[-.39,-.27],[-.12,-.55],[.22,-.27]);
    g.strokeStyle='#edd8b5';
    g.lineWidth=.03;
    g.strokeRect(-.25,-.07,.21,.25);
    g.beginPath(); g.moveTo(-.25,-.07); g.lineTo(-.04,.18); g.moveTo(-.25,.18); g.lineTo(-.04,-.07); g.stroke();
    if (rand()>.2) {
      g.fillStyle='#c7c8b2';
      g.fillRect(-.57,-.40,.19,.52);
      ellipse(g,'#e0dcc8',-.475,-.40,.095,.075);
      g.fillStyle='#868e81';
      g.fillRect(-.44,-.4,.06,.53);
    }
    tree(g,.57,.26,.44);
  }

  function fieldPlots(g,rand) {
    g.rotate((rand()-.5)*1.65);
    const warm=['#dbc173','#be9958','#cfb76e','#b7a76a'];
    const cool=['#88a45b','#aabd6b','#819c55','#a2b46a'];
    const split=(rand()-.5)*.46;
    const parcels=[[-.62,-.37,split+.60,.30],[split+.018,-.37,.60-split,.30],
      [-.59,-.045,.33,.37],[-.235,-.045,.84,.37]];
    for (const [x,y,w,h] of parcels) {
      const colors=rand()<.5?warm:cool;
      g.fillStyle=colors[Math.floor(rand()*colors.length)];
      g.fillRect(x,y,w,h);
      g.strokeStyle='#46563255';
      g.lineWidth=.018;
      g.strokeRect(x,y,w,h);
      g.beginPath();
      if (rand()<.5) {
        for (let v=y+.07;v<y+h;v+=.07) { g.moveTo(x,v); g.lineTo(x+w,v); }
      } else {
        for (let u=x+.07;u<x+w;u+=.07) { g.moveTo(u,y); g.lineTo(u,y+h); }
      }
      g.stroke();
    }
  }

  function stamp(g,type,style,variant) {
    const rand=rng(variant,23,type.length);
    if (type==='peak'||type==='ridge') {
      if (type==='ridge') g.scale(1,.66);
      return mountain(g,rand,Number(style[0]),style.slice(1));
    }
    if (type==='hill') return hill(g,style);
    if (type==='farm') return farm(g,rand);
    if (type==='plots') return fieldPlots(g,rand);
    if (type==='trees') {
      const [,count]=style.split(':');
      const points=Array.from({length:Number(count)},()=>[rand()*1.32-.66,rand()*.57-.15,.35+rand()*.36]);
      for (const [x,y,s] of points.sort((a,b)=>a[1]-b[1])) tree(g,x,y,s,style.startsWith('pine'));
      return;
    }
    for (let i=0;i<3;i++) {
      const x=(i-1)*.44, y=rand()*.3, w=.2+rand()*.19;
      ellipse(g,type==='marsh'?'#478e8c':'#9e844f54',x,y,w,.07);
      if (type==='marsh') {
        polygon(g,'#566b3e',[x+.2,y+.05],[x+.10,y-.30],[x+.24,y-.09],[x+.34,y-.33],[x+.34,y+.07]);
      } else {
        g.beginPath(); g.moveTo(x-w,y); g.quadraticCurveTo(x-.06,y-.40,x+w,y-.045);
        g.quadraticCurveTo(x+.09,y-.14,x-w,y);
        g.fillStyle='#e1c997b8'; g.fill();
      }
    }
  }

  function farMountainStyle(level,q,r,x,y,height) {
    const neighbors=mountainNeighbors.map(([dq,dr])=>level.rows.get(r+dr)?.get(q+dq)?.[2]);
    const elevations=[height,...neighbors.filter(Number.isFinite)];
    const relief=Math.min(1,(Math.max(...elevations)-Math.min(...elevations))/1700);
    const ridge=mountainAxes.reduce((best,[ax,ay,bx,by])=>{
      const dx=bx-ax,dy=by-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
      const distance=Math.hypot(x-ax-t*dx,y-ay-t*dy);
      return Math.max(best,Math.max(0,1-distance/36));
    },0);
    const elevation=Math.min(1,(height-1800)/3000);
    return {relief,density:Math.min(.99,.14+.24*elevation+.43*relief+.35*ridge),ridge};
  }

  function geometry(level,west,north,east,south) {
    const [ox,oy]=hexView.data.origin;
    const spacing=level.spacing, stride=spacing*Math.sqrt(3)/2;
    const cells=[], fills=new Map(), patterns=new Map(), edges=new Path2D(), stamps=[];
    for (let r=Math.floor((north-oy)/stride)-1;r<=Math.ceil((south-oy)/stride)+1;r++) {
      const row=level.rows.get(r);
      if (!row) continue;
      for (let q=Math.floor((west-ox)/spacing-r/2)-1;q<=Math.ceil((east-ox)/spacing-r/2)+1;q++) {
        const cell=row.get(q);
        if (!cell) continue;
        const x=ox+spacing*(q+r/2), y=oy+stride*r;
        const kind=classify(cell,x,y);
        const rand=rng(q,r,level.spacingKm);
        const colors=palette[kind];
        const color=colors[Math.floor(rand()*colors.length)];
        if (!fills.has(color)) fills.set(color,new Path2D());
        hexCorners(fills.get(color),level,q,r);
        const texture=textures[kind];
        if (texture) {
          if (!patterns.has(texture)) patterns.set(texture,new Path2D());
          hexCorners(patterns.get(texture),level,q,r);
        }
        hexCorners(edges,level,q,r);
        const [,,height,samples,forest,crops,built,water,,,clipPct]=cell;
        cells.push({q,r,x,y,built,water,clipPct});
        if (clipPct<18 || kind==='water' || kind==='unknown') continue;
        const put=(type,style,dx,dy,size)=>stamps.push({type,style,x:x+spacing*dx,y:y+spacing*dy,size,variant:Math.floor(rand()*6)});
        const dx=(rand()-.5)*.27, dy=(rand()-.5)*.23;
        if (samples && height>=1800 && (water??0)<25) {
          const snow=height>=4500?2:height>=4000?1:0;
          const ridgeRand=rng(q,r,71);
          // The first three axial directions visit each shared edge once.
          for (let i=0;i<3;i++) {
            const [dq,dr]=mountainNeighbors[i];
            const neighbor=level.rows.get(r+dr)?.get(q+dq);
            if (!neighbor?.[3] || neighbor[2]<1800 || neighbor[7]>=25 || neighbor[10]<18) continue;
            const elevation=Math.min(height,neighbor[2]);
            const ridgeSnow=elevation>=4500?2:elevation>=4000?1:0;
            stamps.push({type:'ridge',style:ridgeSnow+kind,x:x+spacing*(dq+dr/2)/2,
              y:y+stride*dr/2,size:(level.spacingKm===150?.22:.29)+ridgeRand()*.07,variant:Math.floor(ridgeRand()*6)});
          }
          if (level.spacingKm!==150) put('peak',snow+kind,dx,dy,height>=3200?.64:.45);
          else {
            const {relief,density,ridge}=farMountainStyle(level,q,r,x,y,height);
            if (rand()<density) {
              const size=.33+.17*relief+.15*ridge+.16*rand();
              put('peak',snow+kind,dx*1.55,dy*1.35,size);
              if (rand()<.38*ridge+.14*relief) {
                const side=rand()<.5?-1:1;
                put('peak',snow+kind,dx+side*.26,dy-.11+rand()*.20,size*(.52+rand()*.22));
              }
            }
          }
        } else if (samples && height>=500 && (crops??0)<25 && rand()<.74) {
          put('hill',kind,dx,dy,.47);
        }
        if (forest>=24 && rand()<.35+forest/150) {
          const pine=kind==='pine'||(height??0)>1500;
          put('trees',(pine?'pine':'leaf')+':'+(forest>=57?5:3),dx-.13,dy+.21,.37+forest/520);
        }
        if (level.spacingKm<150 && crops>=40 && (built??0)<12 && rand()<.17) put('farm','',dx,dy,.39);
        if (level.spacingKm<=50 && kind==='fields') {
          const fieldsRand=rng(q,r,93);
          stamps.push({type:'plots',style:'',x:x+spacing*(fieldsRand()-.5)*.18,y:y+spacing*(fieldsRand()-.5)*.20,
            size:.61+fieldsRand()*.15,variant:Math.floor(fieldsRand()*18)});
        }
        if (kind==='sand' && rand()<.42) put('dune','',dx,dy,.44);
        if (kind==='marsh') put('marsh','',dx,dy,.42);
      }
    }
    stamps.sort((a,b)=>Number(b.type==='plots')-Number(a.type==='plots') || a.y-b.y);
    return {level,cells,fills,patterns,edges,stamps};
  }

  function nationalGeometry() {
    if (!overview && hexView.data) {
      overview=geometry(hexView.levels[0],0,0,atlas.width,atlas.height);
    }
    return overview;
  }

  function fillBiomes(g,scene,outlineWidth) {
    for (const [color,path] of scene.fills) {
      g.fillStyle=g.strokeStyle=color;
      g.lineWidth=outlineWidth;
      g.stroke(path);
      g.fill(path);
    }
  }

  function getLevel() {
    const {scale}=view;
    const zoom=scale/view.min;
    return hexView.levels.findLast(grid=>grid.spacingKm===150 || (zoom>=1.8 && grid.spacing*scale>=(grid.spacingKm===15?23:20)));
  }

  function prepare(level,start,end) {
    const chunk=level.spacing*8;
    const west=Math.floor(start.x/chunk)*chunk, north=Math.floor(start.y/chunk)*chunk;
    const east=Math.ceil(end.x/chunk)*chunk, south=Math.ceil(end.y/chunk)*chunk;
    const key=[level.spacingKm,west,north,east,south].join(':');
    if (!paths.has(key)) {
      paths.set(key,geometry(level,west,north,east,south));
      if (paths.size>8) paths.delete(paths.keys().next().value);
    }
    current=paths.get(key);
    return current;
  }

  function draw(g,scene,scale,dpr,start,end) {
    const {level}=scene;
    const {spacing}=level;
    g.save();
    g.clip(countryPath,'evenodd');
    g.fillStyle=palette.unknown[0];
    g.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);
    fillBiomes(g,scene,1/scale);
    for (const [kind,path] of scene.patterns) {
      const size=kind==='fields'?spacing*(level.spacingKm===150?5.4:2.55):spacing*3.25;
      g.globalAlpha=kind==='fields'?(level.spacingKm<=50?.39:scale*spacing<15?.48:.9):.65;
      g.fillStyle=makePattern(g,kind,size,dpr,brush=>paintTexture(brush,kind,192));
      g.fill(path);
    }
    g.globalAlpha=1;
    g.strokeStyle='#f7e9b233';
    g.lineWidth=.64/scale;
    g.stroke(scene.edges);
    if (scale*spacing>=10) {
      const density=bucket(scale*spacing*dpr*.52);
      for (const {type,style,x,y,size,variant} of scene.stamps) {
        if (x<start.x-spacing || y<start.y-spacing || x>end.x+spacing || y>end.y+spacing) continue;
        if (type==='farm' && scale*spacing<29) continue;
        const sprite=getSprite('terrain:'+type+style+variant,density,[-1,-1.26,2,1.95],brush=>stamp(brush,type,style,variant));
        drawSprite(g,sprite,x,y,spacing*size);
      }
    }
    g.restore();
  }

  return {getLevel,prepare,draw,nationalGeometry,fillBiomes,biomeColor:kind=>palette[kind][0],visible:()=>current,
    reset:()=>{current=null;},tree,paintOceanTexture:g=>paintTexture(g,'water',192)};
})();
