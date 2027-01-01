// The queue. Everything is written to disk before it happens, so a crash never leads to doing a task twice.
import { chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// waiting   ready, or waiting for its time, its turn or a usage limit
// asking    waits for the owner's ok
// running   an assistant is working on it now
// review    the relay does not know how it ended, so a person must look
// done, failed, cancelled
export const OPEN = ['waiting', 'asking', 'running', 'review'];
const DAY = 86_400_000;

export class Queue {
  constructor(file) {
    this.db = new DatabaseSync(file);
    chmodSync(file, 0o600);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS seen (source TEXT PRIMARY KEY, at INTEGER NOT NULL, refused TEXT);
      CREATE TABLE IF NOT EXISTS steps (
        id TEXT PRIMARY KEY,
        job TEXT NOT NULL,
        place INTEGER NOT NULL,
        target TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL,
        due INTEGER NOT NULL,
        session TEXT,
        resume INTEGER NOT NULL DEFAULT 0,
        asked TEXT,
        approved TEXT,
        ran TEXT,
        pid INTEGER,
        born TEXT,
        reason TEXT,
        result TEXT,
        created INTEGER NOT NULL,
        started INTEGER,
        ended INTEGER
      );
      CREATE INDEX IF NOT EXISTS steps_open ON steps(status, due);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, step TEXT, at INTEGER NOT NULL, what TEXT NOT NULL);
    `);
  }

  atomic(change) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = change();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  note(step, what, now = Date.now()) {
    this.db.prepare('INSERT INTO events (step, at, what) VALUES (?, ?, ?)').run(step, now, what);
  }

  // The same file, read twice, makes one job. Returns the job's id, or null if it was already taken.
  add(source, order, now = Date.now()) {
    return this.atomic(() => {
      // An order refused before, for a target that did not exist yet for example, may be good now.
      if (!this.db.prepare(`INSERT INTO seen (source, at) VALUES (?, ?)
        ON CONFLICT (source) DO UPDATE SET at = excluded.at, refused = NULL WHERE refused IS NOT NULL`).run(source, now).changes) return null;
      const job = randomBytes(3).toString('hex');
      order.steps.forEach((step, index) => {
        const id = `${job}-${index + 1}`;
        this.db.prepare(`INSERT INTO steps (id, job, place, target, body, status, due, created)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, job, index + 1, step.target, step.body, 'waiting', Math.max(now, order.after), now);
        this.note(id, 'received', now);
      });
      return job;
    });
  }

  seen(source) {
    return Boolean(this.db.prepare('SELECT 1 FROM seen WHERE source = ? AND refused IS NULL').get(source));
  }

  refuse(source, why, now = Date.now()) {
    this.db.prepare('INSERT OR IGNORE INTO seen (source, at, refused) VALUES (?, ?, ?)').run(source, now, why);
  }

  get(id) {
    return this.db.prepare('SELECT * FROM steps WHERE id = ?').get(id);
  }

  // The oldest step that is due and whose earlier steps are all done.
  next(now) {
    return this.db.prepare(`
      SELECT * FROM steps AS step WHERE status = 'waiting' AND due <= ?
      AND NOT EXISTS (SELECT 1 FROM steps WHERE job = step.job AND place < step.place AND status != 'done')
      ORDER BY due, created, place LIMIT 1
    `).get(now);
  }

  before(step) {
    return this.db.prepare('SELECT * FROM steps WHERE job = ? AND place = ?').get(step.job, step.place - 1);
  }

  // Moves a step only if it is still in the state we think it is in.
  move(id, from, to, values = {}, note = to) {
    return this.atomic(() => {
      const names = Object.keys(values);
      const changed = this.db.prepare(`UPDATE steps SET status = ?${names.map(name => `, ${name} = ?`).join('')}
        WHERE id = ? AND status IN (${from.map(() => '?').join(', ')})`).run(to, ...Object.values(values), id, ...from).changes;
      if (changed) {
        this.note(id, note);
        if (to === 'failed' || to === 'cancelled') {
          const step = this.get(id);
          this.db.prepare(`UPDATE steps SET status = 'cancelled', reason = ? WHERE job = ? AND place > ? AND status IN ('waiting', 'asking')`)
            .run(`Step ${step.place} did not finish.`, step.job, step.place);
        }
      }
      return Boolean(changed);
    });
  }

  // A failed step gets another chance, and so do the steps that were waiting for it.
  reopen(step) {
    this.db.prepare(`UPDATE steps SET status = 'waiting', reason = NULL WHERE job = ? AND place > ? AND status = 'cancelled' AND reason = ?`)
      .run(step.job, step.place, `Step ${step.place} did not finish.`);
  }

  // At a usage limit, the other steps for the same assistant wait too, instead of knocking on a closed door.
  hold(targets, due, reason) {
    const marks = targets.map(() => '?').join(', ');
    this.db.prepare(`UPDATE steps SET due = ?, reason = ? WHERE status = 'waiting' AND due < ? AND target IN (${marks})`).run(due, reason, due, ...targets);
  }

  process(id, pid, born) {
    this.db.prepare('UPDATE steps SET pid = ?, born = ? WHERE id = ?').run(pid, born, id);
  }

  // Steps whose assistant may have outlived the relay.
  survivors() {
    return this.db.prepare("SELECT id, pid, born FROM steps WHERE status != 'running' AND pid IS NOT NULL").all();
  }

  session(id, session) {
    this.db.prepare('UPDATE steps SET session = ? WHERE id = ?').run(session, id);
  }

  // After a crash: nobody knows how far these went.
  orphans() {
    return this.db.prepare("SELECT * FROM steps WHERE status = 'running'").all();
  }

  list(all = false) {
    return this.db.prepare(`SELECT * FROM steps ${all ? '' : `WHERE job IN (SELECT job FROM steps WHERE status IN (${OPEN.map(s => `'${s}'`).join(', ')}))`}
      ORDER BY created, job, place`).all();
  }

  events(id) {
    return this.db.prepare('SELECT at, what FROM events WHERE step = ? ORDER BY id').all(id);
  }

  // Finished work is forgotten after a while. What stays is the fingerprint of each order, so that none runs twice,
  // and the outbox, which belongs to the owner.
  forget(days, now = Date.now()) {
    const limit = now - days * DAY;
    return this.atomic(() => {
      const jobs = `SELECT job FROM steps GROUP BY job HAVING MAX(COALESCE(ended, created)) < ${limit}
        AND SUM(status IN (${OPEN.map(s => `'${s}'`).join(', ')})) = 0`;
      this.db.exec(`DELETE FROM events WHERE step IN (SELECT id FROM steps WHERE job IN (${jobs}))`);
      return this.db.prepare(`DELETE FROM steps WHERE job IN (${jobs})`).run().changes;
    });
  }

  close() {
    this.db.close();
  }
}
