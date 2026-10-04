import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { post, useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { AttemptRow, ExamView } from '../types.ts';
import { Topology } from '../components/Topology.tsx';
import { Alert, Empty, ErrorBox, Modal, Sparkline, fmtAgo, fmtDuration, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

function ExamCard({ id }: { id: string }) {
  const m = useMeta();
  const navigate = useNavigate();
  const r = useApi<{ exam: Omit<ExamView, 'tasks'> & { tasks: { id: string; title: string; points: number; objectives: string[] }[] }; blockers: string[] }>(`/api/exams/${id}`);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!r.data) return <div className="card"><ErrorBox error={r.error} /></div>;
  const { exam, blockers } = r.data;
  const domains = [...new Set(exam.tasks.flatMap((t) => t.objectives.map((o) => m.objectives.get(o)?.domainTitle)).filter(Boolean))];
  const start = async () => {
    setBusy(true); setError(null);
    try { const x = await post<{ instance: string }>(`/api/exams/${id}/start`); navigate(`/session/${x.instance}`); } catch (e) { setError((e as Error).message); setBusy(false); setConfirm(false); }
  };
  return (
    <div className="card">
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 20 }}>
        <div>
          <h2 style={{ marginBottom: 4 }}>{exam.title}</h2>
          <p className="muted">{exam.summary}</p>
          <div className="row wrap" style={{ gap: 6, marginBottom: 12 }}>
            <span className="badge outline"><Icon name="clock" width={11} /> {exam.minutes} minutes</span>
            <span className="badge outline">{exam.tasks.length} tasks · {exam.tasks.reduce((s, t) => s + t.points, 0)} points</span>
            <span className="badge outline">pass {exam.pass_score}%</span>
            <span className="badge outline"><Icon name="server" width={11} /> {exam.topology.nodes.length} VMs</span>
            <span className="badge warn"><Icon name="power" width={11} /> reboot before grading</span>
          </div>
          <div className="small muted" style={{ marginBottom: 12 }}>Covers: {domains.join(' · ')}</div>
          {error && <div className="mb"><ErrorBox error={error} /></div>}
          {blockers.length > 0 ? <Alert kind="warn" icon="server"><b>Cannot start on this server yet.</b><ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul></Alert>
            : <button className="btn primary lg" onClick={() => setConfirm(true)}><Icon name="play" /> Start mock exam</button>}
        </div>
        <Topology nodes={exam.topology.nodes} network={exam.topology.network} />
      </div>
      {confirm && (
        <Modal title={`Start ${exam.title}?`} onClose={() => setConfirm(false)} actions={<><button className="btn" onClick={() => setConfirm(false)}>Not now</button><button className="btn primary" disabled={busy} onClick={start}>{busy ? 'Starting…' : 'Start the exam'}</button></>}>
          <ul>
            <li>The timer ({exam.minutes} minutes) starts when the machines are ready. At zero the exam is submitted automatically.</li>
            <li>No hints, no solutions, no step lists. Task requirements are shown only after the exam starts.</li>
            <li>When you submit, every machine is rebooted before grading. Configuration that does not survive a reboot scores zero.</li>
            <li>The machines are destroyed after grading. Results show every requirement, what was observed, and why it may have failed.</li>
            <li>You can use man pages and documentation installed on the systems, as in the real exam.</li>
          </ul>
        </Modal>
      )}
    </div>
  );
}

export function ExamPage() {
  useTitle('Exam Simulator');
  const m = useMeta();
  const navigate = useNavigate();
  const attempts = useApi<AttemptRow[]>('/api/attempts?kind=exam');
  const hist = [...(attempts.data ?? [])].reverse();
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Exam simulator</h1><p>Full practical mock exams on fresh RHEL 10 machines, timed and graded like the real thing: state-based, after a reboot, with no hints. Your readiness score stays capped until you have taken one.</p></div>
      </div>
      <Alert kind="info">The mock exams are original scenarios written against the published EX200 objectives. They do not reproduce real exam questions.</Alert>
      <div className="stack mt">{m.meta.exams.length === 0 ? <Empty>No mock exams available.</Empty> : m.meta.exams.map((e) => <ExamCard key={e.id} id={e.id} />)}</div>
      <h2 className="mt" style={{ marginTop: 28 }}>Your mock exam history</h2>
      {hist.length === 0 ? <Empty>No mock exam taken yet.</Empty> : (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><Sparkline values={hist.map((h) => h.score)} width={280} height={48} threshold={70} /><span className="small muted">dashed line: pass mark</span></div>
          <table className="table">
            <thead><tr><th>Exam</th><th>Finished</th><th>Score</th><th>Result</th><th>Time</th><th>Persistence</th></tr></thead>
            <tbody>{attempts.data!.map((a) => (
              <tr key={a.id} className="clickable" onClick={() => navigate(`/attempts/${a.id}`)}>
                <td>{m.meta.exams.find((e) => e.id === a.ref_id)?.title ?? a.ref_id}</td><td>{fmtAgo(a.finished_at)}</td><td><b>{Math.round(a.score)}%</b></td>
                <td>{a.passed ? <span className="badge ok">pass</span> : <span className="badge bad">fail</span>}</td><td>{fmtDuration(a.duration_s)}</td>
                <td>{a.persistence_ok ? <span className="badge ok">kept</span> : <span className="badge bad">issues</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="small muted mt">Practise single exam-style tasks first in <Link to="/labs">Labs</Link> (mode: exam-style task).</div>
    </div>
  );
}
