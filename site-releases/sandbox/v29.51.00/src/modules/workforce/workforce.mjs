import {openReportImport,openBalanceEditor} from './report-import.mjs';
import {settlementDocument,blankProjectWorkbook} from './settlement.mjs';
import {templatePreview} from './workbook-preview.mjs';
import {mountCompanyPreview} from './company-preview.mjs';
import {companyWorkbook,blankMonthlyWorkbook} from './company-form.mjs';
import {buildMonthly,monthlyWorkbook,styles,unrecordedWorkdays} from './monthly.mjs';
import {leaveKinds,leaveStates,mountLeaves} from './monthly.mjs';
import {mountHistory} from './history.mjs';
import {mountReportQuestion} from './report-ai.mjs';
import {el,button,field,select,table,dialog,busy,errorText,localDate,hours} from '../shared/dom.mjs';
import {workTimes,hoursToMinutes,hoursInputValue,hourDraftValues,periodStart,summarizeReport,reportCSV} from './model.mjs';
import {reportWorkbook} from './xlsx.mjs';
import {businessOptions as business,workFields} from './work-fields.mjs';
import {canOpenProjectCatalog,projectCatalogAccess,openProjectCatalog,openProjectMilestones,openReportNote} from './work-admin.mjs';
import {ensureWorkbenchStyles,workbench,renderGrid,detailFields} from './workbench.mjs';
import {annualProjectData,annualProjectRows,annualProjectWorkbook,annualYearLabel,parseAnnualYear,projectYearStatus} from './annual.mjs';
function download(name,blob){const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const tabLabels={
 daily:'每日工作',monthly:'月報彙整',reports:'年度／專案報表',month:'出勤與月結',plans:'週／月計畫',history:'歷史來源報表'
};
const businessLabel=type=>business.find(([key])=>key===type)?.[1]||type||'—';
const weekday=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',weekday:'short'});
const dayLabel=day=>day.replaceAll('-','/')+'（'+weekday.format(new Date(day+'T12:00:00+08:00'))+'）';
const dayPlus=(day,days)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const timeLabel=value=>value===null||value===undefined?'待補實際':hours(value)+' h';
function tally(items,pick){return items.reduce((total,item)=>total+(pick(item)||0),0);}
function slot(node,...children){node.replaceChildren(...children.flat().filter(Boolean));}
export async function mountWorkforce(root,api){
 let disposed=false,epoch=0,tab=api.can('progress.view')||!api.can('reports.export')?'daily':'reports',staff=[],selected=api.person().employeeId,rosterNotice='';
 const status=el('p',{class:'li-status','aria-live':'polite'}),body=el('div',{class:'li-wf-body'}),
  tabs=el('nav',{class:'li-wf-tabs','aria-label':'工時工作區',role:'tablist'}),
  person=select('查閱人員',[[selected,api.person().name]],selected),date=field('日期','date',localDate()),
  monthPicker=field('月份','month',date.input.value.slice(0,7)),
  title=el('h1'),subtitle=el('p',{class:'li-wf-subtitle'}),headingActions=el('div',{class:'li-wf-main-actions'}),
  extraFilters=el('div',{class:'li-wf-filter-extra'}),viewTools=el('div',{class:'li-wf-view-tools-host'}),
  footerSummary=el('div',{class:'li-wf-summary'});
 const settlementView={kind:null,state:{}};
 const reportFilter={scope:'employee',year:date.input.value.slice(0,4),period:'year',projectId:'',queried:false};
 const views=new Map();
 let returnReport=null,planKind='week';
 function settings(key){
  if(!views.has(key)){
   if(views.size>=24)views.delete(views.keys().next().value);
   views.set(key,{});
  }
  return views.get(key);
 }
 function hasTab(key){
  if(!Object.hasOwn(tabLabels,key))return false;
  if(key==='reports')return api.can('reports.export');
  if(key==='history')return api.person()?.permissions?.['reports.export']==='company';
  return true;
 }
 function useWorkbench(options){
  const wb=workbench(options);
  body.append(wb.node);
  slot(viewTools,wb.tools);
  return wb;
 }
 function summarize(pairs){slot(footerSummary,pairs.map(([label,value])=>el('span',{},label+' ',el('strong',{},value))));}
 function reportQuestion(at,year){
  if(!api.can('ai.use')||!api.can('reports.export')||typeof api.chat!=='function')return null;
  return button('詢問 AI',()=>{
   const d=dialog('詢問 AI');
   mountReportQuestion(d.content,api,{scope:'employee',year:Number(year),projectId:null,employeeId:selected},()=>check(at));
  });
 }
 async function navigate(route){
  if(!hasTab(route.tab))return;
  if(route.own!==false){selected=api.person().employeeId;person.input.value=selected;}
  if(route.date)date.input.value=route.date;
  tab=route.tab;await load();
 }
 const check=at=>{if(disposed||at!==epoch)throw Object.assign(Error('畫面已切換'),{code:'STALE_SESSION'});};
 const progress=(action,payload={},write=false)=>api.progress(action,{employeeId:selected,...payload},write);
 const read=async(action,payload,at)=>{const r=await progress(action,payload);check(at);return r;};
 for(const [key,label] of Object.entries(tabLabels)){
  if(!hasTab(key))continue;
  const b=button(label,()=>{tab=key;load();});b.dataset.tab=key;b.setAttribute('role','tab');
  tabs.append(b);
 }
 const createProject=button('專案管理',()=>openProjectCatalog(api,staff,()=>{}),'li-wf-project');
 createProject.hidden=!canOpenProjectCatalog(api);
 tabs.append(createProject);
 projectCatalogAccess(api).then(allowed=>{if(!disposed)createProject.hidden=!allowed;}).catch(()=>{});
 const sync=button('重新讀取',()=>load());
 person.input.addEventListener('change',()=>{selected=person.input.value;load();});
 date.input.addEventListener('change',()=>{if(date.input.value)reportFilter.year=date.input.value.slice(0,4);load();});
 monthPicker.input.addEventListener('change',()=>{
  if(!monthPicker.input.value)return;
  date.input.value=monthPicker.input.value+'-01';
  reportFilter.year=monthPicker.input.value.slice(0,4);
  load();
 });
 ensureWorkbenchStyles();
 root.classList.add('li-workforce-shell');
 const host=root.closest('.li-dialog');
 host?.classList.add('li-workforce-dialog');
 if(!host)root.classList.add('li-wf-standalone');
 root.replaceChildren(tabs,
  el('div',{class:'li-wf-heading'},el('div',{class:'li-wf-heading-text'},title,subtitle),headingActions),
  el('div',{class:'li-wf-filters'},el('div',{class:'li-wf-filter-actions'},date.node,monthPicker.node,person.node,extraFilters,sync),viewTools),
  body,el('div',{class:'li-wf-footer'},footerSummary,status));
 async function load(){
  const at=++epoch;
  body.replaceChildren();slot(extraFilters);slot(headingActions);slot(viewTools);slot(footerSummary);
  delete status.dataset.state;
  title.textContent=tabLabels[tab];subtitle.textContent='';
  const byMonth=tab==='monthly'||tab==='month';
  date.node.hidden=byMonth||tab==='reports'||tab==='history';
  monthPicker.node.hidden=!byMonth;
  monthPicker.input.value=date.input.value.slice(0,7);
  person.node.hidden=tab==='history';
  date.node.querySelector('span').textContent=tab==='plans'?'起日':'日期';
  status.textContent='讀取中…';
  for(const b of tabs.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===tab));
  try{
   await syncRoster(at);
   if(!date.input.value)throw Error('請選擇日期');
   const ym=date.input.value.slice(0,7).replace('-','/');
   const who=selected===api.person().employeeId?'本人':staff.find(p=>p.employeeId===selected)?.name||'所選人員';
   subtitle.textContent=tab==='history'?'公司 Excel 歷史來源':(tab==='reports'?String(Number(reportFilter.year)-1911)+' 年':tab==='daily'?dayLabel(date.input.value):ym)+' · '+who;
   if(returnReport&&tab==='monthly')headingActions.append(button('返回剛才的工時查詢',()=>{
    const old=returnReport;returnReport=null;selected=old.person;person.input.value=selected;date.input.value=old.date;tab='reports';load();
   }));
   if(tab==='daily')await daily(at);
   if(tab==='monthly')await monthly(at);
   if(tab==='plans')await plans(at);
   if(tab==='month')await month(at);
   if(tab==='reports')await reports(at);
   if(tab==='history')await mountHistory(body,api,()=>check(at));
   check(at);status.textContent=rosterNotice||'已同步';
  }catch(e){
   if(!disposed&&at===epoch){
    status.textContent=errorText(e);
    status.dataset.state='error';
   }
  }
 }
 async function daily(at){
  const day=date.input.value;
  const [review,projectData]=await Promise.all([read('day.view',{date:day},at),read('projects.list',{assignedOnly:true,workDate:day},at)]);
  const entries=review.entries.filter(e=>e.work_date===day),isOwn=selected===api.person().employeeId;
  const projectMap=new Map([...projectData.projects,...(review.reportContext?.reportProjects||review.reportProjects||[])].map(p=>[p.project_id,p]));
  if(api.can('reports.export')&&entries.some(e=>e.project_id&&!e.project_name&&!e.projectName&&!projectMap.has(e.project_id))){
   try{
    const reports=await read('report.projects',{scope:'employee'},at);
    for(const project of reports.projects||[])if(!projectMap.has(project.project_id))projectMap.set(project.project_id,project);
   }catch(error){if(error.code==='STALE_SESSION')throw error;}
  }
  const historicalName=e=>e.project_name||e.projectName||projectMap.get(e.project_id)?.name||(e.project_id?'既有專案':'公司內部');
  const edit=e=>entryForm(e,projectData.projects,review.closed,{style:review.reportStyle});
  const writable=isOwn&&api.can('progress.edit')&&!review.closed;
  const create=button('新增每日工作',()=>edit(null));
  create.disabled=!writable;headingActions.append(create);
  if(typeof api.openDaily==='function'){
   const send=button(day===localDate()?'送出當日進度':'送出此日補填',()=>api.openDaily({date:day}),'li-primary');
   send.disabled=!writable;headingActions.append(send);
  }
  const filters=select('狀態',[['all','全部工作'],['pending','待補實際'],['saved','已填實際']],'all');
  const ask=reportQuestion(at,day.slice(0,4));
  slot(extraFilters,filters.node,ask);
  const state=settings('daily:'+selected+':'+day);
  const wb=useWorkbench({state,title:'工作明細',label:'當日工作明細'});
  const leaveView=el('section');
  const showLeaves=()=>{
   wb.sheet.replaceChildren(leaveView);wb.select(null);
   leaveView.replaceChildren();
   mountLeaves(leaveView,api,{date:day,employeeId:selected,data:review,reload:load});
   wb.panel.replaceChildren(el('p',{class:'li-note'},dayLabel(day)+' · 請假紀錄'));
  };
  const grid=()=>{
   const rows=entries.filter(e=>filters.input.value==='all'||(filters.input.value==='pending')===(e.actual_minutes==null)).map(e=>{
    const project=projectMap.get(e.project_id),display=[project?.legacy_code||e.legacy_code,historicalName(e)].filter(Boolean).join(' ');
    return {key:e.id,entry:e,display,values:[display,businessLabel(e.business),e.description||e.work_type,hours(e.planned_minutes),e.actual_minutes==null?'':hours(e.actual_minutes),review.closed?'已核定':e.actual_minutes==null?'待補實際':'已保存']};
   });
   if(!rows.length)wb.select(null);
   renderGrid(wb.sheet,['專案','業務分類','工作內容','預計 h','實際 h','狀態'],rows,{state,label:'當日工作明細',
    selectRow:(row,info)=>{
     const e=row.entry;
     wb.select({...info,title:'工作明細',detail:()=>detailFields([['案號／案名',row.display],['工作日期',e.work_date],
      ['工作內容',e.description||e.work_type],['預計工時',hours(e.planned_minutes)+' h'],['實際工時',timeLabel(e.actual_minutes)]]),
      actions:()=>[button('工作來源',()=>edit(e)),...(writable?[button('編輯工作',()=>edit(e),'li-primary')]:[])]});
    }});
  };
  const main=wb.addNavigation('當日工作',()=>{state.view='work';grid();},{active:state.view!=='leave'});
  if(typeof api.openTeamDay==='function'&&['owner','boss','supervisor'].includes(api.person().role)){
   wb.addNavigation('團隊今日進度',()=>{wb.setNavigation(state.view==='leave'?leaveNav:main);Promise.resolve(api.openTeamDay()).catch(error=>status.textContent=errorText(error));});
  }
  const leaveNav=wb.addNavigation('請假紀錄',()=>{state.view='leave';showLeaves();},{active:state.view==='leave'});
  filters.input.addEventListener('change',()=>{wb.setNavigation(main);state.view='work';grid();});
  if(state.view==='leave')showLeaves();else grid();
  const missing=entries.filter(e=>e.actual_minutes==null).length;
  summarize([['實際合計',entries.length&&missing===entries.length?'待確認':hours(tally(entries,e=>e.actual_minutes))+' h'],
   ['待補實際',missing+' 筆'],['團隊進度',review.submittedAt?'已送出':review.workflowRevision>=37?'待送出':'待核對'],
   ['月結',review.closed?'已核定':'未核定']]);
 }
 function entryForm(entry,projects,locked,defaults={}){
  const employee=selected,actor=api.person().employeeId;
  const writable=!locked&&employee===actor&&api.can('progress.edit');
  if(writable&&api.openDaily){
   if(entry)return api.openDaily({date:entry.work_date,entryId:entry.id});
   if(defaults.minDate&&defaults.maxDate){
    const picker=dialog('選擇補填日期'),max=defaults.maxDate<localDate()?defaults.maxDate:localDate();
    const day=field('工作日期','date',defaults.date||defaults.minDate,{min:defaults.minDate,max});
    const go=button('開啟每日填寫',()=>busy(go,picker.status,async()=>{
     if(!day.input.value||day.input.value<defaults.minDate||day.input.value>max)throw Error('請選此週內已到的日期。');
     picker.close();await api.openDaily({date:day.input.value,newEntry:defaults});
    }));picker.content.append(day.node,go);return;
   }
   return api.openDaily({date:defaults.date||date.input.value,newEntry:{}});
  }
  const d=dialog(entry?(writable?'編輯每日工作':'查看每日工作'):'新增每日工作');
  let id=entry?.id||crypto.randomUUID(),expected=entry?.revision||0;
  const min=defaults.minDate||'',max=defaults.maxDate&&defaults.maxDate<localDate()?defaults.maxDate:localDate();
  const day=field('工作日期','date',entry?.work_date||defaults.date||date.input.value,
    {min,max,disabled:!!entry||!writable,required:true});
  const draftName='entry:'+employee+':'+day.input.value+':'+(entry?.id||'new');
  const fields=workFields({entry:entry||defaults,projects,style:defaults.style,disabled:!writable,
    storageKey:(api.person().environment||location.pathname.split('/')[1])+':'+actor,onChange:saveDraft});
  const planned=field('預計小時','number',hoursInputValue(entry?.planned_minutes??0),{min:0,max:24,step:'any',disabled:!writable});
  const actual=field('實際小時（空白待確認）','number',hoursInputValue(entry?.actual_minutes),{min:0,max:24,step:'any',disabled:!writable});
  const form=el('form',{},day.node,fields.search,fields.header,fields.hint,
    el('div',{class:'li-grid'},fields.description.node,planned.node,actual.node),fields.details);
  const save=el('button',{type:'submit',class:'li-primary',disabled:!writable},'保存每日工作');
  const collect=()=>({id,date:day.input.value,expectedRevision:expected,timeUnit:'hours',work:fields.values(),planned:planned.input.value,actual:actual.input.value});
  function saveDraft(){if(writable)api.drafts.save(draftName,collect()).catch(e=>d.status.textContent=errorText(e));}
  for(const f of [day,planned,actual])f.input.oninput=saveDraft;
  const restore=button('恢復本機草稿',()=>busy(restore,d.status,async()=>{
    const v=await api.drafts.load(draftName);
    if(!v)throw Error('沒有可恢復的草稿');
    if(v.expectedRevision!==expected)throw Error('草稿基準版本已不同，請先核對伺服器資料。');
    if(!entry){id=v.id;if(v.date&&v.date>=min&&v.date<=max)day.input.value=v.date;}
    if(v.work){fields.restore(v.work);planned.input.value=v.planned;actual.input.value=v.actual;}
    else{
      const [projectId,business,workType,description,p,a]=hourDraftValues(v,[4,5]);
      fields.restore({projectId,business,workType,description});planned.input.value=p;actual.input.value=a;
    }
    d.status.textContent='已恢復，尚未保存';
  }));
  const recheck=button('核對伺服器版本',()=>busy(recheck,d.status,async()=>{
    const r=await api.progress('day.view',{employeeId:employee,date:day.input.value});
    const current=r.entries.find(e=>e.id===id);
    d.content.querySelector('.li-entry-check')?.remove();
    const review=el('div',{class:'li-entry-check'},current?table(['版本','內容','已存實際小時'],[[current.revision,current.description,hours(current.actual_minutes)]]):'伺服器尚無此筆紀錄。');
    review.append(button('使用此基準繼續編輯',()=>{expected=current?.revision||0;save.dataset.locked='false';save.disabled=!writable||r.closed;review.remove();saveDraft();}));
    d.content.append(review);
  }));
  form.addEventListener('submit',e=>{
    e.preventDefault();
    busy(save,d.status,async()=>{
      if(!day.input.value||day.input.value<min||day.input.value>max)throw Error('請在所選週與月份內選擇今天或之前的日期。');
      const payload={id,date:day.input.value,employeeId:employee,expectedRevision:expected,...fields.payload(),
        ...workTimes(planned.input.value,actual.input.value)};
      await api.drafts.save(draftName,collect());
      try{
        await api.progress('entry.save',payload,true);
        api.drafts.remove(draftName);
        d.close();
        window.dispatchEvent(new CustomEvent('leaves:daily-saved',{detail:{date:payload.date,employeeId:employee}}));
      }catch(err){
        if(err.verificationRequired||err.code==='REVISION_CONFLICT'){save.dataset.locked='true';save.disabled=true;}
        throw err;
      }
    });
  });
  form.append(el('div',{class:'li-actions'},...(writable?[save,restore,recheck]:[])));
  d.content.append(el('p',{class:'li-note'},locked?'此月已核定，僅供查看。':'保存後同步更新每日工作及月報。'),form);
 }
 async function plans(at){
  const k=planKind,start=periodStart(date.input.value,k),employee=selected;
  const data=await read('plans.view',{periodKind:k,periodStart:start},at);
  const end=k==='week'?dayPlus(start,6):new Date(Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7)),0)).toISOString().slice(0,10);
  const locked=(data.lockedMonths||[]).length>0;
  const writable=employee===api.person().employeeId&&api.can('progress.edit')&&!locked;
  const range=start.replaceAll('-','/')+'–'+end.replaceAll('-','/');
  const kind=select('期間',[['week','週計畫'],['month','月計畫']],k);
  const setKind=value=>{
   if(planKind===value)return;
   planKind=value;load();
  };
  kind.input.addEventListener('change',()=>setKind(kind.input.value));
  slot(extraFilters,kind.node,reportQuestion(at,start.slice(0,4)));
  subtitle.textContent=range+' · '+(employee===api.person().employeeId?'本人':staff.find(p=>p.employeeId===employee)?.name||'所選人員');
  const state=settings('plans:'+employee+':'+k+':'+start);
  const wb=useWorkbench({state,title:'計畫明細',label:'期間計畫工作表'});
  const recordName=record=>(data.projects||[]).find(x=>x.projectId===record.project_id)?.name||record.project_name||(record.project_id?'既有專案':'內部事務');
  const currentMax=k==='week'?168:744;
  const records=data.plans||[];
  const groups=data.groups||[];
  function edit(record,recover=false){
   if(!writable)return;
   const d=dialog(record?'編輯計畫':'新增計畫');
   let id=record?.id||crypto.randomUUID(),mutationId=crypto.randomUUID();
   const project=select('專案',[['','內部事務'],...(data.projects||[]).filter(x=>x.canPlan||x.projectId===record?.project_id).map(x=>[x.projectId,x.name])],record?.project_id||'');
   const stage=select('業務',business,record?.business||'internal');
   const type=field('工作類型','text',record?.work_type||'',{required:true,maxLength:100});
   const description=field('計畫內容','text',record?.description||'',{required:true,maxLength:2000});
   const time=field('預計小時','number',hoursInputValue(record?.planned_minutes??0),{min:0,max:currentMax,step:'any'});
   const withdraw=select('狀態',[['false','有效'],['true','撤回']],String(record?.withdrawn||false));
   const planFields=[project,stage,type,description,time,withdraw];
   const form=el('form',{},el('div',{class:'li-grid'},planFields.map(x=>x.node)));
   const save=el('button',{type:'submit',class:'li-primary'},'保存計畫');
   const draftName='plan:'+employee+':'+k+':'+start+':'+(record?.id||'new');
   const collect=()=>({id,mutationId,revision:record?.revision||0,timeUnit:'hours',values:planFields.map(x=>x.input.value)});
   const restore=button('恢復本機草稿',()=>busy(restore,d.status,async()=>{
    const value=await api.drafts.load(draftName);
    if(!value){d.status.textContent='沒有可恢復草稿';return;}
    if(value.revision!==(record?.revision||0))throw Error('草稿基準已變更，請先核對最新計畫');
    id=value.id;mutationId=value.mutationId;
    const values=hourDraftValues(value,[4]);
    planFields.forEach((f,i)=>f.input.value=values[i]);
    d.status.textContent='草稿已恢復，尚未保存';
   }));
   form.append(save,restore);
   form.addEventListener('submit',event=>{
    event.preventDefault();
    busy(save,d.status,async()=>{
     check(at);
     const payload={id,employeeId:employee,periodKind:k,periodStart:start,projectId:project.input.value||null,business:stage.input.value,
      workType:type.input.value.trim(),description:description.input.value.trim(),plannedMinutes:hoursToMinutes(time.input.value,{max:currentMax}),
      withdrawn:withdraw.input.value==='true',expectedRevision:record?.revision||0,mutationId};
     if((payload.business==='internal')!==(payload.projectId===null))throw Error('業務分類與專案選擇不符');
     await api.drafts.save(draftName,collect());
     try{
      await api.progress('plans.save',payload,true);
      await api.drafts.remove(draftName);
      d.close();await load();
     }catch(e){if(e.verificationRequired)save.textContent='核對狀態後再重試（同一請求）';throw e;}
    });
   });
   form.addEventListener('input',()=>{
    mutationId=crypto.randomUUID();
    api.drafts.save(draftName,collect()).catch(e=>d.status.textContent=errorText(e));
   });
   d.content.append(form);
   if(recover)restore.click();
  }
  const add=button('新增計畫',()=>edit(null),'li-primary'),recover=button('恢復草稿',()=>edit(null,true));
  add.disabled=recover.disabled=!writable;
  headingActions.append(recover,add);
  function showRecords(){
   if(state.view!=='records')wb.select(null);
   state.view='records';
   const rows=records.map(p=>({key:p.id,record:p,values:[recordName(p),p.work_type,p.description,hours(p.planned_minutes),p.withdrawn?'已撤回':'有效']}));
   renderGrid(wb.sheet,['專案','工作類型','計畫內容','預計 h','狀態'],rows,{state,label:'計畫紀錄',
    selectRow:(row,info)=>{
     const p=row.record;
     wb.select({...info,detail:()=>detailFields([['計畫區間',range],['案號／案名',recordName(p)],['工作類型',p.work_type],
      ['工作內容',p.description],['期間預計',timeLabel(p.planned_minutes)],['狀態',p.withdrawn?'已撤回':'有效']]),
      actions:()=>writable?[button('編輯計畫',()=>edit(p),'li-primary')]:[]});
    }});
  }
  let distributionRequest=0,distributionPromise=null;
  function distributionRows(){
   const months=[...new Set([start,end].map(day=>day.slice(0,7)+'-01'))];
   distributionPromise??=Promise.all(months.map(mon=>read('monthly.data',{month:mon},at))).then(reports=>reports.flatMap(report=>{
    const names=new Map((report.reportProjects||[]).map(p=>[p.project_id,p.name]));
    return report.entries.filter(e=>e.work_date>=start&&e.work_date<=end).map(e=>({key:e.id,entry:e,
     values:[e.work_date,names.get(e.project_id)||e.project_name||(e.project_id?'既有專案':'內部事務'),
      e.description||e.work_type,hours(e.planned_minutes),e.actual_minutes==null?'待補實際':hours(e.actual_minutes),report.closed?'已核定':'未核定']}));
   })).catch(error=>{distributionPromise=null;throw error;});
   return distributionPromise;
  }
  async function showDistribution(){
   if(state.view!=='distribution')wb.select(null);
   state.view='distribution';
   const request=++distributionRequest;
   wb.sheet.replaceChildren(el('p',{class:'li-status',role:'status'},'讀取每日工作…'));
   try{
    const rows=await distributionRows();
    if(state.view!=='distribution'||request!==distributionRequest)return;
    renderGrid(wb.sheet,['工作日期','專案','工作內容','每日預計 h','實際 h','月結狀態'],rows,{state,label:'每日分布',
     selectRow:(row,info)=>wb.select({...info,detail:()=>detailFields([['工作日期',row.entry.work_date],['案名',row.values[1]],
      ['工作內容',row.values[2]],['實際工時',timeLabel(row.entry.actual_minutes)]]),
      actions:()=>[button('查看當日工作',()=>navigate({tab:'daily',date:row.entry.work_date,own:false}))]})});
   }catch(err){
    if(!disposed&&at===epoch&&request===distributionRequest&&state.view==='distribution')wb.sheet.replaceChildren(el('p',{class:'li-status','data-state':'error'},errorText(err)));
   }
  }
  const matching=g=>records.filter(p=>g.projectId!=null?g.projectId===p.project_id&&p.work_type===g.workType:recordName(p)===g.projectName&&p.work_type===g.workType);
  function showGroups(){
   if(state.view!=='groups')wb.select(null);
   state.view='groups';
   drawGroups();
   if(k==='week'&&groups.length)distributionRows().then(rows=>{
    if(state.view==='groups'&&at===epoch)drawGroups(rows);
   }).catch(error=>{if(at===epoch&&state.view==='groups'&&error.code!=='STALE_SESSION')status.textContent='每日時數暫時無法載入，期間合計可繼續查閱';});
  }
  function drawGroups(distribution=[]){
   const days=k==='week'?Array.from({length:7},(_,i)=>dayPlus(start,i)).filter((day,i)=>i<5||distribution.some(x=>x.entry.work_date===day)):[];
   const dailyValue=(day,g)=>{
    const entries=distribution.filter(row=>row.entry.work_date===day&&row.entry.work_type===g.workType
     &&(g.projectId!=null?row.entry.project_id===g.projectId:row.values[1]===g.projectName)
     &&(!g.business||row.entry.business===g.business));
    if(!entries.length)return '—';
    const known=entries.filter(row=>row.entry.actual_minutes!=null);
    const missing=known.length<entries.length;
    if(!known.length)return '待補';
    return hours(tally(known,row=>row.entry.actual_minutes))+(missing?' ＋待補':'');
   };
   const rows=groups.map((g,i)=>({key:'group:'+i,group:g,values:[g.projectName,g.workType,...days.map(day=>dailyValue(day,g)),hours(g.periodPlannedMinutes),
    hours(g.dailyPlannedMinutes),g.actualMinutes==null?'待補實際':hours(g.actualMinutes),hours(g.approvedMinutes)]}));
   const grid=renderGrid(wb.sheet,['專案','工作內容',...days.map(day=>weekday.format(new Date(day+'T12:00:00+08:00')).replace(/^週/,'')),
    '期間預計 h','每日預計 h','實際 h','已核定 h'],rows,{state,label:'期間計畫工作表',
    selectRow:(row,info)=>{
     const g=row.group,related=matching(g);
     const switchDistribution=()=>{wb.setNavigation(distribution);showDistribution();};
     wb.select({...info,detail:()=>detailFields([['計畫區間',range],['專案名稱',g.projectName],['工作內容',g.workType],
      ['期間預計',timeLabel(g.periodPlannedMinutes)],['目前實際',timeLabel(g.actualMinutes)],
      ['已核定工時',timeLabel(g.approvedMinutes)]]),
      actions:()=>[button('查看每日分布',switchDistribution),...(writable&&related.length===1?[button('編輯計畫',()=>edit(related[0]),'li-primary')]:
       related.length>0?[button('查看計畫紀錄',()=>{wb.setNavigation(history);showRecords();})]:[])]});
    }});
   if(days.length){
    grid.classList.add('li-wf-plan-grid');
    grid.caption=el('caption',{class:'li-wf-plan-caption'},'星期欄顯示每日實際工時（h）');
   }
  }
  let home;
  for(const [mode,label] of [['week','週計畫'],['month','月計畫']]){
   const node=wb.addNavigation(label,()=>{if(k===mode)showGroups();else setKind(mode);},{active:k===mode&&(!state.view||state.view==='groups')});
   if(k===mode)home=node;
  }
  const distribution=wb.addNavigation('每日分布',showDistribution,{active:state.view==='distribution'});
  const history=wb.addNavigation('計畫紀錄',showRecords,{active:state.view==='records'});
  if(state.view==='records')showRecords();
  else if(state.view==='distribution')await showDistribution();
  else{wb.setNavigation(home);showGroups();}
  summarize([['期間目標',hours(tally(groups,g=>g.periodPlannedMinutes))+' h'],['每日實際',hours(tally(groups,g=>g.actualMinutes))+' h'],
   ['計畫期間',range],...(locked?[['狀態','含已核定月份，計畫已鎖定']]:[])]);
 }
 async function month(at){
  const mon=periodStart(date.input.value,'month'),r=await read('month.review',{month:mon},at);
  const history=r.history||[],leaves=r.leaves||[],calendar=r.reportContext?.calendar||{};
  const gaps=unrecordedWorkdays(calendar,r.entries,leaves,localDate());
  const isVerifier=api.can('attendance.manage')&&!r.closed;
  const openDay=day=>navigate({tab:'daily',date:day,own:false});
  const state=settings('month:'+selected+':'+mon);
  let portion=state.view||'audit';
  const side=el('nav',{class:'li-wf-side-nav','aria-label':'本月核對'},el('strong',{},'本月核對'),el('p',{class:'li-note'},mon.slice(0,7).replace('-','/')));
  const wb=useWorkbench({state,title:'出勤紀錄',label:'出勤工作表',left:side});
  const diffOnly=button('只看差異',()=>{state.diffOnly=!state.diffOnly;show('audit');});
  diffOnly.setAttribute('aria-pressed',String(!!state.diffOnly));
  slot(extraFilters,diffOnly,reportQuestion(at,mon.slice(0,4)));
  const nav=[];
  const labels=[['audit','出勤核對'],['leave','請假紀錄'],['calendar','公司班表'],['history','月結歷程']];
  for(const [key,label] of labels){
   const page=wb.addNavigation(label,()=>show(key),{active:portion===key});
   const rail=button(label,()=>show(key));
   side.append(rail);nav.push({key,page,rail});
  }
  const attendees=new Map(r.attendance.map(item=>[item.work_date,item]));
  const issueMap=new Map();
  for(const item of r.issues){
   if(!issueMap.has(item.date))issueMap.set(item.date,[]);
   issueMap.get(item.date).push(item);
  }
  const tasks=new Map(),leaveMap=new Map();
  for(const entry of r.entries){
   if(!tasks.has(entry.work_date))tasks.set(entry.work_date,[]);
   tasks.get(entry.work_date).push(entry);
  }
  for(const leave of leaves){
   if(!leaveMap.has(leave.work_date))leaveMap.set(leave.work_date,[]);
   leaveMap.get(leave.work_date).push(leave);
  }
  const relevant=[...new Set([...Object.keys(calendar).filter(day=>calendar[day]>0&&day<=localDate()),
   ...attendees.keys(),...tasks.keys(),...issueMap.keys(),...leaveMap.keys()])].filter(day=>day.startsWith(mon.slice(0,7))).sort();

  function verifyDay(day){
   const old=attendees.get(day),d=dialog('出勤核對');
   const dateField=field('出勤日期','date',day,{min:mon,max:new Date(Date.UTC(Number(mon.slice(0,4)),Number(mon.slice(5,7)),0)).toISOString().slice(0,10)});
   const time=field('核對後出勤小時','number',old?hoursInputValue(old.confirmed_minutes):'',{min:0,max:24,step:'any'});
   const note=field('核對來源','text',old?.source_note||'',{manualReason:true,required:true,maxLength:500});
   const save=button('保存出勤核對',()=>busy(save,d.status,async()=>{
    check(at);
    const changed=dateField.input.value;
    if(!changed.startsWith(mon.slice(0,7)))throw Error('出勤日期需在目前月份');
    if(!note.input.value.trim())throw Error('請填寫出勤核對來源。');
    await progress('attendance.save',{date:changed,minutes:hoursToMinutes(time.input.value),sourceNote:note.input.value.trim(),
     expectedRevision:attendees.get(changed)?.revision||0},true);
    d.close();await load();
   }),'li-primary');
   dateField.input.addEventListener('change',()=>{
    const item=attendees.get(dateField.input.value);
    time.input.value=item?hoursInputValue(item.confirmed_minutes):'';note.input.value=item?.source_note||'';
   });
   d.content.append(dateField.node,time.node,note.node,save);
  }
  async function calendarDay(day){
   const current=await read('day.view',{date:day},at);
   const d=dialog('公司工作日曆'),time=field('正常工作小時','number',current.scheduledMinutes/60,{min:0,max:24,step:'any'}),
    note=field('班表說明','text','',{maxLength:500});
   const save=button('保存班表',()=>busy(save,d.status,async()=>{
    check(at);
    await progress('calendar.save',{date:day,minutes:hoursToMinutes(time.input.value),note:note.input.value,expectedRevision:current.calendarRevision},true);
    d.close();await load();
   }),'li-primary');
   d.content.append(el('p',{},day+'；平日預設 8h、週末 0h。國定假日、補班或其他班表請依公司資料設定。'),time.node,note.node,save);
  }
  function show(key){
   if(portion!==key)wb.select(null);
   state.view=portion=key;
   for(const item of nav){
    item.rail.setAttribute('aria-pressed',String(item.key===key));
    if(item.key===key)wb.setNavigation(item.page);
   }
   diffOnly.setAttribute('aria-pressed',String(!!state.diffOnly));
   if(key==='leave'){
    const rows=leaves.map(leave=>({key:leave.id||leave.work_date+':'+leave.leave_kind,leave,
     values:[leave.work_date,leaveKinds.find(([kind])=>kind===leave.leave_kind)?.[1]||leave.leave_kind,hours(leave.minutes),leaveStates[leave.status]||leave.status]}));
    renderGrid(wb.sheet,['日期','假別','請假 h','狀態'],rows,{state,label:'請假紀錄',selectRow:(row,info)=>
     wb.select({...info,title:'請假紀錄',detail:()=>detailFields([['日期',row.values[0]],['假別',row.values[1]],
      ['時數',row.values[2]+' h'],['狀態',row.values[3]],['備註',row.leave.note]]),actions:()=>[button('查看當日請假',()=>openDay(row.leave.work_date))]})});
    return;
   }
   if(key==='calendar'){
    const year=Number(mon.slice(0,4)),monthNumber=Number(mon.slice(5,7)),numDays=new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
    const rows=Array.from({length:numDays},(_,i)=>dayPlus(mon,i)).map(day=>({key:day,day,
     values:[dayLabel(day),Object.hasOwn(calendar,day)?hours(calendar[day]):'—',attendees.has(day)?hours(attendees.get(day).confirmed_minutes):'—']}));
    renderGrid(wb.sheet,['日期','班表 h','已核對出勤 h'],rows,{state,label:'公司班表',selectRow:(row,info)=>wb.select({...info,title:'公司班表',
     detail:()=>detailFields([['日期',row.day],['班表工時',row.values[1]],['已核對出勤',row.values[2]]]),
     actions:()=>api.person().permissions['attendance.manage']==='company'?[button('調整公司班表',()=>calendarDay(row.day).catch(e=>status.textContent=errorText(e)))]:[]})});
    return;
   }
   if(key==='history'){
    const rows=history.map(h=>({key:h.closureId||String(h.version),record:h,
     values:[h.version,h.closedAt,h.reopenedAt?'已撤回':'有效',[h.coverageNote,h.reason].filter(Boolean).join(' ／ ')]}));
    renderGrid(wb.sheet,['版本','核定時間','狀態','原因'],rows,{state,label:'月結歷程',selectRow:(row,info)=>wb.select({...info,title:'月結歷程',
     detail:()=>detailFields([['版本',row.values[0]],['核定時間',row.values[1]],['狀態',row.values[2]],['原因',row.values[3]]])})});
    return;
   }
   const rows=relevant.filter(day=>!state.diffOnly||issueMap.has(day)||gaps.includes(day)).map(day=>{
    const work=tasks.get(day)||[],leave=leaveMap.get(day)||[],attendance=attendees.get(day),issues=issueMap.get(day)||[];
    const approvedLeave=tally(leave.filter(l=>l.status==='approved'),l=>l.minutes);
    const actual=work.some(w=>w.actual_minutes!=null)?tally(work,w=>w.actual_minutes):null;
    const known=attendance?.confirmed_minutes??null;
    const difference=known===null||actual===null?null:known-actual;
    const comments=issues.map(item=>item.reason||((item.missingActual||0)>0?'待補實際 '+item.missingActual+' 筆':null)).filter(Boolean);
    const badge=comments.join(' · ')||(gaps.includes(day)?'當日工作待補':difference?'差 '+hours(Math.abs(difference))+' h':known!==null?'已核對':'待核對');
    return {key:day,day,work,attendance,values:[dayLabel(day),Object.hasOwn(calendar,day)?hours(calendar[day]):'—',
     known===null?'—':hours(known),actual===null?'—':hours(actual),hours(approvedLeave),badge]};
   });
   renderGrid(wb.sheet,['日期','班表 h','出勤 h','實際 h','請假 h','差異／狀態'],rows,{state,label:'出勤核對',selectRow:(row,info)=>
    wb.select({...info,title:'出勤紀錄',
     detail:()=>[detailFields([['核對日期',row.day],['出勤工時',row.values[2]],['每日實際',row.values[3]],
      ['差異／狀態',row.values[5]],['核對依據',row.attendance?.source_note]]),
      ...(row.work.length?[el('p',{class:'li-note'},'工作明細 '+row.work.length+' 筆')]:[])],
     actions:()=>[button('查看每日工作',()=>openDay(row.day)),...(isVerifier?[button('保存出勤核對',()=>verifyDay(row.day),'li-primary')]:[])]})});
  }
  if(isVerifier)headingActions.append(button('新增出勤核對',()=>verifyDay(date.input.value)));
  headingActions.append(button('核定歷程',()=>show('history')));
  if(api.can('month.close')&&!r.closed){
   const preview=button('預覽月結核定',()=>{
    const d=dialog('核定本月工時'),now=localDate();
    const scope=select('核對範圍',[['partial','部分期間'],['full','完整月份']],gaps.length||mon.slice(0,7)===now.slice(0,7)?'partial':'full');
    const note=field('本月資料涵蓋範圍與核對說明','text','',{manualReason:true,required:true,maxLength:500});
    const coverage=el('input',{type:'checkbox'});
    const confirm=button('確認核定',()=>busy(confirm,d.status,async()=>{
     check(at);
     const monthEnd=new Date(Date.UTC(Number(mon.slice(0,4)),Number(mon.slice(5,7)),0)).toISOString().slice(0,10);
     if(scope.input.value==='full'&&(gaps.length||localDate()<monthEnd))throw Error('本月仍有未到或缺少明細的工作日，請核對後選擇部分期間。');
     if(!coverage.checked||!note.input.value.trim())throw Error('請確認涵蓋範圍並填寫說明');
     await progress('month.close',{month:mon,reviewHash:r.reviewHash,coverageConfirmed:true,
      coverageNote:(scope.input.value==='full'?'完整月份':'部分期間')+' · '+note.input.value.trim(),confirm:'CONFIRM_MONTH_CLOSE'},true);
     d.close();await load();
    }),'li-primary');
    confirm.disabled=r.issues.length>0||(r.entries.length===0&&!leaves.some(l=>l.status==='approved'));
    d.content.append(scope.node,el('p',{},gaps.length?'有 '+gaps.length+' 個已過工作日缺明細：'+gaps.join('、')+'。請在說明列明本次核定日期。':'請核對班表及本次涵蓋的日期。'),
     el('p',{},mon.slice(0,7)+'，'+r.entries.length+' 筆每日工作，'+r.issues.length+' 項差異。核定後鎖定本月，報表會採用這份快照。'),
     note.node,el('label',{},coverage,' 我已核對所選涵蓋範圍'),confirm);
   },'li-primary');
   headingActions.append(preview);
  }
  if(api.can('month.reopen')&&r.closed){
   headingActions.append(button('撤回核定以更正',()=>{
    const d=dialog('撤回月結核定'),reason=field('更正原因（至少 3 字）','text','',{manualReason:true,required:true,maxLength:500});
    const confirm=button('確認撤回核定',()=>busy(confirm,d.status,async()=>{
     check(at);
     if(reason.input.value.trim().length<3)throw Error('請填寫至少 3 字原因');
     await progress('month.reopen',{month:mon,closureId:r.closure.closureId,reason:reason.input.value,
      confirm:'CONFIRM_MONTH_REOPEN'},true);
     d.close();await load();
    }),'li-danger');
    d.content.append(el('p',{},'撤回後，這個月份將暫時排除於核定報表；歷史版本保留。'),reason.node,confirm);
   }));
  }
  if(api.person().permissions['attendance.manage']==='company'){
   headingActions.append(button('公司工作日曆',()=>show('calendar')));
  }
  show(portion);
  summarize([['已核對',r.attendance.length+' 天'],['待核對',new Set([...r.issues.map(i=>i.date),...gaps]).size+' 天'],
   ['月結狀態',r.closed?'已核定':'尚未核定']]);
 }
 async function monthly(at){
  const mon=periodStart(date.input.value,'month'),data=await read('monthly.data',{month:mon},at),employee=selected;
  const sourceVersion=r=>JSON.stringify([r.entries,r.closed,r.closure,r.profile,r.reportProjects,r.plans,r.calendar,r.leaves,r.reportNotes,r.projectMilestones,r.reportName]);
  const originalVersion=sourceVersion(data);
  async function verifyMonth(){
   await read('report.projects',{scope:'employee'},at);
   const current=await read('monthly.data',{month:mon},at);
   if(sourceVersion(current)!==originalVersion)throw Error('這份月報的資料已更新，請重新讀取後匯出。');
  }
  const reportPerson=staff.find(p=>p.employeeId===employee)||api.person();
  const own=employee===api.person().employeeId,writable=own&&!data.closed&&api.can('progress.edit');
  const choices=writable?(await read('projects.list',{assignedOnly:true,workDate:date.input.value},at)).projects:[];
  const byId=new Map(choices.map(p=>[p.project_id,p]));
  for(const p of data.reportProjects||[])byId.set(p.project_id,{...byId.get(p.project_id),...p});
  for(const e of data.entries)e.project_name??=byId.get(e.project_id)?.name;
  const projects=[...byId.values()];
  const state=settings('monthly:'+employee+':'+mon);
  const paperState=state.paper??={zoom:'fit'};
  const style=select('填報版型',styles,data.closed?data.profile.style:state.style||data.profile.style);
  style.input.disabled=data.closed;
  const original=useWorkbench({state,title:'儲存格明細',label:'公司專案月報原表'});
  const openImport=()=>openReportImport(api,null,undefined,{month:mon,employeeId:employee});
  const importButton=button('匯入 Excel',openImport);
  const save=button('儲存版型並沿用至後續月份',()=>busy(save,status,async()=>{
   check(at);
   await progress('profile.save',{month:mon,style:style.input.value,expectedRevision:data.profile.revision},true);await load();
  }));
  save.disabled=!writable;
  const exportButton=button('匯出公司原表',()=>busy(exportButton,status,async()=>{
   await verifyMonth();
   const blob=await companyWorkbook(data,style.input.value,projects,reportPerson);
   check(at);download('拾葉-'+mon.slice(0,7)+'-'+(data.reportName||reportPerson.name)+'-月報.xlsx',blob);
   status.textContent='已匯出公司原表';
  }),'li-primary');
  const detailButton=button('匯出通用明細',()=>busy(detailButton,status,async()=>{
   await verifyMonth();
   download('LEAVES-'+mon.slice(0,7)+'-工時明細.xlsx',monthlyWorkbook(data,style.input.value,projects,data.reportName||reportPerson.name||employee));
   status.textContent='已匯出通用明細';
  }));
  detailButton.disabled=!api.can('reports.export');exportButton.disabled=!api.can('reports.export');
  headingActions.append(importButton,exportButton);
  const blank=button('空白套表',()=>{
   const currentStyle=style.input.value,label=currentStyle==='category'?'空白專案月報表－分類版':'空白專案月報表';
   const d=dialog(label);
   const paper=templatePreview(label,label+'.xlsx',()=>blankMonthlyWorkbook(currentStyle),()=>check(at));
   d.content.append(paper);paper.open=true;
  });
  slot(extraFilters,style.node,blank,reportQuestion(at,mon.slice(0,4)));

  const edit=(entry,defaults)=>entryForm(entry,choices,data.closed,{...defaults,style:style.input.value});
  const moveDay=day=>navigate({tab:'daily',date:day,own:false});
  const editNote=data.workReportsRevision===1?(target,current)=>openReportNote(api,reportPerson,mon,target,current,writable,load):null;
  const editMilestone=data.workReportsRevision===1?item=>openProjectMilestones(api,item,
   data.projectMilestones?.[item.projectId+':'+item.business+':'+item.installment],!data.closed&&api.can('project.manage'),load):null;
  const expected=tally(Object.values(data.calendar||{}),x=>x);
  const noEntries=unrecordedWorkdays(data.calendar,data.entries,data.leaves||[],localDate());
  function updateSummary(){
   const summary=buildMonthly(data,style.input.value,projects);
   summarize([['版型',styles.find(([key])=>key===style.input.value)?.[1]],['本月狀態',summary.closed?'已核定':'草稿'],
    ['已填實際',hours(summary.actual)+' h'],['待補實際',summary.missing+' 筆']]);
   return summary;
  }
  function makeSources(records,defaults){
   if(!records.length)return el('p',{class:'li-note'},'這格目前沒有工作紀錄。');
   return table(['日期','每日工作','實際 h','操作'],records.map(entry=>[
    entry.work_date,entry.description||entry.work_type,entry.actual_minutes==null?'待補實際':hours(entry.actual_minutes),
    button(writable?'更正':'查看',()=>edit(entry,defaults))
   ]));
  }
  function cellDetail({target,ref,text,anchor,records,open,sheet}){
   const common={key:sheet+'!'+ref,coordinate:ref,value:text,anchor,title:'儲存格明細'};
   if(target?.kind==='project'){
    original.select({...common,title:'合約進度',detail:()=>detailFields([['來源工作表',sheet],['儲存格',ref],
     ['對應專案',target.projectName],['合約項目',target.label],['目前值',text]]),actions:open?()=>[button('查看合約進度',open)]:[]});
    return;
   }
   const single=records.length===1?records[0]:null;
   const locate=single?()=>edit(single,target?.defaults):open&&records.length?open:null;
   const shortActions=()=>[
    ...(locate?[button('定位每日工作',locate)]:[]),
    ...(target?.kind==='work'&&writable?[button(single?'更正工作':'補填每日工作',()=>edit(single,target.defaults),'li-primary')]:[]),
    ...(editNote&&target?.noteTarget&&(writable||target.note)?[button(writable?'編輯備註':'查看備註',()=>editNote(target.noteTarget,target.note))]:[])
   ];
   original.select({...common,
    detail:()=>detailFields([['來源工作表',sheet],['儲存格／來源',ref+(target?.label?' · '+target.label:'')],
     ['對應工作',single?.description||single?.work_type],['來源日期',single?.work_date],
     ['實際工時',single?timeLabel(single.actual_minutes):text],['備註',target?.note?.note]]),
    compareTitle:(target?.label||'儲存格')+'來源明細',
    compare:records.length?()=>makeSources(records,target?.defaults):null,
    actions:shortActions,quickActions:shortActions
   });
  }
  let paperRequest=0;
  async function showPaper(){
   state.view='paper';
   const request=++paperRequest;
   const target=el('section',{class:'li-wf-company-holder'});
   original.sheet.replaceChildren(target);
   original.select(null);
   try{
    await mountCompanyPreview(target,data,style.input.value,projects,reportPerson,{state:paperState,writable,onEntry:edit,onNote:editNote,onMilestones:editMilestone,
     workbench:original,onSelect:cellDetail});
    check(at);
   }catch(error){
    if(!disposed&&at===epoch&&state.view==='paper'&&request===paperRequest)target.textContent=errorText(error);
   }
  }
  function showDetails(){
   state.view='daily';original.clearZoom();original.select(null);
   const summary=updateSummary(),legacy=data.importedBalances||[],notes=(data.reportNotes||[]).filter(n=>n.note);
   const coverage=noEntries.length?el('details',{},el('summary',{},noEntries.length+' 個已過工作日缺明細'),
    ...noEntries.map(day=>button(day,()=>own&&writable&&api.openDaily?api.openDaily({date:day}):moveDay(day)))):null;
   const rows=summary.groups.flatMap(g=>g.details.map(e=>[e.work_date,e.projectName,e.description||e.work_type,
    hours(e.planned_minutes),e.actual_minutes==null?'待補實際':hours(e.actual_minutes),button(writable?'更正':'查看',()=>edit(e))]));
   const content=el('section',{class:'li-wf-sheet-doc'},coverage,
    data.legacyContext?el('p',{class:'li-note'},'此月在舊版核定，姓名、案名、班表及期間計畫依現有資料顯示。'):null,
    ...((data.leaves||[]).filter(l=>l.status==='pending').map(l=>button('待審請假 · '+l.work_date,()=>moveDay(l.work_date)))),
    table(['日期','專案','工作內容','每日預計 h','已填實際 h','操作'],rows),
    el('p',{},'每日預計 '+hours(summary.planned)+'h · 已填實際 '+hours(summary.actual)+'h · 已確認請假 '+hours(summary.leaveTotals.approved)+'h · 待確認請假 '+hours(summary.leaveTotals.pending)+'h · 扣除已確認假後本月應工作 '+hours(Math.max(0,expected-summary.leaveTotals.approved))+'h'),
    el('h3',{},'期間計畫（獨立目標）'),table(['起日','類型','內容','期間預計'],summary.plans.map(p=>[p.period_start,p.period_kind,p.description,hours(p.planned_minutes)])),
    el('p',{class:'li-note'},'跨月週保持完整期間目標，原表依選定月份及班表產生。'),
    legacy.length?el('section',{class:'li-card'},el('h3',{},'匯入的月結算來源'),table(['案件','期間','時數','計入狀態'],legacy.map(b=>[b.projectName,b.start,hours(b.minutes),b.overlap?'與每日明細重疊，待核對':'歷史結算']))):null,
    notes.length?el('details',{},el('summary',{},'本月備註（'+notes.length+'）'),
     table(['位置','備註','操作'],notes.map(n=>[n.label,el('div',{class:'li-report-note'},n.note),
      editNote?button(writable?'編輯':'查看',()=>editNote(n,n)):null]))):null);
   original.sheet.replaceChildren(content);
   original.panel.replaceChildren(el('p',{class:'li-note'},mon.slice(0,7)+' · 月報逐日明細'),save,detailButton);
  }
  function showMilestones(){
   state.view='milestones';original.clearZoom();original.select(null);
   const rows=Object.entries(data.projectMilestones||{}).map(([key,current])=>{
    const [projectId,phase,number]=key.split(':'),installment=Number(number),projectName=byId.get(projectId)?.name||'既有專案';
    const label='第'+installment+'期款';
    return {key,item:{projectId,business:phase,installment,projectName,label},values:[projectName,businessLabel(phase),label,current.percent==null?'—':current.percent+'%',current.note||'']};
   });
   const stateForList=state.milestones??={};
   renderGrid(original.sheet,['專案','工作階段','期款','進度','備註'],rows,{state:stateForList,label:'合約進度',
    empty:'本月尚無已保存的合約進度。可從公司原表的合約格查看。',
    selectRow:(row,info)=>original.select({...info,title:'合約進度',detail:()=>detailFields([['專案',row.values[0]],['工作階段',row.values[1]],
     ['期款',row.values[2]],['進度',row.values[3]],['備註',row.values[4]]]),
     actions:editMilestone?()=>[button('查看／編輯',()=>editMilestone(row.item))]:[]})});
  }
  const paperTab=original.addNavigation('公司原表',showPaper,{active:!state.view||state.view==='paper'});
  const detailsTab=original.addNavigation('逐日明細',showDetails,{active:state.view==='daily'});
  const milestonesTab=original.addNavigation('合約進度',showMilestones,{active:state.view==='milestones'});
  original.addNavigation('匯入比對',()=>{
   original.setNavigation(state.view==='daily'?detailsTab:state.view==='milestones'?milestonesTab:state.view==='tools'?extraTab:paperTab);
   openImport();
  });
  const extraTab=original.addNavigation('月報工具',()=>{
   state.view='tools';original.clearZoom();original.select(null);
   original.sheet.replaceChildren(el('section',{class:'li-wf-sheet-doc'},el('h3',{},'月報工具'),save,detailButton,button('預覽空白套表',()=>blank.click())));
   original.panel.replaceChildren(el('p',{class:'li-note'},mon.slice(0,7)+' · 依所選人員與填報版型'));
  },{active:state.view==='tools'});
  style.input.addEventListener('change',()=>{
   state.style=style.input.value;
   Object.assign(paperState,{page:0,top:0,left:0,cell:null});
   updateSummary();
   if(state.view==='daily')showDetails();
   else if(state.view==='paper')showPaper();
  });
  updateSummary();
  if(state.view==='daily')showDetails();
  else if(state.view==='milestones')showMilestones();
  else if(state.view==='tools')extraTab.click();
  else await showPaper();
 }
 async function reports(at){
  if(!api.can('reports.export'))throw Object.assign(Error('無報表權限'),{code:'FORBIDDEN'});
  const allowed=api.person().permissions['reports.export'];
  const scopeChoices=[['employee','選取人員'],
   ...(['managed','company'].includes(allowed)?[['managed','所屬團隊']]:[]),
   ...(allowed==='company'?[['company','全公司']]:[])];
  if(!scopeChoices.some(([key])=>key===reportFilter.scope)){reportFilter.scope='employee';reportFilter.projectId='';}
  const scope=select('報表範圍',scopeChoices,reportFilter.scope);
  const period=select('統計期間',[['year','指定年度'],['all','跨年度']],reportFilter.period);
  const currentYear=Number(localDate().slice(0,4));
  const yearList='li-report-year-'+crypto.randomUUID();
  const year=field('年度','number',String((parseAnnualYear(reportFilter.year)||currentYear)-1911),
   {min:89,max:2200,step:1,title:'可輸入民國或西元年，例如 115 或 2026'});
  year.input.setAttribute('list',yearList);
  const yearOptions=el('datalist',{id:yearList},Array.from({length:Math.max(7,currentYear-2025+6)},(_,index)=>
   el('option',{value:114+index,label:annualYearLabel(2025+index)})));
  year.node.append(yearOptions);
  const project=select('專案',[['','所有專案']],'');
  year.node.hidden=period.input.value==='all';
  const output=el('div',{class:'li-wf-report-output'});
  const catalogState=el('p',{class:'li-note','aria-live':'polite'});
  let selection=0,projectRequest=0,projectList=[],catalogKey='',rosterAvailable=false;
  const unavailable=error=>['FORBIDDEN','SCOPE_FORBIDDEN','UNKNOWN_ACTION'].includes(error.code);
  const importAnnual=button('匯入 Excel',()=>openReportImport(api,null,undefined,{
   employeeId:scope.input.value==='employee'?selected:null,year:period.input.value==='year'?parseAnnualYear(year.input.value):null,
   projectId:project.input.value,projectCode:projectList.find(p=>p.project_id===project.input.value)?.legacy_code,
  }));

  function updateReportSubtitle(){
   const selectedYear=parseAnnualYear(year.input.value);
   const time=period.input.value==='all'?'跨年度':selectedYear?annualYearLabel(selectedYear):'選擇年度';
   const who=scope.input.value==='employee'?staff.find(p=>p.employeeId===selected)?.name||'所選人員'
    :scope.input.selectedOptions?.[0]?.textContent;
   subtitle.textContent=[time,who].filter(Boolean).join(' · ');
  }

  function resetAnnualSheet(){
    slot(viewTools);
   slot(headingActions,importAnnual);
   slot(footerSummary);
   output.replaceChildren();
  }

  async function readProjects(periodYear,scopeValue){
   if(periodYear){
    try{
     const result=await read('projects.year',{scope:scopeValue,year:periodYear},at);
     if(!Array.isArray(result.projects))throw Error('年度案件名冊格式無效');
     return {projects:result.projects,hasYearRoster:true};
    }catch(error){
     if(error.code!=='UNKNOWN_ACTION')throw error;
    }
   }
   const result=await read('report.projects',{scope:scopeValue},at);
   if(!Array.isArray(result.projects))throw Error('案件名冊格式無效');
   return {projects:result.projects,hasYearRoster:false};
  }

  function rosterFor(projects, criteria){
   return criteria.projectId?projects.filter(p=>p.project_id===criteria.projectId):projects;
  }

  function annualSheet(rows,criteria,available,queried=true){
   const key=JSON.stringify([selected,criteria.year,criteria.scope,criteria.projectId]);
   if(reportFilter.grid?.key!==key)reportFilter.grid={key};
   const state=reportFilter.grid;
   const heading=annualYearLabel(criteria.year)+' · 年度專案總時數';
   const wb=workbench({state,title:'專案年度明細',label:heading});
    slot(viewTools,wb.tools);
   const data=annualProjectData(rows,{liveAvailable:available,queried});
   const display=value=>typeof value==='number'?value.toLocaleString('zh-TW',{maximumFractionDigits:2}):value;
   const gridRecords=rows.map((row,index)=>({key:row.id,detail:row,values:data.rows[index].map(display)}));
   const wrap=el('section',{class:'li-wf-annual-workspace'},
    el('h3',{},heading),wb.node,
    el('p',{class:'li-note'},'各欄保留各自的工時口徑。原始年度時數和已確認更正值分開顯示。'));
   output.prepend(wrap);
   renderGrid(wb.sheet,data.headings,gridRecords,{state,label:heading,empty:'此年度及查閱範圍內無符合的專案。',
    selectRow:(record,info)=>{
     const row=record.detail;
     const target=Array.from(project.input.options).some(option=>option.value===row.id);
     const go=button('查詢此專案',()=>{
      project.input.value=row.id;
      project.input.dispatchEvent(new Event('change',{bubbles:true}));
      query.click();
     });
     go.disabled=!target;
     wb.select({...info,title:row.name,detail:()=>detailFields([
      ['案號',row.code],['年度狀態',row.status],['啟用日期',row.start],['結案日期',row.end],
      ...data.headings.slice(3).map((label,index)=>[label,record.values[index+3]]),
      ['歷史來源',row.sourceNames.join('、')],['歷史更正版本',row.historicalVersion],
     ]),actions:()=>[go]});
    }});
   wb.sheet.scrollTop=state.scrollTop||0;
   wb.sheet.scrollLeft=state.scrollLeft||0;
   wb.sheet.addEventListener('scroll',()=>{state.scrollTop=wb.sheet.scrollTop;state.scrollLeft=wb.sheet.scrollLeft;},{passive:true});
   summarize([['年度案件',rows.length+' 筆'],['範圍',scope.input.selectedOptions?.[0]?.textContent||'']]);
  }

  function initialAnnualSheet(){
   if(!rosterAvailable||period.input.value!=='year')return;
   const criteria={scope:scope.input.value,year:parseAnnualYear(year.input.value),projectId:project.input.value||null};
   if(!criteria.year)return;
   annualSheet(annualProjectRows(rosterFor(projectList,criteria),null,null),criteria,false,false);
  }

  async function runQuery(){
   const yearValue=period.input.value==='all'?null:parseAnnualYear(year.input.value);
   if(period.input.value==='year'&&!yearValue)throw Error('請輸入有效的民國或西元年度。');
   const requestedKey=JSON.stringify([yearValue,scope.input.value]);
   if(catalogKey!==requestedKey)await projects();
   check(at);
   const seq=selection;
   const criteria={scope:scope.input.value,year:period.input.value==='all'?null:parseAnnualYear(year.input.value),projectId:project.input.value||null};
   if(catalogKey!==JSON.stringify([criteria.year,criteria.scope]))return;
   if(!criteria.year&&!criteria.projectId)throw Error('跨年度查詢請先選擇案件。');
   const [r,live]=await Promise.all([read('report.export',criteria,at),read('report.preview',criteria,at)
    .catch(error=>{if(unavailable(error))return null;throw error;})]);
   if(seq!==selection)return;
   if(r.scope!==criteria.scope||r.year!==criteria.year||(r.projectId||null)!==criteria.projectId)
    throw Error('報表回應的年度、專案或查閱範圍與目前條件不符。');
   if(live&&!Array.isArray(live.rows))throw Error('即時填報格式無效。');
   const viewKey=JSON.stringify([selected,criteria]);if(settlementView.key!==viewKey)Object.assign(settlementView,{key:viewKey,kind:null,state:{}});
   reportFilter.queried=true;
   const s=summarizeReport(r);
   const annualRoster=criteria.year&&rosterAvailable?rosterFor(projectList,criteria):[];
   const usesAnnualRoster=Boolean(criteria.year&&rosterAvailable);
   async function latest({annual=false}={}){
    const fresh=await read('report.export',criteria,at);
    const signature=x=>JSON.stringify([x.rows,x.excludedMonths,x.balances,x.standardMinutes,x.scope,x.year,x.projectId]);
    if(seq!==selection||signature(r)!==signature(fresh))throw Error('資料或範圍已變更，請重新查詢後下載。');
    const freshRoster=usesAnnualRoster?await readProjects(criteria.year,criteria.scope):null;
    if(seq!==selection||freshRoster&&(!freshRoster.hasYearRoster||JSON.stringify(rosterFor(freshRoster.projects,criteria))!==JSON.stringify(annualRoster))){
     throw Error('年度案件名冊已更新，請重新查詢後下載。');
    }
    if(!annual)return fresh;
    const freshLive=await read('report.preview',criteria,at)
     .catch(error=>{if(unavailable(error))return null;throw error;});
    if(seq!==selection||JSON.stringify(freshLive?.rows||null)!==JSON.stringify(live?.rows||null))throw Error('即時工時已更新，請重新查詢後下載。');
    return {report:fresh,live:freshLive};
   }
   const fileButton=(label,make)=>{const b=button(label,()=>busy(b,status,async()=>make(await latest())));return b;};
   const periodLabel=criteria.year?annualYearLabel(criteria.year):'跨年度';
   const filePrefix='LEAVES-'+(criteria.year||'跨年度')+'-'+(projectList.find(p=>p.project_id===criteria.projectId)?.legacy_code||criteria.scope);
   const liveRows=live?.rows||[];
   const liveHours=liveRows.reduce((t,x)=>t+(x.actualMinutes??0),0),notClosed=liveRows.reduce((t,x)=>t+x.unclosedMinutes,0);
   const missing=liveRows.reduce((t,x)=>t+x.missing,0);
   const pending=el('section',{class:'li-card'},el('h3',{},'即時填報'),live?
    el('div',{},el('p',{},'已填實際 '+hours(liveHours)+'h · 其中未核定 '+hours(notClosed)+'h · 實際待確認 '+missing+' 筆'),
     table(['人員','專案','工作階段','預計小時','已填實際','待確認筆數'],
      liveRows.map(x=>[x.name,x.projectName||(x.projectId?'既有專案':'公司內部'),business.find(b=>b[0]===x.business)?.[1],
       hours(x.plannedMinutes),hours(x.actualMinutes),x.missing]))):
    el('p',{class:'li-note'},'目前權限或資料來源無法提供這個範圍的即時填報。'));
   const approved=el('section',{class:'li-card'},el('h3',{},'月結核定｜'+hours(s.total)+' 小時'),
    el('p',{class:'li-note'},'下載使用已核定的有效月結版本。歷史匯入請至「歷史來源報表」查看。'),
    table(['人員','專案','工作階段','小時','占本次比例'],s.rows.map(x=>[x.name,x.project,business.find(b=>b[0]===x.business)?.[1],
     hours(x.minutes),(x.ratio*100).toFixed(2)+'%'])),
    el('h3',{},'未納入核定的月份'),table(['員工','月份','狀態'],s.excluded.map(x=>[
     staff.find(p=>p.employeeId===x.employeeId)?.name||x.employeeId,x.month,x.status==='reopened'?'撤回核定':'未核定'])),
    el('div',{class:'li-actions'},
     fileButton('下載核定 Excel',fresh=>download(filePrefix+'-核定工時.xlsx',reportWorkbook(fresh))),
     fileButton('下載核定 CSV',fresh=>download(filePrefix+'-核定工時.csv',new Blob([reportCSV(fresh)],{type:'text/csv;charset=utf-8'})))));
   const forms=el('section',{class:'li-card'}),formPreview=el('div');
   const projectItem=projectList.find(p=>p.project_id===criteria.projectId)||{};
   async function showForm(kind){
    const localSeq=++formSeq;if(settlementView.kind!==kind){settlementView.kind=kind;settlementView.state={};}
    const settings={name:staff.find(x=>x.employeeId===selected)?.name,projectName:projectItem.name,legacyCode:projectItem.legacy_code,standard:r.standardMinutes,
     annualProjects:usesAnnualRoster?annualRoster:null};
    const noteScope=kind==='case'?{projectId:criteria.projectId}:kind==='personal'?{year:criteria.year,subjectId:selected}:null;
    if(noteScope)settings.notes=(await read('form.read',noteScope,at)).notes;
    const doc=await settlementDocument(r,kind,settings);check(at);if(localSeq!==formSeq||seq!==selection)return;
    const preview=el('div');formPreview.replaceChildren(fileButton('下載 '+doc.title+' Excel',async fresh=>{if(noteScope)settings.notes=(await read('form.read',noteScope,at)).notes;const current=await settlementDocument(fresh,kind,settings);check(at);download(filePrefix+'-'+doc.title+'.xlsx',current.download());}),preview);
    await mountCompanyPreview(preview,{entries:[],month:date.input.value},null,[],api.person(),{state:settlementView.state,documentSource:doc,onCell:target=>{
     if(target.anchor){
      const editor=dialog(target.label),canEdit=kind==='case'?api.can('project.manage'):selected===api.person().employeeId&&api.can('progress.edit');
      const input=el('textarea',{maxLength:500,rows:4,disabled:!canEdit},target.old?.content||'');editor.content.append(input);
      if(canEdit){const save=button('保存',()=>busy(save,editor.status,async()=>{await api.progress('form.save',{...noteScope,anchor:target.anchor,content:input.value,expectedRevision:target.old?.revision||0},true);editor.close();await showForm(kind);}));editor.content.append(save);}return;
     }
     const d=dialog('結算格來源');d.content.append(el('h3',{},target.label),target.records.length?table(['人員','案名','期間','時數','來源與更正'],target.records.map(item=>[item.name,item.projectName,item.period==='day'?item.start:item.start+' ～ '+item.end,hours(item.minutes),
      item.entry?button('查看核定明細',()=>{d.close();returnReport={person:selected,date:date.input.value};selected=item.employeeId;person.input.value=selected;date.input.value=item.start;tab='monthly';load();}):
      button('查看／更正結算',()=>{d.close();openBalanceEditor(api,item,load);})])):el('p',{},'此格目前沒有來源工時。'));
     if(!target.records.length&&target.defaults){
      const item=target.defaults;
      if(item.employeeId===api.person().employeeId||api.can('month.close')){
       const add=button('補登此格的結算時數',()=>busy(add,d.status,async()=>{
        const key=new TextEncoder().encode('manual-settlement:'+crypto.randomUUID());
        const source=[...new Uint8Array(await crypto.subtle.digest('SHA-256',key))].map(n=>n.toString(16).padStart(2,'0')).join('');
        d.close();openBalanceEditor(api,{...item,revision:0,source},load);
       }));d.content.append(add);
      }
     }
     if(!target.records.length)d.content.append(button('從 Excel 比對匯入',()=>{d.close();openReportImport(api,null);}));
    }});
   }
   let formSeq=0;
   const buttons=[];
   if(criteria.projectId&&!criteria.year)buttons.push(['case','跨年度專案 · A4 橫式']);
   if(criteria.year&&criteria.scope==='employee')buttons.push(['personal','個人進度結算 · A4 直式']);
   if(criteria.year&&criteria.scope==='company')buttons.push(['company','公司年度 · 原版 A3'],['a4','公司年度 · 分頁 A4']);
   forms.append(el('h3',{},'公司結算表'),el('p',{class:'li-note'},'時數含核定明細及本次系統已匯入且無重疊的結算。跨年度專案請選單一案件及「跨年度」。個人月欄僅計入有月份的來源。尚無本次結算工時的案件可在附表查閱。'),
    ...buttons.map(([key,label])=>{const b=button(label,()=>busy(b,status,()=>showForm(key)));return b;}),formPreview);
   const balances=r.balances||[];output.replaceChildren(el('p',{class:'li-note'},[periodLabel,scope.input.selectedOptions?.[0]?.textContent||criteria.scope,criteria.scope==='employee'?(staff.find(p=>p.employeeId===selected)?.name||selected):'',projectItem.legacy_code,projectItem.name||'所有專案','查詢 '+new Date().toLocaleTimeString('zh-TW')].filter(Boolean).join(' · ')),pending,approved,el('p',{},'已採用舊結算 '+hours(balances.filter(b=>!b.overlap).reduce((n,b)=>n+b.minutes,0))+'h · 重疊待核對 '+balances.filter(b=>b.overlap).length+' 筆'),forms);
   if(criteria.year){
    const annualRows=annualProjectRows(annualRoster,live,r);
    annualSheet(annualRows,criteria,Boolean(live));
    const exportAnnual=button('下載年度總表 Excel',()=>busy(exportAnnual,status,async()=>{
     const fresh=await latest({annual:true});
     const rows=annualProjectRows(annualRoster,fresh.live,fresh.report);
     download(filePrefix+'-年度專案總時數.xlsx',annualProjectWorkbook(rows,criteria,
      {liveAvailable:Boolean(fresh.live),rosterAvailable:usesAnnualRoster}));
     status.textContent='已下載與畫面同口徑的年度總表。';
    }));
    slot(headingActions,importAnnual,exportAnnual);
   }
   if(balances.length)output.append(el('h3',{},'已匯入的結算來源'),table(['期間','人員','案件','小時','計入狀態'],balances.map(b=>[b.period==='lifetime'?'所有年度':b.start,b.name,b.projectName,hours(b.minutes),b.overlap?'重疊待核對':'歷史結算'])));
   if(api.can('ai.use')&&typeof api.chat==='function')mountReportQuestion(approved,api,{scope:r.scope,year:r.year,projectId:r.projectId,employeeId:selected},()=>check(at));
   if(buttons.some(([key])=>key===settlementView.kind))await showForm(settlementView.kind);
   status.textContent='已查詢工時';
  }
  const query=button('查詢專案／年度工時',()=>busy(query,status,runQuery),'li-primary');
  async function projects(){
   const request=++projectRequest,old=reportFilter.projectId;
   const periodYear=period.input.value==='all'?null:parseAnnualYear(year.input.value);
   const scopeValue=scope.input.value;
   selection++;query.dataset.locked='true';query.disabled=true;project.input.disabled=true;resetAnnualSheet();catalogState.textContent='';
   try{
    if(period.input.value==='year'&&!periodYear){catalogKey='';return;}
    const result=await readProjects(periodYear,scopeValue);
    if(request!==projectRequest)return;
    projectList=result.projects;
    rosterAvailable=result.hasYearRoster;
    catalogKey=JSON.stringify([periodYear,scopeValue]);
    project.input.replaceChildren(el('option',{value:''},'所有專案'),...projectList.map(p=>
     el('option',{value:p.project_id},[p.legacy_code,p.name].filter(Boolean).join(' · ')
      +(p.year_state&&p.year_state!=='active'?'（'+projectYearStatus(p)+'）':!p.active&&!p.year_state?'（歷史）':''))));
    project.input.value=projectList.some(p=>p.project_id===old)?old:'';
    reportFilter.projectId=project.input.value;
    if(periodYear&&!rosterAvailable)catalogState.textContent='本環境尚未提供年度承接名冊，總表可查詢已存在本年度工時或結算來源的案件。';
    initialAnnualSheet();
   }finally{
    if(request===projectRequest){query.dataset.locked='false';project.input.disabled=false;query.disabled=false;}
   }
  }
  const reloadProjects=()=>projects().catch(e=>{if(e.code!=='STALE_SESSION')status.textContent=errorText(e);});
  const clear=()=>{
   selection++;reportFilter.projectId=project.input.value;reportFilter.scope=scope.input.value;
   if(parseAnnualYear(year.input.value))reportFilter.year=String(parseAnnualYear(year.input.value));
   reportFilter.period=period.input.value;reportFilter.queried=false;year.node.hidden=period.input.value==='all';
   resetAnnualSheet();updateReportSubtitle();
  };
  const changePeriod=()=>{clear();reloadProjects();};
  scope.input.addEventListener('change',changePeriod);
  period.input.addEventListener('change',changePeriod);
  project.input.addEventListener('change',()=>{clear();initialAnnualSheet();});
  year.input.addEventListener('change',changePeriod);
  const presets=el('div',{class:'li-actions'});
  function preset(label,targetScope,targetPeriod){
   presets.append(button(label,()=>{scope.input.value=targetScope||scope.input.value;period.input.value=targetPeriod;
    if(targetPeriod==='year'){project.input.value='';year.input.value=String((parseAnnualYear(reportFilter.year)||currentYear)-1911);}
    reportFilter.scope=scope.input.value;clear();
    projects().then(()=>{if(targetPeriod==='all')project.input.focus();else query.click();}).catch(e=>status.textContent=errorText(e));
   }));
  }
  preset('所選人員年度','employee','year');preset('單一案件跨年',null,'all');
  if(allowed==='company')preset('公司年度','company','year');
  slot(extraFilters,scope.node,period.node,year.node,project.node,query);
  updateReportSubtitle();
  body.append(catalogState,output,presets,templatePreview('空白專案時數結算表','空白專案時數結算表.xlsx',blankProjectWorkbook,()=>check(at)));
   await projects();if(reportFilter.queried)await runQuery();
 }
 let refreshTicket=0,lastLoad=Date.now();
 const queueRefresh=()=>{
  if(disposed||refreshTicket)return;
  refreshTicket=requestAnimationFrame(()=>{
   refreshTicket=0;
   if(!disposed){lastLoad=Date.now();load();}
  });
 };
 const imported=()=>queueRefresh();
 const onSaved=event=>{
  const detail=event.detail||{},savedDates=[detail.date,detail.previousDate].filter(x=>typeof x==='string');
  if(tab==='reports'){
   if(reportFilter.scope==='employee'&&detail.employeeId!==selected)return;
   if(reportFilter.period==='all'||savedDates.some(day=>day.slice(0,4)===String(reportFilter.year)))queueRefresh();
   return;
  }
  if(detail.employeeId!==selected)return;
  const day=date.input.value;
  if(!day)return;
  const matches=tab==='daily'?savedDates.includes(day):
   tab==='plans'?savedDates.some(saved=>periodStart(saved,planKind)===periodStart(day,planKind)):
   tab==='month'||tab==='monthly'?savedDates.some(saved=>saved.slice(0,7)===day.slice(0,7)):false;
  if(matches)queueRefresh();
 };
 const onProjectsChanged=event=>{
  if(!api.person()||event.detail?.environment&&event.detail.environment!==api.person().environment)return;
  if(tab!=='history')queueRefresh();
 };
 const onHistoryCorrected=event=>{
  if(tab!=='reports')return;
  const {environment,year}=event.detail||{};
  if(!api.person()||environment&&environment!==api.person().environment)return;
  if(year==null||reportFilter.period==='all'||String(year)===String(reportFilter.year))queueRefresh();
 };
 const onFocus=()=>{
  if(tab==='reports'&&reportFilter.queried&&Date.now()-lastLoad>=15000)queueRefresh();
 };
 window.addEventListener('leaves:report-imported',imported);
 window.addEventListener('leaves:daily-saved',onSaved);
 window.addEventListener('leaves:projects-changed',onProjectsChanged);
 window.addEventListener('leaves:history-corrected',onHistoryCorrected);
 window.addEventListener('focus',onFocus);
 async function syncRoster(at){
  rosterNotice='';
  const actor=api.person();
  if(tab==='history')return;
  const action=tab==='reports'?'report.staff':tab==='month'?'staff.list':'work.staff';
  try{
   const result=await api.progress(action);check(at);
   if(!Array.isArray(result.staff))throw Error('人員名冊格式不符');
   staff=result.staff;
  }catch(error){
   check(at);
   if(!['UNKNOWN_ACTION','FORBIDDEN','SCOPE_FORBIDDEN'].includes(error.code))throw error;
   staff=[{employeeId:actor.employeeId,name:actor.name}];
   rosterNotice=error.code==='UNKNOWN_ACTION'?'本環境尚未更新人員查閱介面，目前顯示本人':'目前僅可查閱本人';
  }
  if(!staff.some(p=>p.employeeId===selected)){
   selected=actor.employeeId;
   if(!staff.some(p=>p.employeeId===selected))staff=[{employeeId:actor.employeeId,name:actor.name},...staff];
   rosterNotice='原查閱人員已變更，已切回本人';
  }
  person.input.replaceChildren(...staff.map(p=>el('option',{value:p.employeeId},p.employeeId===actor.employeeId?'本人':p.name)));
  person.input.value=selected;
 }
 await load();
 return {navigate,dispose(){
  disposed=true;epoch++;
  if(refreshTicket)cancelAnimationFrame(refreshTicket);
  window.removeEventListener('leaves:daily-saved',onSaved);
  window.removeEventListener('leaves:report-imported',imported);
  window.removeEventListener('leaves:projects-changed',onProjectsChanged);
  window.removeEventListener('leaves:history-corrected',onHistoryCorrected);
  window.removeEventListener('focus',onFocus);
  root.classList.remove('li-workforce-shell','li-wf-standalone');
  host?.classList.remove('li-workforce-dialog');
  root.replaceChildren();
 },canHotSwap:()=>!document.querySelector('.li-dialog[open]')};
}
