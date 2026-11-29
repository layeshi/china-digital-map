'use strict';

const bannerArt = (() => {
  const {rng,getSprite,drawSprite,polygon,ellipse,gradient}=atlasArt;
  const names={farm:'农牧重镇',resources:'能源矿城',industry:'制造重镇',commerce:'商贸枢纽',knowledge:'科创名城',services:'服务重镇',unclassified:'综合都市'};
  const provinceColors=['#9cc362','#e3b95e','#72c2cc','#e59b78','#ad9cdb','#db9eb8','#8cbc9b','#90b4e1','#c0bb72','#d99888','#81c7ad','#d4ac82'];
  const count=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1});
  const signs=new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:1,minimumFractionDigits:1,signDisplay:'exceptZero'});
  const serif='"Songti SC","Noto Serif CJK SC","SimSun",serif';
  const sans='"PingFang SC","Microsoft YaHei",sans-serif';
  const glyphs={
    farm:['M8 14V2 M8 6C4 6 3 4 3 3C6 3 8 4 8 6 M8 9C4 9 3 7 3 6C6 6 8 7 8 9 M8 8C12 8 13 6 13 5C10 5 8 6 8 8 M8 11C12 11 13 9 13 8C10 8 8 9 8 11'],
    resources:['M3 14L11 4 M4 5Q7 2 11 4T14 8 M11 4L10 2'],
    industry:['M6 2H10V4L12 5L14 4L15 7L13 8V10L14 11L12 14L10 13H7L5 14L3 12L4 10V8L2 7L4 4L6 5Z','M8.5 6.5A2.25 2.25 0 1 0 8.5 11A2.25 2.25 0 0 0 8.5 6.5Z'],
    commerce:['M8 2V13 M4 14H12 M2 5H14 M4 5L2 10H6Z M12 5L10 10H14Z'],
    knowledge:['M6 2H10 M7 2V6L3 12Q2 14 5 14H11Q14 14 13 12L9 6V2 M5 10H11 M8 8h.1'],
    services:['M3 4Q8 1 13 4L12 10Q11 13 8 14Q5 13 4 10Z M5.5 6H6.5 M9.5 6H10.5 M6 9Q8 12 10 9'],
    gdp:['M3 5A5 2.5 0 1 0 13 5A5 2.5 0 1 0 3 5 M3 5V12C3 15 13 15 13 12V5 M3 8C3 11 13 11 13 8'],
    air:['M8 1L9.4 6L14.5 10V12L9.4 9.5V12.4L11 14V15L8 14L5 15V14L6.6 12.4V9.5L1.5 12V10L6.6 6Z'],
    port:['M8 5V13 M4.5 7.5H11.5 M3 9L2 11L4 13L8 14L12 13L14 11L13 9 M8 2A1.5 1.5 0 1 0 8 5A1.5 1.5 0 1 0 8 2Z'],
    power:['M9 1L3 9H7L6 15L13 6H9Z'],
    university:['M1 6L8 2L15 6L8 10Z M4 8V12Q8 15 12 12V8 M14 7V12'],
    station:['M5 2H11Q13 2 13 4V10Q13 12 11 12H5Q3 12 3 10V4Q3 2 5 2Z M3 7H13 M6 12L4 15 M10 12L12 15 M6 9.5h.1 M10 9.5h.1'],
    heritage:['M2 13H14V10H12V7H10L8 3L6 7H4V10H2Z M6 13V10H10V13 M8 3V1 M8 1H11'],
    park:['M1 13L6 5L9 9L11 6L15 13Z M5 7L6 9L7 7 M10 3h.1'],
  };
  for (const kind of Object.keys(glyphs)) glyphs[kind]=glyphs[kind].map(path=>new Path2D(path));

  function glyph(g,kind,x,y,size,color) {
    g.save();
    g.translate(x-size/2,y-size/2);
    g.scale(size/16,size/16);
    g.strokeStyle=g.fillStyle=color;
    g.lineWidth=1.47;
    for (const path of glyphs[kind]) {
      if (kind==='air' || kind==='power') g.fill(path);
      else g.stroke(path);
    }
    g.restore();
  }

  function medallion(g,kind,x,y,r,color,wonder=false) {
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
    return pop>=10000?count.format(pop/10000)+'万':count.format(pop);
  }

  function describe(city) {
    const {region,signature,group}=city;
    const {populationHistory:history,industry,industrySample:sample}=region.profile??{};
    const growth=Number.isFinite(history?.[0])&&history[0]>0&&Number.isFinite(history[1])?(history[1]-history[0])/history[0]:null;
    const trend=growth===null?'':growth>=.15?'▲▲':growth>=.03?'▲':growth<=-.15?'▼▼':growth<=-.03?'▼':'◆';
    const population=populationLabel(region.metrics.pop);
    const gdp=region.metrics.gdp;
    const yields=[];
    if (Number.isFinite(gdp)) yields.push(['gdp','#f0cb62',gdp>=10000?formatTrillionYuan(gdp)+'万亿':count.format(gdp)+'亿']);
    if (Array.isArray(industry) && Number.isFinite(sample) && sample>0) {
      for (const [kind,color,indices] of [
        ['farm','#b9d077',[0]],['industry','#ed9d63',[1,2,4]],['knowledge','#82cbe9',[8,12,15]],['services','#d7a4e7',[17]],
      ]) {
        if (indices.every(index=>Number.isFinite(industry[index]))) {
          yields.push([kind,color,profilePercent.format(indices.reduce((sum,index)=>sum+industry[index],0)/sample)]);
        }
      }
    }
    const archetype=signature ? (signature.index===17?'文旅名城':names[group]) : '';
    return {
      name:(region.id===110000?'★ ':'')+region.short,population,trend,
      growth:growth===null?'':signs.format(growth),growthColor:growth>=.03?'#c7e399':growth<=-.03?'#ffa88a':'#d8c5a4',
      yields,archetype,province:provinceColors[Math.floor(rng(region.parent||region.id,17,4)()*provinceColors.length)],
      specialty:signature&&group!=='unclassified'?group:null,
    };
  }

  function fonts(compact) {
    return {name:`700 ${compact?11:13}px ${serif}`,data:`700 ${compact?9:10}px ${sans}`,tray:`600 ${compact?8:9}px ${sans}`,tab:`700 9px ${sans}`};
  }

  function layout(city,mode,active,compact) {
    const key=[mode,active,compact,view.ratio].join(':');
    if (city.banners.has(key)) return city.banners.get(key);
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
    design.spriteKey='flag:'+city.region.id+':'+key;
    city.banners.set(key,design);
    return design;
  }

  function rounded(g,x,y,width,height,radius,fill) {
    g.beginPath();
    g.roundRect(x,y,width,height,radius);
    g.fillStyle=fill;
    g.fill();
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
    if (info.specialty) medallion(g,info.specialty,w-11,center,full?8:7,cityIndustryGroups[group].color);
  }

  function draw(g,design,x,y) {
    const {width,height,active,spriteKey}=design;
    if (active) rounded(g,x-2,y-1,width+4,height+4,6,'#ffe6a86e');
    rounded(g,x-.6,y+1.5,width+1.2,height+1.5,6,'#050c1ba8');
    const sprite=getSprite(spriteKey,view.ratio,[0,0,width,height],target=>paint(target,design));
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

  return {describe,layout,draw,pip,medallion,rounded};
})();
