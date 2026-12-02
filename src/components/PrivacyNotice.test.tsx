import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrivacyNotice, type AutoBackupPanel } from './PrivacyNotice';
import { autoBackupMessages, autoBackupOff } from '../lib/autoBackupFile';

describe('MW-100d privacy window', () => {
  const panel = (patch: Partial<AutoBackupPanel> = {}): AutoBackupPanel => ({
    state: autoBackupOff(), eligible: true, onChoose: () => undefined, onAllow: () => undefined, onRetry: () => undefined, onStop: () => undefined, ...patch,
  });
  const render = (autoBackup: AutoBackupPanel | null) => renderToStaticMarkup(<PrivacyNotice onClose={() => undefined} autoBackup={autoBackup} />);

  it('has no automatic backup section where the browser cannot offer it', () => {
    const html = render(null);
    expect(html).not.toContain('Cadangan otomatis');
    expect(html).toContain('Supaya tidak hilang');
  });

  it('offers the choice, and holds it back until own records are stored', () => {
    const html = render(panel());
    expect(html).toContain('data-testid="auto-backup" data-status="off"');
    expect(html).toContain('Pilih file cadangan otomatis</button>');
    expect(html).not.toContain('Hentikan cadangan otomatis');
    expect(html).not.toContain('disabled');
    const waiting = render(panel({ eligible: false }));
    expect(waiting).toContain('disabled=""');
    expect(waiting).toContain('Tersedia setelah catatanmu sendiri tersimpan di browser ini.');
  });

  it('shows the way out of each problem', () => {
    const ready = render(panel({ state: { ...autoBackupOff(), status: 'ready', fileName: 'a.json' } }));
    expect(ready).toContain('Cadangan otomatis: aktif.');
    expect(ready).toContain('Ganti file</button>');
    // Switching files opens the same save dialog, so the same warning about overwriting stays in view.
    expect(ready).toContain('pakai nama file baru');
    expect(ready).toContain('Hentikan cadangan otomatis</button>');
    const waiting = render(panel({ state: { ...autoBackupOff(), status: 'needs-permission', fileName: 'a.json' } }));
    expect(waiting).toContain('Izinkan menulis ke file</button>');
    const failed = render(panel({ state: { ...autoBackupOff(), status: 'failed', fileName: 'a.json', error: autoBackupMessages.write } }));
    expect(failed).toContain('Coba tulis lagi</button>');
    expect(failed).toContain('Cadangan otomatis: gagal.');
  });
});
