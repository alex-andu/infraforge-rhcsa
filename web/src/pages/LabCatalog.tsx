import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { AttemptRow, LabMode, EngineStatus } from '../types.ts';
import { Alert, Empty, LevelBadge, MODE_LABEL, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

const MODES: LabMode[] = ['guided', 'assisted', 'independent', 'exam-task', 'command'];

export function LabCatalog({ kind }: { kind: 'labs' | 'troubleshooting' }) {
  const m = useMeta();
  useTitle(kind === 'labs' ? 'Labs' : 'Troubleshooting');
  const [mode, setMode] = useState<LabMode | 'all'>('all');
  const [domain, setDomain] = useState('all');
  const [q, setQ] = useState('');
  const attempts = useApi<AttemptRow[]>('/api/attempts?kind=lab');
  const engine = useApi<EngineStatus>('/api/engine/status');
  const best = useMemo(() => {
    const out = new Map<string, number>();
    for (const a of attempts.data ?? []) out.set(a.ref_id!, Math.max(out.get(a.ref_id!) ?? 0, a.score));
    return out;
  }, [attempts.data]);

  const labs = m.meta.labs.filter((l) => (kind === 'troubleshooting' ? l.mode === 'troubleshooting' : l.mode !== 'troubleshooting'))
    .filter((l) => mode === 'all' || l.mode === mode)
    .filter((l) => domain === 'all' || l.objectives.some((o) => m.objectives.get(o)?.domain === domain))
    .filter((l) => !q || `${l.id} ${l.title} ${l.summary} ${l.tags.join(' ')} ${l.symptom ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const domains = m.meta.objectives.domains.filter((d) => m.meta.labs.some((l) => l.objectives.some((o) => m.objectives.get(o)?.domain === d.id)));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{kind === 'labs' ? 'Labs' : 'Troubleshooting'}</h1>
          <p>{kind === 'labs'
            ? 'Real RHEL 10 virtual machines. Every lab is graded on the final state of the systems, never on the commands you typed, and many are re-checked after a reboot.'
            : 'Broken systems with a realistic symptom. Find the cause with evidence, fix it the supported way, and prove the fix survives a reboot. Disabling SELinux or the firewall is never the answer.'}</p>
        </div>
      </div>
      {engine.data && !engine.data.configured && <div className="mb"><Alert kind="warn" icon="server">Labs need the Proxmox lab infrastructure, which is not configured on this server yet. You can read every lab briefing; starting one needs the setup in <Link to="/docs/PROXMOX">the Proxmox guide</Link>.</Alert></div>}
      <div className="filter-bar">
        <input type="search" placeholder="Filter by name, tag or symptom" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        {kind === 'labs' && (
          <div className="seg">
            <button className={mode === 'all' ? 'active' : ''} onClick={() => setMode('all')}>All</button>
            {MODES.filter((x) => m.meta.labs.some((l) => l.mode === x)).map((x) => <button key={x} className={mode === x ? 'active' : ''} onClick={() => setMode(x)}>{MODE_LABEL[x]}</button>)}
          </div>
        )}
        <select value={domain} onChange={(e) => setDomain(e.target.value)}>
          <option value="all">All objective domains</option>
          {domains.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
      </div>
      {labs.length === 0 ? <Empty>No labs match.</Empty> : (
        <div className="grid auto">
          {labs.map((l) => {
            const b = best.get(l.id);
            return (
              <Link key={l.id} to={labUrl(l)} className={`lab-tile mode-${l.mode}`}>
                <div className="row"><span className="lab-id">{l.id}</span><span className="grow" />{b !== undefined && <span className={`badge ${b >= 100 ? 'ok' : 'warn'}`}>best {Math.round(b)}%</span>}</div>
                <h3>{l.title}</h3>
                <p>{l.mode === 'troubleshooting' && l.symptom ? <><b style={{ color: 'var(--bad)' }}>Symptom:</b> {l.symptom.replace(/[*`]/g, '').replace(/\{\{[^}]+\}\}/g, '…')}</> : l.summary}</p>
                <div className="row wrap" style={{ gap: 5 }}>
                  <ModeBadge mode={l.mode} /><LevelBadge level={l.level} />
                  <span className="badge outline"><Icon name="clock" width={11} /> {l.minutes} min</span>
                  <span className="badge outline"><Icon name="server" width={11} /> {l.nodes}</span>
                  {l.reboot && <span className="badge outline" title="Graded again after a reboot"><Icon name="power" width={11} /> reboot</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
