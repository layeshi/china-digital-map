'use strict';

const loader = require('../../utils/data-loader');
const { createRegionStore } = require('../../utils/region-store');
const { MapEngine, drawSouthInset } = require('../../utils/map-engine');
const { formatCount } = require('../../utils/format');
const { createThematicController } = require('../../utils/thematic/controller');
const { getNationalIndicators,buildNationalReport,buildLegendDistribution,parseLegendBounds } = require('../../utils/thematic/map-filters');
const { buildAlmanac } = require('../../utils/almanac');

const levelOptions = [
  { key: 'province', label: '省级' }, { key: 'city', label: '地市' }, { key: 'county', label: '区县' }
];
const layers = [
  { key: 'terrain', label: '地形' }, { key: 'population', label: '人口' },
  { key: 'economy', label: '经济' }, { key: 'waters', label: '水系' }
];
const tools = [{ key:'hex', label:'六角格' }, { key:'objects', label:'对象' }, { key:'explorer', label:'探索' }];
const listSize = 24;
const catalogSize = 12;
const profileGroupSize = 12;
const featureSize = 20;

const page = {
  ...require('../../utils/study-page'),
  data: {
    levelOptions, layers, tools, level: 'province', activeLayer: 'terrain',
    mapTitle: '中国全境', mapKicker: '六角地形图', scopeTrail: [],
    legend: null, legendBand: null, scale: null, sheet: 'collapsed', panel: 'details',
    profile: null, ranking: null, blockLoading: false, blockError: false,
    boot: '正在载入离线地图…', bootFailed: false, modal: '', query: '', results: [],
    themeGroups: [], themeGroup: '', themeItems: [], themePage: 1, themePages: 1,
    themeQuery: '', themeMode: 'layer', themeActive: false,
    source: null, catalog: null, catalogItem: null,
    catalogLoading: false, catalogError: false, thematicTab:null, thematicPanel:null,
    objects:null, explorer:null, feature:null, cityView:null, cityFocus:null, nationalIndicators:[], nationalReport:null,
    legendDistribution:null, legendExpanded:false, recentLenses:[], almanac:null
  },

  onLoad(query = {}) {
    this.shareQuery = query;
    wx.showShareMenu?.({ menus: ['shareAppMessage'] });
  },

  onReady() {
    return this.boot();
  },

  async restoreShare() {
    const { layer,level,region,cityView,cityTab,cityPeer,values,band,panel,topic } = this.shareQuery ?? {};
    if (this.thematic.hasLayer(layer)) this.setLayer(layer,{ restore:true });
    const target = this.store.getRegion(region);
    const levelIndex = key => levelOptions.findIndex(item => item.key === key);
    if (target) {
      if (target.level === level) this.store.selectRegion(target.id,true);
      else {
        if (levelIndex(target.level) < levelIndex(level)) this.store.drillRegion(target.id);
        this.store.selectRegion(target.id);
      }
    }
    if (levelIndex(level) >= 0 && this.store.level !== level) this.store.changeLevel(level);
    if (target) this.engine.fitRegion(target,.76,['details','ranking','explorer','thematic'].includes(panel));
    const spec=this.registry.indicatorSpecs[this.engine.layer];
    if (spec) {
      if(this.shareQuery?.commonYears==='1')this.store.commonFamily=require('../../utils/study').catalog(this.registry.indicatorSpecs,this.store.level).byKey[layer];
      this.engine.legendRange=this.registry.isRosterLayer(spec.property)?null:parseLegendBounds(values);
      if (!this.engine.legendRange && /^[0-5]$/.test(String(band))) this.engine.legendBand=Number(band);
      if (this.engine.legendRange) this.setData({legendExpanded:true});
    }
    if (target && (cityView==='1' || panel==='cityView')) {
      if (!this.thematic.strategyMap.cities.has(target.id) || cityPeer)
        await this.thematic.ensure(['city-industry-blocks']);
      if (this.unloaded) return;
      if (this.thematic.strategyMap.cities.has(target.id)) {
        this.openCityView(target.id,{tab:cityTab,peerId:cityPeer});
        return;
      }
    }
    if (panel==='objects') {
      await this.previewTap({currentTarget:{dataset:{key:'objects'}}});
      const id=this.shareQuery?.objectId;
      if (!this.unloaded && typeof id==='string' && /^air-[A-Za-z0-9-]{1,30}$/.test(id)) {
        this.thematic.handleAction('objectRow',{id});
      }
      return;
    }
    if (panel==='explorer' && topic) this.openAdvisors(topic);
    else if (['ranking','explorer','details','thematic'].includes(panel)) {
      this.openPanel(panel==='thematic'&&!this.thematic.getActiveTab()?'details':panel);
      if (panel==='ranking'&&this.data.nationalIndicators.some(item=>item.id===layer&&item.id!=='provinces')) {
        this.reportState={key:layer};
        this.loadReport();
      }
    }
  },

  onShareAppMessage() {
    const layer = this.thematic?.getShareLayer() ?? 'terrain';
    const level = this.store?.level ?? 'province';
    const city=this.thematic?.cityView.state, explorer=this.thematic?.getExplorerState();
    const region = city?.active ? this.store.getRegion(city.regionId) : this.store?.selectedRegion();
    const extra=[];
    if(this.data.panel==='ranking' && this.data.ranking?.fixed)extra.push(['commonYears','1']);
    if (city?.active) {
      extra.push(['cityView','1']);
      if (city.tab!=='citizens') extra.push(['cityTab',city.tab]);
      if (city.tab==='compare' && city.peerId!=null) extra.push(['cityPeer',city.peerId]);
    }
    if (this.engine?.legendRange) extra.push(['values',this.engine.legendRange.join(',')]);
    else if (this.engine?.legendBand!=null) extra.push(['band',this.engine.legendBand]);
    if (this.data.sheet!=='collapsed' && ['ranking','explorer','thematic'].includes(this.data.panel)) {
      extra.push(['panel',this.data.panel]);
      if (this.data.panel==='explorer' && explorer?.mode==='dashboard') extra.push(['topic',explorer.topic]);
    }
    return { title:'九域图志 · '+(this.data.legend?.title ?? '离线地图'),
      path:'/pages/index/index?layer='+encodeURIComponent(layer)+'&level='+encodeURIComponent(level)+
        (region ? '&region='+encodeURIComponent(region.id) : '')+
        extra.map(([key,value])=>'&'+key+'='+encodeURIComponent(value)).join('') };
  },

  onUnload() {
    this.unloaded = true;
    this.engine?.cancelCamera();
    this.thematic?.dispose();
    if (this.frame != null) {
      if (this.frameOnCanvas) this.engine.canvas.cancelAnimationFrame?.(this.frame);
      else clearTimeout(this.frame);
    }
    if (this.engine?.reliefImage) this.engine.reliefImage.onload = null;
  },

  onResize() {
    if (this.engine) this.measureCanvas().then(nodes => { this.layoutMap(nodes); this.drawScatter(); }).catch(() => {});
  },

  measureCanvas() {
    return new Promise((resolve, reject) => {
      const selector = wx.createSelectorQuery();
      selector.select('#map-canvas').fields({ node: true, size: true, rect: true });
      selector.select('#south-canvas').fields({ node: true, size: true });
      selector.exec(nodes => {
        if (nodes?.[0]?.node && nodes?.[1]?.node) resolve(nodes);
        else reject(new Error('地图画布暂不可用'));
      });
    });
  },

  async boot() {
    if (this.booting || this.engine) return;
    this.booting = true;
    this.setData({ boot: '正在载入离线地图…', bootFailed: false });
    try {
      const [atlas, index, bundles, nodes] = await Promise.all([
        loader.loadAsset('atlas'), loader.loadAsset('regions-index'),
        loader.loadAsset('indicator-bundles'), this.measureCanvas()
      ]);
      if (this.unloaded) return;
      this.atlas = atlas;
      this.store = createRegionStore().initialize(atlas, index, bundles);
      this.registry = this.store.registry;
      this.setData({nationalIndicators:getNationalIndicators(this.store)});
      this.openGroups = new Map([['population', 0]]);
      this.themeCache = new Map();
      this.regionStatus = { loading: false, error: null };
      this.onRegionStatus = status => {
        if (this.unloaded) return;
        this.regionStatus = status;
        this.updateMapUI();
        this.queueDraw();
      };
      this.engine = new MapEngine(nodes[0].node, atlas, this.store, {
        onChange: () => this.queueDraw(),
        onHit: hit => this.mapHit(hit),
        onDrill: id => {
          if (!this.data.cityFocus && !(this.explorerActive && this.thematic.getExplorerState().mode==='dashboard')) this.drill(id);
        }
      });
      this.thematic = createThematicController(this.engine,{
        onChange:() => {
          if (this.unloaded) return;
          this.updateMapUI();
          this.queueDraw();
        },
        onDetail:feature => this.showFeature(feature),
        onExplorerLegendClear:() => { this.legendDraft=null; },
        onLayer:key => this.setLayer(key)
      });
      this.layoutMap(nodes);
      this.engine.loadRelief();
      await this.restoreShare();
      if (this.unloaded) return;
      this.setData({ boot: '' });
      this.syncView();
    } catch (error) {
      if (this.engine && this.frame != null) {
        if (this.frameOnCanvas) this.engine.canvas.cancelAnimationFrame?.(this.frame);
        else clearTimeout(this.frame);
        this.frame = null;
      }
      this.thematic?.dispose();
      this.engine = null;
      if (!this.unloaded) this.setData({ boot: '离线地图载入失败。', bootFailed: true });
      console.error(error);
    } finally {
      this.booting = false;
    }
  },

  layoutMap([main, south]) {
    if (!this.engine || this.unloaded) return;
    const screen = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const dpr = screen.pixelRatio;
    this.mapSafeBottom = Math.max(0,(screen.screenHeight ?? 0)-(screen.safeArea?.bottom ?? screen.screenHeight ?? 0));
    this.canvasRect = { left: main.left || 0, top: main.top || 0 };
    this.engine.resize(main.width, main.height, dpr);
    drawSouthInset(south.node, south.node.getContext('2d'), south.width, south.height, dpr, this.atlas);
  },

  drawMap() {
    this.engine.strategyOptions = { panel:this.data.panel,sheet:this.data.sheet,hasScope:Boolean(this.store.parent),safeBottom:this.mapSafeBottom,
      nationalStrip:this.data.sheet!=='full'&&!this.data.cityFocus };
    this.engine.draw();
  },

  queueDraw() {
    if (this.frame != null || this.unloaded || !this.engine) return;
    const render = () => {
      this.frame = null;
      if (this.unloaded || !this.engine) return;
      this.drawMap();
      const scale = this.engine.getScaleBar();
      scale.width = Math.round(scale.width * 10) / 10;
      const description = this.engine.layer === 'hex' ? this.thematic.getLegend().description : '';
      if (description && this.data.legend?.description !== description) this.setData({ legend:{...this.data.legend,description} });
      const previous = this.data.scale;
      if (!previous || ['width', 'km', 'canZoomIn', 'canZoomOut'].some(key => previous[key] !== scale[key])) {
        this.setData({ scale });
      }
    };
    const canvas = this.engine.canvas;
    this.frameOnCanvas = typeof canvas.requestAnimationFrame === 'function';
    this.frame = this.frameOnCanvas ? canvas.requestAnimationFrame(render) : setTimeout(render, 16);
  },

  syncView() {
    const previous = this.regionStatus;
    this.store.syncRegionView(this.store.selected, this.data.panel, this.onRegionStatus);
    if (this.regionStatus === previous) {
      this.updateMapUI();
      this.queueDraw();
    }
  },

  updateMapUI() {
    const { store, registry, engine } = this;
    const ready = store.regionScopeReady();
    const layer = engine.layer;
    const rows = this.thematic.getLegendRows(ready ? store.visible : []);
    const legend = this.thematic.getLegend(rows);
    const legendDistribution=buildLegendDistribution(registry.indicatorSpecs[layer],rows,store.level,
      engine.legendBand,engine.legendRange,registry);
    if (legendDistribution && this.legendDraft) Object.assign(legendDistribution,this.legendDraft);
    const thematicTab = this.thematic.getActiveTab();
    const themeActive = Boolean((thematicTab || registry.indicatorSpecs[layer]) && !['population','economy'].includes(layer));
    const scopeTrail = store.parent ? [...store.namedAncestors(store.parent), store.parent]
      .map(region => ({ id: region.id, name: region.short })) : [];
    this.setData({
      level: store.level, mapTitle: store.parent?.short ?? '中国全境',
      mapKicker: legend.title, scopeTrail, activeLayer: layer, legend, legendBand: engine.legendBand, thematicTab,
      themeActive,legendDistribution,blockLoading: this.regionStatus.loading, blockError: Boolean(this.regionStatus.error)
    });
    this.updatePanel();
    if (this.data.modal === 'source') this.updateSource();
    if (this.data.modal === 'objects') this.setData({ objects:this.thematic.getObjectsView() });
  },

  updatePanel() {
    if (this.data.sheet === 'collapsed') {
      const title = this.store.selectedRegion()?.name || '';
      if (title !== this.data.selectionTitle) this.setData({ selectionTitle: title });
      return;
    }
    if (this.data.panel==='cityView') {
      const view=this.thematic.cityView.view();
      if (!view) return;
      if (view.composition) view.composition=view.composition.map(({segments,...card})=>({...card,stripes:segments}));
      this.setData({cityView:view,cityFocus:{id:view.id,name:view.name}});
      return;
    }
    if (this.data.panel === 'thematic' && this.data.thematicTab) {
      this.setData({ thematicPanel:this.thematic.getPanelView() });
      return;
    }
    if (this.data.panel === 'explorer') {
      this.setData({ explorer:this.thematic.getExplorerView() },() => this.drawScatter());
      return;
    }
    if (this.data.panel === 'ranking') {
      const {layer,legendBand,legendRange}=this.engine;
      const ranking = this.store.getRankingPage(undefined,undefined,undefined,
        layer===this.store.rankingLayer ? {legendBand,legendRange} : {});
      if (this.store.regionScopeReady()) this.store.page = ranking.page;
      const report=this.reportState;
      const nationalReport=report?.key===ranking.key ? buildNationalReport(this.store,report.key,{
        ...report,...(this.reportScope()==='city'?this.thematic.status(['city-industry-blocks']):{})
      }) : null;
      this.setData({ ranking,nationalReport });
      return;
    }
    const profile = this.store.getProfileView(this.store.selected, this.engine.layer);
    if (profile) {
      Object.assign(profile,this.thematic.cityView.archiveView(this.store.selectedRegion()));
      profile.groups = profile.groups.map(group => {
        const open = this.openGroups.has(group.key);
        const pages=Math.max(1,Math.ceil(group.rows.length/profileGroupSize));
        const page=Math.min(pages-1,this.openGroups.get(group.key)??0);
        return {
          key: group.key, title: group.title, count: group.rows.length, open,page,pages,
          rows: open ? group.rows.slice(page*profileGroupSize,(page+1)*profileGroupSize) : []
        };
      });
      profile.showChildren = Boolean(this.showChildren);
      if (!profile.showChildren) profile.children = [];
      profile.childList = profile.childCount > 0 && !profile.drill;
      if (profile.industry) {
        profile.industry.expanded = Boolean(this.showIndustry);
        if (!this.showIndustry) profile.industry.allRows = [];
      }
    }
    this.setData({ profile });
  },

  retryRegions() {
    this.store?.retry();
  },

  resetNational() {
    if (!this.engine) return;
    this.leaveCityView();
    this.store.resetNational();
    this.resetLegend();
    this.setData({ sheet: 'collapsed' });
    this.syncExplorerActivity();
    this.engine.fit();
    this.syncView();
  },

  switchLevel(event) {
    if (!this.engine) return;
    const level = event.currentTarget.dataset.level;
    if (level === this.store.level || !this.store.changeLevel(level)) return;
    this.leaveCityView();
    this.resetLegend();
    if (this.store.parent) this.engine.fitRegion(this.store.parent, 0.8);
    else this.engine.fit();
    this.syncView();
  },

  drill(id) {
    if (!this.store.drillRegion(id)) return;
    this.leaveCityView();
    this.resetLegend();
    this.setData({ panel: 'details', sheet: 'collapsed' });
    this.syncExplorerActivity();
    this.engine.fitRegion(this.store.parent);
    this.syncView();
  },

  drillTap(event) {
    this.drill(event.currentTarget.dataset.id);
  },

  showRegion(id, locate) {
    const region = this.store.selectRegion(id, locate);
    if (!region) return;
    this.showSelection();
    if (locate) {
      this.resetLegend();
      this.engine.fitRegion(region, 0.76, true);
    }
    this.syncView();
  },

  regionTap(event) {
    this.showRegion(event.currentTarget.dataset.id, true);
  },

  showSelection() {
    this.leaveCityView();
    this.showChildren = false;
    this.showIndustry = false;
    this.openGroups = new Map([['population', 0]]);
    this.setData({ panel: 'details', sheet: 'half' });
    this.syncExplorerActivity();
  },

  mapHit(hit) {
    const dashboard=this.explorerActive && this.thematic.getExplorerState().mode==='dashboard';
    const region=this.store.getRegion((hit.region??hit.hit?.raw?.region)?.id);
    if (dashboard && region) {
      this.store.selectRegion(region.id);
      this.thematic.handleAction('advisorRegion',{id:region.id});
      this.syncView();
      return;
    }
    if (hit.type === 'overlay') {
      hit.overlay.onSelect?.(hit.hit, this.engine);
      return;
    }
    if (this.data.cityFocus) return;
    if (this.explorerActive && region) {
      this.thematic.handleAction('explorerRow',{id:region.id});
      return;
    }
    if (hit.type === 'city') {
      this.store.selectCity(hit.index);
      this.showSelection();
      this.syncView();
    } else if (hit.isStrategyCity) {
      this.showRegion(hit.region.id, false);
    } else if (!this.thematic.regionDetail(hit.region)) this.showRegion(hit.region.id, false);
  },

  openCityView(id,{tab,peerId,locate=false}={}) {
    const region=this.store?.getRegion(id);
    if (!this.thematic?.strategyMap.cities.has(region?.id)) return;
    this.store.selectRegion(region.id,locate);
    if (this.engine.layer!=='terrain') this.setLayer('terrain',{restore:true});
    const pending=this.thematic.cityView.open(region,{tab,peerId});
    this.setData({panel:'cityView',sheet:'half',cityFocus:{id:region.id,name:region.name}});
    this.syncExplorerActivity();
    this.engine.fitRegion(region,.76,true,true);
    this.syncView();
    return pending;
  },

  launchCityView(event) {
    const {id,from}=event.currentTarget.dataset;
    if (from) {
      const region=this.store.getRegion(id);
      if (region) this.thematic.cityView.selectArchive(region,from);
    }
    return this.openCityView(id,from?{tab:'compare',peerId:from,locate:true}:{});
  },

  leaveCityView() {
    if (!this.thematic?.cityView.state.active) return;
    this.engine.cancelCamera();
    this.thematic.cityView.close();
    this.setData({panel:'details',cityFocus:null,cityView:null});
  },

  exitCityView() {
    this.leaveCityView();
    this.syncView();
  },

  cityControl(event) {
    const {id,value,step}=event.currentTarget.dataset;
    const city=this.thematic.cityView;
    if (id==='sitePage') city.pageSites(value,step);
    else city.change(id,value??event.detail.value);
    this.updatePanel();
  },

  cityPeerArchive(event) {
    const {id,back}=event.currentTarget.dataset;
    const region=this.store.getRegion(id);
    if (!region) return;
    this.thematic.cityView.selectArchive(region,back?null:this.store.selectedRegion()?.id);
    this.showRegion(id,true);
  },

  cityArchiveToggle(event) {
    const {id,retry}=event.currentTarget.dataset;
    const result=this.thematic.cityView.archiveAction(this.store.selectedRegion(),id,Boolean(retry));
    this.updatePanel();
    this.queueDraw();
    return result;
  },

  focusCitySite(event) {
    const {kind,id}=event.currentTarget.dataset;
    this.thematic.cityView.focus(kind,id);
    this.updatePanel();
    this.queueDraw();
  },

  retryCityView(event) {
    const keys=event.currentTarget.dataset.kind==='statistics'?['city-industry-blocks']:['civil','urban-centres'];
    const result=this.thematic.ensure(keys,true);
    this.updatePanel();
    return result;
  },

  mapTouches(touches = []) {
    const { left, top } = this.canvasRect;
    return touches.map(point => ({
      x: point.x ?? (point.clientX ?? point.pageX) - left,
      y: point.y ?? (point.clientY ?? point.pageY) - top
    }));
  },

  touchStart(event) {
    if (this.engine) this.engine.touchStart(this.mapTouches(event.touches));
  },

  touchMove(event) {
    if (this.engine) this.engine.touchMove(this.mapTouches(event.touches));
  },

  touchEnd(event) {
    if (this.engine) this.engine.touchEnd(this.mapTouches(event.touches), this.mapTouches(event.changedTouches));
  },

  touchCancel() {
    this.engine?.touchCancel();
  },

  zoomTap(event) {
    this.engine?.zoom(Number(event.currentTarget.dataset.factor));
  },

  setLayer(key, options = {}) {
    if (!this.engine || !this.thematic.hasLayer(key)) return;
    if (key!=='terrain') this.leaveCityView();
    const previous=this.engine.layer;
    if (this.reportState?.key!==key) this.reportState=null;
    if (key!==previous) this.legendDraft=null;
    if (this.registry.indicatorSpecs[key]) {
      const group = this.registry.indicatorGroups[this.registry.indicatorSpecs[key].group];
      if (!options.restore && group?.level && !(group.levels ?? [group.level]).includes(this.store.level)) {
        this.store.changeLevel(group.level);
      }
      this.store.rankingLayer = key;
      this.store.page = 0;
    }
    const pending = this.thematic.activate(key);
    if (previous!==this.engine.layer && !this.engine.legendRange && this.data.legendExpanded) this.setData({legendExpanded:false});
    if (!options.restore) this.rememberLens();
    const tab = this.thematic.getActiveTab();
    if (tab && !options.restore && !options.ranking) {
      const topic = this.thematic.getScopeHint();
      const spec = this.registry.indicatorSpecs[this.engine.layer];
      const store = this.store;
      const scope = topic?.scope;
      if (scope && ![store.parent,...store.namedAncestors(store.parent)].some(region => region?.id === scope)) {
        if (store.drillRegion(scope)) this.engine.fitRegion(store.parent,.76,true);
      }
      if (topic?.level && !topic.points && !topic.allLevels && store.level !== topic.level) store.changeLevel(topic.level);
      if (topic?.allLevels && topic.levels?.length && !topic.levels.includes(store.level)) store.changeLevel(topic.levels[0]);
      if (spec && ['energy','impact','science','culture'].includes(spec.group) && store.level !== 'province') store.resetNational();
      if (this.data.panel !== 'explorer') this.setData({ panel:'thematic',sheet:this.data.sheet === 'collapsed' ? 'half' : this.data.sheet });
    } else if (!tab && this.data.panel === 'thematic') this.setData({ panel:'details' });
    this.syncExplorerActivity();
    this.syncView();
    return pending;
  },

  layerTap(event) {
    this.setLayer(event.currentTarget.dataset.key);
  },

  recentLensTap(event) {
    const {key,close}=event.currentTarget.dataset;
    if (close) this.closeModal();
    return this.setLayer(key);
  },

  rememberLens() {
    const id=this.thematic.getShareLayer();
    if (layers.some(item=>item.key===id)) return;
    const names={hexPopulation:'六角格 · 人口密度',hexCrop:'六角格 · 2020 年作物',hexCrop2010:'六角格 · 2010 年作物'};
    const label=names[id]??this.thematic.getLegend().title;
    const recent=[{id,label},...this.data.recentLenses.filter(item=>item.id!==id)].slice(0,3);
    this.setData({recentLenses:recent});
  },

  resetLegend() {
    this.engine.legendBand=null;
    this.engine.legendRange=null;
    this.legendDraft=null;
  },

  refreshLegendFilter() {
    this.store.page=0;
    this.thematic.getExplorerState().page=0;
    this.updateMapUI();
    this.queueDraw();
  },

  bandTap(event) {
    const id = Number(event.currentTarget.dataset.id);
    this.engine.legendBand = this.engine.legendBand === id ? null : id;
    this.engine.legendRange = null;
    this.legendDraft=null;
    this.refreshLegendFilter();
  },

  clearBand() {
    this.resetLegend();
    this.refreshLegendFilter();
  },

  toggleLegendDistribution() {
    this.setData({legendExpanded:!this.data.legendExpanded,
      legendDistribution:{...this.data.legendDistribution,...this.legendDraft}});
  },

  legendInput(event) {
    const {key}=event.currentTarget.dataset;
    const {minValue,maxValue}=this.data.legendDistribution;
    this.legendDraft={minValue,maxValue,...this.legendDraft,[key]:event.detail.value};
  },

  applyLegendRange() {
    const {minValue,maxValue}=this.legendDraft??this.data.legendDistribution??{};
    const range=parseLegendBounds(String(minValue??'')+','+String(maxValue??''));
    if (!range) return wx.showToast({title:'请输入有效的上下限',icon:'none'});
    this.engine.legendRange=range;
    this.engine.legendBand=null;
    this.legendDraft=null;
    this.refreshLegendFilter();
  },

  nationalTap(event) {
    if (!this.engine) return;
    const {key}=event.currentTarget.dataset;
    if (key==='provinces') return this.resetNational();
    if (!this.data.nationalIndicators.some(item=>item.id===key)) return;
    this.reportState={key};
    this.setLayer(key,{ranking:true});
    this.openPanel('ranking');
    return this.loadReport();
  },

  reportScope() {
    return this.reportState?.scope??(this.store.level==='city'?'city':'province');
  },

  loadReport(retry=false) {
    const result=this.reportScope()==='city' ? this.thematic.ensure(['city-industry-blocks'],retry) : null;
    this.updatePanel();
    return result;
  },

  reportControl(event) {
    const {id,value}=event.currentTarget.dataset;
    if (!this.reportState) return;
    if (id!=='retry') this.reportState[id]=value;
    return this.loadReport(id==='retry');
  },

  reportRegion(event) {
    this.showRegion(event.currentTarget.dataset.id, true);
  },

  openAdvisors(topic='council') {
    if (!this.thematic) return;
    const value=typeof topic==='string'?topic:topic.currentTarget.dataset.topic??'council';
    const result=this.thematic.handleAction('explorerControl',{id:'topic',value});
    this.openPanel('explorer');
    return result;
  },

  previewTap(event) {
    const key = event?.currentTarget.dataset.key;
    if (key === 'hex') return this.setLayer('hex');
    if (key === 'objects') {
      if (!this.thematic) return;
      this.setData({ modal:'objects',objects:this.thematic.getObjectsView() });
      return this.thematic.handleAction('objectsOpen');
    }
    if (key === 'explorer') return this.openPanel('explorer');
    wx.showToast({ title: '将在下一阶段启用', icon: 'none' });
  },

  syncExplorerActivity() {
    const active = this.data.panel === 'explorer' && this.data.sheet !== 'collapsed';
    if (active !== Boolean(this.explorerActive)) {
      this.explorerActive = active;
      this.thematic?.handleAction('explorerOpen',{ value:active });
    }
  },

  drawScatter() {
    if (this.unloaded || !this.explorerActive || this.data.explorer?.mode !== 'compare') return;
    const selector = wx.createSelectorQuery();
    selector.select('#scatter-canvas').fields({ node:true,size:true,rect:true });
    selector.exec(nodes => {
      if (this.unloaded || !this.explorerActive || this.data.explorer?.mode !== 'compare') return;
      const node = nodes?.[0];
      if (!node?.node || !node.width || !node.height) return;
      this.scatterReady = true;
      const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio;
      this.thematic.drawScatter(node.node,node.node.getContext('2d'),node.width,node.height,dpr);
    });
  },

  scatterTap(event) {
    const p = event.changedTouches?.[0];
    if (!p || !this.scatterReady || !this.explorerActive || this.data.explorer?.mode !== 'compare') return;
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      this.thematic.handleAction('scatterTap',p);
      return;
    }
    const query = wx.createSelectorQuery();
    query.select('#scatter-canvas').fields({ rect:true });
    query.exec(nodes => {
      const rect = nodes?.[0];
      if (rect && this.explorerActive && this.data.explorer?.mode === 'compare') this.thematic.handleAction('scatterTap',{
        x:(p.clientX ?? p.pageX)-rect.left,y:(p.clientY ?? p.pageY)-rect.top
      });
    });
  },

  explorerBatchStudy() {
    const { rows } = this.thematic.explorerSample();
    if (!rows.length) return;
    const focus = this.data.explorer.focus;
    const selected = rows.find(region => String(region.id) === focus);
    const batch = selected ? [selected,...rows.filter(region => region !== selected).slice(0,5)] : rows.slice(0,6);
    const book = this.notebook();
    book.scope(this.store.level);
    for (const region of batch) book.insert(region.id);
    this.studyPage = Math.floor(book.selected.findIndex(region => region.id === batch[0].id)/4);
    return this.openStudy();
  },

  thematicControl(event) {
    const { mode,id,index,value } = event.currentTarget.dataset;
    const vm = mode === 'explorer' ? this.data.explorer : this.data.thematicPanel;
    const answer = index != null ? vm?.controls[index]?.options[Number(event.detail.value)]?.id :
      value ?? event.detail?.value;
    if (answer == null) return;
    const request = this.thematic.handleAction(mode === 'explorer' ? 'explorerControl' : 'control',{ id,value:answer });
    if (mode !== 'explorer' && id === 'scope') this.syncView();
    if (mode !== 'explorer' && this.engine.layer==='hex' && ['metric','year'].includes(id)) this.rememberLens();
    return request;
  },

  objectInput(event) {
    this.thematic?.handleAction('objectInput',{ value:event.detail.value });
  },

  thematicAction(event) {
    const { action,id,value,step,locate } = event.currentTarget.dataset;
    if (action==='advisorRegion') {
      this.store.selectRegion(id);
      this.syncView();
    }
    return this.thematic?.handleAction(action,{ id,value,step,locate });
  },

  openThematic() { this.openPanel('thematic'); },

  openExplorerMetric(event) {
    this.metricTarget = event.currentTarget.dataset.id;
    this.setData({ metricOptional:['size','color'].includes(this.metricTarget) });
    this.openTheme({ currentTarget:{ dataset:{ mode:'explorer' } } });
  },

  featureRegion(event) {
    this.closeModal();
    this.showRegion(event.currentTarget.dataset.id,true);
  },

  showFeature(feature) {
    if (this.unloaded) return;
    this.featureDetail=feature;
    this.featurePage=0;
    this.updateFeature();
  },

  updateFeature() {
    const {lines,...summary}=this.featureDetail;
    const pages=Math.max(1,Math.ceil(lines.length/featureSize));
    const page=Math.max(0,Math.min(pages-1,this.featurePage));
    this.setData({modal:'feature',feature:{...summary,page,pages,lines:lines.slice(page*featureSize,(page+1)*featureSize)}});
  },

  featurePageTap(event) {
    this.featurePage=this.data.feature.page+Number(event.currentTarget.dataset.step);
    this.updateFeature();
  },

  copyFeatureSource(event) {
    const source = event.currentTarget.dataset.source;
    if (source) wx.setClipboardData({ data:source });
  },

  copyCSV(event) {
    const data = this.thematic?.buildCSV(event.currentTarget.dataset.mode);
    if (data) wx.setClipboardData({ data, success:() => wx.showToast({ title:'已复制 CSV 到剪贴板',icon:'success' }) });
  },

  exportMap() {
    if (!this.engine) return;
    this.drawMap();
    wx.canvasToTempFilePath({
      canvas:this.engine.canvas,fileType:'png',
      success:({tempFilePath}) => {
        const preview = () => wx.previewImage({ current:tempFilePath,urls:[tempFilePath] });
        if (typeof wx.saveImageToPhotosAlbum === 'function') wx.saveImageToPhotosAlbum({
          filePath:tempFilePath,success:() => wx.showToast({ title:'地图图片已保存',icon:'success' }),fail:preview
        });
        else preview();
      },
      fail:() => wx.showToast({ title:'地图图片导出失败',icon:'none' })
    },this);
  },

  toggleSheet() {
    if (!this.store) return;
    const { sheet } = this.data;
    if (sheet==='full') this.leaveCityView();
    this.setData({ sheet: sheet === 'collapsed' ? 'half' : sheet === 'half' ? 'full' : 'collapsed' });
    this.syncExplorerActivity();
    this.syncView();
  },

  closeSheet() {
    this.leaveCityView();
    this.setData({ sheet: 'collapsed' });
    this.syncExplorerActivity();
    this.syncView();
  },

  panelTap(event) {
    this.openPanel(event.currentTarget.dataset.panel);
  },

  openPanel(panel) {
    if (!this.store) return;
    if (panel!=='cityView') this.leaveCityView();
    this.setData({ panel, sheet: this.data.sheet === 'collapsed' ? 'half' : this.data.sheet });
    this.syncExplorerActivity();
    this.syncView();
  },

  openRanking() {
    this.openPanel('ranking');
  },

  rankPage(event) {
    this.store.page += Number(event.currentTarget.dataset.step);
    this.updatePanel();
  },

  toggleChildren() {
    this.showChildren = !this.showChildren;
    this.updatePanel();
  },

  toggleIndustry() {
    this.showIndustry = !this.showIndustry;
    this.updatePanel();
  },

  toggleGroup(event) {
    const key = event.currentTarget.dataset.key;
    if (this.openGroups.has(key)) this.openGroups.delete(key);
    else this.openGroups.set(key, 0);
    this.updatePanel();
  },

  moreGroup(event) {
    const {key,step}=event.currentTarget.dataset;
    const group=this.data.profile.groups.find(item=>item.key===key);
    if (!group?.open) return;
    this.openGroups.set(key, Math.max(0,Math.min(group.pages-1,group.page+Number(step))));
    this.updatePanel();
  },

  openSearch() {
    if (this.store) this.setData({ modal: 'search', query: '', results: this.store.searchRegions() });
  },

  searchInput(event) {
    const query = event.detail.value;
    this.updateAtlasSearch(query);
  },

  selectResult(event) {
    const {id,kind}=event.currentTarget.dataset,item=this.data.results.find(r=>String(r.id)===String(id)&&(!kind||kind===r.kind));
    this.closeModal();
    if(item?.kind==='metric'){this.switchLevel({currentTarget:{dataset:{level:item.level}}});this.setLayer(item.id,{ranking:true});return this.openPanel('ranking')}
    if(item?.kind==='object')return this.thematic.handleAction('objectRow',{id:item.id});
    this.regionTap(event);
  },

  confirmSearch() {
    const first = this.data.results[0];
    if (!first) return;
    this.selectResult({currentTarget:{dataset:first}});
  },

  openTheme(event) {
    if (!this.registry) return;
    const level = this.store.level;
    const themeMode = event.currentTarget.dataset.mode || 'layer';
    const token = level+':'+themeMode;
    if (!this.themeCache.has(token)) {
      const groups = this.thematic.getThemePickerSections(themeMode === 'ranking');
      this.themeCache.set(token,themeMode === 'explorer' ? groups.map(group => ({
        ...group,indicators:group.indicators.filter(item => this.registry.indicatorSpecs[item.id])
      })).filter(group => group.indicators.length) : groups);
    }
    const catalog=this.themeCache.get(token);
    if (themeMode==='ranking' || themeMode==='explorer') {
      const covered=new Set();
      for (const region of this.store.visible) {
        for (const [key,value] of Object.entries(region.metrics)) if (Number.isFinite(value)) covered.add(key);
      }
      const isAvailable=item=>covered.has(this.registry.indicatorSpecs[item.id]?.property);
      this.themeList=catalog.map(group=>({...group,indicators:[...group.indicators].sort((a,b)=>Number(isAvailable(b))-Number(isAvailable(a)))}));
    } else this.themeList=catalog;
    const current = this.themeList;
    const active = themeMode === 'ranking' ? this.store.rankingLayer : themeMode === 'explorer' ?
      this.thematic.getExplorerMetric(this.metricTarget) : this.thematic.getShareLayer();
    const initial = current.find(group => group.indicators.some(item => item.id === active));
    this.setData({ modal: 'theme', themeQuery: '', themeGroup: initial?.key || '',
      themePage: 1, themeMode, themeSelected: active,chooseYears:[],chooseName:'' });
    this.updateTheme();
  },

  updateTheme() {
    const groups = this.themeList;
    const query = this.data.themeQuery.trim().toLowerCase();
    const terms=query.split(/\s+/).filter(Boolean);
    const summaries = groups.map(({ key, name, color, indicators }) => ({ key, name, color, count: indicators.length }));
    const current = groups.find(group => group.key === this.data.themeGroup);
    let items = query ? groups.flatMap(group => group.indicators)
      .filter(item => terms.every(term=>[item.name,item.id,item.year].some(value=>String(value||'').toLowerCase().includes(term))))
      : current?.indicators || [];
    if(this.data.themeMode!=='layer'){
      const families=require('../../utils/study').catalog(this.registry.indicatorSpecs,this.store.level).byKey,seen=new Set();
      items=items.filter(item=>{const f=families[item.id];if(!f||f.members.length===1)return true;if(seen.has(f))return false;seen.add(f);return true})
        .map(item=>{const f=families[item.id];return f?.members.length>1?{...item,name:f.name,grouped:true,year:f.members[0].year+'–'+f.members[f.members.length-1].year}:item});
    }
    const themePages = Math.max(1, Math.ceil(items.length / listSize));
    const themePage = Math.min(Math.max(1, this.data.themePage), themePages);
    this.setData({ chooseYears:[],themeGroups: query ? [] : summaries, themeItems: items.slice((themePage - 1) * listSize, themePage * listSize),
      themePages, themePage });
  },

  themeInput(event) {
    this.setData({ themeQuery: event.detail.value, themePage: 1 });
    this.updateTheme();
  },

  themeGroupTap(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({ themeGroup: this.data.themeGroup === key ? '' : key, themePage: 1 });
    this.updateTheme();
  },

  themePageTap(event) {
    this.setData({ themePage: this.data.themePage + Number(event.currentTarget.dataset.step) });
    this.updateTheme();
  },

  themeTap(event) {
    const key = event.currentTarget.dataset.key;
    if(event.currentTarget.dataset.grouped&&this.data.themeMode!=='layer'&&key){
      const f=require('../../utils/study').catalog(this.registry.indicatorSpecs,this.store.level).byKey[key];
      if(f?.members.length>1){this.setData({chooseYears:f.members.map(m=>({id:m.key,label:m.year})),chooseName:f.name});return}
    }
    this.closeModal();
    if (this.data.themeMode === 'explorer') {
      return this.thematic.handleAction('explorerControl',{ id:this.metricTarget,value:key });
    }
    return this.setLayer(key,{ ranking:this.data.themeMode === 'ranking' });
  },

  openSource(event) {
    if (!this.registry) return;
    const { key, level, id } = event.currentTarget.dataset;
    this.sourceSelection = { key, level: level || this.store.level, id };
    this.sourcePage=0;
    this.setData({ modal: 'source' });
    this.updateSource();
  },

  updateSource() {
    const { key, level, id } = this.sourceSelection;
    const source = this.registry.buildIndicatorSourceView(key, level, id, this.store);
    if (source) {
      source.pages=Math.max(1,Math.ceil(source.sources.length/catalogSize));
      source.page=Math.max(0,Math.min(source.pages-1,this.sourcePage));
      source.sources = source.sources.slice(source.page*catalogSize,(source.page+1)*catalogSize)
        .map(({ id, name, owner }) => ({ id, name, owner }));
    }
    this.setData({ source });
  },

  moreSources(event) {
    this.sourcePage=this.data.source.page+Number(event.currentTarget.dataset.step);
    this.updateSource();
  },

  copySource(event) {
    const source = this.registry.atlasSources[event.currentTarget.dataset.id];
    const url = source?.url;
    if (url) wx.setClipboardData({ data: url });
  },

  openAbout() {
    this.almanacChapter='about';
    this.almanacPage=0;
    this.almanacLicenseOpen=false;
    this.setData({modal:'about'});
    this.updateAlmanac();
  },

  async almanacChapterTap(event) {
    const {id,retry}=event.currentTarget.dataset;
    const chapter=id??this.almanacChapter;
    this.almanacChapter=chapter;
    this.almanacPage=0;
    let pending;
    if (chapter==='sites') pending=this.thematic?.ensure(['civil'],Boolean(retry));
    if (chapter==='sources') pending=this.loadCatalog();
    this.updateAlmanac();
    if (pending) {
      await pending;
      if (!this.unloaded && this.data.modal==='about') this.updateAlmanac();
    }
  },

  updateAlmanac() {
    const chapter=this.almanacChapter;
    const state=chapter==='sites' ? this.thematic?.status(['civil']) : chapter==='sources' ?
      {loading:this.data.catalogLoading,error:this.data.catalogError} : {};
    this.setData({almanac:buildAlmanac(chapter,{...state,civil:this.thematic?.asset('civil'),catalog:this.catalogData,
      page:this.almanacPage,licenseOpen:this.almanacLicenseOpen})});
  },

  almanacPageTap(event) {
    this.almanacPage=this.data.almanac.page+Number(event.currentTarget.dataset.step);
    this.updateAlmanac();
  },

  almanacLicenseTap() {
    this.almanacLicenseOpen=!this.almanacLicenseOpen;
    this.updateAlmanac();
  },

  closeModal() {
    if(this.data.modal==='source'&&this.sourceFromStudy){this.sourceFromStudy=false;this.setData({modal:'study'});return}
    if (this.data.modal === 'objects' || this.data.modal === 'feature') this.thematic?.handleAction('objectsClose');
    this.setData({ modal: '' });
  },

  async openCatalog() {
    this.setData({ modal: 'catalog', catalogItem: null });
    if (await this.loadCatalog() && !this.unloaded && this.data.modal==='catalog') {
      this.catalogPage = 0;
      this.updateCatalog();
    }
  },

  loadCatalog() {
    if (this.catalogData) return Promise.resolve(this.catalogData);
    if (this.catalogPending) return this.catalogPending;
    this.setData({ catalogLoading: true, catalogError: false });
    this.catalogPending=loader.loadAsset('catalog').then(data=>{
      if (data.version !== 1 || !Array.isArray(data.items)) throw new Error('数据目录格式无法识别');
      if (this.unloaded) return;
      this.catalogData = data;
      this.setData({ catalogLoading: false });
      return data;
    }).catch(error=>{
      if (!this.unloaded) this.setData({ catalogLoading: false, catalogError: true });
      console.error(error);
    }).finally(()=>{ this.catalogPending=null; });
    return this.catalogPending;
  },

  updateCatalog() {
    const { release, items } = this.catalogData;
    const pages = Math.max(1, Math.ceil(items.length / catalogSize));
    const page = Math.min(Math.max(this.catalogPage, 0), pages - 1);
    const summaries = items.slice(page * catalogSize, (page + 1) * catalogSize)
      .map(item => ({ id: item.id, title: item.title, size: formatCount(item.bytes / 1024) + ' KiB' }));
    this.setData({ catalog: { release, count: items.length, page, pages, items: summaries }, catalogItem: null });
  },

  catalogPageTap(event) {
    this.catalogPage = this.data.catalog.page + Number(event.currentTarget.dataset.step);
    this.updateCatalog();
  },

  catalogItemTap(event) {
    const id = event.currentTarget.dataset.id;
    const item = this.catalogData.items.find(entry => entry.id === id);
    const catalogItem = item && this.data.catalogItem?.id !== id ? {
      id, scope: item.scope, notes: item.notes, publisher: item.source.publisher, source: item.source.name,
      hasSourceUrl: Boolean(item.source.url), license: item.license?.name || '', asset: item.asset, sha256: item.sha256
    } : null;
    this.setData({ catalogItem });
  },

  copyCatalogSource(event) {
    const { id, field } = event.currentTarget.dataset;
    const url = this.catalogData?.items.find(item => item.id === id)?.[field]?.url;
    if (url) wx.setClipboardData({ data: url });
  }
};

Page(page);
