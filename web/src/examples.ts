import reports from './examples/reports.json' with { type: 'json' };
import type { Language } from './i18n.ts';
import type { Report } from './report.ts';

/**
 * Real reports on made-up emails: `npm run examples` runs the core on the .eml files of examples/. The
 * domains end in .example and the IP is for documentation.
 */

export type ExampleName = 'paypal' | 'colleague' | 'newsletter';

// TypeScript reads a JSON file with wide types, such as string for a level. A test checks its content.
export const examples = reports as unknown as Record<Language, Record<ExampleName, Report>>;
