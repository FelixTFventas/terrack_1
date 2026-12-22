import {spawn} from 'node:child_process';
// Auth/Storage mock uses a fixed port: intentionally sequential, never parallel.
for(const file of ['supabase-api.test.mjs','platform-api.test.mjs','supabase-browser.test.mjs','platform-browser.test.mjs']){
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['--experimental-strip-types','tests/'+file],{stdio:'inherit'});
  child.once('error',reject);child.once('exit',code=>resolve(code??1));
 });
 if(code){process.exitCode=code;break;}
}
