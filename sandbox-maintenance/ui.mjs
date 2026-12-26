import {openAdmin} from './entry.mjs?mode=inline-confirm'
const get=id=>document.getElementById(id)
let session,pack,deadline
const localTime=t=>new Date(t).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})
const btn=get('go'),field=get('code'),show=t=>get('out').textContent=t
function confirmSwitch(info){
 const limit=Math.min(deadline,info.confirmBy)
 if(!Number.isSafeInteger(limit)||Date.now()>=limit)throw Error('AUTH_EXPIRED')
 if(info.run!==pack.githubRun||info.sourceRun!==pack.sourceRun||info.commit!==pack.stage||info.job!==pack.job||info.manifest!==pack.spec.hashes[2])throw Error('CHECK_ORIGINAL')
 field.disabled=true
 get('run').hidden=true
 const panel=document.createElement('section')
 const agree=document.createElement('button')
 const cancel=document.createElement('button')
 agree.type=cancel.type='button'
 agree.style.outline='3px solid #61cd94'
 agree.textContent='確認切換沙盒至 '+pack.spec.ids[2]
 cancel.textContent='取消切換'
 panel.append(agree,cancel)
 show(['請核對以下資訊，並按下方的確認按鈕。請預留至少 30 秒供伺服器核對。','專用沙盒 '+pack.spec.ids[1]+' → '+pack.spec.ids[2],'原工作 '+info.sourceRun+' → 接續工作 '+info.run,'候選 '+info.commit,'目標清單 '+info.manifest,'台灣時間 '+localTime(limit)+' 前有效。'].join('\n'))
 btn.after(panel)
 btn.hidden=true
 field.hidden=true
 const label=get('label')
 if(label)label.hidden=true
 return new Promise((resolve,reject)=>{
  let settled=false
  function finish(choice){
   if(settled)return
   settled=true
   clearTimeout(timer)
   agree.disabled=cancel.disabled=true
   panel.remove()
   btn.hidden=false
   field.hidden=false
   if(label)label.hidden=false
   window.removeEventListener('pagehide',leave)
   if(Date.now()>=limit||choice==='timeout')reject(Error('AUTH_EXPIRED'))
   else if(choice!=='yes')reject(Error('CANCEL'))
   else resolve(true)
  }
  const leave=()=>finish('cancel')
  const timer=setTimeout(()=>finish('timeout'),Math.max(0,limit-Date.now()))
  window.addEventListener('pagehide',leave,{once:true})
  agree.onclick=()=>finish('yes')
  cancel.onclick=leave
  panel.scrollIntoView({block:'nearest'})
 })
}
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
   show('工作 '+pack.githubRun+' 已核准。請立即再次輸入通行碼，並在台灣時間 '+localTime(deadline)+' 前按本頁的確認切換按鈕。')
   field.disabled=false
   btn.textContent='驗證本人，顯示切換按鈕'
   btn.disabled=false
   return
  }
  if(!deadline||Date.now()>=deadline)throw Error('AUTH_EXPIRED')
  const result=await session.submit(pack,code,confirmSwitch,show)
  show('沙盒已驗證完成 '+result.done.releaseId+'\nGitHub 工作 '+result.done.githubRun+'\n提交 '+result.done.commitSha)
 }catch(e){
  const known=['AUTH_FAILED','AUTH_EXPIRED','WAIT_APPROVAL','READ_BUDGET','MAINTENANCE','SERVICE_UNAVAILABLE','CANCEL','STOP','CHECK_ORIGINAL','READ_ORIGINAL']
  const why=known.includes(e.message)?e.message:'NOT_CONFIRMED'
  if(why==='CANCEL')show('已取消，未送出切換指令。')
  else show('尚未確認完成（'+why+'）。請勿重送，先核對原工作。'+(pack?' 工作 '+pack.githubRun:''))
 }finally{code='';if(btn.disabled){field.disabled=true;await session?.close().catch(()=>{});pack=null}}
}
