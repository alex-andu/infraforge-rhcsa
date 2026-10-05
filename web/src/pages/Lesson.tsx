import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { post, useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { LessonResponse } from '../types.ts';
import { Markdown, slugify } from '../components/Markdown.tsx';
import { Quiz } from '../components/Quiz.tsx';
import { ErrorBox, Loading, LevelBadge, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export function LessonPage() {
  const { id } = useParams();
  const m = useMeta();
  const r = useApi<LessonResponse>(`/api/lessons/${id}`);
  const [active, setActive] = useState<string>('');
  const [completed, setCompleted] = useState(false);
  const lastSent = useRef<{ at: number; pos: string }>({ at: 0, pos: '' });
  useTitle(r.data?.meta.title ?? 'Lecție');

  const sections = useMemo(() => {
    if (!r.data) return { intro: '', parts: [] as { title: string; slug: string; body: string }[] };
    const chunks = r.data.body.split(/^(?=## )/m);
    const intro = chunks[0].startsWith('## ') ? '' : chunks.shift()!;
    return { intro, parts: chunks.map((c) => { const title = c.match(/^## (.+)$/m)![1].trim(); return { title, slug: slugify(title), body: c.replace(/^## .+\n?/, '') }; }) };
  }, [r.data]);

  useEffect(() => {
    if (!r.data) return;
    setCompleted(r.data.progress?.status === 'completed');
    void post(`/api/lessons/${r.data.meta.id}/progress`, { status: 'started' }).catch(() => {});
    const h = decodeURIComponent(location.hash.slice(1)) || r.data.progress?.position;
    if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({ block: 'start' }), 60);
  }, [r.data]);

  // Track the section in view: drives the table of contents and "continue where you left off".
  useEffect(() => {
    if (!sections.parts.length) return;
    const els = sections.parts.map((s) => document.getElementById(s.slug)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver((entries) => {
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(vis.target.id);
    }, { rootMargin: '0px 0px -70% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);
  useEffect(() => {
    if (!active || !r.data) return;
    const now = Date.now();
    if (active === lastSent.current.pos || now - lastSent.current.at < 4000) return;
    lastSent.current = { at: now, pos: active };
    void post(`/api/lessons/${r.data.meta.id}/progress`, { position: active }).catch(() => {});
  }, [active, r.data]);

  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const { meta, quiz, answered } = r.data;
  const sheets = m.meta.curriculum.modules.find((x) => x.id === meta.module)?.cheatsheets ?? [];
  const mod = m.meta.curriculum.modules.find((x) => x.id === meta.module);
  const idx = m.lessonOrder.indexOf(meta.id);
  const prev = idx > 0 ? m.lessons.get(m.lessonOrder[idx - 1]) : undefined;
  const next = idx >= 0 && idx < m.lessonOrder.length - 1 ? m.lessons.get(m.lessonOrder[idx + 1]) : undefined;
  const complete = async () => { await post(`/api/lessons/${meta.id}/progress`, { status: 'completed', position: active }); setCompleted(true); };

  return (
    <div className="page">
      <div className="lesson">
        <nav className="toc" aria-label="Secțiunile lecției">
          <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600, margin: '0 0 8px 10px' }}>În această lecție</div>
          {sections.parts.map((s) => <a key={s.slug} href={`#${s.slug}`} className={active === s.slug ? 'active' : ''} onClick={(e) => { e.preventDefault(); document.getElementById(s.slug)?.scrollIntoView({ behavior: 'smooth' }); history.replaceState(null, '', `#${s.slug}`); }}>{s.title}</a>)}
        </nav>
        <article className="lesson-body">
          <div className="crumbs"><Link to="/learn">Învățare</Link> › {mod ? <Link to={`/learn#${mod.id}`}>Modulul {mod.number}: {mod.title}</Link> : meta.module}</div>
          <h1 style={{ fontSize: 30 }}>{meta.title}</h1>
          <p className="muted" style={{ fontSize: 15.5 }}>{meta.summary}</p>
          <div className="lesson-meta">
            <LevelBadge level={meta.level} />
            <span className="badge outline"><Icon name="clock" width={12} /> {meta.minutes} min</span>
            {meta.beyond && <span className="badge violet">Dincolo de RHCSA</span>}
            {completed && <span className="badge ok"><Icon name="check" width={12} /> terminată</span>}
            {meta.objectives.map((o) => <Link key={o} to={`/objectives#${o}`} className="badge accent mono" title={m.objectives.get(o)?.text} style={{ textDecoration: 'none' }}>{o}</Link>)}
          </div>
          {sections.intro.trim() && <Markdown source={sections.intro} />}
          {sections.parts.map((s) => (
            <section key={s.slug}>
              <div className="md"><h2 id={s.slug}>{s.title}</h2></div>
              <Markdown source={s.body} />
              {s.title === 'Quiz' && <Quiz questions={quiz} answered={answered} />}
              {s.title === 'Lab' && meta.labs.length > 0 && !/^::lab\[/m.test(s.body) && (
                <div className="stack" style={{ gap: 8, marginBottom: '1.2em' }}>
                  {meta.labs.map((lid) => { const lab = m.labs.get(lid); return lab ? <Link key={lid} to={labUrl(lab)} className="lab-card-inline"><span className="grow"><span className="mono tiny">{lab.id}</span> <ModeBadge mode={lab.mode} /><br /><b>{lab.title}</b></span><span className="btn sm">Deschide laboratorul →</span></Link> : null; })}
                </div>
              )}
            </section>
          ))}

          <div className="card mt">
            <div className="row wrap" style={{ gap: 14 }}>
              <div className="grow">
                <b>{completed ? 'Lecție terminată' : 'Ai terminat de citit?'}</b>
                <div className="small muted">{completed ? 'Contează la partea de teorie pentru competențele și obiectivele ei. Exersează în laboratoare.' : 'Marchează lecția ca terminată. Pentru stăpânire ai nevoie în continuare de test și de laboratoare.'}</div>
              </div>
              {!completed && <button className="btn primary" onClick={complete}><Icon name="check" /> Marchează ca terminată</button>}
            </div>
            {meta.commands.length > 0 && (<><div className="sep" /><div className="small muted" style={{ marginBottom: 6 }}>Comenzi din această lecție</div><div className="chip-list">{meta.commands.map((c) => <Link key={c} to={`/commands/${c}`} className="cmd-link">{m.commands.get(c)?.name ?? c}</Link>)}</div></>)}
            {sheets.length > 0 && (<><div className="sep" /><div className="small muted" style={{ marginBottom: 6 }}>Fișa de recapitulare a capitolului</div><div className="chip-list">{sheets.map((c) => <Link key={c.id} to={`/cheatsheets/${c.id}`} className="badge outline" style={{ textDecoration: 'none' }}><Icon name="sheet" width={11} /> {c.title}</Link>)}</div></>)}
            {meta.related.length > 0 && (<><div className="sep" /><div className="small muted" style={{ marginBottom: 6 }}>Lecții înrudite</div><div className="chip-list">{meta.related.map((l) => <Link key={l} to={`/learn/${l}`} className="badge outline" style={{ textDecoration: 'none' }}>{m.lessons.get(l)?.title ?? l}</Link>)}</div></>)}
            <div className="sep" />
            <div className="small muted" style={{ marginBottom: 4 }}>Surse</div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{meta.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul>
          </div>

          <div className="row between mt">
            {prev ? <Link to={`/learn/${prev.id}`} className="btn"><Icon name="left" /> {prev.title}</Link> : <span />}
            {next && <Link to={`/learn/${next.id}`} className="btn">{next.title} <Icon name="right" /></Link>}
          </div>
        </article>
      </div>
    </div>
  );
}
