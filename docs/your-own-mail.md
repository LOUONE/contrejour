# Try it on your own mail

The corpus behind the published numbers is old. Your mailbox is not. This command reads it on your
computer and prints totals: no subject, no address, no name of a file. It uses no network.

## 1. Export, outside this folder

**Keep the mail out of the repository.** Git remembers what it saw, even after you delete it, and one
wrong `git add` would publish letters that other people wrote to you. Use a folder like `~/my-mail`,
not one that a cloud service copies, and delete it when you are done.

Take legitimate mail only. Leave out the spam folder and the mail that you sent, or read them in a
second run. Otherwise you cannot tell a false alarm from a good catch.

- **Gmail.** Open <https://takeout.google.com>, deselect everything, then select Mail. In "All Mail data
  included", untick "Include all messages in Mail" and choose the labels you want, for example Inbox. You
  receive an archive with one `.mbox` file per label. If you take several labels, a message can be counted
  twice.
- **Proton Mail.** Use the Proton Mail Export Tool, from Proton's website. It writes one `.eml` file per
  message, and small `.json` files that the survey skips.

## 2. Run

From the root of the repository:

```
cargo run --release -p contrejour-cli -- survey ~/my-mail
```

You can give several folders and files. The folders inside are read too. 2,000 messages take a few
seconds.

`--split` also prints the totals for two halves of the senders. A sender is always in the same half. If
you change a rule after reading the first half, the second one tells you if the change was luck.

## 3. Read the totals

- **could not be read**: empty, over 25 MB, without any header, or a file that did not open.
- **level**: on legitimate mail, each `alert` and each `doubt` is a false alarm. `nothing` does not mean
  that a message is harmless, only that no reason was found.
- **95% interval**: the share that other mail like yours could have. 0 of 100 gives 0% to 3.7%, so a
  small mailbox proves little. It is too narrow when a few senders wrote most of the messages.
- **evidence**: how many messages have each kind, and how many pieces there are in all. A message has at
  most five of one kind. `known-wording` and `remote-image` never change a level.
- **time**: per message, with every core of the computer busy. One message alone is faster.

The totals still say something about you, like how many messages you keep. Read them before you share
them.
