import { describe, expect, it } from 'vitest';
import { typeHints } from './entryTypeLabels';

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
