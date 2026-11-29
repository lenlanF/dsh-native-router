import test from 'node:test';
import assert from 'node:assert/strict';
import {requestOwnerAcceptance} from '../tools/owner-acceptance-cli.mjs';
const id='a'.repeat(32);
test('official headless client exchanges only owner-supplied loopback link, then uses cookie on fixed endpoint',async()=>{
 const calls=[];
 const result=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',action:'start',
  mode:'channel-activity',channel:'loomy',requestId:id,consent:true,
  fetchImpl:async(url,options)=>{calls.push({url:String(url),options});
   if(calls.length===1)return new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session; HttpOnly'}});
   return Response.json({ok:true,result:{requestId:id,state:'running',mode:'channel-activity',channel:'loomy',
    accountCount:1,private:'DO_NOT_RETURN',accounts:[{slot:1,providerId:'own_loomy',state:'observed',nickname:'DO_NOT_RETURN'}]}},{status:202});
  }});
 assert.equal(calls.length,2);
 assert.equal(calls[0].options.redirect,'manual');
 assert.equal(calls[1].url,'http://127.0.0.1:4444/api/plugins/dsh-native-router/acceptance');
 assert.equal(calls[1].options.headers.cookie,'dsh-auth-fixture=synthetic-session');
 assert.deepEqual(JSON.parse(calls[1].options.body),{action:'start',requestId:id,mode:'channel-activity',consent:true,channel:'loomy'});
 assert.doesNotMatch(JSON.stringify(result),/synthetic-session|fixture-login|DO_NOT_RETURN/);
});
test('headless AutoFree audit sanitizes counts and refuses a channel before network access',async()=>{
 let calls=0;
 const fetchImpl=async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',mode:'autofree-audit',autoFree:{state:'ready',catalogCount:9,routeCount:2,manualCount:0,errors:0,private:'SECRET',providers:[{providerId:'own_demo',routeCount:2,accountCount:1,credentialRef:'SECRET'}]}}});
 const link='http://127.0.0.1:4444/?token=fixture-login';
 await assert.rejects(requestOwnerAcceptance({loginLink:link,action:'start',mode:'autofree-audit',channel:'own_demo',requestId:id,consent:true,fetchImpl}));
 assert.equal(calls,0);
 const result=await requestOwnerAcceptance({loginLink:link,fetchImpl});
 assert.deepEqual(result.autoFree,{state:'ready',catalogCount:9,routeCount:2,manualCount:0,errors:0,providers:[{providerId:'own_demo',routeCount:2,accountCount:1}]});
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);
});
test('headless owned scope preserves only bounded channel counters',async()=>{
 let calls=0;const result=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',fetchImpl:async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',mode:'owned-autofree-audit',autoFree:{sourcePackMounted:true,sourceRoster:[{providerId:'buddy',listed:1,invalidId:1,accountId:'PRIVATE_FIXTURE'}],catalogCoverage:[{providerId:'own_buddy',managementVisible:true,configuredAccountCount:0,private:'PRIVATE_FIXTURE'}]}}})});
 assert.equal(result.autoFree.sourcePackMounted,true);assert.deepEqual(result.autoFree.sourceRoster,[{providerId:'buddy',listed:1,disabled:0,invalidId:1,ignored:0,accepted:0}]);assert.equal(result.autoFree.catalogCoverage[0].managementVisible,true);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_FIXTURE/);
});
test('headless report preserves only allowlisted scan issues and native stream stages',async()=>{
 let calls=0;
 const result=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',fetchImpl:async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',accounts:[{slot:1,providerId:'own_demo',state:'failed',phase:'STREAM_TEXT'},{slot:2,providerId:'own_demo',state:'failed',phase:'PRIVATE_FIXTURE'}],autoFree:{state:'ready',errors:1,issues:[{providerId:'own_demo',code:'SOURCE_CATALOG_UNAVAILABLE',count:1,raw:'PRIVATE_FIXTURE'},{providerId:'own_demo',code:'PRIVATE_FIXTURE',count:1}]}}})});
 assert.deepEqual(result.autoFree.issues,[{providerId:'own_demo',code:'SOURCE_CATALOG_UNAVAILABLE',count:1}]);assert.equal(result.accounts[0].phase,'STREAM_TEXT');assert.equal(result.accounts[1].phase,undefined);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_FIXTURE/);
});
test('headless inventory preserves safe quota and catalog state but redacts arbitrary strings',async()=>{
 let calls=0;const r=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',fetchImpl:async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',accounts:[{slot:1,providerId:'own_demo',state:'observed',membershipState:'not_subscribed',usageState:'no_cycle',catalogState:'empty',balanceState:'PRIVATE_FIXTURE'}]}})});
 assert.equal(r.accounts[0].membershipState,'not_subscribed');assert.equal(r.accounts[0].usageState,'no_cycle');assert.equal(r.accounts[0].catalogState,'empty');assert.equal(r.accounts[0].balanceState,'unknown');
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE_FIXTURE/);
});
test('headless inventory accepts only bounded numeric pricing summaries',async()=>{
 let calls=0;const r=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',fetchImpl:async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',accounts:[{slot:1,providerId:'codearts',state:'observed',knownRateCount:11,zeroRateCount:0,lowestMultiplier:0.003},{slot:2,providerId:'own_demo',state:'observed',lowestMultiplier:'PRIVATE_FIXTURE'}]}})});
 assert.equal(r.accounts[0].knownRateCount,11);assert.equal(r.accounts[0].zeroRateCount,0);assert.equal(r.accounts[0].lowestMultiplier,0.003);assert.equal(r.accounts[1].lowestMultiplier,undefined);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_FIXTURE/);
});
test('headless inventory preserves bounded CodeArts plan evidence without leaking private plan text',async()=>{
 let calls=0;
 const r=await requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=fixture-login',fetchImpl:async()=>++calls===1?new Response(null,{status:303,headers:{'set-cookie':'dsh-auth-fixture=synthetic-session'}}):Response.json({ok:true,result:{state:'complete',accounts:[
 {slot:1,providerId:'codearts',state:'observed',codeartsPlanKind:'experience',codeartsNamedPlanKind:'experience',codeartsPlanFlagsKnown:true,codeartsPlanStatusActive:true,planName:'PRIVATE_FIXTURE'},
 {slot:2,providerId:'own_codearts',state:'observed',codeartsPlanKind:'PRIVATE_FIXTURE',codeartsNamedPlanKind:'paid',codeartsPlanFlagsKnown:'PRIVATE_FIXTURE',codeartsPlanStatusActive:false},
 {slot:3,providerId:'own_demo',state:'observed',codeartsPlanKind:'experience',codeartsPlanFlagsKnown:true}]}})});
 assert.deepEqual(r.accounts[0],{slot:1,providerId:'codearts',state:'observed',codeartsPlanKind:'experience',codeartsNamedPlanKind:'experience',codeartsPlanFlagsKnown:true,codeartsPlanStatusActive:true});
 assert.equal(r.accounts[1].codeartsPlanKind,'unknown');assert.equal(r.accounts[1].codeartsNamedPlanKind,'paid');assert.equal(r.accounts[1].codeartsPlanFlagsKnown,undefined);assert.equal(r.accounts[1].codeartsPlanStatusActive,false);
 assert.equal(r.accounts[2].codeartsPlanKind,undefined);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_FIXTURE/);
});
test('client refuses external destinations, missing consent and rejected authentication before execution',async()=>{
 let calls=0;const fetchImpl=async()=>{calls++;return new Response(null,{status:401})};
 await assert.rejects(requestOwnerAcceptance({loginLink:'https://example.invalid/?token=x',fetchImpl}));
 await assert.rejects(requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=x',action:'start',mode:'free-models',fetchImpl}));
 assert.equal(calls,0);
 await assert.rejects(requestOwnerAcceptance({loginLink:'http://127.0.0.1:4444/?token=x',fetchImpl}));
 assert.equal(calls,1);
});
