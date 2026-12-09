import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {db} from './storage.mjs';
import {getDirectory} from './directory.mjs';
import curated from './eps-medellin.json' with {type:'json'};
import {CARE_ARTICLES} from './articles.mjs';
import {seedHistory} from './demo-history.mjs';
import {answerQuestion, assistantStatus} from './assistant.mjs';
await db.exec(`PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,consent TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY,user_id INTEGER REFERENCES users(id),name TEXT NOT NULL,type TEXT NOT NULL,birth TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY,member_id INTEGER REFERENCES members(id),kind TEXT NOT NULL,label TEXT NOT NULL,date TEXT NOT NULL,detail TEXT NOT NULL,status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,user_id INTEGER,action TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS user_roles(user_id INTEGER PRIMARY KEY REFERENCES users(id),role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contents(id INTEGER PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,source TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'borrador',feedback TEXT NOT NULL DEFAULT '',created_by INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS assistant_limits(bucket TEXT PRIMARY KEY,requests INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS user_prefs(user_id INTEGER PRIMARY KEY REFERENCES users(id),eps TEXT);
CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY,member_id INTEGER NOT NULL REFERENCES members(id),record_id INTEGER REFERENCES records(id),kind TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS attachment_chunks(attachment_id INTEGER NOT NULL REFERENCES attachments(id),seq INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(attachment_id,seq));
`);
const roles=['gestante','cuidadora','admin','revisor'];
const personal=u=>['gestante','cuidadora'].includes(u.role);
const epsIds=curated.eps.map(e=>e.id);
const publicUser=u=>({id:u.id,name:u.name,email:u.email,role:u.role||'cuidadora',eps:u.eps||null});
const failures=new Map();
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const oneYearAgo=()=>{const t=bogotaDay(0);return (Number(t.slice(0,4))-1)+t.slice(4);};
const validTime=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const minutesOf=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
// Two open appointments of the same account clash when they fall on the same day less than an hour apart.
async function timedOpenRecords(userId,date){return db.prepare("SELECT r.id,r.label,r.date,r.time,m.name AS member FROM records r JOIN members m ON m.id=r.member_id WHERE m.user_id=? AND r.time IS NOT NULL AND r.status IN ('programada','reprogramada')"+(date?' AND r.date=?':'')).all(...(date?[userId,date]:[userId]));}
const clashes=(list,{id,date,time})=>list.filter(o=>o.id!==id&&o.date===date&&Math.abs(minutesOf(o.time)-minutesOf(time))<60);
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const clean=(x,max=120)=>typeof x==='string'?x.trim().slice(0,max):'';
const log=async(uid,action)=>await db.prepare('INSERT INTO audit(user_id,action) VALUES(?,?)').run(uid,action);
function hash(password){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
function verify(password,stored){const [salt,key]=stored.split(':');return timingSafeEqual(scryptSync(password,salt,64),Buffer.from(key,'hex'));}
const SESSION_MS=15*60*1000;
const sessionCookie=(token,maxAge)=>`materna=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${process.env.VERCEL?'; Secure':''}`;
// Sessions close after 15 minutes without activity; any authenticated request renews them.
async function user(req,res){
 const token=(req.headers.cookie||'').match(/(?:^|;\s*)materna=([a-f0-9]{64})/)?.[1];if(!token)return null;
 const u=await db.prepare("SELECT u.id,u.name,u.email,COALESCE(r.role,'cuidadora') role,p.eps,s.expires FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN user_roles r ON r.user_id=u.id LEFT JOIN user_prefs p ON p.user_id=u.id WHERE s.token=? AND s.expires>?").get(token,Date.now());
 if(!u)return null;
 if(Number(u.expires)-Date.now()<SESSION_MS-60*1000){await db.prepare('UPDATE sessions SET expires=? WHERE token=?').run(Date.now()+SESSION_MS,token);res.setHeader('Set-Cookie',sessionCookie(token,SESSION_MS/1000));}
 return u;
}
const bogotaDay=(offset=0)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+offset*86400000));
async function login(res,u){await db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());const token=randomBytes(32).toString('hex');await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token,u.id,Date.now()+SESSION_MS);res.setHeader('Set-Cookie',sessionCookie(token,SESSION_MS/1000));}
// Attachments: only PDF and common images, checked by their first bytes, stored in 512 KB chunks.
const FILE_TYPES={'application/pdf':b=>b.subarray(0,5).toString('latin1')==='%PDF-','image/jpeg':b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff,'image/png':b=>b.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])),'image/webp':b=>b.subarray(0,4).toString('latin1')==='RIFF'&&b.subarray(8,12).toString('latin1')==='WEBP'};
const MAX_FILE=2_900_000,CHUNK=512*1024,LIMITS={record:5,carnet:4};
async function removeAttachments(where,id){const ids=(await db.prepare(`SELECT id FROM attachments WHERE ${where}=?`).all(id)).map(r=>r.id);for(const a of ids){await db.prepare('DELETE FROM attachment_chunks WHERE attachment_id=?').run(a);await db.prepare('DELETE FROM attachments WHERE id=?').run(a);}}
async function member(u,id){return await db.prepare('SELECT * FROM members WHERE id=? AND user_id=?').get(Number(id),u.id);}
export default async function handler(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 try {
 await seed();
 const url=new URL(req.url,'https://'+(req.headers.host||'localhost'));const route=url.searchParams.has('endpoint')?'/api/'+url.searchParams.get('endpoint'):url.pathname;
 let body={};
 if(['POST','PUT','DELETE'].includes(req.method)){
  if(req.headers.origin&&!['https://'+req.headers.host,'http://'+req.headers.host].includes(req.headers.origin))return send(res,403,{error:'Origen no permitido'});
  if(req.method!=='DELETE'&&!String(req.headers['content-type']).includes('application/json'))return send(res,415,{error:'Se requiere JSON'});
  const maxBody=route==='/api/attachments'?4_000_000:12000;let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>maxBody)return send(res,413,{error:route==='/api/attachments'?'El archivo pesa más de 2,8 MB.':'Solicitud demasiado grande'});}if(raw)try{body=JSON.parse(raw);}catch{return send(res,400,{error:'Solicitud inválida'});}
 }
 if(route==='/api/register'&&req.method==='POST'){
  const name=clean(body.name,80),email=clean(body.email,150).toLowerCase(),password=body.password;
  if(!['gestante','cuidadora'].includes(body.role))return send(res,400,{error:'El registro permite únicamente gestante o madre/cuidadora.'});
  if(!name)return send(res,400,{error:'Escribe tu nombre.'});
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))return send(res,400,{error:'Escribe un correo válido, por ejemplo nombre@correo.com.'});
  if(typeof password!=='string'||password.length<8||password.length>128||!/[a-záéíóúñ]/i.test(password)||!/[0-9]/.test(password))return send(res,400,{error:'La contraseña necesita al menos 8 caracteres, con letras y números.'});
  if(body.consent!==true)return send(res,400,{error:'Marca la autorización de datos para crear la cuenta.'});
  if(await db.prepare('SELECT id FROM users WHERE email=?').get(email))return send(res,409,{error:'No se puede registrar este correo. Revisa los datos o inicia sesión.'});
  const eps=epsIds.includes(body.eps)?body.eps:null;
  const r=await db.prepare('INSERT INTO users(name,email,password,consent) VALUES(?,?,?,?)').run(name,email,hash(password),new Date().toISOString());const u={id:Number(r.lastInsertRowid),name,email,role:body.role,eps};await db.prepare('INSERT INTO user_roles VALUES(?,?)').run(u.id,u.role);if(eps)await db.prepare('INSERT INTO user_prefs(user_id,eps) VALUES(?,?)').run(u.id,eps);await login(res,u);await log(u.id,'Registro con autorización versión demo-1');return send(res,201,publicUser(u));
 }
 if(route==='/api/login'&&req.method==='POST'){
  const email=clean(body.email,150).toLowerCase(),key=(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'demo')+':'+email,attempt=failures.get(key);
  if(attempt&&attempt.count>=5&&Date.now()-attempt.time<15*60*1000)return send(res,429,{error:'Espera 15 minutos antes de volver a intentar.'});
  const u=await db.prepare("SELECT u.*,COALESCE(r.role,'cuidadora') role,p.eps FROM users u LEFT JOIN user_roles r ON r.user_id=u.id LEFT JOIN user_prefs p ON p.user_id=u.id WHERE u.email=?").get(email);
  if(!u||typeof body.password!=='string'||body.password.length>128||!verify(body.password,u.password)){if(failures.size>5000)for(const [k,v] of failures)if(Date.now()-v.time>15*60*1000)failures.delete(k);failures.set(key,{count:(attempt?.count||0)+1,time:Date.now()});return send(res,401,{error:'Correo o contraseña incorrectos.'});}
  failures.delete(key);await login(res,u);await log(u.id,'Ingreso');return send(res,200,publicUser(u));
 }
 if(route==='/api/eps'&&req.method==='GET')return send(res,200,curated.eps.map(e=>({id:e.id,name:e.name})));
 const u=await user(req,res);if(!u)return send(res,401,{error:'Inicia sesión para continuar.'});
 if(route==='/api/me'&&req.method==='GET')return send(res,200,publicUser(u));
 if(route==='/api/me'&&req.method==='PUT'){
  const name=clean(body.name,80);if(!name)return send(res,400,{error:'Escribe tu nombre.'});
  await db.prepare('UPDATE users SET name=? WHERE id=?').run(name,u.id);await log(u.id,'Cambio de nombre');return send(res,200,{...publicUser(u),name});
 }
 if(route==='/api/me/password'&&req.method==='PUT'){
  const full=await db.prepare('SELECT password FROM users WHERE id=?').get(u.id),next=body.next;
  if(typeof body.current!=='string'||body.current.length>128||!verify(body.current,full.password))return send(res,400,{error:'La contraseña actual no es correcta.'});
  if(typeof next!=='string'||next.length<8||next.length>128||!/[a-záéíóú]/i.test(next)||!/[0-9]/.test(next))return send(res,400,{error:'La nueva contraseña necesita 8 caracteres con letras y números.'});
  await db.prepare('UPDATE users SET password=? WHERE id=?').run(hash(next),u.id);
  const token=(req.headers.cookie||'').match(/(?:^|;\s*)materna=([a-f0-9]{64})/)?.[1]||'';
  await db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id,token);
  await log(u.id,'Cambio de contraseña');return send(res,200,{ok:true});
 }
 if(route==='/api/me/eps'&&req.method==='PUT'){
  if(!personal(u))return send(res,403,{error:'La EPS de referencia aplica a cuentas de gestante o madre/cuidadora.'});
  const eps=body.eps===null||body.eps===''?null:body.eps;
  if(eps!==null&&!epsIds.includes(eps))return send(res,400,{error:'Selecciona una EPS de la lista.'});
  await db.prepare('INSERT INTO user_prefs(user_id,eps) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET eps=excluded.eps').run(u.id,eps);
  await log(u.id,'Cambio de EPS de referencia');return send(res,200,{...publicUser(u),eps});
 }
 if(route==='/api/logout'&&req.method==='POST'){const token=(req.headers.cookie||'').match(/materna=([a-f0-9]{64})/)?.[1];await db.prepare('DELETE FROM sessions WHERE token=?').run(token||'');res.setHeader('Set-Cookie','materna=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return send(res,200,{ok:true});}
 if(route==='/api/users'){
  if(u.role!=='admin')return send(res,403,{error:'Solo administración puede consultar los usuarios.'});
  if(req.method==='GET')return send(res,200,await db.prepare("SELECT u.id,u.name,u.email,COALESCE(r.role,'cuidadora') role FROM users u LEFT JOIN user_roles r ON r.user_id=u.id ORDER BY u.id").all());
 }
 const roleMatch=route.match(/^\/api\/users\/(\d+)\/role$/);
 if(roleMatch&&req.method==='PUT'){
  if(u.role!=='admin')return send(res,403,{error:'Solo administración puede asignar roles.'});
  const id=Number(roleMatch[1]);
  if(id===u.id)return send(res,400,{error:'No puedes quitarte el rol de administración a ti misma.'});
  if(!roles.includes(body.role)||!await db.prepare('SELECT id FROM users WHERE id=?').get(id))return send(res,400,{error:'Usuario o rol inválido.'});
  await db.prepare('INSERT INTO user_roles(user_id,role) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET role=excluded.role').run(id,body.role);
  await log(u.id,'Asignación de rol '+body.role);return send(res,200,{ok:true});
 }
 if(route==='/api/audit'){
  if(u.role!=='admin')return send(res,403,{error:'Solo administración puede consultar la actividad.'});
  return send(res,200,await db.prepare('SELECT a.id,a.action,a.created,u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created DESC,a.id DESC LIMIT 60').all());
 }
 if(route==='/api/contents'&&req.method==='GET')return send(res,200,await db.prepare(personal(u)?"SELECT id,title,body,source,status,feedback FROM contents WHERE status='publicado' ORDER BY id DESC":"SELECT * FROM contents ORDER BY id DESC").all());
 if(route==='/api/contents'&&req.method==='POST'){
  if(u.role!=='admin')return send(res,403,{error:'Solo administración puede crear contenidos.'});
  let validSource=false;try{validSource=new URL(body.source).protocol==='https:'}catch{}
  if(!clean(body.title,120)||!clean(body.body,2000)||!validSource)return send(res,400,{error:'Completa título, texto y una fuente HTTPS válida.'});
  const row=await db.prepare('INSERT INTO contents(title,body,source,status,created_by) VALUES(?,?,?,?,?)').run(clean(body.title),clean(body.body,2000),clean(body.source,500),'borrador',u.id);
  await log(u.id,'Creación de contenido');return send(res,201,{id:Number(row.lastInsertRowid)});
 }
 const contentMatch=route.match(/^\/api\/contents\/(\d+)$/);
 if(contentMatch&&req.method==='PUT'){
  const item=await db.prepare('SELECT * FROM contents WHERE id=?').get(Number(contentMatch[1]));
  if(!item)return send(res,404,{error:'Contenido no encontrado.'});
  const action=body.action;
  if(action==='editar'){
   if(u.role!=='admin'||!['borrador','devuelto'].includes(item.status))return send(res,403,{error:'Solo administración puede editar borradores y fichas devueltas.'});
   let valid=false;try{valid=new URL(body.source).protocol==='https:'}catch{}
   if(!clean(body.title)||!clean(body.body,2000)||!valid)return send(res,400,{error:'Completa título, texto y fuente HTTPS.'});
   const result=await db.prepare('UPDATE contents SET title=?,body=?,source=?,status=? WHERE id=? AND status=?').run(clean(body.title),clean(body.body,2000),clean(body.source,500),'borrador',item.id,item.status);
   if(result.rowsAffected===0)return send(res,409,{error:'El contenido cambió. Actualiza la lista.'});
   await log(u.id,'Edición de contenido '+item.id);return send(res,200,{ok:true});
  }
  const permitted=(u.role==='admin'&&((action==='enviar'&&['borrador','devuelto'].includes(item.status))||(action==='publicar'&&item.status==='aprobado'))) || (u.role==='revisor'&&['aprobar','devolver'].includes(action)&&item.status==='en_revision');
  if(!permitted)return send(res,403,{error:'Tu rol no permite esta acción en el estado actual.'});
  if(action==='devolver'&&!clean(body.feedback,500))return send(res,400,{error:'Escribe el motivo de devolución.'});
  const status={enviar:'en_revision',publicar:'publicado',aprobar:'aprobado',devolver:'devuelto'}[action];
  const result=await db.prepare('UPDATE contents SET status=?,feedback=? WHERE id=? AND status=?').run(status,clean(body.feedback,500),item.id,item.status);
  if(result.rowsAffected===0)return send(res,409,{error:'El contenido cambió. Actualiza la lista.'});
  await log(u.id,'Contenido '+item.id+' '+status);return send(res,200,{ok:true});
 }
 if((route.startsWith('/api/members')||route.startsWith('/api/records'))&&!personal(u))return send(res,403,{error:'Este rol no tiene acceso a los perfiles ni registros personales de gestantes y niños.'});
 if(u.role==='revisor'&&(route==='/api/directory'||route.startsWith('/api/assistant')))return send(res,403,{error:'La vista de revisión se limita a contenidos y sus permisos.'});
 if(route==='/api/members'&&req.method==='GET')return send(res,200,await db.prepare('SELECT id,name,type,birth,gestation_start AS gestationStart FROM members WHERE user_id=? ORDER BY id').all(u.id));
 if(route==='/api/members'&&req.method==='POST'){
  const name=clean(body.name,80),type=body.type,birth=body.birth;
  if(u.role==='cuidadora'&&type!=='infantil')return send(res,403,{error:'El acceso de madre/cuidadora permite perfiles infantiles. Para gestación utiliza un acceso de gestante.'});
  if(!name||!['infantil','gestante'].includes(type)||!validDate(birth)||birth>bogotaDay())return send(res,400,{error:'Revisa el nombre, tipo de integrante y fecha de nacimiento.'});
  const limit=new Date();limit.setFullYear(limit.getFullYear()-13);const adult=new Date();adult.setFullYear(adult.getFullYear()-18);
  if(type==='infantil'&&new Date(birth)<=limit)return send(res,400,{error:'El perfil infantil comprende desde el nacimiento hasta los 12 años, antes de cumplir 13.'});
  if(type==='gestante'&&new Date(birth)>adult)return send(res,400,{error:'El perfil gestante debe ser de una persona adulta.'});
  const r=await db.prepare('INSERT INTO members(user_id,name,type,birth) VALUES(?,?,?,?)').run(u.id,name,type,birth);await log(u.id,'Creación de integrante');return send(res,201,{id:Number(r.lastInsertRowid)});
 }
 if(route==='/api/attachments'&&req.method==='GET'){const m=await member(u,url.searchParams.get('member'));if(!m)return send(res,403,{error:'No tienes permiso para este perfil.'});return send(res,200,await db.prepare('SELECT id,record_id AS recordId,kind,name,mime,size,created FROM attachments WHERE member_id=? ORDER BY id').all(m.id));}
 if(route==='/api/attachments'&&req.method==='POST'){
  const m=await member(u,body.member_id);if(!m)return send(res,403,{error:'No tienes permiso para este perfil.'});
  const kind=body.kind==='carnet'?'carnet':'record';let recordId=null;
  if(kind==='record'){const r=await db.prepare('SELECT id FROM records WHERE id=? AND member_id=?').get(Number(body.record_id),m.id);if(!r)return send(res,403,{error:'No tienes permiso para este registro.'});recordId=r.id;}
  const mime=String(body.mime||'');if(!FILE_TYPES[mime]||typeof body.data!=='string')return send(res,400,{error:'Solo se pueden adjuntar archivos PDF, JPG, PNG o WEBP.'});
  const bytes=Buffer.from(body.data,'base64');
  if(!bytes.length)return send(res,400,{error:'El archivo está vacío.'});
  if(bytes.length>MAX_FILE)return send(res,413,{error:'El archivo pesa más de 2,8 MB.'});
  if(!FILE_TYPES[mime](bytes))return send(res,400,{error:'El contenido del archivo no coincide con su tipo. Usa PDF, JPG, PNG o WEBP.'});
  const count=await db.prepare(`SELECT COUNT(*) AS n FROM attachments WHERE member_id=? AND kind=? AND ${recordId?'record_id=?':'record_id IS NULL'}`).get(...(recordId?[m.id,kind,recordId]:[m.id,kind]));
  if(Number(count.n)>=LIMITS[kind])return send(res,400,{error:kind==='carnet'?`Puedes guardar hasta ${LIMITS.carnet} archivos del carné por perfil.`:`Puedes adjuntar hasta ${LIMITS.record} archivos por registro.`});
  const name=clean(String(body.name||'archivo'),120).replace(/[\\/:*?"<>|]/g,'_')||'archivo';
  const a=await db.prepare('INSERT INTO attachments(member_id,record_id,kind,name,mime,size) VALUES(?,?,?,?,?,?)').run(m.id,recordId,kind,name,mime,bytes.length);const id=Number(a.lastInsertRowid);
  for(let i=0;i*CHUNK<bytes.length;i++)await db.prepare('INSERT INTO attachment_chunks(attachment_id,seq,data) VALUES(?,?,?)').run(id,i,bytes.subarray(i*CHUNK,(i+1)*CHUNK));
  await log(u.id,kind==='carnet'?'Carné de vacunación adjuntado':'Archivo adjuntado a un registro');return send(res,201,{id,name,mime,size:bytes.length,kind,recordId});
 }
 const attachmentMatch=route.match(/^\/api\/attachments\/(\d+)$/);
 if(attachmentMatch){
  const a=await db.prepare('SELECT a.* FROM attachments a JOIN members m ON m.id=a.member_id WHERE a.id=? AND m.user_id=?').get(Number(attachmentMatch[1]),u.id);if(!a)return send(res,404,{error:'Archivo no encontrado.'});
  if(req.method==='DELETE'){await removeAttachments('id',a.id);await log(u.id,'Archivo adjunto eliminado');return send(res,200,{ok:true});}
  if(req.method==='GET'){
   const chunks=await db.prepare('SELECT data FROM attachment_chunks WHERE attachment_id=? ORDER BY seq').all(a.id),bytes=Buffer.concat(chunks.map(c=>Buffer.from(c.data)));
   res.statusCode=200;res.setHeader('Content-Type',a.mime);res.setHeader('Content-Length',bytes.length);res.setHeader('Cache-Control','private, no-store');
   res.setHeader('Content-Disposition',`${url.searchParams.has('download')?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(a.name)}`);
   return res.end(bytes);
  }
 }
 if(route==='/api/records'&&req.method==='GET'){const m=await member(u,url.searchParams.get('member'));if(!m)return send(res,403,{error:'No tienes permiso para este integrante.'});const rows=await db.prepare('SELECT * FROM records WHERE member_id=? ORDER BY date,time,id').all(m.id),open=await timedOpenRecords(u.id);return send(res,200,rows.map(r=>({...r,conflicts:r.time&&['programada','reprogramada'].includes(r.status)?clashes(open,r).map(o=>({label:o.label,member:o.member,time:o.time})):[]})));}
 if(route==='/api/records'&&req.method==='POST'){
  const m=await member(u,body.member_id);if(!m)return send(res,403,{error:'No tienes permiso para este integrante.'});
  if(!['cita','vacuna','control','embarazo'].includes(body.kind)||!clean(body.label)||!validDate(body.date)||!['programada','realizada','cancelada','reprogramada'].includes(body.status))return send(res,400,{error:'Completa el nombre, una fecha válida y el estado.'});
  if(body.kind==='embarazo'&&m.type!=='gestante')return send(res,400,{error:'El seguimiento del embarazo requiere un perfil gestante.'});
  if(body.kind==='cita'&&body.date<oneYearAgo())return send(res,400,{error:'Solo puedes registrar citas de hasta un año atrás.'});
  const time=body.time?String(body.time):null;if(time&&!validTime(time))return send(res,400,{error:'La hora no es válida.'});
  if(time&&['programada','reprogramada'].includes(body.status)&&!body.allowConflict){const found=clashes(await timedOpenRecords(u.id,body.date),{id:0,date:body.date,time});if(found.length)return send(res,409,{error:'Esta hora se cruza con otra cita.',conflicts:found.map(o=>({label:o.label,member:o.member,time:o.time}))});}
  const r=await db.prepare('INSERT INTO records(member_id,kind,label,date,time,detail,status) VALUES(?,?,?,?,?,?,?)').run(m.id,body.kind,clean(body.label),body.date,time,clean(body.detail,200),body.status);await log(u.id,'Creación de registro '+body.kind);return send(res,201,{id:Number(r.lastInsertRowid)});
 }
 const gestationMatch=route.match(/^\/api\/members\/(\d+)\/gestation$/);
 if(gestationMatch&&req.method==='PUT'){
  const m=await member(u,gestationMatch[1]);if(!m)return send(res,403,{error:'No tienes permiso para este perfil.'});
  if(m.type!=='gestante')return send(res,400,{error:'Las semanas de embarazo solo aplican a perfiles gestantes.'});
  const weeks=Number(body.weeks),days=Number(body.days||0);
  if(!Number.isInteger(weeks)||weeks<1||weeks>42||!Number.isInteger(days)||days<0||days>6)return send(res,400,{error:'Indica entre 1 y 42 semanas y entre 0 y 6 días.'});
  const start=bogotaDay(-(weeks*7+days));
  await db.prepare('UPDATE members SET gestation_start=? WHERE id=?').run(start,m.id);
  await log(u.id,'Actualización de semanas de embarazo');return send(res,200,{gestationStart:start});
 }
 const memberMatch=route.match(/^\/api\/members\/(\d+)$/);
 if(memberMatch&&req.method==='DELETE'){
  const m=await member(u,memberMatch[1]);if(!m)return send(res,403,{error:'No tienes permiso para este perfil.'});
  await removeAttachments('member_id',m.id);await db.prepare('DELETE FROM records WHERE member_id=?').run(m.id);await db.prepare('DELETE FROM members WHERE id=?').run(m.id);
  await log(u.id,'Eliminación de perfil y sus registros');return send(res,200,{ok:true});
 }
 const recordMatch=route.match(/^\/api\/records\/(\d+)$/);
 if(recordMatch&&req.method==='DELETE'){
  const r=await db.prepare('SELECT r.id FROM records r JOIN members m ON m.id=r.member_id WHERE r.id=? AND m.user_id=?').get(Number(recordMatch[1]),u.id);if(!r)return send(res,403,{error:'No tienes permiso para este registro.'});
  await removeAttachments('record_id',r.id);await db.prepare('DELETE FROM records WHERE id=?').run(r.id);await log(u.id,'Eliminación de registro');return send(res,200,{ok:true});
 }
 if(recordMatch&&req.method==='PUT'){
  const r=await db.prepare('SELECT r.* FROM records r JOIN members m ON m.id=r.member_id WHERE r.id=? AND m.user_id=?').get(Number(recordMatch[1]),u.id);if(!r)return send(res,403,{error:'No tienes permiso para este registro.'});
  if(!validDate(body.date)||!['programada','realizada','cancelada','reprogramada'].includes(body.status))return send(res,400,{error:'Fecha o estado inválido.'});
  if(r.kind==='cita'&&body.date<oneYearAgo())return send(res,400,{error:'Solo puedes registrar citas de hasta un año atrás.'});
  const time=body.time===undefined?r.time:body.time?String(body.time):null;if(time&&!validTime(time))return send(res,400,{error:'La hora no es válida.'});
  if(time&&['programada','reprogramada'].includes(body.status)&&!body.allowConflict){const found=clashes(await timedOpenRecords(u.id,body.date),{id:r.id,date:body.date,time});if(found.length)return send(res,409,{error:'Esta hora se cruza con otra cita.',conflicts:found.map(o=>({label:o.label,member:o.member,time:o.time}))});}
  await db.prepare('UPDATE records SET date=?,time=?,status=? WHERE id=?').run(body.date,time,body.status,r.id);await log(u.id,'Cambio de estado de registro');return send(res,200,{ok:true});
 }
 if(route==='/api/directory'&&req.method==='GET')return send(res,200,await getDirectory());
 if(route==='/api/assistant/status'&&req.method==='GET')return send(res,200,assistantStatus());
 if(route==='/api/assistant'&&req.method==='POST'){
  const q=clean(body.question,501);if(!q||q.length>500)return send(res,400,{error:'Escribe una pregunta de hasta 500 caracteres.'});
  if(assistantStatus().configured&&body.aiConsent!==true)return send(res,400,{error:`Autoriza el envío de esta pregunta a ${assistantStatus().provider} para usar el asistente.`});
  const bucket=String(Math.floor(Date.now()/3600000));
  const limit=await db.prepare('INSERT INTO assistant_limits(bucket,requests) VALUES(?,1) ON CONFLICT(bucket) DO UPDATE SET requests=requests+1 WHERE requests<100 RETURNING requests').get(bucket);
  if(!limit)return send(res,429,{error:'El asistente alcanzó el límite de consultas de esta hora. Intenta más tarde.'});
  await db.prepare('DELETE FROM assistant_limits WHERE bucket<?').run(String(Number(bucket)-24));
  return send(res,200,await answerQuestion(q,{directory:await getDirectory(),preferredEps:u.eps||null}));
 }
 return send(res,404,{error:'Función no disponible en esta versión.'});
 }catch(e){console.error('Materna request failed:',e.name,process.env.DEBUG_ERRORS?e.stack:'');return send(res,e.status||500,{error:e.publicMessage||'No se pudo completar la operación. Intenta nuevamente.'});}
}
let seeding;
function seed(){return seeding ||= (async()=>{
 await seedRoles();
 // Earlier versions only listed EPS SURA; rewrite the seeded copy without touching admin edits.
 await once('materna-eps-medellin-v1',async()=>{
 await db.prepare("UPDATE contents SET body=?,source=? WHERE id=1 AND body LIKE '%confirma atención con EPS SURA%'").run(SEED_CONTENT_BODY,SEED_CONTENT_SOURCE);
 for(const [email,eps] of [['luna@materna.demo','sura'],['elena@materna.demo','savia']])await db.prepare('INSERT OR IGNORE INTO user_prefs(user_id,eps) SELECT id,? FROM users WHERE email=?').run(eps,email);
 });
 // The original demo dates (October 2026) left Inicio without upcoming events; move them near the deploy date and add one example per module.
 await once('materna-demo-fechas-v1',async()=>{
  const luna=await db.prepare('SELECT id FROM members WHERE id=3101').get(),leo=await db.prepare('SELECT id FROM members WHERE id=3201').get(),mia=await db.prepare('SELECT id FROM members WHERE id=3202').get();
  const ins='INSERT OR IGNORE INTO records(id,member_id,kind,label,date,detail,status) VALUES(?,?,?,?,?,?,?)';
  if(luna){
   await db.prepare("UPDATE records SET date=?,detail=? WHERE id=3101 AND detail='Sede ficticia'").run(bogotaDay(3),'Sede de ejemplo');
   await db.prepare(ins).run(3102,3101,'embarazo','Ecografía de ejemplo',bogotaDay(-12),'Registro ficticio','realizada');
   await db.prepare(ins).run(3103,3101,'embarazo','Curso de preparación de ejemplo',bogotaDay(16),'Registro ficticio','programada');
   await db.prepare(ins).run(3104,3101,'vacuna','Vacuna de ejemplo',bogotaDay(-30),'Antecedente declarado ficticio','realizada');
  }
  if(leo){
   await db.prepare("UPDATE records SET date=?,detail=? WHERE id=3201 AND detail='Sede ficticia'").run(bogotaDay(1),'Sede de ejemplo');
   await db.prepare(ins).run(3203,3201,'control','Control de crecimiento de ejemplo',bogotaDay(9),'Registro ficticio','programada');
  }
  if(mia)await db.prepare(ins).run(3204,3202,'vacuna','Vacuna de ejemplo',bogotaDay(-45),'Antecedente declarado ficticio','realizada');
 });
  // Demo data reads like real use: no "de ejemplo" or "ficticio" labels on every record.
 await once('materna-demo-nombres-v1',async()=>{
  const rename=[
   ['members','name',3101,'Luna · gestación de ejemplo','Luna Ríos'],['members','name',3201,'Leo · 9 años','Leo'],['members','name',3202,'Mía · 3 años','Mía']];
  for(const [table,col,id,from,to] of rename)await db.prepare(`UPDATE ${table} SET ${col}=? WHERE id=? AND ${col}=?`).run(to,id,from);
  const records=[[3101,'Control prenatal de ejemplo','Control prenatal','IPS SURA Los Molinos · Carrera 82C # 30A-150'],[3102,'Ecografía de ejemplo','Ecografía obstétrica',''],[3103,'Curso de preparación de ejemplo','Curso de preparación para la maternidad',''],[3104,'Vacuna de ejemplo','Vacuna contra la influenza',''],
   [3201,'Control infantil de ejemplo','Control de crecimiento y desarrollo','Metrosalud · Calle 28 # 77 - 124'],[3203,'Control de crecimiento de ejemplo','Control de salud oral',''],[3204,'Vacuna de ejemplo','Vacuna triple viral',''],];
  for(const [id,from,label,detail] of records)await db.prepare('UPDATE records SET label=?,detail=? WHERE id=? AND label=?').run(label,detail,id,from);
  await db.prepare("UPDATE contents SET body=? WHERE id=2 AND body LIKE 'La demostración permite%'").run('Materna acompaña a niñas y niños desde el nacimiento hasta los 12 años: primera infancia de 0 a 5 años y niñez intermedia de 6 a 12.');
 });
  await once('materna-demo-ninos-v1',async()=>{
  // Ids are left to the database: real users may already own ids right after the original demo ones.
  const addChild=async(email,name,birth,records)=>{
   const owner=(await db.prepare('SELECT id FROM users WHERE email=?').get(email))?.id;if(!owner)return;
   if(await db.prepare('SELECT id FROM members WHERE user_id=? AND name=?').get(owner,name))return;
   const memberId=Number((await db.prepare('INSERT INTO members(user_id,name,type,birth) VALUES(?,?,?,?)').run(owner,name,'infantil',birth)).lastInsertRowid);
   for(const [kind,label,date,detail,status] of records)await db.prepare('INSERT INTO records(member_id,kind,label,date,detail,status) VALUES(?,?,?,?,?,?)').run(memberId,kind,label,date,detail,status);
  };
  await addChild('luna@materna.demo','Tomás',bogotaDay(-1500),[['control','Control de crecimiento y desarrollo',bogotaDay(12),'IPS SURA Centro · Carrera 43 # 50-58','programada'],['vacuna','Refuerzo DPT',bogotaDay(-60),'','realizada'],['cita','Consulta de odontología',bogotaDay(20),'IPS SURA Centro · Carrera 43 # 50-58','programada']]);
  await addChild('elena@materna.demo','Sara',bogotaDay(-250),[['vacuna','Vacuna pentavalente',bogotaDay(-30),'','realizada'],['control','Control de crecimiento y desarrollo',bogotaDay(5),'Metrosalud · Calle 66E # 42 - 51','programada'],['cita','Valoración pediátrica',bogotaDay(2),'Metrosalud · Calle 66E # 42 - 51','programada']]);
 });
  await once('materna-hora-citas-v1',async()=>{
  const cols=await db.prepare('PRAGMA table_info(records)').all();
  if(!cols.some(c=>c.name==='time'))await db.prepare('ALTER TABLE records ADD COLUMN time TEXT').run();
  // Demo appointments get a time so the agenda shows it from the start.
  for(const [email,label,time] of [['luna@materna.demo','Control prenatal','08:00'],['luna@materna.demo','Curso de preparación para la maternidad','14:00'],['elena@materna.demo','Control de crecimiento y desarrollo','09:30'],['elena@materna.demo','Valoración pediátrica','11:00'],['luna@materna.demo','Consulta de odontología','15:00']])
   await db.prepare("UPDATE records SET time=? WHERE time IS NULL AND label=? AND status IN ('programada','reprogramada') AND member_id IN (SELECT m.id FROM members m JOIN users u ON u.id=m.user_id WHERE u.email=?)").run(time,label,email);
 });
  await once('materna-gestacion-v1',async()=>{
  const cols=await db.prepare('PRAGMA table_info(members)').all();
  if(!cols.some(c=>c.name==='gestation_start'))await db.prepare('ALTER TABLE members ADD COLUMN gestation_start TEXT').run();
  // Luna starts at 24 weeks and 3 days on the deploy date; the count moves forward on its own.
  await db.prepare("UPDATE members SET gestation_start=? WHERE type='gestante' AND gestation_start IS NULL AND user_id=(SELECT id FROM users WHERE email='luna@materna.demo')").run(bogotaDay(-(24*7+3)));
 });
  await once('materna-contenidos-cuidado-v1',async()=>{
  const admin=(await db.prepare('SELECT id FROM users WHERE email=?').get('admin@materna.demo'))?.id||null;
  for(const a of CARE_ARTICLES)if(!await db.prepare('SELECT id FROM contents WHERE title=?').get(a.title))await db.prepare("INSERT INTO contents(title,body,source,status,created_by) VALUES(?,?,?,'publicado',?)").run(a.title,a.body,a.source,admin);
 });
  await once('materna-historial-demo-v1',()=>seedHistory(db,{today:bogotaDay(0),hash}));
})().catch(e=>{seeding=null;throw e;});}
async function once(name,fn){if(await db.prepare('SELECT name FROM migrations WHERE name=?').get(name))return;await fn();await db.prepare('INSERT OR IGNORE INTO migrations VALUES(?)').run(name);}
const SEED_CONTENT_BODY='Selecciona un perfil gestante o infantil, guarda tus registros y consulta la agenda. Registrar una cita en Materna no la agenda ni la confirma con tu EPS.';
const SEED_CONTENT_SOURCE='https://www.medellin.gov.co/es/secretaria-de-salud/subsecretaria-de-salud-publica/salud-sexual-y-reproductiva/servicios-de-salud-sexual-y-reproductiva/';
async function seedRoles(){
 const migration='materna-roles-v3.1';
 if(await db.prepare('SELECT name FROM migrations WHERE name=?').get(migration))return;
 for(const [old,name,email,role] of [['mariana@materna.demo','Clara Demo','clara@materna.demo','cuidadora'],['sofia@materna.demo','Vera Demo','vera@materna.demo','gestante']]){
  const existing=await db.prepare('SELECT id FROM users WHERE email=?').get(old);
  if(existing){await db.prepare('UPDATE users SET name=?,email=?,password=? WHERE id=?').run(name,email,hash('admin123'),existing.id);await db.prepare('INSERT OR IGNORE INTO user_roles VALUES(?,?)').run(existing.id,role);}
 }
 const demos=[['Luna Ríos','luna@materna.demo','gestante'],['Elena Sol','elena@materna.demo','cuidadora'],['Nora Alba','admin@materna.demo','admin'],['Bruno Paz','revisor@materna.demo','revisor']];
 for(const [name,email,role] of demos){
  await db.prepare('INSERT OR IGNORE INTO users(name,email,password,consent) VALUES(?,?,?,?)').run(name,email,hash('admin123'),'Datos ficticios demo-3');
  const u=await db.prepare('SELECT id FROM users WHERE email=?').get(email);
  await db.prepare('INSERT OR IGNORE INTO user_roles VALUES(?,?)').run(u.id,role);
  if(role==='gestante'){
   await db.prepare('INSERT OR IGNORE INTO members(id,user_id,name,type,birth) VALUES(?,?,?,?,?)').run(3101,u.id,'Luna · gestación de ejemplo','gestante','1998-03-20');
   await db.prepare('INSERT OR IGNORE INTO records(id,member_id,kind,label,date,detail,status) VALUES(?,?,?,?,?,?,?)').run(3101,3101,'cita','Control prenatal de ejemplo','2026-10-09','Sede ficticia','programada');
  }
  if(role==='cuidadora'){
   await db.prepare('INSERT OR IGNORE INTO members(id,user_id,name,type,birth) VALUES(?,?,?,?,?)').run(3201,u.id,'Leo · 9 años','infantil','2017-04-12');
   await db.prepare('INSERT OR IGNORE INTO members(id,user_id,name,type,birth) VALUES(?,?,?,?,?)').run(3202,u.id,'Mía · 3 años','infantil','2023-02-05');
   await db.prepare('INSERT OR IGNORE INTO records(id,member_id,kind,label,date,detail,status) VALUES(?,?,?,?,?,?,?)').run(3201,3201,'cita','Control infantil de ejemplo','2026-10-10','Sede ficticia','programada');
  }
 }
 await db.prepare('INSERT OR IGNORE INTO contents(id,title,body,source,status) VALUES(?,?,?,?,?)').run(1,'Cómo organizar tus registros en Materna',SEED_CONTENT_BODY,SEED_CONTENT_SOURCE,'publicado');
 await db.prepare('INSERT OR IGNORE INTO contents(id,title,body,source,status) VALUES(?,?,?,?,?)').run(2,'Niñez intermedia en el alcance de Materna','La demostración permite perfiles infantiles desde el nacimiento hasta los 12 años. Esta ficha de alcance está pendiente de revisión en el prototipo.','https://www.labreferencia.com/la-ninez-intermedia-etapas-de-vida/','en_revision');
 await db.prepare('INSERT OR IGNORE INTO migrations VALUES(?)').run(migration);
}
