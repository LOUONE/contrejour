import type { Finding, Level } from './report.ts';

export type Language = 'fr' | 'en';

const NBSP = '\u00a0';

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
  moveLamp: 'Déplacer la lampe',
  evidence: 'Ce que la lumière montre',
  noEvidence: 'Aucun indice dans cet email.',
  openFile: 'Ouvrir un email (.eml)',
  dropHere: 'Dépose-le ici',
  privacy: `ou dépose-le n'importe où sur la page. Il reste sur ton appareil${NBSP}: une fois la page ouverte, coupe le wifi, ça marche pareil.`,
  notYet: "Cette maquette ne lit pas encore tes fichiers. L'analyse arrive avec le noyau Rust.",
  sentFrom: 'écrit depuis',
  leadsTo: 'mène à',
  wouldNotify: 'préviendrait',
  trial: 'Essai',
  trialLamp: 'Lampe',
  trialLamps: { torch: 'Torche', room: 'Pièce sombre' },
  trialFonts: 'Polices',
  trialFontNames: { press: 'Presse', legible: 'Lisible', postal: 'Postale' },
  title: {
    alert: 'Ne clique pas.',
    doubt: "Vérifie avant d'agir.",
    nothing: 'Rien de suspect trouvé.',
  } satisfies Record<Level, string>,
  nothingWhy: 'Ça ne prouve pas que cet email est sûr.',
  nothingAct: "Si la demande te surprend, appelle la personne avant d'agir.",
  /** Why the email got its level, in one sentence. */
  why(finding: Finding): string {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `Cet email se fait passer pour ${finding.brand}.`;
      case 'link-to-ip':
      case 'link-elsewhere':
        return "Un lien ne mène pas à l'adresse qu'il affiche.";
      case 'deadline':
        return 'Cet email te presse de répondre.';
      case 'remote-image':
        return "Une image préviendrait l'expéditeur.";
    }
  },
  /** One concrete thing to do. */
  act(finding: Finding): string {
    if (finding.kind === 'brand-mismatch')
      return `Ouvre le site de ${finding.brand} en tapant son adresse toi-même.`;
    return 'Va sur le site toi-même, sans passer par le lien.';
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
          text: `Le lien affiche ${finding.shown} et mène à une suite de nombres, pas à un nom de site.`,
          value: finding.host,
        };
      case 'link-elsewhere':
        return {
          text: `Le lien affiche ${finding.shown} et passe par un autre site.`,
          value: finding.host,
        };
      case 'deadline':
        return { text: `Fixe un délai de ${finding.hours} heures pour te presser.` };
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
    paypal: 'The fake PayPal',
    colleague: 'The colleague',
    newsletter: 'The newsletter',
  },
  holdToLight: 'Hold it to the light',
  layFlat: 'Lay it flat',
  email: 'The email',
  moveLamp: 'Move the lamp',
  evidence: 'What the light shows',
  noEvidence: 'No clue in this email.',
  openFile: 'Open an email (.eml)',
  dropHere: 'Drop it here',
  privacy:
    'or drop it anywhere on the page. It stays on your device: once the page is open, turn the wifi off, it still works.',
  notYet: 'This mockup does not read your files yet. The analysis comes with the Rust core.',
  sentFrom: 'sent from',
  leadsTo: 'leads to',
  wouldNotify: 'would notify',
  trial: 'Trial',
  trialLamp: 'Lamp',
  trialLamps: { torch: 'Torch', room: 'Dark room' },
  trialFonts: 'Fonts',
  trialFontNames: { press: 'Press', legible: 'Legible', postal: 'Postal' },
  title: {
    alert: "Don't click.",
    doubt: 'Check before you act.',
    nothing: 'Nothing suspicious found.',
  },
  nothingWhy: 'This does not prove the email is safe.',
  nothingAct: 'If the request surprises you, call the person before you act.',
  why(finding) {
    switch (finding.kind) {
      case 'brand-mismatch':
        return `This email pretends to be ${finding.brand}.`;
      case 'link-to-ip':
      case 'link-elsewhere':
        return 'A link does not lead to the address it shows.';
      case 'deadline':
        return 'This email rushes you.';
      case 'remote-image':
        return 'An image would notify the sender.';
    }
  },
  act(finding) {
    if (finding.kind === 'brand-mismatch')
      return `Open the ${finding.brand} website by typing its address yourself.`;
    return 'Go to the website yourself, without the link.';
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
          text: `The link shows ${finding.shown} and leads to a string of numbers, not a site name.`,
          value: finding.host,
        };
      case 'link-elsewhere':
        return {
          text: `The link shows ${finding.shown} and goes through another site.`,
          value: finding.host,
        };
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
