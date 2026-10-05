/** Universal search over lessons, commands, labs, troubleshooting scenarios, objectives, glossary, the error library, case studies, cheat sheets and reference pages. */
import MiniSearch from 'minisearch';
import type { Content } from './content/loader.ts';

export interface SearchDoc { id: string; group: 'lessons' | 'commands' | 'labs' | 'troubleshooting' | 'objectives' | 'glossary' | 'exams' | 'errors' | 'cases' | 'cheatsheets' | 'reference'; title: string; context: string; text: string; url: string }

const strip = (md: string) => md
  .replace(/```[a-z]*\n?/g, ' ')
  .replace(/^::\w+\[[^\]]*\]$/gm, ' ')
  .replace(/\[\[(?:cmd:)?([a-z0-9-]+)\|([^\]]+)\]\]/g, '$2')
  .replace(/\[\[(?:cmd:)?([a-z0-9-]+)\]\]/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/^>\s*\[!\w+\]/gm, ' ')
  .replace(/[#*_>`|]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
export const slugify = (s: string) => s.toLowerCase().replace(/[`*_?]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function buildDocs(c: Content): SearchDoc[] {
  const docs: SearchDoc[] = [];
  for (const l of c.lessons.values()) {
    docs.push({ id: `lesson:${l.meta.id}`, group: 'lessons', title: l.meta.title, context: l.meta.summary, text: `${l.meta.commands.join(' ')} ${l.meta.objectives.join(' ')}`, url: `/learn/${l.meta.id}` });
    for (const part of l.body.split(/^(?=## )/m)) {
      const h = part.match(/^## (.+)$/m);
      if (!h) continue;
      const text = strip(part.replace(/^## .+$/m, ''));
      if (text.length < 30) continue;
      docs.push({ id: `lesson:${l.meta.id}#${slugify(h[1])}`, group: 'lessons', title: `${l.meta.title} › ${h[1]}`, context: l.meta.summary, text: text.slice(0, 6000), url: `/learn/${l.meta.id}#${slugify(h[1])}` });
    }
  }
  for (const x of c.commands.values()) docs.push({ id: `cmd:${x.id}`, group: 'commands', title: `${x.name}`, context: x.syntax, text: strip(`${x.purpose} ${x.options.map((o) => `${o.flag} ${o.meaning}`).join(' ')} ${x.examples.map((e) => `${e.run} ${e.explain}`).join(' ')} ${x.mistakes.join(' ')}`), url: `/commands/${x.id}` });
  for (const lab of c.labs.values()) {
    const g = lab.mode === 'troubleshooting' ? 'troubleshooting' : 'labs';
    docs.push({ id: `lab:${lab.id}`, group: g, title: `${lab.id} — ${lab.title}`, context: lab.summary, text: strip(`${lab.story ?? ''} ${lab.diagnosis?.symptom ?? ''} ${lab.tasks.map((t) => `${t.title} ${t.description}`).join(' ')} ${lab.commands.join(' ')} ${lab.tags.join(' ')}`), url: lab.mode === 'troubleshooting' ? `/troubleshooting/${lab.id}` : `/labs/${lab.id}` });
  }
  for (const o of c.objectiveIndex.values()) docs.push({ id: `obj:${o.id}`, group: 'objectives', title: `${o.id} — ${o.text}`, context: o.domainTitle, text: o.text, url: `/objectives#${o.id}` });
  for (const t of c.terms.values()) docs.push({ id: `term:${t.id}`, group: 'glossary', title: t.term, context: t.expansion ?? '', text: strip(t.definition), url: `/glossary/${t.id}` });
  for (const e of [...c.exams.values(), ...c.generators.values()]) docs.push({ id: `exam:${e.id}`, group: 'exams', title: e.title, context: e.summary, text: '', url: '/exam' });
  // Error library first-class: the literal messages are what people paste into the search box.
  for (const e of c.errors.values()) docs.push({ id: `error:${e.id}`, group: 'errors', title: e.title, context: e.messages.join(' · ') || strip(e.summary).slice(0, 160), text: strip(`${e.messages.join(' ')} ${e.summary} ${e.causes.map((x) => `${x.title} ${x.evidence.map((v) => `${v.run} ${v.look_for}`).join(' ')} ${x.fix}`).join(' ')} ${e.areas.join(' ')}`), url: `/errors/${e.id}` });
  for (const x of c.cases.values()) docs.push({ id: `case:${x.id}`, group: 'cases', title: x.title, context: x.summary, text: strip(`${x.story} ${x.observed} ${x.why} ${x.fix} ${x.takeaway}`), url: `/why/${x.id}` });
  for (const p of c.cheatsheets.values()) docs.push({ id: `sheet:${p.meta.id}`, group: 'cheatsheets', title: p.meta.title, context: p.meta.summary, text: strip(p.body).slice(0, 8000), url: `/cheatsheets/${p.meta.id}` });
  for (const p of c.reference.values()) docs.push({ id: `ref:${p.meta.id}`, group: 'reference', title: p.meta.title, context: p.meta.summary, text: strip(p.body).slice(0, 8000), url: `/reference/${p.meta.id}` });
  return docs;
}

export function buildIndex(c: Content) {
  const ms = new MiniSearch<SearchDoc>({
    fields: ['title', 'context', 'text'],
    storeFields: ['group', 'title', 'context', 'url', 'text'],
    searchOptions: { boost: { title: 4, context: 1.5 }, prefix: true, fuzzy: 0.15, combineWith: 'AND' },
    tokenize: (s) => {
      const base = s.toLowerCase().split(/[\s,;:()[\]{}"'`\\|<>!?=+*]+/).filter(Boolean);
      return [...new Set([...base, ...base.flatMap((t) => t.split(/[-/.]/).filter((x) => x.length > 1))])];
    },
  });
  ms.addAll(buildDocs(c));
  return ms;
}

export function search(ms: MiniSearch<SearchDoc>, q: string, perGroup = 8) {
  const res = q.trim() ? ms.search(q.trim()) : [];
  const groups: Record<string, { title: string; context: string; url: string; snippet: string }[]> = {};
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  for (const r of res) {
    const g = (groups[r.group as string] ??= []);
    if (g.length >= perGroup) continue;
    const text = String(r.text ?? '');
    const lower = text.toLowerCase();
    const pos = Math.max(0, ...terms.map((t) => lower.indexOf(t)).filter((p) => p >= 0).slice(0, 1));
    const start = Math.max(0, pos - 60);
    g.push({ title: r.title as string, context: r.context as string, url: r.url as string, snippet: (start ? '…' : '') + text.slice(start, start + 200) + (text.length > start + 200 ? '…' : '') });
  }
  return groups;
}
