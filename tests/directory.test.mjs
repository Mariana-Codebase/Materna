import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {savedDirectory,refreshSources,buildDirectory,SERVICES} from '../lib/directory.mjs';
import {parseSaviaPages,parseSaludTotalParto,parseNuevaEpsPrenatal,mergeSites,formatPhone,niceCase} from '../lib/sources.mjs';
import curated from '../lib/eps-medellin.json' with {type:'json'};
const fixture=name=>readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8');
const directory=savedDirectory();

test('lists the EPS that the Alcaldía de Medellín links for its maternal route',()=>{
 assert.deepEqual(curated.eps.map(e=>e.id).sort(),['coosalud','magisterio','nueva-eps','salud-total','sanitas','savia','sura']);
});
test('every site has a known EPS and source, valid services and an https link',()=>{
 const ids=new Set(directory.sources.map(s=>s.id));
 for(const s of directory.sites){assert.ok(curated.eps.some(e=>e.id===s.eps),s.id);assert.ok(ids.has(s.sourceId),s.id);assert.ok(s.services.length&&s.services.every(x=>SERVICES.includes(x)),s.id);assert.match(s.url,/^https:\/\//,s.id);}
 assert.equal(new Set(directory.sites.map(s=>s.id)).size,directory.sites.length);
});
test('saved copy counts per EPS',()=>{
 const count=id=>directory.sites.filter(s=>s.eps===id).length;
 assert.deepEqual(['sura','savia','nueva-eps','salud-total','coosalud','sanitas','magisterio'].map(count),[33,30,7,10,2,0,0]);
});
test('addresses are never invented: Coosalud publishes none',()=>{assert.ok(directory.sites.filter(s=>s.eps==='coosalud').every(s=>s.address===''));});

test('Savia reader: real PDF rows, multi-line cells, other towns ignored',()=>{
 const sites=parseSaviaPages(JSON.parse(fixture('savia-materno-p16-22-23.json')));
 assert.ok(sites.every(s=>s.eps==='savia'));assert.ok(!sites.some(s=>/Marinilla|San Roque/.test(s.name)));
 const promedan=sites.find(s=>/Promedan/.test(s.name));
 assert.equal(promedan.name,'Promotora Medica y Odontologica de Antioquia - Promedan');
 assert.equal(promedan.address,'Calle 54 # 46 - 27 La Candelaria Torre Fundadores Piso 3 Consultorio 308');
 assert.deepEqual(promedan.services,['Procedimientos quirúrgicos','Ayudas diagnósticas']);assert.equal(promedan.phone,'604 322 1125 · WhatsApp 301 270 9884');
 const general=sites.find(s=>/Hospital General/.test(s.name));
 assert.equal(general.name,'E.S.E. Hospital General de Medellín Luz Castro de Gutiérrez');assert.equal(general.phone,'604 384 7333 (opción 1 o 3)');
 assert.ok(!sites.some(s=>/Razon Social|Direccion/.test(s.name+s.address)),'column titles leaked into a row');
 // Every parsed site matches the saved copy exactly.
 for(const s of sites){const saved=curated.sites.find(x=>x.sourceId==='savia-materno-2025'&&x.address===s.address&&x.name===s.name);assert.ok(saved,s.name);assert.deepEqual(s.services.filter(x=>saved.services.includes(x)),s.services);}
});
test('Salud Total reader: only Medellín delivery rows',()=>{
 const sites=parseSaludTotalParto(JSON.parse(fixture('salud-total-parto-p1.json')));
 assert.deepEqual(sites.map(s=>s.name),['Clinica del Prado Ciudad del Rio','Sociedad Medica Antioqueña S.A. Soma','Clinica Universitaria Bolivariana']);
 assert.deepEqual(sites,curated.sites.filter(s=>s.sourceId==='salud-total-parto-2025'));
});
test('Nueva EPS reader: prenatal table only, decoded HTML',()=>{
 const sites=parseNuevaEpsPrenatal(fixture('nueva-eps-ssr.html'));
 assert.equal(sites.length,6);assert.ok(!sites.some(s=>/Ips|CORREO/.test(s.name)));
 assert.equal(sites[1].address,'Calle 9csur No 50ff116 Local 103 Edificio 9c Sur, Cerca A La Estacion Aguacatala');
 assert.equal(sites[5].phone,'312 674 3249 · 3221170');
 assert.deepEqual(sites,curated.sites.filter(s=>s.sourceId==='nueva-eps-ssr'));
});
test('readers reject documents whose layout changed',()=>{
 assert.throws(()=>parseNuevaEpsPrenatal('<html><body>Página rediseñada</body></html>'));
 assert.throws(()=>parseSaludTotalParto([[['otra tabla',10,10]]]));
 assert.deepEqual(parseSaviaPages([[['Sin tabla',10,10]]]),[]);
});
test('merge joins one clinic described by two documents, never two programs of one document',()=>{
 const merged=directory.sites.filter(s=>s.eps==='salud-total'&&s.services.includes('Atención del parto'));
 assert.equal(merged.length,3);assert.ok(merged.every(s=>s.services.includes('Urgencias maternas')&&s.extraSources.length===1&&s.phone));
 assert.equal(mergeSites([{eps:'sura',name:'A',address:'Calle 45A # 79A-26',services:['Consulta materna'],sourceId:'x'},{eps:'sura',name:'B',address:'Calle 45A # 79A-26',services:['Consulta materna'],sourceId:'x'}]).length,2);
});
test('formatting helpers',()=>{assert.equal(formatPhone('6045117505'),'604 511 7505');assert.equal(formatPhone('3042380460'),'304 238 0460');assert.equal(formatPhone('4455900 EXT 864'),'4455900 EXT 864');assert.equal(niceCase('CLINICA DEL PRADO S.A.S'),'Clinica del Prado S.A.S');assert.equal(niceCase('Ya tiene mayúsculas'),'Ya tiene mayúsculas');});

const pdfResponse=()=>new Response(new Uint8Array([1,2,3]),{status:200});
test('a source that fails falls back to its saved copy and says so',async()=>{
 const results=await refreshSources({fetcher:async()=>{throw Error('offline');}});
 const d=buildDirectory(results);
 assert.ok(d.sources.filter(s=>curated.sources.find(x=>x.id===s.id)?.live||s.eps==='sura').every(s=>s.status==='saved'));
 assert.ok(d.sources.filter(s=>s.id==='coosalud-medellin').every(s=>s.status==='static'));
 assert.equal(d.sites.length,directory.sites.length);
});
test('a live source replaces its saved copy when it parses, and keeps the copy when it shrinks',async()=>{
 const {LIVE_READERS}=await import('../lib/sources.mjs');
 const original=LIVE_READERS['salud-total-parto-2025'].parse;
 try{
  LIVE_READERS['salud-total-parto-2025'].parse=async()=>curated.sites.filter(s=>s.sourceId==='salud-total-parto-2025').map(s=>({...s,phone:'604 000 0000'}));
  let d=buildDirectory(await refreshSources({fetcher:async()=>new Response(new TextEncoder().encode('%PDF-1.4'),{status:200})}));
  assert.equal(d.sources.find(s=>s.id==='salud-total-parto-2025').status,'live');
  assert.ok(d.sites.some(s=>s.eps==='salud-total'&&s.phone==='604 000 0000'));
  LIVE_READERS['salud-total-parto-2025'].parse=async()=>curated.sites.filter(s=>s.sourceId==='salud-total-parto-2025').slice(0,1);
  d=buildDirectory(await refreshSources({fetcher:async()=>new Response(new TextEncoder().encode('%PDF-1.4'),{status:200})}));
  assert.equal(d.sources.find(s=>s.id==='salud-total-parto-2025').status,'saved');
 }finally{LIVE_READERS['salud-total-parto-2025'].parse=original;}
});
test('Nueva EPS is reviewed by hand because its site blocks servers',()=>{const s=directory.sources.find(x=>x.id==='nueva-eps-ssr');assert.equal(s.status,'static');assert.match(s.note,/403/);});
