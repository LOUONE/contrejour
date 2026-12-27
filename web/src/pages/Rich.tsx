import { LINKS, type LinkName } from './links.ts';

/** A link to another site. The tab stays the same, and the site does not learn where you come from. */
export function OutsideLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} rel="noreferrer noopener">
      {children}
    </a>
  );
}

const isLink = (name: string): name is LinkName => Object.hasOwn(LINKS, name);

/** One of our own texts, where `[words](name)` is a link of links.ts. Never for a text of an email. */
export function Rich({ text }: { text: string }) {
  // The two groups of the expression stay in the list: a text, then the words and the name of a link.
  const parts = text.split(/\[([^\]]+)\]\((\w+)\)/);
  return parts.map((part, index) => {
    if (index % 3 === 2) return null;
    const name = parts[index + 1];
    if (index % 3 === 0 || !name || !isLink(name)) return part;
    return (
      <OutsideLink key={name} href={LINKS[name]}>
        {part}
      </OutsideLink>
    );
  });
}
