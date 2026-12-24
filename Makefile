export PATH := /opt/homebrew/opt/rustup/bin:/opt/homebrew/opt/node@24/bin:$(HOME)/.cargo/bin:$(PATH)
# With a plain /bin/bash, the make 3.81 of macOS runs simple commands without the PATH above.
SHELL := /usr/bin/env bash

# Must match the version of wasm-bindgen in Cargo.toml.
WASM_BINDGEN := 0.2.130
WASM_IN := target/wasm32-unknown-unknown/release/contrejour_wasm.wasm
WASM_DIR := web/src/generated
WASM_OUT := $(WASM_DIR)/contrejour_wasm_bg.wasm
HAS_WEB := $(wildcard web/package.json)
NO_WEB = @echo "Skipped $@: web/package.json does not exist yet."

.PHONY: help setup setup-rust setup-web wasm lint lint-rust lint-web format test test-rust test-web build-web size text check

help:
	@echo "contrejour, available targets:"
	@echo "  setup    Install wasm-bindgen-cli $(WASM_BINDGEN) if missing, then the web dependencies"
	@echo "  wasm     Build the Rust core into $(WASM_DIR)"
	@echo "  lint     Check format and lints, Rust then web"
	@echo "  format   Fix the format"
	@echo "  test     Run all tests"
	@echo "  size     Print the raw, gzip and brotli size of the WASM"
	@echo "  text     Fail on long dashes in tracked files"
	@echo "  check    Everything CI runs"

setup: setup-rust setup-web

setup-rust:
	@wasm-bindgen --version 2>/dev/null | grep -qx "wasm-bindgen $(WASM_BINDGEN)" \
		|| cargo install --locked wasm-bindgen-cli --version $(WASM_BINDGEN)

wasm:
	cargo build --locked --release --target wasm32-unknown-unknown -p contrejour-wasm
	wasm-bindgen --target web --remove-name-section --remove-producers-section --out-dir $(WASM_DIR) $(WASM_IN)

lint: lint-rust lint-web

lint-rust:
	cargo fmt --all --check
	cargo clippy --locked --workspace --all-targets -- -D warnings

test: test-rust test-web

test-rust:
	cargo test --locked --workspace

size: wasm
	@printf "raw     %8d bytes\n" $$(wc -c < $(WASM_OUT))
	@printf "gzip    %8d bytes\n" $$(gzip -9 -n -c $(WASM_OUT) | wc -c)
	@printf "brotli  %8d bytes\n" $$(brotli -q 11 -c $(WASM_OUT) | wc -c)

text:
	python3 scripts/check_text.py

check: lint test size text build-web

# The web app imports the generated WASM, so its steps build it first.
ifneq ($(HAS_WEB),)
setup-web:
	cd web && npm ci

format:
	cargo fmt --all
	cd web && npm run format

lint-web: wasm
	cd web && npm run lint

test-web: wasm
	cd web && npm test

build-web: wasm
	cd web && npm run build
else
setup-web lint-web test-web build-web:
	$(NO_WEB)

format:
	cargo fmt --all
	@echo "Skipped the web format: web/package.json does not exist yet."
endif
