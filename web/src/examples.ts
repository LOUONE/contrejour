import type { Language } from './i18n.ts';
import type { Report } from './report.ts';

/** Made-up reports on made-up emails. The domains end in .example and the IP is for documentation. */

export type ExampleName = 'paypal' | 'colleague' | 'newsletter';

const text = (value: string) =>
  ({ type: 'paragraph', segments: [{ text: value }] }) satisfies Report['sheet']['blocks'][number];

type PaypalTexts = {
  name: string;
  date: string;
  subject: string;
  hello: string;
  before: string;
  deadline: string;
  after: string;
  bye: string;
};

const paypal = (t: PaypalTexts): Report => ({
  level: 'alert',
  main: 'sender',
  fingerprint: '399a61c27be0485d92c4e7710ab6d358',
  evidence: [
    {
      id: 'sender',
      strength: 'strong',
      finding: { kind: 'brand-mismatch', brand: 'PayPal', address: 'alerte@secure-paypal.example' },
    },
    {
      id: 'link',
      strength: 'strong',
      finding: { kind: 'link-to-ip', shown: 'paypal.com', host: '198.51.100.23' },
    },
    { id: 'deadline', strength: 'weak', finding: { kind: 'deadline', hours: 24 } },
    {
      id: 'image',
      strength: 'weak',
      finding: { kind: 'remote-image', host: 'pixel.example' },
    },
  ],
  sheet: {
    from: { name: t.name, host: 'secure-paypal.example', evidence: 'sender' },
    subject: t.subject,
    date: t.date,
    blocks: [
      text(t.hello),
      {
        type: 'paragraph',
        segments: [
          { text: t.before },
          { text: t.deadline, evidence: 'deadline' },
          { text: t.after },
        ],
      },
      {
        type: 'paragraph',
        segments: [
          { text: 'www.paypal.com/verification', leadsTo: '198.51.100.23', evidence: 'link' },
        ],
      },
      { type: 'image', host: 'pixel.example', evidence: 'image' },
      text(t.bye),
    ],
  },
});

const colleague = (t: { date: string; subject: string; paragraphs: string[] }): Report => ({
  level: 'nothing',
  main: null,
  fingerprint: 'b81d04f6e2795ac3107fd98e4c62ba95',
  evidence: [],
  sheet: {
    from: { name: 'Camille Rey', host: 'atelier.example' },
    subject: t.subject,
    date: t.date,
    blocks: t.paragraphs.map(text),
  },
});

type NewsletterTexts = {
  name: string;
  date: string;
  subject: string;
  intro: string;
  bye: string;
};

const newsletter = (t: NewsletterTexts): Report => ({
  level: 'doubt',
  main: 'link',
  fingerprint: '6ce5702d9f1b83a4d05e3b97f8214c6a',
  evidence: [
    {
      id: 'link',
      strength: 'weak',
      finding: { kind: 'link-elsewhere', shown: 'velo.example', host: 'suivi.courrier.example' },
    },
    {
      id: 'image',
      strength: 'weak',
      finding: { kind: 'remote-image', host: 'pixel.courrier.example' },
    },
  ],
  sheet: {
    from: { name: t.name, host: 'velo.example' },
    subject: t.subject,
    date: t.date,
    blocks: [
      { type: 'image', host: 'pixel.courrier.example', evidence: 'image' },
      text(t.intro),
      {
        type: 'paragraph',
        segments: [
          {
            text: 'www.velo.example/cols',
            leadsTo: 'suivi.courrier.example',
            evidence: 'link',
          },
        ],
      },
      text(t.bye),
    ],
  },
});

export const examples: Record<Language, Record<ExampleName, Report>> = {
  fr: {
    paypal: paypal({
      name: 'Service Client PayPal',
      date: '14 janv., 08:42',
      subject: 'Votre compte est limité',
      hello: 'Bonjour,',
      before:
        "Nous avons remarqué une activité inhabituelle et limité l'accès à votre compte. Confirmez vos informations ",
      deadline: 'sous 24 heures',
      after: ', sinon il sera fermé.',
      bye: 'Merci de votre confiance,\nLe service client PayPal',
    }),
    colleague: colleague({
      date: '14 janv., 10:15',
      subject: 'Compte rendu de mardi',
      paragraphs: [
        'Salut,',
        "J'ai mis au propre les notes de mardi et ajouté les deux points de Samir à la fin.",
        "Dis-moi si j'ai oublié quelque chose. Sinon, je l'envoie à tout le monde vendredi.",
        'Belle journée,\nCamille',
      ],
    }),
    newsletter: newsletter({
      name: 'La Gazette du vélo',
      date: '14 janv., 07:00',
      subject: 'Cinq cols à grimper ce printemps',
      intro:
        "La neige fond et les routes rouvrent. On a choisi cinq cols faciles d'accès en train, avec la carte et le dénivelé de chacun.",
      bye: "Bonne route,\nL'équipe de la Gazette",
    }),
  },
  en: {
    paypal: paypal({
      name: 'PayPal Customer Service',
      date: '14 Jan, 08:42',
      subject: 'Your account is limited',
      hello: 'Hello,',
      before:
        'We noticed unusual activity and limited access to your account. Please confirm your details ',
      deadline: 'within 24 hours',
      after: ', or it will be closed.',
      bye: 'Thank you for your trust,\nPayPal Customer Service',
    }),
    colleague: colleague({
      date: '14 Jan, 10:15',
      subject: 'Notes from Tuesday',
      paragraphs: [
        'Hi,',
        'I cleaned up the notes from Tuesday and added the two points from Samir at the end.',
        'Tell me if I forgot something. If not, I will send them to everyone on Friday.',
        'Have a good day,\nCamille',
      ],
    }),
    newsletter: newsletter({
      name: 'The Bike Gazette',
      date: '14 Jan, 07:00',
      subject: 'Five passes to climb this spring',
      intro:
        'The snow is melting and the roads are open again. We picked five passes you can reach by train, with a map and the climb for each.',
      bye: 'Enjoy the ride,\nThe Gazette team',
    }),
  },
};
