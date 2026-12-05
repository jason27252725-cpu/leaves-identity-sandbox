const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const monthPattern = /^20\d{2}-(?:0[1-9]|1[0-2])$/;
const validDate = (s,m) => typeof s==='string' && s.startsWith(m+'-') && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
 Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const invalid = () => { throw new Error('月資料無法核對'); };
const fail = code => { throw Object.assign(new Error(code),{code}); };
const safeText = s => String(s).replace(/[^\p{L}\p{N} -]/gu,c=>'&#'+c.codePointAt(0)+';');
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
export async function monthFingerprint(data){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(data))));
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
function projectMonth(data,catalog,scope){
 if(![scope.month,scope.month+'-01'].includes(data?.month)||!Array.isArray(data.entries)||!Array.isArray(catalog))invalid();
 const names=new Map(),rows=new Map(),seen=new Set(),details=[];
 for(const p of catalog){
  if(!id(p.project_id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>500||names.has(p.project_id))invalid();
  names.set(p.project_id,p.name);
 }
 if(scope.projectId&&!names.has(scope.projectId))fail('FORBIDDEN');
 for(const e of data.entries){
  if(e.employee_id!==scope.subjectId||!validDate(e.work_date,scope.month)||!id(e.id)||seen.has(e.id)||
     !names.has(e.project_id)||!Number.isSafeInteger(e.planned_minutes)||e.planned_minutes<0||
     e.actual_minutes!==null&&(!Number.isSafeInteger(e.actual_minutes)||e.actual_minutes<0))invalid();
  seen.add(e.id);
  if(scope.projectId&&e.project_id!==scope.projectId)continue;
  const row=rows.get(e.project_id)||{projectId:e.project_id,name:names.get(e.project_id),actualMinutes:0,filledCount:0,unfilledCount:0};
  if(e.actual_minutes===null)row.unfilledCount++;
  else {row.actualMinutes+=e.actual_minutes;row.filledCount++;}
  if(!Number.isSafeInteger(row.actualMinutes))invalid();
  rows.set(e.project_id,row);
  if(scope.detailDate===e.work_date)details.push({id:e.id,projectId:e.project_id,date:e.work_date,description:e.description,actualMinutes:e.actual_minutes});
 }
 return {projects:[...rows.values()],...(scope.detailDate?{details}:{})};
}
// Only complete, unambiguous self-report utterances enter the local path.
function intent(text,previous){
 const q=text.trim().replace(/[？?。！!]+$/,'');
 const full=q.match(/^(?:請)?(?:查詢|列出|顯示)?(?:本人|我)(?:的)?\s*(20\d\d-\d\d)\s*(?:實填|已填|實際)?工時(?:摘要)?$/);
 if(full)return {month:full[1],projectId:null,detailDate:null};
 if(/^(?:[一二三四五六七八九十]+|\d{1,2})月我實際填了多少$/.test(q))return {clarify:'請指定年份與月份，例如「本人 2026-11 實填工時」。'};
 const explicitExport=q.match(/^(?:請)?(?:匯出|給我)\s*(?:本人\s*)?(20\d\d-\d\d)\s+([A-Za-z0-9_-]{1,128})\s+(?:的\s*)?Excel$/i);
 if(explicitExport)return {month:explicitExport[1],projectId:explicitExport[2],fileIntent:'export-xlsx'};
 if(/^這份給我\s*Excel$/i.test(q))return previous
  ? {...previous.scope,detailDate:null,fileIntent:'export-xlsx',expectedRevision:previous.revision}
  : {clarify:'這份月報已無法核對，請先重新查詢月報再匯出。'};
 if(!previous)return null;
 const scope=previous.scope;
 if(/^用表格拆開比較$/.test(q))return {...scope,format:'table'};
 const detail=q.match(/^([A-Za-z0-9_-]+)\s+(\d{1,2})\/(\d{1,2})\s*那筆$/);
 if(detail)return {...scope,projectId:detail[1],detailDate:scope.month.slice(0,4)+'-'+detail[2].padStart(2,'0')+'-'+detail[3].padStart(2,'0')};
 const file=q.match(/^(?:請)?(?:匯出|給我)\s*([A-Za-z0-9_-]+)\s*(?:的)?\s*Excel$/i);
 if(file)return {...scope,projectId:file[1],detailDate:null,fileIntent:'export-xlsx'};
 if(/^[^\s/]+ \d{1,2}\/\d{1,2} 那筆$/.test(q))return {clarify:'請提供唯一案件 ID 與日期。'};
 return null;
}
function render(plan){
 if(plan.status==='empty')return plan.month+' 本人當月查無填報明細。';
 const fmt=v=>v===null?'待補':String(v);
 const lines=[plan.month+' 本人月報｜來源：授權工時明細，單位：分鐘',
  '已填實際 '+fmt(plan.total.actualMinutes)+'，已填 '+plan.total.filledCount+' 筆，待補 '+plan.total.unfilledCount+' 筆。'];
 if(plan.presentation==='table'){
  lines.push('','| 案件 ID | 案名 | 已填分鐘 | 已填筆數 | 待補筆數 |','|---|---|---:|---:|---:|');
  for(const r of plan.rows)lines.push('| '+[safeText(r.projectId),safeText(r.name),fmt(r.actualMinutes),r.filledCount,r.unfilledCount].join(' | ')+' |');
 }else for(const r of plan.rows)lines.push('- '+safeText(r.projectId)+' '+safeText(r.name)+'：'+fmt(r.actualMinutes)+' 分鐘，待補 '+r.unfilledCount+' 筆');
 for(const e of plan.entries)lines.push('- '+safeText(e.date)+' '+safeText(e.description)+'：'+fmt(e.actualMinutes));
 return lines.join('\n');
}
export function createMonthlyHost({api,runtime,refreshAccess,loadPolicy,now=Date.now}){
 let sequence=0,memory=null;
 const binding=()=>JSON.stringify([api.epoch(),api.person()?.employeeId,api.person()?.environment,api.person()?.revision,api.person()?.permissions,runtime.getEngineStatus().activeVersion]);
 function clear(){sequence++;memory=null;}
 async function handle(text,signal,prior){
  const planner=runtime.activeMonthlyPlanner();
  const key=binding();
  const priorText=prior?.role==='assistant'&&typeof prior.content==='string'
   ? prior.content.replace(/\n\n\[開啟月報預覽與匯出\]\(#leaves-report-[a-f0-9-]{36}\)$/, '')
   : null;
  const previous=memory?.key===key&&now()<memory.expires&&priorText===memory.text?memory:null;
  const query=planner&&typeof text==='string'&&intent(text,previous);
  clear();
  if(!query)return null;
  const seq=sequence,expires=now()+600000;
  const check=()=>{
   if(signal?.aborted||seq!==sequence||key!==binding()||now()>=expires||runtime.activeMonthlyPlanner()!==planner)fail('STALE_SESSION');
   if(!api.person()?.environment||!id(api.person()?.employeeId)||!api.can('ai.use')||!api.can('progress.view'))fail('FORBIDDEN');
  };
  let policyRevision;
  async function authorize(){
   check();await refreshAccess();check();
   const policy=await loadPolicy();check();
   if(!policy?.enabled)fail('FORBIDDEN');
   if(policyRevision!==undefined&&policyRevision!==policy.revision)fail('STALE_SESSION');
   policyRevision=policy.revision;
  }
  try{
   await authorize();
   if(query.clarify)return {text:query.clarify};
   const {month,projectId=null,detailDate=null}=query,subjectId=api.person().employeeId;
   if(!monthPattern.test(month)||projectId!==null&&!id(projectId)||detailDate!==null&&(!projectId||!validDate(detailDate,month)))return {text:'請核對月份、案件 ID 與日期。'};
   const scope={month,subjectId,projectId,detailDate};
   const request={...scope,kind:'self-monthly-hours',format:query.format||'auto',fileIntent:query.fileIntent||'none'};
   if(planner(request)?.status!=='needs-data')invalid();
   const read=async(action,args)=>{check();const r=await api.progress(action,{...args,employeeId:subjectId},false,{signal});check();return r;};
   const catalog=await read('report.projects',{scope:'employee'});
   const data=await read('monthly.data',{month:month+'-01'});
   if(catalog?.ok===false||data?.ok===false)invalid();
   const projection=projectMonth(data,catalog.projects,scope),revision=await monthFingerprint(data);
   await authorize();
   const latest=await read('monthly.data',{month:month+'-01'});
   const latestRevision=await monthFingerprint(latest);
   check();
   if(query.expectedRevision!==undefined&&(query.expectedRevision!==revision||query.expectedRevision!==latestRevision)){
    return {text:'月報資料已更新，請重新查詢並核對結果後再匯出。'};
   }
   if(latestRevision!==revision)fail('STALE_SESSION');
   const result=planner(request,{status:'ok',scope,revision,...projection,exportPreviewAllowed:api.can('reports.export') && (!projectId || data.reportProjects?.filter(p=>p.project_id===projectId).length===1)});
   if(!['empty','ready'].includes(result?.status))invalid();
   const answer={text:render(result)+(detailDate&&result.status==='ready'&&!result.entries.length?'\n指定日期查無明細。':'')};
   if(result.attachment?.kind==='export-preview-request'&&request.fileIntent==='export-xlsx'&&api.can('reports.export')){
    answer.action={kind:'monthly-export',employeeId:subjectId,month:month+'-01',project:projectId,
     revision,check:()=>{check();if(!api.can('reports.export'))fail('FORBIDDEN');},
     authorize:async()=>{await authorize();if(!api.can('reports.export'))fail('FORBIDDEN');}};
   }else if(request.fileIntent==='export-xlsx')answer.text+='\n無可用匯出預覽。';
   check();
   if(request.fileIntent!=='export-xlsx'||answer.action){
    memory={key,expires,text:answer.text,scope,revision};
   }
   return answer;
  }catch(e){
   if(signal?.aborted||seq!==sequence||key!==binding()||e.code==='STALE_SESSION')fail('STALE_SESSION');
   return {text:['FORBIDDEN','SCOPE_FORBIDDEN','AUTH_REQUIRED','AUTH_REVOKED'].includes(e.code)?'目前無權讀取此月報。':'目前無法核對月報，請重新查詢。'};
  }
 }
 return {handle,clear};
}
