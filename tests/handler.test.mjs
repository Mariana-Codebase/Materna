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
test('unknown routes and bad JSON get JSON errors, not crashes',async()=>{assert.equal((await call('nada')).status,404);const r=await fetch(base+'login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{mal'});assert.equal(r.status,400);assert.ok((await r.json()).error);});
test('invalid calendar dates are rejected',async()=>{cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});const r=await call('records','POST',{member_id:3101,kind:'cita',label:'X',date:'2026-02-30',detail:'',status:'programada'});assert.equal(r.status,400);});
test('demo accounts get example EPS and updated seed copy',async()=>{
 cookie='';const l=await call('login','POST',{email:'luna@materna.demo',password:'admin123'});assert.equal(l.data.eps,'sura');
 const contents=await call('contents');assert.doesNotMatch(contents.data[0].body,/SURA/);
});
test('content workflow: admin drafts, reviewer approves, admin publishes, families see it',async()=>{
 const as=async email=>{cookie='';await call('login','POST',{email,password:'admin123'});};
 await as('admin@materna.demo');
 const id=(await call('contents','POST',{title:'Signos de alarma',body:'Texto de prueba.',source:'https://www.minsalud.gov.co/'})).data.id;
 assert.equal((await call('contents/'+id,'PUT',{action:'publicar'})).status,403);
 assert.equal((await call('contents/'+id,'PUT',{action:'enviar'})).status,200);
 await as('revisor@materna.demo');
 assert.equal((await call('contents/'+id,'PUT',{action:'devolver',feedback:''})).status,400);
 assert.equal((await call('contents/'+id,'PUT',{action:'aprobar'})).status,200);
 await as('admin@materna.demo');
 assert.equal((await call('contents/'+id,'PUT',{action:'publicar'})).status,200);
 await as('elena@materna.demo');
 assert.ok((await call('contents')).data.some(x=>x.id===id));
 assert.equal((await call('contents','POST',{title:'x',body:'x',source:'https://a.co'})).status,403);
});
test('demo data stays current: Luna has an upcoming appointment and examples in other modules',async()=>{
 cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});
 const recs=(await call('records?member=3101')).data,today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date());
 assert.ok(recs.some(r=>r.kind==='cita'&&r.date>=today&&r.status==='programada'));
 assert.ok(['embarazo','vacuna'].every(k=>recs.some(r=>r.kind===k)));
});
test('records and profiles can be deleted only by their owner',async()=>{
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 assert.equal((await call('records/3101','DELETE')).status,403);
 assert.equal((await call('members/3101','DELETE')).status,403);
 cookie='';await call('login','POST',{email:'prueba@materna.demo',password:'clave1234'});
 const m=await call('members','POST',{name:'Borrar',type:'infantil',birth:'2022-01-01'});
 const r=await call('records','POST',{member_id:m.data.id,kind:'vacuna',label:'X',date:'2025-01-01',detail:'',status:'realizada'});
 assert.equal((await call('records/'+r.data.id,'DELETE')).status,200);
 await call('records','POST',{member_id:m.data.id,kind:'control',label:'Y',date:'2025-01-01',detail:'',status:'realizada'});
 assert.equal((await call('members/'+m.data.id,'DELETE')).status,200);
 assert.equal((await call('records?member='+m.data.id)).status,403);
});
test('active sessions are renewed',async()=>{
 cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});
 const before=cookie;
 const {db}=await import('../lib/storage.mjs');
 await db.prepare('UPDATE sessions SET expires=? WHERE token=?').run(Date.now()+60*1000,before.split('=')[1]);
 const r=await fetch(base+'me',{headers:{Cookie:before}});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie')||'',/Max-Age=900/);
 const row=await db.prepare('SELECT expires FROM sessions WHERE token=?').get(before.split('=')[1]);assert.ok(Number(row.expires)>Date.now()+14*60*1000);
});
test('account: change name and password; wrong current password is rejected',async()=>{
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 assert.equal((await call('me','PUT',{name:'Elena Gómez'})).data.name,'Elena Gómez');
 assert.equal((await call('me')).data.name,'Elena Gómez');
 assert.equal((await call('me','PUT',{name:'  '})).status,400);
 assert.equal((await call('me/password','PUT',{current:'mala',next:'nueva1234'})).status,400);
 assert.equal((await call('me/password','PUT',{current:'admin123',next:'corta'})).status,400);
 assert.equal((await call('me/password','PUT',{current:'admin123',next:'nueva1234'})).status,200);
 cookie='';assert.equal((await call('login','POST',{email:'elena@materna.demo',password:'admin123'})).status,401);
 assert.equal((await call('login','POST',{email:'elena@materna.demo',password:'nueva1234'})).status,200);
 await call('me/password','PUT',{current:'nueva1234',next:'admin123'});
});
test('demo data has no "de ejemplo" or "ficticio" labels',async()=>{
 for(const email of ['luna@materna.demo','elena@materna.demo']){
  cookie='';await call('login','POST',{email,password:'admin123'});
  const members=(await call('members')).data;
  const records=(await Promise.all(members.map(m=>call('records?member='+m.id)))).flatMap(r=>r.data);
  const text=JSON.stringify([members,records,(await call('contents')).data]);
  assert.doesNotMatch(text,/de ejemplo|ficticio|demostración/i);
 }
});
test('demo accounts include child profiles with records',async()=>{
 cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});
 const luna=(await call('members')).data;assert.ok(luna.some(m=>m.type==='gestante')&&luna.some(m=>m.name==='Tomás'&&m.type==='infantil'));
 const tomas=luna.find(m=>m.name==='Tomás'),recs=(await call('records?member='+tomas.id)).data;
 assert.ok(recs.length>=10);assert.ok(recs.some(r=>r.kind==='vacuna'&&r.label==='Vacunas del recién nacido'&&r.date===tomas.birth));
 const files=(await call('attachments?member='+tomas.id)).data;assert.ok(files.some(f=>f.kind==='carnet'));assert.ok(files.some(f=>f.recordId&&f.mime==='application/pdf'));
 const pregnancy=(await call('records?member='+luna.find(m=>m.type==='gestante').id)).data;
 assert.ok(pregnancy.some(r=>r.status==='realizada')&&pregnancy.some(r=>r.status==='programada'));
 assert.ok(!pregnancy.some(r=>r.kind==='cita'&&new Date(r.date+'T12:00:00Z').getUTCDay()===0),'no appointments on Sundays');
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 assert.deepEqual((await call('members')).data.map(m=>m.name).sort(),['Leo','Mía','Sara']);
});
test('registration explains exactly what is wrong',async()=>{
 const base={name:'Ana',role:'gestante',email:'ana2@correo.co',password:'clave1234',consent:true};
 const err=async patch=>(await call('register','POST',{...base,...patch})).data.error;
 cookie='';
 assert.match(await err({name:''}),/nombre/);
 assert.match(await err({email:'ana@correo'}),/correo válido/);
 assert.match(await err({password:'solamenteletras'}),/letras y números/);
 assert.match(await err({consent:false}),/autorización/);
 assert.match(await err({role:'admin'}),/gestante o madre/);
});
test('care articles are published with an official https source',async()=>{
 const {CARE_ARTICLES}=await import('../lib/articles.mjs');
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 const published=(await call('contents')).data;
 for(const a of CARE_ARTICLES){const c=published.find(x=>x.title===a.title);assert.ok(c,a.title);assert.match(c.source,/^https:\/\//);assert.ok(c.body.length<=2000);}
});
test('pregnancy weeks: Luna starts counted, values are validated and only gestante profiles accept them',async()=>{
 cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});
 const list=(await call('members')).data,g=list.find(m=>m.type==='gestante'),child=list.find(m=>m.type==='infantil');
 assert.match(g.gestationStart,/^\d{4}-\d{2}-\d{2}$/);
 const days=Math.round((Date.parse(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date()))-Date.parse(g.gestationStart))/86400000);
 assert.equal(days,24*7+3);
 const r=await call(`members/${g.id}/gestation`,'PUT',{weeks:10,days:2});assert.equal(r.status,200);
 assert.equal((await call('members')).data.find(m=>m.id===g.id).gestationStart,r.data.gestationStart);
 for(const bad of [{weeks:0,days:0},{weeks:43,days:0},{weeks:12,days:7},{weeks:'doce'}])assert.equal((await call(`members/${g.id}/gestation`,'PUT',bad)).status,400);
 assert.equal((await call(`members/${child.id}/gestation`,'PUT',{weeks:10,days:0})).status,400);
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 assert.equal((await call(`members/${g.id}/gestation`,'PUT',{weeks:10,days:0})).status,403);
});
test('appointment times: invalid time rejected, clashes across the account return 409 unless confirmed, list shows the clash',async()=>{
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 const kids=(await call('members')).data,[a,b]=kids;
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date(Date.now()+40*86400000));
 assert.equal((await call('records','POST',{member_id:a.id,kind:'cita',label:'Pediatría',date:day,time:'25:00',status:'programada'})).status,400);
 const first=await call('records','POST',{member_id:a.id,kind:'cita',label:'Pediatría',date:day,time:'09:00',status:'programada'});assert.equal(first.status,201);
 const clash=await call('records','POST',{member_id:b.id,kind:'cita',label:'Odontología',date:day,time:'09:30',status:'programada'});
 assert.equal(clash.status,409);assert.equal(clash.data.conflicts[0].label,'Pediatría');assert.equal(clash.data.conflicts[0].member,a.name);
 assert.equal((await call('records','POST',{member_id:b.id,kind:'cita',label:'Odontología',date:day,time:'10:00',status:'programada'})).status,201);
 const forced=await call('records','POST',{member_id:b.id,kind:'cita',label:'Laboratorio',date:day,time:'09:15',status:'programada',allowConflict:true});assert.equal(forced.status,201);
 const listB=(await call('records?member='+b.id)).data,lab=listB.find(r=>r.id===forced.data.id);
 assert.equal(lab.time,'09:15');assert.ok(lab.conflicts.some(c=>c.label==='Pediatría'));
 assert.equal((await call('records/'+first.data.id,'PUT',{date:day,time:'09:45',status:'reprogramada'})).status,409);
 assert.equal((await call('records/'+first.data.id,'PUT',{date:day,time:'13:00',status:'reprogramada'})).status,200);
 assert.equal((await call('records/'+forced.data.id,'PUT',{date:day,status:'cancelada'})).status,200);
});
test('appointments older than one year are rejected; older vaccine history is still accepted',async()=>{
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 const kid=(await call('members')).data[0],old=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date(Date.now()-400*86400000));
 const r=await call('records','POST',{member_id:kid.id,kind:'cita',label:'Pediatría',date:old,status:'realizada'});
 assert.equal(r.status,400);assert.match(r.data.error,/un año/);
 assert.equal((await call('records','POST',{member_id:kid.id,kind:'vacuna',label:'BCG',date:old,status:'realizada'})).status,201);
});
test('attachments: owner uploads, lists and downloads; fake types, other accounts and limits are rejected; deleting the record removes its files',async()=>{
 cookie='';await call('login','POST',{email:'elena@materna.demo',password:'admin123'});
 const kid=(await call('members')).data[0];
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date(Date.now()+60*86400000));
 const rec=(await call('records','POST',{member_id:kid.id,kind:'cita',label:'Pediatría',date:day,status:'programada'})).data.id;
 const pdf=Buffer.concat([Buffer.from('%PDF-1.4\n'),Buffer.alloc(700*1024,65)]);
 const up=await call('attachments','POST',{member_id:kid.id,record_id:rec,kind:'record',name:'orden.pdf',mime:'application/pdf',data:pdf.toString('base64')});
 assert.equal(up.status,201);assert.equal(up.data.size,pdf.length);
 const png=Buffer.from('89504e470d0a1a0a0000000d49484452','hex');
 assert.equal((await call('attachments','POST',{member_id:kid.id,kind:'carnet',name:'carne.png',mime:'image/png',data:png.toString('base64')})).status,201);
 assert.equal((await call('attachments','POST',{member_id:kid.id,kind:'carnet',name:'x.pdf',mime:'application/pdf',data:Buffer.from('<html>').toString('base64')})).status,400);
 assert.equal((await call('attachments','POST',{member_id:kid.id,kind:'carnet',name:'x.svg',mime:'image/svg+xml',data:Buffer.from('<svg/>').toString('base64')})).status,400);
 const list=(await call('attachments?member='+kid.id)).data;
 assert.deepEqual(list.filter(a=>['orden.pdf','carne.png'].includes(a.name)).map(a=>[a.kind,a.name,a.recordId]),[['record','orden.pdf',rec],['carnet','carne.png',null]]);
 const got=await fetch(base+'attachments/'+up.data.id,{headers:{cookie}});
 assert.equal(got.headers.get('content-type'),'application/pdf');assert.ok(Buffer.from(await got.arrayBuffer()).equals(pdf));
 for(let i=0;i<4;i++)await call('attachments','POST',{member_id:kid.id,record_id:rec,kind:'record',name:'f'+i+'.png',mime:'image/png',data:png.toString('base64')});
 assert.equal((await call('attachments','POST',{member_id:kid.id,record_id:rec,kind:'record',name:'extra.png',mime:'image/png',data:png.toString('base64')})).status,400);
 const owner=cookie;cookie='';await call('login','POST',{email:'luna@materna.demo',password:'admin123'});
 assert.equal((await fetch(base+'attachments/'+up.data.id,{headers:{cookie}})).status,404);
 assert.equal((await call('attachments?member='+kid.id)).status,403);
 cookie=owner;await call('records/'+rec,'DELETE');
 const remaining=(await call('attachments?member='+kid.id)).data;assert.ok(!remaining.some(a=>a.recordId===rec));assert.ok(remaining.some(a=>a.name==='carne.png'));
});
