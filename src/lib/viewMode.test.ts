import { describe, expect, it } from 'vitest';
import { overviewMode, parseStoredViewMode, serializeViewMode, validateViewMode } from './viewMode';

describe('MW-234a: view mode', () => {
  it('stores only the simple mode; the default removes the key', () => {
    expect(serializeViewMode({ overview: 'sederhana' })).toBe('{"overview":"sederhana"}');
    expect(serializeViewMode({ overview: 'lengkap' })).toBeNull();
    expect(serializeViewMode(null)).toBeNull();
  });

  it('reads a missing key as the full overview', () => {
    expect(parseStoredViewMode(null)).toBeNull();
    expect(overviewMode(null)).toBe('lengkap');
    expect(overviewMode(parseStoredViewMode('{"overview":"sederhana"}'))).toBe('sederhana');
  });

  it('refuses unknown or damaged values rather than dropping them', () => {
    for (const bad of [null, [], 'sederhana', {}, { overview: 'mini' }, { overview: 'sederhana', extra: 1 }]) expect(() => validateViewMode(bad)).toThrow();
    expect(() => parseStoredViewMode('{oops')).toThrow('tidak dapat dibaca');
    expect(() => parseStoredViewMode(`{"overview":"${'x'.repeat(300)}"}`)).toThrow('melewati batas');
  });
});
