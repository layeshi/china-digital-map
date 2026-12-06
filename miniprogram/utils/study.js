// Shared analysis of the regional records already loaded by either client.
const AtlasStudy = (() => {
  const cache = new WeakMap();
  const period = (s,l) => (typeof s.year === 'string' ? s.year : s.year?.[l]) || '';
  const yearPattern = /(?:19|20)\d{2}/g;
  function catalog(specs,level) {
    if (!cache.has(specs)) cache.set(specs,new Map());
    const levels=cache.get(specs);
    if (levels.has(level)) return levels.get(level);
    const groups=new Map(), byKey={};
    for (const [key,s] of Object.entries(specs)) {
      const label=period(s,level), years=[...new Set(label.match(yearPattern)||[])];
      const year=years.length===1?years[0]:'';
      // Only fold year-stamped IDs when the descriptive name, period basis, group and units also match.
      const clean=v=>year?v.split(year).join(''):v;
      const tag=year && key.includes(year)?JSON.stringify([clean(key),clean(s.name),clean(label),s.group,s.unit]):key;
      let f=groups.get(tag);
      if (!f) {
        f={key,name:s.name,unit:s.unit||'',members:[],group:s.group};
        groups.set(tag,f);
      }
      f.members.push({key,year,label,prop:s.property}); byKey[key]=f;
    }
    const all=[...groups.values()];
    for(const f of all){
      f.members.sort((a,b)=>a.year.localeCompare(b.year));
      if(f.members.length>1)f.name=f.name.replace(/[（(](?:19|20)\d{2}年?\s*[·・]\s*/g,'（').replace(/[（(](?:19|20)\d{2}年?[）)]/g,'').replace(/(?:19|20)\d{2}年/g,'').trim();
    }
    const result={all,byKey}; levels.set(level,result);return result;
  }
  const has=(r,m)=>Number.isFinite(r.metrics?.[m.prop]);
  function coverage(f,rows){
    const years=f.members.map(m=>({...m,count:rows.reduce((n,r)=>n+Number(has(r,m)),0)}));
    const best=years.reduce((a,b)=>b.count>=a.count?b:a);
    return {years,best,common:rows.filter(r=>f.members.every(m=>has(r,m)))};
  }
  function search(specs,level,coverage,query,max=12){
    const q=query.trim().toLowerCase(); if(!q)return [];
    const out=[];
    for(const f of catalog(specs,level).all){
      const tokens=q.split(/\s+/),requested=(q.match(/(?:19|20)\d{2}/)||[])[0];
      const matches=f.members.filter(m=>(!requested||m.year===requested)&&tokens.every(t=>[f.name,m.key,specs[m.key].name,m.label].some(n=>n.toLowerCase().includes(t))));
      if(!matches.length)continue;
      const levels=Object.keys(coverage).filter(l=>matches.some(m=>coverage[l]?.[m.prop]>0));
      const target=levels.includes(level)?level:levels[0]||level;
      const candidates=matches.filter(m=>coverage[target]?.[m.prop]>0);
      const m=candidates[candidates.length-1]||matches[matches.length-1];
      out.push({id:m.key,kind:'metric',name:f.name,level:target,hint:'指标 · '+(f.members.length>1?f.members[0].year+'–'+f.members[f.members.length-1].year:period(specs[m.key],target))+' · '+levels.map(l=>({province:'省级',city:'地市',county:'区县'})[l]).join('/')});
    }
    return out.sort((a,b)=>Number(b.name===q)-Number(a.name===q)||a.name.length-b.name.length).slice(0,max);
  }
  const num=v=>Number.isFinite(v)?String(+v.toFixed(2)):'—';
  function timeline(f,from,to){
    const m=f.members.slice(from,to+1);
    if(m.length<2||m.some(v=>!v.year))return m;
    const byYear=new Map(m.map(v=>[+v.year,v]));
    return Array.from({length:+m[m.length-1].year-(+m[0].year)+1},(_,i)=>byYear.get(+m[0].year+i)||{year:String(+m[0].year+i)});
  }
  function matrix(f,regions,from,to){
    const members=timeline(f,from,to);
    const cells=(m)=>regions.map(r=>num(r.metrics?.[m.prop]));
    const rows=members.map(m=>({key:m.key||'',label:m.year||m.label||'原统计期',cells:cells(m)}));
    if(members.length>1)rows.push({label:'首末期变化'+(f.unit==='%'?'（百分点）':''),cells:regions.map(r=>{
      const a=r.metrics?.[members[0].prop],b=r.metrics?.[members[members.length-1].prop];
      return has(r,members[0])&&has(r,members[members.length-1])?num(b-a):'—';
    })});
    return rows;
  }
  function note({release,scope,details,refs}){
    return ['九域图志 · '+(release||'版本未取得'),scope,...details,'来源',...([...new Set(refs)].filter(Boolean).length?[...new Set(refs)].filter(Boolean):['详见图志指标档案，未绑定独立原表。'])].filter(Boolean).join('\n');
  }
  return {catalog,coverage,search,has,matrix,timeline,note,period,num};
})();
if(typeof module!=='undefined')module.exports=AtlasStudy;

// Keep a separate selection for each administrative level. Selecting another metric never clears it.
function createAtlasNotebook(specs,all,saved={}) {
  const {catalog,period,matrix,num}=AtlasStudy;
  const regions=new Map(all.map(r=>[String(r.id),r])), lists={};
  for(const l of ['province','city','county'])lists[l]=[...new Set(Array.isArray(saved?.[l])?saved[l]:[])].map(id=>regions.get(String(id))).filter(r=>r?.level===l).map(r=>r.id);
  let level='city', key='population',from=0,to=0,fields=[],rq='',mq='';
  function choose(k){
    const f=catalog(specs,level).byKey[k];if(!f)return;
    key=k;from=0;to=f.members.length-1;
  }
  function scope(l){if(!lists[l])return;level=l;rq='';mq='';choose(key);}
  function insert(id){const r=regions.get(String(id));if(!r)return;if(r.level!==level)scope(r.level);if(!lists[level].includes(r.id))lists[level].push(r.id);}
  function view(){
    const f=catalog(specs,level).byKey[key],selected=lists[level].map(id=>regions.get(String(id)));
    const pick=(q,label)=>label.toLowerCase().includes(q.trim().toLowerCase());
    const annual=AtlasStudy.timeline(f,from,to),values=selected.flatMap(r=>annual.map(m=>r.metrics?.[m.prop])).filter(Number.isFinite);
    const lo=values.reduce((a,b)=>Math.min(a,b),Infinity),hi=values.reduce((a,b)=>Math.max(a,b),-Infinity);
    const trend=annual.length<2||!values.length?null:{low:lo,high:hi,lines:selected.map(r=>({id:r.id,name:r.name,bars:annual.map(m=>{
      const value=r.metrics?.[m.prop];return {year:m.year,value:num(value),height:Number.isFinite(value)?(lo===hi?50:4+92*(value-lo)/(hi-lo)):0};
    })}))};
    const member=f.members[to],others=fields.filter(k=>specs[k]&&k!==member.key);
    const extra=others.map(k=>({key:k,label:specs[k].name+' · '+period(specs[k],level)+' '+specs[k].unit,cells:selected.map(r=>Number.isFinite(r.metrics?.[specs[k].property])?String(+r.metrics[specs[k].property].toFixed(2)):'—')}));
    return {trend,level,name:f.name,unit:f.unit,key,from,to,years:f.members.map(m=>m.year||m.label||'原统计期'),endKey:member.key,
      regions:selected.map(r=>({id:r.id,name:r.name})),rows:[...matrix(f,selected,from,to),...extra],
      metrics:catalog(specs,level).all.filter(g=>[g.name,g.key].some(n=>pick(mq,n))).slice(0,16).map(g=>({key:g.members[g.members.length-1].key,name:g.name})),
      matches:rq.trim()?all.filter(r=>r.level===level&&!lists[level].includes(r.id)&&[r.name,String(r.id)].some(n=>pick(rq,n))).slice(0,12).map(r=>({id:r.id,name:r.name})):[],
      fields:fields.map(k=>({key:k,name:specs[k].name})),keys:[...new Set([...f.members.slice(from,to+1).map(m=>m.key),...fields])]};
  }
  choose(key);
  return {view,scope,insert,choose,lists, get selected(){return lists[level].map(id=>regions.get(String(id)))},
    remove(id){lists[level]=lists[level].filter(i=>String(i)!==String(id))},
    filter(type,v){if(type==='region')rq=v;else mq=v},
    bound(side,i){const n=catalog(specs,level).byKey[key].members.length;i=Math.max(0,Math.min(n-1,Number(i)||0));if(side==='from'){from=i;to=Math.max(i,to)}else{to=i;from=Math.min(i,from)}},
    pin(){const k=catalog(specs,level).byKey[key].members[to].key;if(!fields.includes(k))fields.push(k)},
    unpin(k){fields=fields.filter(x=>x!==k)}};
}
if(typeof module!=='undefined')module.exports.createNotebook=createAtlasNotebook;
