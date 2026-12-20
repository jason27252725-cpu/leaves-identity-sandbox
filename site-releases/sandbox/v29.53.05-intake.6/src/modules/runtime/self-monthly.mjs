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
     (e.project_id!==null&&!names.has(e.project_id))||!Number.isSafeInteger(e.planned_minutes)||e.planned_minutes<0||
     e.actual_minutes!==null&&(!Number.isSafeInteger(e.actual_minutes)||e.actual_minutes<0))invalid();
  seen.add(e.id);
  if(scope.internal){
   if(e.project_id!==null||e.work_date!==scope.detailDate||!matchesMarker(e.description,scope.marker))continue;
  }else if(scope.projectId&&e.project_id!==scope.projectId)continue;
  else if(e.project_id===null)fail('INTERNAL_SCOPE_REQUIRED');
  const row=rows.get(e.project_id)||{projectId:e.project_id,name:e.project_id===null?'公司內部':names.get(e.project_id),actualMinutes:0,filledCount:0,unfilledCount:0};
  if(e.actual_minutes===null)row.unfilledCount++;
  else {row.actualMinutes+=e.actual_minutes;row.filledCount++;}
  if(!Number.isSafeInteger(row.actualMinutes))invalid();
  rows.set(e.project_id,row);
  if(scope.detailDate===e.work_date)details.push({id:e.id,projectId:e.project_id,date:e.work_date,description:e.description,actualMinutes:e.actual_minutes});
 }
 return {projects:[...rows.values()],...(scope.detailDate?{details}:{})};
}
// Parse a single internal workday. Consume every selector so an unfamiliar
// condition cannot silently turn into a broader read.
function internalDayIntent(text){
 if(!/(?:工時|月報|紀錄|記錄|明細)/u.test(text))return null;
 const clarify={clarify:'請明確指定本人、公司內部工時及一個完整日期。可加上工作內容標記。'};
 if(!/(?:公司內部|內部事務)/u.test(text)){
  const unscopedLabel=/(?:本人|我的)/u.test(text)&&/20\d{2}-\d{2}-\d{2}/u.test(text)&&
   /(?:合成紀錄|合成記錄|內容標記|標記)/u.test(text)&&!/(?:案號|案件)/u.test(text);
  return unscopedLabel?{clarify:'請指定查詢範圍為公司內部或具名案件。'}:null;
 }
 if(/(?:匯出|Excel|試算表)/iu.test(text))return {clarify:'公司內部工時明細只提供查詢。'};
 // Presentation clauses cannot add filters or supply numeric results.
 const [selection,...presentation]=text.split(/[。；;]/u);
 if(presentation.some(part=>!/^\s*(?:不要列其他資料|請分開列出\s*\d+\s*分鐘、已填\s*0\s*與空白待補(?:，並回報實填合計及未填筆數)?|請列出明細|請回報實填合計及未填筆數)\s*$/u.test(part)))return clarify;
 let filters=selection;
 let marker=null;
 const marked=filters.match(/(?:合成紀錄|合成記錄|工作內容標記|內容標記|標記)\s*(?:為|是|[:：])?\s*(?:「([^「」\n]{1,128})」|([\p{L}\p{N}_-]{1,128}))$/u);
 if(marked){
  marker=(marked[1]??marked[2]).trim();
  if(!marker)return clarify;
  filters=filters.slice(0,marked.index);
 }
 // Standalone month is optional, but must agree with the required full day.
 let subject=0,internal=0,day=null,month=null;
 const token=/\s+|[，,、]|(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日|20\d{2}-\d{2}(?:-\d{2})?|本人|我的?|公司內部|內部事務|請|只查|只列|查詢|查|列出|顯示|的|在|於|當日|單日|月報|工時|明細|紀錄|記錄/uy;
 for(let i=0;i<filters.length;){
  token.lastIndex=i;
  const match=token.exec(filters);
  if(!match)return clarify;
  const [raw,year,monthNumber,dayNumber]=match;
  const word=year ? year+'-'+monthNumber.padStart(2,'0')+'-'+dayNumber.padStart(2,'0') : raw;
  i=token.lastIndex;
  if(/^(本人|我)/u.test(word))subject++;
  if(word==='公司內部'||word==='內部事務')internal++;
  if(word.length===10&&word.startsWith('20')){if(day)return clarify;day=word;}
  if(word.length===7&&word.startsWith('20')){if(month)return clarify;month=word;}
 }
 if(subject!==1||internal!==1||!day||!validDate(day,month??day.slice(0,7)))return clarify;
 return {month:day.slice(0,7),detailDate:day,internal:true,marker};
}
function matchesMarker(description,marker){
 if(typeof description!=='string'||!description.trim()||description.length>500)invalid();
 if(marker===null)return true;
 // Separators delimit a literal label. Hyphens and underscores belong to the label.
 const boundary=c=>!c||/^[\s\p{P}]$/u.test(c)&&c!=='-'&&c!=='_';
 let from=0;
 while(from<description.length){
  const i=description.indexOf(marker,from);
  if(i<0)return false;
  if(boundary(description[i-1])&&boundary(description[i+marker.length]))return true;
  from=i+1;
 }
 return false;
}
// Only complete, unambiguous self-report utterances enter the local path.
function intent(text,previous){
 const q=text.trim().replace(/[？?。！!]+$/,'');
 const internal=internalDayIntent(q);
 if(internal)return internal;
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
 if(plan.internal&&!plan.entries.length)return plan.day+' 本人公司內部工時在指定條件下查無明細。';
 if(plan.status==='empty')return plan.month+' 本人當月查無填報明細。';
 const fmt=v=>v===null?'待補':String(v);
 const title=plan.internal?plan.day+' 本人公司內部工時':plan.month+' 本人月報';
 const lines=[title+'｜來源：授權工時明細，單位：分鐘',
  '已填實際 '+fmt(plan.total.actualMinutes)+'，已填 '+plan.total.filledCount+' 筆，待補 '+plan.total.unfilledCount+' 筆。'];
 if(plan.presentation==='table'){
  lines.push('','| 案件 ID | 案名 | 已填分鐘 | 已填筆數 | 待補筆數 |','|---|---|---:|---:|---:|');
  for(const r of plan.rows)lines.push('| '+[r.projectId===null?'—':safeText(r.projectId),safeText(r.name),fmt(r.actualMinutes),r.filledCount,r.unfilledCount].join(' | ')+' |');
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
   if(!monthPattern.test(month)||projectId!==null&&!id(projectId)||detailDate!==null&&((!projectId&&!query.internal)||!validDate(detailDate,month)))return {text:'請核對月份、案件 ID 與日期。'};
   const scope={month,subjectId,projectId,detailDate,...(query.internal?{internal:true,marker:query.marker}:{})};
   const request={...scope,kind:'self-monthly-hours',format:query.format||'auto',fileIntent:query.fileIntent||'none'};
   if(!query.internal&&planner(request)?.status!=='needs-data')invalid();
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
   if(query.internal){
    // X1 1.4.0 requires a real project ID for dated detail. This read-only
    // Host result has no export action and establishes no export context.
    const rows=projection.projects.map(row=>({...row,actualMinutes:row.filledCount?row.actualMinutes:null}));
    return {text:render({internal:true,day:detailDate,presentation:'table',total:rows[0],rows,entries:projection.details})};
   }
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
   if(e.code==='INTERNAL_SCOPE_REQUIRED')return {text:'這個月含公司內部明細，請指定本人公司內部工時及完整日期，或指定案件查詢。'};
   return {text:['FORBIDDEN','SCOPE_FORBIDDEN','AUTH_REQUIRED','AUTH_REVOKED'].includes(e.code)?'目前無權讀取此月報。':'目前無法核對月報，請重新查詢。'};
  }
 }
 return {handle,clear};
}
