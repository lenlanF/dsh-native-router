import test from 'node:test';
import assert from 'node:assert/strict';
import {readZcodePublicProfile} from '../src/channels/zcode-profile.mjs';
const credential={user_id:'test-subject',zai_access_token:'test-oauth-value'};
test('ZCode profile returns only the exact authorized subject public name',async()=>{
 const value=await readZcodePublicProfile({credential,fetchImpl:async(url,opts)=>{
  assert.equal(url,'https://chat.z.ai/api/oauth/userinfo');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  return new Response(JSON.stringify({sub:'test-subject',name:'Demo user',access_token:'not-returned'}));
 }});assert.deepEqual(value,{accountName:'Demo user'});
});
test('ZCode profile fails closed for wrong subject, missing scoped OAuth token or rejection',async()=>{
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'other',name:'Other'}))}),{profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'});
 assert.deepEqual(await readZcodePublicProfile({credential:{user_id:'test-subject'},fetchImpl:async()=>{throw Error('must not call')}}),{profileDiagnostic:'PROFILE_CREDENTIAL_MISSING'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response('',{status:403})}),{profileDiagnostic:'PROFILE_HTTP_AUTH'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'test-subject',user_id:'foreign-subject',name:'Wrong user'}))}),{profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'test-subject',user_id:'test-subject',preferred_username:'Real member'}))}),{accountName:'Real member'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'test-subject',username:'',preferred_username:'Official member'}))}),{accountName:'Official member'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'test-subject',nick_name:'Official nickname'}))}),{accountName:'Official nickname'});
 assert.deepEqual(await readZcodePublicProfile({credential,fetchImpl:async()=>new Response(JSON.stringify({sub:'test-subject',name:'test-subject'}))}),{profileDiagnostic:'PROFILE_NAME_MISSING'});
});

test('ZCode profile read returns only bounded diagnostic categories, never upstream content',async()=>{
 for(const [response,code] of [[()=>new Response('private response',{status:429}),'PROFILE_HTTP_LIMIT'],[()=>new Response('private response',{status:404}),'PROFILE_HTTP_ENDPOINT'],[()=>new Response('private response'),'PROFILE_RESPONSE'],[()=>new Response(JSON.stringify({name:'private response'})),'PROFILE_SUBJECT_MISSING'],[()=>{throw Error('private response')},'PROFILE_TRANSPORT']]){
  const result=await readZcodePublicProfile({credential,fetchImpl:response});assert.deepEqual(result,{profileDiagnostic:code});assert.doesNotMatch(JSON.stringify(result),/private response/);
 }
});
