/**
 * SQLite persistence (node:sqlite). One file under the data directory; back it up to keep all learner history.
 * Migrations are append-only: add a new entry to MIGRATIONS, never edit an applied one.
 */
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'learner',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE lesson_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id TEXT NOT NULL,
    status TEXT NOT NULL,              -- started | completed
    position TEXT,                     -- last section anchor
    updated_at INTEGER NOT NULL,
    completed_at INTEGER,
    PRIMARY KEY (user_id, lesson_id)
  );
  CREATE TABLE answers (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source TEXT NOT NULL,              -- quiz | drill
    item_id TEXT NOT NULL,             -- question id or command drill id
    ref TEXT NOT NULL,                 -- lesson id or command id
    correct INTEGER NOT NULL,
    response TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX answers_user ON answers(user_id, created_at);
  CREATE TABLE lab_instances (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,                -- lab | exam
    ref_id TEXT NOT NULL,              -- lab id or mock exam id
    ref_version INTEGER NOT NULL,
    state TEXT NOT NULL,
    stage TEXT,                        -- human-readable current step
    error TEXT,
    network TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    ready_at INTEGER,
    expires_at INTEGER,
    destroyed_at INTEGER,
    reset_count INTEGER NOT NULL DEFAULT 0,
    hints_used INTEGER NOT NULL DEFAULT 0,
    has_snapshot INTEGER NOT NULL DEFAULT 0,
    current_attempt INTEGER
  );
  CREATE INDEX lab_instances_user ON lab_instances(user_id, created_at);
  CREATE TABLE lab_nodes (
    instance_id TEXT NOT NULL REFERENCES lab_instances(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    vmid INTEGER,
    pve_node TEXT,
    ip TEXT,
    template TEXT NOT NULL,
    facts TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (instance_id, name)
  );
  CREATE UNIQUE INDEX lab_nodes_vmid ON lab_nodes(vmid) WHERE vmid IS NOT NULL;
  CREATE UNIQUE INDEX lab_nodes_ip ON lab_nodes(ip) WHERE ip IS NOT NULL;
  CREATE TABLE lab_attempts (
    id INTEGER PRIMARY KEY,
    instance_id TEXT NOT NULL REFERENCES lab_instances(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    duration_s INTEGER,
    hints_used INTEGER NOT NULL DEFAULT 0,
    resets INTEGER NOT NULL DEFAULT 0,
    score REAL,
    passed INTEGER,
    reboot_tested INTEGER NOT NULL DEFAULT 0,
    persistence_ok INTEGER,
    report TEXT                        -- JSON grading report
  );
  CREATE INDEX lab_attempts_user ON lab_attempts(user_id, started_at);
  CREATE TABLE lab_checks (
    attempt_id INTEGER NOT NULL REFERENCES lab_attempts(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL,
    check_id TEXT NOT NULL,
    phase TEXT NOT NULL,               -- live | reboot
    passed INTEGER NOT NULL,
    observed TEXT,
    PRIMARY KEY (attempt_id, task_id, check_id, phase)
  );
  CREATE TABLE hints_revealed (
    instance_id TEXT NOT NULL REFERENCES lab_instances(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL,
    level INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (instance_id, task_id, level)
  );
  CREATE TABLE lab_events (
    id INTEGER PRIMARY KEY,
    instance_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    data TEXT
  );
  CREATE INDEX lab_events_instance ON lab_events(instance_id, at);
  CREATE TABLE task_marks (
    instance_id TEXT NOT NULL REFERENCES lab_instances(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL,
    mark TEXT NOT NULL,                -- untouched | in-progress | review | completed
    PRIMARY KEY (instance_id, task_id)
  );
  CREATE TABLE settings (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
  );
  CREATE TABLE activity (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,                -- lesson | lab | exam
    ref TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (user_id, kind, ref)
  );
  `,
  `
  -- Mock exams drawn at random from the exam-task catalog: the composition of each attempt is kept so that the
  -- workspace, the results and the mastery evidence always show the tasks that were actually drawn.
  CREATE TABLE generated_exams (
    id TEXT PRIMARY KEY,
    base_id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seed INTEGER NOT NULL,
    task_ids TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  -- The realistic practice exam was MOCK-01; it is MOCK-03 since the exams are ordered by difficulty.
  UPDATE lab_instances SET ref_id = 'MOCK-03' WHERE kind = 'exam' AND ref_id = 'MOCK-01';
  UPDATE lab_attempts SET ref_id = 'MOCK-03' WHERE kind = 'exam' AND ref_id = 'MOCK-01';
  `,
];

export type DB = DatabaseSync;

export function openDb(dataDir: string, file = 'infraforge.db'): DB {
  const memory = dataDir === ':memory:';
  if (!memory) fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(memory ? ':memory:' : path.join(dataDir, file));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
  const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
  let v = row?.version ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version (version) VALUES (0)').run();
  while (v < MIGRATIONS.length) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      v++;
      db.prepare('UPDATE schema_version SET version = ?').run(v);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return db;
}

/** Runs fn in a transaction. */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
