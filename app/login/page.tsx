import {Suspense} from 'react';
import {AuthForm} from '@/components/auth-form';
export const metadata={title:'Acceso · Terrack',robots:{index:false,follow:false}};
export default function LoginPage(){return <Suspense fallback={<main className="access-panel">Preparando acceso…</main>}><AuthForm/></Suspense>;}
