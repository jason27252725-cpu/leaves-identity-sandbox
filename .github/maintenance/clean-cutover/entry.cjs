'use strict'
async function main(){
 const e=process.env
 const check=ok=>{if(!ok)throw Error('HOLD')}
 const window=e.GITHUB_JOB==='window'
 const file=window?'leaves-sandbox-window.yml':'leaves-sandbox-app-check.yml'
 check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jason27252725-cpu/leaves-identity-sandbox'&&
  e.GITHUB_REPOSITORY_ID==='1439891608'&&e.GITHUB_REPOSITORY_OWNER_ID==='250059375'&&
  e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  e.GITHUB_ACTOR_ID==='250059375'&&e.GITHUB_ACTOR==='jason27252725-cpu'&&e.GITHUB_TRIGGERING_ACTOR===e.GITHUB_ACTOR&&
  e.GITHUB_WORKFLOW_REF===e.GITHUB_REPOSITORY+'/.github/workflows/'+file+'@'+e.GITHUB_REF&&
  e.GITHUB_SERVER_URL==='https://github.com'&&e.GITHUB_REF_TYPE==='branch'&&/^[a-f0-9]{40}$/.test(e.GITHUB_SHA)&&
  e.GITHUB_WORKFLOW_SHA===e.GITHUB_SHA&&e.GITHUB_RUN_ATTEMPT==='1'&&/^[1-9][0-9]{0,15}$/.test(e.GITHUB_RUN_ID))
 if(window){
  const x=await (await import('./window.mjs')).run('window',e)
  console.log('window manifest '+x.digest+' until '+new Date(x.end).toISOString())
 }else if(e.GITHUB_JOB==='protected-cutover'){
  const first=await import('./first.mjs'),review=first.readReviewedCutover(e)
  check(review.fingerprint===e.CHECKED_FINGERPRINT)
  const r=await first.openFirstCutoverPorts(review,e)
  check(r.state==='VERIFIED_MIRROR_ONLY')
  console.log(r.state)
 }else{
  check(e.GITHUB_JOB==='publishSandbox'&&['publish-sandbox','stage-sandbox-maintenance'].includes(e.CHECK_MODE))
  await import('./publish.mjs')
 }
}
module.exports=main().catch(()=>{console.error('HOLD_CHECK_ORIGINAL_NO_RERUN');process.exitCode=1})
