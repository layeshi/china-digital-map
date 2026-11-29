'use strict';

const profilePercent = new Intl.NumberFormat('zh-CN',{style:'percent',minimumFractionDigits:1,maximumFractionDigits:1});
const profilePopulation = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
const profileRatio = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const industryShortNames = ['农林牧渔','采矿','制造业','电力、燃气和水','建筑','批发和零售','交通运输和邮政','住宿和餐饮','信息技术服务','金融','房地产','租赁和商务服务','科研和技术服务','水利、环境和公共设施','居民服务和修理','教育','卫生和社会工作','文化、体育和娱乐','公共管理和社会保障','国际组织'];

function profileIndustryRows(profile) {
  if (!profile.industry) return [];
  const {industries,nationalIndustry,sample} = geography.censusProfile;
  return profile.industry.map((count,index) => {
    const baseline = nationalIndustry[index]/sample;
    const share = count == null ? null : count/profile.industrySample;
    return {index,name:industries[index],short:industryShortNames[index],count,baseline,share,
      quotient:share == null || !baseline ? null : share/baseline};
  }).sort((a,b)=>(b.count ?? -1)-(a.count ?? -1));
}

function profileSignature(region,industry) {
  const sample=region.profile.industrySample;
  if (!sample) return null;
  const strongest=industry.filter(row=>row.count>=100 && row.share>=.03 && row.quotient>=1.2)
    .reduce((best,row)=>!best || row.quotient>best.quotient ? row : best,null);
  return strongest;
}

function similarIndustryCities(region,includeMunicipality=false) {
  if ((region.level!=='city' && !(includeMunicipality&&municipalities.has(region.id))) || !region.profile?.industrySample) return [];
  const sample=region.profile.industrySample;
  const values=region.profile.industry.map(n=>Math.sqrt((n??0)/sample));
  return geography.byLevel.get('city').filter(other=>other!==region && other.profile?.industrySample)
    .map(other=>{
      const profile=other.profile;
      const distance=values.reduce((sum,value,index)=>
        sum+(value-Math.sqrt((profile.industry[index]??0)/profile.industrySample))**2,0);
      return {other,distance};
    }).sort((a,b)=>a.distance-b.distance || a.other.id-b.other.id).slice(0,3).map(obj=>obj.other);
}

function profileBarList(entries,total,unit) {
  return `<ol class="profile-bars">${entries.map(([name,count])=>`<li><span>${name}</span>
    <b>${profilePercent.format(count/total)}</b><span class="profile-meter"><i style="--share:${count/total*100}%"></i></span>
    <small>${profilePopulation.format(count)} ${unit}</small></li>`).join('')}</ol>`;
}

function profileIndustry(region,profile) {
  const rows=profileIndustryRows(profile);
  if (!rows.length) return '<p class="profile-caption">该地区暂无可核对的七普长表行业分项。</p>';
  const feature=profileSignature(region,rows);
  const similar=similarIndustryCities(region);
  const visible=rows.filter(row=>row.share!=null).slice(0,6);
  const max=Math.max(...visible.map(row=>Math.max(row.share,row.baseline)),.001);
  const total=profilePopulation.format(profile.industrySample);
  return `<section class="profile-section" aria-label="行业结构"><h3>行业结构</h3>
    <p class="profile-caption">2020 年七普长表 · 有行业记录 ${total} 人</p>
    ${feature?`<p class="profile-signature"><b>${feature.short}</b><span>样本占比为全国的 ${profileRatio.format(feature.quotient)} 倍</span></p>`:''}
    <div class="profile-legend"><span>本地占比</span><span>全国占比</span></div>
    <ol class="profile-bars industry-bars">${visible.map(row=>`<li><span title="${row.name}">${row.short}</span>
      <b>${profilePercent.format(row.share)}</b><span class="profile-meter"><i style="--share:${row.share/max*100}%"></i><mark style="--benchmark:${row.baseline/max*100}%"></mark></span>
      <small>${profilePercent.format(row.baseline)}</small></li>`).join('')}</ol>
    <details class="profile-subdetails"><summary>全部行业及全国对照</summary><table class="profile-table"><thead><tr><th scope="col">行业</th><th scope="col">本地</th><th scope="col">全国</th></tr></thead>
      <tbody>${rows.map(row=>`<tr><th scope="row" title="${row.name}">${row.short}</th>
       <td>${row.share==null?'暂无数据':profilePercent.format(row.share)}</td><td>${profilePercent.format(row.baseline)}</td></tr>`).join('')}</tbody></table><p class="profile-caption">本地占比以本地有行业记录的样本为分母，保留来源空值。特色行业至少有 100 个样本，本地占比至少为 3%，且达到全国占比的 1.2 倍。</p></details>
    ${similar.length ? `<h4>行业结构相近的地市</h4><div class="places-list profile-peers">${similar.map(other=>`<button type="button" data-region="${other.id}">${other.name}</button>`).join('')}</div>
    <p class="profile-caption">将各行业占比开平方后比较距离。使用全部能核对总数的地市长表记录，分项合计等于总数时，未列分项对距离的权重为 0。</p>`:''}</section>`;
}

function profileHistory(region,profile) {
  const population=profile?.populationHistory;
  const history=region.gdpHistory;
  const historySource=region.gdpHistorySource??{name:'海南统计年鉴 2024 表 3-12',url:atlasSources.hainan.url};
  if (!population && !history) return '';
  return `<section class="profile-section" aria-label="历史观察"><h3>历史观察</h3>
    ${population?`<div class="profile-history-pair">${population.map((value,index)=>`<span><small>${2010+index*10} 年常住人口</small><b>${profilePopulation.format(value)} 人</b></span>`).join('')}</div>
    <p class="profile-caption">两期变化 ${profilePercent.format(population[1]/population[0]-1)}。人口资料已由整理者尽量统一两期区划。</p>`:''}
    ${history?`<details class="profile-subdetails"><summary>历年现价地区生产总值 · 亿元</summary>
      <table class="profile-table"><thead><tr><th scope="col">年份</th><th scope="col">GDP</th></tr></thead>
        <tbody>${history.map(([year,gdp])=>`<tr><th scope="row">${year}</th><td>${fullServiceNumber.format(gdp)}</td></tr>`).join('')}</tbody></table>
      <p class="profile-caption">表中年份按年鉴列出。<a href="${textHTML(historySource.url)}" target="_blank" rel="noopener noreferrer">${textHTML(historySource.name)}</a></p></details>`:''}</section>`;
}

function profileCensusDetails(profile) {
  const sections=[];
  if (profile?.occupationSample && profile.occupations) {
    const labels=['机构负责人','专业技术人员','办事人员和有关人员','社会生产服务和生活服务人员','农林牧渔业生产及辅助人员','生产制造及有关人员','其他从业人员'];
    const entries=labels.map((name,index)=>[name,profile.occupations[index]]).filter(([,count])=>count!=null);
    sections.push(`<section class="profile-section"><h3>就业职业</h3><p class="profile-caption">2020 年七普长表 · 有职业记录 ${profilePopulation.format(profile.occupationSample)} 人</p>
      ${profileBarList(entries,profile.occupationSample,'人')}</section>`);
  }
  if (profile?.registration) {
    const labels=['本县其他乡镇或街道','本省其他县','省外'];
    sections.push(`<section class="profile-section"><h3>户口登记地在外乡镇或街道</h3>
      <p class="profile-caption">2020 年普查 · 按登记地分组的人数</p>
      <dl class="detail-lines">${labels.map((name,index)=>{
        const count=profile.registration[index];
        return `<div><dt>${name}</dt><dd>${count==null?'暂无列值':profilePopulation.format(count)+' 人'}</dd></div>`;
      }).join('')}</dl></section>`);
  }
  return sections.join('');
}

function regionProfileMarkup(region) {
  const profile=region.profile;
  const universities=region.universities;
  if (!profile && !universities && !region.gdpHistory) return '';
  const label=region.level==='city'?'城市画像':'地区画像';
  const ageEntries=profile?.age?['0–14 岁','15–64 岁','65 岁及以上'].map((name,i)=>[name,profile.age[i]]):[];
  const educationEntries=profile?.education?['未上过学','学前教育','小学','初中','高中','大学专科','本科及以上'].map((name,i)=>[name,profile.education[i]]):[];
  return `<details class="portrait-card"><summary><span>${label}</span><small>${region.name}全域</small></summary><div class="portrait-body">
    ${profile?profileIndustry(region,profile):''}
    ${ageEntries.length?`<section class="profile-section"><h3>人口年龄</h3><p class="profile-caption">2020 年常住人口 · 全数普查</p>${profileBarList(ageEntries,profile.age.reduce((a,b)=>a+b),'人')}</section>`:''}
    ${educationEntries.length?`<section class="profile-section"><h3>受教育程度</h3><p class="profile-caption">2020 年七普 · 已列学历分项为分母</p>${profileBarList(educationEntries,profile.education.reduce((a,b)=>a+b),'人')}</section>`:''}
    ${profileCensusDetails(profile)}
    ${universities?`<section class="profile-section"><h3>普通高等学校</h3><p class="profile-caption">2026 年 6 月 17 日 · 机构名录</p><dl class="detail-lines">
      <div><dt>本科</dt><dd>${universities.undergraduate} 所</dd></div><div><dt>高职（专科）</dt><dd>${universities.vocational} 所</dd></div>
      <div><dt>第二轮“双一流”民用高校</dt><dd>${universities.double_first_class} 所</dd></div></dl>
      <p class="profile-caption">按名录所在地汇总。<a href="${atlasSources.universities.url}" target="_blank" rel="noopener noreferrer">教育部高校名录</a></p></section>`:''}
    ${profileHistory(region,profile)}
    ${profile?`<p class="profile-caption"><a href="${atlasSources.census.url}" target="_blank" rel="noopener noreferrer">普查资料与两期人口整理说明</a></p>`:''}
  </div></details>`;
}
