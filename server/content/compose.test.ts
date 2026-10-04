/**
 * The exam composer: catalog tasks become labs and exams, and random draws are reproducible and never combine two
 * tasks that change the same resource.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadContent } from './loader.ts';
import { conflicts, drawTasks, examFromTasks, labFromTask, missingNeeds, topologyFor, usesOf } from './compose.ts';
import type { z } from 'zod';
import { ExamTask, type TExamTask } from '../../shared/schema.ts';
import { openDb } from '../db.ts';
import { examBase, generateExam, resolveExam } from '../exams.ts';

const content = loadContent();
const ALL = new Set(['repo', 'internet', 'console']);

const task = (over: Partial<z.input<typeof ExamTask>> & { id: string; category: TExamTask['category'] }): TExamTask => ExamTask.parse({
  level: 'foundation', title: over.id, summary: 's', objectives: ['USERS-01'], skills: ['users'], commands: [],
  description: 'Do it.', checks: [{ type: 'user_exists', user: 'x' }], solution: 'useradd x', ...over,
});

describe('compose helpers', () => {
  it('derives disks and the second NIC from facts', () => {
    const t = task({ id: 'XT-LVM-90', category: 'lvm', needs: { disks: 2 }, uses: ['grub'], description: 'Use {{servera.disk2}} and {{servera.nic2}}.' });
    expect([...usesOf(t)].sort()).toEqual(['disk2', 'grub', 'nic2']);
    expect(missingNeeds(t)).toEqual(['refers to the second NIC but needs.nic2 is false']);
  });

  it('builds the union topology', () => {
    const a = task({ id: 'XT-LVM-91', category: 'lvm', needs: { disks: 2 } });
    const b = task({ id: 'XT-NFS-91', category: 'nfs', needs: { serverb: true } });
    const topo = topologyFor([a, b], content.templates);
    expect(topo.nodes.map((n) => n.name)).toEqual(['servera', 'serverb']);
    expect(topo.nodes[0].disks).toHaveLength(2);
    expect(topo.nodes[1].terminal).toBe(false);
  });

  it('turns a task into an exam-task lab graded after a reboot', () => {
    const lab = labFromTask(task({ id: 'XT-USERS-90', category: 'users' }), content.templates);
    expect(lab.mode).toBe('exam-task');
    expect(lab.grading).toMatchObject({ reboot: true, pass_score: 100 });
    expect(lab.tasks).toHaveLength(1);
    expect(lab.tasks[0].hints).toEqual([]);
    expect(lab.tags).toContain('users');
  });

  it('merges tasks into one exam and deduplicates shared setup', () => {
    const setup = [{ component: 'default-target', with: { target: 'multi-user.target' } }];
    const a = task({ id: 'XT-USERS-91', category: 'users', points: 10, setup });
    const b = task({ id: 'XT-USERS-92', category: 'users', points: 15, setup });
    const c = task({ id: 'XT-SHELL-92', category: 'shell', points: 20 });
    const ex = examFromTasks({ id: 'T', title: 'T', version: 1, difficulty: 'beginner', minutes: 60, summary: 's', pass_score: 70 }, [a, b, c], content.templates);
    expect(ex.tasks.map((t) => t.id)).toEqual(['xt-users-91', 'xt-users-92', 'xt-shell-92']);
    expect(ex.setup).toHaveLength(1);
    expect(ex.tasks.reduce((s, t) => s + t.points, 0)).toBe(45);
    expect(ex.solution).toContain('### XT-USERS-92');
    expect(conflicts([a, b, c])).toEqual([]);
    expect(conflicts([a, task({ id: 'XT-LVM-92', category: 'lvm', needs: { disks: 1 }, description: '{{servera.disk1}}' }), task({ id: 'XT-STORAGE-92', category: 'storage', needs: { disks: 1 }, description: '{{servera.disk1}}' })]))
      .toEqual(['XT-LVM-92 and XT-STORAGE-92 both use disk1']);
  });
});

describe('drawTasks', () => {
  const pool = [...content.examTasks.values()];
  const rules = { count: 15, max_per_category: 2 };

  it('is reproducible from its seed', () => {
    const ids = (seed: number) => drawTasks(pool, rules, seed, ALL).map((t) => t.id);
    expect(ids(42)).toEqual(ids(42));
    const distinct = new Set(Array.from({ length: 20 }, (_, i) => ids(i + 1).join()));
    expect(distinct.size).toBeGreaterThan(pool.length > rules.count ? 1 : 0);
  });

  it('never combines conflicting tasks and respects the limits, over many seeds', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const got = drawTasks(pool, rules, seed, ALL);
      expect(conflicts(got), `seed ${seed}`).toEqual([]);
      expect(got.length).toBeLessThanOrEqual(rules.count);
      expect(new Set(got.map((t) => t.id)).size).toBe(got.length);
      const perCat = new Map<string, number>();
      for (const t of got) perCat.set(t.category, (perCat.get(t.category) ?? 0) + 1);
      for (const n of perCat.values()) expect(n).toBeLessThanOrEqual(rules.max_per_category);
    }
  });

  it('covers every category when the pool allows it', () => {
    const cats = new Set(pool.map((t) => t.category));
    const got = drawTasks(pool, { count: Math.max(cats.size, 12), max_per_category: 2 }, 7, ALL);
    expect(new Set(got.map((t) => t.category))).toEqual(cats);
  });

  it('skips tasks that need a capability the server lacks', () => {
    for (let seed = 1; seed <= 50; seed++) for (const t of drawTasks(pool, rules, seed, new Set())) expect(t.requires).toEqual([]);
  });
});

describe('generated exams', () => {
  it('stores a composition and resolves it again', () => {
    const gen = [...content.generators.values()][0];
    expect(gen).toBeDefined();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ifr-gen-'));
    const db = openDb(dir);
    db.prepare(`INSERT INTO users (username, display_name, password_hash, created_at) VALUES ('u', 'u', 'x', 0)`).run();
    const ex = generateExam(content, db, 1, gen.id, ALL);
    expect(ex.id.startsWith(`${gen.id}-`)).toBe(true);
    expect(examBase(ex.id, content)).toBe(gen.id);
    expect(resolveExam(content, db, ex.id)?.tasks.map((t) => t.id)).toEqual(ex.tasks.map((t) => t.id));
    expect(ex.tasks.length).toBe('random' in gen.compose ? gen.compose.random.count : 0);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
