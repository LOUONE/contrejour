import type { Group, Numbers } from './numbers.ts';
import type { PageTexts } from './texts.ts';

const count = (value: number) => new Intl.NumberFormat('en-GB').format(value);
const shares = ({ alert, doubt, nothing }: Group) =>
  [alert, doubt, nothing].map((share) => `${share}%`);
const day = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));

export const en = ({ date, phishing, honest, personal }: Numbers): PageTexts => ({
  back: 'Back to the email',
  eml: {
    title: 'Where to find the .eml file',
    lead: 'It is the whole email: its text, its real links, and the header that your mail app does not show. A screenshot has none of that.',
    before:
      'Do it on a computer, the official help pages have nothing for phones. In the meantime, do not click on anything in the email.',
    services: [
      {
        name: 'Gmail',
        steps: [
          'Open the email.',
          'Click the three dots, "More", next to the reply button.',
          'Choose "Download message".',
        ],
      },
      {
        name: 'Proton Mail',
        steps: [
          'Open the email on mail.proton.me.',
          'Click the three dots, "More", under the sender details.',
          'Choose "Export", then "Save".',
        ],
      },
      {
        name: 'Outlook on the web',
        steps: [
          'Open the email.',
          'Click "More actions", in the header of the message.',
          'Choose "Download". If Outlook asks for a format, take EML.',
        ],
        note: 'The Outlook installed on Windows may save a .msg file. Contrejour does not read that format: use Outlook on the web.',
      },
      {
        name: 'Mail, on a Mac',
        steps: ['Select the email in the list.', 'Drag it to the desktop.'],
        note: 'Or: File, Save As, format "Raw Message Source".',
      },
    ],
    end: 'Steps checked in the help pages of each service on 26 December 2026.',
    help: ['[Gmail](gmail)', '[Proton Mail](proton)', '[Outlook](outlook)', '[Mail](apple)'],
  },
  method: {
    title: 'Method and limits',
    lead: 'Contrejour looks for the signs of a trick and shows them to you. It misses some, and this page says how many.',
    sections: [
      {
        title: 'What it looks at',
        blocks: [
          'The program reads the file on your device. It compares what the email shows with what it contains: the address of a link and the site it opens, the name of a brand and the domain that writes, the name of a file and its real type. It also notes requests for a password, and deadlines that rush you.',
          'Each clue in the list matches a passage that you can go and see.',
        ],
      },
      {
        title: 'The model does not decide alone',
        blocks: [
          'A statistical model also reads the text and gives a score between 0 and 1. It learnt from a set of 14,084 public emails. Its honest emails are from 2002. They are in English, and mostly come from mailing lists.',
          `So it does not know your mailbox. On ${count(personal.total)} personal messages made up to test it, it finds far too many suspicious. For that reason, its score never raises a warning without a clue that you can see. You can read it in the technical details.`,
        ],
      },
      {
        title: 'The results',
        blocks: [
          'table',
          `In other words, ${phishing.nothing}% of the phishing emails get no warning. "Nothing suspicious found" means that the page found nothing, and no more than that.`,
          {
            small: `Measured on ${day(date)} on the validation emails of mailguard, which were also used to set the thresholds. The real numbers are probably worse. The personal emails are made from twelve texts.`,
          },
        ],
      },
      {
        title: 'What it does not see',
        blocks: [
          {
            list: [
              'A message sent from the real, hacked account of someone you know.',
              'A site created last night for the occasion. Contrejour checks nothing online.',
              'A domain written with letters of another alphabet that look like ours.',
              'Text hidden by the layout, or written inside a picture.',
              'Text in other languages is read less well than English. Links, senders and files are checked the same way in every language.',
            ],
          },
        ],
      },
      {
        title: 'Nothing leaves',
        blocks: [
          'The page is a single file. Once it is open, it already has the program, the model and the fonts, and a rule forbids the browser to connect anywhere from this page. Turn the wifi off and try again: it works the same.',
          'A test plays the attacker in three browsers and looks at what the servers receive. In normal use, nothing. If hostile code got into the page, a few exits would remain, such as changing the address. The [threat model](threatModel) lists them.',
        ],
      },
      {
        title: 'The data',
        blocks: [
          '[Phishing corpus](nazario) by Jose Nazario (CC BY 4.0) and the [SpamAssassin public corpus](spamassassin). The training and the measures of the model are in [mailguard](mailguard), another repository.',
          'Louis Forrer, 2026. Built with Claude Code. The code is public, and the [repository](story) tells how that went.',
        ],
      },
    ],
    table: {
      caption: 'What the page says about each group of emails',
      emails: 'Emails',
      columns: ["Don't click", 'Check first', 'No warning'],
      rows: [
        { name: `${count(phishing.total)} phishing emails`, shares: shares(phishing) },
        { name: `${count(honest.total)} honest emails from 2002`, shares: shares(honest) },
        { name: `${count(personal.total)} made-up personal messages`, shares: shares(personal) },
      ],
    },
  },
});
