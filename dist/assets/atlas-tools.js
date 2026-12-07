'use strict';

const atlasSources = { ...regionalCore.sources };

const indicatorNotes = regionalCore.notes;

function sourcesForIndicator(indicator,level,rows) {
  const prop=indicatorSpecs[indicator].property;
  const matched=rows.filter(row=>Number.isFinite(row.metrics[prop]));
  const rule = regionalCore.sourceRules[indicator];
  if (rule) return regionalSourceIds(rule, level, matched, prop);
  const local=matched.filter(row=>row.localSources?.[prop]);
  const references=new Set(local.map(row=>row.localSources[prop]));
  if (registeredGroups[indicatorSpecs[indicator].group]) return [...references];
  if (isImpactLayer(indicator) || isEnergyLayer(indicator) || isKnowledgeLayer(indicator) || isPublicServiceLayer(indicator)) return [...references];
  return ['census'];
}

function sourceMarkup(source) {
  return `<li><a href="${textHTML(source.url)}" target="_blank" rel="noopener noreferrer">${textHTML(source.name)}</a><small>${textHTML(source.owner)}</small></li>`;
}

function openIndicatorSource(key,level = geography.level,id = null) {
  const meta=indicatorSpecs[key];
  if (!meta) return;
  const points=isTransportPointLayer(key);
  const nationwide=points?transportPointRegions(key):geography.byLevel.get(level);
  const visible=points||level!==geography.level?nationwide:geography.visible;
  const region=id==null?null:getRegion(id);
  const sourceRows=region?[region]:visible;
  const nationwideCount = !points && !['agricultureJobs','knowledgeJobs'].includes(key) && geography.coverage?.[level];
  const count=rows=>rows===nationwide && nationwideCount ? (nationwideCount[meta.property]??0) :
    rows.filter(row=>Number.isFinite(row.metrics[meta.property])).length;
  const title=points?'统计城市':visible===nationwide?'全国':geographyName();
  const scopeLabel=points?'点位':levelLabels[level];
  byId('indicator-source-title').textContent=meta.name;
  byId('indicator-source-content').innerHTML=`<dl class="detail-lines">
    <div><dt>时间或口径</dt><dd>${indicatorYear(meta,level)}</dd></div><div><dt>数据单位</dt><dd>${meta.unit||'比值'}</dd></div>
    <div><dt>${title} · ${scopeLabel}覆盖</dt><dd>${count(visible)} / ${visible.length} 有数据</dd></div>
    ${visible!==nationwide?`<div><dt>全国 · ${levelLabels[level]}覆盖</dt><dd>${count(nationwide)} / ${nationwide.length} 有数据</dd></div>`:''}</dl>
    <h3>计算口径</h3><p>${registeredGroups[meta.group]?.note??indicatorNotes[key]??(isKnowledgeLayer(key)?knowledgeMetricNote(key):isPublicServiceLayer(key)?publicServiceMetricNote(key):'沿用原表公布的省级及全国统计值和单位。空白记为缺失，保留印刷的零。各项损失统计口径见原表。')}</p>
    <h3>来源</h3>${sourceRows.some(row=>Number.isFinite(row.metrics[meta.property]))?
      `<ul class="metric-sources">${sourcesForIndicator(key,level,sourceRows).filter(source=>atlasSources[source]).map(source=>sourceMarkup(atlasSources[source])).join('')}</ul>`:
      '<p>选定范围内暂无匹配记录。</p>'}`;
  byId('indicator-source').showModal();
}

function downloadFile(blob,name) {
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download=name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function sharedViewURL() {
  const url=new URL(location.href);
  const state=new URLSearchParams();
  const center=worldAt(view.width/2,view.height/2);
  state.set('map','1');
  if(panelMode==='ranking'&&rankCommonFamily && AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[geography.rankingLayer]===rankCommonFamily)state.set('commonYears','1');
  state.set('level',geography.level);
  if (geography.parent) state.set('scope',geography.parent.id);
  if (layer!=='terrain' || advisorCouncilVisible()) state.set('layer',layer);
  if (layer==='hex' && hexView.metric==='population') state.set('hexMetric','population');
  if (layer==='hex' && hexView.metric==='crop') {
    state.set('hexMetric','crop');
  }
  const cropRegionOpen=panelMode==='details'&&byId('crop-region-profile')?.open;
  if (cropRegionOpen) state.set('cropRegion','1');
  if ((layer==='hex'&&hexView.metric==='crop')||cropRegionOpen||(dashboardActive()&&dashboard.topic==='resources')) {
    if (cropView.year!==2020) state.set('cropYear',cropView.year);
    state.set('crop',cropView.active);
    state.set('cropMeasure',cropView.measure);
  }
  if (isPublicServiceLayer(layer)) {
    if (publicServiceSelection.focus!==null) state.set('publicServiceFocus',publicServiceSelection.focus);
    const profile=publicServiceSelection.data[publicServiceMode()]?.nationalCommodities;
    if (profile&&panelMode==='publicServices'&&byId('national-commodities')?.open) {
      const selected=nationalCommoditySelection(profile);
      state.set('commodityYear',selected.year);
      state.set('commodityMetric',selected.column.key);
    }
  }
  if (layer==='universityResearch') {
    state.set('universityYear',universityResearch.year);
    state.set('universityMetric',universityResearch.metric);
    if (universityResearch.focus!==null) state.set('universityFocus',universityResearch.focus);
  }
  if (isKnowledgeLayer(layer)) {
    if (knowledge.focus!==null) state.set('knowledgeFocus',knowledge.focus);
    if (layer==='knowledgeSites') {
      if (knowledge.group!=='all') state.set('siteGroup',knowledge.group);
      if (knowledge.query) state.set('siteQuery',knowledge.query);
      if (knowledge.page) state.set('sitePage',knowledge.page);
    }
  }
  if (layer==='cityIndustry') {
    state.set('industryGroup',cityIndustries.group);
    if (cityIndustries.focus!=null) state.set('industryCity',cityIndustries.focus);
    if (cityIndustries.page) state.set('industryPage',cityIndustries.page);
  }
  if (isUrbanLayer()) {
    state.set('urbanMetric',urbanState.metric);
    if (urbanState.index) state.set('urbanYear',urbanState.year);
    if (urbanState.province!=='all') state.set('urbanProvince',urbanState.province);
    if (urbanState.query) state.set('urbanQuery',urbanState.query);
    if (urbanState.focus) state.set('urbanFocus',urbanState.focus);
  }
  if (isEnergyLayer(layer)) {
    if (energy.focus!==null) state.set('energyFocus',energy.focus);
    if (layer==='powerPlants') {
      if (energy.fuel!=='all') state.set('fuel',energy.fuel);
      if (energy.minimum!==0) state.set('powerMin',energy.minimum);
      if (energy.query) state.set('powerQuery',energy.query);
      if (energy.page) state.set('powerPage',energy.page);
    }
  }
  if (layer==='climate') {
    state.set('climateMode',climate.mode);
    if (climate.focus!=null) state.set('climateCity',climate.focus);
  }
  if (isImpactLayer(layer)) {
    state.set('annualImpact',impact.annualLayer);
    if (impact.focus!=null) state.set('impactCase',impact.focus);
    if (impact.province!=null) state.set('impactProvince',impact.province);
    if (layer==='disasterArchive') {
      if (impact.archiveTable) state.set('archiveTable',impact.archiveTable);
      if (impact.archiveMetric) state.set('archiveMetric',impact.archiveMetric);
      state.set('archiveYear',impact.archiveYear);
    }
  }
  if (layer==='freightRoads') {
    state.set('freightRoadMetric',freightRoads.metric);
    state.set('freightRoadProvince',freightRoads.province);
    if (freightRoads.city!=='all') state.set('freightRoadCity',freightRoads.city);
    if (freightRoads.district!=='all') state.set('freightRoadDistrict',freightRoads.district);
    if (freightRoads.focus) state.set('freightRoadFocus',freightRoads.focus);
    if (freightRoads.page) state.set('freightRoadPage',freightRoads.page);
  }
  if (layer==='surfaceWater') {
    state.set('waterYear',surfaceWater.year);
    state.set('waterMode',surfaceWater.mode);
    if (surfaceWater.mode==='samples') state.set('waterDate',surfaceWater.date);
    if (surfaceWater.mode==='stations') {
      state.set('waterStationYear',waterStations.year);
      if (waterStations.month) state.set('waterStationMonth',waterStations.month);
      if (waterStations.metric) state.set('waterStationMetric',waterStations.metric);
      if (waterStations.city!=='all') state.set('waterStationCity',waterStations.city);
      if (waterStations.query) state.set('waterStationQuery',waterStations.query);
    }
    if (surfaceWater.mode==='poyang') {
      state.set('poyangYear',poyangStudy.year);
      state.set('poyangMetric',poyangStudy.metric);
      if (poyangStudy.depth!=='all') state.set('poyangDepth',poyangStudy.depth);
    }
    if (surfaceWater.mode==='poyangFlood') {
      state.set('floodYear',floodStudy.year);
      state.set('floodMetric',floodStudy.metric);
      if (floodStudy.query) state.set('floodQuery',floodStudy.query);
    }
    if (isLakeSurveyMode(surfaceWater.mode)) {
      const study=lakeSurveyState(), prefix=study===gloriaStudy?'gloria':'survey';
      state.set(prefix+'Lake',study.waterbody);
      state.set(prefix+'Year',study.year);
      state.set(prefix+'Metric',study.metric);
      if (study.query) state.set(prefix+'Query',study.query);
      if (study.date!=='all') state.set(prefix+'Date',study.date);
    }
    if (surfaceWater.focus) state.set('waterFocus',surfaceWater.focus);
  }
  if (legendBand!==null) state.set('band',legendBand);
  if (legendRange) state.set('values',legendRange.join(','));
  if (sidebar.hidden) state.set('closed','1');
  if (selected?.type==='region') state.set('region',selected.index);
  if (selected?.type==='city') state.set('city',atlas.cities[selected.index].name);
  if (cityViewState.active) {
    state.set('cityView','1');
    if (cityViewState.tab!=='citizens') state.set('cityTab',cityViewState.tab);
    if (cityViewState.tab==='compare' && cityViewState.peerId!==null) state.set('cityPeer',cityViewState.peerId);
  }
  if (!sidebar.hidden && ['details','cityView'].includes(panelMode) && cityArchive.region===selectedRegion()?.id && cityArchive.focus) {
    state.set('cityKind',cityArchive.focus.kind);
    state.set('cityPoint',cityArchive.focus.id);
  }
  if (!citiesOn) state.set('cities','0');
  if (strategyObjectsHidden) state.set('objectsOff','1');
  if (civil.active.size) state.set('objects',[...civil.active].join(','));
  if (civil.disabled.size) state.set('hideObjects',[...civil.disabled].join(','));
  if (layer==='airRoutes') {
    if (airRouteState.focus!==null) state.set('airRoute',airRouteState.focus);
    if (airRouteState.metric!=='passengers') state.set('airMetric',airRouteState.metric);
    if (airRouteState.scope!=='songshan') state.set('airScope',airRouteState.scope);
    if (airRouteState.scope==='songshan' && airRouteState.year!==2025) state.set('airYear',airRouteState.year);
    if (airRouteState.scope==='rail-freight') {
      if (airRouteState.railRegion) state.set('railFreightRegion',airRouteState.railRegion);
      if (airRouteState.railPartner) state.set('railFreightPartner',airRouteState.railPartner);
      if (airRouteState.railDirection==='in') state.set('railFreightDirection','in');
      if (airRouteState.railYear!==2024) state.set('railFreightYear',airRouteState.railYear);
    }
    const dataset=airRouteDataset();
    if (dataset?.periods&&airRouteState.periodKey!==dataset.defaultPeriod) {
      state.set(dataset.pointsOnly?'portPeriod':dataset.flowPorts?'containerPeriod':'ferryPeriod',airRouteState.periodKey);
    }
    if (dataset?.flowPorts&&airRouteState.containerPort) state.set('containerPort',airRouteState.containerPort);
  }
  if (layer==='railLink') {
    if (rail.focus!=null) state.set('railCity',rail.focus);
    if (rail.direction==='in') state.set('railDir','in');
  }
  if (isHazardLayer()) {
    const history=hazardState[layer];
    state.set('historyFrom',history.from);
    state.set('historyTo',history.to);
    if (layer==='quake') state.set('historyMin',history.minimum);
    if (history.order==='strength') state.set('historyOrder','strength');
    if (history.focus!=null) state.set('historyFocus',history.focus);
  }
  state.set('at',[center.x.toFixed(3),center.y.toFixed(3),(view.scale/view.min).toFixed(4)].join(','));
  if (!['details','cityView'].includes(panelMode)) state.set('panel',panelMode);
  if (panelMode==='ranking') {
    state.set('rank',geography.rankingLayer);
    if (reportState.scope) state.set('reportScope',reportState.scope);
    if (geography.rankingLayer==='population' && reportState.mode==='growth') state.set('reportMode','growth');
  }
  if (explorerActive()) {
    if (dashboardActive()) {
      state.set('analysis','dashboard');
      state.set('topic',dashboard.topic);
    }
    state.set('x',explorer.x);
    state.set('y',explorer.y);
    if (explorer.query) state.set('q',explorer.query);
    if (explorer.box) state.set('range',explorer.box.join(','));
    if (explorer.focus!=null) state.set('focus',explorer.focus);
    shareExplorerSettings(state);
  }
  url.hash=state.toString();
  return url.href;
}

function restoreSharedView() {
  if (!atlas) return;
  clearTimeout(viewHistory.timer);
  const state=new URLSearchParams(location.hash.slice(1));
  if (state.get('map')!=='1') return;
  resetAdvisorMapSync(false);
  cancelMapCamera();
  if (cityViewState.active) setCityView(null);
  const sharedLevel=state.get('level');
  if (Object.hasOwn(levelLabels,sharedLevel)) geography.level=sharedLevel;
  const reportScope=state.get('reportScope');
  reportState.scope=['province','city'].includes(reportScope)?reportScope:null;
  reportState.mode=state.get('reportMode')==='growth'?'growth':'size';
  const parent=getRegion(state.get('scope'));
  const order=Object.keys(levelLabels);
  geography.parent=parent && order.indexOf(parent.level)<order.indexOf(geography.level) ? parent : null;
  const region=getRegion(state.get('region'));
  const city=atlas.cities.findIndex(item=>item.name===state.get('city'));
  const legacyRegion=city<0?null:geography.cityMarkers.get(atlas.cities[city].name);
  const target=region??legacyRegion;
  selected=target?{type:'region',index:target.id}:null;
  cityArchive.returnView=null;
  cityArchive.returnLabel=null;
  cityArchive.previous=null;
  cityArchive.region=target?.id??null;
  cityArchive.focus=null;
  cityArchive.open.clear();
  const cityKind=state.get('cityKind'), cityPoint=state.get('cityPoint');
  if (strategyCities.has(target?.id) && ['facility','settlement'].includes(cityKind) && cityPoint?.length<=100) {
    cityArchive.focus={kind:cityKind,id:cityPoint};
    cityArchive.open.add(cityKind);
  }
  citiesOn=state.get('cities')!=='0';
  strategyObjectsHidden=state.get('objectsOff')==='1';
  civil.active = new Set((state.get('objects')??'').split(',').filter(key=>Object.hasOwn(civilLayers,key)));
  civil.disabled = new Set((state.get('hideObjects')??'').split(',').filter(key=>Object.hasOwn(civilLayers,key)));
  if (civil.active.size) initializeCivil();
  updateObjectButton();
  byId('toggle-cities').setAttribute('aria-pressed',String(citiesOn));
  const sharedLayer=state.get('layer');
  if (sharedLayer==='freightRoads') {
    const metric=state.get('freightRoadMetric'), province=state.get('freightRoadProvince'), focus=state.get('freightRoadFocus');
    const page=Number(state.get('freightRoadPage'));
    if (Object.hasOwn(freightRoadMetrics,metric)) freightRoads.metric=metric;
    setFreightRoadScope(freightRoadScopeAllowed(province)?province:province?'overview':'all');
    const cityCode=state.get('freightRoadCity'), districtCode=state.get('freightRoadDistrict');
    freightRoads.city=/^\d{6}$/.test(cityCode??'')?cityCode:'all';
    freightRoads.district=/^\d{6}$/.test(districtCode??'')?districtCode:'all';
    freightRoads.fitOnLoad=!state.has('at')&&Object.hasOwn(freightRoadIndex.provinces,freightRoads.province);
    freightRoads.focus=/^\d{1,12}$/.test(focus??'')?focus:null;
    freightRoads.page=Number.isSafeInteger(page)&&page>0?page:0;
    if (freightRoads.data) {
      refreshFreightRoads();
      if (freightRoads.fitOnLoad) fitFreightRoadScope();
      freightRoads.fitOnLoad=false;
    }
  }
  if (sharedLayer==='surfaceWater') {
    const year=Number(state.get('waterYear'));
    const mode=state.get('waterMode'), focus=state.get('waterFocus'), date=state.get('waterDate');
    if (year>=2000&&year<=2100) surfaceWater.year=year;
    if (Object.hasOwn(waterModes,mode)) surfaceWater.mode=mode;
    surfaceWater.focus=/^[a-z0-9_-]{1,40}$/i.test(focus??'')?focus:null;
    surfaceWater.date=/^2014-\d{2}-\d{2}$/.test(date??'')?date:'all';
    if (isLakeSurveyMode(surfaceWater.mode)) {
      const study=lakeSurveyState(), prefix=study===gloriaStudy?'gloria':'survey';
      const lake=state.get(prefix+'Lake'), metric=state.get(prefix+'Metric'), surveyDate=state.get(prefix+'Date');
      study.year=Number(state.get(prefix+'Year'))||(study===gloriaStudy?2013:2021);
      study.waterbody=/^[a-z0-9-]{1,40}$/.test(lake??'')?lake:(study===gloriaStudy?'chaohu':'baiyangdian');
      study.metric=/^[a-zA-Z0-9_-]{1,40}$/.test(metric??'')?metric:'chlorophyllA';
      study.query=(state.get(prefix+'Query')??'').slice(0,60);
      study.date=/^\d{4}-\d{2}-\d{2}$/.test(surveyDate??'')?surveyDate:'all';
      syncGloriaSelection(study);
      study.fitOnLoad=!state.has('at');
    }
    if (surfaceWater.mode==='poyangFlood') {
      const metric=state.get('floodMetric');
      floodStudy.year=state.get('floodYear')==='2021'?2021:2022;
      floodStudy.metric=/^[a-zA-Z0-9_-]{1,40}$/.test(metric??'')?metric:'totalPhosphorus';
      floodStudy.query=(state.get('floodQuery')??'').slice(0,60);
      if (floodStudy.data&&!floodMetric()) floodStudy.metric=floodStudy.data.variables[0].key;
      floodStudy.fitOnLoad=!state.has('at');
    }
    if (surfaceWater.mode==='poyang') {
      const year=Number(state.get('poyangYear'));
      const metric=state.get('poyangMetric');
      poyangStudy.year=year>=2013&&year<=2018?year:2018;
      poyangStudy.depth=(state.get('poyangDepth')??'all').slice(0,70);
      poyangStudy.metric=/^[a-z0-9_-]{1,40}$/i.test(metric??'')?metric:'do';
      if (poyangStudy.data&&!poyangStudy.data.variables.some(item=>item.key===poyangStudy.metric)) {
        poyangStudy.metric=poyangStudy.data.variables[0].key;
      }
      poyangStudy.fitOnLoad=!state.has('at');
    }
    if (surfaceWater.mode==='stations') {
      const month=state.get('waterStationMonth'), metric=state.get('waterStationMetric');
      waterStations.year=state.get('waterStationYear')==='2024'?2024:2025;
      waterStations.city=(state.get('waterStationCity')??'all').slice(0,30);
      waterStations.query=(state.get('waterStationQuery')??'').slice(0,70);
      waterStations.month=/^\d{4}-\d{2}$/.test(month??'')?month:null;
      if (/^[a-z0-9_-]{1,40}$/i.test(metric??'')) waterStations.metric=metric;
      if (waterStations.data&&!waterStations.data.variables.some(item=>item.key===waterStations.metric)) {
        waterStations.metric=waterStations.data.variables[0].key;
      }
      waterStations.fitOnLoad=!state.has('at');
    }
  }
  if (isPublicServiceLayer(sharedLayer)) {
    const record=getRegion(state.get('publicServiceFocus'));
    publicServiceSelection.focus=record&&statisticRegionIsVisible(record,statisticTopic(sharedLayer))?record.id:null;
    const commodityYear=state.get('commodityYear');
    publicServiceSelection.commodities[publicServiceMode(sharedLayer)]={
      year:Number(commodityYear),metric:state.get('commodityMetric'),open:/^\d{4}$/.test(commodityYear??''),
    };
  }
  if (sharedLayer==='universityResearch') {
    const metric=state.get('universityMetric'), school=state.get('universityFocus');
    universityResearch.year=state.get('universityYear')==='2024'?2024:2025;
    if (universityResearchMetricAllowed(metric)) universityResearch.metric=metric;
    universityResearch.focus=/^university-\d{10}$/.test(school??'')?school:null;
  }
  if (isKnowledgeLayer(sharedLayer)) {
    const id=state.get('knowledgeFocus');
    if (sharedLayer==='knowledgeSites') {
      const group=state.get('siteGroup'), page=Number(state.get('sitePage'));
      knowledge.group=Object.hasOwn(knowledgePlaceGroups,group)?group:'all';
      knowledge.focus=/^[a-z0-9_.-]{1,100}$/i.test(id??'')?id:null;
      knowledge.page=Number.isSafeInteger(page)&&page>0?page:0;
      knowledge.query=(state.get('siteQuery')??'').slice(0,60);
    } else {
      knowledge.focus=getRegion(id)?.level==='province'?Number(id):null;
    }
  }
  if (sharedLayer==='cityIndustry') {
    const group=state.get('industryGroup'), id=state.get('industryCity');
    const page=Number(state.get('industryPage'));
    cityIndustries.group=Object.hasOwn(cityIndustryGroups,group)?group:'all';
    cityIndustries.focus=cityIndustries.places.find(city=>String(city.region.id)===id)?.region.id??null;
    cityIndustries.page=Number.isSafeInteger(page)&&page>0?page:0;
  }
  if (isEnergyLayer(sharedLayer)) {
    const id=state.get('energyFocus');
    if (sharedLayer==='powerPlants') {
      const fuel=state.get('fuel'), minimum=Number(state.get('powerMin')), page=Number(state.get('powerPage'));
      energy.fuel=Object.hasOwn(powerFuels,fuel)?fuel:'all';
      energy.minimum=Number.isFinite(minimum)&&minimum>0?minimum:0;
      energy.page=Number.isSafeInteger(page)&&page>0?page:0;
      energy.query=(state.get('powerQuery')??'').slice(0,60);
      energy.focus=/^power-[A-Z0-9_]{1,40}$/i.test(id??'')?id:null;
    } else {
      energy.focus=getRegion(id)?.level==='province'?Number(id):null;
    }
  }
  if (sharedLayer==='climate') {
    const metric=state.get('climateMode');
    if (Object.hasOwn(climateModes,metric)) climate.mode=metric;
    climate.focus=getRegion(state.get('climateCity'))?.id??null;
  }
  if (isImpactLayer(sharedLayer)) {
    const annual=state.get('annualImpact');
    if (indicatorSpecs[annual]?.group==='impact') impact.annualLayer=annual;
    const number=Number(state.get('impactCase'));
    impact.focus=Number.isInteger(number) && number>=1 && number<=10?number:null;
    const province=getRegion(state.get('impactProvince'));
    impact.province=province?.level==='province'?province.id:null;
    if (sharedLayer==='disasterArchive') {
      impact.archiveTable=state.get('archiveTable');
      impact.archiveMetric=state.get('archiveMetric');
      const year=Number(state.get('archiveYear'));
      impact.archiveYear=year===2000 || (Number.isInteger(year) && year>=2005 && year<=2024)?year:2024;
    }
  }
  if (sharedLayer && isHazardLayer(sharedLayer)) {
    const spec=hazardSpecs[sharedLayer], history=hazardState[sharedLayer];
    const year=(param,fallback)=>{
      const input=state.get(param);
      return /^\d{4}$/.test(input??'')?Math.max(spec.first,Math.min(spec.last,Number(input))):fallback;
    };
    history.from=year('historyFrom',spec.defaultFrom);
    history.to=Math.max(history.from,year('historyTo',spec.last));
    const min=Number(state.get('historyMin'));
    history.minimum=[4.5,5,6,7,8].includes(min)?min:4.5;
    history.order=state.get('historyOrder')==='strength'?'strength':'time';
    const focus=state.get('historyFocus');
    history.focus=/^[a-zA-Z0-9_-]{1,80}$/.test(focus??'')?focus:null;
    history.page=0;
  }
  const mode=state.get('hexMetric');
  hexView.metric=mode==='population'||mode==='crop'?mode:'elevation';
  setCropYear(state.get('cropYear')==='2010'?2010:2020,false);
  const crop=state.get('crop');
  if (/^[a-z]{4}$/.test(crop??'')&&(!cropView.data||cropView.data.crops.some(item=>item.code===crop))) cropView.active=crop;
  const measure=state.get('cropMeasure');
  if (Object.hasOwn(cropMeasures,measure)) cropView.measure=measure;
  if (sharedLayer==='airRoutes') {
    const id=state.get('airRoute'), metric=state.get('airMetric'), scope=state.get('airScope'), year=Number(state.get('airYear'));
    airRouteState.focus=/^(?:[A-Z]{3}-[A-Z]{3}|\d{6}-\d{6}|[a-z][a-z0-9]*(?:-[a-z0-9]+)?)$/.test(id??'')?id:null;
    airRouteState.metric=/^[a-zA-Z]{1,40}$/.test(metric??'')?metric:'passengers';
    airRouteState.scope=Object.hasOwn(airRouteScopes,scope)?scope:'songshan';
    airRouteState.year=Number.isInteger(year)&&year>=2021&&year<=2025?year:2025;
    const railRegion=state.get('railFreightRegion');
    airRouteState.railRegion=/^\d{6}$/.test(railRegion??'')?railRegion:null;
    airRouteState.railPartner=state.get('railFreightPartner');
    airRouteState.railDirection=state.get('railFreightDirection')==='in'?'in':'out';
    airRouteState.railYear=Number(state.get('railFreightYear')??2024);
    airRouteState.periodKey=state.get('portPeriod')??state.get('containerPeriod')??state.get('ferryPeriod');
    airRouteState.containerPort=state.get('containerPort');
  }
  if (isUrbanLayer(sharedLayer)) {
    selectUrbanLayer(sharedLayer);
    const requestedYear=Number(state.get('urbanYear'));
    const index=urbanState.index;
    if (index) selectUrbanEpoch(index.epochs.some(row=>row.year===requestedYear)?requestedYear:index.defaultYear,false);
    const metric=state.get('urbanMetric'), province=state.get('urbanProvince'), focus=state.get('urbanFocus');
    urbanState.metric=urbanMetricAllowed(metric)?metric:'population';
    urbanState.province=province==='null'||/^\d{6}$/.test(province??'')?province:'all';
    urbanState.query=(state.get('urbanQuery')??'').slice(0,80);
    const keyPattern=sharedLayer==='urbanWup'?/^wup-\d+$/:/^\d+$/;
    urbanState.focus=keyPattern.test(focus??'')?focus:null;
    urbanState.page=0;
    refreshUrbanCenters();
  }
  rail.focus=sharedLayer==='railLink'?state.get('railCity'):null;
  rail.direction=state.get('railDir')==='in'?'in':'out';
  refreshActiveRegions();
  rankCommonFamily=state.get('commonYears')==='1'?AtlasStudy.catalog(indicatorSpecs,geography.level).byKey[state.get('rank')||sharedLayer]:null;
  setLayer(Object.hasOwn(indicatorSpecs,sharedLayer) || Object.hasOwn(layers,sharedLayer)?sharedLayer:'terrain');
  if (sharedLayer==='railLink' && rail.data) {
    if (!rail.byId.has(String(rail.focus))) rail.focus=null;
    rebuildRailEdges();
  }
  const band=state.get('band');
  legendRange=indicatorSpecs[layer] && !isRosterLayer()?parseLegendBounds(state.get('values')):null;
  legendBand=Object.hasOwn(indicatorSpecs,layer) && /^[0-5]$/.test(band??'')?Number(band):null;
  updateLegend();
  const rank=state.get('rank');
  if (Object.hasOwn(indicatorSpecs,rank)) geography.rankingLayer=rank;
  const openCity=state.get('cityView')==='1' && state.get('closed')!=='1' && strategyCities.has(target?.id);
  if (openCity) {
    const peer=getRegion(state.get('cityPeer'));
    setCityView(target,state.get('cityTab'),peer!==target&&strategyCities.has(peer?.id)?peer:null);
    showPanel('cityView');
  } else if (state.get('panel')==='explorer') {
    explorer.mode=state.get('analysis')==='dashboard'?'dashboard':'compare';
    const sharedTopic=state.get('topic');
    if (Object.hasOwn(dashboardTopics,sharedTopic)) dashboard.topic=sharedTopic;
    for (const axis of ['x','y']) {
      const value=state.get(axis);
      if (Object.hasOwn(indicatorSpecs,value)) explorer[axis]=value;
    }
    const range=(state.get('range')??'').split(',').map(v=>v.trim()===''?null:Number(v));
    explorer.box=range.length===4 && range.some(Number.isFinite) && range.every(v=>v===null||Number.isFinite(v))?
      [...normalizedExplorerBounds(range[0],range[1]),...normalizedExplorerBounds(range[2],range[3])]:null;
    explorer.query=(state.get('q')??'').slice(0,36);
    explorer.focus=getRegion(state.get('focus'))?.id??null;
    restoreExplorerSettings(state);
    showPanel('explorer',true,{syncAdvisor:dashboard.topic!=='council' && explorer.mode==='dashboard' &&
      !sharedLayer && state.get('closed')!=='1'});
  } else if (isPublicServiceLayer(sharedLayer) && state.get('panel')==='publicServices') {
    showPanel('publicServices',true);
  } else if (isKnowledgeLayer(sharedLayer) && state.get('panel')==='knowledge') {
    showPanel('knowledge',true);
  } else if (sharedLayer==='cityIndustry' && state.get('panel')==='industries') {
    showPanel('industries',true);
  } else if (isEnergyLayer(sharedLayer) && state.get('panel')==='energy') {
    showPanel('energy',true);
  } else if (sharedLayer==='climate' && state.get('panel')==='climate') {
    showPanel('climate',true);
  } else if (isImpactLayer(sharedLayer) && state.get('panel')==='impact') {
    showPanel('impact',true);
  } else if (sharedLayer==='airRoutes' && state.get('panel')==='airRoutes') {
    showPanel('airRoutes',true);
  } else if (sharedLayer==='freightRoads' && state.get('panel')==='freightRoads') {
    showPanel('freightRoads',true);
  } else if (sharedLayer==='surfaceWater' && state.get('panel')==='surfaceWater') {
    showPanel('surfaceWater',true);
  } else if (isUrbanLayer(sharedLayer) && state.get('panel')==='urbanCenters') {
    showPanel('urbanCenters',true);
  } else if (sharedLayer==='railLink' && state.get('panel')==='rail') {
    showPanel('rail',true);
  } else if (sharedLayer && isHazardLayer(sharedLayer) && state.get('panel')==='history') {
    showPanel('history',true);
  } else {
    showPanel(state.get('panel')==='ranking'?'ranking':'details',state.get('panel')==='ranking'||Boolean(target));
    if (!target && state.get('panel')!=='ranking') closeSheet();
    const cropProfile=byId('crop-region-profile');
    if (state.get('cropRegion')==='1') {
      if (cropProfile) cropProfile.open=true;
      else geography.restoreCropRegion=selectedRegion()?.id;
    }
  }
  if (state.get('closed')==='1') closeSheet();
  const at=(state.get('at')??'').split(',').map(Number);
  if (at.length===3 && at.every(Number.isFinite) && at[2]>0) {
    resize();
    view.scale=Math.min(view.max,Math.max(view.min,view.min*at[2]));
    view.x=view.width/2-at[0]*view.scale;
    view.y=view.height/2-at[1]*view.scale;
    constrain();
    centerOnResize=true;
  } else if (openCity) fitRegion(target);
  viewHistory.key=viewRouteKey();
  queueDraw();
}

function exportAtlasPNG() {
  if (!atlas || !view.width) return;
  draw();
  const ratio=Math.min(3,Math.max(1,1600/view.width));
  const out=document.createElement('canvas');
  const header=61, footer=view.width<620?128:110;
  out.width=Math.round(view.width*ratio);
  out.height=Math.round((view.height+header+footer)*ratio);
  const ctx=out.getContext('2d');
  ctx.scale(ratio,ratio);
  ctx.fillStyle=atlasArt.gradient(ctx,0,view.height+header+footer,'#203247','#142233','#101b2a');
  ctx.fillRect(0,0,view.width,view.height+header+footer);
  ctx.drawImage(canvas,0,header,view.width,view.height);
  ctx.fillStyle='#c9a45c';
  ctx.fillRect(0,header-1,view.width,1);
  ctx.fillRect(0,header+view.height,view.width,1);

  const south=byId('south');
  const width=view.width<600?80:135;
  const height=width*214/288;
  const right=view.width-width-10;
  const top=header+view.height-height-25;
  ctx.drawImage(south,right,top,width,height);
  ctx.strokeStyle='#c9a45c';
  ctx.strokeRect(right,top,width,height);
  ctx.font='11px "PingFang SC",sans-serif';
  ctx.fillStyle='#efe4c6';
  ctx.fillText('南海诸岛',right+8,top+height+13);

  ctx.textAlign='left';
  ctx.font='700 20px "Songti SC","SimSun",serif';
  ctx.fillStyle='#ecd08e';
  ctx.fillText(`九域图志 · ${byId('map-title').textContent}`,14,25,view.width-28);
  ctx.font='12px "PingFang SC",sans-serif';
  ctx.fillStyle='#c7b695';
  ctx.fillText(`${byId('map-kicker').textContent} · ${levelLabels[geography.level]}`,14,46,view.width-28);
  const bottom=header+view.height;
  const legend=byId('legend');
  ctx.fillText(legend.querySelector('strong').textContent,14,bottom+18,view.width-28);
  let dx=14,dy=bottom+37;
  for (const swatch of legend.querySelectorAll('.swatch')) {
    const value=swatch.textContent.trim();
    const text=ctx.measureText(value).width;
    if (dx+text+25>view.width) { dx=14;dy+=17; }
    ctx.fillStyle=swatch.querySelector('i').style.getPropertyValue('--swatch');
    ctx.fillRect(dx,dy-9,8,8);
    ctx.fillStyle='#efe4c6';
    ctx.fillText(value,dx+12,dy,view.width-28);
    dx+=text+25;
  }
  const metric=indicatorSpecs[layer];
  const subtitle=[`近似比例尺 ${byId('scale-text').textContent}`];
  if (legendRange && metric) subtitle.push(`筛选 ${legendRange.map(value=>indicatorValue(value,metric)).join('–')}`);
  ctx.fillText(subtitle.join(' · '),14,Math.min(bottom+footer-32,dy+23),view.width-28);
  const refs=metric?sourcesForIndicator(layer,geography.level,geography.visible):[
    'elevation','land','boundaries',
  ];
  const credits=refs.slice(0,2).map(key=>atlasSources[key]?.owner).filter(Boolean);
  const sourceFallback=layer==='airRoutes'?(airRoutePeriod()?.source?.publisher??'客货流向原表'):'九域图志 · 数据来源与说明';
  ctx.fillText('数据：'+([...new Set(credits)].join('、')||sourceFallback),14,bottom+footer-12,view.width-28);
  out.toBlob(blob=>{ if (blob) downloadFile(blob,`九域图志-${geographyName()}-${byId('map-kicker').textContent}.png`); },'image/png');
}

function bindAtlasTools() {
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-metric-source]');
    if (button) openIndicatorSource(button.dataset.metricSource,button.dataset.metricLevel||geography.level,button.dataset.metricRegion);
  });
  byId('legend').addEventListener('click',event=>{
    const button=event.target.closest('[data-band], [data-band-reset]');
    if (!button) return;
    const band=button.dataset.band==null?null:Number(button.dataset.band);
    legendRange=null;
    legendBand=band===legendBand?null:band;
    applyLegendFilter(band===null?'[data-legend-min]':`[data-band="${band}"]`);
  });
  byId('share-view').addEventListener('click',()=>{
    scheduleViewHistory(true);
    byId('share-url').value=sharedViewURL();
    byId('share-status').textContent=location.protocol==='file:'?'离线页面链接仅在能访问同一文件的设备上打开。':'链接包含地图位置、区划层级和专题。';
    byId('share-dialog').showModal();
  });
  byId('copy-view').addEventListener('click',async()=>{
    const field=byId('share-url');
    const status=byId('share-status');
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent='已复制视角链接。';
    } catch {
      field.select();
      status.textContent='已选中链接，可手动复制。';
    }
  });
  byId('export-map').addEventListener('click',exportAtlasPNG);
  window.addEventListener('hashchange',restoreSharedView);
}
