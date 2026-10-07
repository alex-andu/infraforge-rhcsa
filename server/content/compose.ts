/**
 * Builds labs and mock exams from the exam-style task catalog (content/exam-tasks).
 *
 * - labFromTask: every catalog task can be practised alone as an `exam-task` lab with the same id.
 * - examFromTasks: a list of tasks becomes a complete mock exam (topology, scenario, tasks, instructions, solution).
 * - drawTasks: a seeded random draw for generated exams, one task per category first, never two tasks that change
 *   the same shared resource (a disk, the second NIC, httpd...).
 */
import * as S from '../../shared/schema.ts';

export const CATEGORY_TITLES: Record<S.TExamTaskCategory, string> = {
  users: 'Users and groups', permissions: 'Permissions', files: 'Files and tools', packages: 'Software',
  systemd: 'Services and running systems', networking: 'Networking', selinux: 'SELinux', firewall: 'firewalld',
  storage: 'Partitions and file systems', lvm: 'LVM', nfs: 'NFS and autofs', shell: 'Shell scripting',
  boot: 'Boot and recovery',
};
export const CATEGORY_ORDER = S.ExamTaskCategory.options;

const FALLBACK_DISKS = [{ size_gib: 5 }, { size_gib: 5 }, { size_gib: 10 }];

/** Resources a task changes: its declared `uses` plus every extra disk and the second NIC it refers to. */
export function usesOf(t: S.TExamTask): Set<string> {
  const out = new Set(t.uses);
  const text = JSON.stringify([t.description, t.checks, t.setup, t.faults, t.solution]);
  for (const m of text.matchAll(/servera\.disk(\d)/g)) out.add(`disk${m[1]}`);
  if (/servera\.(nic2|spare_ip2)/.test(text)) out.add('nic2');
  return out;
}

/** Facts a task refers to that its `needs` do not provide (an authoring error). */
export function missingNeeds(t: S.TExamTask): string[] {
  const out: string[] = [];
  const text = JSON.stringify([t.description, t.checks, t.setup, t.faults]);
  for (const m of text.matchAll(/servera\.disk(\d)/g)) if (Number(m[1]) > t.needs.disks) out.push(`refers to servera.disk${m[1]} but needs.disks is ${t.needs.disks}`);
  if (/servera\.(nic2|spare_ip2)/.test(text) && !t.needs.nic2) out.push('refers to the second NIC but needs.nic2 is false');
  if (/serverb/.test(text) && !t.needs.serverb) out.push('refers to serverb but needs.serverb is false');
  return [...new Set(out)];
}

/** Pairs of tasks that change the same resource. */
export function conflicts(tasks: S.TExamTask[]): string[] {
  const owner = new Map<string, string>();
  const out: string[] = [];
  for (const t of tasks) for (const u of usesOf(t)) {
    const o = owner.get(u);
    if (o) out.push(`${o} and ${t.id} both use ${u}`); else owner.set(u, t.id);
  }
  return out;
}

export function topologyFor(tasks: S.TExamTask[], templates: Map<string, S.TTemplateProfile>): S.TLab['topology'] {
  const disks = Math.max(0, ...tasks.map((t) => t.needs.disks));
  const nic2 = tasks.some((t) => t.needs.nic2);
  const serverb = tasks.some((t) => t.needs.serverb);
  const sizes = templates.get('rhel10-rhcsa-storage')?.disks ?? FALLBACK_DISKS;
  return S.Topology.parse({
    nodes: [
      { name: 'servera', template: 'rhel10-rhcsa-base', role: 'Exam machine', ...(disks ? { disks: sizes.slice(0, disks) } : {}), ...(nic2 ? { nics: 2 } : {}) },
      ...(serverb ? [{ name: 'serverb', template: 'rhel10-rhcsa-base', role: 'Helper machine: servers and client for your tasks', terminal: false }] : []),
    ],
  });
}

function unique<T>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => { const k = JSON.stringify(x); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** The rules every exam (and every practised exam task) states before the tasks. */
export function standardInstructions(topology: S.TLab['topology']): string {
  const a = topology.nodes[0];
  const b = topology.nodes.find((n) => n.name === 'serverb');
  const lines = [
    `You work on **servera** ({{servera.fqdn}}).${b ? ' **serverb** ({{serverb.fqdn}}) provides the services your tasks use (NFS exports, a time source, a client for reachability tests); you have no terminal on it.' : ''}`,
    '',
    '- Every result must survive a reboot. Grading reboots the machines and checks the state again.',
    '- SELinux must stay **enforcing** and firewalld must stay running.',
    '- Do not change the configuration of the first network interface; the platform needs it to grade you.',
  ];
  if ((a.nics ?? 1) > 1) lines.push('- The second network interface, **{{servera.nic2}}**, is yours to configure.');
  if (a.disks?.length) lines.push(`- Spare disks on servera: ${a.disks.map((_, i) => `**{{servera.disk${i + 1}}}**`).join(', ')}. Do not touch the system disk.`);
  lines.push('- Unless a task says otherwise, the password for every new user is `Exam-Pass-2026`.');
  lines.push('- There are no hints. Use the man pages and the documentation installed on the system.');
  return lines.join('\n');
}

export function labFromTask(t: S.TExamTask, templates: Map<string, S.TTemplateProfile>): S.TLab {
  const topology = topologyFor([t], templates);
  return S.Lab.parse({
    id: t.id, title: t.title, version: 1, mode: 'exam-task', level: t.level, minutes: t.minutes, summary: t.summary,
    story: `${standardInstructions(topology)}\n- Verify your work and reboot once yourself before you ask for grading.`,
    objectives: t.objectives, skills: t.skills, commands: t.commands,
    learning: ['Solve an exam-style task from the requirement alone', 'Make the result persistent and verify it before grading'],
    topology, requires: t.requires, setup: t.setup, faults: t.faults,
    tasks: [{ id: t.id.toLowerCase(), title: t.title, description: t.description, skills: t.skills, checks: t.checks }],
    grading: { reboot: true, pass_score: 100 }, solution: t.solution,
    tags: unique(['exam-task', t.category, ...t.tags]),
  });
}

export interface ExamHeader { id: string; title: string; version: number; difficulty: S.TMockExam['difficulty']; minutes: number; summary: string; instructions?: string; pass_score: number }

export function examFromTasks(h: ExamHeader, tasks: S.TExamTask[], templates: Map<string, S.TTemplateProfile>): S.TMockExam {
  const topology = topologyFor(tasks, templates);
  const instructions = [standardInstructions(topology), '- Tasks are independent unless they say otherwise. Reboot at least once before you finish, and check that everything comes back.', h.instructions ? `\n${h.instructions.trim()}` : ''].join('\n').trim();
  return S.MockExam.parse({
    id: h.id, title: h.title, version: h.version, difficulty: h.difficulty, minutes: h.minutes, summary: h.summary, instructions, topology,
    requires: unique(tasks.flatMap((t) => t.requires)),
    setup: unique(tasks.flatMap((t) => t.setup)),
    faults: unique(tasks.flatMap((t) => t.faults)),
    tasks: tasks.map((t) => ({ id: t.id.toLowerCase(), title: t.title, description: t.description, points: t.points, objectives: t.objectives, skills: t.skills, checks: t.checks })),
    pass_score: h.pass_score,
    solution: tasks.map((t) => `### ${t.title}\n\n${t.solution.trim()}`).join('\n\n'),
  });
}

/** Deterministic PRNG (mulberry32) so a draw can be reproduced from its seed in tests. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(list: T[], next: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export interface DrawRules { count: number; max_per_category: number; levels?: S.TExamTask['level'][] }

/**
 * Draws up to `rules.count` tasks: first one from each category (in random order), then any others, skipping tasks
 * that need a capability this server lacks or that change a resource an earlier pick already uses.
 */
export function drawTasks(pool: S.TExamTask[], rules: DrawRules, seed: number, available: ReadonlySet<string>): S.TExamTask[] {
  const next = rng(seed);
  const eligible = shuffle(pool.filter((t) => (!rules.levels || rules.levels.includes(t.level)) && t.requires.every((r) => available.has(r))), next);
  const chosen: S.TExamTask[] = [];
  const used = new Set<string>();
  const perCat = new Map<string, number>();
  const take = (t: S.TExamTask) => {
    if (chosen.length >= rules.count || chosen.includes(t) || (perCat.get(t.category) ?? 0) >= rules.max_per_category) return false;
    const u = usesOf(t);
    if ([...u].some((x) => used.has(x))) return false;
    chosen.push(t); for (const x of u) used.add(x); perCat.set(t.category, (perCat.get(t.category) ?? 0) + 1);
    return true;
  };
  for (const cat of shuffle([...CATEGORY_ORDER], next)) for (const t of eligible) if (t.category === cat && take(t)) break;
  for (const t of eligible) take(t);
  return chosen.sort((x, y) => CATEGORY_ORDER.indexOf(x.category) - CATEGORY_ORDER.indexOf(y.category));
}
