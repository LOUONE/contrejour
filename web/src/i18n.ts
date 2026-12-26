import type { Finding, Level, Secret, Strength } from './report.ts';

export type Language = 'fr' | 'en';

const NBSP = '\u00a0';

/** A link can show nothing (a picture), or already show the numbers it leads to. */
const showsAName = ({ shown, host }: { shown: string; host: string }) =>
  shown !== '' && !shown.includes(host);

/** The French texts. The English ones must have the same shape. */
const fr = {
  lead: 'Regarde à travers un email avant de lui faire confiance.',
  language: 'Langue',
  examples: "Emails d'exemple",
  exampleNames: {
    paypal: 'Le faux PayPal',
    colleague: 'Le collègue',
    newsletter: 'La newsletter',
  },
  holdToLight: 'Mettre à contrejour',
  layFlat: 'Reposer à plat',
  email: "L'email",
  moveSun: 'Déplacer le soleil',
  evidence: 'Ce que la lumière montre',
  noEvidence: 'Aucun indice dans cet email.',
  /** For screen readers, in the place of the sign. */
  strength: { strong: 'indice fort', weak: 'indice faible' } satisfies Record<Strength, string>,
  calculated: "Ce paysage est calculé sur ton appareil. Comme l'analyse.",
  openFile: 'Ouvrir un email (.eml)',
  dropHere: 'Dépose-le ici',
  privacy: `ou dépose-le n'importe où sur la page. Il reste sur ton appareil${NBSP}: une fois la page ouverte, coupe le wifi, ça marche pareil.`,
  notYet: "Cette maquette ne lit pas encore tes fichiers. L'analyse arrive avec le noyau Rust.",
  sentFrom: 'écrit depuis',
  leadsTo: 'mène à',
  wouldNotify: 'préviendrait',
  title: {
    alert: 'Ne clique pas.',
    doubt: "Vérifie avant d'agir.",
    nothing: 'Rien de suspect trouvé.',
  } satisfies Record<Level, string>,
  nothingWhy: 'Ça ne prouve pas que cet email est sûr.',
  nothingAct: "Si la demande te surprend, appelle la personne avant d'agir.",
  secret: {
    password: 'ton mot de passe',
    card: 'les données de ta carte',
    code: 'un code secret',
    identity: "une pièce d'identité ou des données personnelles",
  } satisfies Record<Secret, string>,
  /** Why the email got its level, in one sentence. */
  why(finding: Finding): string {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `Cet email se fait passer pour ${finding.brand}.`;
      case 'link-to-ip':
        return showsAName(finding)
          ? "Un lien ne mène pas à l'adresse qu'il affiche."
          : 'Un lien mène à une suite de nombres.';
      case 'link-elsewhere':
        return "Un lien ne mène pas à l'adresse qu'il affiche.";
      case 'link-with-decoy':
        return 'Un lien contient une fausse adresse.';
      case 'disguised-file':
        return "Un fichier joint n'est pas ce qu'il dit être.";
      case 'unverified-sender':
        return "L'expéditeur n'est pas confirmé.";
      case 'asks-secrets':
        return `Cet email demande ${fr.secret[finding.what]}.`;
      case 'deadline':
        return 'Cet email te presse de répondre.';
      case 'reply-elsewhere':
        return 'Ta réponse partirait à une autre adresse.';
      case 'known-wording':
        return 'Le texte ressemble à des emails de phishing connus.';
      case 'remote-image':
        return "Une image préviendrait l'expéditeur.";
    }
  },
  /** One concrete thing to do. */
  act(finding: Finding): string {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `Ouvre le site de ${finding.brand} en tapant son adresse toi-même.`;
      case 'disguised-file':
        return "N'ouvre pas ce fichier. Appelle la personne pour savoir si elle l'a envoyé.";
      case 'unverified-sender':
      case 'reply-elsewhere':
        return 'Appelle la personne avant de répondre, à un numéro que tu connais déjà.';
      case 'asks-secrets':
        return "N'envoie rien par email. Va sur le site en tapant son adresse toi-même.";
      case 'known-wording':
        return "Si la demande te surprend, appelle la personne avant d'agir.";
      case 'link-to-ip':
      case 'link-with-decoy':
      case 'link-elsewhere':
      case 'deadline':
      case 'remote-image':
        return 'Va sur le site toi-même, sans passer par le lien.';
    }
  },
  /** The sentence of one piece of evidence, and the exact value to show in monospace. */
  describe(finding: Finding): { text: string; value?: string } {
    switch (finding.kind) {
      case 'brand-mismatch':
        return {
          text: `Se présente comme ${finding.brand}, mais écrit depuis une autre adresse.`,
          value: finding.address,
        };
      case 'link-to-ip':
        return {
          text: showsAName(finding)
            ? `Le lien affiche ${finding.shown} et mène à une suite de nombres, pas à un nom de site.`
            : 'Un lien mène à une suite de nombres, pas à un nom de site.',
          value: finding.host,
        };
      case 'link-with-decoy':
        return {
          text: `Dans le lien, ${finding.decoy} est un leurre. Il mène ailleurs.`,
          value: finding.host,
        };
      case 'disguised-file':
        return {
          text: `Un fichier joint a l'air d'un document ${finding.shown.toUpperCase()}, mais c'est un programme.`,
          value: finding.name || `.${finding.real}`,
        };
      case 'link-elsewhere':
        return {
          text: `Le lien affiche ${finding.shown} et passe par un autre site.`,
          value: finding.host,
        };
      case 'unverified-sender':
        return { text: "Le serveur de réception n'a pas pu confirmer l'expéditeur." };
      case 'asks-secrets':
        return { text: `Demande ${fr.secret[finding.what]}.` };
      case 'deadline':
        return {
          text: `Fixe un délai de ${finding.hours} heure${finding.hours > 1 ? 's' : ''} pour te presser.`,
        };
      case 'reply-elsewhere':
        return { text: 'Ta réponse partirait à une autre adresse.', value: finding.address };
      case 'known-wording':
        return { text: 'Le texte ressemble à des emails de phishing connus.' };
      case 'remote-image':
        return {
          text: "Une image préviendrait l'expéditeur que tu as ouvert l'email.",
          value: finding.host,
        };
    }
  },
};

export type Strings = typeof fr;

const en: Strings = {
  lead: 'Look through an email before you trust it.',
  language: 'Language',
  examples: 'Example emails',
  exampleNames: {
    paypal: 'Fake PayPal',
    colleague: 'Colleague',
    newsletter: 'Newsletter',
  },
  holdToLight: 'Hold it to the light',
  layFlat: 'Lay it flat',
  email: 'The email',
  moveSun: 'Move the sun',
  evidence: 'What the light shows',
  noEvidence: 'No clue in this email.',
  strength: { strong: 'strong clue', weak: 'weak clue' },
  calculated: 'This landscape is calculated on your device. So is the analysis.',
  openFile: 'Open an email (.eml)',
  dropHere: 'Drop it here',
  privacy:
    'or drop it anywhere on the page. It stays on your device: once the page is open, turn the wifi off, it still works.',
  notYet: 'This mockup does not read your files yet. The analysis comes with the Rust core.',
  sentFrom: 'sent from',
  leadsTo: 'leads to',
  wouldNotify: 'would notify',
  title: {
    alert: "Don't click.",
    doubt: 'Check before you act.',
    nothing: 'Nothing suspicious found.',
  },
  nothingWhy: 'This does not prove the email is safe.',
  nothingAct: 'If the request surprises you, call the person before you act.',
  secret: {
    password: 'your password',
    card: 'your card details',
    code: 'a secret code',
    identity: 'an ID document or personal details',
  },
  why(finding) {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `This email pretends to be ${finding.brand}.`;
      case 'link-to-ip':
        return showsAName(finding)
          ? 'A link does not lead to the address it shows.'
          : 'A link leads to a string of numbers.';
      case 'link-elsewhere':
        return 'A link does not lead to the address it shows.';
      case 'link-with-decoy':
        return 'A link contains a false address.';
      case 'disguised-file':
        return 'An attached file is not what it says it is.';
      case 'unverified-sender':
        return 'The sender is not confirmed.';
      case 'asks-secrets':
        return `This email asks for ${en.secret[finding.what]}.`;
      case 'deadline':
        return 'This email rushes you.';
      case 'reply-elsewhere':
        return 'Your reply would go to another address.';
      case 'known-wording':
        return 'The text looks like known phishing emails.';
      case 'remote-image':
        return 'An image would notify the sender.';
    }
  },
  act(finding) {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `Open the ${finding.brand} website by typing its address yourself.`;
      case 'disguised-file':
        return 'Do not open this file. Call the person to ask if they sent it.';
      case 'unverified-sender':
      case 'reply-elsewhere':
        return 'Call the person before you reply, on a number you already know.';
      case 'asks-secrets':
        return 'Send nothing by email. Go to the website by typing its address yourself.';
      case 'known-wording':
        return 'If the request surprises you, call the person before you act.';
      case 'link-to-ip':
      case 'link-with-decoy':
      case 'link-elsewhere':
      case 'deadline':
      case 'remote-image':
        return 'Go to the website yourself, without the link.';
    }
  },
  describe(finding) {
    switch (finding.kind) {
      case 'brand-mismatch':
        return {
          text: `Calls itself ${finding.brand}, but was sent from another address.`,
          value: finding.address,
        };
      case 'link-to-ip':
        return {
          text: showsAName(finding)
            ? `The link shows ${finding.shown} and leads to a string of numbers, not a site name.`
            : 'A link leads to a string of numbers, not a site name.',
          value: finding.host,
        };
      case 'link-with-decoy':
        return {
          text: `In the link, ${finding.decoy} is a decoy. It leads elsewhere.`,
          value: finding.host,
        };
      case 'disguised-file':
        return {
          text: `An attached file looks like a document (${finding.shown.toUpperCase()}), but it is a program.`,
          value: finding.name || `.${finding.real}`,
        };
      case 'link-elsewhere':
        return {
          text: `The link shows ${finding.shown} and goes through another site.`,
          value: finding.host,
        };
      case 'unverified-sender':
        return { text: 'The receiving server could not confirm the sender.' };
      case 'asks-secrets':
        return { text: `Asks for ${en.secret[finding.what]}.` };
      case 'reply-elsewhere':
        return { text: 'Your reply would go to another address.', value: finding.address };
      case 'known-wording':
        return { text: 'The text looks like known phishing emails.' };
      case 'deadline':
        return { text: `Sets a ${finding.hours}-hour deadline to rush you.` };
      case 'remote-image':
        return {
          text: 'An image would tell the sender that you opened the email.',
          value: finding.host,
        };
    }
  },
};

export const translations: Record<Language, Strings> = { fr, en };
