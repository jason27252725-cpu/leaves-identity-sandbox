import {withReleaseJob} from './sync.mjs';
import {roots, publicRecord, checkRoot, verifiedSandboxRecord} from './release-entry.mjs';
import {el,button,errorText} from '../shared/dom.mjs';
import {createIdentityClient} from '../identity/identity-client.mjs';
import {legacyLayout} from './admin-heritage.mjs';
import {inspectWebsiteHtml} from './website-bundle.mjs';
import {releaseAuthorizationDeadline, releaseAuthorizationExpired, releaseAuthorizationMessage} from './release-auth.mjs';

const companion = 'src/modules/runtime/promotion-package.json';
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
function base64(bytes) {
 let text='';
 for(let i=0;i<bytes.length;i+=32768) text+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return btoa(text);
}
async function prepareSandbox(bundles) {
 const sandbox=bundles.sandbox, stable=bundles.stable;
 if(stable.manifest.releaseId!==sandbox.manifest.releaseId) throw Error('兩個環境的更新版本不一致');
 const raw=new TextEncoder().encode(JSON.stringify(stable));
 const hash=await digest(raw);
 const existing=sandbox.files.find(f=>f.path===companion);
 if(existing) {
  const packed=JSON.parse(atob(existing.base64));
  if(await digest(await unpack(packed))!==hash) throw Error('沙盒所附的正式版本與更新檔不符');
  return sandbox;
 }
 const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
 const bytes=new TextEncoder().encode(JSON.stringify({gzip:base64(compressed)}));
 return {manifest:{...sandbox.manifest,files:[...sandbox.manifest.files,{path:companion,bytes:bytes.length,sha256:await digest(bytes)}]},files:[...sandbox.files,{path:companion,base64:base64(bytes)}]};
}
async function unpack(packed) {
 const stream=new Blob([Uint8Array.from(atob(packed.gzip),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.getReader(), parts=[];let length=0;
 for(;;){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>24*1048576){await reader.cancel();throw Error('正式版本超出上限');}parts.push(value);}
 return new Response(new Blob(parts)).arrayBuffer();
}

// Per-file authorization is checked by the sandbox Publisher, never trusted from HTML.
const managed=id=>/^v29\.53\.05-(?:updater|auto)\.[1-9][0-9]{5}$/.test(id||'');
const intakeBase=new URL(import.meta.url).pathname.match(/\/site-releases\/sandbox\/([^/]+)\//)?.[1];
const intakePath='candidates/core/index.html', intakeEncode=s=>new TextEncoder().encode(s);
const intakeDecode=x=>new TextDecoder('utf-8',{fatal:true}).decode(x);
const intakeBytes=x=>Uint8Array.from(atob(x),c=>c.charCodeAt(0));
const intakeHash=m=>digest(intakeEncode(JSON.stringify(m,null,2)+'\n'));
const intakeFail=msg=>{throw Error('單檔核對未通過，'+msg)};
async function intakeCurrent(expected) {
 const r=await verifiedSandboxRecord();
 if(r.releaseId!==intakeBase||r.manifestHash!==expected||r.entry!=='site-releases/sandbox/'+intakeBase+'/'+intakePath)
  intakeFail('目前版本與指定基準不同。');
 // verifiedSandboxRecord already checked this exact record.
}
async function intakeRead(file,tick,guard) {
 const dir=roots.sandbox+'site-releases/sandbox/'+intakeBase+'/';
 if(import.meta.url.split('?')[0]!==dir+'src/modules/runtime/sandbox-html.mjs')intakeFail('請從指定的沙盒收件版開啟。');
 if(file.size>2*1024*1024)intakeFail('檔案大小不符。');
 const raw=intakeDecode(await file.arrayBuffer());
 const tag='<script type="application/json" id="leaves-one-file">';
 const prefix='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>LEAVES 沙盒單檔</title><p>僅供專用沙盒更新中心核對。</p>'+tag;
 const suffix='</script></html>\n';
 if(!raw.startsWith(prefix)||!raw.endsWith(suffix))intakeFail('請選擇新版單檔 HTML。');
 const outer=JSON.parse(raw.slice(prefix.length,-suffix.length)),a=outer.update,d=outer.permit?.spec;
 const intakeTarget=a?.to;
 if(!managed(intakeBase)||!managed(intakeTarget)||intakeTarget<=intakeBase||raw!==prefix+JSON.stringify(outer)+suffix||
 !d||d.ids[1]!==intakeBase||d.ids[2]!==intakeTarget||d.hashes[1]!==outer.baseManifest||d.hashes[2]!==outer.targetManifest||
 a.from!==intakeBase||a.path!==intakePath||a.environment!=='sandbox'||d.updateHash!==await digest(intakeEncode(JSON.stringify(a)))||
 d.payload!==await digest(intakeEncode(a.content))||d.size!==a.content.length||d.header!==a.head||d.trailer!==a.tail||
 !/^[a-f0-9]{40}$/.test(d.parent)||!Number.isSafeInteger(d.revision))intakeFail('基準或封裝不符。');
 guard();await intakeCurrent(outer.baseManifest);
 const bytes=await publicFile(dir+'site-manifest.json');
 if(await digest(bytes)!==outer.baseManifest)intakeFail('基準清單與網站版本不一致。');
 const m=JSON.parse(intakeDecode(bytes));
 if(m.releaseId!==intakeBase||m.environment!=='sandbox'||m.entry!==intakePath||m.files.length!==178||await intakeHash(m)!==outer.baseManifest)intakeFail('基準清單不符。');
 const masked=structuredClone(m);
 const ui=masked.files.find(f=>f.path==='src/modules/runtime/sandbox-html.mjs');
 if(!ui)intakeFail('找不到收件程式。');
 ui.bytes=0;ui.sha256='';
 if(await intakeHash(masked)!==a.catalog)intakeFail('原始清單有未預期差異。');
 let cursor=0,done=0;const files=new Array(m.files.length);
 const tasks=await Promise.allSettled(Array.from({length:4},async()=>{
  while(cursor<m.files.length){
   const i=cursor++,meta=m.files[i];guard();
   const v=new Uint8Array(await publicFile(dir+meta.path));
   if(v.length!==meta.bytes||await digest(v)!==meta.sha256)intakeFail('基準檔案不符，請重新讀取。');
   files[i]={path:meta.path,base64:base64(v)};tick(++done/m.files.length);
  }
 }));
 for(const r of tasks)if(r.status==='rejected')throw r.reason;
 const replace=async(path,v,expected)=>{
  const i=m.files.findIndex(f=>f.path===path);
  if(i<0||await digest(v)!==expected)intakeFail('重建檔案內容不符。');
  files[i].base64=base64(v);m.files[i].bytes=v.length;m.files[i].sha256=expected;
 };
 const core=new Uint8Array(await unpack({gzip:a.content}));
 await replace(intakePath,core,a.after);
 const old=JSON.parse(intakeDecode(intakeBytes(files.find(f=>f.path===companion).base64)));
 const paired=intakeBytes(old.gzip);
 paired.set(intakeBytes(a.head),0);paired.set(intakeBytes(a.tail),paired.length-8);
 const packed={gzip:base64(paired)};
 await replace(companion,intakeEncode(JSON.stringify(packed)),a.paired);
 const stable=JSON.parse(intakeDecode(await unpack(packed)));
 m.releaseId=intakeTarget;
 if(await intakeHash(m)!==outer.targetManifest)intakeFail('重建清單與核准版本不同。');
 files.push(...a.receipts);
 const rebuilt={schema:1,coreVersion:'v29.0.0',siteVersion:intakeTarget,bundles:{sandbox:{manifest:m,files},stable}};
 const legacy=new File(['<script type="application/json" id="leaves-website-update">',JSON.stringify(rebuilt),'</script>'],'checked.html');
 const checked=await inspectWebsiteHtml(legacy);
 guard();await intakeCurrent(outer.baseManifest);guard();
 return {data:checked,base:outer.baseManifest,compact:a.content,permit:outer.permit};
}

async function publicFile(url) {
 const r=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('候選檔案尚未部署');return r.arrayBuffer();
}
async function promotionPayload(record) {
 const dir=roots.sandbox+'site-releases/sandbox/'+record.releaseId+'/';
 const manifestBytes=await publicFile(dir+'site-manifest.json');
 if(await digest(manifestBytes)!==record.manifestHash)throw Error('沙盒入口與清單不符');
 const manifest=JSON.parse(new TextDecoder().decode(manifestBytes));
 const expected=manifest.files.find(f=>f.path===companion);
 if(!expected) throw Error('此沙盒使用舊發布格式。請先將新版更新檔拖入沙盒。');
 const bytes=await publicFile(dir+companion);
 if(await digest(bytes)!==expected.sha256 || bytes.byteLength!==expected.bytes)throw Error('正式版本完整性檢查失敗');
 const bundle=JSON.parse(new TextDecoder().decode(await unpack(JSON.parse(new TextDecoder().decode(bytes)))));
 if(bundle.manifest.environment!=='stable'||bundle.manifest.releaseId!==record.releaseId)throw Error('正式版本與沙盒不符');
 return bundle;
}

const channelName = {stable:'正式站', sandbox:'沙盒'};
const taipeiTime = stamp => stamp ? new Date(stamp).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}) : '—';

function resultRow(title, detail, status, tone) {
 return el('div',{class:'release-health-row'},
  el('div',{class:'min-w-0'},el('div',{class:'text-[10px] text-neutral-200'},title),
   el('div',{class:'text-[9px] text-neutral-500 mt-1 font-mono break-all'},detail)),
  el('span',{class:'release-health-status '+tone},status));
}
function badge(node, label, tone) {
 node.textContent=label;
 node.className='release-health-status '+tone;
}
function linkFromButton(old, href, text) {
 const link=el('a',{class:old.className,href,target:'_blank',rel:'noopener'},...Array.from(old.childNodes));
 if(text)link.textContent=text;
 old.replaceWith(link);
 return link;
}

export function mountSandboxHtml(root,api,bridge) {
 const layout=legacyLayout(root,bridge);
 if(!layout)throw Error('找不到版本發布窗口，請從網站首頁重新開啟後台。');
 const {get,set}=layout;
 // Selected K01 arrangement; existing nodes and handlers remain the source of truth.
 const creator=get('releaseCreatorPanel'),deployment=get('releaseDeploymentPanel');
 if(creator&&deployment&&creator.parentElement===deployment.parentElement){creator.parentElement.classList.add('li-release-selected');}


 // The release window supplies its own V28 typography, controls and scroll body.
 root.parentElement.classList.remove('li-shell');
 const env=api.person()?.environment, sandbox=env==='sandbox', epoch=api.epoch();
 const running=new URL(import.meta.url).pathname.match(/\/site-releases\/(?:stable|sandbox)\/([^/]+)\//)?.[1];
 const password=get('releaseAdminSecretInput'), picker=get('releaseCandidateFileInput');
 const zone=get('releaseUploadDropZone'), promote=get('releasePromoteBtn'), rollback=get('releaseRollbackBtn');
 const retry=get('releaseUploadCandidateBtn'), validate=get('releaseValidateCandidateBtn'), openSandbox=get('releaseOpenUploadedSandboxBtn');
 const notice=get('releaseBootstrapNotice'), history=get('releaseDeploymentHistory');
 const records={stable:null,sandbox:null};
 let checkedBase=null,inFlight=false,compactCore=null,confirmedHead=null;
 let recheck=null;
 let permit=null,intakeTarget=null,receiptKey=null;
 let disposed=false,busy=false,reading=0,file=null,selected=null,created=null;
 let deadline=0,remote=null,remoteDeadline=0;
 const timers=new Map();
 function check() {
  const person=api.person();
  if(disposed||!root.isConnected||api.epoch()!==epoch||person?.environment!==env||person.role!=='owner'||!api.can('technical.release'))
   throw Error('登入或發布權限已變更，請重新開啟窗口。');
 }
 function buttons() {
  picker.disabled=!sandbox||busy;
  validate.disabled=!sandbox||busy||!file;
  retry.disabled=!sandbox||busy||!selected;
  let pending=false;
  if(checkedBase)try{pending=localStorage.getItem(receiptKey)!==null;}catch{retry.disabled=true;}
  retry.lastChild.textContent=checkedBase?(confirmedHead?'確認接續，切換沙盒':pending?'只查原作業':'建立沙盒候選'):'建立／重試沙盒';
  openSandbox.disabled=!created||busy;
  promote.disabled=managed(records.sandbox?.releaseId)||busy||!sandbox||!records.sandbox?.entry||!records.stable||records.sandbox.releaseId===records.stable.releaseId;
  rollback.disabled=busy||!records.stable?.previousCommit||!records.stable.previousRootSha;
 }
 const authClass='text-[9px] text-neutral-400 mt-2 leading-relaxed';
 const localState=el('p',{class:authClass,role:'status'},'驗證有效 20 分鐘。');
 const stableState=el('p',{class:authClass,role:'status'},'發布與回滾需正式站授權。');
 const stableCode=el('input',{type:'password',class:'release-secret-input mt-2',autocomplete:'off',placeholder:'輸入正式站最高管理員通行碼','aria-label':'正式站最高管理員通行碼'});
 function showAuthorization(node,end) {
  clearTimeout(timers.get(node));
  node.textContent=releaseAuthorizationMessage(end);
  timers.set(node,setTimeout(()=>{node.textContent='20 分鐘驗證已到期，請重新輸入通行碼。';},Math.max(0,end-Date.now())));
 }
 function clearAuthorization(node) {
  clearTimeout(timers.get(node));
  node.textContent='等待身分驗證。';
 }
 async function authenticate() {
  const code=password.value;password.value='';deadline=0;clearAuthorization(localState);
  if(!code){password.focus();throw Error('請輸入'+channelName[env]+'最高管理員通行碼。');}
  recheck=null;
  try {
   if(!sandbox)await api.reauthenticate(code);
   else{
    const account=api.person(),probe=createIdentityClient();
    const {challenge}=await ownCall('owner-challenge');check();
    if(!/^SBX-[a-f0-9]{32}$/.test(challenge?.label))throw Error('沙盒簽署服務尚未就緒。');
    let result;
    try{
     const {person}=await probe.login(code,challenge.label);check();
     if(person?.role!=='owner'||!person.permissions?.['technical.release']||person.environment!=='sandbox'||person.employeeId!==account.employeeId||person.revision!==account.revision)
      throw Error('請使用同一位沙盒最高管理員重新驗證。');
     result=await ownCall('owner-confirm',{challenge});check();
    }finally{await probe.logout();}
    check();
    if(!result?.proof||api.person().revision!==account.revision)throw Error('請重新驗證。');
    recheck=result.proof;
   }
   check();
  }
  catch(e){localState.textContent=errorText(e);throw e;}
  deadline=recheck?Math.min(releaseAuthorizationDeadline(),recheck.until):releaseAuthorizationDeadline();showAuthorization(localState,deadline);
 }
 const requireAuth=()=>{check();if(releaseAuthorizationExpired(deadline))throw Error('請重新驗證'+channelName[env]+'最高管理員身分。');};
 const ownCall=(action,payload={})=>{check();return api.publisher({action,payload},!['verify-public','status'].includes(action));};
 async function stableCaller() {
  if(!sandbox){
   if(releaseAuthorizationExpired(deadline))await authenticate();
   return (action,payload)=>{requireAuth();return ownCall(action,payload);};
  }
  if(!remote?.snapshot()||releaseAuthorizationExpired(remoteDeadline)||stableCode.value){
   const code=stableCode.value;stableCode.value='';
   if(!code){stableCode.focus();throw Error('請輸入正式站最高管理員通行碼。');}
   const previous=remote;remote=null;remoteDeadline=0;clearAuthorization(stableState);
   if(previous)await previous.logout().catch(()=>previous.forget());
   check();const client=createIdentityClient({config:{environment:'stable'}});
   try {
    const session=await client.login(code,'版本發布與沙盒中心');check();
    if(session.person.role!=='owner'||!session.person.permissions?.['technical.release'])throw Error('需要正式站最高管理員權限。');
   } catch(e){await client.logout().catch(()=>client.forget());stableState.textContent=errorText(e);throw e;}
   remote=client;remoteDeadline=releaseAuthorizationDeadline();showAuthorization(stableState,remoteDeadline);
  }
  return (action,payload={})=>{check();if(releaseAuthorizationExpired(remoteDeadline))throw Error('正式站驗證已到期。');return remote.service('publisher',{action,payload},{mutation:!['verify-public','status'].includes(action)});};
 }

 function uploadProgress(n,message) {
  set('releaseUploadProgressText',n+'%');get('releaseUploadProgressBar').style.width=n+'%';
  set('releaseUploadStageText',message);
  const limits=[30,55,75,100];
  ['Validate','Commit','Pages','Manifest'].forEach((key,i)=>{
   const stage=get('releaseUploadStage'+key);
   stage.classList.toggle('done',n>=limits[i]);
   stage.classList.toggle('active',n<limits[i]&&n>=(limits[i-1]||0));
  });
 }
 let stageRow=null;
 function deployProgress(n,message) {
  set('releaseDeploymentProgressText',n+'%');get('releaseDeploymentProgressBar').style.width=n+'%';
  set('releaseDeploymentStepText',message);
  const checks=get('releaseDeploymentChecks');
  if(n===0){checks.replaceChildren();stageRow=null;}
  if(stageRow)badge(stageRow.lastElementChild,'完成','pass');
  stageRow=resultRow(message,taipeiTime(Date.now()),n===100?'完成':'進行中',n===100?'pass':'wait');
  checks.append(stageRow);
  badge(get('releaseDeploymentStatusBadge'),n===100?'已完成':'進行中',n===100?'pass':'wait');
 }
 async function run(task,onError) {
  if(busy)return;
  busy=true;root.dataset.releaseWorking='true';buttons();
  try {check();await task();}
  catch(e){if(!disposed)onError(errorText(e));}
  finally {busy=false;delete root.dataset.releaseWorking;if(!disposed)buttons();}
 }
 const uploadError=msg=>set('releaseUploadStageText',checkedBase?msg:msg==='候選檔案尚未部署'?'GitHub 已接收候選檔案，Pages 尚未提供公開清單。請查看沙盒 GitHub Actions 部署結果，完成後按「建立／重試沙盒」。':msg);
 const deployError=msg=>{
  set('releaseDeploymentStepText',msg);badge(get('releaseDeploymentStatusBadge'),'待核對','fail');
  if(stageRow)badge(stageRow.lastElementChild,'中止','fail');
  get('releaseDeploymentChecks').append(resultRow('操作未完成',msg,'待核對','fail'));
 };
 async function until(task) {
  for(let i=0;;i++){
   check();
   try{return await task();}catch(e){
    if(i>=44||!['候選檔案尚未部署','入口正等待部署','PAGES_DEPLOYMENT_PENDING','公開入口尚未就緒'].includes(e.code||e.message))throw e;
    await new Promise(resolve=>setTimeout(resolve,4000));
   }
  }
 }
 async function confirmReceipt(ack){
  const raw=localStorage.getItem(receiptKey), item=JSON.parse(raw)
  const spec=permit.spec, target=await intakeHash(selected.manifest)
  const track=await ownCall('status',{track:spec})
  check();requireAuth()
  if(track.phase!=='CHECK_PUBLIC'||!track.job||!track.githubRun||
     track.job!==ack.job||track.githubRun!==ack.githubRun||ack.publicVerified!==true||
     ack.releaseId!==intakeTarget||ack.manifestHash!==target||ack.revision!==spec.revision+1||
     !/^[a-f0-9]{40}$/.test(ack.commitSha)||item?.phase!=='commit'||
     item.parent!==spec.parent||item.base!==checkedBase||item.target!==target||item.revision!==spec.revision||
     !/^[a-f0-9]{40}$/.test(item.stagedHead)||item.stagedHead===ack.commitSha)
   throw Error('原作業未確認，請勿重送。')
  const current=await verifiedSandboxRecord()
  const q=await ownCall('status')
  check();requireAuth()
  const same=r=>r?.releaseId===intakeTarget&&r.manifestHash===target&&r.entry===current.entry
  if(!same(current)||current.previousCommit!==item.stagedHead||!ack.operationId||current.operationId!==ack.operationId||
     q.environment!=='sandbox'||q.routeMismatch!==false||q.pending!==false||q.head!==ack.commitSha||
     !same(q.route)||!same(q.published)||q.route.revision!==ack.revision||localStorage.getItem(receiptKey)!==raw)
   throw Error('切換確認中，請只查原作業。')
 }
 async function verifyPublic(call,id,isDelta=false) {
  await until(async()=>{
   const r=await call('verify-public');
   if(isDelta){
    await confirmReceipt(r)
    const current=await publicRecord('sandbox');await checkRoot('sandbox',current)
    if(current.releaseId!==id||current.manifestHash!==r.manifestHash||current.manifestHash!==await intakeHash(selected.manifest))throw Error('入口正等待部署')
   }
   if(r.publicVerified!==true||r.releaseId!==id)throw Error('公開入口與預期版本不符，請重新讀取版本。');
  });
 }
 async function publish(environment,call,bundle,progress,beforeCommit,expectedFrom,proof) {
  const id=bundle.manifest.releaseId;
  const state=await call('status');check();
   let expectedHead,stagedHead=proof?.commit;
   if(environment==='sandbox'&&id===intakeTarget){
    await intakeCurrent(checkedBase);check();
    if(!checkedBase||state.routeMismatch||state.route?.revision!==permit.spec.revision||(!proof&&state.head!==permit.spec.parent)||state.environment!=='sandbox'||state.published?.releaseId!==intakeBase||state.published.manifestHash!==checkedBase||state.route?.releaseId!==intakeBase||state.route.manifestHash!==checkedBase||!/^[a-f0-9]{40}$/.test(state.head))intakeFail('路由、Git 或基準有異動。');
    if(state.intakeContract?.format!=='leaves-sandbox-core-2'||state.intakeContract.base!==checkedBase)intakeFail('尚未載入相符的沙盒收件服務，沒有送出。');
    if(proof){
     if(state.head!==proof.commit||state.route.revision!==proof.revision||!state.history?.some(row=>row.release_id===id))throw Error('原提交已變動，停止。');
    }else if(state.history?.some(row=>row.release_id===id))throw Error('候選已存在，請查回原作業，勿重送。');
    if(!/^[a-f0-9]{40}$/.test(state.head)||!Number.isSafeInteger(state.route.revision))throw Error('缺少版本回執。');
    expectedHead=state.head;
   }
  const from=state.published?.releaseId||'原網站入口';
  const proposed=await digest(new TextEncoder().encode(JSON.stringify(bundle.manifest,null,2)+'\n'));
  if(expectedHead&&state.intakeContract.target!==proposed)intakeFail('目標清單未核准，沒有送出。');const candidateUrl=roots[environment]+'site-releases/'+environment+'/'+id+'/site-manifest.json';
  const verifyManifest=async()=>{const bytes=await publicFile(candidateUrl+'?check='+Date.now());check();
   if(await digest(bytes)!==proposed)throw Error('候選版本編號相同，公開檔案內容與本次更新不同。');};
  if(state.published?.releaseId===id){
   if(state.published.manifestHash!==proposed)throw Error('同一版本編號已登錄不同內容，請使用新的版本編號。');
  }else{
   if(expectedFrom&&from!==expectedFrom)throw Error('網站版本已變更，請重新讀取後再操作。');
   await progress(40,'正在提交'+channelName[environment]+'候選版本');
   if(state.history?.some(row=>row.release_id===id)){
    await progress(40,'找到已提交的候選版本，正在核對內容');
   }else try{const staged=await call('stage',expectedHead?{format:'leaves-sandbox-core-2',content:compactCore,expectedHead,revision:state.route.revision,base:checkedBase,target:proposed}:bundle);check();
    if(expectedHead&&(!/^[a-f0-9]{40}$/.test(staged.commitSha)||staged.manifestHash!==proposed||staged.productionEntryChanged!==false))throw Error('收件待核對，請勿重送。');if(expectedHead)stagedHead=staged.commitSha;if(staged.releaseId!==id)throw Error('候選版本與更新檔不符。');
   }catch(error){if(expectedHead)throw Error('收件待核對，請勿重送。');if(!error.verificationRequired)throw error;
    await progress(40,'提交回執未收到，正在核對公開候選檔案');}
   await progress(55,expectedHead?'GitHub 已收，網站準備中':'等待候選版本部署至 GitHub Pages');
   await until(verifyManifest);
   if(expectedHead&&!proof){
    const ack=await call('status',{intakeProof:{parent:expectedHead,base:checkedBase,target:proposed,revision:state.route.revision}});
    check();requireAuth();
    if(ack.routeMismatch||ack.head!==stagedHead||ack.intakeProof?.commit!==stagedHead||
       ack.intakeProof?.target!==proposed||ack.intakeProof?.parent!==expectedHead||
       ack.route?.revision!==state.route.revision||ack.route.manifestHash!==checkedBase)throw Error('收件待核對。');
    confirmedHead=stagedHead;
    await progress(55,'候選 '+id+' 已公開，尚未切換。請確認由 '+intakeBase+' 切換至 '+id+'。');
    return false;
   }
   await progress(75,'正在核對版本檔案與網站入口');

   const plan=await call('plan',expectedHead?{releaseId:id,expectedHead:stagedHead,revision:state.route.revision}:{releaseId:id});check();
   if(plan.preview?.to!==id||!plan.ticket||plan.preview.from!==from)throw Error('發布計畫已變更，請重新核對版本。');
   if(beforeCommit)await beforeCommit();
   try{const committed=await call('commit',{ticket:plan.ticket,confirm:'CONFIRM_WEBSITE_PUBLISH'});check();
    if(committed.releaseId!==id)throw Error('提交結果與預期版本不符，請重新讀取。');
   }catch(error){if(!error.verificationRequired)throw error;
    const latest=await call('status');check();
    if((expectedHead&&(latest.routeMismatch||latest.route?.releaseId!==id||latest.route?.manifestHash!==proposed))||latest.published?.releaseId!==id||latest.published.manifestHash!==proposed)throw error;
   }
  }
  await progress(90,'等待並核對'+channelName[environment]+'公開入口');
  await verifyPublic(call,id,environment==='sandbox'&&!!checkedBase);check();await progress(100,channelName[environment]+'入口已核對完成');
 }
 async function buildSandbox() {
  if(!sandbox||!selected)throw Error('請先在沙盒選擇完整 HTML。');
  if(releaseAuthorizationExpired(deadline)&&password.value)await authenticate();
  if(releaseAuthorizationExpired(deadline)){uploadProgress(30,'檔案已核對，請驗證沙盒最高管理員身分。');password.focus();return;}
  if(checkedBase&&receiptKey&&localStorage.getItem(receiptKey)!==null){
   const rawSaved=localStorage.getItem(receiptKey)
   const item=JSON.parse(rawSaved)
   if(item.parent!==permit.spec.parent||item.base!==checkedBase||item.target!==await intakeHash(selected.manifest)||item.revision!==permit.spec.revision)throw Error('本機作業與所選檔案不符，已保留原紀錄。')
   const state=await ownCall('status',{track:permit.spec})
   check();requireAuth()
   if(['REJECTED','DENIED'].includes(state.phase)){uploadProgress(30,'原作業已拒絕，未確認發布。');return}
   if(state.phase==='STOPPED_NO_RECEIPT'){uploadProgress(30,'原工作已終止，伺服器未查到收件。保留原單，不自動重送。');return}
   if(!['STAGED','CHECK_PUBLIC'].includes(state.phase)){uploadProgress(30,state.count>0?'已收件，等待原作業核對，請勿重送。':'送出結果待查，請勿重送。');return}
   if(state.phase==='CHECK_PUBLIC'){
    if(item.phase!=='commit'||!/^[a-f0-9]{40}$/.test(item.stagedHead))throw Error('切換紀錄不完整。')
    const verifyHead=async()=>{
     const q=await ownCall('status');check();requireAuth()
     if(q.environment!=='sandbox'||q.routeMismatch||q.route?.releaseId!==intakeTarget||q.route.revision!==item.revision+1||
        q.route.manifestHash!==item.target||q.published?.releaseId!==intakeTarget||q.published.manifestHash!==item.target||
        !/^[a-f0-9]{40}$/.test(q.head)||q.head===item.stagedHead||localStorage.getItem(receiptKey)!==rawSaved)throw Error('切換結果仍待核對。')
     return q.head
    }
    const head=await verifyHead()
    const ack=await ownCall('verify-public')
    await confirmReceipt(ack)
    const current=await publicRecord('sandbox')
    await checkRoot('sandbox',current);check();requireAuth()
    if(current.previousCommit!==item.stagedHead||ack.commitSha!==head||await verifyHead()!==head||ack.publicVerified!==true||ack.job!==state.job||ack.githubRun!==state.githubRun||ack.releaseId!==intakeTarget||current.releaseId!==intakeTarget||current.manifestHash!==item.target||ack.manifestHash!==item.target)throw Error('切換結果仍待核對。')
    localStorage.setItem(receiptKey,JSON.stringify({...item,phase:'verified'}))
    uploadProgress(100,'已核對原作業與公開入口。');await refresh();return
   }
  }
  let effective=permit;
  if(checkedBase&&permit?.mode==='owner-v1'){
   requireAuth();
   if(!recheck)throw Error('請先重新驗證最高管理員身分。');
   const answer=await ownCall('owner-sign',{spec:permit.spec,proof:recheck});
   check();requireAuth();
   if(!answer.permit||answer.permit.mode!=='owner-v1'||JSON.stringify(answer.permit.spec)!==JSON.stringify(permit.spec))
    throw Error('後台簽署與所選版本不符，未送出。');
   effective=answer.permit;
  }
  const call=(action,payload)=>{requireAuth();return ownCall(action,checkedBase?{...payload,permit:effective}:payload);};
  if(checkedBase){
    if(!navigator.locks?.request)throw Error('無法確認分頁互斥，未送出。');
    try{
     const finished=await navigator.locks.request(receiptKey,{ifAvailable:true},async lock=>{
      if(!lock)throw Error('另一分頁處理中。');
      let saved=localStorage.getItem(receiptKey);
      const target=await intakeHash(selected.manifest);
      const save=(record)=>{
       const raw=JSON.stringify(record);
       localStorage.setItem(receiptKey,raw);
       if(localStorage.getItem(receiptKey)!==raw)throw Error('無法保存狀態。');
      };
      let original,proof;
      if(saved===null){
       const state=await call('status');
       if(state.crossDevice?.available!==true)throw Error('另一台裝置已送件或結果待核對，請稍後只查原作業。');
       if(state.intakeContract?.target!==target||state.intakeContract.base!==checkedBase||state.routeMismatch||
          state.route?.revision!==permit.spec.revision||state.route.releaseId!==intakeBase)throw Error('核准、服務或基準不符。');
       if(state.head!==permit.spec.parent){
        if(!state.history?.some(x=>x.release_id===intakeTarget))throw Error('基準已更動，需重新核准。');
        save({phase:'stage',parent:permit.spec.parent,base:checkedBase,target,revision:permit.spec.revision});
        saved=localStorage.getItem(receiptKey);
       }
      }
      if(saved!==null){

       original=JSON.parse(saved);
       if(original.phase==='commit'){
        if(original.parent!==permit.spec.parent||original.base!==checkedBase||original.target!==target||
           original.revision!==permit.spec.revision||!/^[a-f0-9]{40}$/.test(original.stagedHead))throw Error('切換紀錄不完整。');
        check();requireAuth();
        const verifyState=async()=>{
         const q=await ownCall('status');check();requireAuth();
         if(q.environment!=='sandbox'||q.routeMismatch||q.published?.releaseId!==intakeTarget||
            q.published.manifestHash!==target||q.route?.releaseId!==intakeTarget||q.route.manifestHash!==target||
            q.route.revision!==original.revision+1||!/^[a-f0-9]{40}$/.test(q.head)||q.head===original.stagedHead||
            localStorage.getItem(receiptKey)!==saved)throw Error('切換結果仍待核對。');
         return q.head;
        };
        const head=await verifyState(),published=await publicRecord('sandbox');
        if(published.releaseId!==intakeTarget||published.manifestHash!==target||published.previousCommit!==original.stagedHead)
         throw Error('公開入口尚未與原作業吻合。');
        await checkRoot('sandbox',published);
        const ack=await ownCall('verify-public');
        await confirmReceipt(ack)
        if(!ack.publicVerified||ack.releaseId!==intakeTarget||ack.commitSha!==head||await verifyState()!==head)
         throw Error('原切換尚未證實。');
        save({...original,phase:'verified'});
        uploadProgress(100,'已查證原切換，未重新提交。');return true;
       }
       if(original.parent!==permit.spec.parent||original.revision!==permit.spec.revision||original.phase!=='stage'||original.target!==target||original.base!==checkedBase||
          !/^[a-f0-9]{40}$/.test(original.parent)||!Number.isSafeInteger(original.revision))
        throw Error('此作業不可重送，請查核網站與路由。');
       const read=async()=>{
        check();requireAuth();await intakeCurrent(checkedBase);
        const q=await call('status',{intakeProof:original});
        check();requireAuth();
        const v=q.intakeProof;
        if(q.environment!=='sandbox'||q.routeMismatch||q.head!==v?.commit||!/^[a-f0-9]{40}$/.test(q.head)||
          q.route?.revision!==original.revision||q.route?.releaseId!==intakeBase||q.published?.releaseId!==intakeBase||
          q.route.manifestHash!==checkedBase||q.published.manifestHash!==checkedBase||
          v.parent!==original.parent||v.revision!==original.revision||v.base!==checkedBase||v.target!==target||
          v.releaseId!==intakeTarget||v.commit===v.parent||localStorage.getItem(receiptKey)!==saved)
         throw Error('無法證實原收件，維持停止。');
        return v;
       };
       proof=await read();
       if(confirmedHead!==proof.commit){
        confirmedHead=proof.commit;
        uploadProgress(55,'GitHub 已收 '+proof.commit.slice(0,10)+'，尚未切換。請確認接續此筆，僅核對及切換，不再上傳。');
        return false;
       }
      }else if(confirmedHead||inFlight)throw Error('本機狀態不完整。');
      const guarded=(action,payload)=>{
       check();requireAuth();
       if(action==='stage'){
        if(saved!==null||proof||inFlight||localStorage.getItem(receiptKey)!==null)throw Error('禁止重送。');
        original={phase:'stage',parent:payload.expectedHead,base:checkedBase,target,revision:payload.revision};
        save(original);inFlight=true;
       }
       if(action==='commit'){
        if(!original||localStorage.getItem(receiptKey)!==JSON.stringify(original))throw Error('作業紀錄有異動。');
        save({...original,phase:'commit',stagedHead:proof?.commit});inFlight=true;
       }
       return call(action,payload);
      };
      if(await publish('sandbox',guarded,selected,uploadProgress,undefined,undefined,proof,original)===false)return false;
      save({...original,phase:'verified'});return true;
     });
     if(!finished)return;
    }catch(e){
     confirmedHead=null;
     if(localStorage.getItem(receiptKey)!==null){
      let phase;try{phase=JSON.parse(localStorage.getItem(receiptKey))?.phase}catch{}
      if(!['stage','commit'].includes(phase))selected=null;
      throw Error(phase==='stage'?'收件待核對，請只查原作業，勿重送。':'切換待核對，只能查原作業，勿重送。');
     }
     throw e;
    }
   }else await publish('sandbox',call,selected,uploadProgress);
  created=selected.manifest.releaseId;selected=null;await refresh();
 }
 async function inspect(next,autoBuild) {
  if(!sandbox)throw Error('正式站已鎖定上傳。');
  checkedBase=null;compactCore=null;permit=null;confirmedHead=null;intakeTarget=null;receiptKey=null;inFlight=false;file=next;selected=null;created=null;
  if(!file)throw Error('請選擇一個完整網站更新 HTML。');
  set('releaseCandidateVersion','—');set('releaseCandidateSchema','—');set('releaseCandidateFileName',file.name);
  set('releaseCandidateValidationState','核對中');set('releaseCandidateValidationList','正在驗證檔案清單與模組。');
  try{
   const delta=/\.delta\.html$/i.test(file.name);
    let rebuilt=null;
    if(delta){
     try{rebuilt=await intakeRead(file,n=>uploadProgress(Math.round(n*23),'重建沙盒版本清單'),check);}
     catch(e){if(e.message==='候選檔案尚未部署')throw Error('無法讀取基準檔案，沒有送出。');throw e;}
    }
    const data=delta?rebuilt.data:await inspectWebsiteHtml(file,n=>uploadProgress(Math.round(n*25),'逐檔核對完整性'));
   check();const candidate=await prepareSandbox(data.bundles);check();if(delta){checkedBase=rebuilt.base;compactCore=rebuilt.compact;permit=rebuilt.permit;intakeTarget=permit.spec.ids[2];receiptKey='leaves:sandbox:updater:'+intakeTarget;}
    if(!delta&&managed(candidate.manifest.releaseId)&&candidate.manifest.releaseId!=='v29.53.05-auto.100002')throw Error('不可重複使用收件測試版號。');
    selected=candidate;
   set('releaseCandidateVersion',candidate.manifest.releaseId);set('releaseCandidateSchema',String(data.schema));
   set('releaseCandidateValidationState','已通過');
   get('releaseCandidateValidationList').replaceChildren(...['sandbox','stable'].map(key=>resultRow(channelName[key]+'更新包',data.bundles[key].files.length+' 個檔案 · 五個模組已核對','通過','pass')));
   uploadProgress(30,delta&&localStorage.getItem(receiptKey)!==null?'已有作業，僅可核對原回執，不能重送。':delta?(permit.mode==='owner-v1'?'後台自動簽署 · 清單 '+permit.spec.hashes[2].slice(0,12)+' · ':'')+'單檔已重建，尚未送出。'+intakeBase+' → '+intakeTarget+'，主頁及版本配套。建立候選會寫入公開 GitHub，另行確認才切換。':'完整性核對通過，尚未送出。確認後將依完整更新流程直接切換沙盒。');
  }catch(e){set('releaseCandidateValidationState','失敗');get('releaseCandidateValidationList').replaceChildren(resultRow('檔案核對',errorText(e),'失敗','fail'));throw e;}
  // Every file selection ends at a preview.
 }

 async function confirmedChannel(){
  const record=await verifiedSandboxRecord()
  const state=await ownCall('status')
  check()
  const same=v=>v?.releaseId===record.releaseId&&v.manifestHash===record.manifestHash&&v.entry===record.entry
  if(state?.environment!=='sandbox'||state.route?.environment!=='sandbox'||state.routeMismatch!==false||
     state.pending!==false||!same(state.route)||!same(state.published))throw Error('沙盒版本核對中，請勿重送。')
  const final=await publicRecord('sandbox')
  if(!same(final))throw Error('沙盒版本已變更，請重新查詢。')
  return record
 }
 async function readChannel(key,fullCheck) {
  const checks=[],name=channelName[key];
  let record=null,step='發布紀錄';
  try{
   record=key==='sandbox'&&sandbox?await confirmedChannel():await publicRecord(key);
   checks.push(resultRow(name+' · '+step,record.releaseId,'通過','pass'));
   step='網站入口';if(key!=='sandbox'||!sandbox)await checkRoot(key,record);checks.push(resultRow(name+' · '+step,roots[key],'通過','pass'));
   if(fullCheck&&record.entry){
    step='版本檔案清單';
    const bytes=await publicFile(roots[key]+'site-releases/'+key+'/'+record.releaseId+'/site-manifest.json');
    if(await digest(bytes)!==record.manifestHash)throw Error('檔案清單雜湊與發布紀錄不符。');
    const manifest=JSON.parse(new TextDecoder().decode(bytes));
    if(manifest.environment!==key||manifest.releaseId!==record.releaseId||!Array.isArray(manifest.files))throw Error('清單的版本或環境不符。');
    checks.push(resultRow(name+' · '+step,manifest.files.length+' 個已登錄檔案 · SHA-256 相符','通過','pass'));
   }
   return {key,record,checks,healthy:true};
  }catch(e){checks.push(resultRow(name+' · '+step,errorText(e),'未通過','fail'));return {key,record:key==='sandbox'?null:record,checks,healthy:false};}
 }
 async function refresh(fullCheck=false) {
  const sequence=++reading;
  const channels=await Promise.all(['stable','sandbox'].map(k=>readChannel(k,fullCheck)));
  check();if(sequence!==reading)return;
  const logs=[];
  for(const {key,record,healthy} of channels) {
   const label=key==='stable'?'Stable':'Sandbox';
   records[key]=healthy?record:null;
   set('release'+label+'VersionText',record?.releaseId||'無法讀取');
   set('releaseManifest'+label+'Value',record?.releaseId||'無法讀取');
   for(const item of record?.history||[])logs.push({...item,key});
  }
  const stable=channels[0].record,sb=channels[1].record;
  set('releaseManifestPreviousValue',stable?(stable.previousReleaseId||(stable.previousCommit?'原網站入口':'尚無上一版')):'無法讀取');
  set('releaseManifestSchemaValue',stable?String(stable.schema):'無法讀取');
  set('releaseStableMetaText',stable?.createdAt?'發布於 '+taipeiTime(stable.createdAt):'正式同事入口');
  set('releaseManifestRevisionText',sb?.createdAt?'發布於 '+taipeiTime(sb.createdAt):'沙盒網站入口');
 if(sandbox&&running==="v29.53.05-auto.100017"&&sb?.releaseId===running)set('releaseManifestRevisionText',"功能基準 100015"+' / '+running);
  get('releaseHealthCheckList').replaceChildren(...channels.flatMap(c=>c.checks));
  history.replaceChildren(...logs.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).map(item=>{
   const restored=/rollback|restore/i.test(item.operation||'');
   return resultRow(channelName[item.key]+' · '+item.releaseId,taipeiTime(item.createdAt),restored?'已回滾':'已切換','pass');
  }));
  if(!logs.length)history.textContent=channels.every(c=>c.record)?'兩站尚無公開部署紀錄。':'公開部署紀錄讀取未完成。';
  const current=records[env];
  notice.classList.toggle('show',!!(running&&current&&current.releaseId!==running));
  if(current&&running&&current.releaseId!==running)set('releaseBootstrapMessage','本分頁執行 '+running+'，'+channelName[env]+'入口指向 '+current.releaseId+'。');
  if(!stageRow)set('releaseDeploymentRouteText',(stable?.releaseId||'未知')+' → '+(sb?.releaseId||'未知'));
  buttons();
 }

 const header=root.closest('.admin-window')?.querySelector('.window-header .env-sandbox-chip');
 if(header){header.textContent='目前 · '+(sandbox?'沙盒':'正式版');header.style.setProperty('display','inline-flex','important');}
 const localName=get('releaseCurrentEnvironmentText'),currentCard=localName.closest('.release-env-card');
 currentCard.classList.toggle('sandbox',sandbox);currentCard.classList.toggle('stable',!sandbox);
 currentCard.querySelector('.release-env-dot').className='release-env-dot '+env;
 localName.className='text-sm font-medium '+(sandbox?'text-purple-200':'text-emerald-200');
 localName.textContent=sandbox?'沙盒':'正式版';set('releaseCurrentBuildText',running||'本機預覽');
 for(const id of ['releaseStableVersionText','releaseSandboxVersionText','releaseManifestStableValue','releaseManifestSandboxValue','releaseManifestPreviousValue','releaseManifestSchemaValue'])set(id,'讀取中');
 linkFromButton(get('releaseBootstrapRegisterBtn'),roots[env],'開啟目前網站入口');
 for(const [label,key] of [['Stable','stable'],['Sandbox','sandbox']]){
  const value=get('release'+label+'UrlText');value.textContent=roots[key];linkFromButton(value.closest('button'),roots[key]);
 }
 password.setAttribute('aria-label',channelName[env]+'最高管理員通行碼');
 password.autocomplete='off';password.placeholder='輸入'+channelName[env]+'最高管理員通行碼';
 password.parentElement.querySelector('p').replaceWith(localState);
 const verify=button('驗證身分',()=>run(async()=>{await authenticate();if(selected)uploadProgress(30,'身分已驗證，請確認版號後按下方按鈕。');},msg=>{if(selected)uploadError(msg);else localState.textContent=msg;}),'rounded-xl border border-neutral-700 bg-neutral-900 text-neutral-200 mt-2');
 password.after(verify);password.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();verify.click();}};
 if(sandbox){
  const actions=promote.parentElement;actions.classList.add('release-actions');
  actions.before(el('label',{class:'release-auth-box rounded-xl border border-neutral-800 bg-black/20 p-3'},el('span',{class:'text-[9px] text-neutral-300'},'正式站發布授權'),stableCode,stableState));
 }
 set('releaseCandidateFileName',sandbox?'拖曳新版 HTML 到這裡':'正式站已鎖定上傳');
 set('releaseCandidateFileMeta',sandbox?'單檔差異或完整 HTML · 選檔僅預覽':'請從沙盒網站入口上傳更新檔');
 set('releaseSandboxSeedState','兩站使用獨立資料庫。目前未提供跨站複製核心資料服務。');
 get('releaseReseedSandboxBtn').disabled=true;
 get('releaseReseedSandboxBtn').title='目前未提供跨站複製服務';
 get('releaseRegisterSandboxBtn').remove();
 retry.lastChild.textContent='建立／重試沙盒';
 promote.lastChild.textContent='發布到正式網站入口';
 promote.classList.add('release-promote');promote.title=sandbox?'將已驗收的沙盒版本發布至正式網站':'請由沙盒後台發布';
 if(!sandbox){zone.setAttribute('aria-disabled','true');set('releaseUploadStageText','請由沙盒上傳。');}
 for(const name of ['dragenter','dragover'])zone.addEventListener(name,e=>{e.preventDefault();if(sandbox&&!busy)zone.classList.add('dragover');});
 zone.addEventListener('dragleave',()=>zone.classList.remove('dragover'));
 zone.ondrop=e=>{e.preventDefault();zone.classList.remove('dragover');if(!sandbox)return;const files=e.dataTransfer.files;void run(async()=>{
  if(files.length!==1){selected=null;file=null;checkedBase=null;throw Error('請選擇一個完整網站更新 HTML。');}
  await inspect(files[0],true);
 },uploadError);};
 picker.onchange=()=>{const next=picker.files?.[0];picker.value='';if(sandbox&&next)void run(()=>inspect(next,true),uploadError);};
 validate.onclick=()=>run(()=>inspect(file,false),uploadError);
 retry.onclick=()=>run(buildSandbox,uploadError);
 openSandbox.onclick=()=>{if(created)window.open(roots.sandbox,'_blank','noopener');};
 const read=()=>run(()=>refresh(true),msg=>set('releaseHealthCheckList',msg));
 get('releaseHealthCheckBtn').onclick=read;get('releaseManifestRefreshBtn').onclick=read;
 root.querySelector('[data-legacyclick*="loadDeploymentHistory"]').onclick=read;
 get('releaseUploaderTestBtn').onclick=()=>run(async()=>{
  if(sandbox)await confirmedChannel();else await ownCall('status');check();badge(get('releaseUploaderConnectionBadge'),'已連線','pass');
 },msg=>{badge(get('releaseUploaderConnectionBadge'),'連線失敗','fail');uploadError(msg);});
 promote.onclick=()=>run(async()=>{
  const displayed=records.sandbox,stable=records.stable;
   if(managed(displayed?.releaseId))throw Error('收件驗收版僅限沙盒。');
  if(!sandbox||!displayed?.entry||!stable||displayed.releaseId===stable.releaseId)throw Error('請先讀取兩站版本。');
  set('releaseDeploymentRouteText',stable.releaseId+' → '+displayed.releaseId);
  set('releaseDeploymentStepText','正在驗證正式站發布權限');
  const assertSandbox=async()=>{
   const latest=await publicRecord('sandbox');await checkRoot('sandbox',latest);check();
   if(latest.releaseId!==displayed.releaseId||latest.manifestHash!==displayed.manifestHash)throw Error('沙盒版本已變更。請重新讀取，驗收新版後再發布。');
  };
  const call=await stableCaller();
  await withReleaseJob(remote,stable.releaseId,displayed.releaseId,deployProgress,async report=>{
   await assertSandbox();
   const bundle=await promotionPayload(displayed);check();
   await publish('stable',call,bundle,report,assertSandbox,stable.releaseId);
  });
  await refresh();
 },deployError);
 rollback.onclick=()=>run(async()=>{
  const previous=records.stable;if(!previous?.previousCommit)throw Error('找不到可回滾的正式入口。');
  if(!window.confirm('確定將正式網站從 '+previous.releaseId+' 回滾到 '+(previous.previousReleaseId||'原網站入口')+'？'))return;
  set('releaseDeploymentRouteText',previous.releaseId+' → '+(previous.previousReleaseId||'原網站入口'));
  deployProgress(0,'核對正式站回滾版本');
  const call=await stableCaller(),plan=await call('rollback-plan');check();
  if(!plan.ticket||plan.preview?.from!==previous.releaseId||(previous.previousReleaseId&&plan.preview.to!==previous.previousReleaseId))
   throw Error('回滾目標已變更，請重新讀取。');
  deployProgress(70,'正在回滾正式站入口');
  const r=await call('commit',{ticket:plan.ticket,confirm:'CONFIRM_WEBSITE_PUBLISH'});
  deployProgress(90,'等待正式入口部署');await verifyPublic(call,r.releaseId);check();
  deployProgress(100,'正式入口回滾完成');await refresh();
 },deployError);
 buttons();void refresh().catch(e=>{if(!disposed)set('releaseHealthCheckList',errorText(e));});
 return {dispose(){disposed=true;reading++;file=null;selected=null;deadline=0;remoteDeadline=0;
  for(const timer of timers.values())clearTimeout(timer);
  password.value='';stableCode.value='';if(remote)void remote.logout().catch(()=>remote.forget());
 }};
}
