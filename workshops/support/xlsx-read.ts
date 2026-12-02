// xlsx-read.ts — read the cells of a downloaded .xlsx, with no dependency (the hub has no xlsx library; xlsx-mini.ts
// only WRITES). Enough of Office Open XML for exports the app makes with SheetJS: the zip's central directory (stored
// or deflated entries), xl/workbook.xml + its rels for sheet names and order, xl/sharedStrings.xml, and each sheet's
// <c> cells — shared strings (t="s"), inline strings (t="inlineStr"), formula strings (t="str"), numbers and booleans.
// Returns every sheet as rows of strings, column A first; a missing cell is ''. Throws on anything it cannot read, so a
// broken file fails the spec with its own message instead of looking like an empty sheet.
import { inflateRawSync } from 'zlib';

/** Every entry of a zip, by name. */
function unzip(buf: Buffer): Map<string, Buffer> {
  // End of central directory: signature 0x06054b50, searched from the end (a comment may follow it).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('xlsx-read: not a zip (no end-of-central-directory record)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('xlsx-read: bad central directory entry');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    // The local header repeats name and extra lengths (they can differ from the central copy).
    const lName = buf.readUInt16LE(local + 26);
    const lExtra = buf.readUInt16LE(local + 28);
    const start = local + 30 + lName + lExtra;
    const raw = buf.subarray(start, start + size);
    if (method === 0) out.set(name, Buffer.from(raw));
    else if (method === 8) out.set(name, inflateRawSync(raw));
    else throw new Error(`xlsx-read: unsupported zip method ${method} for ${name}`);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const decode = (s: string): string => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');

/** The text of every <t> inside a fragment (rich text runs joined). */
const texts = (xml: string): string => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decode(m[1])).join('');

const colIndex = (ref: string): number => {
  const letters = (ref.match(/^[A-Z]+/) || [''])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Every sheet of the workbook, in workbook order: { name, rows } with rows of cell strings. */
export function readXlsx(buf: Buffer): { name: string; rows: string[][] }[] {
  const files = unzip(buf);
  const text = (name: string): string => {
    const f = files.get(name);
    if (!f) throw new Error(`xlsx-read: missing ${name}`);
    return f.toString('utf8');
  };
  const shared = files.has('xl/sharedStrings.xml')
    ? [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]))
    : [];
  const rels = new Map<string, string>();
  for (const m of text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1];
    const target = /Target="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) rels.set(id, target.replace(/^\/?xl\//, '').replace(/^\//, ''));
  }
  const sheets: { name: string; rows: string[][] }[] = [];
  for (const m of text('xl/workbook.xml').matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = decode(/name="([^"]*)"/.exec(m[0])?.[1] || '');
    const rid = /r:id="([^"]+)"/.exec(m[0])?.[1] || '';
    const target = rels.get(rid);
    if (!target) throw new Error(`xlsx-read: no target for sheet ${name}`);
    const xml = text(`xl/${target}`);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rowNo = Number(/\br="(\d+)"/.exec(r[0])?.[1] || rows.length + 1);
      const row: string[] = [];
      for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1] || '';
        const type = /\bt="([^"]+)"/.exec(attrs)?.[1] || 'n';
        const body = c[2] || '';
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        let value = '';
        if (type === 's') value = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') value = texts(body);
        else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
        else value = v === undefined ? '' : decode(v);
        const i = ref ? colIndex(ref) : row.length;
        while (row.length < i) row.push('');
        row[i] = value;
      }
      while (rows.length < rowNo - 1) rows.push([]);
      rows[rowNo - 1] = row;
    }
    sheets.push({ name, rows });
  }
  return sheets;
}
