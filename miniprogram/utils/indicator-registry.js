'use strict';

const { indicatorValue } = require('./format');

const regionalSourceIds = require('./region-sources');
const regionalCore = require('./regional-core');

const baseIndicatorGroups = {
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
const levelLabels = {province:'省级',city:'地市',county:'区县'};

function indicatorYear(spec,level) {
  return typeof spec.year === 'string' ? spec.year : spec.year[level];
}
function indicatorBreaks(spec,level) {
  return Array.isArray(spec.breaks) ? spec.breaks : spec.breaks[level]??[];
}

const baseSources = regionalCore.sources;

const indicatorNotes = regionalCore.notes;


const rosterLegend = [['#8cbb8f','列入 2021 年名单'],['#626b65','其余区县']];
const rowBundles = [
  'knowledgeIndicatorRows', 'publicServiceIndicatorRows', 'transportIndicatorRows',
  'airQualityIndicatorRows', 'monitoringIndicatorRows', 'commutingIndicatorRows',
  'freightCityIndicatorRows', 'localServiceIndicatorRows'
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
  const imported = bundles.registeredGroups || {};
  const indicatorGroups = { ...imported, ...baseIndicatorGroups };
  const indicatorRows = [...energyRows, ...(bundles.registeredIndicatorRows || []), ...rowBundles.flatMap(key => bundles[key] || []), ...impactRows, ...baseRows];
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
    const rule = regionalCore.sourceRules[key];
    if (rule) return regionalSourceIds(rule, level, matched, prop);
    const local = matched.filter(row => row.localSources?.[prop]);
    const references = new Set(local.map(row => row.localSources[prop]));
    if (imported[spec.group]) return [...references];
    if (['impact','energy','science','culture'].includes(spec.group) || isPublicServiceLayer(key)) return [...references];
    return ['census'];
  }

  function metricNote(key, spec) {
    if (imported[spec.group]) return imported[spec.group].note;
    if (indicatorNotes[key]) return indicatorNotes[key];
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
    const localTopics = Object.values(bundles.localServiceTopics || {});
    addGroup('taiwanStatistics','台湾县市统计','#9abcbf',localTopics.filter(topic => topic.scope === 710000)
      .map(topic => [topic.defaultKey,topic.heading,topic.period]));
    addGroup('cityEnergy','城市与能源','#dfbd85', [
      ['pvTotal','光伏装机',indicatorYear(indicatorSpecs.pvNewTotal,'province').split(' · ')[0]],
      ['energyTotalConsumption','消纳与利用率',indicatorYear(indicatorSpecs.energyTotalConsumption,'province').split(' · ')[0]+'国家能源局监测'],
      ...topicItems('countyEconomy', 'label', true)
    ]);
    addGroup('publicService','医疗与公共服务','#9fbfd1',topicItems('publicService'));
    addGroup('localService','市县医疗与通信','#9abcbf',topicItems('localService','heading',true)
      .filter(([id]) => statisticTopic(id)?.scope !== 710000));
    addGroup('knowledge','科教与文化','#bec9dd', [
      ['rdSpending','高校科研','2023 年教育部统计'], ['libraryCount','公共文化','2024 年图书馆与国有博物馆']
    ]);
    addGroup('traffic','交通网络','#d5b97f',topicItems('transport'));
    addGroup('observations','空气质量','#a6c9af',topicItems('airQuality','label',true));
    for (const [key, group] of Object.entries(indicatorGroups)) {
      if (key === 'taiwanStatistics') continue;
      addGroup(key, group.name, group.colors[4], Object.keys(indicatorSpecs)
        .filter(id => indicatorSpecs[id].group === key && statisticTopic(id)?.scope !== 710000).map(id => [id]));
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
