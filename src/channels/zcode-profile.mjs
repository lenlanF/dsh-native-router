// Read only the OAuth identity of the exact, already-authorized Z.ai user.
// Do not use the model JWT or attempt a token exchange, login, or grant claim.
import {publicAccountName} from '../account-facts.mjs';
export async function readZcodePublicProfile({credential,fetchImpl=fetch}={}){
 const id=credential?.user_id,token=credential?.zai_access_token;
 if(typeof id!=='string'||!id.trim()||id.length>128)return {profileDiagnostic:'PROFILE_SUBJECT_MISSING'};
 if(typeof token!=='string'||!token||token.length>16384||/[\r\n]/.test(token))return {profileDiagnostic:'PROFILE_CREDENTIAL_MISSING'};
 try{
  const response=await fetchImpl('https://chat.z.ai/api/oauth/userinfo',{
   method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(4000)});
  if(!response.ok)return {profileDiagnostic:response.status===401||response.status===403?'PROFILE_HTTP_AUTH':response.status===429?'PROFILE_HTTP_LIMIT':response.status===404?'PROFILE_HTTP_ENDPOINT':'PROFILE_HTTP'};
  let result;try{result=await response.json()}catch{return {profileDiagnostic:'PROFILE_RESPONSE'}}
  if(!result||typeof result!=='object'||Array.isArray(result))return {profileDiagnostic:'PROFILE_RESPONSE'};
   const subjects=[result.sub,result.user_id,result.id,result.userId].filter(value=>value!==undefined&&value!==null&&value!=='');
   if(!subjects.length)return {profileDiagnostic:'PROFILE_SUBJECT_MISSING'};
   if(subjects.some(subject=>typeof subject!=='string'||subject!==id))return {profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'};
    const accountName=publicAccountName({id,name:result.name,displayName:result.displayName,display_name:result.display_name,nickname:result.nickname,nick_name:result.nick_name,username:result.username,preferred_username:result.preferred_username,user_name:result.user_name,email:result.email});
  return accountName?{accountName}:{profileDiagnostic:'PROFILE_NAME_MISSING'};
 }catch{return {profileDiagnostic:'PROFILE_TRANSPORT'}}
}
