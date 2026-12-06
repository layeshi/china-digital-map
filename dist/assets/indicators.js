'use strict';

const indicatorGroups = {
  ...registeredGroups,
  airQuality:{name:'空气质量',icon:'map',colors:['#375e60','#568882','#8fb296','#d5b66f','#db8065']},
  localServices:{name:'市县医疗与通信',icon:'building',colors:['#394e60','#4e7386','#759f9a','#a5ba94','#e2ca8c']},
  taiwanStatistics:{name:'台湾县市统计',icon:'building',colors:['#394e60','#4e7386','#759f9a','#a5ba94','#e2ca8c']},
  freightRoad:{name:'公路货运与充电',icon:'map',colors:['#3b5268','#4e788a','#67a4a3','#a9c49b','#e4ce87']},
  commuting:{name:'城市通勤',icon:'map',colors:['#3c5869','#47788a','#62a4a4','#a3c69e','#e6d591']},
  population: regionalCore.groups.population,
  transport:{name:'交通运输统计',icon:'map',colors:['#304a54','#457184','#6997a2','#96b8ac','#cee2bd']},
  urbanRail:{name:'城市轨道交通',icon:'chart',colors:['#365765','#517f90','#77a6b6','#a5bdcc','#e4d8b3']},
  healthServices:{name:'医疗服务',icon:'building',colors:['#30404b','#365771','#477b91','#70a5aa','#b5ccbb']},
  broadband:{name:'宽带通信',icon:'map',colors:['#37434b','#4b586f','#666f92','#8e93bd','#c0badc']},
  welfare:{name:'社会服务',icon:'users',colors:['#44463b','#646847','#808254','#a1a26e','#d9c98e']},
  science:{name:'高校科研',icon:'book',colors:['#3b4658','#4d5d78','#657ca0','#889cc0','#b8c0e0']},
  culture:{name:'公共文化',icon:'building',colors:['#55404f','#78566a','#9a7083','#bf9099','#dec0ae']},
  energy: regionalCore.groups.energy,
  impact: regionalCore.groups.impact,
  ...regionalCore.groups
};

const energyRows = regionalCore.rows.filter(row => row[1] === 'energy');
const impactRows = regionalCore.rows.filter(row => row[1] === 'impact');
const baseRows = regionalCore.rows.filter(row => row[1] !== 'energy' && row[1] !== 'impact');
const indicatorRows = [
  ...energyRows,
  ...registeredIndicatorRows,
  ...knowledgeIndicatorRows,
  ...publicServiceIndicatorRows,
  ...transportIndicatorRows,
  ...airQualityIndicatorRows,
  ...monitoringIndicatorRows,
  ...commutingIndicatorRows,
  ...freightCityIndicatorRows,
  ...localServiceIndicatorRows,
  ...impactRows,
  ...baseRows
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
  const format = isPublicServiceLayer(spec.property) ? fullServiceNumber
    : short && spec.unit !== '岁' ? countFormat : detailFormat;
  return `${format.format(value)}${spec.unit ? (spec.unit === '%' ? '%' : ' '+spec.unit) : ''}`;
}
