import {el,field,select,button,dialog,busy,errorText,table,localDate} from '../shared/dom.mjs';
import {installProjectCatalogStyle} from './project-catalog-style.mjs';

const accessBySession=new WeakMap();
const catalogRegistry=Symbol.for('leaves.projectCatalogs');
const catalogTabs=[['daily','每日工作'],['monthly','月報彙整'],['reports','年度／專案報表'],
  ['month','出勤與月結'],['plans','週／月計畫'],['history','歷史來源報表']];
const statusTitles={open:'進行中',closed:'已結案',removed:'已移除',unassigned:'待指派',pending:'待建檔',review:'案號待核對'};
const categories={I:'設計',S:'服務評估',R:'維修'};
const legacyStatuses={eligible:'可確認承接',review_closed:'已結案，請核對',missing_members:'缺在職填報成員',
  missing_code:'缺案號',not_found:'待建檔',ambiguous:'案號待核對',name_mismatch:'案名不符',removed:'已移除',linked:'已完成對應'};
const statusNames=Object.entries(statusTitles);
const timestampTaipei=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const codeKey=value=>String(value||'').normalize('NFKC').replace(/\s+/g,'').toUpperCase();
const legacyKey=c=>c.code+'\u001f'+c.name;
const validScopeError=e=>['FORBIDDEN','SCOPE_FORBIDDEN','PROJECT_FORBIDDEN'].includes(e?.code);
const unsupported=e=>['UNKNOWN_ACTION','BAD_ACTION'].includes(e?.code||e?.message);
const assertArray=value=>Array.isArray(value)?value:[];
const employeeId=p=>p?.employeeId;

export function canOpenProjectCatalog(api){
  return Boolean(api.person()&&(api.can('project.manage')||api.can('project.create')));
}

export async function projectCatalogAccess(api){
  const person=api.person();
  if(!person)return false;
  const key=JSON.stringify([api.epoch?.(),person.environment,person.employeeId,person.revision,person.permissions]);
  const prior=accessBySession.get(api);
  if(prior?.key===key)return prior.promise;
  const promise=api.progress('projects.access').then(result=>result?.canView===true).catch(error=>{
    if(unsupported(error))return canOpenProjectCatalog(api);
    if(validScopeError(error))return false;
    accessBySession.delete(api);
    throw error;
  });
  accessBySession.set(api,{key,promise});
  return promise;
}

function catalogStatus(project){
  if(project.removed)return 'removed';
  if(project.status==='unassigned'||project.year_state==='unassigned'||project.active&&project.memberCount===0)return 'unassigned';
  if(project.active)return 'open';
  return 'closed';
}

function categoryLabel(code,category){
  const fromService={design:'I',service:'S',repair:'R',other:''};
  const key=fromService[category]??codeKey(code).slice(0,1);
  return categories[key]||'—';
}

function dateText(value){
  if(!value||!Number.isFinite(Date.parse(value)))return '—';
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  return timestampTaipei.format(new Date(value));
}

function countMembers(project){
  if(Number.isInteger(project.memberCount)&&project.memberCount>=0)return project.memberCount;
  if(Array.isArray(project.members))return project.members.length;
  return null;
}

function selectedValue(people,p){
  return people.find(x=>x.employeeId===p)||{employeeId:p,state:'unknown',name:'既有成員（名冊不可見）'};
}

function stateLabel(state){
  const names={active:'在職',disabled:'已停用',suspended:'已停權',inactive:'非在職',unknown:'歷史指派',left:'離職'};
  return names[state]||'歷史指派';
}

function newCatalogWindow(title){
  const win=dialog(title);
  win.box.classList.add('li-project-window','li-project-preview');
  return win;
}

function domainError(error){
  if(unsupported(error))return '此環境尚未提供這項專案操作。';
  if(['REVISION_CONFLICT','PLAN_STALE','STALE_PREVIEW','IMPACT_CHANGED'].includes(error.code))
    return '資料已有更新，請重新讀取並產生差異。';
  if(error.code==='HISTORY_SOURCE_REVIEW_REQUIRED')return '請先核對已匯入的 114 年年度案件結算來源。';
  if(error.code==='PROJECT_MEMBERS_REQUIRED')return '啟用案件至少要指定一位在職填報人員。';
  return errorText(error);
}

export async function openProjectCatalog(api,staff=[],onSaved=()=>{},query=''){
  const person=api.person(),session=api.epoch?.();
  if(!person||!await projectCatalogAccess(api))throw new Error('目前身分沒有專案管理權限。');
  if(api.epoch?.()!==session||employeeId(api.person())!==employeeId(person))throw new Error('登入已變更，請重新開啟。');
  // The bundled runtime and the loadable workforce module live at different URLs.
  const openCatalogs=window[catalogRegistry]??=new WeakMap();
  const existing=openCatalogs.get(api);
  if(existing?.box.open){
    if(query)existing.search(query);
    window.LeavesWindowStack?.raise(existing.box);
    existing.box.focus();
    return existing;
  }

  installProjectCatalogStyle();
  let closed=false,version=0,memberVersion=0,mode='catalog',detailMode='project',activeId=null,detailsVisible=true;
  let projects=[],candidates=[],assignable=[],canCreate=false,canLegacy=false,modern=false,referenceMessage='';
  let membersResult=null;
  const isCurrent=()=>!closed&&api.epoch?.()===session&&api.person()?.employeeId===person.employeeId;
  const verify=()=>{if(!isCurrent())throw Object.assign(new Error('登入已變更或窗口已關閉。'),{code:'STALE_SESSION'});};
  const onClose=()=>{
    closed=true;version++;memberVersion++;
    if(openCatalogs.get(api)?.box===d.box)openCatalogs.delete(api);
    window.LeavesWindowStack?.unregister(d.box);
  };
  const d=dialog('進度與工時',{modal:false,width:1510,height:850,close:onClose});
  d.box.classList.add('li-project-catalog','li-project-window');
  d.box.querySelector('h2').prepend(el('span',{class:'pc-brand'},'LEAVES AI'));
  window.LeavesWindowStack?.register(d.box);
  window.LeavesWindowStack?.raise(d.box);
  d.box.addEventListener('pointerdown',()=>window.LeavesWindowStack?.raise(d.box));

  const accessLegacyManage=api.can('project.manage');
  const nav=el('nav',{class:'pc-nav','aria-label':'進度與工時分頁'});
  if(typeof api.openWorkforce==='function'){
    for(const [tab,label] of catalogTabs){
      if(tab==='history'&&person.permissions?.['reports.export']!=='company')continue;
      if(tab==='reports'&&!api.can('reports.export'))continue;
      if(!['history','reports'].includes(tab)&&!api.can('progress.view'))continue;
      nav.append(button(label,()=>{d.close();api.openWorkforce(tab).catch(e=>alert(errorText(e)));}));
    }
  }
  nav.append(el('span',{'aria-current':'page'},'專案管理'));
  const create=button('新增專案',()=>editProject(),'li-primary');
  const edit=button('編輯專案',()=>editProject(projects.find(p=>p.project_id===activeId)));
  const title=el('div',{class:'pc-heading'},el('div',{},el('h1',{},'專案管理'),el('p',{},'案件總表')),el('div',{class:'pc-actions'},edit,create));
  const search=field('搜尋','search',query,{placeholder:'案號或案名'});
  const category=select('案件分類',[['','所有分類'],...Object.entries(categories)],'');
  const statusFilter=select('狀態',[['','使用中與歷史案件'],...statusNames],'');
  const refresh=button('重新讀取',()=>busy(refresh,d.status,load));
  const toggleDetails=button('收合明細',()=>{
    detailsVisible=!detailsVisible;
    paintDetails();
  },'pc-end');
  const tools=el('div',{class:'pc-tools'},search.node,category.node,statusFilter.node,refresh,toggleDetails);
  const list=el('div',{class:'pc-scroll',tabIndex:0,'aria-label':'案件清單'});
  const details=el('aside',{class:'pc-detail','aria-label':'專案明細'});
  const area=el('div',{class:'pc-main'},list,details);
  const counts=el('span');
  const showPending=button('待建與待核對',()=>{mode=mode==='pending'?'catalog':'pending';paint();});
  const legacy=button('114 年案件比對',()=>openLegacyPreview());
  const oldCodes=button('舊人員編號',()=>openOldCode());
  d.content.append(nav,title,tools,area,el('footer',{class:'pc-bottom'},counts,showPending,legacy,oldCodes));
  d.search=value=>{search.input.value=value;paint();};
  openCatalogs.set(api,d);
  search.input.addEventListener('input',paint);
  for(const control of [category.input,statusFilter.input])control.addEventListener('change',()=>{mode='catalog';paint();});

  function selectProject(project,memberMode=false){
    if(activeId!==project.project_id){membersResult=null;memberVersion++;}
    activeId=project.project_id;
    detailMode=memberMode?'members':'project';
    detailsVisible=true;
    paintList();
    paintDetails();
    if(memberMode&&membersResult?.projectId!==activeId)readMembers(project).catch(e=>showError(e));
  }

  function paint(){
    if(!isCurrent())return;
    paintList();paintDetails();
  }

  function paintList(){
    const filter=codeKey(search.input.value);
    const matches=(code,name)=>codeKey(code+' '+name).includes(filter)&&(!category.input.value||codeKey(code).startsWith(category.input.value));
    const existingCodes=new Set(projects.map(p=>codeKey(p.legacy_code)));
    const visibleProjects=mode==='pending'?[]:projects.filter(p=>{
      if(!matches(p.legacy_code,p.name))return false;
      const state=catalogStatus(p),filter=statusFilter.input.value;
      return filter?state===filter:state!=='removed';
    });
    const candidatesVisible=candidates.filter(p=>(p.review!=='ready'||!existingCodes.has(codeKey(p.code)))&&
      matches(p.code,p.name));
    const pendingRows=candidatesVisible.filter(p=>mode==='pending'||(filter&&!statusFilter.input.value)||
      statusFilter.input.value===(p.review==='ready'?'pending':'review'));
    const keyRows=new Set();
    const rows=[];
    for(const project of visibleProjects){
      const count=countMembers(project),state=catalogStatus(project),id=project.project_id;
      const name=button(project.name,()=>selectProject(project));
      const member=button(count===null?'查看':count+' 人',()=>selectProject(project,true),'pc-member-count');
      member.setAttribute('aria-label',project.name+'的成員'+(count===null?'':'，'+count+' 人'));
      const row=el('tr',{'data-current':String(activeId===id)},el('td',{},project.legacy_code||'—'),el('td',{},name),
        el('td',{},categoryLabel(project.legacy_code,project.category)),
        el('td',{},el('span',{class:'pc-status-chip','data-status':state},statusTitles[state])),
        el('td',{},member),el('td',{},dateText(project.created_at||project.createdAt||project.started_on)));
      row.addEventListener('click',event=>{if(!event.target.closest('button'))selectProject(project);});
      rows.push(row);
    }
    for(const candidate of pendingRows){
      if(keyRows.has(legacyKey(candidate)))continue;
      keyRows.add(legacyKey(candidate));
      const state=candidate.review==='ready'?'pending':'review';
      const name=canCreate&&state==='pending'?button(candidate.name,()=>editProject(null,candidate)):candidate.name;
      rows.push(el('tr',{},el('td',{},candidate.code||'—'),el('td',{},name),
        el('td',{},categoryLabel(candidate.code)),el('td',{},el('span',{class:'pc-status-chip','data-status':state},statusTitles[state])),
        el('td',{},'—'),el('td',{},'—')));
    }
    const scroll=[list.scrollLeft,list.scrollTop];
    const headings=['案號','專案名稱','案件分類','狀態','成員','建檔日期'];
    const empty=mode==='pending'&&referenceMessage?referenceMessage:filter?'找不到符合的案件。':'這個範圍目前沒有案件。';
    list.replaceChildren(rows.length?el('table',{},el('thead',{},el('tr',{},headings.map(x=>el('th',{scope:'col'},x)))),el('tbody',{},rows)):el('p',{class:'pc-empty'},empty));
    list.scrollLeft=scroll[0];list.scrollTop=scroll[1];
    if(!activeId&&visibleProjects.length){activeId=visibleProjects[0].project_id;list.querySelector('tbody tr')?.setAttribute('data-current','true');}
    counts.replaceChildren('案件清單 ',el('strong',{},visibleProjects.length+' 筆'),' · 待建檔 ',
      el('strong',{},candidatesVisible.filter(x=>x.review==='ready').length+' 筆'),' · 案號待核對 ',
      el('strong',{},candidatesVisible.filter(x=>x.review!=='ready').length+' 筆'));
    showPending.textContent=mode==='pending'?'返回專案清單':'待建與待核對';
    showPending.setAttribute('aria-pressed',String(mode==='pending'));
    create.hidden=!canCreate;
    legacy.hidden=!canLegacy;
    oldCodes.hidden=!(accessLegacyManage&&person.permissions?.['people.manage']==='company'&&staff.length);
  }

  function paintDetails(){
    const project=projects.find(p=>p.project_id===activeId);
    details.hidden=!detailsVisible;
    area.classList.toggle('pc-wide',!detailsVisible);
    toggleDetails.textContent=detailsVisible?'收合明細':'展開明細';
    toggleDetails.setAttribute('aria-expanded',String(detailsVisible));
    edit.hidden=!(project?.canEdit&&!project.removed);
    if(!detailsVisible)return;
    if(!project){
      details.replaceChildren(el('h3',{},'專案明細'),el('p',{},'選擇案件即可查看。'));
      return;
    }
    const projectMembers=button('查看成員',()=>selectProject(project,true));
    const editAction=!project.removed&&project.canEdit?button('編輯專案',()=>editProject(project)):null;
    const status=!project.removed&&project.canChangeStatus?button(project.active?'結案':'重新啟用',()=>editProject(project,null,project.active?'closed':'active')):null;
    const remove=!project.removed&&project.canRemove?button('移除專案',()=>openImpact(project,'remove'),'li-danger'):null;
    const restore=project.removed&&project.canRestore?button('還原專案',()=>openImpact(project,'restore')):null;
    const summary=el('p',{},[project.legacy_code,project.name].filter(Boolean).join(' · '));
    const modeMembers=detailMode==='members';
    const editable=project.canAssign&&!project.removed;
    const count=countMembers(project);
    const result=membersResult?.projectId===activeId?membersResult:null;
    const memberList=el('div',{class:'pc-detail-body'});
    if(modeMembers){
      if(result?.error)memberList.append(el('p',{},result.error),button('重新讀取成員',()=>readMembers(project)));
      else if(!result)memberList.append(el('p',{role:'status'},'讀取成員中…'));
      else{
        const active=result.members.filter(p=>p.state==='active');
        const former=result.members.filter(p=>p.state!=='active');
        if(active.length)memberList.append(el('ul',{},active.map(p=>el('li',{},p.name))));
        else memberList.append(el('p',{},'目前沒有可見的在職指派成員。'));
        if(former.length)memberList.append(el('p',{class:'li-note'},'歷史指派'),el('ul',{},former.map(p=>el('li',{},p.name+' · '+stateLabel(p.state)))));
      }
    }else{
      const entries=[['案號',project.legacy_code],['專案名稱',project.name],
        ['案件分類',categoryLabel(project.legacy_code,project.category)],['案件狀態',statusTitles[catalogStatus(project)]],
        ['成員',count===null?'依權限查看':count+' 人']];
      if(project.started_on)entries.push(['開始日期',dateText(project.started_on)]);
      if(project.closed_on)entries.push(['結案日期',dateText(project.closed_on)]);
      memberList.append(el('dl',{class:'pc-readout'},entries.map(([label,value])=>[el('dt',{},label),el('dd',{},value||'—')])));
    }
    const memberButton=editable?button('指派成員',()=>openMemberPicker(project)):null;
    details.replaceChildren(el('h3',{},modeMembers?'專案成員':'專案明細'),summary,memberList,
      el('div',{class:'pc-detail-actions'},modeMembers?button('返回明細',()=>selectProject(project)):projectMembers,
        memberButton,editAction,status,remove,restore));
  }

  async function load(){
    const at=++version;
    const result=await api.progress('projects.workspace',{includeRemoved:true}).catch(async error=>{
      if(!unsupported(error))throw error;
      const fallback=await api.progress(accessLegacyManage?'projects.manage':'projects.list',{assignedOnly:true});
      return {legacy:true,projects:assertArray(fallback.projects).map(p=>({...p,
        canEdit:accessLegacyManage,canAssign:accessLegacyManage,canChangeStatus:accessLegacyManage})),
        canCreate:api.can('project.create'),canLegacy:false};
    });
    if(!isCurrent()||at!==version)return;
    modern=!result.legacy;
    projects=assertArray(result.projects);
    canCreate=result.canCreate===true;canLegacy=result.canLegacy===true;
    if(!projects.some(p=>p.project_id===activeId)){activeId=null;detailMode='project';}
    membersResult=null;memberVersion++;
    paint();
    if(detailMode==='members'){
      const project=projects.find(p=>p.project_id===activeId);
      if(project)readMembers(project).catch(e=>showError(e));
    }
    await loadReference(at);
    if(isCurrent()&&at===version)d.status.textContent='';
  }

  async function loadReference(at=version){
    try{
      const reference=await api.progress('projects.candidates');
      if(!isCurrent()||version!==at)return;
      candidates=assertArray(reference.candidates);
      assignable=assertArray(reference.assignable);
      referenceMessage='';
    }catch(error){
      if(!isCurrent()||version!==at)return;
      candidates=[];assignable=[];
      referenceMessage=validScopeError(error)?'此身分可查閱專案。待建案清單需要另外授權。':domainError(error);
    }
    paint();
  }

  function showError(error){
    if(isCurrent())d.status.textContent=domainError(error);
  }

  async function readMembers(project){
    const at=++memberVersion;
    const id=project.project_id;
    try{
      let response;
      if(modern)response=await api.progress('projects.members',{id});
      else{
        if(!Array.isArray(project.members))throw new Error('目前無權查看這個案件的成員名單。');
        if(!assignable.length)await loadReference();
        const sources=[...assignable,...staff];
        response={members:project.members.map(p=>selectedValue(sources,p)),assignable};
      }
      const result={projectId:id,members:assertArray(response.members).filter(p=>p.assigned!==false),
        assignable:assertArray(response.assignable).filter(p=>p.state==='active')};
      if(!isCurrent()||at!==memberVersion||activeId!==id)return null;
      membersResult=result;paintDetails();
      return result;
    }catch(error){
      if(isCurrent()&&at===memberVersion&&activeId===id){membersResult={projectId:id,error:domainError(error)};paintDetails();}
      return null;
    }
  }

  function saved(result,operation,id){
    if(result?.ok===false||(!result?.projectId&&result?.ok!==true))throw new Error('操作結果尚未確認，請先重新讀取。');
    verify();
    if(id)activeId=id;
    if(operation==='create'){mode='catalog';statusFilter.input.value='';}
    detailMode=operation==='members'?'members':'project';
    window.dispatchEvent(new CustomEvent('leaves:projects-changed',{detail:{environment:person.environment,projectId:id||null,operation}}));
    return Promise.allSettled([load(),Promise.resolve().then(onSaved)]).then(([readback])=>{
      if(readback.status==='rejected')showError(readback.reason);
    });
  }

  function editProject(old=null,candidate=null,targetStatus=null){
    if(old?old.removed||!(targetStatus?old.canChangeStatus:old.canEdit):!canCreate)return;
    const editor=newCatalogWindow(old?targetStatus==='closed'?'專案結案':targetStatus==='active'?'啟用專案':'編輯專案':'新增專案');
    const id=old?.project_id||crypto.randomUUID();
    const state=targetStatus||(old&&!old.active?'closed':'active');
    const name=field('專案名稱','text',old?.name||candidate?.name||'',{maxLength:120,required:true,disabled:!!targetStatus});
    const code=field('案號','text',old?.legacy_code||candidate?.code||'',{maxLength:100,required:true,disabled:!!old?.legacy_code});
    const start=field(old?'生效日期':'建案日期','date',localDate(),{min:old?.started_on,max:localDate(),required:true,disabled:!old});
    const changeState=!!targetStatus&&!!old&&old.active!==(state==='active');
    const showDate=modern&&(!old||changeState);
    const help=changeState?el('p',{class:'pc-warning'},state==='closed'?'結案後保留已填報與核定紀錄。生效日以後的新增填報及下一年度承接將停止。請先核對尚待補填的工時與未完成計畫。':'啟用後由生效日恢復案件選取及後續年度承接。'):null;
    const oldCandidates=candidates.filter(p=>p.review==='ready');
    const source=select('從待建案件帶入',[['','自行填寫'],...oldCandidates.map(p=>[p.code,p.code+' · '+p.name])],candidate?.code||'');
    source.input.onchange=()=>{const pending=oldCandidates.find(p=>p.code===source.input.value);if(pending){code.input.value=pending.code;name.input.value=pending.name;}};

    const changeMembers=!old||(!modern&&old.canAssign);
    const picked=new Set(old?.members||[person.employeeId]);
    const allowedMembers=assignable.filter(p=>p.state==='active');
    const roster=changeMembers?memberControls(allowedMembers,picked):null;
    const submit=button(targetStatus?'確認'+(state==='closed'?'結案':'啟用'):'保存專案',()=>busy(submit,editor.status,async()=>{
      verify();
      if(!name.input.value.trim()||!code.input.value.trim())throw new Error('請填寫案名與案號。');
      if(showDate&&(!start.input.value||start.input.value>localDate()||(old?.started_on&&start.input.value<old.started_on)))throw new Error('請選擇開始日期至今天之間的有效日期。');
      const payload={id,name:name.input.value.trim(),legacyCode:code.input.value.trim(),active:state==='active',expectedRevision:old?.revision||0};
      if(showDate)payload.effectiveDate=start.input.value;
      if(changeMembers)payload.members=[...picked];
      if(payload.members&&!payload.members.length&&payload.active)throw new Error('啟用案件至少要指定一位填寫人員。');
      const result=await writeWithReceipt(submit,old?'projects.save':'projects.create',payload);
      editor.close();
      await saved(result,old?(targetStatus||'save'):'create',id);
    }),'li-primary');
    editor.content.append(...(!old&&oldCandidates.length?[source.node]:[]),name.node,code.node,
      ...(showDate?[start.node]:[]),help,...(roster?[el('h3',{},'可填寫的人員'),roster]:[]),submit);
  }

  function memberControls(people,picked){
    if(!people.length)return el('p',{class:'li-note'},'目前沒有可新增指派的在職成員。');
    return el('div',{class:'pc-people-list','aria-label':'可指派的在職成員'},people.map(member=>{
      const toggle=button('',()=>{
        if(picked.has(member.employeeId))picked.delete(member.employeeId);else picked.add(member.employeeId);
        toggle.setAttribute('aria-pressed',String(picked.has(member.employeeId)));
      },'pc-people-row');
      toggle.setAttribute('aria-pressed',String(picked.has(member.employeeId)));
      toggle.append(el('span',{},member.name),el('small',{},member.position||stateLabel(member.state)));
      return toggle;
    }));
  }

  async function openMemberPicker(project){
    if(!project.canAssign||project.removed)return;
    if(!modern){editProject(project);return;}
    const editor=newCatalogWindow('指派成員');
    editor.status.textContent='讀取可指派名冊…';
    try{
      const response=await api.progress('projects.members',{id:project.project_id});
      verify();if(!editor.box.isConnected)return;
      const people=assertArray(response.assignable).filter(p=>p.state==='active');
      const members=assertArray(response.members).filter(p=>p.assigned!==false);
      const picked=new Set(members.map(p=>p.employeeId));
      for(const p of people)if(p.assigned)picked.add(p.employeeId);
      const submit=button('保存成員',()=>busy(submit,editor.status,async()=>{
        verify();
        const result=await writeWithReceipt(submit,'projects.members.save',{id:project.project_id,
          expectedRevision:response.revision??project.revision,members:[...picked]});
        editor.close();await saved(result,'members',project.project_id);
      }),'li-primary');
      editor.content.append(el('p',{},project.legacy_code+' · '+project.name),memberControls(people,picked),
        ...(members.some(x=>x.state!=='active')?[el('p',{class:'li-note'},'歷史指派及原工時可在案件明細查閱。')]:[]),submit);
      editor.status.textContent='';
    }catch(error){editor.status.textContent=domainError(error);}
  }

  async function writeWithReceipt(trigger,action,payload){
    try{
      const result=await api.progress(action,payload,true);
      if(result?.ok===false||(!result?.projectId&&result?.ok!==true))throw Object.assign(new Error('寫入結果尚未確認，請先重新讀取。'),{verificationRequired:true});
      return result;
    }catch(error){
      if(error.verificationRequired||['REVISION_CONFLICT','PLAN_STALE','STALE_PREVIEW','IMPACT_CHANGED'].includes(error.code))trigger.dataset.locked='true';
      throw error;
    }
  }

  function openImpact(project,operation){
    if(operation==='remove'?!project.canRemove:!project.canRestore)return;
    const label=operation==='remove'?'移除':'還原';
    const previewWindow=newCatalogWindow(label+'專案');
    const reason=field(label+'原因','text','',{manualReason:true,maxLength:500});
    const resultBox=el('div');
    const previewButton=button('產生差異',()=>busy(previewButton,previewWindow.status,async()=>{
      verify();resultBox.replaceChildren();
      const response=await api.progress('projects.'+operation+'.preview',{id:project.project_id});
      verify();
      const preview=response?.preview;
      if(!preview?.token||!Number.isInteger(preview.revision)||!Array.isArray(preview.impact))throw new Error('未取得有效的影響預覽。');
      const confirm=button('確認'+label,()=>busy(confirm,previewWindow.status,async()=>{
        verify();const why=reason.input.value.trim();
        if(why.length<3)throw new Error('請填寫至少 3 個字的原因。');
        const result=await writeWithReceipt(confirm,'projects.'+operation,{id:project.project_id,
          expectedRevision:preview.revision,token:preview.token,reason:why});
        statusFilter.input.value=operation==='remove'?'removed':'';
        previewWindow.close();await saved(result,operation,project.project_id);
      }),operation==='remove'?'li-danger':'li-primary');
      const years=assertArray(preview.years).map(y=>Number(y)>=1912?String(Number(y)-1911)+' 年':String(y));
      const months=assertArray(preview.months).map(month=>String(month).slice(0,7));
      resultBox.replaceChildren(
        table(['影響項目','數量','處理方式'],preview.impact.map(x=>[x.label||x.key,x.count??'—',x.action||'—'])),
        ...(years.length?[el('p',{class:'li-note'},'涉及年度 '+years.join('、'))]:[]),
        ...(months.length?[el('details',{},el('summary',{},'逐月查看 '+months.length+' 個月份'),el('p',{},months.join('、')))]:[]),
        el('div',{class:'pc-impact-actions'},confirm));
      previewWindow.status.textContent='核對差異後即可確認。';
    }));
    previewWindow.content.append(el('p',{},project.legacy_code+' · '+project.name),
      el('p',{class:'pc-warning'},operation==='remove'?'案件將退出使用中清單和往後的選案。原有工時與核定紀錄保留供查閱。':'還原會依系統確認的案件狀態重新納入可管理清單。'),
      reason.node,previewButton,resultBox);
  }

  async function openLegacyPreview(){
    if(!canLegacy)return;
    const legacyWindow=newCatalogWindow('114 年案件比對');
    legacyWindow.status.textContent='讀取 114 年度歷史來源及專案名冊…';
    try{
      const response=await api.progress('projects.legacy.preview');
      verify();if(!legacyWindow.box.isConnected)return;
      const preview=response?.preview;
      if(!preview?.sourceHash||!preview?.token||!Array.isArray(preview.rows))throw new Error('未取得可用的 114 年度比對資料。');
      const selected=new Set(),choices=[];
      for(const row of preview.rows){
        const eligible=row.status==='eligible'&&!!row.projectId;
        const toggle=eligible?el('input',{type:'checkbox','aria-label':row.projectName+'列入啟用'}):null;
        if(toggle){choices.push(toggle);toggle.onchange=()=>{if(toggle.checked)selected.add(row.projectId);else selected.delete(row.projectId);};}
        row.controls=toggle;
      }
      const apply=button('確認承接所選案件',()=>busy(apply,legacyWindow.status,async()=>{
        verify();
        if(!selected.size)throw new Error('請選擇要承接的案件。');
        const result=await writeWithReceipt(apply,'projects.legacy.apply',{sourceHash:preview.sourceHash,
          token:preview.token,projectIds:[...selected]});
        if(Number(result.applied)!==selected.size)throw Object.assign(new Error('回執尚未確認全部變更，請重新讀取比對。'),{verificationRequired:true});
        legacyWindow.close();await saved(result,'legacy.apply',null);
      }),'li-primary');
      const loadAll=button('選取所有可承接案件',()=>{for(const toggle of choices){toggle.checked=true;toggle.onchange();}});
      const rows=preview.rows.map(p=>[p.projectCode||'—',p.projectName||'—',
        legacyStatuses[p.status]||p.status||'待核對',p.assignedCount??'—',p.controls||'—']);
      legacyWindow.content.append(el('p',{class:'li-note'},'選擇已對上案號、案名及在職填報人員的案件，確認後才會更新狀態。'),
        table(['114 年案號','歷史案名','核對結果','在職指派','承接'],rows),
        el('div',{class:'pc-impact-actions'},...(choices.length?[loadAll,apply]:[])));
      legacyWindow.status.textContent='';
    }catch(error){legacyWindow.status.textContent=domainError(error);}
  }

  function openOldCode(){
    if(!staff.length)return;
    const editor=newCatalogWindow('對應舊員工編號');
    const personField=select('系統人員',staff.map(p=>[p.employeeId,p.name+' · '+p.employeeId]),staff[0].employeeId);
    const code=field('Excel 舊員工編號','text','',{maxLength:8});
    const ack=el('input',{type:'checkbox'});
    const save=button('確認對應',()=>busy(save,editor.status,async()=>{
      verify();
      if(!ack.checked)throw new Error('請先核對姓名、固定 ID 及舊編號。');
      const p=staff.find(x=>x.employeeId===personField.input.value);
      await api.progress('employee-code.save',{employeeId:p.employeeId,name:p.name,code:code.input.value.trim(),confirm:'LINK'},true);
      editor.close();
    }),'li-primary');
    editor.content.append(personField.node,code.node,el('label',{},ack,' 已依公司名冊核對這兩個編號'),save);
  }

  d.status.textContent='讀取專案清單…';
  try{await load();}catch(error){showError(error);}
  return d;
}

export function openProjectMilestones(api,item,current,writable,onSaved) {
  const d=dialog('專案合約進度');
  d.content.append(el('p',{},item.projectName+' · '+(item.business==='design'?'設計階段':'工程階段')+' · '+item.label));
  const value=field('合約進度（%）','number',current?.percent??'',{min:0,max:100,step:1,disabled:!writable});
  const note=el('textarea',{maxLength:500,disabled:!writable},current?.note||'');
  d.content.append(value.node,el('label',{class:'li-field'},el('span',{},'合約進度備註'),note));
  if(!writable)return;
  const save=button('保存合約進度',()=>busy(save,d.status,async()=>{
    const percent=value.input.value===''?null:Number(value.input.value);
    if(percent!==null&&(!Number.isInteger(percent)||percent<0||percent>100))throw Error('進度請填 0 至 100 的整數。');
    try{await api.progress('milestones.save',{projectId:item.projectId,business:item.business,installment:item.installment,percent,note:note.value.trim(),expectedRevision:current?.revision||0},true);}
    catch(e){if(e.verificationRequired)save.dataset.locked='true';throw e;}
    d.close();
    await onSaved();
  }),'li-primary');
  d.content.append(save);
}

export function openReportNote(api,person,month,target,old,writable,onSaved) {
  const d=dialog('月報備註');
  const note=el('textarea',{maxLength:1000,rows:5,disabled:!writable},old?.note||'');
  d.content.append(el('p',{},target.label),el('label',{class:'li-field'},el('span',{},'補充說明（不計工時）'),note));
  if(!writable)return;
  const save=button('保存備註',()=>busy(save,d.status,async()=>{
    const value=note.value.trim();
    if(!old&&!value)throw Error('請填寫備註。');
    try{
      await api.progress('month.note.save',{employeeId:person.employeeId,month,anchor:target.anchor,label:target.label,
        note:value,expectedRevision:old?.revision||0},true);
    }catch(e){if(e.verificationRequired)save.dataset.locked='true';throw e;}
    d.close();
    await onSaved();
  }),'li-primary');
  d.content.append(save);
}
