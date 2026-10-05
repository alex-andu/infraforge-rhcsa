/**
 * Reference layer (cheat sheets, reference pages, error library, case studies) and the COMPLETE rule:
 * every YAML diagram block parses the way the web renderer expects, and every Learn chapter is COMPLETE.
 */
import { describe, it, expect } from 'vitest';
import { load as loadYaml } from 'js-yaml';
import { loadContent } from './loader.ts';
import { completeness } from './completeness.ts';

const content = loadContent();

/** Mirrors web/src/components/Markdown.tsx: what each YAML block must contain to render. */
function blockProblems(md: string): string[] {
  const out: string[] = [];
  for (const m of md.matchAll(/^```(flow|layers|annotated|diagnose)\s*\n([\s\S]*?)^```\s*$/gm)) {
    let d: unknown;
    try { d = loadYaml(m[2]); } catch (e) { out.push(`${m[1]}: invalid YAML (${(e as Error).message.split('\n')[0]})`); continue; }
    const o = (d ?? {}) as Record<string, unknown>;
    if (m[1] === 'flow' && !Array.isArray(d) && !Array.isArray(o.steps)) out.push('flow: needs steps');
    if (m[1] === 'layers' && !Array.isArray(o.layers)) out.push('layers: needs layers');
    if (m[1] === 'annotated' && typeof o.output !== 'string') out.push('annotated: needs output');
    if (m[1] === 'diagnose' && (!o.symptom || !Array.isArray(o.steps))) out.push('diagnose: needs symptom and steps');
  }
  if ((md.match(/^```/gm) ?? []).length % 2) out.push('unbalanced ``` fences');
  return out;
}

const pages: [string, string][] = [
  ...[...content.cheatsheets.values()].map((p) => [`cheatsheet ${p.meta.id}`, p.body] as [string, string]),
  ...[...content.reference.values()].map((p) => [`reference ${p.meta.id}`, p.body] as [string, string]),
  ...[...content.cases.values()].map((c) => [`case ${c.id}`, [c.story, c.did, c.observed, c.why, c.fix, c.verify].join('\n\n')] as [string, string]),
  ...[...content.errors.values()].map((e) => [`error ${e.id}`, [e.summary, e.never ?? '', ...e.causes.map((c) => c.fix)].join('\n\n')] as [string, string]),
];

describe('reference layer markdown', () => {
  it.each(pages.length ? pages : [['(none)', '']])('%s renders', (_name, body) => {
    expect(blockProblems(body)).toEqual([]);
  });
});

describe('COMPLETE rule', () => {
  it.each(completeness(content).map((m) => [m.id, m] as const))('chapter %s is COMPLETE', (_id, m) => {
    expect(m.items.filter((i) => !i.ok).map((i) => `${i.key}: ${i.detail}`)).toEqual([]);
  });
});
