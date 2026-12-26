# 0002: A CSP without 'self'

Date: 2026-12-26. Status: accepted.

## Context

The page promises that an email never leaves the device. A Content Security Policy (CSP) tells the
browser what the page may load. The usual policy allows `'self'`, our own site, for scripts, styles,
fonts and workers.

A CSP does not look at the query string of an address. So with `'self'`, hostile code in the page could
call `import('/x.js?text')`, and the text would be in the logs of our host. We measured it: 13 to 15 more
ways out in each browser, and 3 of them start from the worker, where the email is read. Such code could
come from a dependency that someone took over.

## Choice

The site is one HTML file, and its policy allows no address at all.

- The script and the style are inside the page. Each one is allowed by the hash of its content.
- The worker, the WebAssembly, the model and the vocabulary are inside too, as data that the browser does
  not run. The page starts the worker from a `blob:` address. Fonts and the icon are `data:` addresses.
- The script comes before the data, so the page is drawn while the rest is still arriving.
- The build writes the headers, because the hashes change each time. It also writes the folder that we
  deploy. The local server uses the same code for its headers, so we test what we deploy.

`make e2e` checks it in three browsers: [what can leave the page](../reports/zero-network.md).

## Refused

- **Keep `'self'` and say so in the threat model.** Honest, but we would accept a hole that we know how to
  close.
- **List exact addresses instead of `'self'`.** The query string is ignored there too.
- **A nonce instead of a hash.** It must change at each visit, so it needs a server that writes the page.

## Consequences

- It closes no way out towards another server: navigation, WebRTC and `preconnect` still pass. The threat
  model says it.
- There is no cache for each part. The whole file is downloaded again at each new version, about 1.1 MB
  with gzip. This is acceptable: people come here once in a while, for one email, and a file that did not
  change is not downloaded again. A test limits the file to 1.5 MB, and what comes before the first
  drawing to 210 KB.
- Lighthouse gives a low score for speed on a phone. It simulates the network, and its simulation waits for
  the whole file, although a browser draws the page before the end. With `--throttling-method=devtools`,
  which really slows the network down, the score is high again.
- Once the page has arrived, it needs no network. If it was cut on the way, it says that it cannot read.
- No service worker, because it needs `'self'`. So opening the page again without a network is not
  guaranteed. Someone who needs it can save the file and open it from their disk.
- A library that adds a `<style>` or loads a file at run time will not work here.
- The draft of the next CSP has `webrtc 'block'`. No browser obeys it yet, and two of them log an error
  about it, so we leave it out until it does something.
