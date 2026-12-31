import {setTimeout as sleep} from 'node:timers/promises';
import {origin,repo,environment,must,api,getJson,checkBytes,atHead,readRelease,gitId,issue,matcher,blob,buildSnapshot} from './delivery.mjs';
import {sha,manifest} from './pages-reviewed-artifact.mjs';
import {cutoverFingerprint,dispatchDigest} from './scope.mjs';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
// Only public, credential-free GETs. The request budget includes both backoffs.
export async function publicRead(send,url,options,previousCopy){
 const {signal}=options
 must((options.method??'GET')==='GET'&&options.redirect==='error'&&!options.headers&&!options.body&&
  (url.startsWith(origin)||url.startsWith('https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-site-router?sandbox_entry=')))
 for(let attempt=0; ;attempt++){
  signal.throwIfAborted()
  let delay=350*2**attempt
  try{
   const response=await send(url,{...options,credentials:'omit'})
   if(attempt>=2||(response.status!==503&&!(response.status===200&&previousCopy&&await previousCopy(response))))return response
   const after=response.headers.get('retry-after')
   if(after!==null){
    const floor=/^\d+$/.test(after)?Number(after)*1000:Date.parse(after)-Date.now()
    if(!Number.isFinite(floor)||floor>3000)return response
    delay=Math.max(delay,floor)
   }
   await response.body?.cancel()
  }catch(e){
   if(signal.aborted||attempt>=2||!['ECONNRESET','ETIMEDOUT','EAI_AGAIN','UND_ERR_SOCKET'].includes(e?.cause?.code))throw e
  }
  await sleep(delay,undefined,{signal})
 }
}
export async function verifyMirrorFiles(handle,send){
 const total=AbortSignal.timeout(70000)
 await checkBytes(handle,(url,opts)=>publicRead(send,url,{...opts,signal:AbortSignal.any([total,opts.signal])}),true)
 total.throwIfAborted()
}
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
 const reviewed=assembleReviewed({head,workflowHead:env.GITHUB_SHA,meta,prior:JSON.parse(blob(env.GITHUB_SHA,'site-publishing/current.json')),data:readRelease(env.GITHUB_SHA,meta.target.releaseId,'09212eeb153026d78ddf6cf3116e9d7b74e3f61b'),
   run:env.GITHUB_RUN_ID,home:blob(env.GITHUB_SHA,'index.html'),workflowBlob:gitId('blob',blob(env.GITHUB_SHA,file)),scan:matcher()});
 must(env.LEAVES_CUTOVER_JOB===meta.job&&reviewed.dispatch===env.LEAVES_CUTOVER_BINDING,'PROPOSAL_CHANGED');
 matchOriginal(reviewed);return reviewed;
}
// A new, protected execution can finish only the already-published #53 mirror.
// The old run and archive establish provenance; neither authorizes a new write.
const original=Object.freeze({
 run:'52589925621',job:162728923362,workflow:'a3b39d5068df88abadc38e439664ac9b998a7474',
 guard:'e2a19521feac3870cabeed258fdf0eb5d9394d76',workflowBlob:'f394fb9ce290208eae03a2a904dcd87e99ef654a',
 fingerprint:'9373d49a1126447a9a267a4db35ef1f6705e26ae88e75e392a06a1fa9af2464d',
 output:'5bf9df3c28e61df2703d3e85a0c0776034e724397f774eed62528588802fb62e',
 archive:'9cb10fab7f1c373d1a70a42427e4bb662e4141c90d7c43b8bc660f3e00ce4b95',
 artifact:'18174207844',deployment:'a3b39d5068df88abadc38e439664ac9b998a7474',
 inventory:'6b5653c178154ed934e2124035a12d4586e8a5b33f866ae034cacd9fa5020a28'
});
function matchOriginal({scope:s,handle,fingerprint}){
 const o=original;
 must(s.attempt===1&&Number.isSafeInteger(+s.run)&&+s.run>+o.run&&s.workflowSha!==o.workflow&&
   s.workflowBlob===o.workflowBlob&&cutoverFingerprint(s)===fingerprint&&fingerprint!==o.fingerprint&&
   s.output===handle.digest&&s.output!==o.output,'FRESH_MIRROR');
 const item=handle.summary();
 must(item.repository===repo&&item.kind==='cutover'&&item.run===s.run&&item.job===s.job&&item.attempt===1&&
   item.sourceSha===s.sourceSha&&item.manifestHash===s.target.manifestHash&&item.version===s.target.releaseId&&
   item.files.length===187&&sha(JSON.stringify(item.files))===o.inventory&&sha(JSON.stringify(item))===s.output,'FILE_SCOPE');
 // The canonical output digests bind each run, including the embedded archive audit.
 // Verify the entire #53 serialization with the very same 187 bytes and audit metadata.
 must(sha(JSON.stringify({...item,run:o.run}))===o.output,'ORIGINAL_OUTPUT');
 const previous={...s,workflowSha:o.workflow,run:o.run,output:o.output};
 must(cutoverFingerprint(previous)===o.fingerprint,'ORIGINAL_SCOPE');
 return previous;
}
function requireJournal(value,fingerprint){
 const {pages:p,journal:j,finish:f}=value||{}, o=original;
 must(j?.fingerprint===o.fingerprint&&j.phase==='router-intent'&&j.deploymentId===o.deployment&&
  j.artifact?.id===o.artifact&&j.artifact.archiveDigest===o.archive&&p?.state==='succeeded'&&
  p.fingerprint===o.fingerprint&&p.artifactId===o.artifact&&p.archiveDigest===o.archive&&p.deploymentId===o.deployment&&
  f?.fingerprint===fingerprint&&f.phase==='router-intent','ORIGINAL_RECEIPT');
}
// Step 4 of this immutable job returns success only after checking the private
// Pages receipt. This is historical proof only; current bytes and journal
// remain mandatory in the protected mirror before any Git write.
export function historicalPages53(job){
 const o=original;
 must(job.id===o.job&&String(job.run_id)===o.run&&job.run_attempt===1&&
  job.head_sha===o.workflow&&job.name==='protected-cutover'&&job.status==='completed'&&
  job.conclusion==='failure'&&o.deployment===o.workflow,'ORIGINAL_JOB');
 for(const [number,name,result] of [[4,'Verify exact protected case before any upload or deployment','success'],
  [5,'Complete the approved sandbox mirror and revoke the App grants','failure']]){
  const rows=job.steps.filter(x=>x.number===number||x.name===name);
  must(rows.length===1&&rows[0].number===number&&rows[0].name===name&&rows[0].status==='completed'&&rows[0].conclusion===result,'ORIGINAL_STEPS');
 }
}
async function checkProvenance(get,previous,scope){
 const o=original,base='actions/runs/'+o.run;
 const [r,jobs,list,commit]=await Promise.all([get(base),get(base+'/attempts/1/jobs'),
  get(base+'/artifacts?name=leaves-cutover-'+o.run+'-1'),get('git/commits/'+scope.workflowSha)]);
 must(commit.sha===scope.workflowSha&&commit.parents?.length===1&&commit.parents[0].sha==='343595b8f297c9c9e2dbe025b53a2970beae1f16','CONTROL_PARENT');
 must(String(r.id)===o.run&&r.run_attempt===1&&r.status==='completed'&&r.conclusion==='failure'&&
  r.repository?.full_name===repo&&r.head_branch==='main'&&r.event==='workflow_dispatch'&&r.path===file&&
  r.head_sha===o.workflow&&r.display_title==='Sandbox | first-clean-cutover | '+dispatchDigest(previous),'ORIGINAL_RUN');
 const matches=jobs.jobs.filter(x=>x.name==='protected-cutover'),job=matches[0];
 must(jobs.total_count===jobs.jobs.length&&matches.length===1&&job.id===o.job&&String(job.run_id)===o.run&&
  job.run_attempt===1&&job.head_sha===o.workflow&&job.status==='completed'&&job.conclusion==='failure'&&
  job.steps.every(x=>x.status==='completed'),'ORIGINAL_JOB');
 for(const [number,name,result] of [[4,'Verify exact protected case before any upload or deployment','success'],
  [5,'Complete the approved sandbox mirror and revoke the App grants','failure']]){
  const rows=job.steps.filter(x=>x.number===number||x.name===name);
  must(rows.length===1&&rows[0].number===number&&rows[0].name===name&&rows[0].conclusion===result,'ORIGINAL_STEPS');
 }
 must(list.total_count===0&&Array.isArray(list.artifacts)&&list.artifacts.length===0,'ARCHIVE_CONFLICT');
 historicalPages53(job);
 return true;
}
export async function openFirstCutoverPorts(review,env,io={}){
 const {scope,handle,fingerprint}=review,previous=matchOriginal(review);
 const {send=fetch,getIdentity=aud=>issue(aud,env,send)}=io;
 const {job,run}=scope;
 must(env.GITHUB_JOB==='protected-cutover'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_RUN_ID===run&&
  env.GITHUB_SHA===scope.workflowSha&&env.CHECKED_FINGERPRINT===fingerprint&&
  dispatchDigest(scope)===env.LEAVES_CUTOVER_BINDING&&env.LEAVES_CUTOVER_JOB===job,'NEW_RUN');
 const read=async action=>{
  must(action==='cutover-case-read'||action==='cutover-journal-step');
  const identity=await getIdentity(audience);must(typeof identity==='string'&&identity.length>0);
  const body={job,fingerprint,action,...action==='cutover-journal-step'?{step:'read'}:{}};
  const resp=await send(audience,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+identity,'Content-Type':'application/json'},body:JSON.stringify(body)});
  must(resp.status===200,'READ_ORIGINAL');const response=await resp.json();must(response.ok===true,'READ_ORIGINAL');return response;
 };
 const get=part=>getJson(api+part,env,send);
 const stable=async()=>{
  const grant=await read('cutover-case-read');
  must(grant.fingerprint===fingerprint&&cutoverFingerprint(grant.scope)===fingerprint&&
   Number.isSafeInteger(grant.until)&&Date.now()<grant.until,'APPROVAL');
  requireJournal((await read('cutover-journal-step')).result,fingerprint);
  const [main,guard]=await Promise.all([get('git/ref/heads/main'),get('git/ref/heads/leaves-sandbox-guard-v1')]);
  must(main.ref==='refs/heads/main'&&main.object?.type==='commit'&&main.object.sha===scope.workflowSha&&
   guard.ref==='refs/heads/leaves-sandbox-guard-v1'&&guard.object?.type==='commit'&&guard.object.sha===original.guard&&
   Date.now()<grant.until,'SHIFT');
 };
 await stable();
 await checkProvenance(get,previous,scope);
 await verifyMirrorFiles(handle,send);
 await stable();

 return {state:'VERIFIED_MIRROR_ONLY'};
}
export function reviewSummary(review){
 matchOriginal(review);
 const s=review.scope;
 return ['## Sandbox Git mirror only','Recover the five pending Git steps and verify the private receipt.',
  'No Pages upload, Pages deployment, candidate rebuild, or Router switch in this job.',
  'Original publication #53 / '+original.run+' / attempt 1','Original artifact '+original.artifact,
  'Unchanged inventory (187 files) '+original.inventory,'Ticket '+s.job,'Fresh approval '+s.run+' / attempt 1',
  'Control commit '+s.workflowSha,'Candidate '+s.sourceSha,'Reviewed output '+s.output,'Approval fingerprint '+review.fingerprint,''].join('\n\n');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const env=process.env,reviewed=readReviewedCutover(env);
  if(process.argv[2]==='preflight'&&env.GITHUB_JOB==='cutover-preflight'){
    appendFileSync(env.GITHUB_OUTPUT,'ready=true\nfingerprint='+reviewed.fingerprint+'\n');
    appendFileSync(env.GITHUB_STEP_SUMMARY,reviewSummary(reviewed));
  }else{
    must(process.argv[2]==='protected'&&reviewed.fingerprint===env.CHECKED_FINGERPRINT);
    const r=await openFirstCutoverPorts(reviewed,env);
    console.log(r.state);
  }
 }catch{console.log('HOLD_CHECK_ORIGINAL');process.exitCode=1}
}