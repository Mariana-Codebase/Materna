import test from 'node:test';
import assert from 'node:assert/strict';
import {answerQuestion,localAnswer} from '../lib/assistant.mjs';
import snapshot from '../lib/sura-snapshot.json' with {type:'json'};
test('no key: honest local fallback',async()=>{const r=await answerQuestion('Hola',{directory:snapshot,key:''});assert.match(r.mode,/local/);assert.match(r.answer,/no está configurada/);});
test('directory uses exact published facts without calling model',async()=>{const r=await answerQuestion('Dirección de Los Molinos',{directory:snapshot,key:'test',fetcher:()=>{throw Error('Must not call');}});assert.match(r.answer,/82C/);assert.match(r.answer,/340 9090/);assert.ok(r.sources.every(s=>s.url.startsWith('https://')));});
test('explicit maternal emergency directory request lists only that service',()=>{const r=localAnswer('Sedes de urgencias maternas',snapshot);assert.match(r.answer,/Clínica del Prado/);assert.doesNotMatch(r.answer,/Molinos/);});
test('explicit symptoms receive professional referral without model call',()=>{const r=localAnswer('Tengo dolor, qué dosis tomo',snapshot);assert.match(r.answer,/orientación profesional/);assert.doesNotMatch(r.answer,/ibuprofeno/);});
test('provider receives instructions, minimal input and store=false; unknown citations removed',async()=>{
 let sent;
 const result=await answerQuestion('Explica los permisos de Materna',{directory:snapshot,key:'test',fetcher:async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');sent=JSON.parse(options.body);
  return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({answer:'Los permisos dependen del rol.',sourceIds:['sura','inventado']})}]}]})};
 }});
 assert.equal(sent.store,false);assert.match(sent.instructions,/no diagnostiques/i);assert.equal(sent.model,'gpt-4.1-mini');
 assert.deepEqual(Object.keys(JSON.parse(sent.input[0].content)),['question','referenceData']);assert.equal(result.sources.length,1);
});
test('provider errors do not expose secrets',async()=>{await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory:snapshot,key:'secret-test',fetcher:async()=>({ok:false,status:401})}),e=>e.status===503&&!e.publicMessage.includes('secret-test'));});
test('incomplete and malformed output rejected',async()=>{await assert.rejects(()=>answerQuestion('Cómo uso la app',{directory:snapshot,key:'test',fetcher:async()=>({ok:true,json:async()=>({status:'incomplete',output:[]})})}),e=>e.status===503);});
test('saved dataset is Medellín only, exact maternal categories, no invented emergency phones',()=>{
 assert.equal(snapshot.sites.length,33);assert.ok(snapshot.sites.every(s=>s.city==='Medellín'&&s.address&&s.url.startsWith('https://comunicaciones.segurossura.com.co/')));
 assert.equal(snapshot.sites.filter(s=>s.service==='Urgencias maternas').length,4);assert.ok(snapshot.sites.filter(s=>s.service==='Urgencias maternas').every(s=>!s.phone));
});
