'use strict';

const { rng, bucket, getSprite, drawSprite, polygon, ellipse, gradient } = require('./art-sprites');
const terrainArt = require('./art-terrain');
const { municipalities } = require('./region-store');
const { shape } = require('./geometry');
const forms={
  ivory:['#e5d7bb','#b7a58d','#8b8075'],
  clay:['#d7a184','#aa7057','#805548'],
  glass:['#a8c6c4','#749cae','#486b87'],
  grey:['#c6c4b7','#9e9f97','#6c7580'],
  gold:['#f0cc75','#bd833c','#845333'],
};

function tier(city) {
  const {id,metrics}=city.region;
  const pop=metrics.pop;
  if (municipalities.has(id) || pop>=1e7) return 4;
  if (pop>=4e6 || isCapital(city)) return 3;
  if (pop>=1.5e6) return 2;
  return Number.isFinite(pop)?1:0;
}

function isCapital(city) {
  const kind=city.original?.kind;
  return kind ? /省会|首府/.test(kind) : city.original?.rank===1;
}

function iso(u,v,z=0) {
  return [(u-v)*.75,(u+v)*.36-z];
}

function slab(g,u,v,w,d,z,color) {
  polygon(g,color,iso(u,v,z),iso(u+w,v,z),iso(u+w,v+d,z),iso(u,v+d,z));
}

function building(g,u,v,w,d,h,kind,details=0,roof=0) {
  const [top,left,right]=forms[kind];
  const a=iso(u,v,h), b=iso(u+w,v,h), c=iso(u+w,v+d,h), e=iso(u,v+d,h);
  polygon(g,'#26343b37',iso(u+w,v),iso(u+w+h*.47,v+.08),iso(u+w+h*.47,v+d+.07),iso(u+.13,v+d+.09),iso(u,v+d));
  polygon(g,left,iso(u,v+d),iso(u+w,v+d),c,e);
  polygon(g,right,iso(u+w,v+d),iso(u+w,v),b,c);
  polygon(g,top,a,b,c,e);
  if (roof) {
    const ridge=[iso(u+w*.12,v+d*.50,h+roof),iso(u+w*.88,v+d*.50,h+roof)];
    polygon(g,kind==='gold'?'#9b5a2b':'#885340',a,b,ridge[1],ridge[0]);
    polygon(g,kind==='gold'?'#e9ae4e':'#b9704c',e,c,ridge[1],ridge[0]);
    polygon(g,kind==='gold'?'#ffda87':'#e19f72',a,e,ridge[0]);
  }
  if (details<35) return;
  const floors=Math.min(9,Math.floor(h/.095));
  const pane=h>.25 ? '#e3f3de78':'#f5dfad99';
  for (let f=1;f<=floors;f++) {
    const z=h*f/(floors+1);
    for (let col=1;col<=3;col++) {
      if (w<.14 && col>1) break;
      const x=u+w*col/(w<.14?2:4);
      polygon(g,pane,iso(x-w*.075,v+d,z+.023),iso(x+w*.075,v+d,z+.023),iso(x+w*.075,v+d,z),iso(x-w*.075,v+d,z));
      const y=v+d*col/(w<.14?2:4);
      polygon(g,'#8bc3cf70',iso(u+w,y-d*.075,z+.023),iso(u+w,y+d*.075,z+.023),iso(u+w,y+d*.075,z),iso(u+w,y-d*.075,z));
    }
  }
}

function palace(g,u,v,w,d) {
  slab(g,u-.025,v-.025,w+.05,d+.05,0,'#e8d7aa');
  building(g,u,v,w,d,.105,'clay');
  building(g,u-.025,v+.005,w+.05,d-.01,.145,'gold',0,.12);
  building(g,u+.1,v+.055,w-.2,d-.11,.255,'gold',0,.105);
  const [x,y]=iso(u+w*.5,v+d*.5,.36);
  ellipse(g,'#fff0ae',x,y,.025,.02);
}

function hex(g,r) {
  g.beginPath();
  for (let i=0;i<6;i++) {
    const angle=i*Math.PI/3-Math.PI/2;
    const x=r*Math.cos(angle), y=r*Math.sin(angle)*.77;
    if (i===0) g.moveTo(x,y);
    else g.lineTo(x,y);
  }
  g.closePath();
}

function tile(g,size,variant,density,capital) {
  const rand=rng(variant,41,size);
  ellipse(g,'#192d2458',.06,.36,.89,.36);
  hex(g,1);
  g.fillStyle=gradient(g,-.78,.78,'#aeb96d','#829a58','#718c53');
  g.fill();
  g.strokeStyle='#e0d3979e'; g.lineWidth=.025; g.stroke();
  hex(g,.89); g.strokeStyle='#455d4059'; g.lineWidth=.036; g.stroke();
  if (size===1) {
    slab(g,-.81,-.071,1.62,.142,0,'#ddcda4');
    slab(g,-.065,-.70,.13,1.43,0,'#ddcda4');
    const houses=[[-.5,-.29],[-.26,-.31],[.17,-.27],[.36,-.3],[-.42,.16],[-.20,.18],[.16,.16],[.37,.23]];
    for (const [u,v] of houses) {
      if (rand()<.13) continue;
      building(g,u,v,.13,.12,.082,'ivory',density,.063);
      const [x,y]=iso(u+.16,v+.14);
      terrainArt.tree(g,x,y,.112,rand()<.2);
    }
    return;
  }
  const n=size>=4?5:size===3?4:3;
  const edge=.63, pitch=2*edge/n;
  slab(g,-edge-.027,-edge-.027,2*edge+.054,2*edge+.054,0,'#d5c8a4');
  slab(g,-edge,-edge,2*edge,2*edge,0,'#666c65');
  const plots=[];
  for (let row=0;row<n;row++) {
    for (let col=0;col<n;col++) {
      const u=-edge+col*pitch+.024, v=-edge+row*pitch+.024, w=pitch-.042;
      const distance=Math.abs(row-(n-1)/2)+Math.abs(col-(n-1)/2);
      const courtyard=capital&&row===n-2&&col===Math.floor(n/2);
      const park=!courtyard && (row+col*3+variant)%7===0;
      slab(g,u,v,w,w,0,park?'#8cad66':courtyard?'#e1ca94':'#c1b79d');
      plots.push({u:u+.018,v:v+.018,w:w-.036,distance,courtyard,park});
    }
  }
  plots.sort((a,b)=>a.u+a.v-b.u-b.v);
  for (const {u,v,w,distance,courtyard,park} of plots) {
    if (park) {
      slab(g,u+w*.45,v,w*.10,w,0,'#e2d1a4');
      slab(g,u,v+w*.45,w,w*.10,0,'#e2d1a4');
      for (const [du,dv] of [[.26,.27],[.72,.29],[.27,.76],[.74,.72]]) {
        const [x,y]=iso(u+w*du,v+w*dv);
        terrainArt.tree(g,x,y,.12);
      }
      continue;
    }
    if (courtyard) {
      palace(g,u-.045,v-.02,w+.09,w+.03);
      continue;
    }
    const tall=(size===4 && distance<=2) || (size===3 && distance<2);
    const group=tall?(rand()>.23?'glass':'ivory'):['ivory','clay','grey'][Math.floor(rand()*3)];
    const h=tall?(size===4?.30+rand()*.48:.24+rand()*.28):.07+rand()*(size===4?.18:.12);
    if (!tall && rand()<.62) {
      building(g,u,v,w*.48,w*.46,h,group,density,.035);
      building(g,u+w*.57,v+w*.49,w*.42,w*.48,h*.79,group,density,.035);
    } else {
      building(g,u,v,w,w,Math.min(h,.10),tall?'grey':group,density);
      if (tall) building(g,u+w*.11,v+w*.11,w*.78,w*.78,h,group,density);
    }
  }
}

function drawSuburbs(ctx,cities,view,scene,radius,dpr,countryPath) {
  const {level,cells}=scene, {scale,width,height}=view;
  if (level.spacingKm===150 || level.spacing*scale<25) return;
  const centreRadius=Math.max(level.spacing*.42,radius*.88);
  const fringe=level.spacing*.30, margin=fringe*scale*1.4;
  const density=bucket(fringe*scale*dpr);
  shape(ctx,countryPath,'clip','evenodd');
  for (const {q,r,x,y,built,water,clipPct} of cells) {
    if (!(built>=12) || water>=45 || clipPct<24) continue;
    const px=x*scale+view.x, py=y*scale+view.y;
    if (px < -margin || px > width+margin || py < -margin || py > height+margin) continue;
    if (cities.some(city=>Math.abs(city.x-x)<centreRadius && Math.abs(city.y-y)<centreRadius)) continue;
    const variation=Math.floor(rng(q,r,19)()*6);
    const sprite=getSprite('suburb:'+variation,density,[-1,-1,2,1.85],g=>tile(g,1,variation,density,false));
    drawSprite(ctx,sprite,x,y,fringe*(built>=35?1.18:1));
  }
}

function drawTiles(ctx,cities,view,radius,dpr,activeId) {
  const {scale,width,height}=view;
  for (const city of cities.sort((a,b)=>a.y-b.y)) {
    if (!city.tier) continue;
    const px=city.x*scale+view.x, py=city.y*scale+view.y;
    if (px<-86 || px>width+86 || py<-84 || py>height+84) continue;
    const size=radius*(.52+.14*city.tier);
    const capital=city.region.id===110000, variation=city.region.id%11;
    const density=bucket(size*scale*dpr);
    const sprite=getSprite('city:'+city.tier+':'+variation+':'+capital,density,[-1,-1.34,2.03,2.16],g=>{
      tile(g,city.tier,variation,density,capital);
    });
    if (city.region.id===activeId) {
      ctx.save();
      try {
        ctx.translate(city.x,city.y);
        ctx.scale(size,size);
        hex(ctx,1.04);
        ctx.strokeStyle='#e4af56aa'; ctx.lineWidth=.16; ctx.stroke();
        hex(ctx,1.06);
        ctx.strokeStyle='#fff3ba'; ctx.lineWidth=.063; ctx.stroke();
      } finally {
        ctx.restore();
      }
    }
    drawSprite(ctx,sprite,city.x,city.y,size);
  }
}

function draw(ctx,cities,activeId,view,scene,countryPath,pass) {
  const {scale,ratio:dpr}=view;
  const zoom=scale/view.min;
  if (!scene || !Number.isFinite(zoom) || zoom<=1.5) return;
  const radius=Math.min(104,9+zoom*4.4)/scale;
  const nearby=cities.filter(({x,y})=>{
    const px=x*scale+view.x, py=y*scale+view.y;
    return px>=-120 && px<=view.width+120 && py>=-120 && py<=view.height+120;
  });
  ctx.save();
  try {
    ctx.globalAlpha=Math.min(1,(zoom-1.5)/.45);
    if (pass==='underBorders') drawSuburbs(ctx,nearby,view,scene,radius,dpr,countryPath);
    else drawTiles(ctx,nearby,view,radius,dpr,activeId);
  } finally {
    ctx.restore();
  }
}

function rise(city,view,terrainVisible) {
  const {scale}=view;
  const zoom=scale/view.min;
  if (!terrainVisible || !Number.isFinite(zoom) || zoom<1.5 || !city.tier) return 0;
  return Math.min(104,9+zoom*4.4)*(.52+.14*city.tier)*(city.tier>=3?.82:.63)*Math.min(1,(zoom-1.5)/.55);
}

module.exports = {tier,isCapital,draw,rise};
