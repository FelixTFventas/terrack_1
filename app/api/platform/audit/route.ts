import {z} from 'zod';
import {apiRoute} from '@/lib/database';
import {platformResult,requirePlatform} from '@/lib/platform-server';
export const dynamic='force-dynamic';
export const GET=apiRoute(async(req:Request)=>{
 await requirePlatform();
 const params=new URL(req.url).searchParams;
 const cid=z.string().min(1).max(100).nullable().parse(params.get('company'));
 const offset=z.coerce.number().int().min(0).max(100000).parse(params.get('offset')||0);
 return Response.json(await platformResult('SELECT private.platform_audit_list(?,?) result',cid,offset));
},{verifyClaims:true});
