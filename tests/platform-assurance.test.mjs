import test from 'node:test';
import assert from 'node:assert/strict';
import {platformAssurance} from '../lib/platform-assurance.ts';
const now=1800000000;
test('platform requires a verified factor and signed fresh TOTP authentication',()=>{
 const claims={aal:'aal2',amr:[{method:'totp',timestamp:now-5}]};
 assert.equal(platformAssurance(claims,true,now).fresh,true);
 assert.equal(platformAssurance(claims,false,now).fresh,false);
 assert.equal(platformAssurance({...claims,aal:'aal1'},true,now).fresh,false);
 assert.equal(platformAssurance({aal:'aal2',amr:[{method:'password',timestamp:now}]},true,now).fresh,false);
});
test('expired, future, malformed and metadata-based assurance are rejected',()=>{
 for(const claims of [
  {aal:'aal2',amr:[{method:'totp',timestamp:now-901}]},
  {aal:'aal2',amr:[{method:'totp',timestamp:now+61}]},
  {aal:'aal2',amr:[{method:'totp',timestamp:String(now)}]},
  {aal:'aal2',amr:[null,{},'totp']},
  {user_metadata:{aal:'aal2',amr:[{method:'totp',timestamp:now}]}},
 ])assert.equal(platformAssurance(claims,true,now).fresh,false);
});
