import {MATERNA_CONTEXT,CONTEXT_VERSION} from './agent-context.mjs';
const baseSources=[{id:'alcaldia',name:'Alcaldía de Medellín · Ruta Materno Perinatal por EPS',url:'https://www.medellin.gov.co/es/secretaria-de-salud/subsecretaria-de-salud-publica/salud-sexual-y-reproductiva/servicios-de-salud-sexual-y-reproductiva/'}];
// Gemini is used when GEMINI_API_KEY exists; OpenAI stays as an alternative.
const envProvider=()=>process.env.GEMINI_API_KEY?.trim()?'gemini':process.env.OPENAI_API_KEY?.trim()?'openai':null;
const PROVIDER_NAMES={gemini:'Gemini',openai:'OpenAI'};
export const assistantStatus=()=>{const p=envProvider();return {configured:Boolean(p),provider:p?PROVIDER_NAMES[p]:null,contextVersion:CONTEXT_VERSION};};
const normalized=q=>q.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
// Words that identify each EPS inside a question.
const EPS_WORDS={sura:['sura'],savia:['savia','metrosalud'],'nueva-eps':['nueva eps','nuevaeps'],'salud-total':['salud total','saludtotal'],sanitas:['sanitas'],coosalud:['coosalud'],magisterio:['magisterio','sumimedical','sumi medical','red vital']};
const STOP=new Set(['donde','esta','estan','cuales','cual','tiene','tienen','sede','sedes','direccion','telefono','directorio','hospital','clinica','medellin','materna','maternas','para','consulta','quiero','buscar','queda','quedan','atiende','atienden','urgencias','parto','partos','prenatal','control','eps','salud','total','nueva','mi','tengo','afiliada','afiliado','soy','ips']);
const SERVICE_WORDS=[['Urgencias maternas',/urgencia/],['Atención del parto',/parto|dar a luz/],['Ayudas diagnósticas',/ecografia|laboratorio|diagnostic|imagen/],['Consulta materna',/control prenatal|prenatal|consulta materna/]];
export function detectEps(q){return Object.entries(EPS_WORDS).find(([,words])=>words.some(w=>new RegExp('\\b'+w+'\\b').test(q)))?.[0]||null;}
function sourceFor(directory,site){return directory.sources.find(s=>s.id===site.sourceId)||{name:site.epsName,url:site.url};}
export function localAnswer(question,directory,{preferredEps=null}={}){
 const q=normalized(question);
 // Alarm signs get an immediate, fixed answer: the chat must never delay urgent care.
 if(/\b(sangrado|sangrando|sangro|convulsion\w*|desmay\w*|inconsciente|no (puedo|puede) respirar|dificultad para respirar|ahog\w*|no se mueve|se mueve menos|perdida de liquido|rompi fuente|rompio fuente)\b/.test(q))return {answer:'Lo que describes puede ser una urgencia. Ve de inmediato al servicio de urgencias más cercano o llama a la línea 123; no esperes la respuesta del chat. En Servicios puedes ver las sedes de urgencias maternas de tu EPS.',sources:baseSources,mode:'Señal de alarma · respuesta local'};
 // Health orientation (which specialist, where to go for a symptom, what a medicine is for) goes to the model.
 const healthIntent=/\b(duele\w*|dolor\w*|fiebre|vomit\w*|diarrea|tos|sintoma\w*|medicament\w*|medicina|pastilla\w*|jarabe|antibiotic\w*|dosis|tratamiento\w*|diagnostic\w*|especialista\w*|especialidad\w*|medico\w*|doctor\w*|enfermedad\w*|sirve)\b/.test(q)&&!/sede|direccion|telefono|directorio|\bips\b|hospital|clinica|urgencias/.test(q);
 if(healthIntent)return {answer:'Para un síntoma que no es urgente, pide una cita de medicina general en tu EPS (o de pediatría si es una niña o un niño; en el embarazo, con tu médico del control prenatal). Allí te revisan y, si hace falta, te remiten al especialista. No te automediques: todo medicamento debe ser ordenado por un médico. Si aparecen señales de alarma, como sangrado, dificultad para respirar, convulsiones o desmayo, ve a urgencias o llama a la línea 123.',sources:baseSources,mode:'Guía local · orientación en salud'};
 const askedEps=detectEps(q);
 const placeWords=/sede|direccion|telefono|directorio|\bips\b|hospital|clinica|urgencias|parto|prenatal|ecografia|red de/.test(q),appIntent=/agenda|cita|vacuna|perfil|registr/.test(q);
 // "¿Dónde registro una cita?" is about the app; "¿Dónde hay urgencias?" is about places.
 if(placeWords||(!appIntent&&(askedEps||/donde/.test(q)))){
  const epsId=askedEps||preferredEps;
  const eps=directory.eps.find(e=>e.id===epsId);
  const service=SERVICE_WORDS.find(([,re])=>re.test(q))?.[0];
  const epsTokens=epsId?EPS_WORDS[epsId].flatMap(w=>w.split(' ')):[];
  const words=q.split(/\W+/).filter(w=>w.length>3&&!STOP.has(w)&&!epsTokens.includes(w));
  let candidates=directory.sites.filter(s=>(!epsId||s.eps===epsId)&&(!service||s.services.map(normalized).includes(normalized(service))));
  const ranked=candidates.map(s=>({s,score:words.filter(w=>normalized(s.name+' '+s.address+' '+s.services.join(' ')).includes(w)).length})).sort((a,b)=>b.score-a.score);
  // Leftover words ("hacen", "cerca") may name no site; when the EPS or the service already narrowed the list, show that list.
  const named=ranked.filter(x=>x.score>0);
  const fallback=words.length>0&&!named.length&&Boolean(epsId||service);
  const matches=(words.length&&!fallback?named:ranked).slice(0,5).map(x=>x.s);
  // A capitalised leftover word ("Inexistente") was meant as a place name: say it was not found before listing.
  const askedName=fallback&&question.split(/\s+/).slice(1).some(w=>/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{3,}/.test(w)&&words.includes(normalized(w).replace(/\W/g,''))&&!detectEps(normalized(w)));
  const scope=eps?` de ${eps.name}`:'';
  const mode=directory.status==='saved'?'Directorio de EPS de Medellín · SURA desde copia guardada':'Directorio de EPS de Medellín';
  if(eps&&!directory.sites.some(s=>s.eps===eps.id))return {answer:`Materna no tiene un listado de sedes maternas${scope}. Su canal publicado es: ${eps.channel}. ${eps.note}`,sources:[{name:eps.name,url:eps.channelUrl},...baseSources],mode};
  if(!matches.length)return {answer:`No encontré esa sede en el directorio materno${scope} para Medellín. Revisa Servicios o consulta el canal de tu EPS${eps?': '+eps.channel:''}.`,sources:eps?[{name:eps.name,url:eps.channelUrl},...baseSources]:baseSources,mode};
  const lines=matches.map(s=>`${s.name} (${s.epsName}): ${s.address||'la fuente no publica dirección'}. ${s.phone?'Contacto: '+s.phone+'.':'El documento no publica teléfono.'} ${s.services.join(', ')}.`);
  const intro=(askedName?`No encontré una sede con ese nombre${scope}. Estas son algunas de sus sedes${service?' de '+service.toLowerCase():''}. `:'')+(epsId?'':'No indicaste tu EPS, así que muestro resultados de varias. ');
  const seen=new Set(),sources=[];
  for(const s of matches){const src=sourceFor(directory,s);if(!seen.has(src.url)){seen.add(src.url);sources.push({name:src.name,url:src.url});}}
  return {answer:intro+lines.join('\n\n')+'\n\nCada EPS asigna una IPS primaria a sus afiliadas. Confirma con tu EPS que la sede te corresponde y su disponibilidad.',sources:sources.concat(baseSources),mode};
 }
 if(/agenda|cita/.test(q))return {answer:'En Agenda, selecciona un perfil y registra el nombre, fecha y sede de la cita. Puedes marcarla como realizada, cancelada o reprogramada. Guardarla en Materna no agenda ni confirma la cita con tu EPS.',sources:baseSources,mode:'Guía local · IA sin configurar'};
 if(/vacuna/.test(q))return {answer:'Selecciona un perfil y abre Vacunas para guardar el nombre y la fecha de un antecedente. Materna no calcula vacunas faltantes ni recomienda dosis. Confirma el esquema con el personal de salud.',sources:baseSources,mode:'Guía local · IA sin configurar'};
 return {answer:'Puedo ayudarte a usar Mis perfiles, Agenda, Vacunas, Controles y Servicios. En Servicios puedes buscar sedes maternas de las EPS de Medellín por EPS, servicio, nombre o dirección. La conexión de IA aún no está configurada; esta respuesta es una guía local.',sources:baseSources,mode:'Guía local · IA sin configurar'};
}
function providerError(status,message){return Object.assign(new Error('AI provider unavailable'),{status,publicMessage:message});}
// Compact reference data: the model needs facts, not ids or long notes.
const compactSites=directory=>directory.sites.map(s=>({eps:s.epsName,name:s.name,address:s.address,phone:s.phone,services:s.services,sourceId:s.sourceId}));
const answerSchema=sources=>({type:'object',properties:{answer:{type:'string'},sourceIds:{type:'array',items:{type:'string',enum:sources.map(s=>s.id)}}},required:['answer','sourceIds'],additionalProperties:false});
async function callOpenAI({key,model,payload,sources,fetcher}){
 const response=await fetcher('https://api.openai.com/v1/responses',{
  method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),
  body:JSON.stringify({model,store:false,instructions:MATERNA_CONTEXT,max_output_tokens:700,input:[{role:'user',content:payload}],
   text:{format:{type:'json_schema',name:'materna_answer',strict:true,schema:answerSchema(sources)}}})
 });
 return {response,read:data=>{if(data.status&&data.status!=='completed')throw Error('Incomplete');return data.output?.flatMap(i=>i.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');}};
}
async function callGemini({key,model,payload,sources,fetcher}){
 const response=await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
  method:'POST',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},signal:AbortSignal.timeout(25000),
  body:JSON.stringify({systemInstruction:{parts:[{text:MATERNA_CONTEXT}]},contents:[{role:'user',parts:[{text:payload}]}],
   generationConfig:{maxOutputTokens:2048,responseMimeType:'application/json',responseJsonSchema:answerSchema(sources)}})
 });
 return {response,read:data=>{const c=data.candidates?.[0];if(!c||(c.finishReason&&c.finishReason!=='STOP'))throw Error('Incomplete');return (c.content?.parts||[]).filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('');}};
}
export async function answerQuestion(question,{directory,preferredEps=null,fetcher=fetch,provider=envProvider()||'openai',key=provider==='gemini'?process.env.GEMINI_API_KEY:process.env.OPENAI_API_KEY,model=provider==='gemini'?(process.env.GEMINI_MODEL||'gemini-3.5-flash-lite'):(process.env.OPENAI_MODEL||'gpt-4.1-mini')}={}){
 const local=localAnswer(question,directory,{preferredEps});
 // Directory facts and explicit clinical requests use deterministic responses.
 if(!key?.trim()||!local.mode.startsWith('Guía local'))return local;
 const sources=[...baseSources,...directory.sources.map(s=>({id:s.id,name:s.name,url:s.url}))];
 const payload=JSON.stringify({question,referenceData:{directoryReviewedAt:directory.reviewedAt,eps:directory.eps.map(e=>({id:e.id,name:e.name,channel:e.channel,note:e.note})),sites:compactSites(directory),sources}});
 let call;
 try{call=await (provider==='gemini'?callGemini:callOpenAI)({key:key.trim(),model,payload,sources,fetcher});}
 catch{throw providerError(503,'El asistente no pudo conectarse. Intenta de nuevo; el directorio sigue disponible en Servicios.');}
 const {response,read}=call;
 if(!response.ok){let detail='';try{detail=(await response.text()).slice(0,400);}catch{}console.error('AI provider error',provider,model,response.status,detail.replaceAll(key.trim(),'[key]'));}
 if(!response.ok)throw providerError(response.status===429?429:503,response.status===429?'El proveedor alcanzó su límite de uso. Intenta más tarde.':'No se pudo conectar con la IA. El equipo debe revisar la clave y el acceso al modelo.');
 try{
  const result=JSON.parse(read(await response.json()));
  if(typeof result.answer!=='string'||!result.answer.trim()||!Array.isArray(result.sourceIds))throw Error('Malformed');
  return {answer:result.answer.slice(0,1800),sources:sources.filter(s=>result.sourceIds.includes(s.id)).slice(0,5),mode:`IA · ${PROVIDER_NAMES[provider]} · contexto Materna`,contextVersion:CONTEXT_VERSION};
 }catch{throw providerError(503,'La IA no devolvió una respuesta completa. Intenta nuevamente.');}
}

