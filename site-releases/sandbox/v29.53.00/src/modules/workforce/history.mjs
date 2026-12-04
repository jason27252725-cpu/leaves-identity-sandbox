import {el,button,select,table,busy,hours,errorText,dialog,field} from '../shared/dom.mjs';
import {historySheets,historyCSV} from './history-model.mjs';
import {workbook} from './xlsx.mjs';
import {column,columnIndex} from './excel-reader.mjs';
import {mountReportQuestion} from './report-ai.mjs';
import {localWorkbookPreview} from './workbook-preview.mjs';

const kindLabel={annual:'年度來源',project:'跨年個案','person-monthly':'個人月度彙總','monthly-detail':'每週實際明細'};
const valueLabel=minutes=>minutes==null?'空白':hours(minutes)+' h';
const signedLabel=minutes=>(minutes>0?'+':'')+valueLabel(minutes);
const coord=row=>row.sheet+'!'+row.cell;
const correctionErrors={
 BAD_HISTORY_MINUTES:'請填入有效的非負工時。',
 BAD_HISTORY_REASON:'請輸入 3 至 500 字的更正原因。',
 HISTORY_UNCHANGED:'更正值與目前的有效值相同。',
 HISTORY_CELL_NOT_FOUND:'目前查不到來源儲存格，請重新讀取。',
};

function download(name,blob){
 const url=URL.createObjectURL(blob),a=el('a',{href:url,download:name});
 document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function checkedPage(page,query,offset){
 if(page.source?.sourceHash!==query.sourceHash||page.offset!==offset||!Array.isArray(page.rows)||
    query.viewVersion&&(page.viewVersion!==query.viewVersion||page.datasetRevision!==query.datasetRevision)){
  throw Error('歷史明細來源或版本已變更，請重新查詢。');
 }
 return page;
}

function sourceGrid(rows,sheetName,selected,onPick){
 const positions=new Map(),rowNumbers=new Set(),columnNumbers=new Set();
 for(const row of rows){
  if(row.sheet!==sheetName||!/^([A-Z]{1,3})([1-9]\d{0,6})$/.test(row.cell))continue;
  const rowNumber=Number(row.cell.match(/\d+$/)[0]),col=columnIndex(row.cell);
  positions.set(row.cell,row);
  rowNumbers.add(rowNumber);
  columnNumbers.add(col);
 }
 const rowKeys=[...rowNumbers].sort((a,b)=>a-b),columns=[...columnNumbers].sort((a,b)=>a-b);
 const root=el('div',{class:'li-history-grid-content'});
 const pageLabel=el('span',{'aria-live':'polite'}),viewport=el('div',{class:'li-history-grid-scroll',tabIndex:0,'aria-label':'歷史來源儲存格'});
 root.append(viewport);
 let position=0,horizontal=0;
 const selectedRow=selected?.sheet===sheetName?Number(selected.cell.match(/\d+$/)?.[0]):null;
 if(selectedRow!==null&&rowKeys.includes(selectedRow))position=Math.floor(rowKeys.indexOf(selectedRow)/75)*75;
 if(selectedRow!==null&&columns.includes(columnIndex(selected.cell)))horizontal=Math.floor(columns.indexOf(columnIndex(selected.cell))/48)*48;
 function paint(){
  const visible=rowKeys.slice(position,position+75);
  const visibleColumns=columns.slice(horizontal,horizontal+48);
  const listing=el('table',{class:'li-history-grid','aria-label':sheetName},
   el('thead',{},el('tr',{},el('th',{scope:'col'},'列'),visibleColumns.map(c=>el('th',{scope:'col'},column(c))))),
   el('tbody',{},visible.map(r=>el('tr',{},el('th',{scope:'row'},r),visibleColumns.map(c=>{
    const reference=column(c)+r,cell=positions.get(reference);
    const selectedHere=cell&&selected&&coord(cell)===coord(selected);
    return el('td',{'data-ref':reference},cell?el('button',{
     type:'button',class:'li-history-cell','data-history-cell':coord(cell),
     'aria-label':coord(cell)+' '+valueLabel(cell.minutes),'aria-pressed':String(Boolean(selectedHere)),
     title:cell.project_name+' · '+cell.employee_name+' · '+reference,
     onclick:event=>onPick(cell,event.currentTarget),
    },cell.minutes===null?null:hours(cell.minutes)):null);
   })))));
  viewport.replaceChildren(listing);
  pageLabel.textContent=visible.length?'來源列 '+visible[0]+'–'+visible.at(-1)+
   ' · '+column(visibleColumns[0])+'–'+column(visibleColumns.at(-1))+' 欄':'沒有來源格';
  previous.disabled=position===0;next.disabled=position+75>=rowKeys.length;
  left.disabled=horizontal===0;right.disabled=horizontal+48>=columns.length;
 }
 const previous=button('上段來源列',()=>{position=Math.max(0,position-75);paint();});
 const next=button('下段來源列',()=>{position+=75;paint();});
 const left=button('上段來源欄',()=>{horizontal=Math.max(0,horizontal-48);paint();});
 const right=button('下段來源欄',()=>{horizontal+=48;paint();});
 if(rowKeys.length>75||columns.length>48)root.append(el('div',{class:'li-history-subtoolbar'},
  ...(rowKeys.length>75?[previous,next]:[]),...(columns.length>48?[left,right]:[]),pageLabel));
 paint();
 return {root,viewport};
}

function detailRows(items){
 return el('dl',{class:'li-history-properties'},items.map(([label,value])=>el('div',{},el('dt',{},label),el('dd',{},value))));
}

export async function mountHistory(root,api,parentCheck){
 const status=el('p',{class:'li-status li-history-status','aria-live':'polite'});
 const output=el('div',{class:'li-history-output'});
 const host=el('section',{class:'li-history-workspace'},
  el('link',{rel:'stylesheet',href:new URL('./history.css',import.meta.url).href}));
 root.append(host);
 let sequence=0,pageSequence=0,active=null,selected=null,collapsed=false,expanded=false,fullscreen=false,zoom=100,selectedTab='cells';
 const check=at=>{
  parentCheck();
  if(!host.isConnected||at!==sequence)throw Object.assign(Error('畫面已切換'),{code:'STALE_SESSION'});
 };
 const history=(action,payload={})=>api.read('history',{...payload,action});
 const catalog=await history('catalog');check(0);
 const canCorrect=catalog.canCorrect===true&&catalog.correctionsEnabled===true&&typeof api.write==='function';
 const source=select('來源資料集',catalog.sources.map(s=>[s.sourceHash,(kindLabel[s.kind]||'歷史來源')+' · '+s.filename]));
 const project=select('專案',[['','全部專案']]),person=select('歷史人員',[['','全部歷史人員']]);
 const version=select('版本',[['original','原始來源'],...(catalog.correctionsEnabled?[['corrected','最新更正版']]:[])]);
 const query=()=>({
  sourceHash:source.input.value,
  ...(catalog.correctionsEnabled?{viewVersion:version.input.value}:{}),
  ...(project.input.value?{projectKey:project.input.value}:{}),
  ...(person.input.value?Object.fromEntries(['employeeCode','employeeName'].map((k,i)=>[k,JSON.parse(person.input.value)[i]])):{}),
 });
 const show=button('查詢歷史工時',()=>busy(show,status,()=>load(false)),'li-primary');
 const excel=button('下載 Excel',()=>busy(excel,status,()=>exportReport('xlsx')));
 const csv=button('下載 CSV',()=>busy(csv,status,()=>exportReport('csv')));
 const local=button('開啟來源檔',()=>showOriginal());
 const zoomDisplay=el('output',{'aria-live':'polite'},'100%');
 const layout=el('div',{class:'li-history-layout'}),sheet=el('div',{class:'li-history-sheet'});
 const panel=el('aside',{class:'li-history-aside','aria-label':'來源與更正'});
 const sheetPane=el('div',{class:'li-history-sheet-pane'});
 const formula=el('div',{class:'li-history-formula'});
 const nav=el('nav',{class:'li-history-nav','aria-label':'歷史來源檢視'});
 const bubble=el('div',{class:'li-history-bubble',hidden:true});
 const paneContent=el('div',{class:'li-history-content'});
 const sourceVersion=el('span',{class:'li-history-caption'});
 const collapse=button('收合明細',()=>{
  collapsed=!collapsed;bubble.hidden=true;updateLayout();
 });
 const full=button('展開工作表',()=>{
  expanded=!expanded;bubble.hidden=true;updateLayout();
 });
 const screen=button('全螢幕',()=>{
  fullscreen=!fullscreen;bubble.hidden=true;updateLayout();
 });
 host.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&fullscreen){event.preventDefault();event.stopPropagation();screen.click();}
 });
 const ask=button('詢問原始來源',()=>selectTab('ai'));
 let localView=null;
 const navButtons=new Map();
 const menus=[
  ['cells','來源資料格'],['records','來源格清單'],...(catalog.correctionsEnabled?[['log','更正紀錄']]:[]),['summary','來源摘要'],
 ];
 for(const [id,label] of menus){
  const item=button(label,()=>selectTab(id));
  navButtons.set(id,item);nav.append(item);
 }
 sheet.append(formula,sheetPane,nav);
 sheetPane.append(paneContent,bubble);
 layout.append(sheet,panel);
 output.append(layout);
 host.append(
  el('header',{class:'li-history-header'},el('div',{},el('h2',{},'歷史來源報表'),sourceVersion),
   el('div',{class:'li-history-actions'},excel,csv)),
  el('div',{class:'li-history-toolbar'},source.node,project.node,person.node,version.node,show,local,
   ...(api.can('ai.use')?[ask]:[]),el('div',{class:'li-history-view-tools'},button('−',()=>setZoom(zoom-10)),zoomDisplay,
    button('＋',()=>setZoom(zoom+10)),button('貼合',fitSheet),full,screen,collapse)),
  output,status);
 if(!catalog.correctionsEnabled)version.node.hidden=true;

 function setZoom(value){
  zoom=Math.max(60,Math.min(160,value));
  zoomDisplay.textContent=zoom+'%';
  paneContent.style.setProperty('--li-history-zoom',String(zoom/100));
 }
 function fitSheet(){
  const grid=paneContent.querySelector('.li-history-grid-scroll,.li-import-grid');
  const table=grid?.querySelector('table');
  if(!table||!grid.clientWidth)return setZoom(100);
  const currentWidth=table.getBoundingClientRect().width;
  if(currentWidth<=grid.clientWidth&&zoom===100)return;
  setZoom(Math.min(100,Math.floor(grid.clientWidth*zoom/currentWidth)));
 }
 function updateLayout(){
  const fullWidth=collapsed||expanded;
  layout.classList.toggle('li-history-collapsed',fullWidth);
  layout.classList.toggle('li-history-expanded',expanded);
  panel.hidden=fullWidth;
  collapse.textContent=collapsed?'顯示明細':'收合明細';
  collapse.setAttribute('aria-expanded',String(!fullWidth));
  full.textContent=expanded?'還原工作表':'展開工作表';
  full.setAttribute('aria-pressed',String(expanded));
  host.classList.toggle('li-history-fullscreen',fullscreen);
  screen.textContent=fullscreen?'離開全螢幕':'全螢幕';
  screen.setAttribute('aria-pressed',String(fullscreen));
 }
 function showOriginal(){
  selectTab('original');
  if(localView){
   localView.open=true;
   if(selected)localView.locateSource?.(selected.sheet,selected.cell);
  }
 }
 function renderSelection(){
  for(const cell of paneContent.querySelectorAll('[data-history-cell][aria-pressed="true"]'))cell.setAttribute('aria-pressed','false');
  if(selected){
   for(const cell of paneContent.querySelectorAll('[data-history-cell]'))
    if(cell.dataset.historyCell===coord(selected))cell.setAttribute('aria-pressed','true');
  }
  formula.replaceChildren(el('strong',{},selected?selected.cell:'—'),el('span',{class:'li-history-fx'},'fx'),
   el('span',{},selected?valueLabel(selected.minutes):''),el('span',{class:'li-history-coordinate'},selected?coord(selected):active?.r.source.sheet||''));
  if(!selected){
   panel.replaceChildren(el('h3',{},'來源與更正'),el('p',{class:'li-note'},'選取一個有匯入紀錄的來源格。'),
    button('預覽來源 Excel 原表',showOriginal));
   return;
  }
  const row=selected;
  const original=Object.hasOwn(row,'originalMinutes')?row.originalMinutes:row.minutes;
  panel.replaceChildren(el('h3',{},'來源與更正'),el('p',{class:'li-history-caption'},coord(row)),
   detailRows([
    ['來源檔案',active.r.source.filename],['來源儲存格',coord(row)],['專案',row.project_name],
    ['歷史人員',row.employee_name],['來源期間',row.period],['原始工時',valueLabel(original)],
    ...(row.correctionRevision?[
      ['本版工時',valueLabel(row.minutes)],['相對原值差額',signedLabel((row.minutes??0)-(original??0))],
      ['更正版本','r'+row.correctionRevision],
    ]:[]),
    ...(row.details?.sourceFormula?[['原公式',row.details.sourceFormula]]:[]),
   ]),
   el('div',{class:'li-history-actions'},
    button('定位原表',showOriginal),
    ...(canCorrect?[button('填寫更正',()=>editCorrection(row),'li-primary')]:[])));
 }
 function positionBubble(anchor){
  const area=sheetPane.getBoundingClientRect(),cell=anchor.getBoundingClientRect();
  bubble.style.left=Math.max(8,Math.min(cell.left-area.left,area.width-bubble.offsetWidth-8))+'px';
  bubble.style.top=Math.max(4,Math.min(cell.bottom-area.top+8,area.height-bubble.offsetHeight-8))+'px';
 }
 function pick(row,anchor){
  selected=row;renderSelection();
  if(!collapsed&&!expanded){bubble.hidden=true;return;}
  bubble.replaceChildren(el('strong',{},coord(row)),el('span',{},valueLabel(row.minutes)),
   button('開啟原表',showOriginal),...(canCorrect?[button('填寫更正',()=>editCorrection(row),'li-primary')]:[]),
   button('關閉',()=>{bubble.hidden=true;anchor?.focus();}));
  bubble.hidden=false;
  if(anchor)positionBubble(anchor);
 }
 function selectTab(name){
  selectedTab=name;
  bubble.hidden=true;
  if(!active)return;
  paneContent.replaceChildren();
  for(const [id,item] of navButtons)item.setAttribute('aria-pressed',String(id===name));
  if(name==='original'){
   const {at}=active;
   localView??=localWorkbookPreview(active.r.source.filename,()=>check(at));
   paneContent.append(localView);
  }else if(name==='ai'){
   const originalQuery={...active.q};delete originalQuery.viewVersion;delete originalQuery.datasetRevision;
   paneContent.append(el('p',{class:'li-note'},'詢問 AI · 來源口徑為原始版本。'));
   mountReportQuestion(paneContent,api,{kind:'history',...originalQuery},()=>check(active.at));
  }else if(name==='summary'){
   renderSummary(active.r);
  }else if(name==='log'){
   renderLog();
  }else{
   renderSourcePage(name==='records');
  }
  renderSelection();
 }
 function renderSummary(r){
  paneContent.append(
   el('h3',{},r.source.filename),
   el('p',{class:'li-note'},r.notice),
   table(['專案代碼','專案','來源小時','空白格'],r.projects.map(p=>[p.projectCode,p.projectName,hours(p.minutes),p.blankCells])),
   el('h3',{},'歷史人員貢獻'),
   table(['來源代碼','姓名','來源小時','空白格'],r.people.map(p=>[p.employeeCode,p.employeeName,hours(p.minutes),p.blankCells])));
  if(r.differences.length)paneContent.append(el('h3',{},'原始來源差異'),table(
   ['個案','年度表小時','個案表小時','個案減年度','狀態'],
   r.differences.map(d=>[d.evidence.project,hours(d.evidence.annualMinutes),hours(d.evidence.projectMinutes),
    hours(d.evidence.differenceMinutes),'待核對'])));
 }
 function renderLog(){
  const context=active,row=selected;
  const container=el('div',{class:'li-history-log'});
  paneContent.append(container);
  if(!row){container.append(el('p',{class:'li-note'},'先選取要查閱的來源格。'));return;}
  container.append(el('p',{class:'li-note'},'讀取 '+coord(row)+' 的更正歷程…'));
  history('correction.log',{sourceHash:context.q.sourceHash,sheet:row.sheet,cell:row.cell}).then(({rows})=>{
   check(context.at);
   if(!container.isConnected)return;
   container.replaceChildren(el('h3',{},coord(row)+' · 更正紀錄'),rows.length?
    table(['版本','更正前','更正後','原因','操作人員 ID','時間'],rows.map(entry=>[
     'r'+entry.revision,valueLabel(entry.previousMinutes),valueLabel(entry.minutes),entry.reason,entry.actorId,
     new Date(entry.recordedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}),
    ])):el('p',{class:'li-note'},'此來源格目前沒有更正紀錄。'));
  }).catch(error=>{if(container.isConnected&&error.code!=='STALE_SESSION')container.textContent=errorText(error);});
 }
 function renderSourcePage(records){
  const {page}=active;
  if(!page.rows.length){paneContent.append(el('p',{class:'li-note'},'目前範圍沒有來源儲存格。'));return;}
  const sheets=[...new Set(page.rows.map(row=>row.sheet))];
  const sheetSelector=select('工作表',sheets.map(name=>[name,name]),active.sheetName);
  if(!sheets.includes(sheetSelector.input.value))sheetSelector.input.value=sheets[0];
  active.sheetName=sheetSelector.input.value;
  sheetSelector.input.onchange=()=>{
   active.sheetName=sheetSelector.input.value;
   selected=page.rows.find(row=>row.sheet===active.sheetName)||null;
   selectTab(selectedTab);
  };
  const previous=button('上一頁',()=>busy(previous,status,()=>showPage(page.offset-500)));
  const next=button('下一頁',()=>busy(next,status,()=>showPage(page.nextOffset)));
  previous.disabled=page.offset===0;next.disabled=page.nextOffset==null;
  paneContent.append(el('div',{class:'li-history-subtoolbar'},sheetSelector.node,previous,next,
   el('span',{class:'li-note'},(page.offset+1)+'–'+(page.offset+page.rows.length)+' / '+page.totalRows+' 格')));
  if(records){
   paneContent.append(table(['工作表／儲存格','人員','專案／工作','期間／週','來源小時'],page.rows.map(row=>[
    el('button',{type:'button','data-history-cell':coord(row),'aria-pressed':'false',onclick:event=>pick(row,event.currentTarget)},coord(row)),
    row.employee_name,row.project_name+' / '+(row.details?.workType||''),row.period+' '+(row.details?.sourceWeek||''),
    valueLabel(row.minutes),
   ])));
  }else{
   paneContent.append(sourceGrid(page.rows,active.sheetName,selected,pick).root);
  }
 }

 async function showPage(offset){
  const context=active,paging=++pageSequence;
  const page=checkedPage(await history('rows',{...context.q,offset}),context.q,offset);
  check(context.at);
  if(paging!==pageSequence)return;
  context.page=page;
  selected=page.rows.find(row=>row.sheet===context.sheetName)||page.rows[0]||null;
  selectTab(selectedTab);
  status.textContent='已讀取來源儲存格。';
 }
 async function load(reset,keep=selected&&{...selected,pageOffset:active?.page.offset}){
  const prior=active?.q;
  const at=++sequence;
  active=null;localView=null;selected=null;bubble.hidden=true;
  paneContent.replaceChildren();renderSelection();
  excel.disabled=csv.disabled=true;
  status.textContent='讀取歷史來源…';
  if(reset){project.input.value='';person.input.value='';}
  const q=query(),r=await history('report',q);check(at);
  if(q.viewVersion){
   if(r.viewVersion!==q.viewVersion)throw Error('歷史資料版本不符。');
   if(q.viewVersion==='corrected'){
    if(!Number.isSafeInteger(r.datasetRevision)||r.datasetRevision<0)throw Error('歷史更正版未提供有效版本。');
    q.datasetRevision=r.datasetRevision;
   }else q.datasetRevision=null;
  }
  if(reset){
   project.input.replaceChildren(el('option',{value:''},'全部專案'),
    ...r.projects.map(p=>el('option',{value:p.projectKey},(p.projectCode?p.projectCode+' · ':'')+p.projectName)));
   person.input.replaceChildren(el('option',{value:''},'全部歷史人員'),
    ...r.people.map(p=>el('option',{value:JSON.stringify([p.employeeCode,p.employeeName])},p.employeeName+' ['+p.employeeCode+']')));
  }
  const label=r.viewVersion==='corrected'?'更正版 r'+r.datasetRevision:'原始來源';
  sourceVersion.textContent=r.source.period+' · '+r.source.filename+' · '+label+' · '+valueLabel(r.summary.minutes)+
   ' · '+r.summary.numericCells+' 個數值格、'+r.summary.blankCells+' 個空白格';
  const sameFilter=prior&&['sourceHash','projectKey','employeeCode','employeeName'].every(k=>prior[k]===q[k]);
  const requestedOffset=sameFilter&&keep?.source_hash===q.sourceHash&&Number.isInteger(keep.pageOffset)?keep.pageOffset:0;
  const offset=requestedOffset<(r.summary.cells||0)?requestedOffset:0;
  const page=r.summary.cells===0||r.summary.numericCells===0&&r.summary.blankCells===0?
   {rows:[],offset:0,totalRows:0,nextOffset:null}:
   checkedPage(await history('rows',{...q,offset}),q,offset);
  check(at);
  selected=(keep&&page.rows.find(row=>coord(row)===coord(keep)))||page.rows[0]||null;
  active={at,q,r,page,sheetName:selected?.sheet||r.source.sheet};
  if(selectedTab==='log'&&!catalog.correctionsEnabled)selectedTab='cells';
  excel.disabled=csv.disabled=false;
  selectTab(selectedTab);
  status.textContent='已同步 · '+label;
 }

 async function exportReport(format){
  const context=active;
  if(!context)throw Error('請先查詢歷史來源。');
  const {at,q,r}=context,rows=[];
  let offset=0;
  do{
   const page=checkedPage(await history('rows',{...q,offset}),q,offset);
   check(at);
   rows.push(...page.rows);
   if(rows.length>100000||page.nextOffset!==null&&(!Number.isInteger(page.nextOffset)||page.nextOffset<=offset))
    throw Error('歷史明細分頁錯誤。');
   offset=page.nextOffset;status.textContent='正在核對匯出明細 '+rows.length+' / '+page.totalRows;
  }while(offset!==null);
  check(at);
  const blob=format==='xlsx'?workbook(historySheets(r,rows)):
   new Blob([historyCSV(r,rows)],{type:'text/csv;charset=utf-8'});
  const versionSuffix=r.viewVersion==='corrected'?'-更正版-r'+r.datasetRevision:'';
  download('LEAVES-歷史來源報表'+versionSuffix+'.'+format,blob);
  status.textContent='完整來源明細已核對並匯出。';
 }

 function editCorrection(row){
  if(!canCorrect||!active)return;
  const context=active;
  const d=dialog('更正來源格 · '+coord(row),{width:590,height:490});
  const valid=()=>{check(context.at);if(!d.box.open)throw Object.assign(Error('已關閉'),{code:'STALE_SESSION'});};
  const value=field('更正後工時（小時）','text',row.minutes===null?'':String(Number((row.minutes/60).toFixed(8))),{inputMode:'decimal'});
  const blank=el('input',{type:'checkbox',checked:row.minutes===null});
  const reason=field('更正原因','text','',{required:true,maxLength:500,manualReason:true});
  value.input.disabled=blank.checked;
  const previewResult=el('div');
  const identity={sourceHash:context.q.sourceHash,sheet:row.sheet,cell:row.cell};
  let prepared=null;
  const invalidate=()=>{prepared=null;previewResult.replaceChildren();};
  blank.onchange=()=>{value.input.disabled=blank.checked;invalidate();};
  value.input.oninput=reason.input.oninput=invalidate;
  d.content.append(el('p',{class:'li-note'},'更正將建立新版本，保留原始儲存格和歷程。'),
   value.node,el('label',{class:'li-actions'},blank,'設為空白'),reason.node,previewResult);
  const run=button('預覽差額',()=>busy(run,d.status,async()=>{
   valid();
   const text=value.input.value.trim();
   const mins=Number(text)*60;
   const minutes=blank.checked?null:Math.round(mins);
   if(!blank.checked&&(!/^\d+(\.\d+)?$/.test(text)||!Number.isSafeInteger(minutes)||minutes<0||
     Math.abs(mins-minutes)>0.0001))throw Error('請填入以分鐘為單位的工時，例如 1.25 小時。');
   const note=reason.input.value.trim();
   if(note.length<3)throw Error(correctionErrors.BAD_HISTORY_REASON);
   const request={...identity,minutes,reason:note,mutationId:crypto.randomUUID()};
   previewResult.replaceChildren();
   const editToken=JSON.stringify([value.input.value,blank.checked,reason.input.value]);
   const {preview}=await history('correction.preview',request).catch(error=>{
    if(correctionErrors[error.code])throw Error(correctionErrors[error.code]);throw error;
   });
   valid();
   if(editToken!==JSON.stringify([value.input.value,blank.checked,reason.input.value]))return;
   if(preview.sourceHash!==identity.sourceHash||preview.sheet!==identity.sheet||preview.cell!==identity.cell||
      preview.minutes!==minutes||preview.reason!==note||!Number.isSafeInteger(preview.expectedRevision)||
      !/^[a-f0-9]{64}$/.test(preview.token))throw Error('差額預覽與選取資料不符。');
   prepared={...request,expectedRevision:preview.expectedRevision,token:preview.token};
   const save=button('確認更正',()=>busy(save,d.status,async()=>{
    valid();if(!prepared)throw Error('請重新產生預覽。');
    const payload=prepared;
    value.input.disabled=blank.disabled=reason.input.disabled=run.disabled=true;
    try{
     const receipt=await api.write('history',{...payload,action:'correction.save',confirm:'CONFIRM_HISTORY_CORRECTION'});
     valid();
     if(!Number.isSafeInteger(receipt.revision)||receipt.revision<1)throw Error('更正回執未確認，請重新讀取。');
     const sourcePeriod=String(row.period||context.r.source.period||'');
     const periodYear=sourcePeriod.match(/^(\d{3,4})(?!\d)/)?.[1];
     const year=periodYear?Number(periodYear)+(periodYear.length===3?1911:0):null;
     window.dispatchEvent(new CustomEvent('leaves:history-corrected',{detail:{
      environment:api.person()?.environment,year,sourceHash:identity.sourceHash,revision:receipt.revision,
     }}));
     d.close();version.input.value='corrected';selectedTab='cells';
     await load(false,{...row,pageOffset:context.page.offset}).catch(error=>{
      if(error.code!=='STALE_SESSION')status.textContent='更正已存為 r'+receipt.revision+'，重新讀取失敗。'+errorText(error);
     });
    }catch(error){
     if(error.verificationRequired||error.code==='REVISION_CONFLICT'){
      save.dataset.locked='true';invalidate();
     }
     throw error;
    }finally{
     if(d.box.open){blank.disabled=reason.input.disabled=run.disabled=false;value.input.disabled=blank.checked;}
    }
   }),'li-primary');
   previewResult.replaceChildren(detailRows([
    ['來源儲存格',coord(row)],['原始值',valueLabel(preview.originalMinutes)],['目前值',valueLabel(preview.previousMinutes)],
    ['更正後',valueLabel(preview.minutes)],['本次差額',signedLabel(preview.deltaMinutes)],['更正原因',preview.reason],
   ]),save);
   d.status.textContent='已產生差額，請核對後確認。';
  }));
  d.content.insertBefore(run,previewResult);
 }

 function changed(reset){
  load(reset).catch(error=>{if(error.code!=='STALE_SESSION')status.textContent=errorText(error);});
 }
 source.input.addEventListener('change',()=>{selectedTab='cells';changed(true);});
 version.input.addEventListener('change',()=>changed(false));
 if(!catalog.sources.length){
  for(const control of [show,excel,csv,source.input,project.input,person.input,version.input])control.disabled=true;
  local.onclick=()=>{paneContent.replaceChildren(localView);localView.open=true;};
  localView=localWorkbookPreview('',parentCheck);
  paneContent.append(localView);
  status.textContent='目前沒有可查閱的歷史來源。';
  return;
 }
 await load(true);
}
