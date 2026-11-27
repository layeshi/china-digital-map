'use strict';

const cityIndustryGroups={
  farm:{name:'农林牧渔',short:'农',color:'#a9c984',indices:[0]},
  resources:{name:'采矿、公用事业',short:'矿',color:'#d89e70',indices:[1,3]},
  industry:{name:'制造、建筑',short:'工',color:'#e2b983',indices:[2,4]},
  commerce:{name:'商贸与交通服务',short:'商',color:'#88c8c2',indices:[5,6,7,9,10,11,14]},
  knowledge:{name:'信息、科研、教育',short:'研',color:'#aabbeb',indices:[8,12,15]},
  services:{name:'文化与公共服务',short:'服',color:'#dfa8c8',indices:[13,16,17,18,19]},
  unclassified:{name:'未列特色行业',short:'·',color:'#a3aaa0',indices:[]}
};
const cityIndustries={group:'all',focus:null,page:0,places:[],pixels:[]};
const municipalities=new Set([110000,120000,310000,500000]);
const cityIndustryPageSize=18;

function initializeCityIndustries() {
  const pool=geography.all.filter(region=>region.level==='city' || municipalities.has(region.id));
  cityIndustries.places=pool.map(region=>{
    const signature=region.profile?.industrySample?profileSignature(region,profileIndustryRows(region.profile)):null;
    const group=Object.keys(cityIndustryGroups).find(key=>cityIndustryGroups[key].indices.includes(signature?.index))??'unclassified';
    const marker=atlas.cities.find(city=>city.name===region.short && geography.cityMarkers.get(city.name)===region);
    const {x,y}=marker??region;
    return {region,signature,group,x,y};
  }).sort((a,b)=>(b.region.metrics.pop??0)-(a.region.metrics.pop??0));
}

function filteredCityIndustries() {
  return cityIndustries.group==='all'?cityIndustries.places:
    cityIndustries.places.filter(city=>city.group===cityIndustries.group);
}

function cityIndustryLegend() {
  const groups=cityIndustries.group==='all'?Object.values(cityIndustryGroups):[cityIndustryGroups[cityIndustries.group]];
  return groups.map(({color,name})=>[color,name]);
}

function drawIndustryCities() {
  if (layer!=='cityIndustry') return;
  const {x,y,width,height,scale,min}=view;
  const zoom=scale/min;
  const all=filteredCityIndustries();
  const focus=all.find(city=>city.region.id===cityIndustries.focus);
  const points=focus?[focus,...all.filter(city=>city!==focus)]:all;
  cityIndustries.pixels=[];
  const grid=zoom>3?13:19;
  const occupied=new Set(), labels=[];
  context.save();
  for (const city of points) {
    const px=x+city.x*scale,py=y+city.y*scale;
    if (px<4 || py<8 || px>width-5 || py>height-7) continue;
    const cell=Math.floor(px/grid)+','+Math.floor(py/grid);
    if (occupied.has(cell)) continue;
    occupied.add(cell);
    const state=cityIndustryGroups[city.group];
    const people=city.region.metrics.pop??0;
    const full=city===focus || zoom>=2.2;
    const r=city===focus?10:full?7.4:people>=6000000?5.8:4.1;
    cityIndustries.pixels.push({city,px,py,r});
    context.beginPath();
    for (let corner=0;corner<6;corner++) {
      const angle=Math.PI*(corner/3-.5);
      const a=px+Math.cos(angle)*r,b=py+Math.sin(angle)*r;
      if (corner===0) context.moveTo(a,b); else context.lineTo(a,b);
    }
    context.closePath();
    context.fillStyle=state.color;
    context.fill();
    context.strokeStyle=city===focus?'#fff1bf':'#172826';
    context.lineWidth=city===focus?2:1.2;
    context.stroke();
    if (full && city.signature) {
      context.font='700 10px system-ui,sans-serif';
      context.textAlign='center';
      context.textBaseline='middle';
      context.fillStyle='#142723';
      context.fillText(state.short,px,py+.4);
    }
    if (!citiesOn || (city!==focus && zoom<2.2 && people<10000000)) continue;
    const label=city.region.short;
    const showGDP=city===focus || zoom>=3.4;
    const gdp=city.region.metrics.gdp;
    const subtitle=showGDP && Number.isFinite(gdp)?
      indicatorValue(gdp,indicatorSpecs.economy,true)+' · '+(city.region.level==='province'?'2024':'2022'):'';
    context.font='600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    const labelX=px+r+4;
    const labelWidth=context.measureText(label).width;
    context.font='500 9px system-ui,sans-serif';
    const labelW=Math.max(labelWidth,context.measureText(subtitle).width)+5;
    const rect={left:labelX,top:py-8,right:labelX+labelW,bottom:py+(subtitle?19:8)};
    if (city!==focus && labels.some(a=>a.left<rect.right && a.right>rect.left && a.top<rect.bottom && a.bottom>rect.top)) continue;
    labels.push(rect);
    context.textAlign='left';
    context.textBaseline='middle';
    context.font='600 11px "PingFang SC","Microsoft YaHei",sans-serif';
    context.lineWidth=3;
    context.strokeStyle='#192a26';
    context.fillStyle='#f3e9c7';
    context.strokeText(label,labelX,py);
    context.fillText(label,labelX,py);
    if (subtitle) {
      context.font='500 9px system-ui,sans-serif';
      context.fillStyle='#d9caa0';
      context.strokeText(subtitle,labelX,py+12);
      context.fillText(subtitle,labelX,py+12);
    }
  }
  context.restore();
}

function hitIndustryCity(point) {
  if (layer!=='cityIndustry') return null;
  let match=null,nearest=144;
  for (const {city,px,py} of cityIndustries.pixels) {
    const dist=(point.x-px)**2+(point.y-py)**2;
    if (dist<nearest) { match=city;nearest=dist; }
  }
  return match;
}

function industryCityTip(city) {
  const feature=city.signature;
  return feature?`${city.region.name} · ${feature.short} · 全国占比的 ${profileRatio.format(feature.quotient)} 倍`:
    `${city.region.name} · 地市产业档案`;
}

function renderIndustryCities() {
  const matching=filteredCityIndustries();
  const pages=Math.max(1,Math.ceil(matching.length/cityIndustryPageSize));
  cityIndustries.page=Math.max(0,Math.min(pages-1,cityIndustries.page));
  const start=cityIndustries.page*cityIndustryPageSize;
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel">
    <div class="explorer-heading"><div><h2>城市产业</h2><p>2020 年七普长表 · ${matching.length} 个地市与直辖市</p></div></div>
    <label class="observed-picker">特色行业分组<select id="city-industry-group"><option value="all">全部城市</option>
      ${Object.entries(cityIndustryGroups).map(([key,value])=>`<option value="${key}"${key===cityIndustries.group?' selected':''}>${value.name}</option>`).join('')}</select></label>
    <p class="profile-caption">按常住人口排序。点标记显示全域就业特色，放大可读地区生产总值及年份。</p>
    <ul class="topic-results">${matching.slice(start,start+cityIndustryPageSize).map(({region,signature,group})=>
      `<li><button type="button" data-industry-city="${region.id}" aria-pressed="${region.id===cityIndustries.focus}">
        <i class="topic-dot" style="--topic-color:${cityIndustryGroups[group].color}"></i><span><strong>${textHTML(region.name)}</strong>
        <small>${signature?signature.short:region.profile?.industry?'未达到特色阈值':'行业数据原表缺失'}</small></span>
        <b>${signature?profileRatio.format(signature.quotient)+' 倍':'—'}</b></button></li>`).join('')}</ul>
    <div class="rank-pages"><button type="button" data-city-industry-page="-1"${cityIndustries.page===0?' disabled':''}>上一页</button>
      <span>${cityIndustries.page+1} / ${pages}</span><button type="button" data-city-industry-page="1"${cityIndustries.page+1>=pages?' disabled':''}>下一页</button></div>
    <p class="profile-caption">特色行业需有至少 100 个样本，占本地样本至少 3%，且为全国行业占比的 1.2 倍以上。</p>
    <p class="profile-caption"><a href="${atlasSources.census.url}" target="_blank" rel="noopener noreferrer">七普分县资料与口径</a></p>
  </section>`;
}

function openIndustryCity(city,locate=false) {
  if (!city) return false;
  const {region}=city;
  if (cityIndustries.group!=='all' && cityIndustries.group!==city.group) cityIndustries.group='all';
  cityIndustries.focus=region.id;
  const index=filteredCityIndustries().indexOf(city);
  cityIndustries.page=Math.floor(index/cityIndustryPageSize);
  if (locate) centerAt(city.x,city.y,Math.max(view.scale,view.min*2.45),false);
  if (panelMode==='industries') renderIndustryCities();
  updateLegend();
  queueDraw();
  const metrics=['population','economy'].map(key=>{
    const spec=indicatorSpecs[key];
    return `<span>${spec.name} · ${indicatorYear(spec,region.level)}
      <strong>${indicatorValue(region.metrics[spec.property],spec,true)}</strong></span>`;
  }).join('');
  byId('industry-city-title').textContent=region.name;
  byId('industry-city-content').innerHTML=`<div class="observed-totals">${metrics}</div>
    ${region.profile?.industry?profileIndustry(region,region.profile):'<p>普查整理表中该地区暂无匹配的行业分项。</p>'}
    ${profileCensusDetails(region.profile)}
    <p>统计范围为${region.level==='province'?'直辖市':'地市'}全域。地图标记使用代表位置。</p>
    <p><a href="${atlasSources.census.url}" target="_blank" rel="noopener noreferrer">七普资料与来源</a></p>
    <button type="button" class="utility-button" data-industry-profile="${region.id}">查看完整地区档案</button>`;
  if (!byId('industry-city').open) byId('industry-city').showModal();
  return true;
}

function withinIndustryCities() {
  setLayer('cityIndustry');
  showPanel('industries');
}

function bindIndustryCities() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#industry-show-panel')) showPanel('industries');
  });
  panelBody.addEventListener('change',event=>{
    if (event.target.id!=='city-industry-group') return;
    cityIndustries.group=event.target.value;
    cityIndustries.focus=null;
    cityIndustries.page=0;
    renderIndustryCities();
    byId('city-industry-group').focus({preventScroll:true});
    updateLegend();
    queueDraw();
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='industries') return;
    const button=event.target.closest('button');
    if (button?.dataset.industryCity) {
      openIndustryCity(cityIndustries.places.find(item=>item.region.id===Number(button.dataset.industryCity)),true);
    }
    if (button?.dataset.cityIndustryPage) {
      cityIndustries.page+=Number(button.dataset.cityIndustryPage);
      renderIndustryCities();
    }
  });
  byId('industry-city').addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (button?.dataset.region) {
      openIndustryCity(cityIndustries.places.find(item=>item.region.id===Number(button.dataset.region)),true);
    }
    if (button?.dataset.industryProfile) {
      byId('industry-city').close();
      selectRegion(button.dataset.industryProfile,true);
    }
  });
}
