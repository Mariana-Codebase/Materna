// Reads every live EPS source and compares it with the saved copy.
// Exit code 1 means a source could not be read or its content changed, so lib/eps-medellin.json
// (or lib/sura-snapshot.json) should be reviewed. Usage: npm run check-sources
import {refreshSources} from '../lib/directory.mjs';
import curated from '../lib/eps-medellin.json' with {type:'json'};
import snapshot from '../lib/sura-snapshot.json' with {type:'json'};

const key=s=>[s.name,s.address,s.phone,(s.services||[s.service]).join(',')].join(' | ');
const savedFor=id=>id.startsWith('sura-')?snapshot.sites.filter(s=>'sura-'+(s.service==='Urgencias maternas'?'urgencias':'maternas')===id).map(s=>key({...s,services:[s.service]})):curated.sites.filter(s=>s.sourceId===id).map(key);

const results=await refreshSources();
let problems=0;
for(const r of results){
 if(r.status==='static'){console.log(`·  ${r.id}: copia revisada a mano${curated.sources.find(s=>s.id===r.id)?.note?' ('+curated.sources.find(s=>s.id===r.id).note+')':''}`);continue;}
 if(r.status==='saved'){problems++;console.log(`✗  ${r.id}: no se pudo leer (${r.error})`);continue;}
 if(r.id.startsWith('sura-')){console.log(`✓  ${r.id}: ${r.sites.length} sedes`);continue;}
 const live=new Set(r.sites.map(key)),saved=new Set(savedFor(r.id));
 const added=[...live].filter(x=>!saved.has(x)),removed=[...saved].filter(x=>!live.has(x));
 if(!added.length&&!removed.length){console.log(`✓  ${r.id}: ${r.sites.length} sedes, igual a la copia guardada`);continue;}
 problems++;console.log(`!  ${r.id}: cambió respecto a la copia guardada`);
 added.forEach(x=>console.log('   + '+x));removed.forEach(x=>console.log('   - '+x));
}
process.exit(problems?1:0);
