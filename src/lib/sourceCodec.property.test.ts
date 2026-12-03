import { test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { decodeSourceWire, encodeSourceWire } from './sourceCodec';
import { sourceDocumentArbitrary } from './testing/sourceDocumentArbitrary';
import { readLedgerText, serializeBackup, validateBackup } from './storage';

test.prop([sourceDocumentArbitrary])('source records survive compact encoding with and without a column default', data => {
  expect(decodeSourceWire(encodeSourceWire(data))).toEqual(data);

  // Notes start out identical. One exception moves the column out of the table defaults.
  const changed = structuredClone(data);
  changed.state.entries[0].note += ' (koreksi)';
  expect(decodeSourceWire(encodeSourceWire(changed))).toEqual(changed);
});

test.prop([sourceDocumentArbitrary])('MW-111c: the text a save writes reads back as exact, and the read packs to that same text', data => {
  const stored = serializeBackup(data);
  const read = readLedgerText(stored);
  expect(read.exact).toBe(true);
  expect(read.data).toEqual(validateBackup(JSON.parse(stored)));
  expect(serializeBackup(structuredClone(read.data))).toBe(stored);
  // Whitespace alone makes the stored bytes differ from a save, and the read says so.
  expect(readLedgerText(JSON.stringify(JSON.parse(stored), null, 1)).exact).toBe(false);
});
