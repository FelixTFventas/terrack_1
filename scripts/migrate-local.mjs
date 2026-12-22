import {spawnSync} from 'node:child_process';
import {access,cp} from 'node:fs/promises';
try{await access('dist/server/wrangler.json');}catch{throw new Error('Construye primero la aplicación con npm run build.');}
// Wrangler resolves migrations relative to its generated configuration.
await cp('drizzle','dist/server/drizzle',{recursive:true});
const result=spawnSync(process.execPath,[
 '--import','./scripts/sites-env.mjs','./node_modules/wrangler/bin/wrangler.js',
 'd1','migrations','apply','DB','--local','--config','dist/server/wrangler.json',
 '--persist-to','.wrangler/state',
],{stdio:'inherit'});
if(result.error)throw result.error;
process.exit(result.status??1);
