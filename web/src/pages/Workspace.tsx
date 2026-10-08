/**
 * Lab / mock-exam workspace: tasks on the left, terminals in the centre, topology and status on the right.
 * Actions (check, reset, destroy, hints, exam submit) go to the server, which owns all infrastructure access.
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, post, useApi } from '../api.ts';
import type { ExamView, InstanceResponse, LabView, TaskView, LabState, TDiagnosisView } from '../types.ts';
import { Markdown } from '../components/Markdown.tsx';
import { Terminal } from '../components/Terminal.tsx';
import { Topology } from '../components/Topology.tsx';
import { ReportView } from '../components/Report.tsx';
import { Alert, BUSY_STATES, ErrorBox, Loading, ModeBadge, Modal, STATE_LABEL, StateBadge, fmtAgo, fmtClock, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';
import { Splitter, usePanel } from '../components/Panels.tsx';

const poll = (d: InstanceResponse | undefined) => (!d ? 3000 : d.instance.busy || BUSY_STATES.includes(d.instance.state) ? 1500 : d.instance.state === 'destroyed' ? null : 8000);
const TERMINAL_STATES: LabState[] = ['ready', 'running', 'passed', 'failed', 'grading'];
const MARKS = [['untouched', 'Neînceput'], ['in-progress', 'În lucru'], ['review', 'De revăzut'], ['completed', 'Gata']] as const;

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Stages({ state, stage, error }: { state: LabState; stage: string | null; error: string | null }) {
  const order: { id: string; title: string; sub: string }[] = [
    { id: 'provisioning', title: 'Se creează mașinile virtuale', sub: 'Clonarea șabloanelor RHEL 10 în Proxmox, atașarea discurilor și a plăcilor de rețea, alocarea adreselor' },
    { id: 'booting', title: 'Pornire', sub: 'Se așteaptă ca cloud-init, SSH și systemd să raporteze sistemul ca pornit' },
    { id: 'preparing', title: 'Se pregătește scenariul', sub: 'Detectarea dispozitivelor, aplicarea configurării și a defectelor, snapshot de referință' },
    { id: 'ready', title: 'Pregătit', sub: 'Terminalele se deschid când mașinile sunt gata' },
  ];
  const at = state === 'pending' ? -1 : state === 'provisioning' ? (/boot|wait|start|pornește|așteaptă/i.test(stage ?? '') ? 1 : 0) : state === 'preparing' ? 2 : 3;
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

/** Header row of a side panel, with the collapse button; a collapsed panel shows only a narrow rail. */
function PanelBar({ title, side, onToggle }: { title: string; side: 'left' | 'right'; onToggle: () => void }) {
  return (
    <div className="ws-panel-bar">
      <span className="grow ellipsis">{title}</span>
      <button className="btn sm ghost icon-btn" title={`Restrânge: ${title.toLowerCase()}`} aria-label={`Restrânge: ${title.toLowerCase()}`} onClick={onToggle}><Icon name={side === 'left' ? 'panelLeft' : 'panelRight'} width={15} /></button>
    </div>
  );
}

function PanelRail({ title, side, onToggle }: { title: string; side: 'left' | 'right'; onToggle: () => void }) {
  return (
    <button className="ws-rail" onClick={onToggle} title={`Extinde: ${title.toLowerCase()}`} aria-label={`Extinde: ${title.toLowerCase()}`}>
      <Icon name={side === 'left' ? 'panelRight' : 'panelLeft'} width={15} />
      <span className="ws-rail-label">{title}</span>
    </button>
  );
}

function TaskCard({ t, n, isExam, isGuided, hints, onHint, mark, onMark, result, open, toggle, busy }: {
  t: TaskView; n: number; isExam: boolean; isGuided: boolean; hints: string[]; onHint: () => void; mark?: string; onMark: (m: string) => void;
  result?: number; open: boolean; toggle: () => void; busy: boolean;
}) {
  const remaining = t.hintCount - hints.length;
  const [showHelp, setShowHelp] = useState(false);
  const status = result === undefined ? '' : result >= 1 ? ' done' : ' fail';
  return (
    <div className={`task${status}`}>
      <div className="task-head" onClick={toggle}>
        <span className="task-n">{result !== undefined ? (result >= 1 ? '✓' : '✗') : n}</span>
        <div className="grow">
          <div className="task-title">{t.title}</div>
          <div className="tiny muted">{t.points ? `${t.points} puncte · ` : ''}{t.checkGroups.join(' · ')}{result !== undefined && result < 1 ? ` · ${Math.round(result * 100)}%` : ''}{isExam && mark && mark !== 'untouched' ? ` · ${MARKS.find((x) => x[0] === mark)?.[1]}` : ''}</div>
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
                  <div className="step-title">Pasul {i + 1}: {s.title}</div>
                  {s.explain && <Markdown source={s.explain} />}
                  {s.command && <Markdown source={'```bash\n' + s.command + '\n```'} />}
                  {s.expected && <><div className="tiny muted">Rezultat așteptat</div><Markdown source={'```text\n' + s.expected + '\n```'} /></>}
                  {s.why && <div className="why"><Markdown source={`**De ce:** ${s.why}`} /></div>}
                  {s.verify && <><div className="tiny muted">Verificare</div><Markdown source={'```bash\n' + s.verify + '\n```'} /></>}
                </div>
              ))}
            </div>
          )}
          {hints.map((h, i) => <div key={i} className="hint"><div className="hint-level">Indiciul {i + 1}</div><Markdown source={h} /></div>)}
          {!isExam && t.hintCount > 0 && (
            <button className="btn sm" style={{ marginTop: 8 }} disabled={remaining <= 0 || busy} onClick={onHint}>
              <Icon name="bulb" /> {remaining > 0 ? `Arată un indiciu (mai sunt ${remaining})` : 'Toate indiciile sunt afișate'}
            </button>
          )}
          {!isExam && t.help && (
            <div className="help-box">
              <button className="btn sm" aria-expanded={showHelp} onClick={() => setShowHelp((v) => !v)}>
                <Icon name="bulb" /> {showHelp ? 'Ascunde ajutorul' : 'Arată ajutorul'}
              </button>
              {showHelp && (
                <div className="help-panel">
                  {t.help.hints.length > 0 && (
                    <>
                      <div className="help-title">Indicii</div>
                      <ol className="help-hints">{t.help.hints.map((h, i) => <li key={i}><Markdown source={h} /></li>)}</ol>
                    </>
                  )}
                  <div className="help-title">Explicație</div>
                  <Markdown source={t.help.explanation} />
                </div>
              )}
            </div>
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
  const left = usePanel('ws-left', 340, 220, 720);
  const right = usePanel('ws-right', 300, 220, 560);
  const d = r.data;
  useTitle(d ? `${d.definition.id} · spațiu de lucru` : 'Spațiu de lucru');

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
      const first = d.nodes.find((n) => n.terminal && n.ssh);
      const firstConsole = d.console ? d.nodes.find((n) => n.terminal) : undefined;
      setTab(d.instance.state === 'destroyed' && d.report ? 'results' : first ? `ssh:${first.name}` : firstConsole ? `con:${firstConsole.name}` : 'results');
    }
    if (Object.keys(openTasks).length === 0 && d.definition.tasks.length) setOpenTasks({ [d.definition.tasks[0].id]: true });
  }, [d, tab, openTasks]);

  if (r.loading) return <Loading label="Se deschide spațiul de lucru…" />;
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
  const sshNodes = termNodes.filter((n) => n.ssh);
  const consoleNode = tab.startsWith('con:') ? tab.slice(4) : null;
  const remainingMs = inst.deadline ? inst.deadline - now : null;
  const expiresMs = inst.expiresAt ? inst.expiresAt - now : null;

  const act = async (fn: () => Promise<unknown>) => {
    setActing(true); setActionError(null);
    try { await fn(); await r.reload(); } catch (e) { setActionError((e as Error).message); } finally { setActing(false); }
  };
  const check = (reboot: boolean) => act(() => post(`/api/instances/${inst.id}/check`, { reboot }));
  const hint = (taskId: string) => act(() => post(`/api/instances/${inst.id}/hint`, { taskId }));
  const mark = (taskId: string, value: string) => act(() => post(`/api/instances/${inst.id}/marks`, { taskId, mark: value }));
  const powerReset = (node: string) => {
    if (!window.confirm(`Repornești forțat ${node}? Este echivalentul butonului de reset: procesele nu se opresc curat.`)) return;
    void act(() => post(`/api/instances/${inst.id}/nodes/${node}/power-reset`, {}));
  };
  const showSolution = async () => { try { setSolution(await api(`/api/labs/${inst.refId}/solution`)); } catch (e) { setActionError((e as Error).message); } };
  const focused = left.collapsed && right.collapsed;
  const toggleFocus = () => { left.setCollapsed(!focused); right.setCollapsed(!focused); };
  const bodyStyle = { '--wl': left.collapsed ? '36px' : `${left.width}px`, '--wr': right.collapsed ? '36px' : `${right.width}px` } as CSSProperties;
  const marksDone = exam ? exam.tasks.filter((t) => d.marks[t.id] === 'completed').length : 0;

  return (
    <div className="workspace">
      <div className="ws-head">
        <Link to={isExam ? '/exam' : lab?.mode === 'troubleshooting' ? `/troubleshooting/${def.id}` : `/labs/${def.id}`} className="btn sm ghost icon-btn" title="Înapoi"><Icon name="left" /></Link>
        <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>{def.id}</span>
        <h1 className="ellipsis" style={{ maxWidth: 420 }}>{def.title}</h1>
        {lab && <ModeBadge mode={lab.mode} />}
        {isExam && <span className="badge violet">Examen de probă</span>}
        <StateBadge state={inst.state} />
        {busy && inst.stage && <span className="small muted ellipsis" style={{ maxWidth: 280 }}>{inst.stage}</span>}
        <span className="grow" />
        {isExam && remainingMs !== null && inst.state !== 'destroyed' && <span className={`exam-timer${remainingMs < 10 * 60000 ? ' low' : ''}`} title="Timp rămas">{remainingMs > 0 ? fmtClock(remainingMs) : 'timpul a expirat'}</span>}
        {!isExam && expiresMs !== null && inst.state !== 'destroyed' && <span className="small muted" title="Mediul este șters automat după acest timp"><Icon name="clock" width={13} style={{ verticalAlign: -2 }} /> {expiresMs > 0 ? `expiră în ${fmtClock(expiresMs)}` : 'expiră'}</span>}
        {!isExam && inst.state !== 'destroyed' && (
          <>
            <button className="btn" disabled={busy || acting || !terminalOk} onClick={() => check(false)} title="Evaluează acum starea curentă">Verificare rapidă</button>
            <button className="btn primary" disabled={busy || acting || !terminalOk} onClick={() => check(true)} title="Evaluează, repornește fiecare mașină și evaluează din nou"><Icon name="power" /> Verifică cu repornire</button>
            <button className="btn" disabled={busy || acting || !['ready', 'running', 'passed', 'failed', 'error'].includes(inst.state)} onClick={() => setConfirm('reset')}><Icon name="refresh" /> Resetează</button>
            <button className="btn danger icon-btn" disabled={inst.state === 'destroying' || acting || (busy && inst.state !== 'error')} onClick={() => setConfirm('destroy')} title="Șterge mediul"><Icon name="trash" /></button>
          </>
        )}
        {isExam && inst.state !== 'destroyed' && (
          <>
            <span className="small muted">{marksDone}/{exam!.tasks.length} marcate gata</span>
            <button className="btn primary" disabled={busy || acting || !terminalOk} onClick={() => setConfirm('submit')}><Icon name="flag" /> Predă examenul</button>
          </>
        )}
      </div>

      <div className="ws-body" style={bodyStyle}>
        {left.collapsed ? <PanelRail title="Sarcini și informații" side="left" onToggle={left.toggle} /> : (
        <aside className="ws-left">
          <PanelBar title="Sarcini și informații" side="left" onToggle={left.toggle} />
          {actionError && <div className="ws-section"><ErrorBox error={actionError} /></div>}
          {inst.state === 'error' && <div className="ws-section"><Alert kind="bad"><b>Mediul a întâmpinat o eroare.</b><br />{inst.error}<div className="small" style={{ marginTop: 6 }}>{isExam ? 'Șterge-l și începe examenul din nou.' : 'Încearcă Resetează; dacă nu merge, șterge mediul și pornește din nou.'} Detaliile sunt în jurnalul de evenimente.</div></Alert>{isExam && <button className="btn danger sm mt" onClick={() => setConfirm('destroy')}>Șterge mediul</button>}</div>}
          {exam && (
            <div className="ws-section">
              <h3>Instrucțiuni</h3>
              <Markdown source={exam.instructions} />
              <div className="small muted">Prag de promovare {exam.pass_score}%. Fără indicii, fără soluții. Fiecare mașină este repornită înainte de evaluare: contează doar configurația persistentă.</div>
            </div>
          )}
          {lab?.mode === 'troubleshooting' && lab.symptom && <div className="ws-section"><h3 style={{ color: 'var(--bad)' }}>Simptom</h3><Markdown source={lab.symptom} /></div>}
          {lab?.story && lab.mode !== 'troubleshooting' && <div className="ws-section"><h3>Scenariu</h3><Markdown source={lab.story} /></div>}
          <div className="ws-section">
            <h3>Sarcini <span className="grow" /><button className="btn sm ghost" onClick={() => setOpenTasks(Object.fromEntries(def.tasks.map((t) => [t.id, true])))}>extinde tot</button></h3>
            {def.tasks.map((t, i) => (
              <TaskCard key={t.id} t={t} n={i + 1} isExam={isExam} isGuided={lab?.mode === 'guided'} hints={d.hints[t.id] ?? []} onHint={() => hint(t.id)}
                mark={d.marks[t.id]} onMark={(v) => mark(t.id, v)} result={isExam ? undefined : taskScore.get(t.id)} busy={acting}
                open={!!openTasks[t.id]} toggle={() => setOpenTasks((o) => ({ ...o, [t.id]: !o[t.id] }))} />
            ))}
          </div>
          {lab?.hasDiagnosis && d.diagnosis && (
            <div className="ws-section">
              <h3><Icon name="wrench" width={13} /> Ghid de diagnostic</h3>
              <div className="small muted" style={{ marginBottom: 8 }}>Lucrează pe baza dovezilor: enumeră ce ar putea cauza simptomul, inspectează și dovedește cauza înainte să schimbi ceva. Fiecare dezvăluire contează ca indiciu.</div>
              {d.diagnosis.causes ? (
                <><div className="small" style={{ fontWeight: 600 }}>Cauze posibile</div><ul className="small" style={{ margin: '4px 0 10px', paddingLeft: 18 }}>{d.diagnosis.causes.map((c) => <li key={c}><Markdown source={c} inline /></li>)}</ul></>
              ) : <button className="btn sm" disabled={acting} onClick={() => act(() => post(`/api/instances/${inst.id}/diagnosis`))}>Arată cauzele posibile</button>}
              {d.diagnosis.causes && (d.diagnosis.inspect ? (
                <><div className="small" style={{ fontWeight: 600 }}>Ce să inspectezi</div>{d.diagnosis.inspect.map((x) => <div key={x.run} style={{ margin: '6px 0' }}><code className="mono small">{x.run}</code><div className="tiny muted">Caută: <Markdown source={x.look_for} inline /></div></div>)}</>
              ) : <button className="btn sm" disabled={acting} onClick={() => act(() => post(`/api/instances/${inst.id}/diagnosis`))}>Arată ce să inspectezi</button>)}
              <div className="tiny muted" style={{ marginTop: 8 }}>Cauza, reparația și verificarea se deblochează împreună cu soluția de referință după prima verificare.</div>
            </div>
          )}
          {!isExam && d.report && <div className="ws-section"><button className="btn sm" onClick={showSolution}><Icon name="bulb" /> Soluția de referință</button></div>}
        </aside>
        )}
        <Splitter panel={left} side="left" label="Panoul de sarcini" />

        <section className="ws-center">
          <div className="ws-tabs">
            {!provisioning && sshNodes.map((n) => <button key={n.name} className={tab === `ssh:${n.name}` ? 'active' : ''} onClick={() => setTab(`ssh:${n.name}`)}><Icon name="terminal" width={13} />{n.name}</button>)}
            {!provisioning && d.console && termNodes.map((n) => <button key={`c${n.name}`} className={tab === `con:${n.name}` ? 'active' : ''} onClick={() => setTab(`con:${n.name}`)} title="Consola serială Proxmox: funcționează fără rețea sau SSH (pornire, modul de urgență)"><Icon name="console" width={13} />consolă {n.name}</button>)}
            {d.report && <button className={tab === 'results' ? 'active' : ''} onClick={() => setTab('results')}><Icon name="check" width={13} />rezultate {Math.round(d.report.score)}%</button>}
            <button className={tab === 'events' ? 'active' : ''} onClick={() => setTab('events')}><Icon name="history" width={13} />evenimente</button>
            <span className="grow" />
            {consoleNode && !isExam && terminalOk && <button className="btn sm ghost" disabled={acting || busy} onClick={() => powerReset(consoleNode)} title="Repornire forțată din Proxmox, ca să ajungi la meniul de pornire (GRUB)"><Icon name="refresh" width={13} />repornire forțată {consoleNode}</button>}
            <button className="btn sm ghost icon-btn" onClick={toggleFocus} title={focused ? 'Arată panourile laterale' : 'Mărește terminalul (ascunde panourile laterale)'} aria-label={focused ? 'Arată panourile laterale' : 'Mărește terminalul'}><Icon name={focused ? 'minimize' : 'maximize'} width={14} /></button>
          </div>
          <div className="ws-pane">
            {provisioning || (inst.state === 'error' && !d.nodes.some((n) => n.ip)) ? (
              <div className="pane show results-pane">
                <div style={{ maxWidth: 560, margin: '30px auto' }}>
                  <h2>{inst.state === 'error' ? 'Pregătirea a eșuat' : 'Se pregătește mediul de laborator'}</h2>
                  <p className="muted small">Se creează mașini virtuale reale pentru tine. De obicei durează câteva minute; între timp poți citi sarcinile din stânga.</p>
                  <Stages state={inst.state} stage={inst.stage} error={inst.error} />
                </div>
              </div>
            ) : (
              <>
                {sshNodes.map((n) => terminalOk || inst.state === 'grading' || inst.state === 'resetting' ? (
                  <div key={n.name} className={`pane${tab === `ssh:${n.name}` ? ' show' : ''}`}>
                    <Terminal instanceId={inst.id} node={n.name} mode="ssh" active={tab === `ssh:${n.name}`} reconnectKey={reconnect} />
                  </div>
                ) : null)}
                {d.console && terminalOk && termNodes.map((n) => tab === `con:${n.name}` ? (
                  <div key={`c${n.name}`} className="pane show"><Terminal instanceId={inst.id} node={n.name} mode="console" active reconnectKey={reconnect} /></div>
                ) : null)}
                {(inst.state === 'grading' || inst.state === 'resetting' || inst.state === 'destroying') && tab.startsWith('ssh:') && (
                  <div className="term-overlay"><div className="box"><span className="spinner lg" /><div style={{ marginTop: 14, fontSize: 15, fontWeight: 600 }}>{inst.state === 'grading' ? 'Se evaluează' : inst.state === 'resetting' ? 'Se resetează laboratorul' : 'Se șterge mediul'}</div><div className="small" style={{ marginTop: 4 }}>{inst.stage}</div></div></div>
                )}
                {inst.state === 'destroyed' && !d.report && tab !== 'events' && <div className="pane show results-pane"><div className="empty" style={{ margin: 40 }}>Acest mediu a fost șters. <Link to={isExam ? '/exam' : `/labs/${def.id}`}>Înapoi</Link></div></div>}
              </>
            )}
            {d.report && (
              <div className={`pane results-pane${tab === 'results' ? ' show' : ''}`}>
                {isExam && <Alert kind="info">Examenul de probă s-a încheiat. Mașinile au fost șterse după evaluare. Revezi fiecare cerință picată mai jos, apoi exersează laboratoarele asociate.</Alert>}
                <div style={{ height: isExam ? 12 : 0 }} />
                <ReportView report={d.report} taskTitles={Object.fromEntries(def.tasks.map((t) => [t.id, t.title]))} />
              </div>
            )}
            <div className={`pane results-pane${tab === 'events' ? ' show' : ''}`}>
              <h3>Evenimentele mediului</h3>
              <div className="events" style={{ maxHeight: 'none' }}>{d.events.map((e, i) => <div key={i} className={`ev-${e.level}`}>{new Date(e.at).toLocaleTimeString('ro-RO')}  {e.message}</div>)}</div>
            </div>
          </div>
        </section>

        <Splitter panel={right} side="right" label="Panoul de stare" />
        {right.collapsed ? <PanelRail title="Stare și evenimente" side="right" onToggle={right.toggle} /> : (
        <aside className="ws-right">
          <PanelBar title="Stare și evenimente" side="right" onToggle={right.toggle} />
          <div className="ws-section"><h3>Topologie</h3><Topology nodes={def.topology.nodes} live={d.nodes} network={def.topology.network} /></div>
          <div className="ws-section">
            <h3>Mașini</h3>
            {d.nodes.map((n) => (
              <dl key={n.name} className="kv" style={{ marginBottom: 10 }}>
                <dt>node</dt><dd style={{ fontWeight: 700 }}>{n.name}</dd>
                {n.hostname && <><dt>fqdn</dt><dd>{n.hostname}</dd></>}
                <dt>adresă</dt><dd>{n.ip ?? '—'}</dd>
                {n.disks.map((x) => <Fragment key={x.key}><dt>{x.key}</dt><dd>{x.path}</dd></Fragment>)}
                {n.nics.map((x) => <Fragment key={x.key}><dt>{x.key}</dt><dd>{x.dev}</dd></Fragment>)}
                {n.spareIps.length > 0 && <><dt>IP-uri libere</dt><dd>{n.spareIps.join(', ')}</dd></>}
              </dl>
            ))}
            <div className="tiny muted">Lucrezi ca root. Folosește numele de dispozitive afișate aici; sunt detectate pe mașinile reale.</div>
          </div>
          <div className="ws-section">
            <h3>Stare</h3>
            <dl className="kv">
              <dt>stare</dt><dd>{STATE_LABEL[inst.state] ?? inst.state}</dd>
              <dt>creat</dt><dd>{fmtAgo(inst.createdAt)}</dd>
              {inst.readyAt && <><dt>pregătit</dt><dd>{fmtAgo(inst.readyAt)}</dd></>}
              {!isExam && <><dt>resetări</dt><dd>{inst.resetCount}</dd><dt>indicii</dt><dd>{inst.hintsUsed}</dd></>}
            </dl>
          </div>
          <div className="ws-section">
            <h3>Evenimente recente</h3>
            <div className="events">{d.events.slice(0, 12).map((e, i) => <div key={i} className={`ev-${e.level}`}>{new Date(e.at).toLocaleTimeString('ro-RO')} {e.message}</div>)}</div>
          </div>
        </aside>
        )}
      </div>

      {confirm === 'reset' && (
        <Modal title="Resetezi acest laborator?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Anulează</button><button className="btn primary" onClick={() => { setConfirm(null); void act(() => post(`/api/instances/${inst.id}/reset`)); }}>Resetează laboratorul</button></>}>
          <p>Fiecare mașină revine la starea pe care o avea când laboratorul a devenit pregătit. Toate modificările tale se pierd, iar indiciile sunt ascunse din nou. Resetările sunt înregistrate în istoricul încercărilor.</p>
        </Modal>
      )}
      {confirm === 'destroy' && (
        <Modal title="Ștergi acest mediu?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Anulează</button><button className="btn danger" onClick={() => { setConfirm(null); void act(() => post(`/api/instances/${inst.id}/destroy`)).then(() => navigate(isExam ? '/exam' : `/labs/${def.id}`)); }}>Șterge</button></>}>
          <p>Mașinile virtuale sunt șterse din Proxmox, iar adresele lor sunt eliberate. Încercările evaluate rămân în istoricul tău.</p>
        </Modal>
      )}
      {confirm === 'submit' && (
        <Modal title="Predai examenul?" onClose={() => setConfirm(null)} actions={<><button className="btn" onClick={() => setConfirm(null)}>Mai lucrez</button><button className="btn primary" onClick={() => { setConfirm(null); void check(true); }}>Predă și evaluează</button></>}>
          <p>Fiecare mașină este repornită, apoi sunt verificate toate cerințele. Contează doar configurația care rezistă la repornire. După evaluare mașinile sunt șterse și îți vezi rezultatele.</p>
          <p className="small muted">Sarcini nemarcate ca gata: {exam?.tasks.filter((t) => d.marks[t.id] !== 'completed').length}.</p>
        </Modal>
      )}
      {solution && (
        <Modal title="Soluția de referință" wide onClose={() => setSolution(null)} actions={<button className="btn" onClick={() => setSolution(null)}>Închide</button>}>
          {solution.diagnosis && (<><h3>Cauza principală</h3><Markdown source={solution.diagnosis.root_cause} /><h3>Dovezi</h3><Markdown source={solution.diagnosis.evidence} /><h3>Reparație</h3><Markdown source={solution.diagnosis.fix} /><h3>Verificare</h3><Markdown source={solution.diagnosis.verify} /></>)}
          <Markdown source={solution.solution} />
        </Modal>
      )}
    </div>
  );
}
