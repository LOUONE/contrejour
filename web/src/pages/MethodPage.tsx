import type { Ref } from 'react';
import { Page } from './Page.tsx';
import { Rich } from './Rich.tsx';
import type { Block, PageTexts, Table } from './texts.ts';

function Results({ table: { caption, emails, columns, rows } }: { table: Table }) {
  return (
    <table>
      <caption className="for-screen-readers">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="for-screen-readers">{emails}</span>
          </th>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, shares }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {columns.map((column, index) => (
              <td key={column}>{shares[index]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Props = { texts: PageTexts; titleRef: Ref<HTMLHeadingElement> };

/** What the program does, and what it misses. */
export function MethodPage({ texts: { back, method }, titleRef }: Props) {
  function renderBlock(block: Block, index: number) {
    if (block === 'table') return <Results key={index} table={method.table} />;
    if (typeof block === 'string') {
      return (
        <p key={index}>
          <Rich text={block} />
        </p>
      );
    }
    if ('small' in block) {
      return (
        <p key={index} className="small">
          {block.small}
        </p>
      );
    }
    return (
      <ul key={index}>
        {block.list.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }

  return (
    <Page back={back} title={method.title} lead={method.lead} titleRef={titleRef}>
      {method.sections.map(({ title, blocks }) => (
        <section className="chapter" key={title}>
          <h2>{title}</h2>
          <div>{blocks.map(renderBlock)}</div>
        </section>
      ))}
    </Page>
  );
}
