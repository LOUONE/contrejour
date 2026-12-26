import type { ReactNode, Ref } from 'react';
import './pages.css';
import { MAIN_HASH } from './view.ts';

type Props = {
  back: string;
  title: string;
  lead: string;
  /** The page moves the focus here when it opens. */
  titleRef: Ref<HTMLHeadingElement>;
  children: ReactNode;
};

/** One wide sheet of paper on the landscape. */
export function Page({ back, title, lead, titleRef, children }: Props) {
  return (
    <main className="leaf" data-testid="page">
      <a className="back" href={MAIN_HASH}>
        {back}
      </a>
      <h1 ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      <p className="leaf-lead">{lead}</p>
      {children}
    </main>
  );
}
