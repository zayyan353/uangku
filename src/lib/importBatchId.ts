import type { SourceDocument } from './sourceModel';

/**
 * Batch ids for new bank imports (MW-109a). The batch id is repeated in every
 * imported row (fact id `sf:<batch>:<n>`, entry id `entry:<sourceKey>:<batch>`
 * and `importBatch`), so a 36-character UUID cost about 108 characters per row.
 * Twelve base-36 characters carry about 62 bits of randomness, enough that two
 * imports on different devices practically never share one, and the id is
 * checked against the batches already stored before it is used.
 *
 * Only the id of a new import changes. Stored ids keep their old form and are
 * never rewritten; readers already accept any non-empty id text.
 */
export const IMPORT_BATCH_ID_LENGTH = 12;
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < count; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return bytes;
}

function shortId(random: (count: number) => Uint8Array): string {
  let id = '';
  while (id.length < IMPORT_BATCH_ID_LENGTH) {
    // 252 is the largest multiple of 36 below 256: rejecting higher bytes keeps every character equally likely.
    for (const byte of random(IMPORT_BATCH_ID_LENGTH * 2)) {
      if (byte < 252 && id.length < IMPORT_BATCH_ID_LENGTH) id += ALPHABET[byte % 36];
    }
  }
  return id;
}

/** Every batch id the stored document already uses, from statements, facts, entries and annotations. */
export function usedImportBatchIds(data: SourceDocument): Set<string> {
  const used = new Set<string>();
  for (const entry of data.state.entries) if (entry.importBatch) used.add(entry.importBatch);
  const m = data.metadata;
  if (!m) return used;
  for (const statement of m.statements) if (statement.id.startsWith('stmt:')) used.add(statement.id.slice(5));
  for (const fact of m.facts) {
    const match = /^sf:(.+):\d+$/.exec(fact.id);
    if (match) used.add(match[1]);
  }
  for (const baseline of m.baselines ?? []) if (baseline.id.startsWith('base:')) used.add(baseline.id.slice(5));
  for (const annotation of m.annotations ?? []) if (annotation.importBatch) used.add(annotation.importBatch);
  return used;
}

export function makeImportBatchId(data: SourceDocument, random: (count: number) => Uint8Array = randomBytes): string {
  const used = usedImportBatchIds(data);
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const id = shortId(random);
    if (!used.has(id)) return id;
  }
  throw new Error('ID impor baru tidak bisa dibuat. Coba baca ulang file.');
}
