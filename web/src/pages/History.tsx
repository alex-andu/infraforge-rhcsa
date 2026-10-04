import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { AttemptRow, GradeReport } from '../types.ts';
import { ReportView } from '../components/Report.tsx';
import { Empty, ErrorBox, Loading, ModeBadge, Tabs, fmtDate, fmtDuration, scoreKind, useTitle } from '../components/ui.tsx';

type Full = AttemptRow & { report: GradeReport | null };

function Compare({ a, b }: { a: Full; b: Full }) {
  const tasks = [...new Map([...(a.report?.final ?? []), ...(b.report?.final ?? [])].map((t) => [t.id, t.title])).entries()];
  const row = (label: string, x: React.ReactNode, y: React.ReactNode) => <tr><td className="muted">{label}</td><td>{x}</td><td>{y}</td></tr>;
  const sc = (r: Full, id: string) => { const t = r.report?.final.find((x) => x.id === id); return t ? <span className={`badge ${scoreKind(t.score * 100) ?? ''}`}>{Math.round(t.score * 100)}%</span> : '—'; };
  return (
    <div className="card mt">
      <div className="card-title">Comparison</div>
      <table className="table">
        <thead><tr><th /><th>Attempt #{a.id} · {fmtDate(a.finished_at)}</th><th>Attempt #{b.id} · {fmtDate(b.finished_at)}</th></tr></thead>
        <tbody>
          {row('Score', <b>{Math.round(a.score)}%</b>, <b>{Math.round(b.score)}%</b>)}
          {row('Time', fmtDuration(a.duration_s), fmtDuration(b.duration_s))}
          {row('Hints', a.hints_used, b.hints_used)}
          {row('Resets', a.resets, b.resets)}
          {row('Persistence', a.reboot_tested ? (a.persistence_ok ? 'kept' : 'lost') : 'not tested', b.reboot_tested ? (b.persistence_ok ? 'kept' : 'lost') : 'not tested')}
          {tasks.map(([id, title]) => row(title, sc(a, id), sc(b, id)))}
        </tbody>
      </table>
    </div>
  );
}

export function HistoryPage() {
  useTitle('Lab & Exam History');
  const m = useMeta();
  const navigate = useNavigate();
  const [kind, setKind] = useState<'lab' | 'exam'>('lab');
  const r = useApi<AttemptRow[]>(`/api/attempts?kind=${kind}`);
  const [sel, setSel] = useState<number[]>([]);
  const [cmp, setCmp] = useState<[Full, Full] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: number) => { setCmp(null); setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id])); };
  const compare = async () => {
    try { const [a, b] = await Promise.all(sel.map((id) => api<Full>(`/api/attempts/${id}`))); setCmp(a.finished_at < b.finished_at ? [a, b] : [b, a]); } catch (e) { setError((e as Error).message); }
  };
  const title = (a: AttemptRow) => (a.kind === 'exam' ? m.meta.exams.find((e) => e.id === a.ref_id)?.title : m.labs.get(a.ref_id!)?.title) ?? a.ref_id;
  const selRows = (r.data ?? []).filter((x) => sel.includes(x.id));

  return (
    <div className="page">
      <div className="page-head"><div><h1>Lab & exam history</h1><p>Every graded attempt with its score, time, hints, resets and persistence result. Select two attempts of the same lab to compare them.</p></div></div>
      <Tabs tabs={[{ id: 'lab', label: 'Labs' }, { id: 'exam', label: 'Mock exams' }]} value={kind} onChange={(k) => { setKind(k); setSel([]); setCmp(null); }} />
      {r.loading ? <Loading /> : <ErrorBox error={r.error} />}
      {r.data && r.data.length === 0 && <Empty>No graded {kind === 'lab' ? 'labs' : 'mock exams'} yet.</Empty>}
      {r.data && r.data.length > 0 && (
        <>
          <div className="row mb">
            <span className="small muted grow">{sel.length}/2 selected</span>
            <button className="btn sm" disabled={sel.length !== 2 || selRows[0]?.ref_id !== selRows[1]?.ref_id} onClick={compare} title={sel.length === 2 && selRows[0]?.ref_id !== selRows[1]?.ref_id ? 'Pick two attempts of the same lab' : ''}>Compare</button>
          </div>
          <div className="card flush">
            <table className="table">
              <thead><tr><th style={{ width: 30 }} /><th>{kind === 'lab' ? 'Lab' : 'Exam'}</th><th>Mode</th><th>Finished</th><th>Score</th><th>Time</th><th>Hints</th><th>Resets</th><th>Persistence</th></tr></thead>
              <tbody>{r.data.map((a) => {
                const lab = m.labs.get(a.ref_id!);
                return (
                  <tr key={a.id} className="clickable" onClick={() => navigate(`/attempts/${a.id}`)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.includes(a.id)} onChange={() => toggle(a.id)} aria-label="select for comparison" /></td>
                    <td><span className="mono small">{a.ref_id}</span> {title(a)}</td>
                    <td>{lab ? <ModeBadge mode={lab.mode} /> : <span className="badge violet">exam</span>}</td>
                    <td className="nowrap">{fmtDate(a.finished_at)}</td>
                    <td><span className={`badge ${a.passed ? 'ok' : 'bad'}`}>{Math.round(a.score)}%</span></td>
                    <td>{fmtDuration(a.duration_s)}</td><td>{a.hints_used}</td><td>{a.resets}</td>
                    <td>{a.reboot_tested ? (a.persistence_ok ? <span className="badge ok">kept</span> : <span className="badge bad">lost</span>) : <span className="muted small">not tested</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </>
      )}
      <ErrorBox error={error} />
      {cmp && <Compare a={cmp[0]} b={cmp[1]} />}
    </div>
  );
}

export function AttemptPage() {
  const { id } = useParams();
  const m = useMeta();
  const r = useApi<Full>(`/api/attempts/${id}`);
  useTitle(`Attempt ${id}`);
  if (r.loading) return <Loading />;
  if (!r.data) return <div className="page"><ErrorBox error={r.error} /></div>;
  const a = r.data;
  const lab = a.kind === 'lab' ? m.labs.get(a.ref_id!) : undefined;
  const exam = a.kind === 'exam' ? m.meta.exams.find((e) => e.id === a.ref_id) : undefined;
  return (
    <div className="page narrow">
      <div className="crumbs"><Link to="/history">History</Link> › attempt #{a.id}</div>
      <div className="page-head">
        <div>
          <h1>{lab ? <><span className="mono" style={{ color: 'var(--accent)' }}>{lab.id}</span> {lab.title}</> : exam?.title ?? a.ref_id}</h1>
          <p>{fmtDate(a.finished_at)} · {fmtDuration(a.duration_s)}{a.kind === 'lab' ? ` · ${a.hints_used} hints · ${a.resets} resets` : ''}</p>
        </div>
        {lab && <Link to={labUrl(lab)} className="btn">Open lab</Link>}
        {exam && <Link to="/exam" className="btn">Exam simulator</Link>}
      </div>
      {a.report ? <ReportView report={a.report} /> : <Empty>No report stored for this attempt.</Empty>}
    </div>
  );
}
