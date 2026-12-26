import { useCallback, useState } from 'react';
import { type ExampleName, examples } from '../examples.ts';
import { translations } from '../i18n.ts';
import { EvidenceList } from './EvidenceList.tsx';
import { FileBox } from './FileBox.tsx';
import { Header } from './Header.tsx';
import { Letter } from './Letter.tsx';
import { type Options, readOptions } from './options.ts';
import './screen.css';
import { Tools } from './Tools.tsx';
import { TrialBar } from './TrialBar.tsx';
import { useLamp } from './useLamp.ts';
import { useLightKey } from './useLightKey.ts';
import { useRoom } from './useRoom.ts';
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

  const strings = translations[options.lang];
  const report = examples[options.lang][options.email];
  const [selected, setSelected] = useState(report.main);

  useRoom(options, strings);
  useLightKey(toggleLight);
  const lamp = useLamp(selected, Object.values(options).join());

  function openExample(email: ExampleName) {
    change({ email });
    setSelected(examples[options.lang][email].main);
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
      <div className="night" />
      <TrialBar options={options} strings={strings} onChange={change} />
      <div className="page">
        <Header lang={options.lang} strings={strings} onLanguage={(lang) => change({ lang })} />
        <main>
          <Verdict report={report} strings={strings} />
          <section className="letter" aria-label={strings.email}>
            <Tools
              options={options}
              strings={strings}
              onEmail={openExample}
              onLight={toggleLight}
            />
            <Letter
              report={report}
              strings={strings}
              selected={selected}
              onSelect={select}
              parts={lamp.parts}
            />
          </section>
          <EvidenceList
            report={report}
            strings={strings}
            selected={selected}
            onSelect={selectInList}
            onFocus={select}
          />
          <FileBox fingerprint={report.fingerprint} strings={strings} />
        </main>
      </div>
    </>
  );
}
