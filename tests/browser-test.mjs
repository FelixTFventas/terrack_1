import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createWorker,rootIdentity} from './worker-fixture.mjs';

const {mf}=await createWorker();
const assets=path.resolve('dist/client');
let identity={...rootIdentity};
const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+req.headers.host);
  const file=path.resolve(assets,'.'+decodeURIComponent(url.pathname));
  if(file.startsWith(assets+path.sep)){
   const info=await fs.stat(file).catch(()=>null);
   if(info?.isFile()){
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});
    res.end(await fs.readFile(file));return;
   }
  }
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const body=Buffer.concat(chunks);
  const response=await mf.dispatchFetch(url.toString(),{
   method:req.method,headers:{...req.headers,...identity},
   ...(body.length?{body}:{}),
  });
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){console.error('Browser fixture:',e);res.writeHead(500);res.end('Fixture error');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
const page=await context.newPage(),errors=[];
await fs.mkdir('test-results',{recursive:true});
page.on('pageerror',e=>errors.push(e.message));
let checks=0;
const check=(value,label)=>{assert.ok(value,label);console.log('PASS',label);checks++;};
async function api(url,body,company){
 const response=await mf.dispatchFetch(origin+url,{method:body?'POST':'GET',headers:{...rootIdentity,'content-type':'application/json',...company?{'x-company-id':company}:{}},...body?{body:JSON.stringify(body)}:{}});
 const data=await response.json();assert.ok(response.ok,JSON.stringify(data));return data;
}
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-2);const workDate=d.toISOString().slice(0,10);
try{
 await page.goto(origin);
 assert.equal(await page.title(),'Terrack · Control de maquinaria');
 check((await page.locator('.access-brand').innerText()).trim()==='Terrack','access screen and browser title display Terrack');
 const manifest=await page.evaluate(async()=>await (await fetch('/manifest.webmanifest')).json());
 check(manifest.short_name==='Terrack'&&manifest.name==='Terrack · Control de maquinaria'&&manifest.id==='/','installed application is named Terrack without changing its identity');
 await page.evaluate(async()=>{
  await (await caches.open('terrafleet-shell-v1')).put('/previous-brand',new Response('previous public shell'));
  await (await caches.open('another-app-cache')).put('/unrelated',new Response('keep'));
 });
 await page.getByLabel('Nombre de la empresa').fill('Empresa de campo');
 await page.getByRole('button',{name:'Crear espacio privado'}).click();
 await page.getByRole('heading',{name:'Resumen general'}).waitFor();
 check(true,'company onboarding works on a mobile viewport');
 const companies=await api('/api/companies'),company=companies.companies[0].id;
 check(await page.getByRole('link',{name:'Terrack, inicio',exact:true}).count()===1,'workspace navigation uses the Terrack logo and accessible name');
 check(await page.evaluate(company=>localStorage.getItem('terrafleet-company:root-test')===company,company),'company selection keeps its existing storage key');
 await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
 await page.getByRole('navigation').getByRole('link',{name:'Reportes',exact:true}).click();
 const reportDownloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Exportar uso y costos',exact:true}).click();
 check((await reportDownloadPromise).suggestedFilename()==='uso-y-costos-terrack.csv','usage report downloads with the Terrack filename');
 await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
 await page.getByRole('navigation').getByRole('link',{name:'Gastos',exact:true}).click();
 const expenseDownloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Exportar gastos',exact:true}).click();
 check((await expenseDownloadPromise).suggestedFilename()==='gastos-terrack.csv','expense export downloads with the Terrack filename');
 await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
 await page.getByRole('navigation').getByRole('link',{name:'Maquinaria',exact:true}).click();
 await page.getByRole('button',{name:'Nueva máquina',exact:true}).click();
 const image=Buffer.from(await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=200;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#efb513';ctx.fillRect(0,0,320,200);ctx.fillStyle='#233038';ctx.fillRect(40,70,200,95);
  return canvas.toDataURL('image/png').split(',')[1];
 }),'base64');
 const photoPicker=page.getByLabel('Seleccionar foto de la máquina',{exact:true});
 await photoPicker.setInputFiles({name:'unsafe.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
 await page.getByRole('alert').filter({hasText:'imagen JPG, PNG o WEBP válida'}).waitFor();
 check(true,'photo picker rejects unsupported formats before saving');
 await photoPicker.setInputFiles({name:'machine.png',mimeType:'image/png',buffer:image});
 await page.getByRole('img',{name:'Vista previa de la foto de la máquina',exact:true}).waitFor();
 check(await page.getByLabel('Tomar foto de la máquina',{exact:true}).getAttribute('capture')==='environment','machine form offers a private preview and rear-camera capture');
 await page.getByLabel('Código interno *',{exact:true}).fill('CAMPO-01');
 await page.getByLabel('Nombre del equipo *',{exact:true}).fill('Compactador sin horómetro');
 await page.getByLabel('Marca *',{exact:true}).fill('BOMAG');
 await page.getByLabel('Modelo *',{exact:true}).fill('BW211');
 await page.getByLabel(/^Control de horas/).selectOption('manual');
 await page.getByLabel('Horas acumuladas iniciales',{exact:true}).fill('100');
 let failPhotoOnce=true;
 await page.route('**/api/machines/*/photo',async route=>{
  if(failPhotoOnce){failPhotoOnce=false;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Fallo temporal de prueba'})});}
  else await route.continue();
 });
 await page.getByRole('dialog').getByRole('button',{name:'Agregar máquina',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'La máquina está guardada'}).waitFor();
 check((await api('/api/data?workspace=live',null,company)).machines.length===1,'failed photo upload preserves the saved machine');
 await page.getByRole('dialog').getByRole('button',{name:'Agregar máquina',exact:true}).click();
 await page.getByRole('button',{name:'Compactador sin horómetro',exact:true}).waitFor();
 await page.getByRole('img',{name:'Foto de Compactador sin horómetro',exact:true}).waitFor();
 check((await api('/api/data?workspace=live',null,company)).machines.length===1,'retry uploads the photo without duplicating the machine');
 check(true,'machine form supports equipment without a meter and a primary photo');
 await page.getByRole('button',{name:'Compactador sin horómetro',exact:true}).click();
 await page.getByRole('dialog').getByRole('img',{name:'Foto de Compactador sin horómetro',exact:true}).waitFor();
 check(true,'photo is visible in the machine card and detail');
 await page.getByRole('dialog').getByRole('button',{name:'Editar',exact:true}).click();
 await page.getByRole('button',{name:'Quitar foto',exact:true}).click();
 await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await page.getByRole('img',{name:'Foto de Compactador sin horómetro',exact:true}).waitFor({state:'detached'});
 check((await api('/api/data?workspace=live',null,company)).machines[0].photo_id===null,'removing a photo restores the default illustration');
 await page.getByRole('button',{name:'Compactador sin horómetro',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Editar',exact:true}).click();
 await page.getByLabel('Tomar foto de la máquina',{exact:true}).setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:image});
 await page.getByRole('img',{name:'Vista previa de la foto de la máquina',exact:true}).waitFor();
 await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await page.getByRole('img',{name:'Foto de Compactador sin horómetro',exact:true}).waitFor();
 check(true,'photo can be added again while editing an existing machine');
 await api('/api/action',{workspace:'live',action:'save_member',payload:{email:'field@example.com',name:'Operario de campo',role:'operator'}},company);
 const data=await api('/api/data?workspace=live',null,company),machine=data.machines[0],member=data.members.find(m=>m.email==='field@example.com');
 await page.getByRole('button',{name:'Compactador sin horómetro',exact:true}).click();
 // Reloading the directory reflects the invitation created by the fixture.
 await page.getByRole('button',{name:'Cerrar ventana',exact:true}).click();
 await page.reload();
 await page.getByRole('button',{name:'Compactador sin horómetro',exact:true}).click();
 await page.getByRole('button',{name:'Asignar máquina',exact:true}).click();
 await page.getByRole('button',{name:'Retirar acceso',exact:true}).waitFor();
 check(true,'administrator assigns an operator from the machine detail');
 identity={...rootIdentity,'oai-authenticated-user-id':'field-user','oai-authenticated-user-email':'field@example.com'};
 await page.goto(origin);
 await page.getByRole('heading',{name:'Jornadas y uso',exact:true}).waitFor();
 check(await page.getByRole('heading',{name:'Compactador sin horómetro',exact:true}).count()===1,'operator starts on the assigned machine field screen');
 await page.getByRole('img',{name:'Foto de Compactador sin horómetro',exact:true}).waitFor();
 check(true,'assigned operator can see the private photo in the field screen');
 await page.getByRole('button',{name:'Preparar / desbloquear sin conexión',exact:true}).click();
 await page.getByLabel('PIN local',{exact:true}).fill('741852');
 await page.getByRole('button',{name:'Preparar dispositivo',exact:true}).click();
 await page.getByRole('button',{name:'Actualizar copia de campo',exact:true}).waitFor();
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 check(true,'field vault and application service worker are prepared');
 await context.setOffline(true);
 await page.getByRole('button',{name:'Registrar jornada',exact:true}).click();
 await page.getByLabel('Fecha de la jornada',{exact:true}).fill(workDate);
 await page.getByLabel('Obra / ubicación',{exact:true}).fill('Frente sin señal');
 await page.getByLabel('Trabajo realizado / observaciones',{exact:true}).fill('Compactación offline de prueba');
 await page.getByRole('button',{name:'Guardar y sincronizar',exact:true}).click();
 await page.getByRole('heading',{name:'Guardados en este dispositivo',exact:true}).waitFor();
 check(true,'shift is saved without a network connection');
 const stored=await page.evaluate(async()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('terrafleet-fieldwork-v1',1);
  request.onsuccess=()=>{const db=request.result;const read=db.transaction('vaults').objectStore('vaults').getAll();read.onsuccess=()=>{resolve(JSON.stringify(read.result));db.close();};read.onerror=()=>reject(read.error);};
 }));
 check(!stored.includes('Compactación offline de prueba')&&!stored.includes('Frente sin señal')&&stored.includes('ciphertext'),'device stores encrypted field data and outbox, not plaintext records');
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Respaldar pendientes',exact:true}).click();
 const download=await downloadPromise;
 check(download.suggestedFilename()==='terrack-pendientes.json','offline backup downloads with the Terrack filename');
 const backup=JSON.parse(await fs.readFile(await download.path(),'utf8'));
 check(backup.owner==='field-user'&&backup.company===company&&backup.mode==='live'&&backup.items.length===1,'pending backup includes its account, company and workspace');
 await page.locator('input[type="file"]').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await page.getByRole('status').filter({hasText:'Copia restaurada'}).waitFor();
 check(await page.locator('.field-pending-row').count()===1,'restoring the same offline backup does not duplicate the outbox');
 await page.locator('input[type="file"]').setInputFiles({name:'wrong-account.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...backup,owner:'someone-else'}))});
 await page.getByRole('status').filter({hasText:'otra cuenta'}).waitFor();
 check(await page.locator('.field-pending-row').count()===1,'backup from another account is rejected without changing pending records');
 await page.reload();
 await page.getByRole('heading',{name:'Continúa en campo',exact:true}).waitFor();
 const vaultOption=page.getByRole('combobox').locator('option').nth(1);
 await page.getByRole('combobox').selectOption(await vaultOption.getAttribute('value'));
 await page.getByLabel('PIN del dispositivo',{exact:true}).fill('000000');
 await page.getByRole('button',{name:'Desbloquear',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'PIN incorrecto'}).waitFor();
 check(true,'incorrect offline PIN cannot unlock another account snapshot');
 await page.getByLabel('PIN del dispositivo',{exact:true}).fill('741852');
 await page.getByRole('button',{name:'Desbloquear',exact:true}).click();
 await page.getByRole('heading',{name:'Guardados en este dispositivo',exact:true}).waitFor();
 check(true,'offline navigation reload preserves the pending shift');
 await context.setOffline(false);
 await page.getByRole('heading',{name:'Guardados en este dispositivo',exact:true}).waitFor({state:'detached'});
 await page.getByText('108 h',{exact:true}).waitFor();
 const result=await api('/api/data?workspace=live',null,company);
 check(result.usage_logs.filter(l=>l.kind==='usage'&&l.status==='accepted').length===1&&result.machines[0].hours===108,'reconnection synchronizes exactly one shift and updates the counter');
 const cachePaths=await page.evaluate(async()=>{
  const paths=[];for(const name of await caches.keys())for(const request of await (await caches.open(name)).keys())paths.push(new URL(request.url).pathname);return paths;
 });
 check(cachePaths.includes('/')&&!cachePaths.some(p=>p.startsWith('/api/')||p.includes('signin')),'service worker caches only shell and assets, not identities or APIs');
 const cacheNames=await page.evaluate(async()=>await caches.keys());
 check(cacheNames.includes('terrack-shell-v2')&&!cacheNames.includes('terrafleet-shell-v1')&&cacheNames.includes('another-app-cache'),'brand update replaces only old public shells and keeps unrelated caches');
 check((await page.locator('.app-footer').innerText()).includes('Terrack'),'field screen footer also displays Terrack');
 await page.screenshot({path:'test-results/fieldwork-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
 await page.getByRole('button',{name:'Bloquear y cambiar empresa',exact:true}).click();
 await page.getByRole('heading',{name:'Selecciona tu empresa',exact:true}).waitFor();
 check(true,'device access can be locked without deleting queued data');
 check(errors.length===0,'no uncaught browser errors: '+errors.join('; '));
 await fs.mkdir('test-results',{recursive:true});
 await page.screenshot({path:'test-results/company-access-mobile.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1000});
 await page.screenshot({path:'test-results/terrack-access-desktop.png',fullPage:true});
 console.log('Completed '+checks+' mobile browser checks.');
}catch(e){
 await fs.mkdir('test-results',{recursive:true});
 await page.screenshot({path:'test-results/browser-failure.png',fullPage:true}).catch(()=>{});
 throw e;
}finally{
 await context.close();await browser.close();await mf.dispose();
 await new Promise(resolve=>server.close(resolve));
}
