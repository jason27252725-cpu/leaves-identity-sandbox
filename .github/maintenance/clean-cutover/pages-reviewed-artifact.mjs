// Offline candidate. This module does not connect to GitHub, Supabase or Pages.
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {verifiedMeshRanges, verifyMeshNotice} from './pages-product-media.mjs';

export const core='candidates/core/index.html';
export const pair='src/modules/runtime/promotion-package.json';
export const manifest='site-manifest.json';
export const pointer='site-publishing/current.json';
export const sha=v=>createHash('sha256').update(v).digest('hex');
const releaseRE=/^v\d+\.\d+\.\d+-auto\.[1-9]\d{5}$/;
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const oid=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const id=v=>typeof v==='string'&&/^[1-9]\d{0,19}$/.test(v);
const entry=v=>'site-releases/sandbox/'+v+'/';
const ensure=(ok,code)=>{if(!ok)throw Error(code)};
const canon=v=>JSON.stringify(v);
const inventory=map=>[...map].map(([path,b])=>({path,bytes:b.length,sha256:sha(b)}))
 .sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
const utf=b=>{
 ensure(Buffer.isBuffer(b)&&b.length<=8500000,'PAGES_ASSET_LIMIT');
 const s=b.toString('utf8');
 ensure(!s.includes('\x00')&&Buffer.from(s).equals(b),'PAGES_MEDIA_REVIEW');
 return s;
};
function safePath(p){
 return typeof p==='string'&&p.length<=230&&/^[a-zA-Z0-9._/-]+$/.test(p)&&
   p.split('/').every(x=>x&&x!=='.'&&x!=='..')&&
   !/(^|\/)(archive|backup|backups|secrets?|debug)(\/|$)|\.(bak|old|orig|offline|zip|tgz|tar|pem|pfx|mp3|pdf|ogg|wav)$/i.test(p);
}
export const reviewedReleaseDigest=files=>sha(canon(inventory(files)));
const moduleReceipt=/^candidates\/modules\/(?:assistant|identity|workforce|quantity|quotation)\/[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?\/\.leaves-update\.json$/;
function verifyRelease(files,m,{embedded=false}={}){
 ensure(m?.schema===1&&m.environment===(embedded?'stable':'sandbox')&&releaseRE.test(m.releaseId)&&
   m.entry===core&&Array.isArray(m.files)&&m.files.length<=1000,'PAGES_MANIFEST');
 const exact=new Set(),seen=new Set();
 for(const f of m.files){
   ensure(safePath(f.path)&&!seen.has(f.path.toLowerCase())&&hex(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0,'PAGES_FILE');
   seen.add(f.path.toLowerCase());exact.add(f.path);
   const b=files.get(f.path);
   ensure(b?.length===f.bytes&&sha(b)===f.sha256,'PAGES_DIGEST');
 }
 ensure(exact.has(core)&&!exact.has(manifest)&&exact.has(pair)!==embedded,'PAGES_SCOPE');
 const extras=[...files.keys()].filter(p=>!exact.has(p)&&(!embedded?p!==manifest:true));
 ensure(extras.length===5&&extras.every(p=>moduleReceipt.test(p))&&
   new Set(extras.map(p=>p.split('/')[2])).size===5,'PAGES_EXTRA_FILE');
 for(const name of extras){
   const r=JSON.parse(utf(files.get(name))), t=r?.package;
   ensure(r?.schemaVersion===1&&t?.module===name.split('/')[2]&&t?.version===name.split('/')[3]&&
     sha(canon(t))===r.packageHash&&Array.isArray(t.files)&&t.files.every(f=>{
       return safePath(f.path)&&files.has(name.replace('.leaves-update.json',f.path))&&
         files.get(name.replace('.leaves-update.json',f.path)).length===f.bytes&&
         sha(files.get(name.replace('.leaves-update.json',f.path)))===f.sha256;
     }),'PAGES_MODULE_RECEIPT');
 }
 return m;
}
function auditText(b,policy,path){
 const s=utf(b);
 // Do not print offending text, a path, a decoded value or a debug attachment.
 ensure(!/\breleaseDocuments\b|github_pat_[A-Za-z0-9_]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?<![a-z])LEAVES_SYNTHETIC_BLOCK_/.test(s),'PAGES_REJECTED_TEXT');
 ensure(!policy.hasPriorMaterial(s),'PAGES_REJECTED_TEXT');
 const verifiedRanges=verifiedMeshRanges(path,b,s);
 for(const m of s.matchAll(/[A-Za-z0-9+/_=-]{1024,}/g)){
   if(verifiedRanges.some(({start,end})=>start<=m.index&&m.index+m[0].length<=end))continue;
   const decoded=Buffer.from(m[0],'base64');
   if(!decoded.includes(0)&&Buffer.from(decoded.toString('utf8')).equals(decoded)){
     const inner=decoded.toString('utf8');
     ensure(!/[A-Za-z0-9+/_=-]{1024,}/.test(inner)&&!/\breleaseDocuments\b|LEAVES_SYNTHETIC_BLOCK_|-----BEGIN [A-Z ]*PRIVATE KEY-----|github_pat_/.test(inner)
       &&!policy.hasPriorMaterial(inner),'PAGES_REJECTED_NESTED');
   }else throw Error('PAGES_MEDIA_REVIEW');
 }
}
function parsePair(b,release,policy){
 const text=utf(b),form=JSON.parse(text);
 ensure(canon(form)===text&&Object.keys(form).join(',')==='gzip'&&typeof form.gzip==='string','PAGES_PAIR');
 const binary=Buffer.from(form.gzip,'base64');
 ensure(binary.toString('base64')===form.gzip,'PAGES_PAIR');
 const textInner=utf(gunzipSync(binary,{maxOutputLength:8388608}));
 const obj=JSON.parse(textInner);
 ensure(canon(obj)===textInner&&Object.keys(obj).sort().join(',')==='files,manifest'&&obj.manifest?.releaseId===release&&
   Array.isArray(obj.files)&&obj.files.length<=1005,'PAGES_PAIR');
 const files=new Map();
 for(const f of obj.files){
   ensure(safePath(f.path)&&!files.has(f.path)&&typeof f.base64==='string','PAGES_PAIR_PATH');
   const b=Buffer.from(f.base64,'base64');
   ensure(b.toString('base64')===f.base64,'PAGES_PAIR');
   files.set(f.path,b);
 }
 verifyRelease(files,obj.manifest,{embedded:true});
 verifyMeshNotice(files);
 for(const [path,b] of files)auditText(b,policy,path);
 return inventory(files);
}
const pointerKeys=new Set(['schema','environment','releaseId','entry','manifestHash','operationId','previousRootSha','previousCommit','previousReleaseId','createdAt','history']);
const timestamp=v=>typeof v==='string'&&v.length<40&&Number.isFinite(Date.parse(v));
// Only the historical prefix from the reviewed sandbox pointer is eligible.
// Entry n-1 binds the last n legacy rows AND the twelve following modern rows.
// Each normal publish drops the oldest row. No legacy entry can be appended.
const historicalSuffixes=[
 'a92e3feb5719e4e2de5c3e5ce59a0fb7b549824342e1acbdb02e715f055d5561',
 '73202f4efaab9254ec7594914922648c6e1de171d72db3226756259d18c2e0ca',
 'dc95d33eb8c5b0717e6ccff8e9c7823df3bbb7386c8928b37fba96caf33cd158',
 'ce126fbcb5f104e017e783ccf4bcf9ffb94994ce62c62ca96f0c7e7aa7e2043c',
 '82c4e73050de6abea5dd928cbad5c989fa3963777d8dc9241fc7f50db55fc83c',
 '0638391a193fba10c3a4cb06616f7eccc9eb36f9e54f2160db89721799056cca',
 '69a2bec80ff96fc91d1b3dce7ff35a500df422cc0bc4381199b6e6e687443a21',
 'aa1acf90cc7d99e3834b7a4cc9ae6a4cbee2560bca2a749bc33e4f7c9ee50059',
 'b8661651069b88b1dbafd3d96afee31a0ab744f358fdef85ded746c0ef448e8b',
 '78d86c46984bfa1b8d8bfe46cb141df1a4623eb1f4dbee88db54714e21841d09',
 'c02ed4e237281edfe0cc3403fbeb7a5a6b7c6936b506631931caa8ae82d9d7fa',
 '317adc49334aedd85fde85680b65f04b08fcf05363021092a6613cdf29be4d61',
 'a0ed918e5723561535f2347cf61ccc7240d26f6693d72c72708783faacc527f6',
 '3c68c2e77f710a39518aff404c4404b5c5d816c9a48965b642c99a49693307f2',
 'a06147e026f8dfafb6b23616bcca2d35d87974055814bf8860ff3fcd9bedbde9',
 'ae815904a07cb768d0ad7146752dcad47e39c1cd0c873d705e06508309502ec9',
 '6b8a927785179fa3f576c15c7c8f5a494e72f8ca43402029e15b2e0bf0340c44',
 'eb486d0d5ca163a3047fc29de3bb2410e13ec230d180a259ddd6ed1bc0d6b447',
 'dfe4e2002b359b0759bda5ce8d69618d0ddc1cc4ffbfadfa9b50f7bfb3ce555b',
 '0d896335508440db14be3d4fc050bb1aabe09be1483bd9954a9b6f5327309880',
 '9f11a0ff2e780fd991e576ab21414663ecda213b2bb1e7938709972b54f959d9',
 '295d1531cb6e2eeee2971bbd1246d00b2f6eb193cf5a12c98fe5688db8b300e1',
 'd89af2b5d40b0daef49beddd71e45d42c61885337cbff225316f13f56daf44d8',
 '4a3a1dbfed50b3dd6a519b2049fc54dace51ec62b2a47ae654e37077c99a3eea',
 'f6f9d36a05706bab49fcc0e03a2e61c8469661be34ad0e4fadf23ebd5ee2a1d5',
 '09fcb4cb583bfa9f819faf4486151637e2ea0521a5a8b5c8b83858dc6815f07c',
 '9384eba3756b47492c1398e78a9933c6d7756d8d454c0cd7e4b215d9fbb6d2d0',
 '6dbf8030adc8ed64a254c0f2be82fc29f7d209e9f935b8d1b843abaa36e1be1a',
 '534f17472778a963acf3e554dedef0c77c130cfd285e1e8f9d604318adceab03',
 '3ae51356bab76037dc0d36ab580dcdf24f171b94325b966dcb0268e5540ecc0d',
 '1132c4076fab10fd1c0002524e2d1a0fdfd882281244ef54136d31d2a52ba46f',
 '18ba12b63ee9eda50940ba5db7a60e9950f654e2e7df035f99ca7c4c281fc2d8',
 '231527b1c8f668f24d264af59e62d9be098ee09e4193c7dcff86a3d77b2fe171',
 '8fa7c8ab5a5ed2f08838ffd9f8ec27e5d96892fdb1eb9b2a15fc9dec0d8fa0c0',
 '6dec22ca61b89aec275c46332f7320f72631a2e643f12c21cb96451e848c1ece',
 'fe271df30e28aef56a7c3763a59544a0a019343be6c1e8302ad0ef179e28e0df',
 '203f4eff3d93d6c5756a50d70979e344684c23ea399519b31d00905f704c9ac5',
 '4ac02f127eed33308f897dc60efe578b8911fb44f5decbfbd2e596b5f9945f44'
];
const historicalRE=/^v\d{2}\.\d{2}\.\d{2}(?:-intake\.\d|-updater\.\d{6})?$/;
function validHistory(rows){
 let n=0;
 for(const [index,h] of rows.entries()){
   if(!h||Object.keys(h).sort().join(',')!=='createdAt,operation,previousCommit,releaseId'||
      h.operation!=='publish'||typeof h.releaseId!=='string'||!oid(h.previousCommit)||!timestamp(h.createdAt))return false;
   if(!releaseRE.test(h.releaseId)){
     if(index!==n||!historicalRE.test(h.releaseId))return false;
     n++;
   }
 }
 return n===0||((rows.length===49||rows.length===50)&&n<=historicalSuffixes.length&&
   sha(canon(rows.slice(0,n+12)))===historicalSuffixes[n-1]);
}
const issued=new WeakMap();
export function createPagesArtifact({home,current,releases,scope},policy){
 ensure(policy?.repository==='jason27252725-cpu/leaves-identity-sandbox'&&typeof policy.hasPriorMaterial==='function'&&
   typeof policy.scopeApproved==='function','PAGES_REVIEW_REQUIRED');
 const {sourceSha,job,run,attempt,kind}=scope??{};
 ensure(policy.scopeApproved(scope)===true&&oid(sourceSha)&&/^[a-z0-9-]{4,100}$/.test(job)&&id(run)&&attempt===1&&
        ['cutover','ordinary-stage','ordinary-final'].includes(kind),'PAGES_SCOPE');
 ensure(current?.schema===1&&current.environment==='sandbox'&&releaseRE.test(current.releaseId)&&hex(current.manifestHash)&&
   current.entry===entry(current.releaseId)+core&&Object.keys(current).every(k=>pointerKeys.has(k))&&
   Array.isArray(current.history)&&current.history.length<=50&&validHistory(current.history)&&
   (current.createdAt===undefined||timestamp(current.createdAt))&&
   (current.previousCommit===undefined||oid(current.previousCommit))&&
   (current.previousRootSha===undefined||oid(current.previousRootSha))&&
   (current.operationId===undefined||hex(current.operationId))&&
   (current.previousReleaseId===undefined||releaseRE.test(current.previousReleaseId))&&
   scope.version===current.releaseId&&scope.manifestHash===current.manifestHash,'PAGES_POINTER');
 const staged=kind==='ordinary-stage';
 ensure(releases instanceof Map&&releases.size===Number(staged)+1&&releases.has(current.releaseId)&&
   (!staged||releaseRE.test(scope.target)&&scope.target>current.releaseId&&releases.has(scope.target)&&hex(scope.targetManifest)),'PAGES_RELEASE_SET');
 const currentBytes=Buffer.from(JSON.stringify(current,null,2)+'\n');
 ensure(scope.homeHash===sha(home)&&scope.pointerHash===sha(currentBytes)&&
   scope.releaseDigests&&Object.keys(scope.releaseDigests).sort().join(',')===[...releases.keys()].sort().join(','),'PAGES_REVIEW_DIGEST');
 const output=new Map([['.nojekyll',Buffer.alloc(0)],['index.html',Buffer.from(home)],[pointer,currentBytes]]);
 const embedded=[];
 for(const [rel,map] of releases){
   ensure(map instanceof Map&&map.has(manifest),'PAGES_MANIFEST');
   ensure(scope.releaseDigests[rel]===reviewedReleaseDigest(map),'PAGES_REVIEW_DIGEST');
   ensure(sha(map.get(manifest))===(rel===current.releaseId?current.manifestHash:scope.targetManifest),'PAGES_MANIFEST');
   const m=verifyRelease(map,JSON.parse(utf(map.get(manifest))));
   ensure(m.releaseId===rel,'PAGES_MANIFEST');
   verifyMeshNotice(map);
   for(const [name,b] of map){
     ensure(safePath(name),'PAGES_PATH');
     if(name===pair)embedded.push({release:rel,files:parsePair(b,rel,policy)});
     else auditText(b,policy,name);
     output.set(entry(rel)+name,Buffer.from(b));
   }
 }
 auditText(output.get('index.html'),policy);
 auditText(output.get(pointer),policy);
 const files=inventory(output);
 const item={schema:1,repository:policy.repository,sourceSha,kind,job,run,attempt,version:current.releaseId,manifestHash:current.manifestHash,files,embedded};
 const digest=sha(canon(item));
 const handle=Object.freeze({digest,summary:()=>JSON.parse(canon(item))});
 issued.set(handle,{output,item,digest,scope:structuredClone(scope)});
 return handle;
}

// Tests and build tooling can export only a branded, reviewed byte snapshot.
// The audit finishes before the upload callback can obtain any bytes.
export function copyReviewedFiles(handle){
 const state=issued.get(handle);
 ensure(state,'PAGES_REVIEW_REQUIRED');
 ensure(sha(canon({...state.item,files:inventory(state.output)}))===state.digest,'PAGES_ARTIFACT_DRIFT');
 return new Map([...state.output].map(([name,b])=>[name,Buffer.from(b)]));
}
export function createPagesDelivery({upload,deploy,journal=new Map()}){
 return async(handle,attestation)=>{
   const verified=issued.get(handle);
   ensure(verified&&attestation?.job===verified.item.job&&attestation.run===verified.item.run&&
     attestation.attempt===verified.item.attempt&&attestation.sourceSha===verified.item.sourceSha&&
     attestation.kind===verified.item.kind&&attestation.digest===verified.digest,'PAGES_ATTESTATION');
   const key=canon([verified.item.job,verified.item.run,verified.item.attempt,verified.item.kind]);
   if(journal.has(key)){
     const prior=journal.get(key);
     ensure(prior.digest===verified.digest,'PAGES_ARTIFACT_CONFLICT');
     return prior;
   }
   const pending={state:'READ_ORIGINAL',digest:verified.digest};
   journal.set(key,pending);
   try{
     const uploaded=await upload(copyReviewedFiles(handle),verified.digest);
     ensure(uploaded?.digest===verified.digest&&id(uploaded.id),'PAGES_ARTIFACT_RECEIPT');
     const result=await deploy({id:uploaded.id,digest:verified.digest,sourceSha:verified.item.sourceSha,
       run:verified.item.run,attempt:verified.item.attempt,job:verified.item.job,kind:verified.item.kind});
     ensure(result?.artifact===uploaded.id&&result.sourceSha===verified.item.sourceSha&&result.digest===verified.digest&&
       result.run===verified.item.run&&result.attempt===verified.item.attempt&&result.ok===true,'PAGES_DEPLOYMENT_RECEIPT');
     Object.assign(pending,{state:'VERIFIED',artifact:uploaded.id,receipt:result});
   }catch{ /* Unknown delivery: only the original evidence can resume. */ }
   return pending;
 };
}

// This call is the pre-upload boundary. The caller only gets fixed diagnostics
// for rejected inputs. No output files or debug package exist until it passes.
export async function gatePagesUpload(input,policy,{authorize,deliver,log=()=>{}}){
 let handle,approval;
 try{
   handle=createPagesArtifact(input,policy);
   approval=await authorize(handle.digest);
   const result=await deliver(handle,approval);
   log(result.state==='VERIFIED'?'PAGES_VERIFIED':'PAGES_READ_ORIGINAL');
   return {state:result.state,result,review:handle.summary()};
 }catch{
   log('PAGES_REJECTED');
   return {state:'REJECTED'};
 }
}
