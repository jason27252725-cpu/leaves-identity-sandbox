import {openAdmin} from './entry.mjs'
const get=id=>document.getElementById(id)
let session,pack
const btn=get('go'),field=get('code'),show=t=>get('out').textContent=t
btn.onclick=async()=>{
 if(btn.disabled||!field.value)return
 let code=field.value
 field.value=''
 btn.disabled=true
 try{
  if(!session){
   show('正在核對伺服器的維護計畫…')
   session=await openAdmin(code)
   code=''
   pack=await session.readPlan()
   const s=pack.spec
   show(['沙盒 '+s.ids[1]+' → '+s.ids[2],'GitHub 工作 '+pack.githubRun,'後台檔案 release-entry.mjs、sandbox-html.mjs','目標清單 '+s.hashes[2],'請核准上方同一筆 GitHub 工作，等 publishSandbox 開始執行後，再次輸入通行碼確認本人身分。'].join('\n'))
   if(!/^[1-9][0-9]{0,18}$/.test(pack.githubRun))throw Error('CHECK_ORIGINAL')
   const link=get('run')
   link.href='https://github.com/jason27252725-cpu/leaves-identity-sandbox/actions/runs/'+pack.githubRun
   link.hidden=false
   btn.textContent='等候 GitHub 核准與工作啟動…'
   field.disabled=true
   for(let i=0;;i++){
    if(await session.ready(pack.githubRun,pack.job))break
    if(i>=59)throw Error('WAIT_APPROVAL')
    await new Promise(resolve=>setTimeout(resolve,6000))
   }
   show('工作 '+pack.githubRun+' 已核准。請再次輸入通行碼，確認建立候選。等待驗檔後，還會請你確認切換。')
   field.disabled=false
   btn.textContent='驗證本人並確認維護'
   btn.disabled=false
   return
  }
  const result=await session.submit(pack,code,x=>window.confirm(x.commit?
   '候選已驗檔。確認切換專用沙盒至 '+pack.spec.ids[2]+'？\n工作 '+x.run+'\n候選 '+x.commit:
   '確認為專用沙盒建立這份後台更新候選？\n工作 '+pack.githubRun+'\n來源 '+x.parent+'\n目標清單 '+x.hashes[2]),show)
  show('沙盒已驗證完成 '+result.done.releaseId+'\nGitHub 工作 '+result.done.githubRun+'\n提交 '+result.done.commitSha)
 }catch(e){
  const known=['AUTH_FAILED','AUTH_EXPIRED','WAIT_APPROVAL','READ_BUDGET','MAINTENANCE','SERVICE_UNAVAILABLE','CANCEL','STOP','CHECK_ORIGINAL','READ_ORIGINAL']
  const why=known.includes(e.message)?e.message:'NOT_CONFIRMED'
  show('尚未確認完成（'+why+'）。請勿重送，先核對原工作。'+(pack?' 工作 '+pack.githubRun:''))
 }finally{code='';if(btn.disabled){field.disabled=true;await session?.close().catch(()=>{});pack=null}}
}
