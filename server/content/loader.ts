/**
 * Loads and validates everything under /content and cross-checks references
 * (objectives, skills, labs, commands, terms, components, templates).
 */
import fs from 'node:fs';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';
import type { z } from 'zod';
import * as S from '../../shared/schema.ts';
import { conflicts, examFromTasks, labFromTask, missingNeeds } from './compose.ts';
import { completeness } from './completeness.ts';

export const CONTENT_DIR = path.resolve(import.meta.dirname, '..', '..', 'content');

/** Answer patterns that would read as regex syntax if shown to a learner. */
const REGEXY = /[\\()[\]|?*+^$]/;
const accepts = (answers: string[], text: string) => answers.some((a) => { try { return new RegExp(`^(?:${a})$`).test(text.trim().replace(/\s+/g, ' ')); } catch { return false; } });

export interface Issue { level: 'error' | 'warn'; file: string; message: string }
export interface Lesson { meta: S.TLessonMeta; body: string; words: number; file: string }
export interface MdPage<M> { meta: M; body: string; file: string }

export interface Content {
  objectives: S.TObjectives;
  objectiveIndex: Map<string, { id: string; text: string; domain: string; domainTitle: string }>;
  skills: S.TSkills;
  skillIndex: Map<string, { id: string; title: string; summary: string; objectives: string[]; domain: string; domainTitle: string }>;
  curriculum: S.TCurriculum;
  lessons: Map<string, Lesson>;
  quizzes: Map<string, S.TQuestion[]>;
  questions: Map<string, S.TQuestion & { lesson: string }>;
  commands: Map<string, S.TCommand>;
  terms: Map<string, S.TTerm>;
  templates: Map<string, S.TTemplateProfile>;
  components: Map<string, S.TComponent>;
  labs: Map<string, S.TLab>;
  exams: Map<string, S.TMockExam>;
  /** Exam-style task catalog; every task is also in `labs` as an exam-task lab with the same id. */
  examTasks: Map<string, S.TExamTask>;
  /** Mock exams drawn at random from the catalog for every attempt (compose.random). */
  generators: Map<string, S.TComposedExam>;
  cheatsheets: Map<string, MdPage<S.TCheatSheetMeta>>;
  reference: Map<string, MdPage<S.TReferenceMeta>>;
  errors: Map<string, S.TErrorEntry>;
  cases: Map<string, S.TCaseStudy>;
  issues: Issue[];
}

function walk(dir: string, ext: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (e.name.endsWith(ext) && !e.name.startsWith('_')) out.push(p);
  }
  return out.sort();
}

export function loadContent(dir = CONTENT_DIR): Content {
  const issues: Issue[] = [];
  const rel = (f: string) => path.relative(dir, f);
  const err = (f: string, m: string) => issues.push({ level: 'error', file: rel(f), message: m });
  const warn = (f: string, m: string) => issues.push({ level: 'warn', file: rel(f), message: m });

  const readYaml = (f: string): unknown => {
    try { return loadYaml(fs.readFileSync(f, 'utf8')); } catch (e) { err(f, `YAML: ${(e as Error).message}`); return null; }
  };
  function parse<T extends z.ZodType>(schema: T, data: unknown, f: string): z.infer<T> | null {
    const r = schema.safeParse(data);
    if (r.success) return r.data;
    for (const i of r.error.issues.slice(0, 15)) err(f, `${i.path.join('.') || '(root)'}: ${i.message}`);
    return null;
  }
  const one = <T extends z.ZodType>(schema: T, name: string): z.infer<T> | null => {
    const f = path.join(dir, name);
    if (!fs.existsSync(f)) { err(f, 'missing file'); return null; }
    return parse(schema, readYaml(f), f);
  };

  const objectives = one(S.Objectives, 'objectives.yaml') ?? { exam: '', title: '', platform: '', source: 'https://example.invalid', verified: '', domains: [] };
  const objectiveIndex: Content['objectiveIndex'] = new Map();
  for (const d of objectives.domains) for (const o of d.objectives) {
    if (objectiveIndex.has(o.id)) err(path.join(dir, 'objectives.yaml'), `duplicate objective ${o.id}`);
    objectiveIndex.set(o.id, { ...o, domain: d.id, domainTitle: d.title });
  }

  const skills = one(S.Skills, 'skills.yaml') ?? { domains: [] };
  const skillIndex: Content['skillIndex'] = new Map();
  for (const d of skills.domains) for (const s of d.skills) {
    if (skillIndex.has(s.id)) err(path.join(dir, 'skills.yaml'), `duplicate skill ${s.id}`);
    skillIndex.set(s.id, { ...s, domain: d.id, domainTitle: d.title });
  }

  const curriculum = one(S.Curriculum, 'curriculum.yaml') ?? { course: { id: 'rhcsa', title: '', exam: '', summary: '' }, modules: [] };

  const templates = new Map<string, S.TTemplateProfile>();
  const tf = one(S.TemplatesFile, 'templates.yaml');
  for (const t of tf?.templates ?? []) templates.set(t.id, t);

  const components = new Map<string, S.TComponent>();
  for (const f of walk(path.join(dir, 'components'), '.yaml')) {
    const data = parse(S.ComponentFile, readYaml(f), f);
    for (const comp of data?.components ?? []) {
      if (components.has(comp.id)) err(f, `duplicate component ${comp.id}`);
      components.set(comp.id, comp);
      for (const m of comp.script.matchAll(/\{\{([a-z_][a-z0-9_]*)\}\}/g)) if (!comp.params[m[1]]) err(f, `${comp.id}: script uses undeclared param {{${m[1]}}}`);
    }
  }

  // lessons
  const lessons = new Map<string, Lesson>();
  for (const f of walk(path.join(dir, 'lessons'), '.md')) {
    const raw = fs.readFileSync(f, 'utf8');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) { err(f, 'missing YAML frontmatter'); continue; }
    let fm: unknown;
    try { fm = loadYaml(m[1]); } catch (e) { err(f, `frontmatter: ${(e as Error).message}`); continue; }
    const meta = parse(S.LessonMeta, fm, f);
    if (!meta) continue;
    if (lessons.has(meta.id)) err(f, `duplicate lesson ${meta.id}`);
    const body = m[2];
    const headings = [...body.matchAll(/^## (.+?)\s*$/gm)].map((x) => x[1]);
    let at = -1;
    for (const s of S.LESSON_SECTIONS) {
      const i = headings.indexOf(s);
      if (i < 0) err(f, `missing section "## ${s}"`);
      else if (i < at) err(f, `section "## ${s}" is out of order`);
      else at = i;
    }
    const words = body.replace(/```[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length;
    if (words < 1200) warn(f, `only ${words} words of prose; substantial lessons should be deeper`);
    lessons.set(meta.id, { meta, body, words, file: rel(f) });
  }

  // quizzes
  const quizzes = new Map<string, S.TQuestion[]>();
  const questions: Content['questions'] = new Map();
  for (const f of walk(path.join(dir, 'quizzes'), '.yaml')) {
    const data = parse(S.QuizFile, readYaml(f), f);
    if (!data) continue;
    quizzes.set(data.lesson, data.questions);
    for (const q of data.questions) {
      if (questions.has(q.id)) err(f, `duplicate question ${q.id}`);
      questions.set(q.id, { ...q, lesson: data.lesson });
      if (q.type === 'single' && q.options.filter((o) => o.correct).length !== 1) err(f, `${q.id}: single needs exactly one correct option`);
      if (q.type === 'multi' && q.options.filter((o) => o.correct).length !== q.select) err(f, `${q.id}: select=${q.select} but ${q.options.filter((o) => o.correct).length} correct`);
      if (q.type === 'command') {
        for (const a of q.answers) { try { new RegExp(a); } catch { err(f, `${q.id}: invalid answer regex ${a}`); } }
        if (!q.example && REGEXY.test(q.answers[0])) err(f, `${q.id}: answers[0] is a pattern; add an "example" with a literal accepted command`);
        if (q.example && !accepts(q.answers, q.example)) err(f, `${q.id}: example "${q.example}" is not accepted by its own answers`);
      }
    }
  }

  const commands = new Map<string, S.TCommand>();
  for (const f of walk(path.join(dir, 'commands'), '.yaml')) {
    const data = parse(S.CommandFile, readYaml(f), f);
    for (const x of data?.commands ?? []) {
      if (commands.has(x.id)) err(f, `duplicate command ${x.id}`);
      commands.set(x.id, x);
      for (const d of x.drills) {
        for (const a of d.answers) { try { new RegExp(a); } catch { err(f, `${x.id}/${d.id}: invalid answer regex`); } }
        if (!d.example && REGEXY.test(d.answers[0])) err(f, `${x.id}/${d.id}: answers[0] is a pattern; add an "example" with a literal accepted command`);
        if (d.example && !accepts(d.answers, d.example)) err(f, `${x.id}/${d.id}: example "${d.example}" is not accepted by its own answers`);
      }
    }
  }

  const terms = new Map<string, S.TTerm>();
  for (const f of walk(path.join(dir, 'glossary'), '.yaml')) {
    const data = parse(S.GlossaryFile, readYaml(f), f);
    for (const t of data?.terms ?? []) { if (terms.has(t.id)) err(f, `duplicate term ${t.id}`); terms.set(t.id, t); }
  }

  const labs = new Map<string, S.TLab>();
  const labFiles = new Map<string, string>();
  for (const f of walk(path.join(dir, 'labs'), '.yaml')) {
    const lab = parse(S.Lab, readYaml(f), f);
    if (!lab) continue;
    if (labs.has(lab.id)) err(f, `duplicate lab ${lab.id}`);
    labs.set(lab.id, lab);
    labFiles.set(lab.id, f);
  }
  const examTasks = new Map<string, S.TExamTask>();
  for (const f of walk(path.join(dir, 'exam-tasks'), '.yaml')) {
    for (const t of parse(S.ExamTaskFile, readYaml(f), f)?.tasks ?? []) {
      if (examTasks.has(t.id) || labs.has(t.id)) { err(f, `duplicate id ${t.id}`); continue; }
      for (const m of missingNeeds(t)) err(f, `${t.id}: ${m}`);
      examTasks.set(t.id, t);
      try { labs.set(t.id, labFromTask(t, templates)); labFiles.set(t.id, f); } catch (e) { err(f, `${t.id}: ${(e as Error).message}`); }
    }
  }
  const exams = new Map<string, S.TMockExam>();
  const examFiles = new Map<string, string>();
  const generators = new Map<string, S.TComposedExam>();
  for (const f of walk(path.join(dir, 'exams'), '.yaml')) {
    const data = readYaml(f);
    let ex: S.TMockExam | null = null;
    if (data && typeof data === 'object' && 'compose' in data) {
      const c = parse(S.ComposedExam, data, f);
      if (!c) continue;
      if ('random' in c.compose) {
        if (exams.has(c.id) || generators.has(c.id)) err(f, `duplicate exam ${c.id}`);
        generators.set(c.id, c);
        const pool = [...examTasks.values()].filter((t) => !('random' in c.compose) || !c.compose.random.levels || c.compose.random.levels.includes(t.level));
        if (pool.length < c.compose.random.count) err(f, `the catalog has ${pool.length} eligible tasks, fewer than the ${c.compose.random.count} to draw`);
        continue;
      }
      const picked = c.compose.tasks.map((id) => examTasks.get(id));
      c.compose.tasks.forEach((id, i) => { if (!picked[i]) err(f, `unknown exam task ${id}`); });
      const list = picked.filter((t): t is S.TExamTask => !!t);
      for (const m of conflicts(list)) err(f, `tasks conflict: ${m}`);
      try { ex = examFromTasks(c, list, templates); } catch (e) { err(f, (e as Error).message); continue; }
    } else ex = parse(S.MockExam, data, f);
    if (!ex) continue;
    if (exams.has(ex.id) || generators.has(ex.id)) err(f, `duplicate exam ${ex.id}`);
    exams.set(ex.id, ex);
    examFiles.set(ex.id, f);
  }

  // ---------- cross references ----------
  const need = (f: string, kind: string, ids: Iterable<string>, has: (id: string) => boolean) => {
    for (const x of ids) if (!has(x)) err(f, `unknown ${kind} "${x}"`);
  };
  const isObj = (x: string) => objectiveIndex.has(x);
  const isSkill = (x: string) => skillIndex.has(x);
  for (const s of skillIndex.values()) need(path.join(dir, 'skills.yaml'), 'objective', s.objectives, isObj);

  const curriculumLessons = new Set<string>();
  for (const mod of curriculum.modules) {
    for (const l of mod.lessons) {
      const lid = typeof l === 'string' ? l : l.id;
      if (curriculumLessons.has(lid)) err(path.join(dir, 'curriculum.yaml'), `lesson ${lid} listed twice`);
      curriculumLessons.add(lid);
      if (typeof l === 'string' && !lessons.has(l)) err(path.join(dir, 'curriculum.yaml'), `lesson file for "${l}" not found (mark it planned: true until written)`);
      if (typeof l !== 'string') { need(path.join(dir, 'curriculum.yaml'), 'objective', l.objectives, isObj); need(path.join(dir, 'curriculum.yaml'), 'skill', l.skills, isSkill); }
    }
    need(path.join(dir, 'curriculum.yaml'), 'lab', mod.track, (x) => labs.has(x));
  }
  for (const l of lessons.values()) {
    const f = path.join(dir, l.file);
    if (!curriculumLessons.has(l.meta.id)) warn(f, 'lesson is not listed in curriculum.yaml');
    if (!curriculum.modules.some((m) => m.id === l.meta.module)) err(f, `unknown module ${l.meta.module}`);
    need(f, 'objective', l.meta.objectives, isObj);
    need(f, 'skill', l.meta.skills, isSkill);
    need(f, 'command', l.meta.commands, (x) => commands.has(x));
    need(f, 'lab', l.meta.labs, (x) => labs.has(x));
    need(f, 'term', l.meta.terms, (x) => terms.has(x));
    need(f, 'lesson', l.meta.related, (x) => lessons.has(x));
    for (const m of l.body.matchAll(/\[\[([a-z0-9-]+)(?:\|[^\]]+)?\]\]/g)) if (!terms.has(m[1])) err(f, `glossary link [[${m[1]}]] has no term`);
    for (const m of l.body.matchAll(/\[\[cmd:([a-z0-9-]+)(?:\|[^\]]+)?\]\]/g)) if (!commands.has(m[1])) err(f, `command link [[cmd:${m[1]}]] has no command`);
    for (const m of l.body.matchAll(/^::lab\[([^\]]+)\]/gm)) if (!labs.has(m[1])) err(f, `::lab[${m[1]}] not found`);
    if (!quizzes.has(l.meta.id)) warn(f, 'lesson has no quiz file');
  }
  for (const [lid, qs] of quizzes) {
    if (!lessons.has(lid)) err(path.join(dir, 'quizzes'), `quiz for unknown lesson ${lid}`);
    for (const q of qs) { need(path.join(dir, 'quizzes', lid), 'objective', q.objectives, isObj); need(path.join(dir, 'quizzes', lid), 'skill', q.skills, isSkill); }
  }
  for (const x of commands.values()) {
    need(path.join(dir, 'commands'), 'skill', x.skills, isSkill);
    need(path.join(dir, 'commands'), 'objective', x.objectives, isObj);
    need(path.join(dir, 'commands'), `command (related of ${x.id})`, x.related, (r) => commands.has(r));
  }
  for (const t of terms.values()) need(path.join(dir, 'glossary'), `term (see of ${t.id})`, t.see, (r) => terms.has(r));

  const checkEnv = (f: string, env: { topology: S.TLab['topology']; setup: S.TLab['setup']; faults: S.TLab['faults']; tasks: S.TTask[] }) => {
    const nodes = new Set(env.topology.nodes.map((n) => n.name));
    if (nodes.size !== env.topology.nodes.length) err(f, 'duplicate node names');
    for (const n of env.topology.nodes) if (!templates.has(n.template)) err(f, `unknown template ${n.template}`);
    for (const u of [...env.setup, ...env.faults]) {
      const comp = components.get(u.component);
      if (!comp) { err(f, `unknown component ${u.component}`); continue; }
      if (u.node && !nodes.has(u.node)) err(f, `component ${u.component} targets unknown node ${u.node}`);
      for (const k of Object.keys(u.with)) if (!comp.params[k]) err(f, `component ${u.component} has no param "${k}"`);
      for (const [k, p] of Object.entries(comp.params)) if (p.required && p.default === undefined && u.with[k] === undefined) err(f, `component ${u.component} needs param "${k}"`);
    }
    const taskIds = new Set<string>();
    for (const t of env.tasks) {
      if (taskIds.has(t.id)) err(f, `duplicate task ${t.id}`);
      taskIds.add(t.id);
      need(f, 'skill', t.skills, isSkill);
      for (const c of t.checks) {
        if (c.node && !nodes.has(c.node)) err(f, `task ${t.id}: check targets unknown node ${c.node}`);
        if ('from' in c && typeof c.from === 'string' && !nodes.has(c.from)) err(f, `task ${t.id}: check "from" unknown node ${c.from}`);
      }
    }
  };
  for (const lab of labs.values()) {
    const f = labFiles.get(lab.id)!;
    need(f, 'objective', lab.objectives, isObj);
    need(f, 'skill', lab.skills, isSkill);
    need(f, 'command', lab.commands, (x) => commands.has(x));
    need(f, 'prerequisite lab', lab.prerequisites, (x) => labs.has(x));
    checkEnv(f, lab);
    if (lab.mode === 'troubleshooting' && !lab.diagnosis) err(f, 'troubleshooting labs need a diagnosis block');
    if (lab.mode === 'troubleshooting' && lab.faults.length === 0) err(f, 'troubleshooting labs need at least one fault');
    if (lab.mode === 'guided' && lab.tasks.some((t) => t.steps.length === 0)) err(f, 'guided labs need steps on every task');
    if (lab.topology.nodes.some((n) => !n.ssh) && !lab.requires.includes('console')) err(f, 'a node without an SSH terminal (ssh: false) needs requires: [console]');
    if ((lab.mode === 'assisted' || lab.mode === 'troubleshooting') && lab.tasks.every((t) => t.hints.length === 0)) warn(f, `${lab.mode} lab has no hints`);
    if (lab.tasks.some((t) => t.help) && lab.tasks.some((t) => !t.help)) err(f, `help must be on every task or on none (missing: ${lab.tasks.filter((t) => !t.help).map((t) => t.id).join(', ')})`);
    if (lab.mode === 'independent' && lab.tasks.some((t) => t.steps.length > 0)) err(f, 'independent labs must not carry step-by-step instructions');
  }
  for (const ex of exams.values()) {
    const f = examFiles.get(ex.id)!;
    checkEnv(f, ex);
    for (const t of ex.tasks) { need(f, 'objective', t.objectives, isObj); if (t.hints.length || t.steps.length) err(f, `task ${t.id}: mock exams have no hints or steps`); }
  }
  // Reference layer: cheat sheets, reference pages, error library, case studies.
  const mdLinks = (f: string, text: string) => {
    for (const m of text.matchAll(/\[\[([a-z0-9-]+)(?:\|[^\]]+)?\]\]/g)) if (!terms.has(m[1])) err(f, `glossary link [[${m[1]}]] has no term`);
    for (const m of text.matchAll(/\[\[cmd:([a-z0-9-]+)(?:\|[^\]]+)?\]\]/g)) if (!commands.has(m[1])) err(f, `command link [[cmd:${m[1]}]] has no command`);
    for (const m of text.matchAll(/^::lab\[([^\]]+)\]/gm)) if (!labs.has(m[1])) err(f, `::lab[${m[1]}] not found`);
  };
  const mdPages = <M extends { id: string }>(sub: string, schema: z.ZodType<M>) => {
    const out = new Map<string, MdPage<M>>();
    for (const f of walk(path.join(dir, sub), '.md')) {
      const m = fs.readFileSync(f, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (!m) { err(f, 'missing YAML frontmatter'); continue; }
      let fm: unknown;
      try { fm = loadYaml(m[1]); } catch (e) { err(f, `frontmatter: ${(e as Error).message}`); continue; }
      const meta = parse(schema, fm, f);
      if (!meta) continue;
      if (out.has(meta.id)) err(f, `duplicate ${sub} page ${meta.id}`);
      if (path.basename(f, '.md') !== meta.id) err(f, `file name must be ${meta.id}.md`);
      mdLinks(f, m[2]);
      out.set(meta.id, { meta, body: m[2], file: rel(f) });
    }
    return out;
  };
  const cheatsheets = mdPages('cheatsheets', S.CheatSheetMeta);
  for (const c of cheatsheets.values()) {
    const f = path.join(dir, c.file);
    need(f, 'module', c.meta.modules, (x) => curriculum.modules.some((m) => m.id === x));
    need(f, 'objective', c.meta.objectives, isObj);
    need(f, 'command', c.meta.commands, (x) => commands.has(x));
  }
  const reference = mdPages('reference', S.ReferenceMeta);
  const listFiles = <T extends { id: string }>(sub: string, schema: z.ZodType<{ [k: string]: T[] }>, key: string) => {
    const out = new Map<string, T & { file: string }>();
    for (const f of walk(path.join(dir, sub), '.yaml')) {
      const data = parse(schema, readYaml(f), f);
      if (!data) continue;
      for (const x of data[key]) {
        if (out.has(x.id)) err(f, `duplicate ${key} entry ${x.id}`);
        out.set(x.id, { ...x, file: rel(f) });
      }
    }
    return out;
  };
  const errorsWithFile = listFiles<S.TErrorEntry>('errors', S.ErrorFile as never, 'errors');
  const casesWithFile = listFiles<S.TCaseStudy>('cases', S.CaseFile as never, 'cases');
  for (const e of errorsWithFile.values()) {
    const f = path.join(dir, e.file);
    need(f, `objective (${e.id})`, e.objectives, isObj);
    need(f, `error (related of ${e.id})`, e.related, (x) => errorsWithFile.has(x));
    need(f, `case (of ${e.id})`, e.cases, (x) => casesWithFile.has(x));
    for (const c of e.causes) {
      if (c.lesson && !lessons.has(c.lesson)) err(f, `${e.id}: unknown lesson ${c.lesson}`);
      if (c.lab && !labs.has(c.lab)) err(f, `${e.id}: unknown lab ${c.lab}`);
      mdLinks(f, c.fix);
    }
    mdLinks(f, e.summary + (e.never ?? ''));
  }
  for (const c of casesWithFile.values()) {
    const f = path.join(dir, c.file);
    need(f, `objective (${c.id})`, c.objectives, isObj);
    need(f, `skill (${c.id})`, c.skills, isSkill);
    need(f, `lesson (${c.id})`, c.lessons, (x) => lessons.has(x));
    need(f, `lab (${c.id})`, c.labs, (x) => labs.has(x));
    need(f, `error (${c.id})`, c.errors, (x) => errorsWithFile.has(x));
    mdLinks(f, [c.story, c.did, c.observed, c.why, c.fix, c.verify].join('\n'));
  }
  const strip = <T>(m: Map<string, T & { file: string }>) => new Map([...m].map(([k, { file: _f, ...v }]) => [k, v as unknown as T]));
  const errors = strip<S.TErrorEntry>(errorsWithFile);
  const cases = strip<S.TCaseStudy>(casesWithFile);

  // Objective coverage report (warnings only: the platform grows into full coverage).
  for (const o of objectiveIndex.values()) {
    const lesson = [...lessons.values()].some((l) => l.meta.objectives.includes(o.id)) || curriculum.modules.some((m) => m.lessons.some((l) => typeof l !== 'string' && l.objectives.includes(o.id)));
    if (!lesson) warn(path.join(dir, 'objectives.yaml'), `objective ${o.id} is not mapped to any lesson (written or planned)`);
  }

  const content: Content = { objectives, objectiveIndex, skills, skillIndex, curriculum, lessons, quizzes, questions, commands, terms, templates, components, labs, exams, examTasks, generators, cheatsheets, reference, errors, cases, issues };
  // The COMPLETE rule per Learn chapter (warnings only: it is a target, reported in the UI as well).
  for (const m of completeness(content)) {
    const missing = m.items.filter((i) => !i.ok);
    if (missing.length) warn(path.join(dir, 'curriculum.yaml'), `chapter ${m.id} is not COMPLETE: ${missing.map((i) => `${i.key} (${i.detail})`).join('; ')}`);
  }
  return content;
}
