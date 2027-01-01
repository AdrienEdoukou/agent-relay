<img src="images/cover.webp" alt="Agent Relay: an order goes to Claude, its answer goes to Codex, and both results land in a folder.">

# Agent Relay

Pass work from one AI assistant to another, on your own computer. You drop a small text file in a folder. One assistant does the first step, the next one receives its result, and the answers wait for you in another folder.

It does one task at a time. It never does one twice without asking you. When you reach a usage limit, it waits for the reset and picks up where it stopped.

It runs the official `claude` and `codex` commands, signed in as you. No package to install, no server, no account of its own.

## An order

```
to: build
after: 2027-01-05T02:30+01:00

The sign-in test fails about one time in five. Find the cause, fix it, and run the tests ten times.

--- then: review ---
Try to break what was just changed. Report only what you reproduced.
```

`build` and `review` are names you choose. Each one is an assistant, a folder, and what it may do there.

## Its first job was to attack itself

<img src="images/first-job.webp" alt="Claude finds two flaws in two minutes. Codex reproduces both and finds a third.">

On 1 January 2027, the first real order asked Claude to find how the promise "never twice" could still be broken, then asked Codex to check every claim. Claude found two ways. Codex reproduced both and found a third: an approval given for one folder would have followed the target to another. All three are fixed. Two longer attacks found thirteen more. Each of the sixteen has a [test](tests/relay.test.mjs).

## Start

You need [Node.js](https://nodejs.org) 22.13 or later, and at least one of the two commands, already signed in.

```sh
git clone https://github.com/AdrienEdoukou/agent-relay
cd agent-relay && npm link
relay init
```

Then describe your targets in `~/.agent-relay/config.json`:

```json
{
  "targets": {
    "build":  { "agent": "claude", "folder": "~/code/my-app", "mode": "edit" },
    "review": { "agent": "codex",  "folder": "~/code/my-app", "mode": "read" }
  }
}
```

```sh
relay run
```

Write `relay send review "Find the slowest query"`, or drop an order in `~/.agent-relay/inbox`. Answers arrive in `~/.agent-relay/outbox`. If the inbox is in a synced folder, you can send orders from your phone.

The relay takes a file 10 seconds after its last change. If you write directly in the inbox, call the file `draft-something.md` and rename it when it's finished.

| Setting | Meaning |
|---|---|
| `mode` | `read` (the default) or `edit` |
| `ask` | Wait for `relay ok` before starting. On by default for `edit` |
| `allow` | Extra permissions for Claude, such as `"Bash(npm test *)"` |
| `model` | A model name. Otherwise, the assistant's own default |
| `minutes` | Stop after this long. 60 by default |
| `anyFolder` | Let Codex work in a folder that isn't a git repository |
| `program` | Full path of the command, if the relay can't find it |

## When something goes wrong

The relay writes down what it's about to do before doing it. If the story is unclear afterwards, it asks you instead of guessing.

| What happens | What it does |
|---|---|
| Usage limit | That assistant waits for the reset, then continues the same conversation |
| Crash or power cut during a task | Marks the step `review`. You choose `continue`, `retry` or `done`. Nothing else starts while the assistant left behind is still working |
| The same order comes back, from a synced folder for example | Refuses it, and says why |
| The folder of a target changes while its step waits | Doesn't continue the conversation in the new place. It asks you |
| A step fails | Cancels the steps that depend on it. `relay retry` brings them all back |
| A task never ends | Stops it after its time and asks you to look |
| An approved target changes folder or rights | Asks for your ok again |
| The configuration changes | Reads it again before the next step. If it has a mistake, nothing runs |
| A result contains orders | Passes it on as information, and says so to the next assistant |

`relay list` shows what's open. `relay show <step>` tells its whole story.

## What it will not do

It never reads how you sign in: the official programs take care of that. It has no second account, and no way around a limit. It doesn't use the options that switch off an assistant's safety checks, and a test fails if one of them appears in the code.

It's made for one person, on their own computer. Read [Using it within the rules](docs/rules.md) before anything else, above all if you use it for work.

## What it keeps

**Don't put a password or a key in an order.** Orders and answers are plain text, they stay on your disk, and each answer is passed to the next assistant.

Everything stays in `~/.agent-relay`, readable only by you. After 60 days, or `keepDays` in the configuration, finished orders leave the queue and the inbox. What remains of them there is a fingerprint, which stops the same order from running again. **Each file in the outbox holds your order and its answer, and stays until you delete it.** Your task, and the files an assistant reads, go to the company behind that assistant, as usual.

## Limits

- Tested on macOS, with Claude Code 2.1 and Codex 0.171. Linux should be close. Windows is untested.
- The wait at a usage limit was tested with simulated answers, not with a real one. If an assistant words it in an unexpected way, the relay looks again after 30 minutes.
- Your computer must be awake.
- Anyone who can write in the inbox can start an assistant in your folders. Keep it private.

## How it's made

About 800 lines of JavaScript and the SQLite built into Node. It comes from a relay I built for myself in November 2026 and rewrote so that others could use it. Claude Code wrote most of the code. I decided what it must never do.

[MIT license](LICENSE). Independent project, not affiliated with Anthropic or OpenAI. Made by [Adrien Edoukou](https://github.com/AdrienEdoukou).
