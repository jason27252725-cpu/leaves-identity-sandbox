// Presence uses one outstanding refresh and schedules the next check after it settles.
export function startPresence({refresh,leave,isLoggedIn,document,window,setTimer=setTimeout,clearTimer=clearTimeout}){
 let stopped=false,hiddenPage=false,timer=null,busy=false,lastSignal=-Infinity;
 const schedule=()=>{clearTimer(timer);if(!stopped&&!hiddenPage)timer=setTimer(tick,document.hidden?180000:45000);};
 async function tick(){
  if(stopped||hiddenPage||busy)return;
  clearTimer(timer);busy=true;
  try{if(isLoggedIn())await refresh({visible:!document.hidden});}
  catch{}finally{busy=false;schedule();}
 }
 const visibility=()=>{if(Date.now()-lastSignal<1000)return;lastSignal=Date.now();tick();};
 const hide=()=>{hiddenPage=true;clearTimer(timer);leave?.();};
 const show=()=>{hiddenPage=false;tick();};
 document.addEventListener('visibilitychange',visibility);window.addEventListener('online',visibility);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',show);schedule();
 return()=>{stopped=true;clearTimer(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',visibility);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);};
}
