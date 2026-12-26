// Read-only admin review suggestions from the existing HQ task feed.
// Never creates a reminder, claims an approval, polls, schedules or sends.
const active = new Set(['open','doing','blocked']);
function dayNumber(date) {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const n=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===date?Math.floor(n/86400000):null;
}
export function reminderPlan(rows,now=new Date(),max=5){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const date=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');const today=dayNumber(date);
  if(today===null||!Array.isArray(rows))return {count:0,items:[]};
  const seen=new Set(),items=[];
  for(const row of rows){
    if(!row||typeof row.id!=='string'||typeof row.title!=='string'||!active.has(row.status)||row.archived===true||row.deleted===true||row.progress>=100||seen.has(row.id))continue;
    const due=dayNumber(row.due),days=due===null?null:due-today;if(days===null&&row.status!=='blocked'||days!==null&&days>7&&row.status!=='blocked')continue;
    seen.add(row.id); const priority=days!==null&&days<0?0:row.status==='blocked'?1:days===0?2:days===1?3:4;
    const label=days!==null&&days<0?'Overdue':row.status==='blocked'?'Blocked':days===0?'Due today':days===1?'Due tomorrow':days+' days left';
    items.push({id:row.id,title:row.title.slice(0,180),days,priority,label});
  }
  items.sort((a,b)=>a.priority-b.priority||(a.days??999)-(b.days??999)||a.title.localeCompare(b.title));return {count:items.length,items:items.slice(0,Math.max(0,Math.min(10,max)))};
}
