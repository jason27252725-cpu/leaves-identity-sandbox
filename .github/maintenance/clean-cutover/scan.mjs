const core='candidates/core/index.html',check=(ok,c)=>{if(!ok)throw Error(c)};
export function catalog(src) {
  const lines=src.split('\n').filter(x=>x.startsWith('const releaseDocuments='));
  check(lines.length===1,'LIST_COUNT');
  const line=lines[0], docs=JSON.parse(line.slice(line.indexOf('=')+1,line.lastIndexOf(']')+1));
  check(Array.isArray(docs)&&docs.length>3&&line==='const releaseDocuments='+JSON.stringify(docs)+';','LIST_ENCODING');
  const ids=new Set();
  for(const doc of docs){
    check(doc && Object.keys(doc).sort().join('/')==='desc/name/pages/tags'&&typeof doc.desc==='string'&&
      typeof doc.name==='string'&&doc.name.trim()&&Array.isArray(doc.tags)&&Array.isArray(doc.pages)&&
      [...doc.tags,...doc.pages].every(s=>typeof s==='string'),'LIST_SCHEMA');
    const k=doc.name.normalize('NFC').toLowerCase().trim();
    check(!ids.has(k),'DUPLICATE_DOC');ids.add(k);
  }
  return {line,docs};
}
const normalize=t=>t.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff]/gu,'');
const numbers=t=>[...t.normalize('NFKC').matchAll(/(?:^|[^\d])((?:(?:\+?886[- .]?)?0?9\d{2}[- .]?\d{3}[- .]?\d{3}|\(?0\d{1,3}\)?[ \t-]?\d{3,4}[ \t-]?\d{3,4}|[a-zA-Z][12]\d{8}))(?!\d)/gu)]
  .map(m=>m[1].replace(/[^A-Za-z0-9]/g,'').toUpperCase());
const aliases=Array.from({length:11},(_,i)=>'D'+String(i+1).padStart(2,'0'));
const markers=docs=>docs.map((_,i)=>{
  const d=docs[i],p=d.pages.filter(s=>s.trim());
  const phrases=new Set();
  for(const paragraph of p){
    const line=normalize(paragraph);
    if(line.length>=6)phrases.add(line);
    if(line.length>=45)for(let start=0;start<=line.length-45;start+=24)phrases.add(line.slice(start,start+45));
  }
  return {code:aliases[i],tags:JSON.stringify(d.tags),record:JSON.stringify(d),name:normalize(d.name),
    encoded:normalize(encodeURIComponent(d.name)),description:normalize(d.desc),phrases,
    whole:p.map(normalize).filter(x=>x.length>=6),contacts:new Set(p.flatMap(numbers)),pages:p.length,eligible:p.filter(s=>normalize(s).length>=6).length};
});
function sourceTerms(base) {
  const terms=markers(catalog(base.map.get(core).toString()).docs);
  check(terms.length===11,'MISSING_AUDIT_ANCHOR');
  return terms;
}
function matches(t,terms) {
  const decoded=t.replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
                 .replace(/&#(\d{1,6});/g,(_,n)=>String.fromCodePoint(Number(n)));
  const norm=normalize(decoded),details=new Set(numbers(decoded));
  const findings=[];
  for(const s of terms){
    const hit=[];
    if(t.includes(s.record))hit.push('record');
    if(s.tags.length>=18&&t.includes(s.tags))hit.push('tag-list');
    if(norm.includes(s.name)||norm.includes(s.encoded))hit.push('name');
    if(s.description.length>=12&&norm.includes(s.description))hit.push('description');
    if(s.whole.some(q=>norm.includes(q)))hit.push('whole-page');
    else if([...s.phrases].some(q=>norm.includes(q)))hit.push('partial-overlap');
    if([...s.contacts].some(v=>details.has(v)))hit.push('contact-shaped-value');
    if(hit.length)findings.push({code:s.code,hit});
  }
  return findings;
}
// Compare only locally. Do not export identifiers, source text, excerpts or matched offsets.
export function priorMaterialMatcher(base) {
  const terms=sourceTerms(base);
  return text=>matches(text,terms).length!==0;
}
