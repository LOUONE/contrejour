import { REPOSITORY_URL } from '../repository.ts';

const file = (path: string) => `${REPOSITORY_URL}/blob/main/${path}`;

/** Every link of the two pages. They are ours: a link of an email is never one. */
export const LINKS = {
  gmail: 'https://support.google.com/mail/answer/9261412',
  proton: 'https://proton.me/support/export-import-emails',
  outlook:
    'https://support.microsoft.com/en-us/outlook/mail/save-an-outlook-message-as-a-eml-file-a-pdf-file-or-as-a-draft',
  apple: 'https://support.apple.com/guide/mail/mlhlp1044/mac',
  mailguard: 'https://github.com/LOUONE/mailguard',
  threatModel: file('docs/threat-model.md'),
  story: file('docs/working-with-an-agent.md'),
  /** These two are in the credits of the model. */
  nazario: 'https://monkey.org/~jose/phishing/',
  spamassassin: 'https://spamassassin.apache.org/old/publiccorpus/',
};

export type LinkName = keyof typeof LINKS;
