# Using it within the rules

Agent Relay is built for one person, on their own computer, with their own accounts. This page says what that means. It is a reading of public pages on 1 January 2027, not legal advice. The pages change, so check them.

## What the tool does

- It starts the official programs, `claude` and `codex`, unmodified, with the options their own documentation describes for scripts.
- You sign in to those programs yourself, as usual. The relay never reads their sign-in details. What you write in an order is another matter: it's stored as plain text and passed along, so keep secrets out of it.
- It runs one task at a time.
- When a usage limit is reached, the assistant concerned waits for the reset. It has no option to switch accounts, and it will not get one.
- Nothing leaves your computer through the relay. The assistants you start do send your task, and the files they read, to their own company.

## What you must not do with it

- **Share an account,** or let other people send tasks through yours. Anthropic and OpenAI both forbid sharing credentials.
- **Offer it as a service** that runs on a personal subscription. For a product or a team, use the API and the commercial terms.
- **Get around a limit,** for example with several accounts.
- **Collect data** from a site or an account that does not allow it, just because an assistant could.
- **Give it other people's personal data** without a good reason and the right to do so. Check what the law asks of you, such as the GDPR in Europe, and what each provider does with the data.

## The pages behind this

| Page | What it says, in short |
|---|---|
| [Claude Code: run it from scripts](https://code.claude.com/docs/en/headless) | `claude -p` is documented for scripts |
| [Claude Code: legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) | You may sign in to the unmodified program with your own plan. Limits assume ordinary, individual use. Others may not route requests through your plan |
| [Anthropic consumer terms](https://www.anthropic.com/legal/consumer-terms) | No automated access except where Anthropic allows it. No account sharing. Personal plans are not for business use |
| [Codex: non-interactive mode](https://developers.openai.com/codex/noninteractive) | `codex exec` is documented for scripts. API keys are the default choice for automation |
| [OpenAI terms for Europe](https://openai.com/policies/terms-of-use/) and [elsewhere](https://openai.com/policies/row-terms-of-use/) | No sharing of credentials, no getting around limits |

Before you automate anything for work, check that your provider, your kind of plan and your use allow it. An API key under commercial terms is often the right start, and the relay works the same way with it. This project can't tell you whether your own use is allowed.

## Names

Claude and Claude Code belong to Anthropic. Codex and ChatGPT belong to OpenAI. Agent Relay is an independent project. Neither company made it, approved it or sponsors it.

## What you answer for

An assistant started by the relay can change files in the folders you chose. Keep them under version control. Leave `ask` on for anything you could not undo.
