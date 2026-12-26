import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { translations } from '../src/i18n.ts';
import type {
  Contribution,
  Evidence,
  Finding,
  Report,
  Secret,
  TextFeature,
} from '../src/report.ts';

/**
 * Written by the Rust core: `cargo test -p contrejour-core --test report_contract` keeps it up to
 * date. A type of TypeScript is gone when the program runs, so the shape is written again below.
 */
const file = new URL('../../crates/core/tests/reports.json', import.meta.url);
const reports: Record<string, unknown> = JSON.parse(readFileSync(file, 'utf8'));

type Check = (value: unknown) => void;

const string: Check = (value) => expect(value).toBeTypeOf('string');
const number: Check = (value) => expect(value).toSatisfy(Number.isFinite);
const oneOf =
  (...allowed: unknown[]): Check =>
  (value) =>
    expect(allowed).toContain(value);
const listOf =
  (check: Check): Check =>
  (value) => {
    expect(value).toBeInstanceOf(Array);
    for (const item of value as unknown[]) check(item);
  };

/** Every required field, some of the optional ones, and nothing else. */
const object =
  (required: Record<string, Check>, optional: Record<string, Check> = {}): Check =>
  (value) => {
    expect(value).toBeTypeOf('object');
    const fields = value as Record<string, unknown>;
    expect(Object.keys(fields)).toEqual(expect.arrayContaining(Object.keys(required)));
    for (const [name, field] of Object.entries(fields)) {
      const check = required[name] ?? optional[name];
      expect(check, `the field ${name}`).toBeDefined();
      check?.(field);
    }
  };

const SECRETS = ['password', 'card', 'code', 'identity'] satisfies Secret[];

/** The type makes this list fail to compile when a kind or a field is missing. */
const findings: {
  [Kind in Finding['kind']]: Record<Exclude<keyof Extract<Finding, { kind: Kind }>, 'kind'>, Check>;
} = {
  'brand-mismatch': { brand: string, address: string },
  'link-to-ip': { shown: string, host: string },
  'link-with-decoy': { decoy: string, host: string },
  'disguised-file': { name: string, shown: string, real: string },
  'link-elsewhere': { shown: string, host: string },
  'unverified-sender': {},
  'asks-secrets': { what: oneOf(...SECRETS) },
  deadline: { hours: number },
  'reply-elsewhere': { address: string },
  'known-wording': {},
  'remote-image': { host: string },
};

const finding: Check = (value) => {
  const { kind } = value as Finding;
  oneOf(...Object.keys(findings))(kind);
  object({ kind: string, ...findings[kind] })(value);
};

const segment = object({ text: string }, { leadsTo: string, evidence: string });

const block: Check = (value) => {
  const { type } = value as { type: unknown };
  oneOf('paragraph', 'image')(type);
  if (type === 'image') object({ type: string, host: string }, { evidence: string })(value);
  else object({ type: string, segments: listOf(segment) })(value);
};

/** ISO 8601, with an offset when it is known. Or nothing. */
const DATE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)?)?$/;

const TEXT_FEATURES: string[] = ['text:word', 'text:letters'] satisfies TextFeature[];

/** The names are ours: small letters, and no number of a column. Only a piece of text has a term. */
const contribution: Check = (value) => {
  const { feature, term } = value as Contribution;
  expect(feature).toMatch(/^(text:[a-z]+|[a-z]+__[a-z_]+)$/);
  if (TEXT_FEATURES.includes(feature)) {
    object({ feature: string, term: string, value: number })(value);
    expect(term).not.toBe('');
  } else object({ feature: string, value: number })(value);
};

const checkReport = object(
  {
    level: oneOf('alert', 'doubt', 'nothing'),
    main: (value) => (value === null ? undefined : string(value)),
    evidence: listOf(object({ id: string, strength: oneOf('strong', 'weak'), finding })),
    sheet: object(
      {
        from: object({ name: string, host: string }, { evidence: string }),
        subject: string,
        date: (value) => expect(value).toMatch(DATE),
        blocks: listOf(block),
      },
      {
        replyTo: object({ address: string }, { evidence: string }),
        files: listOf(object({ name: string }, { evidence: string })),
        cut: oneOf(true),
      },
    ),
    fingerprint: (value) => expect(value).toMatch(/^[0-9a-f]{32}$/),
  },
  {
    details: object({
      score: number,
      margin: number,
      contributions: listOf(contribution),
    }),
  },
);

const evidenceOf = (value: unknown): Evidence[] => (value as Report).evidence;

describe('the reports of the Rust core', () => {
  it('has the 41 made-up emails, and one with every kind of evidence', () => {
    expect(Object.keys(reports)).toHaveLength(42);
    const kinds = evidenceOf(reports['every-kind']).map((it) => it.finding.kind);
    expect(kinds.sort()).toEqual(Object.keys(findings).sort());
  });

  it.each(Object.entries(reports))('has the shape of report.ts for %s', (_name, value) => {
    checkReport(value);
    const { main, evidence } = value as Report;
    expect(main).toBe(evidence[0]?.id ?? null);
  });

  it('puts the reply and the files on the sheet, with their evidence', () => {
    const { sheet } = reports['every-kind'] as Report;
    expect(sheet.replyTo).toEqual({ address: 'desk@other.example', evidence: 'reply-elsewhere-1' });
    expect(sheet.files).toEqual([{ name: 'invoice.pdf.exe', evidence: 'disguised-file-1' }]);
  });

  it('refuses another shape', () => {
    const report = reports['every-kind'] as Report;
    expect(() => checkReport({ ...report, extra: 1 })).toThrow();
    expect(() => checkReport({ ...report, level: 'safe' })).toThrow();
    expect(() => checkReport({ ...report, sheet: { ...report.sheet, date: null } })).toThrow();
    expect(() => checkReport({ ...report, sheet: { ...report.sheet, date: '29 Oct' } })).toThrow();
  });
});

describe.each(['fr', 'en'] as const)('the sentences in %s', (lang) => {
  const strings = translations[lang];
  const found = Object.values(reports).flatMap(evidenceOf);
  const secrets = SECRETS.map((what): Finding => ({ kind: 'asks-secrets', what }));
  const empty: Finding[] = [
    { kind: 'link-to-ip', shown: '', host: '198.51.100.23' },
    { kind: 'link-to-ip', shown: 'http://198.51.100.23/a', host: '198.51.100.23' },
    { kind: 'disguised-file', name: '', shown: 'pdf', real: 'exe' },
    { kind: 'deadline', hours: 1 },
  ];
  const all = [...found.map((it) => it.finding), ...secrets, ...empty];

  it.each(all)('are written for $kind', (finding) => {
    const { text, value } = strings.describe(finding);
    for (const sentence of [strings.why(finding), strings.act(finding), text]) {
      expect(sentence).toMatch(/^\p{Lu}.*\.$/u);
      expect(sentence).not.toMatch(/undefined|!| {2}|\bsafe\b|\bsûre?\b/);
    }
    expect(value).not.toBe('');
  });
});
