// Retained as a regression command for the original census skill.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import atlas from '../miniprogram/ai/atlas/indicators.js'
const index=JSON.parse(gunzipSync(readFileSync(new URL('../miniprogram/assets/regions-index.bin',import.meta.url))))
let ok=0,missing=0
for(const r of index.regions.filter(r=>r.level==='city'||[110000,120000,310000,500000].includes(r.id))){
  const d=atlas.queryIndicators({metric:'census',regions:[String(r.id)],operation:'change'}).structuredContent
  const [a,b]=r.profile?.populationHistory||[],row=d.rows[0]
  assert.deepEqual(row.points.map(p=>p.value),[a??null,b??null])
  assert.equal(row.change,a>0&&b>0?b-a:null)
  assert.equal(row.changePercent,a>0&&b>0?Number((100*(b-a)/a).toFixed(2)):null)
  if(d.status==='ok')ok++;else {assert.equal(d.status,'missing');missing++}
}
console.log('PASS census migration', {ok,missing})
