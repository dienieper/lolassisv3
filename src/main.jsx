import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Search, Swords, Sparkles, WandSparkles, RefreshCw, ChevronDown, Info, HeartPulse } from 'lucide-react';
import './style.css';

const API = 'https://ddragon.leagueoflegends.com';
const laneNames = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];
const typeMap = {
  Aatrox:'Lutador', Ahri:'Mago', Akali:'Assassino', Alistar:'Tanque', Amumu:'Tanque', Annie:'Mago', Ashe:'Atirador', Blitzcrank:'Tanque', Brand:'Mago', Braum:'Tanque', Caitlyn:'Atirador', Camille:'Lutador', Darius:'Lutador', Diana:'Assassino', DrMundo:'Tanque', Ekko:'Assassino', Evelynn:'Assassino', Fiora:'Lutador', Garen:'Lutador', Gnar:'Lutador', Gragas:'Tanque', Hecarim:'Lutador', Janna:'Suporte', Jinx:'Atirador', KaiSa:'Atirador', Katarina:'Assassino', Kayle:'Atirador', Leona:'Tanque', Lux:'Mago', Malphite:'Tanque', MasterYi:'Assassino', Morgana:'Mago', Nautilus:'Tanque', Orianna:'Mago', Rammus:'Tanque', Rengar:'Assassino', Sett:'Lutador', Sion:'Tanque', Soraka:'Suporte', Syndra:'Mago', Thresh:'Tanque', Tristana:'Atirador', Vayne:'Atirador', Veigar:'Mago', Vi:'Lutador', Yasuo:'Lutador', Yone:'Lutador', Zed:'Assassino', Zyra:'Mago'
};
const archetypeFor = (tags=[]) => tags.includes('Marksman') ? 'Atirador' : tags.includes('Mage') ? 'Mago' : tags.includes('Tank') ? 'Tanque' : tags.includes('Assassin') ? 'Assassino' : tags.includes('Support') ? 'Suporte' : 'Lutador';
const iconItem = (version,id) => `${API}/cdn/${version}/img/item/${id}.png`;
const iconRune = (path) => `${API}/cdn/img/${path}`;
const statShardNames = {
  5001:'Vida escalável', 5002:'Armadura', 5003:'Resistência mágica',
  5005:'Velocidade de ataque', 5007:'Aceleração de habilidade',
  5008:'Força adaptativa', 5010:'Velocidade de movimento',
  5011:'Vida', 5013:'Tenacidade e resistência a lentidão'
};

function parseBuildRecommendations(response,items,runes){
  const itemIds=Array.isArray(response?.itemIds)?response.itemIds.map(Number):[];
  if(itemIds.length!==6||itemIds.some(id=>!Number.isSafeInteger(id)||id<1||id>=10000||!items[id]||items[id].maps?.['11']===false)){
    throw new Error('Os IDs de itens consultados não correspondem à versão atual do jogo.');
  }

  const primaryRuneIds=Array.isArray(response.primaryRuneIds)?response.primaryRuneIds.map(Number):[];
  const secondaryRuneIds=Array.isArray(response.secondaryRuneIds)?response.secondaryRuneIds.map(Number):[];
  const shardIds=Array.isArray(response.shardIds)?response.shardIds.map(Number):[];
  if(primaryRuneIds.length!==4||secondaryRuneIds.length!==2||
     [...primaryRuneIds,...secondaryRuneIds].some(id=>!Number.isSafeInteger(id)||id<1)||
     new Set([...primaryRuneIds,...secondaryRuneIds]).size!==6){
    throw new Error('A seleção de runas consultada está incompleta.');
  }
  if(shardIds.length!==3||shardIds.some(id=>!Number.isSafeInteger(id)||!statShardNames[id])){
    throw new Error('Não consegui identificar os três fragmentos de atributos.');
  }

  const runeLocations=new Map();
  runes.forEach(tree=>tree.slots.forEach((slot,slotIndex)=>slot.runes.forEach(rune=>{
    runeLocations.set(Number(rune.id),{tree,slotIndex,rune});
  })));
  const getEntries=ids=>ids.map(id=>runeLocations.get(id));
  const primaryEntries=getEntries(primaryRuneIds);
  const secondaryEntries=getEntries(secondaryRuneIds);
  const primaryTree=primaryEntries[0]?.tree;
  const secondaryTree=secondaryEntries[0]?.tree;
  if(!primaryTree||primaryEntries.some((entry,index)=>!entry||entry.tree.id!==primaryTree.id||entry.slotIndex!==index)){
    throw new Error('Não consegui mapear as runas principais nos dados atuais.');
  }
  if(!secondaryTree||secondaryTree.id===primaryTree.id||
     secondaryEntries.some(entry=>!entry||entry.tree.id!==secondaryTree.id||entry.slotIndex===0)||
     new Set(secondaryEntries.map(entry=>entry.slotIndex)).size!==2){
    throw new Error('Não consegui mapear as runas secundárias nos dados atuais.');
  }

  const displayTree=(tree,entries)=>({
    ...tree,
    slots:tree.slots.map((slot,slotIndex)=>({
      ...slot,
      runes:entries.filter(entry=>entry.slotIndex===slotIndex).map(entry=>entry.rune)
    }))
  });
  return {
    build:{ids:itemIds},
    runePage:{
      main:displayTree(primaryTree,primaryEntries),
      secondary:displayTree(secondaryTree,secondaryEntries),
      shardIds
    },
    source:{url:response.url,meta:response.meta||'Dados atuais'}
  };
}

async function requestBuildRecommendations(request){
  if(window.lolClient?.getBuildRecommendations) return window.lolClient.getBuildRecommendations(request);

  const configuredEndpoint=import.meta.env.VITE_BUILD_API_URL;
  if(!configuredEndpoint&&window.location.hostname.endsWith('github.io')){
    throw new Error('A API web não está configurada. Publique a API na Vercel e defina VITE_BUILD_API_URL nas variáveis do GitHub Actions.');
  }
  const endpoint=configuredEndpoint||'/api/builds';
  const url=new URL(endpoint,window.location.origin);
  url.searchParams.set('championId',request.championId);
  url.searchParams.set('lane',request.lane);
  const response=await fetch(url);
  const result=await response.json();
  if(!response.ok) throw new Error(result.error||`A API respondeu HTTP ${response.status}.`);
  return result;
}

function App(){
  const [version,setVersion] = useState('16.24.1');
  const [champions,setChampions] = useState([]);
  const [items,setItems] = useState({});
  const [runes,setRunes] = useState([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [champion,setChampion] = useState('');
  const [lane,setLane] = useState('Mid');
  const [enemies,setEnemies] = useState(['','','','','']);
  const [query,setQuery] = useState('');
  const [showChampList,setShowChampList] = useState(false);
  const [generated,setGenerated] = useState(false);
  const [build,setBuild] = useState(null);
  const [runePage,setRunePage] = useState(null);
  const [buildSource,setBuildSource] = useState(null);
  const [buildLoading,setBuildLoading] = useState(false);
  const [buildError,setBuildError] = useState('');
  const [clientStatus,setClientStatus] = useState({connected:false,state:'checking',message:'Verificando conexão com o cliente LoL...'});
  const [importStatus,setImportStatus] = useState('');
  const [importBusy,setImportBusy] = useState(false);
  const [runeReplacementOpen,setRuneReplacementOpen] = useState(false);
  const [runeReplacementPages,setRuneReplacementPages] = useState([]);
  const [runeReplacementId,setRuneReplacementId] = useState('');
  const [runeReplacementLoading,setRuneReplacementLoading] = useState(false);
  const [runeReplacementError,setRuneReplacementError] = useState('');

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        if (!window.lolClient?.getStatus) {
          if (active) setClientStatus({connected:false,state:'browser',message:'Integração disponível na versão desktop do aplicativo.'});
          return;
        }
        const status = await window.lolClient.getStatus();
        if (active) {
          setClientStatus(status);
          const resolveId = value => champions.find(c => Number(c.key) === Number(value))?.id || '';
          if (status.championId) {
            const found = resolveId(status.championId);
            if (found) setChampion(found);
          }
          const laneMap = { TOP:'Top', JUNGLE:'Jungle', MIDDLE:'Mid', BOTTOM:'ADC', UTILITY:'Support' };
          if (status.assignedPosition && laneMap[status.assignedPosition]) setLane(laneMap[status.assignedPosition]);
          if (status.enemies?.length) {
            const ids = status.enemies.slice(0,5).map(p => resolveId(p.championId || p.championPickIntent));
            setEnemies(ids.concat(['','','','','']).slice(0,5));
          }
        }
      } catch (e) {
        if (active) setClientStatus({connected:false,state:'error',message:'Não foi possível consultar o cliente do LoL.'});
      }
    };
    check();
    const timer = setInterval(check, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [champions]);

  useEffect(()=>{ (async()=>{
    try {
      const versions = await fetch(`${API}/api/versions.json`).then(r=>r.json());
      const v = versions?.[0] || '15.1.1'; setVersion(v);
      const [c,i,r] = await Promise.all([
        fetch(`${API}/cdn/${v}/data/pt_BR/champion.json`).then(x=>x.json()),
        fetch(`${API}/cdn/${v}/data/pt_BR/item.json`).then(x=>x.json()),
        fetch(`${API}/cdn/${v}/data/pt_BR/runesReforged.json`).then(x=>x.json())
      ]);
      setChampions(Object.values(c.data).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')));
      setItems(i.data); setRunes(r); setLoading(false);
    } catch(e){ setError('Não foi possível carregar os dados do jogo. Verifique sua conexão e tente novamente.'); setLoading(false); }
  })(); },[]);

  const selected = champions.find(c=>c.id===champion);
  const enemyData = enemies.map(id=>champions.find(c=>c.id===id)).filter(Boolean);
  const enemyCounts = enemyData.reduce((acc,c)=>{const t=typeMap[c.id] || archetypeFor(c.tags); acc[t]=(acc[t]||0)+1; return acc;},{});
  const enemyTanky = (enemyCounts.Tanque||0) + (enemyCounts.Lutador||0) >= 3;
  const enemyMagic = (enemyCounts.Mago||0) + (enemyCounts.Assassino||0) >= 3;
  const enemyHealing = enemyData.some(c=>['Aatrox','DrMundo','Fiora','Vladimir','Soraka','Warwick','Sylas','Vladimir'].includes(c.id));

  const filtered = champions.filter(c=>c.name.toLowerCase().includes(query.toLowerCase()) || c.id.toLowerCase().includes(query.toLowerCase())).slice(0,9);
  const champImg = c=>`${API}/cdn/${version}/img/champion/${c.image.full}`;
  const runeImg = r=>`${API}/cdn/img/${r.icon}`;
  const generate=async()=>{
    if(!selected){setQuery('');setShowChampList(true);return;}
    setBuildLoading(true);setBuildError('');setImportStatus('');setGenerated(false);
    try{
      const response=await requestBuildRecommendations({championId:selected.id,lane});
      const recommendations=parseBuildRecommendations(response,items,runes);
      setBuild(recommendations.build);
      setRunePage(recommendations.runePage);
      setBuildSource(recommendations.source);
      setGenerated(true);setShowChampList(false);
    }catch(e){
      setBuildError(`Falha ao buscar recomendações: ${e?.message||e}`);
    }finally{
      setBuildLoading(false);
    }
  };
  const runeTrees = runePage ? [runePage.main,runePage.secondary].filter(Boolean) : [];
  const firstTreeRunes = runeTrees[0]?.slots?.map(s=>s.runes[0]).filter(Boolean)||[];
  const secondTreeRunes = runeTrees[1]?.slots?.slice(1).flatMap(s=>s.runes||[]).filter(Boolean)||[];
  const statRunes = runePage?.shardIds.map(id=>statShardNames[id])||[];
  const makeRunePagePayload = replacePageId => {
    if (!runePage?.main || !runePage?.secondary) throw new Error('Não foi possível montar uma página de runas.');
    const primary = runePage.main.slots.map(slot => slot.runes?.[0]?.id).filter(Boolean);
    const secondary = runePage.secondary.slots.slice(1).flatMap(slot => slot.runes?.map(rune => rune.id) || []);
    const selectedPerkIds = [...primary, ...secondary, ...runePage.shardIds];
    if (selectedPerkIds.length !== 9) throw new Error('A seleção de runas está incompleta.');
    return {
      name: `LOLB - ${selected?.name || 'Build'}`,
      primaryStyleId: runePage.main.id,
      subStyleId: runePage.secondary.id,
      selectedPerkIds,
      ...(replacePageId ? { replacePageId: Number(replacePageId) } : {})
    };
  };
  const loadRuneReplacementPages = async () => {
    if (!window.lolClient?.getRunePages) {
      setRuneReplacementError('A escolha de página só funciona na versão desktop.');
      setRuneReplacementOpen(true);
      return;
    }
    setRuneReplacementLoading(true);setRuneReplacementError('');
    try {
      const pages=await window.lolClient.getRunePages();
      setRuneReplacementPages(Array.isArray(pages)?pages:[]);
      setRuneReplacementId('');
      if (!pages?.length) setRuneReplacementError('O cliente não possui páginas editáveis que possam ser substituídas.');
      setRuneReplacementOpen(true);
    } catch(e) {
      setRuneReplacementError(`Não foi possível carregar as páginas editáveis: ${e?.message||e}`);
      setRuneReplacementOpen(true);
    } finally {
      setRuneReplacementLoading(false);
    }
  };
  const importRunePage = async () => {
    if (!window.lolClient?.importRunes) return setImportStatus('A importação só funciona na versão desktop.');
    setImportBusy(true); setImportStatus('Enviando runas ao cliente...');
    try {
      await window.lolClient.importRunes(makeRunePagePayload());
      setImportStatus('Runas importadas e ativadas no cliente!');
      setRuneReplacementOpen(false);
    } catch (e) {
      if (String(e?.message||e).includes('MAX_RUNE_PAGES_REACHED')) {
        setImportStatus('Limite de páginas atingido. Escolha abaixo qual página editável substituir.');
        await loadRuneReplacementPages();
      } else {
        setImportStatus(`Falha ao importar runas: ${e?.message || e}`);
      }
    }
    finally { setImportBusy(false); }
  };
  const replaceRunePage = async () => {
    if (!runeReplacementId) return setImportStatus('Selecione a página que deseja substituir.');
    setImportBusy(true);setImportStatus('Substituindo a página selecionada e importando runas...');
    try {
      await window.lolClient.importRunes(makeRunePagePayload(runeReplacementId));
      setImportStatus('Página substituída e runas importadas e ativadas no cliente!');
      setRuneReplacementOpen(false);
    } catch(e) {
      setImportStatus(`Falha ao substituir a página e importar runas: ${e?.message||e}`);
    } finally {
      setImportBusy(false);
    }
  };
  const importItemSet = async () => {
    if (!build?.ids?.length) return setImportStatus('Gere uma build antes de enviar os itens.');
    if (!window.lolClient?.importItems) return setImportStatus('A importação só funciona na versão desktop.');
    setImportBusy(true); setImportStatus('Enviando conjunto de itens ao cliente...');
    try {
      await window.lolClient.importItems({ title: `LOLB - ${selected?.name || 'Build'}`, champion: selected?.key || '', items: build.ids });
      setImportStatus('Conjunto de itens enviado ao Arsenal do cliente!');
    } catch (e) { setImportStatus(`Falha ao enviar itens: ${e?.message || e}`); }
    finally { setImportBusy(false); }
  };

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Swords size={20}/></div><div><b>LOLB</b><span>BUILD ASSISTANT</span></div></div>
      <div className="side-label">FERRAMENTAS</div>
      <div className="nav active"><Sparkles size={17}/> Assistente de build</div>
      <div className="sidebar-bottom"><div className="riot-mark">RIOT</div><small>Dados do jogo via Data Dragon</small><small>Versão {version}</small></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span className="eyebrow">LEAGUE OF LEGENDS / FERRAMENTA DE PARTIDA</span><h1>Builds e runas populares para o campeão e a rota escolhidos</h1><p>Dados de comunidade para ajudar a preparar sua próxima partida.</p></div><div className="patch"><span className="live-dot"/> DADOS DO JOGO <b>{version}</b></div></header>
      {error && <div className="error">{error}</div>}
      {buildError && <div className="error">{buildError}</div>}
      <div className={`client-status ${clientStatus.connected ? 'connected' : ''}`}><span className="live-dot"/><div><b>{clientStatus.connected ? 'CLIENTE RIOT' : 'AGUARDANDO CLIENTE'}</b><small>{clientStatus.message}</small></div><span className="client-state">{clientStatus.state === 'champ-select' ? 'SELEÇÃO DE CAMPEÕES' : clientStatus.connected ? 'CONECTADO' : 'DESCONECTADO'}</span></div>
      <section className="setup-grid">
        <div className="panel champion-panel">
          <div className="panel-heading"><div className="step">01</div><div><h2>Seu campeão</h2><p>Escolha quem você vai jogar.</p></div></div>
          <div className="field-label">CAMPEÃO</div>
          <div className="champion-picker" onClick={()=>setShowChampList(!showChampList)}>
            {selected ? <><img src={champImg(selected)} /><div className="picked-name"><b>{selected.name}</b><small>{selected.title}</small></div></> : <><div className="empty-avatar"><Search size={20}/></div><div className="picked-name"><b>Selecionar campeão</b><small>Busque pelo nome</small></div></>}
            <ChevronDown size={18}/>
          </div>
          {showChampList && <div className="champ-dropdown"><div className="searchbox"><Search size={16}/><input autoFocus placeholder="Buscar campeão..." value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="champ-results">{filtered.map(c=><button key={c.id} onClick={()=>{setChampion(c.id);setQuery('');setShowChampList(false);setGenerated(false);}}><img src={champImg(c)}/><span>{c.name}</span></button>)}</div></div>}
          <div className="field-label lane-label">SUA ROTA</div>
          <div className="lanes">{laneNames.map(l=><button key={l} className={lane===l?'lane selected':'lane'} onClick={()=>{setLane(l);setGenerated(false)}}>{l}</button>)}</div>
        </div>
      </section>
      <div className="action-row"><div className="analysis-note"><span className="live-dot"/> ESTATÍSTICAS DE BUILD <span>•</span> COMUNIDADE</div><button className="primary-btn" disabled={loading||buildLoading} onClick={generate}>{loading?'Carregando dados...':buildLoading?'Buscando recomendações...':selected?'Buscar builds':'Selecionar campeão'} <Sparkles size={17}/></button></div>
      {generated && build && <section className="results">
        <div className="results-title"><div><span className="eyebrow">DADOS DA COMUNIDADE</span><h2>Build para <em>{selected.name}</em></h2><p>{laneNames.includes(lane)?lane:'Mid'} · {buildSource?.meta}</p></div><button className="ghost-btn" onClick={()=>setGenerated(false)}><RefreshCw size={15}/> Editar seleção</button></div>
        <div className="result-grid">
          <div className="panel rune-panel"><div className="result-heading"><div className="result-icon purple"><Sparkles size={18}/></div><div><h3>Página de runas</h3><p>Ícones oficiais do jogo</p></div><button className="primary-btn" disabled={importBusy || !clientStatus.connected} onClick={importRunePage}>{importBusy ? 'Enviando...' : 'Importar runas'}</button></div>
            {runeTrees.map((tree,idx)=><div className="rune-tree" key={tree.id}><div className="tree-head"><img src={runeImg(tree)}/><b>{tree.name}</b><span>{idx===0?'PRINCIPAL':'SECUNDÁRIA'}</span></div><div className="rune-icons">{(idx===0?firstTreeRunes:secondTreeRunes).map((r,i)=><div className="rune-choice" key={r.id}><img src={runeImg(r)}/><small>{r.name}</small></div>)}</div></div>)}
            <div className="stat-shards"><b>Fragmentos de atributos</b><div>{statRunes.map((s,i)=><span key={i}>{s}</span>)}</div></div>
            {runeReplacementOpen && <div className="rune-replacement-panel">
              <b>Limite de páginas de runas atingido</b>
              <p>Escolha uma página editável para substituir. As outras páginas não serão alteradas.</p>
              {runeReplacementLoading ? <small>Carregando páginas editáveis...</small> : runeReplacementError ? <small>{runeReplacementError}</small> : <select aria-label="Página de runas a substituir" value={runeReplacementId} onChange={e=>setRuneReplacementId(e.target.value)}>
                <option value="">Selecione uma página para substituir</option>
                {runeReplacementPages.map(page=><option value={page.id} key={page.id}>{page.name}</option>)}
              </select>}
              <div className="rune-replacement-actions">
                <button className="primary-btn" disabled={importBusy || runeReplacementLoading || !!runeReplacementError || !runeReplacementId} onClick={replaceRunePage}>Substituir e importar</button>
                <button className="ghost-btn" disabled={importBusy} onClick={()=>{setRuneReplacementOpen(false);setRuneReplacementError('');setRuneReplacementPages([]);setRuneReplacementId('');}}>Cancelar</button>
              </div>
            </div>}
            <div className="disclaimer">Runas e fragmentos mais populares da comunidade. As estatísticas variam por patch e rota.</div>
          </div>
          <div className="panel items-panel"><div className="result-heading"><div className="result-icon gold"><Swords size={18}/></div><div><h3>Build de itens</h3><p>Ordem sugerida de compra</p></div><button className="primary-btn" disabled={importBusy || !clientStatus.connected} onClick={importItemSet}>{importBusy ? 'Enviando...' : 'Enviar ao Arsenal'}</button></div>
            <div className="item-list">{build.ids.map((id,i)=>{const item=items[id];return <div className="item-row" key={id}><span className="item-order">{String(i+1).padStart(2,'0')}</span><img src={iconItem(version,id)}/><div className="item-info"><b>{item.name}</b><small>{item.description?.replace(/<[^>]*>/g,'').slice(0,90)||'Item recomendado para esta composição.'}</small></div><span className="item-price">{item.gold?.total||'—'} <small>ouro</small></span></div>})}</div>
            <div className="situational"><div className="situational-title"><HeartPulse size={16}/> LEITURA DA COMPOSIÇÃO</div><div className="signals">{enemyTanky&&<span>Composição resistente: priorize dano contra tanques.</span>}{enemyMagic&&<span>Dano mágico elevado: considere resistência mágica.</span>}{enemyHealing&&<span>Cura identificada: considere Feridas Dolorosas.</span>}{!enemyTanky&&!enemyMagic&&!enemyHealing&&<span>Composição mista: mantenha uma build equilibrada.</span>}</div></div>
          </div>
        </div>
        {importStatus && <div className="footnote"><Info size={14}/> {importStatus}</div>}
        <div className="footnote"><Info size={14}/> Fonte: dados da comunidade. Os itens e runas são associados aos IDs da versão atual do Data Dragon.</div>
      </section>}
      {!generated && <div className="empty-state"><div className="empty-emblem"><WandSparkles size={26}/></div><b>Sua build aparecerá aqui</b><span>Escolha seu campeão e rota para buscar builds e runas recomendadas.</span></div>}
      <footer>LOLB BUILD ASSISTANT <span>FERRAMENTA NÃO OFICIAL · NÃO AFILIADA À RIOT GAMES</span></footer>
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
