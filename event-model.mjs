const types = new Set(['sale','order','expense','task','update','sponsor','meeting','merch','photo','activity','request','poll']);
const safeId = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
export function recordKey(type,id) {
  if(!types.has(type)||!safeId(id))throw Error('Invalid record reference');
  return type+':'+id;
}

export function eventView(eventId,{records,links,canRead}) {
  if(!safeId(eventId)||typeof canRead!=='function')throw Error('Authorized event is required');
  const assigned=new Map();
  for(const link of links){
    const key=recordKey(link.type,link.id);
    if(!safeId(link.eventId)||assigned.has(key))throw Error('Event link conflict');
    assigned.set(key,link.eventId);
  }
  const visible=new Set();
  const related=[];
  for(const record of records){
    const key=recordKey(record.type,record.id);
    if(visible.has(key))throw Error('Duplicate source record');
    visible.add(key);
    if(!canRead(record))continue;
    const direct=assigned.get(key);
    // A preorder belongs to the sale's event. Conflicts are held for review.
    const inherited=record.type==='order'&&safeId(record.sale)?assigned.get(recordKey('sale',record.sale)):undefined;
    if(direct&&inherited&&direct!==inherited)throw Error('Order and sale link conflict');
    if((direct??inherited)===eventId)related.push(record);
  }
  const finance={income:0,expenses:0,unreimbursed:0,verifiedRepaid:0,needsPaymentVerification:0};
  for(const row of related){
    // Current HQ transactions live in expenses. The order and sale are operational context.
    if(row.type!=='expense'||!['in','out'].includes(row.kind))continue;
    if(!Number.isSafeInteger(row.amount)||row.amount<=0||row.amount>=1e9)throw Error('Invalid ledger amount');
    if(row.kind==='in'){finance.income+=row.amount;continue;}
    finance.expenses+=row.amount;
    if(row.owed===true){
      if(row.repaid===true&&safeId(row.paymentEvidenceId))finance.verifiedRepaid+=row.amount;
      else if(row.repaid===true)finance.needsPaymentVerification+=row.amount;
      else finance.unreimbursed+=row.amount;
    }
  }
  return {related,finance};
}

// Exact lookup from approved migration evidence. Names/dates alone are review clues.
export function reviewBackfill(proposals,existing) {
  const current=new Map(existing.map(x=>[recordKey(x.type,x.id),x.eventId]));
  const staged=new Set();
  return proposals.map(p=>{
    const key=recordKey(p.type,p.id);
    if(!safeId(p.eventId)||staged.has(key)||!safeId(p.version))throw Error('Invalid migration proposal');
    staged.add(key);
    const state=current.has(key)?(current.get(key)===p.eventId?'already-linked':'conflict'):
      safeId(p.evidenceId)&&p.approved===true?'eligible':'needs-review';
    return {key,eventId:p.eventId,version:p.version,state};
  });
}
