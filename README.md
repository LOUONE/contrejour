# Contrejour

Drop a suspicious email and see what it hides: where its links really go, who really sent it.
The analysis runs in the browser, with a Rust core compiled to WebAssembly.

The page reads your `.eml` files. You hold the email against the sun, and what it hides appears between
its lines. The landscape is not a picture: a small program draws it on your device. The three examples
are made-up emails, in `web/src/examples`, and their reports come from the same core.

The site is one HTML file, and its Content Security Policy forbids the page to make network requests. It
does not stop everything:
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
make e2e      # test the page, and try to send data out of it, in three browsers
make share-image  # after a change of the screen: take the image that goes with a link again
make examples # after a change of the core: write the reports of the examples again
```

`make` alone lists the targets.

`make build-web` also writes `.vercel/output`, ready for `vercel deploy --prebuilt`: the files that are
deployed are the files that were tested.

## Layout

| Path | Role |
|---|---|
| `crates/core` | Reads the email. Pure Rust, no web dependency. |
| `crates/wasm` | Thin layer that gives the core to JavaScript. |
| `web/src/screen` | The main screen: the sheet, the lamp, the verdict, the evidence. |
| `web/src/scene` | The landscape and the paper, drawn on the graphics card. |
| `web/src/envelope` | The envelope and its pattern, one per email. |
| `web/src/report.ts` | What the core tells the interface. |
| `web/src/state.ts` | What the screen shows, and the emails of the session. |
| `web/src/worker` | Runs the core and its model away from the page. |
| `web/src/examples` | The example emails, and their reports. |
| `web/build` | Makes the one HTML file, its headers, and the folder that we deploy. |
| `DESIGN.md` | The identity: colours, fonts, layout, components. |
| `docs/design.md` | How the main screen behaves, and why. |
| `docs/adr` | Decisions, one page each. |
| `BRIEF.md` | The product brief, in French. |

## Licence

MIT
