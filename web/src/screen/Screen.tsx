import { useCallback, useState } from 'react';
import { type ExampleName, examples } from '../examples.ts';
import { translations } from '../i18n.ts';
import { EvidenceList } from './EvidenceList.tsx';
import { Examples } from './Examples.tsx';
import { FileBox } from './FileBox.tsx';
import { Header } from './Header.tsx';
import { Letter } from './Letter.tsx';
import { LightButton } from './LightButton.tsx';
import { type Options, readOptions } from './options.ts';
import './screen.css';
import { useDocument } from './useDocument.ts';
import { useLamp } from './useLamp.ts';
import { useLightKey } from './useLightKey.ts';
import { Verdict } from './Verdict.tsx';

export function Screen() {
  const [options, setOptions] = useState<Options>(() =>
    readOptions(location.search, navigator.language),
  );
  const change = useCallback(
    (part: Partial<Options>) => setOptions((before) => ({ ...before, ...part })),
    [],
  );
  const toggleLight = useCallback(
    () => setOptions((before) => ({ ...before, allLit: !before.allLit })),
    [],
  );

  const { lang, email, allLit } = options;
  const strings = translations[lang];
  const report = examples[lang][email];
  const [selected, setSelected] = useState(report.main);

  useDocument(options, strings);
  useLightKey(toggleLight);
  const lamp = useLamp({
    home: selected,
    allLit,
    host: report.sheet.from.host,
    layout: `${lang} ${email}`,
  });

  function openExample(name: ExampleName) {
    change({ email: name });
    setSelected(examples[lang][name].main);
  }

  /** Lights the passage of this evidence, and marks it in the list. */
  function select(evidence: string) {
    setSelected(evidence);
    lamp.show(evidence);
  }

  function selectInList(evidence: string) {
    select(evidence);
    lamp.scrollTo(evidence);
  }

  return (
    <>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable without a tabindex. */}
      <canvas className="world" ref={lamp.world} aria-hidden="true" />
      <div className="page">
        <Header lang={lang} strings={strings} onLanguage={(chosen) => change({ lang: chosen })} />
        <main>
          <Verdict report={report} strings={strings} />
          <Examples email={email} strings={strings} onEmail={openExample} />
          <section className="letter" aria-label={strings.email}>
            <LightButton allLit={allLit} strings={strings} onLight={toggleLight} />
            <Letter
              report={report}
              strings={strings}
              selected={selected}
              onSelect={select}
              parts={lamp.parts}
            />
          </section>
          <div className="findings">
            <EvidenceList
              report={report}
              strings={strings}
              selected={selected}
              onSelect={selectInList}
              onFocus={select}
            />
            <p className="calculated">{strings.calculated}</p>
          </div>
          <FileBox fingerprint={report.fingerprint} strings={strings} />
        </main>
      </div>
    </>
  );
}
