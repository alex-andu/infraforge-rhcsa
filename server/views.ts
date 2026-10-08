/**
 * What the browser may see. Content objects are reduced before they leave the server:
 * no correct answers, no hints beyond those revealed, no solutions or root causes before an attempt,
 * no grading internals before grading.
 */
import type { TLab, TMockExam, TQuestion, TCommand } from '../shared/schema.ts';
import type { Content } from './content/loader.ts';
import { resolveFactsLenient, type Facts } from './lab/shell.ts';
import { CHECK_GROUP } from './grading/checks.ts';

export function questionView(q: TQuestion) {
  const base = { id: q.id, type: q.type, kind: q.kind, level: q.level, context: q.context, stem: q.stem, objectives: q.objectives, skills: q.skills };
  switch (q.type) {
    case 'single': return { ...base, options: q.options.map((o) => ({ id: o.id, text: o.text })) };
    case 'multi': return { ...base, select: q.select, options: q.options.map((o) => ({ id: o.id, text: o.text })) };
    case 'command': return { ...base, placeholder: q.placeholder };
    case 'order': return { ...base, items: shuffle(q.items, q.id) };
  }
}

/** Deterministic shuffle (stable per question) that never returns the correct order. */
function shuffle(items: string[], seed: string): string[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { h = Math.imul(h ^ i, 16777619); const j = Math.abs(h) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.every((x, i) => x === items[i])) a.push(a.shift()!);
  return a;
}

export const normCommand = (s: string) => s.trim().replace(/\s+/g, ' ');

export function gradeQuestion(q: TQuestion, response: unknown): { correct: boolean; answer: unknown; explanation: string; why?: Record<string, string> } {
  const r = (response ?? {}) as { choice?: string; choices?: string[]; text?: string; items?: string[] };
  switch (q.type) {
    case 'single': {
      const right = q.options.find((o) => o.correct)!;
      return { correct: r.choice === right.id, answer: right.id, explanation: q.explanation, why: Object.fromEntries(q.options.map((o) => [o.id, o.why])) };
    }
    case 'multi': {
      const right = q.options.filter((o) => o.correct).map((o) => o.id).sort();
      const got = [...new Set(r.choices ?? [])].sort();
      return { correct: right.length === got.length && right.every((x, i) => x === got[i]), answer: right, explanation: q.explanation, why: Object.fromEntries(q.options.map((o) => [o.id, o.why])) };
    }
    case 'command': {
      const text = normCommand(r.text ?? '');
      return { correct: q.answers.some((a) => new RegExp(`^(?:${a})$`).test(text)), answer: q.example ?? q.answers[0], explanation: q.explanation };
    }
    case 'order': {
      const got = r.items ?? [];
      return { correct: got.length === q.items.length && got.every((x, i) => x === q.items[i]), answer: q.items, explanation: q.explanation };
    }
  }
}

export function commandView(c: TCommand) {
  return { ...c, drills: c.drills.map((d) => ({ id: d.id, prompt: d.prompt })) };
}

type Env = Pick<TLab, 'topology' | 'tasks' | 'requires'>;

function tasksView(env: Env, facts: Facts, opts: { steps: boolean; hints: boolean; help?: boolean }) {
  return env.tasks.map((t) => ({
    id: t.id,
    title: t.title,
    points: t.points,
    description: resolveFactsLenient(t.description, facts),
    steps: opts.steps ? t.steps.map((s) => ({ ...s, command: s.command && resolveFactsLenient(s.command, facts), expected: s.expected && resolveFactsLenient(s.expected, facts), verify: s.verify && resolveFactsLenient(s.verify, facts), explain: s.explain && resolveFactsLenient(s.explain, facts) })) : [],
    hintCount: opts.hints ? t.hints.length : 0,
    help: opts.help && t.help ? { hints: t.help.hints.map((h) => resolveFactsLenient(h, facts)), explanation: resolveFactsLenient(t.help.explanation, facts) } : undefined,
    checkCount: t.checks.length,
    checkGroups: [...new Set(t.checks.map(CHECK_GROUP))],
  }));
}

export function labView(lab: TLab, content: Content, facts: Facts = {}) {
  return {
    id: lab.id, title: lab.title, version: lab.version, mode: lab.mode, level: lab.level, minutes: lab.minutes, summary: lab.summary,
    story: lab.story && resolveFactsLenient(lab.story, facts), objectives: lab.objectives, skills: lab.skills, commands: lab.commands,
    prerequisites: lab.prerequisites, learning: lab.learning, requires: lab.requires, tags: lab.tags,
    topology: { network: lab.topology.network, nodes: lab.topology.nodes.map((n) => ({ ...n, templateTitle: content.templates.get(n.template)?.title ?? n.template, disks: n.disks ?? content.templates.get(n.template)?.disks ?? [], nics: n.nics ?? content.templates.get(n.template)?.nics ?? 1 })) },
    tasks: tasksView(lab, facts, { steps: lab.mode === 'guided', hints: true, help: true }),
    grading: lab.grading,
    symptom: lab.diagnosis ? resolveFactsLenient(lab.diagnosis.symptom, facts) : undefined,
    hasDiagnosis: !!lab.diagnosis,
    faultCount: lab.faults.length,
  };
}

export function labSummary(lab: TLab) {
  return { id: lab.id, title: lab.title, mode: lab.mode, level: lab.level, minutes: lab.minutes, summary: lab.summary, objectives: lab.objectives, skills: lab.skills, commands: lab.commands, nodes: lab.topology.nodes.length, reboot: lab.grading.reboot, requires: lab.requires, tags: lab.tags, symptom: lab.diagnosis?.symptom };
}

export function examView(ex: TMockExam, content: Content, facts: Facts = {}) {
  return {
    id: ex.id, title: ex.title, minutes: ex.minutes, summary: ex.summary, instructions: resolveFactsLenient(ex.instructions, facts), pass_score: ex.pass_score, requires: ex.requires,
    topology: { network: ex.topology.network, nodes: ex.topology.nodes.map((n) => ({ ...n, templateTitle: content.templates.get(n.template)?.title ?? n.template, disks: n.disks ?? content.templates.get(n.template)?.disks ?? [], nics: n.nics ?? content.templates.get(n.template)?.nics ?? 1 })) },
    tasks: tasksView(ex, facts, { steps: false, hints: false }).map((t) => ({ ...t, objectives: ex.tasks.find((x) => x.id === t.id)!.objectives, skills: ex.tasks.find((x) => x.id === t.id)!.skills })),
  };
}
