# Data

`public_suffixes.txt` is made from the [Public Suffix List](https://publicsuffix.org), version
2026-10-22_08-36-41_UTC, commit 8437e5262f13305f94087abe699b4fe2be1d1de8.

- Original file: <https://publicsuffix.org/list/public_suffix_list.dat>. The exact copy we used is in
  mailguard, in `src/mailguard/features/data/public_suffix_list.dat`.
- What changed: `scripts/pack_psl.py` removes the comments, writes every label in the ASCII form of
  IDNA, and groups the rules by parent. No rule is added or removed.

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the
MPL was not distributed with this file, You can obtain one at <https://mozilla.org/MPL/2.0/>.

That licence covers `public_suffixes.txt` only. The code around it is under the licence of the repo.
