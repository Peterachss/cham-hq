/* ------------------------------------------------------------------ *
 * Chạm - the live broadcast popup.
 *
 * Every Chạm page loads this one file (index.html, order.html and the
 * admin page). It listens to the newest message in the public
 * "broadcasts" collection in Firestore and shows it in a small popup:
 *
 *   - straight away, to anyone who has a page open when it is sent
 *     (Firestore pushes the change to the page, so there is no polling)
 *   - once, to anyone who opens a page later
 *
 * Each visitor sees a message only once: when they close it, its id is
 * saved in localStorage. An admin sends and clears messages on
 * admin/notify/. Who may write is decided by firestore.rules, not here.
 *
 * This file never breaks the page it sits on: if Firebase is not set up,
 * or the database says no, it simply shows nothing.
 * ------------------------------------------------------------------ */
const CFG = window.CHAM_FIREBASE || {};
const SEEN_KEY = "cham-broadcast-seen";   // localStorage: id of the last message this visitor closed

if (CFG.apiKey && CFG.projectId) {
  try {
    await start();
  } catch (e) {
    console.warn("Chạm: broadcast popup is off", e);
  }
}

async function start() {
  // The same Firebase version the rest of the site loads, so the browser reuses its copy.
  const V = "10.12.2";
  const [appMod, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const { initializeApp, getApps } = appMod;
  const { getFirestore, collection, query, orderBy, limit, onSnapshot } = fs;

  // A separate, named Firebase app, so this never clashes with the sign-in
  // and saved-copy setup that live.js does on the main one.
  const NAME = "cham-broadcast";
  const app = getApps().find((a) => a.name === NAME) || initializeApp(CFG, NAME);
  const db = getFirestore(app);

  addStyles();
  const ui = buildPopup();

  // Only the single newest message matters. If an admin has cleared it,
  // nobody is shown anything until the next one is sent.
  const newest = query(collection(db, "broadcasts"), orderBy("createdAt", "desc"), limit(1));
  onSnapshot(newest, (snap) => {
    const d = snap.docs[0];
    if (!d) { ui.hide(false); return; }
    const m = d.data({ serverTimestamps: "estimate" });
    if (m.cleared) { ui.hide(false); return; }       // cleared: close it for everyone right away
    if (readSeen() === d.id) return;                 // this visitor already closed this one
    ui.show(d.id, String(m.text || ""), m.createdAt ? m.createdAt.toDate() : new Date());
  }, (err) => console.warn("Chạm: could not listen for broadcasts", err));
}

/* localStorage can be switched off (some private windows), so guard it. */
function readSeen() {
  try { return localStorage.getItem(SEEN_KEY); } catch (e) { return null; }
}
function writeSeen(id) {
  try { localStorage.setItem(SEEN_KEY, id); } catch (e) { /* nothing to do */ }
}

/* ------------------------------------------------------------------ *
 * The popup itself. Built once, filled in whenever a message arrives.
 * ------------------------------------------------------------------ */
function buildPopup() {
  // The live region is always on the page, so screen readers announce
  // whatever is put into it, even when the popup is not focused.
  const live = document.createElement("div");
  live.className = "cn-live";
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");

  const box = document.createElement("section");
  box.className = "cn-pop";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "cn-title");
  box.setAttribute("aria-describedby", "cn-text");
  box.hidden = true;

  const head = document.createElement("div");
  head.className = "cn-head";
  const title = document.createElement("h2");
  title.id = "cn-title";
  title.className = "cn-title";
  title.textContent = "Message from Chạm";
  const time = document.createElement("time");
  time.className = "cn-time";
  head.append(title, time);

  const text = document.createElement("p");
  text.id = "cn-text";
  text.className = "cn-text";

  const close = document.createElement("button");
  close.type = "button";
  close.className = "cn-close";
  close.textContent = "Close";

  box.append(head, text, close);
  live.append(box);
  document.body.append(live);

  let currentId = null;
  let returnFocus = null;   // where focus was before the popup took it

  function show(id, message, when) {
    currentId = id;
    text.textContent = message;
    time.dateTime = when.toISOString();
    time.textContent = when.toLocaleString("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    });
    box.hidden = false;
    // Only take focus if the visitor is not in the middle of something,
    // such as typing an order. Otherwise the live region still reads it out.
    const active = document.activeElement;
    if (!active || active === document.body) {
      returnFocus = active;
      close.focus();
    }
  }

  // closedByVisitor: true when they pressed Close or Esc, so it is
  // remembered; false when an admin cleared it, so nothing is saved.
  function hide(closedByVisitor) {
    if (box.hidden) return;
    if (closedByVisitor && currentId) writeSeen(currentId);
    const hadFocus = box.contains(document.activeElement);
    box.hidden = true;
    text.textContent = "";
    if (hadFocus && returnFocus && document.contains(returnFocus)) returnFocus.focus();
    returnFocus = null;
  }

  close.addEventListener("click", () => hide(true));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !box.hidden) hide(true);
  });

  return { show, hide };
}

/* ------------------------------------------------------------------ *
 * Styling. Uses the site's own colours and font from styles.css, with
 * the same values written out as fallbacks for a page that lacks them.
 * ------------------------------------------------------------------ */
function addStyles() {
  if (document.getElementById("cn-styles")) return;
  const s = document.createElement("style");
  s.id = "cn-styles";
  s.textContent = `
    .cn-pop {
      position: fixed; z-index: 1000; right: 16px; bottom: 16px;
      width: min(380px, calc(100vw - 32px));
      background: var(--card, #142019); color: var(--ink, #e8eee9);
      border: 1px solid var(--line, #23322c); border-left: 4px solid var(--jade, #4bb096);
      border-radius: var(--radius, 14px);
      box-shadow: var(--float, 0 12px 32px rgba(0,0,0,.45));
      font-family: var(--sans, "Be Vietnam Pro", system-ui, sans-serif);
      padding: 14px 16px 12px;
      animation: cn-in .18s ease-out;
    }
    .cn-pop[hidden] { display: none; }
    .cn-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 6px; }
    .cn-title { margin: 0 auto 0 0; font-size: 14px; font-weight: 600; color: var(--jade, #4bb096); }
    .cn-time { font-size: 12px; color: var(--muted, #93a39c); white-space: nowrap; }
    .cn-text { margin: 0 0 12px; font-size: 15px; line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }
    .cn-close {
      appearance: none; cursor: pointer; font: inherit; font-size: 13px; font-weight: 600;
      background: var(--jade, #4bb096); color: var(--on-accent, #06110d);
      border: 1px solid var(--jade, #4bb096); border-radius: 8px; padding: 6px 14px;
    }
    .cn-close:focus-visible { outline: 2px solid var(--ink, #e8eee9); outline-offset: 2px; }
    @keyframes cn-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .cn-pop { animation: none; } }
  `;
  document.head.append(s);
}
