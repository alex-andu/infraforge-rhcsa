import { useState } from 'react';
import { Link } from 'react-router';
import { post, useApi } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { EngineStatus, User } from '../types.ts';
import { useTheme } from '../components/Layout.tsx';
import { Alert, ErrorBox, Loading, fmtAgo, useTitle, Empty } from '../components/ui.tsx';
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
      <div className="card-title">Lab infrastructure <span className="grow" /><button className="btn sm ghost" onClick={() => s.reload()}><Icon name="refresh" /> recheck</button></div>
      {!e.configured && <Alert kind="warn" icon="server"><b>Not configured.</b> Labs and mock exams are disabled until these are fixed in the server configuration:<ul>{e.problems.map((p) => <li key={p}>{p}</li>)}</ul><div className="small" style={{ marginTop: 6 }}>Follow <Link to="/docs/PROXMOX">Proxmox integration</Link> and <Link to="/docs/RHEL_TEMPLATE">RHEL 10 template preparation</Link>.</div></Alert>}
      <div style={{ marginTop: 10 }}>
        <Row label="Configuration" ok={e.configured}>{e.configured ? 'Complete' : `${e.problems.length} problem(s)`}</Row>
        <Row label="Proxmox API" ok={e.configured ? e.reachable : null}>{e.reachable ? `Reachable · Proxmox VE ${e.version}` : e.error ?? 'Not checked (not configured)'}</Row>
        <Row label="Template profiles mapped" ok={e.templates.length > 0}>{e.templates.length ? e.templates.join(', ') : 'none'}</Row>
        <Row label="Local package repository" ok={e.repoConfigured}>{e.repoConfigured ? 'Configured (labs that install software can run)' : 'Not set: labs that need dnf repositories are disabled'}</Row>
        <Row label="Serial console" ok={e.consoleEnabled ? true : null}>{e.consoleEnabled ? 'Enabled (boot and emergency-mode labs)' : 'Disabled (optional; needed for boot-recovery labs)'}</Row>
        <Row label="Concurrent environments" ok={null}>{e.maxInstances} maximum</Row>
      </div>
      <div className="tiny muted" style={{ marginTop: 10 }}>Credentials stay on the server. The browser only sees this status.</div>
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
    if (!confirm(`Destroy VM ${vmid} on Proxmox? This cannot be undone.`)) return;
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
        <div className="card-title">Active environments (all users)</div>
        {inst.data?.length ? (
          <table className="table"><thead><tr><th>User</th><th>Lab / exam</th><th>State</th><th>VMs (name:vmid:ip)</th><th>Created</th><th>Expires</th></tr></thead>
            <tbody>{inst.data.map((i) => <tr key={i.id}><td>{i.username}</td><td className="mono">{i.ref_id}</td><td>{i.state}{i.stage ? <div className="tiny muted">{i.stage}</div> : null}</td><td className="mono tiny">{i.nodes}</td><td>{fmtAgo(i.created_at)}</td><td>{i.expires_at ? new Date(i.expires_at).toLocaleTimeString() : '—'}</td></tr>)}</tbody></table>
        ) : <Empty>No active environments.</Empty>}
      </div>
      <div className="card">
        <div className="card-title">Orphaned lab VMs <span className="grow" /><button className="btn sm ghost" onClick={() => orphans.reload()}><Icon name="refresh" /> rescan</button></div>
        <div className="small muted" style={{ marginBottom: 8 }}>VMs tagged by InfraForge inside the configured VMID range that no active environment owns (for example after a crash). Templates are never listed.</div>
        {orphans.error ? <ErrorBox error={orphans.error} /> : orphans.data?.length ? (
          <table className="table"><thead><tr><th>VMID</th><th>Name</th><th>Node</th><th>Status</th><th /></tr></thead>
            <tbody>{orphans.data.map((o) => <tr key={o.vmid}><td className="mono">{o.vmid}</td><td>{o.name}</td><td>{o.node}</td><td>{o.status}</td><td className="right"><button className="btn sm danger" onClick={() => destroy(o.vmid)}>Destroy</button></td></tr>)}</tbody></table>
        ) : <Empty>No orphaned VMs.</Empty>}
      </div>
      <div className="card">
        <div className="card-title">Add an account</div>
        <form className="row wrap" style={{ alignItems: 'flex-end', gap: 10 }} onSubmit={addUser}>
          <label className="field">Username<input value={nu.username} onChange={(e) => setNu({ ...nu, username: e.target.value })} required /></label>
          <label className="field">Display name<input value={nu.displayName} onChange={(e) => setNu({ ...nu, displayName: e.target.value })} /></label>
          <label className="field">Initial password<input type="password" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} minLength={10} required autoComplete="new-password" /></label>
          <label className="field">Role<select value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value as 'learner' | 'admin' })}><option value="learner">Learner</option><option value="admin">Administrator</option></select></label>
          <button className="btn primary">Add account</button>
        </form>
        {created && <div className="small" style={{ color: 'var(--ok)', marginTop: 8 }}>Account {created} created.</div>}
      </div>
    </>
  );
}

export function SettingsPage() {
  useTitle('Settings');
  const m = useMeta();
  const [theme, setTheme] = useTheme();
  return (
    <div className="page narrow">
      <div className="page-head"><div><h1>Settings</h1></div></div>
      <div className="stack">
        <div className="card">
          <div className="card-title">Appearance & account</div>
          <div className="row" style={{ gap: 12 }}>
            <span className="small" style={{ width: 120 }}>Theme</span>
            <div className="seg"><button className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}>Dark</button><button className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}>Light</button></div>
          </div>
          <div className="row" style={{ gap: 12, marginTop: 10 }}>
            <span className="small" style={{ width: 120 }}>Signed in as</span>
            <span className="small"><b>{m.user.display_name}</b> ({m.user.username}, {m.user.role})</span>
          </div>
        </div>
        <EngineCard />
        {m.user.role === 'admin' && <AdminCards />}
      </div>
    </div>
  );
}
