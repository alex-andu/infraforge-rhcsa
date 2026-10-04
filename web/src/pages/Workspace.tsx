/**
 * Lab / mock-exam workspace: tasks on the left, terminals in the centre, topology and status on the right.
 * Actions (check, reset, destroy, hints, exam submit) go to the server, which owns all infrastructure access.
 */
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, post, useApi } from '../api.ts';
import type { ExamView, InstanceResponse, LabView, TaskView, LabState, TDiagnosisView } from '../types.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Terminal } from '../components/Terminal.tsx';
import { Topology } from '../components/Topology.tsx';
import { ReportView } from '../components/Report.tsx';
import { Alert, BUSY_STATES, ErrorBox, Loading, ModeBadge, Modal, StateBadge, fmtAgo, fmtClock, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

const poll = (d: InstanceResponse | undefined) => (!d ? 3000 : d.instance.busy || BUSY_STATES.includes(d.instance.state) ? 1500 : d.instance.state === 'destroyed' ? null : 8000);
const TERMINAL_STATES: LabState[] = ['ready', 'running', 'passed', 'failed', 'grading'];
const MARKS = [['untouched', 'Not started'], ['in-progress', 'In progress'], ['review', 'Review'], ['completed', 'Done']] as const;

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Stages({ state, stage, error }: { state: LabState; stage: string | null; error: string | null }) {
  const order: { id: string; title: string; sub: string }[] = [
    { id: 'provisioning', title: 'Provisioning virtual machines', sub: 'Cloning RHEL 10 templates on Proxmox, attaching disks and NICs, assigning addresses' },
    { id: 'booting', title: 'Booting', sub: 'Waiting for cloud-init, SSH and systemd to report the system as running' },
    { id: 'preparing', title: 'Preparing the scenario', sub: 'Discovering devices, applying setup and fault injection, taking a baseline snapshot' },
    { id: 'ready', title: 'Ready', sub: 'Terminals open when the machines are ready' },
  ];
  const at = state === 'pending' ? -1 : state === 'provisioning' ? (/boot|wait|start/i.test(stage ?? '') ? 1 : 0) : state === 'preparing' ? 2 : 3;
  return (
    <div className="stages">
      {order.map((s, i) => {
        const cls = state === 'error' && i === Math.max(0, at) ? 'error' : i < at ? 'done' : i === at ? 'active' : 'pending';
        return (
          <div key={s.id} className={`stage ${cls}`}>
            <div className="s-dot">{cls === 'done' ? '✓' : cls === 'error' ? '!' : cls === 'active' ? <span className="spinner" style={{ width: 12, height: 12 }} /> : ''}</div>
            <div><div className="s-title">{s.title}</div><div className="s-sub">{i === at && stage ? stage : s.sub}</div>{cls === 'error' && error && <div className="small" style={{ color: 'var(--bad)', marginTop: 4 }}>{error}</div>}</div>
          </div>
        );
      })}
    </div>
  );
}

function TaskCard({ t, n, isExam, isGuided, hints, onHint, mark, onMark, result, open, toggle, busy }: {
  t: TaskView; n: number; isExam: boolean; isGuided: boolean; hints: string[]; onHint: () => void; mark?: string; onMark: (m: string) => void;
  result?: number; open: boolean; toggle: () => void; busy: boolean;
}) {
  const remaining = t.hintCount - hints.length;
  const status = result === undefined ? '' : result >= 1 ? ' done' : ' fail';
  return (
    <div className={`task${status}`}>
      <div className="task-head" onClick={toggle}>
        <span className="task-n">{result !== undefined ? (result >= 1 ? '✓' : '✗') : n}</span>
        <div className="grow">
          <div className="task-title">{t.title}</div>
          <div className="tiny muted">{t.points ? `${t.points} pts · ` : ''}{t.checkGroups.join(' · ')}{result !== undefined && result < 1 ? ` · ${Math.round(result * 100)}%` : ''}{isExam && mark && mark !== 'untouched' ? ` · ${MARKS.find((x) => x[0] === mark)?.[1]}` : ''}</div>
        </div>
        <Icon name={open ? 'down' : 'right'} width={15} className="faint" />
      </div>
      {open && (
        <div className="task-body">
          <Markdown source={t.description} />
          {isGuided && t.steps.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {t.steps.map((s, i) => (
                <div key={i} className="step">
                  <div className="step-title">Step {i + 1}: {s.title}</div>
                  {s.explain && <Markdown source={s.explain} />}
                  {s.command && <Markdown source={'```bash\n' + s.command + '\n```'} />}
                  {s.expected && <><div className="tiny muted">Expected output</div><Markdown source={'```text\n' + s.expected + '\n```'} /></>}
                  {s.why && <div className="why"><Markdown source={`**Why:** ${s.why}`} /></div>}
                  {s.verify && <><div className="tiny muted">Verify</div><Markdown source={'```bash\n' + s.verify + '\n```'} /></>}
                </div>
              ))}
            </div>
          )}
          {hints.map((h, i) => <div key={i} className="hint"><div className="hint-level">Hint {i + 1}</div><Markdown source={h} /></div>)}
          {!isExam && t.hintCount > 0 && (
            <button className="btn sm" style={{ marginTop: 8 }} disabled={remaining <= 0 || busy} onClick={onHint}>
              <Icon name="bulb" /> {remaining > 0 ? `Show hint (${remaining} left)` : 'All hints shown'}
            </button>
          )}
          {isExam && (
            <div className="marks" style={{ marginTop: 10 }}>
              {MARKS.map(([id, label]) => <button key={id} className={`mark-btn${(mark ?? 'untouched') === id ? ' on' : ''}`} onClick={() => onMark(id)}>{label}</button>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function Workspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const r = useApi<InstanceResponse>(`/api/instances/${id}`, poll);
  const now = useNow();
  const [tab, setTab] = useState<string>('');
  const [openTasks, setOpenTasks] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<null | 'reset' | 'destroy' | 'submit'>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [reconnect, setReconnect] = useState(0);
  const [solution, setSolution] = useState<{ solution: string; diagnosis: TDiagnosisView | null } | null>(null);
  const prevState = useRef<LabState | null>(null);
  const lastReport = useRef<number | null>(null);
  const d = r.data;
  useTitle(d ? `${d.definition.id} workspace` : 'Workspace');

  // Reconnect terminals after grading (reboot) or reset; switch to results when a new report arrives.
  useEffect(() => {
    if (!d) return;
    const s = d.instance.state;
    const was = prevState.current;
    if (was && (was === 'resetting' || was === 'grading' || was === 'provisioning' || was === 'preparing') && TERMINAL_STATES.includes(s) && s !== 'grading') setReconnect((x) => x + 1);
    prevState.current = s;
    const at = d.report?.live.at ?? 0;
    if (lastReport.current !== null && at && at !== lastReport.current) setTab('results');
    lastReport.current = at;
  }, [d]);
  useEffect(() => {
    if (!d) return;
    if (!tab) {
      const first = d.nodes.find((n) => n.terminal);
      setTab(d.instance.state === 'destroyed' && d.report ? 'results' : first ? `ssh:${first.name}` : 'results');
    }
    if (Object.keys(openTasks).length === 0 && d.definition.tasks.length) setOpenTasks({ [d.definition.tasks[0].id]: true });
  }, [d, tab, openTasks]);

  if (r.loading) return <Loading label="Opening workspace…" />;
  if (!d) return <div className="page"><ErrorBox error={r.error} /></div>;

  const inst = d.instance;
  const def = d.definition;
  const isExam = inst.kind === 'exam';
  const lab = !isExam ? (def as LabView) : null;
  const exam = isExam ? (def as ExamView) : null;
  const busy = inst.busy || BUSY_STATES.includes(inst.state);
  const terminalOk = TERMINAL_STATES.includes(inst.state) && inst.state !== 'grading';
  const provisioning = ['pending', 'provisioning', 'preparing'].includes(inst.state);
  const taskScore = new Map((d.report?.final ?? []).map((t) => [t.id, t.score]));
  const termNodes = d.nodes.filter((n) => n.terminal);
  const remainingMs = inst.deadline ? inst.deadline - now : null;
  const expiresMs = inst.expiresAt ? inst.expiresAt - now : null;

  const act = async (fn: () => Promise<unknown>) => {
    setActing(true); setActionError(null);
    try { await fn(); await r.reload(); } catch (e) { setActionError((e as Error).message); } finally { setActing(false); }
  };
  const check = (reboot: boolean) => act(() => post(`/api/instances/${inst.id}/check`, { reboot }));
  const hint = (taskId: string) => act(() => post(`/api/instances/${inst.id}/hint`, { taskId }));
  const mark = (taskId: string, value: string) => act(() => post(`/api/instances/${inst.id}/marks`, { taskId, mark: value }));
  const showSolution = async () => { try { setSolution(await api(`/api/labs/${inst.refId}/solution`)); } catch (e) { setActionError((e as Error).message); } };
  const marksDone = exam ? exam.tasks.filter((t) => d.marks[t.id] === 'completed').length : 0;

  return (
    <div className="workspace">
      <div className="ws-head">
        <Link to={isExam ? '/exam' : lab?.mode === 'troubleshooting' ? `/troubleshooting/${def.id}` : `/labs/${def.id}`} className="btn sm ghost icon-btn" title="Back"><Icon name="left" /></Link>
        <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{def.id}</span>
        <h1 className="ellipsis" style={{ maxWidth: 420 }}>{def.title}</h1>
        {lab && <ModeBadge mode={lab.mode} />}
        {isExam && <span className="badge violet">Mock exam</span>}
        <StateBadge state={inst.state} />
        {busy && inst.stage && <span className="small muted ellipsis" style={{ maxWidth: 280 }}>{inst.stage}</span>}
        <span className="grow" />
        {isExam && remainingMs !== null && inst.state !== 'destroyed' && <span className={`exam-timer${remainingMs < 10 * 60000 ? ' low' : ''}`} title="Time remaining">{remainingMs > 0 ? fmtClock(remainingMs) : 'time is up'}</span>}
        {!isExam && expiresMs !== null && inst.state !== 'destroyed' && <span className="small muted" title="The environment is destroyed automatically after this time"><Icon name="clock" width={13} style={{ verticalAlign: -2 }} /> {expiresMs > 0 ? `expires in ${fmtClock(expiresMs)}` : 'expiring'}</span>}
        {!isExam && inst.state !== 'destroyed' && (
          <>
            <button className="btn" disabled={busy || acting || !terminalOk} onClick={() => check(false)} title="Grade the live state now">Quick check</button>
            <button className="btn primary" disabled={busy || acting || !terminalOk} onClick={() => check(true)} title="Grade, reboot every machine, and grade again"><Icon name="power" /> Check with reboot</button>
            <button className="btn" disabled={busy || acting || !['ready', 'running', 'passed', 'failed', 'error'].includes(inst.state)} onClick={() => setConfirm('reset')}><Icon name="refresh" /> Reset</button>
            <button className="btn danger icon-btn" disabled={inst.state === 'destroying' || acting || (busy && inst.state !== 'error')} onClick={() => setConfirm('destroy')} title="Destroy environment"><Icon name="trash" /></button>
          </>
        )}
        {isExam && inst.state !== 'destroyed' && (
          <>
            <span className="small muted">{marksDone}/{exam!.tasks.length} marked done</span>
            <button className="btn primary" disabled={busy || acting || !terminalOk} onClick={() => setConfirm('submit')}><Icon name="flag" /> Submit exam</button>
          </>
        )}
      </div>

      <div className="ws-body">
        <aside className="ws-left">
          {actionError && <div className="ws-section"><ErrorBox error={actionError} /></div>}
          {inst.state === 'error' && <div className="ws-section"><Alert kind="bad"><b>The environment hit an error.</b><br />{inst.error}<div className="small" style={{ marginTop: 6 }}>{isExam ? 'Destroy it and start the exam again.' : 'Try Reset; if that fails, destroy and start again.'} Details are in the event log.</div></Alert>{isExam && <button className="btn danger sm mt" onClick={() => setConfirm('destroy')}>Destroy environment</button>}</div>}
          {exam && (
            <div className="ws-section">
              <h3>Instructions</h3>
              <Markdown source={exam.instructions} />
              <div className="small muted">Pass mark {exam.pass_score}%. No hints, no solutions. Every machine is rebooted before grading: only persistent configuration counts.</div>
            </div>
          )}
          {lab?.mode === 'troubleshooting' && lab.symptom && <div className="ws-section"><h3 style={{ color: 'var(--bad)' }}>Symptom</h3><Markdown source={lab.symptom} /></div>}
          {lab?.story && lab.mode !== 'troubleshooting' && <div className="ws-section"><h3>Scenario</h3><Markdown source={lab.story} /></div>}
          <div className="ws-section">
            <h3>Tasks <span className="grow" /><button className="btn sm ghost" onClick={() => setOpenTasks(Object.fromEntries(def.tasks.map((t) => [t.id, true])))}>expand all</button></h3>
            {def.tasks.map((t, i) => (
              <TaskCard key={t.id} t={t} n={i + 1} isExam={isExam} isGuided={lab?.mode === 'guided'} hints={d.hints[t.id] ?? []} onHint={() => hint(t.id)}
                mark={d.marks[t.id]} onMark={(v) => mark(t.id, v)} result={isExam ? undefined : taskScore.get(t.id)} busy={acting}
                open={!!openTasks[t.id]} toggle={() => setOpenTasks((o) => ({ ...o, [t.id]: !o[t.id] }))} />
            ))}
          </div>
          {lab?.hasDiagnosis && d.diagnosis && (
            <div className="ws-section">
              <h3><Icon name="wrench" width={13} /> Diagnostic guide</h3>
              <div className="small muted" style={{ marginBottom: 8 }}>Work from evidence: list what could cause the symptom, inspect, and prove the cause before changing anything. Each reveal counts as a hint.</div>
              {d.diagnosis.causes ? (
                <><div className="small" style={{ fontWeight: 600 }}>Possible causes</div><ul className="small" style={{ margin: '4px 0 10px', paddingLeft: 18 }}>{d.diagnosis.causes.map((c) => <li key={c}><Markdown source={c} inline /></li>)}</ul></>
              ) : <button className="btn sm" disabled={acting} onClick={() => act(() => post(`/api/instances/${inst.id}/diagnosis`))}>Reveal possible causes</button>}
              {d.diagnosis.causes && (d.diagnosis.inspect ? (
                <><div className="small" style={{ fontWeight: 600 }}>Inspect</div>{d.diagnosis.inspect.map((x) => <div key={x.run} style={{ margin: '6px 0' }}><code className="mono small">{x.run}</code><div className="tiny muted">Look for: <Markdown source={x.look_for} inline /></div></div>)}</>
              ) : <button className="btn sm" disabled={acting} onClick={() => act(() => post(`/api/instances/${inst.id}/diagnosis`))}>Reveal what to inspect</button>)}
              <div className="tiny muted" style={{ marginTop: 8 }}>Root cause, fix and verification unlock with the reference solution after your first check.</div>
            </div>
          )}
          {!isExam && d.report && <div className="ws-section"><button className="btn sm" onClick={showSolution}><Icon name="bulb" /> Reference solution</button></div>}
        </aside>

        <section className="ws-center">
          <div className="ws-tabs">
            {!provisioning && termNodes.map((n) => <button key={n.name} className={tab === `ssh:${n.name}` ? 'active' : ''} onClick={() => setTab(`ssh:${n.name}`)}><Icon name="terminal" width={13} />{n.name}</button>)}
            {!provisioning && d.console && termNodes.map((n) => <button key={`c${n.name}`} className={tab === `con:${n.name}` ? 'active' : ''} onClick={() => setTab(`con:${n.name}`)} title="Proxmox serial console: works without network or SSH (boot, emergency mode)"><Icon name="console" width={13} />{n.name} console</button>)}
            {d.report && <button className={tab === 'results' ? 'active' : ''} onClick={() => setTab('results')}><Icon name="check" width={13} />results {Math.round(d.report.score)}%</button>}
            <button className={tab === 'events' ? 'active' : ''} onClick={() => setTab('events')}><Icon name="history" width={13} />events</button>
          </div>
          <div className="ws-pane">
            {provisioning || (inst.state === 'error' && !d.nodes.some((n) => n.ip)) ? (
              <div className="pane show results-pane">
                <div style={{ maxWidth: 560, margin: '30px auto' }}>
                  <h2>{inst.state === 'error' ? 'Preparation failed' : 'Preparing your lab environment'}</h2>
                  <p className="muted small">Real virtual machines are being created for you. This usually takes a few minutes; you can read the tasks on the left meanwhile.</p>
                  <Stages state={inst.state} stage={inst.stage} error={inst.error} />
                </div>
              </div>
            ) : (
              <>
                {termNodes.map((n) => terminalOk || inst.state === 'grading' || inst.state === 'resetting' ? (
                  <div key={n.name} className={`pane${tab === `ssh:${n.name}` ? ' show' : ''}`}>
                    <Terminal instanceId={inst.id} node={n.name} mode="ssh" active={tab === `ssh:${n.name}`} reconnectKey={reconnect} />
                  </div>
                ) : null)}
                {d.console && terminalOk && termNodes.map((n) => tab === `con:${n.name}` ? (
                  <div key={`c${n.name}`} className="pane show"><Terminal instanceId={inst.id} node={n.name} mode="console" active reconnectKey={reconnect} /></div>
                ) : null)}
                {(inst.state === 'grading' || inst.state === 'resetting' || inst.state === 'destroying') && tab.startsWith('ssh:') && (
                  <div className="term-overlay"><div className="box"><span className="spinner lg" /><div style={{ marginTop: 14, fontSize: 15, fontWeight: 600 }}>{inst.state === 'grading' ? 'Grading' : inst.state === 'resetting' ? 'Resetting the lab' : 'Destroying'}</div><div className="small" style={{ marginTop: 4 }}>{inst.stage}</div></div></div>
                )}
                {inst.state === 'destroyed' && !d.report && tab !== 'events' && <div className="pane show results-pane"><div className="empty" style={{ margin: 40 }}>This environment has been destroyed. <Link to={isExam ? '/exam' : `/labs/${def.id}`}>Back</Link></div></div>}
              </>
            )}
            {d.report && (
              <div className={`pane results-pane${tab === 'results' ? ' show' : ''}`}>
                {isExam && <Alert kind="info">The mock exam is over. The machines were destroyed after grading. Review each failed requirement below, then practise the related labs.</Alert>}
                <div style={{ height: isExam ? 12 : 0 }} />
                <ReportView report={d.report} taskTitles={Object.fromEntries(def.tasks.map((t) => [t.id, t.title]))} />
              </div>
            )}
            <div className={`pane results-pane${tab === 'events' ? ' show' : ''}`}>
              <h3>Environment events</h3>
              <div className="events" style={{ maxHeight: 'none' }}>{d.events.map((e, i) => <div key={i} className={`ev-${e.level}`}>{new Date(e.at).toLocaleTimeString()}  {e.message}</div>)}</div>
            </div>
          </div>
        </section>

        <aside className="ws-right">
          <div className="ws-section"><h3>Topology</h3><Topology nodes={def.topology.nodes} live={d.nodes} network={def.topology.network} /></div>
          <div className="ws-section">
            <h3>Machines</h3>
            {d.nodes.map((n) => (
              <dl key={n.name} className="kv" style={{ marginBottom: 10 }}>
                <dt>node</dt><dd style={{ fontWeight: 700 }}>{n.name}</dd>
                {n.hostname && <><dt>fqdn</dt><dd>{n.hostname}</dd></>}
                <dt>address</dt><dd>{n.ip ?? '—'}</dd>
                {n.disks.map((x) => <Fragment key={x.key}><dt>{x.key}</dt><dd>{x.path}</dd></Fragment>)}
                {n.nics.map((x) => <Fragment key={x.key}><dt>{x.key}</dt><dd>{x.dev}</dd></Fragment>)}
                {n.spareIps.length > 0 && <><dt>spare IPs</dt><dd>{n.spareIps.join(', ')}</dd></>}
              </dl>
            ))}
            <div className="tiny muted">You work as root. Use the device names shown here; they are discovered on the real VMs.</div>
          </div>
          <div className="ws-section">
            <h3>Status</h3>
            <dl className="kv">
              <dt>state</dt><dd>{inst.state}</dd>
              <dt>created</dt><dd>{fmtAgo(inst.createdAt)}</dd>
              {inst.readyAt && <><dt>ready</dt><dd>{fmtAgo(inst.readyAt)}</dd></>}
              {!isExam && <><dt>resets</dt><dd>{inst.resetCount}</dd><dt>hints</dt><dd>{inst.hintsUsed}</dd></>}
            </dl>
          </div>
          <div className="ws-section">
            <h3>Recent events</h3>
            <div className="events">{d.events.slice(0, 12).map((e, i) => <div key={i} className={`ev-${e.level}`}>{new Date(e.at).toLocaleTimeString()} {e.message}</div>)}</div>
          </div>
        </aside>
      </div>

      {confirm === 'reset' && (
        <Modal title="Reset this lab?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" onClick={() => { setConfirm(null); void act(() => post(`/api/instances/${inst.id}/reset`)); }}>Reset lab</button></>}>
          <p>Every machine returns to the state it had when the lab became ready. All your changes are lost; hints are hidden again. Resets are recorded in your attempt history.</p>
        </Modal>
      )}
      {confirm === 'destroy' && (
        <Modal title="Destroy this environment?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn danger" onClick={() => { setConfirm(null); void act(() => post(`/api/instances/${inst.id}/destroy`)).then(() => navigate(isExam ? '/exam' : `/labs/${def.id}`)); }}>Destroy</button></>}>
          <p>The virtual machines are deleted from Proxmox and their addresses released. Graded attempts stay in your history.</p>
        </Modal>
      )}
      {confirm === 'submit' && (
        <Modal title="Submit the exam?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Keep working</button><button className="btn primary" onClick={() => { setConfirm(null); void check(true); }}>Submit and grade</button></>}>
          <p>Every machine is rebooted, then all requirements are checked. Only configuration that survives the reboot counts. After grading the machines are destroyed and you see your results.</p>
          <p className="small muted">{exam?.tasks.filter((t) => d.marks[t.id] !== 'completed').length} task(s) not marked done.</p>
        </Modal>
      )}
      {solution && (
        <Modal title="Reference solution" wide onClose={() => setSolution(null)} actions={<button className="btn" onClick={() => setSolution(null)}>Close</button>}>
          {solution.diagnosis && (<><h3>Root cause</h3><Markdown source={solution.diagnosis.root_cause} /><h3>Evidence</h3><Markdown source={solution.diagnosis.evidence} /><h3>Fix</h3><Markdown source={solution.diagnosis.fix} /><h3>Verify</h3><Markdown source={solution.diagnosis.verify} /></>)}
          <Markdown source={solution.solution} />
        </Modal>
      )}
    </div>
  );
}
