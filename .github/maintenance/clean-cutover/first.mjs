import {repo,environment,must,api,getJson,verifyArchive,deliverArchive,waitPublic,atHead,readRelease,gitId,issue,matcher,blob,buildSnapshot} from './delivery.mjs';
import {sha,manifest} from './pages-reviewed-artifact.mjs';
import {cutoverFingerprint,dispatchDigest} from './scope.mjs';
import {runProtectedPages} from './first-clean-cutover-pages-job.mjs';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const audience='https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-website-publisher/sandbox-core';
const file='.github/workflows/leaves-sandbox-app-check.yml';
export function assembleReviewed({head,meta,prior,data,run,home,workflowBlob,scan,workflowHead}){
 const {job,base,target,spec}=meta;
 must(head==='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2'&&meta.prepare==='52520301139'&&workflowHead!==head&&/^[a-f0-9]{40}$/.test(workflowHead)&&Number(run)>52522122135&&meta.job==='sb-only-81-100015-100017-2c45a67c-250468511207');
 const current={...meta.current,previousCommit:head,operationId:sha(job+'/'+head)};
 must(job===['sb-only',base.revision,base.releaseId.split('.').at(-1),target.releaseId.split('.').at(-1),target.manifestHash.slice(0,8),meta.parent.slice(0,12)].join('-')&&current.previousReleaseId===base.releaseId&&
  current.releaseId===target.releaseId&&target.revision===base.revision+1&&current.manifestHash===target.manifestHash&&
  current.previousCommit===head&&current.operationId===sha(job+'/'+head),'FIRST_POINTER');

 must(prior.releaseId===base.releaseId&&prior.manifestHash===base.manifestHash&&prior.environment==='sandbox');

 must(sha(data.get(manifest))===target.manifestHash);

 const {handle,input,policy}=buildSnapshot({kind:'cutover',current,home,job,run,sourceSha:head,releases:new Map([[target.releaseId,data]])},scan);
 const scope={repository:repo,ref:'refs/heads/main',environment,job,run,attempt:1,sourceSha:head,
   head:meta.parent,workflowSha:workflowHead,workflowBlob,base,target,spec,output:handle.digest};
 const fingerprint=cutoverFingerprint(scope);
 return {scope,handle,fingerprint,dispatch:dispatchDigest(scope),input,policy};
}
export function readReviewedCutover(env){
 atHead(env);
 const head='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2',meta=JSON.parse(blob(env.GITHUB_SHA,'.github/maintenance/clean-cutover/first-case.json'));
 must(/^[1-9][0-9]{1,19}$/.test(meta.prepare)&&meta.prepare!==env.GITHUB_RUN_ID,"ORIGINAL_RUN");
 const reviewed=assembleReviewed({head,workflowHead:env.GITHUB_SHA,meta,prior:JSON.parse(blob(env.GITHUB_SHA,'site-publishing/current.json')),data:readRelease(env.GITHUB_SHA,meta.target.releaseId),
   run:env.GITHUB_RUN_ID,home:blob(env.GITHUB_SHA,'index.html'),workflowBlob:gitId('blob',blob(env.GITHUB_SHA,file)),scan:matcher()});
 must(env.LEAVES_CUTOVER_JOB===meta.job&&reviewed.dispatch===env.LEAVES_CUTOVER_BINDING,'PROPOSAL_CHANGED');
 return reviewed;
}
export async function openFirstCutoverPorts({scope,handle,fingerprint},env,io={}){
 const {send=fetch,getIdentity=aud=>issue(aud,env,send),upload=deliverArchive,delay}=io;
 const {job,run}=scope;
 must(env.GITHUB_JOB==='protected-cutover'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_RUN_ID===run&&env.GITHUB_SHA===scope.workflowSha&&
  scope.sourceSha==='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2'&&scope.workflowSha!==scope.sourceSha&&dispatchDigest(scope)===env.LEAVES_CUTOVER_BINDING&&env.LEAVES_CUTOVER_JOB===job&&cutoverFingerprint(scope)===fingerprint&&scope.output===handle.digest);
 const request=async(action,more={})=>{
  const identity=await getIdentity(audience);must(typeof identity==='string'&&identity.length>0);
  const resp=await send(audience,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+identity,'Content-Type':'application/json'},body:JSON.stringify({job,fingerprint,action,...more})});
  must(resp.status===200,'READ_ORIGINAL');const response=await resp.json();must(response.ok===true,'READ_ORIGINAL');return response;
 };
 const granted=async()=>{
  const grant=await request('cutover-case-read');
  must(grant.fingerprint===fingerprint&&cutoverFingerprint(grant.scope)===fingerprint&&Number.isSafeInteger(grant.until)&&Date.now()<grant.until,'APPROVAL');
 };
 const get=part=>getJson(api+part,env,send);
 const stable=async()=>{await granted();must((await get('git/ref/heads/main')).object?.sha===scope.workflowSha,'SHIFT')};
 const journal=async(step,fields={})=>(await request('cutover-journal-step',{step,...fields})).result;
 await stable();
 const name='leaves-cutover-'+run+'-1';
 let row=(await journal('read')).journal;
 if(!row){
  const absent=await get('actions/runs/'+run+'/artifacts?name='+name);
  must(absent.total_count===0&&absent.artifacts?.length===0,'READ_ORIGINAL');
  const claim=await journal('upload-intent',{epoch:0});
  must(claim?.journal?.epoch===1&&claim.journal.phase==='upload-intent'&&claim.journal.fingerprint===fingerprint);
  await stable();
  const found=await upload(handle,name);
  await verifyArchive(name,found,env,get);
  row=(await journal('artifact-known',{epoch:1,artifactId:found.id,archiveDigest:found.archiveDigest})).journal;
 }
 must(row?.fingerprint===fingerprint&&row.artifact,'READ_ORIGINAL');
 await verifyArchive(name,row.artifact,env,get);
 if(row.phase==='artifact-known')row=(await journal('deploy-intent',{epoch:2})).journal;
 if(row.phase==='deploy-intent'){
  await stable();
  const result=await runProtectedPages({scope,artifact:row.artifact,env:{...env,LEAVES_CUTOVER_BINDING:fingerprint},getPagesIdentity:()=>getIdentity(),
   send,delay,pollCount:36,report:async({action,artifactId,archiveDigest,deploymentId})=>{
    const r=await journal(action,{epoch:3,artifactId,archiveDigest,...deploymentId?{deploymentId}:{}});
    return {...r.pages,mayCreate:r.claimed===true,until:r.until};
   }});
  must(result.state==='RECORDED','READ_ORIGINAL');
  await waitPublic(handle,send,true,delay);
  await stable();
  row=(await journal('pages-ready',{epoch:3,deploymentId:result.deploymentId})).journal;
 }
 const proof=await journal('read');
 must(row.phase==='pages-ready'&&proof.journal.phase==='pages-ready'&&proof.pages.state==='succeeded'&&
  proof.journal.fingerprint===fingerprint&&proof.pages.deploymentId===row.deploymentId&&proof.pages.artifactId===row.artifact.id);
 return {state:'WAIT_OWNER_ROUTER',deploymentId:row.deploymentId};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const env=process.env,reviewed=readReviewedCutover(env);
  if(process.argv[2]==='preflight'&&env.GITHUB_JOB==='cutover-preflight'){
    appendFileSync(env.GITHUB_OUTPUT,'ready=true\nfingerprint='+reviewed.fingerprint+'\n');
    appendFileSync(env.GITHUB_STEP_SUMMARY,'Sandbox review · '+reviewed.scope.job+' · '+reviewed.scope.run+' / 1\n\nCommit '+reviewed.scope.sourceSha+'\n\nOutput '+reviewed.scope.output+'\n\nOwner review '+reviewed.fingerprint+'\n');
  }else{
    must(process.argv[2]==='protected'&&reviewed.fingerprint===env.CHECKED_FINGERPRINT);
    const r=await openFirstCutoverPorts(reviewed,env);
    console.log(r.state);
  }
 }catch{console.log('HOLD_CHECK_ORIGINAL');process.exitCode=1}
}