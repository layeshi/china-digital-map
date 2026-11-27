'use strict';

const energyLayers={
  pvTotal:['pv','cumulativeTotal'],
  pvCentralized:['pv','cumulativeCentralized'],
  pvDistributed:['pv','cumulativeDistributed'],
  pvHousehold:['pv','cumulativeHousehold'],
  pvNewTotal:['pv','newTotal'],
  pvNewCentralized:['pv','newCentralized'],
  pvNewDistributed:['pv','newDistributed'],
  pvNewHousehold:['pv','newHousehold'],
  energyTotalConsumption:['monitoring','totalConsumption','actualPct'],
  energyNonHydroConsumption:['monitoring','nonHydroConsumption','actualPct'],
  energyWindUse:['monitoring','windUtilization','2024'],
  energySolarUse:['monitoring','photovoltaicUtilization','2024']
};
const energyLabels={pv:'光伏装机',monitoring:'消纳与利用率',plants:'历史电厂'};
const powerFuels={
  Coal:['煤电','#d5ab83'],Hydro:['水电','#8ac5d7'],Wind:['风电','#9fd1c5'],Solar:['太阳能','#f2cc71'],
  Gas:['天然气','#d3aedf'],Nuclear:['核能','#e8a997'],Oil:['石油','#b7bba8'],Geothermal:['地热','#eeb5ad']
};
const energy={data:null,loading:null,error:false,focus:null,plants:[],results:[],pixels:[],page:0,fuel:'all',minimum:0,query:'',
  last:{pv:'pvTotal',monitoring:'energyTotalConsumption'}};
const powerPageSize=18;
const isEnergyLayer = key => key==='powerPlants' || Object.hasOwn(energyLayers,key);
const energyMode = () => energyLayers[layer]?.[0]??'plants';
const energyValue=(key,record)=>{
  const [,field,sub]=energyLayers[key];
  return sub?record?.[field]?.[sub]:record?.[field];
};

function activateEnergy() {
  if (energyMode()==='plants') {
    if (typeof energy.focus!=='string') energy.focus=null;
    initializeCivil();
    preparePowerPlants();
    return;
  }
  if (typeof energy.focus!=='number') energy.focus=null;
  energy.last[energyMode()]=layer;
  if (energy.data || energy.loading) return;
  energy.error=false;
  energy.loading=loadGzipData('offline-energy','assets/energy.bin?v=38').then(data=>{
    energy.data=data;
  }).catch(()=>{
    energy.error=true;
  }).finally(()=>{
    energy.loading=null;
    if (panelMode==='energy' && isEnergyLayer(layer)) renderEnergyPanel();
  });
}

function preparePowerPlants() {
  if (!civil.data || energy.plants.length) return;
  energy.plants=civil.points.filter(item=>item.kind==='power');
  filterPowerPlants();
}

function filterPowerPlants() {
  const q=energy.query.trim().toLowerCase();
  energy.results=energy.plants.filter(item=>(energy.fuel==='all' || item.fuel===energy.fuel)
    && item.weight>=energy.minimum && (!q || item.name.toLowerCase().includes(q)));
  if (!energy.results.some(item=>item.id===energy.focus)) energy.focus=null;
}

function withinEnergyLayer(next) {
  if (next!=='powerPlants' && (geography.level!=='province'||geography.parent)) resetNational();
  setLayer(next);
  showPanel('energy');
}

function powerPlantLegend() {
  const name=energy.fuel==='all'?'圆点颜色表示能源类型':powerFuels[energy.fuel][0];
  const color=energy.fuel==='all'?'#e7c287':powerFuels[energy.fuel][1];
  return [[color,name],['#87acaa','圆点大小表示名义装机']];
}

function drawEnergyPlants() {
  if (layer!=='powerPlants') return;
  const {x,y,width,height,scale,min}=view;
  const span=scale/min>3?13:23;
  const occupied=new Set();
  const focus=energy.results.find(item=>item.id===energy.focus);
  const points=focus?[focus,...energy.results.filter(item=>item!==focus)]:energy.results;
  energy.pixels=[];
  context.save();
  for (const item of points) {
    const px=x+item.position[0]*scale,py=y+item.position[1]*scale;
    if (px<0||py<0||px>width||py>height) continue;
    const cell=Math.floor(px/span)+','+Math.floor(py/span);
    if (occupied.has(cell)) continue;
    occupied.add(cell);
    const radius=item===focus?9:Math.max(3,Math.min(8,2+Math.sqrt(item.weight)/11));
    energy.pixels.push({item,px,py});
    context.beginPath();
    context.arc(px,py,radius,0,2*Math.PI);
    context.fillStyle=powerFuels[item.fuel]?.[1]??'#dbcead';
    context.globalAlpha=item===focus?1:.86;
    context.fill();
    context.strokeStyle=item===focus?'#fff1b3':'#152729';
    context.lineWidth=item===focus?2:1.15;
    context.stroke();
  }
  context.restore();
}

function hitEnergyPlant(point) {
  if (layer!=='powerPlants') return null;
  let item=null,distance=110;
  for (const record of energy.pixels) {
    const d=(record.px-point.x)**2+(record.py-point.y)**2;
    if (d<distance) { item=record.item;distance=d; }
  }
  return item;
}

function openEnergyPlant(item,locate=false) {
  if (!item) return;
  energy.focus=item.id;
  if (locate) centerAt(...item.position,Math.max(view.scale,view.min*2.45),false);
  for (const row of panelBody.querySelectorAll('[data-energy-plant]')) row.setAttribute('aria-pressed',String(row.dataset.energyPlant===item.id));
  queueDraw();
  openCivilObject(item);
}

function renderPowerPlants() {
  if (!civil.data) return `<p role="status">${civil.error?'电厂名录暂不可用。':'正在载入电厂名录。'}</p>`;
  const finish=Math.max(1,Math.ceil(energy.results.length/powerPageSize));
  energy.page=Math.max(0,Math.min(finish-1,energy.page));
  const start=energy.page*powerPageSize;
  const capacity=energy.results.reduce((sum,row)=>sum+row.weight,0);
  return `<div class="energy-filters"><label class="observed-picker">能源类型<select id="energy-fuel"><option value="all">全部能源</option>
     ${Object.entries(powerFuels).map(([key,[name]])=>`<option value="${key}"${energy.fuel===key?' selected':''}>${name}</option>`).join('')}</select></label>
    <label class="observed-picker">最小装机（兆瓦）<input id="energy-min" type="number" min="0" step="any" value="${energy.minimum}"></label></div>
    <form id="energy-power-search" class="energy-search"><label class="observed-picker">设施名称<input type="search" id="energy-query" maxlength="60" value="${textHTML(energy.query)}"></label>
      <button type="submit" class="utility-button">筛选</button></form>
    <div class="observed-totals"><span>清单中的匹配设施<strong>${profilePopulation.format(energy.results.length)} 处</strong></span>
       <span>匹配设施名义装机合计<strong>${formatCivil(capacity,'兆瓦')}</strong></span></div>
    <p class="profile-caption">世界资源研究所 2021 年发布的历史清单。缩小时每个屏幕格只绘一处代表设施，合计按全部符合条件的清单记录计算。</p>
    <ul class="topic-results">${energy.results.slice(start,start+powerPageSize).map(item=>`<li><button type="button" data-energy-plant="${textHTML(item.id)}" aria-pressed="${item.id===energy.focus}">
      <i class="topic-dot" style="--topic-color:${powerFuels[item.fuel]?.[1]??'#dbcead'}"></i><span><strong>${textHTML(item.name)}</strong><small>${powerFuels[item.fuel]?.[0]??textHTML(item.fuel)}</small></span>
      <b>${formatCivil(item.weight,'兆瓦')}</b></button></li>`).join('')}</ul>
    <div class="rank-pages"><button type="button" data-energy-page="-1"${energy.page===0?' disabled':''}>上一页</button>
      <span>${energy.page+1} / ${finish}</span><button type="button" data-energy-page="1"${energy.page+1>=finish?' disabled':''}>下一页</button></div>
    ${!energy.results.length?'<p class="profile-caption">没有符合条件的设施。</p>':''}
    <p class="profile-caption"><a href="${civilPowerSource}" target="_blank" rel="noopener noreferrer">全球发电设施数据库 · CC BY 4.0</a></p>`;
}

function renderEnergyStats(data) {
  const active=energyMode(), spec=indicatorSpecs[layer];
  const value=record=>energyValue(layer,record);
  const fmt=v=>v==null?'原表空白':indicatorValue(v,spec);
  const rows=Object.entries(data.rows).filter(([id])=>id!=='100000').sort((a,b)=>(value(b[1])??-Infinity)-(value(a[1])??-Infinity));
  return `<label class="observed-picker">统计指标<select id="energy-indicator">
    ${Object.keys(energyLayers).filter(id=>energyLayers[id][0]===active).map(id=>
      `<option value="${id}"${layer===id?' selected':''}>${indicatorSpecs[id].name}</option>`).join('')}</select></label>
    <div class="observed-totals"><span>全国 · ${spec.name}<strong>${fmt(value(data.rows['100000']))}</strong></span></div>
    <p class="profile-caption">${active==='pv'?'户用光伏为分布式的子项。原表少数新增数含统计修正。':
      '点击省份查看实际消纳、目标和风电光伏利用率。内蒙古利用率分蒙西、蒙东列报。'}</p>
    <ul class="topic-results">${rows.map(([id,row])=>`<li><button type="button" data-energy-province="${id}" aria-pressed="${Number(id)===energy.focus}">
      <span><strong>${textHTML(getRegion(id).name)}</strong></span><b>${fmt(value(row))}</b></button></li>`).join('')}</ul>
    <p class="profile-caption"><a href="${data.source.url}" target="_blank" rel="noopener noreferrer">${textHTML(data.source.title)}</a></p>`;
}

function renderEnergyPanel() {
  const mode=energyMode(), data=energy.data?.[mode];
  panelBody.innerHTML=`<section class="explorer-panel atlas-topic-panel">
    <div class="explorer-heading"><div><h2>电力与可再生能源</h2><p>${mode==='pv'?'2026 年前三季度 · 国家能源局':
      mode==='monitoring'?'2024 年 · 国家能源局':'世界资源研究所 · 2021 年发布'}</p></div></div>
    <nav class="analysis-switch" aria-label="电力数据">${Object.entries(energyLabels).map(([key,name])=>
      `<button type="button" data-energy-mode="${key}" aria-pressed="${mode===key}">${name}</button>`).join('')}</nav>
    ${mode==='plants'?renderPowerPlants():data?renderEnergyStats(data):energy.error?
      '<p>能源统计暂不可用。</p><button type="button" class="utility-button" id="energy-retry">重试</button>':
      '<p role="status">正在载入能源统计。</p>'}
    </section>`;
  const searchForm=byId('energy-power-search');
  searchForm?.addEventListener('submit',event=>{
    event.preventDefault();
    energy.query=byId('energy-query').value.trim();
    energy.page=0;
    filterPowerPlants();
    renderEnergyPanel();
    byId('energy-query').focus({preventScroll:true});
    queueDraw();
  });
}

function openEnergyProvince(region,locate=false) {
  if (region?.level!=='province') return false;
  const mode=energyMode(), dataset=energy.data?.[mode];
  const row=dataset?.rows[region.id];
  if (!row) return false;
  energy.focus=region.id;
  for (const button of panelBody.querySelectorAll('[data-energy-province]')) button.setAttribute('aria-pressed',String(Number(button.dataset.energyProvince)===region.id));
  if (locate) fitRegion(region,.66,false);
  const number=(value,unit)=>value==null?'原表空白':formatCivil(value,unit);
  const photovoltaicRows=mode==='pv'?Object.entries(energyLayers).filter(([,spec])=>spec[0]==='pv').map(([key])=>
    [indicatorSpecs[key].name,number(energyValue(key,row),'万千瓦')]):[];
  let content='';
  if (mode==='pv') content=energyDetailRows(photovoltaicRows);
  if (mode==='monitoring') {
    const consumption=[['totalConsumption','可再生能源电力消纳'],['nonHydroConsumption','非水可再生电力消纳']].map(([key,name])=>{
      const v=row[key];
      return `<section><h3>${name}</h3>${energyDetailRows([['实际完成',number(v.actualPct,'%')],
         ['同比变动',number(v.yoyPp,'百分点')],['最低责任权重',number(v.minimumPct,'%')],
         ['超过最低权重',number(v.aboveMinimumPp,'百分点')],...(v.assessmentText?[['考核说明',v.assessmentText]]:[])])}</section>`;
    }).join('');
    const areas=region.id===150000?Object.values(dataset.gridAreas):[{...row,sourceName:region.name}];
    const rates=areas.map(area=>`<section><h3>${textHTML(area.sourceName)}风光利用率</h3>${energyDetailRows(
      ['2023','2024'].flatMap(year=>[['风电 '+year+' 年',number(area.windUtilization?.[year],'%')],
        ['光伏 '+year+' 年',number(area.photovoltaicUtilization?.[year],'%')]]))}</section>`).join('');
    const demonstration=row.demonstrationConsumption;
    const demo=demonstration?`<h3>示范省区消纳电量</h3>${energyDetailRows([
      ['可再生能源电力',number(demonstration.totalHundredMillionKWh,'亿千瓦时')],
      ['非水可再生能源电力',number(demonstration.nonHydroHundredMillionKWh,'亿千瓦时')]])}`:'';
    content=consumption+rates+demo;
  }
  byId('energy-detail-title').textContent=`${region.name} · ${energyLabels[mode]}`;
  byId('energy-detail-content').innerHTML=content+`<ul>${dataset.notes.map(note=>`<li>${textHTML(note)}</li>`).join('')}</ul>
    <p><a href="${dataset.source.url}" target="_blank" rel="noopener noreferrer">${textHTML(dataset.source.title)}</a></p>`;
  if (!byId('energy-detail').open) byId('energy-detail').showModal();
  return true;
}

function energyDetailRows(rows) {
  return `<dl class="detail-lines">${rows.map(([name,value])=>`<div><dt>${textHTML(name)}</dt><dd>${textHTML(value)}</dd></div>`).join('')}</dl>`;
}

function bindEnergy() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#energy-show-panel')) showPanel('energy');
  });
  panelBody.addEventListener('change',event=>{
    const {id,value}=event.target;
    if (id==='energy-indicator') {
      withinEnergyLayer(value);
      byId(id)?.focus({preventScroll:true});
    }
    if (id==='energy-fuel'||id==='energy-min') {
      if (id==='energy-fuel') energy.fuel=value;
      else energy.minimum=Math.max(0,event.target.valueAsNumber||0);
      energy.page=0;
      filterPowerPlants();
      renderEnergyPanel();
      byId(id).focus({preventScroll:true});
      updateLegend();
      queueDraw();
    }
  });
  panelBody.addEventListener('click',event=>{
    if (panelMode!=='energy') return;
    const button=event.target.closest('button');
    if (!button) return;
    const {energyMode:mode,energyPlant:plant,energyPage:page,energyProvince:province}=button.dataset;
    if (mode) {
      const target=mode==='plants'?'powerPlants':energy.last[mode];
      if (target!==layer) withinEnergyLayer(target);
      panelBody.querySelector(`[data-energy-mode="${mode}"]`)?.focus({preventScroll:true});
    }
    if (plant) openEnergyPlant(energy.results.find(item=>item.id===plant),true);
    if (province) openEnergyProvince(getRegion(province),true);
    if (page) {
      energy.page+=Number(page);
      renderEnergyPanel();
    }
    if (button.id==='energy-retry') {
      activateEnergy();
      renderEnergyPanel();
    }
  });
}

function energyMetricNote(key) {
  if (energyLayers[key][0]==='pv') return '采用国家能源局省级表的并网容量，单位万千瓦。户用光伏是分布式的子项，部分新增值包含统计修正。';
  if (key.endsWith('Consumption')) return '分子为统计范围内的可再生能源电力消纳量，分母为全社会用电量。具体消纳及责任权重范围见原报告。';
  return '采用国家能源局公布的 2024 年风电或光伏发电利用率。内蒙古原表分蒙西、蒙东列报，保留全区空值。';
}
