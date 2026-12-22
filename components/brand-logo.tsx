/** The T combines a crossbar with the tread of a machine's track. */
export function BrandLogo({tagline=false}:{tagline?:boolean}){
 return <>
  <svg className="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
   <rect width="64" height="64" rx="15" fill="#1c2429"/>
   <path d="M12 15h40v10H37v26H27V25H12z" fill="#efb513"/>
   <path d="M29 31h6v3h-6zm0 7h6v3h-6zm0 7h6v3h-6z" fill="#1c2429"/>
  </svg>
  <span className="brand-wordmark">Ter<span className="brand-accent">rack</span>{tagline&&<small>CONTROL DE MAQUINARIA</small>}</span>
 </>;
}
