import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, post, useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { LabResponse, TDiagnosisView } from '../types.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Topology } from '../components/Topology.tsx';
import { Alert, ErrorBox, Loading, LevelBadge, ModeBadge, Modal, fmtAgo, fmtDuration, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

const MODE_HELP: Record<string, string> = {
  guided: 'Fiecare pas este explicat: ce rulezi, de ce, ce înseamnă rezultatul și cum verifici. Stăpânire: ghidat.',
  assisted: 'Doar cerințele, cu indicii progresive când ai nevoie (fiecare indiciu scade puțin creditul de stăpânire).',
  independent: 'Doar cerințele, fără pași și fără indicii. Acesta este nivelul cerut la examen.',
  troubleshooting: 'Un sistem defect. Folosește ghidul de diagnostic ca să inspectezi, să dovedești cauza, să repari corect și să verifici.',
  'exam-task': 'O singură sarcină în stil de examen, cu timpul în minte: fără indicii, evaluată cu repornire.',
  command: 'Exercițiu scurt cu o comandă, pe un sistem real.',
};

export function LabBriefing() {
  const { id } = useParams();
  const m = useMeta();
  const navigate = useNavigate();
  const r = useApi<LabResponse>(`/api/labs/${id}`);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [solution, setSolution] = useState<{ solution: string; diagnosis: TDiagnosisView | null } | null>(null);
  useTitle(r.data ? `${r.data.lab.id} ${r.data.lab.title}` : 'Laborator');
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const { lab, blockers, attempts } = r.data;

  const start = async () => {
    setStarting(true); setError(null);
    try { const x = await post<{ instance: string }>(`/api/labs/${lab.id}/start`); navigate(`/session/${x.instance}`); }
    catch (e) { setError((e as Error).message); setStarting(false); }
  };
  const showSolution = async () => { try { setSolution(await api(`/api/labs/${lab.id}/solution`)); } catch (e) { setError((e as Error).message); } };

  return (
    <div className="page">
      <div className="crumbs"><Link to={lab.mode === 'troubleshooting' ? '/troubleshooting' : '/labs'}>{lab.mode === 'troubleshooting' ? 'Depanare' : 'Laboratoare'}</Link> › {lab.id}</div>
      <div className="page-head">
        <div>
          <div className="row" style={{ marginBottom: 6 }}><span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{lab.id}</span><ModeBadge mode={lab.mode} /><LevelBadge level={lab.level} /><span className="badge outline"><Icon name="clock" width={11} /> ~{lab.minutes} min</span>{lab.grading.reboot && <span className="badge outline"><Icon name="power" width={11} /> testat cu repornire</span>}</div>
          <h1 style={{ fontSize: 26 }}>{lab.title}</h1>
          <p>{lab.summary}</p>
        </div>
        <div className="stack" style={{ alignItems: 'flex-end', gap: 6 }}>
          <button className="btn primary lg" disabled={starting || blockers.length > 0} onClick={start}>{starting ? <><span className="spinner" /> Se pornește…</> : <><Icon name="play" /> Pornește laboratorul</>}</button>
          {r.data.solutionAvailable && <button className="btn sm ghost" onClick={showSolution}><Icon name="bulb" /> Soluția de referință</button>}
        </div>
      </div>
      {error && <div className="mb"><ErrorBox error={error} />{/active lab environment|already/i.test(error) && <div className="small mt"><Link to="/history">Mediul tău activ apare în banda de sus; îl găsești și în Istoric laboratoare și examene.</Link></div>}</div>}
      {blockers.length > 0 && (
        <div className="mb"><Alert kind="warn" icon="server"><b>Acest laborator nu poate porni încă pe acest server.</b><ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul><div className="small" style={{ marginTop: 6 }}>Configurare: <Link to="/docs/PROXMOX">integrarea Proxmox</Link> · <Link to="/docs/RHEL_TEMPLATE">șablonul RHEL 10</Link>{m.user.role === 'admin' && <> · <Link to="/settings">Setări</Link></>}</div></Alert></div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px', alignItems: 'start' }}>
        <div className="stack">
          {lab.mode === 'troubleshooting' && lab.symptom && <div className="card" style={{ borderColor: 'rgba(255,95,86,.35)' }}><div className="card-title" style={{ color: 'var(--bad)' }}>Simptom raportat</div><Markdown source={lab.symptom} /></div>}
          {lab.story && <div className="card"><div className="card-title">Scenariu</div><Markdown source={lab.story.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, '`$1`')} />{/\{\{/.test(lab.story) && <div className="tiny muted" style={{ marginTop: 6 }}>Numele de discuri și adresele exacte apar în spațiul de lucru după pornire.</div>}</div>}
          <div className="card">
            <div className="card-title">Vei învăța</div>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{lab.learning.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div className="card">
            <div className="card-title">Sarcini ({lab.tasks.length})</div>
            <ol style={{ margin: 0, paddingLeft: 18 }}>{lab.tasks.map((t) => <li key={t.id} style={{ marginBottom: 4 }}><b>{t.title}</b> <span className="small muted">· {t.checkGroups.join(', ')}</span></li>)}</ol>
            <div className="small muted" style={{ marginTop: 8 }}>Cerințele complete apar în spațiul de lucru după ce mașinile sunt gata. {MODE_HELP[lab.mode]}</div>
          </div>
          {attempts.length > 0 && (
            <div className="card">
              <div className="card-title">Încercările tale</div>
              <table className="table">
                <thead><tr><th>Când</th><th>Scor</th><th>Timp</th><th>Indicii</th><th>Resetări</th><th>Persistență</th></tr></thead>
                <tbody>{attempts.map((a) => (
                  <tr key={a.id} className="clickable" onClick={() => navigate(`/attempts/${a.id}`)}>
                    <td>{fmtAgo(a.finished_at)}</td><td><span className={`badge ${a.passed ? 'ok' : 'bad'}`}>{Math.round(a.score)}%</span></td><td>{fmtDuration(a.duration_s)}</td><td>{a.hints_used}</td><td>{a.resets}</td>
                    <td>{a.reboot_tested ? (a.persistence_ok ? <span className="badge ok">păstrată</span> : <span className="badge bad">pierdută</span>) : <span className="muted">netestată</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="card"><div className="card-title">Topologie</div><Topology nodes={lab.topology.nodes} network={lab.topology.network} /></div>
          <div className="card">
            <div className="card-title">Obiective</div>
            <div className="stack" style={{ gap: 6 }}>{lab.objectives.map((o) => <Link key={o} to={`/objectives#${o}`} className="small" style={{ color: 'var(--text-2)' }}><span className="badge accent mono">{o}</span> {m.objectives.get(o)?.text}</Link>)}</div>
          </div>
          <div className="card">
            <div className="card-title">Competențe și comenzi</div>
            <div className="chip-list" style={{ marginBottom: 8 }}>{lab.skills.map((s) => <span key={s} className="badge outline">{m.skills.get(s)?.title ?? s}</span>)}</div>
            <div className="chip-list">{lab.commands.map((c) => <Link key={c} to={`/commands/${c}`} className="cmd-link">{m.commands.get(c)?.name ?? c}</Link>)}</div>
          </div>
          {lab.prerequisites.length > 0 && <div className="card"><div className="card-title">Fă mai întâi</div><div className="chip-list">{lab.prerequisites.map((p) => <Link key={p} to={`/labs/${p}`} className="badge outline mono">{p}</Link>)}</div></div>}
        </div>
      </div>

      {solution && (
        <Modal title="Soluția de referință" wide onClose={() => setSolution(null)} actions={<button className="btn" onClick={() => setSolution(null)}>Închide</button>}>
          <Alert kind="info">O cale corectă de a ajunge la starea cerută. Evaluatorul acceptă orice metodă care produce aceeași stare.</Alert>
          {solution.diagnosis && (
            <div className="mt">
              <h3>Cauza principală</h3><Markdown source={solution.diagnosis.root_cause} />
              <h3>Dovezi</h3><Markdown source={solution.diagnosis.evidence} />
              <h3>Reparație</h3><Markdown source={solution.diagnosis.fix} />
              <h3>Verificare</h3><Markdown source={solution.diagnosis.verify} />
            </div>
          )}
          <div className="mt"><Markdown source={solution.solution} /></div>
        </Modal>
      )}
    </div>
  );
}
