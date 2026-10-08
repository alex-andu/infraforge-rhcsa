/** Shapes of API responses (type-only imports from the server keep both sides in sync). */
import type { GradeReport, CheckResult, TaskResult } from '../../server/grading/grader.ts';
import type { Mastery, ObjectiveReadiness, Readiness, Recommendation, Dimension } from '../../server/learning/mastery.ts';
import type { TCommand, TTerm, TTemplateProfile, TLessonMeta } from '../../shared/schema.ts';

export type { GradeReport, CheckResult, TaskResult, Mastery, ObjectiveReadiness, Readiness, Recommendation, Dimension, TCommand, TTerm, TLessonMeta };

export type { User } from '../../server/auth.ts';
import type { User } from '../../server/auth.ts';
export interface AuthState { setupRequired: boolean; user: User | null }

export type Level = 'foundation' | 'intermediate' | 'advanced';
export type LabMode = 'guided' | 'assisted' | 'independent' | 'troubleshooting' | 'exam-task' | 'command';

export interface LessonRef {
  id: string; title: string; planned: boolean; minutes?: number; level?: Level; summary?: string; objectives: string[]; skills: string[];
  labs?: string[]; beyond?: boolean; words?: number; questions?: number;
}
export type CompletenessKey = 'theory' | 'commands' | 'visuals' | 'verify' | 'failures' | 'guided' | 'independent' | 'troubleshooting' | 'quiz' | 'cheatsheet' | 'ex200';
export interface ModuleCompleteness { id: string; complete: boolean; items: { key: CompletenessKey; ok: boolean; detail: string }[] }
export interface Module { id: string; number: number; title: string; summary: string; lessons: LessonRef[]; track: string[]; completeness?: ModuleCompleteness; cheatsheets?: { id: string; title: string }[] }
export interface LabSummary {
  id: string; title: string; mode: LabMode; level: Level; minutes: number; summary: string; objectives: string[]; skills: string[]; commands: string[];
  nodes: number; reboot: boolean; requires: ('console' | 'repo' | 'internet')[]; tags: string[]; symptom?: string;
}
export type ExamDifficulty = 'beginner' | 'intermediate' | 'realistic' | 'difficult' | 'generated';
export interface ExamSummary { id: string; title: string; difficulty: ExamDifficulty; generated: boolean; minutes: number; summary: string; tasks: number; points: number | null; pass_score: number; nodes: number }
export type ExamTaskCategory = 'users' | 'permissions' | 'files' | 'packages' | 'systemd' | 'networking' | 'selinux' | 'firewall' | 'storage' | 'lvm' | 'nfs' | 'shell' | 'boot';
export interface ExamTaskSummary { id: string; category: ExamTaskCategory; level: Level; title: string; summary: string; points: number; minutes: number; objectives: string[]; skills: string[]; nodes: number; disks: number; nic2: boolean; requires: string[]; runnable: boolean; status: 'new' | 'attempted' | 'passed'; uses: string[] }
export interface CommandSummary { id: string; name: string; group: string; skills: string[]; objectives: string[]; purpose: string; syntax: string; drills: number; beyond: boolean }

export interface Meta {
  objectives: { exam: string; title: string; platform: string; source: string; verified: string; note?: string; domains: { id: string; title: string; objectives: { id: string; text: string }[] }[] };
  skills: { domains: { id: string; title: string; skills: { id: string; title: string; summary: string; objectives: string[] }[] }[] };
  curriculum: { course: { id: string; title: string; exam: string; summary: string }; modules: Module[] };
  labs: LabSummary[];
  exams: ExamSummary[];
  commands: CommandSummary[];
  terms: TTerm[];
  templates: TTemplateProfile[];
}

export interface QuestionView {
  id: string; type: 'single' | 'multi' | 'command' | 'order'; kind: string; level: Level; context?: string; stem: string; objectives: string[]; skills: string[];
  options?: { id: string; text: string }[]; select?: number; placeholder?: string; items?: string[];
}
export interface QuizResult { correct: boolean; answer: unknown; explanation: string; why?: Record<string, string> }
export interface LessonResponse {
  meta: TLessonMeta; body: string; quiz: QuestionView[];
  progress: { status: 'started' | 'completed'; position: string | null } | null;
  answered: { item_id: string; correct: number; at: number }[];
}

export interface TopologyNode { name: string; template: string; role: string; templateTitle: string; disks: { size_gib: number }[]; nics: number; terminal: boolean; ssh: boolean; cpu?: number; memory_mib?: number }
export interface TaskView {
  id: string; title: string; points?: number; description: string;
  steps: { title: string; explain?: string; command?: string; expected?: string; why?: string; verify?: string }[];
  help?: { hints: string[]; explanation: string };
  hintCount: number; checkCount: number; checkGroups: string[]; objectives?: string[]; skills?: string[];
}
export interface LabView {
  id: string; title: string; version: number; mode: LabMode; level: Level; minutes: number; summary: string; story?: string;
  objectives: string[]; skills: string[]; commands: string[]; prerequisites: string[]; learning: string[]; requires: string[]; tags: string[];
  topology: { network: string; nodes: TopologyNode[] }; tasks: TaskView[]; grading: { reboot: boolean; pass_score: number };
  symptom?: string; hasDiagnosis: boolean; faultCount: number;
}
export interface ExamView {
  id: string; title: string; minutes: number; summary: string; instructions: string; pass_score: number; requires: string[];
  topology: { network: string; nodes: TopologyNode[] }; tasks: TaskView[];
}
export interface AttemptRow {
  id: number; instance_id?: string; kind?: 'lab' | 'exam'; ref_id?: string; mode?: string; started_at: number; finished_at: number; duration_s: number;
  hints_used: number; resets: number; score: number; passed: number; reboot_tested: number; persistence_ok: number | null;
}
export interface LabResponse { lab: LabView; blockers: string[]; attempts: AttemptRow[]; solutionAvailable: boolean }

export type LabState = 'pending' | 'provisioning' | 'preparing' | 'ready' | 'running' | 'grading' | 'passed' | 'failed' | 'resetting' | 'destroying' | 'destroyed' | 'error';
export interface InstanceNode { name: string; role?: string; terminal: boolean; ssh: boolean; template: string; vmid: number | null; ip: string | null; hostname?: string; disks: { key: string; path: string }[]; nics: { key: string; dev: string }[]; spareIps: string[] }
export interface LabEvent { at: number; level: 'info' | 'warn' | 'error'; message: string; data: string | null }
export interface InstanceResponse {
  instance: { id: string; kind: 'lab' | 'exam'; refId: string; state: LabState; stage: string | null; error: string | null; createdAt: number; readyAt: number | null; expiresAt: number | null; resetCount: number; hintsUsed: number; busy: boolean; deadline: number | null };
  definition: LabView | ExamView;
  nodes: InstanceNode[];
  hints: Record<string, string[]>;
  diagnosis: { causes: string[] | null; inspect: { run: string; look_for: string }[] | null } | null;
  report: GradeReport | null;
  marks: Record<string, string>;
  events: LabEvent[];
  console: boolean;
}
export interface ActiveInstance { id: string; kind: 'lab' | 'exam'; ref_id: string; state: LabState; stage: string | null; created_at: number; expires_at: number | null }

export interface EngineStatus { configured: boolean; problems: string[]; consoleEnabled: boolean; repoConfigured: boolean; internetEnabled: boolean; maxInstances: number; templates: string[]; reachable: boolean; version: string | null; error: string | null }

export interface Progress {
  readiness: Readiness;
  skills: Record<string, Mastery>;
  objectives: Record<string, ObjectiveReadiness>;
  recommendations: Recommendation[];
  lessons: { lesson_id: string; status: 'started' | 'completed'; position: string | null; updated_at: number }[];
  lastActivity: { kind: string; ref: string; title: string; url: string; at: number }[];
  recentLabs: (AttemptRow & { ref_id: string; skills: { id: string; mastery: number }[] })[];
  exams: { id: number; ref_id: string; finished_at: number; duration_s: number; score: number; passed: number; persistence_ok: number | null }[];
  redo: { refId: string; score: number; reason: string }[];
  labsPassed: number;
  quiz: { answered: number; correct: number };
}

export type SearchResults = Record<string, { title: string; context: string; url: string; snippet: string }[]>;
export type { TDiagnosis as TDiagnosisView } from '../../shared/schema.ts';

// ---------------- reference layer
export type Area = 'tools' | 'users' | 'permissions' | 'processes' | 'systemd' | 'boot' | 'logs' | 'packages' | 'networking' | 'ssh' | 'firewall' | 'selinux' | 'storage' | 'lvm' | 'nfs' | 'shell';
export interface CheatSheetMeta { id: string; title: string; summary: string; order: number; modules: string[]; objectives: string[]; commands: string[] }
export interface ReferenceMeta { id: string; title: string; summary: string; order: number; group: 'system' | 'commands' | 'platform' }
export interface MdPage<M> { meta: M; body: string }
export interface ErrorEntry {
  id: string; title: string; areas: Area[]; messages: string[]; summary: string;
  causes: { title: string; evidence: { run: string; look_for: string }[]; fix: string; verify?: string; lesson?: string; lab?: string }[];
  never?: string; objectives: string[]; related: string[]; cases: string[];
}
export interface CaseSummary { id: string; title: string; summary: string; areas: Area[]; takeaway: string; objectives: string[] }
export interface CaseStudy extends CaseSummary { skills: string[]; story: string; did: string; observed: string; why: string; fix: string; verify: string; lessons: string[]; labs: string[]; errors: string[] }
