import snapshot from './sura-snapshot.json' with {type:'json'};
import curated from './eps-medellin.json' with {type:'json'};
import {SURA_SOURCES,parseDirectoryPdf} from './sura-parser.mjs';
export {SURA_SOURCES};
export const SERVICES=['Consulta materna','Urgencias maternas','Atención del parto','Ayudas diagnósticas','Procedimientos quirúrgicos'];
const TTL=6*60*60*1000,RETRY=5*60*1000,MAX_BYTES=8*1024*1024;
let cached,pending,nextTry=0;

export async function downloadSource(source,fetcher=fetch){
 const response=await fetcher(source.url,{signal:AbortSignal.timeout(10000),redirect:'error',headers:{Accept:'application/pdf'}});
 if(!response.ok)throw Error('SURA unavailable');
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('PDF too large');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error('PDF too large');chunks.push(value);}}finally{await reader.cancel();}
 const bytes=Buffer.concat(chunks);
 if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Not a PDF');
 return parseDirectoryPdf(bytes,source);
}

const epsName=Object.fromEntries(curated.eps.map(e=>[e.id,e.name]));

// SURA rows come from its PDF parser; they keep their own id, page link and PAC note.
function fromSura(site){
 return {id:site.id,eps:'sura',epsName:epsName.sura,name:site.name,address:site.address,phone:site.phone,city:site.city,
  services:[site.service],published:site.service==='Urgencias maternas'?'IPS con urgencias para maternas'+(site.deliveries?' · atiende partos':''):'IPS básica para consulta de maternas',
  sourceId:site.service==='Urgencias maternas'?'sura-urgencias':'sura-maternas',url:site.url,note:site.plan};
}
function fromCurated(site,i){
 const source=curated.sources.find(s=>s.id===site.sourceId);
 return {id:site.eps+'-'+i,eps:site.eps,epsName:epsName[site.eps],name:site.name,address:site.address,phone:site.phone,city:'Medellín',
  services:site.services,published:site.published,sourceId:site.sourceId,url:source.url,note:`Confirma con ${epsName[site.eps]} que esta sede te corresponde.`};
}

/** Pure merge of SURA's live or saved rows with the curated directory of the other EPS in Medellín. */
export function buildDirectory({suraSites,suraStatus,suraRetrievedAt}){
 const suraSources=SURA_SOURCES.map(s=>({id:'sura-'+s.id,eps:'sura',name:'EPS SURA · '+s.name,url:s.url,published:null}));
 return {
  status:suraStatus,retrievedAt:suraRetrievedAt,reviewedAt:curated.reviewedAt,index:curated.index,
  services:SERVICES,eps:curated.eps,
  sources:[...suraSources,...curated.sources],
  sites:[...suraSites.map(fromSura),...curated.sites.map(fromCurated)]
 };
}

export async function getDirectory(){
 if(cached&&Date.now()<nextTry)return cached;
 if(pending)return pending;
 pending=(async()=>{
  try{
   const results=await Promise.all(SURA_SOURCES.map(s=>downloadSource(s)));
   cached=buildDirectory({suraSites:results.flat(),suraStatus:'live',suraRetrievedAt:new Date().toISOString()});nextTry=Date.now()+TTL;
  }catch(error){
   console.warn('SURA directory refresh failed:',error.message);
   cached=cached?{...cached,status:'saved'}:buildDirectory({suraSites:snapshot.sites,suraStatus:'saved',suraRetrievedAt:snapshot.retrievedAt});nextTry=Date.now()+RETRY;
  }
  return cached;
 })().finally(()=>{pending=null;});
 return pending;
}
