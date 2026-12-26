import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analyser } from '../analyser.ts';
import { examples } from '../examples.ts';
import { type Language, type Strings, translations } from '../i18n.ts';
import type { Report } from '../report.ts';
import { type Failed, onSheet, type Shown, type State } from '../state.ts';
import { EvidenceList } from './EvidenceList.tsx';
import { Examples } from './Examples.tsx';
import { FileBox } from './FileBox.tsx';
import { Header } from './Header.tsx';
import { Letter } from './Letter.tsx';
import { LightButton } from './LightButton.tsx';
import { type Options, readOptions } from './options.ts';
import { Session } from './Session.tsx';
import './screen.css';
import { useDocument } from './useDocument.ts';
import { useEmails } from './useEmails.ts';
import { scrollIfHidden, useLamp } from './useLamp.ts';
import { useLightKey } from './useLightKey.ts';
import { useOnline } from './useOnline.ts';
import { Failure, Verdict } from './Verdict.tsx';

/** Null after a failure: there is no email to show. */
function reportOf(sheet: Shown | Failed, lang: Language): Report | null {
  if (sheet.step === 'failed') return null;
  const { source } = sheet;
  return source.kind === 'example' ? examples[lang][source.name] : source.email.report;
}

/** The same for one email in both languages, and different for two emails. */
function keyOf(sheet: Shown | Failed): string {
  if (sheet.step === 'failed') return 'failed';
  const { source } = sheet;
  return source.kind === 'example' ? source.name : `file ${source.email.id}`;
}

type Conditions = { state: State; isSlow: boolean; isOnline: boolean };

/** The line under the button: only what matters most now. */
function statusText(strings: Strings, { state, isSlow, isOnline }: Conditions): string {
  if (isSlow) return strings.reading;
  if (!state.canRead) return strings.cannotRead;
  if (state.skipped > 0) return strings.skipped(state.skipped);
  if (!isOnline) return strings.offline;
  return strings.privacy;
}

export function Screen({ analyser }: { analyser: Promise<Analyser> }) {
  const [options, setOptions] = useState<Options>(() =>
    readOptions(location.search, navigator.language),
  );
  const toggleLight = useCallback(
    () => setOptions((before) => ({ ...before, allLit: !before.allLit })),
    [],
  );
  const { lang, allLit } = options;
  const strings = translations[lang];

  const { state, dispatch, open, isSlow } = useEmails(options.email, analyser);
  const isOnline = useOnline();
  const sheet = onSheet(state);
  const report = reportOf(sheet, lang);
  const key = keyOf(sheet);

  // Each email starts with its main evidence.
  const [choice, setChoice] = useState<{ key: string; evidence: string } | null>(null);
  const selected = choice?.key === key ? choice.evidence : (report?.main ?? null);

  useDocument(options, strings);
  useLightKey(toggleLight);
  const lamp = useLamp({
    home: selected,
    allLit,
    host: report?.sheet.from.host ?? '',
    layout: `${lang} ${key}`,
  });

  const title = useRef<HTMLHeadingElement>(null);
  const { view } = state;
  // An answer about a file of the reader takes the focus. An example leaves it on its button.
  const takesFocus =
    view.step === 'failed' || (view.step === 'shown' && view.source.kind === 'file');
  // biome-ignore lint/correctness/useExhaustiveDependencies: each view is a new answer, even about the same file.
  useEffect(() => {
    if (!takesFocus || !title.current) return;
    title.current.focus({ preventScroll: true });
    scrollIfHidden(title.current, 'start');
  }, [view]);

  /** Lights the passage of this evidence, and marks it in the list. */
  function select(evidence: string) {
    setChoice({ key, evidence });
    lamp.show(evidence);
  }

  function selectInList(evidence: string) {
    select(evidence);
    lamp.scrollTo(evidence);
  }

  const source = sheet.step === 'shown' ? sheet.source : null;
  return (
    <>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable without a tabindex. */}
      <canvas className="world" ref={lamp.world} aria-hidden="true" />
      <div className="page">
        <Header
          lang={lang}
          strings={strings}
          onLanguage={(chosen) => setOptions((before) => ({ ...before, lang: chosen }))}
        />
        <main>
          {sheet.step === 'failed' && <Failure failed={sheet} strings={strings} titleRef={title} />}
          {report && (
            <Verdict
              report={report}
              strings={strings}
              isFocused={source?.kind === 'file'}
              titleRef={title}
            />
          )}
          <Examples
            email={source?.kind === 'example' ? source.name : null}
            strings={strings}
            onEmail={(name) => dispatch({ type: 'show-example', name })}
          />
          <section className="letter" aria-label={strings.email}>
            {report && <LightButton allLit={allLit} strings={strings} onLight={toggleLight} />}
            <Letter
              report={report}
              strings={strings}
              selected={selected}
              onSelect={select}
              parts={lamp.parts}
            />
          </section>
          <div className="findings">
            {report && (
              <EvidenceList
                report={report}
                strings={strings}
                selected={selected}
                onSelect={selectInList}
                onFocus={select}
              />
            )}
            <p className="calculated">{strings.calculated}</p>
          </div>
          <FileBox
            fingerprint={report?.fingerprint ?? null}
            strings={strings}
            canRead={state.canRead}
            status={statusText(strings, { state, isSlow, isOnline })}
            onFiles={open}
          >
            <Session
              opened={state.opened}
              shown={source?.kind === 'file' ? source.email.id : null}
              strings={strings}
              onShow={(id) => dispatch({ type: 'show-opened', id })}
            />
          </FileBox>
        </main>
      </div>
    </>
  );
}
