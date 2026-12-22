import { actor,space,loadData,errorResponse } from '@/lib/server';
import { ensureDemo } from '@/lib/seed';
import {apiRoute} from '@/lib/database';
export const dynamic='force-dynamic';
export const GET=apiRoute(async function GET(req:Request){try{const a=await actor();const mode=new URL(req.url).searchParams.get('workspace')||'live';const ws=await space(a,mode);if(mode==='demo')await ensureDemo(ws);return Response.json(await loadData(ws,a),{headers:{'Cache-Control':'no-store'}});}catch(e){return errorResponse(e);}});
