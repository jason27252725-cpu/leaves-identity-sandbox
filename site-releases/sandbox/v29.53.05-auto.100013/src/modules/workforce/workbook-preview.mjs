import {el,button,busy,errorText} from '../shared/dom.mjs';
import {readExcel} from './excel-reader.mjs';
import {openSheetView} from './import-source.mjs';

function previewPanel(label){
 const status=el('p',{class:'li-status','aria-live':'polite'}),content=el('div');
 const panel=el('details',{class:'li-card li-workbook-preview'},el('summary',{},label),status,content);
 return {panel,status,content};
}

export function templatePreview(label,filename,makeWorkbook,check){
 const {panel,status,content}=previewPanel(label);
 let workbook;
 const save=button('下載空白 Excel',()=>busy(save,status,async()=>{
  const file=await load();
  check();
  if(!panel.isConnected)return;
  const url=URL.createObjectURL(file),link=el('a',{href:url,download:filename});
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  status.textContent='已下載空白 Excel。';
 }));
 const load=()=>{
  workbook??=makeWorkbook().then(blob=>new File([blob],filename,{type:blob.type})).catch(error=>{
   workbook=null;throw error;
  });
  return workbook;
 };
 panel.insertBefore(el('div',{class:'li-actions'},save),status);
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||content.childElementCount)return;
  const current=()=>{check();return panel.isConnected&&panel.open;};
  status.textContent='正在讀取空白工作表…';
  try{
   const book=await readExcel(await load());
   if(!current()||content.childElementCount)return;
   openSheetView({content},book);
   status.textContent='空白版型 · 可切換工作表或捲動查閱。';
  }catch(error){if(error.code!=='STALE_SESSION'&&panel.isConnected)status.textContent=errorText(error);}
 });
 return panel;
}

export function localWorkbookPreview(filename,check){
 const {panel,status,content}=previewPanel('預覽來源 Excel 原表');
 const input=el('input',{type:'file',accept:'.xlsx'});
 panel.insertBefore(el('p',{class:'li-note'},filename?'選取「'+filename+'」的本機副本。Excel 僅在此瀏覽器預覽。':'選取本機 Excel 檔案。Excel 僅在此瀏覽器預覽。'),status);
 panel.insertBefore(el('label',{class:'li-field'},'選擇原始 Excel',input),status);
 let selection=0,locate=null,target=null;
 panel.locateSource=(sheet,cell)=>{target=[sheet,cell];locate?.(sheet,cell);};
 panel.addEventListener('toggle',()=>{
  if(panel.open)return;
  selection++;locate=null;input.value='';status.textContent='';content.replaceChildren();
 });
 input.addEventListener('change',async()=>{
  const file=input.files?.[0],request=++selection;
  locate=null;content.replaceChildren();status.textContent=file?'正在讀取工作表…':'';
  if(!file)return;
  try{
   const book=await readExcel(file);
   check();
   if(!panel.isConnected||!panel.open||request!==selection)return;
   locate=openSheetView({content},book);
   if(target)locate(...target);
   status.textContent='本機檔案 · '+file.name;
  }catch(error){if(error.code!=='STALE_SESSION'&&panel.isConnected&&request===selection)status.textContent=errorText(error);}
 });
 return panel;
}
