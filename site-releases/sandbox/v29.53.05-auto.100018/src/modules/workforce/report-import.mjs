import {el,button,dialog,busy,select,table,errorText} from '../shared/dom.mjs';
import {readExcel} from './excel-reader.mjs';
import {reportChoices,openSheetView} from './import-source.mjs';
import {compareReport,rangeWarnings,hours as showMinutes,canApply,nextStep} from './import-compare.mjs';

function localSummary(data){
 const total=data.rows.reduce((sum,r)=>sum+(r.minutes??r.actualMinutes??0),0);
 const empty=data.rows.filter(r=>r.headings&&!r.code&&!r.projectName).length;
 return [data.rows.length+' 筆',showMinutes(total),empty?'案件標題空白 '+empty+' 筆':'',data.issues.length?'格式待核對 '+data.issues.length+' 項':''].filter(Boolean).join(' · ');
}
const monthOf=data=>data.month?.slice(0,7)||[...new Set(data.rows.map(r=>(r.start||r.date||'').slice(0,7)))].join('、')||'待核對';
const entryDetail=r=>r?[r.business,r.workType,r.description,'預 '+showMinutes(r.plannedMinutes),'實 '+showMinutes(r.actualMinutes)].filter(Boolean).join(' · '):'尚未採用';

export async function openReportImport(api,file,onSaved=()=>{},context={}){
 const person=api.person(),actor=person?.employeeId,epoch=api.epoch?.();
 const permissionStamp=p=>JSON.stringify([p?.role,p?.revision,p?.permissions]);
 const initialAccess=permissionStamp(person);
 const sameSession=()=>!!actor&&actor===api.person()?.employeeId&&epoch===api.epoch?.()&&permissionStamp(api.person())===initialAccess;
 const d=dialog('預覽 Excel 報表');d.box.classList.add('li-import-intake');
 const input=el('input',{type:'file',accept:'.xlsx'}),choose=el('label',{class:'li-field'},'選擇 Excel 檔案',input),pane=el('div');
 d.content.append(choose,pane);
 let serial=0;
 async function load(f){
  const ticket=++serial;pane.replaceChildren();d.status.textContent='讀取工作表中…';
  const current=()=>sameSession()&&d.box.open&&ticket===serial;
  try{
   const book=context.book&&f===file?context.book:await readExcel(f);
   if(!current())return;
   const choices=context.book===book&&context.choices?context.choices:reportChoices(book);
   if(!choices.length)throw Error('找不到可比對的專案月報表、工時明細或結算表。請確認選擇的檔案。');
   const picker=select('工作表',choices.map((x,i)=>[String(i),x.sheet.name]),'0'),summary=el('p'),period=el('p');
   const change=()=>{const data=choices[Number(picker.input.value)].data;summary.textContent='初步比對　'+localSummary(data);period.textContent='期間　'+monthOf(data);};
   picker.input.onchange=change;change();
   pane.append(el('p',{},f.name),picker.node,period,summary,button('開啟預覽並分析',()=>{
    if(!current())return;
    const choice=choices[Number(picker.input.value)];d.close();
    startAnalysis(api,book,choice,f.name,onSaved,context,sameSession);
   },'li-primary'));
   choose.hidden=true;d.status.textContent='';
  }catch(error){if(current()){choose.hidden=false;d.status.textContent=errorText(error);}}
 }
 input.onchange=()=>{if(input.files[0])load(input.files[0]);};
 if(file)await load(file);return d;
}

function startAnalysis(api,book,choice,fileName,onSaved,context,sameSession){
 const {sheet,data}=choice,chat=context.createReply?.(),original=book.sheets.find(s=>s.get('R1').replace(/\s/g,'')==='專案月報表');
 const initial=original?.name|| (sheet.get?sheet.name:book.sheets[0].name);
 let big,jump,version=0,saving=false,finished=false,aiController;
 const body=chat?.body||el('section'),actions=chat?.actions||el('div',{class:'li-toolbar'});
 const details=chat?.log.closest('details');if(details)details.hidden=true;
 const state=el('p',{class:'li-status','aria-live':'polite'});
 const progress=(text,phase)=>{if(chat)chat.progress.update(text,phase);else state.textContent=text;};
 const current=()=>sameSession()&&(chat?chat.root.isConnected:!!big?.box.open);
 function showSheet(name,ref){
  if(!sameSession())return;
  if(!big?.box.open){
   const view=dialog(fileName,{modal:!chat,width:innerWidth<900?innerWidth-16:Math.min(1050,innerWidth*.62),height:Math.min(780,innerHeight-50),close:()=>{
    if(big===view){big=null;if(!chat)aiController?.abort();}
   }});
   big=view;view.box.classList.add('li-import-view');
   if(chat&&innerWidth>=1000)view.box.style.left='8px';
   if(!chat)view.content.append(state,body,actions);
   else view.content.append(button('回到聊天比對',()=>{view.close();chat.root.scrollIntoView({block:'nearest'});}));
   jump=openSheetView(view,book,initial);
  }
  if(name&&ref)jump(name,ref);
 }
 showSheet();
 if(chat){chat.root.dataset.reportImport='';chat.root.scrollIntoView({block:'nearest'});}
 const sourceOf=row=>row.sheetName||sheet.name;
 const link=(row,ref)=>button(ref,()=>showSheet(sourceOf(row),ref),'li-import-ref');
 function retry(){if(!saving&&!finished)analyze();}
 function baseActions(){actions.replaceChildren();if(chat)actions.append(button('查看原表',()=>showSheet()));actions.append(button('重新比對',retry));}
 function issueList(){
  return data.issues.map(issue=>{
   const ref=issue.match(/\b([A-Z]{1,3}[1-9]\d*)\b/)?.[1],name=sheet.get?sheet.name:book.sheets.find(s=>issue.startsWith(s.name+' · '))?.name;
   return el('p',{},name&&ref?button(ref,()=>showSheet(name,ref),'li-import-ref'):null,issue);
  });
 }
 async function analyze(){
  const token=++version;aiController?.abort();actions.replaceChildren();body.replaceChildren();progress('正在核對 '+sheet.name+' · '+localSummary(data),'preview');
  const check=()=>{if(!current()||token!==version)throw Error('來源或工作階段已變更');};
  try{
   if(data.issues.length){body.append(...issueList());baseActions();progress('請修正來源後重新選檔。','blocked');return;}
   const {result,payload}=await compareReport(api,choice,book.source,check);check();
   const warnings=rangeWarnings(context,data,result,payload);
   const counts={};for(const r of result.rows)counts[r.status]=(counts[r.status]||0)+1;
   const summary=Object.entries(counts).map(([s,n])=>s+' '+n+' 筆').join('、');
   body.append(el('p',{},fileName+' · '+sheet.name+' · '+monthOf(data)),el('p',{},summary+' · '+localSummary(data)));
   if(data.kind==='import')body.append(el('p',{},'此檔以「工時明細」逐筆核對。'));
   if(data.legacyMonth&&result.rows.some(r=>!r.employeeId)){
    body.append(el('p',{},link(data.rows[0],'AL2'),' 人員待核對。請核對表頭的員工編號及姓名與沙盒的人員對應，再重新選檔。'));
   }
   const items=result.rows.map((r,i)=>{
    const a=data.rows[i],resolved=payload.rows[i],ref=a.headings?.[0]||a.cell;
    const before=data.kind==='import'?r.before?.actualMinutes:r.before,after=data.kind==='import'?a.actualMinutes:a.minutes;
    const diff=(old,value)=>value==null||(old==null&&r.status!=='新增')?'—':showMinutes(value-(old??0));
    const delta=data.kind==='import'?'預 '+diff(r.before?.plannedMinutes,a.plannedMinutes)+' · 實 '+diff(before,after):diff(before,after);
    const src=el('div',{},a.name||data.name||'', ' · ',a.date||a.start,' ',resolved.code||'', ' ',resolved.projectName||'案件未填');
    if(ref)src.append(el('div',{},sourceOf(a)+' ',link(a,ref)));
    if(a.sources?.length)src.append(el('details',{},el('summary',{},'工時來源 '+a.sources.length+' 格'),...a.sources.map(cell=>link(a,cell))));
    const old=data.kind==='import'?entryDetail(r.before):[r.before==null?(r.status==='新增'?'尚未採用':'—'):showMinutes(r.before),...(r.history||[]).map(h=>'歷史 '+h.sheet+' · '+showMinutes(h.minutes))].join(' ／ ');
    return [src,old,data.kind==='import'?entryDetail(a):showMinutes(after),delta,r.status,nextStep(r.status,a)];
   });
   const comparison=table(['人員／案件與來源','原值','Excel 值','差額','狀態','下一步'],items);
   comparison.classList.add('li-import-comparison');
   [...comparison.querySelectorAll('tbody tr')].forEach((tr,i)=>{
    const row=data.rows[i],ref=row.headings?.[0]||row.cell;
    if(canApply(result.rows[i].status)||!ref)return;
    tr.dataset.conflict='';tr.onclick=e=>{if(!e.target.closest('button,details'))showSheet(sourceOf(row),ref);};
   });
   body.append(comparison);baseActions();
   const accept=el('input',{type:'checkbox'});
   if(warnings.length)body.append(el('label',{},accept,' '+warnings.join('、')+'。我已核對匯入範圍。'));
   const blocked=result.rows.some(r=>!canApply(r.status)),changed=result.rows.filter(r=>['新增','修改'].includes(r.status)).length;
   const save=button('確認匯入',async()=>{
    if(save.disabled||saving||finished||!current()||token!==version)return;
    if(warnings.length&&!accept.checked){progress('請先勾選已核對匯入範圍。','needs-input');return;}
    saving=true;save.disabled=true;
    progress('後端正在覆核權限與資料版本…','applying');
    try{
     const receipt=await api.progress(data.kind+'.save',{...payload,signature:result.signature,confirm:'IMPORT'},true);
     if(receipt?.ok!==true||receipt.signature!==result.signature||receipt.changed!==changed||!Array.isArray(receipt.rows)||receipt.rows.length!==result.rows.length||receipt.rows.some((r,i)=>r.status!==result.rows[i].status))throw Error('寫入回執不完整，請重新比對以確認結果。');
     finished=true;if(!sameSession())return;
     window.dispatchEvent(new CustomEvent('leaves:report-imported',{detail:{employeeId:api.person().employeeId}}));
     if(current()){
      actions.replaceChildren();if(chat)actions.append(button('查看原表',()=>showSheet()));
      if(chat){details.hidden=false;chat.record(sheet.name+' · '+monthOf(data)+' · 已寫入 '+receipt.changed+' 筆 · 核對碼 '+receipt.signature,'complete');}
      progress('匯入完成，後端確認寫入 '+receipt.changed+' 筆。','complete');
      if(data.kind==='import'&&api.openDaily)for(const day of [...new Set(data.rows.map(x=>x.date))].sort())actions.append(button(day,()=>{if(sameSession()){big?.close();api.openDaily({date:day});}}));
     }
     try{await onSaved();}catch{if(current())progress('已完成匯入，請重新整理報表。','complete');}
    }catch(error){if(current())progress(errorText(error)+' 請重新比對後核對結果。','recovery-required');}
    finally{saving=false;}
   },'li-primary');
   save.disabled=blocked||!changed;actions.append(save);
   if(api.can('ai.use')){
    const aiState=el('p',{'aria-live':'polite',class:'li-note'});
    const ask=button('請 AI 說明差異',()=>busy(ask,aiState,async()=>{
     check();aiController=new AbortController();
     const reply=await api.chat('以繁體中文說明此次 Excel 工時核對結果：'+JSON.stringify({summary,changes:result.rows.slice(0,40).map((r,i)=>({status:r.status,cell:data.rows[i].cell,minutes:data.rows[i].minutes??data.rows[i].actualMinutes}))}),{signal:aiController.signal});
     check();aiState.textContent=reply.text;
    }));body.append(ask,aiState);
   }
   progress(blocked?'有待核對項目，點選衝突列查看原表。':changed?'核對完成，請確認匯入。':'核對完成，資料相同。',blocked?'blocked':changed?'awaiting-approval':'no-change');
  }catch(error){
   if(current()&&token===version){
    body.replaceChildren(...data.rows.filter(a=>a.headings&&!a.projectName&&!a.code).map(a=>el('p',{},link(a,a.headings[0]),' · '+showMinutes(a.minutes)+' · '+nextStep('案件待核對',a))));
    baseActions();progress(errorText(error),'failed');
   }
  }
 }
 analyze();
}
export function openBalanceEditor(api,record,onSaved){
 const creating=record.revision===0;const d=dialog(creating?'補登結算來源':'更正結算來源'),value=el('input',{type:'number',min:0,step:'any',value:creating?'':record.minutes/60}),reason=el('input',{type:'text',maxLength:200});
 const line=el('div');d.content.append(el('p',{},record.name+' · '+record.projectName+' · '+record.start+' 至 '+record.end),
  el('label',{class:'li-field'},'更正後小時',value),el('label',{class:'li-field'},'更正原因',reason),line);
 let seq=0;const invalidate=()=>{seq++;line.replaceChildren();};value.oninput=reason.oninput=invalidate;
 const compare=button('核對更正',()=>busy(compare,d.status,async()=>{
  invalidate();const generation=seq;const note=reason.value.trim(),minutes=Number(value.value)*60;
  if(!note||value.value===''||!Number.isSafeInteger(Math.round(minutes))||Math.abs(minutes-Math.round(minutes))>1e-8||minutes<0)throw Error('請核對時數並填寫更正原因。');
  const data={rows:[{employeeCode:record.employeeCode,name:record.name,business:record.business,code:record.legacyCode,projectName:record.projectName,period:record.period,start:record.start,end:record.end,minutes:Math.round(minutes),reason:note}],source:record.source};
  const r=await api.progress('balance.preview',data);if(generation!==seq||!d.box.isConnected)return;
  if(r.rows[0].revision!==record.revision)throw Error('資料已有更新，請重新查詢。');
  if(r.rows[0].status!==(creating?'新增':'修改'))throw Error(r.rows[0].status);
  const confirm=button('確認更正',()=>busy(confirm,d.status,async()=>{
   if(generation!==seq)return;try{await api.progress('balance.save',{...data,signature:r.signature,confirm:'IMPORT'},true);}
   catch(e){confirm.dataset.locked='true';throw e;}d.close();await onSaved();
  }),'li-primary');line.append(el('p',{},(creating?'尚無來源':showMinutes(r.rows[0].before))+' → '+showMinutes(minutes)),confirm);
 }));d.content.append(compare);
}
