'use strict';

const { rng, getSprite, drawSprite, polygon, ellipse, gradient, rounded } = require('./art-sprites');
const { readSvgPath, buildCanvasPath, shape } = require('./geometry');
const { formatCount, formatTrillionYuan } = require('./format');
const { historicalPopulationGrowth } = require('./region-store');
const { industryGroups } = require('./thematic/urban-industry');
const names={farm:'农牧重镇',resources:'能源矿城',industry:'制造重镇',commerce:'商贸枢纽',knowledge:'科创名城',services:'服务重镇',unclassified:'综合都市'};
const provinceColors=['#9cc362','#e3b95e','#72c2cc','#e59b78','#ad9cdb','#db9eb8','#8cbc9b','#90b4e1','#c0bb72','#d99888','#81c7ad','#d4ac82'];
const serif='"Songti SC","Noto Serif CJK SC","SimSun",serif';
const sans='"PingFang SC","Microsoft YaHei",sans-serif';
// Curves are sampled in the 16-unit icon grid so all glyphs use the shared ring tracer.
const glyphs={
  farm:['M8 14L8 2M8 6L5.94 5.78L4.51 5.23L3.61 4.49L3.14 3.7L3 3L4.67 3.12L6.06 3.48L7.1 4.08L7.77 4.92L8 6M8 9L5.94 8.78L4.51 8.23L3.61 7.49L3.14 6.7L3 6L4.67 6.12L6.06 6.48L7.1 7.08L7.77 7.92L8 9M8 8L10.06 7.78L11.49 7.23L12.39 6.49L12.86 5.7L13 5L11.33 5.12L9.94 5.48L8.9 6.08L8.23 6.92L8 8M8 11L10.06 10.78L11.49 10.23L12.39 9.49L12.86 8.7L13 8L11.33 8.12L9.94 8.48L8.9 9.08L8.23 9.92L8 11'],
  resources:['M3 14L11 4M4 5L5.56 3.81L7.25 3.25L9.06 3.31L11 4L12.69 5L13.75 6L14.19 7L14 8M11 4L10 2'],
  industry:['M6 2L10 2L10 4L12 5L14 4L15 7L13 8L13 10L14 11L12 14L10 13L7 13L5 14L3 12L4 10L4 8L2 7L4 4L6 5Z','M8.5 6.5L7.64 6.67L6.91 7.16L6.42 7.89L6.25 8.75L6.42 9.61L6.91 10.34L7.64 10.83L8.5 11L9.36 10.83L10.09 10.34L10.58 9.61L10.75 8.75L10.58 7.89L10.09 7.16L9.36 6.67L8.5 6.5Z'],
  commerce:['M8 2L8 13M4 14L12 14M2 5L14 5M4 5L2 10L6 10ZM12 5L10 10L14 10Z'],
  knowledge:['M6 2L10 2M7 2L7 6L3 12L2.75 12.88L3 13.5L3.75 13.88L5 14L11 14L12.25 13.88L13 13.5L13.25 12.88L13 12L9 6L9 2M5 10L11 10M8 8L8.1 8'],
  services:['M3 4L5.5 2.88L8 2.5L10.5 2.88L13 4L12 10L11.38 11.38L10.5 12.5L9.38 13.38L8 14L6.62 13.38L5.5 12.5L4.62 11.38L4 10ZM5.5 6L6.5 6M9.5 6L10.5 6M6 9L7 10.12L8 10.5L9 10.12L10 9'],
  gdp:['M3 5L3.38 5.96L4.46 6.77L6.09 7.31L8 7.5L9.91 7.31L11.54 6.77L12.62 5.96L13 5L12.62 4.04L11.54 3.23L9.91 2.69L8 2.5L6.09 2.69L4.46 3.23L3.38 4.04L3 5M3 5L3 12L4.04 13.44L6.52 14.16L9.48 14.16L11.96 13.44L13 12L13 5M3 8L4.04 9.44L6.52 10.16L9.48 10.16L11.96 9.44L13 8'],
  air:['M8 1L9.4 6L14.5 10L14.5 12L9.4 9.5L9.4 12.4L11 14L11 15L8 14L5 15L5 14L6.6 12.4L6.6 9.5L1.5 12L1.5 10L6.6 6Z'],
  port:['M8 5L8 13M4.5 7.5L11.5 7.5M3 9L2 11L4 13L8 14L12 13L14 11L13 9M8 2L7.43 2.11L6.94 2.44L6.61 2.93L6.5 3.5L6.61 4.07L6.94 4.56L7.43 4.89L8 5L8.57 4.89L9.06 4.56L9.39 4.07L9.5 3.5L9.39 2.93L9.06 2.44L8.57 2.11L8 2Z'],
  power:['M9 1L3 9L7 9L6 15L13 6L9 6Z'],
  university:['M1 6L8 2L15 6L8 10ZM4 8L4 12L6 13.12L8 13.5L10 13.12L12 12L12 8M14 7L14 12'],
  station:['M5 2L11 2L11.88 2.12L12.5 2.5L12.88 3.12L13 4L13 10L12.88 10.88L12.5 11.5L11.88 11.88L11 12L5 12L4.12 11.88L3.5 11.5L3.12 10.88L3 10L3 4L3.12 3.12L3.5 2.5L4.12 2.12L5 2ZM3 7L13 7M6 12L4 15M10 12L12 15M6 9.5L6.1 9.5M10 9.5L10.1 9.5'],
  heritage:['M2 13L14 13L14 10L12 10L12 7L10 7L8 3L6 7L4 7L4 10L2 10ZM6 13L6 10L10 10L10 13M8 3L8 1M8 1L11 1'],
  park:['M1 13L6 5L9 9L11 6L15 13ZM5 7L6 9L7 7M10 3L10.1 3'],
};
for (const kind of Object.keys(glyphs)) {
  glyphs[kind]=glyphs[kind].map(svg=>buildCanvasPath(null,readSvgPath(svg).map(({ring,closed})=>{
    ring.closed=closed;
    return ring;
  })));
}

function glyph(g,kind,x,y,size,color) {
  if (!glyphs[kind] || ![x,y,size].every(Number.isFinite) || size<=0) return;
  g.save();
  g.translate(x-size/2,y-size/2);
  g.scale(size/16,size/16);
  g.strokeStyle=g.fillStyle=color;
  g.lineWidth=1.47;
  for (const path of glyphs[kind]) {
    shape(g,path,kind==='air' || kind==='power'?'fill':'stroke');
  }
  g.restore();
}

function medallion(g,kind,x,y,r,color,wonder=false) {
  if (![x,y,r].every(Number.isFinite) || r<=2.15) return;
  ellipse(g,'#040a13bd',x+.65,y+1.25,r+1,r+1);
  ellipse(g,gradient(g,y-r,y+r,'#fff1b3',color,'#6b4d28'),x,y,r,r);
  ellipse(g,gradient(g,y-r,y+r,'#324759','#142638','#0d1827'),x,y,r-1.25,r-1.25);
  if (wonder) {
    g.strokeStyle='#f4d88f';
    g.lineWidth=.55;
    g.beginPath();
    g.arc(x,y,r-2.15,0,2*Math.PI);
    g.stroke();
    for (let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      ellipse(g,'#ffe89c',x+Math.cos(a)*(r-.65),y+Math.sin(a)*(r-.65),.55,.55);
    }
  }
  glyph(g,kind,x,y,r*(wonder?1.28:1.3),color);
}

function populationLabel(pop) {
  if (!Number.isFinite(pop)) return '';
  return pop>=10000?formatCount(pop/10000)+'万':formatCount(pop);
}

function describe(city) {
  const {region,signature,group}=city;
  const {industry,industrySample:sample}=region.profile??{};
  const growth=historicalPopulationGrowth(region);
  const trend=growth===null?'':growth>=.15?'▲▲':growth>=.03?'▲':growth<=-.15?'▼▼':growth<=-.03?'▼':'◆';
  const population=populationLabel(region.metrics?.pop);
  const gdp=region.metrics?.gdp;
  const yields=[];
  if (Number.isFinite(gdp)) yields.push(['gdp','#f0cb62',gdp>=10000?formatTrillionYuan(gdp)+'万亿':formatCount(gdp)+'亿']);
  if (Array.isArray(industry) && Number.isFinite(sample) && sample>0) {
    for (const [kind,color,indices] of [
      ['farm','#b9d077',[0]],['industry','#ed9d63',[1,2,4]],['knowledge','#82cbe9',[8,12,15]],['services','#d7a4e7',[17]],
    ]) {
      if (indices.every(index=>Number.isFinite(industry[index]))) {
        yields.push([kind,color,formatCount(indices.reduce((sum,index)=>sum+industry[index],0)*100/sample)+'%']);
      }
    }
  }
  const roundedGrowth=growth===null ? null : Number((growth*100).toFixed(1));
  const archetype=signature ? (signature.index===17?'文旅名城':names[group]) : '';
  return {
    name:(region.id===110000?'★ ':'')+(region.short??region.name),population,trend,
    growth:roundedGrowth===null?'':(roundedGrowth>0?'+':'')+roundedGrowth.toFixed(1)+'%',growthColor:growth>=.03?'#c7e399':growth<=-.03?'#ffa88a':'#d8c5a4',
    yields,archetype,province:provinceColors[Math.floor(rng(region.parent||region.id,17,4)()*provinceColors.length)],
    specialty:signature&&group!=='unclassified'?group:null,
  };
}

function fonts(compact) {
  return {name:`700 ${compact?11:13}px ${serif}`,data:`700 ${compact?9:10}px ${sans}`,tray:`600 ${compact?8:9}px ${sans}`,tab:`700 9px ${sans}`};
}

function layout(context,city,mode,active,compact,ratio=1) {
  const key=[mode,active,compact,ratio].join(':');
  const banners=city.banners??(city.banners=new Map());
  if (banners.has(key)) return banners.get(key);
  const originalFont=context.font;
  const info=city.banner;
  const full=mode!=='compact';
  const tray=mode==='yield' && info.yields.length>0;
  const tab=full&&info.archetype?10:0;
  const main=full?24:20;
  const font=fonts(compact);
  context.font=font.data;
  const popW=info.population?Math.ceil(context.measureText(info.population+(info.trend?' '+info.trend:'')).width)+12:0;
  const growthW=full&&info.growth?Math.ceil(context.measureText(info.growth).width)+8:0;
  context.font=font.name;
  const nameW=Math.ceil(context.measureText(info.name).width)+14;
  context.font=font.tray;
  const items=tray?info.yields.map(([kind,color,label])=>({kind,color,label,span:Math.ceil(context.measureText(label).width)+15})):[];
  const trayW=items.reduce((sum,item)=>sum+item.span,0)+8;
  const rightW=info.specialty?20:5;
  const width=Math.max(51,popW+nameW+growthW+rightW+4,trayW);
  const height=tab+main+(tray?15:0);
  const design={width,height,tab,main,popW,growthW,rightW,items,font,active,full,info,group:city.group};
  // Keep the measured layout; bitmap storage is bounded by the shared LRU.
  design.spriteKey='flag:'+city.region.id+':'+key+':'+JSON.stringify(info);
  banners.set(key,design);
  context.font=originalFont;
  return design;
}

function paint(g,design) {
  const {width:w,height:h,tab:t,main:m,popW,growthW,rightW,items,font,active,full,info,group}=design;
  g.textBaseline='middle';
  const metal=gradient(g,t,t+m,active?'#fff4c4':'#eed391',active?'#e8b651':'#b59252',active?'#f5cd78':'#644825');
  if (t) {
    g.font=font.tab;
    const tw=Math.ceil(g.measureText(info.archetype).width)+16;
    rounded(g,(w-tw)/2,0,tw,14,4,metal);
    rounded(g,(w-tw)/2+1,1,tw-2,13,3,gradient(g,1,11,'#52442e','#2c3034'));
    g.fillStyle='#ffe8ae'; g.textAlign='center'; g.fillText(info.archetype,w/2,5.7);
  }
  if (items.length) {
    rounded(g,4,t+m-3,w-8,h-t-m+3,4,'#9e7945');
    rounded(g,5,t+m-3,w-10,h-t-m+2,3,gradient(g,t+m,t+m+15,'#263748','#111b27'));
    let x=(w-items.reduce((sum,item)=>sum+item.span,0))/2;
    const y=t+m+7.2;
    g.font=font.tray;
    g.textAlign='left';
    for (const {kind,color,label,span} of items) {
      glyph(g,kind,x+4,y,8.5,color);
      g.fillStyle='#f1e4c6';
      g.fillText(label,x+10,y+.35);
      x+=span;
    }
  }
  rounded(g,0,t,w,m,5,metal);
  rounded(g,1,t+1,w-2,m-2,4,'#111520');
  rounded(g,2,t+2,w-4,m-4,3,gradient(g,t+2,t+m-2,'#344659','#1a293a','#121c28'));
  g.fillStyle='#fbe8a74b';
  g.fillRect(5,t+2,w-10,1);
  const center=t+m/2;
  if (popW) {
    polygon(g,gradient(g,t+2,t+m-2,'#f5e3a2',info.province,'#526143'),
      [2,t+4],[5,t+2],[popW-3,t+2],[popW+2,center],[popW-3,t+m-2],[5,t+m-2],[2,t+m-4]);
    g.font=font.data;
    g.textAlign='center';
    g.fillStyle='#132721';
    g.fillText(info.population+(info.trend?' '+info.trend:''),(popW+1)/2,center+.25);
  }
  g.font=font.name;
  g.fillStyle='#fff2d0';
  g.textAlign='center';
  g.fillText(info.name,(popW+w-rightW-growthW)/2,center+.15);
  if (full && info.growth) {
    g.font=font.data;
    g.fillStyle=info.growthColor;
    g.textAlign='right';
    g.fillText(info.growth,w-rightW-4,center+.2);
  }
  if (info.specialty) medallion(g,info.specialty,w-11,center,full?8:7,industryGroups[group][2]);
}

function draw(g,design,x,y,ratio=1) {
  const {width,height,active,spriteKey}=design;
  if (active) rounded(g,x-2,y-1,width+4,height+4,6,'#ffe6a86e');
  rounded(g,x-.6,y+1.5,width+1.2,height+1.5,6,'#050c1ba8');
  const sprite=getSprite(spriteKey,ratio,[0,0,width,height],target=>paint(target,design));
  drawSprite(g,sprite,x,y);
}

function pip(g,x,y,capital,active,withFlag) {
  const r=capital?5.1:active?4.5:withFlag?2.3:1.9;
  ellipse(g,'#0b1824ba',x,y,r+1.35,r+1.35);
  ellipse(g,active?'#fff0b0':'#d6ac65',x,y,r,r);
  ellipse(g,capital?'#293c51':'#f2e0a9',x,y,r-1.05,r-1.05);
  if (capital) {
    const points=Array.from({length:10},(_,i)=>{
      const angle=i*Math.PI/5-Math.PI/2, radius=i%2===0?3.65:1.5;
      return [x+Math.cos(angle)*radius,y+Math.sin(angle)*radius];
    });
    polygon(g,'#fff3c5',...points);
  }
}

module.exports = {describe,layout,draw,pip,medallion,rounded,archetypeNames:names,provinceColors};
