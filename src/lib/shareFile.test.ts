import { describe, expect, it, vi } from 'vitest';
import { canShareBackupFiles, canShareFile, shareFile, textFile } from './shareFile';

const named = (name: string) => Object.assign(new Error(name), { name });
const file = () => textFile('{"synthetic":true}', 'uangku-lengkap-2026-10-31-1200.json')!;

describe('shareFile', () => {
  it('builds a JSON file with the given name and content', async () => {
    const built = file();
    expect(built.name).toBe('uangku-lengkap-2026-10-31-1200.json');
    expect(built.type).toBe('application/json');
    expect(await built.text()).toBe('{"synthetic":true}');
  });

  it('offers sharing only when the browser accepts this file', () => {
    const share = async () => {};
    expect(canShareFile(file(), undefined)).toBe(false);
    expect(canShareFile(file(), {})).toBe(false);
    expect(canShareFile(file(), { share })).toBe(false);
    expect(canShareFile(file(), { canShare: () => true })).toBe(false);
    expect(canShareFile(file(), { share, canShare: () => false })).toBe(false);
    expect(canShareFile(file(), { share, canShare: () => { throw new TypeError('synthetic'); } })).toBe(false);
    expect(canShareFile(null, { share, canShare: () => true })).toBe(false);
    expect(canShareFile(file(), { share, canShare: () => true })).toBe(true);
  });

  it('asks about a JSON file when probing for backups', () => {
    const canShare = vi.fn((data: { files: File[] }) => data.files.length === 1 && data.files[0].type === 'application/json' && data.files[0].name.endsWith('.json'));
    expect(canShareBackupFiles({ share: async () => {}, canShare })).toBe(true);
    expect(canShare).toHaveBeenCalledTimes(1);
    expect(canShareBackupFiles({ share: async () => {}, canShare: data => data.files[0].type.startsWith('image/') })).toBe(false);
  });

  it('hands exactly the file to the share sheet', async () => {
    const share = vi.fn(async (_data: { files: File[] }) => {});
    const shared = file();
    expect(await shareFile(shared, { share, canShare: () => true })).toBe('shared');
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0]).toEqual({ files: [shared] });
    expect(share.mock.calls[0][0].files[0]).toBe(shared);
  });

  it('tells a closed sheet, a missing tap and other refusals apart', async () => {
    const outcome = (reason: unknown) => shareFile(file(), { canShare: () => true, share: () => Promise.reject(reason) });
    expect(await outcome(named('AbortError'))).toBe('cancelled');
    expect(await outcome(named('NotAllowedError'))).toBe('needs-gesture');
    expect(await outcome(named('DataError'))).toBe('failed');
    expect(await outcome(null)).toBe('failed');
    expect(await outcome('synthetic')).toBe('failed');
  });

  it('does not call share when the browser refuses the file', async () => {
    const share = vi.fn(async () => {});
    expect(await shareFile(file(), { share, canShare: () => false })).toBe('failed');
    expect(await shareFile(file(), undefined)).toBe('failed');
    expect(share).not.toHaveBeenCalled();
  });
});
