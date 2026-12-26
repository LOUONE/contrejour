import type { FailureReason } from '../src/worker/messages.ts';

export const EXAMPLE_RUNS = 50;

export const strings = {
  title: 'Contrejour, prototype',
  intro:
    'Cette page est jetable. Elle vérifie que Rust lit un email dans ton navigateur, sans réseau.',
  analyseExample: "Analyser l'exemple",
  chooseFile: 'Ou choisis un fichier .eml',
  resultTitle: 'Résultat',
  noResult: "Aucun email lu pour l'instant.",
  senderName: "Nom de l'expéditeur",
  senderAddress: "Adresse de l'expéditeur",
  subject: 'Objet',
  textChars: 'Caractères de texte',
  htmlChars: 'Caractères de HTML',
  parts: 'Parties',
  attachments: 'Pièces jointes',
  size: 'Taille',
  absent: 'absent',
  noAttachment: 'aucune',
  unnamedAttachment: 'sans nom',
  metricsTitle: 'Mesures',
  startup: 'Démarrage, du chargement de la page au moteur prêt',
  wasmInit: 'Préparation du WebAssembly',
  parseOnce: "Lecture de l'email",
  parseAverage: `Lecture de l'email, moyenne de ${EXAMPLE_RUNS} lectures`,
  browser: 'Navigateur',
  pending: 'en attente',
  underOneTenth: 'moins de 0,1 ms',
} as const;

export const failures: Record<FailureReason, string> = {
  'too-large': 'Ce fichier est trop gros. La limite est de 25 Mo.',
  timeout: 'La lecture a pris plus de 5 secondes. Elle a été arrêtée, tu peux réessayer.',
  unreadable: "Ce fichier n'a pas pu être lu.",
  'wasm-unavailable':
    "Ce navigateur n'a pas pu lancer WebAssembly. La lecture ne peut pas marcher.",
};

const oneDecimal = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const formatCount = (value: number) => whole.format(value);
export const formatBytes = (value: number) => `${whole.format(value)} octets`;
export const formatMs = (value: number) => `${whole.format(value)} ms`;

/** Writing "0,0 ms" would look like a broken measure. */
export const formatShortMs = (value: number) =>
  value < 0.05 ? strings.underOneTenth : `${oneDecimal.format(value)} ms`;
