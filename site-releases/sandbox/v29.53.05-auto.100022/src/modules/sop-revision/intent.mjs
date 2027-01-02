const documentWord=/s\s*o\s*p|作業(?:規章|規範|流程|手冊)|公司(?:規定|規範|手冊|制度)|組織架構|人員名冊|成員名單|公司成員修改|第[一二三四五六七八九十百零\d]+[章節]/i;
const editWord=/修[訂改該正]|更正|改[成為掉]|變更|更新|調整|補[入上充進]|增[列加補訂修]|新增|加入|加[進入上到]|[刪移]除|拿掉|取消這條|列入|應(?:該)?(?:要)?改|寫[進入]|換成|訂為/;
// Colloquial verbs are only write intents in an explicit SOP text request.
const sopText=/s\s*o\s*p.{0,24}(?:內文|原文|條文|名單|名冊|組織架構)/i;
const colloquialEdit=/刪掉|移掉|加\s*(?:[一二兩三四五六七八九十\d]+\s*)?(?:個|位|名|筆|條)?\s*(?:名字|姓名)/;
const editLead=/^(?:請\s*|麻煩\s*|幫我\s*|請幫我\s*)?(?:把|將|從|在|刪掉|移掉|加|s\s*o\s*p)/i;
const noEditLead=/^(?:(?:請(?:幫我)?|麻煩|幫我)\s*)?(?:不要|不用|別|先不|無須|不必|請勿)|^(?:[「『“"](?:請|幫我|麻煩|把|將|從|在|刪|移|加)[^」』”"]*[」』”"][。!?]?\s*$|(?:(?:請|幫我)?(?:例如|範例|引用|轉述)|(?:他|她|同事|主管)(?:剛剛)?說)\s*[:,]?\s*[「『“"])/;
const delimiters=new Map([['「','」'],['『','』'],['“','”'],['‘','’'],['"','"'],["'","'"],['《','》'],['〈','〉'],['\x60','\x60']]);
const closers=new Set(delimiters.values());
function outsideQuotations(text,marker=' '){
 const expected=[];
 let outside='';
 for(const ch of text){
  if(expected.length&&ch===expected.at(-1)){expected.pop();outside+=' ';continue;}
  if(delimiters.has(ch)){outside+=expected.length?' ':marker;expected.push(delimiters.get(ch));continue;}
  if(closers.has(ch))return null;
  outside+=expected.length?' '.repeat(ch.length):ch;
 }
 return expected.length?null:outside;
}
const retrieval=/引用|引述|摘錄|找出|列出|貼出|貼給我|貼(?:上)?原(?:文|句)|原樣|逐字/;
const reported=/提到|寫著|寫道|原(?:文|句)(?:如下|是|為|[：:])/;
function readRequest(raw,outside){
 if(outside===null)return true;
 const quoted=raw!==outside;
 if(retrieval.test(outside)&&(quoted||/原文|條文|原句|那一?[行句段]|引用|引述|摘錄/.test(outside)))return true;
 if(!quoted)return reported.test(outside);
 // Without an explicit external instruction, even an armed source stays read-only.
 if(noEditLead.test(raw)||/請問|如何|怎麼|不要|不必|請勿/.test(outside))return true;
 const instruction=outsideQuotations(raw,'\uFFFC').trim();
 const directive=/^(?:(?:麻煩|請)(?:幫我)?|幫我)?\s*(?:把|將|從|在|新增|加入|移除|刪除|修改|換成|改成|補上|加上)/;
 if(!directive.test(instruction))return true;
 // Require an operative verb at a quoted argument or at the end of its clause.
 const quotedOperand=/(?:刪掉|移掉|拿掉|移除|刪除|新增|加入|加上|補上|修改|改成|換成)\s*\uFFFC\s*(?=$|[，,。.!！；;]|(?:並|再|然後))/;
 const quotedSubject=/\uFFFC\s*(?:的(?:姓名|名字|那一行|那句))?\s*(?:刪掉|移掉|拿掉|移除|刪除)\s*(?=$|[，,。.!！；;])/;
 return !quotedOperand.test(instruction)&&!quotedSubject.test(instruction);
}
const pointing=/剛[才剛]|這[一個項條段裡句處]|那[一個項條段句裡處]|上(?:一[段條個則]|面)|前一(?:段|條)|原文|名單|漏[了掉]|少了|應該是|才對|要改/;
const personnel=/(?:建[立置]|開通|停用|新增|刪除|修改|調整|變更|給予|開一個).{0,16}(?:帳[號戶]|登入身分|通行碼|管理權限|系統權限)|(?:帳[號戶]|通行碼|系統權限).{0,16}(?:建[立置]|停用|修改|改成|改為|開通)/;
const readOnly=/^(?:請問|我想知道|告訴我|請說明|請解釋)?\s*(?:我要|我們要|同事要|可以)?(?:怎[麼樣]|如何|什麼人|誰(?:可以|能)|哪裡可以)|(?:有沒有|能不能|是否可以|可不可以|可否|可以).{0,12}(?:修改|新增|編輯).{0,18}(?:嗎|呢|[?？])\s*$|(?:有哪些改動|修改了什麼|最後修改|誰修改|何時修改|差在哪|怎麼規定)/;
const responseOnly=/(?:回答|回覆|答案|剛剛那段|上面的說明|這段話).{0,15}(?:寫短|短一點|精簡|白話|改寫|重講|重寫|改成表格|列點|口語)|(?:改寫|簡化|縮短|摘要|重寫|精簡|白話).{0,9}(?:回答|回覆|答案|剛剛那段)|(?:幫我改|改成).{0,3}(?:一句話|白話|表格|條列)/;
const operational=/進度表|工時|時數|月報表|報價單|試算表|專案建檔|建立專案|修改案件|排班|新增案件/;
const revisionNoun='修[訂改該正]|增補|編輯|變更|更新|改版|提案|草稿|送審|審核|採納|發[布佈]|版本|還原';
const sopDocument='(?:s\\s*o\\s*p|(?:作業|公司)手冊)';
const revisionSubject=new RegExp(sopDocument+'\\s*(?:的|要|在網站上|本身)?\\s*(?:(?:要)?(?:怎[麼樣]|如何|能不能|可不可以)\\s*)?(?:改(?:[呢嗎？?]|$)|'+revisionNoun+')|(?:改|'+revisionNoun+')\\s*(?:這份|公司(?:的)?|我們的)?\\s*'+sopDocument,'i');
const workflowQuestion=/怎[麼樣]|如何|為何|為什麼|運作|操作(?:方式|方法|步驟|說明)|流程(?:說明|是什麼|為何|[？?]|$)|方式(?:為何|是什麼|[？?]|$)|教我|教學|誰(?:來|會|能|可以|負責)|哪(?:裡|個窗口)|什麼時候|什麼意思|會(?:發生|直接|自動|不會)|需要(?:誰|審核|主管|確認|經過誰)|有(?:什麼|哪些)步驟|(?:能不能|可不可以|是否可以|可以).*(?:嗎|[？?])$/;
const requestedWording=/(?:改[成為]|換成|訂為|新增[：:]|補(?:入|上|充)[：:]|修改[：:])\s*[^？?。!！\s]|(?:[，,。；;\n]|^)\s*(?:請|麻煩|幫我)(?:幫我)?\s*(?:把|將|在.{1,35}(?:新增|補上)|新增|修正|更新為)\s*\S/;
const feedback=/^(?:(?:但(?:是)?|可是|欸)[，,\s]*)?(?:(?:你|AI)?(?:剛[才剛])?(?:怎麼|為什麼)(?:會)?(?:這樣)?(?:回答|回覆|回我|答)|(?:你(?:的)?|AI(?:的)?|剛[才剛](?:的)?|上[一面](?:則|段)?(?:的)?|這(?:個|則|段))?\s*(?:回答|回覆|答案|答覆).{0,15}(?:怪|奇怪|答非所問|錯|不對|沒回答|怎麼來)|(?:我)?(?:怎麼|怎|總)?(?:感覺|覺得)(?:剛[才剛]|上面|這段|你)?(?:的)?(?:回答|回覆|答案|答覆)?.{0,8}(?:怪|不對|答非所問)|(?:(?:你|剛[才剛]|上面)?(?:說|回|答)的|這段|上面那段).{0,10}(?:怪|不對|答非所問)|(?:你)?(?:答非所問|會錯意)|(?:請)?(?:重新|再)(?:回答|說明|解釋)(?:一遍|一次|剛[才剛]的問題|前一題)?\s*[。！!？?]*$)/i;
function clean(input){return String(input||'').trim().normalize('NFKC');}
export function sopConversationKind(input,previous=null){
 const t=clean(input);
 if(!t||requestedWording.test(t))return null;
 if(feedback.test(t))return 'feedback';
 const relative=previous==='workflow'&&!operational.test(t)&&!/帳號|報表|通行碼|薪資/.test(t)&&/提案|草稿|送(?:審|出)|審核|發[布佈]|還原|看差異/.test(t);
 if((revisionSubject.test(t)||relative)&&(workflowQuestion.test(t)||relative&&/[呢嗎？?][。？?]*$/.test(t)))return 'workflow';
 return null;
}

const operation='(?:移除|刪除|刪掉|移掉|拿掉|新增|加入|加上|補上|補充|更新|修訂|修改|更正|改成|改為|換成|加(?:一個)?名字)';
const leadingOperation=new RegExp('^'+operation+'\\s*\\S');
// An unquoted name is one short literal, not a relative clause describing an edit.
const operand=String.raw`(?:\uFFFC|(?:(?![的是哪嗎呢])[\p{L}\p{N}·_-]){1,16})`;
const roleOperation=new RegExp('^[\\p{L}]{1,8}'+operation+operand+'$','u');
const scopedOperation=new RegExp('^(?:在|從|將|把).+?(?:名單|名冊|內文|原文|條文|組織架構|手冊|SOP)\\s*'+operation+'\\s*'+operand+'$','iu');
const disposal=/^(?:把|將).+(?:移除|刪除|刪掉|移掉|拿掉)$|^(?:把|將).+(?:改成|改為|換成)\s*\S/;
function explicitRevision(input){
 const outside=outsideQuotations(input,'\uFFFC');
 if(outside===null||readRequest(input,outsideQuotations(input)))return false;
 const text=outside.trim().replace(/[。！!]+$/,'');
 if(!text||/不要|不用|先別|請勿|[?？]|哪[一個句段條裡]|哪裡|什麼|是否|怎麼|如何|嗎|(?:的|之)(?:流程|定義|步驟|意思|紀錄|說明)|已經|目前是/.test(text))return false;
 const clauses=text.split(/[，,、；;]/).map(part=>part.trim());
 const head=clauses.shift();
 const first=head.replace(/^(?:請(?:幫我)?|麻煩(?:幫我)?|幫我)\s*/,'');
 const requested=first!==head;
 // Bare operation nouns are not commands. Require an imperative construction,
 // an explicit request, or a direct SOP/personnel object after the operation.
 const direct=leadingOperation.test(first)&&(requested||clauses.length>0||/^新增(?:同事|成員|員工)/.test(first));
 if(!direct&&!scopedOperation.test(first)&&!disposal.test(first))return false;
 return clauses.every(part=>leadingOperation.test(part.replace(/^(?:再|並且|並|然後)\s*/,''))||roleOperation.test(part));
}

export function revisionIntent(input,{source=false,draft=false,armed=false}={}) {
 const raw=clean(input);
 if(!raw||raw.length>4000||raw.startsWith('/'))return 'normal';
 const t=outsideQuotations(raw);
 if(readRequest(raw,t)||sopConversationKind(t))return 'normal';
 if(/^(?:查看|看看|開啟|打開|列出|查詢|我的|有哪些)?\s*(?:(?:SOP\s*)?(?:待審(?:核)?|待處理|我的)(?:的)?\s*(?:SOP\s*)?(?:修訂)?提案|SOP\s*提案(?:清單|列表|進度|狀態))[。?!\s]*$/i.test(t))return 'inbox';
 if(/(?:SOP|手冊).{0,8}(?:修訂歷[程史]|版本紀錄|版本歷史|版本記錄|還原版本)|(?:查看|查詢|還原).{0,6}SOP\s*(?:版本|歷史)/i.test(t))return 'history';
 if(draft&&/^(?:先不改了|取消(?:這個|這次|目前的)?(?:修訂|草稿)?|放棄草稿|結束修訂)[。!\s]*$/.test(t))return 'cancel';
 if(!explicitRevision(raw))return 'normal';
 if(noEditLead.test(t))return 'normal';
 if(sopText.test(t)&&/^(?:請問|可以|能不能|能否|可不可以|可否|是否可以)/.test(t)&&/(?:嗎|呢|[?？])[。]?$/.test(t))return 'normal';
 if(/(?:不要|不用|別|先不|無須)(?:幫我)?(?:修改|更新|修訂|變更|新增)\s*(?:公司)?\s*SOP/i.test(t))return 'normal';
 const doc=documentWord.test(t);
 const colloquial=sopText.test(t)&&editLead.test(t)&&colloquialEdit.test(t)&&!/(?:嗎|呢|[?？])[。]?$/.test(t);
 const edit=editWord.test(t)||colloquial;
 if((readOnly.test(t)||/怎[麼樣]|如何|為什麼|該(?:填|寫|做|準備)什麼|填什麼|哪(?:個|些)(?:欄位|文件|資料)/.test(t))&&!requestedWording.test(t))return 'normal';
 if(responseOnly.test(t)&&!/(?:正式|寫入|更新|修改|修訂)\s*SOP|SOP\s*(?:原文|條文)/i.test(t))return 'normal';
 if(personnel.test(t))return doc&&edit?'ambiguous':'normal';
 if(edit&&(doc||armed||draft))return 'edit';
 if(doc&&/(?:漏了|少了|寫錯|有誤|應該是|才對)/.test(t))return 'edit';
 if(operational.test(t)&&!doc)return 'normal';
 if(source&&((edit&&pointing.test(t))||/漏了|寫錯|有誤|才對|應該(?:是|為)|也(?:要)?加(?:入|上)/.test(t)))return 'edit';
 if(edit&&/設計師|成員|同事|職稱|同仁|主管|員工|工程師|會計/.test(t))return source||draft?'edit':'ambiguous';
 if(draft&&!/^(?:請問|查詢|請查|列出|誰|哪些|幾個|告訴我)|[?？]$/.test(t)&&(/^(?:好[，,、 ]*(?:再|也|還|補)|另外|再|改|保留|只|也|補|同時|應|換|調整|用|放在|第|寫|請把|剛|原來|維持|取消|是指|我指|我的意思)/.test(t)||edit||pointing.test(t)))return 'edit';
 if(edit&&/(?:流程|章節|條文|規範|作業手冊|這條規定)/.test(t))return 'edit';
 // Indirect corrections go to the model with conversation context.
 if(!/[?？]$|誰|哪些|幾個|為什麼|是什麼|想了解|請介紹/.test(t)&&
   (doc||source||draft||/手冊|規則|名冊|這段|那段|作業規定/.test(t))&&
   /跟現況|與現況|已過時|過時了|早就|現行做法|現在(?:都|是|已)|漏寫|漏列|應列|對不上|還停在|已經改|應納入|還沒寫|還少|其實|另外一款|新版規定|這樣才準|不再適用|漏掉了|才是|以後(?:都|要)|從下.{0,4}起/.test(t))return 'interpret';
 if(armed&&!/^(?:請問|為什麼|誰|哪|幾|查詢|列出|回報錯誤)|[?？]$/.test(t))return 'interpret';
 return 'normal';
}
export function usesRevisionReference(input){
 const t=clean(input);
 return /(?:這|那)[一個項條段句處]\s*(?:公司\s*)?SOP/i.test(t)||pointing.test(t)&&!documentWord.test(t);
}

export function revisionDraftText(input){
 if(typeof input!=='string')return input;
 const text=outsideQuotations(input);
 if(!/s\s*o\s*p.{0,24}(?:名單|名冊|組織架構)/i.test(text)||revisionIntent(input)!=='edit')return input;
 // Gateway v49 recognizes 移除 when a roster change both removes and adds names.
 const clause=/(?:刪掉|移掉)(?=[^，,。！？；;\n]+[，,；;]\s*(?:再|並(?:且)?|然後)\s*(?:加入|新增|加上|補上))/.exec(text);
 if(!clause||/(?:不要|不用|別|先不|無須|不必|請勿)\s*(?:把|將)?[^，,。！？；;\n]*$/.test(text.slice(0,clause.index)))return input;
 return input.slice(0,clause.index)+'移除'+input.slice(clause.index+clause[0].length);
}

export function citationIntentSignals(raw){
 const outside=outsideQuotations(clean(raw));
 const read=outside===null||readRequest(clean(raw),outside)||responseOnly.test(outside)||sopConversationKind(raw)||
   (/(?:答案|回答|回覆)/.test(outside)&&!documentWord.test(outside));
 return {read:!!read,pointing:usesRevisionReference(raw)};
}
