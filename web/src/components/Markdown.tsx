/**
 * Course markdown renderer. Standard markdown plus InfraForge extensions:
 *   > [!NOTE] / [!TIP] / [!WARNING] / [!EXAM] / [!BEYOND] / [!MISTAKE]   callouts
 *   ```console   commands ("$ " user, "# " root prompt) mixed with output; copy copies the commands only
 *   ```flow  ```layers  ```annotated  ```diagnose   YAML-described diagrams (see docs/LAB_AUTHORING.md)
 *   [[term]] [[term|label]]            glossary term with hover definition
 *   [[cmd:name]] [[cmd:name|label]]    link to the command reference with hover syntax
 *   ::lab[ID]                          lab card
 * Content is authored in the repository and trusted; every value from YAML blocks is escaped.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { Marked, type Tokens } from 'marked';
import { load as loadYaml } from 'js-yaml';
import { useMeta, labUrl, type MetaIndex } from '../meta.tsx';
import { MODE_LABEL } from './ui.tsx';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const slugify = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[`*_?]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const CALLOUTS: Record<string, string> = { NOTE: 'Note', TIP: 'Tip', WARNING: 'Warning', EXAM: 'Exam focus', BEYOND: 'Beyond RHCSA', MISTAKE: 'Common mistake' };
const SHELL = new Set(['bash', 'sh', 'shell', 'console', 'terminal', 'zsh']);
const labIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2h6M10 2v6.5L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8.5V2M7 15h10"/></svg>';

function buildMarked(m: MetaIndex) {
  const md = new Marked({ gfm: true, breaks: false });
  const inline = (s: unknown) => md.parseInline(String(s ?? '')) as string;
  const yaml = (text: string): unknown => { try { return loadYaml(text); } catch (e) { return { __error: (e as Error).message }; } };
  const bad = (what: string, e: unknown) => `<div class="alert bad">Invalid ${esc(what)} block: ${esc((e as { __error?: string })?.__error ?? 'unexpected format')}</div>`;

  function shellBlock(text: string, lang: string) {
    const lines = text.replace(/\n$/, '').split('\n');
    const isConsole = lang === 'console' || lang === 'terminal';
    const copy: string[] = [];
    const html = lines.map((line) => {
      if (isConsole) {
        const pm = line.match(/^([$#]) (.*)$/);
        if (pm) { copy.push(pm[2]); return `<span class="prompt${pm[1] === '#' ? ' root' : ''}">${pm[1]} </span>${esc(pm[2])}`; }
        return `<span class="out">${esc(line)}</span>`;
      }
      copy.push(line);
      if (/^\s*#/.test(line)) return `<span class="cmt">${esc(line)}</span>`;
      const ci = line.indexOf(' # ');
      return ci > 0 ? `${esc(line.slice(0, ci))}<span class="cmt">${esc(line.slice(ci))}</span>` : esc(line);
    }).join('\n');
    return `<div class="code term"><div class="code-head"><span>${isConsole ? 'terminal' : esc(lang)}</span><span class="grow"></span><button class="copy-btn" data-copy="${esc(copy.join('\n'))}">copiază</button></div><pre><code>${html}</code></pre></div>`;
  }

  function flow(text: string) {
    const d = yaml(text) as { title?: string; steps?: unknown[] } | unknown[];
    const steps = Array.isArray(d) ? d : (d as { steps?: unknown[] })?.steps;
    if (!Array.isArray(steps)) return bad('flow', d);
    const title = Array.isArray(d) ? undefined : (d as { title?: string }).title;
    const items = steps.map((s) => {
      const o = typeof s === 'string' ? { title: s } : (s as { title?: string; text?: string });
      return `<div class="flow-step"><b>${inline(o.title)}</b>${o.text ? `<span>${inline(o.text)}</span>` : ''}</div>`;
    });
    return `<div class="diagram">${title ? `<div class="diagram-title">${esc(title)}</div>` : ''}<div class="flow">${items.join('<div class="flow-arrow">→</div>')}</div></div>`;
  }

  function layers(text: string) {
    const d = yaml(text) as { title?: string; layers?: { title: string; text?: string }[] };
    if (!d || !Array.isArray(d.layers)) return bad('layers', d);
    return `<div class="diagram">${d.title ? `<div class="diagram-title">${esc(d.title)}</div>` : ''}<div class="layers">${d.layers.map((l) => `<div class="layer"><b>${inline(l.title)}</b><span>${inline(l.text ?? '')}</span></div>`).join('')}</div></div>`;
  }

  function annotated(text: string) {
    const d = yaml(text) as { command?: string; output?: string; notes?: { line?: number; match?: string; text: string }[] };
    if (!d || typeof d.output !== 'string') return bad('annotated', d);
    const lines = d.output.replace(/\n$/, '').split('\n');
    const marks = new Map<number, number>();
    (d.notes ?? []).forEach((n, i) => {
      let idx = typeof n.line === 'number' ? n.line - 1 : -1;
      if (idx < 0 && n.match) idx = lines.findIndex((l) => l.includes(n.match!));
      if (idx >= 0 && idx < lines.length && !marks.has(idx)) marks.set(idx, i + 1);
    });
    const out = lines.map((l, i) => `<div class="ann-line${marks.has(i) ? ' marked' : ''}">${marks.has(i) ? `<span class="ann-n">${marks.get(i)}</span>` : ''}${esc(l)}</div>`).join('');
    const notes = (d.notes ?? []).map((n, i) => `<div class="ann-note"><span class="ann-n">${i + 1}</span><div>${inline(n.text)}</div></div>`).join('');
    return `<div class="annotated mono">${d.command ? `<div class="ann-cmd"><span class="prompt root" style="color:var(--bad)"># </span>${esc(d.command)}</div>` : ''}<div class="ann-body"><div class="ann-out">${out}</div><div class="ann-notes" style="font-family:Inter,system-ui,sans-serif">${notes}</div></div></div>`;
  }

  function diagnose(text: string) {
    const d = yaml(text) as { symptom?: string; steps?: { check: string; run?: string; look_for?: string }[]; cause?: string; fix?: string };
    if (!d || !d.symptom || !Array.isArray(d.steps)) return bad('diagnose', d);
    const steps = d.steps.map((s, i) => `<div class="dg-step"><div class="dg-n">${i + 1}</div><div><div>${inline(s.check)}</div>${s.run ? `<code class="run">${esc(s.run)}</code>` : ''}${s.look_for ? `<div class="small muted">Look for: ${inline(s.look_for)}</div>` : ''}</div></div>`).join('');
    return `<div class="diagnose"><div class="dg-sym"><b>Symptom:</b> ${inline(d.symptom)}</div><div class="dg-steps">${steps}</div>${d.cause || d.fix ? `<div class="dg-foot">${d.cause ? `<div><b>Cause:</b> ${inline(d.cause)}</div>` : ''}${d.fix ? `<div><b>Fix:</b> ${inline(d.fix)}</div>` : ''}</div>` : ''}</div>`;
  }

  md.use({
    extensions: [
      {
        name: 'ifrLink', level: 'inline',
        start: (src: string) => src.indexOf('[['),
        tokenizer(src: string) {
          const x = /^\[\[(cmd:)?([a-z0-9-]+)(?:\|([^\]]+))?\]\]/.exec(src);
          if (x) return { type: 'ifrLink', raw: x[0], cmd: !!x[1], id: x[2], label: x[3] };
          return undefined;
        },
        renderer(t) {
          const { cmd, id, label } = t as unknown as { cmd: boolean; id: string; label?: string };
          if (cmd) { const c = m.commands.get(id); return `<a class="cmd-link" href="/commands/${esc(id)}" data-cmd="${esc(id)}">${esc(label ?? c?.name ?? id)}</a>`; }
          const term = m.terms.get(id);
          return `<span class="term-link" tabindex="0" data-term="${esc(id)}">${esc(label ?? term?.term ?? id)}</span>`;
        },
      },
      {
        name: 'ifrDirective', level: 'block',
        start: (src: string) => src.match(/^::/m)?.index,
        tokenizer(src: string) {
          const x = /^::(lab|quiz)(?:\[([^\]]*)\])?[ \t]*(?:\n+|$)/.exec(src);
          if (x) return { type: 'ifrDirective', raw: x[0], kind: x[1], arg: x[2] };
          return undefined;
        },
        renderer(t) {
          const { kind, arg } = t as unknown as { kind: string; arg?: string };
          if (kind === 'quiz') return '<div data-quiz-slot></div>';
          const lab = m.labs.get(arg ?? '');
          if (!lab) return `<div class="alert warn">Laboratorul ${esc(arg)} nu este disponibil.</div>`;
          return `<a class="lab-card-inline" href="${labUrl(lab)}"><span class="lab-icon">${labIcon}</span><span class="grow"><span class="tiny mono" style="color:var(--accent-2)">${esc(lab.id)} · ${esc(MODE_LABEL[lab.mode])} · ${lab.minutes} min · ${lab.nodes} VM</span><br/><b>${esc(lab.title)}</b><br/><span class="small muted">${esc(lab.summary)}</span></span><span class="btn sm">Deschide laboratorul →</span></a>`;
        },
      },
    ],
    renderer: {
      code(t: Tokens.Code) {
        const lang = (t.lang ?? '').trim().split(/\s+/)[0];
        if (lang === 'flow') return flow(t.text);
        if (lang === 'layers') return layers(t.text);
        if (lang === 'annotated') return annotated(t.text);
        if (lang === 'diagnose') return diagnose(t.text);
        if (SHELL.has(lang)) return shellBlock(t.text, lang);
        return `<div class="code"><div class="code-head"><span>${esc(lang || 'text')}</span><span class="grow"></span><button class="copy-btn" data-copy="${esc(t.text)}">copiază</button></div><pre><code>${esc(t.text)}</code></pre></div>`;
      },
      heading(t: Tokens.Heading) {
        const html = this.parser.parseInline(t.tokens);
        return `<h${t.depth} id="${slugify(t.text)}">${html}</h${t.depth}>`;
      },
      blockquote(t: Tokens.Blockquote) {
        const inner = this.parser.parse(t.tokens);
        const x = /^<p>\[!(\w+)\]\s*/.exec(inner);
        if (x && CALLOUTS[x[1].toUpperCase()]) {
          const kind = x[1].toUpperCase();
          return `<div class="callout ${kind.toLowerCase()}"><div class="callout-title">${CALLOUTS[kind]}</div><p>${inner.slice(x[0].length)}</div>`;
        }
        return `<blockquote>${inner}</blockquote>`;
      },
      link(t: Tokens.Link) {
        const text = this.parser.parseInline(t.tokens);
        const external = /^https?:\/\//.test(t.href);
        return `<a href="${esc(t.href)}"${t.title ? ` title="${esc(t.title)}"` : ''}${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
      },
    },
  });
  return md;
}

const cache = new WeakMap<MetaIndex, Marked>();
export function useMarked(): Marked {
  const m = useMeta();
  let md = cache.get(m);
  if (!md) { md = buildMarked(m); cache.set(m, md); }
  return md;
}

/** Hover card for glossary terms and command links inside rendered markdown. */
function usePopover() {
  const m = useMeta();
  const [pop, setPop] = useState<{ x: number; y: number; title: string; sub?: string; body: string } | null>(null);
  const md = useMarked();
  const onOver = (e: RMouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-term],[data-cmd]');
    if (!el) { if (pop) setPop(null); return; }
    const r = el.getBoundingClientRect();
    const pos = { x: Math.min(r.left, window.innerWidth - 400), y: r.bottom + 8 > window.innerHeight - 160 ? r.top - 150 : r.bottom + 8 };
    if (el.dataset.term) {
      const t = m.terms.get(el.dataset.term);
      if (t) setPop({ ...pos, title: t.term, sub: t.expansion, body: md.parse(t.definition) as string });
    } else if (el.dataset.cmd) {
      const c = m.commands.get(el.dataset.cmd);
      if (c) setPop({ ...pos, title: c.name, sub: c.syntax, body: md.parseInline(c.purpose) as string });
    }
  };
  const node = pop && (
    <div className="popover" style={{ left: Math.max(8, pop.x), top: Math.max(8, pop.y) }}>
      <div className="pop-title">{pop.title}</div>
      {pop.sub && <div className="pop-sub">{pop.sub}</div>}
      <div className="md" style={{ fontSize: 13, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: pop.body }} />
    </div>
  );
  return { onOver, onLeave: () => setPop(null), node };
}

/** Delegated behaviour for rendered markdown: internal links via the router, copy buttons, hover cards. */
export function useMarkdownBehaviour() {
  const navigate = useNavigate();
  const popover = usePopover();
  const onClick = (e: RMouseEvent) => {
    const t = e.target as HTMLElement;
    const copy = t.closest<HTMLElement>('[data-copy]');
    if (copy) {
      e.preventDefault();
      void navigator.clipboard?.writeText(copy.dataset.copy ?? '').then(() => { copy.textContent = 'copiat'; setTimeout(() => { copy.textContent = 'copiază'; }, 1200); });
      return;
    }
    const a = t.closest<HTMLAnchorElement>('a[href]');
    if (a && a.getAttribute('href')?.startsWith('/') && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); navigate(a.getAttribute('href')!); }
  };
  return { onClick, onMouseOver: popover.onOver, onMouseLeave: popover.onLeave, popover: popover.node };
}

export function Markdown({ source, inline, className }: { source: string; inline?: boolean; className?: string }) {
  const md = useMarked();
  const html = useMemo(() => (inline ? md.parseInline(source) : md.parse(source)) as string, [md, source, inline]);
  const b = useMarkdownBehaviour();
  if (inline) return <span className={className} onClick={b.onClick} onMouseOver={b.onMouseOver} onMouseLeave={b.onMouseLeave} dangerouslySetInnerHTML={{ __html: html }} />;
  return (
    <>
      <div className={`md ${className ?? ''}`} onClick={b.onClick} onMouseOver={b.onMouseOver} onMouseLeave={b.onMouseLeave} dangerouslySetInnerHTML={{ __html: html }} />
      {b.popover}
    </>
  );
}

/** Scrolls to the element named by the URL hash once content is rendered. */
export function useHashScroll(dep: unknown) {
  const done = useRef<string | null>(null);
  useEffect(() => {
    const h = decodeURIComponent(window.location.hash.slice(1));
    if (!h || done.current === h + String(dep)) return;
    const el = document.getElementById(h);
    if (el) { el.scrollIntoView({ block: 'start' }); done.current = h + String(dep); }
  }, [dep]);
}
