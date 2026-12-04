'use strict'
const {regions,within,resolveRegion,regionLabel,resolveMetric,census,yearOf,annual,path,value,ref,response,fail}=require('./store')
const rnd=x=>Math.round(x*1e6)/1e6
const levels=['province','city','county']
const municipality=r=>[110000,120000,310000,500000].includes(r.id)
function validCensus(r){return r.level==='city'||municipality(r)}
function observations(f,r){
  if(f===census)return [2010,2020].map((y,i)=>({year:y,period:y+' 年人口普查',value:r.pair[i]>0?r.pair[i]:null,layer:'population',source:()=>[{id:'atlas:census',title:'九域图志城市档案 · 两次人口普查'}]}))
  return f.members.map(s=>{const period=annual(s,r.level),v=value(s,r);return {year:yearOf(period),period,value:Number.isFinite(v)?v:null,layer:s.key,source:()=>ref(s,r)}})
}
function queryIndicators(a={}){
  let resolved=resolveMetric(a.metric)
  // Local disambiguation: e.g. Chengdu cannot use a Taiwan-only series with the same label.
  if(resolved.status==='ambiguous' && a.metric!=='财政收入' && Array.isArray(a.regions) && a.regions.length){
    const rr=a.regions.map(q=>resolveRegion(q).r)
    if(rr.every(Boolean)){
      const options=resolved.candidates.map(c=>resolveMetric(c.id).f).filter(Boolean).filter(f=>
        rr.some(r=>observations(f,r).some(o=>o.value!=null)))
      if(options.length===1)resolved={f:options[0]}
    }
  }
  const {f,...err}=resolved;if(!f)return response(err)
  const op=a.operation||'value',level=a.level
  if(!['value','compare','change','series','rank','filter'].includes(op)||level&&!levels.includes(level))return fail('invalid','不支持此操作或行政层级。')
  if(f.members.some(s=>s.roster)&&!['value','filter'].includes(op))return fail('unsupported','名录仅支持查询是否列入或按原值筛选。')
  let scope=null
  if(a.scope&&a.scope!=='全国'){const m=resolveRegion(a.scope);if(!m.r)return response(m);scope=m.r}
  if(a.regions!==undefined&&(!Array.isArray(a.regions)||!a.regions.length||a.regions.length>30))return fail('invalid','regions 需要 1 至 30 个地区。')
  let targets=[]
  if(a.regions){for(const q of a.regions){const m=resolveRegion(q);if(!m.r)return response(m)
    if(scope&&!within(m.r,scope)||level&&m.r.level!==level)return fail('invalid','指定地区不属指定范围或层级。')
    if(!targets.includes(m.r))targets.push(m.r)
  }}else if(['rank','filter'].includes(op)&&level){
    targets=regions.filter(r=>r.level===level&&(!scope||within(r,scope)))
  }else if(scope&&!['rank','filter'].includes(op))targets=[scope]
  else return fail('invalid','请指定地区，排名或筛选可用 scope 和 level 指定比较范围。')
  if(!targets.length)return fail('not_found','指定范围没有这一层级的地区。')
  if(new Set(targets.map(r=>r.level)).size>1 && !(f===census && targets.every(validCensus)))return fail('invalid','跨地区比较需要使用相同层级。')
  if(f===census&&targets.some(r=>!validCensus(r)))return fail('unsupported','两次普查对比仅覆盖地级地区和直辖市。')
  if(a.order&&!['asc','desc'].includes(a.order)||a.orderBy&&!['value','change','changePercent'].includes(a.orderBy)||
    a.orderBy&&a.orderBy!=='value'&&op!=='change'||a.orderBy==='value'&&op==='change')return fail('invalid','排序字段与操作不匹配。')
  if(a.limit!==undefined&&(!Number.isInteger(a.limit)||a.limit<1||a.limit>50)||
     a.offset!==undefined&&(!Number.isInteger(a.offset)||a.offset<0))return fail('invalid','limit 取 1–50，offset 为非负整数。')
  if([a.min,a.max].some(x=>x!==undefined&&!Number.isFinite(x))||a.min>a.max||
    (a.min!==undefined||a.max!==undefined)&&!['filter','rank'].includes(op))return fail('invalid','数值范围不合法或不适用于当前操作。')
  if(f.unit==='%'&&a.orderBy==='changePercent')return fail('unsupported','百分比指标请使用 change 比较百分点差值。')
  const periodOK=y=>Number.isInteger(y)&&y>=1800&&y<2200
  if(a.period!==undefined&&a.period!=='latestComparable'&&!periodOK(a.period)||a.periods!==undefined&&
    (!Array.isArray(a.periods)||!a.periods.length||a.periods.length>40||!a.periods.every(periodOK))||
    a.period!==undefined&&a.periods!==undefined)return fail('invalid','period 指定单年或 latestComparable，periods 指定年份数组，二者择一。')
  const all=targets.map(r=>({r,obs:observations(f,r)}))
  const possible=[...new Set(all.flatMap(x=>x.obs.map(o=>o.year).filter(Number.isInteger)))].sort((a,b)=>a-b)
  let periods=a.periods?[...new Set(a.periods)].sort((a,b)=>a-b):periodOK(a.period)?[a.period]:null
  if(op==='change'&&!periods&&f===census)periods=[2010,2020]
  if(op==='change'&&periods?.length!==2)return fail('invalid','变化查询需要两个不同年份。',{availableYears:possible})
  if(['value','compare','rank','filter'].includes(op)&&periods&&periods.length!==1)return fail('invalid','此操作只接受一个比较年份。')
  if(!periods&&op==='series')periods=possible
  if(!periods){
    const candidate=[...possible].reverse()
    const common=candidate.find(y=>all.every(x=>x.obs.some(o=>o.year===y&&o.value!=null)))
    if(a.regions&&targets.length>1&&common===undefined&&candidate.some(y=>all.some(x=>x.obs.some(o=>o.year===y&&o.value!=null)))&&candidate.length>1)return fail('not_comparable','所选地区没有共同有值的年份，请指定年份查看缺数情况。',{availableYears:possible})
    const latest=candidate.find(y=>all.some(x=>x.obs.some(o=>o.year===y&&o.value!=null)))
    if(latest===undefined&&(a.period==='latestComparable'||op==='rank'||op==='filter'))return fail('missing','此范围找不到有值的可比年度。',{metric:f.name,rows:[],periods:[],coverage:{eligible:targets.length,covered:0,missing:targets.length,missingRegions:targets.slice(0,30).map(r=>r.name),missingListTruncated:targets.length>30}})
    periods=[(a.regions?common:latest)??latest??candidate[0]??null]
  }
  if(!periods.length||periods.includes(null)&&op!=='value')return fail('unsupported','指标没有可用于这一比较的单年统计期。')
  const sources=new Map(),rawRows=[]
  for(const {r,obs} of all){
    const points=[]
    for(const y of periods){
      const matches=obs.filter(o=>o.year===y),available=matches.filter(o=>o.value!=null)
      if(available.length>1)return fail('ambiguous','该年度有多种指标口径，请指定单个图层 ID。',{candidates:available.map(o=>({id:o.layer,name:o.period}))})
      const o=available[0]||matches[0];const refs=o&&o.value!=null?o.source():[]
      for(const s of refs)sources.set(s.id,s)
      points.push({year:y,period:o?.period||String(y),value:o?.value??null,sourceIds:refs.map(s=>s.id),layer:o?.layer})
    }
    const complete=points.every(x=>x.value!=null),row={...regionLabel(r),points,complete}
    if(op==='change'){
      row.change=complete?rnd(points[1].value-points[0].value):null
      row.changeUnit=f.unit==='%'?'个百分点':f.unit
      row.changePercent=complete&&f.unit!=='%'&&points[0].value>0?rnd(100*row.change/points[0].value):null
      if(f===census&&row.changePercent!=null)row.changePercent=Number(row.changePercent.toFixed(2))
    }
    if(points.length===1)row.value=points[0].value
    rawRows.push(row)
  }
  const covered=rawRows.filter(x=>x.complete).length,missing=rawRows.filter(x=>!x.complete)
  let visible=rawRows
  if(['rank','filter'].includes(op))visible=rawRows.filter(x=>x.complete&&(a.min===undefined||x.value>=a.min)&&(a.max===undefined||x.value<=a.max))
  const field=a.orderBy||(op==='rank'?'value':null)
  if(field)visible=visible.slice().sort((x,y)=>(x[field]==null)-(y[field]==null)||((a.order==='asc'?1:-1)*((x[field]??0)-(y[field]??0)))||x.id-y.id)
  if(op==='rank')visible.forEach((r,i)=>{r.rank=i&&visible[i-1].value===r.value?visible[i-1].rank:i+1})
  const offset=a.offset||0,limit=a.limit||10,rows=visible.slice(offset,offset+limit)
  for(const row of rows){
    const last=row.points.slice().reverse().find(x=>x.value!=null)||row.points[row.points.length-1]
    const r=targets.find(x=>x.id===row.id)
    row.detailLabel=r.name+(f===census?'城市档案':'指标地图')
    row.detailPath=path(last.layer||f.members[0]?.key||'population',r,'details',f===census?{cityView:1,cityTab:'economy'}:{})
  }
  const shown=new Set(rows.flatMap(r=>r.points.flatMap(p=>p.sourceIds)))
  const hasAny=rawRows.some(r=>r.points.some(p=>p.value!=null))
  return response({status:!hasAny?'missing':missing.length?'partial':'ok',operation:op,metric:f.name,metricId:f.id,unit:f.unit,periods,rows,
    coverage:{eligible:targets.length,covered,missing:missing.length,missingRegions:missing.slice(0,30).map(r=>r.name),missingListTruncated:missing.length>30},
    totalMatches:visible.length,nextOffset:offset+rows.length<visible.length?offset+rows.length:null,
    sources:[...shown].map(id=>sources.get(id)),notes:[...(f===census?['按图志收录口径，区划调整可能影响跨年可比性。']:[]),
      ...(op==='rank'?['仅在所选范围同年有值地区中排名，同值并列。']:[]),...(f.unit==='%'&&op==='change'?['差值单位为百分点。']:[])],
    message:!hasAny?'所选地区和统计期未收录可用值。':'请按 rows 回答，保留统计期、单位、来源和覆盖范围。'})
}
module.exports={queryIndicators,observations}
