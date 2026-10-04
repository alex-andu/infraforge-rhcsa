import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { Progress, EngineStatus } from '../types.ts';
import { Bar, ErrorBox, Loading, Ring, Sparkline, fmtAgo, fmtDuration, scoreKind, useTitle, Empty, Alert } from '../components/ui.tsx';
import { Icon, type IconName } from '../components/icons.tsx';

const REC_ICON: Record<string, IconName> = { lesson: 'book', lab: 'flask', exam: 'timer', resume: 'play' };

export function Dashboard() {
  useTitle('Dashboard');
  const m = useMeta();
  const p = useApi<Progress>('/api/progress');
  const engine = useApi<EngineStatus>('/api/engine/status');
  if (p.loading) return <Loading />;
  if (!p.data) return <div className="page"><ErrorBox error={p.error} /></div>;
  const d = p.data;
  const r = d.readiness;
  const skillList = [...m.skills.values()].map((s) => ({ ...s, m: d.skills[s.id] })).filter((s) => s.m);
  const started = skillList.filter((s) => s.m.state !== 'not-started');
  const weakest = (started.length >= 3 ? started : skillList).sort((a, b) => a.m.overall - b.m.overall).slice(0, 6);
  const domains = m.meta.objectives.domains.map((dom) => {
    const vals = dom.objectives.map((o) => d.objectives[o.id]?.overall ?? 0);
    return { ...dom, score: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) };
  });
  const lessonsDone = d.lessons.filter((l) => l.status === 'completed').length;
  const written = m.lessonOrder.length;
  const examScores = d.exams.map((e) => e.score);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Welcome back, {m.user.display_name}</h1>
          <p>{m.meta.curriculum.course.title} · {m.meta.objectives.title}</p>
        </div>
        {d.lastActivity[0] && <Link className="btn primary" to={d.lastActivity[0].url}><Icon name="play" /> Continue: {d.lastActivity[0].title}</Link>}
      </div>

      {engine.data && !engine.data.configured && (
        <div className="mb"><Alert kind="warn" icon="server"><b>Lab infrastructure is not configured.</b> Lessons, quizzes and command drills work now; hands-on labs and mock exams need a Proxmox VE connection. <Link to="/docs/PROXMOX">See the setup guide</Link>{m.user.role === 'admin' && <> or <Link to="/settings">Settings</Link></>}.</Alert></div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="card">
          <div className="card-title">Exam readiness</div>
          <div className="row" style={{ gap: 24, alignItems: 'flex-start' }}>
            <div style={{ textAlign: 'center' }}>
              <Ring value={r.score} sub={r.cap ? `capped · raw ${r.raw}%` : 'estimated'} color={r.score >= 70 ? 'var(--ok)' : 'var(--accent)'} />
            </div>
            <div className="grow stack" style={{ gap: 7 }}>
              {r.components.map((c) => (
                <div key={c.id}>
                  <div className="row small"><span className="grow">{c.label}</span><span className="muted">{c.score === null ? 'no content yet' : `${c.score}%`} · w{c.weight}</span></div>
                  <Bar value={c.score ?? 0} kind={scoreKind(c.score)} thin />
                </div>
              ))}
            </div>
          </div>
          {r.cap && <div className="small muted" style={{ marginTop: 12 }}><Icon name="info" width={13} style={{ verticalAlign: -2 }} /> {r.cap.reason}</div>}
        </div>

        <div className="card">
          <div className="card-title">Recommended next <span className="grow" /><span className="tiny faint" style={{ textTransform: 'none', letterSpacing: 0 }}>deterministic, based on your results</span></div>
          {d.recommendations.length === 0 ? <Empty>Nothing to recommend yet.</Empty> : (
            <div className="stack" style={{ gap: 2 }}>
              {d.recommendations.slice(0, 6).map((rec) => (
                <Link key={rec.kind + rec.ref} to={rec.url} className="list-item">
                  <Icon name={REC_ICON[rec.kind] ?? 'arrow'} width={18} style={{ color: 'var(--accent)', flex: 'none' }} />
                  <div className="grow"><div style={{ fontWeight: 600 }}>{rec.title}</div><div className="small muted">{rec.reason}</div></div>
                  <Icon name="right" width={16} className="faint" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid c4 mt">
        <Stat label="Lessons completed" value={`${lessonsDone}/${written}`} sub={`${m.lessons.size - written} more planned`} to="/learn" />
        <Stat label="Quiz accuracy" value={d.quiz.answered ? `${Math.round((d.quiz.correct / d.quiz.answered) * 100)}%` : '—'} sub={`${d.quiz.answered} answers`} />
        <Stat label="Labs passed" value={String(d.labsPassed)} sub={`of ${m.meta.labs.length} labs`} to="/labs" />
        <Stat label="Mock exams" value={String(d.exams.length)} sub={d.exams.length ? `last ${Math.round(d.exams[d.exams.length - 1].score)}%` : 'none taken yet'} to="/exam" />
      </div>

      <div className="grid c3 mt" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-title">Weakest skills <span className="grow" /><Link to="/skills" className="tiny">all skills</Link></div>
          <div className="stack" style={{ gap: 9 }}>
            {weakest.map((s) => (
              <div key={s.id}>
                <div className="row small"><span className="grow">{s.title}</span><span className={`badge state-badge state-${s.m.state}`}>{s.m.overall}%</span></div>
                <Bar value={s.m.overall} kind={scoreKind(s.m.overall)} thin />
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-title">Recent labs <span className="grow" /><Link to="/history" className="tiny">history</Link></div>
          {d.recentLabs.length === 0 ? <Empty>No lab checked yet. Start with a guided lab.</Empty> : (
            <div className="stack" style={{ gap: 2 }}>
              {d.recentLabs.slice(0, 5).map((a) => {
                const lab = m.labs.get(a.ref_id);
                return (
                  <Link key={a.id} to={`/attempts/${a.id}`} className="list-item" style={{ padding: '8px 10px' }}>
                    <span className={`dot ${a.passed ? 'ok' : 'bad'}`} />
                    <div className="grow">
                      <div className="small" style={{ fontWeight: 600 }}><span className="mono">{a.ref_id}</span> {lab?.title}</div>
                      <div className="tiny muted">{Math.round(a.score)}% · {fmtDuration(a.duration_s)} · {a.hints_used} hints{a.reboot_tested ? (a.persistence_ok ? ' · persistent ✓' : ' · persistence ✗') : ''} · {fmtAgo(a.finished_at)}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">Mock exam trend <span className="grow" /><Link to="/exam" className="tiny">simulator</Link></div>
          {examScores.length === 0 ? <Empty>Take a mock exam to measure readiness under exam conditions.</Empty> : (
            <>
              <Sparkline values={examScores} width={260} height={60} threshold={70} />
              <div className="small muted" style={{ marginTop: 6 }}>Last: {Math.round(examScores[examScores.length - 1])}% · best {Math.round(Math.max(...examScores))}% · pass mark 70%</div>
            </>
          )}
        </div>
      </div>

      <div className="grid c2 mt" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-title">Objective domains <span className="grow" /><Link to="/objectives" className="tiny">objective tracker</Link></div>
          <div className="stack" style={{ gap: 8 }}>
            {domains.map((dom) => (
              <div key={dom.id}>
                <div className="row small"><span className="grow">{dom.title}</span><span className="muted">{dom.score}%</span></div>
                <Bar value={dom.score} kind={scoreKind(dom.score)} thin />
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="card-title">Labs to redo</div>
          {d.redo.length === 0 ? <Empty>Labs you fail, pass only with many hints, or lose on reboot appear here.</Empty> : (
            <div className="stack" style={{ gap: 2 }}>
              {d.redo.slice(0, 6).map((x) => {
                const lab = m.labs.get(x.refId);
                return lab ? (
                  <Link key={x.refId} to={labUrl(lab)} className="list-item">
                    <Icon name="refresh" width={16} style={{ color: 'var(--warn)' }} />
                    <div className="grow"><div className="small" style={{ fontWeight: 600 }}><span className="mono">{lab.id}</span> {lab.title}</div><div className="tiny muted">{x.reason}</div></div>
                  </Link>
                ) : null;
              })}
            </div>
          )}
          {d.recentLabs.length > 0 && (
            <>
              <div className="sep" />
              <div className="card-title" style={{ marginBottom: 6 }}>Skill impact of your last lab</div>
              <div className="chip-list">{d.recentLabs[0].skills.map((s) => <span key={s.id} className="badge outline">{m.skills.get(s.id)?.title ?? s.id} · {s.mastery}%</span>)}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, to }: { label: string; value: string; sub: string; to?: string }) {
  const body = (<><div className="tiny muted" style={{ textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600 }}>{label}</div><div style={{ fontSize: 26, fontWeight: 750, margin: '4px 0 2px' }}>{value}</div><div className="small muted">{sub}</div></>);
  return to ? <Link to={to} className="card" style={{ color: 'inherit', textDecoration: 'none' }}>{body}</Link> : <div className="card">{body}</div>;
}
