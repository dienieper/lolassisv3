const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'LolBuildAssistant'));
  app.commandLine.appendSwitch('disk-cache-dir', path.join(app.getPath('userData'), 'Cache'));
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
}

function findLockfile() {
  const candidates = [
    process.env.LEAGUE_CLIENT_PATH && path.join(process.env.LEAGUE_CLIENT_PATH, 'lockfile'),
    'C:/Riot Games/League of Legends/lockfile',
    'C:/Program Files/Riot Games/League of Legends/lockfile',
    'C:/Program Files (x86)/Riot Games/League of Legends/lockfile'
  ].filter(Boolean);
  return candidates.find(p => fs.existsSync(p));
}

function lcuRequest(port, password, endpoint, method = 'GET', payload = undefined) {
  return new Promise((resolve, reject) => {
    const body = payload === undefined ? null : Buffer.from(JSON.stringify(payload));
    const req = https.request({
      hostname: '127.0.0.1', port, path: endpoint, method,
      rejectUnauthorized: false,
      headers: {
        Authorization: 'Basic ' + Buffer.from(`riot:${password}`).toString('base64'),
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {})
      }
    }, res => {
      let response = '';
      res.setEncoding('utf8');
      res.on('data', chunk => response += chunk);
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          let detail = response;
          try { const parsed = JSON.parse(response); detail = parsed.message || parsed.errorCode || JSON.stringify(parsed); } catch {}
          return reject(new Error(`Cliente respondeu HTTP ${res.statusCode}${detail ? `: ${detail}` : ''}`));
        }
        if (!response) return resolve(null);
        try { resolve(JSON.parse(response)); } catch { resolve(response); }
      });
    });
    req.setTimeout(5000, () => req.destroy(new Error('Tempo limite ao conectar ao cliente LoL.')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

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

async function getBuildRecommendations(_event, request) {
  const championId = String(request?.championId || '');
  const lane = String(request?.lane || '');
  const positions = { Top: 'top', Jungle: 'jungle', Mid: 'middle', ADC: 'bottom', Support: 'support' };
  const championAliases = {
    MonkeyKing: 'wukong'
  };
  if (!/^[A-Za-z0-9]+$/.test(championId) || !positions[lane]) {
    throw new Error('Selecione um campeão e uma rota válidos para buscar recomendações.');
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

function readClientCredentials() {
  const lockfile = findLockfile();
  if (!lockfile) throw new Error('Cliente do League of Legends não encontrado. Abra o cliente do jogo.');
  const raw = fs.readFileSync(lockfile, 'utf8').trim();
  const parts = raw.split(':');
  if (parts.length < 5) throw new Error('Lockfile do cliente LoL inválido.');
  return { port: parts[2], password: parts[3], gamePath: path.dirname(lockfile) };
}

async function getRunePages() {
  const { port, password } = readClientCredentials();
  const pages = await lcuRequest(port, password, '/lol-perks/v1/pages');
  if (!Array.isArray(pages)) throw new Error('O cliente não retornou uma lista válida de páginas de runas.');
  return pages
    .filter(page => page.isEditable !== false && page.id !== null && page.id !== undefined && Number.isSafeInteger(Number(page.id)) && Number(page.id) > 0)
    .map(page => ({ id: Number(page.id), name: String(page.name || `Página ${page.id}`) }));
}

async function importRunes(_event, page) {
  const { port, password } = readClientCredentials();
  if (!page || !Number.isInteger(Number(page.primaryStyleId)) ||
      !Number.isInteger(Number(page.subStyleId)) ||
      !Array.isArray(page.selectedPerkIds) || page.selectedPerkIds.length !== 9 ||
      page.selectedPerkIds.some(id => !Number.isInteger(Number(id)))) {
    throw new Error('Página de runas inválida: são necessários 9 IDs numéricos de runas e fragmentos.');
  }

  const name = 'LOLB - Build';
  const payload = {
    name,
    primaryStyleId: Number(page.primaryStyleId),
    subStyleId: Number(page.subStyleId),
    selectedPerkIds: page.selectedPerkIds.map(Number),
    current: true
  };

  // O endpoint /pages/{id} recebe o recurso da página diretamente,
  // não um objeto { page, current }.
  const pages = await lcuRequest(port, password, '/lol-perks/v1/pages');
  if (!Array.isArray(pages)) throw new Error('O cliente não retornou uma lista válida de páginas de runas.');
  const list = pages;
  const editablePages = list.filter(p => p.isEditable !== false);
  const replacePageId = page.replacePageId === undefined ? null : Number(page.replacePageId);
  const existing = replacePageId !== null
    ? editablePages.find(p => Number(p.id) === replacePageId)
    : editablePages.find(p => p.name === name) ||
    editablePages.find(p => String(p.name || '').startsWith('LOLB - ')) || null;
  if (replacePageId !== null && !existing) {
    throw new Error('A página escolhida não existe mais ou não pode ser editada. Atualize a lista e tente novamente.');
  }
  let saved;

  if (existing?.id) {
    saved = await lcuRequest(
      port, password, `/lol-perks/v1/pages/${encodeURIComponent(existing.id)}`,
      'PUT', { ...existing, ...payload }
    );
    saved = saved || { ...existing, ...payload };
  } else {
    try {
      saved = await lcuRequest(port, password, '/lol-perks/v1/pages', 'POST', payload);
    } catch (err) {
      if (/Max pages reached/i.test(err.message || '')) {
        throw new Error('MAX_RUNE_PAGES_REACHED');
      }
      throw err;
    }
  }

  // Confirma a página e seleciona-a explicitamente como página atual.
  const refreshed = await lcuRequest(port, password, '/lol-perks/v1/pages');
  if (!Array.isArray(refreshed)) throw new Error('O cliente não confirmou a lista atualizada de páginas de runas.');
  const savedPage = refreshed.find(p => p.name === name && p.isEditable !== false);
  const pageId = savedPage?.id ?? saved?.id;
  if (!Number.isInteger(Number(pageId))) {
    throw new Error('O cliente recebeu a solicitação, mas não retornou o ID da página para ativá-la.');
  }
  let activationError;
  try {
    await lcuRequest(port, password, '/lol-perks/v1/currentpage', 'PUT', Number(pageId));
  } catch (err) {
    activationError = err;
  }

  const current = await lcuRequest(port, password, '/lol-perks/v1/currentpage');
  if (Number(current?.id) !== Number(pageId)) {
    const detail = activationError?.message ? ` ${activationError.message}` : '';
    throw new Error(`A página foi salva, mas o cliente não confirmou sua ativação.${detail}`);
  }
  return { success: true, pageId: Number(pageId), name, active: true };
}

async function importItems(_event, itemSet) {
  const { port, password } = readClientCredentials();
  const summoner = await lcuRequest(port, password, '/lol-summoner/v1/current-summoner');
  const summonerId = Number(summoner?.summonerId);
  const accountId = Number(summoner?.accountId);
  if (!Number.isSafeInteger(summonerId) || summonerId <= 0) throw new Error('O cliente não retornou um summonerId válido.');
  if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new Error('O cliente não retornou um accountId válido para salvar o Arsenal.');
  if (!itemSet || !Array.isArray(itemSet.items) || itemSet.items.length === 0) throw new Error('A build não contém itens válidos.');

  const championId = Number(itemSet.champion);
  const set = {
    uid: `lol-build-assistant-${Date.now()}`,
    title: String(itemSet.title || 'LoL Build Assistant').slice(0, 50),
    type: 'custom',
    map: 'any',
    mode: 'any',
    priority: false,
    sortrank: 0,
    startedFrom: 'blank',
    associatedChampions: Number.isSafeInteger(championId) && championId > 0 ? [championId] : [],
    associatedMaps: [11],
    blocks: [{
      type: 'Build recomendada',
      items: itemSet.items.map(id => ({ id: String(Number(id)), count: 1 }))
        .filter(item => item.id !== 'NaN' && item.id !== '0')
    }]
  };
  if (!set.blocks[0].items.length) throw new Error('A build não contém IDs de itens válidos.');

  // The LCU item-set route requires the trailing /sets segment.
  const endpoint = `/lol-item-sets/v1/item-sets/${summonerId}/sets`;
  const existing = await lcuRequest(port, password, endpoint);
  const itemSets = Array.isArray(existing?.itemSets) ? existing.itemSets.filter(x => x.title !== set.title) : [];
  itemSets.push(set);
  const payload = { accountId, timestamp: Date.now(), itemSets };
  return lcuRequest(port, password, endpoint, 'PUT', payload);
}

async function getLeagueStatus() {
  const lockfile = findLockfile();
  if (!lockfile) return { connected: false, state: 'closed', message: 'Cliente do League of Legends não encontrado. Abra o cliente do jogo.' };
  try {
    const raw = fs.readFileSync(lockfile, 'utf8').trim();
    const [, , port, password] = raw.split(':');
    const phase = await lcuRequest(port, password, '/lol-gameflow/v1/gameflow-phase');
    if (phase !== 'ChampSelect') {
      await lcuRequest(port, password, '/lol-summoner/v1/current-summoner');
      return { connected: true, state: 'lobby', message: 'Cliente conectado · aguardando a seleção de campeões.' };
    }
    const session = await lcuRequest(port, password, '/lol-champ-select/v1/session');
    const localCell = session.localPlayerCellId;
    const me = (session.myTeam || []).find(p => p.cellId === localCell);
    const toPlayer = p => ({
      cellId: p.cellId,
      championId: Number(p.championId || 0),
      championPickIntent: Number(p.championPickIntent || 0),
      assignedPosition: p.assignedPosition || ''
    });
    const myTeam = (session.myTeam || []).map(toPlayer);
    const theirTeam = (session.theirTeam || []).map(toPlayer);
    return {
      connected: true,
      state: 'champ-select',
      message: 'Conectado · acompanhando escolhas dos dois times',
      championId: Number(me?.championId || 0),
      championPickIntent: Number(me?.championPickIntent || 0),
      assignedPosition: me?.assignedPosition || '',
      myTeam,
      enemies: theirTeam,
      localPlayerCellId: localCell
    };
  } catch (err) {
    try {
      const raw = fs.readFileSync(lockfile, 'utf8').trim();
      const [, , port, password] = raw.split(':');
      await lcuRequest(port, password, '/lol-summoner/v1/current-summoner');
      return { connected: true, state: 'lobby', message: 'Cliente conectado · entre na seleção de campeões.' };
    } catch {
      return { connected: false, state: 'unavailable', message: err.message || 'Não foi possível ler a seleção de campeões.' };
    }
  }
}

ipcMain.handle('lol:get-status', getLeagueStatus);
ipcMain.handle('lol:get-rune-pages', getRunePages);
ipcMain.handle('lol:import-runes', importRunes);
ipcMain.handle('lol:import-items', importItems);
ipcMain.handle('build:get-recommendations', getBuildRecommendations);

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1100, minHeight: 720,
    backgroundColor: '#090d18',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false }
  });
  if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}
app.whenReady().then(() => { createWindow(); app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
