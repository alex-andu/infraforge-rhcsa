/**
 * State-based grader. Runs every check of every task against the live machines, optionally reboots them and
 * re-runs the persistent checks, then scores. The learner's commands are never inspected; only the result is.
 */
import type { TCheck } from '../../shared/checks.ts';
import type { TTask } from '../../shared/schema.ts';
import { checkImpl, CHECK_GROUP, CHECK_LABEL, type Outcome } from './checks.ts';
import { resolveDeep, ScenarioError, type Facts } from '../lab/shell.ts';
import type { Executor } from '../lab/executor.ts';

export interface CheckResult {
  task: string;
  id: string;
  /** Check type (drives the "Why did this fail?" explanations). */
  type: string;
  label: string;
  group: string;
  node: string;
  pass: boolean;
  observed: string;
  expected: string;
  error?: boolean;
  persistent: boolean;
  weight: number;
  /** Passed before the reboot but not after it (or the system never came back). */
  lostOnReboot?: boolean;
}
export interface TaskResult { id: string; title: string; points: number; score: number; checks: CheckResult[] }
export interface PhaseResult { tasks: TaskResult[]; at: number }
export interface GradeReport {
  version: 1;
  score: number;
  passed: boolean;
  passScore: number;
  live: PhaseResult;
  reboot: { requested: boolean; performed: boolean; ok: boolean; error?: string; phase?: PhaseResult };
  final: TaskResult[];
  persistence: { tested: boolean; ok: boolean | null; failures: { task: string; label: string; observed: string }[] };
  durationMs: number;
}

export interface GradeEnv {
  tasks: TTask[];
  facts: Facts;
  defaultNode: string;
  executors: Map<string, Executor>;
  passScore: number;
}

export interface GradeHooks {
  progress(stage: string): void;
  /** Reboots every node and resolves when all are back; throws a readable error when a node does not return. */
  reboot?(): Promise<void>;
}

const GROUP_STAGE: Record<string, string> = {
  'Users & Groups': 'Se verifică utilizatorii și grupurile…', 'Privileged Access': 'Se verifică accesul privilegiat…', Files: 'Se verifică fișierele…',
  Permissions: 'Se verifică permisiunile…', Services: 'Se verifică serviciile…', Software: 'Se verifică software-ul…', Network: 'Se verifică rețeaua…',
  Firewall: 'Se verifică firewall-ul…', SELinux: 'Se verifică SELinux…', Partitions: 'Se verifică stocarea…', 'File Systems': 'Se verifică stocarea…',
  Mounts: 'Se verifică stocarea…', Swap: 'Se verifică stocarea…', LVM: 'Se verifică LVM…', Persistence: 'Se verifică configurația persistentă…',
  autofs: 'Se verifică montările automate…', SSH: 'Se verifică SSH…', Scripts: 'Se rulează scripturile tale…', Scheduling: 'Se verifică sarcinile programate…',
};

async function runCheck(task: TTask, c: TCheck, index: number, env: GradeEnv): Promise<CheckResult> {
  const impl = checkImpl(c);
  const id = c.id ?? `${c.type.replace(/_/g, '-')}-${index + 1}`;
  const persistent = c.persistent ?? true;
  const weight = c.weight ?? 1;
  let resolved: TCheck;
  try { resolved = resolveDeep(c, env.facts); } catch (e) {
    return { task: task.id, id, type: c.type, label: CHECK_LABEL(c), group: CHECK_GROUP(c), node: c.node ?? env.defaultNode, pass: false, observed: `grader error: ${(e as Error).message}`, expected: '', error: true, persistent, weight };
  }
  const node = impl.runOn?.(resolved as never) ?? resolved.node ?? env.defaultNode;
  const base = { task: task.id, id, type: c.type, label: CHECK_LABEL(resolved), group: CHECK_GROUP(resolved), node, persistent, weight };
  const ex = env.executors.get(node);
  if (!ex) return { ...base, pass: false, observed: `no connection to node ${node}`, expected: '', error: true };
  try {
    const r = await ex.run(impl.probe(resolved as never), { timeoutMs: 90000 });
    const o: Outcome = impl.evaluate(resolved as never, r);
    return { ...base, ...o };
  } catch (e) {
    const msg = e instanceof ScenarioError ? e.message : (e as Error).message;
    return { ...base, pass: false, observed: `could not inspect: ${msg}`, expected: '', error: true };
  }
}

async function runPhase(env: GradeEnv, hooks: GradeHooks, filter: (c: TCheck) => boolean): Promise<PhaseResult> {
  const tasks: TaskResult[] = [];
  let lastStage = '';
  for (const t of env.tasks) {
    const checks: CheckResult[] = [];
    for (let i = 0; i < t.checks.length; i++) {
      const c = t.checks[i];
      if (!filter(c)) continue;
      const stage = GROUP_STAGE[CHECK_GROUP(c)] ?? 'Se inspectează sistemul…';
      if (stage !== lastStage) { hooks.progress(stage); lastStage = stage; }
      checks.push(await runCheck(t, c, i, env));
    }
    tasks.push({ id: t.id, title: t.title, points: t.points ?? 1, score: taskScore(checks), checks });
  }
  return { tasks, at: Date.now() };
}

function taskScore(checks: CheckResult[]): number {
  const total = checks.reduce((s, c) => s + c.weight, 0);
  return total ? checks.reduce((s, c) => s + (c.pass ? c.weight : 0), 0) / total : 0;
}

export function overallScore(tasks: TaskResult[]): number {
  const total = tasks.reduce((s, t) => s + t.points, 0);
  return total ? Math.round((tasks.reduce((s, t) => s + t.points * t.score, 0) / total) * 1000) / 10 : 0;
}

export async function grade(env: GradeEnv, hooks: GradeHooks, opts: { reboot: boolean }): Promise<GradeReport> {
  const started = Date.now();
  hooks.progress('Se inspectează sistemul…');
  const live = await runPhase(env, hooks, () => true);
  const report: GradeReport = {
    version: 1, score: 0, passed: false, passScore: env.passScore, live,
    reboot: { requested: opts.reboot, performed: false, ok: false },
    final: live.tasks,
    persistence: { tested: false, ok: null, failures: [] },
    durationMs: 0,
  };

  if (opts.reboot && hooks.reboot) {
    hooks.progress('Se repornește…');
    try {
      await hooks.reboot();
      report.reboot.performed = true;
      report.reboot.ok = true;
      hooks.progress('Se rulează validarea finală…');
      report.reboot.phase = await runPhase(env, hooks, (c) => c.persistent ?? true);
    } catch (e) {
      report.reboot.performed = true;
      report.reboot.ok = false;
      report.reboot.error = (e as Error).message;
    }
    report.persistence.tested = true;
    // Final result: a persistent check passes only if it passed live and after the reboot.
    report.final = live.tasks.map((t) => {
      const after = report.reboot.phase?.tasks.find((x) => x.id === t.id);
      const checks = t.checks.map((c) => {
        if (!c.persistent) return c;
        const post = after?.checks.find((x) => x.id === c.id);
        if (!report.reboot.ok) {
          report.persistence.failures.push({ task: t.id, label: c.label, observed: 'system did not come back after reboot' });
          return { ...c, pass: false, lostOnReboot: c.pass, observed: `${c.observed} → not verified: system did not come back after reboot` };
        }
        if (!post) return c;
        if (c.pass && !post.pass) report.persistence.failures.push({ task: t.id, label: c.label, observed: post.observed });
        return post.pass && c.pass ? c : { ...c, pass: false, lostOnReboot: c.pass, observed: c.pass ? `before reboot ✓, after reboot: ${post.observed}` : c.observed };
      });
      return { ...t, checks, score: taskScore(checks) };
    });
    report.persistence.ok = report.reboot.ok && report.persistence.failures.length === 0;
  }

  report.score = overallScore(report.final);
  report.passed = report.score >= env.passScore;
  report.durationMs = Date.now() - started;
  hooks.progress('Complete.');
  return report;
}
