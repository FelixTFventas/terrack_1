export type PlatformStatus='active'|'suspended'|'trashed';
export type PlatformCompany={
 id:string;name:string;created_at:string;status:PlatformStatus;version:number;reason:string;
 updated_at:string;trashed_at:string|null;retention_until:string|null;members:number;machines:number;
};
export type PlatformMember={id:string;name:string;email:string;role:string;active:number};
export type PlatformDetail={company:PlatformCompany;members:PlatformMember[]};
export type PlatformListing={items:PlatformCompany[];total:number;counts:Record<PlatformStatus,number>};
export type PlatformAudit={id:string;actor_email:string;company_id:string|null;action:string;reason:string;details:Record<string,unknown>;created_at:string};
export const PLATFORM_STATUS:Record<PlatformStatus,string>={active:'Activa',suspended:'Suspendida',trashed:'En papelera'};
export const PLATFORM_ACTION:Record<string,string>={
 suspend:'Suspender',reactivate:'Reactivar',trash:'Enviar a papelera',restore:'Restaurar',recovery:'Enviar recuperación',
 view_company:'Consulta de gestión',recovery_requested:'Recuperación solicitada',recovery_sent:'Envío aceptado',
 recovery_unconfirmed:'Envío sin confirmar',bootstrap_superadmin:'Alta de superadmin',
};
