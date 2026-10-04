import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api.ts';
import { useMeta, labUrl } from '../meta.tsx';
import type { AttemptRow, LabMode, EngineStatus } from '../types.ts';
import { Alert, Empty, LevelBadge, MODE_LABEL, ModeBadge, useTitle } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

// Exam-style tasks have their own catalog (/exam-tasks).
const MODES: LabMode[] = ['guided', 'assisted', 'independent', 'command'];

export function LabCatalog({ kind }: { kind: 'labs' | 'troubleshooting' }) {
  const m = useMeta();
  useTitle(kind === 'labs' ? 'Laboratoare' : 'Depanare');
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

  const labs = m.meta.labs.filter((l) => l.mode !== 'exam-task' && (kind === 'troubleshooting' ? l.mode === 'troubleshooting' : l.mode !== 'troubleshooting'))
    .filter((l) => mode === 'all' || l.mode === mode)
    .filter((l) => domain === 'all' || l.objectives.some((o) => m.objectives.get(o)?.domain === domain))
    .filter((l) => !q || `${l.id} ${l.title} ${l.summary} ${l.tags.join(' ')} ${l.symptom ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const domains = m.meta.objectives.domains.filter((d) => m.meta.labs.some((l) => l.objectives.some((o) => m.objectives.get(o)?.domain === d.id)));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{kind === 'labs' ? 'Laboratoare' : 'Depanare'}</h1>
          <p>{kind === 'labs'
            ? 'Mașini virtuale RHEL 10 reale. Fiecare laborator este evaluat după starea finală a sistemelor, niciodată după comenzile tastate, iar multe sunt verificate din nou după o repornire.'
            : 'Sisteme defecte cu un simptom realist. Găsește cauza pe baza dovezilor, repar-o în modul corect și demonstrează că reparația rezistă la repornire. Dezactivarea SELinux sau a firewall-ului nu este niciodată soluția.'}</p>
        </div>
      </div>
      {engine.data && !engine.data.configured && <div className="mb"><Alert kind="warn" icon="server">Laboratoarele au nevoie de infrastructura Proxmox, care nu este încă configurată pe acest server. Poți citi descrierea oricărui laborator; pentru a porni unul este nevoie de configurarea din <Link to="/docs/PROXMOX">ghidul Proxmox</Link>.</Alert></div>}
      <div className="filter-bar">
        <input type="search" placeholder="Filtrează după nume, etichetă sau simptom" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        {kind === 'labs' && (
          <div className="seg">
            <button className={mode === 'all' ? 'active' : ''} onClick={() => setMode('all')}>Toate</button>
            {MODES.filter((x) => m.meta.labs.some((l) => l.mode === x)).map((x) => <button key={x} className={mode === x ? 'active' : ''} onClick={() => setMode(x)}>{MODE_LABEL[x]}</button>)}
          </div>
        )}
        <select value={domain} onChange={(e) => setDomain(e.target.value)}>
          <option value="all">Toate domeniile de obiective</option>
          {domains.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select>
      </div>
      {labs.length === 0 ? <Empty>Niciun laborator nu se potrivește.</Empty> : (
        <div className="grid auto">
          {labs.map((l) => {
            const b = best.get(l.id);
            return (
              <Link key={l.id} to={labUrl(l)} className={`lab-tile mode-${l.mode}`}>
                <div className="row"><span className="lab-id">{l.id}</span><span className="grow" />{b !== undefined && <span className={`badge ${b >= 100 ? 'ok' : 'warn'}`}>cel mai bun {Math.round(b)}%</span>}</div>
                <h3>{l.title}</h3>
                <p>{l.mode === 'troubleshooting' && l.symptom ? <><b style={{ color: 'var(--bad)' }}>Simptom:</b> {l.symptom.replace(/[*`]/g, '').replace(/\{\{[^}]+\}\}/g, '…')}</> : l.summary}</p>
                <div className="row wrap" style={{ gap: 5 }}>
                  <ModeBadge mode={l.mode} /><LevelBadge level={l.level} />
                  <span className="badge outline"><Icon name="clock" width={11} /> {l.minutes} min</span>
                  <span className="badge outline"><Icon name="server" width={11} /> {l.nodes}</span>
                  {l.reboot && <span className="badge outline" title="Evaluat din nou după o repornire"><Icon name="power" width={11} /> repornire</span>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
