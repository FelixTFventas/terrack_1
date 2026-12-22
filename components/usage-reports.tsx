'use client';
import { Download,Clock3,Receipt,Info,Tractor } from 'lucide-react';
import { useFleet,downloadCsv } from './fleet-context';
import { Button,Stat,SectionTitle,MachineName,Badge,Empty,Progress } from './fleet-ui';
import { filteredExpenses,compliance } from './fleet-views';
import { machineUsage,money,number,dateLabel,csvText,CATEGORIES } from '@/lib/domain';
import { EXPORT_FILES } from '@/lib/brand';

export function UsageReports(){
 const {data,from,to,open}=useFleet();
 const expenses=filteredExpenses(data,from,to),lines=expenses.flatMap(e=>e.lines);
 const preventive=compliance(data,from,to);
 const ranked=data.machines.map(machine=>{
  const cost=lines.filter(l=>l.machine_id===machine.id).reduce((sum,l)=>sum+l.amount_cents,0);
  return {machine,cost,...machineUsage(data,machine.id,from,to)};
 }).sort((a,b)=>b.cost-a.cost);
 const total=ranked.reduce((sum,r)=>sum+r.cost,0),hours=ranked.reduce((sum,r)=>sum+r.hours,0);
 const categories=CATEGORIES.map(name=>({name,cost:lines.filter(l=>l.category===name).reduce((sum,l)=>sum+l.amount_cents,0)})).filter(c=>c.cost).sort((a,b)=>b.cost-a.cost);
 const suppliers=data.suppliers.map(supplier=>{
  const es=expenses.filter(e=>e.supplier_id===supplier.id);
  return {supplier,count:es.length,cost:es.reduce((sum,e)=>sum+e.total,0),balance:es.reduce((sum,e)=>sum+e.total-e.paid,0)};
 }).filter(s=>s.count).sort((a,b)=>b.cost-a.cost);
 function download(){
  downloadCsv(EXPORT_FILES.usage,csvText([
   ['Empresa',data.company.name],['Desde',from,'Hasta',to],
   ['Máquina','Nombre','Gasto COP','Horas registradas','Costo por hora COP','Origen de las horas'],
   ...ranked.map(r=>[r.machine.code,r.machine.name,r.cost/100,r.hours,r.hours?r.cost/r.hours/100:'',r.quality]),
  ]));
 }
 return <>
  {from>to&&<div className="notice notice-warning">La fecha inicial debe ser anterior a la final.</div>}
  <div className="report-toolbar"><span>{dateLabel(from,true)} — {dateLabel(to,true)}</span><Button onClick={download}><Download size={17}/>Exportar uso y costos</Button></div>
  <div className="stats-grid">
   <Stat label="Costo operativo registrado" value={money(total)} detail={`${expenses.length} gastos aprobados`} icon={<Receipt size={19}/>} accent="amber"/>
   <Stat label="Horas registradas" value={number(hours)+' h'} detail="Jornadas validadas o estimaciones identificadas" icon={<Clock3 size={19}/>} accent="mint"/>
   <Stat label="Equipos con uso registrado" value={ranked.filter(r=>r.hours>0).length} detail={`${data.machines.length} equipos en la empresa`} icon={<Tractor size={19}/>}/>
   <Stat label="Saldo por pagar" value={money(suppliers.reduce((sum,s)=>sum+s.balance,0))} detail="Gastos del período seleccionado" icon={<Receipt size={19}/>}/>
   <Stat label="Cumplimiento preventivo" value={preventive.rate===null?'—':preventive.rate+'%'} detail={`${preventive.good} de ${preventive.total} atendidos a tiempo`} icon={<Clock3 size={19}/>} accent="mint"/>
  </div>
  <section className="panel"><SectionTitle title="Uso y costo por máquina" subtitle="Las jornadas en revisión no se incluyen en los acumulados."/>
   {ranked.length?<div className="table-scroll"><table><thead><tr><th>Máquina</th><th>Gasto operativo</th><th>Uso registrado</th><th>Costo por hora</th><th>Origen del dato</th></tr></thead><tbody>
    {ranked.map(r=><tr key={r.machine.id}><td><button onClick={()=>open('machine-detail',r.machine)}><MachineName machine={r.machine} small/></button></td><td className="amount">{money(r.cost)}</td><td>{r.hours?number(r.hours)+' h':'—'}</td><td className="amount">{r.hours?money(r.cost/r.hours):'—'}</td><td><Badge status={!r.hours?'unknown':r.estimated?'soon':'completed'} label={r.quality}/></td></tr>)}
   </tbody></table></div>:<Empty title="Agrega la primera máquina para empezar"/>}
   <p className="table-note"><Info size={15}/>Se suman las jornadas validadas por su fecha de inicio en Colombia. No se asume que cubren todos los días del período. Si no hay jornadas, se muestra una estimación entre lecturas, tomando la mayor lectura del mismo día.</p>
  </section>
  <div className="report-grid" style={{marginTop:24}}>
   <section className="panel"><SectionTitle title="Distribución del gasto" subtitle="Costos aprobados por máquina"/>{total?<div className="cost-bars">{ranked.filter(r=>r.cost).map(r=><button key={r.machine.id} onClick={()=>open('machine-detail',r.machine)}><div><span>{r.machine.code}</span><strong>{money(r.cost)}</strong></div><Progress value={r.cost/(ranked[0]?.cost||1)*100}/></button>)}</div>:<Empty title="Sin gastos aprobados en este período"/>}</section>
   <section className="panel"><SectionTitle title="Gastos por categoría" subtitle="Combustible, repuestos y cuidado del equipo"/>{categories.length?<div className="category-list">{categories.map(category=><div key={category.name}><span className="category-symbol"><Receipt size={18}/></span><span>{category.name}<small>{number(category.cost/total*100)}% del gasto</small></span><strong>{money(category.cost)}</strong></div>)}</div>:<Empty title="Sin categorías con gastos"/>}</section>
  </div>
  <section className="panel"><SectionTitle title="Gasto por proveedor" subtitle="Compras aprobadas y saldos del período"/>{suppliers.length?<div className="table-scroll"><table><thead><tr><th>Proveedor</th><th>Compras</th><th>Gasto</th><th>Saldo</th></tr></thead><tbody>{suppliers.map(s=><tr key={s.supplier.id}><td><button className="table-title" onClick={()=>open('supplier-detail',s.supplier)}>{s.supplier.name}</button></td><td>{s.count}</td><td>{money(s.cost)}</td><td>{money(s.balance)}</td></tr>)}</tbody></table></div>:<Empty title="Sin compras en este período"/>}</section>
 </>;
}
