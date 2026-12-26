# Threat model

What Contrejour protects, from whom, and where it stops. Each protection names the test that checks it.
If you find a line here that is not true, please open an issue.

## What is worth protecting

An email says a lot more than its text. The file also has your address, the names of the people in copy,
the names of the attached files, and links that were made for you alone. Opening one of those links, or
only loading an image, tells the sender that the address works and that someone is reading.

The fact that you are checking an email at all is information too. Your employer, your bank or an abusive
partner might like to know it.

## From whom

| Who | What they control | What they want |
|---|---|---|
| The author of the email | Every byte of the file you open | To run code in the page, to be told that you opened it, or to look harmless |
| Us, or someone who takes over the site | The program that you download | Your email |
| The host and the network | The delivery of the page | To know who visits. They see that you opened the page, not what you did with it |
| A browser extension | Everything on the page | It depends on the extension |

## What protects you

| Rule | What it stops | Checked by |
|---|---|---|
| The page is one file, and its Content Security Policy allows no connection: `default-src 'none'`, `connect-src 'none'`, and only the script and the style whose hash is in the policy | `fetch`, beacons, images, fonts, sockets and frames, towards any server, ours included | `web/e2e/zero-network.e2e.ts` plays the attacker in three browsers and reads what the servers received. Results: [zero-network.md](reports/zero-network.md) |
| The email is read by a Rust core compiled to WebAssembly, in a worker | A broken file cannot write outside the memory of the core. `unsafe` is forbidden in our code | Property tests send random bytes and shuffled emails |
| Nothing from the email becomes HTML. The core returns text, and React shows text | Scripts, styles and forms hidden in an email | Tests with hostile emails |
| No image is loaded, and no link of the email can be clicked | The sender learning that you opened it | The same network test |
| Hidden and reversed characters are shown | A file called `invoice_exe.pdf` that is really `invoice_fdp.exe` | Unit tests of `visible()` |
| The worker is stopped after 5 seconds, and files over 25 MB are refused | An email made to freeze the page | Tests of `analyser.ts` |

## What does not protect you

**The policy has holes that we cannot close.** If hostile code ran in the page, it could still leave by a
navigation, by WebRTC, or by asking the browser to preconnect to a server whose name carries the data. We
measured it: 11 attempts out of 100 pass in each browser. In normal use nothing uses them, and the test
checks that the servers receive nothing.

**You trust the page that is served today.** We could change it tomorrow, and so could someone who steals our
access to the host. The source is public and the page is a single file, so it can be compared with a build
of the source. Few people will do it. Someone who really needs this should save the file and use their copy.

**An extension can read the page**, like any other page.

**The analysis can be wrong**, and that is the most likely problem of all. An attacker who writes from a real
hacked account, without a link or a deadline, leaves nothing to see. The numbers are in
[core.md](reports/core.md).

## The promise

> Your email stays on your device. The page looks for signs of a trick and shows them to you.

We never say that an email is safe, and no screen says it either. A test searches the texts for the word.
