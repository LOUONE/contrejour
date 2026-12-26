import { describe, expect, it } from 'vitest';
import { watermarkText } from './watermark.ts';

describe('watermarkText', () => {
  it('keeps a normal domain', () => {
    expect(watermarkText('secure-paypal.example')).toBe('secure-paypal.example');
  });

  it('shows the marks that turn the reading direction around', () => {
    expect(watermarkText('a\u202Emoc.example')).toBe('a[U+202E]moc.example');
  });

  it('caps the length, without cutting a character in two', () => {
    const text = watermarkText('\u{1F600}'.repeat(300));
    expect([...text]).toHaveLength(60);
    expect(() => encodeURIComponent(text)).not.toThrow();
    expect(text.endsWith('\u2026')).toBe(true);
  });
});
