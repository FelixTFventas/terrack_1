import { z } from 'zod';
import {apiRoute} from '@/lib/database';
import { actor,space,safeOrigin,errorResponse } from '@/lib/server';
import { reviewUsage } from '@/lib/usage-server';
export const POST=apiRoute(async function POST(req:Request){
 try{
  safeOrigin(req);const a=await actor();
  const body=z.object({workspace:z.enum(['live','demo']),id:z.string().uuid(),decision:z.enum(['accept','reject']),reason:z.string().trim().min(5).max(2000)}).parse(await req.json());
  await reviewUsage(a,await space(a,body.workspace),body.id,body.decision,body.reason);
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e);}
});
