'use strict';

const loader = require('../../utils/data-loader');
const { createRegionStore } = require('../../utils/region-store');
const { MapEngine, drawSouthInset } = require('../../utils/map-engine');
const { formatCount } = require('../../utils/format');
const { createThematicController } = require('../../utils/thematic/controller');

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

const page = {
  data: {
    levelOptions, layers, tools, level: 'province', activeLayer: 'terrain',
    mapTitle: '中国全境', mapKicker: '六角地形图', scopeTrail: [],
    legend: null, legendBand: null, scale: null, sheet: 'collapsed', panel: 'details',
    profile: null, ranking: null, blockLoading: false, blockError: false,
    boot: '正在载入离线地图…', bootFailed: false, modal: '', query: '', results: [],
    themeGroups: [], themeGroup: '', themeItems: [], themePage: 1, themePages: 1,
    themeQuery: '', themeMode: 'layer', themeActive: false,
    source: null, sourceCount: 0, catalog: null, catalogItem: null,
    catalogLoading: false, catalogError: false, thematicTab:null, thematicPanel:null,
    objects:null, explorer:null, feature:null
  },

  onLoad(query = {}) {
    this.shareQuery = query;
    wx.showShareMenu?.({ menus: ['shareAppMessage'] });
  },

  onReady() {
    return this.boot();
  },

  restoreShare() {
    const { layer,level,region } = this.shareQuery ?? {};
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
    if (target) this.engine.fitRegion(target,.76);
  },

  onShareAppMessage() {
    const layer = this.thematic?.getShareLayer() ?? 'terrain';
    const level = this.store?.level ?? 'province';
    const region = this.store?.selectedRegion();
    return { title:'华夏数图 · '+(this.data.legend?.title ?? '离线地图'),
      path:'/pages/index/index?layer='+encodeURIComponent(layer)+'&level='+encodeURIComponent(level)+
        (region ? '&region='+encodeURIComponent(region.id) : '') };
  },

  onUnload() {
    this.unloaded = true;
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
        onDrill: id => this.drill(id)
      });
      this.thematic = createThematicController(this.engine,{
        onChange:() => {
          if (this.unloaded) return;
          this.updateMapUI();
          this.queueDraw();
        },
        onDetail:feature => {
          if (!this.unloaded) this.setData({ modal:'feature',feature });
        },
        onLayer:key => this.setLayer(key)
      });
      this.layoutMap(nodes);
      this.engine.loadRelief();
      this.restoreShare();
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
    const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio;
    this.canvasRect = { left: main.left || 0, top: main.top || 0 };
    this.engine.resize(main.width, main.height, dpr);
    drawSouthInset(south.node, south.node.getContext('2d'), south.width, south.height, dpr, this.atlas);
  },

  queueDraw() {
    if (this.frame != null || this.unloaded || !this.engine) return;
    const render = () => {
      this.frame = null;
      if (this.unloaded || !this.engine) return;
      this.engine.draw();
      const scale = this.engine.getScaleBar();
      scale.width = Math.round(scale.width * 10) / 10;
      const description = this.engine.layer === 'hex' ? this.thematic.getLegend().description : '';
      if (description && this.data.legend?.description !== description) this.setData({ 'legend.description':description });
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
    const rows = registry.statisticTopic(layer)?.points
      ? registry.statisticTopic(layer).regions.map(id => store.getRegion(id)).filter(Boolean) : ready ? store.visible : [];
    const legend = this.thematic.getLegend(rows);
    const thematicTab = this.thematic.getActiveTab();
    const themeActive = Boolean((thematicTab || registry.indicatorSpecs[layer]) && !['population','economy'].includes(layer));
    const scopeTrail = store.parent ? [...store.namedAncestors(store.parent), store.parent]
      .map(region => ({ id: region.id, name: region.short })) : [];
    this.setData({
      level: store.level, mapTitle: store.parent?.short ?? '中国全境',
      mapKicker: legend.title, scopeTrail, activeLayer: layer, legend, legendBand: engine.legendBand, thematicTab,
      themeActive, blockLoading: this.regionStatus.loading, blockError: Boolean(this.regionStatus.error)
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
    if (this.data.panel === 'thematic' && this.data.thematicTab) {
      this.setData({ thematicPanel:this.thematic.getPanelView() });
      return;
    }
    if (this.data.panel === 'explorer') {
      this.setData({ explorer:this.thematic.getExplorerView() },() => this.drawScatter());
      return;
    }
    if (this.data.panel === 'ranking') {
      const ranking = this.store.getRankingPage();
      if (this.store.regionScopeReady()) this.store.page = ranking.page;
      this.setData({ ranking });
      return;
    }
    const profile = this.store.getProfileView(this.store.selected, this.engine.layer);
    if (profile) {
      profile.groups = profile.groups.map(group => {
        const open = this.openGroups.has(group.key);
        const size = this.openGroups.get(group.key) || listSize;
        return {
          key: group.key, title: group.title, count: group.rows.length, open,
          rows: open ? group.rows.slice(0, size) : [], more: open && group.rows.length > size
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
    this.store.resetNational();
    this.engine.legendBand = null;
    this.setData({ sheet: 'collapsed' });
    this.syncExplorerActivity();
    this.engine.fit();
    this.syncView();
  },

  switchLevel(event) {
    if (!this.engine) return;
    const level = event.currentTarget.dataset.level;
    if (level === this.store.level || !this.store.changeLevel(level)) return;
    this.engine.legendBand = null;
    if (this.store.parent) this.engine.fitRegion(this.store.parent, 0.8);
    else this.engine.fit();
    this.syncView();
  },

  drill(id) {
    if (!this.store.drillRegion(id)) return;
    this.engine.legendBand = null;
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
      this.engine.legendBand = null;
      this.engine.fitRegion(region, 0.76, true);
    }
    this.syncView();
  },

  regionTap(event) {
    this.showRegion(event.currentTarget.dataset.id, true);
  },

  showSelection() {
    this.showChildren = false;
    this.showIndustry = false;
    this.openGroups = new Map([['population', 0]]);
    this.setData({ panel: 'details', sheet: 'half' });
    this.syncExplorerActivity();
  },

  mapHit(hit) {
    if (hit.type === 'overlay') {
      hit.overlay.onSelect?.(hit.hit, this.engine);
      return;
    }
    if (hit.type === 'city') {
      this.store.selectCity(hit.index);
      this.showSelection();
      this.syncView();
    } else if (this.data.panel === 'explorer' && this.data.sheet !== 'collapsed' && this.data.explorer?.mode === 'compare') {
      this.thematic.handleAction('explorerRow',{ id:hit.region.id });
    } else if (!this.thematic.regionDetail(hit.region)) this.showRegion(hit.region.id, false);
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
    if (this.registry.indicatorSpecs[key]) {
      this.store.rankingLayer = key;
      this.store.page = 0;
    }
    const pending = this.thematic.activate(key);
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

  bandTap(event) {
    const id = Number(event.currentTarget.dataset.id);
    this.engine.legendBand = this.engine.legendBand === id ? null : id;
    this.setData({ legendBand: this.engine.legendBand });
    this.queueDraw();
  },

  clearBand() {
    this.engine.legendBand = null;
    this.setData({ legendBand: null });
    this.queueDraw();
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
    if (!p || !this.scatterReady) return;
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      this.thematic.handleAction('scatterTap',p);
      return;
    }
    const query = wx.createSelectorQuery();
    query.select('#scatter-canvas').fields({ rect:true });
    query.exec(nodes => {
      const rect = nodes?.[0];
      if (rect && this.explorerActive) this.thematic.handleAction('scatterTap',{
        x:(p.clientX ?? p.pageX)-rect.left,y:(p.clientY ?? p.pageY)-rect.top
      });
    });
  },

  thematicControl(event) {
    const { mode,id,index,value } = event.currentTarget.dataset;
    const vm = mode === 'explorer' ? this.data.explorer : this.data.thematicPanel;
    const answer = index != null ? vm?.controls[index]?.options[Number(event.detail.value)]?.id :
      value ?? event.detail?.value;
    if (answer == null) return;
    const request = this.thematic.handleAction(mode === 'explorer' ? 'explorerControl' : 'control',{ id,value:answer });
    if (mode !== 'explorer' && id === 'scope') this.syncView();
    return request;
  },

  objectInput(event) {
    this.thematic?.handleAction('objectInput',{ value:event.detail.value });
  },

  thematicAction(event) {
    const { action,id,value,step,locate } = event.currentTarget.dataset;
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
    this.engine.draw();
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
    this.setData({ sheet: sheet === 'collapsed' ? 'half' : sheet === 'half' ? 'full' : 'collapsed' });
    this.syncExplorerActivity();
    this.syncView();
  },

  closeSheet() {
    this.setData({ sheet: 'collapsed' });
    this.syncExplorerActivity();
    this.syncView();
  },

  panelTap(event) {
    this.openPanel(event.currentTarget.dataset.panel);
  },

  openPanel(panel) {
    if (!this.store) return;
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
    else this.openGroups.set(key, listSize);
    this.updatePanel();
  },

  moreGroup(event) {
    const key = event.currentTarget.dataset.key;
    this.openGroups.set(key, (this.openGroups.get(key) || listSize) + listSize);
    this.updatePanel();
  },

  openSearch() {
    if (this.store) this.setData({ modal: 'search', query: '', results: this.store.searchRegions() });
  },

  searchInput(event) {
    const query = event.detail.value;
    this.setData({ query, results: this.store.searchRegions(query) });
  },

  selectResult(event) {
    this.closeModal();
    this.regionTap(event);
  },

  confirmSearch() {
    const first = this.data.results[0];
    if (!first) return;
    this.closeModal();
    this.showRegion(first.id, true);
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
    this.themeList = this.themeCache.get(token);
    const current = this.themeList;
    const active = themeMode === 'ranking' ? this.store.rankingLayer : themeMode === 'explorer' ?
      this.thematic.getExplorerMetric(this.metricTarget) : this.engine.layer;
    const initial = current.find(group => group.indicators.some(item => item.id === active));
    this.setData({ modal: 'theme', themeQuery: '', themeGroup: initial?.key || '',
      themePage: 1, themeMode, themeSelected: active });
    this.updateTheme();
  },

  updateTheme() {
    const groups = this.themeList;
    const query = this.data.themeQuery.trim().toLowerCase();
    const summaries = groups.map(({ key, name, color, indicators }) => ({ key, name, color, count: indicators.length }));
    const current = groups.find(group => group.key === this.data.themeGroup);
    const items = query ? groups.flatMap(group => group.indicators)
      .filter(item => item.name.toLowerCase().includes(query) || item.id.toLowerCase().includes(query))
      : current?.indicators || [];
    const themePages = Math.max(1, Math.ceil(items.length / listSize));
    const themePage = Math.min(Math.max(1, this.data.themePage), themePages);
    this.setData({ themeGroups: query ? [] : summaries, themeItems: items.slice((themePage - 1) * listSize, themePage * listSize),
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
    this.setData({ modal: 'source', sourceCount: catalogSize });
    this.updateSource();
  },

  updateSource() {
    const { key, level, id } = this.sourceSelection;
    const source = this.registry.buildIndicatorSourceView(key, level, id, this.store);
    if (source) {
      source.more = source.sources.length > this.data.sourceCount;
      source.sources = source.sources.slice(0, this.data.sourceCount)
        .map(({ id, name, owner }) => ({ id, name, owner }));
    }
    this.setData({ source });
  },

  moreSources() {
    this.setData({ sourceCount: this.data.sourceCount + catalogSize });
    this.updateSource();
  },

  copySource(event) {
    const source = this.registry.atlasSources[event.currentTarget.dataset.id];
    const url = source?.url;
    if (url) wx.setClipboardData({ data: url });
  },

  openAbout() {
    this.setData({ modal: 'about' });
  },

  closeModal() {
    if (this.data.modal === 'objects' || this.data.modal === 'feature') this.thematic?.handleAction('objectsClose');
    this.setData({ modal: '' });
  },

  async openCatalog() {
    this.setData({ modal: 'catalog', catalogItem: null });
    if (this.catalogData) {
      this.catalogPage = 0;
      this.updateCatalog();
      return;
    }
    if (this.data.catalogLoading) return;
    this.setData({ catalogLoading: true, catalogError: false });
    try {
      const data = await loader.loadAsset('catalog');
      if (data.version !== 1 || !Array.isArray(data.items)) throw new Error('数据目录格式无法识别');
      if (this.unloaded) return;
      this.catalogData = data;
      this.catalogPage = 0;
      this.updateCatalog();
      this.setData({ catalogLoading: false });
    } catch (error) {
      if (!this.unloaded) this.setData({ catalogLoading: false, catalogError: true });
      console.error(error);
    }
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
      license: item.license?.name || '', asset: item.asset, sha256: item.sha256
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
