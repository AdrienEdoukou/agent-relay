#!/usr/bin/env node
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home, init, lock, Relay } from '../src/relay.mjs';
import { readOrder } from '../src/orders.mjs';

const HELP = `relay: pass work between AI assistants, one task at a time, never twice.

  relay init                       create the folders and an example configuration
  relay run                        start working, until you press Ctrl+C
  relay once                       do what is ready now, then stop
  relay send <target> "<task>"     add a task      --after 2027-01-05T07:30+01:00
  relay list [--all]               what is open    relay show <step>

  relay ok <step>                  let a step change files       relay no <step>
  relay retry <step>               start it again from the beginning
  relay continue <step>            pick up the same conversation
  relay done <step>                you checked it yourself, go on
  relay cancel <step>

Folder: ${home()}   (change it with RELAY_HOME)`;

const [command, ...rest] = process.argv.slice(2);
const option = name => {
  const at = rest.indexOf(name);
  return at < 0 ? undefined : rest.splice(at, 2)[1];
};
const clock = time => new Date(time).toLocaleString();
const say = text => console.log(`${new Date().toLocaleTimeString()}  ${text}`);
const short = text => { const line = text.replace(/\s+/g, ' '); return line.length > 60 ? `${line.slice(0, 59)}…` : line; };

async function main() {
  if (!command || ['help', '-h', '--help'].includes(command)) return console.log(HELP);
  const folder = home();
  if (command === 'init') {
    console.log(init(folder) ? `Created ${folder}\nNow set your targets in ${join(folder, 'config.json')}` : `${folder} already has a configuration. Nothing was changed.`);
    return;
  }
  const relay = new Relay(folder, { say });
  try {
    if (command === 'run' || command === 'once') {
      const release = lock(folder);
      const stop = new AbortController();
      for (const name of ['SIGINT', 'SIGTERM']) process.once(name, () => { say('stopping…'); stop.abort(); });
      try {
        if (command === 'run') {
          say(`watching ${join(folder, 'inbox')}`);
          await relay.loop({ signal: stop.signal });
        } else {
          relay.recover();
          const fresh = relay.collect();
          if (fresh) say(`${fresh} left in the inbox: changed less than 10 seconds ago, so maybe not finished`);
          while (!stop.signal.aborted && await relay.turn(Date.now(), stop.signal));
        }
      } finally {
        release();
      }
    } else if (command === 'send') {
      const after = option('--after');
      const [target, ...words] = rest;
      const text = `to: ${target ?? ''}\n${after ? `after: ${after}\n` : ''}\n${words.join(' ')}\n`;
      readOrder(text, relay.config.targets); // refuse a bad order now, not later
      const draft = join(folder, 'inbox', `.${process.pid}-${Date.now()}`);
      mkdirSync(join(folder, 'inbox'), { recursive: true });
      writeFileSync(draft, text, { mode: 0o600 });
      renameSync(draft, join(folder, 'inbox', `sent-${Date.now()}.md`));
      console.log('Added. It starts when the relay runs.');
    } else if (command === 'list') {
      const steps = relay.queue.list(rest.includes('--all'));
      if (!steps.length) console.log('Nothing open.');
      for (const step of steps) {
        const wait = step.status === 'waiting' && step.due > Date.now() ? ` until ${clock(step.due)}` : '';
        console.log(`${step.id.padEnd(9)} ${(step.status + wait).padEnd(10)} ${step.target.padEnd(10)} ${short(step.body)}${step.reason ? `\n          ${short(step.reason)}` : ''}`);
      }
    } else if (command === 'show') {
      const step = relay.queue.get(rest[0]);
      if (!step) throw new Error(`No such step: ${rest[0]}`);
      console.log(`${step.id}, ${step.target}: ${step.status}${step.reason ? `\n${step.reason}` : ''}\n\nAsked\n${step.body}\n\nHistory`);
      for (const event of relay.queue.events(step.id)) console.log(`${clock(event.at)}  ${event.what}`);
      if (step.result) console.log(`\nAnswer\n${step.result}`);
    } else if (['ok', 'no', 'retry', 'continue', 'done', 'cancel'].includes(command)) {
      if (!rest[0]) throw new Error(`Which step? relay ${command} <step>`);
      const step = relay.decide(command, rest[0]);
      console.log(`${step.id} is now ${step.status}.`);
    } else {
      throw new Error(`Unknown command: ${command}. Try: relay help`);
    }
  } finally {
    relay.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
