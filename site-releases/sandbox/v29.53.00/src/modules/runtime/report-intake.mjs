import {el,button,errorText} from '../shared/dom.mjs';
import {readExcel} from '../workforce/excel-reader.mjs';
import {reportChoices} from '../workforce/import-source.mjs';
import {openReportImport} from '../workforce/report-import.mjs';
import {createTaskReply} from './task-reply.mjs';

export function installReportIntake(dock,drawer,api){
 if(!drawer||!dock||document.getElementById('liChatExcel'))return;
 const input=el('input',{type:'file',accept:'.xlsx',hidden:true});
 const pick=button('Excel',()=>input.click(),'text-neutral-400 hover:text-white p-2 text-sm rounded-xl');
 pick.id='liChatExcel';pick.title='選擇月報或結算表';dock.querySelector('#micBtn')?.before(input,pick);
 const overlay=el('div',{class:'li-import-drop',hidden:true,'aria-hidden':'true'},'放開以預覽專案月報表');drawer.append(overlay);
 let intake=0;
 async function open(file,fromDrop){
  const ticket=++intake,person=api.person()?.employeeId,epoch=api.epoch();
  if(!person){alert('請先登入');return;}
  const current=()=>ticket===intake&&api.person()?.employeeId===person&&api.epoch()===epoch;
  try{
   const book=await readExcel(file);if(!current())return;
   const choices=reportChoices(book);
   if(fromDrop&&!choices.length){
    const quote=document.getElementById('leavesQuotationFileInput');
    if(quote?.onchange){const transfer=new DataTransfer();transfer.items.add(file);quote.files=transfer.files;quote.dispatchEvent(new Event('change',{bubbles:true}));return;}
   }
   await openReportImport(api,file,undefined,{book,choices,createReply:()=>createTaskReply(document.getElementById('chatContainer'))});
  }catch(error){if(current())alert(errorText(error));}
 }
 input.onchange=()=>{const file=input.files[0];input.value='';if(file)open(file,false);};
 const onDrawer=e=>drawer.contains(e.target);
 const xlsx=/\.xlsx$/i,mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 const over=e=>{
  if(!onDrawer(e))return;
  const transfer=e.dataTransfer,files=Array.from(transfer?.files||[]),items=Array.from(transfer?.items||[]);
  const likelyExcel=files.length?files.some(f=>xlsx.test(f.name)):items.some(i=>i.kind==='file'&&['',mime,'application/octet-stream','application/vnd.ms-excel'].includes(i.type));
  if(!likelyExcel)return;
  e.preventDefault();e.stopPropagation();transfer.dropEffect='copy';overlay.hidden=false;
 };
 // An ancestor capture listener decides XLSX ownership before either module's drawer listeners.
 const parent=drawer.parentElement;
 parent.addEventListener('dragenter',over,true);parent.addEventListener('dragover',over,true);
 parent.addEventListener('dragleave',e=>{if(onDrawer(e)&&!drawer.contains(e.relatedTarget))overlay.hidden=true;},true);
 window.addEventListener('dragend',()=>overlay.hidden=true);
 parent.addEventListener('drop',e=>{
  overlay.hidden=true;if(!onDrawer(e))return;
  const files=Array.from(e.dataTransfer?.files||[]);if(!files.some(f=>xlsx.test(f.name)))return;
  e.preventDefault();e.stopPropagation();drawer.classList.remove('quotation-file-dragover');
  if(files.length!==1){alert('每次請拖入一份 Excel 報表。');return;}open(files[0],true);
 },true);
}
