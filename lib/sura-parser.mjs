import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
export const SURA_SOURCES=[
 {id:'maternas',name:'IPS básicas para consulta de maternas',url:'https://comunicaciones.segurossura.com.co/MercadeoPersonas/MAILS/documentos/DirectorioMaternas.pdf',service:'Consulta materna'},
 {id:'urgencias',name:'IPS con urgencias para maternas',url:'https://comunicaciones.segurossura.com.co/MercadeoPersonas/MAILS/documentos/DirectorioMaternasUrgencias.pdf',service:'Urgencias maternas'}
];
export async function parseDirectoryPdf(bytes,source){
 const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true,isEvalSupported:false,verbosity:0});
 const doc=await task.promise,sites=[];
 try{
 for(let pageNo=1;pageNo<=doc.numPages;pageNo++){
  const page=await doc.getPage(pageNo),content=await page.getTextContent();
  const items=content.items.filter(i=>i.str?.trim());
  // Only accept a recognized table; an upstream redesign must not produce invented rows.
  if(!items.some(i=>i.str.toLowerCase()==='municipio')||!items.some(i=>i.str.toLowerCase()==='ips'))continue;
  let city='',row=null;
  const save=()=>{if(row&&city==='Medellín'){
    if(!row.name||!row.address||!/[0-9]/.test(row.address))throw Error('Unrecognized SURA row');
    sites.push({...row,id:source.id+'-'+pageNo+'-'+sites.length,city,service:source.service,source:source.name,url:source.url+'#page='+pageNo,page:pageNo,plan:/\bPAC\b/i.test(row.name)?'PAC: confirmar afiliación y cobertura':'Confirmar cobertura con EPS SURA'});
  }row=null;};
  for(const item of items){
   const s=item.str.trim(),x=item.transform[4];
   if(x<130){save();city=s==='Medellín'?'Medellín':'';continue;}
   if(!city)continue;
   if(x>=130&&x<290){
    if(row?.address)save();
    row ||= {name:'',address:'',phone:'',obstetricEmergencies:false,deliveries:false};
    row.name+=(row.name?' ':'')+s;
   }else if(row&&x>=290&&x<450){row.address+=(row.address?' ':'')+s;}
   else if(row&&source.id==='maternas'&&x>=450){row.phone+=(row.phone?' ':'')+s;}
   else if(row&&source.id==='urgencias'&&x>=450&&x<520){row.obstetricEmergencies=/^s[ií]$/i.test(s);}
   else if(row&&source.id==='urgencias'&&x>=520){row.deliveries=/^s[ií]$/i.test(s);}
  }
  save();
 }
 if(sites.length<(source.id==='maternas'?10:2)||sites.length>150)throw Error('Unexpected SURA directory size');
 return sites;
 }finally{await task.destroy();}
}
