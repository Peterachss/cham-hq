/* ------------------------------------------------------------------ *
 * Chạm HQ — Firebase settings
 *
 * Until this is filled in, the site runs exactly as it always has:
 * tasks come from data.json and nobody can sign in. Fill it in and the
 * sign-in bar, the tick-off buttons and the admin panel switch on.
 *
 * Where these values come from: SETUP-FIREBASE.md, step 3.
 * These are NOT secrets. Firebase web keys are meant to sit in public
 * code; what actually protects the data is firestore.rules.
 * ------------------------------------------------------------------ */
/* Production: the live site on GitHub Pages and the cham-hq Vercel production
   addresses. Everything else (Vercel branch previews, localhost) talks to the
   separate cham-hq-staging project, which only ever holds made-up records.
   Add ?env=staging to test the staging database from a live address. */
const CHAM_PROD_HOSTS = [
  "peterachss.github.io",
  "cham-hq.vercel.app",
  "cham-hq-pete-832a.vercel.app",
  "cham-hq-git-main-pete-832a.vercel.app"
];
const CHAM_FIREBASE_PROD = {
  apiKey:            "AIzaSyA3yfNRZTGzfDX1kUgtVl5N0fm76bdF-tw",
  authDomain:        "cham-hq.firebaseapp.com",
  projectId:         "cham-hq",
  storageBucket:     "cham-hq.firebasestorage.app",
  messagingSenderId: "120151131910",
  appId:             "1:120151131910:web:aeaf5e151b85bd8a654087"
};
const CHAM_FIREBASE_STAGING = {
  apiKey:            "AIzaSyCygpfpoJOX29EhPJRM-FDCsOnU_TfTxRE",
  authDomain:        "cham-hq-staging.firebaseapp.com",
  projectId:         "cham-hq-staging",
  storageBucket:     "cham-hq-staging.firebasestorage.app",
  messagingSenderId: "715962308931",
  appId:             "1:715962308931:web:e83fe2b1a182b91847f7f6"
};
window.CHAM_ENV = (function () {
  // Previews can never be switched to the live database, only the other way.
  if (new URLSearchParams(location.search).get("env") === "staging") return "staging";
  return CHAM_PROD_HOSTS.includes(location.hostname) ? "prod" : "staging";
})();
window.CHAM_FIREBASE = window.CHAM_ENV === "prod" ? CHAM_FIREBASE_PROD : CHAM_FIREBASE_STAGING;
if (window.CHAM_ENV === "staging") {
  document.addEventListener("DOMContentLoaded", function () {
    const b = document.createElement("div");
    b.textContent = "STAGING - test data only";
    b.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:99999;background:#b45309;color:#fff;font:600 12px system-ui;text-align:center;padding:4px";
    document.body.appendChild(b);
  });
}

/* Web Push. This is the PUBLIC half of the key pair and is meant to sit in
   public code - the private half lives only on the machine that sends. */
window.CHAM_PUSH_KEY = "BG_kIRIgIVQR86Ie8Dg2OgcqCv0Ld4ladif3WFRXY26aZdsyFfsnkcyD-IDhvRcmgl-C9WrHEey4zEVLSzycbG8";
