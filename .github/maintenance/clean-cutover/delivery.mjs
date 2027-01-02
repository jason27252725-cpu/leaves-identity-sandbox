import {uploadTar} from './upload.mjs';
// Only called from the pinned workflow after the existing Git and owner checks.
import {createPagesArtifact,copyReviewedFiles,reviewedReleaseDigest,sha,core,pair,manifest,pointer} from './pages-reviewed-artifact.mjs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {priorMaterialMatcher} from './scan.mjs';
export const repo='jason27252725-cpu/leaves-identity-sandbox',environment='leaves-sandbox-publisher';
export const origin='https://jason27252725-cpu.github.io/leaves-identity-sandbox/';
export const api='https://api.github.com/repos/'+repo+'/';
export const must=(ok,reason='DELIVERY_HOLD')=>{if(!ok)throw Error(reason)};
const sleep=n=>new Promise(r=>setTimeout(r,n));
const oid=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
const numeric=s=>typeof s==='string'&&/^[1-9]\d{0,18}$/.test(s);
const ver=v=>/^v\d+\.\d+\.\d+-auto\.[1-9]\d{5}$/.test(v);
const git=(...args)=>execFileSync('git',args,{maxBuffer:12582912,stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,GIT_NO_LAZY_FETCH:'1'}});
export const blob=(head,k)=>{must(oid(head));return git('cat-file','blob',head+':'+k)};
export const gitId=(type,b)=>createHash('sha1').update(type+' '+b.length+'\0').update(b).digest('hex');
export function atHead(env){
 must(env.GITHUB_ACTIONS==='true'&&env.GITHUB_SERVER_URL==='https://github.com'&&env.GITHUB_REPOSITORY===repo&&
  env.GITHUB_REPOSITORY_ID==='1439891608'&&env.GITHUB_ACTOR_ID==='250059375'&&env.GITHUB_REPOSITORY_OWNER_ID==='250059375'&&
  env.GITHUB_ACTOR==='jason27252725-cpu'&&env.GITHUB_TRIGGERING_ACTOR===env.GITHUB_ACTOR&&env.GITHUB_REF==='refs/heads/main'&&
  env.GITHUB_EVENT_NAME==='workflow_dispatch'&&numeric(env.GITHUB_RUN_ID)&&env.GITHUB_RUN_ATTEMPT==='1'&&
  oid(env.GITHUB_SHA)&&env.GITHUB_SHA===env.GITHUB_WORKFLOW_SHA&&env.GITHUB_WORKFLOW_REF===repo+'/.github/workflows/leaves-sandbox-app-check.yml@refs/heads/main');
 must(git('rev-parse','HEAD').toString().trim()===env.GITHUB_SHA);
}
export function readRelease(head,version,expectedTree){
 must(ver(version)&&oid(head));
 const dir='site-releases/sandbox/'+version;
 const tree=git('rev-parse',head+':'+dir).toString().trim();
 must(oid(tree)&&(!expectedTree||tree===expectedTree));
 const rows=git('ls-tree','-rz',tree).toString().split('\0');must(rows.pop()===''&&rows.length===184);
 const output=new Map();
 for(const row of rows){
  const [,id,k]=/^100644 blob ([a-f0-9]{40})\t([a-zA-Z0-9_./-]+)$/.exec(row)||[];
  must(oid(id)&&!output.has(k));
  const bytes=git('cat-file','blob',id);must(gitId('blob',bytes)===id);output.set(k,bytes);
 }
 return output;
}
export function matcher(){
 // Only the pre-existing reference blob, by Git object ID. Never copy to any output.
 const bytes=git('cat-file','blob','0e1176e5ac9da0921fcfeebc42041d51daf7a6ed');
 must(sha(bytes)==='a2059980eb8ec4fcb45b7ac05b41368188ec84ffd438c313d259f859feaa3e75','MISSING_AUDIT_ANCHOR');
 const match=priorMaterialMatcher({map:new Map([[core,bytes]])}),seen=new Map();
 return value=>{const id=sha(value);if(!seen.has(id))seen.set(id,match(value));return seen.get(id)};
}
export function buildSnapshot({kind,current,home,sourceSha,job,run,releases,target,targetManifest},hasPriorMaterial){
 must(sha(home)==='150fe54a1691d131c9e02a264245e4002a4aa54db175c603749647b172baac50','ROOT');
 const scope={kind,sourceSha,job,run,attempt:1,version:current.releaseId,manifestHash:current.manifestHash,
 homeHash:sha(home),pointerHash:sha(JSON.stringify(current,null,2)+'\n'),releaseDigests:Object.fromEntries([...releases].map(([k,v])=>[k,reviewedReleaseDigest(v)])),
 ...(target?{target,targetManifest}:{})};
 const input={home,current,releases,scope},policy={repository:repo,scopeApproved:x=>x===scope,hasPriorMaterial};
 return {input,policy,handle:createPagesArtifact(input,policy)};
}
export async function issue(audience,env,send=fetch){
 const uri=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
 must(uri.protocol==='https:'&&uri.hostname.endsWith('.actions.githubusercontent.com')&&env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
 if(audience)uri.searchParams.set('audience',audience);
 const r=await send(uri,{redirect:'error',headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(12000)});
 must(r.status===200);
 const {value}=await r.json();must(typeof value==='string'&&value.length>0);return value;
}
export function createArchive(handle,dir){
 const folder=path.join(dir,'site'),tar=path.join(dir,'artifact.tar');
 fs.mkdirSync(folder,{mode:0o700});
 for(const [k,b] of copyReviewedFiles(handle)){
  const dest=path.join(folder,k);must(dest.startsWith(folder+path.sep));
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b,{flag:'wx',mode:0o644});
 }
 execFileSync('tar',['-cf',tar,'-C',folder,'.'],{stdio:'pipe',env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot}});
 return tar;
}
export async function deliverArchive(handle,name){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'leaves-verified-'));
 try{
  const tar=createArchive(handle,dir);
  return await uploadTar(name,tar);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
export async function getJson(url,env,send=fetch,body){
 must(url.startsWith(api)&&env.GITHUB_TOKEN);
 const resp=await send(url,{method:body?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
 headers:{Authorization:'Bearer '+env.GITHUB_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 must(resp.status===200);return resp.json();
}
export async function verifyArchive(name,upload,env,get){
 const list=await get('actions/runs/'+env.GITHUB_RUN_ID+'/artifacts?name='+name);
 const a=list.artifacts?.[0];
 must(list.total_count===1&&list.artifacts.length===1&&a.name===name&&!a.expired&&a.expired===false&&numeric(upload.id)&&
  String(a.id)===upload.id&&/^[a-f0-9]{64}$/.test(upload.archiveDigest)&&a.digest==='sha256:'+upload.archiveDigest&&
  String(a.workflow_run?.id)===env.GITHUB_RUN_ID&&a.workflow_run?.head_sha===env.GITHUB_SHA,'ARCHIVE');
}
export async function checkBytes(handle,send=fetch,full=false){
 const files=copyReviewedFiles(handle);
 // Verify the public pointer, fixed entry, each manifest, paired file, receipts and the core.
 const list=[...files].filter(([p])=>full||p===pointer||p==='index.html'||[core,pair,manifest,'.leaves-update.json'].some(end=>p.endsWith('/'+end)));
 const once=async ([p,b])=>{
  const r=await send(origin+p+'?leaves-asset='+sha(b),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
  must(r.status===200&&sha(Buffer.from(await r.arrayBuffer()))===sha(b),'WAIT_PUBLIC');
 };
 for(let i=0;i<list.length;i+=6)await Promise.all(list.slice(i,i+6).map(once));
}
export async function waitPublic(handle,send=fetch,full=false,delay=sleep){
 for(let n=0;n<12;n++){try{await checkBytes(handle,send,full);return}catch{if(n<11)await delay(3000)}}
 throw Error('WAIT_PUBLIC');
}
const seen=new Set();
export async function publishDaily(stage,{env,load,scan,send=fetch,upload=deliverArchive,identity=()=>issue(null,env,send),delay=sleep}){
 const {run,job,kind,sourceSha,current,spec:s,blobs,head}=stage;
 const staged=kind==='ordinary-stage',from=s.ids[1],to=s.ids[2],base=s.hashes[1],target=s.hashes[2];
 must(staged||kind==='ordinary-final');
 const key=[s.revision,from.split('.').at(-1),to.split('.').at(-1),target.slice(0,8),sha(JSON.stringify(s))].join('-');
 const resumed=stage.resume!==undefined
 if(resumed){
  const {prefix,preparation,digest}=stage.resume
  must(!staged&&numeric(preparation)&&preparation!==run&&head===stage.stageSha&&sourceSha!==head&&oid(s.parent)&&s.parent!==head&&
    Array.isArray(prefix)&&prefix.length===9&&prefix.every(oid)&&sha(JSON.stringify(prefix))===digest&&
    prefix[3]===s.nextTree&&prefix[5]===prefix[8]&&prefix[6]===prefix[7]&&
    blobs.length===3&&blobs.every((buf,i)=>gitId("blob",buf)===prefix[i]),"RECEIPT")
 }
 const continuation=key==="82-100017-100019-240d9a96-61eb1a1fa47295a11299ea1b4b026378a15fefdc45d355ea723bf2513642baf3"
 if(continuation)must(!staged&&run!=='53091570662'&&head===stage.stageSha&&s.parent==='21887a4ddefc5bf32abec3f056cc44a1f56b08b0'&&s.nextTree==='08c89cdde34b4d51e24d179ee2326b2bd5ce5599'&&job==='sb-only-82-100017-100019-240d9a96-21887a4ddefc')
 must(env.GITHUB_JOB==='publishSandbox'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_RUN_ID===run&&env.GITHUB_SHA===head&&
   env.GITHUB_REPOSITORY===repo&&env.GITHUB_WORKFLOW_SHA===head&&env.RELEASE_BINDING===key&&numeric(run)&&!s.maintenance&&(continuation||resumed||s.parent===head)&&
   job==='sb-only-'+key.slice(0,-65)+'-'+s.parent.slice(0,12)&&oid(sourceSha)&&ver(from)&&ver(to)&&to>from&&s.ids[0]==='sandbox');
 must(current.releaseId===(staged?from:to)&&current.manifestHash===(staged?base:target)&&
  (staged||current.previousReleaseId===from&&current.previousCommit===stage.stageSha&&current.operationId===sha(job+'/'+stage.stageSha)));
 const {files,home}=load(head,from,s.oldTree);
 must(files.size===184&&sha(files.get(manifest))===base&&sha(blobs[0])===s.after&&sha(blobs[1])===s.paired&&sha(blobs[2])===target);
 const next=new Map(files);[core,pair,manifest].forEach((k,i)=>next.set(k,blobs[i]));
 const inventory=[...next].map(([p,b])=>[p,'100644','blob',gitId('blob',b)]).sort(([a],[b])=>a<b?-1:a>b?1:0);
 must(sha(JSON.stringify(inventory))===s.targetTree,'TREE');
 const releases=staged?new Map([[from,files],[to,next]]):new Map([[to,next]]);
 const {handle}=buildSnapshot({...stage,home,releases,...staged?{target:to,targetManifest:target}:{}},scan);
 const name='leaves-'+kind+'-'+run+'-1',get=k=>getJson(api+k,env,send);
 const unchanged=async()=>must((await get('git/ref/heads/main')).object?.sha===sourceSha,'SHIFT');
 await unchanged();
 const a=await get('actions/runs/'+run+'/artifacts?name='+name);
 must(!seen.has(name)&&a.total_count===0&&a.artifacts?.length===0,'READ_ORIGINAL');seen.add(name);
 const found=await upload(handle,name);
 await verifyArchive(name,found,env,get);
 await unchanged();
 const result=await getJson(api+'pages/deployments',env,send,{artifact_id:Number(found.id),environment,pages_build_version:sourceSha,oidc_token:await identity()});
 const id=String(result.id??'');must(oid(id)||numeric(id),'READ_ORIGINAL');
 for(let n=0;n<36;n++){
  const status=await get('pages/deployments/'+id);
  if(status.status==='succeed'){
   await waitPublic(handle,send,false,delay);await unchanged();
   return {kind,job,run,attempt:1,sourceSha,output:handle.digest,artifact:found.id,archiveDigest:found.archiveDigest,deployment:id};
  }
  if(['failed','cancelled','deployment_failed'].includes(status.status))break;
  await delay(4000);
 }
 throw Error('READ_ORIGINAL');
}
export function ordinary(env){
 atHead(env);
 const scan=matcher(),load=(head,v,t)=>({files:readRelease(head,v,t),home:blob(head,'index.html')});
 return stage=>publishDaily(stage,{env,scan,load});
}

// The same inventory and nested-content checks run before creating even a Git blob.
// This is a pre-write check only, never a receipt or permission to upload.
export function auditWrite({head,run,job,s,edits,current,stageOnly}){
 must(s.parent===head&&current.environment==='sandbox'&&current.releaseId===s.ids[1]&&current.manifestHash===s.hashes[1])
 const from=s.ids[1],to=s.ids[2],base=readRelease(head,from,s.oldTree),next=new Map(base)
 must(sha(base.get(manifest))===s.hashes[1]&&edits.length===(stageOnly?14:3)&&new Set(edits.map(([p])=>p)).size===edits.length)
 for(const [p,b] of edits){must(base.has(p)&&Buffer.isBuffer(b));next.set(p,b)}
 const inventory=[...next].map(([p,b])=>[p,'100644','blob',gitId('blob',b)]).sort(([a],[b])=>a<b?-1:a>b?1:0)
 must(sha(JSON.stringify(inventory))===s.targetTree&&sha(next.get(manifest))===s.hashes[2],'TREE')
 const releases=stageOnly?new Map([[to,next]]):new Map([[from,base],[to,next]])
 const pointer=stageOnly?{schema:1,environment:'sandbox',releaseId:to,manifestHash:s.hashes[2],entry:'site-releases/sandbox/'+to+'/'+core,previousReleaseId:from,history:current.history.slice(-49)}:current
 buildSnapshot({job,run,kind:stageOnly?'cutover':'ordinary-stage',home:blob(head,'index.html'),sourceSha:head,current:pointer,releases,...stageOnly?{}:{target:to,targetManifest:s.hashes[2]}},matcher())
}
