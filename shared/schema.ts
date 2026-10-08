/**
 * Content schemas. Everything a learner reads or does (objectives, skills, lessons, quizzes, commands, labs,
 * scenario components, templates, glossary, mock exams) is data under /content, validated against these schemas
 * at server start and by `npm run content:check`.
 */
import { z } from 'zod';
import { Check } from './checks.ts';

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, 'ids use letters, digits and dashes');
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, digits and dashes');
const md = z.string();
export const Level = z.enum(['foundation', 'intermediate', 'advanced']);
const source = z.object({ title: z.string(), url: z.url() }).strict();

// ---------------- EX200 objectives ----------------
export const Objectives = z.object({
  exam: z.string(),
  title: z.string(),
  platform: z.string(),
  source: z.url(),
  verified: z.string(),
  note: z.string().optional(),
  domains: z.array(z.object({
    id,
    title: z.string(),
    objectives: z.array(z.object({ id, text: z.string() }).strict()).min(1),
  }).strict()).min(1),
}).strict();
export type TObjectives = z.infer<typeof Objectives>;

// ---------------- skills ----------------
export const Skills = z.object({
  domains: z.array(z.object({
    id,
    title: z.string(),
    skills: z.array(z.object({
      id: slug,
      title: z.string(),
      summary: z.string(),
      objectives: z.array(id).default([]),
    }).strict()).min(1),
  }).strict()).min(1),
}).strict();
export type TSkills = z.infer<typeof Skills>;

// ---------------- curriculum ----------------
const plannedLesson = z.object({
  id: slug,
  title: z.string(),
  planned: z.literal(true),
  objectives: z.array(id).default([]),
  skills: z.array(slug).default([]),
  beyond: z.boolean().optional(),
}).strict();
export const Curriculum = z.object({
  course: z.object({ id: slug, title: z.string(), exam: z.string(), summary: z.string() }).strict(),
  modules: z.array(z.object({
    id,
    number: z.number().int(),
    title: z.string(),
    summary: z.string(),
    /** Written lessons by id, or planned lessons that are announced but not yet written. */
    lessons: z.array(z.union([slug, plannedLesson])).min(1),
    /** Mastery-track labs in recommended order. */
    track: z.array(id).default([]),
  }).strict()).min(1),
}).strict();
export type TCurriculum = z.infer<typeof Curriculum>;

// ---------------- lessons ----------------
export const LessonMeta = z.object({
  id: slug,
  title: z.string(),
  module: id,
  minutes: z.number().int().positive(),
  level: Level,
  summary: z.string(),
  objectives: z.array(id).min(1),
  skills: z.array(slug).min(1),
  commands: z.array(slug).default([]),
  labs: z.array(id).default([]),
  terms: z.array(slug).default([]),
  related: z.array(slug).default([]),
  /** The whole lesson goes beyond EX200 (still useful for a working admin). */
  beyond: z.boolean().default(false),
  sources: z.array(source).min(1),
}).strict();
export type TLessonMeta = z.infer<typeof LessonMeta>;

/** Required lesson sections, in order (## headings). */
export const LESSON_SECTIONS = [
  'Introduction', 'Objectives', 'Theory', 'Visualize', 'Commands', 'Annotated Output', 'Verify',
  'Common Mistakes', 'Why Did This Fail?', 'Exam Focus', 'Lab', 'Quiz', 'Summary', 'Cheat Sheet',
] as const;

// ---------------- quizzes ----------------
const option = z.object({ id: z.string().regex(/^[a-z]$/), text: md, correct: z.boolean().optional(), why: md }).strict();
const qbase = {
  id,
  kind: z.enum(['concept', 'command', 'output', 'scenario', 'order']),
  level: Level,
  objectives: z.array(id).min(1),
  skills: z.array(slug).min(1),
  /** Optional context: a scenario, a log excerpt, command output (markdown). */
  context: md.optional(),
  stem: md,
  explanation: md,
};
export const Question = z.discriminatedUnion('type', [
  z.object({ type: z.literal('single'), ...qbase, options: z.array(option).min(2) }).strict(),
  z.object({ type: z.literal('multi'), ...qbase, options: z.array(option).min(3), select: z.number().int().min(2) }).strict(),
  /** Free-text command completion; answers are anchored regular expressions matched after whitespace normalisation. */
  z.object({ type: z.literal('command'), ...qbase, answers: z.array(z.string()).min(1), placeholder: z.string().optional(), example: z.string().optional() }).strict(),
  /** Items listed in the correct order; the client receives them shuffled. */
  z.object({ type: z.literal('order'), ...qbase, items: z.array(z.string()).min(3) }).strict(),
]);
export type TQuestion = z.infer<typeof Question>;
export const QuizFile = z.object({ lesson: slug, questions: z.array(Question).min(1) }).strict();

// ---------------- commands ----------------
export const Command = z.object({
  id: slug,
  name: z.string(),
  group: z.string(),
  skills: z.array(slug).min(1),
  objectives: z.array(id).default([]),
  purpose: md,
  syntax: z.string(),
  options: z.array(z.object({ flag: z.string(), meaning: md }).strict()).default([]),
  examples: z.array(z.object({ run: z.string(), explain: md, output: z.string().optional() }).strict()).min(1),
  output: md.optional(),
  verify: md.optional(),
  mistakes: z.array(md).default([]),
  related: z.array(slug).default([]),
  exam: md,
  beyond: z.boolean().default(false),
  /** Quick recall drills, graded on the server. */
  drills: z.array(z.object({ id, prompt: md, answers: z.array(z.string()).min(1), example: z.string().optional(), explain: md }).strict()).default([]),
}).strict();
export type TCommand = z.infer<typeof Command>;
export const CommandFile = z.object({ commands: z.array(Command).min(1) }).strict();

// ---------------- glossary ----------------
export const Term = z.object({
  id: slug,
  term: z.string(),
  expansion: z.string().optional(),
  definition: md,
  see: z.array(slug).default([]),
}).strict();
export type TTerm = z.infer<typeof Term>;
export const GlossaryFile = z.object({ terms: z.array(Term).min(1) }).strict();

// ---------------- VM template profiles ----------------
export const TemplateProfile = z.object({
  id: slug,
  title: z.string(),
  description: z.string(),
  cpu: z.number().int().positive(),
  memory_mib: z.number().int().positive(),
  os_disk_gib: z.number().int().positive(),
  /** Extra blank disks every clone of this profile receives (unless the lab overrides). */
  disks: z.array(z.object({ size_gib: z.number().int().positive() }).strict()).default([]),
  /** Number of NICs; NIC 1 is always the platform-managed management interface. */
  nics: z.number().int().min(1).max(4).default(1),
}).strict();
export type TTemplateProfile = z.infer<typeof TemplateProfile>;
export const TemplatesFile = z.object({ templates: z.array(TemplateProfile).min(1) }).strict();

// ---------------- scenario components (setup + fault injectors) ----------------
export const ParamType = z.enum(['name', 'path', 'int', 'string', 'ipv4', 'cidr4', 'port', 'unit', 'url', 'octal', 'bool', 'device', 'text']);
export const Component = z.object({
  id: slug,
  kind: z.enum(['setup', 'fault']),
  title: z.string(),
  description: z.string(),
  /**
   * The effect does not survive a reboot (a runtime-only change, a running process) or makes the next boot fail
   * (a broken fstab entry). Labs using such a component take their Reset snapshot with memory, so Reset returns to
   * the running scenario instead of booting it.
   */
  volatile: z.boolean().default(false),
  params: z.record(z.string().regex(/^[a-z_][a-z0-9_]*$/), z.object({
    type: ParamType,
    required: z.boolean().default(true),
    default: z.union([z.string(), z.number(), z.boolean()]).optional(),
    description: z.string().optional(),
  }).strict()).default({}),
  /** Bash executed as root on the target node. {{param}} is replaced by the shell-quoted value. */
  script: z.string().min(1),
  /** Optional probe: exits 0 when the component's effect is present (confirms a fault was really injected). */
  verify: z.string().optional(),
}).strict();
export type TComponent = z.infer<typeof Component>;
export const ComponentFile = z.object({ components: z.array(Component).min(1) }).strict();

// ---------------- labs, troubleshooting, mock exams ----------------
const componentUse = z.object({
  node: z.string().optional(),
  component: slug,
  with: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
}).strict();

export const Topology = z.object({
  /** Logical network the nodes share (key in the server's lab network config). */
  network: z.string().default('lab'),
  nodes: z.array(z.object({
    name: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/),
    template: slug,
    role: z.string(),
    cpu: z.number().int().positive().optional(),
    memory_mib: z.number().int().positive().optional(),
    disks: z.array(z.object({ size_gib: z.number().int().positive() }).strict()).optional(),
    nics: z.number().int().min(1).max(4).optional(),
    /** Learner gets a terminal on this node. */
    terminal: z.boolean().default(true),
    /** Learner gets an SSH root shell on this node. false = serial console only (boot-recovery labs, requires: [console]). */
    ssh: z.boolean().default(true),
  }).strict()).min(1),
}).strict();

const guidedStep = z.object({
  title: z.string(),
  explain: md.optional(),
  command: z.string().optional(),
  expected: z.string().optional(),
  why: md.optional(),
  verify: z.string().optional(),
}).strict();

/** Optional help panel (SHOW/HIDE in the lab UI): up to four hints that do not give the answer away, and an explanation that may. */
export const TaskHelp = z.object({
  hints: z.array(md).max(4).default([]),
  explanation: md,
}).strict();

export const Task = z.object({
  id: slug,
  title: z.string(),
  /** The requirement as the learner sees it (markdown, may use {{facts}}). */
  description: md,
  /** Mock exams: points for this task. */
  points: z.number().int().positive().optional(),
  skills: z.array(slug).default([]),
  /** Guided labs: explained steps. */
  steps: z.array(guidedStep).default([]),
  /** Assisted/troubleshooting: progressive hints (concept → subsystem → command family → near-complete command). */
  hints: z.array(md).max(6).default([]),
  /** Collapsed help panel shown on request without the progressive hint counter (task-set labs). */
  help: TaskHelp.optional(),
  checks: z.array(Check).min(1),
}).strict();
export type TTask = z.infer<typeof Task>;

export const Diagnosis = z.object({
  symptom: md,
  causes: z.array(md).min(2),
  inspect: z.array(z.object({ run: z.string(), look_for: md }).strict()).min(1),
  evidence: md,
  root_cause: md,
  fix: md,
  verify: md,
}).strict();
export type TDiagnosis = z.infer<typeof Diagnosis>;

export const Requirement = z.enum(['console', 'repo', 'internet']);
export const LabMode = z.enum(['guided', 'assisted', 'independent', 'troubleshooting', 'exam-task', 'command']);
export const Lab = z.object({
  id,
  title: z.string(),
  version: z.number().int().positive(),
  mode: LabMode,
  level: Level,
  minutes: z.number().int().positive(),
  summary: z.string(),
  story: md.optional(),
  objectives: z.array(id).min(1),
  skills: z.array(slug).min(1),
  commands: z.array(slug).default([]),
  prerequisites: z.array(id).default([]),
  learning: z.array(z.string()).min(1),
  topology: Topology,
  /** Capabilities the lab needs beyond SSH: 'console' (serial console), 'repo' (local package mirror), 'internet' (outbound access from lab VMs). */
  requires: z.array(Requirement).default([]),
  setup: z.array(componentUse).default([]),
  faults: z.array(componentUse).default([]),
  tasks: z.array(Task).min(1),
  diagnosis: Diagnosis.optional(),
  grading: z.object({
    reboot: z.boolean().default(false),
    pass_score: z.number().min(1).max(100).default(100),
  }).strict().default({ reboot: false, pass_score: 100 }),
  solution: md,
  expiry_minutes: z.number().int().positive().optional(),
  tags: z.array(z.string()).default([]),
}).strict();
export type TLab = z.infer<typeof Lab>;

export const ExamDifficulty = z.enum(['beginner', 'intermediate', 'realistic', 'difficult', 'generated']);
export const MockExam = z.object({
  id,
  title: z.string(),
  version: z.number().int().positive(),
  difficulty: ExamDifficulty.default('realistic'),
  minutes: z.number().int().positive(),
  summary: z.string(),
  instructions: md,
  topology: Topology,
  requires: z.array(Requirement).default([]),
  setup: z.array(componentUse).default([]),
  faults: z.array(componentUse).default([]),
  tasks: z.array(Task.extend({ points: z.number().int().positive(), objectives: z.array(id).min(1) })).min(3),
  pass_score: z.number().min(1).max(100).default(70),
  solution: md,
}).strict();
export type TMockExam = z.infer<typeof MockExam>;

// ---------------- exam-style task catalog ----------------
export const ExamTaskCategory = z.enum(['users', 'permissions', 'files', 'packages', 'systemd', 'networking', 'selinux', 'firewall', 'storage', 'lvm', 'nfs', 'shell', 'boot']);
export type TExamTaskCategory = z.infer<typeof ExamTaskCategory>;
/**
 * One short exam-style task. It can be practised alone (the loader turns it into an `exam-task` lab with the same id)
 * and combined with others into a mock exam, either a fixed list (`compose.tasks`) or a random draw (`compose.random`).
 * Tasks always run on servera; serverb is a helper node (NFS server, time server, client) without a terminal.
 */
export const ExamTask = z.object({
  id: z.string().regex(/^XT-[A-Z]+-\d{2}$/, 'exam task ids look like XT-USERS-01'),
  category: ExamTaskCategory,
  level: Level,
  title: z.string(),
  /** One sentence for the catalog. */
  summary: z.string(),
  points: z.number().int().positive().default(10),
  minutes: z.number().int().positive().default(10),
  objectives: z.array(id).min(1),
  skills: z.array(slug).min(1),
  commands: z.array(slug).default([]),
  /** What servera and serverb must provide: extra disks (disk1..diskN), a second NIC, the helper node serverb. */
  needs: z.object({
    disks: z.number().int().min(0).max(3).default(0),
    nic2: z.boolean().default(false),
    serverb: z.boolean().default(false),
  }).strict().default({ disks: 0, nic2: false, serverb: false }),
  requires: z.array(Requirement).default([]),
  /**
   * Shared resources this task changes (disk1, nic2, httpd, hostname, default-target, tuned, journald, chrony, sshd,
   * repos, selinux-mode...). Two tasks that use the same resource are never combined in one exam.
   */
  uses: z.array(z.string().regex(/^[a-z0-9:_-]+$/)).default([]),
  setup: z.array(componentUse).default([]),
  faults: z.array(componentUse).default([]),
  description: md,
  checks: z.array(Check).min(1),
  solution: md,
  tags: z.array(z.string()).default([]),
}).strict();
export type TExamTask = z.infer<typeof ExamTask>;
export const ExamTaskFile = z.object({ tasks: z.array(ExamTask).min(1) }).strict();

/** A mock exam built from the catalog: a fixed list of task ids, or a random draw for every attempt. */
export const ComposedExam = z.object({
  id,
  title: z.string(),
  version: z.number().int().positive(),
  difficulty: ExamDifficulty,
  minutes: z.number().int().positive(),
  summary: z.string(),
  /** Extra instructions shown after the standard exam rules. */
  instructions: md.default(''),
  pass_score: z.number().min(1).max(100).default(70),
  compose: z.union([
    z.object({ tasks: z.array(z.string()).min(3) }).strict(),
    z.object({
      random: z.object({
        count: z.number().int().min(3).max(30),
        max_per_category: z.number().int().min(1).default(2),
        /** Draw only from these levels (default: all). */
        levels: z.array(Level).optional(),
      }).strict(),
    }).strict(),
  ]),
}).strict();
export type TComposedExam = z.infer<typeof ComposedExam>;

// ---------------- reference layer: cheat sheets, error library, case studies, reference pages ----------------
/** Areas used to group and filter the error library and the "Why did this fail?" case studies. */
export const Area = z.enum(['tools', 'users', 'permissions', 'processes', 'systemd', 'boot', 'logs', 'packages', 'networking', 'ssh', 'firewall', 'selinux', 'storage', 'lvm', 'nfs', 'shell']);
export type TArea = z.infer<typeof Area>;

/** Front matter of content/cheatsheets/*.md. The body is Markdown (## sections, tables, bash blocks). */
export const CheatSheetMeta = z.object({
  id: slug,
  title: z.string(),
  summary: z.string(),
  order: z.number().int(),
  /** Learn chapters (curriculum module ids) this sheet covers; it counts as their cheat sheet. */
  modules: z.array(id).default([]),
  objectives: z.array(id).default([]),
  commands: z.array(slug).default([]),
}).strict();
export type TCheatSheetMeta = z.infer<typeof CheatSheetMeta>;

/** Front matter of content/reference/*.md: quick-access pages (ports, paths, logs, config files, the lab itself). */
export const ReferenceMeta = z.object({
  id: slug,
  title: z.string(),
  summary: z.string(),
  order: z.number().int(),
  group: z.enum(['system', 'commands', 'platform']),
}).strict();
export type TReferenceMeta = z.infer<typeof ReferenceMeta>;

/** One entry of the searchable error / symptom library (content/errors/*.yaml). */
export const ErrorEntry = z.object({
  id: slug,
  /** The symptom as a learner would describe or search it. */
  title: z.string(),
  areas: z.array(Area).min(1),
  /** Literal messages that lead here (searchable). */
  messages: z.array(z.string()).default([]),
  summary: md,
  /** Possible causes, most frequent first; each tells how to prove it and how to fix it. */
  causes: z.array(z.object({
    title: z.string(),
    evidence: z.array(z.object({ run: z.string(), look_for: z.string() }).strict()).min(1),
    fix: md,
    verify: z.string().optional(),
    lesson: slug.optional(),
    lab: id.optional(),
  }).strict()).min(2),
  /** A tempting wrong fix and why it is wrong (for example disabling SELinux). */
  never: md.optional(),
  objectives: z.array(id).default([]),
  related: z.array(slug).default([]),
  cases: z.array(slug).default([]),
}).strict();
export type TErrorEntry = z.infer<typeof ErrorEntry>;
export const ErrorFile = z.object({ errors: z.array(ErrorEntry).min(1) }).strict();

/** A "Why did this fail?" case study (content/cases/*.yaml). */
export const CaseStudy = z.object({
  id: slug,
  title: z.string(),
  summary: z.string(),
  areas: z.array(Area).min(1),
  objectives: z.array(id).default([]),
  skills: z.array(slug).default([]),
  /** The situation and what the administrator wanted. */
  story: md,
  /** What was done (usually a console or bash block). */
  did: md,
  /** What happened, and when (after a reboot, from another host, as another user...). */
  observed: md,
  /** The mechanism behind the failure. */
  why: md,
  fix: md,
  verify: md,
  /** One sentence to remember. */
  takeaway: z.string(),
  lessons: z.array(slug).default([]),
  labs: z.array(id).default([]),
  errors: z.array(slug).default([]),
}).strict();
export type TCaseStudy = z.infer<typeof CaseStudy>;
export const CaseFile = z.object({ cases: z.array(CaseStudy).min(1) }).strict();
