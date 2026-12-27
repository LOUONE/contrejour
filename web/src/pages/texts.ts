import type { Language } from '../i18n.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { numbers } from './numbers.ts';

/** In every text, `[words](name)` is a link of links.ts. */
export type PageTexts = {
  back: string;
  eml: {
    title: string;
    lead: string;
    before: string;
    services: { name: string; steps: string[]; note?: string }[];
    end: string;
    /** The help page of each service. */
    help: string[];
  };
  method: {
    title: string;
    lead: string;
    sections: Section[];
    table: Table;
  };
};

/** A paragraph, a list, a note in small letters, or the place of the table. */
export type Block = string | { list: string[] } | { small: string } | 'table';
export type Section = { title: string; blocks: Block[] };

export type Table = {
  /** For screen readers. */
  caption: string;
  /** The name of the first column, for screen readers too. */
  emails: string;
  columns: string[];
  rows: { name: string; shares: string[] }[];
};

export const pageTexts: Record<Language, PageTexts> = { fr: fr(numbers), en: en(numbers) };
