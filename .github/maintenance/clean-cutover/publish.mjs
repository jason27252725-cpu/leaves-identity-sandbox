const e = process.env
const requireMatch = (ok, code) => { if (!ok) throw Error(code) }
const repo = 'jason27252725-cpu/leaves-identity-sandbox'
const file = '.github/workflows/leaves-sandbox-app-check.yml'
const sha = e.GITHUB_SHA
requireMatch(e.GITHUB_SERVER_URL === 'https://github.com' && e.GITHUB_REPOSITORY === repo &&
             e.GITHUB_REPOSITORY_ID === '1439891608' && e.GITHUB_REPOSITORY_OWNER_ID === '250059375', 'STOP_REPO')
requireMatch(e.GITHUB_ACTOR_ID === '250059375' && e.GITHUB_ACTOR === 'jason27252725-cpu' &&
             e.GITHUB_TRIGGERING_ACTOR === e.GITHUB_ACTOR, 'STOP_ACTOR')
requireMatch(e.GITHUB_EVENT_NAME === 'workflow_dispatch' && e.GITHUB_RUN_ATTEMPT === '1', 'STOP_EVENT')
requireMatch(e.GITHUB_REF_TYPE === 'branch' && e.GITHUB_REF === 'refs/heads/main' &&
             e.GITHUB_WORKFLOW_REF === repo + '/' + file + '@refs/heads/main' &&
             /^[0-9a-f]{40}$/.test(sha) && e.GITHUB_WORKFLOW_SHA === sha, 'STOP_SOURCE')
const expected = {"repository_id":1439891608,"environment_id":31826241560,"app_id":6355431,"installation_id":196359541}
let binding
try { binding = JSON.parse(e.LEAVES_SANDBOX_BINDING) } catch { throw Error('STOP_BINDING') }
requireMatch(binding && Object.keys(binding).length === Object.keys(expected).length &&
             Object.keys(expected).every(k => binding[k] === expected[k]), 'STOP_BINDING')
import { isDeepStrictEqual as same } from 'node:util'
import { createPrivateKey, createPublicKey, createHash, sign } from 'node:crypto'
const account=250059375
const login='jason27252725-cpu'
const slug='leaves-sandbox-publisher'
const appPath='/app/installations/'+expected.installation_id
const headPath='/repos/'+repo+'/git/ref/heads/main'
const guardPath='/repos/'+repo+'/git/ref/heads/leaves-sandbox-guard-v1'
const allowed=new Map([
  [headPath,'GET'], [guardPath,'GET'],
  ['/app','GET'], ['/app/installations?per_page=2','GET'], [appPath,'GET'],
  [appPath+'/access_tokens','POST'], ['/installation/repositories?per_page=2','GET'],
  ['/installation/token','DELETE']
])
const request=async(path,bearer,writer=false)=>{
  const method=allowed.get(path)
  requireMatch(method && typeof bearer==='string' && bearer.length>0,'STOP_REQUEST')
  return fetch('https://api.github.com'+path,{
    method, redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Accept:'application/vnd.github+json','User-Agent':'leaves-sandbox-app-check',
      'Content-Type':'application/json',Authorization:'Bearer '+bearer},
    // First prove the entire installation. Limit the optional second grant by numeric ID.
    ...(method==='POST'?{body:JSON.stringify(writer
      ? {repository_ids:[expected.repository_id],permissions:{contents:'write',metadata:'read'}}
      : {permissions:{metadata:'read'}})}:{})
  })
}
const readOne=async(path,auth)=>{
  const r=await request(path,auth)
  requireMatch(r.status===200 && !r.headers.get('link'),'STOP_UNCONFIRMED')
  return r.json()
}
function signedIdentity(){
  requireMatch(e.RUNNER_DEBUG!=='1'&&!!e.LEAVES_SANDBOX_APP_PEM,'STOP_SIGNER')
  let key
  try { key=createPrivateKey(e.LEAVES_SANDBOX_APP_PEM) }finally {delete e.LEAVES_SANDBOX_APP_PEM}
  requireMatch(key.asymmetricKeyType==='rsa','STOP_SIGNER')
  // GitHub App fingerprint: SHA-256 of DER SubjectPublicKeyInfo, in padded Base64.
  // Pin the hash of that ASCII text, without "SHA256:" or a trailing newline.
  const spki=createPublicKey(key).export({type:'spki',format:'der'})
  const fingerprint=createHash('sha256').update(spki).digest('base64')
  const pin=createHash('sha256').update(fingerprint,'ascii').digest('hex')
  requireMatch(pin==='fbd73cbce719afcaaa41d980f85ad71b1677ea8d99b9c0c3e408f07cb956435a','STOP_SIGNER_MISMATCH')
  const now=Math.floor(Date.now()/1000)
  const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
  const base=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iat:now-60,exp:now+240,iss:String(expected.app_id)})
  return base+'.'+sign('RSA-SHA256',Buffer.from(base),key).toString('base64url')
}
function matches(i){
  return i?.app_id===expected.app_id&&i.id===expected.installation_id&&i.app_slug===slug&&
    i.account?.id===account&&i.account.login===login&&i.target_id===account&&i.target_type==='User'&&
    i.repository_selection==='selected'&&i.suspended_at===null&&!!i.updated_at&&
    same(i.permissions,{contents:'write',metadata:'read'})
}
async function confirmInstall(jwt){
  const all=await readOne('/app/installations?per_page=2',jwt)
  requireMatch(Array.isArray(all)&&all.length===1&&matches(all[0]),'STOP_INSTALL')
  const i=await readOne(appPath,jwt)
  requireMatch(matches(i)&&i.updated_at===all[0].updated_at,'STOP_INSTALL')
  return i.updated_at
}
// Injected into the offline copy of the ordinary Action only. No new external requests.
function pagePair(){
 const rows=[]
 function check(ok){if(!ok)throw Error('RECEIPT')}
 const oid=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x)
 const num=x=>typeof x==='string'&&/^[1-9][0-9]{0,15}$/.test(x)&&Number.isSafeInteger(Number(x))
 const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
 return {
  note(x,kind,job,run,head){
   check(rows.length<2&&kind===(rows.length?'ordinary-final':'ordinary-stage')&&x?.kind===kind&&
    typeof job==='string'&&/^sb-only-[a-z0-9-]{1,145}$/.test(job)&&x.job===job&&num(run)&&x.run===run&&
    x.attempt===1&&oid(head)&&x.sourceSha===head&&num(x.artifact)&&hash(x.archiveDigest)&&hash(x.output)&&
    (num(x.deployment)||oid(x.deployment)))
   if(rows.length){
    const a=rows[0]
    check(a.job===job&&a.run===run&&a.sourceSha!==head&&a.artifact!==x.artifact&&a.archiveDigest!==x.archiveDigest&&a.deployment!==x.deployment)
   }
   rows.push({kind,job,run,attempt:1,sourceSha:head,output:x.output,artifact:x.artifact,archiveDigest:x.archiveDigest,deployment:x.deployment})
  },
  line(git){
   if(!rows.length)return ''
   check(rows.length===2&&git.kind==='git-only'&&git.run===rows[1].run&&git.job===rows[1].job&&git.head===rows[1].sourceSha)
   return 'LEAVES_PAGES_PAIR_V1 '+JSON.stringify(rows)
  }
 }
}

const pairCollector=pagePair()
let gitReceipt
import {gunzipSync,gzipSync} from 'node:zlib'
const P={project:'gjeenpvcvcmfnwlvmriv',environment:'sandbox',repo:'jason27252725-cpu/leaves-identity-sandbox',branch:'main',guard:'leaves-sandbox-guard-v1',guardTree:'e05a5041fabc679616e24b4a1a33e27eea0bc78b',current:'site-publishing/current.json',manifest:'site-manifest.json',core:'candidates/core/index.html',pair:'src/modules/runtime/promotion-package.json',format:'leaves-sandbox-core-2'}
const dir=id=>'site-releases/sandbox/'+id+'/',entry=id=>dir(id)+P.core
const ensure=(v,m='HOLD')=>{if(!v)throw Error(m)}
const H=b=>createHash('sha256').update(b).digest('hex')
const oid=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const validRun=x=>typeof x==='string'&&/^[1-9][0-9]{1,19}$/.test(x)
const slots=['stage.core','stage.pair','stage.manifest','stage.tree','stage.root','stage.commit','stage.claim','stage.guard','stage.main','commit.pointer','commit.commit','commit.claim','commit.guard','commit.main']
function decode(key,parent){
 const m=/^([1-9][0-9]{0,8})-([1-9][0-9]{5})-([1-9][0-9]{5})-([a-f0-9]{8})-([a-f0-9]{64})$/.exec(key)
 ensure(m&&m[2]<m[3]&&oid(parent),'FILE')
 return {key,parent,job:'sb-only-'+key.slice(0,-65)+'-'+parent.slice(0,12),revision:Number(m[1]),from:'v29.53.05-auto.'+m[2],to:'v29.53.05-auto.'+m[3],digest:m[5]}
}
function bind(s){
 const [from,to]=s.ids.slice(1),[base,target]=s.hashes.slice(1)
 ensure(s.ids.length===3&&s.hashes.length===3&&s.ids[0]==='sandbox'&&s.hashes[0]==='sha256'&&
 [s.payload,s.updateHash,s.paired,s.after,s.baseTree,s.targetTree,base,target].every(hex)&&base!==target&&
 [s.oldTree,s.nextTree].every(oid)&&Number.isSafeInteger(s.size)&&s.size>0&&s.size<400000&&
 Number.isSafeInteger(s.coreBytes)&&s.coreBytes>0&&s.coreBytes<=8388608&&Number.isSafeInteger(s.manifestBytes)&&
 typeof s.header==='string'&&typeof s.trailer==='string','FILE')
 const b=decode([s.revision,from.split('.').at(-1),to.split('.').at(-1),target.slice(0,8),H(JSON.stringify(s))].join('-'),s.parent)
 ensure(b.from===from&&b.to===to&&b.revision===s.revision,'FILE')
 return {...b,base,target,core:s.after,pair:s.paired}
}

async function handleRelease({key,head,run,git,exchange,sleep,deliver,stageOnly=false,resume=false}){
 const saved={"parent":"abe327a0933f96262562b67de0f0b976651b9e32","prev":"f8bb5ba42d34c85a342d24f2aa40121927b55c26","guard":"0c796b4779b616ffeda703b894955c108847ca99","stage":"a962ef2c051b8548e55e205a136d224f4bd518e2","sub":"c2fa98cb0825ebf4d047e068a4bf36d28116ebe5","tree":"d670c3111c9a7ad683a05ce40315eee406bce7d6","original":"51679953911","key":"74-100005-100006-fe8d8d0f-1d3b5b72a7e335eba9f9f6326e38198b2aaa0caae95c54b33ce6d669546006bd","job":"sb-only-74-100005-100006-fe8d8d0f-abe327a0933f","target":"fe8d8d0f0d4e43a673cdd3759860cb34473b2d6b31e4e6d451b9d9533778b49d","pair":"3379a7db8209fefac10026b35db300feae30169822c344f2b944f299f2fcd2dc","core":"03347fc995e7e1f8c16446e1e4c2b04152068976c4d6d8aff1121572b0694bad","base":"54b9b64cc227400cf688b469fee5a46ddfb3ac0d2bec9758cc56765462d463b2","oldguard":"f8bb5ba42d34c85a342d24f2aa40121927b55c26"}
 ensure(!resume&&key!==saved.key,'ARCHIVED')
 // A new approved run may finish this one staged receipt. Its job identity
 // stays bound to the original parent, not to the worker installation.
 const source={key:'75-100006-100010-c32496bf-cbd4ccb6dc1b61f1189e7dd6308c1c62c882330003e5ab89a670dea7b5b56959',
  run:'51985441713',parent:'3dbe08c96d65e43ac4a8354c501a4d2a218ad0c7',
  stage:'0aa940f63edfce91e8378e8c8023ac179466519e',tree:'76f32ae0dd75d1a9f4ca4709510a3ba43294aaf0',
  guard:'400e897c88358582a03c11dd840e51a540f8526c'}
 const gitObject=(type,buf)=>createHash('sha1').update(type+' '+buf.length+'\0').update(buf).digest('hex')
 const file=(path,sha)=>({path,mode:'100644',type:'blob',sha})
 const blob=bytes=>gitObject('blob',bytes)
 const json=obj=>Buffer.from(JSON.stringify(obj,null,2)+'\n')
 const get=async(type,sha)=>{
  ensure(oid(sha),'GIT_ID')
  const t=await git(type+'/'+sha)
  ensure(t.sha===sha&&t.truncated!==true,'GIT_READ')
  return t
 }
 const rows=async sha=>(await get('trees',sha)).tree
 const find=async(sha,name)=>{const x=(await rows(sha)).find(v=>v.path===name);ensure(x&&oid(x.sha),'MISSING');return x.sha}
 const read=async id=>{const raw=await get('blobs',id);const data=Buffer.from(raw.content,'base64');ensure(raw.encoding==='base64'&&blob(data)===id,'BLOB');return data}
 const ref=async name=>{const r=await git('ref/heads/'+name);ensure(r.ref==='refs/heads/'+name&&r.object.type==='commit'&&oid(r.object.sha),'REF');return r.object.sha}
 const tree=entries=>gitObject('tree',Buffer.concat(entries.map(x=>Buffer.concat([Buffer.from(x.mode.replace(/^0/,'')+' '+x.path+'\0'),Buffer.from(x.sha,'hex')]))))
 const swap=(items,name,id)=>tree(items.map(x=>x.path===name?{...x,sha:id}:x))
 const closedStage=Object.freeze({"stage":"64fdb86a9778b8c71f74ed8b83b61d583715068f","guard":"933d8d3691ece4d615314e5f856da8cb149a07c1","parent":"262b37200c17e4c103604436f7aeb534f350baad","priorGuard":"a751f23c4ab47ac9ce6d2b39d92f7e12432a91b6","root":"fa71a8e63f4dae7a1f3fb85ab780845694b2309e","dir":"2fe89ae927432f82e74145a3f2a360797e0727f8","run":"53083172215","key":"82-100017-100018-1211e17a-447f26fe61f3c65941ae7c721f09005d83254a21d403040cd18f9692b5eacd32"})
 const liveGuard=await ref(P.guard)
 const legacy=Object.freeze({"key":"82-100017-100019-240d9a96-61eb1a1fa47295a11299ea1b4b026378a15fefdc45d355ea723bf2513642baf3","job":"sb-only-82-100017-100019-240d9a96-21887a4ddefc","run":"53091570662","parent":"21887a4ddefc5bf32abec3f056cc44a1f56b08b0","stage":"2906be55ec8042b8b468a7723618647df8dfab1e","guard":"ddbbde5df38da53d01fbc4642632e38afcd33947","priorGuard":"933d8d3691ece4d615314e5f856da8cb149a07c1","root":"b28952ef8f54a9d98acb49ab2054bdae8ae53933","dir":"08c89cdde34b4d51e24d179ee2326b2bd5ce5599","prefix":["30c19ea50b9e99b65774a4f69620d05fcc1d214a","995cff622f988dc7a72ed3e7e9ba839a3aa9ed05","5eb61696831ae251b383f445b4be46a627b2ae38","08c89cdde34b4d51e24d179ee2326b2bd5ce5599","b28952ef8f54a9d98acb49ab2054bdae8ae53933","2906be55ec8042b8b468a7723618647df8dfab1e","ddbbde5df38da53d01fbc4642632e38afcd33947","ddbbde5df38da53d01fbc4642632e38afcd33947","2906be55ec8042b8b468a7723618647df8dfab1e"]})
 let retained=key===legacy.key?legacy:null
 if(!retained&&!stageOnly&&key!==source.key&&![closedStage.guard,saved.guard].includes(liveGuard)){
  const anchor=await get('commits',liveGuard)
  if(anchor.message.startsWith('SB37 ["stage",')){
   const v=JSON.parse(anchor.message.slice(5))
   ensure(Array.isArray(v)&&v.length===6&&oid(v[1])&&oid(v[2])&&anchor.parents.length===2,'RECEIPT')
   const stage=await get('commits',v[2]),root=stage.tree.sha
   const dir=await find(await find(await find(root,'site-releases'),'sandbox'),decode(key,v[1]).to)
   retained={dynamic:true,key,parent:v[1],stage:v[2],root,dir,guard:liveGuard,priorGuard:anchor.parents[0].sha,job:decode(key,v[1]).job}
  }
 }
 const continuation=!!retained&&key===retained.key
 if(continuation)ensure(!stageOnly&&validRun(run)&&run!==retained.run,'RECEIPT')
 const finish=key===source.key
 ensure(!stageOnly||!finish,'NO_OWNER_BINDING')
 const b=decode(key,finish?source.parent:continuation?retained.parent:head),end=Date.now()+(!stageOnly&&!finish?1800000:540000)
 ensure(b.job!==saved.job,'ARCHIVED')
 const tip=await get('commits',b.parent),root=tip.tree.sha
 let guard=liveGuard,installTree
 if(continuation){
  const z=retained
  const [tipNow,staged,g]=await Promise.all([head,z.stage,z.guard].map(s=>get('commits',s)))
  ensure(liveGuard===z.guard&&b.job===z.job&&(z.dynamic&&head===z.stage||tipNow.parents.length===1&&tipNow.parents[0].sha===z.stage)&&
    staged.tree.sha===z.root&&staged.parents.length===1&&staged.parents[0].sha===b.parent&&
    g.tree.sha===P.guardTree&&g.parents.length===2&&g.parents[0].sha===z.priorGuard&&g.parents[1].sha===z.stage&&g.message.startsWith('SB37 ["stage",'),'RECEIPT')
  const v=JSON.parse(g.message.slice(5))
  ensure(v.length===6&&v[1]===b.parent&&v[2]===z.stage&&hex(v[5])&&staged.message===b.job+' stage '+v[4],'RECEIPT')
  installTree=tipNow.tree.sha
  const [left,right]=await Promise.all([rows(z.root),rows(installTree)])
  const retainedTree=t=>tree(t.filter(f=>f.path!=='.github'))
  ensure(tree(left)===z.root&&tree(right)===installTree&&retainedTree(left)===retainedTree(right),'TREE')
  const releases=await rows(await find(installTree,'site-releases'))
  ensure(await find(releases.find(x=>x.path==='sandbox').sha,b.to)===z.dir,'TREE')
  guard=z.priorGuard
 }
 if(finish){
  ensure(validRun(run)&&run!==source.run&&liveGuard===source.guard,'RECEIPT')
  const previousInstall='dbbcae37b60d236c98031b4a66692ce2440c92f0'
  ensure(run!=='51999939920','RECEIPT')
  const [installed,priorInstall,staged,receipt]=await Promise.all([head,previousInstall,source.stage,liveGuard].map(id=>get('commits',id)))
  ensure(installed.sha===head&&installed.parents.length===1&&installed.parents[0].sha===previousInstall&&
   priorInstall.sha===previousInstall&&priorInstall.tree.sha==='265a8ccbdbdf26cb42c77138cd43a382bfe14b89'&&
   priorInstall.parents.length===1&&priorInstall.parents[0].sha===source.stage&&staged.sha===source.stage&&
   staged.parents.length===1&&staged.parents[0].sha===b.parent&&staged.tree.sha===source.tree,'WRONG_BASE')
  ensure(receipt.tree.sha===P.guardTree&&receipt.parents.length===2&&receipt.parents[1].sha===source.stage&&
   receipt.message.startsWith('SB37 ["stage",'),'RECEIPT')
  const mark=JSON.parse(receipt.message.slice(5))
  ensure(Array.isArray(mark)&&mark.length===6&&mark[0]==='stage'&&mark[1]===b.parent&&mark[2]===source.stage&&
   new Date(mark[3]).toISOString()===mark[3]&&/^[a-f0-9-]{36}$/.test(mark[4])&&hex(mark[5])&&
   staged.message===b.job+' stage '+mark[4],'RECEIPT')
  guard=receipt.parents[0].sha
  installTree=installed.tree.sha
  const [before,after]=await Promise.all([rows(source.tree),rows(installTree)])
  // The Publisher separately pins the exact maintenance commit and files.
  // Check here that the staged directory, pointer and public entry survive.
  const retained=t=>tree(t.filter(v=>v.path!=='.github'&&v.path!=='sandbox-maintenance'))
  ensure(tree(before)===source.tree&&tree(after)===installTree&&retained(before)===retained(after),'TREE')
 }else ensure(liveGuard!==source.guard,'RECEIPT')
 const getBase=async()=>{
  const a=await rows(root), releases=await rows(await find(root,'site-releases')),sb=await rows(releases.find(x=>x.path==='sandbox').sha)
  ensure(!sb.some(x=>x.path===b.to),'OCCUPIED')
  const home=await find(root,'index.html'),ptr=await find(await find(root,'site-publishing'),'current.json')
  const prior=JSON.parse(await read(ptr)),g=await get('commits',guard)
  // Only the pinned, closed pre-main stage can be the parent of its replacement.
  if(guard==='ed5e7df39ab5a8f0ec5b522fc760d4aa7e8ba6c2'){
   ensure(!resume&&run!=='51828778978'&&tip.parents.length===1&&tip.parents[0].sha==='a45dee8a05be65e5f1437d96516667744f22e1ed'&&head!=='a45dee8a05be65e5f1437d96516667744f22e1ed'&&
    b.job!=='sb-only-74-100005-100006-fe8d8d0f-a45dee8a05be'&&b.key!=='74-100005-100006-fe8d8d0f-473b0b6337edce9901d0a50ae37470cd15236569db2c5cc09da886cd4c4b1f31'&&b.revision===74&&b.from==='v29.53.05-auto.100005'&&b.to==='v29.53.05-auto.100006'&&
    prior.manifestHash===saved.base&&g.parents.length===2&&g.parents[0].sha===saved.guard&&g.parents[1].sha==='ffbf231d2e54b663641d315543927fc56a2ed14b'&&
    g.message.startsWith('SB37 ["stage","a45dee8a05be65e5f1437d96516667744f22e1ed","ffbf231d2e54b663641d315543927fc56a2ed14b",'),'ARCHIVE_PROOF')
  }else if(guard===saved.guard){
   ensure(tip.parents.length===1&&tip.parents[0].sha==='8d925d2bddbb648b0ecab578dff15962ca0940ec'&&b.revision===74&&
    b.from==='v29.53.05-auto.100005'&&b.to==='v29.53.05-auto.100006'&&b.key.startsWith(saved.key.slice(0,-64))&&
    prior.manifestHash===saved.base&&g.parents.length===2&&g.parents[0].sha===saved.prev&&g.parents[1].sha===saved.stage&&
    g.message.startsWith('SB37 ["stage","'+saved.parent+'","'+saved.stage+'",'),'ARCHIVE_PROOF')
  }else if(guard===closedStage.guard){
   // A failed publish never counts as an activation. Only its exact reviewed successor can proceed.
   const w=closedStage,x=decode(w.key,w.parent),mark=JSON.parse(g.message.slice(5))
   ensure(!stageOnly&&!finish&&b.revision===x.revision&&b.from===x.from&&b.to>x.to&&b.key!==x.key&&run!==w.run&&
    g.sha===w.guard&&g.parents.length===2&&g.parents[0].sha===w.priorGuard&&g.parents[1].sha===w.stage&&
    g.message.startsWith('SB37 ["stage",')&&Array.isArray(mark)&&mark.length===6&&mark[1]===w.parent&&mark[2]===w.stage&&
    hex(mark[5])&&tip.parents.length===1&&tip.parents[0].sha===w.stage&&(continuation?retained.parent:head)===tip.sha,'RECEIPT')
   const [s,old]=await Promise.all([w.stage,w.priorGuard].map(k=>get('commits',k)))
   ensure(s.parents.length===1&&s.parents[0].sha===w.parent&&s.tree.sha===w.root&&s.message===x.job+' stage '+mark[4]&&
    old.tree.sha===P.guardTree&&old.parents.length===2&&old.parents[1].sha===w.parent&&old.message.startsWith('SB37 ["activate",')&&
    sb.find(v=>v.path===x.to)?.sha===w.dir,'ARCHIVE_PROOF')
   const retain=entries=>tree(entries.filter(x=>x.path!=='.github'))
   ensure(retain(a)===retain(await rows(w.root)),'ARCHIVE_PROOF')
  }else ensure(g.message.startsWith('SB37 ["activate",'),'RECEIPT')
  ensure(g.tree.sha===P.guardTree&&g.parents.length===2&&
   prior.environment==='sandbox'&&prior.releaseId===b.from&&prior.entry===entry(b.from)&&hex(prior.manifestHash),'BASE')
  return {a,releases,sb,home,ptr,prior}
 }
 const base=await getBase()
 let publicPointer,stageSha
 let main=head,lock=liveGuard,stageTree,activeTree,release,claim,art,started,nonce,previous,at,detail
 async function stable(){
  const [m,g]=await Promise.all([ref('main'),ref(P.guard)])
  ensure(m===main&&g===lock,'SHIFT')
 }
 async function moved(name,id,old){
  for(const n of [0,700,1800,3500,5000]){
   if(n)await sleep(n)
   const v=await ref(name)
   if(v===id)return
   ensure(v===old,'SHIFT')
  }
  throw Error('REF_WAIT')
 }
 // One reviewed sandbox delta. A maintenance receipt is never a release grant.
 const once={"mode":"sandbox-single-maintenance","head":"567c235ec59736e33713804d64b0fdb0b6a258ae","base":"fe8d8d0f0d4e43a673cdd3759860cb34473b2d6b31e4e6d451b9d9533778b49d","from":"v29.53.05-auto.100006","to":"v29.53.05-auto.100010","revision":75,"guard":"ed0b0277ac7c6abea87d1c932be361b07d3e8aba","receipt":"b6e8fd7997698a6c8960d62fbf502cdfc927064c","files":{"candidates/core/index.html":{"before":"03347fc995e7e1f8c16446e1e4c2b04152068976c4d6d8aff1121572b0694bad","after":"af4decb12e58414a827b58f811a20332f39126fd6752c2efe86ad27707ce65e2","bytes":946267},"src/modules/runtime/promotion-package.json":{"before":"3379a7db8209fefac10026b35db300feae30169822c344f2b944f299f2fcd2dc","after":"62aa74820676cdf853ef18eedbca073c67fdaaa0864b5472fcc8d9d2d5ac4870","bytes":2897443},"src/modules/runtime/release-entry.mjs":{"before":"737a410101c0048d4dce8c3ec73b0f088ff253122e3f9513f0db345d9038c783","after":"2590a5dd2c9e16d2287cf7a95a28d951fc3e600e3c26aed32469a4b01d573e15","bytes":8953},"src/modules/runtime/sandbox-html.mjs":{"before":"d46807d46c827d84e3ded1a2f9a6358aad98b355fa2adb36957fa47803734a14","after":"05904d5de872dcba5663e7b29376875d644f7d443124da80c17ed729546d3c86","bytes":47833}},"same":179,"embeddedUnchangedAfterLabelReversal":true,"ordinaryUpload":false,"target":"c32496bf2056797c63dcb23d9fc9a46daea37274960783378c0d05e470b92040","plan":"d56145c3ed7392c0375abe8caafa9af0aa98aef1d30672b68b860539c1c425e1"}
 function maintenanceDelta(s,x,grant,files,m,core,pair,packedBytes){
  const paths=["src/modules/runtime/release-entry.mjs","src/modules/runtime/sandbox-html.mjs"]
  const bound=s.maintenance
  ensure(grant&&grant.environment===31826241560&&grant.reviewer===250059375&&grant.receipt===once.receipt&&grant.plan===once.plan&&grant.run===run&&grant.key===key&&grant.job===x.job&&grant.head===b.parent&&grant.attempt===1,'NO_OWNER_BINDING')
  if(finish)ensure(grant.installHead===head&&grant.sourceRun===source.run&&grant.stage===source.stage,'NO_OWNER_BINDING')
  ensure(!resume&&x.key===key&&x.parent===b.parent&&x.base===once.base&&x.target===once.target&&x.from===once.from&&x.to===once.to&&
   x.revision===once.revision&&guard===once.guard&&tip.parents.length===1&&tip.parents[0].sha===once.head&&
   base.prior.operationId==="7f69b2147bf2e559bd4e7d368d8d1a4151a4985cc2c9456e9598d2177611d032"&&base.prior.manifestHash===once.base,'WRONG_BASE')
  ensure(bound.plan===once.plan&&bound.receipt===once.receipt&&Object.keys(bound).sort().join()==='files,plan,receipt'&&
   Object.keys(bound.files).sort().join()===paths.join(),'BAD_SCOPE')
  const extra=paths.map(path=>{
   ensure(bound.files[path]===once.files[path].after&&Object.keys(grant.modules).sort().join()===paths.join(),'SCOPE'); const bytes=Buffer.from(grant.modules[path],'base64')
   ensure(bytes.toString('base64')===grant.modules[path]&&bytes.length===once.files[path].bytes&&H(bytes)===once.files[path].after&&Buffer.from(bytes.toString()).equals(bytes),'MODULE')
   return [path,bytes]
  })
  for(const [path] of [[P.core],[P.pair],...extra]){
   const rows=m.files.filter(r=>r.path===path),items=files.filter(r=>r[0]===path)
   ensure(rows.length===1&&rows[0].sha256===once.files[path].before&&items.length===1&&items[0][1]==='100644'&&items[0][2]==='blob','FILE_BASE')
  }
  ensure(H(core)===once.files[P.core].after&&H(pair)===once.files[P.pair].before,'CONTENT')
  const inner=JSON.parse(gunzipSync(Buffer.from(JSON.parse(pair).gzip,'base64'),{maxOutputLength:8388608}))
  ensure(inner.manifest.releaseId===x.from,'PAIR_BASE')
  inner.manifest.releaseId=x.to
  const rebuilt=packedBytes
  ensure(H(rebuilt)===once.files[P.pair].after&&gunzipSync(Buffer.from(JSON.parse(rebuilt).gzip,'base64'),{maxOutputLength:8388608}).equals(Buffer.from(JSON.stringify(inner))),'PAIR_BUILD')
  return {extra,rebuilt}
 }
 
 function unpackClean(encoded,paths,scope){
 ensure(typeof encoded==='string'&&encoded.length<=4100000&&encoded.length>0,'PAYLOAD')
 const bytes=Buffer.from(encoded,'base64')
 ensure(bytes.toString('base64')===encoded,'PAYLOAD')
 const raw=gunzipSync(bytes,{maxOutputLength:8388608}),dict=JSON.parse(raw)
 ensure(raw.equals(Buffer.from(JSON.stringify(dict)))&&dict&&Object.getPrototypeOf(dict)===Object.prototype,'PAYLOAD')
 const result={},seen=new Set()
 let total=0
 for(const path of paths){
  const h=scope.files[path]
  ensure(hex(h)&&Object.hasOwn(dict,h)&&typeof dict[h]==='string','FILE_HASH')
  const v=Buffer.from(dict[h])
  total+=v.length
  ensure(total<=8388608&&H(v)===h,'FILE_HASH')
  result[path]=v.toString('base64')
  seen.add(h)
 }
 ensure(seen.size===Object.keys(dict).length,'PAYLOAD')
 return result
}
 async function prepareFull(s,x,grant,files,m,pair,core){
  const paths=["candidates/core/index.html","candidates/modules/modules-manifest.json","candidates/modules/workforce/0.1.0-alpha.43/.leaves-update.json","candidates/modules/workforce/0.1.0-alpha.43/company-form.mjs","candidates/modules/workforce/0.1.0-alpha.43/form-layouts.mjs","candidates/modules/workforce/0.1.0-alpha.43/settlement.mjs","site-manifest.json","src/modules/runtime/bundled-modules.mjs","src/modules/runtime/login-success.js","src/modules/runtime/promotion-package.json","src/modules/runtime/sandbox-html.mjs","src/modules/workforce/company-form.mjs","src/modules/workforce/form-layouts.mjs","src/modules/workforce/settlement.mjs"],scope=s.maintenance,payload=unpackClean(grant?.cleanZip,paths.filter(k=>k!==P.core),scope)
  const exact=(v,list)=>JSON.stringify(Object.keys(v??{}).sort())===JSON.stringify(list)
  ensure(stageOnly&&!finish&&grant?.environment==='sandbox'&&grant.attempt===1&&grant.run===run&&grant.job===b.job&&
   grant.key===key&&grant.parent===b.parent&&hex(grant.plan)&&grant.plan===scope?.plan&&
   exact(grant.before,paths)&&exact(scope.files,paths)&&exact(payload,paths.filter(k=>k!==P.core)),'NO_OWNER_BINDING')
  const decoded=new Map([[P.core,core]])
  for(const p of paths){
   const bytes=p===P.core?core:Buffer.from(payload[p],'base64')
   ensure(bytes.length>0&&bytes.length<=8388608&&Buffer.from(bytes.toString()).equals(bytes)&&
    (p===P.core||bytes.toString('base64')===payload[p])&&H(bytes)===scope.files[p]&&
    hex(grant.before[p])&&scope.files[p]!==grant.before[p],'FILE_SCOPE')
   const old=files.filter(v=>v[0]===p)
   ensure(old.length===1&&old[0][1]==='100644'&&old[0][2]==='blob','FILE_BASE')
   if(p==='candidates/modules/workforce/0.1.0-alpha.43/.leaves-update.json')ensure(H(await read(old[0][3]))===grant.before[p],'METADATA_BASE')
   else if(p!==P.manifest)ensure(m.files.filter(f=>f.path===p&&f.sha256===grant.before[p]).length===1,'FILE_BASE')
   decoded.set(p,bytes)
  }
  ensure(grant.before[P.manifest]===x.base&&grant.before[P.pair]===H(pair)&&scope.files[P.manifest]===x.target,'BASE')
  const rebuilt=decoded.get(P.pair),obj=JSON.parse(rebuilt)
  const inner=JSON.parse(gunzipSync(Buffer.from(obj.gzip,'base64'),{maxOutputLength:16777216}))
  ensure(inner.manifest?.releaseId===x.to&&Array.isArray(inner.files),'PAIR')
  const manifest=decoded.get(P.manifest),next=JSON.parse(manifest)
  ensure(next.releaseId===x.to&&next.environment===P.environment&&next.entry===P.core&&next.files.length===m.files.length,'MANIFEST')
  for(const old of m.files){
   const row=next.files.filter(t=>t.path===old.path),v=decoded.get(old.path)
   ensure(row.length===1&&(v?row[0].sha256===H(v)&&row[0].bytes===v.length:JSON.stringify(row[0])===JSON.stringify(old)),'MANIFEST_SCOPE')
  }
  return {manifest,rebuilt,extra:[...decoded].filter(([p])=>![P.manifest,P.core,P.pair].includes(p))}
 }
 async function prepare(s,content,maintenanceApproval){
  const x=bind(s)
  if(guard===saved.guard||guard==='ed5e7df39ab5a8f0ec5b522fc760d4aa7e8ba6c2')ensure(x.target===saved.target&&x.core===saved.core&&x.pair===saved.pair&&s.nextTree===saved.sub,'ARCHIVE_TARGET')
  ensure(x.key===key&&s.parent===b.parent&&base.prior.manifestHash===x.base&&s.size===content.length&&H(content)===s.payload,'FILE')
  ensure(base.sb.find(v=>v.path===b.from)?.sha===s.oldTree,'OLD_TREE')
  const old=await git('trees/'+s.oldTree+'?recursive=1')
  const files=old.tree.filter(x=>x.type!=='tree').map(x=>[x.path,x.mode,x.type,x.sha]).sort(([a],[b])=>a<b?-1:a>b?1:0)
  ensure(!old.truncated&&old.sha===s.oldTree&&files.length===184&&H(JSON.stringify(files))===s.baseTree,'OLD_TREE')
  const [mb,pair]=await Promise.all([P.manifest,P.pair].map(n=>read(files.find(x=>x[0]===n)[3])))
  const m=JSON.parse(mb),check=(p,bytes)=>{const r=m.files.find(x=>x.path===p);ensure(r?.bytes===bytes.length&&r.sha256===H(bytes),'BASE_BYTES')}
  ensure(H(mb)===x.base&&m.releaseId===x.from&&m.environment==='sandbox'&&m.entry===P.core&&m.files.length===178,'MANIFEST')
  check(P.pair,pair)
  const gzip=Buffer.from(JSON.parse(pair).gzip,'base64'),header=Buffer.from(s.header,'base64'),trailer=Buffer.from(s.trailer,'base64')
  ensure(header.length<=gzip.length-8&&trailer.length===8,'PAIR')
  header.copy(gzip);trailer.copy(gzip,gzip.length-8)
  let packed=Buffer.from(JSON.stringify({gzip:gzip.toString('base64')}))
  const core=gunzipSync(Buffer.from(content,'base64'),{maxOutputLength:s.coreBytes})
  let extra=[]
  let prepared
  if(stageOnly){
   prepared=await prepareFull(s,x,maintenanceApproval,files,m,pair,core);extra=prepared.extra;packed=prepared.rebuilt
  }else if(Object.hasOwn(s,'maintenance')){
   const delta=maintenanceDelta(s,x,maintenanceApproval,files,m,core,pair,packed)
   packed=delta.rebuilt;extra=delta.extra
  }
  ensure(core.length===s.coreBytes&&H(core)===s.after&&H(packed)===s.paired&&core.includes("const SITE_VERSION = '"+x.to+"';"),'HASH')
  for(const [p,bytes] of [[P.core,core],[P.pair,packed],...extra]){
   if(stageOnly&&p==='candidates/modules/workforce/0.1.0-alpha.43/.leaves-update.json')continue;const hits=m.files.filter(v=>v.path===p);ensure(hits.length===1,'PATH')
   Object.assign(hits[0],{sha256:H(bytes),bytes:bytes.length})
  }
  m.releaseId=x.to
  const manifest=prepared?.manifest??json(m)
  ensure(manifest.length===s.manifestBytes&&H(manifest)===x.target,'TARGET')
  const blobs=[core,packed,manifest],edits=[P.core,P.pair,P.manifest].map((p,i)=>file(p,blob(blobs[i])))
  for(const [p,v] of extra)edits.push(file(p,blob(v)))
  for(const item of edits)files.find(v=>v[0]===item.path)[3]=item.sha
  ensure(H(JSON.stringify(files))===s.targetTree,'TREE')
  const sb=tree([...base.sb,{path:x.to,sha:s.nextTree,mode:'040000',type:'tree'}].sort((a,b)=>Buffer.compare(Buffer.from(a.path+(a.type==='tree'?'/':'')),Buffer.from(b.path+(b.type==='tree'?'/':'')))))
  stageTree=swap(base.a,'site-releases',swap(base.releases,'sandbox',sb))
  const treeEdits=edits.map((e,i)=>i<3?e:{path:e.path,type:e.type,mode:e.mode,content:extra[i-3][1].toString()})
  let caseFile
  if(stageOnly){
   const branch=async(t,n)=>rows(await find(t,n))
   const gitHub=await find(root,'.github'),maintenance=await find(gitHub,'maintenance'),clean=await find(maintenance,'clean-cutover')
   const items=await rows(clean)
   ensure(!items.some(o=>o.path==='first-case.json'),'OCCUPIED')
   const current={schema:1,environment:'sandbox',releaseId:x.to,entry:entry(x.to),manifestHash:x.target,
     previousRootSha:base.home,previousReleaseId:x.from,history:base.prior.history.slice(-49)}
   const bytes=json({job:b.job,parent:b.parent,prepare:run,spec:x.digest,
    base:{releaseId:x.from,manifestHash:x.base,revision:x.revision},
    target:{releaseId:x.to,manifestHash:x.target,revision:x.revision+1},current})
   const order=o=>Buffer.from(o.path+(o.type==='tree'?'/':''))
   const next=tree([...items,file('first-case.json',blob(bytes))].sort((a,b)=>Buffer.compare(order(a),order(b))))
   const updated=swap(await rows(gitHub),'maintenance',swap(await rows(maintenance),'clean-cutover',next))
   stageTree=swap(base.a.map(o=>o.path==='.github'?{...o,sha:updated}:o),'site-releases',swap(base.releases,'sandbox',sb))
   caseFile={path:'.github/maintenance/clean-cutover/first-case.json',mode:'100644',type:'blob',content:bytes.toString()}
  }
  const {auditWrite}=await import('./delivery.mjs')
  auditWrite({head,run,job:b.job,s,edits:[[P.core,core],[P.pair,packed],[P.manifest,manifest],...extra],current:base.prior,stageOnly})
  return {blobs,edits,s,x,treeEdits,caseFile}
 }
 async function pointer(){
  const {prior,home}=base
  // The entry must be unchanged. This commit only mirrors an existing Router selection.
  ensure(H(await read(home))==='150fe54a1691d131c9e02a264245e4002a4aa54db175c603749647b172baac50','ENTRY')
  const previousCommit=finish?source.stage:main,base_tree=finish||continuation?installTree:stageTree
  const record=json({schema:1,environment:'sandbox',releaseId:b.to,entry:entry(b.to),manifestHash:art.x.target,
   operationId:H(b.job+'/'+previousCommit),previousRootSha:home,previousCommit,previousReleaseId:b.from,
   createdAt:at,history:[...prior.history.slice(-49),{operation:'publish',releaseId:b.to,previousCommit,createdAt:at}]})
  publicPointer=JSON.parse(record)
 const t=await rows(base_tree)
  activeTree=tree(t.map(v=>({...v,sha:v.path==='site-publishing'?tree([file('current.json',blob(record))]):v.sha})))
  return {base_tree,tree:[{path:P.current,mode:'100644',type:'blob',content:record.toString()}]}
 }
 await stable()

 for(let i=finish||continuation?9:0;i<(stageOnly?9:slots.length);i++){
  let msg
  while(Date.now()<end){
   msg=(await exchange({...(retained?.dynamic?{parent:b.parent}:{}),action:'take',key})).command
   if(msg)break
   await sleep((!stageOnly&&!finish&&(i===0||i===9))?4000:1250)
  }
  ensure(msg,'EXPIRED')
  const {digest,command:c}=msg
  ensure(H(JSON.stringify(c))===digest&&c.job===b.job&&c.key===key&&c.runner===run&&c.slot===slots[i]&&
   c.parent===b.parent&&c.repo===P.repo&&c.branch==='main'&&c.guard===lock&&c.head===main,'BOUND')
  const kind=i<9?'stage':'activate'
  const ready=()=>ensure(Number.isSafeInteger(c.until)&&Date.now()<Math.min(end,c.until)&&c.until-Date.now()<=120000,'EXPIRED')
  ready()
  const post=async(path,body,expected)=>{
   ready()
   const result=await git(path,'POST',body)
   ensure(oid(result.sha)&&(!expected||result.sha===expected),'OBJECT')
   if(path==='commits')ensure(result.tree.sha===body.tree&&result.parents.map(x=>x.sha).join()===body.parents.join()&&result.message===body.message,'COMMIT')
   return result.sha
  }
  if(i===0||i===9){
   await stable()
   nonce=c.nonce;at=c.at;previous=lock
   ensure(typeof nonce==='string'&&/^[a-f0-9-]{36}$/.test(nonce)&&new Date(at).toISOString()===at,'ID')
  }
  let sha
  if(stageOnly)ensure(c.maintenanceStage===true,"HOLD")
  if(i===0){
   art=await prepare(c.spec,c.content,c.maintenanceApproval)
   await stable();ready()
  }
  if(continuation&&i===9){
   const s=c.spec,x=bind(s)
   if(retained.dynamic){
    ensure(validRun(c.preparation)&&c.preparation!==run&&hex(c.prefix)&&hex(c.principal),'RECEIPT')
    const locate=async path=>{let node=retained.dir;for(const part of path.split('/'))node=await find(node,part);return node}
    const files=await Promise.all([P.core,P.pair,P.manifest].map(locate))
    retained.prefix=[...files,retained.dir,retained.root,retained.stage,retained.guard,retained.guard,retained.stage]
    ensure(c.prefix===H(JSON.stringify(retained.prefix)),'RECEIPT')
    retained.run=c.preparation
   }
   ensure(c.preparation===retained.run&&c.source===retained.stage&&c.install===head&&!s.maintenance&&
    x.key===key&&x.job===b.job&&s.parent===b.parent&&x.base===base.prior.manifestHash&&
    s.nextTree===retained.dir&&base.sb.find(t=>t.path===b.from)?.sha===s.oldTree,'FILE')
   const blobs=await Promise.all(retained.prefix.slice(0,3).map(read))
   ensure(blobs.every((buf,j)=>H(buf)===[x.core,x.pair,x.target][j]),'TREE')
   stageSha=head
   art={s,x,blobs}
   await stable();ready()
  }
  if(finish&&i===9){
   ensure(c.spec?.maintenance&&c.maintenanceApproval,'NO_OWNER_BINDING')
   art=await prepare(c.spec,c.content,c.maintenanceApproval)
   ensure(stageTree===source.tree,'TREE')
   await stable()
  }
  if(i<3)sha=await post('blobs',{encoding:'base64',content:art.blobs[i].toString('base64')},art.edits[i].sha)
  else if(i===3)sha=await post('trees',{base_tree:art.s.oldTree,tree:art.treeEdits},art.s.nextTree)
  else if(i===4)sha=await post('trees',{base_tree:root,tree:[{path:dir(b.to).slice(0,-1),mode:'040000',type:'tree',sha:art.s.nextTree},...(stageOnly?[art.caseFile]:[])]},stageTree)
  else if(i===9){const change=await pointer();sha=await post('trees',change,activeTree)}
  else if(i===5||i===10){
   await stable()
   sha=release=await post('commits',{tree:i===5?stageTree:activeTree,parents:[main],message:b.job+' '+kind+' '+nonce})
  }else if(i===6||i===11){
   ensure(c.release===release&&hex(c.mac),'RECEIPT')
   sha=claim=await post('commits',{tree:P.guardTree,parents:[previous,release],message:'SB37 '+JSON.stringify([kind,main,release,at,nonce,c.mac])})
  }else{
   const isGuard=i===7||i===12,branch=isGuard?P.guard:'main',expected=isGuard?claim:release
   ensure(c.next===expected,'REF')
   await stable();ready()
   const patch=()=>git('refs/heads/'+branch,'PATCH',{sha:expected,force:false})
   let r
   try { r=await patch() }
   catch(err){
    if(i===13&&err?.message==='MIRROR_REF_CONFLICT'){
     // One explicit 409 only. Reconcile this exact non-force mirror on
     // the same approved worker. No object creation or Router write.
     const current=await ref('main')
     ensure(await ref(P.guard)===lock,'SHIFT')
     if(current!==expected){
      ensure(current===main,'SHIFT')
      await stable();ready()
      try{r=await patch()}catch(e){if(!['TimeoutError','AbortError','TypeError'].includes(e?.name))throw e}
     }
    }else if(!['TimeoutError','AbortError','TypeError'].includes(err?.name))throw err
   }
   if(r)ensure(r.ref==='refs/heads/'+branch&&r.object?.type==='commit'&&r.object.sha===expected,'REF')
   await moved(branch,expected,isGuard?lock:main)
   ready()
   if(isGuard)lock=expected;else main=expected
   sha=expected
  }
  await exchange({...(retained?.dynamic?{parent:b.parent}:{}),action:'ack',key,slot:c.slot,digest,sha})
  if(!stageOnly&&!finish&&(i===8||i===13)){
   ensure(!art.s.maintenance&&typeof deliver==='function'&&(!continuation||i===13),'HOLD')
   if(i===8)stageSha=main
   await stable()
   const delivered=await deliver({...(retained?.dynamic?{resume:{prefix:retained.prefix,digest:H(JSON.stringify(retained.prefix)),preparation:retained.run}}:{}),kind:i===8?'ordinary-stage':'ordinary-final',job:b.job,run,head,stageSha,sourceSha:main,current:i===8?base.prior:publicPointer,spec:art.s,blobs:art.blobs})
   await stable()
   if(!continuation)pairCollector.note(delivered,i===8?'ordinary-stage':'ordinary-final',b.job,run,main)
  }
 }
 await stable()
 return {kind:'git-only',job:b.job,run,target:b.to,head:main,guard:lock}
}
async function serveApproved(e,temporary,send=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))){
 const run=e.GITHUB_RUN_ID
 const audience='https://'+P.project+'.supabase.co/functions/v1/leaves-website-publisher/sandbox-core'
 ensure(validRun(run)&&['publish-sandbox','stage-sandbox-maintenance'].includes(e.CHECK_MODE))
 const api='https://api.github.com/repos/'+P.repo+'/'
 async function call(url,auth,method='GET',body){
  const response=await send(url,{method,redirect:'error',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'LEAVES-S52'},signal:AbortSignal.timeout(16000),...(body?{body:JSON.stringify(body)}:{})})
  if(method==='PATCH'&&url===api+'git/refs/heads/main'&&response.status===409)throw Error('MIRROR_REF_CONFLICT')
  ensure(response.status===(method==='POST'?201:200)&&!response.headers.has('link'))
  return response.json()
 }
 ensure(typeof e.GITHUB_TOKEN==='string'&&e.GITHUB_TOKEN.trim().length>0&&e.GITHUB_RUN_ATTEMPT==='1')
 const reviews=await call(api+'actions/runs/'+run+'/approvals',e.GITHUB_TOKEN)
 const a=reviews[0]
 ensure(Array.isArray(reviews)&&reviews.length===1&&a.state==='approved'&&a.user?.id===250059375&&a.user.login===e.GITHUB_ACTOR&&
  a.environments?.length===1&&a.environments[0].id===31826241560&&a.environments[0].name==='leaves-sandbox-publisher')
const git=(path,method='GET',body)=>{
  ensure((method==='GET'&&/^(ref\/heads\/(main|leaves-sandbox-guard-v1)|(trees|blobs|commits)\/[a-f0-9]{40}|trees\/[a-f0-9]{40}\?recursive=1)$/.test(path))||
   (method==='POST'&&['blobs','trees','commits'].includes(path))||
   (method==='PATCH'&&['refs/heads/main','refs/heads/leaves-sandbox-guard-v1'].includes(path)&&body.force===false&&oid(body.sha)))
  return call(api+'git/'+path,temporary,method,body)
 }
 async function exchange(data){
  const proof=await identity(audience)
  ensure(typeof proof==='string'&&proof.length>0,'STOP')
  const resp=await send(audience,{method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),cache:'no-store',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+proof},body:JSON.stringify(data)})
  ensure(resp.status===200,'HOLD')
  return resp.json()
 }
 let jwt,expires=0
 async function identity(aud){
  ensure(aud===audience)
  if(jwt&&Date.now()<expires)return jwt
  const uri=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL)
  ensure(uri.protocol==='https:'&&uri.hostname.endsWith('.actions.githubusercontent.com')&&e.ACTIONS_ID_TOKEN_REQUEST_TOKEN)
  uri.searchParams.set('audience',aud)
  const r=await send(uri.toString(),{headers:{Authorization:'Bearer '+e.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)})
  ensure(r.status===200)
  jwt=(await r.json()).value
  ensure(typeof jwt==='string'&&jwt.length>0)
  expires=Date.now()+90000
  return jwt
 }
const {ordinary}=await import('./delivery.mjs')
const deliver=e.CHECK_MODE==='stage-sandbox-maintenance'?undefined:ordinary(e)
return handleRelease({deliver,key:e.RELEASE_BINDING,head:e.GITHUB_SHA,run,git,exchange,sleep,stageOnly:e.CHECK_MODE==='stage-sandbox-maintenance',resume:false})
}
async function inspectWriter(jwt,initial){
  let temporary
  try {
    const issued=await request(appPath+'/access_tokens',jwt,true)
    requireMatch(issued.status===201,'STOP_ISSUE_UNKNOWN')
    const grant=await issued.json()
    requireMatch(typeof grant?.token==='string'&&grant.token.length>0,'STOP_ISSUE_UNKNOWN')
    temporary=grant.token
    const remaining=Date.parse(grant.expires_at)-Date.now()
    requireMatch(remaining>(e.CHECK_MODE==='publish-sandbox'?2100000:60000) && remaining<=3660000 &&
      same(grant.permissions,{metadata:'read',contents:'write'}) &&
      grant.repository_selection==='selected','STOP_PERMISSION')
    const access=await readOne('/installation/repositories?per_page=2',temporary)
    const r=access?.repositories?.[0]
    requireMatch(access?.total_count===1&&Array.isArray(access.repositories)&&access.repositories.length===1&&
      r?.id===expected.repository_id&&r.full_name===repo&&r.owner?.id===account&&
      r.default_branch==='main'&&r.archived===false&&r.disabled===false,'STOP_SCOPE')
    requireMatch(await confirmInstall(jwt)===initial,'STOP_CHANGED')
    const guard=await readOne(guardPath,temporary)
    const head=await readOne(headPath,temporary)
    requireMatch(guard.ref==='refs/heads/leaves-sandbox-guard-v1'&&guard.object?.type==='commit'&&
      oid(guard.object.sha)&&
      head.ref==='refs/heads/main'&&head.object?.type==='commit'&&head.object.sha===sha,'STOP_CHANGED')
    gitReceipt=await serveApproved(e,temporary)
  } finally {
    if(temporary){
      const revoked=await request('/installation/token',temporary).catch(()=>null)
      temporary=undefined
      requireMatch(revoked?.status===204,'STOP_REVOKE_UNKNOWN')
    }
  }
}
async function check(jwt){
  const a=await readOne('/app',jwt)
  requireMatch(a?.id===expected.app_id&&a.slug===slug&&a.owner?.id===account&&
    a.owner.login===login&&a.owner.type==='User'&&same(a.permissions,{metadata:'read',contents:'write'})&&
    (a.installations_count===undefined||a.installations_count===1),'STOP_APP')
  const initial=await confirmInstall(jwt)
  let token
  try {
    const reply=await request(appPath+'/access_tokens',jwt)
    requireMatch(reply.status===201,'STOP_ISSUE_UNKNOWN')
    const t=await reply.json()
    requireMatch(typeof t?.token==='string'&&t.token.length>0,'STOP_ISSUE_UNKNOWN')
    token=t.token
    requireMatch(same(t.permissions,{metadata:'read'})&&t.repository_selection==='selected','STOP_PERMISSION')
    const access=await readOne('/installation/repositories?per_page=2',token)
    const r=access?.repositories?.[0]
    requireMatch(access?.total_count===1&&Array.isArray(access.repositories)&&access.repositories.length===1&&
      r?.id===expected.repository_id&&r.full_name===repo&&r.owner?.id===account&&
      r.default_branch==='main'&&r.archived===false&&r.disabled===false,'STOP_SCOPE')
  } finally {
    if(token){
      const cleaned=await request('/installation/token',token).catch(()=>null)
      token=undefined
      requireMatch(cleaned?.status===204,'STOP_REVOKE_UNKNOWN')
    }
  }
  requireMatch(await confirmInstall(jwt)===initial,'STOP_CHANGED')
  if(['publish-sandbox','stage-sandbox-maintenance'].includes(e.CHECK_MODE)){
    await inspectWriter(jwt,initial)
  }
}
// Only fixed diagnostics may reach log output. Never relay errors or returned data.
try {
  requireMatch(['publish-sandbox','stage-sandbox-maintenance'].includes(e.CHECK_MODE),'STOP_SCOPE')
  await check(signedIdentity())

  console.log(JSON.stringify(gitReceipt));console.log('GIT_RECEIPTS_CONFIRMED | GRANT_REVOKED | CHECK_ROUTE_AND_PAGES_SEPARATELY')
  const pageLine=pairCollector.line(gitReceipt)
  if(pageLine)console.log(pageLine)
}catch(err){
  const reasons=['STOP_SIGNER','STOP_SIGNER_MISMATCH','STOP_APP','STOP_INSTALL','STOP_PERMISSION','STOP_SCOPE',
    'STOP_ISSUE_UNKNOWN','STOP_REVOKE_UNKNOWN','STOP_CHANGED','STOP_UNCONFIRMED']
  console.log(reasons.includes(err?.message)||['REF_WAIT','SHIFT','HASH','TREE','FILE','OLD_TREE','BLOB','BASE','PAIR','TARGET','EXPIRED','REF','OBJECT','BOUND','RECEIPT','ENTRY','HOLD'].includes(err?.message)?err.message:'STOP_UNCONFIRMED')
  process.exitCode=1
}
