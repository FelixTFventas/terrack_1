import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {APP_NAME,APP_SLUG,APP_TITLE,EXPORT_FILES} from '../lib/brand.ts';
const source=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('Terrack is the product name and all export filenames use the new brand',()=>{
 assert.equal(APP_NAME,'Terrack');assert.equal(APP_SLUG,'terrack');
 assert.equal(APP_TITLE,'Terrack · Control de maquinaria');
 assert.deepEqual(EXPORT_FILES,{expenses:'gastos-terrack.csv',usage:'uso-y-costos-terrack.csv',pending:'terrack-pendientes.json'});
});
test('installed app keeps its identity and URLs while displaying Terrack',async()=>{
 const manifest=JSON.parse(await source('public/manifest.webmanifest'));
 assert.equal(manifest.name,APP_TITLE);assert.equal(manifest.short_name,APP_NAME);
 assert.equal(manifest.id,'/');assert.equal(manifest.scope,'/');assert.equal(manifest.start_url,'/');
});
test('package metadata and lockfile have the same Terrack name',async()=>{
 const pkg=JSON.parse(await source('package.json')),lock=JSON.parse(await source('package-lock.json'));
 assert.equal(pkg.name,APP_SLUG);assert.equal(lock.name,pkg.name);assert.equal(lock.packages[''].name,pkg.name);
});
test('both installed icon and favicon identify the Terrack track mark',async()=>{
 for(const icon of ['public/favicon.svg','public/app-icon.svg']){
  const svg=await source(icon);
  assert.match(svg,/<title>Terrack<\/title>/);
  assert.match(svg,/#efb513/);assert.match(svg,/#1c2429/);
 }
});
test('service worker replaces old public shells without clearing other caches or offline records',async()=>{
 const handlers={},deleted=[];let claimed=false;
 const self={addEventListener:(name,handler)=>{handlers[name]=handler;},clients:{claim:async()=>{claimed=true;}}};
 const caches={
  keys:async()=>['terrafleet-shell-v1','terrack-shell-v1','terrack-shell-v2','terrack-shell-v3','terrack-shell-v4','another-app-cache'],
  delete:async name=>{deleted.push(name);return true;},
 };
 vm.runInNewContext(await source('public/sw.js'),{self,caches,URL});
 let completion;handlers.activate({waitUntil:p=>{completion=p;}});await completion;
 assert.deepEqual(deleted,['terrafleet-shell-v1','terrack-shell-v1','terrack-shell-v2','terrack-shell-v3']);assert.equal(claimed,true);
});
test('existing encrypted vault identifiers and company selection remain compatible; identity now uses Supabase',async()=>{
 const offline=await source('lib/offline.ts'),gate=await source('components/company-gate.tsx'),server=await source('lib/server.ts');
 assert.ok(offline.includes("indexedDB.open('terrafleet-fieldwork-v1',1)"));
 assert.ok(offline.includes("navigator.locks.request('terrafleet:'+id,operation)"));
 assert.ok(gate.includes("localStorage.getItem('terrafleet-company:'"));
 assert.ok(gate.includes("localStorage.setItem('terrafleet-company:'"));
 assert.ok(server.includes('return dbContext().user'));
 assert.ok(!server.includes("userId:'local-preview'"));assert.ok(!server.includes("'x-terrafleet-gateway-secret'"));
 assert.ok((await source('lib/database.ts')).includes('supabase.auth.getUser()'));
});
test('user guides identify Terrack instead of the former product name',async()=>{
 assert.ok((await source('README.md')).startsWith('# Terrack'));
 assert.ok((await source('INICIO_RAPIDO.md')).startsWith('# Terrack'));
 assert.ok((await source('IMPLEMENTACION.md')).startsWith('# Terrack'));
});
