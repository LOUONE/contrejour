// A made-up phishing email. The names, domains and IP address are reserved for documentation.
// The page only shows it as text: its link is never clickable.

const LINES = [
  'From: "Service Client PayPal" <alerte@secure-paypal.example>',
  'To: camille@maison.example',
  'Subject: =?utf-8?Q?Votre_compte_a_=C3=A9t=C3=A9_limit=C3=A9?=',
  'Date: Mon, 07 Dec 2026 08:14:00 +0100',
  'Message-ID: <exemple-1@secure-paypal.example>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="limite"',
  '',
  '--limite',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: 8bit',
  '',
  'Bonjour,',
  '',
  'Nous avons remarqué une connexion inhabituelle. Votre compte est limité.',
  'Confirmez votre identité sous 24 heures : www.paypal.com',
  '',
  "L'équipe PayPal",
  '--limite',
  'Content-Type: text/html; charset=utf-8',
  'Content-Transfer-Encoding: 8bit',
  '',
  '<p>Bonjour,</p>',
  '<p>Nous avons remarqué une connexion inhabituelle. Votre compte est <b>limité</b>.</p>',
  '<p>Confirmez votre identité sous 24 heures :',
  '<a href="http://198.51.100.23/login">www.paypal.com</a></p>',
  "<p>L'équipe PayPal</p>",
  '--limite--',
  '',
];

export const EXAMPLE_EMAIL = LINES.join('\r\n');
