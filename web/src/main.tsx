import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import './styles.css';
import { api } from './api.ts';
import type { AuthState, Meta, User } from './types.ts';
import { MetaProvider } from './meta.tsx';
import { Layout } from './components/Layout.tsx';
import { ErrorBox, Loading } from './components/ui.tsx';
import { AuthPage } from './pages/Auth.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Curriculum } from './pages/Curriculum.tsx';
import { LessonPage } from './pages/Lesson.tsx';
import { LabCatalog } from './pages/LabCatalog.tsx';
import { LabBriefing } from './pages/LabBriefing.tsx';
import { Workspace } from './pages/Workspace.tsx';
import { CommandsPage, CommandPage } from './pages/Commands.tsx';
import { SkillsPage } from './pages/Skills.tsx';
import { ObjectivesPage } from './pages/Objectives.tsx';
import { ExamPage } from './pages/Exam.tsx';
import { ExamTasksPage } from './pages/ExamTasks.tsx';
import { CheatSheetsPage, ReferencePage } from './pages/Reference.tsx';
import { CasesPage, ErrorsPage } from './pages/Library.tsx';
import { GlossaryPage } from './pages/Glossary.tsx';
import { SearchPage } from './pages/Search.tsx';
import { HistoryPage, AttemptPage } from './pages/History.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { DocsPage } from './pages/Docs.tsx';
import { BeyondPage } from './pages/Beyond.tsx';

function ScrollReset() {
  const { pathname } = useLocation();
  useEffect(() => { if (!window.location.hash) document.querySelector('.content')?.scrollTo(0, 0); }, [pathname]);
  return null;
}

function NotFound() {
  return <div className="page"><h1>Pagină inexistentă</h1><p className="muted">Această pagină nu există.</p></div>;
}

function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAuth = useCallback(async () => {
    try { setAuth(await api<AuthState>('/api/auth/state')); setError(null); } catch (e) { setError((e as Error).message); }
  }, []);
  const loadMeta = useCallback(async () => {
    try { setMeta(await api<Meta>('/api/meta')); } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void loadAuth(); }, [loadAuth]);
  useEffect(() => { if (auth?.user) void loadMeta(); }, [auth?.user, loadMeta]);
  useEffect(() => {
    const h = () => { setAuth((a) => (a ? { ...a, user: null } : a)); setMeta(null); };
    window.addEventListener('ifr:unauthorized', h);
    return () => window.removeEventListener('ifr:unauthorized', h);
  }, []);

  if (error && !auth) return <div className="auth"><div className="auth-box"><ErrorBox error={error} title="InfraForge nu poate fi contactat" /><button className="btn mt" onClick={loadAuth}>Reîncearcă</button></div></div>;
  if (!auth) return <Loading />;
  if (!auth.user) return <AuthPage setup={auth.setupRequired} onSignedIn={(user: User) => setAuth({ setupRequired: false, user })} />;
  if (!meta) return error ? <div className="page"><ErrorBox error={error} /></div> : <Loading label="Se încarcă cursul…" />;

  return (
    <MetaProvider meta={meta} user={auth.user} refresh={loadMeta}>
      <ScrollReset />
      <Layout onLogout={() => { setAuth({ setupRequired: false, user: null }); setMeta(null); }}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/learn" element={<Curriculum />} />
          <Route path="/learn/:id" element={<LessonPage />} />
          <Route path="/labs" element={<LabCatalog kind="labs" />} />
          <Route path="/labs/:id" element={<LabBriefing />} />
          <Route path="/troubleshooting" element={<LabCatalog kind="troubleshooting" />} />
          <Route path="/troubleshooting/:id" element={<LabBriefing />} />
          <Route path="/session/:id" element={<Workspace />} />
          <Route path="/commands" element={<CommandsPage />} />
          <Route path="/commands/:id" element={<CommandPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/objectives" element={<ObjectivesPage />} />
          <Route path="/exam" element={<ExamPage />} />
          <Route path="/exam-tasks" element={<ExamTasksPage />} />
          <Route path="/cheatsheets" element={<CheatSheetsPage />} />
          <Route path="/cheatsheets/:id" element={<CheatSheetsPage />} />
          <Route path="/errors" element={<ErrorsPage />} />
          <Route path="/errors/:id" element={<ErrorsPage />} />
          <Route path="/why" element={<CasesPage />} />
          <Route path="/why/:id" element={<CasesPage />} />
          <Route path="/reference" element={<ReferencePage />} />
          <Route path="/reference/:id" element={<ReferencePage />} />
          <Route path="/glossary" element={<GlossaryPage />} />
          <Route path="/glossary/:id" element={<GlossaryPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/attempts/:id" element={<AttemptPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/docs/:id" element={<DocsPage />} />
          <Route path="/beyond" element={<BeyondPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </MetaProvider>
  );
}

// Print in the light theme (cheat sheets and reference pages are meant to be printed), whatever the screen theme.
let screenTheme: string | undefined;
window.addEventListener('beforeprint', () => { screenTheme = document.documentElement.dataset.theme; document.documentElement.dataset.theme = 'light'; });
window.addEventListener('afterprint', () => { if (screenTheme) document.documentElement.dataset.theme = screenTheme; });

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>);
