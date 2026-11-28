'use strict';

const { formatFull } = require('../format');
const { civilDetail, civilLayers, drawCivilIcon } = require('./civil');
const { number, detail, legend, select, input, matching, listed, row, csv, points, dot, nearest,
  visible, memoize } = require('./view');

const energyFields = {
  pvTotal:['pv','cumulativeTotal'],pvCentralized:['pv','cumulativeCentralized'],
  pvDistributed:['pv','cumulativeDistributed'],pvHousehold:['pv','cumulativeHousehold'],
  pvNewTotal:['pv','newTotal'],pvNewCentralized:['pv','newCentralized'],pvNewDistributed:['pv','newDistributed'],
  pvNewHousehold:['pv','newHousehold'],energyTotalConsumption:['monitoring','totalConsumption','actualPct'],
  energyNonHydroConsumption:['monitoring','nonHydroConsumption','actualPct'],
  energyWindUse:['monitoring','windUtilization','2024'],energySolarUse:['monitoring','photovoltaicUtilization','2024']
};

const powerFuels = { Coal:['煤电','#d5ab83'],Hydro:['水电','#8ac5d7'],Wind:['风电','#9fd1c5'],
  Solar:['太阳能','#f2cc71'],Gas:['天然气','#d3aedf'],Nuclear:['核能','#e8a997'],Oil:['石油','#b7bba8'],Geothermal:['地热','#eeb5ad'] };
const siteKinds = { university:'“双一流”高校',heritage:'世界遗产',park:'首批国家公园' };
const energyNav = [['powerPlants','历史电厂'],['pvTotal','光伏装机'],['energyTotalConsumption','消纳与利用率']];
const knowledgeNav = [['knowledgeSites','地标名录'],['rdSpending','高校科研'],['universityResearch','逐校决算'],['libraryCount','公共文化']];

function createFacilities(engine,power) {
  const title = power ? '发电设施' : '科教文化地标';
  const group = power ? '电力与能源' : '科教与文化';
  const plants = memoize(data => data.points.filter(item => item.kind === 'power').sort((a,b) => b.weight-a.weight));
  const sites = memoize(data => data.points.filter(item => siteKinds[item.kind]).sort((a,b) => a.name.localeCompare(b.name,'zh-CN')));
  let pixels = [];
  function get(c) {
    const data = c.asset('civil'), s = c.state;
    if (!data) return [];
    if (power) return plants(data).filter(item => (s.group === 'all' || item.fuel === s.group) &&
      item.weight >= Math.max(0,Number(s.minimum) || 0) && matching(item.name,s.query));
    const items = sites(data).filter(item => (s.group === 'all' || item.kind === s.group) &&
      [item.name,item.province,item.city,item.disciplines,item.planning?.distribution].some(value => matching(value,s.query)));
    return s.group === 'park' ? items.sort((a,b) => (b.planning?.areaKm2 ?? 0)-(a.planning?.areaKm2 ?? 0)) : items;
  }
  return {
    title,group,dim:true,hideCities:true,defaults:{ group:'all',minimum:'0',query:'',focus:'' },
    assets:() => ['civil'],
    legend(c) {
      const id = c.state.group;
      const items = power ? [[powerFuels[id]?.[1] ?? '#e7c287',powerFuels[id]?.[0] ?? '圆点颜色表示能源类型'],
        ['#87acaa','圆点大小表示名义装机']] : Object.entries(siteKinds).filter(([kind]) => id === 'all' || id === kind)
        .map(([kind,label]) => [civilLayers[kind].color,label]);
      return legend(title,power ? '2021 年发布的历史清单' : '高校、世界遗产与国家公园',items);
    },
    panel(c) {
      const s = c.state, data = c.asset('civil');
      const groupItems = power ? [...new Set((data?.points ?? []).filter(item => item.kind === 'power').map(item => item.fuel))]
        .sort().map(key => [key,powerFuels[key]?.[0] ?? key]) : Object.entries(siteKinds);
      const controls = [select('layer',group,power ? energyNav : knowledgeNav,power ? 'powerPlants' : 'knowledgeSites',true),
        select('group',power ? '能源类型' : '名录分类',[['all',power ? '全部能源' : '全部地标'],...groupItems],s.group),
        input('query',power ? '设施名称' : '名称、所在地或学科',s.query)];
      if (power) controls.push(input('minimum','最小装机（兆瓦）',s.minimum,true));
      const items = get(c);
      return { controls,note:power ? '世界资源研究所 2021 年发布的历史清单。匹配设施名义装机合计 '+number(
        items.reduce((sum,item) => sum+item.weight,0),'兆瓦')+'。' : '地图使用名录代表点。国家公园面积取各园 2023—2030 年总体规划。',
      ...listed(items,s,item => row(item.id,item.name,power ? number(item.weight,'兆瓦') : s.group === 'park' ?
        number(item.planning?.areaKm2,'平方公里') : '',power ? powerFuels[item.fuel]?.[0] ?? item.fuel : siteKinds[item.kind]),18) };
    },
    drawScreen(ctx,c) {
      const items = get(c), focus = items.find(item => String(item.id) === c.state.focus);
      const zoom = engine.view.scale/engine.view.min;
      const cell = power ? zoom>3 ? 13 : 23 : zoom>2.5 ? 18 : 27;
      const occupied = new Set();
      pixels = [];
      for (const item of focus ? [focus,...items.filter(item => item !== focus)] : items) {
        const {x,y} = engine.screenAt(...item.position);
        if (!visible(engine,x,y,0)) continue;
        const key = Math.floor(x/cell)+','+Math.floor(y/cell);
        if (occupied.has(key)) continue;
        occupied.add(key);
        if (power) {
          ctx.globalAlpha = item === focus ? 1 : .86;
          dot(ctx,x,y,item === focus ? 9 : Math.max(3,Math.min(8,2+Math.sqrt(item.weight)/11)),
            powerFuels[item.fuel]?.[1] ?? '#dbcead',item === focus ? '#fff1b3' : '#152729',item === focus ? 2 : 1.15);
        } else {
          drawCivilIcon(ctx,item.kind,x,y,item === focus ? 7.4 : 5.4);
          if (item === focus) {
            ctx.beginPath();
            ctx.arc(x,y,11,0,Math.PI*2);
            ctx.strokeStyle = '#faf0bd';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        }
        pixels.push({ x,y,item });
      }
    },
    hit:point => nearest(point,pixels,power ? 110 : 120),
    find:(id,c) => get(c).find(item => String(item.id) === String(id)),
    detail(item,c,locate) {
      c.state.focus = String(item.id);
      if (locate) engine.centerAt(...item.position,Math.max(engine.view.scale,engine.view.min*4),true);
      return civilDetail(item,c.asset('civil'));
    }
  };
}

const researchMetrics = {
  scienceExpenditure:'科学技术支出（206 类）',
  fiscalScienceExpenditure:'财政拨款科学技术支出（206 类）',
  researchFundingReceived:'科研经费到账（校方披露）'
};
function createResearch(engine) {
  const value = amount => Number.isFinite(amount) ? number(amount,'万元') : '原表未列报';
  const archive = (data,y) => Number(y) === data?.year ? data : data?.archives?.[y];
  const get = c => {
    const data = c.asset('university-research'), s = c.state;
    return (s.metric === 'researchFundingReceived' ? data?.receipts.records : archive(data,s.year)?.schools) ?? [];
  };
  let pixels = [];
  return {
    title:'高校部门决算',group:'科教与文化',dim:true,hideCities:true,
    defaults:{ year:'2025',metric:'scienceExpenditure',focus:'' },
    assets:() => ['university-research'],
    change(id,answer,s) {
      s[id] = answer;
      if (s.year !== '2025' && s.metric === 'researchFundingReceived') s.metric = 'scienceExpenditure';
    },
    legend:c => legend('高校部门决算',c.state.year+' 年 · '+researchMetrics[c.state.metric],
      [['#97cfc4','圆点按支出规模'],['#71837e','原表未列报']]),
    panel(c) {
      const s = c.state, data = c.asset('university-research');
      const rows = get(c).slice().sort((a,b) => (b[s.metric] ?? -1)-(a[s.metric] ?? -1));
      const controls = [select('layer','科教文化主题',knowledgeNav,'universityResearch',true),
        select('year','会计年度',data?.years ?? [2024,2025],s.year),
        select('metric','统计指标',Object.entries(researchMetrics).filter(([key]) =>
          s.year === '2025' || key !== 'researchFundingReceived'),s.metric)];
      const lower = s.metric === 'researchFundingReceived' ? data?.receipts.minimumOnly ?? [] : [];
      return { controls,note:'地图使用校区代表点，金额采用该校决算报表范围。',exportable:Boolean(rows.length),
        detail:lower.length ? detail('只披露下限的学校',lower.map(item => [item.name,'已超过 '+number(item.originalAmount,item.originalUnit)])) : null,
        ...listed(rows,s,item => row(item.id,item.name,value(item[s.metric]),item.city)) };
    },
    drawScreen(ctx,c) {
      const {metric,focus} = c.state, items = get(c).slice().sort((a,b) => Number(a.id===focus)-Number(b.id===focus));
      const max = Math.max(1,...items.map(item => item[metric] ?? 0));
      pixels = points(ctx,engine,items,item => ({ radius:4.5+(Number.isFinite(item[metric]) ? 8*Math.sqrt(Math.max(0,item[metric])/max) : 0)
        +(item.id === focus ? 2 : 0),color:Number.isFinite(item[metric]) ? '#97cfc4' : '#71837e',
      stroke:item.id === focus ? '#fff0b9' : '#183236',width:item.id === focus ? 2 : 1.1 }));
    },
    hit:point => nearest(point,pixels,256),
    find:(id,c) => get(c).find(item => String(item.id) === String(id)),
    detail(item,c,locate) {
      const {year,metric} = c.state, data = c.asset('university-research');
      c.state.focus = item.id;
      if (locate && item.position) engine.centerAt(...item.position,Math.max(engine.view.scale,engine.view.min*4));
      const meta = { source:item.source?.url ?? '' };
      if (metric === 'researchFundingReceived') return detail(item.name+' · 科研经费到账',
        [['原文到账',number(item.originalAmount,item.originalUnit)]],item.scope,meta);
      const otherYear = year === '2025' ? 2024 : 2025;
      const other = archive(data,otherYear)?.schools.find(record => record.id === item.id);
      const comparison = data.comparisons?.[item.id];
      const entries = [[year+' 年 · 编报范围',item.scope]];
      for (const [y,school] of [[year,item],[otherYear,other]]) if (school) {
        entries.push(...Object.entries({ ...researchMetrics,totalExpenditure:'本年支出合计',totalIncome:'本年收入合计' })
          .filter(([key]) => key !== 'researchFundingReceived').map(([key,label]) => [y+' 年 · '+label,value(school[key])]));
      }
      if (comparison?.status === 'comparable' && Number.isFinite(comparison.scienceChangePct))
        entries.push(['2025 年科学技术支出同比',number(comparison.scienceChangePct,'%')]);
      return detail(item.name+' · 科技支出决算',entries,comparison?.note ?? '',meta);
    },
    csv(c) {
      const keys = Object.keys(researchMetrics);
      return csv(['会计年度','高校',...Object.values(researchMetrics)],get(c).map(item => [c.state.year,item.name,...keys.map(key => item[key])]));
    }
  };
}

function createRegionalStatistics(engine,key) {
  const { registry,store } = engine;
  const spec = registry.indicatorSpecs[key], topic = registry.statisticTopic(key);
  const energy = energyFields[key], science = ['science','culture'].includes(spec.group);
  const family = energy ? 'energy' : science ? 'knowledge' : topic.assetFamily ?? topic.family ?? 'public-services';
  const mode = energy ? energy[0] : science ? spec.group : registry.publicServiceMode(key);
  const get = c => c.asset(family)?.[mode];
  const columns = data => energy ? Object.entries(energyFields).filter(([,fields]) => fields[0] === mode).map(([key]) =>
    ({ key,name:registry.indicatorSpecs[key].name,unit:registry.indicatorSpecs[key].unit })) : data?.columns ?? [];
  const indicators = data => columns(data).filter(column => registry.indicatorSpecs[column.key]);
  const selectedColumn = data => columns(data).find(item => item.key === key) ?? { key,name:spec.name,unit:spec.unit };
  const edition = (data,column) => columns(data).filter(item => item.year === column.year && item.period === column.period);
  const reading = (item,metric) => {
    const fields = energyFields[metric];
    return fields ? (fields[2] ? item?.[fields[1]]?.[fields[2]] : item?.[fields[1]]) : item?.[metric];
  };
  function display(data,item,column,level) {
    const value = reading(item,column.key);
    const digits = column.decimalsByLevel?.[level] ?? data?.displayDecimals?.[level] ?? column.decimals;
    if (value == null) return column.missingLabel ?? '原表空白';
    if (column.categoryLabel) return column.categoryLabel;
    if (!Number.isFinite(value)) return String(value);
    if (!Number.isInteger(digits)) return formatFull(value)+(column.unit === '%' ? '%' : column.unit ? ' '+column.unit : '');
    return value.toLocaleString('zh-CN',{ minimumFractionDigits:digits,maximumFractionDigits:digits })+
      (column.unit === '%' ? '%' : ' '+(column.unit ?? ''));
  }

  function locateable(region,scope) {
    if (!scope || scope === 'all') return true;
    return [region,...store.namedAncestors(region)].some(item => String(item.id) === String(scope));
  }

  function rows(c) {
    const data = get(c);
    if (!data) return [];
    const { scope,query } = c.state;
    const column = selectedColumn(data);
    const items = [];
    for (const [id,record] of Object.entries(data.rows)) {
      const region = store.getRegion(id);
      if (!region || !locateable(region,scope) || !matching(region.name+' '+region.id,query)) continue;
      if (store.parent && !locateable(region,store.parent.id)) continue;
      if (topic?.points && !topic.regions.some(value => String(value) === id)) continue;
      if (!topic?.points) {
        if ((energy || science) && region.level !== 'province') continue;
        if (topic?.level && !topic.allLevels && region.level !== topic.level) continue;
        if (topic?.allLevels && topic.levels?.includes(store.level) && region.level !== store.level) continue;
      }
      items.push({ id,region,record,value:reading(record,key),formatted:display(data,record,column,region.level) });
    }
    if (topic?.sourceOrder && Array.isArray(data.sourceOrder)) {
      const order = new Map(data.sourceOrder.map((id,i) => [String(id),i]));
      items.sort((a,b) => (order.get(a.id) ?? Infinity)-(order.get(b.id) ?? Infinity));
    } else items.sort((a,b) => (b.value ?? -Infinity)-(a.value ?? -Infinity) || a.id.localeCompare(b.id));
    return items;
  }

  let pixels = [];
  return {
    title:spec.name,group:energy ? '电力与能源' : science ? '科教与文化' : '',
    dim:true,hideCities:Boolean(topic?.points),handlesPoints:Boolean(topic?.points),topic,
    defaults:{ scope:'all',query:'',focus:'' },assets:() => [family],
    change(id,value,s) {
      s[id] = value;
      if (id !== 'scope' || !topic?.scopes?.length) return;
      if (value === 'all') {
        store.resetNational();
        store.changeLevel(topic.level ?? 'county');
        engine.fit();
      } else if (store.drillRegion(value)) {
        store.changeLevel(topic.level ?? store.level);
        engine.fitRegion(store.parent,.76,true);
      }
    },
    legend:topic?.points ? c => registry.getLegend(key,store.level,rows(c).map(item => ({
      metrics:{ [spec.property]:item.value }
    }))) : null,
    panel(c) {
      const data = get(c), all = rows(c), s = c.state;
      const controls = [];
      if (energy || science) controls.push(select('layer',energy ? '电力数据' : '科教文化主题',energy ? energyNav : knowledgeNav,
        energy ? mode === 'pv' ? 'pvTotal' : 'energyTotalConsumption' : mode === 'science' ? 'rdSpending' : 'libraryCount',true));
      if (topic) {
        const familyTopics = Object.values(registry.statisticTopics).filter(item =>
          (item.assetFamily ?? item.family ?? 'public-services') === family);
        if (familyTopics.length > 1) controls.push(select('layer','统计资料',familyTopics.map(item =>
          [item.defaultKey,item.label ?? item.heading ?? registry.indicatorSpecs[item.defaultKey]?.name]),topic.defaultKey));
      }
      const col = selectedColumn(data);
      const available = edition(data,col).filter(item => registry.indicatorSpecs[item.key]);
      const switchEdition = (field,value) => {
        const possible = indicators(data).filter(item => String(item[field]) === String(value));
        return (possible.find(item => item.baseKey != null && item.baseKey === col.baseKey) ?? possible[0])?.key;
      };
      if (data?.years?.length > 1 && col.year != null) controls.push(select('layer','统计年份',data.years.slice().reverse()
        .map(year => [switchEdition('year',year),year+' 年']).filter(([id]) => id),switchEdition('year',col.year)));
      if (data?.periods?.length > 1 && col.period != null) controls.push(select('layer','统计期',data.periods.slice().reverse()
        .map(period => [switchEdition('period',period.key),period.label]).filter(([id]) => id),switchEdition('period',col.period)));
      if (available.length) controls.push(select('layer','统计指标',available.map(item =>
        [item.key,item.section ? item.section+' · '+item.name : item.name]),key));
      if (topic) {
        const scopes = topic.scopes ?? (topic.scope ? [topic.scope] : store.byLevel.get('province').map(item => item.id));
        controls.push(select('scope','地区范围',[['all','当前地图范围'],...scopes.map(id => [id,store.getRegion(id)?.name ?? id])],s.scope),
          input('query','查找地区',s.query));
      }
      const summaryId = topic?.allLevels && store.parent ? store.parent.id : topic?.summaryId ?? '100000';
      const national = data?.rows[String(summaryId)];
      const summaryName = store.getRegion(summaryId)?.name ?? topic?.summaryLabel ?? '全国';
      const coverage = all.filter(item => item.value != null).length;
      const max = all.reduce((limit,item) => Math.max(limit,item.value ?? 0),1);
      return { controls,exportable:Boolean(all.length),detail:national ? detail(summaryName,[[spec.name,display(data,national,col,store.getRegion(summaryId)?.level ?? 'province')]]) : null,
        note:[topic?.period,Array.isArray(data?.notes) ? data.notes[0] : data?.notes,coverage+' 个地区有已列报数值'].filter(Boolean).join(' · '),
        ...listed(all,s,item => row(item.id,item.region.name,item.formatted,'',Math.max(0,(item.value ?? 0)/max*100))) };
    },
    drawScreen(ctx,c) {
      if (!topic?.points) return;
      const items = rows(c), max = items.reduce((result,item) => Math.max(result,item.value ?? 0),0);
      const labels = [];
      pixels = [];
      for (const item of items) {
        const { region, value, id } = item, {x,y} = engine.screenAt(region.x,region.y);
        if (!visible(engine,x,y,0)) continue;
        const strong = id === c.state.focus;
        const radius = (max>0 && value != null ? 4+6*Math.sqrt(Math.max(0,value)/max) : 4)+(strong ? 2 : 0);
        const display = { ...region,metrics:{ ...region.metrics,[spec.property]:value } };
        const band = registry.indicatorBin(display,spec,store.level);
        ctx.globalAlpha = engine.legendBand == null || engine.legendBand === band || strong ? 1 : .35;
        dot(ctx,x,y,radius,registry.regionColor(display,spec,store.level),strong ? '#fff1b4' : '#b5cad5ce',strong ? 2 : 1);
        pixels.push({ x,y,item });
        if (!strong && (engine.view.scale<engine.view.min*2 || labels.some(([px,py]) => Math.abs(px-x)<50 && Math.abs(py-y)<16))) continue;
        labels.push([x,y]);
        ctx.font = '600 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#142831';
        ctx.fillStyle = strong ? '#fff0b9' : '#e1e2cf';
        ctx.strokeText(region.short,x,y+radius+4);
        ctx.fillText(region.short,x,y+radius+4);
      }
    },
    hit:point => topic?.points ? nearest(point,pixels,169) : null,
    find(id,c) {
      const data = get(c), record = data?.rows[String(id)], region = store.getRegion(id);
      return region && record ? { id:String(id),region,record } : null;
    },
    detail(item,c,locate) {
      const data = get(c), col = selectedColumn(data), cols = edition(data,col), {region,record,id} = item;
      c.state.focus = String(id);
      if (locate) engine.fitRegion(region,.67,true);
      const entries = cols.filter(column => column.key === key || reading(record,column.key) != null)
        .map(column => [column.name,display(data,record,column,region.level)]);
      if (energy && mode === 'monitoring') {
        for (const field of ['totalConsumption','nonHydroConsumption']) {
          const recordHere = record[field], label = field === 'totalConsumption' ? '可再生能源' : '非水可再生能源';
          if (recordHere) entries.push([label+'最低目标',number(recordHere.minimumPct,'%')],
            [label+'同比变化',number(recordHere.yoyPp,'个百分点')],[label+'高于最低目标',number(recordHere.aboveMinimumPp,'个百分点')]);
        }
        if (Number(id) === 150000) for (const area of Object.values(data.gridAreas)) entries.push([area.sourceName+' · 风电／光伏利用率',
          number(area.windUtilization?.['2024'],'%')+' / '+number(area.photovoltaicUtilization?.['2024'],'%')]);
      }
      const series = col.baseKey && columns(data).filter(item => item.baseKey === col.baseKey &&
        (item.year !== col.year || item.period !== col.period) && reading(record,item.key) != null);
      if (series?.length) entries.push(...series.slice(-36).map(item => [item.periodLabel ?? item.period ?? item.year+' 年',
        display(data,record,item,region.level)]));
      const source = data.columnLinks?.[key]?.[region.level] ?? col.source ?? data.scopeSources?.[c.state.scope] ?? data.source;
      const annotation = data.annotationsByYear?.[col.year]?.[id] ?? data.annotations?.[id];
      const coverage = data.coverage?.[id];
      const yearCoverage = coverage?.[col.year] ?? coverage;
      if (Number.isFinite(yearCoverage?.validAreaKm2)) entries.push(['有效格网面积',number(yearCoverage.validAreaKm2,'平方公里')]);
      const notes = [registry.indicatorYear(spec,region.level),...(Array.isArray(data.notes) ? data.notes.slice(0,2) : [data.notes]),
        typeof annotation === 'string' ? annotation : annotation?.note].filter(Boolean);
      return detail(region.name+' · '+spec.name,entries,notes.join(' · '),{ regionId:region.id,source:source?.url ?? (typeof source === 'string' ? source : '') });
    },
    csv(c) {
      const data = get(c), cols = edition(data,selectedColumn(data));
      return csv(['区划代码','地区',...cols.map(column => column.name+(column.unit ? '（'+column.unit+'）' : ''))],
        rows(c).map(item => [item.id,item.region.name,...cols.map(column => reading(item.record,column.key))]));
    }
  };
}

module.exports = { createFacilities, createResearch, createRegionalStatistics, energyFields };
