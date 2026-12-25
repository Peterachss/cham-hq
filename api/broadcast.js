/* ------------------------------------------------------------------ *
 * Chạm HQ - send a broadcast popup over HTTPS, protected by a passcode.
 *
 * This is a Vercel serverless function. GitHub Pages only serves files,
 * so this is the one piece that runs on a server: it lets something that
 * cannot sign in to the site (a script, or a Claude chat you text) send
 * the same popup the admin page sends.
 *
 * It writes to the same /broadcasts collection, so notify-popup.js on
 * every Chạm page shows the message straight away. It uses the Firebase
 * service account, which the rules do not apply to, so the passcode
 * check below is what keeps it safe. Use a long random passcode.
 *
 * Every request needs the passcode in a header:
 *     x-admin-passcode: <ADMIN_PASSCODE>
 *
 *   POST /api/broadcast   {"text": "Meeting moved to 5pm"}     send one
 *   POST /api/broadcast   {"text": "...", "push": false}       send, no phone notification
 *   POST /api/broadcast   {"action": "clear"}                  take it off everyone's screen
 *   GET  /api/broadcast                                        the last 5 messages
 *
 * Env vars (Vercel project, Settings, Environment Variables):
 *   ADMIN_PASSCODE            the passcode
 *   FIREBASE_SERVICE_ACCOUNT  the whole service account JSON, the same one
 *                             the GitHub Actions backup uses
 * ------------------------------------------------------------------ */
const crypto = require("node:crypto");
const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

const MAX = 300;   // the same limit as firestore.rules and the admin page

/* Connect once per warm server, not on every request. */
function db() {
  if (!getApps().length) {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    // Previews must never write to the live database.
    if (process.env.VERCEL_ENV !== "production" && sa.project_id !== "cham-hq-staging") {
      throw new Error("Preview deployments may only use the cham-hq-staging service account");
    }
    initializeApp({ credential: cert(sa) });
  }
  return getFirestore();
}

/* Compare the passcode without leaking how much of it matched.
   Hashing both first makes them the same length, which timingSafeEqual needs. */
function passcodeOk(given) {
  const want = process.env.ADMIN_PASSCODE || "";
  if (!want || typeof given !== "string" || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(want).digest();
  return crypto.timingSafeEqual(a, b);
}

/* Vercel usually parses JSON for us, but accept a raw string too. */
function bodyOf(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (e) { return {}; }
}

function iso(ts) {
  return ts && ts.toDate ? ts.toDate().toISOString() : null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  // Not set up yet: say exactly what is missing rather than failing.
  const missing = ["ADMIN_PASSCODE", "FIREBASE_SERVICE_ACCOUNT"].filter((k) => !process.env[k]);
  if (missing.length) {
    return res.status(503).json({ ok: false, error: "Not set up yet. Missing env vars: " + missing.join(", ") });
  }
  if (!passcodeOk(req.headers["x-admin-passcode"])) {
    return res.status(401).json({ ok: false, error: "Wrong or missing passcode (header x-admin-passcode)." });
  }

  const store = db();
  const col = store.collection("broadcasts");

  try {
    // GET: the last 5 messages, newest first
    if (req.method === "GET") {
      const snap = await col.orderBy("createdAt", "desc").limit(5).get();
      return res.status(200).json({
        ok: true,
        messages: snap.docs.map((d) => ({
          id: d.id, text: d.get("text"), created_at: iso(d.get("createdAt")), cleared: Boolean(d.get("cleared"))
        }))
      });
    }

    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ ok: false, error: "Use GET or POST." });
    }

    const body = bodyOf(req);

    // POST {"action": "clear"}: mark everything still showing as cleared. Nothing is deleted.
    if (body.action === "clear") {
      const showing = await col.where("cleared", "==", false).get();
      const batch = store.batch();
      showing.docs.forEach((d) => batch.update(d.ref, { cleared: true }));
      await batch.commit();
      return res.status(200).json({ ok: true, cleared: showing.size });
    }

    // POST {"text": "..."}: send a new message
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) return res.status(400).json({ ok: false, error: "Send JSON like {\"text\": \"your message\"}." });
    if (text.length > MAX) return res.status(400).json({ ok: false, error: `Keep it to ${MAX} characters (this is ${text.length}).` });

    // The popup and, unless push is false, a phone notification for members,
    // in one batch so they go together or not at all.
    const ref = col.doc();
    const batch = store.batch();
    batch.set(ref, { text, by: "", createdAt: FieldValue.serverTimestamp(), cleared: false });
    if (body.push !== false) {
      batch.set(store.collection("announcements").doc(), {
        text, by: "", byName: "Chạm HQ", status: "pending",
        createdBy: "api/broadcast", createdAt: FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
    const saved = await ref.get();
    return res.status(200).json({ ok: true, id: ref.id, text, created_at: iso(saved.get("createdAt")) });
  } catch (err) {
    console.error("broadcast failed", err);
    return res.status(500).json({ ok: false, error: "Could not reach the database. Check the Vercel logs." });
  }
};
