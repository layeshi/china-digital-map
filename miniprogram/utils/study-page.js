'use strict';
const study=require('./study');
const labels={province:'省级',city:'地市',county:'区县'};
function compact(v,start=0){
  const {regions,metrics,keys,...rest}=v;
  const page=Math.max(0,Math.min(start,Math.ceil(regions.length/4)-1)),i=page*4;
  return {...rest,page,pages:Math.ceil(regions.length/4),places:regions.slice(i,i+4),trend:v.trend?{...v.trend,lines:v.trend.lines.slice(i,i+4)}:null,choices:metrics,rows:v.rows.map(r=>({...r,cells:r.cells.slice(i,i+4)}))};
}
module.exports={
  notebook(){
    if(!this.book){let saved;try{saved=wx.getStorageSync('atlas-comparison')}catch{}
      this.book=study.createNotebook(this.registry.indicatorSpecs,this.store.all,saved)}
    return this.book;
  },
  async bookView(){
    const b=this.notebook(),v=b.view(),blocks=[...new Set(b.selected.map(r=>r.block).filter(k=>k&&!this.store.blocks.loaded.has(k)))];
    this.setData({study:compact(v,this.studyPage),studyLoading:!!blocks.length,studyError:false});
    if(!blocks.length)return;
    try{await this.store.loadRegionBlocks(blocks);if(!this.unloaded&&this.data.modal==='study')this.setData({study:compact(b.view(),this.studyPage),studyLoading:false})}
    catch{if(!this.unloaded)this.setData({studyError:true,studyLoading:false})}
  },
  openStudy(e){
    const b=this.notebook(),id=e?.currentTarget?.dataset.id,r=id&&this.store.getRegion(id);
    b.scope(r?.level||this.store.level);if(r)b.insert(r.id);
    if(this.registry.indicatorSpecs[this.engine.layer])b.choose(this.engine.layer);
    this.setData({modal:'study',studyMQ:'',studyRQ:''});this.saveStudy();return this.bookView();
  },
  studySource(e){const {key,id,value}=e.currentTarget.dataset;if(!key||value==='—')return;this.sourceFromStudy=true;this.openSource({currentTarget:{dataset:{key,id,level:this.data.study.level}}})},
  saveStudy(){try{wx.setStorageSync('atlas-comparison',this.notebook().lists)}catch{}},
  studyAction(e){
    const {a,id}=e.currentTarget.dataset,b=this.notebook();
    if(a==='page'){this.studyPage=this.data.study.page+Number(id)}
    else if(a==='region'||a==='metric'){b.filter(a,e.detail.value);this.setData({[a==='region'?'studyRQ':'studyMQ']:e.detail.value})}
    else if(a==='level'){this.studyPage=0;b.scope(id);this.setData({studyRQ:'',studyMQ:''})}
    else if(a==='insert'||a==='remove'||a==='choose'||a==='unpin'){b[a](id);if(a==='insert')this.studyPage=Math.floor((b.selected.length-1)/4)}
    else if(a==='from'||a==='to')b.bound(a,e.detail.value);
    else if(a==='pin')b.pin();
    else if(a==='map'){const v=b.view();this.closeModal();this.switchLevel({currentTarget:{dataset:{level:v.level}}});this.setLayer(v.endKey,{ranking:true});return this.openPanel('ranking')}
    this.saveStudy();return this.bookView();
  },
  rankStudyAction(e){
    const {a}=e.currentTarget.dataset,r=this.data.ranking;
    if(a==='common'){this.store.commonFamily=r.fixed?null:study.catalog(this.registry.indicatorSpecs,this.store.level).byKey[r.key];this.store.page=0;this.updatePanel();return}
    const k=a==='best'?r.bestKey:r.yearKeys[Number(e.detail.value)];
    return this.setLayer(k,{ranking:true});
  },
  async copyStudyNote(e){
    const specs=this.registry.indicatorSpecs,book=e?.currentTarget?.dataset.mode==='study',level=book?this.data.study.level:this.store.level;
    let rows=this.store.visible,scope=(this.store.parent?.name||'全国')+' · '+labels[level],keys=[],details=[];
    if(book){
      const v=this.notebook().view();rows=this.book.selected;keys=v.keys;scope='所选'+labels[level];
      details=[v.regions.map(r=>r.name).join('、'),v.name+'（'+v.unit+'）',...v.rows.map(r=>r.label+'　'+r.cells.join(' / '))];
    }else if(this.data.panel==='explorer'&&this.data.explorer?.mode==='compare'){
      const x=this.thematic.getExplorerState(),report=this.thematic.explorerSample();rows=report.rows;keys=report.keys;
      details=[this.data.explorer.note,'横轴 '+specs[x.x].name+'，纵轴 '+specs[x.y].name,x.query&&'地区搜索 '+x.query,
        '散点范围（横下限、横上限、纵下限、纵上限） '+x.box.map(n=>n==null||n===''?'不限':n).join(' / '),
        ...x.filters.filter(a=>[a.min,a.max].some(v=>v!=null&&v!=='')).map(a=>specs[a.metric].name+' '+(a.min===''||a.min==null?'不限':a.min)+' 至 '+(a.max===''||a.max==null?'不限':a.max))];
    }else if(this.data.panel==='ranking'&&this.data.ranking){
      const r=this.data.ranking;keys=[r.key];details=[(r.fixed?'各年共同样本':'当年有值样本')+'，实际参排 '+r.ranked+' / '+r.total];
      const f=study.catalog(specs,level).byKey[r.key];rows=rows.filter(v=>Number.isFinite(v.metrics[specs[r.key].property])&&(!r.fixed||f.members.every(m=>study.has(v,m)))&&(this.engine.layer!==r.key||this.registry.matchesLegend(v,specs[r.key],level,this.engine.legendBand,this.engine.legendRange)));
    }else{
      const k=this.engine.layer;if(specs[k])keys=[k];details=[this.data.mapKicker,this.store.selectedRegion()?.name,keys.length?'有值地区 '+rows.filter(r=>Number.isFinite(r.metrics[specs[k].property])).length+' / '+rows.length:''];
    }
    if(!book&&specs[this.engine.layer]&&(this.engine.legendRange||this.engine.legendBand!=null))details.push(specs[this.engine.layer].name+' · 图例筛选 '+(this.engine.legendRange?.join(' 至 ')||'第 '+(this.engine.legendBand+1)+' 档'));
    const refs=keys.flatMap(k=>this.registry.sourcesForIndicator(k,level,rows,this.store).map(id=>this.registry.atlasSources[id]).filter(Boolean).map(s=>s.name+' '+(s.url||'')));
    const data=study.note({release:(await this.loadCatalog())?.release,scope,refs,details:[...details,...keys.map(k=>specs[k].name+' · '+study.period(specs[k],level))]});
    if(!this.unloaded)wx.setClipboardData({data});
  },
  updateAtlasSearch(query){
    const regions=this.store.searchRegions(query);
    if(!query.trim()){this.setData({query,results:regions});return}
    const metrics=study.search(this.registry.indicatorSpecs,this.store.level,this.store.coverage,query,8);
    const draw=()=>this.setData({query,results:[...regions,...metrics,...(this.thematic?.searchObjects(query)||[])]});
    draw();
    if(this.thematic&&!this.thematic.asset('civil'))this.thematic.ensure(['civil']).then(()=>{if(!this.unloaded&&this.data.modal==='search'&&this.data.query===query)draw()});
  }
};
