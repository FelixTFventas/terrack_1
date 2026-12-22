/** Input must come from Supabase getClaims(), not a decoded cookie or user_metadata. */
export const PLATFORM_MFA_SECONDS=15*60;
export function platformAssurance(claims:Record<string,unknown>,hasVerifiedTotp:boolean,now=Date.now()/1000){
 const methods=Array.isArray(claims.amr)?claims.amr:[];
 const verifiedAt=methods.reduce((latest:number,item:unknown)=>{
  if(!item||typeof item!=='object')return latest;
  const {method,timestamp}=item as {method?:unknown;timestamp?:unknown};
  return (method==='totp'||method==='mfa/totp')&&typeof timestamp==='number'&&Number.isFinite(timestamp)
   ?Math.max(latest,timestamp):latest;
 },0);
 const fresh=hasVerifiedTotp&&claims.aal==='aal2'&&verifiedAt>=now-PLATFORM_MFA_SECONDS&&verifiedAt<=now+60;
 return {level:claims.aal==='aal2'?'aal2':'aal1',verifiedAt,hasVerifiedTotp,fresh,
  expiresAt:fresh?new Date((verifiedAt+PLATFORM_MFA_SECONDS)*1000).toISOString():null};
}
