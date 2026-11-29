'use strict';

const terrainArt = require('./art-terrain');
const { civilLayers } = require('./thematic/civil');
const { formatCount } = require('./format');

const chapters = { about:'关于图志',yields:'产出与指标',terrain:'地形与六角格',
  sites:'设施与奇观',tools:'视角与工具',sources:'来源与许可' };
const rows = {
  about:[
    ['单指拖动','平移地图。'],
    ['双指捏合或 +、−','缩放地图。'],
    ['点按行政区或城市旗帜','查看地点档案。双击有下级的行政区可继续下钻。'],
    ['搜索地区','输入地名或区划代码，可定位到省、市或区县。'],
    ['全国 / 层级切换','返回全国，或切换省级、地市、区县。']
  ],
  yields:[
    ['农林','农、林、牧、渔业的就业样本占比。','#b9d077'],
    ['工矿制造','城市旗帜合计采矿、制造、建筑三类就业样本。顶部制造业单列。','#ed9d63'],
    ['GDP','全国显示 2024 年最终核实值，各地年份见指标口径。','#f0cb62'],
    ['科教信息','信息技术服务、科学研究和技术服务、教育三类就业样本占比。','#82cbe9'],
    ['文旅','文化、体育和娱乐业的就业样本占比。','#d7a4e7'],
    ['城市类型与区位商 ×N','区位商等于本地行业占比除以全国占比。图志从样本人数至少 100、当地占比至少 3%、区位商至少 1.2 的行业中选取最高项生成代表行业与旗帜类型。']
  ],
  terrain:[
    ['平原农田','耕地覆盖较高的格点绘有田垄。','fields'],
    ['苍翠林地','林地覆盖较高的格点绘有阔叶林或针叶林。','broadleaf'],
    ['草原与疏植地','草绿色表现较低林地与耕地覆盖的地表。','grass'],
    ['西北干旱盆地与戈壁','西部内陆低覆盖区域采用沙色。','sand'],
    ['山地高原','高海拔区域采用岩色与山体符号。','rock'],
    ['高山雪峰','更高海拔用浅色山峰表现。','snow'],
    ['内陆水网','湖面、河流和湿地使用蓝绿色。','water']
  ].map(([name,note,kind])=>[name,note,terrainArt.biomeColor(kind)]),
  tools:[
    ['城市视角','从地点档案进入，浏览市民、产业、经济、设施和城市对比。','#a2c38f'],
    ['顾问内阁','点按顾问查看各领域图表。点按图表行定位到地图，点按地图上的地区读取排名。','#e4bd72'],
    ['数据探索','选择两个指标查看散点图，按指标和地区筛选表格或复制 CSV。','#9abfe6'],
    ['图例分布与筛选','点按色块筛选分组，或展开数值分布输入上下界。','#aeae83'],
    ['分享与导出 PNG','通过分享按钮传递当前视角，也可导出地图图片。','#b5a4cf']
  ]
};
const intros = {
  about:'九域图志是一份用策略地图呈现的中国地理图册。地图、人口、经济和各类专题来自公开数据。',
  yields:'就业类产出以当地有行业记录的 2020 年七普长表样本为分母。',
  terrain:'全国视角采用约 150 公里格点间距。放大后依次切换至 50 和 15 公里格网。可打开「六角格」查询高程、地表覆盖、人口估计和作物。',
  sites:'在「对象」中开关图层或搜索点位。数量为地图收录的代表点或线段数。',
  sources:'不同图层的数据年份和覆盖范围各异。人口密度按普查人口与估算区划面积计算。'
};
const primarySources = [
  ['阿里云 DataV.GeoAtlas','省、市和区县轮廓','https://datav.aliyun.com/portal/school/atlas/area_selector'],
  ['台澎县市边界资料','台湾县市轮廓','https://github.com/ronnywang/twgeojson'],
  ['公开地形瓦片','格网高程','https://registry.opendata.aws/terrain-tiles/'],
  ['Natural Earth','代表性河流、湖泊和概化交通线网','https://www.naturalearthdata.com/'],
  ['第七次全国人口普查公报','省级人口','https://www.stats.gov.cn/xxgk/sjfb/zxfb2020/202105/t20210511_1817198.html'],
  ['中国人口普查分县资料—2020','就业、教育、住房等区划普查指标','https://github.com/leiii/census/tree/main/data/census'],
  ['中国统计年鉴 2025','省级生产总值','https://www.stats.gov.cn/sj/ndsj/2025/html/C03-09.jpg'],
  ['国家统计局 GDP 最终核实公告','全国生产总值','https://www.stats.gov.cn/sj/zxfbhjd/202512/t20251226_1962144.html'],
  ['中国城市统计年鉴 2023 整理表','地市经济统计及数据说明','https://github.com/Cause-114/CityEdu-Eco/blob/main/data/DATA_NOTES.md'],
  ['县域社会经济数据','部分区县卫生机构床位 · CC BY 4.0','https://doi.org/10.6084/m9.figshare.21541719.v1'],
  ['哥白尼气候变化服务','2020 年土地覆盖','https://cds.climate.copernicus.eu/datasets/satellite-land-cover'],
  ['中国民用航空局','2025 年机场吞吐量','https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202602/t20260226_230119.html'],
  ['WRI 全球电厂数据库','2021 年发布的历史电厂清单','https://datasets.wri.org/datasets/global-power-plant-database'],
  ['联合国教科文组织','世界遗产名录','https://whc.unesco.org/en/statesparties/cn/'],
  ['Karpathy 的 usaciv','地图交互创意参考','https://karpathy.ai/usaciv/']
].map(([name,note,url],id)=>({id,name,note,url}));

const license = `MIT License

Copyright (c) 2022 Lei Dong

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

function buildAlmanac(chapter,{civil,catalog,loading,error,page,licenseOpen}={}) {
  if (!Object.prototype.hasOwnProperty.call(chapters,chapter)) chapter='about';
  const view={ chapter,title:chapters[chapter],intro:intros[chapter]??'',
    chapters:Object.entries(chapters).map(([id,label])=>({id,label,active:id===chapter})),loading:Boolean(loading),error:Boolean(error) };
  if (chapter==='sites') {
    view.rows=Object.entries(civilLayers).map(([id,item])=>({ id,name:item.name,note:item.origin,color:item.color,
      count:Number.isFinite(civil?.counts[id])?formatCount(civil.counts[id])+(['road','rail'].includes(id)?' 段':' 处'):'' }));
  } else if (chapter==='sources') {
    const unique=new Map();
    for (const {source} of catalog?.items??[]) {
      if (source?.url?.startsWith('https://')&&!unique.has(source.url))
        unique.set(source.url,{ id:source.url,url:source.url,name:source.name });
    }
    const size=12, pages=Math.max(1,Math.ceil(unique.size/size));
    const current=Math.max(0,Math.min(pages-1,Number(page)||0));
    Object.assign(view,{ primarySources,secondarySources:[...unique.values()].slice(current*size,(current+1)*size),
      page:current,pages,license:licenseOpen?license:'' });
  } else {
    view.rows=rows[chapter].map(([name,note,color],id)=>({ id,name,note,color:color??'' }));
  }
  return view;
}

module.exports = { buildAlmanac };
