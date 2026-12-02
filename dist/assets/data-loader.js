'use strict';

function webAsset(key) {
  if (Object.hasOwn(webDataAssets, key)) return webDataAssets[key];
  const match = /^region-data\/((?:city|county)-[0-9]{6})$/.exec(key);
  if (!match) throw new Error('未登记的图志资源：'+key);
  const entry = webDataAssets['region-data'];
  return { ...entry, file: entry.file.replace('{block}', match[1]), revision: regionBlocks.revision };
}

function webAssetURL(entry) {
  return 'assets/'+entry.file+(entry.revision?'?v='+entry.revision:'');
}

function embeddedAsset(entry) {
  return entry.offline && byId('offline-'+entry.offline)?.content.querySelector('script');
}

function embeddedBytes(script) {
  return Uint8Array.from(atob(script.textContent), char => char.charCodeAt(0));
}

async function fetchAsset(entry, signal) {
  const response = await fetch(webAssetURL(entry), {signal});
  if (!response.ok) throw new Error(`数据载入失败 ${response.status}`);
  return response;
}

async function loadWebData(key, signal) {
  const entry = webAsset(key);
  const embedded = embeddedAsset(entry);
  if (entry.format === 'json') {
    return embedded ? JSON.parse(embedded.textContent) : (await fetchAsset(entry,signal)).json();
  }
  if (entry.format === 'gzip-json') {
    const source = embedded ? new Blob([embeddedBytes(embedded)]).stream() : (await fetchAsset(entry,signal)).body;
    return new Response(source.pipeThrough(new DecompressionStream('gzip'))).json();
  }
  throw new Error('此资源需要图片加载器：'+key);
}
