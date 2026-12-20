import {el,button,field,select,table,roles,scopes,dialog,busy,errorText} from '../shared/dom.mjs';
export function newPasscode(){const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';let suffix='';while(suffix.length<6){for(const n of crypto.getRandomValues(new Uint8Array(12)))if(n<252&&suffix.length<6)suffix+=alphabet[n%36];}if(!/[A-Z]/.test(suffix)||!/[0-9]/.test(suffix))return newPasscode();return 'LEAVES-'+suffix;}
const stateLabels={active:'在職',suspended:'停權',departed:'離職'};
const pendingPerson=p=>p.position==='待指定姓名與角色（舊帳號保留）';
const roleLabel=p=>pendingPerson(p)?'待指定':(roles[p.role]||p.role);
const forbidden=k=>k.technical||['people.manage','permissions.delegate','templates.manage'].includes(k.key);
export async function mountPeople(root,api){
 let disposed=false,seq=0,people=[],catalog=null,activity=new Map(),credentials=new Map();const status=el('p',{class:'li-status','aria-live':'polite'}),list=el('div'),search=field('搜尋人員','search','',{placeholder:'姓名、職位、固定 ID 或通行碼'});
 const refresh=async()=>{const at=++seq;status.textContent='讀取人員…';const [p,c]=await Promise.all([api.read('people.list'),api.read('catalog')]);if(disposed||at!==seq)return;people=p.people;catalog=c;credentials.clear();if(api.can('people.manage')){try{const codes=await api.read('ui.credentials');if(disposed||at!==seq)return;credentials=new Map(codes.credentials.map(x=>[x.employeeId,x.credential]));}catch(e){status.textContent=errorText(e);}}render();status.textContent=`共 ${people.length} 位人員；權限由伺服器核對。`;};
 const statistics=el('div',{class:'li-people-stats'});
 const copyCode=async(code,where)=>{if(!code)throw Error('沒有可複製的有效通行碼');if(!navigator.clipboard?.writeText)throw Error('此瀏覽器無法自動複製，請選取通行碼後手動複製');await navigator.clipboard.writeText(code);where.textContent='通行碼已複製。';};
 function codeRow(p,where=status){const code=credentials.get(p.employeeId);const b=button('複製',()=>busy(b,where,()=>copyCode(code,where)));b.disabled=!code;return el('div',{class:'li-code-row'},el('code',{class:'li-code'},code||(p.state==='active'?'無可複製通行碼':'登入已停用')),b);}
 function render(){const q=search.input.value.trim().toLowerCase(),filtered=people.filter(p=>(p.name+' '+p.position+' '+p.employeeId+' '+(credentials.get(p.employeeId)||'')).toLowerCase().includes(q));statistics.replaceChildren(...[['人員總數',people.length],['在線人數',people.filter(p=>activity.get(p.employeeId)?.presence==='online').length],['離線／背景',people.filter(p=>activity.get(p.employeeId)?.presence!=='online').length]].map(([label,count])=>el('div',{},label,el('strong',{},count+' 人'))));
 const t=table(['人員／職位','職務／角色','固定 ID（唯讀）','通行碼（目前）','帳號／連線','登入次數／最後在線','操作'],filtered.map(p=>{const a=activity.get(p.employeeId);return[el('div',{},el('strong',{},p.name),el('div',{class:'li-note'},p.position)),el('span',{class:'li-role','data-role':p.role},roleLabel(p)),el('code',{class:'li-code',title:'系統固定識別碼；任何管理員皆無法更換'},p.employeeId),codeRow(p),el('div',{},stateLabels[p.state]||p.state,el('div',{class:'li-note'},a?({online:'● 在線',background:'◐ 背景',offline:'○ 離線'}[a.presence]):'尚未確認')),el('div',{},a?'登入 '+a.loginCount+' 次':'—',el('div',{class:'li-note'},a?.lastSeenAt?new Date(a.lastSeenAt).toLocaleString('zh-TW'):'—')),button('查看權限',()=>detail(p).catch(e=>status.textContent=errorText(e)))];}));t.querySelector('table').classList.add('li-people-table');list.replaceChildren(t);}

 async function updatePresence(){if(disposed||document.hidden||!root.isConnected||!root.getClientRects().length)return;try{const r=await api.read('presence',{action:'people'});if(disposed)return;activity=new Map(r.people.map(x=>[x.employeeId,x]));render();}catch{if(!disposed){activity=new Map();render();}}}
 search.input.addEventListener('input',render);
 const reload=button('重新讀取',()=>busy(reload,status,refresh));const add=button('新增人員',()=>editPerson(null),'li-primary');add.hidden=!['owner','boss'].includes(api.person().role)||!api.can('people.manage');
 root.replaceChildren(el('div',{class:'li-eyebrow'},'PEOPLE & ACCESS'),el('h1',{},'通行碼與設備監控'),el('p',{class:'li-note'},'角色提供預設權限；個人例外只影響選取的人員。離職會撤銷登入，歷史紀錄保留。'),el('div',{class:'li-toolbar'},search.node,reload,add),statistics,status,list);
 async function previewChange(payload,onDone){const result=await api.plan(payload);if(disposed){api.cancelPreview();return;}const d=dialog('確認修改差異',{close:()=>api.cancelPreview()});const safe=structuredClone(result.preview);delete safe.requested?.credential;delete safe.requested?.credentialHash;d.content.append(el('p',{},'尚未寫入。請核對對象、範圍及理由後，再按下確認。'),table(['項目','內容'],[['操作',safe.operation],['對象',safe.before?.name||payload.name||safe.targetId],['原因',payload.reason],['跨環境影響',safe.affectsAllEnvironments?'本資料庫內的其他環境記錄也在此操作範圍內。':'僅目前登入的'+((safe.environment||api.person()?.environment)==='stable'?'正式站':'沙盒')+'。另一套資料庫的人員與登入狀態可在其後台個別核對。']]),el('details',{},el('summary',{},'查看完整修改前與修改內容'),el('pre',{},JSON.stringify(safe,null,2))));const requested=safe.requested||payload;if(payload.operation==='permissions.replace')d.content.append(table(['功能','目前有效','確認後設定'],(requested.overrides||[]).map(o=>[catalog.permissions.find(k=>k.key===o.permission)?.label||o.permission,scopes[safe.before?.permissions?.[o.permission]]||'未開放',o.effect==='deny'?'停用':('開放 · '+scopes[o.scope]+(o.expiresAt?' · 至 '+new Date(o.expiresAt).toLocaleString('zh-TW'):''))])));else if(payload.name)d.content.append(table(['欄位','目前','確認後'],[['姓名',safe.before?.name||'新增',payload.name],['職位',safe.before?.position||'—',payload.position||'—'],['角色',roles[safe.before?.role]||'—',roles[payload.role]||'—']]));const confirm=button('確認修改',()=>busy(confirm,d.status,async()=>{let receipt;
   try{receipt=await api.confirm(result.planId,'CONFIRM_IDENTITY_CHANGE');}
   catch(e){
    if(!e.verificationRequired)throw e;
    confirm.dataset.locked='true';
    d.content.append(button('核對這次寫入',()=>busy(checkReceipt,d.status,verifyReceipt)));
    const checkReceipt=d.content.lastElementChild;
    async function verifyReceipt(){
     const check=await api.read('identity.receipt',{planId:result.planId});
     if(!check.applied){d.status.textContent='目前尚無完成回執，可稍後再核對。';return;}
     await finish(check.targetId);
    }
    await verifyReceipt();return;
   }
   await finish(receipt.person?.employeeId);
   async function finish(targetId){
    d.close();await onDone();
    try{await refresh();}catch{if(!disposed)status.textContent='已保存。名單重新讀取失敗，請按「重新讀取」。';return;}
    if(!disposed)status.textContent='已保存'+(targetId?' · 固定 ID '+targetId:'')+(payload.operation==='employee.create'?(people.some(p=>p.employeeId===targetId)?' · 已從名單核對。':' · 目前名單尚未讀到這個 ID。'):'。');
   }}),'li-primary');d.content.append(el('div',{class:'li-actions'},button('取消',()=>d.close()),confirm));}
 function teamField(p){
  const known=new Map();
  for(const member of [...people,p,api.person()].filter(Boolean)){
   if(member.teamId)known.set(member.teamId,member.teamName||member.teamId);
  }
  const choices=[['','未指派'],...known];
  const canCreate=['owner','boss'].includes(api.person().role);
  if(canCreate)choices.push(['new','建立新團隊識別碼…']);
  const team=select('所屬團隊（選填）',choices,p?.teamId||'');
  team.input.addEventListener('change',()=>{
   if(team.input.value!=='new'||!canCreate)return;
   const id=crypto.randomUUID();
   team.input.add(new Option('新團隊 · '+id,id),team.input.options.length-1);
   team.input.value=id;
  });
  return team;
 }
 function editPerson(p){const d=dialog(p?'編輯人員':'新增人員');const name=field('姓名','text',p?.name||'',{required:true,maxLength:80}),position=field('職位','text',p&&pendingPerson(p)?'':p?.position||'',{maxLength:100});const permittedRoles=Object.entries(roles).filter(([r])=>r!=='owner'&&(api.person().role==='owner'||['designer','intern','accountant'].includes(r)));const role=select('角色',p&&pendingPerson(p)?[['','請指定角色'],...permittedRoles]:permittedRoles,p&&pendingPerson(p)?'':p?.role||'designer'),team=teamField(p),credential=field('新通行碼（LEAVES- 加 6 碼大寫英數字）','password','',{autocomplete:'new-password',minLength:13,maxLength:13}),reason=field('修改原因（至少 3 字）','text','',{required:true,minLength:3,maxLength:500});if(api.person().role==='supervisor'){role.input.disabled=true;team.input.disabled=true;}
 if(!p)credential.input.value=newPasscode();
 const form=el('form',{},el('div',{class:'li-grid'},name.node,position.node,role.node,team.node,...(!p?[credential.node]:[]),reason.node));const submit=el('button',{type:'submit',class:'li-primary'},'產生差異比較');form.append(el('div',{class:'li-actions'},submit));form.addEventListener('submit',e=>{e.preventDefault();busy(submit,d.status,async()=>{if(p&&pendingPerson(p)&&(!role.input.value||!position.input.value.trim()||!name.input.value.trim()))throw Error('請填寫員工姓名、職位並指定角色，再保存。');const payload={operation:p?'employee.update':'employee.create',...(p?{targetId:p.employeeId,expectedRevision:p.revision}:{}),name:name.input.value,position:position.input.value,role:role.input.value,teamId:team.input.value.trim()||null,reason:reason.input.value};if(!p){if(!/^LEAVES-[A-Z0-9]{6}$/.test(credential.input.value))throw Error('通行碼格式為 LEAVES- 加 6 碼大寫英數字');payload.credential=credential.input.value;}await previewChange(payload,()=>{credential.input.value='';d.close();});});});d.content.append(form);}
 async function detail(p){const at=seq,epoch=api.epoch?.();const response=await api.read('people.detail',{targetId:p.employeeId});if(disposed||at!==seq)return;p=response.person;const d=dialog('個人權限',{close:()=>api.cancelPreview()});d.box.classList.add('li-person-window');const me=api.person(),protectedPerson=p.employeeId===me.employeeId||p.role==='owner'||(me.role!=='owner'&&['boss','supervisor'].includes(p.role));let saving=false;
 const valid=()=>{if(!d.box.isConnected||disposed||api.epoch?.()!==epoch)throw Error('工作階段已變更，請重新開啟權限');};
 const actions=el('div',{class:'li-person-actions'}),summary=el('aside',{class:'li-person-summary'},el('div',{class:'li-profile-heading'},el('div',{class:'li-person-avatar','aria-hidden':'true'},'♙'),el('div',{},el('h3',{},p.name),el('p',{class:'li-note'},p.position||roles[p.role]))),el('div',{class:'li-identity-field'},el('span',{},'固定 ID · 唯讀'),el('code',{class:'li-code',title:'不可編輯或替換'},'🔒 '+p.employeeId)),el('div',{class:'li-identity-field'},el('span',{},'目前通行碼'),codeRow(p,d.status)),el('p',{class:'li-note'},'帳號狀態：'+stateLabels[p.state]),actions),permissions=el('section');
 const restore=button('還原角色預設',()=>busy(restore,d.status,async()=>{valid();if(saving)throw Error('上一項設定尚未完成');saving=true;paint();try{const r=await api.write('ui.permissions.restore',{targetId:p.employeeId,expectedRevision:p.revision});valid();p=r.person;d.status.textContent='已還原角色預設。';await refresh();}finally{saving=false;paint();}}));restore.disabled=protectedPerson||!api.can('permissions.delegate')||p.state!=='active';
 permissions.append(el('div',{class:'li-permission-header'},el('div',{},el('h3',{},'權限設定'),el('p',{class:'li-note'},'依角色預設開放；點擊功能按鈕即可儲存。綠色為已開放，灰色為未開放。')),restore));const groups=el('div');permissions.append(groups);
 function paint(){groups.replaceChildren();restore.disabled=saving||protectedPerson||!api.can('permissions.delegate')||p.state!=='active';const modules=new Map();for(const k of catalog.permissions){const label=({ai:'AI 與助手',assistant:'AI 與助手',quotation:'報價工具',cost:'成本與報價',quantity:'AI 與助手',progress:'進度與報表',reports:'進度與報表',people:'人員與管理',identity:'人員與管理',technical:'系統管理',workspace:'工作區與 SOP'})[k.module]||k.module||'其他功能';if(!modules.has(label))modules.set(label,[]);const enabled=!!p.permissions[k.key],locked=protectedPerson||!api.can('permissions.delegate')||forbidden(k)||p.state!=='active',b=button('',()=>busy(b,d.status,async()=>{valid();if(saving)throw Error('上一項設定尚未完成');saving=true;paint();try{const r=await api.write('ui.permissions.set',{targetId:p.employeeId,expectedRevision:p.revision,permission:k.key,enabled:!enabled});valid();p=r.person;d.status.textContent=k.label+' · '+(p.permissions[k.key]?'已開放':'未開放');await refresh();}catch(e){try{const latest=await api.read('people.detail',{targetId:p.employeeId});valid();p=latest.person;}catch{}throw e;}finally{saving=false;paint();}}),'li-permission-toggle');b.setAttribute('aria-pressed',String(enabled));b.disabled=locked||saving;b.title=locked?'此功能依角色或管理層級保護，請由相應管理權限維護':k.label;b.append(el('span',{},k.label),el('span',{},enabled?(scopes[p.permissions[k.key]]||'已開放'):'未開放'));modules.get(label).push(b);}for(const[label,buttons]of modules)groups.append(el('section',{class:'li-permission-group'},el('h3',{},label),el('div',{class:'li-permission-grid'},buttons)));}
 paint();d.content.append(el('div',{class:'li-person-layout'},summary,permissions));
 if(api.can('people.manage')&&!protectedPerson){actions.append(button('編輯資料',()=>editPerson(p),'li-primary'));for(const[op,label]of [['employee.suspend','停權'],['employee.offboard','離職停權'],['employee.rehire','復職並重發通行碼'],['credential.reset','重發通行碼']]){if((op==='employee.rehire'?p.state==='active':op==='credential.reset'&&p.state!=='active')||op==='employee.suspend'&&p.state!=='active'||op==='employee.offboard'&&p.state==='departed')continue;actions.append(button(label,()=>{const c=dialog(label),secret=field('新通行碼（LEAVES- 加 6 碼大寫英數字）','password','',{autocomplete:'new-password'}),needs=['employee.rehire','credential.reset'].includes(op);if(needs)secret.input.value=newPasscode();c.content.append(...(needs?[secret.node,button('重新產生',()=>{secret.input.value=newPasscode();})]:[]),el('p',{},'登入資格與既有工作階段將撤銷；固定 ID、姓名及歷史工時會保留。'));const b=button('確認'+label,()=>busy(b,c.status,async()=>{valid();if(needs&&!/^LEAVES-[A-Z0-9]{6}$/.test(secret.input.value))throw Error('通行碼格式不符');await previewChange({operation:op,targetId:p.employeeId,expectedRevision:p.revision,reason:'管理員於個人權限確認'+label,...(needs?{credential:secret.input.value}:{})},()=>{secret.input.value='';c.close();d.close();});}));c.content.append(b);}));}}
 if(me.role==='owner'&&!protectedPerson){const remove=button('永久刪除帳號',()=>busy(remove,d.status,async()=>{valid();const r=await api.read('ui.purge.preview',{targetId:p.employeeId,expectedRevision:p.revision});valid();const c=dialog('永久刪除帳號 · 核對範圍');c.content.append(el('p',{},'將永久移除 '+p.name+' 的帳號、通行碼與固定 ID。停權可保留全部歷史，永久刪除無法復原。'),table(['相關資料','筆數'],Object.entries(r.counts).map(([k,v])=>[k,String(v)])),el('p',{class:'li-note'},'原始歷史來源報表會保留；帳號與其來源對應會移除。'+(r.blocked?' 此帳號曾建立共用系統資料，需先完成資料交接，不能直接刪除。':'')));const typed=field('請輸入完整固定 ID 確認','text','',{autocomplete:'off'});c.content.append(typed.node);let submitting=false,finished=false;
 const sync=()=>{const locked=finished||submitting||r.blocked||typed.input.value!==p.employeeId;
 confirm.disabled=locked;confirm.dataset.locked=String(locked);};
 const confirm=button('永久刪除',()=>busy(confirm,c.status,async()=>{valid();if(typed.input.value!==p.employeeId)throw Error('固定 ID 不相符');submitting=true;sync();
 try{await api.write('ui.purge.commit',{planId:r.planId,confirmation:p.employeeId});finished=true;c.close();d.close();await refresh();}
 catch(error){if(error.verificationRequired||['INVALID_PREVIEW','PLAN_STALE','REVISION_CONFLICT'].includes(error.code)){
 finished=true;throw Error('請關閉預覽並重新讀取名單，核對帳號狀態後再操作。');}throw error;}
 finally{submitting=false;sync();}
 }),'li-danger');typed.input.addEventListener('input',sync);sync();c.content.append(confirm);}),'li-danger');actions.append(remove);}
 const metric=activity.get(p.employeeId);d.content.append(el('details',{class:'li-account-history'},el('summary',{},'登入與歷史紀錄'),...(metric?[el('p',{class:'li-note'},'登入 '+metric.loginCount+' 次 · 最近連線 '+(metric.lastSeenAt?new Date(metric.lastSeenAt).toLocaleString('zh-TW'):'—'))]:[]),table(['時間','操作','原因'],(response.history||[]).map(h=>[new Date(h.created_at).toLocaleString('zh-TW'),h.operation,h.reason]))));
 }

 await refresh();await updatePresence();const presenceTimer=setInterval(updatePresence,30000);root.append(el('p',{class:'li-note'},'在線狀態每30秒更新；關閉／斷線最遲約135秒轉離線。背景分頁另列，並非出勤認定。登入次數包含舊紀錄與新版成功登入。'));return{dispose(){disposed=true;clearInterval(presenceTimer);seq++;root.replaceChildren();},canHotSwap:()=>!document.querySelector('.li-dialog[open]')};
}

