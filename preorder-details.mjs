// Browser module. Reuse the authenticated native Firebase SDK instance.
export const detailFields = Object.freeze({name:60,cls:20,contact:60,note:200});
export function editableOrder(order){
  return order?.paid===false && order?.pickedUp===false;
}
export function normalizeDetails(input){
  if(!input || Object.keys(input).length!==4)throw Error('Enter all four detail fields');
  const details={};
  for(const [key,limit] of Object.entries(detailFields)){
    const value=input[key];
    if(typeof value!=='string'||value.trim().length>limit)throw Error('Check the length of '+key);
    details[key]=value.trim();
  }
  if(!details.name)throw Error('Enter the buyer’s name');
  return details;
}
const createdKey=t=>t&&Number.isFinite(t.seconds)&&Number.isInteger(t.nanoseconds)?[t.seconds,t.nanoseconds]:null;
const snapshotOf=order=>JSON.stringify([
  ...Object.keys(detailFields).map(field=>order[field]??''),order.paid,order.pickedUp,order.detailEditId??null,createdKey(order.createdAt),
]);

export function createOrderDetailEditor({db,sdk,isCurrentAdmin,currentAdminEmail}){
  const {doc,collection,getDocFromServer,writeBatch,serverTimestamp,waitForPendingWrites}=sdk;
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
  function orderRef(id){
    if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(id)||!isCurrentAdmin())throw Error("Admin access required");
    return doc(db,"orders",id);
  }
  return {
    async load(id){
      const snap=await getDocFromServer(orderRef(id));
      if(!snap.exists()||!editableOrder(snap.data())||!createdKey(snap.data().createdAt)||!isCurrentAdmin())throw Error("Order unavailable, settled, or missing creation evidence");
      const order=snap.data(),details=Object.fromEntries(Object.keys(detailFields).map(k=>[k,order[k]??""]));
      return {details,version:snapshotOf(order)};
    },
    async save(id,version,input,reason){
      const ref=orderRef(id),details=normalizeDetails(input),why=typeof reason==="string"?reason.trim():"",by=currentAdminEmail();
      if(!why||why.length>160||!by)throw Error("Enter a correction reason (up to 160 characters)");
      const audit=doc(collection(ref,"detailEditsV1")),snap=await getDocFromServer(ref),prior=snap.data();
      if(!snap.exists()||!isCurrentAdmin()||currentAdminEmail()!==by||!editableOrder(prior)||!createdKey(prior.createdAt)||snapshotOf(prior)!==version)
        throw Error("The order changed. Reopen its details before saving.");
      const changed=Object.keys(details).filter(k=>details[k]!== (prior[k]??""));
      if(!changed.length)return {changed:false};
      // Current audit id and immutable createdAt are compared again by Rules at
      // batch commit, catching concurrent audited writes and deleted/recreated
      // orders without duplicating historical buyer PII in the audit.
      const batch=writeBatch(db);
      batch.update(ref,{...Object.fromEntries(changed.map(k=>[k,details[k]])),detailEditId:audit.id});
      batch.set(audit,{at:serverTimestamp(),fields:changed,reason:why,by,beforeEditId:prior.detailEditId??null,sourceCreatedAt:prior.createdAt});
      await batch.commit();
      const [saved,record]=await Promise.all([verified(ref),verified(audit)]);
      if(!isCurrentAdmin()||currentAdminEmail()!==by||!saved.exists()||!record.exists()||saved.data()?.detailEditId!==audit.id||
          changed.some(k=>saved.data()[k]!==details[k])||record.data().beforeEditId!==(prior.detailEditId??null))throw Error("Readback changed. Reopen the order.");
      return {changed:true};
    }
  };
}

export function preorderDetailsControl({document,editor,id}){
  const mk=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  const details=mk('details'),summary=mk('summary','Edit buyer details');
  const form=mk('form'),status=mk('p');
  status.setAttribute('role','status');
  const inputs={};
  for(const [key,label] of Object.entries({name:'Buyer name',cls:'Class',contact:'Contact',note:'Note'})){
    const field=mk('label',label+' ');
    const input=mk('input');input.type='text';input.maxLength=detailFields[key];input.required=key==='name';
    inputs[key]=input;field.append(input);form.append(field);
  }
  const reasonLabel=mk('label','Correction reason ');
  const reason=mk('input');reason.required=true;reason.maxLength=160;reasonLabel.append(reason);
  const save=mk('button','Save details');save.type='submit';save.disabled=true;
  form.append(reasonLabel,save);
  details.append(summary,form,status);
  let version,turn=0;
  details.ontoggle=async()=>{
    const current=++turn;
    version=undefined;
    save.disabled=true;
    if(!details.open)return;
    status.textContent='Loading order details…';
    try{
      const view=await editor.load(id);
      if(current!==turn||!details.open)return;
      version=view.version;
      for(const key of Object.keys(inputs)) inputs[key].value=view.details[key];
      reason.value='';
      status.textContent='Payment, pickup and items stay as recorded.';
      save.disabled=false;
    }catch{if(current===turn)status.textContent='Order details unavailable. Reopen to check again.';}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(!version||save.disabled)return;
    save.disabled=true;
    try{
      const result=await editor.save(id,version,Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value])),reason.value);
      status.textContent=result.changed?'Details saved and verified.':'No details changed.';
    }catch{status.textContent='Save could not be confirmed. Reopen to check the current details.';}
    finally{version=undefined;}
  };
  return details;
}
