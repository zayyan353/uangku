import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { makeDemoData } from '../lib/storage';
import StartOwnModal from './StartOwnModal';

vi.mock('./PrivacyAmounts', () => ({ usePrivacyAmounts: () => ({ hidden: false }), maskedMoney: () => '•••' }));

describe('MW-338b: StartOwnModal', () => {
  it('offers a ready-made category pack, with none chosen at first', () => {
    const html = renderToStaticMarkup(<StartOwnModal data={makeDemoData()} persisted={false} busy={false} onClose={() => undefined} onCarry={() => undefined} onEmpty={() => undefined} />);
    expect(html).toContain('Paket kategori siap pakai');
    expect(html).toContain('<option value="" selected="">Tanpa paket</option><option value="pelajar">Pelajar</option><option value="pekerja">Pekerja</option><option value="perantau">Perantau</option>');
    expect(html).toContain('Kategori bawaan tetap ada. Paket bisa ditambah nanti di Kelola kategori.');
  });
});
