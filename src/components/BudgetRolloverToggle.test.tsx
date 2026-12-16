import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BudgetRolloverToggle from './BudgetRolloverToggle';

describe('MW-192a: BudgetRolloverToggle', () => {
  const noop = async () => {};

  it('shows the stored choice and what it does for the currency', () => {
    const html = renderToStaticMarkup(<BudgetRolloverToggle currency="IDR" on error="" onChange={noop} />);
    expect(html).toContain('Sisa anggaran bulan lalu ikut ke bulan ini');
    expect(html).toContain('checked=""');
    expect(html).toContain('semua anggaran kategori IDR');
    expect(renderToStaticMarkup(<BudgetRolloverToggle currency="IDR" on={false} error="" onChange={noop} />)).not.toContain('checked=""');
  });

  it('locks the box and says why when the stored setting cannot be read', () => {
    const html = renderToStaticMarkup(<BudgetRolloverToggle currency="IDR" on={false} error="Tidak dapat dibaca." onChange={noop} />);
    expect(html).toContain('disabled=""');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Tidak dapat dibaca.');
  });
});
