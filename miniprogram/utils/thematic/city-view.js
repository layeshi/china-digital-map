'use strict';

const { formatCount, formatDetail, formatGrowth, indicatorValue } = require('../format');
const { municipalities, historicalPopulationGrowth, profileIndustryRows } = require('../region-store');
const { civilDisplayName, civilFacilityType } = require('./civil');
const { industryGroups, urbanName } = require('./urban-industry');
const { listed } = require('./view');

const tabs = { citizens:'市民', districts:'产业', economy:'经济', sites:'设施', compare:'对比' };
const figureColors = ['#91bbd1','#ddb46f','#aa9bc9','#6ab8a6','#9bbc72','#d88a6e','#bfafe0'];
const facilityGroups = [
  ['heritage','文化与自然遗产',['heritage','park']],
  ['transport','机场与港口',['air','port']],
  ['university','双一流高校',['university']],
  ['utility','发电与铁路枢纽',['power','station']]
];
const archiveKinds = ['air','port','university','heritage','park','station','power'];
const archiveSections = [
  ['facility','地图设施','civil'],['settlement','模型聚居区','urban-centres']
];
const percentage = share => Number.isFinite(share) ? formatDetail(share*100)+'%' : '—';
const location = region => ({ id:region.id,name:region.name });

function figureCard(id,title,labels,counts,size,total) {
  if (counts?.length!==labels.length || !counts.every(n=>Number.isFinite(n)&&n>=0)) return null;
  const sum=counts.reduce((a,b)=>a+b,0);
  if (sum<=0 || total!=null && sum!==total) return null;
  const quotas=counts.map((count,index)=>{
    const exact=count/sum*size;
    return { index,slots:Math.floor(exact),remainder:exact%1 };
  });
  const remaining=size-quotas.reduce((n,item)=>n+item.slots,0);
  [...quotas].sort((a,b)=>b.remainder-a.remainder||a.index-b.index).slice(0,remaining)
    .forEach(item=>item.slots++);
  return { id,title,total:formatCount(sum)+' 人',
    slots:quotas.flatMap(({index,slots})=>Array.from({length:slots},()=>({color:figureColors[index]}))),
    segments:counts.map((count,index)=>({ width:count/sum*100,color:figureColors[index] })),
    legend:labels.map((label,index)=>({ label,percent:percentage(counts[index]/sum),color:figureColors[index] })) };
}

function createCityView(engine,strategyMap,{ asset,ensure,status,locateFacility }) {
  const { store,registry }=engine, specs=registry.indicatorSpecs;
  const state={ active:false,regionId:null,tab:'citizens',peerId:null,peerQuery:'',sites:null,focusSettlementId:null };
  const archive={ regionId:null,previousId:null,open:new Set(),settlement:null };
  const sitePages=new Map();
  const cityMedianValues=new Map();
  let preparedOrder,statisticGroups=new Map();
  const current=()=>store.getRegion(state.regionId);
  const peersFor=region=>store.similarIndustryCities(region,true,6).filter(item=>strategyMap.cities.has(item.id));
  const metric=(key,name)=>({
    name:name??specs[key]?.name,value:region=>region.metrics?.[specs[key]?.property],
    format:value=>indicatorValue(value,specs[key],true),
    year:region=>registry.indicatorYear(specs[key],region.level)
  });
  const rankMetrics={
    population:{...metric('population','常住人口'),short:'常住人口'},
    gdp:{...metric('economy'),short:'地区生产总值',samePeriod:true},
    perCapita:{ name:'人均 GDP',short:'人均 GDP',samePeriod:true,
      value:({metrics:{gdp,pop}})=>Number.isFinite(gdp)&&pop>0?gdp*1e8/pop:null,
      format:value=>formatDetail(Math.round(value))+' 元',
      year:region=>registry.indicatorYear(specs.economy,region.level).split(' · ')[0]+' · GDP ÷ 2020 年人口' },
    growth:{ name:'十年人口增速',short:'十年增速',value:historicalPopulationGrowth,format:formatGrowth,year:()=> '2010–2020 年' }
  };
  const citizenMetrics={ schooling:metric('schooling'),higher:metric('higher','大专及以上比重'),
    outOfProvinceHukouPct:metric('outOfProvinceHukouPct','省外户籍比重'),urban:metric('urban','城镇化率') };
  const livingMetrics=Object.fromEntries([
    'incomeAll','incomeUrban','incomeRural','housing','cars','beds','commuteMeanTime2024','commuteTransit452024','pm25Observed2025'
  ].map(key=>[key,metric(key)]));
  const compareMetrics={ ...rankMetrics,schooling:citizenMetrics.schooling,urban:citizenMetrics.urban,
    manufacturing:metric('manufacturing'),knowledgeJobs:metric('knowledgeJobs') };
  const groupKey=(key,definition,region)=>definition.samePeriod ? key+'|'+definition.year(region).split(' · ')[0] : key;

  function prepareStatistics() {
    const order=strategyMap.strategyCityOrder;
    const complete=Boolean(asset('city-industry-blocks'));
    if (preparedOrder===order && complete) return;
    statisticGroups=new Map();
    cityMedianValues.clear();
    for (const [key,definition] of Object.entries({...rankMetrics,...citizenMetrics,...livingMetrics})) {
      for (const {region} of order) {
        const value=definition.value(region);
        if (!Number.isFinite(value)) continue;
        const group=groupKey(key,definition,region);
        if (!statisticGroups.has(group)) statisticGroups.set(group,[]);
        statisticGroups.get(group).push(value);
        if (group!==key) {
          if (!statisticGroups.has(key)) statisticGroups.set(key,[]);
          statisticGroups.get(key).push(value);
        }
      }
    }
    if (!complete) return;
    for (const [group,values] of statisticGroups) {
      values.sort((a,b)=>a-b);
      const mid=(values.length-1)/2;
      cityMedianValues.set(group,{ value:(values[Math.floor(mid)]+values[Math.ceil(mid)])/2,count:values.length });
    }
    preparedOrder=order;
  }

  function metricCards(region,definitions,withYear=false) {
    return Object.entries(definitions).map(([key,definition])=>{
      const value=definition.value(region), available=Number.isFinite(value);
      const formatted=available ? definition.format(value) : '暂无数据';
      const median=cityMedianValues.get(groupKey(key,definition,region));
      const middle=median ? definition.format(median.value) : '';
      const tone=!available || !median || formatted===middle ? 'flat' : value>median.value ? 'above' : 'below';
      return { key,name:definition.name,formatted,year:withYear ? definition.year(region) : '',
        arrow:available&&median ? { flat:'≈',above:'▲',below:'▼' }[tone] : '',tone,
        medianText:median ? (definition.samePeriod?'同年':'')+'城市中位 '+middle : '' };
    });
  }

  function ranks(region) {
    return Object.entries(rankMetrics).flatMap(([key,definition])=>{
      const value=definition.value(region), values=statisticGroups.get(key)??[];
      if (!Number.isFinite(value)) return [];
      const rank=1+values.filter(other=>other>value).length;
      return [{ key,rank,total:values.length,tier:rank<=10?'gold':rank<=50?'silver':'bronze',
        short:definition.short,formatted:definition.format(value),year:definition.year(region) }];
    });
  }

  function signature(region) {
    const feature=strategyMap.cities.get(region?.id)?.signature;
    return feature ? { short:feature.short,quotientText:'样本占比是全国的 '+formatDetail(feature.quotient)+' 倍',
      caption:'2020 年七普长表' } : null;
  }

  function selectArchive(region,previousId=null) {
    if (region.id!==archive.regionId) {
      Object.assign(archive,{ regionId:region.id,previousId,settlement:null });
      archive.open.clear();
    } else if (previousId!=null) archive.previousId=previousId;
  }

  function siteSource(region) {
    const civil=asset('civil'), urban=asset('urban-centres'), boundary=strategyMap.regionShape(region);
    const existing=state.sites;
    if (existing?.region===region && existing.civil===civil && existing.urban===urban && existing.boundary===boundary)
      return existing;
    const sites={ region,civil,urban,boundary,facilities:strategyMap.cityFacilitiesIn(region,civil),
      settlements:strategyMap.citySettlementsIn(region,urban) };
    state.sites=sites;
    return sites;
  }

  const facilityRow=item=>({ id:item.id,name:civilDisplayName(item),note:civilFacilityType(item),kind:'facility' });
  const settlementRow=item=>({ id:item.id,name:urbanName(item,store),note:'2025 年 · '+formatCount(item.population??0)+' 人',
    kind:'settlement',active:String(item.id)===String(state.focusSettlementId??archive.settlement?.id) });

  function archiveView(region) {
    if (!strategyMap.cities.has(region.id)) return {};
    selectArchive(region);
    const previous=store.getRegion(archive.previousId);
    const local=archive.open.size ? siteSource(region) : null;
    return { canOpenCityView:true,citySignature:signature(region),cityBack:previous ? location(previous) : null,
      similarCities:peersFor(region).map(location),cityArchive:archiveSections.map(([id,title,key])=>{
        const open=archive.open.has(id);
        const rows=!open ? [] : id==='facility' ?
          archiveKinds.flatMap(kind=>local.facilities.filter(item=>item.kind===kind).slice(0,4)).map(facilityRow) :
          local.settlements.slice(0,12).map(settlementRow);
        return { id,title,open,rows,...(open ? status([key]) : {}) };
      }) };
  }

  function archiveAction(region,id,retry=false) {
    if (!strategyMap.cities.has(region?.id)) return;
    selectArchive(region);
    const section=archiveSections.find(([key])=>key===id);
    if (!section) return;
    if (!retry && archive.open.delete(id)) {
      if (id==='settlement') archive.settlement=null;
      return;
    }
    archive.open.add(id);
    return ensure([section[2]],retry);
  }

  function focus(kind,id) {
    const region=state.active ? current() : store.getRegion(archive.regionId);
    if (!region) return;
    const {facilities,settlements}=siteSource(region);
    if (kind==='facility' && facilities.some(item=>String(item.id)===String(id))) {
      archive.settlement=null;
      state.focusSettlementId=null;
      strategyMap.cityView.settlement=null;
      return locateFacility(id);
    }
    if (kind!=='settlement') return;
    const place=settlements.find(item=>String(item.id)===String(id));
    if (!place) return;
    if (state.active) {
      state.focusSettlementId=place.id;
      strategyMap.cityView.settlement=place;
    } else archive.settlement=place;
    engine.fitRegion(place,.65,true,true);
  }

  function citizens(region,medals) {
    const { occupations,occupationSample,age,education }=region.profile??{};
    const feature=signature(region), growth=medals.find(item=>item.key==='growth');
    const standout=feature ? { title:'特色行业 · '+feature.short,note:feature.quotientText+' · '+feature.caption } :
      growth?.rank<=10 && historicalPopulationGrowth(region)>0 ? { title:'十年人口增速进入前十',note:'2010–2020 年常住人口 '+growth.formatted } : null;
    return { kpis:metricCards(region,citizenMetrics),standout,composition:[
      figureCard('occupation','职业结构',['机构负责人','专业技术','办事人员','社会与生活服务','农林牧渔','生产制造','其他'],occupations,20,occupationSample),
      figureCard('age','年龄世代',['0–14 岁','15–64 岁','65 岁及以上'],age,12),
      figureCard('education','学历层次',['大专','本科及以上','高中','初中及以下'],education?.length===7 ?
        [education[5],education[6],education[4],education.slice(0,4).every(Number.isFinite) ?
          education.slice(0,4).reduce((a,b)=>a+b,0) : null] : null,12)
    ].filter(Boolean) };
  }

  function districts(region) {
    const rows=profileIndustryRows(region.profile,store.censusProfile);
    const maximum=Math.max(.001,...rows.map(row=>Math.max(row.share??0,row.baseline??0)));
    const card=row=>{
      const group=Object.values(industryGroups).find(item=>item[3].includes(row.index));
      return { id:row.index,short:row.short,accent:group?.[2]??'#c9a45c',localShare:percentage(row.share),
        baselineShare:percentage(row.baseline),bar:(row.share??0)/maximum*100,benchmark:(row.baseline??0)/maximum*100,
        quotientText:Number.isFinite(row.quotient) ? '×'+formatDetail(row.quotient) : '',specialized:row.quotient>=1.25 };
    };
    return { specialists:rows.filter(row=>row.quotient>=1.25&&row.count>=100&&row.share>=.03)
      .sort((a,b)=>b.quotient-a.quotient).slice(0,3).map(card),industries:rows.map(card) };
  }

  function economy(region) {
    const growth=historicalPopulationGrowth(region);
    const counts=region.profile?.populationHistory?.slice(0,2);
    return { kpis:metricCards(region,{gdp:rankMetrics.gdp,perCapita:rankMetrics.perCapita},true),
      livingKpis:metricCards(region,livingMetrics,true),
      censusHistory:growth==null ? null : { growth:formatGrowth(growth),rows:counts.map((count,index)=>({
        year:2010+index*10,formatted:formatCount(count)+' 人',bar:count/Math.max(...counts)*100 })) } };
  }

  function sites(region) {
    const { facilities,settlements }=siteSource(region);
    return { ...status(['civil','urban-centres']),groups:[
      ...facilityGroups.map(([id,title,kinds])=>({ id,title,items:facilities.filter(item=>kinds.includes(item.kind)),render:facilityRow })),
      { id:'settlements',title:'模型聚居区',items:settlements,render:settlementRow }
    ].map(({id,title,items,render})=>({ id,title,...listed(items,{page:sitePages.get(id)??0},render,16) })) };
  }

  function compare(region) {
    const peers=peersFor(region), peer=store.getRegion(state.peerId)??peers[0];
    const query=state.peerQuery.trim().toLowerCase();
    const peerRow=item=>({ ...location(item),active:item.id===peer?.id });
    const peerMatches=strategyMap.strategyCityOrder.map(city=>city.region).filter(other=>other.id!==region.id &&
      [other.name,other.short,other.id,store.namedAncestors(other)[0]?.name].some(value=>String(value??'').toLowerCase().includes(query)))
      .sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')||a.id-b.id).slice(0,24).map(peerRow);
    const table=peer ? Object.entries(compareMetrics).map(([key,definition])=>{
      const a=definition.value(region),b=definition.value(peer);
      const pair=Number.isFinite(a)&&Number.isFinite(b), scale=Math.max(Math.abs(a),Math.abs(b));
      const years=[definition.year(region),definition.year(peer)];
      return { key,name:definition.short??definition.name,local:Number.isFinite(a)?definition.format(a):'—',
        peer:Number.isFinite(b)?definition.format(b):'—',tone:pair ? a>=b?'ahead':'behind' : '',
        bar:pair&&scale>0 ? Math.abs(a-b)/scale*50 : 0,
        note:pair&&years[0]!==years[1] ? '统计年份或口径不同 · '+years.join(' / ') : '' };
    }) : [];
    if (peer) {
      const specialty=item=>{
        const feature=strategyMap.cities.get(item.id)?.signature;
        return feature ? feature.short+' ×'+formatDetail(feature.quotient) : '—';
      };
      table.push({ key:'specialties',name:'特色行业',local:specialty(region),peer:specialty(peer) });
    }
    return { peers:peers.map(peerRow),peerQuery:state.peerQuery,peerMatches,peer:peer ? location(peer) : null,table };
  }

  return {
    state,archive,cityMedianValues,archiveView,archiveAction,selectArchive,focus,
    needed:()=>state.active ? ['civil','urban-centres','city-industry-blocks'] :
      archiveSections.filter(([id])=>archive.open.has(id)).map(([, , key])=>key),
    open(region,{tab,peerId}={}) {
      selectArchive(region);
      archive.settlement=null;
      sitePages.clear();
      const peer=store.getRegion(peerId);
      Object.assign(state,{ active:true,regionId:region.id,
        tab:Object.prototype.hasOwnProperty.call(tabs,tab)?tab:'citizens',
        peerId:peer&&peer.id!==region.id&&strategyMap.cities.has(peer.id)?peer.id:null,
        peerQuery:'',sites:null,focusSettlementId:null });
      Object.assign(strategyMap.cityView,{active:true,regionId:region.id,settlement:null});
      return ensure(['civil','urban-centres','city-industry-blocks']);
    },
    close() {
      Object.assign(state,{active:false,regionId:null,sites:null,focusSettlementId:null});
      Object.assign(strategyMap.cityView,{active:false,regionId:null,settlements:null,settlement:null});
    },
    change(id,value) {
      if (!state.active) return;
      if (id==='tab'&&Object.prototype.hasOwnProperty.call(tabs,value)) state.tab=value;
      if (id==='peerQuery') state.peerQuery=String(value).slice(0,60);
      if (id==='peer') {
        const peer=store.getRegion(value);
        if (peer&&peer.id!==state.regionId&&strategyMap.cities.has(peer.id)) state.peerId=peer.id;
      }
    },
    pageSites(id,step) {
      const group=sites(current()).groups.find(item=>item.id===id);
      if (group) sitePages.set(id,group.page+Number(step));
    },
    settlements:()=>state.active ? siteSource(current()).settlements : [],
    view() {
      const region=current(), city=strategyMap.cities.get(region?.id);
      if (!state.active || !city) return null;
      prepareStatistics();
      const medals=ranks(region), pop=rankMetrics.population.value(region);
      const panels={ citizens:()=>citizens(region,medals),districts:()=>districts(region),economy:()=>economy(region),
        sites:()=>sites(region),compare:()=>compare(region) };
      const statistics=status(['city-industry-blocks']);
      return { id:region.id,name:region.name,tab:state.tab,tabs:Object.entries(tabs).map(([id,label])=>({id,label,active:id===state.tab})),
        subtitle:store.namedAncestors(region)[0]?.name??(municipalities.has(region.id)?'直辖市':registry.levelLabels[region.level]),
        crest:Number.isFinite(pop)?formatCount(pop>=10000?pop/10000:pop)+(pop>=10000?'万':''):'',
        archetype:city.banner.archetype,accent:industryGroups[city.group]?.[2]??'#c9a45c',ranks:medals,
        statisticsLoading:statistics.loading,statisticsError:statistics.error,...panels[state.tab]() };
    }
  };
}

module.exports = { createCityView };
