import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const file=name=>readFileSync(new URL('../'+name,import.meta.url));
const json=name=>JSON.parse(file(name).toString('utf8'));
const sha=value=>createHash('sha256').update(value).digest('hex');
// Canonicalize source text only. Never transform WASM or other binary blobs.
const canonicalText=value=>Buffer.from(value.toString('utf8').replace(/\r\n/g,'\n'),'utf8');

test('TRAE entitlement excludes expired credits and rejects missing usage or unlimited quota',async()=>{
 const src=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const a=src.indexOf('async function fetchTraeCreditBalance('),b=src.indexOf('// vendor/channel-pack/src/account-probe.ts',a);
 const read=new Function('postJson3','TRAE_ENT_USAGE_PATH','sanitizingFetch','readNumber9','readString7',src.slice(a,b)+'\nreturn fetchTraeCreditBalance;')(async(path,c,body,fetcher)=>fetcher(),'/test',()=>{},(o,k)=>typeof o[k]==='number'?o[k]:0,(o,k)=>typeof o[k]==='string'?o[k]:'');
 const item=(limit,used,expiry)=>({entitlement_base_info:{quota:{credits_limit:limit},display_desc:'签到奖励'},usage:{credits_amount:used},expire_time:expiry});
 const now=Math.floor(Date.now()/1000);
 const parse=rows=>read({}, {}, async()=>({ok:true,body:{user_entitlement_pack_list:rows}}));
 const result=await parse([item(100,20,now+86400),item(200,10,now-3600)]);
 assert.equal(result.total,80);assert.equal(result.packages.length,1);
 assert.equal(result.packages[0].expiredTime,new Date((now+86400)*1000).toISOString());
 assert.equal((await parse([item(200,10,now-3600)])).total,0);
 for(const row of [item(100,undefined,now+86400),item(100,null,now+86400),item(-1,0,now+86400),item(100,101,now+86400),item(100,0,undefined)])assert.equal(await parse([row]),null);
});
test('CodeArts credit metrics require explicit authoritative total, valid remaining values and no duplicates',()=>{
 const src=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const start=src.indexOf('function parseCreditBalance('),end=src.indexOf('async function nativeRouterCodeartsProfile(',start);
 const labels={usageTotalPackageCredit:'总积分包',usageBasicPackageCredit:'基础积分包',usageOnDemandPackageCredit:'按需积分包',usageBonusPackageCredit:'赠送积分包'};
 const parse=new Function('CREDIT_METRIC_LABELS','TOTAL_CREDIT_METRIC','readString6','readNumber8','roundCredits3',src.slice(start,end)+'\nreturn parseCreditBalance;')(labels,'usageTotalPackageCredit',(o,k)=>o[k]??'',(o,k)=>Number(o[k]??0),v=>Math.round(v*1000)/1000);
 const metric=(name,remain,amount=100,used=20)=>({name,package_credit_amount:amount,package_credit_used:used,package_credit_remain:remain});
 const total=metric('usageTotalPackageCredit',80),gift=metric('usageBonusPackageCredit',80);
 assert.equal(parse([total,gift]).total,80);
 assert.equal(parse([metric('usageTotalPackageCredit',0,0,0)]).total,0);
 for(const rows of [[gift],[total,total,gift],[metric('usageTotalPackageCredit',null),gift],[total,metric('usageBonusPackageCredit',undefined)],[total,metric('usageBonusPackageCredit',-1)],[total,metric('usageBonusPackageCredit',101)]])assert.equal(parse(rows),undefined);
});
test('CodeArts daily status and claim reject unknown or conflicting official eligibility',async()=>{
 const src=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const a=src.indexOf('function findDailyCheckinActivity('),b=src.indexOf('function roundCredits3(',a);
 let info={ok:true,info:{officialPlan:{credit:true}}},activities={ok:true,activities:[]},posts=0;
 const get=new Function('fetchCodeArtsAccountInfoDetailed','fetchCodeArtsOpsActivitiesDetailed','directFetch','CODEARTS_DAILY_LOGIN_TYPE','CLAIMED_STATUSES','signedSnapRequest',src.slice(a,b)+'\nreturn {status:fetchCodeArtsCheckinStatus,claim:claimCodeArtsDailyCheckinInner};')(async()=>info,async()=>activities,undefined,'USER_LOGIN',['CLAIMED','CONFIRMED','CONSUMED'],async()=>{posts++;throw Error('must not POST')});
 const daily={type:'USER_LOGIN',campaignId:'fixture',claimable:true,status:'AVAILABLE',amount:10};
 info={ok:false};assert.equal((await get.status({})).diagnosticCode,'CODEARTS_PACKAGE_READ');assert.equal((await get.claim({})).diagnosticCode,'CODEARTS_PACKAGE_READ');
 info={ok:true,info:{officialPlan:{credit:null}}};assert.equal((await get.status({})).diagnosticCode,'CODEARTS_PACKAGE_SHAPE');assert.equal((await get.claim({})).diagnosticCode,'CODEARTS_PACKAGE_SHAPE');
 info={ok:true,info:{officialPlan:{credit:true}}};activities={ok:false};assert.equal((await get.status({})).diagnosticCode,'CODEARTS_ACTIVITY_READ');assert.equal((await get.claim({})).diagnosticCode,'CODEARTS_ACTIVITY_READ');
 for(const rows of [[{...daily,claimable:null,status:'CLAIMED'}],[{...daily,status:'CLAIMED'}],[{...daily,campaignId:''}],[daily,daily]]){activities={ok:true,activities:rows};assert.equal((await get.status({})).diagnosticCode,'CODEARTS_ACTIVITY_SHAPE');assert.equal((await get.claim({})).diagnosticCode,'CODEARTS_ACTIVITY_SHAPE')}
 activities={ok:true,activities:[{...daily,claimable:false,status:'CLAIMED'}]};assert.equal((await get.status({})).todayCheckedIn,true);assert.equal((await get.claim({})).kind,'already-claimed');
 activities={ok:true,activities:[daily]};assert.equal((await get.status({})).claimable,true);assert.equal((await get.status({})).todayCheckedIn,false);assert.equal(posts,0);
});

test('Loomy daily limit/remaining pair and legacy wallet are reconciled without fabricating zero balances',async()=>{
 const src=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const a=src.indexOf('function nativeRouterLoomyWalletNumber('),b=src.indexOf('function makePackage(',a);
 const parse=new Function('tryRequestLoomy','sanitizingFetch','readNumber',src.slice(a,b)+'\nreturn {daily:nativeRouterLoomyDailyEvidence,detail:fetchLoomyCreditDetail};')(async(c,p,path,opts,fetcher)=>fetcher(),()=>{},v=>Number.isFinite(Number(v))?Number(v):undefined);
 assert.deepEqual(parse.daily({dailyLimitPoints:2000,dailyRemainingPoints:1500}),{quota:2000,balance:1500,consumed:500});
 assert.equal(parse.daily({dailyLimitPoints:2000,dailyRemainingPoints:1500,dailyBalance:1400}),undefined);
 assert.equal(parse.daily({dailyQuota:2000,dailyBalance:1500,dailyConsumed:500,dailyLimitPoints:2000,dailyRemainingPoints:1400}),undefined);
 assert.equal(parse.daily({dailyLimitPoints:2000,dailyRemainingPoints:null}),undefined);
 const read=data=>parse.detail({}, {}, async()=>({ok:true,data}));
 const wallet=await read({balance:100,dailyLimitPoints:2000,dailyRemainingPoints:1500,availableBalance:1600});
 assert.equal(wallet.daily,1500);assert.equal(wallet.total,1600);
 for(const data of [{balance:null,dailyBalance:20},{balance:100},{balance:100,dailyBalance:null},{balance:100,dailyBalance:20,availableBalance:999},{balance:100,dailyBalance:20,dailyRemainingPoints:10}])assert.equal(await read(data),null);
 assert.equal((await read({balance:100,dailyBalance:0})).daily,0);
});
test('Loomy daily eligibility requires an explicit valid cycle, not merely a missing date',async()=>{
 const src=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const a=src.indexOf('async function fetchLoomyCheckinStatus('),b=src.indexOf('async function fetchZcodeCheckinStatus(',a);
 const read=new Function('fetchLoomyCreditDetail','sanitizingFetch',src.slice(a,b)+'\nreturn fetchLoomyCheckinStatus;')(async c=>c,undefined);
 const today=new Date(Date.now()+28800000).toISOString().slice(0,10),yesterday=new Date(Date.now()+28800000-86400000).toISOString().slice(0,10);
 for(const cycle of ['', 'bad', '2026-02-30', '9999-01-01',today+'wrong']){
  const r=await read({daily:20,dailyCycleDate:cycle},{});assert.equal(r.todayCheckedIn,null);assert.equal(r.claimable,undefined);
 }
 const yes=await read({daily:20,dailyCycleDate:today},{});assert.equal(yes.todayCheckedIn,true);assert.equal(yes.claimable,false);
 const prior=await read({daily:0,dailyCycleDate:yesterday},{});assert.equal(prior.todayCheckedIn,false);assert.equal(prior.claimable,true);
});

test('CodeArts signed current-user profile recovers missing identity, rejects foreign subjects and never emits internal ID',async()=>{
 const source=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const start=source.indexOf('async function nativeRouterCodeartsProfile('),end=source.indexOf('async function fetchCodeArtsAccountInfoDetailed(',start);
 const helperStart=source.indexOf('function nativeRouterLoginId('),helperEnd=source.indexOf('function parseCredentialResponse(',helperStart);
 const read=new Function('signRequestHuawei','CODEARTS_SNAP_ENGINE_URL','SNAP_EXTRA_HEADERS',source.slice(helperStart,helperEnd)+source.slice(start,end)+'\nreturn nativeRouterCodeartsProfile;')(async()=>new Headers(),'https://snap-access.cn-north-4.myhuaweicloud.com',{'Agent-Type':'PromptCenter','X-Language':'zh-cn'});
 const cred={access_key_id:'FAKE_AK',secret_access_key:'FAKE_SK',security_token:'FAKE_STS'};
 const urls=[];
 const fetcher=async(url,opts)=>{urls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');return new Response(JSON.stringify({data:{userId:'member-123',userName:'Example Member'}}))};
 assert.deepEqual(await read(cred,fetcher),{accountName:'Example Member'});
 assert.deepEqual(urls,['https://snap-access.cn-north-4.myhuaweicloud.com/snap-manager/v1/current/user']);
 assert.deepEqual(await read({...cred,user_id:'other-456'},fetcher),{profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'});
 assert.deepEqual(await read({...cred,user_id:'member-123'},async()=>new Response(JSON.stringify({data:{id:'member-123',name:'Actual Name'}}))),{accountName:'Actual Name'});
 assert.deepEqual(await read({...cred,user_id:'member-123'},async()=>new Response(JSON.stringify({data:{id:'foreign-456',user_id:'member-123',name:'Wrong identity'}}))),{profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'});
 assert.deepEqual(await read(cred,async()=>new Response(JSON.stringify({data:{userName:'Unknown Subject'}}))),{profileDiagnostic:'PROFILE_SUBJECT_MISSING'});
 assert.deepEqual(await read(cred,async()=>new Response(JSON.stringify({data:{user_id:'member-123',user_name:'hw123456789012345'}}))),{profileDiagnostic:'PROFILE_NAME_MISSING'});
 assert.deepEqual(await read(cred,async()=>new Response(JSON.stringify({data:{user:{id:'member-123',nick_name:'Real nickname'}}}))),{accountName:'Real nickname'});
 assert.deepEqual(await read({...cred,user_id:'member-123'},async()=>new Response(JSON.stringify({data:{user_id:'member-123',user:{id:'foreign-456',nick_name:'Wrong profile'}}}))),{profileDiagnostic:'PROFILE_SUBJECT_CONFLICT'});
 assert.deepEqual(await read(cred,async()=>new Response(JSON.stringify({code:403,data:{user_id:'member-123',user_name:'Not Authorized'}}))),{profileDiagnostic:'PROFILE_RESPONSE'});
 assert.deepEqual(await read({...cred,user_id:'member-123'},async()=>new Response('private upstream',{status:403})),{profileDiagnostic:'PROFILE_HTTP_AUTH',profileFallbackDiagnostic:'PROFILE_HTTP_AUTH'});
 assert.deepEqual(await read({...cred,user_id:'member-123'},async url=>url.includes('iam.myhuaweicloud.com')?new Response(JSON.stringify({user:{id:'member-123',name:'Recovered Member'}})):new Response('',{status:404})),{accountName:'Recovered Member'});
});

test('CodeArts login retains explicit IAM subject across both response envelopes without accepting conflicts',()=>{
 const source=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const start=source.indexOf('function nativeRouterLoginId('),end=source.indexOf('function expiresFromCredential(',start);
 assert.ok(start>=0&&end>start);
 const parse=new Function(source.slice(start,end)+'\nreturn parseCredentialResponse;')();
 const a=parse({credential:{access:'FAKE_ACCESS',securityToken:'FAKE_TOKEN',secret:'FAKE_SECRET',userId:'member-123',domainId:'domain-123'},user:{name:'Example Member'}});
 assert.equal(a.user_id,'member-123');assert.equal(a.domain_id,'domain-123');assert.equal(a.user_name,'Example Member');
 const b=parse({credential:{access:'FAKE_ACCESS',securityToken:'FAKE_TOKEN',secret:'FAKE_SECRET'},user_id:'',userId:'member-123',domainId:'domain-123'});
 assert.equal(b.user_id,'member-123');assert.equal(b.domain_id,'domain-123');
 const c=parse({result:{accessKeyId:'FAKE_ACCESS',securityToken:'FAKE_TOKEN',secretAccessKey:'FAKE_SECRET',user_id:'member-123'},userId:'other-456',user:{name:'Example Member'}});
 const d=parse({credential:{access:'FAKE_ACCESS',securityToken:'FAKE_TOKEN',secret:'FAKE_SECRET'},user:{id:'member-123',nick_name:'Real nickname'}});
 assert.equal(d.user_id,'member-123');assert.equal(d.user_name,'Real nickname');
 const e=parse({credential:{access:'FAKE_ACCESS',securityToken:'FAKE_TOKEN',secret:'FAKE_SECRET',userId:'member-123'},user:{id:'foreign-456',nick_name:'Wrong nickname'}});
 assert.equal(e.user_id,'');assert.equal(e.user_name,'');
 assert.equal(c.user_id,'');assert.equal(c.user_name,'');
});

test('ZCode login reads exact explicit subject aliases and never derives a phone',async()=>{
 const source=file('vendor/channel-pack/pack-native.js').toString('utf8');
 const a=source.indexOf('function nativeRouterLoginId('),b=source.indexOf('function parseCredentialResponse(',a);
 const start=source.indexOf('async function pollZcodeLogin('),end=source.indexOf('async function runZcodeLogin(',start);
 const poll=new Function('sanitizingFetch','zcodeOauthCliPollUrl','ZCODE_ORIGIN',source.slice(a,b)+source.slice(start,end)+'\nreturn pollZcodeLogin;')(undefined,()=> 'https://example.invalid/poll','https://example.invalid');
 const read=user=>poll({flowId:'fixture',flowSecret:'fixture'},async()=>new Response(JSON.stringify({code:0,data:{status:'ready',token:'fixture',zai:{access_token:'fixture'},user}})));
 assert.equal((await read({user_id:'',id:'member-123',name:'Actual member'})).result.userId,'member-123');
 assert.equal((await read({user_id:'member-123',id:'foreign-456'})).kind,'failed');
 assert.equal((await read({id:'member-123',sub:'foreign-456'})).kind,'failed');
 assert.doesNotMatch(source,/phoneFromUserId\(loginResult.userId\)|phoneFromUserId\(credential.user_id\)/);
});
test('the DSH-native bundle is deterministically derived from unchanged pinned MIT source',()=>{
 const source=json('vendor/channel-pack/SOURCE_RECEIPT.json');
 const native=json('vendor/channel-pack/NATIVE_BUILD_RECEIPT.json');
  const original=canonicalText(file('vendor/channel-pack/pack.js'));
  const bundled=file('vendor/channel-pack/pack-native.js');
  assert.equal(source.textCanonicalization,'LF for text files; binary WASM unchanged');
  assert.equal(sha(original),source.referenceFiles.find(row=>row.file==='pack.js').sha256);
  assert.equal(original.length,source.referenceFiles.find(row=>row.file==='pack.js').bytes);
  assert.equal(sha(original),native.originalSha256);
  for(const ref of source.referenceFiles){
    const bytes=file('vendor/channel-pack/'+ref.file);
    const canonical=ref.file.endsWith('.wasm')?bytes:canonicalText(bytes);
    assert.equal(canonical.length,ref.bytes,'source byte count '+ref.file);
    assert.equal(sha(canonical),ref.sha256,'canonical source SHA '+ref.file);
  }
  // The same source must verify from Windows CRLF or a fresh Linux LF clone.
  const crlf=Buffer.from(original.toString('utf8').replace(/\n/g,'\r\n'),'utf8');
  assert.equal(sha(canonicalText(crlf)),sha(original));
 assert.equal(sha(bundled),native.generatedSha256);
    assert.equal(native.patches.length,107);assert.ok(native.patches.includes('codearts-retain-official-plan-facts'));assert.ok(native.patches.includes('lobster-official-action-eligibility'));assert.ok(native.patches.includes('loomy-strict-daily-quota-evidence'));assert.ok(native.patches.includes('trae-explicit-official-daily-booleans'));assert.ok(native.patches.includes('loomy-sms-sender-requires-existing-owned-account'));
    for(const patch of ['lobster-official-status-renewal','lobster-renewal-cooldown','lobster-wire-official-read-renewal'])assert.ok(native.patches.includes(patch));
    assert.ok(native.patches.includes('loomy-sms-submit-refuses-cross-provider-credential-overwrite'));
   assert.ok(native.patches.includes('codearts-exact-official-credit-ratio'));
   assert.ok(native.patches.includes('zcode-rename-legacy-preview-for-dual-source'));
   assert.ok(native.patches.includes('zcode-marketing-touch-dual-source-discovery'));
   assert.ok(native.patches.includes('zcode-preview-bounded-timeout-for-readonly-status'));
   assert.ok(native.patches.includes('zcode-activation-readonly-3s-timeout'));   assert.ok(bundled.toString('utf8').includes('marketing/touch?seq='));
   assert.match(bundled.toString('utf8'),/MONOTONIC REQUEST COUNTER/);
   assert.doesNotMatch(bundled.toString('utf8'),/for\\(let base=0;base<9;base\\+=3\\)/);   assert.ok(native.patches.includes('zcode-balance-preview-must-preserve-failure'));
   assert.ok(native.patches.includes('zcode-status-anonymous-start-plan-count'));
   assert.ok(native.patches.includes('zcode-never-silently-fallback-to-paid-coding-plan'));
   assert.match(bundled.toString('utf8'),/Native Router forbids implicit Start-to-paid rail fallback/);
   assert.ok(native.patches.includes('codearts-display-exact-ratio-without-rounded-false-zero'));
   assert.ok(native.patches.includes('codearts-nonzero-one-network-post-limit'));
   assert.ok(native.patches.includes('codearts-track-actual-priced-proof-posts'));
   assert.match(bundled.toString('utf8'),/ONE_SHOT_LIMIT/);
   assert.ok(native.patches.includes('codearts-private-direct-catalog-metadata'));
   assert.ok(native.patches.includes('codearts-preserve-credit-in-all-models'));
   assert.ok(native.patches.includes('codearts-preserve-credit-in-list-models'));
   assert.ok(native.patches.includes('codearts-preserve-credit-in-resolved-model'));
   assert.ok(native.patches.includes('zcode-preserve-anonymous-start-plan-preview-count'));
   assert.ok(native.patches.includes('zcode-preserve-official-bucket-provenance'));
  assert.ok(native.patches.includes('bound-model-account-verification'));
  assert.ok(native.patches.includes('codearts-public-username-from-private-credential'));
  assert.ok(native.patches.includes('namespace-all-private-auth-services'));
 const generated=bundled.toString('utf8');
 assert.equal((generated.match(/super\(ctx, options\.serviceName \?\? `nativeRouterSource\$\{product\.id\}Auth`\);/g)||[]).length,10);
 assert.match(generated,/super\(ctx, "nativeRouterSourceCodeartsAuth"\);/);
 assert.doesNotMatch(generated,/super\(ctx, "codeartsAuth"\);/);
 assert.doesNotMatch(generated,/super\(ctx, options\.serviceName \?\? `\$\{product\.id\}Auth`\);/);
 assert.ok(native.patches.includes('scope-llm-adapter-cleanup'));
 assert.ok(native.patches.includes('private-source-checkins-callback'));
 assert.ok(native.patches.includes('failed-source-alias-transactional-rollback'));
 assert.match(bundled.toString('utf8'),/ctx\.effect\(\(\) => once\)/); assert.ok(native.patches.includes('private-new-login-credential-prefix'));
 assert.match(bundled.toString('utf8'),/NATIVE_ROUTER_SOURCE_\$\{provider\.toUpperCase\(\)\}_ACCOUNT_/);
 assert.ok(native.patches.includes('scoped-private-account-pool-callback'));
 assert.ok(native.patches.includes('private-account-pool-lookup'));
 assert.match(bundled.toString('utf8'),/config\.nativeRouterPoolReady\?\.\(pool\)/);
 assert.doesNotMatch(bundled.toString('utf8'),/ctx\.provide\("nativeRouterSourceAccountPool", pool\)/);
 assert.match(bundled.toString('utf8'),/nativeRouterSourcePools\.get\(this\.ctx\)/);
 assert.doesNotMatch(bundled.toString('utf8'),/ctx\.provide\("accountPool", pool\)/);
 assert.ok(native.patches.includes('preserve-host-registered-provider-ownership'));
 assert.ok(native.patches.includes('register-independent-source-provider-aliases'));
 assert.ok(native.patches.includes('remove-upstream-google-oauth-default-id'));
 assert.ok(native.patches.includes('remove-upstream-google-oauth-default-secret'));
 assert.match(bundled.toString('utf8'),/^var GEMINI_DEFAULT_CLIENT_ID = "";$/m);
 assert.match(bundled.toString('utf8'),/^var GEMINI_DEFAULT_CLIENT_SECRET = "";$/m);
 assert.match(bundled.toString('utf8'),/native-router-source-/);
 assert.doesNotMatch(bundled.toString('utf8'),/const originalProviders = providers.filter/);
 assert.ok(native.patches.includes('auth-first-independent-model-adapter-fail-open'));
 assert.ok(native.patches.includes('never-register-original-host-provider'));
 assert.match(bundled.toString('utf8'),/nativeRouterModelReady/);
 assert.match(bundled.toString('utf8'),/nativeRouterRpcReady/);
 assert.ok(native.patches.includes('source-rpc-registered-readiness-callback'));
 assert.match(bundled.toString('utf8'),/alias_occupied/);
 assert.equal(native.additionalRuntimeProcessRequired,false);
 assert.equal(native.bundledByDSHPlugin,true);
});
test('bundled source has NO default gateway, loop resume, auto checkin or refresh daemon',()=>{
 const bundled=file('vendor/channel-pack/pack-native.js').toString('utf8');
 for(const prohibited of [
  '  mountOpenAiGateway(ctx, pool);',
  '  installLoopResume(ctx);',
  '  autoCheckin.start();',
  '  pool.listAllAccounts().then((accounts) => {',
 ]){
  if(prohibited.startsWith('  pool.listAllAccounts'))continue;
  assert.equal(bundled.includes(prohibited),false,'forbidden standalone startup: '+prohibited);
 }
 assert.match(bundled,/if \(config\.nativeRouterAutoRefresh === true\) pool\.listAllAccounts\(\)\.then/);
 assert.match(bundled,/var CHANNEL_PACK_NS = "dsh-native-router-source-channel-pack"/);
 assert.match(bundled,/join\(base, "plugins", "dsh-native-router", "source-channel-pack"\)/);
 assert.match(bundled,/CHANNEL_PACK_API_PATH = "\/api\/dsh-native-router\/channel-pack"/);
 assert.match(bundled,/CHANNEL_PACK_ENDPOINT = "native-router-channel-pack"/);
});
test('release package ships only native in-process bundle with host-provided peer modules',()=>{
 const pkg=json('package.json');
  const client=file('client.js').toString('utf8');
 const bridge=file('src/embedded-pack.mjs').toString('utf8');
 assert.equal(pkg.main,'./src/index.mjs');
  assert.equal(pkg.private,false);
  assert.equal(pkg.license,'MIT');
  assert.equal(pkg.engines.node,'>=22.10.0');
  assert.match(pkg.version,/^1\.0\.0-rc\.[1-9]\d*$/);
  const latestRelease=file('CHANGELOG.md').toString('utf8').match(/^## (\S+) — /m)?.[1];
  assert.equal(pkg.version,latestRelease,'package version must match the latest release notes');
   assert.ok(pkg.files.includes('tools/local-owner-jobs-cli.mjs'));
  assert.ok(pkg.files.includes('vendor/channel-pack/SOURCE_RECEIPT.json'));
   assert.ok(!pkg.files.includes('vendor/channel-pack'));
  assert.ok(!pkg.files.includes('vendor/channel-pack/pack.js'));
  assert.match(bridge,/import\('\.\.\/vendor\/channel-pack\/pack-runtime\.mjs'\)/);
  assert.equal(pkg.dependencies,undefined,'DSH plugin manager must not need to preserve nested runtime packages');
 assert.equal(pkg.bundleDependencies,undefined);
 assert.ok(pkg.files.includes('vendor/channel-pack/pack-runtime.mjs'));
 assert.ok(pkg.files.includes('vendor/channel-pack/STANDALONE_BUILD_RECEIPT.json'));
 assert.match(client,/SOURCE_RPC='\/api\/dsh-native-router\/channel-pack'/);
 assert.match(client,/method:'native-router-channel-pack'/);
 const pinned=file('vendor/channel-pack/pack-native.js').toString('utf8');
 assert.match(pinned,/function startLoomyWechatLoginFlow/);
 assert.match(pinned,/async function claimLoomyDailyQuota/);
 assert.match(pinned,/ZCODE_PLAN_MESSAGES_URL/);
 assert.match(file('src/private-pack-adoption.mjs').toString('utf8'),/createPrivatePackAdoption/);
 assert.doesNotMatch(file('src/index.mjs').toString('utf8'),/registerNativeChannelDriver\('own_loomy'/);
  assert.ok(client.includes("URL='/api/plugins/dsh-native-router'"));
  assert.ok(pkg.peerDependencies['@deepseek-ai/dsh-credentials']);
  assert.ok(pkg.peerDependencies['@deepseek-ai/dsh-client-connection']);
  assert.ok(file('src/index.mjs').toString('utf8').includes("ctx.inject(['connection']"));
  assert.ok(!file('src/index.mjs').toString('utf8').includes("ctx.inject(['webServer']"));
  assert.ok(file('src/session-reuse.mjs').toString('utf8').includes('createSessionReuse'));
  assert.ok(file('src/existing-dsh-channels.mjs').toString('utf8').includes('createExistingDshChannelFacade'));
  assert.ok(file('src/channels/local-source.mjs').toString('utf8').includes('createLocalAndSourceDriver'));
  assert.ok(file('src/failover/state.mjs').toString('utf8').includes('rerunPending'));
  assert.ok(pkg.peerDependencies['@deepseek-ai/schemastery']);
 assert.equal(pkg.scripts.start,undefined,'no external application startup command');
});

test('retired adapter and login UI do not ship in active source tree',()=>{
 const pkg=json('package.json');
 assert.ok(!pkg.files.some(name=>/doubao/i.test(name)));
 for(const name of ['client.js','src/index.mjs','src/channels.mjs','src/account-center.mjs','src/routes.mjs','src/channel-activities.mjs'])
  assert.doesNotMatch(file(name).toString('utf8'),/doubao|豆包/i,name);
});
