/**
 * The COMPLETE rule for a Learn chapter (curriculum module): Theory + Commands + Visuals + Verify + Common Failures +
 * Guided Lab + Independent Lab + Troubleshooting Lab + Quiz + Cheat Sheet + EX200 mapping. Computed from content, so
 * the indicator in Learn and the content check can never disagree with what is actually written.
 */
import type { Content } from './loader.ts';

export type CompletenessKey = 'theory' | 'commands' | 'visuals' | 'verify' | 'failures' | 'guided' | 'independent' | 'troubleshooting' | 'quiz' | 'cheatsheet' | 'ex200';
export interface CompletenessItem { key: CompletenessKey; ok: boolean; detail: string }
export interface ModuleCompleteness { id: string; complete: boolean; items: CompletenessItem[] }

const MIN_QUESTIONS = 5;
const DIAGRAM = /^```(flow|layers|annotated|diagnose)\s*$/m;

/** The text of a `## Heading` section of a lesson body, without the heading. */
export function section(body: string, heading: string): string {
  const parts = body.split(/^## /m);
  const hit = parts.find((p) => p.startsWith(`${heading}\n`) || p.startsWith(`${heading}\r\n`));
  return hit ? hit.slice(heading.length).trim() : '';
}

const words = (s: string) => s.replace(/```[\s\S]*?```/g, ' code ').split(/\s+/).filter(Boolean).length;

export function completeness(c: Content): ModuleCompleteness[] {
  return c.curriculum.modules.map((m) => {
    const planned = m.lessons.filter((l) => typeof l !== 'string').length;
    const lessons = m.lessons.filter((l): l is string => typeof l === 'string').map((id) => c.lessons.get(id))
      // "Beyond RHCSA" lessons are extras; the rule applies to the exam lessons of the chapter.
      .filter((l): l is NonNullable<typeof l> => l !== undefined && !l.meta.beyond);
    const names = (ls: typeof lessons) => ls.map((l) => l.meta.id).join(', ');
    const lacking = (test: (body: string) => boolean) => lessons.filter((l) => !test(l.body));
    const labIds = new Set([...m.track, ...lessons.flatMap((l) => l.meta.labs)]);
    const labs = [...labIds].map((id) => c.labs.get(id)).filter((l) => l !== undefined);
    const byMode = (mode: string) => labs.filter((l) => l.mode === mode).map((l) => l.id);
    const commands = new Set(lessons.flatMap((l) => l.meta.commands));
    const objectives = new Set(lessons.flatMap((l) => l.meta.objectives));
    const sheets = [...c.cheatsheets.values()].filter((s) => s.meta.modules.includes(m.id)).map((s) => s.meta.id);

    const noVisual = lacking((b) => DIAGRAM.test(section(b, 'Visualize')));
    const noVerify = lacking((b) => words(section(b, 'Verify')) >= 20);
    const noFailures = lacking((b) => words(section(b, 'Common Mistakes')) >= 20 && /^```diagnose\s*$/m.test(section(b, 'Why Did This Fail?')));
    const fewQuestions = lessons.filter((l) => (c.quizzes.get(l.meta.id)?.length ?? 0) < MIN_QUESTIONS);
    const noSheetSection = lacking((b) => section(b, 'Cheat Sheet').length > 0);

    const items: CompletenessItem[] = [
      { key: 'theory', ok: lessons.length > 0 && planned === 0, detail: planned ? `${planned} planned lesson(s) not written` : `${lessons.length} lesson(s)` },
      { key: 'commands', ok: commands.size >= 3, detail: `${commands.size} commands with reference pages` },
      { key: 'visuals', ok: lessons.length > 0 && noVisual.length === 0, detail: noVisual.length ? `no diagram in: ${names(noVisual)}` : 'diagram in every lesson' },
      { key: 'verify', ok: lessons.length > 0 && noVerify.length === 0, detail: noVerify.length ? `thin Verify in: ${names(noVerify)}` : 'Verify in every lesson' },
      { key: 'failures', ok: lessons.length > 0 && noFailures.length === 0, detail: noFailures.length ? `missing in: ${names(noFailures)}` : 'Common Mistakes and Why Did This Fail? in every lesson' },
      { key: 'guided', ok: byMode('guided').length > 0, detail: byMode('guided').join(', ') || 'no guided lab' },
      { key: 'independent', ok: byMode('independent').length > 0, detail: byMode('independent').join(', ') || 'no independent lab' },
      { key: 'troubleshooting', ok: byMode('troubleshooting').length > 0, detail: byMode('troubleshooting').join(', ') || 'no troubleshooting lab' },
      { key: 'quiz', ok: lessons.length > 0 && fewQuestions.length === 0, detail: fewQuestions.length ? `fewer than ${MIN_QUESTIONS} questions in: ${names(fewQuestions)}` : `${lessons.reduce((s, l) => s + (c.quizzes.get(l.meta.id)?.length ?? 0), 0)} questions` },
      { key: 'cheatsheet', ok: sheets.length > 0 && noSheetSection.length === 0, detail: sheets.length ? sheets.join(', ') : 'no cheat sheet lists this chapter' },
      { key: 'ex200', ok: objectives.size > 0, detail: `${objectives.size} EX200 objective(s)` },
    ];
    return { id: m.id, complete: items.every((i) => i.ok), items };
  });
}
