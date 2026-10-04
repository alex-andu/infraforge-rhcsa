/** Course metadata (curriculum, labs, commands, glossary, objectives, skills) loaded once after sign-in. */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CommandSummary, LabSummary, LessonRef, Meta, Module, TTerm, User } from './types.ts';

export interface MetaIndex {
  meta: Meta;
  user: User;
  labs: Map<string, LabSummary>;
  commands: Map<string, CommandSummary>;
  terms: Map<string, TTerm>;
  objectives: Map<string, { id: string; text: string; domain: string; domainTitle: string }>;
  skills: Map<string, { id: string; title: string; summary: string; objectives: string[]; domain: string; domainTitle: string }>;
  lessons: Map<string, LessonRef & { module: Module }>;
  /** Written lessons in course order (for previous/next navigation). */
  lessonOrder: string[];
  refresh: () => void;
}

const Ctx = createContext<MetaIndex | null>(null);

export function MetaProvider({ meta, user, refresh, children }: { meta: Meta; user: User; refresh: () => void; children: ReactNode }) {
  const value = useMemo<MetaIndex>(() => {
    const objectives = new Map<string, { id: string; text: string; domain: string; domainTitle: string }>();
    for (const d of meta.objectives.domains) for (const o of d.objectives) objectives.set(o.id, { ...o, domain: d.id, domainTitle: d.title });
    const skills = new Map<string, { id: string; title: string; summary: string; objectives: string[]; domain: string; domainTitle: string }>();
    for (const d of meta.skills.domains) for (const s of d.skills) skills.set(s.id, { ...s, domain: d.id, domainTitle: d.title });
    const lessons = new Map<string, LessonRef & { module: Module }>();
    const lessonOrder: string[] = [];
    for (const m of meta.curriculum.modules) for (const l of m.lessons) { lessons.set(l.id, { ...l, module: m }); if (!l.planned) lessonOrder.push(l.id); }
    return {
      meta, user, refresh,
      labs: new Map(meta.labs.map((l) => [l.id, l])),
      commands: new Map(meta.commands.map((c) => [c.id, c])),
      terms: new Map(meta.terms.map((t) => [t.id, t])),
      objectives, skills, lessons, lessonOrder,
    };
  }, [meta, user, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMeta(): MetaIndex {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMeta outside MetaProvider');
  return v;
}

/** The mock exam an attempt belongs to: generated exams have ids such as MOCK-05-k3x9 for the generator MOCK-05. */
export const examFor = (exams: Meta['exams'], ref: string | null | undefined) => (ref ? exams.find((e) => e.id === ref || ref.startsWith(`${e.id}-`)) : undefined);

export const labUrl = (l: { id: string; mode: string }) => (l.mode === 'troubleshooting' ? `/troubleshooting/${l.id}` : `/labs/${l.id}`);
