import EmbeddedPostgres from 'embedded-postgres';
import postgres from 'postgres';
import {mkdtemp,readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';

export async function freePort(){
 const server=net.createServer();
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;
 await new Promise(resolve=>server.close(resolve));
 return port;
}
export const rootId='11111111-1111-4111-8111-111111111111';
export const userBId='22222222-2222-4222-8222-222222222222';
export const operatorId='33333333-3333-4333-8333-333333333333';
export const otherId='44444444-4444-4444-8444-444444444444';
export const fieldId='55555555-5555-4555-8555-555555555555';
export const platformId='5fdc59ea-68c6-4389-b69e-62d7510d836d';
export async function createPostgres(){
 const base=process.env.LOCALAPPDATA?path.join(process.env.LOCALAPPDATA,'Temp','opencode'):os.tmpdir();
 await mkdir(base,{recursive:true});
 const dir=await mkdtemp(path.join(base,'terrack-test-')),port=await freePort();
 const pg=new EmbeddedPostgres({databaseDir:path.join(dir,'pg'),port,user:'postgres',password:'local-test-password',
  persistent:false,initdbFlags:['--locale=C','--encoding=UTF8'],postgresFlags:['-h','127.0.0.1'],
  onLog:()=>{},onError:()=>{},
 });
 await pg.initialise();await pg.start();
 const url=`postgresql://postgres:local-test-password@127.0.0.1:${port}/postgres`;
 const sql=postgres(url,{prepare:false,max:8,types:{bigint:{to:20,from:[20],serialize:String,parse:Number}}});
 try{
  // Supabase-managed schemas and roles, only for an isolated local test cluster.
  await sql.unsafe(`
   CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,deleted_at timestamptz);
    CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id),factor_type text,status text);
   CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims',true),''),'{}')::jsonb
   $$;
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT (auth.jwt()->>'sub')::uuid$$;
   GRANT USAGE ON SCHEMA auth TO anon,authenticated;
   CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,UNIQUE(bucket_id,name));
   ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
   GRANT USAGE ON SCHEMA storage TO authenticated;
   GRANT SELECT,INSERT,DELETE ON storage.objects TO authenticated;
  `);
  for(const file of ['202612220001_terrack.sql','202612220002_storage.sql','202612230001_platform.sql'])
   await sql.unsafe(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
 }catch(e){await sql.end();await pg.stop();throw e;}
 return {sql,url,dir,async dispose(){await sql.end({timeout:2});await pg.stop();}};
}
export async function asUser(sql,id,email,run,role='terrack_app',claims={}){
 return sql.begin(async tx=>{
  await tx.unsafe("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:id,email,role:'authenticated',...claims})]);
  await tx.unsafe('SET LOCAL ROLE '+role);
  return run(tx);
 });
}
