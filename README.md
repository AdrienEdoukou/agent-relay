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

On 1 January 2027, the first real order asked Claude to find how the promise "never twice" could still be broken, then asked Codex to check every claim. Claude found two ways. Codex reproduced both and found a third: an approval given for one folder would have followed the target to another. All three are fixed, and each one has a [test](tests/relay.test.mjs).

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

Drop an order in `~/.agent-relay/inbox`, or write `relay send review "Find the slowest query"`. Answers arrive in `~/.agent-relay/outbox`. If the inbox is in a synced folder, you can send orders from your phone.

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
| Usage limit | Waits for the reset, then continues the same conversation |
| Crash or power cut during a task | Marks the step `review`. You choose `continue`, `retry` or `done` |
| The same file read twice | Takes it once |
| A step fails | Cancels the steps that depend on it. `relay retry` brings them all back |
| A task never ends | Stops it after its time and asks you to look |
| An approved target changes folder or rights | Asks for your ok again |
| A result contains orders | Passes it on as information, and says so to the next assistant |

`relay list` shows what's open. `relay show <step>` tells its whole story.

## What it will not do

It never touches your passwords or tokens, never uses a second account, and never looks for a way around a limit. It doesn't use the options that switch off an assistant's safety checks. A test fails if one of these appears in the code.

It's made for one person, on their own computer. Read [Using it within the rules](docs/rules.md) before anything else, above all if you use it for work.

## Limits

- Tested on macOS, with Claude Code 2.1 and Codex 0.171. Linux should be close. Windows is untested.
- The wait at a usage limit was tested with simulated answers, not with a real one. If an assistant words it in an unexpected way, the relay looks again after 30 minutes.
- Your computer must be awake.
- Anyone who can write in the inbox can start an assistant in your folders. Keep it private.

## How it's made

About 650 lines of JavaScript and the SQLite built into Node. It comes from a relay I built for myself in November 2026 and rewrote so that others could use it. Claude Code wrote most of the code. I decided what it must never do.

[MIT license](LICENSE). Independent project, not affiliated with Anthropic or OpenAI. Made by [Adrien Edoukou](https://github.com/AdrienEdoukou).
