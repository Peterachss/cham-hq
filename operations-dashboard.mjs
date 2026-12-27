import {reminderPlan} from "./reminder-plan.mjs?v=1";
/* Operations presentation: existing authenticated adapter only. No provider
   endpoints or timers; provider mounts belong to separately reviewed adapters. */
const STATUS = {
  unverified: ["Not checked", "neutral"], checking: ["Checking", "neutral"],
  readonly: ["Read only", "good"], editable: ["Connected", "good"],
  failed: ["Unavailable", "bad"]
};
const taskStates = {open:"Not started", doing:"In progress", blocked:"Blocked", done:"Done", late:"Overdue"};
const clamp = n => typeof n === "number" && Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;

export function mountOperations({root, request, isAdmin, isDeveloper, signal, navigate, document = root.ownerDocument}) {
  root.replaceChildren();
  let disposed = false;
  const allowed = () => !disposed && !signal.aborted && isAdmin();
  if (!allowed()) return null;
  const node = (tag, text, cls, attrs = {}) => {
    const n = document.createElement(tag);
    if (text !== null && text !== undefined) n.textContent = String(text);
    if (cls) n.className = cls;
    Object.entries(attrs).forEach(([key,val]) => n.setAttribute(key, String(val)));
    return n;
  };
  const group = (tag, cls, children, attrs) => {
    const n = node(tag,null,cls,attrs);
    n.append(...children.filter(Boolean));
    return n;
  };
  const button = (label, handler, cls = "act", attrs = {}) => {
    const n = node("button",label,cls,{type:"button",...attrs});
    n.addEventListener("click",()=>{ if(allowed()) handler(); });
    return n;
  };
  const glyph = symbol => node("span",symbol,"op-icon",{"aria-hidden":"true"});
  const pill = (label, tone="neutral") => node("span",label,"op-pill "+tone);
  const title = (icon, name, subtitle, badge) => group("header","op-card-head",[
    glyph(icon), group("div","op-heading",[node("h3",name), node("p",subtitle)]), badge
  ]);
  const card = (icon, name, subtitle, badge, children) => group("section","card op-card",[
    title(icon,name,subtitle,badge), ...children
  ]);
  const link = (label, view, tool) => button(label,()=>navigate(view,tool),"act ghost");
  const checkedAt = node("span","Not checked yet.","op-muted");
  const feedLabel = node("span","Waiting for tasks.","op-muted");
  const feedValue = node("strong","—","op-stat-number");
  const accessValue = node("strong","Not checked","op-stat-text");
  const stateBadge = pill("Not checked");
  const connectionText = node("p","Check the connection to review a task.","op-muted",{role:"status","aria-live":"polite"});
  const save = button("Confirm Progress",()=>saveProgress(),"act");
  const taskPicker = node("select",null,"ad-in op-select",{"aria-label":"Task"});
  const progress = node("input",null,"ad-in op-progress-input",{type:"number",min:"0",max:"100",step:"1","aria-label":"Progress percentage"});
  const reminderCount = pill("Waiting");
  const reminderRows = node("div",null,"op-reminder-list",{"aria-live":"polite"});
  const reminderNote = node("p","Review suggestions only. No reminders are scheduled or sent.","op-muted");
  const taskStatus = node("p","Choose a task to see its current progress.","op-muted",{role:"status","aria-live":"polite"});
  const recordedValue = node("b","—");
  const recordedFill = node("i",null);
  const recordedLabel = node("span","Recorded progress","op-muted");
  const recorded = group("div","op-recorded",[
    group("div","op-recorded-head",[recordedLabel,recordedValue]),
    group("div","op-recorded-track",[recordedFill],{"aria-hidden":"true"})
  ]);
  recorded.hidden = true;
  const developer = node("section",null,"card op-developer");
  developer.hidden = true;
  const devConnection = node("span","Not checked");
  const devFeed = node("span","Waiting");
  const devCheckedAt = node("span","Not checked yet");
  const devToggle = isDeveloper() ? button("Developer Mode",()=>{
    if(!isDeveloper()) { developer.hidden=true; return; }
    developer.hidden = !developer.hidden;
    devToggle.setAttribute("aria-expanded",String(!developer.hidden));
    devToggle.textContent = developer.hidden ? "Developer Mode" : "Close Developer Mode";
  },"act ghost",{"aria-expanded":"false","aria-controls":"operations-developer"}) : null;
  developer.id="operations-developer";
  const detail = (label,value) => group("div","op-diagnostic-row",[node("span",label),value]);
  if (devToggle) developer.append(
    node("h3","Developer diagnostics"), node("p","Connection and source information only. No credentials or private message data are shown.","op-muted"),
    detail("Operations service",devConnection),detail("Last verified check",devCheckedAt),detail("Task feed",devFeed),
    detail("Provider adapters",node("span","Not enabled on this build")),
    link("Background jobs","updates","system")
  );
  let checked="unverified", selected=null, tasks=[], feedReady=false, requestGeneration=0, performing=false;
  const check = button("Check Connection",()=>checkConnection(),"act");
  function setConnection(state, note) {
    if(!allowed())return;
    checked=state;
    const [name,tone] = STATUS[state];
    stateBadge.textContent=name; stateBadge.className="op-pill "+tone;
    accessValue.textContent=name;
    connectionText.textContent=note;
    if(devToggle) devConnection.textContent=name;
  }
  function reflectCheck(result) {
    if(result?.status !== "connected" || typeof result.progressEnabled !== "boolean") throw Error("Invalid status");
    const now = new Date();
    const when = now.toLocaleTimeString("en-GB",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit",second:"2-digit"}) + " ICT";
    checkedAt.textContent="Last verified "+when;
    if(devToggle) devCheckedAt.textContent=when;
    setConnection(result.progressEnabled?"editable":"readonly",result.progressEnabled?
      "Connected · task progress edits enabled":"Connected · read-only operations");
  }
  function clearTask(message="Choose a task to see its current progress.") {
    selected=null; progress.value=""; save.disabled=true; progress.disabled=true;
    recorded.hidden=true; recordedFill.style.width="0%";recordedValue.textContent="—";
    taskStatus.textContent=message;
  }
  async function checkConnection() {
    if(!allowed() || check.disabled) return;
    const revision=++requestGeneration;
    check.disabled=true; setConnection("checking","Checking the connection…");
    try {
      const result=await request({op:"status"});
      if(!allowed()||revision!==requestGeneration) return;
      reflectCheck(result);
      if(checked!=="editable") { save.disabled=true; progress.disabled=true; }
    } catch {
      if(allowed()&&revision===requestGeneration) {
        setConnection("failed","Operations unavailable. Check your connection and admin access.");
        save.disabled=true; progress.disabled=true;
      }
    } finally { if(allowed())check.disabled=false; }
  }
  function updateTasks(rows, ready, fromCache = false) {
    if(!allowed())return;
    tasks = Array.isArray(rows)?rows:[];
    feedReady = ready===true;
    feedValue.textContent=feedReady?String(tasks.filter(t=>t.status!=="done").length):"—";
    feedLabel.textContent=feedReady?(fromCache?"Open tasks · saved snapshot":"Open tasks · loaded HQ task feed"):"Task feed is not confirmed.";
    if(devToggle)devFeed.textContent=feedReady?(fromCache?"Saved snapshot, not server-confirmed":"Available from the existing subscription"):"Waiting or unavailable";
    const plan=feedReady?reminderPlan(tasks):{count:0,items:[]};
    reminderCount.textContent=feedReady?String(plan.count)+" to review":"Waiting";
    reminderCount.className="op-pill "+(plan.count?"warn":"neutral");
    reminderRows.replaceChildren();
    reminderNote.textContent=feedReady?(fromCache?"Saved task snapshot. Suggestions only; nothing is scheduled or sent.":"Based on the loaded task feed. Suggestions only; nothing is scheduled or sent."):"Task feed not confirmed. No reminders are scheduled or sent.";
    if(feedReady&&plan.items.length){
      for(const t of plan.items){
        const review=button("Review",()=>{if(!feedReady||performing||!tasks.some(r=>r.id===t.id))return;taskPicker.value=t.id;taskPicker.dispatchEvent(new Event("change"));taskPicker.focus();},"act ghost",{"aria-label":"Review "+t.title});
        reminderRows.append(group("div","op-reminder-row",[group("div","op-reminder-copy",[node("strong",t.title),node("span",t.label,"op-muted")]),review]));
      }
      if(plan.count>plan.items.length)reminderRows.append(node("p",`${plan.count-plan.items.length} more; see Tasks.`,"op-muted"));
    } else if(feedReady)reminderRows.append(node("p","No open tasks due soon or blocked.","op-muted"));
    const previous = taskPicker.value;
    taskPicker.replaceChildren(node("option","Choose a task",null,{value:""}));
    if(feedReady)for(const t of tasks){
      if(typeof t.id !== "string" || typeof t.title !== "string")continue;
      taskPicker.append(node("option",t.title,null,{value:t.id}));
    }
    if(feedReady&&tasks.some(t=>t.id===previous)) taskPicker.value=previous;
    else if(previous) { ++requestGeneration; clearTask("Task no longer available. Select another task."); }
    taskPicker.disabled=!feedReady || performing;
  }
  taskPicker.addEventListener("change",async()=>{
    if(!allowed() || performing)return;
    const id=taskPicker.value;
    const revision=++requestGeneration;
    clearTask();
    if(!id)return;
    taskStatus.textContent="Loading the selected task…";
    try{
      const [task,state]=await Promise.all([request({op:"task",id}),request({op:"status"})]);
      if(!allowed()||revision!==requestGeneration||taskPicker.value!==id)return;
      reflectCheck(state);
      if(!task||typeof task.title!=="string")throw Error("Invalid task");
      selected=task;
      const percent=clamp(task.progress);
      progress.value=percent===null?"":String(percent);
      recorded.hidden=false;
      recordedValue.textContent=percent===null?"Not recorded":percent+"%";
      recordedFill.style.width=(percent??0)+"%";
      recordedLabel.textContent=taskStates[task.status]||"Current progress";
      save.disabled=progress.disabled=!(state.progressEnabled===true && ["open","doing","blocked"].includes(task.status));
      taskStatus.textContent=task.title+" · "+(percent===null?"No percentage recorded":percent+"%")+(save.disabled?" · Read only":"");
    }catch{
      if(allowed()&&revision===requestGeneration&&taskPicker.value===id)clearTask("Task could not be read.");
    }
  });
  async function saveProgress(){
    if(!allowed()||performing||!selected||checked!=="editable"||save.disabled||progress.value===""||!progress.checkValidity())return;
    const id=taskPicker.value, version=selected.version, percent=Number(progress.value);
    performing=true; save.disabled=taskPicker.disabled=progress.disabled=true;
    try{
      const result=await request({op:"progress",id,version,progress:percent});
      if(!allowed())return;
      const saved=clamp(result?.progress);
      if(saved===null)throw Error("Invalid response");
      recordedValue.textContent=saved+"%";recordedFill.style.width=saved+"%";
      taskStatus.textContent="Verified progress · "+saved+"%";
    }catch{
      if(allowed())taskStatus.textContent="Update unconfirmed. Select the task again to refresh its current progress.";
    }finally{
      performing=false;
      if(allowed()){selected=null; taskPicker.disabled=!feedReady;taskPicker.value="";}
    }
  }
  clearTask(); taskPicker.disabled=true;
  const connectionCard=card("◉","Connection","Official HQ service",stateBadge,[
    connectionText,group("div","op-actions",[check,checkedAt])
  ]);
  const taskCard=card("▤","Task review","Current HQ records",pill("Existing integration","neutral"),[
    group("div","op-fields",[
      group("label","op-label",[node("span","Choose a task"),taskPicker]),
      recorded,
      taskStatus,
      group("div","op-actions",[
        group("label","op-inline-label",[node("span","Progress (%)"),progress]),save,link("Open Tasks","tasks")
      ])
    ])
  ]);
  // Stable slots for future independently reviewed adapters. They are empty,
  // contain no secrets, and never access a provider in this build.
  const slots = {
    sponsors: node("div",null,"op-adapter-slot",{id:"operations-sponsor-slot"}),
    instagram: node("div",null,"op-adapter-slot",{id:"operations-instagram-slot"}),
    approvals: node("div",null,"op-adapter-slot",{id:"operations-approvals-slot"})
  };
  const sponsors=card("▦","Sponsor requests","Website forms and follow-ups",pill("Intake offline","warn"),[
    node("p","The existing Sponsors tab is available. Automatic website intake is not enabled on this build.","op-muted"),
    group("div","op-actions",[link("Open Sponsors","sponsors")]),slots.sponsors
  ]);
  const instagram=card("IG","Instagram","Member DMs and reminders",pill("Not live","warn"),[
    node("p","The inbox and automated replies are not enabled. Sending will remain unavailable until an approved connection is verified.","op-muted"),
    group("div","op-mini-row",[node("span","Group chats"),pill("Phase 2")]),
    slots.instagram
  ]);
  const reminders=card("◷","Reminder planning","Tasks due soon or blocked",reminderCount,[reminderNote,reminderRows]);
  reminders.classList.add("op-reminder-card");
  const approvals=card("✓","Approvals","Leadership review",pill("Review in Updates"),[
    node("p","Existing HQ requests remain in Updates. New sponsor and Instagram approvals will appear here only once those integrations are enabled.","op-muted"),
    group("div","op-actions",[link("Open requests","updates","requests")]),slots.approvals
  ]);
  const stats=group("div","op-stats",[
    group("div","card op-stat",[node("span","HQ connection","op-muted"),accessValue,node("span","Verified on demand","op-muted")]),
    group("div","card op-stat",[node("span","Task feed","op-muted"),feedValue,feedLabel]),
    group("div","card op-stat",[node("span","Messaging and intake","op-muted"),node("strong","Not enabled","op-stat-text"),node("span","No automated sending on this build","op-muted")])
  ]);
  connectionCard.classList.add("op-connection-card");taskCard.classList.add("op-task-card");
  sponsors.classList.add("op-sponsor-card");instagram.classList.add("op-instagram-card");approvals.classList.add("op-approval-card");
  root.append(
    group("div","op-top",[group("div","op-intro",[node("p","Monitor access, review HQ tasks and manage connected workflows.","op-muted")]),devToggle]),
    stats,group("div","op-grid",[group("div","op-column",[connectionCard,reminders,sponsors]),group("div","op-column",[taskCard,instagram,approvals])])
  );
  if(devToggle)root.append(developer);
  signal.addEventListener("abort",()=>{disposed=true;requestGeneration++;root.replaceChildren();},{once:true});
  return {updateTasks,slots};
}
