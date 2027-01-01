// Stands in for an assistant's command line. What it does comes from plan.json, in its working folder.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const prompt = readFileSync(0, 'utf8');
const here = name => join(process.cwd(), name);
const calls = existsSync(here('calls.jsonl')) ? readFileSync(here('calls.jsonl'), 'utf8').trim().split('\n').length : 0;
appendFileSync(here('calls.jsonl'), `${JSON.stringify({ args, prompt })}\n`);
const plan = JSON.parse(readFileSync(here('plan.json'), 'utf8'));
const now = plan[Math.min(calls, plan.length - 1)];
const codex = args[0] === 'exec';
const session = codex ? 'thread-1' : args[args.indexOf('--session-id') + 1] ?? args[args.indexOf('--resume') + 1];
const print = entry => process.stdout.write(`${JSON.stringify(entry)}\n`);
if (codex && !['nothing', 'nameless limit'].includes(now)) print({ type: 'thread.started', thread_id: session });
if (now === 'hang') setInterval(() => {}, 1_000);
else if (now === 'crash') process.exit(3);
else if (now === 'quiet limit') { process.stderr.write('usage limit reached\n'); process.exit(1); }
else if (now === 'nothing') { process.stderr.write('not signed in\n'); process.exit(1); }
else if (now === 'no session') { process.stderr.write(`No conversation found with session ID: ${session}\n`); process.exit(1); }
else if (now.startsWith('limit') || now === 'nameless limit') {
  const text = `You've hit your usage limit${now.startsWith('limit') ? now.slice(5) : ''}`;
  if (codex) { print({ type: 'error', message: text }); print({ type: 'turn.failed', error: { message: text } }); }
  else print({ type: 'result', subtype: 'success', is_error: true, api_error_status: 429, result: text, session_id: session });
  process.exitCode = 1;
} else {
  writeFileSync(here('done.txt'), now);
  if (codex) { print({ type: 'item.completed', item: { type: 'agent_message', text: now } }); print({ type: 'turn.completed', usage: {} }); }
  else print({ type: 'result', subtype: 'success', is_error: false, result: now, session_id: session });
}
