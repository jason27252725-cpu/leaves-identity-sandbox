// Called only by the original authenticated worker. No fallback write identity.
const need=b=>{if(!b)throw Error('READ_ORIGINAL')};
export async function mirrorFive({scope:s,request,git,readRef,now=Date.now}){
 const guard='leaves-sandbox-guard-v1';
 const order=['commit.pointer','commit.commit','commit.claim','commit.guard','commit.main'];
 const done=[];
 for(const slot of order){
  const {state,command:c,digest}=await request('finish-take',{slot});
  if(!done.length&&state==='WAIT_OWNER')return 'WAIT_OWNER';
  need(state==='CLAIMED'&&c.slot===slot&&c.repo===s.repository&&c.branch==='main'&&c.runner===s.run&&
    c.attempt===1&&c.job===s.job&&c.head===s.sourceSha&&c.operation==='finish-original'&&
    await readRef('main')===s.workflowSha&&await readRef(guard)===c.guard&&now()<c.until);
  let answer;
  if(done.length===0){
   const ptr=JSON.parse(c.pointer);
   need(ptr.environment==='sandbox'&&ptr.previousCommit===s.sourceSha&&ptr.releaseId===s.target.releaseId&&ptr.manifestHash===s.target.manifestHash);
   answer=await git('trees','POST',{base_tree:c.tree,tree:[{path:'site-publishing/current.json',mode:'100644',type:'blob',content:c.pointer}]});
  }else if(done.length<3){
   const claim=done.length===2;
   need(claim?c.release===done[1]:c.tree===done[0]);
   answer=await git('commits','POST',{tree:c.tree,parents:claim?[c.guard,c.release]:[s.workflowSha],message:c.message});
  }else{
   const branch=done.length===3?guard:'main';
   need(c.next===(done.length===3?done[2]:done[1]));
   try{await git('refs/heads/'+branch,'PATCH',{sha:c.next,force:false})}
   catch{ /* One read, no second PATCH. */ }
   need(await readRef(branch)===c.next);
   answer={sha:c.next};
  }
  const r=await request('finish-ack',{slot,digest,sha:answer.sha});
  need(r.state==='CONFIRMED'&&r.count===10+done.length);done.push(answer.sha);
 }
 return (await request('finish-verify')).state;
}