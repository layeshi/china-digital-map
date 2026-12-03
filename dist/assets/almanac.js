'use strict';

const almanacChapters={
  about:['关于图志','book'],
  yields:['产出与指标','wheat'],
  terrain:['地形与六角格','hex'],
  sites:['设施与奇观','pins'],
  tools:['视角与工具','chart'],
  sources:['来源与许可','book']
};
let almanacChapter='about';

function almanacAbout() {
  const controls=[
    ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 方向键','平移地图，也可拖动地图'],
    ['滚轮 / <kbd>+</kbd> <kbd>−</kbd> / 双击','缩放地图，触屏可用双指'],
    ['<kbd>0</kbd>','返回全国'],
    ['<kbd>/</kbd> / <kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd>','搜索省、市、区县及区划代码'],
    ['<kbd>L</kbd> / <kbd>Shift+L</kbd>','向前 / 向后切换主图层'],
    ['<kbd>R</kbd>','显示或隐藏地图设施'],
    ['<kbd>C</kbd> / <kbd>E</kbd>','打开或收起顾问内阁 / 数据探索'],
    ['<kbd>?</kbd> / <kbd>Esc</kbd>','百科开关 / 关闭当前弹窗、面板或城市视角']
  ];
  return `<p>九域图志是一份用策略地图呈现的中国地理图册。省级、地市、区县可以逐级下钻。地图、人口、经济和各类专题来自公开数据，格网与图表保留各自口径和覆盖范围。</p>
    <p>地形由约 150、50、15 公里三档六角格绘制。点击地域或城市旗帜可查看地点档案，再进入城市视角或下级区划。</p>
    <h4>键盘与鼠标</h4>
    <table class="almanac-controls"><thead><tr><th scope="col">操作</th><th scope="col">效果</th></tr></thead><tbody>
      ${controls.map(([keys,action])=>`<tr><th scope="row">${keys}</th><td>${action}</td></tr>`).join('')}</tbody></table>
    <p>六角格画布获得焦点后，按回车查询地图中心所在格点。</p>`;
}

function almanacIllustrations(rows) {
  return `<dl class="almanac-illustrations">${rows.map(([symbol,name,note,color])=>`<div>
    <dt><span class="almanac-glyph" style="--ink:${color}">${symbol}</span>${name}</dt><dd>${note}</dd></div>`).join('')}</dl>`;
}

function almanacYields() {
  const rows=[
    ['wheat','农林','#b9d077','农、林、牧、渔业的就业样本占比。'],
    ['gear','工矿制造','#ed9d63','城市旗帜合计采矿、制造、建筑三类就业样本。顶部制造业单列。'],
    ['coins','GDP','#f0cb62','以亿元或万亿元表示。全国显示 2024 年最终核实值，各地年份见指标口径。'],
    ['flask','科教信息','#82cbe9','信息技术服务、科学研究和技术服务、教育三类就业样本占比。'],
    ['spark','文旅','#d7a4e7','取文化、体育和娱乐业的就业样本占比。']
  ];
  return `<p>顶部指标与城市旗帜把公开统计映射到策略地图的产出符号。就业类产出以当地有行业记录的 2020 年七普长表样本为分母，GDP 采用所示年份的官方统计。</p>
    ${almanacIllustrations(rows.map(([name,label,color,note])=>[icon(name),label,note,color]))}
    <h4>城市类型与区位商 ×N</h4>
    <p>区位商等于本地行业占比除以同一行业的全国占比。图志从样本人数至少 100、当地占比至少 3%、区位商至少 1.2 的行业中选择区位商最高的一项，生成代表行业和旗帜类型。城市档案可展开全部行业及全国对照。</p>`;
}

function almanacTerrain() {
  const biomes=[
    ['fields','平原农田','耕地覆盖较高的格点绘有田垄。'],
    ['broadleaf','苍翠林地','林地覆盖较高的格点绘有阔叶林或针叶林。'],
    ['grass','草原与疏植地','以草绿色表现较低林地与耕地覆盖的地表。'],
    ['sand','西北干旱盆地与戈壁','西部内陆低覆盖区域采用沙色地形纹理。'],
    ['rock','山地高原','高海拔区域采用岩色，结合山体地貌符号。'],
    ['snow','高山雪峰','更高海拔用浅色山峰表现。'],
    ['water','内陆水网','湖面、河流和湿地使用蓝绿色。']
  ];
  const tiles=biomes.map(([kind,name,note])=>[
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="#e8ddb1" d="m12 2 8.6 5v10l-8.6 5-8.6-5V7z"/></svg>',
    name,note,terrainArt.biomeColor(kind)
  ]);
  return `<p>全国视角采用约 150 公里格点间距。放大后切换到 50 公里、15 公里格网，显示更细的高程与土地覆盖变化。</p>
    ${almanacIllustrations(tiles)}
    <p>地形底图用高程与地表覆盖绘制示意地貌。若需读数，可进入「六角格」图层查询平均海拔、覆盖比重、人口估计和作物格网。</p>`;
}

function almanacSites() {
  return `<p>从底部「对象」开关图层，或搜索具体点位。以下数字为地图数据所收录的线段或代表点数量。</p>
    <div id="almanac-sites-list"></div>`;
}

function refreshAlmanacSites() {
  if (!byId('about').open || almanacChapter!=='sites') return;
  const labels={road:'双层公路',rail:'枕木铁路'};
  const rows=Object.entries(civilLayers).map(([kind,meta])=>{
    const count=civil.data?.counts[kind];
    const status=Number.isFinite(count)?` · ${formatCivilLayerCount(kind,count)}`:'';
    return [civilLayerIcon(kind),labels[kind]??meta.name,`${meta.origin}${status}`,meta.color];
  });
  byId('almanac-sites-list').innerHTML=almanacIllustrations(rows)+(civil.error?'<p role="status">设施名录暂未载入。</p>':'');
}

function almanacTools() {
  return almanacIllustrations([
    [icon('pins'),'城市视角','从城市地点档案进入，查看市民、产业、经济、设施与城市对比。','#a2c38f'],
    [icon('council'),'顾问内阁','点选顾问查看领域图表。悬停或聚焦地区行和设施行可定位地图，悬停地图可读取当前顾问的指标与排名。','#e4bd72'],
    [icon('chart'),'数据探索','选择两个指标。拖动在散点图上框选，或筛选表格并导出 CSV。','#9abfe6'],
    [icon('hex'),'图例分布与筛选','点选色块筛选分组。展开「数值分布」后可输入上下界，或在直方图上拖动选择范围。','#aeae83'],
    [icon('share'),'分享或导出 PNG','用顶栏分享按钮复制当前地图视角，或下载当前地图的 PNG。','#b5a4cf']
  ]);
}

function refreshAlmanacSources() {
  const sources=new Map();
  for (const {source} of catalogState.data?.items??[]) {
    if (source?.url?.startsWith('https://') && !sources.has(source.url)) sources.set(source.url,source.name);
  }
  byId('almanac-dataset-sources').innerHTML=sources.size
    ? [...sources].map(([url,name])=>`<li><a href="${textHTML(url)}" target="_blank" rel="noopener">${textHTML(name)}</a></li>`).join('')
    : `<li>${catalogState.error?'数据来源暂未载入。':'正在载入数据来源…'}</li>`;
}

function selectAlmanacChapter(chapter) {
  almanacChapter=chapter;
  const nav=byId('almanac-nav');
  for (const button of nav.querySelectorAll('[data-almanac-chapter]')) {
    if (button.dataset.almanacChapter===chapter) button.setAttribute('aria-current','true');
    else button.removeAttribute('aria-current');
  }
  const content=byId('almanac-content');
  for (const page of content.querySelectorAll('[data-almanac-page]')) page.hidden=page.dataset.almanacPage!==chapter;
  content.scrollTop=0;
  if (chapter==='sites') {
    refreshAlmanacSites();
    initializeCivil();
  }
  if (chapter==='sources') {
    refreshAlmanacSources();
    prepareCatalog();
    catalogState.load?.then(refreshAlmanacSources);
  }
}

function openAlmanac(chapter='about') {
  stopKeyboardPan();
  selectAlmanacChapter(chapter);
  const dialog=byId('about');
  if (!dialog.open) dialog.showModal();
  if (chapter==='sites') refreshAlmanacSites();
}

function bindAlmanac() {
  const pages={about:almanacAbout,yields:almanacYields,terrain:almanacTerrain,sites:almanacSites,tools:almanacTools};
  byId('almanac-content').insertAdjacentHTML('afterbegin',Object.entries(pages).map(([key,render])=>{
    const [name,symbol]=almanacChapters[key];
    return `<section class="almanac-page" data-almanac-page="${key}" hidden><h3 class="almanac-heading">${icon(symbol)}${name}</h3>${render()}</section>`;
  }).join(''));
  const nav=byId('almanac-nav');
  nav.innerHTML=Object.entries(almanacChapters).map(([id,[name]])=>
    `<button type="button" data-almanac-chapter="${id}">${name}</button>`).join('');
  nav.addEventListener('click',event=>{
    const chapter=event.target.closest('[data-almanac-chapter]')?.dataset.almanacChapter;
    if (chapter) selectAlmanacChapter(chapter);
  });
}
