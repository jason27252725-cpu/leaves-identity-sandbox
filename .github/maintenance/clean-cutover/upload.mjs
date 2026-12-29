// A private worker inherits the Action runtime. No credential in arguments, messages, files or outputs.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {basename} from 'node:path'
const hold=()=>new Error('READ_ORIGINAL')
export async function uploadTar(name,tar){
 const e=process.env, run=e.GITHUB_RUN_ID
 const kinds={window:['window'],'protected-cutover':['cutover'],publishSandbox:e.CHECK_MODE==='publish-sandbox'?['ordinary-stage','ordinary-final']:[]}
 if(!isMainThread||e.GITHUB_RUN_ATTEMPT!=='1'||!/^[1-9][0-9]{0,15}$/.test(run)||basename(tar)!=='artifact.tar'||
    !kinds[e.GITHUB_JOB]?.some(k=>name==='leaves-'+k+'-'+run+'-1'))throw hold()
 return new Promise((resolve,reject)=>{
  let result
  const worker=new Worker(new URL(import.meta.url),{workerData:{name,tar},stdout:true,stderr:true})
  worker.stdout.resume();worker.stderr.resume()
  const timer=setTimeout(()=>{void worker.terminate();reject(hold())},90000)
  worker.on('message',x=>{result=x})
  worker.once('error',()=>reject(hold()))
  worker.once('exit',code=>{
   clearTimeout(timer)
   if(code!==0||!Number.isSafeInteger(result?.id)||result.id<=0||!/^[a-f0-9]{64}$/.test(result.digest))return reject(hold())
   resolve({id:String(result.id),archiveDigest:result.digest})
  })
 })
}
if(!isMainThread){
 // Remove unrelated environment entries before loading any package. Keep only the runner's built-in context and paths.
 const keep=new Set(['PATH','SystemRoot','RUNNER_TEMP','ACTIONS_RUNTIME_TOKEN','ACTIONS_RESULTS_URL','ACTIONS_RUNTIME_URL','GITHUB_RUN_ID','GITHUB_WORKSPACE','GITHUB_REPOSITORY','GITHUB_SERVER_URL','GITHUB_API_URL'])
 for(const k of Object.keys(process.env))if(!keep.has(k))delete process.env[k]
 try{
  const {name,tar}=workerData
  const {dirname}=await import('node:path')
  const {DefaultArtifactClient}=await import('@actions/artifact')
  const {id,digest}=await new DefaultArtifactClient().uploadArtifact(name,[tar],dirname(tar),{retentionDays:1,compressionLevel:0})
  parentPort.postMessage({id,digest})
 }catch{process.exitCode=1}
}
