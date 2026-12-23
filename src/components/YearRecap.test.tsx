import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import YearRecap from './YearRecap';
import type { SourceDocument } from '../lib/sourceModel';

describe('MW-315 year recap entry', () => {
  it('sits in its own small card with a line on what it opens', () => {
    const html = renderToStaticMarkup(<YearRecap data={{} as SourceDocument} currency="IDR" today="2026-12-23" />);
    expect(html).toContain('<section class="panel export-strip recap-entry" data-testid="recap-entry" aria-label="Rekap tahunan">');
    expect(html).toContain('<strong>Setahun uangmu</strong>');
    expect(html).toContain('Rekap 2026</button>');
  });
});
