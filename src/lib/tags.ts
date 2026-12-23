/**
 * MW-322 (ide 36): tag bebas. Tag ditulis di keterangan sebagai #kata, mis. "Makan malam #bali".
 * Tidak ada kolom baru: tag dibaca dari keterangan, jadi ikut cadangan dan impor apa adanya.
 */

/** "#" di awal kata, lalu huruf, angka, garis bawah, atau tanda hubung, dengan setidaknya satu huruf. */
const TAG = /(?<![\p{L}\p{N}_&#/])#([\p{L}\p{N}_-]+)/gu;

function clean(raw: string): string | null {
  const tag = raw.replace(/[-_]+$/u, '').toLocaleLowerCase('id-ID');
  return /\p{L}/u.test(tag) && tag.length <= 40 ? tag : null;
}

/** Tag dalam satu keterangan, huruf kecil, tanpa "#", tanpa dobel, urut kemunculan. "Kamar #2" bukan tag. */
export function noteTags(note: string): string[] {
  const tags: string[] = [];
  for (const match of note.matchAll(TAG)) {
    const tag = clean(match[1]);
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** Bila pencarian hanya berisi satu tag ("#Bali"), tag itu dalam huruf kecil; selain itu null. */
export function tagQuery(query: string): string | null {
  const match = /^#([\p{L}\p{N}_-]+)$/u.exec(query.trim());
  return match ? clean(match[1]) : null;
}

/** Semua tag yang dipakai, paling sering lebih dulu, lalu menurut abjad. */
export function tagsInUse(notes: Iterable<string>): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const note of notes) for (const tag of noteTags(note)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'id-ID'));
}

/**
 * Saran saat kata terakhir keterangan diawali "#": tag yang sudah dipakai dan cocok awalannya,
 * kecuali yang sudah tertulis lengkap. Kosong bila kata terakhir bukan tag yang sedang diketik.
 */
export function tagSuggestions(note: string, known: readonly string[], limit = 4): string[] {
  const match = /(?:^|\s)#([\p{L}\p{N}_-]*)$/u.exec(note);
  if (!match) return [];
  const typed = match[1].toLocaleLowerCase('id-ID');
  const written = new Set(noteTags(note.slice(0, match.index)));
  return known.filter(tag => tag.startsWith(typed) && tag !== typed && !written.has(tag)).slice(0, limit);
}

/** Ganti kata "#…" yang sedang diketik di akhir keterangan dengan tag lengkap dan spasi. */
export function completeTag(note: string, tag: string): string {
  return note.replace(/#[\p{L}\p{N}_-]*$/u, `#${tag} `);
}
