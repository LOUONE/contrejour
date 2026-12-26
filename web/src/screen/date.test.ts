import { describe, expect, it } from 'vitest';
import { formatDate } from './date.ts';

describe('formatDate', () => {
  it('writes the time of the email, not the one of the reader', () => {
    for (const offset of ['Z', '+01:00', '-08:00', '+14:00']) {
      expect(formatDate(`2027-01-14T08:42:07${offset}`, 'fr', 2027)).toBe('14 janv., 08:42');
      expect(formatDate(`2027-01-14T08:42:07${offset}`, 'en', 2027)).toBe('14 Jan, 08:42');
    }
  });

  it('gives the year when it is another one', () => {
    expect(formatDate('2019-08-01T00:05:00+02:00', 'fr', 2027)).toBe('1 août 2019, 00:05');
    expect(formatDate('2019-08-01T23:05+02:00', 'en', 2027)).toBe('1 Aug 2019, 23:05');
  });

  it.each([
    '',
    'yesterday',
    '14 Jan 2027 08:42',
    '2027-01-14',
    '2027-01-14T08:42:07', // Without an offset.
    '2027-02-31T08:42:07Z',
    '2027-13-01T08:42:07Z',
    '2027-01-14T25:00:00Z',
    '2027-01-14T08:42:07Z<img>',
  ])('does not show %j', (iso) => {
    expect(formatDate(iso, 'en', 2027)).toBeNull();
  });
});
