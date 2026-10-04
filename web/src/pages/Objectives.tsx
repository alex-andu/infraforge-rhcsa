import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { Progress } from '../types.ts';
import { Markdown, useHashScroll } from '../components/Markdown.tsx';
import { Bar, ErrorBox, Loading, scoreKind, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export function ObjectivesPage() {
  useTitle('Obiectivele examenului');
  const m = useMeta();
  const p = useApi<Progress>('/api/progress');
  useHashScroll(p.data);
  if (p.loading) return <Loading />;
  if (!p.data) return <div className="page"><ErrorBox error={p.error} /></div>;
  const o = m.meta.objectives;
  const lessonsFor = (id: string) => [...m.lessons.values()].filter((l) => l.objectives.includes(id));
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Obiectivele examenului</h1>
          <p>{o.title} ({o.exam}), {o.platform}. Textul obiectivelor este cel publicat de Red Hat (în engleză), verificat la {o.verified}. <a href={o.source} target="_blank" rel="noopener noreferrer">Obiectivele oficiale <Icon name="external" width={12} style={{ verticalAlign: -1 }} /></a></p>
          {o.note && <div className="small muted" style={{ marginTop: 6 }}><Markdown source={o.note} inline /></div>}
        </div>
      </div>
      <div className="stack" style={{ gap: 18 }}>
        {o.domains.map((d) => (
          <section key={d.id} className="card flush">
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}><b>{d.title}</b></div>
            {d.objectives.map((ob) => {
              const r = p.data!.objectives[ob.id];
              const lessons = lessonsFor(ob.id);
              const written = lessons.filter((l) => !l.planned);
              const labs = m.meta.labs.filter((l) => l.objectives.includes(ob.id));
              return (
                <div key={ob.id} id={ob.id} className="obj-row">
                  <span className="badge accent mono">{ob.id}</span>
                  <div>
                    <div>{ob.text}</div>
                    <div className="row wrap" style={{ gap: 5, marginTop: 5 }}>
                      {written.map((l) => <Link key={l.id} to={`/learn/${l.id}`} className="badge outline" style={{ textDecoration: 'none' }}><Icon name="book" width={11} /> {l.title}</Link>)}
                      {lessons.filter((l) => l.planned).map((l) => <span key={l.id} className="badge outline" style={{ opacity: 0.55 }} title="lecție planificată"><Icon name="clock" width={11} /> {l.title}</span>)}
                      {labs.map((l) => <Link key={l.id} to={labUrl(l)} className={`badge ${l.mode === 'troubleshooting' ? 'bad' : 'info'} mono`} style={{ textDecoration: 'none' }}>{l.id}</Link>)}
                      {lessons.length === 0 && labs.length === 0 && <span className="small" style={{ color: 'var(--warn)' }}>Fără conținut asociat încă</span>}
                    </div>
                  </div>
                  <div className="small muted">
                    {r ? <>
                      <div>lecții {r.lessonsDone}/{r.lessonsTotal}</div>
                      <div>laboratoare {r.labsPassed}/{r.labsTotal}{r.troubleTotal ? ` · depanare ${r.troublePassed}/${r.troubleTotal}` : ''}</div>
                      {r.examScore !== null && <div>examen {r.examScore}%</div>}
                    </> : null}
                  </div>
                  <div>
                    <div className="row small"><span className="grow muted">pregătire</span><b>{r?.overall ?? 0}%</b></div>
                    <Bar value={r?.overall ?? 0} kind={scoreKind(r?.overall ?? 0)} />
                  </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
