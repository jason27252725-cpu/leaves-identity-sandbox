// Existing admin client only. No shared proof, no browser storage.
export async function maintain({api,createIdentityClient,code,confirm,progress=()=>{},spec,stage,sourceRun,githubRun}){
 const call=(action,payload={})=>api.publisher({action,payload},action!=='status')
 const actor=api.person()
 if(actor.environment!=='sandbox'||actor.role!=='owner'||actor.permissions?.['technical.release']!=='company'||!spec.maintenance)throw Error('OWNER')
 if(!/^[a-f0-9]{40}$/.test(stage)||!sourceRun||sourceRun===githubRun)throw Error("CHECK_ORIGINAL")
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
 progress("已驗證本人，正在核對原件，請留意本頁的切換確認視窗。")
 const state=await call('status',{permit})
 if(state.phase!=='SWITCH_PENDING'||state.githubRun!==githubRun||state.head!==stage||state.sourceRun!==sourceRun||!state.job)throw Error('CHECK_ORIGINAL')
 const res={githubRun,job:state.job}
 const pause=()=>new Promise(resolve=>setTimeout(resolve,5000))
 const plan=await call('plan',{permit,expectedHead:state.head,releaseId:spec.ids[2],revision:spec.revision})
 if(!plan.ticket||plan.stage!==stage||plan.githubRun!==githubRun||plan.sourceRun!==sourceRun||plan.job!==state.job||
  plan.preview?.to!==spec.ids[2]||plan.preview?.from!==spec.ids[1]||!Number.isSafeInteger(plan.confirmBy))throw Error('CHECK_ORIGINAL')
 if(Date.now()>=plan.confirmBy)throw Error('AUTH_EXPIRED')
 if(!await confirm({commit:stage,job:state.job,run:githubRun,sourceRun,manifest:spec.hashes[2],confirmBy:plan.confirmBy}))throw Error('STOP')
 if(Date.now()>=plan.confirmBy)throw Error('AUTH_EXPIRED')
 progress("正在切換專用沙盒，請勿重送。")
 const done=await call('commit',{permit,ticket:plan.ticket,confirm:'CONFIRM_WEBSITE_PUBLISH'})
 if(!done.ok||done.job!==state.job||done.githubRun!==githubRun||done.releaseId!==spec.ids[2])throw Error(done.code||'CHECK_ORIGINAL')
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