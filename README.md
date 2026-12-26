# Contrejour

Drop a suspicious email and see what it hides: where its links really go, who really sent it.
The analysis runs in the browser, with a Rust core compiled to WebAssembly.

**Status: phase 1, design.** The main screen is real, but its three reports are made up: it does not
read your files yet. You hold the email against the sun, and what it hides appears between its lines.
The landscape is not a picture: a small program draws it on your device. The page of phase 0, in
`web/prototype`, does read files, and the network test runs on that page.

A Content Security Policy forbids the page to make network requests. It does not stop everything:
`make e2e` tries to send data out in three browsers, and writes what passed in
[docs/reports/zero-network.md](docs/reports/zero-network.md).

## Run it

You need `rustup`, `make`, `python3`, `brotli` and Node 24.

```
make setup    # install the pinned wasm-bindgen-cli and the web dependencies
make test     # run the tests
make check    # everything CI runs
make serve    # build, then open http://127.0.0.1:4173
make shots    # captures of the main screen, in web/shots
make setup-e2e  # download the three test browsers into web/node_modules
make e2e      # try to send data out of the page, in three browsers
```

`make` alone lists the targets.

## Layout

| Path | Role |
|---|---|
| `crates/core` | Reads the email. Pure Rust, no web dependency. |
| `crates/wasm` | Thin layer that gives the core to JavaScript. |
| `web/src/screen` | The main screen: the sheet, the lamp, the verdict, the evidence. |
| `web/src/scene` | The landscape and the paper, drawn on the graphics card. |
| `web/src/envelope` | The envelope and its pattern, one per email. |
| `web/src/report.ts` | What the core tells the interface. |
| `web/src/worker` | Runs the WASM away from the page. |
| `web/prototype` | The throwaway page of phase 0. |
| `vercel.json` | The only place where the HTTP headers are written. |
| `DESIGN.md` | The identity: colours, fonts, layout, components. |
| `docs/design.md` | How the main screen behaves, and why. |
| `docs/adr` | Decisions, one page each. |
| `BRIEF.md` | The product brief, in French. |

## Licence

MIT
