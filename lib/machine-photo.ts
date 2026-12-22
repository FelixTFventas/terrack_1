// Leave room for multipart headers below Vercel Functions' 4.5 MB request limit.
export const MAX_PHOTO_BYTES=4*1024*1024;
export const PHOTO_ACCEPT='image/jpeg,image/png,image/webp';

/** Read dimensions before decoding; no executable formats or metadata-based MIME trust. */
export function photoInfo(bytes:Uint8Array):{mime:string;width:number;height:number} {
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const text=(start:number,length:number)=>new TextDecoder().decode(bytes.slice(start,start+length));
 let mime='',width=0,height=0;
 if(bytes.length>=33&&text(1,3)==='PNG'&&bytes[0]===137&&
  bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&text(12,4)==='IHDR'){
  mime='image/png';width=view.getUint32(16);height=view.getUint32(20);
 }else if(bytes.length>=12&&bytes[0]===255&&bytes[1]===216){
  mime='image/jpeg';
  let offset=2;
  while(offset+3<bytes.length){
   if(bytes[offset++]!==255)break;
   while(bytes[offset]===255)offset++;
   const marker=bytes[offset++];
   if(marker===217||marker===218)break;
   if(marker===216||marker===1||marker>=208&&marker<=215)continue;
   if(offset+2>bytes.length)break;
   const length=view.getUint16(offset);
   if(length<2||offset+length>bytes.length)break;
   if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&length>=8){
    height=view.getUint16(offset+3);width=view.getUint16(offset+5);break;
   }
   offset+=length;
  }
 }else if(bytes.length>=30&&text(0,4)==='RIFF'&&text(8,4)==='WEBP'){
  mime='image/webp';
  const kind=text(12,4);
  if(kind==='VP8X'){
   width=1+bytes[24]+(bytes[25]<<8)+(bytes[26]<<16);
   height=1+bytes[27]+(bytes[28]<<8)+(bytes[29]<<16);
  }else if(kind==='VP8 '&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42){
   width=view.getUint16(26,true)&16383;height=view.getUint16(28,true)&16383;
  }else if(kind==='VP8L'&&bytes[20]===47){
   width=1+bytes[21]+((bytes[22]&63)<<8);
   height=1+(bytes[22]>>6)+(bytes[23]<<2)+((bytes[24]&15)<<10);
  }
 }
 if(!mime||!width||!height)throw new Error('Selecciona una imagen JPG, PNG o WEBP válida.');
 if(width>12000||height>12000||width*height>40000000)throw new Error('La foto es demasiado grande. Utiliza una imagen de hasta 40 megapíxeles.');
 return {mime,width,height};
}

export function machinePhotoUrl(photoId:string,companyId:string) {
 return '/api/files/'+encodeURIComponent(photoId)+'?company='+encodeURIComponent(companyId);
}
