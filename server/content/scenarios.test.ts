/**
 * Renders every lab's and mock exam's scenario components and checks with representative lab facts, then
 * syntax-checks the resulting shell with `bash -n`. Catches unknown facts, invalid component parameters and
 * check definitions that only fail at provisioning or grading time on a real VM.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { loadContent } from './loader.ts';
import { drawTasks, examFromTasks } from './compose.ts';
import { renderComponent, resolveDeep, resolveFacts, type Facts } from '../lab/shell.ts';
import { checkImpl } from '../grading/checks.ts';
import { Check, type TCheck } from '../../shared/checks.ts';
import type { TLab, TMockExam } from '../../shared/schema.ts';

const content = loadContent();

function fakeFacts(env: TLab | TMockExam): Facts {
  const f: Facts = {
    lab: { domain: 'lab.example.com', gateway: '10.20.0.1', dns: '10.20.0.1', prefix: '24', repo_url: 'http://repo.lab.example.com/rhel10', baseos_url: 'http://repo.lab.example.com/rhel10/BaseOS', appstream_url: 'http://repo.lab.example.com/rhel10/AppStream' },
  };
  env.topology.nodes.forEach((n, i) => {
    const tpl = content.templates.get(n.template)!;
    const scope: Record<string, string> = { name: n.name, hostname: `${n.name}.lab.example.com`, fqdn: `${n.name}.lab.example.com`, ip: `10.20.0.${10 + i}` };
    (n.disks ?? tpl.disks ?? []).forEach((_, d) => { scope[`disk${d + 1}`] = `/dev/sd${String.fromCharCode(98 + d)}`; });
    for (let k = 0; k < (n.nics ?? tpl.nics); k++) scope[`nic${k + 1}`] = `eth${k}`;
    for (let k = 1; k < (n.nics ?? tpl.nics); k++) scope[`spare_ip${k + 1}`] = `10.20.0.${100 + i * 4 + k}`;
    f[n.name] = scope;
  });
  return f;
}

const bashOk = (script: string) => execFileSync('bash', ['-n'], { input: script, stdio: ['pipe', 'pipe', 'pipe'] });

// Generated exams: a sample of draws per generator, rendered like any fixed exam.
const ALL = new Set(['repo', 'internet', 'console']);
const drawn: [string, TMockExam][] = [...content.generators.values()].flatMap((g) => {
  const rules = 'random' in g.compose ? g.compose.random : undefined;
  if (!rules) return [];
  return Array.from({ length: 12 }, (_, i) => {
    const id = `${g.id}-s${i + 1}`;
    return [id, examFromTasks({ ...g, id }, drawTasks([...content.examTasks.values()], rules, i + 1, ALL), content.templates)] as [string, TMockExam];
  });
});
const envs: [string, TLab | TMockExam][] = [...[...content.labs.values()].map((l) => [l.id, l] as [string, TLab]), ...[...content.exams.values()].map((e) => [e.id, e] as [string, TMockExam]), ...drawn];

describe('content loads cleanly', () => {
  it('has no content errors', () => {
    expect(content.issues.filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe.each(envs)('%s', (_id, env) => {
  const facts = fakeFacts(env);
  const nodeNames = env.topology.nodes.map((n) => n.name);

  it('components render to valid bash', () => {
    for (const use of [...env.setup, ...env.faults]) {
      expect(use.node === undefined || nodeNames.includes(use.node), `node ${use.node}`).toBe(true);
      const comp = content.components.get(use.component);
      expect(comp, use.component).toBeDefined();
      const r = renderComponent(comp!, use.with, facts);
      bashOk(r.script);
      if (r.verify) bashOk(r.verify);
    }
  });

  it('task text only uses known facts', () => {
    for (const t of env.tasks) {
      resolveFacts(t.description, facts);
      for (const h of t.hints) resolveFacts(h, facts);
      if (t.help) { for (const h of t.help.hints) resolveFacts(h, facts); resolveFacts(t.help.explanation, facts); }
      for (const s of t.steps) for (const v of [s.command, s.expected, s.verify, s.explain, s.why]) if (v) resolveFacts(v, facts);
    }
    resolveFacts(env.solution, facts);
    if ('instructions' in env) resolveFacts(env.instructions, facts);
    if ('story' in env && env.story) resolveFacts(env.story, facts);
  });

  it('checks resolve and produce valid probes', () => {
    for (const t of env.tasks) {
      for (const raw of t.checks) {
        const c = Check.parse(resolveDeep(raw, facts)) as TCheck;
        expect(c.node === undefined || nodeNames.includes(c.node), `${t.id}: node ${c.node}`).toBe(true);
        const impl = checkImpl(c);
        const from = impl.runOn?.(c as never);
        expect(from === undefined || nodeNames.includes(from), `${t.id}: runs on ${from}`).toBe(true);
        bashOk(impl.probe(c as never));
      }
    }
  });
});
