'use client';
import {useState,useEffect,useCallback,useRef} from 'react';
import {LayoutDashboard,Tractor,Receipt,UsersRound,Wrench,ChartNoAxesCombined,Settings2,Search,Bell,Plus,ChevronRight,Menu,X,CheckCircle2,AlertCircle,ShieldCheck,ChevronDown,Layers,ArrowUpRight,LoaderCircle,Clock3,LogOut} from 'lucide-react';
import {FleetContext,type ModalState} from './fleet-context';
import {Dashboard,MachinesView,ExpensesView,SuppliersView,MaintenanceView,SettingsView,PeriodPicker} from './fleet-views';
import {UsageReports} from './usage-reports';
import {ModalHost} from './fleet-forms';
import {Button} from './fleet-ui';
import {CompanyGate,type CompanySession} from './company-gate';
import {FieldworkProvider,UsageView} from './fieldwork';
import {cachedFieldData,lockVaults} from '@/lib/offline';
import {alertsFor,today,type AppData} from '@/lib/domain';
import {APP_NAME} from '@/lib/brand';
import {BrandLogo} from './brand-logo';

const NAV=[
 {id:'dashboard',name:'Panel general',icon:LayoutDashboard},
 {id:'machines',name:'Maquinaria',icon:Tractor},
 {id:'usage',name:'Jornadas y uso',icon:Clock3},
 {id:'expenses',name:'Gastos',icon:Receipt},
 {id:'suppliers',name:'Proveedores',icon:UsersRound},
 {id:'maintenance',name:'Mantenimiento',icon:Wrench},
 {id:'reports',name:'Reportes',icon:ChartNoAxesCombined},
 {id:'settings',name:'Configuración',icon:Settings2},
];
const DESCRIPTIONS:Record<string,string>={
 dashboard:'Tu operación de un vistazo. Cada máquina, cada movimiento.',
 machines:'Toda tu flota, organizada y bajo control.',
 usage:'Registra el trabajo de tus equipos, con o sin conexión.',
 expenses:'Cada gasto tiene una máquina y una historia.',
 suppliers:'Las personas y empresas que mantienen tu operación.',
 maintenance:'Anticípate a las fallas. Mantén tu operación en marcha.',
 reports:'Convierte los datos de tu operación en mejores decisiones.',
 settings:'Un espacio que se adapta a tu empresa.',
};
export default function FleetApp(){
 return <CompanyGate>{(session,onSwitch)=><FleetWorkspace key={session.ownerId+session.companyId} session={session} onSwitch={onSwitch}/>}</CompanyGate>;
}

function FleetWorkspace({session,onSwitch}:{session:CompanySession;onSwitch:()=>void}){
 const [data,setData]=useState<AppData|null>(session.initialData||null);
 const [ws,setWs]=useState(session.initialData?.workspace.endsWith('demo')?'demo':'live');
 const [page,setPage]=useState(session.initialData?.user.role==='operator'?'usage':'dashboard');
 const [modal,setModal]=useState<ModalState>(null),[error,setError]=useState('');
 const [toast,setToast]=useState<{text:string;error?:boolean}|null>(null);
 const [menu,setMenu]=useState(false),[search,setSearch]=useState(''),[offline,setOffline]=useState(false);
 const [period,setPeriod]=useState('month'),[customFrom,setFrom]=useState(today().slice(0,7)+'-01'),[customTo,setTo]=useState(today());
 const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null),requestSeq=useRef(0);
 const close=useCallback(()=>setModal(null),[]);
 const notify=useCallback((text:string,error=false)=>{
  setToast({text,error});if(toastTimer.current)clearTimeout(toastTimer.current);
  toastTimer.current=setTimeout(()=>setToast(null),5500);
 },[]);
 useEffect(()=>{
  const hash=()=>{const p=window.location.hash.slice(1);if(NAV.some(n=>n.id===p))setPage(p);};
  hash();window.addEventListener('hashchange',hash);
  return()=>{window.removeEventListener('hashchange',hash);if(toastTimer.current)clearTimeout(toastTimer.current);};
 },[]);
 const reload=useCallback(async()=>{
  const seq=++requestSeq.current;
  try{
   const r=await fetch('/api/data?workspace='+ws,{cache:'no-store',headers:{'x-company-id':session.companyId}});
   const j=await r.json() as AppData&{error?:string};
   if(!r.ok){
    if([401,403,410,423].includes(r.status)){lockVaults();if(seq===requestSeq.current)setData(null);}
    throw new Error(j.error||'No fue posible cargar los registros.');
   }
   if(seq===requestSeq.current){setData(j);setOffline(false);setError('');}
  }catch(e){
   if(seq!==requestSeq.current)return;
   if(!navigator.onLine||e instanceof TypeError){
    try{
     const cached=await cachedFieldData(session.ownerId,session.companyId,ws);
     if(cached){setData(cached);setOffline(true);setPage('usage');setError('');return;}
    }catch(cacheError){
     lockVaults();setData(null);setError((cacheError as Error).message);throw cacheError;
    }
   }
   setError((e as Error).message);throw e;
  }
 },[ws,session.companyId,session.ownerId]);
 useEffect(()=>{
  setModal(null);reload().catch(()=>{});
  const interval=setInterval(()=>reload().catch(()=>{}),60000);
  const focus=()=>reload().catch(()=>{});
  window.addEventListener('focus',focus);window.addEventListener('online',focus);
  return()=>{requestSeq.current++;clearInterval(interval);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};
 },[reload]);
 const go=useCallback((p:string,id?:string)=>{
  setPage(p);window.location.hash=p;setMenu(false);setSearch('');
  if(id)setModal({kind:({machines:'machine-detail',expenses:'expense-detail',suppliers:'supplier-detail',maintenance:'maintenance-detail'}as Record<string,string>)[p],record:{id}});
  else setModal(null);
 },[]);
 const open=useCallback((kind:string,record?:any,extra?:any)=>setModal({kind,record,extra}),[]);
 useEffect(()=>{
  if(data?.user.role==='operator'&&['dashboard','expenses','suppliers','reports','settings'].includes(page))go('usage');
 },[data?.user.role,page,go]);
 async function mutate(action:string,payload:unknown){
  if(!navigator.onLine||offline)throw new Error('Esta acción requiere conexión. Las jornadas y fallas se registran desde Jornadas y uso.');
  const r=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json','x-company-id':session.companyId},body:JSON.stringify({workspace:ws,action,payload})});
  const j=await r.json() as {id:string;error?:string};if(!r.ok)throw new Error(j.error||'No fue posible guardar.');
  await reload().catch(()=>notify('El cambio está guardado. Actualiza la página cuando vuelva la conexión.',true));return j as {id:string};
 }
 function changeWorkspace(s:string){
  if(s===ws)return;
  requestSeq.current++;setData(null);setModal(null);setError('');setWs(s);
 }
 const day=today();let from=day.slice(0,7)+'-01',to=day;
 if(period==='last_month'){const d=new Date(day+'T12:00:00Z');d.setUTCDate(0);to=d.toISOString().slice(0,10);from=to.slice(0,7)+'-01';}
 if(period==='six_months'){const d=new Date(day+'T12:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-5);from=d.toISOString().slice(0,10);}
 if(period==='year')from=day.slice(0,4)+'-01-01';
 if(period==='custom'){from=customFrom||day.slice(0,7)+'-01';to=customTo||day;}
 const alerts=data?alertsFor(data):[],unread=alerts.filter(a=>!data?.read_alerts.includes(a.id)).length;
 const role=data?.user.role||'operator',canWrite=role!=='operator';
 const hidden=role==='operator'?['dashboard','expenses','suppliers','reports','settings']:[];
 const selected=NAV.find(n=>n.id===page)||NAV[0];
 const results=search.trim().length>1&&data?[
  ...data.machines.map(m=>({id:m.id,title:m.code+' · '+m.name,sub:'Maquinaria',page:'machines'})),
  ...data.suppliers.map(s=>({id:s.id,title:s.name,sub:'Proveedor',page:'suppliers'})),
  ...data.expenses.map(e=>({id:e.id,title:e.reference+' · '+e.description,sub:'Gasto',page:'expenses'})),
  ...data.maintenance.map(o=>({id:o.id,title:o.title,sub:'Mantenimiento',page:'maintenance'})),
 ].filter(r=>r.title.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es'))).slice(0,7):[];

 return <div className="app-shell">
  <aside className={'sidebar '+(menu?'sidebar-open':'')}>
   <a href="#usage" className="brand" onClick={()=>go(role==='operator'?'usage':'dashboard')} aria-label={APP_NAME+', inicio'}><BrandLogo tagline/></a>
   <div className="workspace-label">ESPACIO DE TRABAJO</div>
   <button className="company-select" onClick={onSwitch} title="Cambiar empresa o cuenta">
    <span className="company-avatar">{(data?.company.name||'E')[0]}</span><span>{data?.company.name||'Tu empresa'}<small>Cambiar empresa / bloquear</small></span><ChevronDown size={15}/>
   </button>
   <div className="nav-label">PRINCIPAL</div>
   <nav aria-label="Navegación principal">{NAV.filter(n=>!hidden.includes(n.id)).map(n=><a key={n.id} href={'#'+n.id} className={'nav-item '+(page===n.id?'active':'')} aria-current={page===n.id?'page':undefined} onClick={e=>{e.preventDefault();go(n.id);}}>
    <n.icon size={19}/><span>{n.name}</span>
    {n.id==='usage'&&data?.usage_logs.some(l=>l.status==='review')&&<span className="nav-count">{data.usage_logs.filter(l=>l.status==='review').length}</span>}
   </a>)}</nav>
   <div className="sidebar-bottom"><div className="sidebar-tip"><span className="tip-icon"><ShieldCheck size={21}/></span><strong>El control también va al campo.</strong><p>Prepara el dispositivo antes de salir a una zona sin internet.</p><button onClick={()=>go('usage')}>Abrir jornadas y uso <ChevronRight size={14}/></button></div>
    <div className="profile"><span className="avatar">{(data?.user.name||'TR').split(' ').map(s=>s[0]).slice(0,2).join('')}</span><span><strong>{data?.user.name||'Tu cuenta'}</strong><small>{{admin:'Administrador',administration:'Administración',maintenance:'Mantenimiento',operator:'Operario'}[role]}</small></span>
     <button className="icon-btn" aria-label="Bloquear y cambiar empresa" onClick={onSwitch}><LogOut size={17}/></button>
    </div>
   </div>
  </aside>
  {menu&&<button className="sidebar-scrim" aria-label="Cerrar menú" onClick={()=>setMenu(false)}/>}
  <div className="app-body">
   <header className="topbar"><div className="breadcrumb"><button className="icon-btn mobile-menu" aria-label="Abrir menú" onClick={()=>setMenu(!menu)}><Menu size={23}/></button><span className="breadcrumb-home"><Layers size={17}/>{data?.company.name||'Mi espacio'}</span><ChevronRight size={14}/><strong>{selected.name}</strong></div>
    <div className="top-actions"><div className="global-search"><Search size={17}/><input placeholder="Buscar en tu operación..." aria-label="Buscar en todos los registros" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setSearch('');if(e.key==='Enter'&&results[0])go(results[0].page,results[0].id);}}/>
     {search&&<button aria-label="Limpiar búsqueda" onClick={()=>setSearch('')}><X size={14}/></button>}
     {search.length>1&&<div className="search-results">{results.length?results.map(r=><button key={r.id} onClick={()=>go(r.page,r.id)}><span>{r.title}</span><small>{r.sub}</small></button>):<p>No hay coincidencias.</p>}</div>}
    </div><button className="notification-btn icon-btn" aria-label={`Notificaciones: ${unread} sin leer`} onClick={()=>open('alerts')}><Bell size={20}/>{unread>0&&<span className="notification-dot"/>}</button><span className="top-divider"/><span className="private-tag"><ShieldCheck size={14}/>Privado</span></div>
   </header>
   {data?<FleetContext.Provider value={{data,page,workspace:ws,period,from,to,setPeriod,setFrom,setTo,go,open,close,mutate,reload,notify,setWorkspace:changeWorkspace}}>
    <FieldworkProvider><main className="main-content">
     <div className="page-heading"><div><div className="eyebrow">TU OPERACIÓN, BAJO CONTROL</div><h1>{selected.name==='Panel general'?'Resumen general':selected.name}</h1><p>{DESCRIPTIONS[page]}</p></div>
      <div className="heading-actions">{(page==='dashboard'||page==='reports')&&<PeriodPicker/>}
       {(page==='dashboard'||page==='expenses')&&canWrite&&<Button variant="primary" onClick={()=>open('expense')}><Plus size={18}/>Registrar gasto</Button>}
       {page==='machines'&&['admin','maintenance'].includes(role)&&<Button variant="primary" onClick={()=>open('machine')}><Plus size={18}/>Nueva máquina</Button>}
       {page==='suppliers'&&canWrite&&<Button variant="primary" onClick={()=>open('supplier')}><Plus size={18}/>Nuevo proveedor</Button>}
       {page==='maintenance'&&role!=='operator'&&<Button variant="primary" onClick={()=>open('maintenance')}><Plus size={18}/>Programar mantenimiento</Button>}
      </div>
     </div>
     <div className={'workspace-banner '+(ws==='live'?'live-banner':'')}><span><span className="workspace-pill">{ws==='demo'?<Layers size={13}/>:<ShieldCheck size={13}/>} {ws==='demo'?'DEMOSTRACIÓN':'MI OPERACIÓN'}</span><span>{ws==='demo'?'Datos ficticios separados de la operación de tu empresa.':'Registros privados de '+data.company.name+'.'}</span></span>
      {!offline&&role!=='operator'&&<button onClick={()=>changeWorkspace(ws==='demo'?'live':'demo')}>{ws==='demo'?'Trabajar con mis datos':'Ver demostración'}<ArrowUpRight size={15}/></button>}
     </div>
     {offline&&page!=='usage'&&<div className="notice notice-warning">Estás viendo la copia de campo. Para trabajar sin conexión, abre <button className="text-button" onClick={()=>go('usage')}>Jornadas y uso</button>.</div>}
     {error&&<div className="notice notice-warning"><AlertCircle size={18}/>{error}<button onClick={()=>reload().catch(()=>{})}>Reintentar</button></div>}
     {page==='usage'&&<UsageView/>}
     {page==='dashboard'&&!hidden.includes(page)&&<Dashboard/>}
     {page==='machines'&&<MachinesView/>}
     {page==='expenses'&&!hidden.includes(page)&&<ExpensesView/>}
     {page==='suppliers'&&!hidden.includes(page)&&<SuppliersView/>}
     {page==='maintenance'&&<MaintenanceView/>}
     {page==='reports'&&!hidden.includes(page)&&<UsageReports/>}
     {page==='settings'&&!hidden.includes(page)&&<SettingsView/>}
     <footer className="app-footer"><span>{APP_NAME} <span>·</span> Cada máquina cuenta.</span><span>{offline?'Copia local · los pendientes todavía no están en el servidor':'Información privada de tu empresa'}</span></footer>
    </main>{modal&&<ModalHost key={modal.kind+'-'+(modal.record?.id||'new')} state={modal}/>}</FieldworkProvider>
   </FleetContext.Provider>:<main className="main-content"><div className="page-heading"><div><div className="eyebrow">TU OPERACIÓN, BAJO CONTROL</div><h1>Preparando tu empresa</h1></div></div>
    {error?<div className="connection-error"><AlertCircle size={35}/><h2>No pudimos abrir tu espacio</h2><p>{error}</p><div className="button-row"><Button onClick={()=>reload().catch(()=>{})}>Reintentar</Button><Button onClick={onSwitch}>Cambiar acceso / desbloquear copia</Button></div></div>:<div className="loading-panel"><LoaderCircle size={25} className="spin"/><span>Cargando tu operación…</span></div>}
   </main>}
  </div>
  {toast&&<div role="status" className={'toast '+(toast.error?'toast-error':'')}>{toast.error?<AlertCircle size={20}/>:<CheckCircle2 size={20}/>}<span>{toast.text}</span><button aria-label="Cerrar aviso" onClick={()=>setToast(null)}><X size={17}/></button></div>}
 </div>;
}
