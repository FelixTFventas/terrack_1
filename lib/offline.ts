import type { AppData } from './domain';
import type { UsageInput } from './usage-domain';
import { usageSchema } from './usage-validation';

export type QueuedItem={input:UsageInput;status:'pending'|'invalid'|'blocked';error?:string};
export type FieldSnapshot={data:AppData;saved_at:string;items:QueuedItem[]};
export type VaultInfo={id:string;owner:string;company:string;mode:string;label:string};
type VaultRow=VaultInfo&{salt:string;iv:string;ciphertext:string;version:number};
const keys=new Map<string,CryptoKey>();
// Keep the original database/lock identifiers: renaming the app must not hide
// encrypted outboxes or allow old and new tabs to write without the same lock.
const bytes=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const base64=(value:Uint8Array)=>btoa(Array.from(value,b=>String.fromCharCode(b)).join(''));
export const vaultId=(owner:string,company:string,mode:string)=>JSON.stringify([owner,company,mode]);
export async function prepareFieldShell() {
 if(process.env.NODE_ENV==='development')return;
 if(!('serviceWorker' in navigator))throw new Error('Este navegador no permite abrir la aplicación sin conexión.');
 await navigator.serviceWorker.register('/sw.js',{scope:'/'});
 const registration=await navigator.serviceWorker.ready;
 const assets=performance.getEntriesByType('resource').map(entry=>entry.name).filter(value=>{
  const url=new URL(value);
  return url.origin===location.origin&&!url.search&&/\.(js|css|woff2?|svg|png|ico|webmanifest)$/.test(url.pathname);
 });
 await new Promise<void>((resolve,reject)=>{
  const channel=new MessageChannel();
  const timer=setTimeout(()=>{channel.port1.close();reject(new Error('No se terminó de descargar la interfaz. Reintenta con conexión antes de salir al campo.'));},30000);
  channel.port1.onmessage=event=>{
   clearTimeout(timer);channel.port1.close();
   if(event.data?.ok)resolve();else reject(new Error('No fue posible descargar todos los recursos para abrir sin conexión.'));
  };
  registration.active?.postMessage({type:'PREPARE_FIELD_ASSETS',urls:assets},[channel.port2]);
 });
}

function db():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB)return reject(new Error('Este navegador no permite guardar registros sin conexión.'));
  const request=indexedDB.open('terrafleet-fieldwork-v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('vaults',{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(new Error('No se pudo abrir el almacenamiento del dispositivo.'));
 });
}
async function allRows():Promise<VaultRow[]>{
 const database=await db();
 try{return await new Promise((resolve,reject)=>{
  const request=database.transaction('vaults').objectStore('vaults').getAll();
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });}finally{database.close();}
}
async function row(id:string):Promise<VaultRow|undefined>{return (await allRows()).find(v=>v.id===id);}
export async function listVaults():Promise<VaultInfo[]>{
 return (await allRows()).map(({id,owner,company,mode,label})=>({id,owner,company,mode,label}));
}
async function derive(pin:string,salt:Uint8Array) {
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt as BufferSource,iterations:210000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function decrypt(value:VaultRow,key:CryptoKey):Promise<FieldSnapshot>{
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(value.iv),additionalData:new TextEncoder().encode(value.id)},key,bytes(value.ciphertext));
 return JSON.parse(new TextDecoder().decode(decoded));
}
async function encrypt(value:FieldSnapshot,key:CryptoKey,id:string) {
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)},key,new TextEncoder().encode(JSON.stringify(value)));
 return {iv:base64(iv),ciphertext:base64(new Uint8Array(encrypted))};
}
async function write(value:VaultRow,previousVersion:number|null) {
 const database=await db();
 try{await new Promise<void>((resolve,reject)=>{
  const transaction=database.transaction('vaults','readwrite');
  const store=transaction.objectStore('vaults');
  const request=store.get(value.id);
  request.onsuccess=()=>{
   const current=request.result as VaultRow|undefined;
   if((current?.version??null)!==previousVersion){transaction.abort();return;}
   store.put(value);
  };
  transaction.oncomplete=()=>resolve();
  transaction.onerror=()=>reject(new Error('No se pudo guardar. Revisa el espacio disponible del dispositivo.'));
  transaction.onabort=()=>reject(new Error('Otra ventana actualizó los registros. Intenta nuevamente.'));
 });}finally{database.close();}
 window.dispatchEvent(new Event('terrafleet-fieldwork'));
}
export function fieldData(data:AppData):AppData {
 // Never persist financial records, audit, documents or the company's directory.
 return {...data,expenses:[],suppliers:[],files:[],members:[],audit:[],
  maintenance:data.maintenance.map(m=>({...m,estimate_cents:0})),
  settings:{...data.settings,tax_id:'',email:'',phone:''}};
}
export async function enableOffline(data:AppData,mode:string,pin:string) {
 if(!/^\d{6,12}$/.test(pin))throw new Error('Utiliza un PIN de entre 6 y 12 dígitos.');
 const id=vaultId(data.user.id,data.company.id,mode);
 if(await row(id))throw new Error('Ya existe una copia local. Desbloquéala con su PIN para conservar los pendientes.');
 const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pin,salt);
 const snapshot={data:fieldData(data),saved_at:new Date().toISOString(),items:[]};
 await write({id,owner:data.user.id,company:data.company.id,mode,label:`${data.user.email} · ${data.company.name} · ${mode==='live'?'Operación':'Demo'}`,
  salt:base64(salt),...await encrypt(snapshot,key,id),version:1},null);
 keys.set(id,key);
 if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false);
 return id;
}
export async function unlockVault(id:string,pin:string) {
 const value=await row(id);
 if(!value)throw new Error('No existe una copia local para esta cuenta.');
 const key=await derive(pin,bytes(value.salt));
 let snapshot:FieldSnapshot;
 try{snapshot=await decrypt(value,key);}catch{throw new Error('PIN incorrecto o copia local dañada. No se borró ningún registro.');}
 keys.set(id,key);
 return snapshot;
}
export function lockVaults(){keys.clear();}
export async function readVault(id:string):Promise<FieldSnapshot|null> {
 const key=keys.get(id),value=await row(id);
 return key&&value?decrypt(value,key):null;
}
export async function updateVault(id:string,change:(value:FieldSnapshot)=>FieldSnapshot) {
 const operation=async()=>{
  const value=await row(id),key=keys.get(id);
  if(!value||!key)throw new Error('Desbloquea la copia local con tu PIN.');
  const snapshot=change(await decrypt(value,key));
  const label=`${snapshot.data.user.email} · ${snapshot.data.company.name} · ${value.mode==='live'?'Operación':'Demo'}`;
  await write({...value,label,...await encrypt(snapshot,key,id),version:value.version+1},value.version);
  return snapshot;
 };
 // Cross-tab locking plus an IndexedDB compare-and-swap prevents lost queue writes.
 if(navigator.locks)return navigator.locks.request('terrafleet:'+id,operation);
 return operation();
}
export async function cachedFieldData(owner:string,company:string,mode:string) {
 const snapshot=await readVault(vaultId(owner,company,mode));
 if(!snapshot)return null;
 if(Date.parse(snapshot.data.offline_until)<Date.now())throw new Error('La autorización sin conexión venció. Conéctate para renovarla; tus registros siguen guardados.');
 return snapshot.data;
}
export async function queueItem(id:string,input:UsageInput) {
 input=usageSchema.parse(input);
 return updateVault(id,snapshot=>{
  if(Date.parse(snapshot.data.offline_until)<Date.now())throw new Error('Conéctate para renovar tu autorización antes de crear más registros.');
   const existing=snapshot.items.find(item=>item.input.id===input.id);
   if(existing&&JSON.stringify(existing.input)!==JSON.stringify(input))throw new Error('Este registro ya está guardado con otros datos. Cierra el formulario y crea uno nuevo.');
   if(!existing)snapshot.items.push({input,status:'pending'});
  return snapshot;
 });
}
export async function restoreQueue(id:string,raw:unknown) {
 if(!raw||typeof raw!=='object')throw new Error('La copia no es válida.');
 const backup=raw as {company?:string;owner?:string;mode?:string;items?:{input:unknown}[]};
 if(!Array.isArray(backup.items)||backup.items.length>500)throw new Error('La copia debe contener hasta 500 registros.');
 const inputs=backup.items.map(item=>usageSchema.parse(item.input));
 return updateVault(id,snapshot=>{
  const info=JSON.parse(id) as string[];
  if(backup.owner!==snapshot.data.user.id||backup.company!==snapshot.data.company.id||backup.mode!==info[2])
   throw new Error('La copia pertenece a otra cuenta, empresa o espacio.');
  const items=[...snapshot.items];
  for(const input of inputs){
   const existing=items.find(i=>i.input.id===input.id);
   if(existing&&JSON.stringify(existing.input)!==JSON.stringify(input))throw new Error('La copia contiene un identificador con datos diferentes. No se reemplazó nada.');
   if(!existing)items.push({input,status:'pending'});
  }
  return {...snapshot,items};
 });
}
export async function removeLocalVault(id:string) {
 const snapshot=await readVault(id);
 if(!snapshot)throw new Error('Desbloquea la copia antes de eliminarla.');
 if(snapshot.items.length)throw new Error('Hay registros pendientes. Sincronízalos o expórtalos antes de eliminar la copia.');
 const database=await db();
 try{await new Promise<void>((resolve,reject)=>{
  const t=database.transaction('vaults','readwrite');t.objectStore('vaults').delete(id);
  t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);
 });}finally{database.close();keys.delete(id);}
}
