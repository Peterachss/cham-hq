/* ------------------------------------------------------------------ *
 * Chạm HQ - admin/notify/: send a popup to everyone on every Chạm page.
 *
 * Sign in with your normal Chạm account. Only admins (admin: true on
 * your /members document: Peter, Bach, Thy) get the sender, and
 * firestore.rules refuse a broadcast from anyone else, so hiding the
 * form is only a courtesy.
 *
 * Sending writes one document to /broadcasts. notify-popup.js on every
 * page is listening and shows it within a second or two. With the box
 * ticked it also files an announcement, which the existing push sender
 * (scripts/announce.py, and push.py as backup) sends to members' phones.
 * ------------------------------------------------------------------ */
const CFG = window.CHAM_FIREBASE || {};
const $ = (id) => document.getElementById(id);

const V = "10.12.2";
const [{ initializeApp }, auth_, fs] = await Promise.all([
  import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
  import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
  import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
]);
const { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } = auth_;
const {
  getFirestore, collection, doc, getDoc, onSnapshot, query, orderBy, limit,
  writeBatch, serverTimestamp
} = fs;

// The main Firebase app, the same one live.js uses, so a sign-in on the
// HQ page carries over here and the other way round.
const app = initializeApp(CFG);
const auth = getAuth(app);
const db = getFirestore(app);

let me = null;          // { email, personKey, name } once an admin is signed in
let recent = [];        // the last 5 broadcasts, newest first
let stopList = null;    // stops listening to the list on sign-out

/* Show exactly one of the four panels. */
function showPanel(id) {
  for (const p of ["na-wait", "na-signin", "na-denied", "na-admin"]) $(p).hidden = p !== id;
}
function say(id, text, bad) {
  const n = $(id);
  n.textContent = text;
  n.classList.toggle("bad", Boolean(bad));
}

/* ------------------------------------------------------------------ *
 * Who is signed in
 * ------------------------------------------------------------------ */
onAuthStateChanged(auth, async (user) => {
  if (stopList) { stopList(); stopList = null; }
  me = null;
  if (!user) { showPanel("na-signin"); return; }

  const email = user.email.toLowerCase();
  let member = null;
  try {
    const snap = await getDoc(doc(db, "members", email));
    if (snap.exists()) member = snap.data();
  } catch (e) { /* not a member: the rules refuse the read */ }

  if (!member || member.admin !== true) {
    $("na-who").textContent = email;
    showPanel("na-denied");
    return;
  }
  me = { email, personKey: member.personKey || "", name: member.name || "" };
  $("na-me").textContent = email;
  showPanel("na-admin");
  listenToRecent();
});

$("na-signin").addEventListener("submit", async (e) => {
  e.preventDefault();
  say("na-signin-status", "Signing in\u2026");
  try {
    await signInWithEmailAndPassword(auth, $("na-email").value.trim(), $("na-pass").value);
    say("na-signin-status", "");
  } catch (err) {
    say("na-signin-status", "That email and password didn't work. Check them and try again.", true);
  }
});
$("na-out-1").addEventListener("click", () => signOut(auth));
$("na-out-2").addEventListener("click", () => signOut(auth));

/* ------------------------------------------------------------------ *
 * The last 5 messages, live
 * ------------------------------------------------------------------ */
function listenToRecent() {
  const q = query(collection(db, "broadcasts"), orderBy("createdAt", "desc"), limit(5));
  stopList = onSnapshot(q, (snap) => {
    recent = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
    drawList();
  }, (err) => say("na-status", "Couldn't load the last messages: " + err.message, true));
}

function drawList() {
  const list = $("na-list");
  list.replaceChildren();
  if (!recent.length) {
    const li = document.createElement("li");
    li.className = "m";
    li.textContent = "Nothing sent yet.";
    list.append(li);
  }
  recent.forEach((m, i) => {
    const li = document.createElement("li");
    const t = document.createElement("div");
    t.className = "t";
    t.textContent = m.text || "";
    const meta = document.createElement("div");
    meta.className = "m";
    const when = m.createdAt ? m.createdAt.toDate().toLocaleString("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    }) : "";
    meta.textContent = [when, m.by ? "from " + m.by : ""].filter(Boolean).join(" · ") + " · ";
    // Only the newest message is ever on screen, and only until it is cleared.
    const state = document.createElement("span");
    if (i === 0 && !m.cleared) { state.className = "on"; state.textContent = "Showing now"; }
    else state.textContent = m.cleared ? "Cleared" : "Replaced by a newer one";
    meta.append(state);
    li.append(t, meta);
    list.append(li);
  });
  // Clear only does something while a message is showing.
  $("na-clear").disabled = !recent.some((m) => !m.cleared);
}

/* ------------------------------------------------------------------ *
 * Send
 * ------------------------------------------------------------------ */
const box = $("na-text");
box.addEventListener("input", () => { $("na-count").textContent = box.value.length + " / 300"; });

$("na-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!me) return;
  const text = box.value.trim();
  if (!text) { say("na-status", "Type a message first.", true); return; }

  const send = $("na-send");
  send.disabled = true;
  say("na-status", "Sending\u2026");
  try {
    // One batch, so the popup and the phone notification go together or not at all.
    const batch = writeBatch(db);
    batch.set(doc(collection(db, "broadcasts")), {
      text, by: me.personKey, createdAt: serverTimestamp(), cleared: false
    });
    if ($("na-push").checked) {
      batch.set(doc(collection(db, "announcements")), {
        text, by: me.personKey, byName: me.name, status: "pending",
        createdBy: me.email, createdAt: serverTimestamp()
      });
    }
    await batch.commit();
    box.value = "";
    $("na-count").textContent = "0 / 300";
    say("na-status", "Sent. It is popping up on every Chạm page now.");
  } catch (err) {
    say("na-status", "Not sent: " + err.message, true);
  } finally {
    send.disabled = false;
  }
});

/* ------------------------------------------------------------------ *
 * Clear: mark every message still showing as cleared. Nothing is deleted.
 * ------------------------------------------------------------------ */
$("na-clear").addEventListener("click", async () => {
  const showing = recent.filter((m) => !m.cleared);
  if (!showing.length) return;
  try {
    const batch = writeBatch(db);
    showing.forEach((m) => batch.update(doc(db, "broadcasts", m.id), { cleared: true }));
    await batch.commit();
    say("na-status", "Cleared. Nobody sees a popup until you send a new one.");
  } catch (err) {
    say("na-status", "Couldn't clear: " + err.message, true);
  }
});
