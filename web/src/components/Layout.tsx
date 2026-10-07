/** Application shell: sidebar navigation, top bar with universal search, active-lab banner. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router';
import { BrandMark, Icon, type IconName } from './icons.tsx';
import { useApi, post } from '../api.ts';
import { useMeta } from '../meta.tsx';
import type { ActiveInstance } from '../types.ts';
import { StateBadge } from './ui.tsx';
import { Splitter, usePanel } from './Panels.tsx';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Panou principal', icon: 'dashboard', end: true },
  { to: '/learn', label: 'Învățare', icon: 'book' },
  { to: '/labs', label: 'Laboratoare', icon: 'flask' },
  { to: '/troubleshooting', label: 'Depanare', icon: 'wrench' },
  { to: '/commands', label: 'Stăpânirea comenzilor', icon: 'terminal' },
  { to: '/skills', label: 'Competențe', icon: 'chart' },
  { to: '/exam-tasks', label: 'Sarcini de examen', icon: 'flag' },
  { to: '/exam', label: 'Simulator de examen', icon: 'timer' },
  { to: '/objectives', label: 'Obiectivele examenului', icon: 'target' },
  { to: '/cheatsheets', label: 'Fișe de recapitulare', icon: 'sheet' },
  { to: '/errors', label: 'Biblioteca de erori', icon: 'bug' },
  { to: '/glossary', label: 'Glosar', icon: 'glossary' },
];
const NAV2: { to: string; label: string; icon: IconName }[] = [
  { to: '/why', label: 'De ce a eșuat?', icon: 'help' },
  { to: '/reference', label: 'Referință rapidă', icon: 'bookmark' },
  { to: '/history', label: 'Istoric laboratoare și examene', icon: 'history' },
  { to: '/beyond', label: 'Dincolo de RHCSA', icon: 'sparkle' },
  { to: '/docs', label: 'Documentație și configurare', icon: 'docs' },
  { to: '/settings', label: 'Setări', icon: 'settings' },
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
      <input ref={ref} type="search" placeholder="Caută lecții, comenzi, laboratoare, erori, obiective…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Căutare" />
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
  const side = usePanel('sidebar', 236, 180, 400);
  const sideStyle = { '--sb-w': side.collapsed ? '56px' : `${side.width}px` } as CSSProperties;

  return (
    <div className={`app${side.collapsed ? ' sb-collapsed' : ''}`} style={sideStyle}>
      <aside className="sidebar">
        <Link to="/" className="brand" style={{ color: 'inherit', textDecoration: 'none' }}>
          <BrandMark />
          <div><div className="brand-name">InfraForge</div><div className="brand-sub">RHCSA · EX200 · RHEL 10</div></div>
        </Link>
        <nav className="nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} title={side.collapsed ? n.label : undefined}><Icon name={n.icon} /><span className="nav-text">{n.label}</span></NavLink>)}
          <div className="nav-label">Mai mult</div>
          {NAV2.map((n) => <NavLink key={n.to} to={n.to} title={side.collapsed ? n.label : undefined}><Icon name={n.icon} /><span className="nav-text">{n.label}</span></NavLink>)}
        </nav>
        <div className="sidebar-foot">
          <Icon name="user" width={15} className="foot-user" />
          <span className="grow ellipsis foot-user">{user.display_name}{user.role === 'admin' ? ' · administrator' : ''}</span>
          <button className="btn sm ghost icon-btn" title="Deconectare" aria-label="Deconectare" onClick={async () => { await post('/api/auth/logout'); onLogout(); }}><Icon name="logout" /></button>
        </div>
      </aside>
      <Splitter panel={side} side="left" label="Meniul de navigare" />
      <div className="main">
        <header className="topbar">
          <button className="btn ghost icon-btn sb-toggle" title={side.collapsed ? 'Extinde meniul' : 'Restrânge meniul'} aria-label={side.collapsed ? 'Extinde meniul' : 'Restrânge meniul'} aria-expanded={!side.collapsed} onClick={side.toggle}><Icon name="panelLeft" /></button>
          <SearchBox />
          <div className="topbar-right">
            <button className="btn ghost icon-btn" title={theme === 'dark' ? 'Temă luminoasă' : 'Temă întunecată'} aria-label="Schimbă tema" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
          </div>
        </header>
        {current && !inWorkspace && (
          <div className="banner">
            <Icon name={current.kind === 'exam' ? 'timer' : 'server'} width={16} />
            <span className="grow">{current.kind === 'exam' ? 'Examenul de probă' : 'Laboratorul'} <b className="mono">{current.ref_id}</b> este activ{current.stage ? ` · ${current.stage}` : ''}</span>
            <StateBadge state={current.state} />
            <Link className="btn sm primary" to={`/session/${current.id}`}>Deschide spațiul de lucru</Link>
          </div>
        )}
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
