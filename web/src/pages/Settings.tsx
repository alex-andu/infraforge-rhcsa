import { useState } from 'react';
import { Link } from 'react-router';
import { post, useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { EngineStatus, LabState, User } from '../types.ts';
import { useTheme } from '../components/Layout.tsx';
import { Alert, ErrorBox, Loading, STATE_LABEL, fmtAgo, useTitle, Empty } from '../components/ui.tsx';
import { Icon } from '../components/icons.tsx';

function Row({ label, ok, children }: { label: string; ok: boolean | null; children: React.ReactNode }) {
  return (
    <div className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
      <span className={`dot ${ok === null ? '' : ok ? 'ok' : 'bad'}`} style={{ marginTop: 6 }} />
      <span style={{ width: 200, fontWeight: 600 }} className="small">{label}</span>
      <span className="grow small">{children}</span>
    </div>
  );
}

function EngineCard() {
  const s = useApi<EngineStatus>('/api/engine/status');
  if (s.loading) return <div className="card"><Loading /></div>;
  if (!s.data) return <div className="card"><ErrorBox error={s.error} /></div>;
  const e = s.data;
  return (
    <div className="card">
      <div className="card-title">Infrastructura de laborator <span className="grow" /><button className="btn sm ghost" onClick={() => s.reload()}><Icon name="refresh" /> verifică din nou</button></div>
      {!e.configured && <Alert kind="warn" icon="server"><b>Neconfigurată.</b> Laboratoarele și examenele de probă sunt dezactivate până când acestea sunt rezolvate în configurația serverului:<ul>{e.problems.map((p) => <li key={p}>{p}</li>)}</ul><div className="small" style={{ marginTop: 6 }}>Urmează <Link to="/docs/PROXMOX">integrarea Proxmox</Link> și <Link to="/docs/RHEL_TEMPLATE">pregătirea șablonului RHEL 10</Link>.</div></Alert>}
      <div style={{ marginTop: 10 }}>
        <Row label="Configurație" ok={e.configured}>{e.configured ? 'Completă' : `Probleme: ${e.problems.length}`}</Row>
        <Row label="API Proxmox" ok={e.configured ? e.reachable : null}>{e.reachable ? `Accesibil · Proxmox VE ${e.version}` : e.error ?? 'Neverificat (neconfigurat)'}</Row>
        <Row label="Profiluri de șablon asociate" ok={e.templates.length > 0}>{e.templates.length ? e.templates.join(', ') : 'niciunul'}</Row>
        <Row label="Depozit local de pachete" ok={e.repoConfigured}>{e.repoConfigured ? 'Configurat (pot rula laboratoarele care instalează software)' : 'Nesetat: laboratoarele care au nevoie de depozite dnf sunt dezactivate'}</Row>
        <Row label="Acces la internet din laboratoare" ok={e.internetEnabled}>{e.internetEnabled ? 'Activat (pot rula laboratoarele Flatpak care folosesc Flathub)' : 'Dezactivat: laboratoarele care au nevoie de internet (Flatpak/Flathub) sunt dezactivate'}</Row>
        <Row label="Consolă serială" ok={e.consoleEnabled ? true : null}>{e.consoleEnabled ? 'Activată (laboratoare de pornire și mod de urgență)' : 'Dezactivată (opțională; necesară pentru laboratoarele de recuperare la pornire)'}</Row>
        <Row label="Medii simultane" ok={null}>maximum {e.maxInstances}</Row>
      </div>
      <div className="tiny muted" style={{ marginTop: 10 }}>Datele de autentificare rămân pe server. Browserul vede doar această stare.</div>
    </div>
  );
}

interface InfraInstance { id: string; kind: string; ref_id: string; state: string; stage: string | null; created_at: number; expires_at: number | null; username: string; nodes: string | null }
interface Orphan { vmid: number; name: string; node: string; status: string; reason?: string }

function AdminCards() {
  const inst = useApi<InfraInstance[]>('/api/infra/instances', 10000);
  const orphans = useApi<Orphan[]>('/api/infra/orphans');
  const [err, setErr] = useState<string | null>(null);
  const [nu, setNu] = useState({ username: '', displayName: '', password: '', role: 'learner' as 'learner' | 'admin' });
  const [created, setCreated] = useState<string | null>(null);
  const destroy = async (vmid: number) => {
    if (!confirm(`Ștergi VM-ul ${vmid} din Proxmox? Operația nu poate fi anulată.`)) return;
    try { await post(`/api/infra/orphans/${vmid}/destroy`); await orphans.reload(); } catch (e) { setErr((e as Error).message); }
  };
  const addUser = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setCreated(null);
    try { const r = await post<{ user: User }>('/api/users', nu); setCreated(r.user.username); setNu({ username: '', displayName: '', password: '', role: 'learner' }); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <>
      <ErrorBox error={err} />
      <div className="card">
        <div className="card-title">Medii active (toți utilizatorii)</div>
        {inst.data?.length ? (
          <table className="table"><thead><tr><th>Utilizator</th><th>Laborator / examen</th><th>Stare</th><th>VM-uri (nume:vmid:ip)</th><th>Creat</th><th>Expiră</th></tr></thead>
            <tbody>{inst.data.map((i) => <tr key={i.id}><td>{i.username}</td><td className="mono">{i.ref_id}</td><td>{STATE_LABEL[i.state as LabState] ?? i.state}{i.stage ? <div className="tiny muted">{i.stage}</div> : null}</td><td className="mono tiny">{i.nodes}</td><td>{fmtAgo(i.created_at)}</td><td>{i.expires_at ? new Date(i.expires_at).toLocaleTimeString('ro-RO') : '—'}</td></tr>)}</tbody></table>
        ) : <Empty>Niciun mediu activ.</Empty>}
      </div>
      <div className="card">
        <div className="card-title">VM-uri de laborator orfane <span className="grow" /><button className="btn sm ghost" onClick={() => orphans.reload()}><Icon name="refresh" /> scanează din nou</button></div>
        <div className="small muted" style={{ marginBottom: 8 }}>VM-uri etichetate de InfraForge, în intervalul de VMID configurat, care nu aparțin niciunui mediu activ (de exemplu după o cădere). Șabloanele nu sunt listate niciodată.</div>
        {orphans.error ? <ErrorBox error={orphans.error} /> : orphans.data?.length ? (
          <table className="table"><thead><tr><th>VMID</th><th>Nume</th><th>Nod</th><th>Stare</th><th /></tr></thead>
            <tbody>{orphans.data.map((o) => <tr key={o.vmid}><td className="mono">{o.vmid}</td><td>{o.name}</td><td>{o.node}</td><td>{o.status}</td><td className="right"><button className="btn sm danger" onClick={() => destroy(o.vmid)}>Șterge</button></td></tr>)}</tbody></table>
        ) : <Empty>Niciun VM orfan.</Empty>}
      </div>
      <div className="card">
        <div className="card-title">Adaugă un cont</div>
        <form className="row wrap" style={{ alignItems: 'flex-end', gap: 10 }} onSubmit={addUser}>
          <label className="field">Nume de utilizator<input value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value })} required /></label>
          <label className="field">Nume afișat<input value={nu.displayName} onChange={(e) => setNu({ ...nu, displayName: e.target.value })} /></label>
          <label className="field">Parolă inițială<input type="password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} minLength={10} required autoComplete="new-password" /></label>
          <label className="field">Rol<select value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as 'learner' | 'admin' })}><option value="learner">Cursant</option><option value="admin">Administrator</option></select></label>
          <button className="btn primary">Adaugă contul</button>
        </form>
        {created && <div className="small" style={{ color: 'var(--ok)', marginTop: 8 }}>Contul {created} a fost creat.</div>}
      </div>
    </>
  );
}

export function SettingsPage() {
  useTitle('Setări');
  const m = useMeta();
  const [theme, setTheme] = useTheme();
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Setări</h1></div></div>
      <div className="stack">
        <div className="card">
          <div className="card-title">Aspect și cont</div>
          <div className="row" style={{ gap: 12 }}>
            <span className="small" style={{ width: 120 }}>Temă</span>
            <div className="seg"><button className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}>Întunecată</button><button className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}>Luminoasă</button></div>
          </div>
          <div className="row" style={{ gap: 12, marginTop: 10 }}>
            <span className="small" style={{ width: 120 }}>Conectat ca</span>
            <span className="small"><b>{m.user.display_name}</b> ({m.user.username}, {m.user.role === 'admin' ? 'administrator' : 'cursant'})</span>
          </div>
        </div>
        <EngineCard />
        {m.user.role === 'admin' && <AdminCards />}
      </div>
    </div>
  );
}
