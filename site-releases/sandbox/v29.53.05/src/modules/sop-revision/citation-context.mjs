export const prompts = {
  requery:'請重新查詢要改的單一條文，再點該回答的「修訂 SOP」。',
  clarify:'你想查現行規定、指出落差，還是提出修訂？',
  target:'你要修改哪一條現行規定？請先明確選定條文。',
  content:'你希望那一條改成什麼完整文字？',
  expired:'這次修訂的來源或授權已失效，請重新選取。',
  denied:'目前無法確認修訂權限。',
};
const query = /^(?:請問|請查|查詢|請說明|為什麼|如何|怎麼|引用|列出)|[？?]$|請原樣|請引用|原文是|同事說|不要改|不用改/;
const other = /進度表|工時|上一答|你的回[答覆]|帳號|報價單/;
const indirect = /跟現況|與現況|不一致|對不上|不這樣做|沒這樣做|早就|不再適用|過時|應該是|漏寫|已經換|要不要調整/;
// A different noun between the demonstrative and the discrepancy changes the subject.
const subject = /(?:(?:剛才|剛剛|上面)(?:引用的|的)?)?[那這](?:一)?[條段句個]\s*/;
const doc = /SOP|作業手冊|這條規定|手冊的條文/i;
const literalEdit = /^(?:(?:請|麻煩)(?:幫我)?|幫我)?(?:把|將)(?:剛才引用的|剛才選的|選定的|這|那)(?:一?[條段])(?:原文)?改(?:成|為)「([^「」\r\n]{1,240})」[。！!]?$/u;
const relativeEdit = /^(?:(?:請|麻煩)(?:幫我)?|幫我)?(?:把|將)(?:剛才引用的|剛才選的|選定的|這|那)(?:一?[條段])(?:原文)?(?:修改|調整|改|修訂)/u;
const exactRef = r=>Number.isSafeInteger(r?.revision)&&r.revision>0&&Array.isArray(r.lines)&&r.lines.length===1&&Number.isSafeInteger(r.lines[0])&&r.lines[0]>0;
export function createCitationContext({identity,authorized,read}){
  let next=[], turn=null;
  function reset(){next=[];turn=null;}
  function begin(question,hasImages=false,limit=Infinity){
    const candidates=next.filter(c=>c.binding===identity()&&c.until>Date.now()&&c.connected());
    reset();
    turn={token:Symbol(),binding:identity(),question:hasImages?'':question,textOnly:!hasImages,until:Math.min(limit,Date.now()+60000),
      candidates:hasImages?[]:candidates};
  }
  function cite(ref,receipt,ui){
    if(!turn||receipt!==turn.token||!turn.textOnly||!live(turn)||!ui.connected())return;
    if(!Number.isSafeInteger(ref?.revision)||ref.revision<1||!Array.isArray(ref.lines)||!ref.lines.length||
      ref.lines.length>24||ref.lines.some(n=>!Number.isSafeInteger(n)||n<1))return;
    const card={...ui,ref:{revision:ref.revision,lines:[...new Set(ref.lines)]},binding:turn.binding,until:turn.until};
    // Consecutive citation answers can both be plausible. Keep an ambiguity witness when bounded.
    next=[...turn.candidates.slice(-1),card];

  }
  function live(t){return turn===t&&t.binding===identity()&&t.until>Date.now()&&authorized();}
  async function verified(t,p){
    if(!live(t)||!p||!p.connected()||p.until<=Date.now()||!exactRef(p.ref))return false;
    try{
      const {sop}=await read();
      return live(t)&&p.connected()&&p.until>Date.now()&&sop?.revision===p.ref.revision&&typeof sop.content==='string'&&
        !!sop.content.split(/\r?\n/)[p.ref.lines[0]-1]?.trim();
    }catch{return false;}
  }
  async function resolveTurn(question,legacy,signals){
    const t=turn;
    if(!t||t.question!==question)return {route:'legacy'};
    const literal=literalEdit.exec(question)?.[1];
    const reference=relativeEdit.test(question)||signals.pointing;
    if(signals.read||other.test(question)&&!doc.test(question)||query.test(question))return {route:legacy==='interpret'||signals.read||other.test(question)?'ordinary':'legacy'};
    const dependent=reference&&!doc.test(question);
    const barePointer=/^(?:剛才|剛剛|上一答)?[這那](?:一)?[條段句][。！! ]*$/.test(question);
    const pointer=subject.exec(question);
    const relative=relativeEdit.test(question)||barePointer||(dependent||pointer)&&legacy==='edit';
    const predicate=pointer?question.slice(pointer[0].length):'';
    const uncertain=pointer?.index===0&&!doc.test(predicate)&&indirect.exec(predicate)?.index===0;
    if(!relative&&!uncertain)return {route:legacy==='interpret'?'ordinary':'legacy'};
    if(!live(t))return {route:'ask',prompt:'denied'};
    const candidates=t.candidates.filter(c=>c.connected()&&c.binding===identity()&&c.until>Date.now());
    const selected=candidates.filter(c=>c.selected());
    const single=selected.length===1?selected[0]:candidates.length===1?candidates[0]:null;
    const p=single&&exactRef(single.ref)?single:null;
    if(!p){
      if(candidates.length)next=candidates;
      if(!candidates.length&&!relative)return {route:'ordinary'};
      return {route:'ask',prompt:'target'};
    }
    if(!await verified(t,p))return live(t)?(p.recovered?{route:'ordinary'}:{route:'ask',prompt:'expired'}):{route:'stop'};
    function ask(prompt){
      next=candidates;
      return {route:'ask',prompt};
    }
    if(relative){
      if(!selected.length)return ask(p.recovered?'requery':'target');
      if(!literal)return ask('content');
      return {route:'bound',reference:p.ref,value:literal,valid:()=>p.selected()&&verified(t,p)};
    }
    return ask('clarify');
  }
  function decide(question,legacy,signals){
    if(!turn||turn.question!==question)return Promise.resolve({route:'legacy'});
    turn.result??=resolveTurn(question,legacy,signals);
    return turn.result;
  }
  return {begin,cite,reset,decide,ticket:()=>turn?.token};
}
export function matchesBoundDraft(draft,bound){
  const changes=draft?.changes;
  return draft?.revision===bound.reference.revision&&Array.isArray(changes)&&changes.length===1&&
    changes[0].op==='replace'&&changes[0].start===bound.reference.lines[0]&&changes[0].end===changes[0].start&&changes[0].after===bound.value;
}
