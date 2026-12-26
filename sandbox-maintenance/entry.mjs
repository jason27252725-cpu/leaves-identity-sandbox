import {createIdentityClient} from './identity-client.mjs'
import {maintain} from './maintain.mjs?mode=inline-confirm'
import {files} from './scope.mjs'
export async function openAdmin(code,fetchImpl=globalThis.fetch){
 const create=()=>createIdentityClient({config:{environment:'sandbox'},fetchImpl})
 const client=create()
 const {person}=await client.login(code,'LEAVES sandbox maintenance')
 const close=()=>client.logout()
 if(person.role!=='owner'||person.environment!=='sandbox'||person.permissions?.['technical.release']!=='company'){await close();throw Error('OWNER')}
 let sent=false
 const api={person:()=>client.snapshot()?.person,publisher:(body,mutation)=>client.service('publisher',body,{mutation})}
 return {close,async ready(run,job){const r=await api.publisher({action:'maintenance-ready',payload:{run,job}},false);return r.ready===true&&r.githubRun===run&&Number.isSafeInteger(r.confirmBy)?r.confirmBy:null},async readPlan(){return api.publisher({action:"maintenance-plan",payload:{}},false)},async submit({spec,stage,sourceRun,githubRun},recheck,confirm,progress){
  if(sent)throw Error('CHECK_ORIGINAL')
  sent=true
  const f=spec?.maintenance?.files
  if(spec?.ids?.[0]!=='sandbox'||!f||Object.keys(f).length!==2||Object.entries(files).some(([p,h])=>f[p]!==h))throw Error('SCOPE')
  return maintain({api,createIdentityClient:create,code:recheck,confirm,progress,spec,stage,sourceRun,githubRun})
 }}
}
