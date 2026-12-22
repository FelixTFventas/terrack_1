'use client';
import { useEffect,useRef,useState } from 'react';
import { Camera,ImagePlus,Trash2,ImageOff } from 'lucide-react';
import { useFleet } from './fleet-context';
import { Button,MachineVisual } from './fleet-ui';
import { MAX_PHOTO_BYTES,PHOTO_ACCEPT,photoInfo,machinePhotoUrl } from '@/lib/machine-photo';
import type { Machine } from '@/lib/domain';

export type PhotoDraft={file:File|null;uploadId:string|null;remove:boolean};

export function MachineImage({machine}:{machine:Machine}){
 const {data}=useFleet(),[failed,setFailed]=useState('');
 useEffect(()=>{
  const retry=()=>setFailed('');
  window.addEventListener('online',retry);
  return()=>window.removeEventListener('online',retry);
 },[]);
 const src=machine.photo_id?machinePhotoUrl(machine.photo_id,data.company.id):'';
 if(!src||failed===src)return <MachineVisual type={machine.type}/>;
 // Private authenticated endpoint: do not send the URL to an image optimizer.
 // eslint-disable-next-line @next/next/no-img-element
 return <div className="machine-visual machine-photo"><img src={src} alt={'Foto de '+machine.name} loading="lazy" decoding="async" onError={()=>setFailed(src)}/></div>;
}

export function MachinePhotoPicker({machine,onChange,onCheckingChange,disabled=false}:{machine?:Machine;onChange:(draft:PhotoDraft)=>void;onCheckingChange:(checking:boolean)=>void;disabled?:boolean}){
 const {data}=useFleet(),gallery=useRef<HTMLInputElement>(null),camera=useRef<HTMLInputElement>(null),sequence=useRef(0);
 const [preview,setPreview]=useState(''),[removed,setRemoved]=useState(false),[error,setError]=useState(''),[checking,setChecking]=useState(false),[failed,setFailed]=useState('');
 const existing=machine?.photo_id?machinePhotoUrl(machine.photo_id,data.company.id):'';
 const src=preview||(!removed?existing:'');
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
 useEffect(()=>()=>{sequence.current++;},[]);
 async function select(e:React.ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  const ticket=++sequence.current;setChecking(true);onCheckingChange(true);setError('');
  let url='';
  try{
   if(file.size>MAX_PHOTO_BYTES)throw new Error('La foto debe pesar máximo 10 MB.');
   photoInfo(new Uint8Array(await file.arrayBuffer()));
   url=URL.createObjectURL(file);
   const image=new Image();image.src=url;
   await image.decode();
   if(sequence.current!==ticket){URL.revokeObjectURL(url);return;}
   setPreview(url);setRemoved(false);setFailed('');
   onChange({file,uploadId:crypto.randomUUID(),remove:false});
  }catch(e){
   if(url)URL.revokeObjectURL(url);
   if(sequence.current===ticket)setError((e as Error).message.includes('decode')?'No se pudo abrir la imagen. Prueba otra foto.':(e as Error).message);
  }finally{if(sequence.current===ticket){setChecking(false);onCheckingChange(false);}}
 }
 function remove(){
  sequence.current++;setChecking(false);onCheckingChange(false);setPreview('');setRemoved(true);setError('');
  onChange({file:null,uploadId:null,remove:!!existing});
 }
 return <section className="machine-photo-picker field-wide" aria-label="Foto de la máquina (opcional)">
  <div className="machine-photo-picker-heading"><div><h3>Foto de la máquina <small>Opcional</small></h3><p>Identifica el equipo de un vistazo. Solo tu empresa y sus operarios autorizados podrán verla.</p></div><Camera size={22}/></div>
  <div className="machine-photo-picker-body">
   <div className={'machine-photo-preview '+(!src||failed===src?'is-empty':'')}>
    {src&&failed!==src?
     // eslint-disable-next-line @next/next/no-img-element
     <img src={src} alt="Vista previa de la foto de la máquina" onError={()=>setFailed(src)}/>:
     <><ImageOff size={32}/><span>{src?'No se pudo cargar la foto':'Sin foto principal'}</span></>}
   </div>
   <div className="machine-photo-controls">
    <Button type="button" onClick={()=>gallery.current?.click()} disabled={disabled||checking}><ImagePlus size={17}/>{src?'Cambiar foto':'Seleccionar foto'}</Button>
    <Button type="button" onClick={()=>camera.current?.click()} disabled={disabled||checking}><Camera size={17}/>Tomar foto</Button>
    {src&&<Button type="button" variant="small" onClick={remove} disabled={disabled||checking}><Trash2 size={15}/>Quitar foto</Button>}
    <input ref={gallery} type="file" accept={PHOTO_ACCEPT} aria-label="Seleccionar foto de la máquina" onChange={select} hidden disabled={disabled}/>
    <input ref={camera} type="file" accept={PHOTO_ACCEPT} capture="environment" aria-label="Tomar foto de la máquina" onChange={select} hidden disabled={disabled}/>
    <small>{checking?'Preparando vista previa…':'JPG, PNG o WEBP · máximo 10 MB. La carga requiere conexión.'}</small>
   </div>
  </div>
  {error&&<p className="photo-error" role="alert">{error}</p>}
 </section>;
}

export async function saveMachinePhoto(companyId:string,workspace:string,machineId:string,expected:string|null,draft:PhotoDraft){
 if(!navigator.onLine)throw new Error('Guardar la foto requiere conexión.');
 const url='/api/machines/'+encodeURIComponent(machineId)+'/photo';
 let response:Response;
 if(draft.file){
  const form=new FormData();
  form.set('workspace',workspace);form.set('file',draft.file);
  form.set('upload_id',draft.uploadId!);form.set('expected_photo_id',expected||'');
  response=await fetch(url,{method:'POST',headers:{'x-company-id':companyId},body:form});
 }else if(draft.remove&&expected){
  response=await fetch(url,{method:'DELETE',headers:{'Content-Type':'application/json','x-company-id':companyId},body:JSON.stringify({workspace,expected_photo_id:expected})});
 }else return;
 const result=await response.json() as {error?:string};
 if(!response.ok)throw new Error(result.error||'No fue posible guardar la foto.');
}
