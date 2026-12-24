# 0002: A CSP without 'self'

Date: 2026-12-24. Status: proposed.

## Context

The brief's CSP forbids `fetch`, but allows scripts, styles, fonts, workers and the manifest from
`'self'`, our own site. A CSP does not look at the query string of a URL. So code running in the page
can send text to our site with `import('/x.js?text')`, and it would end up in the logs of our host.

`make e2e` measured it, see [the report](../reports/zero-network.md). Current CSP: 26 attempts pass in
Chromium, 24 in Firefox, 25 in WebKit. Three of them, in each browser, start from the worker, where
the email is read.

In normal use, nothing is sent. These attempts need hostile code inside our page: a compromised
dependency, or a modified version of the app.

## Choice

Remove `'self'`. The page becomes one HTML file. Its script and its style are allowed by their hash,
the worker starts from a `blob:` URL, fonts and images are `data:` URLs.

The test runs this variant too. It works in the three browsers, online and offline, for the same
weight (157,754 bytes with brotli, 158,134 today). 11 attempts still pass in each browser, none of
them from the worker.

## Refused

- **Keep `'self'` and say so in the threat model.** Honest, but we would accept a hole that we know
  how to close.
- **List exact paths instead of `'self'`.** The query string is ignored there too.

## Consequences

- The brief already refuses `img-src 'self'` for this reason. This applies it to everything.
- It closes no leak towards another server: navigation, WebRTC and `preconnect` still pass, with both
  policies. `webrtc 'block'` had no effect in the three browsers. The threat model must say it.
- The hash changes with each build, so the build has to write the header. `vercel.json` can no longer
  hold it by hand.
- No service worker, because it needs `'self'`. The analysis works offline once the page is open, but
  opening the page again without a network is not guaranteed.
- One file means no separate cache for each part. A new version downloads everything again.
