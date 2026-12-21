// For a moment the emulator refuses some of the app's own reads or writes, as production's rules can: production names
// every collection, the emulator's file (firestore.rules) allows everything. On 2026-12-21 the operator could not save a
// changed Communication Calendar block for exactly this reason, and no case could see it.
//
// EMULATOR ONLY. The admin SDK is not bound by rules, so seeds and oracles go on working. One worker per shard: no other
// case runs meanwhile. The hub's own firestore.rules is always put back.
import * as fs from 'fs';
import * as path from 'path';

const RULES_FILE = path.join(__dirname, '..', '..', 'firestore.rules');

async function putRules(content: string): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error('emulator only: FIRESTORE_EMULATOR_HOST is not set');
  const project = process.env.FIREBASE_PROJECT || 'starlabs-cicd';           // the app's project (lib/seed-common.js)
  const res = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }),
  });
  if (!res.ok) throw new Error(`the emulator refused the rules: ${res.status} ${(await res.text()).slice(0, 300)}`);
}

/** Runs `during` while the app may do only `allowed` ('read, create', 'read', 'write') in one collection; all others stay open. */
export async function withClientRule(collection: string, allowed: string, during: () => Promise<void>): Promise<void> {
  await putRules(`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /${collection}/{doc} { allow ${allowed}: if request.auth.uid != null; }
    match /{top}/{rest=**} { allow read, write: if top != '${collection}'; }
  }
}`);
  try {
    await during();
  } finally {
    await putRules(fs.readFileSync(RULES_FILE, 'utf8'));
  }
}
