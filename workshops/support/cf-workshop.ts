// The real cloud function code (functions/components/workshop.js) in the test process, against the emulator, with WATI out
// of reach: the checkout's own axios.post is replaced BEFORE workshop.js is loaded, so no request can leave. The same way as
// workshop-enrol-email.spec.ts, which says why the emulator does not run these functions itself.
//
// The checkout: $CF_PATH, else the hub's `starlabs-cloud-function` (what CI clones). A case asks cfHas() for the change it
// needs and skips itself when the checkout predates it.
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { TEST_PROJECT_ID, assertWritable } = require('../../lib/test-project');

export const CF_ROOT = process.env.CF_PATH ? path.resolve(process.env.CF_PATH) : path.resolve(__dirname, '..', '..', 'starlabs-cloud-function');
const WORKSHOP_JS = path.join(CF_ROOT, 'functions', 'components', 'workshop.js');

export function cfHas(change: RegExp): boolean {
  try { return change.test(fs.readFileSync(WORKSHOP_JS, 'utf8')); } catch { return false; }
}

export interface WatiPost { url: string; body: any }
export interface CfWorkshop {
  workshop: any;
  /** Every WhatsApp the code tried to send. */
  posts: WatiPost[];
  /** What WATI answers; the default is "sent". */
  answer: (url: string) => any;
  /** Runs `job` with the code's log lines kept out of the report, and returns them. */
  quiet(job: () => Promise<unknown>): Promise<string[]>;
}

export const watiSent = (): any => ({ result: true, validWhatsAppNumber: true });

export function loadCfWorkshop(): CfWorkshop {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('emulator only: FIRESTORE_EMULATOR_HOST is not set');
  const project = process.env.TEST_PROJECT || TEST_PROJECT_ID;
  assertWritable(project);
  process.env.GCLOUD_PROJECT = project;                                     // service.js: production only for the production id
  const req = createRequire(WORKSHOP_JS);
  const axios = req('axios');
  const cf: CfWorkshop = {
    workshop: null, posts: [], answer: watiSent,
    async quiet(job) {
      const lines: string[] = [];
      const keep = { log: console.log, warn: console.warn, error: console.error };
      const grab = (...a: any[]) => { lines.push(a.map(x => { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch { return String(x); } }).join(' ')); };
      Object.assign(console, { log: grab, warn: grab, error: grab });
      try { await job(); } finally { Object.assign(console, keep); }
      return lines;
    },
  };
  axios.post = async (url: string, body: any) => { cf.posts.push({ url: String(url), body }); return { data: cf.answer(String(url)) }; };
  cf.workshop = req('./workshop.js');
  if (req('axios').post !== axios.post) throw new Error('the axios recorder is not the instance workshop.js uses');
  return cf;
}
