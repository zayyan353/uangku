import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ReceiptPhotosField from './ReceiptPhotosField';

const photo = (id: string, entryId = 'tx-1') => ({ id, entryId, type: 'image/jpeg' as const, data: '/9j/AAAAAAAA', width: 90, height: 120, addedOn: '2026-12-20' });
const render = (props: Partial<Parameters<typeof ReceiptPhotosField>[0]> = {}) => renderToStaticMarkup(<ReceiptPhotosField entryId="tx-1" rows={[]} ready error="" hidden={false}
  onAttach={async () => undefined} onRemove={async () => undefined} {...props} />);

describe('MW-345c receipt photos field', () => {
  it('offers a photo with the limit and the space used', () => {
    const html = render();
    expect(html).toContain('Tambah foto');
    expect(html).toContain('paling banyak 3 per transaksi');
    expect(html).toContain('Ruang foto terpakai 0,0 dari 24 MiB.');
    expect(html).not.toContain('disabled=""');
  });

  it('shows only this transaction’s photos as thumbnails, each with its own delete button', () => {
    const html = render({ rows: [photo('a'), photo('b'), photo('c', 'tx-2')] });
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html).toContain('src="data:image/jpeg;base64,/9j/AAAAAAAA"');
    expect(html).toContain('aria-label="Hapus foto 2"');
    expect(html).not.toContain('Hapus foto 3');
  });

  it('stops at three photos', () => {
    const html = render({ rows: [photo('a'), photo('b'), photo('c')] });
    expect(html).toContain('Sudah 3 foto, batasnya per transaksi.');
    expect(html).toMatch(/<button type="button" class="button secondary small" disabled="">/);
  });

  it('keeps the pictures out of sight in privacy mode', () => {
    const html = render({ rows: [photo('a')], hidden: true });
    expect(html).not.toContain('<img');
    expect(html).toContain('1 foto tersimpan. Matikan mode privasi untuk melihatnya.');
  });

  it('says why the photos cannot be read, and offers nothing to add', () => {
    const html = render({ error: 'Foto bukti di browser ini belum bisa dibaca.' });
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('Tambah foto');
  });
});
