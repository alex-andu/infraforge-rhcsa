import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { post, useApi } from '../api.ts';
import { examFor, useMeta } from '../meta.tsx';
import type { AttemptRow, ExamDifficulty, ExamView } from '../types.ts';
import { Topology } from '../components/Topology.tsx';
import { Alert, Empty, ErrorBox, Modal, Sparkline, fmtAgo, fmtDuration, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

export const DIFFICULTY_RO: Record<ExamDifficulty, { label: string; kind: string }> = {
  beginner: { label: 'începător', kind: 'ok' },
  intermediate: { label: 'intermediar', kind: 'info' },
  realistic: { label: 'realist', kind: 'warn' },
  difficult: { label: 'dificil', kind: 'bad' },
  generated: { label: 'generat aleator', kind: 'outline' },
};

interface ExamCardData {
  exam: Omit<ExamView, 'tasks'> & {
    difficulty: ExamDifficulty; generated: boolean; points: number | null;
    tasks: { id: string; title: string; points: number; objectives: string[] }[] | number;
    pool?: number; categories?: { id: string; title: string; tasks: number }[];
  };
  blockers: string[];
}

function ExamCard({ id }: { id: string }) {
  const m = useMeta();
  const navigate = useNavigate();
  const r = useApi<ExamCardData>(`/api/exams/${id}`);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!r.data) return <div className="card"><ErrorBox error={r.error} /></div>;
  const { exam, blockers } = r.data;
  const tasks = Array.isArray(exam.tasks) ? exam.tasks : [];
  const count = Array.isArray(exam.tasks) ? exam.tasks.length : exam.tasks;
  const domains = [...new Set(tasks.flatMap((t) => t.objectives.map((o) => m.objectives.get(o)?.domainTitle)).filter(Boolean))];
  const diff = DIFFICULTY_RO[exam.difficulty] ?? DIFFICULTY_RO.realistic;
  const start = async () => {
    setBusy(true); setError(null);
    try { const x = await post<{ instance: string }>(`/api/exams/${id}/start`); navigate(`/session/${x.instance}`); } catch (e) { setError((e as Error).message); setBusy(false); setConfirm(false); }
  };
  return (
    <div className="card">
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 20 }}>
        <div>
          <div className="row wrap" style={{ gap: 8, marginBottom: 4 }}><h2 style={{ margin: 0 }}>{exam.title}</h2><span className={`badge ${diff.kind}`}>{diff.label}</span></div>
          <p className="muted">{exam.summary}</p>
          <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
            <span className="badge outline"><Icon name="clock" width={11} /> {exam.minutes} minute</span>
            <span className="badge outline">{count} sarcini{exam.generated ? '' : ` · ${tasks.reduce((s, t) => s + t.points, 0)} puncte`}</span>
            <span className="badge outline">prag {exam.pass_score}%</span>
            <span className="badge outline"><Icon name="server" width={11} /> {exam.topology.nodes.length} VM</span>
            <span className="badge warn"><Icon name="power" width={11} /> repornire înainte de evaluare</span>
          </div>
          {exam.generated ? (
            <div className="small muted" style={{ marginBottom: 12 }}>
              Sarcinile se aleg la pornire din {exam.pool} sarcini de examen, câte cel mult două pe categorie, fără sarcini care se contrazic.
              Fiecare încercare primește alt set. Categorii: {(exam.categories ?? []).map((c) => `${c.title} (${c.tasks})`).join(' · ')}
            </div>
          ) : <div className="small muted" style={{ marginBottom: 12 }}>Acoperă: {domains.join(' · ')}</div>}
          {error && <div className="mb"><ErrorBox error={error} /></div>}
          {blockers.length > 0 ? <Alert kind="warn" icon="server"><b>Nu poate porni încă pe acest server.</b><ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul></Alert>
            : <button className="btn primary lg" onClick={() => setConfirm(true)}><Icon name="play" /> Începe examenul de probă</button>}
        </div>
        <Topology nodes={exam.topology.nodes} network={exam.topology.network} />
      </div>
      {confirm && (
        <Modal title={`Începi ${exam.title}?`} onClose={() => setConfirm(false)} actions={<><button className="btn" onClick={() => setConfirm(false)}>Nu acum</button><button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Se pornește…' : 'Începe examenul'}</button></>}>
          <ul>
            <li>Cronometrul ({exam.minutes} minute) pornește când mașinile sunt gata. La zero, examenul este predat automat.</li>
            <li>Fără indicii, fără soluții, fără liste de pași. Cerințele sarcinilor apar doar după ce începe examenul.</li>
            <li>La predare, fiecare mașină este repornită înainte de evaluare. Configurația care nu rezistă la repornire primește zero puncte.</li>
            <li>Mașinile sunt șterse după evaluare. Rezultatele arată fiecare cerință, ce s-a observat și de ce ar fi putut eșua.</li>
            <li>Poți folosi paginile man și documentația instalată pe sisteme, ca la examenul real.</li>
          </ul>
        </Modal>
      )}
    </div>
  );
}

export function ExamPage() {
  useTitle('Simulator de examen');
  const m = useMeta();
  const navigate = useNavigate();
  const attempts = useApi<AttemptRow[]>('/api/attempts?kind=exam');
  const hist = [...(attempts.data ?? [])].reverse();
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Simulator de examen</h1><p>Examene practice complete pe mașini RHEL 10 noi, cronometrate și evaluate ca la examenul real: după starea sistemului, după o repornire, fără indicii. Scorul de pregătire rămâne plafonat până când dai cel puțin unul.</p></div>
      </div>
      <Alert kind="info">Examenele de probă sunt scenarii originale, scrise pe baza obiectivelor EX200 publicate. Nu reproduc întrebări reale de examen.</Alert>
      <div className="stack mt">{m.meta.exams.length === 0 ? <Empty>Nu există examene de probă disponibile.</Empty> : m.meta.exams.map((e) => <ExamCard key={e.id} id={e.id} />)}</div>
      <h2 className="mt" style={{ marginTop: 28 }}>Istoricul examenelor tale de probă</h2>
      {hist.length === 0 ? <Empty>Niciun examen de probă dat încă.</Empty> : (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><Sparkline values={hist.map((h) => h.score)} width={280} height={48} threshold={70} /><span className="small muted">linia punctată: pragul de promovare</span></div>
          <table className="table">
            <thead><tr><th>Examen</th><th>Terminat</th><th>Scor</th><th>Rezultat</th><th>Timp</th><th>Persistență</th></tr></thead>
            <tbody>{attempts.data!.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => navigate(`/attempts/${a.id}`)}>
                <td>{examFor(m.meta.exams, a.ref_id)?.title ?? a.ref_id}</td><td>{fmtAgo(a.finished_at)}</td><td><b>{Math.round(a.score)}%</b></td>
                <td>{a.passed ? <span className="badge ok">promovat</span> : <span className="badge bad">nepromovat</span>}</td><td>{fmtDuration(a.duration_s)}</td>
                <td>{a.persistence_ok ? <span className="badge ok">păstrată</span> : <span className="badge bad">probleme</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="small muted mt">Exersează mai întâi sarcini individuale în stil de examen la <Link to="/exam-tasks">Sarcini de examen</Link>.</div>
    </div>
  );
}
