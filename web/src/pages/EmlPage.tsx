import type { Ref } from 'react';
import { Page } from './Page.tsx';
import { Rich } from './Rich.tsx';
import type { PageTexts } from './texts.ts';

type Props = { texts: PageTexts; titleRef: Ref<HTMLHeadingElement> };

/** How to get an .eml file. */
export function EmlPage({ texts: { back, eml }, titleRef }: Props) {
  return (
    <Page back={back} title={eml.title} lead={eml.lead} titleRef={titleRef}>
      <p>{eml.before}</p>
      <div className="services">
        {eml.services.map(({ name, steps, note }) => (
          <section key={name}>
            <h2>{name}</h2>
            <ol>
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {note && <p className="small">{note}</p>}
          </section>
        ))}
      </div>
      <p className="small">{eml.end}</p>
      <ul className="help">
        {eml.help.map((link) => (
          <li key={link}>
            <Rich text={link} />
          </li>
        ))}
      </ul>
    </Page>
  );
}
