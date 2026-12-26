# Working with a coding agent

I built Contrejour with Claude Code. I set the direction, chose
between what it showed me, and decided when something was good enough. This page is about how that went,
because the way of working mattered more than the prompts.

## The rules it worked under

It got a brief and a list of rules before the first line of code. The ones that turned out to matter:

- **Never read a real email.** Scripts may open the corpora, and they only print totals.
- **Every published number comes from a script** that is in the repository.
- **A parity test is never edited to make it pass.** If Rust and Python differ, Rust is wrong.
- **No new permission in the security policy** to make a library work. Find another library.
- **Say first what failed** or was not checked.
- Each decision that is hard to undo gets a [one-page record](adr), with what was refused.

## What it got wrong, and what caught it

**"Nothing can leave the page."** That was the sentence in the plan. We wrote a test that plays the
attacker in three browsers and reads what the servers receive. It found that WebRTC and a plain change of
address pass through a Content Security Policy that allows no connection. The code did not change much that
day. The promise did.

**A cause that sounded right.** Nine verdicts out of 2,113 differed between Rust and Python. The agent
blamed the order of an addition, with a good explanation. I would have believed it. Asked to prove it by
making the same change in Python, it found 0 cases out of 10. A cause is only a cause if you can make the
problem go away.

**A green test that tested nothing.** It said it checked the English version of the screen, and the page
had stayed in French. Since then, a new test has to fail once before we trust it.

**A test that failed 4 times out of 240.** Running it again would have been easy. The error was real:
Safari starts a script before the stylesheet has arrived, the other browsers wait, and the page was
measuring itself without any style. Delaying the file by one second made it fail every time.

**One wrong bit.** The JSON reader of Rust, with its default settings, misreads the last bit of 4,757 of the
30,507 decimals in the model. Nobody would see it by reading the code. The parity test did, because a
decision tree compares numbers, and "almost equal" can fall on the other side.

## What I would tell someone starting

The agent is fast at writing code and just as fast at explaining why it is right. So the useful work is
building things that can say no: a reference implementation to compare with, an attacker in the test suite,
a measure that runs in a minute. Where I had one of those, mistakes lasted an hour. Where I only had my
eyes, they lasted until the next screenshot.
