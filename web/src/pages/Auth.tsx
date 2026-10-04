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
    if (setup && password !== confirm) { setError('Parolele nu coincid.'); return; }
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
          <div><div style={{ fontSize: 20, fontWeight: 750 }}>InfraForge RHCSA</div><div className="small muted">Pregătire practică în administrarea sistemelor Red Hat</div></div>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 4 }}>{setup ? 'Creează contul de administrator' : 'Autentificare'}</h2>
          <p className="small muted">{setup ? 'Aceasta este o instalare nouă. Primul cont administrează platforma și poate adăuga cursanți.' : 'Folosește contul creat pentru tine de administrator.'}</p>
          <form onSubmit={submit}>
            <label className="field">Nume de utilizator<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required /></label>
            {setup && <label className="field">Nume afișat<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="opțional" /></label>}
            <label className="field">Parolă<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} required minLength={setup ? 10 : undefined} /></label>
            {setup && <label className="field">Confirmă parola<input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></label>}
            {setup && <div className="tiny muted">Cel puțin 10 caractere. Numele de utilizator: litere mici, cifre, punct, cratimă sau underscore.</div>}
            <ErrorBox error={error} />
            <button className="btn primary lg" disabled={busy}>{busy ? 'Așteaptă…' : setup ? 'Creează contul' : 'Autentificare'}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
