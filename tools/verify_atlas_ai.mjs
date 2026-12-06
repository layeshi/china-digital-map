import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createRequire} from 'node:module'
const root=new URL('../',import.meta.url)
const req=createRequire(import.meta.url)
const json=file=>JSON.parse(readFileSync(new URL(file,root)))
const gz=file=>JSON.parse(gunzipSync(readFileSync(new URL(file,root))))
const app=json('miniprogram/app.json'), [skill]=app.agent.skills,api={}
assert.equal(app.agent.skills.length,1)
globalThis.wx={modelContext:{createSkill(path){assert.equal(path,skill.path);return {registerAPI(n,fn){assert(!api[n]);api[n]=fn}}}}}
req('../miniprogram/'+skill.path+'/index');delete globalThis.wx
assert.deepEqual(Object.keys(api),json('miniprogram/'+skill.path+'/mcp.json').apis.map(a=>a.name))
const call=(n,a)=>api[n](a).structuredContent
const q=a=>call('queryIndicators',a), feat=a=>call('queryFeatures',a),search=a=>call('searchAtlas',a)
const db=req('../miniprogram/ai/atlas/store')
const idx=gz('dist/assets/regions-index.bin'),actual=new Map(idx.regions.map(r=>[r.id,r]))
for(const name of readdirSync(new URL('dist/assets/region-data/',root)))for(const r of gz('dist/assets/region-data/'+name))Object.assign(actual.get(r.id),r)
const {employmentGroups,employmentShare}=req('../miniprogram/utils/region-store')
for(const r of actual.values())if(r.profile?.industry){for(const [k,ix] of Object.entries(employmentGroups)){const v=employmentShare(r.profile.industry,r.profile.industrySample,ix);if(v!=null)r.metrics[k]=v}}
const byProp=new Map(db.specs.map(x=>[x.prop,x]))
let checked=0
for(const r of db.regions){
 const real=actual.get(r.id);assert.equal(real.name,r.name)
 for(const [key,v] of Object.entries(real.metrics||{})){const s=byProp.get(key);if(s&&Number.isFinite(v)){const a=db.value(s,r);assert(Math.abs(a-v)<1e-9,'source mismatch '+r.id+'/'+key);checked++}}
 // Cross-check keys missing in the reference as well.
 for(const s of db.specs){if(!Object.hasOwn(real.metrics||{},s.prop))assert.equal(db.value(s,r),undefined)}
}
assert.equal(db.regions.length,actual.size);assert.equal(new Set(db.fs.map(f=>f.id)).size,db.fs.length)
let x=q({metric:'普查常住人口',operation:'change',regions:['成都','杭州'],orderBy:'changePercent'})
assert.deepEqual(x.rows.map(r=>[r.name,r.change,r.changePercent]),[['成都市',5818917,38.49],['杭州市',3235637,37.19]])
assert.equal(q({metric:'census',operation:'change',regions:['成都','三沙']}).status,'partial')
assert.equal(q({metric:'census',operation:'change',regions:['鹤岗']}).rows[0].change,-167394)
assert.equal(q({metric:'财政收入',regions:['成都']}).status,'ambiguous')
assert.equal(q({metric:'常住人口',regions:['成都']}).status,'ok')
assert.equal(q({metric:'density',regions:['朝阳区']}).status,'ambiguous')
assert.equal(q({metric:'density',regions:['朝阳区不存在']}).status,'not_found')
assert.equal(q({metric:'density',regions:['四川'],period:1999}).status,'missing')
assert.equal(q({metric:'density',regions:['四川'],limit:0}).status,'invalid')
assert.equal(q({metric:'density',regions:['四川'],period:2020,periods:[2020]}).status,'invalid')
x=q({metric:'一般公共预算收入',scope:'四川',level:'city',operation:'rank',period:'latestComparable'})
assert(x.rows.length>0);assert(x.rows.every(row=>row.points[0].layer.endsWith('_jurisdiction')))
x=q({metric:'一般公共预算支出',regions:['北京市'],period:2024})
assert.equal(x.unit,'亿元');assert.equal(x.rows[0].value,8396.486)
assert.equal(x.rows[0].points[0].layer,'ds_fiscal_budgetExpenditureWan_2024_jurisdiction')
assert.equal(q({metric:'一般公共预算支出',regions:['东城区'],period:2024}).rows[0].value,260.3516)
const life='series.ds_lifeexpectancy_lifeExpectancy_YEAR_birth'
x=q({metric:'人均预期寿命',regions:['成都'],period:2010})
assert.equal(x.metric,'人均预期寿命（出生时）');assert.equal(x.rows[0].value,77.1);assert.deepEqual(x.periods,[2010])
x=q({metric:life,scope:'全国',level:'city',period:2020,operation:'rank',limit:2,offset:24})
assert.deepEqual(x.rows.map(r=>[r.value,r.rank]),[[81,25],[81,25]])

x=q({metric:'budgetRevenue',scope:'四川',level:'county',operation:'rank',period:'latestComparable',limit:5})
assert.equal(x.rows.length,5);assert(x.rows.every(r=>r.points[0].year===x.periods[0]));assert(x.rows.every((r,i)=>!i||x.rows[i-1].value>=r.value))
assert(x.sources.some(s=>s.url));assert.equal(x.coverage.covered+x.coverage.missing,x.coverage.eligible)
assert.deepEqual(q({metric:'budgetRevenue',scope:'四川',level:'county',operation:'rank',period:x.periods[0],limit:1,offset:1}).rows[0].id,x.rows[1].id)
assert(q({metric:'budgetRevenue',scope:'四川',level:'county',operation:'filter',min:300}).rows.every(r=>r.value>=300))
x=q({metric:'年均 PM₂.₅',operation:'series',regions:['成都']});assert.deepEqual(x.periods,[2022,2023,2024,2025]);assert(x.rows[0].points.every(p=>p.value>0))
assert.equal(q({metric:'pm25Annual2022',regions:['成都'],period:2025}).status,'missing')
assert(search({query:'人口密度',region:'四川'}).rows.some(r=>r.id==='density'&&r.detailPath.includes('region=510000')))
assert(search({query:'机场',kind:'feature'}).rows.some(r=>r.id==='airport'))
assert.equal(search({kind:'metric',limit:1,offset:1}).rows.length,1)
const civil=json('dist/assets/civil.json');assert.equal(feat({type:'airport',operation:'count'}).totalMatches,civil.points.filter(r=>r.kind==='air').length)
assert.equal(feat({type:'airport',id:'air-TFU',operation:'detail'}).rows[0].name,'成都天府机场')
assert(feat({type:'airport',scope:'四川',limit:50}).rows.some(r=>r.id==='air-TFU'))
assert.equal(feat({type:'airport',fromYear:2020}).status,'unsupported')
const quakes=gz('dist/assets/earthquakes.bin');assert.equal(feat({type:'earthquake',operation:'count'}).totalMatches,quakes.events.length)
assert.equal(feat({type:'earthquake',minMagnitude:3}).status,'unsupported')
x=feat({type:'earthquake',scope:'四川',fromYear:2010,toYear:2020,minMagnitude:6});assert.equal(x.totalMatches,2)
assert(x.rows.every(r=>r.magnitude>=6&&r.timeUTC>='2010-'&&r.timeUTC<'2021-'))
assert.equal(feat({type:'airport',id:'does-not-exist',operation:'count'}).totalMatches,0)
console.log('PASS three registered APIs;',db.specs.length,'indicator definitions;',checked,'numeric values matched;',actual.size,'regions;',civil.counts.air,'airports;',quakes.events.length,'earthquakes')
