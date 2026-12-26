// The deployment, in the format of the Build Output API of Vercel, version 3.
// https://vercel.com/docs/build-output-api/configuration

import { headersFor } from './headers.ts';

/** The two rules never match the same path, so the headers of one never mix with the other's. */
export function outputConfig(page: string, notFound: string) {
  return {
    version: 3,
    routes: [
      {
        src: '^/(?:index\\.html)?$',
        headers: headersFor(page),
        caseSensitive: true,
        continue: true,
      },
      {
        src: '^/(?!(?:index\\.html)?$).*$',
        headers: headersFor(notFound),
        caseSensitive: true,
        continue: true,
      },
      // From here on, only the paths that have no file.
      { handle: 'error' },
      { status: 404, src: '^/.*$', dest: '/404.html' },
    ],
  };
}
