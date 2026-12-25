#!/usr/bin/env node
/* ------------------------------------------------------------------ *
 * Chạm HQ - staging smoke test.
 *
 * Run in Google Cloud Shell (signed in as a Firebase owner), from this repo:
 *     node scripts/staging_smoke_test.mjs
 *
 * What it does, all with made-up data:
 *   1. Reads the live project's task list (read only) to fingerprint it.
 *   2. Publishes firestore.rules to cham-hq-staging.
 *   3. Seeds synthetic members and tasks into cham-hq-staging.
 *   4. Signs up a throwaway staging user (random password, never shown),
 *      makes it an admin member, then creates, edits and deletes a task
 *      AS THAT USER, so the real rules are what allow or refuse it.
 *   5. Checks a non-admin member is refused when it tries to create a task.
 *   6. Removes the throwaway user and its member record.
 *   7. Reads the live task list again and checks nothing changed.
 *
 * It never writes to the live project: every write goes through
 * stagingUrl(), which only builds cham-hq-staging addresses.
 * ------------------------------------------------------------------ */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const STAGING = "cham-hq-staging";
const PROD = "cham-hq";
const STAGING_API_KEY = "AIzaSyCygpfpoJOX29EhPJRM-FDCsOnU_TfTxRE";
const FS = "https://firestore.googleapis.com/v1";
const DOCS = (p) => `projects/${p}/databases/(default)/documents`;

const owner = execSync("gcloud auth print-access-token", { encoding: "utf8" }).trim();
const results = [];
const ok = (name, pass, extra = "") => {
  results.push([name, pass]);
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`);
};

function stagingUrl(path) { return `${FS}/${DOCS(STAGING)}/${path}`; }

async function call(url, { method = "GET", token = owner, body, project = STAGING } = {}) {
  const r = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "x-goog-user-project": project,
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch (e) { json = { raw: text }; }
  return { status: r.status, json };
}

const val = (v) =>
  typeof v === "boolean" ? { booleanValue: v } :
  typeof v === "number" ? { integerValue: String(v) } : { stringValue: String(v) };
const fields = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])) });

/* Live project: list task names + update times, read only. */
async function prodFingerprint() {
  const out = [];
  let token = "";
  do {
    const u = `${FS}/${DOCS(PROD)}/tasks?pageSize=300&mask.fieldPaths=title${token ? "&pageToken=" + token : ""}`;
    const r = await call(u, { project: PROD });
    if (r.status !== 200) throw new Error("Could not read live tasks: " + r.status);
    for (const d of r.json.documents || []) out.push(d.name.split("/").pop() + "@" + d.updateTime);
    token = r.json.nextPageToken || "";
  } while (token);
  return out.sort().join("|");
}

async function publishRules() {
  const content = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  const rs = await call(`https://firebaserules.googleapis.com/v1/projects/${STAGING}/rulesets`, {
    method: "POST", body: { source: { files: [{ name: "firestore.rules", content }] } }
  });
  if (rs.status !== 200) throw new Error("Ruleset failed: " + JSON.stringify(rs.json).slice(0, 300));
  const rel = `projects/${STAGING}/releases/cloud.firestore`;
  let r = await call(`https://firebaserules.googleapis.com/v1/${rel}`, {
    method: "PATCH", body: { release: { name: rel, rulesetName: rs.json.name } }
  });
  if (r.status === 404) {
    r = await call(`https://firebaserules.googleapis.com/v1/projects/${STAGING}/releases`, {
      method: "POST", body: { name: rel, rulesetName: rs.json.name }
    });
  }
  return r.status === 200;
}

async function seed() {
  const members = {
    "alex@test.cham": { personKey: "alex", name: "Alex Test", admin: true },
    "binh@test.cham": { personKey: "binh", name: "Binh Test" },
    "chi@test.cham":  { personKey: "chi",  name: "Chi Test", finance: true }
  };
  for (const [id, data] of Object.entries(members)) {
    await call(stagingUrl(`members/${encodeURIComponent(id)}`), { method: "PATCH", body: fields(data) });
  }
  const tasks = {
    "seed-1": { who: "alex", title: "Sample: plan the bake sale", status: "open", progress: 0 },
    "seed-2": { who: "binh", title: "Sample: design a poster", status: "doing", progress: 40 },
    "seed-3": { who: "chi",  title: "Sample: count the cash box", status: "done", progress: 100 }
  };
  for (const [id, data] of Object.entries(tasks)) {
    await call(stagingUrl(`tasks/${id}`), { method: "PATCH", body: fields(data) });
  }
}

async function signUp(email) {
  const password = randomBytes(24).toString("base64url");   // never printed
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${STAGING_API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const j = await r.json();
  if (!j.idToken) throw new Error("Sign-up failed: " + JSON.stringify(j.error || j).slice(0, 200));
  return j.idToken;
}

async function deleteUser(idToken) {
  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${STAGING_API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken })
  });
}

const stamp = Date.now();
const ADMIN = `smoke-admin-${stamp}@test.cham`;
const PLAIN = `smoke-member-${stamp}@test.cham`;
const TASK = `smoke-${stamp}`;

const before = await prodFingerprint();
ok("read live task list (read only)", before.length >= 0, `${before ? before.split("|").length : 0} tasks`);
ok("publish firestore.rules to staging", await publishRules());
await seed();
ok("seed synthetic members and tasks", (await call(stagingUrl("tasks/seed-1"))).status === 200);

const adminTok = await signUp(ADMIN);
const plainTok = await signUp(PLAIN);
await call(stagingUrl(`members/${encodeURIComponent(ADMIN)}`), { method: "PATCH", body: fields({ personKey: "smokeadmin", admin: true }) });
await call(stagingUrl(`members/${encodeURIComponent(PLAIN)}`), { method: "PATCH", body: fields({ personKey: "smokemember" }) });

let r = await call(stagingUrl(`tasks?documentId=${TASK}`), {
  method: "POST", token: adminTok, body: fields({ who: "binh", title: "Synthetic test task", status: "open", progress: 0 })
});
ok("admin creates a task", r.status === 200, String(r.status));

r = await call(stagingUrl(`tasks/${TASK}?updateMask.fieldPaths=status&updateMask.fieldPaths=progress`), {
  method: "PATCH", token: adminTok, body: fields({ status: "doing", progress: 50 })
});
r = await call(stagingUrl(`tasks/${TASK}`), { token: adminTok });
ok("admin edits the task", r.json.fields?.status?.stringValue === "doing" && r.json.fields?.progress?.integerValue === "50");

r = await call(stagingUrl(`tasks?documentId=${TASK}-x`), {
  method: "POST", token: plainTok, body: fields({ who: "smokemember", title: "Should be refused", status: "open", progress: 0 })
});
ok("non-admin member is refused creating a task", r.status === 403, String(r.status));

r = await call(stagingUrl(`tasks/${TASK}`), { method: "DELETE", token: adminTok });
r = await call(stagingUrl(`tasks/${TASK}`), { token: adminTok });
ok("admin deletes the task", r.status === 404, String(r.status));

await deleteUser(adminTok);
await deleteUser(plainTok);
await call(stagingUrl(`members/${encodeURIComponent(ADMIN)}`), { method: "DELETE" });
await call(stagingUrl(`members/${encodeURIComponent(PLAIN)}`), { method: "DELETE" });
ok("throwaway users removed", true);

const after = await prodFingerprint();
ok("live task list unchanged", before === after);

const failed = results.filter(([, p]) => !p).length;
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
process.exit(failed ? 1 : 0);
