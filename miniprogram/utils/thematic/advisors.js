'use strict';

const { indicatorValue,formatCount,formatGrowth } = require('../format');
const { employmentGroups,employmentShare,historicalPopulationGrowth } = require('../region-store');
const { pointInRegion,shape } = require('../geometry');
const { civilLayers,civilDisplayName,civilFacilityType } = require('./civil');
const { powerFuels } = require('./services-energy-knowledge');
const { histogram } = require('./map-filters');
const { number,listed } = require('./view');

const advisors = {
  council:{ role:'内阁',name:'内阁总览',color:'#ead093',metric:'population' },
  people:{ role:'司徒',name:'人口与科教',color:'#d89a80',metric:'population',blurb:'人口规模、十年增减与科教水平。' },
  economy:{ role:'计相',name:'区域经济',color:'#e2bc69',metric:'economy',blurb:'地区生产总值与七普就业行业结构。' },
  living:{ role:'府尹',name:'生活与安居',color:'#8ec6ae',metric:'incomeAll',blurb:'城乡收入、居住条件与公共服务。' },
  facilities:{ role:'通商令',name:'交通与枢纽',color:'#86c6df',site:'air',blurb:'机场、港口吞吐量与铁路直达城市。' },
  resources:{ role:'工部尚书',name:'能源与资源',color:'#e3a46b',site:'power',blurb:'历史电厂装机、作物模型与已标绘矿业用地。' },
  land:{ role:'舆图总管',name:'疆域与地貌',color:'#a9c481',metric:'forest',blurb:'按区划面积汇总土地覆盖，比较海拔与地表构成。' },
  culture:{ role:'太史令',name:'奇观与人文',color:'#d1a5d8',site:'heritage',blurb:'检索世界遗产、首批国家公园与“双一流”高校。' },
  explorer:{ role:'制图师',name:'自由探索',color:'#a5b4df',blurb:'在散点图和筛选表之间联动对比地区指标。' }
};
const cultureKinds=['heritage','park','university'];
const facilityKinds=['air','port','station','power','university','park','heritage'];

function createAdvisors(engine,asset,quantile,railNodes) {
  const {store,registry}=engine, specs=registry.indicatorSpecs;
  const state={ culture:'heritage',culturePage:0,stationPage:0,stationsOpen:false,echoId:null,regionId:null,objectId:null };
  let pointsCache, siteRanks;
  const datum=(region,key)=>region.metrics?.[specs[key]?.property];
  const format=(key,value)=>indicatorValue(value,specs[key],true);
  const year=key=>registry.indicatorYear(specs[key],store.level);
  const countyKey=(key,county)=>store.level==='county'&&specs[county] ? county : key;
  const contains=(region,[x,y])=>pointInRegion(x,y,region,item=>engine.regionShape(item)?.rings);
  const areaRows=(valueOf,pool=store.visible)=>pool.map(region=>({ id:region.id,regionId:region.id,name:region.name,value:valueOf(region) }))
    .filter(row=>Number.isFinite(row.value)).sort((a,b)=>b.value-a.value||a.id-b.id);
  const objectRow=(item,value)=>({ id:item.id,objectId:item.id,name:civilDisplayName(item),value });
  const chart=(id,type,title,note,more)=>({ id,type,title,note,...more });

  function civilPoints() {
    const data=asset('civil'), parent=store.parent;
    const boundary=parent&&engine.regionShape(parent);
    if (pointsCache && pointsCache.data===data && pointsCache.parent===parent && pointsCache.boundary===boundary) return pointsCache.points;
    const points=(data?.points??[]).filter(item=>!parent||contains(parent,item.position));
    pointsCache={ data,parent,boundary,points };
    return points;
  }

  function barRows(rows,formatValue) {
    const maximum=Math.max(1e-12,...rows.map(row=>Math.abs(row.value)));
    return rows.map(({id,name,regionId,objectId,value})=>({ id,name,regionId:regionId??null,objectId:objectId??null,
      formatted:formatValue(value),width:Math.abs(value)/maximum*100,negative:value<0 }));
  }

  function stack(items,formatValue) {
    const total=items.reduce((sum,item)=>sum+item.value,0);
    if (!total) return [];
    return items.filter(item=>item.value>=0).map(({name,color,value})=>({ name,color,width:value/total*100,
      percent:formatCount(value/total*100)+'%',formatted:formatValue(value) }));
  }

  function people() {
    const records=areaRows(region=>datum(region,'population'));
    const growth=areaRows(historicalPopulationGrowth);
    const distribution=histogram(records.map(item=>item.value),12,v=>format('population',Math.round(v)));
    return [
      chart('population','histogram','常住人口分布',year('population')+' · '+records.length+' / '+store.visible.length+' 个地区',distribution),
      chart('movers','movers','十年人口变化','2010–2020 年 · 两期有可比值 '+growth.length+' 个地区',{
        rising:barRows(growth.filter(row=>row.value>0).slice(0,3),formatGrowth),
        falling:barRows(growth.filter(row=>row.value<0).slice(-3).reverse(),formatGrowth)
      })
    ];
  }

  function economy() {
    const {nationalIndustry,sample}=store.censusProfile??{};
    const groups=[
      ['农业就业','#a8bd72',employmentGroups.agricultureJobs],['制造业','#d9a671',employmentGroups.manufacturing],
      ['知识服务','#84bdd8',employmentGroups.knowledgeJobs]
    ];
    const used=new Set(groups.flatMap(item=>item[2]));
    groups.push(['其余行业','#817da2',(nationalIndustry??[]).map((_,index)=>index).filter(index=>!used.has(index))]);
    const shares=groups.map(([name,color,indices])=>({ name,color,value:employmentShare(nationalIndustry,sample,indices) }))
      .filter(row=>Number.isFinite(row.value));
    const key=countyKey('economy','gdp2024'), gdp=areaRows(region=>datum(region,key));
    return [
      chart('employment','stack','全国就业行业构成','2020 年七普长表 · 有行业记录 '+formatCount(sample??0)+' 人',
        { stripes:stack(shares,value=>formatCount(value)+'%') }),
      chart('gdp','bars','地区生产总值领先',year(key)+' · 有值 '+gdp.length+' 个地区',
        { rows:barRows(gdp.slice(0,5),value=>format(key,value)) })
    ];
  }

  function living() {
    const urban=countyKey('incomeUrban','incomeUrban2024'), rural=countyKey('incomeRural','incomeRural2024');
    const paired=store.visible.filter(region=>[urban,rural].every(key=>Number.isFinite(datum(region,key))));
    const rows=paired.length ? [[urban,'城镇居民'],[rural,'农村居民']].map(([id,name])=>({
      id,name,value:quantile(paired.map(region=>datum(region,id)).sort((a,b)=>a-b),.5)
    })) : [];
    return [chart('income','bars','城乡居民人均可支配收入',year(urban)+' · 城乡均有记录 '+paired.length+' 个地区 · 地区等权中位数',
      { rows:barRows(rows,v=>format(urban,v)) })];
  }

  function land() {
    const kinds=[['forest','林地','#75a77b'],['cropland','耕地','#c4b773'],['built','城市用地','#d28b71'],['watercover','水面','#74b6d0']];
    const totals=kinds.map(([,name,color])=>({ name,color,value:0 }));
    let area=0, covered=0;
    for (const region of store.visible) {
      const regionArea=datum(region,'area'), values=kinds.map(([key])=>datum(region,key));
      if (!(regionArea>0)||!values.every(Number.isFinite)) continue;
      area+=regionArea;
      covered++;
      values.forEach((value,index)=>totals[index].value+=regionArea*value/100);
    }
    totals.push({ name:'其他地表',color:'#a99c8a',value:Math.max(0,area-totals.reduce((sum,part)=>sum+part.value,0)) });
    return [chart('cover','stack','土地覆盖构成','2020 年遥感估算 · '+covered+' / '+store.visible.length+' 个地区 · 按区划估算面积加权',
      { stripes:stack(totals,v=>number(v,'平方公里')) })];
  }

  function directory(items,page) {
    return listed([...items].sort((a,b)=>civilDisplayName(a).localeCompare(civilDisplayName(b),'zh-CN') ||
      String(a.id).localeCompare(String(b.id))),{page},item=>({
      id:item.id,objectId:item.id,name:civilDisplayName(item),note:civilFacilityType(item)
    }),16);
  }

  function facilities() {
    const points=civilPoints(), rail=asset('rail-links');
    const charts=[];
    if (asset('civil')) {
      charts.push(chart('counts','counts','收录地图对象','港口吞吐量沿用原统计口径，可能涵盖多个港区。',{
        rows:facilityKinds.map(id=>({ id,name:civilLayers[id].name,note:civilLayers[id].origin,
          formatted:formatCount(points.filter(item=>item.kind===id).length)+' 处' }))
      }));
      for (const [kind,field,title,unit] of [['air','passengers','2025 年机场旅客吞吐量','人次'],
        ['port','cargo_tonnes','2025 年港口货物吞吐量','吨']]) {
        const leaders=points.filter(item=>item.kind===kind&&Number.isFinite(item.metrics?.[field]))
          .sort((a,b)=>b.metrics[field]-a.metrics[field]).slice(0,3).map(item=>objectRow(item,item.metrics[field]));
        charts.push(chart(kind,kind,title,'按原统计表',{ rows:barRows(leaders,v=>number(v,unit)) }));
      }
    }
    if (rail) {
      const hubs=railNodes(rail).filter(node=>!store.parent||contains(store.parent,node.point)).map(node=>({
        id:node.id,regionId:node.id,name:node.name,value:new Set([...node.out.keys(),...node.in.keys()].filter(i=>i!==node.i)).size
      })).sort((a,b)=>b.value-a.value||a.id-b.id).slice(0,5);
      const date=String(rail.years[0].date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
      charts.push(chart('railHubs','railHubs','铁路直达枢纽',date+' · 来回直达城市合并去重',
        { rows:barRows(hubs,v=>number(v,'个地区')) }));
    }
    if (asset('civil')) {
      const stations=points.filter(item=>item.kind==='station');
      charts.push(chart('stations','stations','铁路站点名录','按名称排列，包含来源中的历史站名。',{
        open:state.stationsOpen,...(state.stationsOpen ? directory(stations,state.stationPage) : {count:stations.length,rows:[]})
      }));
    }
    return charts;
  }

  function resources() {
    if (!asset('civil')) return [];
    const plants=civilPoints().filter(item=>item.kind==='power'&&Number.isFinite(item.weight)&&item.weight>0);
    const totals=new Map();
    for (const item of plants) totals.set(item.fuel,(totals.get(item.fuel)??0)+item.weight);
    const fuels=[...totals].map(([id,value])=>{
      const [name,color]=powerFuels[id]??[civilFacilityType({kind:'power',fuel:id}),'#9b9b91'];
      return { name,color,value };
    }).sort((a,b)=>b.value-a.value);
    const formatValue=v=>number(v,'兆瓦');
    const leaders=plants.sort((a,b)=>b.weight-a.weight).slice(0,5).map(item=>objectRow(item,item.weight));
    return [
      chart('fuelStack','fuelStack','历史电厂名义装机容量','WRI 2021 年发布清单 · '+formatCount(plants.length)+' 条有效装机记录',
        { stripes:stack(fuels,formatValue) }),
      chart('powerLeaders','powerLeaders','历史电厂装机前五',store.parent?.name??'全国',
        { rows:barRows(leaders,formatValue) })
    ];
  }

  function culture() {
    if (!asset('civil')) return [];
    const points=civilPoints(), groups=new Map(cultureKinds.map(kind=>[kind,[]]));
    for (const item of points) groups.get(item.kind)?.push(item);
    return [chart('culture','culture','奇观与人文名录',civilLayers[state.culture].origin,{
      tabs:cultureKinds.map(id=>({ id,active:id===state.culture,label:civilLayers[id].name,count:groups.get(id).length })),
      ...directory(groups.get(state.culture),state.culturePage)
    })];
  }

  function rankedSiteRows(kind,pool) {
    const points=pool===store.visible ? civilPoints() : asset('civil').points;
    const ready=pool===store.visible ? store.regionScopeReady() : pool.every(region=>!region.block||store.blocks.loaded.has(region.block));
    if (siteRanks?.pool===pool && siteRanks.points===points && siteRanks.kind===kind && siteRanks.ready===ready)
      return siteRanks.rows;
    const counts=new Map(pool.map(({id})=>[id,0]));
    if (ready) for (const item of points) {
      if (item.kind!==kind||kind==='power'&&!(Number.isFinite(item.weight)&&item.weight>0)) continue;
      const region=pool.find(region=>contains(region,item.position));
      if (region) counts.set(region.id,counts.get(region.id)+(kind==='power'?item.weight:1));
    }
    const rows=ready ? areaRows(region=>counts.get(region.id),pool) : [];
    siteRanks={pool,points,kind,ready,rows};
    return rows;
  }

  function echo(topic) {
    const region=store.getRegion(state.echoId);
    if (!region) return '点按地图上的地区，查看指标与排名';
    const meta=advisors[topic];
    const pool=store.visible.includes(region) ? store.visible : store.byLevel.get(region.level);
    let key=meta.metric, rows, name, fmt;
    if (key) {
      const county={economy:'gdp2024',incomeAll:'incomeAll2024'}[key];
      if (region.level==='county' && specs[county]) key=county;
      rows=areaRows(item=>datum(item,key),pool);
      name=specs[key].name;
      fmt=value=>format(key,value);
    } else {
      const kind=topic==='culture'?state.culture:meta.site;
      rows=asset('civil') ? rankedSiteRows(kind,pool) : [];
      name=kind==='power'?'历史名录装机容量':'收录'+civilLayers[kind].name;
      fmt=value=>number(value,kind==='power'?'兆瓦':'处');
    }
    const selected=rows.find(row=>row.id===region.id);
    return '地图选中 · '+region.name+' · '+name+' '+(selected ?
      fmt(selected.value)+' · #'+(1+rows.filter(row=>row.value>selected.value).length)+' / '+rows.length : '暂无范围内数据');
  }

  function drawAdvisorRegionHighlight(ctx) {
    const region=store.getRegion(state.regionId);
    if (!region) return;
    const outline=engine.regionShape(region)?.path;
    ctx.fillStyle='#ffdb7b32';
    shape(ctx,outline,'fill','evenodd');
    ctx.shadowColor='#ffbf45';
    ctx.shadowBlur=8*engine.view.ratio;
    ctx.lineWidth=2.2/engine.view.scale;
    ctx.strokeStyle='#ffdc83';
    shape(ctx,outline,'stroke');
  }

  function drawAdvisorObjectHighlight(ctx) {
    if (state.objectId==null) return;
    const item=asset('civil')?.points.find(point=>String(point.id)===String(state.objectId));
    if (!item) return;
    const {x,y}=engine.screenAt(...item.position);
    ctx.beginPath();
    ctx.arc(x,y,13,0,2*Math.PI);
    for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      ctx.moveTo(x+10*dx,y+10*dy);
      ctx.lineTo(x+18*dx,y+18*dy);
    }
    ctx.strokeStyle='#ffe291';
    ctx.lineWidth=2;
    ctx.shadowColor='#ffbe44';
    ctx.shadowBlur=9*engine.view.ratio;
    ctx.stroke();
  }

  const charts={ people,economy,living,land,facilities,resources,culture };
  return {
    state,drawAdvisorRegionHighlight,drawAdvisorObjectHighlight,
    clear() { Object.assign(state,{ echoId:null,regionId:null,objectId:null }); },
    region(id) { Object.assign(state,{ echoId:id,regionId:id,objectId:null }); },
    object(id) { Object.assign(state,{ regionId:null,objectId:id }); },
    change(id,value) {
      if (id==='culture'&&cultureKinds.includes(value)) Object.assign(state,{culture:value,culturePage:0});
      if (id==='culturePage') {
        const current=culture()[0];
        if (current) state.culturePage=current.page+Number(value);
      }
      if (id==='stationsOpen') state.stationsOpen=!state.stationsOpen;
      if (id==='stationPage') {
        const current=facilities().find(item=>item.id==='stations');
        if (current?.open) state.stationPage=current.page+Number(value);
      }
    },
    view(topic) {
      const {role,name,color,blurb}=advisors[topic];
      return { advisorRail:Object.entries(advisors).map(([id,{role,name,color}])=>({ id,role,name,color,active:id===topic })),
        advisorIntro:topic==='council'?null:{role,name,color,blurb},
        advisorDirectory:topic==='council'?Object.entries(advisors).slice(1).map(([id,{role,name,color,blurb}])=>({id,role,name,color,blurb})):[],
        advisorEcho:echo(topic),advisorRegionId:state.regionId,advisorObjectId:state.objectId,advisorCharts:charts[topic]?.()??[] };
    }
  };
}

module.exports = { createAdvisors, advisors };
