import type { Language } from '../i18n.ts';

const ISO = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/;

/** British English: the day comes before the month, as in French. */
const LOCALES: Record<Language, string> = { fr: 'fr', en: 'en-GB' };

/**
 * Writes the date of an email for the reader, in the time that the email says: the offset is not used, and
 * it can be missing.
 * The year is there when it is not this one. Returns null for a date that cannot be read.
 */
export function formatDate(iso: string, lang: Language, thisYear: number): string | null {
  const parts = ISO.exec(iso)?.slice(1, 6).map(Number);
  if (!parts) return null;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = parts;
  const date = new Date(0);
  // Not Date.UTC, which reads the year 26 as 1926.
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute);
  // JavaScript turns 31 February into 3 March.
  const isReal =
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute;
  if (!isReal) return null;

  const write = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LOCALES[lang], { timeZone: 'UTC', ...options }).format(date);
  // Two calls: browsers do not agree on what stands between a day and an hour.
  const written = write({
    day: 'numeric',
    month: 'short',
    ...(year !== thisYear && { year: 'numeric' }),
  });
  return `${written}, ${write({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
}
