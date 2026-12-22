'use client';
import { useState } from 'react';
import { UserRoundCheck } from 'lucide-react';
import { useFleet } from './fleet-context';
import { Button,Empty } from './fleet-ui';

export function MachineAssignments({machineId}:{machineId:string}){
 const c=useFleet(),[busy,setBusy]=useState(''),[error,setError]=useState('');
 if(c.data.user.role!=='admin')return null;
 const operators=c.data.members.filter(m=>m.role==='operator'&&m.active);
 async function toggle(memberId:string,active:boolean){
  setBusy(memberId);setError('');
  try{await c.mutate('assign_machine',{machine_id:machineId,member_id:memberId,active});c.notify(active?'Operario asignado.':'Asignación retirada.');}
  catch(e){setError((e as Error).message);}finally{setBusy('');}
 }
 return <section className="machine-assignment-panel"><h3><UserRoundCheck size={20}/>Operarios autorizados</h3>
  <p className="muted">Solo estas cuentas podrán ver y registrar el uso de este equipo. El nombre escrito en la ficha no concede acceso.</p>
  {error&&<p className="red" role="alert">{error}</p>}
  {operators.length?operators.map(member=>{
   const active=c.data.assignments.some(a=>a.machine_id===machineId&&a.member_id===member.id&&!a.revoked_at);
   return <div className="assignment-row" key={member.id}><span><strong>{member.name}</strong><small>{member.email}</small></span><Button variant={active?'small':'primary'} loading={busy===member.id} disabled={!!busy} onClick={()=>toggle(member.id,!active)}>{active?'Retirar acceso':'Asignar máquina'}</Button></div>;
  }):<Empty title="Agrega primero un operario" description="Invita su correo en Configuración → Equipo y permisos." action={<Button onClick={()=>{c.close();c.go('settings');}}>Ir a configuración</Button>}/>}
 </section>;
}
