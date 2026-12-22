import { z } from 'zod';
import {apiRoute} from '@/lib/database';
import { identity,companiesFor,isPlatformAdmin,database,statement,uid,now,safeOrigin,errorResponse,AppError } from '@/lib/server';
export const dynamic='force-dynamic';

export const GET=apiRoute(async function GET() {
 try {
  const user=await identity();
  return Response.json({user:{id:user.userId,email:user.email,name:user.displayName},companies:await companiesFor(user),platform_admin:await isPlatformAdmin()},{headers:{'Cache-Control':'no-store'}});
 } catch(e){return errorResponse(e);}
});

export const POST=apiRoute(async function POST(req:Request) {
 try {
  safeOrigin(req);
  const user=await identity();
  if(await isPlatformAdmin())throw new AppError('La cuenta de superadmin es exclusiva para gestionar la plataforma.',403);
  const {name}=z.object({name:z.string().trim().min(2).max(150)}).parse(await req.json());
  // Company creation is intentionally independent of invitations to other companies.
  // A small per-owner limit prevents accidental repeated onboarding requests.
  if((await companiesFor(user)).length>=20)throw new AppError('Contacta al administrador de la plataforma para crear más empresas.');
  const id=uid(),created=now();
  await database().batch([
   statement('INSERT INTO companies(id,name,created_by,created_at) VALUES(?,?,?,?)',id,name,user.userId,created),
   statement('INSERT INTO company_spaces(id,company_id,mode) VALUES(?,?,?), (?,?,?)',id+':live',id,'live',id+':demo',id,'demo'),
   statement("INSERT INTO members(id,user_id,email,name,role,active,company_id) VALUES(?,?,?,?,'admin',1,?)",uid(),user.userId,user.email,user.displayName,id),
  ]);
  return Response.json({id,name,role:'admin'},{status:201,headers:{'Cache-Control':'no-store'}});
 } catch(e){return errorResponse(e);}
});
