import snapshot from './sura-snapshot.json' with {type:'json'};
import curated from './eps-medellin.json' with {type:'json'};
import {SURA_SOURCES,parseDirectoryPdf} from './sura-parser.mjs';
import {download,LIVE_READERS,mergeSites} from './sources.mjs';
export {SURA_SOURCES};
export const SERVICES=['Consulta materna','Urgencias maternas','Atención del parto','Ayudas diagnósticas','Procedimientos quirúrgicos'];
const TTL=6*60*60*1000,RETRY=30*60*1000;
let cached,pending,nextTry=0;

const epsName=Object.fromEntries(curated.eps.map(e=>[e.id,e.name]));
const suraSources=SURA_SOURCES.map(s=>({id:'sura-'+s.id,eps:'sura',name:'EPS SURA · '+s.name,url:s.url,published:null,live:true}));
const allSources=[...suraSources,...curated.sources];

// SURA rows keep their PDF page link and PAC note.
function fromSura(site){
 return {eps:'sura',name:site.name,address:site.address,phone:site.phone,services:[site.service],
  published:site.service==='Urgencias maternas'?'IPS con urgencias para maternas'+(site.deliveries?' · atiende partos':''):'IPS básica para consulta de maternas',
  sourceId:'sura-'+(site.service==='Urgencias maternas'?'urgencias':'maternas'),url:site.url,note:site.plan.startsWith('PAC')?'Sede PAC: requiere plan complementario':''};
}
const snapshotFor=id=>id.startsWith('sura-')?snapshot.sites.filter(s=>'sura-'+(s.service==='Urgencias maternas'?'urgencias':'maternas')===id).map(fromSura):curated.sites.filter(s=>s.sourceId===id);

/** Reads every live source; a source that fails or looks wrong falls back to its saved copy. */
export async function refreshSources({fetcher=fetch,now=new Date()}={}){
 const results=await Promise.all(allSources.map(async source=>{
  const base={id:source.id,checkedAt:now.toISOString()};
  if(!source.live)return {...base,status:'static',sites:snapshotFor(source.id)};
  try{
   let sites;
   if(source.eps==='sura'){const s=SURA_SOURCES.find(x=>'sura-'+x.id===source.id);sites=(await parseDirectoryPdf(await download(s.url,{type:'pdf',fetcher}),s)).map(fromSura);}
   else{const reader=LIVE_READERS[source.id];sites=await reader.parse(await download(source.url,{type:reader.type,fetcher}));if(sites.length<reader.min)throw Error('Too few rows');}
   const saved=snapshotFor(source.id).length;
   // A redesign that silently drops most rows must not replace good saved data.
   if(saved&&sites.length<saved*0.5)throw Error(`Only ${sites.length} of ${saved} rows`);
   return {...base,status:'live',sites};
  }catch(error){return {...base,status:'saved',error:error.message,sites:snapshotFor(source.id)};}
 }));
 return results;
}

/** Pure: source results → directory payload. Static entries go first so their names win when merged. */
export function buildDirectory(results){
 const order=r=>r.status==='static'?0:1;
 const raw=[...results].sort((a,b)=>order(a)-order(b)).flatMap(r=>r.sites);
 const sites=mergeSites(raw).map((s,i)=>{
  const source=allSources.find(x=>x.id===s.sourceId);
  return {id:s.eps+'-'+i,eps:s.eps,epsName:epsName[s.eps],name:s.name,address:s.address,phone:s.phone||'',city:'Medellín',services:s.services,published:s.published,
   sourceId:s.sourceId,url:s.url||source.url,extraSources:(s.extraSources||[]).map(id=>{const x=allSources.find(y=>y.id===id);return {name:x.name,url:x.url};}),
   note:s.note||''};
 });
 const byId=Object.fromEntries(results.map(r=>[r.id,r]));
 const sura=['sura-maternas','sura-urgencias'].map(id=>byId[id]);
 return {
  status:sura.every(r=>r?.status==='live')?'live':'saved',retrievedAt:sura[0]?.checkedAt,reviewedAt:curated.reviewedAt,index:curated.index,
  services:SERVICES,eps:curated.eps,
  sources:allSources.map(s=>({id:s.id,eps:s.eps,name:s.name,url:s.url,published:s.published,status:byId[s.id]?.status||'saved',checkedAt:byId[s.id]?.checkedAt,note:s.note||null})),
  sites
 };
}

/** Offline directory from saved copies only; used by tests and when nothing has been fetched yet. */
export const savedDirectory=()=>buildDirectory(allSources.map(s=>({id:s.id,status:s.live?'saved':'static',checkedAt:snapshot.retrievedAt,sites:snapshotFor(s.id)})));

export async function getDirectory(){
 if(cached&&Date.now()<nextTry)return cached;
 // Stale while revalidating: once there is a directory, nobody waits for the downloads again.
 if(cached){if(!pending)refresh().catch(()=>{});return cached;}
 return pending||refresh();
}
function refresh(){
 pending=(async()=>{
  const results=await refreshSources();
  cached=buildDirectory(results);
  nextTry=Date.now()+(results.some(r=>r.status==='saved')?RETRY:TTL);
  const failed=results.filter(r=>r.status==='saved');if(failed.length)console.warn('Directory sources using saved copy:',failed.map(r=>r.id+' ('+r.error+')').join(', '));
  return cached;
 })().finally(()=>{pending=null;});
 return pending;
}
