import {api,origin,repo,environment,must,getJson,verifyArchive,issue,gitId} from './delivery.mjs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {appendFileSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {uploadTar} from './upload.mjs'
import {rmSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {tmpdir} from 'node:os'
const prior='ec14c21847cbed7da808e5bb43b6c9eeec8d46f4', guard='d9fc0569c6350ee8755738aafaf32bf2697be195'
const workflow='.github/workflows/leaves-sandbox-window.yml', script='.github/maintenance/clean-cutover/window.mjs'
const login='sandbox-maintenance/', windowPath=login+'window.mjs'
const paths=['index.html',login+'index.html',login+'ui.mjs',login+'identity-client.mjs',windowPath]
const inputs=[["index.html","<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'\"><meta name=\"robots\" content=\"noindex,nofollow\"><title>LEAVES · 專用沙盒維護</title>\n<style>body{margin:12vh auto;padding:0 6vw;max-width:42rem;font:17px/1.7 system-ui;background:#101010;color:#eee}small{color:#aaa;letter-spacing:.15em}h1{font-size:1.5rem}input,button{font:inherit;display:block;width:100%;box-sizing:border-box;border-radius:10px;padding:.65rem 1rem;margin:.5rem 0 1rem}input{background:#191919;color:white;border:1px solid #666}button{color:#151515;background:#eee;border:none;cursor:pointer}button:disabled{opacity:.5}#out{white-space:pre-line;overflow-wrap:anywhere}a{color:#cef}</style>\n<small>LEAVES · 專用沙盒</small><h1>沙盒維護中</h1><p>暫停使用及更新。請稍後從原網址重新開啟，已送出的工單請勿重送。</p></html>","95dece8cd4f2b5083ebfdf6b559fca8ae0527425ba5ec988a37cea7493f2bbcb"],["sandbox-maintenance/index.html","<!doctype html><html lang=\"zh-Hant\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src https://gjeenpvcvcmfnwlvmriv.supabase.co https://jason27252725-cpu.github.io/leaves-identity-sandbox/sandbox-maintenance/window.mjs; base-uri 'none'; form-action 'none'\"><meta name=\"robots\" content=\"noindex,nofollow\"><title>LEAVES · 專用沙盒維護</title>\n<style>body{margin:12vh auto;padding:0 6vw;max-width:42rem;font:17px/1.7 system-ui;background:#101010;color:#eee}small{color:#aaa;letter-spacing:.15em}h1{font-size:1.5rem}input,button{font:inherit;display:block;width:100%;box-sizing:border-box;border-radius:10px;padding:.65rem 1rem;margin:.5rem 0 1rem}[hidden]{display:none!important}input{background:#191919;color:white;border:1px solid #666}button{color:#151515;background:#eee;border:none;cursor:pointer}button:disabled{opacity:.5}#out{white-space:pre-line;overflow-wrap:anywhere}a{color:#cef}</style>\n<small>LEAVES · 專用沙盒</small><h1>首次切換確認</h1><p>只限這筆沙盒維護，請先核對工單及指紋。此頁不代替 GitHub 核准。</p><p id=\"out\" role=\"status\">維護頁尚未開放或已退場。</p><label id=\"label\" hidden for=\"code\">沙盒最高管理員通行碼</label><input id=\"code\" type=\"password\" placeholder=\"請先輸入沙盒最高管理員通行碼\" hidden disabled autocomplete=\"off\"><button id=\"go\" hidden disabled></button><a id=\"run\" hidden target=\"_blank\" rel=\"noopener noreferrer\">查看原 GitHub 工作</a><button id=\"stop\">結束本頁驗證</button><script type=\"module\" src=\"./ui.mjs\"></script></html>","ac7370dd36df4abd395d3260f95433b0b7ba8b0ca6468c95011ac268fd6f3282"],["sandbox-maintenance/ui.mjs","import {createIdentityClient} from './identity-client.mjs';\nimport {windowSpec} from './window.mjs';\nconst root='https://jason27252725-cpu.github.io/leaves-identity-sandbox/sandbox-maintenance/';\nconst must=b=>{if(!b)throw Error('HOLD')};\nconst hash=/^[a-f0-9]{64}$/,version=/^v\\d+\\.\\d+\\.\\d+-auto\\.[1-9]\\d{5}$/;\nexport function maintenance(doc,win,net=globalThis.fetch){\n const get=id=>doc.getElementById(id),code=get('code'),go=get('go'),out=get('out'),run=get('run');\n const make=()=>createIdentityClient({config:{environment:'sandbox'},fetchImpl:net});\n const client=make();let second=null,busy=false,phase='closed',ticket=null,challenge=null,deadline=0,timer,retired=false;\n const owner=p=>p?.role==='owner'&&p.environment==='sandbox'&&p.state==='active'&&p.permissions?.['technical.release']==='company';\n const check=()=>must(!retired&&win.top===win.self&&win.location.href===root&&windowSpec.enabled===true&&\n   Date.now()>=windowSpec.start&&Date.now()<windowSpec.end&&windowSpec.end-windowSpec.start<=1200000&&\n   (!deadline||Date.now()<deadline));\n function display(step,msg,label=''){\n  phase=step;out.textContent=msg;code.value='';\n  const login=['login','verify'].includes(step);\n  code.hidden=get('label').hidden=!login;code.disabled=!login;\n  go.hidden=!label;go.disabled=busy||!label;go.textContent=label;\n  run.hidden=true;run.removeAttribute('href');\n }\n function close(reason=''){\n  retired=true;win.clearTimeout(timer);client.forget();second?.forget();challenge=null;ticket=null;\n  display('closed',(typeof reason==='string'&&reason?reason:'此頁已關閉或驗證未完成。')+'請核對原工單，請勿重送。');\n }\n function expire(t){deadline=t;win.clearTimeout(timer);timer=win.setTimeout(close,Math.max(0,t-Date.now()))}\n const original=async()=>{\n  check();\n  const r=await net(root+'window.mjs',{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(5000)});\n  must(r.ok&&(await r.text())==='export const windowSpec=Object.freeze('+JSON.stringify(windowSpec)+');\\n');\n  check();\n };\n let followed=false;\n const send=async(action,payload={})=>{\n  check();const r=await client.service('publisher',{action,payload},{mutation:['maintenance-stage','maintenance-owner-confirm'].includes(action)||action==='cutover-owner-confirm'||action==='cutover-owner-follow'});\n  check();return r;\n };\n function show(r){\n  if(r.state==='PREPARE'){\n   must(!ticket&&/^sb-only-[0-9a-f-]+$/.test(r.job)&&/^[1-9][0-9]+$/.test(r.run)&&r.attempt===1&&\n     version.test(r.base)&&version.test(r.target)&&[r.plan,r.spec,r.manifest].every(x=>hash.test(x))&&/^[0-9a-f]{40}$/.test(r.parent))\n   ticket=r\n   display('prepare',['只準備候選，網站尚不切換',r.base+' → '+r.target,'工單 '+r.job,'準備工作 '+r.run,'底稿 '+r.parent,'計畫 '+r.plan,'規格 '+r.spec,'清單 '+r.manifest].join('\\n'),'核對後驗證本人')\n   return\n  }\n  must(/^sb-only-[1-9][0-9]{0,8}-[1-9]\\d{5}-[1-9]\\d{5}-[a-f0-9]{8}-[a-f0-9]{12}$/.test(r.job)&&\n    /^[1-9][0-9]{0,19}$/.test(r.run)&&r.attempt===1&&hash.test(r.output)&&hash.test(r.manifest)&&hash.test(r.fingerprint)&&\n    version.test(r.base)&&version.test(r.target)&&/^[a-f0-9]{40}$/.test(r.source)&&\n    Number.isSafeInteger(r.until)&&Date.now()<r.until&&r.until<=windowSpec.end&&\n    (!ticket||ticket.job===r.job&&ticket.fingerprint===r.fingerprint&&ticket.run===r.run));\n  const msg=[r.base+' → '+r.target,'工單 '+r.job,'GitHub '+r.run+' · 第一次執行','提交 '+r.source,\n   '產物 '+r.output,'清單 '+r.manifest,'本次核准 '+r.fingerprint,'期限 '+new Date(r.until).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+' 台灣時間'].join('\\n');\n  ticket=r;expire(r.until);\n  if(r.state==='OWNER_RECORDED'){\n   display('recorded','已記錄本人確認。請保留此分頁。請等管理端核對原單完成，再到 GitHub 核准同一筆工作，勿重跑。\\n'+msg);\n   run.href='https://github.com/jason27252725-cpu/leaves-identity-sandbox/actions/runs/'+r.run+'/attempts/1';\n   run.hidden=false;return;\n  }\n  must(r.state==='AWAIT_OWNER');display('review',msg,'核對相符，開始本人驗證');\n }\n async function start(){\n  try{await original();expire(windowSpec.end);display('login','請用沙盒最高管理員身分登入。','登入並查原單')}catch{close()}\n }\n async function act(){\n  if(retired||busy||go.disabled||go.hidden)return;\n  if((phase==='login'||phase==='verify')&&!code.value.trim()){\n   try{check()}catch{close();return}\n   code.value='';code.placeholder='請先輸入沙盒最高管理員通行碼';code.focus();return\n  }\n  busy=true;go.disabled=true;\n  const stage=phase;\n  let why='';\n  try{\n   await original();\n   if(stage==='login'){\n    const pending=client.login(code.value,'LEAVES sandbox maintenance');code.value='';\n    const {person}=await pending;must(owner(person));\n    show(await send('cutover-owner-review'));\n   }else if(stage==='prepare'){\n    why='本人驗證請求未取得可核對的回覆。'\n    const r=await send('maintenance-owner-challenge')\n    if(r.job!==ticket.job||r.runner!==ticket.run||r.plan!==ticket.plan||r.spec!==ticket.spec){close('驗證回覆與原工單或指紋不一致。');return}\n    if(!/^SBX-[0-9a-f]{32}$/.test(r.challenge?.label)||!Number.isSafeInteger(r.challenge.until)){close('驗證回覆缺少有效標記或期限。');return}\n    if(r.challenge.until<=Date.now()){close('裝置顯示驗證已逾兩分鐘，請核對系統時間。');return}\n    why='無法顯示第二次驗證。'\n    must(r.job===ticket.job&&r.runner===ticket.run&&r.plan===ticket.plan&&r.spec===ticket.spec&&\n      /^SBX-[0-9a-f]{32}$/.test(r.challenge?.label)&&r.challenge.until>Date.now())\n    challenge=r.challenge;expire(Math.min(deadline,challenge.until))\n    display('verify',out.textContent,'驗證本人並顯示準備按鈕')\n   }else if(stage==='review'){\n    const {job,fingerprint}=ticket;\n    const r=await send('cutover-owner-challenge',{job,fingerprint});\n    must(r.job===job&&r.fingerprint===fingerprint&&/^SBX-[0-9a-f]{32}$/.test(r.challenge?.label)&&\n      r.challenge.bound===fingerprint&&Number.isSafeInteger(r.challenge.until)&&r.challenge.until>Date.now());\n    challenge=r.challenge;expire(Math.min(deadline,challenge.until));\n    display('verify',out.textContent+'\\n請再次驗證本人。','驗證本人，顯示確認按鈕');\n   }else if(stage==='verify'){\n    second=make();const pending=second.login(code.value,challenge.label);code.value='';\n    const {person}=await pending;\n    check();must(owner(person)&&person.employeeId===client.snapshot()?.person.employeeId&&person.revision===client.snapshot()?.person.revision);\n    if(ticket.state==='PREPARE'){\n     display('stage',out.textContent,'只準備此候選')\n     return\n    }\n    display('confirm',out.textContent.split('\\n請再次')[0]+'\\n確認後仍需原 GitHub 工作核准。','只核准這筆沙盒首次切換');\n   }else if(stage==='stage'){\n    const pending=send('maintenance-owner-confirm',{challenge});challenge=null\n    display('waiting','正在核對準備工作，請勿重送。')\n    const r=await pending\n    must(r.job===ticket.job&&r.runner===ticket.run&&r.proof?.mac)\n    expire(windowSpec.end)\n    const payload={proof:r.proof}\n    let seen\n    try{seen=await send('maintenance-stage',payload)}catch{}\n    if(seen?.status!=='STAGED')seen=await send('maintenance-stage-status',payload)\n    must(seen.status==='STAGED'&&seen.count===9&&seen.job===ticket.job&&seen.runner===ticket.run)\n    display('prepared','已準備 '+ticket.job+'。尚未切換，待同一工單的切換工作就緒後重新開啟本頁。')\n    client.forget();second?.forget()\n   }else if(stage==='confirm'){\n    const {job,fingerprint}=ticket;const local=challenge;challenge=null;\n    display('waiting','正在核對原工單，請勿重送。');\n    let r;\n    try{r=await send('cutover-owner-confirm',{job,fingerprint,challenge:local})}\n    catch{r=await send('cutover-owner-review')}\n    must(r.state==='OWNER_RECORDED');show(r);\n    await second.logout().catch(()=>{});second=null;\n    if(!followed){\n     followed=true;\n     const finish=async()=>{\n      try{\n       const result=await send('cutover-owner-follow',{job,fingerprint});\n       if(result.state==='WAIT_PAGES'){win.setTimeout(finish,4500);return}\n       must(result.state==='ROUTER_RECORDED'&&result.job===job);\n       display('finished','已核對切版，正在等待原工單完整驗收。請勿重送。');\n       client.forget();\n      }catch{close()}\n     };\n     win.setTimeout(finish,1000);\n    }\n   }\n  }catch{close(why)}finally{busy=false;go.disabled=go.hidden||retired;code.value=''}\n }\n go.onclick=act;win.addEventListener('pagehide',close,{once:true});\n get('stop').onclick=()=>{const b=second;const done=Promise.allSettled([client.logout(),b?.logout()]);close();return done};\n return start();\n}\nif(typeof window!=='undefined')void maintenance(document,window);","3f49d623d389e3ca27629bb3f1a4551e4ebcd469d45e247b05ea7c73e02dd566"],["sandbox-maintenance/identity-client.mjs","// Reconstructed from deployed r18 gateway contracts on 2026-10-31.\n// This is new candidate code, not a recovered copy of the missing frontend.\nconst ENDPOINT='https://gjeenpvcvcmfnwlvmriv.supabase.co/functions/v1/leaves-identity-gateway';\nconst error=(code,verificationRequired=false)=>Object.assign(new Error(code),{code,verificationRequired});\nconst validToken=t=>typeof t==='string'&&/^lid1_[a-f0-9]{64}$/.test(t);\nexport function createIdentityClient({fetchImpl=globalThis.fetch,now=Date.now,elapsed=()=>performance.now(),timeoutMs=20000,config=globalThis.LEAVES_IDENTITY_CONFIG}={}){\n const environment=config?.environment||'sandbox';\n const expected=ENDPOINT;\n if(environment!=='sandbox'||(config?.endpoint&&config.endpoint!==expected))throw error('ENVIRONMENT_FORBIDDEN');\n const endpointBase=expected,routerBase=environment==='stable'?expected.replace('leaves-identity-gateway','leaves-identity-site-router'):expected.replace('leaves-identity-gateway','leaves-site-router');\n let epoch=0,session=null,preview=null,previewSequence=0,refreshSequence=0,appliedRefresh=0;\n const inflight=new Set();\n function clear(){epoch++;session=null;preview=null;previewSequence++;for(const c of inflight)c.abort();inflight.clear();}\n function snapshot(){return session?structuredClone({person:session.person,expiresAt:session.expiresAt,maintenance:session.maintenance||{active:false,message:''}}):null;}\n function active(){if(!session||session.expiresAt<=now()){clear();throw error('AUTH_REQUIRED');}return session;}\n async function send(body,{authToken=null,mutation=false,capturedEpoch=epoch,service='identity',signal=null,requestTimeout=timeoutMs}={}){\n  const controller=new AbortController();inflight.add(controller);\n  const cancel=()=>controller.abort();if(signal?.aborted){inflight.delete(controller);throw error('AI_CANCELLED');}signal?.addEventListener('abort',cancel,{once:true});\n  const timer=setTimeout(cancel,service==='identity'?requestTimeout:Math.max(timeoutMs,180000));\n  try{\n   const endpoint=service==='progress'?endpointBase.replace('leaves-identity-gateway','leaves-release-progress'):service==='identity'?endpointBase:service==='release'?endpointBase+'/release':service==='publisher'?endpointBase.replace('leaves-identity-gateway','leaves-website-publisher'):routerBase;\n   const r=await fetchImpl(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(service==='release'?{'x-leaves-environment':environment}:{}),...(authToken?{Authorization:'Bearer '+authToken}:{})},body:JSON.stringify({...body,environment}),signal:controller.signal,redirect:'error',cache:'no-store'});\n   const data=await r.json();\n   if(capturedEpoch!==epoch)throw error('STALE_SESSION',mutation);\n   if(signal?.aborted)throw error('AI_CANCELLED');\n   if(!r.ok||data?.ok!==true){\n    const code=/^[A-Z][A-Z0-9_]{1,80}$/.test(data?.code||'')?data.code:'SERVICE_UNAVAILABLE';\n    if(['AUTH_REQUIRED','AUTH_REVOKED'].includes(code))clear();\n    throw Object.assign(error(code,!!data?.verificationRequired||(mutation&&r.status>=500)),{diagnostics:data?.diagnostics});\n   }\n   return data;\n  }catch(e){\n   if(capturedEpoch!==epoch&&e.code!=='AUTH_REQUIRED'&&e.code!=='AUTH_REVOKED')throw error('STALE_SESSION',mutation);\n   if(typeof e.code==='string')throw e;\n   if(signal?.aborted)throw error('AI_CANCELLED');\n   throw error('SERVICE_UNAVAILABLE',mutation);\n  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);inflight.delete(controller);}\n }\n function validPerson(p){return p&&typeof p.employeeId==='string'&&p.employeeId.length>0&&p.environment===environment&&p.state==='active'&&p.permissions&&typeof p.permissions==='object'&&!Array.isArray(p.permissions);}\n async function login(code,device='裝置'){\n  clear();const capturedEpoch=epoch;\n  if(typeof code!=='string'||!code.trim()||code.length>160)throw error('AUTH_FAILED');\n  const data=await send({action:'login',code:code.trim(),device},{capturedEpoch});\n  if(capturedEpoch!==epoch)throw error('STALE_SESSION');\n  if(!validToken(data.token)||!validPerson(data.person)||!Number.isFinite(data.expiresAt)||data.expiresAt<=now())throw error('INVALID_SESSION');\n  session={token:data.token,person:structuredClone(data.person),expiresAt:data.expiresAt};return snapshot();\n }\n async function call(action,payload={},options={}){\n  // Identity mutation is only available through preview/confirm below.\n  if(['login','logout','plan','commit'].includes(action)||action.startsWith('public.'))throw error('USE_EXPLICIT_METHOD');\n  const s=active();return send({action,payload},{authToken:s.token,mutation:options.mutation!==false,signal:options.signal,requestTimeout:action==='ai.chat'||action==='ai.source'&&payload?.kind==='x1Report'?70000:timeoutMs});\n }\n async function refresh({visible=true}={}){\n  const s=active(),at=epoch,sequence=++refreshSequence;\n  const data=await send({action:'me',payload:{visible}},{authToken:s.token,capturedEpoch:at});\n  if(at!==epoch||session?.token!==s.token)throw error('STALE_SESSION');\n  if(!validPerson(data.person)||data.person.employeeId!==session.person.employeeId){clear();throw error('INVALID_SESSION');}\n  const oldRevision=session.person.revision,newRevision=data.person.revision;\n  if(Number.isSafeInteger(oldRevision)&&Number.isSafeInteger(newRevision)&&newRevision<oldRevision||\n     sequence<appliedRefresh&&newRevision===oldRevision)return snapshot();\n  if(newRevision!==oldRevision){preview=null;previewSequence++;}\n  appliedRefresh=Math.max(appliedRefresh,sequence);\n  session={...session,person:structuredClone(data.person),maintenance:structuredClone(data.maintenance||{active:false,message:''})};return snapshot();\n }\n async function plan(payload){\n  const s=active(),seq=++previewSequence;preview=null;\n  const started=elapsed();\n  const data=await send({action:'plan',payload},{authToken:s.token,mutation:true});\n  if(seq!==previewSequence)throw error('STALE_PREVIEW');\n  const expiresAt=typeof data.expiresAt==='number'?data.expiresAt:Date.parse(data.expiresAt);\n  if(typeof data.planId!=='string'||!data.preview||!Number.isFinite(expiresAt))throw error('INVALID_PREVIEW');\n  const serviceTime=Number.isFinite(data.serverTimeMs)?data.serverTimeMs:now();\n  const lifetime=Math.min(600000,expiresAt-serviceTime);\n  if(lifetime<=0||elapsed()-started>=lifetime)throw error('STALE_PREVIEW');\n  preview={id:data.planId,deadline:started+lifetime};return structuredClone(data);\n }\n async function confirm(planId,confirmation){\n  const s=active();\n  if(confirmation!=='CONFIRM_IDENTITY_CHANGE')throw error('CONFIRMATION_REQUIRED');\n  if(!preview||preview.id!==planId||preview.deadline<=elapsed())throw error('STALE_PREVIEW');\n  // Consume before sending: double clicks and uncertain responses never auto-repeat a write.\n  preview=null;previewSequence++;\n  return send({action:'commit',payload:{planId,confirm:confirmation}},{authToken:s.token,mutation:true});\n }\n async function logout(){\n  const old=session;clear();if(!old)return {ok:true,serverRevoked:false};\n  // Capture the new epoch so a late logout response cannot invalidate another login.\n  await send({action:'logout',payload:{}},{authToken:old.token,mutation:true});\n  return {ok:true,serverRevoked:true};\n }\n async function watchTeamDay(date,{signal,onEvent=()=>{}}={}){\n  const s=active(),capturedEpoch=epoch,controller=new AbortController();inflight.add(controller);const abort=()=>controller.abort();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();\n  const timeout=setTimeout(abort,125000);let reader;\n  try{\n   const r=await fetchImpl(endpointBase,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.token},body:JSON.stringify({action:'team.events',environment,payload:{date}}),signal:controller.signal,redirect:'error',cache:'no-store'});\n   if(!r.ok||!r.headers.get('Content-Type')?.startsWith('text/event-stream')){let data;try{data=await r.json();}catch{}throw error(/^[A-Z][A-Z0-9_]{1,80}$/.test(data?.code||'')?data.code:'TEAM_EVENTS_UNAVAILABLE');}\n   reader=r.body.getReader();let buffer='';const decoder=new TextDecoder();\n   while(!controller.signal.aborted){const {done,value}=await reader.read();if(done)break;if(capturedEpoch!==epoch)throw error('STALE_SESSION');buffer+=decoder.decode(value,{stream:true});if(buffer.length>32768)throw error('TEAM_EVENTS_UNAVAILABLE');let end;\n    while((end=buffer.indexOf('\\n\\n'))>=0){const packet=buffer.slice(0,end);buffer=buffer.slice(end+2);for(const line of packet.split('\\n'))if(line.startsWith('data: ')){const event=JSON.parse(line.slice(6));if(event.type==='error')throw error(event.code||'TEAM_EVENTS_UNAVAILABLE');if(event.environment!==environment||event.date!==date)throw error('ENVIRONMENT_FORBIDDEN');if(['ready','changed'].includes(event.type))onEvent(event);}}\n   }\n  }catch(e){if(!controller.signal.aborted)throw typeof e.code==='string'?e:error('TEAM_EVENTS_UNAVAILABLE');}\n  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);inflight.delete(controller);try{await reader?.cancel();}catch{}}\n }\n function leavePresence(){if(!session)return;fetchImpl(endpointBase,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},body:JSON.stringify({action:'presence',environment,payload:{action:'leave'}}),keepalive:true,redirect:'error',cache:'no-store'}).catch(()=>{});}\n return Object.freeze({login,logout,refresh,call,plan,confirm,snapshot,forget:clear,leavePresence,watchTeamDay,\n  service:(service,body,{mutation=false}={})=>{if((service==='progress'&&environment!=='stable')||service!=='publisher')throw error('BAD_SERVICE');return send(body,{authToken:active().token,mutation,service});},\n  status:()=>send({action:'public.status'}),\n  branding:()=>send({action:'public.branding'}),\n  cancelPreview:()=>{preview=null;previewSequence++;}});\n}\n","6455e2c21792b42cf1c163c5c5b8262f9b8892106f9bd7086d25f0df4c2182e2"]]
const sha=b=>createHash('sha256').update(b).digest('hex')
const owner='jason27252725-cpu',isOwner=x=>x?.id===250059375&&x.login===owner
const id=x=>String(x??'')
const valid=x=>/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x))
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function material(start){
 const value={enabled:true,start,end:start+1200000}
 return new Map([...inputs.map(([path,body,hash])=>{must(sha(body)===hash);return [path,body]}),
  [windowPath,'export const windowSpec=Object.freeze('+JSON.stringify(value)+');\n']])
}
export function audit(files,start){
 const trusted=material(start)
 must(files.size===5&&trusted.size===5&&paths.every(k=>trusted.has(k)&&files.get(k)===trusted.get(k)))
 return paths.map(k=>[k,sha(files.get(k))])
}
export function archive(files,start){
 audit(files,start)
 const dir=mkdtempSync(join(tmpdir(),'leaves-window-')),tar=join(dir,'artifact.tar')
 const site=join(dir,'site')
 mkdirSync(site,{mode:0o755});mkdirSync(join(site,login),{mode:0o755})
 for(const k of paths)writeFileSync(join(site,k),files.get(k),{flag:'wx',mode:0o644})
 const opts={cwd:dir,stdio:'pipe',env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot}}
 // Archive just the five audited files from a private staging root, including both directories.
 execFileSync('tar',['-cf',tar,'-C',site,'.'],opts)
 const want=['./','./'+login,...paths.map(k=>'./'+k)].sort()
 const got=execFileSync('tar',['-tf',tar],opts).toString().trim().split(/\r?\n/).sort()
 must(got.length===want.length&&got.every((x,i)=>x===want[i]))
 for(const k of paths)must(execFileSync('tar',['-xOf',tar,'./'+k],opts).equals(Buffer.from(files.get(k))))
 return tar
}
async function upload(name,files,start){
 const tar=archive(files,start)
 try{return await uploadTar(name,tar)}finally{rmSync(dirname(tar),{recursive:true,force:true})}
}
export async function run(mode,e,ports={}){
 const {send=fetch,now=Date.now,deliver=upload,identity=()=>issue(null,e,send),pause=wait,log=console.log}=ports
 const head=e.GITHUB_SHA,run=e.GITHUB_RUN_ID,ref='refs/heads/main'
 must(['review','window'].includes(mode)&&e.GITHUB_JOB===mode&&e.GITHUB_ACTIONS==='true'&&e.GITHUB_SERVER_URL==='https://github.com'&&
  e.GITHUB_REPOSITORY===repo&&e.GITHUB_REPOSITORY_ID==='1439891608'&&e.GITHUB_REPOSITORY_OWNER_ID==='250059375'&&
  e.GITHUB_REF===ref&&e.GITHUB_REF_TYPE==='branch'&&e.GITHUB_WORKFLOW_REF===repo+'/'+workflow+'@'+ref&&
  e.GITHUB_WORKFLOW_SHA===head&&e.WINDOW_HEAD===head&&/^[a-f0-9]{40}$/.test(head)&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  e.GITHUB_ACTOR===owner&&e.GITHUB_TRIGGERING_ACTOR===owner&&e.GITHUB_ACTOR_ID==='250059375'&&valid(run)&&e.GITHUB_RUN_ATTEMPT==='1')
 const checkedFiles=new Map([[script,gitId('blob',readFileSync(new URL(import.meta.url)))],[".github/maintenance/clean-cutover/pages-reviewed-artifact.mjs","eccaa44a59ad6de05d9de3df3e4a36e33cafee76"]])
 const get=p=>getJson(api+p,e,send),path='actions/runs/'+run
 const [r,c]=await Promise.all([get(path),get('commits/'+head)])
 must(id(r.id)===run&&r.run_attempt===1&&r.head_sha===head&&r.path===workflow&&r.head_branch==='main'&&
  r.repository?.id===1439891608&&r.head_repository?.id===1439891608&&r.event==='workflow_dispatch'&&r.status==='in_progress'&&
  valid(id(r.workflow_id))&&isOwner(r.actor)&&isOwner(r.triggering_actor)&&c.sha===head&&c.parents.length===1&&c.parents[0].sha===prior&&
  c.files.length===checkedFiles.size&&new Set(c.files.map(x=>x.filename)).size===checkedFiles.size&&
  c.files.every(x=>x.status==='modified'&&checkedFiles.has(x.filename)&&x.sha===checkedFiles.get(x.filename)))
 const start=Date.parse(r.created_at),end=start+1200000
 const fresh=()=>{const t=now();must(t>=start&&t<end)}
 // Single-use handoff. Nothing from the previous dispatch authorizes this one.
 const checkPrevious=async()=>{
  // Previous maintenance was not a release. Check the exact pair and their receipts.
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const closed=latest.workflow_runs
  must(r.workflow_id===472244456&&latest.total_count===2&&closed.length===2&&closed.every(x=>
   x.status==='completed'&&x.run_attempt===1&&x.head_sha===prior&&x.head_branch==='main'&&x.event==='workflow_dispatch'&&
   x.repository?.id===1439891608&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&isOwner(x.triggering_actor)))
  const w=closed.find(x=>x.path===workflow),a=closed.find(x=>x.path==='.github/workflows/leaves-sandbox-app-check.yml')
  must(w?.id===52507585910&&w.workflow_id===r.workflow_id&&w.conclusion==='success'&&w.display_title==='Window only | '+prior+' | attempt 1'&&w.created_at==='2026-12-29T11:08:16Z'&&
   Date.parse(w.created_at)+1200000<=start&&a?.id===52508429768&&a.workflow_id===464896450&&a.conclusion==='failure'&&
   a.created_at==='2026-12-29T11:13:21Z'&&a.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100017-2c45a67c-db8be77274591f59425b8a57845262592e35cd5c361a4094f1f1e5e9333b1529')
  for(const x of [a,w]){
   const reviews=await get('actions/runs/'+x.id+'/approvals')
   must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  }
  const outputA=await get('actions/runs/'+a.id+'/artifacts')
  must(outputA.total_count===0&&outputA.artifacts?.length===0)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18137679351&&proof.name==='leaves-window-52507585910-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:bb95aae0c9873910e87639547ef13b4581fbc07a18a2d381ecee08729900028d')
  const oldHead='817d40703f94ffab7e8283b428a45f436c8f88e1',link=await get('commits/'+prior)
  const expected=new Map([[".github/maintenance/clean-cutover/window.mjs","617fa9bcf8786adb09f0be037e94b7fbe31a1e2c"]])
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===expected.size&&
   new Set(link.files.map(x=>x.filename)).size===expected.size&&link.files.every(x=>x.status==='modified'&&expected.has(x.filename)&&x.sha===expected.get(x.filename)))
  await checkWindow12(oldHead)
 }
 const checkWindow12=async prior=>{
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const w=latest.workflow_runs?.[0]
  must(r.workflow_id===472244456&&latest.total_count===1&&latest.workflow_runs.length===1&&w?.id===52497084239&&
    w.status==='completed'&&w.conclusion==='success'&&w.run_attempt===1&&w.head_sha===prior&&w.path===workflow&&
    w.event==='workflow_dispatch'&&w.head_branch==='main'&&w.workflow_id===r.workflow_id&&w.repository?.id===1439891608&&
    w.head_repository?.id===1439891608&&isOwner(w.actor)&&isOwner(w.triggering_actor)&&w.created_at==='2026-12-29T10:04:02Z'&&
    w.display_title==='Window only | '+prior+' | attempt 1'&&Date.parse(w.created_at)+1200000<=start)
  const reviews=await get('actions/runs/'+w.id+'/approvals')
  must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18134900714&&proof.name==='leaves-window-52497084239-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:43819576e148faae33beb825fef1102eddfb6de137689d7092d46d345deaf3e6')
  const oldHead='b83f8cb7eb77df3eaf1f5d4072812fa8a2c808b2',link=await get('commits/'+prior)
  const expected=new Map([[".github/maintenance/clean-cutover/window.mjs","dc09ab8919c910fcee260e428ec5036c689c6d76"]])
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===expected.size&&
   new Set(link.files.map(x=>x.filename)).size===expected.size&&link.files.every(x=>x.status==='modified'&&expected.has(x.filename)&&x.sha===expected.get(x.filename)))
  await checkWindow11(oldHead)
 }
 const checkWindow11=async prior=>{
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const w=latest.workflow_runs?.[0]
  must(r.workflow_id===472244456&&latest.total_count===1&&latest.workflow_runs.length===1&&w?.id===52489832167&&
    w.status==='completed'&&w.conclusion==='success'&&w.run_attempt===1&&w.head_sha===prior&&w.path===workflow&&
    w.event==='workflow_dispatch'&&w.head_branch==='main'&&w.workflow_id===r.workflow_id&&w.repository?.id===1439891608&&
    w.head_repository?.id===1439891608&&isOwner(w.actor)&&isOwner(w.triggering_actor)&&w.created_at==='2026-12-29T09:19:31Z'&&
    w.display_title==='Window only | '+prior+' | attempt 1'&&Date.parse(w.created_at)+1200000<=start)
  const reviews=await get('actions/runs/'+w.id+'/approvals')
  must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18130304254&&proof.name==='leaves-window-52489832167-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:324013223dc484af2ca8b436ebd6358e216d22e1d6d3b7c6b11aa3d31755b5a8')
  const oldHead='db5ca53db4625e3e388eeb87ea5d962413176573',link=await get('commits/'+prior)
  const expected=new Map([[".github/maintenance/clean-cutover/window.mjs","abc2fcddfd173bae7f27f1563060263808e3f3d7"],[".github/maintenance/clean-cutover/publish.mjs","2ad626367d99f0f960e9b08ef8857aae23b123b7"]])
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===expected.size&&
   new Set(link.files.map(x=>x.filename)).size===expected.size&&link.files.every(x=>x.status==='modified'&&expected.has(x.filename)&&x.sha===expected.get(x.filename)))
  await checkPrevious47(oldHead)
 }
 const checkPrevious47=async prior=>{
  // Previous maintenance was not a release. Check the exact pair and their receipts.
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const closed=latest.workflow_runs
  must(r.workflow_id===472244456&&latest.total_count===2&&closed.length===2&&closed.every(x=>
   x.status==='completed'&&x.run_attempt===1&&x.head_sha===prior&&x.head_branch==='main'&&x.event==='workflow_dispatch'&&
   x.repository?.id===1439891608&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&isOwner(x.triggering_actor)))
  const w=closed.find(x=>x.path===workflow),a=closed.find(x=>x.path==='.github/workflows/leaves-sandbox-app-check.yml')
  must(w?.id===52485612337&&w.workflow_id===r.workflow_id&&w.conclusion==='success'&&w.created_at==='2026-12-29T08:53:01Z'&&
   Date.parse(w.created_at)+1200000<=start&&a?.id===52486359213&&a.workflow_id===464896450&&a.conclusion==='failure'&&
   a.created_at==='2026-12-29T08:57:56Z'&&a.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100016-3e1cd2b1-7c67268cb33466ec90f9c5753f87ab2d66f537e63f4e166eb1916a878c6e9ec9')
  for(const x of [a,w]){
   const reviews=await get('actions/runs/'+x.id+'/approvals')
   must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  }
  const outputA=await get('actions/runs/'+a.id+'/artifacts')
  must(outputA.total_count===0&&outputA.artifacts?.length===0)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18129912256&&proof.name==='leaves-window-52485612337-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:2e81d8c3d48106a0f7228e2c85b286a7e8b7d2a0b43adedf23d3d031a5ea2fc6')
  const oldHead='9f9bcb665c35b071a6b9c488da80df1e1a211b33',link=await get('commits/'+prior)
  const expected=new Map([[".github/maintenance/clean-cutover/window.mjs","2c80ad5785fd150178954fe74274ed192e130d5b"]])
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===expected.size&&
   new Set(link.files.map(x=>x.filename)).size===expected.size&&link.files.every(x=>x.status==='modified'&&expected.has(x.filename)&&x.sha===expected.get(x.filename)))
  await checkPrevious46(oldHead)
 }
 const checkPrevious46=async prior=>{
  // Previous maintenance was not a release. Check the exact pair and their receipts.
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const closed=latest.workflow_runs
  must(r.workflow_id===472244456&&latest.total_count===2&&closed.length===2&&closed.every(x=>
   x.status==='completed'&&x.run_attempt===1&&x.head_sha===prior&&x.head_branch==='main'&&x.event==='workflow_dispatch'&&
   x.repository?.id===1439891608&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&isOwner(x.triggering_actor)))
  const w=closed.find(x=>x.path===workflow),a=closed.find(x=>x.path==='.github/workflows/leaves-sandbox-app-check.yml')
  must(w?.id===52481933958&&w.workflow_id===r.workflow_id&&w.conclusion==='success'&&w.created_at==='2026-12-29T08:29:11Z'&&
   Date.parse(w.created_at)+1200000<=start&&a?.id===52482316194&&a.workflow_id===464896450&&a.conclusion==='failure'&&
   a.created_at==='2026-12-29T08:31:35Z'&&a.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100016-3e1cd2b1-a169d766aed9259c0b702be342fcf91a71d10b51d0056e913baf772a7315c984')
  for(const x of [a,w]){
   const reviews=await get('actions/runs/'+x.id+'/approvals')
   must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  }
  const outputA=await get('actions/runs/'+a.id+'/artifacts')
  must(outputA.total_count===0&&outputA.artifacts?.length===0)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18126764094&&proof.name==='leaves-window-52481933958-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:4b88dff754c05c3bcf4151e773cc6820db4181b299e9fe43d44a00ab6cb63b9b')
  const oldHead='5adbbf26bc0f8b4af69b0b87b755d220faec253c',link=await get('commits/'+prior)
  const expected=new Map([[".github/workflows/leaves-sandbox-app-check.yml","f394fb9ce290208eae03a2a904dcd87e99ef654a"],[".github/maintenance/clean-cutover/publish.mjs","86bc7250daca495cdfb534e039f9495ca3a8b88c"],[".github/maintenance/clean-cutover/window.mjs","475aeb9f7450789e555ed21cae0dd17dbc438590"]])
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===expected.size&&
   new Set(link.files.map(x=>x.filename)).size===expected.size&&link.files.every(x=>x.status==='modified'&&expected.has(x.filename)&&x.sha===expected.get(x.filename)))
  await checkPrevious45(oldHead)
 }
 const checkPrevious45=async prior=>{
  // The former window and the failed preparation are history, never a grant.
  const latest=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const closed=latest.workflow_runs
  must(r.workflow_id===472244456&&latest.total_count===2&&closed.length===2&&closed.every(x=>
   x.status==='completed'&&x.run_attempt===1&&x.head_sha===prior&&x.head_branch==='main'&&x.event==='workflow_dispatch'&&
   x.repository?.id===1439891608&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&isOwner(x.triggering_actor)))
  const w=closed.find(x=>x.path===workflow),a=closed.find(x=>x.path==='.github/workflows/leaves-sandbox-app-check.yml')
  must(w?.id===52476650764&&w.workflow_id===r.workflow_id&&w.conclusion==='success'&&w.created_at==='2026-12-29T07:53:46Z'&&
   Date.parse(w.created_at)+1200000<=start&&a?.id===52477381332&&a.workflow_id===464896450&&a.conclusion==='failure'&&
   a.created_at==='2026-12-29T07:59:03Z'&&a.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100016-3e1cd2b1-5f4d8e1cfb1cf488b111d34eed666269da272868886cf4cbf81b75c9492045fb')
  // Same API, via the existing authenticated read client. Never approve from an old review.
  for(const x of [a,w]){
   const reviews=await get('actions/runs/'+x.id+'/approvals')
   must(Array.isArray(reviews)&&reviews.length===1&&reviews[0].state==='approved'&&isOwner(reviews[0].user)&&
    reviews[0].environments?.length===1&&reviews[0].environments[0].id===31826241560&&reviews[0].environments[0].name===environment)
  }
  const outputA=await get('actions/runs/'+a.id+'/artifacts')
  must(outputA.total_count===0&&outputA.artifacts?.length===0)
  const outputW=await get('actions/runs/'+w.id+'/artifacts'),proof=outputW.artifacts?.[0]
  must(outputW.total_count===1&&outputW.artifacts.length===1&&proof.id===18126415686&&proof.name==='leaves-window-52476650764-1'&&
   proof.workflow_run?.id===w.id&&proof.workflow_run?.head_sha===prior&&proof.digest==='sha256:3908a9b353dfbb79fa0977d51d9988862697effe45968fbf8d507c5eb592c568')
  const oldHead='4acccefb645dacb49e853b104b57b56f917fefda',link=await get('commits/'+prior)
  must(link.sha===prior&&link.parents?.length===1&&link.parents[0].sha===oldHead&&link.files?.length===1&&
   link.files[0].status==='modified'&&link.files[0].filename===script&&link.files[0].sha==='fd81a98ed5c90b1e850af14c4948388ce917348a')
  await checkHistory(oldHead)
 }
 const checkHistory=async prior=>{
  // A failed window never authorizes a release. This successor must be a fresh, separately reviewed job.
  const halted=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+prior+'&per_page=3')
  const last=halted.workflow_runs?.[0]
  must(halted.total_count===1&&halted.workflow_runs.length===1&&last?.id===52473390818&&last.workflow_id===r.workflow_id&&
   last.head_sha===prior&&last.head_branch==='main'&&last.path===workflow&&last.event==='workflow_dispatch'&&last.run_attempt===1&&
   last.repository?.id===1439891608&&last.head_repository?.id===1439891608&&isOwner(last.actor)&&isOwner(last.triggering_actor)&&
   last.status==='completed'&&last.conclusion==='failure'&&last.created_at==='2026-12-29T07:30:48Z'&&
   Date.parse(last.created_at)+1200000<=start)
  const review=await get('actions/runs/'+last.id+'/approvals')
  must(review.length===1&&review[0].state==='approved'&&isOwner(review[0].user)&&review[0].environments?.length===1&&
   review[0].environments[0].id===31826241560&&review[0].environments[0].name===environment)
  const output=await get('actions/runs/'+last.id+'/artifacts')
  const receipt=output.artifacts?.[0]
  must(output.total_count===1&&output.artifacts.length===1&&receipt.id===18124302282&&
   receipt.name==='leaves-window-52473390818-1'&&receipt.workflow_run?.id===last.id&&receipt.workflow_run?.head_sha===prior&&
   receipt.digest==='sha256:2dd24fcb481d7ed06700e81814858ccb50a97fc60ee061a5630ba0a1146403b8')
  const previousHead='537820cad0c2df8959a6eae6a442ba86bed1864c'
  const before=await get('commits/'+prior)
  must(before.sha===prior&&before.parents?.length===1&&before.parents[0].sha===previousHead&&before.files?.length===1&&
   before.files[0].status==='modified'&&before.files[0].filename===script)
  const listed=await get('actions/runs?branch=main&event=workflow_dispatch&head_sha='+previousHead+'&per_page=3')
  const old=listed.workflow_runs
  must(listed.total_count===2&&old.length===2&&old.every(x=>x.head_sha===previousHead&&x.head_branch==='main'&&x.event==='workflow_dispatch'&&x.run_attempt===1&&
   x.repository?.id===1439891608&&x.head_repository?.id===1439891608&&isOwner(x.actor)&&x.status==='completed'))
  const prev=old.find(x=>x.path===workflow),stage=old.find(x=>x.path==='.github/workflows/leaves-sandbox-app-check.yml')
  must(prev?.id===52469206119&&prev.conclusion==='success'&&prev.workflow_id===r.workflow_id&&Date.parse(prev.created_at)+1200000<=start&&
   stage?.id===52469433651&&stage.workflow_id===464896450&&stage.conclusion==='failure'&&stage.display_title==='Sandbox | stage-sandbox-maintenance | 81-100015-100016-3e1cd2b1-bed134eb72beb927e40eb31e44ac8f797a8d96f552b786045502883f92ede4e0')
  const priorReviews=await get('actions/runs/'+stage.id+'/approvals')
  must(Array.isArray(priorReviews)&&priorReviews.length===1&&priorReviews[0].state==='approved'&&isOwner(priorReviews[0].user)&&
   priorReviews[0].environments?.length===1&&priorReviews[0].environments[0].id===31826241560&&priorReviews[0].environments[0].name===environment)
  const previousOutput=await get('actions/runs/'+stage.id+'/artifacts')
  must(previousOutput.total_count===0&&previousOutput.artifacts?.length===0)
 }
 const stable=async()=>{
  fresh()
  await checkPrevious()
  fresh()
  const [m,g,list]=await Promise.all([get('git/ref/heads/main'),get('git/ref/heads/leaves-sandbox-guard-v1'),
   get('actions/workflows/'+r.workflow_id+'/runs?event=workflow_dispatch&head_sha='+head+'&per_page=2')])
  must(m.object?.sha===head&&g.object?.sha===guard&&list.total_count===1&&list.workflow_runs.length===1&&id(list.workflow_runs[0].id)===run&&list.workflow_runs[0].run_attempt===1)
  fresh()
 }
 await stable()
 const files=material(start),rows=audit(files,start)
 const digest=sha(JSON.stringify([repo,environment,head,run,1,start,end,rows]))
 if(mode==='review'){for(const [k,h] of rows)log(k+' '+h);return {digest,end}}
 must(e.WINDOW_DIGEST===digest)
 const approvals=await get(path+'/approvals')
 const a=approvals[0]
 must(approvals.length===1&&isOwner(a.user)&&a.state==='approved'&&a.environments.length===1&&a.environments[0].id===31826241560&&a.environments[0].name===environment)
 const name='leaves-window-'+run+'-1'
 const existing=await get(path+'/artifacts')
 must(existing.total_count===0&&existing.artifacts.length===0)
 await stable()
 audit(files,start)
 const found=await deliver(name,files,start)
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
   let seq=0
   for(const [k,h] of rows){
    log('window public file '+(++seq))
    const response=await send(origin+k+'?window='+run,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(9000)})
    log('window public HTTP '+response.status)
    must(response.status===200&&sha(Buffer.from(await response.arrayBuffer()))===h)
   }
   log('window five hashes matched, checking original run')
   await stable()
   return {digest,end,artifact:found.id,deployment:dep}
  }
  must(!['failed','cancelled','canceled','deployment_failed','deployment_content_failed','deployment_cancelled','deployment_lost','deployment_error','deployment_failed_to_start'].includes(status.status))
  await pause(5000)
 }
 throw Error('READ_ORIGINAL')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const mode=process.argv[2]
  if(mode!=='review')throw Error('ACTION_ONLY')
  {
   const x=await run(mode,process.env)
   if(mode==='review')appendFileSync(process.env.GITHUB_OUTPUT,'digest='+x.digest+'\n')
   console.log('window manifest '+x.digest+' until '+new Date(x.end).toISOString())
  }
 }catch{console.log('HOLD_CHECK_ORIGINAL_NO_RERUN');process.exitCode=1}
}
