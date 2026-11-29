'use strict';

const { indicatorValue } = require('./format');

const indicatorGroups = {
  airQuality:{name:'空气质量',icon:'map',colors:['#375e60','#568882','#8fb296','#d5b66f','#db8065']},
  localServices:{name:'市县医疗与通信',icon:'building',colors:['#394e60','#4e7386','#759f9a','#a5ba94','#e2ca8c']},
  freightRoad:{name:'公路货运与充电',icon:'map',colors:['#3b5268','#4e788a','#67a4a3','#a9c49b','#e4ce87']},
  commuting:{name:'城市通勤',icon:'map',colors:['#3c5869','#47788a','#62a4a4','#a3c69e','#e6d591']},
  countyEconomy:{name:'2024 年县域统计',icon:'coins',colors:['#493d50','#71516c','#916c82','#bc9197','#e7c3a5']},
  population: {name:'人口',icon:'users',colors:['#344747','#476455','#63865e','#96a769','#ced691']},
  transport:{name:'交通运输统计',icon:'map',colors:['#304a54','#457184','#6997a2','#96b8ac','#cee2bd']},
  urbanRail:{name:'城市轨道交通',icon:'chart',colors:['#365765','#517f90','#77a6b6','#a5bdcc','#e4d8b3']},
  healthServices:{name:'医疗服务',icon:'building',colors:['#30404b','#365771','#477b91','#70a5aa','#b5ccbb']},
  broadband:{name:'宽带通信',icon:'map',colors:['#37434b','#4b586f','#666f92','#8e93bd','#c0badc']},
  welfare:{name:'社会服务',icon:'users',colors:['#44463b','#646847','#808254','#a1a26e','#d9c98e']},
  science:{name:'高校科研',icon:'book',colors:['#3b4658','#4d5d78','#657ca0','#889cc0','#b8c0e0']},
  culture:{name:'公共文化',icon:'building',colors:['#55404f','#78566a','#9a7083','#bf9099','#dec0ae']},
  energy: {name:'省级电力与可再生能源',icon:'map',colors:['#374c49','#57675c','#78846a','#b0aa75','#e0cd83']},
  impact: {name:'省级自然灾害影响',icon:'map',colors:['#4d4e44','#6d6049','#917750','#bd8b5d','#ecad77']},
  education: {name:'教育',icon:'book',colors:['#403e55','#585478','#746791','#9f85a3','#d0b5cc']},
  economy: {name:'经济与就业',icon:'coins',colors:['#514641','#786048','#9c754d','#c3935d','#ebba76']},
  living: {name:'住房与公共服务',icon:'building',colors:['#30464c','#3b6068','#517f84','#79aca8','#a9d1bd']},
  land: {name:'地形与土地覆盖',icon:'mountain',colors:['#343e39','#4e5b43','#718050','#a3995e','#d6c18a']}
};

const censusYear = '2020 年七普';
const coverageYear = '2020 年遥感估算';
const impactYear = {province:'2024 年 · 省级统计',city:'仅发布省级统计',county:'仅发布省级统计'};
const impactRows = [
  ['impactCropAffected','农作物受灾面积','千公顷',[50,150,300,600]],
  ['impactDroughtCrop','旱灾农作物受灾面积','千公顷',[5,25,100,200]],
  ['impactFloodLandslideCrop','洪涝和地质灾害农作物受灾面积','千公顷',[10,50,150,400]],
  ['impactTyphoonCrop','台风农作物受灾面积','千公顷',[2,20,60,140]],
  ['impactWindHailCrop','风雹农作物受灾面积','千公顷',[2,20,75,150]],
  ['impactColdSnowCrop','低温冷冻和雪灾农作物受灾面积','千公顷',[2,20,75,200]],
  ['impactAffectedPopulation','受灾人口','万人次',[50,150,400,700]],
  ['impactDeadMissing','死亡失踪人口','人',[5,15,40,75]],
  ['impactCollapsedRooms','倒塌房屋间数','万间',[0.1,0.3,0.6,1.2]],
  ['impactDirectLoss','自然灾害直接经济损失','亿元',[25,60,120,250]]
].map(([key,name,unit,breaks])=>[key,'impact',name,unit,impactYear,breaks]);
const energyRows = [
  ['pvTotal','累计光伏装机','万千瓦',[300,1000,3500,6500],'2026 年 9 月底'],
  ['pvCentralized','累计集中式光伏装机','万千瓦',[100,600,1800,3600],'2026 年 9 月底'],
  ['pvDistributed','累计分布式光伏装机','万千瓦',[150,450,1500,3300],'2026 年 9 月底'],
  ['pvHousehold','累计户用光伏装机','万千瓦',[35,150,700,1600],'2026 年 9 月底'],
  ['pvNewTotal','新增光伏装机','万千瓦',[40,150,400,850],'2026 年前三季度'],
  ['pvNewCentralized','新增集中式光伏装机','万千瓦',[0,55,170,400],'2026 年前三季度'],
  ['pvNewDistributed','新增分布式光伏装机','万千瓦',[30,80,220,480],'2026 年前三季度'],
  ['pvNewHousehold','新增户用光伏装机','万千瓦',[12,40,150,360],'2026 年前三季度'],
  ['energyTotalConsumption','可再生能源电力消纳占比','%',[20,32,48,65],'2024 年'],
  ['energyNonHydroConsumption','非水可再生能源电力消纳占比','%',[12,18,27,37],'2024 年'],
  ['energyWindUse','风电利用率','%',[82,90,95,98],'2024 年'],
  ['energySolarUse','光伏发电利用率','%',[75,88,94,98],'2024 年']
].map(([key,name,unit,breaks,year])=>[key,'energy',name,unit,{
  province:year+' · 省级',city:'仅列省级统计',county:'仅列省级统计'
},breaks]);
const baseRows = [
  ['population','population','常住人口','人',censusYear,{province:[2e7,4e7,6.5e7,9e7],city:[.75e6,2e6,4e6,8e6],county:[.1e6,.25e6,.5e6,1e6]},'pop'],
  ['population2022','population','年末常住人口','人',{province:'2022 年末 · 部分省份',city:'2022 年末 · 部分地市',county:'2022 年末 · 部分区县'},{province:[2e7,4e7,6.5e7,9e7],city:[.75e6,2e6,4e6,8e6],county:[.1e6,.25e6,.5e6,1e6]}],
  ['outOfProvinceHukouPct','population','省外户籍人口比重','%',censusYear,[1,3,8,20]],
  ['density','population','人口密度','人/平方公里',censusYear,[50,150,400,1000]],
  ['urban','population','城镇人口比重','%',censusYear,[35,50,65,80]],
  ['urbanization2022','population','常住人口城镇化率','%',{province:'2022 年 · 部分省份',city:'2022 年 · 部分地市',county:'2022 年 · 部分区县'},[35,50,65,80]],
  ['child','population','0–14 岁人口比重','%',censusYear,[12,16,20,24]],
  ['senior','population','65 岁及以上人口比重','%',censusYear,[8,12,16,20]],
  ['gender','population','人口性别比（女=100）','',censusYear,[95,100,105,115]],
  ['household','population','平均家庭户规模','人/户',censusYear,[2.25,2.55,2.85,3.15]],
  ['schooling','education','平均受教育年限','年',censusYear,[8,9,10,11]],
  ['higher','education','大专及以上人口比重','%',censusYear,[6,10,16,24]],
  ['universities','education','普通高等学校','所','2026 年 6 月 17 日 · 教育部名录',{province:[30,65,100,145],city:[2,5,12,30],county:[1,2,4,8]}],
  ['economy','economy','地区生产总值','亿元',{province:'2024 年 · 初步核算',city:'2022 年',county:'2022 年 · 部分区县'},{province:[15000,30000,50000,85000],city:[500,1500,3500,10000],county:[100,300,800,2000]},'gdp'],
  ['gdpPerCapita','economy','人均地区生产总值','元','2022 年 · 部分市县',[50000,80000,120000,180000]],
  ['gdpGrowth','economy','地区生产总值实际增速','%','2022 年 · 部分市县',[0,2,4,7]],
  ['industry','economy','第二产业增加值比重','%', '2022 年 · 部分市县',[25,35,45,55]],
  ['services','economy','第三产业增加值比重','%', '2022 年 · 部分市县',[40,50,60,70]],
  ['retail','economy','社会消费品零售总额','亿元','2022 年 · 部分市县',{province:[5000,10000,20000,40000],city:[300,1000,3000,7000],county:[40,100,250,550]}],
  ['budgetRevenue','economy','一般公共预算收入','亿元','2022 年 · 部分市县',{province:[800,2500,5000,9000],city:[70,150,400,1000],county:[8,25,60,130]}],
  ['budgetExpenditure','economy','一般公共预算支出','亿元','2022 年 · 部分市县',{province:[2000,4000,6500,10000],city:[100,250,500,1200],county:[20,40,70,150]}],
  ['agricultureJobs','economy','农林牧渔就业占比','%',censusYear+'长表',[5,15,30,50]],
  ['knowledgeJobs','economy','知识服务就业占比','%',censusYear+'长表',[4,7,10,15]],
  ['manufacturing','economy','制造业就业占比','%',censusYear+'长表',[5,12,20,30]],
  ['information','economy','信息技术行业就业占比','%',censusYear+'长表',[.5,1,2,4]],
  ['healthcare','living','卫生和社会工作就业占比','%',censusYear+'长表',[1,2,3,5]],
  ['housing','living','人均住房建筑面积','平方米',censusYear+'长表',[30,35,40,50]],
  ['rentalHousingPct','living','租赁住房家庭户比重','%',censusYear+'长表',[3,8,15,28]],
  ['ownerSourceHousingPct','living','自建、购买或继承赠予住房比重','%',censusYear+'长表',[55,70,83,93]],
  ['tapwater','living','住房有管道自来水家庭占比','%',censusYear+'长表',[60,75,90,97]],
  ['cars','living','拥有家用汽车家庭占比','%',censusYear+'长表',[20,30,40,55]],
  ['beds','living','卫生机构床位','张','2019 年 · 部分区县',[300,800,1500,3500]],
  ['incomeAll','living','全体居民人均可支配收入','元','2022 年',[28000,36000,46000,60000]],
  ['incomeUrban','living','城镇居民人均可支配收入','元','2022 年',[36000,44000,55000,68000]],
  ['incomeRural','living','农村居民人均可支配收入','元','2022 年',[17000,23000,31000,40000]],
  ['area','land','行政区面积','平方公里','按图上边界估算',{province:[50000,130000,220000,500000],city:[1500,5000,10000,25000],county:[100,500,1300,3000]}],
  ['elevation','land','平均海拔','米','格网高程估算',[200,600,1500,3500]],
  ['forest','land','林地覆盖比重','%',coverageYear,[5,20,40,65]],
  ['cropland','land','耕地覆盖比重','%',coverageYear,[5,20,40,65]],
  ['built','land','城市用地覆盖比重','%',coverageYear,[1,3,10,25]],
  ['watercover','land','水面覆盖比重','%',coverageYear,[.5,2,5,15]]
];

const levelLabels = {province:'省级',city:'地市',county:'区县'};

function indicatorYear(spec,level) {
  return typeof spec.year === 'string' ? spec.year : spec.year[level];
}
function indicatorBreaks(spec,level) {
  return Array.isArray(spec.breaks) ? spec.breaks : spec.breaks[level]??[];
}

const baseSources = {
  censusNotes:{name:'《中国人口普查年鉴—2020》编辑说明',url:'https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/html/note.htm',owner:'国家统计局'},
  censusMobility:{name:'第七次全国人口普查人口城乡及流动情况公报',url:'https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/html/fu03g.pdf',owner:'国家统计局'},
  census:{name:'《中国人口普查分县资料—2020》电子数据',url:'https://github.com/leiii/census/tree/main/data/census',owner:'董磊等整理，原始数据为第七次全国人口普查'},
  provincialPopulation:{name:'第七次全国人口普查公报（第三号）',url:'https://www.stats.gov.cn/xxgk/sjfb/zxfb2020/202105/t20210511_1817198.html',owner:'国家统计局'},
  provincialGDP:{name:'《中国统计年鉴 2025》表 3-9',url:'https://www.stats.gov.cn/sj/ndsj/2025/html/C03-09.jpg',owner:'国家统计局'},
  cityEconomy:{name:'《中国城市统计年鉴 2023》整理表',url:'https://github.com/Cause-114/CityEdu-Eco/blob/main/data/DATA_NOTES.md',owner:'原始年鉴由国家统计局编制；城市公开整理表'},
  beijingGDP:{name:'北京城六区生产总值',url:'https://www.beijing.gov.cn/fuwu/lqfw/gggs/202309/P020230908532430154505.pdf',owner:'北京市人民政府网站'},
  shenzhenGDP:{name:'深圳市 2022 年统计公报表 1',url:'https://tjj.sz.gov.cn/zwgk/zfxxgkml/tjsj/tjgb/content/post_10577661.html',owner:'深圳市统计局、国家统计局深圳调查队'},
  chongqingGDP:{name:'《重庆统计年鉴 2023》表 20.2',url:'https://tjj.cq.gov.cn/cslm/tjsjzl/202409/P020240913359957568424.pdf',owner:'重庆市统计局'},
  beds:{name:'县域社会经济数据',url:'https://doi.org/10.6084/m9.figshare.21541719.v1',owner:'陈雅涵整理，CC BY 4.0'},
  elevation:{name:'地形瓦片公开数据',url:'https://registry.opendata.aws/terrain-tiles/',owner:'Mapzen'},
  land:{name:'卫星土地覆盖分类',url:'https://cds.climate.copernicus.eu/datasets/satellite-land-cover',owner:'哥白尼气候变化服务'},
  worldpop:{name:'WorldPop 2020 · 联合国人口总量校准系列',url:'https://doi.org/10.5258/SOTON/WP00671',owner:'WorldPop / University of Southampton · CC BY 4.0'},
  mapspam:{name:'MapSPAM 2020 v2.0 Release 2',url:'https://doi.org/10.7910/DVN/SWPENT',owner:'国际食物政策研究所 IFPRI · 派生数据 CC BY-SA 4.0'},
  mapspam2010:{name:'MapSPAM 2010 V2r0',url:'https://doi.org/10.7910/DVN/PRFF8V',owner:'国际食物政策研究所 IFPRI · CC BY 4.0'},
  mining:{name:'Global-scale mining polygons (Version 2)',url:'https://doi.pangaea.de/10.1594/PANGAEA.942325',owner:'Maus 等 · 派生数据 CC BY-SA 4.0'},
  universities:{name:'全国高等学校名单',url:'https://www.moe.gov.cn/jyb_xxgk/s5743/s5744/202606/t20260618_1441074.html',owner:'教育部，2026 年 6 月 17 日'},
  boundaries:{name:'DataV.GeoAtlas 地理小工具',url:'https://datav.aliyun.com/portal/school/atlas/area_selector',owner:'阿里云'},
  taiwanBoundaries:{name:'台澎县市边界资料',url:'https://github.com/ronnywang/twgeojson',owner:'原始边界由台湾地区测绘部门发布'}
};

const indicatorNotes = {
  population:'常住人口为 2020 年 11 月 1 日零时普查数；区划代码和名称与现有地图能匹配时才展示。',
  population2022:'采用地方统计年鉴或公报发布的 2022 年末常住人口。以万人公布的数值换算为人，原表精度维持。',
  outOfProvinceHukouPct:'七普常住人口中，户口登记地在本省以外的人数占比。分子按原表户籍登记地分类，分母为本地全部常住人口。表示普查时点的人口构成。',
  rentalHousingPct:'住房来源为租赁的家庭户占七普长表家庭户的比重。长表抽取约 10% 住户，分母采用原表家庭户数。',
  ownerSourceHousingPct:'住房来源登记为自建、购买、继承或赠予的家庭户合计，占七普长表家庭户数的比重。仅在五类住房来源分项完整且与家庭户数核对一致时计算。指标描述住房来源。',
  density:'2020 年常住人口除以地图中该区划的近似面积，单位为人/平方公里。',
  urban:'城镇人口除以常住人口，采用普查的城乡分类口径。',
  urbanization2022:'采用地方公布的 2022 年城镇化率。同一地方年鉴同时给出年末城镇和全部常住人口时，可据这两项计算。',
  child:'0–14 岁人口占总人口的比重，按普查年龄组汇总。',
  senior:'65 岁及以上人口占总人口的比重，按普查年龄组汇总。',
  gender:'每 100 位女性对应的男性人数。',
  household:'家庭户人口的平均每户人数，采用普查的家庭户口径。',
  schooling:'普查分县资料所列的平均受教育年限，使用两性合计值。',
  higher:'大专及以上人口数除以常住人口，统计范围包含大学专科、本科及以上。',
  universities:'按普通高校名录的所在地汇总，含普通本科和高职（专科）院校。一所学校计一个机构。区县仅保留名录中可直接匹配的所在地。',
  economy:'按现价计。省级采用初步核算数，地市采用全市或全地区口径，区县取已核对的地方公开表。比较时请查看层级及年份。',
  gdpPerCapita:'地方统计年鉴公布的 2022 年人均地区生产总值，采用年鉴原值。',
  gdpGrowth:'地方统计年鉴公布的 2022 年地区生产总值同比增速，按可比价格计算。年鉴使用上年等于 100 的指数时，以指数减 100 换算。',
  industry:'第二产业增加值除以地区生产总值。使用全市、全地区或区县范围的同年统计。',
  services:'第三产业增加值除以地区生产总值。使用全市、全地区或区县范围的同年统计。',
  retail:'地方统计年鉴报告的社会消费品零售总额，统一换算为亿元。',
  budgetRevenue:'地方统计年鉴报告的一般公共预算收入，统一换算为亿元。',
  budgetExpenditure:'地方统计年鉴报告的一般公共预算支出，统一换算为亿元，按原表行政口径。',
  incomeAll:'统计年鉴报告的全体居民人均可支配收入，采用当年名义值。',
  incomeUrban:'统计年鉴报告的城镇居民人均可支配收入，采用当年名义值。',
  incomeRural:'统计年鉴报告的农村居民人均可支配收入，采用当年名义值。',
  agricultureJobs:'农林牧渔业就业人数除以七普长表有行业记录的就业人数。',
  knowledgeJobs:'信息传输、软件和信息技术服务业，科学研究和技术服务业，以及教育三项就业人数之和，除以七普长表有行业记录的就业人数。',
  manufacturing:'制造业就业人数占普查长表中有行业记录的就业人数的比重。',
  information:'信息传输、软件和信息技术服务业就业人数占普查长表中有行业记录的就业人数的比重。',
  healthcare:'卫生和社会工作就业人数占普查长表中有行业记录的就业人数的比重。',
  housing:'采用人口普查分县资料报告的人均住房建筑面积，以普查长表所列口径为准。',
  tapwater:'住房内有管道自来水的家庭户数占普查长表家庭户数的比重。',
  cars:'拥有家用汽车的家庭户数占普查长表家庭户数的比重。',
  beds:'采用县域统计资料中卫生机构床位的绝对数量，仅展示有匹配记录的区县。',
  area:'按地图边界进行等面积投影后计算多边形面积。结果会受边界和水域画法影响。',
  elevation:'按区划内高程格网做面积加权；区划没有落入格网样本时以代表点高程估算。',
  forest:'林地为选定的 CCI 树木覆盖、混合树木覆盖及部分淹水森林分类。按区划内有效分类像元的面积加权。',
  cropland:'选定的雨养、灌溉及耕地占优势的混合分类。按区划内有效分类像元的面积加权。',
  built:'选取 CCI 城市用地分类（190）。按区划内有效分类像元的面积加权。',
  watercover:'选取 CCI 水体分类（210）。按区划内有效分类像元的面积加权，海岸地区会受到区划水域范围影响。'
};


const rosterLegend = [['#8cbb8f','列入 2021 年名单'],['#626b65','其余区县']];
const rowBundles = [
  'knowledgeIndicatorRows', 'publicServiceIndicatorRows', 'transportIndicatorRows',
  'airQualityIndicatorRows', 'monitoringIndicatorRows', 'commutingIndicatorRows',
  'freightCityIndicatorRows', 'localServiceIndicatorRows', 'countyEconomyIndicatorRows'
];
const topicFamilies = [
  'publicService', 'transport', 'airQuality', 'countyEconomy', 'monitoring',
  'commuting', 'freightCity', 'localService'
];
const baseLayers = {
  terrain: { title: '六角地形图', legend: '地形示意', items: [
    ['#688348','平原'], ['#496c49','丘陵'], ['#ab8d58','干旱盆地'], ['#928564','山地高原'], ['#c9bfa4','高山']
  ] },
  waters: { title: '主要河流与湖泊', legend: '水系图例', items: [
    ['#7bccdd','主要河流'], ['#4e8790','其他收录河流'], ['#54b5be','湖泊']
  ] }
};

function createIndicatorRegistry(bundles = {}, economySources = {}) {
  const indicatorRows = [...energyRows, ...rowBundles.flatMap(key => bundles[key] || []), ...impactRows, ...baseRows];
  const indicatorSpecs = Object.fromEntries(indicatorRows.map(([key, group, name, unit, year, breaks, property]) =>
    [key, { group, name, unit, year, breaks, property: property ?? key }]));
  const statisticTopics = Object.assign({}, ...topicFamilies.map(key => bundles[key + 'Topics']));
  const topicsByKey = new Map(Object.entries(statisticTopics).flatMap(([topic, meta]) => meta.keys.map(key => [key, topic])));
  const isPublicServiceLayer = key => topicsByKey.has(key);
  const publicServiceMode = key => topicsByKey.get(key);
  const statisticTopic = key => statisticTopics[publicServiceMode(key)];
  const isRosterLayer = key => statisticTopic(key)?.listingKey === key;
  const atlasSources = { ...baseSources, ...economySources };

  function indicatorBin(region, spec, level) {
    const value = region.metrics?.[spec.property];
    if (isRosterLayer(spec.property)) return value === 1 ? 0 : 1;
    const breaks = indicatorBreaks(spec, level);
    if (!Number.isFinite(value) || !breaks.length) return 5;
    const index = breaks.findIndex(limit => value < limit);
    return index === -1 ? breaks.length : index;
  }

  function matchesLegend(region, spec, level, legendBand = null, legendRange = null) {
    if (legendRange) {
      const value = region.metrics?.[spec.property];
      return Number.isFinite(value) && value >= legendRange[0] && value <= legendRange[1];
    }
    return legendBand === null || indicatorBin(region, spec, level) === legendBand;
  }

  function regionColor(region, spec, level) {
    const index = indicatorBin(region, spec, level);
    if (isRosterLayer(spec.property)) return rosterLegend[index][0];
    return indicatorGroups[spec.group].colors[index] ?? '#626b65';
  }

  function sourcesForIndicator(key, level, rows, geography) {
    const spec = indicatorSpecs[key];
    if (!spec) return [];
    const candidates = rows ?? geography?.byLevel.get(level) ?? [];
    const prop = spec.property;
    const matched = candidates.filter(row => Number.isFinite(row.metrics?.[prop]));
    const local = matched.filter(row => row.localSources?.[prop]);
    const references = new Set(local.map(row => row.localSources[prop]));
    if (['impact','energy','science','culture'].includes(spec.group) || isPublicServiceLayer(key)) return [...references];
    if (key === 'economy' && level === 'province') return ['provincialGDP'];
    if (['economy','industry','services'].includes(key)) {
      if (level === 'city' && (matched.length !== local.length || !matched.length)) references.add('cityEconomy');
      if (level === 'county' && key === 'economy') {
        const fallback = { 1101: 'beijingGDP', 4403: 'shenzhenGDP', 5001: 'chongqingGDP', 5002: 'chongqingGDP' };
        for (const row of matched) {
          const source = fallback[Math.floor(Number(row.id) / 100)];
          if (!row.localSources?.[prop] && source) references.add(source);
        }
      }
      return [...references];
    }
    if (['gdpPerCapita','gdpGrowth','retail','budgetRevenue','budgetExpenditure','population2022','urbanization2022',
      'incomeAll','incomeUrban','incomeRural'].includes(key)) return [...references];
    if (key === 'population' && level === 'province') return ['provincialPopulation'];
    if (key === 'outOfProvinceHukouPct') return ['census','censusMobility'];
    if (['rentalHousingPct','ownerSourceHousingPct'].includes(key)) return ['census','censusNotes'];
    if (key === 'density') return [level === 'province' ? 'provincialPopulation' : 'census','boundaries','taiwanBoundaries'];
    if (key === 'area') return ['boundaries','taiwanBoundaries'];
    if (key === 'elevation') return ['elevation'];
    if (key === 'universities') return ['universities'];
    if (['forest','cropland','built','watercover'].includes(key)) return ['land'];
    if (key === 'beds') return ['beds'];
    return ['census'];
  }

  function metricNote(key, spec) {
    if (indicatorNotes[key]) return indicatorNotes[key];
    if (spec.group === 'energy') {
      if (key.startsWith('pv')) return '采用国家能源局省级表的并网容量，单位万千瓦。户用光伏是分布式的子项，部分新增值包含统计修正。';
      if (key.endsWith('Consumption')) return '分子为统计范围内的可再生能源电力消纳量，分母为全社会用电量。具体消纳及责任权重范围见原报告。';
      return '采用国家能源局公布的 2024 年风电或光伏发电利用率。内蒙古原表分蒙西、蒙东列报，保留全区空值。';
    }
    if (spec.group === 'science') return '采用教育部汇编中 2023 年学校所在地统计。范围含理、工、农、医类普通高校及其附属医院。经费收入、经费支出、参与人数及折合全时当量各用原表口径。';
    if (spec.group === 'culture') return '按《中国统计年鉴 2025》2024 年各表原值展示。图书馆流通为人次；文物系统国有博物馆的中央单位独列。各项单位和范围见原表。';
    if (isPublicServiceLayer(key)) {
      for (const family of topicFamilies) {
        const note = bundles[family + 'MetricNotes']?.[key];
        if (note != null) return note;
      }
      return '沿用来源原表的指标口径、单位和统计期间，保留原表空白。';
    }
    return '沿用原表公布的省级及全国统计值和单位。空白记为缺失，保留印刷的零。各项损失统计口径见原表。';
  }

  function buildIndicatorSourceView(key, level, regionId, store) {
    const spec = indicatorSpecs[key];
    if (!spec) return null;
    level = level || store.level;
    const pointTopic = statisticTopic(key);
    const points = Boolean(pointTopic?.points);
    const nationwide = points ? pointTopic.regions.map(id => store.getRegion(id)).filter(Boolean)
      : store.byLevel.get(level) || [];
    const visible = points || level !== store.level ? nationwide : store.visible;
    const record = regionId == null ? null : store.getRegion(regionId);
    const valid = row => Number.isFinite(row.metrics?.[spec.property]);
    const total = !points && !['agricultureJobs','knowledgeJobs'].includes(key) && store.coverage?.[level];
    const covered = nationwideRows => nationwideRows === nationwide && total
      ? total[spec.property] ?? 0 : nationwideRows.filter(valid).length;
    const coverageLine = (title, rows, label) => ({
      label: title + ' · ' + label + '覆盖', value: covered(rows) + ' / ' + rows.length + ' 有数据'
    });
    const scope = points ? '统计城市' : visible === nationwide ? '全国' : store.parent?.name || '全国';
    const lines = [
      { label: '时间或口径', value: indicatorYear(spec, level) },
      { label: '数据单位', value: spec.unit || '比值' },
      coverageLine(scope, visible, points ? '点位' : levelLabels[level])
    ];
    if (visible !== nationwide) lines.push(coverageLine('全国', nationwide, levelLabels[level]));
    const rows = record ? [record] : visible;
    const hasData = rows.some(valid);
    const sources = hasData ? sourcesForIndicator(key, level, rows, store)
      .filter(id => atlasSources[id]).map(id => ({ id, ...atlasSources[id] })) : [];
    return { key, title: spec.name, regionName: record?.name || '', lines, note: metricNote(key, spec), sources, hasData };
  }

  function getThemeGroups(level) {
    const groups = [];
    const added = new Set();
    function addGroup(key, name, color, items) {
      const indicators = items.filter(([id]) => {
        if (added.has(id) || statisticTopic(id)?.points || !indicatorSpecs[id]) return false;
        added.add(id);
        return true;
      }).map(([id, label, period]) => ({
        id, name: label || indicatorSpecs[id].name, year: period || indicatorYear(indicatorSpecs[id], level)
      }));
      if (indicators.length) groups.push({ key, name, color, indicators });
    }
    const topicItems = (family, label = 'label', includeAll = false) =>
      Object.values(bundles[family + 'Topics'] || {}).flatMap(topic => {
        const items = [[topic.defaultKey, topic[label], topic.period]];
        if (includeAll) items.push(...topic.keys.filter(key => key !== topic.defaultKey).map(key => [key]));
        return items;
      });
    addGroup('cityEnergy','城市与能源','#dfbd85', [
      ['pvTotal','光伏装机','2026 年前三季度'], ['energyTotalConsumption','消纳与利用率','2024 年国家能源局监测'],
      ...topicItems('countyEconomy', 'label', true)
    ]);
    addGroup('publicService','医疗与公共服务','#9fbfd1',topicItems('publicService'));
    addGroup('localService','市县医疗与通信','#9abcbf',topicItems('localService','heading',true));
    addGroup('knowledge','科教与文化','#bec9dd', [
      ['rdSpending','高校科研','2023 年教育部统计'], ['libraryCount','公共文化','2024 年图书馆与国有博物馆']
    ]);
    addGroup('traffic','交通网络','#d5b97f',topicItems('transport'));
    addGroup('observations','空气质量','#a6c9af',topicItems('airQuality','label',true));
    for (const [key, group] of Object.entries(indicatorGroups)) {
      addGroup(key, group.name, group.colors[4], Object.keys(indicatorSpecs)
        .filter(id => indicatorSpecs[id].group === key).map(id => [id]));
    }
    return groups;
  }

  function getLegend(key, level, rows = []) {
    const spec = indicatorSpecs[key];
    if (!spec) {
      const layer = baseLayers[key] || baseLayers.terrain;
      return { title: layer.title, description: layer.legend, interactive: false,
        items: layer.items.map(([color, label], id) => ({ color, label, id })) };
    }
    const breaks = indicatorBreaks(spec, level);
    let colors = rosterLegend;
    if (!isRosterLayer(spec.property)) {
      const missing = ['#626b65','暂无数据'];
      if (!breaks.length) colors = [missing];
      else {
        const labels = breaks.map(value => indicatorValue(value, spec, true));
        const captions = ['＜' + labels[0], ...labels.slice(1).map((end, i) => labels[i] + '–' + end),
          '≥' + labels[labels.length - 1]];
        colors = captions.map((label, i) => [indicatorGroups[spec.group].colors[i], label]).concat([missing]);
      }
    }
    const items = colors.map(([color, label], i) => ({ color, label, id: !breaks.length && !isRosterLayer(spec.property) ? 5 : i, count: 0 }));
    for (const row of rows) {
      const index = indicatorBin(row, spec, level);
      const item = items.find(entry => entry.id === index);
      if (item) item.count++;
    }
    const maximum = Math.max(1, ...items.map(item => item.count));
    for (const item of items) item.bar = item.count * 100 / maximum;
    const topic = statisticTopic(key);
    const period = indicatorYear(spec, level);
    const description = topic?.points ? (topic.pointLabel ?? '城市') + '代表点 · ' +
      (['commuting','freight-city'].includes(topic.family) ? period : topic.period) : levelLabels[level] + ' · ' + period;
    return { title: spec.name, description,
      interactive: true, items };
  }

  return {
    indicatorGroups, indicatorRows, indicatorSpecs, levelLabels, indicatorYear, indicatorBreaks,
    indicatorBin, matchesLegend, regionColor, isRosterLayer, rosterLegend, statisticTopics, isPublicServiceLayer,
    publicServiceMode, statisticTopic, atlasSources, indicatorNotes, sourcesForIndicator,
    buildIndicatorSourceView, getThemeGroups, getLegend, energyRows, impactRows
  };
}

module.exports = { ...createIndicatorRegistry(), createIndicatorRegistry };
