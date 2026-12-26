import core from '../../../docs/reports/core.json' with { type: 'json' };
import type { Level } from '../report.ts';

/** What the page said about one group of emails: the total, and the share of each level in percent. */
export type Group = { total: number } & Record<Level, number>;

export type Numbers = {
  /** `2026-12-26` */
  date: string;
  phishing: Group;
  honest: Group;
  personal: Group;
};

function group({ alert, doubt, nothing }: Record<Level, number>): Group {
  const total = alert + doubt + nothing;
  const share = (count: number) => Math.round((100 * count) / total);
  return { total, alert: share(alert), doubt: share(doubt), nothing: share(nothing) };
}

/** The measure of the core, at build time: `make measure-core` writes this file. */
export const numbers: Numbers = {
  date: core.date,
  phishing: group(core.levels.phishing),
  honest: group(core.levels.honest),
  personal: group(core.levels.personal),
};
