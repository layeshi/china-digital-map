'use strict'
const {fs,groups,regions,norm,resolveRegion,regionLabel,within,annual,census,yearOf,path,response,fail}=require('./store')
const {observations}=require('./indicators')
const {types,topicLink}=require('./features')
const layers={urbanCenters:'城市聚居区',urbanEvolution:'聚居区历年边界',urbanWup:'聚居区长期预测',cityIndustry:'城市产业',universityResearch:'高校科研',disasterArchive:'灾害档案',hex:'六角地形',terrain:'地形',waters:'主要河流与湖泊',hexPopulation:'六角格人口密度',hexCrop:'2020 年作物',hexCrop2010:'2010 年作物',
  climate:'气候',surfaceWater:'地表水',cyclone:'历史热带气旋',railLink:'铁路联系',airRoutes:'航空线路',freightRoads:'公路货运',mining:'矿业用地',powerPlants:'发电设施',knowledgeSites:'科教设施',disasterCases:'灾害案例'}
function searchAtlas(a={}){
  const q=norm(a.query),kind=a.kind||'all',limit=a.limit??10,offset=a.offset??0
  if(!['all','metric','region','feature','layer'].includes(kind)||!Number.isInteger(limit)||limit<1||limit>50||!Number.isInteger(offset)||offset<0)return fail('invalid','请核对目录类型和分页。')
  if(a.year!==undefined&&!Number.isInteger(a.year))return fail('invalid','年份应为整数。')
  let r
  if(a.region&&a.region!=='全国'){const m=resolveRegion(a.region);if(!m.r)return response(m);r=m.r}
  const rows=[],allow=k=>kind==='all'||kind===k
  function score(values){const s=values.filter(Boolean).map(norm);return !q?1:s.includes(q)?3:s.some(x=>x.includes(q))?2:0}
  if(allow('metric'))for(const f of fs){
    const sample=f.members[0],tag=sample?.group
    const priority=score([f.id,f.name,...f.alias,groups[tag],tag,...f.members.flatMap(s=>[s.name,s.key])])
    if(!priority)continue
    let available,levels
    if(r){
      const obs=observations(f,r).filter(o=>o.value!=null)
      if(!obs.length)continue
      available=[...new Set(obs.map(o=>o.year??o.period))];levels=[r.level]
    }else {
      available=f===census?[2010,2020]:[...new Set(f.members.flatMap(s=>Object.keys(s.coverage||{}).filter(l=>s.coverage[l]>0).map(l=>yearOf(annual(s,l))??annual(s,l))))].filter(Boolean)
      levels=f===census?['city','province（仅直辖市）']:[...new Set(f.members.flatMap(s=>Object.keys(s.coverage||{}).filter(l=>s.coverage[l]>0)))]
    }
    if(a.year&&!available.includes(a.year))continue
    const mapLevel=r?.level||(['province','city','county'].find(l=>levels.includes(l)))||'province'
    const mapSpec=f.members.find(s=>(r?observations({members:[s]},r)[0].value!=null:s.coverage?.[mapLevel]>0)&&(!a.year||yearOf(annual(s,mapLevel))===a.year))
    const layer=f===census?'population':(mapSpec||sample).key
    rows.push({priority,kind:'metric',id:f.id,name:f.name,unit:f.unit,levels,periods:available,detailLabel:f.name+'地图',detailPath:path(layer,r,'details',f===census&&r?{cityView:1,cityTab:'economy'}:{level:mapLevel}),
      operations:f.members.some(s=>s.roster)?['value','filter']:['value','compare','rank','filter',...(available.filter(Number.isInteger).length>=2?['series','change']:[])]})
  }
  if(allow('region')&&!a.year&&(q||kind==='region'))for(const x of regions){
    if(r&&!within(x,r))continue
    const priority=score([x.id,x.name,x.short]);if(priority)rows.push({priority,kind:'region',...regionLabel(x),detailLabel:x.name+'地区档案',detailPath:path('terrain',x)})
  }
  if(allow('feature'))for(const t of Object.values(types)){
    const priority=score([t.id,t.name,...t.aliases]);if(priority&&(!a.year||a.year>=t.years[0]&&a.year<=t.years[t.years.length-1]))rows.push({priority,kind:'feature',id:t.id,name:t.name,years:t.years,operations:t.operations,...topicLink(t,r)})
  }
  if(allow('layer')&&!a.year)for(const [id,name] of Object.entries(layers)){
    const priority=score([id,name]);if(priority)rows.push({priority,kind:'layer',id,name,detailLabel:'打开'+name,detailPath:path(id,r,'thematic'),operations:['map']})
  }
  rows.sort((x,y)=>y.priority-x.priority)
  return response({status:rows.length?'ok':'not_found',totalMatches:rows.length,rows:rows.slice(offset,offset+limit).map(({priority,...v})=>v),nextOffset:offset+limit<rows.length?offset+limit:null,
    message:rows.length?'使用返回的 ID 继续查询，地图入口见 detailPath。':'在指定条件下未找到条目，请调整关键词、地区或年份。'})
}
module.exports=searchAtlas
