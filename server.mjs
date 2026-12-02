import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
mkdirSync('data',{recursive:true});
const {default:handler}=await import('./lib/handler.mjs');
http.createServer((req,res)=>{
 if(req.url.startsWith('/api/'))return handler(req,res);
 const files={'/':'index.html','/app.js':'app.js','/pregnancy.js':'pregnancy.js','/style.css':'style.css','/logo.svg':'logo.svg'};
 const filename=files[req.url.split('?')[0]];
 if(!filename){res.writeHead(404);return res.end('No encontrada')}
 res.setHeader('Content-Type',filename.endsWith('svg')?'image/svg+xml':filename.endsWith('js')?'text/javascript':filename.endsWith('css')?'text/css':'text/html');
 res.end(readFileSync('./public/'+filename));
}).listen(Number(process.env.PORT||4174),'127.0.0.1',()=>console.log('Materna nueva: http://127.0.0.1:4174'));

