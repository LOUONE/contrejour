# 0001: Two repos and a versioned artifact

Date: 2026-12-24. Status: accepted.

## Context

`mailguard` already exists. It is the laboratory, in Python: data, training, evaluation. Contrejour
is the product: a Rust core, a React app, a deployment. The stack, the CI and the reader are
different. Contrejour needs the model that mailguard trains.

## Choice

Two repos. The only link is a versioned artifact that mailguard produces and Contrejour copies into
`artifact/`:

| File | Content |
|---|---|
| `model.json` | Trees, calibration, thresholds, version, mailguard commit |
| `vocab.bin` | 64-bit hashes of the terms, and their IDF weights |
| `golden/features/` | Parsed synthetic emails, with their features, score and contributions |
| `golden/raw/` | Synthetic `.eml` files, with the expected result from end to end |

## Refused

One repo for both. mailguard keeps its own roadmap, and a visitor should understand Contrejour on
its own in 30 seconds.

## Consequences

- The golden files show whether the Rust core and the Python code agree.
- A new model means a new artifact, exported from mailguard and copied here.
- Changes to mailguard go through a branch and a PR there, and never change how its served model
  behaves.
- The artifact does not exist yet. It comes in phase 2.
