/**
 * Mock exam lookup and generation. Fixed exams come from content; generated ones (compose.random) are drawn from the
 * exam-task catalog when a learner starts them, and their composition is stored in generated_exams.
 */
import crypto from 'node:crypto';
import type { DB } from './db.ts';
import type { Content } from './content/loader.ts';
import type { TMockExam } from '../shared/schema.ts';
import { drawTasks, examFromTasks } from './content/compose.ts';

const cache = new WeakMap<Content, Map<string, TMockExam | null>>();

/** A mock exam by id: a fixed exam from content, or a generated exam from its stored composition. */
export function resolveExam(content: Content, db: DB, ref: string): TMockExam | undefined {
  const fixed = content.exams.get(ref);
  if (fixed) return fixed;
  let memo = cache.get(content);
  if (!memo) { memo = new Map(); cache.set(content, memo); }
  if (memo.has(ref)) return memo.get(ref) ?? undefined;
  const row = db.prepare('SELECT base_id, task_ids FROM generated_exams WHERE id = ?').get(ref) as { base_id: string; task_ids: string } | undefined;
  const gen = row && content.generators.get(row.base_id);
  let ex: TMockExam | null = null;
  if (row && gen) {
    const ids = JSON.parse(row.task_ids) as string[];
    const tasks = ids.map((id) => content.examTasks.get(id));
    if (tasks.every((t) => t)) ex = examFromTasks({ ...gen, id: ref }, tasks.map((t) => t!), content.templates);
  }
  memo.set(ref, ex);
  return ex ?? undefined;
}

/** The generator an exam id belongs to (MOCK-05 for MOCK-05-k3x9…), or the id itself. */
export function examBase(ref: string, content: Content): string {
  for (const id of content.generators.keys()) if (ref.startsWith(`${id}-`)) return id;
  return ref;
}

/** Draws a new exam for a learner from a generator, stores its composition and returns it. */
export function generateExam(content: Content, db: DB, userId: number, baseId: string, available: ReadonlySet<string>): TMockExam {
  const gen = content.generators.get(baseId);
  if (!gen || !('random' in gen.compose)) throw new Error(`no generated exam ${baseId}`);
  const rules = gen.compose.random;
  let seed: number, id: string;
  do { seed = crypto.randomInt(1, 2 ** 31); id = `${baseId}-${seed.toString(36)}`; } while (db.prepare('SELECT 1 FROM generated_exams WHERE id = ?').get(id));
  const tasks = drawTasks([...content.examTasks.values()], rules, seed, available);
  if (tasks.length < Math.min(rules.count, 3)) throw new Error('Catalogul nu are destule sarcini compatibile cu acest server pentru un examen generat.');
  db.prepare('INSERT INTO generated_exams (id, base_id, user_id, seed, task_ids, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, baseId, userId, seed, JSON.stringify(tasks.map((t) => t.id)), Date.now());
  return resolveExam(content, db, id)!;
}
