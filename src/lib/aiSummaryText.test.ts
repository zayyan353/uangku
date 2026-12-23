import { describe, expect, it } from 'vitest';
import { AI_QUESTION_MAX, aiQuestionText, aiSummaryText } from './aiSummaryText';
import type { Entry } from './finance';
import { SOURCE_POLICY, type SourceDocument, type SourceFact } from './sourceModel';

/** Amounts in rupiah; the ledger keeps sen. */
function entry(id: string, amount: number, extra: Partial<Entry> = {}): Entry {
  return { id, date: '2026-10-05', amount: amount * 100, type: 'expense', walletId: 'a', note: '', category: 'Makan', ...extra };
}
function fact(id: string, description: string, signedAmount: number): SourceFact {
  return { id, walletId: 'a', currency: 'IDR', postedOn: '2026-10-05', signedAmount, balanceAfter: 0,
    description, fingerprintVersion: 'generic-v1', fingerprint: `f-${id}` };
}
/** Entries with bank wording get a synthetic fact; the rest are manual records. */
function data(entries: Entry[], wording: Record<string, string> = {}): SourceDocument {
  const byId = new Map(entries.map(row => [row.id, row]));
  const facts = Object.entries(wording).map(([id, text]) => fact(`fact-${id}`, text, -(byId.get(id)?.amount ?? 0)));
  return { app: 'uangku', version: 1, demo: false,
    state: { version: 1, entries, wallets: [
      { id: 'a', name: 'Bank Sintetis 1234567890', kind: 'bank', currency: 'IDR', openingBalance: 0 },
      { id: 'e', name: 'Dompet Digital Sintetis', kind: 'ewallet', currency: 'IDR', openingBalance: 0 },
      { id: 'cash', name: 'Kas', kind: 'cash', currency: 'IDR', openingBalance: 0 },
      { id: 'usd', name: 'Dolar', kind: 'bank', currency: 'USD', openingBalance: 0 },
    ] },
    metadata: { policy: SOURCE_POLICY, facts, statements: [], transfers: [],
      links: Object.keys(wording).map(id => ({ entryId: id, source: `fact-${id}` })) } };
}
const query = { currency: 'IDR' as const, month: '2026-10', today: '2026-11-03' };

describe('ringkasan untuk AI', () => {
  it('writes confirmed income, spending per category, net and budget status for every account of one currency', () => {
    const source = data([
      entry('salary', 5_000_000, { type: 'income', category: 'Pemasukan', walletId: 'e' }),
      entry('food', 1_350_000), entry('fee', 200_000, { category: 'Tagihan', fee: 650_000 }),
      entry('fun', 300_000, { category: 'Hiburan' }),
      entry('cash', 99_000, { walletId: 'cash' }), entry('usd', 77, { walletId: 'usd' }),
      entry('next', 50_000, { date: '2026-11-01' }), entry('check', -40_000, { type: 'unreviewed' }),
    ]);
    const text = aiSummaryText(source, { ...query, budgets: { Makan: 150_000_000, Hiburan: 25_000_000, Transport: 10_000_000 } });
    const lines = text.split('\n');
    expect(lines.slice(0, 3)).toEqual(['Ringkasan keuangan dari Uangku', 'Bulan: Oktober 2026 (1 Okt 2026 – 31 Okt 2026)',
      'Mata uang: IDR · semua rekening dan e-wallet, tanpa dompet tunai']);
    expect(lines).toContain('Pemasukan: Rp 5.000.000');
    expect(lines).toContain('Pengeluaran: Rp 1.856.500');
    expect(lines).toContain('Selisih: +Rp 3.143.500');
    const categories = lines.slice(lines.indexOf('Pengeluaran per kategori:') + 1, lines.indexOf('Pengeluaran per kategori:') + 6);
    expect(categories).toEqual([
      '- Makan: Rp 1.350.000 dari anggaran Rp 1.500.000 (sisa Rp 150.000, hampir habis)',
      '- Hiburan: Rp 300.000 dari anggaran Rp 250.000 (lewat Rp 50.000)',
      '- Tagihan: Rp 200.000',
      '- Biaya transfer: Rp 6.500',
      '- Transport: Rp 0 dari anggaran Rp 100.000 (sisa Rp 100.000)',
    ]);
    expect(lines).toContain('Anggaran bulanan: 1 lewat batas, 1 hampir habis (80% atau lebih), 1 aman.');
    // MW-306: the unconfirmed row in scope is counted; the next month's row is not.
    expect(lines[3]).toBe('Hanya transaksi terkonfirmasi. Pindah uang antar dompet sendiri tidak dihitung; 1 catatan yang masih "Perlu dicek" belum ikut, jadi angkanya bisa bertambah.');
    expect(text).not.toMatch(/Bank Sintetis|1234567890|Dompet Digital|Kas\b|99\.000|Rp 77/);
  });

  it('marks the running month, says when nothing is budgeted or spent, and refuses a month not yet started', () => {
    const text = aiSummaryText(data([]), { ...query, today: '2026-10-12' });
    expect(text).toContain('Bulan: Oktober 2026 (1 Okt 2026 – 12 Okt 2026, bulan berjalan)');
    expect(text).toContain('Pengeluaran per kategori:\n- belum ada');
    expect(text).toContain('Anggaran bulanan: belum diatur.');
    expect(text).toContain('Merchant teratas (dari keterangan bank):\n- belum ada');
    expect(text).toContain('Selisih: Rp 0');
    expect(text).toContain('tidak ada catatan yang masih "Perlu dicek".');
    expect(() => aiSummaryText(data([]), { ...query, today: '2026-09-30' })).toThrow(RangeError);
    const deficit = aiSummaryText(data([entry('food', 1_000)]), query);
    expect(deficit).toContain('Selisih: −Rp 1.000');
  });

  it('ranks merchants from bank wording only and writes every transfer to a person as "orang lain"', () => {
    const entries = [
      entry('pos-1', 40_000), entry('pos-2', 60_000), entry('food', 30_000),
      entry('rent', 900_000, { category: 'Sewa' }), entry('bca', 250_000, { category: 'Keluarga' }),
      entry('atm', 500_000, { category: 'Tarik tunai' }),
      entry('note-only', 700_000, { note: 'Bayar utang ke Andi Sintetis 08123456789' }),
      entry('pay-1', 800_000), entry('pay-2', 800_000), entry('pay-3', 800_000),
    ];
    const text = aiSummaryText(data(entries, {
      'pos-1': 'Transaksi POS · KEDAI CONTOH 24 · •••• •••• •••• 4321 · kartu digital •••• 4321',
      'pos-2': 'POS ALIŞVERİŞ KART NO: 1111 **** **** 1234 İŞYERİ: KEDAI CONTOH 24 MUTABAKAT: 998877',
      food: 'Pembayaran dengan Jago Pay · GoPay · 004 - GO-FOODWarung Contoh, Malang #F-0000000001',
      rent: 'Transfer Keluar · BUDI CONTOH SANT · BNI 0000000000',
      bca: 'TRSF E-BANKING DB 0310/FTSCY/WS95031 SITI SINTETIS',
      atm: 'ATM PARA ÇEKME KART NO: 1111 **** **** 1234',
      // Unrecognised wording that names a person is not a merchant.
      'pay-1': 'Pembayaran ke RINA SINTETIS',
      'pay-2': 'SWITCHING DB DEWI SINTETIS',
      'pay-3': 'ŞAHSA ÖDEME AYŞE SİNTETİK',
    }), query);
    expect(text).toContain([
      'Merchant teratas (dari keterangan bank):',
      '1. orang lain: Rp 1.150.000',
      '2. kedai contoh 24: Rp 100.000',
      '3. warung contoh malang: Rp 30.000',
    ].join('\n'));
    expect(text).not.toMatch(/budi|siti|andi|rina|dewi|ay[sş]e|0000000000|4321|1234|998877|0812|utang/i);
    expect(text).toContain('Transfer ke atau dari orang lain ditulis "orang lain"');
  });

  it('keeps each category on one bounded line', () => {
    const name = `Makan\nSiang${String.fromCharCode(0x2028)}${'x'.repeat(80)}`;
    const line = aiSummaryText(data([entry('a', 100, { category: name })]), query).split('\n')
      .find(row => row.startsWith('- Makan'))!;
    expect(line).toMatch(/^- Makan Siang x+…: Rp 100$/);
    expect(line.length).toBeLessThan(80);
  });

  it('only reads the ledger', () => {
    const source = data([entry('pos', 40_000)], { pos: 'Transaksi POS · KEDAI CONTOH · •••• 4321' });
    const before = structuredClone(source);
    aiSummaryText(source, { ...query, budgets: { Makan: 10 } });
    expect(source).toEqual(before);
  });
});

describe('MW-352a (idea 122): ask the AI about the numbers', () => {
  it('adds last month counted the same way, and tells the AI to explain only these numbers', () => {
    const lines = aiSummaryText(data([
      entry('oct', 100_000), entry('sep-in', 400_000, { type: 'income', category: 'Pemasukan', date: '2026-09-02' }),
      entry('sep-out', 150_000, { date: '2026-09-10' }), entry('sep-cash', 9_000, { date: '2026-09-11', walletId: 'cash' }),
    ]), query).split('\n');
    expect(lines).toContain('Bulan lalu (September 2026): pemasukan Rp 400.000 · pengeluaran Rp 150.000');
    expect(lines.indexOf('Bulan lalu (September 2026): pemasukan Rp 400.000 · pengeluaran Rp 150.000')).toBe(lines.findIndex(line => line.startsWith('Selisih: ')) + 1);
    expect(lines).toContain('Catatan untuk AI: semua angka di atas dihitung Uangku. Jelaskan dari angka ini saja. Jangan menghitung ulang atau menebak angka yang tidak ada di sini; kalau datanya tidak cukup, bilang saja.');
    expect(aiSummaryText(data([entry('oct', 100_000)]), query).split('\n')).toContain('Bulan lalu (September 2026): belum ada pemasukan atau pengeluaran tercatat.');
  });

  it('puts the question first as plain text, or leaves the summary as it is', () => {
    expect(aiQuestionText('Ringkasan', '  ')).toBe('Ringkasan');
    expect(aiQuestionText('Ringkasan', ' Kenapa\u0007 naik?\r\n\n\n\nTolong singkat ')).toBe('Pertanyaan saya: Kenapa naik?\n\nTolong singkat\n\nRingkasan');
    const long = aiQuestionText('R', 'x'.repeat(AI_QUESTION_MAX + 50));
    expect(long).toBe(`Pertanyaan saya: ${'x'.repeat(AI_QUESTION_MAX)}\n\nR`);
  });
});
