import {api,origin,repo,environment,must,getJson,verifyArchive,issue,gitId,blob,readRelease,matcher} from './delivery.mjs'
import {assembleReviewed,historicalPages53,publicRead} from './first.mjs'
import {copyReviewedFiles} from './pages-reviewed-artifact.mjs'
import {cutoverFingerprint} from './scope.mjs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {appendFileSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {uploadTar} from './upload.mjs'
import {rmSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
const prior='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2', guard='e2a19521feac3870cabeed258fdf0eb5d9394d76'
const workflow='.github/workflows/leaves-sandbox-window.yml', script='.github/maintenance/clean-cutover/window.mjs'
const login='sandbox-maintenance/', windowPath=login+'window.mjs'
const inputs=[["index.html","<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src https://gjeenpvcvcmfnwlvmriv.supabase.co https://jason27252725-cpu.github.io/leaves-identity-sandbox/sandbox-maintenance/window.mjs; base-uri 'none'; form-action 'none'\"><meta name=\"robots\" content=\"noindex,nofollow\"><title>LEAVES · 專用沙盒維護</title>\n<style>body{margin:12vh auto;padding:0 6vw;max-width:42rem;font:17px/1.7 system-ui;background:#101010;color:#eee}small{color:#aaa;letter-spacing:.15em}h1{font-size:1.5rem}input,button{font:inherit;display:block;width:100%;box-sizing:border-box;border-radius:10px;padding:.65rem 1rem;margin:.5rem 0 1rem}[hidden]{display:none!important}input{background:#191919;color:white;border:1px solid #666}button{color:#151515;background:#eee;border:none;cursor:pointer}button:disabled{opacity:.5}#out{white-space:pre-line;overflow-wrap:anywhere}a{color:#cef}</style>\n<small>LEAVES · 專用沙盒</small><h1>核對第 53 筆同步</h1><p>只同步已發布的版本指標與回執。原登入頁不變。此頁不代替 GitHub 核准。</p><p id=\"out\" role=\"status\">維護頁尚未開放或已退場。</p><label id=\"label\" hidden for=\"code\">沙盒最高管理員通行碼</label><input id=\"code\" type=\"password\" placeholder=\"請先輸入沙盒最高管理員通行碼\" hidden disabled autocomplete=\"off\"><button id=\"go\" hidden disabled></button><a id=\"run\" hidden target=\"_blank\" rel=\"noopener noreferrer\">查看原 GitHub 工作</a><button id=\"stop\">結束本頁驗證</button><script type=\"module\" src=\"./ui.mjs\"></script></html>","a19f3ce1f4098a8c416955c65b4a6a1e8fb08e477597a4091e0edeba9fcafc82"],["identity-client.mjs","// Reconstructed from deployed r18 gateway contracts on 2026-10-31.\n// This is new candidate code, not a recovered copy of the missing frontend.\nconst ENDPOINT='https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-identity-gateway';\nconst error=(code,verificationRequired=false)=>Object.assign(new Error(code),{code,verificationRequired});\nconst validToken=t=>typeof t==='string'&&/^lid1_[a-f0-9]{64}$/.test(t);\nexport function createIdentityClient({fetchImpl=globalThis.fetch,now=Date.now,elapsed=()=>performance.now(),timeoutMs=20000,config=globalThis.LEAVES_IDENTITY_CONFIG}={}){\n const environment=config?.environment||'sandbox';\n const expected=ENDPOINT;\n if(environment!=='sandbox'||(config?.endpoint&&config.endpoint!==expected))throw error('ENVIRONMENT_FORBIDDEN');\n const endpointBase=expected,routerBase=environment==='stable'?expected.replace('leaves-identity-gateway','leaves-identity-site-router'):expected.replace('leaves-identity-gateway','leaves-site-router');\n let epoch=0,session=null,preview=null,previewSequence=0,refreshSequence=0,appliedRefresh=0;\n const inflight=new Set();\n function clear(){epoch++;session=null;preview=null;previewSequence++;for(const c of inflight)c.abort();inflight.clear();}\n function snapshot(){return session?structuredClone({person:session.person,expiresAt:session.expiresAt,maintenance:session.maintenance||{active:false,message:''}}):null;}\n function active(){if(!session||session.expiresAt<=now()){clear();throw error('AUTH_REQUIRED');}return session;}\n async function send(body,{authToken=null,mutation=false,capturedEpoch=epoch,service='identity',signal=null,requestTimeout=timeoutMs}={}){\n  const controller=new AbortController();inflight.add(controller);\n  const cancel=()=>controller.abort();if(signal?.aborted){inflight.delete(controller);throw error('AI_CANCELLED');}signal?.addEventListener('abort',cancel,{once:true});\n  const timer=setTimeout(cancel,service==='identity'?requestTimeout:Math.max(timeoutMs,180000));\n  try{\n   const endpoint=service==='progress'?endpointBase.replace('leaves-identity-gateway','leaves-release-progress'):service==='identity'?endpointBase:service==='release'?endpointBase+'/release':service==='publisher'?endpointBase.replace('leaves-identity-gateway','leaves-website-publisher'):routerBase;\n   const r=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(service==='release'?{'x-leaves-environment':environment}:{}),...(authToken?{Authorization:'Bearer '+authToken}:{})},body:JSON.stringify({...body,environment}),signal:controller.signal,redirect:'error',cache:'no-store'});\n   const data=await r.json();\n   if(capturedEpoch!==epoch)throw error('STALE_SESSION',mutation);\n   if(signal?.aborted)throw error('AI_CANCELLED');\n   if(!r.ok||data?.ok!==true){\n    const code=/^[A-Z][A-Z0-9_]{1,80}$/.test(data?.code||'')?data.code:'SERVICE_UNAVAILABLE';\n    if(['AUTH_REQUIRED','AUTH_REVOKED'].includes(code))clear();\n    throw Object.assign(error(code,!!data?.verificationRequired||(mutation&&r.status>=500)),{diagnostics:data?.diagnostics});\n   }\n   return data;\n  }catch(e){\n   if(capturedEpoch!==epoch&&e.code!=='AUTH_REQUIRED'&&e.code!=='AUTH_REVOKED')throw error('STALE_SESSION',mutation);\n   if(typeof e.code==='string')throw e;\n   if(signal?.aborted)throw error('AI_CANCELLED');\n   throw error('SERVICE_UNAVAILABLE',mutation);\n  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);inflight.delete(controller);}\n }\n function validPerson(p){return p&&typeof p.employeeId==='string'&&p.employeeId.length>0&&p.environment===environment&&p.state==='active'&&p.permissions&&typeof p.permissions==='object'&&!Array.isArray(p.permissions);}\n async function login(code,device='裝置'){\n  clear();const capturedEpoch=epoch;\n  if(typeof code!=='string'||!code.trim()||code.length>160)throw error('AUTH_FAILED');\n  const data=await send({action:'login',code:code.trim(),device},{capturedEpoch});\n  if(capturedEpoch!==epoch)throw error('STALE_SESSION');\n  if(!validToken(data.token)||!validPerson(data.person)||!Number.isFinite(data.expiresAt)||data.expiresAt<=now())throw error('INVALID_SESSION');\n  session={token:data.token,person:structuredClone(data.person),expiresAt:data.expiresAt};return snapshot();\n }\n async function call(action,payload={},options={}){\n  // Identity mutation is only available through preview/confirm below.\n  if(['login','logout','plan','commit'].includes(action)||action.startsWith('public.'))throw error('USE_EXPLICIT_METHOD');\n  const s=active();return send({action,payload},{authToken:s.token,mutation:options.mutation!==false,signal:options.signal,requestTimeout:action==='ai.chat'||action==='ai.source'&&payload?.kind==='x1Report'?70000:timeoutMs});\n }\n async function refresh({visible=true}={}){\n  const s=active(),at=epoch,sequence=++refreshSequence;\n  const data=await send({action:'me',payload:{visible}},{authToken:s.token,capturedEpoch:at});\n  if(at!==epoch||session?.token!==s.token)throw error('STALE_SESSION');\n  if(!validPerson(data.person)||data.person.employeeId!==session.person.employeeId){clear();throw error('INVALID_SESSION');}\n  const oldRevision=session.person.revision,newRevision=data.person.revision;\n  if(Number.isSafeInteger(oldRevision)&&Number.isSafeInteger(newRevision)&&newRevision<oldRevision||\n     sequence<appliedRefresh&&newRevision===oldRevision)return snapshot();\n  if(newRevision!==oldRevision){preview=null;previewSequence++;}\n  appliedRefresh=Math.max(appliedRefresh,sequence);\n  session={...session,person:structuredClone(data.person),maintenance:structuredClone(data.maintenance||{active:false,message:''})};return snapshot();\n }\n async function plan(payload){\n  const s=active(),seq=++previewSequence;preview=null;\n  const started=elapsed();\n  const data=await send({action:'plan',payload},{authToken:s.token,mutation:true});\n  if(seq!==previewSequence)throw error('STALE_PREVIEW');\n  const expiresAt=typeof data.expiresAt==='number'?data.expiresAt:Date.parse(data.expiresAt);\n  if(typeof data.planId!=='string'||!data.preview||!Number.isFinite(expiresAt))throw error('INVALID_PREVIEW');\n  const serviceTime=Number.isFinite(data.serverTimeMs)?data.serverTimeMs:now();\n  const lifetime=Math.min(600000,expiresAt-serviceTime);\n  if(lifetime<=0||elapsed()-started>=lifetime)throw error('STALE_PREVIEW');\n  preview={id:data.planId,deadline:started+lifetime};return structuredClone(data);\n }\n async function confirm(planId,confirmation){\n  const s=active();\n  if(confirmation!=='CONFIRM_IDENTITY_CHANGE')throw error('CONFIRMATION_REQUIRED');\n  if(!preview||preview.id!==planId||preview.deadline<=elapsed())throw error('STALE_PREVIEW');\n  // Consume before sending: double clicks and uncertain responses never auto-repeat a write.\n  preview=null;previewSequence++;\n  return send({action:'commit',payload:{planId,confirm:confirmation}},{authToken:s.token,mutation:true});\n }\n async function logout(){\n  const old=session;clear();if(!old)return {ok:true,serverRevoked:false};\n  // Capture the new epoch so a late logout response cannot invalidate another login.\n  await send({action:'logout',payload:{}},{authToken:old.token,mutation:true});\n  return {ok:true,serverRevoked:true};\n }\n async function watchTeamDay(date,{signal,onEvent=()=>{}}={}){\n  const s=active(),capturedEpoch=epoch,controller=new AbortController();inflight.add(controller);const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();\n  const timeout=setTimeout(abort,125000);let reader;\n  try{\n   const r=await fetchImpl(endpointBase,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.token},body:JSON.stringify({action:'team.events',environment,payload:{date}}),signal:controller.signal,redirect:'error',cache:'no-store'});\n   if(!r.ok||!r.headers.get('Content-Type')?.startsWith('text/event-stream')){let data;try{data=await r.json();}catch{}throw error(/^[A-Z][A-Z0-9_]{1,80}$/.test(data?.code||'')?data.code:'TEAM_EVENTS_UNAVAILABLE');}\n   reader=r.body.getReader();let buffer='';const decoder=new TextDecoder();\n   while(!controller.signal.aborted){const {done,value}=await reader.read();if(done)break;if(capturedEpoch!==epoch)throw error('STALE_SESSION');buffer+=decoder.decode(value,{stream:true});if(buffer.length>32768)throw error('TEAM_EVENTS_UNAVAILABLE');let end;\n    while((end=buffer.indexOf('\\n\\n'))>=0){const packet=buffer.slice(0,end);buffer=buffer.slice(end+2);for(const line of packet.split('\\n'))if(line.startsWith('data: ')){const event=JSON.parse(line.slice(6));if(event.type==='error')throw error(event.code||'TEAM_EVENTS_UNAVAILABLE');if(event.environment!==environment||event.date!==date)throw error('ENVIRONMENT_FORBIDDEN');if(['ready','changed'].includes(event.type))onEvent(event);}}\n   }\n  }catch(e){if(!controller.signal.aborted)throw typeof e.code==='string'?e:error('TEAM_EVENTS_UNAVAILABLE');}\n  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);inflight.delete(controller);try{await reader?.cancel();}catch{}}\n }\n function leavePresence(){if(!session)return;fetchImpl(endpointBase,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:JSON.stringify({action:'presence',environment,payload:{action:'leave'}}),keepalive:true,redirect:'error',cache:'no-store'}).catch(()=>{});}\n return Object.freeze({login,logout,refresh,call,plan,confirm,snapshot,forget:clear,leavePresence,watchTeamDay,\n  service:(service,body,{mutation=false}={})=>{if((service==='progress'&&environment!=='stable')||service!=='publisher')throw error('BAD_SERVICE');return send(body,{authToken:active().token,mutation,service});},\n  status:()=>send({action:'public.status'}),\n  branding:()=>send({action:'public.branding'}),\n  cancelPreview:()=>{preview=null;previewSequence++;}});\n}\n","6455e2c21792b42cf1c163c5c5b8262f9b8892106f9bd7086d25f0df4c2182e2"]]
const uiPin='fe22a92fcf8cf67e1c638ffcfd9ec04324de60cc6324e8ec94634b1d839fbfbd'
const sha=b=>createHash('sha256').update(b).digest('hex')
const owner='jason27252725-cpu',isOwner=x=>x?.id===250059375&&x.login===owner
const id=x=>String(x??'')
const valid=x=>/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x))
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))

const root='.github/maintenance/clean-cutover/'
const filesChanged=[script,root+'first.mjs']
const original='52589925621', originalHead='a3b39d5068df88abadc38e439664ac9b998a7474'
const core='v29.53.05-auto.100017', task='sb-only-81-100015-100017-2c45a67c-250468511207'
const routeHash='2c45a67c5e2774c890577f1a4f934dff6a827d0667e0530499bdd22640d78e7e'
const releaseTree='09212eeb153026d78ddf6cf3116e9d7b74e3f61b', pointer='site-publishing/current.json'
const reviewedInventory='6b5653c178154ed934e2124035a12d4586e8a5b33f866ae034cacd9fa5020a28'
const appPath='.github/workflows/leaves-sandbox-app-check.yml'
const before='d2b89cc80e2364c1756f30c2cacdd533a541433f'
const sha40=s=>/^[a-f0-9]{40}$/.test(s)
const ui=readFileSync(new URL('mirror-window-ui.mjs',import.meta.url),'utf8')
const checks=map=>[...map].map(([path,b])=>({path,bytes:b.length,sha256:sha(b)})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)
function overlay(start,scan){
 must(Number.isSafeInteger(start)&&sha(ui)===uiPin)
 const ttl='export const windowSpec=Object.freeze('+JSON.stringify({enabled:true,start,end:start+3300000})+');\n'
 const keyed=ui.replace("from './window.mjs'", "from './window.mjs?v="+start+"'")
 must(keyed!==ui)
 const pages=inputs.map(([p,b,h])=>{
   must(sha(b)===h)
   if(p!=='index.html')return [p,b,h]
   const html=b.replace('./ui.mjs','./ui.mjs?v='+start)
   must(html!==b)
   return [p,html,sha(html)]
 })
 const rows=[...pages,['ui.mjs',keyed,sha(keyed)],['window.mjs',ttl,sha(ttl)]]
 const out=new Map()
 for(const [path,body,h] of rows){
   must(sha(body)===h&&!scan(body)&&!/\breleaseDocuments\b|github_pat_[a-zA-Z0-9_]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|LEAVES_SYNTHETIC_BLOCK_|[A-Za-z0-9+/_=-]{1024,}/.test(body))
   out.set(login+path,Buffer.from(body))
 }
 must(out.size===4&&['index.html','identity-client.mjs','ui.mjs','window.mjs'].every(p=>out.has(login+p)))
 return out
}
// Only material from the exact Git release tree. Never download or use a previous Pages artifact.
function lockedSource(head,io){
 const read=io?.blob||blob
 const get=k=>read(head,k)
 const checked=(path,oid)=>{const b=get(path);must(gitId('blob',b)===oid);return JSON.parse(b)}
 const meta=checked(root+'first-case.json','e67eaca0e734b76d14b123ea3e6953690be0b03a')
 must(meta.job===task&&meta.target.releaseId===core&&meta.target.manifestHash===routeHash&&meta.target.revision===82)
 const home=get('index.html'),workflowBlob=gitId('blob',get(appPath))
 must(workflowBlob==='f394fb9ce290208eae03a2a904dcd87e99ef654a'&&gitId('blob',home)===meta.current.previousRootSha)
 const data=(io?.readRelease||readRelease)(head,core,releaseTree)
 const scan=(io?.matcher||matcher)()
 const cases=(run,workflowHead)=>assembleReviewed({head:prior,meta,prior:{environment:'sandbox',...meta.base},data,run,home,workflowBlob,scan,workflowHead})
 return {cases,scan,get}
}
export function assemble(source,{operation,run,start,control}){
 must(['add','retire'].includes(operation)&&valid(run)&&+run>+original&&sha40(control)&&control!==originalHead)
 const {handle,scope,fingerprint}=source.cases(run,control)
 must(cutoverFingerprint(scope)===fingerprint&&scope.run===run&&scope.job===task&&scope.attempt===1&&scope.sourceSha===prior&&scope.workflowSha===control)
 const base=copyReviewedFiles(handle)
 must(base.size===187&&sha(JSON.stringify(checks(base)))===reviewedInventory)
 const out=new Map(base)
 if(operation==='add')for(const [k,b] of overlay(start,source.scan)){must(!out.has(k));out.set(k,b)}
 const rows=checks(out)
 const audit=files=>{
   must(files.size===(operation==='add'?191:187)&&JSON.stringify(checks(files))===JSON.stringify(rows))
   must([...base].every(([p,b])=>files.get(p)?.equals(b)))
 }
 audit(out)
 return {out,rows,audit,base,scope,fingerprint}
}
function archive(files,audit,dir){
 audit(files)
 const tar=join(dir,'artifact.tar'),site=join(dir,'site')
 mkdirSync(site,{mode:0o755})
 const expected=new Set(['./'])
 for(const [k,b] of files){
  must(/^[a-zA-Z0-9_./-]+$/.test(k)&&!k.split('/').some(x=>!x||x==='.'||x==='..'))
  const file=join(site,k),parts=k.split('/')
  for(let i=1;i<parts.length;i++)expected.add('./'+parts.slice(0,i).join('/')+'/')
  mkdirSync(dirname(file),{recursive:true,mode:0o755})
  writeFileSync(file,b,{flag:'wx',mode:0o644})
  expected.add('./'+k)
 }
 const opts={cwd:dir,stdio:'pipe',maxBuffer:12582912,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot}}
 execFileSync('tar',['-cf',tar,'-C',site,'.'],opts)
 const names=execFileSync('tar',['-tf',tar],opts).toString().trim().split(/\r?\n/)
 must(names.every(n=>expected.delete(n))&&expected.size===0)
 const all=execFileSync('tar',['-xOf',tar],opts)
 let at=0
 for(const k of names.filter(x=>!x.endsWith('/'))){
   const body=files.get(k.slice(2))
   must(body?.equals(all.subarray(at,at+body.length)))
   at+=body.length
 }
 must(at===all.length)
 return tar
}
async function upload(name,files,audit){
 const dir=mkdtempSync(join(tmpdir(),'leaves-window-'))
 try{return await uploadTar(name,archive(files,audit,dir))}finally{rmSync(dir,{recursive:true,force:true})}
}
function checkRun(w,run,head,path,flow){
 must(String(w.id)===run&&w.run_attempt===1&&w.head_sha===head&&w.path===path&&w.head_branch==='main'&&
      w.workflow_id===flow&&w.event==='workflow_dispatch'&&isOwner(w.actor)&&isOwner(w.triggering_actor)&&
      [w.repository,w.head_repository].every(x=>x?.id===1439891608&&x.full_name===repo))
}
async function runs(get,flow,head){
 const page=await get('actions/workflows/'+flow+'/runs?event=workflow_dispatch&head_sha='+head+'&per_page=100')
 must(Array.isArray(page.workflow_runs)&&page.total_count===page.workflow_runs.length)
 const rows=page.workflow_runs.sort((a,b)=>a.id-b.id)
 must(new Set(rows.map(x=>x.id)).size===rows.length)
 for(const row of rows){
  must(Number.isSafeInteger(row.id)&&Number.isFinite(Date.parse(row.created_at)))
  checkRun(row,String(row.id),head,flow===472244456?workflow:appPath,flow)
 }
 return rows
}
// A read-only failure has no companion app. Never count it as a successful window.
async function noWindow(get,row,head,operation,next){
 const key='actions/runs/'+row.id
 must(row.status==='completed'&&row.conclusion==='failure'&&
  row.display_title==='53 '+operation+' | '+head+' | attempt 1'&&
  row.id<next.id&&Date.parse(row.created_at)<=Date.parse(row.updated_at)&&Date.parse(row.updated_at)<=Date.parse(next.created_at))
 const [jobs,approvals,art]=await Promise.all(['/attempts/1/jobs','/approvals','/artifacts'].map(s=>get(key+s)))
 must(jobs.total_count===2&&jobs.jobs.length===2&&jobs.jobs.every(j=>j.run_id===row.id&&
  j.head_sha===head&&j.run_attempt===1&&j.status==='completed'))
 const review=jobs.jobs.find(j=>j.name==='review'),window=jobs.jobs.find(j=>j.name==='window')
 must(review?.conclusion==='failure'&&window?.conclusion==='skipped'&&Array.isArray(window.steps)&&window.steps.length===0)
 must(Array.isArray(approvals)&&!approvals.length&&art.total_count===0&&Array.isArray(art.artifacts)&&!art.artifacts.length)
}
async function history(get,head,operation,until,current){
 const rows=await runs(get,472244456,head)
 if(until.expiredBoundary===true){
  const last=rows.pop()
  must(!current&&!until.retiring&&operation==='add'&&head==='343595b8f297c9c9e2dbe025b53a2970beae1f16'&&
   last?.id===53051856925&&last.id===until.id&&last.status==='completed'&&last.conclusion==='failure'&&
   last.created_at===until.created_at&&last.updated_at===until.updated_at&&last.display_title===until.display_title)
 }
 if(current){
  const last=rows.pop()
  must(last?.id===until.id&&last.status==='in_progress'&&last.created_at===until.created_at&&
   last.display_title==='53 '+operation+' | '+head+' | attempt 1')
 }
 const windows=[]
 for(let i=0;i<rows.length;i++){
  const old=rows[i],next=rows[i+1]||until
  must(old.id<next.id&&old.status==='completed'&&Date.parse(old.updated_at)<=Date.parse(next.created_at))
  if(old.conclusion==='failure')await noWindow(get,old,head,operation,next)
  else{
   must(operation==='add'&&old.conclusion==='success'&&old.display_title==='53 add | '+head+' | attempt 1')
   windows.push({old,next})
  }
 }
 return windows
}
async function dispatchReceipt(get,head,run,operation,created){
 const main=await get('git/ref/heads/main')
 must(main.object?.sha===head)
 const windows=await history(get,head,operation,{id:+run,created_at:created},true)
 for(const {old} of windows)must(Date.parse(old.created_at)+3300000<Date.parse(created))
 return ['sandbox-mirror',operation,head,run,'1'].join('/')
}
async function pairs(get,head,source,until,current=false){
 const entries=await history(get,head,'add',until,current)
 const apps=await runs(get,464896450,head)
 must(entries.length===apps.length)
 if(!entries.length){must(!until.retiring);return null}
 const windows=entries.map(x=>x.old)
 for(let i=0;i<windows.length;i++){
  const w=windows[i],a=apps[i],next=entries[i].next
  must(w.id<a.id&&a.id<next.id&&w.status==='completed'&&w.conclusion==='success'&&
   w.display_title==='53 add | '+head+' | attempt 1'&&a.status==='completed'&&
   Date.parse(w.updated_at)<=Date.parse(a.created_at)&&Date.parse(a.updated_at)<=Date.parse(next.created_at))
  const key='actions/runs/'+a.id
  must(a.display_title==='Sandbox | first-clean-cutover | '+source.cases(String(a.id),head).dispatch)
  if(i===apps.length-1&&until.retiring){must(a.conclusion==='success');continue}
  must(Date.parse(w.created_at)+3300000<Date.parse(next.created_at)&&a.conclusion==='cancelled')
  const jobs=await get(key+'/attempts/1/jobs'),list=jobs.jobs.filter(x=>x.name==='protected-cutover')
  must(jobs.total_count===jobs.jobs.length&&list.length===1&&list[0].run_id===a.id&&list[0].run_attempt===1&&
   list[0].head_sha===head&&list[0].conclusion==='cancelled'&&Array.isArray(list[0].steps)&&!list[0].steps.length)
  must((await get(key+'/approvals')).length===0&&(await get(key+'/artifacts')).total_count===0)
 }
 return [windows.at(-1),apps.at(-1)]
}

// Identify only the expired bytes we must replace. This run cannot issue a receipt.
async function previousOverlay(get,head,source,r,parent){
 const pair=await pairs(get,head,source,r,true)
 if(pair)return pair[0]
 const id=53051856925,key='actions/runs/'+id
 const old=await get(key)
 checkRun(old,String(id),parent,workflow,472244456)
 const start=Date.parse(old.created_at),end=start+3300000
 must(parent==='343595b8f297c9c9e2dbe025b53a2970beae1f16'&&old.id===id&&old.status==='completed'&&old.conclusion==='failure'&&
  old.display_title==='53 add | '+parent+' | attempt 1'&&old.id<r.id&&end<Date.parse(r.created_at)&&
  start<=Date.parse(old.updated_at)&&Date.parse(old.updated_at)<=Date.parse(r.created_at))
 const [jobs,approvals,art]=await Promise.all(['/attempts/1/jobs','/approvals','/artifacts'].map(x=>get(key+x)))
 approval(approvals)
 must(jobs.total_count===2&&jobs.jobs.length===2&&jobs.jobs.every(j=>j.run_id===id&&j.head_sha===parent&&j.run_attempt===1&&j.status==='completed'))
 const delivery=jobs.jobs.find(j=>j.name==='window'&&j.id===164276255755)
 must(jobs.jobs.some(j=>j.name==='review'&&j.id===164275935579&&j.conclusion==='success')&&
  delivery?.conclusion==='failure'&&delivery.steps.some(s=>s.number===4&&s.conclusion==='failure'&&s.name==='Deliver checked original login with or without the four review files'))
 const item=art.artifacts[0]
 must(art.total_count===1&&art.artifacts.length===1&&item.id===18365143070&&item.workflow_run.id===id&&
  item.workflow_run.head_sha===parent&&item.name==='leaves-window-'+id+'-1'&&
  item.digest==='sha256:4ba422628221340336837580156dd878ccd370a640f3036c2d51c302c82825d0')
 // Compare the original review manifest, including its actual lifetime and control.
 const {rows}=assemble(source,{operation:'add',run:String(id),start,control:parent})
 must(sha(JSON.stringify([repo,environment,'add',parent,parent,guard,String(id),1,start,end,rows]))===
  '489b859c39e573ad10734bd449e6782addb5bf939cfebc7522a06ca9f3246ab1')
 // The predecessor chain must end immediately before this failed delivery.
 // No extra app, active run or second attempt can be present.
 const prior=await pairs(get,parent,source,{...old,expiredBoundary:true})
 must(prior&&prior[0].id===52921117161&&prior[1].id===52921741937)
 return old
}
function approval(rows){
 const a=rows[0]
 must(rows.length===1&&isOwner(a.user)&&a.state==='approved'&&a.environments.length===1&&a.environments[0].id===31826241560&&a.environments[0].name===environment)
}
async function publicCheck(files,send,run,retired,full,priorFiles){


 const total=AbortSignal.timeout(70000), stop=new AbortController()
 const started=performance.now()
 async function checked(path,url,validate){
  const local=AbortSignal.timeout(12000)
  const signal=AbortSignal.any([total,local,stop.signal])
  let status='none',kind='transport'
  try{
   signal.throwIfAborted()
   // Retry only the known previous bytes of a changing overlay. Validate the final GET normally.
   const old=path.startsWith(login)&&priorFiles?.get(path)
   const changed=old&&(retired||!old.equals(files.get(path)))
   const stale=changed?async res=>old.equals(Buffer.from(await res.clone().arrayBuffer())):undefined
   let index=0
   const read=changed?(u,o)=>send(u+'&post='+index++,o):send
   const response=await publicRead(read,url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal},stale)
   status=response.status
   kind=status===200?'content':'http'
   await validate(response)
   signal.throwIfAborted()
   if(performance.now()-started>=70000){kind='total-timeout';throw Error()}
  }catch(e){
   if(total.aborted)kind='total-timeout'
   else if(local.aborted||e?.name==='TimeoutError')kind='request-timeout'
   else if(e?.name==='AbortError')kind='abort'
   const err=Error('PUBLIC_CHECK')
   failures.set(err,['public:'+path,kind,status])
   throw err
  }
 }
 const probe=async()=>{
  const nonce=crypto.randomUUID()
  await checked('router','https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-site-router?sandbox_entry='+nonce,async r=>{
   must(r.status===200&&r.headers.get('x-leaves-request')===nonce&&/\bno-store\b/i.test(r.headers.get('cache-control')||''))
   const result=await r.json()
   must(Object.keys(result).sort().join()==='manifestHash,releaseId'&&result.releaseId===core&&result.manifestHash===routeHash)
  })
 }
 await probe()
 // .nojekyll is an archive marker, not an address. Verify the homepage at its usual URL as well.
 const paths=[...files.keys()].filter(k=>k!=='.nojekyll'&&(full||k==='index.html'||k===pointer||k.startsWith(login)||k.endsWith('/site-manifest.json')||k.endsWith('/candidates/core/index.html')))
 paths.push('')
 if(retired)paths.push(...['index.html','identity-client.mjs','ui.mjs','window.mjs'].map(k=>login+k))
 for(let i=0;i<paths.length;i+=6){
  try{
   await Promise.all(paths.slice(i,i+6).map(k=>{
    const label=k===''?'root':/^[a-zA-Z0-9_.\/-]{1,200}$/.test(k)&&!k.includes('..')?k:'asset-'+sha(k).slice(0,12)
    return checked(label,origin+k+'?window='+run,async r=>{
     if(retired&&k.startsWith(login)){
      must(r.status===404);return
     }
     must(r.status===200&&files.get(k||'index.html').equals(Buffer.from(await r.arrayBuffer())))
    })
   }))
  }catch(err){stop.abort();throw err}
 }

 await probe()
}
export async function run(mode,e,ports={}){
 const {send=fetch,now=Date.now,deliver=upload,identity=()=>issue(null,e,send),pause=wait,log=console.log}=ports
 const head=e.GITHUB_SHA,run=e.GITHUB_RUN_ID,ref='refs/heads/main'
 must(['review','window'].includes(mode)&&e.GITHUB_JOB===mode&&e.GITHUB_ACTIONS==='true'&&e.GITHUB_SERVER_URL==='https://github.com'&&
  e.GITHUB_REPOSITORY===repo&&e.GITHUB_REPOSITORY_ID==='1439891608'&&e.GITHUB_REPOSITORY_OWNER_ID==='250059375'&&
  e.GITHUB_REF===ref&&e.GITHUB_REF_TYPE==='branch'&&e.GITHUB_WORKFLOW_REF===repo+'/'+workflow+'@'+ref&&
  e.GITHUB_WORKFLOW_SHA===head&&e.WINDOW_HEAD===head&&/^[a-f0-9]{40}$/.test(head)&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  e.GITHUB_ACTOR===owner&&e.GITHUB_TRIGGERING_ACTOR===owner&&e.GITHUB_ACTOR_ID==='250059375'&&valid(run)&&e.GITHUB_RUN_ATTEMPT==='1')

 const operation=e.WINDOW_OPERATION
 must(['add','retire'].includes(operation)&&valid(run)&&+run>+original)
 const get=p=>observedRead(note=>getJson(api+p,e,async(...args)=>note(await send(...args)))),path='actions/runs/'+run
 const [r,c]=await Promise.all([get(path),get('commits/'+head)])
 checkRun(r,run,head,workflow,472244456)
 must(r.status==='in_progress'&&r.display_title==='53 '+operation+' | '+head+' | attempt 1'&&c.sha===head&&c.parents?.length===1)
 const adding=operation==='add',control=adding?head:c.parents[0].sha
 must(sha40(control)&&control!==originalHead)
 const receipt=await dispatchReceipt(get,head,run,operation,r.created_at)
 log('verified dispatch '+receipt)
 const source=lockedSource(head,ports.io)
 const install=adding?c:await get('commits/'+control)
 must(install.sha===control&&install.parents?.length===1&&install.parents[0].sha==='343595b8f297c9c9e2dbe025b53a2970beae1f16'&&
  install.files.length===filesChanged.length&&new Set(install.files.map(x=>x.filename)).size===filesChanged.length&&
  install.files.every(x=>filesChanged.includes(x.filename)&&x.status==='modified'&&
    x.sha===gitId('blob',source.get(x.filename))))
 const start=Date.parse(r.created_at),end=start+3300000
 const fresh=()=>{const t=now();must(t>=start&&t<end)}
 fresh()
 const built=assemble(source,{operation,run,start,control})
 const {out:files,rows,audit}=built
 const installed=source.get(pointer)
 const priorPath='actions/runs/'+original
 const prev=await get(priorPath)
 checkRun(prev,original,originalHead,appPath,464896450)
 must(prev.status==='completed'&&prev.conclusion==='failure')
 const job53=await get(priorPath+'/attempts/1/jobs')
 const selected=job53.jobs.filter(j=>j.name==='protected-cutover')
 must(job53.total_count===job53.jobs.length&&selected.length===1&&selected[0].id===162728923362&&
   selected[0].run_id===+original&&selected[0].run_attempt===1&&selected[0].head_sha===originalHead&&
   selected[0].conclusion==='failure'&&selected[0].steps.some(s=>s.number===4&&s.conclusion==='success'&&s.name==='Verify exact protected case before any upload or deployment')&&
   selected[0].steps.some(s=>s.number===5&&s.conclusion==='failure'&&s.name==='Complete the approved sandbox mirror and revoke the App grants'))
 let expectedGuard=guard, priorFiles=built.base
 if(adding){
   must(gitId('blob',installed)===before)
   const old=(await get(priorPath+'/artifacts?name=leaves-cutover-'+original+'-1'))
   must(old.total_count===0&&Array.isArray(old.artifacts)&&old.artifacts.length===0)
   historicalPages53(selected[0])
   const priorWindow=await previousOverlay(get,head,source,r,install.parents[0].sha)
   priorFiles=new Map([...built.base,...overlay(Date.parse(priorWindow.created_at),source.scan)])
 }else{
   must(head!==control&&c.files.length===1&&c.files[0].filename===pointer&&c.files[0].status==='modified'&&
    c.files[0].sha===gitId('blob',installed)&&installed.equals(files.get(pointer)))
   const [open,done]=await pairs(get,control,source,{...r,retiring:true})
   checkRun(open,String(open.id),control,workflow,472244456)
   checkRun(done,String(done.id),control,appPath,464896450)
   must(+original<open.id&&open.id<done.id&&done.id<+run&&Date.parse(open.updated_at)<=Date.parse(done.created_at)&&Date.parse(done.updated_at)<=start)
   must(open.display_title==='53 add | '+control+' | attempt 1')
   for(const x of [open,done]){
    must(x.status==='completed'&&x.conclusion==='success')
    approval(await get('actions/runs/'+x.id+'/approvals'))
   }
   const sync=source.cases(String(done.id),control),nonce=sync.fingerprint.slice(0,32)
   must(done.display_title==='Sandbox | first-clean-cutover | '+sync.dispatch&&c.commit.message===task+' activate '+nonce)
   const jobs=await get('actions/runs/'+done.id+'/attempts/1/jobs'),list=jobs.jobs.filter(j=>j.name==='protected-cutover')
   must(jobs.total_count===jobs.jobs.length&&list.length===1&&list[0].head_sha===control&&list[0].run_id===done.id&&list[0].run_attempt===1&&
    list[0].conclusion==='success'&&list[0].steps.some(s=>s.number===5&&s.conclusion==='success'&&s.name==='Complete the approved sandbox mirror and revoke the App grants'))
   expectedGuard=(await get('git/ref/heads/leaves-sandbox-guard-v1')).object.sha
   must(sha40(expectedGuard)&&expectedGuard!==guard)
   const g=await get('git/commits/'+expectedGuard)
   must(g.sha===expectedGuard&&g.tree.sha==='e05a5041fabc679616e24b4a1a33e27eea0bc78b'&&g.parents.length===2&&
        g.parents[0].sha===guard&&g.parents[1].sha===head&&g.message.startsWith('SB37 ['))
   const mark=JSON.parse(g.message.slice(5))
   must(mark.length===6&&mark[0]==='activate'&&mark[1]===prior&&mark[2]===head&&new Date(mark[3]).toISOString()===mark[3]&&
     mark[4]===nonce&&/^[a-f0-9]{64}$/.test(mark[5]))
   // Verify the overlay already served. The original deadline here is evidence only.
   priorFiles=new Map([...files,...overlay(Date.parse(open.created_at),source.scan)])
 }
 async function readCancelled50(get,before) {
 const repo='jason27252725-cpu/leaves-identity-sandbox', id=52564001910, base='actions/runs/'+id
 const [run,jobs,approvals,artifacts]=await Promise.all(['','/attempts/1/jobs','/approvals','/artifacts'].map(s=>get(base+s)))
 const head='9366d8c65729cfb63cfcda7330272d92bfdcf1f3', runId=id
 const hold=reason=>{throw Error('STOP_50_'+reason)}
 const jobStates = new Map([
  ['origin','success'], ['cutover-preflight','success'], ['publishSandbox','skipped'],
  ['inspect','skipped'], ['Sandbox native receipt sb-check-73-100004-s50-01','skipped'],
  ['protected-cutover','cancelled']
])


   if (run?.id !== runId || run.workflow_id !== 464896450 || run.run_attempt !== 1 ||
      run.path !== '.github/workflows/leaves-sandbox-app-check.yml' ||
      run.repository?.full_name !== repo || run.head_repository?.full_name !== repo ||
      run.head_branch !== 'main' || run.head_sha !== head || run.event !== 'workflow_dispatch' ||
      run.display_title !== 'Sandbox | first-clean-cutover | 1752014cd8173be9a4c7fac2f900105d333bd462df2766573bd8096c91bbec0a') return hold('RUN_IDENTITY')
  if (run.status !== 'completed' || run.conclusion !== 'cancelled') return hold('GITHUB_NOT_CANCELLED')
  if (!Array.isArray(approvals) || approvals.length !== 0 ||
      artifacts?.total_count !== 0 || !Array.isArray(artifacts.artifacts) || artifacts.artifacts.length !== 0) return hold('GITHUB_EVIDENCE')
  if (jobs?.total_count !== jobStates.size || !Array.isArray(jobs.jobs) || jobs.jobs.length !== jobStates.size) return hold('JOBS_INCOMPLETE')
  for (const [name, conclusion] of jobStates) {
    const matches = jobs.jobs.filter(j => j.name === name)
    const j = matches[0]
    if (matches.length !== 1 || j.run_id !== runId || j.head_sha !== head || j.run_attempt !== 1 ||
        j.status !== 'completed' || j.conclusion !== conclusion ||
        (conclusion !== 'success' && (!Array.isArray(j.steps) || j.steps.length !== 0))) return hold('JOB_RESULT')
  }

 const ended=Date.parse(run.updated_at)
 if (!(ended>=1798562715000 && ended<before && [run.actor,run.triggering_actor].every(a=>a?.login==='jason27252725-cpu'&&a.id===250059375)
   && run.repository.id===1439891608 && run.head_repository.id===1439891608 && run.created_at==='2026-12-29T16:28:58Z')) hold('IDENTITY_OR_TIME')
 return [id,1,head,ended,run.conclusion,jobs.jobs.map(j=>[j.name,j.conclusion]).sort(),approvals.length,artifacts.total_count]
}

 async function readCancelled51(get,before) {
 const repo='jason27252725-cpu/leaves-identity-sandbox', id=52576347431, base='actions/runs/'+id
 const [run,jobs,approvals,artifacts]=await Promise.all(['','/attempts/1/jobs','/approvals','/artifacts'].map(s=>get(base+s)))
 const head='4a8ce71e172dcb72ae093b2072e85a954cdeeadf', runId=id
 const hold=reason=>{throw Error('STOP_51_'+reason)}
 const jobStates = new Map([
  ['origin','success'], ['cutover-preflight','success'], ['publishSandbox','skipped'],
  ['inspect','skipped'], ['Sandbox native receipt sb-check-73-100004-s50-01','skipped'],
  ['protected-cutover','cancelled']
])


   if (run?.id !== runId || run.workflow_id !== 464896450 || run.run_attempt !== 1 ||
      run.path !== '.github/workflows/leaves-sandbox-app-check.yml' ||
      run.repository?.full_name !== repo || run.head_repository?.full_name !== repo ||
      run.head_branch !== 'main' || run.head_sha !== head || run.event !== 'workflow_dispatch' ||
      run.display_title !== 'Sandbox | first-clean-cutover | 312a66662c1a4281dbf25e2762fccb0b20673d45f4481dc71ca8cb4455c0f67c') return hold('RUN_IDENTITY')
  if (run.status !== 'completed' || run.conclusion !== 'cancelled') return hold('GITHUB_NOT_CANCELLED')
  if (!Array.isArray(approvals) || approvals.length !== 0 ||
      artifacts?.total_count !== 0 || !Array.isArray(artifacts.artifacts) || artifacts.artifacts.length !== 0) return hold('GITHUB_EVIDENCE')
  if (jobs?.total_count !== jobStates.size || !Array.isArray(jobs.jobs) || jobs.jobs.length !== jobStates.size) return hold('JOBS_INCOMPLETE')
  for (const [name, conclusion] of jobStates) {
    const matches = jobs.jobs.filter(j => j.name === name)
    const j = matches[0]
    if (matches.length !== 1 || j.run_id !== runId || j.head_sha !== head || j.run_attempt !== 1 ||
        j.status !== 'completed' || j.conclusion !== conclusion ||
        (conclusion !== 'success' && (!Array.isArray(j.steps) || j.steps.length !== 0))) return hold('JOB_RESULT')
  }

 const ended=Date.parse(run.updated_at)
 if (!(before>1798566741000 && ended>=Date.parse(run.created_at) && ended<before && [run.actor,run.triggering_actor].every(a=>a?.login==='jason27252725-cpu'&&a.id===250059375)
   && run.repository.id===1439891608 && run.head_repository.id===1439891608 && run.created_at==='2026-12-29T17:35:35Z')) hold('IDENTITY_OR_TIME')
 return [id,1,head,ended,run.conclusion,jobs.jobs.map(j=>[j.name,j.conclusion]).sort(),approvals.length,artifacts.total_count]
}

 async function readCancelled52(get,before) {
 const repo='jason27252725-cpu/leaves-identity-sandbox', id=52582503679, base='actions/runs/'+id
 const [run,jobs,approvals,artifacts]=await Promise.all(['','/attempts/1/jobs','/approvals','/artifacts'].map(s=>get(base+s)))
 const head='b931eebca1fefd2cc946cd15dcce434773c97a88', runId=id
 const hold=reason=>{throw Error('STOP_52_'+reason)}
 const jobStates = new Map([
  ['origin','success'], ['cutover-preflight','success'], ['publishSandbox','skipped'],
  ['inspect','skipped'], ['Sandbox native receipt sb-check-73-100004-s50-01','skipped'],
  ['protected-cutover','cancelled']
])


   if (run?.id !== runId || run.workflow_id !== 464896450 || run.run_attempt !== 1 ||
      run.path !== '.github/workflows/leaves-sandbox-app-check.yml' ||
      run.repository?.full_name !== repo || run.head_repository?.full_name !== repo ||
      run.head_branch !== 'main' || run.head_sha !== head || run.event !== 'workflow_dispatch' ||
      run.display_title !== 'Sandbox | first-clean-cutover | 3c3e546cf04c1613515db67c1a66de25f5d7768bdd757d11123e372202b527f4') return hold('RUN_IDENTITY')
  if (run.status !== 'completed' || run.conclusion !== 'cancelled') return hold('GITHUB_NOT_CANCELLED')
  if (!Array.isArray(approvals) || approvals.length !== 0 ||
      artifacts?.total_count !== 0 || !Array.isArray(artifacts.artifacts) || artifacts.artifacts.length !== 0) return hold('GITHUB_EVIDENCE')
  if (jobs?.total_count !== jobStates.size || !Array.isArray(jobs.jobs) || jobs.jobs.length !== jobStates.size) return hold('JOBS_INCOMPLETE')
  for (const [name, conclusion] of jobStates) {
    const matches = jobs.jobs.filter(j => j.name === name)
    const j = matches[0]
    if (matches.length !== 1 || j.run_id !== runId || j.head_sha !== head || j.run_attempt !== 1 ||
        j.status !== 'completed' || j.conclusion !== conclusion ||
        (conclusion !== 'success' && (!Array.isArray(j.steps) || j.steps.length !== 0))) return hold('JOB_RESULT')
  }

 const ended=Date.parse(run.updated_at)
 if (!(before>1798568757000 && ended>=Date.parse(run.created_at) && ended<before && [run.actor,run.triggering_actor].every(a=>a?.login==='jason27252725-cpu'&&a.id===250059375)
   && run.repository.id===1439891608 && run.head_repository.id===1439891608 && run.created_at==='2026-12-29T18:09:44Z')) hold('IDENTITY_OR_TIME')
 return [id,1,head,ended,run.conclusion,jobs.jobs.map(j=>[j.name,j.conclusion]).sort(),approvals.length,artifacts.total_count]
}

 const checkPrevious=async()=>{
  await readCancelled50(get,start)
  await readCancelled51(get,start)
  await readCancelled52(get,start)
  const getRun=id=>'actions/runs/'+id,prep=52520301139,closed=52522122135
  const [a,b,t,u,rev,old,art,jobs,done]=await Promise.all([get(getRun(prep)),get(getRun(closed)),get('git/commits/'+prior),get('git/commits/'+guard),
   get(getRun(prep)+'/approvals'),get(getRun(closed)+'/approvals'),get(getRun(closed)+'/artifacts'),get(getRun(closed)+'/attempts/1/jobs'),get(getRun(prep)+'/attempts/1/jobs')])
  for(const [x,i,sha] of [[a,prep,'250468511207320e9f47a077e947f10d3480f9bd'],[b,closed,prior]]){
   must(x.id===i&&x.run_attempt===1&&x.head_branch==='main'&&x.head_sha===sha&&x.status==='completed'&&
    x.event==='workflow_dispatch'&&x.workflow_id===464896450&&x.path==='.github/workflows/leaves-sandbox-app-check.yml'&&
    x.repository?.id===1439891608&&x.repository.full_name===repo&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&isOwner(x.triggering_actor))
  }
  must(t.sha===prior&&t.tree.sha==='a5bf75c646d443e5ca8d951ae5e51c8bc8b8d706'&&t.parents.length===1&&t.parents[0].sha===a.head_sha&&u.sha===guard&&u.tree.sha==='e05a5041fabc679616e24b4a1a33e27eea0bc78b'&&
   u.parents.length===2&&u.parents[0].sha==='d9fc0569c6350ee8755738aafaf32bf2697be195'&&u.parents[1].sha===prior)
  const j=done.jobs.filter(x=>x.name==='publishSandbox')
  must(done.total_count===done.jobs.length&&j.length===1&&j[0].run_id===prep&&j[0].run_attempt===1&&j[0].head_sha===a.head_sha&&j[0].conclusion==='success'&&
   j[0].steps.some(x=>x.name==="Publish approved Core to sandbox and revoke grant"&&x.conclusion==='success'))
  must(a.conclusion==='success'&&a.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100017-2c45a67c-0fcc783aed363439ce83f06be927348068c226336a47ffade3ddcda91f0bd1af'&&rev.length===1&&rev[0].state==='approved'&&
   isOwner(rev[0].user)&&rev[0].environments.length===1&&rev[0].environments[0].id===31826241560&&rev[0].environments[0].name===environment)
  const stopped=jobs.jobs.filter(x=>x.name==='protected-cutover')
  must(b.conclusion==='cancelled'&&Date.parse(b.updated_at)<start&&old.length===0&&art.total_count===0&&art.artifacts.length===0&&
    jobs.total_count===jobs.jobs.length&&stopped.length===1&&stopped[0].run_id===closed&&stopped[0].run_attempt===1&&stopped[0].head_sha===prior&&
    ['skipped','cancelled'].includes(stopped[0].conclusion)&&!stopped[0].steps?.length)
 }

 const stable=async()=>{
  fresh()
  const [m,g,list]=await Promise.all([get('git/ref/heads/main'),get('git/ref/heads/leaves-sandbox-guard-v1'),dispatchReceipt(get,head,run,operation,r.created_at)])
  must(m.object?.sha===head&&g.object?.sha===expectedGuard&&list===receipt)
  fresh()
 }
 await checkPrevious()
 await stable()
 await publicCheck(priorFiles,send,run,false,true)
 fresh()
 const digest=sha(JSON.stringify([repo,environment,operation,control,head,expectedGuard,run,1,start,end,rows]))
 if(mode==='review'){
  log('review '+operation+' '+rows.length+' '+sha(JSON.stringify(rows)))
  return {digest,end}
 }
 must(e.WINDOW_DIGEST===digest)
 approval(await get(path+'/approvals'))
 const name='leaves-window-'+run+'-1'
 const existing=await get(path+'/artifacts')
 must(existing.total_count===0&&existing.artifacts.length===0)
 await stable()
 audit(files)
 must(await dispatchReceipt(get,head,run,operation,r.created_at)===receipt)
 const found=await deliver(name,files,audit)
 must(Number(found.id)>18174207844&&found.archiveDigest!=='9cb10fab7f1c373d1a70a42427e4bb662e4141c90d7c43b8bc660f3e00ce4b95')
 must(valid(found.id)&&/^[a-f0-9]{64}$/.test(found.archiveDigest))
 log('window artifact '+found.id+' '+found.archiveDigest)
 // One upload only. Poll only an explicit empty listing for that exact run and name.
 const readBack=async key=>{
  must(key===path+'/artifacts?name='+name)
  const started=now()
  for(const delay of [0,500,1000,2000,4000]){
   fresh()
   if(delay){must(now()+delay<Math.min(end,started+15000));await pause(delay)}
   fresh()
   const list=await get(key)
   fresh()
   must(now()-started<15000)
   if(list?.total_count!==0||!Array.isArray(list.artifacts)||list.artifacts.length!==0)return list
   log('window artifact list empty')
  }
  throw Error('READ_ORIGINAL')
 }
 log('window verify artifact')
 await verifyArchive(name,found,e,readBack)
 log('window artifact verified')
 const oidc=await identity()
 must(typeof oidc==='string'&&oidc.length>0)
 log('window identity ready')
 await stable()
 log('window branch rechecked')
 const observed=tag=>async (...args)=>{
  if(tag==='create')log('window create intent')
  const response=await send(...args)
  const rid=response.headers?.get('x-github-request-id')
  const safeId=typeof rid==='string'&&/^[0-9a-f]{2,16}(?::[0-9a-f]{2,20}){2,6}$/i.test(rid)?rid:'unavailable'
  log('window '+tag+' HTTP '+response.status+' request-id '+safeId)
  return response
 }
 const result=await getJson(api+'pages/deployments',e,observed('create'),{artifact_id:Number(found.id),environment,pages_build_version:head,oidc_token:oidc})
 const dep=id(result.id)
 must(valid(dep)||/^[a-f0-9]{40}$/.test(dep))
 log('window deployment '+dep)
 for(let i=0;i<24;i++){
  fresh()
  const status=await getJson(api+'pages/deployments/'+dep,e,observed('poll'))
  const known=['deployment_in_progress','deployment_attempt_error','deployment_queued','deployment_pending','queued','pending','in_progress','updating_pages','succeed','failed','cancelled','canceled','deployment_failed','deployment_content_failed','deployment_cancelled','deployment_lost','deployment_error','deployment_failed_to_start']
  log('window Pages '+(known.includes(status?.status)?status.status:'unknown'))
  if(status.status==='deployment_failed'||status.status==='deployment_content_failed'){
   // No response text, paths, headers or free-form errors in logs.
   const reason=String(status?.error?.message??status?.message??'')
   const categories=[['archive',/archive|tarball|decompress|unzip|untar|extract/i],['artifact',/artifact/i],['limit',/quota|rate limit|too large/i],['authorization',/permission|unauthorized|forbidden/i],['timeout',/timed out|timeout/i]]
   log('window diagnostic '+(categories.find(([,re])=>re.test(reason))?.[0]??'unspecified'))
  }
  if(status.status==='succeed'){
   await publicCheck(files,send,run,!adding,true,priorFiles)
   log('verified public release '+operation+' '+rows.length+' (archive marker checked in archive)')
   await stable()
   return {digest,end,artifact:found.id,deployment:dep}
  }
  must(!['failed','cancelled','canceled','deployment_failed','deployment_content_failed','deployment_cancelled','deployment_lost','deployment_error','deployment_failed_to_start'].includes(status.status))
  await pause(5000)
 }
 throw Error('READ_ORIGINAL')
}
const failures=new WeakMap()
function locationOf(e){
 const m=/\/(window|first|scope|pages-reviewed-artifact|delivery)\.mjs:([0-9]{1,5}):[0-9]+/.exec(String(e?.stack||''))
 return m?m[1]+':'+m[2]:'unknown'
}
async function observedRead(read){
 const point=new Error()
 let status='none'
 try{return await read(response=>{if(Number.isInteger(response.status)&&response.status>=100&&response.status<=599)status=response.status;return response})}
 catch(e){if(e instanceof Error)failures.set(e,[[...String(point.stack).matchAll(/\/window\.mjs:([0-9]{1,5}):[0-9]+/g)].slice(2,3).map(x=>'window:'+x[1])[0]||locationOf(e),status]);throw e}
}
function reason(e){return failures.get(e)||[locationOf(e),'none']}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const mode=process.argv[2]
  if(mode!=='review')throw Error('ACTION_ONLY')
  {
   const x=await run(mode,process.env)
   if(mode==='review')appendFileSync(process.env.GITHUB_OUTPUT,'digest='+x.digest+'\n')
   console.log('window manifest '+x.digest+' until '+new Date(x.end).toISOString())
  }
 }catch(e){console.log('HOLD_CHECK_ORIGINAL_NO_RERUN',...reason(e));process.exitCode=1}
}
