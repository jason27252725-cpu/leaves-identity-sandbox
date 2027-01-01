(function(){
 'use strict';
 const style=document.createElement('style');style.textContent=`
 .le-boot{position:fixed;inset:0;z-index:2147483647;background:#161615;color:#e8e5df;display:grid;place-items:center;font-family:system-ui,"Microsoft JhengHei",sans-serif}
 .le-brand{width:min(280px,72vw);text-align:center}.le-brand strong{display:block;font-size:16px;font-weight:400;letter-spacing:.38em;white-space:nowrap}.le-brand small{display:block;margin:12px 0 48px;color:#96938d;font-size:12px;letter-spacing:.35em}
 .le-track{height:2px;background:#454440;overflow:hidden}.le-fill{height:100%;width:100%;background:#e8e5df;transform:scaleX(0);transform-origin:left}.le-percent{display:block;margin-top:16px;font-size:11px;letter-spacing:.25em;color:#bbb7af;font-variant-numeric:tabular-nums}
 .le-boot{transition:opacity .25s}.le-boot.le-out{opacity:0;pointer-events:none}.le-retry{display:block;margin:22px auto 0;background:none;color:#ddd;border:1px solid #555;border-radius:6px;padding:8px 18px}
 body.le-login-pending #authModal{display:flex!important;opacity:1!important;visibility:visible!important}body.le-login-pending #authCard{display:block!important}
 #authCard #enterSystemBtn.le-login-active{display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:52px;padding:0!important;overflow:hidden;opacity:1!important}
 .le-login-mark{display:block;flex:none;width:18px;height:18px;color:#171717;pointer-events:none}
 .le-login-caption{margin-inline-start:10px;white-space:nowrap;overflow:hidden}
 .le-login-arc,.le-login-check{stroke-dasharray:1 1}
 .le-login-arc{stroke-dashoffset:.76;transform-box:view-box;transform-origin:center;transform:rotate(-90deg);animation:le-login-spin .8s linear infinite}
 .le-login-check{stroke-dashoffset:1;opacity:0}
 .le-login-complete .le-login-caption{width:0;margin-inline-start:0;opacity:0}
 .le-login-complete .le-login-arc{animation:none;stroke-dashoffset:0}
 .le-login-complete .le-login-check{stroke-dashoffset:0;opacity:1}
 @keyframes le-login-spin{to{transform:rotate(270deg)}}
 .le-exit-label{font-size:11px;color:#96938d;margin-top:14px;letter-spacing:.12em}
 body.le-login-pending #authModal{z-index:2147483646!important}
 body.le-login-pending #appContainer{visibility:hidden!important;pointer-events:none!important}
 .le-transition-backdrop{position:fixed;inset:0;background:#161615;z-index:2147483647;opacity:0;pointer-events:auto}
 #authLoginProgressWrapper{display:none!important}
 @media(prefers-reduced-motion:reduce){.le-login-arc{animation:none}.le-boot{transition:none}}
 `;document.head.append(style);
 let boot,frame,shown=0,done=false,failed=false,busy=false,buttonNode,meterResolve,backdrop;
 const key='leaves-boot-start';let started=Date.now();try{const saved=Number(sessionStorage.getItem(key));if(saved&&Date.now()-saved<60000)started=saved;sessionStorage.removeItem(key);}catch{}
 function startBoot(label="",exiting=false){
  cancelAnimationFrame(frame);boot?.remove();shown=0;done=false;failed=false;if(exiting)started=Date.now();
  boot=document.createElement('div');boot.className='le-boot';boot.setAttribute('role','status');boot.setAttribute('aria-label','正在載入拾葉設計');
  boot.innerHTML='<div class="le-brand"><strong>LEAVES DESIGN</strong><small>拾葉設計</small><div class="le-track" role="progressbar" aria-label="網站載入進度" aria-valuemin="0" aria-valuemax="100"><div class="le-fill"></div></div><span class="le-percent">0%</span></div>';document.body.append(boot);if(label){const status=document.createElement('div');status.className='le-exit-label';status.textContent=label;boot.querySelector('.le-brand').append(status);}
  let last=performance.now();const tick=now=>{const dt=Math.min(64,now-last);last=now;const target=done?100:Math.min(94,94*(1-Math.exp(-(Date.now()-started)/2000)));shown=Math.max(shown,Math.min(target,shown+Math.max(.15,(target-shown)*dt/100)));
   boot.querySelector('.le-fill').style.transform='scaleX('+shown/100+')';boot.querySelector('.le-percent').textContent=Math.floor(shown)+'%';boot.querySelector('[role=progressbar]').setAttribute('aria-valuenow',String(Math.floor(shown)));
   if(done&&shown>=99.8){boot.querySelector('.le-percent').textContent='100%';boot.querySelector('.le-fill').style.transform='scaleX(1)';boot.querySelector('[role=progressbar]').setAttribute('aria-valuenow','100');setTimeout(()=>{boot.classList.add('le-out');setTimeout(()=>{boot.remove();meterResolve?.();meterResolve=null;},260);},120);return;}if(!failed)frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);
 }
 function bootError(){failed=true;cancelAnimationFrame(frame);if(!boot)return;const text=boot.querySelector('.le-percent');text.textContent='載入未完成';const b=document.createElement('button');b.className='le-retry';b.textContent='重新載入';b.onclick=()=>location.reload();boot.querySelector('.le-brand').append(b);}
 function begin(button){
  buttonNode=button;busy=true;
  document.body.classList.add('le-login-pending');
  button.setAttribute('aria-busy','true');
  window.LeavesLoginMark.prepare(button);
 }
 async function fadeCurtain(from, to, duration) {
  const layer = backdrop;
  layer.style.opacity = String(to);
  if (!layer.animate) return;
  const animation = layer.animate([{opacity:from}, {opacity:to}], {
   duration:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 90 : duration,
   easing:'cubic-bezier(.42,0,.35,1)'
  });
  await animation.finished.catch(()=>{});
 }
 async function success(route) {
  const button = buttonNode;
  button.setAttribute('aria-label','登入成功');
  await window.LeavesLoginMark.complete(button);

  backdrop=document.createElement('div');
  backdrop.className='le-transition-backdrop';
  backdrop.setAttribute('aria-hidden','true');
  document.body.append(backdrop);
  await fadeCurtain(0, 1, 900);
  // Route under the fully opaque curtain. Keep it through the first workspace paint.
  busy=false;
  document.body.classList.remove('le-login-pending');
  route();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await fadeCurtain(1, 0, 720);
 }
 function end() {
  busy=false;
  backdrop?.remove();
  backdrop=null;
  document.body.classList.remove('le-login-pending');
  if(buttonNode){
   buttonNode.classList.remove('le-login-active','le-login-complete');
   buttonNode.removeAttribute('aria-busy');
   buttonNode.removeAttribute('aria-label');
   buttonNode=null;
  }
 }
 function startExit(){startBoot('正在退出工作區',true);}
 function finishExit(){return new Promise(resolve=>{meterResolve=resolve;done=true;});}

 window.LeavesEntrance={startBoot,startExit,finishExit,finishBoot(){done=true;},bootError,begin,success,end,get busy(){return busy;}};
})();
