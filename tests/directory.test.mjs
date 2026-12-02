import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDirectory,SERVICES} from '../lib/directory.mjs';
import curated from '../lib/eps-medellin.json' with {type:'json'};
import snapshot from '../lib/sura-snapshot.json' with {type:'json'};
const directory=buildDirectory({suraSites:snapshot.sites,suraStatus:'saved',suraRetrievedAt:snapshot.retrievedAt});

test('lists the EPS that the Alcaldía de Medellín links for its maternal route',()=>{
 assert.deepEqual(curated.eps.map(e=>e.id).sort(),['coosalud','magisterio','nueva-eps','salud-total','sanitas','savia','sura']);
 assert.match(curated.index.url,/^https:\/\/www\.medellin\.gov\.co\//);
});
test('every site has a known EPS, a known source, valid services and a traceable URL',()=>{
 const sourceIds=new Set(directory.sources.map(s=>s.id));
 for(const s of directory.sites){
  assert.ok(curated.eps.some(e=>e.id===s.eps),s.id);
  assert.ok(sourceIds.has(s.sourceId),s.id);
  assert.ok(s.services.length&&s.services.every(x=>SERVICES.includes(x)),s.id);
  assert.match(s.url,/^https:\/\//,s.id);
  assert.ok(s.name&&s.published,s.id);
 }
});
test('site ids are unique and stable',()=>{const ids=directory.sites.map(s=>s.id);assert.equal(new Set(ids).size,ids.length);assert.equal(buildDirectory({suraSites:snapshot.sites,suraStatus:'saved',suraRetrievedAt:snapshot.retrievedAt}).sites.map(s=>s.id).join(),ids.join());});
test('record counts per EPS match the transcribed sources',()=>{
 const count=id=>directory.sites.filter(s=>s.eps===id).length;
 assert.equal(count('sura'),33);assert.equal(count('savia'),30);assert.equal(count('nueva-eps'),7);assert.equal(count('salud-total'),10);assert.equal(count('coosalud'),2);
 assert.equal(count('sanitas'),0);assert.equal(count('magisterio'),0);
});
test('EPS without published sites still expose an official channel',()=>{for(const e of curated.eps){assert.ok(e.channel&&/^https?:\/\//.test(e.channelUrl),e.id);}});
test('addresses are never invented: Coosalud source publishes none',()=>{assert.ok(directory.sites.filter(s=>s.eps==='coosalud').every(s=>s.address===''));});
test('every EPS with sites offers at least one maternal consultation or emergency site',()=>{
 for(const id of ['sura','savia','nueva-eps','salud-total']){assert.ok(directory.sites.some(s=>s.eps===id&&s.services.includes('Urgencias maternas')),id);}
});
