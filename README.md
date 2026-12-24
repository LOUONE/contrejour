# Contrejour

Drop a suspicious email and see what it hides: where its links really go, who really sent it.
The analysis runs in the browser, with a Rust core compiled to WebAssembly.

**Status: phase 0, prototype.** There is no web app yet. The core only reads an email and counts
what is in it.

The plan is that the page is not allowed to send anything: a Content Security Policy will forbid
network requests, and a test will check it. See [the phase 0 plan](docs/plan/phase-0.md).

## Run it

You need `rustup`, `make`, `python3` and `brotli`.

```
make setup    # install the pinned wasm-bindgen-cli
make test     # run the tests
make check    # everything CI runs
```

`make` alone lists the targets.

## Layout

| Path | Role |
|---|---|
| `crates/core` | Reads the email. Pure Rust, no web dependency. |
| `crates/wasm` | Thin layer that gives the core to JavaScript. |
| `docs/adr` | Decisions, one page each. |
| `BRIEF.md` | The product brief, in French. |

## Licence

MIT
