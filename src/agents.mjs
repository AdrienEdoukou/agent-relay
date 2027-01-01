// Running the official command-line assistants, as their documentation describes, with the owner's own login.
// This file never reads, stores or passes on a password, a token or a session cookie.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const MINUTE = 60_000;
const KEEP = 4_000_000; // characters of output kept in memory
const LIMIT = /(usage|rate|session|weekly|5-hour|daily|spend)[\s-]*limit|limit (reached|exceeded)|hit your .{0,20}limit|too many requests/i;

// When an assistant says "resets 6:20am" or gives a timestamp, wait until then. Otherwise look again in 30 minutes.
export function resetTime(text, now = Date.now()) {
  const later = now + 30 * MINUTE;
  const stamp = /(?:\||resets?_?at"?\s*[:=]\s*"?)(\d{10})(?!\d)/i.exec(text);
  let time = stamp ? Number(stamp[1]) * 1000 : NaN;
  const clock = /(?:resets?|try again)(?: at)? (\d{1,2})(?::(\d\d))?\s*([ap])\.?m/i.exec(text);
  if (!stamp && clock && +clock[1] >= 1 && +clock[1] <= 12) {
    const day = new Date(now);
    day.setHours((+clock[1] % 12) + (clock[3].toLowerCase() === 'p' ? 12 : 0), +(clock[2] ?? 0), 0, 0);
    if (day.getTime() <= now) day.setDate(day.getDate() + 1);
    time = day.getTime();
  }
  return time > now && time < now + 8 * 24 * 60 * MINUTE ? time + MINUTE : later;
}

// When a process began, so that another one with the same number is not mistaken for it.
export const bornAt = pid => process.platform === 'win32' ? '' : spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
export const alive = (pid, born) => Boolean(pid) && Boolean(born) && bornAt(pid) === born;

const lines = text => text.split('\n').flatMap(line => {
  try { return [JSON.parse(line)]; } catch { return []; }
});

export const AGENTS = {
  claude: {
    program: 'claude',
    // The session has a name before it starts, so it can always be found again.
    begin: () => randomUUID(),
    args: (target, session, again) => ['-p', '--output-format', 'json', ...(again ? ['--resume', session] : ['--session-id', session]),
      ...(target.model ? ['--model', target.model] : []),
      ...(target.mode === 'edit'
        ? ['--permission-mode', 'acceptEdits', '--permission-prompts', 'none', ...(target.allow?.length ? ['--allowedTools', ...target.allow] : [])]
        : ['--restricted', '--strict-mcp-config', '--tools', 'Read,Glob,Grep'])],
    read(out) {
      const end = lines(out).findLast(entry => entry.type === 'result');
      return end && { session: end.session_id, text: String(end.result ?? ''), ok: end.is_error === false,
        limited: end.is_error === true && (end.api_error_status === 429 || LIMIT.test(end.result ?? '')) };
    },
  },
  codex: {
    program: 'codex',
    begin: () => null,
    args: (target, session, again) => ['exec', ...(again ? ['resume'] : []), '--json',
      '-c', `sandbox_mode="${target.mode === 'edit' ? 'workspace-write' : 'read-only'}"`, '-c', 'approval_policy="never"',
      ...(target.model ? ['-m', target.model] : []), ...(target.anyFolder ? ['--skip-git-repo-check'] : []),
      ...(again ? [session] : []), '-'],
    read(out) {
      const events = lines(out);
      const session = events.find(event => event.type === 'thread.started')?.thread_id;
      const text = events.findLast(event => event.type === 'item.completed' && event.item?.type === 'agent_message')?.item.text ?? '';
      const trouble = events.filter(event => event.type === 'error' || event.type === 'turn.failed')
        .map(event => event.message ?? event.error?.message ?? '').join('\n');
      const ok = events.some(event => event.type === 'turn.completed');
      if (!ok && !trouble) return session ? { session, text, ok: false, lost: true } : null;
      return { session, text: ok ? text : trouble, ok, limited: !ok && LIMIT.test(trouble) };
    },
  },
};

// Starts one assistant and waits. Resolves with { ok, text, session, limited, missing, lost } and never throws.
export function run(target, prompt, { session = null, again = false, onSession = () => {}, onStart = () => {}, signal } = {}) {
  const agent = AGENTS[target.agent];
  const name = again ? session : agent.begin();
  if (name) onSession(name);
  return new Promise(resolve => {
    let out = '';
    let noise = '';
    let over = false;
    let told = Boolean(name);
    const child = spawn(target.program ?? agent.program, agent.args(target, name, again), {
      cwd: target.folder, stdio: ['pipe', 'pipe', 'pipe'], shell: false, detached: process.platform !== 'win32',
    });
    if (child.pid) onStart(child.pid, bornAt(child.pid));
    const stop = why => {
      if (over) return;
      over = why;
      const kill = how => { try { process.platform === 'win32' ? child.kill(how) : process.kill(-child.pid, how); } catch { /* already gone */ } };
      kill('SIGTERM');
      setTimeout(() => kill('SIGKILL'), 5_000).unref();
    };
    const timer = setTimeout(() => stop('time'), (target.minutes ?? 60) * MINUTE);
    const abort = () => stop('stopped');
    signal?.addEventListener('abort', abort, { once: true });
    const finish = result => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      resolve({ session: name, ...result });
    };
    child.stdout.setEncoding('utf8').on('data', part => {
      out = (out + part).slice(-KEEP);
      if (told) return;
      const found = agent.read(out)?.session;
      if (found) { told = true; onSession(found); }
    });
    child.stderr.setEncoding('utf8').on('data', part => { noise = (noise + part).slice(-20_000); });
    child.stdin.on('error', () => {});
    child.on('error', error => finish({ ok: false, missing: true, text: error.code === 'ENOENT'
      ? `Could not start ${target.program ?? agent.program} in ${target.folder}. Is it installed, and does the folder exist?` : error.message }));
    child.on('close', code => {
      const said = agent.read(out);
      const extra = noise.trim().split('\n').slice(-6).join('\n');
      if (over === 'time') return finish({ ok: false, lost: true, text: `Stopped after ${target.minutes ?? 60} minutes.`, ...(said?.session && { session: said.session }) });
      if (over) return finish({ ok: false, lost: true, text: 'The relay was stopped.', ...(said?.session && { session: said.session }) });
      if (said && !said.lost) return finish({ ...said, session: said.session ?? name, text: said.text || extra, unknown: !said.ok && /no (conversation|session|rollout) found/i.test(said.text + extra) });
      // No readable ending. If it never began, it is a plain failure. If it did, a person has to look.
      if (/no (conversation|session|rollout) found/i.test(extra)) return finish({ ok: false, unknown: true, text: extra });
      // A limit announced this way says nothing about what was already done, so it is not a reason to start again alone.
      if (!said && !out.trim()) return finish({ ok: false, lost: LIMIT.test(extra), text: extra || `It stopped with code ${code} and said nothing.` });
      finish({ ok: false, lost: true, session: said?.session ?? name, text: extra || `It stopped with code ${code} before the end.` });
    });
    child.stdin.end(prompt);
  });
}
