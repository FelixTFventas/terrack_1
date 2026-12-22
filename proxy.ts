import type {NextRequest} from 'next/server';
import {updateSession} from '@/lib/supabase/proxy';
export async function proxy(request:NextRequest){return updateSession(request);}
export const config={matcher:['/api/:path*','/auth/:path*','/login','/superadmin/:path*']};
