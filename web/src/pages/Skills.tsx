import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { Dimension, Progress } from '../types.ts';
import { Bar, ErrorBox, Loading, ModeBadge, scoreKind, useTitle } from '../components/ui.tsx';

const DIMS: { id: Dimension; label: string }[] = [
  { id: 'theory', label: 'Teorie' }, { id: 'commands', label: 'Comenzi' }, { id: 'guided', label: 'Ghidat' },
  { id: 'independent', label: 'Independent' }, { id: 'troubleshooting', label: 'Depanare' }, { id: 'exam', label: 'Examen' },
];
const STATE_LABEL: Record<string, string> = { 'not-started': 'Neînceput', learning: 'Învățare', practicing: 'Exersare', proficient: 'Competent', mastered: 'Stăpânit' };

export function SkillsPage() {
  useTitle('Competențe');
  const m = useMeta();
  const p = useApi<Progress>('/api/progress');
  const [open, setOpen] = useState<string | null>(null);
  if (p.loading) return <Loading />;
  if (!p.data) return <div className="page"><ErrorBox error={p.error} /></div>;
  const prog = p.data;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Competențe</h1>
          <p>Nivelul de stăpânire pe fiecare competență, în șase dimensiuni: teorie, memorarea comenzilor, laboratoare ghidate, laboratoare independente, depanare și performanță în stil de examen. Munca independentă și examenele cântăresc cel mai mult; dovezile se estompează în timp, iar o dimensiune fără conținut nu contează. Regulile sunt documentate în <Link to="/docs/MASTERY">modelul de stăpânire</Link>.</p>
        </div>
      </div>
      <div className="stack" style={{ gap: 18 }}>
        {m.meta.skills.domains.map((dom) => (
          <section key={dom.id} className="card flush">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}><b>{dom.title}</b></div>
            {dom.skills.map((s) => {
              const ms = prog.skills[s.id];
              if (!ms) return null;
              const isOpen = open === s.id;
              const lessons = [...m.lessons.values()].filter((l) => !l.planned && l.skills.includes(s.id));
              const labs = m.meta.labs.filter((l) => l.skills.includes(s.id));
              const cmds = m.meta.commands.filter((c) => c.skills.includes(s.id));
              return (
                <div key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <button className="list-item" style={{ borderRadius: 0, padding: '12px 16px', display: 'grid', gridTemplateColumns: 'minmax(180px, 1.2fr) 110px minmax(300px, 2fr) 50px', gap: 16 }} onClick={() => setOpen(isOpen ? null : s.id)}>
                    <div><div style={{ fontWeight: 600 }}>{s.title}</div><div className="tiny muted ellipsis">{s.summary}</div></div>
                    <span className={`badge state-badge state-${ms.state}`} style={{ justifySelf: 'start' }}>{STATE_LABEL[ms.state]}</span>
                    <div className="dims">
                      {DIMS.map((d) => {
                        const x = ms.dims[d.id];
                        return <div key={d.id} className="dim" title={x.available ? `${d.label}: ${x.score ?? 0}% din ${x.evidence.toFixed(1)} dovezi` : `${d.label}: încă nu există conținut pentru această competență`}>{d.label}<Bar value={x.available ? x.score ?? 0 : 0} kind={x.available ? scoreKind(x.score) : undefined} thin /><span className="faint">{x.available ? `${x.score ?? 0}%` : 'n/d'}</span></div>;
                      })}
                    </div>
                    <div style={{ fontSize: 18, fontWeight: 700, textAlign: 'right' }}>{ms.overall}%</div>
                  </button>
                  {isOpen && (
                    <div className="grid c3" style={{ padding: '4px 16px 16px', gap: 14 }}>
                      <div><div className="tiny muted" style={{ marginBottom: 4 }}>OBIECTIVE</div>{s.objectives.map((o) => <div key={o} className="small"><Link to={`/objectives#${o}`} className="mono">{o}</Link> {m.objectives.get(o)?.text}</div>)}</div>
                      <div><div className="tiny muted" style={{ marginBottom: 4 }}>LECȚII</div>{lessons.length ? lessons.map((l) => <div key={l.id} className="small"><Link to={`/learn/${l.id}`}>{l.title}</Link></div>) : <span className="small muted">niciuna scrisă încă</span>}
                        <div className="tiny muted" style={{ margin: '10px 0 4px' }}>COMENZI</div><div className="chip-list">{cmds.map((c) => <Link key={c.id} to={`/commands/${c.id}`} className="cmd-link">{c.name}</Link>)}</div></div>
                      <div><div className="tiny muted" style={{ marginBottom: 4 }}>LABORATOARE</div>{labs.length ? labs.map((l) => <div key={l.id} className="row small" style={{ marginBottom: 3 }}><Link to={labUrl(l)} className="mono">{l.id}</Link><span className="grow ellipsis">{l.title}</span><ModeBadge mode={l.mode} /></div>) : <span className="small muted">niciunul încă</span>}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
