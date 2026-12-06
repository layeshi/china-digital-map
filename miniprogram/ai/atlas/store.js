'use strict'
const {gunzipSync,utf8Decode}=require('./gunzip')
const blobs=require('./tables')
const cache=new Map()
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function unpack(key) {
  const s=blobs[key], bytes=new Uint8Array(Math.floor(s.replace(/=+$/,'').length*6/8))
  for(let i=0,j=0,v=0,bits=0;i<s.length&&s[i]!=='=';i++){
    v=v<<6|alphabet.indexOf(s[i]); bits+=6
    if(bits>=8){bits-=8;bytes[j++]=v>>bits&255}
  }
  return JSON.parse(utf8Decode(gunzipSync(bytes)))
}
function table(key){if(!cache.has(key))cache.set(key,unpack(key));return cache.get(key)}
const [properties,sourceIds,raw,groups]=table('meta')
const propertiesByName=new Map(properties.map((k,i)=>[k,i]))
const regions=table('geo').map(([id,parent,level,name,short,block,...pair])=>({id,parent,level,name,short,block,pair}))
const byId=new Map(regions.map(r=>[r.id,r]))
const blocks=new Map()
function record(r){
  if(!blocks.has(r.block)){
    const [ids,...fields]=unpack(r.block),rows=new Map(ids.map(id=>[id,[{},{}]]))
    fields.forEach((columns,f)=>Object.entries(columns).forEach(([k,vs])=>{
      if(vs[0]===true)for(let i=1;i<vs.length;i++)rows.get(ids[i-1])[f][k]=vs[i]
      else for(let i=0;i<vs.length;i+=2)rows.get(ids[vs[i]])[f][k]=vs[i+1]
    }))
    blocks.set(r.block,rows)
  }
  return blocks.get(r.block).get(r.id)
}
const norm=x=>String(x==null?'':x).trim().toLowerCase().replace(/\s/g,'').replace(/₂/g,'2').replace(/₅/g,'5')
function within(r,parent){for(let n=r;n;n=byId.get(n.parent))if(n.id===parent.id)return true;return false}
function regionLabel(r){const p=byId.get(r.parent);return {id:r.id,name:r.name,level:r.level,parent:p?.name||''}}
function resolveRegion(s){
  const q=norm(s)
  if(!q)return {status:'invalid',message:'请指定地区。'}
  let hits=regions.filter(r=>String(r.id)===q||norm(r.name)===q||norm(r.short)===q||
    norm(r.name.replace(/(?:特别行政区|自治州|地区|省|市|县|区|盟)$/,''))===q)
  if(!hits.length)hits=regions.filter(r=>{const p=byId.get(r.parent);return p&&[p.name,p.short].some(n=>norm(n+r.name)===q)})
  if(hits.length===1)return {r:hits[0]}
  return {status:hits.length?'ambiguous':'not_found',message:hits.length?'地名有多个匹配，请选择六位代码。':'图志未收录这个地区。',candidates:hits.slice(0,15).map(regionLabel)}
}
const path=(layer,r,panel='details',extra={})=>'/pages/index/index?'+Object.entries({
  layer,level:r?.level||'province',...(r?{region:r.id}:{}),panel,...extra
}).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&')
const yearOf=label=>{const y=[...new Set(String(label||'').match(/(?:19|20)\d{2}/g)||[])];return y.length===1?+y[0]:null}
const annual=(s,level)=>typeof s.period==='string'?s.period:s.period?.[level]||''
const canonical={budgetRevenue2024:'budgetRevenue',gdp2024:'economy'}
const aliases={census:['两次人口普查','普查常住人口','六普七普','人口普查对比'],economy:['GDP','地区生产总值'],budgetRevenue:['一般公共预算收入'],density:['人口密度'],population:['常住人口'],urban:['城镇人口比重']}
const specs=Object.entries(raw).map(([key,[group,name,unit,period,prop,rule,roster,coverage]])=>({key,group,name,unit,period,prop,rule,roster,coverage}))
const families=new Map(),byKey=new Map()
for(const s of specs){
  const base=s.name.replace(/[（(](?:19|20)\d{2}年\s*·\s*([^）)]+)[）)]/g,'（$1）').replace(/[（(](?:19|20)\d{2}年[）)]/g,'').trim()
  // Group only matching ID patterns and labels. Preserve source scope and accounting basis.
  const t=s.key.replace(/(?:19|20)\d{2}/g,'')
  const tag=canonical[s.key]||(['budgetRevenue','economy'].includes(s.key)?s.key:
    t!==s.key?t+'|'+base.replace(/(?:19|20)\d{2}年/g,'')+'|'+s.unit:s.key)
  if(!families.has(tag))families.set(tag,{id:s.key,name:base,members:[],unit:s.unit})
  families.get(tag).members.push(s);byKey.set(s.key,s)
}
const fs=[...families.values()]
for(const f of fs){
  if(f.members.length>1)f.id='series.'+f.members[0].key.replace(/(?:19|20)\d{2}/g,'YEAR')
  else if(f.members[0].name.includes(' · '))f.name=f.members[0].name
  if(f.members.some(s=>s.key==='budgetRevenue'||s.key==='economy')){
    const s=f.members.find(s=>s.key==='budgetRevenue'||s.key==='economy');f.id=s.key;f.name=s.name
  }
  f.alias=aliases[f.id]||[]
  if(f.members.length>1 && f.name.endsWith('）')) f.alias=[...f.alias,f.name.replace(/（[^（）]+）$/,'')]
}
// Generic budget queries use an explicitly scoped fiscal series for its covered years.
for(const id of ['budgetRevenue','budgetExpenditure']){
  const fiscal=fs.find(f=>f.id==='series.ds_fiscal_'+id+'Wan_YEAR_jurisdiction')
  const original=fs.find(f=>f.id===id)
  if(!fiscal||!original)continue
  const years=new Set(fiscal.members.map(s=>yearOf(s.period)))
  const legacy=original.members
  original.members=[...legacy.filter(s=>!years.has(yearOf(s.period))),...fiscal.members]
  for(const layer of legacy){
    if(!fs.some(f=>f.members.includes(layer))){
      fs.push({id:layer.key,name:layer.name,unit:layer.unit,members:[layer],alias:[]})
    }
  }
}
const census={id:'census',name:'普查常住人口',unit:'人',alias:aliases.census,members:[]}
fs.unshift(census)
function resolveMetric(q){
  const t=norm(q);if(!t)return {status:'invalid',message:'请提供指标。'}
  if(t==='财政收入')return {status:'ambiguous',message:'请明确是一般公共预算收入还是税收收入，以及需要的财政口径。',candidates:fs.filter(f=>f.id==='budgetRevenue'||f.name.includes('税收收入')).slice(0,10).map(f=>({id:f.id,name:f.name}))}
  const budgetId={'一般公共预算收入':'budgetRevenue','一般公共预算支出':'budgetExpenditure'}[t]
  const exact=fs.find(f=>budgetId?f.id===budgetId:norm(f.id)===t)
  if(exact)return {f:exact}
  const key=specs.find(s=>norm(s.key)===t)
  if(key)return {f:{id:key.key,name:key.name,unit:key.unit,members:[key],alias:[]}}
  const hits=fs.filter(f=>[f.name,...f.alias,...f.members.map(s=>s.name)].some(n=>norm(n)===t))
  if(hits.length===1)return {f:hits[0]}
  return {status:hits.length?'ambiguous':'not_found',message:hits.length?'同名指标有不同统计口径，请选择指标 ID。':'没有精确匹配的指标，可用 searchAtlas 查目录。',candidates:hits.slice(0,15).map(f=>({id:f.id,name:f.name}))}
}
function ref(s,r){
  const atlas=table('sources'),k=propertiesByName.get(s.prop),src=sourceIds[record(r)[1][k]],policy=s.rule?.byLevel?s.rule.byLevel[r.level]:s.rule
  const ids=Array.isArray(policy)?policy:[src||policy?.byCodePrefix?.[String(r.id).slice(0,4)]||policy?.fallback].filter(Boolean)
  const out=ids.filter(x=>Object.prototype.hasOwnProperty.call(atlas,x)).map(id=>({id,title:atlas[id][0],url:atlas[id][1]||undefined}))
  return out.length?out:[{id:'atlas:'+s.key,title:'九域图志 · '+s.name+'（图志指标档案）'}]
}
function value(s,r){return record(r)[0][propertiesByName.get(s.prop)]}
function response(data){
  // Even Chinese-only UTF-16 text fits within three UTF-8 bytes per code unit.
  if(JSON.stringify(data).length>64000)data={status:'invalid',message:'结果过长，请减小每页数量或缩短年份范围。'}
  return {content:[{type:'text',text:data.message||'请依据结构化结果回答，注明实际统计期、口径与覆盖。'}],structuredContent:data}
}
const fail=(status,message,other={})=>response({status,message,...other})
module.exports={fs,specs,groups,regions,byId,within,norm,byKey,resolveRegion,regionLabel,resolveMetric,census,yearOf,annual,path,value,ref,table,response,fail}
