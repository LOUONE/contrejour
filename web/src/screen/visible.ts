/**
 * An attacker can hide characters in a name or a link: some take no space, others turn the reading
 * direction around. This shows them, for example as [U+202E].
 */

/** Useful inside emojis, where they do not hide anything: the joiner and the emoji style mark. */
const HARMLESS =
  /(?<=\p{Extended_Pictographic}\uFE0F?|\p{Emoji_Modifier})\u200D(?=\p{Extended_Pictographic})|(?<=\p{Extended_Pictographic})\uFE0F/u;

/** Control characters except the newline, then everything Unicode says to draw as nothing. */
const HIDDEN = /(?!\n)[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\uFFF9-\uFFFB]/u;

const EITHER = new RegExp(`(${HARMLESS.source})|${HIDDEN.source}`, 'gu');

const marker = (character: string) =>
  `[U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`;

/** To use on every string that comes from the email. */
export function visible(text: string): string {
  return text.replace(EITHER, (character, harmless?: string) => harmless ?? marker(character));
}
