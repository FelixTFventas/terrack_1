import {apiRoute} from '@/lib/database';
import {isPlatformAdmin,AppError} from '@/lib/server';
import {platformSession} from '@/lib/platform-server';
export const dynamic='force-dynamic';
export const GET=apiRoute(async()=>{
 if(!await isPlatformAdmin())throw new AppError('Tu cuenta no tiene permisos de plataforma.',403);
 const {user,assurance}=platformSession();
 return Response.json({user:{id:user.userId,email:user.email},requires_mfa:!assurance?.fresh,
  has_factor:assurance?.hasVerifiedTotp||false,expires_at:assurance?.expiresAt||null});
},{verifyClaims:true});
