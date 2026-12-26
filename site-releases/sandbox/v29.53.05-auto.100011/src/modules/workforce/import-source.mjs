import {el,button,select} from '../shared/dom.mjs';
import {column,columnIndex,parseSheet} from './excel-reader.mjs';

export function reportChoices(book){
 const detail=book.sheets.filter(s=>s.name==='工時明細'&&s.get('A1')==='固定 ID');
 let choices=[];
 for(const sheet of detail.length?detail:book.sheets){
  let data;
  try{data=parseSheet(sheet);}catch(error){data={kind:'invalid',rows:[],issues:[error.message]};}
  if(!data)continue;
  if(!data.rows.length&&!data.issues.length)data.issues.push('此工作表沒有可匯入的工時。');
  if(data.kind==='balance'&&choices.some(c=>JSON.stringify(c.data.rows)===JSON.stringify(data.rows))){
   data.issues.push('此頁資料與其他分頁重複，請選擇原始工作表。');
  }
  choices.push({sheet,data});
 }
 if(choices.some(x=>x.data.kind==='import'))choices=choices.filter(x=>!x.data.legacyMonth);
 if(choices.length>1&&choices.every(x=>/^結算表\d+$/.test(x.sheet.name)&&['balance','invalid'].includes(x.data.kind))){
  choices.unshift({sheet:{name:'整份結算表（所有分頁）'},data:{kind:'balance',
   rows:choices.flatMap(x=>x.data.rows.map(row=>({...row,sheetName:x.sheet.name}))),
   issues:choices.flatMap(x=>x.data.issues.map(issue=>x.sheet.name+' · '+issue))}});
 }
 return choices;
}

// Page both axes so a sparse workbook never creates an unbounded DOM table.
export function openSheetView(dialog,book,initial){
 const pageRows=80,pageCols=52;
 const picker=select('原始工作表',book.sheets.map(s=>[s.name,s.name]),initial);
 const scroll=el('div',{class:'li-import-grid',tabIndex:0}),position=el('span',{'aria-live':'polite'});
 let row=1,col=1,sheet;
 const move=(vertical,horizontal)=>{row+=vertical*pageRows;col+=horizontal*pageCols;paint();};
 const controls=[button('上一段列',()=>move(-1,0)),button('下一段列',()=>move(1,0)),button('向左看欄',()=>move(0,-1)),button('向右看欄',()=>move(0,1))];
 dialog.content.append(el('div',{class:'li-toolbar'},picker.node,...controls,position),scroll);
 function paint(){
  sheet=book.sheets.find(s=>s.name===picker.input.value)||book.sheets[0];
  const lastRow=Math.max(1,sheet.max),lastCol=Math.max(1,sheet.maxCol);
  const endRow=Math.min(row+pageRows-1,lastRow),endCol=Math.min(col+pageCols-1,lastCol);
  const occupied=new Set(),spans=new Map();
  for(const range of sheet.merges){
   const match=/^([A-Z]{1,3}[1-9]\d*):([A-Z]{1,3}[1-9]\d*)$/.exec(range);
   if(!match)continue;
   const [,first,last]=match,top=Math.max(row,parseInt(first.match(/\d+/)[0])),bottom=Math.min(endRow,parseInt(last.match(/\d+/)[0]));
   const left=Math.max(col,columnIndex(first)),right=Math.min(endCol,columnIndex(last));
   if(top>bottom||left>right)continue;
   const anchor=column(left)+top;
   spans.set(anchor,{ref:first,rowSpan:bottom-top+1,colSpan:right-left+1});
   for(let r=top;r<=bottom;r++)for(let c=left;c<=right;c++)if(c!==left||r!==top)occupied.add(column(c)+r);
  }
  const table=el('table',{'aria-label':sheet.name}),cols=el('colgroup',{},el('col',{style:{width:'42px'}})),head=el('tr',{},el('th',{},''));
  for(let c=col;c<=endCol;c++){
   const width=sheet.widths.find(([left,right])=>left<=c&&c<=right)?.[2]||10;
   cols.append(el('col',{style:{width:Math.min(440,Math.max(32,width*7+8))+'px'}}));head.append(el('th',{scope:'col'},column(c)));
  }
  const body=el('tbody');
  for(let r=row;r<=endRow;r++){
   const height=sheet.heights.get(r);
   const tr=el('tr',{style:height>0?{height:Math.min(240,height)+'pt'}:{}},el('th',{scope:'row'},r));
   for(let c=col;c<=endCol;c++){
    const at=column(c)+r;if(occupied.has(at))continue;
    const span=spans.get(at),ref=span?.ref||at;
    const style=sheet.style(ref),raw=sheet.get(ref);
    let display=raw;
    if(raw!==''&&[undefined,'n'].includes(sheet.type(ref))&&Number.isFinite(Number(raw))){
     if([9,10].includes(style?.numFmt))display=(Number(raw)*100).toLocaleString('zh-TW',{maximumFractionDigits:style.numFmt===9?0:2})+'%';
     else if([14,15,16,17,22].includes(style?.numFmt)&&Number(raw)>0&&Number(raw)<2958466){
      const serial=Math.floor(Number(raw)),epoch=sheet.date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,serial<60?31:30);
      display=new Date(epoch+serial*86400000).toISOString().slice(0,10);
     }
    }
    tr.append(el('td',{'data-ref':ref,title:ref,tabIndex:-1,style:style?.css||{},rowSpan:span?.rowSpan||1,colSpan:span?.colSpan||1},sheet.error(ref)||display));
   }
   body.append(tr);
  }
  table.append(cols,el('thead',{},head),body);scroll.replaceChildren(table);scroll.scrollTo(0,0);
  [row<=1,endRow>=lastRow,col<=1,endCol>=lastCol].forEach((off,i)=>controls[i].disabled=off);
  position.textContent=column(col)+row+' – '+column(endCol)+endRow;
 }
 picker.input.onchange=()=>{row=col=1;paint();};
 paint();
 return (name,ref)=>{
  if(!book.sheets.some(s=>s.name===name)||!/^([A-Z]{1,3})([1-9]\d*)$/.test(ref))return;
  const nextRow=1+Math.floor((Number(ref.match(/\d+/)[0])-1)/pageRows)*pageRows;
  const nextCol=1+Math.floor((columnIndex(ref)-1)/pageCols)*pageCols;
  if(name!==sheet.name||nextRow!==row||nextCol!==col){picker.input.value=name;row=nextRow;col=nextCol;paint();}
  const cell=scroll.querySelector('[data-ref="'+ref+'"]');if(!cell)return;
  scroll.querySelector('.li-import-selected')?.classList.remove('li-import-selected');
  cell.classList.add('li-import-selected');cell.focus({preventScroll:true});cell.scrollIntoView({block:'nearest',inline:'center'});
  position.textContent=name+' · '+ref;
 };
}
