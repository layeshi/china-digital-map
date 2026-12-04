'use strict'
const {table,byId,resolveRegion,within,path,response,fail,norm}=require('./store')
const types={
  airport:{id:'airport',name:'民用机场名录',layer:'terrain',aliases:['机场','民用机场','机场名录','air'],years:[2025],operations:['list','count','detail']},
  earthquake:{id:'earthquake',name:'历史地震目录',layer:'quake',aliases:['地震','历史地震','地震事件','quake'],years:[1990,2025],operations:['list','count','detail']}
}
function topicLink(t,r){return {detailLabel:t.id==='airport'?'查看地图对象目录':'查看历史地震专题',
  detailPath:path(t.layer,r,t.id==='airport'?'objects':'thematic')}}
function queryFeatures(a={}){
  const t=Object.values(types).find(t=>[t.id,t.name,...t.aliases].some(x=>norm(x)===norm(a.type)))
  if(!t)return fail('unsupported','已接入民用机场名录和历史地震目录。',{candidates:Object.values(types).map(({id,name})=>({id,name}))})
  const op=a.operation||'list',quake=t.id==='earthquake'
  if(!t.operations.includes(op)||op==='detail'&&!a.id)return fail('invalid','详情查询需要记录 ID。')
  if(a.limit!==undefined&&(!Number.isInteger(a.limit)||a.limit<1||a.limit>50)||a.offset!==undefined&&(!Number.isInteger(a.offset)||a.offset<0))return fail('invalid','分页参数超出范围。')
  let scope
  if(a.scope&&a.scope!=='全国'){const m=resolveRegion(a.scope);if(!m.r)return response(m);scope=m.r}
  const [start,end]=quake?t.years:[2025,2025]
  const from=a.fromYear??start,to=a.toYear??end
  if(!Number.isInteger(from)||!Number.isInteger(to)||from>to)return fail('invalid','年份范围无效。')
  if(from<start||to>end)return fail('unsupported','所选期间超出该资料覆盖期。',{availableYears:t.years})
  if(a.minMagnitude!==undefined&&(!quake||!Number.isFinite(a.minMagnitude)||a.minMagnitude<4.5))return fail('unsupported','最低震级仅适用于地震目录，该目录从 4.5 级起收录。')
  const [src,all]=table(quake?'quake':'air')
  let unresolved=0
  const found=all.filter(v=>{
    if(a.id&&String(v[0])!==String(a.id))return false
    if(a.keyword&&!([v[0],...(!quake?[v[1],v[2]]:[])].some(x=>norm(x).includes(norm(a.keyword)))))return false
    if(quake){const year=new Date(v[1]).getUTCFullYear();if(year<from||year>to||v[2]<(a.minMagnitude??4.5))return false}
    const r=byId.get(v[quake?4:3])
    if(scope&&(!r||!within(r,scope))){if(!r||within(scope,r))unresolved++;return false}
    return true
  })
  if(quake)found.sort((x,y)=>y[1]-x[1]||String(x[0]).localeCompare(String(y[0])))
  const offset=a.offset||0,limit=a.limit||10
  const rows=op==='count'?[]:found.slice(offset,offset+limit).map(v=>{
    const r=byId.get(v[quake?4:3]),detailLabel=quake?'查看历史地震专题':v[1]+'地图详情'
    const row=quake?{id:v[0],timeUTC:new Date(v[1]).toISOString(),magnitude:v[2],magnitudeType:v[3],depthKm:v[5],lon:v[6],lat:v[7]}:
      {id:v[0],name:v[1],code:v[2],lon:v[4],lat:v[5]}
    return {...row,regionId:r?.id??null,region:r?.name??null,detailLabel,detailPath:quake?topicLink(t,null).detailPath:path('terrain',r,'objects',{objectId:v[0]})}
  })
  return response({status:found.length||op==='count'?'ok':'not_found',type:t.id,scope:scope?.name||'全国',totalMatches:found.length,rows,
    nextOffset:op==='list'&&offset+rows.length<found.length?offset+rows.length:null,
    coverage:{fromYear:from,toYear:to,regionUnresolved:unresolved},sources:quake?[{title:'USGS ComCat 地震目录',url:src}]:[
      {title:'民航局 2025 年机场生产统计',url:src.throughput},{title:'OurAirports 机场坐标',url:src.coordinates}],
    notes:[quake?'仅统计目录内记录，时间按 UTC，保留各记录的震级类型。':'统计的是图志收录的民用机场点位，按坐标匹配图志区划。',...(unresolved?['有记录无法判定是否属于所选地区，未计入。']:[])],...topicLink(t,scope)})
}
module.exports={types,topicLink,queryFeatures}
