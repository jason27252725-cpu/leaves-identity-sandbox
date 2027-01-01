export const hours=v=>v==null?'待確認':(v/60).toLocaleString('zh-TW',{maximumFractionDigits:3})+' h';
const ready=new Set(['新增','修改','相同']);
export const canApply=status=>ready.has(status);
const normalizedCode=value=>String(value||'').normalize('NFKC').replace(/\s+/g,'').toUpperCase();

export async function compareReport(api,choice,source,check){
 const {data}=choice;
 if(data.kind==='import'&&(data.employeeId!==api.person().employeeId||!data.name?.trim()||data.name.trim()!==api.person().name?.trim())){
  throw Error('工時明細 A2、B2 的固定 ID 或姓名與登入人員不符。請選擇本人的明細檔。');
 }
 const rows=data.rows.map(({headings,sources,sheetName,...row})=>row);
 const payload=data.kind==='import'?{source,rows,employeeId:data.employeeId,name:api.person().name,month:data.month}:{source,rows};
 async function preview(){
  const result=await api.progress(data.kind+'.preview',payload);check();
  if(result?.ok!==true||!result.signature||!Array.isArray(result.rows)||result.rows.length!==rows.length)throw Error('後端核對資料不完整，請重新比對。');
  return result;
 }
 let result=await preview();
 // Only the server can identify the report owner. Resolve incomplete headings using
 // that person's authorized catalogue, then submit the exact pair for a new signature.
 if(data.legacyMonth){
  const lists=new Map();let enriched=false;
  for(const [i,r] of result.rows.entries()){
   const a=rows[i];
   if(r.status!=='案件待核對'||!r.employeeId||a.business==='internal'||!!a.code===!!a.projectName)continue;
   if(!lists.has(r.employeeId)){
    try{
     const res=await api.progress('projects.list',{employeeId:r.employeeId,assignedOnly:api.person().permissions?.['project.manage']!=='company'});
     check();lists.set(r.employeeId,res.projects||[]);
    }catch(error){check();if(!['FORBIDDEN','SCOPE_FORBIDDEN'].includes(error.code))throw error;lists.set(r.employeeId,[]);}
   }
   const matches=lists.get(r.employeeId).filter(p=>a.code?normalizedCode(p.legacy_code)===normalizedCode(a.code):p.name===a.projectName);
   if(matches.length===1&&matches[0].legacy_code&&matches[0].name){
    Object.assign(a,{code:matches[0].legacy_code,projectName:matches[0].name});enriched=true;
   }
  }
  if(enriched)result=await preview();
 }
 return {result,payload};
}
export function rangeWarnings(context,data,result,payload){
 const warnings=[];
 if(context.employeeId&&(data.employeeId?data.employeeId!==context.employeeId:result.rows.some(x=>x.employeeId!==context.employeeId)))warnings.push('檔案人員與畫面所選人員不同');
 if(context.month&&data.rows.some(x=>(x.date||x.start)?.slice(0,7)!==context.month.slice(0,7)||['year','lifetime'].includes(x.period)))warnings.push('資料超出所選月份');
 if(context.year&&data.rows.some(x=>(x.date||x.start)?.slice(0,4)!==String(context.year)||x.period==='lifetime'))warnings.push('資料超出所選年度');
 if(context.projectCode&&payload.rows.some((x,i)=>x.code!==context.projectCode&&(!context.projectId||(result.rows[i].projectId||x.projectId)!==context.projectId)))warnings.push('案件與畫面選擇不同');
 return warnings;
}
export function nextStep(status,row){
 if(row.headings&&!row.code&&!row.projectName)return '案件標題空白。請在 '+row.headings.join('、')+' 填寫授權案號與案名。若工時分屬多案，請按實際工時拆開後重新選檔。';
 if(status==='案件待核對')return '請在原表填寫此人員可匯入的完整案號與案名，核對指派後重新選檔。';
 if(status==='人員待核對')return '請核對姓名與員工編號，或請授權管理員確認人員對應。';
 if(/核定/.test(status))return '請由有權人員確認核定狀態，再重新比對。';
 if(/重疊|重複/.test(status))return '請核對同期間已登錄工時與檔內重複列。';
 if(/版本|撤銷|識別碼/.test(status))return '請取得最新資料，核對該筆來源後重新比對。';
 return {'新增':'確認後新增','修改':'核對差異後確認','相同':'保留原值'}[status]||'請核對來源，再重新比對。';
}
