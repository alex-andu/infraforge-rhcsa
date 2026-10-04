/** Collects a learner's evidence from the database for the mastery engine. */
import type { DB } from '../db.ts';
import type { Content } from '../content/loader.ts';
import { resolveExam } from '../exams.ts';
import type { GradeReport } from '../grading/grader.ts';
import { labDimension, type AttemptSummary, type Evidence, type EvidenceItem } from './mastery.ts';

export function gatherEvidence(db: DB, content: Content, userId: number, now = Date.now()): Evidence {
  const items: EvidenceItem[] = [];
  const answers = db.prepare('SELECT source, item_id, ref, correct, created_at FROM answers WHERE user_id = ?').all(userId) as { source: string; item_id: string; ref: string; correct: number; created_at: number }[];
  for (const a of answers) {
    if (a.source === 'quiz') {
      const q = content.questions.get(a.item_id);
      if (q) items.push({ dim: 'theory', value: a.correct, at: a.created_at, skills: q.skills, objectives: q.objectives, ref: q.id });
    } else if (a.source === 'drill') {
      const c = content.commands.get(a.ref);
      if (c) items.push({ dim: 'commands', value: a.correct, at: a.created_at, skills: c.skills, objectives: c.objectives, ref: `${c.id}/${a.item_id}` });
    }
  }

  const rows = db.prepare('SELECT * FROM lab_attempts WHERE user_id = ? AND score IS NOT NULL ORDER BY finished_at').all(userId) as {
    id: number; kind: 'lab' | 'exam'; ref_id: string; mode: string; score: number; passed: number; hints_used: number; resets: number;
    started_at: number; finished_at: number; reboot_tested: number; persistence_ok: number | null; report: string;
  }[];
  const attempts: AttemptSummary[] = [];
  for (const r of rows) {
    const report = JSON.parse(r.report) as GradeReport;
    const tasks = report.final.map((t) => ({ id: t.id, score: t.score }));
    attempts.push({ id: r.id, kind: r.kind, refId: r.ref_id, mode: r.mode, score: r.score, passed: !!r.passed, hints: r.hints_used, resets: r.resets, finishedAt: r.finished_at, startedAt: r.started_at, rebootTested: !!r.reboot_tested, persistenceOk: r.persistence_ok === null ? null : !!r.persistence_ok, tasks });
    if (r.kind === 'lab') {
      const lab = content.labs.get(r.ref_id);
      if (!lab) continue;
      const dim = labDimension(lab.mode);
      // Hints help learning and are never punished hard: at most a 25% reduction of the evidence value.
      const hintFactor = 1 - Math.min(0.25, r.hints_used * 0.05);
      for (const t of tasks) {
        const def = lab.tasks.find((x) => x.id === t.id);
        items.push({ dim, value: t.score * hintFactor, at: r.finished_at, skills: [...new Set([...lab.skills, ...(def?.skills ?? [])])], objectives: lab.objectives, ref: lab.id });
      }
    } else {
      const ex = resolveExam(content, db, r.ref_id);
      if (!ex) continue;
      for (const t of tasks) {
        const def = ex.tasks.find((x) => x.id === t.id);
        if (def) items.push({ dim: 'exam', value: t.score, at: r.finished_at, skills: def.skills, objectives: def.objectives, ref: ex.id });
      }
    }
  }
  const lessonsCompleted = new Set((db.prepare(`SELECT lesson_id FROM lesson_progress WHERE user_id = ? AND status = 'completed'`).all(userId) as { lesson_id: string }[]).map((r) => r.lesson_id));
  return { items, lessonsCompleted, attempts, now };
}
