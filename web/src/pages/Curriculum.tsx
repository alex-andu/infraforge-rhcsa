import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { CompletenessKey, ModuleCompleteness, Progress } from '../types.ts';
import { Bar, LevelBadge, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

/** The COMPLETE rule for a chapter, in the order Alex defined it. */
const CRITERIA: Record<CompletenessKey, string> = {
  theory: 'Teorie', commands: 'Comenzi', visuals: 'Vizualuri', verify: 'Verificare', failures: 'Greșeli frecvente',
  guided: 'Laborator ghidat', independent: 'Laborator independent', troubleshooting: 'Laborator de depanare',
  quiz: 'Quiz', cheatsheet: 'Fișă de recapitulare', ex200: 'Mapare EX200',
};

function CompleteBadge({ c, open, onToggle }: { c: ModuleCompleteness; open: boolean; onToggle: () => void }) {
  const ok = c.items.filter((i) => i.ok).length;
  return (
    <button className={`badge ${c.complete ? 'ok' : 'warn'}`} onClick={onToggle} title="Teorie, comenzi, vizualuri, verificare, greșeli frecvente, laborator ghidat, independent și de depanare, quiz, fișă de recapitulare, mapare EX200">
      {c.complete ? <><Icon name="check" width={11} /> COMPLET</> : <>{ok}/{c.items.length} pentru COMPLET</>} <Icon name={open ? 'down' : 'right'} width={11} />
    </button>
  );
}

function CompleteList({ c }: { c: ModuleCompleteness }) {
  return (
    <div className="complete-list">
      {c.items.map((i) => (
        <div key={i.key} title={i.ok ? undefined : i.detail}>
          <Icon name={i.ok ? 'check' : 'x'} width={12} style={{ color: i.ok ? 'var(--ok)' : 'var(--bad)', flex: 'none' }} />
          <span className={i.ok ? '' : 'muted'}>{CRITERIA[i.key]}</span>
        </div>
      ))}
    </div>
  );
}

export function Curriculum() {
  useTitle('Învățare');
  const m = useMeta();
  const p = useApi<Progress>('/api/progress');
  const status = new Map((p.data?.lessons ?? []).map((l) => [l.lesson_id, l.status]));
  const c = m.meta.curriculum;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const complete = c.modules.filter((x) => x.completeness?.complete).length;
  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <h1>{c.course.title}</h1>
          <p>{c.course.summary}</p>
        </div>
      </div>
      <div className="small muted mb">
        <Icon name="check" width={12} /> {complete} din {c.modules.length} capitole sunt COMPLETE: teorie, comenzi, vizualuri, verificare, greșeli frecvente, laborator ghidat, independent și de depanare, quiz, <Link to="/cheatsheets">fișă de recapitulare</Link> și mapare EX200.
      </div>
      <div className="stack" style={{ gap: 18 }}>
        {c.modules.map((mod) => {
          const written = mod.lessons.filter((l) => !l.planned);
          const done = written.filter((l) => status.get(l.id) === 'completed').length;
          return (
            <section key={mod.id} className="card" id={mod.id}>
              <div className="row" style={{ alignItems: 'flex-start', marginBottom: 10 }}>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--accent)', width: 40 }}>{String(mod.number).padStart(2, '0')}</div>
                <div className="grow">
                  <h2 style={{ marginBottom: 2 }}>{mod.title}</h2>
                  <div className="small muted">{mod.summary}</div>
                </div>
                <div className="stack" style={{ gap: 6, alignItems: 'flex-end' }}>
                  {mod.completeness && <CompleteBadge c={mod.completeness} open={open.has(mod.id)} onToggle={() => toggle(mod.id)} />}
                  {written.length > 0 && <div style={{ width: 120 }}><div className="tiny muted right">{done}/{written.length} terminate</div><Bar value={(done / written.length) * 100} kind="ok" thin /></div>}
                </div>
              </div>
              {mod.completeness && (open.has(mod.id) || !mod.completeness.complete) && <div style={{ marginLeft: 40, marginBottom: 10 }}><CompleteList c={mod.completeness} /></div>}
              <div className="stack" style={{ gap: 2, marginLeft: 40 }}>
                {mod.lessons.map((l) => {
                  const st = status.get(l.id);
                  if (l.planned) return (
                    <div key={l.id} className="list-item" style={{ opacity: 0.55 }}>
                      <Icon name="clock" width={16} className="faint" />
                      <span className="grow">{l.title}</span>
                      {l.beyond && <span className="badge violet">Dincolo de RHCSA</span>}
                      <span className="badge outline">planificată</span>
                    </div>
                  );
                  return (
                    <Link key={l.id} to={`/learn/${l.id}`} className="list-item">
                      <span className={`dot ${st === 'completed' ? 'ok' : st === 'started' ? 'warn' : ''}`} />
                      <span className="grow"><span style={{ fontWeight: 600 }}>{l.title}</span><br /><span className="small muted">{l.summary}</span></span>
                      {l.beyond && <span className="badge violet">Dincolo de RHCSA</span>}
                      {l.level && <LevelBadge level={l.level} />}
                      <span className="small muted nowrap">{l.minutes} min{l.questions ? ` · ${l.questions} întrebări` : ''}</span>
                    </Link>
                  );
                })}
              </div>
              {mod.track.length > 0 && (
                <div style={{ marginLeft: 40, marginTop: 10 }}>
                  <div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600, margin: '6px 0' }}>Traseu de stăpânire</div>
                  <div className="chip-list">
                    {mod.track.map((id, i) => {
                      const lab = m.labs.get(id);
                      return lab ? <Link key={id} to={labUrl(lab)} className="badge outline" style={{ height: 26, gap: 6, textDecoration: 'none' }}><span className="faint">{i + 1}</span><span className="mono">{id}</span><ModeBadge mode={lab.mode} /></Link> : null;
                    })}
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
