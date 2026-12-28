import {eventView,recordKey} from './event-model.mjs';

export const groups=Object.freeze({sale:'Fundraiser sales',expense:'Money in and out',task:'Tasks',update:'Updates'});
const paths={sale:'sales',expense:'expenses',task:'tasks',update:'updates'};
const idOk=id=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id);
const money=n=>new Intl.NumberFormat('en-US').format(n)+' ₫';

const guardFields=Object.freeze({
  sale:["date","open","logged"],expense:["kind","amount","date","status","owed","repaid","paymentEvidenceId","paidBy"],
  task:["who","status","due"],update:["date","who","key"]
});
const sourceGuard=(type,d)=>Object.fromEntries(guardFields[type].map(k=>[k,d[k]??null]));
const eventGuard=d=>({name:d.name??null,date:d.date??null,hidden:d.hidden??false});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function createEventRelations({db,sdk,session}){
  const {doc,collection,getDocFromServer,getDocsFromServer,getCountFromServer,query,where,limit,writeBatch,serverTimestamp,waitForPendingWrites}=sdk;
  function actor(type,write=false){
    const user=session();
    if(!user||!user.email||!Object.hasOwn(paths,type)||(type==="expense"&&!user.admin&&!user.finance)||(write&&!user.admin))
      throw Error("This section is unavailable for your role");
    return user;
  }
  function roleSame(type,u,write=false){const current=actor(type,write);if(current.email!==u.email||current.admin!==u.admin||current.finance!==u.finance)throw Error("Your session or role changed");}
  const validSource=d=>!!d&&d.archived!==true&&d.deleted!==true;
  async function verified(ref){
    let snap=await getDocFromServer(ref);
    if(snap.metadata?.hasPendingWrites){
      if(typeof waitForPendingWrites!=="function")throw Error("Readback still pending");
      let timer;try{await Promise.race([waitForPendingWrites(db),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Readback still pending")),4000);})]);}finally{clearTimeout(timer);}
      snap=await getDocFromServer(ref);
      if(snap.metadata?.hasPendingWrites)throw Error("Readback still pending");
    }
    return snap;
  }

  async function list(type,eventId){
    const user=actor(type);
    if(!idOk(eventId))throw Error("Select an existing Calendar event");
    const snap=await getDocsFromServer(query(collection(db,"eventLinksV1"),where("eventId","==",eventId),where("type","==",type),limit(11)));
    if(snap.size>10)return {rows:[],overflow:true};
    const links=snap.docs.map(x=>x.data()),records=[];
    for(const link of links){
      if(!idOk(link.sourceId)||link.type!==type||link.eventId!==eventId)throw Error("Event link changed");
      const item=await getDocFromServer(doc(db,paths[type],link.sourceId));
      if(!item.exists()||!validSource(item.data()))continue;
      const d=item.data(),title={sale:d.name,expense:d.description,task:d.title,update:typeof d.text==="string"?d.text.slice(0,95):null}[type];
      const row={type,id:link.sourceId,title:title||groups[type],kind:d.kind,amount:d.amount,owed:d.owed,repaid:d.repaid,paymentEvidenceId:d.paymentEvidenceId};
      // Never retrieve buyer rows merely to count them, or show counts to a
      // normal member from this new feature. Aggregate read is optional.
      if(type==="sale"&&(user.admin||user.finance)&&typeof getCountFromServer==="function"){
        try{const result=await getCountFromServer(query(collection(db,"orders"),where("sale","==",link.sourceId)));
          const n=result.data().count;if(Number.isSafeInteger(n)&&n>=0)row.count=String(n);
        }catch{/* no invented count; leave absent */}
      }
      records.push(row);
    }
    roleSame(type,user);
    return {rows:records,finance:type==="expense"?eventView(eventId,{records,
      links:links.map(link=>({type:link.type,id:link.sourceId,eventId:link.eventId})),canRead:()=>true}).finance:null};
  }
  async function current(type,sourceId,eventId){
    const u=actor(type);
    if(!idOk(sourceId)||!idOk(eventId))throw Error("Select a saved record and event");
    const [link,source,event]=await Promise.all([getDocFromServer(doc(db,"eventLinksV1",recordKey(type,sourceId))),
      getDocFromServer(doc(db,paths[type],sourceId)),getDocFromServer(doc(db,"events",eventId))]);
    if(!source.exists()||!validSource(source.data())||!event.exists()||event.data().hidden===true)throw Error("Record or event unavailable");
    roleSame(type,u);
    return {changeId:link.exists()?link.data().changeId:null,sourceSnapshot:sourceGuard(type,source.data()),
      targetSnapshot:eventGuard(event.data()),eventId};
  }
  async function setLink(type,sourceId,eventId,expected,reason,evidenceRef=null){
    const u=actor(type,true);
    if(!idOk(sourceId)||(eventId!==null&&!idOk(eventId))||typeof reason!=="string"||!reason.trim()||reason.trim().length>120||
      !expected||typeof expected!=="object"||(type==="expense"&&(typeof evidenceRef!=="string"||!evidenceRef.trim()||evidenceRef.trim().length>120)))
      throw Error("Admin correction and verified reference required");
    const ref=doc(db,"eventLinksV1",recordKey(type,sourceId)),history=doc(collection(ref,"changes"));
    const [prior,source,event]=await Promise.all([getDocFromServer(ref),getDocFromServer(doc(db,paths[type],sourceId)),
      eventId===null?null:getDocFromServer(doc(db,"events",eventId))]);
    const old=prior.exists()?prior.data():null;
    const currentSource=source.exists()?source.data():null;
    const currentEvent=event?.exists()?event.data():null;
    if(!validSource(currentSource)||(eventId!==null&&(!currentEvent||currentEvent.hidden===true)))throw Error("Record or event unavailable");
    const ss=sourceGuard(type,currentSource),es=currentEvent?eventGuard(currentEvent):null;
    if((old?.changeId??null)!==expected.changeId||!same(ss,expected.sourceSnapshot)||
      (eventId!==null&&(expected.eventId!==eventId||!same(es,expected.targetSnapshot))))throw Error("Link or source changed. Reopen to refresh.");
    roleSame(type,u,true);
    if((old?.eventId??null)===eventId)return false;
    const row={type,sourceId,eventId,changeId:history.id};
    const audit={before:old?.eventId??null,beforeChangeId:old?.changeId??null,after:eventId,by:u.email,at:serverTimestamp(),
      reason:reason.trim(),evidenceRef:type==="expense"?evidenceRef.trim():null,sourceSnapshot:ss,targetSnapshot:es};
    // Native atomic batch: Rules require prior changeId and exact source/target
    // before/after snapshots, paired immutable audit creation, and one keyed link.
    const batch=writeBatch(db);batch.set(ref,row);batch.set(history,audit);await batch.commit();
    const [saved,receipt]=await Promise.all([verified(ref),verified(history)]);
    roleSame(type,u,true);
    if(!saved.exists()||saved.data().changeId!==history.id||!receipt.exists()||receipt.data().beforeChangeId!==audit.beforeChangeId)
      throw Error("Readback changed. Reopen the link.");
    return true;
  }
  return {list,current,setLink};
}

function node(d,tag,text){
  const n=d.createElement(tag);if(text!=null)n.textContent=text;return n;
}

export function eventRecordsControl({document:d,eventId,api,role,candidates}){
  const box=node(d,'details'),summary=node(d,'summary','Related records');
  box.className='event-records';
  const type=node(d,'select');
  type.setAttribute('aria-label','Record section');
  for(const [id,label] of Object.entries(groups)){
    if(id==='expense'&&!role.finance&&!role.admin)continue;
    const field=node(d,'option',label);field.value=id;type.append(field);
  }
  const output=node(d,'div'),message=node(d,'p'),edit=node(d,'div');
  message.setAttribute('role','status');
  let turn=0;
  async function refresh(){
    const seq=++turn;
    output.replaceChildren();edit.replaceChildren();message.textContent='';
    if(!box.open)return;
    const group=type.value;
    message.textContent='Loading related records…';
    try{
      const result=await api.list(group,eventId);
      if(seq!==turn||!box.open||!box.isConnected)return;
      if(result.overflow){message.textContent='More than ten records. Review this section in its source view.';return;}
      message.textContent=result.rows.length?'':'No records linked in this section.';
      const rows=node(d,'ul');
      for(const row of result.rows){
        const item=node(d,'li',row.title+(row.count?' · '+row.count+' preorders':'')+
          (group==='expense'?' · '+money(row.amount):''));
        rows.append(item);
      }
      if(result.rows.length)output.append(rows);
      if(result.finance){
        const f=result.finance;
        const cards=node(d,'div');cards.className='event-money-summary';
        for(const [label,amount] of [['Money in',f.income],['Recorded costs',f.expenses],['Still owed back',f.unreimbursed],['Check payment proof',f.needsPaymentVerification]]){
          const tile=node(d,'div');tile.append(node(d,'span',label),node(d,'strong',money(amount)));cards.append(tile);
        }
        output.append(cards);
      }
      if(role.admin)renderLink(group,result.rows);
    }catch{if(seq===turn&&box.open)message.textContent='Could not load these records. Close and reopen to try again.';}
  }
  function renderLink(group,linked){
    const picker=node(d,'select');picker.setAttribute('aria-label','Record to link');
    picker.append(Object.assign(node(d,'option','Choose a record'),{value:''}));
    const choices=new Map([...linked,...candidates(group)].filter(x=>idOk(x.id)).map(x=>[x.id,x.title]));
    for(const [id,title] of Array.from(choices).slice(0,50))picker.append(Object.assign(node(d,'option',title),{value:id}));
    const reason=node(d,'input');reason.maxLength=120;reason.placeholder='Why are you changing this link?';reason.setAttribute('aria-label','Link change reason');
    const reference=node(d,'input');reference.maxLength=120;reference.placeholder='Approved evidence/reference ID (no personal details)';reference.setAttribute('aria-label','Verified evidence reference');
    const checked=node(d,'p');checked.setAttribute('role','status');
    const link=node(d,'button','Link to this event'),unlink=node(d,'button','Remove link');
    const known=new Set(linked.map(x=>x.id));
    let base, loaded=false, pick=0;
    link.type=unlink.type='button';link.disabled=unlink.disabled=true;
    picker.onchange=async()=>{
      const recent=++pick,id=picker.value;
      link.disabled=unlink.disabled=true;loaded=false;
      if(!id)return;
      try{
        base=await api.current(group,id,eventId);
        if(recent!==pick||!box.open||!edit.contains(picker))return;
        loaded=true;link.disabled=false;unlink.disabled=!known.has(id);checked.textContent=group==="expense"?"Current ledger record: "+money(base.sourceSnapshot.amount)+" · "+(base.sourceSnapshot.repaid===true?"marked repaid":"not marked repaid")+". Confirm evidence before linking.":"Current source and event verified.";
      }catch{if(recent===pick)message.textContent='Could not verify the current link.';}
    };
    async function save(target){
      if(!loaded||!reason.value.trim()||(group==='expense'&&!reference.value.trim())){message.textContent='Choose a record and enter a reason'+(group==='expense'?' and verified evidence reference.':'.');return;}
      const id=picker.value,seq=turn;
      link.disabled=unlink.disabled=picker.disabled=true;loaded=false;
      try{
        await api.setLink(group,id,target,base,reason.value,group==="expense"?reference.value:null);
        if(seq===turn)await refresh();
      }catch{
        if(seq===turn){message.textContent='The link could not be confirmed. Reopen to review its current state.';picker.disabled=false;}
      }
    }
    link.onclick=()=>save(eventId);unlink.onclick=()=>save(null);
    edit.append(picker,checked,reason);if(group==="expense")edit.append(reference);edit.append(link,unlink);
  }
  type.onchange=refresh;box.ontoggle=refresh;
  box.append(summary,type,message,output,edit);
  return box;
}
