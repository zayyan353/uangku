import { interpretBankDescription, normalizeBankDescription } from './bankDescription';
import { explicitMerchant } from './bankEntryHints';
import { indexBankWording } from './bankWording';
import { budgetProgress, categoryBudgetRows } from './budgets';
import { buildCashflowReport } from './cashflowReport';
import { needsEntryReview } from './reviewStatus';
import { formatDate, type Currency } from './finance';
import { monthLabel, previousMonth } from './historyView';
import { merchantKey } from './merchantKey';
import { formatMinorMoney } from './moneyFormatting';
import type { ReceiptSplits } from './receiptSplits';
import type { SourceDocument } from './sourceModel';
import { dailySpending } from './spendingCalendar';
import type { ReportExclusions } from './reportExclusions';

const OTHER_PERSON = 'orang lain';
const TOP_MERCHANTS = 5;
// Bank and e-wallet wording for sending money to a person; the name that follows is never shared.
const TRANSFER_WORDS = /\b(?:transfer|trsf|trf|tf|kirim|kiriman|bi fast|bifast|havale|eft|fast|virman|gelen|giden)\b/u;
// Wording whose second part names a shop. Any other unrecognised wording may name a person, so it is left out.
const MERCHANT_OPERATIONS = new Set(['Transaksi POS', 'Pembayaran dengan Jago Pay']);

export interface AiSummaryQuery {
  currency: Currency;
  /** `YYYY-MM`; the month must have started by `today`. */
  month: string;
  today: string;
  /** Monthly limits for this currency, in minor units. */
  budgets?: Readonly<Record<string, number>>;
  /** MW-253: receipt splits, so split lines count under their own categories as on the main report. */
  splits?: ReceiptSplits;
  /** MW-324b: rows the owner left out of reports, kept out here too. */
  excluded?: ReportExclusions;
}

function money(value: number, currency: Currency): string {
  return formatMinorMoney(value, currency, 'unicode').replace(/\s/gu, ' ');
}
function signed(value: number, currency: Currency): string {
  return `${value > 0 ? '+' : ''}${money(value, currency)}`;
}
/** One line of plain text: no control characters, no line breaks, bounded length. */
function label(text: string): string {
  const clean = text.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/gu, ' ').trim();
  return (clean.length > 60 ? `${clean.slice(0, 59)}…` : clean) || 'Tanpa nama';
}

/**
 * The merchant of one confirmed expense, from bank wording only. Free-text notes
 * are never read, transfers name no recipient, and cash or fee operations are not merchants.
 */
function merchantOf(description: string, amount: number): string {
  const operation = interpretBankDescription(description, { signedAmount: -amount });
  if (operation.kind === 'bank-transfer' || TRANSFER_WORDS.test(normalizeBankDescription(description))) return OTHER_PERSON;
  if (operation.kind !== 'none' && operation.kind !== 'card-purchase' && operation.kind !== 'online-purchase') return '';
  if (operation.kind === 'none' && !MERCHANT_OPERATIONS.has(description.split(' · ')[0]) && !explicitMerchant(description)) return '';
  return merchantKey(description);
}

/** MW-352a (idea 122): the numbers are Uangku's; the AI only explains them. */
const AI_NOTE = 'Catatan untuk AI: semua angka di atas dihitung Uangku. Jelaskan dari angka ini saja. Jangan menghitung ulang atau menebak angka yang tidak ada di sini; kalau datanya tidak cukup, bilang saja.';
export const AI_QUESTION_MAX = 500;

/**
 * MW-352a: the owner's own question above the summary, as plain text of at most AI_QUESTION_MAX characters.
 * Without a question the summary is copied as it is.
 */
export function aiQuestionText(summary: string, question: string): string {
  const clean = question.replace(/\r\n?/gu, '\n').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, character => character === '\n' ? '\n' : ' ')
    .replace(/[ \t]+/gu, ' ').replace(/\n{3,}/gu, '\n\n').trim().slice(0, AI_QUESTION_MAX).trim();
  return clean ? `Pertanyaan saya: ${clean}\n\n${summary}` : summary;
}

/**
 * A short plain-text summary of one month in one currency, for the owner to paste
 * into an AI chat. Same scope as the budgets: every non-cash wallet of the currency,
 * confirmed income and spending only. No account or card numbers, notes, or names of people.
 */
export function aiSummaryText(data: SourceDocument, query: AiSummaryQuery): string {
  const { currency, month, today, splits, excluded } = query;
  const report = buildCashflowReport(data, { currency, month, today, period: 'month', splits, excluded });
  if (report.notStarted || report.periodStart === null) throw new RangeError('Bulan ringkasan belum dimulai.');

  // MW-306: say how many records wait, so the reader knows the totals may still grow.
  const scope = new Set(report.scopeWalletIds), start = report.periodStart, end = report.periodEnd;
  const unchecked = data.state.entries.filter(entry => scope.has(entry.walletId) && entry.date >= start && entry.date <= end
    && needsEntryReview(entry, 'type')).length;
  const lines = [
    'Ringkasan keuangan dari Uangku',
    `Bulan: ${monthLabel(month)} (${formatDate(report.periodStart)} – ${formatDate(report.periodEnd)}${today.slice(0, 7) === month ? ', bulan berjalan' : ''})`,
    `Mata uang: ${currency} · semua rekening dan e-wallet, tanpa dompet tunai`,
    `Hanya transaksi terkonfirmasi. Pindah uang antar dompet sendiri tidak dihitung; ${unchecked
      ? `${unchecked} catatan yang masih "Perlu dicek" belum ikut, jadi angkanya bisa bertambah.`
      : 'tidak ada catatan yang masih "Perlu dicek".'}`,
    '',
    `Pemasukan: ${money(report.incomeTotal, currency)}`,
    `Pengeluaran: ${money(report.categoryExpenseTotal, currency)}`,
    `Selisih: ${signed(report.incomeTotal - report.categoryExpenseTotal, currency)}`,
    '',
  ];
  // MW-352a (idea 122): last month's totals, counted the same way, so a question about a change needs no guess.
  const before = previousMonth(month);
  if (before) {
    const last = buildCashflowReport(data, { currency, month: before, today, period: 'month', splits, excluded });
    const empty = !last.incomeTotal && !last.categoryExpenseTotal;
    lines.splice(lines.length - 1, 0, `Bulan lalu (${monthLabel(before)}): ${empty ? 'belum ada pemasukan atau pengeluaran tercatat.'
      : `pemasukan ${money(last.incomeTotal, currency)} · pengeluaran ${money(last.categoryExpenseTotal, currency)}`}`);
  }
  if (report.excludedExpense > 0 || report.excludedIncome > 0) {
    const parts = [report.excludedExpense > 0 ? `pengeluaran ${money(report.excludedExpense, currency)}` : '',
      report.excludedIncome > 0 ? `pemasukan ${money(report.excludedIncome, currency)}` : ''].filter(Boolean);
    lines.splice(lines.length - 1, 0, `Dikecualikan dari laporan oleh pemilik, jadi tidak ikut di atas: ${parts.join(' · ')}.`);
  }

  const budgets = query.budgets && Object.keys(query.budgets).length ? query.budgets : undefined;
  const { rows } = categoryBudgetRows(report.categoryTotals, budgets, Infinity);
  const counts = { over: 0, near: 0, safe: 0 };
  lines.push('Pengeluaran per kategori:');
  if (!rows.length) lines.push('- belum ada');
  for (const row of rows) {
    let line = `- ${label(row.name)}: ${money(row.spent, currency)}`;
    if (row.limit !== undefined) {
      const { status } = budgetProgress(row.spent, row.limit, month, today);
      counts[status]++;
      const state = status === 'over' ? `lewat ${money(row.spent - row.limit, currency)}`
        : `sisa ${money(row.limit - row.spent, currency)}${status === 'near' ? ', hampir habis' : ''}`;
      line += ` dari anggaran ${money(row.limit, currency)} (${state})`;
    }
    lines.push(line);
  }
  lines.push('', budgets
    ? `Anggaran bulanan: ${counts.over} lewat batas, ${counts.near} hampir habis (80% atau lebih), ${counts.safe} aman.`
    : 'Anggaran bulanan: belum diatur.');

  const wording = indexBankWording(data);
  const entries = new Map(data.state.entries.map(entry => [entry.id, entry]));
  const merchants = new Map<string, number>();
  for (const day of dailySpending(data, currency, report.periodStart, report.periodEnd, excluded).values()) {
    for (const id of day.entryIds) {
      const entry = entries.get(id)!, description = wording.get(id)?.description;
      if (entry.type !== 'expense' || !description) continue;
      const name = merchantOf(description, entry.amount);
      const total = (merchants.get(name) ?? 0) + entry.amount;
      if (!Number.isSafeInteger(total)) throw new RangeError('Total merchant melewati batas nominal aman.');
      if (name) merchants.set(name, total);
    }
  }
  const top = [...merchants].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, TOP_MERCHANTS);
  lines.push('', 'Merchant teratas (dari keterangan bank):');
  if (!top.length) lines.push('- belum ada');
  top.forEach(([name, total], index) => lines.push(`${index + 1}. ${label(name)}: ${money(total, currency)}`));
  lines.push('', AI_NOTE);
  lines.push('', `Privasi: tanpa nomor rekening, nomor kartu, catatan pribadi, atau nama orang. Transfer ke atau dari orang lain ditulis "${OTHER_PERSON}".`);
  return lines.join('\n');
}
