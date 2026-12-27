// The page is one HTML file. This module writes the parts of it, and finds them again.

/** What the page carries without running it: the browser sees a script of a type it does not know. */
export type Block = 'engine' | 'model' | 'vocabulary';

const TYPES: Record<Block, string> = {
  engine: 'text/plain',
  model: 'application/json',
  vocabulary: 'text/plain',
};

/**
 * Fails on what the HTML parser would not give back as it is. `<!--` counts, because after it a
 * `</script>` does not always end the script.
 */
function checked(content: string, name: string): string {
  const found = /<\/(?:script|style)|<!--|\r|\0/i.exec(content);
  if (found) throw new Error(`${name} contains ${JSON.stringify(found[0])}`);
  return content;
}

/** In a string, a template or a regular expression, `\x3c` is the same as `<`. */
const escapeCode = (code: string) => code.replace(/<(?=\/script|!--)/gi, '\\x3c');

export const inlineStyle = (css: string) => `<style>${checked(css, 'The style')}</style>`;

export const inlineScript = (code: string) =>
  `<script>${checked(escapeCode(code), 'The script')}</script>`;

/** `data-length` tells the page whether the block has arrived whole. */
export function dataBlock(id: Block, text: string): string {
  // JSON has no `<` outside its strings.
  const escaped = id === 'model' ? text.replaceAll('<', '\\u003c') : escapeCode(text);
  const content = checked(escaped, `The block ${id}`);
  return `<script type="${TYPES[id]}" id="${id}" data-length="${content.length}">${content}</script>`;
}

const blockPattern = (id: Block) =>
  new RegExp(`<script [^>]*id="${id}"[^>]*>([\\s\\S]*?)</script>`);

/** The licences of the fonts and of the libraries, which must travel with them. */
export function notice(text: string): string {
  if (/--!?>/.test(text)) throw new Error('The licences would end their comment early.');
  return `<!--\n${text.replaceAll('\r', '').trim()}\n-->`;
}

/** Puts the parts in place of the comments of index.html, and removes the other comments. */
export function fill(template: string, parts: Record<string, string>): string {
  const used = new Set<string>();
  const html = template.replace(/<!--\s*([\s\S]*?)\s*-->/g, (_, name: string) => {
    const part = parts[name];
    if (part === undefined) return '';
    used.add(name);
    return part;
  });
  const missing = Object.keys(parts).filter((name) => !used.has(name));
  if (missing.length > 0) throw new Error(`The template has no place for: ${missing.join(', ')}`);
  return html;
}

function find(html: string, pattern: RegExp): string {
  const content = pattern.exec(html)?.[1];
  if (content === undefined) throw new Error(`The page has no ${pattern}`);
  return content;
}

/** Only what the browser applies or runs has no attribute. */
export const inlineContents = (html: string, tag: 'script' | 'style'): string[] =>
  [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(([, text = '']) => text);

export const readBlock = (html: string, id: Block): string => find(html, blockPattern(id));

/** For the tests, which need a page with another engine. */
export function changeBlock(html: string, id: Block, change: (text: string) => string): string {
  const block = dataBlock(id, change(readBlock(html, id)));
  // A function, because a string would give a meaning to "$&".
  return html.replace(blockPattern(id), () => block);
}

/** The parts of the built page, to weigh them. */
export function partsOf(html: string) {
  const [style = ''] = inlineContents(html, 'style');
  const [script = ''] = inlineContents(html, 'script');
  const font = /data:font\/woff2;base64,[^)"']+/g;
  const end = html.indexOf('</script>') + '</script>'.length;
  return {
    /** All that the browser needs to draw the page. */
    start: html.slice(0, end),
    style: style.replace(font, ''),
    fonts: (style.match(font) ?? []).join('\n'),
    script,
    engine: readBlock(html, 'engine'),
    model: readBlock(html, 'model'),
    vocabulary: readBlock(html, 'vocabulary'),
  };
}
