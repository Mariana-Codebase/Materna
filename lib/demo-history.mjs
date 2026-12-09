// History for the demo accounts, so the app opens with the records a family would have after
// several months of use. Dates are computed from each profile's birth date or pregnancy start,
// which keeps them consistent with the attached documents in lib/demo-files.
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const FILES=new URL('./demo-files/',import.meta.url);
const CHUNK=512*1024;
const DAY=86400000;
const utc=iso=>Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,+iso.slice(8,10));
const iso=ms=>new Date(ms).toISOString().slice(0,10);
const addDays=(d,n)=>iso(utc(d)+n*DAY);
function addMonths(d,months,days=0){
 const y=+d.slice(0,4),m=+d.slice(5,7)-1+months,day=+d.slice(8,10);
 const last=new Date(Date.UTC(y,m+1,0)).getUTCDate();
 return addDays(iso(Date.UTC(y,m,Math.min(day,last))),days);
}
// Appointments do not fall on Sundays or on Christmas, New Year or 8 December.
const weekday=d=>new Date(utc(d)).getUTCDay()===0||['12-08','12-25','01-01'].includes(d.slice(5))?weekday(addDays(d,1)):d;

const PRENATAL_SITE='IPS SURA Los Molinos · Carrera 82C # 30A-150';
const PREGNANCY=[
 ['control','Primer control prenatal',8,0,'08:00',PRENATAL_SITE],
 ['embarazo','Laboratorios del primer trimestre',9,0,'06:30','Toma de muestras en ayunas','laboratorio-primer-trimestre.pdf'],
 ['control','Control prenatal',12,0,'08:00',PRENATAL_SITE],
 ['embarazo','Ecografía de la semana 12',12,3,'10:15','Tamizaje del primer trimestre','ecografia-semana-12.pdf'],
 ['cita','Valoración por odontología',14,0,'15:00','Salud oral durante el embarazo'],
 ['control','Control prenatal',16,0,'08:00',PRENATAL_SITE],
 ['cita','Consulta de nutrición',18,0,'09:30','Plan de alimentación para el embarazo'],
 ['control','Control prenatal',20,0,'08:00',PRENATAL_SITE],
 ['vacuna','Vacuna Tdap (tosferina)',20,5,'11:00','Dosis de la semana 20'],
 ['embarazo','Ecografía de detalle anatómico',22,6,'07:45','Estudio de las 20 a 24 semanas','ecografia-detalle-anatomico.pdf'],
 ['control','Control prenatal',24,0,'08:00',PRENATAL_SITE],
 ['embarazo','Prueba de tolerancia a la glucosa',26,0,'07:00','75 g, dos horas, en ayunas'],
 ['control','Control prenatal',28,0,'08:00',PRENATAL_SITE],
 ['embarazo','Laboratorios del tercer trimestre',32,3,'06:30','Hemograma, VIH, sífilis y urocultivo','orden-laboratorios-tercer-trimestre.pdf'],
 ['control','Control prenatal',33,2,'08:30',PRENATAL_SITE],
 ['embarazo','Ecografía del tercer trimestre',34,3,'10:00','Crecimiento y bienestar fetal'],
 ['control','Control prenatal',36,2,'08:30',PRENATAL_SITE]
];
// Vaccination visits [label, detail, months, days]. The standard schedule is the one these
// children received; Sara follows the 2025 schedule shortened for whooping cough (6 weeks, 3 and 4.5 months).
const STANDARD=[
 ['Vacunas del recién nacido','BCG y hepatitis B',0,0],
 ['Vacunas de los 2 meses','Pentavalente, polio inyectable, rotavirus y neumococo (1.ª dosis)',2,0],
 ['Vacunas de los 4 meses','Pentavalente, polio inyectable, rotavirus y neumococo (2.ª dosis)',4,0],
 ['Vacunas de los 6 meses','Pentavalente y polio oral (3.ª dosis) e influenza (1.ª dosis)',6,0],
 ['Vacuna de los 7 meses','Influenza (2.ª dosis)',7,0],
 ['Vacunas de los 12 meses','Triple viral, varicela, neumococo (refuerzo) y hepatitis A',12,0],
 ['Vacunas de los 18 meses','DPT y polio oral (1.er refuerzo) y fiebre amarilla',18,0]
];
const FIVE=['Vacunas de los 5 años','DPT y polio oral (2.º refuerzo), triple viral y varicela (refuerzo)',60,0];
const SHORT=[
 ['Vacunas del recién nacido','BCG y hepatitis B',0,0],
 ['Vacunas del mes y medio','Pentavalente, polio inyectable, rotavirus y neumococo (1.ª dosis)',0,42],
 ['Vacunas de los 3 meses','Pentavalente, polio inyectable, rotavirus y neumococo (2.ª dosis)',3,0],
 ['Vacunas de los 4 meses y medio','Pentavalente y polio inyectable (3.ª dosis)',4,15],
 ['Vacuna de los 6 meses','Influenza (1.ª dosis)',6,0],
 ['Vacuna de los 7 meses','Influenza (2.ª dosis)',7,0],
 ['Vacunas de los 12 meses','Triple viral, varicela, neumococo y hepatitis A',12,0]
];
const CHILDREN={
 'luna@materna.demo':{
  'Tomás':{vaccines:[...STANDARD,FIVE],carnet:'carne-tomas.jpg',
   growth:[[36,'Peso 14,3 kg · talla 96 cm'],[42,'Peso 15,2 kg · talla 99 cm']],
   visits:[['cita','Tamizaje visual','2026-08-14','09:00','Optometría · cartilla de símbolos','tamizaje-visual-tomas.pdf'],['cita','Consulta de pediatría',-75,'10:00','Revisión por tos de varios días']]},
 },
 'elena@materna.demo':{
  'Leo':{vaccines:[...STANDARD,FIVE,['Vacuna VPH','Virus del papiloma humano (1.ª dosis)',108,0]],carnet:'carne-leo.jpg',
   growth:[[96,'Peso 25,6 kg · talla 127 cm'],[108,'Peso 28,1 kg · talla 133 cm']],
   visits:[['cita','Odontología',-140,'16:00','Limpieza y sellantes'],['vacuna','Vacuna VPH',10,'09:00','Virus del papiloma humano (2.ª dosis)'],['cita','Consulta de optometría',16,'16:00','Revisión por dolor de cabeza al leer']]},
  'Mía':{vaccines:STANDARD,carnet:'carne-mia.jpg',
   growth:[[30,'Peso 12,7 kg · talla 91 cm'],[36,'Peso 13,9 kg · talla 95 cm']],
   visits:[['cita','Consulta de pediatría',-90,'09:00','Control de rutina'],['cita','Odontología',4,'10:00','Primera valoración odontológica']]},
  'Sara':{vaccines:SHORT,carnet:'carne-sara.jpg',
   growth:[[1,'Peso 4,2 kg · talla 54 cm'],[4,'Peso 6,4 kg · talla 62 cm'],[6,'Peso 7,3 kg · talla 65,5 cm']],
   visits:[]}
 }
};
const USERS=[
 ['Daniela Cárdenas','daniela.cardenas@materna.demo','gestante',['Daniela Cárdenas','gestante','1996-07-14']],
 ['Valentina Ortiz','valentina.ortiz@materna.demo','gestante',['Valentina Ortiz','gestante','2001-01-30']],
 ['Paula Andrea Gómez','paula.gomez@materna.demo','cuidadora',['Samuel','infantil','2024-05-19']],
 ['Yuliana Restrepo','yuliana.restrepo@materna.demo','cuidadora',['Isabella','infantil','2021-11-02']],
 ['Marcela Henao','marcela.henao@materna.demo','gestante',['Marcela Henao','gestante','1993-09-08']],
 ['Sandra Milena Zapata','sandra.zapata@materna.demo','cuidadora',['Matías','infantil','2019-03-27']],
 ['Juliana Arango','juliana.arango@materna.demo','gestante',['Juliana Arango','gestante','1999-12-11']],
 ['Carolina Mejía','carolina.mejia@materna.demo','cuidadora',['Emilio','infantil','2025-08-05']]
];
// [email, action, days ago, hour]
const ACTIVITY=[
 ['admin@materna.demo','Creación de contenido',44,'09:12'],['revisor@materna.demo','Contenido publicado',43,'15:40'],
 ['daniela.cardenas@materna.demo','Registro con autorización versión demo-1',41,'20:05'],['daniela.cardenas@materna.demo','Creación de integrante',41,'20:09'],
 ['elena@materna.demo','Carné de vacunación adjuntado',39,'07:31'],['luna@materna.demo','Archivo adjuntado a un registro',37,'18:22'],
 ['paula.gomez@materna.demo','Registro con autorización versión demo-1',35,'12:47'],['paula.gomez@materna.demo','Creación de registro vacuna',35,'12:55'],
 ['valentina.ortiz@materna.demo','Registro con autorización versión demo-1',31,'21:18'],['valentina.ortiz@materna.demo','Actualización de semanas de embarazo',31,'21:20'],
 ['luna@materna.demo','Creación de registro control',29,'08:46'],['yuliana.restrepo@materna.demo','Registro con autorización versión demo-1',27,'10:03'],
 ['yuliana.restrepo@materna.demo','Cambio de EPS de referencia',27,'10:06'],['elena@materna.demo','Creación de registro cita',25,'19:14'],
 ['admin@materna.demo','Asignación de rol revisor',24,'11:30'],['marcela.henao@materna.demo','Registro con autorización versión demo-1',22,'16:52'],
 ['marcela.henao@materna.demo','Creación de registro cita',22,'17:01'],['luna@materna.demo','Cambio de estado de registro',20,'09:15'],
 ['sandra.zapata@materna.demo','Registro con autorización versión demo-1',18,'13:26'],['sandra.zapata@materna.demo','Carné de vacunación adjuntado',18,'13:34'],
 ['elena@materna.demo','Cambio de estado de registro',16,'10:48'],['juliana.arango@materna.demo','Registro con autorización versión demo-1',14,'22:10'],
 ['juliana.arango@materna.demo','Actualización de semanas de embarazo',14,'22:12'],['admin@materna.demo','Creación de contenido',12,'08:40'],
 ['revisor@materna.demo','Contenido publicado',11,'14:05'],['daniela.cardenas@materna.demo','Creación de registro cita',10,'07:58'],
 ['carolina.mejia@materna.demo','Registro con autorización versión demo-1',9,'18:37'],['carolina.mejia@materna.demo','Creación de integrante',9,'18:40'],
 ['luna@materna.demo','Archivo adjuntado a un registro',7,'19:03'],['elena@materna.demo','Creación de registro vacuna',6,'11:22'],
 ['paula.gomez@materna.demo','Creación de registro control',5,'09:47'],['valentina.ortiz@materna.demo','Creación de registro cita',4,'20:31'],
 ['luna@materna.demo','Creación de registro embarazo',3,'07:15'],['yuliana.restrepo@materna.demo','Archivo adjuntado a un registro',2,'15:09'],
 ['elena@materna.demo','Cambio de estado de registro',1,'16:44']
];

export async function seedHistory(db,{today,hash}){
 const userId=async email=>(await db.prepare('SELECT id FROM users WHERE email=?').get(email))?.id;
 const memberOf=async(email,where,arg)=>{const owner=await userId(email);return owner?await db.prepare(`SELECT * FROM members WHERE user_id=? AND ${where}`).get(...(arg===undefined?[owner]:[owner,arg])):null;};
 const addRecord=async(memberId,kind,label,date,time,detail,status)=>{
  const found=await db.prepare('SELECT id FROM records WHERE member_id=? AND label=? AND date=?').get(memberId,label,date);
  if(found)return {id:found.id,created:false};
  const r=await db.prepare('INSERT INTO records(member_id,kind,label,date,time,detail,status) VALUES(?,?,?,?,?,?,?)').run(memberId,kind,label,date,time||null,detail||'',status);
  return {id:Number(r.lastInsertRowid),created:true};
 };
 const attach=async(memberId,recordId,kind,file)=>{
  if(await db.prepare('SELECT id FROM attachments WHERE member_id=? AND name=?').get(memberId,file))return;
  const bytes=readFileSync(new URL(file,FILES)),mime=file.endsWith('.pdf')?'application/pdf':'image/jpeg';
  const a=await db.prepare('INSERT INTO attachments(member_id,record_id,kind,name,mime,size) VALUES(?,?,?,?,?,?)').run(memberId,recordId,kind,file,mime,bytes.length);
  const id=Number(a.lastInsertRowid);
  for(let i=0;i*CHUNK<bytes.length;i++)await db.prepare('INSERT INTO attachment_chunks(attachment_id,seq,data) VALUES(?,?,?)').run(id,i,bytes.subarray(i*CHUNK,(i+1)*CHUNK));
 };
 const statusFor=date=>date<today?'realizada':'programada';

 // Pregnancy timeline of the demo gestante.
 const luna=await memberOf('luna@materna.demo',"type='gestante'");
 if(luna?.gestation_start){
  for(const [kind,label,w,d,time,detail,file] of PREGNANCY){
   const date=weekday(addDays(luna.gestation_start,w*7+d));
   if(kind==='cita'&&date<addMonths(today,-12))continue;
   const r=await addRecord(luna.id,kind,label,date,time,detail,statusFor(date));
   if(file)await attach(luna.id,r.id,'record',file);
  }
  // The course already in the demo becomes session 2, with sessions 1 and 3 three weeks around it.
  const course=await db.prepare("SELECT id,date FROM records WHERE member_id=? AND label='Curso de preparación para la maternidad'").get(luna.id);
  if(course){
   course.date=weekday(course.date);
   await db.prepare("UPDATE records SET label='Curso de preparación para la maternidad · sesión 2',date=?,detail=CASE WHEN detail='' THEN 'Grupo de gestantes' ELSE detail END WHERE id=?").run(course.date,course.id);
   for(const [n,shift] of [[1,-21],[3,21]]){const date=weekday(addDays(course.date,shift));await addRecord(luna.id,'embarazo',`Curso de preparación para la maternidad · sesión ${n}`,date,'14:00','Grupo de gestantes',statusFor(date));}
  }
 }
 // Children: vaccination visits, growth checks, appointments and their vaccination cards.
 for(const [email,kids] of Object.entries(CHILDREN))for(const [name,plan] of Object.entries(kids)){
  const kid=await memberOf(email,'name=?',name);if(!kid)continue;
  for(const [label,detail,months,days] of plan.vaccines){
   const date=addMonths(kid.birth,months,days);
   if(date>addMonths(today,12))continue;
   await addRecord(kid.id,'vacuna',label,date,null,detail,statusFor(date));
  }
  for(const [months,detail] of plan.growth){
   const date=weekday(addMonths(kid.birth,months));
   if(date<today)await addRecord(kid.id,'control','Control de crecimiento y desarrollo',date,'09:00',detail,'realizada');
  }
  for(const [kind,label,when,time,detail,file] of plan.visits){
   const date=weekday(typeof when==='number'?addDays(today,when):when);
   if(kind==='cita'&&date<addMonths(today,-12))continue;
   const r=await addRecord(kid.id,kind,label,date,time,detail,statusFor(date));
   if(file)await attach(kid.id,r.id,'record',file);
  }
  await attach(kid.id,null,'carnet',plan.carnet);
 }
 // Original demo names read as placeholders in the admin list.
 for(const [email,from,to] of [['clara@materna.demo','Clara Demo','Clara Montoya'],['vera@materna.demo','Vera Demo','Vera Cardona']])
  await db.prepare('UPDATE users SET name=? WHERE email=? AND name=?').run(to,email,from);
 // More registered families. Their passwords are random, so nobody can sign in with them.
 for(const [i,[name,email,role,[memberName,type,birth]]] of USERS.entries()){
  if(await userId(email))continue;
  const consent=new Date(utc(today)-(45-i*4)*DAY+13*3600000).toISOString();
  const u=await db.prepare('INSERT INTO users(name,email,password,consent) VALUES(?,?,?,?)').run(name,email,hash(randomBytes(24).toString('hex')),consent);
  const id=Number(u.lastInsertRowid);
  await db.prepare('INSERT OR IGNORE INTO user_roles(user_id,role) VALUES(?,?)').run(id,role);
  await db.prepare('INSERT INTO members(user_id,name,type,birth) VALUES(?,?,?,?)').run(id,memberName,type,birth);
 }
 for(const [email,action,daysAgo,hour] of ACTIVITY){
  const id=await userId(email);if(!id)continue;
  // Hours are Bogotá time (UTC-5); the audit table stores UTC like CURRENT_TIMESTAMP.
  const created=new Date(utc(addDays(today,-daysAgo))+((+hour.slice(0,2)+5)*60+ +hour.slice(3,5))*60000).toISOString().slice(0,19).replace('T',' ');
  if(!await db.prepare('SELECT id FROM audit WHERE user_id=? AND action=? AND created=?').get(id,action,created))
   await db.prepare('INSERT INTO audit(user_id,action,created) VALUES(?,?,?)').run(id,action,created);
 }
}
