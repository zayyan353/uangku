import { describe, expect, it } from 'vitest';
import { typeHints, entryFormSubtitle, entryNotePlaceholder } from './entryTypeLabels';

describe('typeHints', () => {
  it('describes a movement with own-account examples, never money sent to other people', () => {
    expect(typeHints.movement).toContain('bukan belanja maupun penghasilan');
    expect(typeHints.movement).toContain('isi saldo e-wallet');
    expect(typeHints.movement).toContain('rekeningmu sendiri');
    expect(typeHints.movement).not.toMatch(/orang lain/i);
  });

  it('keeps money received from others under income and gives every form mode a hint', () => {
    expect(typeHints.income).toContain('kiriman');
    for (const mode of ['expense', 'income', 'movement', 'transfer', 'adjustment'] as const) expect(typeHints[mode]).toMatch(/\.$/);
  });
});

// MW-286: the balance check speaks of the bank app, not of categories or lunch.
describe('entry form copy for a balance check', () => {
  it('has its own subtitle and note example', () => {
    expect(entryFormSubtitle('adjustment', false)).toBe('Buka aplikasi bank atau e-wallet, lalu ketik saldo yang terlihat di sana.');
    expect(entryNotePlaceholder('adjustment')).toBe('Contoh: cek saldo akhir bulan');
    expect(entryFormSubtitle('expense', false)).toBe('Catat secukupnya. Kategori bisa dibereskan nanti.');
    expect(entryNotePlaceholder('expense')).toBe('Contoh: makan siang, pembayaran tagihan…');
    expect(entryFormSubtitle('adjustment', true)).toMatch(/^Pilih jenis yang benar/);
  });
});
