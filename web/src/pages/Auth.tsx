import { useState } from 'react';
import { api } from '../api.ts';
import type { User } from '../types.ts';
import { BrandMark } from '../components/icons.tsx';
import { ErrorBox } from '../components/ui.tsx';

export function AuthPage({ setup, onSignedIn }: { setup: boolean; onSignedIn: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (setup && password !== confirm) { setError('The passwords do not match.'); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<{ user: User }>(setup ? '/api/auth/setup' : '/api/auth/login', { body: { username, password, displayName } });
      onSignedIn(r.user);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-box">
        <div className="row" style={{ marginBottom: 18, gap: 12 }}>
          <BrandMark size={40} />
          <div><div style={{ fontSize: 20, fontWeight: 750 }}>InfraForge RHCSA</div><div className="small muted">Hands-on Red Hat system administration training</div></div>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 4 }}>{setup ? 'Create the administrator account' : 'Sign in'}</h2>
          <p className="small muted">{setup ? 'This is a new installation. The first account administers the platform and can add learners.' : 'Use the account your administrator created for you.'}</p>
          <form onSubmit={submit}>
            <label className="field">Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required /></label>
            {setup && <label className="field">Display name<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="optional" /></label>}
            <label className="field">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup ? 10 : undefined} /></label>
            {setup && <label className="field">Confirm password<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></label>}
            {setup && <div className="tiny muted">At least 10 characters. Username: lowercase letters, digits, dot, dash or underscore.</div>}
            <ErrorBox error={error} />
            <button className="btn primary lg" disabled={busy}>{busy ? 'Please wait…' : setup ? 'Create account' : 'Sign in'}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
