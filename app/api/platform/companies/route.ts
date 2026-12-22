import {z} from 'zod';
import {apiRoute} from '@/lib/database';
import {platformResult,requirePlatform} from '@/lib/platform-server';
import {safeOrigin} from '@/lib/server';
export const dynamic='force-dynamic';
export const GET=apiRoute(async(req:Request)=>{
 await requirePlatform();
 const params=new URL(req.url).searchParams;
 const q=z.object({q:z.string().max(150),status:z.enum(['all','active','suspended','trashed']),
  offset:z.coerce.number().int().min(0).max(100000)}).parse({q:params.get('q')||'',status:params.get('status')||'all',offset:params.get('offset')||0});
 return Response.json(await platformResult('SELECT private.platform_companies(?,?,?) result',q.q,q.status,q.offset));
},{verifyClaims:true});
export const POST=apiRoute(async(req:Request)=>{
 safeOrigin(req);await requirePlatform();
 const body=z.object({id:z.string().min(1).max(100),operation:z.enum(['suspend','reactivate','trash','restore']),
  version:z.number().int().nonnegative(),reason:z.string().trim().min(10).max(1000),
  confirmation:z.string().max(150).default('')}).parse(await req.json());
 return Response.json({company:await platformResult('SELECT private.platform_transition(?,?,?,?,?) result',
  body.id,body.operation,body.version,body.reason,body.confirmation)});
},{verifyClaims:true});
