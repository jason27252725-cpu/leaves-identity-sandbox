import {api,origin,repo,environment,must,getJson,verifyArchive,issue,gitId} from './delivery.mjs'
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
 const checkedFiles=new Map([[script,gitId('blob',readFileSync(new URL(import.meta.url)))]])
 const get=p=>getJson(api+p,e,send),path='actions/runs/'+run
 const [r,c]=await Promise.all([get(path),get('commits/'+head)])
 must(id(r.id)===run&&r.run_attempt===1&&r.head_sha===head&&r.path===workflow&&r.head_branch==='main'&&
  r.repository?.id===1439891608&&r.head_repository?.id===1439891608&&r.event==='workflow_dispatch'&&r.status==='in_progress'&&
  r.workflow_id===472244456&&Number(run)>52582503679&&isOwner(r.actor)&&isOwner(r.triggering_actor)&&c.sha===head&&c.parents.length===1&&c.parents[0].sha==='b931eebca1fefd2cc946cd15dcce434773c97a88'&&
  c.files.length===checkedFiles.size&&new Set(c.files.map(x=>x.filename)).size===checkedFiles.size&&
  c.files.every(x=>x.status==='modified'&&checkedFiles.has(x.filename)&&x.sha===checkedFiles.get(x.filename)))
 const start=Date.parse(r.created_at),end=start+1200000
 const fresh=()=>{const t=now();must(t>=start&&t<end)}
 // Single-use handoff. Nothing from the previous dispatch authorizes this one.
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
