/** Local accounts and cookie sessions. Passwords are hashed with scrypt; session ids are random 256-bit tokens. */
import crypto from 'node:crypto';
import type { DB } from './db.ts';

export interface User { id: number; username: string; display_name: string; role: 'admin' | 'learner' }
export const SESSION_COOKIE = 'ifr_session';

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(want, got);
}

export function userCount(db: DB): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
}

export function createUser(db: DB, username: string, displayName: string, password: string, role: 'admin' | 'learner'): User {
  if (!/^[a-z][a-z0-9._-]{1,31}$/.test(username)) throw new Error('Nume de utilizator: 2–32 caractere, litere mici, cifre, punct, cratimă sau underscore, începând cu o literă.');
  if (password.length < 10) throw new Error('Parola: cel puțin 10 caractere.');
  const r = db.prepare('INSERT INTO users (username, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(username, displayName || username, hashPassword(password), role, Date.now());
  return { id: Number(r.lastInsertRowid), username, display_name: displayName || username, role };
}

export function login(db: DB, username: string, password: string, ttlHours: number): { sid: string; user: User } | null {
  const row = db.prepare('SELECT id, username, display_name, role, password_hash FROM users WHERE username = ?').get(username) as (User & { password_hash: string }) | undefined;
  // Constant-ish work even for unknown users.
  if (!row) { verifyPassword(password, hashPassword('x'.repeat(12))); return null; }
  if (!verifyPassword(password, row.password_hash)) return null;
  const sid = crypto.randomBytes(32).toString('base64url');
  const t = Date.now();
  db.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sid, row.id, t, t + ttlHours * 3600000);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(t);
  return { sid, user: { id: row.id, username: row.username, display_name: row.display_name, role: row.role } };
}

export function sessionUser(db: DB, sid: string | undefined): User | null {
  if (!sid) return null;
  const row = db.prepare('SELECT u.id, u.username, u.display_name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?').get(sid, Date.now()) as User | undefined;
  return row ?? null;
}

export function logout(db: DB, sid: string | undefined) {
  if (sid) db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
}
