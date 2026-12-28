import path from 'node:path';
const [name,tar]=process.argv.slice(2),out=process.stdout.write.bind(process.stdout);
try {
 if(!/^leaves-(?:ordinary-stage|ordinary-final|cutover)-[1-9][0-9]*-1$/.test(name)||path.basename(tar)!=='artifact.tar')throw Error();
 process.stdout.write=()=>true;process.stderr.write=()=>true;
 const {DefaultArtifactClient}=await import('@actions/artifact');
 const {id,digest}=await new DefaultArtifactClient().uploadArtifact(name,[tar],path.dirname(tar),{retentionDays:1,compressionLevel:0});
 if(!Number.isSafeInteger(id)||id<=0||!/^[a-f0-9]{64}$/.test(digest))throw Error();
 out(JSON.stringify({id:String(id),archiveDigest:digest}));
}catch{process.exitCode=1}