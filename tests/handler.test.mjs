import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtempSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

// The handler opens file:./data/demo.db relative to cwd, so run it in a throwaway folder.
const dir=mkdtempSync(path.join(tmpdir(),'materna-'));mkdirSync(path.join(dir,'data'));process.chdir(dir);
delete process.env.TURSO_DATABASE_URL;delete process.env.VERCEL;
const {default:handler}=await import('../lib/handler.mjs');
const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/api/`;
let cookie='';
async function call(route,method='GET',body){
 const r=await fetch(base+route,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
 const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
 return {status:r.status,data:await r.json()};
}
test.after(()=>server.close());

test('public EPS list is available before login',async()=>{const r=await call('eps');assert.equal(r.status,200);assert.ok(r.data.some(e=>e.id==='savia'));});
test('register with EPS, create profile and save an appointment',async()=>{
 const reg=await call('register','POST',{name:'Prueba',role:'gestante',eps:'savia',email:'prueba@materna.demo',password:'clave1234',consent:true});
 assert.equal(reg.status,201);assert.equal(reg.data.eps,'savia');
 const m=await call('members','POST',{name:'Gestación ficticia',type:'gestante',birth:'1995-05-05'});assert.equal(m.status,201);
 const rec=await call('records','POST',{member_id:m.data.id,kind:'cita',label:'Control prenatal',date:'2026-12-02',detail:'Metrosalud · Calle 28 # 77 - 124',status:'programada'});
 assert.equal(rec.status,201,JSON.stringify(rec.data));
 const list=await call('records?member='+m.data.id);assert.equal(list.data.length,1);assert.equal(list.data[0].detail,'Metrosalud · Calle 28 # 77 - 124');
});
test('EPS preference can be changed, cleared and is validated',async()=>{
 assert.equal((await call('me/eps','PUT',{eps:'nueva-eps'})).data.eps,'nueva-eps');
 assert.equal((await call('me')).data.eps,'nueva-eps');
 assert.equal((await call('me/eps','PUT',{eps:'inventada'})).status,400);
 assert.equal((await call('me/eps','PUT',{eps:null})).data.eps,null);
});
test('staff roles cannot set an EPS preference',async()=>{
 cookie='';await call('login','POST',{email:'admin@materna.demo',password:'admin123'});
 assert.equal((await call('me/eps','PUT',{eps:'sura'})).status,403);
});
test('demo accounts get example EPS and updated seed copy',async()=>{
 cookie='';const l=await call('login','POST',{email:'luna@materna.demo',password:'admin123'});assert.equal(l.data.eps,'sura');
 const contents=await call('contents');assert.doesNotMatch(contents.data[0].body,/SURA/);
});
