import snapshot from './sura-snapshot.json' with {type:'json'};
import {SURA_SOURCES,parseDirectoryPdf} from './sura-parser.mjs';
export {SURA_SOURCES};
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
export async function getDirectory(){
 if(cached&&Date.now()<nextTry)return cached;
 if(pending)return pending;
 pending=(async()=>{
  try{
   const results=await Promise.all(SURA_SOURCES.map(s=>downloadSource(s)));
   cached={sites:results.flat(),retrievedAt:new Date().toISOString(),status:'live',sources:SURA_SOURCES};nextTry=Date.now()+TTL;
  }catch(error){
   console.warn('SURA directory refresh failed:',error.message);
   cached={...(cached||snapshot),status:'saved',sources:SURA_SOURCES};nextTry=Date.now()+RETRY;
  }
  return cached;
 })().finally(()=>{pending=null;});
 return pending;
}
