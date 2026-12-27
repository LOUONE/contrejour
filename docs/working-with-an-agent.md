# Working with a coding agent

I built Contrejour with Claude Code, a coding agent. I set the goal and the rules, chose between the
versions it showed me, and each part had to pass its checks before it was merged. The decisions that
are hard to undo are [written down](adr), with what was refused.

This page is about what went wrong, because that is the part I learnt from.

## The rules it worked under

They were written before the first line of code. These are the ones that turned out to matter:

- Never read a real email. Scripts may open the corpora, and they only print totals.
- Every published number comes from a script that is in the repository.
- A parity test is never edited to make it pass.
- Never loosen the security policy to make a library work. Find another library.
- Say first what failed, or was not checked.
- A decision that is hard to undo gets a [short record](adr), with what was refused.

## What went wrong

### The page could leak

The plan said that nothing could leave the page, because its Content Security Policy allows no
connection. We wrote a test that plays the attacker in three browsers and reads what the servers receive.
Text got out through WebRTC, and by a simple change of address. The policy cannot stop either. So the
text of the site now says something weaker, and the [threat model](threat-model.md) lists the exits.

### Rust and Python agreed, and both were wrong

Nine verdicts out of 2,113 differed between the Rust core and the Python reference. It came from the last
digit of a sum. Once Rust added the numbers in the same order, all 2,113 agreed. The parity test was
green, and the honest emails over the threshold had gone from 5 to 14.

Ten honest emails go through the trees in exactly the same way, so they have the same score, and the
threshold had been set on that score. Any difference in the last digit put all ten above it. The
thresholds are now a billionth higher. A test that compares two programs says nothing about whether they
are right, and we only saw this because another script counts the false alarms.

### An idea that cost more than it gave

"The reply goes to another address" is common on honest mailing lists, so it seemed wise to stop counting
it. Measured, it avoided no false alarm and lost 31 good warnings. We put it back.

### A test that checked nothing

One test said that it checked the English version of the screen. The page had stayed in French. Since
then, a new test has to fail once before we trust it.

### A test that failed 4 times out of 240

Safari can start a script before the stylesheet has arrived. The page then measured itself without any
style. Running the test again would have hidden it. Delaying the stylesheet by one second made it fail
every time, and then it was easy to fix.

### One bit in the JSON

The JSON reader of Rust, with its default settings, gets the last bit wrong on 4,757 of the 30,507
decimals of the model. A decision tree compares numbers, so a value that is almost equal can go to the
other side. The parity test caught it. There is an option to read them exactly.

## What I would do again

Before the code, build something that can say no: a reference to compare with, an attacker in the test
suite, a measure that takes less than a minute. The agent explains its mistakes as well as its good
ideas, so reading the explanation is not enough.
