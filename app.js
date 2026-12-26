(async () => {
  "use strict";

  /* ------------------------------------------------------------------ *
   * data — everything below comes from the ISHCMC Chạm Nonprofit group
   * chat export of 25 Sep 2026. Nothing is invented.
   * ------------------------------------------------------------------ */
  /* Members only: nothing is on the page until a member signs in. live.js
     checks the account, reads the base data from the members-only
     database and hands it over here. Signed out, this simply waits. */
  let TODAY, PEOPLE, DAYS, TASKS, EVENTS, UNDATED, MONEY, LINKS;
  const boot = window.__chamData || await new Promise((res) =>
    window.addEventListener("cham-data", (e) => res(e.detail), { once: true }));
  ({ TODAY, PEOPLE, DAYS, TASKS, EVENTS, UNDATED, MONEY, LINKS } = boot);

  /* TODAY used to be typed into data.json by hand, which meant that the
     moment somebody forgot, every "overdue" and "3 days ago" on the page
     quietly went wrong. Now the page just asks the device what day it is.
     The date in data.json is kept for one job only: stamping how far the
     chat was read. */
  const CHAT_READ = TODAY;
  TODAY = isoDay(new Date());

  /* ------------------------------------------------------------------ *
   * helpers
   * ------------------------------------------------------------------ */
  const $ = (id) => document.getElementById(id);
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const MONTH_FULL = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const DOW = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

  /* Panels are built as lists like [header, maybeThis, maybeThat] where a
     part that has nothing to show is null. The browser's own append() and
     replaceChildren() would print those as the word "null" - so skip them,
     everywhere, once. */
  for (const m of ["append", "prepend", "replaceChildren"]) {
    const orig = Element.prototype[m];
    Element.prototype[m] = function (...kids) {
      return orig.apply(this, kids.filter((k) => k !== null && k !== undefined && k !== false));
    };
  }

  /* "Are you sure?" without a pop-up. Browser confirm boxes can be blocked
     (in-app browsers, or after ticking "don't show more dialogs"), and a
     blocked one silently answers no - so the button seemed dead. Instead
     the first tap turns the button into "Tap again to ..." for four
     seconds, and only a second tap does it. Returns true on that second tap. */
  function tapTwice(btn, ask) {
    if (btn._armed) {
      clearTimeout(btn._armed); btn._armed = null;
      btn.classList.remove("armed"); btn.textContent = btn._label;
      return true;
    }
    btn._label = btn.textContent;
    btn.textContent = ask;
    btn.classList.add("armed");
    btn._armed = setTimeout(() => { btn._armed = null; btn.classList.remove("armed"); btn.textContent = btn._label; }, 4000);
    return false;
  }

  function el(tag, props, kids) {
    const n = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.slice(0,2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    (kids || []).forEach((c) => { if (c) n.appendChild(c); });
    return n;
  }
  function fromIso(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    return m ? new Date(+m[1], +m[2]-1, +m[3]) : null;
  }
  function isoDay(d) {
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth()+1) + "-" + p(d.getDate());
  }
  function days(aIso, bIso) {
    const a = fromIso(aIso), b = fromIso(bIso);
    return (a && b) ? Math.round((b - a) / 86400000) : null;
  }
  function pretty(iso) {
    const d = fromIso(iso);
    return d ? DOW[(d.getDay()+6)%7] + " " + d.getDate() + " " + MON[d.getMonth()] : "";
  }
  /* ----- a date without typing a year -----
     Quick choices (Today, Tomorrow, Friday, In a week; or Today and
     Yesterday for things that already happened) and "Pick a date", which
     asks only for the day and the month. The year fills itself in: for a
     due date the next time that day comes round, for money and past
     activities the last time it did. Behaves like a date input: .value is
     "YYYY-MM-DD" or "", and it fires input and change. */
  const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function addDays(iso, n) { const d = fromIso(iso); d.setDate(d.getDate() + n); return isoDay(d); }
  function dateField(o) {
    o = o || {};
    const mode = o.mode || "future";            // "future" | "past" | "any"
    const box = el("div", { class: "datef", role: "group", "aria-label": o.label || "Date" });
    const quick = [];
    if (o.none) quick.push(["", "No date"]);
    quick.push([TODAY, "Today"]);
    if (mode === "past") quick.push([addDays(TODAY, -1), "Yesterday"]);
    else {
      quick.push([addDays(TODAY, 1), "Tomorrow"]);
      if (mode === "future") {
        const toFri = ((5 - fromIso(TODAY).getDay()) + 7) % 7 || 7;
        if (toFri > 1) quick.push([addDays(TODAY, toFri), "Friday"]);
        quick.push([addDays(TODAY, 7), "In a week"]);
      }
    }
    const daySel = el("select", { class: "ad-in", "aria-label": "Day" },
      Array.from({ length: 31 }, (_, i) => el("option", { value: String(i + 1), text: String(i + 1) })));
    const monSel = el("select", { class: "ad-in", "aria-label": "Month" },
      MONTHS_SHORT.map((m, i) => el("option", { value: String(i), text: m })));
    const pick = el("div", { class: "datef-pick" }, [daySel, monSel]);
    const shown = el("span", { class: "datef-shown" });
    let value = "";
    function fromPick() {
      const day = Number(daySel.value), mon = Number(monSel.value), y0 = fromIso(TODAY).getFullYear();
      const make = (y) => isoDay(new Date(y, mon, Math.min(day, new Date(y, mon + 1, 0).getDate())));
      let iso = make(y0);
      if (mode === "future" && iso < TODAY) iso = make(y0 + 1);
      if (mode === "past" && iso > TODAY) iso = make(y0 - 1);
      if (mode === "any") iso = [make(y0 - 1), iso, make(y0 + 1)].sort((a, b) => Math.abs(days(TODAY, a)) - Math.abs(days(TODAY, b)))[0];
      return iso;
    }
    const btns = quick.map(([v, label]) => el("button", { class: "chipbtn plain datef-c", type: "button", text: label,
      onclick: () => set(v, true) }));
    const pickBtn = el("button", { class: "chipbtn plain datef-c", type: "button", text: "Pick a date",
      onclick: () => {
        if (!value) { const d = fromIso(TODAY); daySel.value = String(d.getDate()); monSel.value = String(d.getMonth()); }
        set(value ? value : fromPick(), true, true);
        daySel.focus();
      } });
    function set(v, byUser, picking) {
      value = v || "";
      const q = picking ? -1 : quick.findIndex(([d]) => d === value);
      btns.forEach((b, i) => b.setAttribute("aria-pressed", String(i === q)));
      const usePick = q < 0 && (picking || Boolean(value));
      pickBtn.setAttribute("aria-pressed", String(usePick));
      pick.hidden = !usePick;
      if (value) { const d = fromIso(value); daySel.value = String(d.getDate()); monSel.value = String(d.getMonth()); }
      const yr = value ? fromIso(value).getFullYear() : 0;
      shown.textContent = value ? pretty(value) + (yr !== fromIso(TODAY).getFullYear() ? " " + yr : "") + " \u00b7 " + relDay(value) : "";
      if (byUser) {
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
    [daySel, monSel].forEach((s) => s.addEventListener("change", (e) => { e.stopPropagation(); set(fromPick(), true, true); }));
    Object.defineProperty(box, "value", { get: () => value, set: (v) => set(v, false) });
    Object.defineProperty(box, "disabled", { get: () => box.classList.contains("off"),
      set: (d) => { box.classList.toggle("off", Boolean(d)); box.querySelectorAll("button, select").forEach((x) => { x.disabled = Boolean(d); }); } });
    box.focus = () => (btns[0] || pickBtn).focus();
    box.append(el("div", { class: "datef-chips" }, btns.concat([pickBtn])), pick, shown);
    set(o.value || "", false);
    if (o.disabled) box.disabled = true;
    return box;
  }

  function relDay(iso) {
    const n = days(TODAY, iso);
    if (n === null) return "";
    if (n === 0) return "today";
    if (n === -1) return "yesterday";
    if (n < 0) return Math.abs(n) + " days ago";
    if (n === 1) return "tomorrow";
    return "in " + n + " days";
  }
  function avatar(key, big) {
    const p = PEOPLE[key] || PEOPLE.team;
    const a = el("span", { class: "av" + (big ? " lg" : ""), title: p.name, "aria-hidden": "true", text: p.initials });
    // a person's colour is who they are, not data: a pale tint of it, with the initials in a dark shade of the same hue
    a.style.background = "color-mix(in srgb, " + p.color + " 34%, #101a16)";
    a.style.color = "color-mix(in srgb, " + p.color + " 45%, #fff)";
    return a;
  }
  /** renders **bold** spans without innerHTML */
  function richText(str) {
    const p = el("p");
    String(str).split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
      if (!part) return;
      if (part.startsWith("**") && part.endsWith("**")) p.appendChild(el("b", { text: part.slice(2, -2) }));
      else p.appendChild(document.createTextNode(part));
    });
    return p;
  }

  /* ------------------------------------------------------------------ *
   * bridge to live.js (sign-in + Firestore). If live.js is not wired up
   * or nobody is signed in, TASKS stays exactly as data.json had it.
   * ------------------------------------------------------------------ */
  const BASE_TASKS = TASKS;
  const BASE_DAYS = DAYS;
  let SESSION = null;
  let LIVE_UPDATES = null;
  const HOME_COLLAPSED = new Set();
  const EVENT_RECORDS_OPEN = new Set();
  let EVENT_RECORDS_SESSION = false;
  const EVENT_RECORDS_SERVER = {events:false,money:false,sales:false,orders:false};
  const eventRecordsSource = (key, rows, server) => {
    EVENT_RECORDS_SERVER[key] = EVENT_RECORDS_SESSION && Array.isArray(rows) && server === true;
  };
  function clearEventRecordsSession() {
    EVENT_RECORDS_SESSION = false;
    EVENT_RECORDS_OPEN.clear();
    Object.keys(EVENT_RECORDS_SERVER).forEach(key=>{ EVENT_RECORDS_SERVER[key] = false; });
    document.querySelectorAll(".ev-records").forEach(node=>node.remove());
  }
  const HOME_SOURCE = { tasks: "waiting", updates: "waiting", events: "waiting", meetings: "waiting" };
  const homeSource = (key, rows) => { HOME_SOURCE[key] = Array.isArray(rows) ? "available" : "unavailable"; };
  let PHOTOS = null;
  let MERCH = null;
  let LEDGER = null;
  let DRAFTS = null;
  let ANNOUNCES = null;
  let SALES = null, ORDERS = null, ACTS = null, SPONSORS = null, MEETINGS = null, PUSHSTATUS = null;
  let SYS = null, OB = null, OUTBOX = null, REQUESTS = null, POLLS = null, VOTES = null;
  let SEARCH_FOCUS = null;      // the item a search result last jumped to
  const NUDGED = {};          // job id -> when you last nudged it, this visit

  /* Live entries sit on top of what data.json already had, rather than
     replacing it, so the chat history from before any of this existed
     stays in the feed. Same date means same card. */
  function mergedDays() {
    if (!LIVE_UPDATES) return BASE_DAYS;
    const byKey = new Map();
    BASE_DAYS.forEach((d) => {
      byKey.set(d.date || ("label:" + d.label), { date: d.date, label: d.label, tag: d.tag, items: d.items.slice() });
    });
    LIVE_UPDATES.forEach((u) => {
      if (!u.date) return;
      let d = byKey.get(u.date);
      if (!d) { d = { date: u.date, label: null, tag: null, items: [] }; byKey.set(u.date, d); }
      if (u.tag && !d.tag) d.tag = u.tag;
      d.items.push({ who: u.who, text: u.text, key: u.key, id: u.id, auto: u.auto === true,
                     event: u.event || null, ref: u.ref || null, amount: u.amount, kind: u.kind });
    });
    return [...byKey.values()].sort((a, b) => {
      if (!a.date) return 1;
      if (!b.date) return -1;
      return a.date < b.date ? 1 : -1;
    });
  }

  window.ChamHQ = {
    setTasks(rows) {
      homeSource("tasks", rows);
      TASKS = Array.isArray(rows) ? rows : BASE_TASKS;
      $("task-filters").replaceChildren();
      $("status-filters").replaceChildren();
      render();
    },
    setDrafts(rows) {
      DRAFTS = Array.isArray(rows) ? rows : null;
      if (S.view === "updates") renderDrafts();
    },
    setMoney(rows, server) {
      eventRecordsSource("money",rows,server);
      LEDGER = Array.isArray(rows) ? rows : null;
      render();
    },
    setEventsDb(rows, server) { eventRecordsSource("events",rows,server); homeSource("events", rows); EVDB = Array.isArray(rows) ? rows : null; render(); },
    setSysStatus(d) { SYS = d; if (S.view === "updates") { renderSystem(); renderToolbar(); } },
    setOnboarding(d) {
      const first = OB === null;
      OB = d || {};
      // someone who hasn't finished setting up lands on their checklist
      if (first && !OB.dismissed && obSteps().some((x) => !x.done) && !location.hash) setView("me");
      else if (S.view === "me") renderMe();
    },
    setPushStatus(d) { PUSHSTATUS = d; if (S.view === "updates") { renderWhosOn(); renderToolbar(); } },
    setSponsors(rows) { SPONSORS = Array.isArray(rows) ? rows : null; render(); },
    setMeetings(rows) { homeSource("meetings", rows); MEETINGS = Array.isArray(rows) ? rows : null; if (S.view === "calendar") { renderMeetings(); renderCalendar(); } else if (S.view === "me") render(); },
    setActivities(rows) { ACTS = Array.isArray(rows) ? rows : null; if (S.view === "tracker") renderImpact(); },
    setSales(rows, server) { eventRecordsSource("sales",rows,server); SALES = Array.isArray(rows) ? rows : null; if (S.view === "money") renderSales(); else if (S.view === "calendar") renderCalendar(); },
    setOrders(rows, server) { eventRecordsSource("orders",rows,server); ORDERS = Array.isArray(rows) ? rows : null; if (S.view === "money") renderSales(); else if (S.view === "calendar") renderCalendar(); },
    setMerch(rows) { MERCH = Array.isArray(rows) ? rows : null; render(); },
    setPhotos(rows) {
      PHOTOS = Array.isArray(rows) ? rows : null;
      $("photo-filters").replaceChildren();
      render();
    },
    setUpdates(rows) {
      homeSource("updates", rows);
      LIVE_UPDATES = Array.isArray(rows) ? rows : null;
      DAYS = mergedDays();
      $("upd-filters").replaceChildren();
      render();
    },
    setSession(s) {
      manualOrderForms.clear();
      clearEventRecordsSession();
      if (!s || !SESSION || s.email !== SESSION.email) {
        HOME_COLLAPSED.clear();
        Object.keys(HOME_SOURCE).forEach(k => { HOME_SOURCE[k] = "waiting"; });
        // Do not flash previous-account subscription snapshots during a session change.
        TASKS = BASE_TASKS; DAYS = BASE_DAYS; LIVE_UPDATES = null;
        EVDB = null; MEETINGS = null; SPONSORS = null; LEDGER = null; SALES = null; ORDERS = null;
      }
      // a copy, so switching Admin mode off never changes what live.js subscribed to
      SESSION = s ? { ...s, _admin: s.admin === true, _sysadmin: s.sysadmin === true } : null;
      if (SESSION) applyAdminMode();
      EVENT_RECORDS_SESSION = Boolean(SESSION);
      pushState = null; pushSavedThisSession = false;
      if (!s) closeMoneySheet();
      resetPanels();
      render();
      if (s && pendingLog) setTimeout(openMoneySheet, 0);
    },
    /* Admin mode: an admin can switch their admin tools off and see the
       site exactly as a member does. Remembered on this device. */
    clearEventRecordsSession,
    adminModeOn: () => ADMIN_ON,
    toggleAdminMode() {
      ADMIN_ON = !ADMIN_ON; EVENT_RECORDS_OPEN.clear();
      try { localStorage.setItem("cham-admin-mode", ADMIN_ON ? "on" : "off"); } catch (e) {}
      if (SESSION) applyAdminMode();
      resetPanels();
      renderNow();
      toast(ADMIN_ON ? "Admin mode on" : "Admin mode off \u2014 you\u2019re seeing what members see");
      return ADMIN_ON;
    },
    setAnnouncements(rows) { ANNOUNCES = rows; renderAnnounce(); },
    setPolls(rows) { POLLS = Array.isArray(rows) ? rows : null; if (S.view === "updates") renderPolls(); },
    setVotes(rows) { VOTES = Array.isArray(rows) ? rows : null; if (S.view === "updates") renderPolls(); },
    setRequests(rows) { REQUESTS = Array.isArray(rows) ? rows : null; if (S.view === "updates") { renderRequests(); renderToolbar(); } },
    setOutbox(rows) { OUTBOX = Array.isArray(rows) ? rows : null; if (S.view === "updates") renderDrafts(); },
    personName: (k) => (PEOPLE[k] ? PEOPLE[k].name : null),
    personRole: (k) => (PEOPLE[k] ? PEOPLE[k].role : null)
  };

  let ADMIN_ON = (() => { try { return localStorage.getItem("cham-admin-mode") !== "off"; } catch (e) { return true; } })();
  function applyAdminMode() {
    SESSION.admin = SESSION._admin && ADMIN_ON;
    SESSION.sysadmin = SESSION._sysadmin && ADMIN_ON;
  }
  /* Panels are built once and then left alone, so they have to be torn
     down when the person (or their Admin mode) changes - otherwise you'd
     keep looking at buttons you shouldn't have. */
  function resetPanels() {
    ["task-filters","status-filters","upd-filters","photo-filters",
     "upd-admin","admin-panel","photo-add","money-add","money-tools","money-filters","announce","sales","sponsors","meetings",
     "whos-on","me","system","countdown","tool-bar","chat-requests","polls","poll-new"].forEach((id) => {
      const n = $(id); if (n) n.replaceChildren();
    });
  }

  /* ------------------------------------------------------------------ *
   * the feed writes itself
   *
   * Whenever something worth knowing happens on the site - a job finished,
   * somebody stuck, work handed out, photos added, money logged - a line
   * goes into the day-by-day feed on its own. Nobody has to type up what
   * happened; the site already knows.
   *
   * Fire and forget: if it fails, the thing the person actually did has
   * still been saved, and that is what matters.
   * ------------------------------------------------------------------ */
  function logActivity(entry) {
    if (!SESSION || !window.ChamLive || !window.ChamLive.addUpdates) return;
    const today = isoDay(new Date());
    /* the same job finished twice in a day is one line, not two */
    if (entry.ref && LIVE_UPDATES &&
        LIVE_UPDATES.some((u) => u.auto && u.ref === entry.ref && u.event === entry.event && u.date === today)) return;
    window.ChamLive.addUpdates([{
      date: today, who: entry.who, text: entry.text,
      key: entry.key === true, auto: true, event: entry.event, ref: entry.ref || null,
      amount: typeof entry.amount === "number" ? entry.amount : null, kind: entry.kind || null
    }]).catch((err) => console.warn("Ch\u1ea1m HQ: activity line not saved", err));
  }

  /* ------------------------------------------------------------------ *
   * notifications
   *
   * Web Push, the browsers' own system - free, no app store, nothing to
   * install. What it can and cannot do depends on the device, and every
   * dead end below says so plainly instead of a button that does nothing:
   *   - Android and computers: works in Chrome, Edge and Firefox.
   *   - iPhone: ONLY from the Home Screen app (iOS 16.4 or later). Safari
   *     in a normal tab has no push at all, so the button would be a lie.
   * ------------------------------------------------------------------ */
  const PUSH_OK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const IS_STANDALONE = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
    || navigator.standalone === true;
  let pushState = null;      // null until checked; then "on" | "off" | "denied" | "ios" | "none"
  let pushChecking = false;
  let pushSavedThisSession = false;

  function b64uToU8(b64u) {
    const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
    const raw = atob((b64u + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }
  function deviceLabel() {
    const u = navigator.userAgent;
    const os = /iPhone|iPad|iPod/.test(u) ? "iPhone" : /Android/.test(u) ? "Android"
      : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Other";
    const br = /Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox"
      : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
    return os + (br ? " \u00b7 " + br : "") + (IS_STANDALONE ? " \u00b7 app" : "");
  }
  const dismissedUntil = () => { try { return Number(localStorage.getItem("cham-notify-later") || 0); } catch (e) { return 0; } };
  const dismissForAWeek = () => { try { localStorage.setItem("cham-notify-later", String(Date.now() + 7 * 864e5)); } catch (e) {} };

  async function checkPush() {
    if (pushChecking) return;
    pushChecking = true;
    try {
      if (!PUSH_OK) { pushState = IS_IOS && !IS_STANDALONE ? "ios" : "none"; return; }
      if (Notification.permission === "denied") { pushState = "denied"; return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      pushState = sub && Notification.permission === "granted" ? "on" : "off";
      // this browser already failed to sign up for lack of a push service: don't keep offering the button
      if (pushState === "off") { try { if (localStorage.getItem("cham-push-unsupported")) pushState = "none"; } catch (e) {} }
      /* keep this device's subscription on file for whoever is signed in */
      if (pushState === "on" && SESSION && window.ChamLive && !pushSavedThisSession) {
        pushSavedThisSession = true;
        window.ChamLive.savePushSub(sub.toJSON(), deviceLabel()).catch(() => { pushSavedThisSession = false; });
      }
    } catch (err) {
      console.warn("Ch\u1ea1m HQ: could not check notifications", err);
      pushState = "none";
    } finally {
      pushChecking = false;
      drawNotify();
    }
  }

  /* Some browsers have the buttons but no push service behind them (Ecosia,
     Brave with Google push messaging off, some Chromium builds): subscribing
     fails with a "push service" error, or never answers at all. A website
     can't add the service to a browser, so say plainly what will work, and
     stop asking on this browser. */
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("no answer"), { name: "TimeoutError" })), ms))]);
  const IS_BRAVE = Boolean(navigator.brave);
  const noPushService = () => { try { localStorage.setItem("cham-push-unsupported", "1"); } catch (e) {} };
  function pushFailText(err) {
    const t = ((err && (err.name + " " + err.message)) || "").toLowerCase();
    if (t.includes("permission") || t.includes("notallowed")) return "Notifications are blocked for this site. Allow them in the browser\u2019s site settings (the icon left of the web address), then try again.";
    if (IS_BRAVE) return "Brave keeps website notifications off by default. In Settings \u2192 Privacy and security, turn on \u201cUse Google services for push messaging\u201d, restart Brave, then try again.";
    return "This browser can\u2019t receive notifications from websites \u2014 it doesn\u2019t include the push service they need (Ecosia and a few others leave it out). Everything else on Ch\u1ea1m HQ works here; for notifications, open it once in Chrome, Edge or Safari and turn them on there.";
  }

  async function turnPushOn(btn, msg) {
    btn.disabled = true; btn.textContent = "Asking\u2026";
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { pushState = perm === "denied" ? "denied" : "off"; drawNotify(); return; }
      if (!navigator.serviceWorker.controller) await within(navigator.serviceWorker.register("sw.js"), 15000);
      const reg = await within(navigator.serviceWorker.ready, 15000);
      let sub = await within(reg.pushManager.getSubscription(), 15000);
      if (!sub) sub = await within(reg.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: b64uToU8(window.CHAM_PUSH_KEY)
      }), 15000);
      await window.ChamLive.savePushSub(sub.toJSON(), deviceLabel());
      pushSavedThisSession = true;
      pushState = "on";
      /* a local one, straight away, so they know this device can show them */
      await reg.showNotification("Notifications are on", {
        body: "You\u2019ll hear about new jobs, anything due, and a round-up at 9pm.",
        icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: "cham-on"
      });
      drawNotify();
    } catch (err) {
      console.error("Ch\u1ea1m HQ: turning notifications on failed", err);
      btn.disabled = false; btn.textContent = "Try again";
      msg.textContent = pushFailText(err);
      msg.classList.add("bad");
      const t = ((err && (err.name + " " + err.message)) || "").toLowerCase();
      if (!t.includes("permission") && !t.includes("notallowed")) noPushService();
    }
  }

  async function turnPushOff() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      if (sub) {
        await window.ChamLive.deletePushSub(sub.endpoint).catch(() => {});
        await sub.unsubscribe();
      }
    } catch (err) { console.warn(err); }
    pushState = "off";
    dismissForAWeek();
    drawNotify();
  }

  function renderNotify() {
    if (!SESSION || !window.ChamLive) { const b = $("notify-bar"); if (b) b.hidden = true; return; }
    if (pushState === null) { checkPush(); return; }
    drawNotify();
  }

  /* Buzz every device you have, to check. The sender on Peter's laptop picks
     it up within seconds; with the laptop off, GitHub does within ~15 min. */
  async function sendTest(e) {
    const b = e.currentTarget, txt = b.parentNode.querySelector(".nb-text");
    if (!SESSION || !window.ChamLive || !window.ChamLive.testPush) return;
    b.disabled = true; b.textContent = "Sending\u2026";
    let answered = false;
    const reset = () => { b.disabled = false; b.textContent = "Send me a test"; };
    try {
      await window.ChamLive.testPush(SESSION.personKey, SESSION.name, (n) => {
        answered = true;
        txt.textContent = n ? "\u2713 Sent to " + n + " of your devices \u2014 check your phone"
                            : "No devices found \u2014 tap Turn off, then turn it on again";
        reset();
      });
      setTimeout(() => {
        if (answered) return;
        txt.textContent = "Queued \u2014 it\u2019ll arrive within about 15 minutes";
        reset();
      }, 20000);
    } catch (err) {
      txt.textContent = "Couldn\u2019t send a test. " + (err.code || err.message || "");
      reset();
    }
  }

  function drawNotify() {
    const bar = $("notify-bar");
    if (!bar) return;
    bar.replaceChildren();
    bar.className = "";
    if (!SESSION || !window.ChamLive || pushState === null) { bar.hidden = true; return; }

    const msg = el("span", { class: "nb-msg" });

    if (pushState === "on") {
      bar.className = "nb nb-on";
      bar.append(
        el("span", { class: "nb-dot", "aria-hidden": "true" }),
        el("span", { class: "nb-text", text: "Notifications on for this device" }),
        el("button", { class: "nb-link nb-test", type: "button", text: "Send me a test", onclick: sendTest }),
        el("button", { class: "nb-link", type: "button", text: "Turn off", onclick: turnPushOff })
      );
      bar.hidden = false;
      return;
    }

    const nudgedBy = SESSION && SESSION.nudged ? (PEOPLE[SESSION.nudged.by] ? PEOPLE[SESSION.nudged.by].name : "An admin") : null;
    if (!nudgedBy && Date.now() < dismissedUntil()) { bar.hidden = true; return; }

    const later = el("button", { class: "nb-link", type: "button", text: "Not now",
      onclick: () => { dismissForAWeek(); bar.hidden = true; } });

    bar.className = "nb" + (nudgedBy ? " nb-nudged" : "");
    if (nudgedBy) bar.append(el("div", { class: "nb-ask", text: nudgedBy + " asked you to turn these on \u2014 it takes ten seconds." }));
    if (pushState === "ios") {
      bar.append(el("div", { class: "nb-body" }, [
        el("b", { text: "Want notifications on your iPhone?" }),
        el("span", { text: "Apple only allows them from the Home Screen app. Tap Share \u2192 Add to Home Screen, open Ch\u1ea1m HQ from your Home Screen, sign in, and the button will be here." })
      ]), later);
    } else if (pushState === "denied") {
      bar.append(el("div", { class: "nb-body" }, [
        el("b", { text: "Notifications are blocked for this site" }),
        el("span", { text: "Click the padlock next to the web address, set Notifications to Allow, then reload." })
      ]), later);
    } else if (pushState === "none") {
      bar.append(el("div", { class: "nb-body" }, [
        el("b", { text: "This browser can\u2019t do notifications" }),
        el("span", { text: "It doesn\u2019t include the push service website notifications need (Ecosia and a few others leave it out). Everything else works here \u2014 for notifications, open Ch\u1ea1m HQ once in Chrome, Edge or Safari and turn them on there, or on iPhone use the Home Screen app." })
      ]), later);
    } else {
      const go = el("button", { class: "au-go", type: "button", text: "Turn on notifications" });
      go.addEventListener("click", () => turnPushOn(go, msg));
      bar.append(el("div", { class: "nb-body" }, [
        el("b", { text: "Get told, instead of checking" }),
        el("span", { text: "When you\u2019re given a job, when something\u2019s due, and a round-up of the day at 9pm." }),
        msg
      ]), el("div", { class: "nb-btns" }, [go, later]));
    }
    bar.hidden = false;
  }

  if (PUSH_OK) {
    navigator.serviceWorker.addEventListener("message", (e) => {
      if (e.data && e.data.type === "push-resubscribe") { pushSavedThisSession = false; pushState = null; renderNotify(); }
    });
  }

  /** can the signed-in person move this particular job? */
  function canEdit(t) {
    if (!SESSION || !window.ChamLive || !t.id) return false;
    return SESSION.admin || SESSION.personKey === t.who;
  }

  const STATUS = {
    open:    { label: "open" },
    doing:   { label: "in progress" },
    blocked: { label: "blocked" },
    late:    { label: "overdue" },
    done:    { label: "done" }
  };

  /* ------------------------------------------------------------------ *
   * state
   * ------------------------------------------------------------------ */
  const S = {
    view: "me",
    person: "all",
    status: "live",           // live = everything except done
    updPerson: "all",
    trackSort: "behind",
    photoPerson: "all",
    merchGroup: "all",
    moneyKind: "out",
    moneyShow: "all",
    month: (() => { const d = fromIso(TODAY); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
    selected: TODAY
  };

  const VIEWS = ["me","updates","calendar","tasks","operations","money","sponsors","merch","tracker","photos"];   // the menu's order
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setView(btn.dataset.view));
    btn.addEventListener("keydown", (e) => {
      const visible = VIEWS.filter(view => !$("tab-" + view).hidden);
      const i = visible.indexOf(btn.dataset.view);
      const N = visible.length;
      if (e.key === "ArrowRight") { e.preventDefault(); setView(visible[(i+1)%N]); $("tab-"+visible[(i+1)%N]).focus(); }
      if (e.key === "ArrowLeft")  { e.preventDefault(); setView(visible[(i+N-1)%N]); $("tab-"+visible[(i+N-1)%N]).focus(); }
    });
  });
  function setView(v) {
    if (v === "operations" && $("tab-operations").hidden) v = "me";
    S.view = v;
    document.body.dataset.view = v;            // lets the stylesheet show team-wide blocks on team tabs only
    // photos and designs are heavy: they download the first time their tab opens
    if (v === "photos" && window.ChamLive && window.ChamLive.wantPhotos) window.ChamLive.wantPhotos();
    if (v === "merch" && window.ChamLive && window.ChamLive.wantMerch) window.ChamLive.wantMerch();
    // every page opens with its title and one line; the team-wide strip follows them on the team pages
    const glance = document.querySelector(".glance"), pageHint = $("view-" + v) && $("view-" + v).querySelector(":scope > p.hint");
    if (glance && pageHint && (v === "updates" || v === "tasks")) pageHint.after(glance);
    if (location.hash.slice(1) !== v) {
      try { history.replaceState(null, "", location.pathname + location.search + (v === "me" ? "" : "#" + v)); } catch (e) {}
    }
    VIEWS.forEach((n) => {
      $("tab-"+n).setAttribute("aria-selected", String(n === v));
      $("view-"+n).hidden = n !== v;
    });
    renderNow();
  }

  /* ------------------------------------------------------------------ *
   * render
   * ------------------------------------------------------------------ */
  /* Firestore can deliver several snapshots in a burst when the page opens
     (tasks, updates, money, photos...). Each one asks for a render; they
     are folded into a single render on the next frame. A tab click renders
     straight away. */
  let renderQueued = false;
  function render() {
    if (renderQueued) return;
    renderQueued = true;
    // next frame - or, if the tab is in the background (browsers pause
    // frames there), a quarter of a second, so an update is never stuck
    const go = () => { if (renderQueued) renderNow(); };
    requestAnimationFrame(go);
    setTimeout(go, 250);
  }
  /* ------------------------------------------------------------------ *
   * parts of a page: Money and Tracker show one part at a time, picked
   * from a switcher under the title. A part with nothing in it hides its
   * button; the choice is remembered on this device.
   * ------------------------------------------------------------------ */
  const SUBVIEWS = {
    money: [["overview", "Overview"], ["log", "Transactions"], ["orders", "Pre-orders"]],
    tracker: [["team", "Team"], ["points", "Points"], ["activities", "Activities"]]
  };
  const SUB = (() => { try { return JSON.parse(localStorage.getItem("cham-sub") || "{}"); } catch (e) { return {}; } })();
  const subHasContent = (part) => [...part.children].some((c) => !c.hidden && (c.childElementCount || c.textContent.trim()));
  function showSub(view, key) {
    SUB[view] = key;
    try { localStorage.setItem("cham-sub", JSON.stringify(SUB)); } catch (e) {}
    renderSubnav(view);
  }
  function renderSubnav(view) {
    const nav = document.querySelector('.subnav[data-for="' + view + '"]');
    if (!nav) return;
    const parts = [...document.querySelectorAll("#view-" + view + " > .subview")];
    const live = SUBVIEWS[view].filter(([k]) => { const p = parts.find((x) => x.dataset.sub === k); return p && subHasContent(p); });
    const cur = live.some(([k]) => k === SUB[view]) ? SUB[view] : (live[0] || SUBVIEWS[view][0])[0];
    nav.hidden = live.length < 2;
    nav.replaceChildren(...live.map(([k, label]) => el("button", {
      class: "sub-b", type: "button", role: "tab", "aria-selected": String(k === cur), text: label,
      onclick: () => showSub(view, k) })));
    parts.forEach((p) => { p.hidden = p.dataset.sub !== cur; });
  }

  function renderNow() {
    renderQueued = false;
    renderGlance();
    renderNotify();
    renderFab();
    if (S.view === "updates") { renderPolls(); renderPollNew(); renderCountdown(); renderAnnounce(); renderWhosOn(); renderSystem(); renderDrafts(); renderRequests(); renderFeed(); renderUpdateAdmin(); renderToolbar(); }
    if (S.view === "me") renderMe();
    if (S.view === "calendar") { renderMeetings(); renderCalendar(); }
    if (S.view === "sponsors") renderSponsors();
    if (S.view === "tasks") renderTasks();
    if (S.view === "money") { renderSales(); renderMoney(); }
    if (S.view === "photos") renderPhotos();
    if (S.view === "merch") renderMerch();
    if (S.view === "tracker") { renderImpact(); renderTracker(); }
    if (SUBVIEWS[S.view]) renderSubnav(S.view);
    renderAdmin();
  }

  function liveTasks() { return TASKS.filter((t) => t.status !== "done"); }

  /* A job with a due date IS a date in the calendar. Anything without one
     drops into "Waiting on a date", which is the honest place for it. */
  /* The plan's own dates (EVENTS, UNDATED) come from the base data, which
     the site can't write. Editing one saves a copy in /events that
     "replaces" it (and removing one saves a hidden copy), so the plan
     item steps aside and the copy shows instead. */
  const planKey = (e) => (e.date || "undated") + "|" + e.title;
  /* plan dates that step aside: ones edited or removed here, and ones an
     admin has since set up as an event of the same name (the countdown's
     "Halloween sale" is the plan's "Halloween sale", not a second one) */
  const bare = (t) => String(t || "").toLowerCase().replace(/^target:\s*/, "").trim();
  function replaced() {
    const out = new Set((EVDB || []).map((e) => e.replaces).filter(Boolean));
    const named = new Set((EVDB || []).filter((e) => !e.hidden && e.name).map((e) => bare(e.name)));
    EVENTS.concat(UNDATED).forEach((e) => { if (named.has(bare(e.title))) out.add(planKey(e)); });
    return out;
  }
  const evShown = (e) => !e.hidden && e.name;
  function dbEntry(e) {
    return { date: e.date, title: e.name, ev: e,
      sub: e.sub || (e.locked ? "Locked in" : "Target date, not locked yet"),
      state: e.date && e.date < TODAY ? "past" : e.locked ? "confirmed" : "target" };
  }

  function calEvents() {
    const gone = replaced();
    const fromPlan = EVENTS.filter((e) => !gone.has(planKey(e))).map((e) => ({ ...e, plan: e }));
    const fromDb = (EVDB || []).filter((e) => evShown(e) && e.date).map(dbEntry);
    const fromTasks = TASKS.filter((t) => t.due).map((t) => ({
      date: t.due,
      title: t.title,
      sub: (PEOPLE[t.who] ? PEOPLE[t.who].name : t.who) + (t.note ? " \u00b7 " + t.note : ""),
      state: t.status === "done" ? "past" : (t.due < TODAY ? "late" : "confirmed"),
      task: t
    }));
    const fromMeetings = (MEETINGS || []).filter((m) => m.date).map((m) => ({
      date: m.date, title: "Meeting: " + m.title,
      sub: m.people.map((k) => PEOPLE[k] ? PEOPLE[k].name : k).join(", "),
      state: m.date < TODAY ? "past" : "confirmed",
      meeting: m
    }));
    return fromPlan.concat(fromDb, fromTasks, fromMeetings);
  }

  function calUndated() {
    const gone = replaced();
    const fromPlan = UNDATED.filter((u) => !gone.has(planKey(u))).map((u) => ({ ...u, plan: u }));
    const fromDb = (EVDB || []).filter((e) => evShown(e) && !e.date).map(dbEntry);
    const fromTasks = TASKS.filter((t) => !t.due && t.status !== "done").map((t) => ({
      title: t.title,
      sub: (PEOPLE[t.who] ? PEOPLE[t.who].name : t.who) + " \u00b7 nobody has set a date",
      task: t
    }));
    return fromPlan.concat(fromDb, fromTasks);
  }

  function renderGlance() {
    const live = liveTasks();
    const late = TASKS.filter((t) => t.status === "late" || (t.due && t.status !== "done" && t.due < TODAY));
    $("g-open").textContent = "";
    $("g-open").appendChild(el("b", { text: String(live.length) }));
    $("g-open").appendChild(document.createTextNode(" across " + new Set(live.map((t) => t.who)).size + " people"));

    const gl = $("g-late");
    gl.className = "v" + (late.length ? " warn" : "");
    gl.textContent = late.length ? late.length + (late.length === 1 ? " job past its date" : " jobs past their date") : "Nothing overdue";

    const next = calEvents().filter((e) => e.date >= TODAY && e.state !== "past").sort((a,b) => a.date < b.date ? -1 : 1)[0];
    $("g-next").textContent = next ? pretty(next.date) + " · " + next.title : "Nothing dated";

    $("g-block").textContent = "School approval for the sale";

    $("n-updates").textContent = DAYS.length;
    $("n-calendar").textContent = calEvents().filter((e) => e.date >= TODAY && e.state !== "past").length + calUndated().length;
    $("n-tasks").textContent = liveTasks().length;
    $("n-tracker").textContent = TASKS.filter((t) => t.status === "done").length;
    $("n-photos").textContent = PHOTOS ? PHOTOS.length : "";
    $("n-merch").textContent = MERCH ? MERCH.length : "";
    $("n-sponsors").textContent = SPONSORS ? SPONSORS.filter((x) => x.stage !== "no").length : "";
    const need = SESSION ? meNeeds().length : 0;
    $("n-me").textContent = need ? String(need) : "";
    $("n-me").classList.toggle("hot", need > 0);
    /* for Thuan the useful number is what has not reached the sheet yet */
    $("n-money").textContent = LEDGER ? (LEDGER.filter((m) => m.status === "new").length || "") : "";

    const cr = fromIso(CHAT_READ);
    $("stamp").textContent = cr ? "Chat read to " + pretty(CHAT_READ) + " " + cr.getFullYear() : "";
  }

  /* ----- updates ----- */
  /* ------------------------------------------------------------------ *
   * one line that says what a day added up to, worked out from what the
   * site recorded - so it is counted, not guessed
   * ------------------------------------------------------------------ */
  function daySummary(items) {
    const n = (ev) => items.filter((i) => i.event === ev).length;
    const done = n("done"), stuck = n("stuck"), given = n("assign"), pics = n("photos");
    const out = items.filter((i) => i.event === "money" && i.kind === "out" && typeof i.amount === "number")
                     .reduce((a, i) => a + i.amount, 0);
    const inn = items.filter((i) => i.event === "money" && i.kind === "in" && typeof i.amount === "number")
                     .reduce((a, i) => a + i.amount, 0);
    const said = items.filter((i) => !i.auto).length;

    const bits = [];
    if (done)  bits.push([done + " finished", "ok"]);
    if (stuck) bits.push([stuck + " stuck", "bad"]);
    if (given) bits.push([given + " new job" + (given === 1 ? "" : "s"), ""]);
    if (out)   bits.push([fmtVnd(out) + " spent", ""]);
    if (inn)   bits.push([fmtVnd(inn) + " in", "ok"]);
    if (pics)  bits.push([pics + " photo post" + (pics === 1 ? "" : "s"), ""]);
    if (said && bits.length) bits.push([said + " update" + (said === 1 ? "" : "s"), ""]);
    /* a day that is only people's words needs no counting line */
    if (!bits.length) return null;

    const line = el("div", { class: "daysum", "aria-label": "The day in short" });
    bits.forEach(([t, tone], i) => {
      if (i) line.appendChild(el("span", { class: "ds-sep", "aria-hidden": "true", text: "\u00b7" }));
      line.appendChild(el("span", { class: "ds-bit" + (tone ? " " + tone : ""), text: t }));
    });
    return line;
  }

  function renderFeed() {
    const box = $("upd-filters");
    if (!box.childElementCount) {
      const who = ["all"].concat([...new Set(DAYS.flatMap((d) => d.items.map((i) => i.who)))]);
      who.forEach((k) => {
        box.appendChild(el("button", {
          class: "chipbtn" + (k === "all" ? " plain" : ""),
          "aria-pressed": String(S.updPerson === k),
          "data-k": k,
          onclick: () => { S.updPerson = k; syncPressed(box, k); renderFeed(); }
        }, k === "all" ? [document.createTextNode("Everyone")]
                       : [avatar(k), el("span", { text: PEOPLE[k].name })]));
      });
    }

    const feed = $("feed");
    feed.innerHTML = "";
    let shown = 0;
    DAYS.forEach((day) => {
      const items = day.items.filter((i) => S.updPerson === "all" || i.who === S.updPerson);
      if (!items.length) return;
      shown++;
      const head = el("header", {}, [
        el("span", { class: "date", text: day.date ? pretty(day.date) : day.label }),
        day.date ? el("span", { class: "rel", text: relDay(day.date) }) : null,
        day.tag ? el("span", { class: "tagline", text: day.tag }) : null
      ]);
      const sum = daySummary(day.items);
      const bullets = el("div", { class: "bullets" });
      items.forEach((i) => {
        const row = el("div", { class: "bullet" + (i.key ? " key" : "") + (i.auto ? " auto" : ""), "data-sk": feedKey(day, i) }, [
          avatar(i.who), richText(i.text)
        ]);
        /* only entries that came from the database can be removed here;
           the ones from data.json are edited in the file */
        if (i.id && SESSION && window.ChamLive && (SESSION.admin || SESSION.personKey === i.who)) {
          row.appendChild(el("button", {
            class: "bullet-x", type: "button", title: "Remove this line",
            "aria-label": "Remove this line", text: "\u00d7",
            onclick: async (e) => {
              if (!tapTwice(e.currentTarget, "Remove?")) return;
              try { await window.ChamLive.deleteUpdate(i.id); }
              catch (err) { window.alert("Could not remove it. " + (err.code || err.message)); }
            }
          }));
        }
        bullets.appendChild(row);
      });
      feed.appendChild(el("article", { class: "card day-card" }, [head, sum, bullets]));
    });
    if (!shown) feed.appendChild(el("div", { class: "empty-state", text: "Nothing from them in the chat this stretch." }));

    const m = $("money");
    if (!m.childElementCount) {
      MONEY.forEach((x) => m.appendChild(el("div", { class: "card" }, [
        el("div", { class: "fig", text: x.fig }),
        el("div", { class: "lbl", text: x.lbl })
      ])));
    }
  }

  function syncPressed(box, k) {
    box.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === k)));
  }

  /* ----- calendar ----- */
  /* ------------------------------------------------------------------ *
   * writing the feed - admins only
   *
   * Two ways in: one line at a time, or paste a whole day out of the chat
   * and sort it into lines here. Either way it goes straight to the
   * database and shows up on everyone's phone.
   * ------------------------------------------------------------------ */
  function peopleOptions(sel) {
    Object.keys(PEOPLE)
      .filter((k) => !/^Left /.test(PEOPLE[k].role || ""))
      .forEach((k) => sel.appendChild(el("option", { value: k, text: PEOPLE[k].name })));
    return sel;
  }

  /* ------------------------------------------------------------------ *
   * reading a pasted chat
   *
   * Instagram does not paste as "Bach: hello". It puts the sender's name
   * on its own line and then their messages underneath, until the next
   * name. It also drops in timestamps, "Seen", reaction lines and other
   * furniture. This walks the lines keeping track of who is talking.
   * ------------------------------------------------------------------ */

  /** which Chạm person, if any, a line names */
  function whoIsThis(raw) {
    const line = String(raw).trim().replace(/[:\u2013-]\s*$/, "").toLowerCase();
    if (!line || line.length > 32) return null;
    const words = line.split(/\s+/);
    if (words.length > 4) return null;
    for (const k of Object.keys(PEOPLE)) {
      if (k === "team") continue;
      const name = (PEOPLE[k].name || "").toLowerCase();
      if (line === k || line === name) return k;
      /* display names like "Peter Gallagher" or "thuan__17" */
      if (words.some((w) => w.replace(/[^a-z\u00C0-\u1EF9]/g, "") === k
                         || w.replace(/[^a-z\u00C0-\u1EF9]/g, "") === name)) return k;
    }
    return null;
  }

  const CHAT_NOISE = [
    /^\d{1,2}:\d{2}(\s*[ap]m)?$/i,          // 9:41 PM
    /^(today|yesterday|now|just now)$/i,
    /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i,
    /^(seen|delivered|sent|you sent|active now)\b/i,
    /^\d+\s+active( today)?$/i,
    /^(liked|loved|reacted|replied)\b/i,
    /replied to (you|themselves|a message)/i,
    /^(enter|message|send|aa)$/i,
    // the furniture a real Instagram copy drags along with it
    /^user[\s-]?avatar$/i,
    /^user[\s-]?profile[\s-]?picture$/i,
    /^(profile )?photo$/i,
    /^this (photo|video) can only be/i,
    /^use the mobile app/i,
    /^(you )?(sent|forwarded) (a|an) /i,
    /^\d+ (new )?messages?$/i,
    /^(reply|forward|copy|unsend|remove)$/i,
    /^open photo/i
  ];
  function isNoise(line) {
    const t = line.trim();
    if (!t) return true;
    if (t.length < 2) return true;
    if (!/[a-z\u00C0-\u1EF9\d]/i.test(t)) return true;   // emoji or punctuation only
    return CHAT_NOISE.some((re) => re.test(t));
  }

  /* Is this line chatter or something worth recording? A guess, made in
     the open: every line still shows, chatter just starts un-ticked, and
     one click keeps it. Anything with a number, a date, money, or a
     decision in it is kept, however short. */
  const KEEP_SIGNAL = new RegExp([
    "\\d",                                                     // amounts, dates, times, counts
    "\\b(today|tomorrow|tonight|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|deadline|due|by then)\\b",
    "\\b(k|tr|vnd|dong|price|cost|budget|paid|pay|spent|bought|sell|sold|profit|money|fund)\\b",
    "\\b(approved|approve|decided|decide|confirmed|confirm|agreed|cancel|cancelled|postpone|moved|booked)\\b",
    "\\b(need|needs|will|going to|gonna|must|should|plan|planned|assigned|finished|done|sent|submitted|started)\\b",
    "\\b(meeting|sale|event|proposal|design|merch|poster|order|form|sheet|deck|slides)\\b"
  ].join("|"), "i");
  const FILLER = /^(ok(ay)?|k+|yes+|yeah+|ya|yep|yup|no+|nope|lol+|lmao+|ha(ha)+|h+a+|hha+|he(he)+|omg|same|true|fr|bruh+|nice|cool|thanks?|thank you|ty|sure|wait|what|huh|oh+|ah+|hmm+|damn|bro|guys|oh yeah( guys)?|good job|gj|gl|w|l)[.!?\s]*$/i;

  /* ...and is it about Chạm at all? Its work words (English or Vietnamese),
     an amount of money, or a word from a job or event on the board. Dates
     and "gonna" alone don't count - the chat is full of both. The same test
     as the 9pm wrap (CHAM_TOPIC in scripts/ig_wrap.py). */
  const CHAM_TOPIC = new RegExp([
    "\\bch[a\u1ea1]m\\b", "\\bhq\\b", "\\bwebsite\\b", "\\bsite\\b",
    "\\b(sales?|bake|merch|bracelets?|cookies?|ice ?cream|raffles?|lucky draws?|fundrais\\w*|charity|donat\\w*|sponsor\\w*)\\b",
    "\\b(events?|meetings?|agenda|booth|stall|venue|volunteer\\w*|orphanage|kids|children)\\b",
    "\\b(posters?|flyers?|banners?|logo|designs?|canva|deck|slides?|proposals?|captions?|reels?|photoshoot|printing|stickers?|shirts?|totes?)\\b",
    "\\b(budget|invoices?|receipts?|reimburs\\w*|profit|revenue|income|expenses?|funds?|money|prices?|costs?|paid|spent|orders?|pre-?orders?|pickup|vendors?|suppliers?|finance\\w*)\\b",
    "\\b(jobs?|tasks?|deadline|interest form|spreadsheet|the sheet|advisor|permission)\\b",
    "b[a\u00e1]n h[a\u00e0]ng|ti[e\u1ec1]n|quy[e\u00ea]n g[o\u00f3]p|t[a\u00e0]i tr[o\u1ee3]|s[u\u1ef1] ki[e\u1ec7]n|h[o\u1ecd]p nh[o\u00f3]m|\u0111[o\u01a1]n h[a\u00e0]ng|ng[a\u00e2]n s[a\u00e1]ch|chi ph[i\u00ed]|tr[e\u1ebb] em"
  ].join("|"), "i");
  const MONEY_SAID = /\d[\d.,]*\s*(k|tr|tri\u1ec7u|ngh\u00ecn|ng\u00e0n|vnd|vn\u0111|\u0111|dong|usd)(?![a-z])|\$\s*\d/i;
  const BOARD_SKIP = new Set(("with from into about before after make have give start update plan plans list check send help "
    + "some more what when every page each this that their ask group tab new log collect ideas people things look done open "
    + "account activity approved baby break calendar content custom draw edit everyone figure film find finish form goal "
    + "history idea kept lock main option over overall photo pics post problem real review role school size solve started "
    + "summer system take track updated video report generate replacement revised organise interest time week today later "
    + "first last next good better still").split(" "));
  const stem = (w) => (w.length > 4 ? w.replace(/s+$/, "") : w);
  function boardWords() {
    const names = new Set();
    Object.entries(PEOPLE).forEach(([k, p]) => { names.add(k); names.add(String(p.name || "").toLowerCase()); });
    const words = new Set();
    TASKS.map((t) => t.title).concat(EVENTS.map((e) => e.title)).forEach((title) => {
      (String(title || "").toLowerCase().match(/[a-z\u00c0-\u1ef9]+/g) || []).forEach((w) => {
        w = stem(w);
        if (w.length >= 4 && !BOARD_SKIP.has(w) && !names.has(w)) words.add(w);
      });
    });
    return words;
  }
  function aboutCham(text, board) {
    const t = String(text);
    if (CHAM_TOPIC.test(t) || MONEY_SAID.test(t)) return true;
    return (t.toLowerCase().match(/[a-z\u00c0-\u1ef9]+/g) || []).some((w) => board.has(stem(w)));
  }

  function isChatter(text, board) {
    const t = String(text).trim();
    if (!t) return true;
    if (FILLER.test(t)) return true;
    if (/^@[\w.]+\s*$/.test(t)) return true;                    // a bare @mention
    return !aboutCham(t, board || boardWords());
  }

  /** a pasted chat -> [{who, text}], attributing by the name headings */
  function parseChat(text) {
    const out = [];
    let current = "team";
    String(text).split(/\r?\n/).forEach((raw) => {
      const line = raw.trim();
      if (!line) return;

      /* "Bach: we met Mr Marshall" - still supported */
      const inline = /^\s*([A-Za-z\u00C0-\u1EF9 ._]{1,24}?)\s*[:\u2013-]\s+(.*)$/.exec(line);
      if (inline) {
        const k = whoIsThis(inline[1]);
        if (k) { out.push({ who: k, text: inline[2].trim() }); current = k; return; }
      }

      /* a name on its own line: everything after it is theirs */
      const head = whoIsThis(line);
      if (head) { current = head; return; }

      if (isNoise(line)) return;
      out.push({ who: current, text: line });
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * tonight's chat wrap, waiting for a look
   *
   * The nightly job reads the chat and sorts it, but it never posts on its
   * own: a filter is a guess, and a group chat has things in it that should
   * not sit under people's names. It lands here instead, with chatter
   * already un-ticked, and one tap posts the rest.
   * ------------------------------------------------------------------ */
  /* A wrap card is kept between renders (tab switches, live updates), so
     the ticks and edits an admin has made are never wiped mid-review. */
  const DRAFT_CARDS = new Map();          // draft id -> { sig, node }
  function renderDrafts() {
    const box = $("chat-drafts");
    if (!box) return;
    box.replaceChildren(outboxLine());
    if (!SESSION || !SESSION.admin || !DRAFTS || !DRAFTS.length || !window.ChamLive) { DRAFT_CARDS.clear(); return; }

    const live = new Set(DRAFTS.map((d) => d.id));
    [...DRAFT_CARDS.keys()].forEach((id) => { if (!live.has(id)) DRAFT_CARDS.delete(id); });
    DRAFTS.slice().sort((a, b) => b.date.localeCompare(a.date)).forEach((d) => {
      const sig = JSON.stringify(d.lines);
      const had = DRAFT_CARDS.get(d.id);
      if (had && had.sig === sig) { box.appendChild(had.node); return; }
      const rows = el("div", { class: "drafts" });
      d.lines.forEach((ln) => {
        const keep = el("input", { type: "checkbox", "aria-label": "Post this line" });
        keep.checked = ln.keep !== false;
        const w = peopleOptions(el("select", { class: "ad-in", "aria-label": "Who said it" }));
        w.value = ln.who || "team";
        const t = el("input", { class: "ad-in wide", type: "text", value: ln.text || "", "aria-label": "What was said" });
        const row = el("div", { class: "draft" + (keep.checked ? "" : " chatter") }, [
          el("label", { class: "ad-check keep" }, [keep]), w, t
        ]);
        keep.addEventListener("change", () => { row.classList.toggle("chatter", !keep.checked); count(); });
        row._read = () => ({ who: w.value, text: t.value.trim(), keep: keep.checked, key: Boolean(ln.key) });
        rows.appendChild(row);
      });

      const msg = el("span", { class: "ad-msg" });
      const post = el("button", { class: "au-go", type: "button" });

      /* the short version for the Instagram group chat: shown before
         anything goes, ticked by default, and editable. It follows the
         ticks above until you type in it yourself. */
      const gcOn = el("input", { type: "checkbox", checked: true });
      const gcText = el("textarea", { class: "ad-area gc-text", rows: "6", maxlength: "1000", "aria-label": "Message for the group chat" });
      let gcEdited = false;
      gcText.addEventListener("input", () => { gcEdited = true; });
      gcOn.addEventListener("change", () => { gcText.hidden = !gcOn.checked; });
      const ticked = () => [...rows.children].map((r) => r._read()).filter((r) => r.keep && r.text);
      const count = () => {
        const n = ticked().length;
        post.textContent = n ? "Post " + n + " line" + (n === 1 ? "" : "s") : "Nothing ticked";
        post.disabled = !n;
        if (!gcEdited) gcText.value = chatShort(d.date, ticked());
      };
      rows.addEventListener("input", count);
      count();

      post.addEventListener("click", async () => {
        const keep = ticked();
        const gc = gcOn.checked ? gcText.value.trim() : "";
        post.disabled = true; post.textContent = "Posting\u2026";
        try {
          await window.ChamLive.addUpdates(keep.map((r) => ({ date: d.date, who: r.who, text: r.text, key: r.key, tag: "From the chat" })));
        } catch (err) {
          msg.textContent = "Did not post. " + (err.code || err.message);
          msg.classList.add("bad");
          count();
          return;
        }
        /* the feed is up whatever happens next; the group chat is extra */
        if (gc) {
          try {
            const me = SESSION.personKey;
            await window.ChamLive.queueGroupChat({ date: d.date, text: gc, by: me, byName: PEOPLE[me] ? PEOPLE[me].name : me });
            toast("Posted. The group chat message is queued");
          } catch (err) {
            toast("Posted to Updates, but the group chat message didn\u2019t queue. " + (err.code || err.message));
          }
        } else toast("Posted to Updates");
        try { await window.ChamLive.setDraftStatus(d.id, "posted"); }
        catch (err) { msg.textContent = "Posted, but couldn\u2019t close the wrap. " + (err.code || err.message); msg.classList.add("bad"); }
      });
      const drop = el("button", { class: "act ghost", type: "button", text: "Discard it",
        onclick: async (e) => {
          if (!tapTwice(e.currentTarget, "Tap again to discard")) return;
          try { await window.ChamLive.setDraftStatus(d.id, "discarded"); }
          catch (err) { msg.textContent = "Did not save. " + (err.code || err.message); msg.classList.add("bad"); }
        } });

      const kept = d.lines.filter((l) => l.keep !== false).length;
      const card = el("section", { class: "admin chatwrap" }, [
        el("div", { class: "cw-head" }, [
          el("h3", { class: "grp", text: "Chat wrap for " + pretty(d.date) }),
          el("span", { class: "cw-sub", text: d.lines.length + " lines read, " + kept + " look worth keeping. Nothing is posted until you say." })
        ]),
        rows,
        el("div", { class: "gc" }, [
          el("label", { class: "sp-lbl gc-on" }, [gcOn, document.createTextNode(" Also post to the group chat")]),
          gcText
        ]),
        el("div", { class: "adrow" }, [post, drop, msg])
      ]);
      DRAFT_CARDS.set(d.id, { sig, node: card });
      box.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------ *
   * Quick polls. An admin asks from the toolbar; everyone gets a push and
   * sees open polls at the top of Updates, votes with one tap, and can
   * change their vote until it closes. Results are bars. Admins see who
   * hasn't answered by name; everyone else sees how many.
   * ------------------------------------------------------------------ */
  const pollEnd = (p) => p.closedAt || (p.status === "closed" ? p.at : p.closesAt);
  const pollIsOpen = (p) => p.status === "open" && (!p.closesAt || p.closesAt.getTime() > Date.now());
  const everyoneKeys = () => Object.keys(PEOPLE).filter((k) => k !== "team" && !/^Left /.test(PEOPLE[k].role || ""));
  function pollTally(p) {
    const votes = (VOTES || []).filter((v) => v.poll === p.id && v.choice >= 0 && v.choice < p.options.length);
    const counts = p.options.map((_, i) => votes.filter((v) => v.choice === i).length);
    return { votes, counts, total: votes.length, mine: SESSION ? votes.find((v) => v.email === SESSION.email) : null };
  }
  function pollResult(p) {
    const { counts, total } = pollTally(p);
    if (!total) return "nobody answered";
    const top = Math.max(...counts), win = p.options.filter((_, i) => counts[i] === top);
    return win.length > 1 ? win.join(" and ") + " tied (" + top + " each)" : win[0] + " (" + top + " of " + total + " vote" + (total === 1 ? "" : "s") + ")";
  }

  function renderPolls() {
    const box = $("polls");
    if (!box) return;
    if (!SESSION || !POLLS || !VOTES) { box.replaceChildren(); return; }
    // open ones, and ones that closed in the last two days (so people see how it came out)
    const shown = POLLS.filter((p) => pollIsOpen(p) || (pollEnd(p) && Date.now() - pollEnd(p).getTime() < 2 * 864e5))
      .sort((a, b) => Number(pollIsOpen(b)) - Number(pollIsOpen(a)) || b.at - a.at);
    const admin = Boolean(SESSION.admin);
    // redraw the moment the next open poll reaches its closing time
    clearTimeout(renderPolls.timer);
    const next = Math.min(...shown.filter((p) => pollIsOpen(p) && p.closesAt).map((p) => p.closesAt.getTime() - Date.now()));
    if (isFinite(next)) renderPolls.timer = setTimeout(renderPolls, Math.min(next + 500, 2 ** 31 - 1));
    box.replaceChildren(...shown.map((p) => {
      const open = pollIsOpen(p);
      const { votes, counts, total, mine } = pollTally(p);
      const voters = new Set(votes.map((v) => v.who));
      const all = everyoneKeys(), notYet = all.filter((k) => !voters.has(k));
      const answered = all.filter((k) => voters.has(k)).length;
      const byName = PEOPLE[p.by] ? PEOPLE[p.by].name : "An admin";
      const when = open ? (p.closesAt ? "closes " + relDay(isoDay(p.closesAt)) : "open") : "closed \u00b7 " + pollResult(p);
      const opts = p.options.map((o, i) => {
        const pct = total ? Math.round(counts[i] / total * 100) : 0;
        const isMine = Boolean(mine && mine.choice === i);
        const bar = el("span", { class: "poll-bar", "aria-hidden": "true" });
        bar.style.width = pct + "%";
        return el("button", { class: "poll-opt" + (isMine ? " mine" : ""), type: "button", disabled: !open,
          "aria-pressed": String(isMine), "aria-label": o + ", " + counts[i] + " vote" + (counts[i] === 1 ? "" : "s") + (isMine ? ", your vote" : ""),
          onclick: async (e) => {
            if (!open || isMine) return;
            const group = e.currentTarget.parentNode;
            group.querySelectorAll("button").forEach((b) => { b.disabled = true; });
            try { await window.ChamLive.vote(p.id, i, SESSION.personKey); }
            catch (err) { toast("Your vote didn\u2019t save. " + (err.code || err.message)); group.querySelectorAll("button").forEach((b) => { b.disabled = false; }); }
          } }, [bar,
          el("span", { class: "poll-o", text: (isMine ? "\u2713 " : "") + o }),
          el("span", { class: "poll-n", text: total ? counts[i] + " \u00b7 " + pct + "%" : "" })]);
      });
      const who = admin ? (notYet.length ? "Not answered yet: " + notYet.map((k) => PEOPLE[k].name).join(", ") : "Everyone has answered")
        : (notYet.length ? notYet.length + (notYet.length === 1 ? " person hasn\u2019t" : " people haven\u2019t") + " answered yet" : "Everyone has answered");
      const close = admin && open && p.status === "open" ? el("button", { class: "act ghost", type: "button", text: "Close poll", onclick: async (e) => {
        const b = e.currentTarget;
        if (!tapTwice(b, "Tap again to close")) return;
        b.disabled = true;
        try {
          await window.ChamLive.closePoll(p.id);
          logActivity({ who: SESSION.personKey, ref: p.id, event: "pollclosed", text: "Poll closed: **" + p.question + "** \u2192 " + pollResult(p) });
        } catch (err) { b.disabled = false; toast("Didn\u2019t close. " + (err.code || err.message)); }
      } }) : null;
      const del = admin ? el("button", { class: "act ghost danger", type: "button", text: "Delete poll",
        title: "Delete this poll, its votes and its lines in the feed", onclick: async (e) => {
        const b = e.currentTarget;
        if (!tapTwice(b, "Tap again to delete it for good")) return;
        b.disabled = true;
        try { await window.ChamLive.deletePoll(p.id); toast("Poll deleted"); }
        catch (err) { b.disabled = false; toast("Didn’t delete. " + (err.code || err.message)); }
      } }) : null;
      return el("section", { class: "card poll" + (open ? "" : " closed") }, [
        el("div", { class: "poll-head" }, [
          el("div", { class: "poll-id" }, [el("b", { class: "poll-q", text: p.question }),
            el("span", { class: "poll-sub", text: byName + " asks \u00b7 " + when })])
        ]),
        el("div", { class: "poll-opts", role: "group", "aria-label": p.question }, opts),
        el("div", { class: "poll-foot" }, [
          el("span", { text: answered + " of " + all.length + " answered" + (open ? (mine ? " \u00b7 tap another option to change your vote" : " \u00b7 tap one to vote") : "") }),
          el("span", { class: "poll-who", text: who }),
          close || del ? el("div", { class: "poll-acts" }, [close, del]) : null
        ])
      ]);
    }));
  }

  function renderPollNew() {
    const box = $("poll-new");
    if (!box) return;
    const on = Boolean(SESSION && SESSION.admin && window.ChamLive && window.ChamLive.createPoll);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    if (box.childElementCount) return;

    const q = el("input", { class: "ad-in wide poll-new-q", type: "text", maxlength: "200", placeholder: "Question, e.g. Sale on Friday or Saturday?", "aria-label": "Question" });
    const opts = el("div", { class: "poll-new-opts" });
    const more = el("button", { class: "act ghost", type: "button", text: "+ Add an option" });
    const addOpt = (focus) => {
      const i = opts.children.length;
      const inp = el("input", { class: "ad-in wide", type: "text", maxlength: "80", placeholder: "Option " + (i + 1), "aria-label": "Option " + (i + 1) });
      const row = el("div", { class: "sf-row" }, [inp, i >= 2 ? el("button", { class: "an-x", type: "button", text: "\u00d7", "aria-label": "Remove this option",
        onclick: () => { row.remove(); more.hidden = false; } }) : null]);
      opts.appendChild(row);
      more.hidden = opts.children.length >= 5;
      if (focus) inp.focus();
    };
    more.addEventListener("click", () => addOpt(true));
    const closes = dateField({ label: "Closes on (optional)", none: true });
    const msg = el("span", { class: "ad-msg" });
    const reset = () => { q.value = ""; closes.value = ""; opts.replaceChildren(); addOpt(); addOpt(); };
    const ask = el("button", { class: "au-go", type: "button", text: "Ask everyone", onclick: async () => {
      msg.classList.remove("bad"); msg.textContent = "";
      const question = q.value.trim().replace(/\s+/g, " ");
      const options = [...opts.querySelectorAll("input")].map((i) => i.value.trim().replace(/\s+/g, " ")).filter(Boolean);
      const bad = (t) => { msg.textContent = t; msg.classList.add("bad"); };
      if (!question) return bad("Type the question first.");
      if (options.length < 2) return bad("Give it at least two options.");
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return bad("Two of the options are the same.");
      if (closes.value && closes.value < TODAY) return bad("The closing day has already gone.");
      if (!tapTwice(ask, "Tap again to ask everyone \u2192")) return;
      ask.disabled = true;
      const me = SESSION.personKey, name = PEOPLE[me] ? PEOPLE[me].name : me;
      let id;
      try {
        id = await window.ChamLive.createPoll({ question, options, by: me, byName: name,
          closesAt: closes.value ? new Date(closes.value + "T23:59:59+07:00") : null });
      } catch (err) { ask.disabled = false; return bad("Didn\u2019t save. " + (err.code || err.message)); }
      logActivity({ who: me, ref: id, event: "poll", text: "Asked everyone: **" + question + "**" });
      try { await window.ChamLive.announcePoll(id, question, me, name); toast("Poll is up \u2014 phones buzz in a few seconds"); }
      catch (err) { toast("Poll is up, but the notification didn\u2019t go. " + (err.code || err.message)); }
      ask.disabled = false; reset();
      TOOL_OPEN = null;
      try { localStorage.removeItem("cham-tool"); } catch (e) {}
      renderToolbar();
    } });
    reset();
    box.append(
      el("div", { class: "an-head" }, [
        null,
        el("div", {}, [el("h3", { class: "an-h", text: "Quick poll" }),
          el("p", { class: "an-sub", text: "Everyone gets a notification and votes in one tap at the top of Updates. Admins only." })])
      ]),
      q, opts, more,
      el("label", { class: "sp-lbl" }, [document.createTextNode("Closes on (optional) "), closes]),
      el("div", { class: "sf-row" }, [msg, ask])
    );
  }

  /* ------------------------------------------------------------------ *
   * Requests from the chat: simple asks the nightly wrap spotted ("move
   * the sale to the 7th", "mark my merch job done"). Each one says what
   * it would change, worked out from the jobs and events as they are now.
   * Nothing changes until an admin taps Apply twice.
   * ------------------------------------------------------------------ */
  function describeRequest(r) {
    const c = r.change || {}, nm = (k) => (PEOPLE[k] ? PEOPLE[k].name : k);
    if (c.type === "event_date") {
      const ev = (EVDB || []).find((x) => x.id === c.eventId);
      if (!ev) return { gone: "That event isn\u2019t on the countdown any more." };
      if (ev.date === c.date) return { gone: ev.name + " is already on " + pretty(c.date) + "." };
      return { icon: "", parts: ["Move ", [ev.name], " from " + pretty(ev.date) + " to ", [pretty(c.date)]], ev };
    }
    if (c.type === "task_status") {
      const t = TASKS.find((x) => x.id === c.taskId);
      if (!t) return { gone: "That job isn\u2019t on the list any more." };
      const label = { done: "done", blocked: "stuck", doing: "in progress", open: "not started" }[c.status];
      if (!label) return { gone: "The chat asked for a status the site doesn\u2019t know." };
      if (t.status === c.status) return { gone: "\u201c" + t.title + "\u201d is already " + label + "." };
      return { icon: "",
        parts: ["Mark " + nm(t.who) + "\u2019s job ", [t.title], " " + label], t };
    }
    if (c.type === "task_new") {
      if (!PEOPLE[c.who] || !c.title) return { gone: "The chat named somebody the site doesn\u2019t know." };
      return { icon: "", parts: ["New job for " + nm(c.who) + ": ", [c.title], c.due ? ", due " + pretty(c.due) : ""] };
    }
    return { gone: "The site doesn\u2019t know how to do that one." };
  }

  async function applyRequest(r) {
    const c = r.change, d = describeRequest(r), asker = PEOPLE[r.who] ? PEOPLE[r.who].name : r.who;
    const from = " (asked in the chat by " + asker + ")";
    if (d.gone) throw new Error(d.gone);
    if (c.type === "event_date") {
      await window.ChamLive.saveEvent(d.ev.id, { date: c.date });
      logActivity({ who: r.who, ref: "req-" + r.id, event: "request", key: true,
        text: "**" + d.ev.name + "** moved to " + pretty(c.date) + from });
    } else if (c.type === "task_status") {
      const t = d.t;
      await window.ChamLive.setStatus(t.id, c.status);
      if (c.status === "done") logActivity({ who: t.who, ref: t.id, event: "done", text: "Finished **" + t.title + "**" + from });
      else if (c.status === "blocked") logActivity({ who: t.who, ref: t.id, event: "stuck", text: "Stuck on **" + t.title + "**" + from });
      else logActivity({ who: t.who, ref: "req-" + r.id, event: "request", text: "Started **" + t.title + "**" + from });
    } else if (c.type === "task_new") {
      const newId = await window.ChamLive.addTask({ who: c.who, title: c.title, note: "", due: c.due || null });
      logActivity({ who: SESSION.personKey, ref: newId, event: "assign",
        text: "Gave " + (PEOPLE[c.who] ? PEOPLE[c.who].name : c.who) + " a job: **" + c.title + "**" + (c.due ? ", due " + pretty(c.due) : "") + from });
    }
    await window.ChamLive.setRequestStatus(r.id, "applied");
  }

  function renderRequests() {
    const box = $("chat-requests");
    if (!box) return;
    const list = (REQUESTS || []).slice().sort((a, b) => b.date.localeCompare(a.date));
    const on = Boolean(SESSION && SESSION.admin && window.ChamLive && window.ChamLive.setRequestStatus && list.length);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    const n = list.length;
    box.replaceChildren(
      el("div", { class: "cw-head" }, [
        el("h3", { class: "grp", text: "From the chat: " + n + " request" + (n === 1 ? "" : "s") }),
        el("span", { class: "cw-sub", text: "Asks the 9pm wrap spotted in the group chat. Nothing changes until you tap Apply." })
      ]),
      el("ul", { class: "req-list" }, list.map((r) => {
        const d = describeRequest(r);
        const msg = el("span", { class: "ad-msg" });
        const apply = el("button", { class: "au-go", type: "button", text: "\u2713 Apply", disabled: Boolean(d.gone), onclick: async (e) => {
          const b = e.currentTarget;
          if (!tapTwice(b, "Tap again to apply")) return;
          b.disabled = true; msg.classList.remove("bad");
          try { await applyRequest(r); toast("Done \u2014 it\u2019s in the feed"); }
          catch (err) { b.disabled = false; msg.textContent = "Didn\u2019t apply. " + (err.code || err.message); msg.classList.add("bad"); }
        } });
        const dismiss = el("button", { class: "act ghost", type: "button", text: "\u2715 Dismiss", onclick: async (e) => {
          const b = e.currentTarget;
          if (!tapTwice(b, "Tap again to dismiss")) return;
          b.disabled = true;
          try { await window.ChamLive.setRequestStatus(r.id, "dismissed"); }
          catch (err) { b.disabled = false; msg.textContent = "Didn\u2019t save. " + (err.code || err.message); msg.classList.add("bad"); }
        } });
        return el("li", { class: "req" + (d.gone ? " gone" : "") }, [
          el("div", { class: "req-said" }, [avatar(r.who), el("span", { class: "req-who", text: (PEOPLE[r.who] ? PEOPLE[r.who].name : r.who) + (r.date ? " \u00b7 " + pretty(r.date) : "") }),
            el("q", { class: "req-q", text: r.text })]),
          d.gone ? el("p", { class: "req-what", text: d.gone })
            : el("p", { class: "req-what" }, []
                .concat(d.parts.map((x) => (Array.isArray(x) ? el("b", { text: x[0] }) : document.createTextNode(x))))),
          el("div", { class: "sf-row" }, [apply, dismiss, msg])
        ]);
      }))
    );
  }

  /* 2 to 4 lines for the group chat: the ones marked important first, then
     anything with a date, a number or a decision in it, in the order they
     happened, and a pointer to the full list. */
  const SITE_LINK = "peterachss.github.io/cham-hq";
  function chatShort(date, lines) {
    const plain = (t) => String(t).replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
    const cut = (t) => (t.length > 140 ? t.slice(0, 139).trimEnd() + "\u2026" : t);
    const pick = lines.map((l, i) => ({ ...l, i, score: (l.key ? 2 : 0) + (KEEP_SIGNAL.test(l.text) ? 1 : 0) }))
      .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 4).sort((a, b) => a.i - b.i);
    if (!pick.length) return "";
    return ["\ud83e\uddfe Ch\u1ea1m on " + pretty(date)]
      .concat(pick.map((l) => "\u2022 " + cut((l.who && l.who !== "team" && PEOPLE[l.who] ? PEOPLE[l.who].name + ": " : "") + plain(l.text))))
      .concat(["Updates tab: " + SITE_LINK]).join("\n");
  }

  /* After Post: whether the group chat message went. The sender on the
     computer with the Instagram bot picks it up; this says what happened. */
  function outboxLine() {
    if (!SESSION || !SESSION.admin || !OUTBOX) return null;
    const o = OUTBOX.find((x) => x.status !== "cancelled" && Date.now() - x.at.getTime() < 36 * 36e5
      && !(x.status === "sent" && Date.now() - (x.sentAt || x.at).getTime() > 12 * 36e5));
    if (!o) return null;
    const when = pretty(o.date);
    const btn = (label, status, ask) => el("button", { class: "act ghost", type: "button", text: label, onclick: async (e) => {
      if (ask && !tapTwice(e.currentTarget, ask)) return;
      e.currentTarget.disabled = true;
      try { await window.ChamLive.setOutboxStatus(o.id, status); }
      catch (err) { toast("Didn\u2019t save. " + (err.code || err.message)); e.currentTarget.disabled = false; }
    } });
    const [icon, text, act] =
        o.status === "sent"    ? ["\u2713", "Group chat message for " + when + " sent", null]
      : o.status === "sending" ? ["", "Posting the group chat message for " + when + "\u2026", null]
      : o.status === "failed"  ? ["!", "The group chat message for " + when + " didn\u2019t go" + (o.error ? ": " + o.error : ""), btn("Try again", "pending")]
      : ["", "Group chat message for " + when + " is waiting for the laptop with the Instagram bot", btn("Cancel", "cancelled", "Tap again to cancel")];
    return el("div", { class: "gc-status " + o.status }, [el("span", { "aria-hidden": "true", text: icon }), el("span", { text }), act]);
  }

  /* ------------------------------------------------------------------ *
   * Announce - admins ping everyone's phone from here. The site only
   * files the message; the sender on Peter's computer pushes it within
   * seconds and writes back how many people got it.
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ *
   * Admins: who is actually getting notifications. The list comes from the
   * sender (meta/pushStatus); nudging someone puts a banner in front of
   * them next time they open the site, until a device of theirs is on.
   * ------------------------------------------------------------------ */
  function renderWhosOn() {
    const box = $("whos-on");
    if (!box) return;
    const on = Boolean(SESSION && SESSION.admin && PUSHSTATUS && PUSHSTATUS.people);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    const ppl = Object.entries(PUSHSTATUS.people)
      .filter(([k]) => PEOPLE[k] && !/^Left /.test(PEOPLE[k].role || ""))
      .sort((a, b) => (a[1].devices.length > 0) - (b[1].devices.length > 0) || a[1].name.localeCompare(b[1].name));
    const onN = ppl.filter(([, p]) => p.devices.length).length;
    const off = ppl.filter(([, p]) => !p.devices.length).map(([, p]) => p.name);
    const wasOpen = box.querySelector("details") && box.querySelector("details").open;
    const rows = ppl.map(([k, p]) => {
      const isOn = p.devices.length > 0;
      const nudged = NUDGED_N[k];
      return el("div", { class: "wo-row" + (isOn ? " on" : "") }, [
        avatar(k), el("b", { text: p.name }),
        el("span", { class: "wo-dev", text: isOn ? p.devices.join(" \u00b7 ") : "off" }),
        isOn ? el("span", { class: "wo-ok", text: "\u2713" })
             : el("button", { class: "act" + (nudged ? " sent" : ""), type: "button", disabled: nudged, text: nudged ? "Nudged \u2713" : "Nudge",
                 title: "Shows " + p.name + " a banner asking them to turn notifications on, next time they open the site",
                 onclick: async (e) => {
                   const b = e.currentTarget; b.disabled = true;
                   try { await window.ChamLive.nudgeNotify(p.email, SESSION.personKey); NUDGED_N[k] = true; b.textContent = "Nudged \u2713"; b.classList.add("sent"); toast(p.name + " will see a reminder next time"); }
                   catch (err) { b.disabled = false; toast("Didn\u2019t save. " + (err.code || err.message)); }
                 } })
      ]);
    });
    const msg = "Can everyone turn on notifications for Ch\u1ea1m HQ? Open peterachss.github.io/cham-hq, sign in, tap Turn on in the green bar. iPhone: Share \u2192 Add to Home Screen first, then open it from there.";
    box.replaceChildren(el("details", { open: wasOpen }, [
      el("summary", {}, [el("b", { text: onN + " of " + ppl.length + " get notifications" }),
        off.length ? el("span", { class: "wo-off", text: " \u00b7 off: " + off.join(", ") }) : null]),
      el("div", { class: "wo-list" }, rows),
      off.length ? el("div", { class: "sf-row" }, [
        el("span", { class: "an-sub", text: "Or paste a reminder in the group chat:" }),
        el("button", { class: "act ghost", type: "button", text: "Copy reminder", onclick: async (e) => {
          const b = e.currentTarget;
          try { await navigator.clipboard.writeText(msg); b.textContent = "Copied \u2713"; } catch (err) { b.textContent = "Couldn\u2019t copy"; }
          setTimeout(() => { b.textContent = "Copy reminder"; }, 2500);
        } })]) : null
    ]));
  }
  const NUDGED_N = {};

  /* ------------------------------------------------------------------ *
   * Me - everything that is mine, in one place
   * ------------------------------------------------------------------ */
  function meNeeds() {
    if (!SESSION) return [];
    const me = SESSION.personKey, soon = shiftDay(TODAY, 1), out = [];
    TASKS.filter((t) => t.who === me && t.status !== "done" && t.due && t.due <= soon).forEach((t) => out.push("job"));
    (SPONSORS || []).filter((x) => x.owner === me && !["agreed", "no"].includes(x.stage) && x.next && x.next <= TODAY).forEach(() => out.push("sponsor"));
    (MEETINGS || []).forEach((m) => m.decisions.forEach((d) => { if (d.who === me && !d.taskId) out.push("action"); }));
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Getting started: the five things every member needs to do once.
   * Ticks itself where the site can tell (notifications on, opened from
   * the home screen); the rest are one tap. Saved per person, so it
   * follows you between devices.
   * ------------------------------------------------------------------ */
  const STANDALONE = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const IS_PHONE = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
  function obSteps() {
    const ob = OB || {}, me = SESSION ? SESSION.personKey : null;
    const touched = TASKS.some((t) => t.who === me && (t.status !== "open" || (t.progress || 0) > 0));
    return [
      { k: "home", title: "Put Ch\u1ea1m HQ on your home screen", done: Boolean(ob.home) || STANDALONE(),
        how: IS_IOS ? "In Safari tap Share (the square with an arrow) \u2192 Add to Home Screen, then open Ch\u1ea1m HQ from your home screen \u2014 on iPhone that\u2019s the only way notifications work."
           : IS_PHONE ? "Tap the \u22ee menu \u2192 Install app (or Add to Home screen). It opens like a real app after that."
           : "On a computer this is optional \u2014 bookmark it, or do it later on your phone.", btn: "Done" },
      { k: "notify", title: "Turn on notifications", done: Boolean(ob.notify) || pushState === "on",
        how: pushState === "ios" ? "Do the home-screen step first; then the Turn on button appears in the bar at the top."
           : pushState === "denied" ? "They\u2019re blocked: click the padlock next to the web address, set Notifications to Allow, then reload."
           : "Tap Turn on in the green bar at the top and Allow. You\u2019ll hear about new jobs, nudges and announcements.", btn: "Take me there", go: () => window.scrollTo({ top: 0, behavior: "smooth" }) },
      { k: "password", title: "Change your password", done: Boolean(ob.password),
        how: "Swap the password you were given for your own.", btn: "Change it now", go: () => window.ChamLive.openPasswordForm(), noTick: true },
      { k: "job", title: "Look at your jobs", done: Boolean(ob.job) || touched,
        how: "Your jobs are just below. Tap Doing it on one you\u2019ve started, or slide how far along it is.", btn: "Show me",
        go: () => { const j = $("me-jobs"); if (j) j.scrollIntoView({ behavior: "smooth", block: "start" }); } },
      { k: "tour", title: "The 1-minute tour", done: Boolean(ob.tour), how: "", btn: "Show me around", tour: true }
    ];
  }

  function welcomeCard() {
    if (!OB || OB.dismissed) return null;
    const steps = obSteps();
    // quietly record what the site could see for itself
    const seen = {};
    if (steps[0].done && !OB.home) seen.home = true;
    if (pushState === "on" && !OB.notify) seen.notify = true;
    if (steps[3].done && !OB.job) seen.job = true;
    if (Object.keys(seen).length) window.ChamLive.saveOnboarding(seen).catch(() => {});
    const done = steps.filter((x) => x.done).length;
    if (done === steps.length) {
      if (!OB.finished) { window.ChamLive.saveOnboarding({ finished: true }).catch(() => {}); toast("All set up"); }
      return null;
    }
    const tick = (k) => window.ChamLive.saveOnboarding({ [k]: true }).catch((err) => toast("Didn\u2019t save. " + (err.code || err.message)));
    const TOUR = [["Me", "your jobs, points, money owed to you \u2014 start here"], ["Updates", "what happened, day by day; admins announce from here"],
      ["Calendar", "dates, deadlines and meetings"], ["Tasks", "every job, who has it, how far along"], ["Money", "log anything spent or taken, pre-orders"],
      ["Photos", "pictures for CAS \u2014 members only"], ["Tracker", "points, Officer of the week, impact"], ["Sponsors", "who we\u2019re asking for support"],
      ["+ Log money", "the green button, on every tab"]];
    return el("section", { class: "welcome" }, [
      el("div", { class: "wl-head" }, [
        el("b", { text: "Welcome to Ch\u1ea1m HQ \u2014 " + done + " of " + steps.length + " done" }),
        el("button", { class: "nb-link", type: "button", text: "Hide", onclick: () => tick("dismissed") })
      ]),
      el("div", { class: "wl-bar" }, [el("span", { style: "width:" + (done / steps.length * 100) + "%" })]),
      el("ol", { class: "wl-steps" }, steps.map((x) => el("li", { class: x.done ? "done" : "" }, [
        el("span", { class: "wl-tick", "aria-hidden": "true", text: x.done ? "\u2713" : "" }),
        el("div", { class: "wl-body" }, x.done ? [el("b", { text: x.title })] : [
          el("b", { text: x.title }),
          x.how ? el("span", { text: x.how }) : null,
          x.tour ? el("details", { class: "wl-tour" }, [el("summary", { text: x.btn }),
            el("ul", {}, TOUR.map(([t, d]) => el("li", {}, [el("b", { text: t }), document.createTextNode(" \u2014 " + d)]))),
            el("button", { class: "act", type: "button", text: "Got it", onclick: () => tick("tour") })])
          : el("div", { class: "sf-row" }, [
              el("button", { class: "act", type: "button", text: x.btn, onclick: () => { if (x.go) x.go(); if (!x.noTick && x.k !== "notify") tick(x.k); } }),
              x.k === "home" || x.k === "password" ? el("button", { class: "nb-link", type: "button", text: x.k === "password" ? "Already did" : "Skip", onclick: () => tick(x.k) }) : null])
        ])
      ])))
    ]);
  }

  /* ------------------------------------------------------------------ *
   * The next event, counting down: its jobs, its pre-orders, its money.
   * It comes from a pre-order sale or an activity with a date; failing
   * that, a target date from the plan (marked as not locked yet).
   * ------------------------------------------------------------------ */
  const STOP = new Set(["sale", "sales", "event", "before", "after", "break", "target", "first", "with", "from", "the", "and", "one", "day", "our", "chạm"]);
  let EVDB = null;             // events admins set (Firestore); the countdown's main source
  let EV_EDIT = null;          // the event being edited on the card, or "new"
  function nextEvents() {
    const out = [];
    const names = new Set();
    (EVDB || []).forEach((e) => {
      if (evShown(e) && e.date && e.date >= TODAY) { out.push({ ...e, tentative: !e.locked, db: true }); names.add(e.name.toLowerCase()); }
    });
    (SALES || []).forEach((x) => {
      if (x.date && x.date >= TODAY && !names.has(x.name.toLowerCase())) out.push({ name: x.name, date: x.date, sale: x });
    });
    (ACTS || []).forEach((a) => {
      if (a.date && a.date >= TODAY && !names.has(a.name.toLowerCase())) out.push({ name: a.name, date: a.date });
    });
    if (!EVDB || !EVDB.some(evShown)) { // nothing set up yet: fall back to the plan's target dates
      const gone = replaced();
      EVENTS.filter((e) => !gone.has(planKey(e))).forEach((e) => {
        if (e.date >= TODAY && e.state !== "past" && /sale|fundrais|booth|drop|market|tournament|program/i.test(e.title))
          out.push({ name: e.title.replace(/^Target:\s*/i, ""), date: e.date, tentative: e.state === "target", replaces: planKey(e) });
      });
    }
    const seen = new Set();
    return out.sort((a, b) => a.date.localeCompare(b.date) || (Number(!!a.tentative) - Number(!!b.tentative)))
      .filter((e) => { const k = e.date + e.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
      .map((e) => ({ ...e, sale: e.sale || (SALES || []).find((x) => x.name.toLowerCase() === e.name.toLowerCase() || (x.date && x.date === e.date)) || null }));
  }

  function eventJobs(e) {
    if (e.jobs) return TASKS.filter((t) => e.jobs.includes(t.id) && t.status !== "done");   // the admin picked them
    const words = e.name.toLowerCase().split(/[^a-zà-ỹ0-9#]+/i).filter((w) => w.length >= 4 && !STOP.has(w));
    return TASKS.filter((t) => t.status !== "done"
      && (words.some((w) => t.title.toLowerCase().includes(w)) || t.due === e.date));        // named after it, or due that day
  }

  function renderCountdown() {
    const box = $("countdown");
    if (!box) return;
    const admin = Boolean(SESSION && SESSION.admin);
    if (EV_EDIT && admin) { box.hidden = false; box.replaceChildren(eventForm()); return; }
    const evs = SESSION ? nextEvents() : [];
    box.hidden = !evs.length && !admin;
    if (!evs.length) {
      box.replaceChildren(admin ? el("div", { class: "sf-row" }, [
        el("span", { class: "an-sub", text: "No upcoming event. Add one and the whole team sees the countdown." }),
        el("button", { class: "act", type: "button", text: "+ Add event", onclick: () => { EV_EDIT = "new"; renderCountdown(); } })]) : null);
      return;
    }
    const e = evs[0], d = days(TODAY, e.date);
    const jobs = eventJobs(e);
    const line = e.line || (e.sale && e.sale.name) || e.name;
    const money = (LEDGER || []).filter((m) => (m.budgetLine || "").toLowerCase() === line.toLowerCase());
    const mIn = money.filter((m) => m.kind === "in").reduce((n, m) => n + m.amount, 0);
    const mOut = money.filter((m) => m.kind === "out").reduce((n, m) => n + m.amount, 0);
    const orders = e.sale ? (ORDERS || []).filter((o) => o.sale === e.sale.id) : [];

    box.replaceChildren(
      el("div", { class: "cd-main" }, [
        el("div", { class: "cd-num" }, [el("span", { class: "cd-n", text: d === 0 ? "Today" : String(d) }),
          d > 0 ? el("span", { class: "cd-k", text: d === 1 ? "day to go" : "days to go" }) : null]),
        el("div", { class: "cd-what" }, [
          el("b", { text: e.name.charAt(0).toUpperCase() + e.name.slice(1) }),
          el("span", { text: pretty(e.date) + (e.tentative ? " \u00b7 target date, not locked yet" : " \u00b7 locked in") })
        ]),
        admin ? el("div", { class: "cd-edit" }, [
          el("button", { class: "act ghost", type: "button", text: "Edit", onclick: () => { EV_EDIT = e.db ? e.id : { ...e }; renderCountdown(); } }),
          el("button", { class: "act ghost", type: "button", text: "+ Add event", onclick: () => { EV_EDIT = "new"; renderCountdown(); } })]) : null
      ]),
      el("div", { class: "cd-facts" }, [
        el("div", {}, [el("span", { class: "sf-k", text: "Jobs for it" + (e.jobs ? "" : " (guessed)") }),
          jobs.length ? el("ul", { class: "cd-jobs" }, jobs.slice(0, 6).map((t) => el("li", {}, [avatar(t.who), el("span", { text: t.title }),
            el("span", { class: "pill " + (t.due && t.due < TODAY ? "late" : t.status), text: t.due && t.due < TODAY ? "overdue" : STATUS[t.status].label })])))
          : el("span", { class: "cd-none", text: admin ? "No jobs linked yet \u2014 tap Edit to pick them." : "No jobs linked to it yet." })]),
        e.sale ? el("div", {}, [el("span", { class: "sf-k", text: "Pre-orders" }),
          el("span", { class: "cd-val", text: orders.length + " order" + (orders.length === 1 ? "" : "s") + " \u00b7 " + (e.sale.open ? "taking orders" : "closed") })]) : null,
        el("div", {}, [el("span", { class: "sf-k", text: "Money" }),
          el("span", { class: "cd-val", text: money.length ? "In " + fmtVnd(mIn) + " \u00b7 out " + fmtVnd(mOut) + " \u00b7 left " + fmtVnd(mIn - mOut)
            : "Nothing logged yet \u2014 log money under \u201c" + line + "\u201d." })])
      ]),
      evs.length > 1 ? el("p", { class: "cd-then", text: "Then: " + evs.slice(1, 3).map((x) => x.name + " (" + days(TODAY, x.date) + " days)").join(" \u00b7 ") }) : null
    );
  }

  /* the admin's edit form, in place of the card */
  function eventForm() {
    const cur = EV_EDIT === "new" ? { name: "", date: "", locked: false, jobs: null, line: "" }
      : typeof EV_EDIT === "string" ? (EVDB || []).find((x) => x.id === EV_EDIT) || { name: "", date: "" }
      : EV_EDIT;                                   // a plan target being turned into a real event
    const id = typeof EV_EDIT === "string" && EV_EDIT !== "new" ? EV_EDIT : null;
    const name = el("input", { class: "ad-in wide", type: "text", maxlength: "80", value: cur.name || "", placeholder: "Event, e.g. Ice cream sale", "aria-label": "Event" });
    const date = dateField({ value: cur.date || "", label: "Date" });
    const locked = el("input", { type: "checkbox", id: "ev-locked", checked: cur.locked === true });
    const line = el("input", { class: "ad-in wide", type: "text", maxlength: "80", value: cur.line || "", placeholder: "Money is logged under\u2026 (blank = the event name)", "aria-label": "Money line" });
    const picked = new Set(cur.jobs || eventJobs({ ...cur, jobs: null }).map((t) => t.id));
    const jobs = el("div", { class: "ev-jobs" }, TASKS.filter((t) => t.status !== "done")
      .sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))
      .map((t) => {
        const cb = el("input", { type: "checkbox", checked: picked.has(t.id) });
        cb.addEventListener("change", () => { cb.checked ? picked.add(t.id) : picked.delete(t.id); });
        return el("label", { class: "ev-job" }, [cb, avatar(t.who), el("span", { text: t.title + (t.due ? " \u00b7 " + pretty(t.due) : "") })]);
      }));
    const msg = el("span", { class: "ad-msg" });
    const close = () => { EV_EDIT = null; renderCountdown(); };
    const save = el("button", { class: "au-go", type: "button", text: "Save", onclick: async () => {
      if (!name.value.trim() || !date.value) { msg.textContent = "Give it a name and a date."; msg.classList.add("bad"); return; }
      save.disabled = true;
      try {
        await window.ChamLive.saveEvent(id, { name: name.value.trim(), date: date.value, locked: locked.checked,
          line: line.value.trim(), jobs: [...picked], ...(!id && cur.replaces ? { replaces: cur.replaces } : {}) });
        close(); toast("Countdown updated");
      } catch (err) { save.disabled = false; msg.textContent = "Didn\u2019t save. " + (err.code || err.message); msg.classList.add("bad"); }
    } });
    return el("div", { class: "sale-form ev-form" }, [
      el("b", { text: id ? "Edit event" : "Add event" }),
      el("div", { class: "sf-row" }, [name, date]),
      el("label", { class: "sp-lbl" }, [locked, document.createTextNode(" Date is locked in (not just a target)")]),
      line,
      el("span", { class: "sf-k", text: "Jobs for it \u2014 tick the ones that belong" }), jobs,
      el("div", { class: "sf-row" }, [
        id ? el("button", { class: "act ghost danger", type: "button", text: "Delete event", onclick: async (ev) => {
          if (!tapTwice(ev.currentTarget, "Tap again to delete")) return;
          const button = ev.currentTarget;
          button.disabled = save.disabled = true;
          try { await removeCalItem({ ev: cur }); }
          catch (err) { button.disabled = save.disabled = false; toast("Didn’t delete. " + (err.code || err.message)); }
        } }) : el("span"),
        el("div", { class: "sf-row" }, [el("button", { class: "act ghost", type: "button", text: "Cancel", onclick: close }), save])
      ]), msg
    ]);
  }

  /* ------------------------------------------------------------------ *
   * Admins: is everything that runs in the background still running?
   * ------------------------------------------------------------------ */
  function ago(iso) {
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 2) return "just now";
    if (m < 60) return m + " min ago";
    if (m < 48 * 60) return Math.round(m / 60) + " h ago";
    return Math.round(m / 1440) + " days ago";
  }
  function renderSystem() {
    const box = $("system");
    if (!box) return;
    const on = Boolean(SESSION && SESSION.sysadmin && SYS);   // only whoever runs the jobs
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    const J = SYS.jobs || {};
    const WHERE = { mac: "on the Mac", laptop: "on Windows", github: "on GitHub" };
    const by = (j) => (j && WHERE[j.where] ? " \u00b7 " + WHERE[j.where] : "");
    const rows = [
      ["Notifications", "every 15 min", J.push && J.push.at, 1, J.push],
      ["GitHub backup job", "last resort \u00b7 GitHub runs it every few hours", J.push && J.push.githubAt, 12, J.push, "gh"],
      ["Instant announcements", "Mac or Windows", J.announce && J.announce.at, 0.5, J.announce, "laptop"],
      ["Finance sheet sync", "hourly", J.finance && J.finance.at, 6, J.finance],
      ["Nightly backup", "2am", J.backup && J.backup.at, 50, J.backup],
      ["9pm chat wrap", "Windows laptop", J.chatwrap && J.chatwrap.at, 50, J.chatwrap],
      // only runs when an admin approves a wrap, so a long gap is normal; failures still show
      ["Group chat posts", "after a wrap is approved", J.groupchat && J.groupchat.at, 24 * 365, J.groupchat]
    ].map(([label, when, at, hours, j, kind]) => {
      const age = at ? (Date.now() - new Date(at).getTime()) / 36e5 : null;
      let state, text;
      if (!at) { state = "grey"; text = "hasn\u2019t checked in yet"; }
      else if (j && j.ok === null && kind !== "gh") { state = "amber"; text = j.msg || "waiting"; }
      else if (j && j.ok === false && kind !== "gh") { state = "red"; text = "failing: " + (j.msg || "") + " (" + ago(at) + ")"; }
      else if (age > hours) { state = kind === "laptop" ? "amber" : "red"; text = "last ran " + ago(at) + (kind === "laptop" ? " \u2014 both computers off or asleep" : ""); }
      else { state = "green"; text = "ran " + ago(at) + (kind !== "gh" ? by(j) : "") + (j && j.msg && kind !== "gh" ? " \u00b7 " + j.msg : ""); }
      return { label, when, state, text };
    });
    const bad = rows.filter((r) => r.state === "red").length;
    const wasOpen = box.querySelector("details") ? box.querySelector("details").open : bad > 0;
    box.replaceChildren(el("details", { open: wasOpen || bad > 0 }, [
      el("summary", {}, [el("b", { text: bad ? bad + " background job" + (bad === 1 ? "" : "s") + " need" + (bad === 1 ? "s" : "") + " attention" : "Background jobs: all running" })]),
      el("div", { class: "wo-list" }, rows.map((r) => el("div", { class: "sys-row" }, [
        el("span", { class: "sys-dot " + r.state, "aria-hidden": "true" }),
        el("div", {}, [el("b", { text: r.label }), el("span", { class: "sys-when", text: " \u00b7 " + r.when })]),
        el("span", { class: "sys-text " + r.state, text: r.text })
      ])))
    ]));
  }

  /* Home is a member's live overview, not a second data source. These
     sections reuse the existing member-authorized collections, calendar
     replacement rules and task permissions. No additional reads or writes. */
  const HOME_UPDATE_AGE = 14;
  const HOME_TIMELINE_LIMIT = 3;
  function homeModel(me, isAdmin) {
    const assigned = me ? TASKS.filter((t) => t.who === me) : [];
    const assignedIds = new Set(assigned.map(t => t.id).filter(Boolean));
    const soon = shiftDay(TODAY, 7);
    const urgency = (t) => t.status === "late" || (t.due && t.due < TODAY) ? 0
      : t.due && t.due <= shiftDay(TODAY, 1) ? 1 : t.status === "blocked" ? 2 : 3;
    const jobs = assigned.filter((t) => t.status !== "done").sort((a, b) =>
      urgency(a) - urgency(b) || (a.due || "9999").localeCompare(b.due || "9999") || String(a.title).localeCompare(String(b.title)));
    const overdue = jobs.filter((t) => t.status === "late" || (t.due && t.due < TODAY));
    const dueSoon = jobs.filter((t) => t.due && t.due >= TODAY && t.due <= soon);
    const done = assigned.filter((t) => t.status === "done").length;
    const counts = [
      ["Done", done, "done"],
      ["In progress", jobs.filter((t) => t.status === "doing").length, "doing"],
      ["Blocked", jobs.filter((t) => t.status === "blocked").length, "blocked"]
    ];
    counts.push(["Not started / other", assigned.length - counts.reduce((n, x) => n + x[1], 0), "open"]);

    // Public-to-members plan events and existing event records are team events;
    // only meetings specifically assigned to this member or everyone are shown.
    const seen = new Set();
    const calendar = calEvents().filter((e) => e.date && fromIso(e.date) && e.date >= TODAY && e.state !== "past" && !e.task
      && (!e.meeting || !e.meeting.people.length || (me && e.meeting.people.includes(me))))
      .sort((a,b) => a.date.localeCompare(b.date) || Number(a.state === "target") - Number(b.state === "target")
        || String(a.title).localeCompare(String(b.title)))
      .filter((e) => {
        const key = e.date + "|" + bare(e.title);
        if (seen.has(key)) return false;
        seen.add(key); return true;
      });
    const next = calendar.find((e) => e.state === "confirmed") || calendar[0] || null;
    const upcoming = calendar.filter((e) => e.date <= soon).length;
    const updates = DAYS.flatMap((day) => day.date && day.date >= shiftDay(TODAY, -HOME_UPDATE_AGE) && day.date <= TODAY
      ? day.items.filter((i) => ((me && i.who === me) || i.who === "team" || i.key === true || assignedIds.has(i.ref))
        && i.event !== "money" && i.kind !== "in" && i.kind !== "out" && typeof i.amount !== "number"
        && typeof i.text === "string" && i.text.trim()).map((item) => ({ day, item })) : [])
      .sort((a,b) => Number(b.item.key === true) - Number(a.item.key === true)
        || b.day.date.localeCompare(a.day.date)
        || Number(b.item.who === me) - Number(a.item.who === me)).slice(0, 5);
    // Admin aggregates only; no additional private detail, raw chat, financial
    // records, recipients, or privileged provider data appear on Home.
    let team = null;
    if (isAdmin) {
      const open = TASKS.filter((t) => t.status !== "done");
      team = { open: open.length, overdue: open.filter((t) => t.status === "late" || (t.due && t.due < TODAY)).length,
        blocked: open.filter((t) => t.status === "blocked").length };
    }
    return { jobs, overdue, dueSoon, assigned, done, counts, calendar, next, upcoming, updates, team };
  }

  function homeOpenTasks(who, status = "live", task = null) {
    S.person = who; S.status = status;
    $("task-filters").replaceChildren(); $("status-filters").replaceChildren();
    setView("tasks");
    if (task) spotlight("task:" + (task.id || task.title));
  }
  function homeOpenCalendar(e) {
    if (e && e.date) {
      const date = fromIso(e.date);
      if (date) { S.month = new Date(date.getFullYear(), date.getMonth(), 1); S.selected = e.date; }
    }
    setView("calendar");
    if (e && e.date) spotlight("cal:" + e.date + "|" + e.title);
  }
  function homeOpenUpdates(row) {
    S.updPerson = "all"; $("upd-filters").replaceChildren();
    setView("updates");
    if (row) spotlight(feedKey(row.day, row.item));
  }
  const homeIcon = (symbol) => el("span", { class: "home-icon", "aria-hidden": "true", text: symbol });
  const homeLink = (text, label, fn) => el("button", { class: "home-link", type: "button", "aria-label": label, onclick: fn }, [
    el("span", { text }), el("span", { class: "home-arrow", "aria-hidden": "true" })]);
  function homeDate(iso) {
    const d = fromIso(iso);
    return d ? el("span", { class: "home-date", "aria-label": pretty(iso) }, [
      el("span", { text: MON[d.getMonth()] }), el("b", { text: String(d.getDate()).padStart(2, "0") }),
      el("small", { text: DOW[(d.getDay()+6)%7] })]) : null;
  }
  function homeSection(name, hint, action, children, extra) {
    const key = (extra || name).toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const content = el("div", { class: "home-panel-content", id: "home-panel-" + key }, children);
    const toggle = el("button", { class: "home-collapse", type: "button", "aria-controls": content.id });
    const showState = () => {
      const hidden = HOME_COLLAPSED.has(key);
      content.hidden = hidden;
      toggle.textContent = hidden ? "Show" : "Hide";
      toggle.setAttribute("aria-expanded", String(!hidden));
      toggle.setAttribute("aria-label", (hidden ? "Show " : "Hide ") + name);
    };
    toggle.addEventListener("click", () => {
      if (HOME_COLLAPSED.has(key)) HOME_COLLAPSED.delete(key); else HOME_COLLAPSED.add(key);
      showState();
    });
    showState();
    return el("section", { class: "home-panel" + (extra ? " " + extra : "") }, [
      el("header", { class: "home-section-head" }, [el("div", {}, [el("h3", { text: name }), hint ? el("p", { text: hint }) : null]),
        el("div", { class: "home-panel-actions" }, [action || null, toggle])]), content
    ]);
  }
  function homeTask(t) {
    const late = t.status === "late" || (t.due && t.due < TODAY);
    const kind = late ? "late" : t.status;
    const pct = typeof t.progress === "number" && Number.isFinite(t.progress) ? Math.max(0, Math.min(100, t.progress)) : null;
    // Follow the native Tasks card order: title, note, status/date badges,
    // action buttons; Home keeps one full-width progress control at the end.
    const meta = el("div", { class: "meta" }, [
      el("span", { class: "pill " + kind, text: late ? "overdue" : (STATUS[t.status]?.label || "open") }),
      t.due ? el("span", { class: "pill due", text: (late ? "was due " : "due ") + pretty(t.due) })
        : t.since ? el("span", { class: "pill due", text: "since " + pretty(t.since) }) : el("span", { class: "pill due", text: "No due date" })
    ]);
    const editable = HOME_SOURCE.tasks === "available" && canEdit(t);
    const actions = editable ? taskActions(t) : el("div", { class: "acts" });
    actions.appendChild(el("button", { class: "act ghost home-task-details", type: "button",
      text: "Details", "aria-label": "Open task in Tasks", onclick: () => homeOpenTasks(t.who, "live", t) }));
    const slider = actions.querySelector(".slwrap");
    if (slider) actions.appendChild(slider);
    const body = el("div", { class: "body" }, [
      el("div", { class: "tt", text: t.title }),
      t.note ? el("div", { class: "note", text: t.note }) : null,
      meta,
      actions,
      !slider ? (pct !== null ? el("div", { class: "tprog", role: "progressbar", "aria-label": "Recorded progress for " + t.title,
        "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": pct }, [
        el("div", { class: "tprog-track" }, [el("i", { style: "width:" + pct + "%" })]),
        el("span", { class: "tprog-n", text: Math.round(pct) + "%" })]) : el("span", { class: "home-note", text: "No progress recorded" })) : null
    ]);
    return el("article", { class: "card task home-task s-" + kind }, [body]);
  }
  function homeEvent(e, featured = false) {
    const isMeeting = !!e.meeting;
    const type = e.state === "target" ? "Target · not locked" : e.state === "confirmed" ? "Confirmed" : "Calendar entry";
    const linked = e.ev && Array.isArray(e.ev.jobs) && e.ev.jobs.some((id) => TASKS.some((t) => t.id === id && t.who === SESSION.personKey));
    return el("article", { class: featured ? "home-next" : "home-event" }, [
      homeDate(e.date),
      el("div", { class: "home-event-body" }, [
        el("div", { class: "home-event-meta" }, [el("span", { class: "home-tag " + (e.state === "confirmed" ? "confirmed" : "target"), text: type }),
          el("span", { class: "home-event-scope", text: isMeeting ? "Your meeting" : linked ? "Linked to your tasks" : "Team event" })]),
        el(featured ? "h4" : "h5", { text: e.title }),
        e.sub && !isMeeting ? el("p", { text: e.sub }) : null,
        el("div", { class: "home-event-end" }, [el("span", { text: relDay(e.date) }),
          homeLink("Calendar", "Open event in calendar", () => homeOpenCalendar(e))])
      ])
    ]);
  }
  function homeUpdate(row, me) {
    const {day, item} = row;
    const name = item.who === me ? "You" : (PEOPLE[item.who]?.name || "Team");
    const plain = item.text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
    const excerpt = plain.length > 200 ? plain.slice(0, 197).trimEnd() + "…" : plain;
    return el("article", { class: "home-update" }, [
      avatar(item.who),
      el("div", { class: "home-update-body" }, [
        el("div", { class: "home-update-meta" }, [el("b", { text: name }), el("time", { datetime: day.date, text: pretty(day.date) }),
          item.key ? el("span", { class: "home-update-key", text: "Priority" }) : null]),
        el("p", { text: excerpt }),
        homeLink("Read update", "Open update in Updates", () => homeOpenUpdates(row))])
    ]);
  }
  function renderMe() {
    const box = $("me");
    if (!box || !SESSION) return;
    const me = SESSION.personKey, p = PEOPLE[me] || { name: SESSION.name };
    const model = homeModel(me, SESSION.admin === true);
    const pt = pointsTable(), mine = pt.rows.find((r) => r.key === me);
    const rank = mine ? pt.rows.filter((r) => r.total > mine.total).length + 1 : null;
    const pct = model.assigned.length ? Math.round(model.done / model.assigned.length * 100) : null;
    const need = me ? meNeeds().length : 0;
    const saved = HOME_SOURCE.tasks !== "available";
    const taskSource = saved ? HOME_SOURCE.tasks === "unavailable" ? "Saved task snapshot" : "Waiting for live tasks" : "Task list loaded";
    const updatesSource = HOME_SOURCE.updates === "available" ? "Past 14 days · priority, team and your activity" : HOME_SOURCE.updates === "unavailable" ? "Archive only · live feed unavailable" : "Waiting for live updates";
    const calSource = HOME_SOURCE.events === "available" && HOME_SOURCE.meetings === "available" ? "Team events and your meetings" : "Calendar snapshot · waiting for live events or meetings";
    const urgentText = need ? need + " thing" + (need === 1 ? "" : "s") + " need" + (need === 1 ? "s" : "") + " your attention" : "Nothing urgent in the loaded lists";
    const metrics = [
      ["Open tasks", model.jobs.length, "▤", saved ? "Saved snapshot" : "Assigned to you", "", () => homeOpenTasks(me)],
      ["Overdue", model.overdue.length, "◷", model.dueSoon.length + " due in 7 days", model.overdue.length ? "urgent" : "", () => homeOpenTasks(me)],
      ["Calendar", model.upcoming, "▦", "Events & meetings in 7 days", "", () => homeOpenCalendar(model.calendar[0])]
    ];
    const next = model.next;
    const owed = (LEDGER || []).filter((m) => m.kind === "out" && m.owed && !m.repaid && m.paidBy === me);
    const unsynced = (LEDGER || []).filter((m) => m.createdBy === SESSION.email && m.status === "new");
    const moneyRows = owed.map((m) => el("li", {}, [el("b", { text: fmtVnd(m.amount) }), document.createTextNode(" · " + m.description + (m.date ? " · " + pretty(m.date) : ""))]));
    const sps = (SPONSORS || []).filter((x) => x.owner === me && !["agreed", "no"].includes(x.stage))
      .sort((a,b) => (a.next || "9").localeCompare(b.next || "9"));
    const actions = [];
    (MEETINGS || []).forEach((m) => m.decisions.forEach((d) => { if (d.who === me && !d.taskId) actions.push({m,d}); }));
    const taskStack = model.jobs.length ? el("div", { class: "tasklist home-tasklist" }, model.jobs.map(homeTask))
      : el("p", { class: "home-empty", text: saved ? "No open tasks in the loaded snapshot. Live tasks have not loaded." : "You’re all caught up. No open tasks assigned to you." });
    const team = model.team;
    box.replaceChildren(
      welcomeCard(),
      el("section", { class: "home-hero" }, [
        el("div", { class: "home-hero-main" }, [
          el("div", { class: "home-kicker" }, [el("span", { class: "home-kicker-mark", "aria-hidden": "true", text: "✳︎" }), el("span", { text: pretty(TODAY) + " · Your workspace" })]),
          el("div", { class: "home-greeting" }, [avatar(me, true), el("div", {}, [el("h2", { text: "Hi, " + p.name + "." }),
            el("p", { text: (p.role || SESSION.role || "Chạm member") + (SESSION.admin ? " · Admin mode" : "") })])]),
          el("div", { class: "home-focus" + (need ? " hot" : "") }, [homeIcon(need ? "!" : "✓"), el("span", { text: urgentText + (saved ? " · snapshot" : "") })]),
          el("div", { class: "home-points" }, [el("b", { text: mine ? (mine.total > 0 ? "+" : "") + mine.total : "0" }),
            el("span", { text: "points" + (rank ? " · #" + rank + " of " + pt.rows.length : "") + (mine ? " · " + (mine.week > 0 ? "+" : "") + mine.week + " this week" : "") }),
            homeLink("Tracker", "Open Tracker", () => setView("tracker"))])
        ]),
        el("div", { class: "home-hero-chart" }, [
          el("div", { class: "home-ring", style: "--home-pct:" + (pct ?? 0) + "%", role: "img",
            "aria-label": model.done + " of " + model.assigned.length + " recorded assigned tasks completed" }, [el("div", {}, [el("b", { text: pct === null ? "—" : pct + "%" }), el("span", { text: "complete" })])]),
          el("div", { class: "home-ring-caption" }, [el("b", { text: model.done + " of " + model.assigned.length + " recorded jobs done" }),
            el("span", { text: taskSource })])
        ])
      ]),
      el("div", { class: "home-metrics", "aria-label": "Your priorities" }, metrics.map(([label, number, icon, detail, tone, go]) =>
        el("button", { class: "home-metric" + (tone ? " " + tone : ""), type: "button", onclick: go }, [
          el("span", { class: "home-metric-head" }, [homeIcon(icon), el("span", { class: "home-arrow home-metric-arrow", "aria-hidden": "true" })]),
          el("strong", { text: String(number) }), el("span", { class: "home-metric-label", text: label }), el("small", { text: detail })]))),
      team ? el("section", { class: "home-team" }, [
        el("div", { class: "home-team-title" }, [homeIcon("◉"), el("div", {}, [el("h3", { text: "Team pulse" }), el("p", { text: "Admin overview · " + taskSource })])]),
        el("div", { class: "home-team-counts" }, [["Open", team.open], ["Overdue", team.overdue], ["Blocked", team.blocked]].map(([label,n]) => el("div", {}, [el("b", { text: String(n) }), el("span", { text: label })]))),
        homeLink("Team tasks", "Open all team tasks", () => homeOpenTasks("all"))
      ]) : null,
      el("div", { class: "home-columns" }, [
        el("div", { class: "home-column home-primary" }, [
          el("div", { id: "me-jobs" }, [homeSection("My to-do list", taskSource + " · urgent first", homeLink("All my tasks", "Open all my tasks", () => homeOpenTasks(me)), [
            model.assigned.length ? el("div", { class: "home-task-chart", "aria-label": "Recorded task status breakdown" }, [
              el("div", { class: "home-stacked", "aria-hidden": "true" }, model.counts.filter((x) => x[1]).map(([,n,k]) => el("span", { class: k, style: "width:" + (n / model.assigned.length * 100) + "%" }))),
              el("div", { class: "home-legend" }, model.counts.map(([label,n,k]) => el("span", {}, [el("i", { class: k, "aria-hidden": "true" }), el("b", { text: String(n) }), document.createTextNode(" " + label)])))]) : null,
            taskStack
          ], "home-tasks")]),
          actions.length ? homeSection("Meeting action items", "Yours, not added to Tasks yet", homeLink("Meetings", "Open calendar and meetings", () => homeOpenCalendar()), [
            el("ul", { class: "me-list" }, actions.map(({m,d}) => el("li", {}, [el("b", { text: d.text }), document.createTextNode(" · " + pretty(m.date) + (d.due ? " · by " + relDay(d.due) : ""))])))
          ]) : null
        ]),
        el("aside", { class: "home-column home-secondary" }, [
          homeSection("Coming up", calSource, homeLink("Calendar", "Open calendar", () => homeOpenCalendar()), [
            next ? el("div", { class: "home-next-wrap" }, [el("div", { class: "home-next-label", text: HOME_SOURCE.events !== "available" || HOME_SOURCE.meetings !== "available" ? "NEXT RECORDED DATE" : next.state === "confirmed" ? "NEXT CONFIRMED" : "NEXT PLANNED" }), homeEvent(next, true)])
              : el("p", { class: "home-empty", text: HOME_SOURCE.events === "available" && HOME_SOURCE.meetings === "available" ? "Nothing upcoming on your calendar." : "No upcoming entries in the loaded calendar snapshot." }),
            el("div", { class: "home-event-list" }, model.calendar.filter((e) => e !== next).slice(0, HOME_TIMELINE_LIMIT).map((e) => homeEvent(e)))
          ], "home-events"),
          homeSection("Important updates", updatesSource, homeLink("All updates", "Open all updates", () => homeOpenUpdates()), [
            model.updates.length ? el("div", { class: "home-update-list" }, model.updates.map((row) => homeUpdate(row, me)))
              : el("p", { class: "home-empty", text: HOME_SOURCE.updates === "available" ? "No matching updates in the last 14 days. See the complete feed for older items." : "No recent matching entries in the archive; the live feed has not loaded." })
          ], "home-updates")
        ])
      ]),
      el("div", { class: "home-lower" }, [
        homeSection("Money", owed.length ? "Owed to you: " + fmtVnd(owed.reduce((n,m) => n + m.amount,0)) : "Your own records", homeLink("Money", "Open Money", () => setView("money")), [
          owed.length ? el("ul", { class: "me-list" }, moneyRows) : el("p", { class: "home-empty", text: LEDGER ? "Chạm doesn’t owe you anything right now." : "Waiting for your money records." }),
          unsynced.length ? el("p", { class: "an-sub", text: unsynced.length + " line" + (unsynced.length === 1 ? "" : "s") + " you logged " + (unsynced.length === 1 ? "is" : "are") + " waiting to go into the finance sheet." }) : null
        ]),
        sps.length ? homeSection("Sponsors you’re chasing", "Assigned follow-ups", homeLink("Sponsors", "Open Sponsors", () => setView("sponsors")), [
          el("ul", { class: "me-list" }, sps.map((x) => el("li", {}, [el("b", { text: x.name }), document.createTextNode(" · " + (x.next ? "Follow up " + relDay(x.next) : "No follow-up date") + " · " + (STAGES_SP.find(([k]) => k === x.stage) || ["",x.stage])[1])])) )
        ]) : null,
        homeSection("This device", "Notifications", null, [el("p", { class: "home-empty", text: pushState === "on" ? "Notifications are on here. Use Send me a test in the notification bar to check." : "Use Turn on in the notification bar above to hear about your jobs and nudges." })])
      ])
    );
  }
  /* ------------------------------------------------------------------ *
   * The Updates toolbar: one row of buttons, and only the tool you tap
   * opens underneath. Members get "Post an update"; admins also get
   * Announce and the notification list; whoever runs the background jobs
   * gets their status too.
   * ------------------------------------------------------------------ */
  let TOOL_OPEN = (() => { try { return localStorage.getItem("cham-tool") || null; } catch (e) { return null; } })();
  function renderToolbar() {
    const bar = $("tool-bar");
    if (!bar) return;
    const avail = (id) => { const e = $(id); return e && !e.hidden; };
    const ppl = PUSHSTATUS && PUSHSTATUS.people ? Object.entries(PUSHSTATUS.people).filter(([k]) => PEOPLE[k] && !/^Left /.test(PEOPLE[k].role || "")) : [];
    const onN = ppl.filter(([, p]) => p.devices.length).length;
    const sysBad = $("system") && /attention/.test($("system").textContent || "");
    const tools = [
      ["post", "Post an update", avail("upd-admin"), ""],
      ["requests", "From the chat", avail("chat-requests"), REQUESTS && REQUESTS.length ? REQUESTS.length + " request" + (REQUESTS.length === 1 ? "" : "s") : ""],
      ["announce", "Announce", avail("announce"), ""],
      ["poll", "Poll", avail("poll-new"), ""],
      ["notify", "Notifications", avail("whos-on"), ppl.length ? onN + "/" + ppl.length : ""],
      ["system", "Background jobs", avail("system"), sysBad ? "needs a look" : "ok"]
    ].filter((t) => t[2]);
    if (TOOL_OPEN && !tools.some((t) => t[0] === TOOL_OPEN)) TOOL_OPEN = null;
    $("upd-tools").hidden = !tools.length;
    bar.replaceChildren(...tools.map(([k, label, , badge]) => el("button", {
      class: "tool-btn" + (TOOL_OPEN === k ? " on" : "") + (k === "system" && sysBad ? " bad" : ""), type: "button",
      "aria-pressed": String(TOOL_OPEN === k),
      onclick: () => {
        TOOL_OPEN = TOOL_OPEN === k ? null : k;
        try { TOOL_OPEN ? localStorage.setItem("cham-tool", TOOL_OPEN) : localStorage.removeItem("cham-tool"); } catch (e) {}
        renderToolbar();
      }
    }, [document.createTextNode(label), badge ? el("span", { class: "tool-badge", text: badge }) : null])));
    document.querySelectorAll("#upd-tools .tool").forEach((t) => {
      const open = t.dataset.tool === TOOL_OPEN;
      t.classList.toggle("open", open);
      if (open) t.querySelectorAll("details").forEach((d) => { d.open = true; });   // opened on purpose: show it all
    });
  }

  function renderAnnounce() {
    const box = $("announce");
    if (!box) return;
    const on = Boolean(SESSION && SESSION.admin && window.ChamLive && window.ChamLive.announce);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }

    if (!box.childElementCount) {
      const text = el("textarea", { class: "an-text", rows: "2", maxlength: "300",
        placeholder: "@everyone just a quick check \u2026", "aria-label": "Announcement" });
      const count = el("span", { class: "an-count", text: "0 / 300" });
      const msg = el("span", { class: "ad-msg" });
      const send = el("button", { class: "au-go", type: "button", text: "Send to everyone",
        onclick: async () => {
          const t = text.value.trim().replace(/\s+/g, " ");
          msg.classList.remove("bad");
          if (!t) { msg.textContent = "Type the message first."; msg.classList.add("bad"); return; }
          if (!tapTwice(send, "Tap again to send \u2192")) return;
          send.disabled = true; send.textContent = "Sending\u2026";
          try {
            const me = SESSION.personKey;
            await window.ChamLive.announce(t, me, PEOPLE[me] ? PEOPLE[me].name : me);
            logActivity({ who: me, event: "announce", key: true, text: t });
            text.value = ""; count.textContent = "0 / 300";
            msg.textContent = "Queued \u2014 phones buzz in a few seconds.";
          } catch (e) {
            msg.textContent = "Couldn\u2019t send: " + (e.code || e.message || e); msg.classList.add("bad");
          } finally { send.disabled = false; send.textContent = "Send to everyone"; }
        } });
      text.addEventListener("input", () => { count.textContent = text.value.length + " / 300"; });
      text.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send.click(); });
      box.append(
        el("div", { class: "an-head" }, [
          null,
          el("div", {}, [el("h3", { class: "an-h", text: "Announce" }),
            el("p", { class: "an-sub", text: "Goes straight to the phone of everyone with notifications on. Admins only." })])
        ]),
        text,
        el("div", { class: "an-row" }, [count, send]),
        msg,
        el("ul", { class: "an-list", id: "an-list" }));
    }

    /* Sent ones tidy themselves away an hour after sending, and x hides one
       now. Hiding is just for you, on this device - it never unsends. Ones
       still sending always stay, so you can see they went. */
    const list = $("an-list");
    list.replaceChildren();
    clearTimeout(renderAnnounce.timer);
    const hidden = anHidden();
    const shown = (ANNOUNCES || []).filter((a) => a.kind !== "test" &&
      !hidden.includes(a.id) && !(a.status === "sent" && Date.now() - a.at.getTime() > AN_KEEP));
    const nextGone = Math.min(...shown.filter((a) => a.status === "sent").map((a) => a.at.getTime() + AN_KEEP - Date.now()));
    if (isFinite(nextGone)) renderAnnounce.timer = setTimeout(renderAnnounce, Math.max(1000, nextGone + 500));
    shown.forEach((a) => {
      const nudge = a.kind === "nudge";
      const toName = nudge ? (PEOPLE[a.to] ? PEOPLE[a.to].name : a.to) : "";
      const state = a.status !== "sent" ? "Sending\u2026"
        : nudge ? (a.sentTo ? "Buzzed " + toName : toName + " has notifications off")
        : (a.sentTo ? "Sent to " + a.sentTo + " " + (a.sentTo === 1 ? "person" : "people") : "Sent \u2014 nobody else has notifications on yet");
      const when = a.at.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
      const missed = a.status === "sent" && !a.sentTo;
      list.appendChild(el("li", { class: "an-item" + (a.status === "sent" ? " sent" : "") + (missed ? " missed" : "") }, [
        el("span", { class: "an-who", text: (PEOPLE[a.by] ? PEOPLE[a.by].name : a.by)
          + (nudge ? " nudged " + toName : "") + " \u00b7 " + when }),
        el("span", { class: "an-t", text: (a.kind === "poll" ? "Poll: " : "") + a.text }),
        el("span", { class: "an-state", text: (a.status === "sent" ? "\u2713 " : "") + state }),
        a.status === "sent" ? el("button", { class: "an-x", type: "button", "aria-label": "Hide this", title: "Hide this",
          text: "\u00d7", onclick: () => { anHide(a.id); renderAnnounce(); } }) : null
      ]));
    });
  }
  const AN_KEEP = 60 * 60 * 1000;               // sent messages stay in the list for an hour
  function anHidden() {
    try { return JSON.parse(localStorage.getItem("cham-an-hidden") || "[]"); } catch (e) { return anHidden.mem || []; }
  }
  function anHide(id) {
    const ids = anHidden().concat(id).slice(-50);
    anHidden.mem = ids;
    try { localStorage.setItem("cham-an-hidden", JSON.stringify(ids)); } catch (e) { /* private mode: this visit only */ }
  }

  function renderUpdateAdmin() {
    const box = $("upd-admin");
    if (!box) return;
    /* Everyone signed in can log their own progress. Only admins can put
       words in somebody else's mouth, or backdate an entry. */
    const on = Boolean(SESSION && window.ChamLive);
    const admin = Boolean(SESSION && SESSION.admin);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    if (box.childElementCount) return;

    const today = isoDay(new Date());

    /* ---- one line at a time ---- */
    const date = dateField({ value: today, label: "Which day", mode: "past", disabled: !admin });
    const who = admin
      ? peopleOptions(el("select", { class: "ad-in", "aria-label": "Who" }))
      : el("span", { class: "ad-fixed" }, [avatar(SESSION.personKey),
          el("span", { text: PEOPLE[SESSION.personKey] ? PEOPLE[SESSION.personKey].name : "You" })]);
    who.value = admin ? who.value : SESSION.personKey;
    const text = el("input", { class: "ad-in wide", type: "text", placeholder: "What happened", "aria-label": "What happened" });
    const tag = el("input", { class: "ad-in", type: "text", placeholder: "Day label (optional)", "aria-label": "Day label" });
    const keyBox = el("input", { type: "checkbox", id: "upd-key" });
    const msg = el("span", { class: "ad-msg" });

    const post = el("button", { class: "au-go", text: "Post it",
      onclick: async () => {
        msg.classList.remove("bad");
        if (!text.value.trim()) { msg.textContent = "Type what happened first."; msg.classList.add("bad"); return; }
        post.disabled = true; post.textContent = "Posting\u2026";
        try {
          await window.ChamLive.addUpdates([{
            date: admin ? (date.value || today) : today,
            who: admin ? who.value : SESSION.personKey,
            text: text.value.trim(), key: admin ? keyBox.checked : false,
            tag: admin ? (tag.value.trim() || null) : null
          }]);
          text.value = ""; keyBox.checked = false;
          msg.textContent = "Posted. It is on everyone\u2019s phone now.";
        } catch (err) {
          msg.textContent = "Did not post. " + (err.code || err.message);
          msg.classList.add("bad");
        }
        post.disabled = false; post.textContent = "Post it";
      }
    });

    /* ---- paste a whole day ---- */
    const paste = el("textarea", { class: "ad-area", rows: "5",
      placeholder: "Paste the day\u2019s messages here, one per line.\nLines like \u201cBach: we met Mr Marshall\u201d get matched to the right person automatically.",
      "aria-label": "Paste the day\u2019s messages" });
    const drafts = el("div", { class: "drafts" });
    const pmsg = el("span", { class: "ad-msg" });

    function sortIntoLines() {
        drafts.replaceChildren();
        pmsg.textContent = "";
        const lines = parseChat(paste.value);
        if (!lines.length) {
          pmsg.textContent = paste.value.trim()
            ? "Nothing usable in there - it looked like timestamps and reactions."
            : "Paste the messages into the box first.";
          pmsg.classList.add("bad");
          return 0;
        }
        pmsg.classList.remove("bad");
        const board = boardWords();
        lines.forEach((entry) => {
          const chatter = isChatter(entry.text, board);
          const keep = el("input", { type: "checkbox", "aria-label": "Post this line" });
          keep.checked = !chatter;
          const w = peopleOptions(el("select", { class: "ad-in", "aria-label": "Who said it" }));
          w.value = entry.who;
          const t = el("input", { class: "ad-in wide", type: "text", value: entry.text, "aria-label": "What was said" });
          const k = el("input", { type: "checkbox", "aria-label": "Highlight this one" });
          const row = el("div", { class: "draft" + (chatter ? " chatter" : "") }, [
            el("label", { class: "ad-check keep", title: chatter ? "Not about Cham - tick to post it anyway" : "Will be posted" }, [keep]),
            w, t,
            el("label", { class: "ad-check" }, [k, el("span", { text: "highlight" })])
          ]);
          keep.addEventListener("change", () => row.classList.toggle("chatter", !keep.checked));
          row._read = () => ({ who: w.value, text: t.value.trim(), key: k.checked, keep: keep.checked });
          drafts.appendChild(row);
        });
        const guessed = lines.filter((l) => l.who !== "team").length;
        const chat = lines.filter((l) => isChatter(l.text, board)).length;
        pmsg.textContent = (lines.length - chat) + " about Chạm, " + chat + " aren't and are un-ticked. "
          + guessed + " of " + lines.length + " matched to a person \u2014 check the names, then post.";
        return lines.length;
    }

    const sortBtn = el("button", { class: "act", type: "button", text: "Sort it into lines",
      onclick: () => sortIntoLines() });

    const postAll = el("button", { class: "au-go", text: "Post all of it",
      onclick: async () => {
        /* Sorting first is easy to skip, so do it for them rather than
           saying "nothing to post" at somebody who has clearly pasted. */
        if (!drafts.childElementCount && paste.value.trim()) sortIntoLines();
        const rows = [...drafts.children].map((r) => r._read()).filter((r) => r.text && r.keep);
        if (!rows.length) {
          pmsg.textContent = paste.value.trim()
            ? "Nothing ticked to post \u2014 tick the lines you want, or it was all chatter."
            : "Paste the messages into the box first.";
          pmsg.classList.add("bad");
          return;
        }
        pmsg.classList.remove("bad");
        postAll.disabled = true; postAll.textContent = "Posting\u2026";
        try {
          await window.ChamLive.addUpdates(rows.map((r) => ({
            date: date.value || today, who: r.who, text: r.text, key: r.key,
            tag: tag.value.trim() || null
          })));
          drafts.replaceChildren();
          paste.value = "";
          pmsg.textContent = "Posted " + rows.length + " line" + (rows.length === 1 ? "" : "s") + ".";
        } catch (err) {
          pmsg.textContent = "Did not post. " + (err.code || err.message);
          pmsg.classList.add("bad");
        }
        postAll.disabled = false; postAll.textContent = "Post all of it";
      }
    });

    box.append(
      el("h3", { class: "grp", text: admin ? "Add to the feed" : "Log what you did" }),
      el("div", { class: "adrow" }, admin
        ? [date, who, text, el("label", { class: "ad-check" }, [keyBox, el("span", { text: "highlight" })]), post]
        : [who, text, post])
    );
    if (admin) {
      box.append(
        el("div", { class: "adrow" }, [tag, msg]),
        el("details", { class: "viz-details" }, [
          el("summary", { text: "Or paste the whole day out of the chat" }),
          el("div", { class: "pastebox" }, [
            paste,
            el("div", { class: "adrow" }, [sortBtn, postAll, pmsg]),
            drafts
          ])
        ])
      );
    } else {
      box.append(el("div", { class: "adrow" }, [
        el("span", { class: "ad-msg", text: "Goes on today under your name, so everyone can see what you got done." }),
        msg
      ]));
    }
  }

  /* Read-only event details use only already-received native data. A task ID in
   * event.jobs is an explicit relationship. Budget lines and same-name/date sales
   * are candidate matches, never new relations or financial attribution. */
  function calendarEventRecords(event) {
    if (!SESSION || !EVENT_RECORDS_SESSION || !event || !evShown(event)) return null;
    const build = () => {
      const isAdmin = SESSION.admin === true;
      const canFinance = isAdmin || (SESSION.finance === true && !SESSION._admin);
      const taskReady = HOME_SOURCE.tasks === "available";
      const ids = new Set(Array.isArray(event.jobs) ? event.jobs : []);
      const explicit = taskReady ? TASKS.filter(t => ids.has(t.id) && (isAdmin || t.who === SESSION.personKey)) : [];
      explicit.sort((a,b) => (a.status === "done") - (b.status === "done") || (a.due || "9999").localeCompare(b.due || "9999"));
      const taskRows = !taskReady ? [el("p",{class:"ev-records-note",text:"Task feed not available."})] :
        explicit.length ? explicit.map(t => el("button",{type:"button",class:"ev-record-row",onclick:()=>homeOpenTasks(t.who,t.status==="done"?"all":"live",t)},[
          el("div",{class:"ev-record-label"},[el("b",{text:t.title}),el("span",{text:t.due?pretty(t.due):"No due date"})]),
          el("span",{class:"pill "+(t.status==="done"?"done":(t.due && t.due<TODAY)?"late":t.status),text:t.status==="done"?"Complete":(t.due&&t.due<TODAY)?"Overdue":(STATUS[t.status]?.label||"Open")})
        ])) : [el("p",{class:"ev-records-note",text:isAdmin?"No linked tasks in the loaded event.":"No tasks linked to you in this event."})];
      const rows = [el("section",{class:"ev-record-group"},[
        el("div",{class:"ev-record-head"},[el("b",{text:isAdmin?"Linked Tasks":"My Linked Tasks"}),taskReady?el("span",{class:"pill due",text:String(explicit.length)}):null]),...taskRows
      ])];
      if (canFinance) {
        const norm = value=>typeof value==="string"?value.trim().toLowerCase():"";
        const line = norm(event.line);
        // Existing queries can be served from cache. Refuse finance summaries until
        // this signed-in session has received fresh server snapshots of the feeds.
        const moneyReady = EVENT_RECORDS_SERVER.events && EVENT_RECORDS_SERVER.money;
        const salesReady = EVENT_RECORDS_SERVER.events && EVENT_RECORDS_SERVER.sales;
        const financeRows = line && moneyReady && LEDGER ? LEDGER.filter(m=>norm(m.budgetLine)===line):[];
        const validAmounts = financeRows.filter(m=>typeof m.amount==="number"&&Number.isFinite(m.amount)&&m.amount>0);
        const sales = salesReady && SALES && event.date ? SALES.filter(x=>norm(x.name)===norm(event.name)&&x.date===event.date):[];
        // Check all loaded event records, including hidden rows. Never render
        // hidden identities or explain which rows caused a match to be uncertain.
        const sharedSaleMatch = (EVDB||[]).some(e=>e.id!==event.id&&norm(e.name)===norm(event.name)&&e.date===event.date);
        const possibleSale = isAdmin && sales.length===1 && !sharedSaleMatch &&
          typeof sales[0].id==="string" && sales[0].id ? sales[0]:null;
        const matchedOrders = possibleSale && EVENT_RECORDS_SERVER.orders && ORDERS
          ? ORDERS.filter(o=>typeof o.sale==="string"&&o.sale===possibleSale.id).length:null;
        const budgetDetails = !line ? "No budget line set for this event." : !moneyReady ? "Waiting for current event and Money feeds." :
          financeRows.length ? financeRows.length+" matching record"+(financeRows.length===1?"":"s")+
          " ("+validAmounts.length+" with valid positive amounts). These are label matches, not confirmed event costs. No totals attributed here." :
          "No records with this budget line in the loaded ledger.";
        const saleDetails = !salesReady ? "Waiting for current event and sales feeds." : !event.date ? "No event date to match." :
          sales.length===0 ? "No sale with the same name and date." :
          !possibleSale ? sales.length+" candidate sale"+(sales.length===1?"":"s")+". No order count attributed here." :
          "Same name and date match only. Sale is "+(possibleSale.open?"open":"closed")+".";
        const moneyButton = el("button",{class:"act ghost",type:"button",text:"Open Money",onclick:()=>setView("money")});
        rows.push(el("section",{class:"ev-record-group"},[
          el("div",{class:"ev-record-head"},[el("b",{text:"Budget Line Matches"}),el("span",{class:"pill due",text:"Not linked"})]),
          line?el("p",{class:"ev-records-note",text:"Budget line: "+event.line}):null,
          el("p",{class:"ev-records-note",text:budgetDetails})
        ]),el("section",{class:"ev-record-group"},[
          el("div",{class:"ev-record-head"},[el("b",{text:"Possible Sale"}),el("span",{class:"pill due",text:"Not linked"})]),
          el("p",{class:"ev-records-note",text:saleDetails}),
          possibleSale?el("div",{class:"ev-record-metrics"},[
            el("div",{},[el("span",{text:"Loaded orders for matched sale"}),el("b",{text:matchedOrders===null?"Unavailable":String(matchedOrders)})])
          ]):null,
          moneyButton
        ]));
      }
      return rows;
    };
    const key=event.id, opened=EVENT_RECORDS_OPEN.has(key);
    const body=el("div",{class:"ev-records-body"},opened?build():[]);
    const details=el("details",{class:"ev-records",open:opened},[
      el("summary",{},[el("b",{text:"Event Records"}),el("span",{class:"ev-records-read",text:"Read only"})]),body
    ]);
    details.addEventListener("toggle",()=>{if(details.isConnected){if(details.open){EVENT_RECORDS_OPEN.add(key); if(!body.childNodes.length) body.replaceChildren(...build());}
      else {EVENT_RECORDS_OPEN.delete(key); body.replaceChildren();}}});
    return details;
  }

  function renderCalendar() {
    const y = S.month.getFullYear(), m = S.month.getMonth();
    $("cal-month").textContent = MONTH_FULL[m] + " " + y;

    const grid = $("cal-grid");
    grid.innerHTML = "";
    DOW.forEach((d) => grid.appendChild(el("div", { class: "dow", text: d })));

    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const start = new Date(y, m, 1 - lead);
    const ALL = calEvents();
    const byDay = {};
    ALL.forEach((e) => { (byDay[e.date] = byDay[e.date] || []).push(e); });

    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const iso = isoDay(d);
      const evs = byDay[iso] || [];
      const cell = el("button", {
        class: "day" + (d.getMonth() !== m ? " out" : "") + (iso === TODAY ? " today" : "") + (iso === S.selected ? " sel" : ""),
        type: "button",
        "aria-label": pretty(iso) + (evs.length ? ", " + evs.length + " item" + (evs.length === 1 ? "" : "s") : ", nothing on"),
        onclick: () => { S.selected = iso; renderCalendar(); }
      }, [el("span", { class: "num", text: String(d.getDate()) })]);
      evs.slice(0, 2).forEach((e) => cell.appendChild(el("span", { class: "ev " + e.state, text: e.title })));
      if (evs.length > 2) cell.appendChild(el("span", { class: "ev", text: "+" + (evs.length - 2) }));
      grid.appendChild(cell);
    }

    const rail = $("rail");
    rail.innerHTML = "";
    const onDay = ALL.filter((e) => e.date === S.selected);
    const list = onDay.length ? onDay : ALL.filter((e) => e.date >= TODAY).sort((a,b) => a.date < b.date ? -1 : 1);
    const admin = calAdmin();
    $("rail-head").replaceChildren(
      el("span", { text: onDay.length ? "On " + pretty(S.selected) : "Coming up" }),
      admin && S.selected ? el("button", { class: "act ghost cal-add", type: "button", text: "+ Add on " + pretty(S.selected),
        onclick: () => openCalForm("new:" + S.selected, () => newEntryForm(S.selected)) }) : null);
    const adding = CAL_FORM && CAL_FORM.key.startsWith("new:") ? CAL_FORM.node : null;
    if (adding) rail.appendChild(adding);
    if (!list.length && !adding) rail.appendChild(el("div", { class: "empty-state", text: "Nothing on this day." + (admin ? " Tap + Add to put something on it." : "") }));
    list.forEach((e) => {
      const d = fromIso(e.date);
      const key = calKey(e);
      rail.appendChild(el("div", { class: "card evrow " + e.state, "data-sk": "cal:" + e.date + "|" + e.title }, [
        el("div", { class: "d" }, [ el("span", { text: MON[d.getMonth()] }), el("b", { text: String(d.getDate()) }) ]),
        el("div", { style: "min-width:0;flex:1" }, [
          el("div", { class: "t", text: e.title }),
          e.sub ? el("div", { class: "sub", text: e.sub }) : null,
          el("div", { class: "meta", style: "margin-top:5px" }, [
            el("span", { class: "pill " + (e.state === "late" ? "late" : e.state === "target" ? "doing" : e.state === "past" ? "" : "done"),
                         text: e.state === "late" ? "overdue" : e.state === "target" ? "not locked"
                             : e.state === "past" ? "happened" : (e.task ? "a job, due" : "confirmed") }),
            el("span", { class: "pill due", text: relDay(e.date) }),
            calEditButton(e, key),
            calRemoveButton(e)
          ]),
          e.ev ? calendarEventRecords(e.ev) : null,
          CAL_FORM && CAL_FORM.key === key ? CAL_FORM.node : null
        ])
      ]));
    });

    const un = $("undated");
    un.replaceChildren();
    calUndated().forEach((u) => {
      const key = calKey(u);
      un.appendChild(el("div", { class: "card evrow" }, [
        el("div", { class: "d", style: "min-width:46px" }, [el("b", { text: "?" })]),
        el("div", { style: "min-width:0;flex:1" }, [
          el("div", { class: "t", text: u.title }),
          u.sub ? el("div", { class: "sub", text: u.sub }) : null,
          el("div", { class: "meta", style: "margin-top:5px" }, [calEditButton(u, key, "Set a date"), calRemoveButton(u)]),
          u.ev ? calendarEventRecords(u.ev) : null,
          CAL_FORM && CAL_FORM.key === key ? CAL_FORM.node : null
        ])
      ]));
    });
  }

  /* ----- editing the calendar -----
     Admins can change anything on it: a job (title, who, date, note), an
     event, a meeting, or one of the plan's own dates. The open form is kept
     as a node and put back after every re-render, so a live update landing
     mid-edit doesn't wipe what's been typed. */
  let CAL_FORM = null;                  // { key, node }
  const calAdmin = () => Boolean(SESSION && SESSION.admin && window.ChamLive);
  function calKey(e) {
    if (e.task) return "task:" + e.task.id;
    if (e.meeting) return "meeting:" + e.meeting.id;
    if (e.ev) return "ev:" + e.ev.id;
    return "plan:" + planKey(e.plan || e);
  }
  function openCalForm(key, make) {
    CAL_FORM = CAL_FORM && CAL_FORM.key === key ? null : { key, node: make() };   // tapping Edit again closes it
    renderCalendar();
    if (CAL_FORM) { const f = CAL_FORM.node.querySelector("input, select"); if (f) f.focus(); }
  }
  function closeCalForm() { CAL_FORM = null; renderCalendar(); }

  function calEditButton(e, key, label) {
    if (!calAdmin()) return null;
    if (e.task && !e.task.id) return null;                                  // a job from the plan, not the live board
    const open = CAL_FORM && CAL_FORM.key === key;
    return el("button", { class: "act ghost cal-edit" + (open ? " on" : ""), type: "button", text: open ? "Close" : (label && !e.task ? label : "Edit"),
      onclick: () => {
        if (e.meeting) { setView("calendar"); openMeeting(e.meeting); const f = $("mt-form"); if (f) f.scrollIntoView({ block: "center" }); return; }
        openCalForm(key, () => e.task ? taskForm(e.task, closeCalForm) : eventEntryForm(e));
      } });
  }

  /* Take something off the calendar. A job or meeting is deleted outright;
     a plan date (or an edited copy of one) is hidden rather than deleted,
     or the plan's own version would come straight back. */
  async function removeCalItem(e) {
    if (!calAdmin()) throw new Error("Admin access required.");
    if (e.task) await window.ChamLive.deleteTask(e.task.id);
    else if (e.meeting) await window.ChamLive.deleteMeeting(e.meeting.id);
    else if (e.plan) await window.ChamLive.saveEvent(null, { name: e.title, date: e.date || "", hidden: true, replaces: planKey(e.plan) });
    else if (!e.ev?.id) throw new Error("Event unavailable. Refresh the calendar.");
    else if (e.ev.replaces) await window.ChamLive.saveEvent(e.ev.id, { hidden: true });
    else await window.ChamLive.deleteEvent(e.ev.id);
    if (e.ev && EV_EDIT === e.ev.id) { EV_EDIT = null; renderCountdown(); }
    if (CAL_FORM && CAL_FORM.key === calKey(e)) CAL_FORM = null;
    if (S.view === "calendar") renderCalendar();
    toast(e.task ? "Job deleted" : "Removed from the calendar");
  }
  function calRemoveButton(e) {
    if (!calAdmin() || (e.task && !e.task.id)) return null;
    return el("button", { class: "act ghost danger cal-rm", type: "button", text: "Remove",
      title: e.task ? "Delete this job" : e.meeting ? "Delete this meeting" : "Take it off the calendar",
      onclick: async (x) => {
        const b = x.currentTarget;
        if (!tapTwice(b, e.task ? "Tap again to delete the job" : e.meeting ? "Tap again to delete the meeting" : "Tap again to remove")) return;
        b.disabled = true;
        try { await removeCalItem(e); } catch (err) { b.disabled = false; toast("Didn’t remove. " + (err.code || err.message)); }
      } });
  }

  /* an event, or one of the plan's dates (which becomes a saved event) */
  function eventEntryForm(e) {
    const ev = e.ev || null, plan = e.plan || null;
    const name = el("input", { class: "ad-in wide", type: "text", maxlength: "80", value: e.title || "", "aria-label": "What it is" });
    const date = dateField({ value: e.date || "", label: "Date", none: true });
    const sub = el("input", { class: "ad-in wide", type: "text", maxlength: "160", value: ev ? ev.sub || "" : e.sub || "", placeholder: "A line about it (optional)", "aria-label": "Details" });
    const locked = el("input", { type: "checkbox", checked: ev ? ev.locked === true : e.state === "confirmed" || e.state === "past" });
    const msg = el("span", { class: "ad-msg" });
    const fail = (err) => { msg.textContent = "Didn’t save. " + (err.code || err.message); msg.classList.add("bad"); };
    const save = el("button", { class: "au-go", type: "button", text: "Save", onclick: async () => {
      if (!name.value.trim()) { msg.textContent = "It needs a name."; msg.classList.add("bad"); return; }
      save.disabled = true;
      const out = { name: name.value.trim(), date: date.value || "", sub: sub.value.trim(), locked: locked.checked };
      if (plan) out.replaces = planKey(plan);
      try { await window.ChamLive.saveEvent(ev ? ev.id : null, out); closeCalForm(); toast("Calendar updated"); }
      catch (err) { save.disabled = false; fail(err); }
    } });
    const del = el("button", { class: "act ghost danger", type: "button", text: "Remove", onclick: async (x) => {
      if (!tapTwice(x.currentTarget, "Tap again to remove")) return;
      del.disabled = save.disabled = true;
      try { await removeCalItem(e); }
      catch (err) { del.disabled = save.disabled = false; toast("Didn’t remove. " + (err.code || err.message)); }
    } });
    return el("div", { class: "tedit cal-form" }, [
      el("div", { class: "adrow" }, [name, date]),
      el("div", { class: "adrow" }, [sub]),
      el("label", { class: "sp-lbl" }, [locked, document.createTextNode(" Date is locked in (not just a target)")]),
      el("div", { class: "adrow" }, [save, el("button", { class: "act ghost", type: "button", text: "Cancel", onclick: closeCalForm }), del]),
      el("span", { class: "ad-msg", text: date.value ? "Clear the date to move it to “Waiting on a date”." : "Give it a date and it goes on the calendar." }),
      msg
    ]);
  }

  /* + Add on a day: an event, or a job due that day */
  function newEntryForm(day) {
    let kind = "event";
    const pick = el("div", { class: "filters" });
    const title = el("input", { class: "ad-in wide", type: "text", maxlength: "120", placeholder: "Event, e.g. Cookie order run", "aria-label": "What it is" });
    const date = dateField({ value: day, label: "Date", mode: "any" });
    const who = peopleOptions(el("select", { class: "ad-in", "aria-label": "Whose job" }));
    who.value = SESSION && PEOPLE[SESSION.personKey] ? SESSION.personKey : "team";
    const locked = el("input", { type: "checkbox", checked: true });
    const lockRow = el("label", { class: "sp-lbl" }, [locked, document.createTextNode(" Date is locked in")]);
    const msg = el("span", { class: "ad-msg" });
    const show = () => {
      who.hidden = kind !== "job"; lockRow.hidden = kind !== "event";
      title.placeholder = kind === "job" ? "The job, e.g. Print the price signs" : "Event, e.g. Cookie order run";
      pick.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === kind)));
    };
    [["event", "Event"], ["job", "Job due that day"]].forEach(([k, label]) => pick.appendChild(el("button", {
      class: "chipbtn plain", type: "button", "data-k": k, text: label, onclick: () => { kind = k; show(); } })));
    const save = el("button", { class: "au-go", type: "button", text: "Add", onclick: async () => {
      if (!title.value.trim()) { msg.textContent = "Say what it is."; msg.classList.add("bad"); return; }
      save.disabled = true;
      try {
        if (kind === "job") {
          const id = await window.ChamLive.addTask({ who: who.value, title: title.value.trim(), due: date.value || null });
          logActivity({ who: SESSION.personKey, ref: id, event: "assign",
            text: "Gave " + (PEOPLE[who.value] ? PEOPLE[who.value].name : who.value) + " a job: **"
              + title.value.trim() + "**" + (date.value ? ", due " + pretty(date.value) : "") });
        } else {
          await window.ChamLive.saveEvent(null, { name: title.value.trim(), date: date.value || "", locked: locked.checked, sub: "" });
        }
        closeCalForm(); toast(kind === "job" ? "Job added" : "Added to the calendar");
      } catch (err) { save.disabled = false; msg.textContent = "Didn’t save. " + (err.code || err.message); msg.classList.add("bad"); }
    } });
    show();
    [title].forEach((i) => i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") save.click(); if (ev.key === "Escape") closeCalForm(); }));
    return el("div", { class: "card tedit cal-form cal-new" }, [
      el("b", { text: "Add to " + pretty(day) }),
      pick,
      el("div", { class: "adrow" }, [title, who, date]),
      lockRow,
      el("div", { class: "adrow" }, [save, el("button", { class: "act ghost", type: "button", text: "Cancel", onclick: closeCalForm })]),
      msg
    ]);
  }

  $("cal-prev").addEventListener("click", () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth()-1, 1); renderCalendar(); });
  $("cal-next").addEventListener("click", () => { S.month = new Date(S.month.getFullYear(), S.month.getMonth()+1, 1); renderCalendar(); });
  $("cal-today").addEventListener("click", () => {
    const d = fromIso(TODAY);
    S.month = new Date(d.getFullYear(), d.getMonth(), 1);
    S.selected = TODAY;
    renderCalendar();
  });

  /* ----- tasks ----- */
  function renderTasks() {
    const pbox = $("task-filters");
    if (!pbox.childElementCount) {
      const order = ["all"].concat([...new Set(TASKS.map((t) => t.who))].filter((k) => PEOPLE[k])
        .sort((a, b) => PEOPLE[a].name.localeCompare(PEOPLE[b].name)));
      const pick = el("select", { class: "ad-in", "aria-label": "Whose jobs" }, order.map((k) => {
        const count = k === "all" ? liveTasks().length : TASKS.filter((t) => t.who === k && t.status !== "done").length;
        // a dot in the person's own colour (shown only where the open list can be styled)
        const dot = el("span", { class: "opt-dot", "aria-hidden": "true" });
        dot.style.background = k === "all" ? "var(--muted)" : PEOPLE[k].color;
        return el("option", { value: k }, [dot, document.createTextNode((k === "all" ? "Everyone" : PEOPLE[k].name) + " \u00b7 " + count + " open")]);
      }));
      pick.value = order.includes(S.person) ? S.person : "all";
      pick.addEventListener("change", () => { S.person = pick.value; renderTasks(); });
      pbox.appendChild(pick);

      const sbox = $("status-filters");
      [["live","Still open"],["all","Everything"],["done","Finished"]].forEach(([k, label]) => {
        sbox.appendChild(el("button", {
          class: "sub-b", type: "button", role: "tab", "aria-selected": String(S.status === k), "data-k": k,
          text: label,
          onclick: () => { S.status = k; sbox.querySelectorAll(".sub-b").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.k === k))); renderTasks(); }
        }));
      });
    }

    const board = $("board");
    board.innerHTML = "";
    const who = S.person === "all" ? [...new Set(TASKS.map((t) => t.who))] : [S.person];
    let any = false;

    const archive = [];
    who.forEach((k) => {
      let rows = TASKS.filter((t) => t.who === k);
      // finished more than a month ago: folded into the archive at the bottom
      rows = rows.filter((t) => { if (isArchived(t)) { archive.push(t); return false; } return true; });
      if (S.status === "live") rows = rows.filter((t) => t.status !== "done");
      if (S.status === "done") rows = rows.filter((t) => t.status === "done");
      if (!rows.length) return;
      any = true;
      const rank = { late: 0, blocked: 1, doing: 2, open: 3, done: 4 };
      rows.sort((a,b) => (rank[a.status] - rank[b.status]) || a.title.localeCompare(b.title));

      board.appendChild(el("h3", { class: "grp" }, [
        avatar(k, true),
        el("span", { text: PEOPLE[k].name }),
        PEOPLE[k].role ? el("span", { style: "color:var(--muted);font-weight:400;text-transform:none;letter-spacing:0;font-family:var(--sans);font-size:12.5px", text: PEOPLE[k].role }) : null
      ]));

      const list = el("div", { class: "tasklist" });
      rows.forEach((t) => {
        const late = t.status === "late" || (t.due && t.status !== "done" && t.due < TODAY);
        const meta = el("div", { class: "meta" }, [
          el("span", { class: "pill " + (late ? "late" : t.status), text: late ? "overdue" : STATUS[t.status].label })
        ]);
        if (t.due) meta.appendChild(el("span", { class: "pill due", text: (late ? "was due " : "due ") + pretty(t.due) }));
        if (!t.due && t.since) meta.appendChild(el("span", { class: "pill due", text: "since " + pretty(t.since) }));
        const pct = t.status === "done" ? 100 : (t.progress || 0);
        const body = el("div", { class: "body" }, [
          el("div", { class: "tt", text: t.title }),
          t.note ? el("div", { class: "note", text: t.note }) : null,
          meta
        ]);
        if (pct > 0 && t.status !== "done") {
          body.appendChild(el("div", { class: "tprog" }, [
            el("div", { class: "tprog-track" }, [el("i", { style: "width:" + pct + "%" })]),
            el("span", { class: "tprog-n", text: pct + "%" })
          ]));
        }
        if (canEdit(t)) body.appendChild(taskActions(t));
        const editing = TASK_FORM && TASK_FORM.id === t.id && canEdit(t);
        if (editing) body.hidden = true;
        list.appendChild(el("article", { class: "card task s-" + (late ? "late" : t.status), "data-sk": "task:" + (t.id || t.title) },
          [body, editing ? TASK_FORM.node : null]));
      });
      board.appendChild(list);
    });

    if (!any) board.appendChild(el("div", { class: "empty-state", text: "Nothing here with that filter." }));

    if (archive.length && S.status !== "live") {
      archive.sort((a, b) => String(finishedOn(b)).localeCompare(String(finishedOn(a))));
      board.appendChild(el("details", { class: "archive" }, [
        el("summary", { text: "Archive · " + archive.length + " job" + (archive.length === 1 ? "" : "s") + " finished more than a month ago" }),
        el("ul", { class: "me-list" }, archive.map((t) => el("li", { "data-sk": "task:" + (t.id || t.title) }, [
          avatar(t.who), document.createTextNode(" "),
          el("b", { text: t.title }),
          document.createTextNode(" · " + (PEOPLE[t.who] ? PEOPLE[t.who].name : t.who) + " · finished " + pretty(finishedOn(t)))
        ])))
      ]));
    }
  }

  /* When a finished job was finished: the tick-off date, else its due date. */
  const finishedOn = (t) => t.doneOn || t.due || null;
  function isArchived(t) {
    const d = t.status === "done" ? finishedOn(t) : null;
    return Boolean(d) && days(d, TODAY) > 30;
  }

  /* ------------------------------------------------------------------ *
   * moving a job along — only shown to the person it belongs to, or to
   * an admin. Everything here goes straight to Firestore.
   * ------------------------------------------------------------------ */
  const MOVES = [["open","Not started"],["doing","Doing it"],["blocked","Stuck"],["done","Done"]];

  function taskActions(t) {
    const row = el("div", { class: "acts" });

    MOVES.forEach(([k, label]) => {
      row.appendChild(el("button", {
        class: "act act-move" + (t.status === k ? " on" : ""),
        "aria-pressed": String(t.status === k),
        text: label,
        onclick: async (e) => {
          const b = e.currentTarget;
          if (b.classList.contains("on")) return;
          /* Show the choice at once rather than greying the button until the
             database answers: a slow or dropped connection used to leave the
             buttons dead with no word of why. */
          const moves = [...row.querySelectorAll(".act-move")];
          const was = moves.find((x) => x.classList.contains("on"));
          const press = (on) => moves.forEach((x) => { x.classList.toggle("on", x === on); x.setAttribute("aria-pressed", String(x === on)); });
          press(b);
          const slow = setTimeout(() => flash(row, "Still saving \u2014 check your internet connection."), 8000);
          try {
            await window.ChamLive.setStatus(t.id, k);
            const old = row.querySelector(".act-err"); if (old) old.remove();
            if (k === "done") logActivity({ who: t.who, ref: t.id, event: "done", text: "Finished **" + t.title + "**" });
            if (k === "blocked") logActivity({ who: t.who, ref: t.id, event: "stuck",
              text: "Stuck on **" + t.title + "**" + (t.note ? " \u2014 " + t.note : "") });
          }
          catch (err) { press(was); flash(row, "Did not save. " + (err.code || err.message)); }
          finally { clearTimeout(slow); }
        }
      }));
    });

    if (SESSION && SESSION.admin) {
      row.appendChild(el("button", {
        class: "act ghost", type: "button", text: "Edit",
        onclick: () => openEditor(t)
      }));
      /* Nudge: buzz the owner's phone about this job. Not on your own jobs,
         the group's, or finished ones; once per job every ten minutes. */
      if (t.status !== "done" && t.who && t.who !== "team" && t.who !== SESSION.personKey
          && PEOPLE[t.who] && window.ChamLive && window.ChamLive.nudge) {
        const recent = Date.now() - (NUDGED[t.id] || 0) < 10 * 60 * 1000;
        row.appendChild(el("button", {
          class: "act nudge" + (recent ? " sent" : ""), type: "button", disabled: recent,
          text: recent ? "Nudged \u2713" : "Nudge",
          title: "Buzz " + PEOPLE[t.who].name + "\u2019s phone about this job",
          onclick: async (e) => {
            const b = e.currentTarget;
            const name = PEOPLE[t.who].name;
            const late = t.due && t.due < TODAY;
            const text = t.title + (t.due ? (late ? " \u2014 past its date (" + relDay(t.due) + ")" : " \u2014 due " + relDay(t.due)) : "");
            b.disabled = true; b.textContent = "Nudging\u2026";
            try {
              const me = SESSION.personKey;
              await window.ChamLive.nudge(text, t.who, me, PEOPLE[me] ? PEOPLE[me].name : me, t.id);
              NUDGED[t.id] = Date.now();
              b.textContent = "Nudged \u2713"; b.classList.add("sent");
              toast("Nudge sent to " + name);
            } catch (err) {
              b.disabled = false; b.textContent = "Nudge";
              flash(row, "Couldn\u2019t nudge. " + (err.code || err.message));
            }
          }
        }));
      }
    }

    /* How far along, in the owner's own words. Marking it Done sets this
       to 100 on its own, so nobody has to do both. */
    if (t.status !== "done") {
      const now = t.progress || 0;
      const out = el("span", { class: "sl-n", text: now + "%" });
      const sl = el("input", {
        class: "sl", type: "range", min: "0", max: "100", step: "5", value: String(now),
        "aria-label": "How far along " + t.title + " is"
      });
      sl.addEventListener("input", () => { out.textContent = sl.value + "%"; });
      sl.addEventListener("change", async () => {
        sl.disabled = true;
        try { await window.ChamLive.setProgress(t.id, Number(sl.value)); }
        catch (err) { flash(row, "Did not save. " + (err.code || err.message)); }
        sl.disabled = false;
      });
      row.appendChild(el("span", { class: "slwrap" }, [
        el("span", { class: "sl-k", text: "how far" }), sl, out
      ]));
    }

    /* admins edit the note in the full editor; the owner gets just the note */
    if (!(SESSION && SESSION.admin)) {
      row.appendChild(el("button", {
        class: "act ghost", type: "button", text: t.note ? "Edit note" : "Add note",
        onclick: () => openEditor(t, true)
      }));
    }

    if (SESSION && SESSION.admin) {
      row.appendChild(el("button", {
        class: "act ghost danger", text: "Delete",
        onclick: async (e) => {
          if (!tapTwice(e.currentTarget, "Tap again to delete")) return;
          try { await window.ChamLive.deleteTask(t.id); }
          catch (err) { flash(row, "Did not delete. " + (err.code || err.message)); }
        }
      }));
    }
    return row;
  }

  /* The open job editor on the Tasks tab, kept as a node and put back after
     each re-render so a live update doesn't wipe what's being typed. */
  let TASK_FORM = null;                 // { id, node }
  function openEditor(t, noteOnly) {
    if (S.view === "me") homeOpenTasks(t.who, t.status === "done" ? "all" : "live", t);
    TASK_FORM = TASK_FORM && TASK_FORM.id === t.id ? null
      : { id: t.id, node: taskForm(t, () => { TASK_FORM = null; renderTasks(); }, noteOnly) };
    renderTasks();
    if (TASK_FORM) { const f = TASK_FORM.node.querySelector("input, textarea"); if (f) f.focus(); }
  }

  /** A job's editor. Admins change everything - what it is, whose it is,
      when it's due, the note. Anyone else only gets the note on their own
      job: the security rules refuse the rest from them, so it isn't shown. */
  function taskForm(t, close, noteOnly) {
    const full = Boolean(SESSION && SESSION.admin) && !noteOnly;
    const title = el("input", { class: "ad-in wide", type: "text", maxlength: "160", value: t.title, "aria-label": "What the job is" });
    const who = peopleOptions(el("select", { class: "ad-in", "aria-label": "Whose job" }));
    who.value = t.who;
    const due = dateField({ value: t.due || "", label: "Due date", none: true });
    const note = el("textarea", { class: "an-text", rows: "2", maxlength: "600", placeholder: "Note: where it's at, what's in the way", "aria-label": "Note" });
    note.value = t.note || "";
    const msg = el("span", { class: "ad-msg" });

    const save = el("button", { class: "au-go", type: "button", text: "Save",
      onclick: async () => {
        if (full && !title.value.trim()) { msg.textContent = "It needs a title."; msg.classList.add("bad"); return; }
        save.disabled = true; save.textContent = "Saving\u2026";
        try {
          if (full) {
            await window.ChamLive.editTask(t.id, { title: title.value.trim(), who: who.value, due: due.value || null, note: note.value.trim() });
            if (who.value !== t.who) logActivity({ who: SESSION.personKey, ref: t.id + ":" + who.value, event: "assign",
              text: "Gave " + (PEOPLE[who.value] ? PEOPLE[who.value].name : who.value) + " a job: **" + title.value.trim() + "**"
                + (due.value ? ", due " + pretty(due.value) : "") });
          } else {
            await window.ChamLive.setNote(t.id, note.value.trim());
          }
          toast("Saved");
          close();
        } catch (err) {
          msg.textContent = "Did not save. " + (err.code || err.message);
          msg.classList.add("bad");
          save.disabled = false; save.textContent = "Save";
        }
      }
    });

    [title].forEach((i) => i.addEventListener("keydown", (e) => {   // not the date: Enter there picks a date
      if (e.key === "Enter") save.click();
      if (e.key === "Escape") close();
    }));
    note.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    return el("div", { class: "tedit" }, [
      full ? el("div", { class: "adrow" }, [title]) : null,
      full ? el("div", { class: "adrow" }, [who, due]) : null,
      el("div", { class: "adrow" }, [note]),
      el("div", { class: "adrow" }, [save, el("button", { class: "act ghost", type: "button", text: "Cancel", onclick: close }),
        full ? el("span", { class: "ad-msg", text: "No date = \u201cWaiting on a date\u201d on the calendar." }) : null]),
      msg
    ]);
  }

  function flash(node, msg) {
    const old = node.querySelector(".act-err");
    if (old) old.remove();
    node.appendChild(el("span", { class: "act-err", text: msg }));
  }

  /* ------------------------------------------------------------------ *
   * admin panel — Peter and Bach hand out the work here
   * ------------------------------------------------------------------ */
  function renderAdmin() {
    const box = $("admin-panel");
    if (!box) return;
    const on = Boolean(SESSION && SESSION.admin && window.ChamLive);
    const btn = $("new-job-btn");
    if (btn) {
      btn.hidden = !on;
      btn.onclick = () => { S.newJob = !S.newJob; renderAdmin(); if (S.newJob) { const f = box.querySelector("input[type=text]"); if (f) f.focus(); } };
      btn.textContent = S.newJob ? "Close" : "+ New job";
      btn.classList.toggle("open", Boolean(S.newJob));
    }
    box.hidden = !on || !S.newJob;                 // the form opens from the New job button
    if (!on) { box.replaceChildren(); return; }
    if (box.childElementCount) return;

    const who = el("select", { class: "ad-in", "aria-label": "Who it is for" });
    Object.keys(PEOPLE)
      .filter((k) => k !== "team" && !/^Left /.test(PEOPLE[k].role || ""))
      .forEach((k) => who.appendChild(el("option", { value: k, text: PEOPLE[k].name })));

    const title = el("input", { class: "ad-in wide", type: "text", placeholder: "e.g. Print the price signs", "aria-label": "What needs doing" });
    const due   = dateField({ label: "Due date", none: true });
    const note  = el("input", { class: "ad-in wide", type: "text", placeholder: "Optional: where to start, who to ask", "aria-label": "Note" });
    const msg   = el("span", { class: "ad-msg" });

    const go = el("button", { class: "au-go", text: "Give out this job",
      onclick: async () => {
        msg.classList.remove("bad");
        if (!title.value.trim()) { msg.textContent = "It needs a title."; msg.classList.add("bad"); return; }
        go.disabled = true; go.textContent = "Saving…";
        try {
          const newId = await window.ChamLive.addTask({
            who: who.value, title: title.value.trim(),
            note: note.value.trim(), due: due.value || null
          });
          logActivity({ who: SESSION.personKey, ref: newId, event: "assign",
            text: "Gave " + (PEOPLE[who.value] ? PEOPLE[who.value].name : who.value) + " a job: **"
              + title.value.trim() + "**" + (due.value ? ", due " + pretty(due.value) : "") });
          title.value = ""; note.value = ""; due.value = "";
          msg.textContent = "Added \u2014 it\u2019s on their Tasks tab now.";
          title.focus();
        } catch (err) {
          msg.textContent = "Did not save. " + (err.code || err.message);
          msg.classList.add("bad");
        }
        go.disabled = false; go.textContent = "Give out this job";
      }
    });

    const field = (label, control) => el("div", { class: "nj-f" }, [el("span", { class: "nj-l", text: label }), control]);
    box.append(
      el("h3", { class: "nj-title", text: "New job" }),
      el("div", { class: "nj-row" }, [field("For", who), field("What needs doing", title)]),
      field("Due", due),
      field("Note", note),
      el("div", { class: "nj-foot" }, [go, msg])
    );
  }

  /* ------------------------------------------------------------------ *
   * tracker - the analytics view.
   *
   * Three questions, three charts: how much has everyone got through, who
   * is behind, and what is coming up. Progress is an ordered scale, so it
   * uses one hue getting darker, not four colours competing.
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ *
   * points
   *
   * Same rules as scripts/push.py, which sends the Monday report - change
   * one, change both.
   *   finished by the due date      +10
   *   finished, no date / unknown   +5
   *   finished late                 +3   (still better than not finishing)
   *   open and past its date        -5   each, for as long as it stays late
   * Officer of the week: most points from jobs finished last Mon-Sun.
   * ------------------------------------------------------------------ */
  const PTS = { onTime: 10, noDate: 5, late: 3, overdue: -5 };
  const shiftDay = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return isoDay(d); };
  const weekStart = (iso) => shiftDay(iso, -((new Date(iso + "T00:00:00").getDay() + 6) % 7));
  function jobPoints(t) {
    if (t.status !== "done") return (t.due && t.due < TODAY) ? PTS.overdue : 0;
    if (!t.due || !t.doneOn) return PTS.noDate;
    return t.doneOn <= t.due ? PTS.onTime : PTS.late;
  }
  function pointsTable() {
    const mon = weekStart(TODAY), lastMon = shiftDay(mon, -7);
    const P = {};
    const row = (k) => P[k] || (P[k] = { key: k, total: 0, week: 0, lastWeek: 0, onTime: 0, late: 0, overdue: 0 });
    TASKS.forEach((t) => {
      if (!t.who || t.who === "team" || !PEOPLE[t.who] || /^Left /.test(PEOPLE[t.who].role || "")) return;
      const p = jobPoints(t), r = row(t.who);
      r.total += p;
      if (t.status !== "done") {
        if (p < 0) { r.overdue++; r.week += p; }
        return;
      }
      if (p === PTS.onTime) r.onTime++;
      if (p === PTS.late) r.late++;
      if (t.doneOn && t.doneOn >= mon) r.week += p;
      else if (t.doneOn && t.doneOn >= lastMon) r.lastWeek += p;
    });
    const rows = Object.values(P);
    const topLast = Math.max(0, ...rows.map((r) => r.lastWeek));
    const officers = topLast > 0 ? rows.filter((r) => r.lastWeek === topLast).map((r) => r.key) : [];
    const topWeek = Math.max(0, ...rows.map((r) => r.week));
    const leaders = topWeek > 0 ? rows.filter((r) => r.week === topWeek).map((r) => r.key) : [];
    return { rows, officers, topLast, leaders, topWeek };
  }

  function renderPoints(box) {
    const pt = pointsTable();
    const sec = el("section", { class: "viz" }, [
      el("h3", { class: "viz-h", text: "Points" }),
      el("p", { class: "viz-sub",
        text: "+10 finished by the date \u00b7 +5 no date \u00b7 +3 finished late \u00b7 \u22125 for every job sitting past its date. Officer of the week is whoever scored most last Monday to Sunday." })
    ]);

    const who = (ks) => ks.map((k) => PEOPLE[k].name).join(" & ");
    const badge = el("div", { class: "officer" }, [
      el("div", { class: "officer-t" }, pt.officers.length
        ? [el("span", { class: "officer-k", text: "Officer of the week" }),
           el("span", { class: "officer-n", text: who(pt.officers) }),
           el("span", { class: "officer-s", text: pt.topLast + " points last week" })]
        : [el("span", { class: "officer-k", text: "Officer of the week" }),
           el("span", { class: "officer-n", text: "Nobody yet" }),
           el("span", { class: "officer-s", text: "Nobody finished a job last week. Next Monday it could be you." })]),
      pt.leaders.length ? el("div", { class: "officer-now" }, [
        el("span", { class: "officer-k", text: "Leading this week" }),
        el("span", { class: "officer-n sm", text: who(pt.leaders) + " \u00b7 " + pt.topWeek })]) : null
    ]);
    sec.appendChild(badge);

    const view = S.pointsView || "total";
    const tog = el("div", { class: "filters pts-tog" });
    [["total", "All time"], ["week", "This week"]].forEach(([k, label]) => tog.appendChild(el("button", {
      class: "chipbtn plain", "aria-pressed": String(view === k), text: label,
      onclick: () => { S.pointsView = k; renderTracker(); }
    })));
    sec.appendChild(tog);

    const rows = pt.rows.slice().sort((a, b) => b[view] - a[view] || b.onTime - a.onTime
      || PEOPLE[a.key].name.localeCompare(PEOPLE[b.key].name));
    const most = Math.max(1, ...rows.map((r) => Math.abs(r[view])));
    const plot = el("div", { class: "viz-plot" });
    rows.forEach((r) => {
      const v = r[view];
      const bar = el("button", {
        class: "pbar" + (v < 0 ? " neg" : ""), type: "button",
        style: "width:" + (v ? Math.max(2, Math.round(Math.abs(v) / most * 100)) : 0) + "%",
        "aria-label": PEOPLE[r.key].name + ": " + v + " points"
      });
      tip(bar, [PEOPLE[r.key].name, v + " point" + (Math.abs(v) === 1 ? "" : "s") + (view === "week" ? " this week" : " all time"),
                r.onTime + " on time \u00b7 " + r.late + " late \u00b7 " + r.overdue + " past its date now"]);
      // ties share a medal: rank = how many different scores beat this one
      const rank = new Set(rows.map((x) => x[view]).filter((x) => x > v)).size;
      const medal = view === "total" && v > 0 ? ["1st", "2nd", "3rd"][rank] : null;
      plot.appendChild(el("div", { class: "hrow" }, [
        el("span", { class: "hname" }, [avatar(r.key), el("span", {
          text: PEOPLE[r.key].name + (pt.officers.includes(r.key) ? " \u00b7 officer" : "") + (medal ? " \u00b7 " + medal : "") })]),
        el("div", { class: "htrack" }, [bar]),
        el("span", { class: "hval" + (v < 0 ? " bad" : ""), text: (v > 0 ? "+" : "") + v })
      ]));
    });
    sec.appendChild(plot);
    box.appendChild(sec);
  }

  function statsFor(key) {
    const mine = TASKS.filter((t) => t.who === key);
    const isDone = (t) => t.status === "done";
    const done = mine.filter(isDone);
    const doing = mine.filter((t) => t.status === "doing");
    const rest = mine.filter((t) => !isDone(t) && t.status !== "doing");
    const open = mine.filter((t) => !isDone(t));
    const overdue = open.filter((t) => t.due && t.due < TODAY);

    let daysLate = 0, worst = 0;
    overdue.forEach((t) => {
      const n = days(t.due, TODAY) || 0;
      daysLate += n;
      if (n > worst) worst = n;
    });

    /* Average of how far along everything is, a finished job counting as
       100. Somebody most of the way through four jobs is not on zero, which
       is what counting only finished ones would claim. */
    const avg = mine.length
      ? Math.round(mine.reduce((a, t) => a + (t.status === "done" ? 100 : (t.progress || 0)), 0) / mine.length)
      : 0;

    return {
      key, total: mine.length,
      done: done.length, doing: doing.length, rest: rest.length,
      open: open.length, overdue: overdue.length,
      daysLate, worst, avg,
      pct: mine.length ? Math.round((done.length / mine.length) * 100) : 0
    };
  }

  /* one tooltip element, reused by every mark */
  let tipEl = null;
  function tip(node, lines) {
    const show = (e) => {
      if (!tipEl) { tipEl = el("div", { class: "viz-tip", role: "status" }); document.body.appendChild(tipEl); }
      tipEl.replaceChildren();
      lines.forEach((l, i) => tipEl.appendChild(el("div", { class: i ? "r" : "h", text: l })));
      tipEl.hidden = false;
      const r = node.getBoundingClientRect();
      const x = (e && e.clientX !== undefined) ? e.clientX : r.left + r.width / 2;
      tipEl.style.left = Math.min(Math.max(8, x), window.innerWidth - tipEl.offsetWidth - 8) + "px";
      tipEl.style.top = (r.top + window.scrollY - tipEl.offsetHeight - 10) + "px";
    };
    const hide = () => { if (tipEl) tipEl.hidden = true; };
    node.addEventListener("pointermove", show);
    node.addEventListener("pointerenter", show);
    node.addEventListener("focus", show);
    node.addEventListener("pointerleave", hide);
    node.addEventListener("blur", hide);
  }

  const STAGES = [
    { k: "done",  cls: "s-done",  label: "Finished" },
    { k: "doing", cls: "s-doing", label: "In progress" },
    { k: "rest",  cls: "s-rest",  label: "Not started" }
  ];

  function legend(items) {
    const box = el("div", { class: "viz-legend" });
    items.forEach(([cls, label]) => {
      box.appendChild(el("span", { class: "lg" }, [
        el("i", { class: "sw " + cls, "aria-hidden": "true" }),
        el("span", { text: label })
      ]));
    });
    return box;
  }

  function renderTracker() {
    const sbox = $("track-sort");
    if (!sbox.childElementCount) {
      [["behind","Furthest behind"],["done","Most finished"],["far","Furthest along"],["load","Biggest workload"],["name","By name"]].forEach(([k, label]) => {
        sbox.appendChild(el("button", {
          class: "chipbtn plain", "aria-pressed": String(S.trackSort === k), "data-k": k,
          text: label,
          onclick: () => { S.trackSort = k; syncPressed(sbox, k); renderTracker(); }
        }));
      });
    }

    const rows = [...new Set(TASKS.map((t) => t.who))].filter((k) => PEOPLE[k]).map(statsFor);

    const tot = rows.reduce((a, r) => ({
      done: a.done + r.done, open: a.open + r.open,
      overdue: a.overdue + r.overdue, daysLate: a.daysLate + r.daysLate
    }), { done: 0, open: 0, overdue: 0, daysLate: 0 });

    /* ----- the four headline numbers ----- */
    const line = $("team-line");
    line.replaceChildren();
    [
      ["Finished", tot.done, false],
      ["Still open", tot.open, false],
      ["Past its date", tot.overdue, tot.overdue > 0],
      ["Days late, all told", tot.daysLate, tot.daysLate > 0]
    ].forEach(([k, v, bad]) => {
      line.appendChild(el("div", { class: "kpi" }, [
        el("span", { class: "tl-k", text: k }),
        el("span", { class: "tl-n" + (bad ? " bad" : ""), text: String(v) })
      ]));
    });

    if (S.trackSort === "done")      rows.sort((a,b) => b.done - a.done || b.pct - a.pct);
    else if (S.trackSort === "name") rows.sort((a,b) => PEOPLE[a.key].name.localeCompare(PEOPLE[b.key].name));
    else if (S.trackSort === "load") rows.sort((a,b) => b.total - a.total || b.open - a.open);
    else if (S.trackSort === "far") rows.sort((a,b) => b.avg - a.avg || b.done - a.done);
    else rows.sort((a,b) => b.daysLate - a.daysLate || b.overdue - a.overdue || b.open - a.open);

    const box = $("tracker");
    box.replaceChildren();
    const pbox = $("points");
    pbox.replaceChildren();
    renderPoints(pbox);

    /* ----- chart 1: workload and progress ----- */
    const most = Math.max(1, ...rows.map((r) => r.total));
    const c1 = el("section", { class: "viz" }, [
      el("h3", { class: "viz-h", text: "Every job, and how far along it is" }),
      el("p", { class: "viz-sub", text: "One row per person. The bar is their whole workload, so a long bar means a lot on their plate." }),
      legend(STAGES.map((st) => [st.cls, st.label]))
    ]);

    const plot1 = el("div", { class: "viz-plot" });
    rows.forEach((r) => {
      const track = el("div", { class: "hbar", style: "width:" + Math.round((r.total / most) * 100) + "%" });
      STAGES.forEach((st) => {
        const n = r[st.k];
        if (!n) return;
        const seg = el("button", {
          class: "seg " + st.cls, type: "button",
          style: "flex:" + n + " 0 0",
          "aria-label": PEOPLE[r.key].name + ": " + n + " " + st.label.toLowerCase()
        });
        tip(seg, [PEOPLE[r.key].name, n + " " + st.label.toLowerCase() + " of " + r.total,
                  r.avg + "% of the way through overall"]);
        track.appendChild(seg);
      });

      plot1.appendChild(el("div", { class: "hrow" }, [
        el("span", { class: "hname" }, [avatar(r.key), el("span", { text: PEOPLE[r.key].name })]),
        el("div", { class: "htrack" }, [track]),
        el("span", { class: "hval", text: r.avg + "%", title: r.done + " of " + r.total + " finished" })
      ]));
    });
    c1.appendChild(plot1);
    box.appendChild(c1);

    /* ----- chart 2: who is behind. only those who are. ----- */
    const behind = rows.filter((r) => r.daysLate > 0).sort((a,b) => b.daysLate - a.daysLate);
    const c2 = el("section", { class: "viz" }, [
      el("h3", { class: "viz-h", text: "Days past the date" }),
      el("p", { class: "viz-sub", text: "Every day, added up, that an unfinished job has sat past its due date." })
    ]);
    if (!behind.length) {
      c2.appendChild(el("div", { class: "viz-none", text: "Nobody is behind. Every job with a date is still inside it." }));
    } else if (behind.length === 1) {
      /* one value is a number, not a chart - a lone bar at full width
         reads as "enormous" when it might be a single day */
      const r = behind[0];
      c2.appendChild(el("div", { class: "viz-one" }, [
        avatar(r.key, true),
        el("span", { class: "one-n", text: String(r.daysLate) }),
        el("span", { class: "one-k", text: "day" + (r.daysLate === 1 ? "" : "s") + " late \u00b7 "
          + PEOPLE[r.key].name + " \u00b7 " + r.overdue + " job" + (r.overdue === 1 ? "" : "s") }),
        el("span", { class: "one-sub", text: "Nobody else has anything past its date." })
      ]));
    } else {
      const worst = Math.max(...behind.map((r) => r.daysLate));
      const plot2 = el("div", { class: "viz-plot" });
      behind.forEach((r) => {
        const bar = el("button", {
          class: "lbar", type: "button",
          style: "width:" + Math.round((r.daysLate / worst) * 100) + "%",
          "aria-label": PEOPLE[r.key].name + ": " + r.daysLate + " days late across " + r.overdue + " jobs"
        });
        tip(bar, [PEOPLE[r.key].name,
                  r.daysLate + " day" + (r.daysLate === 1 ? "" : "s") + " late across " + r.overdue + " job" + (r.overdue === 1 ? "" : "s"),
                  "worst one is " + r.worst + " day" + (r.worst === 1 ? "" : "s") + " over"]);
        plot2.appendChild(el("div", { class: "hrow" }, [
          el("span", { class: "hname" }, [avatar(r.key), el("span", { text: PEOPLE[r.key].name })]),
          el("div", { class: "htrack" }, [bar]),
          el("span", { class: "hval bad", text: String(r.daysLate) })
        ]));
      });
      c2.appendChild(plot2);
    }
    box.appendChild(c2);

    /* ----- chart 3: what is coming ----- */
    const openTasks = TASKS.filter((t) => t.status !== "done");
    const buckets = [
      { label: "Overdue", sub: "already past its date", n: 0, cls: "b-late" },
      { label: "This week", sub: "due in the next 7 days", n: 0, cls: "b-now" },
      { label: "Week 2", sub: "due in 8 to 14 days", n: 0, cls: "b-now" },
      { label: "Week 3+", sub: "due in 15 days or more", n: 0, cls: "b-far" },
      { label: "No date", sub: "nobody has set a date", n: 0, cls: "b-none" }
    ];
    openTasks.forEach((t) => {
      if (!t.due) { buckets[4].n++; return; }
      const d = days(TODAY, t.due);
      if (d === null) { buckets[4].n++; return; }
      if (d < 0) buckets[0].n++;
      else if (d <= 7) buckets[1].n++;
      else if (d <= 14) buckets[2].n++;
      else buckets[3].n++;
    });
    const tallest = Math.max(1, ...buckets.map((b) => b.n));

    const cols = el("div", { class: "viz-cols" });
    buckets.forEach((b) => {
      const col = el("button", { class: "colwrap", type: "button",
        "aria-label": b.label + ": " + b.n + " jobs, " + b.sub });
      tip(col, [b.label, b.n + " job" + (b.n === 1 ? "" : "s"), b.sub]);
      col.append(
        el("span", { class: "coltrack" }, [
          el("span", { class: "colstack", style: "height:" + (b.n ? Math.max(4, Math.round((b.n / tallest) * 100)) : 0) + "%" }, [
            el("span", { class: "colval" + (b.n ? "" : " zero"), text: String(b.n) }),
            b.n ? el("i", { class: "col " + b.cls }) : null
          ])
        ]),
        el("span", { class: "collab", text: b.label })
      );
      cols.appendChild(col);
    });

    box.appendChild(el("section", { class: "viz" }, [
      el("h3", { class: "viz-h", text: "What is coming up" }),
      el("p", { class: "viz-sub", text: "Unfinished jobs only. The last column is the one to watch: things nobody has put a date on." }),
      cols
    ]));

    /* ----- the same numbers plainly, for anyone who would rather read them ----- */
    const tbl = el("table", { class: "viz-table" });
    tbl.appendChild(el("thead", {}, [el("tr", {}, ["Person","Jobs","Finished","In progress","Not started","How far","Overdue","Days late"]
      .map((h) => el("th", { text: h, scope: "col" })))]));
    const tb = el("tbody");
    rows.forEach((r) => {
      tb.appendChild(el("tr", {}, [
        el("th", { scope: "row", text: PEOPLE[r.key].name })
      ].concat([r.total, r.done, r.doing, r.rest, r.avg + "%", r.overdue, r.daysLate].map((v) => el("td", { text: String(v) })))));
    });
    tbl.appendChild(tb);
    box.appendChild(el("details", { class: "viz-details" }, [
      el("summary", { text: "See it as a table" }), tbl
    ]));

    if (!rows.length) box.replaceChildren(el("div", { class: "empty-state", text: "No jobs to count yet." }));
  }

  /* ------------------------------------------------------------------ *
   * photos
   *
   * Firebase Storage needs a paid plan on this project, so pictures are
   * shrunk in the browser and kept inline in the database instead. That
   * keeps them behind the login, which matters: these are photographs of
   * students and the rest of this site is public.
   * ------------------------------------------------------------------ */
  const PHOTO_MAX = 1280;      // longest edge, in pixels
  const PHOTO_BUDGET = 700000; // bytes of encoded text, under the 1MB field limit

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, PHOTO_MAX / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        /* step the quality down until it fits, rather than refusing a big photo */
        let q = 0.78, out = c.toDataURL("image/jpeg", q);
        while (out.length > PHOTO_BUDGET && q > 0.35) {
          q -= 0.12;
          out = c.toDataURL("image/jpeg", q);
        }
        if (out.length > PHOTO_BUDGET) return reject(new Error("still too big after shrinking"));
        resolve({ data: out, w, h });
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not an image we can read")); };
      img.src = url;
    });
  }

  function renderPhotoAdd() {
    const box = $("photo-add");
    if (!box) return;
    const on = Boolean(SESSION && window.ChamLive);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    if (box.childElementCount) return;

    const file = el("input", { class: "ad-in", type: "file", accept: "image/*", multiple: true, "aria-label": "Pick photos" });
    const cap = el("input", { class: "ad-in wide", type: "text", placeholder: "What is it? (optional)", "aria-label": "Caption" });
    const msg = el("span", { class: "ad-msg" });

    const go = el("button", { class: "au-go", type: "button", text: "Add them",
      onclick: async () => {
        const files = [...(file.files || [])];
        if (!files.length) { msg.textContent = "Pick a photo first."; msg.classList.add("bad"); return; }
        msg.classList.remove("bad");
        go.disabled = true;
        let done = 0, failed = 0;
        const capText = cap.value.trim();
        for (const f of files) {
          go.textContent = "Adding " + (done + failed + 1) + " of " + files.length + "\u2026";
          try {
            const shrunk = await shrink(f);
            await window.ChamLive.addPhoto({
              date: isoDay(new Date()), who: SESSION.personKey,
              caption: cap.value.trim(), data: shrunk.data, w: shrunk.w, h: shrunk.h
            });
            done++;
          } catch (err) {
            failed++;
            console.error("photo failed", f.name, err);
          }
        }
        file.value = ""; cap.value = "";
        go.disabled = false; go.textContent = "Add them";
        msg.textContent = done + " added" + (failed ? ", " + failed + " would not go" : "") + ".";
        if (done) logActivity({ who: SESSION.personKey, ref: "photos-" + Date.now(), event: "photos",
          text: "Added " + done + " photo" + (done === 1 ? "" : "s") + (capText ? ": " + capText : "") });
        if (failed) msg.classList.add("bad");
      }
    });

    box.append(
      el("h3", { class: "grp", text: "Add photos" }),
      el("div", { class: "adrow" }, [file, cap, go]),
      el("div", { class: "adrow" }, [msg])
    );
  }

  function openLightbox(ph) {
    const lb = $("lightbox");
    $("lb-img").src = ph.data;
    $("lb-cap").textContent = (PEOPLE[ph.who] ? PEOPLE[ph.who].name : ph.who)
      + (ph.date ? " \u00b7 " + pretty(ph.date) : "") + (ph.caption ? " \u00b7 " + ph.caption : "");
    const dl = $("lb-dl");
    dl.href = ph.data;
    dl.download = "cham-" + (ph.date || "photo") + ".jpg";
    lb.hidden = false;
    $("lb-close").focus();
  }
  (function lightboxWiring() {
    const lb = $("lightbox");
    if (!lb) return;
    const close = () => { lb.hidden = true; $("lb-img").src = ""; };
    $("lb-close").addEventListener("click", close);
    lb.addEventListener("click", (e) => { if (e.target === lb) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lb.hidden) close(); });
  })();

  function renderPhotos() {
    renderPhotoAdd();

    const grid = $("photo-grid");
    grid.replaceChildren();

    if (!SESSION) {
      grid.appendChild(el("div", { class: "empty-state", text: "Sign in to see the photos. They are kept off the public page on purpose." }));
      $("photo-filters").replaceChildren();
      return;
    }
    if (!PHOTOS || !PHOTOS.length) {
      grid.appendChild(el("div", { class: "empty-state", text: PHOTOS ? "No photos yet. Add the first one." : "Loading the photos\u2026" }));
      return;
    }

    const fbox = $("photo-filters");
    if (!fbox.childElementCount) {
      ["all"].concat([...new Set(PHOTOS.map((p) => p.who))]).forEach((k) => {
        fbox.appendChild(el("button", {
          class: "chipbtn" + (k === "all" ? " plain" : ""),
          "aria-pressed": String(S.photoPerson === k), "data-k": k,
          onclick: () => { S.photoPerson = k; syncPressed(fbox, k); renderPhotos(); }
        }, k === "all" ? [document.createTextNode("Everyone")]
                       : [avatar(k), el("span", { text: PEOPLE[k] ? PEOPLE[k].name : k })]));
      });
    }

    const rows = PHOTOS
      .filter((p) => S.photoPerson === "all" || p.who === S.photoPerson)
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    if (!rows.length) {
      grid.appendChild(el("div", { class: "empty-state", text: "Nothing from them yet." }));
      return;
    }

    const wall = el("div", { class: "pgrid" });
    rows.forEach((ph) => {
      const tile = el("button", { class: "ptile", type: "button",
        "aria-label": "Open photo from " + (PEOPLE[ph.who] ? PEOPLE[ph.who].name : ph.who),
        onclick: () => openLightbox(ph) },
        [el("img", { src: ph.data, alt: ph.caption || "", loading: "lazy" })]);

      const foot = el("div", { class: "pfoot" }, [
        avatar(ph.who),
        el("span", { class: "pcap", text: ph.caption || (ph.date ? pretty(ph.date) : "") })
      ]);

      if (SESSION.admin || SESSION.personKey === ph.who) {
        foot.appendChild(el("button", {
          class: "act ghost danger", type: "button", text: "remove",
          onclick: async (e) => {
            if (!tapTwice(e.currentTarget, "tap again to remove")) return;
            try { await window.ChamLive.deletePhoto(ph.id); }
            catch (err) { window.alert("Could not remove it. " + (err.code || err.message)); }
          }
        }));
      }
      wall.appendChild(el("figure", { class: "pcard" }, [tile, foot]));
    });
    grid.appendChild(wall);
  }

  /* ------------------------------------------------------------------ *
   * merch
   *
   * The hoodie and T-shirt designs. Pictures of the drafts live in /merch
   * like photos do (members only - some are phone shots of a screen, so
   * they stay out of the public code); the concept ideas are drawn by
   * merch.js and only named in /merch. Anyone can add a design; an admin,
   * or whoever added it, can remove it.
   * ------------------------------------------------------------------ */
  const MERCH_GROUPS = [
    ["final", "Colourways", "The “Changing Lives Through Compassion” tee: clothesline and Chạm logo on the front, torn-paper lettering on the back."],
    ["canva", "Canva drafts", "The handprint set: school logo, a clothesline of little outfits and a flower or sun on the front; “CHAM” over colourful handprints on the back."],
    ["sketch", "Sketches", "Procreate sketches: big stars labelled “CHAM” and “DREAMS”, hand-lettered motto, a clothesline at the collar."],
    ["idea", "Concept ideas", "Four concepts that each borrow a real print style, in one or two ink colours. Tap a colour dot to try another shirt colour."]
  ];
  const merchIdea = (m) => (window.ChamMerch ? window.ChamMerch.IDEAS.find((i) => i.id === m.idea) : null);
  const merchShirt = {};                 // idea id -> the shirt colour picked
  let MERCH_SHOWN = [];                  // what the viewer steps through

  const canManageMerch = (m) => canRemoveMerch(m);
  function canRemoveMerch(m) {
    return Boolean(SESSION && window.ChamLive && (SESSION.admin || (m.createdBy && m.createdBy === SESSION.email)));
  }

  function renderMerchAdd() {
    const box = $("merch-add");
    const on = Boolean(SESSION && window.ChamLive);
    box.hidden = !on;
    if (!on || box.childElementCount) return;
    const file = el("input", { class: "ad-in", type: "file", accept: "image/*", "aria-label": "Picture of the design" });
    const title = el("input", { class: "ad-in wide", type: "text", maxlength: "120", placeholder: "What it is, e.g. Hoodie v2", "aria-label": "Title" });
    const caption = el("input", { class: "ad-in wide", type: "text", maxlength: "300", placeholder: "A line about it (optional)", "aria-label": "About it" });
    const group = el("select", { class: "ad-in", "aria-label": "Kind of design" },
      MERCH_GROUPS.filter(([k]) => k !== "idea").map(([k, label]) => el("option", { value: k, text: label })));
    group.value = "canva";
    const msg = el("span", { class: "ad-msg" });
    const go = el("button", { class: "au-go", type: "button", text: "Add design", onclick: async () => {
      msg.classList.remove("bad");
      const f = file.files && file.files[0];
      if (!f) { msg.textContent = "Pick a picture first."; msg.classList.add("bad"); return; }
      if (!title.value.trim()) { msg.textContent = "Give it a name."; msg.classList.add("bad"); return; }
      go.disabled = true; go.textContent = "Adding…";
      try {
        const img = await shrink(f);
        await window.ChamLive.addMerch({ group: group.value, title: title.value.trim(), caption: caption.value.trim(),
          data: img.data, w: img.w, h: img.h, who: SESSION.personKey });
        file.value = ""; title.value = ""; caption.value = "";
        msg.textContent = "Added.";
      } catch (err) { msg.textContent = "Didn’t add it. " + (err.code || err.message); msg.classList.add("bad"); }
      go.disabled = false; go.textContent = "Add design";
    } });
    box.replaceChildren(el("details", { class: "merch-add" }, [
      el("summary", { text: "Add a design" }),
      el("div", { class: "adrow" }, [file, group]),
      el("div", { class: "adrow" }, [title]),
      el("div", { class: "adrow" }, [caption]),
      el("div", { class: "adrow" }, [go, msg])
    ]));
  }

  function renderMerch() {
    const grid = $("merch-grid");
    grid.replaceChildren();
    if (!SESSION) { $("merch-add").hidden = true; return; }
    if (window.ChamMerch) window.ChamMerch.loadFonts();
    renderMerchAdd();

    const rows = (MERCH || []).filter((m) => m.kind !== "idea" || merchIdea(m))
      .sort((a, b) => (a.order || 0) - (b.order || 0) || a.title.localeCompare(b.title));

    const fbox = $("merch-filters");
    fbox.replaceChildren(...[["all", "All"]].concat(MERCH_GROUPS.map(([k, label]) => [k, label]))
      .filter(([k]) => k === "all" || rows.some((m) => m.group === k))
      .map(([k, label]) => el("button", { class: "chipbtn plain", type: "button", "aria-pressed": String(S.merchGroup === k), "data-k": k,
        onclick: () => { S.merchGroup = k; renderMerch(); } }, [document.createTextNode(label),
          el("span", { class: "c", text: String(k === "all" ? rows.length : rows.filter((m) => m.group === k).length) })])));

    if (!rows.length) {
      grid.appendChild(el("div", { class: "empty-state", text: MERCH ? "No designs yet. Add the first one above." : "Loading the designs…" }));
      if (window.ChamMerch3D && (S.merchGroup === "all" || S.merchGroup === "canva")) grid.prepend(window.ChamMerch3D.section());
      MERCH_SHOWN = [];
      return;
    }
    MERCH_SHOWN = [];
    MERCH_GROUPS.forEach(([k, label, about]) => {
      if (k === MERCH_GROUPS[0][0] && window.ChamMerch3D && (S.merchGroup === "all" || S.merchGroup === "canva")) grid.appendChild(window.ChamMerch3D.section());   // the handprint set in 3D, above the pictures (merch3d.js)
      if (S.merchGroup !== "all" && S.merchGroup !== k) return;
      const items = rows.filter((m) => m.group === k);
      if (!items.length) return;
      grid.appendChild(el("h3", { class: "grp" }, [el("span", { text: label })]));
      grid.appendChild(el("p", { class: "merch-about", text: about }));
      const wall = el("div", { class: "mgrid" + (k === "idea" ? " ideas" : "") + (k === "final" ? " wide" : "") });
      items.forEach((m, i) => { MERCH_SHOWN.push(m); wall.appendChild(merchCard(m, items, i)); });
      grid.appendChild(wall);
    });
  }

  /* Move a design one place earlier (-1) or later (+1) in its section. Its
     order becomes a number between its new neighbours, so only this one
     design changes - nobody else's is touched. */
  function merchStep(m, items, i, d) {
    const j = i + d;
    if (j < 0 || j >= items.length) return null;
    const far = items[j + d];
    const near = items[j].order || 0;
    return far ? (near + (far.order || 0)) / 2 : near + d;
  }
  async function merchMove(m, patch, btn) {
    if (btn) btn.disabled = true;
    try { await window.ChamLive.moveMerch(m.id, patch); }
    catch (err) { if (btn) btn.disabled = false; toast("Didn’t move it. " + (err.code || err.message)); }
  }
  function merchRemoveButton(m, after) {
    return el("button", { class: "act ghost danger m-rm", type: "button", text: "Remove",
      title: "Take this design off the Merch tab",
      onclick: async (e) => {
        const b = e.currentTarget;
        if (!tapTwice(b, "Tap again to remove")) return;
        b.disabled = true;
        try { await window.ChamLive.deleteMerch(m.id); toast("Design removed"); if (after) after(); }
        catch (err) { b.disabled = false; toast("Didn’t remove. " + (err.code || err.message)); }
      } });
  }
  function merchTools(m, items, i) {
    if (!canManageMerch(m)) return null;
    const earlier = merchStep(m, items, i, -1), later = merchStep(m, items, i, 1);
    const tools = el("div", { class: "mtools" }, [
      el("button", { class: "act ghost m-mv", type: "button", text: "←", title: "Move earlier", "aria-label": "Move " + m.title + " earlier",
        disabled: earlier === null, onclick: (e) => merchMove(m, { order: earlier }, e.currentTarget) }),
      el("button", { class: "act ghost m-mv", type: "button", text: "→", title: "Move later", "aria-label": "Move " + m.title + " later",
        disabled: later === null, onclick: (e) => merchMove(m, { order: later }, e.currentTarget) })
    ]);
    if (m.kind !== "idea") {
      const to = el("select", { class: "ad-in m-to", "aria-label": "Move " + m.title + " to another section" },
        [el("option", { value: "", text: "Move to…" })].concat(MERCH_GROUPS.filter(([k]) => k !== "idea" && k !== m.group)
          .map(([k, label]) => el("option", { value: k, text: label }))));
      to.addEventListener("change", () => {
        if (!to.value) return;
        const last = Math.max(0, ...(MERCH || []).filter((x) => x.group === to.value).map((x) => x.order || 0));
        const name = (MERCH_GROUPS.find(([k]) => k === to.value) || [])[1];
        to.disabled = true;
        merchMove(m, { group: to.value, order: last + 1 }).then(() => toast("Moved to " + name));
      });
      tools.appendChild(to);
    }
    tools.appendChild(merchRemoveButton(m));
    return tools;
  }

  function merchCard(m, items, i) {
    const idea = m.kind === "idea" ? merchIdea(m) : null;
    const tile = el("button", { class: "mtile", type: "button", "aria-label": "See " + m.title + " bigger", onclick: () => openMerch(m) });
    if (idea) tile.innerHTML = window.ChamMerch.mockupSVG(idea, merchShirt[idea.id] || idea.shirts[0]);   // drawn by our own code, no user text
    else tile.appendChild(el("img", { src: m.data, alt: m.title, loading: "lazy" }));

    const foot = el("div", { class: "mfoot" }, [
      el("div", { class: "mhead" }, [
        el("b", { text: idea ? idea.title : m.title }),
        idea ? el("span", { class: "mkind", text: idea.garment === "tee" ? "T-shirt" : "Hoodie" }) : null
      ]),
      (idea ? idea.desc : m.caption) ? el("p", { class: "mcap", text: idea ? idea.desc : m.caption }) : null
    ]);
    if (idea) {
      const S2 = window.ChamMerch.SHIRTS;
      const cur = merchShirt[idea.id] || idea.shirts[0];
      foot.appendChild(el("div", { class: "swatches", role: "group", "aria-label": "Shirt colour" }, idea.shirts.map((s) =>
        el("button", { class: "sw", type: "button", title: S2[s][0], "aria-label": S2[s][0], "aria-pressed": String(s === cur),
          style: "background:" + S2[s][1],
          onclick: (e) => {
            merchShirt[idea.id] = s;
            tile.querySelector("svg").setAttribute("style", window.ChamMerch.shirtVars(idea, s));
            e.currentTarget.parentNode.querySelectorAll(".sw").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
          } }))));
    }
    foot.append(merchTools(m, items || [m], i || 0));     // append skips the nothing a non-manager gets
    return el("figure", { class: "pcard mcard" + (idea ? " idea" : ""), "data-sk": "merch:" + m.id }, [tile, foot]);
  }

  /* the viewer: one design big, with previous / next through what's shown */
  let MLB_AT = 0;
  function openMerch(m) {
    MLB_AT = Math.max(0, MERCH_SHOWN.findIndex((x) => x.id === m.id));
    showMerch();
    $("merch-lb").hidden = false;
    $("mlb-close").focus();
  }
  function showMerch() {
    const m = MERCH_SHOWN[MLB_AT];
    if (!m) return;
    const stage = $("mlb-stage");
    const idea = m.kind === "idea" ? merchIdea(m) : null;
    if (idea) stage.innerHTML = window.ChamMerch.mockupSVG(idea, merchShirt[idea.id] || idea.shirts[0]);
    else stage.replaceChildren(el("img", { src: m.data, alt: m.title }));
    $("mlb-cap").textContent = (idea ? idea.title : m.title) + "  ·  " + (MLB_AT + 1) + " of " + MERCH_SHOWN.length;
    const rm = $("mlb-rm");
    rm.replaceChildren(canManageMerch(m) ? merchRemoveButton(m, () => { $("merch-lb").hidden = true; $("mlb-stage").replaceChildren(); }) : "");
  }
  (function merchViewerWiring() {
    const lb = $("merch-lb");
    if (!lb) return;
    const close = () => { lb.hidden = true; $("mlb-stage").replaceChildren(); };
    const step = (d) => { if (!MERCH_SHOWN.length) return; MLB_AT = (MLB_AT + d + MERCH_SHOWN.length) % MERCH_SHOWN.length; showMerch(); };
    $("mlb-close").addEventListener("click", close);
    $("mlb-prev").addEventListener("click", () => step(-1));
    $("mlb-next").addEventListener("click", () => step(1));
    lb.addEventListener("click", (e) => { if (e.target === lb) close(); });
    document.addEventListener("keydown", (e) => {
      if (lb.hidden) return;
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    });
  })();

  /* ------------------------------------------------------------------ *
   * money
   *
   * One log for money out and money in. Anybody can add a line; Thuan
   * (finance) and the admins mark lines as copied into the sheet, or as
   * paid back to whoever spent their own money.
   *
   * Thuan's sheet is the real record. This is where the numbers are caught
   * the day they happen, so they reach it at all.
   * ------------------------------------------------------------------ */
  const OUT_CATS = ["Events", "Merch", "Media", "Operations", "Teaching", "Other"];
  const IN_CATS  = ["Sales", "Donation", "Sponsor", "Other"];
  const METHODS  = [["cash","Cash"],["transfer","Bank transfer"],["momo","MoMo"],["card","Card"]];

  /** "250k" -> 250000, "1.2tr" / "1,2m" -> 1200000, "45.000" -> 45000 */
  function parseVnd(raw) {
    let t = String(raw || "").trim().toLowerCase().replace(/\s|₫|vnd|đ/g, "");
    if (!t) return NaN;
    let mult = 1;
    if (/(tr|m|mil|triệu|trieu)$/.test(t)) { mult = 1000000; t = t.replace(/(tr|m|mil|triệu|trieu)$/, ""); }
    else if (/(k|nghìn|nghin|ngàn|ngan)$/.test(t)) { mult = 1000; t = t.replace(/(k|nghìn|nghin|ngàn|ngan)$/, ""); }
    if (mult > 1) {
      t = t.replace(",", ".");                 // "1,2tr" means 1.2 million
      const n = parseFloat(t);
      return isFinite(n) ? Math.round(n * mult) : NaN;
    }
    /* plain amounts: dots and commas are thousand separators in Vietnam */
    t = t.replace(/[.,]/g, "");
    const n = parseInt(t, 10);
    return isFinite(n) ? n : NaN;
  }
  const fmtVnd = (n) => (Math.round(n) || 0).toLocaleString("en-US") + " \u20ab";

  function canManageMoney() { return Boolean(SESSION && (SESSION.admin || SESSION.finance)); }

  function monthKey(iso) { return (iso || "").slice(0, 7); }
  function monthName(key) {
    const d = fromIso(key + "-01");
    return d ? MONTH_FULL[d.getMonth()] + " " + d.getFullYear() : "No date";
  }
  const whoName = (k) => k === "cham" ? "Ch\u1ea1m's money" : (PEOPLE[k] ? PEOPLE[k].name : k);

  function renderMoneyAdd() {
    const box = $("money-add");
    if (!box) return;
    const on = Boolean(SESSION && window.ChamLive);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    if (box.childElementCount) return;

    let kind = "out";
    const today = isoDay(new Date());

    /* --- out / in, as one segmented control --- */
    const segOut = el("button", { class: "seg-b", type: "button", "aria-pressed": "true", text: "Money out" });
    const segIn  = el("button", { class: "seg-b", type: "button", "aria-pressed": "false", text: "Money in" });
    const seg = el("div", { class: "seg-ctl", role: "group", "aria-label": "Money out or money in" }, [segOut, segIn]);

    /* --- the three things almost every entry needs --- */
    const amount = el("input", { class: "mf-in mf-amount", type: "text", inputmode: "decimal",
      placeholder: "250k", "aria-label": "Amount in dong", autocomplete: "off" });
    const amountSeen = el("div", { class: "mf-seen", "aria-live": "polite" });
    const desc = el("input", { class: "mf-in", type: "text", placeholder: "e.g. Keychain rings", "aria-label": "What it was for" });
    const descLabel = el("span", { class: "mf-k", text: "What was it for?" });
    const cat = el("select", { class: "mf-in", "aria-label": "Category" });
    const fillCats = () => {
      const keep = cat.value;
      cat.replaceChildren();
      (kind === "out" ? OUT_CATS : IN_CATS).forEach((c) => cat.appendChild(el("option", { value: c, text: c })));
      if ([...cat.options].some((o) => o.value === keep)) cat.value = keep;
    };
    fillCats();

    /* --- who, with the pay-me-back tick right beside it --- */
    const payer = el("select", { class: "mf-in mf-short", "aria-label": "Who paid" });
    payer.appendChild(el("option", { value: "cham", text: "Ch\u1ea1m's money" }));
    Object.keys(PEOPLE)
      .filter((k) => k !== "team" && !/^Left /.test(PEOPLE[k].role || ""))
      .forEach((k) => payer.appendChild(el("option", { value: k, text: PEOPLE[k].name })));
    payer.value = SESSION.personKey || "cham";
    const payerLabel = el("span", { class: "mf-k", text: "Paid by" });
    const owedBox = el("input", { type: "checkbox", id: "mf-owed" });
    const owedLabel = el("label", { class: "mf-check", for: "mf-owed" }, [owedBox, el("span", { text: "out of my own pocket \u2014 pay me back" })]);
    const syncOwed = () => {
      const selfPaid = kind === "out" && payer.value !== "cham";
      owedLabel.hidden = !selfPaid;
      if (!selfPaid) owedBox.checked = false;
    };
    payer.addEventListener("change", syncOwed);

    /* --- the rest, folded away --- */
    const date = dateField({ value: today, label: "Date", mode: "past" });
    const lineList = el("datalist", { id: "budget-lines" });
    const line = el("input", { class: "mf-in", type: "text", list: "budget-lines", placeholder: "e.g. Halloween sale", "aria-label": "Which event" });
    const method = el("select", { class: "mf-in", "aria-label": "How it was paid" });
    METHODS.forEach(([v, t]) => method.appendChild(el("option", { value: v, text: t })));
    const notes = el("input", { class: "mf-in", type: "text", placeholder: "Anything Thuan should know", "aria-label": "Notes" });
    const receipt = el("input", { class: "mf-in mf-file", type: "file", accept: "image/*", "aria-label": "Receipt photo" });
    const field = (label, input) => el("label", { class: "mf-field" }, [el("span", { class: "mf-k", text: label }), input]);
    const more = el("details", { class: "mf-more" }, [
      el("summary", { text: "More: date, how it was paid, receipt, notes" }),
      el("div", { class: "mf-grid2" }, [
        field("Date", date), field("Which event", line),
        field("Paid with", method), field("Receipt photo", receipt),
      ]),
      el("div", { class: "mf-row" }, [field("Notes", notes)]),
      lineList
    ]);

    const msg = el("span", { class: "mf-msg", "aria-live": "polite" });
    const go = el("button", { class: "au-go mf-go", type: "button", text: "Log it" });

    amount.addEventListener("input", () => {
      const n = parseVnd(amount.value);
      const has = amount.value.trim() !== "";
      const ok = isFinite(n) && n > 0;
      amountSeen.textContent = has ? (ok ? fmtVnd(n) : "can\u2019t read that") : "";
      amountSeen.classList.toggle("bad", has && !ok);
    });

    const setKind = (k) => {
      kind = k;
      segOut.setAttribute("aria-pressed", String(k === "out"));
      segIn.setAttribute("aria-pressed", String(k === "in"));
      box.classList.toggle("is-in", k === "in");
      payerLabel.textContent = k === "out" ? "Paid by" : "Received by";
      descLabel.textContent = k === "out" ? "What was it for?" : "Where did it come from?";
      desc.placeholder = k === "out" ? "e.g. Keychain rings" : "e.g. Bake sale cash";
      fillCats();
      syncOwed();
    };
    segOut.addEventListener("click", () => setKind("out"));
    segIn.addEventListener("click", () => setKind("in"));
    setKind("out");

    go.addEventListener("click", async () => {
      msg.classList.remove("bad", "good");
      const n = parseVnd(amount.value);
      if (!(isFinite(n) && n > 0)) { msg.textContent = "Put in an amount \u2014 250k, 1.2tr, or 45.000 all work."; msg.classList.add("bad"); amount.focus(); return; }
      if (!desc.value.trim()) { msg.textContent = "Say what it was for."; msg.classList.add("bad"); desc.focus(); return; }
      go.disabled = true; go.textContent = "Saving\u2026";
      try {
        let rc = "";
        if (receipt.files && receipt.files[0]) rc = (await shrink(receipt.files[0])).data;
        const loggedDesc = desc.value.trim();
        await window.ChamLive.addMoney({
          kind, date: date.value || today, amount: n,
          description: loggedDesc, category: cat.value,
          budgetLine: line.value.trim(), paidBy: payer.value, method: method.value,
          notes: notes.value.trim(), owed: owedBox.checked, receipt: rc
        });
        logActivity({ who: SESSION.personKey, ref: "money-" + Date.now(), event: "money",
          amount: n, kind,
          text: (kind === "out" ? "Spent " : "Brought in ") + "**" + fmtVnd(n) + "** \u2014 " + loggedDesc });
        amount.value = ""; desc.value = ""; notes.value = ""; line.value = ""; receipt.value = "";
        owedBox.checked = false; amountSeen.textContent = ""; more.open = false; date.value = today;
        box._pickLine && box._pickLine("");
        msg.textContent = "";
        closeMoneySheet();
        toast("Logged " + fmtVnd(n) + (kind === "out" ? " out" : " in") + " \u2014 Thuan will see it.");
      } catch (err) {
        msg.textContent = "Did not save. " + (err.code || err.message);
        msg.classList.add("bad");
      }
      go.disabled = false; go.textContent = "Log it";
    });
    [amount, desc].forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter") go.click(); }));

    /* the events people have logged to most recently, one tap each - most
       entries during a sale belong to that sale */
    const chips = el("div", { class: "mf-chips", hidden: true });
    const pickLine = (name) => {
      line.value = name;
      chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.name === name)));
    };
    box._pickLine = pickLine;
    box._refresh = () => {
      const recent = [];
      (LEDGER || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))
        .forEach((m) => { if (m.budgetLine && !recent.includes(m.budgetLine) && m.category !== "Teaching") recent.push(m.budgetLine); });
      chips.replaceChildren(el("span", { class: "mf-k", text: "For which fundraiser" }));
      recent.slice(0, 4).forEach((name) => chips.appendChild(el("button", {
        class: "chipbtn plain", type: "button", "data-name": name, "aria-pressed": String(line.value === name), text: name,
        onclick: () => pickLine(line.value === name ? "" : name)
      })));
      chips.hidden = recent.length === 0;
    };
    line.addEventListener("input", () => chips.querySelectorAll("button")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.name === line.value))));

    box.classList.add("mform", "mform2");
    box.append(
      el("div", { class: "mf-head" }, [el("h3", { class: "mf-title", text: "Log money" }), seg]),
      el("div", { class: "mf-hero" }, [
        el("label", { class: "mf-amtwrap" }, [
          el("span", { class: "mf-cur", "aria-hidden": "true", text: "\u20ab" }), amount
        ]),
        amountSeen
      ]),
      el("label", { class: "mf-field" }, [descLabel, desc]),
      el("div", { class: "mf-pair" }, [
        el("label", { class: "mf-field" }, [el("span", { class: "mf-k", text: "Category" }), cat]),
        el("label", { class: "mf-field" }, [payerLabel, payer])
      ]),
      owedLabel,
      chips,
      more,
      el("div", { class: "mf-foot" }, [msg, go])
    );
    syncOwed();
  }

  /** rows in exactly the order the finance sheet's columns run */
  function sheetRows(list) {
    return list.map((m) => m.kind === "out"
      ? [m.date || "", m.category, m.description, m.amount, m.budgetLine, m.notes,
         whoName(m.paidBy), (METHODS.find(([v]) => v === m.method) || [0, m.method])[1],
         m.owed ? "Yes" : "", m.createdBy || "", m.id]
      : [m.date || "", m.category, m.description, m.amount, m.budgetLine, m.notes,
         whoName(m.paidBy), (METHODS.find(([v]) => v === m.method) || [0, m.method])[1],
         m.createdBy || "", m.id]);
  }
  const tsvCell = (v) => String(v == null ? "" : v).replace(/[\t\r\n]+/g, " ");
  const csvCell = (v) => { const t = String(v == null ? "" : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };

  function renderMoneyTools(list) {
    const box = $("money-tools");
    box.replaceChildren();
    if (!canManageMoney()) return;

    const pending = list.filter((m) => m.status === "new");
    const tab = S.moneyKind === "out" ? "Expenses" : "Income";
    const msg = el("span", { class: "mt-msg", "aria-live": "polite" });

    const copy = el("button", { class: "au-go", type: "button",
      text: pending.length ? "Copy " + pending.length + " for the sheet" : "All in the sheet",
      disabled: !pending.length,
      onclick: async () => {
        const text = sheetRows(pending).map((r) => r.map(tsvCell).join("\t")).join("\n");
        try {
          await navigator.clipboard.writeText(text);
          msg.classList.remove("bad");
          msg.textContent = "Copied. In the sheet\u2019s " + tab + " tab, click the first empty cell in column A and paste.";
          done.hidden = false;
        } catch (err) {
          msg.textContent = "Your browser would not copy \u2014 use the CSV.";
          msg.classList.add("bad");
        }
      }
    });

    const done = el("button", { class: "act", type: "button", hidden: true, text: "Pasted \u2014 mark them done",
      onclick: async () => {
        done.disabled = true;
        try {
          await window.ChamLive.setMoneyStatus(pending.map((m) => m.id), "logged");
          msg.textContent = pending.length + " marked as in the sheet.";
        } catch (err) {
          msg.textContent = "Did not save. " + (err.code || err.message);
          msg.classList.add("bad");
          done.disabled = false;
        }
      }
    });

    const csv = el("button", { class: "act ghost", type: "button", text: "CSV",
      title: "Download everything as a spreadsheet file",
      onclick: () => {
        const head = ["Kind","Date","Category","Description","Amount","Budget line","Notes","Paid or received by","Method","Owed back","Status","Logged by","ID"];
        const rows = (LEDGER || []).slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).map((m) =>
          [m.kind === "out" ? "Out" : "In", m.date, m.category, m.description, m.amount, m.budgetLine, m.notes,
           whoName(m.paidBy), (METHODS.find(([v]) => v === m.method) || [0, m.method])[1],
           m.owed ? (m.repaid ? "Paid back" : "Yes") : "", m.status, m.createdBy || "", m.id]);
        const text = "\ufeff" + [head].concat(rows).map((r) => r.map(csvCell).join(",")).join("\r\n");
        const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })),
                            download: "cham-money-" + isoDay(new Date()) + ".csv" });
        document.body.appendChild(a); a.click(); a.remove();
      }
    });

    box.appendChild(el("div", { class: "mtools" }, [
      el("div", { class: "mt-text" }, [
        el("b", { text: "Finance sheet" }),
        el("span", { text: pending.length
          ? pending.length + " " + (S.moneyKind === "out" ? "expense" : "income") + " line" + (pending.length === 1 ? "" : "s") + " waiting"
          : "up to date" })
      ]),
      el("div", { class: "mt-btns" }, [copy, done, csv]),
      msg
    ]));
  }

  /* ------------------------------------------------------------------ *
   * what the fundraising adds up to
   *
   * The roadmap's first money rule: "track the money that remains after
   * costs, not only total sales." So every fundraiser is shown as money in,
   * its costs, and what was left - and the club's total is measured against
   * the milestones the roadmap sets, not against a number someone liked.
   *
   * How a line is counted:
   *   - Teaching spend is money USED for programs, never a fundraiser cost.
   *   - Any other spend on a budget line is that fundraiser's cost.
   *   - Other spend with no budget line is a general running cost.
   *   - Raised after costs = all money in, less fundraiser costs.
   * ------------------------------------------------------------------ */
  const PER_EVENT_TARGET = [1000000, 3000000];      // roadmap, Phase 2
  const MILESTONES = [
    { at: 10000000,  name: "Early funds",      note: "Phase 2 \u00b7 5\u201310M from school fundraisers you can repeat" },
    { at: 50000000,  name: "Sponsored events", note: "Phase 4 \u00b7 20\u201350M with sponsors behind bigger events" },
    { at: 100000000, name: "The 100M goal",    note: "Phase 5 \u00b7 the end goal in the plan" },
    { at: 200000000, name: "Stretch",          note: "Phase 6 \u00b7 100\u2013200M, once Ch\u1ea1m expands beyond HCMC" }
  ];
  const isProgram = (m) => m.kind === "out" && m.category === "Teaching";
  const shortVnd = (n) => {
    const a = Math.abs(n);
    const t = a >= 1e6 ? (a / 1e6).toFixed(a % 1e6 === 0 ? 0 : 1).replace(/\.0$/, "") + "M"
            : a >= 1e3 ? Math.round(a / 1e3) + "k" : String(a);
    return (n < 0 ? "\u2212" : "") + t;
  };

  function moneySummary(all) {
    const lines = new Map();
    let totalIn = 0, fundCosts = 0, programs = 0, running = 0, totalOut = 0;
    all.forEach((m) => {
      if (m.kind === "in") totalIn += m.amount; else totalOut += m.amount;
      if (isProgram(m)) { programs += m.amount; return; }
      if (!m.budgetLine) { if (m.kind === "out") running += m.amount; return; }
      const f = lines.get(m.budgetLine) || { name: m.budgetLine, inn: 0, out: 0, first: null };
      if (m.kind === "in") f.inn += m.amount; else { f.out += m.amount; fundCosts += m.amount; }
      if (m.date && (!f.first || m.date < f.first)) f.first = m.date;
      lines.set(m.budgetLine, f);
    });
    const funds = [...lines.values()].map((f) => ({ ...f, left: f.inn - f.out }))
      .sort((a, b) => (b.first || "").localeCompare(a.first || "") || a.name.localeCompare(b.name));
    return { funds, raised: totalIn - fundCosts, programs, running, available: totalIn - totalOut };
  }

  function renderMoneyGoal(all) {
    const box = $("money-goal");
    box.replaceChildren();
    if (!all.length) return;
    const sum = moneySummary(all);

    /* ---- the goal ---- */
    const next = MILESTONES.find((ms) => ms.at > sum.raised) || MILESTONES[MILESTONES.length - 1];
    const pct = Math.max(0, Math.min(100, Math.round((sum.raised / next.at) * 100)));
    const ladder = el("ol", { class: "ms-ladder", "aria-label": "Roadmap milestones" });
    MILESTONES.forEach((ms) => {
      const state = sum.raised >= ms.at ? "done" : ms === next ? "now" : "later";
      ladder.appendChild(el("li", { class: "ms " + state, title: ms.note }, [
        el("span", { class: "ms-at", text: shortVnd(ms.at) }),
        el("span", { class: "ms-name", text: ms.name })
      ]));
    });
    const meter = el("div", { class: "goal-meter", role: "meter", "aria-valuemin": "0",
      "aria-valuemax": String(next.at), "aria-valuenow": String(Math.max(0, sum.raised)),
      "aria-label": "Raised after costs, towards " + next.name }, [
      el("i", { style: "width:" + pct + "%" })
    ]);
    tip(meter, [fmtVnd(sum.raised) + " of " + fmtVnd(next.at), next.note]);

    const goal = el("section", { class: "viz goal" }, [
      el("div", { class: "goal-top" }, [
        el("div", {}, [
          el("span", { class: "tl-k", text: "Raised after costs, all time" }),
          el("span", { class: "goal-n", text: fmtVnd(sum.raised) })
        ]),
        el("div", { class: "goal-next" }, [
          el("b", { text: pct + "%" }),
          el("span", { text: " of the way to " + shortVnd(next.at) + " \u2014 " + next.name })
        ])
      ]),
      meter,
      el("p", { class: "goal-note", text: next.note }),
      ladder,
      el("div", { class: "goal-split" }, [
        el("span", {}, [el("span", { class: "tl-k", text: "Used for programs" }), el("b", { text: fmtVnd(sum.programs) })]),
        sum.running ? el("span", {}, [el("span", { class: "tl-k", text: "Running costs" }), el("b", { text: fmtVnd(sum.running) })]) : null,
        el("span", {}, [el("span", { class: "tl-k", text: "Available now" }), el("b", { text: fmtVnd(sum.available) })])
      ])
    ]);

    /* ---- each fundraiser ---- */
    const funds = sum.funds;
    let table = null;
    if (funds.length) {
      const biggest = Math.max(PER_EVENT_TARGET[1], ...funds.map((f) => Math.max(0, f.left)));
      table = el("section", { class: "viz" }, [
        el("h3", { class: "viz-h", text: "Each fundraiser, after costs" }),
        el("p", { class: "viz-sub", text: "What each one actually left once its costs were paid. The shaded band is the roadmap\u2019s 1\u20133M target for a school fundraiser." })
      ]);
      const rows = el("div", { class: "fund-rows" });
      funds.forEach((f) => {
        let verdict, tone;
        if (!f.inn) { verdict = "costs so far"; tone = ""; }
        else if (f.left < PER_EVENT_TARGET[0]) { verdict = "below target"; tone = "bad"; }
        else if (f.left <= PER_EVENT_TARGET[1]) { verdict = "on target"; tone = "ok"; }
        else { verdict = "above target"; tone = "ok"; }

        const band = el("span", { class: "fund-band", "aria-hidden": "true",
          style: "left:" + (PER_EVENT_TARGET[0] / biggest * 100) + "%;width:" + ((PER_EVENT_TARGET[1] - PER_EVENT_TARGET[0]) / biggest * 100) + "%" });
        const bar = el("button", { class: "fund-bar" + (f.left < 0 ? " neg" : ""), type: "button",
          style: "width:" + Math.max(1.5, Math.min(100, Math.abs(f.left) / biggest * 100)) + "%",
          "aria-label": f.name + ": " + fmtVnd(f.left) + " left after costs" });
        tip(bar, [f.name, fmtVnd(f.inn) + " in \u2212 " + fmtVnd(f.out) + " costs", "= " + fmtVnd(f.left) + " left"]);

        rows.appendChild(el("div", { class: "fund-row" }, [
          el("div", { class: "fund-head" }, [
            el("span", { class: "fund-name", text: f.name }),
            el("span", { class: "fund-verdict " + tone, text: verdict })
          ]),
          el("div", { class: "fund-track" }, [band, bar]),
          el("div", { class: "fund-nums" }, [
            el("span", {}, [el("span", { class: "tl-k", text: "In" }), el("b", { text: fmtVnd(f.inn) })]),
            el("span", {}, [el("span", { class: "tl-k", text: "Costs" }), el("b", { text: fmtVnd(f.out) })]),
            el("span", { class: "fund-left" }, [el("span", { class: "tl-k", text: "Left" }), el("b", { text: fmtVnd(f.left) })])
          ])
        ]));
      });
      table.appendChild(rows);
    }

    box.append(goal);
    if (table) box.append(table);
  }

  /* ------------------------------------------------------------------ *
   * logging money from anywhere
   *
   * The form used to sit halfway down the Money tab, under the charts. Now
   * it lives in a sheet that opens over whatever you are looking at: the
   * + Log money button on every tab, the button on the Money tab, the
   * app icon's shortcut, or a #log link pinned in the chat.
   * ------------------------------------------------------------------ */
  let pendingLog = false;
  let lastFocus = null;

  function openMoneySheet() {
    const dlg = $("money-sheet");
    if (!dlg) return;
    if (!SESSION || !window.ChamLive) { pendingLog = true; return; }
    pendingLog = false;
    renderMoneyAdd();
    const box = $("money-add");
    if (box._refresh) box._refresh();
    lastFocus = document.activeElement;
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
    renderFab();
    const amt = box.querySelector(".mf-amount");
    if (amt) setTimeout(() => amt.focus(), 60);
  }
  function closeMoneySheet() {
    const dlg = $("money-sheet");
    if (dlg && dlg.open) { if (dlg.close) dlg.close(); else dlg.removeAttribute("open"); }
  }
  (function sheetWiring() {
    const dlg = $("money-sheet");
    if (!dlg) return;
    $("money-sheet-x").addEventListener("click", closeMoneySheet);
    /* a tap on the dim backdrop closes it; a tap inside the form does not */
    dlg.addEventListener("click", (e) => { if (e.target === dlg) closeMoneySheet(); });
    dlg.addEventListener("close", () => {
      renderFab();
      if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
    });
    $("log-fab").addEventListener("click", openMoneySheet);
  })();

  /* On a phone the Log money button slides away while you scroll down (it
     would sit on top of whatever you're reading) and comes back the moment
     you scroll up or reach the end of the page. */
  (function fabOnScroll() {
    let last = window.scrollY;
    window.addEventListener("scroll", () => {
      // just a class switch - cheap enough to do on every scroll event
      const y = window.scrollY, atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (window.innerWidth > 620 || y < 120 || atEnd || y < last - 6) document.body.classList.remove("fab-away");
      else if (y > last + 6) document.body.classList.add("fab-away");
      if (Math.abs(y - last) > 6) last = y;
    }, { passive: true });
  })();

  function renderFab() {
    const fab = $("log-fab");
    if (!fab) return;
    /* not hidden while the sheet is open: the sheet's backdrop already covers
       it, and hiding it meant waiting on a "close" event some browsers are
       slow to fire - which left the button gone after logging */
    fab.hidden = !(SESSION && window.ChamLive);
    const inst = $("install");
    document.body.classList.toggle("has-install", Boolean(inst && !inst.hidden));
    document.body.classList.toggle("has-fab", !fab.hidden);
  }

  let toastTimer = null;
  function toast(text) {
    const t = $("toast");
    if (!t) return;
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  function renderMoneyCta() {
    const box = $("money-cta");
    if (!box) return;
    box.replaceChildren();
    if (!SESSION || !window.ChamLive) return;
    box.appendChild(el("div", { class: "mcta" }, [
      el("button", { class: "au-go mcta-go", type: "button", onclick: openMoneySheet }, [
        el("span", { "aria-hidden": "true", text: "+ " }), document.createTextNode("Log money")
      ]),
      el("span", { class: "mcta-sub", text: "Spent or took money for Ch\u1ea1m? Log it the same day. The + Log money button is on every tab too." })
    ]));
  }

  /* The clock: Ho Chi Minh City time, ticking every second, whatever
     time zone the phone happens to be in. Pauses while the tab is hidden. */
  (function mascotClock() {
    const t = $("mc-t"), sec = $("mc-s"), d = $("mc-d");
    if (!t) return;
    const TZ = "Asia/Ho_Chi_Minh";
    const hm = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
    const ss = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, second: "2-digit" });
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
    let timer = null, lastHm = "", lastDay = "";
    function tick() {
      const now = new Date();
      const h = hm.format(now), dd = day.format(now).replace(",", "").replace("Sept", "Sep");
      if (h !== lastHm) { t.textContent = lastHm = h; }         // only touch what changed
      if (dd !== lastDay) { d.textContent = lastDay = dd; }
      sec.textContent = ":" + ss.format(now).padStart(2, "0");
      timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);   // land on the second
    }
    document.addEventListener("visibilitychange", () => {
      clearTimeout(timer);
      if (!document.hidden) tick();
    });
    tick();
  })();

  /* ------------------------------------------------------------------ *
   * Pre-orders
   *
   * An admin sets up a sale (items and prices) and shares its order link.
   * Buyers order on order.html without an account. Here everyone sees how
   * many of each thing to make, who has paid and who has picked up, and
   * the takings go into the money log with one tap.
   * ------------------------------------------------------------------ */
  const orderLink = (id) => location.origin + location.pathname.replace(/[^/]*$/, "") + "order.html?sale=" + encodeURIComponent(id);
  const qtyOf = (n) => Math.max(0, Math.min(999, Math.floor(Number(n) || 0)));
  function orderTotal(o, sale) {
    return (sale.items || []).reduce((a, it) => a + qtyOf(o.items[it.id]) * (it.price || 0), 0);
  }

  /* ------------------------------------------------------------------ *
   * Impact, and the evidence behind it
   *
   * The roadmap's "what we should track across every phase": programs
   * completed, people reached (a count, never names), fundraisers run,
   * money raised and used - and for each activity, whether the evidence
   * a sponsor would ask for actually exists.
   * ------------------------------------------------------------------ */
  const EVIDENCE = [["plan", "Plan"], ["money", "Money records"], ["photos", "Photos / video"],
                    ["permission", "Permission"], ["feedback", "Feedback"], ["recap", "Recap / report"]];
  /* The after-event review: four questions, any member, filed on the card. */
  function reviewBlock(a) {
    const past = !a.date || a.date <= TODAY;
    if (!past) return null;
    const rv = a.review;
    const wrap = el("details", { class: "rv" + (rv ? " done" : " due") }, [
      el("summary", { text: rv ? "Review by " + (PEOPLE[rv.by] ? PEOPLE[rv.by].name : rv.by) + (rv.at ? " \u00b7 " + pretty(rv.at) : "")
                               : "Write the review (4 questions)" })
    ]);
    const Q = [["well", "What went well?"], ["bad", "What didn\u2019t?"], ["next", "What should we change next time?"],
               ["numbers", "Any numbers? (sold, reached, left over)"]];
    if (rv) {
      Q.forEach(([k, q]) => { if (rv[k]) wrap.appendChild(el("p", { class: "rv-a" }, [el("b", { text: q + " " }), document.createTextNode(rv[k])])); });
      return wrap;
    }
    const ins = Q.map(([k, q]) => [k, el("textarea", { class: "an-text rv-in", rows: "2", maxlength: "500", placeholder: q, "aria-label": q })]);
    const msg = el("span", { class: "ad-msg" });
    const save = el("button", { class: "au-go", type: "button", text: "Save review", onclick: async () => {
      const r = { by: SESSION.personKey, at: TODAY };
      ins.forEach(([k, t]) => { if (t.value.trim()) r[k] = t.value.trim().slice(0, 500); });
      if (!r.well && !r.bad && !r.next) { msg.textContent = "Answer at least one of the first three."; msg.classList.add("bad"); return; }
      save.disabled = true;
      try { await window.ChamLive.saveReview(a.id, r); toast("Review saved for " + a.name); }
      catch (err) { save.disabled = false; msg.textContent = "Didn\u2019t save. " + (err.code || err.message); msg.classList.add("bad"); }
    } });
    ins.forEach(([, t]) => wrap.appendChild(t));
    wrap.append(el("div", { class: "sf-row" }, [msg, save]));
    return wrap;
  }

  /* ------------------------------------------------------------------ *
   * Sponsors - the roadmap's Phase 4 list: who, who's chasing them,
   * where it's up to, and when to follow up.
   * ------------------------------------------------------------------ */
  const STAGES_SP = [["todo", "To contact"], ["contacted", "Contacted"], ["replied", "Replied"],
                     ["meeting", "Meeting"], ["agreed", "Agreed"], ["no", "Said no"]];
  function renderSponsors() {
    const box = $("sponsors");
    if (!box) return;
    if (!SESSION || !window.ChamLive || !SPONSORS) { box.replaceChildren(el("p", { class: "viz-none", text: "Sign in to see sponsors." })); return; }
    const admin = Boolean(SESSION.admin);

    if (!box.querySelector(".sp-add")) {
      box.replaceChildren(el("div", { class: "sp-stats", id: "sp-stats" }), spAddForm(), el("div", { id: "sp-list" }));
    }
    const live = SPONSORS.filter((x) => x.stage !== "no");
    const talking = SPONSORS.filter((x) => ["contacted", "replied", "meeting"].includes(x.stage)).length;
    const agreed = SPONSORS.filter((x) => x.stage === "agreed");
    const due = live.filter((x) => x.stage !== "agreed" && x.next && x.next <= TODAY).length;
    $("sp-stats").replaceChildren(...[
      [String(live.length), "on the list"], [String(talking), "in conversation"], [String(agreed.length), "agreed"],
      [fmtVnd(agreed.reduce((n, x) => n + (x.amount || 0), 0)), "pledged"], [String(due), "follow-ups due"]
    ].map(([n, k], i) => el("div", { class: "im-tile" + (i === 4 && due ? " warn" : "") }, [el("span", { class: "im-n", text: n }), el("span", { class: "im-k", text: k })])));

    const list = $("sp-list");
    list.replaceChildren();
    if (!SPONSORS.length) list.appendChild(el("p", { class: "viz-none", text: "Nobody on the list yet. Add the first possible sponsor above \u2014 a caf\u00e9, a brand, a parent\u2019s company." }));
    STAGES_SP.forEach(([st, label]) => {
      const rows = SPONSORS.filter((x) => x.stage === st).sort((a, b) => String(a.next || "9").localeCompare(String(b.next || "9")));
      if (!rows.length) return;
      list.appendChild(el("h3", { class: "sp-stage" }, [document.createTextNode(label + " "), el("span", { text: String(rows.length) })]));
      rows.forEach((x) => list.appendChild(spCard(x, admin)));
    });
  }

  function spAddForm() {
    const name = el("input", { class: "ad-in wide", type: "text", maxlength: "80", placeholder: "Who? e.g. Goofoo Gelato", "aria-label": "Sponsor name" });
    const contact = el("input", { class: "ad-in wide", type: "text", maxlength: "120", placeholder: "How to reach them (Zalo, email, IG, a parent\u2026)", "aria-label": "Contact" });
    const ask = el("input", { class: "ad-in wide", type: "text", maxlength: "160", placeholder: "What we\u2019d ask for, e.g. lend a freezer + 500k", "aria-label": "Ask" });
    const owner = peopleOptions(el("select", { class: "ad-in", "aria-label": "Who chases it" }));
    owner.value = SESSION.personKey;
    const next = dateField({ label: "Follow up on", none: true });
    const msg = el("span", { class: "ad-msg" });
    const go = el("button", { class: "au-go", type: "button", text: "Add to the list", onclick: async () => {
      if (!name.value.trim()) { msg.textContent = "Who is it?"; msg.classList.add("bad"); name.focus(); return; }
      go.disabled = true;
      try {
        await window.ChamLive.addSponsor({ name: name.value.trim(), contact: contact.value.trim(), ask: ask.value.trim(),
          owner: owner.value, next: next.value || null, stage: "todo", amount: 0 });
        [name, contact, ask, next].forEach((i) => { i.value = ""; }); msg.textContent = "";
      } catch (err) { msg.textContent = "Didn\u2019t save. " + (err.code || err.message); msg.classList.add("bad"); }
      go.disabled = false;
    } });
    return el("details", { class: "sp-add" }, [el("summary", { text: "+ Add a possible sponsor" }),
      el("div", { class: "sale-form" }, [name, contact, ask, el("div", { class: "sf-row" }, [
        el("label", { class: "sp-lbl" }, [document.createTextNode("Chased by "), owner]),
        el("label", { class: "sp-lbl" }, [document.createTextNode("Follow up "), next]), go]), msg])]);
  }

  function spCard(x, admin) {
    const save = (patch, why) => window.ChamLive.updateSponsor(x.id, { name: x.name, stage: x.stage, ...patch })
      .catch((err) => toast("Didn\u2019t save" + (why ? " " + why : "") + ". " + (err.code || err.message)));
    const stage = el("select", { class: "ad-in sp-sel", "aria-label": "Stage" },
      STAGES_SP.map(([k, l]) => el("option", { value: k, text: l, selected: k === x.stage })));
    stage.addEventListener("change", () => {
      save({ stage: stage.value });
      if (stage.value === "agreed") logActivity({ who: SESSION.personKey, event: "sponsor", key: true, text: "**" + x.name + "** agreed to support Ch\u1ea1m" });
    });
    const next = dateField({ value: x.next || "", label: "Follow up on", none: true });
    next.addEventListener("change", () => save({ next: next.value || null }));
    const late = x.stage !== "agreed" && x.stage !== "no" && x.next && x.next < TODAY;
    const amount = el("input", { class: "ad-in sp-amt", type: "text", inputmode: "numeric", placeholder: "Pledged, e.g. 2tr", value: x.amount ? fmtVnd(x.amount) : "", "aria-label": "Pledged amount" });
    amount.addEventListener("change", () => save({ amount: parseVnd(amount.value) || 0 }));
    const note = el("input", { class: "ad-in wide", type: "text", maxlength: "200", placeholder: "What happened? e.g. Messaged on Zalo, waiting", "aria-label": "Log a contact" });
    const logIt = el("button", { class: "act", type: "button", text: "Log it", onclick: () => {
      const t = note.value.trim(); if (!t) { note.focus(); return; }
      const entry = { date: TODAY, by: SESSION.personKey, text: t.slice(0, 200) };
      const patch = { log: x.log.concat(entry).slice(-30) };
      if (x.stage === "todo") patch.stage = "contacted";
      if (!x.next || x.next <= TODAY) patch.next = isoDay(new Date(Date.now() + 7 * 864e5));   // chase again in a week
      save(patch); note.value = "";
    } });
    note.addEventListener("keydown", (e) => { if (e.key === "Enter") logIt.click(); });
    return el("article", { class: "sp-card" + (late ? " late" : "") + (x.stage === "agreed" ? " agreed" : ""), "data-sk": "sponsor:" + x.id }, [
      el("div", { class: "sp-top" }, [
        el("div", { class: "sp-who" }, [el("b", { text: x.name }),
          el("span", { text: [x.contact, x.ask ? "Ask: " + x.ask : ""].filter(Boolean).join(" \u00b7 ") })]),
        x.owner && PEOPLE[x.owner] ? el("span", { class: "sp-owner" }, [avatar(x.owner), el("span", { text: PEOPLE[x.owner].name })]) : null
      ]),
      el("div", { class: "sf-row sp-row" }, [stage,
        el("label", { class: "sp-lbl" + (late ? " late" : "") }, [document.createTextNode(late ? "Overdue \u2014 follow up " : "Follow up "), next]),
        x.stage === "agreed" || x.amount ? amount : null,
        admin ? el("button", { class: "act ghost danger", type: "button", text: "Delete",
          onclick: (e) => { if (!tapTwice(e.currentTarget, "Tap again to delete")) return; window.ChamLive.deleteSponsor(x.id).catch((err) => toast("Didn\u2019t delete. " + (err.code || err.message))); } }) : null]),
      el("div", { class: "sf-row sp-row" }, [note, logIt]),
      x.log.length ? el("details", { class: "sp-log" }, [el("summary", { text: x.log.length + " contact" + (x.log.length === 1 ? "" : "s") + " logged" }),
        el("ul", {}, x.log.slice().reverse().map((l) => el("li", {}, [el("b", { text: pretty(l.date) + " \u00b7 " + (PEOPLE[l.by] ? PEOPLE[l.by].name : l.by) + ": " }), document.createTextNode(l.text)])))]) : null
    ]);
  }

  /* ------------------------------------------------------------------ *
   * Meetings - notes, who came, and decisions that become jobs.
   * ------------------------------------------------------------------ */
  function renderMeetings() {
    const box = $("meetings");
    if (!box) return;
    const on = Boolean(SESSION && window.ChamLive && MEETINGS);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    if (!box.querySelector("#mt-list")) {
      box.replaceChildren(
        el("div", { class: "sl-headrow" }, [
          el("div", {}, [el("h3", { class: "an-h", text: "Meetings" }),
            el("p", { class: "an-sub", text: "Who came, what was said, and what was decided. A decision with a name on it becomes a job in one tap." })]),
          el("button", { class: "act", type: "button", text: "+ New meeting", onclick: () => openMeeting(null) })
        ]),
        el("div", { id: "mt-form" }),
        el("div", { id: "mt-list" }));
    }
    const list = $("mt-list");
    list.replaceChildren();
    const ms = MEETINGS.slice().sort((a, b) => b.date.localeCompare(a.date));
    const upcoming = ms.filter((m) => m.date >= TODAY).reverse();
    const past = ms.filter((m) => m.date < TODAY);
    if (!ms.length) list.appendChild(el("p", { class: "viz-none", text: "No meetings yet. Tap + New meeting to plan the next one or write up the last." }));
    const shown = upcoming.concat(past.slice(0, 6));
    // an older meeting someone searched for is shown too
    const found = SEARCH_FOCUS && ms.find((m) => "meeting:" + m.id === SEARCH_FOCUS && !shown.includes(m));
    if (found) shown.push(found);
    shown.forEach((m) => list.appendChild(meetingCard(m, m.date >= TODAY)));
  }

  function meetingCard(m, soon) {
    const admin = Boolean(SESSION.admin);
    const decisions = m.decisions.map((d, i) => el("li", { class: "mt-dec" }, [
      el("span", { class: "mt-dtext", text: d.text }),
      d.who && PEOPLE[d.who] ? el("span", { class: "sp-owner" }, [avatar(d.who), el("span", { text: PEOPLE[d.who].name + (d.due ? " \u00b7 " + relDay(d.due) : "") })]) : null,
      d.taskId ? el("span", { class: "mt-job", text: "\u2713 On the jobs list" })
        : (admin && d.who ? el("button", { class: "act", type: "button", text: "Make it a job", onclick: async (e) => {
            const b = e.currentTarget; b.disabled = true;
            try {
              const id = await window.ChamLive.addTask({ who: d.who, title: d.text, due: d.due || null, note: "From the " + pretty(m.date) + " meeting" });
              const ds = m.decisions.map((x, j) => j === i ? { ...x, taskId: id } : x);
              await window.ChamLive.saveMeeting(m.id, { date: m.date, decisions: ds });
              logActivity({ who: d.who, ref: id, event: "assign", text: "Given a job at the meeting: **" + d.text + "**" });
              toast("Added to " + PEOPLE[d.who].name + "\u2019s jobs");
            } catch (err) { b.disabled = false; toast("Didn\u2019t add. " + (err.code || err.message)); }
          } }) : null)
    ]));
    return el("article", { class: "mt-card" + (soon ? " soon" : ""), "data-sk": "meeting:" + m.id }, [
      el("div", { class: "sp-top" }, [
        el("div", { class: "sp-who" }, [el("b", { text: m.title }),
          el("span", { text: pretty(m.date) + (soon ? " \u00b7 " + relDay(m.date) : "") + (m.people.length ? " \u00b7 " + m.people.map((k) => PEOPLE[k] ? PEOPLE[k].name : k).join(", ") : "") })]),
        el("div", { class: "sf-row" }, [
          el("button", { class: "act ghost", type: "button", text: m.notes || m.decisions.length ? "Edit" : "Add notes", onclick: () => openMeeting(m) }),
          admin ? el("button", { class: "act ghost danger", type: "button", text: "Delete",
            onclick: (e) => { if (!tapTwice(e.currentTarget, "Tap again")) return; window.ChamLive.deleteMeeting(m.id).catch((err) => toast("Didn\u2019t delete. " + (err.code || err.message))); } }) : null])
      ]),
      m.notes ? el("p", { class: "mt-notes", text: m.notes }) : null,
      decisions.length ? el("div", {}, [el("span", { class: "sf-k", text: "Decided" }), el("ul", { class: "mt-decs" }, decisions)]) : null
    ]);
  }

  function openMeeting(m) {
    const host = $("mt-form");
    const date = dateField({ value: m ? m.date : TODAY, label: "Date", mode: "any" });
    const title = el("input", { class: "ad-in wide", type: "text", maxlength: "80", value: m ? m.title : "Team meeting", "aria-label": "Title" });
    const chosen = new Set(m ? m.people : []);
    const who = el("div", { class: "filters mt-people" }, Object.keys(PEOPLE).filter((k) => k !== "team" && !/^Left /.test(PEOPLE[k].role || "")).map((k) => {
      const b = el("button", { class: "chipbtn plain", type: "button", "aria-pressed": String(chosen.has(k)), text: PEOPLE[k].name });
      b.addEventListener("click", () => { chosen.has(k) ? chosen.delete(k) : chosen.add(k); b.setAttribute("aria-pressed", String(chosen.has(k))); });
      return b;
    }));
    const notes = el("textarea", { class: "an-text", rows: "4", maxlength: "4000", placeholder: "Notes: what was discussed", "aria-label": "Notes" });
    notes.value = m ? m.notes : "";
    const decs = el("div", { class: "sf-items" });
    const addDec = (d) => {
      const t = el("input", { class: "ad-in wide mt-t", type: "text", maxlength: "160", placeholder: "Decision or action", "aria-label": "Decision", value: d ? d.text : "" });
      const w = peopleOptions(el("select", { class: "ad-in mt-w", "aria-label": "Who" }, [el("option", { value: "", text: "Nobody" })]));
      w.value = d && d.who ? d.who : "";
      const due = dateField({ value: d && d.due ? d.due : "", label: "By when", none: true });
      const row = el("div", { class: "sf-item mt-row" }, [t, w, due]);
      row._taskId = d ? d.taskId || null : null;
      decs.appendChild(row);
    };
    (m ? m.decisions : []).forEach(addDec);
    if (!m || !m.decisions.length) addDec(null);
    const msg = el("span", { class: "ad-msg" });
    const save = el("button", { class: "au-go", type: "button", text: "Save meeting", onclick: async () => {
      if (!date.value) { msg.textContent = "Pick a date."; msg.classList.add("bad"); return; }
      const ds = [...decs.querySelectorAll(".mt-row")].map((r) => ({ text: r.querySelector(".mt-t").value.trim(),
        who: r.querySelector(".mt-w").value || null, due: r.querySelector(".mt-d").value || null, taskId: r._taskId || null }))
        .filter((d) => d.text).map((d) => { Object.keys(d).forEach((k) => { if (d[k] === null) delete d[k]; }); return d; });
      save.disabled = true;
      try {
        await window.ChamLive.saveMeeting(m ? m.id : null, { date: date.value, title: title.value.trim() || "Meeting",
          people: [...chosen], notes: notes.value.trim(), decisions: ds, by: SESSION.personKey });
        host.replaceChildren(); toast("Meeting saved");
      } catch (err) { save.disabled = false; msg.textContent = "Didn\u2019t save. " + (err.code || err.message); msg.classList.add("bad"); }
    } });
    host.replaceChildren(el("div", { class: "sale-form mt-form" }, [
      el("div", { class: "sf-row" }, [title, date]),
      el("span", { class: "sf-k", text: "Who came" }), who, notes,
      el("span", { class: "sf-k", text: "Decisions \u2014 give one a name and it can become a job" }), decs,
      el("div", { class: "sf-row" }, [
        el("button", { class: "act ghost", type: "button", text: "+ Another decision", onclick: () => addDec(null) }),
        el("div", { class: "sf-row" }, [el("button", { class: "act ghost", type: "button", text: "Cancel", onclick: () => host.replaceChildren() }), save])]),
      msg]));
    title.focus();
  }

  function renderImpact() {
    const box = $("impact");
    if (!box) return;
    const on = Boolean(SESSION && window.ChamLive && ACTS);
    box.hidden = !on;
    if (!on) { box.replaceChildren(); return; }
    const admin = Boolean(SESSION.admin);
    const acts = ACTS.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const programs = acts.filter((a) => a.type === "program");
    const sum = (k) => programs.reduce((n, a) => n + (a[k] || 0), 0);
    const sm = LEDGER && LEDGER.length ? moneySummary(LEDGER) : null;

    const tiles = el("div", { class: "im-tiles" }, [
      ["Programs run", String(programs.length)],
      ["Kids reached", String(sum("reach"))],
      ["Teaching sessions", String(sum("sessions"))],
      ["Fundraisers done", String(acts.filter((a) => a.type === "fundraiser").length)],
      ["Raised after costs", sm ? shortVnd(sm.raised) : "\u2014"],
      ["Used for programs", sm ? shortVnd(sm.programs) : "\u2014"]
    ].map(([k, v]) => el("div", { class: "im-tile" }, [el("span", { class: "im-n", text: v }), el("span", { class: "im-k", text: k })])));

    acts.forEach((a) => { if (a.review) a.checks = { ...a.checks, feedback: true }; });
    const done = acts.reduce((n, a) => n + EVIDENCE.filter(([k]) => a.checks[k]).length, 0);
    const total = acts.length * EVIDENCE.length;
    const list = el("div", { class: "im-list" });
    acts.forEach((a) => {
      const got = EVIDENCE.filter(([k]) => a.checks[k]).length;
      list.appendChild(el("div", { class: "im-row" }, [
        el("div", { class: "im-name" }, [
          el("b", { text: a.name }),
          el("span", { text: [a.date ? pretty(a.date) : "", a.type === "program" ? "Program" : "Fundraiser",
            a.reach ? a.reach + " kids" : ""].filter(Boolean).join(" \u00b7 ") })
        ]),
        el("div", { class: "im-checks" }, EVIDENCE.map(([k, label]) => el("button", {
          class: "im-chk" + (a.checks[k] ? " on" : ""), type: "button", disabled: !admin, "aria-pressed": String(Boolean(a.checks[k])),
          title: admin ? "Tap to mark " + (a.checks[k] ? "missing" : "done") : (a.checks[k] ? "In the evidence folder" : "Missing"),
          text: (a.checks[k] ? "\u2713 " : "") + label,
          onclick: (e) => { e.currentTarget.disabled = true; window.ChamLive.setCheck(a.id, k, !a.checks[k]).catch((err) => toast("Didn\u2019t save. " + (err.code || err.message))); }
        }))),
        el("span", { class: "im-score" + (got === EVIDENCE.length ? " full" : ""), text: got + "/" + EVIDENCE.length }),
        reviewBlock(a)
      ]));
    });

    const add = admin ? (() => {
      const nm = el("input", { class: "ad-in wide", type: "text", maxlength: "60", placeholder: "Activity, e.g. Halloween sale", "aria-label": "Activity" });
      const dt = dateField({ label: "Date", mode: "any" });
      const ty = el("select", { class: "ad-in", "aria-label": "Type" }, [el("option", { value: "fundraiser", text: "Fundraiser" }), el("option", { value: "program", text: "Program" })]);
      const kids = el("input", { class: "ad-in", type: "number", min: "0", placeholder: "Kids (programs)", "aria-label": "Kids reached" });
      const go = el("button", { class: "act", type: "button", text: "Add",
        onclick: async () => {
          if (!nm.value.trim()) { nm.focus(); return; }
          go.disabled = true;
          try {
            await window.ChamLive.addActivity({ name: nm.value.trim(), date: dt.value || null, type: ty.value,
              reach: ty.value === "program" && kids.value ? Number(kids.value) : null, sessions: null });
            nm.value = ""; dt.value = ""; kids.value = "";
          } catch (err) { toast("Didn\u2019t save. " + (err.code || err.message)); }
          go.disabled = false;
        } });
      return el("details", { class: "im-add" }, [el("summary", { text: "+ Add an activity" }), el("div", { class: "sf-row" }, [nm, dt, ty, kids, go])]);
    })() : null;

    box.replaceChildren(
      el("div", { class: "sl-headrow" }, [el("div", {}, [
        el("h3", { class: "an-h", text: "Impact" }),
        el("p", { class: "an-sub", text: "What Ch\u1ea1m has actually done, and whether the proof a sponsor would ask for exists. Counts only \u2014 no names." })
      ])]),
      tiles,
      el("div", { class: "im-evhead" }, [
        el("span", { class: "sf-k", text: "Evidence" }),
        el("span", { class: "im-total", text: done + " of " + total + " pieces in place" + (admin ? " \u00b7 tap one to tick it" : "") })
      ]),
      list, add);
  }

  function renderSales() {
    const box = $("sales");
    if (!box) return;
    const admin = Boolean(SESSION && SESSION.admin);
    const on = Boolean(SESSION && window.ChamLive && window.ChamLive.createSale && SALES);
    box.hidden = !on || (!admin && !SALES.length);
    if (box.hidden) { if (!on) box.replaceChildren(); return; }

    if (!box.childElementCount) {
      const toggle = admin ? el("button", { class: "act", type: "button", text: "+ New sale",
        onclick: () => { const f = $("sale-form"); f.hidden = !f.hidden; if (!f.hidden) f.querySelector("input").focus(); } }) : null;
      box.append(
        el("div", { class: "sl-headrow" }, [
          el("div", {}, [el("h3", { class: "an-h", text: "Pre-orders" }),
            el("p", { class: "an-sub", text: "Share a sale\u2019s order link; orders land here live. Tick them paid and picked up at the stall." })]),
          toggle
        ]),
        admin ? saleForm() : null,
        el("div", { id: "sale-list" }));
    }

    const list = $("sale-list");
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.stock : null;
    list.replaceChildren();
    const sales = SALES.slice().sort((a, b) => (b.open - a.open) || String(b.date || "").localeCompare(String(a.date || "")));
    if (!sales.length) list.appendChild(el("p", { class: "viz-none", text: "No sales yet. Tap + New sale once the details are set." }));
    sales.forEach((s) => list.appendChild(saleCard(s)));
    if (focused) { const back = list.querySelector('[data-stock="' + focused + '"]'); if (back) back.focus(); }
  }

  function saleForm() {
    const name = el("input", { class: "ad-in wide", type: "text", maxlength: "60", placeholder: "Sale name, e.g. Ice cream sale", "aria-label": "Sale name" });
    const date = dateField({ label: "Sale day", none: true });
    const pickup = el("input", { class: "ad-in wide", type: "text", maxlength: "80", placeholder: "Pickup, e.g. Break time, outside the canteen", "aria-label": "Pickup" });
    const note = el("input", { class: "ad-in wide", type: "text", maxlength: "200", placeholder: "Note for buyers (optional), e.g. transfer to \u2026", "aria-label": "Note for buyers" });
    const allergens = el("input", { class: "ad-in wide", type: "text", maxlength: "120", placeholder: "Allergens, e.g. wheat, dairy, egg (food sales)", "aria-label": "Allergens" });
    const rows = el("div", { class: "sf-items" });
    const addRow = () => rows.appendChild(el("div", { class: "sf-item" }, [
      el("input", { class: "ad-in wide sf-n", type: "text", maxlength: "40", placeholder: "Product, e.g. Spider-Man keychain", "aria-label": "Item" }),
      el("input", { class: "ad-in sf-p", type: "text", inputmode: "numeric", placeholder: "Price, e.g. 30k", "aria-label": "Price" })
    ]));
    addRow(); addRow();
    const msg = el("span", { class: "ad-msg" });
    const make = el("button", { class: "au-go", type: "button", text: "Create sale & get link" });
    make.addEventListener("click", async () => {
      msg.classList.remove("bad");
      const items = [...rows.querySelectorAll(".sf-item")].map((r, i) => ({
        id: "i" + (i + 1), name: r.querySelector(".sf-n").value.trim(), price: parseVnd(r.querySelector(".sf-p").value) || 0
      })).filter((it) => it.name);
      const bad = (t) => { msg.textContent = t; msg.classList.add("bad"); };
      if (!name.value.trim()) return bad("Give the sale a name.");
      if (!items.length) return bad("Add at least one item.");
      if (items.some((it) => !it.price)) return bad("Every item needs a price.");
      make.disabled = true; make.textContent = "Creating\u2026";
      try {
        await window.ChamLive.createSale({ name: name.value.trim(), date: date.value || null, pickup: pickup.value.trim(),
          note: note.value.trim(), allergens: allergens.value.trim(), items, by: SESSION.personKey });
        [name, date, pickup, note, allergens].forEach((i) => { i.value = ""; });
        rows.replaceChildren(); addRow(); addRow();
        form.hidden = true; msg.textContent = "";
        toast("Sale created \u2014 copy its link below");
      } catch (e) { bad("Couldn\u2019t create it. " + (e.code || e.message)); }
      finally { make.disabled = false; make.textContent = "Create sale & get link"; }
    });
    const form = el("div", { class: "sale-form", id: "sale-form", hidden: true }, [
      el("div", { class: "sf-row" }, [name, date]), pickup, note, allergens,
      el("span", { class: "sf-k", text: "Products and prices (add buyers after creating the sale)" }), rows,
      el("div", { class: "sf-row" }, [
        el("div", { class: "sf-row" }, [
          el("button", { class: "act ghost", type: "button", text: "+ Another item", onclick: () => { addRow(); } }),
          /* merch: turn the first item into one row per size, same price */
          el("button", { class: "act ghost", type: "button", text: "Split into sizes S\u2013XL", title: "For shirts: fill in the first item, then tap this",
            onclick: () => {
              const first = rows.querySelector(".sf-item");
              const n = first.querySelector(".sf-n").value.trim(), pr = first.querySelector(".sf-p").value.trim();
              if (!n) { msg.textContent = "Type the first item (e.g. Chạm tee) and its price first."; msg.classList.add("bad"); return; }
              rows.replaceChildren();
              ["S", "M", "L", "XL"].forEach((sz) => { addRow(); const r = rows.lastChild; r.querySelector(".sf-n").value = n + " (" + sz + ")"; r.querySelector(".sf-p").value = pr; });
              msg.textContent = ""; msg.classList.remove("bad");
            } })]),
        make]),
      msg
    ]);
    return form;
  }

  function manualOrderForm(s) {
    const buyer = el("input", { class: "ad-in wide", maxlength: "60", placeholder: "Buyer name", "aria-label": "Buyer name" });
    const cls = el("input", { class: "ad-in", maxlength: "20", placeholder: "Class (optional)", "aria-label": "Buyer class" });
    const pay = el("select", { class: "ad-in", "aria-label": "Payment method" }, [el("option", { value: "cash", text: "Cash" }), el("option", { value: "transfer", text: "Bank transfer" })]);
    const quantities = new Map();
    const total = el("b", { text: fmtVnd(0), "aria-live": "polite" });
    const msg = el("span", { class: "ad-msg", role: "status" });
    const recount = () => { msg.textContent = ""; msg.classList.remove("bad"); total.textContent = fmtVnd((s.items || []).reduce((n, it) => n + Number(quantities.get(it.id).value || 0) * it.price, 0)); };
    const rows = (s.items || []).map((it) => {
      const q = el("input", { class: "ad-in", type: "number", min: "0", max: "999", step: "1", value: "0", inputmode: "numeric", "aria-label": "Quantity for " + it.name, oninput: recount });
      quantities.set(it.id, q);
      return el("label", { class: "manual-order-item" }, [el("span", {}, [el("b", { text: it.name }), el("small", { text: fmtVnd(it.price) + " each" })]), q]);
    });
    const save = el("button", { class: "au-go", type: "button", text: "Save order" });
    save.onclick = async () => {
      const items = {};
      const bad = (t) => { msg.textContent = t; msg.classList.add("bad"); };
      if (!buyer.value.trim()) { buyer.focus(); return bad("Enter the buyer’s name."); }
      for (const [id, q] of quantities) {
        const n = Number(q.value);
        if (!Number.isInteger(n) || n < 0 || n > 999) { q.focus(); return bad("Use whole quantities from 0 to 999."); }
        if (n) items[id] = n;
      }
      if (!Object.keys(items).length) return bad("Enter a quantity for at least one product.");
      if (Object.keys(items).length > 12) return bad("Save up to 12 different products per order; use a second order for more.");
      save.disabled = true; msg.textContent = "Saving…"; msg.classList.remove("bad");
      try {
        await window.ChamLive.addManualOrder(s.id, { name: buyer.value.trim(), cls: cls.value.trim(), items, pay: pay.value });
        buyer.value = ""; cls.value = ""; quantities.forEach((q) => { q.value = "0"; }); recount();
        msg.textContent = "Order saved. You can add the next buyer."; toast("Order saved"); buyer.focus();
      } catch (e) { bad("Couldn’t save. " + (e.code || e.message)); }
      finally { save.disabled = false; }
    };
    return el("details", { class: "sl-det manual-order" }, [el("summary", { text: "+ Add order" }),
      el("div", { class: "manual-order-form" }, [el("p", { class: "an-sub", text: "One buyer per order. Enter how many of each product they want." }),
        el("div", { class: "sf-row" }, [buyer, cls]), ...rows,
        el("div", { class: "sf-row" }, [pay, total, save]), msg])]);
  }

  /*
   * Inventory: an admin types how many of each product they have on hand;
   * it is set against the orders not picked up yet, so a short product
   * shows before the stall, not at it.
   */
  function stockBlock(s, os, admin) {
    const stock = s.stock || {};
    const items = s.items || [];
    if (!items.length) return null;
    const counted = items.some((it) => typeof stock[it.id] === "number");
    if (!admin && !counted) return null;
    let short = 0;
    const rows = items.map((it) => {
      const toFill = os.filter((o) => !o.pickedUp).reduce((a, o) => a + qtyOf(o.items[it.id]), 0);
      const have = typeof stock[it.id] === "number" ? stock[it.id] : null;
      const d = have == null ? null : have - toFill;
      if (d != null && d < 0) short++;
      const res = d == null ? el("span", { class: "st-res", text: "\u2014" })
        : el("span", { class: "st-res " + (d < 0 ? "bad" : d > 0 ? "ok" : ""), text: d < 0 ? "Short " + (-d) : d > 0 ? d + " spare" : "Exactly enough" });
      const box = admin ? el("input", { class: "ad-in st-in", type: "number", min: "0", max: "9999", step: "1", inputmode: "numeric",
        value: have == null ? "" : String(have), placeholder: "\u2013", "data-stock": s.id + ":" + it.id, "aria-label": "How many " + it.name + " you have",
        onkeydown: (e) => { if (e.key === "Enter") e.currentTarget.blur(); },
        onchange: async (e) => {
          const b = e.currentTarget, raw = b.value.trim();
          const n = raw === "" ? null : Number(raw);
          if (n != null && (!Number.isInteger(n) || n < 0 || n > 9999)) { toast("Use a whole number from 0 to 9999."); b.value = have == null ? "" : String(have); return; }
          if (n === have) return;
          b.classList.add("saving");
          try { await window.ChamLive.setSaleStock(s.id, it.id, n); }
          catch (err) { b.classList.remove("saving"); toast("Didn\u2019t save. " + (err.code || err.message)); }
        } })
        : el("b", { class: "st-have", text: have == null ? "\u2013" : String(have) });
      return el("div", { class: "st-row" }, [
        el("span", { class: "st-name", text: it.name }),
        el("span", { class: "st-num", text: String(toFill) }),
        box, res
      ]);
    });
    return el("div", { class: "sl-stock" }, [
      el("div", { class: "st-top" }, [
        el("span", { class: "st-title", text: "Inventory" }),
        short ? el("span", { class: "st-res bad", text: "Short on " + short + " product" + (short === 1 ? "" : "s") })
          : counted ? el("span", { class: "st-res ok", text: "Enough for every order" }) : null
      ]),
      el("div", { class: "st-row st-headrow", "aria-hidden": "true" }, [
        el("span", { text: "Product" }), el("span", { class: "st-num", text: "To hand out" }),
        el("span", { text: "In stock" }), el("span", { text: "" })
      ]),
      ...rows,
      el("p", { class: "st-note", text: admin ? "Type what you have now. \u201cTo hand out\u201d counts orders not picked up yet." : "\u201cTo hand out\u201d counts orders not picked up yet." })
    ]);
  }

  const manualOrderForms = new Map();
  function saleCard(s) {
    const formKey = s.id + JSON.stringify(s.items);
    if (!manualOrderForms.has(formKey)) manualOrderForms.set(formKey, manualOrderForm(s));
    const admin = Boolean(SESSION && SESSION.admin);
    const os = (ORDERS || []).filter((o) => o.sale === s.id).sort((a, b) => (a.pickedUp - b.pickedUp) || (a.at - b.at));
    const make = {};
    let expected = 0, paid = 0, picked = 0;
    os.forEach((o) => {
      (s.items || []).forEach((it) => { make[it.id] = (make[it.id] || 0) + qtyOf(o.items[it.id]); });
      const t = orderTotal(o, s);
      expected += t; if (o.paid) paid += t; if (o.pickedUp) picked++;
    });
    const link = orderLink(s.id);
    const copy = el("button", { class: "act", type: "button", text: "Copy link",
      onclick: async (e) => {
        const b = e.currentTarget;
        try { await navigator.clipboard.writeText(link); b.textContent = "Copied \u2713"; }
        catch (err) { linkIn.select(); b.textContent = "Press Ctrl+C"; }
        setTimeout(() => { b.textContent = "Copy link"; }, 2500);
      } });
    const linkIn = el("input", { class: "ad-in wide sl-link", type: "text", readonly: true, value: link, "aria-label": "Order link",
      onclick: (e) => e.currentTarget.select() });

    const head = el("div", { class: "sl-head" }, [
      el("div", {}, [
        el("b", { class: "sl-name", text: s.name }),
        el("span", { class: "sl-meta", text: [s.date ? pretty(s.date) : "", s.pickup].filter(Boolean).join(" \u00b7 ") }),
        s.allergens ? el("span", { class: "sl-meta", text: "Allergens: " + s.allergens }) : null
      ]),
      el("span", { class: "sl-badge" + (s.open ? " open" : ""), text: s.open ? "Taking orders" : "Closed" })
    ]);

    const tools = el("div", { class: "sl-tools" }, [linkIn, copy,
      admin ? el("button", { class: "act ghost", type: "button", text: s.open ? "Close orders" : "Reopen orders",
        onclick: (e) => { e.currentTarget.disabled = true; window.ChamLive.setSaleOpen(s.id, !s.open).catch((err) => toast("Didn\u2019t save. " + (err.code || err.message))); } }) : null,
      admin ? el("button", { class: "act ghost danger", type: "button", text: "Delete sale",
        title: "Delete this sale and all " + os.length + " of its orders",
        onclick: async (e) => {
          const b = e.currentTarget;
          if (!tapTwice(b, os.length ? "Tap again to delete the sale and its " + os.length + " order" + (os.length === 1 ? "" : "s") : "Tap again to delete the sale")) return;
          b.disabled = true;
          try { await window.ChamLive.deleteSale(s.id); toast("Deleted " + s.name); }
          catch (err) { b.disabled = false; toast("Didn\u2019t delete. " + (err.code || err.message)); }
        } }) : null]);

    const makeLine = el("div", { class: "sl-make" }, [el("span", { class: "sl-k", text: "Make" })].concat(
      (s.items || []).map((it) => el("span", { class: "sl-chip" }, [el("b", { text: String(make[it.id] || 0) }), document.createTextNode(" \u00d7 " + it.name)]))));

    const inv = stockBlock(s, os, admin);

    const nums = el("div", { class: "sl-nums" }, [
      el("span", { text: os.length + " order" + (os.length === 1 ? "" : "s") }),
      el("span", { text: "Expected " + fmtVnd(expected) }),
      el("span", { class: "ok", text: "Paid " + fmtVnd(paid) }),
      el("span", { text: "Picked up " + picked + "/" + os.length })
    ]);

    const toLog = paid - (s.logged || 0);
    const logBtn = canManageMoney() && toLog > 0 ? el("button", { class: "au-go sl-log", type: "button",
      text: "Log " + fmtVnd(toLog) + " as money in",
      onclick: async (e) => {
        const b = e.currentTarget;
        if (!tapTwice(b, "Tap again to log " + fmtVnd(toLog))) return;
        b.disabled = true;
        try {
          await window.ChamLive.addMoney({ kind: "in", date: TODAY, amount: toLog,
            description: s.name + " pre-orders (" + os.filter((o) => o.paid).length + " paid)",
            category: "Sales", budgetLine: s.name, paidBy: SESSION.personKey, method: "cash",
            notes: "From the pre-order list, cash and transfers together" });
          await window.ChamLive.setSaleLogged(s.id, paid);
          toast("Logged " + fmtVnd(toLog) + " for " + s.name);
        } catch (err) { b.disabled = false; toast("Didn\u2019t log. " + (err.code || err.message)); }
      } }) : null;

    const rows = el("div", { class: "sl-orders" });
    os.forEach((o) => {
      const what = (s.items || []).filter((it) => qtyOf(o.items[it.id])).map((it) => qtyOf(o.items[it.id]) + "\u00d7 " + it.name).join(", ");
      const flip = (k, label) => el("button", { class: "act sl-flip" + (o[k] ? " on" : ""), type: "button", "aria-pressed": String(o[k]),
        text: (o[k] ? "\u2713 " : "") + label,
        onclick: (e) => {
          e.currentTarget.disabled = true;
          window.ChamLive.setOrder(o.id, { [k]: !o[k] }, SESSION.personKey).catch((err) => toast("Didn\u2019t save. " + (err.code || err.message)));
        } });
      rows.appendChild(el("div", { class: "sl-order" + (o.pickedUp ? " done" : "") }, [
        el("span", { class: "sl-code", text: o.code }),
        el("div", { class: "sl-who" }, [
          el("b", { text: o.name + (o.cls ? " \u00b7 " + o.cls : "") }),
          el("span", { text: what + (o.note ? " \u2014 \u201c" + o.note + "\u201d" : "") + (o.contact ? " \u00b7 " + o.contact : "") })
        ]),
        el("span", { class: "sl-amt" }, [el("b", { text: fmtVnd(orderTotal(o, s)) }), el("span", { text: o.pay === "transfer" ? "transfer" : "cash" })]),
        el("div", { class: "sl-flips" }, [flip("paid", "Paid"), flip("pickedUp", "Picked up"),
          admin ? el("button", { class: "act ghost danger sl-del", type: "button", text: "Delete", "aria-label": "Delete " + o.name + "\u2019s order",
            onclick: async (e) => {
              const b = e.currentTarget;
              if (!tapTwice(b, "Tap again")) return;
              b.disabled = true;
              try { await window.ChamLive.deleteOrder(o.id); toast("Deleted " + o.name + "\u2019s order"); }
              catch (err) { b.disabled = false; toast("Didn\u2019t delete. " + (err.code || err.message)); }
            } }) : null])
      ]));
    });

    return el("section", { class: "sale-card" + (s.open ? " open" : ""), "data-sk": "sale:" + s.id }, [
      head, tools, admin && s.open ? manualOrderForms.get(formKey) : null, os.length ? makeLine : null, inv, os.length ? nums : el("p", { class: "sl-empty", text: s.open ? "No orders yet \u2014 add a buyer here or share the link." : "No orders." }),
      logBtn,
      os.length ? el("details", { class: "sl-det", open: os.length <= 40 }, [el("summary", { text: "All " + os.length + " orders" }), rows]) : null
    ]);
  }

  function renderMoney() {
    const list = $("money-list");
    const tiles = $("money-tiles");
    const chart = $("money-chart");
    list.replaceChildren(); tiles.replaceChildren(); chart.replaceChildren();

    renderMoneyCta();

    if (!SESSION) {
      $("money-goal").replaceChildren();
      $("money-tools").replaceChildren();
      $("money-filters").replaceChildren();
      list.appendChild(el("div", { class: "empty-state", text: "Sign in to see the money log. It is kept off the public page on purpose." }));
      return;
    }

    const all = LEDGER || [];
    renderMoneyGoal(all);
    const thisMonth = monthKey(TODAY);
    const inMonth = all.filter((m) => monthKey(m.date) === thisMonth);
    const outM = inMonth.filter((m) => m.kind === "out").reduce((a, m) => a + m.amount, 0);
    const inM  = inMonth.filter((m) => m.kind === "in").reduce((a, m) => a + m.amount, 0);
    const owed = all.filter((m) => m.kind === "out" && m.owed && !m.repaid);
    const owedSum = owed.reduce((a, m) => a + m.amount, 0);
    const notInSheet = all.filter((m) => m.status === "new").length;

    [
      ["Out this month", fmtVnd(outM), false],
      ["In this month", fmtVnd(inM), false],
      ["Owed back to members", owed.length ? fmtVnd(owedSum) : "Nobody", owed.length > 0],
    ].concat(canManageMoney() ? [["Not in the sheet yet", String(notInSheet), notInSheet > 0]] : [])
    .forEach(([k, v, flag]) => tiles.appendChild(el("div", { class: "kpi" }, [
      el("span", { class: "tl-k", text: k }),
      el("span", { class: "tl-n money-n" + (flag ? " bad" : ""), text: v })
    ])));

    /* ----- kind + filter chips ----- */
    const fbox = $("money-filters");
    if (!fbox.childElementCount) {
      [["out","Money out"],["in","Money in"]].forEach(([k, label]) => fbox.appendChild(el("button", {
        class: "chipbtn plain", "aria-pressed": String(S.moneyKind === k), "data-k": "kind-" + k, text: label,
        onclick: () => { S.moneyKind = k;
          fbox.querySelectorAll('[data-k^="kind-"]').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === "kind-" + k)));
          renderMoney(); }
      })));
      fbox.appendChild(el("span", { class: "fsep" }));
      [["all","Everything"],["new","Not in the sheet"],["owed","Owed back"]].forEach(([k, label]) => fbox.appendChild(el("button", {
        class: "chipbtn plain", "aria-pressed": String(S.moneyShow === k), "data-k": "show-" + k, text: label,
        onclick: () => { S.moneyShow = k;
          fbox.querySelectorAll('[data-k^="show-"]').forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === "show-" + k)));
          renderMoney(); }
      })));
    }

    const ofKind = all.filter((m) => m.kind === S.moneyKind);
    renderMoneyTools(ofKind);

    /* budget lines people have used before, offered as suggestions */
    const dl = $("budget-lines");
    if (dl) {
      dl.replaceChildren();
      [...new Set(all.map((m) => m.budgetLine).filter(Boolean))].sort()
        .forEach((b) => dl.appendChild(el("option", { value: b })));
    }

    /* ----- this month by category: one series, one colour ----- */
    const byCat = {};
    inMonth.filter((m) => m.kind === S.moneyKind).forEach((m) => { byCat[m.category] = (byCat[m.category] || 0) + m.amount; });
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      const top = cats[0][1];
      const plot = el("div", { class: "viz-plot" });
      cats.forEach(([c, v]) => {
        const bar = el("button", { class: "mbar" + (S.moneyKind === "in" ? " in" : ""), type: "button",
          style: "width:" + Math.max(2, Math.round((v / top) * 100)) + "%",
          "aria-label": c + ": " + fmtVnd(v) });
        tip(bar, [c, fmtVnd(v), MONTH_FULL[fromIso(TODAY).getMonth()]]);
        plot.appendChild(el("div", { class: "hrow" }, [
          el("span", { class: "hname", text: c }),
          el("div", { class: "htrack" }, [bar]),
          el("span", { class: "hval money-v", text: fmtVnd(v) })
        ]));
      });
      chart.appendChild(el("section", { class: "viz" }, [
        el("h3", { class: "viz-h", text: (S.moneyKind === "out" ? "Where it went" : "Where it came from") + " this month" }),
        plot
      ]));
    }

    /* ----- the log itself: a ledger, month by month ----- */
    let rows = ofKind;
    if (S.moneyShow === "new") rows = rows.filter((m) => m.status === "new");
    if (S.moneyShow === "owed") rows = rows.filter((m) => m.owed && !m.repaid);
    rows = rows.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    if (!rows.length) {
      list.appendChild(el("div", { class: "empty-state", text:
        !all.length ? "Nothing logged yet. Spent money on Ch\u1ea1m? Log it above the same day."
                    : "Nothing here with that filter." }));
      return;
    }

    const months = new Map();
    rows.forEach((m) => {
      const k = monthKey(m.date);
      if (!months.has(k)) months.set(k, []);
      months.get(k).push(m);
    });

    months.forEach((items, mk) => {
      const total = items.reduce((a, m) => a + m.amount, 0);
      const ledger = el("div", { class: "ledger" });
      ledger.appendChild(el("div", { class: "lg-head" }, [
        el("span", { class: "lg-month", text: monthName(mk) }),
        el("span", { class: "lg-total", text: (S.moneyKind === "out" ? "\u2212 " : "+ ") + fmtVnd(total) })
      ]));

      items.forEach((m) => {
        const d = fromIso(m.date);
        const isMine = SESSION.email && m.createdBy === SESSION.email;
        const methodName = (METHODS.find(([v]) => v === m.method) || [0, m.method])[1];

        /* only the facts that are not obvious; nothing that repeats */
        const meta = [m.category];
        if (m.budgetLine) meta.push(m.budgetLine);
        meta.push(whoName(m.paidBy));
        if (methodName) meta.push(methodName);

        const flags = el("span", { class: "lg-flags" });
        if (m.owed && !m.repaid) flags.appendChild(el("span", { class: "lg-flag owed", text: "owe " + whoName(m.paidBy) }));
        if (m.owed && m.repaid) flags.appendChild(el("span", { class: "lg-flag ok", text: "paid back" }));
        if (m.status === "new" && canManageMoney()) flags.appendChild(el("span", { class: "lg-flag todo", text: "not in sheet" }));

        const acts = el("div", { class: "lg-acts" });
        if (m.receipt) acts.appendChild(el("button", { class: "lg-a", type: "button", text: "Receipt",
          onclick: () => openLightbox({ data: m.receipt, who: m.paidBy, date: m.date, caption: m.description }) }));
        if (canManageMoney() && m.status === "new") acts.appendChild(el("button", { class: "lg-a", type: "button", text: "In sheet",
          onclick: () => window.ChamLive.setMoneyStatus([m.id], "logged").catch((e) => flash(acts, "Did not save. " + (e.code || e.message))) }));
        if (canManageMoney() && m.owed && !m.repaid) acts.appendChild(el("button", { class: "lg-a", type: "button", text: "Paid back",
          onclick: () => window.ChamLive.setMoneyStatus([m.id], "repaid").catch((e) => flash(acts, "Did not save. " + (e.code || e.message))) }));
        if (canManageMoney() || (isMine && m.status === "new")) acts.appendChild(el("button", { class: "lg-a danger", type: "button", text: "Delete",
          onclick: async (e) => {
            if (!tapTwice(e.currentTarget, "Tap again")) return;
            try { await window.ChamLive.deleteMoney(m.id); }
            catch (e) { flash(acts, "Did not delete. " + (e.code || e.message)); }
          } }));

        ledger.appendChild(el("div", { class: "lg-row " + (m.kind === "in" ? "in" : "out"), "data-sk": "money:" + m.id }, [
          el("div", { class: "lg-date" }, d ? [
            el("b", { text: String(d.getDate()) }), el("span", { text: MON[d.getMonth()] })
          ] : [el("span", { text: "\u2014" })]),
          el("div", { class: "lg-main" }, [
            el("div", { class: "lg-desc" }, [el("span", { text: m.description }), flags]),
            el("div", { class: "lg-meta", text: meta.join(" \u00b7 ") + (m.notes ? " \u2014 " + m.notes : "") }),
            acts.childElementCount ? acts : null
          ]),
          el("div", { class: "lg-amt", text: (m.kind === "in" ? "+ " : "\u2212 ") + fmtVnd(m.amount) })
        ]));
      });

      list.appendChild(ledger);
    });
  }

  /* ----- footer ----- */
  (function foot() {
    const l = $("links");
    LINKS.forEach((x) => l.appendChild(el("a", { href: x.url, target: "_blank", rel: "noopener noreferrer", text: x.label })));
    $("foot-note").textContent =
      "Built from the ISHCMC Chạm Nonprofit group chat, read up to Fri 25 Sep 2026. Peter keeps it updated, tell him in the chat if something here is wrong. " +
      "This is an unlisted link, not a locked door: anyone who has the link can read it, so keep phone numbers, addresses and anything personal off it.";
  })();

  /* ------------------------------------------------------------------ *
   * home screen install: manifest + iOS meta tags, injected at runtime
   * ------------------------------------------------------------------ */
  (function installable() {
    const bar = $("install"), txt = $("install-txt"), go = $("install-go");
    const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    let dismissed = false;
    try { dismissed = localStorage.getItem("cham-install-hidden") === "1"; } catch (_) {}
    if (installed || dismissed) return;

    const hide = (remember) => {
      bar.hidden = true;
      if (remember) { try { localStorage.setItem("cham-install-hidden", "1"); } catch (_) {} }
    };
    $("install-x").addEventListener("click", () => hide(true));

    // Android and desktop Chrome: a real install prompt
    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferred = e;
      txt.textContent = "Keep Chạm HQ one tap away.";
      go.hidden = false;
      bar.hidden = false;
    });
    go.addEventListener("click", async () => {
      if (!deferred) return;
      go.disabled = true;
      deferred.prompt();
      try { await deferred.userChoice; } catch (_) {}
      deferred = null;
      hide(true);
    });
    window.addEventListener("appinstalled", () => hide(true));

    // iPhone and iPad: Safari has no prompt, so say where the button is
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) {
      txt.textContent = "";
      txt.appendChild(document.createTextNode("Add to your home screen: tap "));
      txt.appendChild(el("b", { text: "Share" }));
      txt.appendChild(document.createTextNode(", then "));
      txt.appendChild(el("b", { text: "Add to Home Screen" }));
      txt.appendChild(document.createTextNode("."));
      bar.hidden = false;
    }
  })();

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch((e) => console.warn("sw:", e));
    });
  }

  /* A phone keeps the app open in the background for days, so it never
     sees a new version. Whenever it comes back to the front, ask GitHub
     which version is current and reload if it is newer - but only when
     nobody is halfway through typing something. */
  (function stayCurrent() {
    const mine = (document.querySelector('script[src*="app.js"]') || {}).src || "";
    const ver = (mine.match(/[?&]v=(\d+)/) || [])[1];
    if (!ver) return;
    let last = Date.now();
    async function check() {
      if (document.visibilityState !== "visible" || Date.now() - last < 60000) return;
      last = Date.now();
      try {
        const html = await (await fetch("./?fresh=" + last, { cache: "no-store" })).text();
        const live = (html.match(/app\.js\?v=(\d+)/) || [])[1];
        if (!live || live === ver) return;
        const a = document.activeElement;
        const busy = (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value)
          || ($("money-sheet") && $("money-sheet").open);
        if (busy) { last = 0; return; }   // try again next time
        location.reload();
      } catch (e) { /* offline - fine */ }
    }
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", (e) => { if (e.persisted) { last = 0; check(); } });
  })();

  /* ------------------------------------------------------------------ *
   * Search: one box in the header, or press / from anywhere. It looks
   * through what the page already has loaded - jobs, the feed, meetings,
   * events, sponsors, money and pre-orders - grouped by kind. Tapping a
   * result opens the right tab and lights the item up.
   * ------------------------------------------------------------------ */
  function feedKey(day, i) { return "feed:" + (i.id || (day.date || day.label) + "|" + i.text); }
  /* "pho" finds "Phở", "cham" finds "Chạm" */
  const fold = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0111/g, "d").replace(/\u0110/g, "D").toLowerCase();
  const SEARCH_GROUPS = ["Jobs", "Updates", "Meetings", "Events", "Sponsors", "Money", "Pre-orders"];
  const SEARCH_MAX = 5;                  // results per group; keep typing to narrow down

  function searchIndex() {
    const out = [];
    const nm = (k) => (PEOPLE[k] ? PEOPLE[k].name : k || "");
    const add = (group, key, title, sub, more, go) => out.push({ group, key, title: String(title || ""), sub,
      t: fold(title), hay: fold([title, sub, more].join(" ")), go });
    TASKS.forEach((t) => add("Jobs", "task:" + (t.id || t.title), t.title,
      nm(t.who) + " \u00b7 " + (STATUS[t.status] ? STATUS[t.status].label : t.status) + (t.due ? " \u00b7 due " + pretty(t.due) : ""), t.note,
      () => { S.person = "all"; S.status = t.status === "done" ? "all" : "live"; $("task-filters").replaceChildren(); $("status-filters").replaceChildren(); setView("tasks"); }));
    DAYS.forEach((d) => d.items.forEach((i) => add("Updates", feedKey(d, i), String(i.text).replace(/\*\*/g, ""),
      nm(i.who) + " \u00b7 " + (d.date ? pretty(d.date) : d.label || ""), d.tag,
      () => { S.updPerson = "all"; $("upd-filters").replaceChildren(); setView("updates"); })));
    (MEETINGS || []).forEach((m) => add("Meetings", "meeting:" + m.id, m.title, m.date ? pretty(m.date) : "",
      [m.notes].concat(m.people.map(nm), m.decisions.map((x) => x.text)).join(" "), () => setView("calendar")));
    const gone = replaced();
    EVENTS.filter((e) => !gone.has(planKey(e))).forEach((e) => add("Events", "cal:" + e.date + "|" + e.title, e.title, pretty(e.date) + (e.state === "target" ? " \u00b7 target" : ""), e.sub,
      () => { const d = fromIso(e.date); if (d) { S.month = new Date(d.getFullYear(), d.getMonth(), 1); S.selected = e.date; } setView("calendar"); }));
    (EVDB || []).filter(evShown).forEach((e) => add("Events", e.date ? "cal:" + e.date + "|" + e.name : "countdown", e.name, (e.date ? pretty(e.date) : "") + (e.locked ? " \u00b7 locked in" : " \u00b7 target date"), [e.line, e.sub].join(" "),
      () => { const d = e.date && fromIso(e.date); if (d) { S.month = new Date(d.getFullYear(), d.getMonth(), 1); S.selected = e.date; } setView(d ? "calendar" : "updates"); }));
    (SPONSORS || []).forEach((x) => add("Sponsors", "sponsor:" + x.id, x.name,
      (STAGES_SP.find(([k]) => k === x.stage) || ["", x.stage])[1] + (x.owner ? " \u00b7 " + nm(x.owner) : ""),
      [x.contact, x.ask].concat(x.log.map((l) => l.text)).join(" "), () => setView("sponsors")));
    (LEDGER || []).forEach((m) => add("Money", "money:" + m.id, m.description,
      (m.kind === "in" ? "+ " : "\u2212 ") + fmtVnd(m.amount) + (m.date ? " \u00b7 " + pretty(m.date) : "") + " \u00b7 " + whoName(m.paidBy),
      [m.category, m.budgetLine, m.notes].join(" "),
      () => { S.moneyKind = m.kind; S.moneyShow = "all"; $("money-filters").replaceChildren(); setView("money"); }));
    (SALES || []).forEach((x) => add("Pre-orders", "sale:" + x.id, x.name, (x.date ? pretty(x.date) + " \u00b7 " : "") + (x.open ? "taking orders" : "closed"),
      [x.pickup, x.note].concat(x.items.map((it) => it.name)).join(" "), () => setView("money")));
    return out;
  }

  function runSearch(text) {
    const words = fold(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return searchIndex().map((r, i) => ({ r, i, hit: words.every((w) => r.hay.includes(w)),
        score: (r.t.startsWith(words[0]) ? 2 : 0) + (words.every((w) => r.t.includes(w)) ? 1 : 0) }))
      .filter((x) => x.hit)
      .sort((a, b) => SEARCH_GROUPS.indexOf(a.r.group) - SEARCH_GROUPS.indexOf(b.r.group) || b.score - a.score || a.i - b.i)
      .map((x) => x.r);
  }

  /* light the item up where it lives: open anything folded around it, bring it into view */
  function spotlight(key) {
    const find = () => document.querySelector('[data-sk="' + CSS.escape(key) + '"]') || (key === "countdown" && !$("countdown").hidden ? $("countdown") : null);
    let n = find();
    if (!n) { renderNow(); n = find(); }
    if (!n) { toast("Couldn\u2019t find that on the page \u2014 it may have just changed"); return; }
    const part = n.closest(".subview");
    if (part && part.hidden) showSub(part.closest("section").id.replace("view-", ""), part.dataset.sub);
    for (let d = n.closest("details"); d; d = d.parentElement ? d.parentElement.closest("details") : null) d.open = true;
    const still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    n.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    document.querySelectorAll(".sk-hit").forEach((x) => x.classList.remove("sk-hit"));   // only one lit at a time
    void n.offsetWidth;                  // restart the glow if it was already on
    n.classList.add("sk-hit");
    clearTimeout(spotlight.t);
    spotlight.t = setTimeout(() => n.classList.remove("sk-hit"), 2600);
  }

  (function search() {
    const q = $("q"), box = $("q-results");
    if (!q || !box) return;
    let results = [], active = -1;
    const shut = () => { box.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); active = -1; };
    const pick = (i) => {
      const opts = [...box.querySelectorAll(".q-item")];
      if (!opts.length) return;
      active = (i + opts.length) % opts.length;
      opts.forEach((o, j) => o.classList.toggle("active", j === active));
      q.setAttribute("aria-activedescendant", opts[active].id);
      opts[active].scrollIntoView({ block: "nearest" });
    };
    const go = (r) => {
      shut(); q.blur();
      SEARCH_FOCUS = r.key;
      r.go();
      spotlight(r.key);
    };
    function draw() {
      const text = q.value.trim();
      if (!SESSION || !text) { box.replaceChildren(); shut(); return; }
      results = runSearch(text);
      active = -1;
      const kids = [];
      let n = 0;
      SEARCH_GROUPS.forEach((g) => {
        const rows = results.filter((r) => r.group === g);
        if (!rows.length) return;
        kids.push(el("div", { class: "q-group", role: "group", "aria-label": g }, [
          el("div", { class: "q-gh", text: g + " \u00b7 " + rows.length }),
          ...rows.slice(0, SEARCH_MAX).map((r) => el("button", { class: "q-item", type: "button", role: "option", id: "q-opt-" + (n++),
            onclick: () => go(r) }, [el("span", { class: "q-t", text: r.title }), el("span", { class: "q-s", text: r.sub })])),
          rows.length > SEARCH_MAX ? el("div", { class: "q-more", text: "+ " + (rows.length - SEARCH_MAX) + " more \u2014 add a word to narrow it down" }) : null
        ]));
      });
      box.replaceChildren(...(kids.length ? kids : [el("div", { class: "q-none", text: "Nothing matches \u201c" + text + "\u201d." })]));
      box.setAttribute("role", "listbox");
      box.hidden = false;
      q.setAttribute("aria-expanded", "true");
    }
    q.addEventListener("input", draw);
    q.addEventListener("focus", () => { if (q.value.trim()) draw(); });
    q.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (box.hidden) draw(); pick(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); pick(active - 1); }
      else if (e.key === "Enter") {
        const opts = [...box.querySelectorAll(".q-item")];
        const o = opts[active >= 0 ? active : 0];
        if (o) { e.preventDefault(); o.click(); }
      } else if (e.key === "Escape") { e.preventDefault(); if (!box.hidden) shut(); else { q.value = ""; q.blur(); } }
    });
    // taps inside the results must not count as leaving the box
    box.addEventListener("mousedown", (e) => e.preventDefault());
    document.addEventListener("click", (e) => { if (!$("search").contains(e.target)) shut(); });
    // "/" from anywhere jumps to the search box - unless you're typing somewhere
    document.addEventListener("keydown", (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const a = document.activeElement;
      if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
      if (!SESSION || document.body.classList.contains("locked") || ($("money-sheet") && $("money-sheet").open)) return;
      e.preventDefault();
      q.focus(); q.select();
    });
  })();

  const fromLink = location.hash.slice(1);
  if (fromLink === "log") { setView("money"); pendingLog = true; openMoneySheet(); }
  else setView(VIEWS.includes(fromLink) ? fromLink : "me");   // home: your own jobs first
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (h === "log") { setView("money"); openMoneySheet(); return; }
    if (VIEWS.includes(h) && h !== S.view) setView(h);
  });
})();
