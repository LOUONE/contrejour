# Contrejour

Drop a suspicious email and see what it hides: where its links really go, who really sent it.
The analysis runs in the browser, with a Rust core compiled to WebAssembly.

**Status: phase 0, prototype.** The page is throwaway. It only shows that the core can read an email
in the browser, and how long that takes.

A Content Security Policy forbids the page to make network requests. The test that proves it is not
written yet. See [the phase 0 plan](docs/plan/phase-0.md).

## Run it

You need `rustup`, `make`, `python3`, `brotli` and Node 24.

```
make setup    # install the pinned wasm-bindgen-cli and the web dependencies
make test     # run the tests
make check    # everything CI runs
make serve    # build, then open http://127.0.0.1:4173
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
