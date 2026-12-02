'use strict';

const { nationalHeadlines } = require('../regional-core');
const defaultRegistry = require('../indicator-registry');
const { formatGrowth, indicatorValue } = require('../format');
const { employmentGroups, employmentShare, historicalPopulationGrowth } = require('../region-store');

const headlines = [
  ['population','#a8bd72'],
  ['economy','#e2bc69'],
  ['agricultureJobs','#b9d077','农业就业'],
  ['manufacturing','#ed9d63','制造业就业'],
  ['knowledgeJobs','#82cbe9','知识服务就业']
];

function getNationalIndicators(store) {
  const {nationalIndustry,sample}=store.censusProfile??{};
  return [...headlines.map(([id,color,label])=>({
    id,label:nationalHeadlines[id]?.label??label,color,value:nationalHeadlines[id]?.value?? indicatorValue(employmentShare(nationalIndustry,sample,employmentGroups[id]),
      store.registry.indicatorSpecs[id],true)
  })),{ id:'provinces',label:'省级地区',value:String(store.byLevel.get('province').length),color:'#c4b9d8' }];
}

function buildNationalReport(store,key,reportState={}) {
  const headline=getNationalIndicators(store).find(item=>item.id===key);
  const registry=store.registry, spec=registry.indicatorSpecs[key];
  if (!headline || !spec) return null;
  const scope=reportState.scope??(store.level==='city'?'city':'province');
  const pool=store.byLevel.get(scope)??[];
  const growth=key==='population'&&reportState.mode==='growth';
  const employment=Boolean(employmentGroups[key]);
  const published=nationalHeadlines[key];
  const source=registry.atlasSources[published?.source??'census'];
  const values=pool.map(region=>({ region,value:growth ? historicalPopulationGrowth(region) : region.metrics[spec.property] }))
    .filter(row=>Number.isFinite(row.value)).sort((a,b)=>b.value-a.value||a.region.id-b.region.id);
  const maximum=Math.max(1e-12,...values.map(item=>Math.abs(item.value)));
  const rows=items=>items.map(({region,value})=>({ id:region.id,name:region.name,
    formatted:growth?formatGrowth(value):indicatorValue(value,spec,true),
    bar:Math.abs(value)/maximum*100,negative:value<0 }));
  const bottom=values.slice(-3).reverse();
  return { key,title:spec.name,total:headline.value,color:headline.color,scope,mode:growth?'growth':'size',
    canGrow:key==='population',advisor:key==='population'?'people':'economy',
    year:published?.period??'2020 年七普长表 · 全国有行业记录的就业样本',
    note:employment?registry.indicatorNotes[key]:'',
    coverage:(growth?'2010–2020 年 · 两期均有记录':registry.indicatorYear(spec,scope))+' · 有数据 '+values.length+' / '+pool.length+' 个',
    loading:Boolean(reportState.loading),error:Boolean(reportState.error),
    source:source?.name,sourceUrl:source?.url,growthSource:growth?registry.atlasSources.census?.url:'',
    groups:[{ id:'top',title:growth?'增长最快':'领先',rows:rows(values.slice(0,3)) },
      { id:'bottom',title:growth?(bottom.length&&bottom.every(row=>row.value<0)?'收缩最快':'增速靠后'):'靠后',rows:rows(bottom) }] };
}

function histogram(values,size,format) {
  if (!values.length) return { low:null,high:null,lowText:'—',highText:'—',bars:[] };
  const low=Math.min(...values), high=Math.max(...values);
  const span=high-low, bins=Array(size).fill(0);
  for (const value of values) bins[span ? Math.min(size-1,Math.floor((value-low)/span*size)) : 0]++;
  const peak=Math.max(...bins);
  return { low,high,lowText:format(low),highText:format(high),bars:bins.map((count,id)=>({
    id,height:count/peak*100,count,label:format(low+id/size*span)+' – '+format(low+(id+1)/size*span)+' · '+count+' 个'
  })) };
}

function buildLegendDistribution(spec,pool,level,legendBand=null,legendRange=null,registry=defaultRegistry) {
  if (!spec || registry.isRosterLayer(spec.property)) return null;
  const values=pool.map(row=>row.metrics[spec.property]).filter(Number.isFinite);
  const {low,high,lowText,highText,bars}=histogram(values,24,v=>indicatorValue(v,spec,true));
  const matches=region=>registry.matchesLegend(region,spec,level,legendBand,legendRange);
  const matching=pool.filter(matches).length;
  const span=high-low;
  const hits=new Set();
  if (legendBand!==null) for (const region of pool) {
    const value=region.metrics[spec.property];
    if (Number.isFinite(value) && matches(region)) hits.add(span ? Math.min(23,Math.floor((value-low)/span*24)) : 0);
  }
  return { matching,valid:values.length,missing:pool.length-values.length,low,high,lowText,highText,
    bars:bars.map(({id,height})=>({ id,height,outside:legendRange ?
      low+id/24*span>legendRange[1] || low+(id+1)/24*span<legendRange[0] : legendBand!==null&&!hits.has(id) })),
    minValue:legendRange?.[0]??'',maxValue:legendRange?.[1]??'' };
}

function parseLegendBounds(raw) {
  const fields=String(raw??'').split(',');
  if (fields.length!==2 || fields.some(field=>!field.trim())) return null;
  const values=fields.map(Number);
  return values.every(Number.isFinite) ? values.sort((a,b)=>a-b) : null;
}

module.exports = { getNationalIndicators,buildNationalReport,buildLegendDistribution,parseLegendBounds,histogram };
