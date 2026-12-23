import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ProfilesDialog from './ProfilesDialog';

const registry = { open: 'profil-2', profiles: [{ id: 'profil-1', name: 'Pribadi' }, { id: 'profil-2', name: 'Usaha' }] };
const noop = async () => undefined;

describe('MW-329b: profiles dialog', () => {
  it('lists each profile, marks the open one and offers to open the others', () => {
    const html = renderToStaticMarkup(<ProfilesDialog registry={registry} onOpen={noop} onAdd={noop} onRename={noop} onClose={() => {}} />);
    expect(html).toContain('aria-label="Buka profil Pribadi"');
    expect(html).not.toContain('aria-label="Buka profil Usaha"');
    expect(html).toContain('Terbuka');
    expect(html).toContain('value="Usaha"');
    expect(html).toContain('Tambah profil');
    expect(html).toContain('hanya berisi profil yang terbuka');
  });

  it('says why profiles cannot change now and disables opening', () => {
    const html = renderToStaticMarkup(<ProfilesDialog registry={registry} blocked="Ada perubahan yang belum tersimpan." onOpen={noop} onAdd={noop} onRename={noop} onClose={() => {}} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Ada perubahan yang belum tersimpan.');
    expect(html).toMatch(/aria-label="Buka profil Pribadi" disabled=""/);
  });
});
