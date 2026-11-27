'use strict';

const cropView={year:2020,active:'rice',measure:'area',data:null,levels:new Map(),legends:new Map(),loading:null,error:false,admin:null,adminLoading:null,adminError:false};
const cropYears=[2020,2010];
const cropMeasures={
  area:{name:'收获面积',unit:'公顷'},
  production:{name:'产量',unit:'吨'},
  yield:{name:'单产',unit:'吨/公顷'}
};
const cropColors=['#626852','#89855a','#afa25c','#cfc173','#f2d98f'];
const soilColor='#424d46';
const resourceMissing='#535e60';
const mining={data:null,loading:null,error:false,areas:new Map(),covered:new Set(),pixels:[],hover:null};
const miningLegend=[['#ebae70','已标绘矿业用地']];

function indexCropLevels(levels) {
  const byLevel=new Map();
  for (const level of levels) {
    const rows=new Map();
    for (const entry of level.cells) {
      if (!rows.has(entry[1])) rows.set(entry[1],new Map());
      rows.get(entry[1]).set(entry[0],entry);
    }
    byLevel.set(level.spacingKm,{rows,cells:level.cells});
  }
  return byLevel;
}

function cropSource() {
  return cropView.year===2010?atlasSources.mapspam2010:atlasSources.mapspam;
}

function cropEditionLabel() {
  return `${cropView.year} 年模型估计 · 主要参考期 ${cropView.year===2010?'2009—2011':'2019—2021'} 年`;
}

function setCropYear(year,refresh=true) {
  if (!cropYears.includes(year)||year===cropView.year) return;
  Object.assign(cropView,{year,data:null,admin:null,loading:null,adminLoading:null,error:false,adminError:false});
  cropView.levels.clear();
  cropView.legends.clear();
  if (!refresh) return;
  if (layer==='hex'&&hexView.metric==='crop') { activateCrops(); updateLegend(); queueDraw(); }
  if (byId('crop-options').open) { activateCrops(); renderCropPicker(); }
  if (dashboardActive()&&dashboard.topic==='resources') renderDashboard();
  refreshCropRegionProfile();
}

function activateCrops(retry=false) {
  if (cropView.data||cropView.loading||cropView.error&&!retry) return;
  cropView.error=false;
  const year=cropView.year, suffix=year===2010?'-2010':'';
  const load=loadGzipData('offline-crops'+suffix,`assets/hex-crops${suffix}.bin?v=22`);
  cropView.loading=load;
  load.then(data=>{
    if (cropView.loading!==load) return;
    if (data.version!==1 || data.year!==year || !data.crops.length) throw new Error('作物数据格式无法识别');
    cropView.loading=null;
    cropView.data=data;
    if (!data.crops.some(crop=>crop.code===cropView.active)) cropView.active=data.crops[0].code;
    cropView.levels=indexCropLevels(data.levels);
    cropView.legends.clear();
    if (layer==='hex') updateLegend();
    if (byId('crop-options').open) renderCropPicker();
    if (dashboardActive() && dashboard.topic==='resources') renderDashboard();
    queueDraw();
  }).catch(error=>{
    if (cropView.loading!==load) return;
    cropView.loading=null;
    cropView.error=true;
    if (layer==='hex') updateLegend();
    if (byId('crop-options').open) renderCropPicker();
    console.error(error);
  });
}

function cropIndex() {
  return (cropView.data??cropView.admin)?.crops.findIndex(crop=>crop.code===cropView.active) ?? -1;
}

function cropName() {
  return (cropView.data??cropView.admin)?.crops[cropIndex()]?.name ?? '作物';
}

function cropValue(values,index,measure=cropView.measure) {
  const area=values?.[index*2];
  const production=values?.[index*2+1];
  if (measure==='yield') return Number.isFinite(production) && area>0 ? production/area : null;
  const value=measure==='area'?area:production;
  return Number.isFinite(value)?value:null;
}

function cropValueText(value,measure=cropView.measure) {
  return value==null?'暂无格网估计':`${detailFormat.format(value)} ${cropMeasures[measure].unit}`;
}

function cropDistribution(level) {
  const key=[level?.spacingKm,cropView.active,cropView.measure].join(':');
  if (cropView.legends.has(key)) return cropView.legends.get(key);
  const index=cropIndex();
  const values=(cropView.levels.get(level?.spacingKm)?.cells ?? [])
    .map(row=>cropValue(row[3],index)).filter(value=>value>0).sort((a,b)=>a-b);
  const snap=cropView.measure==='yield'?10:1;
  const breaks=values.length ? [...new Set([.2,.4,.6,.8].map(q=>Math.round(values[Math.floor((values.length-1)*q)]*snap)/snap))]
    .filter(value=>value>0&&value>values[0]&&value<values.at(-1)) : [];
  const items=[[soilColor,'模型值为零']];
  items.push(...breaks.map((value,i)=>[cropColors[i],i===0?`低于 ${cropValueText(value)}`:`${detailFormat.format(breaks[i-1])}–${cropValueText(value)}`]));
  items.push([cropColors.at(-1),breaks.length?`${cropValueText(breaks.at(-1))}及以上`:'正值']);
  items.push([resourceMissing,'无模型值']);
  const distribution={items,breaks,index};
  cropView.legends.set(key,distribution);
  return distribution;
}

function cropBin(value,distribution) {
  if (value==null) return distribution.items.length-1;
  if (value===0) return 0;
  const threshold=distribution.breaks.findIndex(limit=>value<limit);
  return threshold===-1 ? distribution.items.length-2 : threshold+1;
}

function cropHexTooltip(entry,level) {
  const row=cropView.levels.get(level.spacingKm)?.rows.get(entry[1])?.get(entry[0]);
  return `${cropName()} · ${cropMeasures[cropView.measure].name} ${cropValueText(cropValue(row?.[3],cropIndex()))}`;
}

function cropHexDetails(q,r,level) {
  const index=cropIndex();
  const row=cropView.levels.get(level.spacingKm)?.rows.get(r)?.get(q);
  const samples=row?.[4]?.[index] ?? null;
  return `<h3>${cropName()} · ${cropView.year} 年</h3>
    <dl class="detail-lines">
      ${Object.entries(cropMeasures).map(([measure,meta])=>`<div><dt>模型${meta.name}</dt><dd>${cropValueText(cropValue(row?.[3],index,measure),measure)}</dd></div>`).join('')}
      <div><dt>该作物有效源像元</dt><dd>${samples==null?'暂无记录':samples+' 个'}</dd></div>
    </dl>
    <p>MapSPAM 用约 5 角分格网分配农业统计量。收获面积和产量按源像元中心归入当前格点，单产为产量除以收获面积。</p>
    <ul class="metric-sources">${sourceMarkup(cropSource())}</ul>`;
}

function cropYearPicker(attribute='data-crop-year') {
  return `<nav class="analysis-switch" aria-label="作物估算年份">${cropYears.map(year=>
    `<button type="button" ${attribute}="${year}" aria-pressed="${cropView.year===year}">${year} 年</button>`).join('')}</nav>`;
}

function renderCropPicker() {
  const host=byId('crop-options-content');
  const years=cropYearPicker();
  if (!cropView.data) {
    host.innerHTML=`${years}<p role="status">${cropView.error?'暂时无法载入作物格网。':`正在载入 ${cropView.year} 年作物格网。`}</p>
      ${cropView.error?'<button type="button" class="utility-button" data-crop-retry>重试</button>':''}`;
    return;
  }
  host.innerHTML=`${years}<nav class="analysis-switch" aria-label="作物">
    ${cropView.data.crops.map(crop=>`<button type="button" data-crop-code="${textHTML(crop.code)}" aria-pressed="${cropView.active===crop.code}">${textHTML(crop.name)}</button>`).join('')}
    </nav><nav class="analysis-switch" aria-label="作物指标">
    ${Object.entries(cropMeasures).map(([id,meta])=>`<button type="button" data-crop-measure="${id}" aria-pressed="${cropView.measure===id}">${meta.name}</button>`).join('')}
    </nav><p>${cropEditionLabel()}。颜色按所选版次、作物、指标和格网尺度分级。各版模型和输入有变化。</p>
    <ul class="metric-sources">${sourceMarkup(cropSource())}</ul>
    <form method="dialog"><button class="utility-button" type="submit">返回地图</button></form>`;
}

function showCropPicker() {
  activateCrops();
  renderCropPicker();
  byId('crop-options').showModal();
}

function withinCropMap() {
  setHexMetric('crop');
  setLayer('hex');
  showCropPicker();
}

function activateMining() {
  if (mining.loading) return;
  mining.error=false;
  mining.loading=loadGzipData('offline-mining','assets/mining-footprints.bin?v=22').then(data=>{
    if (data.version!==1 || !Array.isArray(data.features)) throw new Error('矿业用地数据格式无法识别');
    mining.data=data;
    mining.data.features.sort((a,b)=>b.area-a.area);
    mining.areas=new Map(data.areas.map(row=>[String(row.id),row.area]));
    mining.covered=new Set(data.coverage.regionIds.map(String));
    if (layer==='mining') updateLegend();
    if (dashboardActive() && dashboard.topic==='resources') renderDashboard();
    queueDraw();
  }).catch(error=>{
    mining.loading=null;
    mining.error=true;
    if (layer==='mining') updateLegend();
    console.error(error);
  });
}

function drawMining() {
  mining.pixels=[];
  if (layer!=='mining' || !mining.data) return;
  const {x,y,scale,width,height}=view;
  const left=-x/scale,right=(width-x)/scale,top=-y/scale,bottom=(height-y)/scale;
  const detailed=scale/view.min>=3.4;
  const clusters=new Set();
  context.save();
  context.lineWidth=.9/scale;
  for (const feature of mining.data.features) {
    const [l,t,r,b]=feature.bounds;
    if (r<left || l>right || b<top || t>bottom) continue;
    const drawPath=detailed && Math.max(r-l,b-t)*scale>=3;
    const hot=mining.hover===feature;
    context.fillStyle=hot?'#ffdfad':'#e5a168';
    context.strokeStyle=hot?'#fff0c1':'#452c21';
    context.globalAlpha=hot?1:.73;
    if (drawPath) {
      feature.shape??=new Path2D(feature.path);
      context.fill(feature.shape,'evenodd');
      context.stroke(feature.shape);
    } else {
      const key=Math.floor((x+feature.x*scale)/8)+','+Math.floor((y+feature.y*scale)/8);
      if (clusters.has(key)) continue;
      clusters.add(key);
      const radius=hot?4:Math.min(3.6,1.8+Math.sqrt(feature.area)*.17);
      context.beginPath();context.arc(feature.x,feature.y,radius/scale,0,Math.PI*2);
      context.fill();context.stroke();
    }
    mining.pixels.push({feature,drawPath});
  }
  context.restore();
}

function hitMining(x,y) {
  if (layer!=='mining' || !mining.data) return null;
  let match=null,distance=(7/view.scale)**2;
  for (const {feature,drawPath} of mining.pixels) {
    const [left,top,right,bottom]=feature.bounds;
    if (drawPath && x>=left && x<=right && y>=top && y<=bottom && context.isPointInPath(feature.shape,x,y,'evenodd')) {
      return feature;
    }
    const d=(x-feature.x)**2+(y-feature.y)**2;
    if (d<distance) { match=feature;distance=d; }
  }
  return match;
}

function hoverMining(feature) {
  if (mining.hover===feature) return;
  mining.hover=feature;
  queueDraw();
}

function miningText(feature) {
  const area=feature.area;
  return area>0&&area<.01?'小于 0.01 平方公里':detailFormat.format(area)+' 平方公里';
}
function openMining(feature) {
  byId('mining-details-content').innerHTML=`<dl class="detail-lines">
    <div><dt>影像期</dt><dd>2019 年</dd></div>
    <div><dt>记录编号</dt><dd>${textHTML(feature.id)}</dd></div>
    <div><dt>地图边界内用地面积</dt><dd>${miningText(feature)}</dd></div></dl>
    <p>用地边界来自卫星影像标绘，可能包含采场、堆场、水池和加工设施。未标绘地点的矿业活动情况未知。</p>
    <ul class="metric-sources">${sourceMarkup(atlasSources.mining)}</ul>`;
  byId('mining-details').showModal();
}

function activateCropAdmin(retry=false) {
  if (cropView.admin||cropView.adminLoading||cropView.adminError&&!retry) return;
  cropView.adminError=false;
  const year=cropView.year, suffix=year===2010?'-2010':'';
  const load=loadGzipData('offline-crop-admin'+suffix,`assets/crop-admin${suffix}.bin?v=22`);
  cropView.adminLoading=load;
  load.then(data=>{
    if (cropView.adminLoading!==load) return;
    if (data.version!==1 || data.year!==year) throw new Error('行政区作物数据格式无法识别');
    cropView.adminLoading=null;
    cropView.admin={crops:data.crops,rows:new Map(data.levels.flatMap(level=>level.regions.map(row=>[String(row[0]),row])))};
    if (dashboardActive() && dashboard.topic==='resources') renderDashboard();
    refreshCropRegionProfile();
  }).catch(error=>{
    if (cropView.adminLoading!==load) return;
    cropView.adminLoading=null;
    cropView.adminError=true;
    if (dashboardActive() && dashboard.topic==='resources') renderDashboard();
    refreshCropRegionProfile();
    console.error(error);
  });
}

function cropRegionProfileMarkup(region) {
  return `<details class="crop-region-profile" id="crop-region-profile" data-region-code="${textHTML(region.id)}">
    <summary>区划作物估计</summary><div id="crop-region-content"></div></details>`;
}

function refreshCropRegionProfile() {
  const profile=byId('crop-region-profile');
  if (!profile?.open) return;
  const host=byId('crop-region-content'), edition=cropView.admin;
  const years=cropYearPicker('data-crop-region-year');
  if (!edition) {
    if (!cropView.adminError) activateCropAdmin();
    host.innerHTML=`${years}<p role="status">${cropView.adminError?'区划作物资料暂不可用。':`正在载入 ${cropView.year} 年区划资料。`}</p>
      ${cropView.adminError?'<button class="utility-button" type="button" data-crop-region-retry>重试</button>':''}`;
    return;
  }
  const row=edition.rows.get(profile.dataset.regionCode);
  host.innerHTML=`${years}<p class="profile-caption">${cropEditionLabel()}<br>${row?`区划内 ${row[1]} 个源像元有配对估计`:'区划内暂无配对源像元'}</p>
    <div class="crop-table-wrap"><table class="crop-region-table"><thead><tr><th scope="col">作物</th><th scope="col">收获面积（公顷）</th>
      <th scope="col">产量（吨）</th><th scope="col">单产（吨/公顷）</th></tr></thead><tbody>
      ${edition.crops.map((crop,index)=>`<tr data-region-crop="${textHTML(crop.code)}"><th scope="row">${textHTML(crop.name)}</th>
        ${Object.keys(cropMeasures).map(measure=>{
          const value=cropValue(row?.[2],index,measure);
          return `<td>${value==null?'—':detailFormat.format(value)}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="profile-caption">收获面积按收获次数累计。空项表示无配对源估计，或收获面积为零时无可算单产。各版模型和输入有变化。</p>
    <ul class="metric-sources">${sourceMarkup(cropSource())}</ul>`;
}

function resourceAdvisorMarkup() {
  const scope=geography.visible;
  const paintRows=(rows,text)=>`<ol class="rail-connections">${rows.slice(0,5).map(([region,value])=>
    `<li><button type="button" data-dashboard-region="${region.id}"><span>${textHTML(region.name)}</span><b>${text(value)}</b></button></li>`).join('')}</ol>`;
  const index=cropIndex();
  const cropRows=scope.map(region=>[region,cropValue(cropView.admin?.rows.get(String(region.id))?.[2],index)])
    .filter(([,value])=>value!=null).sort((a,b)=>b[1]-a[1]);
  const miningRows=scope.map(region=>[region,mining.areas.get(String(region.id))])
    .filter(([,value])=>value!=null).sort((a,b)=>b[1]-a[1]);
  const miningScope=scope.filter(region=>mining.covered.has(String(region.id))).length;
  return `<section class="dash-card dash-objects"><header><h3>${cropName()} · ${cropMeasures[cropView.measure].name}</h3>
    <button type="button" class="dash-source" data-resource-action="crop">作物格网</button></header>
    <p class="dash-card-meta">${cropView.year} 年模型估计 · ${cropRows.length} / ${scope.length} 个地区有源像元</p>
    ${cropRows.length?paintRows(cropRows,value=>cropValueText(value)):`<p class="dash-empty">${cropView.adminError?'行政区作物资料暂不可用。':cropView.admin?'当前范围无可用作物记录。':'正在准备数据。'}</p>`}
    <p class="profile-caption">按源像元中心归入区划，排名仅使用有模型值的地区。</p></section>
    <section class="dash-card dash-objects"><header><h3>已标绘矿业用地</h3>
    <button type="button" class="dash-source" data-resource-action="mining">用地地图</button></header>
    <p class="dash-card-meta">2019 年影像${mining.data?` · ${miningRows.length} / ${miningScope} 个有边界的地区有标绘记录`:''}</p>
    ${miningRows.length?paintRows(miningRows,value=>miningText({area:value})):`<p class="dash-empty">${mining.error?'矿业资料暂不可用。':mining.data?'当前范围暂无标绘记录。':'正在准备数据。'}</p>`}
    <p class="profile-caption">按矿业用地面与行政区边界相交汇总。没有记录的地区，其实际用地情况未知。</p></section>`;
}

function bindResources() {
  byId('legend').addEventListener('click',event=>{
    if (event.target.closest('#crop-show-picker')) showCropPicker();
    if (event.target.closest('#retry-mining')) activateMining();
  });
  byId('crop-options-content').addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-crop-retry')) { activateCrops(true);renderCropPicker();return; }
    if (button.dataset.cropYear) {
      setCropYear(Number(button.dataset.cropYear));
      byId('crop-options-content').querySelector(`[data-crop-year="${cropView.year}"]`)?.focus({preventScroll:true});
      return;
    }
    const {cropCode,cropMeasure}=button.dataset;
    if (cropCode && cropView.data?.crops.some(crop=>crop.code===cropCode)) cropView.active=cropCode;
    else if (cropMeasure && Object.hasOwn(cropMeasures,cropMeasure)) cropView.measure=cropMeasure;
    else return;
    renderCropPicker();
    byId('crop-options-content').querySelector(`[data-${cropCode?'crop-code':'crop-measure'}="${cropCode??cropMeasure}"]`)?.focus({preventScroll:true});
    updateLegend();
    queueDraw();
    if (dashboardActive() && dashboard.topic==='resources') renderDashboard();
  });
  panelBody.addEventListener('toggle',event=>{
    if (event.target.id==='crop-region-profile'&&event.target.open) refreshCropRegionProfile();
  },true);
  panelBody.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (button?.dataset.cropRegionYear) {
      setCropYear(Number(button.dataset.cropRegionYear));
      byId('crop-region-content')?.querySelector(`[data-crop-region-year="${cropView.year}"]`)?.focus({preventScroll:true});
    }
    if (button?.hasAttribute('data-crop-region-retry')) { activateCropAdmin(true);refreshCropRegionProfile(); }
  });
}
