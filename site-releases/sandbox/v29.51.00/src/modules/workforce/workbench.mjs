import {el, button} from '../shared/dom.mjs';

export function ensureWorkbenchStyles(){
  const href=new URL('./workbench.css',import.meta.url).href;
  if(!Array.from(document.querySelectorAll('link[data-workbench-style]')).some(link=>link.href===href)){
    document.head.append(el('link',{rel:'stylesheet',href,'data-workbench-style':''}));
  }
}

export function columnLabel(index){
  let label='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;
  return label;
}

export function detailFields(fields){
  return el('dl',{class:'li-wf-detail-fields'},fields.map(([label,value])=>
    el('div',{},el('dt',{},label),el('dd',{},value===null||value===undefined||value===''?'—':value))
  ));
}

export function workbench({state={},title='工作明細',label='工作表',navigation=[],left=null}={}){
  ensureWorkbenchStyles();
  const node=el('section',{class:'li-wf-workbench'});
  const sheet=el('div',{class:'li-wf-sheet',tabIndex:0,'aria-label':label});
  const panel=el('div',{class:'li-wf-panel-body'});
  const panelHeading=el('strong',{},title);
  const panelActions=el('div',{class:'li-wf-panel-actions'});
  const coordinate=el('span',{class:'li-wf-coordinate'},state.coordinate||'—');
  const value=el('span',{class:'li-wf-formula-value'});
  const formula=el('div',{class:'li-wf-formula'},coordinate,el('span',{class:'li-wf-fx'},'fx'),value,el('span',{class:'li-wf-formula-label'},label));
  const quick=el('div',{class:'li-wf-quick',hidden:true});
  let selected=null,nativeZoom=null,frame=0;
  let percent=Number.isFinite(state.zoom)?state.zoom:100;
  const stage=el('div',{class:'li-wf-stage'},formula,sheet,quick);
  const nav=el('nav',{class:'li-wf-sheet-tabs','aria-label':'工作表分頁'});
  const aside=el('aside',{class:'li-wf-panel'},el('div',{class:'li-wf-panel-head'},panelHeading,button('收合',()=>setMode('inline'),'li-wf-text-button')),panel,panelActions);
  if(left)node.append(left);
  node.append(stage,aside);
  stage.append(nav);

  function amount(zoom){
    percent=Math.min(200,Math.max(50,zoom));
    state.zoom=percent;
    sheet.style.setProperty('--li-workbook-zoom',String(percent/100));
    setZoomLabel(percent+'%');
  }
  const scale=button(percent+'%',()=>fit());
  function setZoomLabel(text){scale.textContent=text;}
  function fit(){
    if(nativeZoom){nativeZoom.fit();return;}
    const available=sheet.clientWidth;
    const table=sheet.querySelector('.li-wf-grid');
    const natural=table?Math.max(available,table.getBoundingClientRect().width/(percent/100)):available;
    amount(available?Math.min(100,Math.floor(available/Math.max(1,natural)*100)):100);
  }
  function step(delta){
    if(nativeZoom){nativeZoom.step(delta);return;}
    amount(percent+delta);
  }
  const sideToggle=button('展開工作表',()=>setMode(state.mode==='inline'?'side':'inline'));
  const full=button('全螢幕',async()=>{
    const target=node.closest('.li-workforce-shell')||node;
    try{
      if(document.fullscreenElement===target)await document.exitFullscreen();
      else if(target.requestFullscreen){await target.requestFullscreen();}
      else target.classList.toggle('li-wf-full');
    }catch{target.classList.toggle('li-wf-full');}
  });
  const tools=el('div',{class:'li-wf-view-tools'},button('−',()=>step(-10)),scale,button('+',()=>step(10)),button('貼合',fit),sideToggle,full);

  const parts=content=>typeof content==='function'?content():content;
  function placeQuick(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if(!quick.isConnected||!selected?.anchor||state.mode!=='inline')return;
      const edge=stage.getBoundingClientRect(),rect=selected.anchor.getBoundingClientRect(),visible=sheet.getBoundingClientRect();
      const inside=rect.bottom>visible.top&&rect.top<visible.bottom&&rect.right>visible.left&&rect.left<visible.right;
      quick.hidden=!inside;
      if(!inside)return;
      const x=Math.max(8,Math.min(edge.width-quick.offsetWidth-8,rect.left-edge.left+10));
      const below=rect.bottom-edge.top+6;
      const y=below+quick.offsetHeight<=visible.bottom-edge.top?below:Math.max(visible.top-edge.top+4,rect.top-edge.top-quick.offsetHeight-6);
      quick.style.left=x+'px';
      quick.style.top=y+'px';
    });
  }
  sheet.addEventListener('scroll',()=>{
    if(sheet.querySelector('.li-wf-grid')){state.gridTop=sheet.scrollTop;state.gridLeft=sheet.scrollLeft;}
    placeQuick();
  },{capture:true,passive:true});
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(placeQuick);
    observer.observe(stage);
    const cleanup=new MutationObserver(()=>{
      if(!stage.isConnected){observer.disconnect();cleanup.disconnect();}
    });
    const host=node.closest('.li-dialog')||document.body;
    cleanup.observe(host,{childList:true,subtree:true});
  }
  function drawDetail(){
    if(!selected)return;
    panelHeading.textContent=state.mode==='compare'?(selected.compareTitle||title):(selected.title||title);
    const actions=parts(selected.actions)||[];
    const compare=parts(selected.compare);
    const detail=parts(selected.detail)||[];
    const inline=state.mode==='inline'&&selected.anchor&&selected.quick!==false;
    if(inline){
      panel.replaceChildren();
      panelActions.replaceChildren();
      quick.replaceChildren(el('strong',{},selected.title||title),el('div',{class:'li-wf-quick-meta'},[selected.coordinate,selected.value].filter(v=>v!==null&&v!==undefined&&v!=='').join(' · ')),
        el('div',{class:'li-wf-inline-actions'},parts(selected.quickActions)||actions),button('展開明細',()=>setMode('side')));
      quick.hidden=false;
      placeQuick();
    }else{
      quick.replaceChildren();
      quick.hidden=true;
      panel.replaceChildren(...[state.mode==='compare'&&compare?compare:detail].flat());
      panelActions.replaceChildren(...[actions].flat());
      if(compare)panelActions.prepend(button(state.mode==='compare'?'單格明細':'並列來源',()=>setMode(state.mode==='compare'?'side':'compare')));
    }
  }
  function setMode(mode){
    state.mode=['inline','compare'].includes(mode)?mode:'side';
    node.dataset.mode=state.mode;
    aside.hidden=state.mode==='inline';
    sideToggle.textContent=state.mode==='inline'?'展開明細':'展開工作表';
    sideToggle.setAttribute('aria-expanded',String(!aside.hidden));
    drawDetail();
  }
  function select(info){
    selected?.anchor?.classList.remove('li-wf-active-cell');
    selected=info;
    info?.anchor?.classList.add('li-wf-active-cell');
    state.coordinate=info?.coordinate||null;
    state.selectedKey=info?.key||null;
    coordinate.textContent=info?.coordinate||'—';
    value.textContent=info?.value??'';
    if(!info){
      panelHeading.textContent=title;
      quick.replaceChildren();
      panelActions.replaceChildren();
      quick.hidden=true;
      panel.replaceChildren(el('p',{class:'li-note'},'選取資料以查看明細。'));
      return;
    }
    drawDetail();
  }
  function setNavigation(active){
    if(!active)return;
    for(const item of nav.querySelectorAll('button'))item.setAttribute('aria-pressed',String(item===active));
  }
  function addNavigation(text,fn,{active=false}={}){
    const item=button(text,()=>{
      setNavigation(item);
      fn();
    });
    item.setAttribute('aria-pressed',String(active));
    nav.append(item);nav.hidden=false;
    return item;
  }
  for(const item of navigation)addNavigation(...item);
  nav.hidden=!nav.childElementCount;
  amount(percent);
  setMode(state.mode);
  return {node,sheet,panel,tools,formula,select,setMode,addNavigation,setNavigation,setZoomLabel,
    bindZoom(controller){nativeZoom=controller;},
    clearZoom(){nativeZoom=null;amount(typeof state.zoom==='number'?state.zoom:100);}
  };
}

export function renderGrid(target,headers,rows,{state={},selectRow,empty='此範圍尚無資料。',label='工作表'}={}){
  const columns=el('tr',{class:'li-wf-column-labels'},el('th',{scope:'col','aria-hidden':'true'}),headers.map((_,index)=>el('th',{scope:'col','aria-hidden':'true'},columnLabel(index))));
  const headings=el('tr',{},el('th',{scope:'col','aria-label':'列號'},'1'),headers.map(text=>el('th',{scope:'col'},text)));
  const records=el('tbody');
  const grid=el('table',{class:'li-wf-grid','aria-label':label},el('thead',{},columns,headings),records);
  let selected=null;
  function choose(cell,focus=false){
    if(!cell?.isConnected)return;
    if(selected)selected.tabIndex=-1;
    selected=cell;
    cell.tabIndex=0;
    if(focus)cell.focus();
    const line=Number(cell.dataset.line),col=Number(cell.dataset.column);
    const info={key:rows[line].key,coordinate:columnLabel(col)+(line+2),
      value:cell.textContent.trim(),anchor:cell,column:col};
    state.column=col;
    selectRow?.(rows[line],info);
  }
  rows.forEach((row,line)=>{
    records.append(el('tr',{},el('th',{scope:'row',class:'li-wf-row-index'},line+2),row.values.map((value,col)=>
      el('td',{tabIndex:-1,'data-line':line,'data-column':col},value))));
  });
  if(!rows.length)records.append(el('tr',{},el('th',{scope:'row',class:'li-wf-row-index'},'2'),el('td',{colSpan:headers.length},empty)));
  for(let row=Math.max(rows.length,1);row<12;row++){
    records.append(el('tr',{class:'li-wf-empty-grid','aria-hidden':'true'},el('th',{class:'li-wf-row-index'},row+2),headers.map(()=>el('td'))));
  }
  grid.addEventListener('click',event=>{
    const cell=event.target.closest('td[data-line]');
    if(cell)choose(cell);
  });
  grid.addEventListener('keydown',event=>{
    if(event.target.matches('button, input, select, textarea, a'))return;
    const cell=event.target.closest('td[data-line]');
    if(!cell)return;
    const move={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
    if(move){
      event.preventDefault();
      const row=Number(cell.dataset.line)+move[0],col=Number(cell.dataset.column)+move[1];
      choose(grid.querySelector('td[data-line="'+row+'"][data-column="'+col+'"]'),true);
    }else if(event.key==='Enter'||event.key===' '){
      event.preventDefault();
      choose(cell);
    }
  });
  target.replaceChildren(grid);
  target.scrollTo(state.gridLeft||0,state.gridTop||0);
  const row=Math.max(0,rows.findIndex(r=>r.key===state.selectedKey));
  const col=Number.isInteger(state.column)&&state.column<headers.length?state.column:0;
  choose(grid.querySelector('td[data-line="'+row+'"][data-column="'+col+'"]'));
  return grid;
}
