/** Application shell: sidebar navigation, top bar with universal search, active-lab banner. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router';
import { BrandMark, Icon, type IconName } from './icons.tsx';
import { useApi, post } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { ActiveInstance } from '../types.ts';
import { StateBadge } from './ui.tsx';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/learn', label: 'Learn', icon: 'book' },
  { to: '/labs', label: 'Labs', icon: 'flask' },
  { to: '/troubleshooting', label: 'Troubleshooting', icon: 'wrench' },
  { to: '/commands', label: 'Command Mastery', icon: 'terminal' },
  { to: '/skills', label: 'Skills', icon: 'chart' },
  { to: '/exam', label: 'Exam Simulator', icon: 'timer' },
  { to: '/objectives', label: 'Exam Objectives', icon: 'target' },
  { to: '/glossary', label: 'Glossary', icon: 'glossary' },
];
const NAV2: { to: string; label: string; icon: IconName }[] = [
  { to: '/history', label: 'Lab & Exam History', icon: 'history' },
  { to: '/beyond', label: 'Beyond RHCSA', icon: 'sparkle' },
  { to: '/docs', label: 'Documentation & Lab Setup', icon: 'docs' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export function useTheme() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('ifr-theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);
  return [theme, setTheme] as const;
}

function SearchBox() {
  const navigate = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,.xterm'))) { e.preventDefault(); ref.current?.focus(); ref.current?.select(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useEffect(() => { if (loc.pathname === '/search') setQ(new URLSearchParams(loc.search).get('q') ?? ''); }, [loc]);
  return (
    <form className="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`); }}>
      <Icon name="search" />
      <input ref={ref} type="search" placeholder="Search lessons, commands, labs, errors, objectives…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      {!q && <kbd>Ctrl K</kbd>}
    </form>
  );
}

export function Layout({ children, onLogout }: { children: ReactNode; onLogout: () => void }) {
  const { user } = useMeta();
  const [theme, setTheme] = useTheme();
  const loc = useLocation();
  const active = useApi<ActiveInstance[]>('/api/instances/active', 15000);
  const current = active.data?.[0];
  const inWorkspace = loc.pathname.startsWith('/session/');
  useEffect(() => { void active.reload(); }, [loc.pathname]);

  return (
    <div className="app">
      <aside className="sidebar">
        <Link to="/" className="brand" style={{ color: 'inherit', textDecoration: 'none' }}>
          <BrandMark />
          <div><div className="brand-name">InfraForge</div><div className="brand-sub">RHCSA · EX200 · RHEL 10</div></div>
        </Link>
        <nav className="nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} />{n.label}</NavLink>)}
          <div className="nav-label">More</div>
          {NAV2.map((n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} />{n.label}</NavLink>)}
        </nav>
        <div className="sidebar-foot">
          <Icon name="user" width={15} />
          <span className="grow ellipsis">{user.display_name}{user.role === 'admin' ? ' · admin' : ''}</span>
          <button className="btn sm ghost icon-btn" title="Sign out" aria-label="Sign out" onClick={async () => { await post('/api/auth/logout'); onLogout(); }}><Icon name="logout" /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <SearchBox />
          <div className="topbar-right">
            <button className="btn ghost icon-btn" title={theme === 'dark' ? 'Light theme' : 'Dark theme'} aria-label="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
          </div>
        </header>
        {current && !inWorkspace && (
          <div className="banner">
            <Icon name={current.kind === 'exam' ? 'timer' : 'server'} width={16} />
            <span className="grow">{current.kind === 'exam' ? 'Mock exam' : 'Lab'} <b className="mono">{current.ref_id}</b> is active{current.stage ? ` · ${current.stage}` : ''}</span>
            <StateBadge state={current.state} />
            <Link className="btn sm primary" to={`/session/${current.id}`}>Open workspace</Link>
          </div>
        )}
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
