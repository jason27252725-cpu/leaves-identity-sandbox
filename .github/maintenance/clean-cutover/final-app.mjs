import {pathToFileURL} from 'node:url';
import {cutoverFingerprint,dispatchDigest} from './scope.mjs';
import {mirrorFive} from './mirror-five.mjs';
import {issue,atHead} from './delivery.mjs';
import { isDeepStrictEqual as same } from 'node:util';
import { createPrivateKey, createPublicKey, createHash, sign } from 'node:crypto';
const endpoint='https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-website-publisher/sandbox-core';
const oid=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const delay=n=>new Promise(r=>setTimeout(r,n));
export async function finalize(e,fetch=globalThis.fetch,pause=delay){
 const requireMatch = (ok, code) => { if (!ok) throw Error(code) }
const repo = 'jason27252725-cpu/leaves-identity-sandbox'
const file = '.github/workflows/leaves-sandbox-app-check.yml'
const sha = e.GITHUB_SHA
requireMatch(e.GITHUB_SERVER_URL === 'https://github.com' && e.GITHUB_REPOSITORY === repo &&
             e.GITHUB_REPOSITORY_ID === '1439891608' && e.GITHUB_REPOSITORY_OWNER_ID === '250059375', 'STOP_REPO')
requireMatch(e.GITHUB_ACTOR_ID === '250059375' && e.GITHUB_ACTOR === 'jason27252725-cpu' &&
             e.GITHUB_TRIGGERING_ACTOR === e.GITHUB_ACTOR, 'STOP_ACTOR')
requireMatch(e.GITHUB_EVENT_NAME === 'workflow_dispatch' && e.GITHUB_RUN_ATTEMPT === '1', 'STOP_EVENT')
requireMatch(e.GITHUB_REF_TYPE === 'branch' && e.GITHUB_REF === 'refs/heads/main' &&
             e.GITHUB_WORKFLOW_REF === repo + '/' + file + '@refs/heads/main' &&
             /^[0-9a-f]{40}$/.test(sha) && e.GITHUB_WORKFLOW_SHA === sha, 'STOP_SOURCE')
const expected = {"repository_id":1439891608,"environment_id":31826241560,"app_id":6355431,"installation_id":196359541}
let binding
try { binding = JSON.parse(e.LEAVES_SANDBOX_BINDING) } catch { throw Error('STOP_BINDING') }
requireMatch(binding && Object.keys(binding).length === Object.keys(expected).length &&
             Object.keys(expected).every(k => binding[k] === expected[k]), 'STOP_BINDING')
const account=250059375
const login='jason27252725-cpu'
const slug='leaves-sandbox-publisher'
const appPath='/app/installations/'+expected.installation_id
const headPath='/repos/'+repo+'/git/ref/heads/main'
const guardPath='/repos/'+repo+'/git/ref/heads/leaves-sandbox-guard-v1'
const allowed=new Map([
  [headPath,'GET'], [guardPath,'GET'],
  ['/app','GET'], ['/app/installations?per_page=2','GET'], [appPath,'GET'],
  [appPath+'/access_tokens','POST'], ['/installation/repositories?per_page=2','GET'],
  ['/installation/token','DELETE']
])
const request=async(path,bearer,writer=false)=>{
  const method=allowed.get(path)
  requireMatch(method && typeof bearer==='string' && bearer.length>0,'STOP_REQUEST')
  return fetch('https://api.github.com'+path,{
    method, redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Accept:'application/vnd.github+json','User-Agent':'leaves-sandbox-app-check',
      'Content-Type':'application/json',Authorization:'Bearer '+bearer},
    // First prove the entire installation. Limit the optional second grant by numeric ID.
    ...(method==='POST'?{body:JSON.stringify(writer
      ? {repository_ids:[expected.repository_id],permissions:{contents:'write',metadata:'read'}}
      : {permissions:{metadata:'read'}})}:{})
  })
}
const readOne=async(path,auth)=>{
  const r=await request(path,auth)
  requireMatch(r.status===200 && !r.headers.get('link'),'STOP_UNCONFIRMED')
  return r.json()
}
function signedIdentity(){
  requireMatch(e.RUNNER_DEBUG!=='1'&&!!e.LEAVES_SANDBOX_APP_PEM,'STOP_SIGNER')
  let key
  try { key=createPrivateKey(e.LEAVES_SANDBOX_APP_PEM) }finally {delete e.LEAVES_SANDBOX_APP_PEM}
  requireMatch(key.asymmetricKeyType==='rsa','STOP_SIGNER')
  // GitHub App fingerprint: SHA-256 of DER SubjectPublicKeyInfo, in padded Base64.
  // Pin the hash of that ASCII text, without "SHA256:" or a trailing newline.
  const spki=createPublicKey(key).export({type:'spki',format:'der'})
  const fingerprint=createHash('sha256').update(spki).digest('base64')
  const pin=createHash('sha256').update(fingerprint,'ascii').digest('hex')
  requireMatch(pin==='fbd73cbce719afcaaa41d980f85ad71b1677ea8d99b9c0c3e408f07cb956435a','STOP_SIGNER_MISMATCH')
  const now=Math.floor(Date.now()/1000)
  const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
  const base=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iat:now-60,exp:now+240,iss:String(expected.app_id)})
  return base+'.'+sign('RSA-SHA256',Buffer.from(base),key).toString('base64url')
}
function matches(i){
  return i?.app_id===expected.app_id&&i.id===expected.installation_id&&i.app_slug===slug&&
    i.account?.id===account&&i.account.login===login&&i.target_id===account&&i.target_type==='User'&&
    i.repository_selection==='selected'&&i.suspended_at===null&&!!i.updated_at&&
    same(i.permissions,{contents:'write',metadata:'read'})
}
async function confirmInstall(jwt){
  const all=await readOne('/app/installations?per_page=2',jwt)
  requireMatch(Array.isArray(all)&&all.length===1&&matches(all[0]),'STOP_INSTALL')
  const i=await readOne(appPath,jwt)
  requireMatch(matches(i)&&i.updated_at===all[0].updated_at,'STOP_INSTALL')
  return i.updated_at
}
 requireMatch(e.GITHUB_ACTIONS==='true'&&e.GITHUB_JOB==='protected-cutover'&&e.CHECK_MODE==='first-clean-cutover'&&
  e.RUNNER_DEBUG!=='1'&&/^[a-f0-9]{64}$/.test(e.CHECKED_FINGERPRINT),'STOP_SOURCE');
 const fp=e.CHECKED_FINGERPRINT,job=e.LEAVES_CUTOVER_JOB;
 const post=async payload=>{
  const proof=await issue(endpoint,e,fetch);
  const r=await fetch(endpoint,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+proof,'Content-Type':'application/json'},body:JSON.stringify({job,fingerprint:fp,...payload})});
  requireMatch(r.status===200,'ORIGINAL_ONLY');
  const x=await r.json();requireMatch(x.ok===true,'ORIGINAL_ONLY');return x;
 };
 const step=(step,fields={})=>post({action:'cutover-journal-step',step,...fields});
 const {scope:s,until,fingerprint}=await post({action:'cutover-case-read'});
 requireMatch(fingerprint===fp&&cutoverFingerprint(s)===fp&&s.repository===repo&&s.sourceSha==='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2'&&sha!==s.sourceSha&&s.workflowSha===sha&&
   s.job===job&&s.run===e.GITHUB_RUN_ID&&s.attempt===1&&dispatchDigest(s)===e.LEAVES_CUTOVER_BINDING&&
   Number.isSafeInteger(until)&&until>Date.now(),'STOP_SCOPE');
 const waitFor=async (from,to)=>{
  for(let i=0;i<120&&Date.now()<until-12000;i++){
   const r=await step('finish-status');
   if(r.state===to)return;
   requireMatch(r.state===from,'ORIGINAL_ONLY');
   await pause(3000);
  }
  throw Error('ORIGINAL_ONLY');
 };
 await waitFor('WAIT_OWNER','READY');
 let gitReceipt;
async function inspectWriter(jwt,initial){
  let temporary
  try {
    const issued=await request(appPath+'/access_tokens',jwt,true)
    requireMatch(issued.status===201,'STOP_ISSUE_UNKNOWN')
    const grant=await issued.json()
    requireMatch(typeof grant?.token==='string'&&grant.token.length>0,'STOP_ISSUE_UNKNOWN')
    temporary=grant.token
    const remaining=Date.parse(grant.expires_at)-Date.now()
    requireMatch(remaining>60000 && remaining<=3660000 &&
      same(grant.permissions,{metadata:'read',contents:'write'}) &&
      grant.repository_selection==='selected','STOP_PERMISSION')
    const access=await readOne('/installation/repositories?per_page=2',temporary)
    const r=access?.repositories?.[0]
    requireMatch(access?.total_count===1&&Array.isArray(access.repositories)&&access.repositories.length===1&&
      r?.id===expected.repository_id&&r.full_name===repo&&r.owner?.id===account&&
      r.default_branch==='main'&&r.archived===false&&r.disabled===false,'STOP_SCOPE')
    requireMatch(await confirmInstall(jwt)===initial,'STOP_CHANGED')
    const guard=await readOne(guardPath,temporary)
    const head=await readOne(headPath,temporary)
    requireMatch(guard.ref==='refs/heads/leaves-sandbox-guard-v1'&&guard.object?.type==='commit'&&
      oid(guard.object.sha)&&
      head.ref==='refs/heads/main'&&head.object?.type==='commit'&&head.object.sha===sha,'STOP_CHANGED')
    gitReceipt=await serveApproved(e,temporary)
  } finally {
    if(temporary){
      const revoked=await request('/installation/token',temporary).catch(()=>null)
      temporary=undefined
      requireMatch(revoked?.status===204,'STOP_REVOKE_UNKNOWN')
    }
  }
}
async function check(jwt){
  const a=await readOne('/app',jwt)
  requireMatch(a?.id===expected.app_id&&a.slug===slug&&a.owner?.id===account&&
    a.owner.login===login&&a.owner.type==='User'&&same(a.permissions,{metadata:'read',contents:'write'})&&
    (a.installations_count===undefined||a.installations_count===1),'STOP_APP')
  const initial=await confirmInstall(jwt)
  let token
  try {
    const reply=await request(appPath+'/access_tokens',jwt)
    requireMatch(reply.status===201,'STOP_ISSUE_UNKNOWN')
    const t=await reply.json()
    requireMatch(typeof t?.token==='string'&&t.token.length>0,'STOP_ISSUE_UNKNOWN')
    token=t.token
    requireMatch(same(t.permissions,{metadata:'read'})&&t.repository_selection==='selected','STOP_PERMISSION')
    const access=await readOne('/installation/repositories?per_page=2',token)
    const r=access?.repositories?.[0]
    requireMatch(access?.total_count===1&&Array.isArray(access.repositories)&&access.repositories.length===1&&
      r?.id===expected.repository_id&&r.full_name===repo&&r.owner?.id===account&&
      r.default_branch==='main'&&r.archived===false&&r.disabled===false,'STOP_SCOPE')
  } finally {
    if(token){
      const cleaned=await request('/installation/token',token).catch(()=>null)
      token=undefined
      requireMatch(cleaned?.status===204,'STOP_REVOKE_UNKNOWN')
    }
  }
  requireMatch(await confirmInstall(jwt)===initial,'STOP_CHANGED')
  if(e.CHECK_MODE==='first-clean-cutover'){
    await inspectWriter(jwt,initial)
  }
}
 async function serveApproved(_e,temporary){
   const get=async(path,method='GET',body)=>{
    requireMatch(Date.now()<until&&(
     method==='GET'&&['ref/heads/main','ref/heads/leaves-sandbox-guard-v1'].includes(path)||
     method==='POST'&&['trees','commits'].includes(path)||
     method==='PATCH'&&['refs/heads/main','refs/heads/leaves-sandbox-guard-v1'].includes(path)&&body?.force===false&&oid(body.sha)
    ),'STOP_SCOPE');
    const res=await fetch('https://api.github.com/repos/'+repo+'/git/'+path,{method,redirect:'error',signal:AbortSignal.timeout(13000),
      headers:{Authorization:'Bearer '+temporary,Accept:'application/vnd.github+json','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    requireMatch(res.status===(method==='POST'?201:200)&&!res.headers.get('link'),'ORIGINAL_ONLY');
    const value=await res.json();
    if(method==='GET')requireMatch(value.ref==='refs/'+path.slice(4)&&value.object.type==='commit'&&oid(value.object.sha),'STOP_SOURCE');
    return value;
   };
   return mirrorFive({scope:s,request:step,git:get,readRef:async n=>(await get('ref/heads/'+n)).object.sha});
 }
 await check(signedIdentity());
 requireMatch(gitReceipt==='CHECK_PRIVATE_HOLD','ORIGINAL_ONLY');
 // Both installation grants have been revoked. No Git retry while waiting for DBA confirmation.
 await waitFor('CHECK_PRIVATE_HOLD','DB_CONFIRMED');
 const done=await step('finish-verify');
 requireMatch(done.stored==='matched','ORIGINAL_ONLY');
 return 'CHECK_RETIREMENT';
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{atHead(process.env);console.log(await finalize(process.env))}
 catch{console.log('HOLD_CHECK_ORIGINAL');process.exitCode=1}
}