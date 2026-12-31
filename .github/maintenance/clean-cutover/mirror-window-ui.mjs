import {createIdentityClient} from './identity-client.mjs';
import {windowSpec} from './window.mjs';
const root='https://jason27252725-cpu.github.io/leaves-identity-sandbox/sandbox-maintenance/';
const must=b=>{if(!b)throw Error('HOLD')};
const hash=/^[a-f0-9]{64}$/,version=/^v\d+\.\d+\.\d+-auto\.[1-9]\d{5}$/;
export function maintenance(doc,win,net=globalThis.fetch){
 const get=id=>doc.getElementById(id),code=get('code'),go=get('go'),out=get('out'),run=get('run');
 const make=()=>createIdentityClient({config:{environment:'sandbox'},fetchImpl:net});
 const client=make();let second=null,busy=false,phase='closed',ticket=null,challenge=null,deadline=0,timer,retired=false;
 const owner=p=>p?.role==='owner'&&p.environment==='sandbox'&&p.state==='active'&&p.permissions?.['technical.release']==='company';
 const check=()=>must(!retired&&win.top===win.self&&win.location.href===root&&windowSpec.enabled===true&&
   Date.now()>=windowSpec.start&&Date.now()<windowSpec.end&&windowSpec.end-windowSpec.start<=1200000&&
   (!deadline||Date.now()<deadline));
 function display(step,msg,label=''){
  phase=step;out.textContent=msg;code.value='';
  const login=['login','verify'].includes(step);
  code.hidden=get('label').hidden=!login;code.disabled=!login;
  go.hidden=!label;go.disabled=busy||!label;go.textContent=label;
  run.hidden=true;run.removeAttribute('href');
 }
 function close(reason=''){
  retired=true;win.clearTimeout(timer);client.forget();second?.forget();challenge=null;ticket=null;
  display('closed',(typeof reason==='string'&&reason?reason:'此頁已關閉或驗證未完成。')+'請核對原工單，請勿重送。');
 }
 function expire(t){deadline=t;win.clearTimeout(timer);timer=win.setTimeout(close,Math.max(0,t-Date.now()))}
 const original=async()=>{
  check();
  let r,body;try{r=await net(root+'window.mjs',{cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(5000)});
  body=await r.text()}catch{throw {code53:'NETWORK'}}
  if(!r.ok)throw {code53:'HTTP'};
  if(body!=='export const windowSpec=Object.freeze('+JSON.stringify(windowSpec)+');\n')throw {code53:'MISMATCH'};
  check();
 };
 const send=async(action,payload={})=>{
  check();const r=await client.service('publisher',{action,payload},{mutation:action==='mirror-owner-confirm'});
  check();return r;
 };
 function bound(r){
  must(r.purpose==='mirror-only-53'&&r.originalRun==='52589925621'&&r.job==='sb-only-81-100015-100017-2c45a67c-250468511207'&&r.source==='a0d21116b16aafd235d30b61fdfbe98dfb1ad2c2'&&r.base==='v29.53.05-auto.100015'&&r.target==='v29.53.05-auto.100017'&&r.manifest==='2c45a67c5e2774c890577f1a4f934dff6a827d0667e0530499bdd22640d78e7e'&&Number.isSafeInteger(+r.run)&&+r.run>+r.originalRun&&r.originalFingerprint==='9373d49a1126447a9a267a4db35ef1f6705e26ae88e75e392a06a1fa9af2464d'&&r.fingerprint!==r.originalFingerprint&&r.output!=='5bf9df3c28e61df2703d3e85a0c0776034e724397f774eed62528588802fb62e');
  must(/^sb-only-[1-9][0-9]{0,8}-[1-9]\d{5}-[1-9]\d{5}-[a-f0-9]{8}-[a-f0-9]{12}$/.test(r.job)&&
    /^[1-9][0-9]{0,19}$/.test(r.run)&&r.attempt===1&&hash.test(r.output)&&hash.test(r.manifest)&&hash.test(r.fingerprint)&&
    version.test(r.base)&&version.test(r.target)&&/^[a-f0-9]{40}$/.test(r.source)&&
    Number.isSafeInteger(r.until)&&Date.now()<r.until&&r.until<=windowSpec.end&&
    (!ticket||ticket.job===r.job&&ticket.fingerprint===r.fingerprint&&ticket.run===r.run&&ticket.output===r.output&&r.until<=ticket.until));
 }
 function show(r){
  bound(r);
  const msg=['同步發行指標與回執。原工作 '+r.originalRun,'功能基準 100015，內部版本 '+r.target,'工單 '+r.job,'GitHub '+r.run+' · 第一次執行','提交 '+r.source,
   '產物 '+r.output,'清單 '+r.manifest,'本次核准 '+r.fingerprint,'期限 '+new Date(r.until).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+' 台灣時間'].join('\n');
  ticket=r;expire(r.until);
  if(r.state==='OWNER_RECORDED'){
   display('recorded','已記錄本人確認。請等管理端核對原單，再到 GitHub 核准同一筆同步，勿重跑。\n'+msg);
   run.href='https://github.com/jason27252725-cpu/leaves-identity-sandbox/actions/runs/'+r.run+'/attempts/1';
   run.hidden=false;return;
  }
  must(r.state==='AWAIT_OWNER');display('review',msg,'核對相符，開始本人驗證');
 }
 async function start(){
  try{await original();expire(windowSpec.end);display('login','請用沙盒最高管理員身分登入。','登入並查原單')}catch(e){const why=win.top!==win.self?'FRAME':win.location.href!==root?'URL':!windowSpec.enabled?'CLOSED':Date.now()<windowSpec.start?'EARLY':Date.now()>=windowSpec.end?'EXPIRED':e?.code53||'CHECK';close('['+why+'] 登入前核對未通過。')}
 }
 async function act(){
  if(retired||busy||go.disabled||go.hidden)return;
  if((phase==='login'||phase==='verify')&&!code.value.trim()){
   try{check()}catch{close();return}
   code.value='';code.placeholder='請先輸入沙盒最高管理員通行碼';code.focus();return
  }
  busy=true;go.disabled=true;
  const stage=phase;
  let why='';
  try{
   await original();
   if(stage==='login'){
    const pending=client.login(code.value,'LEAVES sandbox maintenance');code.value='';
    const {person}=await pending;must(owner(person));
    show(await send('mirror-owner-review'));
   }else if(stage==='review'){
    const {job,fingerprint}=ticket;
    const r=await send('mirror-owner-challenge',{job,fingerprint});
    must(ticket.state==="AWAIT_OWNER"&&r.challenge?.until<=ticket.until&&r.job===job&&r.fingerprint===fingerprint&&/^SBX-[0-9a-f]{32}$/.test(r.challenge?.label)&&
      r.challenge.bound===fingerprint&&Number.isSafeInteger(r.challenge.until)&&r.challenge.until>Date.now());
    challenge=r.challenge;expire(Math.min(deadline,challenge.until));
    display('verify',out.textContent+'\n請再次驗證本人。','驗證本人，顯示確認按鈕');
   }else if(stage==='verify'){
    second=make();const pending=second.login(code.value,challenge.label);code.value='';
    const {person}=await pending;
    check();must(owner(person)&&person.employeeId===client.snapshot()?.person.employeeId&&person.revision===client.snapshot()?.person.revision);
    display('confirm',out.textContent.split('\n請再次')[0]+'\n確認後仍需原 GitHub 工作核准。','只核准這筆同步與收件恢復');
   }else if(stage==='confirm'){
    const {job,fingerprint}=ticket;const local=challenge;challenge=null;
    display('waiting','正在核對原工單，請勿重送。');
    let r;
    try{r=await send('mirror-owner-confirm',{job,fingerprint,challenge:local})}
    catch{r=await send('mirror-owner-review')}
    must(r.state==='OWNER_RECORDED');show(r);
    await second.logout().catch(()=>{});second=null;client.forget();
   }
  }catch{close(why)}finally{busy=false;go.disabled=go.hidden||retired;code.value=''}
 }
 go.onclick=act;win.addEventListener('pagehide',close,{once:true});
 get('stop').onclick=()=>{const b=second;const done=Promise.allSettled([client.logout(),b?.logout()]);close();return done};
 return start();
}
if(typeof window!=='undefined')void maintenance(document,window);