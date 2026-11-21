// Small formatting helpers of the Novidades pages.

/** 1 → "01" (the publication's numbering) */
export function padNumber(n: number): string {
  return String(n).padStart(2, '0');
}

/** "2026-11-21" → "21 de novembro de 2026" (only real dates reach this: a post without one shows none) */
export function formatNewsDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}
