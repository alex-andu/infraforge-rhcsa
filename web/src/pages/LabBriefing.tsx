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
  guided: 'Every step is explained: what to run, why, what the output means and how to verify it. Mastery: guided.',
  assisted: 'Requirements only, with progressive hints when you need them (each hint lowers the mastery credit slightly).',
  independent: 'Requirements only, no steps and no hints. This is the level the exam expects.',
  troubleshooting: 'A broken system. Use the diagnostic guide to inspect, prove the root cause, fix it properly and verify.',
  'exam-task': 'One exam-style task with a time limit in mind: no hints, graded with a reboot.',
  command: 'Short command practice on a real system.',
};

export function LabBriefing() {
  const { id } = useParams();
  const m = useMeta();
  const navigate = useNavigate();
  const r = useApi<LabResponse>(`/api/labs/${id}`);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [solution, setSolution] = useState<{ solution: string; diagnosis: TDiagnosisView | null } | null>(null);
  useTitle(r.data ? `${r.data.lab.id} ${r.data.lab.title}` : 'Lab');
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
      <div className="crumbs"><Link to={lab.mode === 'troubleshooting' ? '/troubleshooting' : '/labs'}>{lab.mode === 'troubleshooting' ? 'Troubleshooting' : 'Labs'}</Link> › {lab.id}</div>
      <div className="page-head">
        <div>
          <div className="row" style={{ marginBottom: 6 }}><span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{lab.id}</span><ModeBadge mode={lab.mode} /><LevelBadge level={lab.level} /><span className="badge outline"><Icon name="clock" width={11} /> ~{lab.minutes} min</span>{lab.grading.reboot && <span className="badge outline"><Icon name="power" width={11} /> reboot-tested</span>}</div>
          <h1 style={{ fontSize: 26 }}>{lab.title}</h1>
          <p>{lab.summary}</p>
        </div>
        <div className="stack" style={{ alignItems: 'flex-end', gap: 6 }}>
          <button className="btn primary lg" disabled={starting || blockers.length > 0} onClick={start}>{starting ? <><span className="spinner" /> Starting…</> : <><Icon name="play" /> Start lab</>}</button>
          {r.data.solutionAvailable && <button className="btn sm ghost" onClick={showSolution}><Icon name="bulb" /> Reference solution</button>}
        </div>
      </div>
      {error && <div className="mb"><ErrorBox error={error} />{/active lab environment|already/i.test(error) && <div className="small mt"><Link to="/history">See your active environment in the banner above, or open Lab & Exam History.</Link></div>}</div>}
      {blockers.length > 0 && (
        <div className="mb"><Alert kind="warn" icon="server"><b>This lab cannot start on this server yet.</b><ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul><div className="small" style={{ marginTop: 6 }}>Setup: <Link to="/docs/PROXMOX">Proxmox integration</Link> · <Link to="/docs/RHEL_TEMPLATE">RHEL 10 template</Link>{m.user.role === 'admin' && <> · <Link to="/settings">Settings</Link></>}</div></Alert></div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 320px', alignItems: 'start' }}>
        <div className="stack">
          {lab.mode === 'troubleshooting' && lab.symptom && <div className="card" style={{ borderColor: 'rgba(255,95,86,.35)' }}><div className="card-title" style={{ color: 'var(--bad)' }}>Reported symptom</div><Markdown source={lab.symptom} /></div>}
          {lab.story && <div className="card"><div className="card-title">Scenario</div><Markdown source={lab.story} /></div>}
          <div className="card">
            <div className="card-title">You will learn</div>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{lab.learning.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div className="card">
            <div className="card-title">Tasks ({lab.tasks.length})</div>
            <ol style={{ margin: 0, paddingLeft: 18 }}>{lab.tasks.map((t) => <li key={t.id} style={{ marginBottom: 4 }}><b>{t.title}</b> <span className="small muted">· {t.checkGroups.join(', ')}</span></li>)}</ol>
            <div className="small muted" style={{ marginTop: 8 }}>Full requirements appear in the workspace once the machines are ready. {MODE_HELP[lab.mode]}</div>
          </div>
          {attempts.length > 0 && (
            <div className="card">
              <div className="card-title">Your attempts</div>
              <table className="table">
                <thead><tr><th>When</th><th>Score</th><th>Time</th><th>Hints</th><th>Resets</th><th>Persistence</th></tr></thead>
                <tbody>{attempts.map((a) => (
                  <tr key={a.id} className="clickable" onClick={() => navigate(`/attempts/${a.id}`)}>
                    <td>{fmtAgo(a.finished_at)}</td><td><span className={`badge ${a.passed ? 'ok' : 'bad'}`}>{Math.round(a.score)}%</span></td><td>{fmtDuration(a.duration_s)}</td><td>{a.hints_used}</td><td>{a.resets}</td>
                    <td>{a.reboot_tested ? (a.persistence_ok ? <span className="badge ok">kept</span> : <span className="badge bad">lost</span>) : <span className="muted">not tested</span>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="card"><div className="card-title">Topology</div><Topology nodes={lab.topology.nodes} network={lab.topology.network} /></div>
          <div className="card">
            <div className="card-title">Objectives</div>
            <div className="stack" style={{ gap: 6 }}>{lab.objectives.map((o) => <Link key={o} to={`/objectives#${o}`} className="small" style={{ color: 'var(--text-2)' }}><span className="badge accent mono">{o}</span> {m.objectives.get(o)?.text}</Link>)}</div>
          </div>
          <div className="card">
            <div className="card-title">Skills & commands</div>
            <div className="chip-list" style={{ marginBottom: 8 }}>{lab.skills.map((s) => <span key={s} className="badge outline">{m.skills.get(s)?.title ?? s}</span>)}</div>
            <div className="chip-list">{lab.commands.map((c) => <Link key={c} to={`/commands/${c}`} className="cmd-link">{m.commands.get(c)?.name ?? c}</Link>)}</div>
          </div>
          {lab.prerequisites.length > 0 && <div className="card"><div className="card-title">Do these first</div><div className="chip-list">{lab.prerequisites.map((p) => <Link key={p} to={`/labs/${p}`} className="badge outline mono">{p}</Link>)}</div></div>}
        </div>
      </div>

      {solution && (
        <Modal title="Reference solution" wide onClose={() => setSolution(null)} actions={<button className="btn" onClick={() => setSolution(null)}>Close</button>}>
          <Alert kind="info">One correct way to reach the required state. The grader accepts any method that produces it.</Alert>
          {solution.diagnosis && (
            <div className="mt">
              <h3>Root cause</h3><Markdown source={solution.diagnosis.root_cause} />
              <h3>Evidence</h3><Markdown source={solution.diagnosis.evidence} />
              <h3>Fix</h3><Markdown source={solution.diagnosis.fix} />
              <h3>Verify</h3><Markdown source={solution.diagnosis.verify} />
            </div>
          )}
          <div className="mt"><Markdown source={solution.solution} /></div>
        </Modal>
      )}
    </div>
  );
}
