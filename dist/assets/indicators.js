'use strict';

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
const indicatorRows = [
  ...energyRows,
  ...knowledgeIndicatorRows,
  ...publicServiceIndicatorRows,
  ...transportIndicatorRows,
  ...airQualityIndicatorRows,
  ...monitoringIndicatorRows,
  ...commutingIndicatorRows,
  ...freightCityIndicatorRows,
  ...localServiceIndicatorRows,
  ...countyEconomyIndicatorRows,
  ...impactRows,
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

const indicatorSpecs = Object.fromEntries(indicatorRows.map(([key,group,name,unit,year,breaks,property]) => [key,{
  group,name,unit,year,breaks,property:property ?? key
}]));
const levelLabels = {province:'省级',city:'地市',county:'区县'};
const countFormat = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1});
const detailFormat = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const fullServiceNumber = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:4});

function formatTrillionYuan(value) {
  return detailFormat.format(value/10000);
}

function indicatorYear(spec,level) {
  return typeof spec.year === 'string' ? spec.year : spec.year[level];
}
function indicatorBreaks(spec,level) {
  return Array.isArray(spec.breaks) ? spec.breaks : spec.breaks[level]??[];
}
function indicatorValue(value,spec,short = false) {
  if (isRosterLayer(spec.property)) return rosterLegend[value===1?0:1][1];
  if (value == null) return '暂无数据';
  if ((short && spec.unit==='人' || spec.property==='pop') && value>=10000) return `${countFormat.format(value/10000)} 万人`;
  if (short && spec.unit==='千元' && value>=100000) return `${countFormat.format(value/100000)} 亿元`;
  if (spec.property === 'gdp' && short && value >= 10000) return `${formatTrillionYuan(value)} 万亿元`;
  return `${(isPublicServiceLayer(spec.property) ? fullServiceNumber : short ? countFormat : detailFormat).format(value)}${spec.unit ? (spec.unit === '%' ? '%' : ' '+spec.unit) : ''}`;
}
