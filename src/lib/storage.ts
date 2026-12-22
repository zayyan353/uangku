import {
  buildDemoState,
  type Currency, type State, type Wallet, type WalletKind,
} from './finance';

export const STORAGE_KEY = 'uangku:v1';
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
/** Raw legacy pretty JSON has a separate bounded parsing budget. */
export const MAX_RESTORE_BYTES = 32 * 1024 * 1024;

import { sourceDocumentUsesMovement, sourceDocumentUsesCurrencyFeatures, sourceDocumentUsesSubcategories, sourceKeys, validateSourceDocument, type SourceDocument } from './sourceModel';
import { decodeSourceText, decodeSourceWire, SUBCATEGORY_SOURCE_CODEC, prepareSourceBackup } from './sourceCodec';
import { NewerVersionError, rejectNewerVersion } from './newerVersion';
import { utf8Bytes } from './jsonBudget';
export type StoredData = SourceDocument;

export interface StoredRead {
  data: StoredData;
  error: string | null;
  /** Exact bytes read with data, used for compare-and-save under a writer lock. */
  token: string | null;
  persisted: boolean;
  /** A blocked read must never trigger an automatic persistence write. */
  blocked: boolean;
  newerVersion?: true;
  /**
   * MW-111c: `token` is exactly the text serializeBackup(data) gives, so whoever holds this read may use the token
   * as that text instead of validating and packing the document again. Never set on a blocked read.
   */
  exact?: true;
}

export function createEmptyState(): State {
  const wallet = (id: string, name: string, currency: Currency, kind: WalletKind): Wallet => ({
    id, name, currency, kind, openingBalance: 0,
  });
  return {
    version: 1,
    wallets: [
      wallet('bca-idr', 'BCA', 'IDR', 'bank'),
      wallet('bca-digital-idr', 'BCA Digital', 'IDR', 'bank'),
      wallet('bri-idr', 'BRI', 'IDR', 'bank'),
      wallet('gopay-idr', 'GoPay', 'IDR', 'ewallet'),
      wallet('dana-idr', 'DANA', 'IDR', 'ewallet'),
      wallet('jago-idr', 'Bank Jago', 'IDR', 'bank'),
      wallet('seabank-idr', 'SeaBank', 'IDR', 'bank'),
      wallet('shopeepay-idr', 'ShopeePay', 'IDR', 'ewallet'),
      wallet('ziraat-try', 'Ziraat', 'TRY', 'bank'),
      wallet('papara-try', 'Papara', 'TRY', 'ewallet'),
    ],
    entries: [],
  };
}

export function makeDemoData(): StoredData {
  return { app: 'uangku', version: 1, demo: true, state: buildDemoState() };
}

/** Validate and detach every financial/source field; unsupported data fails closed. */
export function prepareBackup(value: unknown): {data:StoredData;raw:string} {
  const version=value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,'version')?.value:undefined;
  if(version===2)return prepareSourceBackup(decodeSourceWire(value));
  if(version===3)return prepareBackup(decodePlainMovement(value));
  if(value&&typeof value==='object'&&Object.hasOwn(value,'metadata'))return prepareSourceBackup(value);
  const data=validateSourceDocument(value);
  // MW-233a: sub-categories, like extra currencies, only travel in the source codec, so older Uangku versions refuse them as newer.
  if (sourceDocumentUsesCurrencyFeatures(data) || sourceDocumentUsesSubcategories(data)) return prepareSourceBackup({ ...data, metadata: { policy: 'unverified-unless-linked', facts: [], links: [], statements: [] } });
  return{data,raw:plainLedgerText(data)};
}
/** The stored text of a validated ledger without metadata, currency features or sub-categories. */
function plainLedgerText(data: StoredData): string {
  return JSON.stringify(sourceDocumentUsesMovement(data)?{...data,version:3}:data);
}
/** Version 3 is a plain ledger feature gate; semantic state remains version 1. */
function decodePlainMovement(value: unknown): StoredData {
  // Closed schema validation happens before projecting the internal version.
  const source = sourceKeys(value,['app','version','demo','state'],['app','version','demo','state'],'cadangan versi 3');
  if (source.version !== 3) throw new Error('Versi cadangan perpindahan belum didukung.');
  return validateSourceDocument({...source,version:1},{allowExtendedCurrencies:false,allowGenericFacts:false,allowCurrencyConfiguration:false,allowSubcategories:false});
}
/** Untrusted persisted/exported input: old formats never imply movement support. */
export function validateBackup(value: unknown): StoredData {
  const version=value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,'version')?.value:undefined;
  if (version === 2) return decodeSourceWire(value);
  if (version === 3) return decodePlainMovement(value);
  const data = validateSourceDocument(value,{allowMovement:false,allowWalletArchives:false,allowExtendedCurrencies:false,allowGenericFacts:false,allowCurrencyConfiguration:false,allowSubcategories:false});
  if (data.metadata) return prepareSourceBackup(data).data;
  return data;
}
/** A declared version from a Uangku ledger parsed from JSON. */
function assertLedgerVersion(value: unknown): void {
  if (value && typeof value === 'object' && 'app' in value && value.app === 'uangku' && 'version' in value) {
    rejectNewerVersion(value.version, 3);
    if (value.version === 2 && 'codec' in value && typeof value.codec === 'string') {
      const version = /^table-tuples-v([1-9]\d*)$/.exec(value.codec);
      if (version) rejectNewerVersion(Number(version[1]), Number(SUBCATEGORY_SOURCE_CODEC.split('-v')[1]));
    }
    if ((value.version === 1 || value.version === 3) && 'state' in value) {
      const state = value.state;
      if (state && typeof state === 'object' && 'version' in state) rejectNewerVersion(state.version, 1);
    }
  }
}

export function readLedgerEnvelope(value: unknown): StoredData {
  assertLedgerVersion(value);
  return validateBackup(value);
}

/**
 * MW-111c: readLedgerEnvelope(JSON.parse(text)), and whether `text` is exactly what serializeBackup gives for the result.
 * Version 2 gets the answer from the decoder at no extra cost; a plain ledger costs one JSON.stringify, far less than
 * the validation it can later save. Anything else, such as pretty-printed or reordered text, is not exact.
 */
export function readLedgerText(text: string): { data: StoredData; exact: boolean } {
  const value: unknown = JSON.parse(text);
  assertLedgerVersion(value);
  const version = value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, 'version')?.value : undefined;
  if (version === 2) return decodeSourceText(value, text);
  const data = validateBackup(value);
  return { data, exact: !data.metadata && !sourceDocumentUsesCurrencyFeatures(data) && !sourceDocumentUsesSubcategories(data) && plainLedgerText(data) === text };
}

function rawByteLength(raw: string): number {
  return raw.length > MAX_RESTORE_BYTES ? Infinity : utf8Bytes(raw);
}

/** Inspect only the version, within the same raw JSON budget as restoring a file. */
export function protectNewerLedger(raw: string | null, bytes = raw === null ? 0 : rawByteLength(raw)): void {
  if (raw === null || bytes > MAX_RESTORE_BYTES) return;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { return; } // Malformed JSON still uses the existing recovery path.
  assertLedgerVersion(parsed);
}

/** Persisted representation and export use exactly the same bounded format. */
export function serializeBackup(data: StoredData): string {
  return prepareBackup(data).raw;
}
export function parseBackupText(text: string): StoredData {
  if (new TextEncoder().encode(text).byteLength > MAX_RESTORE_BYTES) {
    throw new Error('Ukuran mentah file pemulihan maksimal 32 MiB; data logis tetap maksimal 8 MiB.');
  }
  return readLedgerEnvelope(JSON.parse(text));
}
export function readStored(): StoredRead {
  let text: string | null = null;
  try {
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function') throw new Error('Storage unavailable');
    text = storage.getItem(STORAGE_KEY);
  } catch {
    return {
      data: makeDemoData(), blocked: true, token: null, persisted: false,
      error: 'Penyimpanan browser tidak tersedia. Data asli belum bisa dibaca atau dicadangkan. Izinkan penyimpanan untuk situs ini, lalu muat catatan terbaru.',
    };
  }
  if (text === null) return { data: makeDemoData(), error: null, blocked: false, token: null, persisted: false };
  try {
    const bytes = rawByteLength(text);
    if (bytes > MAX_BACKUP_BYTES) {
      protectNewerLedger(text, bytes);
      throw new Error('Ukuran data tersimpan melebihi 8 MB.');
    }
    const { data, exact } = readLedgerText(text);
    return { data, error: null, blocked: false, token: text, persisted: true, ...(exact ? { exact: true as const } : {}) };
  } catch (error) {
    if (error instanceof NewerVersionError) {
      return { data: makeDemoData(), blocked: true, newerVersion: true, token: text, persisted: false, error: error.message };
    }
    const detail = error instanceof SyntaxError ? 'Format data tersimpan tidak terbaca.'
      : error instanceof Error ? error.message : 'Data tersimpan tidak valid.';
    return {
      data: makeDemoData(), blocked: true, token: text, persisted: false,
      error: `${detail} Data lama belum diubah. Pulihkan cadangan atau mulai ulang secara manual.`,
    };
  }
}
