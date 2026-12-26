// Existing admin client only. No shared proof, no browser storage.
export async function maintain({api,createIdentityClient,code,confirm,progress=()=>{},spec,content}){
 const call=(action,payload={})=>api.publisher({action,payload},action!=='status')
 const actor=api.person()
 if(actor.environment!=='sandbox'||actor.role!=='owner'||actor.permissions?.['technical.release']!=='company'||!spec.maintenance)throw Error('OWNER')
 if(!await confirm(structuredClone({jobScope:spec.maintenance,parent:spec.parent,hashes:spec.hashes,versions:spec.ids})))throw Error('CANCEL')
 const {challenge}=await call('owner-challenge')
 const probe=createIdentityClient()
 let proof
 try{
  const {person}=await probe.login(code,challenge.label)
  if(person.employeeId!==actor.employeeId||person.revision!==actor.revision||person.role!=='owner'||person.environment!=='sandbox'||person.permissions?.['technical.release']!=='company')throw Error('OWNER')
  ;({proof}=await call('owner-confirm',{challenge}))
 }finally{await probe.logout()}
 if(!proof||api.person().revision!==actor.revision)throw Error('AUTH')
 progress("正在核對 GitHub 核准與原始版本…")
 const auth=await call('owner-sign',{spec,proof})
 if(!auth.permit||auth.permit.mode!=='owner-v1'||JSON.stringify(auth.permit.spec)!==JSON.stringify(spec))throw Error(auth.code||'SIGN')
 const permit=auth.permit
 progress("已核准，正在建立獨立候選，請保留此頁。")
 const res=await call('stage',{permit,revision:spec.revision,expectedHead:spec.parent,format:'leaves-sandbox-core-2',base:spec.hashes[1],target:spec.hashes[2],content})
 if(!res.ok)throw Error(res.code||'CHECK_ORIGINAL')
 const pause=()=>new Promise(resolve=>setTimeout(resolve,5000))
 progress("候選已收件，正在等候 Pages 驗檔。請保留此頁。")
 for(let i=0;;i++){
  const x=await call('status',{track:spec})
  if(x.githubRun!==res.githubRun||x.job!==res.job||x.count!==9)throw Error('CHECK_ORIGINAL')
  if(x.phase==='STAGED')break
  if(i>=32||x.phase!=='WAIT_PAGES')throw Error('CHECK_ORIGINAL')
  await pause()
 }
 const state=await call('status',{permit})
 if(state.phase!=='SWITCH_PENDING'||state.githubRun!==res.githubRun||state.head!==res.commitSha)throw Error('CHECK_ORIGINAL')
 const plan=await call('plan',{permit,expectedHead:state.head,releaseId:spec.ids[2],revision:spec.revision})
 if(!plan.ticket||!await confirm({commit:state.head,job:state.job,run:state.githubRun,manifest:spec.hashes[2]}))throw Error('STOP')
 progress("正在切換專用沙盒，請勿重送。")
 const done=await call('commit',{permit,ticket:plan.ticket,confirm:'CONFIRM_WEBSITE_PUBLISH'})
 if(!done.ok)throw Error(done.code||'CHECK_ORIGINAL')
 progress("已完成切換指令，正在核對固定入口和發布回執。")
 for(let i=0;i<40;i++){
  const x=await call('status',{track:spec})
  if(x.githubRun!==res.githubRun||x.job!==res.job||x.count!==14)throw Error('CHECK_ORIGINAL')
  if(x.phase==='CHECK_PUBLIC'){
   const final=await call('verify-public',{permit})
   if(final.publicVerified&&final.githubRun===res.githubRun&&final.job===res.job&&final.commitSha===done.commitSha&&final.releaseId===spec.ids[2]&&final.manifestHash===spec.hashes[2]&&final.revision===spec.revision+1)return {done:final}
   throw Error('CHECK_ORIGINAL')
  }
  await pause()
 }
 throw Error('CHECK_ORIGINAL')
}