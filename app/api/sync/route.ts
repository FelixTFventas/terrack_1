import { z } from 'zod';
import {apiRoute} from '@/lib/database';
import { actor,space,safeOrigin,errorResponse,AppError } from '@/lib/server';
import { syncItem,type SyncResult } from '@/lib/usage-server';
export const dynamic='force-dynamic';

export const POST=apiRoute(async function POST(req:Request) {
 try {
  safeOrigin(req);
  const a=await actor();
  const body=z.object({workspace:z.enum(['live','demo']),items:z.array(z.unknown()).min(1).max(30)}).parse(await req.json());
  const ws=await space(a,body.workspace);
  const results:SyncResult[]=[];
  // Ordered, independent transactions: one conflict must not lose the other days.
  for(const raw of body.items) {
   try{results.push(await syncItem(a,ws,raw));}
   catch(e){
    if(!(e instanceof AppError)&&!(e instanceof Error&&e.name==='ZodError'))throw e;
    const response=errorResponse(e);
    const message=await response.json() as {error:string};
    results.push({id:typeof raw==='object'&&raw!==null&&'id' in raw?String(raw.id):'',status:e instanceof AppError&&e.status===403?'blocked':'invalid',error:message.error});
   }
  }
  return Response.json({results},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e);}
});
