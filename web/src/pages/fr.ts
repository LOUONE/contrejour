import type { Group, Numbers } from './numbers.ts';
import type { PageTexts } from './texts.ts';

const NBSP = '\u00a0';

/** The spaces of French typography, which must not end a line. */
const typeset = (text: string): string =>
  text
    .replace(/ (?=[:;?!»%])/g, NBSP)
    .replace(/« /g, `«${NBSP}`)
    .replace(/(?<=\d) (?=\d{3})/g, NBSP);

const typesetAll = (texts: PageTexts): PageTexts =>
  JSON.parse(JSON.stringify(texts), (_key, value) =>
    typeof value === 'string' ? typeset(value) : value,
  );

const write = new Intl.NumberFormat('fr');
/** The thin space of Intl is not in our font. */
const count = (value: number) => write.format(value).replace(/\s/g, NBSP);
const shares = ({ alert, doubt, nothing }: Group) =>
  [alert, doubt, nothing].map((share) => `${share} %`);
const day = (iso: string) =>
  new Intl.DateTimeFormat('fr', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(iso));

export const fr = ({ date, phishing, honest, personal }: Numbers): PageTexts =>
  typesetAll({
    back: "Retour à l'email",
    eml: {
      title: 'Trouver le fichier .eml',
      lead: "C'est l'email complet : son texte, ses vrais liens, et l'en-tête que ta messagerie ne montre pas. Une capture d'écran n'a rien de tout ça.",
      before:
        "Fais-le sur un ordinateur, les aides officielles ne prévoient rien pour le téléphone. En attendant, ne clique sur rien dans l'email.",
      services: [
        {
          name: 'Gmail',
          steps: [
            "Ouvre l'email.",
            'Clique sur les trois points, « Plus », à côté du bouton de réponse.',
            'Choisis « Télécharger le message ».',
          ],
        },
        {
          name: 'Proton Mail',
          steps: [
            "Ouvre l'email sur mail.proton.me.",
            "Clique sur les trois points, « Plus », sous les détails de l'expéditeur.",
            'Choisis « Exporter », puis « Enregistrer ».',
          ],
        },
        {
          name: 'Outlook sur le web',
          steps: [
            "Ouvre l'email.",
            "Clique sur « Autres actions », dans l'en-tête du message.",
            'Choisis « Télécharger ». Si Outlook demande un format, prends EML.',
          ],
          note: "L'Outlook installé sur Windows peut enregistrer en .msg. Contrejour ne lit pas ce format : passe par Outlook sur le web.",
        },
        {
          name: 'Mail, sur Mac',
          steps: ["Sélectionne l'email dans la liste.", 'Fais-le glisser sur le bureau.'],
          note: 'Ou bien : Fichier, Enregistrer sous, format « Source du message brut ».',
        },
      ],
      end: "Étapes relues dans l'aide de chaque service le 26 décembre 2026.",
      help: ['[Gmail](gmail)', '[Proton Mail](proton)', '[Outlook](outlook)', '[Mail](apple)'],
    },
    method: {
      title: 'Méthode et limites',
      lead: "Contrejour cherche les signes d'un piège et te les montre. Il en rate, et cette page dit combien.",
      sections: [
        {
          title: "Ce qu'il regarde",
          blocks: [
            "Le programme lit le fichier sur ton appareil. Il compare ce que l'email affiche avec ce qu'il contient : l'adresse d'un lien et le site qu'il ouvre, le nom d'une marque et le domaine qui écrit, le nom d'un fichier et son vrai type. Il relève aussi les demandes de mot de passe et les délais qui te pressent.",
            'Chaque indice de la liste correspond à un passage que tu peux aller voir.',
          ],
        },
        {
          title: 'Le modèle ne décide pas seul',
          blocks: [
            'Un modèle statistique lit aussi le texte et donne un score entre 0 et 1. Il a appris sur un ensemble de 14 084 emails publics. Ses emails honnêtes datent de 2002. Ils sont en anglais, et viennent surtout de listes de discussion.',
            `Il ne connaît donc pas ta boîte. Sur ${count(personal.total)} messages personnels inventés pour le tester, il en trouve beaucoup trop suspects. Pour cette raison, son score ne déclenche jamais un avertissement sans un indice que tu peux voir. Tu le trouves dans les détails techniques, à titre d'information.`,
          ],
        },
        {
          title: 'Ce que ça donne',
          blocks: [
            'table',
            `Autrement dit, ${phishing.nothing} % des emails de phishing passent sans avertissement. « Rien de suspect trouvé » veut dire que la page n'a rien trouvé, et rien de plus.`,
            {
              small: `Mesuré le ${day(date)} sur les emails de validation de mailguard, ceux qui ont aussi servi à régler les seuils. Les vrais chiffres sont sans doute moins bons. Les emails personnels sont fabriqués à partir de douze textes.`,
            },
          ],
        },
        {
          title: "Ce qu'il ne voit pas",
          blocks: [
            {
              list: [
                "Un message envoyé depuis le vrai compte piraté de quelqu'un que tu connais.",
                "Un site qui vient d'être créé pour l'occasion. Contrejour ne vérifie rien en ligne.",
                "Un domaine écrit avec des lettres d'un autre alphabet qui ressemblent aux nôtres.",
                'Du texte caché par la mise en forme, ou écrit dans une image.',
                "Le texte français est moins bien lu que l'anglais. Les liens, l'expéditeur et les fichiers se vérifient de la même façon dans toutes les langues.",
              ],
            },
          ],
        },
        {
          title: 'Rien ne part',
          blocks: [
            'La page est un seul fichier. Une fois ouverte, elle a déjà le programme, le modèle et les polices, et une règle interdit au navigateur de se connecter où que ce soit depuis cette page. Coupe le wifi et recommence : ça marche pareil.',
            "Un test joue l'attaquant dans trois navigateurs et regarde ce que les serveurs reçoivent. En usage normal, rien. Si du code malveillant arrivait dans la page, il lui resterait quelques sorties, comme un changement d'adresse. Elles sont listées dans le [modèle de menace](threatModel).",
          ],
        },
        {
          title: 'Les données',
          blocks: [
            "[Phishing corpus](nazario) de Jose Nazario (CC BY 4.0) et [SpamAssassin public corpus](spamassassin). L'entraînement et les mesures du modèle sont dans [mailguard](mailguard), un autre dépôt.",
            "Louis Forrer, 2026. Fait avec Claude Code. Le code est public, et le [dépôt](story) raconte comment ça s'est passé.",
          ],
        },
      ],
      table: {
        caption: "Ce que la page dit de chaque groupe d'emails",
        emails: 'Emails',
        columns: ['Ne clique pas', 'Vérifie', "Pas d'avertissement"],
        rows: [
          { name: `${count(phishing.total)} emails de phishing`, shares: shares(phishing) },
          { name: `${count(honest.total)} emails honnêtes de 2002`, shares: shares(honest) },
          {
            name: `${count(personal.total)} messages personnels inventés`,
            shares: shares(personal),
          },
        ],
      },
    },
  });
