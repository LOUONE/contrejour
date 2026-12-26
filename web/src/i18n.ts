import type { Finding, Level, Secret, Strength } from './report.ts';
import type { FailureReason } from './worker/messages.ts';

export type Language = 'fr' | 'en';

const NBSP = '\u00a0';

/** A link can show nothing (a picture), or already show the numbers it leads to. */
const showsAName = ({ shown, host }: { shown: string; host: string }) =>
  shown !== '' && !shown.includes(host);

/** In the place of the verdict, when there is no email to show. */
type FailureTexts = { title: string; why: string; act: string };

/** The French texts. The English ones must have the same shape. */
const fr = {
  code: 'fr' as Language,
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
  /** In the place of the button when the browser cannot run the core. */
  cannotOpen: 'Lecture impossible ici',
  cannotRead: "Ton navigateur ne peut pas lancer l'analyse. Les exemples marchent toujours.",
  reading: "Lecture de l'email en cours.",
  offline: 'Tu es hors ligne. Tout marche quand même.',
  skipped: (count: number) =>
    count > 1
      ? `${count} fichiers n'ont pas été ajoutés à la liste.`
      : "Un fichier n'a pas été ajouté à la liste.",
  session: 'Tes emails de cette session',
  sessionNote: "Cette liste disparaît quand tu fermes la page. Rien n'est enregistré.",
  /** For screen readers, in the place of the sign. */
  level: {
    alert: 'alerte',
    doubt: 'doute',
    nothing: 'rien trouvé',
  } satisfies Record<Level, string>,
  sentFrom: 'écrit depuis',
  leadsTo: 'mène à',
  wouldNotify: 'préviendrait',
  replyGoesTo: 'ta réponse partirait ici',
  /** `value` is an extension. */
  really: (extension: string) => ({ label: 'en fait un programme', value: `.${extension}` }),
  noName: 'Expéditeur sans nom',
  noSender: 'Expéditeur inconnu',
  noSubject: 'Sans objet',
  noFileName: 'Fichier sans nom',
  empty: 'Cet email est vide.',
  onlyImages: 'Cet email ne contient que des images.',
  onlyFiles: 'Cet email ne contient que des fichiers joints.',
  cut: "Cet email est trop long. La suite n'est pas affichée.",
  title: {
    alert: 'Ne clique pas.',
    doubt: "Vérifie avant d'agir.",
    nothing: 'Rien de suspect trouvé.',
  } satisfies Record<Level, string>,
  nothingWhy: 'Ça ne prouve pas que cet email est sûr.',
  /** When the level is `nothing` and the list is not empty. */
  fewClues: {
    title: "Pas assez d'indices.",
    why: (count: number): string =>
      count > 1
        ? 'Quelques détails à regarder, sans plus. Ça ne prouve pas que cet email est sûr.'
        : 'Un détail à regarder, sans plus. Ça ne prouve pas que cet email est sûr.',
  },
  nothingAct: "Si la demande te surprend, appelle la personne avant d'agir.",
  failure: {
    'not-an-email': {
      title: "Ce n'est pas un email.",
      why: "Ce fichier n'a ni expéditeur, ni objet, ni date.",
      act: "Enregistre l'email au format .eml, puis ouvre-le ici.",
    },
    'outlook-format': {
      title: "C'est un fichier Outlook.",
      why: 'Le format .msg est propre à Outlook. Ici, il faut un fichier .eml.',
      act: "Dans Outlook, enregistre l'email au format .eml, puis ouvre-le ici.",
    },
    'too-large': {
      title: 'Ce fichier est trop gros.',
      why: `La limite est de 25${NBSP}Mo.`,
      act: "Enregistre l'email sans ses pièces jointes, puis ouvre-le ici.",
    },
    timeout: {
      title: "L'analyse est trop longue.",
      why: `Elle a été arrêtée après 5${NBSP}secondes, sans résultat.`,
      act: "Essaie encore une fois. D'ici là, ne clique sur rien dans cet email.",
    },
    unreadable: {
      title: 'Ce fichier ne se lit pas.',
      why: 'Il est peut-être abîmé, ou il a changé de place.',
      act: "Enregistre l'email à nouveau, puis ouvre-le ici.",
    },
    'wasm-unavailable': {
      title: 'Ce navigateur ne peut pas lire cet email.',
      why: "Il bloque WebAssembly, et l'analyse en a besoin.",
      act: 'Ouvre cette page dans un autre navigateur. Ici, les exemples marchent toujours.',
    },
  } satisfies Record<FailureReason, FailureTexts>,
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
  code: 'en',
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
  cannotOpen: 'Cannot read emails here',
  cannotRead: 'Your browser cannot run the analysis. The examples still work.',
  reading: 'Reading the email.',
  offline: 'You are offline. Everything still works.',
  skipped: (count) =>
    count > 1
      ? `${count} files were not added to the list.`
      : 'One file was not added to the list.',
  session: 'Your emails in this session',
  sessionNote: 'This list goes away when you close the page. Nothing is saved.',
  level: { alert: 'alert', doubt: 'doubt', nothing: 'nothing found' },
  sentFrom: 'sent from',
  leadsTo: 'leads to',
  wouldNotify: 'would notify',
  replyGoesTo: 'your reply would go here',
  really: (extension) => ({ label: 'really a program', value: `(.${extension})` }),
  noName: 'Sender without a name',
  noSender: 'Unknown sender',
  noSubject: 'No subject',
  noFileName: 'File without a name',
  empty: 'This email is empty.',
  onlyImages: 'This email only contains images.',
  onlyFiles: 'This email only contains attached files.',
  cut: 'This email is too long. The rest is not shown.',
  title: {
    alert: "Don't click.",
    doubt: 'Check before you act.',
    nothing: 'Nothing suspicious found.',
  },
  nothingWhy: 'This does not prove the email is safe.',
  fewClues: {
    title: 'Not enough clues.',
    why: (count) =>
      count > 1
        ? 'A few small things to look at, nothing more. This does not prove the email is safe.'
        : 'Something small to look at, nothing more. This does not prove the email is safe.',
  },
  nothingAct: 'If the request surprises you, call the person before you act.',
  failure: {
    'not-an-email': {
      title: 'This is not an email.',
      why: 'This file has no sender, no subject and no date.',
      act: 'Save the email as an .eml file, then open it here.',
    },
    'outlook-format': {
      title: 'This is an Outlook file.',
      why: 'The .msg format belongs to Outlook. This page needs an .eml file.',
      act: 'In Outlook, save the email as an .eml file, then open it here.',
    },
    'too-large': {
      title: 'This file is too large.',
      why: `The limit is 25${NBSP}MB.`,
      act: 'Save the email without its attached files, then open it here.',
    },
    timeout: {
      title: 'The analysis took too long.',
      why: `It was stopped after 5${NBSP}seconds, without a result.`,
      act: 'Try once more. Until then, do not click anything in this email.',
    },
    unreadable: {
      title: 'This file cannot be read.',
      why: 'It may be damaged, or it was moved.',
      act: 'Save the email again, then open it here.',
    },
    'wasm-unavailable': {
      title: 'This browser cannot read this email.',
      why: 'It blocks WebAssembly, and the analysis needs it.',
      act: 'Open this page in another browser. The examples still work here.',
    },
  },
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
