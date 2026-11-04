import {MATERNA_CONTEXT,CONTEXT_VERSION} from './agent-context.mjs';
const baseSources=[{id:'sura',name:'Directorio oficial EPS SURA',url:'https://epssura.com/dir-medico'}];
export const assistantStatus=()=>({configured:Boolean(process.env.OPENAI_API_KEY?.trim()),provider:'OpenAI',contextVersion:CONTEXT_VERSION});
const normalized=q=>q.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function localAnswer(question,directory){
 const q=normalized(question);
 if(/\b(diagnostico|medicamento|dosis|tratamiento|sintoma|sangrado|dolor|fiebre|respirar|vomito|convulsion|desmayo)\b/.test(q))return {answer:'Para esta consulta necesitas orientación profesional. Materna no evalúa síntomas ni indica diagnósticos, medicamentos o tratamientos. Si estás ante una emergencia, busca atención de urgencias sin esperar la respuesta del chat. Puedes consultar los canales oficiales de EPS SURA.',sources:baseSources,mode:'Orientación de alcance · respuesta local'};
 if(/sede|direccion|telefono|directorio|ips|hospital|clinica|urgencias/.test(q)){
  const words=q.split(/\W+/).filter(w=>w.length>3&&!['donde','esta','estan','cuales','tiene','sede','sedes','direccion','telefono','directorio','hospital','clinica','medellin','materna','sura','para','consulta','quiero','buscar'].includes(w));
  const candidates=q.includes('urgencias')?directory.sites.filter(s=>s.service==='Urgencias maternas'):directory.sites;
  const ranked=candidates.map(s=>({s,score:words.filter(w=>normalized(s.name+' '+s.address+' '+s.service).includes(w)).length})).sort((a,b)=>b.score-a.score);
  const matches=(words.length?ranked.filter(x=>x.score>0):ranked).slice(0,5).map(x=>x.s);
  return {answer:matches.length?matches.map(s=>`${s.name}: ${s.address}. ${s.phone?'Contacto: '+s.phone+'.':'El documento no publica teléfono.'} ${s.service}.`).join('\n\n')+'\n\nConfirma cobertura y disponibilidad con SURA. Esta lista no representa toda su red.':'No encontré esa sede en los directorios maternos disponibles para Medellín. Consulta el directorio oficial de SURA para otros servicios.',sources:matches.map(s=>({name:s.name,url:s.url})).concat(baseSources),mode:directory.status==='saved'?'Directorio oficial · copia guardada':'Directorio oficial · datos consultados en SURA'};
 }
 if(/agenda|cita/.test(q))return {answer:'En Agenda, selecciona un perfil y registra el nombre, fecha y sede de la cita. Puedes marcarla como realizada, cancelada o reprogramada. Guardarla en Materna no agenda ni confirma la cita en EPS SURA.',sources:baseSources,mode:'Guía local · IA sin configurar'};
 if(/vacuna/.test(q))return {answer:'Selecciona un perfil y abre Vacunas para guardar el nombre y la fecha de un antecedente. Materna no calcula vacunas faltantes ni recomienda dosis. Confirma el esquema con el personal de salud.',sources:baseSources,mode:'Guía local · IA sin configurar'};
 return {answer:'Puedo ayudarte a usar Mis perfiles, Agenda, Vacunas, Controles y Servicios. En Servicios puedes buscar sedes maternas por nombre o dirección. La conexión de IA aún no está configurada; esta respuesta es una guía local.',sources:baseSources,mode:'Guía local · IA sin configurar'};
}
function providerError(status,message){return Object.assign(new Error('AI provider unavailable'),{status,publicMessage:message});}
export async function answerQuestion(question,{directory,fetcher=fetch,key=process.env.OPENAI_API_KEY,model=process.env.OPENAI_MODEL||'gpt-4.1-mini'}={}){
 const local=localAnswer(question,directory);
 // Directory facts and explicit clinical requests use deterministic responses.
 if(!key?.trim()||!local.mode.startsWith('Guía local'))return local;
 const sources=[...baseSources,...directory.sources.map(s=>({id:s.id,name:s.name,url:s.url}))];
 let response;
 try{response=await fetcher('https://api.openai.com/v1/responses',{
  method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(20000),
  body:JSON.stringify({model,store:false,instructions:MATERNA_CONTEXT,max_output_tokens:700,
   input:[{role:'user',content:JSON.stringify({question,referenceData:{directoryStatus:directory.status,retrievedAt:directory.retrievedAt,sites:directory.sites,sources}})}],
   text:{format:{type:'json_schema',name:'materna_answer',strict:true,schema:{type:'object',properties:{answer:{type:'string'},sourceIds:{type:'array',items:{type:'string',enum:sources.map(s=>s.id)}}},required:['answer','sourceIds'],additionalProperties:false}}}
  })
 });}catch{throw providerError(503,'El asistente no pudo conectarse. Intenta de nuevo; el directorio sigue disponible en Servicios.');}
 if(!response.ok)throw providerError(response.status===429?429:503,response.status===429?'El proveedor alcanzó su límite de uso. Intenta más tarde.':'No se pudo conectar con la IA. El equipo debe revisar la clave y el acceso al modelo.');
 try{
  const data=await response.json();if(data.status&&data.status!=='completed')throw Error('Incomplete');
  const text=data.output?.flatMap(i=>i.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');
  const result=JSON.parse(text);
  if(typeof result.answer!=='string'||!result.answer.trim()||!Array.isArray(result.sourceIds))throw Error('Malformed');
  return {answer:result.answer.slice(0,1800),sources:sources.filter(s=>result.sourceIds.includes(s.id)).slice(0,5),mode:'IA · OpenAI · contexto Materna',contextVersion:CONTEXT_VERSION};
 }catch{throw providerError(503,'La IA no devolvió una respuesta completa. Intenta nuevamente.');}
}
