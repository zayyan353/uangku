import { normalizeBankDescription } from './bankDescription';
import { explicitMerchant } from './bankEntryHints';

/** A comparison key for suggestions and reports. Bank descriptions and source IDs stay intact. */
export function merchantKey(description: string): string {
  const [operation, party, ...details] = description.split(' · ');
  const bankMerchant = explicitMerchant(description);
  let text = bankMerchant ?? description;
  if (!bankMerchant && /\b(?:isyeri|işyeri)\b/u.test(normalizeBankDescription(description))) return '';
  if (operation === 'Transaksi POS') text = party ?? '';
  if (operation === 'Pembayaran dengan Jago Pay') {
    if (normalizeBankDescription(party ?? '') === 'gopay') {
      const food = details.find(part => /\bgo-food/i.test(part));
      text = food?.replace(/^.*?\bgo-food\s*/i, '') ?? '';
    } else text = party ?? '';
  }

  // Strip the punctuation-dependent fields before the ordinary bank wording normalizer.
  text = text.replace(/#F-\d+\b/gi, ' ')
    .replace(/(?:[•*]{2,}\s*)+\d{2,4}\b/gu, ' ')
    .replace(/\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b/g, ' ')
    .replace(/\b\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\b/g, ' ')
    .replace(/\b\d{5,}\b/g, ' ');
  const key = normalizeBankDescription(text);
  return /\p{L}/u.test(key) ? key : '';
}

/** MW-328c: how a place is named on screen. A bank's card line ("... İŞYERİ: SHOP MUTABAKAT: 123") shows only the
 * shop, the part `merchantKey` groups by; any other note is shown as written. */
export function merchantName(description: string): string {
  const merchant = explicitMerchant(description);
  return merchant ? cleanCardMerchant(merchant) : description.trim();
}

const LEGAL_SUFFIX = /\s+(?:A\.?\s?[SŞ]\.?|LTD\.?(?:\s*[SŞ]T[İI]\.?)?|[SŞ]T[İI]\.?|T[İI]C\.?(?:\s*A\.?\s?[SŞ]\.?)?)$/iu;

/** MW-354a: a card terminal's shop field can carry a payment processor's short prefix ("PY/SHOP"), the branch after a
 * slash ("SHOP A.S/ M12-CENTER") and a company suffix ("A.S", "LTD STI"); only the shop's own name is shown. Each part is
 * dropped only when a name with letters is left, and the text is otherwise kept as the bank wrote it. */
function cleanCardMerchant(merchant: string): string {
  const named = (text: string) => /\p{L}{2,}/u.test(text);
  let name = merchant.trim().replace(/\s+/g, ' ');
  const prefix = name.match(/^[\p{Lu}\d]{1,4}\s*[/*]\s*(.+)$/u);
  if (prefix && named(prefix[1])) name = prefix[1];
  const branch = name.match(/^(.+?)\s*\/\s*(\S*\d\S*.*)$/u);
  if (branch && named(branch[1])) name = branch[1];
  const company = name.replace(LEGAL_SUFFIX, '').replace(/[\s,.;:/-]+$/u, '');
  return named(company) ? company : name;
}
