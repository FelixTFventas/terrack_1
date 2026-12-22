'use client';
import {createContext,useContext} from 'react';
import type {AppData} from '@/lib/domain';
export type ModalState={kind:string;record?:any;extra?:any}|null;
export type FleetContextValue={data:AppData;page:string;workspace:string;period:string;from:string;to:string;setPeriod:(s:string)=>void;setFrom:(s:string)=>void;setTo:(s:string)=>void;go:(page:string,id?:string)=>void;open:(kind:string,record?:any,extra?:any)=>void;close:()=>void;mutate:(action:string,payload:unknown)=>Promise<{id:string}>;reload:()=>Promise<void>;notify:(message:string,error?:boolean)=>void;setWorkspace:(s:string)=>void};
export const FleetContext=createContext<FleetContextValue|null>(null);
export function useFleet(){const c=useContext(FleetContext);if(!c)throw new Error('Falta el contexto de la aplicación');return c;}
export function downloadCsv(name:string,text:string){const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
