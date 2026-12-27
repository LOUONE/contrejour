export PATH := /opt/homebrew/opt/rustup/bin:/opt/homebrew/opt/node@24/bin:$(HOME)/.cargo/bin:$(PATH)
# With a plain /bin/bash, the make 3.81 of macOS runs simple commands without the PATH above.
SHELL := /usr/bin/env bash

# Must match the version of wasm-bindgen in Cargo.toml.
WASM_BINDGEN := 0.2.130
# The Python project, next to this one.
MAILGUARD ?= ../mailguard
WASM_IN := target/wasm32-unknown-unknown/release/contrejour_wasm.wasm
WASM_DIR := web/src/generated
WASM_OUT := $(WASM_DIR)/contrejour_wasm_bg.wasm

.PHONY: parity-raw measure-core coverage help setup setup-rust setup-web wasm lint lint-rust lint-web format test test-rust test-web build-web examples setup-e2e e2e e2e-screen e2e-network shots share-image demo serve serve-lan size text check

help:
	@echo "contrejour, available targets:"
	@echo "  setup    Install wasm-bindgen-cli $(WASM_BINDGEN) if missing, then the web dependencies"
	@echo "  wasm     Build the Rust core into $(WASM_DIR)"
	@echo "  lint     Check format and lints, Rust then web"
	@echo "  format   Fix the format"
	@echo "  test     Run all tests, and compare Rust with Python on the toy model and on the real one"
	@echo "  parity-raw  Compare Rust with Python on the raw validation emails of mailguard, and print totals"
	@echo "  measure-core  Count the levels and the evidence on the same emails, and write docs/reports/core.md"
	@echo "  coverage  Count the lines of the core that its tests run (needs rustup component add llvm-tools)"
	@echo "  setup-e2e  Download the three test browsers into web/node_modules"
	@echo "  examples  Run the core on the example emails, and write their reports"
	@echo "  e2e      Build, test the main screen, then try to send data out of it, in three browsers"
	@echo "  e2e-screen, e2e-network  Only one half of e2e"
	@echo "  build-web  Build the site in web/dist, and the same for the host in .vercel/output"
	@echo "  shots    Build, then write captures of the main screen to web/shots"
	@echo "  share-image  Build, then write web/public/og.jpg, the image that goes with a link"
	@echo "  demo     Build, then record docs/demo/contrejour.webp, the animation of the README (needs img2webp)"
	@echo "  serve    Build, then serve the site on this machine only"
	@echo "  serve-lan  The same, open to the local network, to test on a phone"
	@echo "  size     Print the raw, gzip and brotli size of the WASM and of each part of the page"
	@echo "  text     Fail on long dashes in tracked files"
	@echo "  check    Everything CI runs"

setup: setup-rust setup-web

setup-rust:
	@wasm-bindgen --version 2>/dev/null | grep -qx "wasm-bindgen $(WASM_BINDGEN)" \
		|| cargo install --locked wasm-bindgen-cli --version $(WASM_BINDGEN)

wasm:
	cargo build --locked --release --target wasm32-unknown-unknown -p contrejour-wasm
	wasm-bindgen --target web --omit-default-module-path --remove-name-section --remove-producers-section --out-dir $(WASM_DIR) $(WASM_IN)

lint: lint-rust lint-web

lint-rust:
	cargo fmt --all --check
	cargo clippy --locked --workspace --all-targets -- -D warnings

test: test-rust test-web

test-rust:
	cargo test --locked --workspace

# Totals only, on the validation rows of mailguard. It reads real emails, which stay on one machine.
parity-raw:
	cargo build --locked --release -p contrejour-cli
	cd $(MAILGUARD) && MAILGUARD_DATA_DIR=$(HOME)/mailguard-data uv run python $(CURDIR)/scripts/parity_raw.py

measure-core:
	cargo build --locked --release -p contrejour-cli --features "$(FEATURES)"
	cd $(MAILGUARD) && MAILGUARD_DATA_DIR=$(HOME)/mailguard-data uv run python $(CURDIR)/scripts/measure_core.py

coverage:
	python3 scripts/coverage_core.py

size: build-web
	@echo "WASM alone"
	@printf "raw     %8d bytes\n" $$(wc -c < $(WASM_OUT))
	@printf "gzip    %8d bytes\n" $$(gzip -9 -n -c $(WASM_OUT) | wc -c)
	@printf "brotli  %8d bytes\n" $$(brotli -q 11 -c $(WASM_OUT) | wc -c)
	@cd web && npm run --silent size

text:
	python3 scripts/check_text.py

check: lint test size text build-web

# The web app imports the generated WASM, so its steps build it first.
setup-web:
	cd web && npm ci

format:
	cargo fmt --all
	cd web && npm run format

lint-web: wasm
	cd web && npm run lint

build-web: wasm
	cd web && npm run build

# To run again when the core or the model changes. A test compares.
examples: wasm
	cd web && npm run examples

# Some tests read the built files.
test-web: build-web
	cd web && npm test

# Browsers stay in web/node_modules: the shared cache of Playwright belongs to other projects too.
# `make setup` deletes web/node_modules, so run setup-e2e again after it.
setup-e2e e2e e2e-screen e2e-network shots share-image demo: export PLAYWRIGHT_BROWSERS_PATH := 0

setup-e2e:
	cd web && npm run setup:e2e

# Not part of check: it takes more than a minute. It writes docs/reports/zero-network.md.
e2e: build-web
	cd web && npm run e2e

# CI runs each half and each browser on its own machine, for example:
#   make e2e-screen BROWSER=firefox WORKERS=2
E2E_OPTIONS = $(if $(filter command line,$(origin BROWSER)),--project=$(BROWSER)) $(if $(WORKERS),--workers=$(WORKERS))

e2e-screen: build-web
	cd web && npm run e2e -- screen scene open one-file $(E2E_OPTIONS)

e2e-network: build-web
	cd web && npm run e2e -- zero-network $(E2E_OPTIONS)

shots: build-web
	cd web && npm run --silent shots

share-image: build-web
	cd web && npm run --silent share-image

demo: build-web
	cd web && npm run --silent demo

serve: build-web
	cd web && npm run --silent serve

serve-lan: build-web
	cd web && npm run --silent serve -- --host 0.0.0.0
