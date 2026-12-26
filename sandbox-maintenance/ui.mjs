import {openAdmin} from './entry.mjs?mode=finish-stage'
const get=id=>document.getElementById(id)
let session,pack,deadline
const localTime=t=>new Date(t).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})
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
   if(pack.mode!=='finish-staged'||pack.count!==9||!/^[a-f0-9]{40}$/.test(pack.stage)||!pack.sourceRun||pack.sourceRun===pack.githubRun)throw Error('CHECK_ORIGINAL')
   show(['沙盒 '+s.ids[1]+' → '+s.ids[2],'GitHub 工作 '+pack.githubRun,'已核對原工作 '+pack.sourceRun+' 的 9 筆回執與候選 '+pack.stage,'後台檔案 release-entry.mjs、sandbox-html.mjs','目標清單 '+s.hashes[2],'請在兩頁都備妥後核准下方的接續工作。核准後立即回本頁，驗證本人並確認切換。'].join('\n'))
   if(!/^[1-9][0-9]{0,18}$/.test(pack.githubRun))throw Error('CHECK_ORIGINAL')
   const link=get('run')
   link.href='https://github.com/jason27252725-cpu/leaves-identity-sandbox/actions/runs/'+pack.githubRun
   link.hidden=false
   btn.textContent='等候 GitHub 核准與工作啟動…'
   field.disabled=true
   for(let i=0;;i++){
    deadline=await session.ready(pack.githubRun,pack.job)
    if(deadline)break
    if(i>=59)throw Error('WAIT_APPROVAL')
    await new Promise(resolve=>setTimeout(resolve,6000))
   }
   show('工作 '+pack.githubRun+' 已核准。請立即再次輸入通行碼，並在台灣時間 '+localTime(deadline)+' 前按切換視窗的「確定」。')
   field.disabled=false
   btn.textContent='驗證本人並確認維護'
   btn.disabled=false
   return
  }
  if(!deadline||Date.now()>=deadline)throw Error('AUTH_EXPIRED')
  const result=await session.submit(pack,code,x=>window.confirm(
   '確認切換專用沙盒至 '+pack.spec.ids[2]+'？\n原工作 '+x.sourceRun+' → 接續工作 '+x.run+'\n候選 '+x.commit+'\n請在台灣時間 '+localTime(x.confirmBy)+' 前確認。'),show)
  show('沙盒已驗證完成 '+result.done.releaseId+'\nGitHub 工作 '+result.done.githubRun+'\n提交 '+result.done.commitSha)
 }catch(e){
  const known=['AUTH_FAILED','AUTH_EXPIRED','WAIT_APPROVAL','READ_BUDGET','MAINTENANCE','SERVICE_UNAVAILABLE','CANCEL','STOP','CHECK_ORIGINAL','READ_ORIGINAL']
  const why=known.includes(e.message)?e.message:'NOT_CONFIRMED'
  show('尚未確認完成（'+why+'）。請勿重送，先核對原工作。'+(pack?' 工作 '+pack.githubRun:''))
 }finally{code='';if(btn.disabled){field.disabled=true;await session?.close().catch(()=>{});pack=null}}
}
