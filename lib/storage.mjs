import {createClient} from '@libsql/client';
const cloud=process.env.TURSO_DATABASE_URL;
if(process.env.VERCEL&&!cloud)throw new Error('Falta configurar la base de datos persistente.');
const client=createClient({url:cloud||'file:./data/demo.db',authToken:process.env.TURSO_AUTH_TOKEN});
export const db={
 async exec(sql){await client.executeMultiple(sql)},
 prepare(sql){return {
  async get(...args){return (await client.execute({sql,args})).rows[0]},
  async all(...args){return (await client.execute({sql,args})).rows},
  async run(...args){const r=await client.execute({sql,args});return {lastInsertRowid:r.lastInsertRowid,rowsAffected:r.rowsAffected}}
 }}
};
