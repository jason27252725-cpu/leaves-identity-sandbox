import {monthFingerprint} from './self-monthly.mjs';
import {el,button,dialog,busy,errorText} from '../shared/dom.mjs';
import {companyWorkbook} from '../workforce/company-form.mjs';
import {mountCompanyPreview} from '../workforce/company-preview.mjs';
export async function readReportAction(api,action,valid){
 const scoped=typeof action.authorize==='function';
if(scoped)await action.authorize();const catalog=await api.progress('report.projects',{scope:'employee',employeeId:action.employeeId});valid();const r=await api.progress('monthly.data',{employeeId:action.employeeId,month:action.month});valid();const {staff}=await api.progress('work.staff',{employeeId:action.employeeId});valid();const person=staff.find(p=>p.employeeId===action.employeeId);if(!person)throw Error('FORBIDDEN');
  if(scoped){
   if(await monthFingerprint(r)!==action.revision)throw Error('月資料已更新，請重新查詢');
   if(action.project&&!catalog.projects?.some(p=>p.project_id===action.project))throw Error('FORBIDDEN');
   await action.authorize();valid();
  }
  if(action.project){const projects=r.reportProjects||[];const found=projects.filter(p=>p.project_id===action.project||p.legacy_code===action.project||p.name===action.project);const matches=scoped?projects.filter(p=>p.project_id===action.project):found.length?found:projects.filter(p=>p.name.includes(action.project));if(matches.length!==1)throw Error('請在進度與工時確認唯一的專案名稱。');const id=matches[0].project_id;r.reportProjects=matches;
   r.reportNotes=(r.reportNotes||[]).filter(n=>{try{return JSON.parse(n.anchor)[2]===id;}catch{return false;}});
   r.projectMilestones=Object.fromEntries(Object.entries(r.projectMilestones||{}).filter(([key])=>key.split(':')[0]===id));
   r.entries=r.entries.filter(e=>e.project_id===matches[0].project_id);r.plans=(r.plans||[]).filter(e=>e.project_id===matches[0].project_id);}
  return{r,person};
 }

export async function openReportAction(api,action){
 const at=api.epoch();if(action.kind!=='monthly-export'||!/^20\d\d-\d\d-01$/.test(action.month)||typeof action.employeeId!=='string')throw Error('月報條件無效');
 const scoped=typeof action.authorize==='function';
 if(scoped)await action.authorize();
 const d=dialog('月報預覽與匯出',{modal:false,width:1100,height:730});d.content.classList.add('li-shell');
 const valid=()=>{if(scoped)action.check();if(at!==api.epoch()||!d.box.open)throw Error('STALE_SESSION');};
 const read=()=>readReportAction(api,action,valid);
 try{const {r,person}=await read(),paper=el('section');d.content.append(el('p',{class:'li-note'},action.project?'本次僅列所選專案，班表與請假仍為該人整月資料。':'匯出前重新核對伺服器版本。'),button('匯出 Excel',event=>busy(event.currentTarget,d.status,async()=>{const fresh=await read();const blob=await companyWorkbook(fresh.r,fresh.r.profile.style,fresh.r.reportProjects||[],fresh.person);if(scoped)await action.authorize();valid();const a=el('a',{href:URL.createObjectURL(blob),download:'拾葉-'+fresh.person.name+'-'+action.month.slice(0,7)+'-月報.xlsx'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);d.status.textContent='已核對並匯出。';}),'li-primary'),paper);await mountCompanyPreview(paper,r,r.profile.style,r.reportProjects||[],person,{state:{},writable:false,onEntry:entry=>{const detail=dialog('每日工作來源');detail.content.append(el('p',{},entry.work_date+' · '+entry.description),el('p',{},'已填實際 '+(entry.actual_minutes==null?'待補':entry.actual_minutes/60+' 小時')));}});valid();}
 catch(e){d.status.textContent=errorText(e);}
}
