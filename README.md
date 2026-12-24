# Contrejour

Drop a suspicious email and see what it hides: where its links really go, who really sent it.
The analysis runs in the browser, with a Rust core compiled to WebAssembly.

**Status: phase 0, prototype.** The page is throwaway. It only shows that the core can read an email
in the browser, and how long that takes.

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
make setup-e2e  # download the three test browsers into web/node_modules
make e2e      # try to send data out of the page, in three browsers
```

`make` alone lists the targets.

## Layout

| Path | Role |
|---|---|
| `crates/core` | Reads the email. Pure Rust, no web dependency. |
| `crates/wasm` | Thin layer that gives the core to JavaScript. |
| `web` | The page, the worker that runs the WASM, and the local server. |
| `vercel.json` | The only place where the HTTP headers are written. |
| `docs/adr` | Decisions, one page each. |
| `BRIEF.md` | The product brief, in French. |

## Licence

MIT
