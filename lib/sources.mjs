// Live readers for the EPS sources that publish structured, regularly replaced files.
// Each reader is a pure function over text items or HTML so it can be tested against fixtures
// captured from the real documents; download and PDF extraction live apart from the parsing.
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';

const MAX_BYTES=12*1024*1024;
const BROWSER_HEADERS={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36','Accept-Language':'es-CO,es;q=0.9'};

export async function download(url,{type,fetcher=fetch,timeout=12000}={}){
 const response=await fetcher(url,{signal:AbortSignal.timeout(timeout),redirect:'follow',headers:{...BROWSER_HEADERS,Accept:type==='pdf'?'application/pdf':'text/html'}});
 if(!response.ok)throw Error(`HTTP ${response.status}`);
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('File too large');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error('File too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=Buffer.concat(chunks);
 if(type==='pdf'&&bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Not a PDF');
 return type==='pdf'?bytes:bytes.toString('utf8');
}

/** PDF bytes → pages of [text, x, y] with empty strings removed. */
export async function pdfPages(bytes){
 const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true,isEvalSupported:false,verbosity:0});
 const doc=await task.promise,pages=[];
 try{for(let n=1;n<=doc.numPages;n++){const content=await (await doc.getPage(n)).getTextContent();pages.push(content.items.filter(i=>i.str?.trim()).map(i=>[i.str.trim(),Math.round(i.transform[4]),Math.round(i.transform[5])]));}}
 finally{await task.destroy();}
 return pages;
}

// ---------- shared formatting ----------
const SMALL=new Set(['de','del','la','las','los','y','e','en','al','el','a']);
export function niceCase(text){
 if(!text||text!==text.toUpperCase())return text;
 return text.toLowerCase().split(/(\s+)/).map((w,i)=>/^\s+$/.test(w)||(i>0&&SMALL.has(w))?w:/^(s\.?a\.?s?\.?|i\.?p\.?s|e\.?s\.?e\.?)$/i.test(w)?w.toUpperCase():w.charAt(0).toUpperCase()+w.slice(1)).join('');
}
export function formatPhone(raw){
 const digits=String(raw).replace(/\D/g,'');
 if(/^(60\d|3\d\d)\d{7}$/.test(digits))return digits.slice(0,3)+' '+digits.slice(3,6)+' '+digits.slice(6);
 return String(raw).trim();
}
const addressKey=a=>(String(a).match(/\d+/g)||[]).join('-');

// ---------- Savia Salud: red prestadora materno perinatal (PDF table) ----------
const SAVIA_SERVICES={'Atención Inmediata':['Urgencias maternas','Atención inmediata'],'Consulta Externa':['Consulta materna','Consulta externa'],'Quirúrgicos':['Procedimientos quirúrgicos','Quirúrgicos'],'Terapéutica':['Ayudas diagnósticas','Apoyo diagnóstico']};
const SERVICE_ORDER=['Urgencias maternas','Consulta materna','Atención del parto','Procedimientos quirúrgicos','Ayudas diagnósticas'];
export function parseSaviaPages(pages,{city='Medellín',sourceId='savia-materno-2025'}={}){
 const rows=[];
 for(const items of pages){
  if(!items.some(i=>i[0]==='Municipio')||!items.some(i=>i[0]==='Razon Social'))continue;
  const headerY=Math.min(...items.filter(i=>['Municipio','Razon Social','Direccion'].includes(i[0])).map(i=>i[2]));
  const baselines=items.filter(i=>i[1]<140&&i[2]<headerY-2).map(i=>({city:i[0],y:i[2]})).sort((a,b)=>b.y-a.y);
  baselines.forEach((row,k)=>{
   if(row.city!==city)return;
   // Cells may wrap upwards, but never into the row above or the column titles.
   const top=Math.min(k>0?baselines[k-1].y-2:Infinity,headerY-2,row.y+45);
   // Multi-line cells stack their lines above the row's baseline.
   const cell=(lo,hi)=>items.filter(i=>i[1]>=lo&&i[1]<hi&&i[2]>=row.y-2&&i[2]<top).sort((a,b)=>b[2]-a[2]).map(i=>i[0]).join(' ').replace(/\s+-\s+/g,' - ').trim();
   rows.push({name:cell(140,320),address:cell(320,485),number:cell(555,635),note:cell(635,700),service:items.filter(i=>i[1]>=700&&i[1]<830&&Math.abs(i[2]-row.y)<3).map(i=>i[0]).join(' ')});
  });
 }
 const sites=new Map();
 for(const r of rows){
  const mapped=SAVIA_SERVICES[r.service];
  if(!mapped){if(r.service==='Internación')continue;throw Error('Unknown Savia service: '+r.service);}
  if(!r.name||!/\d/.test(r.address))throw Error('Unrecognized Savia row');
  const key=r.name+'|'+r.address,site=sites.get(key)||{eps:'savia',name:r.name,address:r.address,phones:[],whatsapp:[],services:new Map(),sourceId};
  site.services.set(mapped[0],mapped[1]);
  const phone=formatPhone(r.number)+(/^opci[oó]n/i.test(r.note)?' ('+r.note.toLowerCase().replace('opcion','opción')+')':'');
  (/whatsapp/i.test(r.note)?site.whatsapp:site.phones).includes(phone)||(/whatsapp/i.test(r.note)?site.whatsapp:site.phones).push(phone);
  sites.set(key,site);
 }
 return [...sites.values()].map(s=>{
  const services=SERVICE_ORDER.filter(x=>s.services.has(x));
  return {eps:s.eps,name:s.name,address:s.address,phone:[...s.phones,...s.whatsapp.map(p=>'WhatsApp '+p)].join(' · '),services,published:services.map(x=>s.services.get(x)).join(' · '),sourceId:s.sourceId};
 });
}

// ---------- Salud Total: red de servicios y urgencias (PDF table) ----------
export function parseSaludTotalParto(pages,{city='MEDELLÍN',sourceId='salud-total-parto-2025'}={}){
 const sites=[];let sawHeader=false;
 for(const items of pages){
  if(items.some(i=>i[0]==='MUNICIPIO')&&items.some(i=>i[0]==='SERVICIO'))sawHeader=true;
  for(const anchor of items.filter(i=>i[0]==='ATENCIÓN DEL PARTO'&&i[1]>=300&&i[1]<420)){
   const cell=(lo,hi)=>items.filter(i=>i[1]>=lo&&i[1]<hi&&Math.abs(i[2]-anchor[2])<2).map(i=>i[0]).join(' ').trim();
   if(cell(180,300)!==city)continue;
   const sede=cell(680,940)||cell(420,680),address=cell(940,1190);
   if(!sede||!/\d/.test(address))throw Error('Unrecognized Salud Total row');
   sites.push({eps:'salud-total',name:niceCase(sede),address,phone:cell(1190,1310).replace(/\bEXT\b/,'ext.'),services:['Atención del parto'],published:'Atención del parto · 24 horas',sourceId});
  }
 }
 if(!sawHeader)throw Error('Salud Total table header not found');
 return sites;
}

// ---------- Nueva EPS: red de control prenatal (HTML table) ----------
const decode=s=>s.replace(/<br\s*\/?>/gi,', ').replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s*,\s*,/g,',').replace(/\s+/g,' ').replace(/\s+,/g,',').replace(/^[\s,]+|[\s,]+$/g,'');
export function parseNuevaEpsPrenatal(html,{sourceId='nueva-eps-ssr'}={}){
 const start=html.search(/<h3[^>]*>\s*Red Control Prenatal/i);
 if(start<0)throw Error('Nueva EPS prenatal table not found');
 const end=html.indexOf('</table>',start);
 const rows=[...html.slice(start,end).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>[...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>decode(c[1])));
 const sites=rows.filter(c=>c.length>=4&&!/^ips$/i.test(c[0])).map(([name,,phone,address])=>{
  if(!name||!/\d/.test(address))throw Error('Unrecognized Nueva EPS row');
  return {eps:'nueva-eps',name,address:niceCase(address),phone:phone.split(/\s*-\s*/).map(formatPhone).join(' · '),services:['Consulta materna'],published:'Control prenatal · preconcepcional · anticoncepción',sourceId};
 });
 return sites;
}

/** Same EPS, same street numbers: one card with every service and source. */
export function mergeSites(sites){
 const out=[],byKey=new Map();
 for(const s of sites){
  const key=s.eps+'|'+addressKey(s.address);
  // Only the same place described by two different documents is merged; one document may list several programs in one building.
  const candidate=s.address&&addressKey(s.address).split('-').length>=3?byKey.get(key):null;
  const prev=candidate&&candidate.sourceId!==s.sourceId&&!candidate.extraSources.includes(s.sourceId)?candidate:null;
  if(!prev){const copy={...s,services:[...s.services],extraSources:[]};out.push(copy);if(s.address&&!candidate)byKey.set(key,copy);continue;}
  prev.services=SERVICE_ORDER.filter(x=>prev.services.includes(x)||s.services.includes(x));
  if(!prev.phone&&s.phone)prev.phone=s.phone;
  if(prev.name===prev.name.toUpperCase()&&s.name!==s.name.toUpperCase())prev.name=s.name;
  prev.published=[prev.published,s.published].filter(Boolean).join(' · ');
  if(s.sourceId!==prev.sourceId&&!prev.extraSources.includes(s.sourceId))prev.extraSources.push(s.sourceId);
 }
 return out;
}

export const LIVE_READERS={
 'savia-materno-2025':{type:'pdf',parse:async bytes=>parseSaviaPages(await pdfPages(bytes)),min:10},
 'salud-total-parto-2025':{type:'pdf',parse:async bytes=>parseSaludTotalParto(await pdfPages(bytes)),min:1},
 'nueva-eps-ssr':{type:'html',parse:async html=>parseNuevaEpsPrenatal(html),min:2}
};
