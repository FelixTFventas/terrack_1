import {z} from 'zod';
import {apiRoute} from '@/lib/database';
import {platformResult,requirePlatform} from '@/lib/platform-server';
export const dynamic='force-dynamic';
export const GET=apiRoute(async(_req:Request,{params}:{params:Promise<{id:string}>})=>{
 await requirePlatform();
 const {id}=z.object({id:z.string().min(1).max(100)}).parse(await params);
 return Response.json(await platformResult('SELECT private.platform_company(?) result',id));
},{verifyClaims:true});
