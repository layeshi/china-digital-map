'use strict';

const catalogState={data:null,load:null,error:false};

function renderCatalog() {
  const host=byId('catalog-content');
  if (!catalogState.data) {
    host.innerHTML=`<p role="status">${catalogState.error?'数据目录暂不可用。':'正在载入数据目录。'}</p>
      ${catalogState.error?'<button type="button" class="utility-button" data-catalog-retry>重试</button>':''}`;
    return;
  }
  const data=catalogState.data;
  host.innerHTML=`<p>${textHTML(data.release)} · ${data.items.length} 份交付数据与底图文件</p>
    <div class="catalog-grid">${data.items.map(item=>`<details class="catalog-item">
      <summary><span>${textHTML(item.title)}</span><small>${(item.bytes/1024).toLocaleString('zh-CN',{maximumFractionDigits:1})} KiB</small></summary>
      <p class="catalog-scope">${textHTML(item.scope)}</p><p>${textHTML(item.notes)}</p>
      <p><a href="${textHTML(item.source.url)}" target="_blank" rel="noopener noreferrer">${textHTML(item.source.name)}</a> · ${textHTML(item.source.publisher)}</p>
      ${item.license?`<p><a href="${textHTML(item.license.url)}" target="_blank" rel="noopener noreferrer">${textHTML(item.license.name)}</a></p>`:''}
      <dl class="detail-lines"><div><dt>交付文件</dt><dd><code>${textHTML(item.asset)}</code></dd></div>
      <div><dt>SHA-256</dt><dd class="catalog-hash"><code>${textHTML(item.sha256)}</code></dd></div></dl>
      ${item.download?`<button type="button" class="utility-button catalog-download" data-catalog-download="${textHTML(item.id)}">下载独立派生数据</button>`:''}</details>`).join('')}</div>
    <p id="catalog-status" role="status" class="dash-note"></p>`;
}

function prepareCatalog() {
  if (catalogState.load) return;
  catalogState.error=false;
  catalogState.load=Promise.resolve().then(async()=>{
    const embed=byId('offline-catalog').content.querySelector('script');
    const data=embed?JSON.parse(embed.textContent):await fetch('assets/catalog.json?v=25').then(response=>{
      if (!response.ok) throw new Error('数据目录载入失败');
      return response.json();
    });
    if (data.version!==1) throw new Error('数据目录格式无法识别');
    catalogState.data=data;
    if (byId('catalog').open) renderCatalog();
  }).catch(error=>{
    catalogState.load=null;
    catalogState.error=true;
    if (byId('catalog').open) renderCatalog();
    console.error(error);
  });
}

function bindCatalog() {
  byId('open-catalog').addEventListener('click',()=>{
    if (byId('about').open) byId('about').close();
    prepareCatalog();
    renderCatalog();
    byId('catalog').showModal();
  });
  byId('catalog-content').addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-catalog-retry')) {
      prepareCatalog();
      renderCatalog();
      return;
    }
    const item=catalogState.data?.items.find(item=>item.id===button.dataset.catalogDownload);
    if (!item?.download) return;
    button.disabled=true;
    try {
      const embedded=byId(item.download.template).content.querySelector('script');
      const bytes=embedded?Uint8Array.from(atob(embedded.textContent.trim()),char=>char.charCodeAt(0)):await fetch('assets/'+item.asset+'?v=25').then(response=>{
        if (!response.ok) throw new Error('派生数据载入失败');
        return response.arrayBuffer();
      });
      const sha=await crypto.subtle.digest('SHA-256',bytes);
      const digest=Array.from(new Uint8Array(sha),byte=>byte.toString(16).padStart(2,'0')).join('');
      if (digest!==item.sha256) throw new Error('派生数据与目录校验值不一致');
      downloadFile(new Blob([bytes],{type:'application/gzip'}),item.download.filename);
      byId('catalog-status').textContent='校验通过，已开始下载。';
    } catch (error) {
      byId('catalog-status').textContent='数据暂未下载，请重试。';
      console.error(error);
    } finally {
      button.disabled=false;
    }
  });
}
