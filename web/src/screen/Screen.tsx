import { useCallback, useEffect, useRef, useState } from 'react';
import type { Analyser } from '../analyser.ts';
import { examples } from '../examples.ts';
import { type Language, type Strings, translations } from '../i18n.ts';
import { EmlPage } from '../pages/EmlPage.tsx';
import { MethodPage } from '../pages/MethodPage.tsx';
import { OutsideLink } from '../pages/Rich.tsx';
import { pageTexts } from '../pages/texts.ts';
import { useView } from '../pages/useView.ts';
import type { Report } from '../report.ts';
import { REPOSITORY_URL } from '../repository.ts';
import { type Failed, onSheet, type Shown, type State } from '../state.ts';
import { Details } from './Details.tsx';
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

type Conditions = {
  state: State;
  isSlow: boolean;
  isOnline: boolean;
  /** The requests since this time. */
  requestsSince: (time: number) => number;
};

/** The line under the button: only what matters most now. */
function statusText(strings: Strings, conditions: Conditions): string {
  const { state, isSlow, isOnline, requestsSince } = conditions;
  if (isSlow) return strings.reading;
  if (!state.canRead) return strings.cannotRead;
  if (state.skipped > 0) return strings.skipped(state.skipped);
  if (!isOnline) return strings.offline;
  const sheet = onSheet(state);
  if (sheet.step === 'shown' && sheet.source.kind === 'file') {
    const { ms, openedAt } = sheet.source.email;
    return strings.readHere(ms, requestsSince(openedAt));
  }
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

  const { view: page, showMain, title: pageTitle } = useView();
  const texts = pageTexts[lang];

  const { state, dispatch, open, isSlow, requestsSince } = useEmails(options.email, analyser);
  const picker = useRef<HTMLInputElement>(null);
  /** A file can also be dropped on one of the two pages. */
  const openFiles = useCallback(
    (files: File[]) => {
      showMain();
      open(files);
    },
    [showMain, open],
  );
  const isOnline = useOnline();
  const sheet = onSheet(state);
  const report = reportOf(sheet, lang);
  const key = keyOf(sheet);

  // Each email starts with its main evidence.
  const [choice, setChoice] = useState<{ key: string; evidence: string } | null>(null);
  const selected = choice?.key === key ? choice.evidence : (report?.main ?? null);

  useDocument(options, page === 'main' ? strings.lead : texts[page].title);
  useLightKey(toggleLight, page === 'main');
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
          isHeading={page === 'main'}
          onLanguage={(chosen) => setOptions((before) => ({ ...before, lang: chosen }))}
        />
        <main className="screen" hidden={page !== 'main'}>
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
            canRead={state.canRead}
            onOpen={() => picker.current?.click()}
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
            {report?.details && (
              <Details
                details={report.details}
                strings={strings}
                ms={source?.kind === 'file' ? source.email.ms : null}
              />
            )}
            <p className="calculated">{strings.calculated}</p>
            <ul className="links">
              <li>
                <a href="#eml">{strings.links.eml}</a>
              </li>
              <li>
                <a href="#method">{strings.links.method}</a>
              </li>
              <li>
                <OutsideLink href={REPOSITORY_URL}>{strings.links.source}</OutsideLink>
              </li>
            </ul>
          </div>
          <FileBox
            fingerprint={report?.fingerprint ?? null}
            strings={strings}
            canRead={state.canRead}
            status={statusText(strings, { state, isSlow, isOnline, requestsSince })}
            picker={picker}
            onFiles={openFiles}
          >
            <Session
              opened={state.opened}
              shown={source?.kind === 'file' ? source.email.id : null}
              strings={strings}
              onShow={(id) => dispatch({ type: 'show-opened', id })}
            />
          </FileBox>
        </main>
        {page === 'eml' && <EmlPage texts={texts} titleRef={pageTitle} />}
        {page === 'method' && <MethodPage texts={texts} titleRef={pageTitle} />}
      </div>
    </>
  );
}
