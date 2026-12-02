import test from 'node:test';
import assert from 'node:assert/strict';
import {answerQuestion,localAnswer,detectEps} from '../lib/assistant.mjs';
import {savedDirectory} from '../lib/directory.mjs';
import {MATERNA_CONTEXT} from '../lib/agent-context.mjs';
import snapshot from '../lib/sura-snapshot.json' with {type:'json'};
const directory=savedDirectory();

test('no key: honest local fallback',async()=>{const r=await answerQuestion('Hola',{directory,key:''});assert.match(r.mode,/local/);assert.match(r.answer,/no está configurada/);});
test('directory uses exact published facts without calling model',async()=>{const r=await answerQuestion('Dirección de Los Molinos',{directory,key:'test',fetcher:()=>{throw Error('Must not call');}});assert.match(r.answer,/82C/);assert.match(r.answer,/340 9090/);assert.ok(r.sources.every(s=>s.url.startsWith('http')));});
test('explicit maternal emergency request for SURA lists only that service',()=>{const r=localAnswer('Sedes de urgencias maternas de Sura',directory);assert.match(r.answer,/Clínica del Prado/);assert.doesNotMatch(r.answer,/Molinos/);assert.doesNotMatch(r.answer,/Metrosalud/);});
test('question naming another EPS filters by that EPS',()=>{const r=localAnswer('¿Dónde hacen control prenatal en Savia Salud?',directory);assert.doesNotMatch(r.answer,/No encontré/);assert.match(r.answer,/Metrosalud \(Savia Salud EPS\)/);assert.doesNotMatch(r.answer,/EPS SURA/);assert.doesNotMatch(r.answer,/^No indicaste/);});
test('saved EPS preference scopes directory answers',()=>{const r=localAnswer('¿Dónde quedan las urgencias maternas de mi EPS?',directory,{preferredEps:'nueva-eps'});assert.match(r.answer,/Clínica El Prado \(Nueva EPS\)/);assert.doesNotMatch(r.answer,/SURA/);});
test('EPS without published sites returns its official channel, no invented sites',()=>{const r=localAnswer('Sedes maternas de Sanitas',directory);assert.match(r.answer,/320 255 0525/);assert.match(r.answer,/no tiene un listado/);});
test('without EPS the answer says results mix several EPS',()=>{const r=localAnswer('¿Dónde atienden partos?',directory);assert.match(r.answer,/No indicaste tu EPS/);});
test('agenda questions mentioning an EPS still get app guidance',()=>{const r=localAnswer('¿Cómo registro una cita de Sura?',directory);assert.match(r.answer,/En Agenda/);});
test('"¿Dónde registro una cita?" is app guidance, "¿Dónde hay urgencias?" is a place',()=>{assert.match(localAnswer('¿Dónde registro una cita?',directory).answer,/En Agenda/);assert.match(localAnswer('¿Dónde quedan las urgencias?',directory).answer,/No indicaste tu EPS/);});
test('an unknown clinic name says it was not found and lists the EPS sites',()=>{const a=localAnswer('¿Dónde queda la clínica Inexistente de Savia?',directory).answer;assert.match(a,/No encontré una sede con ese nombre de Savia Salud EPS/);assert.match(a,/Savia Salud EPS\)/);});
test('EPS detection does not confuse ordinary words',()=>{assert.equal(detectEps('quiero una nueva cita'),null);assert.equal(detectEps('soy de nueva eps'),'nueva-eps');assert.equal(detectEps('metrosalud de castilla'),'savia');});
test('alarm signs get an immediate urgent-care answer without calling the model',async()=>{
 for(const q of ['Estoy embarazada y tengo sangrado','Mi bebé no puede respirar bien','Siento que el bebé se mueve menos']){
  const r=await answerQuestion(q,{directory,key:'test',fetcher:()=>{throw Error('Must not call');}});
  assert.match(r.answer,/urgencias/);assert.match(r.answer,/123/);
 }
});
test('health orientation questions go to the model; without AI the local answer avoids doses',async()=>{
 let called=0;const fetcher=async()=>{called++;return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({answer:'Los riñones los atiende el nefrólogo.',sourceIds:[]})}]}}]})};};
 for(const q of ['¿Qué médico revisa los riñones?','Me duele el estómago, ¿a dónde voy?','¿Para qué sirve el acetaminofén?'])await answerQuestion(q,{directory,provider:'gemini',key:'g',fetcher});
 assert.equal(called,3);
 const local=localAnswer('Tengo dolor, qué dosis tomo',directory);
 assert.match(local.answer,/medicina general/);assert.match(local.answer,/ordenado por un médico/);assert.doesNotMatch(local.answer,/\bmg\b|cada \d/);
});
test('instructions allow naming specialists and explaining medicines, never doses',()=>{
 assert.match(MATERNA_CONTEXT,/nefrólogo/);assert.match(MATERNA_CONTEXT,/ordenado por un médico/);assert.match(MATERNA_CONTEXT,/No des dosis/);
});
test('provider receives instructions, minimal input and store=false; unknown citations removed',async()=>{
 let sent;
 const result=await answerQuestion('Explica los permisos de Materna',{directory,key:'test',fetcher:async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');sent=JSON.parse(options.body);
  return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({answer:'Los permisos dependen del rol.',sourceIds:['alcaldia','inventado']})}]}]})};
 }});
 assert.equal(sent.store,false);assert.match(sent.instructions,/no diagnostiques/i);assert.equal(sent.model,'gpt-4.1-mini');
 assert.deepEqual(Object.keys(JSON.parse(sent.input[0].content)),['question','referenceData']);assert.equal(result.sources.length,1);
});
test('provider errors do not expose secrets',async()=>{await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory,key:'secret-test',fetcher:async()=>({ok:false,status:401})}),e=>e.status===503&&!e.publicMessage.includes('secret-test'));});
test('incomplete and malformed output rejected',async()=>{await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory,key:'test',fetcher:async()=>({ok:true,json:async()=>({status:'incomplete',output:[]})})}),e=>e.status===503);});
test('saved SURA dataset is Medellín only, exact maternal categories, no invented emergency phones',()=>{
 assert.equal(snapshot.sites.length,33);assert.ok(snapshot.sites.every(s=>s.city==='Medellín'&&s.address&&s.url.startsWith('https://comunicaciones.segurossura.com.co/')));
 assert.equal(snapshot.sites.filter(s=>s.service==='Urgencias maternas').length,4);assert.ok(snapshot.sites.filter(s=>s.service==='Urgencias maternas').every(s=>!s.phone));
});
test('Gemini: generateContent with key header, system instruction and JSON schema; thoughts ignored',async()=>{
 let url,sent,headers;
 const result=await answerQuestion('Explica los permisos de Materna',{directory,provider:'gemini',key:'g-test',fetcher:async(u,options)=>{
  url=u;headers=options.headers;sent=JSON.parse(options.body);
  return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'pensando'},{text:JSON.stringify({answer:'Cada rol tiene permisos distintos.',sourceIds:['alcaldia','inventado']})}]}}]})};
 }});
 assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
 assert.equal(headers['x-goog-api-key'],'g-test');assert.ok(!JSON.stringify(sent).includes('g-test'));
 assert.match(sent.systemInstruction.parts[0].text,/no diagnostiques/i);
 assert.equal(sent.generationConfig.responseMimeType,'application/json');assert.ok(sent.generationConfig.responseJsonSchema.properties.answer);
 assert.deepEqual(Object.keys(JSON.parse(sent.contents[0].parts[0].text)),['question','referenceData']);
 assert.equal(result.answer,'Cada rol tiene permisos distintos.');assert.equal(result.sources.length,1);assert.match(result.mode,/Gemini/);
});
test('Gemini: truncated output and rate limits are reported without leaking the key',async()=>{
 await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory,provider:'gemini',key:'g-secret',fetcher:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{"answer":"inc'}]}}]})})}),e=>e.status===503);
 await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory,provider:'gemini',key:'g-secret',fetcher:async()=>({ok:false,status:429})}),e=>e.status===429&&!e.publicMessage.includes('g-secret'));
});
