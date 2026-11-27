'use strict';

const climateModes = {
  temperatureC:{label:'平均气温',annual:'annualTemperatureC',unit:'℃',bounds:[5,12,18,23],
    colors:['#8fc9ef','#9ed2cd','#d5d899','#e7bb7d','#ec947b']},
  precipitationMm:{label:'降水量',annual:'annualPrecipitationMm',unit:'毫米',bounds:[300,700,1100,1700],
    colors:['#d0c496','#add3b7','#8bccc8','#7cb8e9','#adadf4']}
};
const climate = {mode:'temperatureC',focus:null,points:[],data:null,loading:null,error:null};
const climateNumber = new Intl.NumberFormat('zh-CN',{minimumFractionDigits:1,maximumFractionDigits:1});
const climateValue = (value, mode) => value==null?'暂无数据':`${climateNumber.format(value)} ${mode.unit}`;
const climateMode = () => climateModes[climate.mode];
const climateColor = value => {
  const {bounds,colors} = climateMode();
  return colors[bounds.filter(bound => value>=bound).length];
};

function activateClimate() {
  if (climate.data || climate.loading) return;
  climate.error=null;
  climate.loading=loadGzipData('offline-climate','assets/city-climate.bin?v=23').then(data => {
    climate.data=data;
    climate.points=data.cities.map(city => {
      const position=atlas.cities.find(marker=>marker.name===city.name) ?? getRegion(city.id);
      return {...city,x:position.x,y:position.y};
    });
    if (!climate.points.some(city=>city.id===climate.focus)) climate.focus=null;
  }).catch(error => {
    climate.error=error;
  }).finally(() => {
    climate.loading=null;
    if (layer==='climate') {
      updateLegend();
      if (panelMode==='climate') renderPanel();
      queueDraw();
    }
  });
}

function climateLegend() {
  const mode=climateMode();
  const values=mode.bounds.map(value=>`${value} ${mode.unit}`);
  return {
    title:climate.error?'气象资料暂不可用':climate.data?`2024 年 · ${mode.label}`:'正在载入气象资料',
    items:[`＜${values[0]}`,...values.slice(1).map((value,i)=>`${values[i]}–${value}`),`≥${values.at(-1)}`]
      .map((label,i)=>[mode.colors[i],label])
  };
}

function drawClimatePoints() {
  if (layer!=='climate' || !climate.data) return;
  const mode=climateMode();
  const focus=climate.points.find(city=>city.id===climate.focus);
  for (const city of [...climate.points.filter(city=>city!==focus),...(focus?[focus]:[])]) {
    const x=view.x+city.x*view.scale, y=view.y+city.y*view.scale;
    if (x<0 || x>view.width || y<0 || y>view.height) continue;
    context.beginPath();
    context.arc(x,y,city===focus?7:4.7,0,Math.PI*2);
    context.fillStyle=climateColor(city[mode.annual]);
    context.strokeStyle=city===focus?'#fff4cb':'#142725';
    context.lineWidth=city===focus?2.2:1.7;
    context.fill();
    context.stroke();
    if (city===focus || view.scale>view.min*1.8) {
      context.font='600 11px system-ui,sans-serif';
      context.lineWidth=3;
      context.strokeStyle='#142725';
      context.fillStyle='#fff1cd';
      context.strokeText(city.name,x+8,y+4);
      context.fillText(city.name,x+8,y+4);
    }
  }
}

function hitClimate(point) {
  if (layer!=='climate') return null;
  let best=null, distance=11;
  for (const city of climate.points) {
    const d=Math.hypot(point.x-view.x-city.x*view.scale,point.y-view.y-city.y*view.scale);
    if (d<distance) { best=city; distance=d; }
  }
  return best;
}

function climateTip(city) {
  const mode=climateMode();
  return `${city.name} · ${mode.label} ${climateValue(city[mode.annual],mode)}`;
}

function climateChart(city,key) {
  const values=city[key], mode=climateModes[key];
  const min=Math.min(0,...values.filter(Number.isFinite));
  const max=Math.max(1,...values.filter(Number.isFinite));
  const pct=value=>(value-min)*100/(max-min);
  return `<figure class="climate-figure"><figcaption>${mode.label}（${mode.unit}）</figcaption>
    <div class="climate-bars" aria-hidden="true" style="--baseline:${pct(0)}%;--bar-color:${mode.colors[2]}">
    ${values.map((value,i)=>`<div class="climate-month" title="${i+1} 月 · ${climateValue(value,mode)}"><span>${value==null?'—':climateNumber.format(value)}</span>
      <div>${value==null?'':`<i style="--low:${pct(Math.min(0,value))}%;--height:${pct(Math.max(0,value))-pct(Math.min(0,value))}%"></i>`}</div><span>${i+1}月</span></div>`).join('')}</div></figure>`;
}

function openClimateCity(city,locate=false) {
  if (!city) return false;
  climate.focus=city.id;
  if (locate) centerAt(city.x,city.y,Math.max(view.scale,view.min*1.6),false);
  if (panelMode==='climate') {
    for (const button of panelBody.querySelectorAll('[data-climate-city]')) {
      button.setAttribute('aria-pressed',String(Number(button.dataset.climateCity)===city.id));
    }
  }
  queueDraw();
  const {temperature,precipitation}=climate.data.source;
  byId('climate-detail-title').textContent=`${city.name} · 2024 年逐月气象`;
  const cityValues=(key)=>climateValue(city[climateModes[key].annual],climateModes[key]);
  byId('climate-detail-content').innerHTML=`<div class="observed-totals">
    <span>年平均气温<strong>${cityValues('temperatureC')}</strong></span>
    <span>全年降水量<strong>${cityValues('precipitationMm')}</strong></span></div>
    ${climateChart(city,'temperatureC')}${climateChart(city,'precipitationMm')}
    <details><summary>查看逐月数值</summary><table class="profile-table">
      <thead><tr><th scope="col">月份</th><th scope="col">平均气温（℃）</th><th scope="col">降水量（毫米）</th></tr></thead>
      <tbody>${climate.data.months.map((month,i)=>`<tr><th scope="row">${month} 月</th><td>${city.temperatureC[i]==null?'—':climateNumber.format(city.temperatureC[i])}</td><td>${city.precipitationMm[i]==null?'—':climateNumber.format(city.precipitationMm[i])}</td></tr>`).join('')}</tbody></table></details>
    <p>记录采用原表主要城市统计口径。地图标记使用城市代表位置。</p><ul>
    ${[temperature,precipitation].map(source=>sourceMarkup({name:source.title,url:source.url,owner:'国家统计局《中国统计年鉴 2025》'})).join('')}</ul>`;
  if (!byId('climate-detail').open) byId('climate-detail').showModal();
  return true;
}

function renderClimatePanel() {
  const mode=climateMode();
  const points=[...climate.points].sort((a,b)=>b[mode.annual]-a[mode.annual]);
  panelBody.innerHTML=`<section class="explorer-panel history-panel"><div class="explorer-heading"><div>
    <h2>城市气象</h2><p>2024 年 · ${climate.data?`${points.length} 个主要城市`:'中国统计年鉴'}</p></div></div>
    <nav class="analysis-switch" aria-label="气象指标">${Object.entries(climateModes).map(([key,item])=>
      `<button type="button" data-climate-mode="${key}" aria-pressed="${climate.mode===key}">${item.label}</button>`).join('')}</nav>
    ${climate.error?'<p>气象资料暂不可用。</p><button type="button" class="utility-button" data-climate-retry>重试</button>':
      !climate.data?'<p role="status">正在载入气象资料。</p>':`<p class="profile-caption">点选城市查看 12 个月的气温和降水。</p>
      <ul class="rail-connections">${points.map(city=>`<li><button type="button" data-climate-city="${city.id}" aria-pressed="${city.id===climate.focus}"><span>${city.name}</span><b>${climateValue(city[mode.annual],mode)}</b></button></li>`).join('')}</ul>`}
    </section>`;
}

function withinClimateLayer() {
  if (layer!=='climate') setLayer('climate');
  showPanel('climate');
}

function bindClimate() {
  byId('legend').addEventListener('click',event => {
    if (event.target.closest('#climate-show-panel')) withinClimateLayer();
  });
  panelBody.addEventListener('click',event => {
    if (panelMode!=='climate') return;
    const button=event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-climate-retry')) {
      activateClimate();
      renderClimatePanel();
    }
    const mode=button.dataset.climateMode;
    if (Object.hasOwn(climateModes,mode)) {
      climate.mode=mode;
      renderClimatePanel();
      panelBody.querySelector(`[data-climate-mode="${mode}"]`)?.focus({preventScroll:true});
      updateLegend();
      queueDraw();
    }
    if (button.dataset.climateCity) {
      const city=climate.points.find(item=>String(item.id)===button.dataset.climateCity);
      openClimateCity(city,true);
    }
  });
}
