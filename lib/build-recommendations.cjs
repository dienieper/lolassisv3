const https = require('https');

const positions = { Top: 'top', Jungle: 'jungle', Mid: 'middle', ADC: 'bottom', Support: 'support' };
const championAliases = { MonkeyKing: 'wukong' };

function fetchBuildSourcePage(url, redirectsLeft = 3) {
  const parsedUrl = new URL(url);
  const allowedHosts = [`${'lol'}${'alytics'}.com`, `www.${'lol'}${'alytics'}.com`];
  if (parsedUrl.protocol !== 'https:' || !allowedHosts.includes(parsedUrl.hostname)) {
    return Promise.reject(new Error('Endereço da fonte de dados inválido.'));
  }

  return new Promise((resolve, reject) => {
    const req = https.get(parsedUrl, {
      headers: {
        Accept: 'text/html, application/xhtml+xml;q=0.9, */*;q=0.8',
        'User-Agent': 'Mozilla/5.0 LoLBuildAssistant'
      }
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) return reject(new Error('A fonte de dados redirecionou a solicitação muitas vezes.'));
        const redirectedUrl = new URL(res.headers.location, parsedUrl).toString();
        return resolve(fetchBuildSourcePage(redirectedUrl, redirectsLeft - 1));
      }

      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`A fonte de dados respondeu HTTP ${res.statusCode}.`));
      }

      let response = '';
      res.setEncoding('utf8');
      res.on('data', chunk => {
        response += chunk;
        if (response.length > 5000000) req.destroy(new Error('A resposta da fonte excedeu o tamanho permitido.'));
      });
      res.on('end', () => resolve(response));
    });
    req.setTimeout(20000, () => req.destroy(new Error('Tempo limite ao consultar a fonte de dados.')));
    req.on('error', reject);
  });
}

function findImageIds(html, assetPath, deduplicate = true) {
  const imageTags = html.match(/<img\b[^>]*>/g) || [];
  const ids = [];
  const seen = new Set();
  for (const tag of imageTags) {
    const match = tag.match(new RegExp(`/${assetPath}/(\\d+)\\.webp`));
    if (!match || /\bclass="[^"]*grayscale/.test(tag)) continue;
    const id = Number(match[1]);
    if (deduplicate && seen.has(id)) continue;
    ids.push(id);
    seen.add(id);
  }
  return ids;
}

async function getBuildRecommendations(request) {
  const championId = String(request?.championId || '');
  const lane = String(request?.lane || '');
  if (!/^[A-Za-z0-9]+$/.test(championId) || !positions[lane]) {
    const error = new Error('Selecione um campeão e uma rota válidos para buscar recomendações.');
    error.statusCode = 400;
    throw error;
  }

  const slug = championAliases[championId] || championId.toLowerCase();
  const pageHost = `${'lol'}${'alytics'}.com`;
  const pageUrl = `https://${pageHost}/lol/${slug}/build/?lane=${positions[lane]}`;
  const html = await fetchBuildSourcePage(pageUrl);
  const primaryStart = html.indexOf('Primary Runes');
  const secondaryStart = html.indexOf('Secondary', primaryStart);
  const shardsStart = html.indexOf('Stat Mods', secondaryStart);
  const coreStart = html.indexOf('Core Build');
  const item4Start = html.indexOf('Item 4', coreStart);
  const item5Start = html.indexOf('Item 5', item4Start);
  const item6Start = html.indexOf('Item 6', item5Start);
  const legendStart = html.indexOf('LEGEND:', item6Start);
  if ([primaryStart, secondaryStart, shardsStart].some(index => index < 0)) {
    throw new Error('A fonte não tem dados de runas suficientes para esse campeão e rota.');
  }
  if ([coreStart, item4Start, item5Start, item6Start, legendStart].some(index => index < 0)) {
    throw new Error('A fonte não tem dados de itens suficientes para esse campeão e rota.');
  }

  const primaryRuneIds = findImageIds(html.slice(primaryStart, secondaryStart), 'rune68');
  const secondaryRuneIds = findImageIds(html.slice(secondaryStart, shardsStart), 'rune68');
  const shardIds = findImageIds(html.slice(shardsStart), 'statmod32', false);
  if (primaryRuneIds.length !== 4 || secondaryRuneIds.length !== 2 || shardIds.length !== 3) {
    throw new Error('Não consegui identificar a página de runas mais popular da comunidade.');
  }

  const itemIdsFor = (start, end) => findImageIds(html.slice(start, end), 'item64');
  const coreItemIds = itemIdsFor(coreStart, item4Start);
  if (coreItemIds.length < 3) throw new Error('Não encontrei os itens principais na fonte consultada.');
  const itemIds = coreItemIds.slice(0, 3);
  for (const [start, end] of [[item4Start, item5Start], [item5Start, item6Start], [item6Start, legendStart]]) {
    const itemId = itemIdsFor(start, end).find(id => !itemIds.includes(id));
    if (!itemId) throw new Error('Não consegui completar os seis itens da build recomendada.');
    itemIds.push(itemId);
  }

  const patch = html.match(/<meta name="description" content="[^"]*?Patch ([0-9.]+)/i)?.[1];
  return { itemIds, primaryRuneIds, secondaryRuneIds, shardIds, url: pageUrl, meta: patch ? `Patch ${patch}` : 'Dados atuais' };
}

module.exports = { getBuildRecommendations };
